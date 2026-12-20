import { BibleDisplayState, BibleScriptureItem, BibleVersionCode } from '../types/broadcast';

export interface BibleVersionInfo {
  code: BibleVersionCode;
  name: string;
  language: string;
}

export interface BibleBookInfo {
  id: number; // 1..66
  name: string;
  testament: 'OT' | 'NT';
  chapters: number;
  aliases: string[];
}

export const BIBLE_VERSIONS: BibleVersionInfo[] = [
  { code: 'KJV', name: 'King James Version', language: 'English' },
  { code: 'ESV', name: 'English Standard Version', language: 'English' },
  { code: 'NASB', name: 'New American Standard Bible', language: 'English' },
];

export const DEFAULT_PINNED_BIBLE_VERSIONS: BibleVersionCode[] = ['KJV', 'ESV', 'NASB'];

export const MAX_PINNED_BIBLE_VERSIONS = 6;

export const BIBLE_QUICK_KEYWORDS: { label: string; query: string; kind: 'ref' | 'topic' }[] = [
  { label: 'Matt 2 3', query: 'matt 2 3', kind: 'ref' },
  { label: 'Joh 1 2', query: 'joh 1 2', kind: 'ref' },
  { label: '1:2-6', query: '1:2-6', kind: 'ref' },
  { label: 'Ps 23 1-3', query: 'ps 23 1-3', kind: 'ref' },
  { label: 'Rom 8 28', query: 'rom 8 28', kind: 'ref' },
  { label: 'Grace', query: 'grace', kind: 'topic' },
  { label: 'Faith', query: 'faith', kind: 'topic' },
  { label: 'Love', query: 'love', kind: 'topic' },
  { label: 'Peace', query: 'peace', kind: 'topic' },
  { label: 'Healing', query: 'heal', kind: 'topic' },
  { label: 'Shepherd', query: 'shepherd', kind: 'topic' },
  { label: 'Salvation', query: 'salvation', kind: 'topic' },
  { label: 'Spirit', query: 'spirit', kind: 'topic' },
  { label: 'Praise', query: 'praise', kind: 'topic' },
];

export const BIBLE_BOOKS: BibleBookInfo[] = [
  // Old Testament (1..39)
  { id: 1, name: 'Genesis', testament: 'OT', chapters: 50, aliases: ['gen', 'ge', 'gn', 'gns'] },
  { id: 2, name: 'Exodus', testament: 'OT', chapters: 40, aliases: ['exod', 'exo', 'ex'] },
  { id: 3, name: 'Leviticus', testament: 'OT', chapters: 27, aliases: ['lev', 'le', 'lv'] },
  { id: 4, name: 'Numbers', testament: 'OT', chapters: 36, aliases: ['num', 'numb', 'nu', 'nm', 'nb'] },
  { id: 5, name: 'Deuteronomy', testament: 'OT', chapters: 34, aliases: ['deut', 'deu', 'dt', 'de'] },
  { id: 6, name: 'Joshua', testament: 'OT', chapters: 24, aliases: ['josh', 'jos', 'jsh'] },
  { id: 7, name: 'Judges', testament: 'OT', chapters: 21, aliases: ['judg', 'jdgs', 'jdg', 'jg', 'jdg'] },
  { id: 8, name: 'Ruth', testament: 'OT', chapters: 4, aliases: ['rth', 'ru', 'rut'] },
  {
    id: 9,
    name: '1 Samuel',
    testament: 'OT',
    chapters: 31,
    aliases: ['1sam', '1sa', '1s', '1sm', '1 sam', '1 sa', 'i sam', 'i samuel', 'first samuel', '1st samuel', '1st sam'],
  },
  {
    id: 10,
    name: '2 Samuel',
    testament: 'OT',
    chapters: 24,
    aliases: ['2sam', '2sa', '2s', '2sm', '2 sam', '2 sa', 'ii sam', 'ii samuel', 'second samuel', '2nd samuel', '2nd sam'],
  },
  {
    id: 11,
    name: '1 Kings',
    testament: 'OT',
    chapters: 22,
    aliases: ['1kgs', '1ki', '1k', '1king', '1kg', '1 kgs', '1 ki', 'i kings', 'i kgs', 'first kings', '1st kings'],
  },
  {
    id: 12,
    name: '2 Kings',
    testament: 'OT',
    chapters: 25,
    aliases: ['2kgs', '2ki', '2k', '2king', '2kg', '2 kgs', '2 ki', 'ii kings', 'ii kgs', 'second kings', '2nd kings'],
  },
  {
    id: 13,
    name: '1 Chronicles',
    testament: 'OT',
    chapters: 29,
    aliases: ['1chr', '1ch', '1chron', '1 chr', '1 ch', 'i chr', 'i chronicles', 'first chronicles', '1st chronicles'],
  },
  {
    id: 14,
    name: '2 Chronicles',
    testament: 'OT',
    chapters: 36,
    aliases: ['2chr', '2ch', '2chron', '2 chr', '2 ch', 'ii chr', 'ii chronicles', 'second chronicles', '2nd chronicles'],
  },
  { id: 15, name: 'Ezra', testament: 'OT', chapters: 10, aliases: ['ezr', 'ez'] },
  { id: 16, name: 'Nehemiah', testament: 'OT', chapters: 13, aliases: ['neh', 'ne'] },
  { id: 17, name: 'Esther', testament: 'OT', chapters: 10, aliases: ['est', 'esth', 'es'] },
  { id: 18, name: 'Job', testament: 'OT', chapters: 42, aliases: ['jb'] },
  { id: 19, name: 'Psalms', testament: 'OT', chapters: 150, aliases: ['psalm', 'psa', 'ps', 'pss', 'pslm', 'psm'] },
  { id: 20, name: 'Proverbs', testament: 'OT', chapters: 31, aliases: ['prov', 'pro', 'prv', 'pr'] },
  { id: 21, name: 'Ecclesiastes', testament: 'OT', chapters: 12, aliases: ['eccl', 'ecc', 'ec', 'eccles', 'qoh'] },
  {
    id: 22,
    name: 'Song of Solomon',
    testament: 'OT',
    chapters: 8,
    aliases: ['song', 'sos', 'sng', 'sol', 'cant', 'canticles', 'song of songs', 'ss'],
  },
  { id: 23, name: 'Isaiah', testament: 'OT', chapters: 66, aliases: ['isa', 'is'] },
  { id: 24, name: 'Jeremiah', testament: 'OT', chapters: 52, aliases: ['jer', 'je', 'jr'] },
  { id: 25, name: 'Lamentations', testament: 'OT', chapters: 5, aliases: ['lam', 'la'] },
  { id: 26, name: 'Ezekiel', testament: 'OT', chapters: 48, aliases: ['ezek', 'eze', 'ezk'] },
  { id: 27, name: 'Daniel', testament: 'OT', chapters: 12, aliases: ['dan', 'da', 'dn'] },
  { id: 28, name: 'Hosea', testament: 'OT', chapters: 14, aliases: ['hos', 'ho'] },
  { id: 29, name: 'Joel', testament: 'OT', chapters: 3, aliases: ['joe', 'jl'] },
  { id: 30, name: 'Amos', testament: 'OT', chapters: 9, aliases: ['amo', 'am'] },
  { id: 31, name: 'Obadiah', testament: 'OT', chapters: 1, aliases: ['obad', 'oba', 'ob'] },
  { id: 32, name: 'Jonah', testament: 'OT', chapters: 4, aliases: ['jon', 'jnh', 'jona'] },
  { id: 33, name: 'Micah', testament: 'OT', chapters: 7, aliases: ['mic', 'mc'] },
  { id: 34, name: 'Nahum', testament: 'OT', chapters: 3, aliases: ['nah', 'na'] },
  { id: 35, name: 'Habakkuk', testament: 'OT', chapters: 3, aliases: ['hab', 'hb'] },
  { id: 36, name: 'Zephaniah', testament: 'OT', chapters: 3, aliases: ['zeph', 'zep', 'zp'] },
  { id: 37, name: 'Haggai', testament: 'OT', chapters: 2, aliases: ['hag', 'hg'] },
  { id: 38, name: 'Zechariah', testament: 'OT', chapters: 14, aliases: ['zech', 'zec', 'zc'] },
  { id: 39, name: 'Malachi', testament: 'OT', chapters: 4, aliases: ['mal', 'ml'] },
  // New Testament (40..66)
  { id: 40, name: 'Matthew', testament: 'NT', chapters: 28, aliases: ['matt', 'mat', 'mt', 'mathew'] },
  { id: 41, name: 'Mark', testament: 'NT', chapters: 16, aliases: ['mrk', 'mar', 'mk', 'mr'] },
  { id: 42, name: 'Luke', testament: 'NT', chapters: 24, aliases: ['luk', 'lk', 'lu'] },
  { id: 43, name: 'John', testament: 'NT', chapters: 21, aliases: ['jhn', 'joh', 'jn', 'jo'] },
  { id: 44, name: 'Acts', testament: 'NT', chapters: 28, aliases: ['act', 'ac', 'acts of the apostles'] },
  { id: 45, name: 'Romans', testament: 'NT', chapters: 16, aliases: ['rom', 'ro', 'rm'] },
  {
    id: 46,
    name: '1 Corinthians',
    testament: 'NT',
    chapters: 16,
    aliases: ['1cor', '1co', '1 cor', '1 co', 'i cor', 'i corinthians', 'first corinthians', '1st corinthians', '1st cor'],
  },
  {
    id: 47,
    name: '2 Corinthians',
    testament: 'NT',
    chapters: 13,
    aliases: ['2cor', '2co', '2 cor', '2 co', 'ii cor', 'ii corinthians', 'second corinthians', '2nd corinthians', '2nd cor'],
  },
  { id: 48, name: 'Galatians', testament: 'NT', chapters: 6, aliases: ['gal', 'ga'] },
  { id: 49, name: 'Ephesians', testament: 'NT', chapters: 6, aliases: ['eph', 'ep', 'ephes'] },
  { id: 50, name: 'Philippians', testament: 'NT', chapters: 4, aliases: ['phil', 'php', 'pp', 'phi'] },
  { id: 51, name: 'Colossians', testament: 'NT', chapters: 4, aliases: ['col', 'co'] },
  {
    id: 52,
    name: '1 Thessalonians',
    testament: 'NT',
    chapters: 5,
    aliases: ['1thess', '1thes', '1th', '1 thess', '1 thes', '1 th', 'i thess', 'first thessalonians', '1st thess'],
  },
  {
    id: 53,
    name: '2 Thessalonians',
    testament: 'NT',
    chapters: 3,
    aliases: ['2thess', '2thes', '2th', '2 thess', '2 thes', '2 th', 'ii thess', 'second thessalonians', '2nd thess'],
  },
  {
    id: 54,
    name: '1 Timothy',
    testament: 'NT',
    chapters: 6,
    aliases: ['1tim', '1ti', '1 tim', '1 ti', 'i tim', 'first timothy', '1st timothy', '1st tim'],
  },
  {
    id: 55,
    name: '2 Timothy',
    testament: 'NT',
    chapters: 4,
    aliases: ['2tim', '2ti', '2 tim', '2 ti', 'ii tim', 'second timothy', '2nd timothy', '2nd tim'],
  },
  { id: 56, name: 'Titus', testament: 'NT', chapters: 3, aliases: ['tit', 'ti'] },
  { id: 57, name: 'Philemon', testament: 'NT', chapters: 1, aliases: ['phlm', 'phm', 'pm', 'phile'] },
  { id: 58, name: 'Hebrews', testament: 'NT', chapters: 13, aliases: ['heb', 'he'] },
  { id: 59, name: 'James', testament: 'NT', chapters: 5, aliases: ['jas', 'jam', 'jm', 'jms'] },
  {
    id: 60,
    name: '1 Peter',
    testament: 'NT',
    chapters: 5,
    aliases: ['1pet', '1pe', '1pt', '1 pet', '1 pe', 'i pet', 'first peter', '1st peter', '1st pet'],
  },
  {
    id: 61,
    name: '2 Peter',
    testament: 'NT',
    chapters: 3,
    aliases: ['2pet', '2pe', '2pt', '2 pet', '2 pe', 'ii pet', 'second peter', '2nd peter', '2nd pet'],
  },
  {
    id: 62,
    name: '1 John',
    testament: 'NT',
    chapters: 5,
    aliases: ['1jn', '1joh', '1jhn', '1jo', '1 jn', '1 joh', '1 jhn', 'i john', 'first john', '1st john'],
  },
  {
    id: 63,
    name: '2 John',
    testament: 'NT',
    chapters: 1,
    aliases: ['2jn', '2joh', '2jhn', '2jo', '2 jn', '2 joh', '2 jhn', 'ii john', 'second john', '2nd john'],
  },
  {
    id: 64,
    name: '3 John',
    testament: 'NT',
    chapters: 1,
    aliases: ['3jn', '3joh', '3jhn', '3jo', '3 jn', '3 joh', '3 jhn', 'iii john', 'third john', '3rd john'],
  },
  { id: 65, name: 'Jude', testament: 'NT', chapters: 1, aliases: ['jud', 'jd'] },
  { id: 66, name: 'Revelation', testament: 'NT', chapters: 22, aliases: ['rev', 're', 'rv', 'revelations', 'apoc'] },
];

export function formatBibleReference(
  bookName: string,
  chapter: number,
  startVerse: number,
  endVerse: number
): string {
  if (endVerse > startVerse) {
    return `${bookName} ${chapter}:${startVerse}-${endVerse}`;
  }
  return `${bookName} ${chapter}:${startVerse}`;
}

export interface ParsedBibleReference {
  bookId: number;
  chapter: number;
  startVerse: number;
  endVerse: number;
  versionCode?: BibleVersionCode;
}

/**
 * Normalizes Bible text & search queries for accent-, diacritic-, and
 * West African special-letter-insensitive matching (e.g. Ga/Twi/Ewe:
 * "nyonmo" matches "Nyɔŋmɔ", "ejaake" matches "Ejaakɛ").
 */
export function normalizeBibleSearchText(str: string): string {
  return str
    .toLowerCase()
    .replace(/ɔ/g, 'o')
    .replace(/ɛ/g, 'e')
    .replace(/ŋ/g, 'n')
    .replace(/ƒ/g, 'f')
    .replace(/ɣ/g, 'g')
    .replace(/ʋ/g, 'v')
    .replace(/ɖ/g, 'd')
    .replace(/ɩ/g, 'i')
    .replace(/ʊ/g, 'u')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ParseBibleContext {
  currentBookId?: number;
  currentChapter?: number;
  availableVersions?: BibleVersionCode[];
  /** Optional localized book names & abbreviations keyed by bookId (1..66) */
  extraBookAliases?: Record<number, string[]>;
}

function findBibleBook(
  bookRawInput: string,
  extraBookAliases?: Record<number, string[]>
): BibleBookInfo | undefined {
  let bookRaw = normalizeBibleSearchText(bookRawInput.replace(/\./g, ' '));

  // Normalize ordinal/Roman book prefixes: "1st", "first", "i " -> "1 "
  bookRaw = bookRaw
    .replace(/^(?:1st|first)\s+/, '1 ')
    .replace(/^(?:2nd|second)\s+/, '2 ')
    .replace(/^(?:3rd|third)\s+/, '3 ')
    .replace(/^iii\s+/, '3 ')
    .replace(/^ii\s+/, '2 ')
    .replace(/^i\s+/, '1 ');

  const bookCompact = bookRaw.replace(/\s+/g, '');
  if (!bookCompact) return undefined;

  const getAllAliases = (b: BibleBookInfo): string[] => {
    const extras = extraBookAliases?.[b.id] || [];
    const normExtras = extras
      .map((e) => normalizeBibleSearchText(e.replace(/\./g, ' ')))
      .filter(Boolean);
    return [normalizeBibleSearchText(b.name), ...b.aliases, ...normExtras];
  };

  // 1. Exact full name or alias match (including localized names/abbreviations)
  const exact = BIBLE_BOOKS.find((b) =>
    getAllAliases(b).some((a) => a === bookRaw || a.replace(/\s+/g, '') === bookCompact)
  );
  if (exact) return exact;

  // 2. Prefix match (min 3 chars generally, or 2+ chars matching localized name/abbrev)
  return BIBLE_BOOKS.find((b) => {
    if (bookCompact.length < 2) return false;
    const candidates = getAllAliases(b).map((a) => a.replace(/\s+/g, ''));
    return candidates.some((c) => {
      if (bookCompact.length >= 3) return c.startsWith(bookCompact);
      // 2-char match only for exact localized prefix on short books (avoid false positives)
      return c === bookCompact;
    });
  });
}

function parseChapterVerseTail(
  tailRaw: string,
  singleChapterBook: boolean
): { chapter: number; startVerse: number; endVerse: number } | null {
  // Normalize separators & spoken keywords:
  // "chapter 2 verse 3 to 6" -> "2:3-6", "ch 2 v 3" -> "2:3", "2 3 6" -> chapter 2, v 3-6
  const normalized = tailRaw
    .trim()
    .toLowerCase()
    .replace(/\b(?:chapters?|chap|ch)\.?\s*/g, '')
    .replace(/\b(?:verses?|vers|vs|v)\.?\s*/g, ':')
    .replace(/\b(?:to|through|thru)\b/g, '-')
    .replace(/[–—]/g, '-')
    .replace(/\.\./g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s*[:.,;]\s*/g, ':')
    .replace(/\s+/g, ' ')
    .trim();

  // Pattern 1: "2:3-6" or "2:3"
  const colonMatch = /^(\d+):(\d+)(?:-(\d+))?$/.exec(normalized);
  if (colonMatch) {
    const ch = parseInt(colonMatch[1], 10);
    const sv = parseInt(colonMatch[2], 10);
    const ev = colonMatch[3] ? Math.max(sv, parseInt(colonMatch[3], 10)) : sv;
    return { chapter: ch, startVerse: sv, endVerse: ev };
  }

  // Pattern 2: "2 3-6" or "2 3 6" or "2 3"
  const spaceMatch = /^(\d+)\s+(\d+)(?:(?:-|\s+)(\d+))?$/.exec(normalized);
  if (spaceMatch) {
    const ch = parseInt(spaceMatch[1], 10);
    const sv = parseInt(spaceMatch[2], 10);
    const ev = spaceMatch[3] ? Math.max(sv, parseInt(spaceMatch[3], 10)) : sv;
    return { chapter: ch, startVerse: sv, endVerse: ev };
  }

  // Pattern 3: Single-chapter book verse range like "jude 24-25" or "jude 24"
  const singleRangeMatch = /^(\d+)-(\d+)$/.exec(normalized);
  if (singleRangeMatch && singleChapterBook) {
    const sv = parseInt(singleRangeMatch[1], 10);
    const ev = Math.max(sv, parseInt(singleRangeMatch[2], 10));
    return { chapter: 1, startVerse: sv, endVerse: ev };
  }

  // Pattern 4: Single number -> "ps 23" (chapter 23:1), or for 1-chapter book like "jude 24" (1:24)
  const singleNumMatch = /^(\d+)$/.exec(normalized);
  if (singleNumMatch) {
    const num = parseInt(singleNumMatch[1], 10);
    if (singleChapterBook && num > 1) {
      return { chapter: 1, startVerse: num, endVerse: num };
    }
    return { chapter: num, startVerse: 1, endVerse: 1 };
  }

  return null;
}

/**
 * Parses natural & shorthand Bible references (including localized Unicode book names):
 * - "matt 2 3" / "mateo 5 1" -> Matthew 2:3 / Mateo 5:1
 * - "joh 1 2" / "yoh 3 16" -> John 1:2 / Yohane 3:16
 * - "joh 1 2-6" / "joh 1 2 to 6" / "joh 1 2 6" -> John 1:2-6
 * - "1:2-6" / "1:2" / "2 3" / "2 3-6" -> current book chapter & verse(s)
 * - "v 16" / ":16-18" -> current book & current chapter verse(s)
 * - "KJV john 3 16" -> switches version to KJV and jumps to John 3:16
 */
export function parseBibleReference(
  raw: string,
  context?: ParseBibleContext
): ParsedBibleReference | null {
  let cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;

  // Optional leading version code (e.g. "KJV matt 2 3" or "NKJV 1:2-6")
  let versionCode: BibleVersionCode | undefined;
  const knownVersions = new Set<string>(
    [
      ...BIBLE_VERSIONS.map((v) => v.code.toUpperCase()),
      ...(context?.availableVersions || []).map((v) => String(v).toUpperCase()),
    ]
  );
  const firstSpaceIdx = cleaned.indexOf(' ');
  if (firstSpaceIdx > 0) {
    const maybeVersion = cleaned.slice(0, firstSpaceIdx).toUpperCase();
    const rest = cleaned.slice(firstSpaceIdx + 1).trim();
    if (knownVersions.has(maybeVersion) && rest.length > 0) {
      versionCode = maybeVersion as BibleVersionCode;
      cleaned = rest;
    }
  }

  const currentBookId = context?.currentBookId ?? 43;
  const currentBook = BIBLE_BOOKS.find((b) => b.id === currentBookId) || BIBLE_BOOKS[42];
  const currentChapter = context?.currentChapter ?? 1;

  // 1. Verse-only shorthand in current book & chapter: ":16", ":16-18", "v 16", "vs 16-18", "verse 16 to 18"
  const verseOnlyMatch = /^(?::|(?:verses?|vers|vs|v)\.?\s*)(\d+)(?:\s*(?:[-–—]|\.\.|to|through|thru)\s*(\d+))?$/i.exec(
    cleaned
  );
  if (verseOnlyMatch) {
    const sv = Math.max(1, parseInt(verseOnlyMatch[1], 10));
    const ev = verseOnlyMatch[2] ? Math.max(sv, parseInt(verseOnlyMatch[2], 10)) : sv;
    return {
      bookId: currentBook.id,
      chapter: Math.max(1, Math.min(currentBook.chapters, currentChapter)),
      startVerse: sv,
      endVerse: ev,
      versionCode,
    };
  }

  // 2. Chapter & verse shorthand in current book:
  //    "1:2-6", "1:2", "2 3", "2 3-6", "2 3 6", "1.2-6", "ch 2 v 3-6", "chapter 2"
  const chapterOnlyOrPair = /^(?:(?:chapters?|chap|ch)\.?\s*)?\d[\d\s:.,;\-–—]*(?:\b(?:verses?|vers|vs|v|to|through|thru)\b[\d\s:.,;\-–—]*)*$/i.test(
    cleaned
  );
  if (chapterOnlyOrPair) {
    const isBareSingleNumber = /^\d+$/.test(cleaned);
    if (!isBareSingleNumber) {
      const parsedTail = parseChapterVerseTail(cleaned, currentBook.chapters === 1);
      if (parsedTail) {
        return {
          bookId: currentBook.id,
          chapter: Math.max(1, Math.min(currentBook.chapters, parsedTail.chapter)),
          startVerse: Math.max(1, parsedTail.startVerse),
          endVerse: Math.max(1, parsedTail.endVerse),
          versionCode,
        };
      }
    }
  }

  // 3. Book + Chapter/Verse reference (Unicode letter aware for localized names like Ŋmalɛ / Yohane / Mateo):
  const bookRefMatch =
    /^((?:[1-3](?:st|nd|rd)?|first|second|third|iii|ii|i)\s+\p{L}[\p{L}\p{M}\s.'’-]*|[1-3]?\p{L}[\p{L}\p{M}\s.'’-]*?)\s+((?:(?:chapters?|chap|ch)\.?\s*)?\d.*)$/iu.exec(
      cleaned
    );
  if (!bookRefMatch) return null;

  const matchedBook = findBibleBook(bookRefMatch[1], context?.extraBookAliases);
  if (!matchedBook) return null;

  const parsedTail = parseChapterVerseTail(bookRefMatch[2], matchedBook.chapters === 1);
  if (!parsedTail) return null;

  return {
    bookId: matchedBook.id,
    chapter: Math.max(1, Math.min(matchedBook.chapters, parsedTail.chapter)),
    startVerse: Math.max(1, parsedTail.startVerse),
    endVerse: Math.max(1, parsedTail.endVerse),
    versionCode,
  };
}

/**
 * Splits a long scripture text into clean broadcast-sized slides along sentence,
 * clause, or word boundaries. Returns a single-item array if already short.
 */
export function splitScriptureIntoSlides(
  scripture: BibleScriptureItem,
  maxChars = 190
): BibleScriptureItem[] {
  const limit = Math.max(80, Math.min(480, Math.round(maxChars)));

  const splitSingleText = (text: string): string[] => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    if (clean.length <= limit) return [clean];

    // Prefer sentence boundaries, then clause boundaries, then word boundaries
    const chunks: string[] = [];
    let remaining = clean;
    while (remaining.length > limit) {
      const windowSlice = remaining.slice(0, limit + 1);
      // 1. Sentence end near the second half of the window
      let splitAt = -1;
      for (const m of windowSlice.matchAll(/[.!?]["'”’)]?\s+/g)) {
        const endIdx = (m.index ?? 0) + m[0].length;
        if (endIdx >= limit * 0.45 && endIdx <= limit) splitAt = endIdx;
      }
      // 2. Clause boundary (; : , —)
      if (splitAt === -1) {
        for (const m of windowSlice.matchAll(/[;:,\u2014]["'”’)]?\s+/g)) {
          const endIdx = (m.index ?? 0) + m[0].length;
          if (endIdx >= limit * 0.45 && endIdx <= limit) splitAt = endIdx;
        }
      }
      // 3. Word boundary
      if (splitAt === -1) {
        const lastSpace = windowSlice.lastIndexOf(' ');
        splitAt = lastSpace > limit * 0.3 ? lastSpace + 1 : limit;
      }
      const part = remaining.slice(0, splitAt).trim();
      if (part) chunks.push(part);
      remaining = remaining.slice(splitAt).trim();
    }
    if (remaining) chunks.push(remaining);
    return chunks;
  };

  // Multi-verse range: pack whole verses first, splitting individual long verses if needed
  if (scripture.rawVerses && scripture.rawVerses.length > 1) {
    const slideRawGroups: { verse: number; text: string; html?: string }[][] = [];
    let curGroup: { verse: number; text: string; html?: string }[] = [];
    let curLen = 0;

    for (const rv of scripture.rawVerses) {
      const vLen = rv.text.length + 4;
      if (curGroup.length > 0 && curLen + vLen > limit) {
        slideRawGroups.push(curGroup);
        curGroup = [];
        curLen = 0;
      }
      if (rv.text.length > limit) {
        if (curGroup.length > 0) {
          slideRawGroups.push(curGroup);
          curGroup = [];
          curLen = 0;
        }
        const parts = splitSingleText(rv.text);
        for (const p of parts) {
          slideRawGroups.push([{ verse: rv.verse, text: p }]);
        }
      } else {
        curGroup.push(rv);
        curLen += vLen;
      }
    }
    if (curGroup.length > 0) slideRawGroups.push(curGroup);

    if (slideRawGroups.length <= 1) {
      return [{ ...scripture, slideIndex: 0, totalSlides: 1 }];
    }

    return slideRawGroups.map((group, idx) => ({
      ...scripture,
      id: `${scripture.id}-s${idx}`,
      text: group.map((g) => g.text).join(' '),
      html: group.some((g) => Boolean(g.html))
        ? group.map((g) => g.html || g.text).join(' ')
        : undefined,
      rawVerses: group,
      slideIndex: idx,
      totalSlides: slideRawGroups.length,
    }));
  }

  // Single verse
  const baseText =
    scripture.rawVerses && scripture.rawVerses.length === 1
      ? scripture.rawVerses[0].text
      : scripture.text;
  const parts = splitSingleText(baseText);
  if (parts.length <= 1) {
    return [{ ...scripture, slideIndex: 0, totalSlides: 1 }];
  }

  return parts.map((part, idx) => ({
    ...scripture,
    id: `${scripture.id}-s${idx}`,
    text: part,
    html: undefined,
    rawVerses: [{ verse: scripture.startVerse, text: part }],
    slideIndex: idx,
    totalSlides: parts.length,
  }));
}

export const INITIAL_BIBLE_DISPLAY_STATE: BibleDisplayState = {
  active: false,
  version: 'KJV',
  layout: 'lower-third',
  fontScale: 'md',
  verseFontScale: 'md',
  bgOpacity: 0.88,
  accentColor: '#8B5CF6',
  showVersionBadge: true,
  showVerseNumber: true,
  scripture: {
    id: 'default-john-3-16',
    bookId: 43,
    bookName: 'John',
    chapter: 3,
    startVerse: 16,
    endVerse: 16,
    version: 'KJV',
    reference: 'John 3:16',
    text: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.',
    rawVerses: [
      {
        verse: 16,
        text: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.',
      },
    ],
  },
};
