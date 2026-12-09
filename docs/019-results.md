# 019 — Results: lighter, faster first load (2026-12-09)

Branch `android`. Plan: `docs/019-lighter-faster-game.md`. Same game, same look; only what loads first and how the
env models are encoded changed.

## How it was measured
`tools/measure-load.mjs` (new): production build (`vite preview`), headless Chromium on the RTX 2050, emulated phone
(Pixel 7 UA, 412x915, DPR 2.6, touch), **DevTools "Fast 4G"** (9 Mbps down, 165 ms RTT), new browser profile per run
(empty cache = a first visit). "Ready" = the loading screen closes (the same moment as the telemetry `ready` event).
Bytes = bytes received until ready. Median of 5–7 runs. "4x CPU" adds Chrome CPU throttling (closer to a mid phone).
A first visit always starts on **Lite** (store.js), so Lite is what new players get.

| | before | after |
|---|---|---|
| Ready, Fast 4G | **4.93 s** | **4.33 s** (−0.6 s, −12 %) |
| Ready, Fast 4G + 4x CPU | **5.66 s** | **5.28 s** (−0.4 s) |
| Downloaded before ready | **3.33 MB** (120 files) | **2.87 MB** (107 files) |
| `models/env/` on disk | 10.04 MB | 9.70 MB |
| `dist/` | 159.2 MB | 158.8 MB (audio is 90 MB of it) |

Target was < 4 s and < 10 MB. **Under 10 MB: yes (2.9 MB). Under 4 s: not yet (4.3 s).** What is left is the link
itself (~2.9 MB at 9 Mbps ≈ 2.6 s, plus ~1.1 s before the first model request) and, on a slow CPU, ~1.9 s of building the
world, compiling shaders and the "smooth frames" warm-up.

## What changed
1. **Env models re-encoded** (`public/models/env/*.glb`, 66 of 92 files, characters untouched): same Draco
   quantization as the Blender export (position 14, normal 10, uv 12 bits), better encoder settings
   (`gltf-transform draco`). Houses −33 %, river bridge −45 %. Same meshes, names, materials, index counts; only
   duplicate vertices merged. Screenshots before/after (Lite phone and High desktop, title + 3 places): the only
   differences are animated things (coins, arrows, wind, toast). Files that would not shrink were left as they were.
2. **Game code preloaded**: `<link rel="modulepreload">` for the game chunk (vite.config.js), so it downloads next to
   three/react instead of after the quality check (−0.15 s).
3. **What the world waits for goes first**: the world's own models, data and environment start at once; the title
   painting, foliage atlas, building/ground/water/sky textures and the player model now start the moment the core
   models are in, and download while the world is built and its shaders compile (before, the title painting and
   building textures competed with the models, and the ground/water/sky/player only started after the village was
   built, leaving the line idle ~0.7 s). Each goes through its own cached loader, so nothing is fetched twice.
4. **Real progress bar** on the loading screen: fills with the bytes of the world's models (to 85 %), then the
   warm-up. Right-to-left in Arabic.

## Checked
- Story 1 (People of the Elephant) on the new build: 54 dialogue lines, quiz answered, Surat al-Fil recitation opens,
  all voice files load (29 audio responses, none failed), no page errors.
- Same look: before/after screenshots (see 1.). The desktop run really was High (`?q=high`: store quality `high`, the 7
  re-encoded `_hi.glb` props loaded).
- Android 2.1.0 (versionCode 2) was built from this branch before the commits, so its statistics rows carry
  `app_version = 2.0.0+a756ff4` (same tag as the live site). package.json is now 2.1.0, so later builds tag correctly.

## Not done, and why
- **KTX2 textures**: the plan assumed the weight was in `env/*_hi.glb`. Measured, those files are only loaded on
  High/Ultra (desktop), never on a first visit; on Lite the textures are 512 px WebP (~0.6 MB total). KTX2/UASTC would
  make these *bigger* to download. Worth it only for High/Ultra GPU memory, not for load time.
- **Moving story props out of the first load** (boulder, fire pit, bench… ~0.35 MB, would give ≈ −0.3 s): they are
  part of the village placements (collisions, camera blockers), so taking them out risks walking through things.
  Needs a careful pass.
- **Lite / weak phones** (plan step 3): already in place — Lite is the default for every first visit (DPR ≤ 1, static
  shadow, no post-processing, fewer grass, 30 fps cap), and the game drops to Lite by itself when frames are slow.
- **Website deploy**: not done; needs Mohamed's OK (merge to main → Cloudflare Pages).
