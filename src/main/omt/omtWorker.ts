import {
  OMT_FRAME_TYPE_AUDIO,
  OMT_FRAME_TYPE_METADATA,
  OMT_FRAME_TYPE_VIDEO,
  OMT_PREFERRED_VIDEO_BGRA,
  OMT_QUALITY_DEFAULT,
  OmtHandle,
  OmtLibraryMissingError,
  OmtNativeBinding,
  resolveOmtLibraryPaths,
} from './omtBinding';

interface WorkerPortLike {
  on: (event: 'message', listener: (ev: { data: unknown; ports?: WorkerMessagePort[] }) => void) => void;
  postMessage: (msg: unknown, transfer?: ArrayBuffer[]) => void;
}

interface WorkerMessagePort {
  postMessage: (msg: unknown, transfer?: ArrayBuffer[]) => void;
  on?: (event: 'message', listener: (ev: { data: unknown }) => void) => void;
  start?: () => void;
  close?: () => void;
}

type WorkerCommand =
  | { cmd: 'discover'; reqId: string; discoveryServer?: string }
  | { cmd: 'setDiscoveryServer'; server: string }
  | { cmd: 'startReceiver'; id: string; source: string; discoveryServer?: string }
  | { cmd: 'stopReceiver'; id: string }
  | { cmd: 'startSender'; id: string; name: string; quality?: number }
  | {
      cmd: 'sendFrame';
      id: string;
      width: number;
      height: number;
      fps?: number;
      buffer: ArrayBuffer;
    }
  | {
      cmd: 'sendAudio';
      id: string;
      sampleRate?: number;
      channels?: number;
      samplesPerChannel: number;
      buffer: ArrayBuffer;
    }
  | { cmd: 'stop' }
  | { cmd: 'status'; reqId?: string };

interface ActiveReceiver {
  id: string;
  source: string;
  handle: OmtHandle;
  port: WorkerMessagePort | null;
  running: boolean;
  videoInFlight: boolean;
  droppedFrames: number;
  deliveredFrames: number;
  lastFpsTs: number;
  lastStatsTs: number;
  fps: number;
}

interface ActiveSender {
  id: string;
  name: string;
  handle: OmtHandle;
}

const parentPort: WorkerPortLike | undefined = (
  process as NodeJS.Process & { parentPort?: WorkerPortLike }
).parentPort;

let binding: OmtNativeBinding | null = null;
let bindingError: string | null = null;
const receivers = new Map<string, ActiveReceiver>();
const senders = new Map<string, ActiveSender>();

function emitMain(msg: Record<string, unknown>) {
  try {
    parentPort?.postMessage(msg);
  } catch {
    // ignore closed parent port during shutdown
  }
}

function ensureBinding(): OmtNativeBinding {
  if (binding) return binding;
  try {
    binding = OmtNativeBinding.load();
    bindingError = null;
    emitMain({
      type: 'bindingStatus',
      available: true,
      paths: binding.paths,
    });
    return binding;
  } catch (err) {
    const message =
      err instanceof OmtLibraryMissingError
        ? err.message
        : err instanceof Error
        ? err.message
        : String(err);
    bindingError = message;
    emitMain({
      type: 'bindingStatus',
      available: false,
      error: message,
      paths: resolveOmtLibraryPaths(),
    });
    throw err;
  }
}

function postToReceiverPort(rec: ActiveReceiver, msg: Record<string, unknown>, transfer?: ArrayBuffer[]) {
  if (!rec.port) return;
  try {
    rec.port.postMessage(msg, transfer);
  } catch {
    // receiver port closed
  }
}

/**
 * Normalizes source input so both discovered names and direct omt://host:port
 * URIs are accepted cleanly by libomt.
 */
function normalizeSourceAddress(source: string): string {
  const trimmed = (source || '').trim();
  if (!trimmed) return '';
  if (/^omt:\/\//i.test(trimmed)) return trimmed;
  return trimmed;
}

/**
 * Separate asynchronous video & audio polling loops per receiver so slow
 * video decoding or renderer backpressure never blocks 48 kHz audio delivery.
 */
function startReceiverLoops(b: OmtNativeBinding, rec: ActiveReceiver) {
  // Video loop
  const runVideoLoop = () => {
    if (!rec.running) return;
    try {
      const frame = b.receiveFrame(rec.handle, OMT_FRAME_TYPE_VIDEO, 20);
      if (frame?.video && rec.running) {
        const now = Date.now();
        // Drop old frame rather than queueing when the renderer hasn't acknowledged the previous frame
        if (rec.videoInFlight) {
          rec.droppedFrames += 1;
        } else {
          const ab = new ArrayBuffer(frame.video.data.byteLength);
          new Uint8Array(ab).set(frame.video.data);
          rec.videoInFlight = true;
          rec.deliveredFrames += 1;
          postToReceiverPort(
            rec,
            {
              type: 'video',
              id: rec.id,
              width: frame.video.width,
              height: frame.video.height,
              stride: frame.video.stride,
              fps: rec.fps,
              droppedFrames: rec.droppedFrames,
              timestamp: frame.video.timestamp.toString(),
              buffer: ab,
            },
            [ab]
          );
          // Safety release in case renderer tab is throttled and ack is delayed
          setTimeout(() => {
            if (rec.videoInFlight) rec.videoInFlight = false;
          }, 120);
        }

        const dt = now - rec.lastFpsTs;
        if (dt >= 1000) {
          rec.fps = Math.round((rec.deliveredFrames * 1000) / dt);
          rec.deliveredFrames = 0;
          rec.lastFpsTs = now;
        }

        if (now - rec.lastStatsTs >= 1000) {
          rec.lastStatsTs = now;
          const statusMsg = {
            type: 'status',
            id: rec.id,
            state: 'connected',
            source: rec.source,
            fps: rec.fps,
            droppedFrames: rec.droppedFrames,
          };
          postToReceiverPort(rec, statusMsg);
          emitMain(statusMsg);
        }
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'OMT video receive error';
      const statusMsg = {
        type: 'status',
        id: rec.id,
        state: 'error',
        source: rec.source,
        error: errMsg,
        droppedFrames: rec.droppedFrames,
      };
      postToReceiverPort(rec, statusMsg);
      emitMain(statusMsg);
    }
    if (rec.running) {
      setImmediate(runVideoLoop);
    }
  };

  // Audio + metadata loop (runs independently from video loop)
  const runAudioLoop = () => {
    if (!rec.running) return;
    try {
      const frame = b.receiveFrame(rec.handle, OMT_FRAME_TYPE_AUDIO | OMT_FRAME_TYPE_METADATA, 10);
      if (frame?.audio && rec.running) {
        const ab = new ArrayBuffer(frame.audio.data.byteLength);
        new Uint8Array(ab).set(frame.audio.data);
        postToReceiverPort(
          rec,
          {
            type: 'audio',
            id: rec.id,
            sampleRate: frame.audio.sampleRate,
            channels: frame.audio.channels,
            samplesPerChannel: frame.audio.samplesPerChannel,
            timestamp: frame.audio.timestamp.toString(),
            buffer: ab,
          },
          [ab]
        );
      } else if (frame?.metadata && rec.running) {
        postToReceiverPort(rec, {
          type: 'metadata',
          id: rec.id,
          xml: frame.metadata.xml,
        });
      }
    } catch {
      // transient audio error tolerated while video loop reports connection state
    }
    if (rec.running) {
      setImmediate(runAudioLoop);
    }
  };

  setImmediate(runVideoLoop);
  setImmediate(runAudioLoop);
}

function stopReceiver(id: string) {
  const rec = receivers.get(id);
  if (!rec) return;
  rec.running = false;
  receivers.delete(id);
  binding?.destroyReceiver(rec.handle);
  try {
    rec.port?.close?.();
  } catch {
    // ignore
  }
  emitMain({
    type: 'status',
    id,
    state: 'idle',
    source: rec.source,
    fps: 0,
    droppedFrames: rec.droppedFrames,
  });
}

function stopSender(id: string) {
  const sender = senders.get(id);
  if (!sender) return;
  senders.delete(id);
  binding?.destroySender(sender.handle);
}

function shutdownAll() {
  for (const id of Array.from(receivers.keys())) {
    stopReceiver(id);
  }
  for (const id of Array.from(senders.keys())) {
    stopSender(id);
  }
  binding?.shutdown();
}

function handleCommand(raw: unknown, ports?: WorkerMessagePort[]) {
  if (!raw || typeof raw !== 'object') return;
  const msg = raw as WorkerCommand;

  if (msg.cmd === 'status') {
    emitMain({
      type: 'statusResponse',
      reqId: msg.reqId,
      available: Boolean(binding),
      error: bindingError,
      paths: resolveOmtLibraryPaths(),
      receiverCount: receivers.size,
      senderCount: senders.size,
    });
    return;
  }

  if (msg.cmd === 'stop') {
    shutdownAll();
    emitMain({ type: 'stopped' });
    return;
  }

  if (msg.cmd === 'stopReceiver') {
    stopReceiver(msg.id);
    return;
  }

  let b: OmtNativeBinding;
  try {
    b = ensureBinding();
  } catch (err) {
    const errText = err instanceof Error ? err.message : 'Native libomt unavailable';
    if (msg.cmd === 'discover') {
      emitMain({ type: 'discoverResult', reqId: msg.reqId, sources: [], error: errText });
    } else if (msg.cmd === 'startReceiver') {
      emitMain({ type: 'status', id: msg.id, state: 'error', source: msg.source, error: errText });
    } else if (msg.cmd === 'startSender') {
      emitMain({ type: 'senderStatus', id: msg.id, state: 'error', error: errText });
    }
    return;
  }

  switch (msg.cmd) {
    case 'setDiscoveryServer': {
      b.setDiscoveryServer(msg.server || '');
      break;
    }
    case 'discover': {
      try {
        if (typeof msg.discoveryServer === 'string') {
          b.setDiscoveryServer(msg.discoveryServer);
        }
        const addresses = b.discoverAddresses();
        emitMain({
          type: 'discoverResult',
          reqId: msg.reqId,
          sources: addresses.map((address) => ({
            name: address,
            address,
          })),
        });
      } catch (err) {
        emitMain({
          type: 'discoverResult',
          reqId: msg.reqId,
          sources: [],
          error: err instanceof Error ? err.message : 'OMT discovery failed',
        });
      }
      break;
    }
    case 'startReceiver': {
      stopReceiver(msg.id);
      const address = normalizeSourceAddress(msg.source);
      if (!address) {
        emitMain({ type: 'status', id: msg.id, state: 'error', error: 'Empty OMT source address.' });
        return;
      }
      if (typeof msg.discoveryServer === 'string' && msg.discoveryServer.trim()) {
        b.setDiscoveryServer(msg.discoveryServer.trim());
      }
      try {
        const handle = b.createReceiver(
          address,
          OMT_FRAME_TYPE_VIDEO | OMT_FRAME_TYPE_AUDIO | OMT_FRAME_TYPE_METADATA,
          OMT_PREFERRED_VIDEO_BGRA,
          0
        );
        const port = ports && ports[0] ? ports[0] : null;
        const rec: ActiveReceiver = {
          id: msg.id,
          source: address,
          handle,
          port,
          running: true,
          videoInFlight: false,
          droppedFrames: 0,
          deliveredFrames: 0,
          lastFpsTs: Date.now(),
          lastStatsTs: Date.now(),
          fps: 0,
        };
        if (port?.on) {
          port.on('message', (pev) => {
            const pdata = pev?.data as { type?: string } | undefined;
            if (pdata?.type === 'ack') {
              rec.videoInFlight = false;
            }
          });
          port.start?.();
        }
        receivers.set(msg.id, rec);
        emitMain({ type: 'status', id: msg.id, state: 'connected', source: address, fps: 0, droppedFrames: 0 });
        startReceiverLoops(b, rec);
      } catch (err) {
        emitMain({
          type: 'status',
          id: msg.id,
          state: 'error',
          source: address,
          error: err instanceof Error ? err.message : 'Failed to start OMT receiver',
        });
      }
      break;
    }
    case 'startSender': {
      stopSender(msg.id);
      try {
        const handle = b.createSender(msg.name, msg.quality ?? OMT_QUALITY_DEFAULT);
        senders.set(msg.id, { id: msg.id, name: msg.name, handle });
        emitMain({ type: 'senderStatus', id: msg.id, state: 'live', name: msg.name });
      } catch (err) {
        emitMain({
          type: 'senderStatus',
          id: msg.id,
          state: 'error',
          error: err instanceof Error ? err.message : 'Failed to start OMT sender',
        });
      }
      break;
    }
    case 'sendFrame': {
      const sender = senders.get(msg.id);
      if (!sender || !msg.buffer) return;
      b.sendVideoFrame(sender.handle, {
        width: msg.width,
        height: msg.height,
        fps: msg.fps,
        data: Buffer.from(msg.buffer),
      });
      break;
    }
    case 'sendAudio': {
      const sender = senders.get(msg.id);
      if (!sender || !msg.buffer) return;
      b.sendAudioFrame(sender.handle, {
        sampleRate: msg.sampleRate || 48000,
        channels: msg.channels || 2,
        samplesPerChannel: msg.samplesPerChannel,
        data: Buffer.from(msg.buffer),
      });
      break;
    }
  }
}

if (parentPort) {
  parentPort.on('message', (ev) => {
    handleCommand(ev?.data, ev?.ports);
  });
}

process.on('SIGTERM', () => {
  shutdownAll();
  process.exit(0);
});

process.on('SIGINT', () => {
  shutdownAll();
  process.exit(0);
});

// Probe native libomt availability at boot so the main process knows immediately
try {
  ensureBinding();
} catch {
  // Missing native library is reported gracefully to the renderer via bindingStatus
}
