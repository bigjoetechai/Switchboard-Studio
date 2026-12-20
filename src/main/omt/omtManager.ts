import path from 'path';
import type { IpcMain, WebContents } from 'electron';

interface UtilityProcessLike {
  postMessage: (msg: unknown, transfer?: unknown[]) => void;
  on: (event: string, listener: (...args: unknown[]) => void) => void;
  kill: () => boolean;
}

interface ElectronOmtDeps {
  utilityProcess: {
    fork: (modulePath: string, args?: string[], options?: Record<string, unknown>) => UtilityProcessLike;
  };
  MessageChannelMain: new () => { port1: unknown; port2: unknown };
  ipcMain: IpcMain;
  assertLocalOriginSender: (event: Electron.IpcMainInvokeEvent) => void;
  workerPath: string;
}

/**
 * Supervises the Electron utilityProcess running omtWorker.
 * Automatically restarts on unexpected crashes and closes all senders/receivers cleanly on quit.
 */
export function registerElectronOmtManager(deps: ElectronOmtDeps) {
  const { utilityProcess, MessageChannelMain, ipcMain, assertLocalOriginSender, workerPath } = deps;

  let worker: UtilityProcessLike | null = null;
  let shuttingDown = false;
  let restartAttempts = 0;
  let restartTimer: NodeJS.Timeout | null = null;
  let latestBindingStatus: Record<string, unknown> = {
    available: false,
    error: 'OMT worker initializing...',
  };
  const pendingDiscover = new Map<
    string,
    { resolve: (val: { sources: Array<{ name: string; address: string }>; error?: string }) => void; timer: NodeJS.Timeout }
  >();
  const statusSubscribers = new Set<WebContents>();

  const broadcastToSubscribers = (channel: string, payload: unknown) => {
    for (const wc of Array.from(statusSubscribers)) {
      if (wc.isDestroyed()) {
        statusSubscribers.delete(wc);
        continue;
      }
      try {
        wc.send(channel, payload);
      } catch {
        statusSubscribers.delete(wc);
      }
    }
  };

  const spawnWorker = () => {
    if (shuttingDown) return;
    if (worker) return;

    const proc = utilityProcess.fork(workerPath, [], {
      serviceName: 'switchboard-omt-worker',
      stdio: 'pipe',
    });
    worker = proc;

    proc.on('message', (raw: unknown) => {
      const msg = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
      if (!msg) return;

      if (msg.type === 'bindingStatus') {
        latestBindingStatus = {
          available: Boolean(msg.available),
          error: typeof msg.error === 'string' ? msg.error : undefined,
          paths: msg.paths,
        };
        broadcastToSubscribers('omt:status', { type: 'bindingStatus', ...latestBindingStatus });
        return;
      }

      if (msg.type === 'discoverResult' && typeof msg.reqId === 'string') {
        const pending = pendingDiscover.get(msg.reqId);
        if (pending) {
          clearTimeout(pending.timer);
          pendingDiscover.delete(msg.reqId);
          pending.resolve({
            sources: Array.isArray(msg.sources)
              ? (msg.sources as Array<{ name: string; address: string }>)
              : [],
            error: typeof msg.error === 'string' ? msg.error : undefined,
          });
        }
        return;
      }

      if (msg.type === 'status' || msg.type === 'senderStatus') {
        broadcastToSubscribers('omt:status', msg);
      }
    });

    proc.on('exit', (code: unknown) => {
      if (worker === proc) {
        worker = null;
      }
      for (const [, pending] of pendingDiscover.entries()) {
        clearTimeout(pending.timer);
        pending.resolve({ sources: [], error: 'OMT worker exited unexpectedly.' });
      }
      pendingDiscover.clear();

      if (shuttingDown) return;

      restartAttempts += 1;
      const delayMs = Math.min(10000, 1000 * Math.pow(2, Math.min(4, restartAttempts - 1)));
      console.warn(`[OMT] Worker exited (code=${String(code)}). Restarting in ${delayMs}ms...`);
      broadcastToSubscribers('omt:status', {
        type: 'workerRestarting',
        attempt: restartAttempts,
        delayMs,
      });
      if (restartTimer) clearTimeout(restartTimer);
      restartTimer = setTimeout(() => {
        restartTimer = null;
        spawnWorker();
      }, delayMs);
    });

    restartAttempts = 0;
  };

  spawnWorker();

  const validateId = (raw: unknown): string => {
    const str = typeof raw === 'string' ? raw.trim() : '';
    if (!/^[a-zA-Z0-9_-]{2,64}$/.test(str)) {
      throw new Error('Invalid OMT channel ID.');
    }
    return str;
  };

  ipcMain.handle('omt:get-status', (event) => {
    assertLocalOriginSender(event);
    statusSubscribers.add(event.sender);
    return {
      ...latestBindingStatus,
      workerRunning: Boolean(worker),
    };
  });

  ipcMain.handle('omt:discover', async (event, discoveryServer?: unknown) => {
    assertLocalOriginSender(event);
    statusSubscribers.add(event.sender);
    if (!worker) spawnWorker();
    if (!worker) {
      return { sources: [], error: 'OMT worker is unavailable.' };
    }
    const reqId = `disc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingDiscover.delete(reqId);
        resolve({ sources: [], error: 'OMT discovery timed out.' });
      }, 4500);
      pendingDiscover.set(reqId, { resolve, timer });
      worker?.postMessage({
        cmd: 'discover',
        reqId,
        discoveryServer: typeof discoveryServer === 'string' ? discoveryServer.trim().slice(0, 256) : undefined,
      });
    });
  });

  ipcMain.handle('omt:set-discovery-server', (event, server: unknown) => {
    assertLocalOriginSender(event);
    if (typeof server !== 'string') return false;
    worker?.postMessage({ cmd: 'setDiscoveryServer', server: server.trim().slice(0, 256) });
    return true;
  });

  ipcMain.handle(
    'omt:connect',
    (
      event,
      payload: { id?: unknown; source?: unknown; discoveryServer?: unknown }
    ) => {
      assertLocalOriginSender(event);
      statusSubscribers.add(event.sender);
      const id = validateId(payload?.id);
      const source = typeof payload?.source === 'string' ? payload.source.trim().slice(0, 256) : '';
      if (!source) throw new Error('OMT source name or omt://host:port address is required.');

      if (!worker) spawnWorker();
      if (!worker) throw new Error('OMT worker could not be started.');

      const { port1, port2 } = new MessageChannelMain();
      worker.postMessage(
        {
          cmd: 'startReceiver',
          id,
          source,
          discoveryServer:
            typeof payload?.discoveryServer === 'string'
              ? payload.discoveryServer.trim().slice(0, 256)
              : undefined,
        },
        [port1]
      );
      // Deliver MessagePort directly to the requesting renderer frame
      event.sender.postMessage('omt:port', { id }, [port2 as unknown as Electron.MessagePortMain]);
      return { ok: true, id };
    }
  );

  ipcMain.handle('omt:disconnect', (event, rawId: unknown) => {
    assertLocalOriginSender(event);
    const id = validateId(rawId);
    worker?.postMessage({ cmd: 'stopReceiver', id });
    return { ok: true };
  });

  ipcMain.handle('omt:start-sender', (event, payload: { id?: unknown; name?: unknown; quality?: unknown }) => {
    assertLocalOriginSender(event);
    statusSubscribers.add(event.sender);
    const id = validateId(payload?.id);
    const name =
      typeof payload?.name === 'string' && payload.name.trim()
        ? payload.name.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 64)
        : 'Switchboard - OMT Output';
    const quality = Number.isFinite(Number(payload?.quality))
      ? Math.max(0, Math.min(100, Math.round(Number(payload?.quality))))
      : 0;
    if (!worker) spawnWorker();
    worker?.postMessage({ cmd: 'startSender', id, name, quality });
    return { ok: true, id, name };
  });

  ipcMain.on(
    'omt:send-frame',
    (event, payload: { id?: unknown; width?: unknown; height?: unknown; fps?: unknown; buffer?: unknown }) => {
      try {
        assertLocalOriginSender(event);
        const id = validateId(payload?.id);
        const width = Math.round(Number(payload?.width) || 0);
        const height = Math.round(Number(payload?.height) || 0);
        if (width <= 0 || height <= 0 || width > 3840 || height > 2160) return;
        const ab = payload?.buffer;
        if (!(ab instanceof ArrayBuffer) && !ArrayBuffer.isView(ab)) return;
        const transferBuf =
          ab instanceof ArrayBuffer
            ? ab
            : ab.buffer.slice(ab.byteOffset, ab.byteOffset + ab.byteLength);
        worker?.postMessage({
          cmd: 'sendFrame',
          id,
          width,
          height,
          fps: Math.max(15, Math.min(60, Math.round(Number(payload?.fps) || 30))),
          buffer: transferBuf,
        });
      } catch {
        // ignore invalid frames
      }
    }
  );

  ipcMain.handle('omt:stop-all', (event) => {
    assertLocalOriginSender(event);
    worker?.postMessage({ cmd: 'stop' });
    return { ok: true };
  });

  return {
    shutdown: async () => {
      shuttingDown = true;
      if (restartTimer) {
        clearTimeout(restartTimer);
        restartTimer = null;
      }
      if (!worker) return;
      const proc = worker;
      worker = null;
      try {
        proc.postMessage({ cmd: 'stop' });
      } catch {
        // ignore
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          try {
            proc.kill();
          } catch {
            // ignore
          }
          resolve();
        }, 1200);
        proc.on('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    },
    getWorkerPath: () => path.resolve(workerPath),
  };
}
