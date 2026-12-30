'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  ipcMain,
  MessageChannelMain,
  screen,
  session,
  shell,
  utilityProcess,
} = require('electron');

let mainWindow = null;
let externalWindow = null;
let studioServer = null;
let omtManager = null;
let localOrigin = '';
let activeHost = '127.0.0.1';
let confirmOnClose = true;
let forceClosing = false;
let pendingCaptureSourceId = null;
let lastKnownCaptureSourceIds = new Set();

if (process.platform === 'win32' && typeof app.setAppUserModelId === 'function') {
  app.setAppUserModelId('com.switchboard.studio');
}

const gotSingleInstanceLock =
  typeof app.requestSingleInstanceLock === 'function' ? app.requestSingleInstanceLock() : true;
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

const DEFAULT_DESKTOP_PORT = 47321;

function getDesktopConfigPath() {
  return path.join(app.getPath('userData'), 'desktop-config.json');
}

function readDesktopConfig() {
  try {
    const raw = fs.readFileSync(getDesktopConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    const savedPort = Number(parsed && parsed.localPort);
    return {
      lanEnabled: Boolean(parsed && parsed.lanEnabled),
      localPort:
        Number.isInteger(savedPort) && savedPort >= 1024 && savedPort <= 65535
          ? savedPort
          : DEFAULT_DESKTOP_PORT,
    };
  } catch {
    return { lanEnabled: false, localPort: DEFAULT_DESKTOP_PORT };
  }
}

function writeDesktopConfig(cfg) {
  try {
    const prev = readDesktopConfig();
    const nextPort = Number(cfg && cfg.localPort);
    const merged = {
      lanEnabled: cfg && typeof cfg.lanEnabled === 'boolean' ? cfg.lanEnabled : prev.lanEnabled,
      localPort:
        Number.isInteger(nextPort) && nextPort >= 1024 && nextPort <= 65535
          ? nextPort
          : prev.localPort,
    };
    fs.mkdirSync(path.dirname(getDesktopConfigPath()), { recursive: true });
    fs.writeFileSync(getDesktopConfigPath(), JSON.stringify(merged, null, 2), 'utf8');
  } catch {
    // ignore disk config write errors
  }
}

function getLocalLanIp() {
  try {
    const nets = os.networkInterfaces();
    for (const iface of Object.values(nets)) {
      if (!Array.isArray(iface)) continue;
      for (const info of iface) {
        if (info && info.family === 'IPv4' && !info.internal && info.address) {
          return info.address;
        }
      }
    }
  } catch {
    // ignore
  }
  return '127.0.0.1';
}

function toUnpackedAsarPath(filePath) {
  if (!filePath || typeof filePath !== 'string') return '';
  return filePath.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
}

function configureBundledMediaBinaries() {
  try {
    const ffmpegRaw = require('ffmpeg-static');
    if (typeof ffmpegRaw === 'string' && ffmpegRaw) {
      const unpacked = toUnpackedAsarPath(ffmpegRaw);
      const target = fs.existsSync(unpacked) ? unpacked : ffmpegRaw;
      if (fs.existsSync(target)) {
        process.env.FFMPEG_PATH = target;
      }
    }
  } catch {
    // Server will fall back to PATH if needed
  }

  try {
    const ffprobeMod = require('ffprobe-static');
    const ffprobeRaw = ffprobeMod && ffprobeMod.path;
    if (typeof ffprobeRaw === 'string' && ffprobeRaw) {
      const unpacked = toUnpackedAsarPath(ffprobeRaw);
      const target = fs.existsSync(unpacked) ? unpacked : ffprobeRaw;
      if (fs.existsSync(target)) {
        process.env.FFPROBE_PATH = target;
      }
    }
  } catch {
    // Server will fall back to PATH if needed
  }
}

function resolveAppIconPath() {
  const appRoot = app.getAppPath();
  const candidates = [
    path.join(appRoot, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    path.join(appRoot, 'build', 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.png'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

async function startBundledStudioServer() {
  process.env.NODE_ENV = 'production';
  process.env.SWITCHBOARD_DESKTOP = '1';
  process.env.SWITCHBOARD_DISABLE_AUTOSTART = '1';

  configureBundledMediaBinaries();

  const appRoot = app.getAppPath();
  const serverBundlePath = path.join(appRoot, 'dist-server', 'server.mjs');
  const distDir = path.join(appRoot, 'dist');

  if (!fs.existsSync(serverBundlePath)) {
    throw new Error(`Missing bundled server at ${serverBundlePath}. Run "npm run build:desktop" first.`);
  }

  const serverModule = await import(pathToFileURL(serverBundlePath).href);
  if (typeof serverModule.startServer !== 'function') {
    throw new Error('Bundled server does not export startServer().');
  }

  const cfg = readDesktopConfig();
  const host =
    process.env.SWITCHBOARD_HOST === '0.0.0.0' || cfg.lanEnabled ? '0.0.0.0' : '127.0.0.1';
  activeHost = host;

  // Use a stable fixed localhost port so Chromium localStorage (Welcome Setup, resolution,
  // preferences, presets, show profiles, dock layout) persists across every app restart.
  const envPort = Number.parseInt(process.env.SWITCHBOARD_PORT || '', 10);
  const candidatePorts = [];
  if (Number.isInteger(envPort) && envPort >= 0 && envPort <= 65535) {
    candidatePorts.push(envPort);
  } else {
    candidatePorts.push(cfg.localPort);
    for (let p = DEFAULT_DESKTOP_PORT; p <= DEFAULT_DESKTOP_PORT + 15; p++) {
      if (!candidatePorts.includes(p)) candidatePorts.push(p);
    }
    candidatePorts.push(0);
  }

  let lastBindErr = null;
  for (const candidate of candidatePorts) {
    try {
      studioServer = await serverModule.startServer({
        host,
        port: candidate,
        staticDir: distDir,
        desktop: true,
      });
      if (studioServer && studioServer.port && candidate !== 0 && studioServer.port !== cfg.localPort) {
        writeDesktopConfig({ localPort: studioServer.port });
      }
      lastBindErr = null;
      break;
    } catch (err) {
      lastBindErr = err;
      const code = err && err.code;
      if (code !== 'EADDRINUSE' && code !== 'EACCES') {
        throw err;
      }
    }
  }
  if (!studioServer) {
    throw lastBindErr || new Error('Failed to bind local Switchboard server port.');
  }

  localOrigin = `http://127.0.0.1:${studioServer.port}`;
  return localOrigin;
}

function setupDesktopPermissions(origin) {
  const defaultSession = session.defaultSession;

  // Allow webcam, microphone, display capture, MIDI, and fullscreen only for the local Switchboard origin
  const allowedPermissions = new Set([
    'media',
    'audioCapture',
    'display-capture',
    'fullscreen',
    'midi',
    'midiSysex',
    'clipboard-sanitized-write',
  ]);

  defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    try {
      const currentUrl = webContents.getURL();
      const sameOrigin = currentUrl.startsWith(origin);
      callback(sameOrigin && allowedPermissions.has(permission));
    } catch {
      callback(false);
    }
  });

  // Enable getDisplayMedia() screen/window capture natively using the user-selected source when set
  if (typeof defaultSession.setDisplayMediaRequestHandler === 'function') {
    defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
        if (sources.length === 0) {
          callback({});
          return;
        }
        let chosen = sources[0];
        if (pendingCaptureSourceId) {
          const matched = sources.find((s) => s.id === pendingCaptureSourceId);
          if (matched) chosen = matched;
          pendingCaptureSourceId = null;
        }
        callback({ video: chosen, audio: 'loopback' });
      } catch {
        callback({});
      }
    });
  }
}

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function assertLocalOriginSender(event) {
  const senderUrl = event && event.senderFrame ? event.senderFrame.url : '';
  if (!localOrigin || typeof senderUrl !== 'string' || !senderUrl.startsWith(localOrigin)) {
    throw new Error('Unauthorized IPC sender.');
  }
}

function registerDesktopIpc() {
  ipcMain.handle('switchboard:get-displays', (event) => {
    assertLocalOriginSender(event);
    const primaryId = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().map((d, idx) => ({
      id: d.id,
      index: idx,
      label: d.label || `Display ${idx + 1}`,
      primary: d.id === primaryId,
      bounds: {
        x: Math.round(d.bounds.x),
        y: Math.round(d.bounds.y),
        width: Math.round(d.bounds.width),
        height: Math.round(d.bounds.height),
      },
      scaleFactor: d.scaleFactor || 1,
    }));
  });

  ipcMain.handle('switchboard:open-external-display', (event, rawOpts) => {
    assertLocalOriginSender(event);
    try {
      const opts = rawOpts && typeof rawOpts === 'object' ? rawOpts : {};
      const displays = screen.getAllDisplays();
      const rawIdx = Number(opts.displayIndex);
      const displayIdx =
        Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < displays.length ? rawIdx : 0;
      const targetDisplay = displays[displayIdx] || screen.getPrimaryDisplay();

      const cb = opts.customBounds && typeof opts.customBounds === 'object' ? opts.customBounds : null;
      const useCustom = Boolean(opts.useCustomPosition || cb);
      const clampNum = (v, min, max, fallback) => {
        const n = Number(v);
        return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
      };

      const bounds = useCustom && cb
        ? {
            x: clampNum(cb.x, -16384, 16384, targetDisplay.bounds.x),
            y: clampNum(cb.y, -16384, 16384, targetDisplay.bounds.y),
            width: clampNum(cb.width, 320, 7680, targetDisplay.bounds.width),
            height: clampNum(cb.height, 240, 4320, targetDisplay.bounds.height),
          }
        : {
            x: Math.round(targetDisplay.bounds.x),
            y: Math.round(targetDisplay.bounds.y),
            width: Math.round(targetDisplay.bounds.width),
            height: Math.round(targetDisplay.bounds.height),
          };

      const rawUrl = typeof opts.sourceUrl === 'string' ? opts.sourceUrl.trim() : '';
      const targetUrl =
        rawUrl && rawUrl.startsWith(localOrigin)
          ? rawUrl
          : `${localOrigin}/ndi?view=output&fullscreen=1`;

      if (externalWindow && !externalWindow.isDestroyed()) {
        externalWindow.close();
        externalWindow = null;
      }

      externalWindow = new BrowserWindow({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        frame: false,
        fullscreen: !useCustom,
        alwaysOnTop: Boolean(opts.onTop),
        backgroundColor: '#000000',
        autoHideMenuBar: true,
        icon: resolveAppIconPath(),
        title: 'Switchboard External Output',
        webPreferences: {
          preload: path.join(__dirname, 'preload.cjs'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          webSecurity: true,
          backgroundThrottling: false,
        },
      });

      if (opts.hideCursor) {
        externalWindow.webContents.on('did-finish-load', () => {
          if (externalWindow && !externalWindow.isDestroyed()) {
            void externalWindow.webContents.insertCSS('html, body, * { cursor: none !important; }');
          }
        });
      }

      externalWindow.webContents.on('will-navigate', (navEvent, navUrl) => {
        if (!navUrl.startsWith(localOrigin)) {
          navEvent.preventDefault();
        }
      });

      externalWindow.on('closed', () => {
        externalWindow = null;
      });

      void externalWindow.loadURL(targetUrl);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? String(err.message) : String(err) };
    }
  });

  ipcMain.handle('switchboard:close-external-display', (event) => {
    assertLocalOriginSender(event);
    if (externalWindow && !externalWindow.isDestroyed()) {
      externalWindow.close();
      externalWindow = null;
    }
    return { ok: true };
  });

  ipcMain.handle('switchboard:get-capture-sources', async (event) => {
    assertLocalOriginSender(event);
    const readSources = async () => {
      const list = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 400, height: 225 },
        fetchWindowIcons: true,
      });
      return list.filter((s) => s && s.id && typeof s.name === 'string' && s.name.trim().length > 0);
    };
    let sources = await readSources();
    if (sources.length === 0) {
      await new Promise((r) => setTimeout(r, 180));
      sources = await readSources();
    }
    lastKnownCaptureSourceIds = new Set(sources.map((s) => s.id));
    return sources.map((s) => ({
      id: s.id,
      name: s.name.trim(),
      kind: s.id.startsWith('screen:') ? 'screen' : 'window',
      thumbnailDataUrl: s.thumbnail && !s.thumbnail.isEmpty() ? s.thumbnail.toDataURL() : '',
    }));
  });

  ipcMain.handle('switchboard:select-capture-source', (event, sourceId) => {
    assertLocalOriginSender(event);
    if (typeof sourceId !== 'string' || !lastKnownCaptureSourceIds.has(sourceId)) {
      pendingCaptureSourceId = null;
      return { ok: false };
    }
    pendingCaptureSourceId = sourceId;
    return { ok: true };
  });

  ipcMain.handle('switchboard:pick-recording-folder', async (event) => {
    assertLocalOriginSender(event);
    const res = await dialog.showOpenDialog(
      mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
      {
        title: 'Select Switchboard Recording Folder',
        properties: ['openDirectory', 'createDirectory'],
      }
    );
    if (res.canceled || !Array.isArray(res.filePaths) || res.filePaths.length === 0) {
      return { ok: false };
    }
    const folderPath = res.filePaths[0];
    return {
      ok: true,
      folderPath,
      label: path.basename(folderPath) || folderPath,
    };
  });

  ipcMain.handle('switchboard:set-always-on-top', (event, onTop) => {
    assertLocalOriginSender(event);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setAlwaysOnTop(Boolean(onTop));
    }
    return { ok: true };
  });

  ipcMain.handle('switchboard:minimize-window', (event) => {
    assertLocalOriginSender(event);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.minimize();
    }
    return { ok: true };
  });

  ipcMain.handle('switchboard:set-confirm-on-close', (event, confirm) => {
    assertLocalOriginSender(event);
    confirmOnClose = Boolean(confirm);
    return { ok: true };
  });

  ipcMain.handle('switchboard:get-lan-config', (event) => {
    assertLocalOriginSender(event);
    const cfg = readDesktopConfig();
    const port = studioServer ? studioServer.port : 3000;
    const lanIp = getLocalLanIp();
    const restartRequired = (cfg.lanEnabled ? '0.0.0.0' : '127.0.0.1') !== activeHost;
    return {
      enabled: cfg.lanEnabled,
      lanEnabled: cfg.lanEnabled,
      activeHost,
      port,
      lanUrl: `http://${lanIp}:${port}`,
      restartRequired,
      requiresRestart: restartRequired,
    };
  });

  ipcMain.handle('switchboard:set-lan-access', (event, enabled) => {
    assertLocalOriginSender(event);
    const next = Boolean(enabled);
    writeDesktopConfig({ lanEnabled: next });
    const port = studioServer ? studioServer.port : 3000;
    const lanIp = getLocalLanIp();
    const restartRequired = (next ? '0.0.0.0' : '127.0.0.1') !== activeHost;
    return {
      ok: true,
      enabled: next,
      lanEnabled: next,
      activeHost,
      port,
      lanUrl: `http://${lanIp}:${port}`,
      restartRequired,
      requiresRestart: restartRequired,
    };
  });
}

function createMainWindow(origin) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#000000',
    title: 'Switchboard — Live production studio',
    icon: resolveAppIconPath(),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: true,
      backgroundThrottling: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.maximize();
      mainWindow.show();
    }
  });

  mainWindow.on('close', (event) => {
    if (forceClosing || shuttingDown) return;
    if (mainWindow && !mainWindow.isDestroyed()) {
      const choice = dialog.showMessageBoxSync(mainWindow, {
        type: 'question',
        buttons: ['Cancel', 'Close Switchboard'],
        defaultId: 0,
        cancelId: 0,
        title: 'Confirm Exit',
        message: 'Close Switchboard Studio?',
        detail: 'Any active streams or recordings will be stopped.',
      });
      if (choice === 0) {
        event.preventDefault();
        return;
      }
    }
    event.preventDefault();
    forceClosing = true;
    triggerCleanExit();
  });

  // Never let a web beforeunload handler hang the app after the user confirmed exit
  mainWindow.webContents.on('will-prevent-unload', (unloadEvent) => {
    if (forceClosing || shuttingDown) {
      unloadEvent.preventDefault();
    }
  });

  // Keep main window strictly confined to the local Switchboard origin
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith(origin)) {
      event.preventDefault();
    }
  });

  // Harden embedded Web Browser <webview> tags (only allow http/https, no node/preload)
  mainWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload;
    delete webPreferences.preloadURL;
    webPreferences.nodeIntegration = false;
    webPreferences.nodeIntegrationInSubFrames = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;
    const rawSrc = typeof params.src === 'string' ? params.src.trim() : '';
    if (rawSrc && rawSrc !== 'about:blank') {
      try {
        const parsed = new URL(rawSrc);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          event.preventDefault();
        }
      } catch {
        event.preventDefault();
      }
    }
  });

  // Allow local popout studio windows (/ndi, /remote, etc.) and safe HTTPS external links only
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(origin)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          backgroundColor: '#000000',
          autoHideMenuBar: true,
          icon: resolveAppIconPath(),
          webPreferences: {
            preload: path.join(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
            backgroundThrottling: false,
          },
        },
      };
    }
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    if (externalWindow && !externalWindow.isDestroyed()) {
      externalWindow.close();
      externalWindow = null;
    }
    mainWindow = null;
  });

  void mainWindow.loadURL(origin);
}

if (gotSingleInstanceLock) {
  app.whenReady().then(async () => {
    try {
      const origin = await startBundledStudioServer();
      setupDesktopPermissions(origin);
      registerDesktopIpc();
      try {
        const omtManagerPath = path.join(app.getAppPath(), 'dist-server', 'omtManager.cjs');
        if (fs.existsSync(omtManagerPath)) {
          const omtMod = require(omtManagerPath);
          if (typeof omtMod.registerElectronOmtManager === 'function') {
            omtManager = omtMod.registerElectronOmtManager({
              utilityProcess,
              MessageChannelMain,
              ipcMain,
              assertLocalOriginSender,
              workerPath: path.join(app.getAppPath(), 'dist-server', 'omtWorker.cjs'),
            });
          }
        }
      } catch (omtErr) {
        console.warn('[OMT] Native OMT manager unavailable:', omtErr && omtErr.message ? omtErr.message : omtErr);
      }
      try {
        const bibleManagerPath = path.join(app.getAppPath(), 'dist-server', 'bibleManager.cjs');
        if (fs.existsSync(bibleManagerPath)) {
          const bibleMod = require(bibleManagerPath);
          if (typeof bibleMod.registerElectronBibleManager === 'function') {
            bibleMod.registerElectronBibleManager({
              app,
              dialog,
              ipcMain,
              assertLocalOriginSender,
              getMainWindow: () => mainWindow,
            });
          }
        }
      } catch (bibleErr) {
        console.warn('[Bible] .bib manager unavailable:', bibleErr && bibleErr.message ? bibleErr.message : bibleErr);
      }
      createMainWindow(origin);
    } catch (err) {
      const msg = err && err.message ? String(err.message) : String(err);
      console.error('Failed to launch Switchboard desktop:', err);
      try {
        dialog.showErrorBox('Switchboard Failed to Start', msg);
      } catch {
        // ignore dialog failures during fatal startup exit
      }
      app.quit();
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 && localOrigin) {
        createMainWindow(localOrigin);
      }
    });
  });
}

let shuttingDown = false;
function triggerCleanExit() {
  if (shuttingDown) return;
  shuttingDown = true;
  forceClosing = true;

  if (externalWindow && !externalWindow.isDestroyed()) {
    try {
      externalWindow.destroy();
    } catch {
      // ignore
    }
    externalWindow = null;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.destroy();
    } catch {
      // ignore
    }
    mainWindow = null;
  }

  const srv = studioServer;
  studioServer = null;
  const omt = omtManager;
  omtManager = null;

  const hardExitTimer = setTimeout(() => {
    app.exit(0);
  }, 1500);
  if (typeof hardExitTimer.unref === 'function') hardExitTimer.unref();

  Promise.allSettled([
    omt ? Promise.resolve(omt.shutdown()) : Promise.resolve(),
    srv ? Promise.resolve(srv.close()) : Promise.resolve(),
  ]).finally(() => {
    clearTimeout(hardExitTimer);
    app.exit(0);
  });
}

app.on('before-quit', (event) => {
  if (shuttingDown) return;
  event.preventDefault();
  triggerCleanExit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' || forceClosing) {
    triggerCleanExit();
  }
});
