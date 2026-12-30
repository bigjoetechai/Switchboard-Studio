import React, { useEffect, useState } from 'react';
import {
  Film,
  Disc,
  ListVideo,
  Camera,
  Monitor,
  Radio,
  RotateCcw,
  Layers,
  Clock,
  Image as ImageIcon,
  Images,
  Presentation,
  Palette,
  Music,
  Mic,
  Type,
  LayoutGrid,
  Globe,
  PhoneCall,
  Video,
  PenTool,
  Upload,
  Pencil,
  Play,
  Square,
  Trash2,
  RefreshCw,
  Network,
  ExternalLink,
  Sparkles,
  Check,
  History,
  Search,
  Volume2,
  MousePointer2,
  Keyboard,
} from 'lucide-react';
import {
  BroadcastInput,
  DesktopCaptureSource,
  InputType,
  PhotoTransitionEffect,
  PptxDeck,
  ReplayClip,
  TitleConfig,
  TitleTemplate,
  VirtualSetConfig,
  VirtualSetPresetId,
} from '../types/broadcast';
import { normalizeBrowserUrl } from '../utils/browserUrl';
import {
  RecentInputEntry,
  clearRecentInputs,
  loadRecentInputs,
  recordRecentInput,
  removeRecentInput,
} from '../utils/recentInputs';
import { GTImportResult, importGTTitleFile } from '../engine/gtzipCodec';
import { parsePptxFile } from '../engine/pptxParser';
import {
  createDefaultVirtualSetConfig,
  VIRTUAL_SET_PRESETS,
} from '../engine/virtualSetEngine';
import {
  VirtualSetAddTab,
  VIRTUAL_SET_TEMPLATES,
  createVirtualSetInputFromTemplate,
  loadPresetDurationsFromStorage,
  type VirtualSetInput,
} from '../virtualset';
import {
  AUDIO_FILE_ACCEPT,
  DVD_FILE_ACCEPT,
  IMAGE_FILE_ACCEPT,
  LIST_FILE_ACCEPT,
  VIDEO_FILE_ACCEPT,
} from '../data/initialStudio';
import {
  CallMasterControls,
  CallReturnFeedSettings,
  VideoCallManagerPanel,
} from './VideoCallManagerWindow';
import { FloatingStudioWindow } from './FloatingStudioWindow';
import { omtClient, OmtSourceInfo } from '../renderer/omt/omtClient';

interface DiscoveredNdiSource {
  name: string;
  host: string;
  port: number;
  url: string;
  sourceType: 'mdns' | 'hub';
}

const PHOTO_EFFECT_OPTIONS: { id: PhotoTransitionEffect; label: string }[] = [
  { id: 'fade', label: 'Crossfade' },
  { id: 'ken-burns', label: 'Ken Burns (Pan & Zoom)' },
  { id: 'slide-left', label: 'Slide Left' },
  { id: 'slide-right', label: 'Slide Right' },
  { id: 'slide-up', label: 'Slide Up' },
  { id: 'slide-down', label: 'Slide Down' },
  { id: 'zoom-in', label: 'Zoom In' },
  { id: 'zoom-out', label: 'Zoom Out' },
  { id: 'wipe-left', label: 'Wipe Left' },
  { id: 'wipe-right', label: 'Wipe Right' },
  { id: 'flip', label: 'Flip 3D' },
  { id: 'cut', label: 'Hard Cut' },
];

export type AddInputKind =
  | 'recent'
  | 'video'
  | 'dvd'
  | 'list'
  | 'camera'
  | 'ndi_desktop'
  | 'omt'
  | 'stream'
  | 'replay'
  | 'stinger'
  | 'delay'
  | 'image'
  | 'photos'
  | 'powerpoint'
  | 'colour'
  | 'audio'
  | 'audio_input'
  | 'title'
  | 'virtual_set'
  | 'browser'
  | 'videocall'
  | 'zoom'
  | 'telestrator';

export interface CameraAddOptions {
  inputSource: string;
  resolution: string;
  frameRate: string;
  videoFormat: string;
  audioDevice: string;
  audioInput: string;
  audioFormat: string;
  useVmr: boolean;
  captureProfile?: string;
  deinterlace?: boolean;
  mirror?: boolean;
}

const CAPTURE_PROFILES: {
  id: string;
  label: string;
  port: string;
  resolution: string;
  frameRate: string;
  videoFormat: string;
  audioInput: string;
}[] = [
  { id: 'auto', label: 'Auto Detect (Recommended)', port: '', resolution: '1920x1080', frameRate: 'NTSC 30p', videoFormat: 'Default', audioInput: 'Default' },
  { id: 'elgato-uvc', label: 'Elgato Cam Link / HD60 X / 4K60', port: 'HDMI 2.0 / 4K', resolution: '1920x1080', frameRate: 'NTSC 60p', videoFormat: 'NV12', audioInput: 'Embedded HDMI/SDI' },
  { id: 'blackmagic', label: 'Blackmagic DeckLink / UltraStudio / Intensity', port: 'SDI (3G/12G)', resolution: '1920x1080', frameRate: 'NTSC 59.94p', videoFormat: 'UYVY', audioInput: 'Embedded HDMI/SDI' },
  { id: 'magewell', label: 'Magewell USB Capture HDMI / SDI', port: 'USB 3.0 UVC', resolution: '1920x1080', frameRate: 'NTSC 60p', videoFormat: 'YUY2', audioInput: 'Embedded HDMI/SDI' },
  { id: 'avermedia', label: 'AVerMedia Live Gamer Portable / Ultra', port: 'HDMI', resolution: '1920x1080', frameRate: 'NTSC 60p', videoFormat: 'NV12', audioInput: 'Embedded HDMI/SDI' },
  { id: 'roland', label: 'Roland UVC / V-02HD / VR-Series', port: 'USB 3.0 UVC', resolution: '1920x1080', frameRate: 'NTSC 30p', videoFormat: 'MJPG', audioInput: 'Embedded HDMI/SDI' },
  { id: 'generic-usb', label: 'Generic USB 2.0/3.0 HDMI Capture Dongle', port: 'USB 2.0 Capture', resolution: '1920x1080', frameRate: 'NTSC 30p', videoFormat: 'MJPG', audioInput: 'Embedded HDMI/SDI' },
  { id: 'virtual-cam', label: 'OBS / NDI / vMix Virtual Camera', port: 'Virtual Camera', resolution: '1920x1080', frameRate: 'NTSC 30p', videoFormat: 'YUY2', audioInput: 'Default' },
];

function classifyVideoDeviceBadge(label: string): string {
  const lower = (label || '').toLowerCase();
  if (/elgato|cam link|blackmagic|decklink|ultrastudio|intensity|magewell|avermedia|aja|epiphan|roland|atomos|live gamer/.test(lower)) {
    return 'Capture Card';
  }
  if (/usb\s*video|uvc|hdmi|capture|ezcap|ms2109|macrosilicon|grabber/.test(lower)) {
    return 'USB Capture';
  }
  if (/obs|ndi|virtual|snap|manycam|xsplit|vmix|mmhmm/.test(lower)) {
    return 'Virtual Cam';
  }
  return 'Webcam';
}

interface AddInputModalProps {
  open: boolean;
  onClose: () => void;
  existingInputs: BroadcastInput[];
  nextNumber: number;
  onAddWebcam: (
    deviceId: string,
    label: string,
    inputNumber?: number,
    cameraOptions?: CameraAddOptions
  ) => Promise<void>;
  onAddAudioInput: (deviceId: string, label: string, inputNumber?: number) => Promise<void>;
  onAddScreenShare: (
    inputNumber?: number,
    selectedSource?: { id: string; name: string }
  ) => Promise<void>;
  onAddZoomCapture?: (
    inputNumber?: number,
    meta?: { name?: string; meetingId?: string; passcode?: string; displayName?: string; joinUrl?: string }
  ) => Promise<void>;
  onAddMediaFile: (
    file: File,
    kind: 'video' | 'image' | 'audio' | 'dvd',
    options?: { inputNumber?: number; alphaChannel?: boolean; interlaced?: boolean }
  ) => void;
  onAddMultiMedia: (
    files: File[],
    kind: 'list' | 'photos' | 'powerpoint' | 'stinger',
    options?: {
      name?: string;
      intervalMs?: number;
      inputNumber?: number;
      photoTransition?: PhotoTransitionEffect;
      photoTransitionMs?: number;
      photoShuffle?: boolean;
      pptxDeck?: PptxDeck;
    }
  ) => void;
  onAddGeneratedInput: (
    type: InputType,
    options?: {
      name?: string;
      titleTemplate?: TitleTemplate;
      titleConfig?: TitleConfig;
      virtualSetConfig?: VirtualSetConfig;
      virtualSet?: VirtualSetInput;
      solidColor?: string;
      sourceUrl?: string;
      browserInteractive?: boolean;
      browserInputMode?: 'mouse' | 'mouse-keyboard';
      browserAudioEnabled?: boolean;
      browserUseProxy?: boolean;
      ndiChannelName?: string;
      delaySourceId?: string;
      delaySeconds?: number;
      callLabel?: string;
      callRoomId?: string;
      callMode?: 'host' | 'remote';
      callRemoteUrl?: string;
      callPasswordEnabled?: boolean;
      callPassword?: string;
      callReturnFeed?: boolean;
      zoomMeetingId?: string;
      zoomPasscode?: string;
      zoomDisplayName?: string;
      zoomJoinUrl?: string;
      omtSourceAddress?: string;
      omtSourceName?: string;
      omtDiscoveryServer?: string;
      inputNumber?: number;
    }
  ) => void;
  onAddVideoCall?: (name: string, options?: { passwordEnabled?: boolean; password?: string }) => void;
  onConnectToCall?: (payload: { name: string; targetUrl: string; password?: string }) => void;
  onUpdateCallPassword?: (inputId: string, enabled: boolean, password?: string) => void;
  onRenameCall?: (inputId: string, nextName: string) => void;
  onCopyCallInvite?: (inputId: string) => void;
  onReconnectCallGuest?: (inputId: string) => void;
  onDeleteCallLink?: (inputId: string) => void;
  onCopyAllLinks?: () => void;
  onToggleReturnFeed?: (inputId: string) => void;
  callMasterControls?: CallMasterControls;
  callReturnFeedSettings?: CallReturnFeedSettings;
  onUpdateCallReturnFeedSettings?: (patch: Partial<CallReturnFeedSettings>) => void;
  onOpenVideoCallSettings?: () => void;
  minimized?: boolean;
  onMinimize?: () => void;
  onFocus?: () => void;
  zIndex?: number;
  isFocused?: boolean;
  replayBufferFrameCount?: number;
  replayBufferFps?: number;
  replayClips?: ReplayClip[];
  onCaptureReplayClip?: (seconds: number) => void;
  onPlayReplayClip?: (clipId: string, speed: number) => void;
  onDeleteReplayClip?: (clipId: string) => void;
  isReplayActive?: boolean;
  onStopReplay?: () => void;
}

const INPUT_MENU: {
  id: AddInputKind;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  prompt: string;
}[] = [
  { id: 'recent', label: 'Recent', icon: History, prompt: 'Quickly recall recently used inputs from previous sessions.' },
  { id: 'video', label: 'Video', icon: Film, prompt: 'Select a Video file to add to the switcher.' },
  { id: 'dvd', label: 'DVD', icon: Disc, prompt: 'Load a DVD / Disc media file or create a DVD player deck.' },
  { id: 'list', label: 'List', icon: ListVideo, prompt: 'Add multiple video, audio, or image files as a sequential playlist.' },
  { id: 'camera', label: 'Camera', icon: Camera, prompt: 'Connect a webcam, HDMI/SDI capture card, or USB capture device.' },
  { id: 'ndi_desktop', label: 'NDI / Desktop Capture', icon: Monitor, prompt: 'Capture a desktop window/screen or discover an NDI network feed on the LAN.' },
  { id: 'stream', label: 'Stream/SRT/OMT', icon: Radio, prompt: 'Connect an RTMP, SRT, HLS stream or discover an Open Media Transport (OMT) feed.' },
  { id: 'replay', label: 'Instant Replay', icon: RotateCcw, prompt: 'Add an Instant Replay A/B channel linked to the replay buffer.' },
  { id: 'stinger', label: 'Image Sequence / Stinger', icon: Layers, prompt: 'Upload sequential PNG/WebP frames for a stinger or animated loop.' },
  { id: 'delay', label: 'Video Delay', icon: Clock, prompt: 'Create a delayed mirror input from an existing camera or source.' },
  { id: 'image', label: 'Image', icon: ImageIcon, prompt: 'Load a PNG, JPG, WebP, or SVG graphic into the switcher.' },
  { id: 'photos', label: 'Photos', icon: Images, prompt: 'Select multiple images to run as an automated slideshow with transition effects.' },
  { id: 'powerpoint', label: 'PowerPoint', icon: Presentation, prompt: 'Import .pptx/.ppsx decks with animations, transitions & effects, or slide images.' },
  { id: 'colour', label: 'Colour', icon: Palette, prompt: 'Generate a solid colour matte or SMPTE calibration bars.' },
  { id: 'audio', label: 'Audio', icon: Music, prompt: 'Add a local WAV, MP3, or AAC audio track (with volume bar).' },
  { id: 'audio_input', label: 'Audio Input', icon: Mic, prompt: 'Connect a live microphone or audio line-in interface.' },
  { id: 'title', label: 'Title', icon: Type, prompt: 'Import a GT Title Designer (.gtzip, .gt, .xaml, .xml, .gtjson) file or pick a built-in template.' },
  { id: 'virtual_set', label: 'Virtual Set', icon: LayoutGrid, prompt: 'Pick an editable vMix-style virtual studio set with live camera, screen & desk layers.' },
  { id: 'browser', label: 'Web Browser', icon: Globe, prompt: 'Embed a live web URL source for dashboards, overlays, or alerts.' },
  { id: 'videocall', label: 'Video Call', icon: PhoneCall, prompt: 'Manage guest video call invite links, remote connections, and return feeds.' },
  { id: 'zoom', label: 'Zoom', icon: Video, prompt: 'Integrate Zoom meetings via Zoom Link/ID or live Extension/Tab capture.' },
  { id: 'telestrator', label: 'Telestrator', icon: PenTool, prompt: 'Add a live broadcast Telestrator annotation layer.' },
];

const COLOUR_PRESETS = ['#0284C7', '#10B981', '#DC2626', '#F59E0B', '#7C3AED', '#18181B', '#FFFFFF'];

export const AddInputModal: React.FC<AddInputModalProps> = ({
  open,
  onClose,
  existingInputs,
  nextNumber,
  onAddWebcam,
  onAddAudioInput,
  onAddScreenShare,
  onAddZoomCapture,
  onAddMediaFile,
  onAddMultiMedia,
  onAddGeneratedInput,
  replayBufferFrameCount = 0,
  replayBufferFps = 10,
  replayClips = [],
  onCaptureReplayClip,
  onPlayReplayClip,
  onDeleteReplayClip,
  isReplayActive = false,
  onStopReplay,
  callMasterControls = {
    allowNewGuests: true,
    defaultPasswordProtected: false,
    lockReturnFeedToMaster: false,
    muteAllReturnAudio: false,
  },
  callReturnFeedSettings = {
    videoSource: 'output-1',
    videoBandwidth: '720p-1200',
    audioSource: 'master',
  },
  onUpdateCallReturnFeedSettings,
  onOpenVideoCallSettings,
  onAddVideoCall,
  onConnectToCall,
  onUpdateCallPassword,
  onRenameCall,
  onCopyCallInvite,
  onReconnectCallGuest,
  onDeleteCallLink,
  onCopyAllLinks,
  onToggleReturnFeed,
  minimized = false,
  onMinimize,
  onFocus,
  zIndex = 60,
  isFocused = true,
}) => {
  const [selectedKind, setSelectedKind] = useState<AddInputKind>('video');
  const [inputNumber, setInputNumber] = useState<number>(nextNumber);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Device lists
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamId, setSelectedCamId] = useState('');
  const [selectedMicId, setSelectedMicId] = useState('');

  // File / multi-file state
  const [singleFile, setSingleFile] = useState<File | null>(null);
  const [multiFiles, setMultiFiles] = useState<File[]>([]);
  const [alphaChannel, setAlphaChannel] = useState(false);
  const [interlaced, setInterlaced] = useState(false);
  const [slideIntervalSec, setSlideIntervalSec] = useState(3);

  // Source-specific fields
  const [customName, setCustomName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('https://');
  const [solidColor, setSolidColor] = useState('#0284C7');
  const [titleTemplate, setTitleTemplate] = useState<TitleTemplate>('lower-third-modern');
  const [importedTitle, setImportedTitle] = useState<GTImportResult | null>(null);
  const [titleImportBusy, setTitleImportBusy] = useState(false);
  const [delaySourceId, setDelaySourceId] = useState<string>(existingInputs[0]?.id || '');
  const [delaySeconds, setDelaySeconds] = useState<number>(3);
  const [ndiMode, setNdiMode] = useState<'desktop' | 'ndi'>('desktop');
  const [replaySpeed, setReplaySpeed] = useState<number>(0.5);

  // Stream/SRT/OMT sub-tab state
  const [streamSubTab, setStreamSubTab] = useState<'srt' | 'omt'>('srt');

  // NDI network discovery state
  const [ndiSources, setNdiSources] = useState<DiscoveredNdiSource[]>([]);
  const [ndiScanning, setNdiScanning] = useState(false);
  const [ndiSelectedUrl, setNdiSelectedUrl] = useState('');
  const [ndiSelectedName, setNdiSelectedName] = useState('');
  const [ndiNotice, setNdiNotice] = useState<string | null>(null);

  // Photos transition effects state
  const [photoTransition, setPhotoTransition] = useState<PhotoTransitionEffect>('fade');
  const [photoTransitionMs, setPhotoTransitionMs] = useState<number>(700);
  const [photoShuffle, setPhotoShuffle] = useState<boolean>(false);

  // PowerPoint (.pptx) parsed deck state
  const [parsedPptxDeck, setParsedPptxDeck] = useState<PptxDeck | null>(null);
  const [pptxBusy, setPptxBusy] = useState(false);

  // Virtual Set Multi-Box template & legacy 3D studio desk state
  const [vsMode, setVsMode] = useState<'multibox' | 'studio'>('studio');
  const [vsTemplateId, setVsTemplateId] = useState<string>('DoubleBox');
  const [vsPresetId, setVsPresetId] = useState<VirtualSetPresetId>('news-desk');
  const [vsAccentColor, setVsAccentColor] = useState<string>('#0EA5E9');
  const [vsScreenInputId, setVsScreenInputId] = useState<string>(existingInputs[1]?.id || '');
  const [vsTalentAInputId, setVsTalentAInputId] = useState<string>(existingInputs[0]?.id || '');

  // Zoom Extension integration state
  const [zoomTab, setZoomTab] = useState<'link' | 'capture'>('link');
  const [zoomJoinInput, setZoomJoinInput] = useState('');
  const [zoomMeetingId, setZoomMeetingId] = useState('');
  const [zoomPasscode, setZoomPasscode] = useState('');
  const [zoomDisplayName, setZoomDisplayName] = useState('Studio Feed');

  // OMT discovery & connection state
  const [omtSources, setOmtSources] = useState<OmtSourceInfo[]>([]);
  const [omtSelectedAddress, setOmtSelectedAddress] = useState('');
  const [omtDiscoveryServer, setOmtDiscoveryServer] = useState('');
  const [omtDiscovering, setOmtDiscovering] = useState(false);
  const [omtNotice, setOmtNotice] = useState<string | null>(null);
  const [omtMode, setOmtMode] = useState<'native' | 'web'>('web');

  // Camera reference details state
  const [editingCameraName, setEditingCameraName] = useState(false);
  const [camUseVmr, setCamUseVmr] = useState(false);
  const [camProfile, setCamProfile] = useState('auto');
  const [camInputPort, setCamInputPort] = useState('');
  const [camResolution, setCamResolution] = useState('1920x1080');
  const [camFrameRate, setCamFrameRate] = useState('NTSC 30p');
  const [camVideoFormat, setCamVideoFormat] = useState('Default');
  const [camAudioDevice, setCamAudioDevice] = useState('builtin');
  const [camAudioInput, setCamAudioInput] = useState('Default');
  const [camAudioFormat, setCamAudioFormat] = useState('');
  const [camDeinterlace, setCamDeinterlace] = useState(false);
  const [camMirror, setCamMirror] = useState(false);
  const [camScanning, setCamScanning] = useState(false);

  // Recent inputs history state
  const [recentInputs, setRecentInputs] = useState<RecentInputEntry[]>(() => loadRecentInputs());
  const [recentSearch, setRecentSearch] = useState('');

  // Inline Desktop Capture window/screen discovery state
  const [desktopSources, setDesktopSources] = useState<DesktopCaptureSource[]>([]);
  const [desktopSourcesLoading, setDesktopSourcesLoading] = useState(false);
  const [desktopFilter, setDesktopFilter] = useState<'all' | 'window' | 'screen'>('all');
  const [selectedDesktopSourceId, setSelectedDesktopSourceId] = useState<string>('');

  // Web Browser input defaults
  const [browserInteractive, setBrowserInteractive] = useState<boolean>(true);
  const [browserInputMode, setBrowserInputMode] = useState<'mouse' | 'mouse-keyboard'>('mouse-keyboard');
  const [browserAudioEnabled, setBrowserAudioEnabled] = useState<boolean>(true);
  const [browserUseProxy, setBrowserUseProxy] = useState<boolean>(false);

  const isElectronDesktop =
    typeof window !== 'undefined' && Boolean(window.switchboardDesktop?.getDesktopCaptureSources);

  const pushRecent = (entry: Omit<RecentInputEntry, 'id' | 'usedAt'>) => {
    setRecentInputs(recordRecentInput(entry));
  };

  const enumerateCaptureDevices = async (requestPermission = false) => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    setCamScanning(true);
    try {
      if (requestPermission && navigator.mediaDevices.getUserMedia) {
        try {
          const probe = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          probe.getTracks().forEach((t) => t.stop());
        } catch {
          // Proceed to enumerate whatever devices the OS exposes
        }
      }
      const list = await navigator.mediaDevices.enumerateDevices();
      const cams = list.filter((d) => d.kind === 'videoinput');
      const mics = list.filter((d) => d.kind === 'audioinput');
      setVideoDevices(cams);
      setAudioDevices(mics);
      if (cams.length > 0 && !cams.some((c) => c.deviceId === selectedCamId)) {
        setSelectedCamId(cams[0].deviceId);
      }
      if (mics.length > 0 && !mics.some((m) => m.deviceId === selectedMicId)) {
        setSelectedMicId(mics[0].deviceId);
      }
    } catch {
      setVideoDevices([]);
      setAudioDevices([]);
    } finally {
      setCamScanning(false);
    }
  };

  const refreshDesktopSources = async () => {
    if (!window.switchboardDesktop?.getDesktopCaptureSources) return;
    setDesktopSourcesLoading(true);
    try {
      const list = await window.switchboardDesktop.getDesktopCaptureSources();
      const clean = Array.isArray(list) ? list : [];
      setDesktopSources(clean);
      if (clean.length > 0 && !clean.some((s) => s.id === selectedDesktopSourceId)) {
        setSelectedDesktopSourceId(clean[0].id);
      }
    } catch {
      setDesktopSources([]);
    } finally {
      setDesktopSourcesLoading(false);
    }
  };

  const refreshOmtSources = async (serverOverride?: string) => {
    setOmtDiscovering(true);
    setOmtNotice(null);
    const server = (serverOverride ?? omtDiscoveryServer).trim();
    const res = await omtClient.listSources(server || undefined);
    setOmtMode(res.mode);
    setOmtSources(res.sources);
    if (res.sources.length > 0 && !omtSelectedAddress) {
      setOmtSelectedAddress(res.sources[0].address);
    }
    if (res.error) setOmtNotice(res.error);
    setOmtDiscovering(false);
  };

  const refreshNdiSources = async () => {
    setNdiScanning(true);
    setNdiNotice(null);
    try {
      const res = await fetch('/api/ndi/sources', { cache: 'no-store' });
      if (!res.ok) throw new Error('NDI discovery endpoint unavailable.');
      const data = (await res.json()) as {
        sources?: DiscoveredNdiSource[];
        message?: string;
      };
      const list = Array.isArray(data.sources) ? data.sources : [];
      setNdiSources(list);
      if (list.length > 0 && !ndiSelectedUrl) {
        setNdiSelectedUrl(list[0].url);
        setNdiSelectedName(list[0].name);
      }
      if (list.length === 0) {
        setNdiNotice(
          data.message ||
            'No NDI senders responded on the local network. You can enter a source name manually below.'
        );
      }
    } catch {
      setNdiSources([]);
      setNdiNotice('Could not scan local network for NDI sources. Enter a source name manually below.');
    } finally {
      setNdiScanning(false);
    }
  };

  const parseZoomLink = (raw: string) => {
    setZoomJoinInput(raw);
    const trimmed = raw.trim();
    if (!trimmed) return;
    try {
      const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
      const m = url.pathname.match(/\/(?:j|wc\/join|s)\/(\d{8,13})/i);
      if (m) setZoomMeetingId(m[1]);
      const pwd = url.searchParams.get('pwd');
      if (pwd) setZoomPasscode(pwd);
    } catch {
      const digits = trimmed.replace(/\D/g, '');
      if (digits.length >= 9 && digits.length <= 12) {
        setZoomMeetingId(digits);
      }
    }
  };

  useEffect(() => {
    if (!open) return;
    setInputNumber(nextNumber);
    setErrorMsg(null);
    if (!delaySourceId && existingInputs[0]?.id) {
      setDelaySourceId(existingInputs[0].id);
    }
  }, [open, nextNumber, existingInputs, delaySourceId]);

  useEffect(() => {
    if (!open) return;
    if (selectedKind === 'omt' || (selectedKind === 'stream' && streamSubTab === 'omt')) {
      void refreshOmtSources();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedKind, streamSubTab]);

  useEffect(() => {
    if (!open) return;
    setRecentInputs(loadRecentInputs());
  }, [open]);

  useEffect(() => {
    if (!open || selectedKind !== 'ndi_desktop' || ndiMode !== 'desktop') return;
    if (isElectronDesktop) {
      void refreshDesktopSources();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedKind, ndiMode, isElectronDesktop]);

  useEffect(() => {
    if (!open || selectedKind !== 'ndi_desktop' || ndiMode !== 'ndi') return;
    void refreshNdiSources();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedKind, ndiMode]);

  useEffect(() => {
    if (!open) return;
    if (selectedKind !== 'camera' && selectedKind !== 'audio_input') return;
    setErrorMsg(null);
    void enumerateCaptureDevices(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedKind]);

  if (!open) return null;

  const currentMeta = INPUT_MENU.find((m) => m.id === selectedKind) || INPUT_MENU[0];

  const resetFiles = () => {
    setSingleFile(null);
    setMultiFiles([]);
    setImportedTitle(null);
    setTitleImportBusy(false);
    setParsedPptxDeck(null);
    setPptxBusy(false);
    setErrorMsg(null);
  };

  const handlePowerPointFilesPicked = async (files: File[]) => {
    setErrorMsg(null);
    const pptxFile = files.find((f) => /\.(pptx|ppsx|pptm|potx)$/i.test(f.name));
    if (pptxFile) {
      setPptxBusy(true);
      try {
        const deck = await parsePptxFile(pptxFile);
        setParsedPptxDeck(deck);
        setMultiFiles([pptxFile]);
        if (!customName.trim()) {
          setCustomName(pptxFile.name.replace(/\.(pptx|ppsx|pptm|potx)$/i, ''));
        }
      } catch (err) {
        setParsedPptxDeck(null);
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to parse PowerPoint (.pptx) file.'
        );
      } finally {
        setPptxBusy(false);
      }
      return;
    }
    const legacy = files.find((f) => /\.(ppt|odp|pdf)$/i.test(f.name));
    if (legacy && files.every((f) => !f.type.startsWith('image/'))) {
      setErrorMsg(
        `${legacy.name}: convert legacy .ppt/.odp/.pdf files to .pptx (for live animations & transitions) or slide images (PNG/JPG).`
      );
      return;
    }
    setParsedPptxDeck(null);
    setMultiFiles((prev) => [...prev, ...files.filter((f) => f.type.startsWith('image/'))]);
  };

  const handleLoadGTTitleFile = async (file: File) => {
    setErrorMsg(null);
    setTitleImportBusy(true);
    try {
      const res = await importGTTitleFile(file);
      setImportedTitle(res);
      if (!customName.trim()) {
        const clean = file.name.replace(/\.(gtzip|gt|xaml|xml|gtjson|json|zip)$/i, '');
        setCustomName(clean || res.config.headline || `GT · Title ${inputNumber}`);
      }
    } catch (err) {
      setImportedTitle(null);
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not parse GT Title Designer file.'
      );
    } finally {
      setTitleImportBusy(false);
    }
  };

  const handleConfirm = async () => {
    setErrorMsg(null);
    try {
      switch (selectedKind) {
        case 'recent': {
          setErrorMsg('Click any item in the Recent list to recall it, or select a source type on the left.');
          return;
        }
        case 'video':
        case 'image':
        case 'audio': {
          if (!singleFile) {
            setErrorMsg(`Please browse and select a ${selectedKind} file first.`);
            return;
          }
          onAddMediaFile(singleFile, selectedKind, {
            inputNumber,
            alphaChannel,
            interlaced,
          });
          pushRecent({
            kind: selectedKind,
            inputType: selectedKind,
            label: singleFile.name,
            subtitle: `${selectedKind.toUpperCase()} file`,
            requiresFile: true,
          });
          resetFiles();
          onClose();
          return;
        }
        case 'dvd': {
          if (singleFile) {
            onAddMediaFile(singleFile, 'dvd', { inputNumber });
            pushRecent({ kind: 'dvd', inputType: 'dvd', label: singleFile.name, subtitle: 'DVD file', requiresFile: true });
          } else {
            const dvdName = customName.trim() || `DVD · Player ${inputNumber}`;
            onAddGeneratedInput('dvd', { name: dvdName, inputNumber });
            pushRecent({ kind: 'dvd', inputType: 'dvd', label: dvdName, subtitle: 'DVD deck' });
          }
          resetFiles();
          onClose();
          return;
        }
        case 'list':
        case 'photos':
        case 'powerpoint':
        case 'stinger': {
          const intervalMs =
            selectedKind === 'stinger' ? 60 : Math.max(500, slideIntervalSec * 1000);
          onAddMultiMedia(multiFiles, selectedKind, {
            name: customName.trim() || undefined,
            intervalMs,
            inputNumber,
            ...(selectedKind === 'photos'
              ? { photoTransition, photoTransitionMs, photoShuffle }
              : {}),
            ...(selectedKind === 'powerpoint' && parsedPptxDeck
              ? { pptxDeck: parsedPptxDeck }
              : {}),
          });
          pushRecent({
            kind: selectedKind,
            inputType: selectedKind,
            label: customName.trim() || multiFiles[0]?.name || `${currentMeta.label} ${inputNumber}`,
            subtitle: `${currentMeta.label} · ${multiFiles.length} item${multiFiles.length === 1 ? '' : 's'}`,
            requiresFile: true,
          });
          resetFiles();
          onClose();
          return;
        }
        case 'camera': {
          setBusy(true);
          const dev = videoDevices.find((d) => d.deviceId === selectedCamId);
          const resolvedLabel =
            customName.trim() || dev?.label || `Camera ${inputNumber}`;
          await onAddWebcam(selectedCamId, resolvedLabel, inputNumber, {
            inputSource: camInputPort || 'Default',
            resolution: camResolution,
            frameRate: camFrameRate,
            videoFormat: camVideoFormat,
            audioDevice: camAudioDevice,
            audioInput: camAudioInput,
            audioFormat: camAudioFormat,
            useVmr: camUseVmr,
            captureProfile: camProfile,
            deinterlace: camDeinterlace,
            mirror: camMirror,
          });
          pushRecent({
            kind: 'camera',
            inputType: 'webcam',
            label: resolvedLabel,
            subtitle: `${classifyVideoDeviceBadge(dev?.label || resolvedLabel)} · ${camResolution}`,
            deviceId: selectedCamId,
          });
          setBusy(false);
          setEditingCameraName(false);
          setCustomName('');
          onClose();
          return;
        }
        case 'audio_input': {
          setBusy(true);
          const dev = audioDevices.find((d) => d.deviceId === selectedMicId);
          const micLabel = dev?.label || `Mic Input ${inputNumber}`;
          await onAddAudioInput(selectedMicId, micLabel, inputNumber);
          pushRecent({
            kind: 'audio_input',
            inputType: 'audio_input',
            label: micLabel,
            subtitle: 'Audio Input',
            deviceId: selectedMicId,
          });
          setBusy(false);
          onClose();
          return;
        }
        case 'ndi_desktop': {
          if (ndiMode === 'desktop') {
            setBusy(true);
            const chosenSource = desktopSources.find((s) => s.id === selectedDesktopSourceId);
            await onAddScreenShare(
              inputNumber,
              chosenSource ? { id: chosenSource.id, name: chosenSource.name } : undefined
            );
            pushRecent({
              kind: 'ndi_desktop',
              inputType: 'screen',
              label: chosenSource?.name || `Desktop Capture ${inputNumber}`,
              subtitle: chosenSource ? `Desktop ${chosenSource.kind}` : 'Screen / Window Capture',
            });
            setBusy(false);
          } else {
            const chosenName =
              customName.trim() ||
              ndiSelectedName.trim() ||
              `NDI · Studio Feed ${inputNumber}`;
            onAddGeneratedInput('ndi_sim', {
              name: chosenName,
              ndiChannelName: ndiSelectedName.trim() || chosenName,
              sourceUrl: ndiSelectedUrl.trim() || undefined,
              inputNumber,
            });
            pushRecent({
              kind: 'ndi_desktop',
              inputType: 'ndi_sim',
              label: chosenName,
              subtitle: 'NDI Network Feed',
              ndiChannelName: ndiSelectedName.trim() || chosenName,
              sourceUrl: ndiSelectedUrl.trim() || undefined,
            });
          }
          onClose();
          return;
        }
        case 'omt':
        case 'stream': {
          if (selectedKind === 'omt' || streamSubTab === 'omt') {
            const addr = omtSelectedAddress.trim();
            if (!addr) {
              setErrorMsg('Select a discovered OMT source or enter an omt://host:port address.');
              return;
            }
            const omtName = customName.trim() || `OMT · ${addr.replace(/^omt:\/\//i, '').slice(0, 28)}`;
            onAddGeneratedInput('omt', {
              name: omtName,
              omtSourceAddress: addr,
              omtSourceName: omtSources.find((s) => s.address === addr)?.name || addr,
              omtDiscoveryServer: omtDiscoveryServer.trim() || undefined,
              inputNumber,
            });
            pushRecent({
              kind: 'stream',
              inputType: 'omt',
              label: omtName,
              subtitle: addr,
              omtSourceAddress: addr,
              omtSourceName: omtSources.find((s) => s.address === addr)?.name || addr,
            });
            setCustomName('');
            onClose();
            return;
          }
          const streamName = customName.trim() || `Stream ${inputNumber}`;
          const finalStreamUrl = sourceUrl.trim() || 'srt://live.studio.local:9000';
          onAddGeneratedInput('stream', {
            name: streamName,
            sourceUrl: finalStreamUrl,
            inputNumber,
          });
          pushRecent({
            kind: 'stream',
            inputType: 'stream',
            label: streamName,
            subtitle: finalStreamUrl,
            sourceUrl: finalStreamUrl,
          });
          onClose();
          return;
        }
        case 'replay': {
          onAddGeneratedInput('replay', {
            name: customName.trim() || `Instant Replay ${inputNumber}`,
            inputNumber,
          });
          onClose();
          return;
        }
        case 'delay': {
          onAddGeneratedInput('delay', {
            name: customName.trim() || `Delay ${delaySeconds}s`,
            delaySourceId: delaySourceId || existingInputs[0]?.id,
            delaySeconds,
            inputNumber,
          });
          onClose();
          return;
        }
        case 'colour': {
          onAddGeneratedInput('colour', {
            name: customName.trim() || `Colour · ${solidColor.toUpperCase()}`,
            solidColor,
            inputNumber,
          });
          onClose();
          return;
        }
        case 'title': {
          onAddGeneratedInput('title', {
            name:
              customName.trim() ||
              (importedTitle
                ? importedTitle.sourceName.replace(/\.(gtzip|gt|xaml|xml|gtjson|json|zip)$/i, '')
                : `GFX · Title ${inputNumber}`),
            titleTemplate: importedTitle ? 'gt-custom' : titleTemplate,
            ...(importedTitle ? { titleConfig: importedTitle.config } : {}),
            inputNumber,
          });
          setImportedTitle(null);
          onClose();
          return;
        }
        case 'virtual_set': {
          if (vsMode === 'multibox') {
            if (VIRTUAL_SET_TEMPLATES.length === 0) return;
            const vsId = `inp-vs-${Date.now()}`;
            const baseVs = createVirtualSetInputFromTemplate(vsId, inputNumber, vsTemplateId);
            const savedDurations = loadPresetDurationsFromStorage();
            const vsInput: VirtualSetInput = {
              ...baseVs,
              camera: {
                ...baseVs.camera,
                presetDurationsMs: savedDurations,
                durationMs:
                  baseVs.camera.speed === 'C'
                    ? 0
                    : baseVs.camera.speed
                    ? savedDurations[baseVs.camera.speed]
                    : baseVs.camera.durationMs,
              },
            };
            const vsName = customName.trim() || vsInput.template;
            onAddGeneratedInput('multiview', {
              name: vsName,
              virtualSet: vsInput,
              inputNumber,
            });
            pushRecent({
              kind: 'virtual_set',
              inputType: 'multiview',
              label: vsName,
              subtitle: `Multi-Box · ${vsInput.template}`,
              virtualSetTemplateId: vsTemplateId,
            });
            onClose();
            return;
          }
          const preset =
            VIRTUAL_SET_PRESETS.find((p) => p.id === vsPresetId) || VIRTUAL_SET_PRESETS[0];
          const vsConfig: VirtualSetConfig = {
            ...createDefaultVirtualSetConfig(vsPresetId, existingInputs),
            accentColor: vsAccentColor || preset.defaultAccent,
            screenInputId: vsScreenInputId || null,
            talentAInputId: vsTalentAInputId || null,
          };
          onAddGeneratedInput('multiview', {
            name: customName.trim() || preset.name,
            virtualSetConfig: vsConfig,
            inputNumber,
          });
          onClose();
          return;
        }
        case 'browser': {
          const normalized = normalizeBrowserUrl(sourceUrl) || 'https://example.com';
          const browserName = customName.trim() || `Web · ${new URL(normalized).hostname}`;
          onAddGeneratedInput('browser', {
            name: browserName,
            sourceUrl: normalized,
            browserInteractive,
            browserInputMode,
            browserAudioEnabled,
            browserUseProxy: isElectronDesktop ? false : browserUseProxy,
            inputNumber,
          });
          pushRecent({
            kind: 'browser',
            inputType: 'browser',
            label: browserName,
            subtitle: normalized,
            sourceUrl: normalized,
            browserInteractive,
            browserInputMode,
            browserAudioEnabled,
            browserUseProxy: isElectronDesktop ? false : browserUseProxy,
          });
          onClose();
          return;
        }
        case 'videocall': {
          onClose();
          return;
        }
        case 'zoom': {
          const cleanMeetingId = zoomMeetingId.replace(/\D/g, '') || zoomMeetingId.trim();
          const builtJoinUrl =
            zoomJoinInput.trim().startsWith('http')
              ? zoomJoinInput.trim()
              : cleanMeetingId
              ? `https://app.zoom.us/wc/join/${encodeURIComponent(cleanMeetingId)}${
                  zoomPasscode.trim() ? `?pwd=${encodeURIComponent(zoomPasscode.trim())}` : ''
                }`
              : '';
          const zoomMeta = {
            name:
              customName.trim() ||
              (cleanMeetingId ? `Zoom · ${cleanMeetingId}` : `Zoom · Feed ${inputNumber}`),
            meetingId: cleanMeetingId || undefined,
            passcode: zoomPasscode.trim() || undefined,
            displayName: zoomDisplayName.trim() || undefined,
            joinUrl: builtJoinUrl || undefined,
          };
          if (zoomTab === 'capture' && onAddZoomCapture) {
            setBusy(true);
            await onAddZoomCapture(inputNumber, zoomMeta);
            setBusy(false);
          } else {
            onAddGeneratedInput('zoom', {
              name: zoomMeta.name,
              callLabel: cleanMeetingId ? `Meeting ID: ${cleanMeetingId}` : `Zoom Meeting ${inputNumber}`,
              sourceUrl: builtJoinUrl || undefined,
              zoomMeetingId: zoomMeta.meetingId,
              zoomPasscode: zoomMeta.passcode,
              zoomDisplayName: zoomMeta.displayName,
              zoomJoinUrl: zoomMeta.joinUrl,
              inputNumber,
            });
          }
          onClose();
          return;
        }
        case 'telestrator': {
          onAddGeneratedInput('telestrator', {
            name: customName.trim() || `Telestrator ${inputNumber}`,
            inputNumber,
          });
          onClose();
          return;
        }
      }
    } catch (err) {
      setBusy(false);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add this input.');
    }
  };

  return (
    <FloatingStudioWindow
      open={open}
      minimized={minimized}
      onMinimize={() => onMinimize?.()}
      onClose={onClose}
      onFocus={() => onFocus?.()}
      zIndex={zIndex}
      isFocused={isFocused}
      title="Input Select · Add Broadcast Source"
      subtitle="Drag header to move · Resize edges · Open alongside Settings"
      icon={<Layers className="w-4 h-4" />}
      initialWidth={940}
      initialHeight={620}
      initialOffsetX={-36}
      initialOffsetY={-16}
      minWidth={680}
      minHeight={440}
      standout
    >
      <div className="flex-1 min-h-0 flex flex-col bg-studio-card">

        {/* Two-Column Body */}
        <div className="flex-1 min-h-0 grid grid-cols-[210px_1fr]">
          {/* Left Vertical List of All 21 Reference Inputs */}
          <nav className="bg-studio-bg border-r border-white/[0.07] p-2 overflow-y-auto studio-scroll flex flex-col gap-0.5">
            {INPUT_MENU.map((item) => {
              const Icon = item.icon;
              const active = selectedKind === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedKind(item.id);
                    resetFiles();
                    setCustomName('');
                    setEditingCameraName(false);
                  }}
                  className={`flex items-center gap-2.5 px-2.5 py-1.5 text-xs rounded-lg border text-left transition-all shrink-0 ${
                    active
                      ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'border-transparent text-zinc-300 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Configuration Panel */}
          <div className="flex flex-col justify-between min-h-0 overflow-y-auto studio-scroll p-5 gap-4 bg-studio-card">
            <div className="space-y-4">
              {/* Top instruction banner */}
              <div className="px-3.5 py-2.5 bg-studio-bg border border-white/[0.08] rounded-lg">
                <div className="text-xs text-studio-pri-hi">{currentMeta.label}</div>
                <p className="text-xs text-zinc-300 mt-0.5">{currentMeta.prompt}</p>
              </div>

              {errorMsg && (
                <div className="p-2.5 text-xs bg-red-950/60 border border-red-500/40 text-red-200 rounded-lg">
                  {errorMsg}
                </div>
              )}

              {/* RECENT INPUTS RECALL */}
              {selectedKind === 'recent' && (() => {
                const q = recentSearch.trim().toLowerCase();
                const visibleRecents = q
                  ? recentInputs.filter(
                      (r) =>
                        r.label.toLowerCase().includes(q) ||
                        r.subtitle.toLowerCase().includes(q) ||
                        r.kind.toLowerCase().includes(q)
                    )
                  : recentInputs;

                const recallEntry = async (entry: RecentInputEntry) => {
                  setErrorMsg(null);
                  if (entry.requiresFile) {
                    setSelectedKind(entry.kind as AddInputKind);
                    return;
                  }
                  if (entry.inputType === 'webcam' && entry.deviceId !== undefined) {
                    setBusy(true);
                    try {
                      await onAddWebcam(entry.deviceId, entry.label, inputNumber);
                      pushRecent(entry);
                      onClose();
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'Unable to reconnect camera.');
                    } finally {
                      setBusy(false);
                    }
                    return;
                  }
                  if (entry.inputType === 'audio_input' && entry.deviceId !== undefined) {
                    setBusy(true);
                    try {
                      await onAddAudioInput(entry.deviceId, entry.label, inputNumber);
                      pushRecent(entry);
                      onClose();
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'Unable to reconnect audio input.');
                    } finally {
                      setBusy(false);
                    }
                    return;
                  }
                  if (entry.inputType === 'screen') {
                    setSelectedKind('ndi_desktop');
                    setNdiMode('desktop');
                    return;
                  }
                  if (entry.inputType === 'browser') {
                    onAddGeneratedInput('browser', {
                      name: entry.label,
                      sourceUrl: entry.sourceUrl || 'https://example.com',
                      browserInteractive: entry.browserInteractive ?? true,
                      browserInputMode: entry.browserInputMode ?? 'mouse-keyboard',
                      browserAudioEnabled: entry.browserAudioEnabled ?? true,
                      browserUseProxy: entry.browserUseProxy ?? false,
                      inputNumber,
                    });
                    pushRecent(entry);
                    onClose();
                    return;
                  }
                  if (entry.inputType === 'multiview' && entry.virtualSetTemplateId) {
                    const vsId = `inp-vs-${Date.now()}`;
                    const baseVs = createVirtualSetInputFromTemplate(vsId, inputNumber, entry.virtualSetTemplateId);
                    onAddGeneratedInput('multiview', { name: entry.label, virtualSet: baseVs, inputNumber });
                    pushRecent(entry);
                    onClose();
                    return;
                  }
                  if (entry.inputType === 'ndi_sim') {
                    onAddGeneratedInput('ndi_sim', {
                      name: entry.label,
                      ndiChannelName: entry.ndiChannelName || entry.label,
                      sourceUrl: entry.sourceUrl,
                      inputNumber,
                    });
                    pushRecent(entry);
                    onClose();
                    return;
                  }
                  if (entry.inputType === 'omt' && entry.omtSourceAddress) {
                    onAddGeneratedInput('omt', {
                      name: entry.label,
                      omtSourceAddress: entry.omtSourceAddress,
                      omtSourceName: entry.omtSourceName || entry.label,
                      inputNumber,
                    });
                    pushRecent(entry);
                    onClose();
                    return;
                  }
                  if (entry.inputType === 'stream') {
                    onAddGeneratedInput('stream', {
                      name: entry.label,
                      sourceUrl: entry.sourceUrl || 'srt://live.studio.local:9000',
                      inputNumber,
                    });
                    pushRecent(entry);
                    onClose();
                    return;
                  }
                  if (entry.inputType === 'colour') {
                    onAddGeneratedInput('colour', {
                      name: entry.label,
                      solidColor: entry.solidColor || '#0284C7',
                      inputNumber,
                    });
                    pushRecent(entry);
                    onClose();
                    return;
                  }
                  setSelectedKind((entry.kind as AddInputKind) || 'video');
                };

                return (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={recentSearch}
                          onChange={(e) => setRecentSearch(e.target.value)}
                          placeholder="Search recent inputs..."
                          className="w-full pl-8 pr-3 py-1.5 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white placeholder:text-zinc-500 focus:outline-none focus:border-studio-pri"
                        />
                      </div>
                      {recentInputs.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setRecentInputs(clearRecentInputs())}
                          className="px-2.5 py-1.5 text-xs rounded-lg bg-zinc-900 hover:bg-red-950/60 text-zinc-300 hover:text-red-200 border border-white/10 hover:border-red-500/40"
                        >
                          Clear All
                        </button>
                      )}
                    </div>

                    {visibleRecents.length === 0 ? (
                      <div className="py-10 px-4 text-center rounded-lg border border-dashed border-white/10 bg-zinc-950/40 text-xs text-zinc-400">
                        {recentInputs.length === 0
                          ? 'No recent inputs yet. Any input you add will appear here for one-click recall.'
                          : 'No recent inputs match your search.'}
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-[360px] overflow-y-auto studio-scroll pr-0.5">
                        {visibleRecents.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-zinc-950/80 border border-white/10 hover:border-studio-pri/50 transition-all"
                          >
                            <button
                              type="button"
                              onClick={() => void recallEntry(item)}
                              className="flex-1 min-w-0 text-left"
                            >
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-white truncate">
                                  {item.label}
                                </span>
                                <span className="px-1.5 py-0.5 text-[9px] uppercase rounded bg-studio-bg border border-white/10 text-studio-pri-hi shrink-0">
                                  {item.requiresFile ? 'Pick File' : item.kind.replace('_', ' ')}
                                </span>
                              </div>
                              <div className="text-[10.5px] text-zinc-400 truncate mt-0.5">
                                {item.subtitle}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => setRecentInputs(removeRecentInput(item.id))}
                              title="Remove from Recent"
                              className="p-1.5 rounded text-zinc-500 hover:text-red-300 hover:bg-red-950/40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* SINGLE FILE PICKERS: Video, DVD, Image, Audio */}
              {(selectedKind === 'video' ||
                selectedKind === 'dvd' ||
                selectedKind === 'image' ||
                selectedKind === 'audio') && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-zinc-200 truncate">
                      {singleFile ? singleFile.name : `No ${currentMeta.label} file selected (click Browse)`}
                    </div>
                    <label className="cursor-pointer px-3.5 py-2 text-xs bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded-lg flex items-center gap-1.5 shrink-0 transition-all">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Browse</span>
                      <input
                        type="file"
                        accept={
                          selectedKind === 'image'
                            ? IMAGE_FILE_ACCEPT
                            : selectedKind === 'audio'
                            ? AUDIO_FILE_ACCEPT
                            : selectedKind === 'dvd'
                            ? DVD_FILE_ACCEPT
                            : VIDEO_FILE_ACCEPT
                        }
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            setSingleFile(f);
                            setErrorMsg(null);
                          }
                        }}
                      />
                    </label>
                    {singleFile && (
                      <button
                        type="button"
                        onClick={() => setSingleFile(null)}
                        className="px-3 py-2 text-xs bg-zinc-800 hover:bg-studio-sec/70 hover:backdrop-blur-md text-zinc-200 hover:text-white rounded-lg border border-white/10 hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition-all"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {selectedKind === 'video' && (
                    <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-zinc-300">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={alphaChannel}
                          onChange={(e) => setAlphaChannel(e.target.checked)}
                          className="accent-studio-pri"
                        />
                        <span>Video contains Alpha Channel</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={interlaced}
                          onChange={(e) => setInterlaced(e.target.checked)}
                          className="accent-studio-pri"
                        />
                        <span>Video is Interlaced</span>
                      </label>
                    </div>
                  )}

                  {selectedKind === 'dvd' && (
                    <div>
                      <label className="block text-xs text-zinc-300 mb-1">
                        DVD Label (optional if no file selected)
                      </label>
                      <input
                        type="text"
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                        placeholder="DVD · Disc Chapter 1"
                        className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* MULTI-FILE PICKERS: List, Photos, PowerPoint, Image Sequence / Stinger */}
              {(selectedKind === 'list' ||
                selectedKind === 'photos' ||
                selectedKind === 'powerpoint' ||
                selectedKind === 'stinger') && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-zinc-300 mb-1">Input Name</label>
                      <input
                        type="text"
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                        placeholder={`${currentMeta.label} ${inputNumber}`}
                        className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                      />
                    </div>
                    {selectedKind !== 'stinger' && (
                      <div>
                        <label className="block text-xs text-zinc-300 mb-1">
                          Slide / Item Duration (sec)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={slideIntervalSec}
                          onChange={(e) => setSlideIntervalSec(Number(e.target.value) || 3)}
                          className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="cursor-pointer px-3.5 py-2 text-xs bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md text-white border border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] rounded-lg flex items-center gap-1.5 transition-all">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {selectedKind === 'powerpoint'
                          ? pptxBusy
                            ? 'Parsing Deck...'
                            : 'Browse .pptx / Slides'
                          : 'Browse Files'}
                      </span>
                      <input
                        type="file"
                        multiple
                        accept={
                          selectedKind === 'list'
                            ? LIST_FILE_ACCEPT
                            : selectedKind === 'powerpoint'
                            ? '.pptx,.ppsx,.pptm,.potx,.ppt,.odp,.pdf,image/*'
                            : IMAGE_FILE_ACCEPT
                        }
                        className="hidden"
                        onChange={(e) => {
                          const list = Array.from(e.target.files || []);
                          if (list.length === 0) return;
                          if (selectedKind === 'powerpoint') {
                            void handlePowerPointFilesPicked(list);
                          } else {
                            setMultiFiles((prev) => [...prev, ...list]);
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {(multiFiles.length > 0 || parsedPptxDeck) && (
                      <button
                        type="button"
                        onClick={() => {
                          setMultiFiles([]);
                          setParsedPptxDeck(null);
                        }}
                        className="px-3 py-2 text-xs bg-zinc-800 hover:bg-studio-sec/70 hover:backdrop-blur-md text-zinc-200 hover:text-white rounded-lg border border-white/10 hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition-all"
                      >
                        Clear ({multiFiles.length})
                      </button>
                    )}
                  </div>

                  {/* PHOTO SLIDE EFFECTS */}
                  {selectedKind === 'photos' && (
                    <div className="p-3 bg-studio-bg border border-white/[0.08] rounded-lg space-y-2.5">
                      <div className="text-[11px] font-semibold text-zinc-200 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-studio-pri" />
                        <span>Photo Slide Effects</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">
                            Transition Effect
                          </label>
                          <select
                            value={photoTransition}
                            onChange={(e) =>
                              setPhotoTransition(e.target.value as PhotoTransitionEffect)
                            }
                            className="w-full px-2.5 py-1.5 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                          >
                            {PHOTO_EFFECT_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">
                            Transition Duration (ms)
                          </label>
                          <input
                            type="number"
                            min={150}
                            max={3000}
                            step={50}
                            value={photoTransitionMs}
                            onChange={(e) =>
                              setPhotoTransitionMs(
                                Math.max(150, Math.min(3000, Number(e.target.value) || 700))
                              )
                            }
                            className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                          />
                        </div>
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={photoShuffle}
                          onChange={(e) => setPhotoShuffle(e.target.checked)}
                          className="accent-studio-pri"
                        />
                        <span>Shuffle photos during slideshow playback</span>
                      </label>
                    </div>
                  )}

                  {/* PARSED POWERPOINT DECK SUMMARY */}
                  {selectedKind === 'powerpoint' && parsedPptxDeck && (
                    <div className="p-3 bg-emerald-500/10 border border-emerald-500/40 rounded-lg space-y-1.5 text-xs">
                      <div className="font-semibold text-emerald-100 flex items-center justify-between gap-2">
                        <span className="truncate">{parsedPptxDeck.fileName}</span>
                        <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200 shrink-0">
                          PPTX READY
                        </span>
                      </div>
                      <div className="text-[11px] text-emerald-200/90">
                        {parsedPptxDeck.slides.length} slides · {parsedPptxDeck.transitionCount} slide
                        transitions · {parsedPptxDeck.animationCount} element animations detected
                      </div>
                      {parsedPptxDeck.slides.some((s) => s.transition.kind !== 'none') && (
                        <div className="text-[10.5px] text-emerald-100/80">
                          Detected effects:{' '}
                          {Array.from(
                            new Set(
                              parsedPptxDeck.slides
                                .map((s) => s.transition.kind)
                                .filter((k) => k !== 'none')
                            )
                          )
                            .slice(0, 6)
                            .join(', ')}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="max-h-36 overflow-y-auto bg-zinc-950/80 border border-white/[0.07] rounded-lg p-2 space-y-1 text-xs text-zinc-300">
                    {multiFiles.length === 0 ? (
                      <div className="py-4 text-center text-zinc-500">
                        {selectedKind === 'powerpoint'
                          ? 'Upload a .pptx/.ppsx file to preserve animations & transitions, or select slide images.'
                          : `Optional: browse files above, or click OK to create an empty ${currentMeta.label} slot.`}
                      </div>
                    ) : (
                      multiFiles.map((f, idx) => (
                        <div key={`${f.name}-${idx}`} className="flex items-center justify-between px-2 py-1 bg-zinc-900 rounded">
                          <span className="truncate">{idx + 1}. {f.name}</span>
                          <span className="text-[10px] text-zinc-400 shrink-0 ml-2">
                            {Math.round(f.size / 1024)} KB
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* CAMERA */}
              {selectedKind === 'camera' && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-studio-bg border border-white/[0.08] text-[11px]">
                    <span className="text-zinc-300">
                      Detected Devices:{' '}
                      <strong className={videoDevices.length > 0 ? 'text-emerald-300' : 'text-zinc-200'}>
                        {videoDevices.length} camera / capture device{videoDevices.length === 1 ? '' : 's'}
                      </strong>
                    </span>
                    <button
                      type="button"
                      disabled={camScanning}
                      onClick={() => void enumerateCaptureDevices(true)}
                      className="px-2.5 py-1 rounded border border-studio-pri/50 bg-studio-sec/75 hover:bg-studio-sec-hover text-white flex items-center gap-1.5 text-[11px] disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${camScanning ? 'animate-spin' : ''}`} />
                      <span>{camScanning ? 'Scanning...' : 'Scan / Detect Devices'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-[112px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2">
                    {/* Capture Card / USB Profile Preset */}
                    <label className="text-xs text-zinc-300 text-right">Card Profile:</label>
                    <select
                      value={camProfile}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setCamProfile(nextId);
                        const preset = CAPTURE_PROFILES.find((p) => p.id === nextId);
                        if (preset && nextId !== 'auto') {
                          setCamInputPort(preset.port);
                          setCamResolution(preset.resolution);
                          setCamFrameRate(preset.frameRate);
                          setCamVideoFormat(preset.videoFormat);
                          setCamAudioInput(preset.audioInput);
                        }
                      }}
                      className="px-3 py-1.5 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-studio-pri/35 focus:border-studio-pri"
                    >
                      {CAPTURE_PROFILES.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <div />

                    {/* Camera Row + Edit Pencil + Use VMR */}
                    <label className="text-xs font-semibold text-zinc-200 text-right">
                      Camera:
                    </label>
                    <div className="flex items-center gap-1.5 min-w-0">
                      {editingCameraName ? (
                        <input
                          type="text"
                          autoFocus
                          value={customName}
                          onChange={(e) => setCustomName(e.target.value)}
                          placeholder={
                            videoDevices.find((d) => d.deviceId === selectedCamId)?.label ||
                            `Camera ${inputNumber}`
                          }
                          className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-zinc-950/90 border border-studio-pri/60 rounded-lg text-white placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-studio-pri/35"
                        />
                      ) : (
                        <select
                          value={selectedCamId}
                          onChange={(e) => setSelectedCamId(e.target.value)}
                          className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-studio-pri/35 focus:border-studio-pri"
                        >
                          {videoDevices.length === 0 && (
                            <option value="">Default System Camera</option>
                          )}
                          {videoDevices.map((d, idx) => (
                            <option key={d.deviceId || idx} value={d.deviceId}>
                              [{classifyVideoDeviceBadge(d.label)}] {d.label || `Camera Device ${idx + 1}`}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingCameraName((v) => !v)}
                        title={editingCameraName ? 'Select Camera Device' : 'Edit Camera Name'}
                        className={`p-1.5 rounded-lg border transition-all shrink-0 ${
                          editingCameraName
                            ? 'bg-studio-sec/85 text-white border-studio-pri/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                            : 'bg-zinc-900/90 text-zinc-300 border-white/10 hover:bg-studio-sec/70 hover:text-white hover:border-studio-pri/45'
                        }`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer select-none pl-2 justify-self-end">
                      <input
                        type="checkbox"
                        checked={camUseVmr}
                        onChange={(e) => setCamUseVmr(e.target.checked)}
                        className="accent-studio-pri rounded"
                      />
                      <span>Use VMR</span>
                    </label>

                    {/* Input Row */}
                    <label className="text-xs text-zinc-300 text-right">Input Port:</label>
                    <select
                      value={camInputPort}
                      onChange={(e) => setCamInputPort(e.target.value)}
                      className="px-3 py-1.5 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-studio-pri/35 focus:border-studio-pri"
                    >
                      <option value="">Default / Auto</option>
                      <option value="HDMI">HDMI</option>
                      <option value="HDMI 2.0 / 4K">HDMI 2.0 / 4K</option>
                      <option value="SDI (3G/12G)">SDI (3G / 6G / 12G)</option>
                      <option value="USB 3.0 UVC">USB 3.0 UVC Capture</option>
                      <option value="USB 2.0 Capture">USB 2.0 HDMI-to-USB Dongle</option>
                      <option value="Thunderbolt">Thunderbolt Capture Box</option>
                      <option value="Component">Component (YPbPr)</option>
                      <option value="Composite">Composite (RCA)</option>
                      <option value="S-Video">S-Video</option>
                      <option value="Virtual Camera">Virtual Camera (OBS / NDI / vMix)</option>
                    </select>
                    <div />

                    {/* Resolution Row */}
                    <label className="text-xs text-zinc-300 text-right">Resolution:</label>
                    <select
                      value={camResolution}
                      onChange={(e) => setCamResolution(e.target.value)}
                      className="px-3 py-1.5 text-xs font-mono-tabular bg-zinc-950/90 border border-white/10 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-studio-pri/35 focus:border-studio-pri"
                    >
                      <option value="426x240">426x240 (240p)</option>
                      <option value="640x360">640x360 (360p)</option>
                      <option value="640x480">640x480 (VGA)</option>
                      <option value="854x480">854x480 (480p SD)</option>
                      <option value="960x540">960x540 (540p qHD)</option>
                      <option value="1280x720">1280x720 (720p HD)</option>
                      <option value="1600x900">1600x900 (900p HD+)</option>
                      <option value="1920x1080">1920x1080 (1080p Full HD)</option>
                      <option value="2560x1440">2560x1440 (1440p 2K QHD)</option>
                      <option value="3840x2160">3840x2160 (2160p 4K UHD)</option>
                    </select>
                    <div />

                    {/* Frame Rate Row */}
                    <label className="text-xs text-zinc-300 text-right">Frame Rate:</label>
                    <select
                      value={camFrameRate}
                      onChange={(e) => setCamFrameRate(e.target.value)}
                      className="px-3 py-1.5 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-studio-pri/35 focus:border-studio-pri"
                    >
                      <option value="PAL 25p">PAL 25p</option>
                      <option value="PAL 50p">PAL 50p</option>
                      <option value="NTSC 29.97p">NTSC 29.97p</option>
                      <option value="NTSC 30p">NTSC 30p</option>
                      <option value="NTSC 59.94p">NTSC 59.94p</option>
                      <option value="NTSC 60p">NTSC 60p</option>
                      <option value="24p">24p</option>
                      <option value="23.98p">23.98p</option>
                    </select>
                    <div />
                  </div>

                  {/* Secondary Format & Audio Group */}
                  <div className="pt-2 border-t border-white/[0.06] grid grid-cols-[112px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2">
                    <label className="text-xs text-zinc-300 text-right">Video Format:</label>
                    <select
                      value={camVideoFormat}
                      onChange={(e) => setCamVideoFormat(e.target.value)}
                      className="px-3 py-1.5 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-studio-pri/35 focus:border-studio-pri"
                    >
                      <option value="Default">Default / Auto</option>
                      <option value="MJPG">MJPG (Motion JPEG - USB Capture)</option>
                      <option value="YUY2">YUY2 (4:2:2 Uncompressed)</option>
                      <option value="NV12">NV12 (4:2:0 Capture Card)</option>
                      <option value="UYVY">UYVY (4:2:2 SDI / DeckLink)</option>
                      <option value="I420">I420 (Planar YUV)</option>
                      <option value="H264">H.264 / AVC</option>
                      <option value="HEVC">H.265 / HEVC</option>
                      <option value="RGB24">RGB24 (8-bit)</option>
                      <option value="RGB32">RGB32 (8-bit)</option>
                      <option value="ARGB">ARGB (with Alpha)</option>
                      <option value="v210">v210 (10-bit Broadcast SDI)</option>
                      <option value="P010">P010 (10-bit HDR)</option>
                    </select>
                    <div />

                    <label className="text-xs text-zinc-300 text-right">Audio Device:</label>
                    <select
                      value={camAudioDevice}
                      onChange={(e) => setCamAudioDevice(e.target.value)}
                      className="px-3 py-1.5 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-studio-pri/35 focus:border-studio-pri"
                    >
                      <option value="builtin">Built In / Capture Embedded Audio</option>
                      <option value="none">None (Video Only)</option>
                      {audioDevices.map((d, idx) => (
                        <option key={d.deviceId || idx} value={d.deviceId}>
                          {d.label || `Audio Device ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                    <div />

                    <label
                      className={`text-xs text-right ${
                        camAudioDevice === 'none' ? 'text-zinc-500' : 'text-zinc-300'
                      }`}
                    >
                      Audio Input:
                    </label>
                    <select
                      value={camAudioInput}
                      onChange={(e) => setCamAudioInput(e.target.value)}
                      disabled={camAudioDevice === 'none'}
                      className="px-3 py-1.5 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white disabled:opacity-45 disabled:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-studio-pri/35 focus:border-studio-pri"
                    >
                      <option value="Default">Default</option>
                      <option value="Microphone">Microphone</option>
                      <option value="Line In">Line In</option>
                      <option value="Embedded HDMI/SDI">Embedded HDMI / SDI</option>
                    </select>
                    <div />

                    <label
                      className={`text-xs text-right ${
                        camAudioDevice === 'none' ? 'text-zinc-500' : 'text-zinc-300'
                      }`}
                    >
                      Audio Format:
                    </label>
                    <select
                      value={camAudioFormat}
                      onChange={(e) => setCamAudioFormat(e.target.value)}
                      disabled={camAudioDevice === 'none'}
                      className="px-3 py-1.5 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white disabled:opacity-45 disabled:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-studio-pri/35 focus:border-studio-pri"
                    >
                      <option value="">Default</option>
                      <option value="48000-16-stereo">48000 Hz 16-bit Stereo</option>
                      <option value="44100-16-stereo">44100 Hz 16-bit Stereo</option>
                      <option value="48000-24-stereo">48000 Hz 24-bit Stereo</option>
                      <option value="48000-16-mono">48000 Hz 16-bit Mono</option>
                    </select>
                    <div />

                    <div />
                    <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-zinc-300">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={camDeinterlace}
                          onChange={(e) => setCamDeinterlace(e.target.checked)}
                          className="accent-studio-pri rounded"
                        />
                        <span>Deinterlace (1080i / 480i)</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={camMirror}
                          onChange={(e) => setCamMirror(e.target.checked)}
                          className="accent-studio-pri rounded"
                        />
                        <span>Mirror Horizontal</span>
                      </label>
                    </div>
                    <div />
                  </div>
                </div>
              )}

              {/* AUDIO INPUT (MICROPHONE / LINE IN) */}
              {selectedKind === 'audio_input' && (
                <div>
                  <label className="block text-xs text-zinc-300 mb-1.5">Select Audio Capture Device</label>
                  <select
                    value={selectedMicId}
                    onChange={(e) => setSelectedMicId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                  >
                    {audioDevices.length === 0 && <option value="">Default System Microphone</option>}
                    {audioDevices.map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId}>
                        {d.label || `Microphone ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* NDI / DESKTOP CAPTURE */}
              {selectedKind === 'ndi_desktop' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setNdiMode('desktop')}
                      className={`p-3 rounded-lg border text-left text-xs transition-all ${
                        ndiMode === 'desktop'
                          ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md border-studio-pri/50 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                          : 'bg-zinc-950/80 border-white/10 text-zinc-300 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                      }`}
                    >
                      <div>Desktop / Window Capture</div>
                      <div className="text-[11px] opacity-80 mt-0.5">Live OS screen or browser tab</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNdiMode('ndi')}
                      className={`p-3 rounded-lg border text-left text-xs transition-all ${
                        ndiMode === 'ndi'
                          ? 'bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md border-studio-pri/50 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                          : 'bg-zinc-950/80 border-white/10 text-zinc-300 hover:bg-studio-sec/70 hover:backdrop-blur-md hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] hover:text-white'
                      }`}
                    >
                      <div>NDI Network Source</div>
                      <div className="text-[11px] opacity-80 mt-0.5">Studio NDI remote feed</div>
                    </button>
                  </div>
                  {ndiMode === 'desktop' && (
                    <div className="space-y-2.5">
                      {isElectronDesktop ? (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-studio-bg border border-white/[0.08] text-[11px]">
                            <div className="flex items-center gap-1">
                              {(
                                [
                                  { id: 'all', label: `All (${desktopSources.length})` },
                                  { id: 'window', label: `Windows (${desktopSources.filter((s) => s.kind === 'window').length})` },
                                  { id: 'screen', label: `Screens (${desktopSources.filter((s) => s.kind === 'screen').length})` },
                                ] as const
                              ).map((t) => (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => setDesktopFilter(t.id)}
                                  className={`px-2 py-0.5 rounded border font-medium transition-colors ${
                                    desktopFilter === t.id
                                      ? 'bg-studio-sec text-white border-studio-pri/60'
                                      : 'bg-zinc-900 text-zinc-400 border-white/10 hover:text-white'
                                  }`}
                                >
                                  {t.label}
                                </button>
                              ))}
                            </div>
                            <button
                              type="button"
                              disabled={desktopSourcesLoading}
                              onClick={() => void refreshDesktopSources()}
                              className="px-2.5 py-1 rounded border border-studio-pri/50 bg-studio-sec/75 hover:bg-studio-sec-hover text-white flex items-center gap-1.5 disabled:opacity-50"
                            >
                              <RefreshCw className={`w-3 h-3 ${desktopSourcesLoading ? 'animate-spin' : ''}`} />
                              <span>{desktopSourcesLoading ? 'Scanning...' : 'Refresh'}</span>
                            </button>
                          </div>

                          {(() => {
                            const visible =
                              desktopFilter === 'all'
                                ? desktopSources
                                : desktopSources.filter((s) => s.kind === desktopFilter);
                            if (visible.length === 0) {
                              return (
                                <div className="py-8 text-center rounded-lg border border-dashed border-white/10 bg-zinc-950/50 text-xs text-zinc-400">
                                  {desktopSourcesLoading
                                    ? 'Scanning active windows and displays...'
                                    : 'No active windows or displays detected. Open a window and click Refresh.'}
                                </div>
                              );
                            }
                            return (
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[250px] overflow-y-auto studio-scroll pr-0.5">
                                {visible.map((src) => {
                                  const active = selectedDesktopSourceId === src.id;
                                  return (
                                    <button
                                      key={src.id}
                                      type="button"
                                      onClick={() => setSelectedDesktopSourceId(src.id)}
                                      className={`rounded-lg overflow-hidden border text-left transition-all bg-studio-bg ${
                                        active
                                          ? 'border-studio-pri ring-1 ring-studio-pri/70'
                                          : 'border-white/10 hover:border-studio-pri/50'
                                      }`}
                                    >
                                      <div className="aspect-video bg-black overflow-hidden">
                                        {src.thumbnailDataUrl ? (
                                          <img
                                            src={src.thumbnailDataUrl}
                                            alt={src.name}
                                            className="w-full h-full object-contain"
                                          />
                                        ) : (
                                          <div className="w-full h-full flex items-center justify-center text-zinc-500 text-[10px]">
                                            {src.kind.toUpperCase()}
                                          </div>
                                        )}
                                      </div>
                                      <div className="px-2 py-1 flex items-center justify-between gap-1">
                                        <span className="text-[10.5px] text-white truncate">{src.name}</span>
                                        <span className="text-[8.5px] uppercase px-1 rounded bg-zinc-900 text-studio-pri-hi border border-white/10 shrink-0">
                                          {src.kind}
                                        </span>
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })()}
                        </>
                      ) : (
                        <div className="p-4 rounded-lg bg-studio-bg border border-white/[0.08] space-y-2.5">
                          <div className="text-xs font-semibold text-white">
                            Choose an Active Window, Screen, or Browser Tab
                          </div>
                          <p className="text-[11px] text-zinc-300 leading-relaxed">
                            Web browsers keep open OS application windows private until you launch the native capture dialog. Click below to pick any active window, entire screen, or tab (with optional audio).
                          </p>
                          <button
                            type="button"
                            onClick={() => void handleConfirm()}
                            disabled={busy}
                            className="px-3.5 py-2 rounded-lg bg-studio-sec hover:bg-studio-sec-hover text-white border border-studio-pri/60 text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
                          >
                            <Monitor className="w-3.5 h-3.5" />
                            <span>{busy ? 'Opening Picker...' : 'Choose Screen / Window / Tab'}</span>
                          </button>
                          <p className="text-[10px] text-zinc-500">
                            In the Switchboard Windows desktop app, all open windows and monitors show live thumbnails right inside this tab.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                  {ndiMode === 'ndi' && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-studio-bg border border-white/[0.08] text-[11px]">
                        <span className="text-zinc-300">
                          Network Discovery:{' '}
                          <strong className={ndiSources.length > 0 ? 'text-emerald-300' : 'text-zinc-200'}>
                            {ndiScanning
                              ? 'Scanning LAN...'
                              : `${ndiSources.length} source${ndiSources.length === 1 ? '' : 's'} found`}
                          </strong>
                        </span>
                        <button
                          type="button"
                          disabled={ndiScanning}
                          onClick={() => void refreshNdiSources()}
                          className="px-2.5 py-1 rounded border border-studio-pri/50 bg-studio-sec/75 hover:bg-studio-sec-hover text-white flex items-center gap-1.5 text-[11px] disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3 h-3 ${ndiScanning ? 'animate-spin' : ''}`} />
                          <span>{ndiScanning ? 'Scanning...' : 'Refresh Sources'}</span>
                        </button>
                      </div>

                      {ndiNotice && (
                        <div className="px-3 py-2 rounded-lg bg-amber-950/35 border border-amber-500/35 text-[11px] text-amber-200 leading-relaxed">
                          {ndiNotice}
                        </div>
                      )}

                      {ndiSources.length > 0 && (
                        <div className="space-y-1.5 max-h-36 overflow-y-auto studio-scroll">
                          {ndiSources.map((src) => {
                            const selected = ndiSelectedUrl === src.url || ndiSelectedName === src.name;
                            return (
                              <button
                                key={`${src.sourceType}-${src.url}`}
                                type="button"
                                onClick={() => {
                                  setNdiSelectedUrl(src.url);
                                  setNdiSelectedName(src.name);
                                  if (!customName.trim()) setCustomName(src.name);
                                }}
                                className={`w-full px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 text-xs transition-all ${
                                  selected
                                    ? 'bg-studio-sec/75 border-studio-pri text-white'
                                    : 'bg-zinc-950/80 border-white/10 text-zinc-200 hover:border-studio-pri/50'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="font-medium truncate">{src.name}</div>
                                  <div className="text-[10px] font-mono-tabular text-zinc-400 truncate">
                                    {src.host}:{src.port} · {src.sourceType === 'hub' ? 'Local Hub' : 'mDNS LAN'}
                                  </div>
                                </div>
                                {selected && <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">
                            NDI Source Name
                          </label>
                          <input
                            type="text"
                            value={ndiSelectedName}
                            onChange={(e) => setNdiSelectedName(e.target.value)}
                            placeholder="STUDIO-PC (Camera 1)"
                            className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">
                            Input Label (optional)
                          </label>
                          <input
                            type="text"
                            value={customName}
                            onChange={(e) => setCustomName(e.target.value)}
                            placeholder={`NDI · Studio Feed ${inputNumber}`}
                            className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* STREAM / SRT / OMT */}
              {selectedKind === 'stream' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 p-1 bg-studio-bg border border-white/[0.08] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setStreamSubTab('srt')}
                      className={`py-1.5 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                        streamSubTab === 'srt'
                          ? 'bg-studio-sec text-white border border-studio-pri/60'
                          : 'text-zinc-300 hover:text-white border border-transparent'
                      }`}
                    >
                      <Radio className="w-3.5 h-3.5" />
                      <span>Stream / SRT</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStreamSubTab('omt')}
                      className={`py-1.5 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                        streamSubTab === 'omt'
                          ? 'bg-studio-sec text-white border border-studio-pri/60'
                          : 'text-zinc-300 hover:text-white border border-transparent'
                      }`}
                    >
                      <Network className="w-3.5 h-3.5" />
                      <span>OMT</span>
                    </button>
                  </div>

                  {streamSubTab === 'srt' ? (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs text-zinc-300 mb-1">Input Name</label>
                        <input
                          type="text"
                          value={customName}
                          onChange={(e) => setCustomName(e.target.value)}
                          placeholder={`Stream · SRT ${inputNumber}`}
                          className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-300 mb-1">
                          Stream / SRT / HLS URL
                        </label>
                        <input
                          type="text"
                          value={sourceUrl}
                          onChange={(e) => setSourceUrl(e.target.value)}
                          placeholder="srt://ingest.studio.net:9000"
                          className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-studio-bg border border-white/[0.08] text-[11px]">
                        <span className="text-zinc-300">
                          Transport:{' '}
                          <strong className={omtMode === 'native' ? 'text-emerald-300' : 'text-amber-300'}>
                            {omtMode === 'native' ? 'Native libomt (Electron)' : 'Web / LAN Preview Mode'}
                          </strong>
                        </span>
                        <button
                          type="button"
                          disabled={omtDiscovering}
                          onClick={() => void refreshOmtSources()}
                          className="px-2.5 py-1 rounded border border-studio-pri/50 bg-studio-sec/75 hover:bg-studio-sec-hover text-white flex items-center gap-1.5 text-[11px] disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3 h-3 ${omtDiscovering ? 'animate-spin' : ''}`} />
                          <span>{omtDiscovering ? 'Scanning...' : 'Refresh Sources'}</span>
                        </button>
                      </div>

                      {omtNotice && (
                        <div className="px-3 py-2 rounded-lg bg-amber-950/35 border border-amber-500/35 text-[11px] text-amber-200 leading-relaxed">
                          {omtNotice}
                        </div>
                      )}

                      <div>
                        <label className="block text-xs text-zinc-300 mb-1">Discovered OMT Sources</label>
                        {omtSources.length === 0 ? (
                          <div className="px-3 py-3 text-xs text-zinc-400 bg-zinc-950/80 border border-white/10 rounded-lg">
                            No OMT senders discovered yet. Enter a direct <span className="font-mono-tabular text-sky-300">omt://host:port</span> address below.
                          </div>
                        ) : (
                          <select
                            value={omtSelectedAddress}
                            onChange={(e) => setOmtSelectedAddress(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                          >
                            <option value="">— Select discovered source —</option>
                            {omtSources.map((src) => (
                              <option key={src.address} value={src.address}>
                                {src.name} ({src.address})
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-zinc-300 mb-1">
                            Direct Address (or Selected Source)
                          </label>
                          <input
                            type="text"
                            value={omtSelectedAddress}
                            onChange={(e) => setOmtSelectedAddress(e.target.value)}
                            placeholder="omt://192.168.1.50:6400"
                            className="w-full px-3 py-2 text-xs font-mono-tabular bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-zinc-300 mb-1">
                            Discovery Server (optional)
                          </label>
                          <input
                            type="text"
                            value={omtDiscoveryServer}
                            onChange={(e) => setOmtDiscoveryServer(e.target.value)}
                            placeholder="omt://192.168.1.10:6401"
                            className="w-full px-3 py-2 text-xs font-mono-tabular bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs text-zinc-300 mb-1">Input Label (optional)</label>
                        <input
                          type="text"
                          value={customName}
                          onChange={(e) => setCustomName(e.target.value)}
                          placeholder={`OMT Feed ${inputNumber}`}
                          className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* WEB BROWSER */}
              {selectedKind === 'browser' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs text-zinc-300 mb-1">Input Name</label>
                    <input
                      type="text"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder={`Web · Browser ${inputNumber}`}
                      className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-300 mb-1">Web Page URL</label>
                    <input
                      type="text"
                      value={sourceUrl}
                      onChange={(e) => setSourceUrl(e.target.value)}
                      placeholder="https://wikipedia.org (or just bbc.com)"
                      className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                    />
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {[
                        { label: 'Wikipedia', url: 'https://www.wikipedia.org' },
                        { label: 'Example', url: 'https://example.com' },
                        { label: 'Time.is', url: 'https://time.is' },
                        { label: 'VDO.Ninja', url: 'https://vdo.ninja' },
                      ].map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => {
                            setSourceUrl(chip.url);
                            if (!customName.trim()) setCustomName(`Web · ${chip.label}`);
                          }}
                          className="px-2 py-0.5 text-[10px] rounded bg-zinc-900 hover:bg-studio-sec/70 text-zinc-300 hover:text-white border border-white/10"
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-studio-bg border border-white/[0.08] space-y-2.5 text-xs">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-zinc-200 font-medium">Activate Inside Navigation</span>
                      <input
                        type="checkbox"
                        checked={browserInteractive}
                        onChange={(e) => setBrowserInteractive(e.target.checked)}
                        className="accent-studio-pri rounded"
                      />
                    </label>

                    <div className="flex items-center justify-between gap-2">
                      <span className={browserInteractive ? 'text-zinc-300' : 'text-zinc-500'}>
                        Navigation Control Mode
                      </span>
                      <div className="flex items-center rounded overflow-hidden border border-white/15 text-[10.5px]">
                        <button
                          type="button"
                          disabled={!browserInteractive}
                          onClick={() => setBrowserInputMode('mouse')}
                          className={`px-2.5 py-1 flex items-center gap-1 disabled:opacity-40 ${
                            browserInputMode === 'mouse'
                              ? 'bg-studio-sec text-white'
                              : 'bg-zinc-900 text-zinc-400 hover:text-white'
                          }`}
                        >
                          <MousePointer2 className="w-3 h-3" />
                          <span>Mouse Only</span>
                        </button>
                        <button
                          type="button"
                          disabled={!browserInteractive}
                          onClick={() => setBrowserInputMode('mouse-keyboard')}
                          className={`px-2.5 py-1 border-l border-white/15 flex items-center gap-1 disabled:opacity-40 ${
                            browserInputMode === 'mouse-keyboard'
                              ? 'bg-studio-sec text-white'
                              : 'bg-zinc-900 text-zinc-400 hover:text-white'
                          }`}
                        >
                          <Keyboard className="w-3 h-3" />
                          <span>Mouse + Keyboard</span>
                        </button>
                      </div>
                    </div>

                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="flex items-center gap-1.5 text-zinc-200">
                        <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Allow Sound from Browser</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={browserAudioEnabled}
                        onChange={(e) => setBrowserAudioEnabled(e.target.checked)}
                        className="accent-studio-pri rounded"
                      />
                    </label>

                    {!isElectronDesktop && (
                      <label className="flex items-center justify-between gap-2 cursor-pointer pt-1 border-t border-white/[0.06]">
                        <div>
                          <div className="text-zinc-200">Use Proxy Mode (bypass iframe blocks)</div>
                          <div className="text-[10px] text-zinc-400">
                            Toggle on here or on the Preview toolbar if a website refuses to connect.
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={browserUseProxy}
                          onChange={(e) => setBrowserUseProxy(e.target.checked)}
                          className="accent-studio-pri rounded"
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}

              {/* VIDEO DELAY */}
              {selectedKind === 'delay' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-300 mb-1">Source Input</label>
                    <select
                      value={delaySourceId}
                      onChange={(e) => setDelaySourceId(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                    >
                      {existingInputs.map((inp) => (
                        <option key={inp.id} value={inp.id}>
                          {inp.number}. {inp.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-300 mb-1">Delay (Seconds)</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={delaySeconds}
                      onChange={(e) => setDelaySeconds(Number(e.target.value) || 3)}
                      className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                    />
                  </div>
                </div>
              )}

              {/* COLOUR */}
              {selectedKind === 'colour' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <input
                      type="color"
                      value={solidColor}
                      onChange={(e) => setSolidColor(e.target.value)}
                      className="w-12 h-9 bg-zinc-950 border border-white/10 rounded cursor-pointer"
                    />
                    <input
                      type="text"
                      value={solidColor}
                      onChange={(e) => setSolidColor(e.target.value)}
                      className="w-32 px-3 py-2 text-xs font-mono-tabular bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onAddGeneratedInput('colorbars', {
                          name: 'REF · SMPTE Bars',
                          inputNumber,
                        });
                        onClose();
                      }}
                      className="px-3 py-2 text-xs bg-zinc-800 hover:bg-studio-sec/70 hover:backdrop-blur-md text-zinc-200 hover:text-white rounded-lg border border-white/10 hover:border-studio-pri/45 transition-all"
                    >
                      Add SMPTE Colour Bars
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    {COLOUR_PRESETS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setSolidColor(hex)}
                        style={{ backgroundColor: hex }}
                        className={`w-7 h-7 rounded-md border ${
                          solidColor.toLowerCase() === hex.toLowerCase()
                            ? 'ring-2 ring-studio-pri border-white'
                            : 'border-white/20'
                        }`}
                        title={hex}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* TITLE */}
              {selectedKind === 'title' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs text-zinc-300 mb-1">
                      Import GT Title Designer File
                    </label>
                    <label
                      onDragOver={(e) => {
                        if (e.dataTransfer.types.includes('Files')) {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'copy';
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const f = e.dataTransfer.files?.[0];
                        if (f) void handleLoadGTTitleFile(f);
                      }}
                      className={`flex flex-col items-center justify-center gap-1.5 px-3 py-4 rounded-lg border-2 border-dashed cursor-pointer transition-colors ${
                        importedTitle
                          ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-100'
                          : 'border-white/15 bg-zinc-950/70 hover:border-studio-pri/70 hover:bg-zinc-900/70 text-zinc-300'
                      }`}
                    >
                      <input
                        type="file"
                        accept=".gtzip,.gt,.xaml,.xml,.gtjson,.json,.zip"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleLoadGTTitleFile(f);
                          e.target.value = '';
                        }}
                      />
                      <Upload className="w-4 h-4 text-studio-pri-hi" />
                      {titleImportBusy ? (
                        <span className="text-[11px] text-zinc-200">Reading GT title package…</span>
                      ) : importedTitle ? (
                        <div className="text-center space-y-0.5">
                          <div className="text-xs font-semibold text-white truncate max-w-[340px]">
                            {importedTitle.sourceName}
                          </div>
                          <div className="text-[10.5px] text-emerald-200/90">
                            {importedTitle.format.toUpperCase()} ·{' '}
                            {importedTitle.config.gtStageWidth ?? 1920}×
                            {importedTitle.config.gtStageHeight ?? 1080} ·{' '}
                            {importedTitle.layerCount} layer
                            {importedTitle.layerCount === 1 ? '' : 's'}
                            {importedTitle.imageCount > 0
                              ? ` · ${importedTitle.imageCount} image${importedTitle.imageCount === 1 ? '' : 's'}`
                              : ''}
                          </div>
                          {importedTitle.warnings.length > 0 && (
                            <div className="text-[10px] text-amber-300">
                              {importedTitle.warnings[0]}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-center space-y-0.5">
                          <div className="text-xs font-medium text-white">
                            Browse or drop a GT Title file
                          </div>
                          <div className="text-[10.5px] text-zinc-400">
                            Supports .gtzip, .gt, .xaml, .xml, and .gtjson
                          </div>
                        </div>
                      )}
                    </label>
                    {importedTitle && (
                      <div className="flex justify-end mt-1">
                        <button
                          type="button"
                          onClick={() => setImportedTitle(null)}
                          className="text-[10.5px] text-zinc-400 hover:text-white underline"
                        >
                          Clear file &amp; use built-in template
                        </button>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-300 mb-1">Title Name</label>
                    <input
                      type="text"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="GFX · Custom Lower Third"
                      className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                    />
                  </div>

                  {!importedTitle && (
                    <div>
                      <label className="block text-xs text-zinc-300 mb-1">Or Built-In Template</label>
                      <select
                        value={titleTemplate}
                        onChange={(e) => setTitleTemplate(e.target.value as TitleTemplate)}
                        className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                      >
                        <option value="lower-third-modern">Modern Lower Third</option>
                        <option value="lower-third-news">News Breaking Lower Third</option>
                        <option value="scoreboard">Sports Scoreboard Bug</option>
                        <option value="ticker">Scrolling News Ticker</option>
                        <option value="social-card">Social Comment Card</option>
                        <option value="station-bug">Corner Station Bug</option>
                        <option value="countdown">Show Countdown Slate</option>
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* VIDEO CALL — Exact same VideoCallManagerPanel as Settings → Video Calls, with top tabs & no extra Input Name field */}
              {selectedKind === 'videocall' && (
                <VideoCallManagerPanel
                  embedded
                  layoutVariant="add-input"
                  inputs={existingInputs}
                  onAddVideoCall={(name, opts) => {
                    if (onAddVideoCall) {
                      onAddVideoCall(name, opts);
                    } else {
                      onAddGeneratedInput('videocall', {
                        name,
                        callMode: 'host',
                        callPasswordEnabled: opts?.passwordEnabled,
                        callPassword: opts?.password,
                      });
                    }
                  }}
                  onConnectToCall={(payload) => {
                    if (onConnectToCall) {
                      onConnectToCall(payload);
                    } else {
                      onAddGeneratedInput('videocall', {
                        name: payload.name,
                        callMode: 'remote',
                        callRemoteUrl: payload.targetUrl,
                        callPassword: payload.password,
                      });
                    }
                  }}
                  onUpdateCallPassword={onUpdateCallPassword || (() => {})}
                  onRenameCall={onRenameCall || (() => {})}
                  onCopyCallInvite={onCopyCallInvite || (() => {})}
                  onReconnectCallGuest={onReconnectCallGuest || (() => {})}
                  onDeleteCallLink={onDeleteCallLink || (() => {})}
                  onCopyAllLinks={onCopyAllLinks || (() => {})}
                  onToggleReturnFeed={onToggleReturnFeed || (() => {})}
                  returnFeedSettings={callReturnFeedSettings}
                  onUpdateReturnFeedSettings={onUpdateCallReturnFeedSettings}
                  masterControls={callMasterControls}
                  onOpenMasterSettings={onOpenVideoCallSettings}
                />
              )}

              {/* REPLAY, VIRTUAL SET, ZOOM, TELESTRATOR */}
              {(selectedKind === 'replay' ||
                selectedKind === 'virtual_set' ||
                selectedKind === 'zoom' ||
                selectedKind === 'telestrator') && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs text-zinc-300 mb-1">Input Name</label>
                    <input
                      type="text"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder={`${currentMeta.label} ${inputNumber}`}
                      className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                    />
                  </div>
                  {selectedKind === 'replay' && (() => {
                    const bufferedSec = (replayBufferFrameCount / replayBufferFps).toFixed(1);
                    return (
                      <div className="space-y-2.5 pt-1 border-t border-white/[0.08]">
                        {/* Rolling Ring Buffer Status */}
                        <div className="p-2.5 bg-studio-bg border border-white/[0.08] rounded-lg flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-semibold text-white">
                              Rolling Program Ring Buffer
                            </div>
                            <div className="text-[10.5px] font-mono-tabular text-studio-pri-hi mt-0.5">
                              {bufferedSec}s captured · {replayBufferFrameCount} frames @ {replayBufferFps}fps
                            </div>
                          </div>

                          <div className="flex items-center gap-1">
                            {[5, 10, 15].map((sec) => (
                              <button
                                key={sec}
                                type="button"
                                disabled={replayBufferFrameCount < 5}
                                onClick={() => onCaptureReplayClip?.(sec)}
                                className="px-2 py-1 text-[10.5px] font-semibold bg-studio-sec/75 hover:bg-studio-sec-hover/85 disabled:opacity-40 text-white border border-studio-pri/50 rounded transition-all"
                              >
                                Mark {sec}s
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Playback Speed Selector */}
                        <div className="flex items-center justify-between gap-2 px-0.5">
                          <span className="text-[11px] font-medium text-zinc-300">
                            Replay Playback Speed
                          </span>
                          <div className="flex items-center gap-1">
                            {[0.25, 0.5, 0.75, 1.0].map((sp) => (
                              <button
                                key={sp}
                                type="button"
                                onClick={() => setReplaySpeed(sp)}
                                className={`px-2 py-0.5 text-[10.5px] font-mono-tabular rounded border transition-all ${
                                  replaySpeed === sp
                                    ? 'bg-studio-sec/80 text-white border-studio-pri/55'
                                    : 'bg-zinc-900 text-zinc-300 border-white/10 hover:text-white hover:border-studio-pri/45'
                                }`}
                              >
                                {sp}x
                              </button>
                            ))}
                            {isReplayActive && (
                              <button
                                type="button"
                                onClick={() => onStopReplay?.()}
                                className="ml-1 px-2 py-0.5 text-[10.5px] font-semibold bg-rose-700 hover:bg-rose-600 text-white border border-rose-400/60 rounded flex items-center gap-1 transition-all"
                              >
                                <Square className="w-2.5 h-2.5 fill-current" />
                                <span>Stop</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Saved Replay Clips */}
                        <div className="space-y-1.5 max-h-40 overflow-y-auto studio-scroll">
                          {replayClips.length === 0 ? (
                            <div className="py-5 text-center text-[11px] text-zinc-400 bg-studio-bg border border-white/[0.08] rounded-lg px-3">
                              No replay clips marked yet. Let the Program output run for a few seconds and click{' '}
                              <span className="text-studio-pri-hi font-medium">Mark 5s</span>.
                            </div>
                          ) : (
                            replayClips.map((clip) => (
                              <div
                                key={clip.id}
                                className="p-2 bg-studio-bg border border-white/[0.08] rounded-lg flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="text-[11px] font-semibold text-white truncate">
                                    {clip.label}
                                  </div>
                                  <div className="text-[10px] font-mono-tabular text-zinc-400">
                                    {clip.durationSec.toFixed(1)}s · {clip.frames.length} frames · {clip.createdAt}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onPlayReplayClip?.(clip.id, replaySpeed);
                                      onClose();
                                    }}
                                    className="px-2.5 py-1 text-[10.5px] font-semibold bg-studio-sec/80 hover:bg-studio-sec-hover text-white border border-studio-pri/50 rounded flex items-center gap-1 transition-all"
                                  >
                                    <Play className="w-2.5 h-2.5 fill-current" />
                                    <span>Play ({replaySpeed}x)</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteReplayClip?.(clip.id)}
                                    title="Delete clip"
                                    className="p-1 text-zinc-400 hover:text-white rounded border border-transparent hover:bg-studio-sec/70 hover:border-studio-pri/45 transition-all"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })()}
                  {selectedKind === 'virtual_set' && (
                    <div className="space-y-3 pt-1 border-t border-white/[0.08]">
                      <div className="inline-flex rounded-md p-0.5 bg-zinc-950 border border-white/10 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setVsMode('multibox')}
                          className={`px-2.5 py-1 rounded transition-colors ${
                            vsMode === 'multibox'
                              ? 'bg-emerald-700 text-white font-medium'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          Multi-Box Layouts
                        </button>
                        <button
                          type="button"
                          onClick={() => setVsMode('studio')}
                          className={`px-2.5 py-1 rounded transition-colors ${
                            vsMode === 'studio'
                              ? 'bg-studio-sec text-white font-medium'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          Studio Desk Sets
                        </button>
                      </div>

                      {vsMode === 'multibox' ? (
                        <VirtualSetAddTab
                          selectedTemplateId={vsTemplateId}
                          onSelectTemplateId={setVsTemplateId}
                          existingInputs={existingInputs.map((i) => ({ id: i.id, name: i.name }))}
                          nextNumber={inputNumber}
                          onImportVirtualSet={(importedVs, suggestedName) => {
                            onAddGeneratedInput('multiview', {
                              name: customName.trim() || suggestedName,
                              virtualSet: importedVs,
                              inputNumber,
                            });
                            onClose();
                          }}
                        />
                      ) : (
                        <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {VIRTUAL_SET_PRESETS.map((preset) => {
                          const active = vsPresetId === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => {
                                setVsPresetId(preset.id);
                                setVsAccentColor(preset.defaultAccent);
                              }}
                              className={`p-2.5 rounded-lg border text-left transition-all ${
                                active
                                  ? 'bg-studio-sec/70 border-studio-pri text-white'
                                  : 'bg-zinc-950/80 border-white/10 text-zinc-300 hover:border-studio-pri/45 hover:text-white'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold truncate">{preset.name}</span>
                                <span
                                  className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                                  style={{ backgroundColor: preset.defaultAccent }}
                                />
                              </div>
                              <div className="text-[10px] text-zinc-400 mt-1 line-clamp-2">
                                {preset.description}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">
                            Accent Lighting
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              value={vsAccentColor}
                              onChange={(e) => setVsAccentColor(e.target.value)}
                              className="w-9 h-8 bg-zinc-950 border border-white/10 rounded cursor-pointer"
                            />
                            <input
                              type="text"
                              value={vsAccentColor}
                              onChange={(e) => setVsAccentColor(e.target.value)}
                              className="w-full px-2 py-1.5 text-[11px] font-mono-tabular bg-zinc-950 border border-white/10 rounded text-white"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">
                            LED Screen Slot
                          </label>
                          <select
                            value={vsScreenInputId}
                            onChange={(e) => setVsScreenInputId(e.target.value)}
                            className="w-full px-2 py-1.5 text-[11px] bg-zinc-950 border border-white/10 rounded text-white"
                          >
                            <option value="">Built-In LED Wall</option>
                            {existingInputs.map((inp) => (
                              <option key={inp.id} value={inp.id}>
                                {inp.number}. {inp.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">
                            Talent A Slot
                          </label>
                          <select
                            value={vsTalentAInputId}
                            onChange={(e) => setVsTalentAInputId(e.target.value)}
                            className="w-full px-2 py-1.5 text-[11px] bg-zinc-950 border border-white/10 rounded text-white"
                          >
                            <option value="">None (Set Only)</option>
                            {existingInputs.map((inp) => (
                              <option key={inp.id} value={inp.id}>
                                {inp.number}. {inp.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="text-[10.5px] text-zinc-400">
                        After adding, edit camera zoom/pan, reflections, lighting, desk, and Talent B live in the <span className="text-zinc-200 font-medium">Layers</span> tab.
                      </div>
                        </>
                      )}
                    </div>
                  )}

                  {selectedKind === 'zoom' && (() => {
                    const cleanId = zoomMeetingId.replace(/\D/g, '');
                    const webClientUrl = cleanId
                      ? `https://app.zoom.us/wc/join/${encodeURIComponent(cleanId)}${
                          zoomPasscode.trim() ? `?pwd=${encodeURIComponent(zoomPasscode.trim())}` : ''
                        }`
                      : '';
                    const desktopUri = cleanId
                      ? `zoommtg://zoom.us/join?action=join&confno=${encodeURIComponent(cleanId)}${
                          zoomPasscode.trim() ? `&pwd=${encodeURIComponent(zoomPasscode.trim())}` : ''
                        }`
                      : '';
                    return (
                      <div className="space-y-3 pt-1 border-t border-white/[0.08]">
                        <div className="grid grid-cols-2 gap-2 p-1 bg-studio-bg border border-white/[0.08] rounded-lg">
                          <button
                            type="button"
                            onClick={() => setZoomTab('link')}
                            className={`py-1.5 px-2.5 rounded text-xs font-semibold transition-all ${
                              zoomTab === 'link'
                                ? 'bg-studio-sec text-white border border-studio-pri/60'
                                : 'text-zinc-300 hover:text-white border border-transparent'
                            }`}
                          >
                            Zoom Link / Meeting ID
                          </button>
                          <button
                            type="button"
                            onClick={() => setZoomTab('capture')}
                            className={`py-1.5 px-2.5 rounded text-xs font-semibold transition-all ${
                              zoomTab === 'capture'
                                ? 'bg-studio-sec text-white border border-studio-pri/60'
                                : 'text-zinc-300 hover:text-white border border-transparent'
                            }`}
                          >
                            Zoom Extension / Tab Capture
                          </button>
                        </div>

                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">
                            Paste Zoom Invite URL (auto-fills Meeting ID &amp; Passcode)
                          </label>
                          <input
                            type="text"
                            value={zoomJoinInput}
                            onChange={(e) => parseZoomLink(e.target.value)}
                            placeholder="https://us02web.zoom.us/j/84290144123?pwd=..."
                            className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-[11px] text-zinc-400 mb-1">Meeting ID</label>
                            <input
                              type="text"
                              value={zoomMeetingId}
                              onChange={(e) => setZoomMeetingId(e.target.value)}
                              placeholder="842 9014 4123"
                              className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-zinc-950 border border-white/10 rounded-lg text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-zinc-400 mb-1">Passcode</label>
                            <input
                              type="text"
                              value={zoomPasscode}
                              onChange={(e) => setZoomPasscode(e.target.value)}
                              placeholder="Optional"
                              className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-zinc-950 border border-white/10 rounded-lg text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-zinc-400 mb-1">Display Name</label>
                            <input
                              type="text"
                              value={zoomDisplayName}
                              onChange={(e) => setZoomDisplayName(e.target.value)}
                              placeholder="Studio Feed"
                              className="w-full px-2.5 py-1.5 text-xs bg-zinc-950 border border-white/10 rounded-lg text-white"
                            />
                          </div>
                        </div>

                        {zoomTab === 'capture' ? (
                          <div className="p-2.5 rounded-lg bg-blue-500/10 border border-blue-400/35 text-[11px] text-blue-100 leading-relaxed">
                            Clicking <strong>OK</strong> opens your browser picker so you can select the active <strong>Zoom Web / Chrome Extension tab</strong> or <strong>Zoom window</strong> with live video and tab audio routed directly into the switcher.
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            {webClientUrl && (
                              <a
                                href={webClientUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1.5 text-[11px] font-semibold bg-blue-600/85 hover:bg-blue-500 text-white rounded-lg border border-blue-400/50 inline-flex items-center gap-1.5 transition-colors"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Launch Zoom Web Client</span>
                              </a>
                            )}
                            {desktopUri && (
                              <a
                                href={desktopUri}
                                className="px-2.5 py-1.5 text-[11px] font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-100 rounded-lg border border-white/15 inline-flex items-center gap-1.5 transition-colors"
                              >
                                <Video className="w-3 h-3" />
                                <span>Open in Zoom App</span>
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* Modal Footer: Input Number + OK / Cancel */}
            <div className="pt-4 border-t border-white/[0.08] flex items-center justify-between gap-3">
              {selectedKind === 'videocall' ? (
                <span className="text-[11px] text-zinc-400">
                  Changes apply immediately and stay synced with Settings → Video Calls.
                </span>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-zinc-400">Number</span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={inputNumber}
                    onChange={(e) => setInputNumber(Math.max(1, Number(e.target.value) || nextNumber))}
                    className="w-16 px-2.5 py-1.5 text-xs font-mono-tabular bg-zinc-950 border border-white/10 rounded-lg text-white"
                  />
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-1.5 text-xs bg-zinc-800 hover:bg-studio-sec/70 hover:backdrop-blur-md text-zinc-200 hover:text-white rounded-lg border border-white/10 hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition-all"
                >
                  {selectedKind === 'videocall' ? 'Done' : 'Cancel'}
                </button>
                {selectedKind !== 'videocall' && (
                  <button
                    type="button"
                    disabled={
                      busy ||
                      (selectedKind === 'virtual_set' &&
                        vsMode === 'multibox' &&
                        VIRTUAL_SET_TEMPLATES.length === 0)
                    }
                    onClick={handleConfirm}
                    className="px-5 py-1.5 text-xs bg-studio-sec/75 hover:bg-studio-sec-hover/85 backdrop-blur-md disabled:opacity-50 text-white rounded-lg border border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.4)] transition-all"
                  >
                    {busy ? 'Adding...' : 'OK'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </FloatingStudioWindow>
  );
};
