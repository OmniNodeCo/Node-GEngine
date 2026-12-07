/**
 * Node-GEngine — Desktop app (Electron main process)
 *
 * Runs the engine/editor server *inside* the app process on a private
 * loopback port and shows the editor in a native window with a native
 * menu bar. Nothing is exposed on the network and no external browser is
 * involved.
 *
 * Env:
 *   GENGINE_DATA_DIR  override where projects are stored
 *                     (default: the OS per-user app-data folder)
 *   GENGINE_SMOKE=1   CI self-test: load the editor, verify it booted,
 *                     print a JSON report and exit (0 = pass)
 *   GENGINE_SMOKE_REPORT  also write that report to this file (Windows GUI
 *                     executables do not reliably write to a piped stdout)
 */
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const SMOKE = process.env.GENGINE_SMOKE === '1';

// AppImages on distros that restrict unprivileged user namespaces (e.g.
// Ubuntu 24.04+) cannot start Chromium's sandbox from a read-only FUSE
// mount. The window only ever loads our own loopback server, and
// navigation to other origins is blocked below.
if (process.platform === 'linux' && process.env.APPIMAGE) {
  app.commandLine.appendSwitch('no-sandbox');
}

// One editor instance at a time; a second launch focuses the first window.
if (!SMOKE && !app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

// Store projects in the per-user app-data folder:
//   Windows  %APPDATA%\Node-GEngine
//   macOS    ~/Library/Application Support/Node-GEngine
//   Linux    ~/.config/Node-GEngine
// Must be set before server.js is loaded (it resolves DATA_DIR at import).
if (!process.env.GENGINE_DATA_DIR) {
  process.env.GENGINE_DATA_DIR = SMOKE
    ? path.join(app.getPath('temp'), `node-gengine-smoke-${process.pid}`)
    : app.getPath('userData');
}
const engineServer = require('../server.js');

let mainWindow = null;
let baseUrl = null;

function isInternal(url) {
  return typeof url === 'string' && url.startsWith(baseUrl + '/');
}

function hardenWebContents(contents) {
  // Links to other sites open in the user's default browser, never inside
  // the app window.
  contents.on('will-navigate', (event, url) => {
    if (!isInternal(url)) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });
  contents.setWindowOpenHandler(({ url }) => {
    if (isInternal(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1000,
          height: 700,
          backgroundColor: '#0b0f17',
          autoHideMenuBar: true,
          webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
        }
      };
    }
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    title: 'Node-GEngine',
    backgroundColor: '#0b0f17',
    show: false,
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.once('ready-to-show', () => {
    if (!SMOKE) mainWindow.show();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  if (SMOKE) runSmokeTest(mainWindow);
  mainWindow.loadURL(baseUrl + '/');
}

// ---------------------------------------------------------------- menu ----

// Menu actions drive the editor's own toolbar so behavior (confirm dialogs,
// toasts, dirty tracking) is identical to clicking the buttons.
function clickToolbar(id) {
  const win = BrowserWindow.getFocusedWindow() || mainWindow;
  if (!win) return;
  win.webContents.executeJavaScript(
    `(() => { const b = document.getElementById(${JSON.stringify(id)}); if (b && !b.disabled) b.click(); })()`
  );
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const item = (label, id, accelerator, extra = {}) => ({
    label,
    accelerator,
    click: () => clickToolbar(id),
    ...extra
  });
  // Ctrl/Cmd+S and Ctrl/Cmd+E are already handled by the editor's keydown
  // handler; show them in the menu without registering them twice.
  const shown = { registerAccelerator: false };

  const template = [
    ...(isMac
      ? [{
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
            { role: 'quit' }
          ]
        }]
      : []),
    {
      label: '&File',
      submenu: [
        item('New Project', 'btnNew', 'CmdOrCtrl+N'),
        item('Open Project…', 'btnLoad', 'CmdOrCtrl+O'),
        item('Examples…', 'btnExamples'),
        { type: 'separator' },
        item('Save', 'btnSave', 'CmdOrCtrl+S', shown),
        { type: 'separator' },
        item('Import Project JSON…', 'btnImport', 'CmdOrCtrl+Shift+O'),
        item('Export Standalone HTML…', 'btnExport', 'CmdOrCtrl+E', shown),
        item('Export for Roblox…', 'btnRoblox'),
        { type: 'separator' },
        {
          label: 'Show Projects Folder',
          click: () => shell.openPath(engineServer.PROJECTS_DIR)
        },
        ...(isMac ? [] : [{ type: 'separator' }, { role: 'quit', label: 'E&xit' }])
      ]
    },
    { role: 'editMenu' },
    {
      label: '&View',
      submenu: [
        item('Toggle Grid', 'btnGrid', 'CmdOrCtrl+G'),
        item('Toggle Snap', 'btnSnap', 'CmdOrCtrl+Shift+G'),
        item('Animation Timeline', 'btnTimeline', 'CmdOrCtrl+T'),
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'toggleDevTools' }
      ]
    },
    {
      label: '&Game',
      submenu: [
        item('Play', 'btnPlay', 'F5'),
        item('Stop', 'btnStop', 'Shift+F5')
      ]
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        {
          label: 'Node-GEngine on GitHub',
          click: () => shell.openExternal('https://github.com/OmniNodeCo/Node-GEngine')
        },
        ...(isMac
          ? []
          : [{
              label: 'About Node-GEngine',
              click: () =>
                dialog.showMessageBox(mainWindow, {
                  type: 'info',
                  title: 'About Node-GEngine',
                  message: `Node-GEngine ${app.getVersion()}`,
                  detail:
                    '2D drag-and-drop, no-code game engine.\n\n' +
                    `Projects folder:\n${engineServer.PROJECTS_DIR}`
                })
            }])
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------- smoke test ----

function smokeReport(obj) {
  const line = JSON.stringify(obj);
  console.log(line);
  if (process.env.GENGINE_SMOKE_REPORT) {
    try { fs.writeFileSync(process.env.GENGINE_SMOKE_REPORT, line + '\n'); } catch { /* best effort */ }
  }
}

function runSmokeTest(win) {
  const fail = (reason) => {
    smokeReport({ ok: false, reason });
    app.exit(1);
  };
  const timer = setTimeout(() => fail('timeout waiting for editor to load'), 60000);
  win.webContents.on('did-fail-load', (_e, code, desc) => fail(`did-fail-load ${code} ${desc}`));
  win.webContents.on('render-process-gone', (_e, d) => fail(`renderer gone: ${d.reason}`));
  win.webContents.once('did-finish-load', async () => {
    try {
      // Give the editor's init a moment, then inspect it from the inside.
      await new Promise((r) => setTimeout(r, 1500));
      const report = await win.webContents.executeJavaScript(`(async () => {
        const r = {};
        r.title = document.title;
        r.app = typeof window.App === 'object' && typeof App.serialize === 'function';
        r.engine = typeof window.GEngine === 'function';
        r.toolbar = ['btnNew','btnSave','btnPlay','btnExport'].every((id) => !!document.getElementById(id));
        r.objects = (App.serialize().objects || []).length;
        const api = await fetch('/api/projects').then((x) => x.json());
        r.projects = (api.projects || []).length;
        const eng = await fetch('/api/engine').then((x) => x.text());
        r.engineBytes = eng.length;
        return r;
      })()`);
      clearTimeout(timer);
      const ok = report.app && report.engine && report.toolbar && report.projects > 0 && report.engineBytes > 10000;
      smokeReport({ ok, platform: process.platform, arch: process.arch, electron: process.versions.electron, dataDir: process.env.GENGINE_DATA_DIR, ...report });
      app.exit(ok ? 0 : 1);
    } catch (err) {
      fail(String((err && err.stack) || err));
    }
  });
}

// ------------------------------------------------------------ lifecycle ----

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.on('web-contents-created', (_e, contents) => {
  // Every window (main editor + any game preview windows) gets the same
  // navigation rules.
  if (contents.getType() === 'window' && baseUrl) hardenWebContents(contents);
});

app.whenReady().then(async () => {
  try {
    const { url } = await engineServer.start({ port: 0, host: '127.0.0.1' });
    baseUrl = url;
  } catch (err) {
    if (SMOKE) {
      smokeReport({ ok: false, reason: 'server failed: ' + err.message });
      app.exit(1);
      return;
    }
    dialog.showErrorBox('Node-GEngine failed to start', String(err && err.message));
    app.quit();
    return;
  }
  buildMenu();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  try { engineServer.server.close(); } catch { /* already closed */ }
});
