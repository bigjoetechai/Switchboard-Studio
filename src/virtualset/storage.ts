import type { VirtualSetInput, VirtualSetPresetDurations } from './types';
import { DEFAULT_PRESET_DURATIONS_MS } from './templates';

const VIRTUAL_SET_STORAGE_KEY = 'switchboard_virtualsets_v1';
const VIRTUAL_SET_DURATIONS_KEY = 'switchboard_virtualset_durations_v1';

/**
 * Persists a map of Virtual Set configurations keyed by input ID so saved
 * states can be restored alongside Switchboard projects/presets.
 */
export function saveVirtualSetsToStorage(sets: readonly VirtualSetInput[]): void {
  try {
    localStorage.setItem(VIRTUAL_SET_STORAGE_KEY, JSON.stringify(sets));
  } catch {
    // Ignore storage quota errors in constrained browsers
  }
}

export function loadVirtualSetsFromStorage(): VirtualSetInput[] {
  try {
    const raw = localStorage.getItem(VIRTUAL_SET_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isVirtualSetInputLike);
  } catch {
    return [];
  }
}

export function savePresetDurationsToStorage(durations: VirtualSetPresetDurations): void {
  try {
    localStorage.setItem(VIRTUAL_SET_DURATIONS_KEY, JSON.stringify(durations));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPresetDurationsFromStorage(): VirtualSetPresetDurations {
  try {
    const raw = localStorage.getItem(VIRTUAL_SET_DURATIONS_KEY);
    if (!raw) return { ...DEFAULT_PRESET_DURATIONS_MS };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return { ...DEFAULT_PRESET_DURATIONS_MS };
    }
    const rec = parsed as Record<string, unknown>;
    return {
      F: typeof rec.F === 'number' && Number.isFinite(rec.F) && rec.F >= 0 ? rec.F : DEFAULT_PRESET_DURATIONS_MS.F,
      M: typeof rec.M === 'number' && Number.isFinite(rec.M) && rec.M >= 0 ? rec.M : DEFAULT_PRESET_DURATIONS_MS.M,
      S: typeof rec.S === 'number' && Number.isFinite(rec.S) && rec.S >= 0 ? rec.S : DEFAULT_PRESET_DURATIONS_MS.S,
    };
  } catch {
    return { ...DEFAULT_PRESET_DURATIONS_MS };
  }
}

function isVirtualSetInputLike(value: unknown): value is VirtualSetInput {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  return (
    typeof rec.id === 'string' &&
    typeof rec.number === 'number' &&
    typeof rec.template === 'string' &&
    Array.isArray(rec.layers) &&
    typeof rec.camera === 'object' &&
    rec.camera !== null
  );
}

/**
 * Strips dangling sourceIds referencing deleted inputs when restoring a project.
 */
export function reconcileVirtualSetSources(
  vs: VirtualSetInput,
  validInputIds: ReadonlySet<string>
): VirtualSetInput {
  let changed = false;
  const layers = vs.layers.map((layer) => {
    if (layer.sourceId && (layer.sourceId === vs.id || !validInputIds.has(layer.sourceId))) {
      changed = true;
      return { ...layer, sourceId: null };
    }
    return layer;
  });
  return changed ? { ...vs, layers } : vs;
}
