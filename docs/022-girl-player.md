# 022 — Girl player character (Blender)

Goal: a girl version of the player that the child can choose instead of the boy.
Output: `public/models/player_girl.glb`, a drop-in replacement for `public/models/player.glb`.

Work in this worktree only: `/var/www/html/old/3d-quranic-girl` (branch `feat/girl-player`).
Blender: `/home/mohamed/.local/bin/blender` (5.x, background mode is fine).

## Read first
- `blender/v4/characters/DESIGN_NOTES_characters.md`
- `docs/art-direction.md`, `docs/001-characters-v3.md`
- `blender/v4/characters/cast.py` (the `player` and `aunt` entries are your reference),
  `garments.py` (`build_galabiya`, `build_hijab`), `head.py`, `body.py`, `rig.py`, `anim.py`, `lib.py`, `preview.py`, `build_all.py`

## What to build
1. In `cast.py` add a new cast key `player_girl` (label "Explorer Girl"). Do NOT add it to `ORDER`
   (so the default full build and the lineup stay as they are). `build_all.py` already accepts any key in `CAST`:
   `blender -b -P blender/v4/characters/build_all.py -- player_girl`.
2. Body: copy the boy's `props` exactly (height 1.25, same head ratio, same proportions), so the skeleton,
   landmarks and camera framing are identical. Only tiny changes allowed (e.g. shoulder_w a hair narrower), and none
   that change bone positions noticeably.
3. Face: same style as the boy (same eye size, warm big eyes, same skin tone family), a bit softer and clearly a girl:
   `lashes=True`, slightly softer jaw/chin, soft blush, a gentle smile. Not a teen and not made-up: a kid of ~8.
4. Outfit, modest and in the game's style (warm earthy palette like the rest of the cast):
   - Simple kids' hijab (`build_hijab`): neat, covers hair and neck, short drape (shorter than the aunt's),
     no bun puff, no asymmetric tail. One soft colour (e.g. a warm rose or teal that fits the palette).
   - Long dress / abaya (`build_galabiya`) down to just above the ankles, long sleeves to the wrist, a light flare.
     It must not clip through the legs in `walk` and `run`: check frames of both clips.
   - Sash and the explorer's shoulder bag like the boy's (`build_shoulder_bag` or whatever the boy uses), so she
     reads as the same "explorer" role.
   - Sandals or slippers like the boy.
   - No hair visible (the hijab covers it), so no `build_boy_hair`.
5. Clips: exactly `['idle', 'walk', 'run', 'talk']`, same `style` as the boy (energy, arm_out, elbow), `robe` as needed
   for the dress. Clip names and bone names in the GLB must match `player.glb` exactly: the game plays them by name.
6. Export with the existing `L.export_glb` (Draco). File: `public/models/player_girl.glb`. Target ≤ 300 KB
   (the boy is ~215 KB).

## Paths
- `lib.py` and `build_all.py` hard-code `ROOT = '/var/www/html/old/3d-quranic/'`. Change both to derive ROOT from the
  script's own location (`Path(__file__).resolve().parents[3]`), so the build writes into this worktree.
  Do not touch the other checkout at `/var/www/html/old/3d-quranic`.
- Do NOT rebuild or overwrite `player.glb` or any other existing GLB.
- Preview renders go to `/mnt/data/renders/girl-player/` (the main disk is small). Don't commit renders into
  `blender/v4/previews/`; if `preview.py` writes there, pass/override the output dir or move the files after.

## Previews (required)
- Front view and side view of the girl at the same camera as the boy's turnaround, plus a side-by-side of boy and girl
  (front) so the style can be compared. PNGs in `/mnt/data/renders/girl-player/`.
- A few frames of `run` and `walk` (side view) to show the dress does not clip.

## Checks before you finish
- Run a small Blender (or node/gltf) check that prints for both GLBs: bone names (must be equal sets), clip names,
  root height (bounding box ~1.25 m), triangles, file size.
- `git diff --stat` should show only `blender/v4/characters/*.py`, this new GLB and nothing else.
- Commit locally on `feat/girl-player` with a clear message. Do not push.

## Report back
Tris, bones, GLB KB, clips, height, the preview file paths, and anything you could not do.
