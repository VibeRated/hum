// YouTube Music data: song search, artist profiles, albums, "radio" (similar songs) and lyrics.
// These are the same requests music.youtube.com's own website makes.

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const FILTER = {
  songs: 'EgWKAQIIAWoQEAMQBBAJEAoQBRAREBAQFQ%3D%3D',
  artists: 'EgWKAQIgAWoQEAMQBBAJEAoQBRAREBAQFQ%3D%3D',
};

async function call(endpoint, body) {
  const r = await fetch(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA, Origin: 'https://music.youtube.com', Referer: 'https://music.youtube.com/' },
    body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20251110.01.00', hl: 'en', gl: 'US' } }, ...body }),
  });
  if (!r.ok) throw new Error(`YouTube Music ${endpoint} ${r.status}`);
  return r.json();
}

// small cache so artist/album pages and radios reopen instantly
const cache = new Map();
async function cached(key, ms, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.v;
  const v = await fn();
  cache.set(key, { at: Date.now(), v });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return v;
}

const find = (o, key, out = []) => {
  if (o && typeof o === 'object') { if (o[key]) out.push(o[key]); for (const k in o) find(o[k], key, out); }
  return out;
};
const txt = t => (t?.runs || []).map(r => r.text).join('') || t?.simpleText || '';
const toSec = t => (/^\d+(:\d\d){1,2}$/.test(t || '') ? t.split(':').reduce((a, b) => a * 60 + Number(b), 0) : 0);
const img = (thumbs, size) => {
  // yt3/lh3 serve the same images; lh3 is the more widely reachable host
  const u = ((thumbs || []).slice(-1)[0]?.url || '').replace('://yt3.googleusercontent.com/', '://lh3.googleusercontent.com/');
  return size && /googleusercontent|ggpht/.test(u) ? u.replace(/=w\d+-h\d+.*$/, `=w${size}-h${size}-l90-rj`).replace(/=s\d+.*$/, `=s${size}`) : u;
};
const thumbsOf = r => r?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || r?.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
const browseIdOf = run => run?.navigationEndpoint?.browseEndpoint?.browseId || '';
const plays = s => { const m = /([\d.]+)\s*([KMB]?)\s*(plays?|views?)/i.exec(s || ''); return m ? Number(m[1]) * ({ K: 1e3, M: 1e6, B: 1e9 }[m[2].toUpperCase()] || 1) : 0; };

/** One song row (musicResponsiveListItemRenderer) → track. */
function songFromRow(it, fallback = {}) {
  const id = it.playlistItemData?.videoId || it.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId;
  const cols = (it.flexColumns || []).map(c => c.musicResponsiveListItemFlexColumnRenderer?.text);
  if (!id || id.length !== 11 || !txt(cols[0])) return null;
  const runs = cols[1]?.runs || [];
  const artistRuns = runs.filter(r => browseIdOf(r).startsWith('UC'));
  const albumRun = cols.flatMap(c => c?.runs || []).find(r => browseIdOf(r).startsWith('MPRE'));
  const parts = txt(cols[1]).split(' • ');
  const fixed = (it.fixedColumns || []).map(c => txt(c.musicResponsiveListItemFixedColumnRenderer?.text));
  const duration = toSec(fixed[0]) || toSec(parts[parts.length - 1]);
  const artist = artistRuns.length ? parts[0] : (parts[0] && !toSec(parts[0]) && !/plays?$/.test(parts[0]) ? parts[0] : fallback.artist || '');
  return {
    id, title: txt(cols[0]), artist,
    artistId: browseIdOf(artistRuns[0]) || fallback.artistId || '',
    album: albumRun?.text || fallback.album || '', albumId: browseIdOf(albumRun) || fallback.albumId || '',
    duration, plays: plays(txt(cols[2])) || plays(txt(cols[1])),
    thumb: img(thumbsOf(it), 544) || fallback.thumb || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    official: true,
  };
}

export async function songs(q, limit = 6) {
  return cached(`s:${q}:${limit}`, 10 * 60e3, async () => {
    const rows = find(await call('search', { query: q, params: FILTER.songs }), 'musicResponsiveListItemRenderer');
    return rows.map(r => songFromRow(r)).filter(t => t && t.duration).slice(0, limit);
  });
}

export async function artists(q, limit = 4) {
  return cached(`a:${q}`, 10 * 60e3, async () => {
    const rows = find(await call('search', { query: q, params: FILTER.artists }), 'musicResponsiveListItemRenderer');
    return rows.map(it => {
      const id = it.navigationEndpoint?.browseEndpoint?.browseId;
      const cols = (it.flexColumns || []).map(c => txt(c.musicResponsiveListItemFlexColumnRenderer?.text));
      if (!id?.startsWith('UC')) return null;
      return { id, name: cols[0], audience: (cols[1] || '').split(' • ').pop(), thumb: img(thumbsOf(it), 300) };
    }).filter(Boolean).slice(0, limit);
  });
}

const twoRow = it => ({
  id: it.navigationEndpoint?.browseEndpoint?.browseId || it.navigationEndpoint?.watchEndpoint?.videoId || '',
  title: txt(it.title), subtitle: txt(it.subtitle),
  thumb: img(thumbsOf(it), 400),
});

export async function artist(id) {
  return cached(`artist:${id}`, 30 * 60e3, async () => {
    const d = await call('browse', { browseId: id });
    const h = d.header?.musicImmersiveHeaderRenderer || d.header?.musicVisualHeaderRenderer || Object.values(d.header || {})[0] || {};
    const name = txt(h.title);
    const out = {
      id, name,
      image: img(h.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails, 1200),
      audience: txt(h.monthlyListenerCount),
      subscribers: txt(h.subscriptionButton?.subscribeButtonRenderer?.subscriberCountText),
      about: '', top: [], albums: [], singles: [], related: [],
    };
    const sections = d.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
    for (const sec of sections) {
      if (sec.musicShelfRenderer) {
        out.top = (sec.musicShelfRenderer.contents || []).map(r => songFromRow(r.musicResponsiveListItemRenderer || {}, { artist: name, artistId: id })).filter(Boolean);
        continue;
      }
      if (sec.musicDescriptionShelfRenderer) { out.about = txt(sec.musicDescriptionShelfRenderer.description); continue; }
      const c = sec.musicCarouselShelfRenderer; if (!c) continue;
      const title = txt(c.header?.musicCarouselShelfBasicHeaderRenderer?.title).toLowerCase();
      const items = (c.contents || []).map(x => x.musicTwoRowItemRenderer).filter(Boolean).map(twoRow);
      if (title.startsWith('albums')) out.albums = items.filter(x => x.id.startsWith('MPRE'));
      else if (title.startsWith('singles')) out.singles = items.filter(x => x.id.startsWith('MPRE'));
      else if (title.includes('also like')) out.related = items.filter(x => x.id.startsWith('UC')).map(x => ({ id: x.id, name: x.title, audience: x.subtitle, thumb: x.thumb }));
    }
    return out;
  });
}

export async function album(id) {
  return cached(`album:${id}`, 60 * 60e3, async () => {
    const d = await call('browse', { browseId: id });
    const h = find(d, 'musicResponsiveHeaderRenderer')[0] || find(d, 'musicDetailHeaderRenderer')[0] || {};
    const artistRun = (h.straplineTextOne?.runs || []).find(r => browseIdOf(r).startsWith('UC'));
    const thumb = img(thumbsOf(h) .length ? thumbsOf(h) : h.thumbnail?.croppedSquareThumbnailRenderer?.thumbnail?.thumbnails, 800);
    const meta = { artist: txt(h.straplineTextOne) || '', artistId: browseIdOf(artistRun), album: txt(h.title), albumId: id, thumb };
    const tracks = find(d, 'musicResponsiveListItemRenderer').map(r => songFromRow(r, meta)).filter(t => t && t.duration)
      .map(t => ({ ...t, thumb, album: meta.album, albumId: id, artist: t.artist || meta.artist, artistId: t.artistId || meta.artistId }));
    return { id, title: txt(h.title), type: txt(h.subtitle), info: txt(h.secondSubtitle), artist: meta.artist, artistId: meta.artistId, thumb, tracks };
  });
}

/** Songs similar to a song (YouTube Music's "radio" for it). */
export async function radio(videoId, limit = 25) {
  return cached(`radio:${videoId}`, 30 * 60e3, async () => {
    const d = await call('next', { videoId, playlistId: `RDAMVM${videoId}`, isAudioOnly: true });
    return find(d, 'playlistPanelVideoRenderer').map(p => {
      const runs = p.longBylineText?.runs || [];
      const parts = txt(p.longBylineText).split(' • ');
      const albumRun = runs.find(r => browseIdOf(r).startsWith('MPRE'));
      return {
        id: p.videoId, title: txt(p.title), artist: parts[0] || '',
        artistId: browseIdOf(runs.find(r => browseIdOf(r).startsWith('UC'))),
        album: albumRun?.text || '', albumId: browseIdOf(albumRun),
        duration: toSec(txt(p.lengthText)), thumb: img(p.thumbnail?.thumbnails, 544) || `https://i.ytimg.com/vi/${p.videoId}/hqdefault.jpg`,
        official: true,
      };
    }).filter(t => t.id && t.id !== videoId && t.duration).slice(0, limit);
  });
}

export async function lyrics(videoId) {
  return cached(`lyrics:${videoId}`, 24 * 3600e3, async () => {
    const d = await call('next', { videoId, isAudioOnly: true });
    const tab = find(d, 'tabRenderer').find(t => t.endpoint?.browseEndpoint?.browseId?.startsWith('MPLY'));
    if (!tab) return { lyrics: null };
    const l = await call('browse', { browseId: tab.endpoint.browseEndpoint.browseId });
    const shelf = find(l, 'musicDescriptionShelfRenderer')[0];
    const text = txt(shelf?.description);
    return text ? { lyrics: text, source: txt(shelf?.footer) } : { lyrics: null };
  });
}
