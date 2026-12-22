// Shared state between React components and the imperative game systems.
// Quality starts on Lite and only changes when the player picks another level in Settings.
import { create } from 'zustand';
import { PRESETS } from './quality.js';
import { bootGuard, clampUltraOnMobile } from './qualityGuard.js';

// Optional URL override (`?q=lite|low|medium|high|ultra`) for QA/tier captures so the
// world builds once at the requested tier without localStorage overwriting it on boot.
export const queryQuality = (() => {
  try {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('q') : null;
    return PRESETS[q] ? q : null;
  } catch { return null; }
})();

// Start from the saved choice (same key as systems/game.js), else Lite. The boot guard runs first: a previous
// boot that never reached «ready» steps the saved level one down before it is read (see qualityGuard.js).
clampUltraOnMobile(queryQuality);
export const qualityStepped = bootGuard(queryQuality);
const savedData = (() => {
  try {
    return JSON.parse(localStorage.getItem('quran-journey-v1')) ?? null;
  } catch { return null; }
})();
const savedSettings = savedData?.settings ?? null;
export const savedInitialPos = Array.isArray(savedData?.pos) && savedData.pos.length >= 2 ? savedData.pos : null;
const savedQuality = PRESETS[savedSettings?.quality] ? savedSettings.quality : null;
const startLevel = queryQuality ?? savedQuality ?? 'lite';
const initialPicked = Boolean(queryQuality || (savedQuality && savedQuality !== 'lite') || savedSettings?.qualityPicked);

export const QUALITY_RELOAD_KEY = 'rehla-quality-reload';
export const QUALITY_RELOAD_MODE_KEY = 'rehla-quality-reload-mode';
export const QUALITY_RELOAD_WHY_KEY = 'rehla-quality-reload-why';   // 'lang': the language changed, not the graphics (index.html picks the text)

export const qualityReloadState = (() => {
  try {
    const active = typeof sessionStorage !== 'undefined' && sessionStorage.getItem(QUALITY_RELOAD_KEY) === '1';
    const fromTitle = active && sessionStorage.getItem(QUALITY_RELOAD_MODE_KEY) === 'title';
    return { active, fromTitle };
  } catch { return { active: false, fromTitle: false }; }
})();

export function clearQualityReloadFlag() {
  try {
    sessionStorage.removeItem(QUALITY_RELOAD_KEY);
    sessionStorage.removeItem(QUALITY_RELOAD_MODE_KEY);
    sessionStorage.removeItem(QUALITY_RELOAD_WHY_KEY);
  } catch { /* ignore */ }
}

export const useGame = create(set => ({
  mode: 'loading',             // loading | title | explore | dialogue | quran | panel
  qualitySetting: startLevel,  // lite | low | medium | high | ultra
  quality: startLevel,
  detail: startLevel,
  qualityPicked: initialPicked,
  focus: null,                 // THREE.Vector3 the DoF focuses on during dialogue
  warm: false,                 // shaders compiled (in parallel, off the main thread): nothing is drawn before that
  revealed: false,             // loading screen gone (title visible): the plants load after this
  setMode: mode => set({ mode }),
  // Quality changes never rebuild live — they persist and reload cleanly. Keep quality/detail fixed for this session.
  setQualitySetting: s => set(st => {
    const level = PRESETS[s] ? s : 'lite';
    if (queryQuality || level === st.qualitySetting) return {};
    return { qualitySetting: level };
  }),
}));
export const usePreset = () => useGame(s => PRESETS[s.quality]);
export const useDetail = () => useGame(s => PRESETS[s.detail]);
