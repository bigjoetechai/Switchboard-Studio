import type {
  CameraTransitionState,
  VirtualSetFitMode,
  VirtualSetInput,
  VirtualSetLayer,
  VirtualSetRect,
} from './types';
import { getVirtualSetTemplate, OVERVIEW_RECT } from './templates';
import {
  createCameraTransition,
  resolveViewTargetRect,
  sampleCameraTransition,
} from './cameraMath';
import {
  drawBoxPlaceholder,
  drawNoSignalCard,
  drawTemplateBackdrop,
  drawTemplateBordersOverlay,
} from './proceduralArt';

export interface VirtualSetFrameSourceRef {
  id: string;
  name: string;
  kind: 'video' | 'image' | 'canvas' | 'procedural' | 'nosignal';
  video?: HTMLVideoElement;
  image?: HTMLImageElement;
  canvas?: HTMLCanvasElement;
  width: number;
  height: number;
  renderProcedural?: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
}

export type VirtualSetSourceResolver = (
  sourceId: string,
  visitedIds: ReadonlySet<string>
) => VirtualSetFrameSourceRef | null;

const VERT_SHADER_SRC = `
attribute vec2 a_unitPos;
uniform vec4 u_layerRect; // x, y, w, h in world [0..1]
uniform vec4 u_camRect;   // x, y, w, h in world [0..1]
varying vec2 v_uv;

void main() {
  vec2 worldPos = u_layerRect.xy + a_unitPos * u_layerRect.zw;
  vec2 viewPos = (worldPos - u_camRect.xy) / max(u_camRect.zw, vec2(0.0001));
  vec2 clipPos = vec2(viewPos.x * 2.0 - 1.0, 1.0 - viewPos.y * 2.0);
  gl_Position = vec4(clipPos, 0.0, 1.0);
  v_uv = a_unitPos;
}
`;

const FRAG_SHADER_SRC = `
precision mediump float;
uniform sampler2D u_texture;
uniform vec4 u_uvRect;   // x, y, w, h source sampling rect (supports fit/crop)
uniform float u_fitMode; // 0.0 = crop/fill, 1.0 = fit (letterbox transparent/dark)
varying vec2 v_uv;

void main() {
  vec2 uv = u_uvRect.xy + v_uv * u_uvRect.zw;
  if (u_fitMode > 0.5 && (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0)) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  gl_FragColor = texture2D(u_texture, clamp(uv, 0.0, 1.0));
}
`;

interface LayerGpuEntry {
  texture: WebGLTexture | null;
  stagingCanvas: HTMLCanvasElement;
  stagingCtx: CanvasRenderingContext2D | null;
  lastSourceId: string | null;
  lastTemplateKey: string;
}

interface VirtualSetInstance {
  id: string;
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext | null;
  fallbackCtx: CanvasRenderingContext2D | null;
  program: WebGLProgram | null;
  quadBuffer: WebGLBuffer | null;
  aUnitPos: number;
  uLayerRect: WebGLUniformLocation | null;
  uCamRect: WebGLUniformLocation | null;
  uUvRect: WebGLUniformLocation | null;
  uFitMode: WebGLUniformLocation | null;
  uTexture: WebGLUniformLocation | null;
  layers: Map<string, LayerGpuEntry>;
  width: number;
  height: number;
  currentCamRect: VirtualSetRect;
  transition: CameraTransitionState | null;
  capturedStream: MediaStream | null;
  lastThumbnailAtMs: number;
  contextLost: boolean;
}

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createShaderProgram(gl: WebGLRenderingContext): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SHADER_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SHADER_SRC);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

/**
 * Computes source UV mapping rect inside a box so content honors fit or crop.
 */
function computeSourceUvRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  fitMode: VirtualSetFitMode
): [number, number, number, number] {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) {
    return [0, 0, 1, 1];
  }
  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;
  if (Math.abs(srcAspect - dstAspect) < 1e-3) {
    return [0, 0, 1, 1];
  }

  if (fitMode === 'crop') {
    if (srcAspect > dstAspect) {
      const uW = dstAspect / srcAspect;
      return [(1 - uW) * 0.5, 0, uW, 1];
    }
    const vH = srcAspect / dstAspect;
    return [0, (1 - vH) * 0.5, 1, vH];
  }

  // Fit mode: expand UV range beyond [0..1] on the shorter axis so shader letterboxes cleanly
  if (srcAspect > dstAspect) {
    const vH = srcAspect / dstAspect;
    return [0, (1 - vH) * 0.5, 1, vH];
  }
  const uW = dstAspect / srcAspect;
  return [(1 - uW) * 0.5, 0, uW, 1];
}

function isValidVideo(vid: HTMLVideoElement | undefined): vid is HTMLVideoElement {
  return Boolean(vid && vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0 && !vid.error);
}

function isValidImage(img: HTMLImageElement | undefined): img is HTMLImageElement {
  return Boolean(img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
}

function ensureStagingSize(entry: LayerGpuEntry, w: number, h: number): void {
  const tw = Math.max(64, Math.round(w));
  const th = Math.max(64, Math.round(h));
  if (entry.stagingCanvas.width !== tw || entry.stagingCanvas.height !== th) {
    entry.stagingCanvas.width = tw;
    entry.stagingCanvas.height = th;
  }
}

/**
 * Manages one WebGL composite canvas per Virtual Set input, smooth animated
 * virtual camera moves, GPU texture lifecycle, and low-res preview blitting.
 */
export class VirtualSetWebGLEngine {
  private readonly instances = new Map<string, VirtualSetInstance>();

  private initWebGL(inst: VirtualSetInstance): void {
    const gl = inst.canvas.getContext('webgl', {
      alpha: false,
      antialias: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) {
      inst.gl = null;
      inst.fallbackCtx = inst.canvas.getContext('2d');
      return;
    }

    const program = createShaderProgram(gl);
    if (!program) {
      inst.gl = null;
      inst.fallbackCtx = inst.canvas.getContext('2d');
      return;
    }

    const quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]),
      gl.STATIC_DRAW
    );

    inst.gl = gl;
    inst.fallbackCtx = null;
    inst.program = program;
    inst.quadBuffer = quadBuffer;
    inst.aUnitPos = gl.getAttribLocation(program, 'a_unitPos');
    inst.uLayerRect = gl.getUniformLocation(program, 'u_layerRect');
    inst.uCamRect = gl.getUniformLocation(program, 'u_camRect');
    inst.uUvRect = gl.getUniformLocation(program, 'u_uvRect');
    inst.uFitMode = gl.getUniformLocation(program, 'u_fitMode');
    inst.uTexture = gl.getUniformLocation(program, 'u_texture');

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  private getOrCreateInstance(
    vs: VirtualSetInput,
    width: number,
    height: number
  ): VirtualSetInstance {
    let inst = this.instances.get(vs.id);
    const targetW = Math.max(320, Math.round(width));
    const targetH = Math.max(180, Math.round(height));

    if (!inst) {
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;

      const initialRect = resolveViewTargetRect(vs, vs.camera.view, targetW / targetH);
      inst = {
        id: vs.id,
        canvas,
        gl: null,
        fallbackCtx: null,
        program: null,
        quadBuffer: null,
        aUnitPos: -1,
        uLayerRect: null,
        uCamRect: null,
        uUvRect: null,
        uFitMode: null,
        uTexture: null,
        layers: new Map(),
        width: targetW,
        height: targetH,
        currentCamRect: initialRect,
        transition: null,
        capturedStream: null,
        lastThumbnailAtMs: 0,
        contextLost: false,
      };

      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        if (inst) inst.contextLost = true;
      });
      canvas.addEventListener('webglcontextrestored', () => {
        if (!inst) return;
        inst.contextLost = false;
        inst.layers.forEach((entry) => {
          entry.texture = null;
          entry.lastTemplateKey = '';
        });
        this.initWebGL(inst);
      });

      this.initWebGL(inst);
      this.instances.set(vs.id, inst);
    } else if (
      inst.width !== targetW ||
      inst.height !== targetH
    ) {
      // Only resize upward or match exact project resolution without thrashing thumbnails
      if (targetW >= 640 && targetH >= 360) {
        inst.width = targetW;
        inst.height = targetH;
        inst.canvas.width = targetW;
        inst.canvas.height = targetH;
      }
    }

    return inst;
  }

  private ensureLayerGpuEntry(inst: VirtualSetInstance, layerId: string): LayerGpuEntry {
    let entry = inst.layers.get(layerId);
    if (!entry) {
      const stagingCanvas = document.createElement('canvas');
      stagingCanvas.width = 640;
      stagingCanvas.height = 360;
      entry = {
        texture: null,
        stagingCanvas,
        stagingCtx: stagingCanvas.getContext('2d'),
        lastSourceId: null,
        lastTemplateKey: '',
      };
      inst.layers.set(layerId, entry);
    }

    if (inst.gl && !entry.texture) {
      const tex = inst.gl.createTexture();
      if (tex) {
        inst.gl.bindTexture(inst.gl.TEXTURE_2D, tex);
        inst.gl.texParameteri(inst.gl.TEXTURE_2D, inst.gl.TEXTURE_WRAP_S, inst.gl.CLAMP_TO_EDGE);
        inst.gl.texParameteri(inst.gl.TEXTURE_2D, inst.gl.TEXTURE_WRAP_T, inst.gl.CLAMP_TO_EDGE);
        inst.gl.texParameteri(inst.gl.TEXTURE_2D, inst.gl.TEXTURE_MIN_FILTER, inst.gl.LINEAR);
        inst.gl.texParameteri(inst.gl.TEXTURE_2D, inst.gl.TEXTURE_MAG_FILTER, inst.gl.LINEAR);
        entry.texture = tex;
      }
    }
    return entry;
  }

  private releaseRemovedLayerTextures(
    inst: VirtualSetInstance,
    activeLayers: readonly VirtualSetLayer[]
  ): void {
    const validIds = new Set(activeLayers.map((l) => l.id));
    for (const [layerId, entry] of inst.layers.entries()) {
      const layer = activeLayers.find((l) => l.id === layerId);
      const sourceCleared = Boolean(layer && entry.lastSourceId && !layer.sourceId);
      if (!validIds.has(layerId)) {
        if (inst.gl && entry.texture) {
          inst.gl.deleteTexture(entry.texture);
        }
        inst.layers.delete(layerId);
      } else if (sourceCleared) {
        // Reset texture cache when a source is cleared so placeholder redraws immediately
        entry.lastSourceId = null;
        entry.lastTemplateKey = '';
      }
    }
  }

  /**
   * Starts a smooth ease-in-out camera transition from the current animated rect
   * to the target preset view. Interrupting mid-flight starts smoothly from the
   * exact current rect (no jumps).
   */
  transitionToView(
    vs: VirtualSetInput,
    viewKey: string,
    durationMs: number,
    nowMs: number = performance.now()
  ): VirtualSetRect {
    const inst = this.getOrCreateInstance(vs, 1280, 720);
    if (inst.transition) {
      const snap = sampleCameraTransition(inst.transition, nowMs);
      inst.currentCamRect = snap.rect;
    }

    const targetRect = resolveViewTargetRect(vs, viewKey, inst.width / Math.max(1, inst.height));
    if (durationMs <= 0) {
      inst.currentCamRect = targetRect;
      inst.transition = null;
    } else {
      inst.transition = createCameraTransition(inst.currentCamRect, targetRect, durationMs, nowMs);
    }
    return targetRect;
  }

  /**
   * Snaps the camera immediately to a target rect (used on Reset Position).
   */
  snapToOverview(inputId: string): void {
    const inst = this.instances.get(inputId);
    if (!inst) return;
    inst.transition = null;
    inst.currentCamRect = { ...OVERVIEW_RECT };
  }

  /**
   * Returns the current animated camera rect so users can save it into Overview B.
   */
  getCurrentCameraRect(inputId: string, nowMs: number = performance.now()): VirtualSetRect {
    const inst = this.instances.get(inputId);
    if (!inst) return { ...OVERVIEW_RECT };
    if (inst.transition) {
      const sample = sampleCameraTransition(inst.transition, nowMs);
      return sample.rect;
    }
    return { ...inst.currentCamRect };
  }

  private uploadLayerSource(
    inst: VirtualSetInstance,
    entry: LayerGpuEntry,
    layer: VirtualSetLayer,
    vs: VirtualSetInput,
    allVisited: ReadonlySet<string>,
    resolveSource: VirtualSetSourceResolver,
    isBordersOverlay: boolean
  ): { srcW: number; srcH: number; ready: boolean; canvasFallback: HTMLCanvasElement } {
    const gl = inst.gl;
    const template = getVirtualSetTemplate(vs.template);
    const layerW = Math.max(64, Math.round(layer.rect.w * inst.width));
    const layerH = Math.max(64, Math.round(layer.rect.h * inst.height));

    const bindTexSource = (
      source: TexImageSource,
      srcW: number,
      srcH: number
    ): void => {
      if (!gl || !entry.texture) return;
      gl.bindTexture(gl.TEXTURE_2D, entry.texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      void srcW;
      void srcH;
    };

    // Assigned input layer (works for Background, Borders, and Box1..BoxN)
    if (layer.sourceId) {
      const changed = entry.lastSourceId !== layer.sourceId;
      entry.lastSourceId = layer.sourceId;
      entry.lastTemplateKey = '';
      if (changed && gl && entry.texture) {
        // Clear old frame immediately while next frame uploads
        ensureStagingSize(entry, layerW, layerH);
      }

      const resolved = resolveSource(layer.sourceId, allVisited);
      if (resolved && resolved.kind === 'video' && isValidVideo(resolved.video)) {
        bindTexSource(resolved.video, resolved.video.videoWidth, resolved.video.videoHeight);
        if (!gl && entry.stagingCtx) {
          ensureStagingSize(entry, layerW, layerH);
          entry.stagingCtx.drawImage(resolved.video, 0, 0, entry.stagingCanvas.width, entry.stagingCanvas.height);
        }
        return {
          srcW: resolved.video.videoWidth,
          srcH: resolved.video.videoHeight,
          ready: true,
          canvasFallback: entry.stagingCanvas,
        };
      }
      if (resolved && resolved.kind === 'image' && isValidImage(resolved.image)) {
        bindTexSource(resolved.image, resolved.image.naturalWidth, resolved.image.naturalHeight);
        if (!gl && entry.stagingCtx) {
          ensureStagingSize(entry, layerW, layerH);
          entry.stagingCtx.drawImage(resolved.image, 0, 0, entry.stagingCanvas.width, entry.stagingCanvas.height);
        }
        return {
          srcW: resolved.image.naturalWidth,
          srcH: resolved.image.naturalHeight,
          ready: true,
          canvasFallback: entry.stagingCanvas,
        };
      }
      if (resolved && resolved.kind === 'canvas' && resolved.canvas && resolved.canvas.width > 0) {
        bindTexSource(resolved.canvas, resolved.canvas.width, resolved.canvas.height);
        if (!gl && entry.stagingCtx) {
          ensureStagingSize(entry, layerW, layerH);
          entry.stagingCtx.drawImage(resolved.canvas, 0, 0, entry.stagingCanvas.width, entry.stagingCanvas.height);
        }
        return {
          srcW: resolved.canvas.width,
          srcH: resolved.canvas.height,
          ready: true,
          canvasFallback: entry.stagingCanvas,
        };
      }
      if (resolved && resolved.kind === 'procedural' && resolved.renderProcedural && entry.stagingCtx) {
        ensureStagingSize(entry, Math.min(960, layerW), Math.min(540, layerH));
        entry.stagingCtx.clearRect(0, 0, entry.stagingCanvas.width, entry.stagingCanvas.height);
        resolved.renderProcedural(entry.stagingCtx, entry.stagingCanvas.width, entry.stagingCanvas.height);
        bindTexSource(entry.stagingCanvas, entry.stagingCanvas.width, entry.stagingCanvas.height);
        return {
          srcW: entry.stagingCanvas.width,
          srcH: entry.stagingCanvas.height,
          ready: true,
          canvasFallback: entry.stagingCanvas,
        };
      }

      // Source dropped / disconnected / missing -> show crisp NO SIGNAL graphic
      if (entry.stagingCtx) {
        ensureStagingSize(entry, Math.min(640, layerW), Math.min(360, layerH));
        const label = resolved?.name || layer.sourceId;
        drawNoSignalCard(entry.stagingCtx, entry.stagingCanvas.width, entry.stagingCanvas.height, label);
        bindTexSource(entry.stagingCanvas, entry.stagingCanvas.width, entry.stagingCanvas.height);
      }
      return {
        srcW: entry.stagingCanvas.width,
        srcH: entry.stagingCanvas.height,
        ready: true,
        canvasFallback: entry.stagingCanvas,
      };
    }

    // Unassigned layer: draw built-in template backdrop, numbered placeholder, or borders overlay
    entry.lastSourceId = null;
    if (entry.stagingCtx) {
      if (isBordersOverlay) {
        const key = `borders:${template.id}:${inst.width}x${inst.height}:${vs.layers
          .filter((l) => l.kind === 'box')
          .map((l) => `${l.id}:${l.visible}:${l.rect.x.toFixed(3)},${l.rect.y.toFixed(3)},${l.rect.w.toFixed(3)},${l.rect.h.toFixed(3)}`)
          .join('|')}`;
        if (entry.lastTemplateKey !== key) {
          ensureStagingSize(entry, inst.width, inst.height);
          drawTemplateBordersOverlay(
            entry.stagingCtx,
            entry.stagingCanvas.width,
            entry.stagingCanvas.height,
            vs.layers,
            template.borderColor,
            template.borderWidthPct
          );
          entry.lastTemplateKey = key;
        }
        bindTexSource(entry.stagingCanvas, entry.stagingCanvas.width, entry.stagingCanvas.height);
        return {
          srcW: entry.stagingCanvas.width,
          srcH: entry.stagingCanvas.height,
          ready: true,
          canvasFallback: entry.stagingCanvas,
        };
      }

      if (layer.kind === 'background') {
        const key = `bg:${template.id}:${inst.width}x${inst.height}`;
        if (entry.lastTemplateKey !== key) {
          ensureStagingSize(entry, inst.width, inst.height);
          drawTemplateBackdrop(
            entry.stagingCtx,
            entry.stagingCanvas.width,
            entry.stagingCanvas.height,
            template
          );
          entry.lastTemplateKey = key;
        }
        bindTexSource(entry.stagingCanvas, entry.stagingCanvas.width, entry.stagingCanvas.height);
        return {
          srcW: entry.stagingCanvas.width,
          srcH: entry.stagingCanvas.height,
          ready: true,
          canvasFallback: entry.stagingCanvas,
        };
      }

      // Box placeholder (big number "1", "2", ...)
      const boxNum = layer.boxNumber ?? 1;
      const key = `box:${template.id}:${boxNum}:${layerW}x${layerH}`;
      if (entry.lastTemplateKey !== key) {
        ensureStagingSize(entry, Math.min(640, layerW), Math.min(360, layerH));
        drawBoxPlaceholder(
          entry.stagingCtx,
          entry.stagingCanvas.width,
          entry.stagingCanvas.height,
          boxNum,
          template.borderColor
        );
        entry.lastTemplateKey = key;
      }
      bindTexSource(entry.stagingCanvas, entry.stagingCanvas.width, entry.stagingCanvas.height);
    }

    return {
      srcW: entry.stagingCanvas.width,
      srcH: entry.stagingCanvas.height,
      ready: true,
      canvasFallback: entry.stagingCanvas,
    };
  }

  private renderSceneWithCamRect(
    inst: VirtualSetInstance,
    vs: VirtualSetInput,
    camRect: VirtualSetRect,
    uploadEntries: Map<string, { srcW: number; srcH: number; canvasFallback: HTMLCanvasElement }>,
    drawOrder: readonly VirtualSetLayer[]
  ): void {
    const gl = inst.gl;
    if (gl && inst.program && inst.quadBuffer && !inst.contextLost) {
      gl.viewport(0, 0, inst.width, inst.height);
      gl.clearColor(0.02, 0.04, 0.08, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(inst.program);

      gl.bindBuffer(gl.ARRAY_BUFFER, inst.quadBuffer);
      gl.enableVertexAttribArray(inst.aUnitPos);
      gl.vertexAttribPointer(inst.aUnitPos, 2, gl.FLOAT, false, 0, 0);
      gl.uniform4f(inst.uCamRect, camRect.x, camRect.y, camRect.w, camRect.h);
      gl.uniform1i(inst.uTexture, 0);
      gl.activeTexture(gl.TEXTURE0);

      for (const layer of drawOrder) {
        if (!layer.visible) continue;
        const entry = inst.layers.get(layer.id);
        const info = uploadEntries.get(layer.id);
        if (!entry?.texture || !info) continue;

        const isBox = layer.kind === 'box' && Boolean(layer.sourceId);
        const uvRect = isBox
          ? computeSourceUvRect(
              info.srcW,
              info.srcH,
              layer.rect.w * inst.width,
              layer.rect.h * inst.height,
              vs.camera.fitMode
            )
          : ([0, 0, 1, 1] as [number, number, number, number]);

        gl.bindTexture(gl.TEXTURE_2D, entry.texture);
        gl.uniform4f(inst.uLayerRect, layer.rect.x, layer.rect.y, layer.rect.w, layer.rect.h);
        gl.uniform4f(inst.uUvRect, uvRect[0], uvRect[1], uvRect[2], uvRect[3]);
        gl.uniform1f(inst.uFitMode, isBox && vs.camera.fitMode === 'fit' ? 1.0 : 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      return;
    }

    // 2D fallback when WebGL context is unavailable
    const ctx = inst.fallbackCtx;
    if (!ctx) return;
    ctx.save();
    ctx.fillStyle = '#050A14';
    ctx.fillRect(0, 0, inst.width, inst.height);
    const sx = 1 / Math.max(0.0001, camRect.w);
    const sy = 1 / Math.max(0.0001, camRect.h);
    ctx.scale(sx, sy);
    ctx.translate(-camRect.x * inst.width, -camRect.y * inst.height);
    for (const layer of drawOrder) {
      if (!layer.visible) continue;
      const info = uploadEntries.get(layer.id);
      if (!info) continue;
      ctx.drawImage(
        info.canvasFallback,
        layer.rect.x * inst.width,
        layer.rect.y * inst.height,
        layer.rect.w * inst.width,
        layer.rect.h * inst.height
      );
    }
    ctx.restore();
  }

  /**
   * Renders one composite frame for a Virtual Set input and returns its single
   * WebGL canvas ready to draw into Preview, Program, Recording, or NDI/OMT.
   */
  renderComposite(
    vs: VirtualSetInput,
    width: number,
    height: number,
    timeMs: number,
    visitedIds: ReadonlySet<string>,
    resolveSource: VirtualSetSourceResolver
  ): HTMLCanvasElement {
    const inst = this.getOrCreateInstance(vs, width, height);
    this.releaseRemovedLayerTextures(inst, vs.layers);

    // Advance camera animation smoothly (or snap if no active transition)
    if (inst.transition) {
      const sample = sampleCameraTransition(inst.transition, timeMs);
      inst.currentCamRect = sample.rect;
      if (sample.done) {
        inst.transition = null;
      }
    } else {
      const desired = resolveViewTargetRect(vs, vs.camera.view, inst.width / Math.max(1, inst.height));
      inst.currentCamRect = desired;
    }

    const nextVisited = new Set(visitedIds);
    nextVisited.add(vs.id);

    // Strict draw order: Background -> Box layers -> Borders on top
    const drawOrder: VirtualSetLayer[] = [
      ...vs.layers.filter((l) => l.kind === 'background'),
      ...vs.layers.filter((l) => l.kind === 'box'),
      ...vs.layers.filter((l) => l.kind === 'borders'),
    ];

    const uploadEntries = new Map<string, { srcW: number; srcH: number; canvasFallback: HTMLCanvasElement }>();
    for (const layer of drawOrder) {
      if (!layer.visible) continue;
      const entry = this.ensureLayerGpuEntry(inst, layer.id);
      const uploaded = this.uploadLayerSource(
        inst,
        entry,
        layer,
        vs,
        nextVisited,
        resolveSource,
        layer.kind === 'borders' && !layer.sourceId
      );
      uploadEntries.set(layer.id, uploaded);
    }

    this.renderSceneWithCamRect(inst, vs, inst.currentCamRect, uploadEntries, drawOrder);
    return inst.canvas;
  }

  /**
   * Renders low-resolution preset thumbnails (Overview A, Overview B, Box 1..N)
   * using the same single WebGL canvas without spawning extra WebGL contexts.
   */
  renderViewThumbnails(
    vs: VirtualSetInput,
    thumbnailCanvases: ReadonlyMap<string, HTMLCanvasElement>,
    timeMs: number,
    resolveSource: VirtualSetSourceResolver
  ): void {
    if (thumbnailCanvases.size === 0) return;
    const inst = this.instances.get(vs.id);
    if (!inst) return;
    if (timeMs - inst.lastThumbnailAtMs < 60) return;
    inst.lastThumbnailAtMs = timeMs;

    const drawOrder: VirtualSetLayer[] = [
      ...vs.layers.filter((l) => l.kind === 'background'),
      ...vs.layers.filter((l) => l.kind === 'box'),
      ...vs.layers.filter((l) => l.kind === 'borders'),
    ];
    const uploadEntries = new Map<string, { srcW: number; srcH: number; canvasFallback: HTMLCanvasElement }>();
    const visited = new Set<string>([vs.id]);
    for (const layer of drawOrder) {
      if (!layer.visible) continue;
      const entry = inst.layers.get(layer.id);
      if (!entry) continue;
      const uploaded = this.uploadLayerSource(
        inst,
        entry,
        layer,
        vs,
        visited,
        resolveSource,
        layer.kind === 'borders' && !layer.sourceId
      );
      uploadEntries.set(layer.id, uploaded);
    }

    const savedCamRect = inst.currentCamRect;
    thumbnailCanvases.forEach((thumbCanvas, viewKey) => {
      const targetRect = resolveViewTargetRect(vs, viewKey, inst.width / Math.max(1, inst.height));
      this.renderSceneWithCamRect(inst, vs, targetRect, uploadEntries, drawOrder);
      const tctx = thumbCanvas.getContext('2d');
      if (tctx) {
        tctx.drawImage(inst.canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
      }
    });

    // Restore live composite frame for Program / Preview / captureStream
    this.renderSceneWithCamRect(inst, vs, savedCamRect, uploadEntries, drawOrder);
  }

  /**
   * Returns the live composite WebGL canvas for a Virtual Set input.
   */
  getCanvas(inputId: string): HTMLCanvasElement | null {
    return this.instances.get(inputId)?.canvas ?? null;
  }

  /**
   * Exposes the composite WebGL canvas as a live MediaStream for recording / NDI / OMT.
   */
  captureStream(inputId: string, fps = 30): MediaStream | null {
    const inst = this.instances.get(inputId);
    if (!inst || typeof inst.canvas.captureStream !== 'function') return null;
    if (!inst.capturedStream) {
      inst.capturedStream = inst.canvas.captureStream(Math.max(1, Math.min(60, fps)));
    }
    return inst.capturedStream;
  }

  /**
   * Frees all WebGL textures, buffers, shaders, staging canvases, and captured tracks.
   */
  dispose(inputId: string): void {
    const inst = this.instances.get(inputId);
    if (!inst) return;

    if (inst.capturedStream) {
      inst.capturedStream.getTracks().forEach((track) => track.stop());
      inst.capturedStream = null;
    }

    const gl = inst.gl;
    if (gl && !inst.contextLost) {
      inst.layers.forEach((entry) => {
        if (entry.texture) gl.deleteTexture(entry.texture);
      });
      if (inst.quadBuffer) gl.deleteBuffer(inst.quadBuffer);
      if (inst.program) gl.deleteProgram(inst.program);
      const loseExt = gl.getExtension('WEBGL_lose_context');
      loseExt?.loseContext();
    }

    inst.layers.clear();
    this.instances.delete(inputId);
  }

  disposeAll(): void {
    for (const id of Array.from(this.instances.keys())) {
      this.dispose(id);
    }
  }
}

export const virtualSetEngine = new VirtualSetWebGLEngine();
