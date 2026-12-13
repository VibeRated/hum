// hum starter: a tiny helper that's always running on the Mac (a LaunchAgent, installed by
// scripts/setup-mac.sh). Its only job is to start the hum server when the iPhone asks, so the
// app's "Start Mac server" button works with one tap: no Shortcuts, no SSH, no password.
// It also runs the cable sync, so plugging the iPhone in copies its downloads over USB.
//   POST /start  → runs scripts/start-bg.sh (does nothing if hum is already up)
//   GET  /       → { hum: true|false }
// It can only start hum, which is already reachable on this network at :5173, so it exposes nothing new.
import http from 'node:http';
import { execFile, spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.HUM_STARTER_PORT || 5174);
const START = path.join(path.dirname(fileURLToPath(import.meta.url)), 'start-bg.sh');

const humUp = () => fetch('http://localhost:5173/api/config', { signal: AbortSignal.timeout(2000) }).then(r => r.ok, () => false);
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

let starting = null; // one start at a time; repeat taps wait for the same run
const start = () => starting ??= new Promise(resolve => {
  execFile('/bin/zsh', [START], { timeout: 60e3 }, (err, stdout) => {
    starting = null;
    resolve({ ok: !err, message: String(stdout || err?.message || '').trim().split('\n').pop() });
  });
});

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/start' && req.method === 'POST') {
    const r = await start();
    console.log(new Date().toISOString(), 'start →', r.message);
    return send(res, r.ok ? 200 : 500, r);
  }
  if (url.pathname === '/') return send(res, 200, { hum: await humUp() });
  send(res, 404, { error: 'not found' });
}).listen(PORT, '::', () => console.log(`hum starter listening on :${PORT}`));

// cable sync: whenever an iPhone is plugged into this Mac, copy the songs it wants into hum
// (scripts/usb-sync.js --watch). Restarted if it ever stops.
const watchCable = () => {
  const child = spawn(process.execPath, [path.join(path.dirname(START), 'usb-sync.js'), '--watch'], { stdio: 'inherit' });
  child.on('exit', () => setTimeout(watchCable, 10e3));
};
watchCable();
