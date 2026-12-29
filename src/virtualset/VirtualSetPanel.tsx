import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronUp,
  ChevronDown,
  Monitor,
  Settings,
  Volume2,
  VolumeX,
  Download,
  RotateCcw,
  BookmarkPlus,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { BroadcastInput } from '../types/broadcast';
import type {
  VirtualSetFitMode,
  VirtualSetInput,
  VirtualSetPresetDurations,
  VirtualSetSpeed,
} from './types';
import {
  OVERVIEW_RECT,
  getOrderedSetupLayers,
  resetVirtualSetPositions,
} from './templates';
import {
  formatCameraDuration,
  getDurationForSpeed,
  parseCameraDuration,
  rectsEqual,
} from './cameraMath';
import { downloadVirtualSetJson } from './serialization';
import { savePresetDurationsToStorage } from './storage';
import { virtualSetEngine } from './renderer';

type InputSizeKey = '160x90' | '208x156' | '256x144' | '320x180';

const PANEL_METRICS: Record<
  InputSizeKey,
  { cardW: number; cardH: number; thumbH: number; headerH: number; compact: boolean }
> = {
  '160x90': { cardW: 160, cardH: 158, thumbH: 80, headerH: 22, compact: true },
  '208x156': { cardW: 176, cardH: 176, thumbH: 98, headerH: 26, compact: true },
  '256x144': { cardW: 220, cardH: 206, thumbH: 128, headerH: 26, compact: false },
  '320x180': { cardW: 268, cardH: 238, thumbH: 160, headerH: 26, compact: false },
};

interface VirtualSetPanelProps {
  input: BroadcastInput;
  allInputs: readonly BroadcastInput[];
  isProgram: boolean;
  isPreview: boolean;
  canClose: boolean;
  inputSize?: InputSizeKey;
  previewColor?: string;
  outputColor?: string;
  onUpdateVirtualSet: (inputId: string, updater: (vs: VirtualSetInput) => VirtualSetInput) => void;
  onCloseInput: (inputId: string) => void;
  onQuickPlay: (inputId: string) => void;
  onCut: (inputId: string) => void;
  onToggleLoop: (inputId: string) => void;
  onToggleMute: (inputId: string) => void;
  onSendToMonitor: (inputId: string) => void;
  onOpenSettings: (inputId: string) => void;
  onDismissPanel: () => void;
  onRegisterPreviewCanvas: (inputId: string, canvas: HTMLCanvasElement | null) => void;
  onRegisterViewThumbs: (
    inputId: string,
    thumbs: Map<string, HTMLCanvasElement>
  ) => void;
  onNotify?: (message: string) => void;
}

const SPEED_BUTTONS: readonly VirtualSetSpeed[] = ['F', 'M', 'S', 'C'];

/**
 * Compact Switchboard Virtual Set / Multi-Box panel sized to match normal input cards
 * (2 input cards wide x 1 input card tall, inline inside the Input Rack).
 * Left side: composite preview + Switchboard control bar (no 1-4 overlay buttons).
 * Right side: "Camera" (speed, duration spinner, 2x2 live zoom preset windows) and "Setup" tabs.
 */
export const VirtualSetPanel: React.FC<VirtualSetPanelProps> = ({
  input,
  allInputs,
  isProgram,
  isPreview,
  canClose,
  inputSize = '208x156',
  previewColor = '#10B981',
  outputColor = '#EF4444',
  onUpdateVirtualSet,
  onCloseInput,
  onQuickPlay,
  onCut,
  onToggleLoop,
  onToggleMute,
  onSendToMonitor,
  onOpenSettings,
  onDismissPanel,
  onRegisterPreviewCanvas,
  onRegisterViewThumbs,
  onNotify,
}) => {
  const vs = input.virtualSet;
  const metrics = PANEL_METRICS[inputSize] ?? PANEL_METRICS['208x156'];
  const [activeTab, setActiveTab] = useState<'camera' | 'setup'>('camera');
  const [selectedLayerId, setSelectedLayerId] = useState<string>(() => vs?.layers[0]?.id ?? 'bg');
  const [durationDraft, setDurationDraft] = useState<string>(() =>
    formatCameraDuration(vs?.camera.durationMs ?? 2000)
  );
  const [isEditingDuration, setIsEditingDuration] = useState<boolean>(false);
  const [showCameraOptions, setShowCameraOptions] = useState<boolean>(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewThumbRefs = useRef<Map<string, HTMLCanvasElement>>(new Map());

  // Sync duration text when not actively typing inside the spinner field
  useEffect(() => {
    if (!vs || isEditingDuration) return;
    setDurationDraft(formatCameraDuration(vs.camera.durationMs));
  }, [vs, vs?.camera.durationMs, isEditingDuration]);

  // Keep selectedLayerId valid whenever the active Virtual Set changes
  useEffect(() => {
    if (!vs) return;
    if (!vs.layers.some((l) => l.id === selectedLayerId)) {
      const ordered = getOrderedSetupLayers(vs.layers);
      setSelectedLayerId(ordered[0]?.id ?? vs.layers[0]?.id ?? 'bg');
    }
  }, [vs, selectedLayerId]);

  // Register live composite preview canvas with the main render loop
  useEffect(() => {
    if (!vs) return;
    onRegisterPreviewCanvas(input.id, previewCanvasRef.current);
    return () => onRegisterPreviewCanvas(input.id, null);
  }, [input.id, vs, onRegisterPreviewCanvas]);

  const orderedSetupLayers = useMemo(
    () => (vs ? getOrderedSetupLayers(vs.layers) : []),
    [vs]
  );

  const viewPresets = useMemo(() => {
    if (!vs) return [];
    const boxes = vs.layers
      .filter((l) => l.kind === 'box')
      .sort((a, b) => (a.boxNumber ?? 0) - (b.boxNumber ?? 0));
    const hasCustomB =
      Boolean(vs.camera.overviewBRect) &&
      !rectsEqual(vs.camera.overviewBRect!, OVERVIEW_RECT);
    return [
      { key: 'overviewA', label: 'A', title: 'Overview A (Full Layout)', sub: 'A' },
      {
        key: 'overviewB',
        label: 'B',
        title: hasCustomB ? 'Overview B (Saved View)' : 'Overview B (Full Layout)',
        sub: hasCustomB ? 'B*' : 'B',
      },
      ...boxes.map((box) => ({
        key: box.id,
        label: String(box.boxNumber ?? box.name),
        title: `${box.name} Full View`,
        sub: String(box.boxNumber ?? ''),
      })),
    ];
  }, [vs]);

  // Register low-res Camera tab thumbnail canvases
  useEffect(() => {
    if (!vs || activeTab !== 'camera') {
      onRegisterViewThumbs(input.id, new Map());
      return;
    }
    onRegisterViewThumbs(input.id, new Map(viewThumbRefs.current));
    return () => {
      onRegisterViewThumbs(input.id, new Map());
    };
  }, [activeTab, input.id, vs, viewPresets.length, onRegisterViewThumbs]);

  if (!vs) return null;

  const selectedLayer =
    orderedSetupLayers.find((l) => l.id === selectedLayerId) ?? orderedSetupLayers[0];
  const assignableInputs = allInputs.filter((candidate) => candidate.id !== input.id);

  const handleSelectSpeed = (speed: VirtualSetSpeed) => {
    const nextDuration = getDurationForSpeed(speed, vs.camera.presetDurationsMs);
    setDurationDraft(formatCameraDuration(nextDuration));
    setIsEditingDuration(false);
    onUpdateVirtualSet(input.id, (cur) => ({
      ...cur,
      camera: {
        ...cur.camera,
        speed,
        durationMs: nextDuration,
      },
    }));
  };

  const commitCustomDuration = (raw: string) => {
    const parsed = parseCameraDuration(raw);
    setIsEditingDuration(false);
    if (parsed === null) {
      setDurationDraft(formatCameraDuration(vs.camera.durationMs));
      return;
    }
    setDurationDraft(formatCameraDuration(parsed));
    onUpdateVirtualSet(input.id, (cur) => ({
      ...cur,
      camera: {
        ...cur.camera,
        speed: null,
        durationMs: parsed,
      },
    }));
  };

  const stepDuration = (deltaMs: number) => {
    const nextMs = Math.max(0, Math.min(60000, vs.camera.durationMs + deltaMs));
    setIsEditingDuration(false);
    setDurationDraft(formatCameraDuration(nextMs));
    onUpdateVirtualSet(input.id, (cur) => ({
      ...cur,
      camera: {
        ...cur.camera,
        speed: null,
        durationMs: nextMs,
      },
    }));
  };

  const handleClickView = (viewKey: string) => {
    const durationMs = vs.camera.speed === 'C' ? 0 : vs.camera.durationMs;
    virtualSetEngine.transitionToView(vs, viewKey, durationMs);
    onUpdateVirtualSet(input.id, (cur) => ({
      ...cur,
      camera: {
        ...cur.camera,
        view: viewKey,
      },
    }));
  };

  const handleSaveOverviewB = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const currentRect = virtualSetEngine.getCurrentCameraRect(input.id);
    onUpdateVirtualSet(input.id, (cur) => ({
      ...cur,
      camera: {
        ...cur.camera,
        overviewBRect: currentRect,
      },
    }));
    onNotify?.(`Saved current camera view into Overview B on "${input.name}"`);
  };

  const handleFitModeChange = (fitMode: VirtualSetFitMode) => {
    onUpdateVirtualSet(input.id, (cur) => {
      const updated: VirtualSetInput = {
        ...cur,
        camera: { ...cur.camera, fitMode },
      };
      virtualSetEngine.transitionToView(updated, updated.camera.view, 0);
      return updated;
    });
  };

  const handleUpdatePresetDuration = (
    speedKey: keyof VirtualSetPresetDurations,
    secondsText: string
  ) => {
    const parsedMs = parseCameraDuration(secondsText);
    if (parsedMs === null) return;
    onUpdateVirtualSet(input.id, (cur) => {
      const nextPresets: VirtualSetPresetDurations = {
        ...cur.camera.presetDurationsMs,
        [speedKey]: parsedMs,
      };
      savePresetDurationsToStorage(nextPresets);
      const nextDurationMs =
        cur.camera.speed === speedKey ? parsedMs : cur.camera.durationMs;
      return {
        ...cur,
        camera: {
          ...cur.camera,
          presetDurationsMs: nextPresets,
          durationMs: nextDurationMs,
        },
      };
    });
  };

  const handleAssignLayerInput = (sourceId: string | null) => {
    if (!selectedLayer) return;
    onUpdateVirtualSet(input.id, (cur) => ({
      ...cur,
      layers: cur.layers.map((l) =>
        l.id === selectedLayer.id ? { ...l, sourceId } : l
      ),
    }));
  };

  const handleToggleLayerVisible = () => {
    if (!selectedLayer) return;
    onUpdateVirtualSet(input.id, (cur) => ({
      ...cur,
      layers: cur.layers.map((l) =>
        l.id === selectedLayer.id ? { ...l, visible: !l.visible } : l
      ),
    }));
  };

  const handleResetPosition = () => {
    virtualSetEngine.snapToOverview(input.id);
    onUpdateVirtualSet(input.id, (cur) => resetVirtualSetPositions(cur));
    onNotify?.(`Reset positions and camera view for "${input.name}"`);
  };

  const handleExport = () => {
    const fileName = downloadVirtualSetJson(
      vs,
      input.name,
      allInputs.map((i) => ({ id: i.id, name: i.name }))
    );
    onNotify?.(`Exported ${fileName}`);
  };

  const setViewThumbRef = (viewKey: string, el: HTMLCanvasElement | null) => {
    if (el) {
      viewThumbRefs.current.set(viewKey, el);
    } else {
      viewThumbRefs.current.delete(viewKey);
    }
  };

  const tallyRingStyle =
    isProgram || isPreview
      ? {
          boxShadow: `0 0 0 2px ${isProgram ? outputColor : previewColor}, 0 4px 12px rgba(0,0,0,0.45)`,
        }
      : undefined;

  return (
    <div
      style={tallyRingStyle}
      className={`w-full h-full flex bg-studio-card rounded-lg overflow-hidden border shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_4px_12px_rgba(0,0,0,0.45)] ${
        isProgram || isPreview ? 'border-transparent' : 'border-white/[0.12]'
      }`}
    >
      {/* LEFT HALF: Exact Input-Card Width, Preview Height, Header & Control Bar (No 1-4 Overlay Buttons) */}
      <div
        style={{ width: `${metrics.cardW}px` }}
        className="shrink-0 h-full flex flex-col bg-studio-bg overflow-hidden"
      >
        <div
          style={{ height: `${metrics.headerH}px` }}
          className="shrink-0 px-1.5 flex items-center justify-between gap-1 bg-studio-sec border-b border-studio-border"
        >
          <div className="flex items-center gap-1 min-w-0 flex-1">
            <span className="text-[10px] font-mono-tabular font-bold text-studio-pri-hi shrink-0">
              {String(input.number).padStart(2, '0')}
            </span>
            <span className="text-[10.5px] font-medium text-[#F8FAFC] truncate" title={input.name}>
              {input.name}
            </span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onDismissPanel}
              title="Collapse Virtual Set controls to normal input card"
              aria-label="Collapse Virtual Set panel"
              className="p-0.5 rounded text-studio-pri-hi hover:text-white hover:bg-white/15 transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div
          style={{ height: `${metrics.thumbH}px` }}
          className="relative shrink-0 w-full bg-black cursor-pointer overflow-hidden"
          onClick={() => onSendToMonitor(input.id)}
          onDoubleClick={() => onCut(input.id)}
          title="Click for Preview · Double-click to Cut to Program"
        >
          <canvas
            ref={previewCanvasRef}
            width={320}
            height={180}
            className="w-full h-full block object-contain"
          />
          {isProgram && (
            <span
              style={{ backgroundColor: outputColor }}
              className="absolute top-1 right-1 px-1 py-0.5 text-[8px] font-mono-tabular text-white rounded shadow leading-none"
            >
              PGM
            </span>
          )}
          {isPreview && !isProgram && (
            <span
              style={{ backgroundColor: previewColor }}
              className="absolute top-1 right-1 px-1 py-0.5 text-[8px] font-mono-tabular text-white rounded shadow leading-none"
            >
              PVW
            </span>
          )}
        </div>

        {/* Compact 2-row Switchboard control bar filling the exact same bottom height as normal cards */}
        <div className="flex-1 min-h-0 flex flex-col justify-center gap-0.5 px-1 py-0.5 bg-studio-card/95 border-t border-white/[0.08]">
          <div className="flex items-center gap-0.5 text-[9px]">
            <button
              type="button"
              onClick={() => onCloseInput(input.id)}
              disabled={!canClose}
              title={canClose ? 'Close / Remove Input' : 'At least two inputs required'}
              className="flex-1 h-[20px] px-1 rounded bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 text-zinc-200 border border-white/10 transition-colors truncate"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => onQuickPlay(input.id)}
              title="Quick Play (Transition to Program)"
              className="flex-[1.35] h-[20px] px-1 rounded bg-zinc-900 hover:bg-studio-sec text-zinc-200 hover:text-white border border-white/10 transition-colors whitespace-nowrap truncate"
            >
              {metrics.compact ? 'QPlay' : 'Quick Play'}
            </button>
            <button
              type="button"
              onClick={() => onCut(input.id)}
              title="Cut directly to Program"
              className="flex-1 h-[20px] px-1 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 transition-colors truncate"
            >
              Cut
            </button>
            <button
              type="button"
              onClick={() => onToggleLoop(input.id)}
              title={input.loop ? 'Loop Enabled' : 'Enable Loop'}
              className={`flex-1 h-[20px] px-1 rounded border transition-colors truncate ${
                input.loop
                  ? 'bg-emerald-600/85 text-white border-emerald-400/70'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-400 border-white/10'
              }`}
            >
              Loop
            </button>
          </div>
          <div className="flex items-center gap-0.5 text-[9px]">
            <button
              type="button"
              onClick={() => onToggleMute(input.id)}
              title={input.audio.muted ? 'Unmute Audio' : 'Mute Audio'}
              aria-label={input.audio.muted ? 'Unmute Audio' : 'Mute Audio'}
              className={`flex-1 h-[20px] px-1 rounded border flex items-center justify-center gap-1 transition-colors ${
                input.audio.muted
                  ? 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border-white/10'
                  : 'bg-emerald-700/80 text-white border-emerald-400/60'
              }`}
            >
              {input.audio.muted ? (
                <VolumeX className="w-2.5 h-2.5 shrink-0" />
              ) : (
                <Volume2 className="w-2.5 h-2.5 shrink-0" />
              )}
              <span>Audio</span>
            </button>
            <button
              type="button"
              onClick={() => onSendToMonitor(input.id)}
              title="Send to Preview Monitor"
              aria-label="Send to Preview Monitor"
              className="w-[24px] h-[20px] rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 flex items-center justify-center transition-colors shrink-0"
            >
              <Monitor className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onOpenSettings(input.id)}
              title="Open Input Settings"
              aria-label="Open Input Settings"
              className="w-[24px] h-[20px] rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 flex items-center justify-center transition-colors shrink-0"
            >
              <Settings className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* RIGHT HALF: Exact Same Height Camera / Setup Tabs */}
      <div className="flex-1 min-w-0 h-full flex flex-col border-l border-white/10 bg-zinc-950/75 overflow-hidden relative">
        <div
          style={{ height: `${metrics.headerH}px` }}
          className="shrink-0 grid grid-cols-2 gap-0.5 p-0.5 bg-studio-card border-b border-white/10"
        >
          <button
            type="button"
            onClick={() => {
              setActiveTab('camera');
              setShowCameraOptions(false);
            }}
            className={`h-full rounded text-[10px] font-semibold border transition-colors flex items-center justify-center ${
              activeTab === 'camera'
                ? 'bg-emerald-700 text-white border-emerald-400/80'
                : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border-white/10'
            }`}
          >
            Camera
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('setup');
              setShowCameraOptions(false);
            }}
            className={`h-full rounded text-[10px] font-semibold border transition-colors flex items-center justify-center ${
              activeTab === 'setup'
                ? 'bg-emerald-700 text-white border-emerald-400/80'
                : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border-white/10'
            }`}
          >
            Setup
          </button>
        </div>

        {activeTab === 'camera' ? (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Compact F/M/S/C + Duration Spinner + Options button */}
            <div className="shrink-0 flex items-center gap-0.5 px-1 pt-1 pb-0.5">
              {SPEED_BUTTONS.map((spd) => {
                const active = vs.camera.speed === spd;
                const tip =
                  spd === 'C'
                    ? 'Cut (Instant · 0s)'
                    : `${spd === 'F' ? 'Fast' : spd === 'M' ? 'Medium' : 'Slow'} (${formatCameraDuration(
                        vs.camera.presetDurationsMs[spd]
                      )})`;
                return (
                  <button
                    key={spd}
                    type="button"
                    title={tip}
                    onClick={() => handleSelectSpeed(spd)}
                    className={`w-[18px] h-[20px] rounded text-[9.5px] font-semibold border transition-colors shrink-0 ${
                      active
                        ? 'bg-emerald-700 text-white border-emerald-400'
                        : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-white/15'
                    }`}
                  >
                    {spd}
                  </button>
                );
              })}

              <div className="flex items-stretch h-[20px] flex-1 min-w-[44px] max-w-[68px] ml-0.5 rounded overflow-hidden border border-white/25 bg-white text-zinc-950">
                <input
                  type="text"
                  aria-label="Camera transition duration"
                  value={durationDraft}
                  onFocus={() => setIsEditingDuration(true)}
                  onChange={(e) => {
                    setIsEditingDuration(true);
                    setDurationDraft(e.target.value);
                  }}
                  onBlur={() => commitCustomDuration(durationDraft)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      commitCustomDuration(durationDraft);
                      e.currentTarget.blur();
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      stepDuration(500);
                    } else if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      stepDuration(-500);
                    }
                  }}
                  className="w-full min-w-0 px-1 text-[9.5px] font-mono-tabular font-semibold bg-white text-zinc-950 focus:outline-none"
                />
                <div className="flex flex-col border-l border-zinc-300 bg-zinc-100 shrink-0">
                  <button
                    type="button"
                    aria-label="Increase duration"
                    onClick={() => stepDuration(500)}
                    className="flex-1 px-0.5 hover:bg-zinc-200 flex items-center justify-center"
                  >
                    <ChevronUp className="w-2 h-2" />
                  </button>
                  <button
                    type="button"
                    aria-label="Decrease duration"
                    onClick={() => stepDuration(-500)}
                    className="flex-1 px-0.5 hover:bg-zinc-200 border-t border-zinc-300 flex items-center justify-center"
                  >
                    <ChevronDown className="w-2 h-2" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowCameraOptions((o) => !o)}
                title="Camera Options (Fit / Crop, Save Overview B, F/M/S durations)"
                aria-label="Camera options"
                className={`w-[20px] h-[20px] ml-auto rounded border flex items-center justify-center shrink-0 transition-colors ${
                  showCameraOptions
                    ? 'bg-studio-sec text-white border-studio-pri'
                    : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border-white/15'
                }`}
              >
                <SlidersHorizontal className="w-2.5 h-2.5" />
              </button>
            </div>

            {showCameraOptions ? (
              <div className="flex-1 min-h-0 overflow-y-auto studio-scroll px-1.5 py-1 flex flex-col gap-1 text-[9.5px]">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-zinc-400">Scaling:</span>
                  <div className="flex items-center rounded overflow-hidden border border-white/15">
                    <button
                      type="button"
                      onClick={() => handleFitModeChange('fit')}
                      className={`px-2 py-0.5 font-medium ${
                        vs.camera.fitMode === 'fit'
                          ? 'bg-studio-sec text-white'
                          : 'bg-zinc-900 text-zinc-400 hover:text-white'
                      }`}
                    >
                      Fit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFitModeChange('crop')}
                      className={`px-2 py-0.5 font-medium border-l border-white/15 ${
                        vs.camera.fitMode === 'crop'
                          ? 'bg-studio-sec text-white'
                          : 'bg-zinc-900 text-zinc-400 hover:text-white'
                      }`}
                    >
                      Crop
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {(['F', 'M', 'S'] as const).map((k) => (
                    <label key={k} className="flex flex-col gap-0.5 text-zinc-400">
                      <span className="font-semibold text-[9px]">{k} (mm:ss)</span>
                      <input
                        type="text"
                        defaultValue={formatCameraDuration(vs.camera.presetDurationsMs[k])}
                        onBlur={(e) => handleUpdatePresetDuration(k, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            handleUpdatePresetDuration(k, e.currentTarget.value);
                            e.currentTarget.blur();
                          }
                        }}
                        className="w-full px-1 py-0.5 rounded bg-zinc-900 border border-white/15 font-mono-tabular text-white text-[9.5px]"
                      />
                    </label>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleSaveOverviewB}
                  className="mt-auto h-[22px] w-full rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/15 flex items-center justify-center gap-1"
                >
                  <BookmarkPlus className="w-3 h-3" />
                  <span>Save to Overview B</span>
                </button>
              </div>
            ) : (
              /* Compact 2x2 live zoom preset windows matching card proportions */
              <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-1 grid grid-cols-2 gap-1 content-start">
                {viewPresets.map((preset) => {
                  const active = vs.camera.view === preset.key;
                  const isOverviewB = preset.key === 'overviewB';
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      title={preset.title}
                      onClick={() => handleClickView(preset.key)}
                      className={`group relative aspect-video w-full rounded overflow-hidden border transition-all bg-black text-left ${
                        active
                          ? 'border-emerald-400 ring-1 ring-emerald-400/70'
                          : 'border-white/15 hover:border-white/40'
                      }`}
                    >
                      <canvas
                        ref={(el) => setViewThumbRef(preset.key, el)}
                        width={160}
                        height={90}
                        className="w-full h-full block object-cover"
                      />
                      <span className="absolute bottom-0.5 left-0.5 px-1 text-[8px] font-mono-tabular font-semibold leading-[12px] rounded bg-black/75 text-zinc-100 border border-white/10">
                        {preset.sub}
                      </span>
                      {isOverviewB && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={handleSaveOverviewB}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleSaveOverviewB();
                            }
                          }}
                          title="Save current camera view into Overview B"
                          className="absolute top-0.5 right-0.5 p-0.5 rounded bg-black/75 text-zinc-300 hover:text-white border border-white/15 opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <BookmarkPlus className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* COMPACT SETUP TAB (fits strictly inside card height) */
          <div className="flex-1 min-h-0 overflow-y-auto studio-scroll px-1.5 py-1 flex flex-col justify-between gap-1 text-[10px]">
            <div className="flex flex-col gap-1">
              <div className="grid grid-cols-[34px_1fr] items-center gap-1">
                <label htmlFor={`vs-layer-${input.id}`} className="text-right text-zinc-300">
                  Layer
                </label>
                <select
                  id={`vs-layer-${input.id}`}
                  value={selectedLayer?.id ?? ''}
                  onChange={(e) => setSelectedLayerId(e.target.value)}
                  className="h-[22px] min-w-0 px-1 rounded bg-white text-zinc-950 font-medium border border-zinc-300 text-[10px] focus:outline-none focus:ring-1 focus:ring-emerald-500"
                >
                  {orderedSetupLayers.map((layer) => (
                    <option key={layer.id} value={layer.id}>
                      {layer.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-[34px_1fr] items-center gap-1">
                <label htmlFor={`vs-input-${input.id}`} className="text-right text-zinc-300">
                  Input
                </label>
                <select
                  id={`vs-input-${input.id}`}
                  value={selectedLayer?.sourceId ?? ''}
                  onChange={(e) => handleAssignLayerInput(e.target.value || null)}
                  className="h-[22px] min-w-0 px-1 rounded bg-white text-zinc-950 font-medium border border-zinc-300 text-[10px] focus:outline-none focus:ring-1 focus:ring-emerald-500"
                >
                  <option value="">None</option>
                  {assignableInputs.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.number} · {candidate.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={handleToggleLayerVisible}
                className={`h-[22px] w-full rounded border font-semibold transition-colors ${
                  selectedLayer?.visible
                    ? 'bg-emerald-700 hover:bg-emerald-600 text-white border-emerald-400/80'
                    : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-400 border-white/15'
                }`}
              >
                Visible
              </button>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={handleResetPosition}
                  title="Reset layer positions and camera view"
                  className="h-[22px] px-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/15 font-medium flex items-center justify-center gap-0.5 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-2.5 h-2.5 shrink-0" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={handleExport}
                  title="Export Virtual Set JSON"
                  className="h-[22px] px-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/15 font-medium flex items-center justify-center gap-0.5 transition-colors whitespace-nowrap"
                >
                  <Download className="w-2.5 h-2.5 shrink-0" />
                  <span>Export</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
