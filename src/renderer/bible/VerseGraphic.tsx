import React, { useMemo } from 'react';

export type VerseGraphicLayout = 'full-screen' | 'lower-third';

export interface VerseGraphicStyle {
  layout: VerseGraphicLayout;
  fontSize: number; // base px (auto-shrinks if text overflows)
  fontFamily: string;
  textColor: string;
  bgColor: string;
  bgOpacity: number; // 0..1
  accentColor: string;
  fadeMs: number;
  showCopyright: boolean;
  autoShrink: boolean;
}

export interface VerseGraphicProps {
  /** Pre-sanitized HTML from bibImporter.ts (allowlisted .woj, .indent, i, br.para, sup.fn). */
  html: string;
  /** Plain text used to calculate auto-shrink fit cleanly. */
  text: string;
  /** Reference label such as "Yohane 3:16 · AKNA". */
  reference: string;
  /** Optional copyright line from meta.copyright. */
  copyright?: string;
  /** Controls fade in/out visibility. */
  visible?: boolean;
  /** Slide badge e.g. 1 / 3 when long verses are split across slides. */
  slideIndex?: number;
  totalSlides?: number;
  style: VerseGraphicStyle;
  className?: string;
}

function hexToRgba(hex: string, opacity: number): string {
  const clean = String(hex || '#090c13').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (!Number.isFinite(num) || full.length !== 6) {
    return `rgba(9, 12, 19, ${Math.max(0, Math.min(1, opacity))})`;
  }
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, opacity))})`;
}

/**
 * Compute an auto-shrunk font size so long verses always stay legible inside the slide frame.
 */
function computeFitFontSize(textLength: number, baseSize: number, layout: VerseGraphicLayout, autoShrink: boolean): number {
  if (!autoShrink) return baseSize;
  const threshold = layout === 'full-screen' ? 140 : 125;
  if (textLength <= threshold) return baseSize;
  const ratio = Math.sqrt(threshold / textLength);
  return Math.max(layout === 'full-screen' ? 13 : 11, Math.round(baseSize * Math.max(0.54, ratio)));
}

/**
 * Renders sanitized Bible Show (.bib) verse HTML in either full-screen or lower-third layout.
 * Uses UTF-8 fallback fonts supporting Twi characters (ɔ, ɛ, Ɔ, Ɛ).
 */
export const VerseGraphic: React.FC<VerseGraphicProps> = ({
  html,
  text,
  reference,
  copyright,
  visible = true,
  slideIndex = 0,
  totalSlides = 1,
  style,
  className = '',
}) => {
  const bgRgba = useMemo(() => hexToRgba(style.bgColor, style.bgOpacity), [style.bgColor, style.bgOpacity]);
  const fittedFontSize = useMemo(
    () => computeFitFontSize(text.length, style.fontSize, style.layout, style.autoShrink),
    [text.length, style.fontSize, style.layout, style.autoShrink]
  );

  const fontStack = style.fontFamily
    ? `"${style.fontFamily}", "Noto Sans", "Inter", "Segoe UI", "DejaVu Sans", system-ui, sans-serif`
    : '"Inter", "Noto Sans", "Segoe UI", "DejaVu Sans", system-ui, sans-serif';

  const containerStyle = {
    '--vg-fade-ms': `${Math.max(0, style.fadeMs)}ms`,
    opacity: visible ? 1 : 0,
    fontFamily: fontStack,
  } as React.CSSProperties;

  if (style.layout === 'full-screen') {
    return (
      <div
        className={`verse-graphic relative w-full h-full flex flex-col items-center justify-center px-[9%] py-[7%] text-center overflow-hidden select-none ${className}`}
        style={{
          ...containerStyle,
          backgroundColor: bgRgba,
        }}
      >
        <div
          className="w-12 h-0.5 rounded-full mb-3 shrink-0"
          style={{ backgroundColor: style.accentColor }}
        />
        <div
          className="leading-[1.38] font-semibold max-w-[92%] break-words"
          style={{
            color: style.textColor,
            fontSize: `${fittedFontSize}px`,
            textShadow: '0 2px 10px rgba(0,0,0,0.65)',
          }}
          // Safe: html is produced exclusively by bibImporter.ts allowlist sanitizer
          dangerouslySetInnerHTML={{ __html: html }}
        />
        <div className="mt-3 flex items-center justify-center gap-2 shrink-0">
          <span
            className="text-[11px] font-bold tracking-[0.09em] uppercase"
            style={{ color: style.accentColor }}
          >
            {reference}
          </span>
          {totalSlides > 1 && (
            <span className="px-1.5 py-0.5 rounded bg-white/10 text-[9.5px] font-mono-tabular text-zinc-200">
              {slideIndex + 1}/{totalSlides}
            </span>
          )}
        </div>
        {style.showCopyright && copyright && (
          <div className="absolute bottom-2 inset-x-4 text-[8.5px] text-zinc-400/90 truncate">
            {copyright}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`verse-graphic relative w-full h-full flex items-end justify-center p-[4.5%] overflow-hidden select-none pointer-events-none ${className}`}
      style={containerStyle}
    >
      <div
        className="w-full max-w-[96%] rounded-lg border border-white/15 shadow-2xl overflow-hidden flex"
        style={{ backgroundColor: bgRgba }}
      >
        <div className="w-1 shrink-0" style={{ backgroundColor: style.accentColor }} />
        <div className="flex-1 min-w-0 px-3.5 py-2.5 text-left">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span
              className="text-[10px] font-bold tracking-[0.08em] uppercase truncate"
              style={{ color: style.accentColor }}
            >
              {reference}
            </span>
            {totalSlides > 1 && (
              <span className="px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-mono-tabular text-zinc-200 shrink-0">
                {slideIndex + 1}/{totalSlides}
              </span>
            )}
          </div>
          <div
            className="leading-[1.32] font-semibold break-words"
            style={{
              color: style.textColor,
              fontSize: `${fittedFontSize}px`,
            }}
            // Safe: html is produced exclusively by bibImporter.ts allowlist sanitizer
            dangerouslySetInnerHTML={{ __html: html }}
          />
          {style.showCopyright && copyright && (
            <div className="mt-1 text-[8px] text-zinc-400/90 truncate">
              {copyright}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const DEFAULT_VERSE_GRAPHIC_STYLE: VerseGraphicStyle = {
  layout: 'lower-third',
  fontSize: 16,
  fontFamily: 'Inter',
  textColor: '#F8FAFC',
  bgColor: '#090C13',
  bgOpacity: 0.9,
  accentColor: '#8B5CF6',
  fadeMs: 280,
  showCopyright: true,
  autoShrink: true,
};
