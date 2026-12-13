// hum for Mac (desktop app): runs hum's server inside the app and shows the web UI in a window.
// Everything hum needs ships inside the app (server, yt-dlp, ffmpeg), so it works on a Mac with nothing installed.
//   npm start      run it from source
//   npm run dist   build dist/hum-<version>-mac.dmg
const { app, BrowserWindow, shell, nativeTheme, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const net = require('node:net');
const { execFile } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const APP_DIR = app.isPackaged ? path.join(process.resourcesPath, 'app') : path.resolve(__dirname, '..');
const BIN_SRC = app.isPackaged ? path.join(process.resourcesPath, 'bin') : path.join(__dirname, 'vendor', 'mac');
const DATA = app.getPath('userData'); // ~/Library/Application Support/hum
const BIN = path.join(DATA, 'bin');
const YTDLP = path.join(BIN, 'yt-dlp', 'yt-dlp_macos');
const PREFERRED_PORT = Number(process.env.HUM_DESKTOP_PORT || 5173); // HUM_DESKTOP_PORT: for testing next to a running hum

if (!app.requestSingleInstanceLock()) app.quit();

let win = null, quitting = false, port = PREFERRED_PORT;

/** Copies yt-dlp and ffmpeg out of the app into its data folder: yt-dlp can update itself there,
 *  and the copies lose the "downloaded from the internet" flag that would stop macOS running them. */
async function setUpTools() {
  fs.mkdirSync(BIN, { recursive: true });
  // copy the tools on first run and whenever the app itself is updated
  const marker = path.join(BIN, 'app-version');
  const copied = fs.existsSync(marker) && fs.readFileSync(marker, 'utf8') === app.getVersion();
  if (!copied || !fs.existsSync(YTDLP)) { // yt-dlp ships as its zip (its fast-starting folder build)
    fs.rmSync(path.join(BIN, 'yt-dlp'), { recursive: true, force: true });
    await new Promise((ok, fail) => execFile('ditto', ['-x', '-k', path.join(BIN_SRC, 'yt-dlp_macos.zip'), path.join(BIN, 'yt-dlp')], e => e ? fail(e) : ok()));
  }
  if (!copied || !fs.existsSync(path.join(BIN, 'ffmpeg'))) fs.copyFileSync(path.join(BIN_SRC, 'ffmpeg'), path.join(BIN, 'ffmpeg'));
  fs.chmodSync(path.join(BIN, 'ffmpeg'), 0o755);
  fs.writeFileSync(marker, app.getVersion());
  // yt-dlp runs this app as Node to solve YouTube's JavaScript challenges (only this small script sets that switch,
  // so the app's own window processes aren't affected)
  fs.writeFileSync(path.join(BIN, 'node'), `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec "${process.execPath}" "$@"\n`, { mode: 0o755 });
  await new Promise(ok => execFile('xattr', ['-cr', BIN], () => ok()));
  // YouTube changes often and old yt-dlp versions break: update it in the background, at most once a day
  const stamp = path.join(BIN, 'yt-dlp.updated');
  const last = fs.existsSync(stamp) ? fs.statSync(stamp).mtimeMs : 0;
  if (Date.now() - last > 24 * 3600e3) {
    execFile(YTDLP, ['-U'], { timeout: 120e3 }, err => { if (!err) fs.writeFileSync(stamp, new Date().toISOString()); });
  }
}

const isHum = p => fetch(`http://127.0.0.1:${p}/api/config`, { signal: AbortSignal.timeout(1500) }).then(r => r.ok).catch(() => false);
const portFree = p => new Promise(ok => {
  const s = net.createServer().once('error', () => ok(false)).once('listening', () => s.close(() => ok(true)));
  s.listen(p, '::');
});
const anyPort = () => new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });

async function startServer() {
  if (await isHum(PREFERRED_PORT)) return PREFERRED_PORT; // hum's server is already running on this Mac: use it
  const p = (await portFree(PREFERRED_PORT)) ? PREFERRED_PORT : await anyPort();
  Object.assign(process.env, {
    PORT: String(p),
    HUM_DATA: DATA,
    YTDLP,
    FFMPEG: path.join(BIN, 'ffmpeg'),
    HUM_NODE: path.join(BIN, 'node'),
  });
  await import(pathToFileURL(path.join(APP_DIR, 'server.js')).href);
  for (let i = 0; i < 100; i++) { if (await isHum(p)) return p; await new Promise(r => setTimeout(r, 150)); }
  throw new Error('hum’s server didn’t start');
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 960, minHeight: 620,
    title: 'hum', backgroundColor: '#07060a', show: false,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  win.webContents.setUserAgent(`${win.webContents.getUserAgent()} humDesktop`); // tells the page to use the desktop layout
  win.once('ready-to-show', () => win.show());
  // links to other sites open in the browser
  const local = u => { try { return ['localhost', '127.0.0.1'].includes(new URL(u).hostname); } catch { return false; } };
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!local(url)) { e.preventDefault(); shell.openExternal(url); } });
  // closing the window keeps the music playing; click the Dock icon to bring it back
  win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.loadURL(`http://localhost:${port}/`);
}

app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
app.on('activate', () => { if (win) win.show(); });
app.on('before-quit', () => { quitting = true; });

app.whenReady().then(async () => {
  nativeTheme.themeSource = 'dark';
  try {
    await setUpTools();
    port = await startServer();
    createWindow();
  } catch (e) {
    dialog.showErrorBox('hum couldn’t start', String(e?.message || e));
    app.quit();
  }
});
