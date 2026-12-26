# 058: One version for Android and iPhone (girl, 33 stories, payment, rating, joystick side)
Status: Ready     Builds on: docs/056, docs/057-ios-support-the-game.md, docs/021

Worktree `/var/www/html/old/3d-quranic-apps`, branch `apps`. It holds `feat/support-game` (Android 1.0.7: girl, payment)
+ `origin/feat/seven-stories` (33 stories), and an UNFINISHED merge of `origin/ios-support` (iPhone 1.0.3: payment, rating).
From now on this one branch builds both apps.
Do NOT commit, push, abort or reset the merge: resolve in the working tree (`git add` of resolved files is fine). Claude commits.
Do not touch other worktrees, `docs/`, keystores, Play Console, App Store Connect or Chrome on 9222. No uploads anywhere.
Never open or print `keystore.properties` or `*.jks`.

## 1. Resolve the ten conflicts: keep BOTH sides' behaviour
- `capacitor.config.json`: the iPhone side (superset: it adds the `ios` block); valid JSON.
- `public/privacy.html`: one text true for both apps (optional payment through Google Play or the App Store); ar + en.
- `src/game/systems/news.js`: `STORE.android` must be `com.atharstudio.rehla`; `STORE.ios` id6847266682. Nothing may still
  link to `com.mohamedjs.rehla` in `src/` or `public/`.
- `src/game/systems/support.js`: available on Android AND iOS (the iPhone version, which knows both), nothing on the web. All the
  Android leftovers/consume logic of 056 stays. Payment strings say "the store", not "Google Play" (iPhone wording).
- `src/game/systems/game.js`: hero choice (`withHero`), `wiping` + `clearBackup()` on reset, news card, `hero` passed to
  offline/PWA, support leftovers, `askReview` after a finished story.
- `src/game/ui/ui.js`, `clay.css`: hero row, payment row and rating row all exist; no doubled strings or rules.
- `src/pwa/offline.js`: Android keeps voiceStore (missing voices are downloaded); **iPhone carries every voice inside the app**, so there
  `missingFiles` is `[]`, `saveFile`/`keepVoices` do nothing, and `verseOnly` is true for every language and hero.
- `src/telemetry.js`: iPhone sends NOTHING (App Privacy = "Data Not Collected"); Android sends as now. Keep both comments.
- `tools/vite-pwa.js`: the Android side's SKIP/HERO_MODEL/OPTIONAL union (keep `^intro/` and `^news.json$` in SKIP).
After it: `git grep -nE '^(<<<<<<<|=======|>>>>>>>)'` finds nothing, and read files that auto-merged in `src/` for doubled imports or logic.

## 2. Android voices of the new stories (`src/game/systems/voiceStore.js`)
The website does not have the girl or the 7 new stories yet, so today their non-Arabic lines would be SILENT: only girl lines fall
back to the preview. Change `PREVIEW` to `https://feat-seven-stories.3d-quranic.pages.dev/` and let EVERY remote voice fall back to
it (website first, then preview). Remember per story/hero group, not globally, that the website said no. Update the comments.
`isRemote()` stays false on iPhone. Check with curl, 6 files (new story en, ru, de, fr; girl ar, en): preview answers `audio/*`.

## 3. Rating on Android (same behaviour as the iPhone)
- `src/game/systems/review.js`: available on both apps, never on the web. `askReview` keeps its rule (after a finished story,
  then every 3 new stories). `openReviewPage`: iPhone as now; Android opens `STORE.android` (the Play page). Fix the comments.
- Native: a small Capacitor plugin named `Review` with one method `ask`, `ReviewPlugin.java` beside `MainActivity.java`, registered in
  `MainActivity` before `super.onCreate`. It uses Google's In-App Review (`com.google.android.play:review`, newest stable 2.x, added
  in `android/app/build.gradle`): `requestReviewFlow()` then `launchReviewFlow()`. Always resolve the call, also on failure; never
  show an error, never a custom "do you like the game?" question before it, never on launch.
- The Settings row «قيّم اللعبة» shows on both apps. Strings already exist.

## 4. Joystick side (all touch devices)
- New setting `settings.stick`: `'left'` (default, also for old saves) or `'right'`. In `game.js` `fresh()` and in `applySettings`:
  `document.body.classList.toggle('stick-right', settings.stick === 'right')`. Works at once, no reload.
- The joystick and the buttons are ALWAYS on opposite sides. `stick-right`: `#stick` on the right; `#dock`, `#zoom` (with `#walk`)
  and `#talk` on the left, same distances mirrored, in every media query that places them in `style.css` (normal, max-height 500, 430, 380).
  Prefer CSS variables or one mirrored block right after each rule; no JS positioning. Physical left/right in Arabic too.
  `#talk` padding still follows the language. In landscape the order towards the edge mirrors as well. Check what else sits in the
  bottom corners (credits, toasts, update button) and that nothing overlaps.
- The joystick hit test already reads the real position; the camera drag must still work on the free area. Update the "bottom-left" comments.
- Settings row, only when `isTouchDevice()`, beside the auto/path rows, in the existing select/segment style, two choices:

| key | ar | en | ru | de | fr |
|---|---|---|---|---|---|
| stickRow | مكان عصا الحركة | Joystick side | Сторона джойстика | Joystick-Seite | Côté du joystick |
| stickLeft | الشمال | Left | Слева | Links | Gauche |
| stickRight | اليمين | Right | Справа | Rechts | Droite |

## 5. Versions
Android `versionCode 13`, `versionName "1.0.8"`. iPhone `MARKETING_VERSION = 1.0.4`, `CURRENT_PROJECT_VERSION = 4` (both configurations).
`ios/App/CapApp-SPM/Package.swift` must list every plugin after `npx cap sync ios`.

## 6. Checks (report each with its real output)
Heavy files and TMPDIR on `/mnt/data`; if `mountpoint -q /mnt/data` fails, stop.
1. `npm ci` (a real install in this worktree, never a symlink), `npm run build`. The payment dev fake (`support=`) is not in `dist/assets`.
2. `npx cap sync ios` works on Linux: `ios/App/App/public/data/encounters.json` has 33 stories, `models/player_girl.glb` exists, every
   file named in `audio/manifest.json` exists (count them). Report the folder's size.
3. `npx cap sync android`, `node tools/android-voices.mjs`, `android/local.properties` with `sdk.dir=/home/mohamed/Android`, then
   `cd android && ANDROID_HOME=/home/mohamed/Android ./gradlew --no-daemon assembleDebug`. Report the APK size.
4. Browser, mobile emulation with touch (own headless Chromium, not 9222), dev server on a free port. Screenshots to
   `/mnt/data/renders/apps-1.0.8/`: HUD with the stick left and right, at 360x640, 390x844 and 844x390, Arabic and English. By script: the
   rectangles of `#stick`, `#dock`, `#zoom`, `#talk` don't overlap and stay on screen; dragging the stick on each side moves the child; a drag
   on the free area turns the camera; the choice survives a reload.
5. Emulator AVD `rehla_test` (~/Android/emulator): install the debug APK, first start asks language then boy/girl, the title opens, a story
   starts, Settings shows the stick and rating rows, no crash in `adb logcat`. Screenshots to the same folder. Close the emulator you started.
Say plainly what you could not check. Rating and payment windows cannot really appear in a sideloaded debug build: don't claim they did.

## 7. Out of scope
Website deploy, store texts, any upload, the main worktree, merging anywhere.
## 8. Decisions

## 9. Reviewer build (TestFlight internal testing only)
`VITE_ALL_STORIES=1 npm run build && npx cap sync ios`: every story is open without coins or order, and picking one puts the
child beside its storyteller. Archive with `MARKETING_VERSION=<next> CURRENT_PROJECT_VERSION=<n>` on the command line and export
with `testFlightInternalTestingOnly` = true, so Apple refuses it for the App Store. First one: 1.0.5 (5), 2026-12-26. The real
1.0.5 needs build 6 or higher. Before any store build, run `npm run build` again WITHOUT the variable.
