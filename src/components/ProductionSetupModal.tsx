import React, { useEffect, useState } from 'react';
import { Check, Film, Monitor, SlidersHorizontal, X } from 'lucide-react';
import { VIDEO_RESOLUTIONS } from '../data/initialStudio';
import { StudioPreferences, VideoResolution } from '../types/broadcast';

export const PRODUCTION_SETUP_DONE_KEY = 'switchboard_production_setup_done_v1';

interface FrameRateOption {
  value: StudioPreferences['masterFrameRate'];
  fpsLabel: string;
  numericFps: number;
  detail: string;
}

const FRAME_RATE_OPTIONS: FrameRateOption[] = [
  { value: '24p', fpsLabel: '24 FPS', numericFps: 24, detail: 'Cinema' },
  { value: 'PAL 25p', fpsLabel: '25 FPS', numericFps: 25, detail: 'PAL Broadcast' },
  { value: 'NTSC 29.97p', fpsLabel: '29.97 FPS', numericFps: 30, detail: 'NTSC TV' },
  { value: 'NTSC 30p', fpsLabel: '30 FPS', numericFps: 30, detail: 'Standard Stream' },
  { value: 'PAL 50p', fpsLabel: '50 FPS', numericFps: 50, detail: 'PAL Smooth' },
  { value: 'NTSC 59.94p', fpsLabel: '59.94 FPS', numericFps: 60, detail: 'NTSC Smooth' },
  { value: '60p', fpsLabel: '60 FPS', numericFps: 60, detail: 'High Frame Rate' },
];

const FEATURED_RESOLUTIONS: { value: VideoResolution; title: string; tag: string }[] = [
  { value: '1280x720', title: '1280×720', tag: 'HD · 720p' },
  { value: '1920x1080', title: '1920×1080', tag: 'Full HD · 1080p' },
  { value: '2560x1440', title: '2560×1440', tag: '2K QHD · 1440p' },
  { value: '3840x2160', title: '3840×2160', tag: '4K UHD · 2160p' },
];

const ASPECT_RATIO_OPTIONS: {
  value: StudioPreferences['outputAspectRatio'];
  label: string;
  ratio: string;
}[] = [
  { value: 'Widescreen', label: 'Widescreen', ratio: '16:9' },
  { value: 'Standard', label: 'Standard', ratio: '4:3' },
  { value: 'Vertical', label: 'Vertical', ratio: '9:16' },
  { value: 'Cinema', label: 'Cinema', ratio: '21:9' },
];

export function formatResolutionDisplay(res: string): string {
  return res.replace('x', '×');
}

export function getFrameRateLabel(rate: StudioPreferences['masterFrameRate']): string {
  const match = FRAME_RATE_OPTIONS.find((opt) => opt.value === rate);
  return match ? match.fpsLabel : '30 FPS';
}

interface ProductionSetupModalProps {
  open: boolean;
  isFirstRun: boolean;
  currentResolution: VideoResolution;
  currentFrameRate: StudioPreferences['masterFrameRate'];
  currentAspectRatio: StudioPreferences['outputAspectRatio'];
  onConfirm: (selection: {
    outputSize: VideoResolution;
    masterFrameRate: StudioPreferences['masterFrameRate'];
    outputAspectRatio: StudioPreferences['outputAspectRatio'];
  }) => void;
  onClose?: () => void;
}

export const ProductionSetupModal: React.FC<ProductionSetupModalProps> = ({
  open,
  isFirstRun,
  currentResolution,
  currentFrameRate,
  currentAspectRatio,
  onConfirm,
  onClose,
}) => {
  const [resolution, setResolution] = useState<VideoResolution>(currentResolution);
  const [frameRate, setFrameRate] =
    useState<StudioPreferences['masterFrameRate']>(currentFrameRate);
  const [aspectRatio, setAspectRatio] =
    useState<StudioPreferences['outputAspectRatio']>(currentAspectRatio);

  useEffect(() => {
    if (!open) return;
    setResolution(currentResolution);
    setFrameRate(currentFrameRate);
    setAspectRatio(currentAspectRatio);
  }, [open, currentResolution, currentFrameRate, currentAspectRatio]);

  useEffect(() => {
    if (!open || isFirstRun || !onClose) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, isFirstRun, onClose]);

  if (!open) return null;

  const selectedFps = FRAME_RATE_OPTIONS.find((o) => o.value === frameRate);
  const selectedAspect = ASPECT_RATIO_OPTIONS.find((o) => o.value === aspectRatio);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm({
      outputSize: resolution,
      masterFrameRate: frameRate,
      outputAspectRatio: aspectRatio,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="production-setup-title"
      className="fixed inset-0 z-[190] flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl rounded-xl border border-white/15 bg-studio-card shadow-[0_24px_70px_rgba(0,0,0,0.85)] overflow-hidden text-zinc-100"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-white/10 bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="w-9 h-9 rounded-lg bg-gradient-to-b from-studio-pri-hi via-studio-pri to-studio-sec border border-studio-pri-hi/50 flex items-center justify-center text-white font-display font-extrabold text-lg shrink-0"
            >
              s
            </span>
            <div>
              <h2
                id="production-setup-title"
                className="text-base font-display font-bold tracking-tight text-white"
              >
                {isFirstRun ? 'Welcome to Switchboard' : 'Production Canvas & Frame Rate'}
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                {isFirstRun
                  ? 'Choose your screen resolution and frame rate for this production. You can change these anytime in Settings.'
                  : 'Select the canvas resolution, frame rate, and aspect ratio for your live production.'}
              </p>
            </div>
          </div>
          {!isFirstRun && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close production setup"
              className="p-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5 max-h-[72vh] overflow-y-auto">
          {/* Resolution Section */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                <Monitor className="w-3.5 h-3.5 text-studio-pri-hi" />
                <span>Screen Resolution / Canvas Size</span>
              </div>
              <select
                aria-label="All resolutions"
                value={resolution}
                onChange={(e) => setResolution(e.target.value as VideoResolution)}
                className="rounded-md bg-black/50 border border-white/15 px-2.5 py-1 text-[11px] font-mono-tabular text-zinc-200 focus:outline-none focus:border-studio-pri-hi"
              >
                {VIDEO_RESOLUTIONS.map((item) => (
                  <option key={item.value} value={item.value} className="bg-zinc-900 text-zinc-100">
                    {formatResolutionDisplay(item.value)} — {item.label.split('(')[1]?.replace(')', '') || item.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {FEATURED_RESOLUTIONS.map((preset) => {
                const active = resolution === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setResolution(preset.value)}
                    aria-pressed={active}
                    className={`relative flex flex-col items-start rounded-lg border px-3 py-2.5 text-left transition-colors ${
                      active
                        ? 'border-studio-pri-hi bg-studio-pri/20 text-white'
                        : 'border-white/10 bg-black/30 text-zinc-300 hover:border-white/25 hover:bg-white/[0.04]'
                    }`}
                  >
                    {active && (
                      <Check className="w-3.5 h-3.5 text-studio-pri-hi absolute top-2 right-2" />
                    )}
                    <span className="font-mono-tabular text-sm font-semibold">{preset.title}</span>
                    <span className="text-[11px] text-zinc-400 mt-0.5">{preset.tag}</span>
                    {preset.value === '1920x1080' && (
                      <span className="text-[10px] text-emerald-400 font-medium mt-1">
                        Recommended
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Frame Rate Section */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
              <Film className="w-3.5 h-3.5 text-studio-pri-hi" />
              <span>Frame Rate</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {FRAME_RATE_OPTIONS.map((opt) => {
                const active = frameRate === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFrameRate(opt.value)}
                    aria-pressed={active}
                    className={`relative flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors ${
                      active
                        ? 'border-studio-pri-hi bg-studio-pri/20 text-white'
                        : 'border-white/10 bg-black/30 text-zinc-300 hover:border-white/25 hover:bg-white/[0.04]'
                    }`}
                  >
                    {active && (
                      <Check className="w-3.5 h-3.5 text-studio-pri-hi absolute top-2 right-2" />
                    )}
                    <span className="font-mono-tabular text-sm font-semibold">{opt.fpsLabel}</span>
                    <span className="text-[10px] text-zinc-400 mt-0.5">{opt.value}</span>
                    <span className="text-[10px] text-zinc-500">{opt.detail}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Aspect Ratio Section */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
              <SlidersHorizontal className="w-3.5 h-3.5 text-studio-pri-hi" />
              <span>Aspect Ratio</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {ASPECT_RATIO_OPTIONS.map((opt) => {
                const active = aspectRatio === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setAspectRatio(opt.value)}
                    aria-pressed={active}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs transition-colors ${
                      active
                        ? 'border-studio-pri-hi bg-studio-pri/20 text-white'
                        : 'border-white/10 bg-black/30 text-zinc-300 hover:border-white/25 hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="font-medium">{opt.label}</span>
                    <span className="font-mono-tabular text-[11px] text-zinc-400">{opt.ratio}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-white/10 bg-black/30">
          <div className="flex items-center gap-2 font-mono-tabular text-xs bg-black/50 border border-white/10 rounded-md px-3 py-1.5">
            <span className="text-zinc-200">{formatResolutionDisplay(resolution)}</span>
            <span className="text-zinc-600">·</span>
            <span className="text-emerald-400">{selectedFps?.fpsLabel ?? '30 FPS'}</span>
            <span className="text-zinc-600">·</span>
            <span className="text-zinc-400">{selectedAspect?.ratio ?? '16:9'}</span>
          </div>

          <div className="flex items-center gap-2">
            {!isFirstRun && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-white/15 text-xs font-medium text-zinc-300 hover:bg-white/10 transition-colors"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-studio-pri hover:bg-studio-pri-hi text-white text-xs font-semibold transition-colors shadow-[0_6px_20px_var(--t-glow)]"
            >
              {isFirstRun ? 'Start Production' : 'Apply Settings'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
