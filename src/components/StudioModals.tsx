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
  Disc,
  Grid,
  Sparkles,
} from 'lucide-react';
import {
  AudioMasterSettings,
  BroadcastInput,
  ReplayClip,
  ShortcutBinding,
  StingerConfig,
  StreamConfig,
  StreamConnectionState,
  StreamTransportMode,
  StudioPreset,
  TitleConfig,
  TitleTemplate,
  TransitionType,
  VerticalConfig,
  VerticalPlatform,
} from '../types/broadcast';
import { drawTitleGraphic } from '../engine/videoCompositor';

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
      <div className="w-full max-w-2xl bg-[#0D0F14]/95 border border-white/[0.12] rounded-xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
        <div className="flex items-center justify-between px-4 py-3 bg-[#12151C] border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-[#74ACFF]" />
            <h2 className="text-base font-display font-semibold text-white">
              Instant Replay & Slow-Motion Engine
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-[#14326B]/70 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Rolling Ring Buffer Status */}
          <div className="p-3 bg-[#07090D] border border-white/[0.08] rounded-lg flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-white">
                Rolling Program Ring Buffer
              </div>
              <div className="text-xs font-mono-tabular text-[#74ACFF] mt-0.5">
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
                  className="px-3 py-1.5 text-xs font-semibold bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md disabled:opacity-40 text-white border border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded transition-all"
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
                      ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                  }`}
                >
                  {sp}x
                </button>
              ))}
              {isReplayActive && (
                <button
                  type="button"
                  onClick={onStopReplay}
                  className="ml-2 px-3 py-1 text-xs font-semibold bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded flex items-center gap-1 transition-all"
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
              <div className="py-8 text-center text-xs text-zinc-400 bg-[#07090D] border border-white/[0.08] rounded-lg">
                No replay clips marked yet. Let the Program output run for a few seconds and click{' '}
                <span className="text-[#74ACFF] font-medium">Mark Last 5s</span>.
              </div>
            ) : (
              clips.map((clip) => (
                <div
                  key={clip.id}
                  className="p-2.5 bg-[#07090D] border border-white/[0.08] rounded-lg flex items-center justify-between gap-3"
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
                      className="px-3 py-1.5 text-xs font-semibold bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded flex items-center gap-1 transition-all"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Play ({speed}x)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteClip(clip.id)}
                      className="p-1.5 text-zinc-400 hover:text-white rounded border border-transparent hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 transition-all"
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
          ctx.fillStyle = '#0D131F';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.fillStyle = '#141D2E';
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
      <div className="w-full max-w-3xl bg-[#0D0F14]/95 border border-white/[0.12] rounded-xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#12151C] border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Type className="w-4 h-4 text-[#74ACFF]" />
            <h2 className="text-base font-display font-semibold text-white">
              GT Title & Lower-Third Designer
            </h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-[#14326B]/70 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-[1.2fr_1fr] gap-4">
          <div className="space-y-3">
            <div className="aspect-video bg-[#06070A] border border-white/10 rounded-lg overflow-hidden">
              <canvas ref={previewCanvasRef} width={640} height={360} className="w-full h-full block" />
            </div>

            <div className="flex items-center justify-between gap-2">
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="flex-1 px-2.5 py-1.5 text-xs bg-[#07090D] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#4B85EA]"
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
                className="px-3 py-1.5 text-xs font-semibold bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded-md whitespace-nowrap transition-all"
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
                className="w-full px-2.5 py-1.5 text-xs bg-[#07090D] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#4B85EA]"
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
                className="w-full px-2.5 py-1.5 text-xs bg-[#07090D] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#4B85EA]"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-300 mb-1">Subtitle / Ticker Copy</label>
              <input
                type="text"
                value={draft.subtitle}
                onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-[#07090D] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#4B85EA]"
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
                      className="w-2/3 px-2 py-1 text-xs bg-[#07090D] border border-white/10 rounded-md text-white"
                    />
                    <input
                      type="number"
                      value={draft.homeScore ?? 0}
                      onChange={(e) => setDraft({ ...draft, homeScore: parseInt(e.target.value, 10) || 0 })}
                      className="w-1/3 px-2 py-1 text-xs bg-[#07090D] border border-white/10 rounded-md text-white"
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
                      className="w-2/3 px-2 py-1 text-xs bg-[#07090D] border border-white/10 rounded-md text-white"
                    />
                    <input
                      type="number"
                      value={draft.awayScore ?? 0}
                      onChange={(e) => setDraft({ ...draft, awayScore: parseInt(e.target.value, 10) || 0 })}
                      className="w-1/3 px-2 py-1 text-xs bg-[#07090D] border border-white/10 rounded-md text-white"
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
                  className="w-full h-8 bg-[#07090D] border border-white/10 rounded-md cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-300 mb-1">Text Color</label>
                <input
                  type="color"
                  value={draft.textColor}
                  onChange={(e) => setDraft({ ...draft, textColor: e.target.value })}
                  className="w-full h-8 bg-[#07090D] border border-white/10 rounded-md cursor-pointer"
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
                className="px-3 py-1.5 text-xs font-medium bg-zinc-800 hover:bg-[#14326B]/70 hover:backdrop-blur-md text-white border border-white/10 hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] rounded-md transition-all"
              >
                Save as New Input
              </button>
              <button
                type="button"
                onClick={() => {
                  if (selectedId) onUpdateTitle(selectedId, draft);
                  onClose();
                }}
                className="px-4 py-1.5 text-xs font-semibold bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded-md transition-all"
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
   ALL STUDIO SETTINGS MODAL (Stream, Vertical, Audio & Switcher, Shortcuts, Presets)
   ============================================================================ */
export type StudioSettingsTab = 'stream' | 'vertical' | 'audio' | 'shortcuts' | 'presets';

interface StudioSettingsModalProps {
  open: boolean;
  initialTab: StudioSettingsTab;
  onClose: () => void;
  streamConfig: StreamConfig;
  onUpdateStreamConfig: (cfg: StreamConfig) => void;
  isStreaming: boolean;
  mainStreamState?: StreamConnectionState;
  mainStreamMessage?: string;
  onToggleStreaming: () => void;
  isRecording: boolean;
  onToggleRecording: () => void;
  verticalConfig: VerticalConfig;
  onUpdateVerticalConfig: (cfg: VerticalConfig) => void;
  isVerticalStreaming: boolean;
  verticalStreamState?: StreamConnectionState;
  verticalStreamMessage?: string;
  onToggleVerticalStreaming: () => void;
  inputs: BroadcastInput[];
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
  streamConfig,
  onUpdateStreamConfig,
  isStreaming,
  mainStreamState = 'idle',
  mainStreamMessage = '',
  onToggleStreaming,
  isRecording,
  onToggleRecording,
  verticalConfig,
  onUpdateVerticalConfig,
  isVerticalStreaming,
  verticalStreamState = 'idle',
  verticalStreamMessage = '',
  onToggleVerticalStreaming,
  inputs,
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

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl bg-[#0D0F14]/95 border border-white/[0.12] rounded-xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
        <div className="flex items-center justify-between px-4 py-3 bg-[#12151C] border-b border-white/[0.08] gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'stream', label: 'Stream & Record', icon: Radio },
              { id: 'vertical', label: 'Vertical 9:16', icon: Smartphone },
              { id: 'audio', label: 'Audio & Output', icon: Sliders },
              { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
              { id: 'presets', label: 'Presets', icon: Save },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as StudioSettingsTab)}
                  className={`px-2.5 py-1 text-xs font-medium rounded border flex items-center gap-1.5 transition-all ${
                    tab === t.id
                      ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'border-transparent text-zinc-300 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded border border-transparent hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 transition-all shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 max-h-[75vh] overflow-y-auto studio-scroll">
          {tab === 'stream' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-300 mb-1">Destination Profile</label>
                  <input
                    type="text"
                    value={streamConfig.destinationName}
                    onChange={(e) =>
                      onUpdateStreamConfig({ ...streamConfig, destinationName: e.target.value })
                    }
                    className="w-full px-3 py-1.5 text-xs bg-[#07090D] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#4B85EA]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-300 mb-1">Ingest Transport</label>
                  <div className="grid grid-cols-3 gap-1">
                    {([
                      { id: 'auto', label: 'Auto' },
                      { id: 'whip', label: 'WHIP WebRTC' },
                      { id: 'rtmp', label: 'RTMP Relay' },
                    ] as { id: StreamTransportMode; label: string }[]).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          onUpdateStreamConfig({ ...streamConfig, transportMode: m.id })
                        }
                        className={`py-1.5 text-[11px] rounded border transition-all ${
                          (streamConfig.transportMode || 'auto') === m.id
                            ? 'bg-[#14326B]/75 text-white border-[#4B85EA]/55'
                            : 'bg-[#07090D] text-zinc-300 border-white/10 hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-300 mb-1">RTMP Server URL</label>
                  <input
                    type="text"
                    value={streamConfig.rtmpUrl}
                    onChange={(e) =>
                      onUpdateStreamConfig({ ...streamConfig, rtmpUrl: e.target.value })
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-[#07090D] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#4B85EA]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-300 mb-1">WHIP WebRTC URL (Optional)</label>
                  <input
                    type="text"
                    value={streamConfig.whipUrl || ''}
                    placeholder="https://ingest.example.com/whip"
                    onChange={(e) =>
                      onUpdateStreamConfig({ ...streamConfig, whipUrl: e.target.value })
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-[#07090D] border border-white/10 rounded-md text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#4B85EA]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-300 mb-1">Stream Key / Bearer Token</label>
                <input
                  type="password"
                  value={streamConfig.streamKey}
                  onChange={(e) =>
                    onUpdateStreamConfig({ ...streamConfig, streamKey: e.target.value })
                  }
                  className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-[#07090D] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#4B85EA]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-zinc-300 mb-1">Resolution</label>
                  <select
                    value={streamConfig.resolution}
                    onChange={(e) =>
                      onUpdateStreamConfig({
                        ...streamConfig,
                        resolution: e.target.value as StreamConfig['resolution'],
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#07090D] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#4B85EA]"
                  >
                    <option value="1920x1080">1920 x 1080 (FHD)</option>
                    <option value="1280x720">1280 x 720 (HD)</option>
                    <option value="3840x2160">3840 x 2160 (4K)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-300 mb-1">Frame Rate</label>
                  <select
                    value={streamConfig.fps}
                    onChange={(e) =>
                      onUpdateStreamConfig({
                        ...streamConfig,
                        fps: parseInt(e.target.value, 10) as 30 | 60,
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#07090D] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#4B85EA]"
                  >
                    <option value={30}>30 fps</option>
                    <option value={60}>60 fps</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-300 mb-1">Bitrate (kbps)</label>
                  <input
                    type="number"
                    value={streamConfig.bitrateKbps}
                    onChange={(e) =>
                      onUpdateStreamConfig({
                        ...streamConfig,
                        bitrateKbps: parseInt(e.target.value, 10) || 4500,
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-[#07090D] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#4B85EA]"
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

              <div className="pt-2 flex flex-wrap items-center gap-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={onToggleStreaming}
                  className={`px-3 py-1.5 text-xs font-semibold rounded border flex items-center gap-1.5 transition-all ${
                    isStreaming || mainStreamState === 'connecting'
                      ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-zinc-800 hover:bg-[#14326B]/70 hover:backdrop-blur-md border-white/10 hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-white'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>
                    {mainStreamState === 'connecting'
                      ? 'Connecting Stream...'
                      : isStreaming
                      ? 'Stop Main Stream'
                      : 'Start Main Stream'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onToggleRecording}
                  className={`px-3 py-1.5 text-xs font-semibold rounded border flex items-center gap-1.5 transition-all ${
                    isRecording
                      ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-zinc-800 hover:bg-[#14326B]/70 hover:backdrop-blur-md border-white/10 hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-white'
                  }`}
                >
                  <Disc className="w-3.5 h-3.5" />
                  <span>{isRecording ? 'Stop Recording' : 'Start Recording (.webm)'}</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'vertical' && (
            <div className="space-y-3 text-xs">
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
                      className={`py-2 px-2 rounded-lg border text-center transition-all ${
                        verticalConfig.platform === p
                          ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                          : 'bg-zinc-950 text-zinc-300 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                      }`}
                    >
                      {VERTICAL_PLATFORM_DEFAULTS[p].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-2.5 bg-zinc-950/80 border border-white/[0.08] rounded-lg space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-200">Vertical Video Source</span>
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
                    className={`px-2.5 py-1 text-[11px] rounded border transition-all ${
                      verticalConfig.linkedToProgram
                        ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                        : 'bg-zinc-800 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-white border-white/10'
                    }`}
                  >
                    {verticalConfig.linkedToProgram ? 'Linked to Main Program' : 'Independent Scene'}
                  </button>
                </div>

                {!verticalConfig.linkedToProgram && (
                  <select
                    value={verticalConfig.sourceInputId || ''}
                    onChange={(e) =>
                      onUpdateVerticalConfig({ ...verticalConfig, sourceInputId: e.target.value || null })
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

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Framing Mode</label>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => onUpdateVerticalConfig({ ...verticalConfig, fitMode: 'cover' })}
                      className={`py-1.5 rounded border text-[11px] transition-all ${
                        verticalConfig.fitMode === 'cover'
                          ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                          : 'bg-zinc-950 text-zinc-300 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                      }`}
                    >
                      Fill 9:16
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateVerticalConfig({ ...verticalConfig, fitMode: 'contain' })}
                      className={`py-1.5 rounded border text-[11px] transition-all ${
                        verticalConfig.fitMode === 'contain'
                          ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                          : 'bg-zinc-950 text-zinc-300 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                      }`}
                    >
                      Fit 16:9
                    </button>
                  </div>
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
                    className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/10 rounded text-zinc-100"
                  >
                    <option value="1080x1920">1080 × 1920 (Full HD 9:16)</option>
                    <option value="720x1280">720 × 1280 (HD 9:16)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Vertical RTMP URL</label>
                  <input
                    type="text"
                    value={verticalConfig.rtmpUrl}
                    onChange={(e) =>
                      onUpdateVerticalConfig({ ...verticalConfig, rtmpUrl: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/10 rounded text-zinc-100 font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Vertical WHIP URL (Optional)</label>
                  <input
                    type="text"
                    value={verticalConfig.whipUrl || ''}
                    placeholder="https://ingest.example.com/whip"
                    onChange={(e) =>
                      onUpdateVerticalConfig({ ...verticalConfig, whipUrl: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/10 rounded text-zinc-100 font-mono-tabular placeholder:text-zinc-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Vertical Stream Key</label>
                  <input
                    type="password"
                    value={verticalConfig.streamKey}
                    onChange={(e) =>
                      onUpdateVerticalConfig({ ...verticalConfig, streamKey: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/10 rounded text-zinc-100 font-mono-tabular"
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
                    className="w-full px-2.5 py-1.5 bg-zinc-950 border border-white/10 rounded text-zinc-100"
                  >
                    <option value="auto">Auto (WHIP if URL set, else RTMP)</option>
                    <option value="whip">WHIP WebRTC</option>
                    <option value="rtmp">RTMP Relay</option>
                  </select>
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

              <div className="pt-2 border-t border-white/[0.08] flex justify-start">
                <button
                  type="button"
                  onClick={onToggleVerticalStreaming}
                  className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                    isVerticalStreaming || verticalStreamState === 'connecting'
                      ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-zinc-800 hover:bg-[#14326B]/70 hover:backdrop-blur-md border-white/10 hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-white'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>
                    {verticalStreamState === 'connecting'
                      ? 'Connecting Vertical...'
                      : isVerticalStreaming
                      ? 'Stop Vertical Stream'
                      : 'Start Vertical Stream'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {tab === 'audio' && (
            <div className="space-y-4 text-xs">
              <div className="p-3 bg-[#07090D] border border-white/[0.08] rounded-lg space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-200">Master Audio Bus Volume</span>
                  <span className="font-mono-tabular text-[#74ACFF]">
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
                    className={`px-3 py-1.5 rounded-md border flex items-center gap-1.5 transition-all ${
                      masterMuted
                        ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                        : 'bg-zinc-900 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-zinc-200 hover:text-white border-white/10'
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
                        ? 'bg-[#14326B]/75 text-white border-[#4B85EA]/50'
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
                        ? 'bg-[#14326B]/75 text-white border-[#4B85EA]/50'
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
                        ? 'bg-[#14326B]/75 text-white border-[#4B85EA]/50'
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

              <div className="p-3 bg-[#07090D] border border-white/[0.08] rounded-lg space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-200">Broadcast Safe Area Guides (Preview / PGM / Vertical)</span>
                  <button
                    type="button"
                    onClick={onToggleGuides}
                    className={`px-3 py-1 rounded border flex items-center gap-1.5 transition-all ${
                      showGuides
                        ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                        : 'bg-zinc-900 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-zinc-200 hover:text-white border-white/10'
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
                              ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                              : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                          }`}
                        >
                          {t.replace('-', ' ')}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1.5">Default Transition Duration</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[300, 500, 1000, 2000].map((ms) => (
                      <button
                        key={ms}
                        type="button"
                        onClick={() => onChangeTransitionDuration(ms)}
                        className={`py-1.5 rounded border font-mono-tabular transition-all ${
                          transitionDuration === ms
                            ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                            : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                        }`}
                      >
                        {(ms / 1000).toFixed(1)}s
                      </button>
                    ))}
                  </div>
                </div>

                {/* Stinger Transition Routing */}
                <div className="pt-2 border-t border-white/[0.07] space-y-2">
                  <div className="flex items-center gap-1.5 text-zinc-200">
                    <Sparkles className="w-3.5 h-3.5 text-[#74ACFF]" />
                    <span>Stinger Transition Routing</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Stinger Source Input</label>
                      <select
                        value={stingerConfig.inputId || ''}
                        onChange={(e) =>
                          onUpdateStingerConfig({ inputId: e.target.value || null })
                        }
                        className="w-full px-2.5 py-1.5 bg-zinc-900 border border-white/10 rounded text-zinc-100"
                      >
                        <option value="">Built-in Switchboard Sapphire Sweep</option>
                        {inputs.map((inp) => (
                          <option key={inp.id} value={inp.id}>
                            #{String(inp.number).padStart(2, '0')} · {inp.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                        <span>Stinger Cut Point</span>
                        <span className="font-mono-tabular text-[#74ACFF]">
                          {Math.round(stingerConfig.cutPoint * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={15}
                        max={85}
                        value={Math.round(stingerConfig.cutPoint * 100)}
                        onChange={(e) =>
                          onUpdateStingerConfig({
                            cutPoint: parseInt(e.target.value, 10) / 100,
                          })
                        }
                        className="studio-slider w-full"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'shortcuts' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 pb-1">
                <span className="text-xs text-zinc-400">
                  Click any key badge to rebind. Hotkeys automatically pause whenever a modal or text field is active.
                </span>
                <button
                  type="button"
                  onClick={onResetShortcuts}
                  className="px-2.5 py-1 text-[11px] bg-zinc-800 hover:bg-[#14326B]/70 text-zinc-200 hover:text-white border border-white/10 rounded shrink-0 transition-all"
                >
                  Reset Defaults
                </button>
              </div>
              <div className="space-y-2 max-h-68 overflow-y-auto studio-scroll">
                {shortcuts.map((sc) => {
                  const isRebinding = rebindingId === sc.id;
                  return (
                    <div
                      key={sc.id}
                      className="flex items-center justify-between px-3 py-2 bg-[#07090D] border border-white/[0.08] rounded-lg"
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
                            ? 'bg-[#14326B]/85 text-white border-[#4B85EA] ring-2 ring-[#4B85EA]/40'
                            : 'bg-zinc-900 border-white/15 text-[#74ACFF] hover:border-[#4B85EA]/60 hover:text-white'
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

          {tab === 'presets' && (
            <div className="space-y-4">
              <div className="text-[11px] text-zinc-400 bg-[#07090D] border border-white/[0.08] rounded-lg px-3 py-2">
                Uploaded videos, audio tracks, and image decks are saved in browser media storage for instant preset reload. Live hardware webcams, microphones, and screen captures are omitted from presets and must be reconnected when needed.
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Preset name..."
                  className="flex-1 px-3 py-1.5 text-xs bg-[#07090D] border border-white/10 rounded-md text-white focus:outline-none focus:border-[#4B85EA]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (presetName.trim()) {
                      onSavePreset(presetName.trim());
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-semibold bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded-md flex items-center gap-1.5 transition-all"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Current Studio
                </button>
              </div>

              <div className="space-y-2 max-h-52 overflow-y-auto studio-scroll">
                {presets.length === 0 ? (
                  <div className="py-6 text-center text-xs text-zinc-400 bg-[#07090D] border border-white/[0.08] rounded-lg">
                    No saved presets yet. Save your input lineup, chroma key settings, and overlays above.
                  </div>
                ) : (
                  presets.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between px-3 py-2 bg-[#07090D] border border-white/[0.08] rounded-lg"
                    >
                      <div>
                        <div className="text-xs font-semibold text-white">{p.name}</div>
                        <div className="text-[11px] text-zinc-400">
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
                          className="px-2.5 py-1 text-xs font-medium bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded flex items-center gap-1 transition-all"
                        >
                          <Upload className="w-3 h-3" />
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePreset(p.id)}
                          className="p-1 text-zinc-400 hover:text-white border border-transparent hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 rounded transition-all"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="pt-2 border-t border-white/[0.08] flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onResetStudio();
                    onClose();
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-zinc-800 hover:bg-[#14326B]/70 hover:backdrop-blur-md border border-white/10 hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] rounded-md transition-all"
                >
                  Reset Studio to Defaults
                </button>
              </div>
            </div>
          )}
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
            className="px-2.5 py-1.5 text-xs bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded-lg flex items-center gap-1.5 transition-all"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Display Fullscreen</span>
          </button>
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              title="Windowed External View"
              className="px-2.5 py-1.5 text-xs bg-zinc-800 hover:bg-[#14326B]/70 hover:backdrop-blur-md border border-transparent hover:border-[#4B85EA]/45 text-zinc-100 rounded-lg flex items-center gap-1.5 transition-all"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>Window</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleClose}
            title="Close External Display (Esc)"
            className="px-2.5 py-1.5 text-xs bg-zinc-800 hover:bg-[#14326B]/70 hover:backdrop-blur-md border border-transparent hover:border-[#4B85EA]/45 text-white rounded-lg flex items-center gap-1 transition-all"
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
              className="px-3 py-1.5 text-xs font-medium bg-zinc-800 hover:bg-[#14326B]/70 hover:backdrop-blur-md text-white rounded-lg border border-white/10 hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] flex items-center gap-1.5 transition-all"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Fullscreen</span>
            </button>
            <button
              type="button"
              onClick={launchNativePiP}
              className="px-3 py-1.5 text-xs font-medium bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded-lg flex items-center gap-1.5 transition-all"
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
      <div className="w-full max-w-lg bg-[#0D0F14]/95 border border-white/[0.12] rounded-xl overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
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
                      ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-zinc-950 text-zinc-300 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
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
                    ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                    : 'bg-zinc-800 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-white border-white/10'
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
                      ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-zinc-950 text-zinc-300 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                  }`}
                >
                  Fill 9:16
                </button>
                <button
                  type="button"
                  onClick={() => onChangeConfig({ ...config, fitMode: 'contain' })}
                  className={`py-1.5 rounded border text-[11px] transition-all ${
                    config.fitMode === 'contain'
                      ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'bg-zinc-950 text-zinc-300 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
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
                  ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                  : 'bg-zinc-800 hover:bg-[#14326B]/70 hover:backdrop-blur-md border-white/10 hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-white'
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
              className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-[#14326B]/70 hover:backdrop-blur-md border border-white/10 hover:border-[#4B85EA]/45 text-zinc-100 hover:text-white text-xs transition-all"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
