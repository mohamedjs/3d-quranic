# 065 — Android: the support heart and four amounts (1.0.9, versionCode 14)

Branch `feat/support-tiers`. Tested 2026-12-31. Nothing was uploaded or published.

## Fixed during the check

- Title screen: Escape and the Android back button did not close the support card (back sent the app to the background).
- At launch the price query and the unfinished-purchase check could run together; the plugin ends the first one's
  billing connection, and its answer might never arrive (heart missing all session). Store queries now take turns,
  with a 12 s limit. Tested against a fake plugin only.
- 360×640 title screen: the labelled heart overlapped the crest. Narrow or short phones now show the heart alone.

## Tested in a browser (dev server, fake store `?support=`)

- 360×640, 390×844, 844×390, 1024×768 in Arabic, English and German, joystick on the right: the heart overlaps
  nothing visible (measured on the title screen, and on the game screen with the first-start hint showing). Title screen also checked in
  French and Russian at 320×568, 360×640, 390×740, 390×844 and 640×360.
- A wrong answer gives a new question. X, Escape and a tap outside close the card, from the title heart, the game heart
  and Settings (opened from the title; Settings stays open behind).
- Arabic 390×844: each of the four prices asks the store for its own product; buttons are locked while paying and work
  again after cancel and error; pending and paid show their message; the child walks afterwards (keys and joystick);
  with `none` there is no heart and no Settings row.

## Tested on the emulator `rehla_test` (`-read-only`, debug APK)

- Clean build: opens, no heart (Google Billing is unavailable there), a story starts after walking to it, the app's audio
  players are running (nobody listened: the emulator has no sound), no crash or ANR in logcat.
- Back button with a **stubbed store** (a throwaway build with WebView debugging on): closes the card first on the title
  screen, the game screen and Settings → support.

## Not tested

- A real purchase, real prices, or the four products coming back from Google Play.
- A signed release bundle; a real phone; French/Russian card contents.
- Already there before 1.0.9, not changed: back on Settings opened from the title screen sends the app to the background.

## Release day

1. The final 1.0.9 also carries Uzbek: merge it, give it the support strings (`supRow`, `supPick`, …), check the heart
   again in Uzbek.
2. `npm run build && npx cap sync android && node tools/android-voices.mjs`, then build the signed bundle
   (`./gradlew bundleRelease`). Don't set `VITE_ALL_STORIES`.
3. Play Console → Monetise → one-time products: check the prices of `support_2`, `support_5`, `support_10`,
   `support_20`, then activate all four. Keep `support_game` active: installed older versions use it, and 1.0.9 shows it
   only while none of the four comes back.
4. Upload the bundle (versionCode 14; raise it if 14 was already used).
5. With the Play-installed app and a saved game, close it fully and open it at least 5 times: the heart must appear
   every time. This is the only real test of the launch path.
6. Settings → License testing: add the tester's Google account. Install **from Play**, then:
   - the heart appears on the title and game screens with four prices in the local currency;
   - buy each amount with the test card, and buy one of them a second time (checks it was consumed);
   - cancel one; try the "slow card, approves after a few minutes" option for the pending message.
