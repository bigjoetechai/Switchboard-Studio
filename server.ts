import crypto from 'crypto';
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MAX_ACTIVE_RELAYS = 3;
let activeRelays = 0;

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

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    const perf = getSystemPerformance();
    res.json({
      ok: true,
      activeRelays,
      maxRelays: MAX_ACTIVE_RELAYS,
      cpuPercent: perf.cpuPercent,
      memPercent: perf.memPercent,
    });
  });

  // ---- Bible Version API Proxy (Cached + Validated) ----
  const ALLOWED_BIBLE_VERSIONS = new Set([
    'KJV',
    'NKJV',
    'ESV',
    'NLT',
    'NASB',
    'AMP',
    'MSG',
    'BSB',
    'NET',
    'WEB',
    'ASV',
    'RSV',
    'GNT',
    'CJB',
    'YLT',
    'RV1960',
  ]);
  const BIBLE_API_COM_MAP: Record<string, string> = {
    KJV: 'kjv',
    WEB: 'web',
    ASV: 'asv',
    YLT: 'ylt',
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
  const importJsonParser = express.json({ limit: '35mb' });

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
    try {
      const opened: Array<{
        fileName: string;
        db: { prepare: (sql: string) => { all: () => unknown[] } };
        tables: string[];
      }> = [];

      for (const f of files) {
        if (typeof f.fileName !== 'string' || typeof f.dataBase64 !== 'string') continue;
        const handle = await openTempSqlite(f.dataBase64);
        cleanups.push(handle.cleanup);
        const tables = getSqliteTables(handle.db);
        opened.push({ fileName: f.fileName, db: handle.db, tables });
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

  function runProcessCapture(
    bin: string,
    args: string[],
    timeoutMs: number
  ): Promise<{ code: number | null; stdout: string; stderr: string }> {
    return new Promise((resolve) => {
      const child = spawn(bin, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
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

  const ndiPublishers = new Set<WebSocket>();
  const ndiReceivers = new Map<WebSocket, 'output1' | 'output2'>();
  let activeNdiChannels: NdiChannelMeta[] = [];
  let activeSrtRelays = 0;

  const broadcastNdiSourcesToReceivers = () => {
    const payload = JSON.stringify({ type: 'sources', channels: activeNdiChannels });
    for (const rws of ndiReceivers.keys()) {
      if (rws.readyState === WebSocket.OPEN) {
        rws.send(payload);
      }
    }
  };

  const notifyNdiPublisherStats = () => {
    const payload = JSON.stringify({ type: 'stats', receiverCount: ndiReceivers.size });
    for (const pws of ndiPublishers) {
      if (pws.readyState === WebSocket.OPEN) {
        pws.send(payload);
      }
    }
  };

  app.get('/api/outputs/status', (_req, res) => {
    res.json({
      ok: true,
      ndiHubReady: true,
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
    ws.send(JSON.stringify({ type: 'sources', channels: activeNdiChannels }));

    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      try {
        const msg = JSON.parse(data.toString()) as { type?: string; channelId?: string };
        if (msg.type === 'subscribe') {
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

            srtProc = spawn('ffmpeg', args, {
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

  server.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (reqUrl.pathname === '/ws/rtmp') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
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

            ffmpegProc = spawn('ffmpeg', args, {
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

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Switchboard studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
