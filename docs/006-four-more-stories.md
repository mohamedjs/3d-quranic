# 006 — Four more stories (22 → 26)
Status: Implemented (2026-11-28)     Builds on: docs/003-new-stories-and-cast.md (format, content rules, checks), docs/asbab-stories.md

Executor: Gemini 4 Neon (xhigh). Reviewer: Claude Opus 5.5 (also reviews the religious content).
Voices (ElevenLabs) are done by the reviewer after the content passes review — not by the executor.

## 1. Goal
Add four stories, one or two per category, for children aged 6–11. Arabic is Modern Standard Arabic,
simple and warm, with English and Russian. Same format, tone and rules as docs/003.

## 2. Stack
Data only: `public/data/encounters.json`. No code, no audio, no illustrations.

## 3. Structure — the only file you may change
```
public/data/encounters.json        append 4 encounters to "encounters" (after the last one); nothing else changes
```

## 4. Characters
Copy character blocks (id, name, role, look, model, pose, yOffset) **exactly** from an existing story
that already uses that character; only `position` and `facing` change. Ids available:
`farmer` (Uncle Salim), `hamdan`, `amina` (Grandma Amina), `sheikh` (Sheikh Younis), `aunt` (Aunt Salma).
Do not use `grandma` (Zainab) — her model sits.

## 5. Content rules (non-negotiable — same as docs/003 §5)
- Never depict, voice or quote-as-dialogue any prophet or companion. Villagers narrate ABOUT them.
  Quranic words appear only as short quotes inside «» that match the Mushaf exactly, and as the one
  `verses` step per story (text and audio come from Quran.com at runtime).
- Only what the Qur'an and sahih/hasan hadith state. No invented names, numbers or scenes.
- Honorifics: «عليه السلام» after prophets; «ﷺ» for the Prophet Muhammad; «رضي الله عنه» after companions.
- Each story has `_note` (English: what was left out for children and why) and `sources`
  (Qur'an refs with ranges, tafsir Ibn Kathir / al-Muyassar, sunnah.com links for every hadith used).
- Arabic: fusha, short sentences (≤ 25 words per line), harakat only where a key word needs them.
- Keep lines short: each story's spoken Arabic text (all `say`/`choice`/`reply`/`question` text, ar only)
  must total **≤ 2,100 characters** — the voices come from a limited monthly budget.
- Gender agreement: Aunt Salma and Grandma Amina speak as women (Arabic and Russian).

## 6. Shape of each story
Same keys and order as `sulayman-and-the-ant`: id, category, order, area, requires, title{ar,en,ru},
host, characters[], stage{distance:2.4,talkRadius:3.8}, player, objective{ar[],en[],ru[]}, greeting,
after, sources, _note, steps[], reward{points:50,ar,en,ru}, narration{ar,en,ru}.
Steps: 10–14 total, mixing `say`, `choice` (player asks; options with `reply` arrays),
exactly one `verses` step, two `question` steps (3 options, one `correct: true`, with `hint`), ending
with a lesson `question` then `{"type":"reward"}`. Every text has ar, en and ru.
`scene` keys: only names that already exist in `src/game/ui/scenes.js` or `public/illustrations/*.webp`;
if none fits, omit `scene`.

## 7. The four stories
| id | category / order | requires | area | characters (host first) | verses step | core of the story |
|---|---|---|---|---|---|---|
| `salih-and-the-camel` | prophets / 8 | `sulayman-and-the-ant` | desert (Eastern Fields) | farmer + hamdan | 91:11–91:15 | Thamud carved homes in the mountains (7:74, 26:149); Salih عليه السلام called them to worship Allah alone; the she-camel as a sign, with her day to drink (26:155–156, 54:27–28); they hurt her and denied; the punishment came (91:14). Keep the punishment brief, no violence detail. Lesson: keep your promise to Allah, be kind to animals. |
| `ayyub-the-patient` | prophets / 9 | `salih-and-the-camel` | fields (River & Farms) | sheikh + amina | 21:83–21:84 | Ayyub عليه السلام was tested with illness and loss for a long time and stayed patient and grateful; his du'a «أَنِّي مَسَّنِيَ الضُّرُّ وَأَنتَ أَرْحَمُ الرَّاحِمِينَ»; Allah cured him, «ارْكُضْ بِرِجْلِكَ ۖ هَٰذَا مُغْتَسَلٌ بَارِدٌ وَشَرَابٌ» (38:42), gave him back his family and more (38:43); Allah praises him «إِنَّا وَجَدْنَاهُ صَابِرًا ۚ نِّعْمَ الْعَبْدُ» (38:44). No Israʾiliyyat (no worms, no years count, no wife's hair story). Lesson: patience and du'a in sickness. |
| `owners-of-the-garden` | quran / 12 | `luqman-wisdom` | oasis (Palm Oasis) | aunt + farmer | 68:17–68:20 | The owners of the garden (68:17–33): they swore to harvest early in the morning without saying إن شاء الله and to keep the poor out; the garden was burnt black overnight; they thought they were lost, then admitted their wrong and turned to their Lord. Lesson: share with the poor, say إن شاء الله, return to Allah after a mistake. |
| `abu-ayyub-the-host` | companions / 5 | `ali-and-the-trusts` | village | hamdan + amina | 59:9–59:9 | When the Prophet ﷺ arrived in Madinah, everyone wanted to host him; he stayed at the house of Abu Ayyub al-Ansari رضي الله عنه (Sahih al-Bukhari 3911 / Sahih Muslim 2053 for his stay and the upstairs/downstairs manners — use only what those narrations say); the Ansar shared their homes with the Muhajirun (59:9). Lesson: welcome guests and share. |

Positions: pick spots inside the listed area that are open walkable ground (not water, not inside a house,
≥ 15 m from every other story's characters, ≥ 2.5 m between a story's own characters), characters facing
the approach path. Existing positions are listed in §7a.

### 7a. Positions already taken (x, z)
village: (-6.75,24.7) (-6,26.2) (-27.2,18.2) (20.4,24.6) (4.5,-40.9) (31,-5) (12,-4.2) (-5,7.2) (-26.7,-15.8) ·
fields: (48,19.5) (10,62) (-41.8,32) (-9,62) · oasis: (-89.5,-7.5) (-127.3,-38.6) (-95.96,-8.61) (-88,-27.5) ·
desert: (112,-26.5) (141,-50) · ruins: (163,-139.4) (156,-120) · mountains: (18,152) (5,125).
Area centres/radius: village (0,0) r42 · fields (0,55) r60 · oasis (-110,-20) r45 · desert (130,-40) r55.

## 8. Tasks
1. Read `public/data/encounters.json` fully for `sulayman-and-the-ant` and `best-dates` to absorb tone and structure.
2. Write the 4 stories one at a time, appended in the order of §7.
3. Validate JSON (`python3 -m json.tool public/data/encounters.json > /dev/null`).
4. Run the acceptance checks; move a character and re-run if a check fails.

## 9. Acceptance checks
- JSON valid; every text has `ar`, `en`, `ru`; every `speaker` is in that story's `characters` or is `player`;
  orders inside each category are 1..N without gaps; spoken Arabic per new story ≤ 2,100 characters
  (print the count per story).
- `npm run build` exits 0.
- In headless Chromium (same harness as docs/003 §10): `__game.begin()`, then for each new id
  `__game.chooseStory(id); __game.coins.ensure(id); __game.balance().find(r => r.id === id)` →
  `reached: true`, `coins >= 20`, `notWalkable: 0`; `__game.balance({verify:true})` stays green for all 26.
  Screenshot each new host location once and check hosts stand on ground, not in walls or water.

## 10. Out of scope
No code, no audio, no illustrations, no edits to existing stories, no edits to `docs/`. Do not commit or push.

## 11. Decisions
- Review round 1 (reviewer): content approved except these four fixes — apply in ar, en and ru:
  1. `ayyub-the-patient`, sheikh reply «نعم يا بُنيّ! استجاب الله له فورًا…»: remove «فورًا» (the Qur'an says «فاستجبنا له» with no timing).
  2. `ayyub-the-patient`, sheikh reply «ابتلى الله نبيّه أيّوب عليه السلام بالمرض وفقدان الأهل والمال…»: say «بالمرض الشديد وفقدان أهله» — loss of wealth is from tafsir reports, not the Qur'an.
  3. `ayyub-the-patient`, question «بماذا دعا أيّوب عليه السلام ربَّه…»: the two wrong options must not describe a prophet giving up or getting angry. Replace them with two real du'as of others, exact Mushaf text: «رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً» and «رَبِّ اشْرَحْ لِي صَدْرِي». Keep the correct option and hint.
  4. `salih-and-the-camel`, hamdan reply «لكنّ أكثرهم كذّبوه، فأعطاهم الله آيةً…»: make it «لكنّ أكثرهم كذّبوه وطلبوا آيةً، فأعطاهم الله آيةً واضحة: ناقةً عظيمةً من عند الله.» (26:154–155).
  Change nothing else. Re-run the JSON check and the Arabic character counts.
- Implemented: round 1 fixes applied; build OK, balance green for all 26 stories (min 22 coins), no page errors.
  Arabic voices recorded by the reviewer with ElevenLabs eleven_multilingual_v2 (tools/voices_elevenlabs.json):
  child Jessica + pitch 1.18, sheikh George, aunt Sarah, narrator Daniel (all 28 narrator lines re-voiced).
  English and Russian for these 4 stories fall back to device TTS (10.2k EN chars did not fit the month's credits).
