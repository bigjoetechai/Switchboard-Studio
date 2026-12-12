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

  const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });

  server.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (reqUrl.pathname === '/ws/rtmp') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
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
