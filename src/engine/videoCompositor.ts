import {
  BibleDisplayState,
  BroadcastInput,
  OverlayChannelState,
  OverlayPlacement,
  SongsDisplayState,
  SubtitleStyleConfig,
  TeleprompterDisplayState,
  TitleConfig,
  TransitionType,
} from '../types/broadcast';
import { getActiveSubtitleCueText, SubtitleCue } from './videoSubtitleExtractor';
import { webglChromaKeyer } from './webglChromaKey';
import { ndiInputReceiver } from './ndiInputReceiver';
import { renderTelestratorStrokes } from './telestratorRenderer';
import { drawGTComposition } from './gtTitleEngine';
import { renderVirtualSetToContext } from './virtualSetEngine';
import { virtualSetEngine, type VirtualSetFrameSourceRef } from '../virtualset/renderer';
import type {
  PhotoTransitionEffect,
  PptxDeck,
  PptxElementAnimation,
  PptxShapeElement,
  PptxSlide,
  PptxSlideTransition,
} from '../types/broadcast';

export interface MediaSourceRegistry {
  images: Map<string, HTMLImageElement>;
  videos: Map<string, HTMLVideoElement>;
  streams: Map<string, MediaStream>;
  omtCanvases?: Map<string, HTMLCanvasElement>;
  subtitles?: Map<string, SubtitleCue[]>;
  subtitleOverlays?: Map<string, HTMLVideoElement>;
  globalSubtitleStyle?: SubtitleStyleConfig;
  useGpuChromaKey?: boolean;
  isOverlayPass?: boolean;
}

const scratchCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
const scratchCtx = scratchCanvas ? scratchCanvas.getContext('2d', { willReadFrequently: true }) : null;

const keyScratchCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;

const PROMPTER_CANVAS_THEMES: Record<
  TeleprompterDisplayState['theme'],
  { bg: string; fg: string; cue: string; guide: string }
> = {
  classic: { bg: '#000000', fg: '#FFFFFF', cue: '#38BDF8', guide: 'rgba(56, 189, 248, 0.16)' },
  'high-yellow': { bg: '#000000', fg: '#FACC15', cue: '#F87171', guide: 'rgba(250, 204, 21, 0.16)' },
  amber: { bg: '#09090B', fg: '#FDE68A', cue: '#34D399', guide: 'rgba(251, 191, 36, 0.14)' },
  slate: { bg: '#0F172A', fg: '#F1F5F9', cue: '#60A5FA', guide: 'rgba(96, 165, 250, 0.16)' },
  light: { bg: '#F8FAFC', fg: '#09090B', cue: '#2563EB', guide: 'rgba(37, 99, 235, 0.12)' },
};

function renderTeleprompterToContext(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state?: TeleprompterDisplayState
) {
  const theme = PROMPTER_CANVAS_THEMES[state?.theme || 'classic'] || PROMPTER_CANVAS_THEMES.classic;
  ctx.save();
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, w, h);

  const body = state?.body || 'Open Teleprompter Studio to load or edit your broadcast script.';
  const marginPct = Math.max(4, Math.min(30, state?.marginPct ?? 10));
  const align = state?.align === 'center' ? 'center' : 'left';
  const uppercase = Boolean(state?.uppercase);
  const mirrorX = Boolean(state?.mirrorX);
  const mirrorY = Boolean(state?.mirrorY);
  const scale = h / 540;
  const fontPx = Math.max(12, Math.round((state?.fontSize ?? 44) * 0.72 * scale));
  const lineH = Math.round(fontPx * (state?.lineHeight ?? 1.45));
  const padX = Math.round((marginPct / 100) * w);
  const maxTextW = Math.max(60, w - padX * 2);

  // Word-wrap only clean spoken script lines (strip all [CUE: ...] and bracketed stage notes)
  ctx.font = `700 ${fontPx}px "Inter", system-ui, sans-serif`;
  const wrappedLines: Array<{ text: string; blank: boolean }> = [];
  const rawLines = body.split('\n');
  let prevWasBlank = true;
  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (!prevWasBlank) {
        wrappedLines.push({ text: '', blank: true });
        prevWasBlank = true;
      }
      continue;
    }
    // Skip pure cue/director lines like [CUE: INTRO], [SECTION: ...], [PAUSE], etc.
    if (/^\[[^\]]+\]$/.test(trimmed)) {
      continue;
    }
    // Also strip any inline bracketed cue markers from spoken text
    const cleaned = trimmed.replace(/\[[^\]]*\]/g, '').replace(/\s{2,}/g, ' ').trim();
    if (!cleaned) continue;

    prevWasBlank = false;
    const displayLine = uppercase ? cleaned.toUpperCase() : cleaned;
    const words = displayLine.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxTextW || !current) {
        current = candidate;
      } else {
        wrappedLines.push({ text: current, blank: false });
        current = word;
      }
    }
    if (current) wrappedLines.push({ text: current, blank: false });
  }

  const topPad = Math.round(h * 0.34);
  const bottomPad = Math.round(h * 0.55);
  const totalContentH = wrappedLines.reduce((acc, l) => acc + (l.blank ? lineH * 0.55 : lineH), 0);
  const maxScrollPx = Math.max(0, topPad + totalContentH + bottomPad - h);
  const ratio =
    typeof state?.scrollRatio === 'number'
      ? Math.max(0, Math.min(1, state.scrollRatio))
      : maxScrollPx > 0
      ? Math.max(0, Math.min(1, (state?.scrollTop ?? 0) / Math.max(1, maxScrollPx)))
      : 0;
  const scrollOffsetY = ratio * maxScrollPx;

  // Apply mirror transforms to clean script text only (no guide bands, arrows, cues, or countdown)
  ctx.save();
  ctx.translate(mirrorX ? w : 0, mirrorY ? h : 0);
  ctx.scale(mirrorX ? -1 : 1, mirrorY ? -1 : 1);

  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  ctx.font = `700 ${fontPx}px "Inter", system-ui, sans-serif`;
  ctx.fillStyle = theme.fg;
  const anchorX = align === 'center' ? w / 2 : padX;

  let curY = topPad - scrollOffsetY;
  for (const item of wrappedLines) {
    const step = item.blank ? lineH * 0.55 : lineH;
    if (curY + step >= -lineH && curY <= h + lineH) {
      if (!item.blank) {
        ctx.fillText(item.text, anchorX, curY);
      }
    }
    curY += step;
  }
  ctx.restore();

  ctx.restore();
}
const keyScratchCtx = keyScratchCanvas ? keyScratchCanvas.getContext('2d', { willReadFrequently: true }) : null;

interface DelayRingEntry {
  ts: number;
  canvas: HTMLCanvasElement;
}

interface DelayRingBuffer {
  sourceId: string;
  lastCaptureMs: number;
  frames: DelayRingEntry[];
}

const delayBuffers = new Map<string, DelayRingBuffer>();
const DELAY_CAPTURE_INTERVAL_MS = 84; // ~12fps rolling frame buffer
const DELAY_MAX_SECONDS = 15;

function captureAndReadDelayFrame(
  delayInputId: string,
  srcInput: BroadcastInput,
  delaySeconds: number,
  allInputs: BroadcastInput[],
  registry: MediaSourceRegistry,
  timeMs: number,
  nextVisited: Set<string>
): { frame: HTMLCanvasElement | null; bufferedSec: number; targetSec: number } {
  const targetSec = Math.max(1, Math.min(DELAY_MAX_SECONDS, Math.round(delaySeconds || 3)));
  if (typeof document === 'undefined') {
    return { frame: null, bufferedSec: 0, targetSec };
  }

  let ring = delayBuffers.get(delayInputId);
  if (!ring || ring.sourceId !== srcInput.id) {
    ring = { sourceId: srcInput.id, lastCaptureMs: 0, frames: [] };
    delayBuffers.set(delayInputId, ring);
  }

  const maxFrames = Math.ceil(((targetSec + 1.5) * 1000) / DELAY_CAPTURE_INTERVAL_MS);
  if (timeMs - ring.lastCaptureMs >= DELAY_CAPTURE_INTERVAL_MS || ring.frames.length === 0) {
    ring.lastCaptureMs = timeMs;
    let frameCanvas: HTMLCanvasElement;
    if (ring.frames.length >= maxFrames) {
      const recycled = ring.frames.shift()!;
      frameCanvas = recycled.canvas;
    } else {
      frameCanvas = document.createElement('canvas');
      frameCanvas.width = 640;
      frameCanvas.height = 360;
    }
    const fctx = frameCanvas.getContext('2d');
    if (fctx) {
      fctx.fillStyle = '#020617';
      fctx.fillRect(0, 0, frameCanvas.width, frameCanvas.height);
      renderInputToContext(
        fctx,
        frameCanvas.width,
        frameCanvas.height,
        srcInput,
        allInputs,
        registry,
        timeMs,
        nextVisited
      );
    }
    ring.frames.push({ ts: timeMs, canvas: frameCanvas });
  }

  const targetTs = timeMs - targetSec * 1000;
  let chosen: DelayRingEntry | null = null;
  for (let i = ring.frames.length - 1; i >= 0; i--) {
    if (ring.frames[i].ts <= targetTs) {
      chosen = ring.frames[i];
      break;
    }
  }
  const oldestTs = ring.frames[0]?.ts ?? timeMs;
  const bufferedSec = Math.max(0, (timeMs - oldestTs) / 1000);
  if (!chosen && ring.frames.length > 0) {
    chosen = ring.frames[0];
  }
  return { frame: chosen ? chosen.canvas : null, bufferedSec, targetSec };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [0, 177, 64];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function drawSmpteBars(ctx: CanvasRenderingContext2D, w: number, h: number, timeMs: number) {
  const topColors = ['#C0C0C0', '#C0C000', '#00C0C0', '#00C000', '#C000C0', '#C00000', '#0000C0'];
  const barW = w / 7;
  const topH = h * 0.67;

  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = topColors[i];
    ctx.fillRect(i * barW, 0, Math.ceil(barW), topH);
  }

  const midColors = ['#0000C0', '#131313', '#C000C0', '#131313', '#00C0C0', '#131313', '#C0C0C0'];
  const midH = h * 0.08;
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = midColors[i];
    ctx.fillRect(i * barW, topH, Math.ceil(barW), midH);
  }

  const botY = topH + midH;
  const botH = h - botY;
  const segments = [
    { w: (w * 5) / 28, color: '#00214C' },
    { w: (w * 5) / 28, color: '#FFFFFF' },
    { w: (w * 5) / 28, color: '#32006A' },
    { w: (w * 6) / 28, color: '#131313' },
    { w: (w * 2) / 28, color: '#090909' },
    { w: (w * 2) / 28, color: '#131313' },
    { w: (w * 3) / 28, color: '#1D1D1D' },
  ];
  let cx = 0;
  for (const seg of segments) {
    ctx.fillStyle = seg.color;
    ctx.fillRect(cx, botY, Math.ceil(seg.w), botH);
    cx += seg.w;
  }

  // Animated broadcast reference sweep & slate
  const sweepX = ((timeMs * 0.18) % (w + 120)) - 60;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(sweepX, 0, 12, h);

  ctx.fillStyle = 'rgba(11, 14, 20, 0.85)';
  const boxW = w * 0.42;
  const boxH = h * 0.15;
  ctx.fillRect((w - boxW) / 2, h * 0.28, boxW, boxH);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = Math.max(1, w * 0.002);
  ctx.strokeRect((w - boxW) / 2, h * 0.28, boxW, boxH);

  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(h * 0.042)}px "Inter", sans-serif`;
  ctx.fillText('VISIONMIX HD · 1080p60 · 1kHz REF', w / 2, h * 0.355);
}

function drawBroadcastClock(ctx: CanvasRenderingContext2D, w: number, h: number, timeMs: number) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#161B33');
  grad.addColorStop(1, '#1E1B4B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  const step = Math.max(24, w / 16);
  for (let gx = 0; gx < w; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = 0; gy < h; gy += step) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ms = String(Math.floor((timeMs % 1000) / 10)).padStart(2, '0');

  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.31;

  // Sweep ring
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = Math.max(3, r * 0.06);
  ctx.stroke();

  const secAngle = ((now.getSeconds() + (now.getMilliseconds() / 1000)) / 60) * Math.PI * 2 - Math.PI / 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, secAngle);
  ctx.strokeStyle = '#0EA5E9';
  ctx.lineWidth = Math.max(3, r * 0.06);
  ctx.stroke();

  ctx.fillStyle = '#E2E8F0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(h * 0.13)}px "Inter", sans-serif`;
  ctx.fillText(`${hh}:${mm}:${ss}`, cx, cy - h * 0.02);

  ctx.fillStyle = '#38BDF8';
  ctx.font = `700 ${Math.round(h * 0.045)}px "Inter", sans-serif`;
  ctx.fillText(`FRAME .${ms} · MASTER SYNC`, cx, cy + h * 0.11);
}

function drawNdiLiveOrWaitingFeed(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeMs: number,
  label: string,
  channelName?: string
) {
  const liveFrame = ndiInputReceiver.getLatestFrame(channelName || label);
  if (liveFrame && liveFrame.complete && liveFrame.naturalWidth > 0) {
    const srcAspect = liveFrame.naturalWidth / liveFrame.naturalHeight;
    const dstAspect = w / Math.max(1, h);
    let dw = w;
    let dh = h;
    let dx = 0;
    let dy = 0;
    if (srcAspect > dstAspect) {
      dw = w;
      dh = w / srcAspect;
      dy = (h - dh) / 2;
    } else {
      dh = h;
      dw = h * srcAspect;
      dx = (w - dw) / 2;
    }
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(liveFrame, dx, dy, dw, dh);
    return;
  }

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#091526');
  grad.addColorStop(0.5, '#172554');
  grad.addColorStop(1, '#09111E');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const pulse = 0.25 + 0.2 * Math.sin(timeMs * 0.004);
  const pad = Math.min(w, h) * 0.07;
  const corner = Math.min(w, h) * 0.08;
  ctx.strokeStyle = `rgba(56, 189, 248, ${pulse + 0.3})`;
  ctx.lineWidth = Math.max(1.5, w * 0.0025);
  const corners = [
    [pad, pad, 1, 1],
    [w - pad, pad, -1, 1],
    [pad, h - pad, 1, -1],
    [w - pad, h - pad, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * corner, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * corner);
    ctx.stroke();
  }

  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(h * 0.048)}px "Inter", sans-serif`;
  ctx.fillText(`NDI RECEIVER · ${channelName || label || 'ANY CHANNEL'}`, w / 2, h * 0.45);

  ctx.fillStyle = '#38BDF8';
  ctx.font = `700 ${Math.round(h * 0.032)}px "Inter", sans-serif`;
  const count = ndiInputReceiver.getDiscoveredChannels().length;
  ctx.fillText(
    count > 0
      ? `${count} NDI channel${count === 1 ? '' : 's'} detected — select in Inspector`
      : 'Listening for live NDI / LAN stream on /ws/ndi…',
    w / 2,
    h * 0.56
  );
}

export function drawTitleGraphic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: TitleConfig,
  timeMs: number
) {
  if (cfg.gtMode && Array.isArray(cfg.gtLayers)) {
    drawGTComposition(ctx, w, h, cfg, timeMs);
    return;
  }

  const accent = cfg.accentColor || '#DC2626';
  const bg = cfg.bgColor || '#0F172A';
  const txt = cfg.textColor || '#F8FAFC';

  if (cfg.template === 'lower-third-news' || cfg.template === 'lower-third-modern') {
    const barH = h * 0.16;
    const barY = h * 0.77;
    const barX = w * 0.05;
    const barW = w * 0.62;

    // Main lower third bar
    ctx.fillStyle = bg;
    ctx.fillRect(barX, barY, barW, barH);

    // Accent strip
    ctx.fillStyle = accent;
    ctx.fillRect(barX, barY, w * 0.012, barH);

    ctx.fillStyle = txt;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(h * 0.048)}px "Inter", sans-serif`;
    ctx.fillText(cfg.headline || 'BREAKING UPDATE', barX + w * 0.028, barY + barH * 0.36);

    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.font = `700 ${Math.round(h * 0.031)}px "Inter", sans-serif`;
    ctx.fillText(cfg.subtitle || 'Live Studio Broadcast Feed', barX + w * 0.028, barY + barH * 0.72);
    return;
  }

  if (cfg.template === 'scoreboard') {
    const bx = w * 0.04;
    const by = h * 0.05;
    const bw = w * 0.36;
    const bh = h * 0.095;

    ctx.fillStyle = bg;
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = accent;
    ctx.fillRect(bx, by, bw * 0.025, bh);

    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(h * 0.036)}px "Inter", sans-serif`;

    ctx.fillStyle = txt;
    ctx.textAlign = 'left';
    ctx.fillText(`${cfg.homeTeam || 'HOME'} ${cfg.homeScore ?? 0}`, bx + bw * 0.06, by + bh * 0.5);

    ctx.fillStyle = '#94A3B8';
    ctx.textAlign = 'center';
    ctx.fillText('VS', bx + bw * 0.5, by + bh * 0.5);

    ctx.fillStyle = txt;
    ctx.textAlign = 'right';
    ctx.fillText(`${cfg.awayTeam || 'AWAY'} ${cfg.awayScore ?? 0}`, bx + bw * 0.94, by + bh * 0.5);
    return;
  }

  if (cfg.template === 'ticker') {
    const th = h * 0.075;
    const ty = h - th;
    ctx.fillStyle = bg;
    ctx.fillRect(0, ty, w, th);

    const badgeW = w * 0.16;
    ctx.fillStyle = accent;
    ctx.fillRect(0, ty, badgeW, th);

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(h * 0.028)}px "Inter", sans-serif`;
    ctx.fillText(cfg.headline || 'LIVE', badgeW / 2, ty + th / 2);

    ctx.save();
    ctx.beginPath();
    ctx.rect(badgeW, ty, w - badgeW, th);
    ctx.clip();

    const text = `${cfg.subtitle || 'Live broadcast coverage in progress — Follow multi-camera production updates.'}     •     `;
    ctx.font = `700 ${Math.round(h * 0.028)}px "Inter", sans-serif`;
    const textWidth = Math.max(w * 0.5, ctx.measureText(text).width);
    const offset = ((timeMs * 0.09) % textWidth);

    ctx.fillStyle = txt;
    ctx.textAlign = 'left';
    ctx.fillText(text, badgeW + w * 0.02 - offset, ty + th / 2);
    ctx.fillText(text, badgeW + w * 0.02 - offset + textWidth, ty + th / 2);
    ctx.restore();
    return;
  }

  if (cfg.template === 'station-bug') {
    const bw = w * 0.16;
    const bh = h * 0.07;
    const bx = w * 0.80;
    const by = h * 0.05;
    ctx.fillStyle = 'rgba(11, 14, 20, 0.82)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = accent;
    ctx.fillRect(bx, by, bw * 0.06, bh);
    ctx.fillStyle = txt;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(h * 0.032)}px "Inter", sans-serif`;
    ctx.fillText(cfg.headline || 'VMIX LIVE', bx + bw * 0.53, by + bh / 2);
    return;
  }

  if (cfg.template === 'social-card') {
    const cw = w * 0.44;
    const ch = h * 0.22;
    const cx = w * 0.05;
    const cy = h * 0.70;
    ctx.fillStyle = bg;
    ctx.fillRect(cx, cy, cw, ch);
    ctx.fillStyle = accent;
    ctx.fillRect(cx, cy, cw, h * 0.01);
    ctx.fillStyle = '#38BDF8';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `700 ${Math.round(h * 0.032)}px "Inter", sans-serif`;
    ctx.fillText(cfg.headline || '@StudioProducer', cx + w * 0.02, cy + h * 0.03);
    ctx.fillStyle = txt;
    ctx.font = `700 ${Math.round(h * 0.033)}px "Inter", sans-serif`;
    ctx.fillText(cfg.subtitle || 'Great production setup on the main stage!', cx + w * 0.02, cy + h * 0.09);
    return;
  }

  // Countdown slate
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  const totalSec = Math.max(0, (cfg.countdownSeconds ?? 300) - Math.floor(timeMs / 1000) % (cfg.countdownSeconds || 300));
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');

  ctx.fillStyle = txt;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(h * 0.16)}px "Inter", sans-serif`;
  ctx.fillText(`${mins}:${secs}`, w / 2, h * 0.46);
  ctx.fillStyle = accent;
  ctx.font = `700 ${Math.round(h * 0.04)}px "Inter", sans-serif`;
  ctx.fillText(cfg.headline || 'STARTING SOON', w / 2, h * 0.64);
}

function drawBaseInputSource(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  input: BroadcastInput,
  allInputs: BroadcastInput[],
  registry: MediaSourceRegistry,
  timeMs: number,
  visitedIds: Set<string>,
  fitMode: 'contain' | 'cover' = 'contain'
) {
  if (input.type === 'image') {
    const img = registry.images.get(input.id);
    if (img && img.complete && img.naturalWidth > 0) {
      drawMediaSource(ctx, img, img.naturalWidth, img.naturalHeight, w, h, input, fitMode);
    } else {
      ctx.fillStyle = '#1E1B4B';
      ctx.fillRect(0, 0, w, h);
    }
    return;
  }

  if (
    input.type === 'video' ||
    input.type === 'webcam' ||
    input.type === 'screen' ||
    input.type === 'dvd' ||
    input.type === 'list' ||
    input.type === 'stream'
  ) {
    const vid = registry.videos.get(input.id);
    if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
      drawMediaSource(ctx, vid, vid.videoWidth, vid.videoHeight, w, h, input, fitMode);
      if (input.subtitlesEnabled !== false) {
        // 1. Render synchronized bitmap subtitle overlay (PGS / DVD VobSub / DVB) if active
        const subOverlay = registry.subtitleOverlays?.get(input.id);
        if (subOverlay && subOverlay.readyState >= 2 && subOverlay.videoWidth > 0 && subOverlay.videoHeight > 0) {
          const ovlAspect = subOverlay.videoWidth / subOverlay.videoHeight;
          const dstAspect = w / Math.max(1, h);
          let dw = w;
          let dh = h;
          let dx = 0;
          let dy = 0;
          if (fitMode === 'cover') {
            if (ovlAspect > dstAspect) {
              dh = h;
              dw = h * ovlAspect;
              dx = (w - dw) / 2;
            } else {
              dw = w;
              dh = w / ovlAspect;
              dy = (h - dh) / 2;
            }
          } else {
            if (ovlAspect > dstAspect) {
              dw = w;
              dh = w / ovlAspect;
              dy = (h - dh) / 2;
            } else {
              dh = h;
              dw = h * ovlAspect;
              dx = (w - dw) / 2;
            }
          }
          ctx.drawImage(subOverlay, dx, dy, dw, dh);
        }

        // 2. Render text / CEA-608 CC / native HTML5 subtitle cues in any language
        const activeSub = getActiveSubtitleCueText(vid, registry.subtitles?.get(input.id));
        if (activeSub) {
          const mergedStyle: SubtitleStyleConfig = {
            sizeScale: 1,
            bottomOffsetPct: 8,
            shadowStrength: 1.2,
            textColor: '#FFFFFF',
            ...(registry.globalSubtitleStyle || {}),
            ...(input.subtitleStyle || {}),
          };
          drawBroadcastVideoSubtitle(ctx, w, h, activeSub, mergedStyle);
        }
      }
      return;
    }
    if (input.type === 'video' || input.type === 'webcam' || input.type === 'screen') {
      ctx.fillStyle = '#1E1B4B';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = vid?.error ? '#38BDF8' : '#94A3B8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.round(h * 0.045)}px "Inter", sans-serif`;
      ctx.fillText(
        input.type === 'webcam'
          ? 'Camera Initializing…'
          : input.type === 'screen'
          ? 'Waiting for Screen Share…'
          : vid?.error
          ? `VIDEO · ${input.name}`
          : 'Loading Media…',
        w / 2,
        h / 2
      );
      return;
    }
    // Render broadcast card for DVD / List / Stream when no active HTMLVideoElement is decoded yet
    ctx.fillStyle = '#161B33';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = Math.max(1.5, h * 0.004);
    ctx.strokeRect(w * 0.06, h * 0.08, w * 0.88, h * 0.84);
    ctx.fillStyle = '#38BDF8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(h * 0.055)}px "Inter", sans-serif`;
    const tag =
      input.type === 'dvd'
        ? 'DVD PLAYER'
        : input.type === 'list'
        ? 'PLAYLIST'
        : 'STREAM / SRT';
    ctx.fillText(`${tag} · ${input.name}`, w / 2, h * 0.45);
    if (input.sourceUrl) {
      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(h * 0.036)}px "Inter", sans-serif`;
      ctx.fillText(input.sourceUrl.slice(0, 48), w / 2, h * 0.57);
    }
    return;
  }

  if (input.type === 'photos' || input.type === 'powerpoint' || input.type === 'stinger') {
    if (input.type === 'powerpoint' && input.pptxDeck && input.pptxDeck.slides.length > 0) {
      const deck = input.pptxDeck;
      const deckAspect =
        deck.width > 0 && deck.height > 0 ? deck.width / deck.height : 16 / 9;
      const targetAspect = w / Math.max(1, h);
      const needsAspectFit = Math.abs(targetAspect - deckAspect) > 0.02;
      const hasPtzAdjustment =
        input.ptz.cropLeft > 0 ||
        input.ptz.cropRight > 0 ||
        input.ptz.cropTop > 0 ||
        input.ptz.cropBottom > 0 ||
        input.ptz.zoom !== 1 ||
        input.ptz.panX !== 0 ||
        input.ptz.panY !== 0 ||
        input.ptz.flipH;
      if (needsAspectFit || hasPtzAdjustment) {
        const native = computeNativeLandscapeSize(w, h, deckAspect);
        const scratch = getAspectScratch(native.width, native.height);
        if (scratch) {
          drawPptxDeck(scratch.ctx, native.width, native.height, input, registry, timeMs);
          drawMediaSource(ctx, scratch.canvas, native.width, native.height, w, h, input, fitMode);
          return;
        }
      }
      drawPptxDeck(ctx, w, h, input, registry, timeMs);
      return;
    }

    const slides = input.slides || [];
    if (slides.length > 0) {
      const interval = Math.max(40, input.slideIntervalMs || (input.type === 'stinger' ? 60 : 3000));
      let idx = 0;
      let prevIdx = 0;
      let elapsedInSlide = interval;

      if (input.isPlaying) {
        const rawStep = Math.floor(timeMs / interval);
        elapsedInSlide = timeMs % interval;
        if (input.photoShuffle && slides.length > 1) {
          idx = (rawStep * 7 + 3) % slides.length;
          prevIdx = ((rawStep - 1) * 7 + 3 + slides.length * 7) % slides.length;
        } else {
          idx = rawStep % slides.length;
          prevIdx = (idx - 1 + slides.length) % slides.length;
        }
      } else {
        idx = ((input.slideIndex || 0) % slides.length + slides.length) % slides.length;
        prevIdx =
          input.prevSlideIndex !== undefined
            ? ((input.prevSlideIndex % slides.length) + slides.length) % slides.length
            : (idx - 1 + slides.length) % slides.length;
        elapsedInSlide =
          input.slideTransitionTriggerMs !== undefined
            ? Math.max(0, timeMs - input.slideTransitionTriggerMs)
            : interval;
      }

      const curImg = registry.images.get(`${input.id}::${idx}`);
      const prevImg =
        prevIdx !== idx ? registry.images.get(`${input.id}::${prevIdx}`) : undefined;
      const fx: PhotoTransitionEffect =
        input.type === 'photos' ? input.photoTransition || 'fade' : 'cut';
      const transMs = Math.max(120, Math.min(interval * 0.8, input.photoTransitionMs ?? 700));
      const t = fx === 'cut' ? 1 : Math.max(0, Math.min(1, elapsedInSlide / transMs));
      const kenProgress = Math.max(0, Math.min(1, elapsedInSlide / interval));

      if (curImg && curImg.complete && curImg.naturalWidth > 0) {
        if (fx === 'ken-burns') {
          const kbScale = 1.0 + kenProgress * 0.14;
          const kbPanX = ((idx % 2 === 0 ? 1 : -1) * (kenProgress - 0.5)) * w * 0.05;
          const kbPanY = ((idx % 3 === 0 ? -1 : 1) * (kenProgress - 0.5)) * h * 0.03;
          ctx.save();
          if (t < 1 && prevImg && prevImg.complete && prevImg.naturalWidth > 0) {
            drawMediaSource(ctx, prevImg, prevImg.naturalWidth, prevImg.naturalHeight, w, h, input, fitMode);
          }
          ctx.globalAlpha = t < 1 ? t : 1;
          ctx.translate(w / 2 + kbPanX, h / 2 + kbPanY);
          ctx.scale(kbScale, kbScale);
          ctx.translate(-w / 2, -h / 2);
          drawMediaSource(ctx, curImg, curImg.naturalWidth, curImg.naturalHeight, w, h, input, 'cover');
          ctx.restore();
          return;
        }

        if (t < 1 && prevImg && prevImg.complete && prevImg.naturalWidth > 0) {
          drawPhotoTransitionPair(ctx, w, h, prevImg, curImg, input, fx, t, fitMode);
          return;
        }

        drawMediaSource(ctx, curImg, curImg.naturalWidth, curImg.naturalHeight, w, h, input, fitMode);
        return;
      }
    }
    ctx.fillStyle = '#161B33';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#38BDF8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(h * 0.055)}px "Inter", sans-serif`;
    const label =
      input.type === 'powerpoint'
        ? 'PRESENTATION SLIDES'
        : input.type === 'stinger'
        ? 'IMAGE SEQUENCE / STINGER'
        : 'PHOTO SLIDESHOW';
    ctx.fillText(`${label} · ${input.name}`, w / 2, h / 2);
    return;
  }

  if (input.type === 'colour') {
    ctx.fillStyle = input.solidColor || '#0284C7';
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (input.type === 'colorbars') {
    drawSmpteBars(ctx, w, h, timeMs);
    return;
  }

  if (input.type === 'clock') {
    drawBroadcastClock(ctx, w, h, timeMs);
    return;
  }

  if (input.type === 'ndi_sim') {
    drawNdiLiveOrWaitingFeed(ctx, w, h, timeMs, input.name, input.ndiChannelName);
    return;
  }

  if (input.type === 'omt') {
    const omtCanvas = registry.omtCanvases?.get(input.id);
    if (omtCanvas && omtCanvas.width > 0 && omtCanvas.height > 0 && input.omtStatus === 'connected') {
      drawMediaSource(ctx, omtCanvas, omtCanvas.width, omtCanvas.height, w, h, input, fitMode);
      return;
    }
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#07141f');
    grad.addColorStop(1, '#0f1f30');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    const stroke =
      input.omtStatus === 'error'
        ? 'rgba(248, 113, 113, 0.7)'
        : input.omtStatus === 'reconnecting' || input.omtStatus === 'connecting'
        ? 'rgba(251, 191, 36, 0.65)'
        : 'rgba(56, 189, 248, 0.5)';
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(1.5, h * 0.004);
    ctx.strokeRect(w * 0.06, h * 0.08, w * 0.88, h * 0.84);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#F8FAFC';
    ctx.font = `700 ${Math.round(h * 0.048)}px "Inter", sans-serif`;
    ctx.fillText(`OMT RECEIVER · ${input.omtSourceName || input.name}`.slice(0, 44), w / 2, h * 0.42);
    ctx.fillStyle =
      input.omtStatus === 'error'
        ? '#FCA5A5'
        : input.omtStatus === 'reconnecting' || input.omtStatus === 'connecting'
        ? '#FCD34D'
        : '#38BDF8';
    ctx.font = `600 ${Math.round(h * 0.032)}px "Inter", sans-serif`;
    const sub =
      input.omtStatus === 'error'
        ? input.omtError || 'OMT connection error — retrying'
        : input.omtStatus === 'reconnecting'
        ? 'Reconnecting to OMT sender...'
        : input.omtSourceAddress || 'Waiting for omt:// video frames...';
    ctx.fillText(sub.slice(0, 58), w / 2, h * 0.54);
    return;
  }

  if (input.type === 'title' && input.titleConfig) {
    drawTitleGraphic(ctx, w, h, input.titleConfig, timeMs);
    return;
  }

  if (input.type === 'bible' && input.bibleDisplay) {
    renderBibleOverlayToContext(ctx, w, h, input.bibleDisplay, 1, timeMs);
    return;
  }

  if (input.type === 'songs' && input.songsDisplay) {
    renderSongsOverlayToContext(ctx, w, h, input.songsDisplay, 1);
    return;
  }

  if (input.type === 'teleprompter') {
    renderTeleprompterToContext(ctx, w, h, input.teleprompterDisplay);
    return;
  }

  if (input.type === 'audio' || input.type === 'audio_input') {
    ctx.fillStyle = '#161B33';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = input.type === 'audio_input' ? '#34D399' : '#38BDF8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(h * 0.05)}px "Inter", sans-serif`;
    ctx.fillText(
      `${input.type === 'audio_input' ? 'MIC / AUDIO INPUT' : 'AUDIO FILE'} · ${input.name}`,
      w / 2,
      h / 2
    );
    return;
  }

  if (input.type === 'delay') {
    const srcInput = input.delaySourceId
      ? allInputs.find((i) => i.id === input.delaySourceId)
      : undefined;
    const nextVisited = new Set(visitedIds);
    nextVisited.add(input.id);
    if (srcInput && !nextVisited.has(srcInput.id)) {
      const delayed = captureAndReadDelayFrame(
        input.id,
        srcInput,
        input.delaySeconds ?? 3,
        allInputs,
        registry,
        timeMs,
        nextVisited
      );
      if (delayed.frame) {
        ctx.drawImage(delayed.frame, 0, 0, w, h);
      } else {
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, 0, w, h);
      }
      const isWarming = delayed.bufferedSec < delayed.targetSec - 0.15;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.fillRect(w * 0.03, h * 0.05, w * (isWarming ? 0.34 : 0.24), h * 0.085);
      ctx.fillStyle = isWarming ? '#38BDF8' : '#FACC15';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.round(h * 0.036)}px "Inter", sans-serif`;
      ctx.fillText(
        isWarming
          ? `DELAY BUFFER ${delayed.bufferedSec.toFixed(1)}s / ${delayed.targetSec}s`
          : `DELAY -${delayed.targetSec}.0s`,
        w * 0.045,
        h * 0.092
      );
    } else {
      ctx.fillStyle = '#161B33';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#FACC15';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.round(h * 0.044)}px "Inter", sans-serif`;
      ctx.fillText(`VIDEO DELAY · SELECT SOURCE`, w / 2, h / 2);
    }
    return;
  }

  if (input.type === 'telestrator') {
    if (!registry.isOverlayPass) {
      ctx.fillStyle = '#090D16';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 1;
      const gxStep = Math.max(24, w / 16);
      const gyStep = Math.max(24, h / 9);
      for (let gx = gxStep; gx < w; gx += gxStep) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = gyStep; gy < h; gy += gyStep) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }
    }

    const strokes = input.telestratorStrokes || [];
    const nowWallMs = Date.now();
    const visibleStrokes = strokes.filter(
      (s) => !s.fadeAfterMs || !s.createdAt || nowWallMs - s.createdAt < s.fadeAfterMs
    );
    if (visibleStrokes.length > 0) {
      renderTelestratorStrokes(ctx, w, h, visibleStrokes, nowWallMs);
    } else if (!registry.isOverlayPass) {
      ctx.fillStyle = '#94A3B8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.round(h * 0.044)}px "Inter", sans-serif`;
      ctx.fillText('TELESTRATOR · DRAW ON PREVIEW OR /telestrator', w / 2, h * 0.48);
      ctx.fillStyle = '#64748B';
      ctx.font = `700 ${Math.round(h * 0.03)}px "Inter", sans-serif`;
      ctx.fillText('Assign to Overlay 1–8 for transparent live annotations', w / 2, h * 0.57);
    }
    return;
  }

  if (input.type === 'videocall') {
    const vid = registry.videos.get(input.id);
    if (
      vid &&
      vid.readyState >= 2 &&
      vid.videoWidth > 0 &&
      input.callGuestCamOn !== false
    ) {
      drawMediaSource(ctx, vid, vid.videoWidth, vid.videoHeight, w, h, input, fitMode);
      return;
    }

    ctx.fillStyle = '#0B1220';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle =
      input.callState === 'live'
        ? 'rgba(16, 185, 129, 0.55)'
        : input.callState === 'connecting'
        ? 'rgba(245, 158, 11, 0.55)'
        : 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = Math.max(1.5, h * 0.004);
    ctx.strokeRect(w * 0.06, h * 0.08, w * 0.88, h * 0.84);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle =
      input.callState === 'live'
        ? '#34D399'
        : input.callState === 'connecting'
        ? '#FBBF24'
        : '#38BDF8';
    ctx.font = `700 ${Math.round(h * 0.046)}px "Inter", sans-serif`;
    const statusHeadline =
      input.callState === 'live'
        ? input.callGuestCamOn === false
          ? `${input.callGuestName || 'GUEST'} · CAMERA OFF`
          : `LIVE GUEST · ${input.callGuestName || input.name}`
        : input.callState === 'connecting'
        ? `CONNECTING · ${input.callGuestName || 'GUEST'}`
        : `REMOTE VIDEO CALL · ${input.name}`;
    ctx.fillText(statusHeadline.slice(0, 44), w / 2, h * 0.42);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = `600 ${Math.round(h * 0.032)}px "Inter", sans-serif`;
    const sub =
      input.callState === 'live' && input.callGuestCamOn === false
        ? 'Audio connected — waiting for guest camera'
        : input.callRoomId
        ? `Invite room: /call/${input.callRoomId}`
        : input.callLabel || 'Open settings to copy guest invite link';
    ctx.fillText(sub.slice(0, 56), w / 2, h * 0.54);
    return;
  }

  if (
    input.type === 'replay' ||
    input.type === 'browser' ||
    input.type === 'zoom'
  ) {
    if (input.type === 'zoom') {
      const zoomVid = registry.videos.get(input.id);
      if (zoomVid && zoomVid.readyState >= 2 && zoomVid.videoWidth > 0) {
        drawMediaSource(ctx, zoomVid, zoomVid.videoWidth, zoomVid.videoHeight, w, h, input, fitMode);
        return;
      }
    }

    ctx.fillStyle = input.type === 'zoom' ? '#071429' : '#0F172A';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle =
      input.type === 'zoom' ? 'rgba(59, 130, 246, 0.55)' : 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = Math.max(1.5, h * 0.004);
    ctx.strokeRect(w * 0.06, h * 0.08, w * 0.88, h * 0.84);

    const badgeMap: Record<string, string> = {
      replay: 'INSTANT REPLAY CHANNEL',
      browser: 'LIVE WEB BROWSER SOURCE',
      zoom: 'ZOOM EXTENSION SOURCE',
    };

    ctx.fillStyle = input.type === 'zoom' ? '#60A5FA' : '#38BDF8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(h * 0.05)}px "Inter", sans-serif`;
    ctx.fillText(`${badgeMap[input.type]} · ${input.name}`, w / 2, h * 0.42);
    const sub =
      input.type === 'zoom' && input.zoomMeetingId
        ? `Meeting ID: ${input.zoomMeetingId}${input.zoomDisplayName ? ` · ${input.zoomDisplayName}` : ''}`
        : input.sourceUrl || input.callLabel || 'Ready in Switcher';
    ctx.fillStyle = '#CBD5E1';
    ctx.font = `700 ${Math.round(h * 0.034)}px "Inter", sans-serif`;
    ctx.fillText(sub.slice(0, 56), w / 2, h * 0.54);
    if (input.type === 'zoom') {
      ctx.fillStyle = '#94A3B8';
      ctx.font = `600 ${Math.round(h * 0.025)}px "Inter", sans-serif`;
      ctx.fillText('Use Extension / Tab Capture to route live Zoom video & audio', w / 2, h * 0.65);
    }
    return;
  }

  if (input.type === 'multiview' && input.virtualSet) {
    const targetAspect = w / Math.max(1, h);
    const nativeAspect = 16 / 9;
    const isNative16by9 = Math.abs(targetAspect - nativeAspect) <= 0.02;
    const compSize = isNative16by9
      ? { width: w, height: h }
      : computeNativeLandscapeSize(w, h, nativeAspect);
    const childFitMode: 'contain' | 'cover' =
      input.virtualSet.camera.fitMode === 'fit' ? 'contain' : 'cover';

    const glCanvas = virtualSetEngine.renderComposite(
      input.virtualSet,
      compSize.width,
      compSize.height,
      timeMs,
      visitedIds,
      (sourceId, nextVisited): VirtualSetFrameSourceRef | null => {
        if (nextVisited.has(sourceId)) return null;
        const child = allInputs.find((i) => i.id === sourceId);
        if (!child) return null;
        if (child.type === 'video' || child.type === 'webcam' || child.type === 'screen' || child.type === 'videocall' || child.type === 'zoom') {
          const vid = registry.videos.get(child.id);
          if (vid && vid.readyState >= 2 && vid.videoWidth > 0 && !vid.error) {
            return {
              id: child.id,
              name: child.name,
              kind: 'video',
              video: vid,
              width: vid.videoWidth,
              height: vid.videoHeight,
            };
          }
          return {
            id: child.id,
            name: child.name,
            kind: 'nosignal',
            width: 640,
            height: 360,
          };
        }
        if (child.type === 'image') {
          const img = registry.images.get(child.id);
          if (img && img.complete && img.naturalWidth > 0) {
            return {
              id: child.id,
              name: child.name,
              kind: 'image',
              image: img,
              width: img.naturalWidth,
              height: img.naturalHeight,
            };
          }
          return {
            id: child.id,
            name: child.name,
            kind: 'nosignal',
            width: 640,
            height: 360,
          };
        }
        if (child.type === 'omt') {
          const omtCanvas = registry.omtCanvases?.get(child.id);
          if (omtCanvas && omtCanvas.width > 0 && omtCanvas.height > 0) {
            return {
              id: child.id,
              name: child.name,
              kind: 'canvas',
              canvas: omtCanvas,
              width: omtCanvas.width,
              height: omtCanvas.height,
            };
          }
          return {
            id: child.id,
            name: child.name,
            kind: 'nosignal',
            width: 640,
            height: 360,
          };
        }
        return {
          id: child.id,
          name: child.name,
          kind: 'procedural',
          width: compSize.width,
          height: compSize.height,
          renderProcedural: (targetCtx, cw, ch) => {
            renderInputToContext(targetCtx, cw, ch, child, allInputs, registry, timeMs, new Set(nextVisited), childFitMode);
          },
        };
      }
    );
    if (!isNative16by9) {
      drawMediaSource(ctx, glCanvas, compSize.width, compSize.height, w, h, input, fitMode);
    } else {
      ctx.drawImage(glCanvas, 0, 0, w, h);
    }
    return;
  }

  if (input.type === 'multiview' && input.virtualSetConfig) {
    const nextVisited = new Set(visitedIds);
    nextVisited.add(input.id);
    const nativeAspect = 16 / 9;
    const isNative16by9 = Math.abs(w / Math.max(1, h) - nativeAspect) <= 0.02;
    const drawVirtualSet = (targetCtx: CanvasRenderingContext2D, tw: number, th: number) => {
      renderVirtualSetToContext(
        targetCtx,
        tw,
        th,
        input.virtualSetConfig!,
        timeMs,
        (cCtx, cw, ch, childId) => {
          if (nextVisited.has(childId)) return;
          const child = allInputs.find((i) => i.id === childId);
          if (!child) return;
          renderInputToContext(cCtx, cw, ch, child, allInputs, registry, timeMs, nextVisited, 'cover');
        }
      );
    };
    if (!isNative16by9) {
      const native = computeNativeLandscapeSize(w, h, nativeAspect);
      const scratch = getAspectScratch(native.width, native.height);
      if (scratch) {
        drawVirtualSet(scratch.ctx, native.width, native.height);
        drawMediaSource(ctx, scratch.canvas, native.width, native.height, w, h, input, fitMode);
        return;
      }
    }
    drawVirtualSet(ctx, w, h);
    return;
  }

  if (input.type === 'multiview' && input.multiViewLayers) {
    const nextVisited = new Set(visitedIds);
    nextVisited.add(input.id);
    const nativeAspect = 16 / 9;
    const isNative16by9 = Math.abs(w / Math.max(1, h) - nativeAspect) <= 0.02;

    const drawLayers = (targetCtx: CanvasRenderingContext2D, tw: number, th: number) => {
      targetCtx.fillStyle = '#0F172A';
      targetCtx.fillRect(0, 0, tw, th);
      for (const layer of input.multiViewLayers!) {
        if (!layer.visible || !layer.inputId || nextVisited.has(layer.inputId)) continue;
        const child = allInputs.find((i) => i.id === layer.inputId);
        if (!child) continue;
        targetCtx.save();
        const lx = layer.x * tw;
        const ly = layer.y * th;
        const lw = layer.w * tw;
        const lh = layer.h * th;
        targetCtx.beginPath();
        targetCtx.rect(lx, ly, lw, lh);
        targetCtx.clip();
        targetCtx.translate(lx, ly);
        renderInputToContext(targetCtx, lw, lh, child, allInputs, registry, timeMs, nextVisited, 'contain');
        targetCtx.restore();
      }
    };

    if (!isNative16by9) {
      const native = computeNativeLandscapeSize(w, h, nativeAspect);
      const scratch = getAspectScratch(native.width, native.height);
      if (scratch) {
        drawLayers(scratch.ctx, native.width, native.height);
        drawMediaSource(ctx, scratch.canvas, native.width, native.height, w, h, input, fitMode);
        return;
      }
    }
    drawLayers(ctx, w, h);
  }
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function drawPhotoTransitionPair(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  prevImg: HTMLImageElement,
  curImg: HTMLImageElement,
  input: BroadcastInput,
  fx: PhotoTransitionEffect,
  rawT: number,
  fitMode: 'contain' | 'cover'
) {
  const t = easeOutCubic(rawT);
  const drawPrev = () =>
    drawMediaSource(ctx, prevImg, prevImg.naturalWidth, prevImg.naturalHeight, w, h, input, fitMode);
  const drawCur = () =>
    drawMediaSource(ctx, curImg, curImg.naturalWidth, curImg.naturalHeight, w, h, input, fitMode);

  if (fx === 'fade') {
    drawPrev();
    ctx.save();
    ctx.globalAlpha = t;
    drawCur();
    ctx.restore();
    return;
  }

  if (fx === 'slide-left' || fx === 'slide-right' || fx === 'slide-up' || fx === 'slide-down') {
    const dx = fx === 'slide-left' ? -w : fx === 'slide-right' ? w : 0;
    const dy = fx === 'slide-up' ? -h : fx === 'slide-down' ? h : 0;
    ctx.save();
    ctx.translate(dx * t, dy * t);
    drawPrev();
    ctx.restore();
    ctx.save();
    ctx.translate(dx * (t - 1), dy * (t - 1));
    drawCur();
    ctx.restore();
    return;
  }

  if (fx === 'wipe-left' || fx === 'wipe-right') {
    drawPrev();
    ctx.save();
    ctx.beginPath();
    if (fx === 'wipe-left') ctx.rect(w * (1 - t), 0, w * t, h);
    else ctx.rect(0, 0, w * t, h);
    ctx.clip();
    drawCur();
    ctx.restore();
    return;
  }

  if (fx === 'zoom-in' || fx === 'zoom-out') {
    drawPrev();
    const s = fx === 'zoom-in' ? 0.72 + t * 0.28 : 1.32 - t * 0.32;
    ctx.save();
    ctx.globalAlpha = t;
    ctx.translate(w / 2, h / 2);
    ctx.scale(s, s);
    ctx.translate(-w / 2, -h / 2);
    drawCur();
    ctx.restore();
    return;
  }

  if (fx === 'flip') {
    ctx.fillStyle = '#05080F';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    if (t < 0.5) {
      const sx = Math.max(0.02, 1 - t * 2);
      ctx.translate(w / 2, 0);
      ctx.scale(sx, 1);
      ctx.translate(-w / 2, 0);
      drawPrev();
    } else {
      const sx = Math.max(0.02, (t - 0.5) * 2);
      ctx.translate(w / 2, 0);
      ctx.scale(sx, 1);
      ctx.translate(-w / 2, 0);
      drawCur();
    }
    ctx.restore();
    return;
  }

  drawCur();
}

const pptxImageCache = new Map<string, HTMLImageElement>();

let aspectScratchCanvas: HTMLCanvasElement | null = null;
let aspectScratchCtx: CanvasRenderingContext2D | null = null;

function getAspectScratch(
  srcW: number,
  srcH: number
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  const tw = Math.max(64, Math.min(1920, Math.round(srcW)));
  const th = Math.max(64, Math.min(1080, Math.round(srcH)));
  if (!aspectScratchCanvas) {
    aspectScratchCanvas = document.createElement('canvas');
    aspectScratchCtx = aspectScratchCanvas.getContext('2d');
  }
  if (!aspectScratchCtx) return null;
  if (aspectScratchCanvas.width !== tw || aspectScratchCanvas.height !== th) {
    aspectScratchCanvas.width = tw;
    aspectScratchCanvas.height = th;
  }
  aspectScratchCtx.setTransform(1, 0, 0, 1, 0, 0);
  aspectScratchCtx.clearRect(0, 0, tw, th);
  return { canvas: aspectScratchCanvas, ctx: aspectScratchCtx };
}

function computeNativeLandscapeSize(
  targetW: number,
  targetH: number,
  nativeAspect: number
): { width: number; height: number } {
  const safeAspect =
    Number.isFinite(nativeAspect) && nativeAspect > 0.2 && nativeAspect < 5
      ? nativeAspect
      : 16 / 9;
  const maxDim = Math.max(320, Math.min(1920, Math.round(Math.max(targetW, targetH))));
  if (safeAspect >= 1) {
    const width = maxDim;
    const height = Math.max(180, Math.round(width / safeAspect));
    return { width, height };
  }
  const height = maxDim;
  const width = Math.max(180, Math.round(height * safeAspect));
  return { width, height };
}

function getOrLoadPptxImage(dataUrl: string): HTMLImageElement | null {
  let img = pptxImageCache.get(dataUrl);
  if (!img && typeof Image !== 'undefined') {
    img = new Image();
    img.src = dataUrl;
    if (pptxImageCache.size > 240) {
      const firstKey = pptxImageCache.keys().next().value;
      if (firstKey) pptxImageCache.delete(firstKey);
    }
    pptxImageCache.set(dataUrl, img);
  }
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

function renderPptxElement(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  el: PptxShapeElement,
  animState: PptxElementAnimation | undefined,
  elapsedInSlideMs: number,
  activeStep: number
) {
  let alpha = el.opacity ?? 1;
  let offsetX = 0;
  let offsetY = 0;
  let scale = 1;
  let rotRad = 0;
  let wipeFrac = 1;

  if (animState) {
    if (animState.step > activeStep) {
      if (animState.effectClass === 'entr') return;
    } else {
      const startMs = animState.delayMs;
      const dur = Math.max(120, animState.durationMs);
      const localT =
        animState.step < activeStep
          ? 1
          : Math.max(0, Math.min(1, (elapsedInSlideMs - startMs) / dur));
      const p = easeOutCubic(localT);

      if (animState.effectClass === 'entr') {
        if (localT <= 0 && animState.kind !== 'appear') return;
        switch (animState.kind) {
          case 'appear':
            alpha *= localT > 0 ? 1 : 0;
            break;
          case 'fade':
            alpha *= p;
            break;
          case 'fly-left':
            alpha *= Math.min(1, p * 1.4);
            offsetX = -w * 0.25 * (1 - p);
            break;
          case 'fly-right':
            alpha *= Math.min(1, p * 1.4);
            offsetX = w * 0.25 * (1 - p);
            break;
          case 'fly-up':
            alpha *= Math.min(1, p * 1.4);
            offsetY = h * 0.22 * (1 - p);
            break;
          case 'fly-down':
            alpha *= Math.min(1, p * 1.4);
            offsetY = -h * 0.22 * (1 - p);
            break;
          case 'zoom':
            alpha *= p;
            scale = 0.45 + 0.55 * p;
            break;
          case 'wipe':
            wipeFrac = p;
            break;
          case 'bounce': {
            const overshoot = 1 + Math.sin(p * Math.PI) * 0.12 * (1 - p);
            alpha *= Math.min(1, p * 1.8);
            scale = 0.72 + 0.28 * p * overshoot;
            break;
          }
          case 'spin':
            alpha *= p;
            rotRad = (1 - p) * Math.PI * 0.5;
            scale = 0.6 + 0.4 * p;
            break;
          case 'pulse':
            scale = 1 + Math.sin(p * Math.PI) * 0.08;
            break;
        }
      } else if (animState.effectClass === 'emph') {
        if (animState.kind === 'spin') rotRad = p * Math.PI * 2;
        else scale = 1 + Math.sin(p * Math.PI) * 0.1;
      } else if (animState.effectClass === 'exit') {
        alpha *= 1 - p;
      }
    }
  }

  if (alpha <= 0.01) return;

  const ex = el.x * w;
  const ey = el.y * h;
  const ew = el.w * w;
  const eh = el.h * h;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(ex + ew / 2 + offsetX, ey + eh / 2 + offsetY);
  if (rotRad !== 0) ctx.rotate(rotRad);
  if (scale !== 1) ctx.scale(scale, scale);
  ctx.translate(-ew / 2, -eh / 2);

  if (wipeFrac < 1) {
    ctx.beginPath();
    ctx.rect(0, 0, ew * wipeFrac, eh);
    ctx.clip();
  }

  if (el.kind === 'image' && el.imageDataUrl) {
    const img = getOrLoadPptxImage(el.imageDataUrl);
    if (img) ctx.drawImage(img, 0, 0, ew, eh);
    ctx.restore();
    return;
  }

  if (el.fillColor) {
    ctx.fillStyle = el.fillColor;
    if (el.kind === 'ellipse') {
      ctx.beginPath();
      ctx.ellipse(ew / 2, eh / 2, ew / 2, eh / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (el.kind === 'roundRect') {
      const r = Math.min(ew, eh) * 0.14;
      ctx.beginPath();
      ctx.roundRect(0, 0, ew, eh, r);
      ctx.fill();
    } else {
      ctx.fillRect(0, 0, ew, eh);
    }
  }

  if (el.paragraphs && el.paragraphs.length > 0) {
    const align = el.align || 'left';
    ctx.textAlign = align;
    ctx.textBaseline = 'top';
    let curY = eh * 0.06;
    const padX = ew * 0.04;
    const maxLineW = Math.max(24, ew - padX * 2);

    for (const runs of el.paragraphs) {
      const fullText = runs.map((r) => r.text).join('');
      const primary = runs[0];
      const fontPx = Math.max(10, Math.round((primary?.fontSizePx ?? 0.042) * h));
      ctx.font = `${primary?.italic ? 'italic ' : ''}${primary?.bold ? '700' : '500'} ${fontPx}px "Inter", sans-serif`;
      ctx.fillStyle = primary?.color || '#F8FAFC';

      const words = fullText.split(/\s+/).filter(Boolean);
      let line = '';
      const lines: string[] = [];
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxLineW) {
          line = candidate;
        } else {
          if (line) lines.push(line);
          line = word;
        }
      }
      if (line) lines.push(line);

      const lineH = fontPx * 1.24;
      const tx = align === 'center' ? ew / 2 : align === 'right' ? ew - padX : padX;
      for (const ln of lines) {
        if (curY + lineH > eh * 1.1) break;
        ctx.fillText(ln, tx, curY);
        curY += lineH;
      }
      curY += lineH * 0.18;
    }
  }

  ctx.restore();
}

function renderSinglePptxSlide(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  slide: PptxSlide,
  elapsedInSlideMs: number,
  activeStep: number
) {
  ctx.fillStyle = slide.bgColor || '#0F172A';
  ctx.fillRect(0, 0, w, h);
  if (slide.bgImageDataUrl) {
    const bgImg = getOrLoadPptxImage(slide.bgImageDataUrl);
    if (bgImg) ctx.drawImage(bgImg, 0, 0, w, h);
  }
  const animByTarget = new Map<string, PptxElementAnimation>();
  for (const a of slide.animations) {
    if (!animByTarget.has(a.targetId) || a.step <= activeStep) {
      animByTarget.set(a.targetId, a);
    }
  }
  for (const el of slide.elements) {
    renderPptxElement(ctx, w, h, el, animByTarget.get(el.id), elapsedInSlideMs, activeStep);
  }
}

function drawPptxDeck(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  input: BroadcastInput,
  _registry: MediaSourceRegistry,
  timeMs: number
) {
  const deck: PptxDeck = input.pptxDeck!;
  const total = deck.slides.length;
  const interval = Math.max(1000, input.slideIntervalMs || 5000);
  let idx = 0;
  let prevIdx = 0;
  let elapsedMs = interval;
  let activeStep = input.pptxAnimStep ?? 99;

  if (input.isPlaying) {
    const step = Math.floor(timeMs / interval);
    idx = step % total;
    prevIdx = (idx - 1 + total) % total;
    elapsedMs = timeMs % interval;
    const maxS = deck.slides[idx].maxStep;
    activeStep = maxS > 0 ? Math.min(maxS, Math.floor((elapsedMs / (interval * 0.72)) * (maxS + 1))) : 0;
  } else {
    idx = ((input.slideIndex || 0) % total + total) % total;
    prevIdx =
      input.prevSlideIndex !== undefined
        ? ((input.prevSlideIndex % total) + total) % total
        : (idx - 1 + total) % total;
    elapsedMs =
      input.slideTransitionTriggerMs !== undefined
        ? Math.max(0, timeMs - input.slideTransitionTriggerMs)
        : Math.max(1200, interval);
    activeStep = input.pptxAnimStep ?? deck.slides[idx].maxStep;
  }

  const curSlide = deck.slides[idx];
  const prevSlide = prevIdx !== idx ? deck.slides[prevIdx] : null;
  const trans: PptxSlideTransition = curSlide.transition || { kind: 'none', durationMs: 0 };
  const tRaw =
    trans.kind === 'none' || trans.durationMs <= 0
      ? 1
      : Math.max(0, Math.min(1, elapsedMs / trans.durationMs));
  const t = easeOutCubic(tRaw);

  if (tRaw < 1 && prevSlide) {
    const dir = trans.dir || 'l';
    if (trans.kind === 'push' || trans.kind === 'cover' || trans.kind === 'pull') {
      const dx = dir === 'l' ? -w : dir === 'r' ? w : 0;
      const dy = dir === 'u' ? -h : dir === 'd' ? h : 0;
      ctx.save();
      if (trans.kind === 'push' || trans.kind === 'pull') {
        ctx.translate(dx * t, dy * t);
      }
      renderSinglePptxSlide(ctx, w, h, prevSlide, 9999, prevSlide.maxStep);
      ctx.restore();
      ctx.save();
      ctx.translate(dx * (t - 1), dy * (t - 1));
      renderSinglePptxSlide(ctx, w, h, curSlide, elapsedMs, activeStep);
      ctx.restore();
      return;
    }
    if (trans.kind === 'wipe' || trans.kind === 'split' || trans.kind === 'blinds' || trans.kind === 'random-bar') {
      renderSinglePptxSlide(ctx, w, h, prevSlide, 9999, prevSlide.maxStep);
      ctx.save();
      ctx.beginPath();
      if (trans.kind === 'split') {
        ctx.rect(w * 0.5 * (1 - t), 0, w * t, h);
      } else if (trans.kind === 'blinds' || trans.kind === 'random-bar') {
        const bands = 8;
        const bh = h / bands;
        for (let i = 0; i < bands; i++) ctx.rect(0, i * bh, w, bh * t);
      } else {
        ctx.rect(0, 0, w * t, h);
      }
      ctx.clip();
      renderSinglePptxSlide(ctx, w, h, curSlide, elapsedMs, activeStep);
      ctx.restore();
      return;
    }
    if (trans.kind === 'circle') {
      renderSinglePptxSlide(ctx, w, h, prevSlide, 9999, prevSlide.maxStep);
      ctx.save();
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, Math.hypot(w, h) * 0.55 * t, 0, Math.PI * 2);
      ctx.clip();
      renderSinglePptxSlide(ctx, w, h, curSlide, elapsedMs, activeStep);
      ctx.restore();
      return;
    }
    if (trans.kind === 'zoom') {
      renderSinglePptxSlide(ctx, w, h, prevSlide, 9999, prevSlide.maxStep);
      ctx.save();
      ctx.globalAlpha = t;
      const s = 0.65 + 0.35 * t;
      ctx.translate(w / 2, h / 2);
      ctx.scale(s, s);
      ctx.translate(-w / 2, -h / 2);
      renderSinglePptxSlide(ctx, w, h, curSlide, elapsedMs, activeStep);
      ctx.restore();
      return;
    }
    // fade / dissolve default
    renderSinglePptxSlide(ctx, w, h, prevSlide, 9999, prevSlide.maxStep);
    ctx.save();
    ctx.globalAlpha = t;
    renderSinglePptxSlide(ctx, w, h, curSlide, elapsedMs, activeStep);
    ctx.restore();
    return;
  }

  renderSinglePptxSlide(ctx, w, h, curSlide, elapsedMs, activeStep);
}

function drawMediaSource(
  ctx: CanvasRenderingContext2D,
  media: CanvasImageSource,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  input: BroadcastInput,
  fitMode: 'contain' | 'cover' = 'contain'
) {
  const { cropLeft, cropRight, cropTop, cropBottom, zoom, panX, panY, flipH } = input.ptz;
  const sx = (cropLeft / 100) * srcW;
  const sy = (cropTop / 100) * srcH;
  const sw = Math.max(10, srcW * (1 - (cropLeft + cropRight) / 100));
  const sh = Math.max(10, srcH * (1 - (cropTop + cropBottom) / 100));

  const baseScale =
    fitMode === 'cover'
      ? Math.max(dstW / sw, dstH / sh)
      : Math.min(dstW / sw, dstH / sh);
  const scale = baseScale * zoom;
  const drawW = sw * scale;
  const drawH = sh * scale;
  const offsetX = (dstW - drawW) / 2 + (panX / 100) * dstW * 0.5;
  const offsetY = (dstH - drawH) / 2 + (panY / 100) * dstH * 0.5;

  ctx.save();
  if (flipH) {
    ctx.translate(dstW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(media, sx, sy, sw, sh, offsetX, offsetY, drawW, drawH);
  ctx.restore();
}

function drawBroadcastVideoSubtitle(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  rawText: string,
  style?: SubtitleStyleConfig
) {
  if (!rawText || w < 140 || h < 80) return;

  const sizeScale = Math.max(0.65, Math.min(1.6, style?.sizeScale ?? 1.0));
  const bottomOffsetPct = Math.max(2, Math.min(25, style?.bottomOffsetPct ?? 5.5));
  const shadowStrength = Math.max(0.2, Math.min(2.0, style?.shadowStrength ?? 1.0));
  const textColor = style?.textColor || '#FFFFFF';

  const fontSize = Math.max(11, Math.round(h * 0.044 * sizeScale));
  const lineHeight = Math.round(fontSize * 1.28);
  const maxTextWidth = w * 0.84;

  ctx.save();
  ctx.font = `700 ${fontSize}px "Inter", "Noto Sans", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  try {
    (ctx as CanvasRenderingContext2D & { direction?: string }).direction = 'inherit';
  } catch {
    // ignore unsupported direction property
  }

  // Wrap lines cleanly for both spaced languages and spaceless CJK scripts
  const wrappedLines: string[] = [];
  const pushWordOrChars = (token: string, currentRef: { text: string }) => {
    if (ctx.measureText(token).width <= maxTextWidth) {
      if (!currentRef.text) {
        currentRef.text = token;
      } else {
        const candidate = `${currentRef.text} ${token}`;
        if (ctx.measureText(candidate).width <= maxTextWidth) {
          currentRef.text = candidate;
        } else {
          wrappedLines.push(currentRef.text);
          currentRef.text = token;
        }
      }
      return;
    }
    // Token itself exceeds line width (e.g. CJK sentence or long string) — wrap by grapheme/char
    if (currentRef.text) {
      wrappedLines.push(currentRef.text);
      currentRef.text = '';
    }
    let chunk = '';
    for (const ch of Array.from(token)) {
      const nextChunk = chunk + ch;
      if (chunk && ctx.measureText(nextChunk).width > maxTextWidth) {
        wrappedLines.push(chunk);
        chunk = ch;
      } else {
        chunk = nextChunk;
      }
    }
    currentRef.text = chunk;
  };

  for (const rawLine of rawText.split('\n')) {
    const words = rawLine.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    const currentRef = { text: '' };
    for (let i = 0; i < words.length; i++) {
      pushWordOrChars(words[i], currentRef);
    }
    if (currentRef.text) {
      wrappedLines.push(currentRef.text);
    }
  }

  const lines = wrappedLines.slice(-3); // Cap to 3 readable broadcast caption lines
  if (lines.length === 0) {
    ctx.restore();
    return;
  }

  const totalTextHeight = lines.length * lineHeight;
  const bottomMargin = Math.max(10, Math.round(h * (bottomOffsetPct / 100)));
  const startY = h - bottomMargin - totalTextHeight;

  // Clean shadow-only broadcast subtitles (no background box) using standard Canvas 2D
  // APIs so rendering looks identical across web and Electron Windows, macOS, and Linux builds.
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  for (let i = 0; i < lines.length; i++) {
    const ty = startY + lineHeight * (i + 0.5);

    // Pass 1: Soft wide drop shadow + crisp dark edge for legibility on any bright or dark scene
    ctx.shadowColor = `rgba(0, 0, 0, ${Math.min(1, 0.96 * shadowStrength)})`;
    ctx.shadowBlur = Math.max(4, Math.round(fontSize * 0.34 * shadowStrength));
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(1, Math.round(fontSize * 0.09 * shadowStrength));
    ctx.lineWidth = Math.max(2, Math.round(fontSize * 0.11 * shadowStrength));
    ctx.strokeStyle = `rgba(0, 0, 0, ${Math.min(0.95, 0.88 * shadowStrength)})`;
    ctx.strokeText(lines[i], w / 2, ty);

    // Pass 2: Sharp foreground text with tight anchor drop shadow
    ctx.shadowColor = `rgba(0, 0, 0, ${Math.min(1, 0.92 * shadowStrength)})`;
    ctx.shadowBlur = Math.max(2, Math.round(fontSize * 0.14 * shadowStrength));
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(1, Math.round(fontSize * 0.05 * shadowStrength));
    ctx.fillStyle = textColor;
    ctx.fillText(lines[i], w / 2, ty);
  }

  ctx.restore();
}

export function renderInputToContext(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  input: BroadcastInput,
  allInputs: BroadcastInput[],
  registry: MediaSourceRegistry,
  timeMs: number,
  visitedIds: Set<string> = new Set(),
  fitMode: 'contain' | 'cover' = 'contain'
) {
  const cc = input.colorCorrection;
  const hasFilter = cc.brightness !== 0 || cc.contrast !== 0 || cc.saturation !== 0 || cc.hue !== 0;
  const filterStr = hasFilter
    ? `brightness(${100 + cc.brightness}%) contrast(${100 + cc.contrast}%) saturate(${100 + cc.saturation}%) hue-rotate(${cc.hue}deg)`
    : 'none';

  // If Chroma Key is enabled, process through GPU WebGL shader (preferred) or CPU offscreen keyer buffer
  if (input.chromaKey.enabled && keyScratchCanvas && keyScratchCtx) {
    const useGpu = registry.useGpuChromaKey !== false;
    const kw = useGpu ? Math.min(1280, Math.max(240, Math.round(w))) : Math.min(480, Math.max(160, Math.round(w)));
    const kh = Math.max(90, Math.round((kw * h) / Math.max(1, w)));
    if (keyScratchCanvas.width !== kw || keyScratchCanvas.height !== kh) {
      keyScratchCanvas.width = kw;
      keyScratchCanvas.height = kh;
    }

    keyScratchCtx.clearRect(0, 0, kw, kh);
    keyScratchCtx.save();
    keyScratchCtx.filter = filterStr;
    drawBaseInputSource(keyScratchCtx, kw, kh, input, allInputs, registry, timeMs, visitedIds, fitMode);
    keyScratchCtx.restore();

    if (useGpu) {
      const gpuOut = webglChromaKeyer.process(keyScratchCanvas, kw, kh, input.chromaKey);
      if (gpuOut) {
        ctx.drawImage(gpuOut, 0, 0, w, h);
        return;
      }
    }

    const imgData = keyScratchCtx.getImageData(0, 0, kw, kh);
    const data = imgData.data;
    const [kr, kg, kb] = hexToRgb(input.chromaKey.color);
    const threshold = (input.chromaKey.similarity / 100) * 210 + 15;
    const smooth = Math.max(4, (input.chromaKey.smoothness / 100) * 90);
    const spillAmt = input.chromaKey.spill / 100;
    const greenDominant = kg >= kr && kg >= kb;
    const blueDominant = kb > kr && kb > kg;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const dr = r - kr;
      const dg = g - kg;
      const db = b - kb;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);

      if (dist < threshold) {
        data[i + 3] = 0;
      } else if (dist < threshold + smooth) {
        const alpha = (dist - threshold) / smooth;
        data[i + 3] = Math.round(data[i + 3] * alpha);
        if (spillAmt > 0) {
          if (greenDominant) {
            const avgRB = (r + b) * 0.5;
            if (g > avgRB) data[i + 1] = Math.round(g - (g - avgRB) * spillAmt * 0.9);
          } else if (blueDominant) {
            const avgRG = (r + g) * 0.5;
            if (b > avgRG) data[i + 2] = Math.round(b - (b - avgRG) * spillAmt * 0.9);
          } else {
            const avgGB = (g + b) * 0.5;
            if (r > avgGB) data[i] = Math.round(r - (r - avgGB) * spillAmt * 0.75);
          }
        }
      } else if (spillAmt > 0) {
        if (greenDominant) {
          const avgRB = (r + b) * 0.5;
          if (g > avgRB + 8) {
            data[i + 1] = Math.round(g - (g - avgRB) * spillAmt * 0.6);
          }
        } else if (blueDominant) {
          const avgRG = (r + g) * 0.5;
          if (b > avgRG + 8) {
            data[i + 2] = Math.round(b - (b - avgRG) * spillAmt * 0.6);
          }
        } else {
          const avgGB = (g + b) * 0.5;
          if (r > avgGB + 10) {
            data[i] = Math.round(r - (r - avgGB) * spillAmt * 0.45);
          }
        }
      }
    }
    keyScratchCtx.putImageData(imgData, 0, 0);
    ctx.drawImage(keyScratchCanvas, 0, 0, w, h);
    return;
  }

  ctx.save();
  ctx.filter = filterStr;
  drawBaseInputSource(ctx, w, h, input, allInputs, registry, timeMs, visitedIds, fitMode);
  ctx.restore();
}

export function sampleRawInputPixelHex(
  input: BroadcastInput,
  allInputs: BroadcastInput[],
  registry: MediaSourceRegistry,
  normX: number,
  normY: number
): string | null {
  if (!scratchCanvas || !scratchCtx) return null;
  const sw = 480;
  const sh = 270;
  if (scratchCanvas.width !== sw || scratchCanvas.height !== sh) {
    scratchCanvas.width = sw;
    scratchCanvas.height = sh;
  }
  scratchCtx.fillStyle = '#020617';
  scratchCtx.fillRect(0, 0, sw, sh);
  drawBaseInputSource(scratchCtx, sw, sh, input, allInputs, registry, performance.now(), new Set(), 'contain');
  const px = Math.max(0, Math.min(sw - 1, Math.round(normX * (sw - 1))));
  const py = Math.max(0, Math.min(sh - 1, Math.round(normY * (sh - 1))));
  const pixel = scratchCtx.getImageData(px, py, 1, 1).data;
  const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(pixel[0])}${toHex(pixel[1])}${toHex(pixel[2])}`;
}

export function renderTransitionFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  fromInput: BroadcastInput | undefined,
  toInput: BroadcastInput | undefined,
  progress: number,
  transition: TransitionType,
  allInputs: BroadcastInput[],
  registry: MediaSourceRegistry,
  timeMs: number,
  stingerOptions?: { input?: BroadcastInput; cutPoint: number }
) {
  ctx.fillStyle = '#020617';
  ctx.fillRect(0, 0, w, h);

  if (!fromInput && !toInput) return;
  if (!fromInput || progress >= 1) {
    if (toInput) renderInputToContext(ctx, w, h, toInput, allInputs, registry, timeMs);
    return;
  }
  if (!toInput || progress <= 0 || transition === 'cut') {
    renderInputToContext(ctx, w, h, fromInput, allInputs, registry, timeMs);
    return;
  }

  if (transition === 'stinger') {
    const cutPt = Math.max(0.1, Math.min(0.9, stingerOptions?.cutPoint ?? 0.5));
    const activeScene = progress < cutPt ? fromInput : toInput;
    renderInputToContext(ctx, w, h, activeScene, allInputs, registry, timeMs);

    const stingerInp = stingerOptions?.input;
    if (stingerInp) {
      if (stingerInp.slides && stingerInp.slides.length > 0) {
        const frameIdx = Math.min(
          stingerInp.slides.length - 1,
          Math.floor(progress * stingerInp.slides.length)
        );
        const stImg = registry.images.get(`${stingerInp.id}::${frameIdx}`);
        if (stImg && stImg.complete && stImg.naturalWidth > 0) {
          ctx.save();
          ctx.drawImage(stImg, 0, 0, w, h);
          ctx.restore();
          return;
        }
      }
      ctx.save();
      const edgeFade = progress < 0.1 ? progress / 0.1 : progress > 0.9 ? (1 - progress) / 0.1 : 1;
      ctx.globalAlpha = Math.max(0, Math.min(1, edgeFade));
      renderInputToContext(ctx, w, h, stingerInp, allInputs, registry, timeMs);
      ctx.restore();
      return;
    }

    // Built-in Switchboard sapphire broadcast sweep stinger when no custom stinger sequence is assigned
    const bandWidth = w * 1.45;
    const travel = -bandWidth + (w + bandWidth * 1.6) * progress;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(travel, 0);
    ctx.lineTo(travel + bandWidth, 0);
    ctx.lineTo(travel + bandWidth - w * 0.25, h);
    ctx.lineTo(travel - w * 0.25, h);
    ctx.closePath();
    const grad = ctx.createLinearGradient(travel, 0, travel + bandWidth, h);
    grad.addColorStop(0, '#312E81');
    grad.addColorStop(0.45, '#4C1D95');
    grad.addColorStop(0.55, '#8B5CF6');
    grad.addColorStop(1, '#312E81');
    ctx.fillStyle = grad;
    ctx.fill();

    // Specular metallic accent edge
    ctx.strokeStyle = 'rgba(167,139,250, 0.85)';
    ctx.lineWidth = Math.max(4, w * 0.008);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (transition === 'fade' || transition === 'merge') {
    renderInputToContext(ctx, w, h, fromInput, allInputs, registry, timeMs);
    if (scratchCanvas && scratchCtx) {
      const sw = Math.round(w);
      const sh = Math.round(h);
      if (scratchCanvas.width !== sw || scratchCanvas.height !== sh) {
        scratchCanvas.width = sw;
        scratchCanvas.height = sh;
      }
      scratchCtx.clearRect(0, 0, sw, sh);
      renderInputToContext(scratchCtx, sw, sh, toInput, allInputs, registry, timeMs);
      ctx.save();
      ctx.globalAlpha = progress;
      ctx.drawImage(scratchCanvas, 0, 0, w, h);
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalAlpha = progress;
      renderInputToContext(ctx, w, h, toInput, allInputs, registry, timeMs);
      ctx.restore();
    }
    return;
  }

  if (transition === 'wipe-left' || transition === 'wipe-right' || transition === 'wipe-up' || transition === 'wipe-down') {
    renderInputToContext(ctx, w, h, fromInput, allInputs, registry, timeMs);
    ctx.save();
    ctx.beginPath();
    if (transition === 'wipe-left') ctx.rect(0, 0, w * progress, h);
    else if (transition === 'wipe-right') ctx.rect(w * (1 - progress), 0, w * progress, h);
    else if (transition === 'wipe-up') ctx.rect(0, 0, w, h * progress);
    else ctx.rect(0, h * (1 - progress), w, h * progress);
    ctx.clip();
    renderInputToContext(ctx, w, h, toInput, allInputs, registry, timeMs);
    ctx.restore();
    return;
  }

  if (transition === 'slide-left') {
    ctx.save();
    ctx.translate(-w * progress, 0);
    renderInputToContext(ctx, w, h, fromInput, allInputs, registry, timeMs);
    ctx.restore();

    ctx.save();
    ctx.translate(w * (1 - progress), 0);
    renderInputToContext(ctx, w, h, toInput, allInputs, registry, timeMs);
    ctx.restore();
    return;
  }

  if (transition === 'zoom') {
    renderInputToContext(ctx, w, h, fromInput, allInputs, registry, timeMs);
    const scale = 0.25 + 0.75 * progress;
    ctx.save();
    ctx.globalAlpha = Math.min(1, progress * 1.4);
    ctx.translate((w * (1 - scale)) / 2, (h * (1 - scale)) / 2);
    ctx.scale(scale, scale);
    renderInputToContext(ctx, w, h, toInput, allInputs, registry, timeMs);
    ctx.restore();
  }
}

function getPlacementBox(placement: OverlayPlacement, w: number, h: number): { x: number; y: number; w: number; h: number } {
  switch (placement) {
    case 'pip-tr':
      return { x: w * 0.66, y: h * 0.05, w: w * 0.30, h: h * 0.30 };
    case 'pip-tl':
      return { x: w * 0.04, y: h * 0.05, w: w * 0.30, h: h * 0.30 };
    case 'pip-br':
      return { x: w * 0.66, y: h * 0.65, w: w * 0.30, h: h * 0.30 };
    case 'pip-bl':
      return { x: w * 0.04, y: h * 0.65, w: w * 0.30, h: h * 0.30 };
    default:
      return { x: 0, y: 0, w, h };
  }
}

export function renderOverlaysToContext(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  overlays: OverlayChannelState[],
  allInputs: BroadcastInput[],
  registry: MediaSourceRegistry,
  timeMs: number
) {
  for (const ovl of overlays) {
    if (!ovl.active || !ovl.inputId) continue;
    const input = allInputs.find((i) => i.id === ovl.inputId);
    if (!input) continue;

    const box = getPlacementBox(ovl.placement, w, h);
    const isPiP = ovl.placement.startsWith('pip-');

    ctx.save();
    if (ovl.transition === 'slide-up') {
      ctx.translate(0, (1 - ovl.progress) * h * 0.16);
      ctx.globalAlpha = ovl.progress;
    } else if (ovl.transition === 'slide-left') {
      ctx.translate(-(1 - ovl.progress) * w * 0.2, 0);
      ctx.globalAlpha = ovl.progress;
    } else if (ovl.transition === 'fade') {
      ctx.globalAlpha = ovl.progress;
    }

    if (isPiP) {
      ctx.fillStyle = '#161B33';
      ctx.fillRect(box.x - 2, box.y - 2, box.w + 4, box.h + 4);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = Math.max(1.5, w * 0.0025);
      ctx.strokeRect(box.x - 1, box.y - 1, box.w + 2, box.h + 2);
      ctx.beginPath();
      ctx.rect(box.x, box.y, box.w, box.h);
      ctx.clip();
    }

    ctx.translate(box.x, box.y);
    renderInputToContext(
      ctx,
      box.w,
      box.h,
      input,
      allInputs,
      { ...registry, isOverlayPass: true },
      timeMs
    );
    ctx.restore();
  }
}

export function drawBroadcastGuides(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 3;

  // Rule of Thirds subtle grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(w / 3, 0);
  ctx.lineTo(w / 3, h);
  ctx.moveTo((w * 2) / 3, 0);
  ctx.lineTo((w * 2) / 3, h);
  ctx.moveTo(0, h / 3);
  ctx.lineTo(w, h / 3);
  ctx.moveTo(0, (h * 2) / 3);
  ctx.lineTo(w, (h * 2) / 3);
  ctx.stroke();

  // 90% Action Safe
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 5]);
  ctx.strokeRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9);

  // 80% Title Safe
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.95)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8);

  // Safe zone corner labels
  ctx.setLineDash([]);
  ctx.font = '700 11px "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fillText('ACTION SAFE 90%', w * 0.05 + 8, h * 0.05 + 6);
  ctx.fillStyle = 'rgba(125, 211, 252, 0.98)';
  ctx.fillText('TITLE SAFE 80%', w * 0.1 + 8, h * 0.1 + 6);

  // Center crosshair & reticle
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.95)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 18, h / 2);
  ctx.lineTo(w / 2 + 18, h / 2);
  ctx.moveTo(w / 2, h / 2 - 18);
  ctx.lineTo(w / 2, h / 2 + 18);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 7, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

export function drawVerticalSafeGuides(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  platform: 'tiktok' | 'instagram' | 'youtube-shorts'
) {
  ctx.save();
  ctx.strokeStyle = 'rgba(232, 121, 249, 0.85)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  // Top header UI safe margin + bottom comments/caption zone + right interaction icons
  const topY = h * 0.12;
  const bottomY = h * 0.72;
  const rightX = w * 0.82;
  const leftX = w * 0.06;
  ctx.strokeRect(leftX, topY, rightX - leftX, bottomY - topY);

  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(232, 121, 249, 0.95)';
  ctx.font = '700 13px "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const tag =
    platform === 'tiktok'
      ? 'TIKTOK LIVE SAFE'
      : platform === 'instagram'
      ? 'IG LIVE SAFE'
      : 'SHORTS SAFE';
  ctx.fillText(tag, leftX + 8, topY + 8);
  ctx.restore();
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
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

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

interface StyledTextToken {
  text: string;
  woj: boolean;
  italic: boolean;
}

function parseHexRgb(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  if (!hex) return fallback;
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (full.length !== 6) return fallback;
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return fallback;
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function tokenizeSanitizedBibleHtml(html: string | undefined, fallbackText: string): StyledTextToken[] {
  if (!html) return [{ text: fallbackText, woj: false, italic: false }];
  const parts = html.match(/(<[^>]+>|[^<]+)/g) || [fallbackText];
  const tokens: StyledTextToken[] = [];
  let wojDepth = 0;
  let italicDepth = 0;
  const tagStack: Array<'woj' | 'italic' | 'other'> = [];

  for (const part of parts) {
    if (part.startsWith('<')) {
      if (/^<br\b/i.test(part)) {
        tokens.push({ text: ' ', woj: wojDepth > 0, italic: italicDepth > 0 });
      } else if (part.startsWith('</')) {
        const popped = tagStack.pop();
        if (popped === 'woj') wojDepth = Math.max(0, wojDepth - 1);
        else if (popped === 'italic') italicDepth = Math.max(0, italicDepth - 1);
      } else if (/class\s*=\s*["']?woj\b/i.test(part)) {
        tagStack.push('woj');
        wojDepth += 1;
      } else if (/^<(?:i|em)\b/i.test(part)) {
        tagStack.push('italic');
        italicDepth += 1;
      } else {
        tagStack.push('other');
      }
      continue;
    }
    const decoded = decodeBasicEntities(part);
    if (decoded) {
      tokens.push({ text: decoded, woj: wojDepth > 0, italic: italicDepth > 0 });
    }
  }
  return tokens.length > 0 ? tokens : [{ text: fallbackText, woj: false, italic: false }];
}

function wrapStyledBibleTokens(
  ctx: CanvasRenderingContext2D,
  tokens: StyledTextToken[],
  maxW: number
): StyledTextToken[][] {
  const words: StyledTextToken[] = [];
  for (const tok of tokens) {
    const pieces = tok.text.match(/\S+\s*|\s+/g) || [];
    for (const p of pieces) words.push({ text: p, woj: tok.woj, italic: tok.italic });
  }
  const lines: StyledTextToken[][] = [];
  let current: StyledTextToken[] = [];
  let curW = 0;
  for (const word of words) {
    const wWidth = ctx.measureText(word.text).width;
    if (current.length > 0 && curW + wWidth > maxW && word.text.trim().length > 0) {
      lines.push(current);
      current = [];
      curW = 0;
      if (!word.text.trim()) continue;
    }
    current.push(word);
    curW += wWidth;
  }
  if (current.length > 0) lines.push(current);
  return lines;
}

function countTokenChars(tokens: StyledTextToken[]): number {
  let sum = 0;
  for (const tok of tokens) {
    sum += Array.from(tok.text).length;
  }
  return sum;
}

function truncateLineTokens(
  lineTokens: StyledTextToken[],
  maxChars: number
): { tokens: StyledTextToken[]; used: number } {
  if (maxChars <= 0) return { tokens: [], used: 0 };
  const out: StyledTextToken[] = [];
  let remaining = maxChars;
  let used = 0;
  for (const tok of lineTokens) {
    if (remaining <= 0) break;
    const chars = Array.from(tok.text);
    if (chars.length <= remaining) {
      out.push(tok);
      remaining -= chars.length;
      used += chars.length;
    } else {
      out.push({ ...tok, text: chars.slice(0, remaining).join('') });
      used += remaining;
      remaining = 0;
    }
  }
  return { tokens: out, used };
}

function buildBibleTitleConfig(
  base: TitleConfig,
  scriptureText: string,
  refLabel: string
): TitleConfig {
  const cloned: TitleConfig = {
    ...base,
    headline: refLabel,
    subtitle: scriptureText,
    gtAnimationTriggerMs: undefined,
  };
  if (base.gtMode && Array.isArray(base.gtLayers) && base.gtLayers.length > 0) {
    const textIndices = base.gtLayers
      .map((l, idx) => (l.type === 'text' ? idx : -1))
      .filter((idx) => idx >= 0);

    let scriptureIdx = base.gtLayers.findIndex(
      (l) => l.type === 'text' && (l.dataFieldKey === 'scripture' || l.dataFieldKey === 'body')
    );
    let refIdx = base.gtLayers.findIndex(
      (l) => l.type === 'text' && (l.dataFieldKey === 'reference' || l.dataFieldKey === 'ref')
    );
    if (scriptureIdx === -1 && refIdx === -1) {
      const headIdx = base.gtLayers.findIndex((l) => l.type === 'text' && l.dataFieldKey === 'headline');
      const subIdx = base.gtLayers.findIndex((l) => l.type === 'text' && l.dataFieldKey === 'subtitle');
      if (subIdx >= 0 && headIdx >= 0) {
        refIdx = headIdx;
        scriptureIdx = subIdx;
      } else if (textIndices.length >= 2) {
        const sortedBySize = [...textIndices].sort(
          (a, b) => (base.gtLayers![b].fontSize ?? 32) - (base.gtLayers![a].fontSize ?? 32)
        );
        scriptureIdx = sortedBySize[0];
        refIdx = sortedBySize[1];
      } else if (textIndices.length === 1) {
        scriptureIdx = textIndices[0];
      }
    }

    cloned.gtLayers = base.gtLayers.map((layer, idx) => {
      if (idx === scriptureIdx) return { ...layer, text: scriptureText };
      if (idx === refIdx) return { ...layer, text: refLabel };
      return layer;
    });
  }
  return cloned;
}

export function renderBibleOverlayToContext(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  bible: BibleDisplayState,
  opacity = 1,
  timeMs?: number
) {
  if (!bible.scripture || opacity <= 0.01) return;

  const {
    scripture,
    layout,
    fontScale,
    bgOpacity,
    accentColor,
    showVersionBadge,
    showVerseNumber = true,
    verseFontScale = 'md',
    verseFontSizeCustom,
    scriptureFontSizeCustom,
    fontFamily,
    textColor,
    bgColor,
    showCopyright,
    fx,
    fxDurationMs,
    fxTriggerMs,
    customTitleConfig,
  } = bible;

  const nowMs = timeMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const fxMode = fx || 'none';
  const fxDur = Math.max(200, Math.min(4000, fxDurationMs ?? 800));
  const rawP =
    fxMode !== 'none' && fxTriggerMs && fxTriggerMs > 0
      ? Math.max(0, Math.min(1, (nowMs - fxTriggerMs) / fxDur))
      : 1;
  const eased = 1 - Math.pow(1 - rawP, 3);
  const isTypeOnFx = fxMode === 'type-on' || fxMode === 'zoom-type-on';
  const isTypeFx =
    fxMode === 'typewriter' ||
    fxMode === 'zoom-typewriter' ||
    isTypeOnFx;
  const isZoomFx =
    fxMode === 'zoom-in' ||
    fxMode === 'zoom-typewriter' ||
    fxMode === 'zoom-type-on';

  let fxAlpha = opacity;
  let fxDx = 0;
  let fxDy = 0;
  let fxScale = 1;
  let fxBlur = 0;

  if (rawP < 1) {
    if (fxMode === 'fade') fxAlpha *= eased;
    else if (fxMode === 'slide-up') {
      fxAlpha *= eased;
      fxDy = (1 - eased) * h * 0.08;
    } else if (fxMode === 'slide-left') {
      fxAlpha *= eased;
      fxDx = (1 - eased) * w * 0.09;
    } else if (fxMode === 'zoom-in') {
      fxAlpha *= eased;
      fxScale = 0.85 + 0.15 * eased;
    } else if (fxMode === 'zoom-typewriter' || fxMode === 'zoom-type-on') {
      fxAlpha *= Math.min(1, rawP * 2.4);
      fxScale = 0.84 + 0.16 * eased;
    } else if (fxMode === 'blur-reveal') {
      fxAlpha *= eased;
      fxBlur = (1 - eased) * 10;
    }
  }

  const slideTag =
    scripture.totalSlides && scripture.totalSlides > 1
      ? ` (${(scripture.slideIndex ?? 0) + 1}/${scripture.totalSlides})`
      : '';
  const refLabel = `${scripture.reference.toUpperCase()}${slideTag}`;
  const verCode = scripture.version.toUpperCase();

  // Compute display text/html respecting showVerseNumber toggle
  const displayScriptureText = (() => {
    if (scripture.rawVerses && scripture.rawVerses.length > 0) {
      return scripture.rawVerses
        .map((v) => (showVerseNumber ? `${v.verse} ${v.text}` : v.text))
        .join(' ');
    }
    const raw = scripture.text;
    if (showVerseNumber) {
      if (
        scripture.startVerse === scripture.endVerse &&
        !/^\d+\s+/.test(raw.trimStart())
      ) {
        return `${scripture.startVerse} ${raw}`;
      }
      return raw;
    }
    // Hide leading verse number if single verse prefix matches startVerse
    if (scripture.startVerse === scripture.endVerse) {
      const leadRe = new RegExp(`^${scripture.startVerse}\\s+`);
      return raw.replace(leadRe, '');
    }
    return raw;
  })();

  const displayScriptureHtml = (() => {
    if (scripture.rawVerses && scripture.rawVerses.length > 0) {
      if (!scripture.rawVerses.some((v) => Boolean(v.html))) return undefined;
      return scripture.rawVerses
        .map((v) => {
          const content = v.html || v.text;
          return showVerseNumber ? `${v.verse} ${content}` : content;
        })
        .join(' ');
    }
    if (!scripture.html) return undefined;
    if (showVerseNumber) {
      if (
        scripture.startVerse === scripture.endVerse &&
        !/^(?:<[^>]+>)*\d+\s+/.test(scripture.html.trimStart())
      ) {
        return `${scripture.startVerse} ${scripture.html}`;
      }
      return scripture.html;
    }
    if (scripture.startVerse === scripture.endVerse) {
      const leadRe = new RegExp(`^((?:<[^>]+>)*)${scripture.startVerse}\\s+`);
      return scripture.html.replace(leadRe, '$1');
    }
    return scripture.html;
  })();

  // If a Title Studio layout is attached, render via drawTitleGraphic with FX transform
  if (customTitleConfig) {
    const textChars = Array.from(displayScriptureText);
    const typedCount =
      isTypeFx && rawP < 1 ? Math.max(0, Math.floor(textChars.length * rawP)) : textChars.length;
    const cursorChar =
      isTypeOnFx && rawP < 1 && Math.floor(nowMs / 240) % 2 === 0 ? '|' : '';
    const visibleText =
      isTypeFx && rawP < 1 ? textChars.slice(0, typedCount).join('') + cursorChar : displayScriptureText;
    const mappedCfg = buildBibleTitleConfig(
      customTitleConfig,
      visibleText,
      showVersionBadge ? `${refLabel} · ${verCode}` : refLabel
    );
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, fxAlpha));
    if (fxBlur > 0.2) ctx.filter = `blur(${fxBlur.toFixed(1)}px)`;
    if (fxDx !== 0 || fxDy !== 0) ctx.translate(fxDx, fxDy);
    if (isZoomFx && fxScale !== 1) {
      ctx.translate(w / 2, h / 2);
      ctx.scale(fxScale, fxScale);
      ctx.translate(-w / 2, -h / 2);
    }
    drawTitleGraphic(ctx, w, h, mappedCfg, nowMs);
    ctx.filter = 'none';
    ctx.restore();
    return;
  }

  const accent = accentColor || '#8B5CF6';
  const bodyColor = textColor || '#F8FAFC';
  const [bgR, bgG, bgB] = parseHexRgb(bgColor, [9, 12, 19]);
  const alpha = Math.max(0, Math.min(1, bgOpacity));
  const isVertical = h > w;
  // UTF-8 fallback stack ensures Twi characters (ɔ, ɛ, Ɔ, Ɛ) render crisply on canvas
  const fontStack = fontFamily
    ? `"${fontFamily}", "Noto Sans", "Inter", "Segoe UI", "DejaVu Sans", sans-serif`
    : '"Inter", "Noto Sans", "Segoe UI", "DejaVu Sans", sans-serif';
  const fullRichTokens = tokenizeSanitizedBibleHtml(displayScriptureHtml, displayScriptureText);
  const copyrightText = showCopyright && scripture.copyright ? scripture.copyright.trim() : '';
  // Pre-compute character budget for smooth character-by-character typing (never wraps mid-animation)
  const typingActive = isTypeFx && rawP < 1;
  const showTypingCursor = isTypeOnFx && rawP < 1 && Math.floor(nowMs / 220) % 2 === 0;

  const scaleFactor =
    fontScale === 'sm' ? 0.84 : fontScale === 'lg' ? 1.16 : fontScale === 'xl' ? 1.32 : 1.0;
  const verseScaleFactor =
    verseFontScale === 'sm'
      ? 0.82
      : verseFontScale === 'lg'
      ? 1.2
      : verseFontScale === 'xl'
      ? 1.4
      : 1.0;
  const hScale = h / 1080;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, fxAlpha));
  if (fxBlur > 0.2) ctx.filter = `blur(${fxBlur.toFixed(1)}px)`;
  if (fxDx !== 0 || fxDy !== 0) ctx.translate(fxDx, fxDy);
  if (isZoomFx && fxScale !== 1) {
    ctx.translate(w / 2, h / 2);
    ctx.scale(fxScale, fxScale);
    ctx.translate(-w / 2, -h / 2);
  }

  if (layout === 'full-screen') {
    // Full-screen broadcast scripture slide
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, `rgba(${bgR}, ${bgG}, ${bgB}, ${Math.max(0.25, alpha)})`);
    grad.addColorStop(0.5, `rgba(${Math.min(255, bgR + 4)}, ${Math.min(255, bgG + 6)}, ${Math.min(255, bgB + 12)}, ${Math.max(0.25, alpha)})`);
    grad.addColorStop(1, `rgba(${bgR}, ${bgG}, ${bgB}, ${Math.max(0.25, alpha)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle radial spotlight behind text
    const spot = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.04, w * 0.5, h * 0.45, w * 0.55);
    spot.addColorStop(0, 'rgba(139,92,246, 0.14)');
    spot.addColorStop(1, 'rgba(139,92,246, 0)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, w, h);

    const padX = w * 0.1;
    const maxTextW = w - padX * 2;
    const maxBodyH = scriptureFontSizeCustom ? h * 0.72 : h * 0.58;
    let bodyFontPx = scriptureFontSizeCustom
      ? Math.max(14, Math.round(scriptureFontSizeCustom * hScale))
      : Math.round((isVertical ? w * 0.056 : h * 0.058) * scaleFactor);
    let styledLines: StyledTextToken[][] = [];

    while (bodyFontPx >= 14) {
      ctx.font = `700 ${bodyFontPx}px ${fontStack}`;
      styledLines = wrapStyledBibleTokens(ctx, fullRichTokens, maxTextW);
      if (styledLines.length * bodyFontPx * 1.38 <= maxBodyH) break;
      bodyFontPx -= 2;
    }

    const totalWrappedChars = styledLines.reduce((sum, ln) => sum + countTokenChars(ln), 0);
    let charsRemaining = typingActive
      ? Math.max(0, Math.floor(totalWrappedChars * rawP))
      : totalWrappedChars;

    const lineH = bodyFontPx * 1.38;
    const bodyBlockH = styledLines.length * lineH;
    const refFontPx = verseFontSizeCustom
      ? Math.max(10, Math.round(verseFontSizeCustom * hScale))
      : Math.max(13, Math.round(bodyFontPx * 0.56 * verseScaleFactor));
    const totalH = bodyBlockH + refFontPx * 2.4;
    const startY = (h - totalH) / 2;

    // Accent bar above scripture (toggleable in Bible Studio)
    if (bible.showFullscreenAccentLine !== false) {
      const ruleW = Math.min(w * 0.14, 120);
      ctx.fillStyle = accent;
      drawRoundedRectPath(ctx, (w - ruleW) / 2, startY - refFontPx * 0.9, ruleW, Math.max(3, h * 0.006), 3);
      ctx.fill();
    }

    // Scripture lines (supporting red .woj words of Jesus & smooth non-jumping typing)
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 12;
    let cursorDrawn = false;
    styledLines.forEach((lineTokens, idx) => {
      const fullLineWidth = lineTokens.reduce((sum, tok) => {
        ctx.font = `${tok.italic ? 'italic ' : ''}700 ${bodyFontPx}px ${fontStack}`;
        return sum + ctx.measureText(tok.text).width;
      }, 0);
      let cursorX = (w - fullLineWidth) / 2;
      const y = startY + idx * lineH;
      const { tokens: visibleLineTokens, used } = typingActive
        ? truncateLineTokens(lineTokens, charsRemaining)
        : { tokens: lineTokens, used: countTokenChars(lineTokens) };
      charsRemaining -= used;
      for (const tok of visibleLineTokens) {
        ctx.font = `${tok.italic ? 'italic ' : ''}700 ${bodyFontPx}px ${fontStack}`;
        ctx.fillStyle = tok.woj ? '#F87171' : bodyColor;
        ctx.fillText(tok.text, cursorX, y);
        cursorX += ctx.measureText(tok.text).width;
      }
      if (showTypingCursor && !cursorDrawn && charsRemaining <= 0) {
        cursorDrawn = true;
        ctx.fillStyle = accent;
        ctx.fillRect(cursorX + 2, y + bodyFontPx * 0.08, Math.max(2, bodyFontPx * 0.08), bodyFontPx * 0.92);
      }
    });
    ctx.shadowBlur = 0;

    // Reference + Version abbreviation label below
    const refY = startY + bodyBlockH + refFontPx * 0.9;
    ctx.textAlign = 'center';
    ctx.font = `700 ${refFontPx}px ${fontStack}`;
    const refText = showVersionBadge ? `${refLabel}  ·  ${verCode}` : refLabel;
    ctx.fillStyle = accent;
    ctx.fillText(refText, w / 2, refY);

    // Optional Dual-Version Secondary Scripture (Full Screen)
    const secFS = bible.dualVersionEnabled && bible.secondaryScripture ? bible.secondaryScripture : null;
    if (secFS) {
      const secTextRaw =
        secFS.rawVerses && secFS.rawVerses.length > 0
          ? secFS.rawVerses.map((v) => (showVerseNumber ? `${v.verse} ${v.text}` : v.text)).join(' ')
          : secFS.text;
      let secFontPx = bible.secondaryFontSizeCustom
        ? Math.max(12, Math.round(bible.secondaryFontSizeCustom * hScale))
        : Math.max(14, Math.round(bodyFontPx * 0.72));
      const secMaxH = h * 0.22;
      let secLines: string[] = [];
      while (secFontPx >= 12) {
        ctx.font = `500 ${secFontPx}px ${fontStack}`;
        secLines = wrapCanvasText(ctx, secTextRaw, maxTextW);
        if (secLines.length * secFontPx * 1.32 <= secMaxH) break;
        secFontPx -= 1.5;
      }
      const secLineH = secFontPx * 1.32;
      const dividerY = refY + refFontPx * 1.45;
      const divW = Math.min(w * 0.26, 260);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.fillRect((w - divW) / 2, dividerY, divW, Math.max(1, h * 0.002));

      const secVer = secFS.version.toUpperCase();
      const secTagPx = Math.max(10, Math.round(secFontPx * 0.56));
      let secY = dividerY + Math.max(8, h * 0.014);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = `700 ${secTagPx}px ${fontStack}`;
      ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
      ctx.fillText(secVer, w / 2, secY);
      secY += secTagPx * 1.45;

      ctx.font = `500 ${secFontPx}px ${fontStack}`;
      ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
      secLines.slice(0, 4).forEach((ln, idx) => {
        ctx.fillText(ln, w / 2, secY + idx * secLineH);
      });
    }

    if (copyrightText) {
      const cpPx = Math.max(10, Math.round(h * 0.017));
      ctx.font = `500 ${cpPx}px ${fontStack}`;
      ctx.fillStyle = 'rgba(226, 232, 240, 0.65)';
      ctx.fillText(copyrightText.slice(0, 120), w / 2, h - cpPx * 1.9);
    }

    ctx.restore();
    return;
  }

  // Lower Third, Upper Third, or Side Card (sleek normal broadcast proportions)
  const isSide = layout === 'side-card';
  const boxW = isSide
    ? isVertical
      ? w * 0.88
      : w * 0.34
    : isVertical
    ? w * 0.92
    : w * 0.78;
  const padX = Math.max(12, boxW * (isSide ? 0.03 : 0.024));
  const padY = Math.max(8, h * (isSide ? 0.018 : 0.014));
  const maxTextW = boxW - padX * 2 - Math.max(6, w * 0.008);
  const maxBodyH = isSide
    ? h * 0.48
    : scriptureFontSizeCustom
    ? h * 0.34
    : h * 0.115;

  let bodyFontPx = scriptureFontSizeCustom
    ? Math.max(12, Math.round(scriptureFontSizeCustom * hScale))
    : Math.round(
        (isSide
          ? isVertical
            ? w * 0.034
            : h * 0.031
          : isVertical
          ? w * 0.031
          : h * 0.027) * scaleFactor
      );
  let styledLines: StyledTextToken[][] = [];

  while (bodyFontPx >= 11) {
    ctx.font = `600 ${bodyFontPx}px ${fontStack}`;
    styledLines = wrapStyledBibleTokens(ctx, fullRichTokens, maxTextW);
    if (styledLines.length * bodyFontPx * 1.24 <= maxBodyH) break;
    bodyFontPx -= 1;
  }

  const totalWrappedChars = styledLines.reduce((sum, ln) => sum + countTokenChars(ln), 0);
  let charsRemaining = typingActive
    ? Math.max(0, Math.floor(totalWrappedChars * rawP))
    : totalWrappedChars;

  const lineH = bodyFontPx * 1.24;
  const headerFontPx = verseFontSizeCustom
    ? Math.max(10, Math.round(verseFontSizeCustom * hScale))
    : Math.max(10, Math.round(bodyFontPx * 0.62 * verseScaleFactor));
  const headerRowH = headerFontPx * 1.32;
  // Optional Dual-Version Secondary Scripture (Lower/Upper Third & Side Card)
  const secCard = bible.dualVersionEnabled && bible.secondaryScripture ? bible.secondaryScripture : null;
  let secFontPx = 0;
  let secLineH = 0;
  let secLines: string[] = [];
  let secBlockH = 0;
  if (secCard) {
    const secTextRaw =
      secCard.rawVerses && secCard.rawVerses.length > 0
        ? secCard.rawVerses.map((v) => (showVerseNumber ? `${v.verse} ${v.text}` : v.text)).join(' ')
        : secCard.text;
    secFontPx = bible.secondaryFontSizeCustom
      ? Math.max(10, Math.round(bible.secondaryFontSizeCustom * hScale))
      : Math.max(10, Math.round(bodyFontPx * 0.8));
    const secMaxH = isSide ? h * 0.24 : h * 0.095;
    while (secFontPx >= 10) {
      ctx.font = `500 ${secFontPx}px ${fontStack}`;
      secLines = wrapCanvasText(ctx, secTextRaw, maxTextW);
      if (secLines.length * secFontPx * 1.22 <= secMaxH) break;
      secFontPx -= 1;
    }
    secLineH = secFontPx * 1.22;
    secBlockH = Math.max(10, secFontPx * 0.55) + secLines.slice(0, 3).length * secLineH;
  }

  const cpFontPx = copyrightText ? Math.max(9, Math.round(bodyFontPx * 0.42)) : 0;
  const cpRowH = copyrightText ? cpFontPx * 1.4 : 0;
  const boxH = Math.min(
    h * 0.82,
    padY * 2 + headerRowH + styledLines.length * lineH + secBlockH + cpRowH + 2
  );

  let boxX = (w - boxW) / 2;
  let boxY = h - boxH - h * 0.042;
  if (layout === 'upper-third') {
    boxY = h * 0.042;
  } else if (layout === 'side-card') {
    boxX = isVertical ? (w - boxW) / 2 : w - boxW - w * 0.035;
    boxY = (h - boxH) / 2;
  }

  // Card container
  ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = `rgba(${bgR}, ${bgG}, ${bgB}, ${alpha})`;
  drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 8);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Crisp subtle glass border
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = Math.max(1, w * 0.0011);
  drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 8);
  ctx.stroke();

  // Left accent bar
  const barW = Math.max(3, w * 0.0042);
  ctx.fillStyle = accent;
  drawRoundedRectPath(ctx, boxX, boxY, barW, boxH, 2);
  ctx.fill();

  const textStartX = boxX + barW + padX * 0.85;
  const headerY = boxY + padY;

  // Reference Header
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${headerFontPx}px ${fontStack}`;
  ctx.fillStyle = accent;
  ctx.fillText(refLabel, textStartX, headerY + headerRowH * 0.42);

  if (showVersionBadge) {
    const refWidth = ctx.measureText(refLabel).width;
    const badgeFontPx = Math.max(9, Math.round(headerFontPx * 0.82));
    ctx.font = `700 ${badgeFontPx}px ${fontStack}`;
    const badgePadX = badgeFontPx * 0.5;
    const badgeW = ctx.measureText(verCode).width + badgePadX * 2;
    const badgeH = headerFontPx * 1.12;
    const badgeX = textStartX + refWidth + 8;
    const badgeY = headerY + headerRowH * 0.42 - badgeH / 2;

    ctx.fillStyle = 'rgba(49,46,129, 0.82)';
    drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(167,139,250, 0.45)';
    ctx.lineWidth = 1;
    drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 4);
    ctx.stroke();

    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'center';
    ctx.fillText(verCode, badgeX + badgeW / 2, headerY + headerRowH * 0.43);
  }

  // Scripture text lines (supporting red .woj words of Jesus & smooth non-jumping typing)
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const bodyTop = headerY + headerRowH + 1;
  let cursorDrawn = false;
  styledLines.forEach((lineTokens, idx) => {
    let cursorX = textStartX;
    const y = bodyTop + idx * lineH;
    const { tokens: visibleLineTokens, used } = typingActive
      ? truncateLineTokens(lineTokens, charsRemaining)
      : { tokens: lineTokens, used: countTokenChars(lineTokens) };
    charsRemaining -= used;
    for (const tok of visibleLineTokens) {
      ctx.font = `${tok.italic ? 'italic ' : ''}600 ${bodyFontPx}px ${fontStack}`;
      ctx.fillStyle = tok.woj ? '#F87171' : bodyColor;
      ctx.fillText(tok.text, cursorX, y);
      cursorX += ctx.measureText(tok.text).width;
    }
    if (showTypingCursor && !cursorDrawn && charsRemaining <= 0) {
      cursorDrawn = true;
      ctx.fillStyle = accent;
      ctx.fillRect(cursorX + 2, y + bodyFontPx * 0.08, Math.max(2, bodyFontPx * 0.08), bodyFontPx * 0.9);
    }
  });

  let nextSectionY = bodyTop + styledLines.length * lineH;
  if (secCard && secLines.length > 0) {
    const divY = nextSectionY + Math.max(3, secFontPx * 0.22);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(textStartX, divY, maxTextW, 1);

    const secStartY = divY + Math.max(4, secFontPx * 0.28);
    const secVerLabel = `${secCard.version.toUpperCase()}  `;
    ctx.font = `700 ${Math.max(9, Math.round(secFontPx * 0.72))}px ${fontStack}`;
    const tagW = ctx.measureText(secVerLabel).width;
    ctx.fillStyle = 'rgba(167, 139, 250, 0.92)';
    ctx.fillText(secVerLabel, textStartX, secStartY + secFontPx * 0.12);

    ctx.font = `500 ${secFontPx}px ${fontStack}`;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
    secLines.slice(0, 3).forEach((ln, idx) => {
      const lx = idx === 0 ? textStartX + tagW : textStartX;
      ctx.fillText(ln, lx, secStartY + idx * secLineH);
    });
    nextSectionY = secStartY + secLines.slice(0, 3).length * secLineH;
  }

  if (copyrightText) {
    ctx.font = `500 ${cpFontPx}px ${fontStack}`;
    ctx.fillStyle = 'rgba(203, 213, 225, 0.72)';
    ctx.fillText(copyrightText.slice(0, 120), textStartX, nextSectionY + 2);
  }

  ctx.filter = 'none';
  ctx.restore();
}

export function renderSongsOverlayToContext(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  songs: SongsDisplayState,
  opacity = 1,
  timeMs?: number
) {
  const nonEmptyLines = songs.lines.map((l) => l.trim()).filter(Boolean);
  if (nonEmptyLines.length === 0 || opacity <= 0.01) return;

  const {
    layout,
    fontScale,
    bgOpacity,
    textOpacity = 1,
    textShadow = true,
    textStroke = false,
    accentColor,
    showTitleHeader,
    songTitle,
    slideLabel,
    fx,
    fxDurationMs,
    fxTriggerMs,
    titleFontScale = 'md',
    titleFontSizeCustom,
    lyricFontSizeCustom,
    customTitleConfig,
  } = songs;

  const nowMs = timeMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const fxMode = fx || 'none';
  const fxDur = Math.max(200, Math.min(4000, fxDurationMs ?? 800));
  const rawP =
    fxMode !== 'none' && fxTriggerMs && fxTriggerMs > 0
      ? Math.max(0, Math.min(1, (nowMs - fxTriggerMs) / fxDur))
      : 1;
  const eased = 1 - Math.pow(1 - rawP, 3);
  const isTypeOnFx = fxMode === 'type-on' || fxMode === 'zoom-type-on';
  const isTypeFx =
    fxMode === 'typewriter' || fxMode === 'zoom-typewriter' || isTypeOnFx;
  const isZoomFx =
    fxMode === 'zoom-in' || fxMode === 'zoom-typewriter' || fxMode === 'zoom-type-on';

  let masterAlpha = Math.max(0, Math.min(1, opacity));
  let fxDx = 0;
  let fxDy = 0;
  let fxScale = 1;
  let fxBlur = 0;
  if (rawP < 1) {
    if (fxMode === 'fade') masterAlpha *= eased;
    else if (fxMode === 'slide-up') {
      masterAlpha *= eased;
      fxDy = (1 - eased) * h * 0.08;
    } else if (fxMode === 'slide-left') {
      masterAlpha *= eased;
      fxDx = (1 - eased) * w * 0.09;
    } else if (fxMode === 'zoom-in') {
      masterAlpha *= eased;
      fxScale = 0.85 + 0.15 * eased;
    } else if (fxMode === 'zoom-typewriter' || fxMode === 'zoom-type-on') {
      masterAlpha *= Math.min(1, rawP * 2.4);
      fxScale = 0.84 + 0.16 * eased;
    } else if (fxMode === 'blur-reveal') {
      masterAlpha *= eased;
      fxBlur = (1 - eased) * 10;
    }
  }

  const typingActive = isTypeFx && rawP < 1;
  const showTypingCursor = isTypeOnFx && rawP < 1 && Math.floor(nowMs / 220) % 2 === 0;
  const metaHeaderText = showTitleHeader && songTitle
    ? slideLabel
      ? `${songTitle.toUpperCase()}  ·  ${slideLabel.toUpperCase()}`
      : songTitle.toUpperCase()
    : '';

  // Custom Title Studio Layout support
  if (customTitleConfig) {
    const joinedLyrics = nonEmptyLines.join('\n');
    const lyricChars = Array.from(joinedLyrics);
    const typedCount = typingActive ? Math.max(0, Math.floor(lyricChars.length * rawP)) : lyricChars.length;
    const cursorChar = showTypingCursor ? '|' : '';
    const visibleLyrics = typingActive
      ? lyricChars.slice(0, typedCount).join('') + cursorChar
      : joinedLyrics;
    const mappedCfg = buildBibleTitleConfig(
      customTitleConfig,
      visibleLyrics,
      metaHeaderText || songTitle || slideLabel
    );
    ctx.save();
    ctx.globalAlpha = masterAlpha;
    if (fxBlur > 0.2) ctx.filter = `blur(${fxBlur.toFixed(1)}px)`;
    if (fxDx !== 0 || fxDy !== 0) ctx.translate(fxDx, fxDy);
    if (isZoomFx && fxScale !== 1) {
      ctx.translate(w / 2, h / 2);
      ctx.scale(fxScale, fxScale);
      ctx.translate(-w / 2, -h / 2);
    }
    drawTitleGraphic(ctx, w, h, mappedCfg, nowMs);
    ctx.filter = 'none';
    ctx.restore();
    return;
  }

  const accent = accentColor || '#8B5CF6';
  const alpha = Math.max(0, Math.min(1, bgOpacity));
  const txtAlpha = Math.max(0, Math.min(1, textOpacity));
  const isVertical = h > w;
  const hScale = h / 1080;

  const scaleFactor =
    fontScale === 'sm' ? 0.84 : fontScale === 'lg' ? 1.16 : fontScale === 'xl' ? 1.32 : 1.0;
  const titleScaleFactor =
    titleFontScale === 'sm'
      ? 0.82
      : titleFontScale === 'lg'
      ? 1.2
      : titleFontScale === 'xl'
      ? 1.4
      : 1.0;

  ctx.save();
  ctx.globalAlpha = masterAlpha;
  if (fxBlur > 0.2) ctx.filter = `blur(${fxBlur.toFixed(1)}px)`;
  if (fxDx !== 0 || fxDy !== 0) ctx.translate(fxDx, fxDy);
  if (isZoomFx && fxScale !== 1) {
    ctx.translate(w / 2, h / 2);
    ctx.scale(fxScale, fxScale);
    ctx.translate(-w / 2, -h / 2);
  }

  const drawStyledTextLine = (
    text: string,
    x: number,
    y: number,
    fontPx: number,
    fillStyle: string
  ) => {
    ctx.save();
    ctx.globalAlpha = masterAlpha * txtAlpha;
    if (textShadow) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
      ctx.shadowBlur = Math.max(6, Math.round(fontPx * 0.28));
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.max(2, Math.round(fontPx * 0.06));
    } else {
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    }

    if (textStroke) {
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = Math.max(2, Math.round(fontPx * 0.12));
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.95)';
      ctx.strokeText(text, x, y);
    }

    ctx.fillStyle = fillStyle;
    ctx.fillText(text, x, y);
    ctx.restore();
  };

  const drawWrappedLyricsWithTyping = (
    wrapped: string[],
    centerX: number,
    startY: number,
    lineH: number,
    bodyFontPx: number
  ) => {
    const totalChars = wrapped.reduce((sum, ln) => sum + Array.from(ln).length, 0);
    let charsRemaining = typingActive ? Math.max(0, Math.floor(totalChars * rawP)) : totalChars;
    let cursorDrawn = false;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `600 ${bodyFontPx}px "Plus Jakarta Sans", "DM Sans", sans-serif`;

    wrapped.forEach((line, idx) => {
      const fullW = ctx.measureText(line).width;
      const lineX = centerX - fullW / 2;
      const lineY = startY + idx * lineH;
      const chars = Array.from(line);
      let vis = line;
      if (typingActive) {
        if (charsRemaining <= 0) vis = '';
        else if (chars.length <= charsRemaining) {
          vis = line;
          charsRemaining -= chars.length;
        } else {
          vis = chars.slice(0, charsRemaining).join('');
          charsRemaining = 0;
        }
      }
      if (vis) {
        drawStyledTextLine(vis, lineX, lineY, bodyFontPx, '#F8FAFC');
      }
      if (showTypingCursor && !cursorDrawn && charsRemaining <= 0) {
        cursorDrawn = true;
        const curX = lineX + (vis ? ctx.measureText(vis).width : 0);
        ctx.fillStyle = accent;
        ctx.fillRect(curX + 2, lineY + bodyFontPx * 0.08, Math.max(2, bodyFontPx * 0.08), bodyFontPx * 0.9);
      }
    });
  };

  const wrapSongLines = (maxW: number, fontPx: number): string[] => {
    ctx.font = `600 ${fontPx}px "Plus Jakarta Sans", "DM Sans", sans-serif`;
    const wrapped: string[] = [];
    for (const rawLine of nonEmptyLines) {
      const chunks = wrapCanvasText(ctx, rawLine, maxW);
      wrapped.push(...(chunks.length ? chunks : [rawLine]));
    }
    return wrapped;
  };

  if (layout === 'full-screen') {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, `rgba(6, 10, 20, ${Math.max(0.28, alpha)})`);
    grad.addColorStop(0.5, `rgba(12, 20, 38, ${Math.max(0.28, alpha)})`);
    grad.addColorStop(1, `rgba(6, 9, 16, ${Math.max(0.28, alpha)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const spot = ctx.createRadialGradient(w * 0.5, h * 0.46, w * 0.05, w * 0.5, h * 0.46, w * 0.58);
    spot.addColorStop(0, 'rgba(139,92,246, 0.16)');
    spot.addColorStop(1, 'rgba(139,92,246, 0)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, w, h);

    const maxTextW = w * 0.84;
    const maxBodyH = lyricFontSizeCustom ? h * 0.74 : h * 0.62;
    let bodyFontPx = lyricFontSizeCustom
      ? Math.max(14, Math.round(lyricFontSizeCustom * hScale))
      : Math.round((isVertical ? w * 0.062 : h * 0.064) * scaleFactor);
    let wrapped: string[] = [];

    while (bodyFontPx >= 14) {
      wrapped = wrapSongLines(maxTextW, bodyFontPx);
      if (wrapped.length * bodyFontPx * 1.4 <= maxBodyH) break;
      bodyFontPx -= 2;
    }

    const lineH = bodyFontPx * 1.4;
    const blockH = wrapped.length * lineH;
    const startY = (h - blockH) / 2;

    if (metaHeaderText) {
      const metaPx = titleFontSizeCustom
        ? Math.max(11, Math.round(titleFontSizeCustom * hScale))
        : Math.max(12, Math.round(bodyFontPx * 0.46 * titleScaleFactor));
      ctx.font = `700 ${metaPx}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      drawStyledTextLine(metaHeaderText, w / 2, Math.max(h * 0.1, startY - metaPx * 1.1), metaPx, accent);
    }

    drawWrappedLyricsWithTyping(wrapped, w / 2, startY, lineH, bodyFontPx);

    ctx.filter = 'none';
    ctx.restore();
    return;
  }

  // Lower Third, Upper Third, or Center Band
  const isCenter = layout === 'center-band';
  const boxW = isVertical ? w * 0.92 : w * 0.86;
  const padX = Math.max(14, boxW * 0.032);
  const padY = Math.max(9, h * 0.018);
  const maxTextW = boxW - padX * 2;
  const maxBodyH = isCenter ? h * 0.42 : lyricFontSizeCustom ? h * 0.34 : h * 0.2;

  let bodyFontPx = lyricFontSizeCustom
    ? Math.max(12, Math.round(lyricFontSizeCustom * hScale))
    : Math.round(
        (isCenter ? (isVertical ? w * 0.048 : h * 0.05) : isVertical ? w * 0.038 : h * 0.038) *
          scaleFactor
      );
  let wrapped: string[] = [];

  while (bodyFontPx >= 12) {
    wrapped = wrapSongLines(maxTextW, bodyFontPx);
    if (wrapped.length * bodyFontPx * 1.3 <= maxBodyH) break;
    bodyFontPx -= 1.5;
  }

  const lineH = bodyFontPx * 1.3;
  const headerFontPx = titleFontSizeCustom
    ? Math.max(10, Math.round(titleFontSizeCustom * hScale))
    : Math.max(11, Math.round(bodyFontPx * 0.5 * titleScaleFactor));
  const headerH = metaHeaderText ? headerFontPx * 1.6 : 0;
  const boxH = Math.min(h * 0.78, padY * 2 + headerH + wrapped.length * lineH + 4);

  const boxX = (w - boxW) / 2;
  let boxY = h - boxH - h * 0.046;
  if (layout === 'upper-third') {
    boxY = h * 0.046;
  } else if (isCenter) {
    boxY = (h - boxH) / 2;
  }

  if (alpha > 0.02) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = `rgba(9, 12, 19, ${alpha})`;
    drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 10);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = Math.max(1, w * 0.0013);
    drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 10);
    ctx.stroke();
  }

  let cursorY = boxY + padY;

  if (metaHeaderText) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `700 ${headerFontPx}px "Plus Jakarta Sans", sans-serif`;
    drawStyledTextLine(metaHeaderText, w / 2, cursorY, headerFontPx, accent);
    cursorY += headerH;
  }

  drawWrappedLyricsWithTyping(wrapped, w / 2, cursorY, lineH, bodyFontPx);

  ctx.filter = 'none';
  ctx.restore();
}


