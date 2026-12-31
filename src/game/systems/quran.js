// QuranService — the only module that talks to the Quran source (Quran Foundation / Quran.com v4).
// No Quran text or audio is hard-coded anywhere in the game: encounters reference verse
// keys only, and everything shown or played is fetched from here.
//
// First choice: our Cloudflare Pages Function (functions/api/quran), which calls the Quran
// Foundation Content API with the secret kept on the server (same paths and JSON as v4). It is
// same-origin on Cloudflare Pages; GitHub Pages and local dev use the production one.
// Fallback: the old public API (deprecated 2026-12-01, still online), so nothing breaks if
// the function is missing, misconfigured or down.
import { getJson, putJson } from './quranCache.js';

const PAGES = typeof location !== 'undefined' && /(^|\.)3d-quranic\.pages\.dev$/.test(location.hostname);
export const PROXY_API = PAGES ? location.origin + '/api/quran' : 'https://3d-quranic.pages.dev/api/quran';
export const LEGACY_API = 'https://api.quran.com/api/v4';
export const API = PROXY_API;
const AUDIO_CDN = 'https://verses.quran.com/';
export const DEFAULT_RECITER = 9;  // Mohamed Siddiq al-Minshawi — Murattal
export const TRANSLATION_EN = 20;  // Saheeh International
export const TRANSLATION_RU = 45;  // Elmir Kuliev (Russian meaning)
// Meanings asked for only while the game is in that language, so the cached (offline) answers of
// the other languages keep the exact URL they always had.
export const TRANSLATION_LOCAL = { de: 27, fr: 31, uz: 55 };  // Bubenheim & Elyas (German) · Muhammad Hamidullah (French) · Muhammad Sodiq Muhammad Yusuf (Uzbek)
// The Uzbek text comes with typewriter apostrophes: o‘ and g‘ take U+2018, the tutuq sign U+2019.
export const uzApostrophes = t => t.replace(/([ogOG])['`ʻ‘’]/g, '$1‘').replace(/['`]/g, '’');
let quranLang = 'ar';
export const setQuranLang = lang => { quranLang = lang; };
export const TAFSIR_AR = 16;       // Tafsir al-Muyassar
// what is asked of the API, in one place: the game and the offline download (pwa/offline.js) use the same paths
export const quranPath = {
  reciters: () => '/resources/recitations?language=en',
  surah: n => `/chapters/${n}?language=en`,
  verse: (key, reciter, lang) => `/verses/by_key/${key}?words=true&word_fields=text_uthmani&fields=text_uthmani&translations=${TRANSLATION_EN},${TRANSLATION_RU}${TRANSLATION_LOCAL[lang] ? ',' + TRANSLATION_LOCAL[lang] : ''}&audio=${reciter}`,
  tafsir: (key, id = TAFSIR_AR) => `/tafsirs/${id}/by_ayah/${key}`,
};
export const quranUrls = path => [PROXY_API + path, LEGACY_API + path];
export const verseAudio = j => (j.verse.audio?.url ? absolute(j.verse.audio.url) : null);

const cache = new Map();
let proxyDown = false;                       // after one proxy failure this session goes straight to the fallback
async function fetchJson(base, path) {
  const r = await fetch(base + path);
  if (!r.ok) throw new Error(`Quran.com ${r.status} ${r.statusText}: ${path}`);
  if (!/json/i.test(r.headers.get('content-type') || '')) throw new Error(`Quran.com: not JSON: ${path}`);
  return r.json();
}
export function fetchQuran(path) {
  const viaProxy = proxyDown ? Promise.reject(new Error('proxy down'))
    : fetchJson(PROXY_API, path).catch(e => { proxyDown = true; console.warn('[quran] proxy failed, using the old API:', e.message); throw e; });
  return viaProxy.catch(() => fetchJson(LEGACY_API, path)).then(j => { putJson(path, j); return j; });
}
// in the apps a saved answer younger than 7 days is used without any request (quranCache.js)
function get(path) {
  if (!cache.has(path)) {
    cache.set(path, getJson(path).then(saved => saved ?? fetchQuran(path))
      .catch(e => { cache.delete(path); throw e; }));
  }
  return cache.get(path);
}

// API HTML (footnote <sup>, tafsir <span>) → plain text. Never injected as HTML.
const plain = html => {
  const d = new DOMParser().parseFromString(html, 'text/html');
  d.querySelectorAll('sup').forEach(s => s.remove());
  return d.body.textContent.replace(/\s+/g, ' ').trim();
};
const tr = (v, id) => { const t = v.translations?.find(x => x.resource_id === id) ?? (id === TRANSLATION_EN ? v.translations?.[0] : null); return t ? plain(t.text) : ''; };
const absolute = u => /^https?:/.test(u) ? u : u.startsWith('//') ? 'https:' + u : AUDIO_CDN + u;

// Per-verse word timings. Quran.com returns [wordIdx, wordIdx + 1, startMs, endMs] (0-based),
// some reciters [position, startMs, endMs] (1-based), some nothing. Anything unrecognised
// yields [] and the player falls back to highlighting the whole verse.
export function normalizeSegments(segs, nWords) {
  if (!Array.isArray(segs)) return [];
  const out = [];
  for (const s of segs) {
    if (!Array.isArray(s)) continue;
    if (s.length === 4) out.push({ word: s[0], from: s[2], to: s[3] });
    else if (s.length === 3) out.push({ word: s[0] - 1, from: s[1], to: s[2] });
  }
  return out.filter(t => Number.isInteger(t.word) && t.word >= 0 && t.word < nWords && t.to > t.from);
}

export function verseKeys(from, to = from) {
  const [s, a] = from.split(':').map(Number), [s2, b] = to.split(':').map(Number);
  if (s !== s2 || !(a >= 1) || !(b >= a)) throw new Error(`Bad verse range ${from}–${to}`);
  return Array.from({ length: b - a + 1 }, (_, i) => `${s}:${a + i}`);
}

export const QuranService = {
  async getReciters() {
    const j = await get(quranPath.reciters());
    return j.recitations.map(r => ({ id: r.id, name: r.translated_name?.name || r.reciter_name, style: r.style }));
  },
  async getSurah(n) {
    const j = await get(quranPath.surah(n));
    const c = j.chapter;
    return { number: c.id, nameArabic: c.name_arabic, nameSimple: c.name_simple, nameTranslated: c.translated_name?.name, verses: c.verses_count, place: c.revelation_place };
  },
  async getVerse(key, reciter = DEFAULT_RECITER) {
    const localId = TRANSLATION_LOCAL[quranLang], j = await get(quranPath.verse(key, reciter, quranLang));
    const v = j.verse, words = v.words.filter(w => w.char_type_name === 'word').map(w => w.text_uthmani);
    return {
      key: v.verse_key, surah: +key.split(':')[0], verse: v.verse_number, arabicText: v.text_uthmani, words,
      end: v.words.find(w => w.char_type_name === 'end')?.text_uthmani ?? String(v.verse_number),
      translation: tr(v, TRANSLATION_EN), translationRu: tr(v, TRANSLATION_RU), translationLocal: localId ? (quranLang === 'uz' ? uzApostrophes(tr(v, localId)) : tr(v, localId)) : '',
      audioUrl: verseAudio(j),
      timing: normalizeSegments(v.audio?.segments, words.length), reciter,
    };
  },
  getVerses(from, to, reciter) { return Promise.all(verseKeys(from, to).map(k => this.getVerse(k, reciter))); },
  async getVerseAudio(key, reciter) { const v = await this.getVerse(key, reciter); return { url: v.audioUrl, timing: v.timing }; },
  async getChapterAudio(n, reciter = DEFAULT_RECITER) {
    const f = (await get(`/chapter_recitations/${reciter}/${n}?segments=true`)).audio_file;
    return { url: f.audio_url, verseTimings: (f.timestamps || []).map(t => ({ key: t.verse_key, from: t.timestamp_from, to: t.timestamp_to })) };
  },
  async getTafsir(key, id = TAFSIR_AR) {
    const t = (await get(quranPath.tafsir(key, id))).tafsir;
    return { name: t.translated_name?.name || t.resource_name, text: plain(t.text) };
  },
};
