import {
  StreamConnectionState,
  StreamHealthState,
  StreamTransportMode,
} from '../types/broadcast';

export interface StartBroadcastStreamOptions {
  canvas: HTMLCanvasElement;
  audioStream: MediaStream | null;
  rtmpUrl: string;
  whipUrl?: string;
  transportMode?: StreamTransportMode;
  streamKey: string;
  fps: number;
  bitrateKbps: number;
  onStatus: (state: StreamConnectionState, message: string) => void;
  onHealth?: (health: StreamHealthState, detail?: string) => void;
}

export interface BroadcastStreamController {
  stop: () => Promise<void>;
  transport: 'whip' | 'rtmp';
}

async function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 1500): Promise<void> {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(() => {
      pc.removeEventListener('icegatheringstatechange', onChange);
      resolve();
    }, timeoutMs);
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') {
        window.clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', onChange);
        resolve();
      }
    };
    pc.addEventListener('icegatheringstatechange', onChange);
  });
}

export async function startBroadcastStream(
  opts: StartBroadcastStreamOptions
): Promise<BroadcastStreamController> {
  const {
    canvas,
    audioStream,
    rtmpUrl,
    whipUrl,
    transportMode = 'auto',
    streamKey,
    fps,
    bitrateKbps,
    onStatus,
    onHealth,
  } = opts;

  const targetWhip = (whipUrl || '').trim() || (rtmpUrl.trim().startsWith('http') ? rtmpUrl.trim() : '');
  const useWhip = transportMode === 'whip' || (transportMode === 'auto' && Boolean(targetWhip));

  const videoStream = canvas.captureStream(fps);
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
  if (audioStream) {
    tracks.push(...audioStream.getAudioTracks());
  }
  const combined = new MediaStream(tracks);

  if (useWhip) {
    if (!targetWhip) {
      throw new Error('Enter a WHIP ingest URL (https://...) in Stream Settings.');
    }
    onStatus('connecting', 'Negotiating WebRTC WHIP session...');
    const pc = new RTCPeerConnection();
    let resourceUrl: string | null = null;
    let stopped = false;

    tracks.forEach((track) => pc.addTrack(track, combined));

    const senders = pc.getSenders();
    for (const sender of senders) {
      if (sender.track?.kind === 'video') {
        try {
          const params = sender.getParameters();
          params.encodings = params.encodings?.length ? params.encodings : [{}];
          params.encodings[0].maxBitrate = bitrateKbps * 1000;
          await sender.setParameters(params);
        } catch {
          // Some browsers restrict maxBitrate mutation prior to negotiation
        }
      }
    }

    pc.onconnectionstatechange = () => {
      if (stopped) return;
      if (pc.connectionState === 'connected') {
        onStatus('live', 'WebRTC WHIP live');
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        onStatus('error', `WHIP connection ${pc.connectionState}`);
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGathering(pc);

    const headers: Record<string, string> = {
      'Content-Type': 'application/sdp',
    };
    if (streamKey.trim() && streamKey.trim() !== 'xxxx-xxxx-xxxx-xxxx' && streamKey.trim() !== 'stream-vertical-xxxx') {
      headers.Authorization = `Bearer ${streamKey.trim()}`;
    }

    const res = await fetch(targetWhip, {
      method: 'POST',
      headers,
      body: pc.localDescription?.sdp || offer.sdp,
    });

    if (!res.ok) {
      pc.close();
      videoStream.getTracks().forEach((t) => t.stop());
      throw new Error(`WHIP server returned ${res.status} ${res.statusText}`);
    }

    const locationHeader = res.headers.get('Location');
    if (locationHeader) {
      try {
        resourceUrl = new URL(locationHeader, targetWhip).toString();
      } catch {
        resourceUrl = null;
      }
    }

    const answerSdp = await res.text();
    await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
    let lastPacketsLost = 0;
    let lastPacketsSent = 0;
    let lastFramesDropped = 0;
    let statsTimer: number | null = window.setInterval(async () => {
      if (stopped || pc.connectionState !== 'connected') return;
      try {
        const stats = await pc.getStats();
        let packetsLost = 0;
        let packetsSent = 0;
        let framesDropped = 0;
        let rttMs = 0;
        stats.forEach((report) => {
          if (report.type === 'outbound-rtp' && report.kind === 'video') {
            packetsSent += Number(report.packetsSent || 0);
            framesDropped += Number(report.qualityLimitationDurations?.bandwidth ? 1 : 0);
          }
          if (report.type === 'remote-inbound-rtp' && report.kind === 'video') {
            packetsLost += Number(report.packetsLost || 0);
            rttMs = Math.max(rttMs, Number(report.roundTripTime || 0) * 1000);
          }
          if (report.type === 'candidate-pair' && report.state === 'succeeded') {
            rttMs = Math.max(rttMs, Number(report.currentRoundTripTime || 0) * 1000);
          }
        });
        const deltaLost = Math.max(0, packetsLost - lastPacketsLost);
        const deltaSent = Math.max(1, packetsSent - lastPacketsSent);
        const deltaDropped = Math.max(0, framesDropped - lastFramesDropped);
        lastPacketsLost = packetsLost;
        lastPacketsSent = packetsSent;
        lastFramesDropped = framesDropped;
        const lossRatio = deltaLost / deltaSent;
        if (lossRatio > 0.04 || rttMs > 350 || deltaDropped > 0) {
          onHealth?.('weak', `Loss ${(lossRatio * 100).toFixed(1)}% · RTT ${Math.round(rttMs)}ms`);
        } else {
          onHealth?.('strong', `RTT ${Math.round(rttMs)}ms`);
        }
      } catch {
        // ignore transient stats error
      }
    }, 2000);

    onStatus('live', 'WebRTC WHIP live');
    onHealth?.('strong', 'Connected');

    return {
      transport: 'whip',
      stop: async () => {
        stopped = true;
        if (statsTimer !== null) {
          window.clearInterval(statsTimer);
          statsTimer = null;
        }
        pc.close();
        videoStream.getTracks().forEach((t) => t.stop());
        if (resourceUrl) {
          try {
            await fetch(resourceUrl, { method: 'DELETE', headers });
          } catch {
            // ignore teardown errors
          }
        }
        onHealth?.('idle');
        onStatus('idle', 'WHIP stream stopped');
      },
    };
  }

  // RTMP Relay mode via backend WebSocket -> FFmpeg
  onStatus('connecting', 'Connecting to RTMP relay...');
  const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${wsProtocol}//${window.location.host}/ws/rtmp`);
  let recorder: MediaRecorder | null = null;
  let stopped = false;

  let lastChunkTs = performance.now();
  let bytesInWindow = 0;
  let lastHealthTs = performance.now();
  let healthTimer: number | null = null;

  const stopResources = () => {
    if (healthTimer !== null) {
      window.clearInterval(healthTimer);
      healthTimer = null;
    }
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    recorder = null;
    videoStream.getTracks().forEach((t) => t.stop());
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'stop' }));
      } catch {
        // ignore
      }
      ws.close();
    } else if (ws.readyState === WebSocket.CONNECTING) {
      ws.close();
    }
  };

  await new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      stopResources();
      onHealth?.('error', 'RTMP relay timed out');
      reject(new Error('Timed out connecting to RTMP relay.'));
    }, 5000);

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'start',
          rtmpUrl,
          streamKey,
          bitrateKbps,
          fps,
        })
      );

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';

      try {
        recorder = new MediaRecorder(combined, {
          mimeType,
          videoBitsPerSecond: bitrateKbps * 1000,
        });
        recorder.ondataavailable = async (ev) => {
          if (ev.data.size > 0 && ws.readyState === WebSocket.OPEN) {
            lastChunkTs = performance.now();
            bytesInWindow += ev.data.size;
            const buf = await ev.data.arrayBuffer();
            if (ws.readyState === WebSocket.OPEN) ws.send(buf);
          }
        };
        recorder.start(250);
        healthTimer = window.setInterval(() => {
          if (stopped || ws.readyState !== WebSocket.OPEN) return;
          const now = performance.now();
          const elapsedSec = Math.max(0.5, (now - lastHealthTs) / 1000);
          const actualKbps = Math.round(((bytesInWindow * 8) / 1000) / elapsedSec);
          bytesInWindow = 0;
          lastHealthTs = now;
          const stalled = now - lastChunkTs > 2000;
          const highBackpressure = ws.bufferedAmount > 512 * 1024;
          const lowBitrate = bitrateKbps > 0 && actualKbps > 0 && actualKbps < bitrateKbps * 0.45;
          if (stalled || highBackpressure || lowBitrate) {
            onHealth?.(
              'weak',
              highBackpressure
                ? 'High upload congestion / dropping frames'
                : stalled
                ? 'Encoder stalled / dropping frames'
                : `Low bitrate (${actualKbps} kbps)`
            );
          } else {
            onHealth?.('strong', `${actualKbps || bitrateKbps} kbps`);
          }
        }, 1500);
      } catch (err) {
        window.clearTimeout(timeout);
        stopResources();
        onHealth?.('error', 'MediaRecorder failed');
        reject(err instanceof Error ? err : new Error('MediaRecorder failed to start.'));
      }
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as { type?: string; state?: string; message?: string; health?: string };
        if (msg.type === 'status') {
          if (msg.state === 'live') {
            window.clearTimeout(timeout);
            onStatus('live', msg.message || 'RTMP stream live');
            onHealth?.('strong', msg.message || 'Strong connection');
            resolve();
          } else if (msg.state === 'error') {
            window.clearTimeout(timeout);
            const errMsg = msg.message || 'RTMP relay error';
            onStatus('error', errMsg);
            onHealth?.('error', errMsg);
            stopResources();
            reject(new Error(errMsg));
          } else if (msg.state === 'stopped' && !stopped) {
            onHealth?.('idle');
            onStatus('idle', msg.message || 'Stream stopped');
          }
        }
      } catch {
        // ignore non-json
      }
    };

    ws.onerror = () => {
      window.clearTimeout(timeout);
      if (!stopped) {
        onStatus('error', 'RTMP WebSocket connection failed');
        onHealth?.('error', 'WebSocket connection failed');
        stopResources();
        reject(new Error('RTMP WebSocket connection failed.'));
      }
    };

    ws.onclose = () => {
      window.clearTimeout(timeout);
      if (!stopped && recorder && recorder.state !== 'inactive') {
        onHealth?.('error', 'Connection closed unexpectedly');
        stopResources();
      }
    };
  });

  return {
    transport: 'rtmp',
    stop: async () => {
      stopped = true;
      stopResources();
      onHealth?.('idle');
      onStatus('idle', 'Stream ended');
    },
  };
}
