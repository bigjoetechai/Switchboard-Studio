import type {
  VirtualSetCameraState,
  VirtualSetInput,
  VirtualSetLayer,
  VirtualSetPresetDurations,
  VirtualSetRect,
  VirtualSetSpeed,
  VirtualSetTemplateDefinition,
} from './types';

export const OVERVIEW_RECT: Readonly<VirtualSetRect> = Object.freeze({
  x: 0,
  y: 0,
  w: 1,
  h: 1,
});

export const DEFAULT_PRESET_DURATIONS_MS: Readonly<VirtualSetPresetDurations> = Object.freeze({
  F: 500,
  M: 1000,
  S: 2000,
});

function fullLayerRect(): VirtualSetRect {
  return { x: 0, y: 0, w: 1, h: 1 };
}

/**
 * Built-in Switchboard Virtual Set / Multi-Box layout templates.
 * All geometries are normalized [0..1] for 16:9 composite output.
 */
export const VIRTUAL_SET_TEMPLATES: readonly VirtualSetTemplateDefinition[] = [
  {
    id: 'DoubleBox',
    name: 'DoubleBox',
    description: 'Two balanced framed windows over a geometric diamond studio backdrop.',
    backdropStyle: 'multi-diamond',
    accentColor: '#3B82F6',
    secondaryColor: '#D946EF',
    borderColor: '#22C55E',
    borderWidthPct: 0.008,
    layers: [
      { id: 'bg', name: 'Background', kind: 'background', sourceId: null, visible: true, rect: fullLayerRect() },
      { id: 'box1', name: 'Box1', kind: 'box', sourceId: null, visible: true, rect: { x: 0.04, y: 0.24, w: 0.44, h: 0.50 }, boxNumber: 1 },
      { id: 'box2', name: 'Box2', kind: 'box', sourceId: null, visible: true, rect: { x: 0.52, y: 0.24, w: 0.44, h: 0.50 }, boxNumber: 2 },
      { id: 'borders', name: 'Borders', kind: 'borders', sourceId: null, visible: true, rect: fullLayerRect() },
    ],
  },
  {
    id: 'SideBySide',
    name: 'SideBySide',
    description: 'Two tall side-by-side split boxes maximizing vertical frame space.',
    backdropStyle: 'slate-grid',
    accentColor: '#0EA5E9',
    secondaryColor: '#1E293B',
    borderColor: '#38BDF8',
    borderWidthPct: 0.007,
    layers: [
      { id: 'bg', name: 'Background', kind: 'background', sourceId: null, visible: true, rect: fullLayerRect() },
      { id: 'box1', name: 'Box1', kind: 'box', sourceId: null, visible: true, rect: { x: 0.025, y: 0.08, w: 0.4625, h: 0.84 }, boxNumber: 1 },
      { id: 'box2', name: 'Box2', kind: 'box', sourceId: null, visible: true, rect: { x: 0.5125, y: 0.08, w: 0.4625, h: 0.84 }, boxNumber: 2 },
      { id: 'borders', name: 'Borders', kind: 'borders', sourceId: null, visible: true, rect: fullLayerRect() },
    ],
  },
  {
    id: 'PiP',
    name: 'PiP',
    description: 'Primary full-frame Box 1 with an elevated inset Box 2 picture-in-picture.',
    backdropStyle: 'studio-horizon',
    accentColor: '#10B981',
    secondaryColor: '#0F172A',
    borderColor: '#34D399',
    borderWidthPct: 0.006,
    layers: [
      { id: 'bg', name: 'Background', kind: 'background', sourceId: null, visible: true, rect: fullLayerRect() },
      { id: 'box1', name: 'Box1', kind: 'box', sourceId: null, visible: true, rect: { x: 0.0, y: 0.0, w: 1.0, h: 1.0 }, boxNumber: 1 },
      { id: 'box2', name: 'Box2', kind: 'box', sourceId: null, visible: true, rect: { x: 0.63, y: 0.57, w: 0.33, h: 0.36 }, boxNumber: 2 },
      { id: 'borders', name: 'Borders', kind: 'borders', sourceId: null, visible: true, rect: fullLayerRect() },
    ],
  },
  {
    id: 'TripleBox',
    name: 'TripleBox',
    description: 'Featured wide Box 1 on the left paired with stacked Box 2 and Box 3 feeds.',
    backdropStyle: 'cobalt-mesh',
    accentColor: '#6366F1',
    secondaryColor: '#06B6D4',
    borderColor: '#818CF8',
    borderWidthPct: 0.007,
    layers: [
      { id: 'bg', name: 'Background', kind: 'background', sourceId: null, visible: true, rect: fullLayerRect() },
      { id: 'box1', name: 'Box1', kind: 'box', sourceId: null, visible: true, rect: { x: 0.03, y: 0.14, w: 0.56, h: 0.72 }, boxNumber: 1 },
      { id: 'box2', name: 'Box2', kind: 'box', sourceId: null, visible: true, rect: { x: 0.62, y: 0.14, w: 0.35, h: 0.34 }, boxNumber: 2 },
      { id: 'box3', name: 'Box3', kind: 'box', sourceId: null, visible: true, rect: { x: 0.62, y: 0.52, w: 0.35, h: 0.34 }, boxNumber: 3 },
      { id: 'borders', name: 'Borders', kind: 'borders', sourceId: null, visible: true, rect: fullLayerRect() },
    ],
  },
  {
    id: 'QuadBox',
    name: 'QuadBox',
    description: 'Symmetric 2x2 grid showing four live inputs simultaneously.',
    backdropStyle: 'prism-bars',
    accentColor: '#F97316',
    secondaryColor: '#1D4ED8',
    borderColor: '#FB923C',
    borderWidthPct: 0.006,
    layers: [
      { id: 'bg', name: 'Background', kind: 'background', sourceId: null, visible: true, rect: fullLayerRect() },
      { id: 'box1', name: 'Box1', kind: 'box', sourceId: null, visible: true, rect: { x: 0.04, y: 0.06, w: 0.445, h: 0.415 }, boxNumber: 1 },
      { id: 'box2', name: 'Box2', kind: 'box', sourceId: null, visible: true, rect: { x: 0.515, y: 0.06, w: 0.445, h: 0.415 }, boxNumber: 2 },
      { id: 'box3', name: 'Box3', kind: 'box', sourceId: null, visible: true, rect: { x: 0.04, y: 0.525, w: 0.445, h: 0.415 }, boxNumber: 3 },
      { id: 'box4', name: 'Box4', kind: 'box', sourceId: null, visible: true, rect: { x: 0.515, y: 0.525, w: 0.445, h: 0.415 }, boxNumber: 4 },
      { id: 'borders', name: 'Borders', kind: 'borders', sourceId: null, visible: true, rect: fullLayerRect() },
    ],
  },
  {
    id: 'PiPTopRight',
    name: 'PiPTopRight',
    description: 'Full-frame host camera with an upper-right inset picture-in-picture box.',
    backdropStyle: 'studio-horizon',
    accentColor: '#0EA5E9',
    secondaryColor: '#0F172A',
    borderColor: '#38BDF8',
    borderWidthPct: 0.006,
    layers: [
      { id: 'bg', name: 'Background', kind: 'background', sourceId: null, visible: true, rect: fullLayerRect() },
      { id: 'box1', name: 'Box1', kind: 'box', sourceId: null, visible: true, rect: { x: 0.0, y: 0.0, w: 1.0, h: 1.0 }, boxNumber: 1 },
      { id: 'box2', name: 'Box2', kind: 'box', sourceId: null, visible: true, rect: { x: 0.64, y: 0.06, w: 0.32, h: 0.34 }, boxNumber: 2 },
      { id: 'borders', name: 'Borders', kind: 'borders', sourceId: null, visible: true, rect: fullLayerRect() },
    ],
  },
  {
    id: 'PiPTopLeft',
    name: 'PiPTopLeft',
    description: 'Full-frame main feed with an upper-left inset picture-in-picture box.',
    backdropStyle: 'slate-grid',
    accentColor: '#8B5CF6',
    secondaryColor: '#0F172A',
    borderColor: '#A78BFA',
    borderWidthPct: 0.006,
    layers: [
      { id: 'bg', name: 'Background', kind: 'background', sourceId: null, visible: true, rect: fullLayerRect() },
      { id: 'box1', name: 'Box1', kind: 'box', sourceId: null, visible: true, rect: { x: 0.0, y: 0.0, w: 1.0, h: 1.0 }, boxNumber: 1 },
      { id: 'box2', name: 'Box2', kind: 'box', sourceId: null, visible: true, rect: { x: 0.04, y: 0.06, w: 0.32, h: 0.34 }, boxNumber: 2 },
      { id: 'borders', name: 'Borders', kind: 'borders', sourceId: null, visible: true, rect: fullLayerRect() },
    ],
  },
  {
    id: 'OverShoulder',
    name: 'OverShoulder',
    description: 'Broadcast anchor left window paired with a larger right presentation box.',
    backdropStyle: 'multi-diamond',
    accentColor: '#0284C7',
    secondaryColor: '#312E81',
    borderColor: '#38BDF8',
    borderWidthPct: 0.007,
    layers: [
      { id: 'bg', name: 'Background', kind: 'background', sourceId: null, visible: true, rect: fullLayerRect() },
      { id: 'box1', name: 'Box1', kind: 'box', sourceId: null, visible: true, rect: { x: 0.035, y: 0.17, w: 0.34, h: 0.66 }, boxNumber: 1 },
      { id: 'box2', name: 'Box2', kind: 'box', sourceId: null, visible: true, rect: { x: 0.405, y: 0.14, w: 0.56, h: 0.72 }, boxNumber: 2 },
      { id: 'borders', name: 'Borders', kind: 'borders', sourceId: null, visible: true, rect: fullLayerRect() },
    ],
  },
  {
    id: 'TripleRight',
    name: 'TripleRight',
    description: 'Stacked Box 1 and Box 2 on the left with a featured wide Box 3 on the right.',
    backdropStyle: 'cobalt-mesh',
    accentColor: '#14B8A6',
    secondaryColor: '#1E3A8A',
    borderColor: '#2DD4BF',
    borderWidthPct: 0.007,
    layers: [
      { id: 'bg', name: 'Background', kind: 'background', sourceId: null, visible: true, rect: fullLayerRect() },
      { id: 'box1', name: 'Box1', kind: 'box', sourceId: null, visible: true, rect: { x: 0.03, y: 0.14, w: 0.35, h: 0.34 }, boxNumber: 1 },
      { id: 'box2', name: 'Box2', kind: 'box', sourceId: null, visible: true, rect: { x: 0.03, y: 0.52, w: 0.35, h: 0.34 }, boxNumber: 2 },
      { id: 'box3', name: 'Box3', kind: 'box', sourceId: null, visible: true, rect: { x: 0.41, y: 0.14, w: 0.56, h: 0.72 }, boxNumber: 3 },
      { id: 'borders', name: 'Borders', kind: 'borders', sourceId: null, visible: true, rect: fullLayerRect() },
    ],
  },
  {
    id: 'TripleRow',
    name: 'TripleRow',
    description: 'Three equal side-by-side vertical panels for panel debates or commentary.',
    backdropStyle: 'slate-grid',
    accentColor: '#F59E0B',
    secondaryColor: '#1E293B',
    borderColor: '#FBBF24',
    borderWidthPct: 0.006,
    layers: [
      { id: 'bg', name: 'Background', kind: 'background', sourceId: null, visible: true, rect: fullLayerRect() },
      { id: 'box1', name: 'Box1', kind: 'box', sourceId: null, visible: true, rect: { x: 0.025, y: 0.14, w: 0.30, h: 0.72 }, boxNumber: 1 },
      { id: 'box2', name: 'Box2', kind: 'box', sourceId: null, visible: true, rect: { x: 0.35, y: 0.14, w: 0.30, h: 0.72 }, boxNumber: 2 },
      { id: 'box3', name: 'Box3', kind: 'box', sourceId: null, visible: true, rect: { x: 0.675, y: 0.14, w: 0.30, h: 0.72 }, boxNumber: 3 },
      { id: 'borders', name: 'Borders', kind: 'borders', sourceId: null, visible: true, rect: fullLayerRect() },
    ],
  },
  {
    id: 'TripleFocusTop',
    name: 'TripleFocusTop',
    description: 'Wide main stage frame on top with two speaker boxes anchored underneath.',
    backdropStyle: 'studio-horizon',
    accentColor: '#EC4899',
    secondaryColor: '#1E1B4B',
    borderColor: '#F472B6',
    borderWidthPct: 0.006,
    layers: [
      { id: 'bg', name: 'Background', kind: 'background', sourceId: null, visible: true, rect: fullLayerRect() },
      { id: 'box1', name: 'Box1', kind: 'box', sourceId: null, visible: true, rect: { x: 0.10, y: 0.04, w: 0.80, h: 0.56 }, boxNumber: 1 },
      { id: 'box2', name: 'Box2', kind: 'box', sourceId: null, visible: true, rect: { x: 0.10, y: 0.63, w: 0.385, h: 0.32 }, boxNumber: 2 },
      { id: 'box3', name: 'Box3', kind: 'box', sourceId: null, visible: true, rect: { x: 0.515, y: 0.63, w: 0.385, h: 0.32 }, boxNumber: 3 },
      { id: 'borders', name: 'Borders', kind: 'borders', sourceId: null, visible: true, rect: fullLayerRect() },
    ],
  },
  {
    id: 'QuadFeatured',
    name: 'QuadFeatured',
    description: 'One dominant left feed beside a compact vertical strip of three guests.',
    backdropStyle: 'multi-diamond',
    accentColor: '#10B981',
    secondaryColor: '#0F172A',
    borderColor: '#34D399',
    borderWidthPct: 0.006,
    layers: [
      { id: 'bg', name: 'Background', kind: 'background', sourceId: null, visible: true, rect: fullLayerRect() },
      { id: 'box1', name: 'Box1', kind: 'box', sourceId: null, visible: true, rect: { x: 0.025, y: 0.06, w: 0.66, h: 0.88 }, boxNumber: 1 },
      { id: 'box2', name: 'Box2', kind: 'box', sourceId: null, visible: true, rect: { x: 0.71, y: 0.06, w: 0.265, h: 0.27 }, boxNumber: 2 },
      { id: 'box3', name: 'Box3', kind: 'box', sourceId: null, visible: true, rect: { x: 0.71, y: 0.365, w: 0.265, h: 0.27 }, boxNumber: 3 },
      { id: 'box4', name: 'Box4', kind: 'box', sourceId: null, visible: true, rect: { x: 0.71, y: 0.67, w: 0.265, h: 0.27 }, boxNumber: 4 },
      { id: 'borders', name: 'Borders', kind: 'borders', sourceId: null, visible: true, rect: fullLayerRect() },
    ],
  },
  {
    id: 'FiveBox',
    name: 'FiveBox',
    description: 'Two large upper boxes over a balanced row of three lower contributors.',
    backdropStyle: 'prism-bars',
    accentColor: '#3B82F6',
    secondaryColor: '#0EA5E9',
    borderColor: '#60A5FA',
    borderWidthPct: 0.006,
    layers: [
      { id: 'bg', name: 'Background', kind: 'background', sourceId: null, visible: true, rect: fullLayerRect() },
      { id: 'box1', name: 'Box1', kind: 'box', sourceId: null, visible: true, rect: { x: 0.04, y: 0.06, w: 0.445, h: 0.48 }, boxNumber: 1 },
      { id: 'box2', name: 'Box2', kind: 'box', sourceId: null, visible: true, rect: { x: 0.515, y: 0.06, w: 0.445, h: 0.48 }, boxNumber: 2 },
      { id: 'box3', name: 'Box3', kind: 'box', sourceId: null, visible: true, rect: { x: 0.04, y: 0.58, w: 0.29, h: 0.36 }, boxNumber: 3 },
      { id: 'box4', name: 'Box4', kind: 'box', sourceId: null, visible: true, rect: { x: 0.355, y: 0.58, w: 0.29, h: 0.36 }, boxNumber: 4 },
      { id: 'box5', name: 'Box5', kind: 'box', sourceId: null, visible: true, rect: { x: 0.67, y: 0.58, w: 0.29, h: 0.36 }, boxNumber: 5 },
      { id: 'borders', name: 'Borders', kind: 'borders', sourceId: null, visible: true, rect: fullLayerRect() },
    ],
  },
  {
    id: 'SixBox',
    name: 'SixBox',
    description: 'Clean 3x2 broadcast panel layout supporting six simultaneous sources.',
    backdropStyle: 'cobalt-mesh',
    accentColor: '#F97316',
    secondaryColor: '#334155',
    borderColor: '#FB923C',
    borderWidthPct: 0.005,
    layers: [
      { id: 'bg', name: 'Background', kind: 'background', sourceId: null, visible: true, rect: fullLayerRect() },
      { id: 'box1', name: 'Box1', kind: 'box', sourceId: null, visible: true, rect: { x: 0.025, y: 0.08, w: 0.30, h: 0.39 }, boxNumber: 1 },
      { id: 'box2', name: 'Box2', kind: 'box', sourceId: null, visible: true, rect: { x: 0.35, y: 0.08, w: 0.30, h: 0.39 }, boxNumber: 2 },
      { id: 'box3', name: 'Box3', kind: 'box', sourceId: null, visible: true, rect: { x: 0.675, y: 0.08, w: 0.30, h: 0.39 }, boxNumber: 3 },
      { id: 'box4', name: 'Box4', kind: 'box', sourceId: null, visible: true, rect: { x: 0.025, y: 0.53, w: 0.30, h: 0.39 }, boxNumber: 4 },
      { id: 'box5', name: 'Box5', kind: 'box', sourceId: null, visible: true, rect: { x: 0.35, y: 0.53, w: 0.30, h: 0.39 }, boxNumber: 5 },
      { id: 'box6', name: 'Box6', kind: 'box', sourceId: null, visible: true, rect: { x: 0.675, y: 0.53, w: 0.30, h: 0.39 }, boxNumber: 6 },
      { id: 'borders', name: 'Borders', kind: 'borders', sourceId: null, visible: true, rect: fullLayerRect() },
    ],
  },
];

export function getVirtualSetTemplate(templateId: string): VirtualSetTemplateDefinition {
  return (
    VIRTUAL_SET_TEMPLATES.find((t) => t.id === templateId || t.name === templateId) ||
    VIRTUAL_SET_TEMPLATES[0]
  );
}

export function cloneLayers(layers: readonly VirtualSetLayer[]): VirtualSetLayer[] {
  return layers.map((layer) => ({
    ...layer,
    rect: { ...layer.rect },
  }));
}

export function createDefaultCameraState(
  speed: VirtualSetSpeed = 'M',
  presetDurationsMs: VirtualSetPresetDurations = DEFAULT_PRESET_DURATIONS_MS
): VirtualSetCameraState {
  const durationMs = speed === 'C' ? 0 : presetDurationsMs[speed];
  return {
    view: 'overviewA',
    speed,
    durationMs,
    overviewBRect: { ...OVERVIEW_RECT },
    fitMode: 'fit',
    presetDurationsMs: { ...presetDurationsMs },
  };
}

/**
 * Creates a fresh VirtualSetInput instance from a layout template definition.
 * All boxes start unassigned so placeholder numbers render immediately.
 */
export function createVirtualSetInputFromTemplate(
  id: string,
  number: number,
  templateId: string
): VirtualSetInput {
  const template = getVirtualSetTemplate(templateId);
  return {
    id,
    number,
    template: template.name,
    layers: cloneLayers(template.layers),
    camera: createDefaultCameraState('S'),
  };
}

/**
 * Resets all layer rects and camera view back to template defaults while
 * keeping currently assigned layer sourceIds intact.
 */
export function resetVirtualSetPositions(current: VirtualSetInput): VirtualSetInput {
  const template = getVirtualSetTemplate(current.template);
  const byId = new Map(current.layers.map((l) => [l.id, l]));
  const resetLayers = template.layers.map((tplLayer) => {
    const existing = byId.get(tplLayer.id);
    return {
      ...tplLayer,
      rect: { ...tplLayer.rect },
      sourceId: existing ? existing.sourceId : null,
      visible: existing ? existing.visible : tplLayer.visible,
    };
  });

  return {
    ...current,
    layers: resetLayers,
    camera: {
      ...current.camera,
      view: 'overviewA',
      overviewBRect: { ...OVERVIEW_RECT },
    },
  };
}

/**
 * Formats the Setup tab layer dropdown ordering: Background, Borders, Box1..BoxN.
 */
export function getOrderedSetupLayers(layers: readonly VirtualSetLayer[]): VirtualSetLayer[] {
  const bg = layers.filter((l) => l.kind === 'background');
  const borders = layers.filter((l) => l.kind === 'borders');
  const boxes = layers
    .filter((l) => l.kind === 'box')
    .sort((a, b) => (a.boxNumber ?? 0) - (b.boxNumber ?? 0));
  return [...bg, ...borders, ...boxes];
}
