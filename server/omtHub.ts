import type { Express } from 'express';
import http from 'http';
import os from 'os';
import { WebSocketServer, WebSocket } from 'ws';

export type OmtQualityPreset = 'Low' | 'Medium' | 'High' | 'Best';
export type OmtAudioFormat = 'float32' | 'pcm16' | 'off';

export interface OmtChannelMeta {
  id: 'omt1' | 'omt2';
  name: string;
  source: string;
  width: number;
  height: number;
  fps: number;
  port: number;
  quality: OmtQualityPreset;
  alpha: boolean;
  audioFormat: OmtAudioFormat;
  codec: 'VMX-LAN';
}

export interface OmtHubController {
  wss: WebSocketServer;
  getStatus: () => {
    ok: boolean;
    protocol: string;
    omtHubReady: boolean;
    nativeLibOmtPresent: boolean;
    discoveryPort: number;
    streamPortRange: string;
    receiverCount: number;
    publisherCount: number;
    channels: OmtChannelMeta[];
    lanAddresses: string[];
  };
  handleUpgrade: (request: http.IncomingMessage, socket: import('stream').Duplex, head: Buffer) => void;
  close: () => void;
}

const VALID_QUALITIES = new Set<OmtQualityPreset>(['Low', 'Medium', 'High', 'Best']);
const VALID_AUDIO_FORMATS = new Set<OmtAudioFormat>(['float32', 'pcm16', 'off']);

function getLanIpv4Addresses(): string[] {
  const addrs: string[] = [];
  const nets = os.networkInterfaces();
  for (const ifaces of Object.values(nets)) {
    if (!ifaces) continue;
    for (const info of ifaces) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        addrs.push(info.address);
      }
    }
  }
  return addrs;
}

function sanitizeChannel(raw: Record<string, unknown>, fallbackPort: number): OmtChannelMeta {
  const id: 'omt1' | 'omt2' = raw.id === 'omt2' ? 'omt2' : 'omt1';
  const name =
    typeof raw.name === 'string' && raw.name.trim()
      ? raw.name.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 64)
      : id === 'omt2'
      ? 'Switchboard - OMT 2 (PVW)'
      : 'Switchboard - OMT 1 (PGM)';
  const source =
    typeof raw.source === 'string' && raw.source.trim()
      ? raw.source.trim().slice(0, 32)
      : id === 'omt2'
      ? 'Preview'
      : 'Output';
  const width = Number.isFinite(Number(raw.width))
    ? Math.max(320, Math.min(3840, Math.round(Number(raw.width))))
    : 1920;
  const height = Number.isFinite(Number(raw.height))
    ? Math.max(180, Math.min(2160, Math.round(Number(raw.height))))
    : 1080;
  const fps = Number.isFinite(Number(raw.fps))
    ? Math.max(15, Math.min(60, Math.round(Number(raw.fps))))
    : 30;
  const rawPort = Number(raw.port);
  const port =
    Number.isFinite(rawPort) && rawPort >= 6400 && rawPort <= 6600
      ? Math.round(rawPort)
      : fallbackPort;
  const qualityCandidate = String(raw.quality || 'High') as OmtQualityPreset;
  const quality = VALID_QUALITIES.has(qualityCandidate) ? qualityCandidate : 'High';
  const audioCandidate = String(raw.audioFormat || 'float32') as OmtAudioFormat;
  const audioFormat = VALID_AUDIO_FORMATS.has(audioCandidate) ? audioCandidate : 'float32';

  return {
    id,
    name,
    source,
    width,
    height,
    fps,
    port,
    quality,
    alpha: Boolean(raw.alpha),
    audioFormat,
    codec: 'VMX-LAN',
  };
}

/**
 * Registers Open Media Transport (OMT/1.0) discovery endpoints and the
 * low-latency /ws/omt publisher/receiver hub on the shared HTTP server.
 *
 * Follows OMT port conventions: discovery server port 6399, stream ports 6400-6600.
 * Native libomt/VMX desktop DLLs are detected if configured via env; otherwise
 * browser/LAN receivers consume frames directly via /omt and /ws/omt.
 */
export function registerOmtHub(app: Express): OmtHubController {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });
  const publishers = new Set<WebSocket>();
  const receivers = new Map<WebSocket, 'omt1' | 'omt2'>();
  let activeChannels: OmtChannelMeta[] = [];
  let discoveryPort = 6399;
  const nativeLibOmtPresent = Boolean(process.env.LIBOMT_PATH);

  const safeSend = (ws: WebSocket, payload: Record<string, unknown>) => {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(payload));
      } catch {
        // ignore transient send errors
      }
    }
  };

  const broadcastSources = () => {
    const payload = JSON.stringify({
      type: 'sources',
      protocol: 'OMT/1.0',
      discoveryPort,
      streamPortRange: '6400-6600',
      channels: activeChannels,
    });
    for (const rws of receivers.keys()) {
      if (rws.readyState === WebSocket.OPEN) {
        try {
          rws.send(payload);
        } catch {
          // ignore
        }
      }
    }
  };

  const notifyPublisherStats = () => {
    const payload = JSON.stringify({
      type: 'stats',
      receiverCount: receivers.size,
      channels: activeChannels.length,
    });
    for (const pws of publishers) {
      if (pws.readyState === WebSocket.OPEN) {
        try {
          pws.send(payload);
        } catch {
          // ignore
        }
      }
    }
  };

  // Heartbeat keeps stale LAN receivers cleaned up
  const heartbeat = setInterval(() => {
    for (const sock of wss.clients) {
      const ext = sock as WebSocket & { isOmtAlive?: boolean };
      if (ext.isOmtAlive === false) {
        try {
          sock.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      ext.isOmtAlive = false;
      try {
        sock.ping();
      } catch {
        // ignore
      }
    }
  }, 15000);
  wss.on('close', () => clearInterval(heartbeat));

  const getStatus = () => ({
    ok: true,
    protocol: 'OMT/1.0',
    omtHubReady: true,
    nativeLibOmtPresent,
    discoveryPort,
    streamPortRange: '6400-6600',
    receiverCount: receivers.size,
    publisherCount: publishers.size,
    channels: activeChannels,
    lanAddresses: getLanIpv4Addresses(),
  });

  // Standard HTTP discovery endpoints mirroring OMT discovery server metadata
  app.get('/api/omt/status', (_req, res) => {
    res.json(getStatus());
  });

  app.get('/api/omt/discovery', (_req, res) => {
    const hostList = getLanIpv4Addresses();
    res.json({
      protocol: 'OMT/1.0',
      mdnsService: '_omt._tcp.local.',
      discoveryPort,
      streamPortRange: '6400-6600',
      nativeLibOmtPresent,
      hostAddresses: hostList,
      sources: activeChannels.map((ch) => ({
        ...ch,
        uri: `omt://${hostList[0] || '127.0.0.1'}:${ch.port}/${encodeURIComponent(ch.name)}`,
        wsPath: '/ws/omt?role=receiver',
      })),
    });
  });

  wss.on('connection', (ws: WebSocket, request: http.IncomingMessage) => {
    const ext = ws as WebSocket & { isOmtAlive?: boolean };
    ext.isOmtAlive = true;
    ws.on('pong', () => {
      ext.isOmtAlive = true;
    });

    let role = 'receiver';
    try {
      const parsed = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      role = parsed.searchParams.get('role') === 'publisher' ? 'publisher' : 'receiver';
    } catch {
      role = 'receiver';
    }

    if (role === 'publisher') {
      publishers.add(ws);
      notifyPublisherStats();

      ws.on('message', (data, isBinary) => {
        ext.isOmtAlive = true;
        if (!isBinary) {
          try {
            const msg = JSON.parse(data.toString()) as {
              type?: string;
              discoveryPort?: unknown;
              channels?: unknown;
            };
            if (msg.type === 'manifest' && Array.isArray(msg.channels)) {
              const requestedDisc = Number(msg.discoveryPort);
              if (Number.isFinite(requestedDisc) && requestedDisc >= 1024 && requestedDisc <= 65535) {
                discoveryPort = Math.round(requestedDisc);
              }
              activeChannels = msg.channels
                .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
                .slice(0, 2)
                .map((c, idx) => sanitizeChannel(c, 6400 + idx));
              broadcastSources();
              notifyPublisherStats();
            } else if (msg.type === 'stop') {
              activeChannels = [];
              broadcastSources();
              notifyPublisherStats();
            } else if (msg.type === 'ping') {
              safeSend(ws, { type: 'pong', ts: Date.now() });
            }
          } catch {
            // ignore malformed JSON
          }
          return;
        }

        const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
        if (buf.length <= 1) return;
        const chId: 'omt1' | 'omt2' = buf[0] === 2 ? 'omt2' : 'omt1';

        for (const [rws, subscribed] of receivers.entries()) {
          if (
            subscribed === chId &&
            rws.readyState === WebSocket.OPEN &&
            rws.bufferedAmount < 2 * 1024 * 1024
          ) {
            try {
              rws.send(buf, { binary: true });
            } catch {
              // skip lagging receiver
            }
          }
        }
      });

      ws.on('close', () => {
        publishers.delete(ws);
        if (publishers.size === 0) {
          activeChannels = [];
          broadcastSources();
        }
      });
    } else {
      receivers.set(ws, 'omt1');
      safeSend(ws, {
        type: 'sources',
        protocol: 'OMT/1.0',
        discoveryPort,
        streamPortRange: '6400-6600',
        channels: activeChannels,
      });
      notifyPublisherStats();

      ws.on('message', (data, isBinary) => {
        ext.isOmtAlive = true;
        if (isBinary) return;
        try {
          const msg = JSON.parse(data.toString()) as { type?: string; channelId?: string };
          if (msg.type === 'subscribe') {
            receivers.set(ws, msg.channelId === 'omt2' ? 'omt2' : 'omt1');
          } else if (msg.type === 'ping') {
            safeSend(ws, { type: 'pong', ts: Date.now() });
          }
        } catch {
          // ignore
        }
      });

      ws.on('close', () => {
        receivers.delete(ws);
        notifyPublisherStats();
      });
    }
  });

  return {
    wss,
    getStatus,
    handleUpgrade: (request, socket, head) => {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    },
    close: () => {
      clearInterval(heartbeat);
      for (const client of wss.clients) {
        try {
          client.close(1001, 'Server shutting down');
        } catch {
          // ignore
        }
      }
      wss.close();
    },
  };
}
