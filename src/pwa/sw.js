/* Quran Journey — service worker (hand-written, no Workbox: npm could not install it here).
 * Built by tools/vite-pwa.js, which prepends
 *   self.__PRECACHE = [{ url, rev, size, core }]   (paths relative to this file)
 *   self.__SHELL    = 'index.html', or 'play.html' on GitHub Pages, where "/" sends visitors to the landing page
 *   self.__VERSION  = '<hash of that list>'
 *
 * · precache: the app shell, JS/CSS chunks, self-hosted woff2 fonts, story data, UI svgs, all models (+ Draco decoder),
 *   Voice lines and illustrations are listed but not installed: they are kept the first time they are
 *   used, and the page asks for the ones it needs next (backfill: the story ahead in a browser tab,
 *   every story in the child's language in the installed game). Files already cached with the same
 *   revision are kept across versions (an update only downloads what changed).
 * · runtime: Quran API JSON (our /api/quran proxy or api.quran.com) → stale-while-revalidate; recitation mp3s → cache-first with
 *   Range support (a story played once works offline); Google Fonts → cached.
 * · updates: a new version installs in the background and WAITS; the page shows «تحديث جديد
 *   متاح» and sends SKIP_WAITING when the child taps it, then reloads. A running session is
 *   never switched under its feet.
 */
const PRECACHE = self.__PRECACHE || [];
const VERSION = self.__VERSION || 'dev';
const SHELL_FILE = self.__SHELL || 'index.html', GAME_AT_ROOT = SHELL_FILE === 'index.html';
const SHELL = 'qj-shell';                 // one cache; keys carry the revision: <url>?__rev=<rev>
const HI_ASSETS = 'qj-hi-assets';         // runtime cache for lazy High/Ultra textures & _hi.glb props
const API = 'qj-quran-api', AUDIO = 'qj-quran-audio', FONTS = 'qj-fonts', STAMPS = 'qj-quran-stamps';
// Quran Foundation terms: Quran text, translations and recitation audio may be kept at most one week.
// Each stored API reply / mp3 gets a timestamp (kept in STAMPS, since opaque responses can't carry
// headers); older copies are dropped and fetched again.
const MAX_AGE = 7 * 24 * 3600 * 1000;
const isQuranApi = url => url.hostname === 'api.quran.com' || /\/api\/quran\//.test(url.pathname);
const scope = new URL(self.registration.scope);
const abs = u => new URL(u, scope).href;
const keyFor = e => abs(e.url) + (e.url.includes('?') ? '&' : '?') + '__rev=' + e.rev;
const byUrl = new Map(PRECACHE.map(e => [abs(e.url), e]));
if (GAME_AT_ROOT) byUrl.set(scope.href, byUrl.get(abs(SHELL_FILE)));  // "./" is the shell too
// Some hosts redirect (Cloudflare Pages: /index.html → /, /privacy.html → /privacy). A response
// that went through a redirect must never answer a navigation (Chrome fails it with ERR_FAILED),
// so it is rebuilt as a plain response before it is cached or served.
const unredirect = async r => (r && r.redirected)
  ? new Response(await r.blob(), { status: r.status, statusText: r.statusText, headers: r.headers }) : r;
// A file that is gone from the server comes back as the index page with status 200: never keep that
// under the file's name.
const good = (r, e) => r.ok && (/\.html$/.test(e.url) || !/text\/html/i.test(r.headers.get('content-type') || ''));
const AUDIO_HOSTS = /(^|\.)(verses\.quran\.com|audio\.qurancdn\.com|everyayah\.com|quranicaudio\.com|download\.quranicaudio\.com|mirrors\.quranicaudio\.com|cdn\.islamic\.network)$/;

async function precache() {
  const cache = await caches.open(SHELL), have = new Set((await cache.keys()).map(r => r.url));
  const todo = PRECACHE.filter(e => e.core && !have.has(keyFor(e)));   // voices and pictures: when used, or backfill()
  let i = 0; const failed = [];
  const worker = async () => {
    while (i < todo.length) {
      const e = todo[i++];
      try {
        const r = await fetch(abs(e.url), { cache: 'no-cache', credentials: 'same-origin' });
        if (!good(r, e)) throw new Error(r.status);
        await cache.put(keyFor(e), await unredirect(r));
      } catch (err) { failed.push(e); }
    }
  };
  // Keep concurrency modest (2) so initial precache does not starve mobile main-thread I/O.
  await Promise.all(Array.from({ length: 2 }, worker));
  if (failed.length) throw new Error('precache failed: ' + failed.map(e => e.url).join(', '));
}

// Voice lines (and pictures) the page asked for, ONE file at a time, pausing whenever the page reports
// user interaction (`PAUSE_BACKFILL`) so background downloads never compete with taps, dialogue or
// recitation. { lang, stories }: only that language's voices; `stories` = ids, or null for every
// story and the illustrations (the installed game). A newer request replaces the running one.
let job = 0, pausedUntil = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitIfPaused() {
  while (Date.now() < pausedUntil) {
    await sleep(Math.min(pausedUntil - Date.now() + 50, 2500));
  }
}
const voiceFile = url => { const m = /^audio\/(?:(en|ru|de|fr)\/)?([^/]+)\//.exec(url); return m && { lang: m[1] || 'ar', story: m[2] }; };
// The device keeps the voices of the language in use only: the others are dropped.
async function keepVoices({ lang }) {
  const cache = await caches.open(SHELL);
  for (const r of await cache.keys()) { const v = voiceFile(r.url.slice(scope.href.length)); if (v && v.lang !== lang) await cache.delete(r); }
}
// Everything the game needs offline in this language that is not stored yet (urls)
async function missing({ lang }) {
  const have = new Set((await (await caches.open(SHELL)).keys()).map(r => r.url));
  return PRECACHE.filter(e => { const v = voiceFile(e.url); return (!v || v.lang === lang) && !have.has(keyFor(e)); }).map(e => e.url);
}
async function backfill({ lang, stories = [] }) {
  if (!lang) return;
  const my = ++job; await keepVoices({ lang });
  const all = stories === null, only = new Set([...(stories ?? []), 'narrator']);
  const cache = await caches.open(SHELL), have = new Set((await cache.keys()).map(r => r.url));
  const todo = PRECACHE.filter(e => {
    if (e.core || have.has(keyFor(e))) return false;
    const v = voiceFile(e.url);
    return v ? v.lang === lang && (all || only.has(v.story)) : all;
  });
  let failed = 0;
  for (const e of todo) {
    await waitIfPaused();
    if (my !== job) return;
    try {
      const r = await fetch(abs(e.url), { cache: 'no-cache', credentials: 'same-origin' });
      if (!good(r, e)) throw new Error(r.status);
      await cache.put(keyFor(e), await unredirect(r));
    } catch (err) { failed++; /* offline or a hiccup: fetched on demand or on the next BACKFILL */ }
    await sleep(80);
  }
  if (all && todo.length && !failed) for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'BACKFILL_DONE' });
}

// A new version waits for the child to tap «تحديث» — but only when a page is actually running on
// the old one. With no controlled window (first visit, or the old worker failed to open the page)
// there is nothing to interrupt, so it takes over at once.
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    await precache();
    if (!(await self.clients.matchAll({ type: 'window' })).length) await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL), keep = new Set(PRECACHE.map(keyFor));
    for (const r of await cache.keys()) if (!keep.has(r.url)) await cache.delete(r);   // files of old versions
    await caches.delete(HI_ASSETS).catch(() => {});
    await pruneQuran().catch(() => {});
    await self.clients.claim();
    for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'SW_ACTIVE', version: VERSION });
  })());
});
self.addEventListener('message', e => {
  if (e.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (e.data?.type === 'BACKFILL') e.waitUntil(backfill(e.data));
  if (e.data?.type === 'MISSING') e.waitUntil(missing(e.data).then(m => e.ports[0]?.postMessage(m)));
  if (e.data?.type === 'KEEP_VOICES') { job++; e.waitUntil(keepVoices(e.data).then(() => e.ports[0]?.postMessage(true))); }
  if (e.data?.type === 'PAUSE_BACKFILL') pausedUntil = Math.max(pausedUntil, Date.now() + (e.data.ms || 2000));
  if (e.data?.type === 'VERSION') e.source?.postMessage({ type: 'VERSION', version: VERSION, files: PRECACHE.length });
});

// ---- Range requests (media elements ask for byte ranges; Safari insists on 206) -------------
async function ranged(req, res) {
  const range = req.headers.get('range');
  if (!range || !res || res.status !== 200 || res.type === 'opaque') return res;
  const m = /bytes=(\d*)-(\d*)/.exec(range); if (!m) return res;
  const buf = await res.arrayBuffer(), size = buf.byteLength;
  let start = m[1] === '' ? size - +m[2] : +m[1], end = m[1] === '' ? size - 1 : m[2] === '' ? size - 1 : +m[2];
  start = Math.max(0, start); end = Math.min(size - 1, end);
  if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  const h = new Headers(res.headers);
  h.set('Content-Range', `bytes ${start}-${end}/${size}`); h.set('Content-Length', String(end - start + 1));
  return new Response(buf.slice(start, end + 1), { status: 206, statusText: 'Partial Content', headers: h });
}

async function fromShell(req, entry) {
  const cache = await caches.open(SHELL);
  let res = await unredirect(await cache.match(keyFor(entry)));
  if (!res) {                                                  // not cached yet (or evicted): network, then keep it
    try {
      // no-cache: the HTTP cache may still hold the previous recording of a file that kept its name,
      // and it must never be stored under this revision's key
      res = await unredirect(await fetch(abs(entry.url), { cache: 'no-cache', credentials: 'same-origin' }));
      if (good(res, entry)) cache.put(keyFor(entry), res.clone());
      else if (res.ok) return new Response(null, { status: 404 });
    } catch (e) { return Response.error(); }
  }
  if (req.method === 'HEAD') return new Response(null, { status: res.status, headers: res.headers });
  return ranged(req, res);
}

const HI_ASSET_RE = /\/(?:models\/env\/[^/]+_hi\.glb|textures\/(?:v4|env)\/(?:1024|2048)\/[^/]+)$/;
function hiFallbackUrl(clean) {
  if (/\/models\/env\/[^/]+_hi\.glb$/.test(clean)) return clean.replace(/_hi\.glb$/, '.glb');
  return clean.replace(/(\/textures\/(?:v4|env)\/)(?:1024|2048)(\/)/, '$1512$2');
}
async function fromHiAsset(req, clean) {
  const cache = await caches.open(HI_ASSETS);
  const hit = await unredirect(await cache.match(clean));
  if (hit) return req.method === 'HEAD' ? new Response(null, { status: hit.status, headers: hit.headers }) : hit;
  try {
    const net = await unredirect(await fetch(req));
    if (net.ok) {
      cache.put(clean, net.clone()).catch(() => {});
      return net;
    }
  } catch { /* offline: fall back to precached base asset below */ }
  const fb = byUrl.get(hiFallbackUrl(clean));
  if (fb) return fromShell(req, fb);
  return Response.error();
}

async function stamp(url) { (await caches.open(STAMPS)).put(url, new Response(String(Date.now()))); }
async function tooOld(url) {
  const r = await (await caches.open(STAMPS)).match(url);
  return !r || Date.now() - Number(await r.text()) > MAX_AGE;
}
async function forget(cache, url) { await cache.delete(url); await (await caches.open(STAMPS)).delete(url); }
// Drop every Quran copy older than a week (run on activation and now and then on fetches).
async function pruneQuran() {
  for (const name of [API, AUDIO]) {
    const cache = await caches.open(name);
    for (const r of await cache.keys()) if (await tooOld(r.url)) await forget(cache, r.url);
  }
}
let lastPrune = 0;
const maybePrune = () => { if (Date.now() - lastPrune > 3600e3) { lastPrune = Date.now(); pruneQuran().catch(() => {}); } };

async function staleWhileRevalidate(req, name) {
  const cache = await caches.open(name), quran = name === API;
  let hit = await cache.match(req);
  if (hit && quran && await tooOld(req.url)) { await forget(cache, req.url); hit = null; }
  const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') { cache.put(req, r.clone()); if (quran) stamp(req.url); } return r; }).catch(() => null);
  if (hit) { net.catch(() => {}); return hit; }
  return (await net) || Response.error();
}

// Recitation audio: cache-first by URL (no Range in the key). A miss is fetched whole — with
// CORS when the CDN allows it (so ranges can be served from the copy), else as an opaque copy.
async function audio(req) {
  const cache = await caches.open(AUDIO), url = req.url;
  let res = await cache.match(url);
  if (res && await tooOld(url)) { await forget(cache, url); res = null; }
  if (!res) {
    try {
      res = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) return res;
    } catch (e) {
      try { res = await fetch(url, { mode: 'no-cors', credentials: 'omit' }); } catch (e2) { return Response.error(); }
    }
    await cache.put(url, res.clone()); await stamp(url);
  }
  return ranged(req, res);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' && req.method !== 'HEAD') return;
  const url = new URL(req.url);
  if (req.method === 'GET' && isQuranApi(url)) { maybePrune(); e.respondWith(staleWhileRevalidate(req, API)); return; }
  if (url.origin === scope.origin) {
    const clean = url.origin + url.pathname;
    if (req.mode === 'navigate' && clean.startsWith(scope.href)) {
      const shell = byUrl.get(abs(SHELL_FILE)), root = /\/(index\.html)?$/.test(clean);
      if (shell && ((GAME_AT_ROOT && root) || clean === abs('play'))) { e.respondWith(fromShell(req, shell)); return; }
      // the landing page is never cached; offline, "/" still opens the game that is on the device
      if (shell && root) { e.respondWith(fetch(req).catch(() => fromShell(req, shell))); return; }
    }
    const entry = byUrl.get(clean);
    if (entry) { e.respondWith(fromShell(req, entry)); return; }
    if (clean.startsWith(scope.href) && HI_ASSET_RE.test(url.pathname)) { e.respondWith(fromHiAsset(req, clean)); return; }
    if (/\/fonts\/[^/]+\.woff2$/.test(url.pathname)) { e.respondWith(staleWhileRevalidate(req, FONTS)); return; }
    return;                                                    // anything else same-origin: the network as usual
  }
  if (req.method !== 'GET') return;
  if (AUDIO_HOSTS.test(url.hostname)) { e.respondWith(audio(req)); return; }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') { e.respondWith(staleWhileRevalidate(req, FONTS)); return; }
});
