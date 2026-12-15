import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pencil,
  Highlighter,
  ArrowUpRight,
  MoveHorizontal,
  Minus,
  Square,
  Circle,
  Target,
  Type,
  Sparkles,
  Eraser,
  Undo2,
  Redo2,
  Trash2,
  Radio,
  Users,
  PlusSquare,
  Layers,
  Grid,
  Monitor,
  Timer,
} from 'lucide-react';
import { TelestratorStroke, TelestratorTool } from '../types/broadcast';
import { hitTestTelestratorStroke, renderTelestratorStrokes } from '../engine/telestratorRenderer';

type ControllerTool = TelestratorTool | 'eraser';

const COLORS = [
  '#FACC15',
  '#EF4444',
  '#22C55E',
  '#38BDF8',
  '#A855F7',
  '#F97316',
  '#EC4899',
  '#FFFFFF',
];

const WIDTHS = [
  { label: 'S', value: 3 },
  { label: 'M', value: 6 },
  { label: 'L', value: 10 },
  { label: 'XL', value: 16 },
];

const FADE_OPTIONS = [
  { label: 'Stay', ms: 0 },
  { label: '3s', ms: 3000 },
  { label: '5s', ms: 5000 },
  { label: '10s', ms: 10000 },
];

export const TelestratorControllerView: React.FC = () => {
  const [connected, setConnected] = useState(false);
  const [clientCount, setClientCount] = useState(1);
  const [strokes, setStrokes] = useState<TelestratorStroke[]>([]);
  const [canRedo, setCanRedo] = useState(false);
  const [meta, setMeta] = useState<{
    inputExists: boolean;
    overlayActive: boolean;
    previewName: string;
  }>({ inputExists: false, overlayActive: false, previewName: 'Studio Preview' });
  const [backdropFrame, setBackdropFrame] = useState<string | null>(null);
  const [showLiveBackdrop, setShowLiveBackdrop] = useState(true);

  const [tool, setTool] = useState<ControllerTool>('pen');
  const [color, setColor] = useState<string>('#FACC15');
  const [width, setWidth] = useState<number>(6);
  const [glow, setGlow] = useState<boolean>(true);
  const [fadeMs, setFadeMs] = useState<number>(0);
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string } | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<TelestratorStroke[]>([]);
  const activeStrokeRef = useRef<TelestratorStroke | null>(null);
  const drawingRef = useRef(false);
  const lastEmitRef = useRef(0);

  strokesRef.current = strokes;

  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    let reconnectTimer: number | null = null;
    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/telestrator?role=client`);
      wsRef.current = ws;
      ws.onopen = () => setConnected(true);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as {
            type?: string;
            strokes?: TelestratorStroke[];
            canRedo?: boolean;
            clientCount?: number;
            meta?: { inputExists: boolean; overlayActive: boolean; previewName: string };
            frame?: string | null;
          };
          if (msg.type === 'init' || msg.type === 'state') {
            if (Array.isArray(msg.strokes)) {
              setStrokes(msg.strokes);
            }
            if (typeof msg.canRedo === 'boolean') setCanRedo(msg.canRedo);
            if (typeof msg.clientCount === 'number') setClientCount(msg.clientCount);
            if (msg.meta) setMeta(msg.meta);
            if (msg.type === 'init' && typeof msg.frame === 'string') {
              setBackdropFrame(msg.frame);
            }
          } else if (msg.type === 'frame') {
            if (typeof msg.frame === 'string') {
              setBackdropFrame(msg.frame);
            }
            if (msg.meta) {
              setMeta(msg.meta);
            }
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        setConnected(false);
        if (!disposed) reconnectTimer = window.setTimeout(connect, 2000);
      };
      ws.onerror = () => ws.close();
    };
    connect();
    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  // Live 30fps canvas draw loop so auto-fade & laser animations render smoothly
  useEffect(() => {
    let rafId = 0;
    const render = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          const list = activeStrokeRef.current
            ? [
                ...strokesRef.current.filter((s) => s.id !== activeStrokeRef.current?.id),
                activeStrokeRef.current,
              ]
            : strokesRef.current;
          renderTelestratorStrokes(ctx, canvas.width, canvas.height, list, Date.now());
        }
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const getNormPos = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (textDraft) return;
    const pt = getNormPos(e);
    if (tool === 'text') {
      setTextDraft({ x: pt.x, y: pt.y, value: '' });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;

    if (tool === 'eraser') {
      const hitId = hitTestTelestratorStroke(strokesRef.current, pt.x, pt.y);
      if (hitId) {
        setStrokes((prev) => prev.filter((s) => s.id !== hitId));
        sendWs({ type: 'stroke:delete', id: hitId });
      }
      return;
    }

    const stroke: TelestratorStroke = {
      id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      color,
      width,
      tool,
      glow,
      createdAt: Date.now(),
      fadeAfterMs: tool === 'laser' ? 1800 : fadeMs > 0 ? fadeMs : undefined,
      points: [pt],
    };
    activeStrokeRef.current = stroke;
    setStrokes((prev) => [...prev, stroke]);
    sendWs({ type: 'stroke:upsert', stroke });
    lastEmitRef.current = performance.now();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawingRef.current) return;
    const pt = getNormPos(e);

    if (tool === 'eraser') {
      const hitId = hitTestTelestratorStroke(strokesRef.current, pt.x, pt.y);
      if (hitId) {
        setStrokes((prev) => prev.filter((s) => s.id !== hitId));
        sendWs({ type: 'stroke:delete', id: hitId });
      }
      return;
    }

    const cur = activeStrokeRef.current;
    if (!cur) return;
    const isShape =
      cur.tool === 'line' ||
      cur.tool === 'arrow' ||
      cur.tool === 'double_arrow' ||
      cur.tool === 'rect' ||
      cur.tool === 'circle' ||
      cur.tool === 'spotlight';

    const updated: TelestratorStroke = {
      ...cur,
      points: isShape ? [cur.points[0], pt] : [...cur.points, pt],
    };
    activeStrokeRef.current = updated;

    const now = performance.now();
    if (now - lastEmitRef.current >= 40) {
      lastEmitRef.current = now;
      sendWs({ type: 'stroke:upsert', stroke: updated });
    }
  };

  const finishStroke = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const cur = activeStrokeRef.current;
    if (cur) {
      setStrokes((prev) => [...prev.filter((s) => s.id !== cur.id), cur]);
      sendWs({ type: 'stroke:upsert', stroke: cur });
      activeStrokeRef.current = null;
    }
  };

  const commitTextCallout = () => {
    if (!textDraft) return;
    const clean = textDraft.value.trim();
    if (clean) {
      const stroke: TelestratorStroke = {
        id: `txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        color,
        width,
        tool: 'text',
        text: clean.slice(0, 120),
        glow,
        createdAt: Date.now(),
        fadeAfterMs: fadeMs > 0 ? fadeMs : undefined,
        points: [{ x: textDraft.x, y: textDraft.y }],
      };
      setStrokes((prev) => [...prev, stroke]);
      sendWs({ type: 'stroke:upsert', stroke });
    }
    setTextDraft(null);
  };

  const TOOL_ITEMS: { id: ControllerTool; label: string; icon: React.ReactNode }[] = [
    { id: 'pen', label: 'Pen', icon: <Pencil className="w-3.5 h-3.5" /> },
    { id: 'highlighter', label: 'Highlight', icon: <Highlighter className="w-3.5 h-3.5" /> },
    { id: 'arrow', label: 'Arrow', icon: <ArrowUpRight className="w-3.5 h-3.5" /> },
    { id: 'double_arrow', label: '2-Way', icon: <MoveHorizontal className="w-3.5 h-3.5" /> },
    { id: 'line', label: 'Line', icon: <Minus className="w-3.5 h-3.5" /> },
    { id: 'rect', label: 'Box', icon: <Square className="w-3.5 h-3.5" /> },
    { id: 'circle', label: 'Circle', icon: <Circle className="w-3.5 h-3.5" /> },
    { id: 'spotlight', label: 'Spotlight', icon: <Target className="w-3.5 h-3.5" /> },
    { id: 'text', label: 'Text', icon: <Type className="w-3.5 h-3.5" /> },
    { id: 'laser', label: 'Laser', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'eraser', label: 'Eraser', icon: <Eraser className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="w-screen h-screen overflow-hidden bg-[#06090F] text-zinc-100 flex flex-col select-none">
      {/* Header Bar */}
      <header className="shrink-0 px-3 py-2 bg-[#0D131F] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-md bg-gradient-to-b from-sky-400 to-blue-700 flex items-center justify-center text-white font-bold text-sm">
            s
          </span>
          <div>
            <div className="text-sm font-bold text-white leading-none">
              Telestrator Browser Controller
            </div>
            <div className="text-[11px] text-zinc-400 mt-0.5 flex items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <Radio className={`w-3 h-3 ${connected ? 'text-emerald-400' : 'text-amber-400'}`} />
                {connected ? 'Live Sync Connected' : 'Reconnecting...'}
              </span>
              <span className="inline-flex items-center gap-1">
                <Users className="w-3 h-3 text-sky-400" />
                {clientCount} online
              </span>
              <span className="hidden sm:inline text-zinc-500">· {meta.previewName}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setShowLiveBackdrop((v) => !v)}
            className={`px-2.5 py-1 rounded-md border flex items-center gap-1 ${
              showLiveBackdrop
                ? 'bg-sky-600/30 border-sky-400/50 text-sky-200'
                : 'bg-zinc-900 border-white/10 text-zinc-300'
            }`}
          >
            {showLiveBackdrop ? <Monitor className="w-3.5 h-3.5" /> : <Grid className="w-3.5 h-3.5" />}
            <span>{showLiveBackdrop ? 'Live Feed' : 'Grid Only'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sendWs({ type: 'studio:action', action: 'add-as-input' });
              flashNotice('Requested Telestrator Input in Studio');
            }}
            className="px-2.5 py-1 rounded-md border border-blue-400/50 bg-blue-600/80 hover:bg-blue-500 text-white flex items-center gap-1"
          >
            <PlusSquare className="w-3.5 h-3.5" />
            <span>{meta.inputExists ? 'Focus Studio Input' : 'Add as Studio Input'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sendWs({ type: 'studio:action', action: 'toggle-overlay' });
              flashNotice(meta.overlayActive ? 'Hiding Live Overlay' : 'Sending Live Overlay ON AIR');
            }}
            className={`px-2.5 py-1 rounded-md border flex items-center gap-1 ${
              meta.overlayActive
                ? 'bg-emerald-600 border-emerald-400 text-white'
                : 'bg-zinc-900 hover:bg-zinc-800 border-white/15 text-zinc-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{meta.overlayActive ? 'Overlay LIVE' : 'Send Overlay'}</span>
          </button>
        </div>
      </header>

      {/* Main Responsive 16:9 Drawing Stage */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-2 sm:p-4 overflow-hidden">
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className={`relative w-full max-w-[1280px] aspect-video max-h-full rounded-lg overflow-hidden border border-white/15 bg-[#090D16] shadow-2xl touch-none ${
            tool === 'eraser' ? 'cursor-cell' : tool === 'text' ? 'cursor-text' : 'cursor-crosshair'
          }`}
        >
          {/* Optional Live Studio Preview Frame */}
          {showLiveBackdrop && backdropFrame ? (
            <img
              src={backdropFrame}
              alt="Live Studio Feed"
              draggable={false}
              className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none"
            />
          ) : (
            <div
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(148,163,184,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.12) 1px, transparent 1px)',
                backgroundSize: '6.25% 11.11%',
              }}
              className="absolute inset-0 pointer-events-none"
            />
          )}

          <canvas
            ref={canvasRef}
            width={1280}
            height={720}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />

          {/* Inline Text Callout Input */}
          {textDraft && (
            <div
              style={{
                left: `${Math.min(72, Math.max(4, textDraft.x * 100))}%`,
                top: `${Math.min(82, Math.max(8, textDraft.y * 100))}%`,
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute z-30 flex items-center gap-1 p-1 rounded-md bg-zinc-950/95 border border-sky-400/70 shadow-xl"
            >
              <input
                type="text"
                autoFocus
                maxLength={120}
                value={textDraft.value}
                onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitTextCallout();
                  if (e.key === 'Escape') setTextDraft(null);
                }}
                placeholder="Type callout..."
                className="w-44 px-2 py-1 text-xs bg-zinc-900 text-white rounded focus:outline-none"
              />
              <button
                type="button"
                onClick={commitTextCallout}
                className="px-2 py-1 text-xs rounded bg-blue-600 text-white"
              >
                Place
              </button>
            </div>
          )}

          {statusNotice && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-md bg-zinc-950/90 border border-sky-400/50 text-xs text-sky-200 pointer-events-none">
              {statusNotice}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Broadcast Telestrator Dock */}
      <footer className="shrink-0 px-3 py-2 bg-[#0D131F] border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
        {/* Drawing Tools */}
        <div className="flex flex-wrap items-center gap-1">
          {TOOL_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTool(item.id)}
              title={item.label}
              className={`px-2 py-1.5 rounded-md border text-[11px] flex items-center gap-1 transition-colors ${
                tool === item.id
                  ? 'bg-blue-600 text-white border-sky-400/70 shadow'
                  : 'bg-zinc-900 text-zinc-300 border-white/10 hover:text-white hover:bg-zinc-800'
              }`}
            >
              {item.icon}
              <span className="hidden md:inline">{item.label}</span>
            </button>
          ))}
        </div>

        {/* Colors, Widths, Glow, Auto-Fade */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            {COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setColor(hex)}
                style={{ backgroundColor: hex }}
                className={`w-5 h-5 rounded-sm transition-transform ${
                  color.toLowerCase() === hex.toLowerCase()
                    ? 'ring-2 ring-white scale-110'
                    : 'ring-1 ring-white/25 hover:scale-105'
                }`}
                aria-label={`Color ${hex}`}
              />
            ))}
            <label className="w-5 h-5 rounded-sm border border-white/25 overflow-hidden cursor-pointer">
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-7 h-7 -m-1 cursor-pointer border-0 bg-transparent"
              />
            </label>
          </div>

          <div className="flex items-center gap-0.5 bg-zinc-950 p-0.5 rounded-md border border-white/10">
            {WIDTHS.map((w) => (
              <button
                key={w.label}
                type="button"
                onClick={() => setWidth(w.value)}
                className={`px-1.5 py-0.5 text-[10.5px] rounded ${
                  width === w.value ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setGlow((g) => !g)}
            className={`px-2 py-1 text-[11px] rounded-md border ${
              glow
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                : 'bg-zinc-900 border-white/10 text-zinc-400'
            }`}
          >
            Glow
          </button>

          <div className="flex items-center gap-1 bg-zinc-950 px-1.5 py-0.5 rounded-md border border-white/10 text-[10.5px]">
            <Timer className="w-3 h-3 text-zinc-400" />
            {FADE_OPTIONS.map((f) => (
              <button
                key={f.label}
                type="button"
                onClick={() => setFadeMs(f.ms)}
                className={`px-1.5 py-0.5 rounded ${
                  fadeMs === f.ms ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Undo / Redo / Clear */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => sendWs({ type: 'undo' })}
            disabled={strokes.length === 0}
            className="px-2 py-1.5 rounded-md border border-white/10 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 disabled:opacity-40 flex items-center gap-1 text-xs"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            onClick={() => sendWs({ type: 'redo' })}
            disabled={!canRedo}
            className="px-2 py-1.5 rounded-md border border-white/10 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 disabled:opacity-40 flex items-center gap-1 text-xs"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span>Redo</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setStrokes([]);
              sendWs({ type: 'clear' });
            }}
            className="px-2.5 py-1.5 rounded-md border border-rose-500/50 bg-rose-950/80 hover:bg-rose-700 text-rose-100 flex items-center gap-1 text-xs"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </footer>
    </div>
  );
};
