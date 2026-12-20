/**
 * WebGL BGRA-to-RGBA texture upload renderer for Open Media Transport video frames.
 * Automatically falls back to Canvas 2D byte-swizzling when WebGL is unavailable.
 */
const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = vec2((a_pos.x + 1.0) * 0.5, 1.0 - (a_pos.y + 1.0) * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// libomt emits BGRA pixel layout; upload as RGBA and swap R/B directly on the GPU
const FRAG_SRC = `
precision mediump float;
uniform sampler2D u_tex;
varying vec2 v_uv;
void main() {
  vec4 c = texture2D(u_tex, v_uv);
  gl_FragColor = vec4(c.b, c.g, c.r, c.a);
}
`;

export class OmtWebglRenderer {
  public readonly canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private texture: WebGLTexture | null = null;
  private program: WebGLProgram | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private imgData: ImageData | null = null;
  private mode: 'webgl' | '2d' = 'webgl';
  private width = 0;
  private height = 0;
  private hasFrame = false;

  constructor(canvas?: HTMLCanvasElement) {
    this.canvas = canvas || document.createElement('canvas');
    this.canvas.width = 1280;
    this.canvas.height = 720;
    this.initContext();
  }

  private initContext() {
    try {
      const gl = this.canvas.getContext('webgl', {
        alpha: false,
        antialias: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      if (gl) {
        const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
        const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
        if (vs && fs) {
          const prog = gl.createProgram();
          if (prog) {
            gl.attachShader(prog, vs);
            gl.attachShader(prog, fs);
            gl.linkProgram(prog);
            if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
              gl.useProgram(prog);
              const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
              const vbo = gl.createBuffer();
              gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
              gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
              const aPos = gl.getAttribLocation(prog, 'a_pos');
              gl.enableVertexAttribArray(aPos);
              gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

              const tex = gl.createTexture();
              gl.bindTexture(gl.TEXTURE_2D, tex);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

              this.gl = gl;
              this.program = prog;
              this.texture = tex;
              this.mode = 'webgl';
              return;
            }
          }
        }
      }
    } catch {
      // fall through to 2D canvas
    }

    this.mode = '2d';
    this.ctx2d = this.canvas.getContext('2d');
  }

  private compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  getRenderMode(): 'webgl' | '2d' {
    return this.mode;
  }

  hasRenderedFrame(): boolean {
    return this.hasFrame;
  }

  renderBgraFrame(width: number, height: number, stride: number, buffer: ArrayBuffer) {
    if (width <= 0 || height <= 0 || buffer.byteLength < width * height * 4) return;
    if (this.width !== width || this.height !== height) {
      this.width = width;
      this.height = height;
      this.canvas.width = width;
      this.canvas.height = height;
      this.imgData = null;
      if (this.gl) {
        this.gl.viewport(0, 0, width, height);
      }
    }

    const bytes = new Uint8Array(buffer);
    const tightRowBytes = width * 4;

    if (this.mode === 'webgl' && this.gl && this.texture) {
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      if (stride > tightRowBytes) {
        // Pack padded stride rows tightly before texImage2D (WebGL1 lacks UNPACK_ROW_LENGTH)
        const packed = new Uint8Array(tightRowBytes * height);
        for (let y = 0; y < height; y++) {
          packed.set(bytes.subarray(y * stride, y * stride + tightRowBytes), y * tightRowBytes);
        }
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, packed);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      this.hasFrame = true;
      return;
    }

    // Canvas 2D fallback (swizzle BGRA -> RGBA)
    const ctx = this.ctx2d;
    if (!ctx) return;
    if (!this.imgData || this.imgData.width !== width || this.imgData.height !== height) {
      this.imgData = ctx.createImageData(width, height);
    }
    const dst = this.imgData.data;
    const srcStride = stride >= tightRowBytes ? stride : tightRowBytes;
    for (let y = 0; y < height; y++) {
      let sOff = y * srcStride;
      let dOff = y * tightRowBytes;
      for (let x = 0; x < width; x++) {
        dst[dOff] = bytes[sOff + 2];     // R
        dst[dOff + 1] = bytes[sOff + 1]; // G
        dst[dOff + 2] = bytes[sOff];     // B
        dst[dOff + 3] = 255;             // A
        sOff += 4;
        dOff += 4;
      }
    }
    ctx.putImageData(this.imgData, 0, 0);
    this.hasFrame = true;
  }

  dispose() {
    if (this.gl) {
      if (this.texture) this.gl.deleteTexture(this.texture);
      if (this.program) this.gl.deleteProgram(this.program);
      this.gl = null;
    }
    this.texture = null;
    this.program = null;
    this.ctx2d = null;
    this.imgData = null;
    this.hasFrame = false;
  }
}
