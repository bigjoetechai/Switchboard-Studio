import { VideoAudioTrackOption, VideoSubtitleTrackOption } from '../types/broadcast';

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

export function cleanSubtitleText(raw: string): string {
  return raw
    .replace(/\{\\[^}]*\}/g, '') // Strip ASS/SSA override tags
    .replace(/<[^>]+>/g, '') // Strip WebVTT/HTML tags
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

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

export function parseWebVttCues(vtt: string): SubtitleCue[] {
  const normalized = vtt
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length === 0) continue;
    if (
      lines[0].startsWith('WEBVTT') ||
      lines[0].startsWith('NOTE') ||
      lines[0].startsWith('STYLE') ||
      lines[0].startsWith('REGION')
    ) {
      continue;
    }

    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx < 0) continue;

    const timeLine = lines[timeLineIdx];
    const [rawStart, rawEndRest] = timeLine.split('-->');
    if (!rawStart || !rawEndRest) continue;
    const rawEnd = rawEndRest.trim().split(/\s+/)[0];
    const start = parseTimestampSec(rawStart);
    const end = parseTimestampSec(rawEnd);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;

    const text = cleanSubtitleText(lines.slice(timeLineIdx + 1).join('\n'));
    if (!text) continue;

    cues.push({ start, end, text });
  }

  cues.sort((a, b) => a.start - b.start);
  return cues;
}

/**
 * Sets which native HTML5 TextTrack is active (kept in 'hidden' mode so the canvas
 * compositor renders crisp broadcast subtitles without double-rendering browser captions).
 */
export function setActiveNativeSubtitleTrack(
  video: HTMLVideoElement,
  nativeIndex: number | null
): void {
  const tracks = video.textTracks;
  if (!tracks || tracks.length === 0) return;
  for (let i = 0; i < tracks.length; i++) {
    tracks[i].mode = nativeIndex === i ? 'hidden' : 'disabled';
  }
}

/**
 * Discovers ALL native HTML5 TextTracks embedded in any language on a video element.
 * Keeps the default/first track in 'hidden' mode for canvas rendering and disables
 * browser default overlay rendering so captions are cleanly composited.
 */
export function attachNativeSubtitleTracks(
  video: HTMLVideoElement,
  onDetected?: (tracks: VideoSubtitleTrackOption[]) => void
): () => void {
  let lastSig = '';
  let initializedSelection = false;

  const inspectTracks = () => {
    const tracks = video.textTracks;
    if (!tracks || tracks.length === 0) return;

    const detected: VideoSubtitleTrackOption[] = [];
    for (let i = 0; i < tracks.length; i++) {
      const tr = tracks[i];
      const isCaptionKind =
        !tr.kind || tr.kind === 'subtitles' || tr.kind === 'captions';
      if (!isCaptionKind) {
        tr.mode = 'disabled';
        continue;
      }

      // Never allow native browser overlay rendering ('showing'); keep hidden when active
      if (tr.mode === 'showing') {
        tr.mode = 'hidden';
      }

      const lang = (tr.language || '').trim();
      const rawLabel = (tr.label || '').trim();
      const label =
        rawLabel ||
        (lang && lang.toLowerCase() !== 'und'
          ? `Subtitle (${lang.toUpperCase()})`
          : `Subtitle ${detected.length + 1}`);

      detected.push({
        id: `native-${i}`,
        label,
        language: lang || undefined,
        kind: 'native',
        nativeIndex: i,
        isDefault: detected.length === 0,
      });
    }

    if (detected.length > 0 && !initializedSelection) {
      initializedSelection = true;
      const firstNativeIdx = detected[0].nativeIndex ?? 0;
      setActiveNativeSubtitleTrack(video, firstNativeIdx);
    }

    const sig = detected.map((d) => `${d.id}:${d.label}`).join('|');
    if (detected.length > 0 && sig !== lastSig) {
      lastSig = sig;
      onDetected?.(detected);
    }
  };

  inspectTracks();
  video.addEventListener('loadedmetadata', inspectTracks);
  video.addEventListener('loadeddata', inspectTracks);
  const tt = video.textTracks;
  tt?.addEventListener?.('addtrack', inspectTracks);
  tt?.addEventListener?.('change', inspectTracks);

  return () => {
    video.removeEventListener('loadedmetadata', inspectTracks);
    video.removeEventListener('loadeddata', inspectTracks);
    tt?.removeEventListener?.('addtrack', inspectTracks);
    tt?.removeEventListener?.('change', inspectTracks);
  };
}

/**
 * Returns the active subtitle cue text for the current video playback timestamp
 * from either extracted server cues or the active native HTML5 TextTrack (any language).
 */
export function getActiveSubtitleCueText(
  video: HTMLVideoElement,
  extractedCues?: SubtitleCue[]
): string | null {
  const t = video.currentTime;

  if (extractedCues && extractedCues.length > 0 && Number.isFinite(t)) {
    const activeLines: string[] = [];
    for (let i = 0; i < extractedCues.length; i++) {
      const cue = extractedCues[i];
      if (cue.start > t) break;
      if (t >= cue.start && t <= cue.end) {
        activeLines.push(cue.text);
      }
    }
    if (activeLines.length > 0) {
      return activeLines.join('\n');
    }
  }

  // Fallback to whichever native HTML5 TextTrack is active (hidden)
  const tracks = video.textTracks;
  if (tracks && tracks.length > 0) {
    for (let i = 0; i < tracks.length; i++) {
      const tr = tracks[i];
      if (tr.mode === 'disabled') continue;
      if (tr.mode === 'showing') {
        tr.mode = 'hidden';
      }
      const cues = tr.activeCues;
      if (cues && cues.length > 0) {
        const parts: string[] = [];
        for (let j = 0; j < cues.length; j++) {
          const c = cues[j] as VTTCue;
          if (typeof c?.text === 'string') {
            const cleaned = cleanSubtitleText(c.text);
            if (cleaned) parts.push(cleaned);
          }
        }
        if (parts.length > 0) return parts.join('\n');
      }
    }
  }

  return null;
}

// Backward-compatible export alias
export const getActiveEnglishCueText = getActiveSubtitleCueText;

const MAX_MEDIA_PROBE_BYTES = 350 * 1024 * 1024; // 350 MB safety cap

export interface ExtractedSubtitleTrack extends VideoSubtitleTrackOption {
  cues: SubtitleCue[];
}

export interface VideoMediaTracksResult {
  subtitles: ExtractedSubtitleTrack[];
  audioTracks: VideoAudioTrackOption[];
  durationSec?: number;
}

interface NativeAudioTrackListLike {
  length: number;
  [index: number]: {
    id?: string;
    label?: string;
    language?: string;
    enabled: boolean;
  };
}

export function detectNativeVideoAudioTracks(video: HTMLVideoElement): VideoAudioTrackOption[] {
  const tracks = (video as HTMLVideoElement & { audioTracks?: NativeAudioTrackListLike }).audioTracks;
  if (!tracks || tracks.length === 0) return [];
  const out: VideoAudioTrackOption[] = [];
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i];
    const parts = [`Track ${i + 1}`];
    if (tr.label) parts.push(tr.label);
    else if (tr.language) parts.push(tr.language.toUpperCase());
    else parts.push('Default Audio');
    out.push({
      id: tr.id || `aud-${i}`,
      trackIndex: i,
      label: parts.join(' · '),
      language: tr.language || undefined,
      isDefault: tr.enabled || i === 0,
      browserSupported: true,
    });
  }
  return out;
}

/**
 * Uploads an imported video file to the server FFprobe/FFmpeg analyzer so ALL
 * embedded subtitle tracks (every language, text, CEA-608 CC, and bitmap PGS/DVD/DVB)
 * and ALL embedded audio tracks (every language & codec) are detected automatically.
 */
export async function extractVideoTracksAndSubtitles(
  file: File | Blob,
  filename?: string
): Promise<VideoMediaTracksResult | null> {
  if (!file || file.size <= 0 || file.size > MAX_MEDIA_PROBE_BYTES) {
    return null;
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 45000);

  try {
    const safeName = encodeURIComponent(filename || (file instanceof File ? file.name : 'video.mp4'));
    const res = await fetch(`/api/video/subtitles?filename=${safeName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
      },
      body: file,
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      hasSubtitles?: boolean;
      trackLabel?: string;
      vtt?: string;
      durationSec?: number;
      subtitles?: Array<{
        id?: string;
        label?: string;
        language?: string;
        streamIndex?: number;
        kind?: 'text' | 'bitmap' | 'cc' | 'native';
        codec?: string;
        isDefault?: boolean;
        needsExtract?: boolean;
        vtt?: string;
      }>;
      englishSubtitles?: Array<{
        id?: string;
        label?: string;
        language?: string;
        streamIndex?: number;
        kind?: 'text' | 'bitmap' | 'cc' | 'native';
        codec?: string;
        isDefault?: boolean;
        needsExtract?: boolean;
        vtt?: string;
      }>;
      audioTracks?: VideoAudioTrackOption[];
    };

    const rawSubs = Array.isArray(data.subtitles)
      ? data.subtitles
      : Array.isArray(data.englishSubtitles)
      ? data.englishSubtitles
      : [];

    const subtitles: ExtractedSubtitleTrack[] = [];
    rawSubs.forEach((tr, idx) => {
      const kind = tr.kind || 'text';
      if (typeof tr.vtt === 'string' && tr.vtt.trim()) {
        const cues = parseWebVttCues(tr.vtt);
        if (cues.length > 0) {
          subtitles.push({
            id: tr.id || `sub-${idx}`,
            label: tr.label || `Subtitle ${idx + 1}`,
            language: tr.language,
            streamIndex: tr.streamIndex,
            kind,
            codec: tr.codec,
            isDefault: tr.isDefault,
            needsExtract: false,
            cues,
          });
        }
      } else if (kind === 'bitmap' || tr.needsExtract) {
        subtitles.push({
          id: tr.id || `sub-${idx}`,
          label: tr.label || `Subtitle ${idx + 1}`,
          language: tr.language,
          streamIndex: tr.streamIndex,
          kind,
          codec: tr.codec,
          isDefault: tr.isDefault,
          needsExtract: true,
          cues: [],
        });
      }
    });

    if (subtitles.length === 0 && typeof data.vtt === 'string' && data.vtt.trim()) {
      const cues = parseWebVttCues(data.vtt);
      if (cues.length > 0) {
        subtitles.push({
          id: 'sub-0',
          label: data.trackLabel || 'Subtitle 1',
          kind: 'text',
          cues,
        });
      }
    }

    const audioTracks: VideoAudioTrackOption[] = Array.isArray(data.audioTracks)
      ? data.audioTracks.filter(
          (a) => a && typeof a.trackIndex === 'number' && typeof a.label === 'string'
        )
      : [];

    return {
      subtitles,
      audioTracks,
      durationSec: typeof data.durationSec === 'number' ? data.durationSec : undefined,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

/**
 * Extracts a single text subtitle stream on demand (used when a video contains
 * more than 10 embedded subtitle tracks).
 */
export async function extractVideoSubtitleTrackCues(
  file: File | Blob,
  streamIndex: number,
  filename?: string
): Promise<SubtitleCue[] | null> {
  if (
    !file ||
    file.size <= 0 ||
    file.size > MAX_MEDIA_PROBE_BYTES ||
    !Number.isInteger(streamIndex) ||
    streamIndex < 0 ||
    streamIndex > 63
  ) {
    return null;
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30000);

  try {
    const safeName = encodeURIComponent(filename || (file instanceof File ? file.name : 'video.mp4'));
    const res = await fetch(
      `/api/video/subtitle-track?streamIndex=${streamIndex}&filename=${safeName}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
        },
        body: file,
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { vtt?: string };
    if (typeof data.vtt !== 'string' || !data.vtt.trim()) return null;
    const cues = parseWebVttCues(data.vtt);
    return cues.length > 0 ? cues : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

/**
 * Renders a bitmap/image-based embedded subtitle track (PGS, DVD VobSub, DVB, XSUB)
 * into a transparent alpha WebM overlay video synchronized with the source video.
 */
export async function extractVideoBitmapSubtitleOverlayUrl(
  file: File | Blob,
  streamIndex: number,
  filename?: string
): Promise<string | null> {
  if (
    !file ||
    file.size <= 0 ||
    file.size > MAX_MEDIA_PROBE_BYTES ||
    !Number.isInteger(streamIndex) ||
    streamIndex < 0 ||
    streamIndex > 63
  ) {
    return null;
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 85000);

  try {
    const safeName = encodeURIComponent(filename || (file instanceof File ? file.name : 'video.mp4'));
    const res = await fetch(
      `/api/video/subtitle-overlay?streamIndex=${streamIndex}&filename=${safeName}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
        },
        body: file,
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size === 0) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

/**
 * Extracts/renders ANY embedded audio track (0-based audio stream index) from a video
 * via the server FFmpeg endpoint and returns an object URL for synchronized playback.
 * Supports AAC, AC3, E-AC3, DTS, TrueHD, FLAC, Opus, Vorbis, MP3, MP2, WMA, PCM, ALAC, etc.
 */
export async function extractVideoAudioTrackUrl(
  file: File | Blob,
  trackIndex: number,
  filename?: string
): Promise<string | null> {
  if (
    !file ||
    file.size <= 0 ||
    file.size > MAX_MEDIA_PROBE_BYTES ||
    !Number.isInteger(trackIndex) ||
    trackIndex < 0 ||
    trackIndex > 31
  ) {
    return null;
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 65000);

  try {
    const safeName = encodeURIComponent(filename || (file instanceof File ? file.name : 'video.mp4'));
    const res = await fetch(
      `/api/video/audio-track?trackIndex=${trackIndex}&filename=${safeName}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
        },
        body: file,
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size === 0) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}
