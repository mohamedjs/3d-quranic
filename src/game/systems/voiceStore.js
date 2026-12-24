// Voices in the Android app. The app carries the boy's Arabic voices (first start is fast, and offline); every
// other language and the girl's lines are not in it (Google Play's size limit): they come from our
// website the first time they are needed and stay on the phone (Cache API; there is no service worker here).
// tools/android-voices.mjs removes from the app exactly the files isRemote() is true for.
import { voiceHeroes, voiceFile, bare, heroOf } from '../../pwa/voiceFiles.js';

const native = () => typeof window !== 'undefined' && window.Capacitor?.getPlatform?.() === 'android' && typeof caches !== 'undefined';
const CACHE = 'rehla-voices', SITE = 'https://3d-quranic.pages.dev/';
// The girl and the newest stories reach the website later than the app: until then their recordings are on the branch
// preview. The website is asked first, so nothing changes in the app the day they are published there.
const PREVIEW = 'https://feat-seven-stories.3d-quranic.pages.dev/';

let list = null;
const voices = () => (list ??= fetch('./audio/manifest.json').then(r => r.json())
  .then(m => ({ heroes: voiceHeroes(m), files: [...new Set(Object.values(m).filter(f => typeof f === 'string' && voiceFile(f)))] }))
  .catch(e => { list = null; throw e; }));
const outside = (heroes, f) => voiceFile(f).lang !== 'ar' || heroes.get(bare(f)) === 'girl';
const wanted = (heroes, f, { lang, hero }) => voiceFile(f).lang === lang && ['both', heroOf(hero)].includes(heroes.get(bare(f)) ?? 'both');

export async function isRemote(file) {
  if (!native()) return false;
  try { return !!voiceFile(file) && outside((await voices()).heroes, file); } catch { return false; }
}

// A file the website does not have comes back as its index page with status 200: only audio counts.
const notOnSite = new Set();          // 'story|girl' or 'story|': the website said no, ask the preview first for the rest of this launch
async function download(file) {
  const group = `${voiceFile(file).story}|${(await voices()).heroes.get(bare(file)) === 'girl' ? 'girl' : ''}`;
  const hosts = notOnSite.has(group) ? [PREVIEW, SITE] : [SITE, PREVIEW];
  for (const host of hosts) {
    try {
      const r = await fetch(host + file);
      if (r.ok && /^audio\//i.test(r.headers.get('content-type') || '')) return r;
      if (host === SITE) notOnSite.add(group);
    } catch { /* offline or a hiccup: the next host */ }
  }
  return null;
}
const inFlight = new Map();
// The recording as a Blob, from the phone or else from the website (then kept); null when neither has it.
export function voiceBlob(file) {
  if (!inFlight.has(file)) inFlight.set(file, (async () => {
    const cache = await caches.open(CACHE).catch(() => null), hit = await cache?.match(SITE + file).catch(() => null);
    if (hit) return hit.blob();
    const r = await download(file); if (!r) return null;
    const blob = await r.blob(); if (!blob.size) return null;
    await cache?.put(SITE + file, new Response(blob, { headers: { 'content-type': 'audio/mpeg' } })).catch(() => {});   // full disk: still played
    return blob;
  })().catch(() => null).finally(() => inFlight.delete(file)));
  return inFlight.get(file);
}

const kept = async () => new Set((await (await caches.open(CACHE)).keys()).map(r => r.url.slice(SITE.length)));
// recordings of this language and hero that are neither in the app nor kept on the phone
export async function missingVoices(want, only = null) {
  if (!native()) return [];
  const { heroes, files } = await voices(), have = await kept();
  return files.filter(f => wanted(heroes, f, want) && outside(heroes, f) && !have.has(f) && (!only || only.includes(voiceFile(f).story)));
}
// another language or hero: the recordings of the one before leave the phone (and those of old versions)
export async function keepVoices(want) {
  if (!native()) return;
  ahead++;
  const { heroes, files } = await voices(), all = new Set(files), cache = await caches.open(CACHE);
  for (const r of await cache.keys()) { const f = r.url.slice(SITE.length); if (!all.has(f) || !wanted(heroes, f, want)) await cache.delete(r); }
}
// the story the child is heading to, one file at a time, so a weak connection leaves no silence in it
let ahead = 0;
export async function fetchAhead({ story, ...want }) {
  if (!native()) return;
  await keepVoices(want);
  const my = ++ahead;
  for (const f of await missingVoices(want, [story, 'narrator'])) {
    if (my !== ahead) return;
    if (!(await voiceBlob(f)) && navigator.onLine === false) return;
  }
}
