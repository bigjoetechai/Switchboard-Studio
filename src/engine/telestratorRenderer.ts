import { TelestratorStroke } from '../types/broadcast';

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  headLen: number
) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(
    toX - headLen * Math.cos(angle - Math.PI / 6.5),
    toY - headLen * Math.sin(angle - Math.PI / 6.5)
  );
  ctx.lineTo(
    toX - headLen * Math.cos(angle + Math.PI / 6.5),
    toY - headLen * Math.sin(angle + Math.PI / 6.5)
  );
  ctx.closePath();
  ctx.fill();
}

export function isStrokeAlive(stroke: TelestratorStroke, nowMs: number): boolean {
  if (!stroke.fadeAfterMs || !stroke.createdAt) return true;
  return nowMs - stroke.createdAt < stroke.fadeAfterMs;
}

export function renderTelestratorStrokes(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  strokes: TelestratorStroke[],
  nowMs = Date.now()
): void {
  if (!strokes || strokes.length === 0) return;
  const scale = Math.max(0.5, h / 360);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const stroke of strokes) {
    if (!stroke.points || stroke.points.length === 0) continue;

    let fadeAlpha = 1;
    if (stroke.fadeAfterMs && stroke.createdAt) {
      const age = nowMs - stroke.createdAt;
      if (age >= stroke.fadeAfterMs) continue;
      const fadeWindow = Math.min(700, stroke.fadeAfterMs * 0.35);
      if (age > stroke.fadeAfterMs - fadeWindow) {
        fadeAlpha = Math.max(0, (stroke.fadeAfterMs - age) / fadeWindow);
      }
    }

    const tool = stroke.tool || (stroke.highlighter ? 'highlighter' : 'pen');
    const color = stroke.color || '#FACC15';
    const baseW = Math.max(2, (stroke.width || 5) * scale);
    const first = stroke.points[0];
    const last = stroke.points[stroke.points.length - 1];
    const x1 = first.x * w;
    const y1 = first.y * h;
    const x2 = last.x * w;
    const y2 = last.y * h;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.globalAlpha = (tool === 'highlighter' ? 0.42 : 0.96) * fadeAlpha;
    if (stroke.glow || tool === 'laser' || tool === 'spotlight') {
      ctx.shadowColor = color;
      ctx.shadowBlur = Math.max(8, baseW * 2.4);
    } else {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = Math.max(3, baseW * 0.8);
      ctx.shadowOffsetY = Math.max(1, scale);
    }

    if (tool === 'pen' || tool === 'highlighter') {
      ctx.lineWidth = tool === 'highlighter' ? baseW * 2.5 : baseW;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      if (stroke.points.length === 1) {
        ctx.lineTo(x1 + 0.5, y1 + 0.5);
      } else {
        for (let i = 1; i < stroke.points.length; i++) {
          const prev = stroke.points[i - 1];
          const cur = stroke.points[i];
          const midX = ((prev.x + cur.x) * 0.5) * w;
          const midY = ((prev.y + cur.y) * 0.5) * h;
          ctx.quadraticCurveTo(prev.x * w, prev.y * h, midX, midY);
        }
        ctx.lineTo(x2, y2);
      }
      ctx.stroke();
    } else if (tool === 'laser') {
      ctx.lineWidth = Math.max(2, baseW * 0.95);
      if (stroke.points.length > 1) {
        ctx.beginPath();
        const tailStart = Math.max(0, stroke.points.length - 26);
        ctx.moveTo(stroke.points[tailStart].x * w, stroke.points[tailStart].y * h);
        for (let i = tailStart + 1; i < stroke.points.length; i++) {
          ctx.lineTo(stroke.points[i].x * w, stroke.points[i].y * h);
        }
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(x2, y2, Math.max(4, baseW * 1.45), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(x2, y2, Math.max(2, baseW * 0.65), 0, Math.PI * 2);
      ctx.fill();
    } else if (tool === 'line') {
      ctx.lineWidth = baseW;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    } else if (tool === 'arrow' || tool === 'double_arrow') {
      ctx.lineWidth = baseW;
      const dist = Math.hypot(x2 - x1, y2 - y1);
      const headLen = Math.max(12 * scale, Math.min(dist * 0.45, baseW * 3.8));
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const trimEnd = dist > headLen ? headLen * 0.65 : 0;
      const trimStart = tool === 'double_arrow' && dist > headLen * 2 ? headLen * 0.65 : 0;
      ctx.beginPath();
      ctx.moveTo(x1 + Math.cos(angle) * trimStart, y1 + Math.sin(angle) * trimStart);
      ctx.lineTo(x2 - Math.cos(angle) * trimEnd, y2 - Math.sin(angle) * trimEnd);
      ctx.stroke();
      if (dist > 3) {
        drawArrowhead(ctx, x1, y1, x2, y2, headLen);
        if (tool === 'double_arrow') {
          drawArrowhead(ctx, x2, y2, x1, y1, headLen);
        }
      }
    } else if (tool === 'rect') {
      ctx.lineWidth = baseW;
      const rx = Math.min(x1, x2);
      const ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1);
      const rh = Math.abs(y2 - y1);
      ctx.strokeRect(rx, ry, rw, rh);
    } else if (tool === 'circle') {
      ctx.lineWidth = baseW;
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;
      const rx = Math.max(4, Math.abs(x2 - x1) / 2);
      const ry = Math.max(4, Math.abs(y2 - y1) / 2);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (tool === 'spotlight') {
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;
      const r = Math.max(18 * scale, Math.hypot(x2 - x1, y2 - y1) / 2);
      const grad = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.22)');
      grad.addColorStop(0.75, 'rgba(255,255,255,0.06)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.lineWidth = Math.max(2.5, baseW * 1.15);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = Math.max(1.5, baseW * 0.45);
      ctx.setLineDash([8 * scale, 6 * scale]);
      ctx.beginPath();
      ctx.arc(cx, cy, r + baseW * 1.6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (tool === 'text' && stroke.text) {
      const fontSize = Math.max(14, Math.round((14 + (stroke.width || 5) * 1.8) * scale));
      ctx.font = `700 ${fontSize}px "Inter", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(2, fontSize * 0.14);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.strokeText(stroke.text, x1, y1);
      ctx.fillStyle = color;
      ctx.fillText(stroke.text, x1, y1);
    }

    ctx.restore();
  }

  ctx.restore();
}

export function hitTestTelestratorStroke(
  strokes: TelestratorStroke[],
  nx: number,
  ny: number,
  threshold = 0.032
): string | null {
  for (let idx = strokes.length - 1; idx >= 0; idx--) {
    const s = strokes[idx];
    if (!s.points || s.points.length === 0) continue;
    const tool = s.tool || 'pen';
    const first = s.points[0];
    const last = s.points[s.points.length - 1];

    if (tool === 'text') {
      if (Math.hypot(nx - first.x, ny - first.y) <= threshold * 2.6) return s.id;
      continue;
    }

    if (tool === 'rect' || tool === 'circle' || tool === 'spotlight') {
      const minX = Math.min(first.x, last.x) - threshold;
      const maxX = Math.max(first.x, last.x) + threshold;
      const minY = Math.min(first.y, last.y) - threshold;
      const maxY = Math.max(first.y, last.y) + threshold;
      if (nx >= minX && nx <= maxX && ny >= minY && ny <= maxY) return s.id;
      continue;
    }

    for (let i = 0; i < s.points.length; i++) {
      const p = s.points[i];
      if (Math.hypot(nx - p.x, ny - p.y) <= threshold) return s.id;
    }
    if (s.points.length >= 2 && (tool === 'line' || tool === 'arrow' || tool === 'double_arrow')) {
      const dx = last.x - first.x;
      const dy = last.y - first.y;
      const lenSq = dx * dx + dy * dy;
      const t = lenSq > 0 ? Math.max(0, Math.min(1, ((nx - first.x) * dx + (ny - first.y) * dy) / lenSq)) : 0;
      const px = first.x + t * dx;
      const py = first.y + t * dy;
      if (Math.hypot(nx - px, ny - py) <= threshold) return s.id;
    }
  }
  return null;
}
