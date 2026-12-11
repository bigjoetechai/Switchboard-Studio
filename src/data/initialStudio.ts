import {
  AudioMasterSettings,
  BroadcastInput,
  OverlayChannelState,
  ShortcutBinding,
  StingerConfig,
  StreamConfig,
  VerticalConfig,
} from '../types/broadcast';

export const DEFAULT_PTZ = () => ({
  zoom: 1,
  panX: 0,
  panY: 0,
  cropLeft: 0,
  cropRight: 0,
  cropTop: 0,
  cropBottom: 0,
  flipH: false,
  presets: [
    { name: 'Wide', zoom: 1, panX: 0, panY: 0 },
    { name: 'Medium', zoom: 1.45, panX: 0, panY: -6 },
    { name: 'Tight', zoom: 2.0, panX: 0, panY: -12 },
  ],
});

export const DEFAULT_COLOR = () => ({
  brightness: 0,
  contrast: 0,
  saturation: 0,
  hue: 0,
});

export const DEFAULT_CHROMA = (enabled = false, color = '#1BB94E') => ({
  enabled,
  color,
  similarity: 44,
  smoothness: 24,
  spill: 55,
});

export const DEFAULT_AUDIO = (afv = true) => ({
  volume: 0.85,
  pan: 0,
  muted: false,
  solo: false,
  afv,
  pfl: false,
  duckRole: 'none' as const,
  eqLow: 0,
  eqHigh: 0,
});

export function inputHasAudio(inp: BroadcastInput): boolean {
  if (typeof inp.hasAudio === 'boolean') return inp.hasAudio;
  return (
    inp.type === 'audio' ||
    inp.type === 'audio_input' ||
    inp.type === 'video' ||
    inp.type === 'dvd' ||
    inp.type === 'list'
  );
}

const VIDEO_EXT_LIST = [
  'mp4', 'm4v', 'mov', 'mkv', 'webm', 'avi', 'wmv', 'flv', 'f4v',
  'mpg', 'mpeg', 'mpe', 'mpv', 'ts', 'm2ts', 'mts', 'vob', 'ifo', 'bup',
  '3gp', '3g2', 'ogv', 'mxf', 'asf', 'rm', 'rmvb', 'divx', 'dv', 'm2v',
  'hevc', 'h264', 'h265',
];

const AUDIO_EXT_LIST = [
  'mp3', 'wav', 'wave', 'aac', 'm4a', 'm4b', 'm4p', 'flac', 'ogg', 'oga',
  'opus', 'wma', 'aiff', 'aif', 'aifc', 'alac', 'ac3', 'dts', 'amr', 'awb',
  'caf', 'mka', 'mid', 'midi', 'ra', 'ram', 'mp2', 'mpa', 'au', 'snd', 'wv',
  'ape', 'tak',
];

const IMAGE_EXT_LIST = [
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'tif', 'tiff',
  'avif', 'heic', 'heif', 'tga',
];

export const VIDEO_FILE_ACCEPT = [
  'video/*',
  ...VIDEO_EXT_LIST.map((ext) => `.${ext}`),
].join(',');

export const AUDIO_FILE_ACCEPT = [
  'audio/*',
  ...AUDIO_EXT_LIST.map((ext) => `.${ext}`),
].join(',');

export const IMAGE_FILE_ACCEPT = [
  'image/*',
  ...IMAGE_EXT_LIST.map((ext) => `.${ext}`),
].join(',');

export const DVD_FILE_ACCEPT = `${VIDEO_FILE_ACCEPT},.iso`;

export const LIST_FILE_ACCEPT = `${VIDEO_FILE_ACCEPT},${AUDIO_FILE_ACCEPT},${IMAGE_FILE_ACCEPT}`;

const VIDEO_EXT_SET = new Set(VIDEO_EXT_LIST);
const AUDIO_EXT_SET = new Set(AUDIO_EXT_LIST);
const IMAGE_EXT_SET = new Set(IMAGE_EXT_LIST);

export function classifyMediaFile(file: File): 'video' | 'audio' | 'image' | 'unknown' {
  const mime = (file.type || '').toLowerCase();
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('image/')) return 'image';

  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (VIDEO_EXT_SET.has(ext) || ext === 'iso') return 'video';
  if (AUDIO_EXT_SET.has(ext)) return 'audio';
  if (IMAGE_EXT_SET.has(ext)) return 'image';
  return 'unknown';
}

export const INITIAL_INPUTS: BroadcastInput[] = [
  {
    id: 'inp-cam1',
    number: 1,
    name: 'CAM 1 · Anchor Desk',
    type: 'image',
    category: 'cameras',
    src: '/src/assets/images/studio_anchor_cam_1796804466997.jpg',
    colorCorrection: DEFAULT_COLOR(),
    chromaKey: DEFAULT_CHROMA(false),
    ptz: DEFAULT_PTZ(),
    audio: { ...DEFAULT_AUDIO(false), muted: true },
    hasAudio: false,
    mediaStatus: 'live',
  },
  {
    id: 'inp-cam2',
    number: 2,
    name: 'CAM 2 · Live Stage',
    type: 'image',
    category: 'cameras',
    src: '/src/assets/images/concert_stage_cam_1796804467704.jpg',
    colorCorrection: DEFAULT_COLOR(),
    chromaKey: DEFAULT_CHROMA(false),
    ptz: DEFAULT_PTZ(),
    audio: { ...DEFAULT_AUDIO(false), muted: true },
    hasAudio: false,
    mediaStatus: 'live',
  },
  {
    id: 'inp-cam3',
    number: 3,
    name: 'CAM 3 · Green Screen Host',
    type: 'image',
    category: 'cameras',
    src: '/src/assets/images/greenscreen_host_cam_1796804468081.jpg',
    colorCorrection: DEFAULT_COLOR(),
    chromaKey: DEFAULT_CHROMA(true, '#17B94B'),
    ptz: DEFAULT_PTZ(),
    audio: { ...DEFAULT_AUDIO(false), muted: true },
    hasAudio: false,
    mediaStatus: 'live',
  },
  {
    id: 'inp-title1',
    number: 4,
    name: 'GFX · News Lower 3rd',
    type: 'title',
    category: 'titles',
    colorCorrection: DEFAULT_COLOR(),
    chromaKey: DEFAULT_CHROMA(false),
    ptz: DEFAULT_PTZ(),
    audio: { ...DEFAULT_AUDIO(false), muted: true },
    hasAudio: false,
    titleConfig: {
      template: 'lower-third-news',
      headline: 'GLOBAL SUMMIT KEYNOTE',
      subtitle: 'Live Multi-Camera Coverage · Studio A Control',
      accentColor: '#DC2626',
      bgColor: 'rgba(12, 17, 29, 0.92)',
      textColor: '#F8FAFC',
    },
  },
  {
    id: 'inp-sample-video',
    number: 5,
    name: 'VIDEO · Studio Promo',
    type: 'video',
    category: 'media',
    src: '/assets/samples/sample_promo.mp4',
    isPlaying: false,
    loop: true,
    colorCorrection: DEFAULT_COLOR(),
    chromaKey: DEFAULT_CHROMA(false),
    ptz: DEFAULT_PTZ(),
    audio: { ...DEFAULT_AUDIO(false), muted: true },
    hasAudio: true,
    mediaStatus: 'ready',
  },
  {
    id: 'inp-sample-audio',
    number: 6,
    name: 'AUDIO · Studio Theme.mp3',
    type: 'audio',
    category: 'media',
    src: '/assets/samples/sample_theme.mp3',
    isPlaying: false,
    loop: true,
    colorCorrection: DEFAULT_COLOR(),
    chromaKey: DEFAULT_CHROMA(false),
    ptz: DEFAULT_PTZ(),
    audio: { ...DEFAULT_AUDIO(false), muted: true, duckRole: 'target' },
    hasAudio: true,
    mediaStatus: 'ready',
  },
];

export const INITIAL_OVERLAYS: OverlayChannelState[] = [
  {
    channel: 1,
    inputId: 'inp-title1',
    active: false,
    placement: 'fullscreen',
    transition: 'slide-up',
    durationMs: 320,
    progress: 0,
  },
  {
    channel: 2,
    inputId: null,
    active: false,
    placement: 'fullscreen',
    transition: 'fade',
    durationMs: 280,
    progress: 0,
  },
  {
    channel: 3,
    inputId: 'inp-cam3',
    active: false,
    placement: 'pip-br',
    transition: 'fade',
    durationMs: 260,
    progress: 0,
  },
  {
    channel: 4,
    inputId: null,
    active: false,
    placement: 'fullscreen',
    transition: 'fade',
    durationMs: 240,
    progress: 0,
  },
  {
    channel: 5,
    inputId: null,
    active: false,
    placement: 'pip-tr',
    transition: 'fade',
    durationMs: 240,
    progress: 0,
  },
  {
    channel: 6,
    inputId: null,
    active: false,
    placement: 'pip-tl',
    transition: 'fade',
    durationMs: 240,
    progress: 0,
  },
  {
    channel: 7,
    inputId: null,
    active: false,
    placement: 'pip-bl',
    transition: 'fade',
    durationMs: 240,
    progress: 0,
  },
  {
    channel: 8,
    inputId: null,
    active: false,
    placement: 'fullscreen',
    transition: 'fade',
    durationMs: 240,
    progress: 0,
  },
];

export const INITIAL_STREAM_CONFIG: StreamConfig = {
  destinationName: 'YouTube Live / RTMP',
  rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
  whipUrl: '',
  transportMode: 'auto',
  streamKey: 'xxxx-xxxx-xxxx-xxxx',
  resolution: '1920x1080',
  fps: 30,
  bitrateKbps: 6000,
};

export const INITIAL_VERTICAL_CONFIG: VerticalConfig = {
  platform: 'tiktok',
  rtmpUrl: 'rtmp://push-rtmp-f5-tt.tiktokcdn.com/game',
  whipUrl: '',
  transportMode: 'auto',
  streamKey: 'stream-vertical-xxxx',
  resolution: '1080x1920',
  fps: 30,
  bitrateKbps: 4500,
  linkedToProgram: true,
  sourceInputId: null,
  fitMode: 'cover',
};

export const INITIAL_AUDIO_MASTER_SETTINGS: AudioMasterSettings = {
  limiterEnabled: true,
  duckingEnabled: true,
  duckingDepthDb: -12,
  pflVolume: 0.9,
  fadeAudioOnFtb: true,
};

export const INITIAL_STINGER_CONFIG: StingerConfig = {
  inputId: null,
  cutPoint: 0.5,
};

export const INITIAL_SHORTCUTS: ShortcutBinding[] = [
  { id: 'sc-cut', key: 'Space', label: 'Cut Transition', actionDescription: 'Instant cut Preview to Program' },
  { id: 'sc-auto', key: 'Enter', label: 'Auto Transition', actionDescription: 'Execute selected transition to Program' },
  { id: 'sc-ftb', key: 'b', label: 'Fade To Black', actionDescription: 'Toggle Fade To Black on Program output' },
  { id: 'sc-ov1', key: 'F1', label: 'Overlay 1', actionDescription: 'Toggle Overlay Channel 1' },
  { id: 'sc-ov2', key: 'F2', label: 'Overlay 2', actionDescription: 'Toggle Overlay Channel 2' },
  { id: 'sc-ov3', key: 'F3', label: 'Overlay 3', actionDescription: 'Toggle Overlay Channel 3' },
  { id: 'sc-ov4', key: 'F4', label: 'Overlay 4', actionDescription: 'Toggle Overlay Channel 4' },
  { id: 'sc-ov5', key: 'F5', label: 'Overlay 5', actionDescription: 'Toggle Overlay Channel 5' },
  { id: 'sc-ov6', key: 'F6', label: 'Overlay 6', actionDescription: 'Toggle Overlay Channel 6' },
  { id: 'sc-ov7', key: 'F7', label: 'Overlay 7', actionDescription: 'Toggle Overlay Channel 7' },
  { id: 'sc-ov8', key: 'F8', label: 'Overlay 8', actionDescription: 'Toggle Overlay Channel 8' },
  { id: 'sc-mute', key: 'm', label: 'Master Mute', actionDescription: 'Mute or unmute Master Audio Bus' },
  { id: 'sc-rep', key: 'r', label: 'Capture Replay', actionDescription: 'Save rolling buffer as Instant Replay clip' },
];
