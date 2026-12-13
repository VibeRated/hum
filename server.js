// Hum — tiny server: YouTube search + audio proxy + static files. No npm deps.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, stat, rename, readdir, unlink as unlinkP } from 'node:fs/promises';
import { existsSync, readFileSync, writeFileSync, createReadStream, createWriteStream, mkdirSync, utimes, unlink } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import * as ytm from './ytmusic.js';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
// where hum keeps its caches and .env: the project folder, or the app-data folder when the desktop app runs it
const DATA = process.env.HUM_DATA || ROOT;

// --- .env (optional) -------------------------------------------------------
const envFile = path.join(DATA, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || '::'; // IPv4 + IPv6, so phones connecting over either work first try
const YTDLP = process.env.YTDLP || (existsSync(path.join(ROOT, '.venv/bin/yt-dlp')) ? path.join(ROOT, '.venv/bin/yt-dlp') : 'yt-dlp');
const NODE_BIN = process.env.HUM_NODE || process.execPath; // let yt-dlp use this node to solve YouTube's JS challenges

function ytdlp(args, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const p = spawn(YTDLP, ['--no-warnings', '--js-runtimes', `node:${NODE_BIN}`, ...args]);
    let out = '', err = '';
    const t = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('yt-dlp timed out')); }, timeoutMs);
    p.stdout.on('data', d => (out += d));
    p.stderr.on('data', d => (err += d));
    p.on('error', e => { clearTimeout(t); reject(e); });
    p.on('close', code => {
      clearTimeout(t);
      code === 0 ? resolve(out) : reject(new Error(err.trim().split('\n').pop() || `yt-dlp exited ${code}`));
    });
  });
}

// --- search ----------------------------------------------------------------
const searchCache = new Map(); // q -> {at, data}
// YouTube Music's own song search (official "Topic" uploads with artist/album/art).
const ytmSongs = (q, limit) => ytm.songs(q, limit);

async function search(q) {
  const hit = searchCache.get(q);
  if (hit && Date.now() - hit.at < 10 * 60e3) return hit.data;
  const [songs, raw] = await Promise.all([
    // keep the top official song plus any others at least 2% as popular (drops obscure covers)
    ytmSongs(q, 6).then(l => l.filter((t, i) => i === 0 || t.plays >= (l[0].plays || 0) * 0.02).slice(0, 4))
      .catch(e => { console.warn('ytm search:', e.message); return []; }),
    ytdlp([`ytsearch25:${q}`, '--flat-playlist', '-J']),
  ]);
  const seen = new Set(songs.map(t => t.id));
  const videos = (JSON.parse(raw).entries || [])
    .filter(e => e && e.id && e.id.length === 11 && e.live_status !== 'is_live' && e.duration)
    .map(e => ({
      id: e.id,
      title: e.title,
      artist: e.channel || e.uploader || '',
      duration: e.duration,
      thumb: `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`,
    }))
    .filter(t => !seen.has(t.id));
  const data = [...songs, ...videos];
  searchCache.set(q, { at: Date.now(), data });
  if (searchCache.size > 200) searchCache.delete(searchCache.keys().next().value);
  return data;
}

// --- audio URL resolution (cached, de-duplicated) ---------------------------
// Resolves a video id to {url, size, type} for its audio-only stream.
const CODEC = (process.env.AUDIO_CODEC || 'opus').toLowerCase();
const urlCache = new Map(); // id -> {at, info} | {pending}
// codec: 'opus' (default; the iPhone app) or 'aac' (hum for Mac and Safari: Apple's Mac decoders
// can't read Opus-in-MP4, so those players would run silently)
function resolveAudio(id, force = false, codec = CODEC) {
  const key = `${codec}:${id}`;
  const c = urlCache.get(key);
  if (!force && c) {
    if (c.pending) return c.pending;
    if (Date.now() - c.at < 3 * 3600e3) return Promise.resolve(c.info);
  }
  // Opus (YouTube's best free audio) by default; it's repackaged into MP4, which iPhones
  // play natively. AUDIO_CODEC=aac in .env switches back to YouTube's AAC.
  const fmt = codec === 'aac'
    ? 'bestaudio[ext=m4a][protocol^=http]/bestaudio[protocol^=http]'
    : 'bestaudio[acodec=opus][protocol^=http]/bestaudio[ext=m4a][protocol^=http]/bestaudio[protocol^=http]';
  const pending = ytdlp([
    '-f', fmt,
    '-O', '%(available_at)s|%(filesize)s|%(ext)s|%(url)s', `https://www.youtube.com/watch?v=${id}`,
  ], 45000)
    .then(async out => {
      const [avail, fs, ext, ...rest] = out.trim().split('\n')[0].split('|');
      // YouTube's TV client makes the URL valid only after a short "ad" (~6s). Wait it out.
      const wait = Number(avail) * 1000 + 400 - Date.now();
      if (wait > 0) await new Promise(r => setTimeout(r, Math.min(wait, 20000)));
      const url = rest.join('|');
      const size = Number(new URL(url).searchParams.get('clen')) || Number(fs) || 0;
      const info = { url, size, type: ext === 'webm' ? 'audio/webm' : 'audio/mp4' };
      urlCache.set(key, { at: Date.now(), info });
      return info;
    })
    .catch(e => { urlCache.delete(key); throw e; });
  urlCache.set(key, { pending });
  return pending;
}

// YouTube's CDN is unreliable with Range headers (and throttles big requests), so
// we fetch slices with its own `&range=start-end` parameter and answer the
// browser with proper 206 responses. Safari/iOS requires byte-range support.
const CHUNK = 2 * 1024 * 1024;
async function fetchSlice(info, start, end, signal) {
  const u = `${info.url}&range=${start}-${end}`;
  const r = await fetch(u, { signal });
  if (!r.ok) { r.body?.cancel().catch(() => {}); const e = new Error(`upstream ${r.status}`); e.status = r.status; throw e; }
  return r;
}

async function pipeBody(r, res) {
  for await (const chunk of r.body) {
    if (res.destroyed) return;
    if (!res.write(chunk)) await new Promise(ok => res.once('drain', ok));
  }
}

async function streamDirect(req, res, id, codec = CODEC) {
  const ac = new AbortController();
  res.on('close', () => ac.abort());

  let info = await resolveAudio(id, false, codec);
  if (!info.size) info = await resolveAudio(id, true, codec);
  const size = info.size;
  if (!size) throw new Error('unknown stream size');

  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  let start = 0, end = size - 1;
  if (m) {
    if (m[1] === '' && m[2]) { start = Math.max(0, size - Number(m[2])); }
    else { start = Number(m[1] || 0); if (m[2]) end = Math.min(Number(m[2]), size - 1); }
  }
  if (start >= size) {
    res.writeHead(416, { 'Content-Range': `bytes */${size}` });
    return res.end();
  }
  // Always answer the full requested range (iOS's AVPlayer rejects short answers);
  // it's streamed from YouTube in CHUNK-sized slices below.

  // first slice (with one re-resolve on 403 — the signed URL may have expired)
  let first;
  const firstEnd = Math.min(end, start + CHUNK - 1);
  try { first = await fetchSlice(info, start, firstEnd, ac.signal); }
  catch (e) {
    if (ac.signal.aborted) return;
    info = await resolveAudio(id, true, codec);
    first = await fetchSlice(info, start, firstEnd, ac.signal);
  }

  const headers = { 'Content-Type': info.type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Content-Length': end - start + 1 };
  if (m) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  res.writeHead(m ? 206 : 200, headers);
  if (req.method === 'HEAD') { first.body?.cancel().catch(() => {}); return res.end(); }

  try {
    await pipeBody(first, res);
    // no Range header: keep going in chunks until the whole file is sent
    for (let s = firstEnd + 1; s <= end && !res.destroyed; s += CHUNK) {
      await pipeBody(await fetchSlice(info, s, Math.min(end, s + CHUNK - 1), ac.signal), res);
    }
    res.end();
  } catch {
    res.destroy();
  }
}

// --- cached, remuxed files ---------------------------------------------------
// YouTube serves "fragmented" MP4 (DASH). Apple's AVPlayer misreads its length
// (reports ~2x), so we download each song once, remux it losslessly into a
// regular MP4 with ffmpeg, cache it on disk and serve that with byte ranges.
const CACHE = path.join(DATA, '.cache', 'audio');
mkdirSync(CACHE, { recursive: true });
const CACHE_LIMIT = Number(process.env.CACHE_MB || 2048) * 1024 * 1024;
const FFMPEG = process.env.FFMPEG || [path.join(process.env.HOME || '', '.local/bin/ffmpeg'), '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find(f => existsSync(f)) || 'ffmpeg';
const building = new Map(); // id -> Promise<file>

function run(cmd, args) {
  return new Promise((ok, fail) => {
    const p = spawn(cmd, args); let err = '';
    p.stderr.on('data', d => (err += d));
    p.on('error', fail);
    p.on('close', c => (c === 0 ? ok() : fail(new Error(err.trim().split('\n').pop() || `${cmd} exited ${c}`))));
  });
}

async function download(id, dest, codec = CODEC) {
  let info = await resolveAudio(id, false, codec);
  const out = createWriteStream(dest);
  try {
    // fetch up to 4 slices at once, write them in order
    const slices = [];
    for (let s = 0; s < info.size; s += CHUNK) slices.push([s, Math.min(info.size - 1, s + CHUNK - 1)]);
    const get = async ([a, b]) => {
      try { return Buffer.from(await (await fetchSlice(info, a, b)).arrayBuffer()); }
      catch { info = await resolveAudio(id, true, codec); return Buffer.from(await (await fetchSlice(info, a, b)).arrayBuffer()); }
    };
    const inflight = [];
    for (let i = 0; i < slices.length; i++) {
      inflight.push(get(slices[i]));
      if (inflight.length >= 4 || i === slices.length - 1) {
        for (const buf of await Promise.all(inflight.splice(0))) {
          if (!out.write(buf)) await new Promise(r => out.once('drain', r));
        }
      }
    }
  } finally {
    await new Promise(r => out.end(r));
  }
  return info;
}

function cached(id, codec = CODEC) {
  const key = `${codec}:${id}`;
  if (building.has(key)) return building.get(key);
  const final = path.join(CACHE, `${id}.${codec === 'aac' ? 'a' : 'o'}.m4a`);
  // a version already saved plays instantly (the Opus player can use any; AAC players need AAC)
  const candidates = codec === 'aac' ? [final, path.join(CACHE, `${id}.m4a`)] : [final, path.join(CACHE, `${id}.o.m4a`), path.join(CACHE, `${id}.a.m4a`), path.join(CACHE, `${id}.m4a`)];
  const have = candidates.find(f => existsSync(f));
  if (have) { utimes(have, new Date(), new Date(), () => {}); return Promise.resolve(have); }
  const job = (async () => {
    const raw = path.join(CACHE, `${id}.${codec}.part`), tmp = path.join(CACHE, `${id}.${codec}.tmp.m4a`);
    const t0 = Date.now();
    const info = await download(id, raw, codec);
    try {
      await run(FFMPEG, ['-v', 'error', '-y', '-i', raw, '-map', '0:a:0', '-c', 'copy', '-f', 'mp4', '-movflags', '+faststart', tmp]);
      await rename(tmp, final);
    } catch (e) {
      console.warn('remux failed, serving original:', e.message);
      await rename(raw, final);
    }
    unlink(raw, () => {});
    console.log(`cached ${id} (${info.type === 'audio/webm' ? 'opus' : 'aac'}) in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    prune();
    return final;
  })().finally(() => building.delete(key));
  building.set(key, job);
  return job;
}

async function prune() {
  try {
    const files = await Promise.all((await readdir(CACHE)).filter(f => f.endsWith('.m4a') && !f.includes('.tmp')).map(async f => {
      const s = await stat(path.join(CACHE, f)); return { f, size: s.size, t: s.mtimeMs };
    }));
    let total = files.reduce((a, b) => a + b.size, 0);
    for (const x of files.sort((a, b) => a.t - b.t)) {
      if (total <= CACHE_LIMIT) break;
      await unlinkP(path.join(CACHE, x.f)).catch(() => {}); total -= x.size;
    }
  } catch {}
}

async function serveFile(req, res, file, type = 'audio/mp4') {
  const { size } = await stat(file);
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  let start = 0, end = size - 1;
  if (m) {
    if (m[1] === '' && m[2]) start = Math.max(0, size - Number(m[2]));
    else { start = Number(m[1] || 0); if (m[2]) end = Math.min(Number(m[2]), size - 1); }
    if (start >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
  }
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Content-Length': end - start + 1 };
  if (m) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  res.writeHead(m ? 206 : 200, headers);
  if (req.method === 'HEAD') return res.end();
  createReadStream(file, { start, end }).pipe(res);
}

async function streamAudio(req, res, id, codec = CODEC) {
  console.log(`stream ${id}${codec !== CODEC ? ` (${codec})` : ''} ${req.headers.range || 'full'}`);
  let file;
  try { file = await cached(id, codec); }
  catch (e) { console.warn(`cache failed for ${id}: ${e.message} — streaming directly`); return streamDirect(req, res, id, codec); }
  if (res.destroyed) return;
  return serveFile(req, res, file);
}

// --- covers -----------------------------------------------------------------
// Album art and thumbnails go through here: fetched once (with retries), kept on disk, then served
// from the Mac. Only image hosts hum actually uses are allowed.
const IMG_CACHE = path.join(DATA, '.cache', 'img');
mkdirSync(IMG_CACHE, { recursive: true });
const IMG_HOSTS = /^(lh\d\.googleusercontent\.com|yt\d\.(ggpht|googleusercontent)\.com|i\d?\.ytimg\.com|i\.scdn\.co|mosaic\.scdn\.co|[\w-]+\.spotifycdn\.com)$/;
const imgInflight = new Map();
// keep the cover cache under ~400 MB: drop the least recently added covers at startup
(async () => {
  try {
    const files = (await readdir(IMG_CACHE)).filter(f => /^[0-9a-f]{40}$/.test(f));
    const info = await Promise.all(files.map(async f => ({ f, s: await stat(path.join(IMG_CACHE, f)) })));
    let total = info.reduce((a, x) => a + x.s.size, 0);
    for (const x of info.sort((a, b) => a.s.mtimeMs - b.s.mtimeMs)) {
      if (total < 400 * 1024 * 1024) break;
      total -= x.s.size; await unlinkP(path.join(IMG_CACHE, x.f)).catch(() => {}); await unlinkP(path.join(IMG_CACHE, x.f + '.type')).catch(() => {});
    }
  } catch {}
})();
async function fetchCover(u, file) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(12e3), headers: { 'User-Agent': UA, Accept: 'image/jpeg,image/png,image/*;q=0.8' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const type = r.headers.get('content-type') || 'image/jpeg';
      if (!type.startsWith('image/')) throw new Error(`not an image (${type})`);
      const buf = Buffer.from(await r.arrayBuffer());
      writeFileSync(file + '.tmp', buf); await rename(file + '.tmp', file);
      writeFileSync(file + '.type', type);
      return;
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise(res => setTimeout(res, 400 * attempt));
    }
  }
}
async function serveCover(req, res, u) {
  let host; try { host = new URL(u).hostname; } catch { return json(res, { error: 'bad url' }, 400); }
  if (!u.startsWith('https://') || !IMG_HOSTS.test(host)) return json(res, { error: 'host not allowed' }, 400);
  const file = path.join(IMG_CACHE, createHash('sha1').update(u).digest('hex'));
  if (!existsSync(file)) {
    if (!imgInflight.has(file)) imgInflight.set(file, fetchCover(u, file).finally(() => imgInflight.delete(file)));
    try { await imgInflight.get(file); }
    catch (e) { console.warn('cover failed:', e.message, u.slice(0, 80)); res.writeHead(302, { Location: u }); return res.end(); } // let the app try Google directly
  }
  const type = existsSync(file + '.type') ? readFileSync(file + '.type', 'utf8') : 'image/jpeg';
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable' });
  createReadStream(file).pipe(res);
}

// --- Spotify playlist import --------------------------------------------------
// Reads a public playlist/album's track list (Spotify's embed page — no keys
// needed, first 100 tracks; or the Web API if SPOTIFY_CLIENT_ID/SECRET are set),
// then finds the best YouTube match for each track.
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

function parseSpotify(url) {
  const m = /(playlist|album)[/:]([A-Za-z0-9]{10,})/.exec(url || '');
  return m ? { kind: m[1], id: m[2] } : null;
}

let spToken = null;
const spotifyKeys = () => process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET;
async function spotifyToken(cid = process.env.SPOTIFY_CLIENT_ID, sec = process.env.SPOTIFY_CLIENT_SECRET) {
  if (spToken && spToken.exp > Date.now() && spToken.cid === cid) return spToken.v;
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST', body: 'grant_type=client_credentials', signal: AbortSignal.timeout(10e3),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(`${cid}:${sec}`).toString('base64') },
  });
  if (!r.ok) throw new Error(r.status === 400 || r.status === 401 ? 'Spotify didn’t accept those keys' : `Spotify login failed (${r.status})`);
  const j = await r.json(); spToken = { v: j.access_token, cid, exp: Date.now() + (j.expires_in - 60) * 1000 };
  return spToken.v;
}

/** Public playlists on Spotify matching a search (official Web API; needs the free developer keys). */
async function spotifySearch(q) {
  const token = await spotifyToken();
  const r = await fetch(`https://api.spotify.com/v1/search?type=playlist&limit=20&q=${encodeURIComponent(q)}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10e3) });
  if (!r.ok) throw new Error(`Spotify search failed (${r.status})`);
  const j = await r.json();
  return (j.playlists?.items || []).filter(Boolean).map(p => ({
    id: p.id, url: p.external_urls?.spotify || `https://open.spotify.com/playlist/${p.id}`,
    name: p.name, owner: p.owner?.display_name || '', songs: p.tracks?.total || 0,
    image: p.images?.[0]?.url || '', description: (p.description || '').replace(/<[^>]+>/g, '').slice(0, 140),
  }));
}

/** Saves the Spotify developer keys into .env (only from this Mac). */
async function saveSpotifyKeys(cid, sec) {
  cid = String(cid || '').trim(); sec = String(sec || '').trim();
  if (!/^[0-9a-f]{32}$/i.test(cid) || !/^[0-9a-f]{32}$/i.test(sec)) throw new Error('Those don’t look like Spotify keys (each is 32 letters and numbers)');
  spToken = null;
  await spotifyToken(cid, sec); // check them with Spotify first
  const lines = existsSync(envFile) ? readFileSync(envFile, 'utf8').split('\n') : [];
  const set = (k, v) => { const i = lines.findIndex(l => l.startsWith(k + '=')); if (i >= 0) lines[i] = `${k}=${v}`; else lines.push(`${k}=${v}`); };
  set('SPOTIFY_CLIENT_ID', cid); set('SPOTIFY_CLIENT_SECRET', sec);
  writeFileSync(envFile, lines.join('\n').replace(/^\n+/, '') + (lines.at(-1) === '' ? '' : '\n'));
  process.env.SPOTIFY_CLIENT_ID = cid; process.env.SPOTIFY_CLIENT_SECRET = sec;
}

async function spotifyApi(kind, id) {
  if (!spotifyKeys()) return null;
  await spotifyToken();
  const get = async u => { const r = await fetch(u, { headers: { Authorization: `Bearer ${spToken.v}` } }); if (!r.ok) throw new Error(`Spotify API ${r.status}`); return r.json(); };
  const meta = await get(`https://api.spotify.com/v1/${kind}s/${id}?fields=name,images`);
  const tracks = [];
  let next = `https://api.spotify.com/v1/${kind}s/${id}/tracks?limit=${kind === 'album' ? 50 : 100}`;
  while (next && tracks.length < 2000) {
    const page = await get(next);
    for (const it of page.items) {
      const t = it.track || it; if (!t || !t.name) continue;
      tracks.push({ title: t.name, artists: t.artists.map(a => a.name), duration: Math.round(t.duration_ms / 1000) });
    }
    next = page.next;
  }
  return { name: meta.name, cover: meta.images?.[0]?.url || '', tracks, capped: false };
}

async function spotifyEmbed(kind, id) {
  const r = await fetch(`https://open.spotify.com/embed/${kind}/${id}`, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`Spotify returned ${r.status} — is the playlist public?`);
  const html = await r.text();
  const m = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  const e = m && JSON.parse(m[1])?.props?.pageProps?.state?.data?.entity;
  if (!e?.trackList) throw new Error('Couldn’t read that playlist — is it public?');
  const tracks = e.trackList.map(t => ({
    title: t.title, artists: String(t.subtitle || '').split(/,\s*/).map(x => x.replace(/ /g, ' ').trim()).filter(Boolean),
    duration: Math.round((t.duration || 0) / 1000),
  }));
  const cover = e.coverArt?.sources?.sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url || '';
  return { name: e.name || e.title || 'Spotify import', cover, tracks, capped: tracks.length >= 100 };
}

const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const cleanTitle = t => String(t).replace(/\s*[\(\[](feat|ft|with|from)\b[^\)\]]*[\)\]]/gi, '').replace(/\s+-\s+(remaster(ed)?|\d{4} remaster).*$/i, '').trim();
const BAD = ['live', 'cover', 'remix', 'sped up', 'speed up', 'slowed', 'reverb', 'karaoke', 'instrumental', '8d', 'nightcore', 'reaction', '1 hour', 'loop', 'acoustic', 'piano version', 'tutorial', 'lesson', 'mashup', 'bass boosted', 'extended'];

function score(sp, yt) {
  const spTitle = norm(cleanTitle(sp.title)), ytTitle = norm(yt.title), chan = norm(yt.artist);
  const artist = norm(sp.artists[0] || '');
  let s = 0;
  const words = spTitle.split(' ').filter(w => w.length > 1);
  const hit = words.filter(w => ytTitle.includes(w)).length / Math.max(1, words.length);
  s += hit * 40 - (hit < 0.5 ? 40 : 0);
  if (artist && (chan.includes(artist) || artist.includes(chan.replace(/ topic$/, '').replace(/ ?vevo$/, '')))) s += 25;
  else if (artist && ytTitle.includes(artist)) s += 12;
  if (/ topic$/.test(chan)) s += 12;
  if (/official (audio|video|music video)/.test(ytTitle)) s += 5;
  for (const b of BAD) if (ytTitle.includes(b) && !norm(sp.title).includes(b)) s -= 35;
  if (sp.duration && yt.duration) {
    const d = Math.abs(yt.duration - sp.duration);
    s += d <= 3 ? 20 : d <= 10 ? 10 - d : -Math.min(60, d);
  }
  return s;
}

const matchCache = new Map();
async function matchTrack(sp) {
  const key = `${sp.artists.join(',')}|${sp.title}|${sp.duration}`;
  if (matchCache.has(key)) return matchCache.get(key);
  const q = `${sp.artists.slice(0, 2).join(' ')} ${cleanTitle(sp.title)}`.slice(0, 150);
  let best = null, bestS = -Infinity;
  const consider = list => { for (const c of list) { const sc = score(sp, c) + (c.official ? 12 : 0); if (sc > bestS) { bestS = sc; best = c; } } };
  // official song uploads first; fall back to regular YouTube search if none fits well
  consider(await ytmSongs(q, 5).catch(() => []));
  if (bestS < 70) {
    const raw = await ytdlp([`ytsearch6:${q}`, '--flat-playlist', '-J'], 30000);
    consider((JSON.parse(raw).entries || []).filter(e => e?.id?.length === 11 && e.duration && e.duration < 1200)
      .map(e => ({ id: e.id, title: e.title, artist: e.channel || e.uploader || '', duration: e.duration, thumb: `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg` })));
  }
  const result = best && bestS > 0 ? { ...best, title: sp.title, artist: sp.artists.join(', '), ytTitle: best.title, official: !!best.official, score: Math.round(bestS) } : null;
  matchCache.set(key, result);
  return result;
}

const jobs = new Map();
function startImport(url) {
  const ref = parseSpotify(url);
  if (!ref) throw new Error('Paste a Spotify playlist or album link');
  const id = Math.random().toString(36).slice(2, 10);
  const job = { id, status: 'reading', name: '', cover: '', total: 0, done: 0, results: [], capped: false, error: '', at: Date.now() };
  jobs.set(id, job);
  (async () => {
    let list = null;
    try { list = await spotifyApi(ref.kind, ref.id); } catch (e) { console.warn('spotify api:', e.message); }
    list ||= await spotifyEmbed(ref.kind, ref.id);
    Object.assign(job, { status: 'matching', name: list.name, cover: list.cover, total: list.tracks.length, capped: list.capped });
    job.results = list.tracks.map(t => ({ spotify: t, match: undefined }));
    let next = 0;
    const worker = async () => {
      while (next < list.tracks.length) {
        const i = next++;
        try { job.results[i].match = await matchTrack(list.tracks[i]); }
        catch { job.results[i].match = null; }
        job.done++;
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    job.status = 'done';
    console.log(`spotify import "${job.name}": ${job.results.filter(r => r.match).length}/${job.total} matched`);
  })().catch(e => { job.status = 'error'; job.error = e.message; });
  for (const [k, j] of jobs) if (Date.now() - j.at > 3600e3) jobs.delete(k);
  return job;
}

// --- static ----------------------------------------------------------------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
};
async function serveStatic(req, res, pathname) {
  let file = path.normalize(path.join(PUBLIC, pathname === '/' ? 'index.html' : pathname));
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'Forbidden');
  try {
    const s = await stat(file);
    if (s.isDirectory()) file = path.join(file, 'index.html');
  } catch {
    file = path.join(PUBLIC, 'index.html'); // SPA fallback
  }
  const type = MIME[path.extname(file)] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
  createReadStream(file).pipe(res);
}

function send(res, code, body, type = 'text/plain') {
  res.writeHead(code, { 'Content-Type': type });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}
const json = (res, body, code = 200) => send(res, code, body, 'application/json');

http.createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://x');
  let m;
  try {
    if (pathname === '/api/search') {
      const q = (searchParams.get('q') || '').trim().slice(0, 200);
      if (!q) return json(res, []);
      return json(res, await search(q));
    }
    if (pathname === '/api/img') return await serveCover(req, res, searchParams.get('u') || '');
    if (pathname === '/api/spotify/search') {
      if (!spotifyKeys()) return json(res, { ready: false, results: [] });
      const q = (searchParams.get('q') || '').trim().slice(0, 200);
      try { return json(res, { ready: true, results: q ? await spotifySearch(q) : [] }); }
      catch (e) { return json(res, { ready: true, error: e.message, results: [] }); }
    }
    if (pathname === '/api/spotify/keys' && req.method === 'POST') {
      // only from this Mac: the keys are a secret, and anyone on the Wi-Fi can reach this server
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) return json(res, { error: 'Set up Spotify search from hum on your Mac' }, 403);
      let body = ''; for await (const c of req) { body += c; if (body.length > 4096) break; }
      try { const { id, secret } = JSON.parse(body || '{}'); await saveSpotifyKeys(id, secret); return json(res, { ok: true }); }
      catch (e) { return json(res, { error: e.message }, 400); }
    }
    if (pathname === '/api/spotify/start') {
      try { return json(res, { job: startImport(searchParams.get('url')).id }); }
      catch (e) { return json(res, { error: e.message }, 400); }
    }
    if ((m = pathname.match(/^\/api\/spotify\/job\/(\w+)$/))) {
      const j = jobs.get(m[1]);
      return j ? json(res, j) : json(res, { error: 'unknown import' }, 404);
    }
    // artist profiles, albums, similar songs, lyrics, recommendations
    if (pathname === '/api/artists') return json(res, await ytm.artists((searchParams.get('q') || '').slice(0, 200)));
    if (pathname === '/api/artist-by-name') {
      const name = (searchParams.get('name') || '').replace(/\s*-\s*topic$/i, '').replace(/vevo$/i, '').trim();
      const [a] = name ? await ytm.artists(name, 1) : [];
      return a ? json(res, a) : json(res, { error: 'Artist not found' }, 404);
    }
    if ((m = pathname.match(/^\/api\/artist\/(UC[\w-]{10,})$/))) return json(res, await ytm.artist(m[1]));
    if ((m = pathname.match(/^\/api\/album\/(MPRE[\w-]+)$/))) return json(res, await ytm.album(m[1]));
    if ((m = pathname.match(/^\/api\/radio\/([\w-]{11})$/))) return json(res, await ytm.radio(m[1]));
    if ((m = pathname.match(/^\/api\/lyrics\/([\w-]{11})$/))) return json(res, await ytm.lyrics(m[1]));
    if (pathname === '/api/recommend') {
      // songs similar to a few random songs from the playlist, minus what's already in it
      const ids = (searchParams.get('ids') || '').split(',').filter(x => /^[\w-]{11}$/.test(x));
      const have = new Set(ids);
      const seeds = ids.sort(() => Math.random() - 0.5).slice(0, 3);
      const lists = await Promise.all(seeds.map(id => ytm.radio(id).catch(() => [])));
      const out = [], seen = new Set();
      for (let i = 0; out.length < 40 && i < 25; i++) for (const l of lists) {
        const t = l[i]; if (t && !have.has(t.id) && !seen.has(t.id)) { seen.add(t.id); out.push(t); }
      }
      return json(res, out);
    }
    if (pathname === '/api/config') {
      const { userInfo, hostname } = await import('node:os');
      const { execFileSync } = await import('node:child_process');
      let bonjour = ''; try { bonjour = execFileSync('scutil', ['--get', 'LocalHostName'], { encoding: 'utf8' }).trim(); } catch {}
      // the phone's "Start hum" Shortcut needs these to SSH in and run start-bg.sh
      return json(res, {
        googleClientId: process.env.GOOGLE_CLIENT_ID || '',
        spotifySearch: !!spotifyKeys(),
        startCommand: path.join(ROOT, 'scripts', 'start-bg.sh'),
        macUser: userInfo().username,
        macHost: (bonjour || hostname().split('.')[0]) + '.local', // the Bonjour name, not the network's DHCP name
      });
    }
    const codec = searchParams.get('fmt') === 'aac' ? 'aac' : CODEC;
    if ((m = pathname.match(/^\/api\/prefetch\/([\w-]{11})$/))) {
      (searchParams.get('light') ? resolveAudio(m[1], false, codec) : cached(m[1], codec)).catch(() => {});
      return json(res, { ok: true });
    }
    if ((m = pathname.match(/^\/api\/stream\/([\w-]{11})$/))) {
      return await streamAudio(req, res, m[1], codec);
    }
    if (pathname.startsWith('/api/')) return json(res, { error: 'not found' }, 404);
    return await serveStatic(req, res, decodeURIComponent(pathname));
  } catch (e) {
    console.error(pathname, e.message);
    if (!res.headersSent) json(res, { error: e.message }, 502);
    else res.destroy();
  }
}).listen(PORT, HOST, async () => {
  const { networkInterfaces } = await import('node:os');
  const lan = Object.values(networkInterfaces()).flat().find(i => i && i.family === 'IPv4' && !i.internal)?.address;
  console.log(`hum ♪  http://localhost:${PORT}`);
  if (lan) console.log(`       on your iPhone (same Wi-Fi): http://${lan}:${PORT}`);
});
