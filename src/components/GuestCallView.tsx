import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  RefreshCw,
  Video,
  AlertCircle,
  Loader2,
  SwitchCamera,
  Lock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  extractCallPasswordFromHash,
  fetchCallIceServers,
  getCallWsUrl,
} from '../engine/videoCallEngine';

type GuestPhase = 'lobby' | 'connecting' | 'connected' | 'left' | 'error';

function extractRoomId(): string {
  const pathParts = window.location.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
  if (pathParts[0] === 'call' && pathParts[1]) {
    try {
      return decodeURIComponent(pathParts[1]).trim();
    } catch {
      return pathParts[1].trim();
    }
  }
  const params = new URLSearchParams(window.location.search);
  return (params.get('room') || '').trim();
}

const VALID_ROOM_RE = /^[a-zA-Z0-9_-]{4,64}$/;

function getOrCreateGuestClientId(): string {
  try {
    const existing = sessionStorage.getItem('switchboard_guest_client_id');
    if (existing && VALID_ROOM_RE.test(existing)) return existing;
    const next = `tab-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    sessionStorage.setItem('switchboard_guest_client_id', next);
    return next;
  } catch {
    return `tab-${Math.random().toString(36).slice(2, 12)}`;
  }
}

export const GuestCallView: React.FC = () => {
  const [roomId] = useState<string>(() => extractRoomId());
  const isValidRoom = VALID_ROOM_RE.test(roomId);

  const [phase, setPhase] = useState<GuestPhase>(() => (isValidRoom ? 'lobby' : 'error'));
  const [errorMessage, setErrorMessage] = useState<string>(() =>
    isValidRoom ? '' : 'This guest invite link is missing or has an invalid room code.'
  );
  const [displayName, setDisplayName] = useState<string>(() => {
    try {
      return localStorage.getItem('switchboard_guest_name') || '';
    } catch {
      return '';
    }
  });
  const [camOn, setCamOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [hostPresent, setHostPresent] = useState(false);
  const [hasReturnVideo, setHasReturnVideo] = useState(false);
  const [hasReturnAudio, setHasReturnAudio] = useState(false);
  const [returnAudioMuted, setReturnAudioMuted] = useState(false);
  const [connStateText, setConnStateText] = useState('Connecting...');
  const [micLevel, setMicLevel] = useState(0);
  const [mediaError, setMediaError] = useState('');
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [selectedAudioId, setSelectedAudioId] = useState('');
  const [requiresPassword, setRequiresPassword] = useState(false);
  const [callPassword, setCallPassword] = useState<string>(() => {
    const fromHash = extractCallPasswordFromHash(window.location.hash);
    if (fromHash) {
      try {
        sessionStorage.setItem(`switchboard_call_pwd_${roomId}`, fromHash);
        // Strip fragment from the visible URL bar after caching in this tab
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      } catch {
        // ignore storage/history errors
      }
      return fromHash;
    }
    try {
      const fromQuery = new URLSearchParams(window.location.search).get('pwd') || '';
      if (fromQuery.trim()) {
        return fromQuery.trim().slice(0, 64);
      }
      return sessionStorage.getItem(`switchboard_call_pwd_${roomId}`) || '';
    } catch {
      return '';
    }
  });
  const [passwordError, setPasswordError] = useState('');

  const selfVideoRef = useRef<HTMLVideoElement | null>(null);
  const returnVideoRef = useRef<HTMLVideoElement | null>(null);
  const returnStreamRef = useRef<MediaStream | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const iceServersRef = useRef<RTCIceServer[]>([
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ]);
  const pingTimerRef = useRef<number | null>(null);
  const meterCleanupRef = useRef<(() => void) | null>(null);
  const clientIdRef = useRef<string>(getOrCreateGuestClientId());
  const camOnRef = useRef(camOn);
  const micOnRef = useRef(micOn);
  const displayNameRef = useRef(displayName);
  const phaseRef = useRef(phase);
  const callPasswordRef = useRef(callPassword);

  camOnRef.current = camOn;
  micOnRef.current = micOn;
  displayNameRef.current = displayName;
  phaseRef.current = phase;
  callPasswordRef.current = callPassword;

  const stopMeter = useCallback(() => {
    if (meterCleanupRef.current) {
      meterCleanupRef.current();
      meterCleanupRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const startMicMeter = useCallback(
    (stream: MediaStream) => {
      stopMeter();
      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) return;
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        let raf = 0;
        let active = true;
        const tick = () => {
          if (!active) return;
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length / 180;
          setMicLevel(Math.min(1, avg));
          raf = requestAnimationFrame(tick);
        };
        tick();
        meterCleanupRef.current = () => {
          active = false;
          if (raf) cancelAnimationFrame(raf);
          src.disconnect();
          void ctx.close().catch(() => {});
        };
      } catch {
        // ignore audio meter errors on restricted browsers
      }
    },
    [stopMeter]
  );

  const attachSelfPreview = useCallback((stream: MediaStream | null) => {
    const vid = selfVideoRef.current;
    if (!vid) return;
    vid.srcObject = stream;
    if (stream) {
      vid.play().catch(() => {});
    }
  }, []);

  const stopLocalMedia = useCallback(() => {
    stopMeter();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    attachSelfPreview(null);
  }, [attachSelfPreview, stopMeter]);

  const acquireLocalMedia = useCallback(
    async (opts?: { videoId?: string; audioId?: string; facing?: 'user' | 'environment' }) => {
      setMediaError('');
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setMediaError('Camera and microphone access requires HTTPS or localhost.');
          return null;
        }
        const videoConstraints: MediaTrackConstraints = opts?.videoId
          ? { deviceId: { exact: opts.videoId }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : {
              facingMode: opts?.facing || facingMode,
              width: { ideal: 1280 },
              height: { ideal: 720 },
            };
        const audioConstraints: MediaTrackConstraints | boolean = opts?.audioId
          ? { deviceId: { exact: opts.audioId }, echoCancellation: true, noiseSuppression: true }
          : { echoCancellation: true, noiseSuppression: true };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: audioConstraints,
        });

        // Swap out previous stream cleanly
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach((t) => t.stop());
        }
        stream.getVideoTracks().forEach((t) => {
          t.enabled = camOnRef.current;
        });
        stream.getAudioTracks().forEach((t) => {
          t.enabled = micOnRef.current;
        });
        localStreamRef.current = stream;
        attachSelfPreview(stream);
        startMicMeter(stream);

        // If already in an active call, replace outgoing tracks seamlessly
        if (pcRef.current) {
          const senders = pcRef.current.getSenders();
          const newVid = stream.getVideoTracks()[0];
          const newAud = stream.getAudioTracks()[0];
          const vidSender = senders.find((s) => s.track?.kind === 'video');
          const audSender = senders.find((s) => s.track?.kind === 'audio');
          if (vidSender && newVid) vidSender.replaceTrack(newVid).catch(() => {});
          if (audSender && newAud) audSender.replaceTrack(newAud).catch(() => {});
        }

        // Refresh device list after permission grant so labels are visible
        const devices = await navigator.mediaDevices.enumerateDevices();
        setVideoDevices(devices.filter((d) => d.kind === 'videoinput'));
        setAudioDevices(devices.filter((d) => d.kind === 'audioinput'));
        return stream;
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Please allow camera and microphone access in your browser to join.'
            : 'Could not access your camera or microphone. Check that no other app is using it.';
        setMediaError(msg);
        return null;
      }
    },
    [attachSelfPreview, facingMode, startMicMeter]
  );

  // Check if invite link is still active before initializing preview camera in lobby
  useEffect(() => {
    if (!isValidRoom) return;
    let cancelled = false;
    void (async () => {
      try {
        const checkRes = await fetch(`/api/call/check/${encodeURIComponent(roomId)}`, {
          cache: 'no-store',
        });
        if (checkRes.ok) {
          const check = (await checkRes.json()) as {
            valid?: boolean;
            revoked?: boolean;
            requiresPassword?: boolean;
            message?: string;
          };
          if (!cancelled && (check.revoked || check.valid === false)) {
            setErrorMessage(
              check.message || 'This invite link has been deleted and is no longer active.'
            );
            setPhase('error');
            return;
          }
          if (!cancelled && check.requiresPassword) {
            setRequiresPassword(true);
          }
        }
      } catch {
        // continue gracefully if check fails transiently
      }
      if (cancelled) return;
      void fetchCallIceServers().then((servers) => {
        iceServersRef.current = servers;
      });
      void acquireLocalMedia();
    })();
    return () => {
      cancelled = true;
      stopLocalMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isValidRoom, roomId]);

  // Re-attach self preview element when switching between lobby and connected layouts
  useEffect(() => {
    if (localStreamRef.current) {
      attachSelfPreview(localStreamRef.current);
    }
  }, [phase, attachSelfPreview]);

  const sendSignal = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify(payload));
      } catch {
        // ignore transient send errors
      }
    }
  }, []);

  const attachReturnFeed = useCallback(() => {
    const vid = returnVideoRef.current;
    const stream = returnStreamRef.current;
    if (!vid || !stream) return;
    if (vid.srcObject !== stream) {
      vid.srcObject = stream;
    }
    const p = vid.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        // Fallback to muted autoplay if browser blocks unmuted return audio before interaction
        vid.muted = true;
        setReturnAudioMuted(true);
        vid.play().catch(() => {});
      });
    }
  }, []);

  // Re-attach return stream element whenever layout phase or return tracks update
  useEffect(() => {
    if ((phase === 'connecting' || phase === 'connected') && returnStreamRef.current) {
      attachReturnFeed();
    }
  }, [phase, hasReturnVideo, hasReturnAudio, attachReturnFeed]);

  const closePeer = useCallback(() => {
    if (pcRef.current) {
      try {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }
    pendingIceRef.current = [];
    returnStreamRef.current = null;
    setHasReturnVideo(false);
    setHasReturnAudio(false);
    if (returnVideoRef.current) {
      returnVideoRef.current.srcObject = null;
    }
  }, []);

  const stopPing = useCallback(() => {
    if (pingTimerRef.current !== null) {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
  }, []);

  const disconnectCall = useCallback(
    (nextPhase: GuestPhase, message?: string) => {
      stopPing();
      closePeer();
      if (wsRef.current) {
        try {
          wsRef.current.onclose = null;
          wsRef.current.close(1000, 'Guest left');
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      if (message) setErrorMessage(message);
      setPhase(nextPhase);
    },
    [closePeer, stopPing]
  );

  // Clean up sockets/peer immediately on page refresh/unload so the link reconnects cleanly
  useEffect(() => {
    const handleUnload = () => {
      if (wsRef.current) {
        try {
          wsRef.current.onclose = null;
          wsRef.current.close(1000, 'Page refreshed');
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
      stopPing();
      closePeer();
      handleUnload();
    };
  }, [closePeer, stopPing]);

  const registerRemoteTrack = useCallback(
    (track: MediaStreamTrack) => {
      if (!returnStreamRef.current) {
        returnStreamRef.current = new MediaStream();
      }
      if (!returnStreamRef.current.getTracks().some((t) => t.id === track.id)) {
        returnStreamRef.current.addTrack(track);
      }
      attachReturnFeed();
      if (track.kind === 'video') {
        const updateLive = () => {
          setHasReturnVideo(track.readyState === 'live');
          attachReturnFeed();
        };
        track.onunmute = updateLive;
        track.onended = () => setHasReturnVideo(false);
        track.onmute = () => {
          // Only drop standby state if track has truly ended; avoid blanking briefly muted canvas tracks
          if (track.readyState !== 'live') setHasReturnVideo(false);
        };
        if (track.readyState === 'live') {
          setHasReturnVideo(true);
        }
      } else if (track.kind === 'audio') {
        track.onunmute = () => {
          setHasReturnAudio(track.readyState === 'live');
          attachReturnFeed();
        };
        track.onended = () => setHasReturnAudio(false);
        if (track.readyState === 'live') {
          setHasReturnAudio(true);
        }
      }
    },
    [attachReturnFeed]
  );

  const handleHostOffer = useCallback(
    async (sdp: RTCSessionDescriptionInit) => {
      closePeer();
      setConnStateText('Connecting video...');
      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      pcRef.current = pc;

      // Attach listeners BEFORE setRemoteDescription so WebRTC never drops initial ontrack events
      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          for (const t of event.streams[0].getTracks()) {
            registerRemoteTrack(t);
          }
        }
        registerRemoteTrack(event.track);
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal({ type: 'ice', candidate: event.candidate.toJSON() });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pcRef.current !== pc) return;
        const st = pc.connectionState;
        if (st === 'connected') {
          setConnStateText('Connected to Studio');
          setPhase('connected');
          // Ensure any received return tracks are bound and playing once ICE connects
          for (const receiver of pc.getReceivers()) {
            if (receiver.track && receiver.track.readyState === 'live') {
              registerRemoteTrack(receiver.track);
            }
          }
        } else if (st === 'connecting' || st === 'new') {
          setConnStateText('Connecting...');
        } else if (st === 'failed') {
          setConnStateText('Connection failed — retrying when host is ready');
        } else if (st === 'disconnected') {
          setConnStateText('Reconnecting...');
        }
      };

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      } catch {
        setConnStateText('Connection error');
        return;
      }

      // Safety net: register any live receiver tracks already negotiated in the offer
      for (const receiver of pc.getReceivers()) {
        if (receiver.track && receiver.track.readyState === 'live') {
          registerRemoteTrack(receiver.track);
        }
      }

      const stream = localStreamRef.current;
      if (stream) {
        const vidTrack = stream.getVideoTracks()[0];
        const audTrack = stream.getAudioTracks()[0];
        for (const tx of pc.getTransceivers()) {
          if (tx.receiver.track.kind === 'video' && vidTrack) {
            await tx.sender.replaceTrack(vidTrack).catch(() => {});
            try {
              tx.direction = 'sendrecv';
            } catch {
              // ignore unsupported direction mutation
            }
          } else if (tx.receiver.track.kind === 'audio' && audTrack) {
            await tx.sender.replaceTrack(audTrack).catch(() => {});
            try {
              tx.direction = 'sendrecv';
            } catch {
              // ignore unsupported direction mutation
            }
          }
        }
      }

      while (pendingIceRef.current.length > 0) {
        const cand = pendingIceRef.current.shift();
        if (cand) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
      }

      try {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendSignal({ type: 'answer', sdp: pc.localDescription });
        sendSignal({
          type: 'state',
          name: displayNameRef.current.trim() || 'Guest',
          camOn: camOnRef.current,
          micOn: micOnRef.current,
        });
      } catch {
        setConnStateText('Failed to answer studio offer');
      }
    },
    [closePeer, registerRemoteTrack, sendSignal]
  );

  const handleJoin = async (reconnect = false) => {
    const cleanName = displayName.trim().slice(0, 48) || 'Guest';
    try {
      localStorage.setItem('switchboard_guest_name', cleanName);
    } catch {
      // ignore storage errors
    }

    // Close any prior socket/peer cleanly before reconnecting
    stopPing();
    closePeer();
    if (wsRef.current) {
      try {
        wsRef.current.onclose = null;
        wsRef.current.close(1000, 'Reconnecting');
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    if (!localStreamRef.current) {
      const stream = await acquireLocalMedia({
        videoId: selectedVideoId || undefined,
        audioId: selectedAudioId || undefined,
      });
      if (!stream) return;
    }

    setErrorMessage('');
    setPasswordError('');
    if (requiresPassword && !callPassword.trim()) {
      setPasswordError('Enter the call password to join.');
      return;
    }
    if (callPassword.trim()) {
      try {
        sessionStorage.setItem(`switchboard_call_pwd_${roomId}`, callPassword.trim());
      } catch {
        // ignore
      }
    }
    setPhase('connecting');
    setConnStateText(reconnect ? 'Reconnecting to studio...' : 'Joining studio room...');

    const ws = new WebSocket(
      getCallWsUrl(roomId, 'guest', {
        name: cleanName,
        clientId: clientIdRef.current,
        reconnect,
      })
    );
    wsRef.current = ws;

    ws.onopen = () => {
      stopPing();
      pingTimerRef.current = window.setInterval(() => {
        sendSignal({ type: 'ping' });
      }, 20000);
      if (callPasswordRef.current.trim()) {
        sendSignal({
          type: 'auth',
          password: callPasswordRef.current.trim(),
          name: cleanName,
        });
      }
      sendSignal({
        type: 'state',
        name: cleanName,
        camOn: camOnRef.current,
        micOn: micOnRef.current,
      });
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as {
          type?: string;
          hostPresent?: boolean;
          present?: boolean;
          locked?: boolean;
          sdp?: RTCSessionDescriptionInit;
          candidate?: RTCIceCandidateInit;
          message?: string;
        };
        if (!msg || typeof msg.type !== 'string') return;

        if (msg.type === 'password_required') {
          setRequiresPassword(true);
          if (callPasswordRef.current.trim()) {
            sendSignal({
              type: 'auth',
              password: callPasswordRef.current.trim(),
              name: cleanName,
            });
          } else {
            setPasswordError(msg.message || 'Enter the call password to join.');
            disconnectCall('lobby');
          }
        } else if (msg.type === 'auth_failed') {
          setRequiresPassword(true);
          setPasswordError(msg.message || 'Incorrect call password.');
          if (msg.locked) {
            disconnectCall('error', msg.message || 'Too many incorrect password attempts.');
          } else {
            disconnectCall('lobby');
          }
        } else if (msg.type === 'ready') {
          setPasswordError('');
          const present = Boolean(msg.hostPresent);
          setHostPresent(present);
          setConnStateText(present ? 'Waiting for studio to connect...' : 'Waiting for studio host...');
          setPhase('connected');
        } else if (msg.type === 'host_presence') {
          const present = Boolean(msg.present);
          setHostPresent(present);
          if (!present) {
            closePeer();
            setConnStateText('Studio host disconnected — waiting...');
          } else {
            setConnStateText('Studio host online — connecting...');
          }
        } else if (msg.type === 'offer' && msg.sdp) {
          void handleHostOffer(msg.sdp);
        } else if (msg.type === 'ice' && msg.candidate) {
          if (pcRef.current && pcRef.current.remoteDescription) {
            void pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
          } else {
            pendingIceRef.current.push(msg.candidate);
          }
        } else if (msg.type === 'replaced') {
          disconnectCall('left', msg.message || 'This call was resumed in another refreshed tab.');
        } else if (msg.type === 'link_deleted') {
          stopLocalMedia();
          disconnectCall(
            'error',
            msg.message || 'This invite link has been deleted and is no longer active.'
          );
        } else if (msg.type === 'kicked') {
          disconnectCall('left', msg.message || 'You were disconnected by the studio host.');
        } else if (msg.type === 'room_full') {
          disconnectCall('error', msg.message || 'This guest link is already in use by another guest.');
        } else if (msg.type === 'error') {
          disconnectCall('error', msg.message || 'Unable to join this guest call.');
        }
      } catch {
        // ignore malformed message
      }
    };

    ws.onclose = () => {
      stopPing();
      if (phaseRef.current === 'connecting' || phaseRef.current === 'connected') {
        setHostPresent(false);
        setConnStateText('Connection lost. Please rejoin.');
        setPhase('left');
      }
    };

    ws.onerror = () => {
      // handled by close
    };
  };

  const toggleCam = () => {
    const next = !camOn;
    setCamOn(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    sendSignal({ type: 'state', camOn: next, micOn: micOnRef.current });
  };

  const toggleMic = () => {
    const next = !micOn;
    setMicOn(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    sendSignal({ type: 'state', camOn: camOnRef.current, micOn: next });
  };

  const flipCamera = () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    setSelectedVideoId('');
    void acquireLocalMedia({ facing: nextFacing, audioId: selectedAudioId || undefined });
  };

  return (
    <div className="min-h-screen w-screen bg-[#070B14] text-zinc-100 flex flex-col">
      {/* Header */}
      <header className="shrink-0 flex items-center justify-between px-4 py-2.5 bg-[#0D1322] border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-md bg-gradient-to-b from-sky-400 via-blue-600 to-blue-800 border border-sky-300/50 flex items-center justify-center text-white font-display font-extrabold text-[17px] leading-none">
            s
          </span>
          <div className="leading-tight">
            <div className="text-sm font-semibold text-white">Switchboard Guest Call</div>
            <div className="text-[10.5px] font-mono text-zinc-400">
              {isValidRoom ? `Room: ${roomId}` : 'Invalid invite link'}
            </div>
          </div>
        </div>

        {(phase === 'connecting' || phase === 'connected') && (
          <div
            className={`px-2.5 py-1 rounded-full border text-[11px] font-medium flex items-center gap-1.5 ${
              hostPresent && connStateText.includes('Connected')
                ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                hostPresent && connStateText.includes('Connected')
                  ? 'bg-emerald-400 animate-pulse'
                  : 'bg-amber-400 animate-pulse'
              }`}
            />
            <span>{connStateText}</span>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 overflow-y-auto">
        {phase === 'error' && (
          <div className="w-full max-w-md bg-[#0D1322] border border-rose-500/45 rounded-xl p-6 text-center space-y-4">
            <AlertCircle className="w-10 h-10 text-rose-400 mx-auto" />
            <h1 className="text-lg font-semibold text-white">Cannot Join Call</h1>
            <p className="text-sm text-zinc-300">{errorMessage}</p>
            {isValidRoom && (
              <button
                type="button"
                onClick={() => {
                  setErrorMessage('');
                  setPhase('lobby');
                }}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Try Again</span>
              </button>
            )}
          </div>
        )}

        {phase === 'left' && (
          <div className="w-full max-w-md bg-[#0D1322] border border-white/15 rounded-xl p-6 text-center space-y-4">
            <PhoneOff className="w-10 h-10 text-zinc-400 mx-auto" />
            <h1 className="text-lg font-semibold text-white">You Left the Call</h1>
            <p className="text-sm text-zinc-300">
              {errorMessage || 'Your camera and microphone have been disconnected from the studio.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setErrorMessage('');
                setPhase('lobby');
              }}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
            >
              <Video className="w-4 h-4" />
              <span>Rejoin Studio Call</span>
            </button>
          </div>
        )}

        {phase === 'lobby' && (
          <div className="w-full max-w-3xl grid grid-cols-1 md:grid-cols-[1.35fr_1fr] gap-4 bg-[#0D1322] border border-white/12 rounded-xl p-4 shadow-2xl">
            {/* Self preview */}
            <div className="flex flex-col gap-2">
              <div className="relative aspect-video bg-black rounded-lg overflow-hidden border border-white/10">
                <video
                  ref={selfVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''} ${
                    camOn ? 'opacity-100' : 'opacity-0'
                  }`}
                />
                {!camOn && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-zinc-400 gap-2">
                    <CameraOff className="w-9 h-9" />
                    <span className="text-xs">Camera is turned off</span>
                  </div>
                )}

                <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleMic}
                    aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
                    className={`p-2.5 rounded-full border transition-colors ${
                      micOn
                        ? 'bg-zinc-900/90 hover:bg-zinc-800 border-white/20 text-white'
                        : 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white'
                    }`}
                  >
                    {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={toggleCam}
                    aria-label={camOn ? 'Turn off camera' : 'Turn on camera'}
                    className={`p-2.5 rounded-full border transition-colors ${
                      camOn
                        ? 'bg-zinc-900/90 hover:bg-zinc-800 border-white/20 text-white'
                        : 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white'
                    }`}
                  >
                    {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                  </button>
                  {videoDevices.length > 1 && (
                    <button
                      type="button"
                      onClick={flipCamera}
                      aria-label="Switch camera"
                      className="p-2.5 rounded-full border bg-zinc-900/90 hover:bg-zinc-800 border-white/20 text-white transition-colors"
                    >
                      <SwitchCamera className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Mic level indicator */}
              <div className="flex items-center gap-2 px-1">
                <Mic className={`w-3.5 h-3.5 ${micOn ? 'text-emerald-400' : 'text-zinc-500'}`} />
                <div className="flex-1 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-75"
                    style={{ width: `${micOn ? Math.round(micLevel * 100) : 0}%` }}
                  />
                </div>
                <span className="text-[10px] font-mono text-zinc-400">
                  {micOn ? 'MIC LIVE' : 'MUTED'}
                </span>
              </div>

              {mediaError && (
                <div className="px-3 py-2 rounded-lg bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{mediaError}</span>
                </div>
              )}
            </div>

            {/* Join controls */}
            <div className="flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div>
                  <h1 className="text-base font-semibold text-white">Ready to join the studio?</h1>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Enter your name and check your camera and mic before going live.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                    Your Name
                  </label>
                  <input
                    type="text"
                    maxLength={48}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Pastor James / Guest 1"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleJoin();
                    }}
                    className="w-full px-3 py-2 text-sm bg-zinc-950 border border-white/15 rounded-lg text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                {requiresPassword && (
                  <div>
                    <label className="flex items-center gap-1.5 text-[11px] font-medium text-amber-300 mb-1">
                      <Lock className="w-3 h-3" />
                      <span>Call Password</span>
                    </label>
                    <input
                      type="password"
                      maxLength={64}
                      value={callPassword}
                      onChange={(e) => {
                        setCallPassword(e.target.value);
                        if (passwordError) setPasswordError('');
                      }}
                      placeholder="Enter call password from studio host"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleJoin();
                      }}
                      className="w-full px-3 py-2 text-sm bg-zinc-950 border border-amber-500/45 rounded-lg text-white focus:outline-none focus:border-amber-400"
                    />
                    {passwordError && (
                      <p className="mt-1 text-[11px] text-rose-300">{passwordError}</p>
                    )}
                  </div>
                )}

                {videoDevices.length > 0 && (
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                      Camera
                    </label>
                    <select
                      value={selectedVideoId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedVideoId(val);
                        void acquireLocalMedia({
                          videoId: val || undefined,
                          audioId: selectedAudioId || undefined,
                        });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-zinc-950 border border-white/15 rounded-lg text-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="">Default Camera</option>
                      {videoDevices.map((d, idx) => (
                        <option key={d.deviceId || idx} value={d.deviceId}>
                          {d.label || `Camera ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {audioDevices.length > 0 && (
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                      Microphone
                    </label>
                    <select
                      value={selectedAudioId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedAudioId(val);
                        void acquireLocalMedia({
                          videoId: selectedVideoId || undefined,
                          audioId: val || undefined,
                        });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-zinc-950 border border-white/15 rounded-lg text-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="">Default Microphone</option>
                      {audioDevices.map((d, idx) => (
                        <option key={d.deviceId || idx} value={d.deviceId}>
                          {d.label || `Microphone ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleJoin()}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-lg"
              >
                <Radio className="w-4 h-4" />
                <span>Join Studio Call</span>
              </button>
            </div>
          </div>
        )}

        {(phase === 'connecting' || phase === 'connected') && (
          <div className="w-full max-w-5xl flex flex-col gap-3">
            {/* Return Feed + Self View PiP */}
            <div className="relative aspect-video w-full bg-black rounded-xl overflow-hidden border border-white/12 shadow-2xl">
              <video
                ref={returnVideoRef}
                autoPlay
                playsInline
                muted={returnAudioMuted}
                onLoadedMetadata={() => {
                  setHasReturnVideo(true);
                  attachReturnFeed();
                }}
                className={`w-full h-full object-contain ${
                  hasReturnVideo ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {!hasReturnVideo && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 gap-2 bg-[#0B101D]">
                  {phase === 'connecting' ? (
                    <Loader2 className="w-8 h-8 text-blue-400 animate-spin" />
                  ) : (
                    <Radio className="w-8 h-8 text-blue-400" />
                  )}
                  <div className="text-base font-medium text-white">
                    {hostPresent ? 'Studio Return Feed Standby' : 'Waiting for Studio Host...'}
                  </div>
                  <div className="text-xs text-zinc-400 max-w-sm">
                    Your camera and microphone are ready. Keep this tab open and the producer can take you live anytime.
                  </div>
                </div>
              )}

              <div className="absolute top-3 left-3 flex items-center gap-2">
                <div className="px-2 py-0.5 rounded bg-black/70 border border-white/15 text-[10px] font-mono text-zinc-200 uppercase tracking-wider">
                  {hasReturnVideo ? 'Studio Return Feed' : 'Green Room'}
                </div>
                {(hasReturnVideo || hasReturnAudio) && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !returnAudioMuted;
                      setReturnAudioMuted(next);
                      if (returnVideoRef.current) {
                        returnVideoRef.current.muted = next;
                        returnVideoRef.current.play().catch(() => {});
                      }
                    }}
                    className="px-2 py-0.5 rounded bg-black/70 hover:bg-black/90 border border-white/15 text-[10px] font-medium text-zinc-100 flex items-center gap-1 transition-colors"
                  >
                    {returnAudioMuted ? (
                      <>
                        <VolumeX className="w-3 h-3 text-amber-300" />
                        <span>Unmute Return</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3 h-3 text-emerald-400" />
                        <span>Return Audio</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Guest Self View PiP */}
              <div className="absolute bottom-3 right-3 w-40 sm:w-52 aspect-video rounded-lg overflow-hidden bg-zinc-950 border-2 border-blue-500/70 shadow-2xl">
                <video
                  ref={selfVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''} ${
                    camOn ? 'opacity-100' : 'opacity-0'
                  }`}
                />
                {!camOn && (
                  <div className="absolute inset-0 flex items-center justify-center text-zinc-400">
                    <CameraOff className="w-5 h-5" />
                  </div>
                )}
                <div className="absolute bottom-1 left-1.5 right-1.5 flex items-center justify-between text-[10px] font-medium text-white drop-shadow">
                  <span className="truncate bg-black/65 px-1.5 py-0.5 rounded">
                    {displayName.trim() || 'You'}
                  </span>
                  {!micOn && (
                    <span className="bg-rose-600/90 p-0.5 rounded">
                      <MicOff className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Control Dock */}
            <div className="flex items-center justify-center gap-3 py-1">
              <button
                type="button"
                onClick={toggleMic}
                className={`px-4 py-2 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-colors ${
                  micOn
                    ? 'bg-[#121B30] hover:bg-[#1B2846] border-white/15 text-white'
                    : 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white'
                }`}
              >
                {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                <span>{micOn ? 'Mute' : 'Unmute'}</span>
              </button>

              <button
                type="button"
                onClick={toggleCam}
                className={`px-4 py-2 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-colors ${
                  camOn
                    ? 'bg-[#121B30] hover:bg-[#1B2846] border-white/15 text-white'
                    : 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white'
                }`}
              >
                {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                <span>{camOn ? 'Stop Cam' : 'Start Cam'}</span>
              </button>

              {videoDevices.length > 1 && (
                <button
                  type="button"
                  onClick={flipCamera}
                  className="px-3.5 py-2 rounded-lg border bg-[#121B30] hover:bg-[#1B2846] border-white/15 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <SwitchCamera className="w-4 h-4" />
                  <span>Flip</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleJoin(true)}
                title="Refresh connection to studio"
                className="px-3.5 py-2 rounded-lg border bg-[#121B30] hover:bg-[#1B2846] border-white/15 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Reconnect</span>
              </button>

              <button
                type="button"
                onClick={() => disconnectCall('left', 'You left the studio call.')}
                className="px-4 py-2 rounded-lg border bg-rose-700 hover:bg-rose-600 border-rose-400/70 text-white text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <PhoneOff className="w-4 h-4" />
                <span>Leave</span>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
