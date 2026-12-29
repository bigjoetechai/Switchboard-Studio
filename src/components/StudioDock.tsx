import React, { useState } from 'react';
import {
  Volume2,
  VolumeX,
  Sliders,
  Sparkles,
  Layers,
  LayoutGrid,
  RotateCcw,
  FlipHorizontal,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Pipette,
  X,
  Undo2,
  Trash2,
  RefreshCw,
  Pencil,
  Highlighter,
  Globe,
  Network,
  Clock,
  Captions,
  PhoneCall,
  Copy,
  ExternalLink,
  UserX,
  Mic,
  MicOff,
  Video,
  VideoOff,
} from 'lucide-react';
import {
  AudioBusId,
  AudioBusRouting,
  AudioBusState,
  AudioMasterSettings,
  BroadcastInput,
  DuckRole,
  MultiViewLayer,
  OverlayChannelNumber,
  OverlayChannelState,
  OverlayPlacement,
  TelestratorStroke,
  VirtualSetCameraPreset,
  VirtualSetConfig,
  VirtualSetPresetId,
} from '../types/broadcast';
import { DEFAULT_AUDIO_BUSES, inputHasAudio } from '../data/initialStudio';
import { ndiInputReceiver } from '../engine/ndiInputReceiver';
import { buildCallInviteUrl } from '../engine/videoCallEngine';
import {
  VIRTUAL_SET_CAMERA_PRESETS,
  VIRTUAL_SET_PRESETS,
} from '../engine/virtualSetEngine';

export type DockTab = 'mixer' | 'color' | 'overlays' | 'layers';

const AUDIO_BUS_IDS: AudioBusId[] = ['A', 'B', 'C', 'D'];

interface StudioDockProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  activeTab: DockTab;
  setActiveTab: (tab: DockTab) => void;
  onOpenWithTab: (tab: DockTab) => void;
  inputs: BroadcastInput[];
  selectedInput: BroadcastInput | undefined;
  programId: string;
  overlays: OverlayChannelState[];
  masterVolume: number;
  masterMuted: boolean;
  onMasterVolumeChange: (v: number) => void;
  onToggleMasterMute: () => void;
  channelLevels: Record<string, number>;
  masterLevels: { left: number; right: number };
  onUpdateInput: (id: string, updater: (inp: BroadcastInput) => BroadcastInput) => void;
  onUpdateOverlay: (ch: OverlayChannelNumber, patch: Partial<OverlayChannelState>) => void;
  onToggleOverlay: (ch: OverlayChannelNumber) => void;
  audioMasterSettings: AudioMasterSettings;
  onUpdateAudioMasterSettings: (patch: Partial<AudioMasterSettings>) => void;
  onOpenAudioBuses?: () => void;
  duckingActive?: boolean;
  limiterReductionDb?: number;
  onClearAllPfl?: () => void;
  eyedropperActive?: boolean;
  onToggleEyedropper?: () => void;
  onCopyCallInvite?: (inputId: string) => void;
  onReconnectCallGuest?: (inputId: string) => void;
  onKickCallGuest?: (inputId: string) => void;
  onToggleCallReturnFeed?: (inputId: string) => void;
  onRegenerateCallLink?: (inputId: string) => void;
  dockWidth?: number;
  isResizing?: boolean;
}

function gainToDb(v: number): string {
  if (v <= 0.005) return '-∞ dB';
  const db = 20 * Math.log10(v);
  return `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

interface VerticalFaderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  muted?: boolean;
  isMaster?: boolean;
  ariaLabel: string;
  onChange: (value: number) => void;
  onReset?: () => void;
}

const VerticalFader: React.FC<VerticalFaderProps> = ({
  value,
  min = 0,
  max = 1.5,
  step = 0.01,
  muted = false,
  isMaster = false,
  ariaLabel,
  onChange,
  onReset,
}) => {
  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const ratio = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const unityRatio = Math.max(0, Math.min(1, (1.0 - min) / (max - min)));

  const updateFromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return;
    const norm = Math.max(0, Math.min(1, (rect.bottom - clientY) / rect.height));
    const raw = min + norm * (max - min);
    const snapped = Math.round(raw / step) * step;
    onChange(Number(Math.max(min, Math.min(max, snapped)).toFixed(4)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateFromClientY(e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    updateFromClientY(e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragging) {
      setDragging(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let next = value;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next = value + step * 5;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = value - step * 5;
    else if (e.key === 'PageUp') next = value + step * 15;
    else if (e.key === 'PageDown') next = value - step * 15;
    else if (e.key === 'Home') next = max;
    else if (e.key === 'End') next = min;
    else return;
    e.preventDefault();
    onChange(Number(Math.max(min, Math.min(max, next)).toFixed(4)));
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Number(value.toFixed(2))}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={onReset}
      onKeyDown={handleKeyDown}
      title="Drag vertically to adjust gain · Double-click for 0.0 dB"
      className="relative w-7 h-full min-h-[118px] flex items-center justify-center cursor-ns-resize select-none touch-none focus:outline-none group"
    >
      {/* Subtle Console Scale Ticks */}
      <div className="pointer-events-none absolute inset-y-1 inset-x-0 flex flex-col justify-between">
        {[0, 1, 2, 3, 4, 5].map((t) => (
          <div key={t} className="w-full flex items-center justify-between px-0.5">
            <span className="w-1 h-px bg-white/15" />
            <span className="w-1 h-px bg-white/15" />
          </div>
        ))}
      </div>

      {/* 0 dB Unity Reference Tick */}
      <div
        style={{ bottom: `${unityRatio * 100}%` }}
        className="pointer-events-none absolute inset-x-0 flex items-center justify-between"
      >
        <span className="w-1.5 h-[1.5px] bg-studio-pri-hi/70" />
        <span className="w-1.5 h-[1.5px] bg-studio-pri-hi/70" />
      </div>

      {/* Recessed Vertical Rail */}
      <div className="relative w-1.5 h-full bg-studio-outer rounded-full border border-white/[0.1] shadow-[inset_0_1px_4px_rgba(0,0,0,0.9)] overflow-hidden">
        <div
          style={{ height: `${ratio * 100}%` }}
          className={`absolute bottom-0 left-0 right-0 rounded-full transition-[background] duration-150 ${
            muted
              ? 'bg-zinc-700/70'
              : isMaster
              ? 'bg-gradient-to-t from-studio-sec via-studio-pri to-studio-pri-hi'
              : 'bg-gradient-to-t from-studio-sec to-studio-pri'
          }`}
        />
      </div>

      {/* Sculpted Studio Fader Cap */}
      <div
        style={{ bottom: `calc(${ratio * 100}% - 7px)` }}
        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 w-6 h-3.5 rounded-[3px] border flex items-center justify-center shadow-[0_2px_6px_rgba(0,0,0,0.85)] transition-colors duration-100 ${
          dragging
            ? 'bg-gradient-to-b from-studio-pri-hi via-studio-pri to-studio-sec-hover border-studio-pri-hi scale-[1.04]'
            : isMaster
            ? 'bg-gradient-to-b from-[#F8FAFC] via-studio-pri-hi to-studio-pri border-[#09090b] group-hover:from-white group-hover:to-studio-pri'
            : 'bg-gradient-to-b from-zinc-100 via-zinc-300 to-zinc-400 border-[#09090b] group-hover:from-studio-pri-hi group-hover:via-studio-pri group-hover:to-studio-sec-hover'
        }`}
      >
        <span
          className={`w-4 h-[1.5px] rounded-full ${
            dragging ? 'bg-white' : 'bg-studio-bg/85'
          }`}
        />
      </div>
    </div>
  );
};

interface VerticalVuBarProps {
  level: number;
  widthClass?: string;
}

const VerticalVuBar: React.FC<VerticalVuBarProps> = ({ level, widthClass = 'w-2' }) => {
  const pct = Math.max(0, Math.min(100, Math.round(level * 100)));
  return (
    <div
      className={`relative ${widthClass} h-full min-h-[118px] bg-studio-outer rounded-[3px] border border-white/[0.08] overflow-hidden`}
    >
      <div className="absolute inset-0 bg-gradient-to-t from-emerald-500 via-amber-400 to-red-500" />
      <div
        style={{ height: `${100 - pct}%` }}
        className="absolute top-0 left-0 right-0 bg-studio-bg/92 transition-[height] duration-75"
      />
      {/* Subtle segmented broadcast LED meter lines */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'repeating-linear-gradient(to bottom, transparent 0px, transparent 3px, rgba(4, 5, 7, 0.78) 3px, rgba(4, 5, 7, 0.78) 4px)',
        }}
      />
    </div>
  );
};

const DOCK_TABS: {
  id: DockTab;
  label: string;
  fullLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'mixer', label: 'Audio Mixer', fullLabel: 'Audio Mixer', icon: Volume2 },
  { id: 'color', label: 'Color & Key', fullLabel: 'Color & Key', icon: Sparkles },
  { id: 'overlays', label: 'Overlays', fullLabel: 'Overlays & Titles', icon: Layers },
  { id: 'layers', label: 'MultiView', fullLabel: 'MultiView', icon: LayoutGrid },
];

export const StudioDock: React.FC<StudioDockProps> = ({
  isOpen,
  onToggleOpen,
  activeTab,
  setActiveTab,
  onOpenWithTab,
  inputs,
  selectedInput,
  programId,
  overlays,
  masterVolume,
  masterMuted,
  onMasterVolumeChange,
  onToggleMasterMute,
  channelLevels,
  masterLevels,
  onUpdateInput,
  onUpdateOverlay,
  onToggleOverlay,
  audioMasterSettings,
  onUpdateAudioMasterSettings,
  onOpenAudioBuses,
  duckingActive = false,
  limiterReductionDb = 0,
  onClearAllPfl,
  eyedropperActive = false,
  onToggleEyedropper,
  onCopyCallInvite,
  onReconnectCallGuest,
  onKickCallGuest,
  onToggleCallReturnFeed,
  onRegenerateCallLink,
  dockWidth = 440,
  isResizing = false,
}) => {
  const [colorSubTab, setColorSubTab] = useState<'color' | 'chroma' | 'ptz'>('chroma');
  const [showMasterDsp, setShowMasterDsp] = useState<boolean>(false);
  const [settingsInputId, setSettingsInputId] = useState<string | null>(null);
  const [teleColor, setTeleColor] = useState<string>('#FACC15');
  const [teleWidth, setTeleWidth] = useState<number>(5);
  const [teleTool, setTeleTool] = useState<'pen' | 'highlighter'>('pen');
  const [browserUrlDraft, setBrowserUrlDraft] = useState<string>('');
  const teleDrawingRef = React.useRef<boolean>(false);

  React.useEffect(() => {
    if (selectedInput?.type === 'browser') {
      setBrowserUrlDraft(selectedInput.sourceUrl || 'https://');
    }
  }, [selectedInput?.id, selectedInput?.type, selectedInput?.sourceUrl]);

  const resolvedBuses: Record<AudioBusId, AudioBusState> =
    audioMasterSettings.buses ?? DEFAULT_AUDIO_BUSES();

  const activeBusPflCount = AUDIO_BUS_IDS.filter(
    (id) => resolvedBuses[id]?.enabled !== false && resolvedBuses[id]?.pfl
  ).length;
  const activePflCount =
    inputs.filter((i) => inputHasAudio(i) && Boolean(i.audio.pfl)).length + activeBusPflCount;

  const toggleInputBus = (inputId: string, busKey: keyof AudioBusRouting) => {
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
            [busKey]: !currentBuses[busKey],
          },
        },
      };
    });
  };

  const cycleDuckRole = (current?: DuckRole): DuckRole => {
    if (current === 'trigger') return 'target';
    if (current === 'target') return 'none';
    return 'trigger';
  };

  const applyMultiViewLayout = (
    input: BroadcastInput,
    preset: '2box' | 'pip' | 'quad' | 'presenter'
  ) => {
    const cam1 = inputs[0]?.id ?? null;
    const cam2 = inputs[1]?.id ?? null;
    const cam3 = inputs[2]?.id ?? null;
    const cam4 = inputs[3]?.id ?? null;

    let layers: MultiViewLayer[] = [];
    if (preset === '2box') {
      layers = [
        { id: 'mv-1', inputId: cam1, x: 0.02, y: 0.14, w: 0.47, h: 0.72, visible: true },
        { id: 'mv-2', inputId: cam2, x: 0.51, y: 0.14, w: 0.47, h: 0.72, visible: true },
        { id: 'mv-3', inputId: null, x: 0, y: 0, w: 0.3, h: 0.3, visible: false },
        { id: 'mv-4', inputId: null, x: 0, y: 0, w: 1, h: 1, visible: false },
      ];
    } else if (preset === 'pip') {
      layers = [
        { id: 'mv-1', inputId: cam1, x: 0, y: 0, w: 1, h: 1, visible: true },
        { id: 'mv-2', inputId: cam2, x: 0.66, y: 0.62, w: 0.31, h: 0.32, visible: true },
        { id: 'mv-3', inputId: null, x: 0, y: 0, w: 0.3, h: 0.3, visible: false },
        { id: 'mv-4', inputId: null, x: 0, y: 0, w: 1, h: 1, visible: false },
      ];
    } else if (preset === 'presenter') {
      layers = [
        { id: 'mv-1', inputId: cam2, x: 0, y: 0, w: 1, h: 1, visible: true },
        { id: 'mv-2', inputId: cam3, x: 0.55, y: 0.12, w: 0.45, h: 0.88, visible: true },
        { id: 'mv-3', inputId: null, x: 0, y: 0, w: 0.3, h: 0.3, visible: false },
        { id: 'mv-4', inputId: null, x: 0, y: 0, w: 1, h: 1, visible: false },
      ];
    } else {
      layers = [
        { id: 'mv-1', inputId: cam1, x: 0, y: 0, w: 0.5, h: 0.5, visible: true },
        { id: 'mv-2', inputId: cam2, x: 0.5, y: 0, w: 0.5, h: 0.5, visible: true },
        { id: 'mv-3', inputId: cam3, x: 0, y: 0.5, w: 0.5, h: 0.5, visible: true },
        { id: 'mv-4', inputId: cam4, x: 0.5, y: 0.5, w: 0.5, h: 0.5, visible: true },
      ];
    }

    onUpdateInput(input.id, (inp) => ({ ...inp, multiViewLayers: layers }));
  };

  const audioInputs = inputs.filter(inputHasAudio);

  return (
    <aside
      aria-label="Audio Mixer & Studio Tools"
      style={isOpen ? { width: `${dockWidth}px` } : undefined}
      className={`shrink-0 flex flex-col bg-studio-card/95 backdrop-blur-xl border border-white/[0.1] rounded-lg overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_10px_28px_rgba(0,0,0,0.5)] ${
        isResizing ? '' : 'transition-[width] duration-200 ease-out'
      } ${
        isOpen ? 'max-lg:!w-full max-lg:max-h-[340px] lg:max-w-[36vw] xl:max-w-[38vw] 2xl:max-w-none' : 'w-full lg:w-11'
      }`}
    >
      {!isOpen ? (
        /* Collapsed Right-Side Edge Rail: Expands in-flow pushing only the Input Cards above the bottom panel */
        <div className="flex lg:flex-col items-center justify-between lg:justify-start gap-1.5 p-1 h-full">
          <button
            type="button"
            onClick={onToggleOpen}
            title="Open Audio Mixer & Studio Tools"
            aria-label="Open Audio Mixer & Studio Tools"
            aria-expanded={false}
            className="w-8 h-8 rounded-md bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border border-studio-pri/50 flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)] transition-all duration-150 shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex lg:flex-col items-center gap-1 overflow-x-auto">
            {DOCK_TABS.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onOpenWithTab(tab.id)}
                  title={tab.fullLabel}
                  aria-label={tab.fullLabel}
                  className="w-8 h-8 rounded-md bg-studio-bg/80 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-zinc-300 hover:text-white border border-white/[0.07] flex items-center justify-center transition-all shrink-0"
                >
                  <Icon className="w-4 h-4" />
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          {/* Expanded Right Panel Header: Collapse Arrow to Right + Segmented Dock Tab Bar */}
          <div className="p-1.5 bg-studio-elev/95 border-b border-white/[0.08] flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleOpen}
              title="Hide Panel to Right"
              aria-label="Hide Panel to Right"
              aria-expanded={true}
              className="w-7 h-7 rounded-md bg-zinc-950/80 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-zinc-300 hover:text-white border border-white/[0.08] flex items-center justify-center transition-all shrink-0"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <div className="flex-1 flex items-center gap-0.5 p-0.5 bg-zinc-950/80 border border-white/[0.06] rounded-lg overflow-x-auto">
              {DOCK_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    title={tab.fullLabel}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex-1 px-1.5 py-1 text-[10.5px] rounded-md border flex items-center justify-center gap-1 transition-all duration-150 whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                        : 'border-transparent text-zinc-400 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                    }`}
                  >
                    <Icon className="w-3 h-3 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

      {/* Dock Content */}
      <div
        className={`flex-1 min-h-0 p-2.5 ${
          activeTab === 'mixer' ? 'overflow-hidden flex flex-col' : 'overflow-y-auto studio-scroll'
        }`}
      >
        {/* AUDIO MIXER TAB — Vertical Broadcast Console Strips */}
        {activeTab === 'mixer' && (
          <div className="flex-1 min-h-0 flex flex-col gap-2">
            {/* Compact Mixer Utility Bar */}
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-1.5 px-2 py-1.5 bg-studio-bg/90 border border-white/10 rounded-lg">
              <div className="flex items-center gap-1.5">
                <span className="text-[10.5px] font-mono-tabular text-zinc-300">
                  Inputs ({audioInputs.length})
                </span>
                {onOpenAudioBuses && (
                  <button
                    type="button"
                    onClick={onOpenAudioBuses}
                    title="Manage Audio Buses A, B, C, D in Settings"
                    className="px-2 py-0.5 text-[10px] rounded border bg-zinc-900 hover:bg-studio-sec/75 text-studio-pri-hi hover:text-white border-studio-pri/40 transition-all whitespace-nowrap"
                  >
                    Buses A–D
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateAudioMasterSettings({
                      limiterEnabled: !audioMasterSettings.limiterEnabled,
                    })
                  }
                  title="Master Bus Peak Limiter (-2 dBFS ceiling)"
                  className={`px-1.5 py-0.5 text-[9.5px] font-mono-tabular rounded border transition-all ${
                    audioMasterSettings.limiterEnabled
                      ? 'bg-studio-sec/75 text-white border-studio-pri/50'
                      : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                  }`}
                >
                  LIM
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateAudioMasterSettings({
                      duckingEnabled: !audioMasterSettings.duckingEnabled,
                    })
                  }
                  title="Sidechain Auto-Ducking (TRIG ducks BED channels)"
                  className={`px-1.5 py-0.5 text-[9.5px] font-mono-tabular rounded border transition-all ${
                    duckingActive
                      ? 'bg-amber-600/85 text-white border-amber-400/70'
                      : audioMasterSettings.duckingEnabled
                      ? 'bg-studio-sec/75 text-white border-studio-pri/50'
                      : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                  }`}
                >
                  DUCK
                </button>
                <button
                  type="button"
                  onClick={() => setShowMasterDsp((v) => !v)}
                  title="Master DSP, Auto-Duck Depth & Headphone Cue Settings"
                  aria-pressed={showMasterDsp}
                  className={`px-1.5 py-0.5 text-[9.5px] rounded border flex items-center gap-1 transition-all ${
                    showMasterDsp
                      ? 'bg-studio-sec/85 text-studio-pri-hi border-studio-pri/60'
                      : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-studio-sec/60 hover:text-white'
                  }`}
                >
                  <Sliders className="w-3 h-3" />
                  <span>DSP</span>
                </button>
              </div>
            </div>

            {/* Expandable Master DSP & Headphone Cue Panel */}
            {showMasterDsp && (
              <div className="shrink-0 px-2.5 py-2 bg-studio-bg/95 border border-studio-pri/35 rounded-lg space-y-1.5 shadow-inner">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-[10px] font-mono-tabular text-zinc-400">
                    LIMITER GR: {limiterReductionDb.toFixed(1)} dB
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="text-[9.5px] text-zinc-400 mr-0.5">Duck Depth:</span>
                    {[-6, -12, -18].map((db) => (
                      <button
                        key={db}
                        type="button"
                        onClick={() => onUpdateAudioMasterSettings({ duckingDepthDb: db })}
                        className={`px-1.5 py-0.5 text-[9.5px] font-mono-tabular rounded border transition-all ${
                          audioMasterSettings.duckingDepthDb === db
                            ? 'bg-studio-sec/80 text-white border-studio-pri/55'
                            : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                        }`}
                      >
                        {db}dB
                      </button>
                    ))}
                  </div>
                </div>
                <div className="pt-1.5 border-t border-white/[0.07] flex items-center gap-2">
                  <div className="flex items-center gap-1 text-[10px] font-mono-tabular text-zinc-300 shrink-0">
                    <Headphones className="w-3 h-3 text-studio-pri-hi" />
                    <span>CUE</span>
                    <span className="text-studio-pri-hi">
                      {Math.round(audioMasterSettings.pflVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.01}
                    value={audioMasterSettings.pflVolume}
                    onChange={(e) =>
                      onUpdateAudioMasterSettings({ pflVolume: parseFloat(e.target.value) })
                    }
                    className="studio-slider flex-1"
                    aria-label="PFL Cue Bus Volume"
                  />
                  {onClearAllPfl && (
                    <button
                      type="button"
                      disabled={activePflCount === 0}
                      onClick={onClearAllPfl}
                      className="px-1.5 py-0.5 text-[9.5px] font-mono-tabular rounded border bg-zinc-900 text-zinc-300 border-white/10 hover:bg-studio-sec/70 hover:text-white disabled:opacity-40 transition-all shrink-0"
                    >
                      Clear ({activePflCount})
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Inline Channel Settings Strip (opened by the Sliders icon on any input channel) */}
            {settingsInputId &&
              (() => {
                const cfgInp = audioInputs.find((i) => i.id === settingsInputId);
                if (!cfgInp) return null;
                const duckRole = cfgInp.audio.duckRole || 'none';
                return (
                  <div className="shrink-0 px-2.5 py-2 bg-studio-card/95 border border-studio-pri/45 rounded-lg space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] text-white truncate">
                        {String(cfgInp.number).padStart(2, '0')} · {cfgInp.name} Settings
                      </span>
                      <button
                        type="button"
                        onClick={() => setSettingsInputId(null)}
                        aria-label="Close channel settings"
                        className="p-0.5 rounded text-zinc-400 hover:text-white hover:bg-white/10"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateInput(cfgInp.id, (c) => ({
                            ...c,
                            audio: { ...c.audio, solo: !c.audio.solo },
                          }))
                        }
                        className={`px-2 py-0.5 text-[10px] font-mono-tabular rounded border transition-all ${
                          cfgInp.audio.solo
                            ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                            : 'bg-zinc-900 text-zinc-300 border-white/10 hover:text-white'
                        }`}
                      >
                        SOLO {cfgInp.audio.solo ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateInput(cfgInp.id, (c) => ({
                            ...c,
                            audio: { ...c.audio, afv: !c.audio.afv },
                          }))
                        }
                        className={`px-2 py-0.5 text-[10px] font-mono-tabular rounded border transition-all ${
                          cfgInp.audio.afv
                            ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                            : 'bg-zinc-900 text-zinc-300 border-white/10 hover:text-white'
                        }`}
                      >
                        AFV {cfgInp.audio.afv ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateInput(cfgInp.id, (c) => ({
                            ...c,
                            audio: { ...c.audio, duckRole: cycleDuckRole(c.audio.duckRole) },
                          }))
                        }
                        className={`px-2 py-0.5 text-[10px] font-mono-tabular rounded border transition-all ${
                          duckRole === 'trigger'
                            ? 'bg-emerald-700/75 text-white border-emerald-400/50'
                            : duckRole === 'target'
                            ? 'bg-amber-700/75 text-white border-amber-400/50'
                            : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                        }`}
                      >
                        DUCK: {duckRole === 'trigger' ? 'TRIG' : duckRole === 'target' ? 'BED' : 'NONE'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-white/[0.07]">
                      <label className="space-y-0.5">
                        <div className="flex justify-between text-[9.5px] text-zinc-400">
                          <span>PAN</span>
                          <span className="font-mono-tabular text-studio-pri-hi">
                            {cfgInp.audio.pan === 0
                              ? 'C'
                              : cfgInp.audio.pan < 0
                              ? `L${Math.round(Math.abs(cfgInp.audio.pan) * 100)}`
                              : `R${Math.round(cfgInp.audio.pan * 100)}`}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.05}
                          value={cfgInp.audio.pan}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            onUpdateInput(cfgInp.id, (c) => ({
                              ...c,
                              audio: { ...c.audio, pan: val },
                            }));
                          }}
                          className="studio-slider w-full"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <div className="flex justify-between text-[9.5px] text-zinc-400">
                          <span>LOW</span>
                          <span className="font-mono-tabular text-studio-pri-hi">
                            {cfgInp.audio.eqLow > 0 ? '+' : ''}
                            {cfgInp.audio.eqLow}dB
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-12}
                          max={12}
                          step={1}
                          value={cfgInp.audio.eqLow}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            onUpdateInput(cfgInp.id, (c) => ({
                              ...c,
                              audio: { ...c.audio, eqLow: val },
                            }));
                          }}
                          className="studio-slider w-full"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <div className="flex justify-between text-[9.5px] text-zinc-400">
                          <span>MID</span>
                          <span className="font-mono-tabular text-studio-pri-hi">
                            {(cfgInp.audio.eqMid ?? 0) > 0 ? '+' : ''}
                            {cfgInp.audio.eqMid ?? 0}dB
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-12}
                          max={12}
                          step={1}
                          value={cfgInp.audio.eqMid ?? 0}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            onUpdateInput(cfgInp.id, (c) => ({
                              ...c,
                              audio: { ...c.audio, eqMid: val },
                            }));
                          }}
                          className="studio-slider w-full"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <div className="flex justify-between text-[9.5px] text-zinc-400">
                          <span>HIGH</span>
                          <span className="font-mono-tabular text-studio-pri-hi">
                            {cfgInp.audio.eqHigh > 0 ? '+' : ''}
                            {cfgInp.audio.eqHigh}dB
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-12}
                          max={12}
                          step={1}
                          value={cfgInp.audio.eqHigh}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            onUpdateInput(cfgInp.id, (c) => ({
                              ...c,
                              audio: { ...c.audio, eqHigh: val },
                            }));
                          }}
                          className="studio-slider w-full"
                        />
                      </label>
                    </div>

                    {/* Pro Audio DSP: Lip-Sync Delay, Noise Gate & Dynamics Compressor */}
                    <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-white/[0.07]">
                      <label className="space-y-0.5">
                        <div className="flex justify-between text-[9.5px] text-zinc-400">
                          <span>DELAY</span>
                          <span className="font-mono-tabular text-studio-pri-hi">
                            {cfgInp.audio.delayMs ?? 0}ms
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={500}
                          step={5}
                          value={cfgInp.audio.delayMs ?? 0}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            onUpdateInput(cfgInp.id, (c) => ({
                              ...c,
                              audio: { ...c.audio, delayMs: val },
                            }));
                          }}
                          className="studio-slider w-full"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <div className="flex justify-between text-[9.5px] text-zinc-400">
                          <span>GATE</span>
                          <span className="font-mono-tabular text-studio-pri-hi">
                            {(cfgInp.audio.gateThresholdDb ?? -80) <= -79
                              ? 'OFF'
                              : `${cfgInp.audio.gateThresholdDb}dB`}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-80}
                          max={-10}
                          step={1}
                          value={cfgInp.audio.gateThresholdDb ?? -80}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            onUpdateInput(cfgInp.id, (c) => ({
                              ...c,
                              audio: { ...c.audio, gateThresholdDb: val },
                            }));
                          }}
                          className="studio-slider w-full"
                        />
                      </label>

                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between text-[9.5px]">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateInput(cfgInp.id, (c) => ({
                                ...c,
                                audio: {
                                  ...c.audio,
                                  compressorEnabled: !c.audio.compressorEnabled,
                                },
                              }))
                            }
                            className={`px-1 py-0 rounded border font-mono-tabular transition-colors ${
                              cfgInp.audio.compressorEnabled
                                ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                                : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                            }`}
                          >
                            COMP
                          </button>
                          <span className="font-mono-tabular text-studio-pri-hi">
                            {cfgInp.audio.compressorEnabled
                              ? `${cfgInp.audio.compressorThresholdDb ?? -18}dB`
                              : 'OFF'}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-40}
                          max={0}
                          step={1}
                          disabled={!cfgInp.audio.compressorEnabled}
                          value={cfgInp.audio.compressorThresholdDb ?? -18}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            onUpdateInput(cfgInp.id, (c) => ({
                              ...c,
                              audio: { ...c.audio, compressorThresholdDb: val },
                            }));
                          }}
                          className="studio-slider w-full disabled:opacity-40"
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}

            {/* Vertical Console Bay: Vertically Wrapping Input Strips + Pinned Vertical Master Bus */}
            <div className="flex-1 min-h-0 flex items-stretch gap-1.5 min-w-0">
              {/* Vertically Scrolling Multi-Row Channel Rack */}
              <div className="flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-hidden studio-scroll pr-0.5">
                {audioInputs.length === 0 ? (
                  <div className="w-full h-full min-h-[180px] p-4 flex items-center justify-center text-center text-xs text-zinc-400 bg-zinc-950/60 border border-white/[0.06] rounded-lg">
                    No inputs contain audio. Add a video with sound, an audio track, or a live microphone input.
                  </div>
                ) : (
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-1.5 content-start pb-1">
                    {audioInputs.map((inp) => {
                      const level = channelLevels[inp.id] ?? 0;
                      const isProgram = inp.id === programId;
                      const afvSilenced = inp.audio.afv && !isProgram;
                      const isSilenced = inp.audio.muted || afvSilenced;
                      const buses: AudioBusRouting = inp.audio.buses ?? {
                        M: true,
                        A: false,
                        B: false,
                        C: false,
                        D: false,
                      };
                      const hasSpecialMode =
                        inp.audio.solo ||
                        inp.audio.afv ||
                        (inp.audio.duckRole && inp.audio.duckRole !== 'none') ||
                        inp.audio.eqLow !== 0 ||
                        (inp.audio.eqMid ?? 0) !== 0 ||
                        inp.audio.eqHigh !== 0 ||
                        (inp.audio.delayMs ?? 0) > 0 ||
                        (inp.audio.gateThresholdDb ?? -80) > -79 ||
                        Boolean(inp.audio.compressorEnabled) ||
                        inp.audio.pan !== 0;

                      return (
                        <div
                          key={inp.id}
                          className={`w-full h-[242px] p-1.5 rounded-lg border flex flex-col items-center gap-1.5 transition-colors ${
                            isProgram
                              ? 'bg-[#0A101C]/90 border-studio-pri/45'
                              : 'bg-studio-bg/85 border-white/[0.08]'
                          }`}
                        >
                        {/* Channel Header */}
                        <div className="w-full text-center shrink-0">
                          <div
                            title={`${String(inp.number).padStart(2, '0')} · ${inp.name}`}
                            className="text-[10px] text-zinc-100 truncate px-0.5 leading-tight"
                          >
                            <span className="font-mono-tabular text-zinc-400 mr-1">
                              {String(inp.number).padStart(2, '0')}
                            </span>
                            {inp.name}
                          </div>
                        </div>

                        {/* Reference-Style Middle Bay: Left VU | Center Vertical Fader | Right Stacked Icon Buttons */}
                        <div className="flex-1 min-h-[124px] w-full flex items-stretch justify-between gap-1 px-0.5 py-0.5">
                          <VerticalVuBar level={level} widthClass="w-2.5" />

                          <VerticalFader
                            value={inp.audio.volume}
                            muted={isSilenced}
                            ariaLabel={`${inp.name} Volume`}
                            onChange={(val) =>
                              onUpdateInput(inp.id, (c) => ({
                                ...c,
                                audio: { ...c.audio, volume: val },
                              }))
                            }
                            onReset={() =>
                              onUpdateInput(inp.id, (c) => ({
                                ...c,
                                audio: { ...c.audio, volume: 1 },
                              }))
                            }
                          />

                          {/* Right-Side Stacked Square Controls: Headphones (PFL), Speaker (Audio On/Mute), Settings */}
                          <div className="flex flex-col items-center gap-1 pt-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateInput(inp.id, (c) => ({
                                  ...c,
                                  audio: { ...c.audio, pfl: !c.audio.pfl },
                                }))
                              }
                              title="Headphone Cue (Pre-Fader Listen)"
                              aria-pressed={Boolean(inp.audio.pfl)}
                              className={`w-6 h-6 rounded border flex items-center justify-center transition-all ${
                                inp.audio.pfl
                                  ? 'bg-studio-sec/90 text-studio-pri-hi border-studio-pri/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                                  : 'bg-studio-card text-zinc-400 border-white/10 hover:bg-studio-sec/60 hover:border-studio-pri/45 hover:text-white'
                              }`}
                            >
                              <Headphones className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                onUpdateInput(inp.id, (c) => ({
                                  ...c,
                                  audio: { ...c.audio, muted: !c.audio.muted },
                                }))
                              }
                              title={inp.audio.muted ? 'Unmute Channel Audio' : 'Mute Channel Audio'}
                              aria-pressed={!inp.audio.muted}
                              className={`w-6 h-6 rounded border flex items-center justify-center transition-all ${
                                !inp.audio.muted
                                  ? 'bg-studio-sec/85 text-white border-studio-pri/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                                  : 'bg-studio-card text-zinc-500 border-white/10 hover:bg-studio-sec/60 hover:border-studio-pri/45 hover:text-white'
                              }`}
                            >
                              {inp.audio.muted ? (
                                <VolumeX className="w-3.5 h-3.5" />
                              ) : (
                                <Volume2 className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setSettingsInputId((prev) => (prev === inp.id ? null : inp.id))
                              }
                              title="Channel Settings (Solo, AFV, Ducking, Pan & EQ)"
                              aria-pressed={settingsInputId === inp.id}
                              className={`relative w-6 h-6 rounded border flex items-center justify-center transition-all ${
                                settingsInputId === inp.id
                                  ? 'bg-studio-sec/90 text-studio-pri-hi border-studio-pri/70'
                                  : 'bg-studio-card text-zinc-400 border-white/10 hover:bg-studio-sec/60 hover:border-studio-pri/45 hover:text-white'
                              }`}
                            >
                              <Sliders className="w-3 h-3" />
                              {hasSpecialMode && (
                                <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-studio-pri-hi" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Centered dB Readout + M / A / B / C / D Bus Routing Buttons */}
                        <div className="w-full shrink-0 space-y-1">
                          <div
                            className={`text-center text-[10px] font-mono-tabular leading-tight ${
                              isSilenced ? 'text-zinc-500' : 'text-zinc-200'
                            }`}
                          >
                            {isSilenced ? 'MUTED' : gainToDb(inp.audio.volume)}
                          </div>

                          {/* Row 1: M (Master Pass-Through), A, B */}
                          <div className="grid grid-cols-3 gap-1">
                            {(['M', 'A', 'B'] as const).map((busKey) => {
                              const busEnabled =
                                busKey === 'M' || resolvedBuses[busKey]?.enabled !== false;
                              const active = busEnabled && buses[busKey];
                              return (
                                <button
                                  key={busKey}
                                  type="button"
                                  disabled={!busEnabled}
                                  onClick={() => toggleInputBus(inp.id, busKey)}
                                  aria-pressed={active}
                                  title={
                                    !busEnabled
                                      ? `Bus ${busKey} is disabled in Settings -> Audio Buses`
                                      : busKey === 'M'
                                      ? active
                                        ? 'Routing to Master Bus (ON)'
                                        : 'Route to Master Bus (OFF)'
                                      : active
                                      ? `Routing to Audio Bus ${busKey} (ON)`
                                      : `Route to Audio Bus ${busKey} (OFF)`
                                  }
                                  className={`h-[22px] text-[10px] font-mono-tabular rounded border transition-all disabled:opacity-35 disabled:cursor-not-allowed ${
                                    active
                                      ? 'bg-studio-sec/90 hover:bg-studio-sec-hover text-studio-pri-hi border-studio-pri/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                                      : 'bg-studio-card text-zinc-400 border-white/10 hover:bg-studio-sec/55 hover:border-studio-pri/45 hover:text-white'
                                  }`}
                                >
                                  {busKey}
                                </button>
                              );
                            })}
                          </div>

                          {/* Row 2: C, D */}
                          <div className="grid grid-cols-2 gap-1">
                            {(['C', 'D'] as const).map((busKey) => {
                              const busEnabled = resolvedBuses[busKey]?.enabled !== false;
                              const active = busEnabled && buses[busKey];
                              return (
                                <button
                                  key={busKey}
                                  type="button"
                                  disabled={!busEnabled}
                                  onClick={() => toggleInputBus(inp.id, busKey)}
                                  aria-pressed={active}
                                  title={
                                    !busEnabled
                                      ? `Bus ${busKey} is disabled in Settings -> Audio Buses`
                                      : active
                                      ? `Routing to Audio Bus ${busKey} (ON)`
                                      : `Route to Audio Bus ${busKey} (OFF)`
                                  }
                                  className={`h-[22px] text-[10px] font-mono-tabular rounded border transition-all disabled:opacity-35 disabled:cursor-not-allowed ${
                                    active
                                      ? 'bg-studio-sec/90 hover:bg-studio-sec-hover text-studio-pri-hi border-studio-pri/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                                      : 'bg-studio-card text-zinc-400 border-white/10 hover:bg-studio-sec/55 hover:border-studio-pri/45 hover:text-white'
                                  }`}
                                >
                                  {busKey}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  </div>
                )}
              </div>

              {/* Pinned Vertical Master Bus Strip — Aligned Flush with Channel Strips */}
              <div className="w-[92px] shrink-0 h-[242px] self-start p-1.5 rounded-lg bg-studio-card/95 border border-studio-pri/45 shadow-[inset_0_1px_0_var(--t-glow)] flex flex-col items-center gap-1.5">
                <div className="w-full text-center shrink-0">
                  <div className="text-[10px] tracking-wider text-white leading-tight">MASTER</div>
                </div>

                {/* Stereo L/R Vertical Meters | Vertical Master Fader | Stacked Master Controls */}
                <div className="flex-1 min-h-[124px] w-full flex items-stretch justify-between gap-1 px-0.5 py-0.5">
                  <div className="flex items-stretch gap-0.5 shrink-0">
                    <VerticalVuBar level={masterLevels.left} widthClass="w-1.5" />
                    <VerticalVuBar level={masterLevels.right} widthClass="w-1.5" />
                  </div>

                  <VerticalFader
                    value={masterVolume}
                    muted={masterMuted}
                    isMaster
                    ariaLabel="Master Bus Volume"
                    onChange={onMasterVolumeChange}
                    onReset={() => onMasterVolumeChange(1)}
                  />

                  <div className="flex flex-col items-center gap-1 pt-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={!onClearAllPfl || activePflCount === 0}
                      onClick={onClearAllPfl}
                      title={
                        activePflCount > 0
                          ? `Clear ${activePflCount} Active Headphone Cue(s)`
                          : 'Headphone Cue Monitor (No Active Cues)'
                      }
                      className={`w-6 h-6 rounded border flex items-center justify-center transition-all ${
                        activePflCount > 0
                          ? 'bg-studio-sec/90 text-studio-pri-hi border-studio-pri/70'
                          : 'bg-studio-card text-zinc-500 border-white/10 disabled:opacity-60'
                      }`}
                    >
                      <Headphones className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={onToggleMasterMute}
                      title={masterMuted ? 'Unmute Master Bus' : 'Mute Master Bus'}
                      aria-pressed={!masterMuted}
                      className={`w-6 h-6 rounded border flex items-center justify-center transition-all ${
                        !masterMuted
                          ? 'bg-studio-sec/90 hover:bg-studio-sec-hover text-white border-studio-pri/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                          : 'bg-rose-950/80 hover:bg-rose-900 text-rose-200 border-rose-500/50'
                      }`}
                    >
                      {masterMuted ? (
                        <VolumeX className="w-3.5 h-3.5" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowMasterDsp((v) => !v)}
                      title="Master Limiter, Auto-Duck & Cue Settings"
                      aria-pressed={showMasterDsp}
                      className={`w-6 h-6 rounded border flex items-center justify-center transition-all ${
                        showMasterDsp
                          ? 'bg-studio-sec/90 text-studio-pri-hi border-studio-pri/70'
                          : 'bg-studio-card text-zinc-400 border-white/10 hover:bg-studio-sec/60 hover:border-studio-pri/45 hover:text-white'
                      }`}
                    >
                      <Sliders className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Aligned Master dB Readout + Fitted Master Mute Bar */}
                <div className="w-full shrink-0 space-y-1">
                  <div
                    className={`text-center text-[10px] font-mono-tabular leading-tight ${
                      masterMuted ? 'text-rose-300' : 'text-studio-pri-hi'
                    }`}
                  >
                    {masterMuted ? 'MUTED' : gainToDb(masterVolume)}
                  </div>

                  <button
                    type="button"
                    onClick={onToggleMasterMute}
                    title={masterMuted ? 'Unmute Master Bus' : 'Mute Master Bus'}
                    aria-pressed={masterMuted}
                    className={`w-full h-[22px] px-1 text-[9.5px] font-mono-tabular rounded border flex items-center justify-center gap-1 transition-all whitespace-nowrap ${
                      masterMuted
                        ? 'bg-rose-950/85 hover:bg-rose-900 text-rose-200 border-rose-500/55'
                        : 'bg-studio-sec/85 hover:bg-studio-sec-hover text-white border-studio-pri/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                    }`}
                  >
                    {masterMuted ? (
                      <>
                        <VolumeX className="w-3 h-3 shrink-0" />
                        <span>MUTED</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3 h-3 shrink-0" />
                        <span>MUTE</span>
                      </>
                    )}
                  </button>

                  <div className="w-full h-[22px] rounded bg-studio-bg/85 border border-studio-pri/30 flex items-center justify-center text-[9px] font-mono-tabular tracking-wider text-studio-pri-hi">
                    OUT · L/R
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* COLOR, CHROMA KEY & PTZ TAB */}
        {activeTab === 'color' && selectedInput && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
              <div className="min-w-0">
                <div className="text-[11px] text-zinc-400">Inspecting Input {selectedInput.number}</div>
                <div className="text-xs text-white truncate">{selectedInput.name}</div>
              </div>
              <div className="flex items-center gap-1 bg-zinc-950/90 p-1 rounded-lg border border-white/[0.06]">
                {[
                  { id: 'chroma', label: 'Chroma Key' },
                  { id: 'color', label: 'Color' },
                  { id: 'ptz', label: 'PTZ / Crop' },
                ].map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setColorSubTab(sub.id as 'color' | 'chroma' | 'ptz')}
                    className={`px-2 py-1 text-[11px] rounded-md border transition-all ${
                      colorSubTab === sub.id
                        ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                        : 'border-transparent text-zinc-400 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Contextual Live Source Controls for Telestrator, Browser, NDI, Delay, and Video Subtitles */}
            {selectedInput.type === 'telestrator' && (
              <div className="p-2.5 bg-zinc-950/85 border border-studio-pri/35 rounded-lg space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-studio-pri-hi flex items-center gap-1">
                    <Pencil className="w-3 h-3" /> Telestrator Brush Pad
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateInput(selectedInput.id, (c) => ({
                          ...c,
                          telestratorStrokes: (c.telestratorStrokes || []).slice(0, -1),
                        }))
                      }
                      title="Undo Last Stroke"
                      className="px-1.5 py-0.5 text-[10px] rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 flex items-center gap-1"
                    >
                      <Undo2 className="w-3 h-3" /> Undo
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateInput(selectedInput.id, (c) => ({
                          ...c,
                          telestratorStrokes: [],
                        }))
                      }
                      title="Clear All Drawings"
                      className="px-1.5 py-0.5 text-[10px] rounded bg-rose-950/80 hover:bg-rose-900 text-rose-200 border border-rose-500/40 flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> Clear
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setTeleTool('pen')}
                      className={`px-2 py-0.5 text-[10px] rounded border flex items-center gap-1 ${
                        teleTool === 'pen'
                          ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                          : 'bg-zinc-900 text-zinc-400 border-white/10'
                      }`}
                    >
                      <Pencil className="w-2.5 h-2.5" /> Pen
                    </button>
                    <button
                      type="button"
                      onClick={() => setTeleTool('highlighter')}
                      className={`px-2 py-0.5 text-[10px] rounded border flex items-center gap-1 ${
                        teleTool === 'highlighter'
                          ? 'bg-studio-sec/85 text-white border-studio-pri/60'
                          : 'bg-zinc-900 text-zinc-400 border-white/10'
                      }`}
                    >
                      <Highlighter className="w-2.5 h-2.5" /> Highlight
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    {['#FACC15', '#EF4444', '#38BDF8', '#22C55E', '#FFFFFF'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setTeleColor(hex)}
                        style={{ backgroundColor: hex }}
                        className={`w-4 h-4 rounded-full border transition-transform ${
                          teleColor === hex ? 'border-white scale-115 ring-1 ring-studio-pri' : 'border-white/30'
                        }`}
                        title={`Brush color ${hex}`}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                  <span>Size</span>
                  <input
                    type="range"
                    min={2}
                    max={16}
                    value={teleWidth}
                    onChange={(e) => setTeleWidth(parseInt(e.target.value, 10))}
                    className="studio-slider flex-1"
                  />
                  <span className="font-mono-tabular text-studio-pri-hi">{teleWidth}px</span>
                </div>

                {/* Interactive Mini Drawing Pad */}
                <div
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    teleDrawingRef.current = true;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
                    const stroke: TelestratorStroke = {
                      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                      color: teleColor,
                      width: teleWidth,
                      tool: teleTool,
                      points: [{ x: nx, y: ny }],
                    };
                    onUpdateInput(selectedInput.id, (c) => ({
                      ...c,
                      telestratorStrokes: [...(c.telestratorStrokes || []), stroke],
                    }));
                  }}
                  onPointerMove={(e) => {
                    if (!teleDrawingRef.current) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
                    onUpdateInput(selectedInput.id, (c) => {
                      const arr = c.telestratorStrokes || [];
                      if (arr.length === 0) return c;
                      const last = arr[arr.length - 1];
                      return {
                        ...c,
                        telestratorStrokes: [
                          ...arr.slice(0, -1),
                          { ...last, points: [...last.points, { x: nx, y: ny }] },
                        ],
                      };
                    });
                  }}
                  onPointerUp={() => {
                    teleDrawingRef.current = false;
                  }}
                  onPointerCancel={() => {
                    teleDrawingRef.current = false;
                  }}
                  className="relative w-full aspect-video bg-[#080C15] border border-white/15 rounded-md cursor-crosshair select-none touch-none overflow-hidden flex items-center justify-center"
                >
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
                    {(selectedInput.telestratorStrokes || []).map((st) => (
                      <polyline
                        key={st.id}
                        fill="none"
                        stroke={st.color}
                        strokeOpacity={st.tool === 'highlighter' ? 0.42 : 0.96}
                        strokeWidth={Math.max(0.8, st.width * 0.28)}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={st.points.map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`).join(' ')}
                      />
                    ))}
                  </svg>
                  {(selectedInput.telestratorStrokes || []).length === 0 && (
                    <span className="pointer-events-none absolute text-[10px] text-zinc-500">
                      Draw here or directly on Preview monitor
                    </span>
                  )}
                </div>
              </div>
            )}

            {selectedInput.type === 'browser' && (
              <div className="p-2.5 bg-zinc-950/85 border border-studio-pri/35 rounded-lg space-y-2">
                <div className="text-[11px] text-studio-pri-hi flex items-center gap-1">
                  <Globe className="w-3 h-3" /> Live Web Browser Source
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="url"
                    value={browserUrlDraft}
                    onChange={(e) => setBrowserUrlDraft(e.target.value)}
                    placeholder="https://example.com"
                    className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-zinc-900 border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        const parsed = new URL(browserUrlDraft.trim());
                        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                          onUpdateInput(selectedInput.id, (c) => ({
                            ...c,
                            sourceUrl: parsed.href,
                          }));
                        }
                      } catch {
                        // ignore invalid URL
                      }
                    }}
                    className="px-2 py-1 text-[10.5px] rounded bg-studio-sec/85 hover:bg-studio-sec-hover text-white border border-studio-pri/50 flex items-center gap-1 shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" /> Load
                  </button>
                </div>
                <p className="text-[9.5px] text-zinc-400">
                  Only http:// and https:// URLs are permitted. Sites that block embedding via X-Frame-Options display a fallback card.
                </p>
              </div>
            )}

            {selectedInput.type === 'videocall' && (() => {
              const roomId = selectedInput.callRoomId || '';
              const inviteUrl = roomId ? buildCallInviteUrl(roomId) : '';
              const callState = selectedInput.callState || 'waiting';
              const guestName = selectedInput.callGuestName;
              const returnFeedOn = selectedInput.callReturnFeed !== false;
              const isLiveOrConn = callState === 'live' || callState === 'connecting';

              return (
                <div className="p-2.5 bg-zinc-950/85 border border-studio-pri/35 rounded-lg space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] text-studio-pri-hi flex items-center gap-1.5 font-medium">
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>Remote Guest Video Call</span>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 text-[9px] font-mono-tabular rounded border ${
                        callState === 'live'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                          : callState === 'connecting'
                          ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                          : callState === 'error'
                          ? 'bg-rose-500/20 text-rose-200 border-rose-400/50'
                          : 'bg-zinc-900 text-zinc-400 border-white/10'
                      }`}
                    >
                      {callState === 'live'
                        ? 'LIVE'
                        : callState === 'connecting'
                        ? 'CONNECTING'
                        : callState === 'error'
                        ? 'ERROR'
                        : 'WAITING'}
                    </span>
                  </div>

                  {guestName && isLiveOrConn && (
                    <div className="px-2 py-1.5 rounded bg-zinc-900/90 border border-white/[0.08] flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-medium text-white">{guestName}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {selectedInput.callGuestMicOn === false ? (
                          <MicOff className="w-3 h-3 text-rose-400" />
                        ) : (
                          <Mic className="w-3 h-3 text-emerald-400" />
                        )}
                        {selectedInput.callGuestCamOn === false ? (
                          <VideoOff className="w-3 h-3 text-rose-400" />
                        ) : (
                          <Video className="w-3 h-3 text-emerald-400" />
                        )}
                      </div>
                    </div>
                  )}

                  {inviteUrl ? (
                    <div className="space-y-1.5">
                      <label className="block text-[10px] text-zinc-400">
                        Guest Invite Link
                      </label>
                      <div className="flex gap-1">
                        <input
                          type="text"
                          readOnly
                          value={inviteUrl}
                          onFocus={(e) => e.currentTarget.select()}
                          className="flex-1 min-w-0 px-2 py-1 text-[10.5px] font-mono-tabular bg-zinc-900 border border-white/15 rounded text-zinc-200"
                        />
                        <button
                          type="button"
                          onClick={() => onCopyCallInvite?.(selectedInput.id)}
                          title="Copy invite link"
                          className="px-2 py-1 text-[10.5px] rounded bg-studio-sec/85 hover:bg-studio-sec-hover text-white border border-studio-pri/50 flex items-center gap-1 shrink-0"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <a
                          href={inviteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 hover:text-white border border-white/12 text-[10.5px] flex items-center justify-center gap-1 transition-colors"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Open Guest</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => onReconnectCallGuest?.(selectedInput.id)}
                          title="Reconnect current guest using the same link"
                          className="px-2 py-1 rounded bg-zinc-900 hover:bg-studio-sec/80 text-zinc-200 hover:text-white border border-white/12 text-[10.5px] flex items-center gap-1 transition-colors"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Reconnect</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRegenerateCallLink?.(selectedInput.id)}
                          title="Generate a brand new invite link (disconnects current guest)"
                          className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-white/12 text-[10.5px] flex items-center gap-1 transition-colors"
                        >
                          <span>New Link</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRegenerateCallLink?.(selectedInput.id)}
                      className="w-full py-1.5 px-2.5 rounded bg-studio-sec/85 hover:bg-studio-sec-hover text-white border border-studio-pri/50 text-[11px] font-medium"
                    >
                      Generate Guest Invite Link
                    </button>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.08]">
                    <label className="flex items-center gap-1.5 text-[10.5px] text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={returnFeedOn}
                        onChange={() => onToggleCallReturnFeed?.(selectedInput.id)}
                        className="accent-studio-pri w-3.5 h-3.5"
                      />
                      <span>Send Program Return Feed</span>
                    </label>
                    {isLiveOrConn && (
                      <button
                        type="button"
                        onClick={() => onKickCallGuest?.(selectedInput.id)}
                        className="px-2 py-0.5 rounded bg-rose-700/80 hover:bg-rose-600 text-white border border-rose-400/50 text-[10px] font-medium flex items-center gap-1"
                      >
                        <UserX className="w-3 h-3" />
                        <span>Kick</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            {selectedInput.type === 'ndi_sim' && (
              <div className="p-2.5 bg-zinc-950/85 border border-studio-pri/35 rounded-lg space-y-2">
                <div className="text-[11px] text-studio-pri-hi flex items-center gap-1">
                  <Network className="w-3 h-3" /> Live NDI / LAN Stream Channel
                </div>
                <select
                  value={selectedInput.ndiChannelName || ''}
                  onChange={(e) =>
                    onUpdateInput(selectedInput.id, (c) => ({
                      ...c,
                      ndiChannelName: e.target.value || undefined,
                    }))
                  }
                  className="w-full px-2 py-1.5 text-[11px] bg-zinc-900 border border-white/15 rounded text-zinc-100 focus:outline-none focus:border-studio-pri"
                >
                  <option value="">Auto-detect first active NDI channel</option>
                  {ndiInputReceiver.getDiscoveredChannels().map((ch) => (
                    <option key={ch.channelId} value={ch.name || ch.channelId}>
                      {ch.name || ch.channelId} ({ch.width}x{ch.height}@{ch.fps})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={selectedInput.ndiChannelName || ''}
                  onChange={(e) =>
                    onUpdateInput(selectedInput.id, (c) => ({
                      ...c,
                      ndiChannelName: e.target.value,
                    }))
                  }
                  placeholder="Or type exact NDI channel name..."
                  className="w-full px-2 py-1 text-[11px] bg-zinc-900 border border-white/10 rounded text-white focus:outline-none focus:border-studio-pri"
                />
              </div>
            )}

            {selectedInput.type === 'delay' && (
              <div className="p-2.5 bg-zinc-950/85 border border-studio-pri/35 rounded-lg space-y-2">
                <div className="text-[11px] text-studio-pri-hi flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Rolling Frame Buffer Delay
                </div>
                <select
                  value={selectedInput.delaySourceId || ''}
                  onChange={(e) =>
                    onUpdateInput(selectedInput.id, (c) => ({
                      ...c,
                      delaySourceId: e.target.value || undefined,
                    }))
                  }
                  className="w-full px-2 py-1.5 text-[11px] bg-zinc-900 border border-white/15 rounded text-zinc-100 focus:outline-none focus:border-studio-pri"
                >
                  <option value="">-- Select Source Input --</option>
                  {inputs
                    .filter((other) => other.id !== selectedInput.id && other.type !== 'delay')
                    .map((other) => (
                      <option key={other.id} value={other.id}>
                        {other.number}. {other.name}
                      </option>
                    ))}
                </select>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-zinc-300">Delay Time</span>
                    <span className="font-mono-tabular text-studio-pri-hi">
                      {selectedInput.delaySeconds ?? 3}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={15}
                    step={1}
                    value={selectedInput.delaySeconds ?? 3}
                    onChange={(e) => {
                      const sec = parseInt(e.target.value, 10);
                      onUpdateInput(selectedInput.id, (c) => ({ ...c, delaySeconds: sec }));
                    }}
                    className="studio-slider w-full"
                  />
                </div>
              </div>
            )}

            {selectedInput.type === 'video' && (
              <div className="p-2.5 bg-zinc-950/85 border border-white/[0.08] rounded-lg space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-studio-pri-hi flex items-center gap-1">
                    <Captions className="w-3 h-3" /> Subtitle Style (Shadow-Only)
                  </span>
                  <input
                    type="color"
                    value={selectedInput.subtitleStyle?.textColor || '#FFFFFF'}
                    onChange={(e) =>
                      onUpdateInput(selectedInput.id, (c) => ({
                        ...c,
                        subtitleStyle: { ...(c.subtitleStyle || {}), textColor: e.target.value },
                      }))
                    }
                    title="Subtitle Text Color"
                    className="w-6 h-5 bg-transparent border-0 cursor-pointer"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-0.5">
                    <div className="flex justify-between text-[9.5px] text-zinc-400">
                      <span>Size</span>
                      <span className="font-mono-tabular text-studio-pri-hi">
                        {Math.round((selectedInput.subtitleStyle?.sizeScale ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.7}
                      max={1.5}
                      step={0.05}
                      value={selectedInput.subtitleStyle?.sizeScale ?? 1}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        onUpdateInput(selectedInput.id, (c) => ({
                          ...c,
                          subtitleStyle: { ...(c.subtitleStyle || {}), sizeScale: v },
                        }));
                      }}
                      className="studio-slider w-full"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <div className="flex justify-between text-[9.5px] text-zinc-400">
                      <span>Margin</span>
                      <span className="font-mono-tabular text-studio-pri-hi">
                        {(selectedInput.subtitleStyle?.bottomOffsetPct ?? 5.5).toFixed(1)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={20}
                      step={0.5}
                      value={selectedInput.subtitleStyle?.bottomOffsetPct ?? 5.5}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        onUpdateInput(selectedInput.id, (c) => ({
                          ...c,
                          subtitleStyle: { ...(c.subtitleStyle || {}), bottomOffsetPct: v },
                        }));
                      }}
                      className="studio-slider w-full"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <div className="flex justify-between text-[9.5px] text-zinc-400">
                      <span>Shadow</span>
                      <span className="font-mono-tabular text-studio-pri-hi">
                        {Math.round((selectedInput.subtitleStyle?.shadowStrength ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.3}
                      max={2.0}
                      step={0.1}
                      value={selectedInput.subtitleStyle?.shadowStrength ?? 1}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        onUpdateInput(selectedInput.id, (c) => ({
                          ...c,
                          subtitleStyle: { ...(c.subtitleStyle || {}), shadowStrength: v },
                        }));
                      }}
                      className="studio-slider w-full"
                    />
                  </label>
                </div>
              </div>
            )}

            {colorSubTab === 'chroma' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-200">Real-Time Chroma Keyer</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateInput(selectedInput.id, (c) => ({
                        ...c,
                        chromaKey: { ...c.chromaKey, enabled: !c.chromaKey.enabled },
                      }))
                    }
                    className={`px-3 py-1 text-xs rounded-lg border transition-all ${
                      selectedInput.chromaKey.enabled
                        ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                        : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                    }`}
                  >
                    {selectedInput.chromaKey.enabled ? 'Keyer Enabled' : 'Enable Keyer'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 p-2.5 bg-zinc-950/80 border border-white/[0.07] rounded-lg">
                  <label className="text-xs text-zinc-300">Key Color</label>
                  <div className="flex items-center gap-1.5">
                    {onToggleEyedropper && (
                      <button
                        type="button"
                        onClick={onToggleEyedropper}
                        title="Pick color directly from Preview Monitor"
                        className={`px-2 py-1 text-[11px] rounded border flex items-center gap-1 transition-all ${
                          eyedropperActive
                            ? 'bg-studio-sec/85 text-white border-studio-pri/70 ring-1 ring-studio-pri/50'
                            : 'bg-zinc-900 text-zinc-200 border-white/10 hover:bg-studio-sec/70 hover:border-studio-pri/45 hover:text-white'
                        }`}
                      >
                        <Pipette className="w-3 h-3 text-studio-pri-hi" />
                        <span>{eyedropperActive ? 'Picking...' : 'Pick Color'}</span>
                      </button>
                    )}
                    {['#17B94B', '#00FF00', '#0047AB'].map((presetHex) => (
                      <button
                        key={presetHex}
                        type="button"
                        onClick={() =>
                          onUpdateInput(selectedInput.id, (c) => ({
                            ...c,
                            chromaKey: { ...c.chromaKey, color: presetHex },
                          }))
                        }
                        style={{ backgroundColor: presetHex }}
                        className="w-5 h-5 rounded border border-white/30 hover:scale-110 transition-transform"
                        title={`Set key color ${presetHex}`}
                      />
                    ))}
                    <input
                      type="color"
                      value={selectedInput.chromaKey.color}
                      onChange={(e) =>
                        onUpdateInput(selectedInput.id, (c) => ({
                          ...c,
                          chromaKey: { ...c.chromaKey, color: e.target.value },
                        }))
                      }
                      className="w-7 h-6 bg-transparent border-0 cursor-pointer"
                    />
                  </div>
                </div>

                {[
                  { key: 'similarity', label: 'Color Tolerance', min: 5, max: 95 },
                  { key: 'smoothness', label: 'Edge Feather / Smooth', min: 1, max: 100 },
                  { key: 'spill', label: 'Spill Suppression', min: 0, max: 100 },
                ].map((ctrl) => {
                  const val = selectedInput.chromaKey[ctrl.key as 'similarity' | 'smoothness' | 'spill'];
                  return (
                    <div key={ctrl.key} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-zinc-300">{ctrl.label}</span>
                        <span className="font-mono-tabular text-studio-pri-hi">{val}%</span>
                      </div>
                      <input
                        type="range"
                        min={ctrl.min}
                        max={ctrl.max}
                        value={val}
                        onChange={(e) => {
                          const n = parseInt(e.target.value, 10);
                          onUpdateInput(selectedInput.id, (c) => ({
                            ...c,
                            chromaKey: { ...c.chromaKey, [ctrl.key]: n },
                          }));
                        }}
                        className="studio-slider w-full"
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {colorSubTab === 'color' && (
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-zinc-200">Color Grading & Proc Amp</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateInput(selectedInput.id, (c) => ({
                        ...c,
                        colorCorrection: { brightness: 0, contrast: 0, saturation: 0, hue: 0 },
                      }))
                    }
                    className="px-2.5 py-1 text-[11px] text-zinc-300 hover:text-white bg-zinc-900 border border-white/10 rounded-md flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                </div>

                {[
                  { key: 'brightness', label: 'Brightness', min: -50, max: 50 },
                  { key: 'contrast', label: 'Contrast', min: -50, max: 50 },
                  { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
                  { key: 'hue', label: 'Hue Shift (°)', min: -180, max: 180 },
                ].map((ctrl) => {
                  const val =
                    selectedInput.colorCorrection[
                      ctrl.key as 'brightness' | 'contrast' | 'saturation' | 'hue'
                    ];
                  return (
                    <div key={ctrl.key} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-zinc-300">{ctrl.label}</span>
                        <span className="font-mono-tabular text-studio-pri-hi">{val}</span>
                      </div>
                      <input
                        type="range"
                        min={ctrl.min}
                        max={ctrl.max}
                        value={val}
                        onChange={(e) => {
                          const n = parseInt(e.target.value, 10);
                          onUpdateInput(selectedInput.id, (c) => ({
                            ...c,
                            colorCorrection: { ...c.colorCorrection, [ctrl.key]: n },
                          }));
                        }}
                        className="studio-slider w-full"
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {colorSubTab === 'ptz' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {selectedInput.ptz.presets.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() =>
                          onUpdateInput(selectedInput.id, (c) => ({
                            ...c,
                            ptz: { ...c.ptz, zoom: p.zoom, panX: p.panX, panY: p.panY },
                          }))
                        }
                        className="px-2.5 py-1 text-[11px] bg-zinc-900 hover:bg-studio-sec/70 hover:backdrop-blur-md text-zinc-200 hover:text-white border border-white/10 hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] rounded-md transition-all"
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateInput(selectedInput.id, (c) => ({
                        ...c,
                        ptz: { ...c.ptz, flipH: !c.ptz.flipH },
                      }))
                    }
                    className={`px-2.5 py-1 text-[11px] rounded-md border flex items-center gap-1 transition-all ${
                      selectedInput.ptz.flipH
                        ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                        : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                    }`}
                  >
                    <FlipHorizontal className="w-3 h-3" />
                    Mirror
                  </button>
                </div>

                {[
                  { key: 'zoom', label: 'Optical / Digital Zoom', min: 1, max: 3, step: 0.05 },
                  { key: 'panX', label: 'Pan X', min: -50, max: 50, step: 1 },
                  { key: 'panY', label: 'Tilt / Pan Y', min: -50, max: 50, step: 1 },
                  { key: 'cropLeft', label: 'Crop Left %', min: 0, max: 40, step: 1 },
                  { key: 'cropRight', label: 'Crop Right %', min: 0, max: 40, step: 1 },
                ].map((ctrl) => {
                  const val = selectedInput.ptz[
                    ctrl.key as 'zoom' | 'panX' | 'panY' | 'cropLeft' | 'cropRight'
                  ];
                  return (
                    <div key={ctrl.key} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-zinc-300">{ctrl.label}</span>
                        <span className="font-mono-tabular text-studio-pri-hi">
                          {ctrl.key === 'zoom' ? `${val.toFixed(2)}x` : val}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={ctrl.min}
                        max={ctrl.max}
                        step={ctrl.step}
                        value={val}
                        onChange={(e) => {
                          const n = parseFloat(e.target.value);
                          onUpdateInput(selectedInput.id, (c) => ({
                            ...c,
                            ptz: { ...c.ptz, [ctrl.key]: n },
                          }));
                        }}
                        className="studio-slider w-full"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* OVERLAYS & LIVE TITLES TAB (1-8) */}
        {activeTab === 'overlays' && (
          <div className="space-y-3">
            <div className="space-y-2">
              {overlays.map((ovl) => (
                <div
                  key={ovl.channel}
                  className="p-2.5 bg-zinc-950/75 border border-white/[0.06] rounded-lg space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-white">Overlay Channel {ovl.channel}</span>
                    <button
                      type="button"
                      onClick={() => onToggleOverlay(ovl.channel)}
                      className={`px-2.5 py-0.5 text-[11px] font-mono-tabular rounded-md border transition-all ${
                        ovl.active
                          ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                          : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                      }`}
                    >
                      {ovl.active ? 'ON AIR' : 'OFF'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={ovl.inputId ?? ''}
                      onChange={(e) =>
                        onUpdateOverlay(ovl.channel, { inputId: e.target.value || null })
                      }
                      className="px-2 py-1.5 text-[11px] bg-zinc-900 border border-white/10 rounded-md text-zinc-100 focus:outline-none focus:border-studio-pri"
                    >
                      <option value="">-- Unassigned --</option>
                      {inputs.map((inp) => (
                        <option key={inp.id} value={inp.id}>
                          {inp.number}. {inp.name}
                        </option>
                      ))}
                    </select>

                    <select
                      value={ovl.placement}
                      onChange={(e) =>
                        onUpdateOverlay(ovl.channel, {
                          placement: e.target.value as OverlayPlacement,
                        })
                      }
                      className="px-2 py-1.5 text-[11px] bg-zinc-900 border border-white/10 rounded-md text-zinc-100 focus:outline-none focus:border-studio-pri"
                    >
                      <option value="fullscreen">Full / Alpha Overlay</option>
                      <option value="pip-tr">PiP Top-Right</option>
                      <option value="pip-tl">PiP Top-Left</option>
                      <option value="pip-br">PiP Bottom-Right</option>
                      <option value="pip-bl">PiP Bottom-Left</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>

            {selectedInput?.type === 'title' && selectedInput.titleConfig && (
              <div className="p-3 bg-studio-bg/90 border border-studio-pri/35 rounded-lg space-y-2">
                <div className="text-xs text-studio-pri-hi">
                  Live Title Data: {selectedInput.name}
                </div>
                <input
                  type="text"
                  value={selectedInput.titleConfig.headline}
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateInput(selectedInput.id, (c) => {
                      if (!c.titleConfig) return c;
                      const layers = c.titleConfig.gtLayers;
                      let updatedLayers = layers;
                      if (c.titleConfig.gtMode && Array.isArray(layers)) {
                        const targetId =
                          layers.find((l) => l.dataFieldKey === 'headline')?.id ??
                          layers.find((l) => l.type === 'text')?.id;
                        if (targetId) {
                          updatedLayers = layers.map((l) =>
                            l.id === targetId ? { ...l, text: val } : l
                          );
                        }
                      }
                      return {
                        ...c,
                        titleConfig: { ...c.titleConfig, headline: val, gtLayers: updatedLayers },
                      };
                    });
                  }}
                  placeholder="Headline"
                  className="w-full px-2.5 py-1.5 text-xs bg-zinc-900 border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri"
                />
                <input
                  type="text"
                  value={selectedInput.titleConfig.subtitle}
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateInput(selectedInput.id, (c) => {
                      if (!c.titleConfig) return c;
                      const layers = c.titleConfig.gtLayers;
                      let updatedLayers = layers;
                      if (c.titleConfig.gtMode && Array.isArray(layers)) {
                        const targetId =
                          layers.find(
                            (l) => l.dataFieldKey === 'subtitle' || l.dataFieldKey === 'ticker'
                          )?.id ??
                          layers.find((l) => l.type === 'ticker')?.id ??
                          layers.filter((l) => l.type === 'text')[1]?.id;
                        if (targetId) {
                          updatedLayers = layers.map((l) =>
                            l.id === targetId ? { ...l, text: val } : l
                          );
                        }
                      }
                      return {
                        ...c,
                        titleConfig: { ...c.titleConfig, subtitle: val, gtLayers: updatedLayers },
                      };
                    });
                  }}
                  placeholder="Subtitle / Ticker text"
                  className="w-full px-2.5 py-1.5 text-xs bg-zinc-900 border border-white/10 rounded-md text-white focus:outline-none focus:border-studio-pri"
                />

                {selectedInput.titleConfig.template === 'scoreboard' && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="flex items-center justify-between bg-zinc-900 px-2 py-1.5 rounded-md border border-white/10">
                      <span className="text-[11px] font-mono-tabular text-zinc-200">
                        {selectedInput.titleConfig.homeTeam}: {selectedInput.titleConfig.homeScore}
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateInput(selectedInput.id, (c) => ({
                              ...c,
                              titleConfig: c.titleConfig
                                ? {
                                    ...c.titleConfig,
                                    homeScore: Math.max(0, (c.titleConfig.homeScore ?? 0) - 1),
                                  }
                                : undefined,
                            }))
                          }
                          className="px-1.5 text-xs bg-zinc-800 rounded text-zinc-200"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateInput(selectedInput.id, (c) => ({
                              ...c,
                              titleConfig: c.titleConfig
                                ? {
                                    ...c.titleConfig,
                                    homeScore: (c.titleConfig.homeScore ?? 0) + 1,
                                  }
                                : undefined,
                            }))
                          }
                          className="px-1.5 text-xs bg-[#7C3AED] hover:bg-studio-pri hover:text-white rounded text-white transition-colors"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between bg-zinc-900 px-2 py-1.5 rounded-md border border-white/10">
                      <span className="text-[11px] font-mono-tabular text-zinc-200">
                        {selectedInput.titleConfig.awayTeam}: {selectedInput.titleConfig.awayScore}
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateInput(selectedInput.id, (c) => ({
                              ...c,
                              titleConfig: c.titleConfig
                                ? {
                                    ...c.titleConfig,
                                    awayScore: Math.max(0, (c.titleConfig.awayScore ?? 0) - 1),
                                  }
                                : undefined,
                            }))
                          }
                          className="px-1.5 text-xs bg-zinc-800 rounded text-zinc-200"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateInput(selectedInput.id, (c) => ({
                              ...c,
                              titleConfig: c.titleConfig
                                ? {
                                    ...c.titleConfig,
                                    awayScore: (c.titleConfig.awayScore ?? 0) + 1,
                                  }
                                : undefined,
                            }))
                          }
                          className="px-1.5 text-xs bg-[#7C3AED] hover:bg-studio-pri hover:text-white rounded text-white transition-colors"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* MULTIVIEW LAYERS TAB */}
        {activeTab === 'layers' && (
          <div className="space-y-3">
            {selectedInput?.type === 'multiview' && selectedInput.virtualSetConfig ? (() => {
              const vs = selectedInput.virtualSetConfig;
              const patchVs = (patch: Partial<VirtualSetConfig>) => {
                onUpdateInput(selectedInput.id, (c) =>
                  c.virtualSetConfig
                    ? { ...c, virtualSetConfig: { ...c.virtualSetConfig, ...patch } }
                    : c
                );
              };
              const otherInputs = inputs.filter((o) => o.id !== selectedInput.id);
              return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white truncate">
                      {selectedInput.name}
                    </span>
                    <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-studio-sec/70 text-white border border-studio-pri/50">
                      VIRTUAL SET
                    </span>
                  </div>

                  <div>
                    <label className="block text-[10.5px] text-zinc-400 mb-1">Studio Set Preset</label>
                    <select
                      value={vs.presetId}
                      onChange={(e) => {
                        const nextId = e.target.value as VirtualSetPresetId;
                        const meta = VIRTUAL_SET_PRESETS.find((p) => p.id === nextId);
                        patchVs({
                          presetId: nextId,
                          ...(meta
                            ? {
                                accentColor: meta.defaultAccent,
                                wallTint: meta.defaultWallTint,
                                deskColor: meta.defaultDeskColor,
                              }
                            : {}),
                        });
                      }}
                      className="w-full px-2.5 py-1.5 text-[11px] bg-zinc-900 border border-white/10 rounded-md text-zinc-100"
                    >
                      {VIRTUAL_SET_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[10.5px] text-zinc-400">Virtual Camera Angles</div>
                    <div className="grid grid-cols-3 gap-1">
                      {(Object.keys(VIRTUAL_SET_CAMERA_PRESETS) as VirtualSetCameraPreset[]).map((camKey) => {
                        const cam = VIRTUAL_SET_CAMERA_PRESETS[camKey];
                        return (
                          <button
                            key={camKey}
                            type="button"
                            onClick={() =>
                              patchVs({
                                cameraPreset: camKey,
                                zoom: cam.zoom,
                                panX: cam.panX,
                                panY: cam.panY,
                              })
                            }
                            className={`px-2 py-1 text-[10.5px] rounded border transition-all ${
                              vs.cameraPreset === camKey
                                ? 'bg-studio-sec text-white border-studio-pri'
                                : 'bg-zinc-900 text-zinc-300 border-white/10 hover:text-white'
                            }`}
                          >
                            {cam.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="p-2.5 bg-zinc-950/75 border border-white/[0.06] rounded-lg space-y-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-300">Zoom</span>
                      <span className="font-mono-tabular text-zinc-400">{vs.zoom.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={2.2}
                      step={0.02}
                      value={vs.zoom}
                      onChange={(e) => patchVs({ zoom: Number(e.target.value) })}
                      className="w-full accent-studio-pri"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-300">Pan X / Y</span>
                      <span className="font-mono-tabular text-zinc-400">
                        {vs.panX.toFixed(2)} / {vs.panY.toFixed(2)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.02}
                        value={vs.panX}
                        onChange={(e) => patchVs({ panX: Number(e.target.value) })}
                        className="w-full accent-studio-pri"
                      />
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.02}
                        value={vs.panY}
                        onChange={(e) => patchVs({ panY: Number(e.target.value) })}
                        className="w-full accent-studio-pri"
                      />
                    </div>
                  </div>

                  <div className="p-2.5 bg-zinc-950/75 border border-white/[0.06] rounded-lg space-y-2 text-[11px]">
                    <div className="text-[10.5px] font-semibold text-zinc-300">Live Input Slots</div>
                    {(
                      [
                        { label: 'Talent A', key: 'talentAInputId' as const },
                        { label: 'Talent B', key: 'talentBInputId' as const },
                        { label: 'LED Screen', key: 'screenInputId' as const },
                        { label: 'Background', key: 'backgroundInputId' as const },
                      ]
                    ).map((slot) => (
                      <div key={slot.key} className="grid grid-cols-[72px_1fr] items-center gap-2">
                        <span className="text-zinc-400">{slot.label}</span>
                        <select
                          value={vs[slot.key] ?? ''}
                          onChange={(e) => patchVs({ [slot.key]: e.target.value || null })}
                          className="w-full px-2 py-1 text-[11px] bg-zinc-900 border border-white/10 rounded text-zinc-100"
                        >
                          <option value="">-- Default --</option>
                          {otherInputs.map((other) => (
                            <option key={other.id} value={other.id}>
                              {other.number}. {other.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>

                  <div className="p-2.5 bg-zinc-950/75 border border-white/[0.06] rounded-lg space-y-2 text-[11px]">
                    <div className="grid grid-cols-3 gap-2">
                      <label className="space-y-1 text-center text-[10px] text-zinc-400">
                        <span className="block">Accent</span>
                        <input
                          type="color"
                          value={vs.accentColor}
                          onChange={(e) => patchVs({ accentColor: e.target.value })}
                          className="w-full h-7 bg-zinc-900 border border-white/10 rounded cursor-pointer"
                        />
                      </label>
                      <label className="space-y-1 text-center text-[10px] text-zinc-400">
                        <span className="block">Wall</span>
                        <input
                          type="color"
                          value={vs.wallTint}
                          onChange={(e) => patchVs({ wallTint: e.target.value })}
                          className="w-full h-7 bg-zinc-900 border border-white/10 rounded cursor-pointer"
                        />
                      </label>
                      <label className="space-y-1 text-center text-[10px] text-zinc-400">
                        <span className="block">Desk</span>
                        <input
                          type="color"
                          value={vs.deskColor}
                          onChange={(e) => patchVs({ deskColor: e.target.value })}
                          className="w-full h-7 bg-zinc-900 border border-white/10 rounded cursor-pointer"
                        />
                      </label>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-zinc-300">Floor Reflection</span>
                      <span className="font-mono-tabular text-zinc-400">
                        {Math.round(vs.reflectionIntensity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={vs.reflectionIntensity}
                      onChange={(e) => patchVs({ reflectionIntensity: Number(e.target.value) })}
                      className="w-full accent-studio-pri"
                    />
                    <div className="flex items-center gap-4 pt-1">
                      <label className="inline-flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={vs.showDesk}
                          onChange={(e) => patchVs({ showDesk: e.target.checked })}
                          className="accent-studio-pri"
                        />
                        <span>Show Desk</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={vs.showLights}
                          onChange={(e) => patchVs({ showLights: e.target.checked })}
                          className="accent-studio-pri"
                        />
                        <span>Stage Lights</span>
                      </label>
                    </div>
                  </div>
                </div>
              );
            })() : selectedInput?.type === 'multiview' && selectedInput.multiViewLayers ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-white truncate">{selectedInput.name}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { id: '2box', label: '2-Box Split' },
                    { id: 'pip', label: 'Corner PiP' },
                    { id: 'presenter', label: 'Keyed Presenter' },
                    { id: 'quad', label: 'Quad 4-Up' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        applyMultiViewLayout(
                          selectedInput,
                          p.id as '2box' | 'pip' | 'quad' | 'presenter'
                        )
                      }
                      className="px-2.5 py-1.5 text-[11px] bg-zinc-900 hover:bg-studio-sec/70 hover:backdrop-blur-md text-zinc-200 hover:text-white border border-white/10 hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] rounded-lg transition-all"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  {selectedInput.multiViewLayers.map((layer, idx) => (
                    <div
                      key={layer.id}
                      className="p-2.5 bg-zinc-950/75 border border-white/[0.06] rounded-lg space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono-tabular text-zinc-300">
                          Layer {idx + 1}
                        </span>
                        <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={layer.visible}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              onUpdateInput(selectedInput.id, (c) => ({
                                ...c,
                                multiViewLayers: c.multiViewLayers?.map((l, i) =>
                                  i === idx ? { ...l, visible: checked } : l
                                ),
                              }));
                            }}
                          />
                          Visible
                        </label>
                      </div>

                      <select
                        value={layer.inputId ?? ''}
                        onChange={(e) => {
                          const val = e.target.value || null;
                          onUpdateInput(selectedInput.id, (c) => ({
                            ...c,
                            multiViewLayers: c.multiViewLayers?.map((l, i) =>
                              i === idx ? { ...l, inputId: val } : l
                            ),
                          }));
                        }}
                        className="w-full px-2.5 py-1.5 text-[11px] bg-zinc-900 border border-white/10 rounded-md text-zinc-100 focus:outline-none focus:border-studio-pri"
                      >
                        <option value="">-- Empty Layer --</option>
                        {inputs
                          .filter((other) => other.id !== selectedInput.id)
                          .map((other) => (
                            <option key={other.id} value={other.id}>
                              {other.number}. {other.name}
                            </option>
                          ))}
                      </select>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="p-5 bg-zinc-950/75 border border-white/[0.07] rounded-lg text-center space-y-2">
                <Sliders className="w-5 h-5 text-studio-pri mx-auto" />
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Select a <span className="text-white">MultiView</span> input (such as{' '}
                  <span className="text-studio-pri-hi">8. MVIEW · Split 2-Box</span>) to edit its composite layers, or add a new MultiView scene.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
        </>
      )}
    </aside>
  );
};
