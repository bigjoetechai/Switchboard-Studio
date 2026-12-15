import { ChromaKeyConfig } from '../types/broadcast';

function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [0, 0.7, 0.25];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

const VERT_SRC = `
attribute vec2 a_pos;
attribute vec2 a_uv;
varying vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;
uniform sampler2D u_tex;
uniform vec3 u_keyColor;
uniform float u_threshold;
uniform float u_smoothness;
uniform float u_spill;
varying vec2 v_uv;

void main() {
  vec4 c = texture2D(u_tex, v_uv);
  float dist = distance(c.rgb, u_keyColor);
  float alpha = smoothstep(u_threshold, u_threshold + max(0.015, u_smoothness), dist);
  vec3 rgb = c.rgb;

  if (u_spill > 0.001 && alpha > 0.0) {
    bool greenDom = u_keyColor.g >= u_keyColor.r && u_keyColor.g >= u_keyColor.b;
    bool blueDom = u_keyColor.b > u_keyColor.r && u_keyColor.b > u_keyColor.g;
    float edgeBoost = mix(0.9, 0.55, alpha);
    if (greenDom) {
      float avgRB = 0.5 * (rgb.r + rgb.b);
      if (rgb.g > avgRB) {
        rgb.g = rgb.g - (rgb.g - avgRB) * u_spill * edgeBoost;
      }
    } else if (blueDom) {
      float avgRG = 0.5 * (rgb.r + rgb.g);
      if (rgb.b > avgRG) {
        rgb.b = rgb.b - (rgb.b - avgRG) * u_spill * edgeBoost;
      }
    } else {
      float avgGB = 0.5 * (rgb.g + rgb.b);
      if (rgb.r > avgGB) {
        rgb.r = rgb.r - (rgb.r - avgGB) * u_spill * edgeBoost * 0.8;
      }
    }
  }

  gl_FragColor = vec4(rgb, c.a * alpha);
}
`;

class WebGLChromaKeyer {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private uniforms: {
    keyColor: WebGLUniformLocation | null;
    threshold: WebGLUniformLocation | null;
    smoothness: WebGLUniformLocation | null;
    spill: WebGLUniformLocation | null;
  } | null = null;
  private failed = false;

  private ensureInit(): boolean {
    if (this.failed || typeof document === 'undefined') return false;
    if (this.gl && this.program && this.texture && this.canvas) {
      if (this.gl.isContextLost()) {
        this.failed = true;
        return false;
      }
      return true;
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 360;
      const gl = canvas.getContext('webgl', {
        alpha: true,
        premultipliedAlpha: false,
        antialias: false,
        preserveDrawingBuffer: true,
      });
      if (!gl) {
        this.failed = true;
        return false;
      }

      const compile = (type: number, src: string) => {
        const sh = gl.createShader(type);
        if (!sh) return null;
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
          gl.deleteShader(sh);
          return null;
        }
        return sh;
      };

      const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
      const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
      if (!vs || !fs) {
        this.failed = true;
        return false;
      }

      const prog = gl.createProgram();
      if (!prog) {
        this.failed = true;
        return false;
      }
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        this.failed = true;
        return false;
      }

      gl.useProgram(prog);

      const posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW
      );
      const aPos = gl.getAttribLocation(prog, 'a_pos');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      const uvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]),
        gl.STATIC_DRAW
      );
      const aUv = gl.getAttribLocation(prog, 'a_uv');
      gl.enableVertexAttribArray(aUv);
      gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      this.canvas = canvas;
      this.gl = gl;
      this.program = prog;
      this.texture = tex;
      this.uniforms = {
        keyColor: gl.getUniformLocation(prog, 'u_keyColor'),
        threshold: gl.getUniformLocation(prog, 'u_threshold'),
        smoothness: gl.getUniformLocation(prog, 'u_smoothness'),
        spill: gl.getUniformLocation(prog, 'u_spill'),
      };
      return true;
    } catch {
      this.failed = true;
      return false;
    }
  }

  public process(
    sourceCanvas: HTMLCanvasElement,
    width: number,
    height: number,
    chromaKey: ChromaKeyConfig
  ): HTMLCanvasElement | null {
    if (!this.ensureInit() || !this.gl || !this.canvas || !this.program || !this.texture || !this.uniforms) {
      return null;
    }

    const gl = this.gl;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(this.program);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);

    const [kr, kg, kb] = hexToRgbNorm(chromaKey.color);
    const threshold = (chromaKey.similarity / 100) * 0.82 + 0.06;
    const smoothness = Math.max(0.02, (chromaKey.smoothness / 100) * 0.36);
    const spill = Math.max(0, Math.min(1, chromaKey.spill / 100));

    gl.uniform3f(this.uniforms.keyColor, kr, kg, kb);
    gl.uniform1f(this.uniforms.threshold, threshold);
    gl.uniform1f(this.uniforms.smoothness, smoothness);
    gl.uniform1f(this.uniforms.spill, spill);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return this.canvas;
  }
}

export const webglChromaKeyer = new WebGLChromaKeyer();
