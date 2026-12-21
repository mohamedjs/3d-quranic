# 053 — Faster first load and first story (web, Android, iOS)
Status: Implemented     Builds on: docs/019, docs/041

## 1. Goal
Phones on a weak connection wait too long for the title and may get silent gaps in the first story. Measured on the
live site (5 days, phones): p75 to `ready` = 11.2 s Android web, 9.5 s iOS web. Cut what is downloaded before the title,
stop the 44 MB + 133 MB background download from competing with play, and have voices ready before they are spoken.
No visual change, no gameplay change, no new packages. Plain JS, match the surrounding style and comment density.

Work ONLY in this worktree (/var/www/html/old/3d-quranic-speed, branch perf/first-story-speed; node_modules is a real
install). Do not push, merge, deploy, or touch any other checkout, Supabase or Cloudflare. No heavy output on the main disk.

## 2. Changes

### A. One download + one parse per character — `src/game/characters/glbRig.js`
Today `loadGlbRig(url)` sends HEAD + GET and parses/merges again for EVERY NPC (grandma.glb: 6× in the first 20 s).
- Keep the signature `loadGlbRig(url, targetHeight)` and its contract: returns null when the file is absent (404 or an
  HTML fallback page), throws when a present file is broken.
- Module-level `Map` keyed `url|shading` → Promise of a prepared template `{ scene, animations }`. Fetch with
  `fetchRetry` (GET only, check `ok` and content-type on that response), then `gltfLoader().parseAsync(buffer, '')`,
  then `assembleCharacterMeshes(scene, shading)` once on the template. A rejected or null result is removed from the Map.
- Each rig gets `SkeletonUtils.clone(template.scene)` (`three/addons/utils/SkeletonUtils.js`): own skeleton, shared
  geometry and materials. Call `registerCharacterMesh` for each CLONE's skinned meshes, not the template's (read
  characterMaterial.js to see what registering does and keep it correct for clones).
- Compute the bounding box / scale so sizes equal today's. Grep for any code that disposes or mutates a rig's geometry
  or material: a shared one must not be broken for the other clones. Each NPC must still animate and talk independently.

### B. Plants download after the title — `src/game/world/World.jsx`
**Already true on main (`revealed` gate): no change was needed.** Original note:
`<LateVegetation/>` (and so `loadAllEnvModels()`) must not start until the store's `revealed` is true, except in the
`eagerVeg` quality-reload path, which stays exactly as it is. Player model, title and shader compile then have the
connection to themselves. Plants still compile hidden and then appear.

### C. Fewer round trips at start — `tools/vite-pwa.js` (index.html transform at build)
Add to the built index.html `<head>`: `modulepreload` for the lazy Game chunk (hashed name from the bundle; and its static
imports that are not already listed), and `<link rel="preload" as="fetch" crossorigin>` for `data/encounters.json`,
`draco/draco_wasm_wrapper.js`, `draco/draco_decoder.wasm`. Relative URLs (base './'). Confirm in Chrome that each is
fetched ONCE (no double download, no "preloaded but not used" warning); drop any preload that fails that check.
Also `hessian_230_diff.webp` is downloaded twice (buildingMaterial.js and characterMaterial.js arrays): share the
in-flight/decoded image by URL in `loaders.js` `decodeImage`. Careful: `img.close()` is called after use, so cache the
Blob promise, not the bitmap, and drop the entry when no longer needed.

### D. Service worker downloads only what this child needs — `src/pwa/sw.js`, `src/pwa/pwa.js`, `tools/vite-pwa.js`
- `precache()` at install fetches ONLY `core` entries. Everything else stays listed in __PRECACHE, so `fromShell` still
  caches it the first time it is used. Files already cached by an older version stay (do not change the `keep` logic).
- `BACKFILL` message becomes `{ type:'BACKFILL', lang, stories }`. The worker backfills non-core entries only for that
  language (`audio/en|ru|de|fr/…`; anything else under `audio/` is Arabic) plus illustrations; `stories` = array of
  story ids to limit to (plus `narrator`), or null for all stories. No message / no lang → no backfill. Remove the
  automatic `backfill()` in `activate`. A new message replaces the running job. Keep the one-at-a-time + pause behaviour.
- Page side: in a normal browser tab send only the current target story (no illustrations beyond that story if they can
  be mapped simply; otherwise none). In an installed PWA (`isStandalone()`) send `stories: null` with the current game
  language, so an installed game still becomes playable offline. Send again when the language or target story changes.
- `downloadAllStories` (Settings button): download local voice files of the CURRENT language only.
- `EARLY_STORIES`/`late` lose their purpose: remove the dead code and the report fields; keep precache-report.json with
  `files`, `bytes`, `coreBytes`.
- The `offlineReady` toast claims the whole game is cached: that is no longer true in a browser tab. Show it only when
  standalone and the backfill finished (worker posts `BACKFILL_DONE`); check that the install popup, which waits for
  `pwa.ready`, still appears.

### E. Voices ready before they are spoken — `src/game/systems/audio.js`, `story.js`, `game.js`
- `Voice.prefetch(items)`, items `[{ text, who }]`: resolves the manifest file like `recorded()`, fetches it (max 2 at a
  time, low priority) and keeps the Blob in a small LRU (max 12). `Voice.speak` plays from an object URL when the blob is
  there, else the plain URL as today. Revoke each object URL after the clip settles. Must work on iOS Safari and in the
  Capacitor WebView. Failures are silent (speak falls back to the URL); prefetch never triggers the "voice unavailable"
  notice. No prefetch when the voice is disabled.
- `story.js`: a method that returns the ordered voice lines of an encounter, built with the SAME `t()` and `voiceOf`
  logic used when speaking (another open branch, feat/girl-player, changes those functions: do not duplicate them).
- When a story becomes the current target (also while it is still coin-gated): load the manifest and prefetch its first
  6 lines. During the dialogue, at each line prefetch the next 3. For a choice, prefetch the first option and its replies.

### F. Longer cache — `public/_headers`
`/textures/*`, `/draco/*`, `/fonts/*`, `/ui/*`, `/icons/*`: `public, max-age=604800, stale-while-revalidate=2592000`.
`/data/*` keeps revalidation (must match the code version). `/models|audio|illustrations` : add
`stale-while-revalidate=604800` to the current value. `/precache-report.json`: no-cache.

### G. Statistics — `src/telemetry.js`
- Native apps run on host `localhost`, so they are wrongly treated as local dev and never send. `local` must be false when
  `window.Capacitor?.isNativePlatform?.()`.
- platform: `${window.Capacitor.getPlatform()}-app` for native. The table's check allows only web/pwa/android-app: add
  `supabase/migrations/20261222000000_play_events_ios_app.sql` allowing `ios-app` too. DO NOT run it.
- Send nothing from preview hosts (`*.3d-quranic.pages.dev`), only the bare production host, so tests don't skew stats.

## 3. Checks (paste real output in the report)
1. `npm run build` passes; print the precache-report numbers.
2. `npx vite preview` on a free port + headless Chrome (playwright-core in
   /var/www/html/old/3d-quranic/tools/voice_studio/node_modules, executable /opt/google/chrome/chrome, 412×915 mobile):
   start a new game (#btn-new → #difficulty button.easy); no page errors; each character GLB requested once; no plant GLB
   requested before `#loading` gets class `gone`; ≥2 NPCs that share grandma.glb both visible and animating.
3. Play story 1 (people-of-the-elephant) through at least 6 lines (see window.__game: startEncounter / coins / npcs);
   lines after the first play from a blob: URL; speakers and text match; nothing overlaps.
4. Service worker: fresh profile → only core entries cached, then only Arabic files of the target story; second load with
   the network off reaches the title.
5. Keep each script under about a minute; stop every server/browser you started. Screenshots go in
   /mnt/data/renders/perf-1222/after/ (check `mountpoint -q /mnt/data` first).

Commit locally in small commits (one per section), message ends with
`Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Do not commit package-lock changes or dist.
Report what you could not verify.
