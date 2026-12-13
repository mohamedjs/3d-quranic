# 023 — The game never changes graphics quality or resolution by itself

Mohamed's rule: the game starts on **Lite**, and only the player changes quality/resolution, in Settings.
Nothing may change it based on the device, FPS or a guess.

## Remove every automatic change
- `src/game/components/Game.jsx`: the adaptive quality (PerformanceMonitor / `setQuality(LEVELS[i])` step up/down,
  the adaptive `dprScale` factor) and the "fps < 25 in the first seconds → dropToLite + rememberLite" check.
  The renderer's pixel ratio comes only from the chosen preset (a fixed cap per preset is fine), never from a monitor.
- `src/game/systems/store.js`: `autoLevel()` / `guessLevel()` / the `lite` HINT in localStorage / `rememberLite`, and
  `dprScale`. The start level is the saved setting, else `'lite'`.
- `src/game/systems/quality.js`: the device probe that main.jsx runs on the loading screen (line ~127) is no longer
  used to pick a level: remove that call/usage (keep PRESETS untouched).
- Settings (`src/game/ui/ui.js`): remove the "AUTO / تلقائي" option from the quality select. Old saves with
  `quality: 'auto'` load as `'lite'` (`src/game/systems/game.js` loadSave). Keep the other options and labels.
- Do not change the presets themselves, the world, the stories, or anything about the player model / hero choice.

## Checks
- `npx vite build` passes.
- `grep -rn "autoLevel\|rememberLite\|dropToLite\|dprScale\|guessLevel" src` shows nothing left that changes quality.
- In `npx vite --port 5183` with a fresh localStorage: the game starts on Lite, Settings shows Lite, changing to High
  applies High and survives a reload; nothing logs `[quality]` or switches levels by itself.
- Commit only the files you changed on `feat/girl-player`, message "Graphics quality changes only from Settings". No push.
Report the files changed and what you removed.

## Also: preload the chosen hero
`src/game/world/World.jsx` calls `prefetchGlb('models/player.glb')` early. Since the boy/girl choice
(`save.settings.hero` in localStorage key `quran-journey-v1`), prefetch `models/player_girl.glb` when the saved hero
is `'girl'`, else `models/player.glb`. Reuse the same mapping as `src/game/characters/Player.jsx` (export
`HERO_MODEL` and `savedHero` from there or a tiny shared module) so `loadGlbRig` hits the prefetched bytes.
Check in the dev server: with hero=girl saved, the Network panel fetches player_girl.glb once and not player.glb.
