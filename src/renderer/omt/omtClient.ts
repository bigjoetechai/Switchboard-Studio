/**
 * Typed renderer-side client for Open Media Transport (OMT).
 * Uses Electron's narrow contextIsolated preload bridge (window.switchboardOmt) +
 * transferable MessagePort buffers when running in the desktop app, with graceful
 * auto-reconnect (exponential backoff) and clear status/error reporting.
 */

export interface OmtSourceInfo {
  name: string;
  address: string;
}

export interface OmtVideoFrame {
  id: string;
  width: number;
  height: number;
  stride: number;
  fps: number;
  droppedFrames: number;
  timestamp: string;
  buffer: ArrayBuffer;
}

export interface OmtAudioFrame {
  id: string;
  sampleRate: number;
  channels: number;
  samplesPerChannel: number;
  timestamp: string;
  buffer: ArrayBuffer;
}

export interface OmtStatusEvent {
  type: 'status' | 'bindingStatus' | 'senderStatus' | 'workerRestarting';
  id?: string;
  state?: 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error' | 'live';
  source?: string;
  name?: string;
  fps?: number;
  droppedFrames?: number;
  error?: string;
  available?: boolean;
  attempt?: number;
  delayMs?: number;
}

export interface SwitchboardOmtBridge {
  isAvailable: () => boolean;
  getStatus: () => Promise<{ available: boolean; error?: string; workerRunning?: boolean }>;
  discover: (discoveryServer?: string) => Promise<{ sources: OmtSourceInfo[]; error?: string }>;
  setDiscoveryServer: (server: string) => Promise<boolean>;
  connect: (payload: {
    id: string;
    source: string;
    discoveryServer?: string;
  }) => Promise<{ ok: boolean; id: string }>;
  disconnect: (id: string) => Promise<{ ok: boolean }>;
  onPort: (handler: (payload: { id: string }, port: MessagePort) => void) => () => void;
  onStatus: (handler: (event: OmtStatusEvent) => void) => () => void;
  startSender: (payload: {
    id: string;
    name: string;
    quality?: number;
  }) => Promise<{ ok: boolean; id: string; name: string }>;
  sendFrame: (payload: {
    id: string;
    width: number;
    height: number;
    fps?: number;
    buffer: ArrayBuffer;
  }) => void;
  stopAll: () => Promise<{ ok: boolean }>;
}

declare global {
  interface Window {
    switchboardOmt?: SwitchboardOmtBridge;
  }
}

type VideoListener = (frame: OmtVideoFrame) => void;
type AudioListener = (frame: OmtAudioFrame) => void;
type StatusListener = (event: OmtStatusEvent) => void;

interface ManagedConnection {
  id: string;
  source: string;
  discoveryServer?: string;
  port: MessagePort | null;
  intentionalClose: boolean;
  reconnectAttempts: number;
  reconnectTimer: number | null;
}

class OmtClientImpl {
  private connections = new Map<string, ManagedConnection>();
  private videoListeners = new Map<string, Set<VideoListener>>();
  private audioListeners = new Map<string, Set<AudioListener>>();
  private statusListeners = new Set<StatusListener>();
  private initialized = false;
  private unsubPort: (() => void) | null = null;
  private unsubStatus: (() => void) | null = null;

  private getBridge(): SwitchboardOmtBridge | null {
    if (typeof window === 'undefined') return null;
    const bridge = window.switchboardOmt;
    return bridge && typeof bridge.isAvailable === 'function' && bridge.isAvailable()
      ? bridge
      : null;
  }

  public isNativeAvailable(): boolean {
    return Boolean(this.getBridge());
  }

  private ensureListeners() {
    if (this.initialized) return;
    const bridge = this.getBridge();
    if (!bridge) return;
    this.initialized = true;

    this.unsubPort = bridge.onPort((payload, port) => {
      const id = payload?.id;
      if (!id) return;
      const conn = this.connections.get(id);
      if (!conn) {
        try {
          port.close();
        } catch {
          // ignore
        }
        return;
      }
      if (conn.port) {
        try {
          conn.port.close();
        } catch {
          // ignore
        }
      }
      conn.port = port;
      conn.reconnectAttempts = 0;

      port.onmessage = (ev) => {
        const data = ev.data as Record<string, unknown> | null;
        if (!data) return;

        if (data.type === 'video' && data.buffer instanceof ArrayBuffer) {
          const frame: OmtVideoFrame = {
            id,
            width: Number(data.width) || 0,
            height: Number(data.height) || 0,
            stride: Number(data.stride) || (Number(data.width) || 0) * 4,
            fps: Number(data.fps) || 0,
            droppedFrames: Number(data.droppedFrames) || 0,
            timestamp: String(data.timestamp || ''),
            buffer: data.buffer,
          };
          const listeners = this.videoListeners.get(id);
          if (listeners) {
            listeners.forEach((fn) => fn(frame));
          }
          // Acknowledge frame consumption so the worker releases backpressure gate
          try {
            port.postMessage({ type: 'ack' });
          } catch {
            // port closed
          }
          return;
        }

        if (data.type === 'audio' && data.buffer instanceof ArrayBuffer) {
          const frame: OmtAudioFrame = {
            id,
            sampleRate: Number(data.sampleRate) || 48000,
            channels: Number(data.channels) || 2,
            samplesPerChannel: Number(data.samplesPerChannel) || 0,
            timestamp: String(data.timestamp || ''),
            buffer: data.buffer,
          };
          const listeners = this.audioListeners.get(id);
          if (listeners) {
            listeners.forEach((fn) => fn(frame));
          }
          return;
        }

        if (data.type === 'status') {
          this.handleStatusEvent(data as unknown as OmtStatusEvent);
        }
      };
      port.start?.();
    });

    this.unsubStatus = bridge.onStatus((event) => {
      this.handleStatusEvent(event);
      if (event.type === 'workerRestarting') {
        // Re-attach all active receivers after the utility process recovers
        for (const conn of this.connections.values()) {
          if (!conn.intentionalClose) {
            this.scheduleReconnect(conn, event.delayMs ? event.delayMs + 400 : 1800);
          }
        }
      }
    });
  }

  private handleStatusEvent(event: OmtStatusEvent) {
    if (event.type === 'status' && event.id && event.state === 'error') {
      const conn = this.connections.get(event.id);
      if (conn && !conn.intentionalClose) {
        this.scheduleReconnect(conn);
      }
    }
    this.statusListeners.forEach((fn) => fn(event));
  }

  private scheduleReconnect(conn: ManagedConnection, forcedDelayMs?: number) {
    if (conn.intentionalClose || conn.reconnectTimer !== null) return;
    conn.reconnectAttempts += 1;
    const delayMs =
      forcedDelayMs ??
      Math.min(16000, 1000 * Math.pow(2, Math.min(4, conn.reconnectAttempts - 1)));
    this.statusListeners.forEach((fn) =>
      fn({
        type: 'status',
        id: conn.id,
        state: 'reconnecting',
        source: conn.source,
        attempt: conn.reconnectAttempts,
        delayMs,
      })
    );
    conn.reconnectTimer = window.setTimeout(() => {
      conn.reconnectTimer = null;
      if (conn.intentionalClose) return;
      void this.connect(conn.id, conn.source, conn.discoveryServer);
    }, delayMs);
  }

  async getStatus(): Promise<{ available: boolean; error?: string; mode: 'native' | 'web' }> {
    const bridge = this.getBridge();
    if (!bridge) {
      return {
        available: false,
        mode: 'web',
        error:
          'Native libomt receiver requires the Switchboard Desktop (Electron) build with libomt & libvmx binaries installed. You can still publish/view LAN OMT streams via /ws/omt.',
      };
    }
    this.ensureListeners();
    try {
      const status = await bridge.getStatus();
      return {
        available: Boolean(status.available),
        error: status.error,
        mode: 'native',
      };
    } catch (err) {
      return {
        available: false,
        mode: 'native',
        error: err instanceof Error ? err.message : 'Unable to query OMT worker status.',
      };
    }
  }

  async listSources(
    discoveryServer?: string
  ): Promise<{ sources: OmtSourceInfo[]; error?: string; mode: 'native' | 'web' }> {
    const bridge = this.getBridge();
    if (!bridge) {
      // Fallback: check local Switchboard web OMT relay channel list
      try {
        const res = await fetch('/api/omt/status');
        if (res.ok) {
          const data = (await res.json()) as { channels?: Array<{ name?: string }> };
          const channels = Array.isArray(data.channels) ? data.channels : [];
          return {
            mode: 'web',
            sources: channels
              .map((c) => (typeof c?.name === 'string' ? c.name.trim() : ''))
              .filter(Boolean)
              .map((name) => ({ name, address: name })),
            error:
              channels.length === 0
                ? 'Running in web mode (native mDNS discovery requires Electron + libomt). Enter an omt://host:port address or start an OMT output.'
                : undefined,
          };
        }
      } catch {
        // ignore network errors
      }
      return {
        mode: 'web',
        sources: [],
        error:
          'Native libomt discovery is only available in the desktop Electron app. You can still add a direct omt://host:port source.',
      };
    }

    this.ensureListeners();
    try {
      const result = await bridge.discover(discoveryServer);
      return {
        mode: 'native',
        sources: Array.isArray(result.sources) ? result.sources : [],
        error: result.error,
      };
    } catch (err) {
      return {
        mode: 'native',
        sources: [],
        error: err instanceof Error ? err.message : 'OMT discovery failed.',
      };
    }
  }

  async setDiscoveryServer(server: string): Promise<boolean> {
    const bridge = this.getBridge();
    if (!bridge) return false;
    return bridge.setDiscoveryServer(server);
  }

  async connect(id: string, source: string, discoveryServer?: string): Promise<boolean> {
    const cleanSource = source.trim();
    if (!cleanSource) return false;

    const existing = this.connections.get(id);
    if (existing?.reconnectTimer !== null && existing?.reconnectTimer !== undefined) {
      window.clearTimeout(existing.reconnectTimer);
    }

    const conn: ManagedConnection = existing || {
      id,
      source: cleanSource,
      discoveryServer,
      port: null,
      intentionalClose: false,
      reconnectAttempts: 0,
      reconnectTimer: null,
    };
    conn.source = cleanSource;
    conn.discoveryServer = discoveryServer;
    conn.intentionalClose = false;
    this.connections.set(id, conn);

    const bridge = this.getBridge();
    if (!bridge) {
      this.statusListeners.forEach((fn) =>
        fn({
          type: 'status',
          id,
          state: 'error',
          source: cleanSource,
          error:
            'Native libomt receiver unavailable in browser mode. Open Switchboard Desktop with libomt installed.',
        })
      );
      return false;
    }

    this.ensureListeners();
    this.statusListeners.forEach((fn) =>
      fn({ type: 'status', id, state: 'connecting', source: cleanSource })
    );

    try {
      await bridge.connect({ id, source: cleanSource, discoveryServer });
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'OMT connect failed';
      this.statusListeners.forEach((fn) =>
        fn({ type: 'status', id, state: 'error', source: cleanSource, error: message })
      );
      this.scheduleReconnect(conn);
      return false;
    }
  }

  async disconnect(id: string): Promise<void> {
    const conn = this.connections.get(id);
    if (conn) {
      conn.intentionalClose = true;
      if (conn.reconnectTimer !== null) {
        window.clearTimeout(conn.reconnectTimer);
        conn.reconnectTimer = null;
      }
      if (conn.port) {
        try {
          conn.port.close();
        } catch {
          // ignore
        }
        conn.port = null;
      }
      this.connections.delete(id);
    }

    const bridge = this.getBridge();
    if (bridge) {
      await bridge.disconnect(id).catch(() => {});
    }
  }

  onVideoFrame(id: string, listener: VideoListener): () => void {
    let set = this.videoListeners.get(id);
    if (!set) {
      set = new Set();
      this.videoListeners.set(id, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) this.videoListeners.delete(id);
    };
  }

  onAudioFrame(id: string, listener: AudioListener): () => void {
    let set = this.audioListeners.get(id);
    if (!set) {
      set = new Set();
      this.audioListeners.set(id, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) this.audioListeners.delete(id);
    };
  }

  onStatus(listener: StatusListener): () => void {
    this.ensureListeners();
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  async startOutput(id: string, name: string, quality = 0): Promise<boolean> {
    const bridge = this.getBridge();
    if (!bridge) return false;
    this.ensureListeners();
    try {
      const res = await bridge.startSender({ id, name, quality });
      return Boolean(res?.ok);
    } catch {
      return false;
    }
  }

  sendOutputFrame(id: string, width: number, height: number, buffer: ArrayBuffer, fps = 30) {
    const bridge = this.getBridge();
    if (!bridge) return;
    bridge.sendFrame({ id, width, height, fps, buffer });
  }

  async stopAllOutputsAndReceivers(): Promise<void> {
    for (const id of Array.from(this.connections.keys())) {
      await this.disconnect(id);
    }
    const bridge = this.getBridge();
    if (bridge) {
      await bridge.stopAll().catch(() => {});
    }
  }

  dispose() {
    this.unsubPort?.();
    this.unsubStatus?.();
    this.unsubPort = null;
    this.unsubStatus = null;
    this.initialized = false;
  }
}

export const omtClient = new OmtClientImpl();
