import crypto from 'crypto';
import dgram from 'dgram';
import dns from 'dns/promises';
import express from 'express';
import fs from 'fs';
import http from 'http';
import net from 'net';
import os from 'os';
import path from 'path';
import { spawn, ChildProcess } from 'child_process';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import { WebSocketServer, WebSocket } from 'ws';
import { decryptAndParseBibleFile } from './server/bibleDecrypter';
import {
  getMediaBinaryStatus,
  resolveFfmpegBinary,
  resolveFfprobeBinary,
} from './server/ffmpegPaths';
import { registerOmtHub } from './server/omtHub';
import { importBib, type BibBible } from './src/main/bible/bibImporter';
import { importEwb } from './src/main/bible/ewbImporter';
import { importEwSongs } from './server/ewSongImporter';
import {
  buildBibleSummary,
  countBibleVerses,
  ewbToBibBible,
  formatBibImportError,
  formatEwbImportError,
  sanitizeBibId,
} from './src/main/bible/bibleManager';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_PORT = 3000;
const MAX_ACTIVE_RELAYS = 4;
let activeRelays = 0;
const MAX_ACTIVE_RECORDINGS = 2;
let activeRecordings = 0;

export interface StartServerOptions {
  port?: number;
  host?: string;
  staticDir?: string;
  desktop?: boolean;
}

export interface StartedStudioServer {
  server: http.Server;
  port: number;
  host: string;
  close: () => Promise<void>;
}

function sampleCpuTimes() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.irq + t.idle;
  }
  return { idle, total };
}

let prevCpuSample = sampleCpuTimes();
let lastCpuPercent = 0;

function getSystemPerformance() {
  const next = sampleCpuTimes();
  const totalDiff = next.total - prevCpuSample.total;
  const idleDiff = next.idle - prevCpuSample.idle;
  if (totalDiff > 0) {
    lastCpuPercent = Math.max(
      0,
      Math.min(100, Math.round(((totalDiff - idleDiff) / totalDiff) * 100))
    );
    prevCpuSample = next;
  }
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = Math.max(0, totalMem - freeMem);
  const memPercent = totalMem > 0 ? Math.round((usedMem / totalMem) * 100) : 0;
  return { cpuPercent: lastCpuPercent, memPercent };
}

function isDisallowedHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !lower ||
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower === '0.0.0.0' ||
    lower === '::1'
  ) {
    return true;
  }

  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map((n) => parseInt(n, 10));
    if (parts.length !== 4 || parts.some(Number.isNaN)) return true;
    const [a, b] = parts;
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
  } else if (ipVersion === 6) {
    if (
      lower === '::1' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.') ||
      lower.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
  }
  return false;
}

function buildValidatedRtmpTarget(rtmpUrl: unknown, streamKey: unknown): { target?: string; error?: string } {
  if (typeof rtmpUrl !== 'string' || typeof streamKey !== 'string') {
    return { error: 'Missing RTMP server URL or stream key.' };
  }
  const trimmedUrl = rtmpUrl.trim();
  const trimmedKey = streamKey.trim();

  if (
    !trimmedKey ||
    trimmedKey.length > 256 ||
    /[\s\r\n\0]/.test(trimmedKey) ||
    trimmedKey === 'xxxx-xxxx-xxxx-xxxx' ||
    trimmedKey === 'stream-vertical-xxxx'
  ) {
    return { error: 'Enter a valid stream key in Stream Settings before going live.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmedUrl);
  } catch {
    return { error: 'Invalid RTMP server URL format.' };
  }

  if (parsed.protocol !== 'rtmp:' && parsed.protocol !== 'rtmps:') {
    return { error: 'Only rtmp:// or rtmps:// server URLs are supported by the relay.' };
  }

  if (isDisallowedHost(parsed.hostname)) {
    return { error: 'Target RTMP host is not permitted.' };
  }

  const base = trimmedUrl.replace(/\/+$/, '');
  return { target: `${base}/${trimmedKey}` };
}

export async function startServer(
  options: StartServerOptions = {}
): Promise<StartedStudioServer> {
  const FFMPEG_BIN = resolveFfmpegBinary();
  const FFPROBE_BIN = resolveFfprobeBinary();
  const mediaBinaries = getMediaBinaryStatus();
  const isDesktopMode = Boolean(options.desktop || process.env.SWITCHBOARD_DESKTOP === '1');
  const listenHost =
    options.host ??
    (isDesktopMode ? '127.0.0.1' : '0.0.0.0');
  const listenPort =
    typeof options.port === 'number'
      ? options.port
      : Number.isInteger(Number(process.env.PORT)) && process.env.PORT !== undefined && process.env.PORT !== ''
      ? Number(process.env.PORT)
      : DEFAULT_PORT;

  const app = express();
  const server = http.createServer(app);

  const defaultJsonParser = express.json({ limit: '64kb' });
  const largeImportPaths = new Set([
    '/api/import/songs-db',
    '/api/import/bible-db',
    '/api/import/bible-file',
    '/api/import/song-doc',
    '/api/bible/bib-import',
    '/api/bible/ewb-import',
  ]);
  app.use((req, res, next) => {
    if (largeImportPaths.has(req.path)) return next();
    return defaultJsonParser(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    const perf = getSystemPerformance();
    res.json({
      ok: true,
      desktop: isDesktopMode,
      ffmpegBundled: mediaBinaries.ffmpegBundled,
      ffprobeBundled: mediaBinaries.ffprobeBundled,
      activeRelays,
      maxRelays: MAX_ACTIVE_RELAYS,
      activeRecordings,
      cpuPercent: perf.cpuPercent,
      memPercent: perf.memPercent,
    });
  });

  // In-app Feedback -> GitHub Issues proxy (keeps token strictly on the server)
  const DEFAULT_FEEDBACK_REPO = 'bigjoetechai/Switchboard-Studio';
  const FEEDBACK_RATE_WINDOW_MS = 10 * 60 * 1000;
  const FEEDBACK_RATE_MAX = 5;
  const feedbackRateBuckets = new Map<string, number[]>();

  const resolveFeedbackRepo = (): string | null => {
    const raw = (process.env.GITHUB_FEEDBACK_REPO || DEFAULT_FEEDBACK_REPO).trim();
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(raw)) return null;
    const parts = raw.split('/');
    if (parts.some((p) => p === '.' || p === '..')) return null;
    return raw;
  };

  const getFeedbackToken = (): string =>
    (process.env.GITHUB_FEEDBACK_TOKEN || process.env.GITHUB_TOKEN || '').trim();

  const stripControlChars = (value: string): string =>
    value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim();

  const FEEDBACK_CATEGORY_META: Record<
    'feedback' | 'bug' | 'feature',
    { label: string; prefix: string; heading: string }
  > = {
    feedback: { label: 'feedback', prefix: '[Feedback]', heading: 'General Feedback' },
    bug: { label: 'bug', prefix: '[Bug]', heading: 'Bug Report' },
    feature: { label: 'enhancement', prefix: '[Feature]', heading: 'Feature Request' },
  };

  app.get('/api/feedback/status', (_req, res) => {
    const configured = Boolean(getFeedbackToken() && resolveFeedbackRepo());
    res.json({ configured });
  });

  app.post('/api/feedback', async (req, res) => {
    const token = getFeedbackToken();
    const repo = resolveFeedbackRepo();
    if (!token || !repo) {
      res.status(503).json({
        ok: false,
        configured: false,
        error:
          'Direct GitHub feedback is not configured yet. Please set GITHUB_FEEDBACK_TOKEN in server environment variables.',
      });
      return;
    }

    const now = Date.now();
    const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 80);
    // Prune stale buckets to keep memory bounded
    if (feedbackRateBuckets.size > 500) {
      for (const [k, timestamps] of feedbackRateBuckets.entries()) {
        const recent = timestamps.filter((t) => now - t < FEEDBACK_RATE_WINDOW_MS);
        if (recent.length === 0) feedbackRateBuckets.delete(k);
        else feedbackRateBuckets.set(k, recent);
      }
    }
    const existingHits = (feedbackRateBuckets.get(clientIp) || []).filter(
      (t) => now - t < FEEDBACK_RATE_WINDOW_MS
    );
    if (existingHits.length >= FEEDBACK_RATE_MAX) {
      res.status(429).json({
        ok: false,
        error: 'Too many feedback submissions. Please wait a few minutes and try again.',
      });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rawCategory = typeof body.category === 'string' ? body.category.trim().toLowerCase() : 'feedback';
    if (rawCategory !== 'feedback' && rawCategory !== 'bug' && rawCategory !== 'feature') {
      res.status(400).json({ ok: false, error: 'Invalid feedback category.' });
      return;
    }
    const categoryMeta = FEEDBACK_CATEGORY_META[rawCategory];

    const title = typeof body.title === 'string' ? stripControlChars(body.title) : '';
    const message = typeof body.message === 'string' ? body.message.replace(/\u0000/g, '').trim() : '';
    const contact = typeof body.contact === 'string' ? stripControlChars(body.contact).slice(0, 120) : '';

    if (title.length < 3 || title.length > 120) {
      res.status(400).json({ ok: false, error: 'Subject must be between 3 and 120 characters.' });
      return;
    }
    if (message.length < 10 || message.length > 4000) {
      res.status(400).json({ ok: false, error: 'Message must be between 10 and 4,000 characters.' });
      return;
    }

    const envLines: string[] = [];
    if (body.includeSystemInfo === true && body.env && typeof body.env === 'object') {
      const envObj = body.env as Record<string, unknown>;
      const version =
        typeof envObj.version === 'string' ? stripControlChars(envObj.version).slice(0, 32) : '';
      const runtime =
        typeof envObj.runtime === 'string' ? stripControlChars(envObj.runtime).slice(0, 64) : '';
      const canvas =
        typeof envObj.canvas === 'string' ? stripControlChars(envObj.canvas).slice(0, 64) : '';
      if (version) envLines.push(`- **Version:** v${version.replace(/^v/, '')}`);
      if (runtime) envLines.push(`- **Runtime:** ${runtime}`);
      if (canvas) envLines.push(`- **Canvas:** ${canvas}`);
    }

    const issueSections: string[] = [
      `### ${categoryMeta.heading}`,
      message,
    ];
    if (contact) {
      issueSections.push('', `**Submitted by / Contact:** ${contact}`);
    }
    if (envLines.length > 0) {
      issueSections.push('', '### Environment', ...envLines);
    }
    issueSections.push('', '_Sent directly from Switchboard Studio in-app feedback._');

    const issuePayload = {
      title: `${categoryMeta.prefix} ${title}`.slice(0, 140),
      body: issueSections.join('\n'),
      labels: [categoryMeta.label],
    };

    existingHits.push(now);
    feedbackRateBuckets.set(clientIp, existingHits);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    try {
      const ghRes = await fetch(`https://api.github.com/repos/${repo}/issues`, {
        method: 'POST',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'User-Agent': 'Switchboard-Studio-Feedback',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify(issuePayload),
        signal: controller.signal,
      });

      if (!ghRes.ok) {
        console.warn(`[Feedback] GitHub Issues API returned status ${ghRes.status}`);
        const userMsg =
          ghRes.status === 401 || ghRes.status === 403
            ? 'GitHub rejected the server feedback token. Please check token permissions.'
            : ghRes.status === 404
            ? 'GitHub repository or Issues tab could not be found.'
            : 'Could not submit feedback to GitHub right now. Please try again shortly.';
        res.status(502).json({ ok: false, error: userMsg });
        return;
      }

      const created = (await ghRes.json()) as { number?: number; html_url?: string };

      const safeUrl =
        typeof created.html_url === 'string' && created.html_url.startsWith('https://github.com/')
          ? created.html_url
          : undefined;

      res.status(201).json({
        ok: true,
        issueNumber: typeof created.number === 'number' ? created.number : undefined,
        issueUrl: safeUrl,
      });
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      res.status(isTimeout ? 504 : 502).json({
        ok: false,
        error: isTimeout
          ? 'Timed out while sending feedback to GitHub. Please try again.'
          : 'Network error while sending feedback to GitHub. Please try again.',
      });
    } finally {
      clearTimeout(timeoutId);
    }
  });

  const getDefaultRecordingDir = (): string => {
    const homeVideos = path.join(os.homedir(), 'Videos', 'Switchboard');
    try {
      fs.mkdirSync(homeVideos, { recursive: true });
      return homeVideos;
    } catch {
      const fallback = path.join(os.tmpdir(), 'switchboard-recordings');
      fs.mkdirSync(fallback, { recursive: true });
      return fallback;
    }
  };

  const resolveValidatedRecordingDir = (requested?: unknown): { dir?: string; error?: string } => {
    if (requested === undefined || requested === null || String(requested).trim() === '') {
      return { dir: getDefaultRecordingDir() };
    }
    if (typeof requested !== 'string' || requested.includes('\0') || requested.length > 512) {
      return { error: 'Invalid recording folder path.' };
    }
    const raw = requested.trim();
    if (!path.isAbsolute(raw)) {
      return { error: 'Recording folder must be an absolute local directory path.' };
    }
    const resolved = path.resolve(raw);
    try {
      const stat = fs.statSync(resolved);
      if (!stat.isDirectory()) {
        return { error: 'Selected recording path is not a directory.' };
      }
      fs.accessSync(resolved, fs.constants.W_OK);
      return { dir: resolved };
    } catch {
      return { error: 'Selected recording folder does not exist or is not writable.' };
    }
  };

  const getFreeDiskBytes = (targetDir: string): number | undefined => {
    try {
      const stats = fs.statfsSync(targetDir);
      return Number(stats.bavail) * Number(stats.bsize);
    } catch {
      return undefined;
    }
  };

  app.get('/api/desktop/disk-space', (req, res) => {
    const { dir, error } = resolveValidatedRecordingDir(req.query.folder);
    if (!dir) {
      res.status(400).json({ error: error || 'Invalid folder.' });
      return;
    }
    res.json({
      folderPath: dir,
      freeBytes: getFreeDiskBytes(dir) ?? null,
    });
  });

  // ---- Bible Version API Proxy (Cached + Validated) ----
  const ALLOWED_BIBLE_VERSIONS = new Set(['KJV', 'ESV', 'NASB']);
  const BIBLE_API_COM_MAP: Record<string, string> = {
    KJV: 'kjv',
  };
  const BIBLE_BOOK_NAMES = [
    '',
    'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy',
    'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
    '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra',
    'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs',
    'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations',
    'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
    'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk',
    'Zephaniah', 'Haggai', 'Zechariah', 'Malachi',
    'Matthew', 'Mark', 'Luke', 'John', 'Acts',
    'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians',
    'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy',
    '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James',
    '1 Peter', '2 Peter', '1 John', '2 John', '3 John',
    'Jude', 'Revelation',
  ];

  const bibleChapterCache = new Map<string, { verse: number; text: string }[]>();

  function cleanScriptureText(raw: string): string {
    return raw
      .replace(/<S>[^<]*<\/S>/gi, '')
      .replace(/<sup[^>]*>[^<]*<\/sup>/gi, '')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/\s+/g, ' ')
      .trim();
  }

  app.get('/api/bible/chapter', async (req, res) => {
    const version = String(req.query.version || 'KJV').trim().toUpperCase();
    const book = parseInt(String(req.query.book || ''), 10);
    const chapter = parseInt(String(req.query.chapter || ''), 10);

    if (!ALLOWED_BIBLE_VERSIONS.has(version)) {
      res.status(400).json({ error: 'Unsupported Bible version.' });
      return;
    }
    if (version === 'TPT' || version === 'PTP') {
      res.status(404).json({
        error:
          'The Passion Translation (TPT / PTP) is copyrighted and not available via free public APIs. Click Import in Bible Studio to load your licensed copy (XML, JSON, SQLite, or MySword/e-Sword).',
      });
      return;
    }
    if (!Number.isInteger(book) || book < 1 || book > 66) {
      res.status(400).json({ error: 'Book ID must be between 1 and 66.' });
      return;
    }
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > 150) {
      res.status(400).json({ error: 'Chapter must be between 1 and 150.' });
      return;
    }

    const cacheKey = `${version}:${book}:${chapter}`;
    const cached = bibleChapterCache.get(cacheKey);
    if (cached) {
      res.json({ version, book, bookName: BIBLE_BOOK_NAMES[book], chapter, verses: cached });
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const upstream = await fetch(
        `https://bolls.life/get-text/${encodeURIComponent(version)}/${book}/${chapter}/`,
        { signal: controller.signal }
      );
      clearTimeout(timeout);

      if (upstream.ok) {
        const data = (await upstream.json()) as Array<{ verse?: number; text?: string }>;
        if (Array.isArray(data) && data.length > 0) {
          const verses = data
            .filter((item) => typeof item.verse === 'number' && typeof item.text === 'string')
            .map((item) => ({
              verse: item.verse as number,
              text: cleanScriptureText(item.text as string),
            }))
            .filter((v) => v.text.length > 0);

          if (verses.length > 0) {
            if (bibleChapterCache.size > 240) {
              const firstKey = bibleChapterCache.keys().next().value;
              if (firstKey) bibleChapterCache.delete(firstKey);
            }
            bibleChapterCache.set(cacheKey, verses);
            res.json({ version, book, bookName: BIBLE_BOOK_NAMES[book], chapter, verses });
            return;
          }
        }
      }
    } catch {
      // Fall through to secondary source if available
    }

    const fallbackCode = BIBLE_API_COM_MAP[version];
    if (fallbackCode) {
      try {
        const bookName = BIBLE_BOOK_NAMES[book];
        const refQuery = encodeURIComponent(`${bookName} ${chapter}`);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 7000);
        const upstream = await fetch(
          `https://bible-api.com/${refQuery}?translation=${encodeURIComponent(fallbackCode)}`,
          { signal: controller.signal }
        );
        clearTimeout(timeout);

        if (upstream.ok) {
          const data = (await upstream.json()) as {
            verses?: Array<{ verse?: number; text?: string }>;
          };
          if (Array.isArray(data.verses) && data.verses.length > 0) {
            const verses = data.verses
              .filter((v) => typeof v.verse === 'number' && typeof v.text === 'string')
              .map((v) => ({
                verse: v.verse as number,
                text: cleanScriptureText(v.text as string),
              }));
            if (verses.length > 0) {
              bibleChapterCache.set(cacheKey, verses);
              res.json({ version, book, bookName, chapter, verses });
              return;
            }
          }
        }
      } catch {
        // Fall through to error
      }
    }

    res.status(502).json({ error: 'Unable to load scripture chapter right now.' });
  });

  app.get('/api/bible/search', async (req, res) => {
    const version = String(req.query.version || 'KJV').trim().toUpperCase();
    const rawQuery = String(req.query.q || '').trim();

    if (!ALLOWED_BIBLE_VERSIONS.has(version)) {
      res.status(400).json({ error: 'Unsupported Bible version.' });
      return;
    }
    if (version === 'TPT' || version === 'PTP') {
      res.status(404).json({
        error:
          'Import a licensed local TPT / PTP Bible file in Bible Studio to search this translation.',
      });
      return;
    }
    if (rawQuery.length < 2 || rawQuery.length > 100) {
      res.status(400).json({ error: 'Search query must be between 2 and 100 characters.' });
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const upstream = await fetch(
        `https://bolls.life/v2/find/${encodeURIComponent(version)}?search=${encodeURIComponent(rawQuery)}&limit=30`,
        { signal: controller.signal }
      );
      clearTimeout(timeout);

      if (!upstream.ok) {
        res.status(502).json({ error: 'Bible search service returned an error.' });
        return;
      }

      const data = (await upstream.json()) as {
        results?: Array<{ book?: number; chapter?: number; verse?: number; text?: string }>;
      };
      const results = (Array.isArray(data.results) ? data.results : [])
        .filter(
          (r) =>
            typeof r.book === 'number' &&
            r.book >= 1 &&
            r.book <= 66 &&
            typeof r.chapter === 'number' &&
            typeof r.verse === 'number' &&
            typeof r.text === 'string'
        )
        .map((r) => ({
          book: r.book as number,
          bookName: BIBLE_BOOK_NAMES[r.book as number] || `Book ${r.book}`,
          chapter: r.chapter as number,
          verse: r.verse as number,
          text: cleanScriptureText(r.text as string),
        }));

      res.json({ version, query: rawQuery, results });
    } catch {
      res.status(502).json({ error: 'Unable to reach Bible search service.' });
    }
  });

  // ---- SQLite Database Importers (Songs.db / SongWords.db & SQLite .bib / .ewb) ----
  const importJsonParser = express.json({ limit: '210mb' });

  const quoteSqlId = (ident: string) => `"${ident.replace(/"/g, '""')}"`;

  async function openTempSqlite(dataBase64: string) {
    const buf = Buffer.from(dataBase64, 'base64');
    if (buf.length < 16 || buf.subarray(0, 15).toString('ascii') !== 'SQLite format 3') {
      throw new Error('File is not a valid SQLite 3 database.');
    }
    const tmpPath = path.join(os.tmpdir(), `switchboard_imp_${crypto.randomBytes(8).toString('hex')}.db`);
    await fs.promises.writeFile(tmpPath, buf);
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(tmpPath, { readOnly: true });
    return {
      db,
      cleanup: () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        fs.promises.unlink(tmpPath).catch(() => {});
      },
    };
  }

  function getSqliteTables(db: { prepare: (sql: string) => { all: () => unknown[] } }) {
    const rows = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all() as Array<{ name: string }>;
    return rows.map((r) => r.name);
  }

  function getTableColumns(
    db: { prepare: (sql: string) => { all: () => unknown[] } },
    tableName: string
  ) {
    const rows = db.prepare(`PRAGMA table_info(${quoteSqlId(tableName)})`).all() as Array<{
      name: string;
    }>;
    return rows.map((r) => r.name);
  }

  app.post('/api/import/songs-db', importJsonParser, async (req, res) => {
    const files = Array.isArray(req.body?.files)
      ? (req.body.files as Array<{ fileName?: unknown; dataBase64?: unknown }>)
      : [];
    if (files.length === 0 || files.length > 6) {
      res.status(400).json({ error: 'Provide 1 to 6 SQLite database files.' });
      return;
    }

    const cleanups: Array<() => void> = [];
    const tmpPaths: string[] = [];
    try {
      const opened: Array<{
        fileName: string;
        db: { prepare: (sql: string) => { all: () => unknown[] } };
        tables: string[];
      }> = [];

      let hasEwSongTable = false;
      let hasEwWordTable = false;

      for (const f of files) {
        if (typeof f.fileName !== 'string' || typeof f.dataBase64 !== 'string') continue;
        const rawBuf = Buffer.from(f.dataBase64, 'base64');
        if (
          rawBuf.length < 16 ||
          rawBuf.subarray(0, 15).toString('latin1') !== 'SQLite format 3'
        ) {
          throw new Error(
            `${f.fileName}: not a SQLite file. EasyWorship 2009 (Paradox .DB/.MB) libraries are not supported.`
          );
        }
        const tmpPath = path.join(
          os.tmpdir(),
          `sb-ewsong-${crypto.randomUUID()}.db`
        );
        await fs.promises.writeFile(tmpPath, rawBuf);
        tmpPaths.push(tmpPath);
        cleanups.push(() => {
          fs.promises.unlink(tmpPath).catch(() => {});
        });

        const handle = await openTempSqlite(f.dataBase64);
        cleanups.push(handle.cleanup);
        const tables = getSqliteTables(handle.db);
        const lowerSet = new Set(tables.map((t) => t.toLowerCase()));
        if (lowerSet.has('song')) hasEwSongTable = true;
        if (lowerSet.has('word')) hasEwWordTable = true;
        opened.push({ fileName: f.fileName, db: handle.db, tables });
      }

      // Use dedicated sql.js EasyWorship 6/7 importer (Songs.db + SongWords.db) when EW tables are present
      if (hasEwSongTable || hasEwWordTable) {
        const ewLib = await importEwSongs(tmpPaths);
        const songs = ewLib.songs.slice(0, 2500).map((s) => ({
          title: s.title,
          author: s.author || undefined,
          copyright: s.copyright || undefined,
          ccli: s.ccli || undefined,
          words: s.lyrics,
          slides: s.slides.map((sl) => ({
            label: sl.label,
            lines: sl.lines,
            text: sl.text,
          })),
          source: 'EasyWorship (Songs.db + SongWords.db)',
        }));
        res.json({ songs, warnings: ewLib.warnings });
        return;
      }

      // EasyWorship 6/7 pairing: song table (Songs.db) + word table (SongWords.db)
      const songMetaById = new Map<
        string,
        { title: string; author?: string; ccli?: string; source: string }
      >();
      const songWordsById = new Map<string, { words: string; source: string }>();
      const directSongs: Array<{
        title: string;
        author?: string;
        ccli?: string;
        words: string;
        source: string;
      }> = [];

      for (const item of opened) {
        const lowerTables = item.tables.map((t) => ({ orig: t, lower: t.toLowerCase() }));

        for (const t of lowerTables) {
          const cols = getTableColumns(item.db, t.orig);
          const colMap = new Map(cols.map((c) => [c.toLowerCase(), c]));

          const titleCol =
            colMap.get('title') || colMap.get('name') || colMap.get('song_title') || colMap.get('songtitle');
          const wordsCol =
            colMap.get('words') ||
            colMap.get('lyrics') ||
            colMap.get('text') ||
            colMap.get('body') ||
            colMap.get('content');
          const authorCol = colMap.get('author') || colMap.get('artist') || colMap.get('writer');
          const ccliCol = colMap.get('ccli_number') || colMap.get('ccli') || colMap.get('song_number');
          const songIdCol = colMap.get('song_id') || colMap.get('songid');
          const idCol = colMap.get('rowid') || colMap.get('id');

          // Case A: Combined table with both title and words/lyrics (e.g. OpenLP `songs` table)
          if (titleCol && wordsCol) {
            const selectParts = [
              `${quoteSqlId(titleCol)} AS _title`,
              `${quoteSqlId(wordsCol)} AS _words`,
              authorCol ? `${quoteSqlId(authorCol)} AS _author` : `NULL AS _author`,
              ccliCol ? `${quoteSqlId(ccliCol)} AS _ccli` : `NULL AS _ccli`,
            ];
            const rows = item.db
              .prepare(`SELECT ${selectParts.join(', ')} FROM ${quoteSqlId(t.orig)} LIMIT 1500`)
              .all() as Array<{
              _title?: unknown;
              _words?: unknown;
              _author?: unknown;
              _ccli?: unknown;
            }>;

            for (const r of rows) {
              const title = String(r._title ?? '').trim();
              const words = String(r._words ?? '').trim();
              if (!title && !words) continue;
              directSongs.push({
                title: title || 'Untitled Song',
                author: r._author ? String(r._author).trim() : undefined,
                ccli: r._ccli ? String(r._ccli).trim() : undefined,
                words,
                source: item.fileName,
              });
            }
            continue;
          }

          // Case B: EasyWorship Songs.db `song` metadata table (rowid + title + author)
          if (titleCol && (t.lower === 'song' || t.lower === 'songs')) {
            const idExpr = idCol ? quoteSqlId(idCol) : 'rowid';
            const selectParts = [
              `${idExpr} AS _id`,
              `${quoteSqlId(titleCol)} AS _title`,
              authorCol ? `${quoteSqlId(authorCol)} AS _author` : `NULL AS _author`,
              ccliCol ? `${quoteSqlId(ccliCol)} AS _ccli` : `NULL AS _ccli`,
            ];
            const rows = item.db
              .prepare(`SELECT ${selectParts.join(', ')} FROM ${quoteSqlId(t.orig)} LIMIT 2500`)
              .all() as Array<{
              _id?: unknown;
              _title?: unknown;
              _author?: unknown;
              _ccli?: unknown;
            }>;
            for (const r of rows) {
              const key = String(r._id ?? '');
              const title = String(r._title ?? '').trim();
              if (!key || !title) continue;
              songMetaById.set(key, {
                title,
                author: r._author ? String(r._author).trim() : undefined,
                ccli: r._ccli ? String(r._ccli).trim() : undefined,
                source: item.fileName,
              });
            }
            continue;
          }

          // Case C: EasyWorship SongWords.db `word` table (song_id + words)
          if (wordsCol && (t.lower === 'word' || t.lower === 'words' || t.lower === 'songwords' || songIdCol)) {
            const keyExpr = songIdCol ? quoteSqlId(songIdCol) : idCol ? quoteSqlId(idCol) : 'rowid';
            const rows = item.db
              .prepare(
                `SELECT ${keyExpr} AS _sid, ${quoteSqlId(wordsCol)} AS _words FROM ${quoteSqlId(t.orig)} LIMIT 2500`
              )
              .all() as Array<{ _sid?: unknown; _words?: unknown }>;
            for (const r of rows) {
              const key = String(r._sid ?? '');
              const words = String(r._words ?? '').trim();
              if (!key || !words) continue;
              songWordsById.set(key, { words, source: item.fileName });
            }
          }
        }
      }

      // Join EasyWorship Songs.db + SongWords.db records
      if (songMetaById.size > 0 || songWordsById.size > 0) {
        const allIds = new Set([...songMetaById.keys(), ...songWordsById.keys()]);
        for (const id of allIds) {
          const meta = songMetaById.get(id);
          const wordEntry = songWordsById.get(id);
          if (meta && wordEntry) {
            directSongs.push({
              title: meta.title,
              author: meta.author,
              ccli: meta.ccli,
              words: wordEntry.words,
              source: `${meta.source} + ${wordEntry.source}`,
            });
          } else if (wordEntry) {
            directSongs.push({
              title: `Song #${id}`,
              words: wordEntry.words,
              source: wordEntry.source,
            });
          } else if (meta) {
            directSongs.push({
              title: meta.title,
              author: meta.author,
              ccli: meta.ccli,
              words: meta.title,
              source: meta.source,
            });
          }
        }
      }

      if (directSongs.length === 0) {
        res.status(422).json({
          error:
            'No recognizable song tables found in this SQLite database. Expected EasyWorship (Songs.db / SongWords.db) or OpenLP song schema.',
        });
        return;
      }

      res.json({ songs: directSongs.slice(0, 1500) });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to parse SQLite song database.',
      });
    } finally {
      cleanups.forEach((fn) => fn());
    }
  });

  const handleUniversalBibleImport = async (req: express.Request, res: express.Response) => {
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName : 'custom.bib';
    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
    const passphrase = typeof req.body?.passphrase === 'string' ? req.body.passphrase : '';
    const rawCipher = typeof req.body?.cipherMode === 'string' ? req.body.cipherMode : 'auto';
    const validCiphers = new Set(['auto', 'aes-256-cbc', 'aes-128-cbc', 'rc4', 'xor', 'zlib-scan']);
    const cipherMode = (validCiphers.has(rawCipher) ? rawCipher : 'auto') as
      | 'auto'
      | 'aes-256-cbc'
      | 'aes-128-cbc'
      | 'rc4'
      | 'xor'
      | 'zlib-scan';

    if (!dataBase64) {
      res.status(400).json({ error: 'Missing Bible file data.' });
      return;
    }

    try {
      const buf = Buffer.from(dataBase64, 'base64');
      const result = await decryptAndParseBibleFile(buf, {
        fileName,
        passphrase,
        cipherMode,
      });

      if (!result.bible) {
        res.status(422).json({
          error: result.error || `Could not extract Bible verses from "${fileName}".`,
          diagnostics: result.diagnostics,
        });
        return;
      }

      res.json({
        bible: result.bible,
        diagnostics: result.diagnostics,
      });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : `Failed to process Bible file "${fileName}".`,
      });
    }
  };

  app.post('/api/import/bible-db', importJsonParser, handleUniversalBibleImport);
  app.post('/api/import/bible-file', importJsonParser, handleUniversalBibleImport);

  // ---- Bible Show (.bib Access/Jet DB) Web-Fallback Routes ----
  // Reuses src/main/bible/bibImporter.ts verbatim via a short-lived temp file.
  const webBiblesDir = path.resolve(process.cwd(), '.data', 'bibles');
  const webBibIdRe = /^[a-zA-Z0-9_-]{1,64}$/;
  const webBibCache = new Map<string, { id: string; importedAt: string; bible: BibBible }>();

  const resolveWebBibPath = (id: string): string => {
    if (!webBibIdRe.test(id)) throw new Error('Invalid Bible identifier.');
    const resolved = path.resolve(webBiblesDir, `${id}.json`);
    if (!resolved.startsWith(webBiblesDir + path.sep)) {
      throw new Error('Invalid Bible storage path.');
    }
    return resolved;
  };

  app.get('/api/bible/bib-list', async (_req, res) => {
    try {
      await fs.promises.mkdir(webBiblesDir, { recursive: true });
      const entries = await fs.promises.readdir(webBiblesDir, { withFileTypes: true });
      const summaries = [];
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
        const id = entry.name.slice(0, -5);
        if (!webBibIdRe.test(id)) continue;
        try {
          const fp = resolveWebBibPath(id);
          const stat = await fs.promises.stat(fp);
          let payload = webBibCache.get(id);
          if (!payload) {
            const parsed = JSON.parse(await fs.promises.readFile(fp, 'utf8'));
            if (!parsed?.bible?.meta || !Array.isArray(parsed.bible.books)) continue;
            payload = {
              id,
              importedAt: typeof parsed.importedAt === 'string' ? parsed.importedAt : stat.mtime.toISOString(),
              bible: parsed.bible as BibBible,
            };
            webBibCache.set(id, payload);
          }
          summaries.push(buildBibleSummary(id, payload.bible, stat.size, payload.importedAt));
        } catch {
          // skip unreadable entry
        }
      }
      summaries.sort((a, b) => a.meta.name.localeCompare(b.meta.name));
      res.json({ bibles: summaries });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list Bibles.' });
    }
  });

  app.get('/api/bible/bib-load/:id', async (req, res) => {
    const id = String(req.params.id || '');
    if (!webBibIdRe.test(id)) {
      res.status(400).json({ error: 'Invalid Bible identifier.' });
      return;
    }
    try {
      const cached = webBibCache.get(id);
      if (cached) {
        res.json({ bible: cached.bible });
        return;
      }
      const fp = resolveWebBibPath(id);
      const parsed = JSON.parse(await fs.promises.readFile(fp, 'utf8'));
      if (!parsed?.bible?.meta || !Array.isArray(parsed.bible.books)) {
        res.status(422).json({ error: 'Stored Bible file is corrupt.' });
        return;
      }
      const payload = {
        id,
        importedAt: typeof parsed.importedAt === 'string' ? parsed.importedAt : new Date().toISOString(),
        bible: parsed.bible as BibBible,
      };
      webBibCache.set(id, payload);
      res.json({ bible: payload.bible });
    } catch {
      res.status(404).json({ error: `Bible "${id}" not found.` });
    }
  });

  app.delete('/api/bible/bib-remove/:id', async (req, res) => {
    const id = String(req.params.id || '');
    if (!webBibIdRe.test(id)) {
      res.status(400).json({ error: 'Invalid Bible identifier.' });
      return;
    }
    try {
      webBibCache.delete(id);
      const fp = resolveWebBibPath(id);
      await fs.promises.unlink(fp).catch((err: NodeJS.ErrnoException) => {
        if (err.code !== 'ENOENT') throw err;
      });
      res.json({ removed: true });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to remove Bible.' });
    }
  });

  const handleBibOrEwbImport: express.RequestHandler = async (req, res) => {
    const defaultName = req.path === '/api/bible/ewb-import' ? 'bible.ewb' : 'bible.bib';
    const fileName = path.basename(typeof req.body?.fileName === 'string' ? req.body.fileName : defaultName);
    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
    const isEwb = /\.ewb$/i.test(fileName);
    const isBib = /\.bib$/i.test(fileName);
    if (!isBib && !isEwb) {
      res.status(400).json({ error: `"${fileName}" is not a .bib or .ewb file.` });
      return;
    }
    if (!dataBase64) {
      res.status(400).json({ error: `Missing ${isEwb ? '.ewb' : '.bib'} file data.` });
      return;
    }
    const buf = Buffer.from(dataBase64, 'base64');
    if (buf.length > 150 * 1024 * 1024) {
      res.status(413).json({ error: 'File too large (max 150 MB).' });
      return;
    }
    const tmpPath = path.join(os.tmpdir(), `sb-bib-${crypto.randomUUID()}${isEwb ? '.ewb' : '.bib'}`);
    try {
      await fs.promises.writeFile(tmpPath, buf);
      const bible = isEwb ? ewbToBibBible(await importEwb(tmpPath)) : await importBib(tmpPath);
      if (bible.books.length === 0 || countBibleVerses(bible) === 0) {
        res.status(422).json({ error: `"${fileName}" loaded, but contains no books or verses.` });
        return;
      }
      await fs.promises.mkdir(webBiblesDir, { recursive: true });
      const baseName = bible.meta.shortName || path.basename(fileName, path.extname(fileName));
      const id = sanitizeBibId(baseName);
      const destPath = resolveWebBibPath(id);
      const importedAt = new Date().toISOString();
      const payload = { id, importedAt, bible };
      const jsonText = JSON.stringify(payload);
      await fs.promises.writeFile(destPath, jsonText, 'utf8');
      webBibCache.set(id, payload);
      const summary = buildBibleSummary(id, bible, Buffer.byteLength(jsonText, 'utf8'), importedAt);
      res.json({ id, summary, bible });
    } catch (err: unknown) {
      res.status(422).json({
        error: isEwb ? formatEwbImportError(err, fileName) : formatBibImportError(err, fileName),
      });
    } finally {
      await fs.promises.unlink(tmpPath).catch(() => {});
    }
  };

  app.post('/api/bible/bib-import', importJsonParser, handleBibOrEwbImport);
  app.post('/api/bible/ewb-import', importJsonParser, handleBibOrEwbImport);

  // ---- Word Document (.docx / .doc) Lyrics Extractor ----
  function decodeXmlEntities(str: string): string {
    return str
      .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(parseInt(dec, 10)))
      .replace(/&nbsp;/gi, ' ')
      .replace(/&quot;/gi, '"')
      .replace(/&apos;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&amp;/gi, '&');
  }

  function extractDocxText(buf: Buffer): string {
    // Locate ZIP End of Central Directory (signature 0x06054b50)
    let eocdOffset = -1;
    const minOffset = Math.max(0, buf.length - 65557);
    for (let i = buf.length - 22; i >= minOffset; i--) {
      if (buf.readUInt32LE(i) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error('Invalid .docx archive structure.');
    }

    const cdSize = buf.readUInt32LE(eocdOffset + 12);
    const cdOffset = buf.readUInt32LE(eocdOffset + 16);
    let pos = cdOffset;
    const cdEnd = Math.min(buf.length, cdOffset + cdSize);

    let docXmlBuffer: Buffer | null = null;

    while (pos + 46 <= cdEnd) {
      if (buf.readUInt32LE(pos) !== 0x02014b50) break;
      const compression = buf.readUInt16LE(pos + 10);
      const compSize = buf.readUInt32LE(pos + 20);
      const nameLen = buf.readUInt16LE(pos + 28);
      const extraLen = buf.readUInt16LE(pos + 30);
      const commentLen = buf.readUInt16LE(pos + 32);
      const localHeaderOffset = buf.readUInt32LE(pos + 42);
      const entryName = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');

      if (entryName === 'word/document.xml') {
        if (localHeaderOffset + 30 <= buf.length && buf.readUInt32LE(localHeaderOffset) === 0x04034b50) {
          const lNameLen = buf.readUInt16LE(localHeaderOffset + 26);
          const lExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
          const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
          const compressed = buf.subarray(dataStart, dataStart + compSize);
          if (compression === 0) {
            docXmlBuffer = compressed;
          } else if (compression === 8) {
            docXmlBuffer = zlib.inflateRawSync(compressed);
          }
        }
        break;
      }

      pos += 46 + nameLen + extraLen + commentLen;
    }

    if (!docXmlBuffer) {
      throw new Error('Could not locate word/document.xml inside .docx file.');
    }

    const xml = docXmlBuffer.toString('utf8');
    // Extract each paragraph <w:p ...>...</w:p> preserving line breaks and blank stanza separators
    const paragraphs: string[] = [];
    const pRe = /<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g;
    let pMatch: RegExpExecArray | null;

    while ((pMatch = pRe.exec(xml)) !== null) {
      const inner = pMatch[1]
        .replace(/<w:br(?:\s[^>]*)?\/>/g, '\n')
        .replace(/<w:cr(?:\s[^>]*)?\/>/g, '\n')
        .replace(/<w:tab(?:\s[^>]*)?\/>/g, '  ');
      let paraText = '';
      const tRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|(\n)/g;
      let tMatch: RegExpExecArray | null;
      while ((tMatch = tRe.exec(inner)) !== null) {
        if (tMatch[2]) paraText += '\n';
        else paraText += decodeXmlEntities(tMatch[1]);
      }
      paragraphs.push(paraText.trimEnd());
    }

    return paragraphs
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function extractLegacyDocText(buf: Buffer): string {
    // 1. Check if the .doc file is actually a ZIP (.docx), RTF, or HTML saved with .doc extension
    if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
      return extractDocxText(buf);
    }

    const headAscii = buf.subarray(0, Math.min(buf.length, 256)).toString('latin1').trimStart();
    if (headAscii.startsWith('{\\rtf')) {
      return buf.toString('latin1');
    }
    if (/^<(?:!doctype\s+html|html|xml|\?xml)/i.test(headAscii)) {
      const rawHtml = buf.toString('utf8');
      return decodeXmlEntities(
        rawHtml
          .replace(/<style[\s\S]*?<\/style>/gi, '')
          .replace(/<script[\s\S]*?<\/script>/gi, '')
          .replace(/<(?:br|\/p|\/div|\/h[1-6]|\/li)[^>]*>/gi, '\n')
          .replace(/<[^>]+>/g, '')
      )
        .replace(/\r\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }

    // 2. Binary Microsoft Word 97-2003 OLE2 (.doc) — parse WordDocument stream if OLE2 header matches
    const isOle2 =
      buf.length >= 512 &&
      buf[0] === 0xd0 &&
      buf[1] === 0xcf &&
      buf[2] === 0x11 &&
      buf[3] === 0xe0;

    let streamBuf: Buffer = buf;

    if (isOle2) {
      try {
        const sectorSize = 1 << buf.readUInt16LE(30);
        const dirStartSector = buf.readInt32LE(48);
        const fatSectors: number[] = [];
        for (let i = 0; i < 109; i++) {
          const s = buf.readInt32LE(76 + i * 4);
          if (s >= 0) fatSectors.push(s);
        }
        const fat: number[] = [];
        for (const fsIdx of fatSectors) {
          const offset = (fsIdx + 1) * sectorSize;
          if (offset + sectorSize > buf.length) break;
          for (let j = 0; j < sectorSize; j += 4) {
            fat.push(buf.readInt32LE(offset + j));
          }
        }

        const readChain = (startSector: number, maxLen?: number): Buffer => {
          const chunks: Buffer[] = [];
          let cur = startSector;
          let guard = 0;
          let total = 0;
          while (cur >= 0 && cur < fat.length && guard < 4096) {
            const off = (cur + 1) * sectorSize;
            if (off + sectorSize > buf.length) break;
            chunks.push(buf.subarray(off, off + sectorSize));
            total += sectorSize;
            if (maxLen && total >= maxLen) break;
            const next = fat[cur];
            if (next === cur || next < 0) break;
            cur = next;
            guard++;
          }
          const combined = Buffer.concat(chunks);
          return maxLen ? combined.subarray(0, maxLen) : combined;
        };

        const dirBuf = readChain(dirStartSector);
        for (let d = 0; d + 128 <= dirBuf.length; d += 128) {
          const nameSize = dirBuf.readUInt16LE(d + 64);
          if (nameSize < 2 || nameSize > 64) continue;
          const entryName = dirBuf
            .subarray(d, d + nameSize - 2)
            .toString('utf16le');
          if (entryName === 'WordDocument') {
            const startSec = dirBuf.readInt32LE(d + 116);
            const streamSize = dirBuf.readUInt32LE(d + 120);
            if (startSec >= 0 && streamSize > 64 && streamSize < 20 * 1024 * 1024) {
              streamBuf = readChain(startSec, streamSize);
            }
            break;
          }
        }
      } catch {
        // Fall back to direct buffer scanning below
      }
    }

    // Read FIB (File Information Block) text boundaries when present in WordDocument stream
    const candidates: string[] = [];
    if (streamBuf.length > 0x60 && streamBuf.readUInt16LE(0) === 0xa5ec) {
      const fcMin = streamBuf.readUInt32LE(0x18);
      const fcMac = streamBuf.readUInt32LE(0x1c);
      if (fcMin >= 0x200 && fcMac > fcMin && fcMac <= streamBuf.length) {
        const textSlice = streamBuf.subarray(fcMin, fcMac);
        // Check if text slice is mostly UTF-16LE (many zero high bytes) or CP1252 single-byte
        let zeroOdd = 0;
        const samplePairs = Math.min(200, Math.floor(textSlice.length / 2));
        for (let i = 0; i < samplePairs; i++) {
          if (textSlice[i * 2 + 1] === 0) zeroOdd++;
        }
        const decoded =
          samplePairs > 10 && zeroOdd / samplePairs > 0.6
            ? textSlice.toString('utf16le')
            : textSlice.toString('latin1');
        candidates.push(decoded);
      }
    }

    // Fallback: extract printable ASCII/CP1252 and UTF-16LE lyric runs
    if (candidates.length === 0) {
      const asciiRuns = streamBuf
        .toString('latin1')
        .replace(/[\x00-\x08\x0E-\x1F\x7F-\x9F]+/g, '\n')
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length >= 4 && /[A-Za-z]{2,}/.test(l) && !/^(?:Root Entry|WordDocument|1Table|0Table|SummaryInformation|Microsoft Word|Normal\.dot)/i.test(l));
      candidates.push(asciiRuns.join('\n'));
    }

    const cleaned = candidates[0]
      .replace(/\x13[^\x15]*\x15/g, '') // Strip Word field codes
      .replace(/[\r\x0b\x0c]/g, '\n')
      .replace(/\x07/g, ' ')
      .replace(/[\x00-\x08\x0e-\x1f]/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (cleaned.length < 4) {
      throw new Error('Could not extract readable lyrics from this .doc file.');
    }
    return cleaned;
  }

  app.post('/api/import/song-doc', importJsonParser, (req, res) => {
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName : 'song.docx';
    const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64 : '';
    if (!dataBase64) {
      res.status(400).json({ error: 'Missing document file data.' });
      return;
    }

    try {
      const buf = Buffer.from(dataBase64, 'base64');
      const ext = (fileName.split('.').pop() || '').toLowerCase();
      const text = ext === 'docx' ? extractDocxText(buf) : extractLegacyDocText(buf);
      if (!text.trim()) {
        res.status(422).json({ error: `No lyric text found inside "${fileName}".` });
        return;
      }
      res.json({ text });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : `Failed to parse "${fileName}".`,
      });
    }
  });

  // ---- Universal Embedded Video Subtitle & Audio Detector/Renderer ----
  const ALLOWED_VIDEO_EXTS = new Set([
    '.mp4',
    '.m4v',
    '.mkv',
    '.webm',
    '.mov',
    '.avi',
    '.ts',
    '.m2ts',
    '.mts',
    '.mpg',
    '.mpeg',
    '.flv',
    '.wmv',
    '.ogv',
    '.3gp',
    '.vob',
  ]);
  const BITMAP_SUBTITLE_CODECS = new Set([
    'hdmv_pgs_subtitle',
    'pgssub',
    'dvd_subtitle',
    'dvdsub',
    'dvb_subtitle',
    'dvbsub',
    'xsub',
    'hdmv_text_subtitle',
  ]);
  const BROWSER_NATIVE_AUDIO_CODECS = new Set([
    'aac',
    'mp3',
    'opus',
    'vorbis',
    'flac',
    'pcm_s16le',
    'pcm_u8',
  ]);
  const BROWSER_SMOOTH_VIDEO_CODECS = new Set(['h264', 'vp8']);
  const BROWSER_SMOOTH_PIX_FMTS = new Set(['yuv420p', 'yuvj420p', 'nv12']);

  function runProcessCapture(
    bin: string,
    args: string[],
    timeoutMs: number
  ): Promise<{ code: number | null; stdout: string; stderr: string }> {
    const resolvedBin =
      bin === 'ffmpeg' ? FFMPEG_BIN : bin === 'ffprobe' ? FFPROBE_BIN : bin;
    return new Promise((resolve) => {
      const child = spawn(resolvedBin, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            child.kill('SIGKILL');
          } catch {
            // ignore
          }
          resolve({ code: -1, stdout, stderr: 'Process timed out' });
        }
      }, timeoutMs);

      child.stdout?.on('data', (chunk: Buffer) => {
        if (stdout.length < 6 * 1024 * 1024) {
          stdout += chunk.toString('utf8');
        }
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        if (stderr.length < 32 * 1024) {
          stderr += chunk.toString('utf8');
        }
      });
      child.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ code: -1, stdout, stderr: err.message });
        }
      });
      child.on('close', (code) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ code, stdout, stderr });
        }
      });
    });
  }

  const formatAudioChannelLayout = (channels?: number): string => {
    if (!channels || !Number.isFinite(channels)) return '';
    if (channels === 1) return 'Mono';
    if (channels === 2) return 'Stereo';
    if (channels === 6) return '5.1';
    if (channels === 8) return '7.1';
    return `${channels}ch`;
  };

  const formatCodecBadge = (codec?: string): string => {
    const c = (codec || '').trim().toLowerCase();
    if (!c) return '';
    const map: Record<string, string> = {
      aac: 'AAC',
      ac3: 'AC3',
      eac3: 'E-AC3',
      dts: 'DTS',
      dca: 'DTS',
      truehd: 'TrueHD',
      mlp: 'MLP',
      flac: 'FLAC',
      opus: 'Opus',
      vorbis: 'Vorbis',
      mp3: 'MP3',
      mp2: 'MP2',
      wmav1: 'WMA',
      wmav2: 'WMA',
      wmapro: 'WMA Pro',
      alac: 'ALAC',
      pcm_s16le: 'PCM',
      pcm_s24le: 'PCM 24',
      pcm_s32le: 'PCM 32',
      pcm_bluray: 'LPCM',
      pcm_dvd: 'LPCM',
      hdmv_pgs_subtitle: 'PGS',
      pgssub: 'PGS',
      dvd_subtitle: 'DVD',
      dvdsub: 'DVD',
      dvb_subtitle: 'DVB',
      dvbsub: 'DVB',
      xsub: 'XSUB',
      subrip: 'SRT',
      srt: 'SRT',
      ass: 'ASS',
      ssa: 'SSA',
      webvtt: 'VTT',
      mov_text: 'TX3G',
      eia_608: 'CC',
    };
    return map[c] || c.toUpperCase().slice(0, 8);
  };

  const formatMediaLangLabel = (lang?: string): string => {
    const clean = (lang || '').trim().toLowerCase().split(/[-_]/)[0];
    if (!clean || clean === 'und' || clean === 'unknown' || clean === 'unk') return '';
    const map: Record<string, string> = {
      en: 'English',
      eng: 'English',
      es: 'Spanish',
      spa: 'Spanish',
      fr: 'French',
      fra: 'French',
      fre: 'French',
      de: 'German',
      deu: 'German',
      ger: 'German',
      it: 'Italian',
      ita: 'Italian',
      pt: 'Portuguese',
      por: 'Portuguese',
      ru: 'Russian',
      rus: 'Russian',
      ja: 'Japanese',
      jpn: 'Japanese',
      ko: 'Korean',
      kor: 'Korean',
      zh: 'Chinese',
      zho: 'Chinese',
      chi: 'Chinese',
      ar: 'Arabic',
      ara: 'Arabic',
      hi: 'Hindi',
      hin: 'Hindi',
      tr: 'Turkish',
      tur: 'Turkish',
      nl: 'Dutch',
      nld: 'Dutch',
      dut: 'Dutch',
      pl: 'Polish',
      pol: 'Polish',
      sv: 'Swedish',
      swe: 'Swedish',
      no: 'Norwegian',
      nor: 'Norwegian',
      da: 'Danish',
      dan: 'Danish',
      fi: 'Finnish',
      fin: 'Finnish',
      el: 'Greek',
      ell: 'Greek',
      gre: 'Greek',
      he: 'Hebrew',
      heb: 'Hebrew',
      th: 'Thai',
      tha: 'Thai',
      vi: 'Vietnamese',
      vie: 'Vietnamese',
      id: 'Indonesian',
      ind: 'Indonesian',
      ms: 'Malay',
      msa: 'Malay',
      may: 'Malay',
      ro: 'Romanian',
      ron: 'Romanian',
      rum: 'Romanian',
      cs: 'Czech',
      ces: 'Czech',
      cze: 'Czech',
      hu: 'Hungarian',
      hun: 'Hungarian',
      uk: 'Ukrainian',
      ukr: 'Ukrainian',
      tl: 'Tagalog',
      tgl: 'Tagalog',
      fil: 'Filipino',
      fa: 'Persian',
      fas: 'Persian',
      per: 'Persian',
      ur: 'Urdu',
      urd: 'Urdu',
      bn: 'Bengali',
      ben: 'Bengali',
      ta: 'Tamil',
      tam: 'Tamil',
      te: 'Telugu',
      tel: 'Telugu',
      sw: 'Swahili',
      swa: 'Swahili',
      yo: 'Yoruba',
      yor: 'Yoruba',
      ig: 'Igbo',
      ibo: 'Igbo',
      ha: 'Hausa',
      hau: 'Hausa',
    };
    return map[clean] || clean.toUpperCase();
  };

  const streamRequestToTempVideo = async (
    req: express.Request,
    prefix: string,
    maxBytes = 350 * 1024 * 1024
  ): Promise<{ tmpDir: string; tmpFile: string; totalBytes: number; tooLarge: boolean }> => {
    const rawName = String(req.query.filename || 'video.mp4');
    const rawExt = path.extname(rawName).toLowerCase();
    const safeExt = ALLOWED_VIDEO_EXTS.has(rawExt) ? rawExt : '.mp4';
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    const tmpFile = path.join(tmpDir, `upload${safeExt}`);
    const wsStream = fs.createWriteStream(tmpFile);
    let totalBytes = 0;
    let tooLarge = false;

    await new Promise<void>((resolve, reject) => {
      req.on('data', (chunk: Buffer) => {
        totalBytes += chunk.length;
        if (totalBytes > maxBytes) {
          tooLarge = true;
          wsStream.destroy();
          req.resume();
          return;
        }
        if (!wsStream.write(chunk)) {
          req.pause();
          wsStream.once('drain', () => req.resume());
        }
      });
      req.on('end', () => {
        if (tooLarge) {
          resolve();
          return;
        }
        wsStream.end(() => resolve());
      });
      req.on('error', (err) => {
        wsStream.destroy();
        reject(err);
      });
      wsStream.on('error', reject);
    });

    return { tmpDir, tmpFile, totalBytes, tooLarge };
  };

  // ---- Reusable Chunked Video Media Sessions (Bypasses 32MB Proxy Body Limit) ----
  interface VideoMediaSession {
    id: string;
    tmpDir: string;
    tmpFile: string;
    smoothFile?: string;
    smoothPromise?: Promise<string | null>;
    totalBytes: number;
    lastAccessed: number;
  }
  const MAX_VIDEO_SESSIONS = 6;
  const MAX_SESSION_TOTAL_BYTES = 1500 * 1024 * 1024; // 1.5 GB total session cap
  const MAX_CHUNK_BYTES = 12 * 1024 * 1024; // 12 MB per chunk (well under 32 MB Cloud Run limit)
  const VIDEO_SESSION_TTL_MS = 20 * 60 * 1000;
  const videoSessions = new Map<string, VideoMediaSession>();

  const destroyVideoSession = (sessionId: string) => {
    const sess = videoSessions.get(sessionId);
    if (!sess) return;
    videoSessions.delete(sessionId);
    try {
      fs.rmSync(sess.tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  };

  const pruneVideoSessions = () => {
    const now = Date.now();
    for (const [id, sess] of videoSessions.entries()) {
      if (now - sess.lastAccessed > VIDEO_SESSION_TTL_MS) {
        destroyVideoSession(id);
      }
    }
    while (videoSessions.size >= MAX_VIDEO_SESSIONS) {
      let oldestId: string | null = null;
      let oldestTs = Infinity;
      for (const [id, sess] of videoSessions.entries()) {
        if (sess.lastAccessed < oldestTs) {
          oldestTs = sess.lastAccessed;
          oldestId = id;
        }
      }
      if (oldestId) destroyVideoSession(oldestId);
      else break;
    }
  };

  const sessionCleanupTimer = setInterval(pruneVideoSessions, 5 * 60 * 1000);
  sessionCleanupTimer.unref?.();

  const isValidSessionId = (id: string): boolean => /^[a-f0-9]{24,48}$/i.test(id);

  const probeVideoFileOnDisk = async (filePath: string) => {
    const probe = await runProcessCapture(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration,format_name:stream=index,codec_type,codec_name,pix_fmt,width,height,channels,closed_captions:stream_tags=language,title:stream_disposition=default',
        '-of',
        'json',
        filePath,
      ],
      18000
    );

    if (probe.code !== 0 || !probe.stdout.trim()) {
      return {
        hasSubtitles: false,
        hasEnglishSubtitles: false,
        subtitles: [],
        englishSubtitles: [],
        audioTracks: [],
      };
    }

    interface ProbeStream {
      index?: number;
      codec_type?: string;
      codec_name?: string;
      pix_fmt?: string;
      width?: number;
      height?: number;
      channels?: number;
      closed_captions?: number;
      disposition?: { default?: number };
      tags?: { language?: string; title?: string; LANGUAGE?: string; TITLE?: string };
    }
    const parsed = JSON.parse(probe.stdout) as {
      streams?: ProbeStream[];
      format?: { duration?: string; format_name?: string };
    };
    const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
    const rawDuration = Number(parsed.format?.duration);
    const durationSec =
      Number.isFinite(rawDuration) && rawDuration > 0 ? Math.min(rawDuration, 86400) : undefined;

    const primaryVideo = streams.find((st) => st.codec_type === 'video');
    const videoCodec =
      typeof primaryVideo?.codec_name === 'string'
        ? primaryVideo.codec_name.toLowerCase()
        : undefined;
    const videoPixFmt =
      typeof primaryVideo?.pix_fmt === 'string'
        ? primaryVideo.pix_fmt.toLowerCase()
        : undefined;
    const needsVideoTranscode = Boolean(
      videoCodec &&
        (!BROWSER_SMOOTH_VIDEO_CODECS.has(videoCodec) ||
          (videoPixFmt && !BROWSER_SMOOTH_PIX_FMTS.has(videoPixFmt)))
    );

    const audioStreams = streams.filter(
      (st) =>
        st.codec_type === 'audio' &&
        typeof st.index === 'number' &&
        Number.isInteger(st.index) &&
        st.index >= 0
    );

    const audioTracks = audioStreams.slice(0, 32).map((st, trackIndex) => {
      const rawLang = (st.tags?.language || st.tags?.LANGUAGE || '').trim();
      const rawTitle = (st.tags?.title || st.tags?.TITLE || '').trim();
      const langLabel = formatMediaLangLabel(rawLang);
      const chLabel = formatAudioChannelLayout(st.channels);
      const codecName = typeof st.codec_name === 'string' ? st.codec_name.toLowerCase() : '';
      const codecBadge = formatCodecBadge(codecName);
      const browserSupported = codecName ? BROWSER_NATIVE_AUDIO_CODECS.has(codecName) : true;

      const parts: string[] = [`Track ${trackIndex + 1}`];
      if (rawTitle) {
        parts.push(rawTitle.slice(0, 34));
      } else if (langLabel) {
        parts.push(langLabel);
      } else {
        parts.push('Default Audio');
      }
      if (codecBadge && !parts.join(' ').toLowerCase().includes(codecBadge.toLowerCase())) {
        parts.push(codecBadge);
      }
      if (chLabel) parts.push(chLabel);

      return {
        id: `aud-${trackIndex}`,
        trackIndex,
        label: parts.join(' · '),
        language: rawLang || undefined,
        channels: typeof st.channels === 'number' ? st.channels : undefined,
        codec: codecName || undefined,
        isDefault: Boolean(st.disposition?.default === 1 || trackIndex === 0),
        browserSupported,
      };
    });

    const subtitleStreams = streams.filter(
      (st) =>
        st.codec_type === 'subtitle' &&
        typeof st.index === 'number' &&
        Number.isInteger(st.index) &&
        st.index >= 0
    );

    const extractVttForStream = async (streamIndex: number): Promise<string | null> => {
      const extracted = await runProcessCapture(
        'ffmpeg',
        ['-v', 'error', '-i', filePath, '-map', `0:${streamIndex}`, '-f', 'webvtt', 'pipe:1'],
        20000
      );
      if (extracted.code === 0 && extracted.stdout.includes('-->')) {
        return extracted.stdout;
      }
      return null;
    };

    const subtitles: Array<{
      id: string;
      label: string;
      language?: string;
      streamIndex: number;
      kind: 'text' | 'bitmap' | 'cc';
      codec?: string;
      isDefault?: boolean;
      needsExtract?: boolean;
      vtt?: string;
    }> = [];

    let inlineExtractedCount = 0;
    const MAX_INLINE_VTT = 10;

    for (const st of subtitleStreams.slice(0, 24)) {
      if (typeof st.index !== 'number') continue;
      const codecName = (st.codec_name || '').trim().toLowerCase();
      const isBitmap = BITMAP_SUBTITLE_CODECS.has(codecName);
      const rawLang = (st.tags?.language || st.tags?.LANGUAGE || '').trim();
      const rawTitle = (st.tags?.title || st.tags?.TITLE || '').trim();
      const langLabel = formatMediaLangLabel(rawLang);
      const codecBadge = formatCodecBadge(codecName);

      const baseName =
        rawTitle
          ? rawTitle.slice(0, 36)
          : langLabel
          ? langLabel
          : `Subtitle ${subtitles.length + 1}`;
      const suffix = isBitmap && codecBadge ? ` (${codecBadge})` : '';
      const candidateLabel = `${baseName}${suffix}`;
      const uniqueLabel = subtitles.some((x) => x.label === candidateLabel)
        ? `${candidateLabel} #${subtitles.length + 1}`
        : candidateLabel;

      if (isBitmap) {
        subtitles.push({
          id: `sub-${st.index}`,
          label: uniqueLabel,
          language: rawLang || undefined,
          streamIndex: st.index,
          kind: 'bitmap',
          codec: codecName || undefined,
          isDefault: Boolean(st.disposition?.default === 1),
          needsExtract: true,
        });
        continue;
      }

      if (inlineExtractedCount < MAX_INLINE_VTT) {
        const vtt = await extractVttForStream(st.index);
        if (vtt) {
          inlineExtractedCount++;
          subtitles.push({
            id: `sub-${st.index}`,
            label: uniqueLabel,
            language: rawLang || undefined,
            streamIndex: st.index,
            kind: 'text',
            codec: codecName || undefined,
            isDefault: Boolean(st.disposition?.default === 1),
            vtt,
          });
        } else {
          subtitles.push({
            id: `sub-${st.index}`,
            label: codecBadge ? `${baseName} (${codecBadge})` : uniqueLabel,
            language: rawLang || undefined,
            streamIndex: st.index,
            kind: 'bitmap',
            codec: codecName || undefined,
            isDefault: Boolean(st.disposition?.default === 1),
            needsExtract: true,
          });
        }
      } else {
        subtitles.push({
          id: `sub-${st.index}`,
          label: uniqueLabel,
          language: rawLang || undefined,
          streamIndex: st.index,
          kind: 'text',
          codec: codecName || undefined,
          isDefault: Boolean(st.disposition?.default === 1),
          needsExtract: true,
        });
      }
    }

    const hasEmbeddedCc = streams.some(
      (st) => st.codec_type === 'video' && st.closed_captions === 1
    );
    if (hasEmbeddedCc) {
      const safeFilterPath = filePath.replace(/\\/g, '/').replace(/([:'\\])/g, '\\$1');
      const ccExtract = await runProcessCapture(
        'ffmpeg',
        [
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          `movie=${safeFilterPath}[out0+subcc]`,
          '-map',
          '0:s',
          '-f',
          'webvtt',
          'pipe:1',
        ],
        20000
      );
      if (ccExtract.code === 0 && ccExtract.stdout.includes('-->')) {
        subtitles.push({
          id: 'sub-cc-0',
          label: 'Closed Captions (CC)',
          language: 'und',
          streamIndex: -1,
          kind: 'cc',
          codec: 'eia_608',
          isDefault: subtitles.length === 0,
          vtt: ccExtract.stdout,
        });
      }
    }

    const primarySub = subtitles.find((s) => s.isDefault) || subtitles[0];
    const primaryAud = audioTracks.find((a) => a.isDefault) || audioTracks[0];
    const needsAudioTranscode = Boolean(
      primaryAud &&
        (!primaryAud.browserSupported ||
          (typeof primaryAud.channels === 'number' && primaryAud.channels > 2) ||
          primaryAud.codec === 'opus')
    );
    return {
      hasSubtitles: subtitles.length > 0,
      hasEnglishSubtitles: subtitles.length > 0,
      trackLabel: primarySub?.label,
      vtt: primarySub?.vtt,
      subtitles,
      englishSubtitles: subtitles,
      audioTracks,
      durationSec,
      videoCodec,
      videoPixFmt,
      needsVideoTranscode,
      needsAudioTranscode,
    };
  };

  const renderAudioTrackFromDisk = async (
    filePath: string,
    workDir: string,
    trackIdx: number,
    res: express.Response
  ) => {
    const outAudioFile = path.join(workDir, `track-${trackIdx}-${Date.now()}.m4a`);
    const outMp3File = path.join(workDir, `track-${trackIdx}-${Date.now()}.mp3`);
    try {
      const extracted = await runProcessCapture(
        'ffmpeg',
        [
          '-v',
          'error',
          '-y',
          '-i',
          filePath,
          '-map',
          `0:a:${trackIdx}`,
          '-vn',
          '-sn',
          '-dn',
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-ac',
          '2',
          '-ar',
          '48000',
          '-movflags',
          '+faststart',
          outAudioFile,
        ],
        65000
      );

      if (extracted.code === 0 && fs.existsSync(outAudioFile)) {
        const audioBuf = await fs.promises.readFile(outAudioFile);
        res.setHeader('Content-Type', 'audio/mp4');
        res.setHeader('Cache-Control', 'no-store');
        res.send(audioBuf);
        return;
      }

      const fallback = await runProcessCapture(
        'ffmpeg',
        [
          '-v',
          'error',
          '-y',
          '-i',
          filePath,
          '-map',
          `0:a:${trackIdx}`,
          '-vn',
          '-sn',
          '-dn',
          '-af',
          'aformat=channel_layouts=stereo',
          '-c:a',
          'libmp3lame',
          '-b:a',
          '192k',
          '-ar',
          '48000',
          outMp3File,
        ],
        65000
      );

      if (fallback.code !== 0 || !fs.existsSync(outMp3File)) {
        res.status(422).json({ error: 'Unable to render selected audio track.' });
        return;
      }

      const mp3Buf = await fs.promises.readFile(outMp3File);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'no-store');
      res.send(mp3Buf);
    } finally {
      for (const f of [outAudioFile, outMp3File]) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {
          // ignore
        }
      }
    }
  };

  const renderBitmapOverlayFromDisk = async (
    filePath: string,
    workDir: string,
    streamIdx: number,
    res: express.Response
  ) => {
    const outOverlayFile = path.join(workDir, `subovl-${streamIdx}-${Date.now()}.webm`);
    try {
      const probe = await runProcessCapture(
        'ffprobe',
        [
          '-v',
          'error',
          '-show_entries',
          'format=duration:stream=codec_type,width,height',
          '-of',
          'json',
          filePath,
        ],
        10000
      );

      let durSec = 600;
      let outW = 1280;
      let outH = 720;
      if (probe.code === 0 && probe.stdout.trim()) {
        try {
          const parsed = JSON.parse(probe.stdout) as {
            format?: { duration?: string };
            streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
          };
          const d = Number(parsed.format?.duration);
          if (Number.isFinite(d) && d > 0) {
            durSec = Math.max(1, Math.min(14400, Math.ceil(d)));
          }
          const vStream = parsed.streams?.find(
            (s) => s.codec_type === 'video' && typeof s.width === 'number' && typeof s.height === 'number'
          );
          if (vStream?.width && vStream?.height && vStream.width > 0 && vStream.height > 0) {
            const scale = Math.min(1, 1280 / vStream.width, 720 / vStream.height);
            outW = Math.max(320, Math.round((vStream.width * scale) / 2) * 2);
            outH = Math.max(180, Math.round((vStream.height * scale) / 2) * 2);
          }
        } catch {
          // use defaults
        }
      }

      const filterGraph = `color=c=black@0.0:s=${outW}x${outH}:r=4:d=${durSec},format=rgba[bg];[0:${streamIdx}]scale=${outW}:${outH}:force_original_aspect_ratio=decrease[sub];[bg][sub]overlay=(W-w)/2:(H-h)/2:eof_action=pass:shortest=1,format=yuva420p[v]`;

      const rendered = await runProcessCapture(
        'ffmpeg',
        [
          '-v',
          'error',
          '-y',
          '-i',
          filePath,
          '-filter_complex',
          filterGraph,
          '-map',
          '[v]',
          '-an',
          '-c:v',
          'libvpx',
          '-auto-alt-ref',
          '0',
          '-pix_fmt',
          'yuva420p',
          '-b:v',
          '350k',
          '-deadline',
          'realtime',
          '-cpu-used',
          '8',
          outOverlayFile,
        ],
        85000
      );

      if (rendered.code !== 0 || !fs.existsSync(outOverlayFile)) {
        res.status(422).json({ error: 'Unable to render bitmap subtitle overlay.' });
        return;
      }

      const overlayBuf = await fs.promises.readFile(outOverlayFile);
      res.setHeader('Content-Type', 'video/webm');
      res.setHeader('Cache-Control', 'no-store');
      res.send(overlayBuf);
    } finally {
      try {
        if (fs.existsSync(outOverlayFile)) fs.unlinkSync(outOverlayFile);
      } catch {
        // ignore
      }
    }
  };

  app.post('/api/video/session/init', (req, res) => {
    try {
      pruneVideoSessions();
      const rawName = String(req.query.filename || 'video.mp4');
      const rawExt = path.extname(rawName).toLowerCase();
      const safeExt = ALLOWED_VIDEO_EXTS.has(rawExt) ? rawExt : '.mp4';
      const sessionId = crypto.randomBytes(16).toString('hex');
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-sess-'));
      const tmpFile = path.join(tmpDir, `media${safeExt}`);
      fs.writeFileSync(tmpFile, Buffer.alloc(0));
      videoSessions.set(sessionId, {
        id: sessionId,
        tmpDir,
        tmpFile,
        totalBytes: 0,
        lastAccessed: Date.now(),
      });
      res.json({ sessionId });
    } catch {
      res.status(500).json({ error: 'Failed to initialize video media session.' });
    }
  });

  app.post('/api/video/session/:sessionId/chunk', async (req, res) => {
    const sessionId = String(req.params.sessionId || '');
    if (!isValidSessionId(sessionId)) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const sess = videoSessions.get(sessionId);
    if (!sess) {
      res.status(404).json({ error: 'Media session expired.' });
      return;
    }
    sess.lastAccessed = Date.now();

    try {
      const wsStream = fs.createWriteStream(sess.tmpFile, { flags: 'a' });
      let chunkBytes = 0;
      let tooLarge = false;

      await new Promise<void>((resolve, reject) => {
        req.on('data', (chunk: Buffer) => {
          chunkBytes += chunk.length;
          if (chunkBytes > MAX_CHUNK_BYTES || sess.totalBytes + chunkBytes > MAX_SESSION_TOTAL_BYTES) {
            tooLarge = true;
            wsStream.destroy();
            req.resume();
            return;
          }
          if (!wsStream.write(chunk)) {
            req.pause();
            wsStream.once('drain', () => req.resume());
          }
        });
        req.on('end', () => {
          if (tooLarge) {
            resolve();
            return;
          }
          wsStream.end(() => resolve());
        });
        req.on('error', (err) => {
          wsStream.destroy();
          reject(err);
        });
        wsStream.on('error', reject);
      });

      if (tooLarge) {
        destroyVideoSession(sessionId);
        res.status(413).json({ error: 'Chunk or total media size exceeds limit.' });
        return;
      }

      sess.totalBytes += chunkBytes;
      sess.lastAccessed = Date.now();
      res.json({ ok: true, received: chunkBytes, totalBytes: sess.totalBytes });
    } catch {
      res.status(500).json({ error: 'Failed to append media chunk.' });
    }
  });

  app.post('/api/video/session/:sessionId/probe', async (req, res) => {
    const sessionId = String(req.params.sessionId || '');
    if (!isValidSessionId(sessionId)) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const sess = videoSessions.get(sessionId);
    if (!sess) {
      res.status(404).json({ error: 'Media session expired.' });
      return;
    }
    sess.lastAccessed = Date.now();
    try {
      const result = await probeVideoFileOnDisk(sess.tmpFile);
      res.json(result);
    } catch {
      res.json({
        hasSubtitles: false,
        hasEnglishSubtitles: false,
        subtitles: [],
        englishSubtitles: [],
        audioTracks: [],
      });
    }
  });

  app.post('/api/video/session/:sessionId/subtitle-track', async (req, res) => {
    const sessionId = String(req.params.sessionId || '');
    const rawStreamIdx = Number(req.query.streamIndex);
    if (!isValidSessionId(sessionId) || !Number.isInteger(rawStreamIdx) || rawStreamIdx < 0 || rawStreamIdx > 63) {
      res.status(400).json({ error: 'Invalid session or subtitle stream index.' });
      return;
    }
    const sess = videoSessions.get(sessionId);
    if (!sess) {
      res.status(404).json({ error: 'Media session expired.' });
      return;
    }
    sess.lastAccessed = Date.now();
    try {
      const extracted = await runProcessCapture(
        'ffmpeg',
        ['-v', 'error', '-i', sess.tmpFile, '-map', `0:${rawStreamIdx}`, '-f', 'webvtt', 'pipe:1'],
        20000
      );
      if (extracted.code !== 0 || !extracted.stdout.includes('-->')) {
        res.status(422).json({ error: 'Unable to extract selected text subtitle track.' });
        return;
      }
      res.json({ vtt: extracted.stdout });
    } catch {
      res.status(500).json({ error: 'Subtitle track extraction failed.' });
    }
  });

  app.post('/api/video/session/:sessionId/subtitle-overlay', async (req, res) => {
    const sessionId = String(req.params.sessionId || '');
    const rawStreamIdx = Number(req.query.streamIndex);
    if (!isValidSessionId(sessionId) || !Number.isInteger(rawStreamIdx) || rawStreamIdx < 0 || rawStreamIdx > 63) {
      res.status(400).json({ error: 'Invalid session or bitmap subtitle stream index.' });
      return;
    }
    const sess = videoSessions.get(sessionId);
    if (!sess) {
      res.status(404).json({ error: 'Media session expired.' });
      return;
    }
    sess.lastAccessed = Date.now();
    try {
      await renderBitmapOverlayFromDisk(sess.tmpFile, sess.tmpDir, rawStreamIdx, res);
    } catch {
      res.status(500).json({ error: 'Bitmap subtitle overlay rendering failed.' });
    }
  });

  app.post('/api/video/session/:sessionId/audio-track', async (req, res) => {
    const sessionId = String(req.params.sessionId || '');
    const rawIdx = Number(req.query.trackIndex);
    if (!isValidSessionId(sessionId) || !Number.isInteger(rawIdx) || rawIdx < 0 || rawIdx > 31) {
      res.status(400).json({ error: 'Invalid session or audio track index.' });
      return;
    }
    const sess = videoSessions.get(sessionId);
    if (!sess) {
      res.status(404).json({ error: 'Media session expired.' });
      return;
    }
    sess.lastAccessed = Date.now();
    try {
      await renderAudioTrackFromDisk(sess.tmpFile, sess.tmpDir, rawIdx, res);
    } catch {
      res.status(500).json({ error: 'Audio track rendering failed.' });
    }
  });

  const transcodeSmoothMp4OnDisk = async (
    sourceFile: string,
    workDir: string
  ): Promise<string | null> => {
    const outFile = path.join(workDir, 'smooth-playback.mp4');
    if (fs.existsSync(outFile)) {
      const st = fs.statSync(outFile);
      if (st.size > 0) return outFile;
    }

    // Probe video/audio codecs to decide fast passthrough vs H.264/AAC transcode
    const probe = await runProcessCapture(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type,codec_name,pix_fmt,width,height,channels',
        '-of',
        'json',
        sourceFile,
      ],
      15000
    );
    let canCopyVideo = false;
    let hasAudio = false;
    let srcWidth = 0;
    try {
      const parsed = JSON.parse(probe.stdout || '{}') as {
        streams?: Array<{
          codec_type?: string;
          codec_name?: string;
          pix_fmt?: string;
          width?: number;
          height?: number;
        }>;
      };
      const vStream = parsed.streams?.find((s) => s.codec_type === 'video');
      const aStream = parsed.streams?.find((s) => s.codec_type === 'audio');
      hasAudio = Boolean(aStream);
      const vc = (vStream?.codec_name || '').toLowerCase();
      const pf = (vStream?.pix_fmt || '').toLowerCase();
      srcWidth = Number(vStream?.width) || 0;
      if (vc === 'h264' && (!pf || BROWSER_SMOOTH_PIX_FMTS.has(pf)) && srcWidth <= 1920) {
        canCopyVideo = true;
      }
    } catch {
      canCopyVideo = false;
    }

    const args: string[] = [
      '-v',
      'error',
      '-y',
      '-fflags',
      '+genpts+discardcorrupt',
      '-i',
      sourceFile,
      '-map',
      '0:v:0',
    ];
    if (hasAudio) {
      args.push('-map', '0:a:0?');
    }
    args.push('-sn', '-dn');

    if (canCopyVideo) {
      args.push('-c:v', 'copy');
    } else {
      args.push(
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-tune',
        'fastdecode',
        '-crf',
        '21',
        '-profile:v',
        'high',
        '-level',
        '4.1',
        '-pix_fmt',
        'yuv420p',
        '-g',
        '48'
      );
      if (srcWidth > 1920) {
        args.push('-vf', 'scale=1920:-2:flags=fast_bilinear');
      }
    }

    if (hasAudio) {
      args.push(
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ac',
        '2',
        '-ar',
        '48000',
        '-af',
        'aresample=async=1:first_pts=0'
      );
    } else {
      args.push('-an');
    }

    args.push('-movflags', '+faststart', '-f', 'mp4', outFile);

    const res = await runProcessCapture('ffmpeg', args, 240000);
    if (res.code === 0 && fs.existsSync(outFile) && fs.statSync(outFile).size > 0) {
      return outFile;
    }

    // Fallback: re-encode video cleanly even if copy failed on malformed timestamps
    if (canCopyVideo) {
      const retryArgs: string[] = [
        '-v',
        'error',
        '-y',
        '-fflags',
        '+genpts+discardcorrupt',
        '-i',
        sourceFile,
        '-map',
        '0:v:0',
        ...(hasAudio ? ['-map', '0:a:0?'] : []),
        '-sn',
        '-dn',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-tune',
        'fastdecode',
        '-crf',
        '22',
        '-pix_fmt',
        'yuv420p',
        ...(hasAudio ? ['-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-ar', '48000'] : ['-an']),
        '-movflags',
        '+faststart',
        '-f',
        'mp4',
        outFile,
      ];
      const retry = await runProcessCapture('ffmpeg', retryArgs, 240000);
      if (retry.code === 0 && fs.existsSync(outFile) && fs.statSync(outFile).size > 0) {
        return outFile;
      }
    }
    return null;
  };

  app.post('/api/video/session/:sessionId/transcode-smooth', async (req, res) => {
    const sessionId = String(req.params.sessionId || '');
    if (!isValidSessionId(sessionId)) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }
    const sess = videoSessions.get(sessionId);
    if (!sess) {
      res.status(404).json({ error: 'Media session expired.' });
      return;
    }
    sess.lastAccessed = Date.now();
    try {
      if (!sess.smoothPromise) {
        sess.smoothPromise = transcodeSmoothMp4OnDisk(sess.tmpFile, sess.tmpDir);
      }
      const outPath = await sess.smoothPromise;
      if (!outPath) {
        sess.smoothPromise = undefined;
        res.status(422).json({ error: 'Unable to optimize video codecs for playback.' });
        return;
      }
      sess.smoothFile = outPath;
      sess.lastAccessed = Date.now();
      res.json({
        ok: true,
        streamUrl: `/api/video/session/${encodeURIComponent(sessionId)}/stream`,
      });
    } catch {
      sess.smoothPromise = undefined;
      res.status(500).json({ error: 'Video codec optimization failed.' });
    }
  });

  app.get('/api/video/session/:sessionId/stream', (req, res) => {
    const sessionId = String(req.params.sessionId || '');
    if (!isValidSessionId(sessionId)) {
      res.status(400).end();
      return;
    }
    const sess = videoSessions.get(sessionId);
    if (!sess || !sess.smoothFile) {
      res.status(404).end();
      return;
    }
    const resolvedBase = path.resolve(sess.tmpDir);
    const resolvedFile = path.resolve(sess.smoothFile);
    if (!resolvedFile.startsWith(resolvedBase + path.sep) || !fs.existsSync(resolvedFile)) {
      res.status(404).end();
      return;
    }
    sess.lastAccessed = Date.now();
    const stat = fs.statSync(resolvedFile);
    const total = stat.size;
    const range = req.headers.range;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Cache-Control', 'no-store');
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!m || (!m[1] && !m[2])) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      let start: number;
      let end: number;
      if (!m[1] && m[2]) {
        const suffixLen = parseInt(m[2], 10);
        start = Math.max(0, total - suffixLen);
        end = total - 1;
      } else {
        start = parseInt(m[1], 10);
        end = m[2]
          ? Math.min(parseInt(m[2], 10), total - 1)
          : Math.min(start + 4 * 1024 * 1024 - 1, total - 1);
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(resolvedFile, { start, end }).pipe(res);
    } else {
      res.setHeader('Content-Length', String(total));
      fs.createReadStream(resolvedFile).pipe(res);
    }
  });

  app.delete('/api/video/session/:sessionId', (req, res) => {
    const sessionId = String(req.params.sessionId || '');
    if (isValidSessionId(sessionId)) {
      destroyVideoSession(sessionId);
    }
    res.json({ ok: true });
  });

  app.post('/api/video/subtitles', async (req, res) => {
    let tmpDir = '';
    try {
      const uploaded = await streamRequestToTempVideo(req, 'sb-sub-');
      tmpDir = uploaded.tmpDir;

      if (uploaded.tooLarge) {
        res.status(413).json({
          hasSubtitles: false,
          hasEnglishSubtitles: false,
          subtitles: [],
          englishSubtitles: [],
          audioTracks: [],
          error: 'Video exceeds 350MB media probe limit.',
        });
        return;
      }
      if (uploaded.totalBytes === 0) {
        res.json({
          hasSubtitles: false,
          hasEnglishSubtitles: false,
          subtitles: [],
          englishSubtitles: [],
          audioTracks: [],
        });
        return;
      }

      const probe = await runProcessCapture(
        'ffprobe',
        [
          '-v',
          'error',
          '-show_entries',
          'format=duration:stream=index,codec_type,codec_name,channels,closed_captions:stream_tags=language,title:stream_disposition=default',
          '-of',
          'json',
          uploaded.tmpFile,
        ],
        15000
      );

      if (probe.code !== 0 || !probe.stdout.trim()) {
        res.json({
          hasSubtitles: false,
          hasEnglishSubtitles: false,
          subtitles: [],
          englishSubtitles: [],
          audioTracks: [],
        });
        return;
      }

      interface ProbeStream {
        index?: number;
        codec_type?: string;
        codec_name?: string;
        channels?: number;
        closed_captions?: number;
        disposition?: { default?: number };
        tags?: { language?: string; title?: string; LANGUAGE?: string; TITLE?: string };
      }
      const parsed = JSON.parse(probe.stdout) as {
        streams?: ProbeStream[];
        format?: { duration?: string };
      };
      const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
      const rawDuration = Number(parsed.format?.duration);
      const durationSec =
        Number.isFinite(rawDuration) && rawDuration > 0 ? Math.min(rawDuration, 86400) : undefined;

      // 1. Collect ALL embedded audio tracks (every language, codec, and channel layout)
      const audioStreams = streams.filter(
        (st) =>
          st.codec_type === 'audio' &&
          typeof st.index === 'number' &&
          Number.isInteger(st.index) &&
          st.index >= 0
      );

      const audioTracks = audioStreams.slice(0, 32).map((st, trackIndex) => {
        const rawLang = (st.tags?.language || st.tags?.LANGUAGE || '').trim();
        const rawTitle = (st.tags?.title || st.tags?.TITLE || '').trim();
        const langLabel = formatMediaLangLabel(rawLang);
        const chLabel = formatAudioChannelLayout(st.channels);
        const codecName = typeof st.codec_name === 'string' ? st.codec_name.toLowerCase() : '';
        const codecBadge = formatCodecBadge(codecName);
        const browserSupported = codecName ? BROWSER_NATIVE_AUDIO_CODECS.has(codecName) : true;

        const parts: string[] = [`Track ${trackIndex + 1}`];
        if (rawTitle) {
          parts.push(rawTitle.slice(0, 34));
        } else if (langLabel) {
          parts.push(langLabel);
        } else {
          parts.push('Default Audio');
        }
        if (codecBadge && !parts.join(' ').toLowerCase().includes(codecBadge.toLowerCase())) {
          parts.push(codecBadge);
        }
        if (chLabel) parts.push(chLabel);

        return {
          id: `aud-${trackIndex}`,
          trackIndex,
          label: parts.join(' · '),
          language: rawLang || undefined,
          channels: typeof st.channels === 'number' ? st.channels : undefined,
          codec: codecName || undefined,
          isDefault: Boolean(st.disposition?.default === 1 || trackIndex === 0),
          browserSupported,
        };
      });

      // 2. Collect ALL embedded subtitle tracks (every language, text + bitmap + CEA-608 CC)
      const subtitleStreams = streams.filter(
        (st) =>
          st.codec_type === 'subtitle' &&
          typeof st.index === 'number' &&
          Number.isInteger(st.index) &&
          st.index >= 0
      );

      const extractVttForStream = async (streamIndex: number): Promise<string | null> => {
        const extracted = await runProcessCapture(
          'ffmpeg',
          ['-v', 'error', '-i', uploaded.tmpFile, '-map', `0:${streamIndex}`, '-f', 'webvtt', 'pipe:1'],
          15000
        );
        if (extracted.code === 0 && extracted.stdout.includes('-->')) {
          return extracted.stdout;
        }
        return null;
      };

      const subtitles: Array<{
        id: string;
        label: string;
        language?: string;
        streamIndex: number;
        kind: 'text' | 'bitmap' | 'cc';
        codec?: string;
        isDefault?: boolean;
        needsExtract?: boolean;
        vtt?: string;
      }> = [];

      let inlineExtractedCount = 0;
      const MAX_INLINE_VTT = 10;

      for (const st of subtitleStreams.slice(0, 24)) {
        if (typeof st.index !== 'number') continue;
        const codecName = (st.codec_name || '').trim().toLowerCase();
        const isBitmap = BITMAP_SUBTITLE_CODECS.has(codecName);
        const rawLang = (st.tags?.language || st.tags?.LANGUAGE || '').trim();
        const rawTitle = (st.tags?.title || st.tags?.TITLE || '').trim();
        const langLabel = formatMediaLangLabel(rawLang);
        const codecBadge = formatCodecBadge(codecName);

        const baseName =
          rawTitle
            ? rawTitle.slice(0, 36)
            : langLabel
            ? langLabel
            : `Subtitle ${subtitles.length + 1}`;
        const suffix = isBitmap && codecBadge ? ` (${codecBadge})` : '';
        const candidateLabel = `${baseName}${suffix}`;
        const uniqueLabel = subtitles.some((x) => x.label === candidateLabel)
          ? `${candidateLabel} #${subtitles.length + 1}`
          : candidateLabel;

        if (isBitmap) {
          subtitles.push({
            id: `sub-${st.index}`,
            label: uniqueLabel,
            language: rawLang || undefined,
            streamIndex: st.index,
            kind: 'bitmap',
            codec: codecName || undefined,
            isDefault: Boolean(st.disposition?.default === 1),
            needsExtract: true,
          });
          continue;
        }

        if (inlineExtractedCount < MAX_INLINE_VTT) {
          const vtt = await extractVttForStream(st.index);
          if (vtt) {
            inlineExtractedCount++;
            subtitles.push({
              id: `sub-${st.index}`,
              label: uniqueLabel,
              language: rawLang || undefined,
              streamIndex: st.index,
              kind: 'text',
              codec: codecName || undefined,
              isDefault: Boolean(st.disposition?.default === 1),
              vtt,
            });
          } else {
            // Stream might be an uncommon bitmap/non-WebVTT subtitle codec — offer bitmap render fallback
            subtitles.push({
              id: `sub-${st.index}`,
              label: codecBadge ? `${baseName} (${codecBadge})` : uniqueLabel,
              language: rawLang || undefined,
              streamIndex: st.index,
              kind: 'bitmap',
              codec: codecName || undefined,
              isDefault: Boolean(st.disposition?.default === 1),
              needsExtract: true,
            });
          }
        } else {
          subtitles.push({
            id: `sub-${st.index}`,
            label: uniqueLabel,
            language: rawLang || undefined,
            streamIndex: st.index,
            kind: 'text',
            codec: codecName || undefined,
            isDefault: Boolean(st.disposition?.default === 1),
            needsExtract: true,
          });
        }
      }

      // 3. Detect CEA-608 / EIA-608 closed captions embedded inside video bitstream
      const hasEmbeddedCc = streams.some(
        (st) => st.codec_type === 'video' && st.closed_captions === 1
      );
      if (hasEmbeddedCc) {
        const safeFilterPath = uploaded.tmpFile
          .replace(/\\/g, '/')
          .replace(/([:'\\])/g, '\\$1');
        const ccExtract = await runProcessCapture(
          'ffmpeg',
          [
            '-v',
            'error',
            '-f',
            'lavfi',
            '-i',
            `movie=${safeFilterPath}[out0+subcc]`,
            '-map',
            '0:s',
            '-f',
            'webvtt',
            'pipe:1',
          ],
          18000
        );
        if (ccExtract.code === 0 && ccExtract.stdout.includes('-->')) {
          subtitles.push({
            id: 'sub-cc-0',
            label: 'Closed Captions (CC)',
            language: 'und',
            streamIndex: -1,
            kind: 'cc',
            codec: 'eia_608',
            isDefault: subtitles.length === 0,
            vtt: ccExtract.stdout,
          });
        }
      }

      const primarySub = subtitles.find((s) => s.isDefault) || subtitles[0];
      res.json({
        hasSubtitles: subtitles.length > 0,
        hasEnglishSubtitles: subtitles.length > 0,
        trackLabel: primarySub?.label,
        vtt: primarySub?.vtt,
        subtitles,
        englishSubtitles: subtitles,
        audioTracks,
        durationSec,
      });
    } catch {
      res.json({
        hasSubtitles: false,
        hasEnglishSubtitles: false,
        subtitles: [],
        englishSubtitles: [],
        audioTracks: [],
      });
    } finally {
      if (tmpDir) {
        try {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {
          // ignore cleanup failure
        }
      }
    }
  });

  app.post('/api/video/subtitle-track', async (req, res) => {
    const rawStreamIdx = Number(req.query.streamIndex);
    if (!Number.isInteger(rawStreamIdx) || rawStreamIdx < 0 || rawStreamIdx > 63) {
      res.status(400).json({ error: 'Invalid subtitle stream index.' });
      return;
    }

    let tmpDir = '';
    try {
      const uploaded = await streamRequestToTempVideo(req, 'sb-sub1-');
      tmpDir = uploaded.tmpDir;

      if (uploaded.tooLarge) {
        res.status(413).json({ error: 'Video exceeds 350MB subtitle extraction limit.' });
        return;
      }
      if (uploaded.totalBytes === 0) {
        res.status(400).json({ error: 'Empty video payload.' });
        return;
      }

      const extracted = await runProcessCapture(
        'ffmpeg',
        ['-v', 'error', '-i', uploaded.tmpFile, '-map', `0:${rawStreamIdx}`, '-f', 'webvtt', 'pipe:1'],
        20000
      );

      if (extracted.code !== 0 || !extracted.stdout.includes('-->')) {
        res.status(422).json({ error: 'Unable to extract selected text subtitle track.' });
        return;
      }

      res.json({ vtt: extracted.stdout });
    } catch {
      res.status(500).json({ error: 'Subtitle track extraction failed.' });
    } finally {
      if (tmpDir) {
        try {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {
          // ignore cleanup failure
        }
      }
    }
  });

  app.post('/api/video/subtitle-overlay', async (req, res) => {
    const rawStreamIdx = Number(req.query.streamIndex);
    if (!Number.isInteger(rawStreamIdx) || rawStreamIdx < 0 || rawStreamIdx > 63) {
      res.status(400).json({ error: 'Invalid bitmap subtitle stream index.' });
      return;
    }

    let tmpDir = '';
    try {
      const uploaded = await streamRequestToTempVideo(req, 'sb-subovl-');
      tmpDir = uploaded.tmpDir;

      if (uploaded.tooLarge) {
        res.status(413).json({ error: 'Video exceeds 350MB subtitle render limit.' });
        return;
      }
      if (uploaded.totalBytes === 0) {
        res.status(400).json({ error: 'Empty video payload.' });
        return;
      }

      // Probe video duration & aspect so transparent bitmap subtitle overlay matches timing and frame ratio
      const probe = await runProcessCapture(
        'ffprobe',
        [
          '-v',
          'error',
          '-show_entries',
          'format=duration:stream=codec_type,width,height',
          '-of',
          'json',
          uploaded.tmpFile,
        ],
        10000
      );

      let durSec = 600;
      let outW = 1280;
      let outH = 720;
      if (probe.code === 0 && probe.stdout.trim()) {
        try {
          const parsed = JSON.parse(probe.stdout) as {
            format?: { duration?: string };
            streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
          };
          const d = Number(parsed.format?.duration);
          if (Number.isFinite(d) && d > 0) {
            durSec = Math.max(1, Math.min(14400, Math.ceil(d)));
          }
          const vStream = parsed.streams?.find(
            (s) => s.codec_type === 'video' && typeof s.width === 'number' && typeof s.height === 'number'
          );
          if (vStream?.width && vStream?.height && vStream.width > 0 && vStream.height > 0) {
            const scale = Math.min(1, 1280 / vStream.width, 720 / vStream.height);
            outW = Math.max(320, Math.round((vStream.width * scale) / 2) * 2);
            outH = Math.max(180, Math.round((vStream.height * scale) / 2) * 2);
          }
        } catch {
          // use defaults
        }
      }

      const outOverlayFile = path.join(tmpDir, 'sub_overlay.webm');
      const filterGraph = `color=c=black@0.0:s=${outW}x${outH}:r=4:d=${durSec},format=rgba[bg];[0:${rawStreamIdx}]scale=${outW}:${outH}:force_original_aspect_ratio=decrease[sub];[bg][sub]overlay=(W-w)/2:(H-h)/2:eof_action=pass:shortest=1,format=yuva420p[v]`;

      const rendered = await runProcessCapture(
        'ffmpeg',
        [
          '-v',
          'error',
          '-y',
          '-i',
          uploaded.tmpFile,
          '-filter_complex',
          filterGraph,
          '-map',
          '[v]',
          '-an',
          '-c:v',
          'libvpx',
          '-auto-alt-ref',
          '0',
          '-pix_fmt',
          'yuva420p',
          '-b:v',
          '350k',
          '-deadline',
          'realtime',
          '-cpu-used',
          '8',
          outOverlayFile,
        ],
        75000
      );

      if (rendered.code !== 0 || !fs.existsSync(outOverlayFile)) {
        res.status(422).json({ error: 'Unable to render bitmap subtitle overlay.' });
        return;
      }

      const overlayBuf = await fs.promises.readFile(outOverlayFile);
      res.setHeader('Content-Type', 'video/webm');
      res.setHeader('Cache-Control', 'no-store');
      res.send(overlayBuf);
    } catch {
      res.status(500).json({ error: 'Bitmap subtitle overlay rendering failed.' });
    } finally {
      if (tmpDir) {
        try {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {
          // ignore cleanup failure
        }
      }
    }
  });

  app.post('/api/video/audio-track', async (req, res) => {
    const rawIdx = Number(req.query.trackIndex);
    if (!Number.isInteger(rawIdx) || rawIdx < 0 || rawIdx > 31) {
      res.status(400).json({ error: 'Invalid audio track index.' });
      return;
    }

    let tmpDir = '';
    try {
      const uploaded = await streamRequestToTempVideo(req, 'sb-aud-');
      tmpDir = uploaded.tmpDir;

      if (uploaded.tooLarge) {
        res.status(413).json({ error: 'Video exceeds 350MB audio extraction limit.' });
        return;
      }
      if (uploaded.totalBytes === 0) {
        res.status(400).json({ error: 'Empty video payload.' });
        return;
      }

      const outAudioFile = path.join(tmpDir, 'track.m4a');
      const extracted = await runProcessCapture(
        'ffmpeg',
        [
          '-v',
          'error',
          '-y',
          '-i',
          uploaded.tmpFile,
          '-map',
          `0:a:${rawIdx}`,
          '-vn',
          '-sn',
          '-dn',
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-ac',
          '2',
          '-ar',
          '48000',
          '-movflags',
          '+faststart',
          outAudioFile,
        ],
        55000
      );

      if (extracted.code === 0 && fs.existsSync(outAudioFile)) {
        const audioBuf = await fs.promises.readFile(outAudioFile);
        res.setHeader('Content-Type', 'audio/mp4');
        res.setHeader('Cache-Control', 'no-store');
        res.send(audioBuf);
        return;
      }

      // Fallback transcode to stereo MP3 for unusual channel layouts / codecs
      const outMp3File = path.join(tmpDir, 'track.mp3');
      const fallback = await runProcessCapture(
        'ffmpeg',
        [
          '-v',
          'error',
          '-y',
          '-i',
          uploaded.tmpFile,
          '-map',
          `0:a:${rawIdx}`,
          '-vn',
          '-sn',
          '-dn',
          '-af',
          'aformat=channel_layouts=stereo',
          '-c:a',
          'libmp3lame',
          '-b:a',
          '192k',
          '-ar',
          '48000',
          outMp3File,
        ],
        55000
      );

      if (fallback.code !== 0 || !fs.existsSync(outMp3File)) {
        res.status(422).json({ error: 'Unable to render selected audio track.' });
        return;
      }

      const mp3Buf = await fs.promises.readFile(outMp3File);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'no-store');
      res.send(mp3Buf);
    } catch {
      res.status(500).json({ error: 'Audio track rendering failed.' });
    } finally {
      if (tmpDir) {
        try {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {
          // ignore cleanup failure
        }
      }
    }
  });

  // ---- NDI & SRT Server Hub + Capabilities (/api/outputs/status, /ws/ndi, /ws/srt) ----
  const getLanAddresses = (): string[] => {
    const addrs: string[] = [];
    const nets = os.networkInterfaces();
    for (const ifaces of Object.values(nets)) {
      if (!ifaces) continue;
      for (const info of ifaces) {
        if (info.family === 'IPv4' && !info.internal && info.address) {
          addrs.push(info.address);
        }
      }
    }
    return addrs;
  };

  let srtProtocolSupported = true;
  void runProcessCapture('ffmpeg', ['-protocols'], 4000).then((res) => {
    srtProtocolSupported = res.code === 0 && /\bsrt\b/i.test(res.stdout);
  });

  interface NdiChannelMeta {
    id: 'output1' | 'output2';
    name: string;
    source: string;
    width: number;
    height: number;
    fps: number;
  }

  const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });
  const remoteWss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const ndiWss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });
  const srtWss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });
  const telestratorWss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });
  const prompterWss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 });
  const callWss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });

  const ndiPublishers = new Set<WebSocket>();
  const ndiReceivers = new Map<WebSocket, 'output1' | 'output2'>();
  let activeNdiChannels: NdiChannelMeta[] = [];
  let activeSrtRelays = 0;

  const buildNdiChannelsPayload = () =>
    activeNdiChannels.map((c) => ({
      ...c,
      channelId: c.id,
    }));

  const broadcastNdiSourcesToReceivers = () => {
    const chList = buildNdiChannelsPayload();
    const sourcesPayload = JSON.stringify({ type: 'sources', channels: chList });
    const channelsPayload = JSON.stringify({ type: 'channels', channels: chList });
    for (const rws of ndiReceivers.keys()) {
      if (rws.readyState === WebSocket.OPEN) {
        rws.send(sourcesPayload);
        rws.send(channelsPayload);
      }
    }
  };

  interface DiscoveredNdiSource {
    name: string;
    host: string;
    port: number;
    url: string;
    sourceType: 'mdns' | 'hub';
  }

  function decodeDnsName(buf: Buffer, offset: number): { name: string; nextOffset: number } {
    const labels: string[] = [];
    let cur = offset;
    let jumped = false;
    let endOffset = offset;
    let guard = 0;

    while (cur < buf.length && guard < 64) {
      guard += 1;
      const len = buf[cur];
      if (len === 0) {
        if (!jumped) endOffset = cur + 1;
        break;
      }
      if ((len & 0xc0) === 0xc0) {
        if (cur + 1 >= buf.length) break;
        const ptr = ((len & 0x3f) << 8) | buf[cur + 1];
        if (!jumped) endOffset = cur + 2;
        if (ptr >= buf.length || ptr === cur) break;
        cur = ptr;
        jumped = true;
        continue;
      }
      if (cur + 1 + len > buf.length) break;
      labels.push(buf.subarray(cur + 1, cur + 1 + len).toString('utf8'));
      cur += 1 + len;
      if (!jumped) endOffset = cur;
    }
    return { name: labels.join('.'), nextOffset: endOffset };
  }

  function buildMdnsPtrQuery(serviceName: string): Buffer {
    const header = Buffer.alloc(12);
    header.writeUInt16BE(0, 0); // ID
    header.writeUInt16BE(0, 2); // Standard query
    header.writeUInt16BE(1, 4); // QDCOUNT = 1
    const qParts = serviceName.split('.').filter(Boolean).map((lbl) => {
      const b = Buffer.from(lbl, 'utf8');
      return Buffer.concat([Buffer.from([b.length]), b]);
    });
    const qEnd = Buffer.from([0]);
    const qTail = Buffer.alloc(4);
    qTail.writeUInt16BE(12, 0); // PTR
    qTail.writeUInt16BE(1, 2); // IN
    return Buffer.concat([header, ...qParts, qEnd, qTail]);
  }

  function discoverMdnsNdiSources(timeoutMs = 1100): Promise<{
    sources: DiscoveredNdiSource[];
    mode: 'mdns' | 'fallback';
    message?: string;
  }> {
    return new Promise((resolve) => {
      const foundPtr = new Set<string>();
      const srvMap = new Map<string, { target: string; port: number }>();
      const aMap = new Map<string, string>();
      const txtNameMap = new Map<string, string>();
      let settled = false;
      let socket: dgram.Socket | null = null;

      const finish = (mode: 'mdns' | 'fallback', message?: string) => {
        if (settled) return;
        settled = true;
        if (socket) {
          try {
            socket.close();
          } catch {
            // ignore
          }
          socket = null;
        }
        const results: DiscoveredNdiSource[] = [];
        const seenNames = new Set<string>();
        for (const ptr of foundPtr) {
          const cleanInstance = ptr.replace(/\._ndi\._tcp\.local\.?$/i, '');
          const srv = srvMap.get(ptr);
          const host = srv ? aMap.get(srv.target) || srv.target.replace(/\.$/, '') : '';
          const port = srv?.port || 5960;
          const friendly = txtNameMap.get(ptr) || cleanInstance;
          if (!friendly || seenNames.has(friendly.toLowerCase())) continue;
          seenNames.add(friendly.toLowerCase());
          results.push({
            name: friendly.slice(0, 80),
            host: host || 'lan',
            port,
            url: host ? `ndi://${host}:${port}/${encodeURIComponent(friendly)}` : `ndi://${encodeURIComponent(friendly)}`,
            sourceType: 'mdns',
          });
        }
        resolve({ sources: results, mode, message });
      };

      const timer = setTimeout(() => finish('mdns'), timeoutMs);

      try {
        socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
        socket.on('error', () => {
          clearTimeout(timer);
          finish('fallback', 'Local multicast mDNS is unavailable in this environment.');
        });
        socket.on('message', (msg) => {
          try {
            if (msg.length < 12) return;
            const qdCount = msg.readUInt16BE(4);
            const anCount = msg.readUInt16BE(6);
            const nsCount = msg.readUInt16BE(8);
            const arCount = msg.readUInt16BE(10);
            let off = 12;
            for (let i = 0; i < qdCount && off < msg.length; i++) {
              const q = decodeDnsName(msg, off);
              off = q.nextOffset + 4;
            }
            const totalRR = Math.min(80, anCount + nsCount + arCount);
            for (let i = 0; i < totalRR && off + 10 <= msg.length; i++) {
              const recName = decodeDnsName(msg, off).name;
              const recOff = decodeDnsName(msg, off).nextOffset;
              if (recOff + 10 > msg.length) break;
              const rtype = msg.readUInt16BE(recOff);
              const rdLen = msg.readUInt16BE(recOff + 8);
              const rdataOff = recOff + 10;
              if (rdataOff + rdLen > msg.length) break;

              if (rtype === 12 && recName.toLowerCase().includes('_ndi._tcp')) {
                const ptrName = decodeDnsName(msg, rdataOff).name;
                if (ptrName) foundPtr.add(ptrName);
              } else if (rtype === 33 && rdLen >= 6) {
                const port = msg.readUInt16BE(rdataOff + 4);
                const target = decodeDnsName(msg, rdataOff + 6).name;
                if (target) srvMap.set(recName, { target, port });
              } else if (rtype === 1 && rdLen === 4) {
                const ip = `${msg[rdataOff]}.${msg[rdataOff + 1]}.${msg[rdataOff + 2]}.${msg[rdataOff + 3]}`;
                aMap.set(recName, ip);
              } else if (rtype === 16) {
                let tOff = rdataOff;
                const end = rdataOff + rdLen;
                while (tOff < end) {
                  const sLen = msg[tOff];
                  tOff += 1;
                  if (tOff + sLen > end) break;
                  const kv = msg.subarray(tOff, tOff + sLen).toString('utf8');
                  tOff += sLen;
                  if (kv.toLowerCase().startsWith('name=')) {
                    txtNameMap.set(recName, kv.slice(5).trim());
                  }
                }
              }
              off = rdataOff + rdLen;
            }
          } catch {
            // ignore malformed DNS-SD packet
          }
        });

        socket.bind(0, () => {
          if (!socket) return;
          try {
            socket.setMulticastTTL(2);
          } catch {
            // ignore
          }
          const query = buildMdnsPtrQuery('_ndi._tcp.local');
          socket.send(query, 0, query.length, 5353, '224.0.0.251', (err) => {
            if (err) {
              clearTimeout(timer);
              finish('fallback', 'Could not broadcast mDNS query on this network interface.');
            }
          });
        });
      } catch {
        clearTimeout(timer);
        finish('fallback', 'UDP mDNS discovery is not supported in this runtime.');
      }
    });
  }

  const notifyNdiPublisherStats = () => {
    const payload = JSON.stringify({ type: 'stats', receiverCount: ndiReceivers.size });
    for (const pws of ndiPublishers) {
      if (pws.readyState === WebSocket.OPEN) {
        pws.send(payload);
      }
    }
  };

  const omtHub = registerOmtHub(app);

  app.get('/api/ndi/sources', async (_req, res) => {
    const mdns = await discoverMdnsNdiSources(1100);
    const hubSources: DiscoveredNdiSource[] = activeNdiChannels.map((ch) => ({
      name: ch.name,
      host: getLanAddresses()[0] || '127.0.0.1',
      port: 3000,
      url: `ndi://hub/${encodeURIComponent(ch.name)}`,
      sourceType: 'hub',
    }));
    const merged: DiscoveredNdiSource[] = [...hubSources];
    const seen = new Set(hubSources.map((s) => s.name.toLowerCase()));
    for (const src of mdns.sources) {
      if (!seen.has(src.name.toLowerCase())) {
        merged.push(src);
        seen.add(src.name.toLowerCase());
      }
    }
    res.json({
      ok: true,
      mode: merged.length > 0 && mdns.sources.length === 0 ? 'hub' : mdns.mode,
      sources: merged,
      message:
        merged.length === 0
          ? mdns.message || 'No active NDI senders responded on the local network.'
          : undefined,
    });
  });

  // SSRF-protected proxy endpoint for Web Browser input fallback in web mode
  const isBlockedProxyIp = (ip: string): boolean => {
    const clean = ip.replace(/^\[|\]$/g, '').toLowerCase();
    if (clean === '::1' || clean === '::' || clean === '0.0.0.0') return true;
    if (clean.startsWith('::ffff:')) {
      return isBlockedProxyIp(clean.slice(7));
    }
    if (net.isIPv4(clean)) {
      const parts = clean.split('.').map((p) => Number.parseInt(p, 10));
      if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
      const [a, b] = parts;
      if (a === 0 || a === 10 || a === 127) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
      if (a >= 224) return true;
      return false;
    }
    if (net.isIPv6(clean)) {
      if (
        clean.startsWith('fc') ||
        clean.startsWith('fd') ||
        clean.startsWith('fe8') ||
        clean.startsWith('fe9') ||
        clean.startsWith('fea') ||
        clean.startsWith('feb') ||
        clean.startsWith('ff')
      ) {
        return true;
      }
      return false;
    }
    return true;
  };

  const validateExternalProxyUrl = async (raw: string): Promise<URL> => {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Only http and https URLs are allowed.');
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host === 'metadata.google.internal'
    ) {
      throw new Error('Private or local addresses are blocked.');
    }
    if (net.isIP(host)) {
      if (isBlockedProxyIp(host)) throw new Error('Private or local IP addresses are blocked.');
      return parsed;
    }
    const resolved = await dns.lookup(host, { all: true });
    if (!resolved.length) throw new Error('Host could not be resolved.');
    for (const entry of resolved) {
      if (isBlockedProxyIp(entry.address)) {
        throw new Error('Resolved address is private or local and is blocked.');
      }
    }
    return parsed;
  };

  const escapeHtmlAttr = (val: string): string =>
    val.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  app.get('/api/browser/proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).json({ ok: false, error: 'Missing or invalid url parameter.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const MAX_BYTES = 5 * 1024 * 1024;
    const MAX_REDIRECTS = 4;

    try {
      let currentUrl = await validateExternalProxyUrl(rawUrl);
      let upstream: Response | null = null;

      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        upstream = await fetch(currentUrl.href, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        });
        if (upstream.status >= 300 && upstream.status < 400) {
          const location = upstream.headers.get('location');
          if (!location || hop === MAX_REDIRECTS) {
            throw new Error('Too many redirects.');
          }
          const next = new URL(location, currentUrl.href);
          currentUrl = await validateExternalProxyUrl(next.href);
          continue;
        }
        break;
      }

      if (!upstream) {
        res.status(502).send('Unable to reach target URL.');
        return;
      }

      const contentLength = Number(upstream.headers.get('content-length') || '0');
      if (contentLength > MAX_BYTES) {
        res.status(413).send('Target page exceeds the 5 MB preview limit.');
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'text/html; charset=utf-8';
      const reader = upstream.body?.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            total += value.byteLength;
            if (total > MAX_BYTES) {
              void reader.cancel();
              res.status(413).send('Target page exceeds the 5 MB preview limit.');
              return;
            }
            chunks.push(value);
          }
        }
      }
      const rawBuf = Buffer.concat(chunks.map((c) => Buffer.from(c)));

      // Strip headers that prevent iframe embedding; do not forward Set-Cookie
      res.removeHeader('X-Frame-Options');
      res.removeHeader('Content-Security-Policy');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-store');

      if (/text\/html/i.test(contentType)) {
        let html = rawBuf.toString('utf8');
        const safeBase = escapeHtmlAttr(currentUrl.href);
        const baseTag = `<base href="${safeBase}" target="_self">`;
        if (/<head[^>]*>/i.test(html)) {
          html = html.replace(/<head[^>]*>/i, (m) => `${m}${baseTag}`);
        } else {
          html = `${baseTag}${html}`;
        }
        res.status(upstream.status).send(html);
        return;
      }

      res.status(upstream.status).send(rawBuf);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch target URL.';
      const isBlocked = /blocked|only http|invalid/i.test(msg);
      res
        .status(isBlocked ? 403 : 502)
        .setHeader('Content-Type', 'text/html; charset=utf-8')
        .send(
          `<!doctype html><html><body style="margin:0;padding:24px;background:#0f172a;color:#e2e8f0;font-family:system-ui,sans-serif;">` +
            `<h3 style="margin:0 0 8px;color:#f87171;">Browser Proxy Could Not Load Page</h3>` +
            `<p style="margin:0;font-size:13px;color:#cbd5e1;">${escapeHtmlAttr(msg)}</p>` +
            `</body></html>`
        );
    } finally {
      clearTimeout(timer);
    }
  });

  app.get('/api/outputs/status', (_req, res) => {
    res.json({
      ok: true,
      ndiHubReady: true,
      omtHubReady: true,
      omt: omtHub.getStatus(),
      srtSupported: srtProtocolSupported,
      activeSrtRelays,
      receiverCount: ndiReceivers.size,
      channels: activeNdiChannels,
      lanAddresses: getLanAddresses(),
    });
  });

  ndiWss.on('connection', (ws: WebSocket, request: http.IncomingMessage) => {
    let role = 'receiver';
    try {
      const parsed = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      role = parsed.searchParams.get('role') === 'publisher' ? 'publisher' : 'receiver';
    } catch {
      role = 'receiver';
    }

    if (role === 'publisher') {
      ndiPublishers.add(ws);
      notifyNdiPublisherStats();

      ws.on('message', (data, isBinary) => {
        if (!isBinary) {
          try {
            const msg = JSON.parse(data.toString()) as {
              type?: string;
              channels?: unknown;
            };
            if (msg.type === 'manifest' && Array.isArray(msg.channels)) {
              activeNdiChannels = msg.channels
                .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
                .slice(0, 2)
                .map((c) => ({
                  id: c.id === 'output2' ? 'output2' : 'output1',
                  name: typeof c.name === 'string' ? c.name.slice(0, 64) : 'Switchboard NDI',
                  source: typeof c.source === 'string' ? c.source.slice(0, 32) : 'Output',
                  width: Number.isFinite(Number(c.width)) ? Math.max(320, Math.min(3840, Number(c.width))) : 1920,
                  height: Number.isFinite(Number(c.height)) ? Math.max(180, Math.min(2160, Number(c.height))) : 1080,
                  fps: Number.isFinite(Number(c.fps)) ? Math.max(15, Math.min(60, Number(c.fps))) : 30,
                }));
              broadcastNdiSourcesToReceivers();
            } else if (msg.type === 'stop') {
              activeNdiChannels = [];
              broadcastNdiSourcesToReceivers();
            }
          } catch {
            // ignore malformed JSON
          }
          return;
        }

        const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
        if (buf.length <= 1) return;
        const chId: 'output1' | 'output2' = buf[0] === 2 ? 'output2' : 'output1';

        for (const [rws, subscribed] of ndiReceivers.entries()) {
          if (
            subscribed === chId &&
            rws.readyState === WebSocket.OPEN &&
            rws.bufferedAmount < 2 * 1024 * 1024
          ) {
            rws.send(buf);
          }
        }
      });

      const onPubClose = () => {
        ndiPublishers.delete(ws);
        if (ndiPublishers.size === 0) {
          activeNdiChannels = [];
          broadcastNdiSourcesToReceivers();
        }
      };
      ws.on('close', onPubClose);
      ws.on('error', onPubClose);
      return;
    }

    // NDI Receiver subscriber
    ndiReceivers.set(ws, 'output1');
    notifyNdiPublisherStats();
    const initialList = buildNdiChannelsPayload();
    ws.send(JSON.stringify({ type: 'sources', channels: initialList }));
    ws.send(JSON.stringify({ type: 'channels', channels: initialList }));

    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      try {
        const msg = JSON.parse(data.toString()) as { type?: string; channelId?: string };
        if (msg.type === 'list') {
          const list = buildNdiChannelsPayload();
          ws.send(JSON.stringify({ type: 'sources', channels: list }));
          ws.send(JSON.stringify({ type: 'channels', channels: list }));
        } else if (msg.type === 'subscribe') {
          ndiReceivers.set(ws, msg.channelId === 'output2' ? 'output2' : 'output1');
        }
      } catch {
        // ignore
      }
    });

    const onRecvClose = () => {
      ndiReceivers.delete(ws);
      notifyNdiPublisherStats();
    };
    ws.on('close', onRecvClose);
    ws.on('error', onRecvClose);
  });

  function isValidSrtCallerHost(host: string): boolean {
    const clean = host.trim().toLowerCase();
    if (!clean || clean.length > 253 || /[\s/?#@:\\\r\n\0]/.test(clean)) return false;
    if (clean === '169.254.169.254' || clean.startsWith('169.254.')) return false;
    if (clean === 'localhost' || clean === '127.0.0.1' || clean === '0.0.0.0') return false;
    if (net.isIP(clean) === 4) return true;
    return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/.test(clean);
  }

  srtWss.on('connection', (ws: WebSocket) => {
    let srtProc: ChildProcess | null = null;
    let counted = false;

    const cleanupSrt = () => {
      if (srtProc) {
        try {
          srtProc.stdin?.end();
          srtProc.kill('SIGTERM');
        } catch {
          // ignore
        }
        srtProc = null;
      }
      if (counted) {
        counted = false;
        activeSrtRelays = Math.max(0, activeSrtRelays - 1);
      }
    };

    const sendSrtStatus = (
      state: 'connecting' | 'live' | 'error' | 'stopped',
      message: string,
      srtUrl?: string
    ) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'status', state, message, ...(srtUrl ? { srtUrl } : {}) }));
      }
    };

    ws.on('message', (data, isBinary) => {
      if (!isBinary) {
        try {
          const msg = JSON.parse(data.toString()) as {
            type?: string;
            mode?: unknown;
            host?: unknown;
            port?: unknown;
            latencyMs?: unknown;
            bitrateKbps?: unknown;
            fps?: unknown;
          };

          if (msg.type === 'stop') {
            cleanupSrt();
            sendSrtStatus('stopped', 'SRT output stopped');
            return;
          }

          if (msg.type === 'start') {
            if (srtProc) cleanupSrt();
            if (!srtProtocolSupported) {
              sendSrtStatus('error', 'Server FFmpeg build does not have SRT protocol enabled.');
              return;
            }
            if (activeSrtRelays >= 2) {
              sendSrtStatus('error', 'Maximum concurrent SRT outputs reached.');
              return;
            }

            const mode = msg.mode === 'caller' ? 'caller' : 'listener';
            const rawPort = parseInt(String(msg.port ?? 9000), 10);
            const port = Number.isInteger(rawPort) && rawPort >= 1024 && rawPort <= 65535 ? rawPort : 9000;
            const rawLatency = parseInt(String(msg.latencyMs ?? 120), 10);
            const latencyMs = Number.isInteger(rawLatency) ? Math.max(20, Math.min(2000, rawLatency)) : 120;
            const latencyUs = latencyMs * 1000;
            const rawBitrate = parseInt(String(msg.bitrateKbps ?? 6000), 10);
            const bitrateKbps = Number.isInteger(rawBitrate) ? Math.max(500, Math.min(20000, rawBitrate)) : 6000;
            const rawFps = parseInt(String(msg.fps ?? 30), 10);
            const fps = Number.isInteger(rawFps) ? Math.max(24, Math.min(60, rawFps)) : 30;
            const gop = fps * 2;

            let targetUrl = '';
            let displayUrl = '';
            if (mode === 'caller') {
              const host = typeof msg.host === 'string' ? msg.host.trim() : '';
              if (!isValidSrtCallerHost(host)) {
                sendSrtStatus('error', 'Enter a valid SRT destination host/IP in Outputs / NDI / SRT settings.');
                return;
              }
              targetUrl = `srt://${host}:${port}?mode=caller&latency=${latencyUs}&transtype=live`;
              displayUrl = `srt://${host}:${port}`;
            } else {
              targetUrl = `srt://0.0.0.0:${port}?mode=listener&latency=${latencyUs}&transtype=live`;
              const lanIp = getLanAddresses()[0] || '0.0.0.0';
              displayUrl = `srt://${lanIp}:${port}?mode=caller&latency=${latencyUs}`;
            }

            activeSrtRelays++;
            counted = true;
            sendSrtStatus(
              'connecting',
              mode === 'caller' ? `Connecting SRT to ${displayUrl}...` : `Listening for SRT on port ${port}...`,
              displayUrl
            );

            const args = [
              '-loglevel',
              'error',
              '-fflags',
              '+genpts',
              '-i',
              'pipe:0',
              '-c:v',
              'libx264',
              '-preset',
              'veryfast',
              '-tune',
              'zerolatency',
              '-b:v',
              `${bitrateKbps}k`,
              '-maxrate',
              `${bitrateKbps}k`,
              '-bufsize',
              `${bitrateKbps * 2}k`,
              '-pix_fmt',
              'yuv420p',
              '-g',
              String(gop),
              '-c:a',
              'aac',
              '-b:a',
              '128k',
              '-ar',
              '48000',
              '-f',
              'mpegts',
              targetUrl,
            ];

            srtProc = spawn(FFMPEG_BIN, args, {
              shell: false,
              stdio: ['pipe', 'ignore', 'pipe'],
            });

            srtProc.stdin?.on('error', () => {
              // ignore EPIPE on close
            });

            let stderrTail = '';
            srtProc.stderr?.on('data', (chunk: Buffer) => {
              stderrTail = (stderrTail + chunk.toString()).slice(-400);
            });

            srtProc.on('spawn', () => {
              sendSrtStatus(
                'live',
                mode === 'listener' ? `SRT Listener active (port ${port})` : `SRT Caller live`,
                displayUrl
              );
            });

            srtProc.on('error', () => {
              sendSrtStatus('error', 'Failed to start FFmpeg SRT output.');
              cleanupSrt();
            });

            srtProc.on('close', (code) => {
              if (code && code !== 0) {
                const detail = stderrTail.trim().split('\n').pop() || `SRT exited (${code})`;
                sendSrtStatus('error', detail.slice(0, 120));
              } else {
                sendSrtStatus('stopped', 'SRT output closed');
              }
              cleanupSrt();
            });
          }
        } catch {
          sendSrtStatus('error', 'Malformed SRT control command.');
        }
        return;
      }

      if (srtProc && srtProc.stdin && srtProc.stdin.writable) {
        try {
          const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
          srtProc.stdin.write(buf);
        } catch {
          // ignore write after close
        }
      }
    });

    ws.on('close', cleanupSrt);
    ws.on('error', cleanupSrt);
  });

  // ---- Secure Web Controller WebSocket Hub (/ws/remote) ----
  const studioSockets = new Set<WebSocket>();
  const remoteSessions = new Map<
    WebSocket,
    { authenticated: boolean; failedAttempts: number; lockedUntil: number }
  >();
  let remoteConfig: {
    enabled: boolean;
    readOnly: boolean;
    passcodeSalt: Buffer | null;
    passcodeHash: Buffer | null;
  } = {
    enabled: true,
    readOnly: false,
    passcodeSalt: null,
    passcodeHash: null,
  };
  let latestRemoteSnapshot: Record<string, unknown> | null = null;

  const setRemotePasscode = (rawPasscode: string) => {
    const trimmed = rawPasscode.trim();
    if (!trimmed) {
      remoteConfig.passcodeSalt = null;
      remoteConfig.passcodeHash = null;
      return;
    }
    const salt = crypto.randomBytes(16);
    const hash = crypto.scryptSync(trimmed, salt, 32);
    remoteConfig.passcodeSalt = salt;
    remoteConfig.passcodeHash = hash;
  };

  const verifyRemotePasscode = (candidate: string): boolean => {
    if (!remoteConfig.passcodeHash || !remoteConfig.passcodeSalt) return true;
    const derived = crypto.scryptSync(candidate.trim(), remoteConfig.passcodeSalt, 32);
    if (derived.length !== remoteConfig.passcodeHash.length) return false;
    return crypto.timingSafeEqual(derived, remoteConfig.passcodeHash);
  };

  const notifyStudioClientCount = () => {
    let authedCount = 0;
    for (const [sock, sess] of remoteSessions.entries()) {
      if (sock.readyState === WebSocket.OPEN && sess.authenticated) authedCount++;
    }
    const payload = JSON.stringify({ type: 'clients', count: authedCount });
    for (const s of studioSockets) {
      if (s.readyState === WebSocket.OPEN) s.send(payload);
    }
  };

  const broadcastSnapshotToRemotes = () => {
    if (!latestRemoteSnapshot) return;
    const snapshotWithRo = { ...latestRemoteSnapshot, readOnly: remoteConfig.readOnly };
    const payload = JSON.stringify({ type: 'snapshot', snapshot: snapshotWithRo });
    for (const [sock, sess] of remoteSessions.entries()) {
      if (sock.readyState !== WebSocket.OPEN) continue;
      if (!remoteConfig.enabled) {
        sock.send(JSON.stringify({ type: 'disabled' }));
      } else if (sess.authenticated) {
        sock.send(payload);
      }
    }
  };

  const validateRemoteCommand = (cmd: unknown): Record<string, unknown> | null => {
    if (!cmd || typeof cmd !== 'object') return null;
    const obj = cmd as Record<string, unknown>;
    const action = obj.action;
    if (typeof action !== 'string') return null;

    switch (action) {
      case 'cut':
      case 'auto':
      case 'ftb':
      case 'mute':
      case 'bible-toggle':
      case 'songs-toggle':
      case 'hide-gfx':
        return { action };
      case 'preview':
      case 'program':
        if (typeof obj.inputId === 'string' && obj.inputId.length > 0 && obj.inputId.length <= 128) {
          return { action, inputId: obj.inputId };
        }
        return null;
      case 'bible-step':
      case 'songs-step':
      case 'cue-step':
        if (obj.delta === -1 || obj.delta === 1) {
          return { action, delta: obj.delta };
        }
        return null;
      default:
        return null;
    }
  };

  remoteWss.on('connection', (ws: WebSocket, request: http.IncomingMessage) => {
    let role = 'remote';
    try {
      const parsed = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      role = parsed.searchParams.get('role') === 'studio' ? 'studio' : 'remote';
    } catch {
      role = 'remote';
    }

    if (role === 'studio') {
      studioSockets.add(ws);
      notifyStudioClientCount();

      ws.on('message', (data, isBinary) => {
        if (isBinary) return;
        try {
          const msg = JSON.parse(data.toString()) as {
            type?: string;
            enabled?: unknown;
            readOnly?: unknown;
            passcode?: unknown;
            snapshot?: unknown;
          };

          if (msg.type === 'config') {
            const prevHadPin = Boolean(remoteConfig.passcodeHash);
            remoteConfig.enabled = Boolean(msg.enabled);
            remoteConfig.readOnly = Boolean(msg.readOnly);
            if (typeof msg.passcode === 'string') {
              setRemotePasscode(msg.passcode);
            }
            const hasPinNow = Boolean(remoteConfig.passcodeHash);

            for (const [sock, sess] of remoteSessions.entries()) {
              if (sock.readyState !== WebSocket.OPEN) continue;
              if (!remoteConfig.enabled) {
                sock.send(JSON.stringify({ type: 'disabled' }));
              } else if (hasPinNow && (!sess.authenticated || !prevHadPin)) {
                sess.authenticated = false;
                sock.send(JSON.stringify({ type: 'auth_required' }));
              } else if (!hasPinNow) {
                sess.authenticated = true;
              }
            }
            notifyStudioClientCount();
            broadcastSnapshotToRemotes();
          } else if (msg.type === 'snapshot' && msg.snapshot && typeof msg.snapshot === 'object') {
            latestRemoteSnapshot = msg.snapshot as Record<string, unknown>;
            broadcastSnapshotToRemotes();
          }
        } catch {
          // ignore malformed studio message
        }
      });

      ws.on('close', () => {
        studioSockets.delete(ws);
        if (studioSockets.size === 0) {
          for (const [sock, sess] of remoteSessions.entries()) {
            if (sock.readyState === WebSocket.OPEN && sess.authenticated) {
              sock.send(JSON.stringify({ type: 'studio_offline' }));
            }
          }
        }
      });
      return;
    }

    // Remote controller client
    const requiresPin = Boolean(remoteConfig.passcodeHash);
    const session = { authenticated: !requiresPin, failedAttempts: 0, lockedUntil: 0 };
    remoteSessions.set(ws, session);

    if (!remoteConfig.enabled) {
      ws.send(JSON.stringify({ type: 'disabled' }));
    } else if (requiresPin) {
      ws.send(JSON.stringify({ type: 'auth_required' }));
    } else if (studioSockets.size === 0 || !latestRemoteSnapshot) {
      ws.send(JSON.stringify({ type: 'studio_offline' }));
    } else {
      ws.send(
        JSON.stringify({
          type: 'snapshot',
          snapshot: { ...latestRemoteSnapshot, readOnly: remoteConfig.readOnly },
        })
      );
    }
    notifyStudioClientCount();

    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      try {
        const msg = JSON.parse(data.toString()) as {
          type?: string;
          passcode?: unknown;
          command?: unknown;
        };

        if (msg.type === 'auth') {
          if (!remoteConfig.enabled) {
            ws.send(JSON.stringify({ type: 'disabled' }));
            return;
          }
          const now = Date.now();
          if (now < session.lockedUntil) {
            ws.send(
              JSON.stringify({
                type: 'auth_required',
                error: 'Too many incorrect attempts. Please wait a few seconds.',
              })
            );
            return;
          }
          const candidate = typeof msg.passcode === 'string' ? msg.passcode : '';
          if (verifyRemotePasscode(candidate)) {
            session.authenticated = true;
            session.failedAttempts = 0;
            notifyStudioClientCount();
            if (studioSockets.size === 0 || !latestRemoteSnapshot) {
              ws.send(JSON.stringify({ type: 'studio_offline' }));
            } else {
              ws.send(
                JSON.stringify({
                  type: 'snapshot',
                  snapshot: { ...latestRemoteSnapshot, readOnly: remoteConfig.readOnly },
                })
              );
            }
          } else {
            session.failedAttempts++;
            if (session.failedAttempts >= 5) {
              session.lockedUntil = now + 15000;
              session.failedAttempts = 0;
            }
            ws.send(
              JSON.stringify({
                type: 'auth_required',
                error: 'Incorrect studio passcode.',
              })
            );
          }
          return;
        }

        if (msg.type === 'command') {
          if (!remoteConfig.enabled) {
            ws.send(JSON.stringify({ type: 'disabled' }));
            return;
          }
          if (!session.authenticated) {
            ws.send(JSON.stringify({ type: 'auth_required', error: 'Authentication required.' }));
            return;
          }
          if (remoteConfig.readOnly) {
            ws.send(JSON.stringify({ type: 'error', message: 'Read-only tally mode is enabled.' }));
            return;
          }
          const validated = validateRemoteCommand(msg.command);
          if (!validated) {
            ws.send(JSON.stringify({ type: 'error', message: 'Unsupported remote command.' }));
            return;
          }
          const forward = JSON.stringify({ type: 'command', command: validated });
          for (const s of studioSockets) {
            if (s.readyState === WebSocket.OPEN) s.send(forward);
          }
        }
      } catch {
        // ignore malformed remote message
      }
    });

    ws.on('close', () => {
      remoteSessions.delete(ws);
      notifyStudioClientCount();
    });
    ws.on('error', () => {
      remoteSessions.delete(ws);
      notifyStudioClientCount();
    });
  });

  const recordWss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 });

  const RECORD_FORMAT_SPECS: Record<
    string,
    { ext: string; vCodec: string; extraArgs: string[]; aCodec: string; formatFlag: string }
  > = {
    'mp4-h264': {
      ext: 'mp4',
      vCodec: 'libx264',
      extraArgs: ['-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'],
      aCodec: 'aac',
      formatFlag: 'mp4',
    },
    mkv: {
      ext: 'mkv',
      vCodec: 'libx264',
      extraArgs: ['-preset', 'veryfast', '-pix_fmt', 'yuv420p'],
      aCodec: 'aac',
      formatFlag: 'matroska',
    },
    mov: {
      ext: 'mov',
      vCodec: 'libx264',
      extraArgs: ['-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'],
      aCodec: 'aac',
      formatFlag: 'mov',
    },
    avi: {
      ext: 'avi',
      vCodec: 'libx264',
      extraArgs: ['-preset', 'veryfast', '-pix_fmt', 'yuv420p'],
      aCodec: 'aac',
      formatFlag: 'avi',
    },
    flv: {
      ext: 'flv',
      vCodec: 'libx264',
      extraArgs: ['-preset', 'veryfast', '-pix_fmt', 'yuv420p'],
      aCodec: 'aac',
      formatFlag: 'flv',
    },
    mpg: {
      ext: 'mpg',
      vCodec: 'mpeg2video',
      extraArgs: ['-qscale:v', '3'],
      aCodec: 'mp2',
      formatFlag: 'mpeg',
    },
    'webm-vp9': {
      ext: 'webm',
      vCodec: 'libvpx-vp9',
      extraArgs: ['-deadline', 'realtime', '-cpu-used', '6'],
      aCodec: 'libopus',
      formatFlag: 'webm',
    },
    'webm-vp8': {
      ext: 'webm',
      vCodec: 'libvpx',
      extraArgs: ['-deadline', 'realtime', '-cpu-used', '6'],
      aCodec: 'libopus',
      formatFlag: 'webm',
    },
    'webm-h264': {
      ext: 'mp4',
      vCodec: 'libx264',
      extraArgs: ['-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'],
      aCodec: 'aac',
      formatFlag: 'mp4',
    },
  };

  recordWss.on('connection', (ws: WebSocket) => {
    let ffmpegProc: ChildProcess | null = null;
    let counted = false;
    let outputFile = '';
    let outputDir = '';
    let bytesWritten = 0;
    let lastProgressSent = 0;
    let finishing = false;

    const releaseCounter = () => {
      if (counted) {
        counted = false;
        activeRecordings = Math.max(0, activeRecordings - 1);
      }
    };

    const killHard = () => {
      if (ffmpegProc) {
        try {
          ffmpegProc.stdin?.end();
          ffmpegProc.kill('SIGTERM');
        } catch {
          // ignore
        }
        ffmpegProc = null;
      }
      releaseCounter();
    };

    const sendMsg = (payload: Record<string, unknown>) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
      }
    };

    ws.on('message', (data, isBinary) => {
      if (!isBinary) {
        try {
          const msg = JSON.parse(data.toString()) as {
            type?: string;
            format?: unknown;
            filenamePrefix?: unknown;
            folderPath?: unknown;
            bitrateKbps?: unknown;
            bitrateMbps?: unknown;
            fps?: unknown;
          };

          if (msg.type === 'stop') {
            finishing = true;
            if (ffmpegProc && ffmpegProc.stdin && !ffmpegProc.stdin.destroyed) {
              try {
                ffmpegProc.stdin.end();
              } catch {
                killHard();
              }
            } else {
              sendMsg({
                type: 'stopped',
                outputPath: outputFile,
                filePath: outputFile,
                fileName: outputFile ? path.basename(outputFile) : '',
                bytesWritten,
                message: 'Recording saved.',
              });
              releaseCounter();
            }
            return;
          }

          if (msg.type === 'start') {
            if (ffmpegProc) {
              killHard();
            }
            if (activeRecordings >= MAX_ACTIVE_RECORDINGS) {
              sendMsg({ type: 'error', message: 'Maximum concurrent disk recordings reached.' });
              ws.close(1008, 'Max recordings');
              return;
            }

            const formatKey = typeof msg.format === 'string' ? msg.format.trim().toLowerCase() : 'mp4-h264';
            const spec = RECORD_FORMAT_SPECS[formatKey];
            if (!spec) {
              sendMsg({ type: 'error', message: 'Unsupported recording format.' });
              ws.close(1008, 'Invalid format');
              return;
            }

            const dirResult = resolveValidatedRecordingDir(msg.folderPath);
            if (!dirResult.dir) {
              sendMsg({ type: 'error', message: dirResult.error || 'Invalid recording folder.' });
              ws.close(1008, 'Invalid folder');
              return;
            }
            outputDir = dirResult.dir;

            const rawPrefix = typeof msg.filenamePrefix === 'string' ? msg.filenamePrefix : 'Switchboard_Live';
            const safePrefix = rawPrefix.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'Switchboard_Live';
            const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            const filename = `${safePrefix}_${stamp}.${spec.ext}`;
            const candidatePath = path.resolve(outputDir, filename);
            if (!candidatePath.startsWith(outputDir + path.sep) && candidatePath !== path.join(outputDir, filename)) {
              sendMsg({ type: 'error', message: 'Recording filename failed path validation.' });
              ws.close(1008, 'Invalid filename');
              return;
            }
            outputFile = candidatePath;

            const rawKbps = Number(msg.bitrateKbps);
            const rawMbps = Number(msg.bitrateMbps);
            const bitrateKbps = Number.isFinite(rawKbps) && rawKbps > 0
              ? Math.max(1000, Math.min(35000, Math.round(rawKbps)))
              : Number.isFinite(rawMbps) && rawMbps > 0
              ? Math.max(1000, Math.min(35000, Math.round(rawMbps * 1000)))
              : 8000;
            const rawFps = Number(msg.fps);
            const fps = Number.isFinite(rawFps) ? Math.max(24, Math.min(60, Math.round(rawFps))) : 30;

            activeRecordings++;
            counted = true;
            finishing = false;
            bytesWritten = 0;

            const args = [
              '-y',
              '-loglevel',
              'error',
              '-fflags',
              '+genpts',
              '-i',
              'pipe:0',
              '-r',
              String(fps),
              '-c:v',
              spec.vCodec,
              ...spec.extraArgs,
              '-b:v',
              `${bitrateKbps}k`,
              '-c:a',
              spec.aCodec,
              '-b:a',
              '160k',
              '-ar',
              '48000',
              '-f',
              spec.formatFlag,
              outputFile,
            ];

            ffmpegProc = spawn(FFMPEG_BIN, args, {
              shell: false,
              stdio: ['pipe', 'ignore', 'pipe'],
            });

            ffmpegProc.stdin?.on('error', () => {
              // ignore EPIPE when FFmpeg exits
            });

            let stderrTail = '';
            ffmpegProc.stderr?.on('data', (chunk: Buffer) => {
              stderrTail = (stderrTail + chunk.toString()).slice(-500);
            });

            ffmpegProc.on('spawn', () => {
              sendMsg({
                type: 'ready',
                outputPath: outputFile,
                filePath: outputFile,
                fileName: path.basename(outputFile),
                freeBytes: getFreeDiskBytes(outputDir),
                message: `Recording to ${path.basename(outputFile)}`,
              });
            });

            ffmpegProc.on('error', () => {
              sendMsg({ type: 'error', message: 'Failed to launch bundled FFmpeg recorder.' });
              killHard();
              if (ws.readyState === WebSocket.OPEN) ws.close();
            });

            ffmpegProc.on('close', (code) => {
              let finalSize = bytesWritten;
              try {
                if (outputFile && fs.existsSync(outputFile)) {
                  finalSize = fs.statSync(outputFile).size;
                }
              } catch {
                // ignore
              }
              ffmpegProc = null;
              releaseCounter();

              if (code === 0 || finishing) {
                sendMsg({
                  type: 'stopped',
                  outputPath: outputFile,
                  filePath: outputFile,
                  fileName: path.basename(outputFile),
                  bytesWritten: finalSize,
                  freeBytes: outputDir ? getFreeDiskBytes(outputDir) : undefined,
                  message: `Saved ${path.basename(outputFile)}`,
                });
              } else {
                const detail = stderrTail.trim().split('\n').pop() || `FFmpeg exited (${code})`;
                sendMsg({ type: 'error', message: `Disk recording error: ${detail.slice(0, 120)}` });
              }
              if (ws.readyState === WebSocket.OPEN) ws.close();
            });
          }
        } catch {
          sendMsg({ type: 'error', message: 'Malformed recording command.' });
        }
        return;
      }

      if (ffmpegProc && ffmpegProc.stdin && ffmpegProc.stdin.writable) {
        try {
          const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
          bytesWritten += buf.length;
          ffmpegProc.stdin.write(buf);
          const now = Date.now();
          if (now - lastProgressSent >= 1000) {
            lastProgressSent = now;
            let diskSize = bytesWritten;
            try {
              if (outputFile && fs.existsSync(outputFile)) {
                diskSize = fs.statSync(outputFile).size;
              }
            } catch {
              // ignore
            }
            sendMsg({
              type: 'progress',
              outputPath: outputFile,
              filePath: outputFile,
              fileName: path.basename(outputFile),
              bytesWritten: diskSize,
              freeBytes: outputDir ? getFreeDiskBytes(outputDir) : undefined,
            });
          }
        } catch {
          // ignore write after close
        }
      }
    });

    ws.on('close', () => {
      if (ffmpegProc && !finishing) {
        finishing = true;
        try {
          ffmpegProc.stdin?.end();
        } catch {
          killHard();
        }
      }
    });
    ws.on('error', killHard);
  });

  // ---- Real-Time Telestrator Collaborative Hub (/ws/telestrator) ----
  interface ServerTelestratorStroke {
    id: string;
    color: string;
    width: number;
    tool:
      | 'pen'
      | 'highlighter'
      | 'line'
      | 'arrow'
      | 'double_arrow'
      | 'rect'
      | 'circle'
      | 'spotlight'
      | 'text'
      | 'laser';
    points: Array<{ x: number; y: number }>;
    text?: string;
    glow?: boolean;
    createdAt?: number;
    fadeAfterMs?: number;
    author?: string;
  }
  const ALLOWED_TELESTRATOR_TOOLS = new Set([
    'pen',
    'highlighter',
    'line',
    'arrow',
    'double_arrow',
    'rect',
    'circle',
    'spotlight',
    'text',
    'laser',
  ]);
  const telestratorStudioSockets = new Set<WebSocket>();
  const telestratorClientSockets = new Map<WebSocket, { name: string }>();
  let telestratorStrokesState: ServerTelestratorStroke[] = [];
  let telestratorRedoStack: ServerTelestratorStroke[] = [];
  let telestratorLatestFrame: string | null = null;
  let telestratorMeta: { inputExists: boolean; overlayActive: boolean; previewName: string } = {
    inputExists: false,
    overlayActive: false,
    previewName: 'Preview',
  };

  const sanitizeTelestratorStroke = (raw: unknown): ServerTelestratorStroke | null => {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 80) : '';
    if (!id) return null;
    const rawTool = typeof obj.tool === 'string' ? obj.tool : 'pen';
    const tool = ALLOWED_TELESTRATOR_TOOLS.has(rawTool)
      ? (rawTool as ServerTelestratorStroke['tool'])
      : 'pen';
    const rawColor = typeof obj.color === 'string' ? obj.color.trim() : '#FACC15';
    const color = /^#[0-9A-Fa-f]{6}$/.test(rawColor) ? rawColor : '#FACC15';
    const rawWidth = Number(obj.width);
    const width = Number.isFinite(rawWidth) ? Math.max(1, Math.min(28, rawWidth)) : 5;
    if (!Array.isArray(obj.points) || obj.points.length === 0) return null;
    const points: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < Math.min(obj.points.length, 2500); i++) {
      const pt = obj.points[i] as { x?: unknown; y?: unknown } | null;
      const x = Number(pt?.x);
      const y = Number(pt?.y);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        points.push({
          x: Math.max(0, Math.min(1, x)),
          y: Math.max(0, Math.min(1, y)),
        });
      }
    }
    if (points.length === 0) return null;
    const text =
      typeof obj.text === 'string' && obj.text.trim()
        ? obj.text.trim().slice(0, 120)
        : undefined;
    const glow = Boolean(obj.glow);
    const createdAt =
      typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
        ? obj.createdAt
        : Date.now();
    const rawFade = Number(obj.fadeAfterMs);
    const fadeAfterMs =
      Number.isFinite(rawFade) && rawFade > 0 ? Math.min(60000, Math.max(1000, rawFade)) : undefined;
    const author =
      typeof obj.author === 'string' && obj.author.trim()
        ? obj.author.trim().slice(0, 32)
        : undefined;
    return { id, color, width, tool, points, text, glow, createdAt, fadeAfterMs, author };
  };

  const broadcastTelestratorState = (exclude?: WebSocket) => {
    const payload = JSON.stringify({
      type: 'state',
      strokes: telestratorStrokesState,
      canRedo: telestratorRedoStack.length > 0,
      clientCount: telestratorClientSockets.size,
      meta: telestratorMeta,
    });
    for (const s of telestratorStudioSockets) {
      if (s !== exclude && s.readyState === WebSocket.OPEN) s.send(payload);
    }
    for (const s of telestratorClientSockets.keys()) {
      if (s !== exclude && s.readyState === WebSocket.OPEN) s.send(payload);
    }
  };

  telestratorWss.on('connection', (ws: WebSocket, request: http.IncomingMessage) => {
    let role = 'client';
    let userName = 'Operator';
    try {
      const parsed = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      role = parsed.searchParams.get('role') === 'studio' ? 'studio' : 'client';
      const rawName = (parsed.searchParams.get('name') || '').trim();
      if (rawName) userName = rawName.slice(0, 28);
    } catch {
      role = 'client';
    }

    if (role === 'studio') {
      telestratorStudioSockets.add(ws);
    } else {
      telestratorClientSockets.set(ws, { name: userName });
    }

    ws.send(
      JSON.stringify({
        type: 'init',
        strokes: telestratorStrokesState,
        canRedo: telestratorRedoStack.length > 0,
        clientCount: telestratorClientSockets.size,
        meta: telestratorMeta,
        frame: telestratorLatestFrame,
      })
    );
    broadcastTelestratorState(ws);

    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      try {
        const msg = JSON.parse(data.toString()) as Record<string, unknown>;
        if (msg.type === 'frame' && role === 'studio') {
          if (msg.meta && typeof msg.meta === 'object') {
            const m = msg.meta as Record<string, unknown>;
            telestratorMeta = {
              inputExists: Boolean(m.inputExists),
              overlayActive: Boolean(m.overlayActive),
              previewName:
                typeof m.previewName === 'string' ? m.previewName.slice(0, 48) : 'Preview',
            };
          }
          if (
            typeof msg.frame === 'string' &&
            msg.frame.startsWith('data:image/jpeg;base64,') &&
            msg.frame.length < 450 * 1024
          ) {
            telestratorLatestFrame = msg.frame;
            const framePayload = JSON.stringify({
              type: 'frame',
              frame: telestratorLatestFrame,
              meta: telestratorMeta,
            });
            for (const c of telestratorClientSockets.keys()) {
              if (c.readyState === WebSocket.OPEN) c.send(framePayload);
            }
          }
          return;
        }

        if (msg.type === 'stroke:upsert') {
          const clean = sanitizeTelestratorStroke(msg.stroke);
          if (!clean) return;
          const idx = telestratorStrokesState.findIndex((s) => s.id === clean.id);
          if (idx >= 0) {
            telestratorStrokesState[idx] = clean;
          } else {
            telestratorStrokesState = [...telestratorStrokesState.slice(-199), clean];
            telestratorRedoStack = [];
          }
          broadcastTelestratorState();
          return;
        }

        if (msg.type === 'stroke:delete') {
          const targetId = typeof msg.id === 'string' ? msg.id : '';
          if (!targetId) return;
          const next = telestratorStrokesState.filter((s) => s.id !== targetId);
          if (next.length !== telestratorStrokesState.length) {
            telestratorStrokesState = next;
            broadcastTelestratorState();
          }
          return;
        }

        if (msg.type === 'replace') {
          const incoming = Array.isArray(msg.strokes)
            ? msg.strokes
                .map(sanitizeTelestratorStroke)
                .filter((s): s is ServerTelestratorStroke => s !== null)
                .slice(-200)
            : [];
          telestratorStrokesState = incoming;
          broadcastTelestratorState();
          return;
        }

        if (msg.type === 'undo') {
          if (telestratorStrokesState.length > 0) {
            const removed = telestratorStrokesState[telestratorStrokesState.length - 1];
            telestratorStrokesState = telestratorStrokesState.slice(0, -1);
            telestratorRedoStack = [...telestratorRedoStack.slice(-49), removed];
            broadcastTelestratorState();
          }
          return;
        }

        if (msg.type === 'redo') {
          if (telestratorRedoStack.length > 0) {
            const restored = telestratorRedoStack[telestratorRedoStack.length - 1];
            telestratorRedoStack = telestratorRedoStack.slice(0, -1);
            if (!telestratorStrokesState.some((s) => s.id === restored.id)) {
              telestratorStrokesState = [...telestratorStrokesState, restored];
            }
            broadcastTelestratorState();
          }
          return;
        }

        if (msg.type === 'clear') {
          telestratorStrokesState = [];
          telestratorRedoStack = [];
          broadcastTelestratorState();
          return;
        }

        if (msg.type === 'studio:action') {
          const action = typeof msg.action === 'string' ? msg.action : '';
          if (action === 'add-as-input' || action === 'toggle-overlay') {
            const cmdPayload = JSON.stringify({ type: 'studio:action', action });
            for (const s of telestratorStudioSockets) {
              if (s.readyState === WebSocket.OPEN) s.send(cmdPayload);
            }
          }
        }
      } catch {
        // ignore malformed message
      }
    });

    ws.on('close', () => {
      telestratorStudioSockets.delete(ws);
      telestratorClientSockets.delete(ws);
      broadcastTelestratorState();
    });
  });

  // ---- Real-Time Teleprompter Sync Hub (/ws/prompter) ----
  const prompterSockets = new Set<WebSocket>();
  let latestPrompterState: Record<string, unknown> | null = null;

  prompterWss.on('connection', (ws: WebSocket) => {
    prompterSockets.add(ws);
    if (latestPrompterState) {
      ws.send(JSON.stringify({ type: 'state', state: latestPrompterState }));
    }
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      try {
        const rawText = data.toString();
        if (rawText.length > 250 * 1024) return;
        const msg = JSON.parse(rawText) as { type?: string; state?: Record<string, unknown> };
        if (msg.type === 'state' && msg.state && typeof msg.state === 'object') {
          latestPrompterState = msg.state;
          const payload = JSON.stringify({ type: 'state', state: latestPrompterState });
          for (const sock of prompterSockets) {
            if (sock !== ws && sock.readyState === WebSocket.OPEN) {
              sock.send(payload);
            }
          }
        }
      } catch {
        // ignore malformed payload
      }
    });
    ws.on('close', () => {
      prompterSockets.delete(ws);
    });
  });

  // ---- Real-Time Video Call Guest Signaling Hub (/ws/call) & ICE Config ----
  app.get('/api/call/ice-servers', (_req, res) => {
    const iceServers: Array<{
      urls: string | string[];
      username?: string;
      credential?: string;
    }> = [
      {
        urls: [
          'stun:stun.l.google.com:19302',
          'stun:stun1.l.google.com:19302',
        ],
      },
    ];
    const turnUrl = (process.env.TURN_URL || '').trim();
    const turnUser = (process.env.TURN_USERNAME || '').trim();
    const turnCred = (process.env.TURN_CREDENTIAL || '').trim();
    if (turnUrl) {
      const turnUrls = turnUrl
        .split(',')
        .map((u) => u.trim())
        .filter((u) => /^(turns?:)/i.test(u));
      if (turnUrls.length > 0) {
        iceServers.push({
          urls: turnUrls,
          ...(turnUser ? { username: turnUser } : {}),
          ...(turnCred ? { credential: turnCred } : {}),
        });
      }
    }
    res.json({ iceServers });
  });

  interface CallGuestState {
    ws: WebSocket;
    id: string;
    clientId: string;
    name: string;
    camOn: boolean;
    micOn: boolean;
    joinedAt: number;
  }

  interface CallRoomState {
    host: WebSocket | null;
    guest: CallGuestState | null;
  }

  const callRooms = new Map<string, CallRoomState>();
  const revokedCallRooms = new Set<string>();
  const callRoomPasswords = new Map<string, { salt: string; hash: string }>();
  let callMasterAllowNewGuests = true;
  const CALL_ROOM_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;
  const CALL_CLIENT_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

  app.get('/api/call/master-policy', (_req, res) => {
    res.json({ ok: true, allowNewGuests: callMasterAllowNewGuests });
  });

  app.post('/api/call/master-policy', (req, res) => {
    const body = (req.body || {}) as { allowNewGuests?: unknown };
    if (typeof body.allowNewGuests === 'boolean') {
      callMasterAllowNewGuests = body.allowNewGuests;
    }
    res.json({ ok: true, allowNewGuests: callMasterAllowNewGuests });
  });

  const setCallRoomPassword = (roomId: string, rawPassword: string | null | undefined): boolean => {
    const cleaned = typeof rawPassword === 'string' ? rawPassword.trim() : '';
    if (!cleaned) {
      callRoomPasswords.delete(roomId);
      return false;
    }
    const capped = cleaned.slice(0, 64);
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(capped, salt, 32).toString('hex');
    callRoomPasswords.set(roomId, { salt, hash });
    if (callRoomPasswords.size > 2000) {
      const oldest = callRoomPasswords.keys().next().value;
      if (oldest) callRoomPasswords.delete(oldest);
    }
    return true;
  };

  const verifyCallRoomPassword = (roomId: string, candidate: unknown): boolean => {
    const entry = callRoomPasswords.get(roomId);
    if (!entry) return true;
    if (typeof candidate !== 'string') return false;
    const cleaned = candidate.trim().slice(0, 64);
    if (!cleaned) return false;
    try {
      const expected = Buffer.from(entry.hash, 'hex');
      const actual = crypto.scryptSync(cleaned, entry.salt, 32);
      return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
    } catch {
      return false;
    }
  };

  const markCallRoomRevoked = (roomId: string) => {
    revokedCallRooms.add(roomId);
    callRoomPasswords.delete(roomId);
    // Bound memory if many links are created and deleted over a long session
    if (revokedCallRooms.size > 2000) {
      const oldest = revokedCallRooms.values().next().value;
      if (oldest) revokedCallRooms.delete(oldest);
    }
    const existing = callRooms.get(roomId);
    if (existing) {
      if (existing.guest) {
        safeSendCall(existing.guest.ws, {
          type: 'link_deleted',
          message: 'This invite link has been deleted and is no longer active.',
        });
        try {
          existing.guest.ws.close(1008, 'Link deleted');
        } catch {
          // ignore
        }
      }
      if (existing.host) {
        safeSendCall(existing.host, {
          type: 'link_deleted',
          message: 'This invite link has been deleted.',
        });
        try {
          existing.host.close(1000, 'Link deleted');
        } catch {
          // ignore
        }
      }
      callRooms.delete(roomId);
    }
  };

  app.get('/api/call/check/:roomId', (req, res) => {
    const roomId = String(req.params.roomId || '').trim();
    if (!CALL_ROOM_ID_RE.test(roomId)) {
      res.json({ valid: false, revoked: false, requiresPassword: false, message: 'Invalid invite link.' });
      return;
    }
    if (revokedCallRooms.has(roomId)) {
      res.json({
        valid: false,
        revoked: true,
        requiresPassword: false,
        message: 'This invite link has been deleted and is no longer active.',
      });
      return;
    }
    res.json({
      valid: true,
      revoked: false,
      requiresPassword: callRoomPasswords.has(roomId),
    });
  });

  app.post('/api/call/password', (req, res) => {
    const body = (req.body || {}) as { roomId?: unknown; password?: unknown };
    const roomId = String(body.roomId || '').trim();
    if (!CALL_ROOM_ID_RE.test(roomId)) {
      res.status(400).json({ ok: false, error: 'Invalid roomId' });
      return;
    }
    if (revokedCallRooms.has(roomId)) {
      res.status(410).json({ ok: false, error: 'Room has been deleted' });
      return;
    }
    if (body.password !== null && body.password !== undefined && typeof body.password !== 'string') {
      res.status(400).json({ ok: false, error: 'Invalid password format' });
      return;
    }
    const requiresPassword = setCallRoomPassword(roomId, body.password as string | null | undefined);
    res.json({ ok: true, requiresPassword });
  });

  app.post('/api/call/revoke', (req, res) => {
    const roomId = String((req.body as { roomId?: unknown } | undefined)?.roomId || '').trim();
    if (!CALL_ROOM_ID_RE.test(roomId)) {
      res.status(400).json({ ok: false, error: 'Invalid roomId' });
      return;
    }
    markCallRoomRevoked(roomId);
    res.json({ ok: true, revoked: true });
  });

  const getOrCreateCallRoom = (roomId: string): CallRoomState => {
    let room = callRooms.get(roomId);
    if (!room) {
      room = { host: null, guest: null };
      callRooms.set(roomId, room);
    }
    return room;
  };

  const cleanupCallRoomIfEmpty = (roomId: string) => {
    const room = callRooms.get(roomId);
    if (room && !room.host && !room.guest) {
      callRooms.delete(roomId);
    }
  };

  const safeSendCall = (ws: WebSocket | null | undefined, payload: Record<string, unknown>) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(payload));
      } catch {
        // ignore transient socket errors
      }
    }
  };

  const sanitizeGuestName = (raw: unknown): string => {
    const cleaned = String(raw || '')
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .trim()
      .slice(0, 48);
    return cleaned || 'Guest';
  };

  // Heartbeat keeps call rooms clean if a guest disconnects or refreshes abruptly
  const callHeartbeatInterval = setInterval(() => {
    for (const sock of callWss.clients) {
      const ext = sock as WebSocket & { isCallAlive?: boolean };
      if (ext.isCallAlive === false) {
        try {
          sock.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      ext.isCallAlive = false;
      try {
        sock.ping();
      } catch {
        // ignore
      }
    }
  }, 15000);
  callWss.on('close', () => clearInterval(callHeartbeatInterval));

  callWss.on('connection', (ws: WebSocket, request: http.IncomingMessage) => {
    const extWs = ws as WebSocket & { isCallAlive?: boolean };
    extWs.isCallAlive = true;
    ws.on('pong', () => {
      extWs.isCallAlive = true;
    });

    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    const roomId = (reqUrl.searchParams.get('room') || '').trim();
    const role = reqUrl.searchParams.get('role') === 'host' ? 'host' : 'guest';
    const rawClientId = (reqUrl.searchParams.get('clientId') || '').trim();
    const clientId = CALL_CLIENT_ID_RE.test(rawClientId) ? rawClientId : '';
    const wantsReconnect = reqUrl.searchParams.get('reconnect') === '1';

    if (!CALL_ROOM_ID_RE.test(roomId)) {
      safeSendCall(ws, { type: 'error', message: 'Invalid call room code.' });
      ws.close(1008, 'Invalid room');
      return;
    }

    if (revokedCallRooms.has(roomId)) {
      safeSendCall(ws, {
        type: 'link_deleted',
        message: 'This invite link has been deleted and is no longer active.',
      });
      ws.close(1008, 'Link deleted');
      return;
    }

    const room = getOrCreateCallRoom(roomId);

    if (role === 'host') {
      // Replace any stale host socket for this room (e.g., after reload)
      if (room.host && room.host !== ws && room.host.readyState === WebSocket.OPEN) {
        safeSendCall(room.host, { type: 'host_replaced' });
        try {
          room.host.close(1000, 'Host reconnected');
        } catch {
          // ignore
        }
      }
      room.host = ws;
      safeSendCall(ws, {
        type: 'ready',
        role: 'host',
        roomId,
        guestPresent: Boolean(room.guest),
        guest: room.guest
          ? {
              id: room.guest.id,
              name: room.guest.name,
              camOn: room.guest.camOn,
              micOn: room.guest.micOn,
            }
          : null,
      });
      if (room.guest) {
        safeSendCall(room.guest.ws, { type: 'host_presence', present: true });
        safeSendCall(ws, {
          type: 'guest_joined',
          guest: {
            id: room.guest.id,
            name: room.guest.name,
            camOn: room.guest.camOn,
            micOn: room.guest.micOn,
          },
        });
      }
    }

    let guestAuthenticated = role === 'host' || !callRoomPasswords.has(roomId);
    let failedAuthAttempts = 0;

    const admitGuest = (initialNameRaw?: unknown) => {
      const sameTabReconnect = Boolean(
        room.guest && clientId && room.guest.clientId && clientId === room.guest.clientId
      );
      if (!callMasterAllowNewGuests && !sameTabReconnect) {
        safeSendCall(ws, {
          type: 'error',
          message: 'New guest connections are currently paused by studio master controls.',
        });
        ws.close(1008, 'New guests paused');
        return false;
      }
      // Allow seamless reconnection when the same tab refreshes, the previous socket is stale, or reconnect=1
      if (room.guest) {
        const oldGuest = room.guest;
        const oldOpen = oldGuest.ws.readyState === WebSocket.OPEN;
        const sameTab = Boolean(clientId && oldGuest.clientId && clientId === oldGuest.clientId);
        if (oldOpen && !sameTab && !wantsReconnect) {
          safeSendCall(ws, {
            type: 'room_full',
            message: 'Another guest is already connected to this slot.',
          });
          ws.close(1008, 'Room full');
          return false;
        }
        // Gracefully replace stale/refreshed guest socket
        room.guest = null;
        if (oldOpen) {
          safeSendCall(oldGuest.ws, {
            type: 'replaced',
            message: 'Reconnected from a refreshed browser tab.',
          });
          try {
            oldGuest.ws.close(1000, 'Replaced by reconnect');
          } catch {
            // ignore
          }
        }
        safeSendCall(room.host, { type: 'guest_left', guestId: oldGuest.id });
      }

      const initialName = sanitizeGuestName(initialNameRaw ?? reqUrl.searchParams.get('name'));
      const guestId = `gst-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const guestState: CallGuestState = {
        ws,
        id: guestId,
        clientId: clientId || guestId,
        name: initialName,
        camOn: true,
        micOn: true,
        joinedAt: Date.now(),
      };
      room.guest = guestState;

      safeSendCall(ws, {
        type: 'ready',
        role: 'guest',
        roomId,
        guestId,
        hostPresent: Boolean(room.host && room.host.readyState === WebSocket.OPEN),
      });

      safeSendCall(room.host, {
        type: 'guest_joined',
        guest: {
          id: guestState.id,
          name: guestState.name,
          camOn: guestState.camOn,
          micOn: guestState.micOn,
        },
      });
      return true;
    };

    if (role !== 'host') {
      if (guestAuthenticated) {
        admitGuest();
      } else {
        safeSendCall(ws, {
          type: 'password_required',
          message: 'This video call is password protected.',
        });
      }
    }

    let messageWindowStart = Date.now();
    let messageCountInWindow = 0;

    ws.on('message', (data, isBinary) => {
      extWs.isCallAlive = true;
      if (isBinary) return;
      const now = Date.now();
      if (now - messageWindowStart > 1000) {
        messageWindowStart = now;
        messageCountInWindow = 0;
      }
      messageCountInWindow += 1;
      // Guard against flooding signaling channel (generous allowance for ICE trickle)
      if (messageCountInWindow > 120) return;

      try {
        const rawText = data.toString();
        if (rawText.length > 128 * 1024) return;
        const msg = JSON.parse(rawText) as {
          type?: string;
          sdp?: unknown;
          candidate?: unknown;
          name?: unknown;
          camOn?: unknown;
          micOn?: unknown;
          password?: unknown;
        };
        if (!msg || typeof msg.type !== 'string') return;

        if (msg.type === 'ping') {
          safeSendCall(ws, { type: 'pong', ts: now });
          return;
        }

        if (role === 'guest' && !guestAuthenticated) {
          if (msg.type === 'auth') {
            if (verifyCallRoomPassword(roomId, msg.password)) {
              guestAuthenticated = true;
              admitGuest(msg.name);
            } else {
              failedAuthAttempts += 1;
              if (failedAuthAttempts >= 5) {
                safeSendCall(ws, {
                  type: 'auth_failed',
                  locked: true,
                  message: 'Too many incorrect password attempts. Please reload to try again.',
                });
                try {
                  ws.close(1008, 'Too many failed auth attempts');
                } catch {
                  // ignore
                }
              } else {
                safeSendCall(ws, {
                  type: 'auth_failed',
                  locked: false,
                  message: 'Incorrect call password. Please try again.',
                });
              }
            }
          }
          return;
        }

        if (role === 'host') {
          if (msg.type === 'offer' && msg.sdp && typeof msg.sdp === 'object') {
            safeSendCall(room.guest?.ws, { type: 'offer', sdp: msg.sdp });
          } else if (msg.type === 'ice' && msg.candidate && typeof msg.candidate === 'object') {
            safeSendCall(room.guest?.ws, { type: 'ice', candidate: msg.candidate });
          } else if (msg.type === 'set_password') {
            const nextPass =
              msg.password === null || msg.password === undefined
                ? null
                : typeof msg.password === 'string'
                ? msg.password
                : '';
            const protectedNow = setCallRoomPassword(roomId, nextPass);
            safeSendCall(ws, { type: 'password_updated', requiresPassword: protectedNow });
          } else if (msg.type === 'reconnect') {
            if (room.guest) {
              safeSendCall(room.host, {
                type: 'guest_joined',
                guest: {
                  id: room.guest.id,
                  name: room.guest.name,
                  camOn: room.guest.camOn,
                  micOn: room.guest.micOn,
                },
              });
            }
          } else if (msg.type === 'kick') {
            if (room.guest) {
              safeSendCall(room.guest.ws, {
                type: 'kicked',
                message: 'The studio host disconnected you from the call.',
              });
              try {
                room.guest.ws.close(1000, 'Kicked by host');
              } catch {
                // ignore
              }
              room.guest = null;
            }
          }
        } else if (room.guest && room.guest.ws === ws) {
          if (msg.type === 'answer' && msg.sdp && typeof msg.sdp === 'object') {
            safeSendCall(room.host, { type: 'answer', sdp: msg.sdp });
          } else if (msg.type === 'ice' && msg.candidate && typeof msg.candidate === 'object') {
            safeSendCall(room.host, { type: 'ice', candidate: msg.candidate });
          } else if (msg.type === 'state') {
            if (typeof msg.name === 'string') {
              room.guest.name = sanitizeGuestName(msg.name);
            }
            if (typeof msg.camOn === 'boolean') {
              room.guest.camOn = msg.camOn;
            }
            if (typeof msg.micOn === 'boolean') {
              room.guest.micOn = msg.micOn;
            }
            safeSendCall(room.host, {
              type: 'guest_state',
              guest: {
                id: room.guest.id,
                name: room.guest.name,
                camOn: room.guest.camOn,
                micOn: room.guest.micOn,
              },
            });
          }
        }
      } catch {
        // ignore malformed signaling payload
      }
    });

    ws.on('close', () => {
      const currentRoom = callRooms.get(roomId);
      if (!currentRoom) return;
      if (role === 'host' && currentRoom.host === ws) {
        currentRoom.host = null;
        if (currentRoom.guest) {
          safeSendCall(currentRoom.guest.ws, { type: 'host_presence', present: false });
        }
      } else if (role === 'guest' && currentRoom.guest?.ws === ws) {
        const leftId = currentRoom.guest.id;
        currentRoom.guest = null;
        safeSendCall(currentRoom.host, { type: 'guest_left', guestId: leftId });
      }
      cleanupCallRoomIfEmpty(roomId);
    });
  });

  server.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (reqUrl.pathname === '/ws/rtmp') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
        return;
      }
      if (reqUrl.pathname === '/ws/record') {
        recordWss.handleUpgrade(request, socket, head, (ws) => {
          recordWss.emit('connection', ws, request);
        });
        return;
      }
      if (reqUrl.pathname === '/ws/remote') {
        remoteWss.handleUpgrade(request, socket, head, (ws) => {
          remoteWss.emit('connection', ws, request);
        });
        return;
      }
      if (reqUrl.pathname === '/ws/ndi') {
        ndiWss.handleUpgrade(request, socket, head, (ws) => {
          ndiWss.emit('connection', ws, request);
        });
        return;
      }
      if (reqUrl.pathname === '/ws/srt') {
        srtWss.handleUpgrade(request, socket, head, (ws) => {
          srtWss.emit('connection', ws, request);
        });
        return;
      }
      if (reqUrl.pathname === '/ws/telestrator') {
        telestratorWss.handleUpgrade(request, socket, head, (ws) => {
          telestratorWss.emit('connection', ws, request);
        });
        return;
      }
      if (reqUrl.pathname === '/ws/prompter') {
        prompterWss.handleUpgrade(request, socket, head, (ws) => {
          prompterWss.emit('connection', ws, request);
        });
        return;
      }
      if (reqUrl.pathname === '/ws/call') {
        callWss.handleUpgrade(request, socket, head, (ws) => {
          callWss.emit('connection', ws, request);
        });
        return;
      }
      if (reqUrl.pathname === '/ws/omt') {
        omtHub.handleUpgrade(request, socket, head);
        return;
      }
    } catch {
      // Ignore malformed upgrade URL
    }
    // Leave other upgrade paths (if any) alone or destroy unknown sockets cleanly
  });

  wss.on('connection', (ws: WebSocket) => {
    let ffmpegProc: ChildProcess | null = null;
    let counted = false;

    const cleanup = () => {
      if (ffmpegProc) {
        try {
          ffmpegProc.stdin?.end();
          ffmpegProc.kill('SIGTERM');
        } catch {
          // ignore
        }
        ffmpegProc = null;
      }
      if (counted) {
        counted = false;
        activeRelays = Math.max(0, activeRelays - 1);
      }
    };

    const sendStatus = (state: 'connecting' | 'live' | 'error' | 'stopped', message: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'status', state, message }));
      }
    };

    ws.on('message', (data, isBinary) => {
      if (!isBinary) {
        try {
          const msg = JSON.parse(data.toString()) as {
            type?: string;
            rtmpUrl?: unknown;
            streamKey?: unknown;
            bitrateKbps?: unknown;
            fps?: unknown;
          };

          if (msg.type === 'stop') {
            cleanup();
            sendStatus('stopped', 'Stream stopped');
            return;
          }

          if (msg.type === 'start') {
            if (ffmpegProc) {
              cleanup();
            }
            if (activeRelays >= MAX_ACTIVE_RELAYS) {
              sendStatus('error', 'Maximum concurrent relay streams reached.');
              ws.close(1008, 'Max relays reached');
              return;
            }

            const { target, error } = buildValidatedRtmpTarget(msg.rtmpUrl, msg.streamKey);
            if (!target) {
              sendStatus('error', error || 'Invalid RTMP configuration.');
              ws.close(1008, 'Invalid RTMP config');
              return;
            }
            const secretKey = String(msg.streamKey).trim();

            const rawBitrate = Number(msg.bitrateKbps);
            const bitrateKbps = Number.isFinite(rawBitrate)
              ? Math.max(500, Math.min(15000, Math.round(rawBitrate)))
              : 4500;
            const rawFps = Number(msg.fps);
            const fps = Number.isFinite(rawFps) ? Math.max(24, Math.min(60, Math.round(rawFps))) : 30;
            const gop = fps * 2;

            activeRelays++;
            counted = true;
            sendStatus('connecting', 'Starting FFmpeg RTMP relay...');

            const args = [
              '-loglevel',
              'error',
              '-fflags',
              '+genpts',
              '-i',
              'pipe:0',
              '-c:v',
              'libx264',
              '-preset',
              'veryfast',
              '-tune',
              'zerolatency',
              '-b:v',
              `${bitrateKbps}k`,
              '-maxrate',
              `${bitrateKbps}k`,
              '-bufsize',
              `${bitrateKbps * 2}k`,
              '-pix_fmt',
              'yuv420p',
              '-g',
              String(gop),
              '-c:a',
              'aac',
              '-b:a',
              '128k',
              '-ar',
              '44100',
              '-f',
              'flv',
              target,
            ];

            ffmpegProc = spawn(FFMPEG_BIN, args, {
              shell: false,
              stdio: ['pipe', 'ignore', 'pipe'],
            });

            ffmpegProc.stdin?.on('error', () => {
              // Prevent unhandled EPIPE crash if FFmpeg closes while chunks are arriving
            });

            let liveNotified = false;
            let stderrTail = '';

            ffmpegProc.stderr?.on('data', (chunk: Buffer) => {
              stderrTail = (stderrTail + chunk.toString()).slice(-500);
            });

            ffmpegProc.on('spawn', () => {
              if (!liveNotified) {
                liveNotified = true;
                sendStatus('live', 'RTMP relay active');
              }
            });

            ffmpegProc.on('error', () => {
              sendStatus('error', 'Failed to launch FFmpeg RTMP relay.');
              cleanup();
              if (ws.readyState === WebSocket.OPEN) ws.close();
            });

            ffmpegProc.on('close', (code) => {
              if (code && code !== 0) {
                const rawDetail = stderrTail.trim().split('\n').pop() || `Relay exited (${code})`;
                const redacted = secretKey ? rawDetail.split(secretKey).join('***') : rawDetail;
                sendStatus('error', `RTMP endpoint rejected stream: ${redacted.slice(0, 120)}`);
              } else {
                sendStatus('stopped', 'RTMP relay closed');
              }
              cleanup();
              if (ws.readyState === WebSocket.OPEN) ws.close();
            });
          }
        } catch {
          sendStatus('error', 'Malformed relay command.');
        }
        return;
      }

      if (ffmpegProc && ffmpegProc.stdin && ffmpegProc.stdin.writable) {
        try {
          const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
          ffmpegProc.stdin.write(buf);
        } catch {
          // ignore write after close
        }
      }
    });

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });

  app.use(
    (
      err: { status?: number; type?: string; message?: string } | undefined,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!err) return next();
      if (err.type === 'entity.too.large' || err.status === 413) {
        if (req.path.startsWith('/api/')) {
          return res.status(413).json({
            error: largeImportPaths.has(req.path)
              ? 'Uploaded file is too large (max 150 MB).'
              : 'Request payload is too large.',
          });
        }
        return res.status(413).send('Payload too large');
      }
      if (req.path.startsWith('/api/')) {
        return res.status(err.status || 400).json({
          error: err.message || 'Invalid request payload.',
        });
      }
      return next(err);
    }
  );

  const distDir = options.staticDir
    ? path.resolve(options.staticDir)
    : path.resolve(__dirname, 'dist');
  const distIndexPath = path.join(distDir, 'index.html');
  const useBuiltBundle =
    process.env.NODE_ENV === 'production' ||
    isDesktopMode ||
    (process.env.DISABLE_HMR === 'true' &&
      process.env.SWITCHBOARD_USE_VITE_DEV !== '1' &&
      fs.existsSync(distIndexPath));

  if (!useBuiltBundle) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const gzipCache = new Map<string, { mtimeMs: number; gz: Buffer; contentType: string }>();
    const mimeByExt: Record<string, string> = {
      '.js': 'text/javascript; charset=utf-8',
      '.mjs': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.html': 'text/html; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.json': 'application/json; charset=utf-8',
    };
    const isHashedAsset = (urlPath: string) =>
      urlPath.startsWith('/assets/') && !urlPath.startsWith('/assets/aistudio/') && !urlPath.startsWith('/assets/samples/');

    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws/')) return next();
      const ext = path.extname(req.path).toLowerCase();
      const contentType = mimeByExt[ext];
      if (!contentType) return next();
      const acceptEncoding = String(req.headers['accept-encoding'] || '');
      if (!acceptEncoding.includes('gzip')) return next();

      const resolved = path.resolve(distDir, `.${req.path}`);
      if (!resolved.startsWith(distDir + path.sep)) return next();

      let stat: fs.Stats;
      try {
        stat = fs.statSync(resolved);
        if (!stat.isFile()) return next();
      } catch {
        return next();
      }

      let cached = gzipCache.get(resolved);
      if (!cached || cached.mtimeMs !== stat.mtimeMs) {
        try {
          const raw = fs.readFileSync(resolved);
          cached = { mtimeMs: stat.mtimeMs, gz: zlib.gzipSync(raw), contentType };
          gzipCache.set(resolved, cached);
        } catch {
          return next();
        }
      }

      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader(
        'Cache-Control',
        isHashedAsset(req.path) ? 'public, max-age=31536000, immutable' : 'no-cache'
      );
      if (req.method === 'HEAD') {
        res.setHeader('Content-Length', String(cached.gz.length));
        return res.status(200).end();
      }
      return res.status(200).send(cached.gz);
    });

    app.use(
      express.static(distDir, {
        index: 'index.html',
        setHeaders: (res, filePath) => {
          const rel = '/' + path.relative(distDir, filePath).split(path.sep).join('/');
          if (rel === '/index.html') {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (isHashedAsset(rel)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(distIndexPath);
    });
  }

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(listenPort, listenHost, () => {
      server.off('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : listenPort;
  console.log(
    `Switchboard studio server running on http://${listenHost}:${actualPort} (FFmpeg: ${
      mediaBinaries.ffmpegBundled ? 'bundled' : 'system'
    })`
  );

  const close = async () => {
    clearInterval(sessionCleanupTimer);
    clearInterval(callHeartbeatInterval);
    for (const id of Array.from(videoSessions.keys())) {
      destroyVideoSession(id);
    }
    const allWss = [wss, ndiWss, srtWss, remoteWss, recordWss, telestratorWss, prompterWss, callWss];
    for (const socketServer of allWss) {
      for (const client of socketServer.clients) {
        try {
          client.terminate();
        } catch {
          // ignore
        }
      }
      try {
        socketServer.close();
      } catch {
        // ignore
      }
    }
    try {
      omtHub.close();
    } catch {
      // ignore
    }
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      if (typeof server.closeIdleConnections === 'function') {
        server.closeIdleConnections();
      }
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
    });
  };

  return { server, port: actualPort, host: listenHost, close };
}

if (process.env.SWITCHBOARD_DISABLE_AUTOSTART !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
