import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Radio,
  Music,
  BookOpen,
  Clock,
  Monitor,
  Timer,
  Play,
  Pause,
  RotateCcw,
  Eye,
} from 'lucide-react';
import { BibleDisplayState, SongsDisplayState } from '../types/broadcast';
import { FloatingStudioWindow } from './FloatingStudioWindow';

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

function formatCountdown(sec: number): string {
  const clamped = Math.max(0, sec);
  const m = String(Math.floor(clamped / 60)).padStart(2, '0');
  const s = String(clamped % 60).padStart(2, '0');
  return `${m}:${s}`;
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
  const [minimized, setMinimized] = useState(false);
  const [showClock, setShowClock] = useState(true);
  const [showNextPeek, setShowNextPeek] = useState(true);
  const [countdownPresetSec, setCountdownPresetSec] = useState<number>(300);
  const [countdownSec, setCountdownSec] = useState<number>(300);
  const [countdownRunning, setCountdownRunning] = useState<boolean>(false);

  useEffect(() => {
    if (open) setMinimized(false);
  }, [open]);

  useEffect(() => {
    if (!countdownRunning) return;
    const id = window.setInterval(() => {
      setCountdownSec((prev) => {
        if (prev <= 1) {
          setCountdownRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [countdownRunning]);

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
  const isCountdownExpired = countdownSec === 0;
  const isCountdownWarn = countdownSec > 0 && countdownSec < 60;

  const applyPreset = (secs: number) => {
    setCountdownPresetSec(secs);
    setCountdownSec(secs);
    setCountdownRunning(false);
  };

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
    <FloatingStudioWindow
      open={open}
      minimized={minimized}
      onMinimize={() => setMinimized((m) => !m)}
      onClose={onClose}
      onFocus={() => {}}
      zIndex={120}
      isFocused={true}
      title="Stage Display"
      subtitle={`PGM: ${programInputName}`}
      icon={<Monitor className="w-4 h-4 text-studio-pri-hi" />}
      initialWidth={1060}
      initialHeight={640}
      minWidth={680}
      minHeight={420}
      standout={true}
      headerRight={
        <div className="flex items-center gap-1.5 font-mono-tabular">
          {isStreaming && (
            <span className="px-2 py-0.5 text-[10px] font-semibold bg-red-600 text-white rounded flex items-center gap-1">
              <Radio className="w-3 h-3" />
              ON AIR
            </span>
          )}
          {isRecording && (
            <span className="px-2 py-0.5 text-[10px] font-semibold bg-amber-600 text-white rounded">
              REC
            </span>
          )}

          {/* Toggleable Clock & Next Peek */}
          <button
            type="button"
            onClick={() => setShowClock((v) => !v)}
            title="Show/Hide Clock"
            className={`px-2 py-1 rounded border text-[10px] font-medium flex items-center gap-1 transition-colors ${
              showClock
                ? 'bg-studio-sec/80 text-white border-studio-pri/60'
                : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
            }`}
          >
            <Clock className="w-3 h-3" />
            <span>Clock</span>
          </button>
          <button
            type="button"
            onClick={() => setShowNextPeek((v) => !v)}
            title="Show/Hide Next Slide Peek"
            className={`px-2 py-1 rounded border text-[10px] font-medium flex items-center gap-1 transition-colors ${
              showNextPeek
                ? 'bg-studio-sec/80 text-white border-studio-pri/60'
                : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>Next Peek</span>
          </button>

          {showClock && (
            <>
              <div className="flex items-center gap-1.5 text-zinc-200 pl-1">
                <span className="text-xs font-bold tracking-wider">{systemTimeStr}</span>
              </div>
              <div className="h-4 w-px bg-white/15" />
              <span
                className={`text-xs font-bold tracking-wider ${
                  isProductionRunning ? 'text-studio-pri-hi' : 'text-zinc-300'
                }`}
                title={isProductionRunning ? 'Production Live' : 'Production Timer'}
              >
                {formatTimer(productionSeconds)}
              </span>
            </>
          )}

          <button
            type="button"
            onClick={handleToggleFullscreen}
            title="Toggle Fullscreen"
            className="p-1.5 rounded-md bg-zinc-900 hover:bg-studio-sec text-zinc-200 hover:text-white border border-white/10 transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      }
    >
      <div
        ref={containerRef}
        className={`flex-1 min-h-0 bg-[#050812] text-white flex flex-col select-none ${
          hideCursor ? 'cursor-none' : ''
        }`}
      >
        {/* Top Stage Countdown Strip */}
        <div className="shrink-0 px-6 py-2 bg-[#090F1E] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Timer
              className={`w-4 h-4 ${
                isCountdownExpired
                  ? 'text-red-400'
                  : isCountdownWarn
                  ? 'text-amber-400'
                  : 'text-studio-pri-hi'
              }`}
            />
            <span className="text-[10.5px] font-mono-tabular uppercase tracking-widest text-zinc-400">
              Stage Timer
            </span>
            <span
              className={`text-lg font-mono-tabular font-bold tracking-wider px-2 py-0.5 rounded border ${
                isCountdownExpired
                  ? 'text-red-300 bg-red-950/60 border-red-500/60 animate-pulse'
                  : isCountdownWarn
                  ? 'text-amber-300 bg-amber-950/50 border-amber-500/50'
                  : 'text-white bg-zinc-900/80 border-white/10'
              }`}
            >
              {formatCountdown(countdownSec)}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {[
              { label: '5m', sec: 300 },
              { label: '10m', sec: 600 },
              { label: '30m', sec: 1800 },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => applyPreset(p.sec)}
                className={`px-2 py-1 rounded text-[11px] font-mono-tabular font-semibold border transition-colors ${
                  countdownPresetSec === p.sec
                    ? 'bg-studio-sec text-white border-studio-pri/65'
                    : 'bg-zinc-900 text-zinc-300 border-white/10 hover:text-white hover:border-studio-pri/45'
                }`}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                if (countdownSec === 0) setCountdownSec(countdownPresetSec);
                setCountdownRunning((r) => !r);
              }}
              className="px-2.5 py-1 rounded bg-studio-sec/85 hover:bg-studio-pri text-white border border-studio-pri/60 text-[11px] font-semibold flex items-center gap-1"
            >
              {countdownRunning ? (
                <>
                  <Pause className="w-3 h-3" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3" />
                  <span>Start</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setCountdownRunning(false);
                setCountdownSec(countdownPresetSec);
              }}
              title="Reset Timer"
              className="p-1.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-white/10"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Center Current Live Slide / Scripture Display */}
        <main className="flex-1 min-h-0 flex flex-col items-center justify-center px-8 sm:px-16 py-6 text-center overflow-hidden gap-5">
          {isSongsLive ? (
            <div className="max-w-5xl w-full space-y-5">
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
            <div className="max-w-5xl w-full space-y-5">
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

          {showNextPeek && nextPreview && (isSongsLive || isBibleLive) && (
            <div className="max-w-4xl w-full pt-3 border-t border-white/[0.08] text-zinc-400">
              <span className="text-[10px] font-mono-tabular uppercase tracking-widest text-studio-pri-hi/80 mr-2">
                Next · {nextPreview.label}
              </span>
              <span className="text-base sm:text-lg italic text-zinc-300/80 line-clamp-1">
                {nextPreview.text}
              </span>
            </div>
          )}
        </main>

        {/* Bottom NEXT UP Preview + Compact Stage Controls */}
        <footer className="shrink-0 px-6 py-4 bg-[#0B1122] border-t border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          {showNextPeek ? (
            <div className="flex-1 min-w-0 bg-[#111930] border border-studio-pri/30 rounded-lg px-4 py-2.5">
              <div className="text-[10px] font-mono-tabular uppercase tracking-widest text-studio-pri-hi">
                NEXT UP {nextPreview?.label ? `· ${nextPreview.label}` : ''}
              </div>
              <p className="text-base sm:text-xl text-zinc-200 font-medium truncate mt-0.5">
                {nextPreview?.text || 'End of section — ready for next cue'}
              </p>
            </div>
          ) : (
            <div className="flex-1 text-xs text-zinc-500 font-mono-tabular">
              Next Peek hidden
            </div>
          )}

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
    </FloatingStudioWindow>
  );
};

