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

const FALLBACK_DOUBLE_BOX_TEMPLATE: VirtualSetTemplateDefinition = {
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
};

/**
 * Built-in Multi-Box sample layouts removed per user request.
 * Custom layouts can still be loaded via JSON Import.
 */
export const VIRTUAL_SET_TEMPLATES: readonly VirtualSetTemplateDefinition[] = [];

export function getVirtualSetTemplate(templateId: string): VirtualSetTemplateDefinition {
  return (
    VIRTUAL_SET_TEMPLATES.find((t) => t.id === templateId || t.name === templateId) ||
    FALLBACK_DOUBLE_BOX_TEMPLATE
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
