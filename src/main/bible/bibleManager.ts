import fs from 'node:fs/promises';
import path from 'node:path';
import type { App, BrowserWindow, Dialog, IpcMain, IpcMainInvokeEvent } from 'electron';
import { importBib, type BibBible, type BibMeta } from './bibImporter';
import { importEwb, type EwbBible } from './ewbImporter';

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

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const MAX_BIB_FILE_BYTES = 150 * 1024 * 1024; // 150 MB guard

/** Strictly sanitize a shortName or filename into a safe filesystem id (no traversal). */
export function sanitizeBibId(raw: string): string {
  const cleaned = String(raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || `bible_${Date.now().toString(36)}`;
}

/** Resolve <biblesDir>/<id>.json and assert strict directory confinement. */
function resolveSafeBibleJsonPath(biblesDir: string, id: string): string {
  if (!SAFE_ID_RE.test(id)) {
    throw new Error('Invalid Bible identifier.');
  }
  const base = path.resolve(biblesDir);
  const resolved = path.resolve(base, `${id}.json`);
  if (!resolved.startsWith(base + path.sep)) {
    throw new Error('Invalid Bible storage path.');
  }
  return resolved;
}

export function countBibleVerses(bible: BibBible): number {
  let total = 0;
  for (const chMap of Object.values(bible.chapters)) {
    for (const verses of Object.values(chMap)) {
      total += verses.length;
    }
  }
  return total;
}

export function buildBibleSummary(
  id: string,
  bible: BibBible,
  fileSizeBytes: number,
  importedAt: string
): BibSummary {
  return {
    id,
    meta: bible.meta,
    bookCount: bible.books.length,
    verseCount: countBibleVerses(bible),
    fileSizeBytes,
    importedAt,
  };
}

/** Map low-level Access/Jet parser errors into clear user-facing messages. */
export function formatBibImportError(err: unknown, fileLabel?: string): string {
  const msg = err instanceof Error ? err.message : String(err || '');
  const prefix = fileLabel ? `"${fileLabel}": ` : '';
  if (/not a bible show \.bib|not an access database/i.test(msg)) {
    return `${prefix}Not a valid Bible Show .bib file (expected a Microsoft Access / Jet database).`;
  }
  if (/missing table/i.test(msg)) {
    return `${prefix}${msg} Expected Bible Show tables: Bible, Structure, and Info.`;
  }
  if (/page|offset|range|buffer|corrupt|invalid|encrypt|password/i.test(msg)) {
    return `${prefix}This .bib file appears corrupted, truncated, or password-protected (${msg}).`;
  }
  return `${prefix}${msg || 'Failed to import .bib file.'}`;
}

/** Map an EasyWorship .ewb Bible into the unified BibBible storage/UI shape. */
export function ewbToBibBible(ewb: EwbBible): BibBible {
  const chapters: BibBible['chapters'] = {};
  for (const [bookKey, chMap] of Object.entries(ewb.chapters)) {
    const bn = Number(bookKey);
    chapters[bn] = {};
    for (const [chKey, verses] of Object.entries(chMap)) {
      const cn = Number(chKey);
      chapters[bn][cn] = verses.map((v) => ({
        verse: v.verse,
        html: v.html,
        text: v.text,
      }));
    }
  }
  const raw: Record<string, string> = {
    format: 'ewb',
    translationId: String(ewb.meta.translationId),
    licenseKey: String(ewb.meta.licenseKey),
    formatVersion: String(ewb.meta.formatVersion),
    warnings: String(ewb.warnings.length),
  };
  if (ewb.warnings.length > 0) {
    raw.warningSample = ewb.warnings.slice(0, 5).join(' | ');
  }
  return {
    meta: {
      name: ewb.meta.name,
      shortName: ewb.meta.shortName,
      language: ewb.meta.language,
      copyright: ewb.meta.copyright,
      description: ewb.meta.license || '',
      protected: ewb.meta.licensed,
      hasRedWords: false,
      raw,
    },
    books: ewb.books.map((b) => ({
      number: b.number,
      title: b.title,
      abbreviation: b.abbreviation,
      fullTitle: b.altName || b.title,
      chapterCount: b.chapterCount,
    })),
    chapters,
  };
}

/** Map low-level EasyWorship .ewb parser errors into clear user-facing messages. */
export function formatEwbImportError(err: unknown, fileLabel?: string): string {
  const msg = err instanceof Error ? err.message : String(err || '');
  const prefix = fileLabel ? `"${fileLabel}": ` : '';
  if (/legacy \(pre-sqlite\)/i.test(msg)) {
    return `${prefix}${msg}`;
  }
  if (/not a recognised \.ewb|missing table/i.test(msg)) {
    return `${prefix}${msg}`;
  }
  return `${prefix}${msg || 'Failed to import .ewb file.'}`;
}

interface ElectronBibleDeps {
  app: App;
  dialog: Dialog;
  ipcMain: IpcMain;
  assertLocalOriginSender: (event: IpcMainInvokeEvent) => void;
  getMainWindow?: () => BrowserWindow | null;
}

interface StoredBibPayload {
  id: string;
  importedAt: string;
  bible: BibBible;
}

/**
 * Registers Electron IPC handlers for importing, listing, loading, and removing
 * Bible Show (.bib) files stored in app.getPath('userData')/bibles/<shortName>.json.
 * Never bundles any Bible with the application.
 */
export function registerElectronBibleManager(deps: ElectronBibleDeps) {
  const { app, dialog, ipcMain, assertLocalOriginSender, getMainWindow } = deps;
  const biblesDir = path.join(app.getPath('userData'), 'bibles');
  const cache = new Map<string, StoredBibPayload>();

  const ensureDir = async () => {
    await fs.mkdir(biblesDir, { recursive: true });
  };

  ipcMain.handle('bible:import', async (event): Promise<BibImportResult> => {
    assertLocalOriginSender(event);
    const parentWin = getMainWindow ? getMainWindow() : null;
    const dialogOpts: Electron.OpenDialogOptions = {
      title: 'Import Bible (.bib / .ewb) File',
      properties: ['openFile'],
      filters: [
        { name: 'Bible Databases (.bib, .ewb)', extensions: ['bib', 'ewb'] },
        { name: 'Bible Show Database', extensions: ['bib'] },
        { name: 'EasyWorship Bible', extensions: ['ewb'] },
      ],
    };
    const picked = parentWin && !parentWin.isDestroyed()
      ? await dialog.showOpenDialog(parentWin, dialogOpts)
      : await dialog.showOpenDialog(dialogOpts);

    if (picked.canceled || !picked.filePaths || picked.filePaths.length === 0) {
      return { canceled: true };
    }

    const filePath = picked.filePaths[0];
    const fileLabel = path.basename(filePath);
    const isEwb = /\.ewb$/i.test(fileLabel);
    const isBib = /\.bib$/i.test(fileLabel);
    if (!isBib && !isEwb) {
      throw new Error(`"${fileLabel}" is not a .bib or .ewb file.`);
    }

    const stat = await fs.stat(filePath);
    if (stat.size > MAX_BIB_FILE_BYTES) {
      throw new Error(`"${fileLabel}" is too large (${Math.round(stat.size / (1024 * 1024))} MB). Max 150 MB.`);
    }

    let bible: BibBible;
    try {
      bible = isEwb ? ewbToBibBible(await importEwb(filePath)) : await importBib(filePath);
    } catch (err) {
      throw new Error(isEwb ? formatEwbImportError(err, fileLabel) : formatBibImportError(err, fileLabel));
    }

    if (bible.books.length === 0 || countBibleVerses(bible) === 0) {
      throw new Error(`"${fileLabel}" loaded, but contains no books or verses.`);
    }

    await ensureDir();
    const baseName = bible.meta.shortName || path.basename(filePath, path.extname(filePath));
    const id = sanitizeBibId(baseName);
    const destPath = resolveSafeBibleJsonPath(biblesDir, id);
    const importedAt = new Date().toISOString();
    const payload: StoredBibPayload = { id, importedAt, bible };

    // Write atomically via temp file + rename so crashes never leave a truncated JSON file
    const jsonText = JSON.stringify(payload);
    const tmpPath = `${destPath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, jsonText, 'utf8');
    try {
      await fs.rename(tmpPath, destPath);
    } catch (renameErr: unknown) {
      const code = (renameErr as NodeJS.ErrnoException)?.code;
      if (code === 'EPERM' || code === 'EBUSY' || code === 'EEXIST') {
        try {
          await fs.unlink(destPath);
        } catch {
          // ignore if destination does not exist
        }
        await fs.rename(tmpPath, destPath);
      } else {
        await fs.unlink(tmpPath).catch(() => {});
        throw renameErr;
      }
    }

    cache.set(id, payload);
    const summary = buildBibleSummary(id, bible, Buffer.byteLength(jsonText, 'utf8'), importedAt);
    return { canceled: false, id, summary, bible };
  });

  ipcMain.handle('bible:list', async (event): Promise<BibSummary[]> => {
    assertLocalOriginSender(event);
    await ensureDir();
    const entries = await fs.readdir(biblesDir, { withFileTypes: true });
    const summaries: BibSummary[] = [];

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const id = entry.name.slice(0, -5);
      if (!SAFE_ID_RE.test(id)) continue;

      try {
        const filePath = resolveSafeBibleJsonPath(biblesDir, id);
        const stat = await fs.stat(filePath);
        let payload = cache.get(id);
        if (!payload) {
          const raw = await fs.readFile(filePath, 'utf8');
          const parsed = JSON.parse(raw) as Partial<StoredBibPayload>;
          if (!parsed.bible || !parsed.bible.meta || !Array.isArray(parsed.bible.books)) continue;
          payload = {
            id,
            importedAt: typeof parsed.importedAt === 'string' ? parsed.importedAt : stat.mtime.toISOString(),
            bible: parsed.bible,
          };
          cache.set(id, payload);
        }
        summaries.push(buildBibleSummary(id, payload.bible, stat.size, payload.importedAt));
      } catch {
        // Skip unreadable or corrupt cached entry without crashing list
      }
    }

    return summaries.sort((a, b) => a.meta.name.localeCompare(b.meta.name));
  });

  ipcMain.handle('bible:load', async (event, rawId: unknown): Promise<BibBible> => {
    assertLocalOriginSender(event);
    if (typeof rawId !== 'string' || !SAFE_ID_RE.test(rawId)) {
      throw new Error('Invalid Bible identifier.');
    }
    const cached = cache.get(rawId);
    if (cached) return cached.bible;

    const filePath = resolveSafeBibleJsonPath(biblesDir, rawId);
    let raw: string;
    try {
      raw = await fs.readFile(filePath, 'utf8');
    } catch {
      throw new Error(`Bible "${rawId}" could not be found on disk.`);
    }

    const parsed = JSON.parse(raw) as Partial<StoredBibPayload>;
    if (!parsed.bible || !parsed.bible.meta || !Array.isArray(parsed.bible.books)) {
      throw new Error(`Stored Bible "${rawId}" is corrupt. Please re-import the .bib file.`);
    }
    const payload: StoredBibPayload = {
      id: rawId,
      importedAt: typeof parsed.importedAt === 'string' ? parsed.importedAt : new Date().toISOString(),
      bible: parsed.bible,
    };
    cache.set(rawId, payload);
    return payload.bible;
  });

  ipcMain.handle('bible:remove', async (event, rawId: unknown): Promise<{ removed: boolean }> => {
    assertLocalOriginSender(event);
    if (typeof rawId !== 'string' || !SAFE_ID_RE.test(rawId)) {
      throw new Error('Invalid Bible identifier.');
    }
    cache.delete(rawId);
    const filePath = resolveSafeBibleJsonPath(biblesDir, rawId);
    try {
      await fs.unlink(filePath);
      return { removed: true };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') return { removed: false };
      throw new Error(`Failed to remove Bible "${rawId}".`);
    }
  });
}
