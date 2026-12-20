import { BIBLE_BOOKS } from '../data/bibleData';
import { ImportedBibleVersion } from '../types/broadcast';

export type BibleCipherMode = 'auto' | 'aes-256-cbc' | 'aes-128-cbc' | 'rc4' | 'xor' | 'zlib-scan';

export interface BibleFileDiagnostics {
  fileName: string;
  sizeBytes: number;
  headerHex: string;
  headerAscii: string;
  entropy: number;
  detectedType: string;
  attemptedMethods: string[];
}

export interface BibleImportOptions {
  passphrase?: string;
  cipherMode?: BibleCipherMode;
  /** Optional JS byte-transform expression/body: receives `bytes` (Uint8Array) and returns Uint8Array | number[] */
  customScript?: string;
}

export class BibleImportError extends Error {
  diagnostics?: BibleFileDiagnostics;
  constructor(message: string, diagnostics?: BibleFileDiagnostics) {
    super(message);
    this.name = 'BibleImportError';
    this.diagnostics = diagnostics;
  }
}

function resolveBookId(rawNameOrNum: string | number): number | null {
  if (typeof rawNameOrNum === 'number') {
    return rawNameOrNum >= 1 && rawNameOrNum <= 66 ? rawNameOrNum : null;
  }
  const trimmed = rawNameOrNum.trim();
  if (/^\d+$/.test(trimmed)) {
    const n = parseInt(trimmed, 10);
    return n >= 1 && n <= 66 ? n : null;
  }

  const lower = trimmed.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
  const compact = lower.replace(/\s+/g, '');

  const match = BIBLE_BOOKS.find((b) => {
    const bName = b.name.toLowerCase();
    const bCompact = bName.replace(/\s+/g, '');
    if (bName === lower || bCompact === compact) return true;
    if (b.aliases.some((a) => a === lower || a.replace(/\s+/g, '') === compact)) return true;
    return compact.length >= 3 && bCompact.startsWith(compact);
  });

  return match ? match.id : null;
}

function cleanText(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function addVerse(
  books: Record<number, Record<number, { verse: number; text: string }[]>>,
  bookId: number,
  chapter: number,
  verse: number,
  text: string
): boolean {
  const cleaned = cleanText(text);
  if (!cleaned || bookId < 1 || bookId > 66 || chapter < 1 || verse < 1) return false;
  if (!books[bookId]) books[bookId] = {};
  if (!books[bookId][chapter]) books[bookId][chapter] = [];
  const arr = books[bookId][chapter];
  const existing = arr.find((v) => v.verse === verse);
  if (existing) {
    existing.text = cleaned;
    return false;
  }
  arr.push({ verse, text: cleaned });
  return true;
}

function finalizeBooks(
  books: Record<number, Record<number, { verse: number; text: string }[]>>
): number {
  let total = 0;
  for (const bKey of Object.keys(books)) {
    const chMap = books[Number(bKey)];
    for (const cKey of Object.keys(chMap)) {
      chMap[Number(cKey)].sort((a, b) => a.verse - b.verse);
      total += chMap[Number(cKey)].length;
    }
  }
  return total;
}

function deriveCodeAndName(fileName: string, detectedName?: string): { code: string; name: string } {
  const base = fileName.replace(/\.[^.]+$/, '').trim() || 'CUSTOM';
  const name = (detectedName || base).trim();
  const shortTokens = base
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let code =
    shortTokens.length === 1 && shortTokens[0].length <= 8
      ? shortTokens[0].toUpperCase()
      : shortTokens
          .map((t) => t[0])
          .join('')
          .toUpperCase()
          .slice(0, 6);
  if (code.length < 2) {
    code = base.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'IMP';
  }
  return { code, name };
}

function repairXmlEntities(xml: string): string {
  return xml.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;');
}

function parseXmlBible(xmlText: string, fileName: string): ImportedBibleVersion | null {
  const parser = new DOMParser();
  const doc = parser.parseFromString(repairXmlEntities(xmlText), 'application/xml');
  if (doc.querySelector('parsererror')) {
    return null;
  }

  const books: Record<number, Record<number, { verse: number; text: string }[]>> = {};
  const bookNames: Record<number, string> = {};
  const bookAbbreviations: Record<number, string> = {};
  const root = doc.documentElement;
  const detectedName =
    root.getAttribute('biblename') ||
    root.getAttribute('name') ||
    root.getAttribute('title') ||
    doc.querySelector('INFORMATION > title, title')?.textContent?.trim() ||
    undefined;

  // 1. Zefania / Beblia / OpenSong / EasySlides / HolyBible XML
  const bookNodes = Array.from(
    doc.querySelectorAll('BIBLEBOOK, biblebook, book, Book, BOOK, b[n], b[name], b[id], div[type="book"]')
  );

  bookNodes.forEach((bNode, bIdx) => {
    const rawBookAttr =
      bNode.getAttribute('bnumber') ||
      bNode.getAttribute('number') ||
      bNode.getAttribute('n') ||
      bNode.getAttribute('id') ||
      bNode.getAttribute('osisID') ||
      bNode.getAttribute('bname') ||
      bNode.getAttribute('name') ||
      bNode.getAttribute('short') ||
      String(bIdx + 1);
    const bookId = resolveBookId(rawBookAttr);
    if (!bookId) return;
    const localName = (
      bNode.getAttribute('bname') ||
      bNode.getAttribute('name') ||
      ''
    ).trim();
    const localAbbrev = (bNode.getAttribute('bsname') || bNode.getAttribute('short') || '').trim();
    if (localName) bookNames[bookId] = localName;
    if (localAbbrev) bookAbbreviations[bookId] = localAbbrev;

    const chNodes = Array.from(bNode.querySelectorAll('CHAPTER, chapter, Chapter, c[n], c[number], c[id]'));
    chNodes.forEach((cNode, cIdx) => {
      const rawChAttr =
        cNode.getAttribute('cnumber') ||
        cNode.getAttribute('number') ||
        cNode.getAttribute('n') ||
        cNode.getAttribute('id') ||
        cNode.getAttribute('osisID') ||
        String(cIdx + 1);
      const chMatch = /(\d+)$/.exec(rawChAttr.trim());
      const chNum = chMatch ? parseInt(chMatch[1], 10) : cIdx + 1;

      const vNodes = Array.from(cNode.querySelectorAll('VERS, vers, verse, Verse, v, V'));
      vNodes.forEach((vNode, vIdx) => {
        const rawVAttr =
          vNode.getAttribute('vnumber') ||
          vNode.getAttribute('number') ||
          vNode.getAttribute('n') ||
          vNode.getAttribute('id') ||
          vNode.getAttribute('osisID') ||
          String(vIdx + 1);
        const vMatch = /(\d+)$/.exec(rawVAttr.trim());
        const vNum = vMatch ? parseInt(vMatch[1], 10) : vIdx + 1;
        const vText = vNode.textContent || '';
        addVerse(books, bookId, chNum, vNum, vText);
      });
    });
  });

  // 2. Flat OSIS / verse-with-osisID XML fallback (<verse osisID="Gen.1.1">...)
  let verseCount = finalizeBooks(books);
  if (verseCount === 0) {
    const flatVerses = Array.from(doc.querySelectorAll('verse[osisID], v[id], VERS[id]'));
    for (const vNode of flatVerses) {
      const refAttr = vNode.getAttribute('osisID') || vNode.getAttribute('id') || '';
      const parts = refAttr.split(/[.:]/);
      if (parts.length >= 3) {
        const bookId = resolveBookId(parts[0]);
        const chNum = parseInt(parts[1], 10);
        const vNum = parseInt(parts[2], 10);
        if (bookId && Number.isFinite(chNum) && Number.isFinite(vNum)) {
          addVerse(books, bookId, chNum, vNum, vNode.textContent || '');
        }
      }
    }
    verseCount = finalizeBooks(books);
  }

  if (verseCount === 0) return null;
  const { code, name } = deriveCodeAndName(fileName, detectedName);
  return {
    code,
    name,
    sourceFile: fileName,
    importedAt: new Date().toISOString(),
    verseCount,
    ...(Object.keys(bookNames).length > 0 ? { bookNames } : {}),
    ...(Object.keys(bookAbbreviations).length > 0 ? { bookAbbreviations } : {}),
    books,
  };
}

function parseJsonBible(rawText: string, fileName: string): ImportedBibleVersion | null {
  try {
    const data = JSON.parse(rawText) as unknown;
    const books: Record<number, Record<number, { verse: number; text: string }[]>> = {};

    if (Array.isArray(data)) {
      for (let i = 0; i < data.length; i++) {
        const entry = data[i] as Record<string, unknown>;
        if (!entry || typeof entry !== 'object') continue;

        if ('verse' in entry && 'text' in entry) {
          const bId = resolveBookId(
            (entry.book as string | number) ?? (entry.book_id as number) ?? (entry.b as number)
          );
          const ch = Number(entry.chapter ?? entry.c);
          const vs = Number(entry.verse ?? entry.v);
          const txt = String(entry.text ?? entry.t ?? '');
          if (bId && Number.isFinite(ch) && Number.isFinite(vs)) {
            addVerse(books, bId, ch, vs, txt);
          }
        } else if (Array.isArray(entry.chapters)) {
          const bId = resolveBookId((entry.name as string) || (entry.abbrev as string) || i + 1);
          if (!bId) continue;
          (entry.chapters as unknown[]).forEach((chArr, cIdx) => {
            if (Array.isArray(chArr)) {
              chArr.forEach((vText, vIdx) => {
                if (typeof vText === 'string') {
                  addVerse(books, bId, cIdx + 1, vIdx + 1, vText);
                }
              });
            }
          });
        }
      }
    } else if (data && typeof data === 'object') {
      const obj = data as Record<string, unknown>;
      if (Array.isArray(obj.verses)) {
        for (const v of obj.verses as Record<string, unknown>[]) {
          const bId = resolveBookId((v.book as string | number) ?? (v.book_name as string) ?? 0);
          const ch = Number(v.chapter);
          const vs = Number(v.verse);
          const txt = String(v.text ?? '');
          if (bId && Number.isFinite(ch) && Number.isFinite(vs)) {
            addVerse(books, bId, ch, vs, txt);
          }
        }
      } else if (Array.isArray(obj.Books)) {
        (
          obj.Books as Array<{
            Name?: string;
            Chapters?: Array<{ Verses?: Array<{ Text?: string; ID?: number }> }>;
          }>
        ).forEach((bk, bIdx) => {
          const bId = resolveBookId(bk.Name || bIdx + 1);
          if (!bId || !Array.isArray(bk.Chapters)) return;
          bk.Chapters.forEach((chObj, cIdx) => {
            if (!Array.isArray(chObj.Verses)) return;
            chObj.Verses.forEach((vObj, vIdx) => {
              if (typeof vObj.Text === 'string') {
                addVerse(books, bId, cIdx + 1, vObj.ID || vIdx + 1, vObj.Text);
              }
            });
          });
        });
      } else {
        for (const [bookKey, chObj] of Object.entries(obj)) {
          const bId = resolveBookId(bookKey);
          if (!bId || !chObj || typeof chObj !== 'object') continue;
          for (const [chKey, vObj] of Object.entries(chObj as Record<string, unknown>)) {
            const ch = parseInt(chKey, 10);
            if (!Number.isFinite(ch) || !vObj || typeof vObj !== 'object') continue;
            for (const [vKey, vVal] of Object.entries(vObj as Record<string, unknown>)) {
              const vs = parseInt(vKey, 10);
              if (Number.isFinite(vs) && typeof vVal === 'string') {
                addVerse(books, bId, ch, vs, vVal);
              }
            }
          }
        }
      }
    }

    const verseCount = finalizeBooks(books);
    if (verseCount === 0) return null;
    const { code, name } = deriveCodeAndName(fileName);
    return {
      code,
      name,
      sourceFile: fileName,
      importedAt: new Date().toISOString(),
      verseCount,
      books,
    };
  } catch {
    return null;
  }
}

function arrayBufferToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function applyCustomByteScript(bytes: Uint8Array, scriptBody: string): Uint8Array {
  const trimmed = scriptBody.trim();
  if (!trimmed) return bytes;
  // Support either a return expression or full function body using `bytes`
  const wrapped = trimmed.includes('return ') ? trimmed : `return (${trimmed});`;
  // eslint-disable-next-line no-new-func
  const fn = new Function('bytes', wrapped) as (b: Uint8Array) => unknown;
  const result = fn(new Uint8Array(bytes));
  if (result instanceof Uint8Array) return result;
  if (result instanceof ArrayBuffer) return new Uint8Array(result);
  if (Array.isArray(result)) return Uint8Array.from(result.map((n) => Number(n) & 0xff));
  if (typeof result === 'string') return new TextEncoder().encode(result);
  throw new Error('Custom script must return a Uint8Array, ArrayBuffer, byte array, or string.');
}

function isBinaryContainer(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  // SQLite 3
  if (
    bytes.length >= 15 &&
    new TextDecoder('ascii').decode(bytes.subarray(0, 15)) === 'SQLite format 3'
  ) {
    return true;
  }
  // ZIP (PK\x03\x04)
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return true;
  }
  // GZIP (1F 8B)
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    return true;
  }
  // Zlib (78 01 / 78 5E / 78 9C / 78 DA)
  if (
    bytes[0] === 0x78 &&
    (bytes[1] === 0x01 || bytes[1] === 0x5e || bytes[1] === 0x9c || bytes[1] === 0xda)
  ) {
    return true;
  }
  return false;
}

/**
 * Universal Bible importer supporting:
 * - Zefania / OSIS / OpenSong / EasySlides / Beblia / USFX .xml
 * - Encrypted, XOR/Shift-obfuscated, ZIP, GZIP, Zlib, Embedded-Zlib, Base64, RTF, and 31,102-line .bib / .ewb / .ont
 * - SQLite3 .bib / .ewb / .db / .sqlite / .bblx / .bbli (including MyBible 10..730, e-Sword RTF/BLOB, BBCCCVVV)
 * - Optional passphrase/cipher decryption or custom JS byte-transform script
 */
export async function importBibleFile(
  file: File,
  options: BibleImportOptions = {}
): Promise<ImportedBibleVersion> {
  const rawBuffer = await file.arrayBuffer();
  let bytes: Uint8Array = new Uint8Array(rawBuffer);

  if (options.customScript && options.customScript.trim()) {
    try {
      bytes = applyCustomByteScript(bytes, options.customScript);
    } catch (err: unknown) {
      throw new BibleImportError(
        `Custom script error: ${err instanceof Error ? err.message : 'Invalid script'}`
      );
    }
  }

  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const hasExplicitDecrypt =
    Boolean(options.passphrase?.trim()) ||
    (Boolean(options.cipherMode) && options.cipherMode !== 'auto');

  // 1. Fast client-side path ONLY for clean plain-text XML / JSON when no decryption options are forced
  if (!hasExplicitDecrypt && !isBinaryContainer(bytes) && (ext === 'xml' || ext === 'osis' || ext === 'usfx' || ext === 'json')) {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/\0+/g, '\n').trim();
    if (ext === 'json' || text.startsWith('{') || text.startsWith('[')) {
      const parsed = parseJsonBible(text, file.name);
      if (parsed) return parsed;
    } else if (text.includes('<')) {
      const xmlStart = text.indexOf('<');
      const parsed = parseXmlBible(text.slice(xmlStart), file.name);
      if (parsed) return parsed;
    }
  }

  // 2. Send to server-side Universal Decryption, Decompression & SQLite/XML/Text Bible Engine
  const res = await fetch('/api/import/bible-file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: file.name,
      dataBase64: arrayBufferToBase64(bytes),
      passphrase: options.passphrase || '',
      cipherMode: options.cipherMode || 'auto',
    }),
  });

  const payload = (await res.json()) as {
    bible?: ImportedBibleVersion;
    error?: string;
    diagnostics?: BibleFileDiagnostics;
  };

  if (!res.ok || !payload.bible) {
    throw new BibleImportError(
      payload.error || `Could not decode Bible verses in "${file.name}".`,
      payload.diagnostics
    );
  }

  return payload.bible;
}
