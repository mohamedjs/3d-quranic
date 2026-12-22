# 054 — One language on the device, and a download button that finishes the job

Asked by Mohamed (2026-12-22): load the voices of the chosen language only, restart when the language changes,
and make the download button put the whole game on the device, recitation included.

- **Language change** (Settings): saved, then the game restarts with the loading screen (the quality-reload path of
  046, `rehla-quality-reload-why` = `lang` picks the text). Same place, same progress. Not possible inside a story,
  like the graphics quality. Before the restart the other languages' voices are deleted from the device
  (`KEEP_VOICES` in `sw.js`); `BACKFILL` does the same, so older installs are cleaned too. Progress, Quran copies and
  pictures are not touched.
- **Download button** (`src/pwa/offline.js`): asks the service worker which files of this version are missing for the
  language (`MISSING`), checks each verse answer and each recitation mp3 in the caches, fetches what is missing, then
  checks again (up to 3 rounds). «Done» shows only when nothing is missing.
- **Ready offline** is `settings.offlineReady = "<lang>|<reciter>"`, checked on the device each time Settings opens.
  Quran text and recitation may be kept 7 days only (Quran Foundation terms), so it stops being ready after a week
  without internet.
- `store` in `offline.js` is where things are kept; the native apps have their own (no service worker there).
- A file missing on the server comes back from Cloudflare as the index page with status 200: `sw.js` refuses
  `text/html` for anything that is not a page, so it is never stored as a voice.
