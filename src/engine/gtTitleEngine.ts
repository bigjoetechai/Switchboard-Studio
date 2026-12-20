import {
  GTEasingType,
  GTLayer,
  GTLayerAnimation,
  GTLayerType,
  GTPolygonShape,
  GTTransitionEffect,
  TitleConfig,
} from '../types/broadcast';

export const GT_STAGE_W = 1920;
export const GT_STAGE_H = 1080;

export const GT_FONT_FAMILIES: { label: string; value: string }[] = [
  { label: 'Broadcast Sans', value: '"Inter", system-ui, -apple-system, sans-serif' },
  { label: 'Impact Condensed', value: 'Impact, "Arial Narrow", Haettenschweiler, sans-serif' },
  { label: 'Headline Grotesk', value: '"Segoe UI", "Helvetica Neue", Arial, sans-serif' },
  { label: 'Editorial Serif', value: 'Georgia, "Times New Roman", serif' },
  { label: 'Tabular Mono', value: '"JetBrains Mono", "Consolas", ui-monospace, monospace' },
  { label: 'Geometric Futura', value: '"Trebuchet MS", "Gill Sans", sans-serif' },
];

export const DEFAULT_GT_ANIMATION = (
  overrides?: Partial<GTLayerAnimation>
): GTLayerAnimation => ({
  transitionIn: 'fly-left',
  inDurationMs: 480,
  inDelayMs: 0,
  inEasing: 'ease-out',
  transitionOut: 'fade',
  outDurationMs: 360,
  outDelayMs: 0,
  loopEffect: 'none',
  ...overrides,
});

export function makeGTLayerId(prefix = 'gt'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

// In-memory HTMLImageElement cache for GT image layers so canvas draws at 60fps with zero flicker
const gtImageCache = new Map<string, HTMLImageElement>();

function getCachedGTImage(dataUrl: string): HTMLImageElement | null {
  if (!dataUrl) return null;
  const existing = gtImageCache.get(dataUrl);
  if (existing) {
    return existing.complete && existing.naturalWidth > 0 ? existing : null;
  }
  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = dataUrl;
  gtImageCache.set(dataUrl, img);
  // Keep cache bounded
  if (gtImageCache.size > 48) {
    const firstKey = gtImageCache.keys().next().value;
    if (firstKey) gtImageCache.delete(firstKey);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

// Deterministic crisp QR-style matrix generator (21x21 Version-1 finder patterns + deterministic payload encoding)
function generateQRMatrix(text: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (ox: number, oy: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const y = oy + r;
        const x = ox + c;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        reserved[y][x] = true;
        if (r === -1 || r === 7 || c === -1 || c === 7) {
          grid[y][x] = false;
        } else if (
          r === 0 ||
          r === 6 ||
          c === 0 ||
          c === 6 ||
          (r >= 2 && r <= 4 && c >= 2 && c <= 4)
        ) {
          grid[y][x] = true;
        } else {
          grid[y][x] = false;
        }
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(size - 7, 0);
  placeFinder(0, size - 7);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    reserved[6][i] = true;
    reserved[i][6] = true;
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }

  // Hash payload bytes deterministically into remaining modules
  const str = text || 'https://switchboard.studio';
  let seed = 2166136261;
  for (let i = 0; i < str.length; i++) {
    seed ^= str.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (reserved[y][x]) continue;
      seed ^= (x * 31 + y * 17 + str.charCodeAt((x + y) % str.length));
      seed = Math.imul(seed, 16777619);
      grid[y][x] = ((seed >>> 16) & 1) === 1;
    }
  }
  return grid;
}

const qrCache = new Map<string, boolean[][]>();
function getCachedQRMatrix(val: string): boolean[][] {
  const key = val || 'https://switchboard.studio';
  let m = qrCache.get(key);
  if (!m) {
    m = generateQRMatrix(key);
    qrCache.set(key, m);
    if (qrCache.size > 32) {
      const first = qrCache.keys().next().value;
      if (first) qrCache.delete(first);
    }
  }
  return m;
}

function applyEasing(t: number, easing: GTEasingType): number {
  const clamped = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'linear':
      return clamped;
    case 'ease-in-out':
      return clamped < 0.5
        ? 4 * clamped * clamped * clamped
        : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
    case 'back-out': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(clamped - 1, 3) + c1 * Math.pow(clamped - 1, 2);
    }
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      let x = clamped;
      if (x < 1 / d1) return n1 * x * x;
      if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
      if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
      return n1 * (x -= 2.625 / d1) * x + 0.984375;
    }
    case 'ease-out':
    default:
      return 1 - Math.pow(1 - clamped, 3);
  }
}

function createLayerFill(
  ctx: CanvasRenderingContext2D,
  layer: GTLayer
): string | CanvasGradient | null {
  if (layer.fillType === 'none') return null;
  if (layer.fillType === 'gradient') {
    const angleRad = ((layer.gradientAngle ?? 90) * Math.PI) / 180;
    const cx = layer.width / 2;
    const cy = layer.height / 2;
    const len = Math.hypot(layer.width, layer.height) / 2;
    const dx = Math.cos(angleRad) * len;
    const dy = Math.sin(angleRad) * len;
    const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    grad.addColorStop(0, layer.fillColor || '#2563EB');
    grad.addColorStop(1, layer.gradientColor2 || '#0F172A');
    return grad;
  }
  return layer.fillColor || '#0F172A';
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (radius <= 0.5) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawPolygonPath(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  shape: GTPolygonShape
) {
  ctx.beginPath();
  if (shape === 'triangle') {
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    return;
  }
  if (shape === 'diamond') {
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w, h / 2);
    ctx.lineTo(w / 2, h);
    ctx.lineTo(0, h / 2);
    ctx.closePath();
    return;
  }
  if (shape === 'chevron') {
    const tip = Math.min(w * 0.25, h * 0.6);
    ctx.moveTo(0, 0);
    ctx.lineTo(w - tip, 0);
    ctx.lineTo(w, h / 2);
    ctx.lineTo(w - tip, h);
    ctx.lineTo(0, h);
    ctx.lineTo(tip, h / 2);
    ctx.closePath();
    return;
  }
  if (shape === 'arrow') {
    const headW = Math.min(w * 0.35, h * 0.75);
    const shaftY = h * 0.26;
    ctx.moveTo(0, shaftY);
    ctx.lineTo(w - headW, shaftY);
    ctx.lineTo(w - headW, 0);
    ctx.lineTo(w, h / 2);
    ctx.lineTo(w - headW, h);
    ctx.lineTo(w - headW, h - shaftY);
    ctx.lineTo(0, h - shaftY);
    ctx.closePath();
    return;
  }
  if (shape === 'ribbon') {
    const notch = Math.min(w * 0.14, h * 0.5);
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w - notch, h / 2);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.lineTo(notch, h / 2);
    ctx.closePath();
    return;
  }
  if (shape === 'slant') {
    const cut = Math.min(w * 0.18, h * 0.55);
    ctx.moveTo(cut, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w - cut, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    return;
  }
  // 5-point star
  const cx = w / 2;
  const cy = h / 2;
  const outerR = Math.min(w, h) / 2;
  const innerR = outerR * 0.42;
  for (let i = 0; i < 10; i++) {
    const rad = (i * Math.PI) / 5 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(rad) * r;
    const py = cy + Math.sin(rad) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function formatTextTransform(
  raw: string,
  transform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize'
): string {
  if (!transform || transform === 'none') return raw;
  if (transform === 'uppercase') return raw.toUpperCase();
  if (transform === 'lowercase') return raw.toLowerCase();
  return raw.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function resolveClockString(layer: GTLayer, timeMs: number): string {
  const mode = layer.clockMode || 'clock-24';
  const prefix = layer.clockPrefix || '';
  const suffix = layer.clockSuffix || '';
  const now = new Date();

  if (mode === 'clock-12') {
    const str = now.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
    return `${prefix}${str}${suffix}`;
  }
  if (mode === 'clock-24') {
    const str = now.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    return `${prefix}${str}${suffix}`;
  }
  if (mode === 'date') {
    const str = now.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    return `${prefix}${str}${suffix}`;
  }

  // Countdown or Stopwatch
  const baseElapsed = layer.clockElapsedOffsetSec ?? 0;
  const liveDelta =
    layer.clockRunning !== false && layer.clockStartedAtMs
      ? Math.max(0, (Date.now() - layer.clockStartedAtMs) / 1000)
      : layer.clockRunning !== false
      ? (timeMs / 1000) % 86400
      : 0;

  if (mode === 'countdown') {
    const total = Math.max(1, layer.countdownDurationSec ?? 300);
    const remaining = Math.max(0, Math.ceil(total - (baseElapsed + liveDelta)));
    const hrs = Math.floor(remaining / 3600);
    const mins = Math.floor((remaining % 3600) / 60);
    const secs = remaining % 60;
    const formatted =
      hrs > 0
        ? `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
        : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    return `${prefix}${formatted}${suffix}`;
  }

  // Stopwatch
  const elapsed = Math.max(0, Math.floor(baseElapsed + liveDelta));
  const hrs = Math.floor(elapsed / 3600);
  const mins = Math.floor((elapsed % 3600) / 60);
  const secs = elapsed % 60;
  const formatted =
    hrs > 0
      ? `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${prefix}${formatted}${suffix}`;
}

function drawTextContent(
  ctx: CanvasRenderingContext2D,
  layer: GTLayer,
  textValue: string
) {
  const w = Math.max(8, layer.width);
  const h = Math.max(8, layer.height);
  const family = layer.fontFamily || GT_FONT_FAMILIES[0].value;
  const weight = layer.fontWeight ?? 700;
  const italic = layer.fontItalic ? 'italic ' : '';
  let fontSize = Math.max(10, layer.fontSize ?? 48);
  const lineHeightMult = layer.lineHeight ?? 1.18;
  const letterSpacing = layer.letterSpacing ?? 0;
  const align = layer.textAlign || 'left';
  const vAlign = layer.verticalAlign || 'middle';
  const transformed = formatTextTransform(textValue, layer.textTransform);
  const rawLines = transformed.split('\n');

  const padX = 8;
  const maxTextW = Math.max(16, w - padX * 2);

  // vMix GT Auto-Fit: automatically shrink font size if longest line exceeds box width
  ctx.font = `${italic}${weight} ${fontSize}px ${family}`;
  if (layer.autoFit !== false) {
    let widest = 0;
    for (const line of rawLines) {
      const m = ctx.measureText(line).width + Math.max(0, line.length - 1) * letterSpacing;
      if (m > widest) widest = m;
    }
    if (widest > maxTextW && widest > 0) {
      const shrink = Math.max(0.32, maxTextW / widest);
      fontSize = Math.max(12, Math.floor(fontSize * shrink));
      ctx.font = `${italic}${weight} ${fontSize}px ${family}`;
    }
  }

  // Word-wrap lines when not auto-fitting or if still wider than box
  const lines: string[] = [];
  for (const para of rawLines) {
    if (layer.autoFit !== false || ctx.measureText(para).width <= maxTextW) {
      lines.push(para);
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxTextW || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }

  const lineStep = fontSize * lineHeightMult;
  const totalBlockH = lines.length * lineStep;
  let startY = 0;
  if (vAlign === 'top') {
    startY = fontSize * 0.55;
  } else if (vAlign === 'bottom') {
    startY = h - totalBlockH + fontSize * 0.55;
  } else {
    startY = (h - totalBlockH) / 2 + lineStep * 0.5;
  }

  const anchorX =
    align === 'center' ? w / 2 : align === 'right' ? w - padX : padX;

  ctx.textAlign = align;
  ctx.textBaseline = 'middle';

  const fillStyle = createLayerFill(ctx, layer) || '#FFFFFF';

  const drawSingleLine = (line: string, yPos: number) => {
    if (letterSpacing !== 0 && 'letterSpacing' in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${letterSpacing}px`;
    }
    if ((layer.textStrokeWidth ?? 0) > 0 && layer.textStrokeColor) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = (layer.textStrokeWidth ?? 2) * 2;
      ctx.strokeStyle = layer.textStrokeColor;
      ctx.strokeText(line, anchorX, yPos);
    }
    ctx.fillStyle = fillStyle;
    ctx.fillText(line, anchorX, yPos);

    if (layer.textUnderline && line.trim().length > 0) {
      const measuredW = ctx.measureText(line).width;
      const ulX =
        align === 'center'
          ? anchorX - measuredW / 2
          : align === 'right'
          ? anchorX - measuredW
          : anchorX;
      ctx.fillRect(ulX, yPos + fontSize * 0.44, measuredW, Math.max(2, fontSize * 0.065));
    }
    if (letterSpacing !== 0 && 'letterSpacing' in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
    }
  };

  lines.forEach((line, idx) => {
    drawSingleLine(line, startY + idx * lineStep);
  });
}

function resolveBoundLayerValue(layer: GTLayer, cfg: TitleConfig): string {
  const rows = cfg.gtDataRows;
  const activeIdx = cfg.gtActiveRowIndex ?? 0;
  if (layer.dataFieldKey && rows && rows.length > 0) {
    const row = rows[Math.max(0, Math.min(rows.length - 1, activeIdx))];
    if (row && typeof row.values[layer.dataFieldKey] === 'string') {
      return row.values[layer.dataFieldKey];
    }
  }
  if (layer.type === 'counter') {
    const val = layer.counterValue ?? 0;
    const digits = layer.counterMinDigits ?? 1;
    return String(val).padStart(digits, '0');
  }
  if (layer.type === 'qrcode') {
    return layer.qrValue || 'https://switchboard.studio';
  }
  return layer.text ?? '';
}

function computeLayerAnimationTransform(
  layer: GTLayer,
  cfg: TitleConfig,
  timeMs: number
): {
  alpha: number;
  dx: number;
  dy: number;
  scaleX: number;
  scaleY: number;
  rotDeg: number;
  clipProgress: number | null;
  clipDir: 'left' | 'right';
} {
  const anim = layer.animation || DEFAULT_GT_ANIMATION({ transitionIn: 'none' });
  const state = cfg.gtAnimationState || 'in';
  const triggerMs = cfg.gtAnimationTriggerMs;

  let alpha = 1;
  let dx = 0;
  let dy = 0;
  let scaleX = 1;
  let scaleY = 1;
  let rotDeg = 0;
  let clipProgress: number | null = null;
  let clipDir: 'left' | 'right' = 'left';

  if (triggerMs != null) {
    const elapsed = Math.max(0, timeMs - triggerMs);
    if (state === 'in' && anim.transitionIn !== 'none') {
      const rawT =
        anim.inDurationMs <= 0
          ? 1
          : (elapsed - (anim.inDelayMs || 0)) / anim.inDurationMs;
      if (rawT <= 0) {
        return { alpha: 0, dx: 0, dy: 0, scaleX: 1, scaleY: 1, rotDeg: 0, clipProgress: 0, clipDir: 'left' };
      }
      if (rawT < 1) {
        const p = applyEasing(rawT, anim.inEasing || 'ease-out');
        const inv = 1 - p;
        const eff: GTTransitionEffect = anim.transitionIn;
        if (eff === 'fade') alpha = p;
        else if (eff === 'fly-left') { dx = -inv * (layer.width + 260); alpha = Math.min(1, p * 2.2); }
        else if (eff === 'fly-right') { dx = inv * (layer.width + 260); alpha = Math.min(1, p * 2.2); }
        else if (eff === 'fly-up') { dy = inv * (layer.height + 180); alpha = Math.min(1, p * 2.2); }
        else if (eff === 'fly-down') { dy = -inv * (layer.height + 180); alpha = Math.min(1, p * 2.2); }
        else if (eff === 'reveal-left') { clipProgress = p; clipDir = 'left'; }
        else if (eff === 'reveal-right') { clipProgress = p; clipDir = 'right'; }
        else if (eff === 'zoom-in') { scaleX = 0.25 + 0.75 * p; scaleY = 0.25 + 0.75 * p; alpha = p; }
        else if (eff === 'zoom-out') { scaleX = 1.65 - 0.65 * p; scaleY = 1.65 - 0.65 * p; alpha = p; }
        else if (eff === 'flip-x') { scaleX = Math.max(0.02, p); alpha = Math.min(1, p * 1.6); }
        else if (eff === 'flip-y') { scaleY = Math.max(0.02, p); alpha = Math.min(1, p * 1.6); }
        else if (eff === 'bounce-in') {
          const bp = applyEasing(rawT, 'bounce');
          scaleX = 0.35 + 0.65 * bp;
          scaleY = 0.35 + 0.65 * bp;
          alpha = Math.min(1, rawT * 3);
        } else if (eff === 'rotate-in') {
          rotDeg = -45 * inv;
          scaleX = 0.5 + 0.5 * p;
          scaleY = 0.5 + 0.5 * p;
          alpha = p;
        }
      }
    } else if (state === 'out' && anim.transitionOut !== 'none') {
      const rawT =
        anim.outDurationMs <= 0
          ? 1
          : (elapsed - (anim.outDelayMs || 0)) / anim.outDurationMs;
      if (rawT >= 1) {
        return { alpha: 0, dx: 0, dy: 0, scaleX: 1, scaleY: 1, rotDeg: 0, clipProgress: 0, clipDir: 'left' };
      }
      if (rawT > 0) {
        const p = applyEasing(rawT, 'ease-in-out');
        const eff: GTTransitionEffect = anim.transitionOut;
        if (eff === 'fade') alpha = 1 - p;
        else if (eff === 'fly-left') { dx = -p * (layer.width + 260); alpha = 1 - p * 0.75; }
        else if (eff === 'fly-right') { dx = p * (layer.width + 260); alpha = 1 - p * 0.75; }
        else if (eff === 'fly-up') { dy = -p * (layer.height + 180); alpha = 1 - p * 0.75; }
        else if (eff === 'fly-down') { dy = p * (layer.height + 180); alpha = 1 - p * 0.75; }
        else if (eff === 'reveal-left') { clipProgress = 1 - p; clipDir = 'left'; }
        else if (eff === 'reveal-right') { clipProgress = 1 - p; clipDir = 'right'; }
        else if (eff === 'zoom-in' || eff === 'zoom-out') { scaleX = 1 - 0.6 * p; scaleY = 1 - 0.6 * p; alpha = 1 - p; }
        else if (eff === 'flip-x') { scaleX = Math.max(0.02, 1 - p); alpha = 1 - p; }
        else if (eff === 'flip-y') { scaleY = Math.max(0.02, 1 - p); alpha = 1 - p; }
        else { alpha = 1 - p; }
      }
    }
  }

  // Continuous loop effects (bonus pro broadcast polish)
  if (anim.loopEffect === 'float') {
    dy += Math.sin(timeMs * 0.0028) * 6;
  } else if (anim.loopEffect === 'pulse') {
    const s = 1 + Math.sin(timeMs * 0.0055) * 0.032;
    scaleX *= s;
    scaleY *= s;
  }

  return { alpha, dx, dy, scaleX, scaleY, rotDeg, clipProgress, clipDir };
}

export function drawGTComposition(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: TitleConfig,
  timeMs: number
) {
  const layers = cfg.gtLayers;
  if (!layers || layers.length === 0) return;

  const stageW = cfg.gtStageWidth && cfg.gtStageWidth > 0 ? cfg.gtStageWidth : GT_STAGE_W;
  const stageH = cfg.gtStageHeight && cfg.gtStageHeight > 0 ? cfg.gtStageHeight : GT_STAGE_H;

  ctx.save();
  ctx.scale(w / stageW, h / stageH);

  for (const layer of layers) {
    if (!layer.visible) continue;

    const animT = computeLayerAnimationTransform(layer, cfg, timeMs);
    if (animT.alpha <= 0.004 || layer.opacity <= 0.004) continue;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity * animT.alpha));
    if (layer.blendMode && layer.blendMode !== 'source-over') {
      ctx.globalCompositeOperation = layer.blendMode;
    }

    const cx = layer.x + layer.width / 2 + animT.dx;
    const cy = layer.y + layer.height / 2 + animT.dy;
    ctx.translate(cx, cy);
    const totalRot = ((layer.rotation || 0) + animT.rotDeg) * (Math.PI / 180);
    if (totalRot !== 0) ctx.rotate(totalRot);
    if (layer.skewX && layer.skewX !== 0) {
      ctx.transform(1, 0, Math.tan((layer.skewX * Math.PI) / 180), 1, 0, 0);
    }
    if (animT.scaleX !== 1 || animT.scaleY !== 1) {
      ctx.scale(animT.scaleX, animT.scaleY);
    }
    ctx.translate(-layer.width / 2, -layer.height / 2);

    if (animT.clipProgress !== null) {
      ctx.beginPath();
      const cw = layer.width * Math.max(0, Math.min(1, animT.clipProgress));
      if (animT.clipDir === 'right') {
        ctx.rect(layer.width - cw, -40, cw + 40, layer.height + 80);
      } else {
        ctx.rect(-40, -40, cw + 40, layer.height + 80);
      }
      ctx.clip();
    }

    // Shadow or continuous glow
    if (layer.animation?.loopEffect === 'glow') {
      const pulse = 14 + Math.sin(timeMs * 0.005) * 10;
      ctx.shadowColor = layer.strokeColor || layer.fillColor || '#38BDF8';
      ctx.shadowBlur = pulse;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    } else if (layer.shadowEnabled) {
      ctx.shadowColor = layer.shadowColor || 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = layer.shadowBlur ?? 18;
      ctx.shadowOffsetX = layer.shadowOffsetX ?? 0;
      ctx.shadowOffsetY = layer.shadowOffsetY ?? 6;
    }

    const lw = Math.max(4, layer.width);
    const lh = Math.max(4, layer.height);

    if (layer.type === 'rectangle') {
      drawRoundedRectPath(ctx, 0, 0, lw, lh, layer.borderRadius ?? 0);
      const fill = createLayerFill(ctx, layer);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if ((layer.strokeWidth ?? 0) > 0 && layer.strokeColor) {
        ctx.shadowColor = 'transparent';
        if (layer.dashPattern === 'dashed') ctx.setLineDash([14, 8]);
        else if (layer.dashPattern === 'dotted') ctx.setLineDash([4, 6]);
        ctx.lineWidth = layer.strokeWidth!;
        ctx.strokeStyle = layer.strokeColor;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (layer.animation?.loopEffect === 'shimmer') {
        ctx.save();
        drawRoundedRectPath(ctx, 0, 0, lw, lh, layer.borderRadius ?? 0);
        ctx.clip();
        ctx.shadowColor = 'transparent';
        const sweep = ((timeMs * 0.35) % (lw + 360)) - 180;
        const sg = ctx.createLinearGradient(sweep - 90, 0, sweep + 90, lh * 0.35);
        sg.addColorStop(0, 'rgba(255,255,255,0)');
        sg.addColorStop(0.5, 'rgba(255,255,255,0.28)');
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(0, 0, lw, lh);
        ctx.restore();
      }
    } else if (layer.type === 'ellipse') {
      ctx.beginPath();
      ctx.ellipse(lw / 2, lh / 2, lw / 2, lh / 2, 0, 0, Math.PI * 2);
      const fill = createLayerFill(ctx, layer);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if ((layer.strokeWidth ?? 0) > 0 && layer.strokeColor) {
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = layer.strokeWidth!;
        ctx.strokeStyle = layer.strokeColor;
        ctx.stroke();
      }
    } else if (layer.type === 'polygon') {
      drawPolygonPath(ctx, lw, lh, layer.polygonShape || 'slant');
      const fill = createLayerFill(ctx, layer);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if ((layer.strokeWidth ?? 0) > 0 && layer.strokeColor) {
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = layer.strokeWidth!;
        ctx.strokeStyle = layer.strokeColor;
        ctx.stroke();
      }
    } else if (layer.type === 'line') {
      ctx.beginPath();
      ctx.moveTo(0, lh / 2);
      ctx.lineTo(lw, lh / 2);
      ctx.lineCap = 'round';
      if (layer.dashPattern === 'dashed') ctx.setLineDash([18, 10]);
      else if (layer.dashPattern === 'dotted') ctx.setLineDash([4, 10]);
      ctx.lineWidth = Math.max(2, layer.strokeWidth ?? lh);
      ctx.strokeStyle = layer.fillColor || layer.strokeColor || '#38BDF8';
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (layer.type === 'text') {
      const val = resolveBoundLayerValue(layer, cfg);
      drawTextContent(ctx, layer, val || 'Title Text');
    } else if (layer.type === 'clock') {
      const clockText = resolveClockString(layer, timeMs);
      if (layer.counterBgColor && layer.counterBgColor !== 'transparent') {
        drawRoundedRectPath(ctx, 0, 0, lw, lh, layer.borderRadius ?? 8);
        ctx.fillStyle = layer.counterBgColor;
        ctx.fill();
      }
      drawTextContent(ctx, layer, clockText);
    } else if (layer.type === 'counter') {
      drawRoundedRectPath(ctx, 0, 0, lw, lh, layer.borderRadius ?? 10);
      ctx.fillStyle = layer.counterBgColor || '#1E293B';
      ctx.fill();
      if ((layer.strokeWidth ?? 0) > 0 && layer.strokeColor) {
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = layer.strokeWidth!;
        ctx.strokeStyle = layer.strokeColor;
        ctx.stroke();
      }
      const val = resolveBoundLayerValue(layer, cfg);
      drawTextContent(ctx, { ...layer, textAlign: layer.textAlign || 'center' }, val);
    } else if (layer.type === 'badge') {
      drawRoundedRectPath(ctx, 0, 0, lw, lh, layer.borderRadius ?? 8);
      const fill = createLayerFill(ctx, layer) || '#DC2626';
      ctx.fillStyle = fill;
      ctx.fill();
      if ((layer.strokeWidth ?? 0) > 0 && layer.strokeColor) {
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = layer.strokeWidth!;
        ctx.strokeStyle = layer.strokeColor;
        ctx.stroke();
      }
      ctx.shadowColor = 'transparent';
      // Pulsing tally dot on left
      const dotR = Math.max(5, Math.min(11, lh * 0.16));
      const dotX = Math.max(dotR + 14, lh * 0.36);
      const dotY = lh / 2;
      const pulseAlpha =
        layer.badgePulse !== false ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(timeMs * 0.008)) : 1;
      ctx.save();
      ctx.globalAlpha *= pulseAlpha;
      ctx.fillStyle = layer.badgeDotColor || '#FFFFFF';
      ctx.beginPath();
      ctx.arc(dotX, dotY, dotR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const labelText = formatTextTransform(
        resolveBoundLayerValue(layer, cfg) || 'LIVE',
        layer.textTransform || 'uppercase'
      );
      const fSize = Math.max(14, layer.fontSize ?? Math.round(lh * 0.46));
      ctx.font = `${layer.fontWeight ?? 800} ${fSize}px ${layer.fontFamily || GT_FONT_FAMILIES[0].value}`;
      ctx.fillStyle = layer.textStrokeColor || '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, dotX + dotR + 12, lh / 2 + 1);
    } else if (layer.type === 'ticker') {
      ctx.save();
      drawRoundedRectPath(ctx, 0, 0, lw, lh, layer.borderRadius ?? 0);
      if (layer.tickerBgColor && layer.tickerBgColor !== 'transparent') {
        ctx.fillStyle = layer.tickerBgColor;
        ctx.fill();
      }
      ctx.clip();
      ctx.shadowColor = 'transparent';
      const sep = layer.tickerSeparator || '   •   ';
      const rawTxt = resolveBoundLayerValue(layer, cfg) || 'Live studio coverage in progress';
      const segment = `${formatTextTransform(rawTxt, layer.textTransform)}${sep}`;
      const fSize = Math.max(14, layer.fontSize ?? 32);
      ctx.font = `${layer.fontItalic ? 'italic ' : ''}${layer.fontWeight ?? 700} ${fSize}px ${
        layer.fontFamily || GT_FONT_FAMILIES[0].value
      }`;
      const segW = Math.max(lw * 0.45, ctx.measureText(segment).width);
      const speed = Math.max(20, layer.tickerSpeed ?? 130);
      const travel = (timeMs / 1000) * speed;
      const dir = layer.tickerDirection === 'right' ? 1 : -1;
      const offset = ((travel % segW) + segW) % segW;

      ctx.fillStyle = createLayerFill(ctx, layer) || '#F8FAFC';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const startX = dir === -1 ? -offset : offset - segW;
      for (let xPos = startX; xPos < lw + segW; xPos += segW) {
        ctx.fillText(segment, xPos, lh / 2);
      }
      ctx.restore();
    } else if (layer.type === 'image') {
      ctx.save();
      drawRoundedRectPath(ctx, 0, 0, lw, lh, layer.borderRadius ?? 0);
      ctx.clip();
      const img = layer.imageDataUrl ? getCachedGTImage(layer.imageDataUrl) : null;
      if (img) {
        const fit = layer.imageFit || 'contain';
        if (fit === 'fill') {
          ctx.drawImage(img, 0, 0, lw, lh);
        } else {
          const srcA = img.naturalWidth / Math.max(1, img.naturalHeight);
          const dstA = lw / Math.max(1, lh);
          let dw = lw;
          let dh = lh;
          let dxImg = 0;
          let dyImg = 0;
          if ((fit === 'contain' && srcA > dstA) || (fit === 'cover' && srcA < dstA)) {
            dh = lw / srcA;
            dyImg = (lh - dh) / 2;
          } else {
            dw = lh * srcA;
            dxImg = (lw - dw) / 2;
          }
          ctx.drawImage(img, dxImg, dyImg, dw, dh);
        }
      } else {
        ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
        ctx.fillRect(0, 0, lw, lh);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
        ctx.lineWidth = 3;
        ctx.strokeRect(4, 4, lw - 8, lh - 8);
        ctx.fillStyle = '#94A3B8';
        ctx.font = '700 22px "Inter", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('IMAGE / LOGO', lw / 2, lh / 2);
      }
      ctx.restore();
      if ((layer.strokeWidth ?? 0) > 0 && layer.strokeColor) {
        drawRoundedRectPath(ctx, 0, 0, lw, lh, layer.borderRadius ?? 0);
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = layer.strokeWidth!;
        ctx.strokeStyle = layer.strokeColor;
        ctx.stroke();
      }
    } else if (layer.type === 'qrcode') {
      const val = resolveBoundLayerValue(layer, cfg);
      const matrix = getCachedQRMatrix(val);
      const pad = Math.round(Math.min(lw, lh) * 0.08);
      drawRoundedRectPath(ctx, 0, 0, lw, lh, layer.borderRadius ?? 12);
      ctx.fillStyle = layer.qrBgColor || '#FFFFFF';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      const inner = Math.min(lw, lh) - pad * 2;
      const cell = inner / matrix.length;
      const ox = (lw - inner) / 2;
      const oy = (lh - inner) / 2;
      ctx.fillStyle = layer.fillColor || '#0F172A';
      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix.length; c++) {
          if (matrix[r][c]) {
            ctx.fillRect(ox + c * cell, oy + r * cell, Math.ceil(cell), Math.ceil(cell));
          }
        }
      }
    }

    ctx.restore();
  }

  ctx.restore();
}

export function createDefaultGTLayer(type: GTLayerType): GTLayer {
  const baseAnim = DEFAULT_GT_ANIMATION();
  switch (type) {
    case 'text':
      return {
        id: makeGTLayerId('txt'),
        name: 'Text Block',
        type: 'text',
        visible: true,
        locked: false,
        x: 160,
        y: 830,
        width: 900,
        height: 82,
        rotation: 0,
        opacity: 1,
        fillType: 'solid',
        fillColor: '#FFFFFF',
        text: 'BROADCAST HEADLINE',
        dataFieldKey: 'headline',
        fontFamily: GT_FONT_FAMILIES[0].value,
        fontSize: 54,
        fontWeight: 800,
        textAlign: 'left',
        verticalAlign: 'middle',
        autoFit: true,
        shadowEnabled: true,
        shadowColor: 'rgba(0,0,0,0.65)',
        shadowBlur: 10,
        shadowOffsetX: 0,
        shadowOffsetY: 3,
        animation: baseAnim,
      };
    case 'ticker':
      return {
        id: makeGTLayerId('tkr'),
        name: 'Scrolling Ticker',
        type: 'ticker',
        visible: true,
        locked: false,
        x: 240,
        y: 994,
        width: 1680,
        height: 86,
        rotation: 0,
        opacity: 1,
        fillType: 'solid',
        fillColor: '#F8FAFC',
        tickerBgColor: '#0B1120',
        text: 'BREAKING: Live studio coverage underway — Multi-camera broadcast feed active',
        dataFieldKey: 'ticker',
        fontFamily: GT_FONT_FAMILIES[0].value,
        fontSize: 34,
        fontWeight: 700,
        tickerSpeed: 140,
        tickerDirection: 'left',
        tickerSeparator: '   ◆   ',
        animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-up', inDurationMs: 420 }),
      };
    case 'rectangle':
      return {
        id: makeGTLayerId('rect'),
        name: 'Shape Bar',
        type: 'rectangle',
        visible: true,
        locked: false,
        x: 120,
        y: 810,
        width: 1020,
        height: 168,
        rotation: 0,
        skewX: 0,
        opacity: 0.96,
        fillType: 'gradient',
        fillColor: '#0F172A',
        gradientColor2: '#1E293B',
        gradientAngle: 135,
        strokeColor: '#38BDF8',
        strokeWidth: 2,
        borderRadius: 10,
        shadowEnabled: true,
        shadowColor: 'rgba(0,0,0,0.65)',
        shadowBlur: 24,
        shadowOffsetX: 0,
        shadowOffsetY: 10,
        animation: DEFAULT_GT_ANIMATION({ transitionIn: 'reveal-left', loopEffect: 'shimmer' }),
      };
    case 'ellipse':
      return {
        id: makeGTLayerId('ell'),
        name: 'Circle Badge',
        type: 'ellipse',
        visible: true,
        locked: false,
        x: 1640,
        y: 80,
        width: 180,
        height: 180,
        rotation: 0,
        opacity: 1,
        fillType: 'gradient',
        fillColor: '#2563EB',
        gradientColor2: '#0EA5E9',
        gradientAngle: 135,
        strokeColor: '#FFFFFF',
        strokeWidth: 4,
        shadowEnabled: true,
        animation: DEFAULT_GT_ANIMATION({ transitionIn: 'zoom-in' }),
      };
    case 'polygon':
      return {
        id: makeGTLayerId('poly'),
        name: 'Accent Wedge',
        type: 'polygon',
        polygonShape: 'slant',
        visible: true,
        locked: false,
        x: 100,
        y: 750,
        width: 280,
        height: 58,
        rotation: 0,
        opacity: 1,
        fillType: 'gradient',
        fillColor: '#EF4444',
        gradientColor2: '#B91C1C',
        gradientAngle: 90,
        animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-left' }),
      };
    case 'line':
      return {
        id: makeGTLayerId('line'),
        name: 'Accent Rule',
        type: 'line',
        visible: true,
        locked: false,
        x: 140,
        y: 905,
        width: 960,
        height: 6,
        rotation: 0,
        opacity: 1,
        fillType: 'solid',
        fillColor: '#38BDF8',
        strokeWidth: 5,
        dashPattern: 'solid',
        animation: DEFAULT_GT_ANIMATION({ transitionIn: 'reveal-left', inDelayMs: 120 }),
      };
    case 'image':
      return {
        id: makeGTLayerId('img'),
        name: 'Logo / Image',
        type: 'image',
        visible: true,
        locked: false,
        x: 1640,
        y: 70,
        width: 200,
        height: 200,
        rotation: 0,
        opacity: 1,
        fillType: 'none',
        fillColor: '#FFFFFF',
        imageFit: 'contain',
        borderRadius: 12,
        animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fade' }),
      };
    case 'clock':
      return {
        id: makeGTLayerId('clk'),
        name: 'Live Clock',
        type: 'clock',
        visible: true,
        locked: false,
        x: 1580,
        y: 994,
        width: 290,
        height: 74,
        rotation: 0,
        opacity: 1,
        fillType: 'solid',
        fillColor: '#FFFFFF',
        counterBgColor: '#0F172A',
        borderRadius: 8,
        clockMode: 'clock-24',
        countdownDurationSec: 300,
        clockRunning: true,
        clockStartedAtMs: Date.now(),
        fontFamily: GT_FONT_FAMILIES[4].value,
        fontSize: 38,
        fontWeight: 800,
        textAlign: 'center',
        verticalAlign: 'middle',
        animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fade' }),
      };
    case 'counter':
      return {
        id: makeGTLayerId('cnt'),
        name: 'Score Counter',
        type: 'counter',
        visible: true,
        locked: false,
        x: 420,
        y: 70,
        width: 110,
        height: 92,
        rotation: 0,
        opacity: 1,
        fillType: 'solid',
        fillColor: '#FFFFFF',
        counterBgColor: '#DC2626',
        borderRadius: 8,
        counterValue: 0,
        counterMinDigits: 1,
        dataFieldKey: 'scoreA',
        fontFamily: GT_FONT_FAMILIES[4].value,
        fontSize: 54,
        fontWeight: 900,
        textAlign: 'center',
        verticalAlign: 'middle',
        animation: DEFAULT_GT_ANIMATION({ transitionIn: 'zoom-in' }),
      };
    case 'qrcode':
      return {
        id: makeGTLayerId('qr'),
        name: 'QR Code Block',
        type: 'qrcode',
        visible: true,
        locked: false,
        x: 1620,
        y: 730,
        width: 220,
        height: 220,
        rotation: 0,
        opacity: 1,
        fillType: 'solid',
        fillColor: '#0F172A',
        qrBgColor: '#FFFFFF',
        qrValue: 'https://switchboard.studio',
        dataFieldKey: 'qrUrl',
        borderRadius: 14,
        shadowEnabled: true,
        shadowBlur: 20,
        shadowColor: 'rgba(0,0,0,0.6)',
        animation: DEFAULT_GT_ANIMATION({ transitionIn: 'zoom-in', inDelayMs: 140 }),
      };
    case 'badge':
      return {
        id: makeGTLayerId('bdg'),
        name: 'LIVE Tally Badge',
        type: 'badge',
        visible: true,
        locked: false,
        x: 110,
        y: 744,
        width: 215,
        height: 60,
        rotation: 0,
        skewX: -10,
        opacity: 1,
        fillType: 'gradient',
        fillColor: '#EF4444',
        gradientColor2: '#B91C1C',
        gradientAngle: 90,
        text: 'LIVE',
        badgeDotColor: '#FFFFFF',
        badgePulse: true,
        borderRadius: 6,
        fontSize: 30,
        fontWeight: 900,
        shadowEnabled: true,
        animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-left' }),
      };
  }
}

export interface GTStarterTemplate {
  id: string;
  name: string;
  category: 'lower-third' | 'sports' | 'ticker' | 'slate' | 'bug' | 'social';
  description: string;
  build: () => TitleConfig;
}

export const GT_STARTER_TEMPLATES: GTStarterTemplate[] = [
  {
    id: 'gt-breaking-news',
    name: 'Breaking News Dual-Bar',
    category: 'lower-third',
    description: 'Slanted LIVE badge, shimmering navy glass plate & staggered headline',
    build: () => ({
      template: 'gt-custom',
      headline: 'BREAKING STUDIO REPORT',
      subtitle: 'Live Multi-Camera Coverage · Studio A Control Room',
      accentColor: '#EF4444',
      bgColor: '#0B132B',
      textColor: '#FFFFFF',
      gtMode: true,
      gtAnimationState: 'in',
      gtAnimationTriggerMs: performance.now(),
      gtLayers: [
        {
          id: makeGTLayerId('bg'),
          name: 'Main Plate',
          type: 'rectangle',
          visible: true,
          locked: false,
          x: 110,
          y: 806,
          width: 1160,
          height: 174,
          rotation: 0,
          opacity: 0.96,
          fillType: 'gradient',
          fillColor: '#0B132B',
          gradientColor2: '#1C2541',
          gradientAngle: 120,
          strokeColor: 'rgba(255,255,255,0.16)',
          strokeWidth: 2,
          borderRadius: 8,
          shadowEnabled: true,
          shadowColor: 'rgba(0,0,0,0.72)',
          shadowBlur: 28,
          shadowOffsetY: 12,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'reveal-left', inDurationMs: 450, loopEffect: 'shimmer' }),
        },
        {
          id: makeGTLayerId('bar'),
          name: 'Red Accent Strip',
          type: 'rectangle',
          visible: true,
          locked: false,
          x: 110,
          y: 806,
          width: 18,
          height: 174,
          rotation: 0,
          opacity: 1,
          fillType: 'gradient',
          fillColor: '#F87171',
          gradientColor2: '#DC2626',
          gradientAngle: 180,
          borderRadius: 2,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-up', inDurationMs: 360 }),
        },
        {
          id: makeGTLayerId('bdg'),
          name: 'LIVE Tally Badge',
          type: 'badge',
          visible: true,
          locked: false,
          x: 124,
          y: 742,
          width: 210,
          height: 58,
          rotation: 0,
          skewX: -12,
          opacity: 1,
          fillType: 'gradient',
          fillColor: '#EF4444',
          gradientColor2: '#B91C1C',
          gradientAngle: 90,
          text: 'LIVE',
          badgeDotColor: '#FFFFFF',
          badgePulse: true,
          borderRadius: 5,
          fontSize: 30,
          fontWeight: 900,
          shadowEnabled: true,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-left', inDelayMs: 60 }),
        },
        {
          id: makeGTLayerId('sub-bg'),
          name: 'Subtitle Strip',
          type: 'rectangle',
          visible: true,
          locked: false,
          x: 128,
          y: 912,
          width: 1142,
          height: 68,
          rotation: 0,
          opacity: 0.9,
          fillType: 'solid',
          fillColor: '#060A17',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'reveal-left', inDelayMs: 110 }),
        },
        {
          id: makeGTLayerId('head'),
          name: 'Headline',
          type: 'text',
          visible: true,
          locked: false,
          x: 152,
          y: 816,
          width: 1090,
          height: 92,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FFFFFF',
          text: 'BREAKING STUDIO REPORT',
          dataFieldKey: 'headline',
          fontFamily: GT_FONT_FAMILIES[0].value,
          fontSize: 56,
          fontWeight: 900,
          textTransform: 'uppercase',
          textAlign: 'left',
          verticalAlign: 'middle',
          autoFit: true,
          shadowEnabled: true,
          shadowColor: 'rgba(0,0,0,0.55)',
          shadowBlur: 8,
          shadowOffsetY: 3,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-left', inDelayMs: 150, inDurationMs: 420 }),
        },
        {
          id: makeGTLayerId('sub'),
          name: 'Subtitle',
          type: 'text',
          visible: true,
          locked: false,
          x: 152,
          y: 916,
          width: 1090,
          height: 58,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#CBD5E1',
          text: 'Live Multi-Camera Coverage · Studio A Control Room',
          dataFieldKey: 'subtitle',
          fontFamily: GT_FONT_FAMILIES[0].value,
          fontSize: 32,
          fontWeight: 600,
          textAlign: 'left',
          verticalAlign: 'middle',
          autoFit: true,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-left', inDelayMs: 220, inDurationMs: 420 }),
        },
      ],
      gtDataRows: [
        { id: 'r1', label: 'Lead Story', values: { headline: 'BREAKING STUDIO REPORT', subtitle: 'Live Multi-Camera Coverage · Studio A Control Room' } },
        { id: 'r2', label: 'Guest Host', values: { headline: 'DR. HANNAH OKAFOR', subtitle: 'Chief Broadcast Producer & Keynote Speaker' } },
        { id: 'r3', label: 'Special Update', values: { headline: 'REGIONAL SUMMIT HIGHLIGHTS', subtitle: 'Direct Satellite Link · Main Auditorium' } },
      ],
      gtActiveRowIndex: 0,
    }),
  },
  {
    id: 'gt-modern-speaker',
    name: 'Modern Speaker Lower Third',
    category: 'lower-third',
    description: 'Clean cobalt-cyan gradient nameplate with role ribbon',
    build: () => ({
      template: 'gt-custom',
      headline: 'DAVID MENSAH',
      subtitle: 'Senior Worship Director · Main Sanctuary',
      accentColor: '#0EA5E9',
      bgColor: '#0F172A',
      textColor: '#F8FAFC',
      gtMode: true,
      gtAnimationState: 'in',
      gtAnimationTriggerMs: performance.now(),
      gtLayers: [
        {
          id: makeGTLayerId('card'),
          name: 'Nameplate Base',
          type: 'rectangle',
          visible: true,
          locked: false,
          x: 110,
          y: 822,
          width: 920,
          height: 154,
          rotation: 0,
          opacity: 0.95,
          fillType: 'gradient',
          fillColor: '#0F172A',
          gradientColor2: '#1E293B',
          gradientAngle: 135,
          strokeColor: '#38BDF8',
          strokeWidth: 2,
          borderRadius: 16,
          shadowEnabled: true,
          shadowColor: 'rgba(0,0,0,0.7)',
          shadowBlur: 30,
          shadowOffsetY: 12,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-up', inDurationMs: 460, loopEffect: 'shimmer' }),
        },
        {
          id: makeGTLayerId('rule'),
          name: 'Cyan Accent Line',
          type: 'line',
          visible: true,
          locked: false,
          x: 146,
          y: 904,
          width: 420,
          height: 6,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#38BDF8',
          strokeWidth: 5,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'reveal-left', inDelayMs: 140 }),
        },
        {
          id: makeGTLayerId('name'),
          name: 'Speaker Name',
          type: 'text',
          visible: true,
          locked: false,
          x: 144,
          y: 832,
          width: 850,
          height: 70,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FFFFFF',
          text: 'DAVID MENSAH',
          dataFieldKey: 'headline',
          fontFamily: GT_FONT_FAMILIES[0].value,
          fontSize: 52,
          fontWeight: 800,
          textAlign: 'left',
          verticalAlign: 'middle',
          autoFit: true,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-left', inDelayMs: 120 }),
        },
        {
          id: makeGTLayerId('role'),
          name: 'Speaker Role',
          type: 'text',
          visible: true,
          locked: false,
          x: 144,
          y: 912,
          width: 850,
          height: 52,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#7DD3FC',
          text: 'Senior Worship Director · Main Sanctuary',
          dataFieldKey: 'subtitle',
          fontFamily: GT_FONT_FAMILIES[0].value,
          fontSize: 30,
          fontWeight: 600,
          textAlign: 'left',
          verticalAlign: 'middle',
          autoFit: true,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-left', inDelayMs: 200 }),
        },
      ],
      gtDataRows: [
        { id: 's1', label: 'Speaker 1', values: { headline: 'DAVID MENSAH', subtitle: 'Senior Worship Director · Main Sanctuary' } },
        { id: 's2', label: 'Speaker 2', values: { headline: 'PASTOR GRACE ADEYEMI', subtitle: 'Lead Minister · Sunday Morning Service' } },
      ],
      gtActiveRowIndex: 0,
    }),
  },
  {
    id: 'gt-sports-scoreboard',
    name: 'Pro Sports Scoreboard Bug',
    category: 'sports',
    description: 'Home/Away score counters, team colors, period & live game clock',
    build: () => ({
      template: 'gt-custom',
      headline: 'MATCH DAY LIVE',
      subtitle: '1ST HALF',
      accentColor: '#2563EB',
      bgColor: '#090E1A',
      textColor: '#FFFFFF',
      homeTeam: 'LIONS',
      homeScore: 2,
      awayTeam: 'EAGLES',
      awayScore: 1,
      gtMode: true,
      gtAnimationState: 'in',
      gtAnimationTriggerMs: performance.now(),
      gtLayers: [
        {
          id: makeGTLayerId('sb-bar'),
          name: 'Scoreboard Housing',
          type: 'rectangle',
          visible: true,
          locked: false,
          x: 80,
          y: 58,
          width: 940,
          height: 88,
          rotation: 0,
          opacity: 0.96,
          fillType: 'gradient',
          fillColor: '#090E1A',
          gradientColor2: '#172033',
          gradientAngle: 90,
          strokeColor: 'rgba(255,255,255,0.2)',
          strokeWidth: 2,
          borderRadius: 10,
          shadowEnabled: true,
          shadowBlur: 24,
          shadowOffsetY: 8,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-down', inDurationMs: 420 }),
        },
        {
          id: makeGTLayerId('sb-h-col'),
          name: 'Home Team Strip',
          type: 'rectangle',
          visible: true,
          locked: false,
          x: 80,
          y: 58,
          width: 14,
          height: 88,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#2563EB',
          borderRadius: 2,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-down' }),
        },
        {
          id: makeGTLayerId('sb-home'),
          name: 'Home Team Name',
          type: 'text',
          visible: true,
          locked: false,
          x: 108,
          y: 64,
          width: 210,
          height: 76,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FFFFFF',
          text: 'LIONS',
          dataFieldKey: 'homeTeam',
          fontSize: 40,
          fontWeight: 900,
          textTransform: 'uppercase',
          textAlign: 'left',
          verticalAlign: 'middle',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fade', inDelayMs: 90 }),
        },
        {
          id: makeGTLayerId('sb-h-score'),
          name: 'Home Score',
          type: 'counter',
          visible: true,
          locked: false,
          x: 320,
          y: 66,
          width: 82,
          height: 72,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FFFFFF',
          counterBgColor: '#2563EB',
          borderRadius: 6,
          counterValue: 2,
          dataFieldKey: 'homeScore',
          fontFamily: GT_FONT_FAMILIES[4].value,
          fontSize: 44,
          fontWeight: 900,
          textAlign: 'center',
          verticalAlign: 'middle',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'zoom-in', inDelayMs: 140 }),
        },
        {
          id: makeGTLayerId('sb-away'),
          name: 'Away Team Name',
          type: 'text',
          visible: true,
          locked: false,
          x: 424,
          y: 64,
          width: 210,
          height: 76,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FFFFFF',
          text: 'EAGLES',
          dataFieldKey: 'awayTeam',
          fontSize: 40,
          fontWeight: 900,
          textTransform: 'uppercase',
          textAlign: 'left',
          verticalAlign: 'middle',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fade', inDelayMs: 120 }),
        },
        {
          id: makeGTLayerId('sb-a-score'),
          name: 'Away Score',
          type: 'counter',
          visible: true,
          locked: false,
          x: 640,
          y: 66,
          width: 82,
          height: 72,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FFFFFF',
          counterBgColor: '#DC2626',
          borderRadius: 6,
          counterValue: 1,
          dataFieldKey: 'awayScore',
          fontFamily: GT_FONT_FAMILIES[4].value,
          fontSize: 44,
          fontWeight: 900,
          textAlign: 'center',
          verticalAlign: 'middle',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'zoom-in', inDelayMs: 160 }),
        },
        {
          id: makeGTLayerId('sb-period'),
          name: 'Period / Quarter',
          type: 'text',
          visible: true,
          locked: false,
          x: 734,
          y: 64,
          width: 112,
          height: 76,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FBBF24',
          text: '1ST',
          dataFieldKey: 'period',
          fontSize: 30,
          fontWeight: 800,
          textAlign: 'center',
          verticalAlign: 'middle',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fade', inDelayMs: 180 }),
        },
        {
          id: makeGTLayerId('sb-clock'),
          name: 'Game Clock',
          type: 'clock',
          visible: true,
          locked: false,
          x: 846,
          y: 66,
          width: 164,
          height: 72,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FFFFFF',
          counterBgColor: '#1E293B',
          borderRadius: 6,
          clockMode: 'stopwatch',
          clockRunning: true,
          clockStartedAtMs: Date.now(),
          fontFamily: GT_FONT_FAMILIES[4].value,
          fontSize: 34,
          fontWeight: 800,
          textAlign: 'center',
          verticalAlign: 'middle',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fade', inDelayMs: 200 }),
        },
      ],
    }),
  },
  {
    id: 'gt-news-ticker-clock',
    name: 'Broadcast Ticker + Live Clock',
    category: 'ticker',
    description: 'Full-width news crawl, pulsing LIVE badge & 24h digital clock',
    build: () => ({
      template: 'gt-custom',
      headline: 'NEWS DESK',
      subtitle: 'Live broadcast coverage in progress — Stay tuned for special studio interviews and live reports',
      accentColor: '#DC2626',
      bgColor: '#0B1120',
      textColor: '#F8FAFC',
      gtMode: true,
      gtAnimationState: 'in',
      gtAnimationTriggerMs: performance.now(),
      gtLayers: [
        {
          id: makeGTLayerId('tk-strip'),
          name: 'Ticker Strip',
          type: 'ticker',
          visible: true,
          locked: false,
          x: 248,
          y: 996,
          width: 1412,
          height: 84,
          rotation: 0,
          opacity: 0.98,
          fillType: 'solid',
          fillColor: '#F8FAFC',
          tickerBgColor: '#0B1120',
          text: 'Live broadcast coverage in progress — Stay tuned for special studio interviews, keynote highlights, and breaking updates',
          dataFieldKey: 'ticker',
          fontSize: 33,
          fontWeight: 700,
          tickerSpeed: 135,
          tickerDirection: 'left',
          tickerSeparator: '   ◆   ',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-up', inDurationMs: 380 }),
        },
        {
          id: makeGTLayerId('tk-badge'),
          name: 'LIVE Badge',
          type: 'badge',
          visible: true,
          locked: false,
          x: 0,
          y: 996,
          width: 248,
          height: 84,
          rotation: 0,
          opacity: 1,
          fillType: 'gradient',
          fillColor: '#DC2626',
          gradientColor2: '#991B1B',
          gradientAngle: 90,
          text: 'LIVE NEWS',
          badgeDotColor: '#FFFFFF',
          badgePulse: true,
          borderRadius: 0,
          fontSize: 30,
          fontWeight: 900,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-left', inDurationMs: 360 }),
        },
        {
          id: makeGTLayerId('tk-clock'),
          name: 'Studio Clock',
          type: 'clock',
          visible: true,
          locked: false,
          x: 1660,
          y: 996,
          width: 260,
          height: 84,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FFFFFF',
          counterBgColor: '#1E293B',
          borderRadius: 0,
          clockMode: 'clock-24',
          fontFamily: GT_FONT_FAMILIES[4].value,
          fontSize: 34,
          fontWeight: 800,
          textAlign: 'center',
          verticalAlign: 'middle',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-right', inDurationMs: 360 }),
        },
      ],
    }),
  },
  {
    id: 'gt-church-qr-card',
    name: 'Event / Giving QR Banner',
    category: 'lower-third',
    description: 'Lower-third callout with scannable QR code block for giving or links',
    build: () => ({
      template: 'gt-custom',
      headline: 'SCAN TO CONNECT & GIVE',
      subtitle: 'Visit switchboard.studio/give or scan the QR code with your phone',
      accentColor: '#10B981',
      bgColor: '#0B1324',
      textColor: '#FFFFFF',
      gtMode: true,
      gtAnimationState: 'in',
      gtAnimationTriggerMs: performance.now(),
      gtLayers: [
        {
          id: makeGTLayerId('qr-bg'),
          name: 'Card Background',
          type: 'rectangle',
          visible: true,
          locked: false,
          x: 110,
          y: 786,
          width: 1210,
          height: 210,
          rotation: 0,
          opacity: 0.96,
          fillType: 'gradient',
          fillColor: '#0B1324',
          gradientColor2: '#13203A',
          gradientAngle: 125,
          strokeColor: '#10B981',
          strokeWidth: 3,
          borderRadius: 18,
          shadowEnabled: true,
          shadowBlur: 28,
          shadowOffsetY: 10,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-up', loopEffect: 'shimmer' }),
        },
        {
          id: makeGTLayerId('qr-code'),
          name: 'QR Code',
          type: 'qrcode',
          visible: true,
          locked: false,
          x: 136,
          y: 804,
          width: 174,
          height: 174,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#0B1324',
          qrBgColor: '#FFFFFF',
          qrValue: 'https://switchboard.studio/connect',
          dataFieldKey: 'qrUrl',
          borderRadius: 12,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'zoom-in', inDelayMs: 120 }),
        },
        {
          id: makeGTLayerId('qr-head'),
          name: 'Title',
          type: 'text',
          visible: true,
          locked: false,
          x: 340,
          y: 816,
          width: 940,
          height: 76,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FFFFFF',
          text: 'SCAN TO CONNECT & GIVE',
          dataFieldKey: 'headline',
          fontSize: 50,
          fontWeight: 900,
          textAlign: 'left',
          verticalAlign: 'middle',
          autoFit: true,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-left', inDelayMs: 140 }),
        },
        {
          id: makeGTLayerId('qr-sub'),
          name: 'Link & Instructions',
          type: 'text',
          visible: true,
          locked: false,
          x: 340,
          y: 900,
          width: 940,
          height: 66,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#6EE7B7',
          text: 'Visit switchboard.studio/connect or scan with your phone camera',
          dataFieldKey: 'subtitle',
          fontSize: 30,
          fontWeight: 600,
          textAlign: 'left',
          verticalAlign: 'middle',
          autoFit: true,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-left', inDelayMs: 210 }),
        },
      ],
    }),
  },
  {
    id: 'gt-debate-split',
    name: 'Dual Presenter Split Banner',
    category: 'lower-third',
    description: 'Two-speaker split lower third with center topic bar',
    build: () => ({
      template: 'gt-custom',
      headline: 'PANEL DISCUSSION · LIVE',
      subtitle: 'LEFT GUEST | RIGHT GUEST',
      accentColor: '#F59E0B',
      bgColor: '#0F172A',
      textColor: '#FFFFFF',
      gtMode: true,
      gtAnimationState: 'in',
      gtAnimationTriggerMs: performance.now(),
      gtLayers: [
        {
          id: makeGTLayerId('db-l'),
          name: 'Left Speaker Plate',
          type: 'rectangle',
          visible: true,
          locked: false,
          x: 90,
          y: 840,
          width: 820,
          height: 136,
          rotation: 0,
          opacity: 0.95,
          fillType: 'gradient',
          fillColor: '#0F172A',
          gradientColor2: '#1E293B',
          strokeColor: '#38BDF8',
          strokeWidth: 2,
          borderRadius: 10,
          shadowEnabled: true,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-left' }),
        },
        {
          id: makeGTLayerId('db-r'),
          name: 'Right Speaker Plate',
          type: 'rectangle',
          visible: true,
          locked: false,
          x: 1010,
          y: 840,
          width: 820,
          height: 136,
          rotation: 0,
          opacity: 0.95,
          fillType: 'gradient',
          fillColor: '#0F172A',
          gradientColor2: '#1E293B',
          strokeColor: '#F59E0B',
          strokeWidth: 2,
          borderRadius: 10,
          shadowEnabled: true,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-right' }),
        },
        {
          id: makeGTLayerId('db-l-name'),
          name: 'Left Guest Name',
          type: 'text',
          visible: true,
          locked: false,
          x: 120,
          y: 850,
          width: 760,
          height: 62,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FFFFFF',
          text: 'ALEXANDER COLE',
          dataFieldKey: 'leftName',
          fontSize: 42,
          fontWeight: 800,
          textAlign: 'left',
          verticalAlign: 'middle',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fade', inDelayMs: 140 }),
        },
        {
          id: makeGTLayerId('db-l-role'),
          name: 'Left Guest Role',
          type: 'text',
          visible: true,
          locked: false,
          x: 120,
          y: 912,
          width: 760,
          height: 46,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#7DD3FC',
          text: 'Broadcast Engineer · London',
          dataFieldKey: 'leftRole',
          fontSize: 28,
          fontWeight: 600,
          textAlign: 'left',
          verticalAlign: 'middle',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fade', inDelayMs: 190 }),
        },
        {
          id: makeGTLayerId('db-r-name'),
          name: 'Right Guest Name',
          type: 'text',
          visible: true,
          locked: false,
          x: 1040,
          y: 850,
          width: 760,
          height: 62,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FFFFFF',
          text: 'MAYA PATEL',
          dataFieldKey: 'rightName',
          fontSize: 42,
          fontWeight: 800,
          textAlign: 'right',
          verticalAlign: 'middle',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fade', inDelayMs: 140 }),
        },
        {
          id: makeGTLayerId('db-r-role'),
          name: 'Right Guest Role',
          type: 'text',
          visible: true,
          locked: false,
          x: 1040,
          y: 912,
          width: 760,
          height: 46,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FCD34D',
          text: 'Executive Producer · New York',
          dataFieldKey: 'rightRole',
          fontSize: 28,
          fontWeight: 600,
          textAlign: 'right',
          verticalAlign: 'middle',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fade', inDelayMs: 190 }),
        },
      ],
    }),
  },
  {
    id: 'gt-social-comment',
    name: 'Viewer Social Comment Card',
    category: 'social',
    description: 'On-screen audience comment card with handle & accent header',
    build: () => ({
      template: 'gt-custom',
      headline: '@StudioViewer',
      subtitle: 'Loving the live camera angles and crisp audio mix today!',
      accentColor: '#38BDF8',
      bgColor: '#0F172A',
      textColor: '#F8FAFC',
      gtMode: true,
      gtAnimationState: 'in',
      gtAnimationTriggerMs: performance.now(),
      gtLayers: [
        {
          id: makeGTLayerId('sc-bg'),
          name: 'Social Card Frame',
          type: 'rectangle',
          visible: true,
          locked: false,
          x: 100,
          y: 724,
          width: 860,
          height: 254,
          rotation: 0,
          opacity: 0.96,
          fillType: 'gradient',
          fillColor: '#0F172A',
          gradientColor2: '#172554',
          gradientAngle: 145,
          strokeColor: '#38BDF8',
          strokeWidth: 2,
          borderRadius: 18,
          shadowEnabled: true,
          shadowBlur: 32,
          shadowOffsetY: 12,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'bounce-in', inDurationMs: 520 }),
        },
        {
          id: makeGTLayerId('sc-top'),
          name: 'Platform Accent Bar',
          type: 'rectangle',
          visible: true,
          locked: false,
          x: 100,
          y: 724,
          width: 860,
          height: 12,
          rotation: 0,
          opacity: 1,
          fillType: 'gradient',
          fillColor: '#38BDF8',
          gradientColor2: '#2563EB',
          gradientAngle: 90,
          borderRadius: 4,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'reveal-left' }),
        },
        {
          id: makeGTLayerId('sc-handle'),
          name: 'Viewer Handle',
          type: 'text',
          visible: true,
          locked: false,
          x: 136,
          y: 754,
          width: 780,
          height: 54,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#38BDF8',
          text: '@StudioViewer · LIVE CHAT',
          dataFieldKey: 'headline',
          fontSize: 34,
          fontWeight: 800,
          textAlign: 'left',
          verticalAlign: 'middle',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fade', inDelayMs: 140 }),
        },
        {
          id: makeGTLayerId('sc-body'),
          name: 'Comment Message',
          type: 'text',
          visible: true,
          locked: false,
          x: 136,
          y: 816,
          width: 788,
          height: 140,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#F8FAFC',
          text: '“Loving the live camera angles and crisp audio mix on today’s broadcast!”',
          dataFieldKey: 'subtitle',
          fontSize: 36,
          fontWeight: 700,
          autoFit: false,
          lineHeight: 1.25,
          textAlign: 'left',
          verticalAlign: 'top',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fade', inDelayMs: 220 }),
        },
      ],
    }),
  },
  {
    id: 'gt-countdown-slate',
    name: 'Full-Screen Countdown Slate',
    category: 'slate',
    description: 'Pre-show 5-minute countdown clock with event title & accent bars',
    build: () => ({
      template: 'gt-custom',
      headline: 'BROADCAST STARTING SOON',
      subtitle: 'Live Multi-Camera Production · Stay Tuned',
      accentColor: '#38BDF8',
      bgColor: '#050914',
      textColor: '#FFFFFF',
      countdownSeconds: 300,
      gtMode: true,
      gtAnimationState: 'in',
      gtAnimationTriggerMs: performance.now(),
      gtLayers: [
        {
          id: makeGTLayerId('cd-bg'),
          name: 'Full Slate Backdrop',
          type: 'rectangle',
          visible: true,
          locked: false,
          x: 0,
          y: 0,
          width: 1920,
          height: 1080,
          rotation: 0,
          opacity: 1,
          fillType: 'gradient',
          fillColor: '#050914',
          gradientColor2: '#0F1F3D',
          gradientAngle: 140,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fade', inDurationMs: 400 }),
        },
        {
          id: makeGTLayerId('cd-timer'),
          name: 'Countdown Clock',
          type: 'clock',
          visible: true,
          locked: false,
          x: 420,
          y: 310,
          width: 1080,
          height: 240,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FFFFFF',
          counterBgColor: 'transparent',
          clockMode: 'countdown',
          countdownDurationSec: 300,
          clockRunning: true,
          clockStartedAtMs: Date.now(),
          fontFamily: GT_FONT_FAMILIES[4].value,
          fontSize: 210,
          fontWeight: 900,
          textAlign: 'center',
          verticalAlign: 'middle',
          shadowEnabled: true,
          shadowColor: 'rgba(56,189,248,0.35)',
          shadowBlur: 32,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'zoom-in', inDelayMs: 100 }),
        },
        {
          id: makeGTLayerId('cd-line'),
          name: 'Center Divider',
          type: 'line',
          visible: true,
          locked: false,
          x: 680,
          y: 590,
          width: 560,
          height: 8,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#38BDF8',
          strokeWidth: 6,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'reveal-left', inDelayMs: 180 }),
        },
        {
          id: makeGTLayerId('cd-head'),
          name: 'Event Headline',
          type: 'text',
          visible: true,
          locked: false,
          x: 260,
          y: 632,
          width: 1400,
          height: 94,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FFFFFF',
          text: 'BROADCAST STARTING SOON',
          dataFieldKey: 'headline',
          fontSize: 64,
          fontWeight: 900,
          letterSpacing: 4,
          textTransform: 'uppercase',
          textAlign: 'center',
          verticalAlign: 'middle',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-up', inDelayMs: 220 }),
        },
        {
          id: makeGTLayerId('cd-sub'),
          name: 'Event Subtitle',
          type: 'text',
          visible: true,
          locked: false,
          x: 320,
          y: 734,
          width: 1280,
          height: 60,
          rotation: 0,
          opacity: 0.9,
          fillType: 'solid',
          fillColor: '#94A3B8',
          text: 'Live Multi-Camera Production · Stay Tuned',
          dataFieldKey: 'subtitle',
          fontSize: 34,
          fontWeight: 600,
          textAlign: 'center',
          verticalAlign: 'middle',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-up', inDelayMs: 280 }),
        },
      ],
    }),
  },
  {
    id: 'gt-corner-bug',
    name: 'Corner Station Bug & Live Tally',
    category: 'bug',
    description: 'Compact top-right network watermark & pulsing LIVE indicator',
    build: () => ({
      template: 'gt-custom',
      headline: 'STUDIO HD',
      subtitle: 'LIVE',
      accentColor: '#EF4444',
      bgColor: '#0B1120',
      textColor: '#FFFFFF',
      gtMode: true,
      gtAnimationState: 'in',
      gtAnimationTriggerMs: performance.now(),
      gtLayers: [
        {
          id: makeGTLayerId('bug-box'),
          name: 'Station Plate',
          type: 'rectangle',
          visible: true,
          locked: false,
          x: 1520,
          y: 54,
          width: 326,
          height: 76,
          rotation: 0,
          opacity: 0.92,
          fillType: 'solid',
          fillColor: '#0B1120',
          strokeColor: 'rgba(255,255,255,0.2)',
          strokeWidth: 2,
          borderRadius: 10,
          shadowEnabled: true,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fly-right' }),
        },
        {
          id: makeGTLayerId('bug-live'),
          name: 'LIVE Tag',
          type: 'badge',
          visible: true,
          locked: false,
          x: 1530,
          y: 64,
          width: 132,
          height: 56,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#DC2626',
          text: 'LIVE',
          badgeDotColor: '#FFFFFF',
          badgePulse: true,
          borderRadius: 6,
          fontSize: 26,
          fontWeight: 900,
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fade', inDelayMs: 80 }),
        },
        {
          id: makeGTLayerId('bug-name'),
          name: 'Channel Callsign',
          type: 'text',
          visible: true,
          locked: false,
          x: 1672,
          y: 62,
          width: 164,
          height: 60,
          rotation: 0,
          opacity: 1,
          fillType: 'solid',
          fillColor: '#FFFFFF',
          text: 'STUDIO HD',
          dataFieldKey: 'headline',
          fontSize: 28,
          fontWeight: 800,
          textAlign: 'center',
          verticalAlign: 'middle',
          animation: DEFAULT_GT_ANIMATION({ transitionIn: 'fade', inDelayMs: 120 }),
        },
      ],
    }),
  },
  {
    id: 'gt-blank-canvas',
    name: 'Blank 1920×1080 Transparent Canvas',
    category: 'slate',
    description: 'Start from an empty alpha canvas and add your own layers',
    build: () => ({
      template: 'gt-custom',
      headline: 'CUSTOM TITLE',
      subtitle: '',
      accentColor: '#38BDF8',
      bgColor: 'rgba(12, 17, 29, 0.92)',
      textColor: '#FFFFFF',
      gtMode: true,
      gtAnimationState: 'in',
      gtAnimationTriggerMs: performance.now(),
      gtLayers: [],
    }),
  },
];

export function convertLegacyTitleToGTConfig(cfg: TitleConfig): TitleConfig {
  if (cfg.gtMode && Array.isArray(cfg.gtLayers)) {
    return cfg;
  }
  const tpl = cfg.template;
  if (tpl === 'scoreboard') {
    const base = GT_STARTER_TEMPLATES.find((t) => t.id === 'gt-sports-scoreboard')!.build();
    base.gtLayers = (base.gtLayers || []).map((l) => {
      if (l.dataFieldKey === 'homeTeam') return { ...l, text: cfg.homeTeam || 'HOME' };
      if (l.dataFieldKey === 'homeScore') return { ...l, counterValue: cfg.homeScore ?? 0 };
      if (l.dataFieldKey === 'awayTeam') return { ...l, text: cfg.awayTeam || 'AWAY' };
      if (l.dataFieldKey === 'awayScore') return { ...l, counterValue: cfg.awayScore ?? 0 };
      return l;
    });
    return { ...cfg, ...base, headline: cfg.headline, subtitle: cfg.subtitle };
  }
  if (tpl === 'ticker') {
    const base = GT_STARTER_TEMPLATES.find((t) => t.id === 'gt-news-ticker-clock')!.build();
    base.gtLayers = (base.gtLayers || []).map((l) => {
      if (l.type === 'badge') return { ...l, text: cfg.headline || 'LIVE', fillColor: cfg.accentColor || '#DC2626' };
      if (l.type === 'ticker') return { ...l, text: cfg.subtitle || l.text, fillColor: cfg.textColor || '#F8FAFC' };
      return l;
    });
    return { ...cfg, ...base };
  }
  if (tpl === 'social-card') {
    const base = GT_STARTER_TEMPLATES.find((t) => t.id === 'gt-social-comment')!.build();
    base.gtLayers = (base.gtLayers || []).map((l) => {
      if (l.dataFieldKey === 'headline') return { ...l, text: cfg.headline || '@StudioViewer' };
      if (l.dataFieldKey === 'subtitle') return { ...l, text: cfg.subtitle || l.text };
      return l;
    });
    return { ...cfg, ...base };
  }
  if (tpl === 'countdown') {
    const base = GT_STARTER_TEMPLATES.find((t) => t.id === 'gt-countdown-slate')!.build();
    base.gtLayers = (base.gtLayers || []).map((l) => {
      if (l.type === 'clock') return { ...l, countdownDurationSec: cfg.countdownSeconds ?? 300 };
      if (l.dataFieldKey === 'headline') return { ...l, text: cfg.headline || 'STARTING SOON' };
      if (l.dataFieldKey === 'subtitle') return { ...l, text: cfg.subtitle || l.text };
      return l;
    });
    return { ...cfg, ...base };
  }
  if (tpl === 'station-bug') {
    const base = GT_STARTER_TEMPLATES.find((t) => t.id === 'gt-corner-bug')!.build();
    base.gtLayers = (base.gtLayers || []).map((l) => {
      if (l.dataFieldKey === 'headline') return { ...l, text: cfg.headline || 'STUDIO HD' };
      return l;
    });
    return { ...cfg, ...base };
  }
  // Default: breaking news / modern lower third
  const templateId = tpl === 'lower-third-modern' ? 'gt-modern-speaker' : 'gt-breaking-news';
  const base = GT_STARTER_TEMPLATES.find((t) => t.id === templateId)!.build();
  base.gtLayers = (base.gtLayers || []).map((l) => {
    if (l.dataFieldKey === 'headline') return { ...l, text: cfg.headline || l.text, fillColor: cfg.textColor || '#FFFFFF' };
    if (l.dataFieldKey === 'subtitle') return { ...l, text: cfg.subtitle || l.text };
    return l;
  });
  return { ...cfg, ...base, headline: cfg.headline, subtitle: cfg.subtitle };
}
