import React, { useEffect, useRef, useState } from 'react';
import {
  Grid,
  Play,
  RotateCcw,
  Layers,
  EyeOff,
  Monitor,
  Presentation,
  Radio,
  Disc,
  Square,
  History,
  Link2,
  Unlink,
  Crop,
  SlidersHorizontal,
  Smartphone,
  Pipette,
  Sparkles,
  X,
  PenTool,
  Highlighter,
  MoveUpRight,
  MoveHorizontal,
  Minus,
  Circle,
  Flashlight,
  Type,
  Crosshair,
  Eraser,
  Undo2,
  Redo2,
  Trash2,
  Globe,
  PlusSquare,
  Check,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  BroadcastInput,
  OverlayChannelNumber,
  OverlayChannelState,
  StreamConnectionState,
  StreamSlotConfig,
  TelestratorStroke,
  TelestratorTool,
  TransitionType,
  VerticalConfig,
} from '../types/broadcast';
import {
  hitTestTelestratorStroke,
  isStrokeAlive,
  renderTelestratorStrokes,
} from '../engine/telestratorRenderer';
import { MediaTransportBar } from './MediaTransportBar';

export interface MediaTimeInfo {
  currentTime: number;
  duration: number;
}

interface MonitorDeckProps {
  previewCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  programCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  verticalCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  previewInput: BroadcastInput | undefined;
  programInput: BroadcastInput | undefined;
  verticalSourceInput: BroadcastInput | undefined;
  activeTransition: TransitionType | 'auto' | null;
  transitionDuration: number;
  setTransitionDuration: (ms: number) => void;
  tBarValue: number; // 0..1
  onTBarChange: (val: number) => void;
  onCut: () => void;
  onAutoTransition: () => void;
  onRunTransition: (t: TransitionType) => void;
  ftbActive: boolean;
  onToggleFtb: () => void;
  showGuides: boolean;
  onToggleGuides: () => void;
  overlays: OverlayChannelState[];
  onToggleOverlay: (ch: OverlayChannelNumber) => void;
  isRecording: boolean;
  recordingSeconds: number;
  isStreaming: boolean;
  streamSeconds: number;
  isExternalOpen: boolean;
  onFullscreenExternal: () => void;
  isStageMonitorOpen?: boolean;
  onOpenStageMonitor?: () => void;
  masterLevels: { left: number; right: number };
  isReplayActive: boolean;
  replaySpeed: number;
  onStopReplay: () => void;
  mediaTimes: Record<string, MediaTimeInfo>;
  onMediaRestart: (id: string) => void;
  onMediaStepSeek: (id: string, deltaSec: number) => void;
  onMediaSeek: (id: string, sec: number) => void;
  onMediaPrev: (id: string) => void;
  onMediaNext: (id: string) => void;
  onToggleInputPlay: (id: string) => void;
  onMediaStop: (id: string) => void;
  onToggleInputLoop: (id: string) => void;
  productionSeconds: number;
  isProductionRunning: boolean;
  systemTimeStr: string;
  onToggleProductionRunning: () => void;
  onResetProductionTime: () => void;
  verticalConfig: VerticalConfig;
  isVerticalStreaming: boolean;
  verticalStreamSeconds: number;
  isVerticalRecording: boolean;
  verticalRecordingSeconds: number;
  verticalBacktrackCount: number;
  onToggleVerticalStreaming: () => void;
  onToggleVerticalRecording: () => void;
  onSaveVerticalBacktrack: () => void;
  onToggleVerticalLink: () => void;
  onToggleVerticalFit: () => void;
  onCycleVerticalPlatform: () => void;
  onOpenVerticalSettings: () => void;
  eyedropperActive?: boolean;
  onSamplePreviewColor?: (normX: number, normY: number) => void;
  onCancelEyedropper?: () => void;
  fadeAudioOnFtb?: boolean;
  mainStreamState?: StreamConnectionState;
  verticalStreamState?: StreamConnectionState;
  previewColor?: string;
  outputColor?: string;
  outputAspectRatio?: 'Widescreen' | 'Standard' | 'Vertical' | 'Cinema';
  outputResolutionLabel?: string;
  hideCursor?: boolean;
  onUpdateInput?: (id: string, updater: (inp: BroadcastInput) => BroadcastInput) => void;
  activeStreamCount?: number;
  streamSlots?: StreamSlotConfig[];
  slotStreamStates?: Record<string, StreamConnectionState>;
  slotStreamHealth?: Record<string, 'idle' | 'strong' | 'weak' | 'error'>;
  telestratorStrokes?: TelestratorStroke[];
  telestratorClientCount?: number;
  telestratorDrawMode?: boolean;
  onToggleTelestratorDrawMode?: () => void;
  onTelestratorUpsertStroke?: (stroke: TelestratorStroke) => void;
  onTelestratorDeleteStroke?: (id: string) => void;
  onTelestratorUndo?: () => void;
  onTelestratorRedo?: () => void;
  onTelestratorClear?: () => void;
  telestratorCanRedo?: boolean;
  onAddTelestratorInput?: () => void;
  hasTelestratorInput?: boolean;
  onCopyTelestratorUrl?: () => void;
}

function getSafeBrowserIframeUrl(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    // ignore
  }
  return null;
}

const TRANSITIONS: { id: TransitionType; label: string }[] = [
  { id: 'fade', label: 'Fade' },
  { id: 'merge', label: 'Merge' },
  { id: 'wipe-left', label: 'Wipe L' },
  { id: 'wipe-right', label: 'Wipe R' },
  { id: 'slide-left', label: 'Slide' },
  { id: 'zoom', label: 'Zoom' },
];

const DURATIONS: { ms: number; label: string }[] = [
  { ms: 300, label: '0.3s' },
  { ms: 500, label: '0.5s' },
  { ms: 1000, label: '1s' },
  { ms: 2000, label: '2s' },
];

function formatTimer(sec: number): string {
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

type PreviewDrawTool = TelestratorTool | 'eraser';

const PREVIEW_TELESTRATOR_COLORS = [
  '#FACC15',
  '#EF4444',
  '#38BDF8',
  '#22C55E',
  '#FFFFFF',
  '#F97316',
  '#A855F7',
  '#EC4899',
];

const PREVIEW_TELESTRATOR_WIDTHS: { label: string; value: number }[] = [
  { label: 'S', value: 3 },
  { label: 'M', value: 5 },
  { label: 'L', value: 9 },
  { label: 'XL', value: 14 },
];

const PREVIEW_TELESTRATOR_FADES: { label: string; ms: number | null }[] = [
  { label: 'Stay', ms: null },
  { label: '3s', ms: 3000 },
  { label: '5s', ms: 5000 },
  { label: '10s', ms: 10000 },
];

export const MonitorDeck: React.FC<MonitorDeckProps> = ({
  previewCanvasRef,
  programCanvasRef,
  verticalCanvasRef,
  previewInput,
  programInput,
  verticalSourceInput,
  activeTransition,
  transitionDuration,
  setTransitionDuration,
  tBarValue,
  onTBarChange,
  onCut,
  onAutoTransition,
  onRunTransition,
  ftbActive,
  onToggleFtb,
  showGuides,
  onToggleGuides,
  overlays,
  onToggleOverlay,
  isRecording,
  recordingSeconds,
  isStreaming,
  streamSeconds,
  isExternalOpen,
  onFullscreenExternal,
  isStageMonitorOpen = false,
  onOpenStageMonitor,
  masterLevels,
  isReplayActive,
  replaySpeed,
  onStopReplay,
  mediaTimes,
  onMediaRestart,
  onMediaStepSeek,
  onMediaSeek,
  onMediaPrev,
  onMediaNext,
  onToggleInputPlay,
  onMediaStop,
  onToggleInputLoop,
  productionSeconds,
  isProductionRunning,
  systemTimeStr,
  onToggleProductionRunning,
  onResetProductionTime,
  verticalConfig,
  isVerticalStreaming,
  verticalStreamSeconds,
  isVerticalRecording,
  verticalRecordingSeconds,
  verticalBacktrackCount,
  onToggleVerticalStreaming,
  onToggleVerticalRecording,
  onSaveVerticalBacktrack,
  onToggleVerticalLink,
  onToggleVerticalFit,
  onCycleVerticalPlatform,
  onOpenVerticalSettings,
  eyedropperActive = false,
  onSamplePreviewColor,
  onCancelEyedropper,
  fadeAudioOnFtb = true,
  mainStreamState = 'idle',
  verticalStreamState = 'idle',
  streamSlots = [],
  slotStreamStates = {},
  slotStreamHealth = {},
  previewColor = '#10B981',
  outputColor = '#EF4444',
  outputAspectRatio = 'Widescreen',
  outputResolutionLabel = '1080p30',
  hideCursor = false,
  onUpdateInput,
  activeStreamCount = 1,
  telestratorStrokes = [],
  telestratorClientCount = 0,
  telestratorDrawMode = false,
  onToggleTelestratorDrawMode,
  onTelestratorUpsertStroke,
  onTelestratorDeleteStroke,
  onTelestratorUndo,
  onTelestratorRedo,
  onTelestratorClear,
  telestratorCanRedo = false,
  onAddTelestratorInput,
  hasTelestratorInput = false,
  onCopyTelestratorUrl,
}) => {
  const aspectClass =
    outputAspectRatio === 'Standard'
      ? 'aspect-[4/3]'
      : outputAspectRatio === 'Vertical'
      ? 'aspect-[9/16]'
      : outputAspectRatio === 'Cinema'
      ? 'aspect-[21/9]'
      : 'aspect-video';
  const tbarTrackRef = useRef<HTMLDivElement>(null);
  const [draggingTBar, setDraggingTBar] = useState(false);
  const previewDrawingRef = useRef<boolean>(false);
  const activeStrokeRef = useRef<TelestratorStroke | null>(null);
  const lastEmitAtRef = useRef<number>(0);
  const telestratorOverlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [drawTool, setDrawTool] = useState<PreviewDrawTool>('pen');
  const [drawColor, setDrawColor] = useState<string>('#FACC15');
  const [drawWidth, setDrawWidth] = useState<number>(5);
  const [drawGlow, setDrawGlow] = useState<boolean>(true);
  const [drawFadeMs, setDrawFadeMs] = useState<number | null>(null);
  const [drawToolbarCollapsed, setDrawToolbarCollapsed] = useState<boolean>(false);
  const [pendingTextAnchor, setPendingTextAnchor] = useState<{ x: number; y: number } | null>(null);
  const [pendingTextValue, setPendingTextValue] = useState<string>('');
  const [copiedTelestratorLink, setCopiedTelestratorLink] = useState<boolean>(false);
  const [previewTelestratorDismissed, setPreviewTelestratorDismissed] = useState<boolean>(false);

  const isPreviewTelestratorInput = previewInput?.type === 'telestrator';

  // Reset per-input dismissal when switching preview inputs
  useEffect(() => {
    setPreviewTelestratorDismissed(false);
  }, [previewInput?.id]);

  const isDrawOverlayActive =
    (telestratorDrawMode || (isPreviewTelestratorInput && !previewTelestratorDismissed)) &&
    !eyedropperActive;

  // Render live telestrator overlay on Preview whenever Preview is not itself a telestrator input
  useEffect(() => {
    const canvas = telestratorOverlayCanvasRef.current;
    if (!canvas) return;
    if (isPreviewTelestratorInput || !telestratorDrawMode) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let raf = 0;
    const renderFrame = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const now = Date.now();
      renderTelestratorStrokes(ctx, canvas.width, canvas.height, telestratorStrokes, now);
      const hasActiveTimed = telestratorStrokes.some(
        (s) =>
          (s.tool === 'laser' || (typeof s.fadeAfterMs === 'number' && s.fadeAfterMs > 0)) &&
          isStrokeAlive(s, now)
      );
      if (hasActiveTimed) {
        raf = requestAnimationFrame(renderFrame);
      }
    };
    renderFrame();
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [telestratorStrokes, isPreviewTelestratorInput, telestratorDrawMode]);

  const emitStrokeUpsert = (stroke: TelestratorStroke) => {
    if (onTelestratorUpsertStroke) {
      onTelestratorUpsertStroke(stroke);
    } else if (previewInput?.type === 'telestrator' && onUpdateInput) {
      onUpdateInput(previewInput.id, (c) => {
        const list = c.telestratorStrokes || [];
        const idx = list.findIndex((s) => s.id === stroke.id);
        if (idx >= 0) {
          const next = [...list];
          next[idx] = stroke;
          return { ...c, telestratorStrokes: next };
        }
        return { ...c, telestratorStrokes: [...list, stroke] };
      });
    }
  };

  const commitPendingText = () => {
    if (!pendingTextAnchor) return;
    const clean = pendingTextValue.trim();
    if (clean) {
      const stroke: TelestratorStroke = {
        id: `pvw-txt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        color: drawColor,
        width: drawWidth,
        tool: 'text',
        text: clean.slice(0, 80),
        glow: drawGlow,
        createdAt: Date.now(),
        fadeAfterMs: drawFadeMs ?? undefined,
        points: [pendingTextAnchor],
        author: 'Studio',
      };
      emitStrokeUpsert(stroke);
    }
    setPendingTextAnchor(null);
    setPendingTextValue('');
  };

  const previewBrowserUrl =
    previewInput?.type === 'browser' ? getSafeBrowserIframeUrl(previewInput.sourceUrl) : null;
  const programBrowserUrl =
    programInput?.type === 'browser' && !ftbActive
      ? getSafeBrowserIframeUrl(programInput.sourceUrl)
      : null;

  React.useEffect(() => {
    if (!eyedropperActive || !onCancelEyedropper) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancelEyedropper();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [eyedropperActive, onCancelEyedropper]);

  const updateTBarFromClientY = (clientY: number) => {
    const track = tbarTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const raw = (clientY - rect.top) / rect.height;
    const clamped = Math.max(0, Math.min(1, raw));
    onTBarChange(clamped);
  };

  const previewTime = previewInput ? mediaTimes[previewInput.id] : undefined;
  const programTime = programInput ? mediaTimes[programInput.id] : undefined;

  const platformBadge =
    verticalConfig.platform === 'tiktok'
      ? 'TikTok'
      : verticalConfig.platform === 'instagram'
      ? 'Instagram'
      : 'Shorts';

  return (
    <section className="shrink-0 w-full grid grid-cols-1 lg:grid-cols-[1fr_206px_1fr_200px] items-stretch gap-1 px-1 pt-1 pb-0.5">
      {/* PREVIEW MONITOR */}
      <div className="flex flex-col bg-zinc-900/75 backdrop-blur-md border border-white/[0.09] rounded-lg overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_10px_28px_rgba(0,0,0,0.5)]">
        <div
          style={{
            backgroundColor: `${previewColor}2b`,
            borderBottomColor: `${previewColor}70`,
          }}
          className="flex items-center justify-between px-2 py-1 border-b shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              style={{ backgroundColor: previewColor }}
              className="px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-white rounded shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] whitespace-nowrap shrink-0"
            >
              PREVIEW
            </span>
            <span className="text-[11px] font-medium text-white truncate">
              {previewInput ? `${previewInput.number}. ${previewInput.name}` : 'No Input'}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onToggleTelestratorDrawMode && (
              <button
                type="button"
                onClick={() => {
                  if (isPreviewTelestratorInput && !telestratorDrawMode) {
                    setPreviewTelestratorDismissed((d) => !d);
                  } else {
                    if (isPreviewTelestratorInput && telestratorDrawMode) {
                      setPreviewTelestratorDismissed(true);
                    } else {
                      setPreviewTelestratorDismissed(false);
                    }
                    onToggleTelestratorDrawMode();
                  }
                }}
                aria-pressed={isDrawOverlayActive}
                title="Draw Telestrator Annotations on Preview"
                className={`px-1.5 py-0.5 rounded text-[10px] border flex items-center gap-1 transition-all duration-150 ${
                  isDrawOverlayActive
                    ? 'bg-amber-500/85 hover:bg-amber-500 text-zinc-950 font-semibold border-amber-300/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2px_8px_rgba(245,158,11,0.35)]'
                    : 'bg-zinc-950/60 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 text-zinc-100 hover:text-white border-white/15'
                }`}
              >
                <PenTool className="w-3 h-3" />
                <span>Draw</span>
                {telestratorClientCount > 0 && (
                  <span
                    className={`px-1 rounded text-[9px] font-mono-tabular ${
                      isDrawOverlayActive
                        ? 'bg-zinc-950/25 text-zinc-950'
                        : 'bg-emerald-500/25 text-emerald-300'
                    }`}
                  >
                    {telestratorClientCount}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onToggleGuides}
              aria-pressed={showGuides}
              title="Toggle Safe Area Guides"
              className={`px-1.5 py-0.5 rounded text-[10px] border flex items-center gap-1 transition-all duration-150 ${
                showGuides
                  ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                  : 'bg-zinc-950/60 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-zinc-100 hover:text-white border-white/15'
              }`}
            >
              <Grid className="w-3 h-3" />
              <span>Safe Area</span>
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 p-1 bg-studio-bg/85 flex items-center justify-center">
          <div className="flex-1 min-w-0 h-full flex items-center justify-center">
            <div
              onClick={(e) => {
                if (!eyedropperActive || !onSamplePreviewColor) return;
                const canvas = previewCanvasRef.current;
                if (!canvas) return;
                const rect = canvas.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;
                const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                onSamplePreviewColor(normX, normY);
              }}
              style={
                !eyedropperActive
                  ? {
                      boxShadow: `0 0 0 1px ${previewColor}aa`,
                    }
                  : undefined
              }
              className={`relative ${
                outputAspectRatio === 'Vertical' ? 'h-full max-h-[260px]' : 'w-full'
              } ${aspectClass} bg-black rounded-[6px] overflow-hidden ${
                eyedropperActive ? 'cursor-crosshair ring-2 ring-studio-pri' : ''
              }`}
            >
              <canvas
                ref={previewCanvasRef}
                width={960}
                height={540}
                className="w-full h-full block"
              />
            {previewBrowserUrl && (
              <iframe
                src={previewBrowserUrl}
                title={previewInput?.name || 'Browser Preview'}
                sandbox="allow-scripts allow-same-origin"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full border-0 bg-white"
              />
            )}
            {!isPreviewTelestratorInput && telestratorDrawMode && (
              <canvas
                ref={telestratorOverlayCanvasRef}
                width={960}
                height={540}
                className="absolute inset-0 w-full h-full pointer-events-none"
              />
            )}
            {isDrawOverlayActive && (
              <div
                onPointerDown={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                  const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));

                  if (drawTool === 'text') {
                    setPendingTextAnchor({ x: nx, y: ny });
                    setPendingTextValue('');
                    return;
                  }

                  if (drawTool === 'eraser') {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    previewDrawingRef.current = true;
                    const hitId = hitTestTelestratorStroke(telestratorStrokes, nx, ny, 0.03);
                    if (hitId && onTelestratorDeleteStroke) {
                      onTelestratorDeleteStroke(hitId);
                    }
                    return;
                  }

                  e.currentTarget.setPointerCapture(e.pointerId);
                  previewDrawingRef.current = true;
                  const now = Date.now();
                  const isShape =
                    drawTool === 'line' ||
                    drawTool === 'arrow' ||
                    drawTool === 'double_arrow' ||
                    drawTool === 'rect' ||
                    drawTool === 'circle' ||
                    drawTool === 'spotlight';
                  const stroke: TelestratorStroke = {
                    id: `pvw-${now}-${Math.random().toString(36).slice(2, 6)}`,
                    color: drawColor,
                    width: drawWidth,
                    tool: drawTool,
                    glow: drawTool === 'laser' ? true : drawGlow,
                    createdAt: now,
                    fadeAfterMs: drawTool === 'laser' ? 1800 : drawFadeMs ?? undefined,
                    points: isShape
                      ? [
                          { x: nx, y: ny },
                          { x: nx, y: ny },
                        ]
                      : [{ x: nx, y: ny }],
                    author: 'Studio',
                  };
                  activeStrokeRef.current = stroke;
                  lastEmitAtRef.current = now;
                  emitStrokeUpsert(stroke);
                }}
                onPointerMove={(e) => {
                  if (!previewDrawingRef.current) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                  const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));

                  if (drawTool === 'eraser') {
                    const hitId = hitTestTelestratorStroke(telestratorStrokes, nx, ny, 0.03);
                    if (hitId && onTelestratorDeleteStroke) {
                      onTelestratorDeleteStroke(hitId);
                    }
                    return;
                  }

                  const cur = activeStrokeRef.current;
                  if (!cur) return;
                  const isShape =
                    cur.tool === 'line' ||
                    cur.tool === 'arrow' ||
                    cur.tool === 'double_arrow' ||
                    cur.tool === 'rect' ||
                    cur.tool === 'circle' ||
                    cur.tool === 'spotlight';
                  const updated: TelestratorStroke = isShape
                    ? { ...cur, points: [cur.points[0], { x: nx, y: ny }] }
                    : { ...cur, points: [...cur.points, { x: nx, y: ny }] };
                  activeStrokeRef.current = updated;
                  const now = Date.now();
                  if (now - lastEmitAtRef.current >= 22) {
                    lastEmitAtRef.current = now;
                    emitStrokeUpsert(updated);
                  }
                }}
                onPointerUp={() => {
                  if (activeStrokeRef.current) {
                    emitStrokeUpsert(activeStrokeRef.current);
                    activeStrokeRef.current = null;
                  }
                  previewDrawingRef.current = false;
                }}
                onPointerCancel={() => {
                  activeStrokeRef.current = null;
                  previewDrawingRef.current = false;
                }}
                className={`absolute inset-0 touch-none ${
                  drawTool === 'eraser' ? 'cursor-cell' : drawTool === 'text' ? 'cursor-text' : 'cursor-crosshair'
                }`}
                title="Telestrator Draw-on-Preview Active"
              >
                {/* Inline Broadcast Text Callout Input */}
                {pendingTextAnchor && (
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    style={{
                      left: `${Math.min(72, Math.max(4, pendingTextAnchor.x * 100))}%`,
                      top: `${Math.min(78, Math.max(8, pendingTextAnchor.y * 100))}%`,
                    }}
                    className="absolute z-20 flex items-center gap-1 bg-zinc-950/95 border border-amber-400/70 rounded px-1.5 py-1 shadow-xl"
                  >
                    <input
                      type="text"
                      autoFocus
                      maxLength={80}
                      value={pendingTextValue}
                      onChange={(e) => setPendingTextValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitPendingText();
                        } else if (e.key === 'Escape') {
                          setPendingTextAnchor(null);
                          setPendingTextValue('');
                        }
                      }}
                      placeholder="Callout label..."
                      className="w-36 bg-transparent text-[11px] text-white focus:outline-none placeholder:text-zinc-500"
                    />
                    <button
                      type="button"
                      onClick={commitPendingText}
                      className="px-1.5 py-0.5 text-[9.5px] bg-amber-500 text-zinc-950 font-semibold rounded hover:bg-amber-400"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingTextAnchor(null);
                        setPendingTextValue('');
                      }}
                      className="p-0.5 text-zinc-400 hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {/* Compact Floating Broadcast Telestrator Toolbar */}
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute bottom-1.5 left-1.5 right-1.5 z-10 flex flex-col gap-1 bg-zinc-950/90 backdrop-blur-md border border-white/15 rounded-md p-1 shadow-[0_8px_24px_rgba(0,0,0,0.85)]"
                >
                  {/* Row 1: Drawing Tools + Quick Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="flex flex-wrap items-center gap-0.5">
                      {(
                        [
                          { id: 'pen', label: 'Pen', Icon: PenTool },
                          { id: 'highlighter', label: 'Highlighter', Icon: Highlighter },
                          { id: 'arrow', label: 'Arrow', Icon: MoveUpRight },
                          { id: 'double_arrow', label: 'Double Arrow', Icon: MoveHorizontal },
                          { id: 'line', label: 'Line', Icon: Minus },
                          { id: 'rect', label: 'Box', Icon: Square },
                          { id: 'circle', label: 'Circle / Ring', Icon: Circle },
                          { id: 'spotlight', label: 'Spotlight', Icon: Flashlight },
                          { id: 'text', label: 'Text Callout', Icon: Type },
                          { id: 'laser', label: 'Laser Pointer', Icon: Crosshair },
                          { id: 'eraser', label: 'Eraser', Icon: Eraser },
                        ] as const
                      ).map(({ id, label, Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setDrawTool(id)}
                          title={label}
                          aria-label={label}
                          className={`p-1 rounded border transition-colors ${
                            drawTool === id
                              ? 'bg-amber-500 text-zinc-950 border-amber-300 shadow'
                              : 'bg-zinc-900/90 text-zinc-200 hover:text-white border-white/10 hover:border-white/25'
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onTelestratorUndo?.()}
                        disabled={telestratorStrokes.length === 0}
                        title="Undo Last Stroke"
                        className="p-1 rounded bg-zinc-900/90 text-zinc-200 hover:text-white disabled:opacity-35 border border-white/10"
                      >
                        <Undo2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onTelestratorRedo?.()}
                        disabled={!telestratorCanRedo}
                        title="Redo Stroke"
                        className="p-1 rounded bg-zinc-900/90 text-zinc-200 hover:text-white disabled:opacity-35 border border-white/10"
                      >
                        <Redo2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onTelestratorClear?.()}
                        disabled={telestratorStrokes.length === 0}
                        title="Clear All Telestrator Drawings"
                        className="p-1 rounded bg-rose-950/90 text-rose-200 hover:text-white hover:bg-rose-700 disabled:opacity-35 border border-rose-500/40"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDrawToolbarCollapsed((c) => !c)}
                        title={drawToolbarCollapsed ? 'Show Colors & Remote Options' : 'Compact Toolbar'}
                        className="p-1 rounded bg-zinc-900/90 text-zinc-300 hover:text-white border border-white/10"
                      >
                        {drawToolbarCollapsed ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Row 2: Colors, Size, Glow, Auto-Fade, Browser Control & Add as Input */}
                  {!drawToolbarCollapsed && (
                    <div className="flex flex-wrap items-center justify-between gap-1 pt-1 border-t border-white/10">
                      <div className="flex flex-wrap items-center gap-1">
                        <div className="flex items-center gap-0.5">
                          {PREVIEW_TELESTRATOR_COLORS.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => setDrawColor(hex)}
                              style={{ backgroundColor: hex }}
                              title={`Color ${hex}`}
                              className={`w-3.5 h-3.5 rounded-sm transition-transform ${
                                drawColor.toLowerCase() === hex.toLowerCase()
                                  ? 'ring-2 ring-white scale-110'
                                  : 'ring-1 ring-white/25 hover:scale-105'
                              }`}
                            />
                          ))}
                          <label
                            title="Custom Telestrator Color"
                            className="w-3.5 h-3.5 rounded-sm border border-white/30 overflow-hidden cursor-pointer flex items-center justify-center bg-zinc-900"
                          >
                            <input
                              type="color"
                              value={drawColor}
                              onChange={(e) => setDrawColor(e.target.value)}
                              className="w-6 h-6 -m-1 cursor-pointer border-0 p-0 bg-transparent"
                            />
                          </label>
                        </div>

                        <div className="flex items-center gap-0.5 border-l border-white/10 pl-1">
                          {PREVIEW_TELESTRATOR_WIDTHS.map((w) => (
                            <button
                              key={w.label}
                              type="button"
                              onClick={() => setDrawWidth(w.value)}
                              title={`Stroke width ${w.label}`}
                              className={`px-1 py-0.5 text-[8.5px] font-mono-tabular rounded border ${
                                drawWidth === w.value
                                  ? 'bg-studio-sec text-white border-studio-pri/70'
                                  : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                              }`}
                            >
                              {w.label}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => setDrawGlow((g) => !g)}
                          title="Toggle Broadcast Neon Glow"
                          className={`px-1.5 py-0.5 text-[8.5px] rounded border ${
                            drawGlow
                              ? 'bg-amber-500/25 text-amber-200 border-amber-400/50'
                              : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                          }`}
                        >
                          Glow
                        </button>

                        <div className="flex items-center gap-0.5 border-l border-white/10 pl-1">
                          {PREVIEW_TELESTRATOR_FADES.map((f) => (
                            <button
                              key={f.label}
                              type="button"
                              onClick={() => setDrawFadeMs(f.ms)}
                              title={f.ms ? `Auto-fade after ${f.label}` : 'Keep strokes on screen'}
                              className={`px-1 py-0.5 text-[8.5px] font-mono-tabular rounded border ${
                                drawFadeMs === f.ms
                                  ? 'bg-studio-sec text-white border-studio-pri/70'
                                  : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        {onCopyTelestratorUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              onCopyTelestratorUrl();
                              setCopiedTelestratorLink(true);
                              window.setTimeout(() => setCopiedTelestratorLink(false), 1800);
                            }}
                            title="Copy Browser Control View link (/telestrator) for other users"
                            className="px-1.5 py-0.5 text-[9px] rounded border bg-zinc-900 hover:bg-studio-sec/80 text-zinc-100 border-white/15 hover:border-studio-pri/60 flex items-center gap-1 transition-colors"
                          >
                            {copiedTelestratorLink ? (
                              <Check className="w-2.5 h-2.5 text-emerald-400" />
                            ) : (
                              <Globe className="w-2.5 h-2.5 text-sky-400" />
                            )}
                            <span>
                              {copiedTelestratorLink
                                ? 'Copied URL'
                                : telestratorClientCount > 0
                                ? `Browser (${telestratorClientCount})`
                                : 'Browser Control'}
                            </span>
                          </button>
                        )}
                        {onAddTelestratorInput && (
                          <button
                            type="button"
                            onClick={onAddTelestratorInput}
                            title="Add Telestrator as an Input card in the Input Rack"
                            className="px-1.5 py-0.5 text-[9px] rounded border bg-studio-sec/85 hover:bg-studio-sec-hover text-white border-studio-pri/60 flex items-center gap-1 transition-colors"
                          >
                            <PlusSquare className="w-2.5 h-2.5" />
                            <span>{hasTelestratorInput ? 'Select Input' : 'Add as Input'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
            {previewInput?.chromaKey.enabled && (
              <div className="absolute top-2 left-2 px-1.5 py-0.5 text-[9px] font-mono-tabular bg-zinc-950/85 backdrop-blur-sm text-emerald-400 border border-emerald-500/40 rounded pointer-events-none">
                CHROMA KEY ON
              </div>
            )}
            {eyedropperActive && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 px-2.5 py-1 bg-[#091224]/95 backdrop-blur-md border border-studio-pri/60 rounded-md text-[10.5px] text-white shadow-lg"
              >
                <span className="flex items-center gap-1.5 truncate">
                  <Pipette className="w-3 h-3 text-studio-pri-hi shrink-0" />
                  <span className="truncate">Click Preview to pick Chroma Key color (Esc to cancel)</span>
                </span>
                {onCancelEyedropper && (
                  <button
                    type="button"
                    onClick={onCancelEyedropper}
                    className="p-0.5 text-zinc-300 hover:text-white rounded hover:bg-white/10 shrink-0"
                    title="Cancel Eyedropper"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
            </div>
          </div>
        </div>

        <MediaTransportBar
          input={previewInput}
          accent="emerald"
          currentTime={previewTime?.currentTime ?? 0}
          duration={previewTime?.duration ?? 0}
          onRestart={onMediaRestart}
          onStepSeek={onMediaStepSeek}
          onSeek={onMediaSeek}
          onPrev={onMediaPrev}
          onNext={onMediaNext}
          onTogglePlay={onToggleInputPlay}
          onStop={onMediaStop}
          onToggleLoop={onToggleInputLoop}
        />

        <div className="flex items-center justify-between px-2.5 py-1 text-[10px] text-zinc-400 font-mono-tabular bg-studio-bg/90 border-t border-white/[0.06]">
          <span>
            {previewInput?.type.toUpperCase() || 'IDLE'} · ZOOM {previewInput?.ptz.zoom.toFixed(2) || '1.00'}x
          </span>
          <span className="text-emerald-400/90">READY ON DECK</span>
        </div>
      </div>

      {/* CENTER TRANSITION & T-BAR CONSOLE */}
      <div className="flex flex-col justify-between bg-zinc-900/75 backdrop-blur-md border border-white/[0.09] rounded-lg p-1.5 gap-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_10px_28px_rgba(0,0,0,0.5)]">
        {/* Fullscreen External Display + Stage Monitor (~1/3 width beside Fullscreen) */}
        <div className="grid grid-cols-[3fr_1fr] gap-1">
          <button
            type="button"
            onClick={onFullscreenExternal}
            title="Open Audience Display"
            className={`w-full py-1 px-2 text-[11px] rounded-md border flex items-center justify-center gap-1.5 transition-all duration-150 whitespace-nowrap min-w-0 ${
              isExternalOpen
                ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                : 'bg-zinc-950/80 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-zinc-200 hover:text-white border-white/10'
            }`}
          >
            <Monitor className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Audience</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenStageMonitor?.()}
            title="Open Stage Monitor"
            aria-label="Open Stage Monitor"
            className={`w-full py-1 px-1.5 text-[10px] rounded-md border flex items-center justify-center transition-all duration-150 whitespace-nowrap min-w-0 ${
              isStageMonitorOpen
                ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                : 'bg-zinc-950/80 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-zinc-200 hover:text-white border-white/10'
            }`}
          >
            <Presentation className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        {/* Primary Cut / Auto */}
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onCut();
            }}
            className="py-1.5 px-2 bg-zinc-800 hover:bg-studio-sec/70 hover:backdrop-blur-md active:translate-y-px active:bg-studio-sec-hover/85 text-white font-display text-xs tracking-wide rounded-md border border-white/10 hover:border-studio-pri/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition-all duration-150 whitespace-nowrap"
          >
            CUT
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onAutoTransition();
            }}
            className={`py-1.5 px-2 active:translate-y-px text-white font-display text-xs tracking-wide rounded-md border backdrop-blur-md transition-all duration-150 whitespace-nowrap ${
              activeTransition === 'auto'
                ? 'bg-studio-sec-hover/85 border-[#73A7FA]/75 ring-2 ring-studio-pri/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.26),0_2px_8px_rgba(0,0,0,0.45)]'
                : 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
            }`}
          >
            AUTO
          </button>
        </div>

        {/* Transition Effects + Duration (directly beneath Transitions) + T-Bar */}
        <div className="grid grid-cols-[1fr_40px] gap-1 items-stretch">
          <div className="flex flex-col gap-1">
            <div className="grid grid-cols-2 gap-1">
              {TRANSITIONS.map((t) => {
                const isRunning = activeTransition === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onRunTransition(t.id);
                    }}
                    className={`px-1 py-1 text-center text-[10.5px] rounded-md border transition-all duration-150 whitespace-nowrap ${
                      isRunning
                        ? 'bg-studio-sec/80 backdrop-blur-md text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                        : 'bg-zinc-950/70 text-zinc-200 border-white/[0.08] hover:bg-studio-sec/70 hover:backdrop-blur-md hover:text-white hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onRunTransition('stinger');
              }}
              title="Run Stinger Transition (Configure source in Settings -> Audio & Output)"
              className={`w-full py-1 px-2 text-center text-[10.5px] rounded-md border flex items-center justify-center gap-1 transition-all duration-150 whitespace-nowrap ${
                activeTransition === 'stinger'
                  ? 'bg-studio-sec/80 backdrop-blur-md text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                  : 'bg-zinc-950/70 text-zinc-200 border-white/[0.08] hover:bg-studio-sec/70 hover:backdrop-blur-md hover:text-white hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
              }`}
            >
              <Sparkles className="w-3 h-3 text-studio-pri-hi" />
              <span>Stinger</span>
            </button>

            <div className="flex flex-col gap-0.5 pt-0.5">
              <div className="flex items-center justify-between px-0.5 text-[8.5px] font-mono-tabular tracking-wider text-zinc-400">
                <span>DURATION</span>
                <span className="text-studio-pri-hi">
                  {(transitionDuration / 1000).toFixed(1)}s
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {DURATIONS.map((d) => (
                  <button
                    key={d.ms}
                    type="button"
                    onClick={() => setTransitionDuration(d.ms)}
                    className={`py-0.5 text-[9.5px] font-mono-tabular rounded border transition-all duration-150 ${
                      transitionDuration === d.ms
                        ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                        : 'bg-zinc-950/70 text-zinc-400 border-white/[0.07] hover:bg-studio-sec/70 hover:backdrop-blur-md hover:text-white hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Machined Hardware T-Bar */}
          <div className="flex flex-col items-center justify-between bg-studio-bg/95 border border-white/[0.07] rounded-md py-1 px-1 select-none shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)]">
            <span className="text-[8px] font-mono-tabular tracking-wider text-zinc-400">T-BAR</span>
            <div
              ref={tbarTrackRef}
              onPointerDown={(e) => {
                setDraggingTBar(true);
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                updateTBarFromClientY(e.clientY);
              }}
              onPointerMove={(e) => {
                if (draggingTBar) updateTBarFromClientY(e.clientY);
              }}
              onPointerUp={() => setDraggingTBar(false)}
              className="relative w-6 flex-1 my-1 bg-zinc-900 rounded border border-white/[0.08] cursor-ns-resize flex justify-center shadow-inner"
            >
              <div className="w-1 h-full bg-zinc-950 rounded-full" />
              <div
                style={{ top: `calc(${tBarValue * 100}% - 8px)` }}
                className="absolute left-0.5 right-0.5 h-4 bg-gradient-to-b from-zinc-100 via-zinc-300 to-zinc-400 border border-zinc-950 rounded shadow-md flex items-center justify-center"
              >
                <div className="w-3 h-[2px] bg-zinc-700 rounded-full" />
              </div>
            </div>
            <span className="text-[9px] font-mono-tabular text-studio-pri-hi">
              {Math.round(tBarValue * 100)}%
            </span>
          </div>
        </div>

        {/* Overlay Master Quick Toggles + FTB */}
        <div className="flex flex-col gap-1 pt-1 border-t border-white/[0.07]">
          <div className="grid grid-cols-4 gap-1">
            {overlays.map((ovl) => (
              <button
                key={ovl.channel}
                type="button"
                onClick={() => onToggleOverlay(ovl.channel)}
                title={`Toggle Overlay ${ovl.channel} (F${ovl.channel})`}
                className={`py-0.5 text-[9.5px] font-mono-tabular rounded border transition-all duration-150 ${
                  ovl.active
                    ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                    : 'bg-zinc-950/70 text-zinc-300 border-white/[0.07] hover:bg-studio-sec/70 hover:backdrop-blur-md hover:text-white hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                }`}
              >
                OVL{ovl.channel}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleFtb}
            title="Fade To Black"
            className={`w-full py-1 px-2 text-[11px] font-semibold rounded-md border flex items-center justify-center gap-1 transition-all duration-150 ${
              ftbActive
                ? 'bg-studio-sec/80 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                : 'bg-zinc-950/70 text-zinc-300 border-white/[0.07] hover:bg-studio-sec/70 hover:backdrop-blur-md hover:text-white hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
            }`}
          >
            <EyeOff className="w-3 h-3" />
            <span>
              {ftbActive ? (fadeAudioOnFtb ? 'FTB · AUDIO MUTED' : 'FTB ACTIVE') : 'FTB'}
            </span>
          </button>
        </div>

        {/* Recording Time (displayed between FTB and Production Time while recording) */}
        {isRecording && (
          <div
            title="Recording Time"
            className="my-auto px-2 py-1 bg-red-950/55 border border-red-500/45 rounded-md shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] flex items-center justify-center gap-1.5 font-mono-tabular"
          >
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse shrink-0 shadow-[0_0_8px_rgba(239,68,68,0.85)]" />
            <span className="text-[11px] leading-tight tracking-wider text-red-400">REC</span>
            <span className="text-[12.5px] leading-tight tracking-wider text-red-200">
              {formatTimer(recordingSeconds)}
            </span>
          </div>
        )}

        {/* Production & System Clocks (left) + Live Streaming Channel Tally Indicators S1–S4 (right) */}
        <div
          className={`${
            isRecording ? '' : 'mt-auto'
          } px-2 py-1.5 bg-studio-bg/95 border border-white/[0.07] rounded-md shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)] flex items-center justify-between gap-2 font-mono-tabular`}
        >
          {/* Left Side: Production Time, System Time, START/STOP */}
          <div className="flex flex-col items-start justify-center text-left gap-0.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={onResetProductionTime}
              title="Production Time (Click to reset)"
              className="text-[13.5px] leading-tight tracking-wider text-studio-pri-hi hover:text-white transition-colors"
            >
              {formatTimer(productionSeconds)}
            </button>
            <span
              title="System Time"
              className="text-[11px] font-semibold leading-tight tracking-wider text-zinc-200"
            >
              {systemTimeStr}
            </span>
            <button
              type="button"
              onClick={onToggleProductionRunning}
              title={isProductionRunning ? 'Stop Production Timer' : 'Start Production Timer'}
              className={`mt-0.5 px-2.5 py-0.5 rounded border text-[9px] font-sans font-semibold tracking-wider flex items-center justify-center gap-1 transition-all duration-150 ${
                isProductionRunning
                  ? 'bg-studio-sec/80 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                  : 'bg-zinc-900/90 hover:bg-studio-sec/70 hover:backdrop-blur-md text-zinc-200 hover:text-white border-white/10 hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
              }`}
            >
              {isProductionRunning ? (
                <>
                  <Square className="w-2 h-2 fill-current" />
                  <span>STOP</span>
                </>
              ) : (
                <>
                  <Play className="w-2 h-2 fill-current" />
                  <span>START</span>
                </>
              )}
            </button>
          </div>

          <div className="w-px self-stretch bg-white/[0.08] shrink-0" aria-hidden="true" />

          {/* Right Side: Live Stream Channel Tally Indicators (S1–S4) */}
          <div
            aria-label="Live streaming channels"
            className="grid grid-cols-2 gap-1 shrink-0"
          >
            {[1, 2, 3, 4].map((num) => {
              const slot =
                streamSlots.find((s) => s.slotNumber === num) ||
                streamSlots[num - 1];
              const state: StreamConnectionState = slot
                ? slotStreamStates[slot.id] || 'idle'
                : 'idle';
              const health = slot ? slotStreamHealth[slot.id] || 'idle' : 'idle';
              const isSlotError = state === 'error' || health === 'error';
              const isSlotWeak = !isSlotError && (state === 'connecting' || (state === 'live' && health === 'weak'));
              const isSlotStrong = !isSlotError && !isSlotWeak && state === 'live';
              const channelName = slot?.destinationName?.trim() || `Stream ${num}`;
              const statusLabel = isSlotError
                ? 'Error'
                : isSlotWeak
                ? state === 'connecting'
                  ? 'Connecting'
                  : 'Weak / Dropping frames'
                : isSlotStrong
                ? 'LIVE · Strong'
                : 'Off';

              return (
                <div
                  key={num}
                  title={`${channelName} (S${num}) — ${statusLabel}`}
                  aria-label={`Stream channel S${num}: ${statusLabel}`}
                  data-state={isSlotError ? 'error' : isSlotWeak ? 'weak' : isSlotStrong ? 'strong' : 'idle'}
                  className={`px-1.5 py-1 rounded border flex items-center justify-center gap-1 text-[9.5px] font-semibold tracking-wide leading-none transition-all duration-150 select-none ${
                    isSlotStrong
                      ? 'bg-emerald-600/90 border-emerald-400/90 text-white shadow-[0_0_10px_rgba(16,185,129,0.55),inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : isSlotWeak
                      ? 'bg-amber-500/85 border-amber-300 text-zinc-950 shadow-[0_0_10px_rgba(245,158,11,0.65)] animate-[pulse_0.65s_ease-in-out_infinite]'
                      : isSlotError
                      ? 'bg-red-600/90 border-red-400/90 text-white shadow-[0_0_10px_rgba(239,68,68,0.6)]'
                      : 'bg-zinc-900/90 border-white/[0.08] text-zinc-500'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isSlotStrong
                        ? 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.95)]'
                        : isSlotWeak
                        ? 'bg-zinc-950'
                        : isSlotError
                        ? 'bg-white'
                        : 'bg-zinc-700'
                    }`}
                  />
                  <span>S{num}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* MAIN PROGRAM MONITOR */}
      <div className="flex flex-col bg-zinc-900/75 backdrop-blur-md border border-white/[0.09] rounded-lg overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_10px_28px_rgba(0,0,0,0.5)]">
        <div
          style={{
            backgroundColor: `${outputColor}2b`,
            borderBottomColor: `${outputColor}70`,
          }}
          className="flex items-center justify-between px-2 py-1 border-b shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              style={{ backgroundColor: outputColor }}
              className="px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-white rounded shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] whitespace-nowrap shrink-0"
            >
              PROGRAM
            </span>
            <span className="text-[11px] font-medium text-white truncate">
              {isReplayActive
                ? `INSTANT REPLAY (${replaySpeed}x)`
                : programInput
                ? `${programInput.number}. ${programInput.name}`
                : 'No Output'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isReplayActive && (
              <button
                type="button"
                onClick={onStopReplay}
                className="px-2 py-0.5 text-[10px] font-medium bg-amber-600 hover:bg-amber-500 text-white rounded flex items-center gap-1 transition-colors"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                Exit Replay
              </button>
            )}
            <span className="text-[10px] font-mono-tabular text-red-200">
              {overlays.filter((o) => o.active).length > 0 && (
                <span className="text-amber-300 inline-flex items-center gap-1">
                  <Layers className="w-2.5 h-2.5" />
                  {overlays.filter((o) => o.active).length} OVL
                </span>
              )}
            </span>
          </div>
        </div>

        <div className="flex-1 min-h-0 p-1 bg-studio-bg/85 flex items-center justify-center gap-1">
          <div className="flex-1 min-w-0 h-full flex items-center justify-center">
            <div
              style={{
                boxShadow: `0 0 0 1px ${outputColor}b3`,
              }}
              className={`relative ${
                outputAspectRatio === 'Vertical' ? 'h-full max-h-[260px]' : 'w-full'
              } ${aspectClass} bg-black rounded-[6px] overflow-hidden ${
                hideCursor ? 'cursor-none' : ''
              }`}
            >
              <canvas
                ref={programCanvasRef}
                width={960}
                height={540}
                className="w-full h-full block"
              />
              {programBrowserUrl && (
                <iframe
                  src={programBrowserUrl}
                  title={programInput?.name || 'Browser Program'}
                  sandbox="allow-scripts allow-same-origin"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full border-0 bg-white pointer-events-none"
                />
              )}
            </div>
          </div>

          {/* Stereo L/R Peak Meter Ladder */}
          <div className="w-4 self-stretch bg-studio-bg/95 border border-white/[0.08] rounded-md p-0.5 flex gap-0.5 shrink-0 shadow-inner">
            {[masterLevels.left, masterLevels.right].map((lvl, idx) => (
              <div
                key={idx}
                className="flex-1 bg-zinc-900 rounded-sm relative overflow-hidden flex flex-col justify-end"
              >
                <div
                  style={{ height: `${Math.min(100, Math.round(lvl * 100))}%` }}
                  className={`w-full transition-[height] duration-75 ${
                    lvl > 0.86
                      ? 'bg-red-500'
                      : lvl > 0.65
                      ? 'bg-amber-400'
                      : 'bg-emerald-500'
                  }`}
                />
              </div>
            ))}
          </div>
        </div>

        <MediaTransportBar
          input={programInput}
          accent="red"
          currentTime={programTime?.currentTime ?? 0}
          duration={programTime?.duration ?? 0}
          onRestart={onMediaRestart}
          onStepSeek={onMediaStepSeek}
          onSeek={onMediaSeek}
          onPrev={onMediaPrev}
          onNext={onMediaNext}
          onTogglePlay={onToggleInputPlay}
          onStop={onMediaStop}
          onToggleLoop={onToggleInputLoop}
        />

        {/* Program Status Bar */}
        <div className="flex items-center justify-between px-2.5 py-1 text-[10px] text-zinc-400 font-mono-tabular bg-studio-bg/90 border-t border-white/[0.06] gap-2">
          <div className="flex items-center gap-2">
            <span>{programInput?.type.toUpperCase() || 'IDLE'} · PGM OUTPUT</span>
            {mainStreamState === 'connecting' && (
              <span className="text-amber-400">CONNECTING...</span>
            )}
            {isStreaming && mainStreamState !== 'connecting' && (
              <span className="text-red-400">
                ON AIR{activeStreamCount > 1 ? ` (${activeStreamCount} DEST)` : ''} · LIVE{' '}
                {formatTimer(streamSeconds)}
              </span>
            )}
            {mainStreamState === 'error' && !isStreaming && (
              <span className="text-rose-400">STREAM ERROR</span>
            )}
            {isRecording && (
              <span className="text-red-400">REC {formatTimer(recordingSeconds)}</span>
            )}
          </div>
          <div className="flex items-center gap-1 text-emerald-400/90">
            <Play className="w-2.5 h-2.5" />
            <span>{outputResolutionLabel}</span>
          </div>
        </div>
      </div>

      {/* VERTICAL PROGRAM WINDOW (Aitum Vertical 9:16 for TikTok / Instagram Live) */}
      <div className="flex flex-col bg-zinc-900/75 backdrop-blur-md border border-white/[0.09] rounded-lg overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_10px_28px_rgba(0,0,0,0.5)]">
        <div className="flex items-center px-2 py-1 bg-fuchsia-950/90 border-b border-fuchsia-800/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <span className="px-1.5 py-0.5 text-[10px] font-semibold tracking-wider bg-fuchsia-600 text-white rounded shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] whitespace-nowrap shrink-0 flex items-center gap-1">
            <Smartphone className="w-2.5 h-2.5" />
            VERTICAL
          </span>
        </div>

        {/* 9:16 Portrait Canvas Viewport (fills available space around it) */}
        <div className="flex-1 min-h-0 p-1 bg-studio-bg/85 flex">
          <div className="relative w-full h-[280px] lg:h-full bg-black rounded-md overflow-hidden ring-1 ring-fuchsia-500/70 shadow-inner">
            <canvas
              ref={verticalCanvasRef}
              width={540}
              height={960}
              className="w-full h-full block object-cover"
            />
            {verticalStreamState === 'connecting' && (
              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[8.5px] font-mono-tabular bg-amber-600 text-white rounded shadow">
                CONN...
              </span>
            )}
            {isVerticalStreaming && verticalStreamState !== 'connecting' && (
              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[8.5px] font-mono-tabular bg-red-600 text-white rounded shadow">
                LIVE {formatTimer(verticalStreamSeconds)}
              </span>
            )}
            {verticalStreamState === 'error' && !isVerticalStreaming && (
              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[8.5px] font-mono-tabular bg-rose-700 text-white rounded shadow">
                ERR
              </span>
            )}
            {isVerticalRecording && (
              <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 text-[8.5px] font-mono-tabular bg-amber-600 text-white rounded shadow">
                REC {formatTimer(verticalRecordingSeconds)}
              </span>
            )}
            <span className="absolute bottom-1 right-1 px-1 py-0.5 text-[8px] font-mono-tabular bg-zinc-950/80 text-fuchsia-200 rounded border border-fuchsia-500/30">
              9:16
            </span>
          </div>
        </div>

        {/* Aitum Vertical Symbol Feature Buttons under the Vertical Window */}
        <div className="p-1.5 bg-studio-bg/95 border-t border-white/[0.07] grid grid-cols-6 gap-1">
          <button
            type="button"
            onClick={onToggleVerticalStreaming}
            title={
              isVerticalStreaming
                ? `Stop ${platformBadge} Vertical Stream (${formatTimer(verticalStreamSeconds)})`
                : `Start ${platformBadge} Vertical Stream`
            }
            aria-label={`Stream Vertical to ${platformBadge}`}
            className={`h-7 rounded border flex items-center justify-center transition-all ${
              isVerticalStreaming
                ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                : 'bg-zinc-900 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-zinc-200 hover:text-white border-white/10'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleVerticalRecording}
            title={
              isVerticalRecording
                ? `Stop Vertical Recording (${formatTimer(verticalRecordingSeconds)})`
                : 'Record Vertical 9:16 Video'
            }
            aria-label={isVerticalRecording ? 'Stop Vertical Recording' : 'Record Vertical Video'}
            className={`h-7 rounded border flex items-center justify-center transition-all ${
              isVerticalRecording
                ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                : 'bg-zinc-900 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-zinc-200 hover:text-white border-white/10'
            }`}
          >
            {isVerticalRecording ? (
              <Square className="w-3 h-3 fill-current" />
            ) : (
              <Disc className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onSaveVerticalBacktrack}
            title={`Save Vertical Backtrack Clip (${Math.round(verticalBacktrackCount / 10)}s buffered)`}
            aria-label="Save Vertical Backtrack Clip"
            className="h-7 rounded border bg-zinc-900 hover:bg-studio-sec/70 hover:backdrop-blur-md text-zinc-200 hover:text-white border-white/10 hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] flex items-center justify-center transition-all"
          >
            <History className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleVerticalLink}
            title={
              verticalConfig.linkedToProgram
                ? 'Linked to Main Program (Click for independent scene)'
                : `Independent Scene: ${verticalSourceInput?.name || 'None'} (Click to link to Program)`
            }
            aria-label="Toggle Link to Main Program"
            className={`h-7 rounded border flex items-center justify-center transition-all ${
              verticalConfig.linkedToProgram
                ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                : 'bg-zinc-900 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-zinc-200 hover:text-white border-white/10'
            }`}
          >
            {verticalConfig.linkedToProgram ? (
              <Link2 className="w-3.5 h-3.5" />
            ) : (
              <Unlink className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleVerticalFit}
            title={
              verticalConfig.fitMode === 'cover'
                ? 'Fill 9:16 Crop (Click for Fit 16:9)'
                : 'Fit 16:9 Inside 9:16 (Click for Fill 9:16)'
            }
            aria-label="Toggle Vertical Crop or Fit Framing"
            className={`h-7 rounded border flex items-center justify-center transition-all ${
              verticalConfig.fitMode === 'cover'
                ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)]'
                : 'bg-zinc-900 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-zinc-200 hover:text-white border-white/10'
            }`}
          >
            <Crop className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onOpenVerticalSettings}
            title={`Vertical Settings (${platformBadge} / Scene / RTMP)`}
            aria-label="Vertical Settings"
            onContextMenu={(e) => {
              e.preventDefault();
              onCycleVerticalPlatform();
            }}
            className="h-7 rounded border bg-zinc-900 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-zinc-200 hover:text-white border-white/10 flex items-center justify-center transition-all"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
};
