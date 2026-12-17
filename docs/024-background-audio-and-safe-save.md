# 024 — Silence in the background, and a save that survives updates

Status: Implemented (by Claude; simpler than §8 for the AudioContext: suspend/resume are never awaited)     Builds on: docs/018-ios-app-store.md (if present), src/main.jsx (Capacitor block)

## 1. Goal
1. When the player leaves the game (home button, another app, screen lock, another browser tab) ALL sound stops at once:
   ambience, character voices, recitation. When they come back, what was playing continues from the same place.
2. Progress never disappears after an app update. It lives in `localStorage['quran-journey-v1']`. An update keeps that,
   but the OS may evict WebView storage (Capacitor docs warn about iOS), so the native apps also keep a copy in native
   storage and restore it when localStorage is empty.

## 2. Packages
`npm i @capacitor/preferences@^8` (nothing else). Keep package-lock.json in step.

## 3. Structure
- NEW `src/game/systems/appAway.js`
- NEW `src/game/systems/saveBackup.js`
- EDIT `src/main.jsx`, `src/game/systems/audio.js`, `src/game/systems/recitation.js`, `src/game/systems/game.js`
- EDIT `package.json`, `package-lock.json`
- NEW `tools/test-background.mjs`
Nothing else. No change under docs/, android/ or ios/.

## 4–5. Responsibilities and layering
- `appAway.js`: the only place that knows whether the app is in the background. Imports nothing from the game.
- `saveBackup.js`: the only place that talks to @capacitor/preferences. May import `isNativeApp` from `src/pwa/pwa.js`.
- audio.js / recitation.js / game.js subscribe to appAway; appAway never imports them.

## 6. Conventions
Match the repo: plain ES modules, 2 spaces, single quotes, short "why" comments in plain English, small diffs.

## 8. Functions
### appAway.js
- State: `away = document.hidden || nativePaused`. `export const isAway = () => away`.
- `export function onAway(fn)`: fn(true) on leaving, fn(false) on returning, only on a real change; returns unsubscribe.
  One listener throwing must not stop the others.
- `export function whenBack()`: resolves immediately when not away, else on return.
- Listen to `visibilitychange`; on native (`window.Capacitor?.isNativePlatform?.()`) also dynamic-import `@capacitor/app`
  and listen to `pause` (nativePaused = true) and `resume` (false). Import failure is ignored.

### audio.js — ambience (`Sound`)
- On away: `ctx.suspend()`. On return: `ctx.resume()` when state is not 'running' (iOS may report 'interrupted'). If it is
  still not running, retry on the next `pointerdown` (once).
- If the context is created, or `start()` is called, while away, it must end up suspended.
- suspend/resume are async: after a fast leave/return the final state must match `isAway()`.
- `chirp()` and `step()` return early unless `ctx.state === 'running'`: timers keep running in the background, and notes
  scheduled on a frozen clock would all sound at once on return.
### audio.js — character voice (`Voice`)
- On away while a clip is playing: pause WITHOUT ending the line (the `pause` listener in `clip()` must ignore this
  pause). On return: `play()` the same element so the line continues from the same position.
- If a line is requested while away: `await whenBack()` before `play()`, then re-check `my === token`.
- `cancel()` while held must settle the pending `clip()` promise as `{ ok:false, cancelled:true }`. An already paused
  element fires no `pause` event, so settle it explicitly. No promise may hang; a cancelled line must not play on return.
- If play() on return is rejected, settle the same way the existing play() catch does.
### recitation.js
- On away: if the recitation is playing, pause it and remember that. On return, play again only if WE paused it; if the
  child had paused it by hand it stays paused. `primeAudio`'s silent clip must not be resumed.
- The 450 ms "next verse" and any `playVerse` that fires while away must wait for `whenBack()`, then check `done` and that
  no newer playVerse/replay started meanwhile. Being in the background must never show the error/"tap to play" message.
- Unsubscribe in `finish()`.
### saveBackup.js (native only; every function is a safe no-op on the web)
- `restoreSave()`: if `localStorage['quran-journey-v1']` is missing or is not valid JSON holding an object, and Preferences
  has a valid copy under the same key, write it back. Never overwrite a valid local save. Never rejects; gives up after
  1500 ms so a stuck plugin cannot block boot, and a late answer must then write nothing.
- `backupSave()`: copy the current localStorage string to Preferences if it changed since the last copy and is valid.
  Never writes an empty value.
- `clearBackup()`: remove the copy; never rejects; also capped at 1500 ms.
### main.jsx
- `await`-free: `restoreSave().then(() => import('./game/components/Game.jsx'))…` keeping the existing catch. The web path
  must not get slower: on the web restoreSave resolves at once and loads no Capacitor code.
### game.js
- Move the body of the `pagehide` listener into `saveNow()`. Call it on `pagehide` and on away, then `backupSave()`.
- Also `backupSave()` at most every 15 s, from the place that already saves the position every 4 s.
- Settings → reset (removes SAVE_KEY and reloads): `clearBackup()` first, then reload, otherwise the old save comes back.
  saveNow must not re-create the save during that reload.

## 9. Tasks
1. appAway.js  2. audio.js  3. recitation.js  4. saveBackup.js + main.jsx + game.js  5. test script

## 10. Acceptance checks
- `npm ci && npm run build` passes.
- `node tools/test-background.mjs` against `vite preview` on port 5193, playwright-core taken from
  `/var/www/html/old/3d-quranic/video/package.json` through createRequire, Chromium from ~/.cache/ms-playwright, args
  `--use-gl=angle --use-angle=gl --ignore-gpu-blocklist --autoplay-policy=no-user-gesture-required --mute-audio`.
  Fake leaving by overriding `document.hidden`/`visibilityState` and dispatching `visibilitychange`. It prints PASS/FAIL
  and exits 1 on any FAIL, and covers:
  a. ambience: context 'running' → away 'suspended' → back 'running'; 5 quick leave/return toggles end 'running'
  b. a voice line: paused while away, currentTime frozen for 2 s, continues on return, promise resolves true at the end
  c. voice cancelled while away: promise settles, nothing plays on return
  d. voice requested while away: silent until return, then plays
  e. recitation: pauses and resumes; a hand-paused one stays paused; a verse ending just before leaving does not start the
     next verse until return, and no error message shows
  f. position is saved in localStorage immediately on leaving
  g. backup logic with a mocked Capacitor Preferences: restore when missing, restore when corrupt, never overwrite a valid
     save, reset clears it, a hanging plugin does not block boot beyond ~1.5 s
  Use real hooks (`window.__game`, `window.__recitation`, wrapping AudioContext before load). No test-only code in src.
- Save heavy output under /mnt/data/renders, not /tmp. Close the browser and the preview server at the end.

## 11. Out of scope
No commit, push, deploy, upload or version change. Never open, print or copy any *.jks, keystore.properties, .env or
service-account file. Do not touch other worktrees. Do not change the story data, UI or graphics.

## 12. Decisions
(none yet)
