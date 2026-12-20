import { StreamConnectionState } from '../types/broadcast';

export type OutputSourceChoice = 'Output' | 'Preview' | 'MultiView';

export interface NdiOutputConfig {
  ndiEnabled: boolean;
  output1Enabled: boolean;
  output2Enabled: boolean;
  output1Source: OutputSourceChoice;
  output2Source: OutputSourceChoice;
  output1Name: string;
  output2Name: string;
  srtEnabled: boolean;
  srtMode: 'listener' | 'caller';
  srtHost: string;
  srtPort: number;
  srtLatencyMs: number;
  srtBitrateKbps: number;
  fps: number;
  width: number;
  height: number;
}

export interface NdiSrtRuntimeStatus {
  ndiState: StreamConnectionState;
  ndiMessage: string;
  receiverCount: number;
  ndiBitrateKbps: number;
  srtState: StreamConnectionState;
  srtMessage: string;
  srtUrl: string;
  srtBitrateKbps: number;
  srtSupported: boolean;
  activeNdiChannels: string[];
  lanAddresses: string[];
  uptimeSeconds: number;
}

export const INITIAL_NDI_SRT_STATUS: NdiSrtRuntimeStatus = {
  ndiState: 'idle',
  ndiMessage: 'Standby',
  receiverCount: 0,
  ndiBitrateKbps: 0,
  srtState: 'idle',
  srtMessage: 'Standby',
  srtUrl: '',
  srtBitrateKbps: 0,
  srtSupported: true,
  activeNdiChannels: [],
  lanAddresses: [],
  uptimeSeconds: 0,
};

function selectRecorderMime(): string {
  const candidates = [
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=h264,opus',
    'video/webm;codecs=vp9,opus',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function getWsOrigin(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}`;
}

export class NdiSrtOutputEngine {
  private status: NdiSrtRuntimeStatus = { ...INITIAL_NDI_SRT_STATUS };
  private onStatus: (next: NdiSrtRuntimeStatus) => void;

  private ndiWs: WebSocket | null = null;
  private ndiTimer: number | null = null;
  private ndiEncodingBusy = false;
  private ndiBytesWindow = 0;
  private ndiLastBitrateTs = 0;

  private srtWs: WebSocket | null = null;
  private srtRecorder: MediaRecorder | null = null;
  private srtCaptureStream: MediaStream | null = null;
  private srtBytesWindow = 0;
  private srtLastBitrateTs = 0;

  private uptimeTimer: number | null = null;
  private startedAtMs: number | null = null;
  private config: NdiOutputConfig | null = null;

  private out1Scratch: HTMLCanvasElement | null = null;
  private out2Scratch: HTMLCanvasElement | null = null;
  private getSourceCanvas: (source: OutputSourceChoice) => HTMLCanvasElement | null;
  private getAudioStream: () => MediaStream | null;

  constructor(
    getSourceCanvas: (source: OutputSourceChoice) => HTMLCanvasElement | null,
    getAudioStream: () => MediaStream | null,
    onStatus: (next: NdiSrtRuntimeStatus) => void
  ) {
    this.getSourceCanvas = getSourceCanvas;
    this.getAudioStream = getAudioStream;
    this.onStatus = onStatus;
  }

  private emit(patch: Partial<NdiSrtRuntimeStatus>) {
    this.status = { ...this.status, ...patch };
    this.onStatus(this.status);
  }

  public async fetchServerCapabilities() {
    try {
      const res = await fetch('/api/outputs/status');
      if (!res.ok) return;
      const data = (await res.json()) as {
        srtSupported?: boolean;
        lanAddresses?: string[];
        receiverCount?: number;
      };
      this.emit({
        srtSupported: data.srtSupported !== false,
        lanAddresses: Array.isArray(data.lanAddresses) ? data.lanAddresses : [],
        receiverCount:
          typeof data.receiverCount === 'number' ? data.receiverCount : this.status.receiverCount,
      });
    } catch {
      // ignore transient offline
    }
  }

  public sync(nextConfig: NdiOutputConfig) {
    const prev = this.config;
    this.config = nextConfig;

    const shouldRunNdi =
      nextConfig.ndiEnabled && (nextConfig.output1Enabled || nextConfig.output2Enabled);
    const shouldRunSrt = nextConfig.srtEnabled;

    if (shouldRunNdi) {
      if (!this.ndiWs || this.ndiWs.readyState === WebSocket.CLOSED || this.ndiWs.readyState === WebSocket.CLOSING) {
        this.startNdi(nextConfig);
      } else {
        this.sendNdiManifest(nextConfig);
      }
    } else {
      this.stopNdi();
    }

    const srtConfigChanged =
      !prev ||
      prev.srtEnabled !== nextConfig.srtEnabled ||
      prev.srtMode !== nextConfig.srtMode ||
      prev.srtHost !== nextConfig.srtHost ||
      prev.srtPort !== nextConfig.srtPort ||
      prev.srtLatencyMs !== nextConfig.srtLatencyMs ||
      prev.srtBitrateKbps !== nextConfig.srtBitrateKbps ||
      prev.output1Source !== nextConfig.output1Source;

    if (shouldRunSrt) {
      if (
        !this.srtWs ||
        this.srtWs.readyState === WebSocket.CLOSED ||
        this.srtWs.readyState === WebSocket.CLOSING ||
        srtConfigChanged
      ) {
        this.startSrt(nextConfig);
      }
    } else {
      this.stopSrt();
    }

    if (shouldRunNdi || shouldRunSrt) {
      if (!this.startedAtMs) {
        this.startedAtMs = Date.now();
      }
      if (this.uptimeTimer === null) {
        this.uptimeTimer = window.setInterval(() => {
          if (this.startedAtMs) {
            this.emit({
              uptimeSeconds: Math.floor((Date.now() - this.startedAtMs) / 1000),
            });
          }
        }, 1000);
      }
    } else {
      this.startedAtMs = null;
      if (this.uptimeTimer !== null) {
        window.clearInterval(this.uptimeTimer);
        this.uptimeTimer = null;
      }
      this.emit({ uptimeSeconds: 0 });
    }
  }

  private buildManifest(cfg: NdiOutputConfig) {
    const channels: Array<{
      id: 'output1' | 'output2';
      name: string;
      source: OutputSourceChoice;
      width: number;
      height: number;
      fps: number;
    }> = [];

    if (cfg.output1Enabled) {
      channels.push({
        id: 'output1',
        name: cfg.output1Name || `Switchboard - Output 1 (${cfg.output1Source})`,
        source: cfg.output1Source,
        width: cfg.width,
        height: cfg.height,
        fps: cfg.fps,
      });
    }
    if (cfg.output2Enabled) {
      channels.push({
        id: 'output2',
        name: cfg.output2Name || `Switchboard - Output 2 (${cfg.output2Source})`,
        source: cfg.output2Source,
        width: cfg.width,
        height: cfg.height,
        fps: cfg.fps,
      });
    }
    return channels;
  }

  private sendNdiManifest(cfg: NdiOutputConfig) {
    const channels = this.buildManifest(cfg);
    if (this.ndiWs && this.ndiWs.readyState === WebSocket.OPEN) {
      this.ndiWs.send(JSON.stringify({ type: 'manifest', channels }));
    }
    this.emit({
      activeNdiChannels: channels.map((c) => c.name),
    });
  }

  private startNdi(cfg: NdiOutputConfig) {
    this.stopNdi();
    void this.fetchServerCapabilities();
    this.emit({
      ndiState: 'connecting',
      ndiMessage: 'Connecting to NDI hub...',
      ndiBitrateKbps: 0,
    });

    const ws = new WebSocket(`${getWsOrigin()}/ws/ndi?role=publisher`);
    ws.binaryType = 'arraybuffer';
    this.ndiWs = ws;

    ws.onopen = () => {
      if (this.ndiWs !== ws || !this.config) return;
      this.sendNdiManifest(this.config);
      this.emit({
        ndiState: 'live',
        ndiMessage: 'NDI broadcast active',
      });
      this.startNdiFramePump();
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      try {
        const msg = JSON.parse(ev.data) as {
          type?: string;
          receiverCount?: number;
          message?: string;
        };
        if (msg.type === 'stats' && typeof msg.receiverCount === 'number') {
          this.emit({ receiverCount: msg.receiverCount });
        } else if (msg.type === 'error' && msg.message) {
          this.emit({ ndiState: 'error', ndiMessage: msg.message });
        }
      } catch {
        // ignore
      }
    };

    ws.onerror = () => {
      if (this.ndiWs === ws) {
        this.emit({ ndiState: 'error', ndiMessage: 'NDI hub connection error' });
      }
    };

    ws.onclose = () => {
      if (this.ndiWs === ws) {
        this.ndiWs = null;
        this.stopNdiFramePump();
        this.emit({
          ndiState: 'idle',
          ndiMessage: 'Standby',
          ndiBitrateKbps: 0,
          activeNdiChannels: [],
        });
      }
    };
  }

  private startNdiFramePump() {
    this.stopNdiFramePump();
    this.ndiBytesWindow = 0;
    this.ndiLastBitrateTs = performance.now();

    const encodeAndSend = (
      channelIndex: 1 | 2,
      source: OutputSourceChoice,
      scratch: HTMLCanvasElement
    ): Promise<void> => {
      return new Promise((resolve) => {
        const ws = this.ndiWs;
        if (!ws || ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > 2 * 1024 * 1024) {
          resolve();
          return;
        }
        const srcCanvas = this.getSourceCanvas(source);
        if (!srcCanvas || srcCanvas.width <= 0 || srcCanvas.height <= 0) {
          resolve();
          return;
        }
        const sctx = scratch.getContext('2d');
        if (!sctx) {
          resolve();
          return;
        }
        sctx.drawImage(srcCanvas, 0, 0, scratch.width, scratch.height);
        scratch.toBlob(
          (blob) => {
            if (!blob || !this.ndiWs || this.ndiWs.readyState !== WebSocket.OPEN) {
              resolve();
              return;
            }
            blob
              .arrayBuffer()
              .then((buf) => {
                if (!this.ndiWs || this.ndiWs.readyState !== WebSocket.OPEN) return;
                // 1-byte channel header (1 = Output 1, 2 = Output 2) + JPEG payload
                const framed = new Uint8Array(1 + buf.byteLength);
                framed[0] = channelIndex;
                framed.set(new Uint8Array(buf), 1);
                this.ndiWs.send(framed);
                this.ndiBytesWindow += framed.byteLength;
              })
              .catch(() => {})
              .finally(() => resolve());
          },
          'image/jpeg',
          0.74
        );
      });
    };

    if (!this.out1Scratch) {
      this.out1Scratch = document.createElement('canvas');
      this.out1Scratch.width = 960;
      this.out1Scratch.height = 540;
    }
    if (!this.out2Scratch) {
      this.out2Scratch = document.createElement('canvas');
      this.out2Scratch.width = 960;
      this.out2Scratch.height = 540;
    }

    // 20fps low-latency broadcast frame pump (skips automatically if previous frame is still encoding)
    this.ndiTimer = window.setInterval(() => {
      if (this.ndiEncodingBusy || !this.config || !this.ndiWs || this.ndiWs.readyState !== WebSocket.OPEN) {
        return;
      }
      const cfg = this.config;
      const tasks: Promise<void>[] = [];
      if (cfg.output1Enabled && this.out1Scratch) {
        tasks.push(encodeAndSend(1, cfg.output1Source, this.out1Scratch));
      }
      if (cfg.output2Enabled && this.out2Scratch) {
        tasks.push(encodeAndSend(2, cfg.output2Source, this.out2Scratch));
      }
      if (tasks.length === 0) return;

      this.ndiEncodingBusy = true;
      Promise.all(tasks)
        .finally(() => {
          this.ndiEncodingBusy = false;
          const now = performance.now();
          const dt = now - this.ndiLastBitrateTs;
          if (dt >= 1000) {
            const kbps = Math.round((this.ndiBytesWindow * 8) / dt);
            this.ndiBytesWindow = 0;
            this.ndiLastBitrateTs = now;
            this.emit({ ndiBitrateKbps: kbps });
          }
        });
    }, 50);
  }

  private stopNdiFramePump() {
    if (this.ndiTimer !== null) {
      window.clearInterval(this.ndiTimer);
      this.ndiTimer = null;
    }
    this.ndiEncodingBusy = false;
  }

  private stopNdi() {
    this.stopNdiFramePump();
    if (this.ndiWs) {
      try {
        if (this.ndiWs.readyState === WebSocket.OPEN) {
          this.ndiWs.send(JSON.stringify({ type: 'stop' }));
        }
        this.ndiWs.close();
      } catch {
        // ignore
      }
      this.ndiWs = null;
    }
    this.emit({
      ndiState: 'idle',
      ndiMessage: 'Standby',
      ndiBitrateKbps: 0,
      activeNdiChannels: [],
    });
  }

  private startSrt(cfg: NdiOutputConfig) {
    this.stopSrt();
    void this.fetchServerCapabilities();
    const srcCanvas = this.getSourceCanvas(cfg.output1Source);
    if (!srcCanvas) {
      this.emit({ srtState: 'error', srtMessage: 'Output canvas unavailable for SRT' });
      return;
    }

    this.emit({
      srtState: 'connecting',
      srtMessage:
        cfg.srtMode === 'caller'
          ? `Dialing SRT ${cfg.srtHost}:${cfg.srtPort}...`
          : `Opening SRT listener on port ${cfg.srtPort}...`,
      srtBitrateKbps: 0,
    });

    const ws = new WebSocket(`${getWsOrigin()}/ws/srt`);
    ws.binaryType = 'arraybuffer';
    this.srtWs = ws;

    ws.onopen = () => {
      if (this.srtWs !== ws) return;
      ws.send(
        JSON.stringify({
          type: 'start',
          mode: cfg.srtMode,
          host: cfg.srtHost,
          port: cfg.srtPort,
          latencyMs: cfg.srtLatencyMs,
          bitrateKbps: cfg.srtBitrateKbps,
          fps: cfg.fps,
        })
      );

      try {
        const videoStream = srcCanvas.captureStream(Math.max(24, Math.min(60, cfg.fps || 30)));
        const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
        const audioStream = this.getAudioStream();
        if (audioStream) {
          tracks.push(...audioStream.getAudioTracks());
        }
        const combined = new MediaStream(tracks);
        this.srtCaptureStream = combined;

        const mime = selectRecorderMime();
        const recorder = new MediaRecorder(combined, {
          ...(mime ? { mimeType: mime } : {}),
          videoBitsPerSecond: Math.max(1000, cfg.srtBitrateKbps || 6000) * 1000,
          audioBitsPerSecond: 128000,
        });
        this.srtRecorder = recorder;
        this.srtBytesWindow = 0;
        this.srtLastBitrateTs = performance.now();

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0 && this.srtWs === ws && ws.readyState === WebSocket.OPEN) {
            this.srtBytesWindow += ev.data.size;
            const now = performance.now();
            const dt = now - this.srtLastBitrateTs;
            if (dt >= 1000) {
              const kbps = Math.round((this.srtBytesWindow * 8) / dt);
              this.srtBytesWindow = 0;
              this.srtLastBitrateTs = now;
              this.emit({ srtBitrateKbps: kbps });
            }
            ev.data
              .arrayBuffer()
              .then((buf) => {
                if (this.srtWs === ws && ws.readyState === WebSocket.OPEN) {
                  ws.send(buf);
                }
              })
              .catch(() => {});
          }
        };

        recorder.start(250);
      } catch (err) {
        this.emit({
          srtState: 'error',
          srtMessage: err instanceof Error ? err.message : 'Failed to capture SRT media stream',
        });
        this.stopSrt();
      }
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      try {
        const msg = JSON.parse(ev.data) as {
          type?: string;
          state?: StreamConnectionState | 'stopped';
          message?: string;
          srtUrl?: string;
        };
        if (msg.type === 'status') {
          if (msg.state === 'stopped') {
            this.emit({ srtState: 'idle', srtMessage: msg.message || 'SRT stopped', srtUrl: '' });
          } else if (msg.state === 'live' || msg.state === 'connecting' || msg.state === 'error') {
            this.emit({
              srtState: msg.state,
              srtMessage: msg.message || '',
              ...(typeof msg.srtUrl === 'string' ? { srtUrl: msg.srtUrl } : {}),
            });
          }
        }
      } catch {
        // ignore
      }
    };

    ws.onerror = () => {
      if (this.srtWs === ws) {
        this.emit({ srtState: 'error', srtMessage: 'SRT relay connection failed' });
      }
    };

    ws.onclose = () => {
      if (this.srtWs === ws) {
        this.cleanupSrtMedia();
        this.srtWs = null;
        if (this.status.srtState !== 'error') {
          this.emit({ srtState: 'idle', srtMessage: 'Standby', srtBitrateKbps: 0, srtUrl: '' });
        }
      }
    };
  }

  private cleanupSrtMedia() {
    if (this.srtRecorder) {
      try {
        if (this.srtRecorder.state !== 'inactive') this.srtRecorder.stop();
      } catch {
        // ignore
      }
      this.srtRecorder = null;
    }
    if (this.srtCaptureStream) {
      this.srtCaptureStream.getVideoTracks().forEach((t) => t.stop());
      this.srtCaptureStream = null;
    }
  }

  private stopSrt() {
    this.cleanupSrtMedia();
    if (this.srtWs) {
      try {
        if (this.srtWs.readyState === WebSocket.OPEN) {
          this.srtWs.send(JSON.stringify({ type: 'stop' }));
        }
        this.srtWs.close();
      } catch {
        // ignore
      }
      this.srtWs = null;
    }
    this.emit({
      srtState: 'idle',
      srtMessage: 'Standby',
      srtBitrateKbps: 0,
      srtUrl: '',
    });
  }

  public dispose() {
    this.stopNdi();
    this.stopSrt();
    if (this.uptimeTimer !== null) {
      window.clearInterval(this.uptimeTimer);
      this.uptimeTimer = null;
    }
  }
}
