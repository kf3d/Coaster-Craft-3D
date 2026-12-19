const {
  app,
  BrowserWindow,
  Menu,
  ipcMain,
  protocol,
  screen,
  session,
  shell,
} = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

// Register custom privileged scheme before app is ready so ES modules,
// fetch(), and WebAssembly (manifold.wasm) work identically to an HTTPS origin
// with zero local TCP ports or firewall prompts on Windows, macOS, and Linux.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const ICON_PATH = path.resolve(__dirname, '..', 'build', 'icon.png');
const isMac = process.platform === 'darwin';

let mainWindow = null;
let guideWindow = null;
let noticesWindow = null;
let pendingProjectPayload = null;

function resolveBundledResource(filename) {
  const candidates = [
    path.join(process.resourcesPath || '', filename),
    path.resolve(__dirname, '..', filename),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

function resolveReadmePath() {
  return resolveBundledResource('README.html');
}

function resolveNoticesPath() {
  return resolveBundledResource('THIRD-PARTY-NOTICES.txt');
}

function getWindowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState() {
  const defaults = { width: 1400, height: 900, isMaximized: false };
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8');
    const saved = JSON.parse(raw);
    const width = Math.max(1024, Number(saved.width) || defaults.width);
    const height = Math.max(680, Number(saved.height) || defaults.height);
    const state = { width, height, isMaximized: Boolean(saved.isMaximized) };

    if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      const display = screen.getDisplayMatching({
        x: saved.x,
        y: saved.y,
        width,
        height,
      });
      const wa = display.workArea;
      const visible =
        saved.x + 80 <= wa.x + wa.width &&
        saved.x + width - 80 >= wa.x &&
        saved.y + 80 <= wa.y + wa.height &&
        saved.y >= wa.y - 40;
      if (visible) {
        state.x = saved.x;
        state.y = saved.y;
      }
    }
    return state;
  } catch {
    return defaults;
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
    fs.writeFileSync(
      getWindowStatePath(),
      JSON.stringify({ ...bounds, isMaximized }, null, 2)
    );
  } catch {
    // Ignore persistence errors
  }
}

const APP_ORIGIN = 'app://coastercraft';

const APP_CSP = [
  "default-src 'self' app:",
  "script-src 'self' 'wasm-unsafe-eval' app: https://cdnjs.buymeacoffee.com",
  "style-src 'self' 'unsafe-inline' app: https://fonts.googleapis.com",
  "font-src 'self' app: https://fonts.gstatic.com",
  "img-src 'self' data: blob: app: https://cdn.buymeacoffee.com",
  "connect-src 'self' app: blob:",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

const STATIC_DOC_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:;";

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function attachNavigationGuards(win) {
  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith(`${APP_ORIGIN}/`)) {
      event.preventDefault();
      if (isSafeExternalUrl(targetUrl)) {
        shell.openExternal(targetUrl);
      }
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
}

function findProjectFileInArgv(argv) {
  return argv.find(
    (arg) =>
      typeof arg === 'string' &&
      !arg.startsWith('-') &&
      (arg.toLowerCase().endsWith('.coaster.json') ||
        arg.toLowerCase().endsWith('.coaster')) &&
      fs.existsSync(arg)
  );
}

async function openProjectFilePath(filePath) {
  try {
    const content = await fsp.readFile(filePath, 'utf8');
    const payload = { filename: path.basename(filePath), content };
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoading()) {
      mainWindow.webContents.send('coaster:open-project', payload);
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    } else {
      pendingProjectPayload = payload;
    }
  } catch {
    // Ignore unreadable file paths
  }
}

function openUserGuideWindow() {
  if (guideWindow && !guideWindow.isDestroyed()) {
    guideWindow.focus();
    return;
  }

  const readmePath = resolveReadmePath();
  if (!readmePath) return;

  guideWindow = new BrowserWindow({
    width: 1080,
    height: 780,
    minWidth: 720,
    minHeight: 520,
    title: 'CoasterCraft 3D — User Guide',
    backgroundColor: '#070b14',
    autoHideMenuBar: !isMac,
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  attachNavigationGuards(guideWindow);
  guideWindow.loadURL('app://coastercraft/__readme__.html');
  guideWindow.on('closed', () => {
    guideWindow = null;
  });
}

function openNoticesWindow() {
  if (noticesWindow && !noticesWindow.isDestroyed()) {
    noticesWindow.focus();
    return;
  }

  const noticesPath = resolveNoticesPath();
  if (!noticesPath) return;

  noticesWindow = new BrowserWindow({
    width: 860,
    height: 700,
    minWidth: 600,
    minHeight: 420,
    title: 'CoasterCraft 3D — Third-Party Licenses',
    backgroundColor: '#070b14',
    autoHideMenuBar: !isMac,
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  attachNavigationGuards(noticesWindow);
  noticesWindow.loadURL('app://coastercraft/__notices__.html');
  noticesWindow.on('closed', () => {
    noticesWindow = null;
  });
}

function registerAppProtocol() {
  protocol.handle('app', async (request) => {
    try {
      const url = new URL(request.url);
      let relPath = decodeURIComponent(url.pathname || '/');
      if (relPath === '/__readme__.html') {
        const readmePath = resolveReadmePath();
        if (!readmePath) return new Response('Not Found', { status: 404 });
        const html = await fsp.readFile(readmePath);
        return new Response(html, {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': STATIC_DOC_CSP,
          },
        });
      }
      if (relPath === '/__notices__.html') {
        const noticesPath = resolveNoticesPath();
        if (!noticesPath) return new Response('Not Found', { status: 404 });
        const raw = await fsp.readFile(noticesPath, 'utf8');
        const escaped = raw
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        const html = `<!doctype html><html><head><meta charset="utf-8"><title>Third-Party Licenses</title><style>body{margin:0;padding:24px 28px;background:#070b14;color:#e2e8f0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.6}pre{white-space:pre-wrap;word-wrap:break-word;margin:0}</style></head><body><pre>${escaped}</pre></body></html>`;
        return new Response(html, {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': STATIC_DOC_CSP,
          },
        });
      }

      if (relPath === '/' || relPath === '') {
        relPath = '/index.html';
      }

      const resolved = path.resolve(DIST_DIR, '.' + relPath);
      if (resolved !== DIST_DIR && !resolved.startsWith(DIST_DIR + path.sep)) {
        return new Response('Forbidden', { status: 403 });
      }

      const data = await fsp.readFile(resolved);
      const ext = path.extname(resolved).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const headers = {
        'Content-Type': contentType,
        'Cache-Control': 'no-cache',
      };
      if (ext === '.html') {
        headers['Content-Security-Policy'] = APP_CSP;
      }

      return new Response(data, {
        status: 200,
        headers,
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });
}

function buildMenu(win) {
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { type: 'separator' },
        {
          label: 'Toggle Developer Tools',
          accelerator: isMac ? 'Alt+Command+I' : 'Ctrl+Shift+I',
          click: () => win.webContents.toggleDevTools(),
        },
      ],
    },
    ...(isMac
      ? [
          {
            label: 'Window',
            submenu: [
              { role: 'minimize' },
              { role: 'zoom' },
              { type: 'separator' },
              { role: 'front' },
            ],
          },
        ]
      : []),
    {
      label: 'Help',
      submenu: [
        {
          label: 'Open User Guide',
          accelerator: isMac ? 'Command+?' : 'F1',
          click: () => openUserGuideWindow(),
        },
        {
          label: 'Buy Me a Coffee',
          click: () => shell.openExternal('https://buymeacoffee.com/kevin_b'),
        },
        { type: 'separator' },
        {
          label: 'Third-Party Licenses',
          click: () => openNoticesWindow(),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const state = loadWindowState();
  const win = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 1024,
    minHeight: 680,
    title: 'CoasterCraft 3D — Custom Coaster Designer',
    backgroundColor: '#020617',
    autoHideMenuBar: !isMac,
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (state.isMaximized) {
    win.maximize();
  }

  mainWindow = win;
  buildMenu(win);

  let saveTimer = null;
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveWindowState(win), 250);
  };
  win.on('resize', scheduleSave);
  win.on('move', scheduleSave);
  win.on('close', () => saveWindowState(win));
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  attachNavigationGuards(win);
  win.loadURL(`${APP_ORIGIN}/index.html`);
}

function registerDownloadHandler() {
  // Register once on the default session (avoids duplicate listeners on macOS window reopen)
  session.defaultSession.on('will-download', (_event, item) => {
    const filename = item.getFilename();
    const ext = path.extname(filename).toLowerCase();

    const filtersByExt = {
      '.3mf': [{ name: '3D Manufacturing Format (*.3mf)', extensions: ['3mf'] }],
      '.stl': [{ name: 'STL 3D Mesh (*.stl)', extensions: ['stl'] }],
      '.zip': [{ name: 'ZIP Archive (*.zip)', extensions: ['zip'] }],
      '.json': [{ name: 'CoasterCraft Project (*.json)', extensions: ['json'] }],
    };

    item.setSaveDialogOptions({
      title: 'Export CoasterCraft File',
      defaultPath: path.join(app.getPath('downloads'), filename),
      filters: filtersByExt[ext] || [{ name: 'All Files', extensions: ['*'] }],
    });
  });
}

// Single-instance lock for Windows/Linux file opening via double-click
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const filePath = findProjectFileInArgv(argv.slice(1));
    if (filePath) {
      openProjectFilePath(filePath);
    } else if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  // macOS Finder double-click / Open With handler
  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    openProjectFilePath(filePath);
  });

  ipcMain.handle('coaster:get-pending-project', () => {
    const payload = pendingProjectPayload;
    pendingProjectPayload = null;
    return payload;
  });

  app.whenReady().then(() => {
    registerAppProtocol();
    registerDownloadHandler();
    createWindow();

    const initialFile = findProjectFileInArgv(process.argv.slice(1));
    if (initialFile) {
      openProjectFilePath(initialFile);
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (!isMac) {
      app.quit();
    }
  });
}
