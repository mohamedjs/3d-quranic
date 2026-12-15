// Crash guard for the graphics level. A boot marker is written before the heavy build and removed
// when the loading screen hides; if it is still there on the next start, that boot never finished
// (tab / WebView renderer crashed, context lost), so the saved level steps one down, persisted
// before anything is built. Lite is the floor. A `?q=` URL override is never touched.
import { LEVELS, isMobile } from './quality.js';

const SAVE_KEY = 'quran-journey-v1';
const BOOT_KEY = 'rehla-quality-boot';
const CTX_KEY = 'rehla-ctx-reload';
const stepDown = l => LEVELS[Math.max(0, LEVELS.indexOf(l) - 1)];

function readSave() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) ?? null; } catch { return null; } }

// Persist a lower saved level directly (before the game's in-memory save exists). Returns {from, to} or null.
export function stepDownSaved(level) {
  try {
    if (!LEVELS.includes(level) || level === 'lite') return null;
    const to = stepDown(level), s = readSave() ?? {};
    s.settings = { ...(s.settings ?? {}), quality: to, qualityPicked: true };
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    return { from: level, to };
  } catch { return null; }
}

// Runs once at module load (store.js), before startLevel is read.
export function bootGuard(queryQuality) {
  let stepped = null;
  try {
    const raw = localStorage.getItem(BOOT_KEY);
    localStorage.removeItem(BOOT_KEY);
    if (raw && !queryQuality) {
      const m = JSON.parse(raw), saved = readSave()?.settings?.quality;
      // only a recent marker means a crash/reload loop; an old one is a tab closed while loading
      if (m?.level && m.level === saved && Date.now() - (+m.t || 0) < 180000) stepped = stepDownSaved(m.level);
    }
  } catch { /* ignore */ }
  const level = readSave()?.settings?.quality;
  if (!queryQuality && LEVELS.includes(level) && level !== 'lite') {
    try { localStorage.setItem(BOOT_KEY, JSON.stringify({ level, t: Date.now() })); } catch { /* ignore */ }
  }
  return stepped;
}

export function clearBootMarker() { try { localStorage.removeItem(BOOT_KEY); } catch { /* ignore */ } }

// At most one context-loss reload per 10 s.
export function mayReloadForContext() {
  try {
    const last = +sessionStorage.getItem(CTX_KEY) || 0;
    if (Date.now() - last < 10000) return false;
    sessionStorage.setItem(CTX_KEY, String(Date.now()));
    return true;
  } catch { return false; }
}

// Ultra is for desktops only: on phones and tablets (web, Android and iOS apps) a saved Ultra becomes High,
// persisted before anything is built. Runs once at module load (store.js), before startLevel is read.
export function clampUltraOnMobile(queryQuality) {
  try {
    if (queryQuality || !isMobile()) return;
    const s = readSave();
    if (s?.settings?.quality !== 'ultra') return;
    s.settings.quality = 'high';
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch { /* ignore */ }
}
