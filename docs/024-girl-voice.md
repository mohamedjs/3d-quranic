# 024 — The girl hero's own voice (Arabic)

When the child plays the girl (`save.settings.hero === 'girl'`), her lines play her own recordings, not the boy's.

## In the game
- `src/game/systems/story.js`: `voiceOf()` asks for `"<story>/player-girl"` when the girl speaks, and `t()` swaps
  in her feminine wording from `src/game/systems/girlLines.js` (Arabic only; 3 lines: رحيمةً، بارّةً، صادقةً أمينةً).
- `src/game/systems/audio.js`: `recorded()` looks up `"<story>/player-girl|<text>"` first, then the boy's
  `"<story>/player|<text>"`, then the plain text key. So a line she has no take of yet (every other language)
  still plays the boy's take; her three feminine lines are text-only until they are recorded.
- The boy's manifest entries and files are untouched.

## Lines and voice
- `python3 tools/voice_lines.py ar` also writes `tools/voice_lines_girl.json`: 187 lines, speaker `player-girl`.
- `tools/voices_gemini.json` → `player-girl`: Gemini prebuilt voice **Zephyr** (bright, light) with a girl-of-eight profile,
  so she sounds different from the boy (Leda). To try another voice, change it there and rerun the batches.
  Other light female voices to audition in AI Studio: Laomedeia (upbeat), Autonoe (bright), Leda (the boy's).

## Record (same pipeline as the other languages, on the laptop with Chrome on :9222)
```
python3 tools/studio_batches.py --girl                       # → tools/voice_studio_girl/batches.json (26 takes)
cd tools/voice_studio_girl && npm install && node record.mjs --all && cd -
python3 tools/studio_split.py --studio=tools/voice_studio_girl
python3 tools/voice_import.py tools/voice_studio_girl/lines --no-post --girl   # → public/audio/<story>/player-girl-*.mp3 + manifest keys
```
Check: with hero = girl, a story's child lines play the new takes; with hero = boy nothing changes.

## Not done here
NPC lines still speak to the child as a boy (تعالَ يا حبيبي، اجلس…). Addressing her as a girl would need
feminine copies of those lines and new takes for every speaker.
