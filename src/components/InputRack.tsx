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
  Radio,
  Disc,
  Square,
  MonitorUp,
  Headphones,
  ChevronDown,
  Check,
  BookOpen,
  Music,
  Network,
  ExternalLink,
  Captions,
  Loader2,
  Upload,
  Pencil,
  Trash2,
  Link2,
  GripHorizontal,
} from 'lucide-react';
import {
  BroadcastInput,
  InputColorGroup,
  OverlayChannelNumber,
  OverlayChannelState,
  StreamConnectionState,
  StreamSlotConfig,
  StudioPreferences,
} from '../types/broadcast';
import { NdiSrtRuntimeStatus } from '../engine/ndiOutputEngine';
import { INITIAL_INPUT_COLOR_GROUPS, inputHasAudio } from '../data/initialStudio';
import { ColorWheelPicker } from './ColorWheelPicker';
import { DockResizeHandle } from './DockResizeHandle';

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
  activeStreamCount?: number;
  slotStreamStates?: Record<string, StreamConnectionState>;
  streamSeconds: number;
  streamSlots: StreamSlotConfig[];
  activeStreamSlotId: string;
  onSelectStreamSlot: (slotId: string) => void;
  onToggleStreamSlotEnabled?: (slotId: string) => void;
  onToggleSingleStreamSlot?: (slotId: string) => void;
  onStartSelectedStreamSlots?: (slotIds: string[]) => void;
  onStopAllStreams?: () => void;
  onOpenStreamSettings: (slotId?: string) => void;
  onToggleStreaming: () => void;
  isRecording: boolean;
  recordingSeconds: number;
  onToggleRecording: () => void;
  onOpenRecordSettings: () => void;
  isExternalOpen: boolean;
  onToggleExternal: () => void;
  ndiEnabled?: boolean;
  srtEnabled?: boolean;
  ndiOutput1Enabled?: boolean;
  ndiOutput2Enabled?: boolean;
  output1Source?: StudioPreferences['output1Source'];
  output2Source?: StudioPreferences['output2Source'];
  srtPort?: number;
  srtMode?: 'listener' | 'caller';
  ndiSrtStatus?: NdiSrtRuntimeStatus;
  onToggleNdi?: () => void;
  onUpdateNdiPrefs?: (patch: Partial<StudioPreferences>) => void;
  onOpenOutputsSettings?: () => void;
  onToggleInputSubtitles?: (id: string) => void;
  onSelectVideoSubtitleTrack?: (inputId: string, trackId: string | null) => void;
  onSelectVideoAudioTrack?: (inputId: string, trackIndex: number | null) => void;
  onLoadExternalSubtitleFile?: (inputId: string, file: File) => void;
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
    renderTimePercent?: number;
    cpuPercent: number;
    memPercent: number;
    gpuPercent: number;
    fps: number;
    targetFps?: number;
    frameRateLabel?: string;
    resolution: string;
  };
  onOpenProductionSetup?: () => void;
  rightDock?: React.ReactNode;
  virtualSetPanel?: React.ReactNode;
  activeVirtualSetId?: string | null;
  previewColor?: string;
  outputColor?: string;
  inputSize?: '160x90' | '208x156' | '256x144' | '320x180';
  colorGroups?: InputColorGroup[];
  onAddColorGroup?: (caption: string, color: string) => void;
  onUpdateColorGroup?: (id: string, patch: Partial<Pick<InputColorGroup, 'caption' | 'color'>>) => void;
  onDeleteColorGroup?: (id: string) => void;
  onAssignInputColorGroup?: (inputId: string, groupId: string | null) => void;
  onCopyCallInvite?: (inputId: string) => void;
  docksUnlocked?: boolean;
  onResizeStudioDock?: (deltaPx: number) => void;
  onResetStudioDock?: () => void;
  onStudioDockResizing?: (active: boolean) => void;
  virtualSetHeight?: number | null;
  onResizeVirtualSet?: (deltaPx: number) => void;
  onResetVirtualSet?: () => void;
}

const COLOR_GROUP_PRESET_SWATCHES = [
  '#DC2626',
  '#EA580C',
  '#D97706',
  '#EAB308',
  '#16A34A',
  '#059669',
  '#0891B2',
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#64748B',
];

function sanitizeHexColor(hex: string, fallback = '#2563EB'): string {
  return /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex : fallback;
}

function getReadableBannerText(hex: string): {
  text: string;
  muted: string;
  border: string;
} {
  const clean = sanitizeHexColor(hex).slice(1);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (luminance > 0.62) {
    return {
      text: '#09090B',
      muted: 'rgba(9, 9, 11, 0.72)',
      border: 'rgba(9, 9, 11, 0.22)',
    };
  }
  return {
    text: '#FFFFFF',
    muted: 'rgba(255, 255, 255, 0.82)',
    border: 'rgba(255, 255, 255, 0.22)',
  };
}

function formatTimer(sec: number): string {
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function getRenderTimeColorClass(percent: number): string {
  const pct = Math.max(0, Math.min(100, percent));
  if (pct >= 96) return 'text-red-500 drop-shadow-[0_0_7px_rgba(239,68,68,0.75)]';
  if (pct >= 91) return 'text-rose-500 drop-shadow-[0_0_6px_rgba(244,63,94,0.6)]';
  if (pct >= 85) return 'text-orange-500 drop-shadow-[0_0_5px_rgba(249,115,22,0.5)]';
  if (pct >= 79) return 'text-orange-400 drop-shadow-[0_0_4px_rgba(251,146,60,0.35)]';
  if (pct >= 72) return 'text-amber-400';
  if (pct >= 64) return 'text-yellow-400';
  if (pct >= 55) return 'text-yellow-300';
  if (pct >= 45) return 'text-lime-400';
  if (pct >= 33) return 'text-emerald-400';
  if (pct >= 20) return 'text-teal-400';
  return 'text-cyan-400';
}

function getRenderTimeLabelClass(percent: number): string {
  const pct = Math.max(0, Math.min(100, percent));
  if (pct >= 94) return 'text-red-400/95';
  if (pct >= 85) return 'text-orange-400/85';
  if (pct >= 72) return 'text-amber-400/75';
  return 'text-zinc-500';
}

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
              : 'text-studio-pri hover:bg-studio-pri/15'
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
              ? 'bg-studio-sec/85 text-studio-pri-hi ring-1 ring-studio-pri/60'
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
              muted || afvBlocked ? 'bg-zinc-700' : 'bg-studio-pri/80'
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
  activeStreamCount = 0,
  slotStreamStates,
  streamSeconds,
  streamSlots,
  activeStreamSlotId,
  onSelectStreamSlot,
  onToggleStreamSlotEnabled,
  onToggleSingleStreamSlot,
  onStartSelectedStreamSlots,
  onStopAllStreams,
  onOpenStreamSettings,
  onToggleStreaming,
  isRecording,
  onToggleRecording,
  onOpenRecordSettings,
  isExternalOpen,
  onToggleExternal,
  ndiEnabled = false,
  srtEnabled = false,
  ndiOutput1Enabled = true,
  ndiOutput2Enabled = false,
  output1Source = 'Output',
  output2Source = 'Preview',
  srtPort = 9000,
  srtMode = 'listener',
  ndiSrtStatus,
  onToggleNdi,
  onUpdateNdiPrefs,
  onOpenOutputsSettings,
  onToggleInputSubtitles,
  onSelectVideoSubtitleTrack,
  onSelectVideoAudioTrack,
  onLoadExternalSubtitleFile,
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
  onOpenProductionSetup,
  rightDock,
  virtualSetPanel,
  activeVirtualSetId = null,
  previewColor = '#10B981',
  outputColor = '#EF4444',
  inputSize = '208x156',
  colorGroups = INITIAL_INPUT_COLOR_GROUPS,
  onAddColorGroup,
  onUpdateColorGroup,
  onDeleteColorGroup,
  onAssignInputColorGroup,
  onCopyCallInvite,
  docksUnlocked = false,
  onResizeStudioDock,
  onResetStudioDock,
  onStudioDockResizing,
  virtualSetHeight = null,
  onResizeVirtualSet,
  onResetVirtualSet,
}) => {
  const sizeConfig =
    inputSize === '160x90'
      ? {
          gridClass: 'grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(152px,1fr))] auto-rows-[158px]',
          cardH: 'h-[158px]',
          cardPxH: 158,
          thumbH: 'h-[80px]',
        }
      : inputSize === '256x144'
      ? {
          gridClass: 'grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(208px,1fr))] auto-rows-[206px]',
          cardH: 'h-[206px]',
          cardPxH: 206,
          thumbH: 'h-[128px]',
        }
      : inputSize === '320x180'
      ? {
          gridClass: 'grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(256px,1fr))] auto-rows-[238px]',
          cardH: 'h-[238px]',
          cardPxH: 238,
          thumbH: 'h-[160px]',
        }
      : {
          gridClass: 'grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(168px,1fr))] auto-rows-[176px]',
          cardH: 'h-[176px]',
          cardPxH: 176,
          thumbH: 'h-[98px]',
        };
  const [activeColorGroupId, setActiveColorGroupId] = useState<string | null>(null);
  const [draggingGroupId, setDraggingGroupId] = useState<string | null>(null);
  const [dragOverGroupId, setDragOverGroupId] = useState<string | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupCaption, setEditingGroupCaption] = useState('');
  const [addGroupOpen, setAddGroupOpen] = useState(false);
  const [newGroupCaption, setNewGroupCaption] = useState('');
  const [newGroupColor, setNewGroupColor] = useState('#0891B2');
  const [editPopoverGroupId, setEditPopoverGroupId] = useState<string | null>(null);
  const [colorPopoverPos, setColorPopoverPos] = useState<{ left: number; top: number } | null>(null);
  const addGroupRef = useRef<HTMLDivElement>(null);
  const editGroupRef = useRef<HTMLDivElement>(null);
  const colorPopoverDragRef = useRef<{
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
  } | null>(null);

  const computeColorPopoverPos = (anchor: HTMLElement) => {
    const rect = anchor.getBoundingClientRect();
    const popW = 244;
    const popH = 388;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - popW - 8));
    const showAbove = rect.bottom + popH + 8 > window.innerHeight && rect.top - popH - 8 > 8;
    const top = showAbove
      ? Math.max(8, rect.top - popH - 6)
      : Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - popH - 8));
    return { left, top };
  };

  const handleColorPopoverDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    const panel = e.currentTarget.closest('[data-color-group-window]') as HTMLElement | null;
    const rect = panel?.getBoundingClientRect();
    const origLeft = colorPopoverPos?.left ?? rect?.left ?? 16;
    const origTop = colorPopoverPos?.top ?? rect?.top ?? 16;
    colorPopoverDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origLeft,
      origTop,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.stopPropagation();
  };

  const handleColorPopoverDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = colorPopoverDragRef.current;
    if (!drag) return;
    const popW = 244;
    const left = Math.max(8, Math.min(drag.origLeft + (e.clientX - drag.startX), window.innerWidth - popW - 8));
    const top = Math.max(8, Math.min(drag.origTop + (e.clientY - drag.startY), window.innerHeight - 100));
    setColorPopoverPos({ left, top });
  };

  const handleColorPopoverDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!colorPopoverDragRef.current) return;
    colorPopoverDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };
  const [query, setQuery] = useState('');
  const [streamMenuOpen, setStreamMenuOpen] = useState(false);
  const streamMenuRef = useRef<HTMLDivElement>(null);
  const [ndiMenuOpen, setNdiMenuOpen] = useState(false);
  const [copiedNdiUrl, setCopiedNdiUrl] = useState(false);
  const ndiMenuRef = useRef<HTMLDivElement>(null);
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
  const subFileInputRef = useRef<HTMLInputElement>(null);
  const pendingSubInputIdRef = useRef<string | null>(null);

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
    if (!ndiMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!ndiMenuRef.current?.contains(e.target as Node)) {
        setNdiMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNdiMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [ndiMenuOpen]);

  useEffect(() => {
    if (!addGroupOpen && !editPopoverGroupId) return;
    const onDown = (e: MouseEvent) => {
      if (addGroupOpen && !addGroupRef.current?.contains(e.target as Node)) {
        setAddGroupOpen(false);
      }
      if (editPopoverGroupId && !editGroupRef.current?.contains(e.target as Node)) {
        setEditPopoverGroupId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAddGroupOpen(false);
        setEditPopoverGroupId(null);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [addGroupOpen, editPopoverGroupId]);

  useEffect(() => {
    if (activeColorGroupId && !colorGroups.some((g) => g.id === activeColorGroupId)) {
      setActiveColorGroupId(null);
    }
  }, [activeColorGroupId, colorGroups]);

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

  const isVideoInput = (inp: BroadcastInput): boolean => {
    if (inp.type === 'video' || inp.type === 'dvd') return true;
    if (inp.type === 'list' && inp.playlistItems && inp.playlistItems.length > 0) {
      const current = inp.playlistItems[inp.slideIndex || 0];
      return current?.mediaType === 'video';
    }
    return false;
  };

  const handleOpenContextMenu = (e: React.MouseEvent, inputId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const target = inputs.find((i) => i.id === inputId);
    if (!target || !isVideoInput(target)) {
      setContextMenu(null);
      return;
    }
    const menuWidth = 256;
    const menuHeight = 270;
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

  const commitGroupCaptionEdit = () => {
    if (editingGroupId && editingGroupCaption.trim()) {
      onUpdateColorGroup?.(editingGroupId, { caption: editingGroupCaption.trim().slice(0, 20) });
    }
    setEditingGroupId(null);
    setEditingGroupCaption('');
  };

  const handleSubmitNewGroup = () => {
    const caption = newGroupCaption.trim() || `Group ${colorGroups.length + 1}`;
    onAddColorGroup?.(caption.slice(0, 20), sanitizeHexColor(newGroupColor));
    setNewGroupCaption('');
    setAddGroupOpen(false);
  };

  const colorGroupMap = useMemo(() => {
    const map = new Map<string, InputColorGroup>();
    for (const g of colorGroups) map.set(g.id, g);
    return map;
  }, [colorGroups]);

  const draggingGroup = draggingGroupId ? colorGroupMap.get(draggingGroupId) || null : null;

  const filteredInputs = useMemo(() => {
    return inputs.filter((inp) => {
      if (activeColorGroupId && inp.colorGroupId !== activeColorGroupId) return false;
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
  }, [inputs, activeColorGroupId, query]);

  const editingPopoverGroup = editPopoverGroupId
    ? colorGroupMap.get(editPopoverGroupId) || null
    : null;

  return (
    <div className="flex-1 min-w-0 min-h-0 flex flex-col gap-1">
      {/* Upper Row: Input Cards Panel + Right Audio Mixer & Studio Tools Dock (Dock stops above the bottom panel and pushes only Input Cards) */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-1 overflow-hidden">
        <div className="flex-1 min-w-0 min-h-0 max-lg:min-h-[300px] lg:h-full flex flex-col bg-zinc-900/75 backdrop-blur-md border border-white/[0.09] rounded-lg overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_10px_28px_rgba(0,0,0,0.5)]">
          {/* Input Rack Toolbar (Fixed at Top) */}
      <div className="shrink-0 z-20 flex flex-wrap items-center justify-between gap-1.5 px-2 py-1 bg-studio-card/95 border-b border-white/[0.07]">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {/* All Inputs Reset Button */}
          <div className="flex items-center p-0.5 bg-studio-bg/90 border border-white/[0.07] rounded-md shadow-inner shrink-0">
            <button
              type="button"
              onClick={() => setActiveColorGroupId(null)}
              className={`px-2 py-0.5 text-[11px] rounded border transition-all duration-150 whitespace-nowrap shrink-0 ${
                !activeColorGroupId
                  ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                  : 'border-transparent text-zinc-400 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
              }`}
            >
              All Inputs
            </button>
          </div>

          {/* Color Grouping Bar (Drag color onto any input card · Click to filter · Double-click caption to edit · + to add custom color) */}
          <div className="relative flex items-center gap-1 p-0.5 bg-studio-bg/90 border border-white/[0.07] rounded-md shadow-inner flex-wrap">
            {colorGroups.map((grp) => {
              const isActive = activeColorGroupId === grp.id;
              const isGroupDragOver = dragOverGroupId === grp.id;
              const count = inputs.filter((i) => i.colorGroupId === grp.id).length;
              const isEditingInline = editingGroupId === grp.id;
              const safeColor = sanitizeHexColor(grp.color);
              return (
                <div
                  key={grp.id}
                  draggable={!isEditingInline}
                  onDragStart={(e) => {
                    setDraggingGroupId(grp.id);
                    e.dataTransfer.setData('application/x-switchboard-color-group-id', grp.id);
                    e.dataTransfer.setData('text/plain', grp.caption);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onDragEnd={() => {
                    setDraggingGroupId(null);
                    setDragOverId(null);
                  }}
                  onDragOver={(e) => {
                    if (draggingId) {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      if (dragOverGroupId !== grp.id) setDragOverGroupId(grp.id);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverGroupId === grp.id) setDragOverGroupId(null);
                  }}
                  onDrop={(e) => {
                    const inputId = e.dataTransfer.getData('application/x-visionmix-input-id');
                    if (inputId) {
                      e.preventDefault();
                      setDragOverGroupId(null);
                      setDraggingId(null);
                      onAssignInputColorGroup?.(inputId, grp.id);
                    }
                  }}
                  style={
                    isActive || isGroupDragOver
                      ? {
                          borderColor: safeColor,
                          backgroundColor: `${safeColor}2E`,
                          boxShadow: `inset 0 0 0 1px ${safeColor}66`,
                        }
                      : undefined
                  }
                  title={`Drag "${grp.caption}" onto any input card to color-tag it · Click to filter · Double-click caption to edit`}
                  className={`group/grp flex items-center gap-1 pl-1.5 pr-1 py-0.5 rounded border text-[10.5px] transition-all select-none ${
                    isEditingInline ? 'cursor-text' : 'cursor-grab active:cursor-grabbing'
                  } ${
                    isActive || isGroupDragOver
                      ? 'text-white'
                      : 'border-white/[0.08] bg-zinc-900/75 text-zinc-200 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <span
                    style={{ backgroundColor: safeColor }}
                    onClick={() =>
                      setActiveColorGroupId((cur) => (cur === grp.id ? null : grp.id))
                    }
                    className="w-2.5 h-2.5 rounded-sm shrink-0 shadow-[0_0_6px_rgba(0,0,0,0.6)] ring-1 ring-white/25 cursor-pointer"
                  />
                  {isEditingInline ? (
                    <input
                      type="text"
                      autoFocus
                      value={editingGroupCaption}
                      maxLength={20}
                      onChange={(e) => setEditingGroupCaption(e.target.value)}
                      onBlur={commitGroupCaptionEdit}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitGroupCaptionEdit();
                        } else if (e.key === 'Escape') {
                          setEditingGroupId(null);
                          setEditingGroupCaption('');
                        }
                      }}
                      className="w-20 px-1 py-0 text-[10.5px] bg-zinc-950 text-white border border-studio-pri/65 rounded focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveColorGroupId((cur) => (cur === grp.id ? null : grp.id))
                      }
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditingGroupId(grp.id);
                        setEditingGroupCaption(grp.caption);
                      }}
                      className="max-w-[84px] truncate text-left leading-tight"
                    >
                      {grp.caption}
                    </button>
                  )}
                  {count > 0 && !isEditingInline && (
                    <span className="text-[9px] font-mono-tabular px-1 rounded bg-black/45 text-zinc-300 leading-tight">
                      {count}
                    </span>
                  )}
                  {!isEditingInline && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setColorPopoverPos(computeColorPopoverPos(e.currentTarget));
                        setEditPopoverGroupId((cur) => (cur === grp.id ? null : grp.id));
                        setAddGroupOpen(false);
                      }}
                      title={`Edit "${grp.caption}" color or caption`}
                      aria-label={`Edit ${grp.caption}`}
                      className="p-0.5 rounded text-zinc-400 hover:text-white hover:bg-white/10 opacity-65 group-hover/grp:opacity-100 transition-opacity"
                    >
                      <Pencil className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              );
            })}

            {/* + Add Custom Color Group Button */}
            <div ref={addGroupRef} className="relative">
              <button
                type="button"
                onClick={(e) => {
                  setColorPopoverPos(computeColorPopoverPos(e.currentTarget));
                  setAddGroupOpen((o) => !o);
                  setEditPopoverGroupId(null);
                  setNewGroupCaption('');
                }}
                title="Add custom group color"
                aria-label="Add custom group color"
                className="w-5 h-5 rounded border border-white/15 bg-zinc-900/90 hover:bg-studio-sec/80 hover:border-studio-pri/60 text-zinc-300 hover:text-white flex items-center justify-center transition-colors"
              >
                <Plus className="w-3 h-3" />
              </button>

              {addGroupOpen && (
                <div
                  data-color-group-window="new"
                  style={
                    colorPopoverPos
                      ? { left: colorPopoverPos.left, top: colorPopoverPos.top }
                      : undefined
                  }
                  className="fixed z-[70] w-60 max-h-[calc(100vh-16px)] overflow-y-auto p-2.5 rounded-lg bg-studio-card border border-white/15 shadow-[0_14px_34px_rgba(0,0,0,0.85)] space-y-2.5"
                >
                  <div
                    onPointerDown={handleColorPopoverDragStart}
                    onPointerMove={handleColorPopoverDragMove}
                    onPointerUp={handleColorPopoverDragEnd}
                    onPointerCancel={handleColorPopoverDragEnd}
                    title="Drag to move window"
                    className="flex items-center justify-between cursor-move select-none pb-1 border-b border-white/[0.08]"
                  >
                    <span className="flex items-center gap-1.5 text-[11px] font-medium text-white">
                      <GripHorizontal className="w-3.5 h-3.5 text-zinc-400" />
                      <span>New Color Group</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setAddGroupOpen(false)}
                      className="p-0.5 text-zinc-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                  <input
                    type="text"
                    autoFocus
                    maxLength={20}
                    value={newGroupCaption}
                    onChange={(e) => setNewGroupCaption(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSubmitNewGroup();
                      }
                    }}
                    placeholder={`Group ${colorGroups.length + 1} caption...`}
                    className="w-full px-2 py-1 text-[11px] bg-studio-bg border border-white/15 rounded text-white placeholder:text-zinc-500 focus:outline-none focus:border-studio-pri"
                  />
                  <ColorWheelPicker
                    value={sanitizeHexColor(newGroupColor)}
                    onChange={(hex) => setNewGroupColor(hex)}
                    size={146}
                  />
                  <div className="flex flex-wrap items-center justify-center gap-1 pt-0.5 border-t border-white/[0.08]">
                    {COLOR_GROUP_PRESET_SWATCHES.map((swatch) => (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => setNewGroupColor(swatch)}
                        style={{ backgroundColor: swatch }}
                        className={`w-4 h-4 rounded-sm transition-transform ${
                          newGroupColor.toLowerCase() === swatch.toLowerCase()
                            ? 'ring-2 ring-white scale-110'
                            : 'ring-1 ring-white/20 hover:scale-105'
                        }`}
                        aria-label={`Select color ${swatch}`}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleSubmitNewGroup}
                    className="w-full py-1 rounded bg-studio-sec hover:bg-studio-sec-hover border border-studio-pri/55 text-[11px] text-white flex items-center justify-center gap-1 transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Group</span>
                  </button>
                </div>
              )}
            </div>

            {/* Edit Existing Group Popover (Caption, Color, Delete) */}
            {editingPopoverGroup && (
              <div
                ref={editGroupRef}
                data-color-group-window="edit"
                style={
                  colorPopoverPos
                    ? { left: colorPopoverPos.left, top: colorPopoverPos.top }
                    : undefined
                }
                className="fixed z-[70] w-60 max-h-[calc(100vh-16px)] overflow-y-auto p-2.5 rounded-lg bg-studio-card border border-white/15 shadow-[0_14px_34px_rgba(0,0,0,0.85)] space-y-2.5"
              >
                <div
                  onPointerDown={handleColorPopoverDragStart}
                  onPointerMove={handleColorPopoverDragMove}
                  onPointerUp={handleColorPopoverDragEnd}
                  onPointerCancel={handleColorPopoverDragEnd}
                  title="Drag to move window"
                  className="flex items-center justify-between cursor-move select-none pb-1 border-b border-white/[0.08]"
                >
                  <span className="flex items-center gap-1.5 text-[11px] font-medium text-white">
                    <GripHorizontal className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Edit Color Group</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditPopoverGroupId(null)}
                    className="p-0.5 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
                <input
                  type="text"
                  maxLength={20}
                  value={editingPopoverGroup.caption}
                  onChange={(e) =>
                    onUpdateColorGroup?.(editingPopoverGroup.id, { caption: e.target.value })
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      setEditPopoverGroupId(null);
                    }
                  }}
                  placeholder="Group caption..."
                  className="w-full px-2 py-1 text-[11px] bg-studio-bg border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
                />
                <ColorWheelPicker
                  value={sanitizeHexColor(editingPopoverGroup.color)}
                  onChange={(hex) =>
                    onUpdateColorGroup?.(editingPopoverGroup.id, { color: hex })
                  }
                  size={146}
                />
                <div className="flex flex-wrap items-center justify-center gap-1 pt-0.5 border-t border-white/[0.08]">
                  {COLOR_GROUP_PRESET_SWATCHES.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() =>
                        onUpdateColorGroup?.(editingPopoverGroup.id, { color: swatch })
                      }
                      style={{ backgroundColor: swatch }}
                      className={`w-4 h-4 rounded-sm transition-transform ${
                        editingPopoverGroup.color.toLowerCase() === swatch.toLowerCase()
                          ? 'ring-2 ring-white scale-110'
                          : 'ring-1 ring-white/20 hover:scale-105'
                      }`}
                      aria-label={`Set color ${swatch}`}
                    />
                  ))}
                </div>
                <div className="flex items-center justify-between gap-1.5 pt-0.5">
                  {colorGroups.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteColorGroup?.(editingPopoverGroup.id);
                        setEditPopoverGroupId(null);
                      }}
                      className="px-2 py-1 rounded bg-rose-950/75 hover:bg-rose-700 border border-rose-500/40 text-[10.5px] text-rose-200 hover:text-white flex items-center gap-1 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={() => setEditPopoverGroupId(null)}
                    className="px-2.5 py-1 rounded bg-studio-sec hover:bg-studio-sec-hover border border-studio-pri/55 text-[10.5px] text-white"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="relative">
            <Search className="w-3 h-3 text-zinc-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter inputs..."
              className="w-32 sm:w-40 pl-7 pr-2 py-0.5 text-[11px] bg-studio-bg/95 border border-white/10 rounded-md text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-studio-pri/35 focus:border-studio-pri"
            />
          </div>
        </div>
      </div>

      {/* Input Grid (Scrolls independently between fixed top and bottom bars, cards never overlap) */}
      <div className={`flex-1 min-h-0 overflow-y-auto studio-scroll p-1.5 bg-studio-outer/75 grid ${sizeConfig.gridClass} gap-1.5 content-start items-start`}>
        {filteredInputs.map((inp) => {
          if (virtualSetPanel && activeVirtualSetId && inp.id === activeVirtualSetId) {
            const targetH = virtualSetHeight !== null ? virtualSetHeight : sizeConfig.cardPxH;
            const rowSpan =
              virtualSetHeight !== null && virtualSetHeight > sizeConfig.cardPxH + 8
                ? Math.max(1, Math.ceil((virtualSetHeight + 6) / (sizeConfig.cardPxH + 6)))
                : 1;
            return (
              <div
                key={`vs-expanded-${inp.id}`}
                style={{
                  height: `${targetH}px`,
                  gridRowEnd: rowSpan > 1 ? `span ${rowSpan}` : undefined,
                }}
                className="col-span-1 sm:col-span-2 min-w-0 w-full flex flex-col relative"
              >
                <div className="flex-1 min-h-0 w-full">
                  {virtualSetPanel}
                </div>
                {docksUnlocked && onResizeVirtualSet && (
                  <DockResizeHandle
                    orientation="horizontal"
                    label="Resize Virtual Set Panel"
                    onDragDelta={onResizeVirtualSet}
                    onReset={onResetVirtualSet}
                    className="mt-0.5"
                  />
                )}
              </div>
            );
          }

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

          const assignedGroup = inp.colorGroupId ? colorGroupMap.get(inp.colorGroupId) || null : null;
          const isColorDropHover = Boolean(draggingGroup && dragOverId === inp.id);
          const displayGroup = isColorDropHover ? draggingGroup : assignedGroup;
          const bannerHex = displayGroup ? sanitizeHexColor(displayGroup.color) : null;
          const bannerColors = bannerHex ? getReadableBannerText(bannerHex) : null;

          const isDropTarget = dragOverId === inp.id && draggingId !== inp.id;
          const borderClass = isDropTarget
            ? isColorDropHover
              ? 'border-transparent'
              : 'ring-2 ring-studio-pri border-transparent'
            : isProgram || isPreview
            ? 'border-transparent'
            : 'border-white/[0.08] hover:border-white/20';
          const tallyRingStyle = isColorDropHover && draggingGroup
            ? {
                boxShadow: `0 0 0 2px ${sanitizeHexColor(draggingGroup.color)}, 0 6px 18px ${sanitizeHexColor(draggingGroup.color)}55`,
              }
            : !isDropTarget && (isProgram || isPreview)
            ? {
                boxShadow: `0 0 0 2px ${isProgram ? outputColor : previewColor}, 0 4px 12px rgba(0,0,0,0.45)`,
              }
            : undefined;

          return (
            <div
              key={inp.id}
              style={tallyRingStyle}
              onContextMenu={(e) => handleOpenContextMenu(e, inp.id)}
              onDragOver={(e) => {
                e.preventDefault();
                const isGroupDrag =
                  Boolean(draggingGroupId) ||
                  e.dataTransfer.types.includes('application/x-switchboard-color-group-id');
                e.dataTransfer.dropEffect =
                  isGroupDrag || e.dataTransfer.types.includes('Files') ? 'copy' : 'move';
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
                const droppedGroupId =
                  e.dataTransfer.getData('application/x-switchboard-color-group-id') ||
                  draggingGroupId;
                if (droppedGroupId) {
                  setDraggingGroupId(null);
                  onAssignInputColorGroup?.(inp.id, droppedGroupId);
                  return;
                }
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
              className={`min-w-0 w-full ${sizeConfig.cardH} flex flex-col bg-studio-card border ${borderClass} rounded-lg overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_4px_12px_rgba(0,0,0,0.45)] transition-all duration-150`}
            >
              {/* Top Banner Label Bar (Dynamically adopts assigned Color Group) */}
              <div
                style={
                  bannerHex && bannerColors
                    ? {
                        backgroundColor: bannerHex,
                        borderBottomColor: bannerColors.border,
                      }
                    : undefined
                }
                className={`group/banner h-[26px] shrink-0 flex items-center justify-between px-1.5 border-b gap-1 transition-colors duration-150 ${
                  bannerHex ? '' : 'bg-studio-sec border-studio-border'
                }`}
              >
                <div className="flex items-center gap-1 min-w-0 flex-1">
                  <span
                    style={bannerColors ? { color: bannerColors.muted } : undefined}
                    className={`text-[10px] font-mono-tabular shrink-0 ${
                      bannerColors ? '' : 'text-studio-pri-hi'
                    }`}
                  >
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
                      className="w-full min-w-0 px-1 py-0.5 text-[11px] bg-zinc-950/90 text-white border border-studio-pri/65 rounded focus:outline-none"
                    />
                  ) : (
                    <span
                      onDoubleClick={() => {
                        setRenamingId(inp.id);
                        setRenameValue(inp.name);
                      }}
                      style={bannerColors ? { color: bannerColors.text } : undefined}
                      className={`text-[11px] truncate ${bannerColors ? '' : 'text-[#F8FAFC]'}`}
                      title={
                        assignedGroup
                          ? `${inp.name} · Group: ${assignedGroup.caption}${
                              isVideoInput(inp) ? ' (Right-click for subtitles & audio tracks)' : ''
                            }`
                          : isVideoInput(inp)
                          ? `${inp.name} (Right-click for subtitles & audio tracks)`
                          : inp.name
                      }
                    >
                      {inp.name}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  {assignedGroup && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAssignInputColorGroup?.(inp.id, null);
                      }}
                      title={`Group: ${assignedGroup.caption} (Click to remove color group)`}
                      aria-label={`Remove ${assignedGroup.caption} color from ${inp.name}`}
                      style={bannerColors ? { color: bannerColors.muted } : undefined}
                      className="px-1 py-0 text-[8.5px] rounded bg-black/20 hover:bg-black/45 opacity-0 group-hover/banner:opacity-100 transition-opacity leading-tight"
                    >
                      ×
                    </button>
                  )}
                  {inputs.length > 2 && (
                    <button
                      type="button"
                      onClick={() => onRemoveInput(inp.id)}
                      title="Close Input"
                      aria-label={`Close ${inp.name}`}
                      style={bannerColors ? { color: bannerColors.text } : undefined}
                      className={`p-0.5 rounded hover:text-white hover:bg-red-600/80 transition-colors shrink-0 ${
                        bannerColors ? '' : 'text-studio-pri-hi'
                      }`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Thumbnail Canvas + Right-Side Vertical Audio Level Strip */}
              <div className={`${sizeConfig.thumbH} shrink-0 flex items-stretch bg-black overflow-hidden`}>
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
                    <span
                      style={{ backgroundColor: outputColor }}
                      className="absolute top-1 right-1 px-1 py-0.5 text-[8.5px] font-mono-tabular text-white rounded shadow"
                    >
                      PGM
                    </span>
                  )}
                  {isPreview && !isProgram && (
                    <span
                      style={{ backgroundColor: previewColor }}
                      className="absolute top-1 right-1 px-1 py-0.5 text-[8.5px] font-mono-tabular text-white rounded shadow"
                    >
                      PVW
                    </span>
                  )}

                  {inp.chromaKey.enabled && (
                    <span className="absolute top-1 left-1 px-1 py-0.5 text-[8.5px] font-mono-tabular bg-zinc-950/80 backdrop-blur-sm text-emerald-400 border border-emerald-500/30 rounded flex items-center gap-0.5">
                      <Sparkles className="w-2.5 h-2.5" /> KEY
                    </span>
                  )}
                  {inp.virtualSet && (
                    <span className="absolute bottom-1 left-1 px-1 py-0.5 text-[8px] font-mono-tabular font-semibold bg-emerald-700/90 text-white border border-emerald-400/60 rounded">
                      VS · {inp.virtualSet.template}
                    </span>
                  )}
                  {inp.type === 'videocall' && (
                    <div className="absolute bottom-1 left-1 z-20 flex items-center gap-1">
                      <span
                        className={`px-1 py-0.5 text-[8px] font-mono-tabular rounded border ${
                          inp.callState === 'live'
                            ? 'bg-emerald-600/90 border-emerald-400/70 text-white'
                            : inp.callState === 'connecting'
                            ? 'bg-amber-600/90 border-amber-400/70 text-white animate-pulse'
                            : inp.callState === 'error'
                            ? 'bg-rose-700/90 border-rose-400/70 text-white'
                            : 'bg-zinc-950/90 border-sky-400/45 text-sky-300'
                        }`}
                      >
                        {inp.callState === 'live'
                          ? 'CALL LIVE'
                          : inp.callState === 'connecting'
                          ? 'JOINING'
                          : inp.callState === 'error'
                          ? 'CALL ERR'
                          : 'WAITING'}
                      </span>
                      {inp.callRoomId && onCopyCallInvite && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCopyCallInvite(inp.id);
                          }}
                          title="Copy guest invite link"
                          className="px-1 py-0.5 text-[8px] font-mono-tabular rounded border bg-zinc-950/90 hover:bg-studio-sec text-zinc-200 hover:text-white border-white/20 flex items-center gap-0.5 transition-colors"
                        >
                          <Link2 className="w-2.5 h-2.5" />
                          <span>Link</span>
                        </button>
                      )}
                    </div>
                  )}
                  {inp.type === 'omt' && (
                    <div className="absolute bottom-1 left-1 z-20 flex items-center gap-1">
                      <span
                        title={inp.omtError || inp.omtSourceAddress || 'OMT receiver'}
                        className={`px-1 py-0.5 text-[8px] font-mono-tabular rounded border ${
                          inp.omtStatus === 'error'
                            ? 'bg-red-700/90 border-red-400/70 text-white'
                            : inp.omtStatus === 'reconnecting' || inp.omtStatus === 'connecting'
                            ? 'bg-amber-600/90 border-amber-400/70 text-white animate-[pulse_0.65s_ease-in-out_infinite]'
                            : inp.omtStatus === 'connected' && (inp.omtDroppedFrames ?? 0) > 0
                            ? 'bg-amber-600/90 border-amber-400/70 text-white'
                            : inp.omtStatus === 'connected'
                            ? 'bg-emerald-600/90 border-emerald-400/70 text-white'
                            : 'bg-zinc-950/90 border-sky-400/45 text-sky-300'
                        }`}
                      >
                        {inp.omtStatus === 'connected'
                          ? `OMT ${inp.omtFps || 0}fps${
                              (inp.omtDroppedFrames ?? 0) > 0 ? ` · -${inp.omtDroppedFrames}` : ''
                            }`
                          : inp.omtStatus === 'reconnecting'
                          ? 'OMT RECONN'
                          : inp.omtStatus === 'connecting'
                          ? 'OMT WAIT'
                          : inp.omtStatus === 'error'
                          ? 'OMT ERR'
                          : 'OMT IDLE'}
                      </span>
                    </div>
                  )}
                  {typeof inp.subtitleScanProgress === 'number' &&
                    inp.subtitleScanProgress > 0 &&
                    inp.subtitleScanProgress < 100 && (
                      <span className="absolute bottom-1 left-1 z-20 px-1.5 py-0.5 text-[8px] font-mono-tabular bg-zinc-950/90 text-studio-pri-hi border border-studio-pri/45 rounded flex items-center gap-1">
                        <Loader2 className="w-2.5 h-2.5 animate-spin" />
                        <span>SCAN {inp.subtitleScanProgress}%</span>
                      </span>
                    )}
                  {((inp.subtitleTracks && inp.subtitleTracks.length > 0) ||
                    (inp.englishSubtitleTracks && inp.englishSubtitleTracks.length > 0) ||
                    inp.englishSubtitleTrack) && (() => {
                    const allSubs = inp.subtitleTracks ?? inp.englishSubtitleTracks ?? [];
                    const activeSub =
                      allSubs.find((s) => s.id === inp.activeSubtitleTrackId) || allSubs[0];
                    const shortLang =
                      activeSub?.language &&
                      activeSub.language.toLowerCase() !== 'und' &&
                      activeSub.language.toLowerCase() !== 'unknown'
                        ? activeSub.language.split(/[-_]/)[0].toUpperCase().slice(0, 3)
                        : 'CC';
                    return (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleInputSubtitles?.(inp.id);
                        }}
                        title={`${activeSub?.label || inp.englishSubtitleTrack || 'Subtitles'} — Click to ${
                          inp.subtitlesEnabled !== false ? 'hide' : 'show'
                        } subtitles (Right-click to switch tracks)`}
                        className={`absolute bottom-1 left-1 z-10 px-1 py-0.5 text-[8px] font-mono-tabular rounded border flex items-center gap-0.5 transition-colors ${
                          inp.subtitlesEnabled !== false
                            ? 'bg-studio-sec/90 text-white border-studio-pri/60 shadow-sm'
                            : 'bg-zinc-950/80 text-zinc-400 border-white/15 hover:text-white'
                        }`}
                      >
                        <Captions className="w-2.5 h-2.5" />
                        <span>{shortLang}</span>
                      </button>
                    );
                  })()}
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-end justify-end p-1 opacity-0 group-hover:opacity-100 pointer-events-none">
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
              <div className="h-[50px] shrink-0 px-1 py-1 bg-studio-bg border-t border-white/[0.07] flex items-center justify-between gap-1">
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
                          ? 'bg-studio-sec-hover text-white border-studio-pri-hi/70'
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
                          ? 'bg-studio-pri text-white border-studio-pri-hi'
                          : 'bg-studio-sec/80 hover:bg-[#7C3AED] text-studio-pri-hi hover:text-white border-studio-pri/35'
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
                      className="w-[18px] h-[18px] rounded border flex items-center justify-center transition-colors bg-studio-sec/85 hover:bg-[#7C3AED] text-studio-pri-hi hover:text-white border-studio-pri/40"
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
            <span className="text-studio-pri">Add Input</span> below to add a source.
          </div>
        )}
          </div>
        </div>

        {/* Resize Handle between Input Cards & Studio Tools Dock when unlocked */}
        {docksUnlocked && isDockOpen && onResizeStudioDock && (
          <DockResizeHandle
            orientation="vertical"
            label="Resize Input Rack & Audio/Tools Dock"
            onDragStart={() => onStudioDockResizing?.(true)}
            onDragDelta={onResizeStudioDock}
            onDragEnd={() => onStudioDockResizing?.(false)}
            onReset={onResetStudioDock}
          />
        )}

        {/* Audio Mixer & Studio Tools Dock sits beside the Input Cards and above the Add Input bottom panel */}
        {rightDock}
      </div>

      {/* Full-Width Bottom Panel (Add Input, Stream, Record, External, Bible, Songs, Performance) — never pushed by StudioDock */}
      <div className="shrink-0 relative z-20 px-2 py-1 bg-studio-card/95 backdrop-blur-md border border-white/[0.09] rounded-lg flex flex-wrap items-center justify-between gap-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_6px_18px_rgba(0,0,0,0.45)]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenAddModal}
            className="px-2.5 py-1 text-[11px] bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md active:translate-y-px text-white rounded-md border border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)] flex items-center gap-1 transition-all duration-150 whitespace-nowrap shrink-0"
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
                        ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                        : 'bg-zinc-950/90 text-zinc-200 border-white/10 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:text-white hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                    }`}
                  >
                    <Radio className="w-3 h-3" />
                    <span className="font-mono-tabular">
                      {mainStreamState === 'connecting'
                        ? 'Connecting...'
                        : isStreaming
                        ? `LIVE${activeStreamCount > 1 ? ` (${activeStreamCount})` : ''} ${formatTimer(streamSeconds)}`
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
                        ? 'bg-studio-sec-hover/85 text-white border-studio-pri/55'
                        : 'bg-zinc-950/90 text-zinc-300 border-white/10 hover:bg-studio-sec/70 hover:text-white hover:border-studio-pri/45'
                    }`}
                  >
                    <ChevronDown className="w-3 h-3" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenStreamSettings(activeSlot?.id)}
                    title="Configure Stream Settings"
                    aria-label="Configure Stream Settings"
                    className="px-1.5 py-1 text-[11px] rounded-r-md border-y border-r bg-zinc-950/90 text-zinc-300 border-white/10 hover:bg-studio-sec/70 hover:text-white hover:border-studio-pri/45 flex items-center justify-center transition-all duration-150"
                  >
                    <Settings className="w-3 h-3" />
                  </button>

                  {streamMenuOpen && (() => {
                    const selectedSlots = streamSlots.filter((s) => s.enabled);
                    const liveOrConnectingCount = streamSlots.filter((s) => {
                      const st = slotStreamStates?.[s.id];
                      return st === 'live' || st === 'connecting';
                    }).length;
                    const startableIds = selectedSlots
                      .filter((s) => {
                        const st = slotStreamStates?.[s.id];
                        return st !== 'live' && st !== 'connecting';
                      })
                      .map((s) => s.id);
                    const fallbackStartIds =
                      selectedSlots.length > 0
                        ? startableIds
                        : activeSlot &&
                          slotStreamStates?.[activeSlot.id] !== 'live' &&
                          slotStreamStates?.[activeSlot.id] !== 'connecting'
                        ? [activeSlot.id]
                        : [];

                    return (
                      <div className="absolute bottom-full left-0 mb-1.5 w-80 z-50 bg-studio-card border border-studio-pri/55 rounded-lg shadow-[0_18px_48px_rgba(0,0,0,0.92)] overflow-hidden">
                        <div className="px-2.5 py-1.5 border-b border-white/[0.08] flex items-center justify-between text-[10px] tracking-wider uppercase text-zinc-400">
                          <span>Stream Channels</span>
                          <span className="text-zinc-300 font-mono-tabular">
                            {selectedSlots.length > 0
                              ? `${selectedSlots.length} selected`
                              : '1 – 4'}
                            {liveOrConnectingCount > 0 ? ` · ${liveOrConnectingCount} live` : ''}
                          </span>
                        </div>

                        <div className="py-1">
                          {streamSlots.map((slot) => {
                            const selected = slot.id === activeSlot?.id;
                            const isChecked = Boolean(slot.enabled);
                            const st = slotStreamStates?.[slot.id] || 'idle';
                            const isSlotLive = st === 'live';
                            const isSlotConnecting = st === 'connecting';
                            const isSlotError = st === 'error';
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
                                className={`flex items-center justify-between gap-1.5 px-2 py-1.5 transition-colors ${
                                  isSlotLive
                                    ? 'bg-emerald-950/35 text-white'
                                    : selected || isChecked
                                    ? 'bg-studio-sec/55 text-white'
                                    : 'text-zinc-200 hover:bg-studio-sec/35 hover:text-white'
                                }`}
                              >
                                {/* Multi-select checkbox */}
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={isChecked}
                                  aria-label={`Select ${displayName} for multi-stream`}
                                  onClick={() => {
                                    onSelectStreamSlot(slot.id);
                                    onToggleStreamSlotEnabled?.(slot.id);
                                  }}
                                  title={
                                    isChecked
                                      ? `Deselect ${displayName}`
                                      : `Select ${displayName} for multi-stream`
                                  }
                                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                    isChecked
                                      ? 'bg-studio-pri border-studio-pri-hi text-white'
                                      : 'bg-zinc-950/90 border-white/25 hover:border-studio-pri/70 text-transparent'
                                  }`}
                                >
                                  <Check className="w-3 h-3 stroke-[3]" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    onSelectStreamSlot(slot.id);
                                    onToggleStreamSlotEnabled?.(slot.id);
                                  }}
                                  className="flex-1 min-w-0 text-left flex items-center gap-2 text-xs"
                                >
                                  <span className="w-4 h-4 rounded bg-zinc-900/90 border border-white/10 text-[10px] font-mono-tabular text-studio-pri-hi flex items-center justify-center shrink-0">
                                    {slot.slotNumber}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate font-semibold flex items-center gap-1.5">
                                      <span className="truncate">{displayName}</span>
                                      {isSlotLive && (
                                        <span className="px-1 py-0 text-[8.5px] rounded bg-red-600/90 text-white font-mono-tabular shrink-0">
                                          LIVE
                                        </span>
                                      )}
                                      {isSlotConnecting && (
                                        <span className="px-1 py-0 text-[8.5px] rounded bg-amber-600/90 text-white font-mono-tabular shrink-0">
                                          ...
                                        </span>
                                      )}
                                      {isSlotError && (
                                        <span className="px-1 py-0 text-[8.5px] rounded bg-rose-700/90 text-white font-mono-tabular shrink-0">
                                          ERR
                                        </span>
                                      )}
                                      {isCustomized && (
                                        <span className="text-[9.5px] text-zinc-400 font-normal shrink-0">
                                          (S{slot.slotNumber})
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-zinc-400 truncate">
                                      {subtitle}
                                    </div>
                                  </div>
                                </button>

                                {/* Per-channel Start / Stop button */}
                                <button
                                  type="button"
                                  onClick={() => onToggleSingleStreamSlot?.(slot.id)}
                                  title={
                                    isSlotLive || isSlotConnecting
                                      ? `Stop ${displayName}`
                                      : `Start ${displayName}`
                                  }
                                  className={`px-2 py-0.5 rounded text-[10px] font-semibold border transition-colors shrink-0 ${
                                    isSlotLive || isSlotConnecting
                                      ? 'bg-rose-600/90 hover:bg-rose-500 border-rose-400/60 text-white'
                                      : 'bg-zinc-900 hover:bg-studio-pri border-white/15 hover:border-studio-pri-hi text-zinc-100'
                                  }`}
                                >
                                  {isSlotLive || isSlotConnecting ? 'Stop' : 'Start'}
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

                        {/* Multi-stream footer actions */}
                        <div className="px-2 py-1.5 border-t border-white/[0.08] bg-studio-elev flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={fallbackStartIds.length === 0}
                            onClick={() => {
                              if (fallbackStartIds.length > 0) {
                                onStartSelectedStreamSlots?.(fallbackStartIds);
                              }
                            }}
                            className="flex-1 py-1 px-2 rounded text-[10.5px] font-semibold bg-studio-pri hover:bg-studio-pri-hi disabled:opacity-40 disabled:pointer-events-none text-white border border-studio-pri-hi/50 flex items-center justify-center gap-1 transition-colors"
                          >
                            <Radio className="w-3 h-3" />
                            <span>
                              {selectedSlots.length > 0
                                ? fallbackStartIds.length > 0
                                  ? `Start Selected (${fallbackStartIds.length})`
                                  : 'All Selected Live'
                                : 'Start Active'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={liveOrConnectingCount === 0}
                            onClick={() => onStopAllStreams?.()}
                            className="py-1 px-2.5 rounded text-[10.5px] font-semibold bg-zinc-900 hover:bg-rose-600/90 disabled:opacity-40 disabled:pointer-events-none text-zinc-200 hover:text-white border border-white/15 hover:border-rose-400/60 transition-colors"
                          >
                            Stop All
                          </button>
                        </div>
                      </div>
                    );
                  })()}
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
                  ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                  : 'bg-zinc-950/90 text-zinc-200 border-white/10 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:text-white hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
              }`}
            >
              {isRecording ? (
                <Square className="w-2.5 h-2.5 fill-current" />
              ) : (
                <Disc className="w-3 h-3" />
              )}
              <span>Record</span>
            </button>

            <button
              type="button"
              onClick={onOpenRecordSettings}
              title="Configure Recording Format, Type, Resolution & Storage"
              aria-label="Configure Recording Settings"
              className="px-1.5 py-1 text-[11px] rounded-r-md border-y border-r bg-zinc-950/90 text-zinc-300 border-white/10 hover:bg-studio-sec/70 hover:text-white hover:border-studio-pri/45 flex items-center justify-center transition-all duration-150"
            >
              <Settings className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleExternal}
            className={`px-2.5 py-1 text-[11px] rounded-md border flex items-center gap-1 transition-all duration-150 whitespace-nowrap shrink-0 ${
              isExternalOpen
                ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                : 'bg-zinc-950/90 text-zinc-200 border-white/10 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:text-white hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
            }`}
          >
            <MonitorUp className="w-3 h-3" />
            <span>External</span>
          </button>

          {/* NDI / SRT Split Toggle Control + Dropdown Arrow */}
          <div ref={ndiMenuRef} className="relative flex items-stretch shrink-0">
            {(() => {
              const isNdiLive = ndiEnabled && ndiSrtStatus?.ndiState === 'live';
              const isNdiConnecting = ndiEnabled && ndiSrtStatus?.ndiState === 'connecting';
              const isNdiError = ndiEnabled && ndiSrtStatus?.ndiState === 'error';
              const isAnyOutputOn = ndiEnabled || srtEnabled;
              const rxCount = ndiSrtStatus?.receiverCount ?? 0;
              const ndiReceiverUrl =
                typeof window !== 'undefined' ? `${window.location.origin}/ndi` : '/ndi';

              return (
                <>
                  <button
                    type="button"
                    onClick={() => onToggleNdi?.()}
                    aria-pressed={ndiEnabled}
                    title={
                      ndiEnabled
                        ? `NDI Output Active (${ndiSrtStatus?.ndiMessage || 'Live'}) — Click to stop`
                        : 'Enable NDI Output Feed (synced with Settings → Outputs / NDI / SRT)'
                    }
                    className={`px-2.5 py-1 text-[11px] rounded-l-md border flex items-center gap-1.5 transition-all duration-150 whitespace-nowrap ${
                      isAnyOutputOn
                        ? 'bg-studio-sec/80 hover:bg-studio-sec-hover/90 backdrop-blur-md text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                        : 'bg-zinc-950/90 text-zinc-200 border-white/10 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:text-white hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                    }`}
                  >
                    <Network
                      className={`w-3 h-3 ${
                        isNdiError
                          ? 'text-rose-400'
                          : isNdiConnecting
                          ? 'text-amber-300 animate-pulse'
                          : isNdiLive
                          ? 'text-emerald-400'
                          : isAnyOutputOn
                          ? 'text-studio-pri-hi'
                          : 'text-zinc-300'
                      }`}
                    />
                    <span>
                      {ndiEnabled ? 'NDI' : srtEnabled ? 'SRT' : 'NDI'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNdiMenuOpen((o) => !o)}
                    aria-expanded={ndiMenuOpen}
                    title="Outputs / NDI / SRT Quick Controls & Settings"
                    aria-label="Outputs NDI SRT Options"
                    className={`px-1.5 py-1 text-[11px] rounded-r-md border-y border-r flex items-center justify-center transition-all duration-150 ${
                      ndiMenuOpen || isAnyOutputOn
                        ? 'bg-studio-sec/75 text-white border-studio-pri/50 hover:bg-studio-sec-hover/85'
                        : 'bg-zinc-950/90 text-zinc-300 border-white/10 hover:bg-studio-sec/70 hover:text-white hover:border-studio-pri/45'
                    }`}
                  >
                    <ChevronDown
                      className={`w-3 h-3 transition-transform duration-150 ${
                        ndiMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {ndiMenuOpen && (
                    <div className="absolute bottom-full left-0 mb-1.5 w-72 bg-studio-card border border-studio-pri/55 rounded-lg shadow-[0_18px_48px_rgba(0,0,0,0.92)] z-50 p-2.5 text-xs space-y-2.5">
                      <div className="flex items-center justify-between border-b border-white/10 pb-2">
                        <div className="flex items-center gap-1.5">
                          <Network className="w-3.5 h-3.5 text-studio-pri-hi" />
                          <span className="font-semibold text-white">Outputs / NDI / SRT</span>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 text-[9.5px] font-mono-tabular rounded border ${
                            isNdiLive || ndiSrtStatus?.srtState === 'live'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                              : isNdiConnecting || ndiSrtStatus?.srtState === 'connecting'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                              : isNdiError || ndiSrtStatus?.srtState === 'error'
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                              : 'bg-zinc-900 text-zinc-400 border-white/10'
                          }`}
                        >
                          {isNdiLive
                            ? `LIVE · ${rxCount} RX`
                            : ndiSrtStatus?.srtState === 'live'
                            ? 'SRT LIVE'
                            : isNdiConnecting
                            ? 'CONNECTING'
                            : 'STANDBY'}
                        </span>
                      </div>

                      {/* Quick Master Toggles */}
                      <div className="space-y-1.5">
                        <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-zinc-900/90 border border-white/[0.07] cursor-pointer hover:border-white/15">
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-white">NDI Output Feed</div>
                            <div className="text-[9.5px] text-zinc-400 font-mono-tabular truncate">
                              {ndiEnabled
                                ? `${ndiSrtStatus?.ndiBitrateKbps ?? 0} kbps · ${rxCount} receiver${rxCount === 1 ? '' : 's'}`
                                : 'Off — click to broadcast'}
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={ndiEnabled}
                            onChange={(e) => onUpdateNdiPrefs?.({ ndiEnabled: e.target.checked })}
                            className="accent-studio-pri w-3.5 h-3.5 shrink-0"
                          />
                        </label>

                        {/* Output 1 & Output 2 quick source selectors */}
                        <div className="grid grid-cols-1 gap-1.5 px-2 py-1.5 rounded bg-zinc-900/60 border border-white/[0.06]">
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-1.5 text-[10.5px] text-zinc-200 cursor-pointer shrink-0">
                              <input
                                type="checkbox"
                                checked={ndiOutput1Enabled}
                                onChange={(e) =>
                                  onUpdateNdiPrefs?.({ ndiOutput1Enabled: e.target.checked })
                                }
                                className="accent-studio-pri w-3 h-3"
                              />
                              <span>Output 1</span>
                            </label>
                            <select
                              value={output1Source}
                              onChange={(e) =>
                                onUpdateNdiPrefs?.({
                                  output1Source: e.target.value as StudioPreferences['output1Source'],
                                })
                              }
                              className="px-1.5 py-0.5 text-[10.5px] bg-zinc-950 border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
                            >
                              <option value="Output">Program Output</option>
                              <option value="Preview">Preview</option>
                              <option value="MultiView">MultiView</option>
                            </select>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-1.5 text-[10.5px] text-zinc-200 cursor-pointer shrink-0">
                              <input
                                type="checkbox"
                                checked={ndiOutput2Enabled}
                                onChange={(e) =>
                                  onUpdateNdiPrefs?.({ ndiOutput2Enabled: e.target.checked })
                                }
                                className="accent-studio-pri w-3 h-3"
                              />
                              <span>Output 2</span>
                            </label>
                            <select
                              value={output2Source}
                              onChange={(e) =>
                                onUpdateNdiPrefs?.({
                                  output2Source: e.target.value as StudioPreferences['output2Source'],
                                })
                              }
                              className="px-1.5 py-0.5 text-[10.5px] bg-zinc-950 border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
                            >
                              <option value="Preview">Preview</option>
                              <option value="Output">Program Output</option>
                              <option value="MultiView">MultiView</option>
                            </select>
                          </div>
                        </div>

                        <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-zinc-900/90 border border-white/[0.07] cursor-pointer hover:border-white/15">
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-white">
                              SRT {srtMode === 'caller' ? 'Caller' : 'Listener'}
                            </div>
                            <div className="text-[9.5px] text-zinc-400 font-mono-tabular truncate">
                              {srtEnabled
                                ? ndiSrtStatus?.srtUrl || `Port ${srtPort}`
                                : `Port ${srtPort} · Standby`}
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={srtEnabled}
                            onChange={(e) => onUpdateNdiPrefs?.({ srtEnabled: e.target.checked })}
                            className="accent-studio-pri w-3.5 h-3.5 shrink-0"
                          />
                        </label>
                      </div>

                      {/* Receiver Link & Full Settings */}
                      <div className="pt-1.5 border-t border-white/10 space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <a
                            href="/ndi"
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setNdiMenuOpen(false)}
                            className="flex-1 px-2 py-1.5 rounded bg-studio-sec/80 hover:bg-studio-sec-hover text-white border border-studio-pri/50 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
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
                            title="Copy NDI Receiver URL"
                            className="px-2 py-1.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white border border-white/10 text-[11px] flex items-center gap-1 transition-colors"
                          >
                            {copiedNdiUrl ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setNdiMenuOpen(false);
                            onOpenOutputsSettings?.();
                          }}
                          className="w-full px-2 py-1.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white border border-white/10 text-[11px] flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Settings className="w-3 h-3 text-studio-pri-hi" />
                          <span>Outputs / NDI / SRT Settings...</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>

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
                  ? 'bg-zinc-900 text-white border-white/25 hover:bg-studio-sec/70 hover:border-studio-pri/45'
                  : 'bg-zinc-950/90 text-zinc-200 border-white/10 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:text-white hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
              }`}
            >
              <BookOpen className="w-3 h-3 text-studio-pri-hi" />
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
                  ? 'bg-studio-sec/95 hover:bg-studio-sec-hover text-studio-pri-hi border-studio-pri/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_0_10px_var(--t-glow-2)]'
                  : 'bg-zinc-950/90 text-zinc-400 border-white/10 hover:bg-studio-sec/70 hover:text-white hover:border-studio-pri/45'
              }`}
            >
              <Radio
                className={`w-3 h-3 ${
                  isBibleActive ? 'text-studio-pri-hi' : 'text-zinc-400'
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
                  ? 'bg-zinc-900 text-white border-white/25 hover:bg-studio-sec/70 hover:border-studio-pri/45'
                  : 'bg-zinc-950/90 text-zinc-200 border-white/10 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:text-white hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
              }`}
            >
              <Music className="w-3 h-3 text-studio-pri-hi" />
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
                  ? 'bg-studio-sec/95 hover:bg-studio-sec-hover text-studio-pri-hi border-studio-pri/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_0_10px_var(--t-glow-2)]'
                  : 'bg-zinc-950/90 text-zinc-400 border-white/10 hover:bg-studio-sec/70 hover:text-white hover:border-studio-pri/45'
              }`}
            >
              <Radio
                className={`w-3 h-3 ${
                  isSongsActive ? 'text-studio-pri-hi' : 'text-zinc-400'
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
            <span
              title="Render Time (% of frame budget)"
              className="inline-flex items-center gap-1"
            >
              <span
                className={`transition-colors duration-700 ease-out ${getRenderTimeLabelClass(
                  systemPerformance.renderTimePercent ?? 0
                )}`}
              >
                RT
              </span>
              <span
                className={`transition-all duration-700 ease-out ${getRenderTimeColorClass(
                  systemPerformance.renderTimePercent ?? 0
                )}`}
              >
                {systemPerformance.renderTimePercent ?? 0}%
              </span>
            </span>
            <span className="text-zinc-700">|</span>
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
                    : 'text-studio-pri'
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
                    : 'text-studio-pri-hi'
                }
              >
                {systemPerformance.gpuPercent}%
              </span>
            </span>
            <span className="text-zinc-700">|</span>
            {onOpenProductionSetup ? (
              <button
                type="button"
                onClick={onOpenProductionSetup}
                title={`Production canvas & frame rate (Actual render: ${systemPerformance.fps} FPS) — click to change`}
                className="inline-flex items-center gap-1.5 rounded hover:bg-white/10 px-1 -mx-1 transition-colors cursor-pointer"
              >
                <span className="text-zinc-200">
                  {systemPerformance.resolution.replace('x', '×')}
                </span>
                <span className="text-zinc-700">·</span>
                <span className="text-emerald-400">
                  {systemPerformance.frameRateLabel ??
                    `${systemPerformance.targetFps ?? systemPerformance.fps} FPS`}
                </span>
              </button>
            ) : (
              <span
                title={`Actual render: ${systemPerformance.fps} FPS`}
                className="inline-flex items-center gap-1.5"
              >
                <span className="text-zinc-200">
                  {systemPerformance.resolution.replace('x', '×')}
                </span>
                <span className="text-zinc-700">·</span>
                <span className="text-emerald-400">
                  {systemPerformance.frameRateLabel ??
                    `${systemPerformance.targetFps ?? systemPerformance.fps} FPS`}
                </span>
              </span>
            )}
          </div>

          <span className="text-zinc-400 whitespace-nowrap">
            {filteredInputs.length} / {inputs.length} Inputs
          </span>
        </div>
      </div>

      {/* Right-Click Context Menu — Video Subtitles (All Languages/Formats) & Audio Tracks */}
      {contextMenu && contextInput && isVideoInput(contextInput) && (() => {
        const subTracks =
          contextInput.subtitleTracks && contextInput.subtitleTracks.length > 0
            ? contextInput.subtitleTracks
            : contextInput.englishSubtitleTracks && contextInput.englishSubtitleTracks.length > 0
            ? contextInput.englishSubtitleTracks
            : contextInput.englishSubtitleTrack
            ? [{ id: 'native-0', label: contextInput.englishSubtitleTrack }]
            : [];
        const isSubOff =
          contextInput.subtitlesEnabled === false ||
          subTracks.length === 0 ||
          contextInput.activeSubtitleTrackId === null;
        const activeSubId =
          isSubOff
            ? null
            : contextInput.activeSubtitleTrackId || subTracks[0]?.id || null;

        const audioTracks =
          contextInput.audioTracks && contextInput.audioTracks.length > 0
            ? contextInput.audioTracks
            : contextInput.hasAudio !== false
            ? [{ id: 'aud-0', trackIndex: 0, label: 'Track 1 · Default Audio', isDefault: true }]
            : [];
        const isAudioMuted =
          contextInput.audio.muted || contextInput.activeAudioTrackIndex === null;
        const activeAudIdx = isAudioMuted
          ? null
          : contextInput.activeAudioTrackIndex ?? audioTracks[0]?.trackIndex ?? 0;

        return (
          <div
            ref={menuRef}
            style={{ left: contextMenu.x, top: contextMenu.y }}
            className="fixed z-50 w-72 max-h-[75vh] overflow-y-auto studio-scroll py-1.5 bg-studio-card border border-studio-pri/55 rounded-xl shadow-[0_20px_54px_rgba(0,0,0,0.92)] text-xs text-zinc-200 select-none"
          >
            <div className="px-3 py-1.5 border-b border-white/[0.08] flex items-center gap-1.5">
              <span className="text-[10px] font-mono-tabular text-studio-pri-hi shrink-0">
                #{String(contextInput.number).padStart(2, '0')}
              </span>
              <span className="truncate text-white font-medium">{contextInput.name}</span>
            </div>

            {/* Subtitles Section (All Languages, Text, CC, Bitmap) */}
            <div className="py-1.5">
              <div className="px-3 pb-1 flex items-center justify-between gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                <span className="flex items-center gap-1.5">
                  <Captions className="w-3 h-3 text-studio-pri-hi shrink-0" />
                  <span>Subtitles</span>
                </span>
                {contextInput.subtitleTrackLoading && (
                  <span className="flex items-center gap-1 text-[9.5px] font-normal normal-case text-studio-pri-hi">
                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    <span>Rendering...</span>
                  </span>
                )}
              </div>

              {subTracks.length === 0 ? (
                <div className="px-3 py-1.5 text-[11px] text-zinc-500">
                  {contextInput.subtitleTrackLoading
                    ? 'Scanning video for subtitles...'
                    : 'No subtitles embedded in video'}
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={Boolean(contextInput.subtitleTrackLoading)}
                    onClick={() => {
                      onSelectVideoSubtitleTrack?.(contextInput.id, null);
                      setContextMenu(null);
                    }}
                    className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left transition-colors disabled:opacity-50 ${
                      isSubOff
                        ? 'bg-studio-sec/45 text-white'
                        : 'hover:bg-white/[0.08] hover:text-white text-zinc-300'
                    }`}
                  >
                    <span className="truncate">Off</span>
                    {isSubOff && <Check className="w-3.5 h-3.5 text-studio-pri-hi shrink-0" />}
                  </button>

                  {subTracks.map((tr) => {
                    const selected = !isSubOff && activeSubId === tr.id;
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        disabled={Boolean(contextInput.subtitleTrackLoading)}
                        onClick={() => {
                          onSelectVideoSubtitleTrack?.(contextInput.id, tr.id);
                          setContextMenu(null);
                        }}
                        className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left transition-colors disabled:opacity-50 ${
                          selected
                            ? 'bg-studio-sec/55 text-white'
                            : 'hover:bg-white/[0.08] hover:text-white text-zinc-200'
                        }`}
                      >
                        <span className="truncate">{tr.label}</span>
                        {selected && <Check className="w-3.5 h-3.5 text-studio-pri-hi shrink-0" />}
                      </button>
                    );
                  })}
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  pendingSubInputIdRef.current = contextInput.id;
                  setContextMenu(null);
                  subFileInputRef.current?.click();
                }}
                className="w-full mt-0.5 px-3 py-1.5 flex items-center gap-1.5 text-left text-studio-pri-hi hover:bg-white/[0.08] hover:text-white transition-colors"
              >
                <Upload className="w-3 h-3 shrink-0" />
                <span className="truncate">Load Subtitle File (.srt / .vtt / .ass)</span>
              </button>
            </div>

            {/* Audio Track Selection Section (All Embedded Tracks & Codecs) */}
            <div className="border-t border-white/[0.08] py-1.5">
              <div className="px-3 pb-1 flex items-center justify-between gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                <span className="flex items-center gap-1.5">
                  <Volume2 className="w-3 h-3 text-studio-pri-hi shrink-0" />
                  <span>Audio Track</span>
                </span>
                {contextInput.audioTrackLoading && (
                  <span className="flex items-center gap-1 text-[9.5px] font-normal normal-case text-studio-pri-hi">
                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    <span>Rendering...</span>
                  </span>
                )}
              </div>

              {audioTracks.length === 0 ? (
                <div className="px-3 py-1.5 text-[11px] text-zinc-500">
                  No audio track in video
                </div>
              ) : (
                <>
                  {audioTracks.map((aud) => {
                    const selected = !isAudioMuted && activeAudIdx === aud.trackIndex;
                    return (
                      <button
                        key={aud.id}
                        type="button"
                        disabled={Boolean(contextInput.audioTrackLoading)}
                        onClick={() => {
                          onSelectVideoAudioTrack?.(contextInput.id, aud.trackIndex);
                          setContextMenu(null);
                        }}
                        className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left transition-colors disabled:opacity-50 ${
                          selected
                            ? 'bg-studio-sec/55 text-white'
                            : 'hover:bg-white/[0.08] hover:text-white text-zinc-200'
                        }`}
                      >
                        <span className="truncate">{aud.label}</span>
                        {selected && <Check className="w-3.5 h-3.5 text-studio-pri-hi shrink-0" />}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      onSelectVideoAudioTrack?.(contextInput.id, null);
                      setContextMenu(null);
                    }}
                    className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left transition-colors ${
                      isAudioMuted
                        ? 'bg-red-600/20 text-red-200'
                        : 'hover:bg-white/[0.08] hover:text-white text-zinc-300'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <VolumeX className="w-3 h-3 text-red-400 shrink-0" />
                      <span>Audio Off (Mute)</span>
                    </span>
                    {isAudioMuted && <Check className="w-3.5 h-3.5 text-red-400 shrink-0" />}
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })()}

      <input
        ref={subFileInputRef}
        type="file"
        accept=".srt,.vtt,.ass,.ssa,.txt"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const targetId = pendingSubInputIdRef.current;
          e.target.value = '';
          if (file && targetId) {
            onLoadExternalSubtitleFile?.(targetId, file);
          }
          pendingSubInputIdRef.current = null;
        }}
      />
    </div>
  );
};
