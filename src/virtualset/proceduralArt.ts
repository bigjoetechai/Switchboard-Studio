import type { VirtualSetBackdropStyle, VirtualSetLayer, VirtualSetTemplateDefinition } from './types';

function drawDiamondBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  accent: string,
  secondary: string
): void {
  // Diagonal broadcast studio sweep inspired by classic multi-box graphics
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#07122D');
  grad.addColorStop(0.28, '#172554');
  grad.addColorStop(0.52, secondary);
  grad.addColorStop(0.75, accent);
  grad.addColorStop(1, '#09112A');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Warm corner flare for depth
  const flare = ctx.createRadialGradient(w * 0.25, h * 0.78, w * 0.02, w * 0.25, h * 0.78, w * 0.42);
  flare.addColorStop(0, 'rgba(249, 115, 22, 0.55)');
  flare.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.fillStyle = flare;
  ctx.fillRect(0, 0, w, h);

  // Crisp beveled diamond tile grid
  const tile = Math.max(18, Math.round(w / 22));
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.rotate(Math.PI / 4);
  const span = Math.max(w, h) * 1.6;
  for (let gx = -span; gx < span; gx += tile) {
    for (let gy = -span; gy < span; gy += tile) {
      const alt = (Math.floor(gx / tile) + Math.floor(gy / tile)) % 2 === 0;
      ctx.fillStyle = alt ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.12)';
      ctx.fillRect(gx, gy, tile - 2, tile - 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.lineWidth = 1;
      ctx.strokeRect(gx, gy, tile - 2, tile - 2);
    }
  }
  ctx.restore();
}

function drawSlateGridBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, accent: string): void {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#020617');
  grad.addColorStop(0.5, '#0F172A');
  grad.addColorStop(1, '#082F49');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(w * 0.5, h * 0.15, w * 0.05, w * 0.5, h * 0.5, w * 0.72);
  glow.addColorStop(0, `${accent}38`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  const step = Math.max(20, Math.round(w / 28));
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= w; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let y = 0; y <= h; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();
}

function drawHorizonBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, accent: string): void {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#05101F');
  grad.addColorStop(0.58, '#0B1E36');
  grad.addColorStop(1, '#040914');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const horizon = ctx.createLinearGradient(0, h * 0.5, w, h * 0.5);
  horizon.addColorStop(0, 'rgba(0,0,0,0)');
  horizon.addColorStop(0.5, `${accent}55`);
  horizon.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = horizon;
  ctx.fillRect(0, h * 0.48, w, Math.max(2, h * 0.01));
}

function drawCobaltMeshBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  accent: string,
  secondary: string
): void {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#0B1120');
  grad.addColorStop(0.45, '#1E1B4B');
  grad.addColorStop(1, '#083344');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const g1 = ctx.createRadialGradient(w * 0.2, h * 0.3, 10, w * 0.2, h * 0.3, w * 0.5);
  g1.addColorStop(0, `${accent}44`);
  g1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, w, h);

  const g2 = ctx.createRadialGradient(w * 0.85, h * 0.78, 10, w * 0.85, h * 0.78, w * 0.55);
  g2.addColorStop(0, `${secondary}3E`);
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, w, h);

  // Subtle diagonal technical stripes
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = Math.max(1, h * 0.004);
  for (let i = -h; i < w + h; i += Math.max(22, Math.round(w / 18))) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i - h * 0.45, h);
    ctx.stroke();
  }
}

function drawPrismBarsBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  accent: string,
  secondary: string
): void {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#090D16');
  grad.addColorStop(0.55, '#172554');
  grad.addColorStop(1, '#2C1108');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 6; i++) {
    const x = (i / 6) * w;
    ctx.fillStyle = i % 2 === 0 ? `${accent}18` : `${secondary}20`;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + w * 0.09, 0);
    ctx.lineTo(x + w * 0.02, h);
    ctx.lineTo(x - w * 0.07, h);
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * Renders a template's built-in background artwork when no Background input is assigned.
 */
export function drawTemplateBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  template: VirtualSetTemplateDefinition
): void {
  const style: VirtualSetBackdropStyle = template.backdropStyle;
  if (style === 'multi-diamond') {
    drawDiamondBackdrop(ctx, w, h, template.accentColor, template.secondaryColor);
  } else if (style === 'slate-grid') {
    drawSlateGridBackdrop(ctx, w, h, template.accentColor);
  } else if (style === 'studio-horizon') {
    drawHorizonBackdrop(ctx, w, h, template.accentColor);
  } else if (style === 'cobalt-mesh') {
    drawCobaltMeshBackdrop(ctx, w, h, template.accentColor, template.secondaryColor);
  } else {
    drawPrismBarsBackdrop(ctx, w, h, template.accentColor, template.secondaryColor);
  }
}

/**
 * Renders the clean placeholder graphic ("1", "2", ...) shown inside unassigned boxes.
 */
export function drawBoxPlaceholder(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  boxNumber: number,
  borderColor: string
): void {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);

  // Subtle corner shading so empty box frames feel crisp and intentional
  const shade = ctx.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, 'rgba(15, 23, 42, 0.02)');
  shade.addColorStop(1, 'rgba(15, 23, 42, 0.08)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);

  const fontSize = Math.round(Math.min(w, h) * 0.68);
  ctx.fillStyle = borderColor || '#22C55E';
  ctx.font = `700 ${fontSize}px "Inter", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(boxNumber), w * 0.5, h * 0.53);
}

/**
 * Renders a broadcast "NO SIGNAL" diagnostic card when an assigned source drops or fails.
 */
export function drawNoSignalCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  label: string
): void {
  ctx.fillStyle = '#0B1220';
  ctx.fillRect(0, 0, w, h);

  // Diagonal caution stripes along top and bottom bands
  const bandH = Math.max(8, Math.round(h * 0.08));
  ctx.save();
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(0, 0, w, bandH);
  ctx.fillRect(0, h - bandH, w, bandH);
  ctx.fillStyle = 'rgba(239, 68, 68, 0.55)';
  const stripeW = Math.max(12, Math.round(w * 0.05));
  for (let x = -bandH; x < w + bandH; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + stripeW, 0);
    ctx.lineTo(x + stripeW - bandH, bandH);
    ctx.lineTo(x - bandH, bandH);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, h - bandH);
    ctx.lineTo(x + stripeW, h - bandH);
    ctx.lineTo(x + stripeW - bandH, h);
    ctx.lineTo(x - bandH, h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(239, 68, 68, 0.65)';
  ctx.lineWidth = Math.max(2, h * 0.01);
  ctx.strokeRect(w * 0.04, h * 0.14, w * 0.92, h * 0.72);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F87171';
  ctx.font = `700 ${Math.max(12, Math.round(h * 0.16))}px "Inter", system-ui, sans-serif`;
  ctx.fillText('NO SIGNAL', w * 0.5, h * 0.45);

  ctx.fillStyle = '#94A3B8';
  ctx.font = `500 ${Math.max(9, Math.round(h * 0.075))}px "Inter", system-ui, sans-serif`;
  ctx.fillText(label.slice(0, 32), w * 0.5, h * 0.64);
}

/**
 * Renders transparent-center framing borders on top of all visible box layers.
 */
export function drawTemplateBordersOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  layers: readonly VirtualSetLayer[],
  borderColor: string,
  borderWidthPct: number
): void {
  ctx.clearRect(0, 0, w, h);
  const strokePx = Math.max(2, Math.round(Math.min(w, h) * borderWidthPct * 1.4));

  for (const layer of layers) {
    if (layer.kind !== 'box' || !layer.visible) continue;
    const x = layer.rect.x * w;
    const y = layer.rect.y * h;
    const bw = layer.rect.w * w;
    const bh = layer.rect.h * h;

    // Subtle dark outer drop edge
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.lineWidth = strokePx + 2;
    ctx.strokeRect(x, y, bw, bh);

    // Crisp colored box frame
    ctx.strokeStyle = borderColor || '#22C55E';
    ctx.lineWidth = strokePx;
    ctx.strokeRect(x + strokePx * 0.25, y + strokePx * 0.25, bw - strokePx * 0.5, bh - strokePx * 0.5);

    // Fine inner white rim highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + strokePx * 0.75, y + strokePx * 0.75, bw - strokePx * 1.5, bh - strokePx * 1.5);
    ctx.restore();
  }
}

/**
 * Draws a crisp static thumbnail of a layout template onto a 2D canvas
 * for the Add Input template picker grid.
 */
export function renderTemplateThumbnail(
  canvas: HTMLCanvasElement,
  template: VirtualSetTemplateDefinition
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  drawTemplateBackdrop(ctx, w, h, template);

  for (const layer of template.layers) {
    if (layer.kind !== 'box' || !layer.visible) continue;
    const x = layer.rect.x * w;
    const y = layer.rect.y * h;
    const bw = layer.rect.w * w;
    const bh = layer.rect.h * h;

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, bw, bh);
    ctx.clip();
    ctx.translate(x, y);
    drawBoxPlaceholder(ctx, bw, bh, layer.boxNumber ?? 1, template.borderColor);
    ctx.restore();
  }

  // Draw borders slightly lighter on thumbnails
  const strokePx = Math.max(1.5, Math.round(Math.min(w, h) * 0.018));
  for (const layer of template.layers) {
    if (layer.kind !== 'box' || !layer.visible) continue;
    ctx.strokeStyle = template.borderColor;
    ctx.lineWidth = strokePx;
    ctx.strokeRect(
      layer.rect.x * w,
      layer.rect.y * h,
      layer.rect.w * w,
      layer.rect.h * h
    );
  }
}
