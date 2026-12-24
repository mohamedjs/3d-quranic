// Settings → "download the game": puts everything the stories need on the device for the language
// and reciter in use, and only says so when every piece is really stored:
//   · the voices of that language (the chosen hero's own lines), the hero's model and the illustrations (our own files, from Cloudflare)
//   · the Quran text, word timings, translation / tafsir and the recitation mp3s of every verse used
// `store` is where they are kept: the service worker's caches on the web, the phone's storage in the apps.
import { heroOf } from './voiceFiles.js';
import { quranPath, fetchQuran, verseAudio, quranUrls, verseKeys } from '../game/systems/quran.js';

import { hasAudio, saveAudio, savedJson } from '../game/systems/quranCache.js';
import { missingVoices, voiceBlob, keepVoices as keepOnPhone } from '../game/systems/voiceStore.js';

const API = 'qj-quran-api', AUDIO = 'qj-quran-audio', STAMPS = 'qj-quran-stamps';   // same names as sw.js
const MAX_AGE = 7 * 24 * 3600 * 1000;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ask the service worker something and wait for its answer
function askWorker(msg, ms = 15000) {
  return new Promise((res, rej) => {
    const w = navigator.serviceWorker.controller; if (!w) { rej(new Error('no service worker')); return; }
    const ch = new MessageChannel(), t = setTimeout(() => rej(new Error('service worker: no answer')), ms);
    ch.port1.onmessage = e => { clearTimeout(t); res(e.data); };
    w.postMessage(msg, [ch.port2]);
  });
}
async function youngCopy(cache, url) {
  const r = await (await caches.open(cache)).match(url); if (!r) return null;
  const s = await (await caches.open(STAMPS)).match(url);
  return s && Date.now() - Number(await s.text()) < MAX_AGE ? r : null;
}
const webStore = {
  async open() {
    await navigator.serviceWorker.ready;                                 // responses are only kept once it controls the page
    if (!navigator.serviceWorker.controller) await new Promise(r => { navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }); setTimeout(r, 8000); });
    navigator.storage?.persist?.().catch(() => {});                      // ask the browser not to clear it when space is short
  },
  missingFiles: want => askWorker({ type: 'MISSING', ...want }),         // our own files of this version that are not stored
  saveFile: async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); await r.arrayBuffer(); },
  async json(path) { for (const u of quranUrls(path)) { const r = await youngCopy(API, u); if (r) return r.json(); } return null; },
  saveJson: path => fetchQuran(path),
  hasAudio: async url => !!(await youngCopy(AUDIO, url)),
  // no-cors like the <audio> element: the service worker stores the whole file
  saveAudio: async url => { const r = await fetch(url, { mode: 'no-cors', credentials: 'omit' }); if (r.type !== 'opaque' && !r.ok) throw new Error(`${r.status} ${url}`); await r.arrayBuffer(); },
  // before a language change restarts the game: the other languages' voices leave the device
  keepVoices: want => askWorker({ type: 'KEEP_VOICES', ...want }, 3000),
};
// The apps: pictures are inside. Android carries the boy's Arabic voices and voiceStore.js keeps the others; the iPhone
// app carries every voice (voiceStore.js has nothing to do there). Verses and recitations: quranCache.js (7 days).
const native = typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.();
const nativeStore = {
  open: async () => { navigator.storage?.persist?.().catch(() => {}); },
  missingFiles: want => missingVoices(want),
  saveFile: async f => { if (!(await voiceBlob(f))) throw new Error('not downloaded: ' + f); },
  json: savedJson,
  saveJson: path => fetchQuran(path),
  hasAudio, saveAudio: async url => { await saveAudio(url); },
  keepVoices: want => Promise.race([keepOnPhone(want), new Promise(r => setTimeout(r, 3000))]),
};
const store = native ? nativeStore : webStore;
export const canDownload = webSupported => webSupported || native;
// the voices are already inside the app: the button only brings the verses and recitations
export const verseOnly = ({ lang, hero }) => native && (window.Capacitor.getPlatform() === 'ios' || (lang === 'ar' && heroOf(hero) === 'boy'));

export const offlineKey = ({ lang, reciter, hero }) => `${lang}|${reciter}|${heroOf(hero)}`;
export const keepVoices = want => Promise.resolve().then(() => store.keepVoices({ ...want, hero: heroOf(want.hero) })).catch(e => console.warn('offline:', e.message || e));

// every Quran answer the stories ask for in this language
function quranPaths({ data, lang, reciter }) {
  const keys = new Set(), surahs = new Set();
  for (const e of data.encounters) for (const s of e.steps ?? []) {
    if (s.type !== 'verses') continue;
    for (const k of verseKeys(s.from, s.to ?? s.from)) { keys.add(k); surahs.add(+k.split(':')[0]); }
  }
  return {
    verses: [...keys].map(k => quranPath.verse(k, reciter, lang)),
    others: [quranPath.reciters(), ...[...surahs].map(quranPath.surah), ...(lang === 'ar' ? [...keys].map(k => quranPath.tafsir(k)) : [])],
  };
}

// What is not on the device yet: { files, paths, audio } (audio: only of the verses already stored)
export async function offlineMissing(want) {
  const { verses, others } = quranPaths(want), paths = [], audio = [];
  for (const p of others) if (!(await store.json(p))) paths.push(p);
  for (const p of verses) {
    const j = await store.json(p), url = j && verseAudio(j);
    if (!j) paths.push(p); else if (url && !(await store.hasAudio(url))) audio.push(url);
  }
  const files = await store.missingFiles({ lang: want.lang, hero: heroOf(want.hero) });
  return { files, paths, audio, verses: verses.length, count: files.length + paths.length + audio.length };
}

// Fetches what is missing, a few at a time (gentle on Quran.com), then checks the device again: two
// more tries for whatever is not there. `failed` is what is still missing at the end.
export async function downloadAllStories({ onProgress, ...want }) {
  if (!navigator.onLine) throw new Error('offline');
  await store.open();
  let done = 0, total = 0, left = null;
  const run = async (list, n, job) => {
    let i = 0;
    await Promise.all(Array.from({ length: n }, async () => {
      while (i < list.length) {
        const x = list[i++];
        try { await job(x); done++; } catch (e) { console.warn('offline download:', e.message || e); }
        onProgress?.(Math.min(done, total), total);
      }
    }));
  };
  for (let round = 0; round < 3; round++) {
    left = await offlineMissing(want);
    if (!left.count) break;
    if (round) await sleep(800 * round);
    done = 0; total = left.count + left.paths.length;                    // about one recitation per missing verse
    onProgress?.(0, total);
    await run(left.paths, 3, store.saveJson);
    await sleep(300);                                                    // the worker finishes writing after it answers
    const { audio } = left.paths.length ? await offlineMissing(want) : left;
    total = done + audio.length + left.files.length;
    await run(audio, 2, store.saveAudio);
    await run(left.files, 4, store.saveFile);
    await sleep(300);
  }
  if (left.count) left = await offlineMissing(want);
  return { failed: left.count, left };
}
