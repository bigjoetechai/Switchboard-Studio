import { VideoAudioTrackOption, VideoSubtitleTrackOption } from '../types/broadcast';
import {
  cleanCueText,
  parseSrtOrVttText,
  parseVideoTracksClientSide,
} from './clientMediaParser';

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

export function cleanSubtitleText(raw: string): string {
  return cleanCueText(raw);
}

export function parseWebVttCues(vtt: string): SubtitleCue[] {
  return parseSrtOrVttText(vtt);
}

/**
 * Parses an external sidecar subtitle file (.srt, .vtt, .ass, .ssa) directly in the browser.
 */
export async function parseExternalSubtitleFile(
  file: File
): Promise<{ label: string; cues: SubtitleCue[] } | null> {
  if (!file || file.size <= 0 || file.size > 25 * 1024 * 1024) return null;
  try {
    const raw = await file.text();
    const cues = parseSrtOrVttText(raw);
    if (cues.length === 0) return null;
    const cleanName = file.name.replace(/\.[^/.]+$/, '').slice(0, 34) || 'External Subtitles';
    return { label: cleanName, cues };
  } catch {
    return null;
  }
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
 * from either extracted cues or the active native HTML5 TextTrack (any language).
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

export const getActiveEnglishCueText = getActiveSubtitleCueText;

// Chunked upload constants (each chunk is 4 MB — always safely under Cloud Run's 32 MB limit)
const CHUNK_UPLOAD_BYTES = 4 * 1024 * 1024;
const DIRECT_POST_THRESHOLD_BYTES = 10 * 1024 * 1024; // Only single-POST if <= 10 MB
const MAX_SERVER_UPLOAD_BYTES = 1400 * 1024 * 1024; // 1.4 GB chunked server cap

const sessionPromiseMap = new WeakMap<Blob, Promise<string | null>>();
const sessionIdMap = new WeakMap<Blob, string>();

async function ensureServerVideoSession(
  file: File | Blob,
  filename?: string,
  onProgress?: (pct: number) => void
): Promise<string | null> {
  if (!file || file.size <= 0 || file.size > MAX_SERVER_UPLOAD_BYTES) {
    return null;
  }
  const existing = sessionPromiseMap.get(file);
  if (existing) {
    const sid = await existing;
    if (sid) {
      onProgress?.(100);
      return sid;
    }
  }

  const task = (async (): Promise<string | null> => {
    try {
      onProgress?.(3);
      const safeName = encodeURIComponent(
        filename || (file instanceof File ? file.name : 'video.mp4')
      );
      const initRes = await fetch(`/api/video/session/init?filename=${safeName}`, {
        method: 'POST',
      });
      if (!initRes.ok) return null;
      const initJson = (await initRes.json()) as { sessionId?: string };
      const sessionId = initJson.sessionId;
      if (!sessionId) return null;

      let offset = 0;
      while (offset < file.size) {
        const end = Math.min(file.size, offset + CHUNK_UPLOAD_BYTES);
        const chunk = file.slice(offset, end);
        const chunkRes = await fetch(`/api/video/session/${encodeURIComponent(sessionId)}/chunk`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: chunk,
        });
        if (!chunkRes.ok) {
          void fetch(`/api/video/session/${encodeURIComponent(sessionId)}`, {
            method: 'DELETE',
          }).catch(() => {});
          return null;
        }
        offset = end;
        onProgress?.(Math.min(92, Math.max(5, Math.round((offset / file.size) * 90))));
      }

      sessionIdMap.set(file, sessionId);
      onProgress?.(95);
      return sessionId;
    } catch {
      return null;
    }
  })();

  sessionPromiseMap.set(file, task);
  const result = await task;
  if (!result) {
    sessionPromiseMap.delete(file);
  }
  return result;
}

export function releaseVideoServerSession(file?: Blob | null): void {
  if (!file) return;
  const sid = sessionIdMap.get(file);
  sessionIdMap.delete(file);
  sessionPromiseMap.delete(file);
  if (sid) {
    void fetch(`/api/video/session/${encodeURIComponent(sid)}`, {
      method: 'DELETE',
    }).catch(() => {});
  }
}

export interface ExtractedSubtitleTrack extends VideoSubtitleTrackOption {
  cues: SubtitleCue[];
}

export interface VideoMediaTracksResult {
  subtitles: ExtractedSubtitleTrack[];
  audioTracks: VideoAudioTrackOption[];
  durationSec?: number;
  videoCodec?: string;
  needsVideoTranscode?: boolean;
  needsAudioTranscode?: boolean;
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

function parseServerProbePayload(data: {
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
  videoCodec?: string;
  needsVideoTranscode?: boolean;
  needsAudioTranscode?: boolean;
}): VideoMediaTracksResult {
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
    videoCodec: typeof data.videoCodec === 'string' ? data.videoCodec : undefined,
    needsVideoTranscode: Boolean(data.needsVideoTranscode),
    needsAudioTranscode: Boolean(data.needsAudioTranscode),
  };
}

/**
 * Detects & extracts ALL embedded subtitle tracks (every language, text, CEA-608 CC, bitmap)
 * and ALL embedded audio tracks from ANY video file:
 * 1. First runs an instant, zero-upload local MP4/MOV/MKV/WebM container parser in the browser
 *    (works on multi-GB files with zero network overhead and bypasses proxy size limits).
 * 2. Falls back to the server FFprobe/FFmpeg analyzer via 4 MB chunked sessions for other
 *    containers (.avi, .ts, .m2ts, .mpg, .vob, .wmv, .flv) or CEA-608 closed captions.
 */
export async function extractVideoTracksAndSubtitles(
  file: File | Blob,
  filename?: string,
  onProgress?: (pct: number) => void
): Promise<VideoMediaTracksResult | null> {
  if (!file || file.size <= 0) {
    return null;
  }

  onProgress?.(5);
  // Step 1: Instant in-browser parser for MP4/M4V/MOV and MKV/WebM (zero network upload during playback)
  const localParsed = await parseVideoTracksClientSide(file);
  if (localParsed) {
    const primaryAud =
      localParsed.audioTracks.find((t) => t.isDefault) || localParsed.audioTracks[0];
    const needsVideoTranscode = localParsed.videoCodecNative === false;
    const needsAudioTranscode = Boolean(
      primaryAud &&
        (primaryAud.browserSupported === false ||
          (typeof primaryAud.channels === 'number' && primaryAud.channels > 2) ||
          (localParsed.format === 'mp4' && primaryAud.codec === 'opus'))
    );
    onProgress?.(100);
    return {
      subtitles: localParsed.subtitles,
      audioTracks: localParsed.audioTracks,
      videoCodec: localParsed.videoCodec,
      needsVideoTranscode,
      needsAudioTranscode,
    };
  }

  // Step 2: Server FFprobe/FFmpeg analyzer ONLY for non-MP4/MKV containers (.avi, .ts, .wmv, .mpg, .vob, .flv)
  try {
    if (file.size <= DIRECT_POST_THRESHOLD_BYTES) {
      onProgress?.(35);
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 35000);
      try {
        const safeName = encodeURIComponent(
          filename || (file instanceof File ? file.name : 'video.mp4')
        );
        const res = await fetch(`/api/video/subtitles?filename=${safeName}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file,
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          const parsed = parseServerProbePayload(data);
          onProgress?.(100);
          return parsed;
        }
      } finally {
        window.clearTimeout(timeout);
      }
    } else if (file.size <= MAX_SERVER_UPLOAD_BYTES) {
      const sessionId = await ensureServerVideoSession(file, filename, onProgress);
      if (sessionId) {
        onProgress?.(96);
        const res = await fetch(`/api/video/session/${encodeURIComponent(sessionId)}/probe`, {
          method: 'POST',
        });
        if (res.ok) {
          const data = await res.json();
          const parsed = parseServerProbePayload(data);
          onProgress?.(100);
          return parsed;
        }
      }
    }
  } catch {
    // ignore server probe failures
  }

  onProgress?.(100);
  return null;
}

/**
 * Extracts a single text subtitle stream on demand via chunked session or direct upload.
 */
export async function extractVideoSubtitleTrackCues(
  file: File | Blob,
  streamIndex: number,
  filename?: string
): Promise<SubtitleCue[] | null> {
  if (
    !file ||
    file.size <= 0 ||
    file.size > MAX_SERVER_UPLOAD_BYTES ||
    !Number.isInteger(streamIndex) ||
    streamIndex < 0 ||
    streamIndex > 63
  ) {
    return null;
  }

  try {
    let res: Response;
    if (file.size <= DIRECT_POST_THRESHOLD_BYTES && !sessionIdMap.has(file)) {
      const safeName = encodeURIComponent(
        filename || (file instanceof File ? file.name : 'video.mp4')
      );
      res = await fetch(
        `/api/video/subtitle-track?streamIndex=${streamIndex}&filename=${safeName}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file,
        }
      );
    } else {
      const sessionId = await ensureServerVideoSession(file, filename);
      if (!sessionId) return null;
      res = await fetch(
        `/api/video/session/${encodeURIComponent(sessionId)}/subtitle-track?streamIndex=${streamIndex}`,
        { method: 'POST' }
      );
    }
    if (!res.ok) return null;
    const data = (await res.json()) as { vtt?: string };
    if (typeof data.vtt !== 'string' || !data.vtt.trim()) return null;
    const cues = parseWebVttCues(data.vtt);
    return cues.length > 0 ? cues : null;
  } catch {
    return null;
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
    file.size > MAX_SERVER_UPLOAD_BYTES ||
    !Number.isInteger(streamIndex) ||
    streamIndex < 0 ||
    streamIndex > 63
  ) {
    return null;
  }

  try {
    let res: Response;
    if (file.size <= DIRECT_POST_THRESHOLD_BYTES && !sessionIdMap.has(file)) {
      const safeName = encodeURIComponent(
        filename || (file instanceof File ? file.name : 'video.mp4')
      );
      res = await fetch(
        `/api/video/subtitle-overlay?streamIndex=${streamIndex}&filename=${safeName}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file,
        }
      );
    } else {
      const sessionId = await ensureServerVideoSession(file, filename);
      if (!sessionId) return null;
      res = await fetch(
        `/api/video/session/${encodeURIComponent(sessionId)}/subtitle-overlay?streamIndex=${streamIndex}`,
        { method: 'POST' }
      );
    }
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size === 0) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

/**
 * Renders ANY embedded audio track (0-based audio stream index) via server FFmpeg
 * (automatically using 4 MB chunked sessions for files > 10 MB so Cloud Run never returns 413).
 */
export async function extractVideoAudioTrackUrl(
  file: File | Blob,
  trackIndex: number,
  filename?: string
): Promise<string | null> {
  if (
    !file ||
    file.size <= 0 ||
    file.size > MAX_SERVER_UPLOAD_BYTES ||
    !Number.isInteger(trackIndex) ||
    trackIndex < 0 ||
    trackIndex > 31
  ) {
    return null;
  }

  try {
    let res: Response;
    if (file.size <= DIRECT_POST_THRESHOLD_BYTES && !sessionIdMap.has(file)) {
      const safeName = encodeURIComponent(
        filename || (file instanceof File ? file.name : 'video.mp4')
      );
      res = await fetch(
        `/api/video/audio-track?trackIndex=${trackIndex}&filename=${safeName}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file,
        }
      );
    } else {
      const sessionId = await ensureServerVideoSession(file, filename);
      if (!sessionId) return null;
      res = await fetch(
        `/api/video/session/${encodeURIComponent(sessionId)}/audio-track?trackIndex=${trackIndex}`,
        { method: 'POST' }
      );
    }
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob || blob.size === 0) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

/**
 * Optimizes any video with heavy, freezing, or unsupported video/audio codecs (AV1, HEVC/H.265,
 * 10-bit profiles, VP9+Opus-in-MP4, AC3/DTS/TrueHD, MKV/AVI/WMV/FLV/TS/ProRes) via server FFmpeg
 * into a hardware-friendly 8-bit H.264 + 48kHz Stereo AAC MP4 served via HTTP Range streaming.
 */
export async function transcodeVideoForSmoothPlayback(
  file: File | Blob,
  filename?: string,
  onProgress?: (pct: number) => void
): Promise<string | null> {
  if (!file || file.size <= 0 || file.size > MAX_SERVER_UPLOAD_BYTES) {
    return null;
  }
  try {
    const sessionId = await ensureServerVideoSession(file, filename, (pct) => {
      onProgress?.(Math.min(70, Math.round(pct * 0.7)));
    });
    if (!sessionId) return null;
    onProgress?.(78);
    const res = await fetch(
      `/api/video/session/${encodeURIComponent(sessionId)}/transcode-smooth`,
      { method: 'POST' }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; streamUrl?: string };
    onProgress?.(100);
    return data.ok && typeof data.streamUrl === 'string' ? data.streamUrl : null;
  } catch {
    return null;
  }
}
