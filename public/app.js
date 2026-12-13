// hum — a quiet little music player.
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => { if (!isFinite(s) || s < 0) s = 0; s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

// ---------- icons ----------
const I = {
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle class="fill" cx="5" cy="12" r="1.6"/><circle class="fill" cx="12" cy="12" r="1.6"/><circle class="fill" cx="19" cy="12" r="1.6"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path class="fill" d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path class="fill" d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path class="fill" d="M6 5v14l10-7zM16 5h2v14h-2z"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24"><path d="M3 7h3c5 0 7 10 12 10h3M3 17h3c2 0 3.5-1.6 4.7-3.6M13.3 9.6C14.5 8 16 7 18 7h3M18 4l3 3-3 3M18 14l3 3-3 3"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
  queueNext: '<svg viewBox="0 0 24 24"><path d="M4 6h12M4 12h8M4 18h8M17 11v8M13 15h8"/></svg>',
  queueEnd: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h8M17 15h6"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
  drive: '<svg viewBox="0 0 24 24"><path d="M8.5 3h7l6 10.5-3.5 6H6l-3.5-6zM8.5 3l6 10.5M15.5 3l-6 10.5M2.5 13.5h19"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3 6h6l2 2h10v11H3z"/></svg>',
  lyrics: '<svg viewBox="0 0 24 24"><path d="M4 6h10M4 10h14M4 14h8M15 13.5v5.2a2.2 2.2 0 1 1-1.4-2"/><path d="M15 13.5l4-1.2"/></svg>',
  person: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.2-3.6 4-5.3 7.5-5.3s6.3 1.7 7.5 5.3"/></svg>',
  disc: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.2"/></svg>',
  refresh: '<svg viewBox="0 0 24 24"><path d="M19 12a7 7 0 1 1-2.05-4.95M19 4.5V9h-4.5"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>',
  yt: '<svg viewBox="0 0 24 24"><rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path class="fill" d="M10 9v6l5-3z"/></svg>',
};

// ---------- persistence ----------
const LS = {
  get(k, d) { try { const v = localStorage.getItem('hum:' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { localStorage.setItem('hum:' + k, JSON.stringify(v)); },
};
const db = {
  tracks: LS.get('tracks', {}),       // id -> {id, src:'yt'|'file', title, artist, duration, thumb}
  liked: LS.get('liked', []),          // [id]  (newest first)
  playlists: LS.get('playlists', []),  // [{id, name, tracks:[id], created}]
  artists: LS.get('artists', []),      // followed artists [{id, name, thumb}]
  autoplay: LS.get('autoplay', true),  // keep playing similar songs when the queue ends
  imported: LS.get('imported', []),    // [id]
  recents: LS.get('recents', []),      // recent search strings
  history: LS.get('history', []),      // recently played ids
  spHintHidden: LS.get('spHintHidden', false), // phone: hide the "Search Spotify playlists too" hint
  albums: LS.get('albums', []),        // downloaded albums: {id, title, artist, artistId, thumb, tracks: [id], added}
  saved: LS.get('saved', []),          // songs auto-downloaded because you played them (newest first)
  autoSave: LS.get('autoSave', true),  // iOS app: download every song you play
};
// 'tracks' is written via persistKnown(): only tracks referenced by likes/playlists/history/imports are kept.
const save = (...keys) => {
  keys.forEach(k => k !== 'tracks' && LS.set(k, db[k])); persistKnown();
  if (keys.includes('playlists') || keys.includes('saved')) queueDownloadSync();
  if (DESKTOP && keys.some(k => ['playlists', 'liked', 'imported', 'history', 'albums'].includes(k))) renderSide();
};
const remember = t => { db.tracks[t.id] = { ...db.tracks[t.id], ...t }; save('tracks'); return db.tracks[t.id]; };

// IndexedDB for imported audio blobs
const idb = (() => {
  let p;
  const open = () => p ||= new Promise((res, rej) => {
    const r = indexedDB.open('hum', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const tx = async (mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction('files', mode); const r = fn(t.objectStore('files')); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error); }); };
  return {
    put: (k, v) => tx('readwrite', s => s.put(v, k)),
    get: k => tx('readonly', s => s.get(k)),
    del: k => tx('readwrite', s => s.delete(k)),
  };
})();
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

// ---------- UI helpers ----------
// Covers load through the hum server (cached on the Mac, retried if Google drops one) rather than
// straight from Google, which failed for a share of covers in hum for Mac. The iPhone app keeps
// direct links, so covers still show when the Mac is off.
const cover = u => (!NATIVE && /^https:\/\//.test(u || '') ? `/api/img?u=${encodeURIComponent(u)}` : u || '');
const CLOCK = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
function artHTML(t, cls = '') {
  if (t?.thumb) return `<div class="art ${cls}" style="background-image:url('${esc(cover(t.thumb))}')"></div>`;
  return `<div class="art gen ${cls}" style="--h:${hue(t?.title || t?.id || 'x')}"></div>`;
}
function setArt(el, t) {
  el.className = el.className.replace(/\bgen\b/g, '').trim();
  if (t?.thumb) { el.style.backgroundImage = `url('${cover(t.thumb)}')`; el.style.removeProperty('--h'); }
  else { el.style.backgroundImage = ''; el.classList.add('gen'); el.style.setProperty('--h', hue(t?.title || t?.id || 'x')); }
}
// official songs carry square album art; regular videos use YouTube's thumbnail
const bigThumb = t => t?.src === 'yt' && (!t.thumb || t.thumb.includes('ytimg')) ? `https://i.ytimg.com/vi/${t.id}/hqdefault.jpg` : t?.thumb;

let toastT;
function toastHTML(html) {
  const el = $('#toast'); el.innerHTML = html; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2200);
}
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2200);
}

// sheet
const sheet = $('#sheet'), scrim = $('#scrim');
function openSheet(html, onMount) {
  $('#sheetBody').innerHTML = html;
  scrim.hidden = false; sheet.classList.add('open'); sheet.setAttribute('aria-hidden', 'false');
  sheet.scrollTop = 0;
  onMount?.($('#sheetBody'));
}
function closeSheet() { sheet.classList.remove('open'); sheet.setAttribute('aria-hidden', 'true'); scrim.hidden = true; }
scrim.addEventListener('click', closeSheet);
swipeDown(sheet, closeSheet, () => sheet.scrollTop <= 0);

function swipeDown(el, onClose, canStart = () => true) {
  let y0 = null, dy = 0;
  el.addEventListener('touchstart', e => { if (!canStart() || e.target.closest('input[type=range]')) return; y0 = e.touches[0].clientY; dy = 0; }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (y0 == null) return; dy = e.touches[0].clientY - y0;
    if (dy > 0) { el.style.transition = 'none'; el.style.transform = `translateY(${dy}px)`; }
  }, { passive: true });
  el.addEventListener('touchend', () => {
    if (y0 == null) return; el.style.transition = ''; el.style.transform = '';
    if (dy > 110) onClose(); y0 = null;
  });
}

// ---------- player engine ----------
// Inside the iOS app, playback runs in a native AVPlayer (keeps going when locked,
// owns the lock screen). NativeAudio mimics the bits of <audio> this file uses.
const NATIVE = !!window.webkit?.messageHandlers?.hum;
// hum for Mac (mac/HumMac.swift adds "humMac" to its user agent): desktop layout with a sidebar and a player bar
const DESKTOP = !NATIVE && (/humMac|humDesktop/.test(navigator.userAgent) || new URLSearchParams(location.search).has('desktop')); // ?desktop: try it in a browser
if (DESKTOP) document.body.classList.add('desktop');
// Apple's web engine on the Mac (hum for Mac, Safari) can't decode Opus-in-MP4: the song "plays" with
// the timer moving but no sound. Those players ask the server for AAC instead; Chrome and the iPhone
// app's own player keep Opus.
const FMT = !NATIVE && /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|OPR/.test(navigator.userAgent) ? '?fmt=aac' : '';
const native = (cmd, data = {}) => window.webkit.messageHandlers.hum.postMessage({ cmd, ...data });
// write to the phone's hum.log (Application Support/hum.log), readable from the Mac over the cable
const humLog = msg => { if (NATIVE) native('log', { msg: String(msg).slice(0, 500) }).catch(() => {}); };
window.addEventListener('error', e => humLog(`error: ${e.message} @ ${(e.filename || '').split('/').pop()}:${e.lineno}`));
window.addEventListener('unhandledrejection', e => humLog(`unhandled: ${e.reason?.message || e.reason}`));
class NativeAudio extends EventTarget {
  paused = true; duration = NaN; error = null; playbackRate = 1; src = 'native'; _t = 0;
  get currentTime() { return this._t; }
  set currentTime(v) { this._t = v; native('seek', { t: v }); }
  play() { native('play'); return Promise.resolve(); }
  pause() { native('pause'); }
}
const audio = NATIVE ? new NativeAudio() : $('#audio');
function nativeQueue(restart) {
  if (!NATIVE || !P.queue.length) return;
  native('queue', {
    restart, index: P.i, repeat: P.repeat, autoplay: db.autoplay,
    items: P.queue.map(id => { const t = db.tracks[id] || { id }; return { id, kind: t.src === 'file' ? 'file' : 'yt', title: t.title || '', artist: t.artist || '', art: t.thumb ? bigThumb(t) : '' }; }),
  });
}
window.__humNative = ({ type, data }) => {
  if (type === 'state') {
    const was = audio.paused, hadDur = isFinite(audio.duration) && audio.duration > 0;
    audio.paused = !data.playing; audio._t = data.t; audio.duration = data.d || NaN;
    if (was !== audio.paused) audio.dispatchEvent(new Event(audio.paused ? 'pause' : 'play'));
    if (data.playing && data.d) audio.dispatchEvent(new Event('playing'));
    if (!hadDur && data.d) audio.dispatchEvent(new Event('loadedmetadata'));
    audio.dispatchEvent(new Event('timeupdate'));
  } else if (type === 'track') {
    if (data.index !== P.i && P.queue[data.index]) P.i = data.index;
    const t = P.cur; if (!t) return;
    audio.duration = NaN; audio._t = 0;
    db.history = [t.id, ...db.history.filter(x => x !== t.id)].slice(0, 30);
    // every song you play gets saved on the phone, so it plays later without the Mac
    if (db.autoSave && t.src === 'yt') { db.saved = [t.id, ...db.saved.filter(x => x !== t.id)]; save('history', 'saved'); }
    else save('history');
    updateNowPlaying();
  } else if (type === 'autoplay') {
    // the native player ran out of songs and added similar ones
    for (const t of data.items) { if (!db.tracks[t.id]) db.tracks[t.id] = { ...t, src: 'yt' }; P.queue.push(t.id); P.base.push(t.id); }
  } else if (type === 'downloads') {
    downloaded = new Set(data.have); dlPending = data.pending; dlFailed = data.failed || 0;
    paintDownloadStatus();
    if (route().name === 'downloads' && !document.querySelector('.sheet[aria-hidden="false"]')) paintDownloadsHead();
    paintDlButtons();
    document.querySelectorAll('.row[data-id]').forEach(r => {
      const sub = r.querySelector('.row-sub'); if (!sub || r.querySelector('[data-dl]')) return;
      const has = downloaded.has(r.dataset.id), dot = sub.querySelector('.dl-dot');
      if (has && !dot) sub.insertAdjacentHTML('afterbegin', `<span class="dl-dot" title="Downloaded">${I.down}</span>`);
      if (!has && dot) dot.remove();
    });
  } else if (type === 'cable') {
    toast(`${n(data.count, 'song')} copied from your Mac`); haptic('success');
  } else if (type === 'error') {
    toast(data.message);
    checkMac(true); // a song wouldn't play: if it's because the Mac is off, show the Start button
  }
};
const P = {
  base: [], queue: [], i: -1, from: '',
  shuffle: LS.get('shuffle', false), repeat: LS.get('repeat', 'off'), // off | all | one
  get cur() { return db.tracks[this.queue[this.i]]; },
};
let objectURL = null;

function shuffled(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// start = null → "Play" button: first song (or a random one when shuffle is on)
function playList(ids, start = 0, from = '') {
  if (!ids.length) return;
  humLog(`play ${ids[start ?? 0]} (${start ?? 0} of ${ids.length}) from ${from || '?'}`);
  P.base = ids.slice(); P.from = from;
  if (P.shuffle) {
    const first = start == null ? ids[Math.floor(Math.random() * ids.length)] : ids[start];
    P.queue = [first, ...shuffled(ids.filter((_, k) => ids[k] !== first))]; P.i = 0;
  } else { P.queue = ids.slice(); P.i = start ?? 0; }
  load(true);
}

async function load(autoplay = true) {
  const t = P.cur; if (!t) return;
  if (objectURL) { URL.revokeObjectURL(objectURL); objectURL = null; }
  $('.times').classList.add('loading');
  if (NATIVE) { audio.duration = NaN; audio._t = 0; nativeQueue(true); updateNowPlaying(); return; }
  if (t.src === 'file') {
    const blob = await idb.get(t.id);
    if (!blob) { toast('File missing — skipping'); return next(); }
    objectURL = URL.createObjectURL(blob); audio.src = objectURL;
  } else {
    audio.src = `/api/stream/${t.id}${FMT}`;
  }
  if (autoplay) audio.play().catch(err => { if (err.name !== 'AbortError') console.warn(err); });
  db.history = [t.id, ...db.history.filter(x => x !== t.id)].slice(0, 30); save('history');
  updateNowPlaying(); prefetchNext();
}

// get the next 3 songs saved on the Mac so they start instantly
function prefetchNext() {
  if (NATIVE) return; // the native player does this itself
  for (let k = 1; k <= 3; k++) {
    const id = P.queue[P.i + k] ?? (P.repeat === 'all' ? P.queue[(P.i + k) % P.queue.length] : undefined);
    const n = db.tracks[id];
    if (n?.src === 'yt') fetch(`/api/prefetch/${n.id}${FMT}`).catch(() => {});
  }
}

function next(user = false) {
  if (!P.queue.length) return;
  if (P.i < P.queue.length - 1) P.i++;
  else if (P.repeat === 'all') { P.i = 0; if (P.shuffle) P.queue = shuffled(P.queue); }
  else if (db.autoplay && P.cur?.src === 'yt') return autoplayMore();
  else if (user) { P.i = 0; }
  else { audio.pause(); audio.currentTime = 0; return; }
  load(true);
}
// Spotify-style autoplay: when the queue ends, keep going with similar songs
async function autoplayMore() {
  const seed = P.cur;
  try {
    const recs = await (await fetch(`/api/radio/${seed.id}`)).json();
    const fresh = recs.filter(t => !P.queue.includes(t.id)).slice(0, 20);
    if (!fresh.length) throw new Error('none');
    for (const t of fresh) { if (!db.tracks[t.id]) db.tracks[t.id] = { ...t, src: 'yt' }; P.queue.push(t.id); P.base.push(t.id); }
    P.from = 'Autoplay'; P.i++; load(true);
  } catch { audio.pause(); audio.currentTime = 0; }
}
function prev() {
  if (audio.currentTime > 3 || P.i === 0) { audio.currentTime = 0; return; }
  P.i--; load(true);
}
function togglePlay() {
  if (!P.cur) return;
  audio.paused ? audio.play().catch(() => {}) : audio.pause();
}
function setShuffle(on) {
  P.shuffle = on; LS.set('shuffle', on);
  toast(on ? 'Shuffle on' : 'Shuffle off');
  const cur = P.queue[P.i];
  if (cur) {
    if (on) { P.queue = [cur, ...shuffled(P.queue.filter((x, k) => k !== P.i))]; P.i = 0; }
    else { P.queue = P.base.length ? P.base.slice() : P.queue; P.i = Math.max(0, P.queue.indexOf(cur)); }
  }
  syncControls(); prefetchNext(); nativeQueue(false);
}
function cycleRepeat() {
  P.repeat = { off: 'all', all: 'one', one: 'off' }[P.repeat]; LS.set('repeat', P.repeat); syncControls(); nativeQueue(false);
}
function playNext(id) {
  if (!P.cur) return playList([id], 0, 'queue');
  P.queue.splice(P.i + 1, 0, id); P.base.push(id); toast('Playing next'); prefetchNext(); nativeQueue(false);
}
function addToQueue(id, fancy = false) {
  if (!P.cur) return playList([id], 0, 'Queue');
  P.queue.push(id); P.base.push(id); nativeQueue(false);
  const t = db.tracks[id];
  if (fancy) toastHTML(`<span class="toast-icon">${I.queueEnd}</span>Added to queue${t ? ` · <b>${esc(t.title.slice(0, 34))}</b>` : ''}`);
  else toast('Added to queue');
}

audio.addEventListener('ended', () => {
  if (P.repeat === 'one') { audio.currentTime = 0; audio.play(); return; }
  next();
});
let failStreak = 0;
audio.addEventListener('error', () => {
  if (!audio.src) return;
  $('.times').classList.remove('loading');
  if (++failStreak >= 3) { failStreak = 0; toast('Stopped — 3 songs in a row wouldn’t play'); return; }
  toast(`Couldn't play “${P.cur?.title?.slice(0, 40) || 'track'}” — skipping`);
  setTimeout(() => next(), 1200);
});
audio.addEventListener('playing', () => { failStreak = 0; $('.times').classList.remove('loading'); });
audio.addEventListener('loadedmetadata', () => {
  $('.times').classList.remove('loading');
  const t = P.cur;
  if (t && !t.duration && isFinite(audio.duration)) { t.duration = audio.duration; save('tracks'); }
});
['play', 'pause'].forEach(ev => audio.addEventListener(ev, () => { syncControls(); markPlaying(); }));

// progress
const seek = $('#seek'); let seeking = false;
function paintSeek(v) { seek.style.setProperty('--p', (v / 10) + '%'); }
audio.addEventListener('timeupdate', () => {
  const d = audio.duration || P.cur?.duration || 0, c = audio.currentTime;
  const pct = d ? c / d : 0;
  $('#miniBar').style.width = (pct * 100) + '%';
  if (!seeking) { seek.value = Math.round(pct * 1000); paintSeek(seek.value); $('#tCur').textContent = fmt(c); }
  $('#tDur').textContent = fmt(d);
  updatePosition();
});
seek.addEventListener('input', () => { seeking = true; paintSeek(seek.value); const d = audio.duration || 0; $('#tCur').textContent = fmt(d * seek.value / 1000); });
seek.addEventListener('change', () => { const d = audio.duration || 0; if (d) audio.currentTime = d * seek.value / 1000; seeking = false; });

// lock screen / control center
let lastPos = 0;
function updatePosition() {
  if (NATIVE || !('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  const now = Date.now(); if (now - lastPos < 1000) return; lastPos = now;
  const d = audio.duration;
  if (isFinite(d) && d > 0) try { navigator.mediaSession.setPositionState({ duration: d, position: Math.min(audio.currentTime, d), playbackRate: audio.playbackRate || 1 }); } catch {}
}
if ('mediaSession' in navigator && !NATIVE) {
  const ms = navigator.mediaSession, set = (a, f) => { try { ms.setActionHandler(a, f); } catch {} };
  set('play', () => audio.play());
  set('pause', () => audio.pause());
  set('previoustrack', prev);
  set('nexttrack', () => next(true));
  set('seekto', e => { audio.currentTime = e.seekTime; lastPos = 0; updatePosition(); });
  set('seekbackward', null); set('seekforward', null); // keep track skip buttons on iOS
}

function updateNowPlaying() {
  const t = P.cur; if (!t) return;
  $('#mini').hidden = false;
  $('#miniTitle').textContent = t.title; $('#miniArtist').textContent = t.artist || '—';
  setArt($('#miniArt'), t);
  $('#playerTitle').textContent = t.title; $('#playerArtist').textContent = t.artist || '—';
  setArt($('#playerArt'), { ...t, thumb: bigThumb(t) });
  $('#playerBg').style.backgroundImage = t.thumb ? `url('${cover(bigThumb(t))}')` : `radial-gradient(circle at 40% 30%, hsl(${hue(t.title)},60%,45%), transparent 70%)`;
  $('#playerFrom').textContent = P.from || 'Now Playing';
  $('#tCur').textContent = '0:00'; $('#tDur').textContent = fmt(t.duration); seek.value = 0; paintSeek(0); $('#miniBar').style.width = '0';
  document.title = `${t.title} · hum`;
  if ('mediaSession' in navigator && !NATIVE) {
    const art = t.thumb
      ? [{ src: bigThumb(t), sizes: '480x360', type: 'image/jpeg' }]
      : [{ src: location.origin + '/icon-512.png', sizes: '512x512', type: 'image/png' }];
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist || '', album: P.from || 'hum', artwork: art });
  }
  syncControls(); markPlaying();
}

function syncControls() {
  const playing = !audio.paused;
  $('#playBtn').innerHTML = playing ? I.pause : I.play;
  $('#miniPlay').innerHTML = playing ? I.pause : I.play;
  $('#miniNext').innerHTML = I.next;
  $('#player').classList.toggle('paused', !playing);
  $('#shuffleBtn').classList.toggle('on', P.shuffle);
  const tog = $('#shufTog');
  if (tog) { tog.classList.toggle('on', P.shuffle); tog.setAttribute('aria-pressed', P.shuffle); tog.innerHTML = `${I.shuffle} Shuffle ${P.shuffle ? 'on' : 'off'}`; }
  const r = $('#repeatBtn'); r.classList.toggle('on', P.repeat !== 'off'); r.classList.toggle('one-mode', P.repeat === 'one');
  const t = P.cur; const lk = $('#playerLike');
  lk.innerHTML = I.heart; lk.classList.toggle('on', !!t && db.liked.includes(t.id));
  if ('mediaSession' in navigator && !NATIVE) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
}
function markPlaying() {
  const id = P.cur?.id;
  document.querySelectorAll('.row[data-id]').forEach(r => {
    const on = r.dataset.id === id; r.classList.toggle('playing', on); r.classList.toggle('paused', on && audio.paused);
    const eq = r.querySelector('.eq'); if (on && !eq) r.querySelector('.row-title')?.insertAdjacentHTML('afterbegin', '<span class="eq"><i></i><i></i><i></i></span>'); else if (!on && eq) eq.remove();
  });
}

// player chrome
const player = $('#player');
const openPlayer = () => { player.classList.add('open'); player.setAttribute('aria-hidden', 'false'); };
const closePlayer = () => { player.classList.remove('open'); player.setAttribute('aria-hidden', 'true'); };
$('#mini').addEventListener('click', e => {
  if (e.target.closest('#miniPlay')) return togglePlay();
  if (e.target.closest('#miniNext')) return next(true);
  openPlayer();
});
$('#closePlayer').onclick = closePlayer;
swipeDown(player, closePlayer);
$('#playBtn').onclick = togglePlay;
$('#nextBtn').onclick = () => next(true);
$('#prevBtn').onclick = prev;
$('#shuffleBtn').onclick = () => setShuffle(!P.shuffle);
$('#repeatBtn').onclick = cycleRepeat;
$('#playerLike').onclick = () => { const t = P.cur; if (t) toggleLike(t.id, $('#playerLike')); };
$('#openQueue').onclick = showQueue;
$('#playerArtist').onclick = () => P.cur?.src === 'yt' && goArtist(P.cur);
$('#lyricsBtn').onclick = showLyrics;

// ---------- library ops ----------
function toggleLike(id, btn) {
  const on = !db.liked.includes(id);
  db.liked = on ? [id, ...db.liked] : db.liked.filter(x => x !== id); save('liked');
  document.querySelectorAll(`.heart[data-like="${CSS.escape(id)}"]`).forEach(h => h.classList.toggle('on', on));
  if (btn) { btn.classList.toggle('on', on); btn.classList.remove('pop'); void btn.offsetWidth; on && btn.classList.add('pop'); }
  if (P.cur?.id === id) $('#playerLike').classList.toggle('on', on);
  if (route().name === 'liked') render();
}
function createPlaylist(name, firstTrack) {
  const pl = { id: uid(), name: name.trim() || 'Untitled', tracks: firstTrack ? [firstTrack] : [], created: Date.now() };
  db.playlists.unshift(pl); save('playlists'); return pl;
}
function addToPlaylist(plId, id) {
  const pl = db.playlists.find(p => p.id === plId); if (!pl) return;
  if (pl.tracks.includes(id)) return toast(`Already in ${pl.name}`);
  pl.tracks.push(id); save('playlists'); toast(`Added to ${pl.name}`);
}

// ---------- rows ----------
// opts: { num } shows a track number instead of art · { sub } overrides the subtitle · { add } shows a + button
function rowHTML(t, ctx = '', k = 0, opts = {}) {
  const liked = db.liked.includes(t.id);
  const sub = opts.sub ?? [t.artist, t.duration ? fmt(t.duration) : '', t.src === 'file' ? 'Imported' : ''].filter(Boolean).join(' · ');
  const dlBtn = NATIVE && t.src === 'yt';
  const badges = (t.official && !opts.num ? '<span class="badge">Official</span>' : '') + (!dlBtn && downloaded.has(t.id) ? `<span class="dl-dot" title="Downloaded">${I.down}</span>` : '');
  return `<li class="row" data-id="${esc(t.id)}" data-k="${k}" style="animation-delay:${Math.min(k, 14) * 25}ms">
    ${opts.num ? `<div class="row-num">${opts.num}</div>` : artHTML(t)}
    <div class="row-main"><div class="row-title">${esc(t.title)}</div><div class="row-sub">${badges}${esc(sub)}</div></div>
    ${opts.add ? `<button class="icon-btn add-btn" data-add="${esc(t.id)}" aria-label="Add to playlist">${I.plus}</button>`
      : `<button class="icon-btn heart ${liked ? 'on' : ''}" data-like="${esc(t.id)}" aria-label="Like">${I.heart}</button>`}
    ${dlBtn ? `<button class="icon-btn dl-btn ${dlClass(t.id)}" data-dl="${esc(t.id)}" aria-label="Download">${I.down}</button>` : ''}
    <button class="icon-btn" data-more="${esc(t.id)}" data-ctx="${esc(ctx)}" aria-label="More">${I.more}</button>
  </li>`;
}
// Swipe a song to the right to add it to the queue (like Spotify).
// The row follows the finger; a panel behind it fills in as you pull, turns orange
// with a little tap of haptics at the trigger point, and the row springs back.
const haptic = (style = 'light') => { if (NATIVE) native('haptic', { style }).catch(() => {}); else navigator.vibrate?.(style === 'light' ? 6 : 12); };
function enableSwipeToQueue(ul) {
  const TH = 72, MAX = 150;
  let row = null, x0 = 0, y0 = 0, dx = 0, locked = null, ready = false, bg = null, raf = 0;
  const paint = () => {
    raf = 0; if (!row) return;
    row.style.setProperty('--dx', `${dx}px`);
    row.style.setProperty('--p', Math.min(1, dx / TH).toFixed(3));
  };
  const finish = (add) => {
    if (!row) return;
    const r = row, b = bg;
    r.classList.add('springing'); r.classList.remove('swiping');
    r.style.setProperty('--dx', '0px'); r.style.setProperty('--p', '0');
    setTimeout(() => { r.classList.remove('springing'); b?.remove(); }, 520);
    if (add) {
      r.classList.remove('queued'); void r.offsetWidth; r.classList.add('queued');
      setTimeout(() => r.classList.remove('queued'), 1100);
      addToQueue(r.dataset.id, true);
      haptic('success');
    }
    row = null; bg = null; locked = null; ready = false; dx = 0;
  };
  ul.addEventListener('pointerdown', e => {
    if (row || e.button > 0) return;
    const r = e.target.closest('.row');
    if (!r || r.classList.contains('skeleton') || r.classList.contains('springing') || e.target.closest('button')) return;
    row = r; x0 = e.clientX; y0 = e.clientY; dx = 0; locked = null; ready = false;
  });
  ul.addEventListener('pointermove', e => {
    if (!row) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (!locked) {
      if (Math.hypot(mx, my) < 8) return;
      // decide direction once: mostly-horizontal rightward drag = swipe, anything else = scroll
      locked = mx > 0 && Math.abs(mx) > Math.abs(my) * 1.2 ? 'x' : 'y';
      if (locked === 'y') { row = null; return; }
      row.classList.add('swiping');
      try { row.setPointerCapture(e.pointerId); } catch {}
      row.insertAdjacentHTML('afterbegin', `<div class="swipe-bg"><span class="swipe-icon">${I.queueEnd}</span><span class="swipe-label">Add to queue</span></div>`);
      bg = row.firstElementChild;
      x0 = e.clientX - 8; // start from the finger, no jump
    }
    const raw = Math.max(0, e.clientX - x0);
    // follows the finger 1:1 up to the trigger point, then gets springy
    dx = raw <= TH ? raw : Math.min(MAX, TH + (raw - TH) * 0.4);
    const nowReady = raw > TH;
    if (nowReady !== ready) { ready = nowReady; bg.classList.toggle('ready', ready); if (ready) haptic('light'); }
    if (!raf) raf = requestAnimationFrame(paint);
  });
  ul.addEventListener('pointerup', () => {
    if (!row) return;
    if (locked === 'x') { ul._swiped = Date.now(); finish(ready); } else row = null;
  });
  ul.addEventListener('pointercancel', () => finish(false));
}

// list click delegation: each list registers its ids + source label
function bindList(ul, ids, from, ctx) {
  enableSwipeToQueue(ul);
  ul.addEventListener('click', e => {
    if (ul._swiped && Date.now() - ul._swiped < 400) return;
    const like = e.target.closest('[data-like]'); if (like) return toggleLike(like.dataset.like, like);
    const dl = e.target.closest('[data-dl]'); if (dl) return toggleDownload(dl.dataset.dl);
    const more = e.target.closest('[data-more]'); if (more) return trackMenu(more.dataset.more, ctx);
    const row = e.target.closest('.row'); if (!row) return;
    const id = row.dataset.id;
    if (P.cur?.id === id) { togglePlay(); return; }
    playList(ids, ids.indexOf(id), from);
  });
}

function trackMenu(id, ctx = {}) {
  const t = db.tracks[id]; if (!t) return;
  const inPl = ctx.playlist ? db.playlists.find(p => p.id === ctx.playlist) : null;
  openSheet(`
    <div class="sheet-track">${artHTML(t)}<div style="min-width:0"><div class="row-title">${esc(t.title)}</div><div class="row-sub">${esc(t.artist || '')}</div></div></div>
    <ul class="menu">
      <li><button data-a="next">${I.queueNext} Play next</button></li>
      <li><button data-a="queue">${I.queueEnd} Add to queue</button></li>
      <li><button data-a="pl">${I.plus} Add to playlist…</button></li>
      ${t.src === 'yt' ? `<li><button data-a="artist">${I.person} Go to artist</button></li>` : ''}
      ${t.albumId ? `<li><button data-a="album">${I.disc} Go to album</button></li>` : ''}
      <li><button data-a="like">${I.heart} ${db.liked.includes(id) ? 'Remove from liked' : 'Like'}</button></li>
      ${t.src === 'yt' ? `<li><button data-a="yt">${I.yt} Open on YouTube</button></li>` : ''}
      ${db.saved.includes(id) ? `<li><button data-a="undl" class="danger">${I.trash} Remove download</button></li>` : ''}
      ${inPl ? `<li><button data-a="unpl" class="danger">${I.minus} Remove from “${esc(inPl.name)}”</button></li>` : ''}
      ${t.src === 'file' ? `<li><button data-a="del" class="danger">${I.trash} Delete imported file</button></li>` : ''}
    </ul>`, body => body.querySelector('.menu').addEventListener('click', async e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'pl') return pickPlaylist(id);
    closeSheet();
    if (a === 'next') playNext(id);
    if (a === 'queue') addToQueue(id);
    if (a === 'like') toggleLike(id);
    if (a === 'artist') goArtist(t);
    if (a === 'album') { closePlayer(); location.hash = `#/album/${t.albumId}`; }
    if (a === 'yt') window.open(`https://www.youtube.com/watch?v=${id}`, '_blank');
    if (a === 'undl') { db.saved = db.saved.filter(x => x !== id); save('saved'); if (route().name === 'downloads') render(); toast('Download removed'); }
    if (a === 'unpl') { inPl.tracks = inPl.tracks.filter(x => x !== id); save('playlists'); render(); }
    if (a === 'del') {
      if (!confirm(`Delete “${t.title}” from this device?`)) return;
      await idb.del(id); if (NATIVE) native('fileDelete', { id });
      db.imported = db.imported.filter(x => x !== id); db.liked = db.liked.filter(x => x !== id);
      db.playlists.forEach(p => p.tracks = p.tracks.filter(x => x !== id));
      delete db.tracks[id]; save('imported', 'liked', 'playlists', 'tracks'); render(); toast('Deleted');
    }
  }));
}

function pickPlaylist(id) {
  openSheet(`
    <h4>Add to playlist</h4>
    <ul class="menu">
      <li><button data-new>${I.plus} New playlist</button></li>
      ${db.playlists.map(p => `<li><button data-pl="${p.id}">${I.list} ${esc(p.name)} <small style="margin-left:auto;color:var(--paper-faint)">${p.tracks.length}</small></button></li>`).join('')}
    </ul>`, body => body.querySelector('.menu').addEventListener('click', e => {
    if (e.target.closest('[data-new]')) return newPlaylistSheet(id);
    const pl = e.target.closest('[data-pl]'); if (!pl) return;
    addToPlaylist(pl.dataset.pl, id); closeSheet();
  }));
}

function newPlaylistSheet(firstTrack, existing) {
  openSheet(`
    <h4>${existing ? 'Rename playlist' : 'New playlist'}</h4>
    <form id="plForm"><input class="field" name="n" placeholder="Late night drive" maxlength="60" autocomplete="off" value="${esc(existing?.name || '')}" />
    <div class="sheet-actions"><button type="button" class="pill" data-cancel>Cancel</button><button class="pill solid">${existing ? 'Save' : 'Create'}</button></div></form>`, body => {
    const f = body.querySelector('form'); setTimeout(() => f.n.focus(), 350);
    body.querySelector('[data-cancel]').onclick = closeSheet;
    f.onsubmit = e => {
      e.preventDefault();
      if (existing) { existing.name = f.n.value.trim() || existing.name; save('playlists'); closeSheet(); render(); return; }
      const pl = createPlaylist(f.n.value, firstTrack); closeSheet();
      if (firstTrack) toast(`Added to ${pl.name}`); else location.hash = `#/playlist/${pl.id}`;
      render();
    };
  });
}

function showQueue() {
  const up = P.queue.slice(P.i);
  openSheet(`<h4>Up next</h4><p class="sub">${P.shuffle ? 'shuffled · ' : ''}${up.length} track${up.length === 1 ? '' : 's'}${P.repeat !== 'off' ? ` · repeat ${P.repeat}` : ''}</p>
    <ul class="list">${up.map((id, k) => { const t = db.tracks[id]; return t ? rowHTML(t, '', k).replace('class="row"', `class="row q-row ${k === 0 ? 'now' : ''}" data-q="${P.i + k}"`) : ''; }).join('')}</ul>`, body => {
    body.querySelector('.list').addEventListener('click', e => {
      const like = e.target.closest('[data-like]'); if (like) return toggleLike(like.dataset.like, like);
      const dl = e.target.closest('[data-dl]'); if (dl) return toggleDownload(dl.dataset.dl);
      const more = e.target.closest('[data-more]'); if (more) return trackMenu(more.dataset.more);
      const row = e.target.closest('[data-q]'); if (!row) return;
      P.i = Number(row.dataset.q); load(true); closeSheet();
    });
  });
}

// ---------- views ----------
const view = $('#view');
const route = () => {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, arg] = h.split('/');
  return { name: name || 'search', arg: arg ? decodeURIComponent(arg) : '' };
};
let lastQuery = '', lastResults = [];

function render() {
  const r = route();
  view.classList.remove('lib-searching');
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === (r.name === 'search' ? 'search' : 'library')));
  if (DESKTOP) paintSideActive();
  ({ search: vSearch, library: vLibrary, liked: vLiked, playlist: vPlaylist, imported: vImported, recent: vRecent, downloads: vDownloads, artist: vArtist, album: vAlbum }[r.name] || vSearch)(r.arg);
  markPlaying();
}
window.addEventListener('hashchange', () => { humLog(`page ${location.hash}`); render(); window.scrollTo(0, 0); view.scrollTop = 0; });

function vSearch() {
  view.innerHTML = `
    <div class="eyebrow">Search YouTube</div>
    <h1>What are we<br/><em>listening</em> to?</h1>
    <form class="searchbar" id="sForm">${I.search}<input type="search" name="q" placeholder="Songs, artists, moods" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" value="${esc(lastQuery)}" /></form>
    <div id="results"></div>`;
  const f = $('#sForm'), out = $('#results');
  f.onsubmit = e => { e.preventDefault(); f.q.blur(); doSearch(f.q.value); };
  if (lastResults.length) showResults(); else showIdle();

  function showIdle() {
    const rec = db.recents.slice(0, 8);
    out.innerHTML = rec.length
      ? `<div class="section-head"><h3>Recent searches</h3><button class="link-btn" id="clr">Clear</button></div><div class="chips">${rec.map(q => `<button class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>`
      : `<div class="empty"><span class="big">Find something to play</span>Search YouTube for any song, set or album.<br/>It keeps playing when your phone is locked.</div>`;
    out.querySelectorAll('[data-q]').forEach(c => c.onclick = () => { f.q.value = c.dataset.q; doSearch(c.dataset.q); });
    $('#clr')?.addEventListener('click', () => { db.recents = []; save('recents'); showIdle(); });
  }
  async function doSearch(q) {
    q = q.trim(); if (!q) { lastQuery = ''; lastResults = []; return showIdle(); }
    lastQuery = q;
    db.recents = [q, ...db.recents.filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, 12); save('recents');
    out.innerHTML = `<ul class="list">${Array.from({ length: 7 }, (_, k) => `<li class="row skeleton" style="animation-delay:${k * 40}ms"><div class="art"></div><div><div class="bar"></div><div class="bar"></div></div></li>`).join('')}</ul>`;
    topArtist = null; spResults = null;
    fetch(`/api/spotify/search?q=${encodeURIComponent(q)}`).then(r => r.json()).then(j => {
      if (q !== lastQuery) return;
      spResults = j; paintSpotifyResults();
    }).catch(() => {});
    fetch(`/api/artists?q=${encodeURIComponent(q)}`).then(r => r.json()).then(list => {
      const a = Array.isArray(list) ? list[0] : null;
      const n = x => x.toLowerCase().replace(/[^a-z0-9]+/g, '');
      if (q !== lastQuery || !a || !(n(q).includes(n(a.name)) || n(a.name).includes(n(q)))) return;
      topArtist = a; paintTopArtist();
    }).catch(() => {});
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error((await res.json()).error);
      const data = await res.json();
      if (q !== lastQuery) return;
      lastResults = data.map(t => ({ ...t, src: 'yt' }));
      showResults();
      // warm up the top hits so tapping one starts quickly
      lastResults.slice(0, 3).forEach(t => fetch(`/api/prefetch/${t.id}?light=1${FMT.replace('?', '&')}`).catch(() => {}));
    } catch (e) {
      out.innerHTML = errHTML('Couldn’t reach YouTube', e.message);
    }
  }
  function showResults() {
    if (!lastResults.length) { out.innerHTML = `<div class="empty"><span class="big">No results</span>Try different words.</div>`; return; }
    // register so likes/playlists have metadata (doesn't persist until used)
    lastResults.forEach(t => { if (!db.tracks[t.id]) db.tracks[t.id] = t; });
    out.innerHTML = `<div id="topArtist"></div><div id="spResults"></div><ul class="list">${lastResults.map((t, k) => rowHTML(t, '', k)).join('')}</ul>`;
    paintTopArtist(); paintSpotifyResults();
    const ul = out.querySelector('.list');
    bindList(ul, lastResults.map(t => t.id), `Search · ${lastQuery}`, {});
    // start fetching the moment a finger touches a song, before the tap completes
    const warmed = new Set();
    ul.addEventListener('pointerdown', e => {
      const row = e.target.closest('.row'); if (!row || e.target.closest('button')) return;
      const id = row.dataset.id; if (warmed.has(id)) return; warmed.add(id);
      fetch(`/api/prefetch/${id}${FMT}`).catch(() => {});
    }, { passive: true });
  }
}

function persistKnown() {
  // Keep only tracks referenced somewhere, so localStorage doesn't grow forever.
  const keep = new Set([...db.liked, ...db.imported, ...db.history, ...db.saved, ...db.playlists.flatMap(p => p.tracks), ...db.albums.flatMap(a => a.tracks)]);
  const out = {}; for (const id of keep) if (db.tracks[id]) out[id] = db.tracks[id];
  LS.set('tracks', out);
}

function mosaic(ids) {
  const ts = ids.map(id => db.tracks[id]).filter(t => t?.thumb).slice(0, 4);
  if (ts.length >= 4) return `<div class="mosaic">${ts.map(t => artHTML(t)).join('')}</div>`;
  if (ts.length) return artHTML(ts[0]);
  return `<div class="tile">${I.list}</div>`;
}

let topArtist = null;
function paintTopArtist() {
  const el = $('#topArtist'); if (!el || !topArtist) return;
  el.innerHTML = `<a class="artist-row" href="#/artist/${topArtist.id}">
    <div class="art round" style="background-image:url('${esc(cover(topArtist.thumb))}')"></div>
    <div><div class="row-title">${esc(topArtist.name)}</div><div class="row-sub">Artist${topArtist.audience ? ' · ' + esc(topArtist.audience.replace('monthly audience', 'monthly listeners')) : ''}</div></div>
    <span class="chev">${I.chev}</span></a>`;
}

// ---------- Spotify playlist search ----------
// Public playlists on Spotify for the current search (needs the free Spotify developer keys,
// saved once from hum on the Mac). Tapping one imports it: each song is matched on YouTube.
let spResults = null;
function paintSpotifyResults() {
  const el = $('#spResults'); if (!el || !spResults) return;
  if (!spResults.ready) {
    if (db.spHintHidden) return;
    el.innerHTML = `<button class="sp-hint" id="spSetup">${I.search}<span><b>Search Spotify playlists too</b><span>One-time setup, about 2 minutes</span></span><span class="chev">${I.chev}</span></button>`;
    $('#spSetup').onclick = spotifySetupSheet;
    return;
  }
  const list = spResults.results || [];
  if (!list.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="section-head"><h3>Playlists on Spotify</h3></div>
    <div class="carousel sp-carousel">${list.map((p, k) => `<button class="card sp-card" data-k="${k}">
      <div class="art" style="background-image:url('${esc(cover(p.image))}')"></div>
      <div class="card-title">${esc(p.name)}</div>
      <div class="card-sub">${esc(p.owner)}${p.songs ? ` · ${p.songs} songs` : ''}</div></button>`).join('')}</div>`;
  el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => spotifyPlaylistSheet(list[+b.dataset.k]));
}

function spotifyPlaylistSheet(p) {
  openSheet(`<div class="sp-head"><div class="art" style="background-image:url('${esc(cover(p.image))}')"></div>
      <div><h4>${esc(p.name)}</h4><p class="sub">${esc(p.owner)}${p.songs ? ` · ${p.songs} songs` : ''}</p></div></div>
    ${p.description ? `<p class="sub">${esc(p.description)}</p>` : ''}
    <p class="sub">hum finds each song on YouTube and saves it as a hum playlist (about 20 seconds for 50 songs).${p.songs > 100 ? ' Spotify may only share the first 100 songs of its own playlists.' : ''}</p>
    <div class="sheet-actions"><button class="pill" data-close>Cancel</button><button class="pill solid" data-go>${I.play} Import &amp; play</button></div>`, b => {
    b.querySelector('[data-close]').onclick = closeSheet;
    b.querySelector('[data-go]').onclick = () => spotifyImport(p.url, { play: true });
  });
}

/** Starts a Spotify import (used by the paste sheet and by search results). */
async function spotifyImport(url, opts = {}) {
  try {
    const r = await fetch(`/api/spotify/start?url=${encodeURIComponent(url)}`); const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    spJob = j.job; spPlay = !!opts.play; spotifyProgress(spJob); pollSpotify(spJob);
  } catch (err) { toast(err.message || 'Import failed'); }
}
let spPlay = false;

function spotifySetupSheet() {
  const onMac = !NATIVE && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const steps = `<ol class="steps">
      <li>Open <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com/dashboard</a> and log in with your Spotify account.</li>
      <li>Tap <b>Create app</b>. Any name and description. For <b>Redirect URI</b> enter <code>http://127.0.0.1:5173/</code>, tick <b>Web API</b>, and save.</li>
      <li>Open the app’s <b>Settings</b> and copy the <b>Client ID</b> and <b>Client secret</b> (tap “View client secret”).</li>
    </ol>`;
  if (!onMac) {
    openSheet(`<h4>Search Spotify playlists</h4>
      <p class="sub">hum can search public Spotify playlists by name. It needs a free key from Spotify, which you add once from <b>hum on your Mac</b> (Library → Spotify search).</p>${steps}
      <div class="sheet-actions"><button class="pill" data-hide>Don’t show again</button><button class="pill solid" data-close>OK</button></div>`, b => {
      b.querySelector('[data-close]').onclick = closeSheet;
      b.querySelector('[data-hide]').onclick = () => { db.spHintHidden = true; LS.set('spHintHidden', true); closeSheet(); paintSpotifyResults(); $('#spResults') && ($('#spResults').innerHTML = ''); };
    });
    return;
  }
  openSheet(`<h4>Search Spotify playlists</h4>
    <p class="sub">A free key from Spotify lets hum search public playlists by name (and import ones longer than 100 songs).</p>${steps}
    <form><input class="field" name="id" placeholder="Client ID" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" />
    <input class="field" name="secret" placeholder="Client secret" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" style="margin-top:8px" />
    <div class="sheet-actions"><button type="button" class="pill" data-close>Cancel</button><button class="pill solid">Save</button></div></form>`, b => {
    b.querySelector('[data-close]').onclick = closeSheet;
    const f = b.querySelector('form');
    f.onsubmit = async e => {
      e.preventDefault();
      const btn = f.querySelector('.solid'); btn.disabled = true; btn.textContent = 'Checking…';
      try {
        const r = await fetch('/api/spotify/keys', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: f.id.value, secret: f.secret.value }) });
        const j = await r.json(); if (!r.ok) throw new Error(j.error);
        closeSheet(); toast('Spotify search is on'); haptic('success');
        if (route().name === 'search' && lastQuery) { spResults = await (await fetch(`/api/spotify/search?q=${encodeURIComponent(lastQuery)}`)).json(); paintSpotifyResults(); }
        else if (route().name === 'library') render();
      } catch (err) { toast(err.message || 'Couldn’t save'); btn.disabled = false; btn.textContent = 'Save'; }
    };
  });
}

// ---------- library search & downloaded albums ----------
let libQuery = '';
const fold = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const albumShelfItem = a => `<a class="shelf-item" href="#/album/${esc(a.id)}">${artHTML({ thumb: a.thumb, title: a.title })}<div><div class="shelf-name">${esc(a.title)}</div><div class="shelf-count">${esc(a.artist)} · ${n(a.tracks.length, 'song')}</div></div><span class="chev">${I.chev}</span></a>`;
const playlistShelfItem = p => `<a class="shelf-item" href="#/playlist/${p.id}">${mosaic(p.tracks)}<div><div class="shelf-name">${esc(p.name)}</div><div class="shelf-count">${n(p.tracks.length, 'song')}</div></div><span class="chev">${I.chev}</span></a>`;

/** Searches everything in the library: songs (liked, playlists, downloads, recent, imported), playlists, albums, artists. */
function searchLibrary(q) {
  libQuery = q.trim();
  const out = $('#libResults'); if (!out) return;
  view.classList.toggle('lib-searching', !!libQuery);
  if (!libQuery) { out.innerHTML = ''; return; }
  const words = fold(libQuery).split(/\s+/).filter(Boolean);
  const hit = (...fields) => { const h = fold(fields.join(' ')); return words.every(w => h.includes(w)); };
  const ids = [...new Set([...db.liked, ...db.playlists.flatMap(p => p.tracks), ...db.albums.flatMap(a => a.tracks), ...db.saved, ...db.history, ...db.imported])]
    .filter(id => { const t = db.tracks[id]; return t && hit(t.title, t.artist, t.album); });
  const pls = db.playlists.filter(p => hit(p.name));
  const albs = db.albums.filter(a => hit(a.title, a.artist));
  const arts = db.artists.filter(a => hit(a.name));
  const shown = ids.slice(0, 80);
  out.innerHTML = !(ids.length || pls.length || albs.length || arts.length)
    ? `<div class="empty"><span class="big">Nothing in your library</span>No songs, playlists or albums match “${esc(libQuery)}”.<br/><a class="link-btn" href="#/search" id="libToSearch">Search YouTube instead</a></div>`
    : `${arts.length ? `<div class="section-head"><h3>Artists</h3></div><div class="carousel">${arts.map(a => `<a class="card artist-card" href="#/artist/${a.id}"><div class="art round" style="background-image:url('${esc(cover(a.thumb))}')"></div><div class="card-title">${esc(a.name)}</div></a>`).join('')}</div>` : ''}
       ${pls.length ? `<div class="section-head"><h3>Playlists</h3></div><div class="shelf">${pls.map(playlistShelfItem).join('')}</div>` : ''}
       ${albs.length ? `<div class="section-head"><h3>Downloaded albums</h3></div><div class="shelf">${albs.map(albumShelfItem).join('')}</div>` : ''}
       ${ids.length ? `<div class="section-head"><h3>Songs</h3><span class="section-sub">${n(ids.length, 'song')}</span></div><ul class="list" id="libSongs">${shown.map((id, k) => rowHTML(db.tracks[id], '', k)).join('')}</ul>` : ''}`;
  $('#libToSearch')?.addEventListener('click', () => { lastQuery = libQuery; });
  const ul = $('#libSongs'); if (ul) bindList(ul, shown, `Library · ${libQuery}`, {});
  paintDlButtons(); markPlaying();
}

// albums downloaded before they were remembered: 4+ saved songs from one album count as a downloaded album
if (NATIVE && !LS.get('albumsMigrated', false)) {
  const by = {};
  for (const id of db.saved) { const t = db.tracks[id]; if (t?.albumId) (by[t.albumId] ||= []).push(t); }
  for (const [aid, ts] of Object.entries(by)) {
    if (ts.length < 4 || db.albums.some(a => a.id === aid)) continue;
    db.albums.push({ id: aid, title: ts[0].album || 'Album', artist: ts[0].artist || '', artistId: ts[0].artistId || '', thumb: ts[0].thumb || '', tracks: ts.map(t => t.id), added: Date.now() });
  }
  LS.set('albums', db.albums); LS.set('albumsMigrated', true);
}

function vLibrary() {
  view.innerHTML = `
    <div class="eyebrow lib-top">Your collection</div>
    <h1 class="lib-top">Library</h1>
    <form class="searchbar lib-top" id="libSearch">${I.search}<input type="search" name="q" placeholder="Search your library" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" value="${esc(libQuery)}" /></form>
    <div id="libResults" class="lib-top"></div>
    <div class="shelf">
      <a class="shelf-item" href="#/liked"><div class="tile liked">${I.heart.replace('<path', '<path fill="currentColor"')}</div><div><div class="shelf-name">Liked Songs</div><div class="shelf-count">${n(db.liked.length, 'song')}</div></div><span class="chev">${I.chev}</span></a>
      <a class="shelf-item" href="#/imported"><div class="tile">${I.folder}</div><div><div class="shelf-name">Imported</div><div class="shelf-count">${n(db.imported.length, 'file')} · on this device</div></div><span class="chev">${I.chev}</span></a>
      ${NATIVE ? `<a class="shelf-item" href="#/downloads"><div class="tile">${I.down}</div><div><div class="shelf-name">Downloads</div><div class="shelf-count">${n(downloadIds().length, 'song')} · plays without your Mac</div></div><span class="chev">${I.chev}</span></a>` : ''}
      ${db.history.length ? `<a class="shelf-item" href="#/recent"><div class="tile recent">${CLOCK}</div><div><div class="shelf-name">Recently Played</div><div class="shelf-count">${n(db.history.length, 'song')}</div></div><span class="chev">${I.chev}</span></a>` : ''}
    </div>
    ${db.artists.length ? `<div class="section-head"><h3>Artists</h3></div>
    <div class="carousel">${db.artists.map(a => `<a class="card artist-card" href="#/artist/${a.id}"><div class="art round" style="background-image:url('${esc(cover(a.thumb))}')"></div><div class="card-title">${esc(a.name)}</div></a>`).join('')}</div>` : ''}
    <div class="section-head"><h3>Playlists</h3><span><button class="link-btn" id="spImp">+ Spotify</button>&nbsp;&nbsp;&nbsp;<button class="link-btn" id="newPl">+ New</button></span></div>
    <div class="shelf" id="pls">
      ${db.playlists.length ? db.playlists.map(playlistShelfItem).join('')
        : `<div class="empty" style="padding:22px 0">No playlists yet. Tap <b>+ New</b>, import one from Spotify, or use ⋯ on any song.</div>`}
    </div>
    ${db.albums.length ? `<div class="section-head"><h3>Downloaded albums</h3></div>
    <div class="shelf" id="albs">${db.albums.map(albumShelfItem).join('')}</div>` : ''}`;
  const lf = $('#libSearch');
  let libT; lf.q.oninput = () => { clearTimeout(libT); libT = setTimeout(() => searchLibrary(lf.q.value), 120); };
  lf.onsubmit = e => { e.preventDefault(); lf.q.blur(); searchLibrary(lf.q.value); };
  if (libQuery) searchLibrary(libQuery);
  $('#newPl').onclick = () => newPlaylistSheet();
  $('#spImp').onclick = spotifySheet;
  view.insertAdjacentHTML('beforeend', `<label class="setting-row"><div><div class="row-title">Autoplay</div><div class="row-sub">Keep playing similar songs when your music ends</div></div>
    <input type="checkbox" class="switch" id="autoTog" ${db.autoplay ? 'checked' : ''} /></label>`);
  $('#autoTog').onchange = e => { db.autoplay = e.target.checked; LS.set('autoplay', db.autoplay); nativeQueue(false); };
  view.insertAdjacentHTML('beforeend', `<button class="setting-row" id="spRow"><div><div class="row-title">Spotify playlist search</div><div class="row-sub" id="spRowSub">Checking…</div></div><span class="chev">${I.chev}</span></button>`);
  fetch('/api/config').then(r => r.json()).then(c => { const el = $('#spRowSub'); if (el) el.textContent = c.spotifySearch ? 'On · search any public playlist by name' : 'Off · tap to set up (free, about 2 minutes)'; }).catch(() => {});
  $('#spRow').onclick = spotifySetupSheet;
  if (NATIVE) {
    view.insertAdjacentHTML('beforeend', `<label class="setting-row"><div><div class="row-title">Download songs you play</div><div class="row-sub">Every song you listen to is saved on this iPhone for later</div></div>
      <input type="checkbox" class="switch" id="saveTog" ${db.autoSave ? 'checked' : ''} /></label>`);
    $('#saveTog').onchange = e => { db.autoSave = e.target.checked; LS.set('autoSave', db.autoSave); };
  }
  if (NATIVE) {
    view.insertAdjacentHTML('beforeend', `<button class="server-row" id="srv"><span class="eyebrow">Streaming from</span><span id="srvUrl">…</span><span class="link-btn">Change</span></button>`);
    view.insertAdjacentHTML('beforeend', `<button class="setup-row" data-mac-help>${POWER}<span><b>Start your Mac from this iPhone</b><span>How the Start Mac server button works</span></span><span class="chev">${I.chev}</span></button>`);
    native('getServer').then(u => { const el = $('#srvUrl'); if (el) el.textContent = u.replace(/^https?:\/\//, ''); });
    $('#srv').onclick = async () => {
      const cur = await native('getServer');
      openSheet(`<h4>Mac server</h4><p class="sub">The address <code>./start.sh</code> prints on your Mac. Keep the port (:5173).</p>
        <form><input class="field" name="u" value="${esc(cur)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="url" />
        <div class="sheet-actions"><button type="button" class="pill" data-cancel>Cancel</button><button class="pill solid">Save</button></div></form>`, b => {
        b.querySelector('[data-cancel]').onclick = closeSheet;
        b.querySelector('form').onsubmit = async e => { e.preventDefault(); await native('setServer', { url: e.target.u.value }); closeSheet(); render(); toast('Server saved'); };
      });
    };
  }
}

function collectionView({ eyebrow, title, ids, from, ctx = {}, extraActions = '', emptyHTML }) {
  ids = ids.filter(id => db.tracks[id]);
  const total = ids.reduce((s, id) => s + (db.tracks[id].duration || 0), 0);
  view.innerHTML = `
    <a class="back" href="#/library">${I.back} Library</a>
    <div class="eyebrow">${esc(eyebrow)}${ids.length ? ` · ${n(ids.length, 'song')}${total ? ' · ' + fmt(total) : ''}` : ''}</div>
    <h1>${title}</h1>
    <div class="hero-actions">
      <button class="pill solid" id="playAll" ${ids.length ? '' : 'disabled'}>${I.play} Play</button>
      <button class="pill toggle-pill ${P.shuffle ? 'on' : ''}" id="shufTog" aria-pressed="${P.shuffle}">${I.shuffle} Shuffle ${P.shuffle ? 'on' : 'off'}</button>
      ${extraActions}
    </div>
    ${ids.length ? `<ul class="list">${ids.map((id, k) => rowHTML(db.tracks[id], '', k)).join('')}</ul>` : emptyHTML}`;
  $('#playAll').onclick = () => playList(ids, null, from);
  $('#shufTog').onclick = () => setShuffle(!P.shuffle);
  const ul = view.querySelector('.list'); if (ul) bindList(ul, ids, from, ctx);
}

function vLiked() {
  collectionView({
    eyebrow: 'Collection', title: 'Liked Songs', ids: db.liked, from: 'Liked Songs',
    emptyHTML: `<div class="empty"><span class="big">No liked songs yet</span>Tap the heart on any song.</div>`,
  });
}
function vRecent() {
  collectionView({ eyebrow: 'History', title: 'Recently Played', ids: db.history, from: 'Recently Played', emptyHTML: '' });
}
// every song saved on this iPhone (played songs + downloaded playlists), newest first
function downloadIds() {
  const pl = db.playlists.filter(p => p.download).flatMap(p => p.tracks);
  return [...new Set([...db.saved, ...pl])].filter(id => db.tracks[id]?.src === 'yt');
}
// state of a song's download button: '' (not saved), 'wanted' (downloading), 'on' (on the phone)
function dlClass(id) { return downloaded.has(id) ? 'on' : downloadIds().includes(id) ? 'wanted' : ''; }
function paintDlButtons() {
  const wanted = new Set(downloadIds());
  document.querySelectorAll('[data-dl]').forEach(b => {
    const id = b.dataset.dl;
    b.classList.toggle('on', downloaded.has(id));
    b.classList.toggle('wanted', !downloaded.has(id) && wanted.has(id));
  });
  paintAlbumDl();
}
function toggleDownload(id) {
  const t = db.tracks[id]; if (!t || t.src !== 'yt') return;
  if (db.saved.includes(id)) {
    db.saved = db.saved.filter(x => x !== id); save('saved'); haptic('light');
    const pl = db.playlists.find(p => p.download && p.tracks.includes(id));
    toast(pl ? `Still downloaded with “${pl.name}”` : 'Download removed');
  } else if (downloadIds().includes(id)) {
    const pl = db.playlists.find(p => p.download && p.tracks.includes(id));
    return toast(`Downloaded with playlist “${pl?.name || ''}”`);
  } else {
    remember(t); db.saved = [id, ...db.saved]; save('saved'); haptic('success');
    toast(`Downloading “${t.title.slice(0, 40)}”`);
  }
  paintDlButtons();
  if (route().name === 'downloads') render();
}
function vDownloads() {
  const ids = downloadIds();
  collectionView({
    eyebrow: 'On this iPhone', title: 'Downloads', ids, from: 'Downloads',
    extraActions: db.saved.length ? `<button class="pill" id="dlMore" aria-label="Download options">${I.more}</button>` : '',
    emptyHTML: `<div class="empty"><span class="big">Nothing downloaded yet</span>Songs you play are saved here automatically, so you can listen later without your Mac.</div>`,
  });
  view.querySelector('.hero-actions').insertAdjacentHTML('afterend', `<p class="dl-status" id="dlHead"></p>`);
  paintDownloadsHead();
  $('#dlMore')?.addEventListener('click', () => openSheet(`<h4>Downloads</h4><ul class="menu">
      <li><button data-a="clear" class="danger">${I.trash} Remove played-song downloads</button></li></ul>
      <p class="sub" style="margin-top:10px">Songs in playlists you marked Download stay.</p>`, b => b.querySelector('[data-a="clear"]').onclick = () => {
    if (!confirm(`Remove ${n(db.saved.length, 'played song')} from this iPhone? You can still stream them with your Mac.`)) return;
    db.saved = []; db.albums = []; save('saved', 'albums'); closeSheet(); render(); toast('Downloads removed');
  }));
}
function paintDownloadsHead() {
  const el = $('#dlHead'); if (!el) return;
  const ids = downloadIds(), have = ids.filter(id => downloaded.has(id)).length;
  el.textContent = !ids.length ? '' : have >= ids.length ? `${ids.length === 1 ? 'Saved' : `All ${ids.length} songs saved`} · play anywhere, no Mac or internet needed`
    : `${have} of ${ids.length} saved · the rest download when your Mac is reachable, or plug your iPhone into it`;
}

function vPlaylist(id) {
  const pl = db.playlists.find(p => p.id === id);
  if (!pl) { location.hash = '#/library'; return; }
  collectionView({
    eyebrow: 'Playlist', title: esc(pl.name), ids: pl.tracks, from: pl.name, ctx: { playlist: pl.id },
    extraActions: (NATIVE ? `<button class="pill toggle-pill ${pl.download ? 'on' : ''}" id="dlTog" aria-pressed="${!!pl.download}">${I.down} ${pl.download ? 'Downloaded' : 'Download'}</button>` : '')
      + `<button class="pill" id="plMore" aria-label="Playlist options">${I.more}</button>`,
    emptyHTML: `<div class="empty"><span class="big">This playlist is empty</span>Search for songs and use ⋯ → Add to playlist.</div>`,
  });
  if (NATIVE) {
    view.querySelector('.hero-actions').insertAdjacentHTML('afterend', `<p class="dl-status" id="dlStatus"></p>`);
    paintDownloadStatus();
    $('#dlTog').onclick = () => {
      if (pl.download && !confirm(`Remove downloads for “${pl.name}” from this iPhone? You can still stream them.`)) return;
      pl.download = !pl.download; save('playlists'); render();
      toast(pl.download ? 'Downloading to this iPhone…' : 'Downloads removed');
    };
  }
  showRecommendations(pl);
  $('#plMore').onclick = () => openSheet(`<h4>${esc(pl.name)}</h4><ul class="menu">
      <li><button data-a="rename">${I.edit} Rename</button></li>
      <li><button data-a="del" class="danger">${I.trash} Delete playlist</button></li></ul>`, body => body.querySelector('.menu').addEventListener('click', e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'rename') newPlaylistSheet(null, pl);
    if (a === 'del') {
      if (!confirm(`Delete playlist “${pl.name}”? The songs stay in your library.`)) return;
      db.playlists = db.playlists.filter(p => p.id !== pl.id); save('playlists'); closeSheet(); location.hash = '#/library';
    }
  }));
}
// ---------- recommended songs (bottom of playlists) ----------
const recCache = {}; // playlist id -> { items, offset }
async function showRecommendations(pl) {
  const ytIds = pl.tracks.filter(id => db.tracks[id]?.src === 'yt');
  if (!ytIds.length) return;
  view.insertAdjacentHTML('beforeend', `<section class="recs">
    <div class="section-head"><h3>Recommended songs</h3><button class="link-btn" id="recRefresh">${I.refresh} Refresh</button></div>
    <p class="section-sub">Based on what's in this playlist</p>
    <ul class="list" id="recList">${Array.from({ length: 4 }, () => `<li class="row skeleton"><div class="art"></div><div><div class="bar"></div><div class="bar"></div></div></li>`).join('')}</ul></section>`);
  const live = []; // ids currently shown (bindList reads it on tap)
  const load = async (fresh) => {
    let c = recCache[pl.id];
    if (!c || fresh && c.offset + 10 >= c.items.length) {
      try {
        const items = await (await fetch(`/api/recommend?ids=${ytIds.slice(-60).join(',')}`)).json();
        // an error reply (e.g. the Mac can't be reached) is an object, not a list: don't cache it
        if (!Array.isArray(items)) throw new Error(items?.error || 'no recommendations');
        c = recCache[pl.id] = { items, offset: 0 };
      } catch { $('#recList') && ($('#recList').innerHTML = `<div class="empty" style="padding:16px 0">Couldn't load recommendations${macDown ? ' — your Mac is offline' : ''}.</div>`); return; }
    } else if (fresh) c.offset += 10;
    paint();
  };
  const paint = () => {
    const ul = $('#recList'); if (!ul || route().arg !== pl.id) return;
    const c = recCache[pl.id];
    const items = c.items.filter(t => !pl.tracks.includes(t.id)).slice(c.offset, c.offset + 10);
    items.forEach(t => { if (!db.tracks[t.id]) db.tracks[t.id] = { ...t, src: 'yt' }; });
    ul.innerHTML = items.map((t, k) => rowHTML(db.tracks[t.id], '', k, { add: true })).join('') || `<div class="empty" style="padding:16px 0">No more recommendations — tap Refresh.</div>`;
    ul.onclick = null;
    live.length = 0; live.push(...items.map(t => t.id));
    if (!ul._bound) {
      ul._bound = true;
      ul.addEventListener('click', e => {
        const add = e.target.closest('[data-add]'); if (!add) return;
        e.stopImmediatePropagation();
        pl.tracks.push(add.dataset.add); save('playlists'); toast(`Added to ${pl.name}`);
        const y = window.scrollY; render(); window.scrollTo(0, y);
      }, true);
      bindList(ul, live, `Recommended for ${pl.name}`, {});
    }
  };
  $('#recRefresh').onclick = () => load(true);
  load(false);
}

// ---------- artist profile ----------
const pageCache = {};
async function getJSON(url) {
  if (pageCache[url]) return pageCache[url];
  const r = await fetch(url); const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Not found');
  return (pageCache[url] = j);
}
async function goArtist(t) {
  closePlayer(); closeSheet();
  if (t.artistId) { location.hash = `#/artist/${t.artistId}`; return; }
  try {
    const a = await getJSON(`/api/artist-by-name?name=${encodeURIComponent((t.artist || '').split(/,| & | feat\.? | ft\.? | x /i)[0])}`);
    t.artistId = a.id; location.hash = `#/artist/${a.id}`;
  } catch { toast('Couldn’t find that artist'); }
}
const fmtPlays = n => !n ? '' : n >= 1e9 ? (n / 1e9).toFixed(1).replace('.0', '') + 'B plays' : n >= 1e6 ? Math.round(n / 1e6) + 'M plays' : n >= 1e3 ? Math.round(n / 1e3) + 'K plays' : n + ' plays';
const cardRow = (items, kind) => `<div class="carousel">${items.map(x => kind === 'artist'
  ? `<a class="card artist-card" href="#/artist/${x.id}"><div class="art round" style="background-image:url('${esc(cover(x.thumb))}')"></div><div class="card-title">${esc(x.name)}</div><div class="card-sub">Artist</div></a>`
  : `<a class="card" href="#/album/${x.id}"><div class="art" style="background-image:url('${esc(cover(x.thumb))}')"></div><div class="card-title">${esc(x.title)}</div><div class="card-sub">${esc(x.subtitle)}</div></a>`).join('')}</div>`;

async function vArtist(id) {
  view.innerHTML = `<div class="back-float"><a class="hero-back" href="javascript:history.back()" aria-label="Back">${I.back}</a></div><div class="artist-hero loading"></div>`;
  let a;
  try { a = await getJSON(`/api/artist/${id}`); } catch (e) { view.innerHTML = `<a class="back" href="#/search">${I.back} Back</a>${errHTML('Couldn’t load this artist', e.message)}`; return; }
  if (route().arg !== id) return;
  const top = a.top.map(t => { db.tracks[t.id] = { ...db.tracks[t.id], ...t, src: 'yt', thumb: db.tracks[t.id]?.thumb || t.thumb }; return t.id; });
  const following = db.artists.some(x => x.id === id);
  const from = a.name;
  view.innerHTML = `
    <div class="back-float"><a class="hero-back" href="javascript:history.back()" aria-label="Back">${I.back}</a></div>
    <div class="artist-hero" style="background-image:url('${esc(cover(a.image))}')">
      <h1 class="artist-name">${esc(a.name)}</h1>
    </div>
    <p class="artist-meta">${esc((a.audience || a.subscribers + ' subscribers').replace('monthly audience', 'monthly listeners'))}</p>
    <div class="artist-actions">
      <button class="pill ${following ? 'on-outline' : ''}" id="followBtn">${following ? 'Following' : 'Follow'}</button>
      <button class="icon-btn toggle ${P.shuffle ? 'on' : ''}" id="artShuf" aria-label="Shuffle">${I.shuffle}</button>
      <span style="flex:1"></span>
      <button class="play big-play" id="artPlay" aria-label="Play">${I.play}</button>
    </div>
    ${top.length ? `<div class="section-head"><h3>Popular</h3></div><ul class="list" id="popList">${top.map((tid, k) => rowHTML(db.tracks[tid], '', k, { num: k + 1, sub: fmtPlays(db.tracks[tid].plays) || db.tracks[tid].artist })).join('')}</ul>` : ''}
    ${a.albums.length ? `<div class="section-head"><h3>Albums</h3></div>${cardRow(a.albums)}` : ''}
    ${a.singles.length ? `<div class="section-head"><h3>Singles & EPs</h3></div>${cardRow(a.singles)}` : ''}
    ${a.related.length ? `<div class="section-head"><h3>Fans also like</h3></div>${cardRow(a.related, 'artist')}` : ''}
    ${a.about ? `<div class="section-head"><h3>About</h3></div><p class="about">${esc(a.about)}</p>` : ''}`;
  const pop = $('#popList'); if (pop) bindList(pop, top, from, {});
  $('#artPlay').onclick = () => playList(top, null, from);
  $('#artShuf').onclick = () => { setShuffle(!P.shuffle); $('#artShuf').classList.toggle('on', P.shuffle); };
  $('#followBtn').onclick = () => {
    const on = !db.artists.some(x => x.id === id);
    db.artists = on ? [{ id, name: a.name, thumb: a.image.replace(/=w\d+-h\d+.*$/, '=w300-h300-l90-rj') }, ...db.artists] : db.artists.filter(x => x.id !== id);
    LS.set('artists', db.artists);
    $('#followBtn').textContent = on ? 'Following' : 'Follow'; $('#followBtn').classList.toggle('on-outline', on);
    toast(on ? `Following ${a.name}` : `Unfollowed ${a.name}`);
  };
  $('.about')?.addEventListener('click', e => e.currentTarget.classList.toggle('open'));
}

// ---------- album page ----------
async function vAlbum(id) {
  view.innerHTML = `<a class="back" href="javascript:history.back()">${I.back} Back</a><div class="album-head"><div class="art album-art skeleton-art"></div></div>`;
  let al;
  // a downloaded album still opens without the Mac (or if YouTube returns nothing), from what's saved on the phone
  const local = db.albums.find(a => a.id === id);
  const fromLocal = () => ({ ...local, type: 'Album', info: 'Downloaded', tracks: local.tracks.map(tid => db.tracks[tid]).filter(Boolean) });
  try { al = await getJSON(`/api/album/${id}`); if (!al?.tracks?.length && local) al = fromLocal(); }
  catch (e) {
    if (!local) { view.innerHTML = `<a class="back" href="javascript:history.back()">${I.back} Back</a>${errHTML('Couldn’t load this album', e.message)}`; return; }
    al = fromLocal();
  }
  if (route().arg !== id) return;
  const ids = al.tracks.map(t => { db.tracks[t.id] = { ...db.tracks[t.id], ...t, src: 'yt' }; return t.id; });
  view.innerHTML = `
    <a class="back" href="javascript:history.back()">${I.back} Back</a>
    <div class="album-head">
      <div class="art album-art" style="background-image:url('${esc(cover(al.thumb))}')"></div>
      <h1 class="album-title">${esc(al.title)}</h1>
      ${al.artistId ? `<a class="album-artist" href="#/artist/${al.artistId}">${esc(al.artist)}</a>` : `<div class="album-artist">${esc(al.artist)}</div>`}
      <p class="album-info">${esc([al.type, al.info].filter(Boolean).join(' · '))}</p>
    </div>
    <div class="hero-actions">
      <button class="pill solid" id="albPlay">${I.play} Play</button>
      <button class="pill toggle-pill ${P.shuffle ? 'on' : ''}" id="shufTog" aria-pressed="${P.shuffle}">${I.shuffle} Shuffle ${P.shuffle ? 'on' : 'off'}</button>
      ${NATIVE ? `<button class="pill toggle-pill" id="albDl">${I.down} Download</button>` : ''}
    </div>
    ${NATIVE ? `<p class="dl-status" id="albDlStatus"></p>` : ''}
    <ul class="list" id="albList">${ids.map((tid, k) => rowHTML(db.tracks[tid], '', k, { num: k + 1, sub: [db.tracks[tid].artist !== al.artist ? db.tracks[tid].artist : '', fmt(db.tracks[tid].duration)].filter(Boolean).join(' · ') })).join('')}</ul>`;
  bindList($('#albList'), ids, al.title, {});
  $('#albPlay').onclick = () => playList(ids, null, al.title);
  albumIds = ids; paintAlbumDl();
  $('#albDl')?.addEventListener('click', () => {
    const wanted = new Set(downloadIds());
    if (ids.every(x => wanted.has(x))) {
      if (!confirm(`Remove “${al.title}” from this iPhone? You can still stream it with your Mac.`)) return;
      db.saved = db.saved.filter(x => !ids.includes(x));
      db.albums = db.albums.filter(a => a.id !== id); save('saved', 'albums'); toast('Album downloads removed');
    } else {
      ids.forEach(x => remember(db.tracks[x]));
      db.saved = [...ids.filter(x => !db.saved.includes(x)), ...db.saved];
      db.albums = [{ id, title: al.title, artist: al.artist, artistId: al.artistId || '', thumb: al.thumb, tracks: ids, added: Date.now() }, ...db.albums.filter(a => a.id !== id)];
      save('saved', 'albums'); haptic('success');
      toast(`Downloading ${n(ids.length, 'song')}…`);
    }
    paintDlButtons();
  });
  $('#shufTog').onclick = () => setShuffle(!P.shuffle);
}

let albumIds = [];
function paintAlbumDl() {
  const btn = $('#albDl'), st = $('#albDlStatus'); if (!btn || route().name !== 'album') return;
  const wanted = new Set(downloadIds()), all = albumIds.every(x => wanted.has(x)) && albumIds.length;
  const have = albumIds.filter(x => downloaded.has(x)).length;
  btn.classList.toggle('on', !!all);
  btn.innerHTML = `${I.down} ${!all ? 'Download' : have >= albumIds.length ? 'Saved' : 'Saving…'}`;
  st.textContent = !all ? '' : have >= albumIds.length ? `${albumIds.length === 1 ? 'Saved' : `All ${albumIds.length} songs saved`} · plays without your Mac`
    : `Downloading · ${have} of ${albumIds.length} saved on this iPhone`;
}

// ---------- lyrics ----------
async function showLyrics() {
  const t = P.cur; if (!t) return;
  if (t.src !== 'yt') return toast('No lyrics for imported files');
  openSheet(`<h4>${esc(t.title)}</h4><p class="sub">${esc(t.artist || '')}</p><div class="lyrics">Loading lyrics…</div>`);
  try {
    const l = await getJSON(`/api/lyrics/${t.id}`);
    const box = $('#sheetBody .lyrics'); if (!box || P.cur?.id !== t.id) return;
    box.textContent = l.lyrics || 'No lyrics available for this song.';
    if (l.source) box.insertAdjacentHTML('afterend', `<p class="lyrics-src">${esc(l.source)}</p>`);
  } catch { const box = $('#sheetBody .lyrics'); if (box) box.textContent = 'Couldn’t load lyrics.'; }
}

function vImported() {
  collectionView({
    eyebrow: 'Your files', title: 'Imported', ids: db.imported, from: 'Imported',
    extraActions: '',
    emptyHTML: `<div class="empty" style="padding-top:10px">Import audio files. They’re saved on this device and play offline.</div>`,
  });
  view.querySelector('.hero-actions').insertAdjacentHTML('afterend', `
    <div class="import-grid">
      <button class="import-card" id="impDrive"><strong>Google Drive</strong>Pick audio files from your Drive</button>
      <button class="import-card" id="impFiles"><strong>Files</strong>From this device${/iPhone|iPad/.test(navigator.userAgent) ? ' (or Drive in the Files app)' : ''}</button>
    </div>`);
  $('#impFiles').onclick = () => $('#fileInput').click();
  $('#impDrive').onclick = NATIVE ? () => { toast('Pick “Google Drive” under Browse'); $('#fileInput').click(); } : driveImport;
}

// ---------- Spotify playlist import ----------
// The server reads the playlist's track list and finds each song on YouTube;
// we poll its progress and save the result as a normal playlist.
let spJob = null;
function spotifySheet() {
  if (spJob) return spotifyProgress(spJob);
  openSheet(`<h4>Import from Spotify</h4>
    <p class="sub">Paste a link to a public playlist or album (Share → Copy link in Spotify). Each song is matched to YouTube. Or search playlists by name in the Search tab.</p>
    <form><input class="field" name="u" placeholder="https://open.spotify.com/playlist/…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="url" />
    <div class="sheet-actions"><button type="button" class="pill" data-paste>Paste</button><button class="pill solid">Import</button></div></form>`, b => {
    const f = b.querySelector('form');
    b.querySelector('[data-paste]').onclick = async () => { try { f.u.value = await navigator.clipboard.readText(); } catch { f.u.focus(); } };
    f.onsubmit = e => { e.preventDefault(); const url = f.u.value.trim(); if (url) spotifyImport(url); };
  });
}
function spotifyProgress(job, data) {
  const d = data || { status: 'reading', done: 0, total: 0, name: '' };
  const pct = d.total ? Math.round(d.done / d.total * 100) : 0;
  const html = `<h4>${esc(d.name || 'Reading playlist…')}</h4>
    <p class="sub" id="spStatus">${d.status === 'reading' ? 'Reading the track list…' : `Finding songs on YouTube · ${d.done} of ${d.total}`}</p>
    <div class="sp-bar"><i style="width:${pct}%"></i></div>
    <p class="sub" style="margin-top:12px">You can close this — the playlist appears in your library when it's done.</p>`;
  if (sheet.classList.contains('open') && $('#sheetBody .sp-bar')) $('#sheetBody').innerHTML = html;
  else if (!data) openSheet(html);
}
async function pollSpotify(id) {
  let d;
  while (true) {
    await new Promise(r => setTimeout(r, 1200));
    try { d = await (await fetch(`/api/spotify/job/${id}`)).json(); } catch { continue; }
    if (d.error && !d.status) { spJob = null; return toast(d.error); }
    if (spJob !== id) return;
    spotifyProgress(id, d);
    if (d.status === 'error') { spJob = null; closeSheet(); return toast(d.error || 'Import failed'); }
    if (d.status === 'done') break;
  }
  spJob = null;
  const ids = [], missing = [];
  for (const r of d.results) {
    if (!r.match) { missing.push(r.spotify); continue; }
    const m = r.match;
    if (!db.tracks[m.id]) db.tracks[m.id] = { id: m.id, src: 'yt', title: m.title, artist: m.artist, duration: m.duration, thumb: m.thumb, official: !!m.official };
    if (!ids.includes(m.id)) ids.push(m.id);
  }
  const pl = { id: uid(), name: d.name || 'Spotify import', tracks: ids, created: Date.now(), from: 'spotify' };
  db.playlists.unshift(pl); save('playlists');
  const sheetOpen = sheet.classList.contains('open') && $('#sheetBody .sp-bar');
  const summary = `<h4>${esc(pl.name)}</h4>
    <p class="sub">${ids.length} of ${d.total} songs found on YouTube${d.capped ? ' · Spotify only shares the first 100 songs without API keys' : ''}.</p>
    ${missing.length ? `<div class="eyebrow" style="margin:6px 0">Not found</div><ul class="list sp-missing">${missing.map(t => `<li>${esc(t.title)} <span>— ${esc(t.artists.join(', '))}</span></li>`).join('')}</ul>` : ''}
    <div class="sheet-actions"><button class="pill" data-close>Close</button><button class="pill solid" data-open>Open playlist</button></div>`;
  if (spPlay && ids.length) {
    spPlay = false; closeSheet();
    toast(`“${pl.name}” · ${ids.length} of ${d.total} songs`);
    location.hash = `#/playlist/${pl.id}`;
    playList(ids, 0, pl.name);
  } else if (sheetOpen) {
    $('#sheetBody').innerHTML = summary;
    $('#sheetBody [data-close]').onclick = closeSheet;
    $('#sheetBody [data-open]').onclick = () => { closeSheet(); location.hash = `#/playlist/${pl.id}`; };
  } else toast(`Imported “${pl.name}” · ${ids.length} songs`);
  if (route().name === 'library') render();
}

// ---------- importing ----------
async function importBlob(blob, name, extra = {}) {
  const id = 'file-' + uid();
  await idb.put(id, blob);
  extra.ext ||= (name.match(/\.([a-z0-9]{2,4})$/i)?.[1] || extFromType(blob.type)).toLowerCase();
  if (NATIVE) await pushFile(id, blob, extra.ext).catch(e => console.warn('native copy failed', e));
  const base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ');
  const m = base.match(/^(.*?)\s+-\s+(.*)$/); // "Artist - Title"
  remember({ id, src: 'file', title: m ? m[2] : base, artist: m ? m[1] : (extra.artist || ''), duration: 0, ...extra });
  db.imported.unshift(id); save('imported');
  probeDuration(id, blob);
  return id;
}
// ---------- playlist downloads (iOS app) ----------
// Songs in playlists marked "Download" are saved on the iPhone by the native app,
// so they play instantly and without the Mac.
let downloaded = new Set(), dlPending = 0, dlFailed = 0, dlTimer = null;
function queueDownloadSync() { if (!NATIVE) return; clearTimeout(dlTimer); dlTimer = setTimeout(syncDownloads, 400); }
async function syncDownloads() {
  if (!NATIVE) return;
  const ids = [...new Set([...db.saved, ...db.playlists.filter(p => p.download).flatMap(p => p.tracks)])].filter(id => db.tracks[id]?.src === 'yt');
  try {
    const r = await native('syncDownloads', { ids });
    if (r) {
      downloaded = new Set(r.have); dlPending = r.pending; paintDownloadStatus(); paintDlButtons();
      if (route().name === 'downloads' && !document.querySelector('.sheet[aria-hidden="false"]')) paintDownloadsHead();
    }
  } catch {}
}
function paintDownloadStatus() {
  const el = $('#dlStatus'); if (!el) return;
  const pl = db.playlists.find(p => p.id === route().arg);
  if (!pl?.download) { el.textContent = ''; return; }
  const ids = pl.tracks.filter(id => db.tracks[id]?.src === 'yt');
  const have = ids.filter(id => downloaded.has(id)).length;
  el.textContent = have >= ids.length ? `All ${ids.length} songs downloaded · plays without your Mac`
    : `Downloading · ${have} of ${ids.length} saved on this iPhone${dlFailed ? ` · ${dlFailed} failed, will retry` : ''}`;
}

function extFromType(type) {
  return ({ 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/aac': 'aac', 'audio/aiff': 'aiff', 'audio/x-aiff': 'aiff' })[type] || 'm4a';
}
// copy an imported file into the native app's storage (so it plays while locked)
async function pushFile(id, blob, ext) {
  await native('fileBegin', { id, ext });
  const CH = 3 * 512 * 1024; // multiple of 3 → clean base64 chunks
  for (let o = 0; o < blob.size; o += CH) {
    const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob.slice(o, o + CH)); });
    await native('fileChunk', { id, data: b64 });
  }
  await native('fileEnd', { id });
}
async function syncNativeFiles() {
  const have = new Set(await native('files').catch(() => []));
  for (const id of db.imported) {
    if (have.has(id)) continue;
    const blob = await idb.get(id); if (!blob) continue;
    await pushFile(id, blob, db.tracks[id]?.ext || extFromType(blob.type)).catch(() => {});
  }
}
function probeDuration(id, blob) {
  const a = new Audio(); const u = URL.createObjectURL(blob);
  a.preload = 'metadata'; a.src = u;
  a.onloadedmetadata = () => { if (isFinite(a.duration) && db.tracks[id]) { db.tracks[id].duration = a.duration; save('tracks'); if (route().name === 'imported') render(); } URL.revokeObjectURL(u); };
  a.onerror = () => URL.revokeObjectURL(u);
}
$('#fileInput').addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = '';
  if (!files.length) return;
  toast(`Importing ${files.length} file${files.length > 1 ? 's' : ''}…`);
  for (const f of files) await importBlob(f, f.name);
  toast(`Imported ${files.length} file${files.length > 1 ? 's' : ''}`);
  render();
});

// Google Drive (Google Identity Services token flow + Drive v3 REST)
let gisLoaded, driveToken = null, driveTokenExp = 0;
const loadGIS = () => gisLoaded ||= new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = res; s.onerror = () => rej(new Error('Could not load Google sign-in')); document.head.appendChild(s);
});
async function getDriveToken(clientId) {
  if (driveToken && Date.now() < driveTokenExp) return driveToken;
  await loadGIS();
  return new Promise((res, rej) => {
    const tc = google.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: 'https://www.googleapis.com/auth/drive.readonly',
      callback: r => { if (r.error) return rej(new Error(r.error)); driveToken = r.access_token; driveTokenExp = Date.now() + (r.expires_in - 60) * 1000; res(driveToken); },
      error_callback: e => rej(new Error(e.message || e.type || 'sign-in cancelled')),
    });
    tc.requestAccessToken();
  });
}
async function driveImport() {
  const { googleClientId } = await fetch('/api/config').then(r => r.json()).catch(() => ({}));
  if (!googleClientId) {
    openSheet(`<h4>Connect Google Drive</h4>
      <p class="sub">Add a Google OAuth client ID to <code>.env</code> as <code>GOOGLE_CLIENT_ID=…</code> and restart the server — the README walks through it in about two minutes.<br/><br/>On iPhone you can also tap <b>Files</b> and browse to Google Drive inside the Files app, no setup needed.</p>
      <div class="sheet-actions"><button class="pill solid" data-ok>OK</button></div>`, b => b.querySelector('[data-ok]').onclick = closeSheet);
    return;
  }
  let token;
  try { token = await getDriveToken(googleClientId); } catch (e) { return toast('Google: ' + e.message); }
  openSheet(`<h4>Google Drive</h4><p class="sub">Loading your audio files…</p>`);
  let files = [];
  try {
    let pageToken = '';
    do {
      const q = encodeURIComponent("mimeType contains 'audio/' and trashed = false");
      const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=200&orderBy=name&fields=nextPageToken,files(id,name,size,mimeType)&supportsAllDrives=true&includeItemsFromAllDrives=true${pageToken ? '&pageToken=' + pageToken : ''}`, { headers: { Authorization: 'Bearer ' + token } });
      if (!r.ok) throw new Error(`Drive error ${r.status}`);
      const d = await r.json(); files.push(...d.files); pageToken = d.nextPageToken || '';
    } while (pageToken && files.length < 1000);
  } catch (e) { $('#sheetBody .sub').textContent = e.message; return; }
  const mb = n => n ? (n / 1048576).toFixed(1) + ' MB' : '';
  openSheet(`<h4>Google Drive</h4>
    <p class="sub">${files.length} audio file${files.length === 1 ? '' : 's'} · pick what to import. Files are copied to this device so they play offline.</p>
    <input class="field" id="dFilter" placeholder="filter…" autocomplete="off" />
    <div id="dList">${files.map(f => `<label class="check-row" data-n="${esc(f.name.toLowerCase())}"><input type="checkbox" value="${esc(f.id)}" data-name="${esc(f.name)}" /><span>${esc(f.name)}</span><small>${mb(+f.size)}</small></label>`).join('') || '<div class="empty">No audio files found in your Drive.</div>'}</div>
    <div class="sheet-actions"><button class="pill" data-cancel>Cancel</button><button class="pill solid" id="dGo">Import</button></div>`, body => {
    body.querySelector('[data-cancel]').onclick = closeSheet;
    $('#dFilter').oninput = e => { const v = e.target.value.toLowerCase(); body.querySelectorAll('.check-row').forEach(r => r.style.display = r.dataset.n.includes(v) ? '' : 'none'); };
    $('#dGo').onclick = async () => {
      const picks = [...body.querySelectorAll('input[type=checkbox]:checked')];
      if (!picks.length) return toast('Pick at least one file');
      closeSheet();
      let ok = 0;
      for (const [k, c] of picks.entries()) {
        toast(`Importing ${k + 1}/${picks.length} · ${c.dataset.name}`);
        try {
          const r = await fetch(`https://www.googleapis.com/drive/v3/files/${c.value}?alt=media&supportsAllDrives=true`, { headers: { Authorization: 'Bearer ' + token } });
          if (!r.ok) throw new Error(r.status);
          await importBlob(await r.blob(), c.dataset.name); ok++;
          if (route().name === 'imported') render();
        } catch (e) { console.warn('drive import failed', c.dataset.name, e); }
      }
      toast(ok === picks.length ? `Imported ${ok} from Drive` : `Imported ${ok}/${picks.length} — some failed`);
      render();
    };
  });
}

// ---------- Mac offline → "Start Mac server" button ----------
// The button asks a tiny always-on helper on the Mac (scripts/starter.js, port 5174, installed by
// scripts/setup-mac.sh) to start the hum server. One tap, no Shortcuts or passwords. Then we wait for the Mac.
const POWER = '<svg viewBox="0 0 24 24"><path d="M12 3v8"/><path d="M6.6 6.6a8 8 0 1 0 10.8 0"/></svg>';
let macDown = false, macHidden = false, macStarting = false, macFailed = false;

if (NATIVE) {
  // every /api call goes through the native proxy; it answers 502 {offline:true} when the Mac can't be reached
  const _fetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const res = await _fetch(input, init);
    const url = String(input?.url || input);
    if (url.startsWith('/api/')) {
      if (res.status === 502) { const j = await res.clone().json().catch(() => ({})); if (j.offline) setMacDown(true); }
      else if (macDown) setMacDown(false);
    }
    return res;
  };
}

function setMacDown(down) {
  if (down === macDown) return;
  macDown = down;
  if (!down) {
    const wasStarting = macStarting;
    macHidden = macStarting = macFailed = false;
    if (wasStarting) { toast('Your Mac is ready'); haptic('success'); }
    // bring back whatever failed: the page you're on, and any downloads waiting on the Mac
    if (wasStarting || document.querySelector('[data-start-mac]:not(.mac-bar *)')) render();
    queueDownloadSync();
  }
  paintMac();
}

function paintMac() {
  const show = NATIVE && macDown && !macHidden && !view.querySelector('.mac-empty'); // the page's own big button is enough
  $('#macBar').hidden = !show;
  document.body.classList.toggle('mac-down', show);
  $('#macBarSub').innerHTML = macStarting ? 'Starting hum on your Mac…'
    : macFailed ? 'Didn’t start · <button class="link-btn" data-mac-help>what to check</button>'
    : 'Start the hum server to search &amp; stream';
  document.querySelectorAll('[data-start-mac]').forEach(b => {
    b.classList.toggle('busy', macStarting); b.disabled = macStarting;
    b.innerHTML = `${POWER}<span>${macStarting ? 'Starting…' : 'Start Mac server'}</span>`;
  });
}

/** Ask the Mac if it's there (also saves the details the setup guide shows). force: show the bar even if hidden. */
async function checkMac(force) {
  if (!NATIVE) return true;
  try {
    const r = await fetch('/api/config');
    if (r.ok) { const j = await r.json(); if (j.startCommand) LS.set('macInfo', { cmd: j.startCommand, user: j.macUser, host: j.macHost }); return true; }
  } catch {}
  if (force && macDown && macHidden) { macHidden = false; paintMac(); }
  return false;
}

/** HTML for a page that failed to load: when the Mac is the problem, a big Start button instead of an error. */
function errHTML(title, msg) {
  if (NATIVE && macDown) {
    macHidden = false; setTimeout(paintMac);
    return `<div class="empty mac-empty"><span class="big">Your Mac is offline</span>
      Searching and streaming come from the hum server on your Mac. Downloaded songs still play.
      <button class="mac-go big" data-start-mac></button>
      <button class="link-btn" data-mac-help>How this works</button></div>`;
  }
  return `<div class="empty"><span class="big">${esc(title)}</span>${esc(msg || '')}</div>`;
}

async function startMac() {
  if (macStarting) return;
  macStarting = true; macFailed = false; macHidden = false; paintMac(); haptic('medium');
  const r = await native('startMac').catch(e => ({ ok: false, unreachable: true, message: String(e) }));
  if (r?.ok) {
    // hum answered on the Mac; confirm from here (also refreshes the page and resumes downloads)
    for (let i = 0; i < 6 && !(await checkMac()); i++) await new Promise(res => setTimeout(res, 1000));
    if (macDown) setMacDown(false); else { macStarting = false; toast('Your Mac is ready'); haptic('success'); render(); paintMac(); }
    if (macStarting) { macStarting = false; macFailed = true; paintMac(); toast('hum started on your Mac but this iPhone can’t reach it'); }
    return;
  }
  macStarting = false; macFailed = true; paintMac();
  if (r?.unreachable) macHelpSheet('Couldn’t reach your Mac');
  else toast(`Your Mac couldn’t start hum: ${(r?.message || 'unknown error').slice(0, 90)}`);
}

function macHelpSheet(title = 'Start your Mac from this iPhone') {
  const info = LS.get('macInfo', null);
  const root = info?.cmd ? info.cmd.replace(/\/scripts\/start-bg\.sh$/, '') : '';
  const cmd = root ? `cd "${root}" && ./scripts/setup-mac.sh` : './scripts/setup-mac.sh';
  openSheet(`<h4>${esc(title)}</h4>
    <p class="sub">The <b>Start Mac server</b> button asks a small helper on your Mac to start hum. If it can’t reach the Mac, check:</p>
    <ol class="steps">
      <li>The Mac is <b>turned on</b>, awake and logged in. A closed MacBook lid makes it sleep.</li>
      <li>The iPhone and the Mac are on the <b>same Wi-Fi</b> (or the Mac is on your iPhone’s hotspot).</li>
      <li><b>First time on this Mac?</b> Open Terminal on the Mac and run this once. It installs everything, including the helper:
        <div class="copy-line"><code id="cmdLine">${esc(cmd)}</code><button class="pill" id="copyCmd">Copy</button></div></li>
    </ol>
    <p class="sub"><b>No Wi-Fi, or slow data?</b> Plug your iPhone into the Mac with a cable and unlock it. Your downloads copy straight over the cable within a minute, with no network needed.</p>
    <p class="sub">${info?.host ? `This iPhone looks for <code>${esc(info.host)}</code>. ` : ''}To use a different Mac, change the address under Library → Streaming from.</p>
    <div class="sheet-actions"><button class="pill" data-close>Close</button><button class="pill solid" data-retry>Try again</button></div>`, b => {
    b.querySelector('[data-close]').onclick = closeSheet;
    b.querySelector('[data-retry]').onclick = () => { closeSheet(); startMac(); };
    b.querySelector('#copyCmd').onclick = async e => {
      try { await navigator.clipboard.writeText(cmd); }
      catch { const t = Object.assign(document.createElement('textarea'), { value: cmd }); document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
      e.target.textContent = 'Copied'; haptic();
    };
  });
}

if (NATIVE) {
  document.addEventListener('click', e => {
    if (e.target.closest('[data-start-mac]')) { e.preventDefault(); e.stopPropagation(); startMac(); }
    else if (e.target.closest('[data-mac-help]')) { e.preventDefault(); e.stopPropagation(); macHelpSheet(); }
  }, true);
  $('#macX').onclick = () => { macHidden = true; paintMac(); };
  // coming back from Shortcuts, or reopening the app: check right away instead of waiting
  document.addEventListener('visibilitychange', () => { if (!document.hidden && (macDown || macStarting)) checkMac(); });
  paintMac();
}

// ---------- desktop (hum for Mac) ----------
function renderSide() {
  const side = $('#side'); if (!DESKTOP || !side) return;
  const item = (href, tile, name, sub) => `<a class="side-item" href="${href}">${tile}<span><b>${esc(name)}</b><small>${sub}</small></span></a>`;
  side.innerHTML = `
    <div class="side-panel side-top">
      <div class="side-brand"><svg class="side-logo" viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="116" fill="#2a1d4a"/><path d="M136 268 C 176 268, 186 196, 216 196 S 246 316, 276 316 S 306 222, 336 222 S 362 262, 376 262" fill="none" stroke="#f3f1f8" stroke-width="34" stroke-linecap="round"/><circle cx="376" cy="262" r="34" fill="var(--accent)"/></svg>hum</div>
      <a class="side-nav" href="#/search" data-r="search">${I.search}<span>Search</span></a>
      <a class="side-nav" href="#/library" data-r="library"><svg viewBox="0 0 24 24"><path d="M5 4v16M10 4v16M15 4.5l4 15"/></svg><span>Library</span></a>
    </div>
    <div class="side-panel side-lib">
      <div class="side-head"><span>Your library</span>
        <span><button class="side-btn" id="sideSp" title="Import a Spotify playlist">${I.down}</button><button class="side-btn" id="sideNew" title="New playlist">${I.plus}</button></span></div>
      <div class="side-list">
        ${item('#/liked', `<div class="tile liked">${I.heart}</div>`, 'Liked songs', n(db.liked.length, 'song'))}
        ${item('#/recent', `<div class="tile recent">${CLOCK}</div>`, 'Recently played', n(db.history.length, 'song'))}
        ${db.imported.length ? item('#/imported', `<div class="tile">${I.folder}</div>`, 'Imported', n(db.imported.length, 'file')) : ''}
        ${db.playlists.map(p => item(`#/playlist/${p.id}`, mosaic(p.tracks), p.name, `Playlist · ${n(p.tracks.length, 'song')}`)).join('')}
        ${db.albums.map(a => item(`#/album/${a.id}`, artHTML({ thumb: a.thumb, title: a.title }), a.title, `Album · ${a.artist}`)).join('')}
      </div>
    </div>`;
  $('#sideNew').onclick = () => newPlaylistSheet();
  $('#sideSp').onclick = spotifySheet;
  paintSideActive();
}
function paintSideActive() {
  const h = location.hash || '#/search', r = route().name;
  document.querySelectorAll('#side a').forEach(a => a.classList.toggle('on',
    a.dataset.r ? a.dataset.r === (['search', 'artist', 'album'].includes(r) ? 'search' : r === 'library' ? 'library' : '') : a.getAttribute('href') === h));
}

if (DESKTOP) {
  $('#side').hidden = false;
  player.classList.add('open'); player.setAttribute('aria-hidden', 'false');
  // volume (desktop only: on the phone the side buttons do it)
  const vol = $('#vol'), mute = $('#muteBtn');
  const paintVol = () => { const v = audio.muted ? 0 : audio.volume; vol.value = Math.round(v * 100); vol.style.setProperty('--p', `${v * 100}%`); mute.classList.toggle('muted', v === 0); };
  audio.volume = LS.get('volume', 1); paintVol();
  vol.oninput = () => { audio.muted = false; audio.volume = vol.value / 100; LS.set('volume', audio.volume); paintVol(); };
  mute.onclick = () => { audio.muted = !audio.muted; paintVol(); };
  // clicking the cover or title in the bar opens the album or artist
  $('#playerArt').onclick = () => { const t = P.cur; if (t?.albumId) location.hash = `#/album/${t.albumId}`; else if (t?.artistId) location.hash = `#/artist/${t.artistId}`; };
  // keyboard: space plays/pauses, ⌘→ / ⌘← skip
  document.addEventListener('keydown', e => {
    if (e.target.closest('input, textarea, [contenteditable]')) return;
    if (e.code === 'Space') { e.preventDefault(); if (P.cur) togglePlay(); }
    else if (e.metaKey && e.key === 'ArrowRight') next(true);
    else if (e.metaKey && e.key === 'ArrowLeft') prev();
    else if (e.metaKey && e.key.toLowerCase() === 'f') { e.preventDefault(); location.hash = '#/search'; setTimeout(() => $('#sForm input')?.focus(), 50); }
  });
  renderSide();
}

// after the page reloads (the screen process was ended), show what the native player is still playing
async function restoreNowPlaying() {
  try {
    const cur = await native('current');
    if (!cur?.items?.length || P.queue.length) return;
    for (const it of cur.items) if (!db.tracks[it.id]) db.tracks[it.id] = { id: it.id, title: it.title, artist: it.artist, thumb: it.art, src: it.kind === 'file' ? 'file' : 'yt' };
    P.queue = cur.items.map(it => it.id); P.base = P.queue.slice(); P.i = cur.index;
    audio.paused = !cur.playing;
    humLog(`restored now playing (${P.queue.length} songs, at ${P.i})`);
    updateNowPlaying();
  } catch {}
}

// ---------- boot ----------
if (!location.hash) location.hash = '#/search';
syncControls();
render();
if (NATIVE) { syncNativeFiles(); syncDownloads(); checkMac(); restoreNowPlaying(); }
if (!NATIVE && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('/sw.js').catch(() => {});
