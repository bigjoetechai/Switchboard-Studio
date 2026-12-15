import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  FlipHorizontal2,
  FlipVertical2,
  Maximize2,
  Minimize2,
  Plus,
  Trash2,
  Upload,
  Copy,
  Check,
  Edit3,
  Eye,
  Bookmark,
  Timer,
  AlignLeft,
  AlignCenter,
  ArrowUp,
  ArrowDown,
  ScrollText,
  Radio,
  MonitorUp,
} from 'lucide-react';
import { FloatingStudioWindow } from './FloatingStudioWindow';
import { TeleprompterDisplayState } from '../types/broadcast';

export interface TeleprompterScript {
  id: string;
  title: string;
  body: string;
  updatedAt: number;
}

export type TeleprompterThemeId = 'classic' | 'high-yellow' | 'amber' | 'slate' | 'light';

export type TeleprompterSyncState = TeleprompterDisplayState;

export const TELEPROMPTER_THEMES: Record<
  TeleprompterThemeId,
  { label: string; bg: string; fg: string; cue: string; guide: string }
> = {
  classic: {
    label: 'Broadcast Black',
    bg: '#000000',
    fg: '#FFFFFF',
    cue: '#38BDF8',
    guide: 'rgba(56, 189, 248, 0.16)',
  },
  'high-yellow': {
    label: 'High-Contrast Yellow',
    bg: '#000000',
    fg: '#FACC15',
    cue: '#F87171',
    guide: 'rgba(250, 204, 21, 0.16)',
  },
  amber: {
    label: 'Warm Amber',
    bg: '#09090B',
    fg: '#FDE68A',
    cue: '#34D399',
    guide: 'rgba(251, 191, 36, 0.14)',
  },
  slate: {
    label: 'Studio Slate',
    bg: '#0F172A',
    fg: '#F1F5F9',
    cue: '#60A5FA',
    guide: 'rgba(96, 165, 250, 0.16)',
  },
  light: {
    label: 'Daylight Paper',
    bg: '#F8FAFC',
    fg: '#09090B',
    cue: '#2563EB',
    guide: 'rgba(37, 99, 235, 0.12)',
  },
};

const SCRIPTS_STORAGE_KEY = 'switchboard_teleprompter_scripts_v1';
const SETTINGS_STORAGE_KEY = 'switchboard_teleprompter_settings_v1';

const DEFAULT_SCRIPTS: TeleprompterScript[] = [
  {
    id: 'script-welcome',
    title: 'Main Broadcast Script',
    updatedAt: Date.now(),
    body: `[CUE: INTRO]
Good evening everyone, and welcome to our live broadcast!
We are so glad you could join us from wherever you are watching today.

[CUE: ANNOUNCEMENTS]
Before we begin, remember to share this stream with your friends and family.
Check the screen for our schedule and upcoming events this week.

[CUE: MAIN SEGMENT]
Today we have a special message prepared for you.
Take a moment to settle in, stay focused, and let's dive right in together.

[CUE: CLOSING]
Thank you so much for watching with us today.
We will see you again on our next live broadcast. Goodnight!`,
  },
];

interface TeleprompterModalProps {
  open: boolean;
  minimized: boolean;
  onMinimize: () => void;
  onClose: () => void;
  onFocus: () => void;
  zIndex: number;
  isFocused: boolean;
  hasTeleprompterInput?: boolean;
  onDisplayAsInput?: (state: TeleprompterDisplayState) => void;
  onSyncDisplayState?: (state: TeleprompterDisplayState) => void;
  onShowToast?: (msg: string) => void;
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const TeleprompterModal: React.FC<TeleprompterModalProps> = ({
  open,
  minimized,
  onMinimize,
  onClose,
  onFocus,
  zIndex,
  isFocused,
  hasTeleprompterInput = false,
  onDisplayAsInput,
  onSyncDisplayState,
  onShowToast,
}) => {
  const [scripts, setScripts] = useState<TeleprompterScript[]>(() => {
    try {
      const raw = localStorage.getItem(SCRIPTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as TeleprompterScript[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore invalid storage
    }
    return DEFAULT_SCRIPTS;
  });

  const [activeScriptId, setActiveScriptId] = useState<string>(() => scripts[0]?.id || 'script-welcome');
  const [mode, setMode] = useState<'prompt' | 'edit' | 'split'>('split');

  const savedSettings = useMemo(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as Partial<TeleprompterSyncState>;
    } catch {
      // ignore
    }
    return {};
  }, []);

  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(savedSettings.speed ?? 58);
  const [reverse, setReverse] = useState(false);
  const [fontSize, setFontSize] = useState<number>(savedSettings.fontSize ?? 52);
  const [lineHeight, setLineHeight] = useState<number>(savedSettings.lineHeight ?? 1.45);
  const [marginPct, setMarginPct] = useState<number>(savedSettings.marginPct ?? 10);
  const [mirrorX, setMirrorX] = useState<boolean>(savedSettings.mirrorX ?? false);
  const [mirrorY, setMirrorY] = useState<boolean>(savedSettings.mirrorY ?? false);
  const [align, setAlign] = useState<'left' | 'center'>(savedSettings.align ?? 'center');
  const [uppercase, setUppercase] = useState<boolean>(savedSettings.uppercase ?? false);
  const [showGuide, setShowGuide] = useState<boolean>(savedSettings.showGuide ?? true);
  const [guideY, setGuideY] = useState<number>(savedSettings.guideY ?? 36);
  const [theme, setTheme] = useState<TeleprompterThemeId>(savedSettings.theme ?? 'classic');
  const [countdownEnabled, setCountdownEnabled] = useState<boolean>(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [scrollPct, setScrollPct] = useState<number>(0);
  const [windowedScreenOpen, setWindowedScreenOpen] = useState(false);
  const [windowedScreenMinimized, setWindowedScreenMinimized] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);

  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const windowedScrollerRef = useRef<HTMLDivElement | null>(null);
  const syncingWindowedScrollRef = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const scrollPosRef = useRef<number>(0);
  const scrollRatioRef = useRef<number>(0);
  const lastSyncSentRef = useRef<number>(0);
  const countdownTimerRef = useRef<number | null>(null);

  const activeScript = useMemo(
    () => scripts.find((s) => s.id === activeScriptId) || scripts[0],
    [scripts, activeScriptId]
  );

  // Save scripts & settings
  useEffect(() => {
    try {
      localStorage.setItem(SCRIPTS_STORAGE_KEY, JSON.stringify(scripts));
    } catch {
      // ignore
    }
  }, [scripts]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({
          speed,
          fontSize,
          lineHeight,
          marginPct,
          mirrorX,
          mirrorY,
          align,
          uppercase,
          showGuide,
          guideY,
          theme,
        })
      );
    } catch {
      // ignore
    }
  }, [speed, fontSize, lineHeight, marginPct, mirrorX, mirrorY, align, uppercase, showGuide, guideY, theme]);

  // Extract [CUE: ...] markers from script
  const lines = useMemo(() => (activeScript?.body || '').split('\n'), [activeScript?.body]);
  const cueMarkers = useMemo(() => {
    const out: { lineIndex: number; label: string }[] = [];
    lines.forEach((line, idx) => {
      const m = /^\[(?:CUE|SECTION|SCENE|PART)\s*:?\s*([^\]]+)\]/i.exec(line.trim());
      if (m) {
        out.push({ lineIndex: idx, label: m[1].trim() });
      }
    });
    return out;
  }, [lines]);

  const wordCount = useMemo(() => {
    const words = (activeScript?.body || '')
      .replace(/\[(?:CUE|SECTION|SCENE|PART)[^\]]*\]/gi, '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    return words.length;
  }, [activeScript?.body]);

  // Broadcast live prompter state over /ws/prompter so remote /prompter tablets stay synced
  const buildSyncPayload = useCallback((): TeleprompterSyncState => {
    const el = scrollerRef.current || windowedScrollerRef.current;
    const scrollTop = el ? el.scrollTop : scrollPosRef.current;
    const maxScroll = el ? Math.max(0, el.scrollHeight - el.clientHeight) : 0;
    const scrollRatio =
      maxScroll > 0
        ? Math.max(0, Math.min(1, scrollTop / maxScroll))
        : scrollRatioRef.current;
    return {
      title: activeScript?.title || 'Teleprompter',
      body: activeScript?.body || '',
      isPlaying,
      speed,
      reverse,
      scrollTop,
      scrollRatio,
      fontSize,
      lineHeight,
      marginPct,
      mirrorX,
      mirrorY,
      align,
      uppercase,
      showGuide,
      guideY,
      theme,
      countdown,
    };
  }, [
    activeScript?.title,
    activeScript?.body,
    isPlaying,
    speed,
    reverse,
    fontSize,
    lineHeight,
    marginPct,
    mirrorX,
    mirrorY,
    align,
    uppercase,
    showGuide,
    guideY,
    theme,
    countdown,
  ]);

  const sendPrompterSync = useCallback(
    (force = false) => {
      const now = performance.now();
      if (!force && now - lastSyncSentRef.current < 40) return;
      lastSyncSentRef.current = now;
      const payload = buildSyncPayload();
      onSyncDisplayState?.(payload);
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'state', state: payload }));
      }
    },
    [buildSyncPayload, onSyncDisplayState]
  );

  useEffect(() => {
    if (!open && !windowedScreenOpen) return;
    let disposed = false;
    let reconnectTimer: number | null = null;
    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/prompter`);
      wsRef.current = ws;
      ws.onopen = () => {
        setWsConnected(true);
        ws.send(JSON.stringify({ type: 'state', state: buildSyncPayload() }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            state?: Partial<TeleprompterSyncState>;
          };
          if (msg.type === 'state' && msg.state && typeof msg.state.isPlaying === 'boolean') {
            setIsPlaying(msg.state.isPlaying);
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        setWsConnected(false);
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
      ws.onerror = () => {
        ws.close();
      };
    };
    connect();
    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    };
  }, [open, windowedScreenOpen]);

  useEffect(() => {
    sendPrompterSync(true);
  }, [sendPrompterSync]);

  // Smooth requestAnimationFrame auto-scrolling engine (drives main stage and windowed screen together)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const mainEl = scrollerRef.current;
      const winEl = windowedScrollerRef.current;
      const activeEl = mainEl || winEl;
      if (activeEl) {
        const delta = speed * dt * (reverse ? -1 : 1);
        const maxScroll = Math.max(0, activeEl.scrollHeight - activeEl.clientHeight);
        scrollPosRef.current = Math.max(0, Math.min(maxScroll, scrollPosRef.current + delta));
        const ratio = maxScroll > 0 ? scrollPosRef.current / maxScroll : 0;
        scrollRatioRef.current = ratio;
        syncingWindowedScrollRef.current = true;
        if (mainEl) {
          const mMax = Math.max(0, mainEl.scrollHeight - mainEl.clientHeight);
          mainEl.scrollTop = mainEl === activeEl ? scrollPosRef.current : ratio * mMax;
        }
        if (winEl) {
          const wMax = Math.max(0, winEl.scrollHeight - winEl.clientHeight);
          winEl.scrollTop = winEl === activeEl ? scrollPosRef.current : ratio * wMax;
        }
        window.requestAnimationFrame(() => {
          syncingWindowedScrollRef.current = false;
        });
        setScrollPct(Math.round(ratio * 100));
        sendPrompterSync(false);
        if (!reverse && scrollPosRef.current >= maxScroll && maxScroll > 0) {
          setIsPlaying(false);
          return;
        }
        if (reverse && scrollPosRef.current <= 0) {
          setIsPlaying(false);
          return;
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, speed, reverse, sendPrompterSync]);

  // Elapsed timer while scrolling
  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  // Sync windowed screen initial scroll position when opened
  useEffect(() => {
    if (!windowedScreenOpen || windowedScreenMinimized) return;
    const raf = requestAnimationFrame(() => {
      const winEl = windowedScrollerRef.current;
      if (!winEl) return;
      const wMax = Math.max(0, winEl.scrollHeight - winEl.clientHeight);
      syncingWindowedScrollRef.current = true;
      winEl.scrollTop = scrollRatioRef.current * wMax;
      requestAnimationFrame(() => {
        syncingWindowedScrollRef.current = false;
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [windowedScreenOpen, windowedScreenMinimized]);

  const handleTogglePlay = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
      setCountdown(null);
      return;
    }
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (scrollerRef.current) {
      scrollPosRef.current = scrollerRef.current.scrollTop;
    }
    if (countdownEnabled) {
      let c = 3;
      setCountdown(c);
      countdownTimerRef.current = window.setInterval(() => {
        c -= 1;
        if (c <= 0) {
          if (countdownTimerRef.current !== null) {
            window.clearInterval(countdownTimerRef.current);
            countdownTimerRef.current = null;
          }
          setCountdown(null);
          setIsPlaying(true);
        } else {
          setCountdown(c);
        }
      }, 1000);
    } else {
      setIsPlaying(true);
    }
  }, [isPlaying, countdownEnabled]);

  useEffect(() => {
    return () => {
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
      }
    };
  }, []);

  const handleResetTop = useCallback(() => {
    setIsPlaying(false);
    setElapsedSec(0);
    scrollPosRef.current = 0;
    scrollRatioRef.current = 0;
    if (scrollerRef.current) {
      scrollerRef.current.scrollTop = 0;
    }
    if (windowedScrollerRef.current) {
      windowedScrollerRef.current.scrollTop = 0;
    }
    setScrollPct(0);
    sendPrompterSync(true);
  }, [sendPrompterSync]);

  // Keyboard shortcuts when teleprompter or windowed screen is open and active
  useEffect(() => {
    const mainActive = open && !minimized && isFocused;
    const screenActive = windowedScreenOpen && !windowedScreenMinimized;
    if (!mainActive && !screenActive) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSpeed((s) => Math.min(260, s + 8));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSpeed((s) => Math.max(10, s - 8));
      } else if (e.key === 'Home') {
        e.preventDefault();
        handleResetTop();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setMirrorX((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    open,
    minimized,
    isFocused,
    windowedScreenOpen,
    windowedScreenMinimized,
    handleTogglePlay,
    handleResetTop,
  ]);

  const jumpToLine = (lineIdx: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    const node = el.querySelector(`[data-line-idx="${lineIdx}"]`) as HTMLElement | null;
    if (node) {
      const targetY = Math.max(0, node.offsetTop - el.clientHeight * (guideY / 100));
      scrollPosRef.current = targetY;
      el.scrollTop = targetY;
      const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
      const ratio = Math.max(0, Math.min(1, targetY / maxScroll));
      scrollRatioRef.current = ratio;
      if (windowedScrollerRef.current) {
        const wMax = Math.max(0, windowedScrollerRef.current.scrollHeight - windowedScrollerRef.current.clientHeight);
        windowedScrollerRef.current.scrollTop = ratio * wMax;
      }
      setScrollPct(Math.min(100, Math.round(ratio * 100)));
      sendPrompterSync(true);
    }
  };

  const handleUpdateBody = (body: string) => {
    if (!activeScript) return;
    setScripts((prev) =>
      prev.map((s) => (s.id === activeScript.id ? { ...s, body, updatedAt: Date.now() } : s))
    );
  };

  const handleUpdateTitle = (title: string) => {
    if (!activeScript) return;
    setScripts((prev) =>
      prev.map((s) => (s.id === activeScript.id ? { ...s, title, updatedAt: Date.now() } : s))
    );
  };

  const handleAddScript = () => {
    const next: TeleprompterScript = {
      id: `script-${Date.now()}`,
      title: `Script ${scripts.length + 1}`,
      body: `[CUE: OPENING]\nStart typing or paste your broadcast script here...\n`,
      updatedAt: Date.now(),
    };
    setScripts((prev) => [...prev, next]);
    setActiveScriptId(next.id);
    handleResetTop();
  };

  const handleDeleteScript = () => {
    if (scripts.length <= 1 || !activeScript) return;
    const remaining = scripts.filter((s) => s.id !== activeScript.id);
    setScripts(remaining);
    setActiveScriptId(remaining[0].id);
    handleResetTop();
  };

  const handleImportTextFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const next: TeleprompterScript = {
        id: `script-${Date.now()}`,
        title: file.name.replace(/\.[^/.]+$/, '').slice(0, 40) || 'Imported Script',
        body: text.slice(0, 150000),
        updatedAt: Date.now(),
      };
      setScripts((prev) => [...prev, next]);
      setActiveScriptId(next.id);
      handleResetTop();
      onShowToast?.(`Imported script "${next.title}"`);
    } catch {
      onShowToast?.('Failed to read script file');
    }
  };

  const handleToggleFullscreen = () => {
    if (windowedScreenOpen && !windowedScreenMinimized) {
      setWindowedScreenOpen(false);
      setWindowedScreenMinimized(false);
    } else {
      setWindowedScreenOpen(true);
      setWindowedScreenMinimized(false);
    }
  };

  const prompterUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/prompter` : '/prompter';

  const handleCopyPrompterUrl = () => {
    navigator.clipboard?.writeText(prompterUrl).catch(() => {});
    setCopiedUrl(true);
    onShowToast?.('Copied Talent Prompter browser link (/prompter)');
    window.setTimeout(() => setCopiedUrl(false), 2000);
  };

  const insertCueMarker = () => {
    if (!activeScript) return;
    handleUpdateBody(`${activeScript.body.trimEnd()}\n\n[CUE: NEW SECTION]\n`);
  };

  const activeTheme = TELEPROMPTER_THEMES[theme];
  const remainingSec = useMemo(() => {
    const el = scrollerRef.current;
    if (!el || speed <= 0) return Math.round((wordCount / 140) * 60);
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    const remPx = Math.max(0, maxScroll - scrollPosRef.current);
    return Math.round(remPx / Math.max(10, speed));
  }, [speed, scrollPct, wordCount]);

  return (
    <>
    <FloatingStudioWindow
      open={open}
      minimized={minimized}
      onMinimize={onMinimize}
      onClose={onClose}
      onFocus={onFocus}
      zIndex={zIndex}
      isFocused={isFocused}
      title="Teleprompter Studio"
      subtitle={`${wordCount} words · ${scrollPct}% · Space: Play/Pause · ↑/↓: Speed`}
      icon={<ScrollText className="w-4 h-4 text-studio-pri-hi" />}
      initialWidth={1020}
      initialHeight={680}
      initialOffsetX={10}
      initialOffsetY={-6}
      minWidth={620}
      minHeight={460}
      headerRight={
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.srt"
            onChange={handleImportTextFile}
            className="hidden"
          />

          <select
            value={activeScript?.id || ''}
            onChange={(e) => {
              setActiveScriptId(e.target.value);
              handleResetTop();
            }}
            aria-label="Select Teleprompter Script"
            className="max-w-[165px] px-2 py-1 text-[11px] bg-studio-bg border border-studio-pri/45 rounded-md text-white focus:outline-none focus:border-studio-pri-hi"
          >
            {scripts.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleAddScript}
            title="New Script"
            className="px-2 py-1 text-[11px] rounded-md border border-white/15 bg-zinc-900/90 hover:bg-studio-sec/80 text-zinc-200 hover:text-white flex items-center gap-1"
          >
            <Plus className="w-3 h-3" />
            <span>New</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Import .txt or .md Script"
            className="px-2 py-1 text-[11px] rounded-md border border-white/15 bg-zinc-900/90 hover:bg-studio-sec/80 text-zinc-200 hover:text-white flex items-center gap-1"
          >
            <Upload className="w-3 h-3" />
            <span>Import</span>
          </button>

          {scripts.length > 1 && (
            <button
              type="button"
              onClick={handleDeleteScript}
              title="Delete Current Script"
              className="p-1 text-zinc-400 hover:text-rose-300 rounded-md border border-white/10 bg-zinc-900/90 hover:bg-rose-950/70"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          {onDisplayAsInput && (
            <button
              type="button"
              onClick={() => onDisplayAsInput(buildSyncPayload())}
              title={
                hasTeleprompterInput
                  ? 'Teleprompter is added as an Input — click to select on Preview'
                  : 'Add Teleprompter as a live Input card'
              }
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border flex items-center gap-1 transition-all ${
                hasTeleprompterInput
                  ? 'bg-emerald-600/85 hover:bg-emerald-500 border-emerald-400/75 text-white shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                  : 'bg-studio-sec/85 hover:bg-studio-sec-hover border-studio-pri/65 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
              }`}
            >
              <MonitorUp className="w-3 h-3" />
              <span>Display</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyPrompterUrl}
            title={`Copy live-synced Talent Prompter URL (${prompterUrl})`}
            className="px-2 py-1 text-[11px] rounded-md border border-studio-pri/45 bg-studio-sec/55 hover:bg-studio-sec/85 text-white flex items-center gap-1"
          >
            {copiedUrl ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copiedUrl ? 'Copied' : 'Talent Link'}</span>
            {wsConnected && <Radio className="w-2.5 h-2.5 text-emerald-400" />}
          </button>

          <div className="flex items-center p-0.5 bg-studio-bg border border-white/10 rounded-md">
            {(
              [
                { id: 'split', label: 'Split' },
                { id: 'prompt', label: 'Prompt' },
                { id: 'edit', label: 'Edit' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`px-2 py-0.5 text-[10.5px] rounded transition-colors ${
                  mode === m.id
                    ? 'bg-studio-sec text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      }
    >
      {/* Top Transport & Optical Controls Bar */}
      <div className="shrink-0 px-3 py-2 bg-studio-card border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-[11px]">
        {/* Playback Transport */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleTogglePlay}
            className={`px-3 py-1 rounded-md border flex items-center gap-1.5 font-semibold transition-all ${
              isPlaying
                ? 'bg-amber-600/85 hover:bg-amber-500 border-amber-400/70 text-white'
                : 'bg-emerald-600/85 hover:bg-emerald-500 border-emerald-400/70 text-white'
            }`}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{countdown !== null ? `Starting ${countdown}...` : isPlaying ? 'Pause' : 'Start'}</span>
          </button>

          <button
            type="button"
            onClick={handleResetTop}
            title="Reset to Top (Home)"
            className="px-2 py-1 rounded-md border border-white/15 bg-zinc-900 hover:bg-studio-sec/70 text-zinc-200 hover:text-white flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Top</span>
          </button>

          <button
            type="button"
            onClick={() => setReverse((r) => !r)}
            aria-pressed={reverse}
            title="Reverse Scroll Direction"
            className={`px-2 py-1 rounded-md border flex items-center gap-1 ${
              reverse
                ? 'bg-studio-sec text-white border-studio-pri/65'
                : 'bg-zinc-900 text-zinc-300 border-white/15 hover:text-white'
            }`}
          >
            {reverse ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
            <span>{reverse ? 'Reverse' : 'Forward'}</span>
          </button>

          <button
            type="button"
            onClick={() => setCountdownEnabled((v) => !v)}
            aria-pressed={countdownEnabled}
            title="3-Second Countdown before scroll begins"
            className={`px-2 py-1 rounded-md border flex items-center gap-1 ${
              countdownEnabled
                ? 'bg-studio-sec text-white border-studio-pri/65'
                : 'bg-zinc-900 text-zinc-300 border-white/15 hover:text-white'
            }`}
          >
            <Timer className="w-3 h-3" />
            <span>3s Cue</span>
          </button>

          {/* Speed Slider */}
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-studio-bg border border-white/10">
            <span className="text-zinc-400 text-[10px]">SPEED</span>
            <input
              type="range"
              min={10}
              max={240}
              step={2}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-24 accent-studio-pri cursor-pointer"
            />
            <span className="w-9 text-right font-mono-tabular text-studio-pri-hi">{speed}</span>
          </div>
        </div>

        {/* Optical Mirroring, Typography & Theme Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMirrorX((v) => !v)}
            aria-pressed={mirrorX}
            title="Mirror Horizontal (Beam-Splitter Glass Rig — Shortcut: M)"
            className={`px-2 py-1 rounded-md border flex items-center gap-1 ${
              mirrorX
                ? 'bg-studio-sec text-white border-studio-pri/65'
                : 'bg-zinc-900 text-zinc-300 border-white/15 hover:text-white'
            }`}
          >
            <FlipHorizontal2 className="w-3 h-3" />
            <span>Flip X</span>
          </button>

          <button
            type="button"
            onClick={() => setMirrorY((v) => !v)}
            aria-pressed={mirrorY}
            title="Mirror Vertical (Inverted Mount)"
            className={`px-2 py-1 rounded-md border flex items-center gap-1 ${
              mirrorY
                ? 'bg-studio-sec text-white border-studio-pri/65'
                : 'bg-zinc-900 text-zinc-300 border-white/15 hover:text-white'
            }`}
          >
            <FlipVertical2 className="w-3 h-3" />
            <span>Flip Y</span>
          </button>

          <button
            type="button"
            onClick={() => setAlign((a) => (a === 'center' ? 'left' : 'center'))}
            title="Toggle Text Alignment"
            className="p-1.5 rounded-md border border-white/15 bg-zinc-900 text-zinc-200 hover:text-white"
          >
            {align === 'center' ? <AlignCenter className="w-3 h-3" /> : <AlignLeft className="w-3 h-3" />}
          </button>

          <button
            type="button"
            onClick={() => setUppercase((u) => !u)}
            aria-pressed={uppercase}
            title="Toggle ALL CAPS"
            className={`px-2 py-1 rounded-md border text-[10px] ${
              uppercase
                ? 'bg-studio-sec text-white border-studio-pri/65'
                : 'bg-zinc-900 text-zinc-300 border-white/15 hover:text-white'
            }`}
          >
            AA
          </button>

          <button
            type="button"
            onClick={() => setShowGuide((g) => !g)}
            aria-pressed={showGuide}
            title="Toggle Eyeline Reading Guide"
            className={`px-2 py-1 rounded-md border flex items-center gap-1 ${
              showGuide
                ? 'bg-studio-sec text-white border-studio-pri/65'
                : 'bg-zinc-900 text-zinc-300 border-white/15 hover:text-white'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>Guide</span>
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            aria-pressed={windowedScreenOpen && !windowedScreenMinimized}
            title="Open Windowed Teleprompter Screen"
            className={`px-2 py-1 rounded-md border flex items-center gap-1 transition-colors ${
              windowedScreenOpen && !windowedScreenMinimized
                ? 'border-emerald-400/75 bg-emerald-600/85 hover:bg-emerald-500 text-white'
                : 'border-studio-pri/50 bg-studio-sec/70 hover:bg-studio-sec text-white'
            }`}
          >
            {windowedScreenOpen && !windowedScreenMinimized ? (
              <Minimize2 className="w-3 h-3" />
            ) : (
              <Maximize2 className="w-3 h-3" />
            )}
            <span>Fullscreen</span>
          </button>
        </div>
      </div>

      {/* Secondary Typography Sliders + Theme + Timers */}
      <div className="shrink-0 px-3 py-1.5 bg-[#090C12] border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-zinc-400">
            <span>SIZE</span>
            <input
              type="range"
              min={26}
              max={116}
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              className="w-20 accent-studio-pri cursor-pointer"
            />
            <span className="font-mono-tabular text-zinc-200 w-7">{fontSize}</span>
          </label>

          <label className="flex items-center gap-1.5 text-zinc-400">
            <span>LINE</span>
            <input
              type="range"
              min={1.15}
              max={2.1}
              step={0.05}
              value={lineHeight}
              onChange={(e) => setLineHeight(Number(e.target.value))}
              className="w-16 accent-studio-pri cursor-pointer"
            />
            <span className="font-mono-tabular text-zinc-200 w-7">{lineHeight.toFixed(2)}</span>
          </label>

          <label className="flex items-center gap-1.5 text-zinc-400">
            <span>MARGIN</span>
            <input
              type="range"
              min={4}
              max={32}
              value={marginPct}
              onChange={(e) => setMarginPct(Number(e.target.value))}
              className="w-16 accent-studio-pri cursor-pointer"
            />
            <span className="font-mono-tabular text-zinc-200 w-7">{marginPct}%</span>
          </label>

          {showGuide && (
            <label className="flex items-center gap-1.5 text-zinc-400">
              <span>EYELINE</span>
              <input
                type="range"
                min={20}
                max={60}
                value={guideY}
                onChange={(e) => setGuideY(Number(e.target.value))}
                className="w-16 accent-studio-pri cursor-pointer"
              />
              <span className="font-mono-tabular text-zinc-200 w-7">{guideY}%</span>
            </label>
          )}

          <select
            value={theme}
            onChange={(e) => setTheme(e.target.value as TeleprompterThemeId)}
            aria-label="Prompter Theme"
            className="px-2 py-0.5 text-[10.5px] bg-studio-bg border border-white/15 rounded text-zinc-200 focus:outline-none focus:border-studio-pri"
          >
            {(Object.keys(TELEPROMPTER_THEMES) as TeleprompterThemeId[]).map((tid) => (
              <option key={tid} value={tid}>
                {TELEPROMPTER_THEMES[tid].label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3 font-mono-tabular text-zinc-300">
          <span>ELAPSED {formatSec(elapsedSec)}</span>
          <span className="text-studio-pri-hi">REM ~{formatSec(remainingSec)}</span>
        </div>
      </div>

      {/* Main Content Area: Script Editor + Cue Sidebar + Live Prompter Stage */}
      <div
        className={`flex-1 min-h-0 grid ${
          mode === 'split'
            ? 'grid-cols-1 md:grid-cols-[310px_1fr]'
            : 'grid-cols-1'
        } divide-y md:divide-y-0 md:divide-x divide-white/[0.08] overflow-hidden`}
      >
        {/* Editor & Cues Pane */}
        {(mode === 'split' || mode === 'edit') && (
          <div className="flex flex-col min-h-0 bg-studio-bg p-2.5 gap-2 overflow-hidden">
            <div className="flex items-center gap-1.5 shrink-0">
              <Edit3 className="w-3.5 h-3.5 text-studio-pri-hi shrink-0" />
              <input
                type="text"
                value={activeScript?.title || ''}
                onChange={(e) => handleUpdateTitle(e.target.value)}
                placeholder="Script title..."
                className="flex-1 px-2 py-1 text-xs bg-studio-card border border-white/15 rounded text-white focus:outline-none focus:border-studio-pri"
              />
              <button
                type="button"
                onClick={insertCueMarker}
                title="Insert a jumpable [CUE: ...] marker"
                className="px-2 py-1 text-[10.5px] rounded border border-studio-pri/45 bg-studio-sec/55 hover:bg-studio-sec text-white flex items-center gap-1 shrink-0"
              >
                <Bookmark className="w-3 h-3" />
                <span>+ Cue</span>
              </button>
            </div>

            {cueMarkers.length > 0 && (
              <div className="shrink-0 flex flex-wrap items-center gap-1 max-h-16 overflow-y-auto">
                {cueMarkers.map((cue) => (
                  <button
                    key={`${cue.lineIndex}-${cue.label}`}
                    type="button"
                    onClick={() => jumpToLine(cue.lineIndex)}
                    className="px-2 py-0.5 text-[10px] rounded bg-studio-sec/60 hover:bg-studio-sec border border-studio-pri/40 text-studio-pri-hi hover:text-white transition-colors"
                  >
                    {cue.label}
                  </button>
                ))}
              </div>
            )}

            <textarea
              value={activeScript?.body || ''}
              onChange={(e) => handleUpdateBody(e.target.value)}
              placeholder="Write or paste your teleprompter script here... Use [CUE: SECTION NAME] for quick jump markers."
              className="flex-1 min-h-0 w-full p-2.5 text-xs leading-relaxed bg-[#06080C] border border-white/10 rounded-md text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-studio-pri resize-none"
            />
          </div>
        )}

        {/* Live Scrolling Prompter Stage */}
        {(mode === 'split' || mode === 'prompt') && (
          <div
            ref={stageWrapRef}
            style={{ backgroundColor: activeTheme.bg, color: activeTheme.fg }}
            className="relative flex flex-col min-h-0 overflow-hidden select-none"
          >
            {/* Live Stage Header Spacer */}

            {/* Eyeline Reading Guide */}
            {showGuide && (
              <div
                style={{
                  top: `${guideY}%`,
                  backgroundColor: activeTheme.guide,
                  borderColor: activeTheme.cue,
                }}
                className="pointer-events-none absolute left-0 right-0 z-20 -translate-y-1/2 border-y h-16 flex items-center justify-between px-2"
              >
                <span style={{ color: activeTheme.cue }} className="text-lg leading-none">
                  ▶
                </span>
                <span style={{ color: activeTheme.cue }} className="text-lg leading-none">
                  ◀
                </span>
              </div>
            )}

            {/* 3-2-1 Countdown Overlay */}
            {countdown !== null && (
              <div className="pointer-events-none absolute inset-0 z-30 bg-black/65 flex items-center justify-center">
                <span className="text-8xl font-mono-tabular text-studio-pri-hi drop-shadow-[0_6px_28px_rgba(0,0,0,0.9)]">
                  {countdown}
                </span>
              </div>
            )}

            {/* Scrollable Mirrored Text Canvas */}
            <div
              ref={scrollerRef}
              onScroll={(e) => {
                if (syncingWindowedScrollRef.current) return;
                const el = e.currentTarget;
                scrollPosRef.current = el.scrollTop;
                const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
                const ratio = maxScroll > 0 ? el.scrollTop / maxScroll : 0;
                scrollRatioRef.current = ratio;
                if (windowedScrollerRef.current) {
                  const wMax = Math.max(
                    0,
                    windowedScrollerRef.current.scrollHeight - windowedScrollerRef.current.clientHeight
                  );
                  syncingWindowedScrollRef.current = true;
                  windowedScrollerRef.current.scrollTop = ratio * wMax;
                  requestAnimationFrame(() => {
                    syncingWindowedScrollRef.current = false;
                  });
                }
                setScrollPct(Math.round(ratio * 100));
                if (!isPlaying) sendPrompterSync(false);
              }}
              onClick={() => {
                if (mode === 'prompt') handleTogglePlay();
              }}
              style={{
                transform: `scale(${mirrorX ? -1 : 1}, ${mirrorY ? -1 : 1})`,
              }}
              className="flex-1 min-h-0 overflow-y-auto scroll-auto"
            >
              <div
                style={{
                  paddingLeft: `${marginPct}%`,
                  paddingRight: `${marginPct}%`,
                  paddingTop: '36vh',
                  paddingBottom: '55vh',
                  fontSize: `${fontSize}px`,
                  lineHeight,
                  textAlign: align,
                  textTransform: uppercase ? 'uppercase' : 'none',
                }}
                className="font-bold tracking-tight"
              >
                {lines.map((line, idx) => {
                  const isCue = /^\[(?:CUE|SECTION|SCENE|PART)\s*:?\s*([^\]]+)\]/i.test(line.trim());
                  return (
                    <div
                      key={idx}
                      data-line-idx={idx}
                      style={isCue ? { color: activeTheme.cue, fontSize: `${Math.max(18, Math.round(fontSize * 0.56))}px` } : undefined}
                      className={isCue ? 'my-4 tracking-widest opacity-95' : 'min-h-[0.65em]'}
                    >
                      {line || '\u00A0'}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom Progress Bar */}
            <div className="shrink-0 h-1.5 bg-zinc-900/90 overflow-hidden">
              <div
                style={{ width: `${scrollPct}%` }}
                className="h-full bg-studio-pri transition-[width] duration-100"
              />
            </div>
          </div>
        )}
      </div>
    </FloatingStudioWindow>

    {/* Detached Windowed Teleprompter Screen (opened by Fullscreen button) */}
    <FloatingStudioWindow
      open={windowedScreenOpen}
      minimized={windowedScreenMinimized}
      onMinimize={() => setWindowedScreenMinimized(true)}
      onClose={() => {
        setWindowedScreenOpen(false);
        setWindowedScreenMinimized(false);
      }}
      onFocus={onFocus}
      zIndex={56}
      isFocused={true}
      title="Teleprompter Screen"
      subtitle={`${activeScript?.title || 'Teleprompter'} · ${scrollPct}% · Click screen to Play/Pause`}
      icon={<MonitorUp className="w-4 h-4 text-studio-pri-hi" />}
      initialWidth={900}
      initialHeight={540}
      initialOffsetX={36}
      initialOffsetY={18}
      minWidth={480}
      minHeight={300}
      headerRight={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleTogglePlay}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border flex items-center gap-1 ${
              isPlaying
                ? 'bg-amber-600/85 hover:bg-amber-500 border-amber-400/70 text-white'
                : 'bg-emerald-600/85 hover:bg-emerald-500 border-emerald-400/70 text-white'
            }`}
          >
            {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={handleResetTop}
            title="Reset to Top"
            className="px-2 py-1 text-[11px] rounded-md border border-white/15 bg-zinc-900 hover:bg-studio-sec/70 text-zinc-200 hover:text-white flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Top</span>
          </button>
          <button
            type="button"
            onClick={() => setMirrorX((v) => !v)}
            title="Flip Horizontal"
            className={`px-2 py-1 text-[11px] rounded-md border flex items-center gap-1 ${
              mirrorX
                ? 'bg-studio-sec text-white border-studio-pri/65'
                : 'bg-zinc-900 text-zinc-300 border-white/15 hover:text-white'
            }`}
          >
            <FlipHorizontal2 className="w-3 h-3" />
            <span>Flip X</span>
          </button>
          <button
            type="button"
            onClick={() => setMirrorY((v) => !v)}
            title="Flip Vertical"
            className={`px-2 py-1 text-[11px] rounded-md border flex items-center gap-1 ${
              mirrorY
                ? 'bg-studio-sec text-white border-studio-pri/65'
                : 'bg-zinc-900 text-zinc-300 border-white/15 hover:text-white'
            }`}
          >
            <FlipVertical2 className="w-3 h-3" />
            <span>Flip Y</span>
          </button>
        </div>
      }
    >
      <div
        style={{ backgroundColor: activeTheme.bg, color: activeTheme.fg }}
        className="relative flex-1 min-h-0 flex flex-col overflow-hidden select-none"
      >
        {/* Clean Scrollable Prompter Stage (no cue tags or reading clutter) */}
        <div
          ref={windowedScrollerRef}
          onScroll={(e) => {
            if (syncingWindowedScrollRef.current) return;
            const el = e.currentTarget;
            const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
            const ratio = maxScroll > 0 ? el.scrollTop / maxScroll : 0;
            scrollRatioRef.current = ratio;
            if (scrollerRef.current) {
              const mMax = Math.max(
                0,
                scrollerRef.current.scrollHeight - scrollerRef.current.clientHeight
              );
              syncingWindowedScrollRef.current = true;
              scrollerRef.current.scrollTop = ratio * mMax;
              scrollPosRef.current = ratio * mMax;
              requestAnimationFrame(() => {
                syncingWindowedScrollRef.current = false;
              });
            } else {
              scrollPosRef.current = el.scrollTop;
            }
            setScrollPct(Math.round(ratio * 100));
            if (!isPlaying) sendPrompterSync(false);
          }}
          onClick={handleTogglePlay}
          style={{
            transform: `scale(${mirrorX ? -1 : 1}, ${mirrorY ? -1 : 1})`,
          }}
          className="flex-1 min-h-0 overflow-y-auto scroll-auto cursor-pointer"
        >
          <div
            style={{
              paddingLeft: `${marginPct}%`,
              paddingRight: `${marginPct}%`,
              paddingTop: '34%',
              paddingBottom: '52%',
              fontSize: `${fontSize}px`,
              lineHeight,
              textAlign: align,
              textTransform: uppercase ? 'uppercase' : 'none',
            }}
            className="font-bold tracking-tight"
          >
            {lines
              .map((line) => {
                const trimmed = line.trim();
                if (!trimmed) return '';
                if (/^\[[^\]]+\]$/.test(trimmed)) return null;
                return trimmed.replace(/\[[^\]]*\]/g, '').replace(/\s{2,}/g, ' ').trim();
              })
              .filter((line): line is string => line !== null)
              .map((line, idx) => (
                <div key={idx} className="min-h-[0.65em]">
                  {line || '\u00A0'}
                </div>
              ))}
          </div>
        </div>
      </div>
    </FloatingStudioWindow>

    {windowedScreenOpen && windowedScreenMinimized && (
      <div className="fixed bottom-3 right-3 z-[57] flex items-center rounded-lg bg-studio-card/95 border border-studio-pri/60 shadow-[0_10px_28px_rgba(0,0,0,0.8)] overflow-hidden">
        <button
          type="button"
          onClick={() => setWindowedScreenMinimized(false)}
          title="Restore Teleprompter Screen"
          className="px-2.5 py-1.5 text-xs font-medium text-white hover:bg-studio-sec/80 flex items-center gap-1.5 transition-colors"
        >
          <MonitorUp className="w-3.5 h-3.5 text-studio-pri-hi" />
          <span>Prompter Screen</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setWindowedScreenOpen(false);
            setWindowedScreenMinimized(false);
          }}
          title="Close Teleprompter Screen"
          aria-label="Close Teleprompter Screen"
          className="px-2 py-1.5 text-zinc-400 hover:text-white hover:bg-rose-600/80 border-l border-white/10 text-xs transition-colors"
        >
          ×
        </button>
      </div>
    )}
    </>
  );
};
