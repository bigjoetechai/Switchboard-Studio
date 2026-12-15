import React, { useEffect, useRef, useState } from 'react';
import { FlipHorizontal2, FlipVertical2, Maximize2, Minimize2, Pause, Play, Radio } from 'lucide-react';
import { TELEPROMPTER_THEMES, TeleprompterSyncState } from './TeleprompterModal';

const DEFAULT_REMOTE_STATE: TeleprompterSyncState = {
  title: 'Switchboard Teleprompter',
  body: 'Waiting for Teleprompter Studio script...\nOpen Teleprompter in the main Switchboard Studio top panel to sync live.',
  isPlaying: false,
  speed: 58,
  reverse: false,
  scrollTop: 0,
  fontSize: 56,
  lineHeight: 1.45,
  marginPct: 8,
  mirrorX: false,
  mirrorY: false,
  align: 'center',
  uppercase: false,
  showGuide: true,
  guideY: 36,
  theme: 'classic',
  countdown: null,
};

export const TeleprompterRemoteView: React.FC = () => {
  const [state, setState] = useState<TeleprompterSyncState>(DEFAULT_REMOTE_STATE);
  const [connected, setConnected] = useState(false);
  const [localMirrorX, setLocalMirrorX] = useState<boolean | null>(null);
  const [localMirrorY, setLocalMirrorY] = useState<boolean | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let disposed = false;
    let timer: number | null = null;
    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/prompter`);
      wsRef.current = ws;
      ws.onopen = () => setConnected(true);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as { type?: string; state?: TeleprompterSyncState };
          if (msg.type === 'state' && msg.state) {
            setState(msg.state);
            const el = scrollerRef.current;
            if (el) {
              if (typeof msg.state.scrollRatio === 'number' && Number.isFinite(msg.state.scrollRatio)) {
                const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
                el.scrollTop = Math.max(0, Math.min(1, msg.state.scrollRatio)) * maxScroll;
              } else if (typeof msg.state.scrollTop === 'number') {
                el.scrollTop = msg.state.scrollTop;
              }
            }
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        setConnected(false);
        if (!disposed) timer = window.setTimeout(connect, 2000);
      };
      ws.onerror = () => ws.close();
    };
    connect();
    return () => {
      disposed = true;
      if (timer !== null) window.clearTimeout(timer);
      wsRef.current?.close();
    };
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      // ignore
    }
  };

  const sendStatePatch = (patch: Partial<TeleprompterSyncState>) => {
    const next = { ...state, ...patch };
    setState(next);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'state', state: next }));
    }
  };

  const activeTheme = TELEPROMPTER_THEMES[state.theme] || TELEPROMPTER_THEMES.classic;
  const effMirrorX = localMirrorX !== null ? localMirrorX : state.mirrorX;
  const effMirrorY = localMirrorY !== null ? localMirrorY : state.mirrorY;
  const lines = (state.body || '').split('\n');

  return (
    <div
      style={{ backgroundColor: activeTheme.bg, color: activeTheme.fg }}
      className="relative w-screen h-screen overflow-hidden flex flex-col select-none"
    >
      {/* Subtle Hover HUD */}
      <div className="fixed top-3 right-3 z-40 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/70 border border-white/15 backdrop-blur-md text-xs text-white opacity-40 hover:opacity-100 transition-opacity">
        <span className="flex items-center gap-1 text-[11px] text-zinc-300 pr-1">
          <Radio className={`w-3 h-3 ${connected ? 'text-emerald-400' : 'text-amber-400'}`} />
          <span>{connected ? 'Synced' : 'Connecting'}</span>
        </span>
        <button
          type="button"
          onClick={() => sendStatePatch({ isPlaying: !state.isPlaying })}
          className="px-2 py-1 rounded bg-emerald-600/85 hover:bg-emerald-500 text-white flex items-center gap-1"
        >
          {state.isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          <span>{state.isPlaying ? 'Pause' : 'Play'}</span>
        </button>
        <button
          type="button"
          onClick={() => setLocalMirrorX((v) => !(v !== null ? v : state.mirrorX))}
          className={`p-1.5 rounded ${effMirrorX ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-200'}`}
          title="Flip Horizontal (Beam-Splitter)"
        >
          <FlipHorizontal2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setLocalMirrorY((v) => !(v !== null ? v : state.mirrorY))}
          className={`p-1.5 rounded ${effMirrorY ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-200'}`}
          title="Flip Vertical"
        >
          <FlipVertical2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={toggleFullscreen}
          className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-white"
          title="Toggle Fullscreen"
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>

      {state.showGuide && (
        <div
          style={{
            top: `${state.guideY}%`,
            backgroundColor: activeTheme.guide,
            borderColor: activeTheme.cue,
          }}
          className="pointer-events-none fixed left-0 right-0 z-20 -translate-y-1/2 border-y h-20 flex items-center justify-between px-4"
        >
          <span style={{ color: activeTheme.cue }} className="text-2xl leading-none">
            ▶
          </span>
          <span style={{ color: activeTheme.cue }} className="text-2xl leading-none">
            ◀
          </span>
        </div>
      )}

      {state.countdown !== null && (
        <div className="pointer-events-none fixed inset-0 z-30 bg-black/70 flex items-center justify-center">
          <span className="text-9xl font-mono-tabular text-sky-400">{state.countdown}</span>
        </div>
      )}

      <div
        ref={scrollerRef}
        style={{
          transform: `scale(${effMirrorX ? -1 : 1}, ${effMirrorY ? -1 : 1})`,
        }}
        className="flex-1 min-h-0 overflow-y-auto"
      >
        <div
          style={{
            paddingLeft: `${state.marginPct}%`,
            paddingRight: `${state.marginPct}%`,
            paddingTop: '36vh',
            paddingBottom: '55vh',
            fontSize: `${state.fontSize}px`,
            lineHeight: state.lineHeight,
            textAlign: state.align,
            textTransform: state.uppercase ? 'uppercase' : 'none',
          }}
          className="font-bold tracking-tight"
        >
          {lines.map((line, idx) => {
            const isCue = /^\[(?:CUE|SECTION|SCENE|PART)\s*:?\s*([^\]]+)\]/i.test(line.trim());
            return (
              <div
                key={idx}
                style={
                  isCue
                    ? { color: activeTheme.cue, fontSize: `${Math.max(20, Math.round(state.fontSize * 0.56))}px` }
                    : undefined
                }
                className={isCue ? 'my-5 tracking-widest opacity-95' : 'min-h-[0.65em]'}
              >
                {line || '\u00A0'}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
