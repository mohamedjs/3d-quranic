# 063: Uzbek language (text and voice list) for the Android and iPhone apps
Status: Ready     Builds on: docs/024-girl-voice.md, docs/025-girl-voice-en-fr-de-ru.md, docs/058-one-apps-version.md

Worktree `/var/www/html/old/3d-quranic-uz`, branch `feat/uzbek` (cut from `origin/apps`). Work only here. Do not push, do not
merge, do not touch other worktrees, `main`, keystores, Play Console, App Store Connect or Chrome on 9222. Record NO audio in this step.
Never open `keystore.properties` or `*.jks`. Do not commit: Claude reviews and commits.

A mother asked for Uzbek so that her children understand the stories. Language code `uz`, name shown to players: `O‘zbekcha`.

## 1. Language rules
- Uzbek (Uzbekistan), **Latin script** only. No Cyrillic anywhere in a `uz` string. Letters `o‘` and `g‘` use U+2018 (‘); the
  tutuq belgisi uses U+2019 (’) as in `san’at`, `Qur’on`. No straight apostrophe `'` and no backtick inside Uzbek words.
- Translate from the ARABIC (the source), and use the Russian and English only to check meaning. Your own translation, no online
  translator. Not a word-by-word calque: short, spoken, warm sentences, the way an Uzbek grandparent talks to a child of 6 to 10.
- Grown-ups speak to the child with `sen` and call them `bolam` or `bolajonim`, not in every line. The child speaks to
  grown-ups with `siz` (`buvijon`, `bobojon`, `amaki`, `xola`).
- **Gender neutral:** the same text serves the boy and the girl hero. Never `o‘g‘lim`, `qizim`, `yigitcha`, `qizaloq` for the player.
- Islamic words as Uzbek Muslims say them: Alloh, Qur’on, oyat, sura, payg‘ambar, namoz, duo, masjid, Ka’ba, sahoba, inshaalloh,
  mashaalloh. Prophets' names in their Uzbek form with `alayhissalom`: Muso, Iso, Nuh, Yusuf, Yunus, Ibrohim, Sulaymon, Dovud, Ayyub,
  Solih, Shu’ayb, Zakariyo, Odam. The Prophet: `Muhammad ﷺ` / `Payg‘ambarimiz ﷺ`, keep the sign ﷺ where the Arabic has it.
  Companions: Abu Bakr, Umar, Usmon, Ali with `roziyallohu anhu` where the Arabic has رضي الله عنه.
- Never add, drop or soften a religious fact. Quran words quoted inside a dialogue follow the meaning in the Muhammad Sodiq Muhammad
  Yusuf translation (quran.com translation id **55**, Latin; endpoint `https://api.quran.com/api/v4/verses/by_key/<s>:<a>?translations=55`).
  If a line is unclear, translate it plainly and list it in `tools/uzbek/doubts.md`.
- First write `tools/uzbek/STYLE.md`: these rules plus a glossary of every name, place, role and repeated game word, and keep to it.

## 2. Text
- `public/data/encounters.json`: every object that has `ar`/`en`/`ru`/`de`/`fr` strings gets `uz` (1588 strings). Keep the file's formatting: the
  diff must only add `uz`. Placeholders, ﷺ, « » quotes and line breaks stay as in the source. Quiz answers keep their order.
- `src/game/ui/ui.js` (the whole string table, areas, category fallback, language `<select>`), `src/game/ui/firstChoice.js`, `src/game/ui/scenes.js`,
  `src/game/systems/story.js` (`YOU`), `src/game/systems/progress.js`, `index.html` (the reload texts), and anything else you find with
  `git grep -nE "\b(ru|fr)\b" -- src index.html` and by looking for `lang === 'ru'` style chains. UI strings must fit their buttons.
- First launch: a phone set to Uzbek (`uz*`) preselects Uzbek, the way the other languages do it.
- iOS `Info.plist` / Xcode `knownRegions` / Android resources: add `uz` only where the other five languages are already listed.
- `public/news.json` texts: add `uz` if items exist.
- Fonts: check that the game's Latin fonts draw `o‘ g‘ ’` (nunito latin-ext subset). Report if not; do not swap fonts.

## 3. Verse meaning
`src/game/systems/quran.js` `TRANSLATION_LOCAL` gets `uz: 55`; `recitation.js` treats `uz` like `de`/`fr`. Credits: wherever the de/fr translator is named,
name Muhammad Sodiq Muhammad Yusuf. The recitation itself stays the same Arabic recitation. The offline download of meanings must work for `uz` too.

## 4. Voices: code and lists only
- `src/game/systems/audio.js`, `src/pwa/sw.js`, `src/pwa/voiceFiles.js`, `src/game/systems/voiceStore.js`, `tools/vite-pwa.js`, `tools/voice_lines.py`, `tools/voice_import.py`,
  `tools/studio_batches.py`, `tools/studio_split.py`, `tools/check_girl_lines.py`, `tools/android-voices.mjs`: `uz` works like `fr` (`public/audio/uz/...`, whisper model as `fr`, whisper language `uz`).
- `PBUH.uz` = `sollallohu alayhi vasallam`. The batch style line for `uz`: natural standard Uzbek of Tashkent, Arabic names said the way Uzbeks say them.
- Casting is unchanged: `tools/voices_gemini.json` (same voice per character as Arabic). The girl hero has the same text; only HER OWN lines need a second take with
  `player-girl` (Zephyr). Everyone else's lines are shared by both heroes. Make the lookup and the lists do that.
- Until takes exist, a `uz` line without audio shows its text and the story goes on, exactly like a missing line in another language. It must never play another language.
- Build the lists: `tools/voice_lines_uz.json`, `tools/voice_lines_girl_uz.json` (player lines only), `tools/voice_studio_uz` and `tools/voice_studio_girl_uz` with their batches and `record.mjs`
  copied from the French folders. Record nothing.
- Also write `tools/voice_studio_uz/samples.json`: for each of the 9 voices (narrator, zainab, amina, farmer, hamdan, sheikh, aunt, player, player-girl) one batch text of about 15 s made of
  2 or 3 consecutive real lines from the stories.

## 5. Checks
Write `tools/check_uz.py` (exit 1 on a problem) and run it:
every object with `ar`+`en` has a non-empty `uz`; no Cyrillic or Arabic letters in `uz` except ﷺ and quoted verses that are Arabic in the French text too; no `'` or backtick; no forbidden
player words from section 1; same placeholders, digits and number of ﷺ as the Arabic; no `uz` equal to its `en`/`ru` unless it is a name; length within 0.5 to 1.9 of the English; every key of the
French UI table exists in `uz`. Then `npm run build`, `python3 tools/check_girl_lines.py`, and `git diff --stat origin/apps`.
Open the built game with Playwright (own Chrome, not port 9222; `/opt/google/chrome/chrome`, 390x844 and 844x390), choose O‘zbekcha as a new player, walk through one whole story with its quiz and
verse, the settings, the story list and the map. Save screenshots to `/mnt/data/renders/uzbek/shots/`. No cut-off text, no English or Russian left over, no console errors.

## 6. Second pass
After everything is in, reread every story in Uzbek from start to end as an Uzbek parent would, against the Arabic, and fix what sounds translated. Do it story by story, not by sampling.

## 7. Out of scope
Recording, store texts, versions, uploads, website, analytics, payments, the parents page.

## 8. Decisions and doubts
Write `tools/uzbek/doubts.md`: every line you were unsure about, with its id, the Arabic and your Uzbek.
A small unclear point is not a reason to stop: take the plain choice, note it there and go on.
