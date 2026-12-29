import type {
  ExportedVirtualSetConfig,
  ExportedVirtualSetLayer,
  VirtualSetCameraState,
  VirtualSetFitMode,
  VirtualSetInput,
  VirtualSetLayer,
  VirtualSetLayerKind,
  VirtualSetPresetDurations,
  VirtualSetRect,
  VirtualSetSpeed,
} from './types';
import {
  DEFAULT_PRESET_DURATIONS_MS,
  OVERVIEW_RECT,
  getVirtualSetTemplate,
} from './templates';
import { clamp } from './cameraMath';

export interface InputNameRef {
  id: string;
  name: string;
}

export interface ImportVirtualSetResult {
  virtualSet: VirtualSetInput;
  suggestedName: string;
  matchedCount: number;
  missingSourceNames: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseRect(raw: unknown, fallback: VirtualSetRect): VirtualSetRect {
  if (!isRecord(raw)) return { ...fallback };
  const x = typeof raw.x === 'number' && Number.isFinite(raw.x) ? raw.x : fallback.x;
  const y = typeof raw.y === 'number' && Number.isFinite(raw.y) ? raw.y : fallback.y;
  const w = typeof raw.w === 'number' && Number.isFinite(raw.w) ? raw.w : fallback.w;
  const h = typeof raw.h === 'number' && Number.isFinite(raw.h) ? raw.h : fallback.h;
  return {
    x: clamp(x, -0.5, 1.5),
    y: clamp(y, -0.5, 1.5),
    w: clamp(w, 0.02, 1.0),
    h: clamp(h, 0.02, 1.0),
  };
}

function isLayerKind(value: unknown): value is VirtualSetLayerKind {
  return value === 'background' || value === 'borders' || value === 'box';
}

function isSpeed(value: unknown): value is VirtualSetSpeed {
  return value === 'F' || value === 'M' || value === 'S' || value === 'C';
}

function isFitMode(value: unknown): value is VirtualSetFitMode {
  return value === 'fit' || value === 'crop';
}

function parsePresetDurations(raw: unknown): VirtualSetPresetDurations {
  if (!isRecord(raw)) return { ...DEFAULT_PRESET_DURATIONS_MS };
  return {
    F: typeof raw.F === 'number' && Number.isFinite(raw.F) ? clamp(raw.F, 0, 60000) : DEFAULT_PRESET_DURATIONS_MS.F,
    M: typeof raw.M === 'number' && Number.isFinite(raw.M) ? clamp(raw.M, 0, 60000) : DEFAULT_PRESET_DURATIONS_MS.M,
    S: typeof raw.S === 'number' && Number.isFinite(raw.S) ? clamp(raw.S, 0, 60000) : DEFAULT_PRESET_DURATIONS_MS.S,
  };
}

/**
 * Serializes a VirtualSetInput into a portable JSON config referencing
 * assigned inputs by human-readable name.
 */
export function serializeVirtualSet(
  vs: VirtualSetInput,
  inputName: string,
  allInputs: readonly InputNameRef[]
): ExportedVirtualSetConfig {
  const nameById = new Map<string, string>();
  for (const inp of allInputs) {
    nameById.set(inp.id, inp.name);
  }

  const layers: ExportedVirtualSetLayer[] = vs.layers.map((layer) => ({
    id: layer.id,
    name: layer.name,
    kind: layer.kind,
    sourceName: layer.sourceId ? nameById.get(layer.sourceId) ?? null : null,
    visible: layer.visible,
    rect: { ...layer.rect },
    ...(typeof layer.boxNumber === 'number' ? { boxNumber: layer.boxNumber } : {}),
  }));

  return {
    format: 'switchboard-virtualset',
    version: 1,
    template: vs.template,
    name: inputName || vs.template,
    exportedAt: new Date().toISOString(),
    layers,
    camera: {
      ...vs.camera,
      overviewBRect: vs.camera.overviewBRect
        ? { ...vs.camera.overviewBRect }
        : { ...OVERVIEW_RECT },
      presetDurationsMs: { ...vs.camera.presetDurationsMs },
    },
  };
}

/**
 * Triggers a browser file download of the serialized Virtual Set JSON config.
 */
export function downloadVirtualSetJson(
  vs: VirtualSetInput,
  inputName: string,
  allInputs: readonly InputNameRef[]
): string {
  const payload = serializeVirtualSet(vs, inputName, allInputs);
  const json = JSON.stringify(payload, null, 2);
  const safeFileName = (inputName || vs.template)
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const filename = `${safeFileName || 'virtual-set'}.virtualset.json`;

  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

/**
 * Parses and validates an imported Virtual Set JSON string, resolving layer
 * input assignments by case-insensitive name against `availableInputs`.
 */
export function parseImportedVirtualSet(
  rawJson: string,
  newId: string,
  newNumber: number,
  availableInputs: readonly InputNameRef[]
): ImportVirtualSetResult {
  const parsed: unknown = JSON.parse(rawJson);
  if (!isRecord(parsed)) {
    throw new Error('Invalid Virtual Set JSON file: expected an object.');
  }
  if (parsed.format !== 'switchboard-virtualset') {
    throw new Error('Unrecognized file format. Expected a Switchboard Virtual Set JSON export.');
  }

  const templateId = typeof parsed.template === 'string' ? parsed.template : 'DoubleBox';
  const template = getVirtualSetTemplate(templateId);
  const suggestedName =
    typeof parsed.name === 'string' && parsed.name.trim().length > 0
      ? parsed.name.trim()
      : template.name;

  const idByLowerName = new Map<string, string>();
  for (const inp of availableInputs) {
    idByLowerName.set(inp.name.trim().toLowerCase(), inp.id);
  }

  const missingSourceNames: string[] = [];
  let matchedCount = 0;

  const rawLayers = Array.isArray(parsed.layers) ? parsed.layers : [];
  const layers: VirtualSetLayer[] = [];

  if (rawLayers.length > 0) {
    for (let i = 0; i < rawLayers.length; i += 1) {
      const entry = rawLayers[i];
      if (!isRecord(entry)) continue;
      const kind = isLayerKind(entry.kind) ? entry.kind : 'box';
      const id = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : `layer-${i + 1}`;
      const tplMatch = template.layers.find((t) => t.id === id);
      const name =
        typeof entry.name === 'string' && entry.name.trim()
          ? entry.name.trim()
          : tplMatch?.name ?? id;
      const visible = typeof entry.visible === 'boolean' ? entry.visible : true;
      const rect = parseRect(entry.rect, tplMatch?.rect ?? OVERVIEW_RECT);
      const boxNumber =
        typeof entry.boxNumber === 'number' && Number.isFinite(entry.boxNumber)
          ? Math.max(1, Math.round(entry.boxNumber))
          : tplMatch?.boxNumber;

      let sourceId: string | null = null;
      if (typeof entry.sourceName === 'string' && entry.sourceName.trim().length > 0) {
        const lookup = entry.sourceName.trim().toLowerCase();
        const foundId = idByLowerName.get(lookup) ?? null;
        if (foundId) {
          sourceId = foundId;
          matchedCount += 1;
        } else {
          missingSourceNames.push(entry.sourceName.trim());
        }
      }

      layers.push({
        id,
        name,
        kind,
        sourceId,
        visible,
        rect,
        ...(typeof boxNumber === 'number' ? { boxNumber } : {}),
      });
    }
  }

  const finalLayers =
    layers.length > 0
      ? layers
      : template.layers.map((l) => ({ ...l, rect: { ...l.rect } }));

  const rawCam = isRecord(parsed.camera) ? parsed.camera : {};
  const presetDurationsMs = parsePresetDurations(rawCam.presetDurationsMs);
  const speed: VirtualSetSpeed | null =
    rawCam.speed === null ? null : isSpeed(rawCam.speed) ? rawCam.speed : 'S';
  const durationMs =
    typeof rawCam.durationMs === 'number' && Number.isFinite(rawCam.durationMs)
      ? clamp(Math.round(rawCam.durationMs), 0, 60000)
      : speed === 'C'
      ? 0
      : speed
      ? presetDurationsMs[speed]
      : DEFAULT_PRESET_DURATIONS_MS.S;

  const camera: VirtualSetCameraState = {
    view: typeof rawCam.view === 'string' && rawCam.view.trim() ? rawCam.view.trim() : 'overviewA',
    speed,
    durationMs,
    overviewBRect: rawCam.overviewBRect
      ? parseRect(rawCam.overviewBRect, OVERVIEW_RECT)
      : { ...OVERVIEW_RECT },
    fitMode: isFitMode(rawCam.fitMode) ? rawCam.fitMode : 'fit',
    presetDurationsMs,
  };

  return {
    virtualSet: {
      id: newId,
      number: newNumber,
      template: template.name,
      layers: finalLayers,
      camera,
    },
    suggestedName,
    matchedCount,
    missingSourceNames,
  };
}
