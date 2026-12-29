import type {
  CameraTransform2D,
  CameraTransitionState,
  VirtualSetFitMode,
  VirtualSetInput,
  VirtualSetRect,
  VirtualSetSpeed,
} from './types';
import { OVERVIEW_RECT } from './templates';

const EPSILON = 1e-6;

/**
 * Clamps a numeric value to [min, max].
 */
export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

/**
 * Smooth cubic ease-in-out curve mapping [0..1] -> [0..1].
 */
export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Sanitizes a normalized rectangle so width/height stay strictly positive.
 */
export function sanitizeRect(rect: VirtualSetRect): VirtualSetRect {
  const w = clamp(rect.w, 0.02, 1.0);
  const h = clamp(rect.h, 0.02, 1.0);
  const x = clamp(rect.x, -0.5, 1.5 - w);
  const y = clamp(rect.y, -0.5, 1.5 - h);
  return { x, y, w, h };
}

/**
 * Computes the virtual camera viewing rectangle that frames `targetRect` inside
 * an output viewport of aspect ratio `viewportAspect`.
 *
 * When `targetRect` is already the full frame {0, 0, 1, 1}, it returns the exact
 * overview rectangle unchanged so round-trip zooms return identically to overview.
 *
 * - 'fit': expands the smaller normalized axis so the entire box is visible without clipping.
 * - 'crop': shrinks the larger normalized axis so the box completely fills the output frame.
 */
export function computeCameraRectForTarget(
  targetRect: VirtualSetRect,
  viewportAspect: number,
  fitMode: VirtualSetFitMode
): VirtualSetRect {
  const clean = sanitizeRect(targetRect);
  const isOverview =
    Math.abs(clean.x) < EPSILON &&
    Math.abs(clean.y) < EPSILON &&
    Math.abs(clean.w - 1) < EPSILON &&
    Math.abs(clean.h - 1) < EPSILON;

  if (isOverview) {
    return { x: OVERVIEW_RECT.x, y: OVERVIEW_RECT.y, w: OVERVIEW_RECT.w, h: OVERVIEW_RECT.h };
  }

  // Because rect w/h are normalized to the viewport, ratio = w / h compares
  // the box's physical aspect ratio directly against the viewport's aspect ratio.
  const ratio = clean.w / clean.h;
  void viewportAspect;

  let w = clean.w;
  let h = clean.h;

  if (Math.abs(ratio - 1) > EPSILON) {
    if (fitMode === 'fit') {
      // Preserve full box content inside output frame by expanding the tighter dimension.
      if (ratio > 1) {
        h = w;
      } else {
        w = h;
      }
    } else {
      // Fill the entire output frame by cropping along the wider dimension.
      if (ratio > 1) {
        w = h;
      } else {
        h = w;
      }
    }
  }

  const cx = clean.x + clean.w * 0.5;
  const cy = clean.y + clean.h * 0.5;
  return {
    x: cx - w * 0.5,
    y: cy - h * 0.5,
    w,
    h,
  };
}

/**
 * Resolves the normalized target camera rect for a preset view key.
 */
export function resolveViewTargetRect(
  vs: VirtualSetInput,
  viewKey: string,
  viewportAspect = 16 / 9
): VirtualSetRect {
  if (viewKey === 'overviewA') {
    return { x: OVERVIEW_RECT.x, y: OVERVIEW_RECT.y, w: OVERVIEW_RECT.w, h: OVERVIEW_RECT.h };
  }
  if (viewKey === 'overviewB') {
    const custom = vs.camera.overviewBRect;
    if (!custom) {
      return { x: OVERVIEW_RECT.x, y: OVERVIEW_RECT.y, w: OVERVIEW_RECT.w, h: OVERVIEW_RECT.h };
    }
    return computeCameraRectForTarget(custom, viewportAspect, vs.camera.fitMode);
  }

  const boxLayer = vs.layers.find((l) => l.kind === 'box' && l.id === viewKey);
  if (boxLayer) {
    return computeCameraRectForTarget(boxLayer.rect, viewportAspect, vs.camera.fitMode);
  }

  return { x: OVERVIEW_RECT.x, y: OVERVIEW_RECT.y, w: OVERVIEW_RECT.w, h: OVERVIEW_RECT.h };
}

/**
 * Converts a normalized camera viewing rectangle into a 2D affine transform
 * mapping composite world coords [0..1] to output viewport coords [0..1].
 */
export function cameraRectToTransform(camRect: VirtualSetRect): CameraTransform2D {
  const safeW = Math.max(EPSILON, camRect.w);
  const safeH = Math.max(EPSILON, camRect.h);
  const scaleX = 1 / safeW;
  const scaleY = 1 / safeH;
  return {
    scaleX,
    scaleY,
    translateX: -camRect.x * scaleX,
    translateY: -camRect.y * scaleY,
  };
}

/**
 * Applies a CameraTransform2D to a normalized point in composite world space.
 */
export function applyCameraTransform(
  transform: CameraTransform2D,
  worldX: number,
  worldY: number
): { x: number; y: number } {
  return {
    x: worldX * transform.scaleX + transform.translateX,
    y: worldY * transform.scaleY + transform.translateY,
  };
}

/**
 * Interpolates between two camera rects using perceptual log-scale interpolation
 * on size and linear center motion so zooms feel smooth and uniform.
 * Guarantees exact endpoints: t <= 0 -> `from`, t >= 1 -> `to`.
 */
export function interpolateCameraRect(
  from: VirtualSetRect,
  to: VirtualSetRect,
  rawT: number
): VirtualSetRect {
  if (rawT <= 0) return { x: from.x, y: from.y, w: from.w, h: from.h };
  if (rawT >= 1) return { x: to.x, y: to.y, w: to.w, h: to.h };

  const t = easeInOutCubic(rawT);
  const fromW = Math.max(EPSILON, from.w);
  const fromH = Math.max(EPSILON, from.h);
  const toW = Math.max(EPSILON, to.w);
  const toH = Math.max(EPSILON, to.h);

  const fromCx = from.x + fromW * 0.5;
  const fromCy = from.y + fromH * 0.5;
  const toCx = to.x + toW * 0.5;
  const toCy = to.y + toH * 0.5;

  const w = Math.exp(Math.log(fromW) + (Math.log(toW) - Math.log(fromW)) * t);
  const h = Math.exp(Math.log(fromH) + (Math.log(toH) - Math.log(fromH)) * t);
  const cx = fromCx + (toCx - fromCx) * t;
  const cy = fromCy + (toCy - fromCy) * t;

  return {
    x: cx - w * 0.5,
    y: cy - h * 0.5,
    w,
    h,
  };
}

/**
 * Creates a transition starting from the current animated rectangle so
 * interrupting an active animation never jumps.
 */
export function createCameraTransition(
  currentRect: VirtualSetRect,
  targetRect: VirtualSetRect,
  durationMs: number,
  nowMs: number
): CameraTransitionState {
  const safeDuration = Math.max(0, Number.isFinite(durationMs) ? durationMs : 0);
  return {
    from: { x: currentRect.x, y: currentRect.y, w: currentRect.w, h: currentRect.h },
    to: { x: targetRect.x, y: targetRect.y, w: targetRect.w, h: targetRect.h },
    startTimeMs: nowMs,
    durationMs: safeDuration,
  };
}

/**
 * Evaluates a CameraTransitionState at `nowMs`.
 */
export function sampleCameraTransition(
  transition: CameraTransitionState,
  nowMs: number
): { rect: VirtualSetRect; done: boolean; progress: number } {
  if (transition.durationMs <= 0) {
    return {
      rect: { x: transition.to.x, y: transition.to.y, w: transition.to.w, h: transition.to.h },
      done: true,
      progress: 1,
    };
  }
  const elapsed = Math.max(0, nowMs - transition.startTimeMs);
  const progress = clamp(elapsed / transition.durationMs, 0, 1);
  return {
    rect: interpolateCameraRect(transition.from, transition.to, progress),
    done: progress >= 1,
    progress,
  };
}

/**
 * True when two rects match within floating-point tolerance.
 */
export function rectsEqual(a: VirtualSetRect, b: VirtualSetRect, tol = 1e-6): boolean {
  return (
    Math.abs(a.x - b.x) <= tol &&
    Math.abs(a.y - b.y) <= tol &&
    Math.abs(a.w - b.w) <= tol &&
    Math.abs(a.h - b.h) <= tol
  );
}

/**
 * Formats milliseconds as "MM:SS" (or "MM:SS.d" when sub-second precision exists).
 */
export function formatCameraDuration(durationMs: number): string {
  const clamped = Math.max(0, Math.round(durationMs));
  const totalSeconds = clamped / 1000;
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  const tenths = Math.round((totalSeconds - Math.floor(totalSeconds)) * 10);

  const mm = String(Math.min(99, mins)).padStart(2, '0');
  if (tenths > 0 && tenths < 10) {
    return `${mm}:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  const adjustedSecs = tenths === 10 ? secs + 1 : secs;
  const adjMins = adjustedSecs >= 60 ? mins + 1 : mins;
  return `${String(Math.min(99, adjMins)).padStart(2, '0')}:${String(adjustedSecs % 60).padStart(2, '0')}`;
}

/**
 * Parses duration strings like "00:04", "01:30", "00:00.5", "1.5", or "500ms".
 * Returns null if input is invalid.
 */
export function parseCameraDuration(raw: string): number | null {
  const text = raw.trim().toLowerCase();
  if (!text) return null;

  if (text.endsWith('ms')) {
    const val = Number(text.slice(0, -2).trim());
    return Number.isFinite(val) && val >= 0 ? Math.min(60000, Math.round(val)) : null;
  }

  const mmssMatch = /^(\d{1,2}):(\d{1,2}(?:\.\d{1,2})?)$/.exec(text);
  if (mmssMatch) {
    const mins = Number(mmssMatch[1]);
    const secs = Number(mmssMatch[2]);
    if (!Number.isFinite(mins) || !Number.isFinite(secs) || secs >= 60) return null;
    return Math.min(60000, Math.round((mins * 60 + secs) * 1000));
  }

  const secVal = Number(text.endsWith('s') ? text.slice(0, -1).trim() : text);
  if (Number.isFinite(secVal) && secVal >= 0) {
    return Math.min(60000, Math.round(secVal * 1000));
  }
  return null;
}

/**
 * Resolves the speed button duration from configured F/M/S/C presets.
 */
export function getDurationForSpeed(
  speed: VirtualSetSpeed,
  presetDurationsMs: { F: number; M: number; S: number }
): number {
  if (speed === 'C') return 0;
  return Math.max(0, Math.round(presetDurationsMs[speed]));
}
