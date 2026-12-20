/**
 * Renderer client for Bible Show (.bib) files.
 * Uses the narrow frozen Electron preload bridge (`window.api`) when available,
 * and falls back to the Express `/api/bible/bib-*` endpoints in web preview mode.
 */

export interface BibMeta {
  name: string;
  shortName: string;
  language: string;
  copyright: string;
  description: string;
  protected: boolean;
  hasRedWords: boolean;
  raw: Record<string, string>;
}

export interface BibBook {
  number: number;
  title: string;
  abbreviation: string;
  fullTitle: string;
  chapterCount: number;
}

export interface BibVerse {
  verse: number;
  html: string;
  text: string;
  title?: string;
  footnote?: string;
}

export interface BibBible {
  meta: BibMeta;
  books: BibBook[];
  chapters: Record<number, Record<number, BibVerse[]>>;
}

export interface BibSummary {
  id: string;
  meta: BibMeta;
  bookCount: number;
  verseCount: number;
  fileSizeBytes: number;
  importedAt: string;
}

export interface BibImportResult {
  canceled?: boolean;
  id?: string;
  summary?: BibSummary;
  bible?: BibBible;
}

interface BibleWindowApi {
  importBible: () => Promise<BibImportResult>;
  listBibles: () => Promise<BibSummary[]>;
  loadBible: (id: string) => Promise<BibBible>;
  removeBible: (id: string) => Promise<{ removed: boolean }>;
}

declare global {
  interface Window {
    api?: BibleWindowApi;
  }
}

const memoryCache = new Map<string, BibBible>();

export function hasDesktopBibleApi(): boolean {
  return typeof window !== 'undefined' && Boolean(window.api && typeof window.api.importBible === 'function');
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export async function listBibles(): Promise<BibSummary[]> {
  if (hasDesktopBibleApi()) {
    return window.api!.listBibles();
  }
  const res = await fetch('/api/bible/bib-list');
  const data = (await res.json()) as { bibles?: BibSummary[]; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load imported Bibles.');
  }
  return Array.isArray(data.bibles) ? data.bibles : [];
}

export async function importBibleViaDialog(): Promise<BibImportResult> {
  if (!hasDesktopBibleApi()) {
    throw new Error('Native file dialog is only available in the desktop app. Use drag-and-drop or the file picker.');
  }
  const result = await window.api!.importBible();
  if (!result.canceled && result.id && result.bible) {
    memoryCache.set(result.id, result.bible);
  }
  return result;
}

export async function importBibleFromFile(file: File): Promise<BibImportResult> {
  const isEwb = /\.ewb$/i.test(file.name);
  const isBib = /\.bib$/i.test(file.name);
  if (!isBib && !isEwb) {
    throw new Error(`"${file.name}" is not a .bib or .ewb file. Please select a Bible Show (.bib) or EasyWorship (.ewb) database.`);
  }
  if (file.size > 150 * 1024 * 1024) {
    throw new Error(`"${file.name}" is too large (${Math.round(file.size / (1024 * 1024))} MB). Max 150 MB.`);
  }
  const buf = await file.arrayBuffer();
  const dataBase64 = arrayBufferToBase64(buf);
  const endpoint = isEwb ? '/api/bible/ewb-import' : '/api/bible/bib-import';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName: file.name, dataBase64 }),
  });
  const rawText = await res.text();
  let data: {
    id?: string;
    summary?: BibSummary;
    bible?: BibBible;
    error?: string;
  } = {};
  try {
    data = rawText ? (JSON.parse(rawText) as typeof data) : {};
  } catch {
    data = { error: res.status === 413 ? `"${file.name}" is too large to upload.` : rawText.slice(0, 200) };
  }
  if (!res.ok || !data.id || !data.bible) {
    throw new Error(data.error || `Failed to import "${file.name}".`);
  }
  memoryCache.set(data.id, data.bible);
  return { canceled: false, id: data.id, summary: data.summary, bible: data.bible };
}

export async function loadBible(id: string): Promise<BibBible> {
  const cached = memoryCache.get(id);
  if (cached) return cached;

  let bible: BibBible;
  if (hasDesktopBibleApi()) {
    bible = await window.api!.loadBible(id);
  } else {
    const res = await fetch(`/api/bible/bib-load/${encodeURIComponent(id)}`);
    const data = (await res.json()) as { bible?: BibBible; error?: string };
    if (!res.ok || !data.bible) {
      throw new Error(data.error || `Failed to load Bible "${id}".`);
    }
    bible = data.bible;
  }
  memoryCache.set(id, bible);
  return bible;
}

export async function removeBible(id: string): Promise<void> {
  memoryCache.delete(id);
  if (hasDesktopBibleApi()) {
    await window.api!.removeBible(id);
    return;
  }
  const res = await fetch(`/api/bible/bib-remove/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Failed to remove Bible "${id}".`);
  }
}
