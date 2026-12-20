/**
 * Importer for "Bible Show" style .bib files (Microsoft Access / Jet database).
 * Run in Electron's MAIN process (needs fs). Pure JS: no native modules.
 *
 * Tables: Bible (Book, Chapter, Verse, Scripture), Structure (book names),
 *         Titles (section headings), Footnotes, Info (key/value metadata).
 */
import fs from 'node:fs/promises';
import MDBReader from 'mdb-reader';

export interface BibMeta {
  name: string; shortName: string; language: string; copyright: string;
  description: string; protected: boolean; hasRedWords: boolean; raw: Record<string, string>;
}
export interface BibBook {
  number: number; title: string; abbreviation: string; fullTitle: string; chapterCount: number;
}
export interface BibVerse {
  verse: number;
  html: string;            // sanitized, ready for the renderer
  text: string;            // plain text, for lower-thirds / search
  title?: string;          // section heading that starts at this verse
  footnote?: string;
}
export interface BibBible {
  meta: BibMeta;
  books: BibBook[];
  /** chapters[book][chapter] -> verses (book/chapter are 1-based numbers) */
  chapters: Record<number, Record<number, BibVerse[]>>;
}

const MAGIC = 'Standard Jet DB'; // also 'Standard ACE DB' for newer Access files

export async function importBib(filePath: string): Promise<BibBible> {
  const buf = await fs.readFile(filePath);
  const head = buf.subarray(0, 32).toString('latin1');
  if (!head.includes(MAGIC) && !head.includes('Standard ACE DB')) {
    throw new Error('Not a Bible Show .bib file (not an Access database).');
  }
  const db = new MDBReader(buf);
  for (const t of ['Bible', 'Structure', 'Info']) {
    if (!db.getTableNames().includes(t)) throw new Error(`Missing table "${t}": unsupported .bib layout.`);
  }

  // ---- metadata
  const raw: Record<string, string> = {};
  for (const r of db.getTable('Info').getData()) raw[String(r.Parameter)] = r.Value == null ? '' : String(r.Value);
  const meta: BibMeta = {
    name: raw.BibleFullName || raw.BibleShortName || 'Untitled Bible',
    shortName: raw.BibleShortName || '', language: raw.Language || '',
    copyright: raw.Copyright || '', description: raw.Description || '',
    protected: raw.Protected === '1', hasRedWords: raw.RedWords === '1', raw,
  };

  // ---- books (ordered by BibPosition)
  const books: BibBook[] = db.getTable('Structure').getData()
    .map(r => ({
      number: Number(r.BibPosition), title: String(r.DisplayTitle ?? r.ListTitle ?? ''),
      abbreviation: String(r.Abbreviation ?? ''), fullTitle: String(r.FullTitle ?? ''),
      chapterCount: Number(r.Chapters ?? 0),
    }))
    .sort((a, b) => a.number - b.number);

  // ---- titles + footnotes, keyed "book:chapter:verse"
  const key = (b: unknown, c: unknown, v: unknown) => `${b}:${c}:${v}`;
  const titles = new Map<string, string>();
  if (db.getTableNames().includes('Titles'))
    for (const r of db.getTable('Titles').getData()) titles.set(key(r.Book, r.Chapter, r.Verse), String(r.Title ?? ''));
  const notes = new Map<string, string>();
  if (db.getTableNames().includes('Footnotes'))
    for (const r of db.getTable('Footnotes').getData()) notes.set(key(r.Book, r.Chapter, r.Verse), String(r.Footnote ?? ''));

  // ---- verses
  const chapters: BibBible['chapters'] = {};
  for (const r of db.getTable('Bible').getData()) {
    const b = Number(r.Book), c = Number(r.Chapter), v = Number(r.Verse);
    const scripture = String(r.Scripture ?? '');
    const k = key(b, c, v);
    ((chapters[b] ??= {})[c] ??= []).push({
      verse: v, html: toSafeHtml(scripture), text: toPlainText(scripture),
      title: titles.get(k), footnote: notes.get(k),
    });
  }
  for (const b of Object.values(chapters)) for (const ch of Object.values(b)) ch.sort((x, y) => x.verse - y.verse);

  return { meta, books, chapters };
}

/* ---------------- text helpers ---------------- */

const ENT: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const decode = (s: string) =>
  s
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, m => ENT[m] ?? m)
    .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => {
      const cp = parseInt(h, 16);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    })
    .replace(/&#(\d+);/g, (m, d) => {
      const cp = parseInt(d, 10);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    });

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * Bible Show .bib markup sanitizer.
 * Allowlists only:
 *  - <span class="woj"> (from class='Isus' / class="Isus" — words of Jesus)
 *  - <span class="indent"> (from padding / indent styles)
 *  - <i> (italics)
 *  - <br class="para"> (from <p> paragraph markers)
 *  - <sup class="fn">*</sup> (from footnote markers)
 * Preserves full UTF-8 characters (including Twi ɔ, ɛ, Ɔ, Ɛ).
 */
export function toSafeHtml(src: string): string {
  const input = String(src ?? '').replace(/\r\n?/g, '\n');
  const tagRe = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g;
  const openStack: string[] = [];
  let out = '';
  let lastIndex = 0;

  const pushText = (rawChunk: string) => {
    if (!rawChunk) return;
    const decoded = decode(rawChunk);
    const escaped = escapeHtml(decoded);
    // Render inline footnote asterisks as <sup class="fn">*</sup>
    out += escaped.replace(/\*+/g, m => `<sup class="fn">${m}</sup>`);
  };

  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(input)) !== null) {
    pushText(input.slice(lastIndex, match.index));
    lastIndex = tagRe.lastIndex;

    const fullTag = match[0];
    if (fullTag.startsWith('<!--')) continue;

    const isClose = fullTag.startsWith('</');
    const tag = (match[1] || '').toLowerCase();
    const attrs = match[2] || '';

    if (tag === 'p' || tag === 'br') {
      if (!isClose) out += '<br class="para">';
      continue;
    }

    if (tag === 'i' || tag === 'em') {
      if (isClose) {
        const idx = openStack.lastIndexOf('i');
        if (idx !== -1) {
          while (openStack.length > idx) out += `</${openStack.pop()}>`;
        }
      } else {
        openStack.push('i');
        out += '<i>';
      }
      continue;
    }

    if (tag === 'sup') {
      if (isClose) {
        const idx = openStack.lastIndexOf('sup');
        if (idx !== -1) {
          while (openStack.length > idx) out += `</${openStack.pop()}>`;
        }
      } else {
        openStack.push('sup');
        out += '<sup class="fn">';
      }
      continue;
    }

    if (tag === 'span' || tag === 'font' || tag === 'div') {
      if (isClose) {
        const idx = openStack.lastIndexOf('span');
        if (idx !== -1) {
          while (openStack.length > idx) out += `</${openStack.pop()}>`;
        }
      } else {
        // Bible Show encodes Words of Jesus with class='Isus'
        const isWoj = /class\s*=\s*['"]?\s*isus\b/i.test(attrs) || /class\s*=\s*['"]?\s*woj\b/i.test(attrs);
        const isIndent = /padding(?:-left)?\s*:/i.test(attrs) || /class\s*=\s*['"]?\s*indent\b/i.test(attrs);
        if (isWoj) {
          openStack.push('span');
          out += '<span class="woj">';
        } else if (isIndent) {
          openStack.push('span');
          out += '<span class="indent">';
        }
      }
    }
  }

  pushText(input.slice(lastIndex));

  while (openStack.length > 0) {
    out += `</${openStack.pop()}>`;
  }

  return out.replace(/^(?:<br class="para">\s*)+|(?:<br class="para">\s*)+$/g, '').trim();
}

export function toPlainText(src: string): string {
  const input = String(src ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\/?(?:p|br|div)\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  return decode(input)
    .replace(/\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
