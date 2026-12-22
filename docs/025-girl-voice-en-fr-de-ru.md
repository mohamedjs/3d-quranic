# 025 — The girl hero in English, French, German (and Russian)

Arabic is done (docs/024-girl-voice.md). Do the same for the other languages, in this order: **en → fr → de → ru**.
When `save.settings.hero === 'girl'`:
1. Her own lines play in **her own girl voice** (speaker `player-girl`, Gemini voice **Zephyr**, same profile as Arabic).
2. Everyone (all speakers, the narrator, bubbles: greeting / after / locked) speaks to her and about her in the feminine.
With hero = boy, nothing changes: same text, same files.

Work only in **/var/www/html/old/3d-quranic-girl** (branch `feat/girl-player`; it already contains feat/german). `cd` there first.
Heavy files (raw takes) stay where the Arabic girl takes went; if you need scratch space use /mnt/data/renders.

## Phase 1 — text and code (Neon)

1. `src/game/systems/girlLines.js`: keep `GIRL_AR` and add `GIRL_EN`, `GIRL_FR`, `GIRL_DE`, `GIRL_RU`, and an
   `export const GIRL = { ar: GIRL_AR, en: …, fr: …, de: …, ru: … }`.
   - Keys are the **exact** line text from `public/data/encounters.json` for that language. Generate the keys from the
     data with a script, never type them: French uses non-breaking spaces before `! ? : ;` and inside « ».
   - Only lines that really change. English: son / boy / my boy / young man / he-him about the child → daughter / girl /
     my girl / young lady / she-her. Her own English lines mostly stay the same text (but still get her voice).
     French: agreements (prêt→prête, assis→assise, content→contente, venu→venue…), mon petit/grand/chéri →
     ma petite/grande/chérie. **Every French line must follow docs/french-style.md.**
     German: mein Junge → mein Mädchen, Kleiner → Kleine, lieber → liebe, Sohn → Tochter… Russian: past tense and
     adjectives (пришёл→пришла, готов→готова, молодец stays), сынок → доченька.
   - Verses, hadith quotes, and words told *inside* a story (Luqman to his son…) never change.
2. `src/game/systems/story.js` `t()` (line ~29) and `src/game/systems/game.js` `t()` (line ~172): use
   `GIRL[l]?.[text] ?? text` for every language, not only `ar`. Careful: when a line has no text in `l` and falls back
   to English, do not apply the English map under another language by accident (look the fallback text up in the
   map of the language that text actually came from, or not at all — say which you chose).
   `grep -rn "GIRL_AR\|heroLook\|hero === 'girl'" src` must show no other Arabic-only place left.
3. `tools/voice_lines.py <lang>`: also write `tools/voice_lines_girl_<lang>.json` (same shape as
   `voice_lines_girl.json`): all of her lines (speaker `player-girl`, every story she says it in) + every spoken line
   said to her whose text changed, with the feminine text, one entry per story where it is said.
4. `tools/studio_batches.py --girl --lang=<l>` → `tools/voice_studio_girl_<l>/batches.json` (+ `record.mjs`,
   `package.json` copied from `tools/voice_studio_girl`). Style text of that language (STYLE[l]).
   **Do not** use the non-ar filter `L['text'] not in manifest` for the girl: her text is the same as the boy's, so it
   would drop every line. Skip a girl line only if her own key `<story>/player-girl|<text>` (or the changed
   speaker key) is already in the manifest.
5. `tools/studio_split.py` and `tools/voice_import.py --girl --lang=<l>`: make sure they work together. Files go to
   `public/audio/<l>/<story>/player-girl-*.mp3` (and `<speaker>-*.mp3` for lines said to her); manifest keys
   `"<story>/player-girl|<text>"` and `"<story>/<speaker>|<feminine text>"`, exactly what `audio.js` `recorded()`
   looks up. The boy's entries are never touched.
6. Checks (write the script into tools/, keep it):
   - every key of every GIRL_<L> map exists in encounters.json for that language (print count per language);
   - `npx vite build` passes;
   - number of lines and takes per language: `voice_lines_girl_<l>.json` lines, of hers, said to her; batches.
7. Update docs/024-girl-voice.md (or this file) with the counts. Commit on feat/girl-player, do not push.

Report: the counts, 10 sample before→after lines per language (French ones especially), files changed, and anything
you were not sure about. Stop there: recording is Phase 2.

## Phase 2 — recording (Gemini Hydrogen, Chrome :9222, three profiles). Recording only.

Hydrogen records the voices; it does not change game code or text.
1. Copy `~/.local/share/rehla-voices/run.sh` to `~/.local/share/rehla-voices/girl-run.sh` and change it for the girl:
   W=/var/www/html/old/3d-quranic-girl, branch check `feat/girl-player`, studios in this order:
   `tools/voice_studio_girl` (only the three `ar__fix__*` takes still missing), `voice_studio_girl_en`, `_fr`, `_de`, `_ru`,
   each on the three accounts (mh124404, mohamed7elm12, mohamedjs408) until the quota stops it. Log to
   `~/.local/share/rehla-voices/girl-log.txt`. Then split and import with `--girl --lang=<l>` for every studio, `npx vite build`,
   commit. Do not push (the push is blocked anyway); Claude pushes after review.
2. A user unit `rehla-girl-voices.service` running girl-run.sh, and `rehla-girl-voices.timer` daily at 10:10.
   Start the service once now with `systemctl --user start rehla-girl-voices.service` (never run.sh directly), follow the log.
3. When every studio has 0 takes left: `systemctl --user disable --now rehla-girl-voices.timer`, then start Phase 3:
   `cd /var/www/html/old/3d-quranic-girl && DELEGATE_TIMEOUT=120m ~/.claude/skills/delegate/delegate.sh reply gemini-4-neon-high docs/025-girl-voice-en-fr-de-ru.md "Phase 3: all takes are recorded, do the review in docs/025." > /mnt/data/tmp/rehla-girl-review.log 2>&1`
   — put this at the end of girl-run.sh so it happens on whichever day finishes.
4. Stop at any password, 2FA, CAPTCHA or new-terms prompt. Never sign in, out, or switch accounts.
Report: takes per studio recorded / left, and the log lines of the first run.

## Phase 3 — review (Neon high), after all takes are recorded

1. `studio_split.py` report per studio: every take good; any take to record again goes back to Hydrogen's list (rerun girl-run.sh).
2. Data-level walk, like docs/024 "Checked": for en, fr, de, ru, every line of all stories played as `story.js`/`game.js`
   play it, once as the boy and once as the girl, looked up like `audio.js` `recorded()`. As the girl every line of hers
   has a `player-girl` take and every changed line its own take; as the boy every file is exactly the one he played before.
3. Spot-check audio: transcribe 5 random girl takes per language (Whisper is fine) and compare with the text;
   median pitch of her takes per language next to the boy's.
4. `npx vite build` passes. Write the results into this doc under "## State", commit on feat/girl-player. Do not push.
