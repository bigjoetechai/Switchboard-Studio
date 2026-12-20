import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Network, RefreshCw, Tv, Wifi, WifiOff } from 'lucide-react';

interface OmtChannelDescriptor {
  id: 'omt1' | 'omt2';
  name: string;
  source: string;
  width: number;
  height: number;
  fps: number;
  port: number;
  quality: string;
  alpha: boolean;
  audioFormat: string;
  codec: string;
}

export const OmtReceiverView: React.FC = () => {
  const [connected, setConnected] = useState(false);
  const [channels, setChannels] = useState<OmtChannelDescriptor[]>([]);
  const [selectedId, setSelectedId] = useState<'omt1' | 'omt2'>('omt1');
  const [fps, setFps] = useState(0);
  const [bitrateKbps, setBitrateKbps] = useState(0);
  const [discoveryPort, setDiscoveryPort] = useState(6399);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectedIdRef = useRef<'omt1' | 'omt2'>(selectedId);
  selectedIdRef.current = selectedId;
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let active = true;
    let reconnectTimer: number | null = null;
    let reconnectAttempts = 0;
    let frameCount = 0;
    let bytesCount = 0;
    let lastMetricTs = performance.now();

    const metricTimer = window.setInterval(() => {
      const now = performance.now();
      const dt = now - lastMetricTs;
      if (dt >= 900) {
        setFps(Math.round((frameCount * 1000) / dt));
        setBitrateKbps(Math.round((bytesCount * 8) / dt));
        frameCount = 0;
        bytesCount = 0;
        lastMetricTs = now;
      }
    }, 1000);

    const connect = () => {
      if (!active) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/omt?role=receiver`);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        reconnectAttempts = 0;
        setConnected(true);
        ws.send(JSON.stringify({ type: 'subscribe', channelId: selectedIdRef.current }));
      };

      ws.onmessage = (ev) => {
        if (!active) return;
        if (typeof ev.data === 'string') {
          try {
            const msg = JSON.parse(ev.data) as {
              type?: string;
              discoveryPort?: number;
              channels?: OmtChannelDescriptor[];
            };
            if (msg.type === 'sources' && Array.isArray(msg.channels)) {
              if (typeof msg.discoveryPort === 'number') setDiscoveryPort(msg.discoveryPort);
              setChannels(msg.channels);
              if (
                msg.channels.length > 0 &&
                !msg.channels.some((c) => c.id === selectedIdRef.current)
              ) {
                const first = msg.channels[0].id;
                setSelectedId(first);
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ type: 'subscribe', channelId: first }));
                }
              }
            }
          } catch {
            // ignore
          }
          return;
        }

        const raw = new Uint8Array(ev.data as ArrayBuffer);
        if (raw.byteLength <= 1) return;
        const chId: 'omt1' | 'omt2' = raw[0] === 2 ? 'omt2' : 'omt1';
        if (chId !== selectedIdRef.current) return;

        frameCount += 1;
        bytesCount += raw.byteLength;

        const mime = raw[1] === 0x52 && raw[2] === 0x49 ? 'image/webp' : 'image/jpeg';
        const blob = new Blob([raw.subarray(1)], { type: mime });
        if (typeof createImageBitmap === 'function') {
          createImageBitmap(blob)
            .then((bmp) => {
              const canvas = canvasRef.current;
              if (canvas) {
                const ctx = canvas.getContext('2d');
                if (ctx) {
                  if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
                    canvas.width = bmp.width;
                    canvas.height = bmp.height;
                  }
                  ctx.clearRect(0, 0, canvas.width, canvas.height);
                  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
                }
              }
              bmp.close();
            })
            .catch(() => {});
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setConnected(false);
        setFps(0);
        setBitrateKbps(0);
        const delay = document.hidden
          ? 20000
          : Math.min(30000, 2000 * Math.pow(2, Math.min(4, reconnectAttempts)));
        reconnectAttempts += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      active = false;
      window.clearInterval(metricTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const handleSelectChannel = (id: 'omt1' | 'omt2') => {
    setSelectedId(id);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'subscribe', channelId: id }));
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await containerRef.current?.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // ignore unsupported fullscreen errors
    }
  };

  const activeChannel = channels.find((c) => c.id === selectedId) || null;

  return (
    <div ref={containerRef} className="min-h-screen w-screen bg-[#060912] text-zinc-100 flex flex-col">
      <header className="shrink-0 px-4 py-2.5 bg-[#0C1220] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-md bg-gradient-to-b from-cyan-400 to-blue-700 border border-cyan-300/40 flex items-center justify-center">
            <Network className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="text-sm font-semibold text-white">Switchboard OMT Receiver</div>
            <div className="text-[10.5px] text-zinc-400 font-mono-tabular">
              Open Media Transport · Discovery :{discoveryPort} · Stream 6400-6600
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {channels.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => handleSelectChannel(ch.id)}
              className={`px-2.5 py-1 text-xs rounded border transition-colors ${
                selectedId === ch.id
                  ? 'bg-cyan-600/85 text-white border-cyan-300/60'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border-white/10'
              }`}
            >
              {ch.name}
            </button>
          ))}

          <span
            className={`px-2 py-1 rounded text-[10.5px] font-mono-tabular border flex items-center gap-1.5 ${
              connected && fps > 0
                ? 'bg-emerald-950/60 border-emerald-500/45 text-emerald-300'
                : connected
                ? 'bg-amber-950/60 border-amber-500/45 text-amber-300'
                : 'bg-rose-950/60 border-rose-500/45 text-rose-300'
            }`}
          >
            {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            <span>
              {connected && fps > 0
                ? `${fps} FPS · ${bitrateKbps} kbps`
                : connected
                ? 'Waiting for OMT feed...'
                : 'Reconnecting...'}
            </span>
          </span>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 rounded border bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-white/12 transition-colors"
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 flex items-center justify-center p-4 bg-black">
        <div className="relative w-full max-w-6xl aspect-video bg-[#0A0F1A] rounded-xl overflow-hidden border border-white/10 flex items-center justify-center">
          <canvas
            ref={canvasRef}
            className={`w-full h-full object-contain ${fps > 0 ? 'opacity-100' : 'opacity-0'}`}
          />
          {fps === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center px-6">
              {connected ? (
                <Tv className="w-10 h-10 text-cyan-400/80" />
              ) : (
                <RefreshCw className="w-9 h-9 text-zinc-500 animate-spin" />
              )}
              <div className="text-sm font-semibold text-white">
                {activeChannel ? `Connecting to ${activeChannel.name}` : 'No active OMT channels'}
              </div>
              <p className="text-xs text-zinc-400 max-w-md">
                Enable <strong className="text-zinc-200">OMT (Open Media Transport)</strong> inside{' '}
                <strong className="text-zinc-200">Settings → Outputs / NDI / SRT / OMT</strong> to start broadcasting.
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
