/**
 * Real-time NDI Network Input Receiver
 * Subscribes to live /ws/ndi channels published on the local server / LAN
 * and decodes incoming video frames into HTMLImageElements for zero-latency compositing.
 */
export interface NdiAvailableChannel {
  channelId: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  source: string;
}

class NdiInputReceiverManager {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private channels = new Map<string, NdiAvailableChannel>();
  private framesByChannel = new Map<string, HTMLImageElement>();
  private framesByName = new Map<string, HTMLImageElement>();
  private subscribedChannels = new Set<string>();
  private listeners = new Set<(channels: NdiAvailableChannel[]) => void>();
  private activeSubscribers = 0;
  private reconnectAttempts = 0;

  public subscribe(listener?: (channels: NdiAvailableChannel[]) => void): () => void {
    this.activeSubscribers++;
    if (listener) {
      this.listeners.add(listener);
      listener(this.getAvailableChannels());
    }
    this.ensureConnected();
    return () => {
      this.activeSubscribers = Math.max(0, this.activeSubscribers - 1);
      if (listener) this.listeners.delete(listener);
      if (this.activeSubscribers === 0) {
        this.disconnect();
      }
    };
  }

  public getAvailableChannels(): NdiAvailableChannel[] {
    return Array.from(this.channels.values());
  }

  public getDiscoveredChannels(): NdiAvailableChannel[] {
    return this.getAvailableChannels();
  }

  public getLatestFrame(channelNameOrId?: string): HTMLImageElement | null {
    if (channelNameOrId) {
      const byId = this.framesByChannel.get(channelNameOrId);
      if (byId && byId.complete && byId.naturalWidth > 0) return byId;
      const byName = this.framesByName.get(channelNameOrId.toLowerCase());
      if (byName && byName.complete && byName.naturalWidth > 0) return byName;
      // Partial case-insensitive match
      const needle = channelNameOrId.toLowerCase();
      for (const [k, img] of this.framesByName.entries()) {
        if ((k.includes(needle) || needle.includes(k)) && img.complete && img.naturalWidth > 0) {
          return img;
        }
      }
    }
    // Fallback to first live NDI channel if none explicitly specified
    for (const img of this.framesByChannel.values()) {
      if (img.complete && img.naturalWidth > 0) return img;
    }
    return null;
  }

  private ensureConnected() {
    if (typeof window === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    try {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/ndi`);
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectAttempts = 0;
        ws.send(JSON.stringify({ type: 'list' }));
      };

      ws.onmessage = (evt) => {
        try {
          if (typeof evt.data !== 'string') return;
          const msg = JSON.parse(evt.data) as {
            type?: string;
            channels?: NdiAvailableChannel[];
            channelId?: string;
            name?: string;
            dataUrl?: string;
          };
          if ((msg.type === 'channels' || msg.type === 'sources') && Array.isArray(msg.channels)) {
            this.channels.clear();
            for (const rawCh of msg.channels) {
              const cid =
                rawCh.channelId || (rawCh as unknown as { id?: string }).id || '';
              if (!cid) continue;
              const ch: NdiAvailableChannel = { ...rawCh, channelId: cid };
              this.channels.set(cid, ch);
              if (!this.subscribedChannels.has(cid) && ws.readyState === WebSocket.OPEN) {
                this.subscribedChannels.add(cid);
                ws.send(JSON.stringify({ type: 'subscribe', channelId: cid }));
              }
            }
            this.notifyListeners();
          } else if (msg.type === 'frame' && msg.channelId && typeof msg.dataUrl === 'string') {
            if (!msg.dataUrl.startsWith('data:image/')) return;
            let img = this.framesByChannel.get(msg.channelId);
            if (!img) {
              img = new Image();
              this.framesByChannel.set(msg.channelId, img);
            }
            img.src = msg.dataUrl;
            const meta = this.channels.get(msg.channelId);
            if (meta?.name) {
              this.framesByName.set(meta.name.toLowerCase(), img);
            }
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        this.ws = null;
        this.subscribedChannels.clear();
        if (this.activeSubscribers > 0) {
          const delay = document.hidden
            ? 20000
            : Math.min(30000, 3000 * Math.pow(2, Math.min(4, this.reconnectAttempts)));
          this.reconnectAttempts += 1;
          this.reconnectTimer = window.setTimeout(() => this.ensureConnected(), delay);
        }
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore offline
    }
  }

  private disconnect() {
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.subscribedChannels.clear();
  }

  private notifyListeners() {
    const list = this.getAvailableChannels();
    this.listeners.forEach((cb) => cb(list));
  }
}

export const ndiInputReceiver = new NdiInputReceiverManager();
