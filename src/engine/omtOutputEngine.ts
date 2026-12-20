import { StreamConnectionState } from '../types/broadcast';
import { OutputSourceChoice } from './ndiOutputEngine';

export type OmtQualityPreset = 'Low' | 'Medium' | 'High' | 'Best';
export type OmtAudioFormat = 'float32' | 'pcm16' | 'off';

export interface OmtOutputConfig {
  enabled: boolean;
  output1Enabled: boolean;
  output2Enabled: boolean;
  output1Source: OutputSourceChoice;
  output2Source: OutputSourceChoice;
  output1Name: string;
  output2Name: string;
  discoveryPort: number;
  streamPortBase: number;
  quality: OmtQualityPreset;
  alphaChannel: boolean;
  audioFormat: OmtAudioFormat;
  fps: number;
  width: number;
  height: number;
}

export interface OmtRuntimeStatus {
  state: StreamConnectionState;
  message: string;
  receiverCount: number;
  bitrateKbps: number;
  discoveryPort: number;
  streamPortRange: string;
  nativeLibOmtPresent: boolean;
  activeChannels: string[];
  lanAddresses: string[];
}

export const INITIAL_OMT_STATUS: OmtRuntimeStatus = {
  state: 'idle',
  message: 'OMT Standby',
  receiverCount: 0,
  bitrateKbps: 0,
  discoveryPort: 6399,
  streamPortRange: '6400-6600',
  nativeLibOmtPresent: false,
  activeChannels: [],
  lanAddresses: [],
};

const QUALITY_SCALE_MAP: Record<OmtQualityPreset, { scale: number; jpegQ: number; fpsCap: number }> = {
  Low: { scale: 0.5, jpegQ: 0.55, fpsCap: 20 },
  Medium: { scale: 0.67, jpegQ: 0.7, fpsCap: 25 },
  High: { scale: 0.85, jpegQ: 0.8, fpsCap: 30 },
  Best: { scale: 1.0, jpegQ: 0.9, fpsCap: 30 },
};

function getWsOrigin(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}`;
}

/**
 * Open Media Transport (OMT/1.0) Publisher Engine.
 * Broadcasts low-latency Switchboard frames and discovery metadata over /ws/omt
 * for /omt LAN receivers and OMT-compatible bridges.
 */
export class OmtOutputEngine {
  private status: OmtRuntimeStatus = { ...INITIAL_OMT_STATUS };
  private onStatus: (next: OmtRuntimeStatus) => void;
  private getSourceCanvas: (source: OutputSourceChoice) => HTMLCanvasElement | null;

  private ws: WebSocket | null = null;
  private frameTimer: number | null = null;
  private busy = false;
  private bytesWindow = 0;
  private lastBitrateTs = 0;
  private config: OmtOutputConfig | null = null;
  private scratch1: HTMLCanvasElement | null = null;
  private scratch2: HTMLCanvasElement | null = null;

  constructor(
    getSourceCanvas: (source: OutputSourceChoice) => HTMLCanvasElement | null,
    onStatus: (next: OmtRuntimeStatus) => void
  ) {
    this.getSourceCanvas = getSourceCanvas;
    this.onStatus = onStatus;
  }

  private emit(patch: Partial<OmtRuntimeStatus>) {
    this.status = { ...this.status, ...patch };
    this.onStatus(this.status);
  }

  public async fetchCapabilities() {
    try {
      const res = await fetch('/api/omt/status', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        discoveryPort?: number;
        streamPortRange?: string;
        nativeLibOmtPresent?: boolean;
        lanAddresses?: string[];
        receiverCount?: number;
      };
      this.emit({
        discoveryPort: data.discoveryPort || 6399,
        streamPortRange: data.streamPortRange || '6400-6600',
        nativeLibOmtPresent: Boolean(data.nativeLibOmtPresent),
        lanAddresses: Array.isArray(data.lanAddresses) ? data.lanAddresses : [],
        receiverCount: Number(data.receiverCount) || 0,
      });
    } catch {
      // ignore transient network check errors
    }
  }

  public sync(cfg: OmtOutputConfig) {
    this.config = cfg;
    const active = cfg.enabled && (cfg.output1Enabled || cfg.output2Enabled);
    if (!active) {
      this.stop();
      return;
    }

    if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
      this.start();
    } else if (this.ws.readyState === WebSocket.OPEN) {
      this.sendManifest();
      this.restartLoop();
    }
  }

  private buildManifestChannels(cfg: OmtOutputConfig) {
    const profile = QUALITY_SCALE_MAP[cfg.quality] || QUALITY_SCALE_MAP.High;
    const w = Math.max(320, Math.round((cfg.width * profile.scale) / 2) * 2);
    const h = Math.max(180, Math.round((cfg.height * profile.scale) / 2) * 2);
    const fps = Math.max(15, Math.min(profile.fpsCap, cfg.fps));
    const portBase = Math.max(6400, Math.min(6598, cfg.streamPortBase || 6400));
    const list = [];
    if (cfg.output1Enabled) {
      list.push({
        id: 'omt1' as const,
        name: cfg.output1Name || 'Switchboard - OMT 1 (PGM)',
        source: cfg.output1Source,
        width: w,
        height: h,
        fps,
        port: portBase,
        quality: cfg.quality,
        alpha: cfg.alphaChannel,
        audioFormat: cfg.audioFormat,
      });
    }
    if (cfg.output2Enabled) {
      list.push({
        id: 'omt2' as const,
        name: cfg.output2Name || 'Switchboard - OMT 2 (PVW)',
        source: cfg.output2Source,
        width: w,
        height: h,
        fps,
        port: portBase + 1,
        quality: cfg.quality,
        alpha: cfg.alphaChannel,
        audioFormat: cfg.audioFormat,
      });
    }
    return list;
  }

  private sendManifest() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.config) return;
    const channels = this.buildManifestChannels(this.config);
    this.ws.send(
      JSON.stringify({
        type: 'manifest',
        discoveryPort: this.config.discoveryPort || 6399,
        channels,
      })
    );
    this.emit({
      activeChannels: channels.map((c) => c.name),
      discoveryPort: this.config.discoveryPort || 6399,
    });
  }

  private start() {
    void this.fetchCapabilities();
    this.emit({ state: 'connecting', message: 'Connecting to OMT hub...' });
    try {
      const ws = new WebSocket(`${getWsOrigin()}/ws/omt?role=publisher`);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      ws.onopen = () => {
        this.bytesWindow = 0;
        this.lastBitrateTs = performance.now();
        this.sendManifest();
        this.emit({ state: 'live', message: 'OMT broadcast active' });
        this.restartLoop();
      };

      ws.onmessage = (ev) => {
        if (typeof ev.data !== 'string') return;
        try {
          const msg = JSON.parse(ev.data) as { type?: string; receiverCount?: number };
          if (msg.type === 'stats' && typeof msg.receiverCount === 'number') {
            this.emit({ receiverCount: msg.receiverCount });
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        this.stopLoop();
        if (this.config?.enabled) {
          this.emit({ state: 'idle', message: 'OMT disconnected', bitrateKbps: 0 });
        }
      };

      ws.onerror = () => {
        this.emit({ state: 'error', message: 'OMT hub connection error' });
      };
    } catch {
      this.emit({ state: 'error', message: 'Unable to open OMT signaling socket' });
    }
  }

  private restartLoop() {
    this.stopLoop();
    const cfg = this.config;
    if (!cfg || !cfg.enabled) return;
    const profile = QUALITY_SCALE_MAP[cfg.quality] || QUALITY_SCALE_MAP.High;
    const fps = Math.max(12, Math.min(profile.fpsCap, cfg.fps));
    const intervalMs = Math.round(1000 / fps);
    this.frameTimer = window.setInterval(() => {
      void this.pushFrameTick();
    }, intervalMs);
  }

  private stopLoop() {
    if (this.frameTimer !== null) {
      window.clearInterval(this.frameTimer);
      this.frameTimer = null;
    }
  }

  private encodeAndSend(
    chByte: 1 | 2,
    source: OutputSourceChoice,
    scratchRef: 's1' | 's2'
  ): Promise<void> {
    const cfg = this.config;
    const ws = this.ws;
    if (!cfg || !ws || ws.readyState !== WebSocket.OPEN) return Promise.resolve();
    if (ws.bufferedAmount > 1.8 * 1024 * 1024) return Promise.resolve();

    const srcCanvas = this.getSourceCanvas(source);
    if (!srcCanvas || srcCanvas.width === 0 || srcCanvas.height === 0) return Promise.resolve();

    const profile = QUALITY_SCALE_MAP[cfg.quality] || QUALITY_SCALE_MAP.High;
    const tw = Math.max(320, Math.round((cfg.width * profile.scale) / 2) * 2);
    const th = Math.max(180, Math.round((cfg.height * profile.scale) / 2) * 2);
    let scratch = scratchRef === 's1' ? this.scratch1 : this.scratch2;
    if (!scratch) {
      scratch = document.createElement('canvas');
      if (scratchRef === 's1') this.scratch1 = scratch;
      else this.scratch2 = scratch;
    }
    if (scratch.width !== tw || scratch.height !== th) {
      scratch.width = tw;
      scratch.height = th;
    }
    const ctx = scratch.getContext('2d');
    if (!ctx) return Promise.resolve();
    if (cfg.alphaChannel) {
      ctx.clearRect(0, 0, tw, th);
    }
    ctx.drawImage(srcCanvas, 0, 0, tw, th);

    const mime = cfg.alphaChannel ? 'image/webp' : 'image/jpeg';
    return new Promise((resolve) => {
      scratch!.toBlob(
        (blob) => {
          if (!blob || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
            resolve();
            return;
          }
          blob
            .arrayBuffer()
            .then((ab) => {
              const out = new Uint8Array(ab.byteLength + 1);
              out[0] = chByte;
              out.set(new Uint8Array(ab), 1);
              this.ws?.send(out);
              this.bytesWindow += out.byteLength;
              resolve();
            })
            .catch(() => resolve());
        },
        mime,
        profile.jpegQ
      );
    });
  }

  private async pushFrameTick() {
    if (this.busy || !this.config || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.busy = true;
    try {
      if (this.config.output1Enabled) {
        await this.encodeAndSend(1, this.config.output1Source, 's1');
      }
      if (this.config.output2Enabled) {
        await this.encodeAndSend(2, this.config.output2Source, 's2');
      }

      const now = performance.now();
      const dt = now - this.lastBitrateTs;
      if (dt >= 1000) {
        const kbps = Math.round((this.bytesWindow * 8) / dt);
        this.bytesWindow = 0;
        this.lastBitrateTs = now;
        this.emit({ bitrateKbps: kbps });
      }
    } finally {
      this.busy = false;
    }
  }

  public stop() {
    this.stopLoop();
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'stop' }));
        }
        this.ws.onclose = null;
        this.ws.close(1000, 'OMT stopped');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.bytesWindow = 0;
    this.emit({
      state: 'idle',
      message: 'OMT Standby',
      bitrateKbps: 0,
      receiverCount: 0,
      activeChannels: [],
    });
  }

  public dispose() {
    this.stop();
  }
}
