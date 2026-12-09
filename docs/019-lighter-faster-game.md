# 019 — Make the game lighter and faster to load (no rebuild)

Owner: Mohamed. Written 2026-12-09 for the next AI that picks this up.
**This is an optimisation pass, not a rewrite.** Same game, same code structure, same stories. We only change how
heavy the files are and what loads first. Do not refactor gameplay, UI or story data.

## Why
Live stats (Supabase `public.play_events`, Dec 6–8):
- Median time to "ready" (world loaded) ≈ **8 s**. 133 of the first ~935 launches closed **before** the game finished
  loading; about half of those who loaded never started a story.
- Most players are on Android/iPhone opened from Instagram's in-app browser, often on mobile data.
- The Android app (Capacitor) bundles everything; the iPhone app is coming (docs/018). Smaller files = smaller apps.

## What we measured (public/models)
- **Characters** (`player`, `grandma_zainab`, `farmer`, `sheikh`, `trader`, `aunt`, `grandma`): 7.5k–8.8k triangles each,
  already **Draco-compressed**, ~190–220 KB each, 1 skinned mesh, 8–10 materials, 1 texture. → Already light. Leave
  the geometry alone.
- **Environment** `public/models/env/*_hi.glb` (Poly Haven props: trees, grass, boulders, cliff, stool, basket,
  fire pit, flowers): ~10 MB total, largest 1.2 MB. The weight is mostly **textures** (the `_hi` versions), not triangles.
- Audio `public/audio` ≈ 59 MB (voices + recitation) — not needed at start; must stay lazy.
- `src/game/world/loaders.js` already wires `DRACOLoader` and `MeshoptDecoder`.

## The Blender add-on «Muslim Journey Mini Station» (decision: don't use it on our assets)
It has two buttons: "Lower Selected Mesh" (decimate to N triangles, and **subdivides** meshes below a minimum —
that inflates simple meshes) and "Mesh Unifier" (join + boolean self-union + weld + planar dissolve).
- Our characters are skinned and animated: join/boolean/decimate can break the skinning. **Never run it on characters.**
- The environment's weight is textures, which the add-on doesn't touch. Little gain, real risk. Skip it.

## Tasks, in order (measure before and after each)

### 0. Baseline
- Record: `du -sh dist`, size of every file the first screen downloads (DevTools Network, "Fast 4G", cache off,
  mobile viewport), time to the `ready` event, and FPS on Lite and normal on a mid Android phone (or Chrome
  throttling). Write the numbers in `docs/019-results.md`.

### 1. Compress environment textures (biggest win)
- Inspect each `env/*_hi.glb` (`npx @gltf-transform/cli inspect file.glb`): texture sizes and formats.
- Resize textures to what a phone screen needs (usually 1024 or 512 px; small props 256–512), then convert to
  **KTX2 (UASTC for normal maps, ETC1S for colour)** with gltf-transform; keep Draco or switch geometry to meshopt.
  Example: `npx @gltf-transform/cli optimize in.glb out.glb --texture-compress ktx2 --texture-size 1024`.
- Add `KTX2Loader` (with `three/addons/libs/basis/` transcoder copied to `public/basis/`) in `loaders.js`,
  `detectSupport(renderer)` once.
- Keep the old files until the new ones are checked in the game side by side (same look in daylight and at
  night/fire scenes). Keep file names or update every reference.

### 2. Load less at start
- First screen needs only: the village ground/houses near spawn, the player, Grandma Zainab + Grandpa Salim (first
  story), and the UI. Everything else (other characters, far props, other stories' audio, scene images) loads in the
  background **after** `ready`, or when the player gets close to it / opens that story.
- Voices and recitation: load per story when the story starts (check this is already true; the commit
  "load later stories' voices in the background" did part of it).
- Show a real progress bar during load (bytes, not a spinner) so people wait instead of closing.

### 3. Weak phones
- Lite mode (already default): cap devicePixelRatio at 1–1.25 on phones, shadows off or one small shadow map,
  fewer grass/flower instances, no post-processing. Make sure Lite turns on automatically when FPS stays low.
- Use `InstancedMesh` for repeated props (grass, flowers, rocks) if they're separate meshes now (fewer draw calls).

### 4. Ship it
- `npm run build`, compare with the baseline, play all of story 1 on a phone (sound, voices in sync, quiz).
- Website: deploy as usual (Cloudflare Pages). Android: `npx cap sync android`, bump `versionCode`/`versionName` in
  `android/app/build.gradle`, build the AAB, upload with `tools/play-upload.py` (the Android app is stale: its bundled
  game is from 2026-10-14). iPhone: follows docs/018.

## Rules
- Work on a branch. Commit/push only with Mohamed's OK. Don't touch the uncommitted audio/manifest changes in the
  main checkout.
- No visual downgrade that a parent would notice on a phone: compare screenshots before/after for each changed model.
- Log the work in Mohamed's Notion Tasks database.

## Done means
Time to `ready` on Fast 4G mobile clearly lower than the baseline (target: under 4 s), first-screen download
smaller (target: under 10 MB), same look, story 1 plays fine, numbers written in `docs/019-results.md`.
