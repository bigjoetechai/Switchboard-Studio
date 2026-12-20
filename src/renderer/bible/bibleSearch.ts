import type { BibBible, BibBook, BibVerse } from './bibleClient';

/**
 * Normalize text for case- and diacritic-insensitive matching while preserving
 * non-Latin / Ghanaian Twi letters such as ɔ, ɛ, Ɔ, Ɛ.
 */
export function normalizeForSearch(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ParsedBibReference {
  book: BibBook;
  chapter: number;
  startVerse: number;
  endVerse: number;
}

export interface BibSearchHit {
  book: BibBook;
  chapter: number;
  verse: BibVerse;
}

export interface VerseSlideChunk {
  html: string;
  text: string;
  index: number;
  total: number;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchBookFromName(books: BibBook[], rawBook: string): BibBook | null {
  const needle = normalizeForSearch(rawBook).replace(/\./g, '');
  if (!needle) return null;

  const candidates = books.map((book) => ({
    book,
    names: [book.title, book.fullTitle, book.abbreviation]
      .map((n) => normalizeForSearch(n).replace(/\./g, ''))
      .filter(Boolean),
  }));

  // 1. Exact match on title, fullTitle, or abbreviation
  for (const c of candidates) {
    if (c.names.some((n) => n === needle)) return c.book;
  }
  // 2. Prefix match (prefer shortest matching label)
  const prefixMatches = candidates.filter((c) => c.names.some((n) => n.startsWith(needle)));
  if (prefixMatches.length > 0) {
    prefixMatches.sort((a, b) => a.names[0].length - b.names[0].length);
    return prefixMatches[0].book;
  }
  // 3. Substring match for flexible localized names (e.g. "1 Mose" / "Yohane")
  const subMatches = candidates.filter((c) => c.names.some((n) => n.includes(needle)));
  if (subMatches.length > 0) {
    subMatches.sort((a, b) => a.names[0].length - b.names[0].length);
    return subMatches[0].book;
  }
  return null;
}

/**
 * Parse scripture references against the currently loaded Bible's Structure titles.
 * Supports: "Yohane 3:16", "1 Mose 1:1-5", "1 Mose 1 1-5", "Yoh 3".
 */
export function parseBibReference(rawQuery: string, books: BibBook[]): ParsedBibReference | null {
  const q = String(rawQuery || '').trim();
  if (!q || books.length === 0) return null;

  const m = q.match(/^([1-3]?\s*[^\d:]+?)\s+(\d+)(?:\s*[:., ]\s*(\d+)(?:\s*[-–]\s*(\d+))?)?$/u);
  if (!m) return null;

  const book = matchBookFromName(books, m[1]);
  if (!book) return null;

  const chapter = Math.max(1, parseInt(m[2], 10) || 1);
  const startVerse = m[3] ? Math.max(1, parseInt(m[3], 10) || 1) : 1;
  const endVerse = m[4] ? Math.max(startVerse, parseInt(m[4], 10) || startVerse) : startVerse;

  return { book, chapter, startVerse, endVerse };
}

/**
 * Diacritic-insensitive plain-text search across all books & chapters in a loaded .bib.
 * Keeps Twi characters (ɔ, ɛ) intact for accurate matching.
 */
export function searchBibText(bible: BibBible, query: string, limit = 80): BibSearchHit[] {
  const needle = normalizeForSearch(query);
  if (needle.length < 2) return [];

  const tokens = needle.split(' ').filter(Boolean);
  const exact: BibSearchHit[] = [];
  const allTokens: BibSearchHit[] = [];
  const bookByNum = new Map<number, BibBook>(bible.books.map((b) => [b.number, b]));

  for (const book of bible.books) {
    const chMap = bible.chapters[book.number];
    if (!chMap) continue;
    const chNums = Object.keys(chMap).map(Number).sort((a, b) => a - b);
    for (const ch of chNums) {
      const verses = chMap[ch] || [];
      for (const verse of verses) {
        const hay = normalizeForSearch(verse.text);
        if (hay.includes(needle)) {
          exact.push({ book: bookByNum.get(book.number) || book, chapter: ch, verse });
        } else if (tokens.length > 1 && tokens.every((t) => hay.includes(t))) {
          allTokens.push({ book: bookByNum.get(book.number) || book, chapter: ch, verse });
        }
        if (exact.length + allTokens.length >= limit * 2) break;
      }
      if (exact.length + allTokens.length >= limit * 2) break;
    }
    if (exact.length + allTokens.length >= limit * 2) break;
  }

  return [...exact, ...allTokens].slice(0, limit);
}

/**
 * Format a Bible reference string (e.g. "Yohane 3:16 · AKNA" or "1 Mose 1:1-5 · AKNA").
 */
export function formatBibReference(
  bookTitle: string,
  chapter: number,
  startVerse: number,
  endVerse: number,
  shortName?: string
): string {
  const range = endVerse > startVerse ? `${startVerse}-${endVerse}` : `${startVerse}`;
  const base = `${bookTitle} ${chapter}:${range}`;
  return shortName ? `${base} · ${shortName}` : base;
}

/**
 * Split a long verse (or verse range) across readable slides while preserving
 * balanced inline HTML formatting (.woj, .indent, i, sup.fn).
 */
export function splitVerseIntoSlides(
  html: string,
  text: string,
  maxChars: number
): VerseSlideChunk[] {
  const cleanText = String(text || '').trim();
  const cleanHtml = String(html || '').trim() || cleanText;
  if (!maxChars || maxChars <= 0 || cleanText.length <= maxChars) {
    return [{ html: cleanHtml, text: cleanText, index: 0, total: 1 }];
  }

  // Tokenize sanitized HTML into tags and text segments
  const tokens = cleanHtml.match(/(<[^>]+>|[^<]+)/g) || [cleanHtml];
  const openTags: string[] = [];
  const chunks: { html: string; text: string }[] = [];
  let curHtml = '';
  let curText = '';
  let curLen = 0;

  const closingFor = (tagList: string[]) =>
    [...tagList]
      .reverse()
      .map((t) => {
        const name = (t.match(/^<([a-zA-Z]+)/) || [])[1];
        return name ? `</${name}>` : '';
      })
      .join('');

  const flush = () => {
    const trimmedText = curText.trim();
    if (!trimmedText) return;
    chunks.push({
      html: `${curHtml.trim()}${closingFor(openTags)}`,
      text: trimmedText,
    });
    curHtml = openTags.join('');
    curText = '';
    curLen = 0;
  };

  for (const tok of tokens) {
    if (tok.startsWith('<')) {
      if (/^<br\b/i.test(tok)) {
        if (curLen >= maxChars * 0.55) {
          flush();
        } else {
          curHtml += tok;
          curText += ' ';
        }
        continue;
      }
      if (tok.startsWith('</')) {
        const name = (tok.match(/^<\/([a-zA-Z]+)/) || [])[1]?.toLowerCase();
        for (let i = openTags.length - 1; i >= 0; i--) {
          const openName = (openTags[i].match(/^<([a-zA-Z]+)/) || [])[1]?.toLowerCase();
          if (openName === name) {
            openTags.splice(i, 1);
            break;
          }
        }
        curHtml += tok;
      } else {
        openTags.push(tok);
        curHtml += tok;
      }
      continue;
    }

    // Split text token on word boundaries so words never break mid-character
    const words = tok.match(/\S+\s*|\s+/g) || [tok];
    for (const w of words) {
      if (curLen > 0 && curLen + w.length > maxChars) {
        // Prefer breaking nicely when we already have reasonable content
        const endsSentence = /[.!?;:»”"]\s*$/.test(curText);
        if (endsSentence || curLen >= maxChars * 0.6) {
          flush();
        } else if (curLen + w.length > maxChars * 1.15) {
          flush();
        }
      }
      curHtml += w;
      curText += w;
      curLen += w.length;
    }
  }
  flush();

  if (chunks.length === 0) {
    return [{ html: cleanHtml, text: cleanText, index: 0, total: 1 }];
  }

  return chunks.map((c, idx) => ({
    html: c.html,
    text: c.text,
    index: idx,
    total: chunks.length,
  }));
}

export function highlightPlainMatch(text: string, query: string): string {
  const clean = String(query || '').trim();
  if (!clean) return text;
  const re = new RegExp(`(${escapeRegExp(clean)})`, 'ig');
  return text.replace(re, '$1');
}
