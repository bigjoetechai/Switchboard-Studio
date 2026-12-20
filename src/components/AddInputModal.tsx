import React, { useEffect, useState } from 'react';
import {
  X,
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
} from 'lucide-react';
import { BroadcastInput, InputType, ReplayClip, TitleTemplate } from '../types/broadcast';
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

export type AddInputKind =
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
  onAddScreenShare: (inputNumber?: number) => Promise<void>;
  onAddMediaFile: (
    file: File,
    kind: 'video' | 'image' | 'audio' | 'dvd',
    options?: { inputNumber?: number; alphaChannel?: boolean; interlaced?: boolean }
  ) => void;
  onAddMultiMedia: (
    files: File[],
    kind: 'list' | 'photos' | 'powerpoint' | 'stinger',
    options?: { name?: string; intervalMs?: number; inputNumber?: number }
  ) => void;
  onAddGeneratedInput: (
    type: InputType,
    options?: {
      name?: string;
      titleTemplate?: TitleTemplate;
      solidColor?: string;
      sourceUrl?: string;
      delaySourceId?: string;
      delaySeconds?: number;
      callLabel?: string;
      callRoomId?: string;
      callMode?: 'host' | 'remote';
      callRemoteUrl?: string;
      callPasswordEnabled?: boolean;
      callPassword?: string;
      callReturnFeed?: boolean;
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
  { id: 'video', label: 'Video', icon: Film, prompt: 'Select a Video file to add to the switcher.' },
  { id: 'dvd', label: 'DVD', icon: Disc, prompt: 'Load a DVD / Disc media file or create a DVD player deck.' },
  { id: 'list', label: 'List', icon: ListVideo, prompt: 'Add multiple video, audio, or image files as a sequential playlist.' },
  { id: 'camera', label: 'Camera', icon: Camera, prompt: 'Connect a webcam, HDMI capture card, or USB camera.' },
  { id: 'ndi_desktop', label: 'NDI / Desktop Capture', icon: Monitor, prompt: 'Capture a desktop window/screen or add an NDI network feed.' },
  { id: 'omt', label: 'OMT (Open Media Transport)', icon: Network, prompt: 'Discover an OMT sender or connect directly via omt://host:port.' },
  { id: 'stream', label: 'Stream / SRT', icon: Radio, prompt: 'Connect an RTMP, SRT, HLS, or network video stream URL.' },
  { id: 'replay', label: 'Instant Replay', icon: RotateCcw, prompt: 'Add an Instant Replay A/B channel linked to the replay buffer.' },
  { id: 'stinger', label: 'Image Sequence / Stinger', icon: Layers, prompt: 'Upload sequential PNG/WebP frames for a stinger or animated loop.' },
  { id: 'delay', label: 'Video Delay', icon: Clock, prompt: 'Create a delayed mirror input from an existing camera or source.' },
  { id: 'image', label: 'Image', icon: ImageIcon, prompt: 'Load a PNG, JPG, WebP, or SVG graphic into the switcher.' },
  { id: 'photos', label: 'Photos', icon: Images, prompt: 'Select multiple images to run as an automated photo slideshow.' },
  { id: 'powerpoint', label: 'PowerPoint', icon: Presentation, prompt: 'Load presentation slide images or create a presentation deck.' },
  { id: 'colour', label: 'Colour', icon: Palette, prompt: 'Generate a solid colour matte or SMPTE calibration bars.' },
  { id: 'audio', label: 'Audio', icon: Music, prompt: 'Add a local WAV, MP3, or AAC audio track (with volume bar).' },
  { id: 'audio_input', label: 'Audio Input', icon: Mic, prompt: 'Connect a live microphone or audio line-in interface.' },
  { id: 'title', label: 'Title', icon: Type, prompt: 'Create a lower third, scoreboard, ticker, or countdown graphic.' },
  { id: 'virtual_set', label: 'Virtual Set', icon: LayoutGrid, prompt: 'Create a MultiView or virtual studio composite scene.' },
  { id: 'browser', label: 'Web Browser', icon: Globe, prompt: 'Embed a live web URL source for dashboards, overlays, or alerts.' },
  { id: 'videocall', label: 'Video Call', icon: PhoneCall, prompt: 'Manage guest video call invite links, remote connections, and return feeds.' },
  { id: 'zoom', label: 'Zoom', icon: Video, prompt: 'Add a Zoom meeting participant input feed.' },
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
  const [delaySourceId, setDelaySourceId] = useState<string>(existingInputs[0]?.id || '');
  const [delaySeconds, setDelaySeconds] = useState<number>(3);
  const [ndiMode, setNdiMode] = useState<'desktop' | 'ndi'>('desktop');
  const [replaySpeed, setReplaySpeed] = useState<number>(0.5);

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
  const [camInputPort, setCamInputPort] = useState('');
  const [camResolution, setCamResolution] = useState('1920x1080');
  const [camFrameRate, setCamFrameRate] = useState('PAL 25p');
  const [camVideoFormat, setCamVideoFormat] = useState('Default');
  const [camAudioDevice, setCamAudioDevice] = useState('builtin');
  const [camAudioInput, setCamAudioInput] = useState('Default');
  const [camAudioFormat, setCamAudioFormat] = useState('');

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

  useEffect(() => {
    if (!open) return;
    setInputNumber(nextNumber);
    setErrorMsg(null);
    if (!delaySourceId && existingInputs[0]?.id) {
      setDelaySourceId(existingInputs[0].id);
    }
  }, [open, nextNumber, existingInputs, delaySourceId]);

  useEffect(() => {
    if (!open || selectedKind !== 'omt') return;
    void refreshOmtSources();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedKind]);

  useEffect(() => {
    if (!open) return;
    if (selectedKind !== 'camera' && selectedKind !== 'audio_input') return;
    setErrorMsg(null);
    if (navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices
        .enumerateDevices()
        .then((list) => {
          const cams = list.filter((d) => d.kind === 'videoinput');
          const mics = list.filter((d) => d.kind === 'audioinput');
          setVideoDevices(cams);
          setAudioDevices(mics);
          if (cams.length > 0 && !selectedCamId) setSelectedCamId(cams[0].deviceId);
          if (mics.length > 0 && !selectedMicId) setSelectedMicId(mics[0].deviceId);
        })
        .catch(() => {
          setVideoDevices([]);
          setAudioDevices([]);
        });
    }
  }, [open, selectedKind, selectedCamId, selectedMicId]);

  if (!open) return null;

  const currentMeta = INPUT_MENU.find((m) => m.id === selectedKind) || INPUT_MENU[0];

  const resetFiles = () => {
    setSingleFile(null);
    setMultiFiles([]);
    setErrorMsg(null);
  };

  const handleConfirm = async () => {
    setErrorMsg(null);
    try {
      switch (selectedKind) {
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
          resetFiles();
          onClose();
          return;
        }
        case 'dvd': {
          if (singleFile) {
            onAddMediaFile(singleFile, 'dvd', { inputNumber });
          } else {
            onAddGeneratedInput('dvd', {
              name: customName.trim() || `DVD · Player ${inputNumber}`,
              inputNumber,
            });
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
          await onAddAudioInput(selectedMicId, dev?.label || `Mic Input ${inputNumber}`, inputNumber);
          setBusy(false);
          onClose();
          return;
        }
        case 'ndi_desktop': {
          if (ndiMode === 'desktop') {
            setBusy(true);
            await onAddScreenShare(inputNumber);
            setBusy(false);
          } else {
            onAddGeneratedInput('ndi_sim', {
              name: customName.trim() || `NDI · Studio Feed ${inputNumber}`,
              inputNumber,
            });
          }
          onClose();
          return;
        }
        case 'omt': {
          const addr = omtSelectedAddress.trim();
          if (!addr) {
            setErrorMsg('Select a discovered OMT source or enter an omt://host:port address.');
            return;
          }
          onAddGeneratedInput('omt', {
            name: customName.trim() || `OMT · ${addr.replace(/^omt:\/\//i, '').slice(0, 28)}`,
            omtSourceAddress: addr,
            omtSourceName: omtSources.find((s) => s.address === addr)?.name || addr,
            omtDiscoveryServer: omtDiscoveryServer.trim() || undefined,
            inputNumber,
          });
          setCustomName('');
          onClose();
          return;
        }
        case 'stream': {
          onAddGeneratedInput('stream', {
            name: customName.trim() || `Stream ${inputNumber}`,
            sourceUrl: sourceUrl.trim() || 'srt://live.studio.local:9000',
            inputNumber,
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
            name: customName.trim() || `GFX · Title ${inputNumber}`,
            titleTemplate,
            inputNumber,
          });
          onClose();
          return;
        }
        case 'virtual_set': {
          onAddGeneratedInput('multiview', {
            name: customName.trim() || `Virtual Set ${inputNumber}`,
            inputNumber,
          });
          onClose();
          return;
        }
        case 'browser': {
          onAddGeneratedInput('browser', {
            name: customName.trim() || `Web · Browser ${inputNumber}`,
            sourceUrl: sourceUrl.trim() || 'https://example.com',
            inputNumber,
          });
          onClose();
          return;
        }
        case 'videocall': {
          onClose();
          return;
        }
        case 'zoom': {
          onAddGeneratedInput('zoom', {
            name: customName.trim() || `Zoom · Participant ${inputNumber}`,
            callLabel: sourceUrl !== 'https://' ? sourceUrl : `Meeting ID: 842-901-${inputNumber}`,
            inputNumber,
          });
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
                      <span>Browse Files</span>
                      <input
                        type="file"
                        multiple
                        accept={
                          selectedKind === 'list'
                            ? LIST_FILE_ACCEPT
                            : IMAGE_FILE_ACCEPT
                        }
                        className="hidden"
                        onChange={(e) => {
                          const list = Array.from(e.target.files || []);
                          if (list.length > 0) setMultiFiles((prev) => [...prev, ...list]);
                        }}
                      />
                    </label>
                    {multiFiles.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setMultiFiles([])}
                        className="px-3 py-2 text-xs bg-zinc-800 hover:bg-studio-sec/70 hover:backdrop-blur-md text-zinc-200 hover:text-white rounded-lg border border-white/10 hover:border-studio-pri/45 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition-all"
                      >
                        Clear ({multiFiles.length})
                      </button>
                    )}
                  </div>

                  <div className="max-h-36 overflow-y-auto bg-zinc-950/80 border border-white/[0.07] rounded-lg p-2 space-y-1 text-xs text-zinc-300">
                    {multiFiles.length === 0 ? (
                      <div className="py-4 text-center text-zinc-500">
                        Optional: browse files above, or click OK to create an empty {currentMeta.label} slot.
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
                <div className="space-y-4">
                  <div className="grid grid-cols-[105px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5">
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
                              {d.label || `Camera Device ${idx + 1}`}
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
                    <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer select-none pl-3 justify-self-end">
                      <input
                        type="checkbox"
                        checked={camUseVmr}
                        onChange={(e) => setCamUseVmr(e.target.checked)}
                        className="accent-studio-pri rounded"
                      />
                      <span>Use VMR</span>
                    </label>

                    {/* Input Row */}
                    <label className="text-xs text-zinc-300 text-right">Input:</label>
                    <select
                      value={camInputPort}
                      onChange={(e) => setCamInputPort(e.target.value)}
                      className="px-3 py-1.5 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-studio-pri/35 focus:border-studio-pri"
                    >
                      <option value="">Default</option>
                      <option value="HDMI">HDMI</option>
                      <option value="SDI">SDI</option>
                      <option value="USB Capture">USB Capture</option>
                      <option value="Composite">Composite</option>
                      <option value="S-Video">S-Video</option>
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
                  <div className="pt-2 border-t border-white/[0.06] grid grid-cols-[105px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5">
                    <label className="text-xs text-zinc-300 text-right">Video Format:</label>
                    <select
                      value={camVideoFormat}
                      onChange={(e) => setCamVideoFormat(e.target.value)}
                      className="px-3 py-1.5 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-studio-pri/35 focus:border-studio-pri"
                    >
                      <option value="Default">Default</option>
                      <option value="MJPG">MJPG</option>
                      <option value="YUY2">YUY2</option>
                      <option value="NV12">NV12</option>
                      <option value="UYVY">UYVY</option>
                      <option value="RGB24">RGB24</option>
                      <option value="RGB32">RGB32</option>
                      <option value="H264">H264</option>
                    </select>
                    <div />

                    <label className="text-xs text-zinc-300 text-right">Audio Device:</label>
                    <select
                      value={camAudioDevice}
                      onChange={(e) => setCamAudioDevice(e.target.value)}
                      className="px-3 py-1.5 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-studio-pri/35 focus:border-studio-pri"
                    >
                      <option value="builtin">Built In Audio</option>
                      <option value="none">None</option>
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
                  {ndiMode === 'ndi' && (
                    <input
                      type="text"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder={`NDI · Studio Feed ${inputNumber}`}
                      className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                    />
                  )}
                </div>
              )}

              {/* OMT (OPEN MEDIA TRANSPORT) */}
              {selectedKind === 'omt' && (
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
                        No OMT senders discovered yet. You can enter a direct <span className="font-mono-tabular text-sky-300">omt://host:port</span> address below.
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

              {/* STREAM / SRT & WEB BROWSER */}
              {(selectedKind === 'stream' || selectedKind === 'browser') && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs text-zinc-300 mb-1">Input Name</label>
                    <input
                      type="text"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder={
                        selectedKind === 'stream'
                          ? `Stream · SRT ${inputNumber}`
                          : `Web · Browser ${inputNumber}`
                      }
                      className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-300 mb-1">
                      {selectedKind === 'stream' ? 'Stream / SRT / HLS URL' : 'Web Page URL'}
                    </label>
                    <input
                      type="text"
                      value={sourceUrl}
                      onChange={(e) => setSourceUrl(e.target.value)}
                      placeholder={
                        selectedKind === 'stream'
                          ? 'srt://ingest.studio.net:9000'
                          : 'https://score.studio.live'
                      }
                      className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                    />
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
                    <label className="block text-xs text-zinc-300 mb-1">Title Name</label>
                    <input
                      type="text"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="GFX · Custom Lower Third"
                      className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-300 mb-1">Template</label>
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
                  {selectedKind === 'zoom' && (
                    <div>
                      <label className="block text-xs text-zinc-300 mb-1">
                        Meeting ID / Label
                      </label>
                      <input
                        type="text"
                        value={sourceUrl === 'https://' ? '' : sourceUrl}
                        onChange={(e) => setSourceUrl(e.target.value)}
                        placeholder="Meeting ID: 842-901-44"
                        className="w-full px-3 py-2 text-xs bg-zinc-950/90 border border-white/10 rounded-lg text-white"
                      />
                    </div>
                  )}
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
                    disabled={busy}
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
