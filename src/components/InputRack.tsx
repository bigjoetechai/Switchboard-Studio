import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Volume2,
  VolumeX,
  Settings,
  Play,
  Pause,
  X,
  Sparkles,
  Zap,
  Scissors,
  Repeat,
  Copy,
  Pencil,
  Eye,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Trash2,
  Radio,
  Disc,
  Square,
  MonitorUp,
  Headphones,
  ChevronDown,
  Check,
  BookOpen,
  Music,
} from 'lucide-react';
import {
  BroadcastInput,
  InputCategory,
  OverlayChannelNumber,
  OverlayChannelState,
  StreamConnectionState,
  StreamSlotConfig,
} from '../types/broadcast';
import { inputHasAudio } from '../data/initialStudio';

interface InputRackProps {
  inputs: BroadcastInput[];
  previewId: string;
  programId: string;
  selectedInputId: string;
  isDockOpen: boolean;
  overlays: OverlayChannelState[];
  channelLevels: Record<string, number>;
  registerThumbCanvas: (inputId: string, canvas: HTMLCanvasElement | null) => void;
  onSelectPreview: (id: string) => void;
  onCutToProgram: (id: string) => void;
  onQuickPlay: (id: string) => void;
  onSelectInspect: (id: string) => void;
  onToggleInputMute: (id: string) => void;
  onToggleInputPfl: (id: string) => void;
  onChangeInputVolume: (id: string, volume: number) => void;
  onToggleInputPlay: (id: string) => void;
  onToggleInputLoop: (id: string) => void;
  onAssignAndToggleOverlay: (inputId: string, channel: OverlayChannelNumber) => void;
  onAssignStingerSource?: (inputId: string) => void;
  stingerInputId?: string | null;
  onOpenAddModal: () => void;
  onRemoveInput: (id: string) => void;
  onDuplicateInput: (id: string) => void;
  onRenameInput: (id: string, name: string) => void;
  onMoveInput: (id: string, direction: -1 | 1) => void;
  onResetInputEffects: (id: string) => void;
  onShiftInputContent: (sourceId: string, targetId: string) => void;
  onDropFilesIntoInput: (targetId: string, files: File[]) => void;
  isStreaming: boolean;
  mainStreamState?: StreamConnectionState;
  streamSeconds: number;
  streamSlots: StreamSlotConfig[];
  activeStreamSlotId: string;
  onSelectStreamSlot: (slotId: string) => void;
  onOpenStreamSettings: (slotId?: string) => void;
  onToggleStreaming: () => void;
  isRecording: boolean;
  recordingSeconds: number;
  onToggleRecording: () => void;
  onOpenRecordSettings: () => void;
  isExternalOpen: boolean;
  onToggleExternal: () => void;
  isBibleActive: boolean;
  isBibleWindowOpen?: boolean;
  bibleLabel?: string;
  onOpenBible: () => void;
  onToggleBibleLive: () => void;
  isSongsActive: boolean;
  isSongsWindowOpen?: boolean;
  songsLabel?: string;
  onOpenSongs: () => void;
  onToggleSongsLive: () => void;
  systemPerformance: {
    cpuPercent: number;
    memPercent: number;
    gpuPercent: number;
    fps: number;
    resolution: string;
  };
  rightDock?: React.ReactNode;
}

function formatTimer(sec: number): string {
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

const CATEGORIES: { id: InputCategory; label: string }[] = [
  { id: 'all', label: 'All Inputs' },
  { id: 'cameras', label: 'Cameras' },
  { id: 'media', label: 'Media & Sync' },
  { id: 'titles', label: 'Titles & GFX' },
  { id: 'virtual', label: 'MultiView' },
];

const OVERLAY_NUMBERS: OverlayChannelNumber[] = [1, 2, 3, 4, 5, 6, 7, 8];

interface VerticalInputAudioProps {
  volume: number;
  muted: boolean;
  pfl: boolean;
  afvBlocked: boolean;
  level: number;
  inputName: string;
  onToggleMute: () => void;
  onTogglePfl: () => void;
  onChangeVolume: (v: number) => void;
}

const VerticalInputAudio: React.FC<VerticalInputAudioProps> = ({
  volume,
  muted,
  pfl,
  afvBlocked,
  level,
  inputName,
  onToggleMute,
  onTogglePfl,
  onChangeVolume,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const updateVolumeFromY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratioFromBottom = 1 - (clientY - rect.top) / rect.height;
    const clamped = Math.max(0, Math.min(1, ratioFromBottom));
    onChangeVolume(Math.round(clamped * 150) / 100);
  };

  const faderPct = Math.min(100, Math.max(0, (volume / 1.5) * 100));
  const vuPct = Math.min(100, Math.max(0, Math.round(level * 100)));

  return (
    <div className="w-7 shrink-0 bg-zinc-900/95 border-l border-white/[0.08] flex flex-col items-center justify-between py-0.5 px-0.5 gap-0.5 select-none">
      <div className="flex flex-col items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={onToggleMute}
          title={muted ? `Unmute ${inputName}` : `Mute ${inputName}`}
          className={`p-0.5 rounded transition-colors shrink-0 ${
            muted
              ? 'bg-red-600/25 text-red-400 hover:bg-red-600/35'
              : 'text-[#8B5CF6] hover:bg-[#8B5CF6]/15'
          }`}
        >
          {muted ? <VolumeX className="w-2.5 h-2.5" /> : <Volume2 className="w-2.5 h-2.5" />}
        </button>

        <button
          type="button"
          onClick={onTogglePfl}
          title={pfl ? `Disable Headphone Cue (PFL) on ${inputName}` : `Cue in Headphones (PFL)`}
          aria-label={`PFL Cue ${inputName}`}
          className={`p-0.5 rounded transition-colors shrink-0 ${
            pfl
              ? 'bg-[#312E81]/85 text-[#A78BFA] ring-1 ring-[#8B5CF6]/60'
              : 'text-zinc-500 hover:text-zinc-200 hover:bg-white/10'
          }`}
        >
          <Headphones className="w-2.5 h-2.5" />
        </button>
      </div>

      {/* Vertical Volume Fader + Live Vertical VU Bar */}
      <div className="flex-1 w-full flex items-stretch justify-center gap-0.5 min-h-[44px]">
        <div
          ref={trackRef}
          role="slider"
          aria-label={`${inputName} vertical volume`}
          aria-valuemin={0}
          aria-valuemax={150}
          aria-valuenow={Math.round(volume * 100)}
          tabIndex={0}
          onPointerDown={(e) => {
            setDragging(true);
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            updateVolumeFromY(e.clientY);
          }}
          onPointerMove={(e) => {
            if (dragging) updateVolumeFromY(e.clientY);
          }}
          onPointerUp={() => setDragging(false)}
          className="relative w-3 bg-zinc-950 border border-white/10 rounded cursor-ns-resize flex flex-col justify-end overflow-visible"
        >
          <div
            style={{ height: `${faderPct}%` }}
            className={`w-full rounded-b transition-[height] duration-75 ${
              muted || afvBlocked ? 'bg-zinc-700' : 'bg-[#8B5CF6]/80'
            }`}
          />
          <div
            style={{ bottom: `calc(${faderPct}% - 3px)` }}
            className="absolute left-0 right-0 h-1.5 bg-zinc-100 border border-zinc-950 rounded-xs shadow"
          />
        </div>

        <div className="w-1 bg-zinc-950 border border-white/[0.07] rounded-full overflow-hidden flex flex-col justify-end">
          <div
            style={{ height: `${vuPct}%` }}
            className={`w-full transition-[height] duration-75 ${
              level > 0.85
                ? 'bg-red-500'
                : level > 0.65
                ? 'bg-amber-400'
                : 'bg-emerald-500'
            }`}
          />
        </div>
      </div>

      <span className="text-[7.5px] font-mono-tabular text-zinc-300 leading-none">
        {muted ? 'MUTE' : afvBlocked ? 'AFV' : `${Math.round(volume * 100)}%`}
      </span>
    </div>
  );
};

export const InputRack: React.FC<InputRackProps> = ({
  inputs,
  previewId,
  programId,
  selectedInputId,
  isDockOpen,
  overlays,
  channelLevels,
  registerThumbCanvas,
  onSelectPreview,
  onCutToProgram,
  onQuickPlay,
  onSelectInspect,
  onToggleInputMute,
  onToggleInputPfl,
  onChangeInputVolume,
  onToggleInputPlay,
  onToggleInputLoop,
  onAssignAndToggleOverlay,
  onAssignStingerSource,
  stingerInputId,
  onOpenAddModal,
  onRemoveInput,
  onDuplicateInput,
  onRenameInput,
  onMoveInput,
  onResetInputEffects,
  onShiftInputContent,
  onDropFilesIntoInput,
  isStreaming,
  mainStreamState = 'idle',
  streamSeconds,
  streamSlots,
  activeStreamSlotId,
  onSelectStreamSlot,
  onOpenStreamSettings,
  onToggleStreaming,
  isRecording,
  recordingSeconds,
  onToggleRecording,
  onOpenRecordSettings,
  isExternalOpen,
  onToggleExternal,
  isBibleActive,
  isBibleWindowOpen = false,
  bibleLabel,
  onOpenBible,
  onToggleBibleLive,
  isSongsActive,
  isSongsWindowOpen = false,
  songsLabel,
  onOpenSongs,
  onToggleSongsLive,
  systemPerformance,
  rightDock,
}) => {
  const [category, setCategory] = useState<InputCategory>('all');
  const [query, setQuery] = useState('');
  const [streamMenuOpen, setStreamMenuOpen] = useState(false);
  const streamMenuRef = useRef<HTMLDivElement>(null);
  const [contextMenu, setContextMenu] = useState<{
    inputId: string;
    x: number;
    y: number;
  } | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [momentaryBtn, setMomentaryBtn] = useState<{
    inputId: string;
    kind: 'cut' | 'qplay';
  } | null>(null);
  const momentaryTimerRef = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const flashMomentary = (inputId: string, kind: 'cut' | 'qplay') => {
    if (momentaryTimerRef.current !== null) {
      window.clearTimeout(momentaryTimerRef.current);
    }
    setMomentaryBtn({ inputId, kind });
    momentaryTimerRef.current = window.setTimeout(() => {
      setMomentaryBtn(null);
      momentaryTimerRef.current = null;
    }, 180);
  };

  useEffect(() => {
    return () => {
      if (momentaryTimerRef.current !== null) {
        window.clearTimeout(momentaryTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!streamMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!streamMenuRef.current?.contains(e.target as Node)) {
        setStreamMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStreamMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [streamMenuOpen]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = (e: Event) => {
      if (e.type === 'mousedown' && menuRef.current?.contains(e.target as Node)) {
        return;
      }
      setContextMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const handleOpenContextMenu = (e: React.MouseEvent, inputId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const menuWidth = 228;
    const menuHeight = 435;
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8));
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight - 8));
    setContextMenu({ inputId, x, y });
  };

  const commitRename = () => {
    if (renamingId && renameValue.trim()) {
      onRenameInput(renamingId, renameValue);
    }
    setRenamingId(null);
    setRenameValue('');
  };

  const contextInput = contextMenu
    ? inputs.find((i) => i.id === contextMenu.inputId) || null
    : null;
  const contextIndex = contextInput ? inputs.findIndex((i) => i.id === contextInput.id) : -1;

  const filteredInputs = useMemo(() => {
    return inputs.filter((inp) => {
      if (category !== 'all' && inp.category !== category) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          inp.name.toLowerCase().includes(q) ||
          String(inp.number).includes(q) ||
          inp.type.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [inputs, category, query]);

  return (
    <div className="flex-1 min-w-0 min-h-0 flex flex-col gap-1">
      {/* Upper Row: Input Cards Panel + Right Audio Mixer & Studio Tools Dock (Dock stops above the bottom panel and pushes only Input Cards) */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-1 overflow-hidden">
        <div className="flex-1 min-w-0 min-h-0 max-lg:min-h-[300px] lg:h-full flex flex-col bg-zinc-900/75 backdrop-blur-md border border-white/[0.09] rounded-lg overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_10px_28px_rgba(0,0,0,0.5)]">
          {/* Input Rack Toolbar (Fixed at Top) */}
      <div className="shrink-0 z-10 flex flex-wrap items-center justify-between gap-1.5 px-2 py-1 bg-[#161B33]/95 border-b border-white/[0.07]">
        <div className="flex items-center gap-1 p-0.5 bg-[#0F172A]/90 border border-white/[0.07] rounded-md overflow-x-auto shadow-inner">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-2 py-0.5 text-[11px] rounded border transition-all duration-150 whitespace-nowrap shrink-0 ${
                category === cat.id
                  ? 'bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                  : 'border-transparent text-zinc-400 hover:bg-[#312E81]/70 hover:backdrop-blur-md hover:border-[#8B5CF6]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="relative">
            <Search className="w-3 h-3 text-zinc-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter inputs..."
              className="w-32 sm:w-40 pl-7 pr-2 py-0.5 text-[11px] bg-[#0F172A]/95 border border-white/10 rounded-md text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]/35 focus:border-[#8B5CF6]"
            />
          </div>
        </div>
      </div>

      {/* Input Grid (Scrolls independently between fixed top and bottom bars, cards never overlap) */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-1.5 bg-[#07080C]/70 grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,176px)] auto-rows-[176px] gap-1.5 content-start items-start">
        {filteredInputs.map((inp) => {
          const isProgram = inp.id === programId;
          const isPreview = inp.id === previewId;
          const isInspected = isDockOpen && inp.id === selectedInputId;
          const level = channelLevels[inp.id] ?? 0;
          const hasAudio = inputHasAudio(inp);
          const afvBlocked = inp.audio.afv && !isProgram;
          const isPlayingActive =
            (inp.type === 'video' && Boolean(inp.isPlaying)) ||
            (inp.type === 'colorbars' && Boolean(inp.testToneEnabled)) ||
            Boolean(inp.isPlaying);
          const isCutFlashing =
            momentaryBtn?.inputId === inp.id && momentaryBtn.kind === 'cut';
          const isQPlayFlashing =
            momentaryBtn?.inputId === inp.id && momentaryBtn.kind === 'qplay';

          const isDropTarget = dragOverId === inp.id && draggingId !== inp.id;
          const borderClass = isDropTarget
            ? 'ring-2 ring-[#8B5CF6] border-transparent'
            : isProgram
            ? 'ring-2 ring-red-500 border-transparent'
            : isPreview
            ? 'ring-2 ring-emerald-500 border-transparent'
            : 'border-white/[0.08] hover:border-white/20';

          return (
            <div
              key={inp.id}
              onContextMenu={(e) => handleOpenContextMenu(e, inp.id)}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = e.dataTransfer.types.includes('Files') ? 'copy' : 'move';
                if (dragOverId !== inp.id) setDragOverId(inp.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setDragOverId((prev) => (prev === inp.id ? null : prev));
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverId(null);
                setDraggingId(null);
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  onDropFilesIntoInput(inp.id, Array.from(e.dataTransfer.files));
                  return;
                }
                const sourceId = e.dataTransfer.getData('application/x-visionmix-input-id');
                if (sourceId && sourceId !== inp.id) {
                  onShiftInputContent(sourceId, inp.id);
                }
              }}
              className={`min-w-0 w-full h-[176px] flex flex-col bg-[#161B33] border ${borderClass} rounded-lg overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_4px_12px_rgba(0,0,0,0.45)] transition-all duration-150`}
            >
              {/* Dark Cyan Input Header Label Bar */}
              <div className="h-[26px] shrink-0 flex items-center justify-between px-1.5 bg-[#312E81] border-b border-[#334155] gap-1">
                <div className="flex items-center gap-1 min-w-0 flex-1">
                  <span className="text-[10px] font-mono-tabular text-[#A78BFA] shrink-0">
                    {String(inp.number).padStart(2, '0')}
                  </span>
                  {renamingId === inp.id ? (
                    <input
                      type="text"
                      autoFocus
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onBlur={commitRename}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitRename();
                        } else if (e.key === 'Escape') {
                          setRenamingId(null);
                          setRenameValue('');
                        }
                      }}
                      className="w-full min-w-0 px-1 py-0.5 text-[11px] bg-zinc-950/90 text-white border border-[#8B5CF6]/65 rounded focus:outline-none"
                    />
                  ) : (
                    <span
                      onDoubleClick={() => {
                        setRenamingId(inp.id);
                        setRenameValue(inp.name);
                      }}
                      className="text-[11px] text-[#F8FAFC] truncate"
                      title={`${inp.name} (Right-click for options)`}
                    >
                      {inp.name}
                    </span>
                  )}
                </div>
                {inputs.length > 2 && (
                  <button
                    type="button"
                    onClick={() => onRemoveInput(inp.id)}
                    title="Close Input"
                    aria-label={`Close ${inp.name}`}
                    className="p-0.5 rounded text-[#A78BFA] hover:text-white hover:bg-red-600/80 transition-colors shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Thumbnail Canvas + Right-Side Vertical Audio Level Strip (Fixed height across all input types) */}
              <div className="h-[98px] shrink-0 flex items-stretch bg-black overflow-hidden">
                <div
                  draggable
                  onDragStart={(e) => {
                    setDraggingId(inp.id);
                    e.dataTransfer.setData('application/x-visionmix-input-id', inp.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragEnd={() => {
                    setDraggingId(null);
                    setDragOverId(null);
                  }}
                  onClick={() => onSelectPreview(inp.id)}
                  onDoubleClick={() => onCutToProgram(inp.id)}
                  title="Click for Preview · Double-click to Cut · Drag onto another card to shift contents"
                  className="relative flex-1 min-w-0 h-full bg-black cursor-pointer group overflow-hidden"
                >
                  <canvas
                    ref={(el) => registerThumbCanvas(inp.id, el)}
                    width={320}
                    height={180}
                    className="w-full h-full block object-contain"
                  />

                  {isProgram && (
                    <span className="absolute top-1 right-1 px-1 py-0.5 text-[8.5px] font-mono-tabular bg-red-600 text-white rounded shadow">
                      PGM
                    </span>
                  )}
                  {isPreview && !isProgram && (
                    <span className="absolute top-1 right-1 px-1 py-0.5 text-[8.5px] font-mono-tabular bg-emerald-600 text-white rounded shadow">
                      PVW
                    </span>
                  )}

                  {inp.chromaKey.enabled && (
                    <span className="absolute top-1 left-1 px-1 py-0.5 text-[8.5px] font-mono-tabular bg-zinc-950/80 backdrop-blur-sm text-emerald-400 border border-emerald-500/30 rounded flex items-center gap-0.5">
                      <Sparkles className="w-2.5 h-2.5" /> KEY
                    </span>
                  )}
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-end justify-end p-1 opacity-0 group-hover:opacity-100">
                    <span className="px-1 py-0.5 text-[9px] font-mono-tabular bg-zinc-950/85 text-white rounded border border-white/10">
                      PVW
                    </span>
                  </div>
                </div>

                {/* Vertical Volume Fader & Audio Meter on Right Side (only when input contains audio) */}
                {hasAudio && (
                  <VerticalInputAudio
                    volume={inp.audio.volume}
                    muted={inp.audio.muted}
                    pfl={Boolean(inp.audio.pfl)}
                    afvBlocked={afvBlocked}
                    level={level}
                    inputName={inp.name}
                    onToggleMute={() => onToggleInputMute(inp.id)}
                    onTogglePfl={() => onToggleInputPfl(inp.id)}
                    onChangeVolume={(vol) => onChangeInputVolume(inp.id, vol)}
                  />
                )}
              </div>

              {/* Bottom Control Bar: Left 4x2 Overlays (1-4 top, 5-8 bottom) + Right 3-Column Action Buttons */}
              <div className="h-[50px] shrink-0 px-1 py-1 bg-[#0F172A] border-t border-white/[0.07] flex items-center justify-between gap-1">
                {/* 8 Overlays arranged 4 on top, 4 below */}
                <div className="grid grid-cols-4 gap-0.5 shrink-0">
                  {OVERLAY_NUMBERS.map((ch) => {
                    const ovl = overlays.find((o) => o.channel === ch);
                    const isAssignedAndOn = ovl?.active && ovl?.inputId === inp.id;
                    const isAssigned = ovl?.inputId === inp.id;
                    return (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => onAssignAndToggleOverlay(inp.id, ch)}
                        title={`Toggle Overlay ${ch}`}
                        className={`w-3.5 h-3.5 text-[8.5px] font-mono-tabular rounded border transition-all duration-150 ${
                          isAssignedAndOn
                            ? 'bg-amber-600 text-white border-amber-400/60 shadow-sm'
                            : isAssigned
                            ? 'bg-zinc-800 text-amber-300 border-amber-500/40'
                            : 'bg-zinc-900/90 text-zinc-400 border-white/[0.07] hover:text-white hover:bg-zinc-800'
                        }`}
                      >
                        {ch}
                      </button>
                    );
                  })}
                </div>

                {/* Action Buttons: Col 1 (Cut over Q.Play), Col 2 (Loop over Duplicate), Col 3 Right Corner (Play over Settings) */}
                <div className="flex items-center justify-end gap-0.5 shrink-0">
                  {/* Column 1: Momentary Cut on top of Momentary Q.Play (toggle once, never stay on) */}
                  <div className="flex flex-col gap-0.5 w-[45px]">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        flashMomentary(inp.id, 'cut');
                        onCutToProgram(inp.id);
                      }}
                      title="Cut directly to Program"
                      className={`w-full h-[18px] px-0.5 rounded border flex items-center justify-center gap-0.5 text-[8.5px] transition-colors ${
                        isCutFlashing
                          ? 'bg-[#4C1D95] text-white border-[#A78BFA]/70'
                          : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-white/10'
                      }`}
                    >
                      <Scissors className="w-2.5 h-2.5 shrink-0" />
                      <span>Cut</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        flashMomentary(inp.id, 'qplay');
                        onQuickPlay(inp.id);
                      }}
                      title="Quick Play (Transition directly to Program)"
                      className={`w-full h-[18px] px-0.5 rounded border flex items-center justify-center gap-0.5 text-[8.5px] transition-colors ${
                        isQPlayFlashing
                          ? 'bg-[#8B5CF6] text-white border-[#A78BFA]'
                          : 'bg-[#312E81]/80 hover:bg-[#7C3AED] text-[#A78BFA] hover:text-white border-[#8B5CF6]/35'
                      }`}
                    >
                      <Zap className="w-2.5 h-2.5 shrink-0" />
                      <span>Q.Play</span>
                    </button>
                  </div>

                  {/* Column 2: Loop on top, Duplicate under Loop */}
                  <div className="flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => onToggleInputLoop(inp.id)}
                      title={inp.loop ? 'Loop Enabled' : 'Enable Loop'}
                      className={`w-[18px] h-[18px] rounded border flex items-center justify-center transition-colors ${
                        inp.loop
                          ? 'bg-violet-600 hover:bg-violet-500 text-white border-violet-400/60 shadow-sm'
                          : 'bg-violet-600/20 hover:bg-violet-600 text-violet-300 hover:text-white border-violet-500/40'
                      }`}
                    >
                      <Repeat className="w-2.5 h-2.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDuplicateInput(inp.id)}
                      title={`Duplicate ${inp.name}`}
                      aria-label={`Duplicate ${inp.name}`}
                      className="w-[18px] h-[18px] rounded border flex items-center justify-center transition-colors bg-[#312E81]/85 hover:bg-[#7C3AED] text-[#A78BFA] hover:text-white border-[#8B5CF6]/40"
                    >
                      <Copy className="w-2.5 h-2.5" />
                    </button>
                  </div>

                  {/* Column 3 (Right Corner): Play on top of Settings Gear */}
                  <div className="flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => onToggleInputPlay(inp.id)}
                      title={isPlayingActive ? 'Pause' : 'Play'}
                      className={`w-[18px] h-[18px] rounded border flex items-center justify-center transition-colors ${
                        isPlayingActive
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400/60 shadow-sm'
                          : 'bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border-emerald-500/40'
                      }`}
                    >
                      {isPlayingActive ? (
                        <Pause className="w-2.5 h-2.5" />
                      ) : (
                        <Play className="w-2.5 h-2.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectInspect(inp.id)}
                      title="Input Settings (Color, Chroma Key, PTZ, Audio)"
                      className={`w-[18px] h-[18px] rounded border flex items-center justify-center transition-colors ${
                        isInspected
                          ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950 border-amber-300 shadow-sm'
                          : 'bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-zinc-950 border-amber-400/40'
                      }`}
                    >
                      <Settings className="w-2.5 h-2.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {filteredInputs.length === 0 && (
          <div className="col-span-full py-10 text-center text-sm text-zinc-400">
            No inputs match this filter. Click{' '}
            <span className="text-[#8B5CF6]">Add Input</span> below to add a source.
          </div>
        )}
          </div>
        </div>

        {/* Audio Mixer & Studio Tools Dock sits beside the Input Cards and above the Add Input bottom panel */}
        {rightDock}
      </div>

      {/* Full-Width Bottom Panel (Add Input, Stream, Record, External, Bible, Songs, Performance) — never pushed by StudioDock */}
      <div className="shrink-0 relative z-20 px-2 py-1 bg-[#161B33]/95 backdrop-blur-md border border-white/[0.09] rounded-lg flex flex-wrap items-center justify-between gap-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_6px_18px_rgba(0,0,0,0.45)]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenAddModal}
            className="px-2.5 py-1 text-[11px] bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md active:translate-y-px text-white rounded-md border border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)] flex items-center gap-1 transition-all duration-150 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3 h-3" />
            <span>Add Input</span>
          </button>

          {/* Stream Split Control: Stream + Stream 1..4 Dropdown + Settings Gear */}
          <div ref={streamMenuRef} className="relative flex items-stretch shrink-0">
            {(() => {
              const activeSlot =
                streamSlots.find((s) => s.id === activeStreamSlotId) || streamSlots[0];
              const activeLabel = activeSlot?.destinationName?.trim() || 'Stream 1';
              return (
                <>
                  <button
                    type="button"
                    onClick={onToggleStreaming}
                    title={`Stream to ${activeLabel}`}
                    className={`px-2.5 py-1 text-[11px] rounded-l-md border flex items-center gap-1 transition-all duration-150 whitespace-nowrap ${
                      isStreaming || mainStreamState === 'connecting'
                        ? 'bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                        : 'bg-zinc-950/90 text-zinc-200 border-white/10 hover:bg-[#312E81]/70 hover:backdrop-blur-md hover:text-white hover:border-[#8B5CF6]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                    }`}
                  >
                    <Radio className="w-3 h-3" />
                    <span className="font-mono-tabular">
                      {mainStreamState === 'connecting'
                        ? 'Connecting...'
                        : isStreaming
                        ? `LIVE ${formatTimer(streamSeconds)}`
                        : 'Stream'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStreamMenuOpen((o) => !o)}
                    title="Select Stream Channel (Stream 1–4)"
                    aria-label="Select Stream Channel"
                    aria-expanded={streamMenuOpen}
                    className={`px-1.5 py-1 text-[11px] border-y border-r flex items-center justify-center transition-all duration-150 ${
                      streamMenuOpen
                        ? 'bg-[#4C1D95]/85 text-white border-[#8B5CF6]/55'
                        : 'bg-zinc-950/90 text-zinc-300 border-white/10 hover:bg-[#312E81]/70 hover:text-white hover:border-[#8B5CF6]/45'
                    }`}
                  >
                    <ChevronDown className="w-3 h-3" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenStreamSettings(activeSlot?.id)}
                    title="Configure Stream Settings"
                    aria-label="Configure Stream Settings"
                    className="px-1.5 py-1 text-[11px] rounded-r-md border-y border-r bg-zinc-950/90 text-zinc-300 border-white/10 hover:bg-[#312E81]/70 hover:text-white hover:border-[#8B5CF6]/45 flex items-center justify-center transition-all duration-150"
                  >
                    <Settings className="w-3 h-3" />
                  </button>

                  {streamMenuOpen && (
                    <div className="absolute bottom-full left-0 mb-1.5 w-64 z-50 bg-[#161B33]/98 backdrop-blur-xl border border-white/15 rounded-lg shadow-[0_14px_38px_rgba(0,0,0,0.8)] overflow-hidden py-1">
                      <div className="px-2.5 py-1 border-b border-white/[0.08] flex items-center justify-between text-[10px] tracking-wider uppercase text-zinc-400">
                        <span>Stream Channels</span>
                        <span className="text-zinc-500">1 – 4</span>
                      </div>
                      {streamSlots.map((slot) => {
                        const selected = slot.id === activeSlot?.id;
                        const defaultName = `Stream ${slot.slotNumber}`;
                        const displayName = slot.destinationName.trim() || defaultName;
                        const isCustomized = displayName !== defaultName;
                        const subtitle = slot.rtmpUrl.trim()
                          ? slot.rtmpUrl.trim()
                          : slot.whipUrl?.trim()
                          ? slot.whipUrl.trim()
                          : 'Click gear to configure destination';
                        return (
                          <div
                            key={slot.id}
                            className={`flex items-center justify-between gap-1 px-2 py-1.5 transition-colors ${
                              selected
                                ? 'bg-[#312E81]/75 text-white'
                                : 'text-zinc-200 hover:bg-[#312E81]/45 hover:text-white'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onSelectStreamSlot(slot.id);
                                setStreamMenuOpen(false);
                              }}
                              className="flex-1 min-w-0 text-left flex items-center gap-2 text-xs"
                            >
                              <span className="w-4 h-4 rounded bg-zinc-900/90 border border-white/10 text-[10px] font-mono-tabular text-[#A78BFA] flex items-center justify-center shrink-0">
                                {slot.slotNumber}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-semibold flex items-center gap-1.5">
                                  <span className="truncate">{displayName}</span>
                                  {isCustomized && (
                                    <span className="text-[9.5px] text-zinc-400 font-normal shrink-0">
                                      (S{slot.slotNumber})
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-zinc-400 truncate">{subtitle}</div>
                              </div>
                              {selected && (
                                <Check className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectStreamSlot(slot.id);
                                setStreamMenuOpen(false);
                                onOpenStreamSettings(slot.id);
                              }}
                              title={`Configure ${displayName}`}
                              className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/10 shrink-0"
                            >
                              <Settings className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>

          {/* Record Split Control: Record + Recording Settings Gear */}
          <div className="flex items-stretch shrink-0">
            <button
              type="button"
              onClick={onToggleRecording}
              className={`px-2.5 py-1 text-[11px] rounded-l-md border flex items-center gap-1 transition-all duration-150 whitespace-nowrap ${
                isRecording
                  ? 'bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                  : 'bg-zinc-950/90 text-zinc-200 border-white/10 hover:bg-[#312E81]/70 hover:backdrop-blur-md hover:text-white hover:border-[#8B5CF6]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
              }`}
            >
              {isRecording ? (
                <Square className="w-2.5 h-2.5 fill-current" />
              ) : (
                <Disc className="w-3 h-3" />
              )}
              <span className="font-mono-tabular">
                {isRecording ? `REC ${formatTimer(recordingSeconds)}` : 'Record'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenRecordSettings}
              title="Configure Recording Format, Type, Resolution & Storage"
              aria-label="Configure Recording Settings"
              className="px-1.5 py-1 text-[11px] rounded-r-md border-y border-r bg-zinc-950/90 text-zinc-300 border-white/10 hover:bg-[#312E81]/70 hover:text-white hover:border-[#8B5CF6]/45 flex items-center justify-center transition-all duration-150"
            >
              <Settings className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleExternal}
            className={`px-2.5 py-1 text-[11px] rounded-md border flex items-center gap-1 transition-all duration-150 whitespace-nowrap shrink-0 ${
              isExternalOpen
                ? 'bg-[#312E81]/75 hover:bg-[#4C1D95]/85 backdrop-blur-md text-white border-[#8B5CF6]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                : 'bg-zinc-950/90 text-zinc-200 border-white/10 hover:bg-[#312E81]/70 hover:backdrop-blur-md hover:text-white hover:border-[#8B5CF6]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
            }`}
          >
            <MonitorUp className="w-3 h-3" />
            <span>External</span>
          </button>

          {/* Bible Scripture Studio Split Control: Bible toggles window + Live Icon (Blue highlight ONLY on Live icon) */}
          <div className="flex items-stretch shrink-0">
            <button
              type="button"
              onClick={onOpenBible}
              aria-pressed={isBibleWindowOpen}
              title={
                isBibleWindowOpen
                  ? 'Close Bible Scripture Studio'
                  : bibleLabel
                  ? `Open Bible Scripture Studio (${bibleLabel})`
                  : 'Open Bible Scripture Studio'
              }
              className={`px-2.5 py-1 text-[11px] rounded-l-md border flex items-center gap-1 transition-all duration-150 whitespace-nowrap shrink-0 ${
                isBibleWindowOpen
                  ? 'bg-zinc-900 text-white border-white/25 hover:bg-[#312E81]/70 hover:border-[#8B5CF6]/45'
                  : 'bg-zinc-950/90 text-zinc-200 border-white/10 hover:bg-[#312E81]/70 hover:backdrop-blur-md hover:text-white hover:border-[#8B5CF6]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
              }`}
            >
              <BookOpen className="w-3 h-3 text-[#A78BFA]" />
              <span>Bible</span>
            </button>
            <button
              type="button"
              onClick={onToggleBibleLive}
              aria-pressed={isBibleActive}
              title={
                isBibleActive
                  ? 'Turn Bible Live Input Off'
                  : 'Turn Bible Live Input On (Auto-adds Bible input card without going straight to Program)'
              }
              aria-label={isBibleActive ? 'Turn Bible Live Input Off' : 'Turn Bible Live Input On'}
              className={`px-1.5 py-1 text-[11px] rounded-r-md border-y border-r flex items-center justify-center transition-all duration-150 shrink-0 ${
                isBibleActive
                  ? 'bg-[#312E81]/95 hover:bg-[#4C1D95] text-[#A78BFA] border-[#8B5CF6]/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_0_10px_rgba(139,92,246,0.35)]'
                  : 'bg-zinc-950/90 text-zinc-400 border-white/10 hover:bg-[#312E81]/70 hover:text-white hover:border-[#8B5CF6]/45'
              }`}
            >
              <Radio
                className={`w-3 h-3 ${
                  isBibleActive ? 'text-[#A78BFA]' : 'text-zinc-400'
                }`}
              />
            </button>
          </div>

          {/* Songs / Lyrics Studio Split Control: Songs toggles window + Live Icon (Blue highlight ONLY on Live icon) */}
          <div className="flex items-stretch shrink-0">
            <button
              type="button"
              onClick={onOpenSongs}
              aria-pressed={isSongsWindowOpen}
              title={
                isSongsWindowOpen
                  ? 'Close Songs & Lyrics Studio'
                  : songsLabel
                  ? `Open Songs & Lyrics Studio (${songsLabel})`
                  : 'Open Songs & Lyrics Studio'
              }
              className={`px-2.5 py-1 text-[11px] rounded-l-md border flex items-center gap-1 transition-all duration-150 whitespace-nowrap shrink-0 ${
                isSongsWindowOpen
                  ? 'bg-zinc-900 text-white border-white/25 hover:bg-[#312E81]/70 hover:border-[#8B5CF6]/45'
                  : 'bg-zinc-950/90 text-zinc-200 border-white/10 hover:bg-[#312E81]/70 hover:backdrop-blur-md hover:text-white hover:border-[#8B5CF6]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
              }`}
            >
              <Music className="w-3 h-3 text-[#A78BFA]" />
              <span>Songs</span>
            </button>
            <button
              type="button"
              onClick={onToggleSongsLive}
              aria-pressed={isSongsActive}
              title={
                isSongsActive
                  ? 'Turn Songs Live Input Off'
                  : 'Turn Songs Live Input On (Auto-adds Songs & Lyrics input card without going straight to Program)'
              }
              aria-label={isSongsActive ? 'Turn Songs Live Input Off' : 'Turn Songs Live Input On'}
              className={`px-1.5 py-1 text-[11px] rounded-r-md border-y border-r flex items-center justify-center transition-all duration-150 shrink-0 ${
                isSongsActive
                  ? 'bg-[#312E81]/95 hover:bg-[#4C1D95] text-[#A78BFA] border-[#8B5CF6]/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_0_10px_rgba(139,92,246,0.35)]'
                  : 'bg-zinc-950/90 text-zinc-400 border-white/10 hover:bg-[#312E81]/70 hover:text-white hover:border-[#8B5CF6]/45'
              }`}
            >
              <Radio
                className={`w-3 h-3 ${
                  isSongsActive ? 'text-[#A78BFA]' : 'text-zinc-400'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-mono-tabular">
          <div
            title="Live System Performance & Output Telemetry"
            className="flex items-center gap-2 px-2 py-0.5 rounded-md bg-zinc-950/85 border border-white/[0.08] text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
          >
            <span className="inline-flex items-center gap-1">
              <span className="text-zinc-500">CPU</span>
              <span
                className={
                  systemPerformance.cpuPercent >= 85
                    ? 'text-red-400'
                    : systemPerformance.cpuPercent >= 65
                    ? 'text-amber-400'
                    : 'text-emerald-400'
                }
              >
                {systemPerformance.cpuPercent}%
              </span>
            </span>
            <span className="text-zinc-700">|</span>
            <span className="inline-flex items-center gap-1">
              <span className="text-zinc-500">MEM</span>
              <span
                className={
                  systemPerformance.memPercent >= 85
                    ? 'text-red-400'
                    : systemPerformance.memPercent >= 65
                    ? 'text-amber-400'
                    : 'text-[#8B5CF6]'
                }
              >
                {systemPerformance.memPercent}%
              </span>
            </span>
            <span className="text-zinc-700">|</span>
            <span className="inline-flex items-center gap-1">
              <span className="text-zinc-500">GPU</span>
              <span
                className={
                  systemPerformance.gpuPercent >= 85
                    ? 'text-red-400'
                    : systemPerformance.gpuPercent >= 65
                    ? 'text-amber-400'
                    : 'text-[#A78BFA]'
                }
              >
                {systemPerformance.gpuPercent}%
              </span>
            </span>
            <span className="text-zinc-700">|</span>
            <span className="text-zinc-200">{systemPerformance.resolution}</span>
            <span className="text-zinc-700">·</span>
            <span className="text-emerald-400">{systemPerformance.fps} FPS</span>
          </div>

          <span className="text-zinc-400 whitespace-nowrap">
            {filteredInputs.length} / {inputs.length} Inputs
          </span>
        </div>
      </div>

      {/* Right-Click Context Menu */}
      {contextMenu && contextInput && (
        <div
          ref={menuRef}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-50 w-56 py-1.5 bg-zinc-900/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl shadow-black/75 text-xs text-zinc-200 select-none"
        >
          <div className="px-3 py-1.5 border-b border-white/[0.08] flex items-center gap-1.5">
            <span className="text-[10px] font-mono-tabular text-[#A78BFA] shrink-0">
              #{String(contextInput.number).padStart(2, '0')}
            </span>
            <span className="truncate text-white">{contextInput.name}</span>
          </div>

          <div className="py-1">
            <button
              type="button"
              onClick={() => {
                onSelectPreview(contextInput.id);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-emerald-600/20 hover:text-emerald-300 text-left transition-colors"
            >
              <Eye className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Send to Preview</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onCutToProgram(contextInput.id);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-red-600/20 hover:text-red-300 text-left transition-colors"
            >
              <Scissors className="w-3.5 h-3.5 text-red-400 shrink-0" />
              <span>Cut to Program</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onQuickPlay(contextInput.id);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-[#312E81]/85 hover:text-[#A78BFA] text-left transition-colors"
            >
              <Zap className="w-3.5 h-3.5 text-[#8B5CF6] shrink-0" />
              <span>Quick Play</span>
            </button>
          </div>

          <div className="border-t border-white/[0.08] py-1">
            <button
              type="button"
              onClick={() => {
                onDuplicateInput(contextInput.id);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-[#312E81]/85 hover:text-white text-left transition-colors"
            >
              <Copy className="w-3.5 h-3.5 text-[#8B5CF6] shrink-0" />
              <span>Duplicate Input</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRenamingId(contextInput.id);
                setRenameValue(contextInput.name);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-white/[0.08] hover:text-white text-left transition-colors"
            >
              <Pencil className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span>Rename Input</span>
            </button>

            <button
              type="button"
              disabled={contextIndex <= 0}
              onClick={() => {
                onMoveInput(contextInput.id, -1);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-white/[0.08] hover:text-white disabled:opacity-35 disabled:pointer-events-none text-left transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span>Move Earlier</span>
            </button>

            <button
              type="button"
              disabled={contextIndex === -1 || contextIndex >= inputs.length - 1}
              onClick={() => {
                onMoveInput(contextInput.id, 1);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-white/[0.08] hover:text-white disabled:opacity-35 disabled:pointer-events-none text-left transition-colors"
            >
              <ArrowRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span>Move Later</span>
            </button>
          </div>

          <div className="border-t border-white/[0.08] py-1">
            <button
              type="button"
              onClick={() => {
                onToggleInputPlay(contextInput.id);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-emerald-600/20 hover:text-emerald-300 text-left transition-colors"
            >
              {contextInput.isPlaying ||
              (contextInput.type === 'colorbars' && contextInput.testToneEnabled) ? (
                <>
                  <Pause className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Play</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleInputLoop(contextInput.id);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-violet-600/20 hover:text-violet-300 text-left transition-colors"
            >
              <Repeat className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <span>{contextInput.loop ? 'Disable Loop' : 'Enable Loop'}</span>
            </button>

            {inputHasAudio(contextInput) && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onToggleInputMute(contextInput.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-white/[0.08] hover:text-white text-left transition-colors"
                >
                  {contextInput.audio.muted ? (
                    <>
                      <Volume2 className="w-3.5 h-3.5 text-[#8B5CF6] shrink-0" />
                      <span>Unmute Audio</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3.5 h-3.5 text-red-400 shrink-0" />
                      <span>Mute Audio</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onToggleInputPfl(contextInput.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-[#312E81]/40 hover:text-white text-left transition-colors"
                >
                  <Headphones className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
                  <span>{contextInput.audio.pfl ? 'Disable PFL Cue' : 'Toggle PFL Cue'}</span>
                </button>
              </>
            )}
            {onAssignStingerSource &&
              (contextInput.type === 'stinger' ||
                contextInput.type === 'video' ||
                contextInput.type === 'photos' ||
                contextInput.type === 'image') && (
                <button
                  type="button"
                  onClick={() => {
                    onAssignStingerSource(contextInput.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-[#312E81]/40 hover:text-white text-left transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
                  <span>
                    {stingerInputId === contextInput.id
                      ? 'Assigned as Stinger Source'
                      : 'Assign as Stinger Source'}
                  </span>
                </button>
              )}
          </div>

          <div className="border-t border-white/[0.08] py-1">
            <button
              type="button"
              onClick={() => {
                onSelectInspect(contextInput.id);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-amber-500/20 hover:text-amber-300 text-left transition-colors"
            >
              <Settings className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Input Settings</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onResetInputEffects(contextInput.id);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-white/[0.08] hover:text-white text-left transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span>Reset Color, Key & PTZ</span>
            </button>

            <button
              type="button"
              disabled={inputs.length <= 2}
              onClick={() => {
                onRemoveInput(contextInput.id);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-red-600/25 text-red-400 hover:text-red-300 disabled:opacity-35 disabled:pointer-events-none text-left transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>Remove Input</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
