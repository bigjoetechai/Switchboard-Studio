import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  RotateCcw,
  Play,
  Square,
  Trash2,
  Save,
  Upload,
  Radio,
  Type,
  PictureInPicture2,
  Maximize2,
  Minimize2,
  Smartphone,
  Volume2,
  VolumeX,
  Headphones,
  Settings,
  Disc,
  Grid,
  Sparkles,
  FolderOpen,
  ChevronDown,
  ExternalLink,
  Copy,
  Check,
  Wifi,
  Download,
  Monitor,
  MessageSquare,
  Bug,
  Lightbulb,
  Github,
  Send,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import {
  CallMasterControls,
  CallReturnFeedSettings,
  VideoCallManagerPanel,
} from './VideoCallManagerWindow';
import { FloatingStudioWindow } from './FloatingStudioWindow';
import {
  AudioBusId,
  AudioBusRouting,
  AudioBusState,
  AudioMasterSettings,
  BroadcastInput,
  DesktopCaptureSource,
  DesktopDisplayInfo,
  MidiActionType,
  MidiMapping,
  RecordConfig,
  RecordingFormat,
  RecordingResolution,
  RecordingType,
  ReplayClip,
  SavedGraphicPreset,
  ShortcutBinding,
  StingerConfig,
  StreamConnectionState,
  StreamSlotConfig,
  StreamTransportMode,
  StudioPreferences,
  StudioPreset,
  TitleConfig,
  TitleTemplate,
  TransitionType,
  VerticalConfig,
  VerticalPlatform,
  VideoResolution,
} from '../types/broadcast';
import { studioMidiEngine } from '../engine/midiEngine';
import {
  DEFAULT_AUDIO_BUSES,
  INITIAL_STUDIO_PREFERENCES,
  STREAM_DESTINATIONS,
  VIDEO_BITRATE_PRESETS,
  VIDEO_RESOLUTIONS,
  inputHasAudio,
} from '../data/initialStudio';
import { INITIAL_NDI_SRT_STATUS, NdiSrtRuntimeStatus, OutputSourceChoice } from '../engine/ndiOutputEngine';
import {
  INITIAL_OMT_STATUS,
  OmtAudioFormat,
  OmtQualityPreset,
  OmtRuntimeStatus,
} from '../engine/omtOutputEngine';
import { drawTitleGraphic } from '../engine/videoCompositor';

/* ============================================================================
   EDITABLE BITRATE DROPDOWN COMBOBOX
   ============================================================================ */
interface EditableBitrateComboboxProps {
  value: number;
  disabled?: boolean;
  onChange: (kbps: number) => void;
}

const EditableBitrateCombobox: React.FC<EditableBitrateComboboxProps> = ({
  value,
  disabled = false,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(String(value));
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setText(String(value));
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <div className="flex items-stretch">
        <input
          type="number"
          min={300}
          max={50000}
          step={100}
          disabled={disabled}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const parsed = parseInt(e.target.value, 10);
            if (Number.isFinite(parsed) && parsed > 0) {
              onChange(parsed);
            }
          }}
          onBlur={() => {
            const parsed = parseInt(text, 10);
            if (!Number.isFinite(parsed) || parsed < 300) {
              const clamped = Math.max(300, value || 4500);
              setText(String(clamped));
              onChange(clamped);
            }
          }}
          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono-tabular bg-studio-bg border border-white/10 rounded-l-md text-white disabled:opacity-45 focus:outline-none focus:border-studio-pri"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((o) => !o)}
          title="Select Video Bitrate Preset"
          aria-label="Select Video Bitrate Preset"
          className="px-2 bg-zinc-900/90 hover:bg-studio-sec/75 disabled:opacity-45 text-zinc-300 hover:text-white border-y border-r border-white/10 hover:border-studio-pri/50 rounded-r-md flex items-center justify-center transition-colors shrink-0"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>
      {open && !disabled && (
        <div className="absolute left-0 right-0 top-full mt-1 max-h-44 overflow-y-auto studio-scroll z-50 bg-studio-card/98 backdrop-blur-xl border border-white/15 rounded-lg shadow-[0_14px_36px_rgba(0,0,0,0.85)] py-1">
          {VIDEO_BITRATE_PRESETS.map((preset) => {
            const selected = value === preset.value;
            return (
              <button
                key={preset.value}
                type="button"
                onClick={() => {
                  onChange(preset.value);
                  setText(String(preset.value));
                  setOpen(false);
                }}
                className={`w-full px-2.5 py-1.5 text-left text-[11px] font-mono-tabular transition-colors ${
                  selected
                    ? 'bg-studio-sec/80 text-white'
                    : 'text-zinc-200 hover:bg-studio-sec/55 hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   INSTANT REPLAY MODAL
   ============================================================================ */
interface ReplayModalProps {
  open: boolean;
  onClose: () => void;
  bufferFrameCount: number;
  bufferFps: number;
  clips: ReplayClip[];
  onCaptureClip: (seconds: number) => void;
  onPlayClip: (clipId: string, speed: number) => void;
  onDeleteClip: (clipId: string) => void;
  isReplayActive: boolean;
  onStopReplay: () => void;
}

export const ReplayModal: React.FC<ReplayModalProps> = ({
  open,
  onClose,
  bufferFrameCount,
  bufferFps,
  clips,
  onCaptureClip,
  onPlayClip,
  onDeleteClip,
  isReplayActive,
  onStopReplay,
}) => {
  const [speed, setSpeed] = useState(0.5);
  if (!open) return null;

  const bufferedSec = (bufferFrameCount / bufferFps).toFixed(1);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-transparent flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl bg-studio-card border-2 border-studio-pri/60 rounded-xl overflow-hidden shadow-[0_28px_84px_rgba(0,0,0,0.94),0_0_0_1px_rgba(255,255,255,0.12)]">
        <div className="flex items-center justify-between px-4 py-3 bg-studio-elev border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-studio-pri-hi" />
            <h2 className="text-base font-display font-semibold text-white">
              Instant Replay & Slow-Motion Engine
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-studio-sec/70 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Rolling Ring Buffer Status */}
          <div className="p-3 bg-studio-bg border border-white/[0.08] rounded-lg flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-white">
                Rolling Program Ring Buffer
              </div>
              <div className="text-xs font-mono-tabular text-studio-pri-hi mt-0.5">
                {bufferedSec}s captured · {bufferFrameCount} frames @ {bufferFps}fps
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {[5, 10, 15].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={bufferFrameCount < 5}
                  onClick={() => onCaptureClip(sec)}
                  className="px-3 py-1.5 text-xs font-semibold bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md disabled:opacity-40 text-white border border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded transition-all"
                >
                  Mark Last {sec}s
                </button>
              ))}
            </div>
          </div>

          {/* Playback Speed Control */}
          <div className="flex items-center justify-between gap-3 px-1">
            <span className="text-xs font-medium text-zinc-300">Replay Playback Speed</span>
            <div className="flex items-center gap-1.5">
              {[0.25, 0.5, 0.75, 1.0].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSpeed(sp)}
                  className={`px-2.5 py-1 text-xs font-mono-tabular rounded border transition-all ${
                    speed === sp
                      ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                  }`}
                >
                  {sp}x
                </button>
              ))}
              {isReplayActive && (
                <button
                  type="button"
                  onClick={onStopReplay}
                  className="ml-2 px-3 py-1 text-xs font-semibold bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded flex items-center gap-1 transition-all"
                >
                  <Square className="w-3 h-3 fill-current" />
                  Stop Replay
                </button>
              )}
            </div>
          </div>

          {/* Saved Clips */}
          <div className="space-y-2 max-h-64 overflow-y-auto studio-scroll">
            {clips.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-400 bg-studio-bg border border-white/[0.08] rounded-lg">
                No replay clips marked yet. Let the Program output run for a few seconds and click{' '}
                <span className="text-studio-pri-hi font-medium">Mark Last 5s</span>.
              </div>
            ) : (
              clips.map((clip) => (
                <div
                  key={clip.id}
                  className="p-2.5 bg-studio-bg border border-white/[0.08] rounded-lg flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-semibold text-white">{clip.label}</div>
                    <div className="text-[11px] font-mono-tabular text-zinc-400">
                      {clip.durationSec.toFixed(1)}s · {clip.frames.length} frames · {clip.createdAt}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onPlayClip(clip.id, speed);
                        onClose();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded flex items-center gap-1 transition-all"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Play ({speed}x)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteClip(clip.id)}
                      className="p-1.5 text-zinc-400 hover:text-white rounded border border-transparent hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 transition-all"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   TITLE & LOWER-THIRD DESIGNER MODAL
   ============================================================================ */
interface TitleDesignerModalProps {
  open: boolean;
  onClose: () => void;
  titleInputs: BroadcastInput[];
  onUpdateTitle: (id: string, cfg: TitleConfig) => void;
  onCreateTitleInput: (name: string, cfg: TitleConfig) => void;
  onSendToOverlay1: (id: string) => void;
  graphicPresets?: SavedGraphicPreset[];
  onSaveGraphicPreset?: (preset: SavedGraphicPreset) => void;
  onDeleteGraphicPreset?: (id: string) => void;
  onTriggerGraphicLive?: (cfg: TitleConfig, label: string) => void;
}

export const TitleDesignerModal: React.FC<TitleDesignerModalProps> = ({
  open,
  onClose,
  titleInputs,
  onUpdateTitle,
  onCreateTitleInput,
  onSendToOverlay1,
  graphicPresets = [],
  onSaveGraphicPreset,
  onDeleteGraphicPreset,
  onTriggerGraphicLive,
}) => {
  const [selectedId, setSelectedId] = useState<string>(titleInputs[0]?.id ?? '');
  const [presetLabel, setPresetLabel] = useState<string>('');
  const [draft, setDraft] = useState<TitleConfig>({
    template: 'lower-third-news',
    headline: 'LIVE STUDIO UPDATE',
    subtitle: 'Broadcast Production Control Room',
    accentColor: '#DC2626',
    bgColor: 'rgba(12, 17, 29, 0.92)',
    textColor: '#F8FAFC',
    homeTeam: 'HOME',
    homeScore: 2,
    awayTeam: 'AWAY',
    awayScore: 1,
    countdownSeconds: 300,
  });

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const found = titleInputs.find((i) => i.id === selectedId) || titleInputs[0];
    if (found?.titleConfig) {
      setSelectedId(found.id);
      setDraft({ ...found.titleConfig });
    }
  }, [open, selectedId, titleInputs]);

  useEffect(() => {
    if (!open) return;
    let raf = 0;
    const render = () => {
      const c = previewCanvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, c.width, c.height);
          // Checkerboard alpha indicator background
          ctx.fillStyle = '#161B33';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.fillStyle = '#1E1B4B';
          for (let y = 0; y < c.height; y += 20) {
            for (let x = (y / 20) % 2 === 0 ? 0 : 20; x < c.width; x += 40) {
              ctx.fillRect(x, y, 20, 20);
            }
          }
          drawTitleGraphic(ctx, c.width, c.height, draft, performance.now());
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [open, draft]);

  if (!open) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-transparent flex items-center justify-center p-4"
    >
      <div className="w-full max-w-3xl bg-studio-card border-2 border-studio-pri/60 rounded-xl overflow-hidden shadow-[0_28px_84px_rgba(0,0,0,0.94),0_0_0_1px_rgba(255,255,255,0.12)]">
        <div className="flex items-center justify-between px-5 py-3.5 bg-studio-elev border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Type className="w-4 h-4 text-studio-pri-hi" />
            <h2 className="text-base font-display font-semibold text-white">
              Title Studio
            </h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-studio-sec/70 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-[1.2fr_1fr] gap-4">
          <div className="space-y-3">
            <div className="aspect-video bg-studio-bg border border-white/10 rounded-lg overflow-hidden">
              <canvas ref={previewCanvasRef} width={640} height={360} className="w-full h-full block" />
            </div>

            <div className="flex items-center justify-between gap-2">
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="flex-1 px-2.5 py-1.5 text-xs bg-studio-bg border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri"
              >
                {titleInputs.map((ti) => (
                  <option key={ti.id} value={ti.id}>
                    Edit: {ti.number}. {ti.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  if (selectedId) {
                    onUpdateTitle(selectedId, draft);
                    onSendToOverlay1(selectedId);
                    onClose();
                  } else if (onTriggerGraphicLive) {
                    onTriggerGraphicLive(draft, draft.headline || 'Graphic');
                    onClose();
                  }
                }}
                className="px-3 py-1.5 text-xs font-semibold bg-studio-sec/75 hover:bg-studio-sec-hover/85 text-white border border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded-md whitespace-nowrap transition-all"
              >
                Apply & Toggle OVL 1
              </button>
            </div>

            {/* 1-Click Saved Lower-Third & Ticker Templates */}
            <div className="p-2.5 bg-studio-bg border border-white/[0.08] rounded-lg space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-zinc-200">
                  Lower-Third &amp; Ticker Templates
                </span>
                {onSaveGraphicPreset && (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={presetLabel}
                      onChange={(e) => setPresetLabel(e.target.value)}
                      placeholder="Template name..."
                      className="w-32 px-2 py-0.5 text-[10.5px] bg-studio-card border border-white/10 rounded text-white focus:outline-none focus:border-studio-pri"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const name =
                          presetLabel.trim() ||
                          `${draft.template === 'ticker' ? 'Ticker' : 'Lower Third'} · ${draft.headline.slice(0, 18)}`;
                        onSaveGraphicPreset({
                          id: `gfx-${Date.now()}`,
                          name,
                          category:
                            draft.template === 'ticker'
                              ? 'ticker'
                              : draft.template.startsWith('lower-third')
                              ? 'lower-third'
                              : 'other',
                          config: { ...draft },
                        });
                        setPresetLabel('');
                      }}
                      className="px-2 py-0.5 text-[10.5px] rounded bg-studio-sec hover:bg-studio-sec-hover text-white border border-studio-pri/50 whitespace-nowrap"
                    >
                      Save Template
                    </button>
                  </div>
                )}
              </div>
              <div className="max-h-[126px] overflow-y-auto studio-scroll space-y-1">
                {graphicPresets.map((preset) => (
                  <div
                    key={preset.id}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-studio-card/85 border border-white/[0.06] hover:border-studio-pri/45 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setDraft({ ...preset.config })}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="text-[11px] text-white truncate">{preset.name}</div>
                      <div className="text-[10px] text-zinc-400 truncate">
                        {preset.config.headline} — {preset.config.subtitle}
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      {onTriggerGraphicLive && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraft({ ...preset.config });
                            onTriggerGraphicLive(preset.config, preset.name);
                          }}
                          className="px-2 py-0.5 text-[10px] rounded bg-studio-sec hover:bg-studio-sec-hover text-white border border-studio-pri/50"
                        >
                          On Air
                        </button>
                      )}
                      {onDeleteGraphicPreset && (
                        <button
                          type="button"
                          onClick={() => onDeleteGraphicPreset(preset.id)}
                          title="Delete template"
                          className="p-0.5 text-zinc-400 hover:text-rose-400 rounded"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Graphic Template</label>
              <select
                value={draft.template}
                onChange={(e) => setDraft({ ...draft, template: e.target.value as TitleTemplate })}
                className="w-full px-2.5 py-1.5 text-xs bg-studio-bg border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri"
              >
                <option value="lower-third-news">News Lower Third</option>
                <option value="lower-third-modern">Modern Lower Third</option>
                <option value="scoreboard">Sports Scoreboard</option>
                <option value="ticker">Scrolling Ticker</option>
                <option value="social-card">Social Comment Card</option>
                <option value="station-bug">Corner Station Bug</option>
                <option value="countdown">Countdown Slate</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1">Headline / Badge Text</label>
              <input
                type="text"
                value={draft.headline}
                onChange={(e) => setDraft({ ...draft, headline: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-studio-bg border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1">Subtitle / Ticker Copy</label>
              <input
                type="text"
                value={draft.subtitle}
                onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-studio-bg border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri"
              />
            </div>

            {draft.template === 'scoreboard' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Home Team & Score</label>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={draft.homeTeam || 'HOME'}
                      onChange={(e) => setDraft({ ...draft, homeTeam: e.target.value })}
                      className="w-2/3 px-2 py-1 text-xs bg-studio-bg border border-white/10 rounded-md text-white"
                    />
                    <input
                      type="number"
                      value={draft.homeScore ?? 0}
                      onChange={(e) => setDraft({ ...draft, homeScore: parseInt(e.target.value, 10) || 0 })}
                      className="w-1/3 px-2 py-1 text-xs bg-studio-bg border border-white/10 rounded-md text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Away Team & Score</label>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={draft.awayTeam || 'AWAY'}
                      onChange={(e) => setDraft({ ...draft, awayTeam: e.target.value })}
                      className="w-2/3 px-2 py-1 text-xs bg-studio-bg border border-white/10 rounded-md text-white"
                    />
                    <input
                      type="number"
                      value={draft.awayScore ?? 0}
                      onChange={(e) => setDraft({ ...draft, awayScore: parseInt(e.target.value, 10) || 0 })}
                      className="w-1/3 px-2 py-1 text-xs bg-studio-bg border border-white/10 rounded-md text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-zinc-300 mb-1">Accent Color</label>
                <input
                  type="color"
                  value={draft.accentColor}
                  onChange={(e) => setDraft({ ...draft, accentColor: e.target.value })}
                  className="w-full h-8 bg-studio-bg border border-white/10 rounded-md cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-300 mb-1">Text Color</label>
                <input
                  type="color"
                  value={draft.textColor}
                  onChange={(e) => setDraft({ ...draft, textColor: e.target.value })}
                  className="w-full h-8 bg-studio-bg border border-white/10 rounded-md cursor-pointer"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  onCreateTitleInput(`GFX · ${draft.headline.slice(0, 16) || 'Title'}`, draft);
                  onClose();
                }}
                className="px-3 py-1.5 text-xs font-medium bg-zinc-800 hover:bg-studio-sec/70 hover:backdrop-blur-md text-white border border-white/10 hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] rounded-md transition-all"
              >
                Save as New Input
              </button>
              <button
                type="button"
                onClick={() => {
                  if (selectedId) onUpdateTitle(selectedId, draft);
                  onClose();
                }}
                className="px-4 py-1.5 text-xs font-semibold bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded-md transition-all"
              >
                Update Selected
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   MAIN STUDIO SETTINGS MODAL (16-Tab Left-Aligned Broadcast Settings Menu)
   ============================================================================ */
export type StudioSettingsTab =
  | 'display'
  | 'outputs'
  | 'options'
  | 'performance'
  | 'decoders'
  | 'recording'
  | 'external'
  | 'audio'
  | 'audio-outputs'
  | 'web-controller'
  | 'video-calls'
  | 'shortcuts'
  | 'alerts'
  | 'feedback'
  | 'about';

const SETTINGS_MENU_ITEMS: { id: StudioSettingsTab; label: string }[] = [
  { id: 'display', label: 'Display' },
  { id: 'outputs', label: 'Outputs / NDI / SRT / OMT' },
  { id: 'options', label: 'Options' },
  { id: 'performance', label: 'Performance' },
  { id: 'decoders', label: 'Decoders' },
  { id: 'recording', label: 'Recording' },
  { id: 'external', label: 'External Output' },
  { id: 'audio', label: 'Audio' },
  { id: 'audio-outputs', label: 'Audio Outputs' },
  { id: 'web-controller', label: 'Web Controller' },
  { id: 'video-calls', label: 'Video Calls' },
  { id: 'shortcuts', label: 'Shortcuts' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'feedback', label: 'Feedback' },
  { id: 'about', label: 'About' },
];

const SETTINGS_AUDIO_BUS_IDS: AudioBusId[] = ['A', 'B', 'C', 'D'];

function formatBusGainDb(v: number): string {
  if (v <= 0.005) return '-∞ dB';
  const db = 20 * Math.log10(v);
  return `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

interface StudioSettingsModalProps {
  open: boolean;
  minimized?: boolean;
  onMinimize?: () => void;
  onFocus?: () => void;
  zIndex?: number;
  isFocused?: boolean;
  initialTab: StudioSettingsTab;
  onClose: () => void;
  onSaveSettings: () => void;
  preferences?: StudioPreferences;
  onUpdatePreferences?: (patch: Partial<StudioPreferences>) => void;
  onResetPreferences?: () => void;
  onImportSettingsJson?: (jsonText: string) => void;
  onExportSettingsJson?: () => void;
  recordConfig?: RecordConfig;
  onUpdateRecordConfig?: (cfg: RecordConfig) => void;
  onOpenExternalOutput?: () => void;
  verticalConfig: VerticalConfig;
  onUpdateVerticalConfig: (cfg: VerticalConfig) => void;
  isVerticalStreaming: boolean;
  verticalStreamState?: StreamConnectionState;
  verticalStreamMessage?: string;
  onToggleVerticalStreaming: () => void;
  inputs: BroadcastInput[];
  onUpdateInput?: (id: string, updater: (inp: BroadcastInput) => BroadcastInput) => void;
  busLevels?: Record<AudioBusId, number>;
  masterVolume: number;
  masterMuted: boolean;
  onMasterVolumeChange: (v: number) => void;
  onToggleMasterMute: () => void;
  audioMasterSettings: AudioMasterSettings;
  onUpdateAudioMasterSettings: (patch: Partial<AudioMasterSettings>) => void;
  stingerConfig: StingerConfig;
  onUpdateStingerConfig: (patch: Partial<StingerConfig>) => void;
  showGuides: boolean;
  onToggleGuides: () => void;
  transitionType: TransitionType;
  onChangeTransitionType: (t: TransitionType) => void;
  transitionDuration: number;
  onChangeTransitionDuration: (ms: number) => void;
  shortcuts: ShortcutBinding[];
  onUpdateShortcut: (id: string, key: string) => void;
  onResetShortcuts: () => void;
  presets: StudioPreset[];
  onSavePreset: (name: string) => void;
  onLoadPreset: (id: string) => void;
  onDeletePreset: (id: string) => void;
  onResetStudio: () => void;
  remoteClientsCount?: number;
  ndiSrtStatus?: NdiSrtRuntimeStatus;
  omtStatus?: OmtRuntimeStatus;
  onExportShowFile?: () => void;
  onImportShowFile?: (jsonText: string) => void;
  desktopDisplays?: DesktopDisplayInfo[];
  audioOutputDevices?: Array<{ deviceId: string; label: string }>;
  onRefreshAudioDevices?: () => void;
  onAddVideoCall?: (name: string, options?: { passwordEnabled?: boolean; password?: string }) => void;
  onConnectToCall?: (payload: { name: string; targetUrl: string; password?: string }) => void;
  onUpdateCallPassword?: (inputId: string, enabled: boolean, password?: string) => void;
  onRenameCall?: (inputId: string, nextName: string) => void;
  onCopyCallInvite?: (inputId: string) => void;
  onReconnectCallGuest?: (inputId: string) => void;
  onDeleteCallLink?: (inputId: string) => void;
  onCopyAllCallLinks?: () => void;
  onToggleCallReturnFeed?: (inputId: string) => void;
  callReturnFeedSettings?: CallReturnFeedSettings;
  onUpdateCallReturnFeedSettings?: (patch: Partial<CallReturnFeedSettings>) => void;
  callMasterControls?: CallMasterControls;
  onUpdateCallMasterControls?: (patch: Partial<CallMasterControls>) => void;
  onReconnectAllCallGuests?: () => void;
  onDisconnectAllCallGuests?: () => void;
  onPopOutVideoCalls?: () => void;
}

export const StudioSettingsModal: React.FC<StudioSettingsModalProps> = ({
  open,
  minimized = false,
  onMinimize,
  onFocus,
  zIndex = 50,
  isFocused = true,
  initialTab,
  onClose,
  onSaveSettings,
  preferences = INITIAL_STUDIO_PREFERENCES,
  onUpdatePreferences,
  onResetPreferences,
  onImportSettingsJson,
  onExportSettingsJson,
  recordConfig,
  onUpdateRecordConfig,
  onOpenExternalOutput,
  verticalConfig,
  onUpdateVerticalConfig,
  isVerticalStreaming,
  verticalStreamState = 'idle',
  verticalStreamMessage = '',
  onToggleVerticalStreaming,
  inputs,
  onUpdateInput,
  busLevels = { A: 0, B: 0, C: 0, D: 0 },
  masterVolume,
  masterMuted,
  onMasterVolumeChange,
  onToggleMasterMute,
  audioMasterSettings,
  onUpdateAudioMasterSettings,
  stingerConfig,
  onUpdateStingerConfig,
  showGuides,
  onToggleGuides,
  transitionType,
  onChangeTransitionType,
  transitionDuration,
  onChangeTransitionDuration,
  shortcuts,
  onUpdateShortcut,
  onResetShortcuts,
  presets,
  onSavePreset,
  onLoadPreset,
  onDeletePreset,
  onResetStudio,
  remoteClientsCount = 0,
  ndiSrtStatus = INITIAL_NDI_SRT_STATUS,
  omtStatus = INITIAL_OMT_STATUS,
  onExportShowFile,
  onImportShowFile,
  desktopDisplays = [],
  audioOutputDevices = [],
  onRefreshAudioDevices,
  onAddVideoCall,
  onConnectToCall,
  onUpdateCallPassword,
  onRenameCall,
  onCopyCallInvite,
  onReconnectCallGuest,
  onDeleteCallLink,
  onCopyAllCallLinks,
  onToggleCallReturnFeed,
  callReturnFeedSettings,
  onUpdateCallReturnFeedSettings,
  callMasterControls,
  onUpdateCallMasterControls,
  onReconnectAllCallGuests,
  onDisconnectAllCallGuests,
  onPopOutVideoCalls,
}) => {
  const [tab, setTab] = useState<StudioSettingsTab>(initialTab);
  const [outputsSubTab, setOutputsSubTab] = useState<'outputs' | 'ndi' | 'srt' | 'omt'>('outputs');
  const [presetName, setPresetName] = useState('Main Show Layout');
  const [rebindingId, setRebindingId] = useState<string | null>(null);
  const [copiedRemoteUrl, setCopiedRemoteUrl] = useState(false);
  const [copiedNdiUrl, setCopiedNdiUrl] = useState(false);
  const [copiedSrtUrl, setCopiedSrtUrl] = useState(false);
  const [copiedOmtUrl, setCopiedOmtUrl] = useState(false);
  const [midiLearningAction, setMidiLearningAction] = useState<MidiActionType | null>(null);
  const [midiDeviceNames, setMidiDeviceNames] = useState<string[]>([]);
  const [lanInfo, setLanInfo] = useState<{
    lanEnabled: boolean;
    lanUrl: string;
    restartRequired: boolean;
  } | null>(null);
  const [feedbackCategory, setFeedbackCategory] = useState<'feedback' | 'bug' | 'feature'>('feedback');
  const [feedbackTitle, setFeedbackTitle] = useState('');
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [feedbackContact, setFeedbackContact] = useState('');
  const [feedbackIncludeEnv, setFeedbackIncludeEnv] = useState(true);
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<{
    issueNumber?: number;
    issueUrl?: string;
  } | null>(null);
  const [feedbackConfigured, setFeedbackConfigured] = useState<boolean | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const importShowInputRef = useRef<HTMLInputElement | null>(null);

  const patchPrefs = (patch: Partial<StudioPreferences>) => {
    onUpdatePreferences?.(patch);
  };

  useEffect(() => {
    if (!open) return;
    setMidiDeviceNames(studioMidiEngine.getDevices().map((d) => d.name));
    if (typeof window !== 'undefined' && window.switchboardDesktop?.getLanConfig) {
      void window.switchboardDesktop
        .getLanConfig()
        .then((cfg) =>
          setLanInfo({
            lanEnabled: Boolean(cfg.enabled),
            lanUrl: cfg.lanUrl || window.location.origin,
            restartRequired: false,
          })
        )
        .catch(() => {});
    }
  }, [open, tab]);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setRebindingId(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || tab !== 'feedback') return;
    let active = true;
    void fetch('/api/feedback/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (active && data && typeof data.configured === 'boolean') {
          setFeedbackConfigured(data.configured);
        }
      })
      .catch(() => {
        if (active) setFeedbackConfigured(null);
      });
    return () => {
      active = false;
    };
  }, [open, tab]);

  useEffect(() => {
    if (!open || !rebindingId) return;
    const onCaptureKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRebindingId(null);
        return;
      }
      if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') {
        return;
      }
      const nextKey = e.code === 'Space' ? 'Space' : e.key.length === 1 ? e.key.toLowerCase() : e.key;
      onUpdateShortcut(rebindingId, nextKey);
      setRebindingId(null);
    };
    window.addEventListener('keydown', onCaptureKey, true);
    return () => window.removeEventListener('keydown', onCaptureKey, true);
  }, [open, rebindingId, onUpdateShortcut]);

  if (!open) return null;

  const resolvedBuses: Record<AudioBusId, AudioBusState> =
    audioMasterSettings.buses ?? DEFAULT_AUDIO_BUSES();
  const audioCapableInputs = inputs.filter(inputHasAudio);

  const updateAudioBus = (busId: AudioBusId, patch: Partial<AudioBusState>) => {
    const current = audioMasterSettings.buses ?? DEFAULT_AUDIO_BUSES();
    onUpdateAudioMasterSettings({
      buses: {
        ...current,
        [busId]: { ...current[busId], ...patch },
      },
    });
  };

  const toggleInputToBus = (inputId: string, busId: AudioBusId) => {
    if (!onUpdateInput) return;
    onUpdateInput(inputId, (c) => {
      const currentBuses: AudioBusRouting = c.audio.buses ?? {
        M: true,
        A: false,
        B: false,
        C: false,
        D: false,
      };
      return {
        ...c,
        audio: {
          ...c.audio,
          buses: {
            ...currentBuses,
            [busId]: !currentBuses[busId],
          },
        },
      };
    });
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportSettingsJson?.(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const selectClass =
    'w-full px-2.5 py-1.5 text-xs bg-studio-bg border border-white/15 rounded text-zinc-100 focus:outline-none focus:border-studio-pri';
  const inputClass =
    'w-full px-2.5 py-1.5 text-xs bg-studio-bg border border-white/15 rounded text-zinc-100 focus:outline-none focus:border-studio-pri';
  const checkboxClass = 'w-3.5 h-3.5 accent-studio-pri rounded cursor-pointer';

  return (
    <FloatingStudioWindow
      open={open}
      minimized={minimized}
      onMinimize={() => onMinimize?.()}
      onClose={onClose}
      onFocus={() => onFocus?.()}
      zIndex={zIndex}
      isFocused={isFocused}
      title="Settings"
      subtitle="Studio preferences, outputs, audio & video calls"
      icon={<Settings className="w-4 h-4 text-studio-pri-hi" />}
      initialWidth={1020}
      initialHeight={660}
      initialOffsetX={24}
      initialOffsetY={12}
      minWidth={680}
      minHeight={440}
      standout
    >
      <div className="w-full h-full bg-studio-card flex flex-col min-h-0">
        {/* Left Vertical Sidebar + Right Settings Panel */}
        <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
          <nav
            aria-label="Settings Menu"
            className="shrink-0 sm:w-[208px] bg-studio-bg border-b sm:border-b-0 sm:border-r border-white/[0.08] py-1 flex sm:flex-col items-stretch overflow-x-auto sm:overflow-y-auto studio-scroll"
          >
            {SETTINGS_MENU_ITEMS.map((item) => {
              const isActive = tab === item.id;
              const videoCallCount =
                item.id === 'video-calls'
                  ? inputs.filter((i) => i.type === 'videocall').length
                  : 0;
              const hasLiveVideoCall =
                item.id === 'video-calls' &&
                inputs.some((i) => i.type === 'videocall' && i.callState === 'live');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`px-4 py-[7px] text-[12px] text-left whitespace-nowrap transition-colors border-l-2 flex items-center justify-between gap-2 ${
                    isActive
                      ? 'bg-studio-sec text-white font-medium border-l-studio-pri-hi'
                      : 'border-l-transparent text-zinc-300 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <span>{item.label}</span>
                  {videoCallCount > 0 && (
                    <span
                      className={`px-1.5 py-0 text-[9.5px] font-mono-tabular rounded ${
                        hasLiveVideoCall
                          ? 'bg-emerald-600/90 text-white'
                          : 'bg-zinc-800 text-zinc-200'
                      }`}
                    >
                      {videoCallCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex-1 min-w-0 p-5 overflow-y-auto studio-scroll bg-studio-card">
            {/* 1. DISPLAY */}
            {tab === 'display' && (
              <div className="max-w-xl mx-auto space-y-3.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Theme:</label>
                  <select
                    value={preferences.theme}
                    onChange={(e) =>
                      patchPrefs({ theme: e.target.value as StudioPreferences['theme'] })
                    }
                    className={selectClass}
                  >
                    <option value="twitter-dark">Slate Navy &amp; Orange (Default)</option>
                    <option value="bold-tech">Bold Tech (tweakcn)</option>
                    <option value="cosmic-night">Cosmic Night (tweakcn)</option>
                    <option value="cobalt-dark">Switchboard Cobalt Dark</option>
                    <option value="obsidian-slate">Obsidian Broadcast Slate</option>
                    <option value="midnight-blue">Midnight Studio Blue</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Preview Colour:</label>
                  <div className="flex items-center gap-5">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="color"
                        value={preferences.previewColor}
                        onChange={(e) => patchPrefs({ previewColor: e.target.value })}
                        className="w-7 h-7 rounded border border-white/20 bg-transparent cursor-pointer"
                      />
                      <span className="font-mono-tabular text-[11px] text-zinc-400">
                        {preferences.previewColor.toUpperCase()}
                      </span>
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-zinc-300">Output Colour:</span>
                      <input
                        type="color"
                        value={preferences.outputColor}
                        onChange={(e) => patchPrefs({ outputColor: e.target.value })}
                        className="w-7 h-7 rounded border border-white/20 bg-transparent cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Master Frame Rate:</label>
                  <select
                    value={preferences.masterFrameRate}
                    onChange={(e) =>
                      patchPrefs({
                        masterFrameRate: e.target.value as StudioPreferences['masterFrameRate'],
                      })
                    }
                    className={selectClass}
                  >
                    <option value="PAL 25p">PAL 25p</option>
                    <option value="NTSC 29.97p">NTSC 29.97p</option>
                    <option value="NTSC 30p">NTSC 30p</option>
                    <option value="PAL 50p">PAL 50p</option>
                    <option value="NTSC 59.94p">NTSC 59.94p</option>
                    <option value="60p">60p</option>
                    <option value="24p">24p</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Output Size:</label>
                  <select
                    value={preferences.outputSize}
                    onChange={(e) =>
                      patchPrefs({ outputSize: e.target.value as VideoResolution })
                    }
                    className={selectClass}
                  >
                    {VIDEO_RESOLUTIONS.map((res) => (
                      <option key={res.value} value={res.value}>
                        {res.value} ({res.label})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Output Aspect Ratio:</label>
                  <select
                    value={preferences.outputAspectRatio}
                    onChange={(e) =>
                      patchPrefs({
                        outputAspectRatio: e.target.value as StudioPreferences['outputAspectRatio'],
                      })
                    }
                    className={selectClass}
                  >
                    <option value="Widescreen">Widescreen (16:9)</option>
                    <option value="Standard">Standard (4:3)</option>
                    <option value="Vertical">Vertical (9:16)</option>
                    <option value="Cinema">Cinema (21:9)</option>
                  </select>
                </div>

                <div className="pt-2 border-t border-white/[0.07] space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-start gap-2 sm:gap-3">
                    <span className="sm:text-right sm:pt-2 font-semibold text-zinc-200">Fullscreen:</span>
                    <div className="grid grid-cols-2 gap-2">
                      {([1, 2] as const).map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() =>
                            patchPrefs({
                              fullscreenSlot: slot,
                              fullscreenDisplay:
                                slot === 1
                                  ? preferences.fullscreen1Display || preferences.fullscreenDisplay || 'Display 2'
                                  : preferences.fullscreen2Display || 'Display 3',
                            })
                          }
                          className={`py-2 px-3 rounded border text-center text-xs font-semibold transition-all ${
                            preferences.fullscreenSlot === slot
                              ? 'bg-studio-sec text-white border-studio-pri/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                              : 'bg-studio-elev text-zinc-300 border-white/10 hover:bg-studio-sec/50 hover:text-white'
                          }`}
                        >
                          Fullscreen {slot}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <label className="sm:text-right text-zinc-300">Fullscreen 1 Display:</label>
                    <select
                      value={preferences.fullscreen1Display || preferences.fullscreenDisplay || 'Display 2'}
                      onChange={(e) =>
                        patchPrefs({
                          fullscreen1Display: e.target.value,
                          ...(preferences.fullscreenSlot === 1
                            ? { fullscreenDisplay: e.target.value }
                            : {}),
                        })
                      }
                      className={selectClass}
                    >
                      {desktopDisplays.length > 0 ? (
                        desktopDisplays.map((d, idx) => {
                          const displayNum = (d.index ?? idx) + 1;
                          return (
                            <option key={d.id} value={`Display ${displayNum}`}>
                              {displayNum} · {d.label} ({d.bounds.width}×{d.bounds.height}
                              {d.primary ? ', Primary' : ''})
                            </option>
                          );
                        })
                      ) : (
                        <>
                          <option value="Display 1">1 (Primary Monitor)</option>
                          <option value="Display 2">2 (Secondary Output)</option>
                          <option value="Display 3">3 (Stage / Projector)</option>
                        </>
                      )}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <label className="sm:text-right text-zinc-300">Fullscreen 2 Display:</label>
                    <select
                      value={preferences.fullscreen2Display || 'Display 3'}
                      onChange={(e) =>
                        patchPrefs({
                          fullscreen2Display: e.target.value,
                          ...(preferences.fullscreenSlot === 2
                            ? { fullscreenDisplay: e.target.value }
                            : {}),
                        })
                      }
                      className={selectClass}
                    >
                      {desktopDisplays.length > 0 ? (
                        desktopDisplays.map((d, idx) => {
                          const displayNum = (d.index ?? idx) + 1;
                          return (
                            <option key={d.id} value={`Display ${displayNum}`}>
                              {displayNum} · {d.label} ({d.bounds.width}×{d.bounds.height}
                              {d.primary ? ', Primary' : ''})
                            </option>
                          );
                        })
                      ) : (
                        <>
                          <option value="Display 1">1 (Primary Monitor)</option>
                          <option value="Display 2">2 (Secondary Output)</option>
                          <option value="Display 3">3 (Stage / Projector)</option>
                        </>
                      )}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <label className="sm:text-right text-zinc-300">Position:</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={preferences.customPositionEnabled}
                        onChange={(e) =>
                          patchPrefs({ customPositionEnabled: e.target.checked })
                        }
                        className={checkboxClass}
                      />
                      <div className="grid grid-cols-4 gap-1.5 flex-1">
                        {(
                          [
                            ['positionX', 'X'],
                            ['positionY', 'Y'],
                            ['positionW', 'W'],
                            ['positionH', 'H'],
                          ] as const
                        ).map(([key, ph]) => (
                          <input
                            key={key}
                            type="number"
                            disabled={!preferences.customPositionEnabled}
                            value={preferences[key]}
                            placeholder={ph}
                            onChange={(e) =>
                              patchPrefs({ [key]: parseInt(e.target.value, 10) || 0 })
                            }
                            className="px-2 py-1 text-xs font-mono-tabular bg-studio-bg border border-white/15 rounded text-zinc-200 disabled:opacity-40"
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <span />
                    <div className="flex flex-wrap items-center gap-5">
                      <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={preferences.hideCursor}
                          onChange={(e) => patchPrefs({ hideCursor: e.target.checked })}
                          className={checkboxClass}
                        />
                        <span>Hide Cursor</span>
                      </label>
                      <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={preferences.onTop}
                          onChange={(e) => patchPrefs({ onTop: e.target.checked })}
                          className={checkboxClass}
                        />
                        <span>On Top</span>
                      </label>
                      <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={preferences.minimise}
                          onChange={(e) => patchPrefs({ minimise: e.target.checked })}
                          className={checkboxClass}
                        />
                        <span>Minimise</span>
                      </label>
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-white/[0.07] grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Input Size:</label>
                  <select
                    value={preferences.inputSize}
                    onChange={(e) =>
                      patchPrefs({
                        inputSize: e.target.value as StudioPreferences['inputSize'],
                      })
                    }
                    className={selectClass}
                  >
                    <option value="208x156">208x156</option>
                    <option value="256x144">256x144</option>
                    <option value="320x180">320x180</option>
                    <option value="160x90">160x90</option>
                  </select>
                </div>

                {/* Global Broadcast Video Subtitle Styling (Shadow-Only, No Box) */}
                <div className="pt-2 border-t border-white/[0.07] space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <span className="sm:text-right font-semibold text-zinc-200">Video Subtitles:</span>
                    <span className="text-[11px] text-zinc-400">
                      Shadow-only Inter Bold captions (identical on web &amp; desktop apps)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <label className="sm:text-right text-zinc-300">Size / Margin / Shadow:</label>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="space-y-0.5">
                        <div className="flex justify-between text-[10px] text-zinc-400">
                          <span>Size</span>
                          <span className="font-mono-tabular text-studio-pri-hi">
                            {Math.round((preferences.subtitleSizeScale ?? 1) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.7}
                          max={1.5}
                          step={0.05}
                          value={preferences.subtitleSizeScale ?? 1}
                          onChange={(e) =>
                            patchPrefs({ subtitleSizeScale: parseFloat(e.target.value) })
                          }
                          className="studio-slider w-full"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <div className="flex justify-between text-[10px] text-zinc-400">
                          <span>Bottom</span>
                          <span className="font-mono-tabular text-studio-pri-hi">
                            {(preferences.subtitleBottomOffset ?? 5.5).toFixed(1)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={20}
                          step={0.5}
                          value={preferences.subtitleBottomOffset ?? 5.5}
                          onChange={(e) =>
                            patchPrefs({ subtitleBottomOffset: parseFloat(e.target.value) })
                          }
                          className="studio-slider w-full"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <div className="flex justify-between text-[10px] text-zinc-400">
                          <span>Shadow</span>
                          <span className="font-mono-tabular text-studio-pri-hi">
                            {Math.round((preferences.subtitleShadowStrength ?? 1) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.3}
                          max={2.0}
                          step={0.1}
                          value={preferences.subtitleShadowStrength ?? 1}
                          onChange={(e) =>
                            patchPrefs({ subtitleShadowStrength: parseFloat(e.target.value) })
                          }
                          className="studio-slider w-full"
                        />
                      </label>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <label className="sm:text-right text-zinc-300">Caption Color:</label>
                    <div className="flex items-center gap-2">
                      {['#FFFFFF', '#FDE047', '#38BDF8', '#A7F3D0'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => patchPrefs({ subtitleColor: hex })}
                          style={{ backgroundColor: hex }}
                          className={`w-5 h-5 rounded border ${
                            (preferences.subtitleColor || '#FFFFFF') === hex
                              ? 'border-white ring-2 ring-studio-pri'
                              : 'border-white/25'
                          }`}
                        />
                      ))}
                      <input
                        type="color"
                        value={preferences.subtitleColor || '#FFFFFF'}
                        onChange={(e) => patchPrefs({ subtitleColor: e.target.value })}
                        className="w-7 h-6 bg-transparent border-0 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                {preferences.showAdvancedSettings && (
                  <div className="pt-2 border-t border-studio-pri/25 grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <span className="sm:text-right text-studio-pri-hi">Safe Area Guides:</span>
                    <div>
                      <button
                        type="button"
                        onClick={onToggleGuides}
                        className={`px-3 py-1.5 rounded border flex items-center gap-1.5 transition-all ${
                          showGuides
                            ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                            : 'bg-zinc-900 text-zinc-300 border-white/10 hover:text-white'
                        }`}
                      >
                        <Grid className="w-3.5 h-3.5" />
                        <span>{showGuides ? 'Broadcast Safe Guides ON' : 'Broadcast Safe Guides OFF'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 2. OUTPUTS / NDI / SRT (+ Vertical 9:16 Simulcast Output) */}
            {tab === 'outputs' && (() => {
              const ndiReceiverUrl =
                typeof window !== 'undefined' ? `${window.location.origin}/ndi` : '/ndi';
              const omtReceiverUrl =
                typeof window !== 'undefined' ? `${window.location.origin}/omt` : '/omt';
              const srtHostDisplay =
                preferences.srtMode === 'caller'
                  ? preferences.srtHost || '127.0.0.1'
                  : ndiSrtStatus.lanAddresses[0] || '0.0.0.0';
              const srtPreviewUrl =
                ndiSrtStatus.srtUrl ||
                `srt://${srtHostDisplay}:${preferences.srtPort || 9000}?mode=${
                  preferences.srtMode || 'listener'
                }&latency=${(preferences.srtLatencyMs || 120) * 1000}`;

              return (
                <div className="space-y-4 text-xs">
                  {/* Top Tabs: Outputs | NDI | SRT | OMT */}
                  <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-zinc-950 border border-white/10">
                    {(
                      [
                        { id: 'outputs', label: 'Outputs' },
                        { id: 'ndi', label: 'NDI' },
                        { id: 'srt', label: 'SRT' },
                        { id: 'omt', label: 'OMT' },
                      ] as const
                    ).map((st) => {
                      const active = outputsSubTab === st.id;
                      const dotColor =
                        st.id === 'ndi' && ndiSrtStatus.ndiState === 'live'
                          ? 'bg-emerald-400'
                          : st.id === 'srt' && ndiSrtStatus.srtState === 'live'
                          ? 'bg-emerald-400'
                          : st.id === 'omt' && omtStatus.state === 'live'
                          ? 'bg-sky-400'
                          : null;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setOutputsSubTab(st.id)}
                          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                            active
                              ? 'bg-studio-sec/90 text-white border-studio-pri/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                              : 'text-zinc-400 hover:text-white border-transparent hover:bg-white/[0.04]'
                          }`}
                        >
                          {dotColor && <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />}
                          <span>{st.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Output 1 & Output 2 NDI Routing */}
                  {outputsSubTab === 'ndi' && (
                  <div className="p-3.5 bg-studio-bg border border-white/[0.08] rounded-lg space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Wifi className="w-3.5 h-3.5 text-studio-pri-hi" />
                        <span className="font-semibold text-white">Studio Video Outputs &amp; NDI Broadcast</span>
                      </div>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-mono-tabular rounded border ${
                          ndiSrtStatus.ndiState === 'live'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : ndiSrtStatus.ndiState === 'connecting'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                            : ndiSrtStatus.ndiState === 'error'
                            ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                            : 'bg-zinc-900 text-zinc-400 border-white/10'
                        }`}
                      >
                        {ndiSrtStatus.ndiState === 'live'
                          ? `NDI LIVE · ${ndiSrtStatus.receiverCount} RX · ${ndiSrtStatus.ndiBitrateKbps} kbps`
                          : ndiSrtStatus.ndiMessage || 'NDI Standby'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-md bg-zinc-950/75 border border-white/[0.07]">
                      <label className="flex items-center gap-2 text-zinc-100 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={preferences.ndiEnabled}
                          onChange={(e) => patchPrefs({ ndiEnabled: e.target.checked })}
                          className={checkboxClass}
                        />
                        <span>Enable NDI Output Feed (Synced with bottom NDI toggle)</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <a
                          href="/ndi"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 rounded bg-studio-sec/80 hover:bg-studio-sec-hover text-white border border-studio-pri/50 text-[11px] font-medium flex items-center gap-1 transition-colors"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Open NDI Receiver</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(ndiReceiverUrl).catch(() => {});
                            setCopiedNdiUrl(true);
                            window.setTimeout(() => setCopiedNdiUrl(false), 1800);
                          }}
                          className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white border border-white/10 text-[11px] flex items-center gap-1 transition-colors"
                        >
                          {copiedNdiUrl ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedNdiUrl ? 'Copied' : 'Copy URL'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-2.5 rounded-md bg-zinc-950/60 border border-white/[0.06] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-zinc-200">Output 1</span>
                          <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={preferences.ndiOutput1Enabled ?? true}
                              onChange={(e) => patchPrefs({ ndiOutput1Enabled: e.target.checked })}
                              className={checkboxClass}
                            />
                            <span>NDI Ch 1</span>
                          </label>
                        </div>
                        <div>
                          <label className="block text-[10.5px] text-zinc-400 mb-1">Source</label>
                          <select
                            value={preferences.output1Source}
                            onChange={(e) =>
                              patchPrefs({
                                output1Source: e.target.value as StudioPreferences['output1Source'],
                              })
                            }
                            className={selectClass}
                          >
                            <option value="Output">Program Output</option>
                            <option value="Preview">Preview</option>
                            <option value="MultiView">MultiView</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10.5px] text-zinc-400 mb-1">NDI Channel Name</label>
                          <input
                            type="text"
                            value={preferences.ndiOutput1Name ?? 'Switchboard - Output 1 (PGM)'}
                            onChange={(e) => patchPrefs({ ndiOutput1Name: e.target.value })}
                            placeholder="Switchboard - Output 1 (PGM)"
                            className="w-full px-2 py-1 text-xs bg-zinc-900 border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
                          />
                        </div>
                      </div>

                      <div className="p-2.5 rounded-md bg-zinc-950/60 border border-white/[0.06] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-zinc-200">Output 2</span>
                          <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={preferences.ndiOutput2Enabled ?? false}
                              onChange={(e) => patchPrefs({ ndiOutput2Enabled: e.target.checked })}
                              className={checkboxClass}
                            />
                            <span>NDI Ch 2</span>
                          </label>
                        </div>
                        <div>
                          <label className="block text-[10.5px] text-zinc-400 mb-1">Source</label>
                          <select
                            value={preferences.output2Source}
                            onChange={(e) =>
                              patchPrefs({
                                output2Source: e.target.value as StudioPreferences['output2Source'],
                              })
                            }
                            className={selectClass}
                          >
                            <option value="Preview">Preview</option>
                            <option value="Output">Program Output</option>
                            <option value="MultiView">MultiView</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10.5px] text-zinc-400 mb-1">NDI Channel Name</label>
                          <input
                            type="text"
                            value={preferences.ndiOutput2Name ?? 'Switchboard - Output 2 (PVW)'}
                            onChange={(e) => patchPrefs({ ndiOutput2Name: e.target.value })}
                            placeholder="Switchboard - Output 2 (PVW)"
                            className="w-full px-2 py-1 text-xs bg-zinc-900 border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                  )}

                  {/* SRT Transport Output */}
                  {outputsSubTab === 'srt' && (
                  <div className="p-3.5 bg-studio-bg border border-white/[0.08] rounded-lg space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Radio className="w-3.5 h-3.5 text-studio-pri-hi" />
                        <span className="font-semibold text-white">SRT Transport Output (MPEG-TS over UDP)</span>
                      </div>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-mono-tabular rounded border ${
                          ndiSrtStatus.srtState === 'live'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : ndiSrtStatus.srtState === 'connecting'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                            : ndiSrtStatus.srtState === 'error'
                            ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                            : 'bg-zinc-900 text-zinc-400 border-white/10'
                        }`}
                      >
                        {ndiSrtStatus.srtState === 'live'
                          ? `SRT LIVE · ${ndiSrtStatus.srtBitrateKbps} kbps`
                          : ndiSrtStatus.srtMessage || 'SRT Standby'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="flex items-center gap-2 text-zinc-100 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={preferences.srtEnabled}
                          onChange={(e) => patchPrefs({ srtEnabled: e.target.checked })}
                          className={checkboxClass}
                        />
                        <span>Enable SRT Output (Feeds Output 1 + Master Audio)</span>
                      </label>
                      {!ndiSrtStatus.srtSupported && (
                        <span className="text-[10.5px] text-amber-400">
                          SRT protocol unavailable in server FFmpeg build
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[10.5px] text-zinc-400 mb-1">SRT Mode</label>
                        <select
                          value={preferences.srtMode ?? 'listener'}
                          onChange={(e) =>
                            patchPrefs({ srtMode: e.target.value as 'listener' | 'caller' })
                          }
                          className={selectClass}
                        >
                          <option value="listener">Listener</option>
                          <option value="caller">Caller</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10.5px] text-zinc-400 mb-1">Port</label>
                        <input
                          type="number"
                          min={1024}
                          max={65535}
                          value={preferences.srtPort}
                          onChange={(e) =>
                            patchPrefs({
                              srtPort: Math.max(1024, Math.min(65535, parseInt(e.target.value, 10) || 9000)),
                            })
                          }
                          className="w-full px-2 py-1 text-xs font-mono-tabular bg-zinc-900 border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] text-zinc-400 mb-1">Latency (ms)</label>
                        <input
                          type="number"
                          min={20}
                          max={4000}
                          value={preferences.srtLatencyMs ?? 120}
                          onChange={(e) =>
                            patchPrefs({
                              srtLatencyMs: Math.max(20, Math.min(4000, parseInt(e.target.value, 10) || 120)),
                            })
                          }
                          className="w-full px-2 py-1 text-xs font-mono-tabular bg-zinc-900 border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] text-zinc-400 mb-1">Bitrate (kbps)</label>
                        <input
                          type="number"
                          min={1000}
                          max={25000}
                          step={500}
                          value={preferences.srtBitrateKbps ?? 6000}
                          onChange={(e) =>
                            patchPrefs({
                              srtBitrateKbps: Math.max(1000, Math.min(25000, parseInt(e.target.value, 10) || 6000)),
                            })
                          }
                          className="w-full px-2 py-1 text-xs font-mono-tabular bg-zinc-900 border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
                        />
                      </div>
                    </div>

                    {(preferences.srtMode ?? 'listener') === 'caller' && (
                      <div>
                        <label className="block text-[10.5px] text-zinc-400 mb-1">
                          Remote SRT Hostname or IP Address
                        </label>
                        <input
                          type="text"
                          value={preferences.srtHost ?? ''}
                          onChange={(e) => patchPrefs({ srtHost: e.target.value })}
                          placeholder="e.g. 192.168.1.50 or srt.example.com"
                          className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-zinc-900 border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
                        />
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      <div className="flex-1 px-2.5 py-1.5 rounded bg-zinc-950 border border-white/10 font-mono-tabular text-[11px] text-studio-pri-hi truncate">
                        {srtPreviewUrl}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(srtPreviewUrl).catch(() => {});
                          setCopiedSrtUrl(true);
                          window.setTimeout(() => setCopiedSrtUrl(false), 1800);
                        }}
                        className="px-2.5 py-1.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white border border-white/10 text-[11px] flex items-center gap-1 shrink-0 transition-colors"
                      >
                        {copiedSrtUrl ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedSrtUrl ? 'Copied' : 'Copy SRT'}</span>
                      </button>
                    </div>
                  </div>
                  )}

                  {/* OMT (Open Media Transport) Output */}
                  {outputsSubTab === 'omt' && (
                  <div className="p-3.5 bg-studio-bg border border-white/[0.08] rounded-lg space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Wifi className="w-3.5 h-3.5 text-sky-400" />
                        <span className="font-semibold text-white">OMT — Open Media Transport (OMT/1.0 LAN)</span>
                      </div>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-mono-tabular rounded border ${
                          omtStatus.state === 'live'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : omtStatus.state === 'connecting'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                            : omtStatus.state === 'error'
                            ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                            : 'bg-zinc-900 text-zinc-400 border-white/10'
                        }`}
                      >
                        {omtStatus.state === 'live'
                          ? `OMT LIVE · ${omtStatus.receiverCount} RX · ${omtStatus.bitrateKbps} kbps`
                          : omtStatus.message || 'OMT Standby'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-md bg-zinc-950/75 border border-white/[0.07]">
                      <label className="flex items-center gap-2 text-zinc-100 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(preferences.omtEnabled)}
                          onChange={(e) => patchPrefs({ omtEnabled: e.target.checked })}
                          className={checkboxClass}
                        />
                        <span>Enable OMT Output (Discovery &amp; Low-Latency LAN Relay)</span>
                      </label>
                      <span className="text-[10px] font-mono-tabular text-zinc-400">
                        mDNS: _omt._tcp.local. · TCP {preferences.omtDiscoveryPort ?? 6399} / {preferences.omtStreamPortBase ?? 6400}–{(preferences.omtStreamPortBase ?? 6400) + 200}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="p-2.5 rounded bg-zinc-950/60 border border-white/[0.07] space-y-2">
                        <label className="flex items-center gap-2 text-zinc-200 font-medium cursor-pointer">
                          <input
                            type="checkbox"
                            checked={preferences.omtOutput1Enabled ?? true}
                            onChange={(e) => patchPrefs({ omtOutput1Enabled: e.target.checked })}
                            className={checkboxClass}
                          />
                          <span>OMT Channel 1</span>
                        </label>
                        <input
                          type="text"
                          value={preferences.omtOutput1Name ?? 'Switchboard - OMT 1 (PGM)'}
                          onChange={(e) => patchPrefs({ omtOutput1Name: e.target.value })}
                          placeholder="OMT 1 Stream Name"
                          className="w-full px-2 py-1 text-[11px] bg-zinc-900 border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
                        />
                        <select
                          value={preferences.omtOutput1Source ?? 'Output'}
                          onChange={(e) =>
                            patchPrefs({ omtOutput1Source: e.target.value as OutputSourceChoice })
                          }
                          className={selectClass}
                        >
                          <option value="Output">Program (Output 1)</option>
                          <option value="Preview">Preview</option>
                          <option value="MultiView">MultiView</option>
                        </select>
                      </div>

                      <div className="p-2.5 rounded bg-zinc-950/60 border border-white/[0.07] space-y-2">
                        <label className="flex items-center gap-2 text-zinc-200 font-medium cursor-pointer">
                          <input
                            type="checkbox"
                            checked={preferences.omtOutput2Enabled ?? false}
                            onChange={(e) => patchPrefs({ omtOutput2Enabled: e.target.checked })}
                            className={checkboxClass}
                          />
                          <span>OMT Channel 2</span>
                        </label>
                        <input
                          type="text"
                          value={preferences.omtOutput2Name ?? 'Switchboard - OMT 2 (PVW)'}
                          onChange={(e) => patchPrefs({ omtOutput2Name: e.target.value })}
                          placeholder="OMT 2 Stream Name"
                          className="w-full px-2 py-1 text-[11px] bg-zinc-900 border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
                        />
                        <select
                          value={preferences.omtOutput2Source ?? 'Preview'}
                          onChange={(e) =>
                            patchPrefs({ omtOutput2Source: e.target.value as OutputSourceChoice })
                          }
                          className={selectClass}
                        >
                          <option value="Preview">Preview</option>
                          <option value="Output">Program (Output 1)</option>
                          <option value="MultiView">MultiView</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[10.5px] text-zinc-400 mb-1">Discovery Port</label>
                        <input
                          type="number"
                          min={1024}
                          max={65535}
                          value={preferences.omtDiscoveryPort ?? 6399}
                          onChange={(e) =>
                            patchPrefs({
                              omtDiscoveryPort: Math.max(
                                1024,
                                Math.min(65535, parseInt(e.target.value, 10) || 6399)
                              ),
                            })
                          }
                          className="w-full px-2 py-1 text-xs font-mono-tabular bg-zinc-900 border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] text-zinc-400 mb-1">Stream Port Base</label>
                        <input
                          type="number"
                          min={1024}
                          max={65300}
                          value={preferences.omtStreamPortBase ?? 6400}
                          onChange={(e) =>
                            patchPrefs({
                              omtStreamPortBase: Math.max(
                                1024,
                                Math.min(65300, parseInt(e.target.value, 10) || 6400)
                              ),
                            })
                          }
                          className="w-full px-2 py-1 text-xs font-mono-tabular bg-zinc-900 border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] text-zinc-400 mb-1">Quality Preset</label>
                        <select
                          value={preferences.omtQuality ?? 'High'}
                          onChange={(e) =>
                            patchPrefs({ omtQuality: e.target.value as OmtQualityPreset })
                          }
                          className={selectClass}
                        >
                          <option value="Low">Low (50%)</option>
                          <option value="Medium">Medium (67%)</option>
                          <option value="High">High (85%)</option>
                          <option value="Best">Best (100%)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10.5px] text-zinc-400 mb-1">Audio Format</label>
                        <select
                          value={preferences.omtAudioFormat ?? 'float32'}
                          onChange={(e) =>
                            patchPrefs({ omtAudioFormat: e.target.value as OmtAudioFormat })
                          }
                          className={selectClass}
                        >
                          <option value="float32">PCM Float32 (48kHz)</option>
                          <option value="pcm16">PCM Int16 (48kHz)</option>
                          <option value="off">Video Only</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(preferences.omtAlphaChannel)}
                          onChange={(e) => patchPrefs({ omtAlphaChannel: e.target.checked })}
                          className={checkboxClass}
                        />
                        <span className="text-[11px]">Send Alpha Channel (BGRA / WebP transparency)</span>
                      </label>
                      <span
                        className={`text-[10.5px] ${
                          omtStatus.nativeLibOmtPresent ? 'text-emerald-400' : 'text-amber-300/90'
                        }`}
                      >
                        {omtStatus.nativeLibOmtPresent
                          ? 'Native libomt binary detected (LIBOMT_PATH)'
                          : 'Web/LAN relay active (/ws/omt). For native vMix 29 / OBS OMT discovery, set LIBOMT_PATH on the host.'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <div className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded bg-zinc-950 border border-white/10 font-mono-tabular text-[11px] text-sky-300 truncate">
                        {omtReceiverUrl}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(omtReceiverUrl).catch(() => {});
                          setCopiedOmtUrl(true);
                          window.setTimeout(() => setCopiedOmtUrl(false), 1800);
                        }}
                        className="px-2.5 py-1.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white border border-white/10 text-[11px] flex items-center gap-1 shrink-0 transition-colors"
                      >
                        {copiedOmtUrl ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedOmtUrl ? 'Copied' : 'Copy OMT URL'}</span>
                      </button>
                      <a
                        href="/omt"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded bg-sky-600/85 hover:bg-sky-500 text-white border border-sky-400/40 text-[11px] flex items-center gap-1 shrink-0 transition-colors"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Open OMT Receiver</span>
                      </a>
                    </div>
                  </div>
                  )}

                {/* Vertical 9:16 Simulcast Output & General Routing */}
                {outputsSubTab === 'outputs' && (
                <div className="space-y-4">
                  <div className="p-3.5 bg-studio-bg border border-white/[0.08] rounded-lg space-y-3">
                    <div className="flex items-center gap-2 font-semibold text-white">
                      <Monitor className="w-3.5 h-3.5 text-studio-pri-hi" />
                      <span>Primary Studio Outputs (Output 1 &amp; Output 2)</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-2.5 rounded-md bg-zinc-950/60 border border-white/[0.06] space-y-1.5">
                        <div className="text-[11px] font-medium text-zinc-200">Output 1 Source</div>
                        <select
                          value={preferences.output1Source}
                          onChange={(e) =>
                            patchPrefs({
                              output1Source: e.target.value as StudioPreferences['output1Source'],
                            })
                          }
                          className={selectClass}
                        >
                          <option value="Output">Program Output</option>
                          <option value="Preview">Preview</option>
                          <option value="MultiView">MultiView</option>
                        </select>
                      </div>
                      <div className="p-2.5 rounded-md bg-zinc-950/60 border border-white/[0.06] space-y-1.5">
                        <div className="text-[11px] font-medium text-zinc-200">Output 2 Source</div>
                        <select
                          value={preferences.output2Source}
                          onChange={(e) =>
                            patchPrefs({
                              output2Source: e.target.value as StudioPreferences['output2Source'],
                            })
                          }
                          className={selectClass}
                        >
                          <option value="Preview">Preview</option>
                          <option value="Output">Program Output</option>
                          <option value="MultiView">MultiView</option>
                        </select>
                      </div>
                    </div>
                  </div>
                <div className="p-3.5 bg-studio-bg border border-white/[0.08] rounded-lg space-y-3">
                  <div className="flex items-center gap-1.5 font-semibold text-white">
                    <Smartphone className="w-3.5 h-3.5 text-studio-pri-hi" />
                    <span>Vertical 9:16 Simulcast Output</span>
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1.5">Target Vertical Platform</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['tiktok', 'instagram', 'youtube-shorts'] as VerticalPlatform[]).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() =>
                            onUpdateVerticalConfig({
                              ...verticalConfig,
                              platform: p,
                              rtmpUrl: VERTICAL_PLATFORM_DEFAULTS[p].rtmpUrl,
                            })
                          }
                          className={`py-1.5 px-2 rounded border text-center transition-all ${
                            verticalConfig.platform === p
                              ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                              : 'bg-zinc-950 text-zinc-300 border-white/10 hover:text-white'
                          }`}
                        >
                          {VERTICAL_PLATFORM_DEFAULTS[p].label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Vertical Source</label>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateVerticalConfig({
                            ...verticalConfig,
                            linkedToProgram: !verticalConfig.linkedToProgram,
                            sourceInputId:
                              !verticalConfig.linkedToProgram
                                ? verticalConfig.sourceInputId
                                : verticalConfig.sourceInputId || inputs[0]?.id || null,
                          })
                        }
                        className="w-full py-1.5 px-2.5 rounded border bg-studio-sec/70 text-white border-studio-pri/50 text-left"
                      >
                        {verticalConfig.linkedToProgram ? 'Linked to Main Program' : 'Independent Scene'}
                      </button>
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Canvas Resolution</label>
                      <select
                        value={verticalConfig.resolution}
                        onChange={(e) =>
                          onUpdateVerticalConfig({
                            ...verticalConfig,
                            resolution: e.target.value as '1080x1920' | '720x1280',
                          })
                        }
                        className={selectClass}
                      >
                        <option value="1080x1920">1080 × 1920 (Full HD 9:16)</option>
                        <option value="720x1280">720 × 1280 (HD 9:16)</option>
                      </select>
                    </div>
                  </div>

                  {!verticalConfig.linkedToProgram && (
                    <select
                      value={verticalConfig.sourceInputId || ''}
                      onChange={(e) =>
                        onUpdateVerticalConfig({ ...verticalConfig, sourceInputId: e.target.value || null })
                      }
                      className={selectClass}
                    >
                      {inputs.map((inp) => (
                        <option key={inp.id} value={inp.id}>
                          #{String(inp.number).padStart(2, '0')} · {inp.name}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Vertical RTMP URL</label>
                      <input
                        type="text"
                        value={verticalConfig.rtmpUrl}
                        onChange={(e) =>
                          onUpdateVerticalConfig({ ...verticalConfig, rtmpUrl: e.target.value })
                        }
                        className={`${inputClass} font-mono-tabular`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Vertical Stream Key</label>
                      <input
                        type="password"
                        value={verticalConfig.streamKey}
                        onChange={(e) =>
                          onUpdateVerticalConfig({ ...verticalConfig, streamKey: e.target.value })
                        }
                        className={`${inputClass} font-mono-tabular`}
                      />
                    </div>
                  </div>

                  {preferences.showAdvancedSettings && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-zinc-400 mb-1">Vertical WHIP URL</label>
                        <input
                          type="text"
                          value={verticalConfig.whipUrl || ''}
                          placeholder="https://ingest.example.com/whip"
                          onChange={(e) =>
                            onUpdateVerticalConfig({ ...verticalConfig, whipUrl: e.target.value })
                          }
                          className={`${inputClass} font-mono-tabular`}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-400 mb-1">Transport</label>
                        <select
                          value={verticalConfig.transportMode || 'auto'}
                          onChange={(e) =>
                            onUpdateVerticalConfig({
                              ...verticalConfig,
                              transportMode: e.target.value as StreamTransportMode,
                            })
                          }
                          className={selectClass}
                        >
                          <option value="auto">Auto (WHIP / RTMP)</option>
                          <option value="whip">WHIP WebRTC</option>
                          <option value="rtmp">RTMP Relay</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {verticalStreamMessage && (
                    <div
                      className={`px-3 py-1.5 rounded text-[11px] border ${
                        verticalStreamState === 'error'
                          ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
                          : verticalStreamState === 'live'
                          ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                          : 'bg-zinc-950 border-white/10 text-zinc-300'
                      }`}
                    >
                      {verticalStreamMessage}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateVerticalConfig({ ...verticalConfig, fitMode: 'cover' })}
                        className={`px-2.5 py-1 rounded border text-[11px] ${
                          verticalConfig.fitMode === 'cover'
                            ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                            : 'bg-zinc-900 text-zinc-400 border-white/10'
                        }`}
                      >
                        Fill 9:16
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateVerticalConfig({ ...verticalConfig, fitMode: 'contain' })}
                        className={`px-2.5 py-1 rounded border text-[11px] ${
                          verticalConfig.fitMode === 'contain'
                            ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                            : 'bg-zinc-900 text-zinc-400 border-white/10'
                        }`}
                      >
                        Fit 16:9
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={onToggleVerticalStreaming}
                      className={`px-3.5 py-1.5 rounded border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                        isVerticalStreaming || verticalStreamState === 'connecting'
                          ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                          : 'bg-zinc-800 hover:bg-studio-sec/75 text-white border-white/10'
                      }`}
                    >
                      <Radio className="w-3.5 h-3.5" />
                      <span>
                        {verticalStreamState === 'connecting'
                          ? 'Connecting...'
                          : isVerticalStreaming
                          ? 'Stop Vertical Stream'
                          : 'Start Vertical Stream'}
                      </span>
                    </button>
                  </div>
                </div>
                </div>
                )}
              </div>
              );
            })()}

            {/* 3. OPTIONS (General Options, Transitions, Stinger & Studio Presets) */}
            {tab === 'options' && (
              <div className="space-y-4 text-xs">
                <div className="p-3.5 bg-studio-bg border border-white/[0.08] rounded-lg space-y-2.5">
                  <div className="font-semibold text-white">General Studio Options</div>
                  <div className="flex flex-wrap gap-4">
                    <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferences.confirmOnClose}
                        onChange={(e) => patchPrefs({ confirmOnClose: e.target.checked })}
                        className={checkboxClass}
                      />
                      <span>Confirm Before Closing Production</span>
                    </label>
                    <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferences.startMaximised}
                        onChange={(e) => patchPrefs({ startMaximised: e.target.checked })}
                        className={checkboxClass}
                      />
                      <span>Start Studio Maximised</span>
                    </label>
                    <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferences.autoSavePresetOnExit}
                        onChange={(e) => patchPrefs({ autoSavePresetOnExit: e.target.checked })}
                        className={checkboxClass}
                      />
                      <span>Auto-Save Last Preset</span>
                    </label>
                  </div>
                </div>

                <div className="p-3.5 bg-studio-bg border border-white/[0.08] rounded-lg space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">Default Transition &amp; Stinger</span>
                    <button
                      type="button"
                      onClick={onToggleGuides}
                      className={`px-2.5 py-1 rounded border flex items-center gap-1.5 transition-all ${
                        showGuides
                          ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                          : 'bg-zinc-900 text-zinc-300 border-white/10 hover:text-white'
                      }`}
                    >
                      <Grid className="w-3.5 h-3.5" />
                      <span>{showGuides ? 'Guides ON' : 'Guides OFF'}</span>
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1.5">Default AUTO Transition Effect</label>
                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                      {(['fade', 'merge', 'wipe-left', 'wipe-right', 'slide-left', 'zoom', 'stinger'] as TransitionType[]).map(
                        (t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => onChangeTransitionType(t)}
                            className={`py-1.5 px-1.5 rounded border text-[11px] capitalize transition-all ${
                              transitionType === t
                                ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                                : 'bg-zinc-900 text-zinc-300 border-white/10 hover:text-white'
                            }`}
                          >
                            {t.replace('-', ' ')}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Transition Duration</label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {[300, 500, 1000, 2000].map((ms) => (
                          <button
                            key={ms}
                            type="button"
                            onClick={() => onChangeTransitionDuration(ms)}
                            className={`py-1.5 rounded border font-mono-tabular transition-all ${
                              transitionDuration === ms
                                ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                                : 'bg-zinc-900 text-zinc-300 border-white/10 hover:text-white'
                            }`}
                          >
                            {(ms / 1000).toFixed(1)}s
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1 flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-studio-pri-hi" />
                        <span>Stinger Source Input</span>
                      </label>
                      <select
                        value={stingerConfig.inputId || ''}
                        onChange={(e) =>
                          onUpdateStingerConfig({ inputId: e.target.value || null })
                        }
                        className={selectClass}
                      >
                        <option value="">Built-in Switchboard Sapphire Sweep</option>
                        {inputs.map((inp) => (
                          <option key={inp.id} value={inp.id}>
                            #{String(inp.number).padStart(2, '0')} · {inp.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Studio Presets */}
                <div className="p-3.5 bg-studio-bg border border-white/[0.08] rounded-lg space-y-3">
                  <div className="font-semibold text-white">Studio Presets</div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={presetName}
                      onChange={(e) => setPresetName(e.target.value)}
                      placeholder="Preset name..."
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (presetName.trim()) onSavePreset(presetName.trim());
                      }}
                      className="px-3 py-1.5 text-xs font-semibold bg-studio-sec/85 hover:bg-studio-sec-hover text-white border border-studio-pri/60 rounded flex items-center gap-1.5 shrink-0 transition-all"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Preset</span>
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-40 overflow-y-auto studio-scroll">
                    {presets.length === 0 ? (
                      <div className="py-4 text-center text-[11px] text-zinc-500 border border-white/[0.06] rounded">
                        No saved presets yet.
                      </div>
                    ) : (
                      presets.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between px-3 py-2 bg-studio-card border border-white/[0.07] rounded"
                        >
                          <div>
                            <div className="text-xs font-semibold text-white">{p.name}</div>
                            <div className="text-[10.5px] text-zinc-400">
                              {p.inputs.length} inputs · Saved {p.savedAt}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onLoadPreset(p.id);
                                onClose();
                              }}
                              className="px-2.5 py-1 text-[11px] bg-studio-sec/85 hover:bg-studio-sec-hover text-white border border-studio-pri/55 rounded flex items-center gap-1"
                            >
                              <Upload className="w-3 h-3" />
                              Load
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeletePreset(p.id)}
                              className="p-1 text-zinc-400 hover:text-white rounded hover:bg-white/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Portable Full Show Export / Import (.switchboard.json) */}
                  {(onExportShowFile || onImportShowFile) && (
                    <div className="pt-2.5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-white">Portable Show File (.switchboard.json)</div>
                        <div className="text-[10.5px] text-zinc-400">
                          Save or restore all inputs, audio mixer DSP, overlays, streams, and preferences.
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {onExportShowFile && (
                          <button
                            type="button"
                            onClick={onExportShowFile}
                            className="px-2.5 py-1.5 text-[11px] rounded border bg-studio-sec/80 hover:bg-studio-sec-hover text-white border-studio-pri/55 flex items-center gap-1"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Export Show</span>
                          </button>
                        )}
                        {onImportShowFile && (
                          <>
                            <input
                              ref={importShowInputRef}
                              type="file"
                              accept=".json,.switchboard.json"
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (!file) return;
                                try {
                                  const txt = await file.text();
                                  onImportShowFile(txt);
                                } catch {
                                  // ignore
                                }
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => importShowInputRef.current?.click()}
                              className="px-2.5 py-1.5 text-[11px] rounded border bg-zinc-900 hover:bg-studio-sec/70 text-zinc-200 hover:text-white border-white/15 flex items-center gap-1"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>Import Show</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 4. PERFORMANCE */}
            {tab === 'performance' && (
              <div className="max-w-xl mx-auto space-y-3.5 text-xs">
                <div className="font-semibold text-white pb-1 border-b border-white/[0.08]">
                  Graphics &amp; Compositor Performance
                </div>
                <label className="flex items-center gap-2.5 text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferences.hardwareAcceleration}
                    onChange={(e) => patchPrefs({ hardwareAcceleration: e.target.checked })}
                    className={checkboxClass}
                  />
                  <span>Use GPU Hardware Acceleration for Canvas Compositing</span>
                </label>
                <label className="flex items-center gap-2.5 text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferences.highInputPerformance}
                    onChange={(e) => patchPrefs({ highInputPerformance: e.target.checked })}
                    className={checkboxClass}
                  />
                  <span>High Input Performance Mode (Multi-Camera Priority)</span>
                </label>
                <label className="flex items-center gap-2.5 text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferences.lowLatencyCapture}
                    onChange={(e) => patchPrefs({ lowLatencyCapture: e.target.checked })}
                    className={checkboxClass}
                  />
                  <span>Low Latency Capture Pipeline</span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] items-center gap-2 sm:gap-3 pt-2">
                  <label className="sm:text-right text-zinc-300">Preview Frame Rate:</label>
                  <select
                    value={preferences.previewFpsCap}
                    onChange={(e) =>
                      patchPrefs({ previewFpsCap: Number(e.target.value) as 30 | 60 })
                    }
                    className={selectClass}
                  >
                    <option value={30}>30 fps (Balanced)</option>
                    <option value={60}>60 fps (High Motion)</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Audio Buffer Size:</label>
                  <select
                    value={preferences.audioBufferSize}
                    onChange={(e) =>
                      patchPrefs({
                        audioBufferSize: Number(e.target.value) as 128 | 256 | 512 | 1024,
                      })
                    }
                    className={selectClass}
                  >
                    <option value={128}>128 samples (Ultra-Low Latency)</option>
                    <option value={256}>256 samples (Recommended)</option>
                    <option value={512}>512 samples (Standard)</option>
                    <option value={1024}>1024 samples (High Stability)</option>
                  </select>
                </div>
              </div>
            )}

            {/* 5. DECODERS */}
            {tab === 'decoders' && (
              <div className="max-w-xl mx-auto space-y-3.5 text-xs">
                <div className="font-semibold text-white pb-1 border-b border-white/[0.08]">
                  Media Decoders &amp; Color Space
                </div>
                <label className="flex items-center gap-2.5 text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferences.hardwareVideoDecoding}
                    onChange={(e) => patchPrefs({ hardwareVideoDecoding: e.target.checked })}
                    className={checkboxClass}
                  />
                  <span>Enable Hardware Video Decoding (WebCodecs / GPU)</span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Preferred Video Decoder:</label>
                  <select
                    value={preferences.preferredVideoDecoder}
                    onChange={(e) =>
                      patchPrefs({
                        preferredVideoDecoder: e.target.value as StudioPreferences['preferredVideoDecoder'],
                      })
                    }
                    className={selectClass}
                  >
                    <option value="auto">Automatic (Browser Default)</option>
                    <option value="h264">H.264 / AVC Hardware</option>
                    <option value="vp9">VP9 Media Decoder</option>
                    <option value="av1">AV1 High Efficiency</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Audio Resampler:</label>
                  <select
                    value={preferences.audioResamplerQuality}
                    onChange={(e) =>
                      patchPrefs({
                        audioResamplerQuality: e.target.value as 'standard' | 'high',
                      })
                    }
                    className={selectClass}
                  >
                    <option value="high">Broadcast High Quality</option>
                    <option value="standard">Standard Low CPU</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Color Space:</label>
                  <select
                    value={preferences.colorSpace}
                    onChange={(e) =>
                      patchPrefs({
                        colorSpace: e.target.value as StudioPreferences['colorSpace'],
                      })
                    }
                    className={selectClass}
                  >
                    <option value="Rec. 709">Rec. 709 (Broadcast HD)</option>
                    <option value="sRGB">sRGB (Web Standard)</option>
                    <option value="Rec. 2020">Rec. 2020 (Wide Gamut)</option>
                  </select>
                </div>
              </div>
            )}

            {/* 6. RECORDING */}
            {tab === 'recording' && (
              <div className="max-w-xl mx-auto space-y-3.5 text-xs">
                <div className="font-semibold text-white pb-1 border-b border-white/[0.08]">
                  Recording Engine Settings
                </div>
                {recordConfig && onUpdateRecordConfig ? (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                      <label className="sm:text-right text-zinc-300">Recording Format:</label>
                      <select
                        value={recordConfig.format}
                        onChange={(e) =>
                          onUpdateRecordConfig({
                            ...recordConfig,
                            format: e.target.value as RecordingFormat,
                          })
                        }
                        className={selectClass}
                      >
                        <option value="mp4-h264">MP4 (H.264)</option>
                        <option value="webm-vp9">WebM (VP9)</option>
                        <option value="webm-vp8">WebM (VP8)</option>
                        <option value="webm-h264">WebM (H.264)</option>
                        <option value="mkv">MKV Container</option>
                        <option value="mov">MOV QuickTime</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                      <label className="sm:text-right text-zinc-300">Recording Source:</label>
                      <select
                        value={recordConfig.type}
                        onChange={(e) =>
                          onUpdateRecordConfig({
                            ...recordConfig,
                            type: e.target.value as RecordingType,
                          })
                        }
                        className={selectClass}
                      >
                        <option value="program">Program Output</option>
                        <option value="high-bitrate">Program High Bitrate Master</option>
                        <option value="iso-preview">Preview ISO Feed</option>
                        <option value="audio-only">Master Audio Only</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                      <label className="sm:text-right text-zinc-300">Resolution:</label>
                      <select
                        value={recordConfig.resolution}
                        onChange={(e) =>
                          onUpdateRecordConfig({
                            ...recordConfig,
                            resolution: e.target.value as RecordingResolution,
                          })
                        }
                        className={selectClass}
                      >
                        {VIDEO_RESOLUTIONS.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.value} ({r.label})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                      <label className="sm:text-right text-zinc-300">Bitrate (kbps):</label>
                      <input
                        type="number"
                        min={1000}
                        max={50000}
                        step={500}
                        value={recordConfig.bitrateKbps}
                        onChange={(e) =>
                          onUpdateRecordConfig({
                            ...recordConfig,
                            bitrateKbps: Math.max(1000, parseInt(e.target.value, 10) || 8000),
                          })
                        }
                        className={`${inputClass} font-mono-tabular`}
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                      <label className="sm:text-right text-zinc-300">Filename Prefix:</label>
                      <input
                        type="text"
                        value={recordConfig.filenamePrefix}
                        onChange={(e) =>
                          onUpdateRecordConfig({
                            ...recordConfig,
                            filenamePrefix: e.target.value,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                      <label className="sm:text-right text-zinc-300">Save Destination:</label>
                      <div className="px-2.5 py-1.5 bg-studio-bg border border-white/10 rounded text-zinc-300">
                        {recordConfig.storageLabel}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="text-zinc-400">Recording configuration unavailable.</div>
                )}
              </div>
            )}

            {/* 7. EXTERNAL OUTPUT */}
            {tab === 'external' && (
              <div className="max-w-xl mx-auto space-y-3.5 text-xs">
                <div className="flex items-center justify-between pb-1 border-b border-white/[0.08]">
                  <span className="font-semibold text-white">External Output &amp; Virtual Camera</span>
                  {onOpenExternalOutput && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenExternalOutput();
                      }}
                      className="px-2.5 py-1 rounded border bg-studio-sec/85 hover:bg-studio-sec-hover text-white border-studio-pri/60 flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Open External Monitor</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Output Size:</label>
                  <select
                    value={preferences.externalResolution}
                    onChange={(e) =>
                      patchPrefs({ externalResolution: e.target.value as VideoResolution })
                    }
                    className={selectClass}
                  >
                    {VIDEO_RESOLUTIONS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.value} ({r.label})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Frame Rate:</label>
                  <select
                    value={preferences.externalFrameRate}
                    onChange={(e) =>
                      patchPrefs({
                        externalFrameRate: Number(e.target.value) as 25 | 30 | 50 | 60,
                      })
                    }
                    className={selectClass}
                  >
                    <option value={25}>25 fps (PAL)</option>
                    <option value={30}>30 fps (NTSC)</option>
                    <option value={50}>50 fps</option>
                    <option value={60}>60 fps</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">External Audio Bus:</label>
                  <select
                    value={preferences.externalAudioBus}
                    onChange={(e) =>
                      patchPrefs({
                        externalAudioBus: e.target.value as 'Master' | AudioBusId,
                      })
                    }
                    className={selectClass}
                  >
                    <option value="Master">Master Audio Bus</option>
                    <option value="A">Audio Bus A</option>
                    <option value="B">Audio Bus B</option>
                    <option value="C">Audio Bus C</option>
                    <option value="D">Audio Bus D</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr] items-center gap-2 sm:gap-3">
                  <span />
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferences.externalCleanFeed}
                        onChange={(e) => patchPrefs({ externalCleanFeed: e.target.checked })}
                        className={checkboxClass}
                      />
                      <span>Clean Feed Output (Hide Safe Guides &amp; UI Chrome)</span>
                    </label>
                    <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferences.virtualCameraEnabled}
                        onChange={(e) => patchPrefs({ virtualCameraEnabled: e.target.checked })}
                        className={checkboxClass}
                      />
                      <span>Mirror Program to Virtual Camera Stream</span>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* 8. AUDIO */}
            {tab === 'audio' && (
              <div className="space-y-4 text-xs">
                <div className="p-3.5 bg-studio-bg border border-white/[0.08] rounded-lg space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">Master Audio Bus</span>
                    <span className="font-mono-tabular text-studio-pri-hi">
                      {masterMuted ? 'MUTED' : `${Math.round(masterVolume * 100)}%`}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.01}
                      value={masterVolume}
                      onChange={(e) => onMasterVolumeChange(parseFloat(e.target.value))}
                      className="studio-slider flex-1"
                    />
                    <button
                      type="button"
                      onClick={onToggleMasterMute}
                      className={`px-3 py-1.5 rounded border flex items-center gap-1.5 transition-all ${
                        masterMuted
                          ? 'bg-rose-950/85 text-rose-200 border-rose-500/55'
                          : 'bg-zinc-900 hover:bg-studio-sec/70 text-zinc-200 hover:text-white border-white/10'
                      }`}
                    >
                      {masterMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                      <span>{masterMuted ? 'Muted' : 'Mute Master'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-white/[0.07]">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAudioMasterSettings({
                          fadeAudioOnFtb: !audioMasterSettings.fadeAudioOnFtb,
                        })
                      }
                      className={`px-2.5 py-1.5 rounded border text-left flex items-center justify-between transition-all ${
                        audioMasterSettings.fadeAudioOnFtb
                          ? 'bg-studio-sec/80 text-white border-studio-pri/55'
                          : 'bg-zinc-900 text-zinc-400 border-white/10'
                      }`}
                    >
                      <span>Fade Audio on FTB</span>
                      <span className="font-mono-tabular text-[10px]">
                        {audioMasterSettings.fadeAudioOnFtb ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAudioMasterSettings({
                          limiterEnabled: !audioMasterSettings.limiterEnabled,
                        })
                      }
                      className={`px-2.5 py-1.5 rounded border text-left flex items-center justify-between transition-all ${
                        audioMasterSettings.limiterEnabled
                          ? 'bg-studio-sec/80 text-white border-studio-pri/55'
                          : 'bg-zinc-900 text-zinc-400 border-white/10'
                      }`}
                    >
                      <span>Master Limiter</span>
                      <span className="font-mono-tabular text-[10px]">
                        {audioMasterSettings.limiterEnabled ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAudioMasterSettings({
                          duckingEnabled: !audioMasterSettings.duckingEnabled,
                        })
                      }
                      className={`px-2.5 py-1.5 rounded border text-left flex items-center justify-between transition-all ${
                        audioMasterSettings.duckingEnabled
                          ? 'bg-studio-sec/80 text-white border-studio-pri/55'
                          : 'bg-zinc-900 text-zinc-400 border-white/10'
                      }`}
                    >
                      <span>Auto-Ducking</span>
                      <span className="font-mono-tabular text-[10px]">
                        {audioMasterSettings.duckingEnabled ? `${audioMasterSettings.duckingDepthDb}dB` : 'OFF'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="p-3.5 bg-studio-bg border border-white/[0.08] rounded-lg space-y-3">
                  <div className="font-semibold text-white">Audio Engine &amp; Devices</div>
                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <label className="sm:text-right text-zinc-300">Sample Rate:</label>
                    <select
                      value={preferences.audioSampleRate}
                      onChange={(e) =>
                        patchPrefs({ audioSampleRate: Number(e.target.value) as 48000 | 44100 })
                      }
                      className={selectClass}
                    >
                      <option value={48000}>48000 Hz (Broadcast Standard)</option>
                      <option value={44100}>44100 Hz (CD Quality)</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <label className="sm:text-right text-zinc-300">Master Output Device:</label>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={preferences.audioOutputDevice}
                        onChange={(e) => patchPrefs({ audioOutputDevice: e.target.value })}
                        className={selectClass}
                      >
                        <option value="Default System Output">Default System Output</option>
                        {audioOutputDevices.map((dev) => (
                          <option key={dev.deviceId} value={dev.deviceId}>
                            {dev.label}
                          </option>
                        ))}
                      </select>
                      {onRefreshAudioDevices && (
                        <button
                          type="button"
                          onClick={onRefreshAudioDevices}
                          title="Scan Physical Audio Output Devices"
                          className="px-2 py-1.5 rounded border border-white/15 bg-zinc-900 hover:bg-studio-sec/70 text-zinc-200 hover:text-white text-[10.5px] shrink-0"
                        >
                          Scan
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <label className="sm:text-right text-zinc-300">Headphone Cue Device:</label>
                    <select
                      value={preferences.headphoneDevice}
                      onChange={(e) => patchPrefs({ headphoneDevice: e.target.value })}
                      className={selectClass}
                    >
                      <option value="Default Headphones (PFL)">Default Headphones (PFL)</option>
                      {audioOutputDevices.map((dev) => (
                        <option key={dev.deviceId} value={dev.deviceId}>
                          {dev.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <span />
                    <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferences.autoAfvNewInputs}
                        onChange={(e) => patchPrefs({ autoAfvNewInputs: e.target.checked })}
                        className={checkboxClass}
                      />
                      <span>Automatically Enable Audio Follow Video (AFV) on New Inputs</span>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* 9. AUDIO OUTPUTS (Audio Buses A, B, C & D) */}
            {tab === 'audio-outputs' && (
              <div className="space-y-3 text-xs">
                <div className="p-3 bg-studio-bg border border-white/[0.08] rounded-lg flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Audio Outputs — Auxiliary Buses A, B, C &amp; D
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      Enable, mix, mute, cue, and route Audio Buses A–D. Toggle{' '}
                      <span className="text-studio-pri-hi font-mono-tabular">M</span> on a bus to pass it
                      through the Master Bus.
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  {SETTINGS_AUDIO_BUS_IDS.map((busId) => {
                    const bus = resolvedBuses[busId];
                    const isEnabled = bus.enabled !== false;
                    const level = isEnabled && !bus.muted ? busLevels[busId] ?? 0 : 0;
                    const routedInputs = audioCapableInputs.filter((inp) =>
                      Boolean(inp.audio.buses?.[busId])
                    );

                    return (
                      <div
                        key={busId}
                        className={`p-3 rounded-lg border transition-all space-y-2.5 ${
                          isEnabled
                            ? 'bg-studio-bg border-studio-pri/30'
                            : 'bg-studio-bg/55 border-white/[0.06] opacity-75'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 text-[11px] font-mono-tabular rounded border ${
                                isEnabled
                                  ? 'bg-studio-sec/85 text-studio-pri-hi border-studio-pri/60'
                                  : 'bg-zinc-900 text-zinc-500 border-white/10'
                              }`}
                            >
                              BUS {busId}
                            </span>
                            <span className="text-[11px] text-zinc-400">
                              {routedInputs.length}{' '}
                              {routedInputs.length === 1 ? 'input routed' : 'inputs routed'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => updateAudioBus(busId, { enabled: !isEnabled })}
                              className={`px-2.5 py-1 text-[10.5px] font-mono-tabular rounded border transition-all ${
                                isEnabled
                                  ? 'bg-studio-sec/80 hover:bg-studio-sec-hover text-white border-studio-pri/60'
                                  : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                              }`}
                            >
                              {isEnabled ? 'ENABLED' : 'DISABLED'}
                            </button>

                            <button
                              type="button"
                              disabled={!isEnabled}
                              onClick={() => updateAudioBus(busId, { pfl: !bus.pfl })}
                              title={`Headphone Cue Bus ${busId}`}
                              className={`px-2 py-1 text-[10.5px] rounded border flex items-center gap-1 transition-all disabled:opacity-40 ${
                                isEnabled && bus.pfl
                                  ? 'bg-studio-sec/85 text-studio-pri-hi border-studio-pri/65'
                                  : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                              }`}
                            >
                              <Headphones className="w-3 h-3" />
                              <span>CUE</span>
                            </button>

                            <button
                              type="button"
                              disabled={!isEnabled}
                              onClick={() => updateAudioBus(busId, { muted: !bus.muted })}
                              title={bus.muted ? `Unmute Bus ${busId}` : `Mute Bus ${busId}`}
                              className={`px-2 py-1 text-[10.5px] rounded border flex items-center gap-1 transition-all disabled:opacity-40 ${
                                isEnabled && bus.muted
                                  ? 'bg-rose-950/85 text-rose-200 border-rose-500/55'
                                  : 'bg-zinc-900 text-zinc-200 border-white/10 hover:bg-studio-sec/70 hover:text-white'
                              }`}
                            >
                              {bus.muted ? (
                                <VolumeX className="w-3 h-3" />
                              ) : (
                                <Volume2 className="w-3 h-3" />
                              )}
                              <span>{bus.muted ? 'MUTED' : 'MUTE'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={!isEnabled}
                              onClick={() =>
                                updateAudioBus(busId, { sendToMaster: !bus.sendToMaster })
                              }
                              title={`Pass Bus ${busId} audio through Master Bus`}
                              className={`px-2.5 py-1 text-[10.5px] font-mono-tabular rounded border transition-all disabled:opacity-40 ${
                                isEnabled && bus.sendToMaster
                                  ? 'bg-studio-sec/90 text-studio-pri-hi border-studio-pri/70'
                                  : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                              }`}
                            >
                              M {isEnabled && bus.sendToMaster ? 'ON' : 'OFF'}
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2.5">
                            <input
                              type="range"
                              min={0}
                              max={1.5}
                              step={0.01}
                              disabled={!isEnabled}
                              value={bus.volume}
                              onChange={(e) =>
                                updateAudioBus(busId, { volume: parseFloat(e.target.value) })
                              }
                              aria-label={`Bus ${busId} Volume`}
                              className="studio-slider flex-1 disabled:opacity-40"
                            />
                            <button
                              type="button"
                              disabled={!isEnabled}
                              onClick={() => updateAudioBus(busId, { volume: 1.0 })}
                              title="Reset to 0.0 dB"
                              className="w-16 text-right text-[11px] font-mono-tabular text-studio-pri-hi hover:text-white disabled:opacity-40"
                            >
                              {!isEnabled ? 'OFF' : bus.muted ? 'MUTED' : formatBusGainDb(bus.volume)}
                            </button>
                          </div>

                          <div className="h-1.5 bg-zinc-950 rounded-full overflow-hidden border border-white/[0.06]">
                            <div
                              style={{ width: `${Math.min(100, Math.round(level * 100))}%` }}
                              className="h-full bg-gradient-to-r from-emerald-500 via-amber-400 to-red-500 transition-[width] duration-75"
                            />
                          </div>
                        </div>

                        {audioCapableInputs.length > 0 && onUpdateInput && (
                          <div className="pt-1.5 border-t border-white/[0.06] flex flex-wrap items-center gap-1">
                            <span className="text-[10px] text-zinc-500 mr-1">Inputs:</span>
                            {audioCapableInputs.map((inp) => {
                              const routed = Boolean(inp.audio.buses?.[busId]);
                              return (
                                <button
                                  key={inp.id}
                                  type="button"
                                  disabled={!isEnabled}
                                  onClick={() => toggleInputToBus(inp.id, busId)}
                                  className={`px-2 py-0.5 text-[10px] rounded border transition-all disabled:opacity-40 ${
                                    routed
                                      ? 'bg-studio-sec/85 text-white border-studio-pri/65'
                                      : 'bg-zinc-900/90 text-zinc-400 border-white/10 hover:text-white hover:border-studio-pri/40'
                                  }`}
                                >
                                  {String(inp.number).padStart(2, '0')} · {inp.name}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 10. WEB CONTROLLER */}
            {tab === 'web-controller' && (
              <div className="max-w-xl mx-auto space-y-3.5 text-xs">
                <div className="flex items-center justify-between pb-1 border-b border-white/[0.08]">
                  <span className="font-semibold text-white">Remote Web Controller</span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-tabular text-studio-pri-hi">
                    <Wifi className="w-3.5 h-3.5" />
                    <span>
                      {preferences.webControllerEnabled
                        ? `${remoteClientsCount} Remote${remoteClientsCount === 1 ? '' : 's'} Connected`
                        : 'Disabled'}
                    </span>
                  </span>
                </div>
                <label className="flex items-center gap-2.5 text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferences.webControllerEnabled}
                    onChange={(e) => patchPrefs({ webControllerEnabled: e.target.checked })}
                    className={checkboxClass}
                  />
                  <span>Enable Web Controller Interface</span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Mobile Remote URL:</label>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div className="flex-1 min-w-0 px-2.5 py-1.5 bg-studio-bg border border-white/10 rounded font-mono-tabular text-studio-pri-hi truncate">
                      {typeof window !== 'undefined'
                        ? `${window.location.origin}/remote`
                        : 'http://localhost:3000/remote'}
                    </div>
                    <button
                      type="button"
                      disabled={!preferences.webControllerEnabled}
                      onClick={() => {
                        const url = `${window.location.origin}/remote`;
                        void navigator.clipboard?.writeText(url);
                        setCopiedRemoteUrl(true);
                        window.setTimeout(() => setCopiedRemoteUrl(false), 1800);
                      }}
                      className="px-2.5 py-1.5 rounded border border-white/15 bg-zinc-900 hover:bg-studio-sec text-zinc-200 hover:text-white flex items-center gap-1 shrink-0 disabled:opacity-40"
                    >
                      {copiedRemoteUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedRemoteUrl ? 'Copied' : 'Copy'}</span>
                    </button>
                    <a
                      href="/remote"
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`px-2.5 py-1.5 rounded border border-studio-pri/60 bg-studio-sec hover:bg-studio-sec-hover text-white flex items-center gap-1 shrink-0 ${
                        !preferences.webControllerEnabled ? 'pointer-events-none opacity-40' : ''
                      }`}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open</span>
                    </a>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Access Passcode:</label>
                  <input
                    type="password"
                    disabled={!preferences.webControllerEnabled}
                    value={preferences.webControllerPasscode}
                    placeholder="Optional remote PIN (verified on server)..."
                    onChange={(e) => patchPrefs({ webControllerPasscode: e.target.value })}
                    className={`${inputClass} disabled:opacity-40`}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                  <span />
                  <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!preferences.webControllerEnabled}
                      checked={preferences.webControllerReadOnly}
                      onChange={(e) => patchPrefs({ webControllerReadOnly: e.target.checked })}
                      className={checkboxClass}
                    />
                    <span>Read-Only Tally &amp; Preview Mode (blocks remote control commands)</span>
                  </label>
                </div>

                {lanInfo && (
                  <div className="p-3 bg-studio-bg border border-studio-pri/35 rounded-lg space-y-2">
                    <label className="flex items-center gap-2 text-zinc-100 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={lanInfo.lanEnabled}
                        onChange={async (e) => {
                          const enabled = e.target.checked;
                          patchPrefs({ desktopLanEnabled: enabled });
                          if (window.switchboardDesktop?.setLanAccess) {
                            const updated = await window.switchboardDesktop.setLanAccess(enabled);
                            setLanInfo({
                              lanEnabled: enabled,
                              lanUrl: updated.lanUrl || window.location.origin,
                              restartRequired: Boolean(updated.requiresRestart),
                            });
                          }
                        }}
                        className={checkboxClass}
                      />
                      <span>Allow LAN Network Access (0.0.0.0) for Phones, Tablets &amp; NDI Receivers</span>
                    </label>
                    <div className="text-[10.5px] font-mono-tabular text-studio-pri-hi">
                      LAN Address: {lanInfo.lanUrl}/remote
                    </div>
                    {lanInfo.restartRequired && (
                      <div className="text-[10.5px] text-amber-300">
                        Restart Switchboard desktop app to apply network bind change.
                      </div>
                    )}
                  </div>
                )}

                <p className="text-[11px] text-zinc-400 leading-relaxed pt-1">
                  Open the Mobile Remote URL on any phone, tablet, or second browser tab to trigger
                  Cut, Auto, FTB, Master Mute, Input switching, and Bible/Songs slides in real time.
                </p>
              </div>
            )}

            {/* 11B. VIDEO CALLS */}
            {tab === 'video-calls' && (
              <div className="space-y-3 text-xs">
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Create and name remote guest video call slots, copy individual or bulk invite
                  links, reconnect guests after a browser refresh, or permanently delete any link
                  that should no longer be reusable.
                </p>
                <VideoCallManagerPanel
                  embedded
                  inputs={inputs}
                  onAddVideoCall={(name, options) => onAddVideoCall?.(name, options)}
                  onConnectToCall={(payload) => onConnectToCall?.(payload)}
                  onUpdateCallPassword={(inputId, enabled, password) =>
                    onUpdateCallPassword?.(inputId, enabled, password)
                  }
                  onRenameCall={(inputId, nextName) => onRenameCall?.(inputId, nextName)}
                  onCopyCallInvite={(inputId) => onCopyCallInvite?.(inputId)}
                  onReconnectCallGuest={(inputId) => onReconnectCallGuest?.(inputId)}
                  onDeleteCallLink={(inputId) => onDeleteCallLink?.(inputId)}
                  onCopyAllLinks={() => onCopyAllCallLinks?.()}
                  onToggleReturnFeed={(inputId) => onToggleCallReturnFeed?.(inputId)}
                  returnFeedSettings={callReturnFeedSettings}
                  onUpdateReturnFeedSettings={onUpdateCallReturnFeedSettings}
                  masterControls={callMasterControls}
                  onUpdateMasterControls={onUpdateCallMasterControls}
                  onReconnectAllGuests={onReconnectAllCallGuests}
                  onDisconnectAllGuests={onDisconnectAllCallGuests}
                  onPopOut={onPopOutVideoCalls}
                />
              </div>
            )}

            {/* 12. SHORTCUTS */}
            {tab === 'shortcuts' && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 pb-1">
                  <span className="text-zinc-400">
                    Click any key badge to rebind. Hotkeys automatically pause whenever a modal or text field is active.
                  </span>
                  <button
                    type="button"
                    onClick={onResetShortcuts}
                    className="px-2.5 py-1 text-[11px] bg-zinc-800 hover:bg-studio-sec/70 text-zinc-200 hover:text-white border border-white/10 rounded shrink-0 transition-all"
                  >
                    Reset Defaults
                  </button>
                </div>
                <div className="space-y-2">
                  {shortcuts.map((sc) => {
                    const isRebinding = rebindingId === sc.id;
                    return (
                      <div
                        key={sc.id}
                        className="flex items-center justify-between px-3 py-2 bg-studio-bg border border-white/[0.08] rounded-lg"
                      >
                        <div>
                          <div className="text-xs font-semibold text-white">{sc.label}</div>
                          <div className="text-[11px] text-zinc-400">{sc.actionDescription}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setRebindingId(isRebinding ? null : sc.id)}
                          className={`px-2.5 py-1 text-xs font-mono-tabular rounded border transition-all ${
                            isRebinding
                              ? 'bg-studio-sec/85 text-white border-studio-pri ring-2 ring-studio-pri/40'
                              : 'bg-zinc-900 border-white/15 text-studio-pri-hi hover:border-studio-pri/60 hover:text-white'
                          }`}
                        >
                          {isRebinding ? 'Press key...' : sc.key.toUpperCase()}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Hardware Web MIDI Controller Support & MIDI Learn */}
                <div className="pt-3 mt-3 border-t border-white/[0.08] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-zinc-100 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(preferences.midiEnabled)}
                        onChange={(e) => patchPrefs({ midiEnabled: e.target.checked })}
                        className={checkboxClass}
                      />
                      <span>Enable Hardware MIDI Controller (Web MIDI API)</span>
                    </label>
                    <span className="text-[10.5px] font-mono-tabular text-studio-pri-hi">
                      {!studioMidiEngine.isSupported()
                        ? 'Web MIDI Unavailable'
                        : midiDeviceNames.length > 0
                        ? `${midiDeviceNames.length} Device${midiDeviceNames.length === 1 ? '' : 's'}`
                        : 'No MIDI Devices'}
                    </span>
                  </div>

                  {preferences.midiEnabled && (
                    <div className="p-3 bg-studio-bg border border-white/[0.08] rounded-lg space-y-2.5">
                      {midiDeviceNames.length > 0 && (
                        <div className="text-[10.5px] text-emerald-300 font-mono-tabular">
                          Connected: {midiDeviceNames.join(' · ')}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ['tbar', 'Learn T-Bar Fader'],
                            ['cut', 'Learn CUT'],
                            ['auto', 'Learn AUTO'],
                            ['ftb', 'Learn FTB'],
                            ['master-volume', 'Learn Master Vol'],
                            ['master-mute', 'Learn Master Mute'],
                          ] as [MidiActionType, string][]
                        ).map(([action, label]) => {
                          const isLearning = midiLearningAction === action;
                          return (
                            <button
                              key={action}
                              type="button"
                              onClick={() => {
                                if (isLearning) {
                                  studioMidiEngine.cancelLearn();
                                  setMidiLearningAction(null);
                                  return;
                                }
                                setMidiLearningAction(action);
                                studioMidiEngine.startLearn((msg) => {
                                  const mapping: MidiMapping = {
                                    id: `midi-${Date.now()}-${msg.channel}-${msg.ccOrNote}`,
                                    label,
                                    action,
                                    channel: msg.channel,
                                    messageType: msg.messageType,
                                    ccOrNote: msg.ccOrNote,
                                  };
                                  const existing = (preferences.midiMappings || []).filter(
                                    (m) =>
                                      !(
                                        m.channel === mapping.channel &&
                                        m.messageType === mapping.messageType &&
                                        m.ccOrNote === mapping.ccOrNote
                                      )
                                  );
                                  patchPrefs({ midiMappings: [...existing, mapping] });
                                  setMidiLearningAction(null);
                                });
                              }}
                              className={`px-2 py-1 text-[10.5px] rounded border transition-all ${
                                isLearning
                                  ? 'bg-amber-600/85 text-white border-amber-400 animate-pulse'
                                  : 'bg-zinc-900 hover:bg-studio-sec/70 text-zinc-200 border-white/10'
                              }`}
                            >
                              {isLearning ? 'Move MIDI control…' : label}
                            </button>
                          );
                        })}
                      </div>

                      {(preferences.midiMappings || []).length > 0 && (
                        <div className="space-y-1">
                          {(preferences.midiMappings || []).map((m: MidiMapping) => (
                            <div
                              key={m.id}
                              className="flex items-center justify-between px-2.5 py-1 bg-studio-card border border-white/[0.06] rounded text-[10.5px]"
                            >
                              <span className="font-mono-tabular text-studio-pri-hi">
                                CH {m.channel} · {m.messageType.toUpperCase()} #{m.ccOrNote}
                              </span>
                              <span className="text-zinc-200 uppercase">{m.action}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  patchPrefs({
                                    midiMappings: (preferences.midiMappings || []).filter(
                                      (item) => item.id !== m.id
                                    ),
                                  })
                                }
                                className="p-0.5 text-zinc-400 hover:text-rose-400"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 15. ALERTS */}
            {tab === 'alerts' && (
              <div className="max-w-xl mx-auto space-y-3.5 text-xs">
                <div className="font-semibold text-white pb-1 border-b border-white/[0.08]">
                  Broadcast Health Alerts &amp; Warnings
                </div>
                <label className="flex items-center gap-2.5 text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferences.alertsEnabled}
                    onChange={(e) => patchPrefs({ alertsEnabled: e.target.checked })}
                    className={checkboxClass}
                  />
                  <span>Enable Studio Alerts &amp; Toast Warnings</span>
                </label>

                <div className="pl-5 space-y-2.5">
                  <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!preferences.alertsEnabled}
                      checked={preferences.alertOnStreamDrop}
                      onChange={(e) => patchPrefs({ alertOnStreamDrop: e.target.checked })}
                      className={checkboxClass}
                    />
                    <span>Warn on RTMP / WHIP Stream Disconnect</span>
                  </label>
                  <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!preferences.alertsEnabled}
                      checked={preferences.alertOnAudioClip}
                      onChange={(e) => patchPrefs({ alertOnAudioClip: e.target.checked })}
                      className={checkboxClass}
                    />
                    <span>Warn on Master Bus Audio Clipping (-1 dBFS)</span>
                  </label>
                  <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!preferences.alertsEnabled}
                      checked={preferences.alertOnSilence}
                      onChange={(e) => patchPrefs({ alertOnSilence: e.target.checked })}
                      className={checkboxClass}
                    />
                    <span>Warn on Extended Master Audio Silence (&gt; 10s)</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] items-center gap-2 sm:gap-3 pt-1">
                  <label className="sm:text-right text-zinc-300">Dropped Frames Threshold:</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    disabled={!preferences.alertsEnabled}
                    value={preferences.alertDroppedFramesThreshold}
                    onChange={(e) =>
                      patchPrefs({
                        alertDroppedFramesThreshold: Math.max(1, parseInt(e.target.value, 10) || 25),
                      })
                    }
                    className={`${inputClass} font-mono-tabular disabled:opacity-40`}
                  />
                </div>
              </div>
            )}

            {/* 16. FEEDBACK */}
            {tab === 'feedback' && (() => {
              const appVersion =
                typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.1.5';
              const runtimeLabel = window.switchboardDesktop?.isDesktop
                ? `Desktop (${window.switchboardDesktop.platform || 'unknown'} ${window.switchboardDesktop.arch || ''})`.trim()
                : 'Web';
              const trimmedTitle = feedbackTitle.trim();
              const trimmedMessage = feedbackMessage.trim();
              const canSubmit =
                !feedbackSubmitting &&
                trimmedTitle.length >= 3 &&
                trimmedMessage.length >= 10;

              const handleSubmitFeedback = async (e: React.FormEvent) => {
                e.preventDefault();
                if (!canSubmit) return;
                setFeedbackSubmitting(true);
                setFeedbackError(null);
                setFeedbackSuccess(null);
                try {
                  const res = await fetch('/api/feedback', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      category: feedbackCategory,
                      title: trimmedTitle,
                      message: trimmedMessage,
                      contact: feedbackContact.trim(),
                      includeSystemInfo: feedbackIncludeEnv,
                      env: {
                        version: appVersion,
                        runtime: runtimeLabel,
                        canvas: `${preferences.outputSize} (${preferences.masterFrameRate})`,
                      },
                    }),
                  });
                  const data = (await res.json().catch(() => ({}))) as {
                    ok?: boolean;
                    configured?: boolean;
                    issueNumber?: number;
                    issueUrl?: string;
                    error?: string;
                  };
                  if (data.configured === false) {
                    setFeedbackConfigured(false);
                  }
                  if (!res.ok || !data.ok) {
                    setFeedbackError(
                      data.error || 'Could not send feedback right now. Please try again.'
                    );
                    return;
                  }
                  setFeedbackSuccess({
                    issueNumber: data.issueNumber,
                    issueUrl: data.issueUrl,
                  });
                  setFeedbackTitle('');
                  setFeedbackMessage('');
                } catch {
                  setFeedbackError('Network error while sending feedback. Please try again.');
                } finally {
                  setFeedbackSubmitting(false);
                }
              };

              return (
                <div className="max-w-xl mx-auto space-y-4 text-xs">
                  <div className="p-4 bg-studio-bg border border-white/[0.08] rounded-lg space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-display font-semibold text-white">
                      <Github className="w-4 h-4 text-studio-pri-hi" />
                      <span>Send Feedback</span>
                    </div>
                    <p className="text-zinc-400 leading-relaxed">
                      Submit a bug report, feature request, or general note straight from Switchboard. Your submission is sent directly to the repository&apos;s GitHub Issues tab.
                    </p>
                  </div>

                  {feedbackConfigured === false && (
                    <div className="p-3 rounded-lg bg-amber-950/40 border border-amber-500/35 text-amber-200 flex items-start gap-2 leading-relaxed">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                      <span>
                        Direct GitHub sending isn&apos;t connected yet on this server. Add{' '}
                        <span className="font-mono-tabular text-white">GITHUB_FEEDBACK_TOKEN</span>{' '}
                        in server Secrets so submissions post straight to your GitHub Issues tab.
                      </span>
                    </div>
                  )}

                  {feedbackSuccess && (
                    <div className="p-3.5 rounded-lg bg-emerald-950/45 border border-emerald-500/40 text-emerald-100 flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                      <div className="space-y-1">
                        <div className="font-semibold text-white">
                          Feedback received
                          {feedbackSuccess.issueNumber ? ` (#${feedbackSuccess.issueNumber})` : ''}
                        </div>
                        <p className="text-[11px] text-emerald-200/90 leading-relaxed">
                          Thank you! Your feedback has been posted directly to the GitHub Issues tab.
                        </p>
                      </div>
                    </div>
                  )}

                  {feedbackError && (
                    <div className="p-3 rounded-lg bg-rose-950/45 border border-rose-500/40 text-rose-200 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                      <span>{feedbackError}</span>
                    </div>
                  )}

                  <form
                    onSubmit={handleSubmitFeedback}
                    className="p-4 bg-studio-bg border border-white/[0.08] rounded-lg space-y-3.5"
                  >
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-medium text-zinc-300">
                        Category
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => setFeedbackCategory('feedback')}
                          className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md border font-medium transition-colors ${
                            feedbackCategory === 'feedback'
                              ? 'bg-studio-sec/85 border-studio-pri/65 text-white'
                              : 'bg-studio-elev border-white/10 text-zinc-300 hover:text-white hover:bg-zinc-800'
                          }`}
                        >
                          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                          <span>Feedback</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFeedbackCategory('bug')}
                          className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md border font-medium transition-colors ${
                            feedbackCategory === 'bug'
                              ? 'bg-amber-600/25 border-amber-400/60 text-amber-100'
                              : 'bg-studio-elev border-white/10 text-zinc-300 hover:text-white hover:bg-zinc-800'
                          }`}
                        >
                          <Bug className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>Bug Report</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFeedbackCategory('feature')}
                          className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md border font-medium transition-colors ${
                            feedbackCategory === 'feature'
                              ? 'bg-sky-600/25 border-sky-400/60 text-sky-100'
                              : 'bg-studio-elev border-white/10 text-zinc-300 hover:text-white hover:bg-zinc-800'
                          }`}
                        >
                          <Lightbulb className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          <span>Feature</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="feedback-subject" className="block text-[11px] font-medium text-zinc-300">
                        Subject
                      </label>
                      <input
                        id="feedback-subject"
                        type="text"
                        maxLength={120}
                        value={feedbackTitle}
                        onChange={(e) => setFeedbackTitle(e.target.value)}
                        placeholder={
                          feedbackCategory === 'bug'
                            ? 'Short summary of the bug...'
                            : feedbackCategory === 'feature'
                            ? 'Idea or feature title...'
                            : 'What is your feedback about?'
                        }
                        className={inputClass}
                        required
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label htmlFor="feedback-message" className="block text-[11px] font-medium text-zinc-300">
                          Message
                        </label>
                        <span className="text-[10px] font-mono-tabular text-zinc-500">
                          {feedbackMessage.length} / 4000
                        </span>
                      </div>
                      <textarea
                        id="feedback-message"
                        rows={5}
                        maxLength={4000}
                        value={feedbackMessage}
                        onChange={(e) => setFeedbackMessage(e.target.value)}
                        placeholder={
                          feedbackCategory === 'bug'
                            ? 'Describe what happened and steps to reproduce...'
                            : feedbackCategory === 'feature'
                            ? 'Describe the feature and how it would help your production...'
                            : 'Write your message here...'
                        }
                        className={`${inputClass} resize-y min-h-[110px] leading-relaxed`}
                        required
                      />
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="feedback-contact" className="block text-[11px] font-medium text-zinc-300">
                        Your Name or Email <span className="text-zinc-500">(optional)</span>
                      </label>
                      <input
                        id="feedback-contact"
                        type="text"
                        maxLength={120}
                        value={feedbackContact}
                        onChange={(e) => setFeedbackContact(e.target.value)}
                        placeholder="Optional contact for follow-up"
                        className={inputClass}
                      />
                    </div>

                    <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={feedbackIncludeEnv}
                        onChange={(e) => setFeedbackIncludeEnv(e.target.checked)}
                        className={checkboxClass}
                      />
                      <span>
                        Include basic studio info (v{appVersion} · {runtimeLabel} · {preferences.outputSize})
                      </span>
                    </label>

                    <div className="pt-1 flex items-center justify-between gap-3">
                      <span className="text-[10.5px] text-zinc-500">
                        Delivered directly to GitHub Issues without leaving Switchboard.
                      </span>
                      <button
                        type="submit"
                        disabled={!canSubmit}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-studio-sec/85 hover:bg-studio-sec-hover disabled:opacity-45 disabled:cursor-not-allowed border border-studio-pri/60 text-white font-semibold transition-all shrink-0"
                      >
                        {feedbackSubmitting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>{feedbackSubmitting ? 'Sending...' : 'Send Feedback'}</span>
                      </button>
                    </div>
                  </form>
                </div>
              );
            })()}

            {/* 17. ABOUT */}
            {tab === 'about' && (() => {
              const appVersion =
                typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.1.5';

              return (
              <div className="max-w-xl mx-auto space-y-4 text-xs">
                <div className="p-4 bg-studio-bg border border-studio-pri/30 rounded-lg space-y-2">
                  <div className="text-sm font-display font-semibold text-white">
                    Switchboard — Live Production Studio
                  </div>
                  <div className="text-[11px] text-studio-pri-hi font-mono-tabular">
                    v{appVersion} · 16:9 + Vertical 9:16 Simulcast Engine
                  </div>
                  <p className="text-zinc-400 leading-relaxed">
                    Multi-input live video switcher, vertical console audio mixer with Master + Buses A–D, Bible Scripture &amp; Songs Lyrics studio, chroma keyer, instant replay, and live RTMP/WHIP streaming.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 bg-studio-bg border border-white/[0.08] rounded-lg">
                    <div className="text-[10.5px] text-zinc-400">Active Inputs</div>
                    <div className="text-base font-mono-tabular text-white mt-0.5">{inputs.length}</div>
                  </div>
                  <div className="p-3 bg-studio-bg border border-white/[0.08] rounded-lg">
                    <div className="text-[10.5px] text-zinc-400">Saved Presets</div>
                    <div className="text-base font-mono-tabular text-white mt-0.5">{presets.length}</div>
                  </div>
                </div>

                <div className="pt-2 border-t border-white/[0.08] flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      onResetStudio();
                      onClose();
                    }}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-zinc-800 hover:bg-rose-900/75 border border-white/10 hover:border-rose-500/50 rounded-md transition-all"
                  >
                    Reset Full Studio to Factory Defaults
                  </button>
                </div>
              </div>
              );
            })()}
          </div>
        </div>

        {/* Bottom Reference-Style Footer Bar: Import / Export / Default | Show Advanced Settings | OK / Cancel */}
        <div className="shrink-0 bg-[#0A0C12] border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          {/* Left Cluster aligned with sidebar */}
          <div className="sm:w-[208px] px-2.5 py-2.5 bg-studio-bg sm:border-r border-white/[0.08] flex items-center gap-1.5">
            <input
              ref={importFileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => importFileInputRef.current?.click()}
              title="Import Settings JSON"
              className="flex-1 py-1.5 px-2 text-[11px] rounded bg-[#141822] hover:bg-studio-sec/75 text-zinc-200 hover:text-white border border-white/10 hover:border-studio-pri/50 transition-all"
            >
              Import
            </button>
            <button
              type="button"
              onClick={() => onExportSettingsJson?.()}
              title="Export Settings JSON"
              className="flex-1 py-1.5 px-2 text-[11px] rounded bg-[#141822] hover:bg-studio-sec/75 text-zinc-200 hover:text-white border border-white/10 hover:border-studio-pri/50 transition-all"
            >
              Export
            </button>
            <button
              type="button"
              onClick={() => onResetPreferences?.()}
              title="Reset Settings to Defaults"
              className="flex-1 py-1.5 px-2 text-[11px] rounded bg-[#141822] hover:bg-studio-sec/75 text-zinc-200 hover:text-white border border-white/10 hover:border-studio-pri/50 transition-all"
            >
              Default
            </button>
          </div>

          {/* Center-Left Advanced Toggle + Right OK / Cancel */}
          <div className="flex-1 px-4 py-2 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={preferences.showAdvancedSettings}
                onChange={(e) => patchPrefs({ showAdvancedSettings: e.target.checked })}
                className={checkboxClass}
              />
              <span>Show Advanced Settings</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onSaveSettings();
                  onClose();
                }}
                className="min-w-[84px] px-4 py-1.5 rounded border bg-studio-sec/85 hover:bg-studio-sec-hover text-white border-studio-pri/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] text-xs font-semibold transition-all"
              >
                OK
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[84px] px-4 py-1.5 rounded bg-studio-elev hover:bg-zinc-800 border border-white/12 text-zinc-200 hover:text-white text-xs transition-all"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    </FloatingStudioWindow>
  );
};

/* ============================================================================
   EXTERNAL CLEAN OUTPUT MONITOR MODAL
   ============================================================================ */
interface ExternalOutputModalProps {
  open: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onClose: () => void;
  registerExternalCanvas: (canvas: HTMLCanvasElement | null) => void;
  programCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  sourceLabel?: string;
}

export const ExternalOutputModal: React.FC<ExternalOutputModalProps> = ({
  open,
  isFullscreen = false,
  onToggleFullscreen,
  onClose,
  registerExternalCanvas,
  programCanvasRef,
  sourceLabel = 'Program',
}) => {
  const [pipError, setPipError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isFullscreen, onClose]);

  if (!open) return null;

  const requestBrowserFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback to viewport-filling overlay if native fullscreen is blocked by iframe policy
    }
  };

  const handleClose = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    onClose();
  };

  const launchNativePiP = async () => {
    setPipError(null);
    try {
      const canvas = programCanvasRef.current;
      if (!canvas) return;
      const stream = canvas.captureStream(30);
      const vid = document.createElement('video');
      vid.srcObject = stream;
      vid.muted = true;
      await vid.play();
      if ('requestPictureInPicture' in vid) {
        await vid.requestPictureInPicture();
      } else {
        setPipError('Picture-in-Picture is not supported in this browser.');
      }
    } catch (err) {
      setPipError(err instanceof Error ? err.message : 'Unable to launch Picture-in-Picture.');
    }
  };

  if (isFullscreen) {
    return (
      <div
        ref={containerRef}
        className="fixed inset-0 z-50 bg-black flex items-center justify-center group"
      >
        <canvas
          ref={registerExternalCanvas}
          width={1280}
          height={720}
          className="w-full h-full block object-contain"
        />
        <div className="fixed top-4 right-4 z-50 flex items-center gap-2 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200 bg-zinc-950/85 backdrop-blur-md border border-white/15 rounded-xl p-1.5 shadow-2xl">
          <button
            type="button"
            onClick={requestBrowserFullscreen}
            title="Toggle Browser Native Fullscreen"
            className="px-2.5 py-1.5 text-xs bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded-lg flex items-center gap-1.5 transition-all"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Display Fullscreen</span>
          </button>
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              title="Windowed External View"
              className="px-2.5 py-1.5 text-xs bg-zinc-800 hover:bg-studio-sec/70 hover:backdrop-blur-md border border-transparent hover:border-studio-pri/45 text-zinc-100 rounded-lg flex items-center gap-1.5 transition-all"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Window</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleClose}
            title="Close External Display (Esc)"
            className="px-2.5 py-1.5 text-xs bg-zinc-800 hover:bg-studio-sec/70 hover:backdrop-blur-md border border-transparent hover:border-studio-pri/45 text-white rounded-lg flex items-center gap-1 transition-all"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      className="fixed inset-0 z-50 bg-transparent flex items-center justify-center p-4"
    >
      <div
        ref={containerRef}
        className="w-full max-w-4xl bg-zinc-950 border-2 border-studio-pri/60 rounded-xl overflow-hidden shadow-[0_28px_84px_rgba(0,0,0,0.94),0_0_0_1px_rgba(255,255,255,0.12)]"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-zinc-900 border-b border-white/[0.08]">
          <span className="text-xs font-semibold text-white">
            Audience / Secondary Output · {sourceLabel}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onToggleFullscreen?.();
                requestBrowserFullscreen();
              }}
              className="px-3 py-1.5 text-xs font-medium bg-zinc-800 hover:bg-studio-sec/70 hover:backdrop-blur-md text-white rounded-lg border border-white/10 hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] flex items-center gap-1.5 transition-all"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Fullscreen</span>
            </button>
            <button
              type="button"
              onClick={launchNativePiP}
              className="px-3 py-1.5 text-xs font-medium bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded-lg flex items-center gap-1.5 transition-all"
            >
              <PictureInPicture2 className="w-3.5 h-3.5" />
              <span>Pop Out PiP Window</span>
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/[0.06] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        {pipError && (
          <div className="px-4 py-1.5 text-xs bg-amber-950/60 text-amber-200 border-b border-amber-500/30">
            {pipError}
          </div>
        )}
        <div className="aspect-video bg-black">
          <canvas
            ref={registerExternalCanvas}
            width={1280}
            height={720}
            className="w-full h-full block object-contain"
          />
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   AITUM VERTICAL STREAM & SCENE SETTINGS MODAL
   ============================================================================ */
interface VerticalSettingsModalProps {
  open: boolean;
  onClose: () => void;
  config: VerticalConfig;
  onChangeConfig: (next: VerticalConfig) => void;
  inputs: BroadcastInput[];
  isVerticalStreaming: boolean;
  verticalStreamState?: StreamConnectionState;
  verticalStreamMessage?: string;
  onToggleVerticalStreaming: () => void;
}

const VERTICAL_PLATFORM_DEFAULTS: Record<
  VerticalPlatform,
  { label: string; rtmpUrl: string }
> = {
  tiktok: {
    label: 'TikTok Live',
    rtmpUrl: 'rtmp://push-rtmp-f5-tt.tiktokcdn.com/game',
  },
  instagram: {
    label: 'Instagram Live',
    rtmpUrl: 'rtmps://live-upload.instagram.com:443/rtmp/',
  },
  'youtube-shorts': {
    label: 'YouTube Shorts Live',
    rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
  },
};

export const VerticalSettingsModal: React.FC<VerticalSettingsModalProps> = ({
  open,
  onClose,
  config,
  onChangeConfig,
  inputs,
  isVerticalStreaming,
  verticalStreamState = 'idle',
  verticalStreamMessage = '',
  onToggleVerticalStreaming,
}) => {
  if (!open) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-transparent flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg bg-studio-card border-2 border-fuchsia-500/70 rounded-xl overflow-hidden shadow-[0_28px_84px_rgba(0,0,0,0.94),0_0_0_1px_rgba(255,255,255,0.12)]">
        <div className="flex items-center justify-between px-4 py-3 bg-fuchsia-950/90 border-b border-fuchsia-800/60">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-fuchsia-300" />
            <h2 className="text-sm font-display font-semibold text-white">
              Vertical Stream &amp; Scene Settings (9:16)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-fuchsia-200 hover:text-white rounded hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {/* Platform Selector */}
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1.5">
              Target Vertical Platform
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['tiktok', 'instagram', 'youtube-shorts'] as VerticalPlatform[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() =>
                    onChangeConfig({
                      ...config,
                      platform: p,
                      rtmpUrl: VERTICAL_PLATFORM_DEFAULTS[p].rtmpUrl,
                    })
                  }
                  className={`py-2 px-2 rounded-lg border text-center transition-all ${
                    config.platform === p
                      ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-zinc-950 text-zinc-300 border-white/10 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                  }`}
                >
                  {VERTICAL_PLATFORM_DEFAULTS[p].label}
                </button>
              ))}
            </div>
          </div>

          {/* Scene Link Mode */}
          <div className="p-2.5 bg-zinc-950/80 border border-white/[0.08] rounded-lg space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-zinc-200">Vertical Video Source</span>
              <button
                type="button"
                onClick={() =>
                  onChangeConfig({
                    ...config,
                    linkedToProgram: !config.linkedToProgram,
                    sourceInputId:
                      !config.linkedToProgram
                        ? config.sourceInputId
                        : config.sourceInputId || inputs[0]?.id || null,
                  })
                }
                className={`px-2.5 py-1 text-[11px] rounded border transition-all ${
                  config.linkedToProgram
                    ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                    : 'bg-zinc-800 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-white border-white/10'
                }`}
              >
                {config.linkedToProgram ? 'Linked to Main Program' : 'Independent Scene'}
              </button>
            </div>

            {!config.linkedToProgram && (
              <select
                value={config.sourceInputId || ''}
                onChange={(e) =>
                  onChangeConfig({ ...config, sourceInputId: e.target.value || null })
                }
                className="w-full px-2.5 py-1.5 bg-zinc-900 border border-white/10 rounded text-zinc-100"
              >
                {inputs.map((inp) => (
                  <option key={inp.id} value={inp.id}>
                    #{String(inp.number).padStart(2, '0')} · {inp.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Framing & Output Resolution */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Framing Mode</label>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => onChangeConfig({ ...config, fitMode: 'cover' })}
                  className={`py-1.5 rounded border text-[11px] transition-all ${
                    config.fitMode === 'cover'
                      ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-zinc-950 text-zinc-300 border-white/10 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                  }`}
                >
                  Fill 9:16
                </button>
                <button
                  type="button"
                  onClick={() => onChangeConfig({ ...config, fitMode: 'contain' })}
                  className={`py-1.5 rounded border text-[11px] transition-all ${
                    config.fitMode === 'contain'
                      ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-zinc-950 text-zinc-300 border-white/10 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                  }`}
                >
                  Fit 16:9
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Canvas Resolution</label>
              <select
                value={config.resolution}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    resolution: e.target.value as '1080x1920' | '720x1280',
                  })
                }
                className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/10 rounded text-zinc-100"
              >
                <option value="1080x1920">1080 × 1920 (Full HD 9:16)</option>
                <option value="720x1280">720 × 1280 (HD 9:16)</option>
              </select>
            </div>
          </div>

          {/* RTMP / WHIP URL & Stream Key */}
          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">RTMP Ingest URL</label>
                <input
                  type="text"
                  value={config.rtmpUrl}
                  onChange={(e) => onChangeConfig({ ...config, rtmpUrl: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/10 rounded text-zinc-100 font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">WHIP WebRTC URL (Optional)</label>
                <input
                  type="text"
                  value={config.whipUrl || ''}
                  placeholder="https://ingest.example.com/whip"
                  onChange={(e) => onChangeConfig({ ...config, whipUrl: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/10 rounded text-zinc-100 font-mono-tabular placeholder:text-zinc-600"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Stream Key</label>
                <input
                  type="password"
                  value={config.streamKey}
                  onChange={(e) => onChangeConfig({ ...config, streamKey: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/10 rounded text-zinc-100 font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Bitrate (kbps)</label>
                <input
                  type="number"
                  min={1500}
                  max={12000}
                  step={500}
                  value={config.bitrateKbps}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      bitrateKbps: Math.max(1500, Number(e.target.value) || 4500),
                    })
                  }
                  className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/10 rounded text-zinc-100 font-mono-tabular"
                />
              </div>
            </div>
          </div>

          {verticalStreamMessage && (
            <div
              className={`px-3 py-1.5 rounded-md text-[11px] border ${
                verticalStreamState === 'error'
                  ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
                  : verticalStreamState === 'live'
                  ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                  : 'bg-zinc-950 border-white/10 text-zinc-300'
              }`}
            >
              {verticalStreamMessage}
            </div>
          )}

          <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between">
            <button
              type="button"
              onClick={onToggleVerticalStreaming}
              className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                isVerticalStreaming || verticalStreamState === 'connecting'
                  ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                  : 'bg-zinc-800 hover:bg-studio-sec/70 hover:backdrop-blur-md border-white/10 hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-white'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>
                {verticalStreamState === 'connecting'
                  ? 'Connecting...'
                  : isVerticalStreaming
                  ? 'Stop Vertical Stream'
                  : 'Start Vertical Stream'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-studio-sec/70 hover:backdrop-blur-md border border-white/10 hover:border-studio-pri/45 text-zinc-100 hover:text-white text-xs transition-all"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   DEDICATED STREAM SETTINGS MODAL (Stream 1–4 Slots, Auto Server URLs, Save)
   ============================================================================ */
interface StreamSettingsModalProps {
  open: boolean;
  onClose: () => void;
  streamSlots: StreamSlotConfig[];
  activeSlotId: string;
  onSelectSlot: (slotId: string) => void;
  onUpdateSlot: (slotId: string, updated: StreamSlotConfig) => void;
  onSaveStreamSettings: () => void;
  isStreaming: boolean;
  mainStreamState?: StreamConnectionState;
  mainStreamMessage?: string;
  slotStreamStates?: Record<string, StreamConnectionState>;
  onToggleStreaming: () => void;
}

export const StreamSettingsModal: React.FC<StreamSettingsModalProps> = ({
  open,
  onClose,
  streamSlots,
  activeSlotId,
  onSelectSlot,
  onUpdateSlot,
  onSaveStreamSettings,
  isStreaming,
  mainStreamState = 'idle',
  mainStreamMessage = '',
  slotStreamStates,
  onToggleStreaming,
}) => {
  if (!open) return null;

  const activeSlot = streamSlots.find((s) => s.id === activeSlotId) || streamSlots[0];
  if (!activeSlot) return null;

  const handleSelectPlatform = (platformId: string) => {
    if (!platformId) {
      onUpdateSlot(activeSlot.id, {
        ...activeSlot,
        platformId: '',
        destinationName: `Stream ${activeSlot.slotNumber}`,
        rtmpUrl: '',
        whipUrl: '',
        transportMode: 'auto',
      });
      return;
    }

    const found = STREAM_DESTINATIONS.find((d) => d.id === platformId);
    if (!found) return;

    onUpdateSlot(activeSlot.id, {
      ...activeSlot,
      platformId: found.id,
      destinationName: found.destinationName,
      rtmpUrl: found.rtmpUrl,
      whipUrl: found.whipUrl ?? activeSlot.whipUrl ?? '',
      transportMode: found.transportMode || 'auto',
    });
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-transparent flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl bg-studio-card border-2 border-studio-pri/60 rounded-xl overflow-hidden shadow-[0_28px_84px_rgba(0,0,0,0.94),0_0_0_1px_rgba(255,255,255,0.12)]">
        <div className="flex items-center justify-between px-4 py-3 bg-studio-elev border-b border-white/[0.08] gap-2">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-studio-pri-hi" />
            <h2 className="text-sm font-display font-semibold text-white">
              Stream Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-studio-sec/70 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 text-xs max-h-[75vh] overflow-y-auto studio-scroll">
          {/* Stream 1 - 4 Slot Selector */}
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1.5">
              Stream Channel Slot
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {streamSlots.map((slot) => {
                const isSelected = slot.id === activeSlot.id;
                const displayName = slot.destinationName.trim() || `Stream ${slot.slotNumber}`;
                const st = slotStreamStates?.[slot.id];
                return (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => onSelectSlot(slot.id)}
                    className={`px-2.5 py-2 rounded-md border text-left transition-all ${
                      isSelected
                        ? 'bg-studio-sec/80 text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                        : 'bg-studio-bg text-zinc-300 border-white/10 hover:bg-studio-sec/55 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono-tabular text-studio-pri-hi">
                      <span>Channel {slot.slotNumber}</span>
                      {st === 'live' ? (
                        <span className="px-1 rounded bg-red-600 text-white text-[8.5px]">LIVE</span>
                      ) : slot.enabled ? (
                        <span className="px-1 rounded bg-emerald-600/35 text-emerald-300 text-[8.5px]">ON</span>
                      ) : null}
                    </div>
                    <div className="text-[11px] font-semibold truncate">{displayName}</div>
                  </button>
                );
              })}
            </div>
            <label className="mt-2 flex items-center gap-2 text-[11px] text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(activeSlot.enabled)}
                onChange={(e) =>
                  onUpdateSlot(activeSlot.id, { ...activeSlot, enabled: e.target.checked })
                }
                className="w-3.5 h-3.5 rounded accent-[var(--t-pri)]"
              />
              <span>
                Include Channel {activeSlot.slotNumber} in simultaneous multi-streaming (broadcast to all checked channels at once)
              </span>
            </label>
          </div>

          {/* Destination Platform Dropdown (Auto-populates Server URL + Slot Name) & Profile */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-300 mb-1">
                Destination
              </label>
              <select
                value={activeSlot.platformId || ''}
                onChange={(e) => handleSelectPlatform(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-studio-bg border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri"
              >
                <option value="">-- Select Stream Destination (Stream {activeSlot.slotNumber}) --</option>
                {STREAM_DESTINATIONS.map((dest) => (
                  <option key={dest.id} value={dest.id}>
                    {dest.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-300 mb-1">
                Destination Profile Name
              </label>
              <input
                type="text"
                value={activeSlot.destinationName}
                onChange={(e) =>
                  onUpdateSlot(activeSlot.id, {
                    ...activeSlot,
                    destinationName: e.target.value,
                  })
                }
                placeholder={`Stream ${activeSlot.slotNumber}`}
                className="w-full px-2.5 py-1.5 text-xs bg-studio-bg border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri"
              />
            </div>
          </div>

          {/* Ingest Transport */}
          <div>
            <label className="block text-[11px] text-zinc-300 mb-1">Ingest Transport</label>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                { id: 'auto', label: 'Auto' },
                { id: 'rtmp', label: 'RTMP / RTMPS Relay' },
                { id: 'whip', label: 'WHIP WebRTC' },
              ] as { id: StreamTransportMode; label: string }[]).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    onUpdateSlot(activeSlot.id, { ...activeSlot, transportMode: m.id })
                  }
                  className={`py-1.5 text-[11px] rounded-md border transition-all ${
                    (activeSlot.transportMode || 'auto') === m.id
                      ? 'bg-studio-sec/80 text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                      : 'bg-studio-bg text-zinc-300 border-white/10 hover:bg-studio-sec/50 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Server URLs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-300 mb-1">
                Server URL (RTMP / RTMPS / SRT)
              </label>
              <input
                type="text"
                value={activeSlot.rtmpUrl}
                placeholder="rtmp://a.rtmp.youtube.com/live2"
                onChange={(e) =>
                  onUpdateSlot(activeSlot.id, { ...activeSlot, rtmpUrl: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-studio-bg border border-white/10 rounded-md text-white placeholder:text-zinc-600 focus:outline-none focus:border-studio-pri"
              />
            </div>

            <div>
              <label className="block text-[11px] text-zinc-300 mb-1">
                WHIP WebRTC URL (Optional)
              </label>
              <input
                type="text"
                value={activeSlot.whipUrl || ''}
                placeholder="https://ingest.example.com/whip"
                onChange={(e) =>
                  onUpdateSlot(activeSlot.id, { ...activeSlot, whipUrl: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-studio-bg border border-white/10 rounded-md text-white placeholder:text-zinc-600 focus:outline-none focus:border-studio-pri"
              />
            </div>
          </div>

          {/* Stream Key */}
          <div>
            <label className="block text-[11px] text-zinc-300 mb-1">
              Stream Key / Bearer Token
            </label>
            <input
              type="password"
              value={activeSlot.streamKey}
              placeholder="Paste your stream key here..."
              onChange={(e) =>
                onUpdateSlot(activeSlot.id, { ...activeSlot, streamKey: e.target.value })
              }
              className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-studio-bg border border-white/10 rounded-md text-white placeholder:text-zinc-600 focus:outline-none focus:border-studio-pri"
            />
          </div>

          {/* Resolution (Low -> High), Frame Rate, Editable Video Bitrate Dropdown */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-300 mb-1">Resolution</label>
              <select
                value={activeSlot.resolution}
                onChange={(e) =>
                  onUpdateSlot(activeSlot.id, {
                    ...activeSlot,
                    resolution: e.target.value as VideoResolution,
                  })
                }
                className="w-full px-2.5 py-1.5 text-xs bg-studio-bg border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri"
              >
                {VIDEO_RESOLUTIONS.map((res) => (
                  <option key={res.value} value={res.value}>
                    {res.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-300 mb-1">Frame Rate</label>
              <select
                value={activeSlot.fps}
                onChange={(e) =>
                  onUpdateSlot(activeSlot.id, {
                    ...activeSlot,
                    fps: parseInt(e.target.value, 10) as StreamSlotConfig['fps'],
                  })
                }
                className="w-full px-2.5 py-1.5 text-xs bg-studio-bg border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri"
              >
                <option value={24}>24 fps</option>
                <option value={25}>25 fps (PAL)</option>
                <option value={30}>30 fps</option>
                <option value={50}>50 fps (PAL)</option>
                <option value={60}>60 fps</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-300 mb-1">
                Video Bitrate (kbps)
              </label>
              <EditableBitrateCombobox
                value={activeSlot.bitrateKbps}
                onChange={(bitrateKbps) =>
                  onUpdateSlot(activeSlot.id, { ...activeSlot, bitrateKbps })
                }
              />
            </div>
          </div>

          {mainStreamMessage && (
            <div
              className={`px-3 py-1.5 rounded-md text-[11px] border ${
                mainStreamState === 'error'
                  ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
                  : mainStreamState === 'live'
                  ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                  : 'bg-zinc-950 border-white/10 text-zinc-300'
              }`}
            >
              {mainStreamMessage}
            </div>
          )}

          {/* Footer: Start/Stop Stream + Cancel + Save */}
          <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onToggleStreaming}
              className={`px-3.5 py-1.5 rounded-md border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                isStreaming || mainStreamState === 'connecting'
                  ? 'bg-studio-sec/80 hover:bg-studio-sec-hover/88 text-white border-studio-pri/55'
                  : 'bg-zinc-800 hover:bg-studio-sec/70 border-white/10 hover:border-studio-pri/45 text-white'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>
                {mainStreamState === 'connecting'
                  ? 'Connecting...'
                  : isStreaming
                  ? 'Stop Stream'
                  : 'Start Stream'}
              </span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-md bg-zinc-800 hover:bg-studio-sec/70 border border-white/10 hover:border-studio-pri/45 text-zinc-200 hover:text-white text-xs transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveStreamSettings();
                  onClose();
                }}
                className="px-4 py-1.5 rounded-md border bg-studio-sec/85 hover:bg-studio-sec-hover/90 text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.24)] text-xs font-semibold flex items-center gap-1.5 transition-all"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   RECORDING SETTINGS MODAL (Format, Type, Resolution, Bitrate, Storage, Save)
   ============================================================================ */
interface RecordingSettingsModalProps {
  open: boolean;
  onClose: () => void;
  config: RecordConfig;
  onChangeConfig: (cfg: RecordConfig) => void;
  onSaveRecordSettings: () => void;
  isRecording: boolean;
  onToggleRecording: () => void;
  onBrowseStorageLocation: () => Promise<void>;
  freeDiskBytes?: number | null;
}

export const RecordingSettingsModal: React.FC<RecordingSettingsModalProps> = ({
  open,
  onClose,
  config,
  onChangeConfig,
  onSaveRecordSettings,
  isRecording,
  onToggleRecording,
  onBrowseStorageLocation,
  freeDiskBytes,
}) => {
  if (!open) return null;

  const freeGbLabel =
    typeof freeDiskBytes === 'number' && Number.isFinite(freeDiskBytes)
      ? `${(freeDiskBytes / (1024 * 1024 * 1024)).toFixed(1)} GB free`
      : null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-transparent flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg bg-studio-card border-2 border-studio-pri/60 rounded-xl overflow-hidden shadow-[0_28px_84px_rgba(0,0,0,0.94),0_0_0_1px_rgba(255,255,255,0.12)]">
        <div className="flex items-center justify-between px-4 py-3 bg-studio-elev border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Disc className="w-4 h-4 text-studio-pri-hi" />
            <h2 className="text-sm font-display font-semibold text-white">
              Recording Output Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-studio-sec/70 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 text-xs">
          {/* Recording Type */}
          <div>
            <label className="block text-[11px] text-zinc-300 mb-1.5">Recording Type</label>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                { id: 'program', label: 'Program (PGM)', sub: 'Video + Master Audio' },
                { id: 'high-bitrate', label: 'Master High-Bitrate', sub: '12+ Mbps Archive' },
                { id: 'iso-preview', label: 'ISO Preview Feed', sub: 'Isolated Preview Source' },
                { id: 'audio-only', label: 'Audio Only', sub: 'Master Stereo Mix' },
              ] as { id: RecordingType; label: string; sub: string }[]).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeConfig({ ...config, type: item.id })}
                  className={`px-2.5 py-2 rounded-md border text-left transition-all ${
                    config.type === item.id
                      ? 'bg-studio-sec/80 text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-studio-bg text-zinc-300 border-white/10 hover:bg-studio-sec/55 hover:text-white'
                  }`}
                >
                  <div className="font-semibold">{item.label}</div>
                  <div className="text-[10px] text-zinc-400">{item.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Recording Format & Resolution (Ordered Lowest -> Highest) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-300 mb-1">Recording Format</label>
              <select
                value={config.format}
                onChange={(e) =>
                  onChangeConfig({ ...config, format: e.target.value as RecordingFormat })
                }
                className="w-full px-2.5 py-1.5 bg-studio-bg border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri"
              >
                <option value="mp4-h264">MP4 (H.264 + AAC)</option>
                <option value="mkv">MKV (Matroska)</option>
                <option value="avi">AVI (Audio Video Interleave)</option>
                <option value="flv">FLV (Flash Video)</option>
                <option value="mov">MOV (QuickTime)</option>
                <option value="mpg">MPG (MPEG-2 Video)</option>
                <option value="webm-vp9">WebM (VP9 + Opus)</option>
                <option value="webm-vp8">WebM (VP8 + Opus)</option>
                <option value="webm-h264">WebM (H.264 + Opus)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-300 mb-1">Resolution</label>
              <select
                value={config.resolution}
                disabled={config.type === 'audio-only'}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    resolution: e.target.value as RecordingResolution,
                  })
                }
                className="w-full px-2.5 py-1.5 bg-studio-bg border border-white/10 rounded-md text-white disabled:opacity-45 focus:outline-none focus:border-studio-pri"
              >
                {VIDEO_RESOLUTIONS.map((res) => (
                  <option key={res.value} value={res.value}>
                    {res.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Editable Video Bitrate Dropdown & Filename Prefix */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-300 mb-1">
                Video Bitrate (kbps)
              </label>
              <EditableBitrateCombobox
                value={config.bitrateKbps}
                disabled={config.type === 'audio-only'}
                onChange={(bitrateKbps) =>
                  onChangeConfig({ ...config, bitrateKbps })
                }
              />
            </div>

            <div>
              <label className="block text-[11px] text-zinc-300 mb-1">Filename Prefix</label>
              <input
                type="text"
                value={config.filenamePrefix}
                onChange={(e) =>
                  onChangeConfig({ ...config, filenamePrefix: e.target.value })
                }
                placeholder="Switchboard_PGM"
                className="w-full px-2.5 py-1.5 font-mono-tabular bg-studio-bg border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri"
              />
            </div>
          </div>

          {/* Storage Location + Browse */}
          <div>
            <label className="block text-[11px] text-zinc-300 mb-1">Storage Location</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={config.storageLabel}
                onChange={(e) =>
                  onChangeConfig({ ...config, storageLabel: e.target.value })
                }
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-studio-bg border border-white/10 rounded-md text-zinc-200 focus:outline-none focus:border-studio-pri"
              />
              <button
                type="button"
                onClick={onBrowseStorageLocation}
                className="px-3 py-1.5 rounded-md border bg-studio-sec/80 hover:bg-studio-sec-hover/88 text-white border-studio-pri/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] flex items-center gap-1.5 shrink-0 transition-all"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Browse</span>
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400 mt-1">
              <span>
                MP4 / MKV / MOV / AVI / FLV / MPG stream straight to disk via bundled FFmpeg.
              </span>
              {freeGbLabel && (
                <span className="font-mono-tabular text-emerald-400 shrink-0">{freeGbLabel}</span>
              )}
            </div>
          </div>

          {/* Footer: Start/Stop Recording + Cancel + Save */}
          <div className="pt-2.5 border-t border-white/[0.08] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onToggleRecording}
              className={`px-3.5 py-1.5 rounded-md border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                isRecording
                  ? 'bg-studio-sec/80 hover:bg-studio-sec-hover/88 text-white border-studio-pri/55'
                  : 'bg-zinc-800 hover:bg-studio-sec/70 border-white/10 hover:border-studio-pri/45 text-white'
              }`}
            >
              <Disc className="w-3.5 h-3.5" />
              <span>{isRecording ? 'Stop Recording' : 'Start Recording'}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-md bg-zinc-800 hover:bg-studio-sec/70 border border-white/10 hover:border-studio-pri/45 text-zinc-200 hover:text-white text-xs transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveRecordSettings();
                  onClose();
                }}
                className="px-4 py-1.5 rounded-md border bg-studio-sec/85 hover:bg-studio-sec-hover/90 text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.24)] text-xs font-semibold flex items-center gap-1.5 transition-all"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   DESKTOP SCREEN / WINDOW CAPTURE PICKER MODAL (Electron Native Capturer)
   ============================================================================ */
interface DesktopCapturePickerModalProps {
  open: boolean;
  sources: DesktopCaptureSource[];
  onSelect: (source: DesktopCaptureSource) => void;
  onRefresh: () => void;
  onClose: () => void;
}

export const DesktopCapturePickerModal: React.FC<DesktopCapturePickerModalProps> = ({
  open,
  sources,
  onSelect,
  onRefresh,
  onClose,
}) => {
  const [kindFilter, setKindFilter] = React.useState<'all' | 'window' | 'screen'>('all');

  if (!open) return null;

  const windowCount = sources.filter((s) => s.kind === 'window').length;
  const screenCount = sources.filter((s) => s.kind === 'screen').length;
  const filtered =
    kindFilter === 'all' ? sources : sources.filter((s) => s.kind === kindFilter);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-transparent flex items-center justify-center p-4"
    >
      <div className="w-full max-w-3xl bg-studio-card border-2 border-studio-pri/60 rounded-xl overflow-hidden shadow-[0_28px_84px_rgba(0,0,0,0.94),0_0_0_1px_rgba(255,255,255,0.12)]">
        <div className="flex items-center justify-between px-4 py-3 bg-studio-elev border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Monitor className="w-4 h-4 text-studio-pri-hi" />
            <h2 className="text-sm font-display font-semibold text-white">
              Select Screen or Application Window
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              className="px-2.5 py-1 text-xs rounded bg-zinc-800 hover:bg-studio-sec/70 text-zinc-200 hover:text-white border border-white/10"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-studio-sec/70"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 px-4 pt-3 pb-1 border-b border-white/[0.06] text-xs">
          {(
            [
              { id: 'all', label: `All (${sources.length})` },
              { id: 'window', label: `Windows (${windowCount})` },
              { id: 'screen', label: `Screens (${screenCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setKindFilter(tab.id)}
              className={`px-2.5 py-1 rounded-md border font-medium transition-colors ${
                kindFilter === tab.id
                  ? 'bg-studio-sec text-white border-studio-pri/60'
                  : 'bg-zinc-900/80 text-zinc-400 border-white/10 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-4 max-h-[65vh] overflow-y-auto studio-scroll">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">
              No {kindFilter === 'all' ? 'screens or application windows' : `${kindFilter}s`} found. Click Refresh to rescan.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {filtered.map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => onSelect(src)}
                  className="group bg-studio-bg hover:bg-studio-sec/40 border border-white/10 hover:border-studio-pri/60 rounded-lg overflow-hidden text-left transition-all"
                >
                  <div className="aspect-video bg-black overflow-hidden">
                    {src.thumbnailDataUrl ? (
                      <img
                        src={src.thumbnailDataUrl}
                        alt={src.name}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-500 text-xs">
                        {src.kind.toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="p-2 flex items-center justify-between gap-1.5">
                    <span className="text-[11px] text-white truncate">{src.name}</span>
                    <span className="px-1 py-0.5 text-[9px] font-mono-tabular uppercase rounded bg-zinc-900 text-studio-pri-hi border border-white/10 shrink-0">
                      {src.kind}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
