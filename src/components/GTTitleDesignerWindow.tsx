import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
  Grid,
  Hash,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Lock,
  Minus,
  MoveHorizontal,
  Pause,
  Play,
  Plus,
  QrCode,
  Radio,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Sparkles,
  Square,
  Trash2,
  Triangle,
  Type,
  Underline,
  Italic,
  Undo2,
  Unlock,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BroadcastInput,
  GTClockMode,
  GTDataRow,
  GTEasingType,
  GTLayer,
  GTLayerType,
  GTLoopEffect,
  GTPolygonShape,
  GTTransitionEffect,
  SavedGraphicPreset,
  TitleConfig,
} from '../types/broadcast';
import {
  convertLegacyTitleToGTConfig,
  createDefaultGTLayer,
  DEFAULT_GT_ANIMATION,
  drawGTComposition,
  GT_FONT_FAMILIES,
  GT_STAGE_H,
  GT_STAGE_W,
  GT_STARTER_TEMPLATES,
  makeGTLayerId,
} from '../engine/gtTitleEngine';
import { drawTitleGraphic } from '../engine/videoCompositor';
import { exportGTZipBlob, importGTTitleFile } from '../engine/gtzipCodec';
import { FloatingStudioWindow } from './FloatingStudioWindow';

export interface GTTitleDesignerWindowProps {
  open: boolean;
  minimized: boolean;
  onMinimize: () => void;
  onClose: () => void;
  onFocus: () => void;
  zIndex: number;
  isFocused: boolean;
  titleInputs: BroadcastInput[];
  onUpdateTitle: (id: string, cfg: TitleConfig) => void;
  onCreateTitleInput: (name: string, cfg: TitleConfig) => string | void;
  onToggleOverlayChannel: (inputId: string, channel: 1 | 2 | 3 | 4) => void;
  activeOverlayInputIds?: Partial<Record<1 | 2 | 3 | 4, string | null>>;
  graphicPresets?: SavedGraphicPreset[];
  onSaveGraphicPreset?: (preset: SavedGraphicPreset) => void;
  onDeleteGraphicPreset?: (id: string) => void;
  onTriggerGraphicLive?: (cfg: TitleConfig, label: string) => void;
  onShowToast?: (msg: string) => void;
}

type LeftTab = 'layers' | 'templates' | 'data';
type RightTab = 'design' | 'transform' | 'animate';
type StageBackdrop = 'alpha' | 'dark' | 'green' | 'bars';
type HandleMode = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'rotate';

const TRANSITION_OPTIONS: { value: GTTransitionEffect; label: string }[] = [
  { value: 'none', label: 'None (Cut)' },
  { value: 'fade', label: 'Fade' },
  { value: 'fly-left', label: 'Fly From Left' },
  { value: 'fly-right', label: 'Fly From Right' },
  { value: 'fly-up', label: 'Fly From Bottom' },
  { value: 'fly-down', label: 'Fly From Top' },
  { value: 'reveal-left', label: 'Wipe Reveal Left' },
  { value: 'reveal-right', label: 'Wipe Reveal Right' },
  { value: 'zoom-in', label: 'Zoom In' },
  { value: 'zoom-out', label: 'Zoom Out' },
  { value: 'flip-x', label: 'Flip Horizontal' },
  { value: 'flip-y', label: 'Flip Vertical' },
  { value: 'bounce-in', label: 'Bounce Pop' },
  { value: 'rotate-in', label: 'Spin In' },
];

const EASING_OPTIONS: { value: GTEasingType; label: string }[] = [
  { value: 'ease-out', label: 'Smooth Ease Out' },
  { value: 'ease-in-out', label: 'Broadcast S-Curve' },
  { value: 'back-out', label: 'Overshoot Snap' },
  { value: 'bounce', label: 'Elastic Bounce' },
  { value: 'linear', label: 'Linear' },
];

const LOOP_EFFECT_OPTIONS: { value: GTLoopEffect; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'shimmer', label: 'Metallic Shimmer Sweep' },
  { value: 'pulse', label: 'Subtle Pulse' },
  { value: 'float', label: 'Gentle Float' },
  { value: 'glow', label: 'Broadcast Neon Glow' },
];

const POLYGON_OPTIONS: { value: GTPolygonShape; label: string }[] = [
  { value: 'slant', label: 'Broadcast Slant' },
  { value: 'chevron', label: 'Chevron' },
  { value: 'arrow', label: 'Arrow' },
  { value: 'ribbon', label: 'Ribbon' },
  { value: 'triangle', label: 'Triangle' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'star', label: '5-Point Star' },
];

const CLOCK_MODE_OPTIONS: { value: GTClockMode; label: string }[] = [
  { value: 'clock-24', label: 'Live Clock (24h)' },
  { value: 'clock-12', label: 'Live Clock (12h AM/PM)' },
  { value: 'date', label: 'Live Broadcast Date' },
  { value: 'countdown', label: 'Countdown Timer' },
  { value: 'stopwatch', label: 'Game / Show Stopwatch' },
];

const ELEMENT_TOOLS: { type: GTLayerType; label: string; icon: React.ReactNode }[] = [
  { type: 'text', label: 'Text', icon: <Type className="w-3.5 h-3.5" /> },
  { type: 'ticker', label: 'Ticker', icon: <MoveHorizontal className="w-3.5 h-3.5" /> },
  { type: 'rectangle', label: 'Rect', icon: <Square className="w-3.5 h-3.5" /> },
  { type: 'ellipse', label: 'Circle', icon: <Circle className="w-3.5 h-3.5" /> },
  { type: 'polygon', label: 'Shape', icon: <Triangle className="w-3.5 h-3.5" /> },
  { type: 'line', label: 'Line', icon: <Minus className="w-3.5 h-3.5" /> },
  { type: 'image', label: 'Image', icon: <ImageIcon className="w-3.5 h-3.5" /> },
  { type: 'clock', label: 'Clock', icon: <Clock className="w-3.5 h-3.5" /> },
  { type: 'counter', label: 'Score', icon: <Hash className="w-3.5 h-3.5" /> },
  { type: 'qrcode', label: 'QR Code', icon: <QrCode className="w-3.5 h-3.5" /> },
  { type: 'badge', label: 'LIVE Tag', icon: <Radio className="w-3.5 h-3.5" /> },
];

const CANVAS_SIZE_PRESETS: { label: string; sub: string; width: number; height: number }[] = [
  { label: '1920 × 1080', sub: 'Full HD 16:9', width: 1920, height: 1080 },
  { label: '1280 × 720', sub: 'HD 720p 16:9', width: 1280, height: 720 },
  { label: '3840 × 2160', sub: '4K UHD 16:9', width: 3840, height: 2160 },
  { label: '1080 × 1920', sub: 'Vertical 9:16', width: 1080, height: 1920 },
  { label: '1080 × 1080', sub: 'Square 1:1', width: 1080, height: 1080 },
  { label: '2560 × 1080', sub: 'Ultrawide 21:9', width: 2560, height: 1080 },
];

function summarizeConfigHeadline(cfg: TitleConfig): { headline: string; subtitle: string } {
  const layers = cfg.gtLayers || [];
  const headLayer =
    layers.find((l) => l.dataFieldKey === 'headline') ||
    layers.find((l) => l.type === 'text');
  const subLayer =
    layers.find((l) => l.dataFieldKey === 'subtitle') ||
    layers.find((l) => l.type === 'ticker') ||
    layers.filter((l) => l.type === 'text')[1];
  return {
    headline: headLayer?.text || cfg.headline || 'Title Studio Graphic',
    subtitle: subLayer?.text || cfg.subtitle || '',
  };
}

function drawStageBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  mode: StageBackdrop
) {
  if (mode === 'dark') {
    ctx.fillStyle = '#090D16';
    ctx.fillRect(0, 0, w, h);
    return;
  }
  if (mode === 'green') {
    ctx.fillStyle = '#00B140';
    ctx.fillRect(0, 0, w, h);
    return;
  }
  if (mode === 'bars') {
    const colors = ['#E2E8F0', '#EAB308', '#06B6D4', '#22C55E', '#D946EF', '#EF4444', '#2563EB'];
    const barW = w / colors.length;
    colors.forEach((c, idx) => {
      ctx.fillStyle = c;
      ctx.fillRect(idx * barW, 0, Math.ceil(barW), h);
    });
    return;
  }
  // Crisp alpha checkerboard
  ctx.fillStyle = '#141926';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1E2538';
  const cell = 24;
  for (let y = 0; y < h; y += cell) {
    for (let x = (Math.floor(y / cell) % 2) * cell; x < w; x += cell * 2) {
      ctx.fillRect(x, y, cell, cell);
    }
  }
}

export const GTTitleDesignerWindow: React.FC<GTTitleDesignerWindowProps> = ({
  open,
  minimized,
  onMinimize,
  onClose,
  onFocus,
  zIndex,
  isFocused,
  titleInputs,
  onUpdateTitle,
  onCreateTitleInput,
  onToggleOverlayChannel,
  activeOverlayInputIds = {},
  graphicPresets = [],
  onSaveGraphicPreset,
  onDeleteGraphicPreset,
  onTriggerGraphicLive,
  onShowToast,
}) => {
  const [selectedInputId, setSelectedInputId] = useState<string>('');
  const [draft, setDraft] = useState<TitleConfig>(() => GT_STARTER_TEMPLATES[0].build());
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(
    () => GT_STARTER_TEMPLATES[0].build().gtLayers?.[4]?.id ?? null
  );
  const [leftTab, setLeftTab] = useState<LeftTab>('layers');
  const [rightTab, setRightTab] = useState<RightTab>('design');
  const [stageBg, setStageBg] = useState<StageBackdrop>('alpha');
  const [showSafeGuides, setShowSafeGuides] = useState<boolean>(true);
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [liveSync, setLiveSync] = useState<boolean>(true);
  const [presetLabel, setPresetLabel] = useState<string>('');
  const [csvDraft, setCsvDraft] = useState<string>('');
  const [showCsvImport, setShowCsvImport] = useState<boolean>(false);
  const [inlineEditLayerId, setInlineEditLayerId] = useState<string | null>(null);
  const [showNewModal, setShowNewModal] = useState<boolean>(false);
  const [newTemplateName, setNewTemplateName] = useState<string>('');
  const [newCanvasW, setNewCanvasW] = useState<number>(1920);
  const [newCanvasH, setNewCanvasH] = useState<number>(1080);
  const [newStarterKind, setNewStarterKind] = useState<'blank' | 'centered'>('centered');
  const [isDragOverTitleFile, setIsDragOverTitleFile] = useState<boolean>(false);

  // Undo / Redo history stacks
  const undoStackRef = useRef<TitleConfig[]>([]);
  const redoStackRef = useRef<TitleConfig[]>([]);
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const imageUploadRef = useRef<HTMLInputElement | null>(null);
  const jsonImportRef = useRef<HTMLInputElement | null>(null);

  const dragOpRef = useRef<{
    mode: HandleMode;
    layerId: string;
    startStageX: number;
    startStageY: number;
    origLayer: GTLayer;
    snapshotBefore: TitleConfig;
  } | null>(null);

  const stageW = draft.gtStageWidth && draft.gtStageWidth > 0 ? draft.gtStageWidth : GT_STAGE_W;
  const stageH = draft.gtStageHeight && draft.gtStageHeight > 0 ? draft.gtStageHeight : GT_STAGE_H;
  const stageAspect = stageW / stageH;
  const previewCanvasW = stageW >= stageH ? 1280 : Math.max(360, Math.round(1280 * stageAspect));
  const previewCanvasH = stageH > stageW ? 1280 : Math.max(360, Math.round(1280 / stageAspect));
  const baseMaxStageW = stageAspect >= 1 ? 960 : Math.round(540 * stageAspect);

  const layers = useMemo(() => draft.gtLayers ?? [], [draft.gtLayers]);
  const selectedLayer = useMemo(
    () => layers.find((l) => l.id === selectedLayerId) ?? null,
    [layers, selectedLayerId]
  );

  // Keep selectedLayerId valid whenever layers change
  useEffect(() => {
    if (selectedLayerId && !layers.some((l) => l.id === selectedLayerId)) {
      setSelectedLayerId(layers[layers.length - 1]?.id ?? null);
    }
  }, [layers, selectedLayerId]);

  // Load selected title input when switching dropdown
  const loadFromInput = useCallback(
    (inputId: string) => {
      setSelectedInputId(inputId);
      const found = titleInputs.find((t) => t.id === inputId);
      if (found?.titleConfig) {
        const converted = convertLegacyTitleToGTConfig(found.titleConfig);
        setDraft(converted);
        setSelectedLayerId(converted.gtLayers?.[converted.gtLayers.length - 1]?.id ?? null);
        undoStackRef.current = [];
        redoStackRef.current = [];
        setHistoryCounts({ undo: 0, redo: 0 });
      }
    },
    [titleInputs]
  );

  // Initialize selection if window opens with existing title inputs
  useEffect(() => {
    if (!open) return;
    if (!selectedInputId && titleInputs.length > 0) {
      const first = titleInputs[0];
      if (first?.titleConfig) {
        setSelectedInputId(first.id);
        const converted = convertLegacyTitleToGTConfig(first.titleConfig);
        setDraft(converted);
        setSelectedLayerId(converted.gtLayers?.[converted.gtLayers.length - 1]?.id ?? null);
      }
    }
  }, [open, selectedInputId, titleInputs]);

  // Commit draft update with optional Undo snapshot and optional live sync to selected input
  const commitDraft = useCallback(
    (updater: (prev: TitleConfig) => TitleConfig, pushUndo = true) => {
      setDraft((prev) => {
        if (pushUndo) {
          undoStackRef.current = [...undoStackRef.current.slice(-39), prev];
          redoStackRef.current = [];
          setHistoryCounts({ undo: undoStackRef.current.length, redo: 0 });
        }
        const nextRaw = updater(prev);
        const summary = summarizeConfigHeadline(nextRaw);
        const next: TitleConfig = {
          ...nextRaw,
          gtMode: true,
          template: 'gt-custom',
          headline: summary.headline,
          subtitle: summary.subtitle,
        };
        if (liveSync && selectedInputId && titleInputs.some((i) => i.id === selectedInputId)) {
          onUpdateTitle(selectedInputId, next);
        }
        return next;
      });
    },
    [liveSync, selectedInputId, titleInputs, onUpdateTitle]
  );

  const handleUndo = useCallback(() => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const prevState = stack[stack.length - 1];
    undoStackRef.current = stack.slice(0, -1);
    setDraft((curr) => {
      redoStackRef.current = [...redoStackRef.current.slice(-39), curr];
      setHistoryCounts({ undo: undoStackRef.current.length, redo: redoStackRef.current.length });
      if (liveSync && selectedInputId) onUpdateTitle(selectedInputId, prevState);
      return prevState;
    });
  }, [liveSync, selectedInputId, onUpdateTitle]);

  const handleRedo = useCallback(() => {
    const stack = redoStackRef.current;
    if (stack.length === 0) return;
    const nextState = stack[stack.length - 1];
    redoStackRef.current = stack.slice(0, -1);
    setDraft((curr) => {
      undoStackRef.current = [...undoStackRef.current.slice(-39), curr];
      setHistoryCounts({ undo: undoStackRef.current.length, redo: redoStackRef.current.length });
      if (liveSync && selectedInputId) onUpdateTitle(selectedInputId, nextState);
      return nextState;
    });
  }, [liveSync, selectedInputId, onUpdateTitle]);

  const updateLayer = useCallback(
    (layerId: string, patch: Partial<GTLayer>, pushUndo = true) => {
      commitDraft(
        (prev) => ({
          ...prev,
          gtLayers: (prev.gtLayers || []).map((l) =>
            l.id === layerId ? { ...l, ...patch } : l
          ),
        }),
        pushUndo
      );
    },
    [commitDraft]
  );

  const updateLayerAnim = useCallback(
    (layerId: string, patch: Partial<GTLayer['animation']>) => {
      commitDraft((prev) => ({
        ...prev,
        gtLayers: (prev.gtLayers || []).map((l) =>
          l.id === layerId ? { ...l, animation: { ...l.animation, ...patch } } : l
        ),
      }));
    },
    [commitDraft]
  );

  const addLayer = useCallback(
    (type: GTLayerType) => {
      const layer = createDefaultGTLayer(type);
      commitDraft((prev) => ({
        ...prev,
        gtLayers: [...(prev.gtLayers || []), layer],
      }));
      setSelectedLayerId(layer.id);
      setRightTab('design');
    },
    [commitDraft]
  );

  const duplicateSelectedLayer = useCallback(() => {
    if (!selectedLayer) return;
    const copy: GTLayer = {
      ...selectedLayer,
      id: makeGTLayerId('dup'),
      name: `${selectedLayer.name} Copy`,
      x: Math.min(stageW - 60, selectedLayer.x + 28),
      y: Math.min(stageH - 40, selectedLayer.y + 28),
      animation: { ...selectedLayer.animation },
    };
    commitDraft((prev) => ({
      ...prev,
      gtLayers: [...(prev.gtLayers || []), copy],
    }));
    setSelectedLayerId(copy.id);
  }, [selectedLayer, commitDraft, stageW, stageH]);

  const deleteLayer = useCallback(
    (layerId: string) => {
      commitDraft((prev) => ({
        ...prev,
        gtLayers: (prev.gtLayers || []).filter((l) => l.id !== layerId),
      }));
      if (selectedLayerId === layerId) {
        setSelectedLayerId(null);
      }
    },
    [commitDraft, selectedLayerId]
  );

  const moveLayerOrder = useCallback(
    (layerId: string, dir: 'up' | 'down' | 'front' | 'back') => {
      commitDraft((prev) => {
        const arr = [...(prev.gtLayers || [])];
        const idx = arr.findIndex((l) => l.id === layerId);
        if (idx === -1) return prev;
        const [item] = arr.splice(idx, 1);
        if (dir === 'front') arr.push(item);
        else if (dir === 'back') arr.unshift(item);
        else if (dir === 'up') arr.splice(Math.min(arr.length, idx + 1), 0, item);
        else arr.splice(Math.max(0, idx - 1), 0, item);
        return { ...prev, gtLayers: arr };
      });
    },
    [commitDraft]
  );

  const triggerAnimation = useCallback(
    (direction: 'in' | 'out') => {
      commitDraft(
        (prev) => ({
          ...prev,
          gtAnimationState: direction,
          gtAnimationTriggerMs: performance.now(),
        }),
        false
      );
    },
    [commitDraft]
  );

  const alignSelectedLayer = useCallback(
    (mode: 'left' | 'center-h' | 'right' | 'top' | 'middle-v' | 'bottom' | 'full' | 'center-both') => {
      if (!selectedLayer) return;
      const safeX = Math.round(stageW * 0.05);
      const safeY = Math.round(stageH * 0.05);
      const patch: Partial<GTLayer> = {};
      if (mode === 'left') patch.x = safeX;
      else if (mode === 'center-h') patch.x = Math.round((stageW - selectedLayer.width) / 2);
      else if (mode === 'right') patch.x = Math.round(stageW - selectedLayer.width - safeX);
      else if (mode === 'top') patch.y = safeY;
      else if (mode === 'middle-v') patch.y = Math.round((stageH - selectedLayer.height) / 2);
      else if (mode === 'bottom') patch.y = Math.round(stageH - selectedLayer.height - safeY);
      else if (mode === 'center-both') {
        patch.x = Math.round((stageW - selectedLayer.width) / 2);
        patch.y = Math.round((stageH - selectedLayer.height) / 2);
      } else if (mode === 'full') {
        patch.x = 0;
        patch.y = 0;
        patch.width = stageW;
        patch.height = stageH;
      }
      updateLayer(selectedLayer.id, patch);
    },
    [selectedLayer, updateLayer, stageW, stageH]
  );

  // Create a fresh template canvas at chosen resolution
  const handleCreateNewTemplate = useCallback(() => {
    const w = Math.max(320, Math.min(7680, Math.round(newCanvasW || 1920)));
    const h = Math.max(240, Math.min(7680, Math.round(newCanvasH || 1080)));
    const label = newTemplateName.trim() || `Title ${w}×${h}`;
    const starterLayers: GTLayer[] = [];
    if (newStarterKind === 'centered') {
      const boxW = Math.round(w * 0.82);
      const boxH = Math.round(h * 0.24);
      const boxX = Math.round((w - boxW) / 2);
      const boxY = Math.round(h * 0.68);
      const headlineSize = Math.max(28, Math.round(Math.min(w, h) * 0.056));
      const subtitleSize = Math.max(18, Math.round(headlineSize * 0.56));
      starterLayers.push(
        {
          id: makeGTLayerId('bg'),
          name: 'Backdrop Card',
          type: 'rectangle',
          x: boxX,
          y: boxY,
          width: boxW,
          height: boxH,
          rotation: 0,
          opacity: 0.86,
          visible: true,
          locked: false,
          fillType: 'solid',
          fillColor: '#0B1120',
          borderRadius: 16,
          strokeWidth: 2,
          strokeColor: '#38BDF8',
          animation: DEFAULT_GT_ANIMATION(),
        },
        {
          id: makeGTLayerId('head'),
          name: 'Headline',
          type: 'text',
          dataFieldKey: 'headline',
          text: label,
          x: Math.round(boxX + boxW * 0.05),
          y: Math.round(boxY + boxH * 0.16),
          width: Math.round(boxW * 0.9),
          height: Math.round(boxH * 0.42),
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          fillType: 'solid',
          fillColor: '#FFFFFF',
          fontFamily: GT_FONT_FAMILIES[0].value,
          fontSize: headlineSize,
          fontWeight: 700,
          textAlign: 'center',
          autoFit: true,
          animation: DEFAULT_GT_ANIMATION(),
        },
        {
          id: makeGTLayerId('sub'),
          name: 'Subtitle',
          type: 'text',
          dataFieldKey: 'subtitle',
          text: 'Subtitle or Scripture Reference',
          x: Math.round(boxX + boxW * 0.05),
          y: Math.round(boxY + boxH * 0.6),
          width: Math.round(boxW * 0.9),
          height: Math.round(boxH * 0.28),
          rotation: 0,
          opacity: 0.92,
          visible: true,
          locked: false,
          fillType: 'solid',
          fillColor: '#93C5FD',
          fontFamily: GT_FONT_FAMILIES[0].value,
          fontSize: subtitleSize,
          fontWeight: 600,
          textAlign: 'center',
          autoFit: true,
          animation: DEFAULT_GT_ANIMATION(),
        }
      );
    }
    const fresh: TitleConfig = {
      template: 'gt-custom',
      gtMode: true,
      gtStageWidth: w,
      gtStageHeight: h,
      headline: label,
      subtitle: newStarterKind === 'centered' ? 'Subtitle or Scripture Reference' : '',
      accentColor: '#38BDF8',
      bgColor: '#0B1120',
      textColor: '#FFFFFF',
      gtLayers: starterLayers,
      gtAnimationState: 'in',
      gtAnimationTriggerMs: performance.now(),
    };
    setSelectedInputId('');
    setDraft(fresh);
    setSelectedLayerId(starterLayers[1]?.id ?? starterLayers[0]?.id ?? null);
    undoStackRef.current = [];
    redoStackRef.current = [];
    setHistoryCounts({ undo: 0, redo: 0 });
    setShowNewModal(false);
    setNewTemplateName('');
    onShowToast?.(`Created new ${w}×${h} Title Studio template`);
  }, [newCanvasW, newCanvasH, newTemplateName, newStarterKind, onShowToast]);

  // Keyboard shortcuts when Title Designer is focused
  useEffect(() => {
    if (!open || minimized || !isFocused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = Boolean(target?.closest('input, textarea, select'));
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (!inInput) {
          e.preventDefault();
          if (e.shiftKey) handleRedo();
          else handleUndo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        if (!inInput) {
          e.preventDefault();
          handleRedo();
        }
        return;
      }
      if (inInput || inlineEditLayerId) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && selectedLayer) {
        e.preventDefault();
        duplicateSelectedLayer();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedLayer && !selectedLayer.locked) {
        e.preventDefault();
        deleteLayer(selectedLayer.id);
        return;
      }
      if (selectedLayer && !selectedLayer.locked) {
        const step = e.shiftKey ? 10 : 1;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          updateLayer(selectedLayer.id, { x: selectedLayer.x - step }, false);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          updateLayer(selectedLayer.id, { x: selectedLayer.x + step }, false);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          updateLayer(selectedLayer.id, { y: selectedLayer.y - step }, false);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          updateLayer(selectedLayer.id, { y: selectedLayer.y + step }, false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    open,
    minimized,
    isFocused,
    selectedLayer,
    inlineEditLayerId,
    handleUndo,
    handleRedo,
    duplicateSelectedLayer,
    deleteLayer,
    updateLayer,
  ]);

  // 60fps Canvas Render Loop
  useEffect(() => {
    if (!open || minimized) return;
    let raf = 0;
    const render = () => {
      const c = canvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, c.width, c.height);
          drawStageBackdrop(ctx, c.width, c.height, stageBg);
          drawTitleGraphic(ctx, c.width, c.height, draft, performance.now());

          // Draw Broadcast Safe Guides (Action Safe 90% + Title Safe 80% + Center Crosshair)
          if (showSafeGuides) {
            ctx.save();
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
            ctx.lineWidth = 1;
            ctx.setLineDash([6, 4]);
            ctx.strokeRect(c.width * 0.05, c.height * 0.05, c.width * 0.9, c.height * 0.9);
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
            ctx.strokeRect(c.width * 0.1, c.height * 0.1, c.width * 0.8, c.height * 0.8);
            ctx.setLineDash([3, 5]);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
            ctx.beginPath();
            ctx.moveTo(c.width / 2, 0);
            ctx.lineTo(c.width / 2, c.height);
            ctx.moveTo(0, c.height / 2);
            ctx.lineTo(c.width, c.height / 2);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [open, minimized, draft, stageBg, showSafeGuides]);

  // Convert client pointer position to virtual stage coordinates
  const clientToStage = (clientX: number, clientY: number) => {
    const box = stageBoxRef.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return { sx: 0, sy: 0 };
    return {
      sx: ((clientX - box.left) / box.width) * stageW,
      sy: ((clientY - box.top) / box.height) * stageH,
    };
  };

  const snapValue = (v: number, centerTarget?: number) => {
    if (!snapEnabled) return Math.round(v);
    if (centerTarget !== undefined && Math.abs(v - centerTarget) < 16) {
      return Math.round(centerTarget);
    }
    return Math.round(v / 10) * 10;
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    setInlineEditLayerId(null);
    const { sx, sy } = clientToStage(e.clientX, e.clientY);

    // Hit-test topmost unlocked visible layer
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      if (!l.visible) continue;
      if (sx >= l.x && sx <= l.x + l.width && sy >= l.y && sy <= l.y + l.height) {
        setSelectedLayerId(l.id);
        if (!l.locked) {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragOpRef.current = {
            mode: 'move',
            layerId: l.id,
            startStageX: sx,
            startStageY: sy,
            origLayer: { ...l },
            snapshotBefore: draft,
          };
        }
        return;
      }
    }
    setSelectedLayerId(null);
  };

  const beginHandleDrag = (
    e: React.PointerEvent<HTMLElement>,
    mode: HandleMode,
    layer: GTLayer
  ) => {
    if (e.button !== 0 || layer.locked) return;
    e.stopPropagation();
    e.preventDefault();
    const { sx, sy } = clientToStage(e.clientX, e.clientY);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragOpRef.current = {
      mode,
      layerId: layer.id,
      startStageX: sx,
      startStageY: sy,
      origLayer: { ...layer },
      snapshotBefore: draft,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const op = dragOpRef.current;
    if (!op) return;
    const { sx, sy } = clientToStage(e.clientX, e.clientY);
    const dx = sx - op.startStageX;
    const dy = sy - op.startStageY;
    const orig = op.origLayer;

    if (op.mode === 'move') {
      const nextX = snapValue(orig.x + dx, (stageW - orig.width) / 2);
      const nextY = snapValue(orig.y + dy, (stageH - orig.height) / 2);
      updateLayer(op.layerId, { x: nextX, y: nextY }, false);
      return;
    }

    if (op.mode === 'rotate') {
      const cx = orig.x + orig.width / 2;
      const cy = orig.y + orig.height / 2;
      const angleRad = Math.atan2(sy - cy, sx - cx);
      let deg = Math.round((angleRad * 180) / Math.PI + 90);
      if (snapEnabled && Math.abs(deg % 15) <= 3) {
        deg = Math.round(deg / 15) * 15;
      }
      updateLayer(op.layerId, { rotation: deg }, false);
      return;
    }

    let x = orig.x;
    let y = orig.y;
    let width = orig.width;
    let height = orig.height;
    const minW = 24;
    const minH = 12;

    if (op.mode.includes('e')) width = Math.max(minW, snapValue(orig.width + dx));
    if (op.mode.includes('s')) height = Math.max(minH, snapValue(orig.height + dy));
    if (op.mode.includes('w')) {
      const nextW = Math.max(minW, snapValue(orig.width - dx));
      x = orig.x + (orig.width - nextW);
      width = nextW;
    }
    if (op.mode.includes('n')) {
      const nextH = Math.max(minH, snapValue(orig.height - dy));
      y = orig.y + (orig.height - nextH);
      height = nextH;
    }

    updateLayer(op.layerId, { x, y, width, height }, false);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const op = dragOpRef.current;
    if (!op) return;
    dragOpRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    // Push the pre-drag snapshot once so a full drag is a single Undo step
    undoStackRef.current = [...undoStackRef.current.slice(-39), op.snapshotBefore];
    redoStackRef.current = [];
    setHistoryCounts({ undo: undoStackRef.current.length, redo: 0 });
  };

  // Export transparent PNG at current template dimensions
  const handleExportPng = () => {
    const off = document.createElement('canvas');
    off.width = stageW;
    off.height = stageH;
    const ctx = off.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, off.width, off.height);
    drawGTComposition(ctx, off.width, off.height, { ...draft, gtAnimationTriggerMs: undefined }, performance.now());
    const url = off.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(draft.headline || 'title-studio').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
    a.click();
    onShowToast?.(`Exported ${stageW}×${stageH} transparent PNG title`);
  };

  // Export .gtjson template
  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(draft.headline || 'title-studio').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.gtjson`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onShowToast?.('Exported Title Studio template (.gtjson)');
  };

  // Render a small PNG thumbnail Uint8Array for .gtzip export
  const renderThumbnailPngBytes = useCallback((): Uint8Array | null => {
    try {
      const thumbW = stageW >= stageH ? 480 : Math.max(180, Math.round(480 * (stageW / stageH)));
      const thumbH = stageH > stageW ? 480 : Math.max(180, Math.round(480 / (stageW / stageH)));
      const off = document.createElement('canvas');
      off.width = thumbW;
      off.height = thumbH;
      const ctx = off.getContext('2d');
      if (!ctx) return null;
      ctx.clearRect(0, 0, thumbW, thumbH);
      drawGTComposition(
        ctx,
        thumbW,
        thumbH,
        { ...draft, gtAnimationTriggerMs: undefined },
        performance.now()
      );
      const dataUrl = off.toDataURL('image/png');
      const b64 = dataUrl.split(',')[1];
      if (!b64) return null;
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    } catch {
      return null;
    }
  }, [draft, stageW, stageH]);

  // Export .gtzip package (vMix GT XML + embedded images + thumbnail + lossless sidecar)
  const handleExportGtzip = () => {
    try {
      const blob = exportGTZipBlob(draft, { thumbnailPng: renderThumbnailPngBytes() });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(draft.headline || 'title-studio').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.gtzip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onShowToast?.('Exported GT Title Designer package (.gtzip)');
    } catch (err) {
      onShowToast?.(
        `Failed to export .gtzip: ${err instanceof Error ? err.message : 'unknown error'}`
      );
    }
  };

  // Shared importer for .gtzip, .gt, .xaml, .xml, .gtjson, .json
  const loadGTTitleFile = useCallback(
    async (file: File) => {
      try {
        const res = await importGTTitleFile(file);
        setSelectedInputId('');
        commitDraft(() => res.config);
        const topLayer = res.config.gtLayers?.[res.config.gtLayers.length - 1];
        setSelectedLayerId(topLayer?.id ?? null);
        setLeftTab('layers');
        const parts = [`${res.layerCount} layer${res.layerCount === 1 ? '' : 's'}`];
        if (res.imageCount > 0) {
          parts.push(`${res.imageCount} image${res.imageCount === 1 ? '' : 's'}`);
        }
        const warnSuffix =
          res.warnings.length > 0 ? ` (${res.warnings.length} warning${res.warnings.length === 1 ? '' : 's'})` : '';
        onShowToast?.(
          `Imported ${res.format.toUpperCase()}: ${file.name} — ${parts.join(', ')}${warnSuffix}`
        );
      } catch (err) {
        onShowToast?.(
          `Could not import ${file.name}: ${err instanceof Error ? err.message : 'invalid GT file'}`
        );
      }
    },
    [commitDraft, onShowToast]
  );

  // Import .gtzip / .gt / .xaml / .xml / .gtjson template
  const handleImportTitleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void loadGTTitleFile(file);
    e.target.value = '';
  };

  // Upload image into selected image layer (or create new image layer)
  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      if (selectedLayer && selectedLayer.type === 'image') {
        updateLayer(selectedLayer.id, { imageDataUrl: dataUrl, name: file.name.replace(/\.[^.]+$/, '') });
      } else {
        const imgLayer = createDefaultGTLayer('image');
        imgLayer.imageDataUrl = dataUrl;
        imgLayer.name = file.name.replace(/\.[^.]+$/, '') || 'Logo';
        commitDraft((prev) => ({
          ...prev,
          gtLayers: [...(prev.gtLayers || []), imgLayer],
        }));
        setSelectedLayerId(imgLayer.id);
      }
      onShowToast?.(`Loaded image: ${file.name}`);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Data Sources helpers
  const dataFieldKeys = useMemo(() => {
    const keys = new Set<string>();
    layers.forEach((l) => {
      if (l.dataFieldKey && l.dataFieldKey.trim()) keys.add(l.dataFieldKey.trim());
    });
    return Array.from(keys);
  }, [layers]);

  const dataRows = draft.gtDataRows ?? [];
  const activeRowIndex = draft.gtActiveRowIndex ?? 0;

  const handleSelectDataRow = (idx: number) => {
    if (dataRows.length === 0) return;
    const clamped = Math.max(0, Math.min(dataRows.length - 1, idx));
    const row = dataRows[clamped];
    commitDraft((prev) => ({
      ...prev,
      gtActiveRowIndex: clamped,
      gtLayers: (prev.gtLayers || []).map((l) => {
        if (!l.dataFieldKey || !row.values[l.dataFieldKey]) return l;
        const val = row.values[l.dataFieldKey];
        if (l.type === 'counter') return { ...l, counterValue: parseInt(val, 10) || 0 };
        if (l.type === 'qrcode') return { ...l, qrValue: val };
        return { ...l, text: val };
      }),
    }));
  };

  const handleAddCurrentAsDataRow = () => {
    const values: Record<string, string> = {};
    layers.forEach((l) => {
      if (!l.dataFieldKey) return;
      if (l.type === 'counter') values[l.dataFieldKey] = String(l.counterValue ?? 0);
      else if (l.type === 'qrcode') values[l.dataFieldKey] = l.qrValue || '';
      else values[l.dataFieldKey] = l.text || '';
    });
    const newRow: GTDataRow = {
      id: `row-${Date.now()}`,
      label: values.headline?.slice(0, 22) || `Row ${dataRows.length + 1}`,
      values,
    };
    commitDraft((prev) => ({
      ...prev,
      gtDataRows: [...(prev.gtDataRows || []), newRow],
      gtActiveRowIndex: (prev.gtDataRows || []).length,
    }));
  };

  const handleParseCsvRows = () => {
    const lines = csvDraft
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      onShowToast?.('Paste a header row (e.g. headline,subtitle) plus at least 1 data row');
      return;
    }
    const headers = lines[0].split(',').map((h) => h.trim());
    const parsed: GTDataRow[] = lines.slice(1).map((line, idx) => {
      const cols = line.split(',').map((c) => c.trim());
      const values: Record<string, string> = {};
      headers.forEach((h, i) => {
        if (h) values[h] = cols[i] ?? '';
      });
      return {
        id: `csv-${Date.now()}-${idx}`,
        label: values[headers[0]]?.slice(0, 24) || `Row ${idx + 1}`,
        values,
      };
    });
    commitDraft((prev) => ({
      ...prev,
      gtDataRows: [...(prev.gtDataRows || []), ...parsed],
      gtActiveRowIndex: (prev.gtDataRows || []).length,
    }));
    setCsvDraft('');
    setShowCsvImport(false);
    onShowToast?.(`Imported ${parsed.length} data source rows`);
  };

  // Ensure an input exists or update current and toggle OVL channel
  const handleApplyAndToggleOverlay = (channel: 1 | 2 | 3 | 4) => {
    const stamped: TitleConfig = {
      ...draft,
      gtAnimationState: 'in',
      gtAnimationTriggerMs: performance.now(),
    };
    if (selectedInputId && titleInputs.some((i) => i.id === selectedInputId)) {
      onUpdateTitle(selectedInputId, stamped);
      onToggleOverlayChannel(selectedInputId, channel);
      return;
    }
    const summary = summarizeConfigHeadline(stamped);
    const createdId = onCreateTitleInput(`GT · ${summary.headline.slice(0, 18)}`, stamped);
    if (typeof createdId === 'string' && createdId) {
      setSelectedInputId(createdId);
      onToggleOverlayChannel(createdId, channel);
    } else if (onTriggerGraphicLive) {
      onTriggerGraphicLive(stamped, summary.headline);
    }
  };

  const inputCls =
    'w-full px-2 py-1 text-[11px] bg-studio-bg border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri';
  const btnCls =
    'px-2 py-1 text-[11px] font-semibold rounded bg-studio-bg hover:bg-studio-sec text-zinc-200 hover:text-white border border-white/15 hover:border-studio-pri/60 transition-colors flex items-center gap-1 whitespace-nowrap shrink-0';

  return (
    <FloatingStudioWindow
      open={open}
      minimized={minimized}
      onMinimize={onMinimize}
      onClose={onClose}
      onFocus={onFocus}
      zIndex={zIndex}
      isFocused={isFocused}
      title="Title Studio"
      subtitle={`${stageW}×${stageH} Broadcast Graphics · Layers · Animations · Live Data Sources`}
      icon={<Type className="w-4 h-4 text-studio-pri-hi" />}
      initialWidth={1320}
      initialHeight={760}
      minWidth={900}
      minHeight={560}
      headerRight={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setNewCanvasW(stageW);
              setNewCanvasH(stageH);
              setShowNewModal(true);
            }}
            title="Create New Template with Custom Canvas Size"
            className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-studio-pri hover:bg-studio-pri-hi text-white border border-white/20 flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <FilePlus2 className="w-3 h-3" />
            <span>New</span>
          </button>
          <div className="h-4 w-px bg-white/15 mx-0.5" />
          <button
            type="button"
            onClick={() => triggerAnimation('in')}
            title="Preview Transition In Animation"
            className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-emerald-600/90 hover:bg-emerald-500 text-white border border-emerald-400/50 flex items-center gap-1 transition-colors"
          >
            <Play className="w-3 h-3" />
            <span>Anim IN</span>
          </button>
          <button
            type="button"
            onClick={() => triggerAnimation('out')}
            title="Preview Transition Out Animation"
            className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-amber-600/90 hover:bg-amber-500 text-white border border-amber-400/50 flex items-center gap-1 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Anim OUT</span>
          </button>
          <div className="h-4 w-px bg-white/15 mx-0.5" />
          <button
            type="button"
            onClick={() => jsonImportRef.current?.click()}
            title="Import GT Title Designer (.gtzip, .gt, .xaml, .xml) or .gtjson Template"
            className={btnCls}
          >
            <Upload className="w-3 h-3" />
            <span>Import</span>
          </button>
          <button
            type="button"
            onClick={handleExportGtzip}
            title="Export GT Title Designer Package (.gtzip)"
            className={btnCls}
          >
            <Save className="w-3 h-3" />
            <span>.gtzip</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            title="Export .gtjson Title Template"
            className={btnCls}
          >
            <Save className="w-3 h-3" />
            <span>.gtjson</span>
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            title={`Export ${stageW}×${stageH} Transparent PNG`}
            className={btnCls}
          >
            <Download className="w-3 h-3" />
            <span>PNG</span>
          </button>
        </div>
      }
    >
      {/* Hidden file inputs */}
      <input
        ref={imageUploadRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleImageFileChange}
      />
      <input
        ref={jsonImportRef}
        type="file"
        accept=".gtzip,.gt,.xaml,.xml,.gtjson,.json,.zip"
        className="hidden"
        onChange={handleImportTitleFile}
      />

      {/* TOP vMix GT ELEMENT & CANVAS TOOLBAR */}
      <div className="shrink-0 px-2.5 py-1.5 bg-studio-bg border-b border-white/12 flex items-center justify-between gap-2 overflow-x-auto studio-scroll">
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[10px] text-zinc-400 mr-1 uppercase tracking-wider">Add</span>
          {ELEMENT_TOOLS.map((tool) => (
            <button
              key={tool.type}
              type="button"
              onClick={() => addLayer(tool.type)}
              title={`Add ${tool.label} layer`}
              className="px-2 py-1 rounded bg-studio-elev hover:bg-studio-sec text-zinc-100 hover:text-white border border-white/12 hover:border-studio-pri/65 text-[11px] flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
            >
              {tool.icon}
              <span>{tool.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 shrink-0 pl-2 border-l border-white/12">
          <button
            type="button"
            onClick={handleUndo}
            disabled={historyCounts.undo === 0}
            title="Undo (Ctrl+Z)"
            className={`${btnCls} disabled:opacity-35`}
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={historyCounts.redo === 0}
            title="Redo (Ctrl+Y)"
            className={`${btnCls} disabled:opacity-35`}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={duplicateSelectedLayer}
            disabled={!selectedLayer}
            title="Duplicate Layer (Ctrl+D)"
            className={`${btnCls} disabled:opacity-35`}
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => selectedLayer && !selectedLayer.locked && deleteLayer(selectedLayer.id)}
            disabled={!selectedLayer || selectedLayer.locked}
            title="Delete Selected Layer"
            className={`${btnCls} hover:bg-rose-600/80 hover:border-rose-400/60 disabled:opacity-35`}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-white/12 mx-0.5" />

          <button
            type="button"
            onClick={() => setShowSafeGuides((v) => !v)}
            title="Toggle Action/Title Safe Broadcast Guides"
            className={`px-2 py-1 text-[11px] rounded border transition-colors whitespace-nowrap ${
              showSafeGuides
                ? 'bg-studio-sec text-white border-studio-pri/65'
                : 'bg-studio-elev text-zinc-400 border-white/12 hover:text-white'
            }`}
          >
            Safe Guides
          </button>
          <button
            type="button"
            onClick={() => setSnapEnabled((v) => !v)}
            title="Toggle 10px Grid & Center Snapping"
            className={`px-2 py-1 text-[11px] rounded border flex items-center gap-1 transition-colors whitespace-nowrap ${
              snapEnabled
                ? 'bg-studio-sec text-white border-studio-pri/65'
                : 'bg-studio-elev text-zinc-400 border-white/12 hover:text-white'
            }`}
          >
            <Grid className="w-3 h-3" />
            <span>Snap</span>
          </button>

          <select
            value={stageBg}
            onChange={(e) => setStageBg(e.target.value as StageBackdrop)}
            title="Stage Preview Background"
            className="px-2 py-1 text-[11px] bg-studio-elev border border-white/15 rounded text-zinc-100 focus:outline-none focus:border-studio-pri"
          >
            <option value="alpha">BG: Alpha Grid</option>
            <option value="dark">BG: Dark Studio</option>
            <option value="green">BG: Green Key</option>
            <option value="bars">BG: Color Bars</option>
          </select>

          <button
            type="button"
            onClick={() => setZoomPct((z) => Math.max(60, z - 15))}
            title="Zoom Out"
            className={btnCls}
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[10.5px] font-mono-tabular text-zinc-300 w-9 text-center">
            {zoomPct}%
          </span>
          <button
            type="button"
            onClick={() => setZoomPct((z) => Math.min(145, z + 15))}
            title="Zoom In"
            className={btnCls}
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* MAIN 3-COLUMN WORKSTATION */}
      <div className="flex-1 min-h-0 grid grid-cols-[232px_1fr_296px] bg-studio-card">
        {/* LEFT PANEL: LAYERS / TEMPLATES / DATA SOURCES */}
        <div className="min-h-0 flex flex-col border-r border-white/12 bg-studio-bg">
          <div className="shrink-0 grid grid-cols-3 border-b border-white/12 bg-studio-elev p-1 gap-1">
            {(
              [
                { id: 'layers', label: 'Layers', icon: <Layers className="w-3 h-3" /> },
                { id: 'templates', label: 'Templates', icon: <LayoutTemplate className="w-3 h-3" /> },
                { id: 'data', label: 'Data', icon: <Database className="w-3 h-3" /> },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setLeftTab(t.id)}
                className={`py-1.5 rounded text-[11px] flex items-center justify-center gap-1 transition-colors ${
                  leftTab === t.id
                    ? 'bg-studio-pri text-white'
                    : 'text-zinc-400 hover:text-white hover:bg-studio-card'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-2 space-y-1.5">
            {leftTab === 'layers' && (
              <>
                <div className="flex items-center justify-between text-[10.5px] text-zinc-400 px-1 pb-1">
                  <span>Layer Stack ({layers.length})</span>
                  <span>Top renders first</span>
                </div>
                {layers.length === 0 ? (
                  <div className="p-4 text-center border border-dashed border-white/15 rounded-lg text-[11px] text-zinc-400 space-y-2">
                    <p>Canvas is empty.</p>
                    <p className="text-[10px] text-zinc-500">
                      Click any element above, choose a GT Template, or import/drop a .gtzip file.
                    </p>
                  </div>
                ) : (
                  [...layers].reverse().map((l) => {
                    const isSel = l.id === selectedLayerId;
                    return (
                      <div
                        key={l.id}
                        onClick={() => setSelectedLayerId(l.id)}
                        className={`group px-2 py-1.5 rounded-md border flex items-center gap-1.5 cursor-pointer transition-colors ${
                          isSel
                            ? 'bg-studio-sec border-studio-pri-hi text-white'
                            : 'bg-studio-card border-white/10 text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateLayer(l.id, { visible: !l.visible });
                          }}
                          title={l.visible ? 'Hide Layer' : 'Show Layer'}
                          className={`p-0.5 rounded ${
                            l.visible ? 'text-zinc-200 hover:text-white' : 'text-zinc-600'
                          }`}
                        >
                          {l.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateLayer(l.id, { locked: !l.locked });
                          }}
                          title={l.locked ? 'Unlock Layer' : 'Lock Layer'}
                          className={`p-0.5 rounded ${
                            l.locked ? 'text-amber-400' : 'text-zinc-500 hover:text-zinc-200'
                          }`}
                        >
                          {l.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                        </button>

                        <div className="flex-1 min-w-0">
                          <div className="text-[11px] leading-tight truncate">{l.name}</div>
                          <div className="text-[9.5px] text-zinc-400 truncate">
                            {l.type}
                            {l.dataFieldKey ? ` · {${l.dataFieldKey}}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              moveLayerOrder(l.id, 'up');
                            }}
                            title="Move Layer Up"
                            className="p-0.5 hover:bg-white/10 rounded"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              moveLayerOrder(l.id, 'down');
                            }}
                            title="Move Layer Down"
                            className="p-0.5 hover:bg-white/10 rounded"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteLayer(l.id);
                            }}
                            title="Delete Layer"
                            className="p-0.5 hover:bg-rose-600/80 rounded text-zinc-400 hover:text-white"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </>
            )}

            {leftTab === 'templates' && (
              <div className="space-y-2.5">
                {onSaveGraphicPreset && (
                  <div className="p-2 rounded-lg bg-studio-card border border-white/12 space-y-1.5">
                    <div className="text-[10.5px] text-zinc-300">Save Current Design as Preset</div>
                    <div className="flex gap-1">
                      <input
                        type="text"
                        value={presetLabel}
                        onChange={(e) => setPresetLabel(e.target.value)}
                        placeholder="Preset name..."
                        className={inputCls}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const summary = summarizeConfigHeadline(draft);
                          const name = presetLabel.trim() || summary.headline.slice(0, 20) || 'Title Studio Preset';
                          onSaveGraphicPreset({
                            id: `gt-preset-${Date.now()}`,
                            name,
                            category: 'lower-third',
                            config: { ...draft },
                          });
                          setPresetLabel('');
                        }}
                        className="px-2.5 py-1 text-[11px] rounded bg-studio-pri hover:bg-studio-pri-hi text-white shrink-0"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                )}

                {graphicPresets.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] text-zinc-400 uppercase tracking-wider px-1">
                      Saved Studio Presets ({graphicPresets.length})
                    </div>
                    {graphicPresets.map((preset) => (
                      <div
                        key={preset.id}
                        className="p-2 rounded-md bg-studio-card border border-white/10 hover:border-studio-pri/60 flex items-center justify-between gap-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const converted = convertLegacyTitleToGTConfig(preset.config);
                            commitDraft(() => ({
                              ...converted,
                              gtAnimationState: 'in',
                              gtAnimationTriggerMs: performance.now(),
                            }));
                            setSelectedLayerId(converted.gtLayers?.[converted.gtLayers.length - 1]?.id ?? null);
                          }}
                          className="flex-1 min-w-0 text-left"
                        >
                          <div className="text-[11px] text-white truncate">{preset.name}</div>
                          <div className="text-[9.5px] text-zinc-400 truncate">
                            {preset.config.headline}
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          {onTriggerGraphicLive && (
                            <button
                              type="button"
                              onClick={() => onTriggerGraphicLive(preset.config, preset.name)}
                              className="px-1.5 py-0.5 text-[10px] rounded bg-emerald-600/85 hover:bg-emerald-500 text-white"
                            >
                              Air
                            </button>
                          )}
                          {onDeleteGraphicPreset && (
                            <button
                              type="button"
                              onClick={() => onDeleteGraphicPreset(preset.id)}
                              className="p-0.5 text-zinc-400 hover:text-rose-400"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-1">
                  <div className="text-[10px] text-zinc-400 uppercase tracking-wider px-1">
                    Built-In GT Broadcast Templates
                  </div>
                  {GT_STARTER_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        const built = tpl.build();
                        commitDraft(() => built);
                        setSelectedLayerId(built.gtLayers?.[built.gtLayers.length - 1]?.id ?? null);
                        onShowToast?.(`Loaded GT template: ${tpl.name}`);
                      }}
                      className="w-full text-left p-2 rounded-md bg-studio-card hover:bg-studio-sec border border-white/10 hover:border-studio-pri/65 transition-colors"
                    >
                      <div className="text-[11.5px] text-white leading-tight">{tpl.name}</div>
                      <div className="text-[10px] text-zinc-400 mt-0.5 leading-snug">
                        {tpl.description}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {leftTab === 'data' && (
              <div className="space-y-2.5">
                {/* Live Quick-Edit Fields */}
                <div className="space-y-1.5">
                  <div className="text-[10px] text-zinc-400 uppercase tracking-wider px-0.5">
                    Live Bound Fields
                  </div>
                  {layers
                    .filter((l) =>
                      ['text', 'ticker', 'counter', 'qrcode', 'badge'].includes(l.type)
                    )
                    .map((l) => (
                      <div
                        key={l.id}
                        className="p-2 rounded-md bg-studio-card border border-white/10 space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] text-zinc-300">
                          <span className="truncate">{l.name}</span>
                          {l.dataFieldKey && (
                            <span className="text-studio-pri-hi font-mono-tabular">
                              {`{${l.dataFieldKey}}`}
                            </span>
                          )}
                        </div>
                        {l.type === 'counter' ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                updateLayer(l.id, {
                                  counterValue: Math.max(0, (l.counterValue ?? 0) - 1),
                                })
                              }
                              className="px-2 py-1 rounded bg-studio-bg border border-white/15 text-xs text-white hover:bg-studio-sec"
                            >
                              -1
                            </button>
                            <input
                              type="number"
                              value={l.counterValue ?? 0}
                              onChange={(e) =>
                                updateLayer(l.id, {
                                  counterValue: parseInt(e.target.value, 10) || 0,
                                })
                              }
                              className={`${inputCls} text-center font-mono-tabular`}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateLayer(l.id, { counterValue: (l.counterValue ?? 0) + 1 })
                              }
                              className="px-2 py-1 rounded bg-studio-pri text-xs text-white hover:bg-studio-pri-hi"
                            >
                              +1
                            </button>
                          </div>
                        ) : (
                          <input
                            type="text"
                            value={l.type === 'qrcode' ? l.qrValue ?? '' : l.text ?? ''}
                            onChange={(e) =>
                              updateLayer(
                                l.id,
                                l.type === 'qrcode'
                                  ? { qrValue: e.target.value }
                                  : { text: e.target.value },
                                false
                              )
                            }
                            className={inputCls}
                          />
                        )}
                      </div>
                    ))}
                </div>

                {/* vMix Data Sources Rows (CSV / Multi-row switcher) */}
                <div className="p-2 rounded-lg bg-studio-card border border-white/12 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] text-white">Data Rows ({dataRows.length})</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleAddCurrentAsDataRow}
                        title="Snapshot current field values as a new Data Row"
                        className="px-1.5 py-0.5 text-[10px] rounded bg-studio-sec hover:bg-studio-pri text-white border border-studio-pri/50 flex items-center gap-0.5"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Row</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowCsvImport((v) => !v)}
                        className="px-1.5 py-0.5 text-[10px] rounded bg-studio-bg hover:bg-studio-sec text-zinc-200 border border-white/15"
                      >
                        CSV
                      </button>
                    </div>
                  </div>

                  {showCsvImport && (
                    <div className="space-y-1.5 pt-1 border-t border-white/10">
                      <div className="text-[9.5px] text-zinc-400">
                        Keys: {dataFieldKeys.join(', ') || 'headline, subtitle'}
                      </div>
                      <textarea
                        rows={4}
                        value={csvDraft}
                        onChange={(e) => setCsvDraft(e.target.value)}
                        placeholder={`headline,subtitle\nJane Doe,Keynote Speaker\nJohn Smith,Lead Engineer`}
                        className={`${inputCls} resize-none font-mono-tabular text-[10px]`}
                      />
                      <button
                        type="button"
                        onClick={handleParseCsvRows}
                        className="w-full py-1 text-[10.5px] rounded bg-studio-pri hover:bg-studio-pri-hi text-white"
                      >
                        Import CSV Rows
                      </button>
                    </div>
                  )}

                  {dataRows.length > 0 && (
                    <>
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => handleSelectDataRow(activeRowIndex - 1)}
                          disabled={activeRowIndex <= 0}
                          className="flex-1 py-1 text-[10.5px] rounded bg-studio-bg hover:bg-studio-sec border border-white/15 text-white disabled:opacity-35 flex items-center justify-center gap-0.5"
                        >
                          <ChevronLeft className="w-3 h-3" />
                          <span>Prev</span>
                        </button>
                        <span className="text-[10px] font-mono-tabular text-zinc-400 px-1">
                          {activeRowIndex + 1}/{dataRows.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSelectDataRow(activeRowIndex + 1)}
                          disabled={activeRowIndex >= dataRows.length - 1}
                          className="flex-1 py-1 text-[10.5px] rounded bg-studio-bg hover:bg-studio-sec border border-white/15 text-white disabled:opacity-35 flex items-center justify-center gap-0.5"
                        >
                          <span>Next</span>
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="space-y-1 max-h-44 overflow-y-auto studio-scroll">
                        {dataRows.map((row, idx) => (
                          <div
                            key={row.id}
                            className={`px-2 py-1 rounded border flex items-center justify-between gap-1 cursor-pointer ${
                              idx === activeRowIndex
                                ? 'bg-studio-sec border-studio-pri text-white'
                                : 'bg-studio-bg border-white/10 text-zinc-300 hover:border-white/25'
                            }`}
                            onClick={() => handleSelectDataRow(idx)}
                          >
                            <span className="text-[10.5px] truncate">
                              {idx + 1}. {row.label}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                commitDraft((prev) => ({
                                  ...prev,
                                  gtDataRows: (prev.gtDataRows || []).filter((r) => r.id !== row.id),
                                }));
                              }}
                              className="p-0.5 text-zinc-500 hover:text-rose-400"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* CENTER INTERACTIVE STAGE (supports drag-and-drop .gtzip / .gt / .xaml / .xml / .gtjson) */}
        <div
          className="min-h-0 flex flex-col bg-[#080B12] relative"
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
              if (!isDragOverTitleFile) setIsDragOverTitleFile(true);
            }
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIsDragOverTitleFile(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOverTitleFile(false);
            const file = e.dataTransfer.files?.[0];
            if (!file) return;
            if (/\.(gtzip|gt|xaml|xml|gtjson|json|zip)$/i.test(file.name)) {
              void loadGTTitleFile(file);
            } else if (/^image\//.test(file.type)) {
              const reader = new FileReader();
              reader.onload = () => {
                const dataUrl = String(reader.result || '');
                if (!dataUrl) return;
                const imgLayer = createDefaultGTLayer('image');
                imgLayer.imageDataUrl = dataUrl;
                imgLayer.name = file.name.replace(/\.[^.]+$/, '') || 'Logo';
                commitDraft((prev) => ({
                  ...prev,
                  gtLayers: [...(prev.gtLayers || []), imgLayer],
                }));
                setSelectedLayerId(imgLayer.id);
                onShowToast?.(`Added image layer: ${file.name}`);
              };
              reader.readAsDataURL(file);
            } else {
              onShowToast?.('Drop a .gtzip, .gt, .xaml, .xml, .gtjson, or image file.');
            }
          }}
        >
          {isDragOverTitleFile && (
            <div className="pointer-events-none absolute inset-3 z-30 rounded-lg border-2 border-dashed border-studio-pri bg-studio-bg/85 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-center">
              <Upload className="w-7 h-7 text-studio-pri-hi" />
              <div className="text-sm font-semibold text-white">Drop GT Title File to Import</div>
              <div className="text-[11px] text-zinc-300">
                Supports .gtzip, .gt, .xaml, .xml, .gtjson, and images
              </div>
            </div>
          )}
          <div className="flex-1 min-h-0 overflow-auto studio-scroll flex items-center justify-center p-4">
            <div
              ref={stageBoxRef}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onDoubleClick={() => {
                if (
                  selectedLayer &&
                  !selectedLayer.locked &&
                  ['text', 'ticker', 'badge', 'qrcode'].includes(selectedLayer.type)
                ) {
                  setInlineEditLayerId(selectedLayer.id);
                }
              }}
              style={{
                width: `${zoomPct}%`,
                maxWidth: `${Math.round(baseMaxStageW * (zoomPct / 100))}px`,
                aspectRatio: `${stageW} / ${stageH}`,
              }}
              className="relative shrink-0 rounded-md border-2 border-white/20 shadow-[0_18px_50px_rgba(0,0,0,0.85)] overflow-hidden select-none"
            >
              <canvas
                ref={canvasRef}
                width={previewCanvasW}
                height={previewCanvasH}
                className="w-full h-full block"
              />

              {/* Direct Manipulation Selection Box + 8 Resize Handles + Rotation Handle */}
              {selectedLayer && selectedLayer.visible && (
                <div
                  style={{
                    left: `${(selectedLayer.x / stageW) * 100}%`,
                    top: `${(selectedLayer.y / stageH) * 100}%`,
                    width: `${(selectedLayer.width / stageW) * 100}%`,
                    height: `${(selectedLayer.height / stageH) * 100}%`,
                    transform: `rotate(${selectedLayer.rotation || 0}deg)`,
                  }}
                  className={`absolute pointer-events-none border-2 ${
                    selectedLayer.locked
                      ? 'border-amber-400/90 border-dashed'
                      : 'border-sky-400 shadow-[0_0_0_1px_rgba(0,0,0,0.85)]'
                  }`}
                >
                  {/* Layer tag */}
                  <div className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-sky-500 text-[9.5px] text-white whitespace-nowrap shadow">
                    {selectedLayer.name} ({Math.round(selectedLayer.width)}×{Math.round(selectedLayer.height)})
                  </div>

                  {/* Inline double-click text editor */}
                  {inlineEditLayerId === selectedLayer.id && (
                    <input
                      autoFocus
                      type="text"
                      value={
                        selectedLayer.type === 'qrcode'
                          ? selectedLayer.qrValue ?? ''
                          : selectedLayer.text ?? ''
                      }
                      onChange={(e) =>
                        updateLayer(
                          selectedLayer.id,
                          selectedLayer.type === 'qrcode'
                            ? { qrValue: e.target.value }
                            : { text: e.target.value },
                          false
                        )
                      }
                      onBlur={() => setInlineEditLayerId(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === 'Escape') setInlineEditLayerId(null);
                      }}
                      className="pointer-events-auto absolute inset-0 w-full h-full bg-black/80 text-white px-2 text-xs border-2 border-emerald-400 focus:outline-none"
                    />
                  )}

                  {/* Interactive Handles when unlocked */}
                  {!selectedLayer.locked && (
                    <>
                      {/* Top Rotation Knob */}
                      <div
                        onPointerDown={(e) => beginHandleDrag(e, 'rotate', selectedLayer)}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        title="Drag to rotate layer"
                        className="pointer-events-auto absolute -top-7 left-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-amber-400 border-2 border-zinc-950 cursor-grab active:cursor-grabbing flex items-center justify-center shadow"
                      >
                        <RotateCw className="w-2.5 h-2.5 text-zinc-950" />
                      </div>

                      {(
                        [
                          { id: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                          { id: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                          { id: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                          { id: 'e', cls: 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize' },
                          { id: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                          { id: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                          { id: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                          { id: 'w', cls: 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize' },
                        ] as const
                      ).map((h) => (
                        <div
                          key={h.id}
                          onPointerDown={(e) => beginHandleDrag(e, h.id, selectedLayer)}
                          onPointerMove={handlePointerMove}
                          onPointerUp={handlePointerUp}
                          className={`pointer-events-auto absolute w-3 h-3 rounded-sm bg-white border-2 border-sky-500 shadow ${h.cls}`}
                        />
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* BOTTOM STAGE BROADCAST OUTPUT BAR */}
          <div className="shrink-0 px-3 py-2 bg-studio-elev border-t border-white/12 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <select
                value={selectedInputId}
                onChange={(e) => loadFromInput(e.target.value)}
                className="max-w-[200px] px-2 py-1 text-[11px] bg-studio-bg border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
              >
                <option value="">New Title Studio Composition</option>
                {titleInputs.map((ti) => (
                  <option key={ti.id} value={ti.id}>
                    Edit: #{ti.number} {ti.name}
                  </option>
                ))}
              </select>

              <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={liveSync}
                  onChange={(e) => setLiveSync(e.target.checked)}
                  className="w-3.5 h-3.5 accent-studio-pri rounded"
                />
                <span>Live Update</span>
              </label>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <div className="flex items-center gap-1 mr-1">
                {([1, 2, 3, 4] as const).map((ch) => {
                  const isLiveOnCh =
                    Boolean(selectedInputId) && activeOverlayInputIds[ch] === selectedInputId;
                  return (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => handleApplyAndToggleOverlay(ch)}
                      title={`Apply & Toggle Overlay Channel ${ch}`}
                      className={`px-2 py-1 text-[11px] rounded border transition-colors ${
                        isLiveOnCh
                          ? 'bg-emerald-600 text-white border-emerald-400'
                          : 'bg-studio-bg hover:bg-studio-sec text-zinc-200 hover:text-white border-white/15 hover:border-studio-pri/60'
                      }`}
                    >
                      OVL {ch}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  const summary = summarizeConfigHeadline(draft);
                  const createdId = onCreateTitleInput(
                    `GT · ${summary.headline.slice(0, 18) || 'Title'}`,
                    { ...draft, gtAnimationState: 'in', gtAnimationTriggerMs: performance.now() }
                  );
                  if (typeof createdId === 'string' && createdId) {
                    setSelectedInputId(createdId);
                  }
                }}
                className="px-2.5 py-1 text-[11px] font-semibold rounded bg-studio-bg hover:bg-studio-sec text-white border border-white/20 hover:border-studio-pri/60 transition-colors"
              >
                Add as Input
              </button>

              {selectedInputId && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateTitle(selectedInputId, draft);
                    onShowToast?.('Updated selected Title Input');
                  }}
                  className="px-3 py-1 text-[11px] font-semibold rounded bg-studio-pri hover:bg-studio-pri-hi text-white border border-white/20 transition-colors"
                >
                  Apply Now
                </button>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT INSPECTOR PANEL: DESIGN / TRANSFORM / ANIMATE */}
        <div className="min-h-0 flex flex-col border-l border-white/12 bg-studio-bg">
          <div className="shrink-0 grid grid-cols-3 border-b border-white/12 bg-studio-elev p-1 gap-1">
            {(
              [
                { id: 'design', label: 'Design' },
                { id: 'transform', label: 'Transform' },
                { id: 'animate', label: 'Animate' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRightTab(t.id)}
                className={`py-1.5 rounded text-[11px] transition-colors ${
                  rightTab === t.id
                    ? 'bg-studio-pri text-white'
                    : 'text-zinc-400 hover:text-white hover:bg-studio-card'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-2.5 space-y-3">
            {!selectedLayer ? (
              <div className="p-4 text-center rounded-lg border border-dashed border-white/15 text-[11px] text-zinc-400 space-y-1.5">
                <p>No layer selected.</p>
                <p className="text-[10px] text-zinc-500">
                  Click any object on the {stageW}×{stageH} canvas or in the Layers list to inspect its
                  typography, colors, position, and animations.
                </p>
              </div>
            ) : (
              <>
                {/* Layer Identity */}
                <div className="grid grid-cols-2 gap-1.5 pb-2 border-b border-white/10">
                  <div>
                    <label className="block text-[10px] text-zinc-400 mb-0.5">Layer Name</label>
                    <input
                      type="text"
                      value={selectedLayer.name}
                      onChange={(e) => updateLayer(selectedLayer.id, { name: e.target.value }, false)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-400 mb-0.5">Data Field Key</label>
                    <input
                      type="text"
                      value={selectedLayer.dataFieldKey || ''}
                      placeholder="e.g. headline"
                      onChange={(e) =>
                        updateLayer(selectedLayer.id, { dataFieldKey: e.target.value }, false)
                      }
                      className={inputCls}
                    />
                  </div>
                </div>

                {/* DESIGN TAB */}
                {rightTab === 'design' && (
                  <div className="space-y-3">
                    {/* Text / Ticker / Badge Content */}
                    {['text', 'ticker', 'badge'].includes(selectedLayer.type) && (
                      <div className="space-y-2">
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">
                            {selectedLayer.type === 'ticker' ? 'Ticker Copy' : 'Text Content'}
                          </label>
                          <textarea
                            rows={selectedLayer.type === 'badge' ? 1 : 2}
                            value={selectedLayer.text ?? ''}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, { text: e.target.value }, false)
                            }
                            className={`${inputCls} resize-none`}
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Font</label>
                            <select
                              value={selectedLayer.fontFamily || GT_FONT_FAMILIES[0].value}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, { fontFamily: e.target.value })
                              }
                              className={inputCls}
                            >
                              {GT_FONT_FAMILIES.map((f) => (
                                <option key={f.label} value={f.value}>
                                  {f.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Size (px)</label>
                            <input
                              type="number"
                              min={10}
                              max={320}
                              value={selectedLayer.fontSize ?? 48}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, {
                                  fontSize: Math.max(10, parseInt(e.target.value, 10) || 48),
                                })
                              }
                              className={`${inputCls} font-mono-tabular`}
                            />
                          </div>
                        </div>

                        {/* Weight, Italic, Underline, Transform, Alignment */}
                        <div className="flex items-center gap-1 flex-wrap">
                          <select
                            value={selectedLayer.fontWeight ?? 700}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, { fontWeight: Number(e.target.value) })
                            }
                            className="px-1.5 py-1 text-[10.5px] bg-studio-card border border-white/15 rounded text-white"
                          >
                            <option value={400}>Regular</option>
                            <option value={600}>SemiBold</option>
                            <option value={700}>Bold</option>
                            <option value={800}>ExtraBold</option>
                            <option value={900}>Black</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              updateLayer(selectedLayer.id, { fontItalic: !selectedLayer.fontItalic })
                            }
                            title="Italic"
                            className={`p-1.5 rounded border ${
                              selectedLayer.fontItalic
                                ? 'bg-studio-pri text-white border-studio-pri-hi'
                                : 'bg-studio-card text-zinc-300 border-white/15'
                            }`}
                          >
                            <Italic className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateLayer(selectedLayer.id, {
                                textUnderline: !selectedLayer.textUnderline,
                              })
                            }
                            title="Underline"
                            className={`p-1.5 rounded border ${
                              selectedLayer.textUnderline
                                ? 'bg-studio-pri text-white border-studio-pri-hi'
                                : 'bg-studio-card text-zinc-300 border-white/15'
                            }`}
                          >
                            <Underline className="w-3 h-3" />
                          </button>
                          <div className="flex items-center border border-white/15 rounded overflow-hidden">
                            {(
                              [
                                { a: 'left', icon: <AlignLeft className="w-3 h-3" /> },
                                { a: 'center', icon: <AlignCenter className="w-3 h-3" /> },
                                { a: 'right', icon: <AlignRight className="w-3 h-3" /> },
                              ] as const
                            ).map((al) => (
                              <button
                                key={al.a}
                                type="button"
                                onClick={() => updateLayer(selectedLayer.id, { textAlign: al.a })}
                                className={`p-1.5 ${
                                  (selectedLayer.textAlign || 'left') === al.a
                                    ? 'bg-studio-pri text-white'
                                    : 'bg-studio-card text-zinc-300 hover:text-white'
                                }`}
                              >
                                {al.icon}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Case</label>
                            <select
                              value={selectedLayer.textTransform || 'none'}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, {
                                  textTransform: e.target.value as GTLayer['textTransform'],
                                })
                              }
                              className={inputCls}
                            >
                              <option value="none">As Typed</option>
                              <option value="uppercase">UPPERCASE</option>
                              <option value="capitalize">Title Case</option>
                              <option value="lowercase">lowercase</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">
                              Letter Spacing
                            </label>
                            <input
                              type="number"
                              min={-4}
                              max={30}
                              value={selectedLayer.letterSpacing ?? 0}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, {
                                  letterSpacing: parseInt(e.target.value, 10) || 0,
                                })
                              }
                              className={`${inputCls} font-mono-tabular`}
                            />
                          </div>
                        </div>

                        {selectedLayer.type === 'text' && (
                          <div className="grid grid-cols-2 gap-1.5 items-center">
                            <label className="flex items-center gap-1.5 text-[10.5px] text-zinc-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={selectedLayer.autoFit !== false}
                                onChange={(e) =>
                                  updateLayer(selectedLayer.id, { autoFit: e.target.checked })
                                }
                                className="w-3.5 h-3.5 accent-studio-pri"
                              />
                              <span>GT Auto-Fit Text</span>
                            </label>
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-zinc-400">Outline</span>
                              <input
                                type="number"
                                min={0}
                                max={12}
                                value={selectedLayer.textStrokeWidth ?? 0}
                                onChange={(e) =>
                                  updateLayer(selectedLayer.id, {
                                    textStrokeWidth: parseInt(e.target.value, 10) || 0,
                                    textStrokeColor: selectedLayer.textStrokeColor || '#000000',
                                  })
                                }
                                className="w-12 px-1.5 py-0.5 text-[10.5px] bg-studio-card border border-white/15 rounded text-white font-mono-tabular"
                              />
                              <input
                                type="color"
                                value={selectedLayer.textStrokeColor || '#000000'}
                                onChange={(e) =>
                                  updateLayer(selectedLayer.id, { textStrokeColor: e.target.value })
                                }
                                className="w-6 h-6 bg-transparent border border-white/15 rounded cursor-pointer"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Ticker Specific */}
                    {selectedLayer.type === 'ticker' && (
                      <div className="p-2 rounded-md bg-studio-card border border-white/10 space-y-2">
                        <div className="text-[10px] text-zinc-400 uppercase tracking-wider">
                          Ticker Scroll Settings
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">
                              Speed ({selectedLayer.tickerSpeed ?? 140} px/s)
                            </label>
                            <input
                              type="range"
                              min={30}
                              max={360}
                              value={selectedLayer.tickerSpeed ?? 140}
                              onChange={(e) =>
                                updateLayer(
                                  selectedLayer.id,
                                  { tickerSpeed: Number(e.target.value) },
                                  false
                                )
                              }
                              className="w-full studio-slider"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Direction</label>
                            <select
                              value={selectedLayer.tickerDirection || 'left'}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, {
                                  tickerDirection: e.target.value as 'left' | 'right',
                                })
                              }
                              className={inputCls}
                            >
                              <option value="left">Right → Left</option>
                              <option value="right">Left → Right</option>
                            </select>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Separator</label>
                            <input
                              type="text"
                              value={selectedLayer.tickerSeparator ?? '   ◆   '}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, { tickerSeparator: e.target.value })
                              }
                              className={inputCls}
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Strip BG</label>
                            <input
                              type="color"
                              value={selectedLayer.tickerBgColor || '#0B1120'}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, { tickerBgColor: e.target.value })
                              }
                              className="w-full h-7 bg-studio-bg border border-white/15 rounded cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Polygon Shape Picker */}
                    {selectedLayer.type === 'polygon' && (
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-0.5">Broadcast Shape</label>
                        <select
                          value={selectedLayer.polygonShape || 'slant'}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, {
                              polygonShape: e.target.value as GTPolygonShape,
                            })
                          }
                          className={inputCls}
                        >
                          {POLYGON_OPTIONS.map((p) => (
                            <option key={p.value} value={p.value}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Image Upload & Fit */}
                    {selectedLayer.type === 'image' && (
                      <div className="p-2 rounded-md bg-studio-card border border-white/10 space-y-2">
                        <button
                          type="button"
                          onClick={() => imageUploadRef.current?.click()}
                          className="w-full py-1.5 text-[11px] font-semibold rounded bg-studio-pri hover:bg-studio-pri-hi text-white flex items-center justify-center gap-1.5"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>{selectedLayer.imageDataUrl ? 'Replace Logo / Image' : 'Upload PNG / JPG / SVG'}</span>
                        </button>
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">Fit Mode</label>
                          <select
                            value={selectedLayer.imageFit || 'contain'}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, {
                                imageFit: e.target.value as 'contain' | 'cover' | 'fill',
                              })
                            }
                            className={inputCls}
                          >
                            <option value="contain">Contain (No Crop)</option>
                            <option value="cover">Cover (Fill Box)</option>
                            <option value="fill">Stretch to Box</option>
                          </select>
                        </div>
                      </div>
                    )}

                    {/* Clock / Countdown / Stopwatch */}
                    {selectedLayer.type === 'clock' && (
                      <div className="p-2 rounded-md bg-studio-card border border-white/10 space-y-2">
                        <div className="text-[10px] text-zinc-400 uppercase tracking-wider">
                          Clock & Timer Mode
                        </div>
                        <select
                          value={selectedLayer.clockMode || 'clock-24'}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, {
                              clockMode: e.target.value as GTClockMode,
                              clockStartedAtMs: Date.now(),
                              clockElapsedOffsetSec: 0,
                            })
                          }
                          className={inputCls}
                        >
                          {CLOCK_MODE_OPTIONS.map((m) => (
                            <option key={m.value} value={m.value}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                        {(selectedLayer.clockMode === 'countdown' ||
                          selectedLayer.clockMode === 'stopwatch') && (
                          <>
                            {selectedLayer.clockMode === 'countdown' && (
                              <div>
                                <label className="block text-[10px] text-zinc-400 mb-0.5">
                                  Countdown Seconds
                                </label>
                                <input
                                  type="number"
                                  min={5}
                                  max={86400}
                                  value={selectedLayer.countdownDurationSec ?? 300}
                                  onChange={(e) =>
                                    updateLayer(selectedLayer.id, {
                                      countdownDurationSec: Math.max(5, parseInt(e.target.value, 10) || 300),
                                      clockStartedAtMs: Date.now(),
                                      clockElapsedOffsetSec: 0,
                                    })
                                  }
                                  className={`${inputCls} font-mono-tabular`}
                                />
                              </div>
                            )}
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  const running = selectedLayer.clockRunning !== false;
                                  if (running) {
                                    const delta = selectedLayer.clockStartedAtMs
                                      ? (Date.now() - selectedLayer.clockStartedAtMs) / 1000
                                      : 0;
                                    updateLayer(selectedLayer.id, {
                                      clockRunning: false,
                                      clockElapsedOffsetSec:
                                        (selectedLayer.clockElapsedOffsetSec ?? 0) + delta,
                                    });
                                  } else {
                                    updateLayer(selectedLayer.id, {
                                      clockRunning: true,
                                      clockStartedAtMs: Date.now(),
                                    });
                                  }
                                }}
                                className="flex-1 py-1 text-[10.5px] rounded bg-studio-pri text-white flex items-center justify-center gap-1"
                              >
                                {selectedLayer.clockRunning !== false ? (
                                  <>
                                    <Pause className="w-3 h-3" />
                                    <span>Pause</span>
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-3 h-3" />
                                    <span>Start</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateLayer(selectedLayer.id, {
                                    clockStartedAtMs: Date.now(),
                                    clockElapsedOffsetSec: 0,
                                    clockRunning: true,
                                  })
                                }
                                className="px-2.5 py-1 text-[10.5px] rounded bg-studio-bg border border-white/15 text-zinc-200 hover:text-white"
                              >
                                Reset
                              </button>
                            </div>
                          </>
                        )}
                        <div className="grid grid-cols-2 gap-1.5">
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Font Size</label>
                            <input
                              type="number"
                              value={selectedLayer.fontSize ?? 38}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, {
                                  fontSize: Math.max(12, parseInt(e.target.value, 10) || 38),
                                })
                              }
                              className={`${inputCls} font-mono-tabular`}
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Box BG</label>
                            <input
                              type="color"
                              value={
                                selectedLayer.counterBgColor &&
                                selectedLayer.counterBgColor !== 'transparent'
                                  ? selectedLayer.counterBgColor
                                  : '#0F172A'
                              }
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, { counterBgColor: e.target.value })
                              }
                              className="w-full h-7 bg-studio-bg border border-white/15 rounded cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Counter / Scoreboard */}
                    {selectedLayer.type === 'counter' && (
                      <div className="p-2 rounded-md bg-studio-card border border-white/10 space-y-2">
                        <div className="text-[10px] text-zinc-400 uppercase tracking-wider">
                          Live Score / Counter Triggers
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {[-1, 1, 2, 3].map((delta) => (
                            <button
                              key={delta}
                              type="button"
                              onClick={() =>
                                updateLayer(selectedLayer.id, {
                                  counterValue: Math.max(0, (selectedLayer.counterValue ?? 0) + delta),
                                })
                              }
                              className="py-1 text-[11px] font-mono-tabular rounded bg-studio-sec hover:bg-studio-pri text-white border border-studio-pri/50"
                            >
                              {delta > 0 ? `+${delta}` : delta}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => updateLayer(selectedLayer.id, { counterValue: 0 })}
                            className="py-1 text-[10px] rounded bg-studio-bg hover:bg-rose-600/80 text-zinc-200 border border-white/15"
                          >
                            0
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Box BG</label>
                            <input
                              type="color"
                              value={selectedLayer.counterBgColor || '#2563EB'}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, { counterBgColor: e.target.value })
                              }
                              className="w-full h-7 bg-studio-bg border border-white/15 rounded cursor-pointer"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">Font Size</label>
                            <input
                              type="number"
                              value={selectedLayer.fontSize ?? 48}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, {
                                  fontSize: Math.max(12, parseInt(e.target.value, 10) || 48),
                                })
                              }
                              className={`${inputCls} font-mono-tabular`}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* QR Code Settings */}
                    {selectedLayer.type === 'qrcode' && (
                      <div className="p-2 rounded-md bg-studio-card border border-white/10 space-y-2">
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">
                            QR Target URL / Text
                          </label>
                          <input
                            type="text"
                            value={selectedLayer.qrValue ?? ''}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, { qrValue: e.target.value }, false)
                            }
                            placeholder="https://..."
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">QR Backdrop</label>
                          <input
                            type="color"
                            value={selectedLayer.qrBgColor || '#FFFFFF'}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, { qrBgColor: e.target.value })
                            }
                            className="w-full h-7 bg-studio-bg border border-white/15 rounded cursor-pointer"
                          />
                        </div>
                      </div>
                    )}

                    {/* LIVE Badge Settings */}
                    {selectedLayer.type === 'badge' && (
                      <div className="flex items-center justify-between gap-2 p-2 rounded-md bg-studio-card border border-white/10">
                        <label className="flex items-center gap-1.5 text-[10.5px] text-zinc-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedLayer.badgePulse !== false}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, { badgePulse: e.target.checked })
                            }
                            className="w-3.5 h-3.5 accent-studio-pri"
                          />
                          <span>Pulse Tally Dot</span>
                        </label>
                        <input
                          type="color"
                          value={selectedLayer.badgeDotColor || '#FFFFFF'}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, { badgeDotColor: e.target.value })
                          }
                          title="Tally Dot Color"
                          className="w-7 h-6 bg-transparent border border-white/15 rounded cursor-pointer"
                        />
                      </div>
                    )}

                    {/* Fill, Gradient, Border & Radius */}
                    <div className="p-2 rounded-md bg-studio-card border border-white/10 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-zinc-400 uppercase tracking-wider">
                          Fill & Style
                        </span>
                        <select
                          value={selectedLayer.fillType || 'solid'}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, {
                              fillType: e.target.value as 'solid' | 'gradient' | 'none',
                            })
                          }
                          className="px-1.5 py-0.5 text-[10px] bg-studio-bg border border-white/15 rounded text-white"
                        >
                          <option value="solid">Solid Color</option>
                          <option value="gradient">Linear Gradient</option>
                          <option value="none">No Fill</option>
                        </select>
                      </div>

                      {selectedLayer.fillType !== 'none' && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <div>
                            <label className="block text-[10px] text-zinc-400 mb-0.5">
                              {selectedLayer.fillType === 'gradient' ? 'Start Color' : 'Color'}
                            </label>
                            <input
                              type="color"
                              value={
                                selectedLayer.fillColor.startsWith('#')
                                  ? selectedLayer.fillColor
                                  : '#FFFFFF'
                              }
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, { fillColor: e.target.value }, false)
                              }
                              className="w-full h-7 bg-studio-bg border border-white/15 rounded cursor-pointer"
                            />
                          </div>
                          {selectedLayer.fillType === 'gradient' && (
                            <div>
                              <label className="block text-[10px] text-zinc-400 mb-0.5">End Color</label>
                              <input
                                type="color"
                                value={selectedLayer.gradientColor2 || '#0F172A'}
                                onChange={(e) =>
                                  updateLayer(
                                    selectedLayer.id,
                                    { gradientColor2: e.target.value },
                                    false
                                  )
                                }
                                className="w-full h-7 bg-studio-bg border border-white/15 rounded cursor-pointer"
                              />
                            </div>
                          )}
                        </div>
                      )}

                      {selectedLayer.fillType === 'gradient' && (
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">
                            Gradient Angle ({selectedLayer.gradientAngle ?? 90}°)
                          </label>
                          <input
                            type="range"
                            min={0}
                            max={360}
                            value={selectedLayer.gradientAngle ?? 90}
                            onChange={(e) =>
                              updateLayer(
                                selectedLayer.id,
                                { gradientAngle: Number(e.target.value) },
                                false
                              )
                            }
                            className="w-full studio-slider"
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-1.5">
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">Border px</label>
                          <input
                            type="number"
                            min={0}
                            max={24}
                            value={selectedLayer.strokeWidth ?? 0}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, {
                                strokeWidth: Math.max(0, parseInt(e.target.value, 10) || 0),
                                strokeColor: selectedLayer.strokeColor || '#38BDF8',
                              })
                            }
                            className={`${inputCls} font-mono-tabular`}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">Border Col</label>
                          <input
                            type="color"
                            value={
                              selectedLayer.strokeColor?.startsWith('#')
                                ? selectedLayer.strokeColor
                                : '#38BDF8'
                            }
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, { strokeColor: e.target.value }, false)
                            }
                            className="w-full h-7 bg-studio-bg border border-white/15 rounded cursor-pointer"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">Radius</label>
                          <input
                            type="number"
                            min={0}
                            max={240}
                            value={selectedLayer.borderRadius ?? 0}
                            onChange={(e) =>
                              updateLayer(selectedLayer.id, {
                                borderRadius: Math.max(0, parseInt(e.target.value, 10) || 0),
                              })
                            }
                            className={`${inputCls} font-mono-tabular`}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Drop Shadow */}
                    <div className="p-2 rounded-md bg-studio-card border border-white/10 space-y-2">
                      <label className="flex items-center justify-between text-[10.5px] text-zinc-200 cursor-pointer">
                        <span>Drop Shadow</span>
                        <input
                          type="checkbox"
                          checked={Boolean(selectedLayer.shadowEnabled)}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, { shadowEnabled: e.target.checked })
                          }
                          className="w-3.5 h-3.5 accent-studio-pri"
                        />
                      </label>
                      {selectedLayer.shadowEnabled && (
                        <div className="grid grid-cols-3 gap-1.5">
                          <div>
                            <label className="block text-[9.5px] text-zinc-400">Blur</label>
                            <input
                              type="number"
                              min={0}
                              max={80}
                              value={selectedLayer.shadowBlur ?? 18}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, {
                                  shadowBlur: parseInt(e.target.value, 10) || 0,
                                })
                              }
                              className={`${inputCls} font-mono-tabular`}
                            />
                          </div>
                          <div>
                            <label className="block text-[9.5px] text-zinc-400">Offset X</label>
                            <input
                              type="number"
                              min={-60}
                              max={60}
                              value={selectedLayer.shadowOffsetX ?? 0}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, {
                                  shadowOffsetX: parseInt(e.target.value, 10) || 0,
                                })
                              }
                              className={`${inputCls} font-mono-tabular`}
                            />
                          </div>
                          <div>
                            <label className="block text-[9.5px] text-zinc-400">Offset Y</label>
                            <input
                              type="number"
                              min={-60}
                              max={60}
                              value={selectedLayer.shadowOffsetY ?? 6}
                              onChange={(e) =>
                                updateLayer(selectedLayer.id, {
                                  shadowOffsetY: parseInt(e.target.value, 10) || 0,
                                })
                              }
                              className={`${inputCls} font-mono-tabular`}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TRANSFORM TAB */}
                {rightTab === 'transform' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-0.5">X ({stageW}p)</label>
                        <input
                          type="number"
                          value={Math.round(selectedLayer.x)}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, { x: parseInt(e.target.value, 10) || 0 })
                          }
                          className={`${inputCls} font-mono-tabular`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-0.5">Y ({stageH}p)</label>
                        <input
                          type="number"
                          value={Math.round(selectedLayer.y)}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, { y: parseInt(e.target.value, 10) || 0 })
                          }
                          className={`${inputCls} font-mono-tabular`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-0.5">Width</label>
                        <input
                          type="number"
                          min={16}
                          value={Math.round(selectedLayer.width)}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, {
                              width: Math.max(16, parseInt(e.target.value, 10) || 100),
                            })
                          }
                          className={`${inputCls} font-mono-tabular`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-0.5">Height</label>
                        <input
                          type="number"
                          min={6}
                          value={Math.round(selectedLayer.height)}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, {
                              height: Math.max(6, parseInt(e.target.value, 10) || 60),
                            })
                          }
                          className={`${inputCls} font-mono-tabular`}
                        />
                      </div>
                    </div>

                    <div className="p-2 rounded-md bg-studio-card border border-white/10 space-y-2">
                      <div>
                        <label className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                          <span>Rotation</span>
                          <span className="font-mono-tabular text-white">{selectedLayer.rotation || 0}°</span>
                        </label>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          value={selectedLayer.rotation || 0}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, { rotation: Number(e.target.value) }, false)
                          }
                          className="w-full studio-slider"
                        />
                      </div>

                      <div>
                        <label className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                          <span>Broadcast Slant (Skew X)</span>
                          <span className="font-mono-tabular text-white">{selectedLayer.skewX || 0}°</span>
                        </label>
                        <input
                          type="range"
                          min={-35}
                          max={35}
                          value={selectedLayer.skewX || 0}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, { skewX: Number(e.target.value) }, false)
                          }
                          className="w-full studio-slider"
                        />
                      </div>

                      <div>
                        <label className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                          <span>Opacity</span>
                          <span className="font-mono-tabular text-white">
                            {Math.round(selectedLayer.opacity * 100)}%
                          </span>
                        </label>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(selectedLayer.opacity * 100)}
                          onChange={(e) =>
                            updateLayer(
                              selectedLayer.id,
                              { opacity: Number(e.target.value) / 100 },
                              false
                            )
                          }
                          className="w-full studio-slider"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-0.5">Blend Mode</label>
                        <select
                          value={selectedLayer.blendMode || 'source-over'}
                          onChange={(e) =>
                            updateLayer(selectedLayer.id, {
                              blendMode: e.target.value as GTLayer['blendMode'],
                            })
                          }
                          className={inputCls}
                        >
                          <option value="source-over">Normal</option>
                          <option value="screen">Screen (Lighten)</option>
                          <option value="multiply">Multiply (Darken)</option>
                          <option value="overlay">Overlay (Contrast)</option>
                        </select>
                      </div>
                    </div>

                    {/* Canvas Alignment Controls */}
                    <div className="p-2 rounded-md bg-studio-card border border-white/10 space-y-1.5">
                      <div className="text-[10px] text-zinc-400 uppercase tracking-wider">
                        Align to Safe Frame
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['left', 'Left'],
                            ['center-h', 'Center H'],
                            ['right', 'Right'],
                            ['top', 'Top'],
                            ['middle-v', 'Middle V'],
                            ['bottom', 'Bottom'],
                          ] as const
                        ).map(([mode, label]) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => alignSelectedLayer(mode)}
                            className="py-1 text-[10.5px] rounded bg-studio-bg hover:bg-studio-sec border border-white/15 text-zinc-200 hover:text-white"
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={() => alignSelectedLayer('center-both')}
                          className="py-1 text-[10.5px] rounded bg-studio-bg hover:bg-studio-sec border border-white/15 text-zinc-200"
                        >
                          Center Canvas
                        </button>
                        <button
                          type="button"
                          onClick={() => alignSelectedLayer('full')}
                          className="py-1 text-[10.5px] rounded bg-studio-bg hover:bg-studio-sec border border-white/15 text-zinc-200"
                        >
                          Fill {stageW}×{stageH}
                        </button>
                      </div>
                    </div>

                    {/* Z-Order Stack */}
                    <div className="grid grid-cols-4 gap-1">
                      <button
                        type="button"
                        onClick={() => moveLayerOrder(selectedLayer.id, 'front')}
                        title="Bring to Front"
                        className="py-1.5 text-[10px] rounded bg-studio-card hover:bg-studio-sec border border-white/15 text-zinc-200 flex items-center justify-center gap-0.5"
                      >
                        <ArrowUpToLine className="w-3 h-3" />
                        <span>Top</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => moveLayerOrder(selectedLayer.id, 'up')}
                        className="py-1.5 text-[10px] rounded bg-studio-card hover:bg-studio-sec border border-white/15 text-zinc-200 flex items-center justify-center gap-0.5"
                      >
                        <ArrowUp className="w-3 h-3" />
                        <span>Up</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => moveLayerOrder(selectedLayer.id, 'down')}
                        className="py-1.5 text-[10px] rounded bg-studio-card hover:bg-studio-sec border border-white/15 text-zinc-200 flex items-center justify-center gap-0.5"
                      >
                        <ArrowDown className="w-3 h-3" />
                        <span>Dn</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => moveLayerOrder(selectedLayer.id, 'back')}
                        title="Send to Back"
                        className="py-1.5 text-[10px] rounded bg-studio-card hover:bg-studio-sec border border-white/15 text-zinc-200 flex items-center justify-center gap-0.5"
                      >
                        <ArrowDownToLine className="w-3 h-3" />
                        <span>Back</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* ANIMATE / STORYBOARD TAB */}
                {rightTab === 'animate' && (
                  <div className="space-y-3">
                    <div className="p-2 rounded-md bg-studio-card border border-white/10 space-y-2">
                      <div className="text-[10px] text-emerald-400 uppercase tracking-wider">
                        Transition In (On Air)
                      </div>
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-0.5">Effect</label>
                        <select
                          value={selectedLayer.animation?.transitionIn || 'fly-left'}
                          onChange={(e) =>
                            updateLayerAnim(selectedLayer.id, {
                              transitionIn: e.target.value as GTTransitionEffect,
                            })
                          }
                          className={inputCls}
                        >
                          {TRANSITION_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">
                            Duration (ms)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={3000}
                            step={50}
                            value={selectedLayer.animation?.inDurationMs ?? 480}
                            onChange={(e) =>
                              updateLayerAnim(selectedLayer.id, {
                                inDurationMs: Math.max(0, parseInt(e.target.value, 10) || 0),
                              })
                            }
                            className={`${inputCls} font-mono-tabular`}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">
                            Stagger Delay (ms)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={3000}
                            step={40}
                            value={selectedLayer.animation?.inDelayMs ?? 0}
                            onChange={(e) =>
                              updateLayerAnim(selectedLayer.id, {
                                inDelayMs: Math.max(0, parseInt(e.target.value, 10) || 0),
                              })
                            }
                            className={`${inputCls} font-mono-tabular`}
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-0.5">Easing Curve</label>
                        <select
                          value={selectedLayer.animation?.inEasing || 'ease-out'}
                          onChange={(e) =>
                            updateLayerAnim(selectedLayer.id, {
                              inEasing: e.target.value as GTEasingType,
                            })
                          }
                          className={inputCls}
                        >
                          {EASING_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="p-2 rounded-md bg-studio-card border border-white/10 space-y-2">
                      <div className="text-[10px] text-amber-400 uppercase tracking-wider">
                        Transition Out (Off Air)
                      </div>
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-0.5">Effect</label>
                        <select
                          value={selectedLayer.animation?.transitionOut || 'fade'}
                          onChange={(e) =>
                            updateLayerAnim(selectedLayer.id, {
                              transitionOut: e.target.value as GTTransitionEffect,
                            })
                          }
                          className={inputCls}
                        >
                          {TRANSITION_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">
                            Duration (ms)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={3000}
                            step={50}
                            value={selectedLayer.animation?.outDurationMs ?? 360}
                            onChange={(e) =>
                              updateLayerAnim(selectedLayer.id, {
                                outDurationMs: Math.max(0, parseInt(e.target.value, 10) || 0),
                              })
                            }
                            className={`${inputCls} font-mono-tabular`}
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-0.5">
                            Delay (ms)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={3000}
                            step={40}
                            value={selectedLayer.animation?.outDelayMs ?? 0}
                            onChange={(e) =>
                              updateLayerAnim(selectedLayer.id, {
                                outDelayMs: Math.max(0, parseInt(e.target.value, 10) || 0),
                              })
                            }
                            className={`${inputCls} font-mono-tabular`}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="p-2 rounded-md bg-studio-card border border-white/10 space-y-2">
                      <div className="flex items-center gap-1 text-[10px] text-sky-400 uppercase tracking-wider">
                        <Sparkles className="w-3 h-3" />
                        <span>Continuous Broadcast FX</span>
                      </div>
                      <select
                        value={selectedLayer.animation?.loopEffect || 'none'}
                        onChange={(e) =>
                          updateLayerAnim(selectedLayer.id, {
                            loopEffect: e.target.value as GTLoopEffect,
                          })
                        }
                        className={inputCls}
                      >
                        {LOOP_EFFECT_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const chosen = selectedLayer.animation || DEFAULT_GT_ANIMATION();
                        commitDraft((prev) => ({
                          ...prev,
                          gtLayers: (prev.gtLayers || []).map((l, idx) => ({
                            ...l,
                            animation: {
                              ...l.animation,
                              transitionIn: chosen.transitionIn,
                              inDurationMs: chosen.inDurationMs,
                              inDelayMs: idx * 70,
                              inEasing: chosen.inEasing,
                              transitionOut: chosen.transitionOut,
                              outDurationMs: chosen.outDurationMs,
                            },
                          })),
                          gtAnimationState: 'in',
                          gtAnimationTriggerMs: performance.now(),
                        }));
                        onShowToast?.('Applied staggered transition to all layers');
                      }}
                      className="w-full py-1.5 text-[11px] font-semibold rounded bg-studio-sec hover:bg-studio-pri text-white border border-studio-pri/60 transition-colors"
                    >
                      Auto-Stagger All Layers (70ms)
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* New Template Canvas Size Modal */}
      {showNewModal && (
        <div
          className="absolute inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowNewModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-studio-card border border-white/15 shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 bg-studio-elev border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FilePlus2 className="w-4 h-4 text-studio-pri-hi" />
                <h3 className="text-sm font-semibold text-white">New Title Studio Template</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Template Name</label>
                <input
                  type="text"
                  value={newTemplateName}
                  onChange={(e) => setNewTemplateName(e.target.value)}
                  placeholder="e.g. Sunday Scripture Lower Third"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1.5">Canvas Size Preset</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {CANVAS_SIZE_PRESETS.map((p) => {
                    const active = newCanvasW === p.width && newCanvasH === p.height;
                    return (
                      <button
                        key={`${p.width}x${p.height}`}
                        type="button"
                        onClick={() => {
                          setNewCanvasW(p.width);
                          setNewCanvasH(p.height);
                        }}
                        className={`px-2.5 py-2 rounded-lg border text-left transition-colors ${
                          active
                            ? 'bg-studio-sec border-studio-pri-hi text-white'
                            : 'bg-studio-bg border-white/12 text-zinc-300 hover:border-white/30 hover:text-white'
                        }`}
                      >
                        <div className="text-xs font-mono-tabular font-semibold">{p.label}</div>
                        <div className="text-[10px] text-zinc-400">{p.sub}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10.5px] text-zinc-400 mb-1">Custom Width (px)</label>
                  <input
                    type="number"
                    min={320}
                    max={7680}
                    value={newCanvasW}
                    onChange={(e) => setNewCanvasW(Math.max(320, parseInt(e.target.value, 10) || 1920))}
                    className={`${inputCls} font-mono-tabular`}
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] text-zinc-400 mb-1">Custom Height (px)</label>
                  <input
                    type="number"
                    min={240}
                    max={7680}
                    value={newCanvasH}
                    onChange={(e) => setNewCanvasH(Math.max(240, parseInt(e.target.value, 10) || 1080))}
                    className={`${inputCls} font-mono-tabular`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1.5">Starter Layout</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setNewStarterKind('centered')}
                    className={`py-1.5 rounded-md border text-[11px] font-medium transition-colors ${
                      newStarterKind === 'centered'
                        ? 'bg-studio-sec border-studio-pri-hi text-white'
                        : 'bg-studio-bg border-white/12 text-zinc-300 hover:text-white'
                    }`}
                  >
                    Headline + Subtitle
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewStarterKind('blank')}
                    className={`py-1.5 rounded-md border text-[11px] font-medium transition-colors ${
                      newStarterKind === 'blank'
                        ? 'bg-studio-sec border-studio-pri-hi text-white'
                        : 'bg-studio-bg border-white/12 text-zinc-300 hover:text-white'
                    }`}
                  >
                    Blank Canvas
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-3 py-1.5 text-xs rounded-md bg-studio-bg hover:bg-white/10 text-zinc-300 border border-white/15"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCreateNewTemplate}
                  className="px-4 py-1.5 text-xs font-semibold rounded-md bg-studio-pri hover:bg-studio-pri-hi text-white border border-white/20"
                >
                  Create {newCanvasW}×{newCanvasH}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </FloatingStudioWindow>
  );
};
