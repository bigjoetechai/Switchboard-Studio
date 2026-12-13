import React, { useEffect, useRef } from 'react';
import {
  X,
  Maximize2,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Radio,
  Music,
  BookOpen,
  Clock,
} from 'lucide-react';
import { BibleDisplayState, SongsDisplayState } from '../types/broadcast';

interface StageMonitorModalProps {
  open: boolean;
  onClose: () => void;
  systemTimeStr: string;
  productionSeconds: number;
  isProductionRunning: boolean;
  isStreaming: boolean;
  isRecording: boolean;
  programInputName: string;
  bibleDisplay: BibleDisplayState;
  songsDisplay: SongsDisplayState;
  nextPreview: {
    label: string;
    text: string;
  } | null;
  onPrevSlide: () => void;
  onNextSlide: () => void;
  onHideLive: () => void;
  hideCursor?: boolean;
}

function formatTimer(sec: number): string {
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export const StageMonitorModal: React.FC<StageMonitorModalProps> = ({
  open,
  onClose,
  systemTimeStr,
  productionSeconds,
  isProductionRunning,
  isStreaming,
  isRecording,
  programInputName,
  bibleDisplay,
  songsDisplay,
  nextPreview,
  onPrevSlide,
  onNextSlide,
  onHideLive,
  hideCursor = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        onNextSlide();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        onPrevSlide();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, onNextSlide, onPrevSlide]);

  if (!open) return null;

  const isSongsLive = songsDisplay.active && songsDisplay.lines.length > 0;
  const isBibleLive = bibleDisplay.active && Boolean(bibleDisplay.scripture);

  const handleToggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen().catch(() => {});
    }
  };

  return (
    <div
      ref={containerRef}
      className={`fixed inset-0 z-[120] bg-[#050812] text-white flex flex-col select-none ${
        hideCursor ? 'cursor-none' : ''
      }`}
    >
      {/* Stage Top Telemetry Bar */}
      <header className="shrink-0 px-5 py-3 bg-[#0B1122] border-b border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-display font-bold tracking-widest uppercase text-studio-pri-hi">
            STAGE CONFIDENCE MONITOR
          </span>
          <span className="text-xs text-zinc-400 truncate">PGM: {programInputName}</span>
          {isStreaming && (
            <span className="px-2 py-0.5 text-[11px] font-mono-tabular font-semibold bg-red-600 text-white rounded flex items-center gap-1">
              <Radio className="w-3 h-3" />
              ON AIR
            </span>
          )}
          {isRecording && (
            <span className="px-2 py-0.5 text-[11px] font-mono-tabular font-semibold bg-amber-600 text-white rounded">
              REC
            </span>
          )}
        </div>

        <div className="flex items-center gap-5 font-mono-tabular">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-zinc-400" />
            <span className="text-xl sm:text-2xl font-bold tracking-wider text-white">
              {systemTimeStr}
            </span>
          </div>
          <div className="h-6 w-px bg-white/15" />
          <div className="flex flex-col items-end leading-none">
            <span className="text-[9px] uppercase tracking-widest text-zinc-400">
              {isProductionRunning ? 'Production Live' : 'Production Timer'}
            </span>
            <span
              className={`text-lg sm:text-xl font-bold tracking-wider ${
                isProductionRunning ? 'text-studio-pri-hi' : 'text-zinc-300'
              }`}
            >
              {formatTimer(productionSeconds)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 ml-2">
            <button
              type="button"
              onClick={handleToggleFullscreen}
              title="Toggle Fullscreen"
              className="p-2 rounded-md bg-zinc-900 hover:bg-studio-sec text-zinc-200 hover:text-white border border-white/10 transition-colors"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close Stage Monitor (Esc)"
              className="p-2 rounded-md bg-zinc-900 hover:bg-rose-600 text-zinc-200 hover:text-white border border-white/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Center Current Live Slide / Scripture Display */}
      <main className="flex-1 min-h-0 flex flex-col items-center justify-center px-8 sm:px-16 py-8 text-center overflow-hidden">
        {isSongsLive ? (
          <div className="max-w-5xl w-full space-y-6">
            <div className="inline-flex items-center gap-2 text-sm sm:text-base font-mono-tabular uppercase tracking-widest text-studio-pri-hi">
              <Music className="w-4 h-4" />
              <span>{songsDisplay.songTitle}</span>
              {songsDisplay.slideLabel && (
                <span className="text-zinc-400">· {songsDisplay.slideLabel}</span>
              )}
            </div>
            <div className="space-y-3">
              {songsDisplay.lines.map((line, i) => (
                <p
                  key={i}
                  className="text-4xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-white leading-tight"
                >
                  {line}
                </p>
              ))}
            </div>
          </div>
        ) : isBibleLive && bibleDisplay.scripture ? (
          <div className="max-w-5xl w-full space-y-6">
            <div className="inline-flex items-center gap-2 text-lg sm:text-2xl font-display font-bold tracking-wide text-emerald-400">
              <BookOpen className="w-5 h-5" />
              <span>{bibleDisplay.scripture.reference}</span>
              <span className="text-zinc-400 text-base font-mono-tabular">
                ({bibleDisplay.scripture.version})
              </span>
            </div>
            <p className="text-3xl sm:text-5xl lg:text-6xl font-semibold text-white leading-snug">
              “{bibleDisplay.scripture.text}”
            </p>
          </div>
        ) : (
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-mono-tabular uppercase tracking-[0.25em] text-zinc-500">
              STANDBY
            </p>
            <p className="text-2xl sm:text-3xl font-display font-semibold text-zinc-300">
              No lyrics or scripture currently live
            </p>
            <p className="text-sm text-zinc-500">
              Turn Bible (F9) or Songs (F10) live, or trigger a cue from the Service Run Sheet to display here.
            </p>
          </div>
        )}
      </main>

      {/* Bottom NEXT UP Preview + Compact Stage Controls */}
      <footer className="shrink-0 px-6 py-4 bg-[#0B1122] border-t border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="flex-1 min-w-0 bg-[#111930] border border-studio-pri/30 rounded-lg px-4 py-2.5">
          <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-studio-pri-hi">
            NEXT UP {nextPreview?.label ? `· ${nextPreview.label}` : ''}
          </div>
          <p className="text-base sm:text-xl text-zinc-200 font-medium truncate mt-0.5">
            {nextPreview?.text || 'End of section — ready for next cue'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onPrevSlide}
            className="px-4 py-2.5 rounded-lg bg-zinc-900 hover:bg-studio-sec text-zinc-100 border border-white/15 flex items-center gap-1.5 text-sm font-semibold transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Prev</span>
          </button>
          <button
            type="button"
            onClick={onNextSlide}
            className="px-5 py-2.5 rounded-lg bg-studio-sec hover:bg-studio-pri text-white border border-studio-pri/60 flex items-center gap-1.5 text-sm font-semibold transition-colors"
          >
            <span>Next</span>
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onHideLive}
            className="px-3.5 py-2.5 rounded-lg bg-zinc-900 hover:bg-rose-600 text-zinc-200 hover:text-white border border-white/15 flex items-center gap-1.5 text-sm font-medium transition-colors"
          >
            <EyeOff className="w-4 h-4" />
            <span>Clear</span>
          </button>
        </div>
      </footer>
    </div>
  );
};
