export interface CallGuestInfo {
  id: string;
  name: string;
  camOn: boolean;
  micOn: boolean;
}

export type CallSessionState = 'waiting' | 'connecting' | 'live' | 'error';

export interface VideoCallHostCallbacks {
  onStateChange: (state: CallSessionState, guest: CallGuestInfo | null, errorMsg?: string) => void;
  onRemoteStream: (stream: MediaStream | null, guest: CallGuestInfo | null) => void;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  {
    urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'],
  },
];

export function generateCallRoomId(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (let i = 0; i < bytes.length; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return `sw-${code}`;
}

export function buildCallInviteUrl(roomId: string, password?: string | null): string {
  const base =
    typeof window === 'undefined'
      ? `/call/${encodeURIComponent(roomId)}`
      : `${window.location.origin}/call/${encodeURIComponent(roomId)}`;
  const cleanedPass = typeof password === 'string' ? password.trim().slice(0, 64) : '';
  if (!cleanedPass) return base;
  return `${base}#pwd=${encodeURIComponent(cleanedPass)}`;
}

export function getCallWsUrl(
  roomId: string,
  role: 'host' | 'guest',
  options?: { name?: string; clientId?: string; reconnect?: boolean } | string
): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const params = new URLSearchParams({ room: roomId, role });
  if (typeof options === 'string') {
    if (options) params.set('name', options.slice(0, 48));
  } else if (options) {
    if (options.name) params.set('name', options.name.slice(0, 48));
    if (options.clientId) params.set('clientId', options.clientId.slice(0, 64));
    if (options.reconnect) params.set('reconnect', '1');
  }
  return `${proto}//${window.location.host}/ws/call?${params.toString()}`;
}

export async function fetchCallIceServers(): Promise<RTCIceServer[]> {
  try {
    const res = await fetch('/api/call/ice-servers', { cache: 'no-store' });
    if (!res.ok) return DEFAULT_ICE_SERVERS;
    const data = (await res.json()) as { iceServers?: RTCIceServer[] };
    if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
      return data.iceServers;
    }
  } catch {
    // fallback to public STUN servers
  }
  return DEFAULT_ICE_SERVERS;
}

export interface CallReturnBandwidthOption {
  id: string;
  label: string;
  maxBitrateKbps: number;
  maxFramerate: number;
}

export const CALL_RETURN_BANDWIDTH_OPTIONS: CallReturnBandwidthOption[] = [
  { id: '1080p-2500', label: 'HD 1080p 2500 Kbps', maxBitrateKbps: 2500, maxFramerate: 30 },
  { id: '720p-1500', label: 'HD 720p 1500 Kbps', maxBitrateKbps: 1500, maxFramerate: 30 },
  { id: '720p-1200', label: 'Default 720p 1200 Kbps', maxBitrateKbps: 1200, maxFramerate: 30 },
  { id: '480p-600', label: 'SD 480p 600 Kbps', maxBitrateKbps: 600, maxFramerate: 24 },
  { id: '360p-350', label: 'Low 360p 350 Kbps', maxBitrateKbps: 350, maxFramerate: 15 },
  { id: 'audio-only', label: 'Audio Only', maxBitrateKbps: 0, maxFramerate: 0 },
];

export function resolveCallBandwidthOption(id?: string): CallReturnBandwidthOption {
  return (
    CALL_RETURN_BANDWIDTH_OPTIONS.find((opt) => opt.id === id) ||
    CALL_RETURN_BANDWIDTH_OPTIONS[2]
  );
}

export function generateCallPassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export interface ParsedCallTarget {
  roomId: string;
  wsBaseUrl: string;
  originUrl: string;
  password?: string;
}

export function extractCallPasswordFromHash(hash?: string): string {
  const raw = (hash || '').replace(/^#/, '');
  if (!raw) return '';
  try {
    const params = new URLSearchParams(raw);
    const val = params.get('pwd') || params.get('password') || '';
    return val.trim().slice(0, 64);
  } catch {
    return '';
  }
}

export function parseCallTargetUrl(rawInput: string): ParsedCallTarget | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  const roomRe = /^[a-zA-Z0-9_-]{4,64}$/;

  if (roomRe.test(trimmed)) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return {
      roomId: trimmed,
      wsBaseUrl: `${proto}//${window.location.host}/ws/call`,
      originUrl: window.location.origin,
    };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const parts = parsed.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
    let roomId = '';
    if (parts[0] === 'call' && parts[1]) {
      roomId = decodeURIComponent(parts[1]).trim();
    } else if (parsed.searchParams.get('room')) {
      roomId = (parsed.searchParams.get('room') || '').trim();
    }
    if (!roomRe.test(roomId)) return null;
    const embeddedPassword =
      extractCallPasswordFromHash(parsed.hash) ||
      (parsed.searchParams.get('pwd') || parsed.searchParams.get('password') || '')
        .trim()
        .slice(0, 64);
    const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return {
      roomId,
      wsBaseUrl: `${wsProto}//${parsed.host}/ws/call`,
      originUrl: parsed.origin,
      ...(embeddedPassword ? { password: embeddedPassword } : {}),
    };
  } catch {
    return null;
  }
}

export class VideoCallHostSession {
  public readonly roomId: string;
  private readonly callbacks: VideoCallHostCallbacks;
  private ws: WebSocket | null = null;
  private pc: RTCPeerConnection | null = null;
  private returnVideoSender: RTCRtpSender | null = null;
  private returnAudioSender: RTCRtpSender | null = null;
  private returnVideoTrack: MediaStreamTrack | null = null;
  private returnAudioTrack: MediaStreamTrack | null = null;
  private returnBandwidthId = '720p-1200';
  private roomPassword: string | null = null;
  private remoteStream: MediaStream | null = null;
  private guest: CallGuestInfo | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private iceServers: RTCIceServer[] = DEFAULT_ICE_SERVERS;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private destroyed = false;
  private reconnectAttempts = 0;

  constructor(
    roomId: string,
    initialReturnTrack: MediaStreamTrack | null,
    callbacks: VideoCallHostCallbacks,
    options?: {
      password?: string | null;
      returnBandwidthId?: string;
      returnAudioTrack?: MediaStreamTrack | null;
    }
  ) {
    this.roomId = roomId;
    this.returnVideoTrack = initialReturnTrack;
    this.returnAudioTrack = options?.returnAudioTrack ?? null;
    this.returnBandwidthId = options?.returnBandwidthId || '720p-1200';
    this.roomPassword = options?.password ? options.password.trim() || null : null;
    this.callbacks = callbacks;
    void this.init();
  }

  private async init() {
    this.iceServers = await fetchCallIceServers();
    if (this.destroyed) return;
    this.connectSocket();
  }

  private send(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
      } catch {
        // ignore transient send errors
      }
    }
  }

  private connectSocket() {
    if (this.destroyed) return;
    this.clearReconnectTimer();

    try {
      const ws = new WebSocket(getCallWsUrl(this.roomId, 'host'));
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectAttempts = 0;
        this.startPing();
        // Ensure server knows the room's current protection state after reconnect/restart
        this.send({ type: 'set_password', password: this.roomPassword });
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            guest?: CallGuestInfo | null;
            sdp?: RTCSessionDescriptionInit;
            candidate?: RTCIceCandidateInit;
            message?: string;
          };
          if (!msg || typeof msg.type !== 'string') return;

          if (msg.type === 'ready') {
            if (msg.guest) {
              this.guest = msg.guest;
            } else {
              this.callbacks.onStateChange('waiting', null);
            }
          } else if (msg.type === 'guest_joined' && msg.guest) {
            this.guest = msg.guest;
            void this.startPeerNegotiation();
          } else if (msg.type === 'guest_state' && msg.guest) {
            this.guest = msg.guest;
            const state: CallSessionState =
              this.pc?.connectionState === 'connected'
                ? 'live'
                : this.pc?.connectionState === 'failed'
                ? 'error'
                : 'connecting';
            this.callbacks.onStateChange(state, this.guest);
          } else if (msg.type === 'guest_left') {
            this.closePeer();
            this.guest = null;
            this.callbacks.onRemoteStream(null, null);
            this.callbacks.onStateChange('waiting', null);
          } else if (msg.type === 'answer' && msg.sdp && this.pc) {
            void this.handleRemoteAnswer(msg.sdp);
          } else if (msg.type === 'ice' && msg.candidate) {
            void this.handleRemoteIce(msg.candidate);
          } else if (msg.type === 'error') {
            this.callbacks.onStateChange('error', this.guest, msg.message || 'Signaling error');
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        this.stopPing();
        if (this.destroyed) return;
        const delay = document.hidden
          ? 15000
          : Math.min(30000, 2000 * Math.pow(2, Math.min(4, this.reconnectAttempts)));
        this.reconnectAttempts += 1;
        this.reconnectTimer = window.setTimeout(() => {
          this.connectSocket();
        }, delay);
      };

      ws.onerror = () => {
        // close handler schedules reconnect
      };
    } catch {
      if (!this.destroyed) {
        const delay = Math.min(30000, 3000 * Math.pow(2, Math.min(4, this.reconnectAttempts)));
        this.reconnectAttempts += 1;
        this.reconnectTimer = window.setTimeout(() => this.connectSocket(), delay);
      }
    }
  }

  private async startPeerNegotiation() {
    this.closePeer();
    this.pendingIce = [];
    this.callbacks.onStateChange('connecting', this.guest);

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.pc = pc;
    this.remoteStream = new MediaStream();

    // Bidirectional video transceiver allows sending optional return feed without renegotiating
    const bw = resolveCallBandwidthOption(this.returnBandwidthId);
    const videoTx = pc.addTransceiver('video', { direction: 'sendrecv' });
    this.returnVideoSender = videoTx.sender;
    if (bw.maxBitrateKbps > 0 && this.returnVideoTrack && this.returnVideoTrack.readyState === 'live') {
      try {
        await videoTx.sender.replaceTrack(this.returnVideoTrack);
        const params = videoTx.sender.getParameters();
        if (!params.encodings || params.encodings.length === 0) {
          params.encodings = [{}];
        }
        params.encodings[0].maxBitrate = bw.maxBitrateKbps * 1000;
        params.encodings[0].maxFramerate = bw.maxFramerate || 30;
        await videoTx.sender.setParameters(params).catch(() => {});
      } catch {
        // continue without return video if browser rejects sender setup
      }
    }

    const audioTx = pc.addTransceiver('audio', { direction: 'sendrecv' });
    this.returnAudioSender = audioTx.sender;
    if (this.returnAudioTrack && this.returnAudioTrack.readyState === 'live') {
      try {
        await audioTx.sender.replaceTrack(this.returnAudioTrack);
      } catch {
        // ignore if browser rejects return audio sender
      }
    }

    pc.ontrack = (event) => {
      if (!this.remoteStream) {
        this.remoteStream = new MediaStream();
      }
      const track = event.track;
      const alreadyHas = this.remoteStream.getTracks().some((t) => t.id === track.id);
      if (!alreadyHas) {
        this.remoteStream.addTrack(track);
      }
      this.callbacks.onRemoteStream(this.remoteStream, this.guest);
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.send({ type: 'ice', candidate: event.candidate.toJSON() });
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      const st = pc.connectionState;
      if (st === 'connected') {
        this.callbacks.onStateChange('live', this.guest);
        if (this.returnVideoSender && this.returnVideoTrack && this.returnVideoTrack.readyState === 'live') {
          const bwNow = resolveCallBandwidthOption(this.returnBandwidthId);
          if (bwNow.maxBitrateKbps > 0) {
            void this.returnVideoSender.replaceTrack(this.returnVideoTrack).catch(() => {});
          }
        }
        if (this.returnAudioSender && this.returnAudioTrack && this.returnAudioTrack.readyState === 'live') {
          void this.returnAudioSender.replaceTrack(this.returnAudioTrack).catch(() => {});
        }
      } else if (st === 'connecting' || st === 'new') {
        this.callbacks.onStateChange('connecting', this.guest);
      } else if (st === 'failed') {
        this.callbacks.onStateChange('error', this.guest, 'Peer connection failed');
        // Retry negotiation cleanly once if guest is still connected to the signaling room
        if (this.guest && !this.destroyed) {
          window.setTimeout(() => {
            if (!this.destroyed && this.guest && this.pc?.connectionState === 'failed') {
              void this.startPeerNegotiation();
            }
          }, 1500);
        }
      } else if (st === 'disconnected' || st === 'closed') {
        if (this.guest) {
          this.callbacks.onStateChange('connecting', this.guest);
        } else {
          this.callbacks.onStateChange('waiting', null);
        }
      }
    };

    try {
      const offer = await pc.createOffer();
      if (this.pc !== pc) return;
      await pc.setLocalDescription(offer);
      this.send({ type: 'offer', sdp: pc.localDescription });
    } catch {
      this.callbacks.onStateChange('error', this.guest, 'Failed to create call offer');
    }
  }

  private async handleRemoteAnswer(sdp: RTCSessionDescriptionInit) {
    const pc = this.pc;
    if (!pc) return;
    try {
      if (pc.signalingState === 'have-local-offer') {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        while (this.pendingIce.length > 0) {
          const cand = this.pendingIce.shift();
          if (cand) {
            await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
        }
      }
    } catch {
      this.callbacks.onStateChange('error', this.guest, 'Failed to finalize guest connection');
    }
  }

  private async handleRemoteIce(candidate: RTCIceCandidateInit) {
    const pc = this.pc;
    if (!pc || !pc.remoteDescription) {
      this.pendingIce.push(candidate);
      return;
    }
    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // ignore stale candidate
    }
  }

  public setReturnVideoTrack(track: MediaStreamTrack | null) {
    this.returnVideoTrack = track;
    if (!this.returnVideoSender) return;
    const bw = resolveCallBandwidthOption(this.returnBandwidthId);
    const nextTrack = bw.maxBitrateKbps > 0 && track && track.readyState === 'live' ? track : null;
    this.returnVideoSender.replaceTrack(nextTrack).catch(() => {});
  }

  public setReturnAudioTrack(track: MediaStreamTrack | null) {
    this.returnAudioTrack = track;
    if (!this.returnAudioSender) return;
    const nextTrack = track && track.readyState === 'live' ? track : null;
    this.returnAudioSender.replaceTrack(nextTrack).catch(() => {});
  }

  public setReturnBandwidth(bandwidthId: string) {
    this.returnBandwidthId = bandwidthId || '720p-1200';
    if (!this.returnVideoSender) return;
    const bw = resolveCallBandwidthOption(this.returnBandwidthId);
    if (bw.maxBitrateKbps <= 0) {
      this.returnVideoSender.replaceTrack(null).catch(() => {});
      return;
    }
    const nextTrack =
      this.returnVideoTrack && this.returnVideoTrack.readyState === 'live'
        ? this.returnVideoTrack
        : null;
    this.returnVideoSender.replaceTrack(nextTrack).catch(() => {});
    const params = this.returnVideoSender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    params.encodings[0].maxBitrate = bw.maxBitrateKbps * 1000;
    params.encodings[0].maxFramerate = bw.maxFramerate || 30;
    this.returnVideoSender.setParameters(params).catch(() => {});
  }

  public setPassword(password: string | null) {
    this.roomPassword = password && password.trim() ? password.trim().slice(0, 64) : null;
    this.send({ type: 'set_password', password: this.roomPassword });
  }

  public kickGuest() {
    this.send({ type: 'kick' });
    this.closePeer();
    this.guest = null;
    this.callbacks.onRemoteStream(null, null);
    this.callbacks.onStateChange('waiting', null);
  }

  public reconnectGuest() {
    if (this.guest) {
      void this.startPeerNegotiation();
    } else {
      this.send({ type: 'reconnect' });
    }
  }

  private closePeer() {
    if (this.pc) {
      try {
        this.pc.ontrack = null;
        this.pc.onicecandidate = null;
        this.pc.onconnectionstatechange = null;
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }
    this.returnVideoSender = null;
    this.returnAudioSender = null;
    this.remoteStream = null;
    this.pendingIce = [];
  }

  private startPing() {
    this.stopPing();
    this.pingTimer = window.setInterval(() => {
      this.send({ type: 'ping' });
    }, 20000);
  }

  private stopPing() {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  public destroy() {
    this.destroyed = true;
    this.clearReconnectTimer();
    this.stopPing();
    this.closePeer();
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close(1000, 'Host closed slot');
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}

/**
 * Connects this Switchboard instance as a remote guest to another Switchboard
 * video call room (same server or remote Switchboard URL).
 */
export class VideoCallRemoteSession {
  public readonly roomId: string;
  public readonly targetUrl: string;
  private readonly callbacks: VideoCallHostCallbacks;
  private readonly wsBaseUrl: string;
  private readonly originUrl: string;
  private readonly callerName: string;
  private ws: WebSocket | null = null;
  private pc: RTCPeerConnection | null = null;
  private returnVideoTrack: MediaStreamTrack | null = null;
  private returnAudioTrack: MediaStreamTrack | null = null;
  private returnBandwidthId = '720p-1200';
  private roomPassword: string | null = null;
  private remoteStream: MediaStream | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private iceServers: RTCIceServer[] = DEFAULT_ICE_SERVERS;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private destroyed = false;
  private reconnectAttempts = 0;
  private readonly clientId: string;

  constructor(
    targetUrl: string,
    initialReturnTrack: MediaStreamTrack | null,
    callbacks: VideoCallHostCallbacks,
    options?: {
      password?: string | null;
      callerName?: string;
      returnBandwidthId?: string;
      returnAudioTrack?: MediaStreamTrack | null;
    }
  ) {
    this.targetUrl = targetUrl;
    const parsed = parseCallTargetUrl(targetUrl);
    this.roomId = parsed?.roomId || targetUrl;
    this.wsBaseUrl = parsed?.wsBaseUrl || '';
    this.originUrl = parsed?.originUrl || window.location.origin;
    this.returnVideoTrack = initialReturnTrack;
    this.returnAudioTrack = options?.returnAudioTrack ?? null;
    this.returnBandwidthId = options?.returnBandwidthId || '720p-1200';
    const resolvedPassword = options?.password?.trim() || parsed?.password?.trim() || '';
    this.roomPassword = resolvedPassword ? resolvedPassword.slice(0, 64) : null;
    this.callerName = (options?.callerName || 'Switchboard Remote').slice(0, 48);
    this.clientId = `sw-host-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    this.callbacks = callbacks;

    if (!parsed) {
      this.callbacks.onStateChange('error', null, 'Invalid Switchboard call link or room code.');
      return;
    }
    void this.init();
  }

  private async init() {
    try {
      const res = await fetch(`${this.originUrl}/api/call/ice-servers`, { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { iceServers?: RTCIceServer[] };
        if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
          this.iceServers = data.iceServers;
        }
      }
    } catch {
      this.iceServers = await fetchCallIceServers();
    }
    if (this.destroyed) return;
    this.connectSocket();
  }

  private send(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
      } catch {
        // ignore transient send errors
      }
    }
  }

  private connectSocket() {
    if (this.destroyed || !this.wsBaseUrl) return;
    this.clearReconnectTimer();
    this.callbacks.onStateChange('connecting', {
      id: this.clientId,
      name: this.callerName,
      camOn: Boolean(this.returnVideoTrack),
      micOn: Boolean(this.returnAudioTrack),
    });

    const params = new URLSearchParams({
      room: this.roomId,
      role: 'guest',
      name: this.callerName,
      clientId: this.clientId,
      reconnect: '1',
    });

    try {
      const ws = new WebSocket(`${this.wsBaseUrl}?${params.toString()}`);
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectAttempts = 0;
        this.startPing();
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            hostPresent?: boolean;
            present?: boolean;
            sdp?: RTCSessionDescriptionInit;
            candidate?: RTCIceCandidateInit;
            message?: string;
          };
          if (!msg || typeof msg.type !== 'string') return;

          if (msg.type === 'password_required') {
            if (this.roomPassword) {
              this.send({ type: 'auth', password: this.roomPassword, name: this.callerName });
            } else {
              this.callbacks.onStateChange('error', null, 'Password required for this remote call.');
              this.destroyed = true;
              ws.close(1000, 'Password required');
            }
          } else if (msg.type === 'auth_failed') {
            this.callbacks.onStateChange('error', null, msg.message || 'Incorrect remote call password.');
            this.destroyed = true;
            ws.close(1000, 'Auth failed');
          } else if (msg.type === 'ready') {
            this.send({
              type: 'state',
              name: this.callerName,
              camOn: Boolean(this.returnVideoTrack),
              micOn: Boolean(this.returnAudioTrack),
            });
            this.callbacks.onStateChange(
              msg.hostPresent ? 'connecting' : 'waiting',
              {
                id: this.roomId,
                name: this.callerName,
                camOn: Boolean(this.returnVideoTrack),
                micOn: Boolean(this.returnAudioTrack),
              }
            );
          } else if (msg.type === 'offer' && msg.sdp) {
            void this.handleHostOffer(msg.sdp);
          } else if (msg.type === 'ice' && msg.candidate) {
            void this.handleRemoteIce(msg.candidate);
          } else if (msg.type === 'host_presence') {
            if (!msg.present) {
              this.closePeer();
              this.callbacks.onRemoteStream(null, null);
              this.callbacks.onStateChange('waiting', null);
            }
          } else if (msg.type === 'link_deleted' || msg.type === 'kicked' || msg.type === 'room_full' || msg.type === 'error') {
            this.destroyed = true;
            this.closePeer();
            this.callbacks.onRemoteStream(null, null);
            this.callbacks.onStateChange('error', null, msg.message || 'Remote call disconnected.');
          }
        } catch {
          // ignore malformed message
        }
      };

      ws.onclose = () => {
        this.stopPing();
        if (this.destroyed) return;
        const delay = document.hidden
          ? 20000
          : Math.min(30000, 3000 * Math.pow(2, Math.min(4, this.reconnectAttempts)));
        this.reconnectAttempts += 1;
        this.reconnectTimer = window.setTimeout(() => this.connectSocket(), delay);
      };

      ws.onerror = () => {
        // close handles reconnect
      };
    } catch {
      this.callbacks.onStateChange('error', null, 'Failed to connect to remote Switchboard call.');
    }
  }

  private async handleHostOffer(sdp: RTCSessionDescriptionInit) {
    this.closePeer();
    this.pendingIce = [];
    this.callbacks.onStateChange('connecting', {
      id: this.roomId,
      name: this.callerName,
      camOn: true,
      micOn: true,
    });

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.pc = pc;
    this.remoteStream = new MediaStream();

    pc.ontrack = (event) => {
      if (!this.remoteStream) this.remoteStream = new MediaStream();
      const track = event.track;
      if (!this.remoteStream.getTracks().some((t) => t.id === track.id)) {
        this.remoteStream.addTrack(track);
      }
      this.callbacks.onRemoteStream(this.remoteStream, {
        id: this.roomId,
        name: this.callerName,
        camOn: true,
        micOn: true,
      });
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.send({ type: 'ice', candidate: event.candidate.toJSON() });
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      if (pc.connectionState === 'connected') {
        this.callbacks.onStateChange('live', {
          id: this.roomId,
          name: this.callerName,
          camOn: true,
          micOn: true,
        });
      } else if (pc.connectionState === 'failed') {
        this.callbacks.onStateChange('error', null, 'Peer connection failed.');
      }
    };

    try {
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const bw = resolveCallBandwidthOption(this.returnBandwidthId);

      // Attach our Switchboard return feed to the matching negotiated transceivers
      const transceivers = pc.getTransceivers();
      for (const tx of transceivers) {
        if (tx.receiver.track.kind === 'video' && bw.maxBitrateKbps > 0 && this.returnVideoTrack?.readyState === 'live') {
          await tx.sender.replaceTrack(this.returnVideoTrack).catch(() => {});
          const params = tx.sender.getParameters();
          if (!params.encodings || params.encodings.length === 0) params.encodings = [{}];
          params.encodings[0].maxBitrate = bw.maxBitrateKbps * 1000;
          params.encodings[0].maxFramerate = bw.maxFramerate || 30;
          await tx.sender.setParameters(params).catch(() => {});
        } else if (tx.receiver.track.kind === 'audio' && this.returnAudioTrack?.readyState === 'live') {
          await tx.sender.replaceTrack(this.returnAudioTrack).catch(() => {});
        }
      }

      while (this.pendingIce.length > 0) {
        const cand = this.pendingIce.shift();
        if (cand) await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.send({ type: 'answer', sdp: pc.localDescription });
    } catch {
      this.callbacks.onStateChange('error', null, 'Unable to answer remote call offer.');
    }
  }

  private async handleRemoteIce(candidate: RTCIceCandidateInit) {
    if (!this.pc || !this.pc.remoteDescription) {
      this.pendingIce.push(candidate);
      return;
    }
    try {
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // ignore stale candidate
    }
  }

  public setReturnVideoTrack(track: MediaStreamTrack | null) {
    this.returnVideoTrack = track;
    const pc = this.pc;
    if (!pc) return;
    const bw = resolveCallBandwidthOption(this.returnBandwidthId);
    const tx = pc.getTransceivers().find((t) => t.receiver.track.kind === 'video');
    if (tx) {
      tx.sender.replaceTrack(bw.maxBitrateKbps > 0 && track?.readyState === 'live' ? track : null).catch(() => {});
    }
  }

  public setReturnAudioTrack(track: MediaStreamTrack | null) {
    this.returnAudioTrack = track;
    const pc = this.pc;
    if (!pc) return;
    const tx = pc.getTransceivers().find((t) => t.receiver.track.kind === 'audio');
    if (tx) {
      tx.sender.replaceTrack(track?.readyState === 'live' ? track : null).catch(() => {});
    }
  }

  public setReturnBandwidth(bandwidthId: string) {
    this.returnBandwidthId = bandwidthId || '720p-1200';
    this.setReturnVideoTrack(this.returnVideoTrack);
  }

  public setPassword(password: string | null) {
    this.roomPassword = password && password.trim() ? password.trim().slice(0, 64) : null;
  }

  public kickGuest() {
    this.destroy();
  }

  public reconnectGuest() {
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close(1000, 'Reconnecting');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.destroyed = false;
    this.closePeer();
    this.connectSocket();
  }

  private closePeer() {
    if (this.pc) {
      try {
        this.pc.ontrack = null;
        this.pc.onicecandidate = null;
        this.pc.onconnectionstatechange = null;
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }
    this.remoteStream = null;
    this.pendingIce = [];
  }

  private startPing() {
    this.stopPing();
    this.pingTimer = window.setInterval(() => this.send({ type: 'ping' }), 20000);
  }

  private stopPing() {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  public destroy() {
    this.destroyed = true;
    this.clearReconnectTimer();
    this.stopPing();
    this.closePeer();
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close(1000, 'Disconnected');
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
