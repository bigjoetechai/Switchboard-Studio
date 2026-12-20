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
let confirmOnClose = false;
let pendingCaptureSourceId = null;
let lastKnownCaptureSourceIds = new Set();

function getDesktopConfigPath() {
  return path.join(app.getPath('userData'), 'desktop-config.json');
}

function readDesktopConfig() {
  try {
    const raw = fs.readFileSync(getDesktopConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      lanEnabled: Boolean(parsed && parsed.lanEnabled),
    };
  } catch {
    return { lanEnabled: false };
  }
}

function writeDesktopConfig(cfg) {
  try {
    fs.mkdirSync(path.dirname(getDesktopConfigPath()), { recursive: true });
    fs.writeFileSync(
      getDesktopConfigPath(),
      JSON.stringify({ lanEnabled: Boolean(cfg.lanEnabled) }, null, 2),
      'utf8'
    );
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
  const requestedPort = Number.parseInt(process.env.SWITCHBOARD_PORT || '0', 10);
  const port = Number.isInteger(requestedPort) && requestedPort >= 0 && requestedPort <= 65535
    ? requestedPort
    : 0;

  studioServer = await serverModule.startServer({
    host,
    port,
    staticDir: distDir,
    desktop: true,
  });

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
    const opts = rawOpts && typeof rawOpts === 'object' ? rawOpts : {};
    const displays = screen.getAllDisplays();
    const rawIdx = Number(opts.displayIndex);
    const displayIdx =
      Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < displays.length ? rawIdx : 0;
    const targetDisplay = displays[displayIdx] || screen.getPrimaryDisplay();

    const useCustom = Boolean(opts.useCustomPosition);
    const cb = opts.customBounds && typeof opts.customBounds === 'object' ? opts.customBounds : null;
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
    return true;
  });

  ipcMain.handle('switchboard:close-external-display', (event) => {
    assertLocalOriginSender(event);
    if (externalWindow && !externalWindow.isDestroyed()) {
      externalWindow.close();
      externalWindow = null;
    }
  });

  ipcMain.handle('switchboard:get-capture-sources', async (event) => {
    assertLocalOriginSender(event);
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: false,
    });
    lastKnownCaptureSourceIds = new Set(sources.map((s) => s.id));
    return sources.map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.id.startsWith('screen:') ? 'screen' : 'window',
      thumbnailDataUrl: s.thumbnail ? s.thumbnail.toDataURL() : '',
    }));
  });

  ipcMain.handle('switchboard:select-capture-source', (event, sourceId) => {
    assertLocalOriginSender(event);
    if (typeof sourceId !== 'string' || !lastKnownCaptureSourceIds.has(sourceId)) {
      pendingCaptureSourceId = null;
      return false;
    }
    pendingCaptureSourceId = sourceId;
    return true;
  });

  ipcMain.handle('switchboard:pick-recording-folder', async (event) => {
    assertLocalOriginSender(event);
    const res = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Select Switchboard Recording Folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !Array.isArray(res.filePaths) || res.filePaths.length === 0) {
      return null;
    }
    return res.filePaths[0];
  });

  ipcMain.handle('switchboard:set-always-on-top', (event, onTop) => {
    assertLocalOriginSender(event);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setAlwaysOnTop(Boolean(onTop));
    }
  });

  ipcMain.handle('switchboard:minimize-window', (event) => {
    assertLocalOriginSender(event);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.minimize();
    }
  });

  ipcMain.handle('switchboard:set-confirm-on-close', (event, confirm) => {
    assertLocalOriginSender(event);
    confirmOnClose = Boolean(confirm);
  });

  ipcMain.handle('switchboard:get-lan-config', (event) => {
    assertLocalOriginSender(event);
    const cfg = readDesktopConfig();
    const port = studioServer ? studioServer.port : 3000;
    const lanIp = getLocalLanIp();
    return {
      lanEnabled: cfg.lanEnabled,
      activeHost,
      port,
      lanUrl: `http://${lanIp}:${port}`,
      restartRequired: (cfg.lanEnabled ? '0.0.0.0' : '127.0.0.1') !== activeHost,
    };
  });

  ipcMain.handle('switchboard:set-lan-access', (event, enabled) => {
    assertLocalOriginSender(event);
    const next = Boolean(enabled);
    writeDesktopConfig({ lanEnabled: next });
    const port = studioServer ? studioServer.port : 3000;
    const lanIp = getLocalLanIp();
    return {
      lanEnabled: next,
      activeHost,
      port,
      lanUrl: `http://${lanIp}:${port}`,
      restartRequired: (next ? '0.0.0.0' : '127.0.0.1') !== activeHost,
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
    if (!confirmOnClose) return;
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
    }
  });

  // Keep main window strictly confined to the local Switchboard origin
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith(origin)) {
      event.preventDefault();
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
    console.error('Failed to launch Switchboard desktop:', err);
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && localOrigin) {
      createMainWindow(localOrigin);
    }
  });
});

let shuttingDown = false;
app.on('before-quit', (event) => {
  if ((!studioServer && !omtManager) || shuttingDown) return;
  event.preventDefault();
  shuttingDown = true;
  if (externalWindow && !externalWindow.isDestroyed()) {
    externalWindow.close();
    externalWindow = null;
  }
  const srv = studioServer;
  studioServer = null;
  const omt = omtManager;
  omtManager = null;
  Promise.allSettled([
    omt ? Promise.resolve(omt.shutdown()) : Promise.resolve(),
    srv ? Promise.resolve(srv.close()) : Promise.resolve(),
  ]).finally(() => {
    app.quit();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
