import React from 'react';
import {
  RotateCcw,
  SkipBack,
  Play,
  Pause,
  Square,
  SkipForward,
  Repeat,
} from 'lucide-react';
import { BroadcastInput } from '../types/broadcast';

interface MediaTransportBarProps {
  input: BroadcastInput | undefined;
  accent: 'emerald' | 'red';
  currentTime: number;
  duration: number;
  onRestart: (id: string) => void;
  onStepSeek: (id: string, deltaSec: number) => void;
  onSeek: (id: string, sec: number) => void;
  onPrev: (id: string) => void;
  onNext: (id: string) => void;
  onTogglePlay: (id: string) => void;
  onStop: (id: string) => void;
  onToggleLoop: (id: string) => void;
}

function formatMediaTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const MediaTransportBar: React.FC<MediaTransportBarProps> = ({
  input,
  accent: _accent,
  currentTime,
  duration,
  onRestart,
  onStepSeek,
  onSeek,
  onPrev,
  onNext,
  onTogglePlay,
  onStop,
  onToggleLoop,
}) => {
  const id = input?.id;
  const isTimeMedia =
    input?.type === 'video' ||
    input?.type === 'audio' ||
    input?.type === 'dvd' ||
    input?.type === 'list';
  const isSlideMedia =
    input?.type === 'photos' ||
    input?.type === 'powerpoint' ||
    input?.type === 'stinger';
  const isPlayable = isTimeMedia || isSlideMedia || input?.type === 'colorbars';
  const isPlaying =
    input?.type === 'colorbars'
      ? Boolean(input.testToneEnabled)
      : Boolean(input?.isPlaying);

  const safeDur = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const safeCur =
    Number.isFinite(currentTime) && currentTime > 0
      ? Math.min(currentTime, safeDur || currentTime)
      : 0;
  const remaining = Math.max(0, safeDur - safeCur);
  const progressPct = safeDur > 0 ? Math.min(100, Math.max(0, (safeCur / safeDur) * 100)) : 0;

  return (
    <div className="px-1.5 py-1 bg-studio-bg/95 border-t border-white/[0.07] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] flex items-center gap-1 select-none">
      {/* Restart */}
      <button
        type="button"
        disabled={!id || (!isTimeMedia && !isSlideMedia)}
        onClick={() => id && onRestart(id)}
        title="Restart from beginning"
        className="w-5 h-5 rounded bg-zinc-900 hover:bg-studio-sec/72 hover:backdrop-blur-md disabled:opacity-35 disabled:pointer-events-none text-zinc-300 hover:text-white border border-white/[0.08] hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] flex items-center justify-center shrink-0 transition-all"
      >
        <RotateCcw className="w-2.5 h-2.5" />
      </button>

      {/* -10 / -5 */}
      <button
        type="button"
        disabled={!id || !isTimeMedia}
        onClick={() => id && onStepSeek(id, -10)}
        title="Back 10 seconds"
        className="h-5 px-1 rounded bg-zinc-900 hover:bg-studio-sec/72 hover:backdrop-blur-md disabled:opacity-35 disabled:pointer-events-none text-[9px] font-mono-tabular text-zinc-300 hover:text-white border border-white/[0.08] hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] shrink-0 transition-all"
      >
        -10
      </button>
      <button
        type="button"
        disabled={!id || !isTimeMedia}
        onClick={() => id && onStepSeek(id, -5)}
        title="Back 5 seconds"
        className="h-5 px-1 rounded bg-zinc-900 hover:bg-studio-sec/72 hover:backdrop-blur-md disabled:opacity-35 disabled:pointer-events-none text-[9px] font-mono-tabular text-zinc-300 hover:text-white border border-white/[0.08] hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] shrink-0 transition-all"
      >
        -5
      </button>

      {/* Prev */}
      <button
        type="button"
        disabled={!id || (!isTimeMedia && !isSlideMedia)}
        onClick={() => id && onPrev(id)}
        title="Previous item / Jump to start"
        className="w-5 h-5 rounded bg-zinc-900 hover:bg-studio-sec/72 hover:backdrop-blur-md disabled:opacity-35 disabled:pointer-events-none text-zinc-300 hover:text-white border border-white/[0.08] hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] flex items-center justify-center shrink-0 transition-all"
      >
        <SkipBack className="w-2.5 h-2.5" />
      </button>

      {/* Play / Pause */}
      <button
        type="button"
        disabled={!id || !isPlayable}
        onClick={() => id && onTogglePlay(id)}
        title={isPlaying ? 'Pause' : 'Play'}
        className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-all disabled:opacity-35 disabled:pointer-events-none ${
          isPlaying
            ? 'bg-studio-sec/80 hover:bg-studio-sec-hover/88 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
            : 'bg-zinc-900 hover:bg-studio-sec/72 hover:backdrop-blur-md text-zinc-200 hover:text-white border-white/[0.08] hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
        }`}
      >
        {isPlaying ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
      </button>

      {/* Stop */}
      <button
        type="button"
        disabled={!id || !isPlayable}
        onClick={() => id && onStop(id)}
        title="Stop & Reset to Start"
        aria-label="Stop"
        className="w-5 h-5 rounded bg-zinc-900 hover:bg-studio-sec/72 hover:backdrop-blur-md disabled:opacity-35 disabled:pointer-events-none text-zinc-300 hover:text-white border border-white/[0.08] hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] flex items-center justify-center shrink-0 transition-all"
      >
        <Square className="w-2.5 h-2.5 fill-current" />
      </button>

      {/* Next */}
      <button
        type="button"
        disabled={!id || (!isTimeMedia && !isSlideMedia)}
        onClick={() => id && onNext(id)}
        title="Next item / Skip forward"
        className="w-5 h-5 rounded bg-zinc-900 hover:bg-studio-sec/72 hover:backdrop-blur-md disabled:opacity-35 disabled:pointer-events-none text-zinc-300 hover:text-white border border-white/[0.08] hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] flex items-center justify-center shrink-0 transition-all"
      >
        <SkipForward className="w-2.5 h-2.5" />
      </button>

      {/* +5 / +10 */}
      <button
        type="button"
        disabled={!id || !isTimeMedia}
        onClick={() => id && onStepSeek(id, 5)}
        title="Forward 5 seconds"
        className="h-5 px-1 rounded bg-zinc-900 hover:bg-studio-sec/72 hover:backdrop-blur-md disabled:opacity-35 disabled:pointer-events-none text-[9px] font-mono-tabular text-zinc-300 hover:text-white border border-white/[0.08] hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] shrink-0 transition-all"
      >
        +5
      </button>
      <button
        type="button"
        disabled={!id || !isTimeMedia}
        onClick={() => id && onStepSeek(id, 10)}
        title="Forward 10 seconds"
        className="h-5 px-1 rounded bg-zinc-900 hover:bg-studio-sec/72 hover:backdrop-blur-md disabled:opacity-35 disabled:pointer-events-none text-[9px] font-mono-tabular text-zinc-300 hover:text-white border border-white/[0.08] hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] shrink-0 transition-all"
      >
        +10
      </button>

      {/* Elapsed Time */}
      <span className="text-[9.5px] font-mono-tabular text-zinc-300 px-0.5 shrink-0">
        {formatMediaTime(safeCur)}
      </span>

      {/* Seek Scrubber Bar */}
      <div className="relative flex-1 min-w-[36px] h-4 flex items-center">
        <div className="w-full h-1 bg-zinc-800 rounded-full overflow-hidden">
          <div
            style={{ width: `${progressPct}%` }}
            className="h-full bg-[#7C3AED] transition-[width] duration-75"
          />
        </div>
        <div
          style={{ left: `calc(${progressPct}% - 5px)` }}
          className="pointer-events-none absolute w-2.5 h-2.5 rounded-full bg-white border-2 border-studio-pri shadow"
        />
        <input
          type="range"
          min={0}
          max={safeDur > 0 ? safeDur : 1}
          step={0.1}
          disabled={!id || !isTimeMedia || safeDur <= 0}
          value={safeCur}
          onChange={(e) => id && onSeek(id, parseFloat(e.target.value))}
          aria-label="Media timeline position"
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-default"
        />
      </div>

      {/* Remaining Time */}
      <span className="text-[9.5px] font-mono-tabular text-zinc-400 px-0.5 shrink-0">
        -{formatMediaTime(remaining)}
      </span>

      {/* Loop Toggle */}
      <button
        type="button"
        disabled={!id}
        onClick={() => id && onToggleLoop(id)}
        title={input?.loop ? 'Loop Enabled' : 'Enable Loop'}
        className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-all disabled:opacity-35 ${
          input?.loop
            ? 'bg-studio-sec/80 hover:bg-studio-sec-hover/88 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
            : 'bg-zinc-900 hover:bg-studio-sec/72 hover:backdrop-blur-md text-zinc-400 hover:text-white border-white/[0.08] hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
        }`}
      >
        <Repeat className="w-2.5 h-2.5" />
      </button>
    </div>
  );
};
