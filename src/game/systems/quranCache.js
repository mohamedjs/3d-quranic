// A 7-day copy of everything that comes from Quran Foundation, kept on the phone (Android / iPhone apps
// only): the API answers (verse text, word timings, translations, tafsir, surah info, reciters) and the
// recitation mp3s. While a copy is younger than 7 days it is used as is — no request at all, offline too.
// After 7 days it is deleted and fetched again the next time it is needed.
// On the web every function does nothing: the service worker keeps those responses there.
// Stored in IndexedDB, not localStorage, so it can never fill the space the game's save lives in.
// Any failure (private mode, full disk, the system clearing WebView data) just means a normal request.

export const TTL = 7 * 24 * 60 * 60 * 1000;
const DB = 'qj-quran-cache', JSON_STORE = 'json', AUDIO_STORE = 'audio';
// same test as pwa.js isNativeApp (not imported: pwa.js imports quran.js, which imports this file)
const on = () => typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.() && typeof indexedDB !== 'undefined';

let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { for (const s of [JSON_STORE, AUDIO_STORE]) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }).then(d => { prune(d); return d; }).catch(e => { dbp = null; throw e; });
  return dbp;
}
// a stuck IndexedDB (a known WebKit hiccup) must never hold up a verse: after 1.5 s we go to the network
const capped = p => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('cache timeout')), 1500))]);
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const fresh = rec => !!rec && typeof rec.t === 'number' && Date.now() - rec.t < TTL && rec.t <= Date.now() + 60e3;

// once per launch: delete every copy older than 7 days
function prune(d) {
  for (const s of [JSON_STORE, AUDIO_STORE]) {
    try {
      const c = d.transaction(s, 'readwrite').objectStore(s).openCursor();
      c.onsuccess = () => { const cur = c.result; if (!cur) return; if (!fresh(cur.value)) cur.delete(); cur.continue(); };
    } catch { /* ignore */ }
  }
}
async function read(store, key) {
  const d = await db();
  const rec = await req(d.transaction(store).objectStore(store).get(key));
  if (fresh(rec)) return rec;
  if (rec) d.transaction(store, 'readwrite').objectStore(store).delete(key);
  return null;
}
async function write(store, key, value) {
  const d = await db();
  await req(d.transaction(store, 'readwrite').objectStore(store).put({ t: Date.now(), ...value }, key));
}

// ---- API answers ----------------------------------------------------------------------------
export async function getJson(path) {
  if (!on()) return null;
  try { return (await capped(read(JSON_STORE, path)))?.data ?? null; } catch { return null; }
}
export function putJson(path, data) {
  if (!on()) return;
  write(JSON_STORE, path, { data }).catch(() => {});
}

// ---- recitation mp3s ------------------------------------------------------------------------
// audioSrc(url) → what to give the <audio>: a blob: URL of the saved file when there is a fresh
// copy, otherwise the original URL (and the file is saved in the background for next time).
const urls = new Map();       // url → blob: URL made this launch (made once, kept while the app runs)
const saving = new Map();     // url → promise of a save in progress
export async function audioSrc(url) {
  if (!on() || !url || !/^https:/.test(url)) return url;
  if (urls.has(url)) return urls.get(url);
  try {
    const rec = await capped(read(AUDIO_STORE, url));
    if (rec?.blob instanceof Blob && rec.blob.size > 0) {
      const u = URL.createObjectURL(rec.blob); urls.set(url, u); return u;
    }
  } catch { /* fall through to the network */ }
  saveAudio(url);
  return url;
}
export function saveAudio(url) {
  if (!on() || !url || urls.has(url) || saving.has(url)) return saving.get(url);
  const p = fetch(url).then(r => {
    if (!r.ok || !/audio|octet-stream/i.test(r.headers.get('content-type') || '')) throw new Error('not audio');
    return r.blob();
  }).then(blob => blob.size > 0 && write(AUDIO_STORE, url, { blob }))
    .catch(() => {}).finally(() => saving.delete(url));
  saving.set(url, p);
  return p;
}
// for the download button (pwa/offline.js): is a fresh copy here? · save it, and say if that failed
export async function hasAudio(url) {
  if (!on()) return false;
  try { return (await read(AUDIO_STORE, url))?.blob?.size > 0; } catch { return false; }
}
export async function savedJson(path) {   // not capped: a slow read must not look like a missing answer
  if (!on()) return null;
  try { return (await read(JSON_STORE, path))?.data ?? null; } catch { return null; }
}
