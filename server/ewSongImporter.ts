/**
 * EasyWorship 6/7 song library importer: Songs.db + SongWords.db (both SQLite).
 * Runs on the Node.js server using sql.js (WASM SQLite): no native rebuild.
 *
 * Schema:
 *   Songs.db     : table  song(rowid, title, author, copyright, vendor_id, ...)   vendor_id = CCLI number
 *   SongWords.db : table  word(song_id -> song.rowid, words)                      words = RTF
 *
 * Lyrics RTF (EW6+) carries structure as paragraph marks:
 *   \sdparawysiwghidden  paragraph is a section LABEL ("Verse 1", "Chorus"...)
 *   \sdslidemarker       empty paragraph: a new slide starts here
 * Older/plain RTF (EW2009 style, EW7 stock hymns) has no marks: slides are separated by blank
 * lines and a first line like "Verse 1" / "Chorus" is the label.
 *
 * Not supported: EasyWorship 2009 and older (Paradox Songs.DB + Songs.MB). Detected and rejected.
 */
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import initSqlJs, { type Database } from 'sql.js';

export interface EwSlide {
  label?: string;
  lines: string[];
  text: string;
}

export interface EwSong {
  id: number;
  title: string;
  author: string;
  copyright: string;
  ccli: string;
  slides: EwSlide[];
  lyrics: string; // plain text, labels included, for search/preview
  hasLyrics: boolean;
  extra: Record<string, string>;
}

export interface EwSongLibrary {
  songs: EwSong[];
  warnings: string[];
}

let sqlP: ReturnType<typeof initSqlJs> | undefined;
const resolveSqlJsWasm = (f: string): string => {
  try {
    if (typeof require === 'function' && typeof require.resolve === 'function') {
      return require.resolve(`sql.js/dist/${f}`);
    }
  } catch {
    // Fall through to ESM createRequire resolution
  }
  return createRequire(import.meta.url).resolve(`sql.js/dist/${f}`);
};
const getSql = () => (sqlP ??= initSqlJs({ locateFile: resolveSqlJsWasm }));
const isSqlite = (b: Uint8Array) =>
  b.length >= 15 && Buffer.from(b.subarray(0, 15)).toString('latin1') === 'SQLite format 3';

/**
 * Pass the two file paths in ANY order (files are identified by their tables, not names).
 */
export async function importEwSongs(
  paths: string[],
  opts: { skipEmpty?: boolean } = {}
): Promise<EwSongLibrary> {
  const SQL = await getSql();
  const warnings: string[] = [];
  let songDb: Database | undefined;
  let wordDb: Database | undefined;
  try {
    for (const p of paths) {
      const buf = await fs.readFile(p);
      if (!isSqlite(buf)) {
        throw new Error(
          `${p}: not a SQLite file. EasyWorship 2009 (Paradox .DB/.MB) libraries are not supported.`
        );
      }
      const db = new SQL.Database(buf);
      const t = new Set(
        rows(db, "SELECT name FROM sqlite_master WHERE type='table'").map((r) =>
          String(r.name).toLowerCase()
        )
      );
      if (t.has('song')) songDb = db;
      else if (t.has('word')) wordDb = db;
      else {
        db.close();
        warnings.push(`${p}: no "song" or "word" table, ignored`);
      }
    }
    if (!songDb) {
      throw new Error('No Songs.db found (a SQLite file with a "song" table).');
    }
    if (!wordDb) {
      throw new Error(
        'No SongWords.db found (a SQLite file with a "word" table). Select both files.'
      );
    }

    const wordsBySong = new Map<number, string>();
    for (const r of rows(wordDb, 'SELECT song_id, words FROM word')) {
      const id = Number(r.song_id);
      if (!wordsBySong.has(id)) wordsBySong.set(id, decodeWords(r.words));
    }

    const songs: EwSong[] = [];
    for (const r of rows(songDb, 'SELECT rowid AS _rowid, * FROM song')) {
      const id = Number(r._rowid);
      const rtf = wordsBySong.get(id) ?? '';
      let slides: EwSlide[] = [];
      try {
        slides = slidesFromRtf(rtf);
      } catch (e) {
        warnings.push(
          `song ${id} "${String(r.title ?? '')}": lyrics parse failed (${(e as Error).message})`
        );
      }
      const known = new Set(['_rowid', 'title', 'author', 'copyright', 'vendor_id']);
      const extra: Record<string, string> = {};
      for (const [k, v] of Object.entries(r)) {
        if (!known.has(k) && v != null && typeof v !== 'object') {
          extra[k] = String(v);
        }
      }
      const song: EwSong = {
        id,
        title: str(r.title).trim() || `Song ${id}`,
        author: str(r.author),
        copyright: str(r.copyright),
        ccli: str(r.vendor_id),
        slides,
        hasLyrics: slides.length > 0,
        lyrics: slides.map((s) => (s.label ? `${s.label}\n` : '') + s.text).join('\n\n'),
        extra,
      };
      if (!song.hasLyrics && opts.skipEmpty) continue;
      songs.push(song);
    }
    songs.sort((a, b) =>
      a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true })
    );
    return { songs, warnings };
  } finally {
    songDb?.close();
    wordDb?.close();
  }
}

export async function diagnoseEwSongs(paths: string[]): Promise<string> {
  const lib = await importEwSongs(paths);
  const withLy = lib.songs.filter((s) => s.hasLyrics);
  const labelled = withLy.filter((s) => s.slides.some((x) => x.label)).length;
  const first = withLy[0];
  return [
    `songs=${lib.songs.length} withLyrics=${withLy.length} withLabels=${labelled} totalSlides=${withLy.reduce((n, s) => n + s.slides.length, 0)}`,
    `extra columns seen: ${[...new Set(lib.songs.flatMap((s) => Object.keys(s.extra)))].join(', ') || '(none)'}`,
    first
      ? `first song: "${first.title}" slides=${first.slides.length} labels=${first.slides.map((s) => s.label ?? '-').join('|')}`
      : 'no song with lyrics',
    `warnings=${lib.warnings.length}`,
    ...lib.warnings.slice(0, 10),
  ].join('\n');
}

/* ------------------------- RTF -> slides ------------------------- */

interface Para {
  hidden: boolean;
  marker: boolean;
  text: string;
}

/** Minimal RTF tokenizer: keeps paragraph marks, decodes \'hh (cp1252) and \uN, skips non-text destinations. */
export function parseRtfParagraphs(rtf: string): Para[] {
  const paras: Para[] = [];
  let cur: Para = { hidden: false, marker: false, text: '' };
  const stack: { skip: boolean; uc: number }[] = [];
  let skip = false;
  let uc = 1;
  let skipChars = 0;
  let i = 0;
  const SKIP_DEST = new Set([
    'fonttbl',
    'colortbl',
    'stylesheet',
    'info',
    'pict',
    'header',
    'footer',
    'listtable',
    'listoverridetable',
    'generator',
    'themedata',
    'datastore',
    'latentstyles',
  ]);
  const flush = () => {
    paras.push(cur);
    cur = { hidden: false, marker: false, text: '' };
  };
  const emit = (s: string) => {
    if (!skip) cur.text += s;
  };
  let firstControlInGroup = false;

  while (i < rtf.length) {
    const c = rtf[i];
    if (c === '{') {
      stack.push({ skip, uc });
      i++;
      firstControlInGroup = true;
      continue;
    }
    if (c === '}') {
      const s = stack.pop();
      if (s) {
        skip = s.skip;
        uc = s.uc;
      }
      i++;
      firstControlInGroup = false;
      continue;
    }
    if (c === '\r' || c === '\n') {
      i++;
      continue;
    }
    if (c !== '\\') {
      if (skipChars > 0) {
        skipChars--;
        i++;
        continue;
      }
      emit(c);
      i++;
      firstControlInGroup = false;
      continue;
    }
    // control sequence
    i++;
    const n = rtf[i];
    if (n === undefined) break;
    if (n === '\\' || n === '{' || n === '}') {
      emit(n);
      i++;
      continue;
    }
    if (n === '~') {
      emit('\u00a0');
      i++;
      continue;
    }
    if (n === '_') {
      emit('-');
      i++;
      continue;
    }
    if (n === '-' || n === '|' || n === ':') {
      i++;
      continue;
    }
    if (n === '*') {
      skip = true;
      i++;
      continue;
    } // \* ignorable destination
    if (n === "'") {
      const hex = rtf.slice(i + 1, i + 3);
      i += 3;
      if (skipChars > 0) {
        skipChars--;
        continue;
      }
      emit(CP1252(parseInt(hex, 16)));
      continue;
    }
    // control word
    let j = i;
    while (j < rtf.length && /[a-zA-Z]/.test(rtf[j])) j++;
    const word = rtf.slice(i, j);
    let k = j;
    if (rtf[k] === '-') k++;
    while (k < rtf.length && /[0-9]/.test(rtf[k])) k++;
    const param = rtf.slice(j, k) ? parseInt(rtf.slice(j, k), 10) : undefined;
    i = k;
    if (rtf[i] === ' ') i++; // delimiter space
    if (!word) continue;
    if (firstControlInGroup && SKIP_DEST.has(word)) skip = true;
    firstControlInGroup = false;
    switch (word) {
      case 'par':
        if (!skip) flush();
        break;
      case 'pard':
        if (!skip) {
          cur.hidden = false;
          cur.marker = false;
        }
        break; // fresh paragraph properties
      case 'sdparawysiwghidden':
        cur.hidden = true;
        break;
      case 'sdslidemarker':
        cur.marker = true;
        break;
      case 'line':
      case 'sdlinebreak':
        emit('\n');
        break;
      case 'tab':
        emit('\t');
        break;
      case 'emdash':
        emit('\u2014');
        break;
      case 'endash':
        emit('\u2013');
        break;
      case 'lquote':
        emit('\u2018');
        break;
      case 'rquote':
        emit('\u2019');
        break;
      case 'ldblquote':
        emit('\u201c');
        break;
      case 'rdblquote':
        emit('\u201d');
        break;
      case 'bullet':
        emit('\u2022');
        break;
      case 'uc':
        if (param !== undefined) uc = param;
        break;
      case 'u':
        if (param !== undefined) {
          emit(String.fromCharCode(param < 0 ? param + 65536 : param));
          skipChars = uc;
        }
        break;
    }
  }
  if (cur.text.trim() || cur.hidden || cur.marker) flush();
  return paras;
}

const LABEL_RE =
  /^(verse|chorus|pre-?chorus|bridge|tag|ending|intro|outro|refrain|interlude|instrumental|coda|slide|end)\b[^\n]*$/i;

export function slidesFromRtf(rtf: string): EwSlide[] {
  if (!rtf.trim()) return [];
  const paras = parseRtfParagraphs(rtf);
  const structured = paras.some((p) => p.hidden || p.marker);
  const slides: EwSlide[] = [];

  if (structured) {
    let label: string | undefined;
    let lines: string[] = [];
    const push = () => {
      const clean = lines
        .map((l) => l.replace(/\s+$/g, ''))
        .filter((l, ix, a) => l.length || (ix > 0 && ix < a.length - 1));
      if (clean.length) slides.push({ label, lines: clean, text: clean.join('\n') });
      lines = [];
      label = undefined;
    };
    for (const p of paras) {
      if (p.marker) {
        push();
        continue;
      }
      const t = p.text.trim();
      if (p.hidden) {
        if (lines.length) push(); // a new label begins a new slide even without a marker
        if (t && !/^(more)?slide\d*label$/i.test(t)) label = label ? `${label} ${t}` : t;
        continue;
      }
      if (p.text.length || lines.length) lines.push(...p.text.split('\n'));
    }
    push();
    return slides;
  }

  // plain RTF: blank-line separated blocks, optional label on first line
  const text = paras.map((p) => p.text).join('\n');
  for (const block of text.split(/\n *?\n[\n ]*/)) {
    let lines = block
      .split('\n')
      .map((l) => l.replace(/\s+$/g, ''))
      .filter((l) => l.length);
    if (!lines.length) continue;
    let label: string | undefined;
    if (LABEL_RE.test(lines[0].trim())) {
      label = lines[0].trim();
      lines = lines.slice(1);
    }
    slides.push({ label, lines, text: lines.join('\n') });
  }
  return slides;
}

/* ------------------------- helpers ------------------------- */
const CP1252_HI: Record<number, number> = {
  0x80: 0x20ac,
  0x82: 0x201a,
  0x83: 0x0192,
  0x84: 0x201e,
  0x85: 0x2026,
  0x86: 0x2020,
  0x87: 0x2021,
  0x88: 0x02c6,
  0x89: 0x2030,
  0x8a: 0x0160,
  0x8b: 0x2039,
  0x8c: 0x0152,
  0x8e: 0x017d,
  0x91: 0x2018,
  0x92: 0x2019,
  0x93: 0x201c,
  0x94: 0x201d,
  0x95: 0x2022,
  0x96: 0x2013,
  0x97: 0x2014,
  0x98: 0x02dc,
  0x99: 0x2122,
  0x9a: 0x0161,
  0x9b: 0x203a,
  0x9c: 0x0153,
  0x9e: 0x017e,
  0x9f: 0x0178,
};
const CP1252 = (b: number) => String.fromCharCode(CP1252_HI[b] ?? b);

function decodeWords(v: unknown): string {
  if (v == null) return '';
  if (v instanceof Uint8Array) return Buffer.from(v).toString('latin1');
  return String(v);
}

type Row = Record<string, unknown>;
function rows(db: Database, sql: string): Row[] {
  const res = db.exec(sql);
  if (!res[0]) return [];
  const { columns, values } = res[0];
  return values.map((v) => Object.fromEntries(columns.map((c, i) => [c, v[i]])));
}

const str = (v: unknown) => (v == null ? '' : String(v));
