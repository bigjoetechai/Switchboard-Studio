import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Bookmark, Layers, ListOrdered, Lock, Music, PhoneCall, ScrollText, Settings, Type, Unlock, X } from 'lucide-react';
import {
  INITIAL_INPUTS,
  INITIAL_INPUT_COLOR_GROUPS,
  INITIAL_OVERLAYS,
  INITIAL_SHORTCUTS,
  INITIAL_STREAM_SLOTS,
  INITIAL_AUDIO_MASTER_SETTINGS,
  INITIAL_STINGER_CONFIG,
  INITIAL_RECORD_CONFIG,
  INITIAL_STUDIO_PREFERENCES,
  INITIAL_GRAPHIC_PRESETS,
  DEFAULT_AUDIO,
  DEFAULT_CHROMA,
  DEFAULT_COLOR,
  DEFAULT_PTZ,
  inputHasAudio,
  classifyMediaFile,
  INITIAL_VERTICAL_CONFIG,
} from './data/initialStudio';
import {
  AudioBusId,
  AudioMasterSettings,
  BibleDisplayState,
  BibleScriptureItem,
  BroadcastInput,
  DesktopCaptureSource,
  DesktopDisplayInfo,
  ImportedBibleVersion,
  InputColorGroup,
  InputType,
  OverlayChannelNumber,
  OverlayChannelState,
  PhotoTransitionEffect,
  PlaylistItem,
  PptxDeck,
  RecordConfig,
  RemoteCommand,
  RemoteStudioSnapshot,
  ReplayClip,
  SavedGraphicPreset,
  ServiceCueItem,
  ShortcutBinding,
  ShowProfile,
  SongItem,
  SongsDisplayState,
  StingerConfig,
  StreamConnectionState,
  StreamHealthState,
  StreamSlotConfig,
  StudioPreferences,
  StudioPreset,
  TeleprompterDisplayState,
  TelestratorStroke,
  TitleConfig,
  TitleTemplate,
  TransitionType,
  VerticalConfig,
  VerticalPlatform,
  VirtualSetConfig,
} from './types/broadcast';
import {
  VirtualSetPanel,
  reconcileVirtualSetSources,
  saveVirtualSetsToStorage,
  virtualSetEngine,
  type VirtualSetFrameSourceRef,
  type VirtualSetInput,
} from './virtualset';
import { INITIAL_BIBLE_DISPLAY_STATE } from './data/bibleData';
import { INITIAL_SONGS, INITIAL_SONGS_DISPLAY_STATE } from './data/songsData';
import { audioEngine } from './engine/audioEngine';
import { directDiskRecorder } from './engine/desktopRecorderEngine';
import { studioMidiEngine } from './engine/midiEngine';
import { ndiInputReceiver } from './engine/ndiInputReceiver';
import {
  buildCallInviteUrl,
  generateCallRoomId,
  parseCallTargetUrl,
  VideoCallHostSession,
  VideoCallRemoteSession,
} from './engine/videoCallEngine';
import {
  drawBroadcastGuides,
  drawVerticalSafeGuides,
  MediaSourceRegistry,
  renderBibleOverlayToContext,
  renderInputToContext,
  renderOverlaysToContext,
  renderSongsOverlayToContext,
  renderTransitionFrame,
  sampleRawInputPixelHex,
} from './engine/videoCompositor';
import {
  deleteMediaBlob,
  loadImportedBibles,
  rehydrateInputMedia,
  saveImportedBibles,
  saveMediaBlob,
} from './engine/mediaStorage';
import { BroadcastStreamController, startBroadcastStream } from './engine/liveStreamEngine';
import {
  INITIAL_NDI_SRT_STATUS,
  NdiSrtOutputEngine,
  NdiSrtRuntimeStatus,
  OutputSourceChoice,
} from './engine/ndiOutputEngine';
import {
  INITIAL_OMT_STATUS,
  OmtOutputEngine,
  OmtRuntimeStatus,
} from './engine/omtOutputEngine';
import { omtClient } from './renderer/omt/omtClient';
import { OmtWebglRenderer } from './renderer/omt/omtWebglRenderer';
import { OmtAudioWorkletPlayer } from './renderer/omt/omtAudioWorklet';
import {
  attachNativeSubtitleTracks,
  detectNativeVideoAudioTracks,
  extractVideoAudioTrackUrl,
  extractVideoBitmapSubtitleOverlayUrl,
  extractVideoSubtitleTrackCues,
  extractVideoTracksAndSubtitles,
  parseExternalSubtitleFile,
  releaseVideoServerSession,
  setActiveNativeSubtitleTrack,
  SubtitleCue,
  transcodeVideoForSmoothPlayback,
} from './engine/videoSubtitleExtractor';
import { MediaTimeInfo, MonitorDeck } from './components/MonitorDeck';
import { InputRack } from './components/InputRack';
import { AddInputModal, CameraAddOptions } from './components/AddInputModal';
import { DockTab, StudioDock } from './components/StudioDock';
import { TeleprompterModal } from './components/TeleprompterModal';
import { BibleStudioModal } from './components/BibleStudioModal';
import { SongsStudioWindow } from './components/SongsStudioWindow';
import { ServiceRunSheetWindow } from './components/ServiceRunSheetWindow';
import { GTTitleDesignerWindow } from './components/GTTitleDesignerWindow';
import {
  CallMasterControls,
  CallReturnFeedSettings,
  VideoCallManagerWindow,
} from './components/VideoCallManagerWindow';
import { StageMonitorModal } from './components/StageMonitorModal';
import { IntroSplash } from './components/IntroSplash';
import {
  formatResolutionDisplay,
  getFrameRateLabel,
  PRODUCTION_SETUP_DONE_KEY,
  ProductionSetupModal,
} from './components/ProductionSetupModal';
import { ShowProfilesModal } from './components/ShowProfilesModal';
import { DockResizeHandle } from './components/DockResizeHandle';
import {
  DEFAULT_DOCK_LAYOUT,
  DockLayoutState,
  clampNum,
  loadDockLayout,
  saveDockLayout,
} from './utils/dockLayout';
import {
  DesktopCapturePickerModal,
  ExternalOutputModal,
  RecordingSettingsModal,
  StreamSettingsModal,
  StudioSettingsModal,
  StudioSettingsTab,
  VerticalSettingsModal,
} from './components/StudioModals';

const PRESETS_STORAGE_KEY = 'visionmix_studio_presets_v1';
const SHORTCUTS_STORAGE_KEY = 'switchboard_shortcuts_v1';
const STREAM_SLOTS_STORAGE_KEY = 'switchboard_stream_slots_v1';
const RECORD_CONFIG_STORAGE_KEY = 'switchboard_record_config_v1';
const STUDIO_PREFS_STORAGE_KEY = 'switchboard_studio_prefs_v2';
const LEGACY_STUDIO_PREFS_STORAGE_KEY = 'switchboard_studio_prefs_v1';
const BIBLE_STATE_STORAGE_KEY = 'switchboard_bible_state_v1';
const BIBLE_QUEUE_STORAGE_KEY = 'switchboard_bible_queue_v1';
const BIBLE_INPUT_ID = 'inp-bible-live';
const SONGS_LIBRARY_STORAGE_KEY = 'switchboard_songs_library_v1';
const SONGS_STATE_STORAGE_KEY = 'switchboard_songs_state_v1';
const SONGS_QUEUE_STORAGE_KEY = 'switchboard_songs_queue_v1';
const SONGS_INPUT_ID = 'inp-songs-live';
const INPUTS_AUTOSAVE_STORAGE_KEY = 'switchboard_inputs_autosave_v2';
const LEGACY_INPUTS_AUTOSAVE_STORAGE_KEY = 'switchboard_inputs_autosave_v1';
const SERVICE_CUES_STORAGE_KEY = 'switchboard_service_cues_v1';
const GRAPHIC_PRESETS_STORAGE_KEY = 'switchboard_graphic_presets_v1';
const COLOR_GROUPS_STORAGE_KEY = 'switchboard_color_groups_v1';
const QUICK_GFX_INPUT_ID = 'inp-quick-gfx';

const isValidHexColor = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value.trim());

export default function App() {
  const [inputs, setInputs] = useState<BroadcastInput[]>(INITIAL_INPUTS);
  const [inputColorGroups, setInputColorGroups] = useState<InputColorGroup[]>(() => {
    try {
      const raw = localStorage.getItem(COLOR_GROUPS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed
            .filter(
              (g): g is InputColorGroup =>
                Boolean(g) &&
                typeof g === 'object' &&
                typeof (g as InputColorGroup).id === 'string' &&
                (g as InputColorGroup).id.trim().length > 0 &&
                typeof (g as InputColorGroup).caption === 'string' &&
                isValidHexColor((g as InputColorGroup).color)
            )
            .map((g) => ({
              id: g.id,
              caption: g.caption.trim().slice(0, 20) || 'Group',
              color: g.color.trim(),
            }));
          if (valid.length > 0) return valid;
        }
      }
    } catch {
      // ignore corrupted storage
    }
    return INITIAL_INPUT_COLOR_GROUPS;
  });
  const [previewId, setPreviewId] = useState<string>('inp-blank-1');
  const [programId, setProgramId] = useState<string>('inp-blank-2');
  const [selectedInputId, setSelectedInputId] = useState<string>('inp-blank-1');
  const [overlays, setOverlays] = useState<OverlayChannelState[]>(INITIAL_OVERLAYS);

  const [transitionType, setTransitionType] = useState<TransitionType>('fade');
  const [activeTransition, setActiveTransition] = useState<TransitionType | 'auto' | null>(null);
  const [transitionDuration, setTransitionDuration] = useState<number>(500);
  const [tBarValue, setTBarValue] = useState<number>(0);
  const [tBarProgress, setTBarProgress] = useState<number>(0);
  const tBarOriginRef = useRef<'top' | 'bottom'>('top');
  const [autoTransitionProgress, setAutoTransitionProgress] = useState<number>(0);
  const [transitionDriver, setTransitionDriver] = useState<'auto' | 'tbar' | null>(null);
  const [transitionFromId, setTransitionFromId] = useState<string | null>(null);
  const [transitionToId, setTransitionToId] = useState<string | null>(null);

  const [ftbActive, setFtbActive] = useState<boolean>(false);
  const [showGuides, setShowGuides] = useState<boolean>(false);
  const [dockTab, setDockTab] = useState<DockTab>('mixer');
  const [dockOpen, setDockOpen] = useState<boolean>(false);

  // Audio state
  const [masterVolume, setMasterVolume] = useState<number>(1.0);
  const [masterMuted, setMasterMuted] = useState<boolean>(false);
  const [audioMasterSettings, setAudioMasterSettings] = useState<AudioMasterSettings>(
    INITIAL_AUDIO_MASTER_SETTINGS
  );
  const [stingerConfig, setStingerConfig] = useState<StingerConfig>(INITIAL_STINGER_CONFIG);
  const [eyedropperActive, setEyedropperActive] = useState<boolean>(false);
  const [duckingActive, setDuckingActive] = useState<boolean>(false);
  const [limiterReductionDb, setLimiterReductionDb] = useState<number>(0);
  const [channelLevels, setChannelLevels] = useState<Record<string, number>>({});
  const [masterLevels, setMasterLevels] = useState<{ left: number; right: number }>({
    left: 0,
    right: 0,
  });
  const [busLevels, setBusLevels] = useState<Record<AudioBusId, number>>({
    A: 0,
    B: 0,
    C: 0,
    D: 0,
  });

  // Transport: Stream / Record / External
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [mainStreamState, setMainStreamState] = useState<StreamConnectionState>('idle');
  const [mainStreamMessage, setMainStreamMessage] = useState<string>('');
  const [slotStreamStates, setSlotStreamStates] = useState<Record<string, StreamConnectionState>>({});
  const [slotStreamHealth, setSlotStreamHealth] = useState<Record<string, StreamHealthState>>({});
  const slotErrorResetTimersRef = useRef<Map<string, number>>(new Map());
  const [streamSeconds, setStreamSeconds] = useState<number>(0);
  const [isExternalOpen, setIsExternalOpen] = useState<boolean>(false);
  const [isExternalFullscreen, setIsExternalFullscreen] = useState<boolean>(false);

  const cancelSlotErrorReset = useCallback((slotId: string) => {
    const existing = slotErrorResetTimersRef.current.get(slotId);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      slotErrorResetTimersRef.current.delete(slotId);
    }
  }, []);

  const clearAllSlotErrorResets = useCallback(() => {
    slotErrorResetTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    slotErrorResetTimersRef.current.clear();
  }, []);

  const scheduleSlotErrorReset = useCallback(
    (slotId: string, delayMs = 4000) => {
      cancelSlotErrorReset(slotId);
      const timerId = window.setTimeout(() => {
        slotErrorResetTimersRef.current.delete(slotId);
        if (mainStreamCtrlsRef.current.has(slotId)) return;
        setSlotStreamStates((prev) => {
          if (prev[slotId] !== 'error') return prev;
          const next = { ...prev };
          delete next[slotId];
          return next;
        });
        setSlotStreamHealth((prev) => {
          if (prev[slotId] !== 'error') return prev;
          const next = { ...prev };
          delete next[slotId];
          return next;
        });
        setMainStreamState((prev) =>
          mainStreamCtrlsRef.current.size === 0 && prev === 'error' ? 'idle' : prev
        );
      }, delayMs);
      slotErrorResetTimersRef.current.set(slotId, timerId);
    },
    [cancelSlotErrorReset]
  );

  useEffect(() => {
    return () => {
      slotErrorResetTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      slotErrorResetTimersRef.current.clear();
    };
  }, []);

  // Desktop / Hardware Device State
  const [desktopDisplays, setDesktopDisplays] = useState<DesktopDisplayInfo[]>([]);
  const [audioOutputDevices, setAudioOutputDevices] = useState<
    Array<{ deviceId: string; label: string }>
  >([]);
  const [freeDiskBytes, setFreeDiskBytes] = useState<number | null>(null);
  const [desktopCapturePicker, setDesktopCapturePicker] = useState<{
    open: boolean;
    sources: DesktopCaptureSource[];
    inputNumber?: number;
  }>({ open: false, sources: [] });

  const activeStreamCount = useMemo(
    () => Object.values(slotStreamStates).filter((s) => s === 'live').length,
    [slotStreamStates]
  );

  // Modals & Views
  const [addModalOpen, setAddModalOpen] = useState<boolean>(false);
  const [addInputWindowMinimized, setAddInputWindowMinimized] = useState<boolean>(false);
  const [settingsWindowMinimized, setSettingsWindowMinimized] = useState<boolean>(false);
  const [titleDesignerWindow, setTitleDesignerWindow] = useState<{ open: boolean; minimized: boolean }>({
    open: false,
    minimized: false,
  });
  const [verticalSettingsOpen, setVerticalSettingsOpen] = useState<boolean>(false);
  const [streamSettingsOpen, setStreamSettingsOpen] = useState<boolean>(false);
  const [recordSettingsOpen, setRecordSettingsOpen] = useState<boolean>(false);
  const [bibleWindow, setBibleWindow] = useState<{ open: boolean; minimized: boolean }>({
    open: false,
    minimized: false,
  });
  const [songsWindow, setSongsWindow] = useState<{ open: boolean; minimized: boolean }>({
    open: false,
    minimized: false,
  });
  const [runSheetWindow, setRunSheetWindow] = useState<{ open: boolean; minimized: boolean }>({
    open: false,
    minimized: false,
  });
  const [teleprompterWindow, setTeleprompterWindow] = useState<{ open: boolean; minimized: boolean }>({
    open: false,
    minimized: false,
  });
  const [videoCallsWindow, setVideoCallsWindow] = useState<{ open: boolean; minimized: boolean }>({
    open: false,
    minimized: false,
  });
  const [stageMonitorOpen, setStageMonitorOpen] = useState<boolean>(false);
  const [showIntro, setShowIntro] = useState<boolean>(true);
  const [productionSetupModal, setProductionSetupModal] = useState<{
    open: boolean;
    isFirstRun: boolean;
  }>({ open: false, isFirstRun: false });
  const [showProfilesOpen, setShowProfilesOpen] = useState<boolean>(false);
  const [dockLayout, setDockLayout] = useState<DockLayoutState>(() => loadDockLayout());
  const [studioDockResizing, setStudioDockResizing] = useState<boolean>(false);
  const monitorDeckMeasureRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    saveDockLayout(dockLayout);
  }, [dockLayout]);
  const updateDockLayout = useCallback((updater: (prev: DockLayoutState) => DockLayoutState) => {
    setDockLayout(updater);
  }, []);
  const [focusedFloatingWindow, setFocusedFloatingWindow] = useState<
    'bible' | 'songs' | 'runsheet' | 'teleprompter' | 'title' | 'videocalls' | 'addinput' | 'settings'
  >('bible');
  const [settingsModal, setSettingsModal] = useState<{
    open: boolean;
    tab: StudioSettingsTab;
  }>({ open: false, tab: 'display' });
  const [remoteClientsCount, setRemoteClientsCount] = useState<number>(0);

  // Collaborative Broadcast Telestrator State (Draw-on-Preview + /telestrator Browser Control)
  const [telestratorStrokes, setTelestratorStrokes] = useState<TelestratorStroke[]>([]);
  const [telestratorCanRedo, setTelestratorCanRedo] = useState<boolean>(false);
  const [telestratorClientCount, setTelestratorClientCount] = useState<number>(0);
  const [telestratorDrawMode, setTelestratorDrawMode] = useState<boolean>(false);
  const telestratorWsRef = useRef<WebSocket | null>(null);
  const telestratorFrameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const telestratorLocalRedoRef = useRef<TelestratorStroke[]>([]);
  const telestratorStrokesRef = useRef<TelestratorStroke[]>(telestratorStrokes);
  telestratorStrokesRef.current = telestratorStrokes;

  const [serviceCues, setServiceCues] = useState<ServiceCueItem[]>(() => {
    try {
      const raw = localStorage.getItem(SERVICE_CUES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ServiceCueItem[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore invalid storage
    }
    return [];
  });
  const [activeCueIndex, setActiveCueIndex] = useState<number>(-1);

  const [graphicPresets, setGraphicPresets] = useState<SavedGraphicPreset[]>(() => {
    try {
      const raw = localStorage.getItem(GRAPHIC_PRESETS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedGraphicPreset[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore invalid storage
    }
    return INITIAL_GRAPHIC_PRESETS;
  });

  const [studioPreferences, setStudioPreferences] = useState<StudioPreferences>(() => {
    try {
      const raw = localStorage.getItem(STUDIO_PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StudioPreferences>;
        return { ...INITIAL_STUDIO_PREFERENCES, ...parsed };
      }
      const legacyRaw = localStorage.getItem(LEGACY_STUDIO_PREFS_STORAGE_KEY);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw) as Partial<StudioPreferences>;
        return { ...INITIAL_STUDIO_PREFERENCES, ...parsed, theme: INITIAL_STUDIO_PREFERENCES.theme };
      }
    } catch {
      // ignore invalid storage
    }
    return INITIAL_STUDIO_PREFERENCES;
  });

  const [importedBibles, setImportedBibles] = useState<ImportedBibleVersion[]>([]);

  // Rehydrate imported offline Bibles from IndexedDB on mount
  useEffect(() => {
    let active = true;
    const knownCodes = new Set([
      'KJV', 'NKJV', 'ESV', 'NLT', 'NASB', 'AMP', 'MSG', 'BSB', 'NET', 'WEB', 'ASV', 'RSV', 'GNT', 'CJB', 'YLT', 'RV1960', 'TPT',
    ]);
    void loadImportedBibles<ImportedBibleVersion>().then((stored) => {
      if (active && stored.length > 0) {
        let changed = false;
        const normalized = stored.map((b) => {
          if (b.code.length > 2 && b.code.endsWith('DB')) {
            const stripped = b.code.slice(0, -2);
            if (knownCodes.has(stripped)) {
              changed = true;
              return { ...b, code: stripped };
            }
          }
          return b;
        });
        setImportedBibles(normalized);
        if (changed) {
          void saveImportedBibles(normalized);
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const [bibleState, setBibleState] = useState<BibleDisplayState>(() => {
    try {
      const raw = localStorage.getItem(BIBLE_STATE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const p = parsed as Partial<BibleDisplayState>;
          const knownCodes = new Set([
            'KJV', 'NKJV', 'ESV', 'NLT', 'NASB', 'AMP', 'MSG', 'BSB', 'NET', 'WEB', 'ASV', 'RSV', 'GNT', 'CJB', 'YLT', 'RV1960', 'TPT',
          ]);
          const fixVer = (v?: string) => {
            if (v && v.length > 2 && v.endsWith('DB') && knownCodes.has(v.slice(0, -2))) {
              return v.slice(0, -2);
            }
            return v;
          };
          const nextVer = fixVer(p.version);
          const nextScripture = p.scripture
            ? { ...p.scripture, version: fixVer(p.scripture.version) || p.scripture.version }
            : p.scripture;
          return {
            ...INITIAL_BIBLE_DISPLAY_STATE,
            ...p,
            version: nextVer || INITIAL_BIBLE_DISPLAY_STATE.version,
            scripture: nextScripture ?? null,
            active: false,
          };
        }
      }
    } catch {
      // ignore invalid storage
    }
    return INITIAL_BIBLE_DISPLAY_STATE;
  });

  const [savedScriptures, setSavedScriptures] = useState<BibleScriptureItem[]>(() => {
    try {
      const raw = localStorage.getItem(BIBLE_QUEUE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as BibleScriptureItem[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore invalid storage
    }
    return [];
  });

  const [songsLibrary, setSongsLibrary] = useState<SongItem[]>(() => {
    try {
      const raw = localStorage.getItem(SONGS_LIBRARY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SongItem[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore invalid storage
    }
    return INITIAL_SONGS;
  });

  const [queuedSongIds, setQueuedSongIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(SONGS_QUEUE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore invalid storage
    }
    return [];
  });

  const [songsState, setSongsState] = useState<SongsDisplayState>(() => {
    try {
      const raw = localStorage.getItem(SONGS_STATE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SongsDisplayState>;
        return {
          ...INITIAL_SONGS_DISPLAY_STATE,
          ...parsed,
          active: false,
        };
      }
    } catch {
      // ignore invalid storage
    }
    return INITIAL_SONGS_DISPLAY_STATE;
  });

  const [shortcuts, setShortcuts] = useState<ShortcutBinding[]>(() => {
    try {
      const raw = localStorage.getItem(SHORTCUTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ShortcutBinding[];
        if (Array.isArray(parsed)) {
          const existingIds = new Set(parsed.map((s) => s.id));
          const merged = [
            ...parsed,
            ...INITIAL_SHORTCUTS.filter((def) => !existingIds.has(def.id)),
          ];
          return merged;
        }
      }
    } catch {
      // ignore invalid storage
    }
    return INITIAL_SHORTCUTS;
  });

  // Production & System Clock Timers
  const [productionSeconds, setProductionSeconds] = useState<number>(0);
  const [isProductionRunning, setIsProductionRunning] = useState<boolean>(false);
  const [systemTimeStr, setSystemTimeStr] = useState<string>(() =>
    new Date().toLocaleTimeString([], {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  );

  // Vertical (Aitum 9:16) State
  const [verticalConfig, setVerticalConfig] = useState<VerticalConfig>(INITIAL_VERTICAL_CONFIG);
  const [isVerticalStreaming, setIsVerticalStreaming] = useState<boolean>(false);
  const [verticalStreamState, setVerticalStreamState] = useState<StreamConnectionState>('idle');
  const [verticalStreamMessage, setVerticalStreamMessage] = useState<string>('');
  const [verticalStreamSeconds, setVerticalStreamSeconds] = useState<number>(0);
  const [isVerticalRecording, setIsVerticalRecording] = useState<boolean>(false);
  const [verticalRecordingSeconds, setVerticalRecordingSeconds] = useState<number>(0);
  const [verticalBacktrackCount, setVerticalBacktrackCount] = useState<number>(0);
  const [mediaTimes, setMediaTimes] = useState<Record<string, MediaTimeInfo>>({});

  // Stream (4 configurable slots), Record, Presets, Replay
  const [streamSlots, setStreamSlots] = useState<StreamSlotConfig[]>(() => {
    try {
      const raw = localStorage.getItem(STREAM_SLOTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StreamSlotConfig[];
        if (Array.isArray(parsed) && parsed.length === 4) {
          return parsed;
        }
      }
    } catch {
      // ignore invalid storage
    }
    return INITIAL_STREAM_SLOTS;
  });
  const [activeStreamSlotId, setActiveStreamSlotId] = useState<string>(
    () => INITIAL_STREAM_SLOTS[0].id
  );
  const streamConfig = useMemo<StreamSlotConfig>(
    () => streamSlots.find((s) => s.id === activeStreamSlotId) || streamSlots[0],
    [streamSlots, activeStreamSlotId]
  );
  const [recordConfig, setRecordConfig] = useState<RecordConfig>(() => {
    try {
      const raw = localStorage.getItem(RECORD_CONFIG_STORAGE_KEY);
      if (raw) {
        return { ...INITIAL_RECORD_CONFIG, ...(JSON.parse(raw) as Partial<RecordConfig>) };
      }
    } catch {
      // ignore invalid storage
    }
    return INITIAL_RECORD_CONFIG;
  });
  const [presets, setPresets] = useState<StudioPreset[]>(() => {
    try {
      const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as StudioPreset[]) : [];
    } catch {
      return [];
    }
  });
  const [replayClips, setReplayClips] = useState<ReplayClip[]>([]);
  const [bufferFrameCount, setBufferFrameCount] = useState<number>(0);
  const [activeReplay, setActiveReplay] = useState<{
    clip: ReplayClip;
    speed: number;
    startedAt: number;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const handleUpdateStreamSlot = useCallback(
    (slotId: string, updated: StreamSlotConfig) => {
      setStreamSlots((prev) => prev.map((s) => (s.id === slotId ? updated : s)));
    },
    []
  );

  const handleSaveStreamSettings = useCallback(() => {
    try {
      localStorage.setItem(STREAM_SLOTS_STORAGE_KEY, JSON.stringify(streamSlots));
    } catch {
      // ignore storage quota errors
    }
    showToast(`Stream settings saved (${streamConfig.destinationName})`);
  }, [streamSlots, streamConfig.destinationName, showToast]);

  const handleSaveRecordSettings = useCallback(() => {
    try {
      localStorage.setItem(RECORD_CONFIG_STORAGE_KEY, JSON.stringify(recordConfig));
    } catch {
      // ignore storage quota errors
    }
    showToast(
      `Recording settings saved (${recordConfig.format.toUpperCase()} · ${recordConfig.resolution})`
    );
  }, [recordConfig, showToast]);

  const handleSaveMainSettings = useCallback(() => {
    try {
      localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(shortcuts));
      localStorage.setItem(STUDIO_PREFS_STORAGE_KEY, JSON.stringify(studioPreferences));
      localStorage.setItem(RECORD_CONFIG_STORAGE_KEY, JSON.stringify(recordConfig));
    } catch {
      // ignore storage quota errors
    }
    showToast('Studio settings saved');
  }, [shortcuts, studioPreferences, recordConfig, showToast]);

  const handleExportSettingsJson = useCallback(() => {
    const payload = {
      exportedAt: new Date().toISOString(),
      studioPreferences,
      audioMasterSettings,
      recordConfig,
      verticalConfig,
      shortcuts,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `switchboard-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported studio settings JSON');
  }, [studioPreferences, audioMasterSettings, recordConfig, verticalConfig, shortcuts, showToast]);

  const handleImportSettingsJson = useCallback(
    (jsonText: string) => {
      try {
        const parsed = JSON.parse(jsonText) as {
          studioPreferences?: Partial<StudioPreferences>;
          audioMasterSettings?: Partial<AudioMasterSettings>;
          recordConfig?: Partial<RecordConfig>;
          verticalConfig?: Partial<VerticalConfig>;
          shortcuts?: ShortcutBinding[];
        };
        if (parsed.studioPreferences) {
          const nextPrefs = { ...INITIAL_STUDIO_PREFERENCES, ...parsed.studioPreferences };
          setStudioPreferences(nextPrefs);
          localStorage.setItem(STUDIO_PREFS_STORAGE_KEY, JSON.stringify(nextPrefs));
        }
        if (parsed.audioMasterSettings) {
          setAudioMasterSettings((prev) => ({ ...prev, ...parsed.audioMasterSettings }));
        }
        if (parsed.recordConfig) {
          setRecordConfig((prev) => ({ ...prev, ...parsed.recordConfig }));
        }
        if (parsed.verticalConfig) {
          setVerticalConfig((prev) => ({ ...prev, ...parsed.verticalConfig }));
        }
        if (Array.isArray(parsed.shortcuts) && parsed.shortcuts.length > 0) {
          setShortcuts(parsed.shortcuts);
        }
        showToast('Imported studio settings');
      } catch {
        showToast('Invalid settings JSON file');
      }
    },
    [showToast]
  );

  const handleResetStudioPreferences = useCallback(() => {
    setStudioPreferences(INITIAL_STUDIO_PREFERENCES);
    try {
      localStorage.removeItem(STUDIO_PREFS_STORAGE_KEY);
    } catch {
      // ignore
    }
    showToast('Settings reset to defaults');
  }, [showToast]);

  // Canvas & Media Refs
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const programCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const verticalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const externalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const thumbCanvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const mvCanvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const vsPreviewCanvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const vsViewThumbsRef = useRef<Map<string, Map<string, HTMLCanvasElement>>>(new Map());
  const [activeVirtualSetId, setActiveVirtualSetId] = useState<string | null>(null);

  const registryRef = useRef<MediaSourceRegistry>({
    images: new Map(),
    videos: new Map(),
    streams: new Map(),
    omtCanvases: new Map(),
    subtitles: new Map(),
    subtitleOverlays: new Map(),
  });
  const omtRenderersRef = useRef<Map<string, OmtWebglRenderer>>(new Map());
  const omtAudioPlayersRef = useRef<Map<string, OmtAudioWorkletPlayer>>(new Map());
  const omtFrameUnsubRef = useRef<Map<string, () => void>>(new Map());
  const omtAudioUnsubRef = useRef<Map<string, () => void>>(new Map());
  const audiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const ndiEngineRef = useRef<NdiSrtOutputEngine | null>(null);
  const omtEngineRef = useRef<OmtOutputEngine | null>(null);
  const ndiMultiViewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [ndiSrtStatus, setNdiSrtStatus] = useState<NdiSrtRuntimeStatus>(INITIAL_NDI_SRT_STATUS);
  const [omtStatus, setOmtStatus] = useState<OmtRuntimeStatus>(INITIAL_OMT_STATUS);

  const replayBufferRef = useRef<HTMLCanvasElement[]>([]);
  const lastReplaySnapRef = useRef<number>(0);
  const verticalBufferRef = useRef<HTMLCanvasElement[]>([]);
  const lastVerticalSnapRef = useRef<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordDirectoryHandleRef = useRef<FileSystemDirectoryHandle | null>(null);
  const recordMirrorRafRef = useRef<number | null>(null);
  const verticalRecorderRef = useRef<MediaRecorder | null>(null);
  const verticalChunksRef = useRef<Blob[]>([]);
  const autoAnimRef = useRef<number | null>(null);
  const mainStreamCtrlRef = useRef<BroadcastStreamController | null>(null);
  const mainStreamCtrlsRef = useRef<Map<string, BroadcastStreamController>>(new Map());
  const directRecordingActiveRef = useRef<boolean>(false);
  const directRecordStreamRef = useRef<MediaStream | null>(null);
  const alertCooldownRef = useRef<Record<string, number>>({});
  const silenceStartRef = useRef<number | null>(null);
  const lastPreviewRenderRef = useRef<number>(0);
  const verticalStreamCtrlRef = useRef<BroadcastStreamController | null>(null);
  const ftbOpacityRef = useRef<number>(0);
  const bibleOpacityRef = useRef<number>(0);
  const songsOpacityRef = useRef<number>(0);
  const bibleChapterCacheRef = useRef<Map<string, { verse: number; text: string }[]>>(new Map());
  const remoteWsRef = useRef<WebSocket | null>(null);

  const subtitleTracksMapRef = useRef<Map<string, Map<string, SubtitleCue[]>>>(new Map());
  const videoFilesRef = useRef<Map<string, { blob: Blob; filename?: string }>>(new Map());
  const extractedAudioUrlsRef = useRef<Map<string, Map<number, string>>>(new Map());
  const extractedSubOverlayUrlsRef = useRef<Map<string, Map<string, string>>>(new Map());
  const nativeSubCleanupRef = useRef<Map<string, () => void>>(new Map());
  const videoAltAudioRef = useRef<
    Map<string, { audio: HTMLAudioElement; cleanup: () => void }>
  >(new Map());
  const videoSubOverlayRef = useRef<
    Map<string, { video: HTMLVideoElement; cleanup: () => void }>
  >(new Map());

  const detachVideoAltAudio = useCallback((inputId: string) => {
    const existing = videoAltAudioRef.current.get(inputId);
    if (!existing) return;
    try {
      existing.cleanup();
      existing.audio.pause();
      existing.audio.src = '';
    } catch {
      // ignore
    }
    videoAltAudioRef.current.delete(inputId);
  }, []);

  const detachVideoSubOverlay = useCallback((inputId: string) => {
    const existing = videoSubOverlayRef.current.get(inputId);
    if (existing) {
      try {
        existing.cleanup();
        existing.video.pause();
        existing.video.src = '';
      } catch {
        // ignore
      }
      videoSubOverlayRef.current.delete(inputId);
    }
    registryRef.current.subtitleOverlays?.delete(inputId);
  }, []);

  const attachSyncedBitmapSubtitleOverlay = useCallback(
    (inputId: string, vid: HTMLVideoElement, overlayUrl: string) => {
      detachVideoSubOverlay(inputId);
      const ovl = document.createElement('video');
      ovl.src = overlayUrl;
      ovl.muted = true;
      ovl.playsInline = true;
      ovl.preload = 'auto';
      ovl.loop = vid.loop;
      ovl.playbackRate = vid.playbackRate || 1;
      ovl.crossOrigin = 'anonymous';

      const syncTime = () => {
        if (Number.isFinite(vid.currentTime)) {
          try {
            ovl.currentTime = vid.currentTime;
          } catch {
            // ignore until metadata loads
          }
        }
      };
      const onPlay = () => {
        ovl.loop = vid.loop;
        syncTime();
        ovl.play().catch(() => {});
      };
      const onPause = () => {
        ovl.pause();
      };
      const onSeeked = () => {
        syncTime();
      };
      const onRateChange = () => {
        ovl.playbackRate = vid.playbackRate || 1;
      };
      const onTimeUpdate = () => {
        if (!vid.paused && ovl.readyState >= 2) {
          if (Math.abs(ovl.currentTime - vid.currentTime) > 0.25) {
            syncTime();
          }
          if (ovl.paused) {
            ovl.play().catch(() => {});
          }
        }
      };

      vid.addEventListener('play', onPlay);
      vid.addEventListener('pause', onPause);
      vid.addEventListener('ended', onPause);
      vid.addEventListener('seeked', onSeeked);
      vid.addEventListener('ratechange', onRateChange);
      vid.addEventListener('timeupdate', onTimeUpdate);
      ovl.addEventListener(
        'loadedmetadata',
        () => {
          syncTime();
          if (!vid.paused) {
            ovl.play().catch(() => {});
          }
        },
        { once: true }
      );

      videoSubOverlayRef.current.set(inputId, {
        video: ovl,
        cleanup: () => {
          vid.removeEventListener('play', onPlay);
          vid.removeEventListener('pause', onPause);
          vid.removeEventListener('ended', onPause);
          vid.removeEventListener('seeked', onSeeked);
          vid.removeEventListener('ratechange', onRateChange);
          vid.removeEventListener('timeupdate', onTimeUpdate);
        },
      });
      registryRef.current.subtitleOverlays?.set(inputId, ovl);
      if (!vid.paused) {
        syncTime();
        ovl.play().catch(() => {});
      }
    },
    [detachVideoSubOverlay]
  );

  const attachSyncedAltAudio = useCallback(
    (
      inputId: string,
      vid: HTMLVideoElement,
      audioUrl: string,
      trackIndex: number,
      trackLabel: string,
      silent = false
    ) => {
      detachVideoAltAudio(inputId);
      const altAudio = new Audio(audioUrl);
      altAudio.crossOrigin = 'anonymous';
      altAudio.preload = 'auto';
      altAudio.loop = vid.loop;
      altAudio.playbackRate = vid.playbackRate || 1;

      const syncTime = () => {
        if (Number.isFinite(vid.currentTime)) {
          try {
            altAudio.currentTime = vid.currentTime;
          } catch {
            // ignore until metadata loads
          }
        }
      };
      const onPlay = () => {
        altAudio.loop = vid.loop;
        syncTime();
        altAudio.play().catch(() => {});
      };
      const onPause = () => {
        altAudio.pause();
      };
      const onSeeked = () => {
        syncTime();
      };
      const onRateChange = () => {
        altAudio.playbackRate = vid.playbackRate || 1;
      };
      const onTimeUpdate = () => {
        if (!vid.paused && altAudio.readyState >= 2) {
          if (Math.abs(altAudio.currentTime - vid.currentTime) > 0.15) {
            syncTime();
          }
          if (altAudio.paused) {
            altAudio.play().catch(() => {});
          }
        }
      };

      vid.addEventListener('play', onPlay);
      vid.addEventListener('pause', onPause);
      vid.addEventListener('ended', onPause);
      vid.addEventListener('seeked', onSeeked);
      vid.addEventListener('ratechange', onRateChange);
      vid.addEventListener('timeupdate', onTimeUpdate);
      altAudio.addEventListener(
        'loadedmetadata',
        () => {
          syncTime();
          if (!vid.paused) {
            altAudio.play().catch(() => {});
          }
        },
        { once: true }
      );

      videoAltAudioRef.current.set(inputId, {
        audio: altAudio,
        cleanup: () => {
          vid.removeEventListener('play', onPlay);
          vid.removeEventListener('pause', onPause);
          vid.removeEventListener('ended', onPause);
          vid.removeEventListener('seeked', onSeeked);
          vid.removeEventListener('ratechange', onRateChange);
          vid.removeEventListener('timeupdate', onTimeUpdate);
        },
      });

      vid.muted = true;
      audioEngine.attachMediaElement(inputId, altAudio);
      if (!vid.paused) {
        syncTime();
        altAudio.play().catch(() => {});
      }

      setInputs((prev) =>
        prev.map((inp) =>
          inp.id === inputId
            ? {
                ...inp,
                activeAudioTrackIndex: trackIndex,
                hasAudio: true,
                audio: { ...inp.audio, muted: false },
              }
            : inp
        )
      );
      if (!silent) {
        showToast(`Audio: ${trackLabel}`);
      }
    },
    [detachVideoAltAudio, showToast]
  );

  const renderAndAttachVideoAudioTrack = useCallback(
    async (
      inputId: string,
      vid: HTMLVideoElement,
      trackIndex: number,
      trackLabel: string,
      fallbackName: string,
      silent = false
    ): Promise<boolean> => {
      let cachedMap = extractedAudioUrlsRef.current.get(inputId);
      if (!cachedMap) {
        cachedMap = new Map<number, string>();
        extractedAudioUrlsRef.current.set(inputId, cachedMap);
      }

      let audioUrl = cachedMap.get(trackIndex) || null;
      if (!audioUrl) {
        setInputs((prev) =>
          prev.map((inp) => (inp.id === inputId ? { ...inp, audioTrackLoading: true } : inp))
        );
        try {
          let fileEntry = videoFilesRef.current.get(inputId);
          if (!fileEntry && vid.src.startsWith('blob:')) {
            const resp = await fetch(vid.src);
            if (resp.ok) {
              const blob = await resp.blob();
              fileEntry = { blob, filename: `${fallbackName}.mp4` };
              videoFilesRef.current.set(inputId, fileEntry);
            }
          }
          if (fileEntry) {
            audioUrl = await extractVideoAudioTrackUrl(
              fileEntry.blob,
              trackIndex,
              fileEntry.filename
            );
            if (audioUrl) {
              cachedMap.set(trackIndex, audioUrl);
            }
          }
        } finally {
          setInputs((prev) =>
            prev.map((inp) => (inp.id === inputId ? { ...inp, audioTrackLoading: false } : inp))
          );
        }
      }

      if (!audioUrl) {
        if (!silent) showToast(`Unable to render ${trackLabel}`);
        return false;
      }

      if (registryRef.current.videos.get(inputId) !== vid) {
        return false;
      }
      attachSyncedAltAudio(inputId, vid, audioUrl, trackIndex, trackLabel, silent);
      return true;
    },
    [attachSyncedAltAudio, showToast]
  );

  const renderAndAttachBitmapSubtitle = useCallback(
    async (
      inputId: string,
      vid: HTMLVideoElement,
      trackId: string,
      streamIndex: number,
      trackLabel: string,
      fallbackName: string,
      silent = false
    ): Promise<boolean> => {
      let cachedMap = extractedSubOverlayUrlsRef.current.get(inputId);
      if (!cachedMap) {
        cachedMap = new Map<string, string>();
        extractedSubOverlayUrlsRef.current.set(inputId, cachedMap);
      }

      let overlayUrl = cachedMap.get(trackId) || null;
      if (!overlayUrl) {
        setInputs((prev) =>
          prev.map((inp) => (inp.id === inputId ? { ...inp, subtitleTrackLoading: true } : inp))
        );
        try {
          let fileEntry = videoFilesRef.current.get(inputId);
          if (!fileEntry && vid.src.startsWith('blob:')) {
            const resp = await fetch(vid.src);
            if (resp.ok) {
              const blob = await resp.blob();
              fileEntry = { blob, filename: `${fallbackName}.mkv` };
              videoFilesRef.current.set(inputId, fileEntry);
            }
          }
          if (fileEntry) {
            overlayUrl = await extractVideoBitmapSubtitleOverlayUrl(
              fileEntry.blob,
              streamIndex,
              fileEntry.filename
            );
            if (overlayUrl) {
              cachedMap.set(trackId, overlayUrl);
            }
          }
        } finally {
          setInputs((prev) =>
            prev.map((inp) => (inp.id === inputId ? { ...inp, subtitleTrackLoading: false } : inp))
          );
        }
      }

      if (!overlayUrl) {
        if (!silent) showToast(`Unable to render bitmap subtitles: ${trackLabel}`);
        return false;
      }

      if (registryRef.current.videos.get(inputId) !== vid) {
        return false;
      }
      registryRef.current.subtitles?.delete(inputId);
      setActiveNativeSubtitleTrack(vid, null);
      attachSyncedBitmapSubtitleOverlay(inputId, vid, overlayUrl);
      if (!silent) {
        showToast(`Subtitles: ${trackLabel}`);
      }
      return true;
    },
    [attachSyncedBitmapSubtitleOverlay, showToast]
  );

  const attachVideoSubtitles = useCallback(
    (
      inputId: string,
      vid: HTMLVideoElement,
      mediaBlob?: Blob,
      filename?: string,
      silent = false
    ) => {
      nativeSubCleanupRef.current.get(inputId)?.();
      vid.disableRemotePlayback = true;
      const cleanupNative = attachNativeSubtitleTracks(vid, (nativeTracks) => {
        setInputs((prev) =>
          prev.map((c) => {
            if (c.id !== inputId) return c;
            const existingTracks = c.subtitleTracks ?? c.englishSubtitleTracks ?? [];
            if (existingTracks.length > 0 && !existingTracks[0]?.id.startsWith('native-')) {
              return c;
            }
            const primary = nativeTracks[0];
            return {
              ...c,
              englishSubtitleTrack: c.englishSubtitleTrack || primary?.label,
              subtitleTracks: nativeTracks,
              englishSubtitleTracks: nativeTracks,
              activeSubtitleTrackId:
                c.activeSubtitleTrackId !== undefined
                  ? c.activeSubtitleTrackId
                  : primary?.id ?? null,
              subtitlesEnabled: c.subtitlesEnabled ?? true,
            };
          })
        );
      });

      const triggerSmoothTranscode = (reason: string) => {
        if (
          !mediaBlob ||
          vid.dataset.smoothOptimized === 'pending' ||
          vid.dataset.smoothOptimized === 'done' ||
          vid.dataset.smoothOptimized === 'failed'
        ) {
          return;
        }
        vid.dataset.smoothOptimized = 'pending';
        if (!silent) {
          showToast(`Optimizing ${reason} for smooth playback…`);
        }
        void transcodeVideoForSmoothPlayback(mediaBlob, filename, (pct) => {
          setInputs((prev) =>
            prev.map((c) =>
              c.id === inputId ? { ...c, subtitleTrackLoading: true, subtitleScanProgress: pct } : c
            )
          );
        })
          .then((streamUrl) => {
            if (!streamUrl || registryRef.current.videos.get(inputId) !== vid) {
              vid.dataset.smoothOptimized = 'failed';
              return;
            }
            vid.dataset.smoothOptimized = 'done';
            const resumeTime = Number.isFinite(vid.currentTime) ? vid.currentTime : 0;
            const shouldPlay = !vid.paused;
            detachVideoAltAudio(inputId);
            vid.muted = false;
            vid.src = streamUrl;
            vid.load();
            const onReady = () => {
              if (resumeTime > 0.25 && Number.isFinite(vid.duration) && resumeTime < vid.duration) {
                try {
                  vid.currentTime = resumeTime;
                } catch {
                  // ignore seek before ready
                }
              }
              if (shouldPlay) {
                vid.play().catch(() => {});
              }
            };
            vid.addEventListener('loadedmetadata', onReady, { once: true });
            audioEngine.attachMediaElement(inputId, vid);
            showToast('Smooth H.264 / AAC playback ready');
          })
          .catch(() => {
            vid.dataset.smoothOptimized = 'failed';
          })
          .finally(() => {
            setInputs((prev) =>
              prev.map((c) =>
                c.id === inputId
                  ? { ...c, subtitleTrackLoading: false, subtitleScanProgress: undefined }
                  : c
              )
            );
          });
      };

      const onVideoError = () => {
        if (mediaBlob) {
          triggerSmoothTranscode('incompatible codec');
        }
      };

      let stallTimer: number | null = null;
      const clearStallTimer = () => {
        if (stallTimer !== null) {
          window.clearTimeout(stallTimer);
          stallTimer = null;
        }
      };
      const onVideoWaiting = () => {
        clearStallTimer();
        if (vid.paused || vid.ended) return;
        stallTimer = window.setTimeout(() => {
          if (registryRef.current.videos.get(inputId) !== vid || vid.paused || vid.ended) return;
          if (vid.readyState < 3 && Number.isFinite(vid.currentTime)) {
            try {
              vid.currentTime = vid.currentTime + 0.04;
            } catch {
              // ignore
            }
          }
        }, 1600);
      };

      let dropWatchTimer: number | null = null;
      const startPlaybackQualityWatch = () => {
        if (dropWatchTimer !== null || !mediaBlob || vid.dataset.smoothOptimized) return;
        dropWatchTimer = window.setTimeout(() => {
          dropWatchTimer = null;
          if (
            registryRef.current.videos.get(inputId) !== vid ||
            vid.paused ||
            vid.dataset.smoothOptimized
          ) {
            return;
          }
          if (vid.videoWidth === 0 && vid.currentTime > 0.4) {
            triggerSmoothTranscode('video codec');
            return;
          }
          if (typeof vid.getVideoPlaybackQuality === 'function') {
            const q = vid.getVideoPlaybackQuality();
            if (q.totalVideoFrames >= 45 && q.droppedVideoFrames >= 20) {
              const dropRatio = q.droppedVideoFrames / Math.max(1, q.totalVideoFrames);
              if (dropRatio >= 0.35) {
                triggerSmoothTranscode('heavy video codec');
              }
            }
          }
        }, 3500);
      };

      vid.addEventListener('error', onVideoError);
      vid.addEventListener('waiting', onVideoWaiting);
      vid.addEventListener('stalled', onVideoWaiting);
      vid.addEventListener('playing', clearStallTimer);
      vid.addEventListener('playing', startPlaybackQualityWatch);
      vid.addEventListener('pause', clearStallTimer);

      nativeSubCleanupRef.current.set(inputId, () => {
        cleanupNative();
        clearStallTimer();
        if (dropWatchTimer !== null) window.clearTimeout(dropWatchTimer);
        vid.removeEventListener('error', onVideoError);
        vid.removeEventListener('waiting', onVideoWaiting);
        vid.removeEventListener('stalled', onVideoWaiting);
        vid.removeEventListener('playing', clearStallTimer);
        vid.removeEventListener('playing', startPlaybackQualityWatch);
        vid.removeEventListener('pause', clearStallTimer);
      });

      const inspectNativeAudio = () => {
        const nativeAudio = detectNativeVideoAudioTracks(vid);
        if (nativeAudio.length === 0) return;
        setInputs((prev) =>
          prev.map((c) =>
            c.id === inputId && (!c.audioTracks || c.audioTracks.length === 0)
              ? {
                  ...c,
                  audioTracks: nativeAudio,
                  activeAudioTrackIndex:
                    c.activeAudioTrackIndex !== undefined
                      ? c.activeAudioTrackIndex
                      : nativeAudio.find((t) => t.isDefault)?.trackIndex ?? 0,
                }
              : c
          )
        );
      };
      vid.addEventListener('loadedmetadata', inspectNativeAudio, { once: true });

      if (!mediaBlob) return;
      videoFilesRef.current.set(inputId, { blob: mediaBlob, filename });
      setInputs((prev) =>
        prev.map((c) =>
          c.id === inputId ? { ...c, subtitleTrackLoading: true, subtitleScanProgress: 1 } : c
        )
      );

      void extractVideoTracksAndSubtitles(mediaBlob, filename, (pct) => {
        setInputs((prev) =>
          prev.map((c) => (c.id === inputId ? { ...c, subtitleScanProgress: pct } : c))
        );
      })
        .then((result) => {
          if (!result || registryRef.current.videos.get(inputId) !== vid) return;
          const { subtitles, audioTracks } = result;

          // Store all inline-extracted text/CC cues
          const perInputMap = new Map<string, SubtitleCue[]>();
          subtitles.forEach((tr) => {
            if (tr.cues.length > 0) {
              perInputMap.set(tr.id, tr.cues);
            }
          });
          if (perInputMap.size > 0) {
            subtitleTracksMapRef.current.set(inputId, perInputMap);
          }

          // Choose default subtitle track (prefer default text/CC track, then any text/CC track, then bitmap)
          const primarySub =
            subtitles.find((s) => s.isDefault && s.cues.length > 0) ||
            subtitles.find((s) => s.cues.length > 0) ||
            subtitles.find((s) => s.isDefault) ||
            subtitles[0];

          if (primarySub && primarySub.cues.length > 0) {
            registryRef.current.subtitles?.set(inputId, primarySub.cues);
            setActiveNativeSubtitleTrack(vid, null);
          }

          const defaultAud =
            audioTracks.length > 0
              ? audioTracks.find((t) => t.isDefault) ?? audioTracks[0]
              : null;
          const defaultAudIdx = defaultAud ? defaultAud.trackIndex : null;

          setInputs((prev) =>
            prev.map((c) => {
              if (c.id !== inputId) return c;
              const nextSubTracks = subtitles.map(
                ({ id, label, language, streamIndex, kind, codec, isDefault, needsExtract }) => ({
                  id,
                  label,
                  language,
                  streamIndex,
                  kind,
                  codec,
                  isDefault,
                  needsExtract,
                })
              );
              const keepExistingActive =
                c.activeSubtitleTrackId &&
                nextSubTracks.some((t) => t.id === c.activeSubtitleTrackId)
                  ? c.activeSubtitleTrackId
                  : null;
              return {
                ...c,
                subtitleTrackLoading: false,
                ...(primarySub
                  ? {
                      englishSubtitleTrack: primarySub.label,
                      subtitleTracks: nextSubTracks,
                      englishSubtitleTracks: nextSubTracks,
                      activeSubtitleTrackId:
                        c.subtitlesEnabled === false
                          ? null
                          : keepExistingActive || primarySub.id,
                      subtitlesEnabled: c.subtitlesEnabled ?? true,
                    }
                  : {
                      subtitleTracks: c.subtitleTracks ?? c.englishSubtitleTracks ?? [],
                      englishSubtitleTracks: c.englishSubtitleTracks ?? [],
                    }),
                ...(audioTracks.length > 0
                  ? {
                      audioTracks,
                      hasAudio: true,
                      activeAudioTrackIndex:
                        c.activeAudioTrackIndex !== undefined
                          ? c.activeAudioTrackIndex
                          : defaultAudIdx,
                    }
                  : {
                      audioTracks: [],
                      hasAudio: false,
                      activeAudioTrackIndex: null,
                      audio: { ...c.audio, muted: true },
                    }),
              };
            })
          );

        // If the primary subtitle track is bitmap (PGS / DVD VobSub / DVB), automatically render its transparent overlay
        if (
          primarySub &&
          primarySub.kind === 'bitmap' &&
          typeof primarySub.streamIndex === 'number' &&
          primarySub.streamIndex >= 0
        ) {
          void renderAndAttachBitmapSubtitle(
            inputId,
            vid,
            primarySub.id,
            primarySub.streamIndex,
            primarySub.label,
            filename || 'video',
            true
          );
        }

        // Automatically optimize heavy/incompatible video codecs (AV1, HEVC/H.265, 10-bit, ProRes,
        // WMV, MPEG-2, etc.) or Opus-in-MP4 / surround audio into smooth H.264 + Stereo 48kHz AAC
        if (result.needsVideoTranscode) {
          triggerSmoothTranscode(result.videoCodec ? `${result.videoCodec.toUpperCase()} video` : 'video codec');
        } else if (defaultAud && (defaultAud.browserSupported === false || defaultAud.trackIndex > 0 || result.needsAudioTranscode)) {
          void renderAndAttachVideoAudioTrack(
            inputId,
            vid,
            defaultAud.trackIndex,
            defaultAud.label,
            filename || 'video',
            silent
          );
        } else if (defaultAud) {
          // Safety fallback: if browser plays video for 1.2s with 0 decoded audio bytes, auto-render Track 0 via FFmpeg
          const checkSilentNativeAudio = () => {
            window.setTimeout(() => {
              if (
                registryRef.current.videos.get(inputId) !== vid ||
                vid.paused ||
                videoAltAudioRef.current.has(inputId)
              ) {
                return;
              }
              const decodedBytes = (
                vid as HTMLVideoElement & { webkitAudioDecodedByteCount?: number }
              ).webkitAudioDecodedByteCount;
              if (typeof decodedBytes === 'number' && decodedBytes === 0 && vid.currentTime > 0.5) {
                void renderAndAttachVideoAudioTrack(
                  inputId,
                  vid,
                  defaultAud.trackIndex,
                  defaultAud.label,
                  filename || 'video',
                  true
                );
              }
            }, 1200);
          };
          if (!vid.paused) {
            checkSilentNativeAudio();
          } else {
            vid.addEventListener('playing', checkSilentNativeAudio, { once: true });
          }
        }

        if (!silent && subtitles.length > 0) {
          showToast(
            subtitles.length > 1
              ? `${subtitles.length} subtitle tracks detected`
              : `Subtitles detected: ${subtitles[0].label}`
          );
        }
      })
      .finally(() => {
        setInputs((prev) =>
          prev.map((c) =>
            c.id === inputId
              ? { ...c, subtitleTrackLoading: false, subtitleScanProgress: undefined }
              : c
          )
        );
      });
    },
    [renderAndAttachBitmapSubtitle, renderAndAttachVideoAudioTrack, showToast]
  );

  const handleLoadExternalSubtitleFile = useCallback(
    async (inputId: string, file: File) => {
      const parsed = await parseExternalSubtitleFile(file);
      if (!parsed || parsed.cues.length === 0) {
        showToast('Could not parse subtitle file (.srt, .vtt, .ass, .ssa)');
        return;
      }
      const trackId = `ext-${Date.now()}`;
      let perInputMap = subtitleTracksMapRef.current.get(inputId);
      if (!perInputMap) {
        perInputMap = new Map<string, SubtitleCue[]>();
        subtitleTracksMapRef.current.set(inputId, perInputMap);
      }
      perInputMap.set(trackId, parsed.cues);
      detachVideoSubOverlay(inputId);
      const vid = registryRef.current.videos.get(inputId);
      if (vid) setActiveNativeSubtitleTrack(vid, null);
      registryRef.current.subtitles?.set(inputId, parsed.cues);

      const newTrack = {
        id: trackId,
        label: `${parsed.label} (File)`,
        kind: 'text' as const,
      };
      setInputs((prev) =>
        prev.map((inp) => {
          if (inp.id !== inputId) return inp;
          const existing = inp.subtitleTracks ?? inp.englishSubtitleTracks ?? [];
          const nextTracks = [...existing, newTrack];
          return {
            ...inp,
            subtitleTracks: nextTracks,
            englishSubtitleTracks: nextTracks,
            englishSubtitleTrack: newTrack.label,
            activeSubtitleTrackId: trackId,
            subtitlesEnabled: true,
          };
        })
      );
      showToast(`Subtitles loaded: ${parsed.label} (${parsed.cues.length} cues)`);
    },
    [detachVideoSubOverlay, showToast]
  );

  const handleSelectVideoSubtitleTrack = useCallback(
    async (inputId: string, trackId: string | null) => {
      const targetInput = inputs.find((i) => i.id === inputId);
      const vid = registryRef.current.videos.get(inputId);

      if (trackId === null) {
        registryRef.current.subtitles?.delete(inputId);
        detachVideoSubOverlay(inputId);
        if (vid) setActiveNativeSubtitleTrack(vid, null);
        setInputs((prev) =>
          prev.map((inp) =>
            inp.id === inputId
              ? { ...inp, subtitlesEnabled: false, activeSubtitleTrackId: null }
              : inp
          )
        );
        showToast('Subtitles turned off');
        return;
      }

      const allSubTracks =
        targetInput?.subtitleTracks ?? targetInput?.englishSubtitleTracks ?? [];
      const found = allSubTracks.find((t) => t.id === trackId);
      const chosenLabel = found?.label || targetInput?.englishSubtitleTrack || 'Subtitles';

      // Path 1: Native HTML5 TextTrack
      if (found?.kind === 'native' || trackId.startsWith('native-')) {
        registryRef.current.subtitles?.delete(inputId);
        detachVideoSubOverlay(inputId);
        if (vid) {
          const parsedIdx =
            typeof found?.nativeIndex === 'number'
              ? found.nativeIndex
              : Number(trackId.replace('native-', '')) || 0;
          setActiveNativeSubtitleTrack(vid, parsedIdx);
        }
        setInputs((prev) =>
          prev.map((inp) =>
            inp.id === inputId
              ? {
                  ...inp,
                  subtitlesEnabled: true,
                  activeSubtitleTrackId: trackId,
                  englishSubtitleTrack: chosenLabel,
                }
              : inp
          )
        );
        showToast(`Subtitles: ${chosenLabel}`);
        return;
      }

      // Path 2: Bitmap / image-based subtitle stream (PGS, DVD VobSub, DVB, XSUB)
      if (
        found?.kind === 'bitmap' &&
        typeof found.streamIndex === 'number' &&
        found.streamIndex >= 0 &&
        vid
      ) {
        setInputs((prev) =>
          prev.map((inp) =>
            inp.id === inputId
              ? {
                  ...inp,
                  subtitlesEnabled: true,
                  activeSubtitleTrackId: trackId,
                  englishSubtitleTrack: chosenLabel,
                }
              : inp
          )
        );
        await renderAndAttachBitmapSubtitle(
          inputId,
          vid,
          trackId,
          found.streamIndex,
          chosenLabel,
          targetInput?.name || 'video',
          false
        );
        return;
      }

      // Path 3: Text / CEA-608 CC subtitle stream (cached or extracted on demand)
      detachVideoSubOverlay(inputId);
      if (vid) setActiveNativeSubtitleTrack(vid, null);

      let cues = subtitleTracksMapRef.current.get(inputId)?.get(trackId);
      if ((!cues || cues.length === 0) && typeof found?.streamIndex === 'number' && found.streamIndex >= 0) {
        setInputs((prev) =>
          prev.map((inp) => (inp.id === inputId ? { ...inp, subtitleTrackLoading: true } : inp))
        );
        try {
          let fileEntry = videoFilesRef.current.get(inputId);
          if (!fileEntry && vid && vid.src.startsWith('blob:')) {
            const resp = await fetch(vid.src);
            if (resp.ok) {
              const blob = await resp.blob();
              fileEntry = { blob, filename: `${targetInput?.name || 'video'}.mkv` };
              videoFilesRef.current.set(inputId, fileEntry);
            }
          }
          if (fileEntry) {
            const extractedCues = await extractVideoSubtitleTrackCues(
              fileEntry.blob,
              found.streamIndex,
              fileEntry.filename
            );
            if (extractedCues && extractedCues.length > 0) {
              cues = extractedCues;
              let perInputMap = subtitleTracksMapRef.current.get(inputId);
              if (!perInputMap) {
                perInputMap = new Map<string, SubtitleCue[]>();
                subtitleTracksMapRef.current.set(inputId, perInputMap);
              }
              perInputMap.set(trackId, extractedCues);
            }
          }
        } finally {
          setInputs((prev) =>
            prev.map((inp) => (inp.id === inputId ? { ...inp, subtitleTrackLoading: false } : inp))
          );
        }
      }

      if (cues && cues.length > 0) {
        registryRef.current.subtitles?.set(inputId, cues);
      } else {
        registryRef.current.subtitles?.delete(inputId);
      }

      setInputs((prev) =>
        prev.map((inp) =>
          inp.id === inputId
            ? {
                ...inp,
                subtitlesEnabled: true,
                activeSubtitleTrackId: trackId,
                englishSubtitleTrack: chosenLabel,
              }
            : inp
        )
      );
      showToast(`Subtitles: ${chosenLabel}`);
    },
    [detachVideoSubOverlay, inputs, renderAndAttachBitmapSubtitle, showToast]
  );

  const handleToggleInputSubtitles = useCallback(
    (id: string) => {
      const target = inputs.find((inp) => inp.id === id);
      if (!target) return;
      const willEnable = target.subtitlesEnabled === false;
      if (!willEnable) {
        void handleSelectVideoSubtitleTrack(id, null);
        return;
      }
      const tracks = target.subtitleTracks ?? target.englishSubtitleTracks ?? [];
      const fallbackId = target.activeSubtitleTrackId || tracks[0]?.id || 'native-0';
      void handleSelectVideoSubtitleTrack(id, fallbackId);
    },
    [handleSelectVideoSubtitleTrack, inputs]
  );

  const handleSelectVideoAudioTrack = useCallback(
    async (inputId: string, trackIndex: number | null) => {
      audioEngine.ensureContext();
      const targetInput = inputs.find((i) => i.id === inputId);
      const vid = registryRef.current.videos.get(inputId);
      if (!targetInput || !vid) return;

      if (trackIndex === null) {
        const alt = videoAltAudioRef.current.get(inputId);
        if (alt) alt.audio.pause();
        setInputs((prev) =>
          prev.map((inp) =>
            inp.id === inputId
              ? {
                  ...inp,
                  activeAudioTrackIndex: null,
                  audio: { ...inp.audio, muted: true },
                }
              : inp
          )
        );
        showToast(`Audio muted: ${targetInput.name}`);
        return;
      }

      const trackInfo = targetInput.audioTracks?.find((t) => t.trackIndex === trackIndex);
      const trackLabel = trackInfo?.label || `Track ${trackIndex + 1}`;
      const isNativeSupported = trackInfo?.browserSupported !== false;

      // Path 1: Native HTMLMediaElement.audioTracks if browser supports codec & multi-track switching
      const nativeList = (
        vid as HTMLVideoElement & {
          audioTracks?: { length: number; [idx: number]: { enabled: boolean } };
        }
      ).audioTracks;
      if (isNativeSupported && nativeList && nativeList.length > 1 && trackIndex < nativeList.length) {
        detachVideoAltAudio(inputId);
        vid.muted = false;
        for (let i = 0; i < nativeList.length; i++) {
          nativeList[i].enabled = i === trackIndex;
        }
        audioEngine.attachMediaElement(inputId, vid);
        setInputs((prev) =>
          prev.map((inp) =>
            inp.id === inputId
              ? {
                  ...inp,
                  activeAudioTrackIndex: trackIndex,
                  hasAudio: true,
                  audio: { ...inp.audio, muted: false },
                }
              : inp
          )
        );
        showToast(`Audio: ${trackLabel}`);
        return;
      }

      // Path 2: Track 0 with browser-native audio codec (AAC/MP3/Opus/Vorbis/FLAC) plays directly
      if (trackIndex === 0 && isNativeSupported) {
        detachVideoAltAudio(inputId);
        vid.muted = false;
        audioEngine.attachMediaElement(inputId, vid);
        setInputs((prev) =>
          prev.map((inp) =>
            inp.id === inputId
              ? {
                  ...inp,
                  activeAudioTrackIndex: 0,
                  hasAudio: true,
                  audio: { ...inp.audio, muted: false },
                }
              : inp
          )
        );
        showToast(`Audio: ${trackLabel}`);
        return;
      }

      // Path 3: Any non-browser-native codec (AC3, E-AC3, DTS, TrueHD, WMA, MP2, LPCM)
      // OR any secondary embedded track (Track 2..32) rendered via server FFmpeg & locked to video playback
      await renderAndAttachVideoAudioTrack(
        inputId,
        vid,
        trackIndex,
        trackLabel,
        targetInput.name,
        false
      );
    },
    [detachVideoAltAudio, inputs, renderAndAttachVideoAudioTrack, showToast]
  );

  const handleToggleNdi = useCallback(() => {
    setStudioPreferences((prev) => {
      const nextEnabled = !prev.ndiEnabled;
      showToast(nextEnabled ? 'NDI Output enabled' : 'NDI Output stopped');
      return {
        ...prev,
        ndiEnabled: nextEnabled,
        ...(nextEnabled && !prev.ndiOutput1Enabled && !prev.ndiOutput2Enabled
          ? { ndiOutput1Enabled: true }
          : {}),
      };
    });
  }, [showToast]);

  const [perfState, setPerfState] = useState<{
    renderTimePercent: number;
    cpuPercent: number;
    memPercent: number;
    gpuPercent: number;
    fps: number;
  }>({
    renderTimePercent: 0,
    cpuPercent: 0,
    memPercent: 0,
    gpuPercent: 0,
    fps: 30,
  });
  const perfTrackerRef = useRef<{
    frames: number;
    costMs: number;
    lastSampleMs: number;
    fps: number;
    gpuPercent: number;
    renderTimePercent: number;
  }>({
    frames: 0,
    costMs: 0,
    lastSampleMs: typeof performance !== 'undefined' ? performance.now() : 0,
    fps: 30,
    gpuPercent: 0,
    renderTimePercent: 0,
  });

  const targetFps = useMemo(() => {
    switch (studioPreferences.masterFrameRate) {
      case '24p':
        return 24;
      case 'PAL 25p':
        return 25;
      case 'PAL 50p':
        return 50;
      case 'NTSC 59.94p':
      case '60p':
        return 60;
      default:
        return 30;
    }
  }, [studioPreferences.masterFrameRate]);

  const outputResolutionLabel = useMemo(() => {
    const h = studioPreferences.outputSize.split('x')[1] || '1080';
    const heightTag = h === '2160' ? '4K' : `${h}p`;
    return `${heightTag}${targetFps}`;
  }, [studioPreferences.outputSize, targetFps]);

  // Sync latest state to a mutable ref for the compositor loop
  const stateRef = useRef({
    inputs,
    previewId,
    programId,
    overlays,
    transitionType,
    tBarValue,
    tBarProgress,
    autoTransitionProgress,
    transitionDriver,
    transitionFromId,
    transitionToId,
    ftbActive,
    showGuides,
    activeReplay,
    verticalConfig,
    stingerConfig,
    bibleState,
    songsState,
    targetFps,
    previewFpsCap: studioPreferences.previewFpsCap,
    audienceOutputSource: studioPreferences.audienceOutputSource || 'program',
    isRecording,
    isStreaming,
    isVerticalRecording,
    isVerticalStreaming,
  });

  stateRef.current = {
    inputs,
    previewId,
    programId,
    overlays,
    transitionType,
    tBarValue,
    tBarProgress,
    autoTransitionProgress,
    transitionDriver,
    transitionFromId,
    transitionToId,
    ftbActive,
    showGuides,
    activeReplay,
    verticalConfig,
    stingerConfig,
    bibleState,
    songsState,
    targetFps,
    previewFpsCap: studioPreferences.previewFpsCap,
    audienceOutputSource: studioPreferences.audienceOutputSource || 'program',
    isRecording,
    isStreaming,
    isVerticalRecording,
    isVerticalStreaming,
  };

  const triggerAlertToast = useCallback(
    (alertKey: string, message: string) => {
      const now = Date.now();
      const last = alertCooldownRef.current[alertKey] || 0;
      if (now - last < 15000) return;
      alertCooldownRef.current[alertKey] = now;
      showToast(message);
    },
    [showToast]
  );

  const refreshAudioOutputDevices = useCallback(async () => {
    const list = await audioEngine.enumerateAudioOutputDevices();
    setAudioOutputDevices(list);
  }, []);

  const refreshFreeDiskSpace = useCallback(async (folderPath?: string) => {
    try {
      const query = folderPath ? `?folder=${encodeURIComponent(folderPath)}` : '';
      const resp = await fetch(`/api/desktop/disk-space${query}`);
      if (!resp.ok) return;
      const data = (await resp.json()) as { freeBytes?: number | null };
      if (typeof data.freeBytes === 'number' && Number.isFinite(data.freeBytes)) {
        setFreeDiskBytes(data.freeBytes);
      }
    } catch {
      // ignore offline
    }
  }, []);

  // Live Settings -> Display, Subtitle Style, GPU Chroma Key & Audio Routing Wiring
  useEffect(() => {
    document.documentElement.setAttribute('data-studio-theme', studioPreferences.theme || 'twitter-dark');
    document.documentElement.style.setProperty(
      '--studio-preview-color',
      studioPreferences.previewColor || '#10B981'
    );
    document.documentElement.style.setProperty(
      '--studio-output-color',
      studioPreferences.outputColor || '#EF4444'
    );
    registryRef.current.globalSubtitleStyle = {
      sizeScale: studioPreferences.subtitleSizeScale ?? 1,
      bottomOffsetPct: studioPreferences.subtitleBottomOffset ?? 8,
      shadowStrength: studioPreferences.subtitleShadowStrength ?? 1.2,
      textColor: studioPreferences.subtitleColor || '#FFFFFF',
    };
    registryRef.current.useGpuChromaKey = studioPreferences.hardwareAcceleration !== false;
    audioEngine.configureLatency(studioPreferences.audioBufferSize || 256);
    void audioEngine.setOutputDevices(
      studioPreferences.audioOutputDevice,
      studioPreferences.headphoneDevice
    );
    try {
      localStorage.setItem(STUDIO_PREFS_STORAGE_KEY, JSON.stringify(studioPreferences));
    } catch {
      // ignore quota
    }
  }, [studioPreferences]);

  // Enumerate Audio Output Devices & Physical Desktop Displays
  useEffect(() => {
    void refreshAudioOutputDevices();
    const onDeviceChange = () => void refreshAudioOutputDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);
    if (window.switchboardDesktop?.getDisplays) {
      void window.switchboardDesktop
        .getDisplays()
        .then((list) => {
          if (Array.isArray(list)) setDesktopDisplays(list);
        })
        .catch(() => {});
    }
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
    };
  }, [refreshAudioOutputDevices]);

  // Refresh physical displays when Settings opens, and free disk space when Record Settings opens
  useEffect(() => {
    if (settingsModal.open && window.switchboardDesktop?.getDisplays) {
      void window.switchboardDesktop
        .getDisplays()
        .then((list) => {
          if (Array.isArray(list)) setDesktopDisplays(list);
        })
        .catch(() => {});
    }
  }, [settingsModal.open]);

  useEffect(() => {
    if (recordSettingsOpen) {
      void refreshFreeDiskSpace(recordConfig.folderPath);
    }
  }, [recordSettingsOpen, recordConfig.folderPath, refreshFreeDiskSpace]);

  // Subscribe to real /ws/ndi input streams whenever an NDI input exists
  const hasNdiInput = useMemo(() => inputs.some((i) => i.type === 'ndi_sim'), [inputs]);
  useEffect(() => {
    if (!hasNdiInput) return;
    return ndiInputReceiver.subscribe();
  }, [hasNdiInput]);

  // Manage real WebRTC Video Call guest & remote Switchboard sessions (/ws/call)
  const callSessionsRef = useRef<Map<string, VideoCallHostSession | VideoCallRemoteSession>>(
    new Map()
  );
  const callReturnStreamRef = useRef<MediaStream | null>(null);
  const callReturnSourceRef = useRef<string>('');
  const [callReturnFeedSettings, setCallReturnFeedSettings] = useState<CallReturnFeedSettings>(
    () => {
      try {
        const raw = localStorage.getItem('switchboard_call_return_feed');
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<CallReturnFeedSettings>;
          return {
            videoSource: typeof parsed.videoSource === 'string' ? parsed.videoSource : 'output-1',
            videoBandwidth:
              typeof parsed.videoBandwidth === 'string' ? parsed.videoBandwidth : '720p-1200',
            audioSource: typeof parsed.audioSource === 'string' ? parsed.audioSource : 'master',
          };
        }
      } catch {
        // ignore storage errors
      }
      return {
        videoSource: 'output-1',
        videoBandwidth: '720p-1200',
        audioSource: 'master',
      };
    }
  );

  useEffect(() => {
    try {
      localStorage.setItem('switchboard_call_return_feed', JSON.stringify(callReturnFeedSettings));
    } catch {
      // ignore storage errors
    }
  }, [callReturnFeedSettings]);

  const handleUpdateCallReturnFeedSettings = useCallback(
    (patch: Partial<CallReturnFeedSettings>) => {
      setCallReturnFeedSettings((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const [callMasterControls, setCallMasterControls] = useState<CallMasterControls>(() => {
    try {
      const raw = localStorage.getItem('switchboard_call_master_controls');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CallMasterControls>;
        return {
          allowNewGuests: parsed.allowNewGuests !== false,
          defaultPasswordProtected: Boolean(parsed.defaultPasswordProtected),
          lockReturnFeedToMaster: Boolean(parsed.lockReturnFeedToMaster),
          muteAllReturnAudio: Boolean(parsed.muteAllReturnAudio),
        };
      }
    } catch {
      // ignore storage errors
    }
    return {
      allowNewGuests: true,
      defaultPasswordProtected: false,
      lockReturnFeedToMaster: false,
      muteAllReturnAudio: false,
    };
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        'switchboard_call_master_controls',
        JSON.stringify(callMasterControls)
      );
    } catch {
      // ignore storage errors
    }
  }, [callMasterControls]);

  const callMasterPolicySyncedRef = useRef<boolean | null>(null);
  useEffect(() => {
    const next = callMasterControls.allowNewGuests;
    // Server defaults to allowNewGuests: true, so skip unnecessary mount POST
    if (callMasterPolicySyncedRef.current === null && next === true) {
      callMasterPolicySyncedRef.current = true;
      return;
    }
    if (callMasterPolicySyncedRef.current === next) return;
    callMasterPolicySyncedRef.current = next;
    void fetch('/api/call/master-policy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ allowNewGuests: next }),
    }).catch(() => {});
  }, [callMasterControls.allowNewGuests]);

  const handleUpdateCallMasterControls = useCallback((patch: Partial<CallMasterControls>) => {
    setCallMasterControls((prev) => ({ ...prev, ...patch }));
  }, []);

  const getOrCreateCallReturnTrack = useCallback((): MediaStreamTrack | null => {
    const src = callReturnFeedSettings.videoSource || 'output-1';
    if (src === 'none' || callReturnFeedSettings.videoBandwidth === 'audio-only') {
      if (callReturnStreamRef.current) {
        callReturnStreamRef.current.getTracks().forEach((t) => t.stop());
        callReturnStreamRef.current = null;
        callReturnSourceRef.current = '';
      }
      return null;
    }

    if (callReturnSourceRef.current !== src && callReturnStreamRef.current) {
      callReturnStreamRef.current.getTracks().forEach((t) => t.stop());
      callReturnStreamRef.current = null;
      callReturnSourceRef.current = '';
    }

    if (!callReturnStreamRef.current) {
      try {
        if (src === 'preview') {
          const canvas = previewCanvasRef.current;
          if (canvas && typeof canvas.captureStream === 'function') {
            callReturnStreamRef.current = canvas.captureStream(24);
          }
        } else if (src.startsWith('input:')) {
          const targetId = src.slice('input:'.length);
          const reg = registryRef.current;
          const vid = reg.videos.get(targetId);
          const stream = reg.streams.get(targetId);
          if (stream && stream.getVideoTracks().length > 0) {
            return stream.getVideoTracks()[0] || null;
          }
          if (vid && typeof (vid as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream === 'function') {
            callReturnStreamRef.current = (
              vid as HTMLVideoElement & { captureStream: () => MediaStream }
            ).captureStream();
          } else {
            const canvas = programCanvasRef.current;
            if (canvas && typeof canvas.captureStream === 'function') {
              callReturnStreamRef.current = canvas.captureStream(24);
            }
          }
        } else {
          // output-1, output-2, program
          const canvas = programCanvasRef.current;
          if (canvas && typeof canvas.captureStream === 'function') {
            callReturnStreamRef.current = canvas.captureStream(24);
          }
        }
        if (callReturnStreamRef.current) {
          callReturnSourceRef.current = src;
        }
      } catch {
        return null;
      }
    }
    const track = callReturnStreamRef.current?.getVideoTracks()[0] || null;
    return track && track.readyState === 'live' ? track : null;
  }, [callReturnFeedSettings.videoSource, callReturnFeedSettings.videoBandwidth]);

  const getCallReturnAudioTrack = useCallback((): MediaStreamTrack | null => {
    const audioSrc = callReturnFeedSettings.audioSource || 'master';
    if (audioSrc === 'none') return null;
    if (audioSrc === 'master') {
      return audioEngine.getRecordingAudioStream()?.getAudioTracks()[0] || null;
    }
    if (audioSrc.startsWith('bus-')) {
      const busId = audioSrc.slice('bus-'.length) as AudioBusId;
      return audioEngine.getBusAudioStream(busId)?.getAudioTracks()[0] || null;
    }
    return null;
  }, [callReturnFeedSettings.audioSource]);

  const callSlotSpecsKey = useMemo(
    () =>
      inputs
        .filter((i) => i.type === 'videocall' && (i.callRoomId || i.callRemoteUrl))
        .map(
          (i) =>
            `${i.id}:${i.callMode || 'host'}:${i.callRoomId || ''}:${i.callRemoteUrl || ''}:${
              i.callReturnFeed !== false ? '1' : '0'
            }:${i.callPasswordEnabled ? 'P' : 'O'}`
        )
        .join('|'),
    [inputs]
  );

  useEffect(() => {
    const sessions = callSessionsRef.current;
    const desired = inputs.filter(
      (i) => i.type === 'videocall' && (i.callRoomId || i.callRemoteUrl)
    );

    // Destroy sessions for removed inputs or changed room IDs / modes
    for (const [inputId, sess] of Array.from(sessions.entries())) {
      const match = desired.find((d) => d.id === inputId);
      const isRemoteSess = sess instanceof VideoCallRemoteSession;
      const matchRemote = match?.callMode === 'remote';
      const targetKey = matchRemote ? match?.callRemoteUrl || match?.callRoomId : match?.callRoomId;
      const sessKey = isRemoteSess ? sess.targetUrl : sess.roomId;
      if (!match || isRemoteSess !== matchRemote || targetKey !== sessKey) {
        sess.destroy();
        sessions.delete(inputId);
        const existingVid = registryRef.current.videos.get(inputId);
        if (existingVid) {
          existingVid.pause();
          existingVid.srcObject = null;
          registryRef.current.videos.delete(inputId);
        }
        registryRef.current.streams.delete(inputId);
      }
    }

    const returnAudioTrack = callMasterControls.muteAllReturnAudio
      ? null
      : getCallReturnAudioTrack();

    // Create or update active call sessions
    for (const inp of desired) {
      const isRemote = inp.callMode === 'remote';
      const wantReturn = callMasterControls.lockReturnFeedToMaster
        ? callReturnFeedSettings.videoSource !== 'none'
        : inp.callReturnFeed !== false;
      const returnTrack = wantReturn ? getOrCreateCallReturnTrack() : null;
      const slotAudioTrack = wantReturn ? returnAudioTrack : null;
      const password = inp.callPasswordEnabled ? inp.callPassword || null : null;
      const existing = sessions.get(inp.id);
      if (existing) {
        existing.setReturnVideoTrack(returnTrack);
        existing.setReturnAudioTrack(slotAudioTrack);
        existing.setReturnBandwidth(callReturnFeedSettings.videoBandwidth);
        existing.setPassword(password);
        continue;
      }

      const inputId = inp.id;
      const callbacks = {
        onStateChange: (
          state: 'waiting' | 'connecting' | 'live' | 'error',
          guest: { id: string; name: string; camOn: boolean; micOn: boolean } | null
        ) => {
          setInputs((prev) =>
            prev.map((item) =>
              item.id === inputId
                ? {
                    ...item,
                    callState: state,
                    mediaStatus: state === 'live' ? 'live' : state === 'error' ? 'error' : 'ready',
                    callGuestName: guest?.name,
                    callGuestCamOn: guest?.camOn,
                    callGuestMicOn: guest?.micOn,
                  }
                : item
            )
          );
        },
        onRemoteStream: (
          stream: MediaStream | null,
          guest: { id: string; name: string; camOn: boolean; micOn: boolean } | null
        ) => {
          const reg = registryRef.current;
          if (!stream) {
            const oldVid = reg.videos.get(inputId);
            if (oldVid) {
              oldVid.pause();
              oldVid.srcObject = null;
              reg.videos.delete(inputId);
            }
            reg.streams.delete(inputId);
            setInputs((prev) =>
              prev.map((item) =>
                item.id === inputId
                  ? { ...item, hasAudio: false, callState: 'waiting', callGuestName: undefined }
                  : item
              )
            );
            return;
          }

          let vid = reg.videos.get(inputId);
          if (!vid) {
            vid = document.createElement('video');
            vid.muted = true; // Guest audio routed through Web Audio mixer
            vid.playsInline = true;
            vid.autoplay = true;
            reg.videos.set(inputId, vid);
          }
          if (vid.srcObject !== stream) {
            vid.srcObject = stream;
          }
          vid.play().catch(() => {});
          reg.streams.set(inputId, stream);

          const hasAud = stream.getAudioTracks().length > 0;
          if (hasAud) {
            audioEngine.ensureContext();
            audioEngine.attachMediaStream(inputId, stream);
          }

          setInputs((prev) =>
            prev.map((item) =>
              item.id === inputId
                ? {
                    ...item,
                    hasAudio: hasAud,
                    callGuestName: guest?.name ?? item.callGuestName,
                    callGuestCamOn: guest?.camOn ?? item.callGuestCamOn,
                    callGuestMicOn: guest?.micOn ?? item.callGuestMicOn,
                  }
                : item
            )
          );
        },
      };

      const sess = isRemote
        ? new VideoCallRemoteSession(
            inp.callRemoteUrl || inp.callRoomId || '',
            returnTrack,
            callbacks,
            {
              password: inp.callPassword || null,
              callerName: inp.name || 'Switchboard Remote',
              returnBandwidthId: callReturnFeedSettings.videoBandwidth,
              returnAudioTrack: slotAudioTrack,
            }
          )
        : new VideoCallHostSession(inp.callRoomId!, returnTrack, callbacks, {
            password,
            returnBandwidthId: callReturnFeedSettings.videoBandwidth,
            returnAudioTrack: slotAudioTrack,
          });
      sessions.set(inputId, sess);
    }

    // Release shared return feed capture when no call wants it
    const anyWantsReturn = callMasterControls.lockReturnFeedToMaster
      ? desired.length > 0 && callReturnFeedSettings.videoSource !== 'none'
      : desired.some((d) => d.callReturnFeed !== false);
    if (!anyWantsReturn && callReturnStreamRef.current) {
      callReturnStreamRef.current.getTracks().forEach((t) => t.stop());
      callReturnStreamRef.current = null;
      callReturnSourceRef.current = '';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    callSlotSpecsKey,
    callReturnFeedSettings.videoBandwidth,
    callReturnFeedSettings.videoSource,
    callReturnFeedSettings.audioSource,
    callMasterControls.lockReturnFeedToMaster,
    callMasterControls.muteAllReturnAudio,
    getOrCreateCallReturnTrack,
    getCallReturnAudioTrack,
  ]);

  // Tear down all call sessions on app unmount
  useEffect(() => {
    return () => {
      for (const sess of callSessionsRef.current.values()) {
        sess.destroy();
      }
      callSessionsRef.current.clear();
      if (callReturnStreamRef.current) {
        callReturnStreamRef.current.getTracks().forEach((t) => t.stop());
        callReturnStreamRef.current = null;
        callReturnSourceRef.current = '';
      }
    };
  }, []);

  const syncCallPasswordOnServer = useCallback((roomId: string | undefined, password: string | null) => {
    if (!roomId) return;
    void fetch('/api/call/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId, password }),
    }).catch(() => {});
  }, []);

  const handleUpdateCallPassword = useCallback(
    (inputId: string, enabled: boolean, rawPassword?: string) => {
      const nextPass = enabled ? (rawPassword ?? '').slice(0, 64) : '';
      let targetRoomId: string | undefined;
      setInputs((prev) =>
        prev.map((item) => {
          if (item.id !== inputId) return item;
          targetRoomId = item.callRoomId;
          return {
            ...item,
            callPasswordEnabled: enabled,
            callPassword: nextPass,
          };
        })
      );
      const effectivePass = enabled && nextPass.trim() ? nextPass.trim() : null;
      if (targetRoomId) {
        syncCallPasswordOnServer(targetRoomId, effectivePass);
      }
      const sess = callSessionsRef.current.get(inputId);
      if (sess) {
        sess.setPassword(effectivePass);
      }
    },
    [syncCallPasswordOnServer]
  );

  const handleCopyCallInvite = useCallback(
    (inputId: string) => {
      const target = inputs.find((i) => i.id === inputId);
      if (!target) return;
      const url =
        target.callMode === 'remote'
          ? target.callRemoteUrl || target.callRoomId || ''
          : target.callRoomId
          ? buildCallInviteUrl(
              target.callRoomId,
              target.callPasswordEnabled ? target.callPassword : null
            )
          : '';
      if (!url) return;
      navigator.clipboard?.writeText(url).then(
        () => showToast(`Copied call link for ${target.name}`),
        () => showToast(`Invite link ready: ${url}`)
      );
    },
    [inputs, showToast]
  );

  const handleKickCallGuest = useCallback(
    (inputId: string) => {
      const sess = callSessionsRef.current.get(inputId);
      if (sess) {
        sess.kickGuest();
        showToast('Disconnected remote guest');
      }
    },
    [showToast]
  );

  const handleReconnectCallGuest = useCallback(
    (inputId: string) => {
      const sess = callSessionsRef.current.get(inputId);
      if (sess) {
        sess.reconnectGuest();
        showToast('Refreshing guest call connection...');
      }
    },
    [showToast]
  );

  const handleReconnectAllCallGuests = useCallback(() => {
    let count = 0;
    for (const sess of callSessionsRef.current.values()) {
      sess.reconnectGuest();
      count += 1;
    }
    showToast(
      count > 0
        ? `Reconnecting ${count} video call slot${count === 1 ? '' : 's'}...`
        : 'No active video call slots to reconnect'
    );
  }, [showToast]);

  const handleDisconnectAllCallGuests = useCallback(() => {
    let count = 0;
    for (const sess of callSessionsRef.current.values()) {
      sess.kickGuest();
      count += 1;
    }
    showToast(
      count > 0
        ? `Disconnected ${count} active call guest${count === 1 ? '' : 's'}`
        : 'No active call guests to disconnect'
    );
  }, [showToast]);

  const handleToggleCallReturnFeed = useCallback((inputId: string) => {
    setInputs((prev) =>
      prev.map((item) =>
        item.id === inputId
          ? { ...item, callReturnFeed: item.callReturnFeed === false ? true : false }
          : item
      )
    );
  }, []);

  const revokeCallRoomOnServer = useCallback((roomId?: string) => {
    if (!roomId) return;
    void fetch('/api/call/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId }),
    }).catch(() => {});
  }, []);

  const handleRegenerateCallLink = useCallback(
    (inputId: string) => {
      const oldRoomId = inputs.find((item) => item.id === inputId)?.callRoomId;
      revokeCallRoomOnServer(oldRoomId);
      const nextRoomId = generateCallRoomId();
      setInputs((prev) =>
        prev.map((item) =>
          item.id === inputId
            ? {
                ...item,
                callRoomId: nextRoomId,
                callState: 'waiting',
                callGuestName: undefined,
                callGuestCamOn: undefined,
                callGuestMicOn: undefined,
              }
            : item
        )
      );
      showToast('Generated new guest invite link (previous link disabled)');
    },
    [inputs, revokeCallRoomOnServer, showToast]
  );

  const handleCopyAllCallLinks = useCallback(() => {
    const callInputs = inputs.filter(
      (i) => i.type === 'videocall' && i.callMode !== 'remote' && i.callRoomId
    );
    if (callInputs.length === 0) return;
    const text = callInputs
      .map((i) => {
        const url = buildCallInviteUrl(
          i.callRoomId!,
          i.callPasswordEnabled ? i.callPassword : null
        );
        return `${i.name}: ${url}`;
      })
      .join('\n');
    navigator.clipboard?.writeText(text).then(
      () =>
        showToast(
          `Copied ${callInputs.length} guest invite link${callInputs.length === 1 ? '' : 's'}`
        ),
      () => showToast('Unable to copy links — copy individually from each row')
    );
  }, [inputs, showToast]);

  // Wire Options: Confirm on Close, Always On Top, Minimise, Auto-Save Preset on Exit
  useEffect(() => {
    void window.switchboardDesktop?.setAlwaysOnTop?.(Boolean(studioPreferences.onTop));
  }, [studioPreferences.onTop]);

  useEffect(() => {
    if (studioPreferences.minimise) {
      void window.switchboardDesktop?.minimizeWindow?.();
    }
  }, [studioPreferences.minimise]);

  useEffect(() => {
    void window.switchboardDesktop?.setConfirmOnClose?.(Boolean(studioPreferences.confirmOnClose));
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (studioPreferences.autoSavePresetOnExit) {
        try {
          localStorage.setItem(STUDIO_PREFS_STORAGE_KEY, JSON.stringify(studioPreferences));
          localStorage.setItem(STREAM_SLOTS_STORAGE_KEY, JSON.stringify(streamSlots));
          localStorage.setItem(RECORD_CONFIG_STORAGE_KEY, JSON.stringify(recordConfig));
        } catch {
          // ignore
        }
      }
      if (studioPreferences.confirmOnClose && !window.switchboardDesktop?.isDesktop) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [studioPreferences, streamSlots, recordConfig]);

  useEffect(() => {
    const [rawW, rawH] = studioPreferences.outputSize.split('x').map((n) => parseInt(n, 10));
    let w = Number.isFinite(rawW) && rawW > 0 ? rawW : 1920;
    let h = Number.isFinite(rawH) && rawH > 0 ? rawH : 1080;

    // Respect Output Aspect Ratio when overridden
    if (studioPreferences.outputAspectRatio === 'Standard') {
      h = Math.round((w * 3) / 4);
    } else if (studioPreferences.outputAspectRatio === 'Vertical') {
      const minor = Math.min(w, h);
      const major = Math.max(w, h);
      w = minor;
      h = major;
    } else if (studioPreferences.outputAspectRatio === 'Cinema') {
      h = Math.round((w * 9) / 21);
    }

    // Scale compositor internal canvas to crisp preview/program resolution without bogging down CPU
    const maxEdge = 1280;
    const scale = Math.min(1, maxEdge / Math.max(w, h));
    const canvasW = Math.max(320, Math.round(w * scale));
    const canvasH = Math.max(240, Math.round(h * scale));

    if (previewCanvasRef.current) {
      previewCanvasRef.current.width = canvasW;
      previewCanvasRef.current.height = canvasH;
    }
    if (programCanvasRef.current) {
      programCanvasRef.current.width = canvasW;
      programCanvasRef.current.height = canvasH;
    }
  }, [studioPreferences.outputSize, studioPreferences.outputAspectRatio]);

  // NDI & SRT Output Engine lifecycle
  useEffect(() => {
    const getSourceCanvas = (source: OutputSourceChoice): HTMLCanvasElement | null => {
      if (source === 'Preview') return previewCanvasRef.current;
      if (source === 'MultiView') {
        if (!ndiMultiViewCanvasRef.current) {
          const c = document.createElement('canvas');
          c.width = 960;
          c.height = 540;
          ndiMultiViewCanvasRef.current = c;
        }
        const mv = ndiMultiViewCanvasRef.current;
        const mctx = mv.getContext('2d');
        if (mctx) {
          mctx.fillStyle = '#090D16';
          mctx.fillRect(0, 0, mv.width, mv.height);
          const halfW = mv.width / 2;
          const halfH = mv.height / 2;
          if (previewCanvasRef.current) {
            mctx.drawImage(previewCanvasRef.current, 4, 4, halfW - 8, halfH - 8);
            mctx.strokeStyle = '#10B981';
            mctx.lineWidth = 2;
            mctx.strokeRect(4, 4, halfW - 8, halfH - 8);
          }
          if (programCanvasRef.current) {
            mctx.drawImage(programCanvasRef.current, halfW + 4, 4, halfW - 8, halfH - 8);
            mctx.strokeStyle = '#EF4444';
            mctx.lineWidth = 2;
            mctx.strokeRect(halfW + 4, 4, halfW - 8, halfH - 8);
          }
          const thumbs = Array.from(thumbCanvasesRef.current.values()).slice(0, 4);
          const cellW = mv.width / 4;
          thumbs.forEach((tc, idx) => {
            mctx.drawImage(tc, idx * cellW + 4, halfH + 4, cellW - 8, halfH - 8);
            mctx.strokeStyle = 'rgba(255,255,255,0.2)';
            mctx.lineWidth = 1;
            mctx.strokeRect(idx * cellW + 4, halfH + 4, cellW - 8, halfH - 8);
          });
        }
        return mv;
      }
      return programCanvasRef.current;
    };

    const engine = new NdiSrtOutputEngine(
      getSourceCanvas,
      () => audioEngine.getRecordingAudioStream(),
      (nextStatus) => setNdiSrtStatus(nextStatus)
    );
    ndiEngineRef.current = engine;

    const omtEngine = new OmtOutputEngine(
      getSourceCanvas,
      (nextStatus) => setOmtStatus(nextStatus)
    );
    omtEngineRef.current = omtEngine;

    return () => {
      engine.dispose();
      ndiEngineRef.current = null;
      omtEngine.dispose();
      omtEngineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const engine = ndiEngineRef.current;
    if (!engine) return;
    const [rawW, rawH] = studioPreferences.outputSize.split('x').map((n) => parseInt(n, 10));
    const width = Number.isFinite(rawW) && rawW > 0 ? rawW : 1920;
    const height = Number.isFinite(rawH) && rawH > 0 ? rawH : 1080;
    const fps = Math.max(24, Math.min(60, Math.round(parseFloat(studioPreferences.masterFrameRate) || 30)));
    engine.sync({
      ndiEnabled: Boolean(studioPreferences.ndiEnabled),
      output1Enabled: studioPreferences.ndiOutput1Enabled ?? true,
      output2Enabled: studioPreferences.ndiOutput2Enabled ?? false,
      output1Source: studioPreferences.output1Source,
      output2Source: studioPreferences.output2Source,
      output1Name: studioPreferences.ndiOutput1Name || 'Switchboard - Output 1 (PGM)',
      output2Name: studioPreferences.ndiOutput2Name || 'Switchboard - Output 2 (PVW)',
      srtEnabled: Boolean(studioPreferences.srtEnabled),
      srtMode: studioPreferences.srtMode ?? 'listener',
      srtHost: studioPreferences.srtHost ?? '',
      srtPort: studioPreferences.srtPort || 9000,
      srtLatencyMs: studioPreferences.srtLatencyMs ?? 120,
      srtBitrateKbps: studioPreferences.srtBitrateKbps ?? 6000,
      fps,
      width,
      height,
    });
  }, [
    studioPreferences.ndiEnabled,
    studioPreferences.ndiOutput1Enabled,
    studioPreferences.ndiOutput2Enabled,
    studioPreferences.output1Source,
    studioPreferences.output2Source,
    studioPreferences.ndiOutput1Name,
    studioPreferences.ndiOutput2Name,
    studioPreferences.srtEnabled,
    studioPreferences.srtMode,
    studioPreferences.srtHost,
    studioPreferences.srtPort,
    studioPreferences.srtLatencyMs,
    studioPreferences.srtBitrateKbps,
    studioPreferences.outputSize,
    studioPreferences.masterFrameRate,
  ]);

  useEffect(() => {
    const omtEngine = omtEngineRef.current;
    if (!omtEngine) return;
    const [rawW, rawH] = studioPreferences.outputSize.split('x').map((n) => parseInt(n, 10));
    const width = Number.isFinite(rawW) && rawW > 0 ? rawW : 1920;
    const height = Number.isFinite(rawH) && rawH > 0 ? rawH : 1080;
    const fps = Math.max(24, Math.min(60, Math.round(parseFloat(studioPreferences.masterFrameRate) || 30)));
    omtEngine.sync({
      enabled: Boolean(studioPreferences.omtEnabled),
      output1Enabled: studioPreferences.omtOutput1Enabled ?? true,
      output2Enabled: studioPreferences.omtOutput2Enabled ?? false,
      output1Source: studioPreferences.omtOutput1Source ?? 'Output',
      output2Source: studioPreferences.omtOutput2Source ?? 'Preview',
      output1Name: studioPreferences.omtOutput1Name || 'Switchboard - OMT 1 (PGM)',
      output2Name: studioPreferences.omtOutput2Name || 'Switchboard - OMT 2 (PVW)',
      discoveryPort: studioPreferences.omtDiscoveryPort ?? 6399,
      streamPortBase: studioPreferences.omtStreamPortBase ?? 6400,
      quality: studioPreferences.omtQuality ?? 'High',
      alphaChannel: Boolean(studioPreferences.omtAlphaChannel),
      audioFormat: studioPreferences.omtAudioFormat ?? 'float32',
      fps,
      width,
      height,
    });
  }, [
    studioPreferences.omtEnabled,
    studioPreferences.omtOutput1Enabled,
    studioPreferences.omtOutput2Enabled,
    studioPreferences.omtOutput1Source,
    studioPreferences.omtOutput2Source,
    studioPreferences.omtOutput1Name,
    studioPreferences.omtOutput2Name,
    studioPreferences.omtDiscoveryPort,
    studioPreferences.omtStreamPortBase,
    studioPreferences.omtQuality,
    studioPreferences.omtAlphaChannel,
    studioPreferences.omtAudioFormat,
    studioPreferences.outputSize,
    studioPreferences.masterFrameRate,
  ]);

  // Native Electron OMT receivers: WebGL/Canvas2D video upload + Program-gated AudioWorklet playback
  useEffect(() => {
    const unsubStatus = omtClient.onStatus((ev) => {
      if (ev.type === 'status' && ev.id) {
        setInputs((prev) =>
          prev.map((inp) => {
            if (inp.id !== ev.id || inp.type !== 'omt') return inp;
            const nextState =
              ev.state === 'connected' ||
              ev.state === 'connecting' ||
              ev.state === 'reconnecting' ||
              ev.state === 'error' ||
              ev.state === 'idle'
                ? ev.state
                : inp.omtStatus;
            return {
              ...inp,
              omtStatus: nextState,
              ...(typeof ev.fps === 'number' ? { omtFps: ev.fps } : {}),
              ...(typeof ev.droppedFrames === 'number'
                ? { omtDroppedFrames: ev.droppedFrames }
                : {}),
              ...(typeof ev.error === 'string'
                ? { omtError: ev.error }
                : ev.state === 'connected'
                ? { omtError: undefined }
                : {}),
            };
          })
        );
      }
    });
    return () => {
      unsubStatus();
    };
  }, []);

  useEffect(() => {
    const activeOmtInputs = inputs.filter((i) => i.type === 'omt' && i.omtSourceAddress);
    const activeIds = new Set(activeOmtInputs.map((i) => i.id));

    // Clean up removed OMT inputs
    for (const id of Array.from(omtRenderersRef.current.keys())) {
      if (!activeIds.has(id)) {
        omtFrameUnsubRef.current.get(id)?.();
        omtFrameUnsubRef.current.delete(id);
        omtAudioUnsubRef.current.get(id)?.();
        omtAudioUnsubRef.current.delete(id);
        omtRenderersRef.current.get(id)?.dispose();
        omtRenderersRef.current.delete(id);
        registryRef.current.omtCanvases?.delete(id);
        omtAudioPlayersRef.current.get(id)?.dispose();
        omtAudioPlayersRef.current.delete(id);
        void omtClient.disconnect(id);
      }
    }

    // Start receivers for newly added OMT inputs & keep audio gated to Program
    for (const inp of activeOmtInputs) {
      let renderer = omtRenderersRef.current.get(inp.id);
      if (!renderer) {
        renderer = new OmtWebglRenderer();
        omtRenderersRef.current.set(inp.id, renderer);
        registryRef.current.omtCanvases?.set(inp.id, renderer.canvas);

        const audioPlayer = new OmtAudioWorkletPlayer();
        omtAudioPlayersRef.current.set(inp.id, audioPlayer);
        void audioPlayer.ensureReady();

        const unsubVideo = omtClient.onVideoFrame(inp.id, (frame) => {
          renderer?.renderBgraFrame(frame.width, frame.height, frame.stride, frame.buffer);
        });
        const unsubAudio = omtClient.onAudioFrame(inp.id, (frame) => {
          audioPlayer.pushPlanarFloat32(frame.buffer, frame.channels, frame.samplesPerChannel);
        });
        omtFrameUnsubRef.current.set(inp.id, unsubVideo);
        omtAudioUnsubRef.current.set(inp.id, unsubAudio);

        void omtClient.connect(inp.id, inp.omtSourceAddress!, inp.omtDiscoveryServer);
      }

      const audioPlayer = omtAudioPlayersRef.current.get(inp.id);
      if (audioPlayer) {
        const isOnProgram =
          programId === inp.id || overlays.some((o) => o.active && o.inputId === inp.id);
        audioPlayer.setMuted(!isOnProgram || Boolean(inp.audio.muted));
        audioPlayer.setVolume(inp.audio.volume);
      }
    }
  }, [inputs, programId, overlays]);

  // Publish Program output as a named native OMT sender when running in Desktop Electron with libomt
  useEffect(() => {
    if (!studioPreferences.omtEnabled || !omtClient.isNativeAvailable()) return;
    if (studioPreferences.omtOutput1Enabled === false) return;

    const senderId = 'omt-out-pgm';
    const senderName = studioPreferences.omtOutput1Name || 'Switchboard - OMT 1 (PGM)';
    const fps = Math.max(24, Math.min(60, Math.round(parseFloat(studioPreferences.masterFrameRate) || 30)));
    let active = true;
    const captureCanvas = document.createElement('canvas');
    const captureCtx = captureCanvas.getContext('2d', { willReadFrequently: true });
    let timer: number | null = null;

    void omtClient.startOutput(senderId, senderName, 0).then((ok) => {
      if (!ok || !active || !captureCtx) return;
      const sendTick = () => {
        if (!active) return;
        const src = programCanvasRef.current;
        if (src && src.width > 0 && src.height > 0) {
          const outW = Math.min(1280, src.width);
          const outH = Math.round((outW * src.height) / Math.max(1, src.width));
          if (captureCanvas.width !== outW || captureCanvas.height !== outH) {
            captureCanvas.width = outW;
            captureCanvas.height = outH;
          }
          captureCtx.drawImage(src, 0, 0, outW, outH);
          const img = captureCtx.getImageData(0, 0, outW, outH);
          // Convert RGBA -> BGRA for native libomt sender
          const d = img.data;
          for (let i = 0; i < d.length; i += 4) {
            const tmp = d[i];
            d[i] = d[i + 2];
            d[i + 2] = tmp;
          }
          omtClient.sendOutputFrame(senderId, outW, outH, img.data.buffer, fps);
        }
      };
      timer = window.setInterval(sendTick, Math.round(1000 / Math.min(30, fps)));
    });

    return () => {
      active = false;
      if (timer !== null) window.clearInterval(timer);
    };
  }, [
    studioPreferences.omtEnabled,
    studioPreferences.omtOutput1Enabled,
    studioPreferences.omtOutput1Name,
    studioPreferences.masterFrameRate,
  ]);

  // Always start clean with the 2 default blank input cards on every app refresh
  useEffect(() => {
    try {
      localStorage.removeItem(INPUTS_AUTOSAVE_STORAGE_KEY);
      localStorage.removeItem(LEGACY_INPUTS_AUTOSAVE_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SERVICE_CUES_STORAGE_KEY, JSON.stringify(serviceCues));
    } catch {
      // ignore quota
    }
  }, [serviceCues]);

  useEffect(() => {
    try {
      localStorage.setItem(GRAPHIC_PRESETS_STORAGE_KEY, JSON.stringify(graphicPresets));
    } catch {
      // ignore quota
    }
  }, [graphicPresets]);

  useEffect(() => {
    try {
      localStorage.setItem(BIBLE_STATE_STORAGE_KEY, JSON.stringify(bibleState));
    } catch {
      // ignore storage quota errors
    }
  }, [bibleState]);

  // Keep auto-added Bible input card synced in real time when scripture/version/style changes
  useEffect(() => {
    const label = bibleState.scripture
      ? `Bible · ${bibleState.scripture.reference} (${bibleState.scripture.version})`
      : `Bible (${bibleState.version})`;
    setInputs((prev) => {
      if (!prev.some((i) => i.id === BIBLE_INPUT_ID)) return prev;
      return prev.map((inp) =>
        inp.id === BIBLE_INPUT_ID
          ? {
              ...inp,
              name: label,
              bibleDisplay: { ...bibleState, active: true },
            }
          : inp
      );
    });
  }, [bibleState]);

  const hasBibleInput = useMemo(
    () => inputs.some((i) => i.id === BIBLE_INPUT_ID),
    [inputs]
  );
  const isBibleLiveOn = hasBibleInput || bibleState.active;

  const handleToggleBibleLive = useCallback(() => {
    if (isBibleLiveOn) {
      // Turn Bible OFF: hide direct overlay, turn off any overlay channel using Bible, and remove Bible input
      setBibleState((prev) => (prev.active ? { ...prev, active: false } : prev));
      setOverlays((prev) =>
        prev.map((o) =>
          o.inputId === BIBLE_INPUT_ID ? { ...o, active: false, inputId: null } : o
        )
      );
      setInputs((prev) => {
        if (!prev.some((i) => i.id === BIBLE_INPUT_ID)) return prev;
        const remaining = prev.filter((i) => i.id !== BIBLE_INPUT_ID);
        if (remaining.length === 0) return prev;
        const fallbackId = remaining[0].id;
        setPreviewId((cur) => (cur === BIBLE_INPUT_ID ? fallbackId : cur));
        setProgramId((cur) => (cur === BIBLE_INPUT_ID ? fallbackId : cur));
        setSelectedInputId((cur) => (cur === BIBLE_INPUT_ID ? fallbackId : cur));
        return remaining;
      });
      showToast('Bible input turned off');
      return;
    }

    // Turn Bible ON: auto-add Bible input card to Input Rack WITHOUT going straight to Program
    const label = bibleState.scripture
      ? `Bible · ${bibleState.scripture.reference} (${bibleState.scripture.version})`
      : `Bible (${bibleState.version})`;

    setInputs((prev) => {
      if (prev.some((i) => i.id === BIBLE_INPUT_ID)) return prev;
      const nextNum = prev.reduce((max, i) => Math.max(max, i.number), 0) + 1;
      const bibleInput: BroadcastInput = {
        id: BIBLE_INPUT_ID,
        number: nextNum,
        name: label,
        type: 'bible',
        category: 'titles',
        colorCorrection: DEFAULT_COLOR(),
        chromaKey: DEFAULT_CHROMA(false),
        ptz: DEFAULT_PTZ(),
        audio: { ...DEFAULT_AUDIO(false), muted: true },
        hasAudio: false,
        bibleDisplay: { ...bibleState, active: true },
      };
      return [...prev, bibleInput];
    });
    setSelectedInputId(BIBLE_INPUT_ID);
    showToast(`Bible input added (${label}) — ready in Input Rack`);
  }, [isBibleLiveOn, bibleState, showToast]);

  const handleSaveScripture = useCallback((item: BibleScriptureItem) => {
    setSavedScriptures((prev) => {
      const exists = prev.some((s) => s.id === item.id);
      const next = exists ? prev : [item, ...prev].slice(0, 40);
      try {
        localStorage.setItem(BIBLE_QUEUE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleRemoveSavedScripture = useCallback((id: string) => {
    setSavedScriptures((prev) => {
      const next = prev.filter((s) => s.id !== id);
      try {
        localStorage.setItem(BIBLE_QUEUE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleImportBible = useCallback((bible: ImportedBibleVersion) => {
    setImportedBibles((prev) => {
      const filtered = prev.filter((b) => b.code !== bible.code);
      const next = [bible, ...filtered];
      void saveImportedBibles(next);
      return next;
    });
  }, []);

  const handleRemoveImportedBible = useCallback((code: string) => {
    setImportedBibles((prev) => {
      const next = prev.filter((b) => b.code !== code);
      void saveImportedBibles(next);
      return next;
    });
  }, []);

  // Persist Songs library & state
  useEffect(() => {
    try {
      localStorage.setItem(SONGS_STATE_STORAGE_KEY, JSON.stringify(songsState));
    } catch {
      // ignore storage quota errors
    }
  }, [songsState]);

  useEffect(() => {
    try {
      // Cap serialized library to avoid quota issues with huge databases
      localStorage.setItem(SONGS_LIBRARY_STORAGE_KEY, JSON.stringify(songsLibrary.slice(0, 300)));
    } catch {
      // ignore storage quota errors
    }
  }, [songsLibrary]);

  // Keep auto-added Songs input card synced in real time when song/slide/style changes
  useEffect(() => {
    const label = songsState.songTitle
      ? `Songs · ${songsState.songTitle}`
      : 'Songs & Lyrics';
    setInputs((prev) => {
      if (!prev.some((i) => i.id === SONGS_INPUT_ID)) return prev;
      return prev.map((inp) =>
        inp.id === SONGS_INPUT_ID
          ? {
              ...inp,
              name: label,
              songsDisplay: { ...songsState, active: true },
            }
          : inp
      );
    });
  }, [songsState]);

  const hasSongsInput = useMemo(
    () => inputs.some((i) => i.id === SONGS_INPUT_ID),
    [inputs]
  );
  const isSongsLiveOn = hasSongsInput || songsState.active;

  const handleToggleSongsLive = useCallback(() => {
    if (isSongsLiveOn) {
      setSongsState((prev) => (prev.active ? { ...prev, active: false } : prev));
      setOverlays((prev) =>
        prev.map((o) =>
          o.inputId === SONGS_INPUT_ID ? { ...o, active: false, inputId: null } : o
        )
      );
      setInputs((prev) => {
        if (!prev.some((i) => i.id === SONGS_INPUT_ID)) return prev;
        const remaining = prev.filter((i) => i.id !== SONGS_INPUT_ID);
        if (remaining.length === 0) return prev;
        const fallbackId = remaining[0].id;
        setPreviewId((cur) => (cur === SONGS_INPUT_ID ? fallbackId : cur));
        setProgramId((cur) => (cur === SONGS_INPUT_ID ? fallbackId : cur));
        setSelectedInputId((cur) => (cur === SONGS_INPUT_ID ? fallbackId : cur));
        return remaining;
      });
      showToast('Songs & Lyrics input turned off');
      return;
    }

    const label = songsState.songTitle
      ? `Songs · ${songsState.songTitle}`
      : 'Songs & Lyrics';

    setInputs((prev) => {
      if (prev.some((i) => i.id === SONGS_INPUT_ID)) return prev;
      const nextNum = prev.reduce((max, i) => Math.max(max, i.number), 0) + 1;
      const songsInput: BroadcastInput = {
        id: SONGS_INPUT_ID,
        number: nextNum,
        name: label,
        type: 'songs',
        category: 'titles',
        colorCorrection: DEFAULT_COLOR(),
        chromaKey: DEFAULT_CHROMA(false),
        ptz: DEFAULT_PTZ(),
        audio: { ...DEFAULT_AUDIO(false), muted: true },
        hasAudio: false,
        songsDisplay: { ...songsState, active: true },
      };
      return [...prev, songsInput];
    });
    setSelectedInputId(SONGS_INPUT_ID);
    showToast(`Songs input added (${label}) — ready in Input Rack`);
  }, [isSongsLiveOn, songsState, showToast]);

  const handleAddSongs = useCallback((items: SongItem[]) => {
    setSongsLibrary((prev) => [...items, ...prev]);
  }, []);

  const handleUpdateSong = useCallback((updated: SongItem) => {
    setSongsLibrary((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  }, []);

  const handleDeleteSong = useCallback((id: string) => {
    setSongsLibrary((prev) => prev.filter((s) => s.id !== id));
    setQueuedSongIds((prev) => prev.filter((qid) => qid !== id));
  }, []);

  const handleQueueSong = useCallback((id: string) => {
    setQueuedSongIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [id, ...prev].slice(0, 60);
      try {
        localStorage.setItem(SONGS_QUEUE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota
      }
      return next;
    });
  }, []);

  const handleRemoveQueuedSong = useCallback((id: string) => {
    setQueuedSongIds((prev) => {
      const next = prev.filter((qid) => qid !== id);
      try {
        localStorage.setItem(SONGS_QUEUE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota
      }
      return next;
    });
  }, []);

  const openBibleWindow = useCallback(() => {
    setBibleWindow({ open: true, minimized: false });
    setFocusedFloatingWindow('bible');
  }, []);

  const toggleBibleWindow = useCallback(() => {
    if (bibleWindow.open && !bibleWindow.minimized) {
      setBibleWindow({ open: false, minimized: false });
    } else {
      setBibleWindow({ open: true, minimized: false });
      setFocusedFloatingWindow('bible');
    }
  }, [bibleWindow.open, bibleWindow.minimized]);

  const openSongsWindow = useCallback(() => {
    setSongsWindow({ open: true, minimized: false });
    setFocusedFloatingWindow('songs');
  }, []);

  const toggleSongsWindow = useCallback(() => {
    if (songsWindow.open && !songsWindow.minimized) {
      setSongsWindow({ open: false, minimized: false });
    } else {
      setSongsWindow({ open: true, minimized: false });
      setFocusedFloatingWindow('songs');
    }
  }, [songsWindow.open, songsWindow.minimized]);

  const openRunSheetWindow = useCallback(() => {
    setRunSheetWindow({ open: true, minimized: false });
    setFocusedFloatingWindow('runsheet');
  }, []);

  const toggleRunSheetWindow = useCallback(() => {
    if (runSheetWindow.open && !runSheetWindow.minimized) {
      setRunSheetWindow({ open: false, minimized: false });
    } else {
      setRunSheetWindow({ open: true, minimized: false });
      setFocusedFloatingWindow('runsheet');
    }
  }, [runSheetWindow.open, runSheetWindow.minimized]);

  const openTeleprompterWindow = useCallback(() => {
    setTeleprompterWindow({ open: true, minimized: false });
    setFocusedFloatingWindow('teleprompter');
  }, []);

  const toggleTeleprompterWindow = useCallback(() => {
    if (teleprompterWindow.open && !teleprompterWindow.minimized) {
      setTeleprompterWindow({ open: false, minimized: false });
    } else {
      setTeleprompterWindow({ open: true, minimized: false });
      setFocusedFloatingWindow('teleprompter');
    }
  }, [teleprompterWindow.open, teleprompterWindow.minimized]);

  const openVideoCallsWindow = useCallback(() => {
    setVideoCallsWindow({ open: true, minimized: false });
    setFocusedFloatingWindow('videocalls');
  }, []);

  const openTitleDesignerWindow = useCallback(() => {
    setTitleDesignerWindow({ open: true, minimized: false });
    setFocusedFloatingWindow('title');
  }, []);

  const toggleTitleDesignerWindow = useCallback(() => {
    if (titleDesignerWindow.open && !titleDesignerWindow.minimized) {
      setTitleDesignerWindow({ open: false, minimized: false });
    } else {
      setTitleDesignerWindow({ open: true, minimized: false });
      setFocusedFloatingWindow('title');
    }
  }, [titleDesignerWindow.open, titleDesignerWindow.minimized]);

  useEffect(() => {
    let active = true;
    let timerId: number | null = null;
    let backoffMs = 30000;
    let lastFetchTs = 0;

    const scheduleNext = (delayMs: number) => {
      if (!active) return;
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        void sampleSystemStats();
      }, delayMs);
    };

    const sampleSystemStats = async () => {
      if (!active) return;
      if (document.hidden) {
        scheduleNext(30000);
        return;
      }

      lastFetchTs = Date.now();
      let cpuPercent: number | null = null;
      let memPercent: number | null = null;
      let nextDelay = 30000;

      try {
        const res = await fetch('/api/health');
        if (res.ok) {
          backoffMs = 30000;
          const data = (await res.json()) as {
            cpuPercent?: unknown;
            memPercent?: unknown;
          };
          if (typeof data.cpuPercent === 'number') cpuPercent = data.cpuPercent;
          if (typeof data.memPercent === 'number') memPercent = data.memPercent;
        } else if (res.status === 429) {
          const retryAfterSec = Number(res.headers.get('Retry-After'));
          backoffMs = Math.min(120000, backoffMs * 2);
          nextDelay =
            Number.isFinite(retryAfterSec) && retryAfterSec > 0
              ? Math.min(120000, Math.round(retryAfterSec * 1000))
              : backoffMs;
        } else {
          backoffMs = Math.min(120000, Math.round(backoffMs * 1.5));
          nextDelay = backoffMs;
        }
      } catch {
        backoffMs = Math.min(120000, Math.round(backoffMs * 1.5));
        nextDelay = backoffMs;
      }

      if (memPercent === null) {
        const perfMem = (
          performance as Performance & {
            memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
          }
        ).memory;
        if (perfMem && perfMem.jsHeapSizeLimit > 0) {
          memPercent = Math.round((perfMem.usedJSHeapSize / perfMem.jsHeapSizeLimit) * 100);
        }
      }

      if (!active) return;
      const tracker = perfTrackerRef.current;
      setPerfState((prev) => ({
        renderTimePercent: tracker.renderTimePercent,
        cpuPercent: cpuPercent ?? Math.min(99, Math.max(2, Math.round(tracker.gpuPercent * 0.65))),
        memPercent: memPercent ?? prev.memPercent,
        gpuPercent: tracker.gpuPercent,
        fps: tracker.fps,
      }));
      scheduleNext(nextDelay);
    };

    const handleVisibility = () => {
      if (!document.hidden && active && Date.now() - lastFetchTs >= 15000) {
        scheduleNext(3000);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // Delay first health check so initial load stays lightweight
    scheduleNext(10000);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, []);

  useEffect(() => {
    return () => {
      mainStreamCtrlRef.current?.stop().catch(() => {});
      verticalStreamCtrlRef.current?.stop().catch(() => {});
    };
  }, []);

  const registerThumbCanvas = useCallback((inputId: string, canvas: HTMLCanvasElement | null) => {
    if (canvas) thumbCanvasesRef.current.set(inputId, canvas);
    else thumbCanvasesRef.current.delete(inputId);
  }, []);

  const registerVsPreviewCanvas = useCallback((inputId: string, canvas: HTMLCanvasElement | null) => {
    if (canvas) vsPreviewCanvasesRef.current.set(inputId, canvas);
    else vsPreviewCanvasesRef.current.delete(inputId);
  }, []);

  const registerVsViewThumbs = useCallback(
    (inputId: string, thumbs: Map<string, HTMLCanvasElement>) => {
      if (thumbs.size > 0) vsViewThumbsRef.current.set(inputId, thumbs);
      else vsViewThumbsRef.current.delete(inputId);
    },
    []
  );

  const registerExternalCanvas = useCallback((canvas: HTMLCanvasElement | null) => {
    externalCanvasRef.current = canvas;
  }, []);

  // Load image, video, and audio assets into registry when inputs change
  useEffect(() => {
    const reg = registryRef.current;
    for (const inp of inputs) {
      if (inp.type === 'image' && inp.src && !reg.images.has(inp.id)) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = inp.src;
        reg.images.set(inp.id, img);
      }
      if (inp.type === 'video' && inp.src && !reg.videos.has(inp.id)) {
        const vid = document.createElement('video');
        vid.src = inp.src;
        vid.autoplay = false;
        vid.preload = 'auto';
        vid.loop = Boolean(inp.loop);
        vid.playsInline = true;
        vid.crossOrigin = 'anonymous';
        vid.load();
        reg.videos.set(inp.id, vid);
        if (inp.hasAudio) {
          audioEngine.attachMediaElement(inp.id, vid);
        }
        attachVideoSubtitles(inp.id, vid);
        if (inp.src.startsWith('blob:') && !reg.subtitles?.has(inp.id)) {
          const inpId = inp.id;
          const inpName = inp.name;
          void fetch(inp.src)
            .then((r) => (r.ok ? r.blob() : null))
            .then((blob) => {
              if (blob) {
                attachVideoSubtitles(inpId, vid, blob, `${inpName}.mp4`, true);
              }
            })
            .catch(() => {});
        }
        vid.addEventListener(
          'loadedmetadata',
          () => {
            if (vid.paused && vid.currentTime === 0) {
              try {
                vid.currentTime = 0.05;
              } catch {
                // ignore seek errors
              }
            }
          },
          { once: true }
        );
        vid.addEventListener('ended', () => {
          setInputs((prev) => prev.map((c) => (c.id === inp.id ? { ...c, isPlaying: false } : c)));
        });
      }
      if (inp.type === 'audio' && inp.src && !audiosRef.current.has(inp.id)) {
        const aud = new Audio(inp.src);
        aud.autoplay = false;
        aud.preload = 'metadata';
        aud.loop = Boolean(inp.loop);
        aud.crossOrigin = 'anonymous';
        audiosRef.current.set(inp.id, aud);
        audioEngine.attachMediaElement(inp.id, aud);
        aud.addEventListener('ended', () => {
          setInputs((prev) => prev.map((c) => (c.id === inp.id ? { ...c, isPlaying: false } : c)));
        });
      }
      if (inp.slides && inp.slides.length > 0) {
        inp.slides.forEach((slideSrc, idx) => {
          const key = `${inp.id}::${idx}`;
          if (slideSrc && !reg.images.has(key)) {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.src = slideSrc;
            reg.images.set(key, img);
          }
        });
      }
      if (inp.type === 'colorbars') {
        audioEngine.setTestTone(inp.id, Boolean(inp.testToneEnabled));
      }
    }
  }, [inputs]);

  // Audio mixer sync (includes FTB master fade, limiter, ducking, PFL bus settings)
  useEffect(() => {
    audioEngine.setMaster(masterVolume, masterMuted, {
      ftbActive,
      settings: audioMasterSettings,
    });
    const anySolo = inputs.some((i) => i.audio.solo);
    for (const inp of inputs) {
      audioEngine.syncChannel(inp.id, inp.audio, {
        isProgramActive: inp.id === programId,
        anySoloActive: anySolo,
      });
    }
  }, [inputs, programId, masterVolume, masterMuted, ftbActive, audioMasterSettings]);

  // Real-time VU meters & ducking automation ticker
  useEffect(() => {
    const timer = window.setInterval(() => {
      const levels: Record<string, number> = {};
      let activeSum = 0;
      const busActivity: Record<AudioBusId, number> = { A: 0, B: 0, C: 0, D: 0 };
      const anySolo = inputs.some((i) => i.audio.solo);

      const ducking = audioEngine.evaluateDucking();
      const reductionDb = audioEngine.getLimiterReductionDb();

      for (const inp of inputs) {
        if (!inputHasAudio(inp)) {
          levels[inp.id] = 0;
          continue;
        }
        const isProgram = inp.id === programId;
        const blocked =
          inp.audio.muted || (inp.audio.afv && !isProgram) || (anySolo && !inp.audio.solo);
        const simActive =
          !blocked &&
          (((inp.type === 'video' || inp.type === 'dvd' || inp.type === 'list') &&
            Boolean(inp.isPlaying)) ||
            (inp.type === 'audio' && Boolean(inp.isPlaying)) ||
            inp.type === 'webcam' ||
            inp.type === 'screen' ||
            inp.type === 'audio_input');
        const lvl = audioEngine.getChannelLevel(inp.id, simActive, inp.audio.volume, blocked);
        levels[inp.id] = lvl;
        if (!blocked) {
          const routeM = inp.audio.buses ? inp.audio.buses.M : true;
          if (routeM) activeSum += lvl;
          if (inp.audio.buses?.A) busActivity.A += lvl;
          if (inp.audio.buses?.B) busActivity.B += lvl;
          if (inp.audio.buses?.C) busActivity.C += lvl;
          if (inp.audio.buses?.D) busActivity.D += lvl;
        }
      }

      const computedBusLevels = audioEngine.getBusLevels({
        A: Math.min(1, busActivity.A * 0.75),
        B: Math.min(1, busActivity.B * 0.75),
        C: Math.min(1, busActivity.C * 0.75),
        D: Math.min(1, busActivity.D * 0.75),
      });

      if (audioMasterSettings.buses) {
        for (const busId of ['A', 'B', 'C', 'D'] as AudioBusId[]) {
          const bCfg = audioMasterSettings.buses[busId];
          if (bCfg && bCfg.enabled !== false && bCfg.sendToMaster && !bCfg.muted) {
            activeSum += computedBusLevels[busId];
          }
        }
      }

      const times: Record<string, MediaTimeInfo> = {};
      for (const inp of inputs) {
        const vid = registryRef.current.videos.get(inp.id);
        if (vid && Number.isFinite(vid.duration) && vid.duration > 0) {
          times[inp.id] = { currentTime: vid.currentTime || 0, duration: vid.duration };
        } else {
          const aud = audiosRef.current.get(inp.id);
          if (aud && Number.isFinite(aud.duration) && aud.duration > 0) {
            times[inp.id] = { currentTime: aud.currentTime || 0, duration: aud.duration };
          }
        }
      }

      const nextMasterLevels = audioEngine.getMasterLevels(Math.min(1, activeSum * 0.75));

      // Live Health Alerts (Audio Clipping, Prolonged Silence, High Dropped/Render Load)
      if (studioPreferences.alertsEnabled) {
        const peak = Math.max(nextMasterLevels.left, nextMasterLevels.right);
        if (studioPreferences.alertOnAudioClip && peak >= 0.98) {
          triggerAlertToast('audio-clip', 'Alert: Master audio clipping detected (0 dBFS)');
        }
        if (studioPreferences.alertOnSilence && (isStreaming || isRecording)) {
          if (peak < 0.004) {
            if (silenceStartRef.current === null) {
              silenceStartRef.current = Date.now();
            } else if (Date.now() - silenceStartRef.current > 8000) {
              triggerAlertToast('audio-silence', 'Alert: Master audio silence detected (>8s)');
            }
          } else {
            silenceStartRef.current = null;
          }
        } else {
          silenceStartRef.current = null;
        }
        if (
          (studioPreferences.alertDroppedFramesThreshold ?? 0) > 0 &&
          perfTrackerRef.current.renderTimePercent >= 95
        ) {
          triggerAlertToast(
            'dropped-frames',
            `Alert: High render load (${perfTrackerRef.current.renderTimePercent}%) — lower preview FPS cap`
          );
        }
      }

      setDuckingActive((prev) => (prev === ducking ? prev : ducking));
      setLimiterReductionDb((prev) => (Math.abs(prev - reductionDb) < 0.05 ? prev : reductionDb));
      setChannelLevels((prev) => {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(levels);
        if (prevKeys.length === nextKeys.length) {
          let changed = false;
          for (const k of nextKeys) {
            if (Math.abs((prev[k] ?? 0) - (levels[k] ?? 0)) > 0.008) {
              changed = true;
              break;
            }
          }
          if (!changed) return prev;
        }
        return levels;
      });
      setBusLevels((prev) => {
        for (const k of ['A', 'B', 'C', 'D'] as AudioBusId[]) {
          if (Math.abs((prev[k] ?? 0) - (computedBusLevels[k] ?? 0)) > 0.008) {
            return computedBusLevels;
          }
        }
        return prev;
      });
      setMasterLevels((prev) => {
        if (
          Math.abs(prev.left - nextMasterLevels.left) <= 0.006 &&
          Math.abs(prev.right - nextMasterLevels.right) <= 0.006
        ) {
          return prev;
        }
        return nextMasterLevels;
      });
      const rLen = replayBufferRef.current.length;
      const vLen = verticalBufferRef.current.length;
      setBufferFrameCount((prev) => (prev === rLen ? prev : rLen));
      setVerticalBacktrackCount((prev) => (prev === vLen ? prev : vLen));
      setMediaTimes((prev) => {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(times);
        if (prevKeys.length === nextKeys.length) {
          let changed = false;
          for (const k of nextKeys) {
            const p = prev[k];
            const n = times[k];
            if (!p || !n || Math.abs(p.currentTime - n.currentTime) >= 0.2 || Math.abs(p.duration - n.duration) >= 0.2) {
              changed = true;
              break;
            }
          }
          if (!changed) return prev;
        }
        return times;
      });
    }, 140);
    return () => window.clearInterval(timer);
  }, [
    inputs,
    programId,
    audioMasterSettings.buses,
    isStreaming,
    isRecording,
    studioPreferences.alertsEnabled,
    studioPreferences.alertOnAudioClip,
    studioPreferences.alertOnSilence,
    studioPreferences.alertDroppedFramesThreshold,
    triggerAlertToast,
  ]);

  // Overlay animation progress ticker (runs only while an overlay is actively fading)
  const hasFadingOverlay = overlays.some(
    (o) => Math.abs(o.progress - (o.active ? 1 : 0)) >= 0.01
  );
  useEffect(() => {
    if (!hasFadingOverlay) return;
    const timer = window.setInterval(() => {
      setOverlays((prev) => {
        let changed = false;
        const next = prev.map((o) => {
          const target = o.active ? 1 : 0;
          if (Math.abs(o.progress - target) < 0.01) return o;
          changed = true;
          const step = o.transition === 'cut' ? 1 : 0.2;
          const np =
            target > o.progress
              ? Math.min(1, o.progress + step)
              : Math.max(0, o.progress - step);
          return { ...o, progress: np };
        });
        return changed ? next : prev;
      });
    }, 33);
    return () => window.clearInterval(timer);
  }, [hasFadingOverlay]);

  // Main Broadcast Video Compositor Loop (respects Settings -> Display Master Frame Rate)
  useEffect(() => {
    let raf = 0;
    let lastRenderMs = 0;
    let lastThumbRenderMs = 0;
    let lastMvRenderMs = 0;

    const tick = (timeMs: number) => {
      const s = stateRef.current;
      const isLiveOutput =
        s.isStreaming ||
        s.isRecording ||
        s.isVerticalStreaming ||
        s.isVerticalRecording ||
        Boolean(externalCanvasRef.current);
      if (document.hidden && !isLiveOutput) {
        raf = requestAnimationFrame(tick);
        return;
      }
      const minIntervalMs = 1000 / Math.max(15, s.targetFps || 30);
      if (lastRenderMs > 0 && timeMs - lastRenderMs < minIntervalMs * 0.92) {
        raf = requestAnimationFrame(tick);
        return;
      }
      lastRenderMs = timeMs;
      const frameStart = performance.now();
      const reg = registryRef.current;

      const previewInput = s.inputs.find((i) => i.id === s.previewId);
      const programInput = s.inputs.find((i) => i.id === s.programId);

      // 1. Render Preview Canvas (honors Settings -> Performance previewFpsCap while keeping Program at full rate)
      const previewCapFps = s.previewFpsCap || 30;
      const previewMinInterval = 1000 / Math.max(10, previewCapFps);
      const shouldRenderPreview =
        lastPreviewRenderRef.current === 0 ||
        timeMs - lastPreviewRenderRef.current >= previewMinInterval * 0.9;
      const pvwCanvas = previewCanvasRef.current;
      if (pvwCanvas && shouldRenderPreview) {
        lastPreviewRenderRef.current = timeMs;
        const ctx = pvwCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#020617';
          ctx.fillRect(0, 0, pvwCanvas.width, pvwCanvas.height);
          if (previewInput) {
            renderInputToContext(
              ctx,
              pvwCanvas.width,
              pvwCanvas.height,
              previewInput,
              s.inputs,
              reg,
              timeMs
            );
          }
          if (s.showGuides) {
            drawBroadcastGuides(ctx, pvwCanvas.width, pvwCanvas.height);
          }
        }
      }

      const ftbTarget = s.ftbActive ? 1 : 0;
      const diff = ftbTarget - ftbOpacityRef.current;
      if (Math.abs(diff) < 0.01) {
        ftbOpacityRef.current = ftbTarget;
      } else {
        ftbOpacityRef.current += diff * 0.16;
      }

      const bibleTarget = s.bibleState.active && s.bibleState.scripture ? 1 : 0;
      const bibleDiff = bibleTarget - bibleOpacityRef.current;
      if (Math.abs(bibleDiff) < 0.01) {
        bibleOpacityRef.current = bibleTarget;
      } else {
        bibleOpacityRef.current += bibleDiff * 0.2;
      }

      const songsTarget = s.songsState.active && s.songsState.lines.length > 0 ? 1 : 0;
      const songsDiff = songsTarget - songsOpacityRef.current;
      if (Math.abs(songsDiff) < 0.01) {
        songsOpacityRef.current = songsTarget;
      } else {
        songsOpacityRef.current += songsDiff * 0.2;
      }

      // 2. Render Program Canvas
      const pgmCanvas = programCanvasRef.current;
      if (pgmCanvas) {
        const ctx = pgmCanvas.getContext('2d');
        if (ctx) {
          if (s.activeReplay) {
            const { clip, speed, startedAt } = s.activeReplay;
            const elapsedSec = ((timeMs - startedAt) / 1000) * speed;
            const idx = Math.floor(elapsedSec * clip.fps) % Math.max(1, clip.frames.length);
            const frame = clip.frames[idx];
            if (frame) {
              ctx.drawImage(frame, 0, 0, pgmCanvas.width, pgmCanvas.height);
            }
            // Instant Replay On-Air Badge
            ctx.fillStyle = 'rgba(217, 119, 6, 0.92)';
            ctx.fillRect(pgmCanvas.width * 0.04, pgmCanvas.height * 0.06, 175, 32);
            ctx.fillStyle = '#FFFFFF';
            ctx.font = '700 14px "Inter", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(
              `INSTANT REPLAY · ${speed}x`,
              pgmCanvas.width * 0.04 + 87.5,
              pgmCanvas.height * 0.06 + 16
            );
          } else {
            const fromInp = s.transitionFromId
              ? s.inputs.find((i) => i.id === s.transitionFromId)
              : programInput;
            const toInp = s.transitionToId
              ? s.inputs.find((i) => i.id === s.transitionToId)
              : previewInput;

            const activeTransitionProgress =
              s.transitionDriver === 'auto'
                ? s.autoTransitionProgress
                : s.transitionDriver === 'tbar'
                ? s.tBarProgress
                : 0;

            if (activeTransitionProgress > 0 && activeTransitionProgress < 1 && fromInp && toInp) {
              const stingerInp = s.stingerConfig.inputId
                ? s.inputs.find((i) => i.id === s.stingerConfig.inputId)
                : undefined;
              renderTransitionFrame(
                ctx,
                pgmCanvas.width,
                pgmCanvas.height,
                fromInp,
                toInp,
                activeTransitionProgress,
                s.transitionType,
                s.inputs,
                reg,
                timeMs,
                { input: stingerInp, cutPoint: s.stingerConfig.cutPoint }
              );
            } else {
              ctx.fillStyle = '#020617';
              ctx.fillRect(0, 0, pgmCanvas.width, pgmCanvas.height);
              if (programInput) {
                renderInputToContext(
                  ctx,
                  pgmCanvas.width,
                  pgmCanvas.height,
                  programInput,
                  s.inputs,
                  reg,
                  timeMs
                );
              }
            }

            // Render Overlays 1-8 (keep animating slightly during fade-out while progress > 0)
            const activeOrFading = s.overlays.filter((o) => o.active || o.progress > 0.02);
            if (activeOrFading.length > 0) {
              renderOverlaysToContext(
                ctx,
                pgmCanvas.width,
                pgmCanvas.height,
                activeOrFading.map((o) => ({ ...o, active: true })),
                s.inputs,
                reg,
                timeMs
              );
            }

            if (bibleOpacityRef.current > 0.01 && s.bibleState.scripture) {
              renderBibleOverlayToContext(
                ctx,
                pgmCanvas.width,
                pgmCanvas.height,
                s.bibleState,
                bibleOpacityRef.current,
                timeMs
              );
            }

            if (songsOpacityRef.current > 0.01 && s.songsState.lines.length > 0) {
              renderSongsOverlayToContext(
                ctx,
                pgmCanvas.width,
                pgmCanvas.height,
                s.songsState,
                songsOpacityRef.current,
                timeMs
              );
            }
          }

          if (ftbOpacityRef.current > 0.005) {
            ctx.save();
            ctx.globalAlpha = ftbOpacityRef.current;
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, pgmCanvas.width, pgmCanvas.height);
            ctx.restore();
          }

          // Mirror clean routed feed (Program, Preview, or selected Input) to Audience / External Output BEFORE guides
          const ext = externalCanvasRef.current;
          if (ext) {
            const ectx = ext.getContext('2d');
            if (ectx) {
              const audSrc = s.audienceOutputSource || 'program';
              if (audSrc === 'preview') {
                ectx.fillStyle = '#020617';
                ectx.fillRect(0, 0, ext.width, ext.height);
                if (previewInput) {
                  renderInputToContext(ectx, ext.width, ext.height, previewInput, s.inputs, reg, timeMs);
                }
              } else if (audSrc !== 'program') {
                const targetInput = s.inputs.find((inp) => inp.id === audSrc);
                ectx.fillStyle = '#020617';
                ectx.fillRect(0, 0, ext.width, ext.height);
                if (targetInput) {
                  renderInputToContext(ectx, ext.width, ext.height, targetInput, s.inputs, reg, timeMs);
                } else {
                  ectx.drawImage(pgmCanvas, 0, 0, ext.width, ext.height);
                }
              } else {
                ectx.drawImage(pgmCanvas, 0, 0, ext.width, ext.height);
              }
            }
          }

          // Snapshot into Replay Ring Buffer only while live/recording to save ~40MB idle RAM & CPU
          if (
            (s.isStreaming || s.isRecording) &&
            !s.activeReplay &&
            !document.hidden &&
            timeMs - lastReplaySnapRef.current >= 333
          ) {
            lastReplaySnapRef.current = timeMs;
            const buf = replayBufferRef.current;
            const snap =
              buf.length >= 30
                ? buf.shift()!
                : (() => {
                    const c = document.createElement('canvas');
                    c.width = 384;
                    c.height = 216;
                    return c;
                  })();
            const sctx = snap.getContext('2d');
            if (sctx) {
              sctx.drawImage(pgmCanvas, 0, 0, snap.width, snap.height);
              buf.push(snap);
            }
          }

          if (s.showGuides) {
            drawBroadcastGuides(ctx, pgmCanvas.width, pgmCanvas.height);
          }
        }
      }

      // 2B. Render Vertical 9:16 Program Canvas (Aitum Vertical for TikTok / Instagram Live)
      const vCanvas = verticalCanvasRef.current;
      if (vCanvas) {
        const vctx = vCanvas.getContext('2d');
        if (vctx) {
          const vw = vCanvas.width;
          const vh = vCanvas.height;
          vctx.fillStyle = '#020617';
          vctx.fillRect(0, 0, vw, vh);

          const vSource = s.verticalConfig.linkedToProgram
            ? programInput
            : s.inputs.find((i) => i.id === s.verticalConfig.sourceInputId) || programInput;

          if (vSource) {
            renderInputToContext(
              vctx,
              vw,
              vh,
              vSource,
              s.inputs,
              reg,
              timeMs,
              new Set(),
              s.verticalConfig.fitMode
            );
          }

          if (s.verticalConfig.linkedToProgram) {
            const activeOrFading = s.overlays.filter((o) => o.active || o.progress > 0.02);
            if (activeOrFading.length > 0) {
              renderOverlaysToContext(
                vctx,
                vw,
                vh,
                activeOrFading.map((o) => ({ ...o, active: true })),
                s.inputs,
                reg,
                timeMs
              );
            }
            if (bibleOpacityRef.current > 0.01 && s.bibleState.scripture) {
              renderBibleOverlayToContext(
                vctx,
                vw,
                vh,
                s.bibleState,
                bibleOpacityRef.current,
                timeMs
              );
            }
            if (songsOpacityRef.current > 0.01 && s.songsState.lines.length > 0) {
              renderSongsOverlayToContext(
                vctx,
                vw,
                vh,
                s.songsState,
                songsOpacityRef.current,
                timeMs
              );
            }
            if (ftbOpacityRef.current > 0.005) {
              vctx.save();
              vctx.globalAlpha = ftbOpacityRef.current;
              vctx.fillStyle = '#000000';
              vctx.fillRect(0, 0, vw, vh);
              vctx.restore();
            }
          }

          // Snapshot into Vertical Backtrack Ring Buffer only while vertical stream/record is active
          if (
            (s.isVerticalStreaming || s.isVerticalRecording) &&
            timeMs - lastVerticalSnapRef.current >= 400
          ) {
            lastVerticalSnapRef.current = timeMs;
            const vbuf = verticalBufferRef.current;
            const vsnap =
              vbuf.length >= 20
                ? vbuf.shift()!
                : (() => {
                    const c = document.createElement('canvas');
                    c.width = 216;
                    c.height = 384;
                    return c;
                  })();
            const vsctx = vsnap.getContext('2d');
            if (vsctx) {
              vsctx.drawImage(vCanvas, 0, 0, vsnap.width, vsnap.height);
              vbuf.push(vsnap);
            }
          }

          if (s.showGuides) {
            drawVerticalSafeGuides(vctx, vw, vh, s.verticalConfig.platform);
          }
        }
      }

      // 3. Render Input Rack Thumbnails (~5.5fps) & MultiViewer/VS Previews (~8fps) to keep CPU low
      const shouldRenderThumbs = !document.hidden && timeMs - lastThumbRenderMs >= 180;
      const shouldRenderMv = !document.hidden && timeMs - lastMvRenderMs >= 120;
      if (shouldRenderThumbs) {
        lastThumbRenderMs = timeMs;
        thumbCanvasesRef.current.forEach((canvas, id) => {
          const inp = s.inputs.find((i) => i.id === id);
          if (!inp) return;
          const tctx = canvas.getContext('2d');
          if (!tctx) return;
          tctx.fillStyle = '#0F172A';
          tctx.fillRect(0, 0, canvas.width, canvas.height);
          renderInputToContext(tctx, canvas.width, canvas.height, inp, s.inputs, reg, timeMs);
        });
      }

      if (shouldRenderMv) {
        lastMvRenderMs = timeMs;
        mvCanvasesRef.current.forEach((canvas, slot) => {
          const mctx = canvas.getContext('2d');
          if (!mctx) return;
          if (slot === '__mv_preview__' && pvwCanvas) {
            mctx.drawImage(pvwCanvas, 0, 0, canvas.width, canvas.height);
          } else if (slot === '__mv_program__' && pgmCanvas) {
            mctx.drawImage(pgmCanvas, 0, 0, canvas.width, canvas.height);
          } else {
            const inp = s.inputs.find((i) => i.id === slot);
            if (inp) {
              mctx.fillStyle = '#0F172A';
              mctx.fillRect(0, 0, canvas.width, canvas.height);
              renderInputToContext(mctx, canvas.width, canvas.height, inp, s.inputs, reg, timeMs);
            }
          }
        });

        // Update active Virtual Set / Multi-Box panel preview & Camera tab thumbnails
        vsPreviewCanvasesRef.current.forEach((canvas, id) => {
          const inp = s.inputs.find((i) => i.id === id);
          if (!inp?.virtualSet) return;
          const pctx = canvas.getContext('2d');
          if (!pctx) return;
          const glCanvas = virtualSetEngine.getCanvas(id);
          if (glCanvas && glCanvas.width > 0 && glCanvas.height > 0) {
            pctx.drawImage(glCanvas, 0, 0, canvas.width, canvas.height);
          } else {
            renderInputToContext(pctx, canvas.width, canvas.height, inp, s.inputs, reg, timeMs);
          }
        });

        vsViewThumbsRef.current.forEach((thumbs, id) => {
          const inp = s.inputs.find((i) => i.id === id);
          if (!inp?.virtualSet || thumbs.size === 0) return;
          virtualSetEngine.renderViewThumbnails(
            inp.virtualSet,
            thumbs,
            timeMs,
            (sourceId, nextVisited): VirtualSetFrameSourceRef | null => {
              if (nextVisited.has(sourceId)) return null;
              const child = s.inputs.find((i) => i.id === sourceId);
              if (!child) return null;
              if (
                child.type === 'video' ||
                child.type === 'webcam' ||
                child.type === 'screen' ||
                child.type === 'videocall' ||
                child.type === 'zoom'
              ) {
                const vid = reg.videos.get(child.id);
                if (vid && vid.readyState >= 2 && vid.videoWidth > 0 && !vid.error) {
                  return {
                    id: child.id,
                    name: child.name,
                    kind: 'video',
                    video: vid,
                    width: vid.videoWidth,
                    height: vid.videoHeight,
                  };
                }
                return { id: child.id, name: child.name, kind: 'nosignal', width: 640, height: 360 };
              }
              if (child.type === 'image') {
                const img = reg.images.get(child.id);
                if (img && img.complete && img.naturalWidth > 0) {
                  return {
                    id: child.id,
                    name: child.name,
                    kind: 'image',
                    image: img,
                    width: img.naturalWidth,
                    height: img.naturalHeight,
                  };
                }
                return { id: child.id, name: child.name, kind: 'nosignal', width: 640, height: 360 };
              }
              if (child.type === 'omt') {
                const omtCanvas = reg.omtCanvases?.get(child.id);
                if (omtCanvas && omtCanvas.width > 0 && omtCanvas.height > 0) {
                  return {
                    id: child.id,
                    name: child.name,
                    kind: 'canvas',
                    canvas: omtCanvas,
                    width: omtCanvas.width,
                    height: omtCanvas.height,
                  };
                }
                return { id: child.id, name: child.name, kind: 'nosignal', width: 640, height: 360 };
              }
              return {
                id: child.id,
                name: child.name,
                kind: 'procedural',
                width: 320,
                height: 180,
                renderProcedural: (targetCtx, cw, ch) => {
                  renderInputToContext(targetCtx, cw, ch, child, s.inputs, reg, timeMs, new Set(nextVisited), 'cover');
                },
              };
            }
          );
        });
      }

      const frameCost = performance.now() - frameStart;
      const tracker = perfTrackerRef.current;
      tracker.frames += 1;
      tracker.costMs += frameCost;
      const nowMs = performance.now();
      const elapsed = nowMs - tracker.lastSampleMs;
      if (elapsed >= 1000) {
        tracker.fps = Math.max(1, Math.round((tracker.frames * 1000) / elapsed));
        const avgFrameMs = tracker.costMs / Math.max(1, tracker.frames);
        const frameBudgetMs = 1000 / Math.max(15, s.targetFps || 30);
        tracker.renderTimePercent = Math.max(
          0,
          Math.min(100, Math.round((avgFrameMs / frameBudgetMs) * 100))
        );
        tracker.gpuPercent = Math.max(1, Math.min(99, Math.round((avgFrameMs / 16.67) * 100)));
        tracker.frames = 0;
        tracker.costMs = 0;
        tracker.lastSampleMs = nowMs;
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Recording Timer & Streaming Timer
  useEffect(() => {
    if (!isRecording) {
      setRecordingSeconds(0);
      return;
    }
    const t = window.setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [isRecording]);

  useEffect(() => {
    if (!isStreaming) {
      setStreamSeconds(0);
      return;
    }
    const t = window.setInterval(() => setStreamSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [isStreaming]);

  useEffect(() => {
    if (!isVerticalStreaming) {
      setVerticalStreamSeconds(0);
      return;
    }
    const t = window.setInterval(() => setVerticalStreamSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [isVerticalStreaming]);

  useEffect(() => {
    if (!isVerticalRecording) {
      setVerticalRecordingSeconds(0);
      return;
    }
    const t = window.setInterval(() => setVerticalRecordingSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [isVerticalRecording]);

  // Local system clock ticker
  useEffect(() => {
    const t = window.setInterval(() => {
      setSystemTimeStr(
        new Date().toLocaleTimeString([], {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  // Production elapsed clock ticker (controlled by Start/Stop)
  useEffect(() => {
    if (!isProductionRunning) return;
    const t = window.setInterval(() => {
      setProductionSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(t);
  }, [isProductionRunning]);

  // Pause video or audio file when switching/cutting from Program to Preview
  const pauseInputPlayback = useCallback((id: string) => {
    const vid = registryRef.current.videos.get(id);
    if (vid && !vid.paused) vid.pause();
    const aud = audiosRef.current.get(id);
    if (aud && !aud.paused) aud.pause();
    setInputs((prev) =>
      prev.map((inp) =>
        inp.id === id &&
        (inp.type === 'video' ||
          inp.type === 'audio' ||
          inp.type === 'dvd' ||
          inp.type === 'list')
          ? { ...inp, isPlaying: false }
          : inp
      )
    );
  }, []);

  // Auto-unmute an input card's volume immediately (used by Cut & Quick Play)
  const unmuteInputCard = useCallback((id: string) => {
    const target = stateRef.current.inputs.find((i) => i.id === id);
    if (!target || !inputHasAudio(target)) return;
    const nextAudio = {
      ...target.audio,
      muted: false,
      volume: target.audio.volume > 0 ? target.audio.volume : 0.85,
    };
    audioEngine.syncChannel(id, nextAudio, {
      isProgramActive: true,
      anySoloActive: stateRef.current.inputs.some((i) => i.audio.solo),
    });
    if (target.audio.muted || target.audio.volume <= 0) {
      setInputs((prev) =>
        prev.map((inp) => (inp.id === id ? { ...inp, audio: nextAudio } : inp))
      );
    }
  }, []);

  // Auto-play any video (or audio on Cut/Quick Play) that transitions to Program
  const startProgramVideoPlayback = useCallback((id: string, autoUnmute = false) => {
    const target = stateRef.current.inputs.find((i) => i.id === id);
    if (!target) return;
    const effectiveAudio =
      autoUnmute && inputHasAudio(target)
        ? {
            ...target.audio,
            muted: false,
            volume: target.audio.volume > 0 ? target.audio.volume : 0.85,
          }
        : target.audio;

    if (target.type === 'audio' && autoUnmute) {
      const aud = audiosRef.current.get(id);
      if (aud) {
        audioEngine.attachMediaElement(id, aud);
        audioEngine.syncChannel(id, effectiveAudio, {
          isProgramActive: true,
          anySoloActive: stateRef.current.inputs.some((i) => i.audio.solo),
        });
        if (aud.paused) {
          aud.play().catch(() => {
            setInputs((prev) =>
              prev.map((inp) => (inp.id === id ? { ...inp, isPlaying: false } : inp))
            );
          });
        }
        setInputs((prev) =>
          prev.map((inp) => (inp.id === id ? { ...inp, isPlaying: true, audio: effectiveAudio } : inp))
        );
      }
      return;
    }

    if (target.type !== 'video' && target.type !== 'dvd' && target.type !== 'list') return;
    const vid = registryRef.current.videos.get(id);
    if (!vid || vid.srcObject) return;
    const altEntry = videoAltAudioRef.current.get(id);
    if (altEntry) {
      audioEngine.attachMediaElement(id, altEntry.audio);
    } else {
      audioEngine.attachMediaElement(id, vid);
    }
    audioEngine.syncChannel(id, effectiveAudio, {
      isProgramActive: true,
      anySoloActive: stateRef.current.inputs.some((i) => i.audio.solo),
    });
    if (vid.paused) {
      vid.play().catch(() => {
        setInputs((prev) =>
          prev.map((inp) => (inp.id === id ? { ...inp, isPlaying: false } : inp))
        );
      });
    }
    setInputs((prev) =>
      prev.map((inp) =>
        inp.id === id
          ? { ...inp, isPlaying: true, ...(autoUnmute && inputHasAudio(inp) ? { audio: effectiveAudio } : {}) }
          : inp
      )
    );
  }, []);

  // Switcher Actions
  const handleCut = useCallback(() => {
    audioEngine.ensureContext();
    if (autoAnimRef.current) {
      cancelAnimationFrame(autoAnimRef.current);
      autoAnimRef.current = null;
    }
    setActiveReplay(null);
    setActiveTransition(null);
    setTransitionDriver(null);
    setAutoTransitionProgress(0);
    setTransitionFromId(null);
    setTransitionToId(null);
    if (programId !== previewId) {
      pauseInputPlayback(programId);
    }
    unmuteInputCard(previewId);
    startProgramVideoPlayback(previewId, true);
    setProgramId((prevPgm) => {
      const nextPgm = previewId;
      setPreviewId(prevPgm);
      return nextPgm;
    });
  }, [previewId, programId, pauseInputPlayback, unmuteInputCard, startProgramVideoPlayback]);

  const handleCutDirectToProgram = useCallback(
    (targetId: string) => {
      audioEngine.ensureContext();
      unmuteInputCard(targetId);
      if (targetId === programId) {
        startProgramVideoPlayback(targetId, true);
        return;
      }
      if (autoAnimRef.current) {
        cancelAnimationFrame(autoAnimRef.current);
        autoAnimRef.current = null;
      }
      setActiveReplay(null);
      setActiveTransition(null);
      setTransitionDriver(null);
      setAutoTransitionProgress(0);
      setTransitionFromId(null);
      setTransitionToId(null);
      pauseInputPlayback(programId);
      startProgramVideoPlayback(targetId, true);
      setPreviewId(programId);
      setProgramId(targetId);
    },
    [programId, pauseInputPlayback, unmuteInputCard, startProgramVideoPlayback]
  );

  const runTransition = useCallback(
    (type: TransitionType, indicator: TransitionType | 'auto') => {
      audioEngine.ensureContext();
      if (type === 'cut') {
        handleCut();
        return;
      }
      if (autoAnimRef.current) {
        cancelAnimationFrame(autoAnimRef.current);
      }
      setTransitionType(type);
      setActiveTransition(indicator);
      setActiveReplay(null);
      setTransitionDriver('auto');
      setAutoTransitionProgress(0);
      const fromId = programId;
      const toId = previewId;
      setTransitionFromId(fromId);
      setTransitionToId(toId);

      const start = performance.now();
      const dur = Math.max(120, transitionDuration);

      const step = (now: number) => {
        const p = Math.min(1, (now - start) / dur);
        // Smooth cubic ease in-out — drives autoTransitionProgress without moving the T-Bar
        const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        setAutoTransitionProgress(eased);
        if (p < 1) {
          autoAnimRef.current = requestAnimationFrame(step);
        } else {
          autoAnimRef.current = null;
          if (fromId !== toId) pauseInputPlayback(fromId);
          startProgramVideoPlayback(toId);
          setProgramId(toId);
          setPreviewId(fromId);
          setTransitionFromId(null);
          setTransitionToId(null);
          setAutoTransitionProgress(0);
          setTransitionDriver(null);
          setActiveTransition(null);
        }
      };

      autoAnimRef.current = requestAnimationFrame(step);
    },
    [programId, previewId, transitionDuration, handleCut, pauseInputPlayback, startProgramVideoPlayback]
  );

  const handleAutoTransition = useCallback(() => {
    runTransition(transitionType, 'auto');
  }, [runTransition, transitionType]);

  const handleRunTransition = useCallback(
    (type: TransitionType) => {
      runTransition(type, type);
    },
    [runTransition]
  );

  const handleQuickPlay = useCallback(
    (targetId: string) => {
      audioEngine.ensureContext();
      unmuteInputCard(targetId);
      if (targetId === programId) {
        startProgramVideoPlayback(targetId, true);
        return;
      }
      if (transitionType === 'cut') {
        handleCutDirectToProgram(targetId);
        return;
      }
      if (autoAnimRef.current) {
        cancelAnimationFrame(autoAnimRef.current);
      }
      setActiveReplay(null);
      setActiveTransition(transitionType);
      setTransitionDriver('auto');
      setAutoTransitionProgress(0);
      const fromId = programId;
      setTransitionFromId(fromId);
      setTransitionToId(targetId);

      const start = performance.now();
      const dur = Math.max(120, transitionDuration);

      const step = (now: number) => {
        const p = Math.min(1, (now - start) / dur);
        const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        setAutoTransitionProgress(eased);
        if (p < 1) {
          autoAnimRef.current = requestAnimationFrame(step);
        } else {
          autoAnimRef.current = null;
          if (fromId !== targetId) pauseInputPlayback(fromId);
          startProgramVideoPlayback(targetId, true);
          setProgramId(targetId);
          setPreviewId(fromId);
          setTransitionFromId(null);
          setTransitionToId(null);
          setAutoTransitionProgress(0);
          setTransitionDriver(null);
          setActiveTransition(null);
        }
      };

      autoAnimRef.current = requestAnimationFrame(step);
    },
    [
      programId,
      transitionDuration,
      transitionType,
      handleCutDirectToProgram,
      pauseInputPlayback,
      unmuteInputCard,
      startProgramVideoPlayback,
    ]
  );

  const openNativeOrModalExternal = useCallback(
    async (fullscreen: boolean) => {
      if (window.switchboardDesktop?.openExternalDisplay) {
        if (isExternalOpen) {
          await window.switchboardDesktop.closeExternalDisplay().catch(() => {});
          setIsExternalFullscreen(false);
          setIsExternalOpen(false);
          showToast('External display closed');
          return;
        }
        // Ensure NDI Output 1 is active so the native external monitor receives the live feed smoothly
        if (!studioPreferences.ndiEnabled || studioPreferences.ndiOutput1Enabled === false) {
          setStudioPreferences((prev) => ({
            ...prev,
            ndiEnabled: true,
            ndiOutput1Enabled: true,
          }));
        }
        // Fullscreen 1 is always Secondary Monitor / Audience Output
        const targetDisplayLabel =
          studioPreferences.fullscreen1Display ||
          studioPreferences.fullscreenDisplay ||
          'Display 2';
        const match = targetDisplayLabel.match(/(\d+)/);
        const displayIndex = match ? Math.max(0, parseInt(match[1], 10) - 1) : 1;
        const customBounds = studioPreferences.customPositionEnabled
          ? {
              x: studioPreferences.positionX,
              y: studioPreferences.positionY,
              width: Math.max(320, studioPreferences.positionW),
              height: Math.max(240, studioPreferences.positionH),
            }
          : null;
        const res = await window.switchboardDesktop.openExternalDisplay({
          displayIndex,
          sourceUrl: `${window.location.origin}/ndi?view=output1`,
          customBounds,
          hideCursor: studioPreferences.hideCursor,
          onTop: studioPreferences.onTop,
        });
        if (res.ok) {
          setIsExternalOpen(true);
          setIsExternalFullscreen(true);
          showToast(`Audience output opened on ${targetDisplayLabel} (Fullscreen 1)`);
          return;
        }
      }
      if (isExternalOpen && (isExternalFullscreen || !fullscreen)) {
        setIsExternalFullscreen(false);
        setIsExternalOpen(false);
      } else {
        setIsExternalOpen(true);
        setIsExternalFullscreen(fullscreen);
      }
    },
    [
      isExternalOpen,
      isExternalFullscreen,
      studioPreferences.ndiEnabled,
      studioPreferences.ndiOutput1Enabled,
      studioPreferences.fullscreen1Display,
      studioPreferences.fullscreenDisplay,
      studioPreferences.customPositionEnabled,
      studioPreferences.positionX,
      studioPreferences.positionY,
      studioPreferences.positionW,
      studioPreferences.positionH,
      studioPreferences.hideCursor,
      studioPreferences.onTop,
      showToast,
    ]
  );

  const handleFullscreenExternal = useCallback(() => {
    void openNativeOrModalExternal(true);
  }, [openNativeOrModalExternal]);

  const handleChangeAudienceSource = useCallback(
    (source: string) => {
      setStudioPreferences((prev) => ({
        ...prev,
        audienceOutputSource: source,
        ...(source === 'program'
          ? { output1Source: 'Output' as const }
          : source === 'preview'
          ? { output1Source: 'Preview' as const }
          : {}),
      }));
      if (source === 'program') {
        showToast('Audience / Secondary Display → Program');
      } else if (source === 'preview') {
        showToast('Audience / Secondary Display → Preview');
      } else {
        const found = inputs.find((inp) => inp.id === source);
        showToast(
          found
            ? `Audience / Secondary Display → ${found.number}. ${found.name}`
            : 'Audience / Secondary Display source updated'
        );
      }
    },
    [inputs, showToast]
  );

  const handleToggleExternal = useCallback(() => {
    void openNativeOrModalExternal(false);
  }, [openNativeOrModalExternal]);

  const handleTBarChange = useCallback(
    (val: number) => {
      audioEngine.ensureContext();
      if (autoAnimRef.current) {
        cancelAnimationFrame(autoAnimRef.current);
        autoAnimRef.current = null;
      }
      setAutoTransitionProgress(0);
      setActiveTransition(null);
      setActiveReplay(null);

      const origin = tBarOriginRef.current;
      const progress = origin === 'top' ? val : 1 - val;

      const isContinuingTBar = transitionDriver === 'tbar' && transitionFromId && transitionToId;
      const fromId = isContinuingTBar ? transitionFromId : programId;
      const toId = isContinuingTBar ? transitionToId : previewId;

      if (progress >= 0.99) {
        if (fromId !== toId) pauseInputPlayback(fromId);
        startProgramVideoPlayback(toId);
        setProgramId(toId);
        setPreviewId(fromId);
        const nextOrigin = origin === 'top' ? 'bottom' : 'top';
        tBarOriginRef.current = nextOrigin;
        setTBarValue(nextOrigin === 'bottom' ? 1 : 0);
        setTBarProgress(0);
        setTransitionFromId(null);
        setTransitionToId(null);
        setTransitionDriver(null);
      } else if (progress <= 0.01) {
        setTBarValue(origin === 'top' ? 0 : 1);
        setTBarProgress(0);
        setTransitionFromId(null);
        setTransitionToId(null);
        setTransitionDriver(null);
      } else {
        if (!isContinuingTBar) {
          setTransitionFromId(fromId);
          setTransitionToId(toId);
        }
        setTransitionDriver('tbar');
        setTBarValue(val);
        setTBarProgress(progress);
      }
    },
    [
      programId,
      previewId,
      transitionDriver,
      transitionFromId,
      transitionToId,
      pauseInputPlayback,
      startProgramVideoPlayback,
    ]
  );

  const handleToggleOverlay = useCallback((ch: OverlayChannelNumber) => {
    audioEngine.ensureContext();
    setOverlays((prev) =>
      prev.map((o) => (o.channel === ch ? { ...o, active: !o.active } : o))
    );
  }, []);

  const handleAssignAndToggleOverlay = useCallback((inputId: string, ch: OverlayChannelNumber) => {
    audioEngine.ensureContext();
    let turningOn = true;
    setOverlays((prev) =>
      prev.map((o) => {
        if (o.channel !== ch) return o;
        if (o.inputId === inputId) {
          turningOn = !o.active;
          return { ...o, active: turningOn };
        }
        turningOn = true;
        return { ...o, inputId, active: true };
      })
    );
    // Trigger GT Title entrance animation whenever a GT Title overlay goes live
    if (turningOn) {
      const now = performance.now();
      setInputs((prev) =>
        prev.map((inp) =>
          inp.id === inputId && inp.type === 'title' && inp.titleConfig?.gtMode
            ? {
                ...inp,
                titleConfig: {
                  ...inp.titleConfig,
                  gtAnimationState: 'in',
                  gtAnimationTriggerMs: now,
                },
              }
            : inp
        )
      );
    }
  }, []);

  const handleUpdateOverlay = useCallback(
    (ch: OverlayChannelNumber, patch: Partial<OverlayChannelState>) => {
      setOverlays((prev) => prev.map((o) => (o.channel === ch ? { ...o, ...patch } : o)));
    },
    []
  );

  const handleUpdateInput = useCallback(
    (id: string, updater: (inp: BroadcastInput) => BroadcastInput) => {
      setInputs((prev) => prev.map((inp) => (inp.id === id ? updater(inp) : inp)));
    },
    []
  );

  const handleBrowseRecordStorage = useCallback(async () => {
    if (window.switchboardDesktop?.pickRecordingFolder) {
      try {
        const picked = await window.switchboardDesktop.pickRecordingFolder();
        if (picked.ok && picked.folderPath) {
          recordDirectoryHandleRef.current = null;
          setRecordConfig((prev) => ({
            ...prev,
            folderPath: picked.folderPath,
            storageLabel: picked.label || picked.folderPath || prev.storageLabel,
          }));
          void refreshFreeDiskSpace(picked.folderPath);
          showToast(`Recording folder set: ${picked.label || picked.folderPath}`);
        }
        return;
      } catch {
        // Fall through to browser picker
      }
    }

    const pickerWindow = window as Window & {
      showDirectoryPicker?: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
    };
    if (typeof pickerWindow.showDirectoryPicker === 'function') {
      try {
        const handle = await pickerWindow.showDirectoryPicker({ mode: 'readwrite' });
        recordDirectoryHandleRef.current = handle;
        setRecordConfig((prev) => ({ ...prev, storageLabel: handle.name }));
        showToast(`Recording folder set: ${handle.name}`);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }

    const input = document.createElement('input');
    input.type = 'file';
    (input as HTMLInputElement & { webkitdirectory?: boolean }).webkitdirectory = true;
    input.onchange = () => {
      const first = input.files?.[0] as (File & { webkitRelativePath?: string }) | undefined;
      const folderName = first?.webkitRelativePath?.split('/')[0];
      if (folderName) {
        recordDirectoryHandleRef.current = null;
        setRecordConfig((prev) => ({
          ...prev,
          storageLabel: `${folderName} (Browser Downloads fallback)`,
        }));
        showToast(`Selected folder label: ${folderName}`);
      }
    };
    input.click();
  }, [refreshFreeDiskSpace, showToast]);

  // Recording Handler (Direct-to-Disk FFmpeg /ws/record for MP4/MKV/MOV/AVI/FLV/MPG & Desktop, with Browser MediaRecorder fallback)
  const handleToggleRecording = useCallback(async () => {
    audioEngine.ensureContext();
    if (isRecording && directRecordingActiveRef.current) {
      directRecordingActiveRef.current = false;
      directDiskRecorder.stop();
      if (recordMirrorRafRef.current !== null) {
        cancelAnimationFrame(recordMirrorRafRef.current);
        recordMirrorRafRef.current = null;
      }
      directRecordStreamRef.current?.getTracks().forEach((t) => t.stop());
      directRecordStreamRef.current = null;
      setIsRecording(false);
      void refreshFreeDiskSpace(recordConfig.folderPath);
      return;
    }

    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      if (recordMirrorRafRef.current !== null) {
        cancelAnimationFrame(recordMirrorRafRef.current);
        recordMirrorRafRef.current = null;
      }
      setIsRecording(false);
      return;
    }

    const sourceCanvas =
      recordConfig.type === 'iso-preview' ? previewCanvasRef.current : programCanvasRef.current;
    if (!sourceCanvas && recordConfig.type !== 'audio-only') return;

    try {
      const audioStream = audioEngine.getRecordingAudioStream();
      const tracks: MediaStreamTrack[] = [];
      let scaledVideoStream: MediaStream | null = null;

      if (recordConfig.type !== 'audio-only' && sourceCanvas) {
        const [wStr, hStr] = recordConfig.resolution.split('x');
        const targetW = parseInt(wStr, 10) || sourceCanvas.width;
        const targetH = parseInt(hStr, 10) || sourceCanvas.height;

        if (targetW !== sourceCanvas.width || targetH !== sourceCanvas.height) {
          const recCanvas = document.createElement('canvas');
          recCanvas.width = targetW;
          recCanvas.height = targetH;
          const rctx = recCanvas.getContext('2d');
          const mirrorLoop = () => {
            if (rctx) {
              rctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
            }
            recordMirrorRafRef.current = requestAnimationFrame(mirrorLoop);
          };
          mirrorLoop();
          scaledVideoStream = recCanvas.captureStream(30);
        } else {
          scaledVideoStream = sourceCanvas.captureStream(30);
        }
        tracks.push(...scaledVideoStream.getVideoTracks());
      }

      if (audioStream) {
        tracks.push(...audioStream.getAudioTracks());
      }
      if (tracks.length === 0) {
        showToast('No video or audio tracks available to record');
        return;
      }

      const combined = new MediaStream(tracks);
      const targetBitrate =
        recordConfig.type === 'high-bitrate'
          ? Math.max(recordConfig.bitrateKbps, 12000)
          : recordConfig.bitrateKbps;

      // Prefer Direct-to-Disk FFmpeg recording for desktop app or non-WebM formats (MP4/MKV/MOV/AVI/FLV/MPG)
      const isFfmpegFormat = !recordConfig.format.startsWith('webm');
      const preferDirectDisk =
        recordConfig.type !== 'audio-only' &&
        (Boolean(window.switchboardDesktop?.isDesktop) || isFfmpegFormat);

      if (preferDirectDisk) {
        const diskRes = await directDiskRecorder.start({
          stream: combined,
          format: recordConfig.format,
          bitrateKbps: targetBitrate,
          filenamePrefix: recordConfig.filenamePrefix,
          folderPath: recordConfig.folderPath,
          onStatus: (st) => {
            if (typeof st.freeBytes === 'number') {
              setFreeDiskBytes(st.freeBytes);
            }
            if (!st.active && st.fileName) {
              showToast(`Saved to disk: ${st.fileName}`);
            } else if (st.error) {
              showToast(st.error);
            }
          },
        });
        if (diskRes.ok) {
          directRecordingActiveRef.current = true;
          directRecordStreamRef.current = scaledVideoStream;
          setIsRecording(true);
          showToast(
            `Direct FFmpeg recording started -> ${diskRes.fileName || recordConfig.format.toUpperCase()}`
          );
          return;
        }
      }

      let candidates: string[];
      let preferredExt: string;

      if (recordConfig.type === 'audio-only') {
        candidates = ['audio/webm;codecs=opus', 'audio/webm'];
        preferredExt = 'webm';
      } else {
        switch (recordConfig.format) {
          case 'mp4-h264':
            candidates = [
              'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
              'video/mp4',
              'video/webm;codecs=h264,opus',
              'video/webm',
            ];
            preferredExt = 'mp4';
            break;
          case 'mkv':
            candidates = [
              'video/x-matroska;codecs=avc1,opus',
              'video/x-matroska',
              'video/webm;codecs=vp9,opus',
              'video/webm',
            ];
            preferredExt = 'mkv';
            break;
          case 'avi':
            candidates = [
              'video/x-msvideo',
              'video/webm;codecs=vp9,opus',
              'video/webm;codecs=h264,opus',
              'video/webm',
            ];
            preferredExt = 'avi';
            break;
          case 'flv':
            candidates = [
              'video/x-flv',
              'video/webm;codecs=h264,opus',
              'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
              'video/webm',
            ];
            preferredExt = 'flv';
            break;
          case 'mov':
            candidates = [
              'video/quicktime',
              'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
              'video/mp4',
              'video/webm;codecs=h264,opus',
              'video/webm',
            ];
            preferredExt = 'mov';
            break;
          case 'mpg':
            candidates = [
              'video/mpeg',
              'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
              'video/webm;codecs=h264,opus',
              'video/webm',
            ];
            preferredExt = 'mpg';
            break;
          case 'webm-h264':
            candidates = ['video/webm;codecs=h264,opus', 'video/webm;codecs=vp9,opus', 'video/webm'];
            preferredExt = 'webm';
            break;
          case 'webm-vp8':
            candidates = ['video/webm;codecs=vp8,opus', 'video/webm'];
            preferredExt = 'webm';
            break;
          default:
            candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
            preferredExt = 'webm';
            break;
        }
      }

      const mimeType = candidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
      const fileExt = preferredExt;

      const rec = new MediaRecorder(combined, {
        mimeType,
        ...(recordConfig.type === 'audio-only'
          ? { audioBitsPerSecond: 192000 }
          : { videoBitsPerSecond: targetBitrate * 1000 }),
      });

      recordedChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        if (recordMirrorRafRef.current !== null) {
          cancelAnimationFrame(recordMirrorRafRef.current);
          recordMirrorRafRef.current = null;
        }
        scaledVideoStream?.getTracks().forEach((t) => t.stop());

        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        const safePrefix =
          recordConfig.filenamePrefix.trim().replace(/[^a-zA-Z0-9_-]+/g, '_') ||
          'Switchboard_PGM';
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `${safePrefix}_${stamp}.${fileExt}`;

        const dirHandle = recordDirectoryHandleRef.current;
        if (dirHandle) {
          try {
            const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(blob);
            await writable.close();
            showToast(`Recording saved to ${dirHandle.name}/${filename}`);
            return;
          } catch {
            // Fall through to standard browser download
          }
        }

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        showToast(`Recording saved (.${fileExt})`);
      };

      rec.start(1000);
      mediaRecorderRef.current = rec;
      setIsRecording(true);
      showToast(
        `Recording started (${recordConfig.type === 'audio-only' ? 'Audio' : recordConfig.resolution} · .${fileExt})`
      );
    } catch {
      if (recordMirrorRafRef.current !== null) {
        cancelAnimationFrame(recordMirrorRafRef.current);
        recordMirrorRafRef.current = null;
      }
      showToast('Recording unavailable in this browser context');
    }
  }, [isRecording, recordConfig, refreshFreeDiskSpace, showToast]);

  const handleToggleStreaming = useCallback(async () => {
    audioEngine.ensureContext();
    if (
      isStreaming ||
      mainStreamState === 'connecting' ||
      mainStreamCtrlRef.current ||
      mainStreamCtrlsRef.current.size > 0
    ) {
      const ctrls: BroadcastStreamController[] = [];
      if (mainStreamCtrlRef.current) {
        ctrls.push(mainStreamCtrlRef.current);
        mainStreamCtrlRef.current = null;
      }
      mainStreamCtrlsRef.current.forEach((c) => ctrls.push(c));
      mainStreamCtrlsRef.current.clear();
      await Promise.allSettled(ctrls.map((c) => c.stop()));
      clearAllSlotErrorResets();
      setSlotStreamStates({});
      setSlotStreamHealth({});
      setIsStreaming(false);
      setMainStreamState('idle');
      setMainStreamMessage('Stream ended');
      showToast(
        ctrls.length > 1
          ? `Multi-stream ended (${ctrls.length} destinations)`
          : `Stream ended (${streamConfig.destinationName})`
      );
      return;
    }

    const canvas = programCanvasRef.current;
    if (!canvas) return;

    const enabledSlots = streamSlots.filter((s) => s.enabled);
    const targetSlots = enabledSlots.length > 0 ? enabledSlots : [streamConfig];

    setMainStreamState('connecting');
    setMainStreamMessage(
      targetSlots.length > 1
        ? `Connecting ${targetSlots.length} simultaneous destinations...`
        : `Establishing ingest connection (${targetSlots[0].destinationName})...`
    );
    const initialStates: Record<string, StreamConnectionState> = {};
    targetSlots.forEach((s) => {
      cancelSlotErrorReset(s.id);
      initialStates[s.id] = 'connecting';
    });
    setSlotStreamStates(initialStates);

    const audioStream = audioEngine.getRecordingAudioStream();
    const results = await Promise.allSettled(
      targetSlots.map(async (slot) => {
        const ctrl = await startBroadcastStream({
          canvas,
          audioStream,
          rtmpUrl: slot.rtmpUrl,
          whipUrl: slot.whipUrl,
          transportMode: slot.transportMode,
          streamKey: slot.streamKey,
          fps: slot.fps,
          bitrateKbps: slot.bitrateKbps,
          onHealth: (health) => {
            setSlotStreamHealth((prev) =>
              prev[slot.id] === health ? prev : { ...prev, [slot.id]: health }
            );
          },
          onStatus: (state, message) => {
            if (state === 'error') {
              setSlotStreamHealth((prev) => ({ ...prev, [slot.id]: 'error' }));
              scheduleSlotErrorReset(slot.id);
            } else if (state === 'idle') {
              cancelSlotErrorReset(slot.id);
              setSlotStreamHealth((prev) => {
                const next = { ...prev };
                delete next[slot.id];
                return next;
              });
            }
            setSlotStreamStates((prev) => {
              const next = { ...prev };
              if (state === 'idle') {
                delete next[slot.id];
              } else {
                next[slot.id] = state;
              }
              const liveRemaining = Object.values(next).filter((st) => st === 'live').length;
              if (state === 'error') {
                mainStreamCtrlsRef.current.delete(slot.id);
                if (studioPreferences.alertsEnabled && studioPreferences.alertOnStreamDrop) {
                  triggerAlertToast(
                    `stream-drop-${slot.id}`,
                    `Alert: Stream dropped on ${slot.destinationName}`
                  );
                }
              } else if (state === 'idle') {
                mainStreamCtrlsRef.current.delete(slot.id);
              }
              if (liveRemaining === 0 && state !== 'connecting' && state !== 'live') {
                setIsStreaming(false);
                setMainStreamState(state);
                setMainStreamMessage(message);
              }
              return next;
            });
          },
        });
        cancelSlotErrorReset(slot.id);
        mainStreamCtrlsRef.current.set(slot.id, ctrl);
        setSlotStreamStates((prev) => ({ ...prev, [slot.id]: 'live' }));
        setSlotStreamHealth((prev) => ({ ...prev, [slot.id]: 'strong' }));
        return { slot, ctrl };
      })
    );

    const succeeded = results.filter(
      (
        r
      ): r is PromiseFulfilledResult<{ slot: StreamSlotConfig; ctrl: BroadcastStreamController }> =>
        r.status === 'fulfilled'
    );
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

    if (succeeded.length > 0) {
      mainStreamCtrlRef.current = succeeded[0].value.ctrl;
      setIsStreaming(true);
      setMainStreamState('live');
      const liveNames = succeeded.map((s) => s.value.slot.destinationName).join(' + ');
      setMainStreamMessage(
        failed.length > 0
          ? `Live on ${succeeded.length}/${targetSlots.length} (${liveNames})`
          : `Live -> ${liveNames}`
      );
      showToast(
        succeeded.length > 1
          ? `Multi-stream live (${succeeded.length} channels): ${liveNames}`
          : `Live ${succeeded[0].value.ctrl.transport.toUpperCase()} stream active -> ${liveNames}`
      );
    } else {
      const firstErr =
        failed[0]?.reason instanceof Error
          ? failed[0].reason.message
          : 'Unable to start live stream.';
      mainStreamCtrlRef.current = null;
      mainStreamCtrlsRef.current.clear();
      clearAllSlotErrorResets();
      setSlotStreamStates({});
      setSlotStreamHealth({});
      setIsStreaming(false);
      setMainStreamState('idle');
      setMainStreamMessage(firstErr);
      showToast(firstErr);
    }
  }, [
    isStreaming,
    mainStreamState,
    streamSlots,
    streamConfig,
    studioPreferences.alertsEnabled,
    studioPreferences.alertOnStreamDrop,
    triggerAlertToast,
    showToast,
    cancelSlotErrorReset,
    clearAllSlotErrorResets,
    scheduleSlotErrorReset,
  ]);

  const handleToggleStreamSlotEnabled = useCallback((slotId: string) => {
    setStreamSlots((prev) => {
      const next = prev.map((s) => (s.id === slotId ? { ...s, enabled: !s.enabled } : s));
      try {
        localStorage.setItem(STREAM_SLOTS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleStopAllStreams = useCallback(async () => {
    const ctrls: BroadcastStreamController[] = [];
    if (mainStreamCtrlRef.current) {
      ctrls.push(mainStreamCtrlRef.current);
      mainStreamCtrlRef.current = null;
    }
    mainStreamCtrlsRef.current.forEach((c) => ctrls.push(c));
    mainStreamCtrlsRef.current.clear();
    await Promise.allSettled(ctrls.map((c) => c.stop()));
    clearAllSlotErrorResets();
    setSlotStreamStates({});
    setSlotStreamHealth({});
    setIsStreaming(false);
    setMainStreamState('idle');
    setMainStreamMessage('All streams ended');
    if (ctrls.length > 0) {
      showToast(
        ctrls.length > 1
          ? `Stopped all ${ctrls.length} live streams`
          : `Stream ended (${streamConfig.destinationName})`
      );
    }
  }, [streamConfig.destinationName, showToast, clearAllSlotErrorResets]);

  const handleStartSelectedStreamSlots = useCallback(
    async (slotIds: string[]) => {
      audioEngine.ensureContext();
      const canvas = programCanvasRef.current;
      if (!canvas) return;

      const targets = streamSlots.filter(
        (s) =>
          slotIds.includes(s.id) &&
          !mainStreamCtrlsRef.current.has(s.id) &&
          slotStreamStates[s.id] !== 'connecting'
      );
      if (targets.length === 0) return;

      setMainStreamState((prev) => (prev === 'live' ? 'live' : 'connecting'));
      setSlotStreamStates((prev) => {
        const next = { ...prev };
        targets.forEach((s) => {
          cancelSlotErrorReset(s.id);
          next[s.id] = 'connecting';
        });
        return next;
      });

      const audioStream = audioEngine.getRecordingAudioStream();
      const results = await Promise.allSettled(
        targets.map(async (slot) => {
          const ctrl = await startBroadcastStream({
            canvas,
            audioStream,
            rtmpUrl: slot.rtmpUrl,
            whipUrl: slot.whipUrl,
            transportMode: slot.transportMode,
            streamKey: slot.streamKey,
            fps: slot.fps,
            bitrateKbps: slot.bitrateKbps,
            onHealth: (health) => {
              setSlotStreamHealth((prev) =>
                prev[slot.id] === health ? prev : { ...prev, [slot.id]: health }
              );
            },
            onStatus: (state, message) => {
              if (state === 'error') {
                setSlotStreamHealth((prev) => ({ ...prev, [slot.id]: 'error' }));
                scheduleSlotErrorReset(slot.id);
              } else if (state === 'idle') {
                cancelSlotErrorReset(slot.id);
                setSlotStreamHealth((prev) => {
                  const next = { ...prev };
                  delete next[slot.id];
                  return next;
                });
              }
              setSlotStreamStates((prev) => {
                const next = { ...prev };
                if (state === 'idle') {
                  delete next[slot.id];
                } else {
                  next[slot.id] = state;
                }
                const liveRemaining = Object.values(next).filter((st) => st === 'live').length;
                if (state === 'error') {
                  mainStreamCtrlsRef.current.delete(slot.id);
                  if (studioPreferences.alertsEnabled && studioPreferences.alertOnStreamDrop) {
                    triggerAlertToast(
                      `stream-drop-${slot.id}`,
                      `Alert: Stream dropped on ${slot.destinationName}`
                    );
                  }
                } else if (state === 'idle') {
                  mainStreamCtrlsRef.current.delete(slot.id);
                }
                if (liveRemaining === 0 && state !== 'connecting' && state !== 'live') {
                  setIsStreaming(false);
                  setMainStreamState(state);
                  setMainStreamMessage(message);
                }
                return next;
              });
            },
          });
          cancelSlotErrorReset(slot.id);
          mainStreamCtrlsRef.current.set(slot.id, ctrl);
          setSlotStreamStates((prev) => ({ ...prev, [slot.id]: 'live' }));
          setSlotStreamHealth((prev) => ({ ...prev, [slot.id]: 'strong' }));
          return { slot, ctrl };
        })
      );

      const succeeded = results.filter(
        (
          r
        ): r is PromiseFulfilledResult<{ slot: StreamSlotConfig; ctrl: BroadcastStreamController }> =>
          r.status === 'fulfilled'
      );
      const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

      if (succeeded.length > 0) {
        if (!mainStreamCtrlRef.current) {
          mainStreamCtrlRef.current = succeeded[0].value.ctrl;
        }
        setIsStreaming(true);
        setMainStreamState('live');
        const totalLive = mainStreamCtrlsRef.current.size;
        const names = succeeded.map((s) => s.value.slot.destinationName).join(' + ');
        setMainStreamMessage(
          totalLive > 1 ? `Live on ${totalLive} channels` : `Live -> ${names}`
        );
        showToast(
          succeeded.length > 1
            ? `Started ${succeeded.length} streams: ${names}`
            : `Stream live -> ${names}`
        );
      }
      if (failed.length > 0) {
        const firstErr =
          failed[0]?.reason instanceof Error
            ? failed[0].reason.message
            : 'Unable to start stream channel.';
        if (mainStreamCtrlsRef.current.size === 0) {
          setIsStreaming(false);
          setMainStreamState('error');
          setMainStreamMessage(firstErr);
        }
        setSlotStreamStates((prev) => {
          const next = { ...prev };
          targets.forEach((t, idx) => {
            if (results[idx]?.status === 'rejected') {
              next[t.id] = 'error';
              scheduleSlotErrorReset(t.id);
            }
          });
          return next;
        });
        showToast(firstErr);
      }
    },
    [
      streamSlots,
      slotStreamStates,
      studioPreferences.alertsEnabled,
      studioPreferences.alertOnStreamDrop,
      triggerAlertToast,
      showToast,
      cancelSlotErrorReset,
      scheduleSlotErrorReset,
    ]
  );

  const handleToggleSingleStreamSlot = useCallback(
    async (slotId: string) => {
      const existing = mainStreamCtrlsRef.current.get(slotId);
      const isActive = Boolean(existing) || slotStreamStates[slotId] === 'connecting';
      if (isActive) {
        if (existing) {
          mainStreamCtrlsRef.current.delete(slotId);
          if (mainStreamCtrlRef.current === existing) {
            const firstRemaining = mainStreamCtrlsRef.current.values().next().value ?? null;
            mainStreamCtrlRef.current = firstRemaining;
          }
          await existing.stop().catch(() => {});
        }
        setSlotStreamHealth((prev) => {
          const next = { ...prev };
          delete next[slotId];
          return next;
        });
        setSlotStreamStates((prev) => {
          const next = { ...prev };
          delete next[slotId];
          const liveRemaining = Object.values(next).filter((st) => st === 'live').length;
          const connectingRemaining = Object.values(next).filter((st) => st === 'connecting').length;
          if (liveRemaining === 0 && connectingRemaining === 0) {
            setIsStreaming(false);
            setMainStreamState('idle');
            setMainStreamMessage('Stream ended');
          }
          return next;
        });
        const found = streamSlots.find((s) => s.id === slotId);
        showToast(`Stopped stream: ${found?.destinationName || slotId}`);
        return;
      }
      await handleStartSelectedStreamSlots([slotId]);
    },
    [slotStreamStates, streamSlots, handleStartSelectedStreamSlots, showToast]
  );

  // Aitum Vertical Handlers (TikTok / Instagram / Shorts 9:16)
  const handleToggleVerticalStreaming = useCallback(async () => {
    audioEngine.ensureContext();
    const label =
      verticalConfig.platform === 'tiktok'
        ? 'TikTok Live'
        : verticalConfig.platform === 'instagram'
        ? 'Instagram Live'
        : 'YouTube Shorts Live';
    if (isVerticalStreaming || verticalStreamState === 'connecting' || verticalStreamCtrlRef.current) {
      const ctrl = verticalStreamCtrlRef.current;
      verticalStreamCtrlRef.current = null;
      await ctrl?.stop().catch(() => {});
      setIsVerticalStreaming(false);
      setVerticalStreamState('idle');
      setVerticalStreamMessage('Vertical stream stopped');
      showToast(`Vertical stream ended (${label})`);
      return;
    }

    const canvas = verticalCanvasRef.current;
    if (!canvas) return;
    setVerticalStreamState('connecting');
    setVerticalStreamMessage(`Connecting ${label}...`);

    try {
      const audioStream = audioEngine.getRecordingAudioStream();
      const ctrl = await startBroadcastStream({
        canvas,
        audioStream,
        rtmpUrl: verticalConfig.rtmpUrl,
        whipUrl: verticalConfig.whipUrl,
        transportMode: verticalConfig.transportMode,
        streamKey: verticalConfig.streamKey,
        fps: verticalConfig.fps,
        bitrateKbps: verticalConfig.bitrateKbps,
        onStatus: (state, message) => {
          setVerticalStreamState(state);
          setVerticalStreamMessage(message);
          if (state === 'error' || state === 'idle') {
            setIsVerticalStreaming(false);
            verticalStreamCtrlRef.current = null;
          }
        },
      });
      verticalStreamCtrlRef.current = ctrl;
      setIsVerticalStreaming(true);
      setVerticalStreamState('live');
      showToast(`Vertical ${ctrl.transport.toUpperCase()} active -> ${label}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start vertical stream.';
      verticalStreamCtrlRef.current = null;
      setIsVerticalStreaming(false);
      setVerticalStreamState('error');
      setVerticalStreamMessage(msg);
      showToast(msg);
    }
  }, [isVerticalStreaming, verticalStreamState, verticalConfig, showToast]);

  const handleToggleVerticalRecording = useCallback(() => {
    audioEngine.ensureContext();
    if (isVerticalRecording && verticalRecorderRef.current) {
      verticalRecorderRef.current.stop();
      setIsVerticalRecording(false);
      return;
    }
    const canvas = verticalCanvasRef.current;
    if (!canvas) return;
    try {
      const videoStream = canvas.captureStream(30);
      const audioStream = audioEngine.getRecordingAudioStream();
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
      if (audioStream) tracks.push(...audioStream.getAudioTracks());
      const combined = new MediaStream(tracks);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';

      const rec = new MediaRecorder(combined, {
        mimeType,
        videoBitsPerSecond: verticalConfig.bitrateKbps * 1000,
      });

      verticalChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) verticalChunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const blob = new Blob(verticalChunksRef.current, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Switchboard_Vertical_${verticalConfig.platform}_${new Date().toISOString().replace(/[:.]/g, '-')}.webm`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        showToast('Vertical 9:16 recording saved (.webm)');
      };

      rec.start(1000);
      verticalRecorderRef.current = rec;
      setIsVerticalRecording(true);
      showToast('Vertical 9:16 recording started');
    } catch {
      showToast('Vertical recording unavailable in this browser context');
    }
  }, [isVerticalRecording, verticalConfig.bitrateKbps, verticalConfig.platform, showToast]);

  const handleSaveVerticalBacktrack = useCallback(() => {
    const frames = verticalBufferRef.current;
    if (frames.length < 3) {
      showToast('Vertical Backtrack buffer needs a moment to capture');
      return;
    }
    const clipFrames = frames.slice(-60).map((f) => {
      const clone = document.createElement('canvas');
      clone.width = f.width;
      clone.height = f.height;
      clone.getContext('2d')?.drawImage(f, 0, 0);
      return clone;
    });

    try {
      const outCanvas = document.createElement('canvas');
      outCanvas.width = 540;
      outCanvas.height = 960;
      const octx = outCanvas.getContext('2d');
      if (!octx) return;
      octx.drawImage(clipFrames[0], 0, 0, 540, 960);

      const stream = outCanvas.captureStream(10);
      const mimeType = MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : '';
      const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Backtrack_9x16_${new Date().toISOString().replace(/[:.]/g, '-')}.webm`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        showToast(`Saved ${ (clipFrames.length / 10).toFixed(1) }s Vertical Backtrack clip`);
      };

      rec.start();
      let idx = 0;
      const timer = window.setInterval(() => {
        if (idx >= clipFrames.length) {
          window.clearInterval(timer);
          rec.stop();
          return;
        }
        octx.drawImage(clipFrames[idx], 0, 0, 540, 960);
        idx++;
      }, 100);
    } catch {
      showToast('Unable to export vertical backtrack clip');
    }
  }, [showToast]);

  const handleToggleVerticalLink = useCallback(() => {
    setVerticalConfig((prev) => {
      const nextLinked = !prev.linkedToProgram;
      const fallbackSrc = prev.sourceInputId || previewId || inputs[0]?.id || null;
      showToast(
        nextLinked ? 'Vertical linked to Main Program' : 'Vertical set to independent scene'
      );
      return {
        ...prev,
        linkedToProgram: nextLinked,
        sourceInputId: fallbackSrc,
      };
    });
  }, [inputs, previewId, showToast]);

  const handleToggleVerticalFit = useCallback(() => {
    setVerticalConfig((prev) => ({
      ...prev,
      fitMode: prev.fitMode === 'cover' ? 'contain' : 'cover',
    }));
  }, []);

  const handleCycleVerticalPlatform = useCallback(() => {
    const order: VerticalPlatform[] = ['tiktok', 'instagram', 'youtube-shorts'];
    const rtmpMap: Record<VerticalPlatform, string> = {
      tiktok: 'rtmp://push-rtmp-f5-tt.tiktokcdn.com/game',
      instagram: 'rtmps://live-upload.instagram.com:443/rtmp/',
      'youtube-shorts': 'rtmp://a.rtmp.youtube.com/live2',
    };
    setVerticalConfig((prev) => {
      const next = order[(order.indexOf(prev.platform) + 1) % order.length];
      return { ...prev, platform: next, rtmpUrl: rtmpMap[next] };
    });
  }, []);

  // Input Creation Handlers
  const isEmptyBlankSlot = useCallback(
    (inp: BroadcastInput) =>
      (inp.id === 'inp-blank-1' || inp.id === 'inp-blank-2') &&
      (inp.number === 1 || inp.number === 2) &&
      inp.type === 'colour' &&
      (inp.name === 'Blank 1' || inp.name === 'Blank 2'),
    []
  );

  const nextNumber = useMemo(() => {
    if (inputs.some((i) => i.number === 1 && isEmptyBlankSlot(i))) return 1;
    if (inputs.some((i) => i.number === 2 && isEmptyBlankSlot(i))) return 2;
    return inputs.reduce((max, i) => Math.max(max, i.number), 0) + 1;
  }, [inputs, isEmptyBlankSlot]);

  const addOrFillBlankInput = useCallback(
    (
      newInp: BroadcastInput,
      options?: { selectPreview?: boolean; insertAfterId?: string }
    ) => {
      const selectPreview = options?.selectPreview !== false;
      const currentInputs = stateRef.current.inputs;
      const blankByNumber = currentInputs.find(
        (i) => i.number === newInp.number && isEmptyBlankSlot(i)
      );
      const targetBlank =
        blankByNumber ||
        (newInp.number === 1 || newInp.number === 2
          ? currentInputs.find((i) => i.number === 1 && isEmptyBlankSlot(i)) ||
            currentInputs.find((i) => i.number === 2 && isEmptyBlankSlot(i))
          : undefined);

      if (targetBlank) {
        const replacedId = targetBlank.id;
        const slotNumber = targetBlank.number;
        setInputs((prev) =>
          prev.map((i) => (i.id === replacedId ? { ...newInp, number: slotNumber } : i))
        );
        setPreviewId((cur) =>
          cur === replacedId
            ? newInp.id
            : selectPreview && stateRef.current.programId !== replacedId
            ? newInp.id
            : cur
        );
        setProgramId((cur) => (cur === replacedId ? newInp.id : cur));
        setSelectedInputId(newInp.id);
        return;
      }

      setInputs((prev) => {
        if (options?.insertAfterId) {
          const idx = prev.findIndex((i) => i.id === options.insertAfterId);
          if (idx !== -1) {
            const next = [...prev];
            next.splice(idx + 1, 0, newInp);
            return next;
          }
        }
        return [...prev, newInp];
      });
      if (selectPreview) setPreviewId(newInp.id);
      setSelectedInputId(newInp.id);
    },
    [isEmptyBlankSlot]
  );

  const handleAddWebcam = async (
    deviceId: string,
    label: string,
    inputNumber?: number,
    cameraOptions?: CameraAddOptions
  ) => {
    audioEngine.ensureContext();
    const assignedNumber = inputNumber ?? nextNumber;

    const videoConstraints: MediaTrackConstraints = {};
    if (deviceId) videoConstraints.deviceId = { exact: deviceId };
    if (cameraOptions?.resolution) {
      const [wStr, hStr] = cameraOptions.resolution.split('x');
      const w = parseInt(wStr, 10);
      const h = parseInt(hStr, 10);
      if (Number.isFinite(w) && Number.isFinite(h)) {
        videoConstraints.width = { ideal: w };
        videoConstraints.height = { ideal: h };
      }
    }
    if (cameraOptions?.frameRate) {
      const match = cameraOptions.frameRate.match(/(\d+(?:\.\d+)?)/);
      if (match) {
        const fpsVal = parseFloat(match[1]);
        if (Number.isFinite(fpsVal) && fpsVal > 0) {
          videoConstraints.frameRate = { ideal: fpsVal };
        }
      }
    }

    let audioConstraint: boolean | MediaTrackConstraints = true;
    if (cameraOptions?.audioDevice === 'none') {
      audioConstraint = false;
    } else if (cameraOptions?.audioDevice && cameraOptions.audioDevice !== 'builtin') {
      audioConstraint = { deviceId: { exact: cameraOptions.audioDevice } };
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: Object.keys(videoConstraints).length > 0 ? videoConstraints : true,
        audio: audioConstraint,
      });
    } catch (firstErr) {
      // Fallback for USB capture cards / webcams that reject strict resolution, fps, or embedded audio constraints
      const errName = firstErr instanceof Error ? firstErr.name : '';
      if (errName === 'NotAllowedError') throw firstErr;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: deviceId ? { deviceId: { ideal: deviceId } } : true,
          audio: audioConstraint !== false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: deviceId ? { deviceId: { ideal: deviceId } } : true,
          audio: false,
        });
      }
    }
    const id = `inp-cam-${Date.now()}`;
    const vid = document.createElement('video');
    vid.srcObject = stream;
    vid.muted = true; // audio routed via Web Audio API
    vid.playsInline = true;
    await vid.play();

    registryRef.current.videos.set(id, vid);
    registryRef.current.streams.set(id, stream);
    const hasAudioTrack = stream.getAudioTracks().length > 0;
    if (hasAudioTrack) {
      audioEngine.attachMediaStream(id, stream);
    }

    const basePtz = DEFAULT_PTZ();
    const newInp: BroadcastInput = {
      id,
      number: assignedNumber,
      name: label.slice(0, 24),
      type: 'webcam',
      category: 'cameras',
      colorCorrection: DEFAULT_COLOR(),
      chromaKey: DEFAULT_CHROMA(false),
      ptz: cameraOptions?.mirror ? { ...basePtz, flipH: true } : basePtz,
      audio: { ...DEFAULT_AUDIO(false), muted: true },
      hasAudio: hasAudioTrack,
      mediaStatus: 'live',
      ...(cameraOptions?.deinterlace ? { interlaced: true } : {}),
    };
    addOrFillBlankInput(newInp);
    showToast(`Camera connected: ${newInp.name}`);
  };

  const handleAddAudioInput = async (deviceId: string, label: string, inputNumber?: number) => {
    audioEngine.ensureContext();
    const assignedNumber = inputNumber ?? nextNumber;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: deviceId ? { deviceId: { exact: deviceId } } : true,
      video: false,
    });
    const id = `inp-mic-${Date.now()}`;
    registryRef.current.streams.set(id, stream);
    const hasAudioTrack = stream.getAudioTracks().length > 0;
    if (hasAudioTrack) {
      audioEngine.attachMediaStream(id, stream);
    }

    const newInp: BroadcastInput = {
      id,
      number: assignedNumber,
      name: label.slice(0, 24),
      type: 'audio_input',
      category: 'media',
      colorCorrection: DEFAULT_COLOR(),
      chromaKey: DEFAULT_CHROMA(false),
      ptz: DEFAULT_PTZ(),
      audio: { ...DEFAULT_AUDIO(false), muted: true },
      hasAudio: hasAudioTrack,
      mediaStatus: 'live',
    };
    addOrFillBlankInput(newInp, { selectPreview: false });
    showToast(`Audio input connected: ${newInp.name}`);
  };

  const completeScreenShareCapture = async (inputNumber?: number, customLabel?: string) => {
    audioEngine.ensureContext();
    const assignedNumber = inputNumber ?? nextNumber;
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30 },
      audio: true,
    });
    const id = `inp-scr-${Date.now()}`;
    const vid = document.createElement('video');
    vid.srcObject = stream;
    vid.muted = true;
    vid.playsInline = true;
    await vid.play();

    registryRef.current.videos.set(id, vid);
    registryRef.current.streams.set(id, stream);
    const hasAudioTrack = stream.getAudioTracks().length > 0;
    if (hasAudioTrack) {
      audioEngine.attachMediaStream(id, stream);
    }

    stream.getVideoTracks()[0]?.addEventListener('ended', () => {
      showToast('Screen share ended');
    });

    const newInp: BroadcastInput = {
      id,
      number: assignedNumber,
      name: (customLabel || `Screen Share ${assignedNumber}`).slice(0, 24),
      type: 'screen',
      category: 'cameras',
      colorCorrection: DEFAULT_COLOR(),
      chromaKey: DEFAULT_CHROMA(false),
      ptz: DEFAULT_PTZ(),
      audio: { ...DEFAULT_AUDIO(false), muted: true },
      hasAudio: hasAudioTrack,
      mediaStatus: 'live',
    };
    addOrFillBlankInput(newInp);
    showToast(`Screen capture added: ${newInp.name}`);
  };

  const handleAddScreenShare = async (
    inputNumber?: number,
    selectedSource?: { id: string; name: string }
  ) => {
    if (selectedSource && window.switchboardDesktop?.selectCaptureSource) {
      try {
        await window.switchboardDesktop.selectCaptureSource(selectedSource.id);
        await completeScreenShareCapture(inputNumber, selectedSource.name);
        return;
      } catch {
        showToast('Unable to capture selected window — opening picker.');
      }
    }
    if (window.switchboardDesktop?.getDesktopCaptureSources) {
      try {
        const sources = await window.switchboardDesktop.getDesktopCaptureSources();
        if (Array.isArray(sources) && sources.length > 0) {
          setDesktopCapturePicker({ open: true, sources, inputNumber });
          return;
        }
      } catch {
        // Fall through to standard getDisplayMedia
      }
    }
    await completeScreenShareCapture(inputNumber);
  };

  const handleRefreshDesktopCaptureSources = useCallback(async () => {
    if (!window.switchboardDesktop?.getDesktopCaptureSources) return;
    try {
      const sources = await window.switchboardDesktop.getDesktopCaptureSources();
      setDesktopCapturePicker((prev) => ({ ...prev, sources }));
    } catch {
      // ignore
    }
  }, []);

  const handleConfirmDesktopCaptureSource = async (source: DesktopCaptureSource) => {
    const inputNumber = desktopCapturePicker.inputNumber;
    setDesktopCapturePicker({ open: false, sources: [] });
    try {
      await window.switchboardDesktop?.selectCaptureSource(source.id);
      await completeScreenShareCapture(inputNumber, source.name);
    } catch {
      showToast('Unable to start selected desktop capture source');
    }
  };

  const handleAddZoomCapture = async (
    inputNumber?: number,
    meta?: { name?: string; meetingId?: string; passcode?: string; displayName?: string; joinUrl?: string }
  ) => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
        audio: true,
      });
      const assignedNumber = inputNumber ?? nextNumber;
      const id = `inp-zoom-${Date.now()}`;
      const vid = document.createElement('video');
      vid.srcObject = stream;
      vid.autoplay = true;
      vid.muted = true;
      vid.playsInline = true;
      await vid.play().catch(() => {});
      registryRef.current.videos.set(id, vid);
      registryRef.current.streams.set(id, stream);

      const hasAud = stream.getAudioTracks().length > 0;
      if (hasAud) {
        audioEngine.ensureContext();
        audioEngine.attachMediaStream(id, stream);
      }

      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        setInputs((prev) =>
          prev.map((c) => (c.id === id ? { ...c, mediaStatus: 'ended', isPlaying: false } : c))
        );
      });

      const zoomInp: BroadcastInput = {
        id,
        number: assignedNumber,
        name: meta?.name || `Zoom · Live ${assignedNumber}`,
        type: 'zoom',
        category: 'cameras',
        isPlaying: true,
        loop: false,
        colorCorrection: DEFAULT_COLOR(),
        chromaKey: DEFAULT_CHROMA(false),
        ptz: DEFAULT_PTZ(),
        audio: { ...DEFAULT_AUDIO(hasAud), muted: !hasAud },
        hasAudio: hasAud,
        mediaStatus: 'live',
        sourceUrl: meta?.joinUrl,
        callLabel: meta?.meetingId ? `Meeting ID: ${meta.meetingId}` : 'Zoom Live Tab Capture',
        zoomMeetingId: meta?.meetingId,
        zoomPasscode: meta?.passcode,
        zoomDisplayName: meta?.displayName,
        zoomJoinUrl: meta?.joinUrl,
      };
      addOrFillBlankInput(zoomInp);
      showToast(`Connected live Zoom capture: ${zoomInp.name}`);
    } catch {
      showToast('Zoom tab/window capture was cancelled or blocked.');
    }
  };

  const handleAddMediaFile = (
    file: File,
    kind: 'video' | 'image' | 'audio' | 'dvd',
    options?: { inputNumber?: number; alphaChannel?: boolean; interlaced?: boolean }
  ) => {
    audioEngine.ensureContext();
    const assignedNumber = options?.inputNumber ?? nextNumber;
    const url = URL.createObjectURL(file);
    const id = `inp-file-${Date.now()}`;
    const cleanName = file.name.replace(/\.[^/.]+$/, '').slice(0, 22);

    if (kind === 'image') {
      const img = new Image();
      img.src = url;
      registryRef.current.images.set(id, img);
    } else if (kind === 'video' || kind === 'dvd') {
      const vid = document.createElement('video');
      vid.src = url;
      vid.autoplay = false;
      vid.preload = 'auto';
      vid.loop = true;
      vid.playsInline = true;
      vid.crossOrigin = 'anonymous';
      vid.load();
      registryRef.current.videos.set(id, vid);
      audioEngine.attachMediaElement(id, vid);
      attachVideoSubtitles(id, vid, file, file.name);

      vid.addEventListener(
        'loadedmetadata',
        () => {
          if (vid.paused && vid.currentTime === 0) {
            try {
              vid.currentTime = 0.01;
            } catch {
              // ignore seek errors on unseekable streams
            }
          }
        },
        { once: true }
      );
      vid.addEventListener('ended', () => {
        setInputs((prev) => prev.map((c) => (c.id === id ? { ...c, isPlaying: false } : c)));
      });

      // Detect whether the uploaded video file actually contains an audio track
      // (never override if FFmpeg audio tracks were detected or alt audio is attached/rendering)
      const detectVideoAudio = () => {
        if (videoAltAudioRef.current.has(id)) {
          vid.removeEventListener('loadeddata', detectVideoAudio);
          vid.removeEventListener('timeupdate', detectVideoAudio);
          return;
        }
        const vAny = vid as HTMLVideoElement & {
          mozHasAudio?: boolean;
          webkitAudioDecodedByteCount?: number;
          audioTracks?: { length: number };
        };
        if (vAny.mozHasAudio === false || (vAny.audioTracks && vAny.audioTracks.length === 0)) {
          setInputs((prev) =>
            prev.map((c) =>
              c.id === id &&
              !c.audioTrackLoading &&
              (!c.audioTracks || c.audioTracks.length === 0)
                ? { ...c, hasAudio: false, audio: { ...c.audio, muted: true } }
                : c
            )
          );
          vid.removeEventListener('loadeddata', detectVideoAudio);
          vid.removeEventListener('timeupdate', detectVideoAudio);
          return;
        }
        if (
          vAny.mozHasAudio === true ||
          (vAny.audioTracks && vAny.audioTracks.length > 0) ||
          (typeof vAny.webkitAudioDecodedByteCount === 'number' &&
            vAny.webkitAudioDecodedByteCount > 0)
        ) {
          vid.removeEventListener('loadeddata', detectVideoAudio);
          vid.removeEventListener('timeupdate', detectVideoAudio);
          return;
        }
        if (
          !vid.paused &&
          vid.currentTime > 0.35 &&
          typeof vAny.webkitAudioDecodedByteCount === 'number' &&
          vAny.webkitAudioDecodedByteCount === 0
        ) {
          setInputs((prev) =>
            prev.map((c) =>
              c.id === id &&
              !c.audioTrackLoading &&
              (!c.audioTracks || c.audioTracks.length === 0)
                ? { ...c, hasAudio: false, audio: { ...c.audio, muted: true } }
                : c
            )
          );
          vid.removeEventListener('loadeddata', detectVideoAudio);
          vid.removeEventListener('timeupdate', detectVideoAudio);
        }
      };
      vid.addEventListener('loadeddata', detectVideoAudio);
      vid.addEventListener('timeupdate', detectVideoAudio);
    } else {
      const aud = new Audio(url);
      aud.autoplay = false;
      aud.preload = 'metadata';
      aud.loop = true;
      aud.addEventListener('ended', () => {
        setInputs((prev) => prev.map((c) => (c.id === id ? { ...c, isPlaying: false } : c)));
      });
      audiosRef.current.set(id, aud);
      audioEngine.attachMediaElement(id, aud);
    }

    const mediaStorageId = `blob-${id}`;
    void saveMediaBlob(mediaStorageId, file);

    const initialHasAudio = kind === 'audio' || kind === 'video' || kind === 'dvd';
    const newInp: BroadcastInput = {
      id,
      number: assignedNumber,
      name: cleanName,
      type: kind,
      category: 'media',
      src: url,
      mediaStorageId,
      isPlaying: false,
      loop: true,
      colorCorrection: DEFAULT_COLOR(),
      chromaKey: DEFAULT_CHROMA(false),
      ptz: DEFAULT_PTZ(),
      audio: { ...DEFAULT_AUDIO(false), muted: true },
      hasAudio: initialHasAudio,
      mediaStatus: 'ready',
      alphaChannel: options?.alphaChannel,
      interlaced: options?.interlaced,
    };
    addOrFillBlankInput(newInp);
    showToast(`Added ${kind}: ${cleanName}`);
  };

  const handleAddMultiMedia = (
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
  ) => {
    audioEngine.ensureContext();
    const assignedNumber = options?.inputNumber ?? nextNumber;
    const id = `inp-multi-${Date.now()}`;
    const defaultLabelMap: Record<typeof kind, string> = {
      list: `Playlist ${assignedNumber}`,
      photos: `Photos ${assignedNumber}`,
      powerpoint: `PowerPoint ${assignedNumber}`,
      stinger: `Stinger ${assignedNumber}`,
    };
    const displayName = options?.name || defaultLabelMap[kind];

    const isPptxMode = kind === 'powerpoint' && Boolean(options?.pptxDeck);
    const urls = isPptxMode ? [] : files.map((f) => URL.createObjectURL(f));
    const slideStorageIds = isPptxMode
      ? []
      : files.map((f, idx) => {
          const sid = `blob-${id}-${idx}`;
          void saveMediaBlob(sid, f);
          return sid;
        });
    const playlistItems: PlaylistItem[] = isPptxMode
      ? []
      : files.map((f, idx) => {
          const mt = classifyMediaFile(f);
          return {
            url: urls[idx],
            name: f.name.replace(/\.[^/.]+$/, ''),
            mediaType: mt === 'audio' ? 'audio' : mt === 'image' ? 'image' : 'video',
            storageId: slideStorageIds[idx],
          };
        });
    let hasAudio = false;

    if (kind === 'list' && playlistItems.length > 0) {
      playlistItems.forEach((item, idx) => {
        if (item.mediaType === 'image') {
          const img = new Image();
          img.src = item.url;
          registryRef.current.images.set(`${id}::${idx}`, img);
        }
      });

      const firstItem = playlistItems[0];
      if (firstItem.mediaType === 'video') {
        const vid = document.createElement('video');
        vid.src = firstItem.url;
        vid.autoplay = false;
        vid.preload = 'auto';
        vid.loop = true;
        vid.playsInline = true;
        vid.crossOrigin = 'anonymous';
        vid.load();
        vid.addEventListener('ended', () => {
          setInputs((prev) => prev.map((c) => (c.id === id ? { ...c, isPlaying: false } : c)));
        });
        registryRef.current.videos.set(id, vid);
        audioEngine.attachMediaElement(id, vid);
        attachVideoSubtitles(id, vid, files[0], files[0]?.name);
        hasAudio = true;
      } else if (firstItem.mediaType === 'audio') {
        const aud = new Audio(firstItem.url);
        aud.autoplay = false;
        aud.preload = 'metadata';
        aud.loop = true;
        aud.addEventListener('ended', () => {
          setInputs((prev) => prev.map((c) => (c.id === id ? { ...c, isPlaying: false } : c)));
        });
        audiosRef.current.set(id, aud);
        audioEngine.attachMediaElement(id, aud);
        hasAudio = true;
      }
    }

    if ((kind === 'photos' || kind === 'powerpoint' || kind === 'stinger') && !isPptxMode) {
      urls.forEach((u, idx) => {
        const img = new Image();
        img.src = u;
        registryRef.current.images.set(`${id}::${idx}`, img);
      });
    }

    const newInp: BroadcastInput = {
      id,
      number: assignedNumber,
      name: displayName.slice(0, 26),
      type: kind,
      category: kind === 'stinger' ? 'titles' : 'media',
      slides: isPptxMode ? options!.pptxDeck!.slides.map((s) => s.name) : urls,
      slideStorageIds,
      playlistItems: kind === 'list' ? playlistItems : undefined,
      slideIndex: 0,
      prevSlideIndex: 0,
      slideIntervalMs: options?.intervalMs ?? (kind === 'stinger' ? 60 : 3000),
      slideTransitionTriggerMs: performance.now(),
      ...(kind === 'photos'
        ? {
            photoTransition: options?.photoTransition || 'fade',
            photoTransitionMs: options?.photoTransitionMs ?? 700,
            photoShuffle: Boolean(options?.photoShuffle),
          }
        : {}),
      ...(isPptxMode
        ? {
            pptxDeck: options!.pptxDeck,
            pptxAnimStep: 0,
          }
        : {}),
      isPlaying: false,
      loop: true,
      colorCorrection: DEFAULT_COLOR(),
      chromaKey: DEFAULT_CHROMA(false),
      ptz: DEFAULT_PTZ(),
      audio: { ...DEFAULT_AUDIO(false), muted: true },
      hasAudio,
      mediaStatus: 'ready',
    };

    addOrFillBlankInput(newInp);
    showToast(
      isPptxMode
        ? `Imported ${displayName} (${options!.pptxDeck!.slides.length} slides, ${options!.pptxDeck!.animationCount} animations)`
        : `Added ${displayName}`
    );
  };

  const handleAddGeneratedInput = (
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
  ) => {
    const assignedNumber = options?.inputNumber ?? nextNumber;
    const id = `inp-gen-${Date.now()}`;
    const category =
      type === 'title' || type === 'telestrator' || type === 'browser'
        ? 'titles'
        : type === 'multiview'
        ? 'virtual'
        : type === 'ndi_sim' ||
          type === 'omt' ||
          type === 'stream' ||
          type === 'videocall' ||
          type === 'zoom' ||
          type === 'delay'
        ? 'cameras'
        : 'media';

    const isRemoteCall = type === 'videocall' && options?.callMode === 'remote';
    const resolvedCallRoomId =
      type === 'videocall'
        ? isRemoteCall
          ? options?.callRoomId || parseCallTargetUrl(options?.callRemoteUrl || '')?.roomId || ''
          : options?.callRoomId || generateCallRoomId()
        : undefined;
    const resolvedCallPassEnabled =
      type === 'videocall' && !isRemoteCall && Boolean(options?.callPasswordEnabled && options?.callPassword?.trim());
    const resolvedCallPassword =
      type === 'videocall'
        ? isRemoteCall
          ? (
              options?.callPassword?.trim() ||
              parseCallTargetUrl(options?.callRemoteUrl || '')?.password ||
              ''
            ).slice(0, 64)
          : resolvedCallPassEnabled
          ? options!.callPassword!.trim().slice(0, 64)
          : ''
        : '';

    if (type === 'videocall' && !isRemoteCall && resolvedCallRoomId && resolvedCallPassEnabled) {
      syncCallPasswordOnServer(resolvedCallRoomId, resolvedCallPassword);
    }

    const newInp: BroadcastInput = {
      id,
      number: assignedNumber,
      name: options?.name || `${type.toUpperCase()} ${assignedNumber}`,
      type,
      category,
      isPlaying: false,
      loop: true,
      colorCorrection: DEFAULT_COLOR(),
      chromaKey: DEFAULT_CHROMA(false),
      ptz: DEFAULT_PTZ(),
      audio: {
        ...DEFAULT_AUDIO(false),
        muted: type === 'browser' ? !options?.browserAudioEnabled : true,
      },
      hasAudio: type === 'browser' ? Boolean(options?.browserAudioEnabled) : false,
      ...(options?.solidColor ? { solidColor: options.solidColor } : {}),
      ...(options?.sourceUrl ? { sourceUrl: options.sourceUrl } : {}),
      ...(type === 'browser'
        ? {
            browserInteractive: options?.browserInteractive ?? true,
            browserInputMode: options?.browserInputMode ?? 'mouse-keyboard',
            browserAudioEnabled: options?.browserAudioEnabled ?? true,
            browserUseProxy: Boolean(options?.browserUseProxy),
          }
        : {}),
      ...(options?.ndiChannelName ? { ndiChannelName: options.ndiChannelName } : {}),
      ...(options?.delaySourceId ? { delaySourceId: options.delaySourceId } : {}),
      ...(typeof options?.delaySeconds === 'number'
        ? { delaySeconds: options.delaySeconds }
        : {}),
      ...(options?.callLabel ? { callLabel: options.callLabel } : {}),
      ...(options?.zoomMeetingId ? { zoomMeetingId: options.zoomMeetingId } : {}),
      ...(options?.zoomPasscode ? { zoomPasscode: options.zoomPasscode } : {}),
      ...(options?.zoomDisplayName ? { zoomDisplayName: options.zoomDisplayName } : {}),
      ...(options?.zoomJoinUrl ? { zoomJoinUrl: options.zoomJoinUrl } : {}),
      ...(options?.virtualSetConfig ? { virtualSetConfig: options.virtualSetConfig } : {}),
      ...(options?.virtualSet
        ? {
            virtualSet: {
              ...options.virtualSet,
              id,
              number: assignedNumber,
            },
          }
        : {}),
      ...(type === 'videocall'
        ? {
            callMode: isRemoteCall ? ('remote' as const) : ('host' as const),
            callRoomId: resolvedCallRoomId,
            ...(isRemoteCall && options?.callRemoteUrl
              ? { callRemoteUrl: options.callRemoteUrl.trim() }
              : {}),
            callState: isRemoteCall ? ('connecting' as const) : ('waiting' as const),
            callReturnFeed: options?.callReturnFeed !== false,
            callPasswordEnabled: isRemoteCall ? Boolean(resolvedCallPassword) : resolvedCallPassEnabled,
            callPassword: resolvedCallPassword,
          }
        : {}),
      ...(type === 'omt'
        ? {
            omtSourceAddress: options?.omtSourceAddress || '',
            omtSourceName: options?.omtSourceName || options?.name || 'OMT Feed',
            omtDiscoveryServer: options?.omtDiscoveryServer,
            omtStatus: 'connecting' as const,
            omtFps: 0,
            omtDroppedFrames: 0,
            hasAudio: true,
          }
        : {}),
      ...(type === 'telestrator'
        ? { telestratorStrokes: telestratorStrokesRef.current }
        : {}),
      ...(type === 'title'
        ? {
            titleConfig: options?.titleConfig ?? {
              template: options?.titleTemplate || 'lower-third-modern',
              headline: 'STUDIO LIVE GRAPHIC',
              subtitle: 'Real-Time Alpha Broadcast Overlay',
              accentColor: '#0284C7',
              bgColor: 'rgba(12, 17, 29, 0.92)',
              textColor: '#F8FAFC',
              homeTeam: 'HOME',
              homeScore: 0,
              awayTeam: 'AWAY',
              awayScore: 0,
              countdownSeconds: 300,
            },
          }
        : {}),
      ...(type === 'multiview' && !options?.virtualSetConfig
        ? {
            multiViewLayers: [
              { id: 'mv-1', inputId: inputs[0]?.id ?? null, x: 0, y: 0, w: 1, h: 1, visible: true },
              {
                id: 'mv-2',
                inputId: inputs[1]?.id ?? null,
                x: 0.65,
                y: 0.62,
                w: 0.32,
                h: 0.33,
                visible: true,
              },
              { id: 'mv-3', inputId: null, x: 0, y: 0, w: 0.3, h: 0.3, visible: false },
              { id: 'mv-4', inputId: null, x: 0, y: 0, w: 1, h: 1, visible: false },
            ],
          }
        : {}),
    };

    addOrFillBlankInput(newInp);
    if (options?.virtualSet) {
      setSelectedInputId(newInp.id);
      setActiveVirtualSetId(newInp.id);
      saveVirtualSetsToStorage([
        ...inputs.filter((i) => i.virtualSet).map((i) => i.virtualSet!),
        newInp.virtualSet!,
      ]);
    } else if (type === 'multiview') {
      setDockTab('layers');
    }
    if (type === 'title') setDockTab('overlays');
    if (type === 'videocall' && newInp.callRoomId) {
      setSelectedInputId(newInp.id);
      setDockTab('color');
      setDockOpen(true);
      if (newInp.callMode === 'remote') {
        showToast(`Connecting to remote Switchboard call: ${newInp.name}`);
        return;
      }
      const url = buildCallInviteUrl(
        newInp.callRoomId,
        newInp.callPasswordEnabled ? newInp.callPassword : null
      );
      navigator.clipboard?.writeText(url).then(
        () =>
          showToast(
            newInp.callPasswordEnabled
              ? `${newInp.name} ready — invite link with password copied`
              : `${newInp.name} ready — invite link copied`
          ),
        () => showToast(`${newInp.name} ready — invite link: ${url}`)
      );
      return;
    }
    showToast(`Added ${newInp.name}`);
  };

  const handleToggleInputPlay = (id: string) => {
    audioEngine.ensureContext();
    const target = inputs.find((i) => i.id === id);
    if (!target) return;

    if (target.type === 'video' || target.type === 'dvd' || target.type === 'list') {
      const vid = registryRef.current.videos.get(id);
      if (vid) {
        const shouldPlay = vid.paused;
        if (shouldPlay) {
          audioEngine.attachMediaElement(id, vid);
          const nextAudio = { ...target.audio, afv: false };
          audioEngine.syncChannel(id, nextAudio, {
            isProgramActive: id === programId,
            anySoloActive: inputs.some((i) => i.audio.solo),
          });
          vid.play().catch(() => {
            handleUpdateInput(id, (c) => ({ ...c, isPlaying: false }));
          });
          handleUpdateInput(id, (c) => ({
            ...c,
            isPlaying: true,
            audio: { ...c.audio, afv: false },
          }));
        } else {
          vid.pause();
          handleUpdateInput(id, (c) => ({ ...c, isPlaying: false }));
        }
        return;
      }
    }
    if (target.type === 'audio' || target.type === 'list') {
      const aud = audiosRef.current.get(id);
      if (aud) {
        const shouldPlay = aud.paused;
        if (shouldPlay) {
          audioEngine.attachMediaElement(id, aud);
          const nextAudio = { ...target.audio, afv: false };
          audioEngine.syncChannel(id, nextAudio, {
            isProgramActive: id === programId,
            anySoloActive: inputs.some((i) => i.audio.solo),
          });
          aud.play().catch(() => {
            handleUpdateInput(id, (c) => ({ ...c, isPlaying: false }));
          });
          handleUpdateInput(id, (c) => ({
            ...c,
            isPlaying: true,
            audio: { ...c.audio, afv: false },
          }));
        } else {
          aud.pause();
          handleUpdateInput(id, (c) => ({ ...c, isPlaying: false }));
        }
        return;
      }
    }
    if (target.type === 'colorbars') {
      handleUpdateInput(id, (c) => ({
        ...c,
        testToneEnabled: !c.testToneEnabled,
        isPlaying: !c.testToneEnabled,
        audio: { ...c.audio, muted: Boolean(c.testToneEnabled) },
      }));
      return;
    }
    handleUpdateInput(id, (c) => ({ ...c, isPlaying: !c.isPlaying }));
  };

  const handleToggleInputLoop = (id: string) => {
    const target = inputs.find((i) => i.id === id);
    if (!target) return;
    const nextLoop = !target.loop;
    const vid = registryRef.current.videos.get(id);
    if (vid) {
      vid.loop = nextLoop;
    }
    const aud = audiosRef.current.get(id);
    if (aud) {
      aud.loop = nextLoop;
    }
    handleUpdateInput(id, (c) => ({ ...c, loop: nextLoop }));
  };

  const handleMediaSeek = useCallback((id: string, sec: number) => {
    const vid = registryRef.current.videos.get(id);
    if (vid && Number.isFinite(vid.duration) && vid.duration > 0) {
      const nextTime = Math.max(0, Math.min(vid.duration, sec));
      vid.currentTime = nextTime;
      setMediaTimes((prev) => ({
        ...prev,
        [id]: { currentTime: nextTime, duration: vid.duration },
      }));
      return;
    }
    const aud = audiosRef.current.get(id);
    if (aud && Number.isFinite(aud.duration) && aud.duration > 0) {
      const nextTime = Math.max(0, Math.min(aud.duration, sec));
      aud.currentTime = nextTime;
      setMediaTimes((prev) => ({
        ...prev,
        [id]: { currentTime: nextTime, duration: aud.duration },
      }));
    }
  }, []);

  const handleMediaStepSeek = useCallback(
    (id: string, deltaSec: number) => {
      const vid = registryRef.current.videos.get(id);
      if (vid && Number.isFinite(vid.duration) && vid.duration > 0) {
        handleMediaSeek(id, vid.currentTime + deltaSec);
        return;
      }
      const aud = audiosRef.current.get(id);
      if (aud && Number.isFinite(aud.duration) && aud.duration > 0) {
        handleMediaSeek(id, aud.currentTime + deltaSec);
      }
    },
    [handleMediaSeek]
  );

  const handleMediaRestart = useCallback(
    (id: string) => {
      const vid = registryRef.current.videos.get(id);
      if (vid) {
        vid.currentTime = 0;
        setMediaTimes((prev) => ({
          ...prev,
          [id]: { currentTime: 0, duration: vid.duration || prev[id]?.duration || 0 },
        }));
        return;
      }
      const aud = audiosRef.current.get(id);
      if (aud) {
        aud.currentTime = 0;
        setMediaTimes((prev) => ({
          ...prev,
          [id]: { currentTime: 0, duration: aud.duration || prev[id]?.duration || 0 },
        }));
        return;
      }
      handleUpdateInput(id, (c) => ({ ...c, slideIndex: 0 }));
    },
    [handleUpdateInput]
  );

  const handleMediaStop = useCallback(
    (id: string) => {
      const vid = registryRef.current.videos.get(id);
      if (vid) {
        vid.pause();
        try {
          vid.currentTime = 0;
        } catch {
          // ignore seek errors
        }
        setMediaTimes((prev) => ({
          ...prev,
          [id]: { currentTime: 0, duration: vid.duration || prev[id]?.duration || 0 },
        }));
      }
      const aud = audiosRef.current.get(id);
      if (aud) {
        aud.pause();
        try {
          aud.currentTime = 0;
        } catch {
          // ignore seek errors
        }
        setMediaTimes((prev) => ({
          ...prev,
          [id]: { currentTime: 0, duration: aud.duration || prev[id]?.duration || 0 },
        }));
      }
      handleUpdateInput(id, (c) => ({
        ...c,
        isPlaying: false,
        ...(c.type === 'colorbars'
          ? { testToneEnabled: false, audio: { ...c.audio, muted: true } }
          : {}),
        ...(c.type === 'photos' ? { slideIndex: 0 } : {}),
      }));
    },
    [handleUpdateInput]
  );

  const handleStepPlaylist = useCallback(
    (id: string, dir: -1 | 1) => {
      audioEngine.ensureContext();
      const target = inputs.find((i) => i.id === id);
      if (!target) return;

      if (target.playlistItems && target.playlistItems.length > 1) {
        const len = target.playlistItems.length;
        const nextIdx = ((target.slideIndex || 0) + dir + len) % len;
        const nextItem = target.playlistItems[nextIdx];
        const wasPlaying = Boolean(target.isPlaying);

        const oldVid = registryRef.current.videos.get(id);
        if (oldVid) {
          oldVid.pause();
          registryRef.current.videos.delete(id);
        }
        const oldAud = audiosRef.current.get(id);
        if (oldAud) {
          oldAud.pause();
          audiosRef.current.delete(id);
        }

        if (nextItem.mediaType === 'video') {
          const vid = document.createElement('video');
          vid.src = nextItem.url;
          vid.autoplay = false;
          vid.preload = 'auto';
          vid.loop = Boolean(target.loop);
          vid.playsInline = true;
          vid.crossOrigin = 'anonymous';
          vid.load();
          vid.addEventListener('ended', () => {
            setInputs((prev) => prev.map((c) => (c.id === id ? { ...c, isPlaying: false } : c)));
          });
          detachVideoAltAudio(id);
          detachVideoSubOverlay(id);
          const prevAudCache = extractedAudioUrlsRef.current.get(id);
          if (prevAudCache) {
            prevAudCache.forEach((u) => URL.revokeObjectURL(u));
            extractedAudioUrlsRef.current.delete(id);
          }
          const prevSubOvlCache = extractedSubOverlayUrlsRef.current.get(id);
          if (prevSubOvlCache) {
            prevSubOvlCache.forEach((u) => URL.revokeObjectURL(u));
            extractedSubOverlayUrlsRef.current.delete(id);
          }
          subtitleTracksMapRef.current.delete(id);
          registryRef.current.subtitles?.delete(id);
          registryRef.current.videos.set(id, vid);
          audioEngine.attachMediaElement(id, vid);
          attachVideoSubtitles(id, vid);
          if (nextItem.url.startsWith('blob:')) {
            void fetch(nextItem.url)
              .then((r) => (r.ok ? r.blob() : null))
              .then((blob) => {
                if (blob) {
                  attachVideoSubtitles(id, vid, blob, nextItem.name || 'video.mp4', true);
                }
              })
              .catch(() => {});
          }
          if (wasPlaying) vid.play().catch(() => {});
        } else if (nextItem.mediaType === 'audio') {
          const aud = new Audio(nextItem.url);
          aud.autoplay = false;
          aud.preload = 'metadata';
          aud.loop = Boolean(target.loop);
          aud.addEventListener('ended', () => {
            setInputs((prev) => prev.map((c) => (c.id === id ? { ...c, isPlaying: false } : c)));
          });
          audiosRef.current.set(id, aud);
          audioEngine.attachMediaElement(id, aud);
          if (wasPlaying) aud.play().catch(() => {});
        }

        handleUpdateInput(id, (c) => ({ ...c, slideIndex: nextIdx }));
        showToast(`Track ${nextIdx + 1}/${len}: ${nextItem.name}`);
        return;
      }

      if (target.slides && target.slides.length > 1) {
        if (target.type === 'powerpoint' && target.pptxDeck) {
          const curIdx = target.slideIndex || 0;
          const slide = target.pptxDeck.slides[curIdx];
          const curStep = target.pptxAnimStep ?? 0;
          if (dir > 0 && slide && curStep < slide.maxStep) {
            handleUpdateInput(id, (c) => ({
              ...c,
              pptxAnimStep: curStep + 1,
              slideTransitionTriggerMs: performance.now(),
            }));
            return;
          }
          if (dir < 0 && curStep > 0) {
            handleUpdateInput(id, (c) => ({
              ...c,
              pptxAnimStep: curStep - 1,
              slideTransitionTriggerMs: performance.now(),
            }));
            return;
          }
        }
        const len = target.slides.length;
        const prevIdx = target.slideIndex || 0;
        const nextIdx = (prevIdx + dir + len) % len;
        handleUpdateInput(id, (c) => ({
          ...c,
          prevSlideIndex: prevIdx,
          slideIndex: nextIdx,
          slideTransitionTriggerMs: performance.now(),
          ...(c.type === 'powerpoint' ? { pptxAnimStep: 0 } : {}),
        }));
        return;
      }

      if (dir < 0) {
        handleMediaRestart(id);
      } else {
        handleMediaStepSeek(id, 30);
      }
    },
    [inputs, handleUpdateInput, handleMediaRestart, handleMediaStepSeek, showToast]
  );

  const handleMediaPrev = useCallback(
    (id: string) => handleStepPlaylist(id, -1),
    [handleStepPlaylist]
  );

  const handleMediaNext = useCallback(
    (id: string) => handleStepPlaylist(id, 1),
    [handleStepPlaylist]
  );

  const cleanupInputMedia = (id: string) => {
    const reg = registryRef.current;
    const stream = reg.streams.get(id);
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      reg.streams.delete(id);
    }
    const aud = audiosRef.current.get(id);
    if (aud) {
      aud.pause();
      audiosRef.current.delete(id);
    }
    const callSess = callSessionsRef.current.get(id);
    if (callSess) {
      callSess.destroy();
      callSessionsRef.current.delete(id);
    }
    const vid = reg.videos.get(id);
    if (vid) {
      vid.pause();
      reg.videos.delete(id);
    }
    omtFrameUnsubRef.current.get(id)?.();
    omtFrameUnsubRef.current.delete(id);
    omtAudioUnsubRef.current.get(id)?.();
    omtAudioUnsubRef.current.delete(id);
    omtRenderersRef.current.get(id)?.dispose();
    omtRenderersRef.current.delete(id);
    reg.omtCanvases?.delete(id);
    omtAudioPlayersRef.current.get(id)?.dispose();
    omtAudioPlayersRef.current.delete(id);
    void omtClient.disconnect(id);
    detachVideoAltAudio(id);
    detachVideoSubOverlay(id);
    nativeSubCleanupRef.current.get(id)?.();
    nativeSubCleanupRef.current.delete(id);
    const cachedAudios = extractedAudioUrlsRef.current.get(id);
    if (cachedAudios) {
      cachedAudios.forEach((u) => URL.revokeObjectURL(u));
      extractedAudioUrlsRef.current.delete(id);
    }
    const cachedSubOvls = extractedSubOverlayUrlsRef.current.get(id);
    if (cachedSubOvls) {
      cachedSubOvls.forEach((u) => URL.revokeObjectURL(u));
      extractedSubOverlayUrlsRef.current.delete(id);
    }
    subtitleTracksMapRef.current.delete(id);
    const prevFileEntry = videoFilesRef.current.get(id);
    if (prevFileEntry) {
      releaseVideoServerSession(prevFileEntry.blob);
    }
    videoFilesRef.current.delete(id);
    reg.subtitles?.delete(id);
    reg.subtitleOverlays?.delete(id);
    reg.images.delete(id);
    for (const key of Array.from(reg.images.keys())) {
      if (key.startsWith(`${id}::`)) {
        reg.images.delete(key);
      }
    }
    audioEngine.disposeChannel(id);
  };

  const cloneInputMediaToId = (source: BroadcastInput, targetId: string) => {
    const reg = registryRef.current;
    const srcImg = reg.images.get(source.id);
    if (srcImg || (source.type === 'image' && source.src)) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = source.src || srcImg?.src || '';
      reg.images.set(targetId, img);
    }

    if (source.slides && source.slides.length > 0) {
      source.slides.forEach((slideSrc, idx) => {
        if (!slideSrc) return;
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = slideSrc;
        reg.images.set(`${targetId}::${idx}`, img);
      });
    }

    const srcStream = reg.streams.get(source.id);
    if (srcStream) {
      let clonedStream = srcStream;
      try {
        clonedStream = srcStream.clone();
      } catch {
        clonedStream = srcStream;
      }
      reg.streams.set(targetId, clonedStream);

      if (source.type === 'webcam' || source.type === 'screen') {
        const vid = document.createElement('video');
        vid.srcObject = clonedStream;
        vid.muted = true;
        vid.playsInline = true;
        vid.play().catch(() => {});
        reg.videos.set(targetId, vid);
      }

      if (clonedStream.getAudioTracks().length > 0) {
        audioEngine.attachMediaStream(targetId, clonedStream);
      }
    } else if (
      source.type === 'video' ||
      source.type === 'dvd' ||
      (source.type === 'list' && reg.videos.has(source.id))
    ) {
      const srcVid = reg.videos.get(source.id);
      const vidSrc = source.src || srcVid?.currentSrc || srcVid?.src;
      if (vidSrc) {
        const vid = document.createElement('video');
        vid.src = vidSrc;
        vid.autoplay = false;
        vid.preload = 'auto';
        vid.loop = Boolean(source.loop);
        vid.playsInline = true;
        vid.crossOrigin = 'anonymous';
        vid.load();
        reg.videos.set(targetId, vid);
        const existingCues = reg.subtitles?.get(source.id);
        if (existingCues) {
          reg.subtitles?.set(targetId, existingCues);
        }
        attachVideoSubtitles(targetId, vid);
        if (source.hasAudio) {
          audioEngine.attachMediaElement(targetId, vid);
        }
        vid.addEventListener(
          'loadedmetadata',
          () => {
            if (vid.paused && vid.currentTime === 0) {
              try {
                vid.currentTime = 0.01;
              } catch {
                // ignore seek errors
              }
            }
          },
          { once: true }
        );
        vid.addEventListener('ended', () => {
          setInputs((prev) => prev.map((c) => (c.id === targetId ? { ...c, isPlaying: false } : c)));
        });
      }
    } else if (source.type === 'audio' || (source.type === 'list' && audiosRef.current.has(source.id))) {
      const srcAud = audiosRef.current.get(source.id);
      const audSrc = source.src || srcAud?.currentSrc || srcAud?.src;
      if (audSrc) {
        const aud = new Audio(audSrc);
        aud.autoplay = false;
        aud.preload = 'metadata';
        aud.loop = Boolean(source.loop);
        aud.addEventListener('ended', () => {
          setInputs((prev) => prev.map((c) => (c.id === targetId ? { ...c, isPlaying: false } : c)));
        });
        audiosRef.current.set(targetId, aud);
        audioEngine.attachMediaElement(targetId, aud);
      }
    }
  };

  const handleRemoveInput = (id: string) => {
    const removed = inputs.find((i) => i.id === id);
    if (removed?.type === 'videocall' && removed.callMode !== 'remote' && removed.callRoomId) {
      revokeCallRoomOnServer(removed.callRoomId);
    }
    cleanupInputMedia(id);
    if (removed?.virtualSet) {
      virtualSetEngine.dispose(id);
      vsPreviewCanvasesRef.current.delete(id);
      vsViewThumbsRef.current.delete(id);
    }

    const remaining = inputs.filter((i) => i.id !== id);
    if (removed) {
      const stillReferenced = new Set<string>();
      for (const inp of remaining) {
        if (inp.mediaStorageId) stillReferenced.add(inp.mediaStorageId);
        inp.slideStorageIds?.forEach((s) => stillReferenced.add(s));
        inp.playlistItems?.forEach((pi) => pi.storageId && stillReferenced.add(pi.storageId));
      }
      for (const p of presets) {
        for (const inp of p.inputs) {
          if (inp.mediaStorageId) stillReferenced.add(inp.mediaStorageId);
          inp.slideStorageIds?.forEach((s) => stillReferenced.add(s));
          inp.playlistItems?.forEach((pi) => pi.storageId && stillReferenced.add(pi.storageId));
        }
      }
      if (removed.mediaStorageId && !stillReferenced.has(removed.mediaStorageId)) {
        void deleteMediaBlob(removed.mediaStorageId);
      }
      removed.slideStorageIds?.forEach((sid) => {
        if (!stillReferenced.has(sid)) void deleteMediaBlob(sid);
      });
    }

    setInputs(remaining);
    if (activeVirtualSetId === id) setActiveVirtualSetId(null);
    if (removed?.virtualSet) {
      saveVirtualSetsToStorage(
        remaining.filter((i) => i.virtualSet).map((i) => i.virtualSet!)
      );
    }
    if (previewId === id && remaining[0]) setPreviewId(remaining[0].id);
    if (programId === id && remaining[0]) setProgramId(remaining[0].id);
    if (selectedInputId === id && remaining[0]) setSelectedInputId(remaining[0].id);
  };

  const handleDuplicateInput = (id: string) => {
    const source = inputs.find((i) => i.id === id);
    if (!source) return;

    audioEngine.ensureContext();
    const newId = `inp-dup-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const assignedNumber = nextNumber;
    cloneInputMediaToId(source, newId);

    const baseName = source.name.replace(/\s*\(Copy(?:\s*\d+)?\)$/i, '').trim();
    const copyCount = inputs.filter((i) => i.name.startsWith(`${baseName} (Copy`)).length;
    const copySuffix = copyCount === 0 ? ' (Copy)' : ` (Copy ${copyCount + 1})`;
    const duplicated: BroadcastInput = {
      ...source,
      id: newId,
      number: assignedNumber,
      name: `${baseName.slice(0, 26 - copySuffix.length)}${copySuffix}`,
      isPlaying: false,
      testToneEnabled: false,
      colorCorrection: { ...source.colorCorrection },
      chromaKey: { ...source.chromaKey },
      ptz: {
        ...source.ptz,
        presets: source.ptz.presets.map((p) => ({ ...p })),
      },
      audio: { ...source.audio },
      ...(source.titleConfig ? { titleConfig: { ...source.titleConfig } } : {}),
      ...(source.multiViewLayers
        ? { multiViewLayers: source.multiViewLayers.map((l) => ({ ...l })) }
        : {}),
      ...(source.slides ? { slides: [...source.slides] } : {}),
    };

    addOrFillBlankInput(duplicated, { selectPreview: false, insertAfterId: id });
    showToast(`Duplicated input: ${duplicated.name}`);
  };

  const handleShiftInputContent = (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    const source = inputs.find((i) => i.id === sourceId);
    const target = inputs.find((i) => i.id === targetId);
    if (!source || !target) return;

    setInputs((prev) => {
      const fromIdx = prev.findIndex((i) => i.id === sourceId);
      const toIdx = prev.findIndex((i) => i.id === targetId);
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev;

      const slotNumbers = prev.map((i) => i.number);
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);

      return next.map((inp, idx) => ({
        ...inp,
        number: slotNumbers[idx],
      }));
    });
    setSelectedInputId(sourceId);
    showToast(`Shifted "${source.name}" to #${String(target.number).padStart(2, '0')}`);
  };

  const handleDropFilesIntoInput = (targetId: string, files: File[]) => {
    if (files.length === 0) return;
    const target = inputs.find((i) => i.id === targetId);
    if (!target) return;

    audioEngine.ensureContext();
    cleanupInputMedia(targetId);

    const first = files[0];
    const cleanName = first.name.replace(/\.[^/.]+$/, '').slice(0, 22);

    if (files.length > 1 && files.every((f) => classifyMediaFile(f) === 'image')) {
      const urls = files.map((f) => URL.createObjectURL(f));
      const slideStorageIds = files.map((f, idx) => {
        const sid = `blob-${targetId}-${Date.now()}-${idx}`;
        void saveMediaBlob(sid, f);
        return sid;
      });
      urls.forEach((u, idx) => {
        const img = new Image();
        img.src = u;
        registryRef.current.images.set(`${targetId}::${idx}`, img);
      });
      setInputs((prev) =>
        prev.map((inp) =>
          inp.id === targetId
            ? {
                ...inp,
                name: `${cleanName} (${files.length})`.slice(0, 26),
                type: 'photos',
                category: 'media',
                src: undefined,
                mediaStorageId: undefined,
                slides: urls,
                slideStorageIds,
                slideIndex: 0,
                slideIntervalMs: 3000,
                isPlaying: false,
                hasAudio: false,
                audio: { ...DEFAULT_AUDIO(false), muted: true },
                mediaStatus: 'ready',
              }
            : inp
        )
      );
      showToast(`Loaded ${files.length} photos into #${String(target.number).padStart(2, '0')}`);
      return;
    }

    const mediaKind = classifyMediaFile(first);
    const url = URL.createObjectURL(first);
    const mediaStorageId = `blob-${targetId}-${Date.now()}`;
    void saveMediaBlob(mediaStorageId, first);

    if (mediaKind === 'image') {
      const img = new Image();
      img.src = url;
      registryRef.current.images.set(targetId, img);
      setInputs((prev) =>
        prev.map((inp) =>
          inp.id === targetId
            ? {
                ...inp,
                name: cleanName,
                type: 'image',
                category: 'media',
                src: url,
                mediaStorageId,
                slides: undefined,
                slideStorageIds: undefined,
                isPlaying: false,
                hasAudio: false,
                audio: { ...DEFAULT_AUDIO(false), muted: true },
                mediaStatus: 'ready',
              }
            : inp
        )
      );
      showToast(`Loaded image into #${String(target.number).padStart(2, '0')}`);
      return;
    }

    if (mediaKind === 'audio') {
      const aud = new Audio(url);
      aud.autoplay = false;
      aud.preload = 'metadata';
      aud.loop = true;
      aud.addEventListener('ended', () => {
        setInputs((prev) => prev.map((c) => (c.id === targetId ? { ...c, isPlaying: false } : c)));
      });
      audiosRef.current.set(targetId, aud);
      audioEngine.attachMediaElement(targetId, aud);
      setInputs((prev) =>
        prev.map((inp) =>
          inp.id === targetId
            ? {
                ...inp,
                name: cleanName,
                type: 'audio',
                category: 'media',
                src: url,
                mediaStorageId,
                slides: undefined,
                slideStorageIds: undefined,
                isPlaying: false,
                loop: true,
                hasAudio: true,
                audio: { ...DEFAULT_AUDIO(false), muted: true },
                mediaStatus: 'ready',
              }
            : inp
        )
      );
      showToast(`Loaded audio into #${String(target.number).padStart(2, '0')}`);
      return;
    }

    // Default / video file
    const vid = document.createElement('video');
    vid.src = url;
    vid.autoplay = false;
    vid.preload = 'auto';
    vid.loop = true;
    vid.playsInline = true;
    vid.crossOrigin = 'anonymous';
    vid.load();
    registryRef.current.subtitles?.delete(targetId);
    registryRef.current.videos.set(targetId, vid);
    audioEngine.attachMediaElement(targetId, vid);
    attachVideoSubtitles(targetId, vid, first, first.name);

    vid.addEventListener(
      'loadedmetadata',
      () => {
        if (vid.paused && vid.currentTime === 0) {
          try {
            vid.currentTime = 0.01;
          } catch {
            // ignore seek errors
          }
        }
      },
      { once: true }
    );
    vid.addEventListener('ended', () => {
      setInputs((prev) => prev.map((c) => (c.id === targetId ? { ...c, isPlaying: false } : c)));
    });

    const detectVideoAudio = () => {
      const vAny = vid as HTMLVideoElement & {
        mozHasAudio?: boolean;
        webkitAudioDecodedByteCount?: number;
        audioTracks?: { length: number };
      };
      if (vAny.mozHasAudio === false || (vAny.audioTracks && vAny.audioTracks.length === 0)) {
        setInputs((prev) =>
          prev.map((c) =>
            c.id === targetId
              ? { ...c, hasAudio: false, audio: { ...c.audio, muted: true } }
              : c
          )
        );
        vid.removeEventListener('loadeddata', detectVideoAudio);
        vid.removeEventListener('timeupdate', detectVideoAudio);
        return;
      }
      if (
        vAny.mozHasAudio === true ||
        (vAny.audioTracks && vAny.audioTracks.length > 0) ||
        (typeof vAny.webkitAudioDecodedByteCount === 'number' &&
          vAny.webkitAudioDecodedByteCount > 0)
      ) {
        vid.removeEventListener('loadeddata', detectVideoAudio);
        vid.removeEventListener('timeupdate', detectVideoAudio);
        return;
      }
      if (
        !vid.paused &&
        vid.currentTime > 0.35 &&
        typeof vAny.webkitAudioDecodedByteCount === 'number' &&
        vAny.webkitAudioDecodedByteCount === 0
      ) {
        setInputs((prev) =>
          prev.map((c) =>
            c.id === targetId
              ? { ...c, hasAudio: false, audio: { ...c.audio, muted: true } }
              : c
          )
        );
        vid.removeEventListener('loadeddata', detectVideoAudio);
        vid.removeEventListener('timeupdate', detectVideoAudio);
      }
    };
    vid.addEventListener('loadeddata', detectVideoAudio);
    vid.addEventListener('timeupdate', detectVideoAudio);

    setInputs((prev) =>
      prev.map((inp) =>
        inp.id === targetId
          ? {
              ...inp,
              name: cleanName,
              type: 'video',
              category: 'media',
              src: url,
              mediaStorageId,
              slides: undefined,
              slideStorageIds: undefined,
              isPlaying: false,
              loop: true,
              hasAudio: true,
              audio: { ...DEFAULT_AUDIO(false), muted: true },
              mediaStatus: 'ready',
            }
          : inp
      )
    );
    showToast(`Loaded video into #${String(target.number).padStart(2, '0')}`);
  };

  const handleRenameInput = (id: string, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    handleUpdateInput(id, (c) => ({ ...c, name: trimmed.slice(0, 28) }));
    showToast(`Renamed input to ${trimmed.slice(0, 28)}`);
  };

  const handleMoveInput = (id: string, direction: -1 | 1) => {
    setInputs((prev) => {
      const idx = prev.findIndex((i) => i.id === id);
      if (idx === -1) return prev;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const slotNumbers = prev.map((i) => i.number);
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next.map((inp, i) => ({
        ...inp,
        number: slotNumbers[i],
      }));
    });
  };

  const handleResetInputEffects = (id: string) => {
    handleUpdateInput(id, (c) => ({
      ...c,
      colorCorrection: DEFAULT_COLOR(),
      chromaKey: DEFAULT_CHROMA(false),
      ptz: DEFAULT_PTZ(),
    }));
    showToast('Reset color, chroma key & PTZ');
  };

  useEffect(() => {
    try {
      localStorage.setItem(COLOR_GROUPS_STORAGE_KEY, JSON.stringify(inputColorGroups));
    } catch {
      // ignore storage quota errors
    }
  }, [inputColorGroups]);

  const handleAddColorGroup = useCallback(
    (caption: string, color: string) => {
      const safeColor = isValidHexColor(color) ? color.trim() : '#2563EB';
      const trimmedCaption = caption.trim().slice(0, 20);
      setInputColorGroups((prev) => {
        const nextCaption = trimmedCaption || `Group ${prev.length + 1}`;
        const nextGroup: InputColorGroup = {
          id: `grp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          caption: nextCaption,
          color: safeColor,
        };
        return [...prev, nextGroup];
      });
      showToast(`Added color group: ${trimmedCaption || 'Custom Group'}`);
    },
    [showToast]
  );

  const handleUpdateColorGroup = useCallback(
    (id: string, patch: Partial<Pick<InputColorGroup, 'caption' | 'color'>>) => {
      setInputColorGroups((prev) =>
        prev.map((group) => {
          if (group.id !== id) return group;
          const nextCaption =
            typeof patch.caption === 'string'
              ? patch.caption.trim().slice(0, 20) || group.caption
              : group.caption;
          const nextColor =
            patch.color && isValidHexColor(patch.color) ? patch.color.trim() : group.color;
          return {
            ...group,
            caption: nextCaption,
            color: nextColor,
          };
        })
      );
    },
    []
  );

  const handleDeleteColorGroup = useCallback(
    (id: string) => {
      setInputColorGroups((prev) => {
        if (prev.length <= 1) return prev;
        return prev.filter((group) => group.id !== id);
      });
      setInputs((prev) =>
        prev.map((inp) => (inp.colorGroupId === id ? { ...inp, colorGroupId: null } : inp))
      );
      showToast('Removed color group');
    },
    [showToast]
  );

  const handleAssignInputColorGroup = useCallback(
    (inputId: string, groupId: string | null) => {
      setInputs((prev) =>
        prev.map((inp) => (inp.id === inputId ? { ...inp, colorGroupId: groupId } : inp))
      );
      const targetInput = inputs.find((i) => i.id === inputId);
      if (!groupId) {
        if (targetInput) {
          showToast(`Cleared color group from ${targetInput.name}`);
        }
        return;
      }
      const targetGroup = inputColorGroups.find((g) => g.id === groupId);
      if (targetInput && targetGroup) {
        showToast(`Assigned ${targetInput.name} to ${targetGroup.caption}`);
      }
    },
    [inputs, inputColorGroups, showToast]
  );

  // Instant Replay Capture & Playback
  const handleCaptureReplay = useCallback(
    (seconds: number) => {
      const buf = replayBufferRef.current;
      if (buf.length < 3) {
        showToast('Replay buffer needs a moment to fill');
        return;
      }
      const count = Math.min(buf.length, seconds * 3);
      const frames = buf.slice(-count).map((c) => {
        const clone = document.createElement('canvas');
        clone.width = c.width;
        clone.height = c.height;
        clone.getContext('2d')?.drawImage(c, 0, 0);
        return clone;
      });
      const clip: ReplayClip = {
        id: `rep-${Date.now()}`,
        label: `Replay Clip · Last ${seconds}s`,
        frames,
        fps: 3,
        createdAt: new Date().toLocaleTimeString(),
        durationSec: frames.length / 3,
      };
      setReplayClips((prev) => [clip, ...prev]);
      showToast(`Captured ${clip.durationSec.toFixed(1)}s Replay Clip`);
    },
    [showToast]
  );

  const handlePlayReplay = useCallback(
    (clipId: string, speed: number) => {
      const clip = replayClips.find((c) => c.id === clipId);
      if (!clip) return;
      setActiveReplay({ clip, speed, startedAt: performance.now() });
      showToast(`Playing Replay at ${speed}x`);
    },
    [replayClips, showToast]
  );

  const handleSamplePreviewColor = useCallback(
    (normX: number, normY: number) => {
      const pvw = inputs.find((i) => i.id === previewId);
      if (!pvw) {
        setEyedropperActive(false);
        return;
      }
      const hex = sampleRawInputPixelHex(pvw, inputs, registryRef.current, normX, normY);
      setEyedropperActive(false);
      if (!hex) {
        showToast('Could not sample pixel from Preview input');
        return;
      }
      handleUpdateInput(pvw.id, (c) => ({
        ...c,
        chromaKey: { ...c.chromaKey, enabled: true, color: hex },
      }));
      setSelectedInputId(pvw.id);
      showToast(`Chroma Key sampled: ${hex}`);
    },
    [inputs, previewId, handleUpdateInput, showToast]
  );

  // Presets Persistence (localStorage + IndexedDB media blobs)
  const persistPresets = (next: StudioPreset[]) => {
    setPresets(next);
    try {
      localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota
    }
  };

  const handleExportShowFile = useCallback(() => {
    const liveTypes = new Set(['webcam', 'screen', 'audio_input']);
    const sanitizedInputs = inputs
      .filter((i) => !liveTypes.has(i.type))
      .map((i) => ({
        ...i,
        src: i.src?.startsWith('blob:') ? undefined : i.src,
        subtitleTrackLoading: false,
        subtitleScanProgress: undefined,
        audioTrackLoading: false,
      }));

    const showPayload = {
      schema: 'switchboard-show-v1',
      exportedAt: new Date().toISOString(),
      previewId,
      programId,
      transitionType,
      transitionDuration,
      inputs: sanitizedInputs,
      overlays,
      streamSlots,
      recordConfig,
      audioMasterSettings,
      stingerConfig,
      verticalConfig,
      studioPreferences,
      shortcuts,
    };

    const blob = new Blob([JSON.stringify(showPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `switchboard-show-${new Date().toISOString().slice(0, 10)}.switchboard.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(`Exported portable show file (${sanitizedInputs.length} inputs)`);
  }, [
    inputs,
    previewId,
    programId,
    transitionType,
    transitionDuration,
    overlays,
    streamSlots,
    recordConfig,
    audioMasterSettings,
    stingerConfig,
    verticalConfig,
    studioPreferences,
    shortcuts,
    showToast,
  ]);

  const handleImportShowFile = useCallback(
    async (jsonText: string) => {
      try {
        if (!jsonText || jsonText.length > 5 * 1024 * 1024) {
          showToast('Show file is empty or exceeds size limit (5 MB)');
          return;
        }
        const parsed = JSON.parse(jsonText) as Record<string, unknown>;
        if (!parsed || typeof parsed !== 'object' || parsed.schema !== 'switchboard-show-v1') {
          showToast('Invalid .switchboard.json show file format');
          return;
        }
        const rawInputs = Array.isArray(parsed.inputs) ? parsed.inputs.slice(0, 64) : [];
        const safeInputs: BroadcastInput[] = [];
        for (const item of rawInputs) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Partial<BroadcastInput>;
          if (typeof rec.id !== 'string' || typeof rec.type !== 'string' || typeof rec.name !== 'string') {
            continue;
          }
          let safeSourceUrl = rec.sourceUrl;
          if (typeof safeSourceUrl === 'string' && safeSourceUrl.trim()) {
            try {
              const u = new URL(safeSourceUrl.trim());
              if (u.protocol !== 'http:' && u.protocol !== 'https:') {
                safeSourceUrl = undefined;
              }
            } catch {
              safeSourceUrl = undefined;
            }
          }
          safeInputs.push({
            ...rec,
            id: rec.id.slice(0, 64),
            name: rec.name.slice(0, 48),
            sourceUrl: safeSourceUrl,
            src:
              typeof rec.src === 'string' && !rec.src.startsWith('blob:')
                ? rec.src
                : undefined,
            colorCorrection: { ...DEFAULT_COLOR(), ...(rec.colorCorrection || {}) },
            chromaKey: { ...DEFAULT_CHROMA(false), ...(rec.chromaKey || {}) },
            ptz: { ...DEFAULT_PTZ(), ...(rec.ptz || {}) },
            audio: { ...DEFAULT_AUDIO(false), ...(rec.audio || {}) },
          } as BroadcastInput);
        }

        if (safeInputs.length > 0) {
          inputs.forEach((inp) => cleanupInputMedia(inp.id));
          const results = await Promise.all(safeInputs.map((inp) => rehydrateInputMedia(inp)));
          const rehydrated = results.map((r) => r.input);
          setInputs(rehydrated);
          const fallbackId = rehydrated[0]?.id || '';
          const nextPvw =
            typeof parsed.previewId === 'string' && rehydrated.some((i) => i.id === parsed.previewId)
              ? parsed.previewId
              : fallbackId;
          const nextPgm =
            typeof parsed.programId === 'string' && rehydrated.some((i) => i.id === parsed.programId)
              ? parsed.programId
              : rehydrated[1]?.id || fallbackId;
          setPreviewId(nextPvw);
          setProgramId(nextPgm);
          setSelectedInputId(nextPvw);
        }
        if (Array.isArray(parsed.overlays) && parsed.overlays.length === 8) {
          setOverlays(parsed.overlays as OverlayChannelState[]);
        }
        if (typeof parsed.transitionType === 'string') {
          setTransitionType(parsed.transitionType as TransitionType);
        }
        if (typeof parsed.transitionDuration === 'number' && Number.isFinite(parsed.transitionDuration)) {
          setTransitionDuration(Math.max(100, Math.min(5000, parsed.transitionDuration)));
        }
        if (Array.isArray(parsed.streamSlots) && parsed.streamSlots.length === 4) {
          setStreamSlots(parsed.streamSlots as StreamSlotConfig[]);
        }
        if (parsed.recordConfig && typeof parsed.recordConfig === 'object') {
          setRecordConfig((prev) => ({
            ...prev,
            ...(parsed.recordConfig as Partial<RecordConfig>),
          }));
        }
        if (parsed.audioMasterSettings && typeof parsed.audioMasterSettings === 'object') {
          setAudioMasterSettings((prev) => ({
            ...prev,
            ...(parsed.audioMasterSettings as Partial<AudioMasterSettings>),
          }));
        }
        if (parsed.stingerConfig && typeof parsed.stingerConfig === 'object') {
          setStingerConfig((prev) => ({
            ...prev,
            ...(parsed.stingerConfig as Partial<StingerConfig>),
          }));
        }
        if (parsed.verticalConfig && typeof parsed.verticalConfig === 'object') {
          setVerticalConfig((prev) => ({
            ...prev,
            ...(parsed.verticalConfig as Partial<VerticalConfig>),
          }));
        }
        if (parsed.studioPreferences && typeof parsed.studioPreferences === 'object') {
          setStudioPreferences((prev) => ({
            ...prev,
            ...(parsed.studioPreferences as Partial<StudioPreferences>),
          }));
        }
        if (Array.isArray(parsed.shortcuts) && parsed.shortcuts.length > 0) {
          setShortcuts(parsed.shortcuts as ShortcutBinding[]);
        }
        showToast(`Imported show file (${safeInputs.length} inputs restored)`);
      } catch {
        showToast('Failed to parse .switchboard.json show file');
      }
    },
    [inputs, showToast]
  );

  const handleSavePreset = (name: string) => {
    const liveTypes = new Set(['webcam', 'screen', 'audio_input']);
    const savedInputs = inputs.filter((i) => !liveTypes.has(i.type));
    const skippedLiveCount = inputs.length - savedInputs.length;

    const preset: StudioPreset = {
      id: `preset-${Date.now()}`,
      name,
      savedAt: new Date().toLocaleTimeString(),
      previewId,
      programId,
      inputs: savedInputs,
      overlays,
      streamConfig,
      audioMasterSettings,
      stingerConfig,
      skippedLiveCount,
    };
    persistPresets([preset, ...presets]);
    showToast(
      skippedLiveCount > 0
        ? `Saved preset "${name}" (${skippedLiveCount} live device input excluded)`
        : `Saved preset: ${name}`
    );
  };

  const handleLoadPreset = async (id: string) => {
    const found = presets.find((p) => p.id === id);
    if (!found) return;

    inputs.forEach((inp) => cleanupInputMedia(inp.id));
    const results = await Promise.all(found.inputs.map((inp) => rehydrateInputMedia(inp)));
    const rehydrated = results.map((r) => r.input);
    const missingCount = results.filter((r) => r.missingMedia).length;

    const validIds = new Set(rehydrated.map((i) => i.id));
    const reconciled = rehydrated.map((inp) =>
      inp.virtualSet
        ? { ...inp, virtualSet: reconcileVirtualSetSources(inp.virtualSet, validIds) }
        : inp
    );
    setInputs(reconciled);
    const firstVs = reconciled.find((i) => i.virtualSet);
    setActiveVirtualSetId(firstVs ? firstVs.id : null);
    saveVirtualSetsToStorage(
      reconciled.filter((i) => i.virtualSet).map((i) => i.virtualSet!)
    );
    setOverlays(found.overlays);
    const fallbackId = rehydrated[0]?.id || '';
    setPreviewId(rehydrated.some((i) => i.id === found.previewId) ? found.previewId : fallbackId);
    setProgramId(rehydrated.some((i) => i.id === found.programId) ? found.programId : fallbackId);
    setStreamSlots((prev) =>
      prev.map((slot) =>
        slot.id === activeStreamSlotId
          ? { ...slot, ...found.streamConfig, id: slot.id, slotNumber: slot.slotNumber }
          : slot
      )
    );
    if (found.audioMasterSettings) setAudioMasterSettings(found.audioMasterSettings);
    if (found.stingerConfig) setStingerConfig(found.stingerConfig);

    if (missingCount > 0) {
      showToast(`Loaded "${found.name}" (${missingCount} media item missing from browser storage)`);
    } else if (found.skippedLiveCount && found.skippedLiveCount > 0) {
      showToast(`Loaded "${found.name}" · Reconnect ${found.skippedLiveCount} live device input(s)`);
    } else {
      showToast(`Loaded preset: ${found.name}`);
    }
  };

  const handleUpdateShortcut = useCallback((id: string, key: string) => {
    setShortcuts((prev) => {
      const next = prev.map((sc) => (sc.id === id ? { ...sc, key } : sc));
      try {
        localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota
      }
      return next;
    });
  }, []);

  const handleResetShortcuts = useCallback(() => {
    setShortcuts(INITIAL_SHORTCUTS);
    try {
      localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(INITIAL_SHORTCUTS));
    } catch {
      // ignore quota
    }
    showToast('Keyboard shortcuts restored to defaults');
  }, [showToast]);

  // Presentation Stepping (Songs Slide / Bible Verse), Quick Graphics, Service Run Sheet & Remote Control
  const handleStepSongsSlide = useCallback(
    (delta: -1 | 1) => {
      const song =
        songsLibrary.find((s) => s.id === songsState.songId) || songsLibrary[0];
      if (!song || song.slides.length === 0) return;
      const currentIdx = songsState.songId === song.id ? songsState.slideIndex : 0;
      const nextIdx = Math.max(0, Math.min(song.slides.length - 1, currentIdx + delta));
      const slide = song.slides[nextIdx];
      if (!slide) return;
      setSongsState((prev) => ({
        ...prev,
        songId: song.id,
        songTitle: song.title,
        songAuthor: song.author,
        slideIndex: nextIdx,
        slideLabel: slide.label,
        lines: slide.lines,
      }));
    },
    [songsLibrary, songsState.songId, songsState.slideIndex]
  );

  const handleStepBibleVerse = useCallback(
    async (delta: -1 | 1) => {
      const current = bibleState.scripture;
      if (!current) {
        if (savedScriptures.length > 0) {
          setBibleState((prev) => ({ ...prev, scripture: savedScriptures[0] }));
        }
        return;
      }

      const targetVerseNum = Math.max(1, current.startVerse + delta);
      const offlineBible = importedBibles.find((b) => b.code === current.version);
      let chapterVerses: { verse: number; text: string }[] | undefined =
        offlineBible?.books[current.bookId]?.[current.chapter];

      if (!chapterVerses) {
        const cacheKey = `${current.version}:${current.bookId}:${current.chapter}`;
        chapterVerses = bibleChapterCacheRef.current.get(cacheKey);
        if (!chapterVerses) {
          try {
            const res = await fetch(
              `/api/bible/chapter?version=${encodeURIComponent(current.version)}&book=${current.bookId}&chapter=${current.chapter}`
            );
            if (res.ok) {
              const data = (await res.json()) as {
                verses?: { verse: number; text: string }[];
              };
              if (Array.isArray(data.verses) && data.verses.length > 0) {
                chapterVerses = data.verses;
                bibleChapterCacheRef.current.set(cacheKey, chapterVerses);
              }
            }
          } catch {
            // ignore network errors
          }
        }
      }

      if (chapterVerses && chapterVerses.length > 0) {
        const found = chapterVerses.find((v) => v.verse === targetVerseNum);
        if (found) {
          const nextScripture: BibleScriptureItem = {
            id: `${current.version}-${current.bookId}-${current.chapter}-${found.verse}`,
            bookId: current.bookId,
            bookName: current.bookName,
            chapter: current.chapter,
            startVerse: found.verse,
            endVerse: found.verse,
            version: current.version,
            text: found.text,
            reference: `${current.bookName} ${current.chapter}:${found.verse}`,
          };
          setBibleState((prev) => ({ ...prev, scripture: nextScripture }));
          return;
        }
      }

      // Fallback: step through saved scriptures queue
      if (savedScriptures.length > 1) {
        const idx = savedScriptures.findIndex((s) => s.id === current.id);
        const nextIdx =
          idx === -1
            ? 0
            : (idx + delta + savedScriptures.length) % savedScriptures.length;
        setBibleState((prev) => ({ ...prev, scripture: savedScriptures[nextIdx] }));
      }
    },
    [bibleState.scripture, importedBibles, savedScriptures]
  );

  const handleStepActivePresentation = useCallback(
    (delta: -1 | 1) => {
      if (songsState.active || programId === SONGS_INPUT_ID) {
        handleStepSongsSlide(delta);
        return;
      }
      if (bibleState.active || programId === BIBLE_INPUT_ID) {
        void handleStepBibleVerse(delta);
        return;
      }
      if (songsState.songId) {
        handleStepSongsSlide(delta);
      } else if (bibleState.scripture) {
        void handleStepBibleVerse(delta);
      }
    },
    [
      songsState.active,
      songsState.songId,
      bibleState.active,
      bibleState.scripture,
      programId,
      handleStepSongsSlide,
      handleStepBibleVerse,
    ]
  );

  const handleHideLiveGraphics = useCallback(() => {
    setBibleState((prev) => (prev.active ? { ...prev, active: false } : prev));
    setSongsState((prev) => (prev.active ? { ...prev, active: false } : prev));
    setOverlays((prev) =>
      prev.map((o) =>
        o.inputId === BIBLE_INPUT_ID ||
        o.inputId === SONGS_INPUT_ID ||
        o.inputId === QUICK_GFX_INPUT_ID
          ? { ...o, active: false }
          : o
      )
    );
    showToast('Cleared live Bible, Songs & Lower-Third graphics');
  }, [showToast]);

  const handleTriggerGraphicLive = useCallback(
    (cfg: TitleConfig, label: string) => {
      setInputs((prev) => {
        const exists = prev.some((i) => i.id === QUICK_GFX_INPUT_ID);
        if (exists) {
          return prev.map((inp) =>
            inp.id === QUICK_GFX_INPUT_ID
              ? { ...inp, name: `GFX · ${label.slice(0, 18)}`, titleConfig: { ...cfg } }
              : inp
          );
        }
        const nextNum = prev.reduce((max, i) => Math.max(max, i.number), 0) + 1;
        const quickGfxInput: BroadcastInput = {
          id: QUICK_GFX_INPUT_ID,
          number: nextNum,
          name: `GFX · ${label.slice(0, 18)}`,
          type: 'title',
          category: 'titles',
          colorCorrection: DEFAULT_COLOR(),
          chromaKey: DEFAULT_CHROMA(false),
          ptz: DEFAULT_PTZ(),
          audio: { ...DEFAULT_AUDIO(false), muted: true },
          hasAudio: false,
          titleConfig: { ...cfg },
        };
        return [...prev, quickGfxInput];
      });
      setOverlays((prev) =>
        prev.map((o) =>
          o.channel === 1 ? { ...o, inputId: QUICK_GFX_INPUT_ID, active: true } : o
        )
      );
      showToast(`Graphic ON AIR (OVL1): ${label}`);
    },
    [showToast]
  );

  const handleTriggerServiceCue = useCallback(
    (index: number) => {
      const cue = serviceCues[index];
      if (!cue) return;
      setActiveCueIndex(index);

      if (cue.kind === 'song' && cue.songId) {
        const song = songsLibrary.find((s) => s.id === cue.songId);
        if (song && song.slides.length > 0) {
          setBibleState((prev) => (prev.active ? { ...prev, active: false } : prev));
          setSongsState((prev) => ({
            ...prev,
            active: true,
            songId: song.id,
            songTitle: song.title,
            songAuthor: song.author,
            slideIndex: 0,
            slideLabel: song.slides[0].label,
            lines: song.slides[0].lines,
            fxTriggerMs: prev.fx && prev.fx !== 'none' ? performance.now() : prev.fxTriggerMs,
          }));
          showToast(`Cue Live · Song: ${song.title}`);
        }
      } else if (cue.kind === 'bible' && cue.scripture) {
        setSongsState((prev) => (prev.active ? { ...prev, active: false } : prev));
        setBibleState((prev) => ({
          ...prev,
          active: true,
          version: cue.scripture!.version,
          scripture: cue.scripture!,
          fxTriggerMs: prev.fx && prev.fx !== 'none' ? performance.now() : prev.fxTriggerMs,
        }));
        showToast(`Cue Live · ${cue.scripture.reference}`);
      } else if (cue.kind === 'input' && cue.inputId) {
        handleQuickPlay(cue.inputId);
        showToast(`Cue Live · ${cue.title}`);
      } else if (cue.kind === 'graphic' && cue.graphicConfig) {
        handleTriggerGraphicLive(cue.graphicConfig, cue.title);
      }
    },
    [serviceCues, songsLibrary, handleQuickPlay, handleTriggerGraphicLive, showToast]
  );

  const handleStepServiceCue = useCallback(
    (delta: -1 | 1) => {
      if (serviceCues.length === 0) return;
      const nextIdx =
        activeCueIndex < 0
          ? delta > 0
            ? 0
            : serviceCues.length - 1
          : Math.max(0, Math.min(serviceCues.length - 1, activeCueIndex + delta));
      handleTriggerServiceCue(nextIdx);
    },
    [serviceCues.length, activeCueIndex, handleTriggerServiceCue]
  );

  // Stage Monitor "NEXT UP" Preview computation
  const stageNextPreview = useMemo(() => {
    if (songsState.active && songsState.songId) {
      const song = songsLibrary.find((s) => s.id === songsState.songId);
      if (song && songsState.slideIndex + 1 < song.slides.length) {
        const nextSlide = song.slides[songsState.slideIndex + 1];
        return {
          label: nextSlide.label || `Slide ${songsState.slideIndex + 2}`,
          text: nextSlide.lines.join(' / '),
        };
      }
    }
    if (bibleState.active && bibleState.scripture) {
      const scr = bibleState.scripture;
      const nextVerseNum = scr.endVerse + 1;
      const imp = importedBibles.find((b) => b.code === scr.version);
      const chVerses = imp?.books[scr.bookId]?.[scr.chapter];
      const nextVerseObj = chVerses?.find((v) => v.verse === nextVerseNum);
      if (nextVerseObj) {
        return {
          label: `${scr.bookName} ${scr.chapter}:${nextVerseObj.verse}`,
          text: nextVerseObj.text,
        };
      }
    }
    if (serviceCues.length > 0) {
      const nextCue = serviceCues[activeCueIndex + 1];
      if (nextCue) {
        return {
          label: `Next Cue · ${nextCue.kind.toUpperCase()}`,
          text: `${nextCue.title}${nextCue.subtitle ? ` — ${nextCue.subtitle}` : ''}`,
        };
      }
    }
    return null;
  }, [
    songsState.active,
    songsState.songId,
    songsState.slideIndex,
    songsLibrary,
    bibleState.active,
    bibleState.scripture,
    importedBibles,
    serviceCues,
    activeCueIndex,
  ]);

  // Live Studio WebSocket Host for Mobile Web Controller (/ws/remote?role=studio)
  const remoteHandlersRef = useRef({
    handleCut,
    handleAutoTransition,
    handleCutDirectToProgram,
    handleTBarChange,
    handleUpdateInput,
    handleStepBibleVerse,
    handleStepSongsSlide,
    handleHideLiveGraphics,
    handleStepServiceCue,
  });
  remoteHandlersRef.current = {
    handleCut,
    handleAutoTransition,
    handleCutDirectToProgram,
    handleTBarChange,
    handleUpdateInput,
    handleStepBibleVerse,
    handleStepSongsSlide,
    handleHideLiveGraphics,
    handleStepServiceCue,
  };

  // Web MIDI Controller Engine Sync
  useEffect(() => {
    studioMidiEngine.setCallbacks({
      onTBar: (norm01) => remoteHandlersRef.current.handleTBarChange(norm01),
      onCut: () => remoteHandlersRef.current.handleCut(),
      onAuto: () => remoteHandlersRef.current.handleAutoTransition(),
      onFtb: () => setFtbActive((f) => !f),
      onMasterVolume: (vol) => {
        audioEngine.ensureContext();
        setMasterVolume(vol);
      },
      onMasterMute: () => {
        audioEngine.ensureContext();
        setMasterMuted((m) => !m);
      },
      onInputVolume: (inputId, vol) => {
        audioEngine.ensureContext();
        remoteHandlersRef.current.handleUpdateInput(inputId, (inp) => ({
          ...inp,
          audio: { ...inp.audio, volume: vol, muted: vol > 0 ? false : inp.audio.muted },
        }));
      },
      onInputMute: (inputId) => {
        audioEngine.ensureContext();
        remoteHandlersRef.current.handleUpdateInput(inputId, (inp) => ({
          ...inp,
          audio: { ...inp.audio, muted: !inp.audio.muted },
        }));
      },
    });
  }, []);

  useEffect(() => {
    studioMidiEngine.setMappings(studioPreferences.midiMappings || []);
  }, [studioPreferences.midiMappings]);

  useEffect(() => {
    void studioMidiEngine.setEnabled(Boolean(studioPreferences.midiEnabled));
  }, [studioPreferences.midiEnabled]);

  const buildRemoteSnapshot = useCallback((): RemoteStudioSnapshot => {
    const activeSong = songsLibrary.find((s) => s.id === songsState.songId);
    const activeCue = activeCueIndex >= 0 ? serviceCues[activeCueIndex] : undefined;
    return {
      programId,
      previewId,
      ftbActive,
      masterMuted,
      isStreaming,
      isRecording,
      inputs: inputs.map((i) => ({
        id: i.id,
        number: i.number,
        name: i.name,
        type: i.type,
      })),
      bibleActive: bibleState.active,
      bibleReference: bibleState.scripture
        ? `${bibleState.scripture.reference} (${bibleState.scripture.version})`
        : '',
      bibleText: bibleState.scripture?.text || '',
      songsActive: songsState.active,
      songTitle: songsState.songTitle,
      songSlideLabel: songsState.slideLabel,
      songSlideText: songsState.lines.join(' / '),
      songSlideIndex: songsState.slideIndex,
      songSlideCount: activeSong?.slides.length || 0,
      activeCueTitle: activeCue ? activeCue.title : '',
      readOnly: studioPreferences.webControllerReadOnly,
      updatedAt: Date.now(),
    };
  }, [
    programId,
    previewId,
    ftbActive,
    masterMuted,
    isStreaming,
    isRecording,
    inputs,
    bibleState,
    songsState,
    songsLibrary,
    serviceCues,
    activeCueIndex,
    studioPreferences.webControllerReadOnly,
  ]);

  const latestRemoteSnapshotRef = useRef<RemoteStudioSnapshot>(buildRemoteSnapshot());
  latestRemoteSnapshotRef.current = buildRemoteSnapshot();

  const latestRemotePrefsRef = useRef({
    enabled: studioPreferences.webControllerEnabled,
    readOnly: studioPreferences.webControllerReadOnly,
    passcode: studioPreferences.webControllerPasscode,
  });
  latestRemotePrefsRef.current = {
    enabled: studioPreferences.webControllerEnabled,
    readOnly: studioPreferences.webControllerReadOnly,
    passcode: studioPreferences.webControllerPasscode,
  };

  useEffect(() => {
    if (!studioPreferences.webControllerEnabled) {
      if (remoteWsRef.current) {
        remoteWsRef.current.close();
        remoteWsRef.current = null;
      }
      setRemoteClientsCount(0);
      return;
    }

    let closedByCleanup = false;
    let reconnectTimer: number | null = null;
    let reconnectAttempts = 0;
    const MAX_CONSECUTIVE_FAILS = 4;

    const scheduleReconnect = () => {
      if (closedByCleanup || reconnectAttempts >= MAX_CONSECUTIVE_FAILS) return;
      const delay = Math.min(60000, 5000 * Math.pow(2, Math.min(4, reconnectAttempts)));
      reconnectAttempts += 1;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      reconnectTimer = window.setTimeout(connectStudioRemoteBridge, delay);
    };

    const connectStudioRemoteBridge = () => {
      if (closedByCleanup) return;
      if (document.hidden) {
        reconnectTimer = window.setTimeout(connectStudioRemoteBridge, 10000);
        return;
      }
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      let ws: WebSocket;
      try {
        ws = new WebSocket(`${protocol}//${window.location.host}/ws/remote?role=studio`);
      } catch {
        scheduleReconnect();
        return;
      }
      remoteWsRef.current = ws;

      ws.onopen = () => {
        reconnectAttempts = 0;
        const cfg = latestRemotePrefsRef.current;
        try {
          ws.send(
            JSON.stringify({
              type: 'config',
              enabled: cfg.enabled,
              readOnly: cfg.readOnly,
              passcode: cfg.passcode,
            })
          );
          ws.send(
            JSON.stringify({
              type: 'snapshot',
              snapshot: latestRemoteSnapshotRef.current,
            })
          );
        } catch {
          // ignore send errors on closed/blocked socket
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            count?: number;
            command?: RemoteCommand;
          };
          if (msg.type === 'clients' && typeof msg.count === 'number') {
            setRemoteClientsCount(msg.count);
            return;
          }
          if (msg.type === 'command' && msg.command) {
            const cmd = msg.command;
            const h = remoteHandlersRef.current;
            switch (cmd.action) {
              case 'cut':
                h.handleCut();
                break;
              case 'auto':
                h.handleAutoTransition();
                break;
              case 'ftb':
                setFtbActive((f) => !f);
                break;
              case 'mute':
                setMasterMuted((m) => !m);
                break;
              case 'preview':
                setPreviewId(cmd.inputId);
                break;
              case 'program':
                h.handleCutDirectToProgram(cmd.inputId);
                break;
              case 'bible-toggle':
                setBibleState((prev) => ({ ...prev, active: !prev.active }));
                break;
              case 'bible-step':
                void h.handleStepBibleVerse(cmd.delta);
                break;
              case 'songs-toggle':
                setSongsState((prev) => ({ ...prev, active: !prev.active }));
                break;
              case 'songs-step':
                h.handleStepSongsSlide(cmd.delta);
                break;
              case 'hide-gfx':
                h.handleHideLiveGraphics();
                break;
              case 'cue-step':
                h.handleStepServiceCue(cmd.delta);
                break;
            }
          }
        } catch {
          // ignore malformed message
        }
      };

      ws.onclose = () => {
        if (remoteWsRef.current === ws) remoteWsRef.current = null;
        scheduleReconnect();
      };
    };

    const handleVisibility = () => {
      if (!document.hidden && !closedByCleanup && !remoteWsRef.current && reconnectAttempts >= MAX_CONSECUTIVE_FAILS) {
        reconnectAttempts = 0;
        connectStudioRemoteBridge();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    connectStudioRemoteBridge();
    return () => {
      closedByCleanup = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      remoteWsRef.current?.close();
    };
  }, [studioPreferences.webControllerEnabled]);

  useEffect(() => {
    const ws = remoteWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'config',
          enabled: studioPreferences.webControllerEnabled,
          readOnly: studioPreferences.webControllerReadOnly,
          passcode: studioPreferences.webControllerPasscode,
        })
      );
    }
  }, [
    studioPreferences.webControllerEnabled,
    studioPreferences.webControllerReadOnly,
    studioPreferences.webControllerPasscode,
  ]);

  useEffect(() => {
    const ws = remoteWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'snapshot',
          snapshot: latestRemoteSnapshotRef.current,
        })
      );
    }
  }, [
    programId,
    previewId,
    ftbActive,
    masterMuted,
    isStreaming,
    isRecording,
    inputs,
    bibleState,
    songsState,
    serviceCues,
    activeCueIndex,
    studioPreferences.webControllerReadOnly,
  ]);

  // Keep any Telestrator input card(s) synchronized with the live studio & remote strokes
  useEffect(() => {
    setInputs((prev) => {
      if (!prev.some((inp) => inp.type === 'telestrator')) return prev;
      return prev.map((inp) =>
        inp.type === 'telestrator' ? { ...inp, telestratorStrokes } : inp
      );
    });
  }, [telestratorStrokes]);

  const sendTelestratorWs = useCallback((payload: Record<string, unknown>) => {
    const ws = telestratorWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const handleTelestratorUpsertStroke = useCallback(
    (stroke: TelestratorStroke) => {
      setTelestratorStrokes((prev) => {
        const idx = prev.findIndex((s) => s.id === stroke.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = stroke;
          return next;
        }
        return [...prev.slice(-199), stroke];
      });
      telestratorLocalRedoRef.current = [];
      setTelestratorCanRedo(false);
      sendTelestratorWs({ type: 'stroke:upsert', stroke });
    },
    [sendTelestratorWs]
  );

  const handleTelestratorDeleteStroke = useCallback(
    (id: string) => {
      setTelestratorStrokes((prev) => prev.filter((s) => s.id !== id));
      sendTelestratorWs({ type: 'stroke:delete', id });
    },
    [sendTelestratorWs]
  );

  const handleTelestratorUndo = useCallback(() => {
    setTelestratorStrokes((prev) => {
      if (prev.length === 0) return prev;
      const removed = prev[prev.length - 1];
      telestratorLocalRedoRef.current = [...telestratorLocalRedoRef.current.slice(-49), removed];
      setTelestratorCanRedo(true);
      return prev.slice(0, -1);
    });
    sendTelestratorWs({ type: 'undo' });
  }, [sendTelestratorWs]);

  const handleTelestratorRedo = useCallback(() => {
    const ws = telestratorWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'redo' }));
      return;
    }
    const stack = telestratorLocalRedoRef.current;
    if (stack.length > 0) {
      const restored = stack[stack.length - 1];
      telestratorLocalRedoRef.current = stack.slice(0, -1);
      setTelestratorCanRedo(telestratorLocalRedoRef.current.length > 0);
      setTelestratorStrokes((prev) =>
        prev.some((s) => s.id === restored.id) ? prev : [...prev, restored]
      );
    }
  }, []);

  const handleTelestratorClear = useCallback(() => {
    setTelestratorStrokes([]);
    telestratorLocalRedoRef.current = [];
    setTelestratorCanRedo(false);
    sendTelestratorWs({ type: 'clear' });
  }, [sendTelestratorWs]);

  const handleAddOrFocusTelestratorInput = useCallback((): string => {
    const existing = stateRef.current.inputs.find((i) => i.type === 'telestrator');
    if (existing) {
      setPreviewId(existing.id);
      setSelectedInputId(existing.id);
      showToast(`Selected Telestrator Input (${existing.name})`);
      return existing.id;
    }
    const assignedNumber = nextNumber;
    const id = `inp-telestrator-${Date.now()}`;
    const newInp: BroadcastInput = {
      id,
      number: assignedNumber,
      name: 'Telestrator Overlay',
      type: 'telestrator',
      category: 'titles',
      isPlaying: false,
      loop: true,
      colorCorrection: DEFAULT_COLOR(),
      chromaKey: DEFAULT_CHROMA(false),
      ptz: DEFAULT_PTZ(),
      audio: { ...DEFAULT_AUDIO(false), muted: true },
      hasAudio: false,
      telestratorStrokes: telestratorStrokesRef.current,
    };
    addOrFillBlankInput(newInp);
    showToast('Added Telestrator as Input');
    return id;
  }, [nextNumber, addOrFillBlankInput, showToast]);

  const handleToggleTelestratorOverlay = useCallback(() => {
    const existing = stateRef.current.inputs.find((i) => i.type === 'telestrator');
    const targetId = existing ? existing.id : handleAddOrFocusTelestratorInput();
    setOverlays((prev) => {
      const alreadyOn = prev.find((o) => o.inputId === targetId && o.active);
      if (alreadyOn) {
        showToast(`Telestrator Overlay ${alreadyOn.channel} OFF`);
        return prev.map((o) => (o.channel === alreadyOn.channel ? { ...o, active: false } : o));
      }
      const preferred =
        prev.find((o) => o.inputId === targetId) ||
        prev.find((o) => o.channel === 4 && !o.active) ||
        prev.find((o) => !o.active) ||
        prev[3] ||
        prev[0];
      if (!preferred) return prev;
      showToast(`Telestrator LIVE on Overlay ${preferred.channel}`);
      return prev.map((o) =>
        o.channel === preferred.channel ? { ...o, inputId: targetId, active: true } : o
      );
    });
  }, [handleAddOrFocusTelestratorInput, showToast]);

  const handleCopyTelestratorUrl = useCallback(() => {
    const url = `${window.location.origin}/telestrator`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    showToast(`Copied Telestrator Browser Control URL: ${url}`);
  }, [showToast]);

  const handleSyncTeleprompterDisplay = useCallback((displayState: TeleprompterDisplayState) => {
    setInputs((prev) => {
      if (!prev.some((i) => i.type === 'teleprompter')) return prev;
      return prev.map((i) =>
        i.type === 'teleprompter' ? { ...i, teleprompterDisplay: displayState } : i
      );
    });
  }, []);

  const handleDisplayTeleprompterAsInput = useCallback(
    (displayState: TeleprompterDisplayState) => {
      const existing = stateRef.current.inputs.find((i) => i.type === 'teleprompter');
      if (existing) {
        setInputs((prev) =>
          prev.map((i) =>
            i.id === existing.id ? { ...i, teleprompterDisplay: displayState } : i
          )
        );
        setPreviewId(existing.id);
        setSelectedInputId(existing.id);
        showToast(`Selected Teleprompter Input (${existing.name})`);
        return;
      }
      const assignedNumber = nextNumber;
      const id = `inp-teleprompter-${Date.now()}`;
      const newInp: BroadcastInput = {
        id,
        number: assignedNumber,
        name: 'Teleprompter',
        type: 'teleprompter',
        category: 'titles',
        isPlaying: false,
        loop: true,
        colorCorrection: DEFAULT_COLOR(),
        chromaKey: DEFAULT_CHROMA(false),
        ptz: DEFAULT_PTZ(),
        audio: { ...DEFAULT_AUDIO(false), muted: true },
        hasAudio: false,
        teleprompterDisplay: displayState,
      };
      addOrFillBlankInput(newInp);
      showToast('Added Teleprompter as Input');
    },
    [nextNumber, addOrFillBlankInput, showToast]
  );

  const telestratorActionHandlersRef = useRef({
    handleAddOrFocusTelestratorInput,
    handleToggleTelestratorOverlay,
  });
  telestratorActionHandlersRef.current = {
    handleAddOrFocusTelestratorInput,
    handleToggleTelestratorOverlay,
  };

  // Studio WebSocket Bridge for Collaborative Telestrator (/ws/telestrator?role=studio)
  useEffect(() => {
    let closedByCleanup = false;
    let reconnectTimer: number | null = null;
    let reconnectAttempts = 0;
    const MAX_CONSECUTIVE_FAILS = 4;

    const scheduleReconnect = () => {
      if (closedByCleanup || reconnectAttempts >= MAX_CONSECUTIVE_FAILS) return;
      const delay = Math.min(60000, 5000 * Math.pow(2, Math.min(4, reconnectAttempts)));
      reconnectAttempts += 1;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      reconnectTimer = window.setTimeout(connectTelestratorStudio, delay);
    };

    const connectTelestratorStudio = () => {
      if (closedByCleanup) return;
      if (document.hidden) {
        reconnectTimer = window.setTimeout(connectTelestratorStudio, 10000);
        return;
      }
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      let ws: WebSocket;
      try {
        ws = new WebSocket(`${protocol}//${window.location.host}/ws/telestrator?role=studio`);
      } catch {
        scheduleReconnect();
        return;
      }
      telestratorWsRef.current = ws;

      ws.onopen = () => {
        reconnectAttempts = 0;
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            strokes?: TelestratorStroke[];
            canRedo?: boolean;
            clientCount?: number;
            action?: string;
          };
          if (msg.type === 'init' || msg.type === 'state') {
            if (Array.isArray(msg.strokes)) {
              setTelestratorStrokes(msg.strokes);
            }
            if (typeof msg.canRedo === 'boolean') {
              setTelestratorCanRedo(msg.canRedo);
            }
            if (typeof msg.clientCount === 'number') {
              setTelestratorClientCount(msg.clientCount);
            }
            return;
          }
          if (msg.type === 'studio:action') {
            if (msg.action === 'add-as-input') {
              telestratorActionHandlersRef.current.handleAddOrFocusTelestratorInput();
            } else if (msg.action === 'toggle-overlay') {
              telestratorActionHandlersRef.current.handleToggleTelestratorOverlay();
            }
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (telestratorWsRef.current === ws) telestratorWsRef.current = null;
        scheduleReconnect();
      };
    };

    const handleVisibility = () => {
      if (!document.hidden && !closedByCleanup && !telestratorWsRef.current && reconnectAttempts >= MAX_CONSECUTIVE_FAILS) {
        reconnectAttempts = 0;
        connectTelestratorStudio();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // Delay initial socket upgrade slightly so page boot stays lightweight
    reconnectTimer = window.setTimeout(connectTelestratorStudio, 1500);
    return () => {
      closedByCleanup = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      telestratorWsRef.current?.close();
      telestratorWsRef.current = null;
    };
  }, []);

  // Relay lightweight live Preview frames (4fps, 640x360) to remote /telestrator browser users when connected
  useEffect(() => {
    if (telestratorClientCount <= 0) return;
    const timer = window.setInterval(() => {
      const ws = telestratorWsRef.current;
      const previewCanvas = previewCanvasRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN || !previewCanvas) return;
      if (!telestratorFrameCanvasRef.current) {
        const c = document.createElement('canvas');
        c.width = 640;
        c.height = 360;
        telestratorFrameCanvasRef.current = c;
      }
      const off = telestratorFrameCanvasRef.current;
      const ctx = off.getContext('2d');
      if (!ctx) return;
      try {
        ctx.drawImage(previewCanvas, 0, 0, off.width, off.height);
        const frame = off.toDataURL('image/jpeg', 0.55);
        const curInputs = stateRef.current.inputs;
        const curTel = curInputs.find((i) => i.type === 'telestrator');
        const curPreview = curInputs.find((i) => i.id === stateRef.current.previewId);
        const overlayActive = Boolean(
          curTel && stateRef.current.overlays.some((o) => o.inputId === curTel.id && o.active)
        );
        ws.send(
          JSON.stringify({
            type: 'frame',
            frame,
            meta: {
              inputExists: Boolean(curTel),
              overlayActive,
              previewName: curPreview ? `${curPreview.number}. ${curPreview.name}` : 'Preview',
            },
          })
        );
      } catch {
        // ignore tainted canvas frames
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [telestratorClientCount]);

  // Global Broadcast Hotkeys (paused automatically whenever a modal or editable field is active)
  const anyModalOpen =
    addModalOpen ||
    (titleDesignerWindow.open && !titleDesignerWindow.minimized && focusedFloatingWindow === 'title') ||
    settingsModal.open ||
    verticalSettingsOpen ||
    streamSettingsOpen ||
    recordSettingsOpen ||
    isExternalOpen ||
    stageMonitorOpen ||
    showIntro;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (anyModalOpen) return;
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        tag === 'iframe' ||
        tag === 'webview' ||
        Boolean(targetEl?.isContentEditable) ||
        Boolean(targetEl?.closest?.('[data-browser-nav-mode="mouse-keyboard"]'))
      ) {
        return;
      }
      const activeTag = document.activeElement?.tagName?.toLowerCase();
      if (activeTag === 'iframe' || activeTag === 'webview') {
        return;
      }

      const matchesBinding = (bindingKey: string) => {
        if (bindingKey === 'Space') return e.code === 'Space';
        if (bindingKey === 'Enter') return e.code === 'Enter' || e.key === 'Enter';
        if (bindingKey === 'PageDown' || bindingKey === 'PageUp' || bindingKey === 'Escape') {
          return e.key === bindingKey || e.code === bindingKey;
        }
        if (/^F[1-9][0-2]?$/i.test(bindingKey)) return e.key.toUpperCase() === bindingKey.toUpperCase();
        return e.key.toLowerCase() === bindingKey.toLowerCase();
      };

      const matched = shortcuts.find((sc) => matchesBinding(sc.key));
      if (matched) {
        if (matched.id === 'sc-cut') {
          e.preventDefault();
          handleCut();
          return;
        }
        if (matched.id === 'sc-auto') {
          e.preventDefault();
          handleAutoTransition();
          return;
        }
        if (matched.id === 'sc-ftb') {
          setFtbActive((f) => !f);
          return;
        }
        if (matched.id === 'sc-mute') {
          setMasterMuted((m) => !m);
          return;
        }
        if (matched.id === 'sc-rep') {
          handleCaptureReplay(5);
          return;
        }
        if (matched.id === 'sc-next-slide') {
          e.preventDefault();
          handleStepActivePresentation(1);
          return;
        }
        if (matched.id === 'sc-prev-slide') {
          e.preventDefault();
          handleStepActivePresentation(-1);
          return;
        }
        if (matched.id === 'sc-bible-live') {
          e.preventDefault();
          setBibleState((prev) => ({ ...prev, active: !prev.active }));
          return;
        }
        if (matched.id === 'sc-songs-live') {
          e.preventDefault();
          setSongsState((prev) => ({ ...prev, active: !prev.active }));
          return;
        }
        if (matched.id === 'sc-hide-gfx') {
          e.preventDefault();
          handleHideLiveGraphics();
          return;
        }
        const ovMatch = /^sc-ov([1-8])$/.exec(matched.id);
        if (ovMatch) {
          e.preventDefault();
          handleToggleOverlay(parseInt(ovMatch[1], 10) as OverlayChannelNumber);
          return;
        }
      }

      if (/^[1-9]$/.test(e.key)) {
        const idx = parseInt(e.key, 10) - 1;
        if (inputs[idx]) setPreviewId(inputs[idx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    anyModalOpen,
    shortcuts,
    inputs,
    handleCut,
    handleAutoTransition,
    handleToggleOverlay,
    handleCaptureReplay,
    handleStepActivePresentation,
    handleHideLiveGraphics,
  ]);

  const previewInput = inputs.find((i) => i.id === previewId);
  const programInput = inputs.find((i) => i.id === programId);
  const verticalSourceInput = verticalConfig.linkedToProgram
    ? programInput
    : inputs.find((i) => i.id === verticalConfig.sourceInputId) || programInput;
  const selectedInput = inputs.find((i) => i.id === selectedInputId) || inputs[0];

  const handleIntroComplete = useCallback(() => {
    setShowIntro(false);
    try {
      if (!localStorage.getItem(PRODUCTION_SETUP_DONE_KEY)) {
        setProductionSetupModal({ open: true, isFirstRun: true });
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleConfirmProductionSetup = useCallback(
    (selection: {
      outputSize: StudioPreferences['outputSize'];
      masterFrameRate: StudioPreferences['masterFrameRate'];
      outputAspectRatio: StudioPreferences['outputAspectRatio'];
    }) => {
      setStudioPreferences((prev) => ({
        ...prev,
        outputSize: selection.outputSize,
        masterFrameRate: selection.masterFrameRate,
        outputAspectRatio: selection.outputAspectRatio,
      }));
      try {
        localStorage.setItem(PRODUCTION_SETUP_DONE_KEY, '1');
      } catch {
        // ignore storage errors
      }
      setProductionSetupModal({ open: false, isFirstRun: false });
      showToast(
        `Production set to ${formatResolutionDisplay(selection.outputSize)} · ${getFrameRateLabel(selection.masterFrameRate)}`
      );
    },
    [showToast]
  );

  const handleApplyShowProfile = useCallback(
    (profile: ShowProfile) => {
      setStudioPreferences((prev) => ({
        ...prev,
        outputSize: profile.outputSize,
        masterFrameRate: profile.masterFrameRate,
        outputAspectRatio: profile.outputAspectRatio,
      }));
      setBibleState((prev) => ({
        ...prev,
        version: profile.bibleVersion,
        layout: profile.bibleLayout,
        fontScale: profile.bibleFontScale,
        verseFontScale: profile.bibleVerseFontScale,
        fx: profile.bibleFx,
        showVerseNumber: profile.bibleShowVerseNumber,
        dualVersionEnabled: profile.bibleDualVersionEnabled,
        secondaryVersion: profile.bibleSecondaryVersion,
        autoSplitLong: profile.bibleAutoSplitLong,
      }));
      setSongsState((prev) => ({
        ...prev,
        layout: profile.songsLayout,
        fx: profile.songsFx,
        fontScale: profile.songsFontScale,
      }));
      showToast(`Applied show profile "${profile.name}"`);
    },
    [showToast]
  );

  return (
    <div className="w-screen h-screen overflow-hidden bg-studio-outer flex flex-col">
      {showIntro && <IntroSplash onComplete={handleIntroComplete} />}
      <ProductionSetupModal
        open={productionSetupModal.open}
        isFirstRun={productionSetupModal.isFirstRun}
        currentResolution={studioPreferences.outputSize}
        currentFrameRate={studioPreferences.masterFrameRate}
        currentAspectRatio={studioPreferences.outputAspectRatio}
        onConfirm={handleConfirmProductionSetup}
        onClose={() => setProductionSetupModal({ open: false, isFirstRun: false })}
      />
      <ShowProfilesModal
        open={showProfilesOpen}
        onClose={() => setShowProfilesOpen(false)}
        studioPreferences={studioPreferences}
        bibleState={bibleState}
        songsState={songsState}
        onApplyProfile={handleApplyShowProfile}
        onShowToast={showToast}
      />
      <div className="w-full h-full flex flex-col overflow-y-auto lg:overflow-hidden bg-studio-bg bg-[radial-gradient(ellipse_at_top,_var(--t-glow),_transparent_52%),radial-gradient(ellipse_at_bottom_right,_var(--t-glow-2),_transparent_62%)] text-studio-fg">
      {/* TOP BAR: Wordmark — Studio Nav — Settings */}
      <header className="shrink-0 flex items-center justify-between gap-4 px-3 py-1.5 bg-studio-card/90 backdrop-blur-xl border-b border-studio-border/85 shadow-[inset_0_-1px_0_var(--t-glow),0_4px_20px_rgba(0,0,0,0.55)] sticky top-0 z-30">
        <a
          href="#top"
          onClick={(e) => e.preventDefault()}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 group"
        >
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-md bg-gradient-to-b from-studio-pri-hi via-studio-pri to-studio-sec backdrop-blur-md border border-studio-pri-hi/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_4px_14px_var(--t-glow-2)] flex items-center justify-center text-white font-display font-extrabold text-[17px] leading-none shrink-0"
          >
            s
          </span>
          <span className="flex flex-col leading-none">
            <span className="text-[15px] font-display font-bold tracking-tight text-white leading-none">
              Switchboard
            </span>
            <span className="text-[10px] font-normal text-zinc-400 leading-none mt-0.5">
              Live production studio
            </span>
          </span>
        </a>

        <nav className="hidden md:flex items-center gap-1.5 text-xs font-medium text-zinc-200">
          <button
            type="button"
            onClick={() => {
              setSettingsWindowMinimized(false);
              setFocusedFloatingWindow('settings');
              setSettingsModal({ open: true, tab: 'options' });
            }}
            title="Open Presets & Show Files"
            className="px-2.5 py-1 rounded-md border bg-zinc-950/80 hover:bg-studio-sec/75 text-zinc-200 hover:text-white border-white/12 hover:border-studio-pri/50 transition-all duration-150 whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <Bookmark className="w-3.5 h-3.5 text-studio-pri-hi" />
            <span>Presets</span>
          </button>
          <button
            type="button"
            onClick={toggleTeleprompterWindow}
            title="Open Teleprompter Studio"
            className={`px-2.5 py-1 rounded-md border transition-all duration-150 whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              teleprompterWindow.open && !teleprompterWindow.minimized
                ? 'bg-studio-sec/85 text-white border-studio-pri/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                : 'bg-zinc-950/80 hover:bg-studio-sec/75 text-zinc-200 hover:text-white border-white/12 hover:border-studio-pri/50'
            }`}
          >
            <ScrollText className="w-3.5 h-3.5 text-studio-pri-hi" />
            <span>Teleprompter</span>
          </button>
          <button
            type="button"
            onClick={toggleTitleDesignerWindow}
            title="Open Title Studio"
            className={`px-2.5 py-1 rounded-md border transition-all duration-150 whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              titleDesignerWindow.open && !titleDesignerWindow.minimized
                ? 'bg-studio-sec/85 text-white border-studio-pri/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                : 'bg-zinc-950/80 hover:bg-studio-sec/75 text-zinc-200 hover:text-white border-white/12 hover:border-studio-pri/50'
            }`}
          >
            <Type className="w-3.5 h-3.5 text-studio-pri-hi" />
            <span>Title Studio</span>
          </button>
          <button
            type="button"
            onClick={toggleRunSheetWindow}
            title="Open Service Run Sheet"
            className={`px-2.5 py-1 rounded-md border transition-all duration-150 whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              runSheetWindow.open && !runSheetWindow.minimized
                ? 'bg-studio-sec/85 text-white border-studio-pri/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                : 'bg-zinc-950/80 hover:bg-studio-sec/75 text-zinc-200 hover:text-white border-white/12 hover:border-studio-pri/50'
            }`}
          >
            <ListOrdered className="w-3.5 h-3.5 text-studio-pri-hi" />
            <span>Run Sheet</span>
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDockLayout((prev) => ({ ...prev, locked: !prev.locked }))}
            title={
              dockLayout.locked
                ? 'Unlock Docks to Resize Panels'
                : 'Lock Docks (Save Panel Layout)'
            }
            aria-label={dockLayout.locked ? 'Unlock docks' : 'Lock docks'}
            aria-pressed={!dockLayout.locked}
            className={`px-2 py-1 text-xs font-medium rounded-md border transition-all duration-150 whitespace-nowrap shrink-0 flex items-center gap-1 ${
              dockLayout.locked
                ? 'bg-zinc-950/80 hover:bg-studio-sec/75 text-zinc-300 hover:text-white border-white/12 hover:border-studio-pri/50'
                : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-400/60 shadow-[0_0_10px_rgba(245,158,11,0.28)]'
            }`}
          >
            {dockLayout.locked ? (
              <Lock className="w-3.5 h-3.5" />
            ) : (
              <Unlock className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowProfilesOpen(true)}
            title="Show Profiles (Save/Switch Production Setups)"
            className="px-2.5 py-1 text-xs font-medium rounded-md border bg-zinc-950/80 hover:bg-studio-sec/75 text-zinc-200 hover:text-white border-white/12 hover:border-studio-pri/50 transition-all duration-150 whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <Layers className="w-3.5 h-3.5 text-studio-pri-hi" />
            <span>Profiles</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSettingsWindowMinimized(false);
              setFocusedFloatingWindow('settings');
              setSettingsModal({ open: true, tab: 'display' });
            }}
            title="Open Main Studio Settings"
            className="px-3 py-1 text-xs font-semibold rounded-md border bg-studio-sec/80 hover:bg-studio-sec-hover/88 backdrop-blur-md text-white border-studio-pri/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_2px_10px_var(--t-glow-2)] transition-all duration-150 whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Settings</span>
          </button>
        </div>
      </header>

      {/* DUAL PREVIEW / PROGRAM MONITORS + TRANSITION CONSOLE + VERTICAL 9:16 OUTPUT */}
      <div ref={monitorDeckMeasureRef} className="shrink-0 w-full">
        <MonitorDeck
          dockLayout={dockLayout}
          onUpdateDockLayout={updateDockLayout}
          previewCanvasRef={previewCanvasRef}
        programCanvasRef={programCanvasRef}
        verticalCanvasRef={verticalCanvasRef}
        previewInput={previewInput}
        programInput={programInput}
        verticalSourceInput={verticalSourceInput}
        activeTransition={activeTransition}
        transitionDuration={transitionDuration}
        setTransitionDuration={setTransitionDuration}
        tBarValue={tBarValue}
        onTBarChange={handleTBarChange}
        onCut={handleCut}
        onAutoTransition={handleAutoTransition}
        onRunTransition={handleRunTransition}
        ftbActive={ftbActive}
        onToggleFtb={() => setFtbActive((f) => !f)}
        showGuides={showGuides}
        onToggleGuides={() => setShowGuides((g) => !g)}
        overlays={overlays}
        onToggleOverlay={handleToggleOverlay}
        isRecording={isRecording}
        recordingSeconds={recordingSeconds}
        isStreaming={isStreaming}
        streamSeconds={streamSeconds}
        streamSlots={streamSlots}
        slotStreamStates={slotStreamStates}
        slotStreamHealth={slotStreamHealth}
        isExternalOpen={isExternalOpen}
        onFullscreenExternal={handleFullscreenExternal}
        inputs={inputs}
        audienceOutputSource={studioPreferences.audienceOutputSource || 'program'}
        onChangeAudienceSource={handleChangeAudienceSource}
        isStageMonitorOpen={stageMonitorOpen}
        onOpenStageMonitor={() => setStageMonitorOpen(true)}
        masterLevels={masterLevels}
        isReplayActive={Boolean(activeReplay)}
        replaySpeed={activeReplay?.speed ?? 1}
        onStopReplay={() => setActiveReplay(null)}
        mediaTimes={mediaTimes}
        onMediaRestart={handleMediaRestart}
        onMediaStepSeek={handleMediaStepSeek}
        onMediaSeek={handleMediaSeek}
        onMediaPrev={handleMediaPrev}
        onMediaNext={handleMediaNext}
        onToggleInputPlay={handleToggleInputPlay}
        onMediaStop={handleMediaStop}
        onToggleInputLoop={handleToggleInputLoop}
        productionSeconds={productionSeconds}
        isProductionRunning={isProductionRunning}
        systemTimeStr={systemTimeStr}
        onToggleProductionRunning={() => setIsProductionRunning((r) => !r)}
        onResetProductionTime={() => setProductionSeconds(0)}
        verticalConfig={verticalConfig}
        isVerticalStreaming={isVerticalStreaming}
        verticalStreamSeconds={verticalStreamSeconds}
        isVerticalRecording={isVerticalRecording}
        verticalRecordingSeconds={verticalRecordingSeconds}
        verticalBacktrackCount={verticalBacktrackCount}
        onToggleVerticalStreaming={handleToggleVerticalStreaming}
        onToggleVerticalRecording={handleToggleVerticalRecording}
        onSaveVerticalBacktrack={handleSaveVerticalBacktrack}
        onToggleVerticalLink={handleToggleVerticalLink}
        onToggleVerticalFit={handleToggleVerticalFit}
        onCycleVerticalPlatform={handleCycleVerticalPlatform}
        onOpenVerticalSettings={() => setVerticalSettingsOpen(true)}
        eyedropperActive={eyedropperActive}
        onSamplePreviewColor={handleSamplePreviewColor}
        onCancelEyedropper={() => setEyedropperActive(false)}
        fadeAudioOnFtb={audioMasterSettings.fadeAudioOnFtb}
        mainStreamState={mainStreamState}
        verticalStreamState={verticalStreamState}
        previewColor={studioPreferences.previewColor}
        outputColor={studioPreferences.outputColor}
        outputAspectRatio={studioPreferences.outputAspectRatio}
        outputResolutionLabel={outputResolutionLabel}
        hideCursor={studioPreferences.hideCursor}
        onUpdateInput={handleUpdateInput}
        activeStreamCount={activeStreamCount}
        telestratorStrokes={telestratorStrokes}
        telestratorClientCount={telestratorClientCount}
        telestratorDrawMode={telestratorDrawMode}
        onToggleTelestratorDrawMode={() => setTelestratorDrawMode((d) => !d)}
        onTelestratorUpsertStroke={handleTelestratorUpsertStroke}
        onTelestratorDeleteStroke={handleTelestratorDeleteStroke}
        onTelestratorUndo={handleTelestratorUndo}
        onTelestratorRedo={handleTelestratorRedo}
        onTelestratorClear={handleTelestratorClear}
        telestratorCanRedo={telestratorCanRedo}
        onAddTelestratorInput={handleAddOrFocusTelestratorInput}
        hasTelestratorInput={inputs.some((i) => i.type === 'telestrator')}
        onCopyTelestratorUrl={handleCopyTelestratorUrl}
      />
      </div>

      {!dockLayout.locked && (
        <DockResizeHandle
          orientation="horizontal"
          label="Resize Monitor Deck & Lower Deck"
          onDragDelta={(dy) =>
            setDockLayout((prev) => {
              const base =
                prev.monitorDeckHeight ??
                monitorDeckMeasureRef.current?.getBoundingClientRect().height ??
                360;
              return {
                ...prev,
                monitorDeckHeight: clampNum(Math.round(base + dy), 200, 720),
              };
            })
          }
          onReset={() =>
            setDockLayout((prev) => ({
              ...prev,
              monitorDeckHeight: null,
            }))
          }
        />
      )}

      {/* LOWER DECK: INPUT CARDS + RIGHT STUDIO TOOLS DOCK ABOVE FULL-WIDTH BOTTOM PANEL */}
      <main className="relative w-full flex-1 min-h-0 max-lg:min-h-[340px] max-lg:shrink-0 flex flex-col gap-1 px-1 pb-1 pt-0.5">
        <InputRack
          inputs={inputs}
          previewId={previewId}
          programId={programId}
          selectedInputId={selectedInputId}
          isDockOpen={dockOpen}
          docksUnlocked={!dockLayout.locked}
          onResizeStudioDock={(dx) =>
            setDockLayout((prev) => ({
              ...prev,
              studioDockWidth: clampNum(Math.round(prev.studioDockWidth - dx), 260, 780),
            }))
          }
          onResetStudioDock={() =>
            setDockLayout((prev) => ({
              ...prev,
              studioDockWidth: DEFAULT_DOCK_LAYOUT.studioDockWidth,
            }))
          }
          onStudioDockResizing={setStudioDockResizing}
          virtualSetHeight={dockLayout.virtualSetHeight}
          onResizeVirtualSet={(dy) =>
            setDockLayout((prev) => ({
              ...prev,
              virtualSetHeight: clampNum(Math.round((prev.virtualSetHeight ?? 176) + dy), 150, 380),
            }))
          }
          onResetVirtualSet={() =>
            setDockLayout((prev) => ({
              ...prev,
              virtualSetHeight: null,
            }))
          }
          overlays={overlays}
          channelLevels={channelLevels}
          registerThumbCanvas={registerThumbCanvas}
          onSelectPreview={(id) => {
            audioEngine.ensureContext();
            setPreviewId(id);
            const target = inputs.find((i) => i.id === id);
            if (target?.virtualSet) {
              setSelectedInputId(id);
              setActiveVirtualSetId(id);
            }
          }}
          onCutToProgram={handleCutDirectToProgram}
          onQuickPlay={handleQuickPlay}
          onSelectInspect={(id) => {
            const target = inputs.find((i) => i.id === id);
            if (target?.virtualSet) {
              setSelectedInputId(id);
              setActiveVirtualSetId((cur) => (cur === id ? null : id));
              return;
            }
            if (target?.type === 'bible') {
              setSelectedInputId(id);
              openBibleWindow();
              return;
            }
            if (target?.type === 'songs') {
              setSelectedInputId(id);
              openSongsWindow();
              return;
            }
            if (dockOpen && selectedInputId === id) {
              setDockOpen(false);
              return;
            }
            setSelectedInputId(id);
            if (target?.type === 'multiview') setDockTab('layers');
            else if (target?.type === 'title') setDockTab('overlays');
            else if (target?.type === 'audio' || target?.type === 'audio_input') setDockTab('mixer');
            else setDockTab('color');
            setDockOpen(true);
          }}
          onToggleInputMute={(id) => {
            audioEngine.ensureContext();
            handleUpdateInput(id, (c) => ({
              ...c,
              audio: {
                ...c.audio,
                muted: !c.audio.muted,
                ...(c.audio.muted ? { afv: false } : {}),
              },
            }));
          }}
          onToggleInputPfl={(id) => {
            audioEngine.ensureContext();
            handleUpdateInput(id, (c) => ({
              ...c,
              audio: { ...c.audio, pfl: !c.audio.pfl },
            }));
          }}
          onChangeInputVolume={(id, volume) => {
            audioEngine.ensureContext();
            handleUpdateInput(id, (c) => ({
              ...c,
              audio: {
                ...c.audio,
                volume,
                muted: volume > 0 ? false : c.audio.muted,
              },
            }));
          }}
          onToggleInputPlay={handleToggleInputPlay}
          onToggleInputLoop={handleToggleInputLoop}
          onAssignAndToggleOverlay={handleAssignAndToggleOverlay}
          stingerInputId={stingerConfig.inputId}
          onAssignStingerSource={(inputId) => {
            setStingerConfig((prev) => ({ ...prev, inputId }));
            const found = inputs.find((i) => i.id === inputId);
            showToast(`Stinger source assigned: ${found?.name || inputId}`);
          }}
          onOpenAddModal={() => {
            setAddInputWindowMinimized(false);
            setFocusedFloatingWindow('addinput');
            setAddModalOpen(true);
          }}
          onRemoveInput={handleRemoveInput}
          onDuplicateInput={handleDuplicateInput}
          onRenameInput={handleRenameInput}
          onMoveInput={handleMoveInput}
          onResetInputEffects={handleResetInputEffects}
          onShiftInputContent={handleShiftInputContent}
          onDropFilesIntoInput={handleDropFilesIntoInput}
          isStreaming={isStreaming}
          mainStreamState={mainStreamState}
          activeStreamCount={activeStreamCount}
          slotStreamStates={slotStreamStates}
          streamSeconds={streamSeconds}
          streamSlots={streamSlots}
          activeStreamSlotId={activeStreamSlotId}
          onSelectStreamSlot={(slotId) => {
            setActiveStreamSlotId(slotId);
          }}
          onToggleStreamSlotEnabled={handleToggleStreamSlotEnabled}
          onToggleSingleStreamSlot={handleToggleSingleStreamSlot}
          onStartSelectedStreamSlots={handleStartSelectedStreamSlots}
          onStopAllStreams={handleStopAllStreams}
          onOpenStreamSettings={(slotId) => {
            if (slotId) setActiveStreamSlotId(slotId);
            setStreamSettingsOpen(true);
          }}
          onToggleStreaming={handleToggleStreaming}
          isRecording={isRecording}
          recordingSeconds={recordingSeconds}
          onToggleRecording={handleToggleRecording}
          onOpenRecordSettings={() => setRecordSettingsOpen(true)}
          isExternalOpen={isExternalOpen}
          onToggleExternal={handleToggleExternal}
          ndiEnabled={studioPreferences.ndiEnabled}
          srtEnabled={studioPreferences.srtEnabled}
          ndiOutput1Enabled={studioPreferences.ndiOutput1Enabled ?? true}
          ndiOutput2Enabled={studioPreferences.ndiOutput2Enabled ?? false}
          output1Source={studioPreferences.output1Source}
          output2Source={studioPreferences.output2Source}
          srtPort={studioPreferences.srtPort}
          srtMode={studioPreferences.srtMode ?? 'listener'}
          ndiSrtStatus={ndiSrtStatus}
          onToggleNdi={handleToggleNdi}
          onUpdateNdiPrefs={(patch) =>
            setStudioPreferences((prev) => ({ ...prev, ...patch }))
          }
          onOpenOutputsSettings={() => {
            setSettingsWindowMinimized(false);
            setFocusedFloatingWindow('settings');
            setSettingsModal({ open: true, tab: 'outputs' });
          }}
          onToggleInputSubtitles={handleToggleInputSubtitles}
          onSelectVideoSubtitleTrack={handleSelectVideoSubtitleTrack}
          onSelectVideoAudioTrack={handleSelectVideoAudioTrack}
          onLoadExternalSubtitleFile={handleLoadExternalSubtitleFile}
          isBibleActive={isBibleLiveOn}
          isBibleWindowOpen={bibleWindow.open && !bibleWindow.minimized}
          bibleLabel={
            bibleState.scripture
              ? `${bibleState.scripture.reference} · ${bibleState.scripture.version}`
              : undefined
          }
          onOpenBible={toggleBibleWindow}
          onToggleBibleLive={handleToggleBibleLive}
          isSongsActive={isSongsLiveOn}
          isSongsWindowOpen={songsWindow.open && !songsWindow.minimized}
          songsLabel={
            songsState.songTitle
              ? `${songsState.songTitle} · ${songsState.slideLabel}`
              : undefined
          }
          onOpenSongs={toggleSongsWindow}
          onToggleSongsLive={handleToggleSongsLive}
          systemPerformance={{
            ...perfState,
            targetFps,
            frameRateLabel: getFrameRateLabel(studioPreferences.masterFrameRate),
            resolution: studioPreferences.outputSize,
          }}
          onOpenProductionSetup={() =>
            setProductionSetupModal({ open: true, isFirstRun: false })
          }
          previewColor={studioPreferences.previewColor}
          outputColor={studioPreferences.outputColor}
          inputSize={studioPreferences.inputSize}
          colorGroups={inputColorGroups}
          onAddColorGroup={handleAddColorGroup}
          onUpdateColorGroup={handleUpdateColorGroup}
          onDeleteColorGroup={handleDeleteColorGroup}
          onAssignInputColorGroup={handleAssignInputColorGroup}
          onCopyCallInvite={handleCopyCallInvite}
          activeVirtualSetId={activeVirtualSetId}
          virtualSetPanel={(() => {
            const vsInp = activeVirtualSetId
              ? inputs.find((i) => i.id === activeVirtualSetId && Boolean(i.virtualSet))
              : undefined;
            if (!vsInp || !vsInp.virtualSet) return undefined;
            return (
              <VirtualSetPanel
                input={vsInp}
                allInputs={inputs}
                isProgram={vsInp.id === programId}
                isPreview={vsInp.id === previewId}
                canClose={inputs.length > 2}
                inputSize={studioPreferences.inputSize}
                previewColor={studioPreferences.previewColor}
                outputColor={studioPreferences.outputColor}
                onUpdateVirtualSet={(inputId, updater) => {
                  setInputs((prev) => {
                    const next = prev.map((inp) =>
                      inp.id === inputId && inp.virtualSet
                        ? { ...inp, virtualSet: updater(inp.virtualSet) }
                        : inp
                    );
                    saveVirtualSetsToStorage(
                      next.filter((i) => i.virtualSet).map((i) => i.virtualSet!)
                    );
                    return next;
                  });
                }}
                onCloseInput={handleRemoveInput}
                onQuickPlay={handleQuickPlay}
                onCut={handleCutDirectToProgram}
                onToggleLoop={handleToggleInputLoop}
                onToggleMute={(inputId) => {
                  audioEngine.ensureContext();
                  handleUpdateInput(inputId, (c) => ({
                    ...c,
                    audio: {
                      ...c.audio,
                      muted: !c.audio.muted,
                      ...(c.audio.muted ? { afv: false } : {}),
                    },
                  }));
                }}
                onSendToMonitor={(inputId) => {
                  audioEngine.ensureContext();
                  setPreviewId(inputId);
                }}
                onOpenSettings={(inputId) => {
                  setSelectedInputId(inputId);
                  setDockTab('color');
                  setDockOpen(true);
                }}
                onDismissPanel={() => setActiveVirtualSetId(null)}
                onRegisterPreviewCanvas={registerVsPreviewCanvas}
                onRegisterViewThumbs={registerVsViewThumbs}
                onNotify={showToast}
              />
            );
          })()}
          rightDock={
            <StudioDock
              isOpen={dockOpen}
              dockWidth={dockLayout.studioDockWidth}
              isResizing={studioDockResizing}
              onToggleOpen={() => setDockOpen((o) => !o)}
              activeTab={dockTab}
              setActiveTab={setDockTab}
              onOpenWithTab={(tab) => {
                setDockTab(tab);
                setDockOpen(true);
              }}
              inputs={inputs}
              selectedInput={selectedInput}
              programId={programId}
              overlays={overlays}
              masterVolume={masterVolume}
              masterMuted={masterMuted}
              onMasterVolumeChange={(v) => {
                audioEngine.ensureContext();
                setMasterVolume(v);
              }}
              onToggleMasterMute={() => {
                audioEngine.ensureContext();
                setMasterMuted((m) => !m);
              }}
              channelLevels={channelLevels}
              masterLevels={masterLevels}
              onUpdateInput={handleUpdateInput}
              onUpdateOverlay={handleUpdateOverlay}
              onToggleOverlay={handleToggleOverlay}
              audioMasterSettings={audioMasterSettings}
              onUpdateAudioMasterSettings={(patch) =>
                setAudioMasterSettings((prev) => ({ ...prev, ...patch }))
              }
              onOpenAudioBuses={() => setSettingsModal({ open: true, tab: 'audio-outputs' })}
              duckingActive={duckingActive}
              limiterReductionDb={limiterReductionDb}
              onClearAllPfl={() => {
                setInputs((prev) =>
                  prev.map((inp) =>
                    inp.audio.pfl ? { ...inp, audio: { ...inp.audio, pfl: false } } : inp
                  )
                );
                setAudioMasterSettings((prev) => {
                  if (!prev.buses) return prev;
                  return {
                    ...prev,
                    buses: {
                      A: { ...prev.buses.A, pfl: false },
                      B: { ...prev.buses.B, pfl: false },
                      C: { ...prev.buses.C, pfl: false },
                      D: { ...prev.buses.D, pfl: false },
                    },
                  };
                });
              }}
              eyedropperActive={eyedropperActive}
              onToggleEyedropper={() => {
                if (selectedInput) setPreviewId(selectedInput.id);
                setEyedropperActive((prev) => !prev);
              }}
              onCopyCallInvite={handleCopyCallInvite}
              onReconnectCallGuest={handleReconnectCallGuest}
              onKickCallGuest={handleKickCallGuest}
              onToggleCallReturnFeed={handleToggleCallReturnFeed}
              onRegenerateCallLink={handleRegenerateCallLink}
            />
          }
        />
      </main>

      {/* MODALS & FULLSCREEN MODES */}
      <AddInputModal
        open={addModalOpen}
        minimized={addInputWindowMinimized}
        onMinimize={() => setAddInputWindowMinimized(true)}
        onFocus={() => setFocusedFloatingWindow('addinput')}
        zIndex={focusedFloatingWindow === 'addinput' ? 68 : 61}
        isFocused={focusedFloatingWindow === 'addinput'}
        onClose={() => {
          setAddModalOpen(false);
          setAddInputWindowMinimized(false);
        }}
        existingInputs={inputs}
        nextNumber={nextNumber}
        onAddWebcam={handleAddWebcam}
        onAddAudioInput={handleAddAudioInput}
        onAddScreenShare={handleAddScreenShare}
        onAddZoomCapture={handleAddZoomCapture}
        onAddMediaFile={handleAddMediaFile}
        onAddMultiMedia={handleAddMultiMedia}
        onAddGeneratedInput={handleAddGeneratedInput}
        onAddVideoCall={(name, options) => {
          const roomId = generateCallRoomId();
          const passEnabled = Boolean(options?.passwordEnabled && options?.password?.trim());
          const passVal = passEnabled ? options!.password!.trim().slice(0, 64) : '';
          if (passEnabled) {
            syncCallPasswordOnServer(roomId, passVal);
          }
          const newInp: BroadcastInput = {
            id: `inp-gen-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            number: nextNumber,
            name: name.trim() || `Guest ${inputs.filter((i) => i.type === 'videocall').length + 1}`,
            type: 'videocall',
            category: 'cameras',
            isPlaying: false,
            loop: true,
            colorCorrection: DEFAULT_COLOR(),
            chromaKey: DEFAULT_CHROMA(false),
            ptz: DEFAULT_PTZ(),
            audio: { ...DEFAULT_AUDIO(false), muted: true },
            hasAudio: false,
            callMode: 'host',
            callRoomId: roomId,
            callState: 'waiting',
            callReturnFeed: true,
            callPasswordEnabled: passEnabled,
            callPassword: passVal,
          };
          addOrFillBlankInput(newInp);
          showToast(
            passEnabled
              ? `${newInp.name} added (password protected)`
              : `${newInp.name} added — invite link ready`
          );
        }}
        onConnectToCall={({ name, targetUrl, password }) => {
          const parsed = parseCallTargetUrl(targetUrl);
          if (!parsed) {
            showToast('Invalid Switchboard call link or room code');
            return;
          }
          const newInp: BroadcastInput = {
            id: `inp-gen-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            number: nextNumber,
            name: name.trim() || `Remote Call (${parsed.roomId.slice(0, 10)})`,
            type: 'videocall',
            category: 'cameras',
            isPlaying: false,
            loop: true,
            colorCorrection: DEFAULT_COLOR(),
            chromaKey: DEFAULT_CHROMA(false),
            ptz: DEFAULT_PTZ(),
            audio: { ...DEFAULT_AUDIO(false), muted: true },
            hasAudio: false,
            callMode: 'remote',
            callRoomId: parsed.roomId,
            callRemoteUrl: targetUrl.trim(),
            callPassword: (password?.trim() || parsed.password || '').slice(0, 64),
            callState: 'connecting',
            callReturnFeed: true,
          };
          addOrFillBlankInput(newInp);
          showToast(`Connecting to remote Switchboard call: ${newInp.name}`);
        }}
        onUpdateCallPassword={handleUpdateCallPassword}
        onRenameCall={(inputId, nextName) => handleRenameInput(inputId, nextName)}
        onCopyCallInvite={handleCopyCallInvite}
        onReconnectCallGuest={handleReconnectCallGuest}
        onDeleteCallLink={(inputId) => {
          const target = inputs.find((i) => i.id === inputId);
          if (target?.callMode !== 'remote') {
            revokeCallRoomOnServer(target?.callRoomId);
          }
          handleRemoveInput(inputId);
          showToast(
            target?.callMode === 'remote'
              ? `Disconnected ${target?.name || 'remote call'}`
              : `Deleted link for ${target?.name || 'video call'}`
          );
        }}
        onCopyAllLinks={handleCopyAllCallLinks}
        onToggleReturnFeed={handleToggleCallReturnFeed}
        callMasterControls={callMasterControls}
        callReturnFeedSettings={callReturnFeedSettings}
        onUpdateCallReturnFeedSettings={handleUpdateCallReturnFeedSettings}
        onOpenVideoCallSettings={() => {
          setSettingsWindowMinimized(false);
          setFocusedFloatingWindow('settings');
          setSettingsModal({ open: true, tab: 'video-calls' });
        }}
        replayBufferFrameCount={bufferFrameCount}
        replayBufferFps={10}
        replayClips={replayClips}
        onCaptureReplayClip={handleCaptureReplay}
        onPlayReplayClip={handlePlayReplay}
        onDeleteReplayClip={(id) => setReplayClips((prev) => prev.filter((c) => c.id !== id))}
        isReplayActive={Boolean(activeReplay)}
        onStopReplay={() => setActiveReplay(null)}
      />

      <StudioSettingsModal
        open={settingsModal.open}
        minimized={settingsWindowMinimized}
        onMinimize={() => setSettingsWindowMinimized(true)}
        onFocus={() => setFocusedFloatingWindow('settings')}
        zIndex={focusedFloatingWindow === 'settings' ? 68 : 61}
        isFocused={focusedFloatingWindow === 'settings'}
        initialTab={settingsModal.tab}
        onClose={() => {
          setSettingsModal((s) => ({ ...s, open: false }));
          setSettingsWindowMinimized(false);
        }}
        onSaveSettings={handleSaveMainSettings}
        preferences={studioPreferences}
        onUpdatePreferences={(patch) =>
          setStudioPreferences((prev) => ({ ...prev, ...patch }))
        }
        onResetPreferences={handleResetStudioPreferences}
        onImportSettingsJson={handleImportSettingsJson}
        onExportSettingsJson={handleExportSettingsJson}
        recordConfig={recordConfig}
        onUpdateRecordConfig={setRecordConfig}
        onOpenExternalOutput={() => setIsExternalOpen(true)}
        verticalConfig={verticalConfig}
        onUpdateVerticalConfig={setVerticalConfig}
        isVerticalStreaming={isVerticalStreaming}
        verticalStreamState={verticalStreamState}
        verticalStreamMessage={verticalStreamMessage}
        onToggleVerticalStreaming={handleToggleVerticalStreaming}
        inputs={inputs}
        onUpdateInput={handleUpdateInput}
        busLevels={busLevels}
        masterVolume={masterVolume}
        masterMuted={masterMuted}
        onMasterVolumeChange={(v) => {
          audioEngine.ensureContext();
          setMasterVolume(v);
        }}
        onToggleMasterMute={() => {
          audioEngine.ensureContext();
          setMasterMuted((m) => !m);
        }}
        audioMasterSettings={audioMasterSettings}
        onUpdateAudioMasterSettings={(patch) =>
          setAudioMasterSettings((prev) => ({ ...prev, ...patch }))
        }
        stingerConfig={stingerConfig}
        onUpdateStingerConfig={(patch) =>
          setStingerConfig((prev) => ({ ...prev, ...patch }))
        }
        showGuides={showGuides}
        onToggleGuides={() => setShowGuides((g) => !g)}
        transitionType={transitionType}
        onChangeTransitionType={setTransitionType}
        transitionDuration={transitionDuration}
        onChangeTransitionDuration={setTransitionDuration}
        shortcuts={shortcuts}
        onUpdateShortcut={handleUpdateShortcut}
        onResetShortcuts={handleResetShortcuts}
        presets={presets}
        onSavePreset={handleSavePreset}
        onLoadPreset={handleLoadPreset}
        onDeletePreset={(id) => persistPresets(presets.filter((p) => p.id !== id))}
        onResetStudio={() => {
          inputs.forEach((inp) => cleanupInputMedia(inp.id));
          setInputs(INITIAL_INPUTS);
          setOverlays(INITIAL_OVERLAYS);
          setPreviewId('inp-blank-1');
          setProgramId('inp-blank-2');
          setSelectedInputId('inp-blank-1');
          setAudioMasterSettings(INITIAL_AUDIO_MASTER_SETTINGS);
          setStingerConfig(INITIAL_STINGER_CONFIG);
          setIsProductionRunning(false);
          setProductionSeconds(0);
          try {
            localStorage.removeItem(INPUTS_AUTOSAVE_STORAGE_KEY);
            localStorage.removeItem(LEGACY_INPUTS_AUTOSAVE_STORAGE_KEY);
          } catch {
            // ignore
          }
          showToast('Studio reset to factory defaults');
        }}
        remoteClientsCount={remoteClientsCount}
        ndiSrtStatus={ndiSrtStatus}
        omtStatus={omtStatus}
        onExportShowFile={handleExportShowFile}
        onImportShowFile={handleImportShowFile}
        desktopDisplays={desktopDisplays}
        audioOutputDevices={audioOutputDevices}
        onRefreshAudioDevices={refreshAudioOutputDevices}
        onAddVideoCall={(name, options) => {
          const roomId = generateCallRoomId();
          const passEnabled = Boolean(options?.passwordEnabled && options?.password?.trim());
          const passVal = passEnabled ? options!.password!.trim().slice(0, 64) : '';
          if (passEnabled) {
            syncCallPasswordOnServer(roomId, passVal);
          }
          const newInp: BroadcastInput = {
            id: `inp-gen-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            number: nextNumber,
            name: name.trim() || `Guest ${inputs.filter((i) => i.type === 'videocall').length + 1}`,
            type: 'videocall',
            category: 'cameras',
            isPlaying: false,
            loop: true,
            colorCorrection: DEFAULT_COLOR(),
            chromaKey: DEFAULT_CHROMA(false),
            ptz: DEFAULT_PTZ(),
            audio: { ...DEFAULT_AUDIO(false), muted: true },
            hasAudio: false,
            callMode: 'host',
            callRoomId: roomId,
            callState: 'waiting',
            callReturnFeed: true,
            callPasswordEnabled: passEnabled,
            callPassword: passVal,
          };
          addOrFillBlankInput(newInp);
          showToast(
            passEnabled
              ? `${newInp.name} added (password protected)`
              : `${newInp.name} added — invite link ready`
          );
        }}
        onConnectToCall={({ name, targetUrl, password }) => {
          const parsed = parseCallTargetUrl(targetUrl);
          if (!parsed) {
            showToast('Invalid Switchboard call link or room code');
            return;
          }
          const newInp: BroadcastInput = {
            id: `inp-gen-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            number: nextNumber,
            name: name.trim() || `Remote Call (${parsed.roomId.slice(0, 10)})`,
            type: 'videocall',
            category: 'cameras',
            isPlaying: false,
            loop: true,
            colorCorrection: DEFAULT_COLOR(),
            chromaKey: DEFAULT_CHROMA(false),
            ptz: DEFAULT_PTZ(),
            audio: { ...DEFAULT_AUDIO(false), muted: true },
            hasAudio: false,
            callMode: 'remote',
            callRoomId: parsed.roomId,
            callRemoteUrl: targetUrl.trim(),
            callPassword: (password?.trim() || parsed.password || '').slice(0, 64),
            callState: 'connecting',
            callReturnFeed: true,
          };
          addOrFillBlankInput(newInp);
          showToast(`Connecting to remote Switchboard call: ${newInp.name}`);
        }}
        onUpdateCallPassword={handleUpdateCallPassword}
        onRenameCall={(inputId, nextName) => handleRenameInput(inputId, nextName)}
        onCopyCallInvite={handleCopyCallInvite}
        onReconnectCallGuest={handleReconnectCallGuest}
        onDeleteCallLink={(inputId) => {
          const target = inputs.find((i) => i.id === inputId);
          if (target?.callMode !== 'remote') {
            revokeCallRoomOnServer(target?.callRoomId);
          }
          handleRemoveInput(inputId);
          showToast(
            target?.callMode === 'remote'
              ? `Disconnected ${target?.name || 'remote call'}`
              : `Deleted link for ${target?.name || 'video call'}`
          );
        }}
        onCopyAllCallLinks={handleCopyAllCallLinks}
        onToggleCallReturnFeed={handleToggleCallReturnFeed}
        callReturnFeedSettings={callReturnFeedSettings}
        onUpdateCallReturnFeedSettings={handleUpdateCallReturnFeedSettings}
        callMasterControls={callMasterControls}
        onUpdateCallMasterControls={handleUpdateCallMasterControls}
        onReconnectAllCallGuests={handleReconnectAllCallGuests}
        onDisconnectAllCallGuests={handleDisconnectAllCallGuests}
        onPopOutVideoCalls={() => {
          setSettingsModal((s) => ({ ...s, open: false }));
          openVideoCallsWindow();
        }}
      />

      <StageMonitorModal
        open={stageMonitorOpen}
        onClose={() => setStageMonitorOpen(false)}
        systemTimeStr={systemTimeStr}
        productionSeconds={productionSeconds}
        isProductionRunning={isProductionRunning}
        isStreaming={isStreaming}
        isRecording={isRecording}
        programInputName={programInput ? `${programInput.number}. ${programInput.name}` : 'None'}
        bibleDisplay={bibleState}
        songsDisplay={songsState}
        nextPreview={stageNextPreview}
        onPrevSlide={() => handleStepActivePresentation(-1)}
        onNextSlide={() => handleStepActivePresentation(1)}
        onHideLive={handleHideLiveGraphics}
        hideCursor={studioPreferences.hideCursor}
      />

      <ExternalOutputModal
        open={isExternalOpen && !window.switchboardDesktop?.isDesktop}
        isFullscreen={isExternalFullscreen}
        onToggleFullscreen={() => setIsExternalFullscreen((f) => !f)}
        onClose={() => {
          setIsExternalOpen(false);
          setIsExternalFullscreen(false);
        }}
        registerExternalCanvas={registerExternalCanvas}
        programCanvasRef={programCanvasRef}
        sourceLabel={(() => {
          const src = studioPreferences.audienceOutputSource || 'program';
          if (src === 'program') return 'Program';
          if (src === 'preview') return 'Preview';
          const found = inputs.find((i) => i.id === src);
          return found ? `${found.number}. ${found.name}` : 'Program';
        })()}
      />

      <VerticalSettingsModal
        open={verticalSettingsOpen}
        onClose={() => setVerticalSettingsOpen(false)}
        config={verticalConfig}
        onChangeConfig={setVerticalConfig}
        inputs={inputs}
        isVerticalStreaming={isVerticalStreaming}
        verticalStreamState={verticalStreamState}
        verticalStreamMessage={verticalStreamMessage}
        onToggleVerticalStreaming={handleToggleVerticalStreaming}
      />

      <StreamSettingsModal
        open={streamSettingsOpen}
        onClose={() => setStreamSettingsOpen(false)}
        streamSlots={streamSlots}
        activeSlotId={activeStreamSlotId}
        onSelectSlot={setActiveStreamSlotId}
        onUpdateSlot={handleUpdateStreamSlot}
        onSaveStreamSettings={handleSaveStreamSettings}
        isStreaming={isStreaming}
        mainStreamState={mainStreamState}
        mainStreamMessage={mainStreamMessage}
        slotStreamStates={slotStreamStates}
        onToggleStreaming={handleToggleStreaming}
      />

      <RecordingSettingsModal
        open={recordSettingsOpen}
        onClose={() => setRecordSettingsOpen(false)}
        config={recordConfig}
        onChangeConfig={setRecordConfig}
        onSaveRecordSettings={handleSaveRecordSettings}
        isRecording={isRecording}
        onToggleRecording={handleToggleRecording}
        onBrowseStorageLocation={handleBrowseRecordStorage}
        freeDiskBytes={freeDiskBytes}
      />

      <DesktopCapturePickerModal
        open={desktopCapturePicker.open}
        sources={desktopCapturePicker.sources}
        onSelect={handleConfirmDesktopCaptureSource}
        onRefresh={handleRefreshDesktopCaptureSources}
        onClose={() => setDesktopCapturePicker({ open: false, sources: [] })}
      />

      {/* Non-blocking Broadcast Toast */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-4 py-2.5 bg-studio-card border-2 border-studio-pri/65 text-xs font-medium text-white rounded-xl shadow-[0_14px_38px_rgba(0,0,0,0.9)]">
          {toast}
        </div>
      )}
      </div>

      {/* Floating, Non-Blurring, Resizable Studio Windows (can move freely on top or outside the app workspace) */}
      <BibleStudioModal
        open={bibleWindow.open}
        minimized={bibleWindow.minimized}
        onMinimize={() => setBibleWindow((w) => ({ ...w, minimized: true }))}
        onClose={() => setBibleWindow({ open: false, minimized: false })}
        onFocus={() => setFocusedFloatingWindow('bible')}
        zIndex={focusedFloatingWindow === 'bible' ? 46 : 44}
        isFocused={focusedFloatingWindow === 'bible'}
        bibleState={bibleState}
        onChangeBibleState={setBibleState}
        importedBibles={importedBibles}
        onImportBible={handleImportBible}
        onRemoveImportedBible={handleRemoveImportedBible}
        savedScriptures={savedScriptures}
        onSaveScripture={handleSaveScripture}
        onRemoveSavedScripture={handleRemoveSavedScripture}
        graphicPresets={graphicPresets}
        titleInputs={inputs.filter((i) => i.type === 'title')}
        onShowToast={showToast}
      />

      <SongsStudioWindow
        open={songsWindow.open}
        minimized={songsWindow.minimized}
        onMinimize={() => setSongsWindow((w) => ({ ...w, minimized: true }))}
        onClose={() => setSongsWindow({ open: false, minimized: false })}
        onFocus={() => setFocusedFloatingWindow('songs')}
        zIndex={focusedFloatingWindow === 'songs' ? 46 : 44}
        isFocused={focusedFloatingWindow === 'songs'}
        songs={songsLibrary}
        onAddSongs={handleAddSongs}
        onUpdateSong={handleUpdateSong}
        onDeleteSong={handleDeleteSong}
        queuedSongIds={queuedSongIds}
        onQueueSong={handleQueueSong}
        onRemoveQueuedSong={handleRemoveQueuedSong}
        songsState={songsState}
        onChangeSongsState={setSongsState}
        graphicPresets={graphicPresets}
        titleInputs={inputs.filter((i) => i.type === 'title')}
        onShowToast={showToast}
      />

      <ServiceRunSheetWindow
        open={runSheetWindow.open}
        minimized={runSheetWindow.minimized}
        onMinimize={() => setRunSheetWindow((w) => ({ ...w, minimized: true }))}
        onClose={() => setRunSheetWindow({ open: false, minimized: false })}
        onFocus={() => setFocusedFloatingWindow('runsheet')}
        zIndex={focusedFloatingWindow === 'runsheet' ? 46 : 44}
        isFocused={focusedFloatingWindow === 'runsheet'}
        cues={serviceCues}
        activeCueIndex={activeCueIndex}
        inputs={inputs}
        songs={songsLibrary}
        currentBibleScripture={bibleState.scripture}
        graphicPresets={graphicPresets}
        onTriggerCue={handleTriggerServiceCue}
        onStepCue={handleStepServiceCue}
        onAddCue={(cue) => {
          setServiceCues((prev) => [
            ...prev,
            { ...cue, id: `cue-${Date.now()}-${Math.floor(Math.random() * 1000)}` },
          ]);
          showToast(`Added to Run Sheet: ${cue.title}`);
        }}
        onMoveCue={(index, delta) => {
          setServiceCues((prev) => {
            const target = index + delta;
            if (target < 0 || target >= prev.length) return prev;
            const next = [...prev];
            const [item] = next.splice(index, 1);
            next.splice(target, 0, item);
            return next;
          });
        }}
        onRemoveCue={(id) => {
          setServiceCues((prev) => prev.filter((c) => c.id !== id));
        }}
        onClearCues={() => {
          setServiceCues([]);
          setActiveCueIndex(-1);
        }}
        onHideAllGraphics={handleHideLiveGraphics}
      />

      <TeleprompterModal
        open={teleprompterWindow.open}
        minimized={teleprompterWindow.minimized}
        onMinimize={() => setTeleprompterWindow((w) => ({ ...w, minimized: true }))}
        onClose={() => setTeleprompterWindow({ open: false, minimized: false })}
        onFocus={() => setFocusedFloatingWindow('teleprompter')}
        zIndex={focusedFloatingWindow === 'teleprompter' ? 46 : 44}
        isFocused={focusedFloatingWindow === 'teleprompter'}
        hasTeleprompterInput={inputs.some((i) => i.type === 'teleprompter')}
        onDisplayAsInput={handleDisplayTeleprompterAsInput}
        onSyncDisplayState={handleSyncTeleprompterDisplay}
        onShowToast={showToast}
      />

      <GTTitleDesignerWindow
        open={titleDesignerWindow.open}
        minimized={titleDesignerWindow.minimized}
        onMinimize={() => setTitleDesignerWindow((w) => ({ ...w, minimized: true }))}
        onClose={() => setTitleDesignerWindow({ open: false, minimized: false })}
        onFocus={() => setFocusedFloatingWindow('title')}
        zIndex={focusedFloatingWindow === 'title' ? 48 : 45}
        isFocused={focusedFloatingWindow === 'title'}
        titleInputs={inputs.filter((i) => i.type === 'title')}
        onUpdateTitle={(id, cfg: TitleConfig) =>
          handleUpdateInput(id, (c) => ({ ...c, titleConfig: cfg }))
        }
        onCreateTitleInput={(name, cfg) => {
          const id = `inp-title-${Date.now()}`;
          const newInp: BroadcastInput = {
            id,
            number: nextNumber,
            name,
            type: 'title',
            category: 'titles',
            colorCorrection: DEFAULT_COLOR(),
            chromaKey: DEFAULT_CHROMA(false),
            ptz: DEFAULT_PTZ(),
            audio: { ...DEFAULT_AUDIO(false), muted: true },
            hasAudio: false,
            titleConfig: cfg,
          };
          addOrFillBlankInput(newInp, { selectPreview: false });
          showToast(`Created GT title: ${name}`);
          return id;
        }}
        onToggleOverlayChannel={(id, ch) => handleAssignAndToggleOverlay(id, ch)}
        activeOverlayInputIds={{
          1: overlays.find((o) => o.channel === 1 && o.active)?.inputId ?? null,
          2: overlays.find((o) => o.channel === 2 && o.active)?.inputId ?? null,
          3: overlays.find((o) => o.channel === 3 && o.active)?.inputId ?? null,
          4: overlays.find((o) => o.channel === 4 && o.active)?.inputId ?? null,
        }}
        graphicPresets={graphicPresets}
        onSaveGraphicPreset={(preset) => {
          setGraphicPresets((prev) => [preset, ...prev]);
          showToast(`Saved GT template: ${preset.name}`);
        }}
        onDeleteGraphicPreset={(id) => {
          setGraphicPresets((prev) => prev.filter((g) => g.id !== id));
        }}
        onTriggerGraphicLive={handleTriggerGraphicLive}
        onShowToast={showToast}
      />

      <VideoCallManagerWindow
        open={videoCallsWindow.open}
        minimized={videoCallsWindow.minimized}
        onMinimize={() => setVideoCallsWindow((w) => ({ ...w, minimized: true }))}
        onClose={() => setVideoCallsWindow({ open: false, minimized: false })}
        onFocus={() => setFocusedFloatingWindow('videocalls')}
        zIndex={focusedFloatingWindow === 'videocalls' ? 46 : 44}
        isFocused={focusedFloatingWindow === 'videocalls'}
        inputs={inputs}
        onAddVideoCall={(name, options) => {
          const roomId = generateCallRoomId();
          const passEnabled = Boolean(options?.passwordEnabled && options?.password?.trim());
          const passVal = passEnabled ? options!.password!.trim().slice(0, 64) : '';
          if (passEnabled) {
            syncCallPasswordOnServer(roomId, passVal);
          }
          const newInp: BroadcastInput = {
            id: `inp-gen-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            number: nextNumber,
            name: name.trim() || `Guest ${inputs.filter((i) => i.type === 'videocall').length + 1}`,
            type: 'videocall',
            category: 'cameras',
            isPlaying: false,
            loop: true,
            colorCorrection: DEFAULT_COLOR(),
            chromaKey: DEFAULT_CHROMA(false),
            ptz: DEFAULT_PTZ(),
            audio: { ...DEFAULT_AUDIO(false), muted: true },
            hasAudio: false,
            callMode: 'host',
            callRoomId: roomId,
            callState: 'waiting',
            callReturnFeed: true,
            callPasswordEnabled: passEnabled,
            callPassword: passVal,
          };
          addOrFillBlankInput(newInp);
          showToast(
            passEnabled
              ? `${newInp.name} added (password protected)`
              : `${newInp.name} added — invite link ready`
          );
        }}
        onConnectToCall={({ name, targetUrl, password }) => {
          const parsed = parseCallTargetUrl(targetUrl);
          if (!parsed) {
            showToast('Invalid Switchboard call link or room code');
            return;
          }
          const newInp: BroadcastInput = {
            id: `inp-gen-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            number: nextNumber,
            name: name.trim() || `Remote Call (${parsed.roomId.slice(0, 10)})`,
            type: 'videocall',
            category: 'cameras',
            isPlaying: false,
            loop: true,
            colorCorrection: DEFAULT_COLOR(),
            chromaKey: DEFAULT_CHROMA(false),
            ptz: DEFAULT_PTZ(),
            audio: { ...DEFAULT_AUDIO(false), muted: true },
            hasAudio: false,
            callMode: 'remote',
            callRoomId: parsed.roomId,
            callRemoteUrl: targetUrl.trim(),
            callPassword: (password?.trim() || parsed.password || '').slice(0, 64),
            callState: 'connecting',
            callReturnFeed: true,
          };
          addOrFillBlankInput(newInp);
          showToast(`Connecting to remote Switchboard call: ${newInp.name}`);
        }}
        onUpdateCallPassword={handleUpdateCallPassword}
        onRenameCall={(inputId, nextName) => handleRenameInput(inputId, nextName)}
        onCopyCallInvite={handleCopyCallInvite}
        onReconnectCallGuest={handleReconnectCallGuest}
        onDeleteCallLink={(inputId) => {
          const target = inputs.find((i) => i.id === inputId);
          if (target?.callMode !== 'remote') {
            revokeCallRoomOnServer(target?.callRoomId);
          }
          handleRemoveInput(inputId);
          showToast(
            target?.callMode === 'remote'
              ? `Disconnected ${target?.name || 'remote call'}`
              : `Deleted link for ${target?.name || 'video call'}`
          );
        }}
        onCopyAllLinks={handleCopyAllCallLinks}
        onToggleReturnFeed={handleToggleCallReturnFeed}
        returnFeedSettings={callReturnFeedSettings}
        onUpdateReturnFeedSettings={handleUpdateCallReturnFeedSettings}
        masterControls={callMasterControls}
        onUpdateMasterControls={handleUpdateCallMasterControls}
        onReconnectAllGuests={handleReconnectAllCallGuests}
        onDisconnectAllGuests={handleDisconnectAllCallGuests}
      />

      {/* Minimized Floating Window Restore Bar */}
      {((addModalOpen && addInputWindowMinimized) ||
        (settingsModal.open && settingsWindowMinimized) ||
        (bibleWindow.open && bibleWindow.minimized) ||
        (songsWindow.open && songsWindow.minimized) ||
        (runSheetWindow.open && runSheetWindow.minimized) ||
        (teleprompterWindow.open && teleprompterWindow.minimized) ||
        (titleDesignerWindow.open && titleDesignerWindow.minimized) ||
        (videoCallsWindow.open && videoCallsWindow.minimized)) && (
        <div className="fixed bottom-3 left-3 z-[47] flex flex-wrap items-center gap-2">
          {addModalOpen && addInputWindowMinimized && (
            <div className="flex items-center rounded-lg bg-studio-card border border-studio-pri/65 shadow-[0_10px_28px_rgba(0,0,0,0.85)] overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setAddInputWindowMinimized(false);
                  setFocusedFloatingWindow('addinput');
                }}
                title="Restore Add Input"
                className="px-2.5 py-1.5 text-xs font-medium text-white hover:bg-studio-sec/80 flex items-center gap-1.5 transition-colors"
              >
                <span>Add Input</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddModalOpen(false);
                  setAddInputWindowMinimized(false);
                }}
                title="Close Add Input"
                aria-label="Close Add Input"
                className="px-1.5 py-1.5 text-zinc-400 hover:text-white hover:bg-rose-600/80 border-l border-white/10 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {settingsModal.open && settingsWindowMinimized && (
            <div className="flex items-center rounded-lg bg-studio-card border border-studio-pri/65 shadow-[0_10px_28px_rgba(0,0,0,0.85)] overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setSettingsWindowMinimized(false);
                  setFocusedFloatingWindow('settings');
                }}
                title="Restore Settings"
                className="px-2.5 py-1.5 text-xs font-medium text-white hover:bg-studio-sec/80 flex items-center gap-1.5 transition-colors"
              >
                <Settings className="w-3.5 h-3.5 text-studio-pri-hi" />
                <span>Settings</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSettingsModal((s) => ({ ...s, open: false }));
                  setSettingsWindowMinimized(false);
                }}
                title="Close Settings"
                aria-label="Close Settings"
                className="px-1.5 py-1.5 text-zinc-400 hover:text-white hover:bg-rose-600/80 border-l border-white/10 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {bibleWindow.open && bibleWindow.minimized && (
            <div className="flex items-center rounded-lg bg-studio-card border border-studio-pri/65 shadow-[0_10px_28px_rgba(0,0,0,0.85)] overflow-hidden">
              <button
                type="button"
                onClick={openBibleWindow}
                title="Restore Bible Scripture Studio"
                className="px-2.5 py-1.5 text-xs font-medium text-white hover:bg-studio-sec/80 flex items-center gap-1.5 transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5 text-studio-pri-hi" />
                <span>Bible Studio</span>
              </button>
              <button
                type="button"
                onClick={() => setBibleWindow({ open: false, minimized: false })}
                title="Close Bible Scripture Studio"
                aria-label="Close Bible Scripture Studio"
                className="px-1.5 py-1.5 text-zinc-400 hover:text-white hover:bg-rose-600/80 border-l border-white/10 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {songsWindow.open && songsWindow.minimized && (
            <div className="flex items-center rounded-lg bg-studio-card border border-studio-pri/65 shadow-[0_10px_28px_rgba(0,0,0,0.85)] overflow-hidden">
              <button
                type="button"
                onClick={openSongsWindow}
                title="Restore Songs & Lyrics Studio"
                className="px-2.5 py-1.5 text-xs font-medium text-white hover:bg-studio-sec/80 flex items-center gap-1.5 transition-colors"
              >
                <Music className="w-3.5 h-3.5 text-studio-pri-hi" />
                <span>Songs & Lyrics</span>
              </button>
              <button
                type="button"
                onClick={() => setSongsWindow({ open: false, minimized: false })}
                title="Close Songs & Lyrics Studio"
                aria-label="Close Songs & Lyrics Studio"
                className="px-1.5 py-1.5 text-zinc-400 hover:text-white hover:bg-rose-600/80 border-l border-white/10 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {runSheetWindow.open && runSheetWindow.minimized && (
            <div className="flex items-center rounded-lg bg-studio-card border border-studio-pri/65 shadow-[0_10px_28px_rgba(0,0,0,0.85)] overflow-hidden">
              <button
                type="button"
                onClick={openRunSheetWindow}
                title="Restore Service Run Sheet"
                className="px-2.5 py-1.5 text-xs font-medium text-white hover:bg-studio-sec/80 flex items-center gap-1.5 transition-colors"
              >
                <ListOrdered className="w-3.5 h-3.5 text-studio-pri-hi" />
                <span>Run Sheet</span>
              </button>
              <button
                type="button"
                onClick={() => setRunSheetWindow({ open: false, minimized: false })}
                title="Close Service Run Sheet"
                aria-label="Close Service Run Sheet"
                className="px-1.5 py-1.5 text-zinc-400 hover:text-white hover:bg-rose-600/80 border-l border-white/10 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {teleprompterWindow.open && teleprompterWindow.minimized && (
            <div className="flex items-center rounded-lg bg-studio-card border border-studio-pri/65 shadow-[0_10px_28px_rgba(0,0,0,0.85)] overflow-hidden">
              <button
                type="button"
                onClick={openTeleprompterWindow}
                title="Restore Teleprompter Studio"
                className="px-2.5 py-1.5 text-xs font-medium text-white hover:bg-studio-sec/80 flex items-center gap-1.5 transition-colors"
              >
                <ScrollText className="w-3.5 h-3.5 text-studio-pri-hi" />
                <span>Teleprompter</span>
              </button>
              <button
                type="button"
                onClick={() => setTeleprompterWindow({ open: false, minimized: false })}
                title="Close Teleprompter Studio"
                aria-label="Close Teleprompter Studio"
                className="px-1.5 py-1.5 text-zinc-400 hover:text-white hover:bg-rose-600/80 border-l border-white/10 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {titleDesignerWindow.open && titleDesignerWindow.minimized && (
            <div className="flex items-center rounded-lg bg-studio-card border border-studio-pri/65 shadow-[0_10px_28px_rgba(0,0,0,0.85)] overflow-hidden">
              <button
                type="button"
                onClick={openTitleDesignerWindow}
                title="Restore Title Studio"
                className="px-2.5 py-1.5 text-xs font-medium text-white hover:bg-studio-sec/80 flex items-center gap-1.5 transition-colors"
              >
                <Type className="w-3.5 h-3.5 text-studio-pri-hi" />
                <span>Title Studio</span>
              </button>
              <button
                type="button"
                onClick={() => setTitleDesignerWindow({ open: false, minimized: false })}
                title="Close Title Studio"
                aria-label="Close Title Studio"
                className="px-1.5 py-1.5 text-zinc-400 hover:text-white hover:bg-rose-600/80 border-l border-white/10 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {videoCallsWindow.open && videoCallsWindow.minimized && (
            <div className="flex items-center rounded-lg bg-studio-card border border-studio-pri/65 shadow-[0_10px_28px_rgba(0,0,0,0.85)] overflow-hidden">
              <button
                type="button"
                onClick={openVideoCallsWindow}
                title="Restore Video Calls"
                className="px-2.5 py-1.5 text-xs font-medium text-white hover:bg-studio-sec/80 flex items-center gap-1.5 transition-colors"
              >
                <PhoneCall className="w-3.5 h-3.5 text-studio-pri-hi" />
                <span>Video Calls</span>
              </button>
              <button
                type="button"
                onClick={() => setVideoCallsWindow({ open: false, minimized: false })}
                title="Close Video Calls"
                aria-label="Close Video Calls"
                className="px-1.5 py-1.5 text-zinc-400 hover:text-white hover:bg-rose-600/80 border-l border-white/10 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
