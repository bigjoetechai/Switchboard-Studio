/**
 * Importer for EasyWorship Bible files (.ewb), "new" SQLite-based format.
 * Run in Electron's MAIN process (or Node server fallback). Uses sql.js (SQLite compiled to WASM),
 * so no native module rebuild is needed, plus Node's built-in zlib.
 *
 * Layout (from community reverse-engineering):
 *   header : 1 row  (id, key, name, abbrev_name, lang_code, format_version, copyright, license)
 *   books  : rowid = book number 1..66, name, abbrev_name, alt_name, book_info, verse_info
 *   streams: rowid = book number, stream = zlib(UTF-8 text) + 10-byte trailer
 *   words  : search index (ignored here)
 *
 * book_info : [chapterCount, versesInCh1, versesInCh2, ...]  (single-chapter books: just [0])
 * verse_info: 8 bytes per verse, in order. Bytes 1-4 = length + pointer into the
 *             decoded stream:  raw24 = bytes[1..3] (LE);  ptr = raw24 >> 2;
 *             len = bytes[0] + 256 * (raw24 & 3).
 *             Bytes 5-8 (verse/chapter/book/translation IDs) are NOT needed: position in
 *             the list plus book_info already tells us chapter and verse.
 *
 * !! Written from documentation, not from a real file. Call `diagnose()` on your
 * !! files first; it reports anything that doesn't match these assumptions.
 */
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import initSqlJs, { type Database } from 'sql.js';

export interface EwbMeta {
  name: string;
  shortName: string;
  language: string;
  copyright: string;
  license: string;
  translationId: number;
  licenseKey: number;
  formatVersion: number;
  /** licenseKey != 0 means a licensed (non-free) Bible. Respect its license. */
  licensed: boolean;
}
export interface EwbBook {
  number: number;
  title: string;
  abbreviation: string;
  altName?: string;
  chapterCount: number;
}
export interface EwbVerse {
  verse: number;
  html: string;
  text: string;
  /** true for verses folded into a range (e.g. 3-5): text lives on the first verse */
  mergedWithPrevious?: boolean;
}
export interface EwbBible {
  meta: EwbMeta;
  books: EwbBook[];
  chapters: Record<number, Record<number, EwbVerse[]>>;
  warnings: string[];
}

let sqlP: ReturnType<typeof initSqlJs> | undefined;

const resolveSqlJsWasm = (f: string): string => {
  let resolved = '';
  try {
    if (typeof require === 'function' && typeof require.resolve === 'function') {
      resolved = require.resolve(`sql.js/dist/${f}`);
    }
  } catch {
    // Fall through to ESM createRequire resolution
  }
  if (!resolved) {
    resolved = createRequire(import.meta.url).resolve(`sql.js/dist/${f}`);
  }
  const unpacked = resolved.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
  return unpacked !== resolved && existsSync(unpacked) ? unpacked : resolved;
};

const getSql = () => (sqlP ??= initSqlJs({ locateFile: resolveSqlJsWasm }));

export async function importEwb(filePath: string): Promise<EwbBible> {
  const buf = await fs.readFile(filePath);
  return parseEwb(buf);
}

export async function parseEwb(buf: Uint8Array): Promise<EwbBible> {
  const magic = Buffer.from(buf.subarray(0, 22)).toString('latin1');
  if (magic === 'EasyWorship Bible Text')
    throw new Error('Legacy (pre-SQLite) .ewb format detected. Not supported yet: send a sample file.');
  if (Buffer.from(buf.subarray(0, 15)).toString('latin1') !== 'SQLite format 3')
    throw new Error('Not a recognised .ewb file (not SQLite, not legacy EasyWorship).');

  const SQL = await getSql();
  const db = new SQL.Database(buf);
  try {
    return readDb(db);
  } finally {
    db.close();
  }
}

function readDb(db: Database): EwbBible {
  const warnings: string[] = [];
  const tables = new Set(
    rows(db, "SELECT name FROM sqlite_master WHERE type='table'").map((r) => String(r.name))
  );
  for (const t of ['header', 'books', 'streams']) {
    if (!tables.has(t)) throw new Error(`Missing table "${t}": unsupported .ewb layout.`);
  }

  const h = rows(db, 'SELECT * FROM header LIMIT 1')[0] ?? {};
  const meta: EwbMeta = {
    name: str(h.name) || str(h.abbrev_name) || 'Untitled Bible',
    shortName: str(h.abbrev_name),
    language: str(h.lang_code),
    copyright: stripRtf(str(h.copyright)),
    license: stripRtf(str(h.license)),
    translationId: num(h.id),
    licenseKey: num(h.key),
    formatVersion: num(h.format_version),
    licensed: num(h.key) !== 0,
  };

  const streamByBook = new Map<number, Uint8Array>();
  for (const r of rows(db, 'SELECT rowid AS rid, stream FROM streams')) {
    streamByBook.set(num(r.rid), r.stream as Uint8Array);
  }

  const books: EwbBook[] = [];
  const chapters: EwbBible['chapters'] = {};

  for (const r of rows(
    db,
    'SELECT rowid AS rid, name, abbrev_name, alt_name, book_info, verse_info FROM books ORDER BY rid'
  )) {
    const bn = num(r.rid);
    const info = (r.book_info as Uint8Array | null) ?? new Uint8Array(0);
    const vinfo = (r.verse_info as Uint8Array | null) ?? new Uint8Array(0);
    const totalVerses = Math.floor(vinfo.length / 8);
    if (vinfo.length % 8) {
      warnings.push(`book ${bn}: verse_info length ${vinfo.length} is not a multiple of 8`);
    }

    // chapter -> verse counts
    let counts: number[];
    if (info.length <= 1 || info[0] === 0) counts = [totalVerses]; // single-chapter book
    else counts = Array.from(info.subarray(1, 1 + info[0]));
    const sum = counts.reduce((a, b) => a + b, 0);
    if (sum !== totalVerses) {
      warnings.push(`book ${bn}: book_info counts (${sum}) != verse_info entries (${totalVerses})`);
    }

    const streamBlob = streamByBook.get(bn);
    if (!streamBlob) {
      warnings.push(`book ${bn}: no stream`);
      continue;
    }
    const text = decodeStream(streamBlob);
    const chars = Array.from(text); // pointers are in characters, not bytes/UTF-16 units
    books.push({
      number: bn,
      title: str(r.name),
      abbreviation: str(r.abbrev_name),
      altName: r.alt_name ? str(r.alt_name) : undefined,
      chapterCount: counts.length,
    });

    let idx = 0;
    counts.forEach((n, ci) => {
      const list: EwbVerse[] = [];
      for (let v = 1; v <= n && idx < totalVerses; v++, idx++) {
        const o = idx * 8;
        const raw24 = vinfo[o + 1] | (vinfo[o + 2] << 8) | (vinfo[o + 3] << 16);
        const len = vinfo[o] + 256 * (raw24 & 3);
        const ptr = raw24 >>> 2;
        if (ptr + len > chars.length) {
          warnings.push(`book ${bn} ch ${ci + 1} v ${v}: pointer ${ptr}+${len} beyond stream (${chars.length})`);
        }
        const t = chars.slice(ptr, ptr + len).join('').trim();
        list.push({
          verse: v,
          text: t,
          html: escapeHtml(t),
          ...(len === 0 && v > 1 ? { mergedWithPrevious: true } : {}),
        });
      }
      ((chapters[bn] ??= {})[ci + 1] = list);
    });
  }
  return { meta, books, chapters, warnings };
}

/** zlib stream followed by a 10-byte trailer (51 4B 03 04 + uint32 length + 08 00). */
function decodeStream(blob: Uint8Array): string {
  const b = Buffer.from(blob);
  let out: Buffer;
  try {
    out = zlib.inflateSync(b);
  } catch {
    out = zlib.inflateSync(b.subarray(0, b.length - 10)); // retry without trailer
  }
  return out.toString('utf8').slice(2); // two dummy leading characters
}

/** Quick report for a new file: run this first on real files. */
export async function diagnose(filePath: string): Promise<string> {
  const b = await importEwb(filePath);
  const verses = Object.values(b.chapters).flatMap((c) => Object.values(c).flat());
  const empty = verses.filter((v) => !v.text && !v.mergedWithPrevious).length;
  return [
    `${b.meta.name} [${b.meta.shortName}] lang=${b.meta.language} licensed=${b.meta.licensed}`,
    `books=${b.books.length} verses=${verses.length} empty(unexpected)=${empty} merged=${verses.filter((v) => v.mergedWithPrevious).length}`,
    `warnings=${b.warnings.length}`,
    ...b.warnings.slice(0, 10),
  ].join('\n');
}

/* ---------------- helpers ---------------- */
type Row = Record<string, unknown>;
function rows(db: Database, sql: string): Row[] {
  const res = db.exec(sql);
  if (!res[0]) return [];
  const { columns, values } = res[0];
  return values.map((v) => Object.fromEntries(columns.map((c, i) => [c, v[i]])));
}
const str = (v: unknown) => (v == null ? '' : String(v));
const num = (v: unknown) => (v == null ? 0 : Number(v));
const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Very small RTF-to-text for the copyright/license fields. */
function stripRtf(s: string): string {
  if (!s.startsWith('{\\rtf')) return s;
  return s
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode(n < 0 ? n + 65536 : +n))
    .replace(/\{\\\*[^{}]*\}|\\[a-z]+-?\d* ?|[{}]/gi, '')
    .replace(/\s+\n/g, '\n')
    .trim();
}
