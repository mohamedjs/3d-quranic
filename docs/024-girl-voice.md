# 024 — The girl hero's own voice (Arabic)

When the child plays the girl (`save.settings.hero === 'girl'`), her lines play her own recordings, not the boy's.

## In the game
- `src/game/systems/story.js`: `voiceOf()` asks for `"<story>/player-girl"` when the girl speaks, and `t()` swaps
  in her feminine wording from `src/game/systems/girlLines.js` (Arabic only; 3 lines of hers: رحيمةً، بارّةً، صادقةً أمينةً).
- `src/game/systems/audio.js`: `recorded()` looks up `"<story>/player-girl|<text>"` first, then the boy's
  `"<story>/player|<text>"`, then the plain text key. So a line she has no take of yet (every other language)
  still plays the boy's take.
- The boy's manifest entries and files are untouched.

## Lines and voice
- `python3 tools/voice_lines.py ar` also writes `tools/voice_lines_girl.json`: 434 lines: 187 of hers (speaker `player-girl`) and 247 said to her.
- `tools/voices_gemini.json` → `player-girl`: Gemini prebuilt voice **Zephyr** (bright, light) with a girl-of-eight profile,
  so she sounds different from the boy (Leda). To try another voice, change it there and rerun the batches.
  Other light female voices to audition in AI Studio: Laomedeia (upbeat), Autonoe (bright), Leda (the boy's).

## Record (same pipeline as the other languages, on the laptop with Chrome on :9222)
```
python3 tools/studio_batches.py --girl                       # → tools/voice_studio_girl/batches.json (51 takes)
cd tools/voice_studio_girl && npm install && node record.mjs --all && cd -
python3 tools/studio_split.py --studio=tools/voice_studio_girl
python3 tools/voice_import.py tools/voice_studio_girl/lines --no-post --girl   # → public/audio/<story>/player-girl-*.mp3 + manifest keys
```
Check: with hero = girl, a story's child lines play the new takes; with hero = boy nothing changes.

## Everyone speaks to her as a girl (Arabic)
- `girlLines.js` also holds the feminine of every line said to the child («تعالَ يا حبيبي، اجلس» → «تعالَي يا حبيبتي، اجلسي»):
  318 lines, all speakers and the narrator. Verses and words told inside a story (Luqman to his son…) are unchanged.
- `story.js` `t()` uses it for the dialogue; `game.js` `t()` for the bubbles (greeting, after, locked) and the narrator.
- 247 of them are spoken and re-recorded in each speaker's own voice: takes `ar__to-girl__<speaker>__NN`. Greetings are
  bubbles only and have no take.
- Manifest keys: `"<story>/<speaker>|<feminine text>"` for every story where that speaker says it; the narrator's lines
  use the plain text. The boy's entries are untouched.

## State (2026-12-17)
All 51 takes recorded (26 hers, 25 said to her), cut into 434 lines; every line was transcribed and matches its text.
Zephyr: median pitch 281 Hz, next to 267 for the boy and 178–200 for the women.

## Checked (2026-12-17, in the cloud, data-level)
Every Arabic line of all 26 stories was walked through the way `story.js` plays it (say, choice prompts, every
option and its replies, questions with hint and praise, the narrator), once as the boy and once as the girl, and
looked up the way `audio.js` `recorded()` does. All 723 lines play for each hero, every file exists and decodes,
and the boy plays exactly the files he played before. Fixed:
- Hamdan's and Amina's stories (quraysh-journeys, yusuf-dream) have no host id, so the game asked for the plain
  text and the 12 lines said to her there were silent. `voiceOf()` now names their voice as voice_lines.py does.
- Four of her lines said in two stories («لا، مَن هو؟»…) had a key for one story only and played the boy's take in
  the other. `voice_lines.py` now lists every story for her lines too, and the manifest has the missing keys.
- Three lines said to her were still masculine. Their text is fixed; until they are recorded again they play the
  current take, which still says the masculine word:
  - qays-the-fasting-farmer, farmer: «أتعرفين أنّ فلاحًا صائمًا…» (the take says أتعرف)
  - houses-by-their-doors, hamdan: «…انتبهي لقوله» (the take says انتبه)
  - isa-in-the-cradle, zainab (hint): «تذكّري: أوّل ما قاله…» (plays the boy's «تذكّر»)
Not changed: on main, 8 lines play in another character's voice for the boy too («فماذا نتعلّم من هذه القصة؟» is
the sheikh's take in six stories; «تعالَ نسمع الآية/الآيتين بصوت الشيخ.» in two).

## Not done here
- A run of the built game in a browser (no build was run here).
- New takes of the three lines above.
- Other languages: lines that address the child as a boy there (Russian, German, French) are not reviewed, and she still
  plays the boy's takes.
