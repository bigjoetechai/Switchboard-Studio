import type { InputType } from '../types/broadcast';

export const RECENT_INPUTS_STORAGE_KEY = 'switchboard_recent_inputs_v1';
const MAX_RECENT_ITEMS = 30;

export interface RecentInputEntry {
  id: string;
  kind: string; // AddInputKind key for tab recall
  inputType?: InputType;
  label: string;
  subtitle: string;
  usedAt: number;
  // Optional recall metadata for non-file sources
  deviceId?: string;
  sourceUrl?: string;
  solidColor?: string;
  ndiChannelName?: string;
  omtSourceAddress?: string;
  omtSourceName?: string;
  virtualSetTemplateId?: string;
  browserInteractive?: boolean;
  browserInputMode?: 'mouse' | 'mouse-keyboard';
  browserAudioEnabled?: boolean;
  browserUseProxy?: boolean;
  zoomMeetingId?: string;
  zoomPasscode?: string;
  zoomDisplayName?: string;
  zoomJoinUrl?: string;
  delaySeconds?: number;
  requiresFile?: boolean;
}

export function loadRecentInputs(): RecentInputEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_INPUTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is RecentInputEntry =>
        Boolean(x) && typeof x.id === 'string' && typeof x.label === 'string' && typeof x.kind === 'string'
    );
  } catch {
    return [];
  }
}

export function saveRecentInputs(entries: RecentInputEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      RECENT_INPUTS_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_RECENT_ITEMS))
    );
  } catch {
    // ignore storage quota errors
  }
}

export function recordRecentInput(
  entry: Omit<RecentInputEntry, 'id' | 'usedAt'>
): RecentInputEntry[] {
  const existing = loadRecentInputs();
  const dedupeKey = [
    entry.kind,
    entry.label.trim().toLowerCase(),
    (entry.sourceUrl || '').trim().toLowerCase(),
    (entry.deviceId || '').trim(),
    (entry.ndiChannelName || '').trim().toLowerCase(),
    (entry.omtSourceAddress || '').trim().toLowerCase(),
    (entry.virtualSetTemplateId || '').trim().toLowerCase(),
    (entry.solidColor || '').trim().toLowerCase(),
  ].join('|');

  const filtered = existing.filter((item) => {
    const k = [
      item.kind,
      item.label.trim().toLowerCase(),
      (item.sourceUrl || '').trim().toLowerCase(),
      (item.deviceId || '').trim(),
      (item.ndiChannelName || '').trim().toLowerCase(),
      (item.omtSourceAddress || '').trim().toLowerCase(),
      (item.virtualSetTemplateId || '').trim().toLowerCase(),
      (item.solidColor || '').trim().toLowerCase(),
    ].join('|');
    return k !== dedupeKey;
  });

  const next: RecentInputEntry[] = [
    {
      ...entry,
      id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      usedAt: Date.now(),
    },
    ...filtered,
  ].slice(0, MAX_RECENT_ITEMS);

  saveRecentInputs(next);
  return next;
}

export function removeRecentInput(id: string): RecentInputEntry[] {
  const next = loadRecentInputs().filter((item) => item.id !== id);
  saveRecentInputs(next);
  return next;
}

export function clearRecentInputs(): RecentInputEntry[] {
  saveRecentInputs([]);
  return [];
}
