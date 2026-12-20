import { SongItem } from '../types/broadcast';
import { splitLyricsIntoSlides } from '../data/songsData';
import { rtfToPlainText } from './rtfParser';

function isSqliteHeader(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 16) return false;
  const header = new TextDecoder('ascii').decode(new Uint8Array(buf, 0, 15));
  return header === 'SQLite format 3';
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function titleFromFilename(fileName: string): string {
  return (
    fileName
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Untitled Song'
  );
}

function parsePlainOrRtfSong(rawText: string, fileName: string, isRtf: boolean): SongItem | null {
  const plain = isRtf ? rtfToPlainText(rawText) : rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!plain) return null;

  let title = titleFromFilename(fileName);
  let author: string | undefined;
  let body = plain;

  const lines = plain.split('\n');
  // Detect optional Title / Author metadata header lines (e.g. "Title: Amazing Grace" or "Author: John Newton")
  let consumed = 0;
  for (let i = 0; i < Math.min(4, lines.length); i++) {
    const l = lines[i].trim();
    const titleMatch = /^title\s*:\s*(.+)$/i.exec(l);
    const authorMatch = /^(?:author|artist|writer|by)\s*:\s*(.+)$/i.exec(l);
    if (titleMatch) {
      title = titleMatch[1].trim();
      consumed = i + 1;
    } else if (authorMatch) {
      author = authorMatch[1].trim();
      consumed = i + 1;
    } else if (l === '') {
      if (consumed > 0) consumed = i + 1;
      break;
    } else {
      break;
    }
  }

  if (consumed > 0) {
    body = lines.slice(consumed).join('\n').trim();
  }

  const slides = splitLyricsIntoSlides(body || plain);
  return {
    id: `song-imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    author,
    source: fileName,
    slides,
  };
}

function extractSongsFromBinaryFallback(buf: ArrayBuffer, fileName: string): SongItem[] {
  // Fallback for legacy EasyWorship 2009 Paradox Songs.db / Songs.mb blobs containing embedded {\rtf1 ...} blocks
  const latin = new TextDecoder('latin1').decode(buf);
  const songs: SongItem[] = [];
  let idx = 0;
  let count = 0;

  while (idx < latin.length && count < 400) {
    const rtfStart = latin.indexOf('{\\rtf', idx);
    if (rtfStart === -1) break;

    let depth = 0;
    let end = rtfStart;
    while (end < latin.length) {
      const ch = latin[end];
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          end++;
          break;
        }
      }
      end++;
    }

    const rtfChunk = latin.slice(rtfStart, end);
    const plain = rtfToPlainText(rtfChunk);
    if (plain.length >= 12) {
      const firstLine = plain.split('\n').find((l) => l.trim().length > 0) || `Imported Song ${count + 1}`;
      const title = firstLine.replace(/^\[|\]$/g, '').trim().slice(0, 64);
      songs.push({
        id: `song-ew-${Date.now()}-${count}`,
        title,
        source: fileName,
        slides: splitLyricsIntoSlides(plain),
      });
      count++;
    }
    idx = Math.max(rtfStart + 5, end);
  }

  return songs;
}

/**
 * Imports one or more song files:
 * - Song databases: Songs.db, SongWords.db, *.db, *.sqlite (supports selecting Songs.db + SongWords.db together!)
 * - Text & RTF files: .txt, .rtf
 * - JSON song lists: .json
 */
export async function importSongFiles(files: File[]): Promise<SongItem[]> {
  const dbPayloads: { fileName: string; dataBase64: string; buffer: ArrayBuffer }[] = [];
  const importedSongs: SongItem[] = [];

  for (const file of files) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const buf = await file.arrayBuffer();

    if (ext === 'db' || ext === 'sqlite' || ext === 'sqlite3' || ext === 'mb' || isSqliteHeader(buf)) {
      if (isSqliteHeader(buf)) {
        dbPayloads.push({
          fileName: file.name,
          dataBase64: arrayBufferToBase64(buf),
          buffer: buf,
        });
      } else {
        // Legacy Paradox .db/.mb or plain-text .db fallback
        const extracted = extractSongsFromBinaryFallback(buf, file.name);
        if (extracted.length > 0) {
          importedSongs.push(...extracted);
        } else {
          const text = new TextDecoder('utf-8', { fatal: false }).decode(buf);
          const single = parsePlainOrRtfSong(text, file.name, text.trimStart().startsWith('{\\rtf'));
          if (single) importedSongs.push(single);
        }
      }
      continue;
    }

    if (ext === 'docx' || ext === 'doc') {
      const res = await fetch('/api/import/song-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          dataBase64: arrayBufferToBase64(buf),
        }),
      });
      const payload = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !payload.text) {
        throw new Error(payload.error || `Could not extract lyrics from "${file.name}".`);
      }
      const isRtfDoc = payload.text.trimStart().startsWith('{\\rtf');
      const parsed = parsePlainOrRtfSong(payload.text, file.name, isRtfDoc);
      if (parsed) importedSongs.push(parsed);
      continue;
    }

    if (ext === 'rtf') {
      const text = new TextDecoder('latin1').decode(buf);
      const parsed = parsePlainOrRtfSong(text, file.name, true);
      if (parsed) importedSongs.push(parsed);
      continue;
    }

    if (ext === 'json') {
      const text = new TextDecoder('utf-8').decode(buf);
      try {
        const json = JSON.parse(text) as unknown;
        const list = Array.isArray(json) ? json : [json];
        for (const item of list) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          const title = String(rec.title || rec.name || titleFromFilename(file.name)).trim();
          const author = rec.author ? String(rec.author) : undefined;
          const rawLyrics = typeof rec.lyrics === 'string' ? rec.lyrics : typeof rec.words === 'string' ? rec.words : '';
          if (Array.isArray(rec.slides) && rec.slides.length > 0) {
            importedSongs.push({
              id: `song-json-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              title,
              author,
              source: file.name,
              slides: (rec.slides as { label?: string; lines?: string[]; text?: string }[]).map(
                (s, i) => ({
                  id: `slide-${i + 1}`,
                  label: s.label || `Slide ${i + 1}`,
                  lines: Array.isArray(s.lines)
                    ? s.lines.map(String)
                    : String(s.text || '').split('\n'),
                })
              ),
            });
          } else if (rawLyrics.trim()) {
            importedSongs.push({
              id: `song-json-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              title,
              author,
              source: file.name,
              slides: splitLyricsIntoSlides(
                rawLyrics.trimStart().startsWith('{\\rtf') ? rtfToPlainText(rawLyrics) : rawLyrics
              ),
            });
          }
        }
      } catch {
        // Fallback to plain text if JSON invalid
        const parsed = parsePlainOrRtfSong(text, file.name, false);
        if (parsed) importedSongs.push(parsed);
      }
      continue;
    }

    // Default: .txt or lyrics text file
    const text = new TextDecoder('utf-8', { fatal: false }).decode(buf);
    const parsed = parsePlainOrRtfSong(text, file.name, text.trimStart().startsWith('{\\rtf'));
    if (parsed) importedSongs.push(parsed);
  }

  // Send SQLite .db files (e.g., Songs.db, SongWords.db, or both paired) to server importer
  if (dbPayloads.length > 0) {
    const res = await fetch('/api/import/songs-db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        files: dbPayloads.map((p) => ({
          fileName: p.fileName,
          dataBase64: p.dataBase64,
        })),
      }),
    });
    const data = (await res.json()) as {
      songs?: Array<{
        title: string;
        author?: string;
        copyright?: string;
        ccli?: string;
        words: string;
        slides?: Array<{ label?: string; lines: string[]; text?: string }>;
        source?: string;
      }>;
      warnings?: string[];
      error?: string;
    };
    if (!res.ok || !Array.isArray(data.songs)) {
      throw new Error(data.error || 'Could not import SQLite song database.');
    }
    for (let i = 0; i < data.songs.length; i++) {
      const row = data.songs[i];
      const rawWords = row.words || '';
      const plainWords = rawWords.trimStart().startsWith('{\\rtf')
        ? rtfToPlainText(rawWords)
        : rawWords;
      const mappedSlides =
        Array.isArray(row.slides) && row.slides.length > 0
          ? row.slides.map((sl, si) => ({
              id: `sl-${Date.now()}-${i}-${si}-${Math.random().toString(36).slice(2, 5)}`,
              label: sl.label?.trim() || `Slide ${si + 1}`,
              lines:
                Array.isArray(sl.lines) && sl.lines.length > 0
                  ? sl.lines
                  : (sl.text || '').split('\n').filter((l) => l.length > 0),
            }))
          : splitLyricsIntoSlides(plainWords || row.title);
      importedSongs.push({
        id: `song-db-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        title: row.title || `Imported Song ${i + 1}`,
        author: row.author || undefined,
        ccli: row.ccli || undefined,
        source: row.source || 'Songs.db',
        slides: mappedSlides,
      });
    }
  }

  if (importedSongs.length === 0) {
    throw new Error(
      'No songs or lyrics could be extracted. Try selecting Songs.db + SongWords.db, or .txt / .rtf lyric files.'
    );
  }

  return importedSongs;
}
