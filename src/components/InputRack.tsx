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
} from 'lucide-react';
import {
  BroadcastInput,
  InputCategory,
  OverlayChannelNumber,
  OverlayChannelState,
  StreamConnectionState,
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
  onToggleStreaming: () => void;
  isRecording: boolean;
  recordingSeconds: number;
  onToggleRecording: () => void;
  isExternalOpen: boolean;
  onToggleExternal: () => void;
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
    <div className="w-8 shrink-0 bg-zinc-900/95 border-l border-white/[0.08] flex flex-col items-center justify-between py-0.5 px-0.5 gap-0.5 select-none">
      <div className="flex flex-col items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={onToggleMute}
          title={muted ? `Unmute ${inputName}` : `Mute ${inputName}`}
          className={`p-0.5 rounded transition-colors shrink-0 ${
            muted
              ? 'bg-red-600/25 text-red-400 hover:bg-red-600/35'
              : 'text-sky-400 hover:bg-sky-500/15'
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
              ? 'bg-[#14326B]/85 text-[#74ACFF] ring-1 ring-[#4B85EA]/60'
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
              muted || afvBlocked ? 'bg-zinc-700' : 'bg-sky-500/70'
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
  onToggleStreaming,
  isRecording,
  recordingSeconds,
  onToggleRecording,
  isExternalOpen,
  onToggleExternal,
}) => {
  const [category, setCategory] = useState<InputCategory>('all');
  const [query, setQuery] = useState('');
  const [contextMenu, setContextMenu] = useState<{
    inputId: string;
    x: number;
    y: number;
  } | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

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
    <div className="flex-1 min-w-0 min-h-0 max-lg:min-h-[360px] lg:h-full flex flex-col bg-zinc-900/75 backdrop-blur-md border border-white/[0.09] rounded-lg overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_10px_28px_rgba(0,0,0,0.5)]">
      {/* Input Rack Toolbar (Fixed at Top) */}
      <div className="shrink-0 z-10 flex flex-wrap items-center justify-between gap-1.5 px-2 py-1 bg-[#0D0F14]/95 border-b border-white/[0.07]">
        <div className="flex items-center gap-1 p-0.5 bg-[#06070A]/90 border border-white/[0.07] rounded-md overflow-x-auto shadow-inner">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-2 py-0.5 text-[11px] rounded border transition-all duration-150 whitespace-nowrap shrink-0 ${
                category === cat.id
                  ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                  : 'border-transparent text-zinc-400 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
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
              className="w-32 sm:w-40 pl-7 pr-2 py-0.5 text-[11px] bg-[#06070A]/95 border border-white/10 rounded-md text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#4B85EA]/35 focus:border-[#4B85EA]"
            />
          </div>
        </div>
      </div>

      {/* Input Grid (Scrolls independently between fixed top and bottom bars, cards never overlap) */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-1.5 bg-[#07080C]/70 grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,216px)] auto-rows-[188px] gap-1.5 content-start items-start">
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

          const isDropTarget = dragOverId === inp.id && draggingId !== inp.id;
          const borderClass = isDropTarget
            ? 'ring-2 ring-sky-400 border-transparent'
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
              className={`min-w-0 w-full h-[188px] flex flex-col bg-[#0B0D12] border ${borderClass} rounded-lg overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_4px_12px_rgba(0,0,0,0.45)] transition-all duration-150`}
            >
              {/* Dark Cyan Input Header Label Bar */}
              <div className="h-[28px] shrink-0 flex items-center justify-between px-2 bg-cyan-950 border-b border-cyan-800/60 gap-1">
                <div className="flex items-center gap-1 min-w-0 flex-1">
                  <span className="text-[10px] font-mono-tabular text-cyan-300 shrink-0">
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
                      className="w-full min-w-0 px-1 py-0.5 text-[11px] bg-zinc-950/90 text-white border border-sky-400/60 rounded focus:outline-none"
                    />
                  ) : (
                    <span
                      onDoubleClick={() => {
                        setRenamingId(inp.id);
                        setRenameValue(inp.name);
                      }}
                      className="text-[11px] text-cyan-50 truncate"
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
                    className="p-0.5 rounded text-cyan-200 hover:text-white hover:bg-red-600/80 transition-colors shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Thumbnail Canvas + Right-Side Vertical Audio Level Strip (Fixed height across all input types) */}
              <div className="h-[108px] shrink-0 flex items-stretch bg-black overflow-hidden">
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
              <div className="h-[50px] shrink-0 px-1.5 py-1 bg-[#090B0F] border-t border-white/[0.07] flex items-center justify-between gap-1">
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
                        className={`w-4 h-4 text-[9px] font-mono-tabular rounded border transition-all duration-150 ${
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
                <div className="flex items-center justify-end gap-1 shrink-0">
                  {/* Column 1: Cut on top of Q.Play */}
                  <div className="flex flex-col gap-0.5 w-[52px]">
                    <button
                      type="button"
                      onClick={() => onCutToProgram(inp.id)}
                      title="Cut directly to Program"
                      className={`w-full h-5 px-1 rounded border flex items-center justify-center gap-0.5 text-[9.5px] transition-colors ${
                        isProgram
                          ? 'bg-red-600 text-white border-red-400/50'
                          : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-white/10'
                      }`}
                    >
                      <Scissors className="w-2.5 h-2.5" />
                      <span>Cut</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onQuickPlay(inp.id)}
                      title="Quick Play (Transition directly to Program)"
                      className="w-full h-5 px-1 rounded bg-sky-600/20 hover:bg-sky-600 text-sky-300 hover:text-white border border-sky-500/30 flex items-center justify-center gap-0.5 text-[9.5px] transition-colors"
                    >
                      <Zap className="w-2.5 h-2.5" />
                      <span>Q.Play</span>
                    </button>
                  </div>

                  {/* Column 2: Loop on top, Duplicate under Loop */}
                  <div className="flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => onToggleInputLoop(inp.id)}
                      title={inp.loop ? 'Loop Enabled' : 'Enable Loop'}
                      className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${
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
                      className="w-5 h-5 rounded border flex items-center justify-center transition-colors bg-cyan-600/20 hover:bg-cyan-600 text-cyan-300 hover:text-white border-cyan-500/40"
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
                      className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${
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
                      className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${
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
            <span className="text-sky-400">Add Input</span> below to add a source.
          </div>
        )}
      </div>

      {/* Bottom Bar below inputs: Fixed at bottom with Add Input + Stream/Record/External on left side */}
      <div className="shrink-0 px-2 py-1 bg-[#0D0F14]/95 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenAddModal}
            className="px-2.5 py-1 text-[11px] bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md active:translate-y-px text-white rounded-md border border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)] flex items-center gap-1 transition-all duration-150 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3 h-3" />
            <span>Add Input</span>
          </button>

          <button
            type="button"
            onClick={onToggleStreaming}
            className={`px-2.5 py-1 text-[11px] rounded-md border flex items-center gap-1 transition-all duration-150 whitespace-nowrap shrink-0 ${
              isStreaming || mainStreamState === 'connecting'
                ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                : 'bg-zinc-950/90 text-zinc-200 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:text-white hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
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
            onClick={onToggleRecording}
            className={`px-2.5 py-1 text-[11px] rounded-md border flex items-center gap-1 transition-all duration-150 whitespace-nowrap shrink-0 ${
              isRecording
                ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                : 'bg-zinc-950/90 text-zinc-200 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:text-white hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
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
            onClick={onToggleExternal}
            className={`px-2.5 py-1 text-[11px] rounded-md border flex items-center gap-1 transition-all duration-150 whitespace-nowrap shrink-0 ${
              isExternalOpen
                ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                : 'bg-zinc-950/90 text-zinc-200 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:text-white hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
            }`}
          >
            <MonitorUp className="w-3 h-3" />
            <span>External</span>
          </button>
        </div>

        <span className="text-[10.5px] font-mono-tabular text-zinc-400">
          {filteredInputs.length} / {inputs.length} Inputs
        </span>
      </div>

      {/* Right-Click Context Menu */}
      {contextMenu && contextInput && (
        <div
          ref={menuRef}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-50 w-56 py-1.5 bg-zinc-900/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl shadow-black/75 text-xs text-zinc-200 select-none"
        >
          <div className="px-3 py-1.5 border-b border-white/[0.08] flex items-center gap-1.5">
            <span className="text-[10px] font-mono-tabular text-cyan-300 shrink-0">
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
              className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-sky-600/20 hover:text-sky-300 text-left transition-colors"
            >
              <Zap className="w-3.5 h-3.5 text-sky-400 shrink-0" />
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
              className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-sky-600/25 hover:text-white text-left transition-colors"
            >
              <Copy className="w-3.5 h-3.5 text-sky-400 shrink-0" />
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
                      <Volume2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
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
                  className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-[#14326B]/40 hover:text-white text-left transition-colors"
                >
                  <Headphones className="w-3.5 h-3.5 text-[#74ACFF] shrink-0" />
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
                  className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-[#14326B]/40 hover:text-white text-left transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#74ACFF] shrink-0" />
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
