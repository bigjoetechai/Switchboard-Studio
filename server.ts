import express from 'express';
import http from 'http';
import net from 'net';
import path from 'path';
import { spawn, ChildProcess } from 'child_process';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MAX_ACTIVE_RELAYS = 3;
let activeRelays = 0;

function isDisallowedHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !lower ||
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower === '0.0.0.0' ||
    lower === '::1'
  ) {
    return true;
  }

  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map((n) => parseInt(n, 10));
    if (parts.length !== 4 || parts.some(Number.isNaN)) return true;
    const [a, b] = parts;
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
  } else if (ipVersion === 6) {
    if (
      lower === '::1' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.') ||
      lower.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
  }
  return false;
}

function buildValidatedRtmpTarget(rtmpUrl: unknown, streamKey: unknown): { target?: string; error?: string } {
  if (typeof rtmpUrl !== 'string' || typeof streamKey !== 'string') {
    return { error: 'Missing RTMP server URL or stream key.' };
  }
  const trimmedUrl = rtmpUrl.trim();
  const trimmedKey = streamKey.trim();

  if (
    !trimmedKey ||
    trimmedKey.length > 256 ||
    /[\s\r\n\0]/.test(trimmedKey) ||
    trimmedKey === 'xxxx-xxxx-xxxx-xxxx' ||
    trimmedKey === 'stream-vertical-xxxx'
  ) {
    return { error: 'Enter a valid stream key in Stream Settings before going live.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmedUrl);
  } catch {
    return { error: 'Invalid RTMP server URL format.' };
  }

  if (parsed.protocol !== 'rtmp:' && parsed.protocol !== 'rtmps:') {
    return { error: 'Only rtmp:// or rtmps:// server URLs are supported by the relay.' };
  }

  if (isDisallowedHost(parsed.hostname)) {
    return { error: 'Target RTMP host is not permitted.' };
  }

  const base = trimmedUrl.replace(/\/+$/, '');
  return { target: `${base}/${trimmedKey}` };
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRelays, maxRelays: MAX_ACTIVE_RELAYS });
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });

  server.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (reqUrl.pathname === '/ws/rtmp') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
        return;
      }
    } catch {
      // Ignore malformed upgrade URL
    }
    // Leave other upgrade paths (if any) alone or destroy unknown sockets cleanly
  });

  wss.on('connection', (ws: WebSocket) => {
    let ffmpegProc: ChildProcess | null = null;
    let counted = false;

    const cleanup = () => {
      if (ffmpegProc) {
        try {
          ffmpegProc.stdin?.end();
          ffmpegProc.kill('SIGTERM');
        } catch {
          // ignore
        }
        ffmpegProc = null;
      }
      if (counted) {
        counted = false;
        activeRelays = Math.max(0, activeRelays - 1);
      }
    };

    const sendStatus = (state: 'connecting' | 'live' | 'error' | 'stopped', message: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'status', state, message }));
      }
    };

    ws.on('message', (data, isBinary) => {
      if (!isBinary) {
        try {
          const msg = JSON.parse(data.toString()) as {
            type?: string;
            rtmpUrl?: unknown;
            streamKey?: unknown;
            bitrateKbps?: unknown;
            fps?: unknown;
          };

          if (msg.type === 'stop') {
            cleanup();
            sendStatus('stopped', 'Stream stopped');
            return;
          }

          if (msg.type === 'start') {
            if (ffmpegProc) {
              cleanup();
            }
            if (activeRelays >= MAX_ACTIVE_RELAYS) {
              sendStatus('error', 'Maximum concurrent relay streams reached.');
              ws.close(1008, 'Max relays reached');
              return;
            }

            const { target, error } = buildValidatedRtmpTarget(msg.rtmpUrl, msg.streamKey);
            if (!target) {
              sendStatus('error', error || 'Invalid RTMP configuration.');
              ws.close(1008, 'Invalid RTMP config');
              return;
            }
            const secretKey = String(msg.streamKey).trim();

            const rawBitrate = Number(msg.bitrateKbps);
            const bitrateKbps = Number.isFinite(rawBitrate)
              ? Math.max(500, Math.min(15000, Math.round(rawBitrate)))
              : 4500;
            const rawFps = Number(msg.fps);
            const fps = Number.isFinite(rawFps) ? Math.max(24, Math.min(60, Math.round(rawFps))) : 30;
            const gop = fps * 2;

            activeRelays++;
            counted = true;
            sendStatus('connecting', 'Starting FFmpeg RTMP relay...');

            const args = [
              '-loglevel',
              'error',
              '-fflags',
              '+genpts',
              '-i',
              'pipe:0',
              '-c:v',
              'libx264',
              '-preset',
              'veryfast',
              '-tune',
              'zerolatency',
              '-b:v',
              `${bitrateKbps}k`,
              '-maxrate',
              `${bitrateKbps}k`,
              '-bufsize',
              `${bitrateKbps * 2}k`,
              '-pix_fmt',
              'yuv420p',
              '-g',
              String(gop),
              '-c:a',
              'aac',
              '-b:a',
              '128k',
              '-ar',
              '44100',
              '-f',
              'flv',
              target,
            ];

            ffmpegProc = spawn('ffmpeg', args, {
              shell: false,
              stdio: ['pipe', 'ignore', 'pipe'],
            });

            ffmpegProc.stdin?.on('error', () => {
              // Prevent unhandled EPIPE crash if FFmpeg closes while chunks are arriving
            });

            let liveNotified = false;
            let stderrTail = '';

            ffmpegProc.stderr?.on('data', (chunk: Buffer) => {
              stderrTail = (stderrTail + chunk.toString()).slice(-500);
            });

            ffmpegProc.on('spawn', () => {
              if (!liveNotified) {
                liveNotified = true;
                sendStatus('live', 'RTMP relay active');
              }
            });

            ffmpegProc.on('error', () => {
              sendStatus('error', 'Failed to launch FFmpeg RTMP relay.');
              cleanup();
              if (ws.readyState === WebSocket.OPEN) ws.close();
            });

            ffmpegProc.on('close', (code) => {
              if (code && code !== 0) {
                const rawDetail = stderrTail.trim().split('\n').pop() || `Relay exited (${code})`;
                const redacted = secretKey ? rawDetail.split(secretKey).join('***') : rawDetail;
                sendStatus('error', `RTMP endpoint rejected stream: ${redacted.slice(0, 120)}`);
              } else {
                sendStatus('stopped', 'RTMP relay closed');
              }
              cleanup();
              if (ws.readyState === WebSocket.OPEN) ws.close();
            });
          }
        } catch {
          sendStatus('error', 'Malformed relay command.');
        }
        return;
      }

      if (ffmpegProc && ffmpegProc.stdin && ffmpegProc.stdin.writable) {
        try {
          const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
          ffmpegProc.stdin.write(buf);
        } catch {
          // ignore write after close
        }
      }
    });

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Switchboard studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
