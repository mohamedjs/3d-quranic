// Shared state between React components and the imperative game systems.
// Quality starts on Lite and only changes when the player picks another level in Settings.
import { create } from 'zustand';
import { PRESETS } from './quality.js';

// Optional URL override (`?q=lite|low|medium|high|ultra`) for QA/tier captures so the
// world builds once at the requested tier without localStorage overwriting it on boot.
export const queryQuality = (() => {
  try {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('q') : null;
    return PRESETS[q] ? q : null;
  } catch { return null; }
})();

// Start from the saved choice (same key as systems/game.js), else Lite.
const savedQuality = (() => {
  try {
    const q = JSON.parse(localStorage.getItem('quran-journey-v1'))?.settings?.quality;
    return PRESETS[q] ? q : null;
  } catch { return null; }
})();
const startLevel = queryQuality ?? savedQuality ?? 'lite';

export const useGame = create(set => ({
  mode: 'loading',             // loading | title | explore | dialogue | quran | panel
  qualitySetting: startLevel,  // lite | low | medium | high | ultra
  quality: startLevel,
  detail: startLevel,
  focus: null,                 // THREE.Vector3 the DoF focuses on during dialogue
  warm: false,                 // shaders compiled (in parallel, off the main thread): nothing is drawn before that
  revealed: false,             // loading screen gone (title visible): the plants load after this
  setMode: mode => set({ mode }),
  setQualitySetting: s => set(st => {
    const level = PRESETS[s] ? s : 'lite';
    if (queryQuality || level === st.qualitySetting) return {};
    return { qualitySetting: level, quality: level, detail: level };
  }),
}));
export const usePreset = () => useGame(s => PRESETS[s.quality]);
export const useDetail = () => useGame(s => PRESETS[s.detail]);
