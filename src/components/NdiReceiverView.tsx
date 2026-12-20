import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Radio, RefreshCw, Tv, Wifi, WifiOff } from 'lucide-react';

interface NdiChannelDescriptor {
  id: 'output1' | 'output2';
  name: string;
  source: string;
  width: number;
  height: number;
  fps: number;
}

export const NdiReceiverView: React.FC = () => {
  const [connected, setConnected] = useState(false);
  const [channels, setChannels] = useState<NdiChannelDescriptor[]>([]);
  const [selectedId, setSelectedId] = useState<'output1' | 'output2'>('output1');
  const [fps, setFps] = useState(0);
  const [bitrateKbps, setBitrateKbps] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectedIdRef = useRef<'output1' | 'output2'>(selectedId);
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
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/ndi?role=receiver`);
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
              channels?: NdiChannelDescriptor[];
            };
            if (msg.type === 'sources' && Array.isArray(msg.channels)) {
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
        const chId: 'output1' | 'output2' = raw[0] === 2 ? 'output2' : 'output1';
        if (chId !== selectedIdRef.current) return;

        frameCount += 1;
        bytesCount += raw.byteLength;

        const blob = new Blob([raw.subarray(1)], { type: 'image/jpeg' });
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

      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          // ignore
        }
      };
    };

    connect();

    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);

    return () => {
      active = false;
      window.clearInterval(metricTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      document.removeEventListener('fullscreenchange', onFsChange);
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
    };
  }, []);

  const handleSelectChannel = (id: 'output1' | 'output2') => {
    setSelectedId(id);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'subscribe', channelId: id }));
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement && containerRef.current) {
      containerRef.current.requestFullscreen().catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  };

  const activeChannel = channels.find((c) => c.id === selectedId);

  return (
    <div
      ref={containerRef}
      className="w-screen h-screen bg-black text-zinc-100 flex flex-col overflow-hidden select-none"
    >
      {/* Top NDI Receiver Toolbar */}
      <header className="shrink-0 flex items-center justify-between gap-3 px-4 py-2 bg-studio-card border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-7 h-7 rounded-md bg-gradient-to-b from-studio-pri-hi via-studio-pri to-studio-sec flex items-center justify-center text-white shrink-0">
            <Tv className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-white leading-tight truncate">
              Switchboard NDI Receiver
            </h1>
            <p className="text-[11px] text-zinc-400 truncate">
              {activeChannel
                ? `${activeChannel.name} · ${activeChannel.source}`
                : 'Listening for active Switchboard NDI broadcast feeds'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {channels.length > 0 && (
            <div className="flex items-center gap-1 bg-zinc-950 p-0.5 rounded-md border border-white/10">
              {channels.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleSelectChannel(ch.id)}
                  className={`px-2.5 py-1 text-xs rounded transition-all whitespace-nowrap ${
                    selectedId === ch.id
                      ? 'bg-studio-sec text-white border border-studio-pri/60'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {ch.name}
                </button>
              ))}
            </div>
          )}

          <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded bg-zinc-950 border border-white/10 text-[11px] font-mono-tabular text-zinc-300">
            <span className={connected ? 'text-emerald-400 flex items-center gap-1' : 'text-rose-400 flex items-center gap-1'}>
              {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {connected ? (channels.length > 0 ? 'LIVE' : 'STANDBY') : 'OFFLINE'}
            </span>
            {activeChannel && (
              <>
                <span className="text-zinc-700">|</span>
                <span>{fps} FPS</span>
                <span className="text-zinc-700">|</span>
                <span className="text-studio-pri-hi">{bitrateKbps} kbps</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={toggleFullscreen}
            title="Toggle Fullscreen"
            className="p-1.5 rounded bg-zinc-900 hover:bg-studio-sec border border-white/10 text-zinc-200 hover:text-white transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Live NDI Video Stage */}
      <main className="flex-1 min-h-0 flex items-center justify-center bg-black relative p-2">
        {channels.length === 0 ? (
          <div className="text-center max-w-md space-y-3 px-6">
            <div className="w-12 h-12 rounded-xl bg-studio-card border border-white/10 mx-auto flex items-center justify-center text-studio-pri-hi">
              {connected ? <Radio className="w-6 h-6" /> : <RefreshCw className="w-6 h-6 animate-spin" />}
            </div>
            <h2 className="text-base font-semibold text-white">
              {connected ? 'Waiting for Studio NDI Feed' : 'Connecting to Switchboard Studio...'}
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Toggle the <strong className="text-zinc-200">NDI</strong> button on the bottom panel of
              Switchboard Studio (or enable NDI Output in Settings → Outputs / NDI / SRT) to start
              receiving low-latency video here.
            </p>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            width={960}
            height={540}
            className="max-w-full max-h-full w-auto h-auto aspect-video rounded-[6px] border border-white/10 bg-black shadow-2xl"
          />
        )}
      </main>
    </div>
  );
};
