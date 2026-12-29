import {
  BroadcastInput,
  VirtualSetCameraPreset,
  VirtualSetConfig,
  VirtualSetPresetId,
} from '../types/broadcast';

export interface VirtualSetPresetMeta {
  id: VirtualSetPresetId;
  name: string;
  description: string;
  defaultAccent: string;
  defaultWallTint: string;
  defaultDeskColor: string;
  supportsTalentB: boolean;
  supportsScreen: boolean;
}

export const VIRTUAL_SET_PRESETS: VirtualSetPresetMeta[] = [
  {
    id: 'news-desk',
    name: 'News Desk Studio',
    description: 'Curved newsroom LED wall, skyline backdrop, reflective floor & illuminated anchor desk.',
    defaultAccent: '#0EA5E9',
    defaultWallTint: '#0F172A',
    defaultDeskColor: '#1E293B',
    supportsTalentB: true,
    supportsScreen: true,
  },
  {
    id: 'talk-show',
    name: 'Modern Talk Show',
    description: 'Warm architectural lounge with wood slats, panoramic window, wall screen & glass table.',
    defaultAccent: '#F59E0B',
    defaultWallTint: '#231A14',
    defaultDeskColor: '#3B2C22',
    supportsTalentB: true,
    supportsScreen: true,
  },
  {
    id: 'worship-stage',
    name: 'Broadcast / Worship Stage',
    description: 'Wide panoramic LED wall, overhead truss lighting beams, stage haze & elevated riser.',
    defaultAccent: '#8B5CF6',
    defaultWallTint: '#111022',
    defaultDeskColor: '#1C1A33',
    supportsTalentB: true,
    supportsScreen: true,
  },
  {
    id: 'sports-panel',
    name: 'Sports Analytics Panel',
    description: 'Dynamic angled studio architecture, stadium horizon glow, big board & panel desk.',
    defaultAccent: '#EF4444',
    defaultWallTint: '#111827',
    defaultDeskColor: '#1F2937',
    supportsTalentB: true,
    supportsScreen: true,
  },
  {
    id: 'dual-anchor',
    name: 'Dual Anchor Split Desk',
    description: 'Symmetrical two-talent desk flanking a center graphic LED column.',
    defaultAccent: '#10B981',
    defaultWallTint: '#0B1622',
    defaultDeskColor: '#172536',
    supportsTalentB: true,
    supportsScreen: true,
  },
];

export const VIRTUAL_SET_CAMERA_PRESETS: Record<
  VirtualSetCameraPreset,
  { label: string; zoom: number; panX: number; panY: number }
> = {
  wide: { label: 'Wide', zoom: 1.0, panX: 0, panY: 0 },
  center: { label: 'Center', zoom: 1.24, panX: 0, panY: -0.04 },
  left: { label: 'Talent A', zoom: 1.38, panX: -0.26, panY: -0.02 },
  right: { label: 'Talent B', zoom: 1.38, panX: 0.26, panY: -0.02 },
  closeup: { label: 'Screen', zoom: 1.48, panX: 0, panY: -0.14 },
};

export function createDefaultVirtualSetConfig(
  presetId: VirtualSetPresetId = 'news-desk',
  existingInputs: BroadcastInput[] = []
): VirtualSetConfig {
  const meta =
    VIRTUAL_SET_PRESETS.find((p) => p.id === presetId) || VIRTUAL_SET_PRESETS[0];
  return {
    presetId: meta.id,
    accentColor: meta.defaultAccent,
    wallTint: meta.defaultWallTint,
    deskColor: meta.defaultDeskColor,
    reflectionIntensity: 0.42,
    cameraPreset: 'wide',
    zoom: 1.0,
    panX: 0,
    panY: 0,
    showDesk: true,
    showLights: true,
    backgroundInputId: null,
    screenInputId: existingInputs[1]?.id ?? null,
    talentAInputId: existingInputs[0]?.id ?? null,
    talentBInputId: null,
    talentScale: 1.0,
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#0EA5E9').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return [14, 165, 233];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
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

function drawCitySkyline(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  accent: string,
  timeMs: number
) {
  const horizonY = h * 0.62;
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, '#040814');
  sky.addColorStop(0.65, '#0B1730');
  sky.addColorStop(1, rgba(accent, 0.32));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizonY);

  // Subtle ambient stars / bokeh
  for (let i = 0; i < 18; i++) {
    const sx = ((i * 197.3) % 100) / 100 * w;
    const sy = ((i * 83.7) % 42) / 100 * h;
    const pulse = 0.25 + 0.15 * Math.sin(timeMs * 0.001 + i);
    ctx.fillStyle = `rgba(226, 232, 240, ${pulse})`;
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(1, h * 0.0022), 0, Math.PI * 2);
    ctx.fill();
  }

  // Deterministic skyline towers
  const buildings = 22;
  for (let i = 0; i < buildings; i++) {
    const bw = w / buildings;
    const bx = i * bw;
    const seed = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    const bh = h * (0.11 + seed * 0.31);
    const by = horizonY - bh;
    ctx.fillStyle = i % 2 === 0 ? '#070D1D' : '#0B142B';
    ctx.fillRect(bx - 1, by, bw + 2, bh + h * 0.04);

    // Lit windows
    const rows = Math.max(2, Math.floor(bh / (h * 0.024)));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < 3; c++) {
        const wSeed = Math.abs(Math.sin((i + 1) * 31.7 + r * 7.3 + c * 17.1)) % 1;
        if (wSeed > 0.62) {
          ctx.fillStyle =
            wSeed > 0.88 ? rgba(accent, 0.72) : 'rgba(253, 224, 71, 0.48)';
          ctx.fillRect(
            bx + bw * (0.18 + c * 0.26),
            by + h * 0.015 + r * (h * 0.021),
            bw * 0.14,
            h * 0.009
          );
        }
      }
    }
  }
}

function drawStudioFloor(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  floorY: number,
  accent: string,
  reflection: number
) {
  const floorGrad = ctx.createLinearGradient(0, floorY, 0, h);
  floorGrad.addColorStop(0, '#0D1322');
  floorGrad.addColorStop(0.35, '#070B14');
  floorGrad.addColorStop(1, '#030509');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorY, w, h - floorY);

  // Subtle reflection glow pool
  if (reflection > 0.02) {
    const glow = ctx.createRadialGradient(
      w * 0.5,
      floorY + (h - floorY) * 0.05,
      w * 0.04,
      w * 0.5,
      floorY + (h - floorY) * 0.25,
      w * 0.52
    );
    glow.addColorStop(0, rgba(accent, 0.28 * reflection));
    glow.addColorStop(0.55, rgba(accent, 0.08 * reflection));
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, floorY, w, h - floorY);
  }

  // Perspective floor seam lines
  ctx.strokeStyle = rgba(accent, 0.14 + 0.12 * reflection);
  ctx.lineWidth = Math.max(1, h * 0.0018);
  const vanishX = w * 0.5;
  const vanishY = floorY - h * 0.18;
  for (let i = -6; i <= 6; i++) {
    const bottomX = w * 0.5 + i * w * 0.14;
    ctx.beginPath();
    ctx.moveTo(vanishX + (bottomX - vanishX) * 0.36, floorY);
    ctx.lineTo(bottomX, h);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, floorY);
  ctx.lineTo(w, floorY);
  ctx.stroke();
  void vanishY;
}

function drawStudioLightBeams(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  accent: string,
  timeMs: number,
  count: number
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < count; i++) {
    const frac = count === 1 ? 0.5 : (i + 0.5) / count;
    const x = w * (0.1 + frac * 0.8);
    const sway = Math.sin(timeMs * 0.0005 + i * 1.9) * w * 0.055;
    const beamGrad = ctx.createLinearGradient(x, 0, x + sway, h * 0.72);
    beamGrad.addColorStop(0, rgba(accent, 0.24));
    beamGrad.addColorStop(0.65, rgba(accent, 0.06));
    beamGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.012, 0);
    ctx.lineTo(x + w * 0.012, 0);
    ctx.lineTo(x + sway + w * 0.095, h * 0.75);
    ctx.lineTo(x + sway - w * 0.095, h * 0.75);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawSlotInput(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  slotW: number,
  slotH: number,
  inputId: string | null,
  renderChild: (targetCtx: CanvasRenderingContext2D, cw: number, ch: number, inputId: string) => void,
  radius: number,
  fallback?: () => void
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, slotW, slotH, radius);
  ctx.clip();
  ctx.translate(x, y);
  if (inputId) {
    renderChild(ctx, slotW, slotH, inputId);
  } else if (fallback) {
    ctx.translate(-x, -y);
    fallback();
  }
  ctx.restore();
}

function drawScreenFrame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sw: number,
  sh: number,
  accent: string,
  radius: number
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, sw, sh, radius);
  ctx.strokeStyle = rgba(accent, 0.85);
  ctx.lineWidth = Math.max(2, sh * 0.012);
  ctx.stroke();

  // Outer bezel highlight
  drawRoundedRect(ctx, x - 3, y - 3, sw + 6, sh + 6, radius + 3);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = Math.max(1, sh * 0.005);
  ctx.stroke();
  ctx.restore();
}

function drawAnchorDesk(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  deskColor: string,
  accent: string,
  style: VirtualSetPresetId
) {
  const deskY = style === 'talk-show' ? h * 0.77 : h * 0.7;
  const deskW = style === 'talk-show' ? w * 0.48 : style === 'dual-anchor' ? w * 0.8 : w * 0.68;
  const deskX = (w - deskW) / 2;
  const deskH = h - deskY;

  if (style === 'talk-show') {
    // Low modern glass coffee table
    ctx.save();
    ctx.fillStyle = rgba(deskColor, 0.86);
    drawRoundedRect(ctx, deskX, deskY, deskW, h * 0.032, h * 0.014);
    ctx.fill();
    ctx.strokeStyle = rgba(accent, 0.65);
    ctx.lineWidth = Math.max(1.5, h * 0.003);
    ctx.stroke();

    // Brushed metal legs
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(deskX + deskW * 0.14, deskY + h * 0.03, deskW * 0.035, h * 0.12);
    ctx.fillRect(deskX + deskW * 0.825, deskY + h * 0.03, deskW * 0.035, h * 0.12);
    ctx.restore();
    return;
  }

  // Glossy curved tabletop
  ctx.save();
  const topGrad = ctx.createLinearGradient(0, deskY - h * 0.025, 0, deskY + h * 0.03);
  topGrad.addColorStop(0, 'rgba(248, 250, 252, 0.24)');
  topGrad.addColorStop(0.5, deskColor);
  topGrad.addColorStop(1, '#070B14');
  ctx.fillStyle = topGrad;
  ctx.beginPath();
  ctx.moveTo(deskX + deskW * 0.04, deskY - h * 0.018);
  ctx.quadraticCurveTo(w * 0.5, deskY - h * 0.042, deskX + deskW * 0.96, deskY - h * 0.018);
  ctx.lineTo(deskX + deskW, deskY + h * 0.022);
  ctx.quadraticCurveTo(w * 0.5, deskY + h * 0.044, deskX, deskY + h * 0.022);
  ctx.closePath();
  ctx.fill();

  // Front fascia panel
  const fasciaGrad = ctx.createLinearGradient(deskX, deskY, deskX, h);
  fasciaGrad.addColorStop(0, deskColor);
  fasciaGrad.addColorStop(0.55, '#0B1220');
  fasciaGrad.addColorStop(1, '#04070E');
  ctx.fillStyle = fasciaGrad;
  ctx.beginPath();
  ctx.moveTo(deskX + deskW * 0.02, deskY + h * 0.02);
  ctx.quadraticCurveTo(w * 0.5, deskY + h * 0.042, deskX + deskW * 0.98, deskY + h * 0.02);
  ctx.lineTo(deskX + deskW * 0.94, h);
  ctx.lineTo(deskX + deskW * 0.06, h);
  ctx.closePath();
  ctx.fill();

  // Illuminated LED accent strip
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(2.5, h * 0.008);
  ctx.shadowColor = accent;
  ctx.shadowBlur = Math.max(8, h * 0.024);
  ctx.beginPath();
  ctx.moveTo(deskX + deskW * 0.04, deskY + h * 0.055);
  ctx.quadraticCurveTo(
    w * 0.5,
    deskY + h * 0.075,
    deskX + deskW * 0.96,
    deskY + h * 0.055
  );
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Lower architectural rib trim
  ctx.strokeStyle = rgba(accent, 0.36);
  ctx.lineWidth = Math.max(1.5, h * 0.003);
  ctx.beginPath();
  ctx.moveTo(deskX + deskW * 0.08, deskY + deskH * 0.52);
  ctx.quadraticCurveTo(
    w * 0.5,
    deskY + deskH * 0.58,
    deskX + deskW * 0.92,
    deskY + deskH * 0.52
  );
  ctx.stroke();

  // Subtle top glass edge line
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = Math.max(1, h * 0.0022);
  ctx.beginPath();
  ctx.moveTo(deskX + deskW * 0.04, deskY - h * 0.017);
  ctx.quadraticCurveTo(w * 0.5, deskY - h * 0.04, deskX + deskW * 0.96, deskY - h * 0.017);
  ctx.stroke();

  ctx.restore();
}

export function renderVirtualSetToContext(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: VirtualSetConfig,
  timeMs: number,
  renderChild: (targetCtx: CanvasRenderingContext2D, cw: number, ch: number, inputId: string) => void
) {
  const accent = cfg.accentColor || '#0EA5E9';
  const wallTint = cfg.wallTint || '#0F172A';
  const deskColor = cfg.deskColor || '#1E293B';
  const reflection = Math.max(0, Math.min(1, cfg.reflectionIntensity ?? 0.42));
  const zoom = Math.max(1, Math.min(2.2, cfg.zoom || 1));
  const panX = Math.max(-1, Math.min(1, cfg.panX || 0));
  const panY = Math.max(-1, Math.min(1, cfg.panY || 0));
  const talentScale = Math.max(0.6, Math.min(1.5, cfg.talentScale || 1));

  ctx.save();
  // Apply virtual camera PTZ (zoom + pan)
  ctx.translate(w * 0.5, h * 0.5);
  ctx.scale(zoom, zoom);
  ctx.translate(-w * 0.5 - panX * w * 0.25, -h * 0.5 - panY * h * 0.22);

  // Base wall backdrop
  const wallGrad = ctx.createLinearGradient(0, 0, 0, h * 0.72);
  wallGrad.addColorStop(0, '#040710');
  wallGrad.addColorStop(0.5, wallTint);
  wallGrad.addColorStop(1, '#090D18');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(-w * 0.2, -h * 0.2, w * 1.4, h * 1.4);

  // Background window / skyline layer
  if (cfg.backgroundInputId) {
    drawSlotInput(ctx, 0, 0, w, h * 0.64, cfg.backgroundInputId, renderChild, 0);
    // Atmospheric glass dim so foreground pops
    ctx.fillStyle = rgba(wallTint, 0.28);
    ctx.fillRect(0, 0, w, h * 0.64);
  } else if (cfg.presetId === 'news-desk' || cfg.presetId === 'dual-anchor') {
    drawCitySkyline(ctx, w, h, accent, timeMs);
  } else if (cfg.presetId === 'talk-show') {
    // Warm architectural wood-slat panels
    const slatCount = 34;
    for (let i = 0; i < slatCount; i++) {
      const sx = (i / slatCount) * w;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(120, 74, 42, 0.22)' : 'rgba(20, 14, 10, 0.45)';
      ctx.fillRect(sx, 0, w / slatCount - 1, h * 0.66);
    }
    // Warm side sconce glows
    for (const gx of [w * 0.14, w * 0.86]) {
      const sconce = ctx.createRadialGradient(gx, h * 0.34, 4, gx, h * 0.34, h * 0.26);
      sconce.addColorStop(0, rgba(accent, 0.42));
      sconce.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sconce;
      ctx.fillRect(gx - h * 0.28, 0, h * 0.56, h * 0.66);
    }
  } else if (cfg.presetId === 'sports-panel') {
    // Kinetic angled diagonal panels
    for (let i = -2; i < 8; i++) {
      ctx.fillStyle = i % 2 === 0 ? rgba(accent, 0.14) : 'rgba(15, 23, 42, 0.62)';
      ctx.beginPath();
      ctx.moveTo(i * w * 0.18, 0);
      ctx.lineTo(i * w * 0.18 + w * 0.11, 0);
      ctx.lineTo(i * w * 0.18 - w * 0.04, h * 0.68);
      ctx.lineTo(i * w * 0.18 - w * 0.15, h * 0.68);
      ctx.closePath();
      ctx.fill();
    }
  } else if (cfg.presetId === 'worship-stage') {
    // Subtle dark acoustic stage wall + radial horizon wash
    const wash = ctx.createRadialGradient(w * 0.5, h * 0.44, w * 0.08, w * 0.5, h * 0.44, w * 0.62);
    wash.addColorStop(0, rgba(accent, 0.35));
    wash.addColorStop(0.55, rgba(wallTint, 0.8));
    wash.addColorStop(1, '#04050C');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, w, h * 0.68);

    // Overhead truss bar
    ctx.fillStyle = '#090D16';
    ctx.fillRect(0, h * 0.045, w, h * 0.025);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, h * 0.045, w, h * 0.025);
  }

  // Stage / studio lighting beams
  if (cfg.showLights) {
    drawStudioLightBeams(
      ctx,
      w,
      h,
      accent,
      timeMs,
      cfg.presetId === 'worship-stage' ? 6 : cfg.presetId === 'sports-panel' ? 4 : 3
    );
  }

  // Reflective studio floor
  const floorY = cfg.presetId === 'talk-show' ? h * 0.66 : h * 0.63;
  drawStudioFloor(ctx, w, h, floorY, accent, reflection);

  // Studio curved LED screen / wall monitor slot
  const screenRect =
    cfg.presetId === 'worship-stage'
      ? { x: w * 0.12, y: h * 0.11, w: w * 0.76, h: h * 0.43, r: h * 0.015 }
      : cfg.presetId === 'sports-panel'
      ? { x: w * 0.24, y: h * 0.1, w: w * 0.52, h: h * 0.34, r: h * 0.012 }
      : cfg.presetId === 'dual-anchor'
      ? { x: w * 0.35, y: h * 0.12, w: w * 0.3, h: h * 0.4, r: h * 0.012 }
      : cfg.presetId === 'talk-show'
      ? { x: w * 0.29, y: h * 0.12, w: w * 0.42, h: h * 0.32, r: h * 0.012 }
      : { x: w * 0.27, y: h * 0.12, w: w * 0.46, h: h * 0.31, r: h * 0.012 };

  drawSlotInput(
    ctx,
    screenRect.x,
    screenRect.y,
    screenRect.w,
    screenRect.h,
    cfg.screenInputId,
    renderChild,
    screenRect.r,
    () => {
      // Built-in graphic LED wall default when no screen input assigned
      const ledGrad = ctx.createLinearGradient(
        screenRect.x,
        screenRect.y,
        screenRect.x + screenRect.w,
        screenRect.y + screenRect.h
      );
      ledGrad.addColorStop(0, '#071022');
      ledGrad.addColorStop(0.5, rgba(accent, 0.45));
      ledGrad.addColorStop(1, '#070E1C');
      ctx.fillStyle = ledGrad;
      ctx.fillRect(screenRect.x, screenRect.y, screenRect.w, screenRect.h);

      // Subtle LED scanlines
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let ly = screenRect.y + 8; ly < screenRect.y + screenRect.h; ly += Math.max(6, h * 0.018)) {
        ctx.beginPath();
        ctx.moveTo(screenRect.x, ly);
        ctx.lineTo(screenRect.x + screenRect.w, ly);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.round(h * 0.036)}px "Inter", sans-serif`;
      const meta = VIRTUAL_SET_PRESETS.find((p) => p.id === cfg.presetId);
      ctx.fillText(
        (meta?.name || 'VIRTUAL STUDIO').toUpperCase(),
        screenRect.x + screenRect.w / 2,
        screenRect.y + screenRect.h * 0.46
      );
      ctx.fillStyle = 'rgba(226, 232, 240, 0.66)';
      ctx.font = `600 ${Math.round(h * 0.019)}px "Inter", sans-serif`;
      ctx.fillText(
        'ASSIGN SCREEN INPUT IN LAYERS',
        screenRect.x + screenRect.w / 2,
        screenRect.y + screenRect.h * 0.6
      );
    }
  );
  drawScreenFrame(ctx, screenRect.x, screenRect.y, screenRect.w, screenRect.h, accent, screenRect.r);

  // Subtle architectural wing pillars framing the set
  ctx.fillStyle = rgba(deskColor, 0.82);
  ctx.fillRect(w * 0.03, 0, w * 0.038, floorY);
  ctx.fillRect(w * 0.932, 0, w * 0.038, floorY);
  ctx.fillStyle = rgba(accent, 0.65);
  ctx.fillRect(w * 0.068, 0, Math.max(2, w * 0.003), floorY);
  ctx.fillRect(w * 0.929, 0, Math.max(2, w * 0.003), floorY);

  // Talent slots (drawn behind desk so keyed/pip presenters sit naturally in the set)
  const drawTalent = (inputId: string | null, cx: number, cy: number, tw: number, th: number) => {
    if (!inputId) return;
    const scaledW = tw * talentScale;
    const scaledH = th * talentScale;
    const tx = cx - scaledW / 2;
    const ty = cy - scaledH / 2;
    drawSlotInput(ctx, tx, ty, scaledW, scaledH, inputId, renderChild, h * 0.014);
  };

  if (cfg.talentAInputId && cfg.talentBInputId) {
    if (cfg.presetId === 'dual-anchor') {
      drawTalent(cfg.talentAInputId, w * 0.21, h * 0.56, w * 0.28, h * 0.54);
      drawTalent(cfg.talentBInputId, w * 0.79, h * 0.56, w * 0.28, h * 0.54);
    } else {
      drawTalent(cfg.talentAInputId, w * 0.34, h * 0.58, w * 0.29, h * 0.52);
      drawTalent(cfg.talentBInputId, w * 0.66, h * 0.58, w * 0.29, h * 0.52);
    }
  } else if (cfg.talentAInputId) {
    const cx = cfg.presetId === 'dual-anchor' ? w * 0.21 : w * 0.5;
    drawTalent(cfg.talentAInputId, cx, h * 0.56, w * 0.42, h * 0.6);
  } else if (cfg.talentBInputId) {
    drawTalent(cfg.talentBInputId, w * 0.79, h * 0.56, w * 0.42, h * 0.6);
  }

  // Foreground anchor desk / lounge table
  if (cfg.showDesk) {
    drawAnchorDesk(ctx, w, h, deskColor, accent, cfg.presetId);
  }

  // Soft studio vignette
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.28, w * 0.5, h * 0.5, w * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  ctx.restore();
}
