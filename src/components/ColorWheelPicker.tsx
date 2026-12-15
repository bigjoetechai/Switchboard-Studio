import React, { useCallback, useEffect, useRef, useState } from 'react';

interface ColorWheelPickerProps {
  value: string;
  onChange: (hex: string) => void;
  size?: number;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex.slice(1) : '2563EB';
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (c: number) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const c = v * s;
  const hh = ((h % 360) + 360) % 360 / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hh < 1) [r1, g1, b1] = [c, x, 0];
  else if (hh < 2) [r1, g1, b1] = [x, c, 0];
  else if (hh < 3) [r1, g1, b1] = [0, c, x];
  else if (hh < 4) [r1, g1, b1] = [0, x, c];
  else if (hh < 5) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  const m = v - c;
  return {
    r: (r1 + m) * 255,
    g: (g1 + m) * 255,
    b: (b1 + m) * 255,
  };
}

export const ColorWheelPicker: React.FC<ColorWheelPickerProps> = ({
  value,
  onChange,
  size = 152,
}) => {
  const wheelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingWheelRef = useRef(false);
  const lastEmittedHexRef = useRef<string | null>(null);

  const initialHsv = (() => {
    const { r, g, b } = hexToRgb(value);
    return rgbToHsv(r, g, b);
  })();

  const [hue, setHue] = useState<number>(initialHsv.h);
  const [sat, setSat] = useState<number>(initialHsv.s);
  const [val, setVal] = useState<number>(initialHsv.v);
  const [hexDraft, setHexDraft] = useState<string>(value.toUpperCase());

  // Sync external color updates (e.g., preset swatch clicked) without clobbering active wheel drag
  useEffect(() => {
    const clean = /^#[0-9A-Fa-f]{6}$/.test(value) ? value.toUpperCase() : '#2563EB';
    if (lastEmittedHexRef.current === clean) {
      return;
    }
    setHexDraft(clean);
    const { r, g, b } = hexToRgb(clean);
    const next = rgbToHsv(r, g, b);
    setHue(next.h);
    setSat(next.s);
    setVal(next.v);
  }, [value]);

  // Draw the circular HSV color wheel on canvas (brightness-modulated by `val`)
  useEffect(() => {
    const canvas = wheelCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const radius = size / 2;
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - radius + 0.5;
        const dy = y - radius + 0.5;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const idx = (y * size + x) * 4;
        if (dist <= radius - 1) {
          let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
          if (angle < 0) angle += 360;
          const s = clamp(dist / (radius - 1), 0, 1);
          const { r, g, b } = hsvToRgb(angle, s, val);
          // Smooth anti-aliased edge
          const edgeAlpha = dist > radius - 2 ? clamp((radius - 1 - dist + 1) * 255, 0, 255) : 255;
          data[idx] = Math.round(r);
          data[idx + 1] = Math.round(g);
          data[idx + 2] = Math.round(b);
          data[idx + 3] = Math.round(edgeAlpha);
        } else {
          data[idx + 3] = 0;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [size, val]);

  const pickWheelAt = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = wheelCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const radius = rect.width / 2;
      const dx = clientX - rect.left - radius;
      const dy = clientY - rect.top - radius;
      const dist = Math.sqrt(dx * dx + dy * dy);
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (angle < 0) angle += 360;
      const nextSat = clamp(dist / Math.max(1, radius - 1), 0, 1);
      const nextVal = val < 0.08 ? 0.85 : val;
      setHue(angle);
      setSat(nextSat);
      if (nextVal !== val) setVal(nextVal);
      const { r, g, b } = hsvToRgb(angle, nextSat, nextVal);
      const hex = rgbToHex(r, g, b);
      lastEmittedHexRef.current = hex;
      setHexDraft(hex);
      onChange(hex);
    },
    [val, onChange]
  );

  const handleBrightnessChange = (nextVal: number) => {
    const clamped = clamp(nextVal, 0, 1);
    setVal(clamped);
    const { r, g, b } = hsvToRgb(hue, sat, clamped);
    const hex = rgbToHex(r, g, b);
    lastEmittedHexRef.current = hex;
    setHexDraft(hex);
    onChange(hex);
  };

  const markerRadius = (size / 2 - 2) * sat;
  const markerRad = (hue * Math.PI) / 180;
  const markerX = size / 2 + Math.cos(markerRad) * markerRadius;
  const markerY = size / 2 + Math.sin(markerRad) * markerRadius;

  const fullBrightRgb = hsvToRgb(hue, sat, 1);
  const fullBrightHex = rgbToHex(fullBrightRgb.r, fullBrightRgb.g, fullBrightRgb.b);
  const currentRgb = hsvToRgb(hue, sat, val);
  const currentHex = rgbToHex(currentRgb.r, currentRgb.g, currentRgb.b);

  return (
    <div className="flex flex-col items-center gap-2 select-none">
      {/* Interactive Circular Color Wheel */}
      <div
        className="relative rounded-full shadow-[inset_0_0_0_1px_rgba(255,255,255,0.18),0_4px_14px_rgba(0,0,0,0.55)] cursor-crosshair touch-none"
        style={{ width: size, height: size }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          draggingWheelRef.current = true;
          pickWheelAt(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingWheelRef.current) return;
          pickWheelAt(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          draggingWheelRef.current = false;
        }}
        onPointerCancel={() => {
          draggingWheelRef.current = false;
        }}
      >
        <canvas
          ref={wheelCanvasRef}
          width={size}
          height={size}
          className="block w-full h-full rounded-full"
        />
        <div
          style={{
            left: markerX,
            top: markerY,
            backgroundColor: currentHex,
          }}
          className="absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.85),0_2px_6px_rgba(0,0,0,0.75)] pointer-events-none"
        />
      </div>

      {/* Brightness / Value Slider */}
      <div className="w-full flex items-center gap-1.5">
        <span className="text-[9.5px] text-zinc-400 uppercase tracking-wider shrink-0">Lum</span>
        <div
          className="relative flex-1 h-3 rounded-full border border-white/15 overflow-hidden"
          style={{
            background: `linear-gradient(to right, #000000, ${fullBrightHex})`,
          }}
        >
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(val * 100)}
            onChange={(e) => handleBrightnessChange(Number(e.target.value) / 100)}
            aria-label="Color brightness"
            className="w-full h-full opacity-0 cursor-pointer"
          />
          <div
            style={{ left: `calc(${Math.round(val * 100)}% - 5px)` }}
            className="absolute top-0 bottom-0 w-2.5 rounded-full bg-white border border-zinc-950 shadow pointer-events-none"
          />
        </div>
      </div>

      {/* Live Preview Swatch + Hex Input */}
      <div className="w-full flex items-center gap-1.5">
        <span
          style={{ backgroundColor: currentHex }}
          className="w-6 h-6 rounded border border-white/25 shrink-0 shadow-inner"
        />
        <input
          type="text"
          maxLength={7}
          value={hexDraft}
          onChange={(e) => {
            const raw = e.target.value.toUpperCase();
            setHexDraft(raw);
            if (/^#[0-9A-F]{6}$/.test(raw)) {
              onChange(raw);
            }
          }}
          onBlur={() => {
            if (!/^#[0-9A-F]{6}$/.test(hexDraft)) {
              setHexDraft(currentHex);
            }
          }}
          aria-label="Hex color code"
          className="flex-1 min-w-0 px-2 py-1 text-[11px] font-mono-tabular bg-studio-bg border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
        />
      </div>
    </div>
  );
};
