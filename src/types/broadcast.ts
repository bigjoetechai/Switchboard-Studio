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
  | 'telestrator'
  | 'bible'
  | 'songs'
  | 'teleprompter';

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

export type AudioBusId = 'A' | 'B' | 'C' | 'D';

export interface AudioBusRouting {
  M: boolean;
  A: boolean;
  B: boolean;
  C: boolean;
  D: boolean;
}

export interface AudioBusState {
  id: AudioBusId;
  enabled?: boolean;
  volume: number; // 0..1.5
  muted: boolean;
  pfl: boolean;
  sendToMaster: boolean;
}

export interface AudioChannelConfig {
  volume: number; // 0..1.5 (1.0 = 0dB)
  pan: number; // -1..1
  muted: boolean;
  solo: boolean;
  afv: boolean; // Audio Follow Video
  pfl?: boolean; // Pre-Fader Listen / Headphone Cue Bus
  duckRole?: DuckRole; // Auto-Ducking voice trigger or background bed target
  buses?: AudioBusRouting; // M (Master) + A, B, C, D bus routing
  eqLow: number; // -12..12 dB
  eqMid?: number; // -12..12 dB (1.2 kHz peaking)
  eqHigh: number; // -12..12 dB
  delayMs?: number; // 0..500 ms lip-sync offset
  gateThresholdDb?: number; // -80 (off) .. -10 dB noise gate
  compressorEnabled?: boolean;
  compressorThresholdDb?: number; // -40..0 dB
}

export interface TelestratorPoint {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
}

export type TelestratorTool =
  | 'pen'
  | 'highlighter'
  | 'line'
  | 'arrow'
  | 'double_arrow'
  | 'rect'
  | 'circle'
  | 'spotlight'
  | 'text'
  | 'laser';

export interface TelestratorStroke {
  id: string;
  color: string;
  width: number; // px reference at 360p height
  tool?: TelestratorTool;
  highlighter?: boolean;
  points: TelestratorPoint[];
  text?: string;
  glow?: boolean;
  createdAt?: number;
  fadeAfterMs?: number;
  author?: string;
}

export interface SubtitleStyleConfig {
  sizeScale: number; // 0.7..1.6
  bottomOffsetPct: number; // 2..25
  shadowStrength: number; // 0.3..1.5
  textColor: string;
}

export type MidiActionType =
  | 'tbar'
  | 'cut'
  | 'auto'
  | 'ftb'
  | 'master-volume'
  | 'master-mute'
  | 'input-volume'
  | 'input-mute';

export interface MidiMapping {
  id: string;
  label: string;
  action: MidiActionType;
  channel: number; // 1..16
  messageType: 'cc' | 'note';
  ccOrNote: number; // 0..127
  targetInputId?: string;
}

export interface DesktopDisplayInfo {
  id: number;
  index?: number;
  label: string;
  primary: boolean;
  bounds: { x: number; y: number; width: number; height: number };
}

export interface DesktopCaptureSource {
  id: string;
  name: string;
  kind: 'screen' | 'window';
  thumbnailDataUrl: string;
}

export interface PlaylistItem {
  url: string;
  name: string;
  mediaType: 'video' | 'audio' | 'image';
  storageId?: string;
}

export interface VideoSubtitleTrackOption {
  id: string;
  label: string;
  language?: string;
  streamIndex?: number;
  kind?: 'text' | 'bitmap' | 'cc' | 'native';
  codec?: string;
  isDefault?: boolean;
  needsExtract?: boolean;
  nativeIndex?: number;
}

export interface VideoAudioTrackOption {
  id: string;
  trackIndex: number;
  label: string;
  language?: string;
  channels?: number;
  codec?: string;
  isDefault?: boolean;
  browserSupported?: boolean;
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
  bibleDisplay?: BibleDisplayState;
  songsDisplay?: SongsDisplayState;
  teleprompterDisplay?: TeleprompterDisplayState;
  englishSubtitleTrack?: string;
  subtitlesEnabled?: boolean;
  subtitleTracks?: VideoSubtitleTrackOption[];
  englishSubtitleTracks?: VideoSubtitleTrackOption[];
  activeSubtitleTrackId?: string | null;
  subtitleTrackLoading?: boolean;
  subtitleScanProgress?: number; // 0..100 during chunked server upload
  subtitleStyle?: Partial<SubtitleStyleConfig>;
  audioTracks?: VideoAudioTrackOption[];
  activeAudioTrackIndex?: number | null;
  audioTrackLoading?: boolean;
  telestratorStrokes?: TelestratorStroke[];
  ndiChannelName?: string;
  colorGroupId?: string | null;
}

export interface TeleprompterDisplayState {
  title: string;
  body: string;
  isPlaying: boolean;
  speed: number;
  reverse: boolean;
  scrollTop: number;
  scrollRatio?: number;
  fontSize: number;
  lineHeight: number;
  marginPct: number;
  mirrorX: boolean;
  mirrorY: boolean;
  align: 'left' | 'center';
  uppercase: boolean;
  showGuide: boolean;
  guideY: number;
  theme: 'classic' | 'high-yellow' | 'amber' | 'slate' | 'light';
  countdown: number | null;
}

export interface InputColorGroup {
  id: string;
  caption: string;
  color: string;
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

export type VideoResolution =
  | '426x240'
  | '640x360'
  | '854x480'
  | '960x540'
  | '1280x720'
  | '1600x900'
  | '1920x1080'
  | '2560x1440'
  | '3840x2160';

export interface StreamConfig {
  destinationName: string;
  platformId?: string;
  rtmpUrl: string;
  whipUrl?: string;
  transportMode?: StreamTransportMode;
  streamKey: string;
  resolution: VideoResolution;
  fps: 24 | 25 | 30 | 50 | 60;
  bitrateKbps: number;
}

export interface StreamSlotConfig extends StreamConfig {
  id: string;
  slotNumber: 1 | 2 | 3 | 4;
  enabled?: boolean;
}

export type RecordingFormat =
  | 'webm-vp9'
  | 'webm-vp8'
  | 'webm-h264'
  | 'mp4-h264'
  | 'mkv'
  | 'avi'
  | 'flv'
  | 'mov'
  | 'mpg';
export type RecordingType = 'program' | 'high-bitrate' | 'iso-preview' | 'audio-only';
export type RecordingResolution = VideoResolution;

export interface RecordConfig {
  format: RecordingFormat;
  type: RecordingType;
  resolution: RecordingResolution;
  bitrateKbps: number;
  filenamePrefix: string;
  storageLabel: string;
  folderPath?: string;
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
  buses?: Record<AudioBusId, AudioBusState>;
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

export type BuiltinBibleVersionCode =
  | 'KJV'
  | 'NKJV'
  | 'ESV'
  | 'NLT'
  | 'NASB'
  | 'AMP'
  | 'MSG'
  | 'BSB'
  | 'NET'
  | 'WEB'
  | 'ASV'
  | 'RSV'
  | 'GNT'
  | 'CJB'
  | 'YLT'
  | 'RV1960';

export type BibleVersionCode = BuiltinBibleVersionCode | (string & {});

export interface ImportedBibleVersion {
  code: string;
  name: string;
  sourceFile: string;
  importedAt: string;
  verseCount: number;
  /** bookId (1..66) -> chapter (1..150) -> ordered verses */
  books: Record<number, Record<number, { verse: number; text: string }[]>>;
}

export type BibleLayoutMode = 'lower-third' | 'full-screen' | 'upper-third' | 'side-card';
export type BibleFontScale = 'sm' | 'md' | 'lg' | 'xl';

export interface BibleScriptureItem {
  id: string;
  bookId: number;
  bookName: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
  version: BibleVersionCode;
  text: string;
  reference: string;
}

export interface BibleDisplayState {
  active: boolean;
  version: BibleVersionCode;
  layout: BibleLayoutMode;
  fontScale: BibleFontScale;
  bgOpacity: number; // 0..1
  accentColor: string;
  showVersionBadge: boolean;
  scripture: BibleScriptureItem | null;
}

export type SongsLayoutMode = 'lower-third' | 'full-screen' | 'upper-third' | 'center-band';

export interface SongSlide {
  id: string;
  label: string;
  lines: string[];
}

export interface SongItem {
  id: string;
  title: string;
  author?: string;
  ccli?: string;
  source?: string;
  slides: SongSlide[];
}

export type SongsLineMode = 'default' | 2 | 3 | 4;

export interface SongsDisplayState {
  active: boolean;
  layout: SongsLayoutMode;
  fontScale: BibleFontScale;
  bgOpacity: number; // 0..1
  textOpacity: number; // 0..1
  textShadow: boolean;
  textStroke: boolean;
  accentColor: string;
  showTitleHeader: boolean;
  maxLinesPerSlide: SongsLineMode;
  songId: string | null;
  songTitle: string;
  songAuthor?: string;
  slideIndex: number;
  slideLabel: string;
  lines: string[];
}

export interface StudioActivatorItem {
  id: string;
  event: string;
  inputLabel: string;
  action: string;
  enabled: boolean;
}

export interface StudioScriptItem {
  id: string;
  name: string;
  trigger: string;
  code: string;
  enabled: boolean;
}

export interface StudioPreferences {
  // Display
  theme: 'twitter-dark' | 'bold-tech' | 'cosmic-night' | 'cobalt-dark' | 'obsidian-slate' | 'midnight-blue';
  previewColor: string;
  outputColor: string;
  masterFrameRate: 'PAL 25p' | 'NTSC 29.97p' | 'NTSC 30p' | 'PAL 50p' | 'NTSC 59.94p' | '60p' | '24p';
  outputSize: VideoResolution;
  outputAspectRatio: 'Widescreen' | 'Standard' | 'Vertical' | 'Cinema';
  fullscreenSlot: 1 | 2;
  fullscreenDisplay: string;
  customPositionEnabled: boolean;
  positionX: number;
  positionY: number;
  positionW: number;
  positionH: number;
  hideCursor: boolean;
  onTop: boolean;
  minimise: boolean;
  inputSize: '208x156' | '256x144' | '320x180' | '160x90';
  // Outputs / NDI / SRT
  output1Source: 'Output' | 'Preview' | 'MultiView';
  output2Source: 'Preview' | 'Output' | 'MultiView';
  ndiEnabled: boolean;
  ndiOutput1Enabled?: boolean;
  ndiOutput2Enabled?: boolean;
  ndiOutput1Name?: string;
  ndiOutput2Name?: string;
  srtEnabled: boolean;
  srtMode?: 'listener' | 'caller';
  srtHost?: string;
  srtPort: number;
  srtLatencyMs?: number;
  srtBitrateKbps?: number;
  // Options
  confirmOnClose: boolean;
  startMaximised: boolean;
  autoSavePresetOnExit: boolean;
  showAdvancedSettings: boolean;
  // Performance
  hardwareAcceleration: boolean;
  highInputPerformance: boolean;
  lowLatencyCapture: boolean;
  previewFpsCap: 30 | 60;
  audioBufferSize: 128 | 256 | 512 | 1024;
  // Decoders
  hardwareVideoDecoding: boolean;
  preferredVideoDecoder: 'auto' | 'h264' | 'vp9' | 'av1';
  audioResamplerQuality: 'standard' | 'high';
  colorSpace: 'Rec. 709' | 'sRGB' | 'Rec. 2020';
  // External Output
  externalResolution: VideoResolution;
  externalFrameRate: 25 | 30 | 50 | 60;
  externalAudioBus: 'Master' | AudioBusId;
  externalCleanFeed: boolean;
  virtualCameraEnabled: boolean;
  // Audio
  audioSampleRate: 48000 | 44100;
  audioOutputDevice: string;
  headphoneDevice: string;
  autoAfvNewInputs: boolean;
  // Web Controller
  webControllerEnabled: boolean;
  webControllerPort: number;
  webControllerReadOnly: boolean;
  webControllerPasscode: string;
  // Tally Lights
  tallyEnabled: boolean;
  tallyProtocol: 'WebSocket' | 'TSL UMD 3.1' | 'Serial / USB';
  tallyShowOnCards: boolean;
  // Activators & Scripting
  activators: StudioActivatorItem[];
  scripts: StudioScriptItem[];
  // Alerts
  alertsEnabled: boolean;
  alertOnStreamDrop: boolean;
  alertOnAudioClip: boolean;
  alertOnSilence: boolean;
  alertDroppedFramesThreshold: number;
  // Subtitles Appearance
  subtitleSizeScale?: number;
  subtitleBottomOffset?: number;
  subtitleShadowStrength?: number;
  subtitleColor?: string;
  // Desktop & MIDI
  desktopLanEnabled?: boolean;
  midiEnabled?: boolean;
  midiMappings?: MidiMapping[];
}

export type ServiceCueKind = 'song' | 'bible' | 'input' | 'graphic';

export interface ServiceCueItem {
  id: string;
  kind: ServiceCueKind;
  title: string;
  subtitle: string;
  songId?: string;
  scripture?: BibleScriptureItem;
  inputId?: string;
  graphicConfig?: TitleConfig;
}

export interface SavedGraphicPreset {
  id: string;
  name: string;
  category: 'lower-third' | 'ticker' | 'other';
  config: TitleConfig;
}

export interface RemoteStudioSnapshot {
  programId: string;
  previewId: string;
  ftbActive: boolean;
  masterMuted: boolean;
  isStreaming: boolean;
  isRecording: boolean;
  inputs: { id: string; number: number; name: string; type: InputType }[];
  bibleActive: boolean;
  bibleReference: string;
  bibleText: string;
  songsActive: boolean;
  songTitle: string;
  songSlideLabel: string;
  songSlideText: string;
  songSlideIndex: number;
  songSlideCount: number;
  activeCueTitle: string;
  readOnly: boolean;
  updatedAt: number;
}

export type RemoteCommand =
  | { action: 'cut' }
  | { action: 'auto' }
  | { action: 'ftb' }
  | { action: 'mute' }
  | { action: 'preview'; inputId: string }
  | { action: 'program'; inputId: string }
  | { action: 'bible-toggle' }
  | { action: 'bible-step'; delta: -1 | 1 }
  | { action: 'songs-toggle' }
  | { action: 'songs-step'; delta: -1 | 1 }
  | { action: 'hide-gfx' }
  | { action: 'cue-step'; delta: -1 | 1 };



