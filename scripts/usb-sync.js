#!/usr/bin/env node
// Cable sync: copies the songs your iPhone wants straight into hum over USB.
// No Wi-Fi or data needed on the phone. The Mac fetches each song (its own internet),
// then copies it into the app with Xcode's devicectl.
//
//   ./scripts/usb-sync.sh            sync the iPhone plugged into this Mac
//   ./scripts/usb-sync.sh --watch    keep running; sync whenever an iPhone is plugged in
//   ./scripts/usb-sync.sh --sim      sync the booted iOS Simulator instead (for testing)
//
// How it works with the app: hum keeps Library/Application Support/sync.json up to date
// ({ want, have }). We copy the missing songs into Library/Application Support/incoming/,
// then a done-*.json naming them; hum moves them into its downloads when it sees that file.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, writeFile, rm, stat, copyFile, rename } from 'node:fs/promises';
import { existsSync, createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUNDLE = 'com.danielzusman.hum';
const SUPPORT = 'Library/Application Support';
const STAGE = path.join(ROOT, '.cache', 'usb');
const SERVER = 'http://localhost:5173';
const BATCH = 8;
const args = process.argv.slice(2);
const SIM = args.includes('--sim');
const WATCH = args.includes('--watch');
const log = (...a) => console.log(new Date().toLocaleTimeString(), ...a);

// ---------- talking to the phone ----------
async function findPhone() {
  const out = path.join(os.tmpdir(), `hum-devices-${process.pid}.json`);
  try {
    await run('xcrun', ['devicectl', 'list', 'devices', '-q', '-j', out], { timeout: 30e3 });
    const { result } = JSON.parse(await readFile(out, 'utf8'));
    return (result?.devices || []).find(d => d.hardwareProperties?.reality === 'physical'
      && d.connectionProperties?.transportType === 'wired' && d.connectionProperties?.pairingState === 'paired');
  } catch { return null; } finally { rm(out, { force: true }); }
}

/** File access to the app's container: devicectl for a real iPhone, plain files for the simulator. */
async function container(phone) {
  if (SIM) {
    const { stdout } = await run('xcrun', ['simctl', 'get_app_container', 'booted', BUNDLE, 'data']);
    const base = stdout.trim();
    return {
      name: 'Simulator',
      get: async (rel, dest) => copyFile(path.join(base, rel), dest),
      put: async (files, relDir) => {
        await mkdir(path.join(base, relDir), { recursive: true });
        for (const f of files) { const to = path.join(base, relDir, path.basename(f)); await copyFile(f, to + '.tmp'); await rename(to + '.tmp', to); }
      },
    };
  }
  const id = phone.hardwareProperties.udid;
  const dc = (...a) => run('xcrun', ['devicectl', 'device', 'copy', ...a, '--device', id, '--domain-type', 'appDataContainer', '--domain-identifier', BUNDLE, '-q'], { timeout: 10 * 60e3 });
  return {
    name: phone.deviceProperties?.name || 'iPhone',
    get: (rel, dest) => dc('from', '--source', rel, '--destination', dest),
    put: async (files, relDir) => {
      try { await dc('to', ...files.flatMap(f => ['--source', f]), '--destination', relDir + '/'); }
      catch { for (const f of files) await dc('to', '--source', f, '--destination', `${relDir}/${path.basename(f)}`); } // one at a time if a batch is refused
    },
  };
}

// ---------- getting songs onto the Mac ----------
async function ensureServer() {
  try { if ((await fetch(`${SERVER}/api/config`, { signal: AbortSignal.timeout(2000) })).ok) return; } catch {}
  log('Starting hum on this Mac…');
  await run('/bin/zsh', [path.join(ROOT, 'scripts', 'start-bg.sh')], { timeout: 70e3 });
}

async function fetchSong(id) {
  const file = path.join(STAGE, `${id}.m4a`);
  if (existsSync(file) && (await stat(file)).size > 10_000) return file;
  const r = await fetch(`${SERVER}/api/stream/${id}`, { signal: AbortSignal.timeout(5 * 60e3) });
  if (!r.ok) throw new Error(`server said ${r.status}`);
  await pipeline(Readable.fromWeb(r.body), createWriteStream(file + '.part'));
  if ((await stat(file + '.part')).size < 10_000) throw new Error('file too small');
  await rename(file + '.part', file);
  return file;
}

// ---------- one sync ----------
let busy = false;
// one sync at a time across processes too (the helper's watcher and a manual run)
const LOCK = path.join(STAGE, '.lock');
async function lock() {
  await mkdir(STAGE, { recursive: true });
  try { await writeFile(LOCK, String(process.pid), { flag: 'wx' }); return true; }
  catch {
    const pid = Number(await readFile(LOCK, 'utf8').catch(() => 0));
    try { if (pid) { process.kill(pid, 0); return false; } } catch {} // that sync is still running
    await rm(LOCK, { force: true }); // left behind by a sync that died
    return lock();
  }
}
async function syncOnce() {
  if (busy) return; busy = true;
  if (!(await lock())) { if (!WATCH) log('Another sync is already running (the automatic one). It will finish the job.'); busy = false; return; }
  try {
    const phone = SIM ? null : await findPhone();
    if (!SIM && !phone) { if (!WATCH) log('No iPhone found. Plug it into this Mac with a cable, unlock it, and tap Trust if asked.'); return; }
    const c = await container(phone);
    await mkdir(STAGE, { recursive: true });

    const manifest = path.join(STAGE, 'sync.json');
    try { await c.get(`${SUPPORT}/sync.json`, manifest); }
    catch { log(`Couldn't read hum on ${c.name}. Unlock the phone and open hum once (it needs the version with cable sync).`); return; }
    const { want = [], have = [] } = JSON.parse(await readFile(manifest, 'utf8'));
    const haveSet = new Set(have);
    const missing = want.filter(id => /^[\w-]{11}$/.test(id) && !haveSet.has(id));
    if (!missing.length) { if (!WATCH) log(`${c.name}: all ${want.length} downloads are already on the phone.`); return; }

    log(`${c.name}: ${missing.length} of ${want.length} songs to copy`);
    await ensureServer();
    let done = 0, failed = 0;
    for (let i = 0; i < missing.length; i += BATCH) {
      const batch = [];
      for (const id of missing.slice(i, i + BATCH)) {
        try { batch.push({ id, file: await fetchSong(id) }); }
        catch (e) { failed++; log(`  couldn't get ${id}: ${e.message}`); }
      }
      if (!batch.length) continue;
      await c.put(batch.map(b => b.file), `${SUPPORT}/incoming`);
      // the marker goes last: hum only takes songs a marker names, so it never plays a half-copied file
      const marker = path.join(STAGE, `done-${Date.now()}.json`);
      await writeFile(marker, JSON.stringify({ ids: batch.map(b => b.id) }));
      await c.put([marker], `${SUPPORT}/incoming`);
      await rm(marker, { force: true });
      done += batch.length;
      log(`  copied ${done} of ${missing.length}`);
    }
    log(`Done: ${done} song${done === 1 ? '' : 's'} copied to ${c.name}${failed ? `, ${failed} failed (try again later)` : ''}.`);
    for (const b of missing) await rm(path.join(STAGE, `${b}.m4a`), { force: true }).catch(() => {});
  } catch (e) {
    log('Sync stopped:', e.message?.split('\n')[0]);
  } finally { busy = false; await rm(LOCK, { force: true }); }
}

if (!WATCH) { await syncOnce(); }
else {
  // watch mode: notice a cable cheaply (ioreg), then sync; re-check every 2 minutes while plugged in
  log('Waiting for an iPhone on the cable…');
  let plugged = false, last = 0;
  const usbPhone = async () => { try { const { stdout } = await run('ioreg', ['-p', 'IOUSB', '-w0']); return /iPhone/.test(stdout); } catch { return false; } };
  setInterval(async () => {
    const now = await usbPhone(), was = plugged;
    plugged = now;
    if (!now && was) log('iPhone unplugged');
    if (now && (!was || Date.now() - last > 120e3)) { last = Date.now(); if (!was) log('iPhone plugged in'); await syncOnce(); }
  }, 5000);
}
