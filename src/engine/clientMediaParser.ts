import { VideoAudioTrackOption, VideoSubtitleTrackOption } from '../types/broadcast';

export interface ParsedSubtitleCue {
  start: number;
  end: number;
  text: string;
}

export interface ClientParsedSubtitleTrack extends VideoSubtitleTrackOption {
  cues: ParsedSubtitleCue[];
}

export interface ClientMediaParseResult {
  format: 'mp4' | 'mkv';
  subtitles: ClientParsedSubtitleTrack[];
  audioTracks: VideoAudioTrackOption[];
  hasBitmapSubtitles: boolean;
  videoCodec?: string;
  videoCodecNative?: boolean;
}

const LANG_NAME_MAP: Record<string, string> = {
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

const utf8Decoder = new TextDecoder('utf-8', { fatal: false });
const utf16BeDecoder = new TextDecoder('utf-16be', { fatal: false });
const utf16LeDecoder = new TextDecoder('utf-16le', { fatal: false });

function formatLangLabel(rawLang?: string): string {
  const clean = (rawLang || '').trim().toLowerCase().split(/[-_]/)[0];
  if (!clean || clean === 'und' || clean === 'unknown' || clean === 'unk') return '';
  return LANG_NAME_MAP[clean] || clean.toUpperCase();
}

function formatChannels(ch?: number): string {
  if (!ch || !Number.isFinite(ch)) return '';
  if (ch === 1) return 'Mono';
  if (ch === 2) return 'Stereo';
  if (ch === 6) return '5.1';
  if (ch === 8) return '7.1';
  return `${ch}ch`;
}

export function cleanCueText(raw: string): string {
  return raw
    .replace(/\\N/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\h/g, ' ')
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

function decodeTextBytes(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return utf16BeDecoder.decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return utf16LeDecoder.decode(bytes.subarray(2));
  }
  return utf8Decoder.decode(bytes);
}

// ============================================================================
// 1. STANDALONE SUBTITLE FILE PARSER (.srt, .vtt, .ass, .ssa)
// ============================================================================

function parseTimestampSec(ts: string): number {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length === 3) {
    const h = parseFloat(parts[0]) || 0;
    const m = parseFloat(parts[1]) || 0;
    const s = parseFloat(parts[2]) || 0;
    return h * 3600 + m * 60 + s;
  }
  if (parts.length === 2) {
    const m = parseFloat(parts[0]) || 0;
    const s = parseFloat(parts[1]) || 0;
    return m * 60 + s;
  }
  return parseFloat(clean) || 0;
}

export function parseAssDialogueText(rawBlock: string, hasMatroskaPrefix: boolean): string {
  if (hasMatroskaPrefix) {
    // Matroska S_TEXT/ASS block format: ReadOrder,Layer,Style,Name,MarginL,MarginR,MarginV,Effect,Text
    let commas = 0;
    for (let i = 0; i < rawBlock.length; i++) {
      if (rawBlock.charCodeAt(i) === 44) {
        commas++;
        if (commas === 8) {
          return cleanCueText(rawBlock.slice(i + 1));
        }
      }
    }
  }
  return cleanCueText(rawBlock);
}

export function parseAssOrSsaFile(content: string): ParsedSubtitleCue[] {
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  const cues: ParsedSubtitleCue[] = [];
  let startIdx = 1;
  let endIdx = 2;
  let textIdx = 9;
  let inEvents = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^\[events\]$/i.test(line)) {
      inEvents = true;
      continue;
    }
    if (line.startsWith('[') && line.endsWith(']')) {
      inEvents = false;
      continue;
    }
    if (inEvents && /^Format\s*:/i.test(line)) {
      const cols = line
        .slice(line.indexOf(':') + 1)
        .split(',')
        .map((c) => c.trim().toLowerCase());
      const s = cols.indexOf('start');
      const e = cols.indexOf('end');
      const t = cols.indexOf('text');
      if (s >= 0) startIdx = s;
      if (e >= 0) endIdx = e;
      if (t >= 0) textIdx = t;
      continue;
    }
    if (/^Dialogue\s*:/i.test(line)) {
      const body = line.slice(line.indexOf(':') + 1);
      const parts: string[] = [];
      let cursor = 0;
      for (let f = 0; f < textIdx; f++) {
        const comma = body.indexOf(',', cursor);
        if (comma < 0) break;
        parts.push(body.slice(cursor, comma).trim());
        cursor = comma + 1;
      }
      if (parts.length < Math.max(startIdx, endIdx) + 1) continue;
      const start = parseTimestampSec(parts[startIdx]);
      const end = parseTimestampSec(parts[endIdx]);
      const text = cleanCueText(body.slice(cursor));
      if (Number.isFinite(start) && Number.isFinite(end) && end > start && text) {
        cues.push({ start, end, text });
      }
    }
  }

  cues.sort((a, b) => a.start - b.start);
  return cues;
}

export function parseSrtOrVttText(content: string): ParsedSubtitleCue[] {
  const normalized = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  // If file looks like ASS/SSA script
  if (/^\[Script Info\]/im.test(normalized) || /^Dialogue\s*:/im.test(normalized)) {
    const assCues = parseAssOrSsaFile(normalized);
    if (assCues.length > 0) return assCues;
  }

  const lines = normalized.split('\n');
  const cues: ParsedSubtitleCue[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line || !line.includes('-->')) {
      i++;
      continue;
    }
    const [rawStart, rawEndRest] = line.split('-->');
    if (!rawStart || !rawEndRest) {
      i++;
      continue;
    }
    const rawEnd = rawEndRest.trim().split(/\s+/)[0];
    const start = parseTimestampSec(rawStart);
    const end = parseTimestampSec(rawEnd);
    i++;

    const textLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      if (!cur.trim()) {
        i++;
        break;
      }
      // Handle single-newline separated cues where next line is a sequence index followed by a timestamp
      if (
        /^\d+$/.test(cur.trim()) &&
        i + 1 < lines.length &&
        lines[i + 1].includes('-->')
      ) {
        break;
      }
      if (cur.includes('-->')) {
        break;
      }
      textLines.push(cur);
      i++;
    }

    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      const text = cleanCueText(textLines.join('\n'));
      if (text) {
        cues.push({ start, end, text });
      }
    }
  }

  cues.sort((a, b) => a.start - b.start);
  return cues;
}

// ============================================================================
// 2. FAST IN-BROWSER MP4 / M4V / MOV PARSER (ZERO NETWORK UPLOAD — ANY FILE SIZE)
// ============================================================================

function readFourCC(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3)
  );
}

function readUint64AsNumber(view: DataView, offset: number): number {
  const hi = view.getUint32(offset, false);
  const lo = view.getUint32(offset + 4, false);
  return hi * 0x100000000 + lo;
}

interface Mp4Box {
  type: string;
  start: number;
  headerSize: number;
  end: number;
}

function iterateMp4Boxes(buf: Uint8Array, start: number, end: number): Mp4Box[] {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const boxes: Mp4Box[] = [];
  let pos = start;
  while (pos + 8 <= end) {
    let size = view.getUint32(pos, false);
    const type = readFourCC(view, pos + 4);
    let headerSize = 8;
    if (size === 1) {
      if (pos + 16 > end) break;
      size = readUint64AsNumber(view, pos + 8);
      headerSize = 16;
    } else if (size === 0) {
      size = end - pos;
    }
    if (size < headerSize || pos + size > end) break;
    boxes.push({ type, start: pos, headerSize, end: pos + size });
    pos += size;
  }
  return boxes;
}

function decodeIso639Packed(packed: number): string {
  const c1 = ((packed >> 10) & 0x1f) + 0x60;
  const c2 = ((packed >> 5) & 0x1f) + 0x60;
  const c3 = (packed & 0x1f) + 0x60;
  if (c1 < 97 || c1 > 122 || c2 < 97 || c2 > 122 || c3 < 97 || c3 > 122) return '';
  return String.fromCharCode(c1, c2, c3);
}

function extractMp4SubtitleSampleText(bytes: Uint8Array, codecFourCC: string): string {
  if (bytes.length === 0) return '';
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // WebVTT inside MP4 ('wvtt'): sample consists of vttc boxes containing payl boxes
  if (codecFourCC === 'wvtt') {
    const out: string[] = [];
    const topBoxes = iterateMp4Boxes(bytes, 0, bytes.length);
    for (const box of topBoxes) {
      if (box.type === 'vttc') {
        const inner = iterateMp4Boxes(bytes, box.start + box.headerSize, box.end);
        for (const sub of inner) {
          if (sub.type === 'payl') {
            const txt = cleanCueText(decodeTextBytes(bytes.subarray(sub.start + sub.headerSize, sub.end)));
            if (txt) out.push(txt);
          }
        }
      }
    }
    return out.join('\n');
  }

  // tx3g / text (mov_text): 2-byte big-endian text length followed by UTF-8/UTF-16 text
  if (bytes.length >= 2) {
    const textLen = view.getUint16(0, false);
    if (textLen > 0 && 2 + textLen <= bytes.length) {
      return cleanCueText(decodeTextBytes(bytes.subarray(2, 2 + textLen)));
    }
  }
  return '';
}

const MP4_NATIVE_AUDIO_FOURCCS = new Set(['mp4a', '.mp3', 'opus', 'fLaC', 'alac', 'twos', 'sowt', 'lpcm']);

function formatMp4AudioCodec(fourcc: string): { codec: string; badge: string; native: boolean } {
  const clean = fourcc.trim();
  const lower = clean.toLowerCase();
  if (lower === 'mp4a') return { codec: 'aac', badge: 'AAC', native: true };
  if (lower === 'ac-3') return { codec: 'ac3', badge: 'AC3', native: false };
  if (lower === 'ec-3') return { codec: 'eac3', badge: 'E-AC3', native: false };
  if (lower === 'dtsc' || lower === 'dtsh' || lower === 'dtse' || lower === 'dtsl') {
    return { codec: 'dts', badge: 'DTS', native: false };
  }
  if (lower === 'mlpa') return { codec: 'truehd', badge: 'TrueHD', native: false };
  if (lower === 'opus') return { codec: 'opus', badge: 'Opus', native: true };
  if (lower === 'flac') return { codec: 'flac', badge: 'FLAC', native: true };
  if (lower === '.mp3') return { codec: 'mp3', badge: 'MP3', native: true };
  if (lower === 'alac') return { codec: 'alac', badge: 'ALAC', native: false };
  return {
    codec: lower,
    badge: clean.toUpperCase(),
    native: MP4_NATIVE_AUDIO_FOURCCS.has(clean),
  };
}

function classifyVideoCodec(raw: string): { codec: string; native: boolean } {
  const lower = (raw || '').trim().toLowerCase();
  if (!lower) return { codec: '', native: true };
  if (lower === 'avc1' || lower === 'avc3' || lower.includes('iso/avc') || lower === 'h264') {
    return { codec: 'h264', native: true };
  }
  if (lower === 'av01' || lower === 'v_av1' || lower === 'av1') {
    return { codec: 'av1', native: false };
  }
  if (lower === 'vp09' || lower === 'v_vp9' || lower === 'vp9') {
    return { codec: 'vp9', native: true };
  }
  if (lower === 'vp08' || lower === 'v_vp8' || lower === 'vp8') {
    return { codec: 'vp8', native: true };
  }
  if (lower === 'hvc1' || lower === 'hev1' || lower.includes('hevc') || lower === 'h265') {
    return { codec: 'hevc', native: false };
  }
  if (lower === 'mp4v' || lower.includes('mpeg4/iso/asp') || lower.includes('vfw')) {
    return { codec: 'mpeg4', native: false };
  }
  if (lower.includes('mpeg2')) {
    return { codec: 'mpeg2video', native: false };
  }
  if (
    lower.startsWith('apch') ||
    lower.startsWith('apcn') ||
    lower.startsWith('apcs') ||
    lower.startsWith('apco') ||
    lower.startsWith('ap4h')
  ) {
    return { codec: 'prores', native: false };
  }
  return { codec: lower, native: false };
}

async function parseMp4InBrowser(file: Blob): Promise<ClientMediaParseResult | null> {
  // Scan top-level MP4 boxes via tiny 16-byte slices until we locate 'moov'
  let pos = 0;
  let moovStart = -1;
  let moovSize = 0;
  let isIsoBmff = false;

  for (let iter = 0; iter < 128 && pos + 8 <= file.size; iter++) {
    const hdrBuf = new Uint8Array(await file.slice(pos, Math.min(file.size, pos + 16)).arrayBuffer());
    if (hdrBuf.length < 8) break;
    const hdrView = new DataView(hdrBuf.buffer, hdrBuf.byteOffset, hdrBuf.byteLength);
    let size = hdrView.getUint32(0, false);
    const type = readFourCC(hdrView, 4);
    let headerSize = 8;
    if (size === 1) {
      if (hdrBuf.length < 16) break;
      size = readUint64AsNumber(hdrView, 8);
      headerSize = 16;
    } else if (size === 0) {
      size = file.size - pos;
    }
    if (size < headerSize) break;
    if (type === 'ftyp' || type === 'moov' || type === 'mdat' || type === 'wide' || type === 'free') {
      isIsoBmff = true;
    }
    if (type === 'moov') {
      moovStart = pos + headerSize;
      moovSize = size - headerSize;
      break;
    }
    pos += size;
  }

  if (!isIsoBmff || moovStart < 0 || moovSize <= 0 || moovSize > 64 * 1024 * 1024) {
    return null;
  }

  const moovBuf = new Uint8Array(await file.slice(moovStart, moovStart + moovSize).arrayBuffer());
  const moovView = new DataView(moovBuf.buffer, moovBuf.byteOffset, moovBuf.byteLength);
  const moovChildren = iterateMp4Boxes(moovBuf, 0, moovBuf.length);

  const subtitles: ClientParsedSubtitleTrack[] = [];
  const audioTracks: VideoAudioTrackOption[] = [];
  let hasBitmapSubtitles = false;
  let detectedVideoCodec = '';
  let detectedVideoNative = true;
  let streamCursor = 0;

  for (const trak of moovChildren) {
    if (trak.type !== 'trak') continue;
    const streamIdx = streamCursor++;
    const trakBoxes = iterateMp4Boxes(moovBuf, trak.start + trak.headerSize, trak.end);
    const mdia = trakBoxes.find((b) => b.type === 'mdia');
    if (!mdia) continue;

    const mdiaBoxes = iterateMp4Boxes(moovBuf, mdia.start + mdia.headerSize, mdia.end);
    const mdhd = mdiaBoxes.find((b) => b.type === 'mdhd');
    const hdlr = mdiaBoxes.find((b) => b.type === 'hdlr');
    const minf = mdiaBoxes.find((b) => b.type === 'minf');
    if (!hdlr || !minf) continue;

    const hdlrBody = hdlr.start + hdlr.headerSize;
    if (hdlrBody + 12 > hdlr.end) continue;
    const handlerType = readFourCC(moovView, hdlrBody + 8);

    // Handler display name (after 24 bytes in hdlr body)
    let trackTitle = '';
    if (hdlrBody + 24 < hdlr.end) {
      const nameSlice = moovBuf.subarray(hdlrBody + 24, hdlr.end);
      // Skip possible Pascal length byte in QuickTime MOV
      const startOff = nameSlice.length > 1 && nameSlice[0] === nameSlice.length - 1 ? 1 : 0;
      const zeroIdx = nameSlice.indexOf(0, startOff);
      const cleanBytes = zeroIdx >= 0 ? nameSlice.subarray(startOff, zeroIdx) : nameSlice.subarray(startOff);
      const rawName = utf8Decoder.decode(cleanBytes).trim();
      if (
        rawName &&
        !/^(?:SubtitleHandler|SoundHandler|VideoHandler|Core Media|GPAC|IsoMedia)/i.test(rawName)
      ) {
        trackTitle = rawName.slice(0, 36);
      }
    }

    // Parse mdhd timescale & language
    let timescale = 1000;
    let lang = '';
    if (mdhd) {
      const mb = mdhd.start + mdhd.headerSize;
      const version = moovView.getUint8(mb);
      if (version === 1 && mb + 34 <= mdhd.end) {
        timescale = moovView.getUint32(mb + 20, false) || 1000;
        lang = decodeIso639Packed(moovView.getUint16(mb + 32, false));
      } else if (version === 0 && mb + 22 <= mdhd.end) {
        timescale = moovView.getUint32(mb + 12, false) || 1000;
        lang = decodeIso639Packed(moovView.getUint16(mb + 20, false));
      }
    }

    const minfBoxes = iterateMp4Boxes(moovBuf, minf.start + minf.headerSize, minf.end);
    const stbl = minfBoxes.find((b) => b.type === 'stbl');
    if (!stbl) continue;
    const stblBoxes = iterateMp4Boxes(moovBuf, stbl.start + stbl.headerSize, stbl.end);
    const stsd = stblBoxes.find((b) => b.type === 'stsd');

    let sampleEntryFourCC = '';
    let audioChannels: number | undefined;
    if (stsd) {
      const sb = stsd.start + stsd.headerSize;
      if (sb + 16 <= stsd.end) {
        sampleEntryFourCC = readFourCC(moovView, sb + 12);
        if (handlerType === 'soun' && sb + 34 <= stsd.end) {
          const ch = moovView.getUint16(sb + 32, false);
          if (ch >= 1 && ch <= 16) audioChannels = ch;
        }
      }
    }

    // Video track codec metadata
    if (handlerType === 'vide' && sampleEntryFourCC && !detectedVideoCodec) {
      const vc = classifyVideoCodec(sampleEntryFourCC);
      detectedVideoCodec = vc.codec;
      detectedVideoNative = vc.native;
      continue;
    }

    // Audio track metadata
    if (handlerType === 'soun') {
      const audIdx = audioTracks.length;
      const codecInfo = formatMp4AudioCodec(sampleEntryFourCC);
      const langLabel = formatLangLabel(lang);
      const chLabel = formatChannels(audioChannels);
      const parts: string[] = [`Track ${audIdx + 1}`];
      if (trackTitle) parts.push(trackTitle);
      else if (langLabel) parts.push(langLabel);
      else parts.push('Default Audio');
      if (codecInfo.badge && !parts.join(' ').toLowerCase().includes(codecInfo.badge.toLowerCase())) {
        parts.push(codecInfo.badge);
      }
      if (chLabel) parts.push(chLabel);
      audioTracks.push({
        id: `aud-${audIdx}`,
        trackIndex: audIdx,
        label: parts.join(' · '),
        language: lang || undefined,
        channels: audioChannels,
        codec: codecInfo.codec || undefined,
        isDefault: audIdx === 0,
        browserSupported: codecInfo.native,
      });
      continue;
    }

    // Subtitle / text / closed-caption track
    if (handlerType !== 'sbtl' && handlerType !== 'text' && handlerType !== 'subt') {
      continue;
    }

    if (sampleEntryFourCC === 'mp4s' || sampleEntryFourCC === 'subp') {
      // VobSub bitmap inside MP4
      hasBitmapSubtitles = true;
      const langLabel = formatLangLabel(lang);
      subtitles.push({
        id: `sub-${streamIdx}`,
        label: `${trackTitle || langLabel || `Subtitle ${subtitles.length + 1}`} (DVD)`,
        language: lang || undefined,
        streamIndex: streamIdx,
        kind: 'bitmap',
        codec: 'dvd_subtitle',
        isDefault: subtitles.length === 0,
        needsExtract: true,
        cues: [],
      });
      continue;
    }

    const stts = stblBoxes.find((b) => b.type === 'stts');
    const stsc = stblBoxes.find((b) => b.type === 'stsc');
    const stsz = stblBoxes.find((b) => b.type === 'stsz');
    const stco = stblBoxes.find((b) => b.type === 'stco');
    const co64 = stblBoxes.find((b) => b.type === 'co64');
    if (!stts || !stsc || !stsz || (!stco && !co64)) continue;

    // 1. Parse stts (sample durations)
    const sttsBody = stts.start + stts.headerSize;
    const sttsCount = moovView.getUint32(sttsBody + 4, false);
    const sampleDurations: number[] = [];
    for (let i = 0; i < sttsCount && sttsBody + 8 + (i + 1) * 8 <= stts.end; i++) {
      const cnt = moovView.getUint32(sttsBody + 8 + i * 8, false);
      const delta = moovView.getUint32(sttsBody + 12 + i * 8, false);
      const safeCnt = Math.min(cnt, 200000 - sampleDurations.length);
      for (let j = 0; j < safeCnt; j++) sampleDurations.push(delta);
    }

    // 2. Parse stsz (sample sizes)
    const stszBody = stsz.start + stsz.headerSize;
    const uniformSize = moovView.getUint32(stszBody + 4, false);
    const sampleCount = moovView.getUint32(stszBody + 8, false);
    if (sampleCount === 0 || sampleCount > 200000) continue;
    const sampleSizes = new Uint32Array(sampleCount);
    if (uniformSize > 0) {
      sampleSizes.fill(uniformSize);
    } else {
      for (let i = 0; i < sampleCount && stszBody + 12 + (i + 1) * 4 <= stsz.end; i++) {
        sampleSizes[i] = moovView.getUint32(stszBody + 12 + i * 4, false);
      }
    }

    // 3. Parse stco / co64 (chunk file offsets)
    const chunkOffsets: number[] = [];
    if (stco) {
      const cb = stco.start + stco.headerSize;
      const cnt = moovView.getUint32(cb + 4, false);
      for (let i = 0; i < cnt && cb + 8 + (i + 1) * 4 <= stco.end; i++) {
        chunkOffsets.push(moovView.getUint32(cb + 8 + i * 4, false));
      }
    } else if (co64) {
      const cb = co64.start + co64.headerSize;
      const cnt = moovView.getUint32(cb + 4, false);
      for (let i = 0; i < cnt && cb + 8 + (i + 1) * 8 <= co64.end; i++) {
        chunkOffsets.push(readUint64AsNumber(moovView, cb + 8 + i * 8));
      }
    }

    // 4. Parse stsc (sample-to-chunk mapping)
    const stscBody = stsc.start + stsc.headerSize;
    const stscCount = moovView.getUint32(stscBody + 4, false);
    const stscEntries: Array<{ firstChunk: number; samplesPerChunk: number }> = [];
    for (let i = 0; i < stscCount && stscBody + 8 + (i + 1) * 12 <= stsc.end; i++) {
      stscEntries.push({
        firstChunk: moovView.getUint32(stscBody + 8 + i * 12, false),
        samplesPerChunk: moovView.getUint32(stscBody + 12 + i * 12, false),
      });
    }

    // Compute exact (offset, size, startSec, endSec) for every subtitle sample
    interface SampleSpan {
      offset: number;
      size: number;
      start: number;
      end: number;
    }
    const spans: SampleSpan[] = [];
    let sampleIdx = 0;
    let timeTicks = 0;

    for (let cIdx = 0; cIdx < chunkOffsets.length && sampleIdx < sampleCount; cIdx++) {
      const chunkNum1 = cIdx + 1;
      let spc = 1;
      for (let e = stscEntries.length - 1; e >= 0; e--) {
        if (chunkNum1 >= stscEntries[e].firstChunk) {
          spc = stscEntries[e].samplesPerChunk;
          break;
        }
      }
      let offset = chunkOffsets[cIdx];
      for (let k = 0; k < spc && sampleIdx < sampleCount; k++) {
        const sz = sampleSizes[sampleIdx];
        const dur = sampleDurations[sampleIdx] ?? timescale;
        const startSec = timeTicks / timescale;
        const endSec = (timeTicks + dur) / timescale;
        timeTicks += dur;
        // Skip empty 2-byte terminator samples (tx3g uses 0x00 0x00 to clear cue)
        if (sz > 2 && offset >= 0 && offset + sz <= file.size) {
          spans.push({ offset, size: sz, start: startSec, end: endSec });
        }
        offset += sz;
        sampleIdx++;
      }
    }

    // Batch nearby sample reads into merged slices (huge speedup on big files!)
    const cues: ParsedSubtitleCue[] = [];
    const MERGE_GAP_BYTES = 16384;
    let groupIdx = 0;
    while (groupIdx < spans.length) {
      let gStart = spans[groupIdx].offset;
      let gEnd = gStart + spans[groupIdx].size;
      let gLast = groupIdx;
      while (
        gLast + 1 < spans.length &&
        spans[gLast + 1].offset >= gEnd &&
        spans[gLast + 1].offset - gEnd <= MERGE_GAP_BYTES &&
        spans[gLast + 1].offset + spans[gLast + 1].size - gStart <= 512 * 1024
      ) {
        gLast++;
        gEnd = spans[gLast].offset + spans[gLast].size;
      }

      const sliceBuf = new Uint8Array(await file.slice(gStart, gEnd).arrayBuffer());
      for (let j = groupIdx; j <= gLast; j++) {
        const sp = spans[j];
        const rel = sp.offset - gStart;
        const sampleBytes = sliceBuf.subarray(rel, rel + sp.size);
        const text = extractMp4SubtitleSampleText(sampleBytes, sampleEntryFourCC);
        if (text && sp.end > sp.start) {
          cues.push({ start: sp.start, end: sp.end, text });
        }
      }
      groupIdx = gLast + 1;
    }

    if (cues.length > 0) {
      cues.sort((a, b) => a.start - b.start);
      const langLabel = formatLangLabel(lang);
      const baseLabel = trackTitle || langLabel || `Subtitle ${subtitles.length + 1}`;
      const uniqueLabel = subtitles.some((x) => x.label === baseLabel)
        ? `${baseLabel} #${subtitles.length + 1}`
        : baseLabel;
      subtitles.push({
        id: `sub-${streamIdx}`,
        label: uniqueLabel,
        language: lang || undefined,
        streamIndex: streamIdx,
        kind: 'text',
        codec: sampleEntryFourCC === 'wvtt' ? 'webvtt' : 'mov_text',
        isDefault: subtitles.length === 0,
        needsExtract: false,
        cues,
      });
    }
  }

  return {
    format: 'mp4',
    subtitles,
    audioTracks,
    hasBitmapSubtitles,
    videoCodec: detectedVideoCodec || undefined,
    videoCodecNative: detectedVideoNative,
  };
}

// ============================================================================
// 3. FAST IN-BROWSER MKV / WEBM (MATROSKA EBML) PARSER (ZERO NETWORK UPLOAD)
// ============================================================================

function readEbmlId(buf: Uint8Array, pos: number, end: number): { id: number; len: number } | null {
  if (pos >= end) return null;
  const first = buf[pos];
  if (first === 0) return null;
  let mask = 0x80;
  let len = 1;
  while (len <= 4 && (first & mask) === 0) {
    mask >>= 1;
    len++;
  }
  if (len > 4 || pos + len > end) return null;
  let id = 0;
  for (let i = 0; i < len; i++) {
    id = id * 256 + buf[pos + i];
  }
  return { id, len };
}

function readEbmlSize(
  buf: Uint8Array,
  pos: number,
  end: number
): { val: number; len: number; unknown: boolean } | null {
  if (pos >= end) return null;
  const first = buf[pos];
  if (first === 0) return null;
  let mask = 0x80;
  let len = 1;
  while (len <= 8 && (first & mask) === 0) {
    mask >>= 1;
    len++;
  }
  if (len > 8 || pos + len > end) return null;
  let val = first & (mask - 1);
  let allOnes = val === mask - 1;
  for (let i = 1; i < len; i++) {
    val = val * 256 + buf[pos + i];
    if (buf[pos + i] !== 0xff) allOnes = false;
  }
  return { val, len, unknown: allOnes };
}

function readEbmlUint(buf: Uint8Array, pos: number, len: number): number {
  let val = 0;
  for (let i = 0; i < len; i++) {
    val = val * 256 + buf[pos + i];
  }
  return val;
}

interface MkvTrackMeta {
  trackNumber: number;
  trackType: number; // 1=video, 2=audio, 17=subtitle
  codecId: string;
  language?: string;
  name?: string;
  isDefault: boolean;
  channels?: number;
  streamIndex: number;
}

const MKV_NATIVE_AUDIO_CODECS = new Set([
  'A_AAC',
  'A_AAC/MPEG4/LC',
  'A_AAC/MPEG2/LC',
  'A_MPEG/L3',
  'A_OPUS',
  'A_VORBIS',
  'A_FLAC',
  'A_PCM/INT/LIT',
]);

function mapMkvAudioCodec(codecId: string): { codec: string; badge: string; native: boolean } {
  const up = codecId.toUpperCase();
  if (up.startsWith('A_AAC')) return { codec: 'aac', badge: 'AAC', native: true };
  if (up === 'A_AC3') return { codec: 'ac3', badge: 'AC3', native: false };
  if (up === 'A_EAC3') return { codec: 'eac3', badge: 'E-AC3', native: false };
  if (up.startsWith('A_DTS')) return { codec: 'dts', badge: 'DTS', native: false };
  if (up === 'A_TRUEHD') return { codec: 'truehd', badge: 'TrueHD', native: false };
  if (up === 'A_OPUS') return { codec: 'opus', badge: 'Opus', native: true };
  if (up === 'A_VORBIS') return { codec: 'vorbis', badge: 'Vorbis', native: true };
  if (up === 'A_FLAC') return { codec: 'flac', badge: 'FLAC', native: true };
  if (up === 'A_MPEG/L3') return { codec: 'mp3', badge: 'MP3', native: true };
  if (up === 'A_MPEG/L2') return { codec: 'mp2', badge: 'MP2', native: false };
  if (up.startsWith('A_PCM')) return { codec: 'pcm_s16le', badge: 'PCM', native: up === 'A_PCM/INT/LIT' };
  return {
    codec: up.replace(/^A_/, '').toLowerCase(),
    badge: up.replace(/^A_/, '').slice(0, 8),
    native: MKV_NATIVE_AUDIO_CODECS.has(up),
  };
}

function isMkvTextSubtitleCodec(codecId: string): boolean {
  const up = codecId.toUpperCase();
  return (
    up === 'S_TEXT/UTF8' ||
    up === 'S_TEXT/ASCII' ||
    up === 'S_TEXT/ASS' ||
    up === 'S_TEXT/SSA' ||
    up === 'S_ASS' ||
    up === 'S_SSA' ||
    up === 'S_TEXT/WEBVTT' ||
    up === 'D_WEBVTT/SUBTITLES' ||
    up === 'D_WEBVTT/CAPTIONS'
  );
}

function isMkvBitmapSubtitleCodec(codecId: string): boolean {
  const up = codecId.toUpperCase();
  return (
    up === 'S_HDMV/PGS' ||
    up === 'S_VOBSUB' ||
    up === 'S_DVBSUB' ||
    up === 'S_HDMV/TEXTST'
  );
}

function parseMkvTracksElement(buf: Uint8Array, start: number, end: number): MkvTrackMeta[] {
  const tracks: MkvTrackMeta[] = [];
  let pos = start;
  let streamIndex = 0;

  while (pos < end) {
    const idObj = readEbmlId(buf, pos, end);
    if (!idObj) break;
    const szObj = readEbmlSize(buf, pos + idObj.len, end);
    if (!szObj) break;
    const dataStart = pos + idObj.len + szObj.len;
    const dataEnd = Math.min(end, dataStart + szObj.val);

    if (idObj.id === 0xae) {
      // TrackEntry
      let trackNumber = 0;
      let trackType = 0;
      let codecId = '';
      let language = '';
      let name = '';
      let isDefault = true; // Matroska FlagDefault defaults to 1
      let channels: number | undefined;

      let tp = dataStart;
      while (tp < dataEnd) {
        const cid = readEbmlId(buf, tp, dataEnd);
        if (!cid) break;
        const csz = readEbmlSize(buf, tp + cid.len, dataEnd);
        if (!csz) break;
        const cdStart = tp + cid.len + csz.len;
        const cdEnd = Math.min(dataEnd, cdStart + csz.val);

        if (cid.id === 0xd7) {
          trackNumber = readEbmlUint(buf, cdStart, cdEnd - cdStart);
        } else if (cid.id === 0x83) {
          trackType = readEbmlUint(buf, cdStart, cdEnd - cdStart);
        } else if (cid.id === 0x86) {
          codecId = utf8Decoder.decode(buf.subarray(cdStart, cdEnd)).replace(/\0+$/, '').trim();
        } else if (cid.id === 0x22b59c || cid.id === 0x22b59d) {
          // Language (ISO 639-2) or LanguageBCP47
          const l = utf8Decoder.decode(buf.subarray(cdStart, cdEnd)).replace(/\0+$/, '').trim();
          if (l && (!language || cid.id === 0x22b59d)) language = l;
        } else if (cid.id === 0x536e) {
          name = utf8Decoder.decode(buf.subarray(cdStart, cdEnd)).replace(/\0+$/, '').trim();
        } else if (cid.id === 0x88) {
          isDefault = readEbmlUint(buf, cdStart, cdEnd - cdStart) !== 0;
        } else if (cid.id === 0xe1) {
          // Audio sub-element
          let ap = cdStart;
          while (ap < cdEnd) {
            const aid = readEbmlId(buf, ap, cdEnd);
            if (!aid) break;
            const asz = readEbmlSize(buf, ap + aid.len, cdEnd);
            if (!asz) break;
            const adStart = ap + aid.len + asz.len;
            const adEnd = Math.min(cdEnd, adStart + asz.val);
            if (aid.id === 0x9f) {
              channels = readEbmlUint(buf, adStart, adEnd - adStart);
            }
            ap = adEnd;
          }
        }
        tp = cdEnd;
      }

      if (trackNumber > 0) {
        tracks.push({
          trackNumber,
          trackType,
          codecId,
          language: language || undefined,
          name: name || undefined,
          isDefault,
          channels,
          streamIndex: streamIndex++,
        });
      }
    }

    pos = dataEnd;
  }

  return tracks;
}

function parseMkvBlockPayload(
  buf: Uint8Array,
  start: number,
  end: number,
  clusterTimecode: number,
  timecodeScaleNs: number,
  durationTicks: number | null,
  targetTracks: Map<number, MkvTrackMeta>,
  cuesByTrack: Map<number, ParsedSubtitleCue[]>
) {
  const tnObj = readEbmlSize(buf, start, end);
  if (!tnObj) return;
  const trackMeta = targetTracks.get(tnObj.val);
  if (!trackMeta) return;
  const relPos = start + tnObj.len;
  if (relPos + 3 > end) return;
  // Signed 16-bit big-endian relative timecode
  let relTc = (buf[relPos] << 8) | buf[relPos + 1];
  if (relTc >= 0x8000) relTc -= 0x10000;
  const flags = buf[relPos + 2];
  const lacing = (flags >> 1) & 0x03;
  // Skip laced blocks (text subtitles are almost never laced)
  const payloadStart = relPos + 3 + (lacing !== 0 ? 1 : 0);
  if (payloadStart >= end) return;

  const startSec = ((clusterTimecode + relTc) * timecodeScaleNs) / 1e9;
  const durSec =
    durationTicks !== null && durationTicks > 0
      ? (durationTicks * timecodeScaleNs) / 1e9
      : 3.5; // safe fallback if BlockDuration omitted
  if (!Number.isFinite(startSec) || startSec < 0) return;

  const rawText = utf8Decoder.decode(buf.subarray(payloadStart, end)).replace(/\0+$/, '');
  const codecUp = trackMeta.codecId.toUpperCase();
  const text =
    codecUp.includes('ASS') || codecUp.includes('SSA')
      ? parseAssDialogueText(rawText, true)
      : cleanCueText(rawText);

  if (text) {
    let list = cuesByTrack.get(trackMeta.trackNumber);
    if (!list) {
      list = [];
      cuesByTrack.set(trackMeta.trackNumber, list);
    }
    list.push({ start: startSec, end: startSec + Math.max(0.4, Math.min(30, durSec)), text });
  }
}

async function parseMkvInBrowser(file: Blob): Promise<ClientMediaParseResult | null> {
  // Check EBML magic bytes: 0x1A 0x45 0xDF 0xA3
  const headLen = Math.min(file.size, 2 * 1024 * 1024);
  const headBuf = new Uint8Array(await file.slice(0, headLen).arrayBuffer());
  if (
    headBuf.length < 16 ||
    headBuf[0] !== 0x1a ||
    headBuf[1] !== 0x45 ||
    headBuf[2] !== 0xdf ||
    headBuf[3] !== 0xa3
  ) {
    return null;
  }

  // Advance past EBML header to Segment (0x18538067)
  const ebmlId = readEbmlId(headBuf, 0, headBuf.length);
  if (!ebmlId) return null;
  const ebmlSz = readEbmlSize(headBuf, ebmlId.len, headBuf.length);
  if (!ebmlSz) return null;
  const segPos = ebmlId.len + ebmlSz.len + ebmlSz.val;
  const segId = readEbmlId(headBuf, segPos, headBuf.length);
  if (!segId || segId.id !== 0x18538067) return null;
  const segSz = readEbmlSize(headBuf, segPos + segId.len, headBuf.length);
  if (!segSz) return null;
  const segDataStart = segPos + segId.len + segSz.len;

  let timecodeScaleNs = 1_000_000; // Default 1 ms
  let tracks: MkvTrackMeta[] = [];
  let tracksSeekPos: number | null = null;
  let infoSeekPos: number | null = null;
  let firstClusterOffset = -1;

  // Scan top-level Segment elements inside initial 2MB buffer
  let pos = segDataStart;
  while (pos + 4 < headBuf.length) {
    const elId = readEbmlId(headBuf, pos, headBuf.length);
    if (!elId) break;
    const elSz = readEbmlSize(headBuf, pos + elId.len, headBuf.length);
    if (!elSz) break;
    const dStart = pos + elId.len + elSz.len;
    const dEnd = elSz.unknown ? headBuf.length : dStart + elSz.val;

    if (elId.id === 0x1f43b675) {
      // Cluster — remember offset & stop header scan
      firstClusterOffset = pos;
      break;
    }

    if (dEnd <= headBuf.length) {
      if (elId.id === 0x1549a966) {
        // Segment Info -> TimecodeScale (0x2AD7B1)
        let ip = dStart;
        while (ip < dEnd) {
          const iid = readEbmlId(headBuf, ip, dEnd);
          if (!iid) break;
          const isz = readEbmlSize(headBuf, ip + iid.len, dEnd);
          if (!isz) break;
          const idStart = ip + iid.len + isz.len;
          const idEnd = Math.min(dEnd, idStart + isz.val);
          if (iid.id === 0x2ad7b1) {
            const sc = readEbmlUint(headBuf, idStart, idEnd - idStart);
            if (sc > 0) timecodeScaleNs = sc;
          }
          ip = idEnd;
        }
      } else if (elId.id === 0x1654ae6b) {
        // Tracks
        tracks = parseMkvTracksElement(headBuf, dStart, dEnd);
      } else if (elId.id === 0x114d9b74) {
        // SeekHead (in case Tracks/Info are at the tail of the file)
        let sp = dStart;
        while (sp < dEnd) {
          const sid = readEbmlId(headBuf, sp, dEnd);
          if (!sid) break;
          const ssz = readEbmlSize(headBuf, sp + sid.len, dEnd);
          if (!ssz) break;
          const sdStart = sp + sid.len + ssz.len;
          const sdEnd = Math.min(dEnd, sdStart + ssz.val);
          if (sid.id === 0x4dbb) {
            let seekIdVal = 0;
            let seekPosVal = -1;
            let kp = sdStart;
            while (kp < sdEnd) {
              const kid = readEbmlId(headBuf, kp, sdEnd);
              if (!kid) break;
              const ksz = readEbmlSize(headBuf, kp + kid.len, sdEnd);
              if (!ksz) break;
              const kdStart = kp + kid.len + ksz.len;
              const kdEnd = Math.min(sdEnd, kdStart + ksz.val);
              if (kid.id === 0x53ab) seekIdVal = readEbmlUint(headBuf, kdStart, kdEnd - kdStart);
              else if (kid.id === 0x53ac) seekPosVal = readEbmlUint(headBuf, kdStart, kdEnd - kdStart);
              kp = kdEnd;
            }
            if (seekIdVal === 0x1654ae6b && seekPosVal >= 0) tracksSeekPos = segDataStart + seekPosVal;
            if (seekIdVal === 0x1549a966 && seekPosVal >= 0) infoSeekPos = segDataStart + seekPosVal;
          }
          sp = sdEnd;
        }
      }
    }

    if (elSz.unknown || dEnd > headBuf.length) break;
    pos = dEnd;
  }

  // If Tracks or Info live at the end of the file (referenced by SeekHead), read just those slices!
  if (infoSeekPos !== null && infoSeekPos < file.size) {
    const ib = new Uint8Array(await file.slice(infoSeekPos, Math.min(file.size, infoSeekPos + 65536)).arrayBuffer());
    const iid = readEbmlId(ib, 0, ib.length);
    const isz = iid ? readEbmlSize(ib, iid.len, ib.length) : null;
    if (iid && isz && iid.id === 0x1549a966) {
      let ip = iid.len + isz.len;
      const iEnd = Math.min(ib.length, ip + isz.val);
      while (ip < iEnd) {
        const cid = readEbmlId(ib, ip, iEnd);
        if (!cid) break;
        const csz = readEbmlSize(ib, ip + cid.len, iEnd);
        if (!csz) break;
        const cdStart = ip + cid.len + csz.len;
        const cdEnd = Math.min(iEnd, cdStart + csz.val);
        if (cid.id === 0x2ad7b1) {
          const sc = readEbmlUint(ib, cdStart, cdEnd - cdStart);
          if (sc > 0) timecodeScaleNs = sc;
        }
        ip = cdEnd;
      }
    }
  }

  if (tracks.length === 0 && tracksSeekPos !== null && tracksSeekPos < file.size) {
    const tb = new Uint8Array(await file.slice(tracksSeekPos, Math.min(file.size, tracksSeekPos + 256 * 1024)).arrayBuffer());
    const tid = readEbmlId(tb, 0, tb.length);
    const tsz = tid ? readEbmlSize(tb, tid.len, tb.length) : null;
    if (tid && tsz && tid.id === 0x1654ae6b) {
      const tdStart = tid.len + tsz.len;
      const tdEnd = Math.min(tb.length, tdStart + tsz.val);
      tracks = parseMkvTracksElement(tb, tdStart, tdEnd);
    }
  }

  if (tracks.length === 0) return null;

  // Build video + audio tracks list
  let mkvVideoCodec = '';
  let mkvVideoNative = true;
  for (const tr of tracks) {
    if (tr.trackType === 1 && tr.codecId && !mkvVideoCodec) {
      const vc = classifyVideoCodec(tr.codecId);
      mkvVideoCodec = vc.codec;
      mkvVideoNative = vc.native;
    }
  }

  const audioTracks: VideoAudioTrackOption[] = [];
  for (const tr of tracks) {
    if (tr.trackType !== 2) continue;
    const audIdx = audioTracks.length;
    const codecInfo = mapMkvAudioCodec(tr.codecId);
    const langLabel = formatLangLabel(tr.language);
    const chLabel = formatChannels(tr.channels);
    const parts: string[] = [`Track ${audIdx + 1}`];
    if (tr.name) parts.push(tr.name.slice(0, 34));
    else if (langLabel) parts.push(langLabel);
    else parts.push('Default Audio');
    if (codecInfo.badge && !parts.join(' ').toLowerCase().includes(codecInfo.badge.toLowerCase())) {
      parts.push(codecInfo.badge);
    }
    if (chLabel) parts.push(chLabel);
    audioTracks.push({
      id: `aud-${audIdx}`,
      trackIndex: audIdx,
      label: parts.join(' · '),
      language: tr.language,
      channels: tr.channels,
      codec: codecInfo.codec,
      isDefault: tr.isDefault || audIdx === 0,
      browserSupported: codecInfo.native,
    });
  }

  // Separate text vs bitmap subtitle tracks
  const textTrackMap = new Map<number, MkvTrackMeta>();
  const bitmapTracks: MkvTrackMeta[] = [];
  for (const tr of tracks) {
    if (tr.trackType !== 17) continue;
    if (isMkvTextSubtitleCodec(tr.codecId)) {
      textTrackMap.set(tr.trackNumber, tr);
    } else if (isMkvBitmapSubtitleCodec(tr.codecId)) {
      bitmapTracks.push(tr);
    }
  }

  // Stream-scan Clusters locally in 8 MB chunks to extract ALL text subtitle blocks
  const cuesByTrack = new Map<number, ParsedSubtitleCue[]>();
  const MAX_CLIENT_MKV_SCAN_BYTES = 1500 * 1024 * 1024; // Scan up to 1.5 GB locally!

  if (textTrackMap.size > 0 && file.size <= MAX_CLIENT_MKV_SCAN_BYTES) {
    let scanPos = firstClusterOffset >= 0 ? firstClusterOffset : segDataStart;
    const WINDOW_SIZE = 8 * 1024 * 1024;
    let currentClusterTc = 0;

    while (scanPos + 4 < file.size) {
      const sliceEnd = Math.min(file.size, scanPos + WINDOW_SIZE);
      const chunk = new Uint8Array(await file.slice(scanPos, sliceEnd).arrayBuffer());
      let off = 0;
      let advanced = false;

      while (off + 4 < chunk.length) {
        const elId = readEbmlId(chunk, off, chunk.length);
        if (!elId) {
          off++;
          continue;
        }
        const elSz = readEbmlSize(chunk, off + elId.len, chunk.length);
        if (!elSz) {
          off++;
          continue;
        }

        const hdrLen = elId.len + elSz.len;
        const dStart = off + hdrLen;
        const dEnd = elSz.unknown ? chunk.length : dStart + elSz.val;

        if (elId.id === 0x1f43b675) {
          // Cluster header — step INTO cluster children directly!
          off = dStart;
          advanced = true;
          continue;
        }

        // If a leaf/block element spans past our current 8 MB window and we aren't at EOF, reload window at `off`
        if (!elSz.unknown && dEnd > chunk.length && sliceEnd < file.size) {
          // If this single element (e.g. giant video frame) is bigger than WINDOW_SIZE, skip over it by seeking!
          if (hdrLen + elSz.val > WINDOW_SIZE) {
            scanPos = scanPos + off + hdrLen + elSz.val;
            advanced = true;
            off = chunk.length;
            break;
          }
          scanPos = scanPos + off;
          advanced = true;
          off = chunk.length;
          break;
        }

        const safeEnd = Math.min(chunk.length, dEnd);

        if (elId.id === 0xe7) {
          // Cluster Timecode
          currentClusterTc = readEbmlUint(chunk, dStart, safeEnd - dStart);
        } else if (elId.id === 0xa3) {
          // SimpleBlock
          parseMkvBlockPayload(
            chunk,
            dStart,
            safeEnd,
            currentClusterTc,
            timecodeScaleNs,
            null,
            textTrackMap,
            cuesByTrack
          );
        } else if (elId.id === 0xa0) {
          // BlockGroup -> Block (0xA1) + BlockDuration (0x9B)
          let blockStart = -1;
          let blockEnd = -1;
          let blockDur: number | null = null;
          let bp = dStart;
          while (bp < safeEnd) {
            const bid = readEbmlId(chunk, bp, safeEnd);
            if (!bid) break;
            const bsz = readEbmlSize(chunk, bp + bid.len, safeEnd);
            if (!bsz) break;
            const bdStart = bp + bid.len + bsz.len;
            const bdEnd = Math.min(safeEnd, bdStart + bsz.val);
            if (bid.id === 0xa1) {
              blockStart = bdStart;
              blockEnd = bdEnd;
            } else if (bid.id === 0x9b) {
              blockDur = readEbmlUint(chunk, bdStart, bdEnd - bdStart);
            }
            bp = bdEnd;
          }
          if (blockStart >= 0 && blockEnd > blockStart) {
            parseMkvBlockPayload(
              chunk,
              blockStart,
              blockEnd,
              currentClusterTc,
              timecodeScaleNs,
              blockDur,
              textTrackMap,
              cuesByTrack
            );
          }
        } else if (
          elId.id === 0x1c53bb6b || // Cues
          elId.id === 0x1043a770 || // Chapters
          elId.id === 0x1254c367 || // Tags
          elId.id === 0x1941a469 // Attachments
        ) {
          // Skip non-cluster trailing metadata
          if (!elSz.unknown) {
            off = dEnd;
            advanced = true;
            continue;
          }
        }

        off = safeEnd;
        advanced = true;
      }

      if (off < chunk.length) {
        scanPos += off;
      } else if (!advanced) {
        scanPos = sliceEnd;
      } else if (sliceEnd >= file.size) {
        break;
      }
    }
  }

  const subtitles: ClientParsedSubtitleTrack[] = [];

  for (const tr of tracks) {
    if (tr.trackType !== 17) continue;
    const langLabel = formatLangLabel(tr.language);
    const baseName = tr.name
      ? tr.name.slice(0, 36)
      : langLabel
      ? langLabel
      : `Subtitle ${subtitles.length + 1}`;

    if (textTrackMap.has(tr.trackNumber)) {
      const cues = cuesByTrack.get(tr.trackNumber) || [];
      if (cues.length === 0) continue;
      cues.sort((a, b) => a.start - b.start);
      const uniqueLabel = subtitles.some((x) => x.label === baseName)
        ? `${baseName} #${subtitles.length + 1}`
        : baseName;
      subtitles.push({
        id: `sub-${tr.streamIndex}`,
        label: uniqueLabel,
        language: tr.language,
        streamIndex: tr.streamIndex,
        kind: 'text',
        codec: tr.codecId,
        isDefault: tr.isDefault,
        needsExtract: false,
        cues,
      });
    } else if (isMkvBitmapSubtitleCodec(tr.codecId)) {
      const badge = tr.codecId.toUpperCase().includes('PGS')
        ? 'PGS'
        : tr.codecId.toUpperCase().includes('VOBSUB')
        ? 'DVD'
        : 'DVB';
      const candidate = `${baseName} (${badge})`;
      const uniqueLabel = subtitles.some((x) => x.label === candidate)
        ? `${candidate} #${subtitles.length + 1}`
        : candidate;
      subtitles.push({
        id: `sub-${tr.streamIndex}`,
        label: uniqueLabel,
        language: tr.language,
        streamIndex: tr.streamIndex,
        kind: 'bitmap',
        codec: badge === 'PGS' ? 'hdmv_pgs_subtitle' : badge === 'DVD' ? 'dvd_subtitle' : 'dvb_subtitle',
        isDefault: tr.isDefault,
        needsExtract: true,
        cues: [],
      });
    }
  }

  return {
    format: 'mkv',
    subtitles,
    audioTracks,
    hasBitmapSubtitles: bitmapTracks.length > 0,
    videoCodec: mkvVideoCodec || undefined,
    videoCodecNative: mkvVideoNative,
  };
}

/**
 * Attempts instant, zero-upload local container parsing for MP4/M4V/MOV and MKV/WebM files.
 * Works on arbitrarily large videos (even >32 MB Cloud Run limit and multi-GB files).
 */
export async function parseVideoTracksClientSide(
  file: Blob
): Promise<ClientMediaParseResult | null> {
  if (!file || file.size < 16) return null;
  try {
    const magic = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    // Matroska / WebM EBML header: 1A 45 DF A3
    if (
      magic[0] === 0x1a &&
      magic[1] === 0x45 &&
      magic[2] === 0xdf &&
      magic[3] === 0xa3
    ) {
      return await parseMkvInBrowser(file);
    }
    // MP4 / M4V / MOV ISO-BMFF box header
    const fourCC = String.fromCharCode(magic[4], magic[5], magic[6], magic[7]);
    if (
      fourCC === 'ftyp' ||
      fourCC === 'moov' ||
      fourCC === 'mdat' ||
      fourCC === 'wide' ||
      fourCC === 'free'
    ) {
      return await parseMp4InBrowser(file);
    }
  } catch {
    // Fall back to chunked server FFprobe/FFmpeg pipeline
  }
  return null;
}
