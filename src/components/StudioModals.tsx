import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  RotateCcw,
  Play,
  Square,
  Trash2,
  Save,
  Upload,
  Keyboard,
  Radio,
  Type,
  PictureInPicture2,
  Maximize2,
  Minimize2,
  Smartphone,
  Sliders,
  Volume2,
  VolumeX,
  Headphones,
  Settings,
  Disc,
  Grid,
  Sparkles,
  FolderOpen,
  ChevronDown,
  Plus,
  ExternalLink,
} from 'lucide-react';
import {
  AudioBusId,
  AudioBusRouting,
  AudioBusState,
  AudioMasterSettings,
  BroadcastInput,
  RecordConfig,
  RecordingFormat,
  RecordingResolution,
  RecordingType,
  ReplayClip,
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
import {
  DEFAULT_AUDIO_BUSES,
  INITIAL_STUDIO_PREFERENCES,
  STREAM_DESTINATIONS,
  VIDEO_BITRATE_PRESETS,
  VIDEO_RESOLUTIONS,
  inputHasAudio,
} from '../data/initialStudio';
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
          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono-tabular bg-[#0F172A] border border-white/10 rounded-l-md text-white disabled:opacity-45 focus:outline-none focus:border-[#8B5CF6]"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((o) => !o)}
          title="Select Video Bitrate Preset"
          aria-label="Select Video Bitrate Preset"
          className="px-2 bg-zinc-900/90 hover:bg-[#312E81]/75 disabled:opacity-45 text-zinc-300 hover:text-white border-y border-r border-white/10 hover:border-[#8B5CF6]/50 rounded-r-md flex items-center justify-center transition-colors shrink-0"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>
      {open && !disabled && (
        <div className="absolute left-0 right-0 top-full mt-1 max-h-44 overflow-y-auto studio-scroll z-50 bg-[#161B33]/98 backdrop-blur-xl border border-white/15 rounded-lg shadow-[0_14px_36px_rgba(0,0,0,0.85)] py-1">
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
                    ? 'bg-[#312E81]/80 text-white'
                    : 'text-zinc-200 hover:bg-[#312E81]/55 hover:text-white'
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
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#161B33]/95 border border-white/[0.12] rounded-xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
        <div className="flex items-center justify-between px-4 py-3 bg-[#1E1B4B] border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-[#A78BFA]" />
            <h2 className="text-base font-display font-semibold text-white">
              Instant Replay & Slow-Motion Engine
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-[#312E81]/70 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Rolling Ring Buffer Status */}
          <div className="p-3 bg-[#0F172A] border border-white/[0.08] rounded-lg flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-white">
                Rolling Program Ring Buffer
              </div>
              <div className="text-xs font-mono-tabular text-[#A78BFA] mt-0.5">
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
                  className="px-3 py-1.5 text-xs font-semibold bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md disabled:opacity-40 text-white border border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded transition-all"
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
                      ? 'bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-[#312E81]/70 hover:backdrop-blur-md hover:border-[#8B5CF6]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                  }`}
                >
                  {sp}x
                </button>
              ))}
              {isReplayActive && (
                <button
                  type="button"
                  onClick={onStopReplay}
                  className="ml-2 px-3 py-1 text-xs font-semibold bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded flex items-center gap-1 transition-all"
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
              <div className="py-8 text-center text-xs text-zinc-400 bg-[#0F172A] border border-white/[0.08] rounded-lg">
                No replay clips marked yet. Let the Program output run for a few seconds and click{' '}
                <span className="text-[#A78BFA] font-medium">Mark Last 5s</span>.
              </div>
            ) : (
              clips.map((clip) => (
                <div
                  key={clip.id}
                  className="p-2.5 bg-[#0F172A] border border-white/[0.08] rounded-lg flex items-center justify-between gap-3"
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
                      className="px-3 py-1.5 text-xs font-semibold bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded flex items-center gap-1 transition-all"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Play ({speed}x)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteClip(clip.id)}
                      className="p-1.5 text-zinc-400 hover:text-white rounded border border-transparent hover:bg-[#312E81]/70 hover:backdrop-blur-md hover:border-[#8B5CF6]/45 transition-all"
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
}

export const TitleDesignerModal: React.FC<TitleDesignerModalProps> = ({
  open,
  onClose,
  titleInputs,
  onUpdateTitle,
  onCreateTitleInput,
  onSendToOverlay1,
}) => {
  const [selectedId, setSelectedId] = useState<string>(titleInputs[0]?.id ?? '');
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
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl bg-[#161B33]/95 border border-white/[0.12] rounded-xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#1E1B4B] border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Type className="w-4 h-4 text-[#A78BFA]" />
            <h2 className="text-base font-display font-semibold text-white">
              GT Title & Lower-Third Designer
            </h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-[#312E81]/70 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-[1.2fr_1fr] gap-4">
          <div className="space-y-3">
            <div className="aspect-video bg-[#0F172A] border border-white/10 rounded-lg overflow-hidden">
              <canvas ref={previewCanvasRef} width={640} height={360} className="w-full h-full block" />
            </div>

            <div className="flex items-center justify-between gap-2">
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="flex-1 px-2.5 py-1.5 text-xs bg-[#0F172A] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#8B5CF6]"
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
                  }
                }}
                className="px-3 py-1.5 text-xs font-semibold bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded-md whitespace-nowrap transition-all"
              >
                Apply & Toggle OVL 1
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs text-zinc-300 mb-1">Graphic Template</label>
              <select
                value={draft.template}
                onChange={(e) => setDraft({ ...draft, template: e.target.value as TitleTemplate })}
                className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#8B5CF6]"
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
                className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1">Subtitle / Ticker Copy</label>
              <input
                type="text"
                value={draft.subtitle}
                onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#8B5CF6]"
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
                      className="w-2/3 px-2 py-1 text-xs bg-[#0F172A] border border-white/10 rounded-md text-white"
                    />
                    <input
                      type="number"
                      value={draft.homeScore ?? 0}
                      onChange={(e) => setDraft({ ...draft, homeScore: parseInt(e.target.value, 10) || 0 })}
                      className="w-1/3 px-2 py-1 text-xs bg-[#0F172A] border border-white/10 rounded-md text-white"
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
                      className="w-2/3 px-2 py-1 text-xs bg-[#0F172A] border border-white/10 rounded-md text-white"
                    />
                    <input
                      type="number"
                      value={draft.awayScore ?? 0}
                      onChange={(e) => setDraft({ ...draft, awayScore: parseInt(e.target.value, 10) || 0 })}
                      className="w-1/3 px-2 py-1 text-xs bg-[#0F172A] border border-white/10 rounded-md text-white"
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
                  className="w-full h-8 bg-[#0F172A] border border-white/10 rounded-md cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-300 mb-1">Text Color</label>
                <input
                  type="color"
                  value={draft.textColor}
                  onChange={(e) => setDraft({ ...draft, textColor: e.target.value })}
                  className="w-full h-8 bg-[#0F172A] border border-white/10 rounded-md cursor-pointer"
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
                className="px-3 py-1.5 text-xs font-medium bg-zinc-800 hover:bg-[#312E81]/70 hover:backdrop-blur-md text-white border border-white/10 hover:border-[#8B5CF6]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] rounded-md transition-all"
              >
                Save as New Input
              </button>
              <button
                type="button"
                onClick={() => {
                  if (selectedId) onUpdateTitle(selectedId, draft);
                  onClose();
                }}
                className="px-4 py-1.5 text-xs font-semibold bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded-md transition-all"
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
  | 'tally'
  | 'shortcuts'
  | 'activators'
  | 'scripting'
  | 'alerts'
  | 'about';

const SETTINGS_MENU_ITEMS: { id: StudioSettingsTab; label: string }[] = [
  { id: 'display', label: 'Display' },
  { id: 'outputs', label: 'Outputs / NDI / SRT' },
  { id: 'options', label: 'Options' },
  { id: 'performance', label: 'Performance' },
  { id: 'decoders', label: 'Decoders' },
  { id: 'recording', label: 'Recording' },
  { id: 'external', label: 'External Output' },
  { id: 'audio', label: 'Audio' },
  { id: 'audio-outputs', label: 'Audio Outputs' },
  { id: 'web-controller', label: 'Web Controller' },
  { id: 'tally', label: 'Tally Lights' },
  { id: 'shortcuts', label: 'Shortcuts' },
  { id: 'activators', label: 'Activators' },
  { id: 'scripting', label: 'Scripting' },
  { id: 'alerts', label: 'Alerts' },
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
}

export const StudioSettingsModal: React.FC<StudioSettingsModalProps> = ({
  open,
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
}) => {
  const [tab, setTab] = useState<StudioSettingsTab>(initialTab);
  const [presetName, setPresetName] = useState('Main Show Layout');
  const [rebindingId, setRebindingId] = useState<string | null>(null);
  const [newActEvent, setNewActEvent] = useState('Program Tally Active');
  const [newActAction, setNewActAction] = useState('Send Tally Red LED');
  const [newScriptName, setNewScriptName] = useState('');
  const [newScriptCode, setNewScriptCode] = useState('SetTransition(Fade, 500)\nAutoTransition()');
  const importFileInputRef = useRef<HTMLInputElement | null>(null);

  const patchPrefs = (patch: Partial<StudioPreferences>) => {
    onUpdatePreferences?.(patch);
  };

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setRebindingId(null);
    }
  }, [open, initialTab]);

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
    'w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-white/15 rounded text-zinc-100 focus:outline-none focus:border-[#8B5CF6]';
  const inputClass =
    'w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-white/15 rounded text-zinc-100 focus:outline-none focus:border-[#8B5CF6]';
  const checkboxClass = 'w-3.5 h-3.5 accent-[#8B5CF6] rounded cursor-pointer';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-5xl h-[84vh] max-h-[680px] bg-[#161B33]/98 border border-white/[0.12] rounded-xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.88)] flex flex-col">
        {/* Modal Header */}
        <div className="shrink-0 flex items-center justify-between px-4 py-2.5 bg-[#1E1B4B] border-b border-white/[0.08] gap-2">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#A78BFA]" />
            <h2 className="text-sm font-display font-semibold text-white">Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="p-1 text-zinc-400 hover:text-white rounded border border-transparent hover:bg-[#312E81]/70 hover:border-[#8B5CF6]/45 transition-all shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Left Vertical Sidebar + Right Settings Panel */}
        <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
          <nav
            aria-label="Settings Menu"
            className="shrink-0 sm:w-[208px] bg-[#0F172A] border-b sm:border-b-0 sm:border-r border-white/[0.08] py-1 flex sm:flex-col items-stretch overflow-x-auto sm:overflow-y-auto studio-scroll"
          >
            {SETTINGS_MENU_ITEMS.map((item) => {
              const isActive = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`px-4 py-[7px] text-[12px] text-left whitespace-nowrap transition-colors border-l-2 ${
                    isActive
                      ? 'bg-[#312E81] text-white font-medium border-l-[#A78BFA]'
                      : 'border-l-transparent text-zinc-300 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex-1 min-w-0 p-5 overflow-y-auto studio-scroll bg-[#161B33]">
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
                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <span className="sm:text-right font-semibold text-zinc-200">Fullscreen:</span>
                    <div className="grid grid-cols-2 gap-2">
                      {([1, 2] as const).map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => patchPrefs({ fullscreenSlot: slot })}
                          className={`py-2 px-3 rounded border font-semibold transition-all ${
                            preferences.fullscreenSlot === slot
                              ? 'bg-[#312E81] text-white border-[#8B5CF6]/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                              : 'bg-[#1E1B4B] text-zinc-300 border-white/10 hover:bg-[#312E81]/50 hover:text-white'
                          }`}
                        >
                          Fullscreen {slot}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <label className="sm:text-right text-zinc-300">Display:</label>
                    <select
                      value={preferences.fullscreenDisplay}
                      onChange={(e) => patchPrefs({ fullscreenDisplay: e.target.value })}
                      className={selectClass}
                    >
                      <option value="Display 1">1 (Primary Monitor)</option>
                      <option value="Display 2">2 (Secondary Output)</option>
                      <option value="Display 3">3 (Stage / Projector)</option>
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
                            className="px-2 py-1 text-xs font-mono-tabular bg-[#0F172A] border border-white/15 rounded text-zinc-200 disabled:opacity-40"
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

                {preferences.showAdvancedSettings && (
                  <div className="pt-2 border-t border-[#8B5CF6]/25 grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <span className="sm:text-right text-[#A78BFA]">Safe Area Guides:</span>
                    <div>
                      <button
                        type="button"
                        onClick={onToggleGuides}
                        className={`px-3 py-1.5 rounded border flex items-center gap-1.5 transition-all ${
                          showGuides
                            ? 'bg-[#312E81]/85 text-white border-[#8B5CF6]/60'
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
            {tab === 'outputs' && (
              <div className="space-y-4 text-xs">
                <div className="p-3.5 bg-[#0F172A] border border-white/[0.08] rounded-lg space-y-3">
                  <div className="font-semibold text-white">Studio Video Outputs, NDI &amp; SRT</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Output 1 Source</label>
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
                      <label className="block text-[11px] text-zinc-400 mb-1">Output 2 Source</label>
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
                  <div className="flex flex-wrap items-center gap-5 pt-1">
                    <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferences.ndiEnabled}
                        onChange={(e) => patchPrefs({ ndiEnabled: e.target.checked })}
                        className={checkboxClass}
                      />
                      <span>Enable NDI Output Feed</span>
                    </label>
                    <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferences.srtEnabled}
                        onChange={(e) => patchPrefs({ srtEnabled: e.target.checked })}
                        className={checkboxClass}
                      />
                      <span>Enable SRT Listener</span>
                    </label>
                    {preferences.srtEnabled && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-zinc-400">SRT Port:</span>
                        <input
                          type="number"
                          value={preferences.srtPort}
                          onChange={(e) =>
                            patchPrefs({ srtPort: parseInt(e.target.value, 10) || 9000 })
                          }
                          className="w-20 px-2 py-1 text-xs font-mono-tabular bg-zinc-900 border border-white/15 rounded text-white"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Vertical 9:16 Simulcast Output */}
                <div className="p-3.5 bg-[#0F172A] border border-white/[0.08] rounded-lg space-y-3">
                  <div className="flex items-center gap-1.5 font-semibold text-white">
                    <Smartphone className="w-3.5 h-3.5 text-[#A78BFA]" />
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
                              ? 'bg-[#312E81]/85 text-white border-[#8B5CF6]/60'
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
                        className="w-full py-1.5 px-2.5 rounded border bg-[#312E81]/70 text-white border-[#8B5CF6]/50 text-left"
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
                            ? 'bg-[#312E81]/85 text-white border-[#8B5CF6]/60'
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
                            ? 'bg-[#312E81]/85 text-white border-[#8B5CF6]/60'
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
                          ? 'bg-[#312E81]/85 text-white border-[#8B5CF6]/60'
                          : 'bg-zinc-800 hover:bg-[#312E81]/75 text-white border-white/10'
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

            {/* 3. OPTIONS (General Options, Transitions, Stinger & Studio Presets) */}
            {tab === 'options' && (
              <div className="space-y-4 text-xs">
                <div className="p-3.5 bg-[#0F172A] border border-white/[0.08] rounded-lg space-y-2.5">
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

                <div className="p-3.5 bg-[#0F172A] border border-white/[0.08] rounded-lg space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">Default Transition &amp; Stinger</span>
                    <button
                      type="button"
                      onClick={onToggleGuides}
                      className={`px-2.5 py-1 rounded border flex items-center gap-1.5 transition-all ${
                        showGuides
                          ? 'bg-[#312E81]/85 text-white border-[#8B5CF6]/60'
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
                                ? 'bg-[#312E81]/85 text-white border-[#8B5CF6]/60'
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
                                ? 'bg-[#312E81]/85 text-white border-[#8B5CF6]/60'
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
                        <Sparkles className="w-3 h-3 text-[#A78BFA]" />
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
                <div className="p-3.5 bg-[#0F172A] border border-white/[0.08] rounded-lg space-y-3">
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
                      className="px-3 py-1.5 text-xs font-semibold bg-[#312E81]/85 hover:bg-[#4C1D95] text-white border border-[#8B5CF6]/60 rounded flex items-center gap-1.5 shrink-0 transition-all"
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
                          className="flex items-center justify-between px-3 py-2 bg-[#161B33] border border-white/[0.07] rounded"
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
                              className="px-2.5 py-1 text-[11px] bg-[#312E81]/85 hover:bg-[#4C1D95] text-white border border-[#8B5CF6]/55 rounded flex items-center gap-1"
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
                      <div className="px-2.5 py-1.5 bg-[#0F172A] border border-white/10 rounded text-zinc-300">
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
                      className="px-2.5 py-1 rounded border bg-[#312E81]/85 hover:bg-[#4C1D95] text-white border-[#8B5CF6]/60 flex items-center gap-1.5"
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
                <div className="p-3.5 bg-[#0F172A] border border-white/[0.08] rounded-lg space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">Master Audio Bus</span>
                    <span className="font-mono-tabular text-[#A78BFA]">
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
                          : 'bg-zinc-900 hover:bg-[#312E81]/70 text-zinc-200 hover:text-white border-white/10'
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
                          ? 'bg-[#312E81]/80 text-white border-[#8B5CF6]/55'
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
                          ? 'bg-[#312E81]/80 text-white border-[#8B5CF6]/55'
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
                          ? 'bg-[#312E81]/80 text-white border-[#8B5CF6]/55'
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

                <div className="p-3.5 bg-[#0F172A] border border-white/[0.08] rounded-lg space-y-3">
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
                    <input
                      type="text"
                      value={preferences.audioOutputDevice}
                      onChange={(e) => patchPrefs({ audioOutputDevice: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                    <label className="sm:text-right text-zinc-300">Headphone Cue Device:</label>
                    <input
                      type="text"
                      value={preferences.headphoneDevice}
                      onChange={(e) => patchPrefs({ headphoneDevice: e.target.value })}
                      className={inputClass}
                    />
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
                <div className="p-3 bg-[#0F172A] border border-white/[0.08] rounded-lg flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Audio Outputs — Auxiliary Buses A, B, C &amp; D
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      Enable, mix, mute, cue, and route Audio Buses A–D. Toggle{' '}
                      <span className="text-[#A78BFA] font-mono-tabular">M</span> on a bus to pass it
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
                            ? 'bg-[#0F172A] border-[#8B5CF6]/30'
                            : 'bg-[#0F172A]/55 border-white/[0.06] opacity-75'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 text-[11px] font-mono-tabular rounded border ${
                                isEnabled
                                  ? 'bg-[#312E81]/85 text-[#A78BFA] border-[#8B5CF6]/60'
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
                                  ? 'bg-[#312E81]/80 hover:bg-[#4C1D95] text-white border-[#8B5CF6]/60'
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
                                  ? 'bg-[#312E81]/85 text-[#A78BFA] border-[#8B5CF6]/65'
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
                                  : 'bg-zinc-900 text-zinc-200 border-white/10 hover:bg-[#312E81]/70 hover:text-white'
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
                                  ? 'bg-[#312E81]/90 text-[#A78BFA] border-[#8B5CF6]/70'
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
                              className="w-16 text-right text-[11px] font-mono-tabular text-[#A78BFA] hover:text-white disabled:opacity-40"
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
                                      ? 'bg-[#312E81]/85 text-white border-[#8B5CF6]/65'
                                      : 'bg-zinc-900/90 text-zinc-400 border-white/10 hover:text-white hover:border-[#8B5CF6]/40'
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
                <div className="font-semibold text-white pb-1 border-b border-white/[0.08]">
                  Remote Web Controller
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
                  <label className="sm:text-right text-zinc-300">Controller Port:</label>
                  <input
                    type="number"
                    disabled={!preferences.webControllerEnabled}
                    value={preferences.webControllerPort}
                    onChange={(e) =>
                      patchPrefs({ webControllerPort: parseInt(e.target.value, 10) || 8088 })
                    }
                    className={`${inputClass} font-mono-tabular disabled:opacity-40`}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Web Site Address:</label>
                  <div className="px-2.5 py-1.5 bg-[#0F172A] border border-white/10 rounded font-mono-tabular text-[#A78BFA] truncate">
                    {typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Access Passcode:</label>
                  <input
                    type="password"
                    disabled={!preferences.webControllerEnabled}
                    value={preferences.webControllerPasscode}
                    placeholder="Optional remote PIN..."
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
                    <span>Read-Only Tally &amp; Preview Mode</span>
                  </label>
                </div>
              </div>
            )}

            {/* 11. TALLY LIGHTS */}
            {tab === 'tally' && (
              <div className="max-w-xl mx-auto space-y-3.5 text-xs">
                <div className="font-semibold text-white pb-1 border-b border-white/[0.08]">
                  Tally Lights &amp; Camera Indicators
                </div>
                <label className="flex items-center gap-2.5 text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferences.tallyEnabled}
                    onChange={(e) => patchPrefs({ tallyEnabled: e.target.checked })}
                    className={checkboxClass}
                  />
                  <span>Enable Program &amp; Preview Tally Signalling</span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                  <label className="sm:text-right text-zinc-300">Tally Protocol:</label>
                  <select
                    disabled={!preferences.tallyEnabled}
                    value={preferences.tallyProtocol}
                    onChange={(e) =>
                      patchPrefs({
                        tallyProtocol: e.target.value as StudioPreferences['tallyProtocol'],
                      })
                    }
                    className={`${selectClass} disabled:opacity-40`}
                  >
                    <option value="WebSocket">WebSocket Network Tally</option>
                    <option value="TSL UMD 3.1">TSL UMD 3.1 (UDP)</option>
                    <option value="Serial / USB">Serial / USB Hardware Box</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] items-center gap-2 sm:gap-3">
                  <span />
                  <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={preferences.tallyShowOnCards}
                      onChange={(e) => patchPrefs({ tallyShowOnCards: e.target.checked })}
                      className={checkboxClass}
                    />
                    <span>Highlight Active Program &amp; Preview Tally Borders on Input Cards</span>
                  </label>
                </div>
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
                    className="px-2.5 py-1 text-[11px] bg-zinc-800 hover:bg-[#312E81]/70 text-zinc-200 hover:text-white border border-white/10 rounded shrink-0 transition-all"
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
                        className="flex items-center justify-between px-3 py-2 bg-[#0F172A] border border-white/[0.08] rounded-lg"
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
                              ? 'bg-[#312E81]/85 text-white border-[#8B5CF6] ring-2 ring-[#8B5CF6]/40'
                              : 'bg-zinc-900 border-white/15 text-[#A78BFA] hover:border-[#8B5CF6]/60 hover:text-white'
                          }`}
                        >
                          {isRebinding ? 'Press key...' : sc.key.toUpperCase()}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 13. ACTIVATORS */}
            {tab === 'activators' && (
              <div className="space-y-3 text-xs">
                <div className="font-semibold text-white pb-1 border-b border-white/[0.08]">
                  Hardware &amp; Event Activators
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 p-2.5 bg-[#0F172A] border border-white/[0.08] rounded-lg">
                  <select
                    value={newActEvent}
                    onChange={(e) => setNewActEvent(e.target.value)}
                    className={selectClass}
                  >
                    <option value="Program Tally Active">Program Tally Active</option>
                    <option value="Preview Tally Active">Preview Tally Active</option>
                    <option value="Audio Peak > -3 dB">Audio Peak &gt; -3 dB</option>
                    <option value="Stream Live Started">Stream Live Started</option>
                    <option value="Fade To Black Active">Fade To Black Active</option>
                  </select>
                  <select
                    value={newActAction}
                    onChange={(e) => setNewActAction(e.target.value)}
                    className={selectClass}
                  >
                    <option value="Send Tally Red LED">Send Tally Red LED</option>
                    <option value="Send MIDI Note On">Send MIDI Note On</option>
                    <option value="Mute Master Audio">Mute Master Audio</option>
                    <option value="Auto-Start Local Recording">Auto-Start Local Recording</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      patchPrefs({
                        activators: [
                          ...preferences.activators,
                          {
                            id: `act-${Date.now()}`,
                            event: newActEvent,
                            inputLabel: 'Studio Global',
                            action: newActAction,
                            enabled: true,
                          },
                        ],
                      })
                    }
                    className="px-3 py-1.5 rounded border bg-[#312E81]/85 hover:bg-[#4C1D95] text-white border-[#8B5CF6]/60 flex items-center gap-1 justify-center"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  {preferences.activators.map((act) => (
                    <div
                      key={act.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 bg-[#0F172A] border border-white/[0.08] rounded-lg"
                    >
                      <label className="flex items-center gap-2.5 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={act.enabled}
                          onChange={() =>
                            patchPrefs({
                              activators: preferences.activators.map((a) =>
                                a.id === act.id ? { ...a, enabled: !a.enabled } : a
                              ),
                            })
                          }
                          className={checkboxClass}
                        />
                        <div className="min-w-0">
                          <div className="text-zinc-100 font-medium truncate">
                            {act.event} → <span className="text-[#A78BFA]">{act.action}</span>
                          </div>
                          <div className="text-[10.5px] text-zinc-500">{act.inputLabel}</div>
                        </div>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          patchPrefs({
                            activators: preferences.activators.filter((a) => a.id !== act.id),
                          })
                        }
                        className="p-1 text-zinc-400 hover:text-white rounded hover:bg-white/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 14. SCRIPTING */}
            {tab === 'scripting' && (
              <div className="space-y-3 text-xs">
                <div className="font-semibold text-white pb-1 border-b border-white/[0.08]">
                  Automation Scripts &amp; Macros
                </div>

                <div className="p-3 bg-[#0F172A] border border-white/[0.08] rounded-lg space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newScriptName}
                      onChange={(e) => setNewScriptName(e.target.value)}
                      placeholder="New script name..."
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newScriptName.trim()) return;
                        patchPrefs({
                          scripts: [
                            ...preferences.scripts,
                            {
                              id: `scr-${Date.now()}`,
                              name: newScriptName.trim(),
                              trigger: 'Manual',
                              code: newScriptCode,
                              enabled: true,
                            },
                          ],
                        });
                        setNewScriptName('');
                      }}
                      className="px-3 py-1.5 rounded border bg-[#312E81]/85 hover:bg-[#4C1D95] text-white border-[#8B5CF6]/60 flex items-center gap-1 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Script</span>
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={newScriptCode}
                    onChange={(e) => setNewScriptCode(e.target.value)}
                    className={`${inputClass} font-mono-tabular text-[11px]`}
                  />
                </div>

                <div className="space-y-2">
                  {preferences.scripts.map((scr) => (
                    <div
                      key={scr.id}
                      className="p-3 bg-[#0F172A] border border-white/[0.08] rounded-lg space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white">{scr.name}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-900 border border-white/10 text-zinc-400">
                            {scr.trigger}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            patchPrefs({
                              scripts: preferences.scripts.filter((s) => s.id !== scr.id),
                            })
                          }
                          className="p-1 text-zinc-400 hover:text-white rounded hover:bg-white/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <pre className="p-2 rounded bg-[#0F172A] border border-white/[0.06] text-[10.5px] font-mono-tabular text-[#A78BFA] overflow-x-auto">
                        {scr.code}
                      </pre>
                    </div>
                  ))}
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

            {/* 16. ABOUT */}
            {tab === 'about' && (
              <div className="max-w-xl mx-auto space-y-4 text-xs">
                <div className="p-4 bg-[#0F172A] border border-[#8B5CF6]/30 rounded-lg space-y-2">
                  <div className="text-sm font-display font-semibold text-white">
                    Switchboard — Live Production Studio
                  </div>
                  <div className="text-[11px] text-[#A78BFA] font-mono-tabular">
                    Broadcast Suite v2.4 · 16:9 + Vertical 9:16 Simulcast Engine
                  </div>
                  <p className="text-zinc-400 leading-relaxed">
                    Multi-input live video switcher, vertical console audio mixer with Master + Buses A–D, Bible Scripture &amp; Songs Lyrics studio, chroma keyer, instant replay, and live RTMP/WHIP streaming.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 bg-[#0F172A] border border-white/[0.08] rounded-lg">
                    <div className="text-[10.5px] text-zinc-400">Active Inputs</div>
                    <div className="text-base font-mono-tabular text-white mt-0.5">{inputs.length}</div>
                  </div>
                  <div className="p-3 bg-[#0F172A] border border-white/[0.08] rounded-lg">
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
            )}
          </div>
        </div>

        {/* Bottom Reference-Style Footer Bar: Import / Export / Default | Show Advanced Settings | OK / Cancel */}
        <div className="shrink-0 bg-[#0A0C12] border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          {/* Left Cluster aligned with sidebar */}
          <div className="sm:w-[208px] px-2.5 py-2.5 bg-[#0F172A] sm:border-r border-white/[0.08] flex items-center gap-1.5">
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
              className="flex-1 py-1.5 px-2 text-[11px] rounded bg-[#141822] hover:bg-[#312E81]/75 text-zinc-200 hover:text-white border border-white/10 hover:border-[#8B5CF6]/50 transition-all"
            >
              Import
            </button>
            <button
              type="button"
              onClick={() => onExportSettingsJson?.()}
              title="Export Settings JSON"
              className="flex-1 py-1.5 px-2 text-[11px] rounded bg-[#141822] hover:bg-[#312E81]/75 text-zinc-200 hover:text-white border border-white/10 hover:border-[#8B5CF6]/50 transition-all"
            >
              Export
            </button>
            <button
              type="button"
              onClick={() => onResetPreferences?.()}
              title="Reset Settings to Defaults"
              className="flex-1 py-1.5 px-2 text-[11px] rounded bg-[#141822] hover:bg-[#312E81]/75 text-zinc-200 hover:text-white border border-white/10 hover:border-[#8B5CF6]/50 transition-all"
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
                className="min-w-[84px] px-4 py-1.5 rounded border bg-[#312E81]/85 hover:bg-[#4C1D95] text-white border-[#8B5CF6]/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] text-xs font-semibold transition-all"
              >
                OK
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[84px] px-4 py-1.5 rounded bg-[#1E1B4B] hover:bg-zinc-800 border border-white/12 text-zinc-200 hover:text-white text-xs transition-all"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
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
}

export const ExternalOutputModal: React.FC<ExternalOutputModalProps> = ({
  open,
  isFullscreen = false,
  onToggleFullscreen,
  onClose,
  registerExternalCanvas,
  programCanvasRef,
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
            className="px-2.5 py-1.5 text-xs bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded-lg flex items-center gap-1.5 transition-all"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Display Fullscreen</span>
          </button>
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              title="Windowed External View"
              className="px-2.5 py-1.5 text-xs bg-zinc-800 hover:bg-[#312E81]/70 hover:backdrop-blur-md border border-transparent hover:border-[#8B5CF6]/45 text-zinc-100 rounded-lg flex items-center gap-1.5 transition-all"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Window</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleClose}
            title="Close External Display (Esc)"
            className="px-2.5 py-1.5 text-xs bg-zinc-800 hover:bg-[#312E81]/70 hover:backdrop-blur-md border border-transparent hover:border-[#8B5CF6]/45 text-white rounded-lg flex items-center gap-1 transition-all"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        ref={containerRef}
        className="w-full max-w-4xl bg-zinc-950 border border-white/10 rounded-xl overflow-hidden shadow-2xl"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-zinc-900 border-b border-white/[0.08]">
          <span className="text-xs font-semibold text-white">
            External Program Feed · Clean Broadcast Output
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onToggleFullscreen?.();
                requestBrowserFullscreen();
              }}
              className="px-3 py-1.5 text-xs font-medium bg-zinc-800 hover:bg-[#312E81]/70 hover:backdrop-blur-md text-white rounded-lg border border-white/10 hover:border-[#8B5CF6]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] flex items-center gap-1.5 transition-all"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Fullscreen</span>
            </button>
            <button
              type="button"
              onClick={launchNativePiP}
              className="px-3 py-1.5 text-xs font-medium bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded-lg flex items-center gap-1.5 transition-all"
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
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[#161B33]/95 border border-white/[0.12] rounded-xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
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
                      ? 'bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-zinc-950 text-zinc-300 border-white/10 hover:bg-[#312E81]/70 hover:backdrop-blur-md hover:border-[#8B5CF6]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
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
                    ? 'bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                    : 'bg-zinc-800 hover:bg-[#312E81]/70 hover:backdrop-blur-md hover:border-[#8B5CF6]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-white border-white/10'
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
                      ? 'bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-zinc-950 text-zinc-300 border-white/10 hover:bg-[#312E81]/70 hover:backdrop-blur-md hover:border-[#8B5CF6]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                  }`}
                >
                  Fill 9:16
                </button>
                <button
                  type="button"
                  onClick={() => onChangeConfig({ ...config, fitMode: 'contain' })}
                  className={`py-1.5 rounded border text-[11px] transition-all ${
                    config.fitMode === 'contain'
                      ? 'bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-zinc-950 text-zinc-300 border-white/10 hover:bg-[#312E81]/70 hover:backdrop-blur-md hover:border-[#8B5CF6]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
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
                  ? 'bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                  : 'bg-zinc-800 hover:bg-[#312E81]/70 hover:backdrop-blur-md border-white/10 hover:border-[#8B5CF6]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-white'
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
              className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-[#312E81]/70 hover:backdrop-blur-md border border-white/10 hover:border-[#8B5CF6]/45 text-zinc-100 hover:text-white text-xs transition-all"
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
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#161B33]/95 border border-white/[0.12] rounded-xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
        <div className="flex items-center justify-between px-4 py-3 bg-[#1E1B4B] border-b border-white/[0.08] gap-2">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#A78BFA]" />
            <h2 className="text-sm font-display font-semibold text-white">
              Stream Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-[#312E81]/70 transition-colors"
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
                return (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => onSelectSlot(slot.id)}
                    className={`px-2.5 py-2 rounded-md border text-left transition-all ${
                      isSelected
                        ? 'bg-[#312E81]/80 text-white border-[#8B5CF6]/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                        : 'bg-[#0F172A] text-zinc-300 border-white/10 hover:bg-[#312E81]/55 hover:text-white'
                    }`}
                  >
                    <div className="text-[10px] font-mono-tabular text-[#A78BFA]">
                      Channel {slot.slotNumber}
                    </div>
                    <div className="text-[11px] font-semibold truncate">{displayName}</div>
                  </button>
                );
              })}
            </div>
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
                className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#8B5CF6]"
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
                className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#8B5CF6]"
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
                      ? 'bg-[#312E81]/80 text-white border-[#8B5CF6]/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                      : 'bg-[#0F172A] text-zinc-300 border-white/10 hover:bg-[#312E81]/50 hover:text-white'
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
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-[#0F172A] border border-white/10 rounded-md text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#8B5CF6]"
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
                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-[#0F172A] border border-white/10 rounded-md text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#8B5CF6]"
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
              className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-[#0F172A] border border-white/10 rounded-md text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#8B5CF6]"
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
                className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#8B5CF6]"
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
                className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#8B5CF6]"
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
                  ? 'bg-[#312E81]/80 hover:bg-[#4C1D95]/88 text-white border-[#8B5CF6]/55'
                  : 'bg-zinc-800 hover:bg-[#312E81]/70 border-white/10 hover:border-[#8B5CF6]/45 text-white'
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
                className="px-3.5 py-1.5 rounded-md bg-zinc-800 hover:bg-[#312E81]/70 border border-white/10 hover:border-[#8B5CF6]/45 text-zinc-200 hover:text-white text-xs transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveStreamSettings();
                  onClose();
                }}
                className="px-4 py-1.5 rounded-md border bg-[#312E81]/85 hover:bg-[#4C1D95]/90 text-white border-[#8B5CF6]/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.24)] text-xs font-semibold flex items-center gap-1.5 transition-all"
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
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[#161B33]/95 border border-white/[0.12] rounded-xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
        <div className="flex items-center justify-between px-4 py-3 bg-[#1E1B4B] border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Disc className="w-4 h-4 text-[#A78BFA]" />
            <h2 className="text-sm font-display font-semibold text-white">
              Recording Output Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-[#312E81]/70 transition-colors"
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
                      ? 'bg-[#312E81]/80 text-white border-[#8B5CF6]/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-[#0F172A] text-zinc-300 border-white/10 hover:bg-[#312E81]/55 hover:text-white'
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
                className="w-full px-2.5 py-1.5 bg-[#0F172A] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#8B5CF6]"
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
                className="w-full px-2.5 py-1.5 bg-[#0F172A] border border-white/10 rounded-md text-white disabled:opacity-45 focus:outline-none focus:border-[#8B5CF6]"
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
                className="w-full px-2.5 py-1.5 font-mono-tabular bg-[#0F172A] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#8B5CF6]"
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
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#0F172A] border border-white/10 rounded-md text-zinc-200 focus:outline-none focus:border-[#8B5CF6]"
              />
              <button
                type="button"
                onClick={onBrowseStorageLocation}
                className="px-3 py-1.5 rounded-md border bg-[#312E81]/80 hover:bg-[#4C1D95]/88 text-white border-[#8B5CF6]/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] flex items-center gap-1.5 shrink-0 transition-all"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Browse</span>
              </button>
            </div>
            <p className="text-[10px] text-zinc-500 mt-1">
              Select a local folder to save recordings directly, or leave default to download via your browser.
            </p>
          </div>

          {/* Footer: Start/Stop Recording + Cancel + Save */}
          <div className="pt-2.5 border-t border-white/[0.08] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onToggleRecording}
              className={`px-3.5 py-1.5 rounded-md border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                isRecording
                  ? 'bg-[#312E81]/80 hover:bg-[#4C1D95]/88 text-white border-[#8B5CF6]/55'
                  : 'bg-zinc-800 hover:bg-[#312E81]/70 border-white/10 hover:border-[#8B5CF6]/45 text-white'
              }`}
            >
              <Disc className="w-3.5 h-3.5" />
              <span>{isRecording ? 'Stop Recording' : 'Start Recording'}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-md bg-zinc-800 hover:bg-[#312E81]/70 border border-white/10 hover:border-[#8B5CF6]/45 text-zinc-200 hover:text-white text-xs transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveRecordSettings();
                  onClose();
                }}
                className="px-4 py-1.5 rounded-md border bg-[#312E81]/85 hover:bg-[#4C1D95]/90 text-white border-[#8B5CF6]/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.24)] text-xs font-semibold flex items-center gap-1.5 transition-all"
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
