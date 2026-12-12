import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';

export interface ParsedBibleVerse {
  verse: number;
  text: string;
}

export interface ParsedImportedBible {
  code: string;
  name: string;
  sourceFile: string;
  importedAt: string;
  verseCount: number;
  method?: string;
  books: Record<number, Record<number, ParsedBibleVerse[]>>;
}

export interface BibleFileDiagnostics {
  fileName: string;
  sizeBytes: number;
  headerHex: string;
  headerAscii: string;
  entropy: number;
  detectedType: string;
  attemptedMethods: string[];
}

export interface BibleDecryptOptions {
  fileName: string;
  passphrase?: string;
  cipherMode?: 'auto' | 'aes-256-cbc' | 'aes-128-cbc' | 'rc4' | 'xor' | 'zlib-scan';
}

export interface BibleImportResult {
  bible?: ParsedImportedBible;
  error?: string;
  diagnostics: BibleFileDiagnostics;
}

export const BIBLE_BOOK_NAMES = [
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

const BOOK_ALIASES: Record<number, string[]> = {
  1: ['genesis', 'gen', 'ge', 'gn', '1mose'],
  2: ['exodus', 'exod', 'exo', 'ex', '2mose'],
  3: ['leviticus', 'lev', 'le', 'lv', '3mose'],
  4: ['numbers', 'num', 'numb', 'nu', 'nm', 'nb', '4mose'],
  5: ['deuteronomy', 'deut', 'deu', 'dt', 'de', '5mose'],
  6: ['joshua', 'josh', 'jos', 'jsh'],
  7: ['judges', 'judg', 'jdg', 'jdgs', 'jg'],
  8: ['ruth', 'rth', 'ru', 'rut'],
  9: ['1 samuel', '1sam', '1sa', '1sm', '1s', 'i samuel', 'i sam', 'first samuel'],
  10: ['2 samuel', '2sam', '2sa', '2sm', '2s', 'ii samuel', 'ii sam', 'second samuel'],
  11: ['1 kings', '1kgs', '1ki', '1king', '1kg', '1k', 'i kings', 'i kgs', 'first kings'],
  12: ['2 kings', '2kgs', '2ki', '2king', '2kg', '2k', 'ii kings', 'ii kgs', 'second kings'],
  13: ['1 chronicles', '1chr', '1ch', '1chron', 'i chronicles', 'i chr', 'first chronicles'],
  14: ['2 chronicles', '2chr', '2ch', '2chron', 'ii chronicles', 'ii chr', 'second chronicles'],
  15: ['ezra', 'ezr', 'ez'],
  16: ['nehemiah', 'neh', 'ne'],
  17: ['esther', 'esth', 'est', 'es'],
  18: ['job', 'jb'],
  19: ['psalms', 'psalm', 'psa', 'ps', 'pss', 'pslm', 'psm'],
  20: ['proverbs', 'prov', 'pro', 'prv', 'pr'],
  21: ['ecclesiastes', 'eccl', 'ecc', 'eccles', 'ec', 'qoh'],
  22: ['song of solomon', 'song of songs', 'song', 'sos', 'so', 'cant', 'canticles', 'sng'],
  23: ['isaiah', 'isa', 'is'],
  24: ['jeremiah', 'jer', 'je', 'jr'],
  25: ['lamentations', 'lam', 'la'],
  26: ['ezekiel', 'ezek', 'eze', 'ezk'],
  27: ['daniel', 'dan', 'da', 'dn'],
  28: ['hosea', 'hos', 'ho'],
  29: ['joel', 'joe', 'jl', 'jol'],
  30: ['amos', 'amo', 'am'],
  31: ['obadiah', 'obad', 'oba', 'ob'],
  32: ['jonah', 'jon', 'jnh'],
  33: ['micah', 'mic', 'mi'],
  34: ['nahum', 'nah', 'na', 'nam'],
  35: ['habakkuk', 'hab', 'hb'],
  36: ['zephaniah', 'zeph', 'zep', 'zp'],
  37: ['haggai', 'hag', 'hg'],
  38: ['zechariah', 'zech', 'zec', 'zc'],
  39: ['malachi', 'mal', 'ml'],
  40: ['matthew', 'matt', 'mat', 'mt'],
  41: ['mark', 'mrk', 'mar', 'mk', 'mr'],
  42: ['luke', 'luk', 'lk'],
  43: ['john', 'joh', 'jhn', 'jn'],
  44: ['acts', 'act', 'ac'],
  45: ['romans', 'rom', 'ro', 'rm'],
  46: ['1 corinthians', '1cor', '1co', 'i corinthians', 'i cor', 'first corinthians'],
  47: ['2 corinthians', '2cor', '2co', 'ii corinthians', 'ii cor', 'second corinthians'],
  48: ['galatians', 'gal', 'ga'],
  49: ['ephesians', 'eph', 'ep'],
  50: ['philippians', 'phil', 'php', 'pp'],
  51: ['colossians', 'col', 'co'],
  52: ['1 thessalonians', '1thess', '1thes', '1th', 'i thessalonians', 'i thess'],
  53: ['2 thessalonians', '2thess', '2thes', '2th', 'ii thessalonians', 'ii thess'],
  54: ['1 timothy', '1tim', '1ti', '1tm', 'i timothy', 'i tim'],
  55: ['2 timothy', '2tim', '2ti', '2tm', 'ii timothy', 'ii tim'],
  56: ['titus', 'tit', 'ti'],
  57: ['philemon', 'phlm', 'phm', 'pm'],
  58: ['hebrews', 'heb', 'he'],
  59: ['james', 'jas', 'jam', 'jm'],
  60: ['1 peter', '1pet', '1pe', '1pt', '1p', 'i peter', 'i pet'],
  61: ['2 peter', '2pet', '2pe', '2pt', '2p', 'ii peter', 'ii pet'],
  62: ['1 john', '1jn', '1jo', '1joh', '1jhn', 'i john', 'i jn'],
  63: ['2 john', '2jn', '2jo', '2joh', '2jhn', 'ii john', 'ii jn'],
  64: ['3 john', '3jn', '3jo', '3joh', '3jhn', 'iii john', 'iii jn'],
  65: ['jude', 'jud', 'jd'],
  66: ['revelation', 'revelations', 'rev', 're', 'rv', 'apoc'],
};

// Official MyBible SQLite book_number -> canonical 1..66 mapping
const MYBIBLE_BOOK_MAP: Record<number, number> = {
  10: 1, 20: 2, 30: 3, 40: 4, 50: 5, 60: 6, 70: 7, 80: 8, 90: 9, 100: 10,
  110: 11, 120: 12, 130: 13, 140: 14, 150: 15, 160: 16, 190: 17, 220: 18,
  230: 19, 240: 20, 250: 21, 260: 22, 290: 23, 300: 24, 310: 25, 330: 26,
  340: 27, 350: 28, 360: 29, 370: 30, 380: 31, 390: 32, 400: 33, 410: 34,
  420: 35, 430: 36, 440: 37, 450: 38, 460: 39,
  470: 40, 480: 41, 490: 42, 500: 43, 510: 44, 520: 45, 530: 46, 540: 47,
  550: 48, 560: 49, 570: 50, 580: 51, 590: 52, 600: 53, 610: 54, 620: 55,
  630: 56, 640: 57, 650: 58, 660: 59, 670: 60, 680: 61, 690: 62, 700: 63,
  710: 64, 720: 65, 730: 66,
};

// Canonical KJV chapter verse counts (total = 31,102 verses; OT = 23,145; NT = 7,957)
const KJV_CHAPTER_VERSE_COUNTS: number[][] = [
  [31,25,24,26,32,22,24,22,29,32,32,20,18,24,21,16,27,33,38,18,34,24,20,67,34,35,46,22,35,43,55,32,20,31,29,43,36,30,23,23,57,38,34,34,28,34,31,22,33,26],
  [22,25,22,31,23,30,25,32,35,29,10,51,22,31,27,36,16,27,25,26,36,31,33,18,40,37,21,43,46,38,18,35,23,35,35,38,29,31,43,38],
  [17,16,17,35,19,30,38,36,24,20,47,8,59,57,33,34,16,30,37,27,24,33,44,23,55,46,34],
  [54,34,51,49,31,27,89,26,23,36,35,16,33,45,41,50,13,32,22,29,35,41,30,25,18,65,23,31,40,16,54,42,56,29,34,13],
  [46,37,29,49,33,25,26,20,29,22,32,32,18,29,23,22,20,22,21,20,23,30,25,22,19,19,26,68,29,20,30,52,29,12],
  [18,24,17,24,15,27,26,35,27,43,23,24,33,15,63,10,18,28,51,9,45,34,16,33],
  [36,23,31,24,31,40,25,35,57,18,40,15,25,20,20,31,13,31,30,48,25],
  [22,23,18,22],
  [28,36,21,22,12,21,17,22,27,27,15,25,23,52,35,23,58,30,24,42,15,23,29,22,44,25,12,25,11,31,13],
  [27,32,39,12,25,23,29,18,13,19,27,31,39,33,37,23,29,33,43,26,22,51,39,25],
  [53,46,28,34,18,38,51,66,28,29,43,33,34,31,34,34,24,46,21,43,29,53],
  [18,25,27,44,27,33,20,29,37,36,21,21,25,29,38,20,41,37,37,21,26,20,37,20,30],
  [54,55,24,43,26,81,40,40,44,14,47,40,14,17,29,43,27,17,19,8,30,19,32,31,31,32,34,21,30],
  [17,18,17,22,14,42,22,18,31,19,23,16,22,15,19,14,19,34,11,37,20,12,21,27,28,23,9,27,36,27,21,33,25,33,27,23],
  [11,70,13,24,17,22,28,36,15,44],
  [11,20,32,23,19,19,73,18,38,39,36,47,31],
  [22,23,15,17,14,14,10,17,32,3],
  [22,13,26,21,27,30,21,22,35,22,20,25,28,22,35,22,16,21,29,29,34,30,17,25,6,14,23,28,25,31,40,22,33,37,16,33,24,41,30,24,34,17],
  [6,12,8,8,12,10,17,9,20,18,7,8,6,7,5,11,15,50,14,9,13,31,6,10,22,12,14,9,11,12,24,11,22,22,28,12,40,22,13,17,13,11,5,26,17,11,9,14,20,23,19,9,6,7,23,13,11,11,17,12,8,12,11,10,13,20,7,35,36,5,24,20,28,23,10,12,20,72,13,19,16,8,18,12,13,17,7,18,52,17,16,15,5,23,11,13,12,9,9,5,8,28,22,35,45,48,43,13,31,7,10,10,9,8,18,19,2,29,176,7,8,9,4,8,5,6,5,6,8,8,3,18,3,3,21,26,9,8,24,13,10,7,12,15,21,10,20,14,9,6],
  [33,22,35,27,23,35,27,36,18,32,31,28,25,35,33,33,28,24,29,30,31,29,35,34,28,28,27,28,27,33,31],
  [18,26,22,16,20,12,29,17,18,20,10,14],
  [17,17,11,16,16,13,13,14],
  [31,22,26,6,30,13,25,22,21,34,16,6,22,32,9,14,14,7,25,6,17,25,18,23,12,21,13,29,24,33,9,20,24,17,10,22,38,22,8,31,29,25,28,28,25,13,15,22,26,11,23,15,12,17,13,12,21,14,21,22,11,12,19,12,25,24],
  [19,37,25,31,31,30,34,22,26,25,23,17,27,22,21,21,27,23,15,18,14,30,40,10,38,24,22,17,32,24,40,44,26,22,19,32,21,28,18,16,18,22,13,30,5,28,7,47,39,46,64,34],
  [22,22,66,22,22],
  [28,10,27,17,17,14,27,18,11,22,25,28,23,23,8,63,24,32,14,49,32,31,49,27,17,21,36,26,21,26,18,32,33,31,15,38,28,23,29,49,26,20,27,31,25,24,23,35],
  [21,49,30,37,31,28,28,27,27,21,45,13],
  [11,23,5,19,15,11,16,14,17,15,12,14,16,9],
  [20,32,21],
  [15,16,15,13,27,14,17,14,15],
  [21],
  [17,10,10,11],
  [16,13,12,13,15,16,20],
  [15,13,19],
  [17,20,19],
  [18,15,20],
  [15,23],
  [21,13,10,14,11,15,14,23,17,12,17,14,9,21],
  [14,17,18,6],
  // NT (40..66)
  [25,23,17,25,48,34,29,34,38,42,30,50,58,36,39,28,27,35,30,34,46,46,39,51,46,75,66,20],
  [45,28,35,41,43,56,37,38,50,52,33,44,37,72,47,20],
  [80,52,38,44,39,49,50,56,62,42,54,59,35,35,32,31,37,43,48,47,38,71,56,53],
  [51,25,36,54,47,71,53,59,41,42,57,50,38,31,27,33,26,40,42,31,25],
  [26,47,26,37,42,15,60,40,43,48,30,25,52,28,41,40,34,28,41,38,40,30,35,27,27,32,44,31],
  [32,29,31,25,21,23,25,39,33,21,36,21,14,23,33,27],
  [31,16,23,21,13,20,40,13,27,33,34,31,13,40,58,24],
  [24,17,18,18,21,18,16,24,15,18,33,21,14],
  [24,21,29,31,26,18],
  [23,22,21,32,33,24],
  [30,30,21,23],
  [29,23,25,18],
  [10,20,13,18,28],
  [12,17,18],
  [20,15,16,16,25,21],
  [18,26,17,22],
  [16,15,15],
  [25],
  [14,18,19,16,14,20,28,13,28,39,40,29,25],
  [27,26,18,17,20],
  [25,25,22,19,14],
  [21,22,18],
  [10,29,24,21,21],
  [13],
  [14],
  [25],
  [20,29,22,11,14,17,17,13,21,11,19,17,18,20,8,21,18,24,21,15,27,21],
];

const ALL_KJV_REFS: Array<[number, number, number]> = [];
for (let b = 0; b < KJV_CHAPTER_VERSE_COUNTS.length; b++) {
  const chs = KJV_CHAPTER_VERSE_COUNTS[b];
  for (let c = 0; c < chs.length; c++) {
    for (let v = 1; v <= chs[c]; v++) {
      ALL_KJV_REFS.push([b + 1, c + 1, v]);
    }
  }
}

export function resolveBookIdServer(raw: string | number | unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw)) {
    if (raw >= 1 && raw <= 66) return raw;
    if (MYBIBLE_BOOK_MAP[raw]) return MYBIBLE_BOOK_MAP[raw];
    return null;
  }
  const str = String(raw ?? '').trim();
  if (!str) return null;
  if (/^\d+$/.test(str)) {
    const n = parseInt(str, 10);
    if (n >= 1 && n <= 66) return n;
    if (MYBIBLE_BOOK_MAP[n]) return MYBIBLE_BOOK_MAP[n];
    return null;
  }

  const lower = str.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
  const compact = lower.replace(/\s+/g, '');

  for (let id = 1; id <= 66; id++) {
    const name = BIBLE_BOOK_NAMES[id].toLowerCase();
    if (name === lower || name.replace(/\s+/g, '') === compact) return id;
    const aliases = BOOK_ALIASES[id] || [];
    for (const alias of aliases) {
      if (alias === lower || alias.replace(/\s+/g, '') === compact) return id;
    }
  }
  if (compact.length >= 3) {
    for (let id = 1; id <= 66; id++) {
      const nameCompact = BIBLE_BOOK_NAMES[id].toLowerCase().replace(/\s+/g, '');
      if (nameCompact.startsWith(compact)) return id;
    }
  }
  return null;
}

export function stripRtfIfNeeded(raw: string): string {
  if (!raw.includes('{\\rtf') && !raw.includes('\\par') && !raw.includes("\\'")) {
    return raw;
  }
  let s = raw;
  // Remove RTF header groups like {\fonttbl ...}, {\colortbl ...}, {\stylesheet ...}, {\info ...}
  s = s.replace(/\{\\\*?(?:fonttbl|colortbl|stylesheet|info|pict|header|footer|object)[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gi, ' ');
  // Decode RTF unicode escapes \uNNNN?
  s = s.replace(/\\u(-?\d+)\??/g, (_m, numStr) => {
    let code = parseInt(numStr, 10);
    if (code < 0) code += 65536;
    return String.fromCharCode(code);
  });
  // Decode RTF hex bytes \'xx (Windows-1252)
  s = s.replace(/\\'([0-9a-fA-F]{2})/g, (_m, hex) => {
    const byte = parseInt(hex, 16);
    if (byte === 0x91 || byte === 0x92) return "'";
    if (byte === 0x93 || byte === 0x94) return '"';
    if (byte === 0x96 || byte === 0x97) return '—';
    return String.fromCharCode(byte);
  });
  s = s.replace(/\\(?:par|line)\b\s?/gi, '\n');
  s = s.replace(/\\tab\b\s?/gi, ' ');
  s = s.replace(/\\[a-z]+-?\d*\s?/gi, '');
  s = s.replace(/[{}]/g, '');
  return s;
}

export function cleanVerseTextServer(raw: string): string {
  const unRtf = stripRtfIfNeeded(raw);
  return unRtf
    .replace(/<S>[^<]*<\/S>/gi, '')
    .replace(/<RF>[\s\S]*?<Rf>/gi, '')
    .replace(/<note[\s\S]*?<\/note>/gi, '')
    .replace(/<sup[^>]*>[^<]*<\/sup>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function addVerseToBooks(
  books: Record<number, Record<number, ParsedBibleVerse[]>>,
  bookId: number,
  chapter: number,
  verse: number,
  text: string
): boolean {
  const cleaned = cleanVerseTextServer(text);
  if (!cleaned || bookId < 1 || bookId > 66 || chapter < 1 || chapter > 150 || verse < 1 || verse > 200) {
    return false;
  }
  if (!books[bookId]) books[bookId] = {};
  if (!books[bookId][chapter]) books[bookId][chapter] = [];
  const list = books[bookId][chapter];
  const existing = list.find((v) => v.verse === verse);
  if (existing) {
    existing.text = cleaned;
    return false;
  }
  list.push({ verse, text: cleaned });
  return true;
}

function finalizeBible(
  books: Record<number, Record<number, ParsedBibleVerse[]>>,
  fileName: string,
  method: string,
  detectedName?: string
): ParsedImportedBible | null {
  let verseCount = 0;
  for (const bKey of Object.keys(books)) {
    const chMap = books[Number(bKey)];
    for (const cKey of Object.keys(chMap)) {
      chMap[Number(cKey)].sort((a, b) => a.verse - b.verse);
      verseCount += chMap[Number(cKey)].length;
    }
  }
  if (verseCount < 3) return null;

  const base = fileName.replace(/\.[^.]+$/, '').trim() || 'CUSTOM';
  const name = (detectedName || base).trim();
  const tokens = base.replace(/[^a-zA-Z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  let code =
    tokens.length === 1 && tokens[0].length <= 8
      ? tokens[0].toUpperCase()
      : tokens.map((t) => t[0]).join('').toUpperCase().slice(0, 6);
  if (code.length < 2) {
    code = base.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'IMP';
  }

  return {
    code,
    name,
    sourceFile: fileName,
    importedAt: new Date().toISOString(),
    verseCount,
    method,
    books,
  };
}

function computeEntropy(buf: Buffer): number {
  const sampleLen = Math.min(buf.length, 65536);
  if (sampleLen === 0) return 0;
  const counts = new Uint32Array(256);
  for (let i = 0; i < sampleLen; i++) counts[buf[i]]++;
  let entropy = 0;
  for (let i = 0; i < 256; i++) {
    if (counts[i] === 0) continue;
    const p = counts[i] / sampleLen;
    entropy -= p * Math.log2(p);
  }
  return Number(entropy.toFixed(2));
}

function detectBufferKind(buf: Buffer): string {
  if (buf.length >= 15 && buf.subarray(0, 15).toString('ascii') === 'SQLite format 3') {
    return 'SQLite 3 Database';
  }
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
    return 'ZIP Archive';
  }
  if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
    return 'GZIP Compressed';
  }
  if (
    buf.length >= 2 &&
    buf[0] === 0x78 &&
    (buf[1] === 0x01 || buf[1] === 0x5e || buf[1] === 0x9c || buf[1] === 0xda)
  ) {
    return 'Zlib Compressed Stream';
  }
  const head = buf.subarray(0, Math.min(buf.length, 64)).toString('latin1');
  if (head.startsWith('Salted__')) return 'OpenSSL Encrypted (Salted__)';
  if (head.includes('<?xml') || head.includes('<XMLBIBLE') || head.includes('<bible')) return 'XML Text';
  if (head.trimStart().startsWith('{') || head.trimStart().startsWith('[')) return 'JSON Text';
  const entropy = computeEntropy(buf);
  if (entropy > 7.4) return 'Encrypted or Compressed Binary (High Entropy)';
  return 'Binary / Custom Text';
}

function decodeSmartText(buf: Buffer): string {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString('utf16le');
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.allocUnsafe(buf.length - 2);
    for (let i = 2; i + 1 < buf.length; i += 2) {
      swapped[i - 2] = buf[i + 1];
      swapped[i - 1] = buf[i];
    }
    return swapped.toString('utf16le');
  }
  // Heuristic BOM-less UTF-16LE detection
  const samplePairs = Math.min(512, Math.floor(buf.length / 2));
  if (samplePairs > 32) {
    let oddZeros = 0;
    let evenPrintable = 0;
    for (let i = 0; i < samplePairs; i++) {
      if (buf[i * 2 + 1] === 0) oddZeros++;
      if (buf[i * 2] >= 0x20 && buf[i * 2] <= 0x7e) evenPrintable++;
    }
    if (oddZeros / samplePairs > 0.65 && evenPrintable / samplePairs > 0.55) {
      return buf.toString('utf16le');
    }
  }
  const utf8 = buf.toString('utf8');
  const replacementCount = (utf8.slice(0, 8192).match(/\uFFFD/g) || []).length;
  if (replacementCount > 40) {
    return buf.toString('latin1');
  }
  return utf8;
}

function extractZipEntries(buf: Buffer): Array<{ name: string; data: Buffer }> {
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return [];

  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  let pos = cdOffset;
  const cdEnd = Math.min(buf.length, cdOffset + cdSize);
  const entries: Array<{ name: string; data: Buffer }> = [];

  while (pos + 46 <= cdEnd && entries.length < 100) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const compression = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);
    const entryName = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');

    if (
      !entryName.endsWith('/') &&
      localHeaderOffset + 30 <= buf.length &&
      buf.readUInt32LE(localHeaderOffset) === 0x04034b50
    ) {
      const lNameLen = buf.readUInt16LE(localHeaderOffset + 26);
      const lExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
      const compressed = buf.subarray(dataStart, Math.min(buf.length, dataStart + compSize));
      try {
        if (compression === 0) {
          entries.push({ name: entryName, data: compressed });
        } else if (compression === 8) {
          entries.push({ name: entryName, data: zlib.inflateRawSync(compressed) });
        }
      } catch {
        // skip corrupted entry
      }
    }

    pos += 46 + nameLen + extraLen + commentLen;
  }

  return entries.sort((a, b) => b.data.length - a.data.length);
}

function carveEmbeddedZlibStreams(buf: Buffer): Buffer | null {
  const chunks: Buffer[] = [];
  let totalInflated = 0;
  const maxTotal = 24 * 1024 * 1024;

  for (let i = 0; i < buf.length - 6 && totalInflated < maxTotal; i++) {
    if (buf[i] !== 0x78) continue;
    const flg = buf[i + 1];
    if (flg !== 0x01 && flg !== 0x5e && flg !== 0x9c && flg !== 0xda) continue;
    // Check zlib header checksum: (CMF * 256 + FLG) % 31 === 0
    if (((buf[i] << 8) + flg) % 31 !== 0) continue;

    try {
      const inflated = zlib.inflateSync(buf.subarray(i, Math.min(buf.length, i + 4 * 1024 * 1024)));
      if (inflated.length >= 24) {
        chunks.push(inflated);
        chunks.push(Buffer.from('\n'));
        totalInflated += inflated.length;
        i += 8;
      }
    } catch {
      // Not a valid zlib stream at this offset
    }
  }

  return chunks.length > 0 ? Buffer.concat(chunks) : null;
}

function parseXmlTextServer(xmlText: string, fileName: string, method: string): ParsedImportedBible | null {
  const books: Record<number, Record<number, ParsedBibleVerse[]>> = {};

  const nameMatch =
    /(?:biblename|title|name)\s*=\s*"([^"]{2,80})"/i.exec(xmlText.slice(0, 2000)) ||
    /<title[^>]*>([^<]{2,80})<\/title>/i.exec(xmlText.slice(0, 3000));
  const detectedName = nameMatch ? nameMatch[1].trim() : undefined;

  // 1. OSIS milestone format: <verse sID="Gen.1.1" .../> text <verse eID="Gen.1.1"/>
  if (/sID\s*=\s*["'][A-Za-z0-9]+\.\d+\.\d+["']/i.test(xmlText)) {
    const milestoneRe =
      /<verse\b[^>]*\bsID\s*=\s*["']([^"']+)["'][^>]*\/?>([\s\S]*?)(?=<verse\b[^>]*\b(?:eID|sID)\s*=|<\/chapter>|<\/div>)/gi;
    let m: RegExpExecArray | null;
    while ((m = milestoneRe.exec(xmlText)) !== null) {
      const parts = m[1].split(/[.:]/);
      if (parts.length >= 3) {
        const bId = resolveBookIdServer(parts[0]);
        const ch = parseInt(parts[1], 10);
        const vs = parseInt(parts[2], 10);
        if (bId && Number.isFinite(ch) && Number.isFinite(vs)) {
          addVerseToBooks(books, bId, ch, vs, m[2]);
        }
      }
    }
    const res = finalizeBible(books, fileName, `${method} (OSIS Milestones)`, detectedName);
    if (res) return res;
  }

  // 2. Hierarchical tags: Zefania (<BIBLEBOOK><CHAPTER><VERS>), OpenSong/EasySlides (<b><c><v>), Beblia (<book><chapter><verse>)
  const bookTagRe =
    /<(BIBLEBOOK|book|b|div)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  let bMatch: RegExpExecArray | null;
  let bAutoIdx = 0;

  while ((bMatch = bookTagRe.exec(xmlText)) !== null) {
    const tag = bMatch[1].toLowerCase();
    const attrs = bMatch[2];
    const body = bMatch[3];
    if (tag === 'div' && !/type\s*=\s*["']book["']/i.test(attrs)) continue;
    if (tag === 'b' && !/\b(?:n|name|id|number|bnumber|bname)\s*=/i.test(attrs)) continue;

    bAutoIdx++;
    const rawBook =
      /\b(?:bnumber|number|bname|name|osisID|n|id|short)\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1] ||
      String(bAutoIdx);
    const bookId = resolveBookIdServer(rawBook);
    if (!bookId) continue;

    const chTagRe = /<(CHAPTER|chapter|chap|c)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    let cMatch: RegExpExecArray | null;
    let cAutoIdx = 0;

    while ((cMatch = chTagRe.exec(body)) !== null) {
      cAutoIdx++;
      const cAttrs = cMatch[2];
      const cBody = cMatch[3];
      const rawCh =
        /\b(?:cnumber|number|osisID|n|id)\s*=\s*["']([^"']+)["']/i.exec(cAttrs)?.[1] ||
        String(cAutoIdx);
      const chNumMatch = /(\d+)$/.exec(rawCh.trim());
      const chNum = chNumMatch ? parseInt(chNumMatch[1], 10) : cAutoIdx;

      const vTagRe = /<(VERS|verse|ver|v)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
      let vMatch: RegExpExecArray | null;
      let vAutoIdx = 0;
      while ((vMatch = vTagRe.exec(cBody)) !== null) {
        vAutoIdx++;
        const vAttrs = vMatch[2];
        const rawV =
          /\b(?:vnumber|number|osisID|n|id)\s*=\s*["']([^"']+)["']/i.exec(vAttrs)?.[1] ||
          String(vAutoIdx);
        const vNumMatch = /(\d+)$/.exec(rawV.trim());
        const vNum = vNumMatch ? parseInt(vNumMatch[1], 10) : vAutoIdx;
        addVerseToBooks(books, bookId, chNum, vNum, vMatch[3]);
      }
    }
  }

  let result = finalizeBible(books, fileName, `${method} (XML)`, detectedName);
  if (result) return result;

  // 3. Flat verse tags with osisID or id="Gen.1.1"
  const flatRe = /<(?:VERS|verse|v)\b[^>]*\b(?:osisID|id|ref)\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:VERS|verse|v)>/gi;
  let fMatch: RegExpExecArray | null;
  while ((fMatch = flatRe.exec(xmlText)) !== null) {
    const parts = fMatch[1].split(/[.:]/);
    if (parts.length >= 3) {
      const bId = resolveBookIdServer(parts[0]);
      const ch = parseInt(parts[1], 10);
      const vs = parseInt(parts[2], 10);
      if (bId && Number.isFinite(ch) && Number.isFinite(vs)) {
        addVerseToBooks(books, bId, ch, vs, fMatch[2]);
      }
    }
  }

  result = finalizeBible(books, fileName, `${method} (Flat XML)`, detectedName);
  return result;
}

function parseJsonTextServer(rawText: string, fileName: string, method: string): ParsedImportedBible | null {
  try {
    const data = JSON.parse(rawText) as unknown;
    const books: Record<number, Record<number, ParsedBibleVerse[]>> = {};

    if (Array.isArray(data)) {
      for (let i = 0; i < data.length; i++) {
        const entry = data[i] as Record<string, unknown>;
        if (!entry || typeof entry !== 'object') continue;
        if (('verse' in entry || 'v' in entry) && ('text' in entry || 't' in entry)) {
          const bId = resolveBookIdServer(
            entry.book ?? entry.book_id ?? entry.book_number ?? entry.b
          );
          const ch = Number(entry.chapter ?? entry.c);
          const vs = Number(entry.verse ?? entry.v);
          const txt = String(entry.text ?? entry.t ?? '');
          if (bId && Number.isFinite(ch) && Number.isFinite(vs)) {
            addVerseToBooks(books, bId, ch, vs, txt);
          }
        } else if (Array.isArray(entry.chapters)) {
          const bId = resolveBookIdServer(entry.name ?? entry.abbrev ?? entry.book ?? i + 1);
          if (!bId) continue;
          (entry.chapters as unknown[]).forEach((chArr, cIdx) => {
            if (Array.isArray(chArr)) {
              chArr.forEach((vText, vIdx) => {
                if (typeof vText === 'string') {
                  addVerseToBooks(books, bId, cIdx + 1, vIdx + 1, vText);
                }
              });
            }
          });
        }
      }
    } else if (data && typeof data === 'object') {
      const obj = data as Record<string, unknown>;
      const list = Array.isArray(obj.verses)
        ? (obj.verses as Record<string, unknown>[])
        : Array.isArray(obj.Books)
        ? null
        : null;

      if (list) {
        for (const v of list) {
          const bId = resolveBookIdServer(v.book ?? v.book_name ?? v.book_id ?? v.b);
          const ch = Number(v.chapter ?? v.c);
          const vs = Number(v.verse ?? v.v);
          const txt = String(v.text ?? v.t ?? '');
          if (bId && Number.isFinite(ch) && Number.isFinite(vs)) {
            addVerseToBooks(books, bId, ch, vs, txt);
          }
        }
      } else if (Array.isArray(obj.Books)) {
        // VideoPsalm JSON format: { Books: [{ Chapters: [{ Verses: [{ Text: "..." }] }] }] }
        (obj.Books as Array<{ Name?: string; Chapters?: Array<{ Verses?: Array<{ Text?: string; ID?: number }> }> }>).forEach(
          (bk, bIdx) => {
            const bId = resolveBookIdServer(bk.Name || bIdx + 1);
            if (!bId || !Array.isArray(bk.Chapters)) return;
            bk.Chapters.forEach((chObj, cIdx) => {
              if (!Array.isArray(chObj.Verses)) return;
              chObj.Verses.forEach((vObj, vIdx) => {
                if (typeof vObj.Text === 'string') {
                  addVerseToBooks(books, bId, cIdx + 1, vObj.ID || vIdx + 1, vObj.Text);
                }
              });
            });
          }
        );
      } else {
        for (const [bookKey, chObj] of Object.entries(obj)) {
          const bId = resolveBookIdServer(bookKey);
          if (!bId || !chObj || typeof chObj !== 'object') continue;
          for (const [chKey, vObj] of Object.entries(chObj as Record<string, unknown>)) {
            const ch = parseInt(chKey, 10);
            if (!Number.isFinite(ch) || !vObj || typeof vObj !== 'object') continue;
            for (const [vKey, vVal] of Object.entries(vObj as Record<string, unknown>)) {
              const vs = parseInt(vKey, 10);
              if (Number.isFinite(vs) && typeof vVal === 'string') {
                addVerseToBooks(books, bId, ch, vs, vVal);
              }
            }
          }
        }
      }
    }

    return finalizeBible(books, fileName, `${method} (JSON)`);
  } catch {
    return null;
  }
}

function parseLineBasedTextServer(rawText: string, fileName: string, method: string): ParsedImportedBible | null {
  const books: Record<number, Record<number, ParsedBibleVerse[]>> = {};
  const lines = stripRtfIfNeeded(rawText)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n');

  let currentBookId: number | null = null;
  let currentChapter: number | null = null;
  let pendingImpRef: { bookId: number; chapter: number; verse: number } | null = null;

  const refLineRe =
    /^([1-3]?\s?[A-Za-z][A-Za-z\s.]{1,22}?)\s+(\d{1,3})\s*[:.]\s*(\d{1,3})\s*[\t\-|:]?\s+(.+)$/;
  const numRefRe = /^(\d{1,3})\s*[:|,\t]\s*(\d{1,3})\s*[:|,\t]\s*(\d{1,3})\s*[:|,\t\-]?\s+(.+)$/;
  const csvQuotedRe = /^"?(\d{1,3}|[1-3]?\s?[A-Za-z][A-Za-z\s.]{1,20})"?\s*[,|\t]\s*"?(\d{1,3})"?\s*[,|\t]\s*"?(\d{1,3})"?\s*[,|\t]\s*"?(.+?)"?$/;
  const impHeaderRe = /^\$\$\$\s*([1-3]?\s?[A-Za-z][A-Za-z\s.]{1,22}?)\s+(\d{1,3})\s*[:.]\s*(\d{1,3})\s*$/;
  const bracketRefRe = /^\[([1-3]?\s?[A-Za-z][A-Za-z\s.]{1,22}?)\s+(\d{1,3})\s*[:.]\s*(\d{1,3})\]\s*(.*)$/;
  const bookHeaderRe = /^(?:===\s*)?([1-3]?\s?[A-Za-z][A-Za-z\s]+?)(?:\s+(?:Chapter|Ch\.?)\s+(\d+))?(?:\s*===)?$/i;
  const verseOnlyRe = /^(\d{1,3})[\s.\t:]+(.+)$/;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;

    // Sword IMP format: $$$Genesis 1:1 followed by text on next line
    const mImp = impHeaderRe.exec(line);
    if (mImp) {
      const bId = resolveBookIdServer(mImp[1]);
      const ch = parseInt(mImp[2], 10);
      const vs = parseInt(mImp[3], 10);
      pendingImpRef = bId ? { bookId: bId, chapter: ch, verse: vs } : null;
      continue;
    }
    if (pendingImpRef) {
      addVerseToBooks(books, pendingImpRef.bookId, pendingImpRef.chapter, pendingImpRef.verse, line);
      pendingImpRef = null;
      continue;
    }

    const mBracket = bracketRefRe.exec(line);
    if (mBracket) {
      const bId = resolveBookIdServer(mBracket[1]);
      const ch = parseInt(mBracket[2], 10);
      const vs = parseInt(mBracket[3], 10);
      if (bId && mBracket[4].trim()) {
        addVerseToBooks(books, bId, ch, vs, mBracket[4]);
      } else if (bId) {
        pendingImpRef = { bookId: bId, chapter: ch, verse: vs };
      }
      continue;
    }

    const mRef = refLineRe.exec(line);
    if (mRef) {
      const bId = resolveBookIdServer(mRef[1]);
      const ch = parseInt(mRef[2], 10);
      const vs = parseInt(mRef[3], 10);
      if (bId && Number.isFinite(ch) && Number.isFinite(vs)) {
        currentBookId = bId;
        currentChapter = ch;
        addVerseToBooks(books, bId, ch, vs, mRef[4]);
        continue;
      }
    }

    const mNum = numRefRe.exec(line);
    if (mNum) {
      const bId = resolveBookIdServer(parseInt(mNum[1], 10));
      const ch = parseInt(mNum[2], 10);
      const vs = parseInt(mNum[3], 10);
      if (bId && Number.isFinite(ch) && Number.isFinite(vs)) {
        addVerseToBooks(books, bId, ch, vs, mNum[4]);
        continue;
      }
    }

    const mCsv = csvQuotedRe.exec(line);
    if (mCsv) {
      const bId = resolveBookIdServer(mCsv[1]);
      const ch = parseInt(mCsv[2], 10);
      const vs = parseInt(mCsv[3], 10);
      if (bId && Number.isFinite(ch) && Number.isFinite(vs)) {
        addVerseToBooks(books, bId, ch, vs, mCsv[4]);
        continue;
      }
    }

    const mBook = bookHeaderRe.exec(line);
    if (mBook) {
      const bId = resolveBookIdServer(mBook[1]);
      if (bId) {
        currentBookId = bId;
        currentChapter = mBook[2] ? parseInt(mBook[2], 10) : 1;
        continue;
      }
    }

    if (currentBookId && currentChapter) {
      const mVerse = verseOnlyRe.exec(line);
      if (mVerse) {
        const vs = parseInt(mVerse[1], 10);
        if (vs >= 1 && vs <= 176) {
          addVerseToBooks(books, currentBookId, currentChapter, vs, mVerse[2]);
        }
      }
    }
  }

  let result = finalizeBible(books, fileName, `${method} (Line Text)`);
  if (result) return result;

  // TheWord / Plain 31,102-line KJV-order `.bib` / `.ont` / `.ot` / `.nt` format
  const nonEmptyLines = lines.map((l) => l.trim()).filter((l) => l.length > 0 && !l.startsWith('short.title') && !l.startsWith('description='));
  const totalNonEmpty = nonEmptyLines.length;
  if (totalNonEmpty >= 30900 && totalNonEmpty <= 31300) {
    const count = Math.min(totalNonEmpty, ALL_KJV_REFS.length);
    for (let i = 0; i < count; i++) {
      const [bId, ch, vs] = ALL_KJV_REFS[i];
      addVerseToBooks(books, bId, ch, vs, nonEmptyLines[i]);
    }
    return finalizeBible(books, fileName, `${method} (31,102-Line Versified)`);
  }
  if (totalNonEmpty >= 7900 && totalNonEmpty <= 8020) {
    const ntStart = 23145;
    const count = Math.min(totalNonEmpty, ALL_KJV_REFS.length - ntStart);
    for (let i = 0; i < count; i++) {
      const [bId, ch, vs] = ALL_KJV_REFS[ntStart + i];
      addVerseToBooks(books, bId, ch, vs, nonEmptyLines[i]);
    }
    return finalizeBible(books, fileName, `${method} (NT Versified)`);
  }

  return null;
}

const quoteSqlId = (ident: string) => `"${ident.replace(/"/g, '""')}"`;

function decodeSqliteTextCell(val: unknown): string {
  if (val == null) return '';
  if (typeof val === 'string') return val;
  if (val instanceof Uint8Array || Buffer.isBuffer(val)) {
    const buf = Buffer.from(val);
    if (
      buf.length >= 2 &&
      buf[0] === 0x78 &&
      (buf[1] === 0x01 || buf[1] === 0x5e || buf[1] === 0x9c || buf[1] === 0xda)
    ) {
      try {
        return decodeSmartText(zlib.inflateSync(buf));
      } catch {
        // fall through
      }
    }
    if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
      try {
        return decodeSmartText(zlib.gunzipSync(buf));
      } catch {
        // fall through
      }
    }
    return decodeSmartText(buf);
  }
  return String(val);
}

export async function parseSqliteBibleBuffer(
  buf: Buffer,
  fileName: string,
  method = 'SQLite3'
): Promise<ParsedImportedBible | null> {
  if (buf.length < 16 || buf.subarray(0, 15).toString('ascii') !== 'SQLite format 3') {
    return null;
  }

  const tmpPath = path.join(os.tmpdir(), `switchboard_bib_${crypto.randomBytes(8).toString('hex')}.db`);
  await fs.promises.writeFile(tmpPath, buf);

  let db: {
    prepare: (sql: string) => { all: () => unknown[] };
    close: () => void;
  } | null = null;

  try {
    const { DatabaseSync } = await import('node:sqlite');
    db = new DatabaseSync(tmpPath, { readOnly: true });

    const tableRows = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all() as Array<{ name: string }>;
    const tables = tableRows.map((r) => r.name);

    // Optional relational books lookup table (book_id -> canonical 1..66)
    const bookIdLookup = new Map<number, number>();
    let detectedName: string | undefined;

    for (const table of tables) {
      const lowerT = table.toLowerCase();
      const cols = (
        db.prepare(`PRAGMA table_info(${quoteSqlId(table)})`).all() as Array<{ name: string }>
      ).map((c) => c.name);
      const colMap = new Map(cols.map((c) => [c.toLowerCase(), c]));

      if (lowerT === 'info' || lowerT === 'details' || lowerT === 'meta' || lowerT === 'metadata') {
        const nameCol = colMap.get('name') || colMap.get('key');
        const valCol = colMap.get('value') || colMap.get('val');
        const titleCol = colMap.get('title') || colMap.get('description') || colMap.get('abbreviation');
        if (nameCol && valCol) {
          const rows = db
            .prepare(`SELECT ${quoteSqlId(nameCol)} AS _k, ${quoteSqlId(valCol)} AS _v FROM ${quoteSqlId(table)} LIMIT 40`)
            .all() as Array<{ _k?: unknown; _v?: unknown }>;
          for (const r of rows) {
            const k = String(r._k ?? '').toLowerCase();
            if ((k === 'description' || k === 'title' || k === 'name') && r._v) {
              detectedName = String(r._v).trim();
            }
          }
        } else if (titleCol) {
          const rows = db
            .prepare(`SELECT ${quoteSqlId(titleCol)} AS _t FROM ${quoteSqlId(table)} LIMIT 1`)
            .all() as Array<{ _t?: unknown }>;
          if (rows[0]?._t) detectedName = String(rows[0]._t).trim();
        }
      }

      if (lowerT === 'books' || lowerT === 'book' || lowerT === 'bible_books') {
        const idCol =
          colMap.get('book_number') ||
          colMap.get('id') ||
          colMap.get('book_id') ||
          colMap.get('number') ||
          colMap.get('b');
        const nameCol =
          colMap.get('long_name') ||
          colMap.get('name') ||
          colMap.get('short_name') ||
          colMap.get('title') ||
          colMap.get('book_name');
        if (idCol && nameCol) {
          const rows = db
            .prepare(`SELECT ${quoteSqlId(idCol)} AS _id, ${quoteSqlId(nameCol)} AS _name FROM ${quoteSqlId(table)} LIMIT 120`)
            .all() as Array<{ _id?: unknown; _name?: unknown }>;
          for (const r of rows) {
            const rawId = Number(r._id);
            const resolved = resolveBookIdServer(r._name);
            if (Number.isInteger(rawId) && resolved) {
              bookIdLookup.set(rawId, resolved);
            }
          }
        }
      }
    }

    const books: Record<number, Record<number, ParsedBibleVerse[]>> = {};

    for (const table of tables) {
      const cols = (
        db.prepare(`PRAGMA table_info(${quoteSqlId(table)})`).all() as Array<{ name: string }>
      ).map((c) => c.name);
      const colMap = new Map(cols.map((c) => [c.toLowerCase(), c]));

      const bookCol =
        colMap.get('book') ||
        colMap.get('book_number') ||
        colMap.get('book_num') ||
        colMap.get('booknum') ||
        colMap.get('bookno') ||
        colMap.get('book_id') ||
        colMap.get('bookid') ||
        colMap.get('book_name') ||
        colMap.get('bookname') ||
        colMap.get('bnumber') ||
        colMap.get('bn') ||
        colMap.get('b');
      const chCol =
        colMap.get('chapter') ||
        colMap.get('chapter_number') ||
        colMap.get('chap_num') ||
        colMap.get('chap') ||
        colMap.get('ch') ||
        colMap.get('cnumber') ||
        colMap.get('cn') ||
        colMap.get('c');
      const verseCol =
        colMap.get('verse') ||
        colMap.get('verse_number') ||
        colMap.get('verse_num') ||
        colMap.get('ver') ||
        colMap.get('vs') ||
        colMap.get('vnumber') ||
        colMap.get('vn') ||
        colMap.get('v');
      const textCol =
        colMap.get('text') ||
        colMap.get('t') ||
        colMap.get('scripture') ||
        colMap.get('content') ||
        colMap.get('verse_text') ||
        colMap.get('versetext') ||
        colMap.get('bible_text') ||
        colMap.get('vtext') ||
        colMap.get('words') ||
        colMap.get('body') ||
        colMap.get('data');
      const idCol = colMap.get('id') || colMap.get('vid') || colMap.get('verse_id');

      // Case 1: Standard (book, chapter, verse, text)
      if (bookCol && chCol && verseCol && textCol) {
        const rows = db
          .prepare(
            `SELECT ${quoteSqlId(bookCol)} AS _b, ${quoteSqlId(chCol)} AS _c, ${quoteSqlId(verseCol)} AS _v, ${quoteSqlId(textCol)} AS _t FROM ${quoteSqlId(table)}`
          )
          .all() as Array<{ _b?: unknown; _c?: unknown; _v?: unknown; _t?: unknown }>;

        // Detect 0-indexed books (if min book is 0 and max is <= 65)
        let hasZeroBook = false;
        let maxNumericBook = 0;
        for (let i = 0; i < Math.min(rows.length, 200); i++) {
          const n = Number(rows[i]._b);
          if (Number.isInteger(n)) {
            if (n === 0) hasZeroBook = true;
            if (n > maxNumericBook) maxNumericBook = n;
          }
        }
        const zeroBased = hasZeroBook && maxNumericBook <= 65;

        for (const r of rows) {
          let bNum: number | null = null;
          const rawB = Number(r._b);
          if (Number.isInteger(rawB)) {
            if (bookIdLookup.has(rawB)) {
              bNum = bookIdLookup.get(rawB) ?? null;
            } else if (zeroBased && rawB >= 0 && rawB <= 65) {
              bNum = rawB + 1;
            } else {
              bNum = resolveBookIdServer(rawB);
            }
          } else {
            bNum = resolveBookIdServer(r._b);
          }
          const cNum = Number(r._c);
          const vNum = Number(r._v);
          const text = decodeSqliteTextCell(r._t);
          if (bNum && Number.isInteger(cNum) && Number.isInteger(vNum)) {
            addVerseToBooks(books, bNum, cNum, vNum, text);
          }
        }

        const res = finalizeBible(books, fileName, method, detectedName);
        if (res) return res;
      }

      // Case 2: Composite BBCCCVVV ID + text column
      if (idCol && textCol && !bookCol) {
        const rows = db
          .prepare(`SELECT ${quoteSqlId(idCol)} AS _id, ${quoteSqlId(textCol)} AS _t FROM ${quoteSqlId(table)}`)
          .all() as Array<{ _id?: unknown; _t?: unknown }>;
        for (const r of rows) {
          const idNum = Number(r._id);
          if (!Number.isInteger(idNum) || idNum < 1001001) continue;
          const bNum = Math.floor(idNum / 1_000_000);
          const cNum = Math.floor((idNum % 1_000_000) / 1000);
          const vNum = idNum % 1000;
          const text = decodeSqliteTextCell(r._t);
          if (bNum >= 1 && bNum <= 66 && cNum >= 1 && vNum >= 1) {
            addVerseToBooks(books, bNum, cNum, vNum, text);
          }
        }
        const res = finalizeBible(books, fileName, `${method} (BBCCCVVV)`, detectedName);
        if (res) return res;
      }
    }

    return null;
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
    fs.promises.unlink(tmpPath).catch(() => {});
  }
}

function hasBibleSignature(sampleBuf: Buffer): boolean {
  if (sampleBuf.length >= 15 && sampleBuf.subarray(0, 15).toString('ascii') === 'SQLite format 3') {
    return true;
  }
  if (sampleBuf.length >= 4 && sampleBuf[0] === 0x50 && sampleBuf[1] === 0x4b && sampleBuf[2] === 0x03 && sampleBuf[3] === 0x04) {
    return true;
  }
  if (sampleBuf.length >= 2 && sampleBuf[0] === 0x1f && sampleBuf[1] === 0x8b) {
    return true;
  }
  const s = sampleBuf.toString('latin1');
  return (
    /<\?xml|<XMLBIBLE|<BIBLEBOOK|<bible\b|<osis\b|{\\rtf/i.test(s) ||
    /In the beginning\s+God/i.test(s) ||
    /(?:Genesis|Exodus|Matthew|Revelation)\s+1\s*[:.]\s*1\b/i.test(s) ||
    /"Genesis"\s*:|"book"\s*:|"verses"\s*:/i.test(s)
  );
}

function rc4Transform(data: Buffer, key: Buffer): Buffer {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 0xff;
    const tmp = s[i];
    s[i] = s[j];
    s[j] = tmp;
  }
  const out = Buffer.allocUnsafe(data.length);
  let i = 0;
  j = 0;
  for (let n = 0; n < data.length; n++) {
    i = (i + 1) & 0xff;
    j = (j + s[i]) & 0xff;
    const tmp = s[i];
    s[i] = s[j];
    s[j] = tmp;
    out[n] = data[n] ^ s[(s[i] + s[j]) & 0xff];
  }
  return out;
}

function parseKeyBuffer(passphrase: string): Buffer {
  const trimmed = passphrase.trim();
  if (/^0x[0-9a-fA-F]+$/.test(trimmed) && trimmed.length >= 4 && trimmed.length % 2 === 0) {
    return Buffer.from(trimmed.slice(2), 'hex');
  }
  return Buffer.from(trimmed, 'utf8');
}

function evpBytesToKey(password: Buffer, salt: Buffer, keyLen: number, ivLen: number): { key: Buffer; iv: Buffer } {
  const total = keyLen + ivLen;
  const chunks: Buffer[] = [];
  let prev = Buffer.alloc(0);
  let length = 0;
  while (length < total) {
    prev = crypto.createHash('md5').update(prev).update(password).update(salt).digest();
    chunks.push(prev);
    length += prev.length;
  }
  const derived = Buffer.concat(chunks);
  return {
    key: derived.subarray(0, keyLen),
    iv: derived.subarray(keyLen, keyLen + ivLen),
  };
}

function tryPassphraseDecryptions(
  buf: Buffer,
  passphrase: string,
  cipherMode: NonNullable<BibleDecryptOptions['cipherMode']>
): Array<{ label: string; data: Buffer }> {
  const candidates: Array<{ label: string; data: Buffer }> = [];
  const keyBuf = parseKeyBuffer(passphrase);
  if (keyBuf.length === 0) return candidates;

  // 1. OpenSSL Salted__ AES-256-CBC / AES-128-CBC
  if (
    (cipherMode === 'auto' || cipherMode === 'aes-256-cbc' || cipherMode === 'aes-128-cbc') &&
    buf.length > 16 &&
    buf.subarray(0, 8).toString('ascii') === 'Salted__'
  ) {
    const salt = buf.subarray(8, 16);
    const ciphertext = buf.subarray(16);
    const algos: Array<{ algo: 'aes-256-cbc' | 'aes-128-cbc'; keyLen: number }> = [
      { algo: 'aes-256-cbc', keyLen: 32 },
      { algo: 'aes-128-cbc', keyLen: 16 },
    ];
    for (const { algo, keyLen } of algos) {
      if (cipherMode !== 'auto' && cipherMode !== algo) continue;
      try {
        const { key, iv } = evpBytesToKey(keyBuf, salt, keyLen, 16);
        const decipher = crypto.createDecipheriv(algo, key, iv);
        candidates.push({
          label: `OpenSSL ${algo.toUpperCase()}`,
          data: Buffer.concat([decipher.update(ciphertext), decipher.final()]),
        });
      } catch {
        // try PBKDF2
      }
      try {
        const derived = crypto.pbkdf2Sync(keyBuf, salt, 10000, keyLen + 16, 'sha256');
        const decipher = crypto.createDecipheriv(algo, derived.subarray(0, keyLen), derived.subarray(keyLen));
        candidates.push({
          label: `PBKDF2 ${algo.toUpperCase()}`,
          data: Buffer.concat([decipher.update(ciphertext), decipher.final()]),
        });
      } catch {
        // ignore
      }
    }
  }

  // 2. Raw AES-256-CBC / AES-128-CBC (leading 16-byte IV OR zero IV)
  if (cipherMode === 'auto' || cipherMode === 'aes-256-cbc' || cipherMode === 'aes-128-cbc') {
    const algos: Array<{ algo: 'aes-256-cbc' | 'aes-128-cbc'; key: Buffer }> = [
      { algo: 'aes-256-cbc', key: crypto.createHash('sha256').update(keyBuf).digest() },
      { algo: 'aes-128-cbc', key: crypto.createHash('md5').update(keyBuf).digest() },
    ];
    for (const { algo, key } of algos) {
      if (cipherMode !== 'auto' && cipherMode !== algo) continue;
      if (buf.length > 32 && (buf.length - 16) % 16 === 0) {
        try {
          const decipher = crypto.createDecipheriv(algo, key, buf.subarray(0, 16));
          candidates.push({
            label: `${algo.toUpperCase()} (IV Prefix)`,
            data: Buffer.concat([decipher.update(buf.subarray(16)), decipher.final()]),
          });
        } catch {
          // ignore
        }
      }
      if (buf.length >= 16 && buf.length % 16 === 0) {
        try {
          const decipher = crypto.createDecipheriv(algo, key, Buffer.alloc(16, 0));
          candidates.push({
            label: `${algo.toUpperCase()} (Zero IV)`,
            data: Buffer.concat([decipher.update(buf), decipher.final()]),
          });
        } catch {
          // ignore
        }
      }
    }
  }

  // 3. RC4 stream cipher
  if (cipherMode === 'auto' || cipherMode === 'rc4') {
    candidates.push({ label: 'RC4 Decryption', data: rc4Transform(buf, keyBuf) });
  }

  // 4. Repeating-key XOR
  if (cipherMode === 'auto' || cipherMode === 'xor') {
    const xored = Buffer.allocUnsafe(buf.length);
    for (let i = 0; i < buf.length; i++) {
      xored[i] = buf[i] ^ keyBuf[i % keyBuf.length];
    }
    candidates.push({ label: 'Repeating-Key XOR', data: xored });
  }

  return candidates;
}

function tryAutoDeobfuscate(buf: Buffer): Array<{ label: string; data: Buffer }> {
  const matches: Array<{ label: string; data: Buffer }> = [];
  const sampleLen = Math.min(buf.length, 32768);
  const sample = Buffer.allocUnsafe(sampleLen);

  // 1. Bitwise NOT (~b)
  for (let i = 0; i < sampleLen; i++) sample[i] = ~buf[i] & 0xff;
  if (hasBibleSignature(sample)) {
    const full = Buffer.allocUnsafe(buf.length);
    for (let i = 0; i < buf.length; i++) full[i] = ~buf[i] & 0xff;
    matches.push({ label: 'Auto Bitwise-NOT Decrypt', data: full });
  }

  // 2. Single-Byte XOR (1..255)
  for (let k = 1; k < 256; k++) {
    for (let i = 0; i < sampleLen; i++) sample[i] = buf[i] ^ k;
    if (hasBibleSignature(sample)) {
      const full = Buffer.allocUnsafe(buf.length);
      for (let i = 0; i < buf.length; i++) full[i] = buf[i] ^ k;
      matches.push({ label: `Auto XOR (0x${k.toString(16).toUpperCase().padStart(2, '0')})`, data: full });
      break;
    }
  }

  // 3. Single-Byte Shift (Caesar +1..+255)
  if (matches.length === 0) {
    for (let shift = 1; shift < 256; shift++) {
      for (let i = 0; i < sampleLen; i++) sample[i] = (buf[i] + shift) & 0xff;
      if (hasBibleSignature(sample)) {
        const full = Buffer.allocUnsafe(buf.length);
        for (let i = 0; i < buf.length; i++) full[i] = (buf[i] + shift) & 0xff;
        matches.push({ label: `Auto Byte-Shift (+${shift})`, data: full });
        break;
      }
    }
  }

  return matches;
}

async function parseCandidateBuffer(
  buf: Buffer,
  fileName: string,
  method: string,
  depth: number,
  attempted: string[]
): Promise<ParsedImportedBible | null> {
  if (buf.length < 16 || depth > 3) return null;

  // 1. SQLite3 database
  if (buf.subarray(0, 15).toString('ascii') === 'SQLite format 3') {
    attempted.push(`${method}: SQLite3`);
    const parsed = await parseSqliteBibleBuffer(buf, fileName, method);
    if (parsed) return parsed;
  }

  // 2. ZIP archive (.bib / .vpc / .zip)
  if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
    attempted.push(`${method}: ZIP Unpack`);
    const entries = extractZipEntries(buf);
    for (const entry of entries) {
      const parsed = await parseCandidateBuffer(
        entry.data,
        fileName,
        `${method} -> ZIP(${entry.name})`,
        depth + 1,
        attempted
      );
      if (parsed) return parsed;
    }
  }

  // 3. GZIP compressed
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    attempted.push(`${method}: GZIP Inflate`);
    try {
      const gunzipped = zlib.gunzipSync(buf);
      const parsed = await parseCandidateBuffer(gunzipped, fileName, `${method} -> GZIP`, depth + 1, attempted);
      if (parsed) return parsed;
    } catch {
      // ignore
    }
  }

  // 4. Whole-buffer Zlib compressed
  if (
    buf[0] === 0x78 &&
    (buf[1] === 0x01 || buf[1] === 0x5e || buf[1] === 0x9c || buf[1] === 0xda) &&
    (((buf[0] << 8) + buf[1]) % 31 === 0)
  ) {
    attempted.push(`${method}: Zlib Inflate`);
    try {
      const inflated = zlib.inflateSync(buf);
      const parsed = await parseCandidateBuffer(inflated, fileName, `${method} -> Zlib`, depth + 1, attempted);
      if (parsed) return parsed;
    } catch {
      // ignore
    }
  }

  // 5. Decode text (UTF-8 / UTF-16LE / UTF-16BE / Latin-1)
  const rawText = decodeSmartText(buf);
  const sanitized = rawText.replace(/\0+/g, '\n').trim();

  // 5a. Base64-wrapped Bible file
  if (
    depth < 2 &&
    sanitized.length >= 64 &&
    /^[A-Za-z0-9+/=\r\n]+$/.test(sanitized.slice(0, 1024)) &&
    !sanitized.includes(' ')
  ) {
    attempted.push(`${method}: Base64 Decode`);
    try {
      const decodedBuf = Buffer.from(sanitized.replace(/\s+/g, ''), 'base64');
      if (decodedBuf.length >= 32) {
        const parsed = await parseCandidateBuffer(
          decodedBuf,
          fileName,
          `${method} -> Base64`,
          depth + 1,
          attempted
        );
        if (parsed) return parsed;
      }
    } catch {
      // ignore
    }
  }

  // 5b. XML (Zefania / OSIS / OpenSong / EasySlides / Beblia / USFX)
  const xmlStart = sanitized.search(/<(?:XMLBIBLE|bible|osis|BIBLEBOOK|b\s|book\s|\?xml)/i);
  if (xmlStart >= 0) {
    attempted.push(`${method}: XML Parser`);
    const parsed = parseXmlTextServer(sanitized.slice(xmlStart), fileName, method);
    if (parsed) return parsed;
  }

  // 5c. JSON (Standard / VideoPsalm / Nested)
  if (sanitized.startsWith('{') || sanitized.startsWith('[')) {
    attempted.push(`${method}: JSON Parser`);
    const parsed = parseJsonTextServer(sanitized, fileName, method);
    if (parsed) return parsed;
  }

  // 5d. Line-based, CSV, IMP, RTF, or 31,102-line versified text
  attempted.push(`${method}: Text & Versified Parser`);
  const lineParsed = parseLineBasedTextServer(sanitized, fileName, method);
  if (lineParsed) return lineParsed;

  // 6. Embedded Zlib stream carver (EasyWorship .ewb/.bib & proprietary binary blocks)
  if (depth < 2) {
    attempted.push(`${method}: Embedded Zlib Carver`);
    const carved = carveEmbeddedZlibStreams(buf);
    if (carved && carved.length >= 32) {
      const parsed = await parseCandidateBuffer(
        carved,
        fileName,
        `${method} -> Embedded Zlib`,
        depth + 1,
        attempted
      );
      if (parsed) return parsed;
    }
  }

  return null;
}

export async function decryptAndParseBibleFile(
  rawBuf: Buffer,
  options: BibleDecryptOptions
): Promise<BibleImportResult> {
  const { fileName, passphrase = '', cipherMode = 'auto' } = options;
  const attempted: string[] = [];

  const diagnostics: BibleFileDiagnostics = {
    fileName,
    sizeBytes: rawBuf.length,
    headerHex: Array.from(rawBuf.subarray(0, 16))
      .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
      .join(' '),
    headerAscii: Array.from(rawBuf.subarray(0, 32))
      .map((b) => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.'))
      .join(''),
    entropy: computeEntropy(rawBuf),
    detectedType: detectBufferKind(rawBuf),
    attemptedMethods: attempted,
  };

  // 1. If user explicitly requested zlib-scan or provided a decryption passphrase, try that first
  if (passphrase.trim()) {
    const decryptedCandidates = tryPassphraseDecryptions(rawBuf, passphrase, cipherMode);
    for (const cand of decryptedCandidates) {
      attempted.push(`Decrypt(${cand.label})`);
      const parsed = await parseCandidateBuffer(cand.data, fileName, cand.label, 0, attempted);
      if (parsed) return { bible: parsed, diagnostics };
    }
  }

  if (cipherMode === 'zlib-scan') {
    attempted.push('Explicit Embedded Zlib Scan');
    const carved = carveEmbeddedZlibStreams(rawBuf);
    if (carved) {
      const parsed = await parseCandidateBuffer(carved, fileName, 'Embedded Zlib Scan', 0, attempted);
      if (parsed) return { bible: parsed, diagnostics };
    }
  }

  // 2. Direct universal parsing (SQLite, ZIP, GZIP, Zlib, Base64, XML, JSON, Line/Versified, Embedded Zlib)
  const direct = await parseCandidateBuffer(rawBuf, fileName, 'Direct', 0, attempted);
  if (direct) return { bible: direct, diagnostics };

  // 3. Automatic zero-key deobfuscation (Bitwise NOT, 255-key single-byte XOR, byte-shift)
  attempted.push('Auto XOR / Bit-NOT / Shift Scan');
  const autoCandidates = tryAutoDeobfuscate(rawBuf);
  for (const cand of autoCandidates) {
    const parsed = await parseCandidateBuffer(cand.data, fileName, cand.label, 0, attempted);
    if (parsed) return { bible: parsed, diagnostics };
  }

  return {
    error:
      diagnostics.entropy > 7.4
        ? `"${fileName}" appears to be encrypted or uses a proprietary compressed binary format (entropy ${diagnostics.entropy}/8.0). Use the Decrypt & Script panel below to enter a key/passphrase or custom decryption script.`
        : `Could not extract Bible verses from "${fileName}" (${diagnostics.detectedType}). You can try the Decrypt & Script panel below or convert the file to Zefania/OpenSong XML or SQLite.`,
    diagnostics,
  };
}
