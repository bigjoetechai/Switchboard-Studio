import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Settings } from 'lucide-react';
import {
  INITIAL_INPUTS,
  INITIAL_OVERLAYS,
  INITIAL_SHORTCUTS,
  INITIAL_STREAM_CONFIG,
  INITIAL_AUDIO_MASTER_SETTINGS,
  INITIAL_STINGER_CONFIG,
  DEFAULT_AUDIO,
  DEFAULT_CHROMA,
  DEFAULT_COLOR,
  DEFAULT_PTZ,
  inputHasAudio,
  classifyMediaFile,
  INITIAL_VERTICAL_CONFIG,
} from './data/initialStudio';
import {
  AudioMasterSettings,
  BroadcastInput,
  InputType,
  OverlayChannelNumber,
  OverlayChannelState,
  PlaylistItem,
  ReplayClip,
  ShortcutBinding,
  StingerConfig,
  StreamConfig,
  StreamConnectionState,
  StudioPreset,
  TitleConfig,
  TitleTemplate,
  TransitionType,
  VerticalConfig,
  VerticalPlatform,
} from './types/broadcast';
import { audioEngine } from './engine/audioEngine';
import {
  drawBroadcastGuides,
  drawVerticalSafeGuides,
  MediaSourceRegistry,
  renderInputToContext,
  renderOverlaysToContext,
  renderTransitionFrame,
  sampleRawInputPixelHex,
} from './engine/videoCompositor';
import { deleteMediaBlob, rehydrateInputMedia, saveMediaBlob } from './engine/mediaStorage';
import { BroadcastStreamController, startBroadcastStream } from './engine/liveStreamEngine';
import { MediaTimeInfo, MonitorDeck } from './components/MonitorDeck';
import { InputRack } from './components/InputRack';
import { AddInputModal } from './components/AddInputModal';
import { DockTab, StudioDock } from './components/StudioDock';
import { MultiViewerView } from './components/MultiViewerView';
import {
  ExternalOutputModal,
  ReplayModal,
  StudioSettingsModal,
  StudioSettingsTab,
  TitleDesignerModal,
  VerticalSettingsModal,
} from './components/StudioModals';

const PRESETS_STORAGE_KEY = 'visionmix_studio_presets_v1';
const SHORTCUTS_STORAGE_KEY = 'switchboard_shortcuts_v1';

export default function App() {
  const [inputs, setInputs] = useState<BroadcastInput[]>(INITIAL_INPUTS);
  const [previewId, setPreviewId] = useState<string>('inp-cam2');
  const [programId, setProgramId] = useState<string>('inp-cam1');
  const [selectedInputId, setSelectedInputId] = useState<string>('inp-cam3');
  const [overlays, setOverlays] = useState<OverlayChannelState[]>(INITIAL_OVERLAYS);

  const [transitionType, setTransitionType] = useState<TransitionType>('fade');
  const [activeTransition, setActiveTransition] = useState<TransitionType | 'auto' | null>(null);
  const [transitionDuration, setTransitionDuration] = useState<number>(500);
  const [tBarValue, setTBarValue] = useState<number>(0);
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

  // Transport: Stream / Record / External
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [mainStreamState, setMainStreamState] = useState<StreamConnectionState>('idle');
  const [mainStreamMessage, setMainStreamMessage] = useState<string>('');
  const [streamSeconds, setStreamSeconds] = useState<number>(0);
  const [isExternalOpen, setIsExternalOpen] = useState<boolean>(false);
  const [isExternalFullscreen, setIsExternalFullscreen] = useState<boolean>(false);

  // Modals & Views
  const [addModalOpen, setAddModalOpen] = useState<boolean>(false);
  const [multiViewOpen, setMultiViewOpen] = useState<boolean>(false);
  const [replayModalOpen, setReplayModalOpen] = useState<boolean>(false);
  const [titleDesignerOpen, setTitleDesignerOpen] = useState<boolean>(false);
  const [verticalSettingsOpen, setVerticalSettingsOpen] = useState<boolean>(false);
  const [settingsModal, setSettingsModal] = useState<{
    open: boolean;
    tab: StudioSettingsTab;
  }>({ open: false, tab: 'stream' });

  const [shortcuts, setShortcuts] = useState<ShortcutBinding[]>(() => {
    try {
      const raw = localStorage.getItem(SHORTCUTS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as ShortcutBinding[]) : INITIAL_SHORTCUTS;
    } catch {
      return INITIAL_SHORTCUTS;
    }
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

  // Stream, Presets, Replay
  const [streamConfig, setStreamConfig] = useState<StreamConfig>(INITIAL_STREAM_CONFIG);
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

  // Canvas & Media Refs
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const programCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const verticalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const externalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const thumbCanvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const mvCanvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map());

  const registryRef = useRef<MediaSourceRegistry>({
    images: new Map(),
    videos: new Map(),
    streams: new Map(),
  });
  const audiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());

  const replayBufferRef = useRef<HTMLCanvasElement[]>([]);
  const lastReplaySnapRef = useRef<number>(0);
  const verticalBufferRef = useRef<HTMLCanvasElement[]>([]);
  const lastVerticalSnapRef = useRef<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const verticalRecorderRef = useRef<MediaRecorder | null>(null);
  const verticalChunksRef = useRef<Blob[]>([]);
  const autoAnimRef = useRef<number | null>(null);
  const mainStreamCtrlRef = useRef<BroadcastStreamController | null>(null);
  const verticalStreamCtrlRef = useRef<BroadcastStreamController | null>(null);
  const ftbOpacityRef = useRef<number>(0);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const [workspaceSize, setWorkspaceSize] = useState<{ width: number; height: number }>({
    width: 1415,
    height: 770,
  });

  // Sync latest state to a mutable ref for the 60fps compositor loop
  const stateRef = useRef({
    inputs,
    previewId,
    programId,
    overlays,
    transitionType,
    tBarValue,
    transitionFromId,
    transitionToId,
    ftbActive,
    showGuides,
    activeReplay,
    verticalConfig,
    stingerConfig,
  });

  stateRef.current = {
    inputs,
    previewId,
    programId,
    overlays,
    transitionType,
    tBarValue,
    transitionFromId,
    transitionToId,
    ftbActive,
    showGuides,
    activeReplay,
    verticalConfig,
    stingerConfig,
  };

  useEffect(() => {
    const el = workspaceRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      if (width > 0 && height > 0) {
        setWorkspaceSize((prev) =>
          prev.width === width && prev.height === height ? prev : { width, height }
        );
      }
    };

    updateSize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateSize);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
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

  const registerMvCanvas = useCallback((slotKey: string, canvas: HTMLCanvasElement | null) => {
    if (canvas) mvCanvasesRef.current.set(slotKey, canvas);
    else mvCanvasesRef.current.delete(slotKey);
  }, []);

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
        if (!blocked) activeSum += lvl;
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

      setDuckingActive(ducking);
      setLimiterReductionDb(reductionDb);
      setChannelLevels(levels);
      setMasterLevels(audioEngine.getMasterLevels(Math.min(1, activeSum * 0.75)));
      setBufferFrameCount(replayBufferRef.current.length);
      setVerticalBacktrackCount(verticalBufferRef.current.length);
      setMediaTimes(times);
    }, 85);
    return () => window.clearInterval(timer);
  }, [inputs, programId]);

  // Overlay animation progress ticker
  useEffect(() => {
    const timer = window.setInterval(() => {
      setOverlays((prev) => {
        let changed = false;
        const next = prev.map((o) => {
          const target = o.active ? 1 : 0;
          if (Math.abs(o.progress - target) < 0.01) return o;
          changed = true;
          const step = o.transition === 'cut' ? 1 : 0.16;
          const np =
            target > o.progress
              ? Math.min(1, o.progress + step)
              : Math.max(0, o.progress - step);
          return { ...o, progress: np };
        });
        return changed ? next : prev;
      });
    }, 24);
    return () => window.clearInterval(timer);
  }, []);

  // Main Broadcast Video Compositor Loop
  useEffect(() => {
    let raf = 0;
    let frameIndex = 0;

    const tick = (timeMs: number) => {
      frameIndex++;
      const s = stateRef.current;
      const reg = registryRef.current;

      const previewInput = s.inputs.find((i) => i.id === s.previewId);
      const programInput = s.inputs.find((i) => i.id === s.programId);

      // 1. Render Preview Canvas
      const pvwCanvas = previewCanvasRef.current;
      if (pvwCanvas) {
        const ctx = pvwCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#05070B';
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

            if (s.tBarValue > 0 && s.tBarValue < 1 && fromInp && toInp) {
              const stingerInp = s.stingerConfig.inputId
                ? s.inputs.find((i) => i.id === s.stingerConfig.inputId)
                : undefined;
              renderTransitionFrame(
                ctx,
                pgmCanvas.width,
                pgmCanvas.height,
                fromInp,
                toInp,
                s.tBarValue,
                s.transitionType,
                s.inputs,
                reg,
                timeMs,
                { input: stingerInp, cutPoint: s.stingerConfig.cutPoint }
              );
            } else {
              ctx.fillStyle = '#05070B';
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
          }

          if (ftbOpacityRef.current > 0.005) {
            ctx.save();
            ctx.globalAlpha = ftbOpacityRef.current;
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, pgmCanvas.width, pgmCanvas.height);
            ctx.restore();
          }

          // Mirror clean feed to External Output BEFORE guides
          const ext = externalCanvasRef.current;
          if (ext) {
            const ectx = ext.getContext('2d');
            if (ectx) {
              ectx.drawImage(pgmCanvas, 0, 0, ext.width, ext.height);
            }
          }

          // Snapshot into Replay Ring Buffer at 10fps
          if (!s.activeReplay && timeMs - lastReplaySnapRef.current >= 100) {
            lastReplaySnapRef.current = timeMs;
            const snap = document.createElement('canvas');
            snap.width = 480;
            snap.height = 270;
            const sctx = snap.getContext('2d');
            if (sctx) {
              sctx.drawImage(pgmCanvas, 0, 0, snap.width, snap.height);
              replayBufferRef.current.push(snap);
              if (replayBufferRef.current.length > 150) {
                replayBufferRef.current.shift();
              }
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
          vctx.fillStyle = '#05070B';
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
            if (ftbOpacityRef.current > 0.005) {
              vctx.save();
              vctx.globalAlpha = ftbOpacityRef.current;
              vctx.fillStyle = '#000000';
              vctx.fillRect(0, 0, vw, vh);
              vctx.restore();
            }
          }

          // Snapshot into Vertical Backtrack Ring Buffer at 10fps (10s)
          if (timeMs - lastVerticalSnapRef.current >= 100) {
            lastVerticalSnapRef.current = timeMs;
            const vsnap = document.createElement('canvas');
            vsnap.width = 270;
            vsnap.height = 480;
            const vsctx = vsnap.getContext('2d');
            if (vsctx) {
              vsctx.drawImage(vCanvas, 0, 0, vsnap.width, vsnap.height);
              verticalBufferRef.current.push(vsnap);
              if (verticalBufferRef.current.length > 100) {
                verticalBufferRef.current.shift();
              }
            }
          }

          if (s.showGuides) {
            drawVerticalSafeGuides(vctx, vw, vh, s.verticalConfig.platform);
          }
        }
      }

      // 3. Render Input Rack Thumbnails & MultiViewer Canvases at ~20fps (every 2nd frame)
      if (frameIndex % 2 === 0) {
        thumbCanvasesRef.current.forEach((canvas, id) => {
          const inp = s.inputs.find((i) => i.id === id);
          if (!inp) return;
          const tctx = canvas.getContext('2d');
          if (!tctx) return;
          tctx.fillStyle = '#070A10';
          tctx.fillRect(0, 0, canvas.width, canvas.height);
          renderInputToContext(tctx, canvas.width, canvas.height, inp, s.inputs, reg, timeMs);
        });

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
              mctx.fillStyle = '#070A10';
              mctx.fillRect(0, 0, canvas.width, canvas.height);
              renderInputToContext(mctx, canvas.width, canvas.height, inp, s.inputs, reg, timeMs);
            }
          }
        });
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

  // Auto-play any video that transitions to Program (without changing card mute state)
  const startProgramVideoPlayback = useCallback((id: string) => {
    const target = stateRef.current.inputs.find((i) => i.id === id);
    if (!target) return;
    if (target.type !== 'video' && target.type !== 'dvd' && target.type !== 'list') return;
    const vid = registryRef.current.videos.get(id);
    if (!vid || vid.srcObject) return;
    audioEngine.attachMediaElement(id, vid);
    audioEngine.syncChannel(id, target.audio, {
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
      prev.map((inp) => (inp.id === id ? { ...inp, isPlaying: true } : inp))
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
    setTransitionFromId(null);
    setTransitionToId(null);
    setTBarValue(0);
    if (programId !== previewId) {
      pauseInputPlayback(programId);
    }
    startProgramVideoPlayback(previewId);
    setProgramId((prevPgm) => {
      const nextPgm = previewId;
      setPreviewId(prevPgm);
      return nextPgm;
    });
  }, [previewId, programId, pauseInputPlayback, startProgramVideoPlayback]);

  const handleCutDirectToProgram = useCallback(
    (targetId: string) => {
      audioEngine.ensureContext();
      if (targetId === programId) return;
      if (autoAnimRef.current) {
        cancelAnimationFrame(autoAnimRef.current);
        autoAnimRef.current = null;
      }
      setActiveReplay(null);
      setActiveTransition(null);
      setTransitionFromId(null);
      setTransitionToId(null);
      setTBarValue(0);
      pauseInputPlayback(programId);
      startProgramVideoPlayback(targetId);
      setPreviewId(programId);
      setProgramId(targetId);
    },
    [programId, pauseInputPlayback, startProgramVideoPlayback]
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
      const fromId = programId;
      const toId = previewId;
      setTransitionFromId(fromId);
      setTransitionToId(toId);

      const start = performance.now();
      const dur = Math.max(120, transitionDuration);

      const step = (now: number) => {
        const p = Math.min(1, (now - start) / dur);
        // Smooth cubic ease in-out
        const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        setTBarValue(eased);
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
          setTBarValue(0);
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
      if (targetId === programId) return;
      if (transitionType === 'cut') {
        handleCutDirectToProgram(targetId);
        return;
      }
      if (autoAnimRef.current) {
        cancelAnimationFrame(autoAnimRef.current);
      }
      setActiveReplay(null);
      setActiveTransition(transitionType);
      const fromId = programId;
      setTransitionFromId(fromId);
      setTransitionToId(targetId);

      const start = performance.now();
      const dur = Math.max(120, transitionDuration);

      const step = (now: number) => {
        const p = Math.min(1, (now - start) / dur);
        const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        setTBarValue(eased);
        if (p < 1) {
          autoAnimRef.current = requestAnimationFrame(step);
        } else {
          autoAnimRef.current = null;
          if (fromId !== targetId) pauseInputPlayback(fromId);
          startProgramVideoPlayback(targetId);
          setProgramId(targetId);
          setPreviewId(fromId);
          setTransitionFromId(null);
          setTransitionToId(null);
          setTBarValue(0);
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
      startProgramVideoPlayback,
    ]
  );

  const handleFullscreenExternal = useCallback(() => {
    if (isExternalOpen && isExternalFullscreen) {
      setIsExternalFullscreen(false);
      setIsExternalOpen(false);
    } else {
      setIsExternalOpen(true);
      setIsExternalFullscreen(true);
    }
  }, [isExternalOpen, isExternalFullscreen]);

  const handleTBarChange = useCallback(
    (val: number) => {
      audioEngine.ensureContext();
      if (autoAnimRef.current) {
        cancelAnimationFrame(autoAnimRef.current);
        autoAnimRef.current = null;
      }
      setActiveTransition(null);
      setActiveReplay(null);
      if (!transitionFromId || !transitionToId) {
        setTransitionFromId(programId);
        setTransitionToId(previewId);
      }
      if (val >= 0.99) {
        const fromId = transitionFromId || programId;
        const toId = transitionToId || previewId;
        if (fromId !== toId) pauseInputPlayback(fromId);
        startProgramVideoPlayback(toId);
        setProgramId(toId);
        setPreviewId(fromId);
        setTransitionFromId(null);
        setTransitionToId(null);
        setTBarValue(0);
      } else if (val <= 0.01 && transitionFromId) {
        setTransitionFromId(null);
        setTransitionToId(null);
        setTBarValue(0);
      } else {
        setTBarValue(val);
      }
    },
    [
      programId,
      previewId,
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
    setOverlays((prev) =>
      prev.map((o) => {
        if (o.channel !== ch) return o;
        if (o.inputId === inputId) {
          return { ...o, active: !o.active };
        }
        return { ...o, inputId, active: true };
      })
    );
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

  // Recording Handler (real MediaRecorder on Program Canvas + Master Web Audio)
  const handleToggleRecording = useCallback(() => {
    audioEngine.ensureContext();
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    const canvas = programCanvasRef.current;
    if (!canvas) return;

    try {
      const videoStream = canvas.captureStream(30);
      const audioStream = audioEngine.getRecordingAudioStream();
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
      if (audioStream) {
        tracks.push(...audioStream.getAudioTracks());
      }
      const combined = new MediaStream(tracks);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';

      const rec = new MediaRecorder(combined, {
        mimeType,
        videoBitsPerSecond: streamConfig.bitrateKbps * 1000,
      });

      recordedChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Switchboard_PGM_${new Date().toISOString().replace(/[:.]/g, '-')}.webm`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        showToast('Program recording saved (.webm)');
      };

      rec.start(1000);
      mediaRecorderRef.current = rec;
      setIsRecording(true);
      showToast('Program recording started');
    } catch {
      showToast('Recording unavailable in this browser context');
    }
  }, [isRecording, streamConfig.bitrateKbps, showToast]);

  const handleToggleStreaming = useCallback(async () => {
    audioEngine.ensureContext();
    if (isStreaming || mainStreamState === 'connecting' || mainStreamCtrlRef.current) {
      const ctrl = mainStreamCtrlRef.current;
      mainStreamCtrlRef.current = null;
      await ctrl?.stop().catch(() => {});
      setIsStreaming(false);
      setMainStreamState('idle');
      setMainStreamMessage('Stream ended');
      showToast(`Stream ended (${streamConfig.destinationName})`);
      return;
    }

    const canvas = programCanvasRef.current;
    if (!canvas) return;
    setMainStreamState('connecting');
    setMainStreamMessage('Establishing ingest connection...');

    try {
      const audioStream = audioEngine.getRecordingAudioStream();
      const ctrl = await startBroadcastStream({
        canvas,
        audioStream,
        rtmpUrl: streamConfig.rtmpUrl,
        whipUrl: streamConfig.whipUrl,
        transportMode: streamConfig.transportMode,
        streamKey: streamConfig.streamKey,
        fps: streamConfig.fps,
        bitrateKbps: streamConfig.bitrateKbps,
        onStatus: (state, message) => {
          setMainStreamState(state);
          setMainStreamMessage(message);
          if (state === 'error' || state === 'idle') {
            setIsStreaming(false);
            mainStreamCtrlRef.current = null;
          }
        },
      });
      mainStreamCtrlRef.current = ctrl;
      setIsStreaming(true);
      setMainStreamState('live');
      showToast(`Live ${ctrl.transport.toUpperCase()} stream active -> ${streamConfig.destinationName}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start live stream.';
      mainStreamCtrlRef.current = null;
      setIsStreaming(false);
      setMainStreamState('error');
      setMainStreamMessage(msg);
      showToast(msg);
    }
  }, [isStreaming, mainStreamState, streamConfig, showToast]);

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
  const nextNumber = useMemo(
    () => inputs.reduce((max, i) => Math.max(max, i.number), 0) + 1,
    [inputs]
  );

  const handleAddWebcam = async (deviceId: string, label: string, inputNumber?: number) => {
    audioEngine.ensureContext();
    const assignedNumber = inputNumber ?? nextNumber;
    const stream = await navigator.mediaDevices.getUserMedia({
      video: deviceId ? { deviceId: { exact: deviceId } } : true,
      audio: true,
    });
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

    const newInp: BroadcastInput = {
      id,
      number: assignedNumber,
      name: label.slice(0, 24),
      type: 'webcam',
      category: 'cameras',
      colorCorrection: DEFAULT_COLOR(),
      chromaKey: DEFAULT_CHROMA(false),
      ptz: DEFAULT_PTZ(),
      audio: { ...DEFAULT_AUDIO(false), muted: true },
      hasAudio: hasAudioTrack,
      mediaStatus: 'live',
    };
    setInputs((prev) => [...prev, newInp]);
    setPreviewId(id);
    setSelectedInputId(id);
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
    setInputs((prev) => [...prev, newInp]);
    setSelectedInputId(id);
    showToast(`Audio input connected: ${newInp.name}`);
  };

  const handleAddScreenShare = async (inputNumber?: number) => {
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
      name: `Screen Share ${assignedNumber}`,
      type: 'screen',
      category: 'cameras',
      colorCorrection: DEFAULT_COLOR(),
      chromaKey: DEFAULT_CHROMA(false),
      ptz: DEFAULT_PTZ(),
      audio: { ...DEFAULT_AUDIO(false), muted: true },
      hasAudio: hasAudioTrack,
      mediaStatus: 'live',
    };
    setInputs((prev) => [...prev, newInp]);
    setPreviewId(id);
    setSelectedInputId(id);
    showToast('Screen capture added to switcher');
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
      const detectVideoAudio = () => {
        const vAny = vid as HTMLVideoElement & {
          mozHasAudio?: boolean;
          webkitAudioDecodedByteCount?: number;
          audioTracks?: { length: number };
        };
        if (vAny.mozHasAudio === false || (vAny.audioTracks && vAny.audioTracks.length === 0)) {
          setInputs((prev) =>
            prev.map((c) =>
              c.id === id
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
              c.id === id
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
    setInputs((prev) => [...prev, newInp]);
    setPreviewId(id);
    setSelectedInputId(id);
    showToast(`Added ${kind}: ${cleanName}`);
  };

  const handleAddMultiMedia = (
    files: File[],
    kind: 'list' | 'photos' | 'powerpoint' | 'stinger',
    options?: { name?: string; intervalMs?: number; inputNumber?: number }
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

    const urls = files.map((f) => URL.createObjectURL(f));
    const slideStorageIds = files.map((f, idx) => {
      const sid = `blob-${id}-${idx}`;
      void saveMediaBlob(sid, f);
      return sid;
    });
    const playlistItems: PlaylistItem[] = files.map((f, idx) => {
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

    if (kind === 'photos' || kind === 'powerpoint' || kind === 'stinger') {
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
      slides: urls,
      slideStorageIds,
      playlistItems: kind === 'list' ? playlistItems : undefined,
      slideIndex: 0,
      slideIntervalMs: options?.intervalMs ?? (kind === 'stinger' ? 60 : 3000),
      isPlaying: false,
      loop: true,
      colorCorrection: DEFAULT_COLOR(),
      chromaKey: DEFAULT_CHROMA(false),
      ptz: DEFAULT_PTZ(),
      audio: { ...DEFAULT_AUDIO(false), muted: true },
      hasAudio,
      mediaStatus: 'ready',
    };

    setInputs((prev) => [...prev, newInp]);
    setPreviewId(id);
    setSelectedInputId(id);
    showToast(`Added ${displayName}`);
  };

  const handleAddGeneratedInput = (
    type: InputType,
    options?: {
      name?: string;
      titleTemplate?: TitleTemplate;
      solidColor?: string;
      sourceUrl?: string;
      delaySourceId?: string;
      delaySeconds?: number;
      callLabel?: string;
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
          type === 'stream' ||
          type === 'videocall' ||
          type === 'zoom' ||
          type === 'delay'
        ? 'cameras'
        : 'media';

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
      audio: { ...DEFAULT_AUDIO(false), muted: true },
      hasAudio: false,
      ...(options?.solidColor ? { solidColor: options.solidColor } : {}),
      ...(options?.sourceUrl ? { sourceUrl: options.sourceUrl } : {}),
      ...(options?.delaySourceId ? { delaySourceId: options.delaySourceId } : {}),
      ...(typeof options?.delaySeconds === 'number'
        ? { delaySeconds: options.delaySeconds }
        : {}),
      ...(options?.callLabel ? { callLabel: options.callLabel } : {}),
      ...(type === 'title'
        ? {
            titleConfig: {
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
      ...(type === 'multiview'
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

    setInputs((prev) => [...prev, newInp]);
    setPreviewId(id);
    setSelectedInputId(id);
    if (type === 'multiview') setDockTab('layers');
    if (type === 'title') setDockTab('overlays');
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
          registryRef.current.videos.set(id, vid);
          audioEngine.attachMediaElement(id, vid);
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
        const len = target.slides.length;
        const nextIdx = ((target.slideIndex || 0) + dir + len) % len;
        handleUpdateInput(id, (c) => ({ ...c, slideIndex: nextIdx }));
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
    const vid = reg.videos.get(id);
    if (vid) {
      vid.pause();
      reg.videos.delete(id);
    }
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
    cleanupInputMedia(id);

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

    setInputs((prev) => {
      const idx = prev.findIndex((i) => i.id === id);
      if (idx === -1) return [...prev, duplicated];
      const next = [...prev];
      next.splice(idx + 1, 0, duplicated);
      return next;
    });
    setSelectedInputId(newId);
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
    registryRef.current.videos.set(targetId, vid);
    audioEngine.attachMediaElement(targetId, vid);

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

  // Instant Replay Capture & Playback
  const handleCaptureReplay = useCallback(
    (seconds: number) => {
      const buf = replayBufferRef.current;
      if (buf.length < 3) {
        showToast('Replay buffer needs a moment to fill');
        return;
      }
      const count = Math.min(buf.length, seconds * 10);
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
        fps: 10,
        createdAt: new Date().toLocaleTimeString(),
        durationSec: frames.length / 10,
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

    setInputs(rehydrated);
    setOverlays(found.overlays);
    const fallbackId = rehydrated[0]?.id || '';
    setPreviewId(rehydrated.some((i) => i.id === found.previewId) ? found.previewId : fallbackId);
    setProgramId(rehydrated.some((i) => i.id === found.programId) ? found.programId : fallbackId);
    setStreamConfig(found.streamConfig);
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

  // Global Broadcast Hotkeys (paused automatically whenever a modal or editable field is active)
  const anyModalOpen =
    addModalOpen ||
    multiViewOpen ||
    replayModalOpen ||
    titleDesignerOpen ||
    settingsModal.open ||
    verticalSettingsOpen ||
    isExternalOpen;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (anyModalOpen) return;
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(targetEl?.isContentEditable)
      ) {
        return;
      }

      const matchesBinding = (bindingKey: string) => {
        if (bindingKey === 'Space') return e.code === 'Space';
        if (bindingKey === 'Enter') return e.code === 'Enter' || e.key === 'Enter';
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
  ]);

  const previewInput = inputs.find((i) => i.id === previewId);
  const programInput = inputs.find((i) => i.id === programId);
  const verticalSourceInput = verticalConfig.linkedToProgram
    ? programInput
    : inputs.find((i) => i.id === verticalConfig.sourceInputId) || programInput;
  const selectedInput = inputs.find((i) => i.id === selectedInputId) || inputs[0];

  return (
    <div className="min-h-screen w-full bg-[#040508] flex items-center justify-center">
      <div
        ref={workspaceRef}
        className="w-[1415px] max-w-full h-[770px] max-h-screen flex flex-col overflow-hidden bg-[#06070A] bg-[radial-gradient(ellipse_at_top,_rgba(75,133,234,0.075),_transparent_52%),radial-gradient(ellipse_at_bottom_right,_rgba(39,39,42,0.22),_transparent_65%)] text-zinc-100 lg:border lg:border-white/[0.08] lg:shadow-[0_24px_90px_rgba(0,0,0,0.88)]"
      >
      {/* TOP BAR CONTRACT: 3 Zones (Wordmark — 4 Nav Links — 1 Settings Action) */}
      <header className="shrink-0 flex items-center justify-between gap-6 px-3 py-1.5 bg-[#090B0F]/90 backdrop-blur-xl border-b border-white/[0.08] shadow-[inset_0_-1px_0_rgba(255,255,255,0.03),0_4px_20px_rgba(0,0,0,0.45)] sticky top-0 z-30">
        <a
          href="#top"
          onClick={(e) => e.preventDefault()}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 group"
        >
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-md bg-gradient-to-b from-[#2554B0]/90 via-[#153474]/90 to-[#0B1B3E]/95 backdrop-blur-md border border-[#5690F5]/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_4px_14px_rgba(20,56,128,0.5)] flex items-center justify-center text-white font-display font-extrabold text-[17px] leading-none shrink-0"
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

        <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-zinc-300">
          <button
            type="button"
            onClick={() => setMultiViewOpen(true)}
            className="hover:text-[#74ACFF] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            MultiView
          </button>
          <button
            type="button"
            onClick={() => setTitleDesignerOpen(true)}
            className="hover:text-[#74ACFF] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Title Designer
          </button>
          <button
            type="button"
            onClick={() => setReplayModalOpen(true)}
            className="hover:text-[#74ACFF] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Instant Replay
          </button>
          <button
            type="button"
            onClick={() => setSettingsModal({ open: true, tab: 'presets' })}
            className="hover:text-[#74ACFF] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Stream & Presets
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <span
            title="Current app size in preview window (px)"
            className="px-2 py-1 text-[11px] font-mono-tabular rounded-md bg-zinc-900/85 border border-white/[0.08] text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] whitespace-nowrap shrink-0"
          >
            {workspaceSize.width} × {workspaceSize.height}
          </span>
          <button
            type="button"
            onClick={() => setSettingsModal({ open: true, tab: 'stream' })}
            title="Open All Studio Function Settings"
            className="px-3 py-1 text-xs font-semibold rounded-md border bg-[#14326B]/80 hover:bg-[#1C4591]/88 backdrop-blur-md text-white border-[#4B85EA]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_2px_10px_rgba(12,33,79,0.45)] transition-all duration-150 whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Settings</span>
          </button>
        </div>
      </header>

      {/* DUAL PREVIEW / PROGRAM MONITORS + TRANSITION CONSOLE + VERTICAL 9:16 OUTPUT */}
      <MonitorDeck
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
        isExternalOpen={isExternalOpen}
        onFullscreenExternal={handleFullscreenExternal}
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
      />

      {/* LOWER DECK: INPUT RACK ALIGNED WITH MONITOR DECK + RIGHT OVERLAY DRAWER */}
      <main className="relative w-full flex-1 min-h-0 flex flex-col lg:flex-row gap-1 px-1 pb-1 pt-0.5 overflow-hidden">
        <InputRack
          inputs={inputs}
          previewId={previewId}
          programId={programId}
          selectedInputId={selectedInputId}
          isDockOpen={dockOpen}
          overlays={overlays}
          channelLevels={channelLevels}
          registerThumbCanvas={registerThumbCanvas}
          onSelectPreview={(id) => {
            audioEngine.ensureContext();
            setPreviewId(id);
          }}
          onCutToProgram={handleCutDirectToProgram}
          onQuickPlay={handleQuickPlay}
          onSelectInspect={(id) => {
            if (dockOpen && selectedInputId === id) {
              setDockOpen(false);
              return;
            }
            setSelectedInputId(id);
            const target = inputs.find((i) => i.id === id);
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
          onOpenAddModal={() => setAddModalOpen(true)}
          onRemoveInput={handleRemoveInput}
          onDuplicateInput={handleDuplicateInput}
          onRenameInput={handleRenameInput}
          onMoveInput={handleMoveInput}
          onResetInputEffects={handleResetInputEffects}
          onShiftInputContent={handleShiftInputContent}
          onDropFilesIntoInput={handleDropFilesIntoInput}
          isStreaming={isStreaming}
          mainStreamState={mainStreamState}
          streamSeconds={streamSeconds}
          onToggleStreaming={handleToggleStreaming}
          isRecording={isRecording}
          recordingSeconds={recordingSeconds}
          onToggleRecording={handleToggleRecording}
          isExternalOpen={isExternalOpen}
          onToggleExternal={() => {
            setIsExternalFullscreen(false);
            setIsExternalOpen((o) => !o);
          }}
        />

        <StudioDock
          isOpen={dockOpen}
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
          duckingActive={duckingActive}
          limiterReductionDb={limiterReductionDb}
          onClearAllPfl={() =>
            setInputs((prev) =>
              prev.map((inp) => (inp.audio.pfl ? { ...inp, audio: { ...inp.audio, pfl: false } } : inp))
            )
          }
          eyedropperActive={eyedropperActive}
          onToggleEyedropper={() => {
            if (selectedInput) setPreviewId(selectedInput.id);
            setEyedropperActive((prev) => !prev);
          }}
        />
      </main>

      {/* MODALS & FULLSCREEN MODES */}
      <AddInputModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        existingInputs={inputs}
        nextNumber={nextNumber}
        onAddWebcam={handleAddWebcam}
        onAddAudioInput={handleAddAudioInput}
        onAddScreenShare={handleAddScreenShare}
        onAddMediaFile={handleAddMediaFile}
        onAddMultiMedia={handleAddMultiMedia}
        onAddGeneratedInput={handleAddGeneratedInput}
      />

      <MultiViewerView
        open={multiViewOpen}
        onClose={() => setMultiViewOpen(false)}
        inputs={inputs}
        previewId={previewId}
        programId={programId}
        overlays={overlays}
        registerMvCanvas={registerMvCanvas}
        onSelectPreview={(id) => setPreviewId(id)}
        onCutToProgram={handleCutDirectToProgram}
        onCut={handleCut}
        onAuto={handleAutoTransition}
      />

      <ReplayModal
        open={replayModalOpen}
        onClose={() => setReplayModalOpen(false)}
        bufferFrameCount={bufferFrameCount}
        bufferFps={10}
        clips={replayClips}
        onCaptureClip={handleCaptureReplay}
        onPlayClip={handlePlayReplay}
        onDeleteClip={(id) => setReplayClips((prev) => prev.filter((c) => c.id !== id))}
        isReplayActive={Boolean(activeReplay)}
        onStopReplay={() => setActiveReplay(null)}
      />

      <TitleDesignerModal
        open={titleDesignerOpen}
        onClose={() => setTitleDesignerOpen(false)}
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
          setInputs((prev) => [...prev, newInp]);
          showToast(`Created title: ${name}`);
        }}
        onSendToOverlay1={(id) => handleAssignAndToggleOverlay(id, 1)}
      />

      <StudioSettingsModal
        open={settingsModal.open}
        initialTab={settingsModal.tab}
        onClose={() => setSettingsModal((s) => ({ ...s, open: false }))}
        streamConfig={streamConfig}
        onUpdateStreamConfig={setStreamConfig}
        isStreaming={isStreaming}
        mainStreamState={mainStreamState}
        mainStreamMessage={mainStreamMessage}
        onToggleStreaming={handleToggleStreaming}
        isRecording={isRecording}
        onToggleRecording={handleToggleRecording}
        verticalConfig={verticalConfig}
        onUpdateVerticalConfig={setVerticalConfig}
        isVerticalStreaming={isVerticalStreaming}
        verticalStreamState={verticalStreamState}
        verticalStreamMessage={verticalStreamMessage}
        onToggleVerticalStreaming={handleToggleVerticalStreaming}
        inputs={inputs}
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
          setPreviewId('inp-cam2');
          setProgramId('inp-cam1');
          setSelectedInputId('inp-cam3');
          setAudioMasterSettings(INITIAL_AUDIO_MASTER_SETTINGS);
          setStingerConfig(INITIAL_STINGER_CONFIG);
          setIsProductionRunning(false);
          setProductionSeconds(0);
          showToast('Studio reset to factory defaults');
        }}
      />

      <ExternalOutputModal
        open={isExternalOpen}
        isFullscreen={isExternalFullscreen}
        onToggleFullscreen={() => setIsExternalFullscreen((f) => !f)}
        onClose={() => {
          setIsExternalOpen(false);
          setIsExternalFullscreen(false);
        }}
        registerExternalCanvas={registerExternalCanvas}
        programCanvasRef={programCanvasRef}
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

      {/* Non-blocking Broadcast Toast */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-4 py-2.5 bg-zinc-900/95 backdrop-blur-md border border-[#4B85EA]/50 text-xs font-medium text-white rounded-xl shadow-xl">
          {toast}
        </div>
      )}
      </div>
    </div>
  );
}
