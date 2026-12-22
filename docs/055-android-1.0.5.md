# 055 — Android 1.0.5 (versionCode 10): the girl, faster loading, one language at a time

Branch `android-girl-speed` = `android` + `feat/girl-speed` (docs 022-025, 053, 054).

- **In the app:** the boy's Arabic voices, all pictures and models. **From the website:** en, ru, de, fr and every line
  that is only for the girl (`src/game/systems/voiceStore.js`). They are fetched for the story ahead when the language or
  the girl is chosen, kept on the phone (Cache API `rehla-voices`), and dropped when another language or hero is
  chosen. `tools/android-voices.mjs` takes the same files out of the bundle after `cap sync`.
- The girl's recordings are not on production yet: production is asked first and only an `audio/*` answer counts
  (a missing file comes back as the index page), then the branch preview `feat-girl-speed.3d-quranic.pages.dev`.
  **Keep that branch and its preview until the girl is on production**; after that no app update is needed.
- **Settings → download** works in the app: voices of the language and hero in use, verses and recitations (7 days).
- **Statistics are on** in the Android app from this version. They were always off before by accident (the app runs on
  host `localhost`). Google Play's Data safety answers already list them.
- Build: `npm run build && npx cap sync android && node tools/android-voices.mjs && cd android && ./gradlew bundleRelease`
