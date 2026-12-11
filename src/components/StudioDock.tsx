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
} from 'lucide-react';
import {
  AudioMasterSettings,
  BroadcastInput,
  DuckRole,
  MultiViewLayer,
  OverlayChannelNumber,
  OverlayChannelState,
  OverlayPlacement,
} from '../types/broadcast';
import { inputHasAudio } from '../data/initialStudio';

export type DockTab = 'mixer' | 'color' | 'overlays' | 'layers';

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
  duckingActive?: boolean;
  limiterReductionDb?: number;
  onClearAllPfl?: () => void;
  eyedropperActive?: boolean;
  onToggleEyedropper?: () => void;
}

function gainToDb(v: number): string {
  if (v <= 0.005) return '-∞ dB';
  const db = 20 * Math.log10(v);
  return `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

const DOCK_TABS: { id: DockTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'mixer', label: 'Audio Mixer', icon: Volume2 },
  { id: 'color', label: 'Color & Key', icon: Sparkles },
  { id: 'overlays', label: 'Overlays & Titles', icon: Layers },
  { id: 'layers', label: 'MultiView', icon: LayoutGrid },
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
  duckingActive = false,
  limiterReductionDb = 0,
  onClearAllPfl,
  eyedropperActive = false,
  onToggleEyedropper,
}) => {
  const [colorSubTab, setColorSubTab] = useState<'color' | 'chroma' | 'ptz'>('chroma');
  const activePflCount = inputs.filter((i) => inputHasAudio(i) && Boolean(i.audio.pfl)).length;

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

  return (
    <>
      {/* Stationary Right-Side Edge Rail (keeps InputRack width fixed so nothing pushes left) */}
      <aside className="flex lg:flex-col items-center justify-between lg:justify-start gap-1.5 bg-zinc-900/75 backdrop-blur-md border border-white/[0.09] rounded-lg p-1 lg:w-11 shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_10px_28px_rgba(0,0,0,0.5)]">
        <button
          type="button"
          onClick={onToggleOpen}
          title={isOpen ? 'Hide Panel to Right' : 'Open Audio Mixer & Studio Tools'}
          aria-label={isOpen ? 'Hide Panel to Right' : 'Open Audio Mixer & Studio Tools'}
          className="w-8 h-8 rounded-md bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border border-[#4B85EA]/50 flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)] transition-all duration-150 shrink-0"
        >
          {isOpen ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>

        <div className="flex lg:flex-col items-center gap-1 overflow-x-auto">
          {DOCK_TABS.map((tab) => {
            const Icon = tab.icon;
            const isTabActive = isOpen && activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onOpenWithTab(tab.id)}
                title={tab.label}
                aria-label={tab.label}
                className={`w-8 h-8 rounded-md border flex items-center justify-center transition-all shrink-0 ${
                  isTabActive
                    ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                    : 'bg-[#07090D]/80 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-zinc-300 hover:text-white border-white/[0.07]'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
        </div>
      </aside>

      {/* Overlay Drawer sliding out from Right to Left ON TOP of inputs */}
      <aside
        aria-hidden={!isOpen}
        className={`absolute top-0.5 right-1 bottom-1 z-30 w-[calc(100%-0.5rem)] sm:w-[440px] lg:w-[480px] flex flex-col bg-[#0D0F14]/95 backdrop-blur-xl border border-white/15 rounded-lg overflow-hidden shadow-2xl shadow-black/85 transition-all duration-200 ease-out ${
          isOpen
            ? 'translate-x-0 opacity-100 pointer-events-auto'
            : 'translate-x-full opacity-0 pointer-events-none'
        }`}
      >
        {/* Segmented Dock Tab Bar + Right Collapse Arrow */}
        <div className="p-2 bg-[#12151C]/95 border-b border-white/[0.08] flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleOpen}
            title="Hide Panel to Right"
            aria-label="Hide Panel to Right"
            className="w-8 h-8 rounded-lg bg-zinc-950/80 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-zinc-300 hover:text-white border border-white/[0.08] flex items-center justify-center transition-all shrink-0"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

        <div className="flex-1 flex items-center gap-1 p-1 bg-zinc-950/80 border border-white/[0.06] rounded-lg overflow-x-auto">
          {DOCK_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 px-2 py-1.5 text-[11px] rounded-md border flex items-center justify-center gap-1 transition-all duration-150 whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                    : 'border-transparent text-zinc-400 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dock Content */}
      <div className="p-3 overflow-y-auto flex-1 min-h-0">
        {/* AUDIO MIXER TAB */}
        {activeTab === 'mixer' && (
          <div className="flex flex-col gap-3">
            {/* Master Bus + Limiter / Auto-Duck / PFL Headphone Cue */}
            <div className="p-3 bg-[#07090D]/90 border border-white/10 rounded-lg space-y-2.5 shadow-inner">
              <div className="flex items-center gap-3">
                <div className="min-w-[84px]">
                  <div className="text-[11px] tracking-wide text-white">MASTER BUS</div>
                  <div className="text-[11px] font-mono-tabular text-[#74ACFF]">
                    {masterMuted ? 'MUTED' : gainToDb(masterVolume)}
                  </div>
                </div>

                <div className="flex-1 flex flex-col gap-1.5">
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.01}
                    value={masterVolume}
                    onChange={(e) => onMasterVolumeChange(parseFloat(e.target.value))}
                    className="studio-slider w-full"
                  />
                  <div className="h-2.5 bg-zinc-900 rounded overflow-hidden flex flex-col gap-px p-0.5 border border-white/[0.06]">
                    <div
                      style={{ width: `${Math.min(100, masterLevels.left * 100)}%` }}
                      className="h-full bg-gradient-to-r from-emerald-500 via-amber-400 to-red-500 transition-[width] duration-75 rounded-xs"
                    />
                    <div
                      style={{ width: `${Math.min(100, masterLevels.right * 100)}%` }}
                      className="h-full bg-gradient-to-r from-emerald-500 via-amber-400 to-red-500 transition-[width] duration-75 rounded-xs"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onToggleMasterMute}
                  className={`px-2.5 py-2 text-xs rounded-lg border transition-all duration-150 ${
                    masterMuted
                      ? 'bg-[#14326B]/80 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/55'
                      : 'bg-zinc-900 text-zinc-200 border-white/10 hover:bg-[#14326B]/70 hover:border-[#4B85EA]/45 hover:text-white'
                  }`}
                >
                  {masterMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              </div>

              {/* Limiter + Auto-Ducking Bar */}
              <div className="pt-2 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAudioMasterSettings({
                        limiterEnabled: !audioMasterSettings.limiterEnabled,
                      })
                    }
                    title="Master Bus Peak Limiter (-2 dBFS ceiling)"
                    className={`px-2 py-0.5 text-[10px] font-mono-tabular rounded border transition-all ${
                      audioMasterSettings.limiterEnabled
                        ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 text-white border-[#4B85EA]/50'
                        : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                    }`}
                  >
                    LIM {audioMasterSettings.limiterEnabled ? 'ON' : 'OFF'}
                  </button>
                  {audioMasterSettings.limiterEnabled && (
                    <span className="text-[10px] font-mono-tabular text-zinc-400">
                      GR {limiterReductionDb.toFixed(1)} dB
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAudioMasterSettings({
                        duckingEnabled: !audioMasterSettings.duckingEnabled,
                      })
                    }
                    title="Sidechain Auto-Ducking (TRIG ducks BED channels)"
                    className={`px-2 py-0.5 text-[10px] font-mono-tabular rounded border transition-all ${
                      duckingActive
                        ? 'bg-amber-600/85 text-white border-amber-400/70 shadow-sm'
                        : audioMasterSettings.duckingEnabled
                        ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 text-white border-[#4B85EA]/50'
                        : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                    }`}
                  >
                    {duckingActive
                      ? 'DUCKING'
                      : audioMasterSettings.duckingEnabled
                      ? 'DUCK ON'
                      : 'DUCK OFF'}
                  </button>
                  {audioMasterSettings.duckingEnabled &&
                    [-6, -12, -18].map((db) => (
                      <button
                        key={db}
                        type="button"
                        onClick={() => onUpdateAudioMasterSettings({ duckingDepthDb: db })}
                        className={`px-1.5 py-0.5 text-[9.5px] font-mono-tabular rounded border transition-all ${
                          audioMasterSettings.duckingDepthDb === db
                            ? 'bg-[#14326B]/75 text-white border-[#4B85EA]/50'
                            : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                        }`}
                      >
                        {db}dB
                      </button>
                    ))}
                </div>
              </div>

              {/* Isolated PFL Headphone Cue Bus */}
              <div className="pt-2 border-t border-white/[0.07] flex items-center gap-2">
                <div className="flex items-center gap-1 text-[10px] font-mono-tabular text-zinc-300 shrink-0">
                  <Headphones className="w-3 h-3 text-[#74ACFF]" />
                  <span>CUE</span>
                  <span className="text-[#74ACFF]">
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
                    className="px-1.5 py-0.5 text-[9.5px] font-mono-tabular rounded border bg-zinc-900 text-zinc-300 border-white/10 hover:bg-[#14326B]/70 hover:text-white disabled:opacity-40 transition-all shrink-0"
                  >
                    Clear ({activePflCount})
                  </button>
                )}
              </div>
            </div>

            {/* Per-Input Strips (only inputs containing audio) */}
            <div className="space-y-1.5">
              {inputs.filter(inputHasAudio).map((inp) => {
                const level = channelLevels[inp.id] ?? 0;
                const isProgram = inp.id === programId;
                const afvSilenced = inp.audio.afv && !isProgram;
                const duckRole = inp.audio.duckRole || 'none';
                return (
                  <div
                    key={inp.id}
                    className="p-2.5 bg-[#07090D]/80 border border-white/[0.07] rounded-lg flex flex-col gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[11px] font-mono-tabular text-zinc-400">
                          {String(inp.number).padStart(2, '0')}
                        </span>
                        <span className="text-xs text-zinc-100 truncate">{inp.name}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateInput(inp.id, (c) => ({
                              ...c,
                              audio: { ...c.audio, muted: !c.audio.muted },
                            }))
                          }
                          title="Mute Channel"
                          className={`w-6 h-5 text-[10px] font-mono-tabular rounded border transition-all ${
                            inp.audio.muted
                              ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                              : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                          }`}
                        >
                          M
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateInput(inp.id, (c) => ({
                              ...c,
                              audio: { ...c.audio, solo: !c.audio.solo },
                            }))
                          }
                          title="Solo Channel"
                          className={`w-6 h-5 text-[10px] font-mono-tabular rounded border transition-all ${
                            inp.audio.solo
                              ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                              : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                          }`}
                        >
                          S
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateInput(inp.id, (c) => ({
                              ...c,
                              audio: { ...c.audio, afv: !c.audio.afv },
                            }))
                          }
                          title="Audio Follow Video"
                          className={`px-1.5 h-5 text-[10px] font-mono-tabular rounded border transition-all ${
                            inp.audio.afv
                              ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                              : 'bg-zinc-900 text-zinc-400 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                          }`}
                        >
                          AFV
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateInput(inp.id, (c) => ({
                              ...c,
                              audio: { ...c.audio, pfl: !c.audio.pfl },
                            }))
                          }
                          title="Pre-Fader Listen (Isolated Headphone Cue)"
                          className={`w-6 h-5 rounded border flex items-center justify-center transition-all ${
                            inp.audio.pfl
                              ? 'bg-[#14326B]/85 text-[#74ACFF] border-[#4B85EA]/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                              : 'bg-zinc-900 text-zinc-400 border-white/10 hover:bg-[#14326B]/70 hover:border-[#4B85EA]/45 hover:text-white'
                          }`}
                        >
                          <Headphones className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateInput(inp.id, (c) => ({
                              ...c,
                              audio: { ...c.audio, duckRole: cycleDuckRole(c.audio.duckRole) },
                            }))
                          }
                          title="Auto-Duck Role: NONE -> TRIG (Voice) -> BED (Duck Target)"
                          className={`px-1.5 h-5 text-[9.5px] font-mono-tabular rounded border transition-all ${
                            duckRole === 'trigger'
                              ? 'bg-emerald-700/75 text-white border-emerald-400/50'
                              : duckRole === 'target'
                              ? 'bg-amber-700/75 text-white border-amber-400/50'
                              : 'bg-zinc-900 text-zinc-500 border-white/10 hover:text-zinc-200'
                          }`}
                        >
                          {duckRole === 'trigger'
                            ? 'TRIG'
                            : duckRole === 'target'
                            ? 'BED'
                            : 'DUCK'}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={1.5}
                        step={0.01}
                        value={inp.audio.volume}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          onUpdateInput(inp.id, (c) => ({
                            ...c,
                            audio: { ...c.audio, volume: val },
                          }));
                        }}
                        className="studio-slider flex-1"
                      />
                      <span className="w-16 text-right text-[11px] font-mono-tabular text-zinc-300">
                        {inp.audio.muted || afvSilenced ? 'OFF' : gainToDb(inp.audio.volume)}
                      </span>
                    </div>

                    <div className="h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${Math.min(100, Math.round(level * 100))}%` }}
                        className={`h-full transition-[width] duration-75 ${
                          level > 0.85 ? 'bg-red-500' : level > 0.65 ? 'bg-amber-400' : 'bg-emerald-500'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
              {inputs.filter(inputHasAudio).length === 0 && (
                <div className="p-4 text-center text-xs text-zinc-400 bg-zinc-950/60 border border-white/[0.06] rounded-lg">
                  No inputs contain audio. Add a video with sound, an audio track, or a live microphone input.
                </div>
              )}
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
                        ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                        : 'border-transparent text-zinc-400 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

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
                        ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                        : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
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
                            ? 'bg-[#14326B]/85 text-white border-[#4B85EA]/70 ring-1 ring-[#4B85EA]/50'
                            : 'bg-zinc-900 text-zinc-200 border-white/10 hover:bg-[#14326B]/70 hover:border-[#4B85EA]/45 hover:text-white'
                        }`}
                      >
                        <Pipette className="w-3 h-3 text-[#74ACFF]" />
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
                        <span className="font-mono-tabular text-[#74ACFF]">{val}%</span>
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
                        <span className="font-mono-tabular text-sky-400">{val}</span>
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
                        className="px-2.5 py-1 text-[11px] bg-zinc-900 hover:bg-[#14326B]/70 hover:backdrop-blur-md text-zinc-200 hover:text-white border border-white/10 hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] rounded-md transition-all"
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
                        ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                        : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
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
                        <span className="font-mono-tabular text-[#74ACFF]">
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
                          ? 'bg-[#14326B]/75 hover:bg-[#1C4591]/85 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                          : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-[#14326B]/70 hover:backdrop-blur-md hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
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
                      className="px-2 py-1.5 text-[11px] bg-zinc-900 border border-white/10 rounded-md text-zinc-100 focus:outline-none focus:border-[#4B85EA]"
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
                      className="px-2 py-1.5 text-[11px] bg-zinc-900 border border-white/10 rounded-md text-zinc-100 focus:outline-none focus:border-[#4B85EA]"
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
              <div className="p-3 bg-[#07090D]/90 border border-[#4B85EA]/35 rounded-lg space-y-2">
                <div className="text-xs text-[#74ACFF]">
                  Live Title Data: {selectedInput.name}
                </div>
                <input
                  type="text"
                  value={selectedInput.titleConfig.headline}
                  onChange={(e) =>
                    onUpdateInput(selectedInput.id, (c) => ({
                      ...c,
                      titleConfig: c.titleConfig
                        ? { ...c.titleConfig, headline: e.target.value }
                        : undefined,
                    }))
                  }
                  placeholder="Headline"
                  className="w-full px-2.5 py-1.5 text-xs bg-zinc-900 border border-white/10 rounded-md text-white focus:outline-none focus:border-[#4B85EA]"
                />
                <input
                  type="text"
                  value={selectedInput.titleConfig.subtitle}
                  onChange={(e) =>
                    onUpdateInput(selectedInput.id, (c) => ({
                      ...c,
                      titleConfig: c.titleConfig
                        ? { ...c.titleConfig, subtitle: e.target.value }
                        : undefined,
                    }))
                  }
                  placeholder="Subtitle / Ticker text"
                  className="w-full px-2.5 py-1.5 text-xs bg-zinc-900 border border-white/10 rounded-md text-white focus:outline-none focus:border-[#4B85EA]"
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
                          className="px-1.5 text-xs bg-sky-600 rounded text-white"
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
                          className="px-1.5 text-xs bg-sky-600 rounded text-white"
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
            {selectedInput?.type === 'multiview' && selectedInput.multiViewLayers ? (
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
                      className="px-2.5 py-1.5 text-[11px] bg-zinc-900 hover:bg-[#14326B]/70 hover:backdrop-blur-md text-zinc-200 hover:text-white border border-white/10 hover:border-[#4B85EA]/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] rounded-lg transition-all"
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
                        className="w-full px-2.5 py-1.5 text-[11px] bg-zinc-900 border border-white/10 rounded-md text-zinc-100 focus:outline-none focus:border-sky-500"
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
                <Sliders className="w-5 h-5 text-sky-400 mx-auto" />
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Select a <span className="text-white">MultiView</span> input (such as{' '}
                  <span className="text-sky-400">8. MVIEW · Split 2-Box</span>) to edit its composite layers, or add a new MultiView scene.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
    </>
  );
};
