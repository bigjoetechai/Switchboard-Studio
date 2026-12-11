export type InputType =
  | 'image'
  | 'video'
  | 'webcam'
  | 'screen'
  | 'colorbars'
  | 'clock'
  | 'title'
  | 'multiview'
  | 'ndi_sim'
  | 'audio'
  | 'audio_input'
  | 'dvd'
  | 'list'
  | 'stream'
  | 'replay'
  | 'stinger'
  | 'delay'
  | 'photos'
  | 'powerpoint'
  | 'colour'
  | 'browser'
  | 'videocall'
  | 'zoom'
  | 'telestrator';

export type InputCategory = 'all' | 'cameras' | 'media' | 'titles' | 'virtual';

export type TransitionType =
  | 'cut'
  | 'fade'
  | 'wipe-left'
  | 'wipe-right'
  | 'wipe-up'
  | 'wipe-down'
  | 'zoom'
  | 'slide-left'
  | 'merge'
  | 'stinger';

export type OverlayPlacement =
  | 'fullscreen'
  | 'lower-third'
  | 'pip-tr'
  | 'pip-tl'
  | 'pip-br'
  | 'pip-bl'
  | 'bug-tr'
  | 'ticker';

export interface ChromaKeyConfig {
  enabled: boolean;
  color: string;
  similarity: number; // 0 to 100
  smoothness: number; // 0 to 100
  spill: number; // 0 to 100
}

export interface ColorCorrectionConfig {
  brightness: number; // -50 to 50
  contrast: number; // -50 to 50
  saturation: number; // -100 to 100
  hue: number; // -180 to 180
}

export interface PTZPreset {
  name: string;
  zoom: number;
  panX: number;
  panY: number;
}

export interface PTZConfig {
  zoom: number; // 1.0 to 3.0
  panX: number; // -50 to 50
  panY: number; // -50 to 50
  cropLeft: number; // 0 to 45
  cropRight: number; // 0 to 45
  cropTop: number; // 0 to 45
  cropBottom: number; // 0 to 45
  flipH: boolean;
  presets: PTZPreset[];
}

export type TitleTemplate =
  | 'lower-third-news'
  | 'lower-third-modern'
  | 'scoreboard'
  | 'ticker'
  | 'countdown'
  | 'social-card'
  | 'station-bug';

export interface TitleConfig {
  template: TitleTemplate;
  headline: string;
  subtitle: string;
  accentColor: string;
  bgColor: string;
  textColor: string;
  homeTeam?: string;
  homeScore?: number;
  awayTeam?: string;
  awayScore?: number;
  countdownSeconds?: number;
}

export interface MultiViewLayer {
  id: string;
  inputId: string | null;
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
  visible: boolean;
}

export type DuckRole = 'none' | 'trigger' | 'target';

export interface AudioChannelConfig {
  volume: number; // 0..1.5 (1.0 = 0dB)
  pan: number; // -1..1
  muted: boolean;
  solo: boolean;
  afv: boolean; // Audio Follow Video
  pfl?: boolean; // Pre-Fader Listen / Headphone Cue Bus
  duckRole?: DuckRole; // Auto-Ducking voice trigger or background bed target
  eqLow: number; // -12..12 dB
  eqHigh: number; // -12..12 dB
}

export interface PlaylistItem {
  url: string;
  name: string;
  mediaType: 'video' | 'audio' | 'image';
  storageId?: string;
}

export interface BroadcastInput {
  id: string;
  number: number;
  name: string;
  type: InputType;
  category: Exclude<InputCategory, 'all'>;
  src?: string;
  mediaStorageId?: string;
  isPlaying?: boolean;
  loop?: boolean;
  currentTime?: number;
  duration?: number;
  colorCorrection: ColorCorrectionConfig;
  chromaKey: ChromaKeyConfig;
  ptz: PTZConfig;
  titleConfig?: TitleConfig;
  multiViewLayers?: MultiViewLayer[];
  audio: AudioChannelConfig;
  hasAudio?: boolean;
  mediaStatus?: 'ready' | 'live' | 'ended' | 'error';
  testToneEnabled?: boolean;
  solidColor?: string;
  sourceUrl?: string;
  slides?: string[];
  slideStorageIds?: string[];
  playlistItems?: PlaylistItem[];
  slideIndex?: number;
  slideIntervalMs?: number;
  delaySourceId?: string;
  delaySeconds?: number;
  alphaChannel?: boolean;
  interlaced?: boolean;
  callLabel?: string;
}

export type OverlayChannelNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface OverlayChannelState {
  channel: OverlayChannelNumber;
  inputId: string | null;
  active: boolean;
  placement: OverlayPlacement;
  transition: 'fade' | 'slide-up' | 'slide-left' | 'cut';
  durationMs: number;
  progress: number; // 0..1 animation state
}

export interface ReplayClip {
  id: string;
  label: string;
  frames: HTMLCanvasElement[];
  fps: number;
  createdAt: string;
  durationSec: number;
}

export type StreamTransportMode = 'auto' | 'whip' | 'rtmp';
export type StreamConnectionState = 'idle' | 'connecting' | 'live' | 'error';

export interface StreamConfig {
  destinationName: string;
  rtmpUrl: string;
  whipUrl?: string;
  transportMode?: StreamTransportMode;
  streamKey: string;
  resolution: '1920x1080' | '1280x720' | '3840x2160';
  fps: 30 | 60;
  bitrateKbps: number;
}

export type VerticalPlatform = 'tiktok' | 'instagram' | 'youtube-shorts';

export interface VerticalConfig {
  platform: VerticalPlatform;
  rtmpUrl: string;
  whipUrl?: string;
  transportMode?: StreamTransportMode;
  streamKey: string;
  resolution: '1080x1920' | '720x1280';
  fps: 30 | 60;
  bitrateKbps: number;
  linkedToProgram: boolean;
  sourceInputId: string | null;
  fitMode: 'cover' | 'contain';
}

export interface StingerConfig {
  inputId: string | null;
  cutPoint: number; // 0.1..0.9
}

export interface AudioMasterSettings {
  limiterEnabled: boolean;
  duckingEnabled: boolean;
  duckingDepthDb: number; // -24 to -3
  pflVolume: number; // 0 to 1.5
  fadeAudioOnFtb: boolean;
}

export interface ShortcutBinding {
  id: string;
  key: string;
  label: string;
  actionDescription: string;
}

export interface StudioPreset {
  id: string;
  name: string;
  savedAt: string;
  previewId: string;
  programId: string;
  inputs: BroadcastInput[];
  overlays: OverlayChannelState[];
  streamConfig: StreamConfig;
  audioMasterSettings?: AudioMasterSettings;
  stingerConfig?: StingerConfig;
  skippedLiveCount?: number;
}
