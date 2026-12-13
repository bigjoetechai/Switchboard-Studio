import {
  AudioBusId,
  AudioBusState,
  AudioMasterSettings,
  BroadcastInput,
  OverlayChannelState,
  RecordConfig,
  SavedGraphicPreset,
  ShortcutBinding,
  StingerConfig,
  StreamConfig,
  StreamSlotConfig,
  StreamTransportMode,
  StudioPreferences,
  VerticalConfig,
  VideoResolution,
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

export const DEFAULT_AUDIO_BUSES = (): Record<AudioBusId, AudioBusState> => ({
  A: { id: 'A', enabled: true, volume: 1.0, muted: false, pfl: false, sendToMaster: false },
  B: { id: 'B', enabled: true, volume: 1.0, muted: false, pfl: false, sendToMaster: false },
  C: { id: 'C', enabled: true, volume: 1.0, muted: false, pfl: false, sendToMaster: false },
  D: { id: 'D', enabled: true, volume: 1.0, muted: false, pfl: false, sendToMaster: false },
});

export const DEFAULT_AUDIO = (afv = true) => ({
  volume: 0.85,
  pan: 0,
  muted: false,
  solo: false,
  afv,
  pfl: false,
  duckRole: 'none' as const,
  buses: { M: true, A: false, B: false, C: false, D: false },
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

export const VIDEO_RESOLUTIONS: { value: VideoResolution; label: string }[] = [
  { value: '426x240', label: '426 × 240 (240p)' },
  { value: '640x360', label: '640 × 360 (360p)' },
  { value: '854x480', label: '854 × 480 (480p SD)' },
  { value: '960x540', label: '960 × 540 (540p qHD)' },
  { value: '1280x720', label: '1280 × 720 (720p HD)' },
  { value: '1600x900', label: '1600 × 900 (900p HD+)' },
  { value: '1920x1080', label: '1920 × 1080 (1080p Full HD)' },
  { value: '2560x1440', label: '2560 × 1440 (1440p 2K QHD)' },
  { value: '3840x2160', label: '3840 × 2160 (2160p 4K UHD)' },
];

export const VIDEO_BITRATE_PRESETS: { value: number; label: string }[] = [
  { value: 1000, label: '1000 kbps (Low / Mobile)' },
  { value: 1500, label: '1500 kbps (480p Standard)' },
  { value: 2500, label: '2500 kbps (720p30)' },
  { value: 3500, label: '3500 kbps (720p60)' },
  { value: 4500, label: '4500 kbps (1080p30)' },
  { value: 6000, label: '6000 kbps (1080p60 Broadcast)' },
  { value: 8000, label: '8000 kbps (1080p High)' },
  { value: 10000, label: '10000 kbps (1440p30)' },
  { value: 12000, label: '12000 kbps (Master Archive)' },
  { value: 15000, label: '15000 kbps (1440p60 / High)' },
  { value: 20000, label: '20000 kbps (4K30)' },
  { value: 25000, label: '25000 kbps (4K High)' },
  { value: 35000, label: '35000 kbps (4K60 Ultra)' },
];

export interface StreamDestinationOption {
  id: string;
  label: string;
  destinationName: string;
  rtmpUrl: string;
  whipUrl?: string;
  transportMode?: StreamTransportMode;
  tagline: string;
}

export const STREAM_DESTINATIONS: StreamDestinationOption[] = [
  {
    id: 'youtube',
    label: 'YouTube Live',
    destinationName: 'YouTube Live',
    rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2',
    transportMode: 'rtmp',
    tagline: 'RTMP Ingest · Auto Server URL',
  },
  {
    id: 'facebook',
    label: 'Facebook Live',
    destinationName: 'Facebook Live',
    rtmpUrl: 'rtmps://live-api-s.facebook.com:443/rtmp/',
    transportMode: 'rtmp',
    tagline: 'RTMPS Secure Live',
  },
  {
    id: 'twitch',
    label: 'Twitch',
    destinationName: 'Twitch',
    rtmpUrl: 'rtmp://live.twitch.tv/app',
    transportMode: 'rtmp',
    tagline: 'Low-Latency Live',
  },
  {
    id: 'tiktok',
    label: 'TikTok Live',
    destinationName: 'TikTok Live',
    rtmpUrl: 'rtmp://push-rtmp-f5-tt.tiktokcdn.com/game',
    transportMode: 'rtmp',
    tagline: 'TikTok Live RTMP',
  },
  {
    id: 'instagram',
    label: 'Instagram Live',
    destinationName: 'Instagram Live',
    rtmpUrl: 'rtmps://live-upload.instagram.com:443/rtmp/',
    transportMode: 'rtmp',
    tagline: 'Live Producer RTMPS',
  },
  {
    id: 'kick',
    label: 'Kick',
    destinationName: 'Kick',
    rtmpUrl: 'rtmps://fa723fc1b171.global-contribute.live-video.net/app/',
    transportMode: 'rtmp',
    tagline: 'Kick RTMPS Ingest',
  },
  {
    id: 'x-twitter',
    label: 'X (Twitter) Live',
    destinationName: 'X (Twitter) Live',
    rtmpUrl: 'rtmp://va.pscp.tv:80/x',
    transportMode: 'rtmp',
    tagline: 'Media Studio Producer',
  },
  {
    id: 'linkedin',
    label: 'LinkedIn Live',
    destinationName: 'LinkedIn Live',
    rtmpUrl: 'rtmps://1-edge-upload.linkedin.com:1936/rtmp/',
    transportMode: 'rtmp',
    tagline: 'LinkedIn RTMPS Ingest',
  },
  {
    id: 'vimeo',
    label: 'Vimeo Live',
    destinationName: 'Vimeo Live',
    rtmpUrl: 'rtmps://rtmp-global.cloud.vimeo.com:443/live',
    transportMode: 'rtmp',
    tagline: 'Vimeo Global RTMPS',
  },
  {
    id: 'restream',
    label: 'Restream.io',
    destinationName: 'Restream.io',
    rtmpUrl: 'rtmp://live.restream.io/live',
    transportMode: 'rtmp',
    tagline: 'Multistream Relay RTMP',
  },
  {
    id: 'rumble',
    label: 'Rumble',
    destinationName: 'Rumble',
    rtmpUrl: 'rtmp://live.rumble.com/live',
    transportMode: 'rtmp',
    tagline: 'Rumble Live RTMP',
  },
  {
    id: 'custom-rtmp',
    label: 'Custom RTMP Server',
    destinationName: 'Custom RTMP',
    rtmpUrl: 'rtmp://',
    transportMode: 'rtmp',
    tagline: 'Standard RTMP Endpoint',
  },
  {
    id: 'custom-rtmps',
    label: 'Custom RTMPS Server',
    destinationName: 'Custom RTMPS',
    rtmpUrl: 'rtmps://',
    transportMode: 'rtmp',
    tagline: 'Encrypted RTMPS Endpoint',
  },
  {
    id: 'whip',
    label: 'WHIP (WebRTC)',
    destinationName: 'WHIP WebRTC',
    rtmpUrl: '',
    whipUrl: 'https://',
    transportMode: 'whip',
    tagline: 'Sub-second WebRTC Ingest',
  },
  {
    id: 'srt',
    label: 'SRT / Custom Ingest',
    destinationName: 'SRT Ingest',
    rtmpUrl: 'srt://',
    transportMode: 'auto',
    tagline: 'Custom SRT / Network Endpoint',
  },
];

export const INITIAL_STREAM_SLOTS: StreamSlotConfig[] = [
  {
    id: 'stream-slot-1',
    slotNumber: 1,
    platformId: '',
    destinationName: 'Stream 1',
    rtmpUrl: '',
    whipUrl: '',
    transportMode: 'auto',
    streamKey: '',
    resolution: '1920x1080',
    fps: 30,
    bitrateKbps: 6000,
  },
  {
    id: 'stream-slot-2',
    slotNumber: 2,
    platformId: '',
    destinationName: 'Stream 2',
    rtmpUrl: '',
    whipUrl: '',
    transportMode: 'auto',
    streamKey: '',
    resolution: '1920x1080',
    fps: 30,
    bitrateKbps: 6000,
  },
  {
    id: 'stream-slot-3',
    slotNumber: 3,
    platformId: '',
    destinationName: 'Stream 3',
    rtmpUrl: '',
    whipUrl: '',
    transportMode: 'auto',
    streamKey: '',
    resolution: '1920x1080',
    fps: 30,
    bitrateKbps: 4500,
  },
  {
    id: 'stream-slot-4',
    slotNumber: 4,
    platformId: '',
    destinationName: 'Stream 4',
    rtmpUrl: '',
    whipUrl: '',
    transportMode: 'auto',
    streamKey: '',
    resolution: '1280x720',
    fps: 30,
    bitrateKbps: 3500,
  },
];

export const INITIAL_STREAM_CONFIG: StreamConfig = {
  ...INITIAL_STREAM_SLOTS[0],
};

export const INITIAL_RECORD_CONFIG: RecordConfig = {
  format: 'webm-vp9',
  type: 'program',
  resolution: '1920x1080',
  bitrateKbps: 8000,
  filenamePrefix: 'Switchboard_PGM',
  storageLabel: 'Default Downloads Folder',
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
  buses: DEFAULT_AUDIO_BUSES(),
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
  { id: 'sc-next-slide', key: 'PageDown', label: 'Next Slide / Verse', actionDescription: 'Advance active Song slide or Bible verse' },
  { id: 'sc-prev-slide', key: 'PageUp', label: 'Previous Slide / Verse', actionDescription: 'Step back active Song slide or Bible verse' },
  { id: 'sc-bible-live', key: 'F9', label: 'Toggle Bible On Air', actionDescription: 'Show or hide Bible Scripture overlay' },
  { id: 'sc-songs-live', key: 'F10', label: 'Toggle Lyrics On Air', actionDescription: 'Show or hide Songs & Lyrics overlay' },
  { id: 'sc-hide-gfx', key: 'Escape', label: 'Hide All Lyrics & Bible', actionDescription: 'Clear Bible and Lyrics overlays off Program' },
];

export const INITIAL_GRAPHIC_PRESETS: SavedGraphicPreset[] = [
  {
    id: 'gfx-speaker-pastor',
    name: 'Speaker · Senior Pastor',
    category: 'lower-third',
    config: {
      template: 'lower-third-modern',
      headline: 'PASTOR DAVID MENSAH',
      subtitle: 'Senior Pastor · Sunday Worship Service',
      accentColor: '#8B5CF6',
      bgColor: 'rgba(15, 23, 42, 0.92)',
      textColor: '#F8FAFC',
    },
  },
  {
    id: 'gfx-speaker-worship',
    name: 'Speaker · Worship Leader',
    category: 'lower-third',
    config: {
      template: 'lower-third-news',
      headline: 'GRACE OSEI & WORSHIP TEAM',
      subtitle: 'Live Sanctuary Praise & Worship',
      accentColor: '#10B981',
      bgColor: 'rgba(15, 23, 42, 0.92)',
      textColor: '#F8FAFC',
    },
  },
  {
    id: 'gfx-ticker-welcome',
    name: 'Ticker · Welcome & Service Times',
    category: 'ticker',
    config: {
      template: 'ticker',
      headline: 'ANNOUNCEMENTS',
      subtitle:
        'WELCOME TO SUNDAY WORSHIP SERVICE  •  MIDWEEK PRAYER MEETING WEDNESDAY AT 7:00 PM  •  YOUTH FELLOWSHIP FRIDAY AT 6:30 PM  •  STAY CONNECTED ONLINE',
      accentColor: '#8B5CF6',
      bgColor: 'rgba(15, 23, 42, 0.94)',
      textColor: '#F8FAFC',
    },
  },
  {
    id: 'gfx-ticker-giving',
    name: 'Ticker · Giving & Community Outreach',
    category: 'ticker',
    config: {
      template: 'ticker',
      headline: 'COMMUNITY',
      subtitle:
        'THANK YOU FOR JOINING OUR LIVESTREAM  •  FOOD PANTRY DRIVE THIS SATURDAY 9AM–1PM  •  VOLUNTEER SIGN-UPS OPEN AT THE WELCOME DESK',
      accentColor: '#EAB308',
      bgColor: 'rgba(15, 23, 42, 0.94)',
      textColor: '#F8FAFC',
    },
  },
];

export const INITIAL_STUDIO_PREFERENCES: StudioPreferences = {
  theme: 'twitter-dark',
  previewColor: '#10B981',
  outputColor: '#EF4444',
  masterFrameRate: 'PAL 25p',
  outputSize: '1920x1080',
  outputAspectRatio: 'Widescreen',
  fullscreenSlot: 1,
  fullscreenDisplay: 'Display 2',
  customPositionEnabled: false,
  positionX: 0,
  positionY: 0,
  positionW: 0,
  positionH: 0,
  hideCursor: false,
  onTop: false,
  minimise: false,
  inputSize: '208x156',

  output1Source: 'Output',
  output2Source: 'Preview',
  ndiEnabled: false,
  ndiOutput1Enabled: true,
  ndiOutput2Enabled: false,
  ndiOutput1Name: 'Switchboard - Output 1',
  ndiOutput2Name: 'Switchboard - Output 2',
  srtEnabled: false,
  srtMode: 'listener',
  srtHost: '',
  srtPort: 9000,
  srtLatencyMs: 120,
  srtBitrateKbps: 6000,

  confirmOnClose: true,
  startMaximised: true,
  autoSavePresetOnExit: true,
  showAdvancedSettings: false,

  hardwareAcceleration: true,
  highInputPerformance: true,
  lowLatencyCapture: true,
  previewFpsCap: 30,
  audioBufferSize: 256,

  hardwareVideoDecoding: true,
  preferredVideoDecoder: 'auto',
  audioResamplerQuality: 'high',
  colorSpace: 'Rec. 709',

  externalResolution: '1920x1080',
  externalFrameRate: 30,
  externalAudioBus: 'Master',
  externalCleanFeed: true,
  virtualCameraEnabled: false,

  audioSampleRate: 48000,
  audioOutputDevice: 'Default System Audio Output',
  headphoneDevice: 'Default Headphones (Cue / PFL)',
  autoAfvNewInputs: false,

  webControllerEnabled: true,
  webControllerPort: 8088,
  webControllerReadOnly: false,
  webControllerPasscode: '',

  tallyEnabled: true,
  tallyProtocol: 'WebSocket',
  tallyShowOnCards: true,

  activators: [
    {
      id: 'act-1',
      event: 'Program Tally Active',
      inputLabel: 'Any Camera Input',
      action: 'Send Tally Red LED',
      enabled: true,
    },
    {
      id: 'act-2',
      event: 'Fade To Black Active',
      inputLabel: 'Master Bus',
      action: 'Mute Master Audio',
      enabled: true,
    },
    {
      id: 'act-3',
      event: 'Stream Live Started',
      inputLabel: 'Recording Engine',
      action: 'Auto-Start Local Recording',
      enabled: false,
    },
  ],
  scripts: [
    {
      id: 'scr-1',
      name: 'Lower-Third Intro Sequence',
      trigger: 'Manual / Hotkey',
      code: 'OverlayInput1In(Title)\nSleep(6000)\nOverlayInput1Out(Title)',
      enabled: true,
    },
    {
      id: 'scr-2',
      name: 'Clean Cut to Worship Lyrics',
      trigger: 'Manual',
      code: 'SetTransition(Fade, 500)\nPreviewInput(Songs)\nAutoTransition()',
      enabled: true,
    },
  ],

  alertsEnabled: true,
  alertOnStreamDrop: true,
  alertOnAudioClip: true,
  alertOnSilence: false,
  alertDroppedFramesThreshold: 25,
};

