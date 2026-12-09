# 018 — iPhone app on the App Store (Capacitor, on Mohamed's Mac)

Goal: «رحلة مع القرآن» on the App Store, same game as the website, assets bundled (works offline).
The Android project already exists (Capacitor 8, `appId com.mohamedjs.rehla`), so iOS is the same web build in a
second native shell. Realistic time: enrollment 1–2 days (sometimes more) → build + TestFlight 1 day → Apple review
1–3 days. Don't promise people a date until Apple approves.

## 0. Things only Mohamed can do (accounts, money, passwords)
1. Apple ID with two-factor on. Enroll in the **Apple Developer Program** as an Individual ($99/year), easiest from
   the **Apple Developer app** on an iPhone (identity check with ID card). Wait for the "Welcome" email.
2. In **App Store Connect** → Agreements: accept the Free Apps agreement (no paid agreement needed, the app is free).
3. On the Mac: install **Xcode** from the App Store, open it once, sign in with the Apple ID (Xcode → Settings →
   Accounts). Claude must never type the password or 2FA code.

## 1. Code changes (do these in the repo, on a branch, before building)
1. **Telemetry label.** `src/telemetry.js` line ~50 sends `platform: 'android-app'` for ANY native app. Change it to
   `` native ? `${window.Capacitor.getPlatform()}-app` : … `` and widen the database check on `public.play_events`
   (`platform in ('web','pwa','android-app','ios-app')`) with a migration, or iOS rows are rejected.
   - Kids option (recommended for a smooth review): turn telemetry **off** in the iOS app
     (`if (window.Capacitor?.getPlatform?.() === 'ios') enabled = false`). Then the App Privacy answer is
     "Data Not Collected" and the app can go in the **Kids** category without third-party analytics questions.
     Decide this with Mohamed before submitting.
2. `capacitor.config.json`: add an `"ios"` block: `"backgroundColor": "#f3e2c4"`, `"contentInset": "never"`,
   `"limitsNavigationsToAppBoundDomains": false`. Keep `webDir: "dist"`.
3. Check nothing in the game needs the network to start (fonts, GLBs, audio must come from `dist/`). The Sheikh's
   recitation and voices are already in `public/audio`.

## 2. Build on the Mac
```bash
git clone <repo> && cd 3d-quranic && git checkout <branch>
npm ci
npm i @capacitor/ios@^8
npm run build
npx cap add ios          # creates ios/ (Swift Package Manager, no CocoaPods needed on Capacitor 8)
npx cap sync ios
npx @capacitor/assets generate --ios   # icon + splash from assets/ (1024x1024 icon, no transparency)
npx cap open ios
```
In Xcode (target App):
- Signing & Capabilities → Team = Mohamed's team, Bundle Identifier `com.mohamedjs.rehla`, automatic signing.
- General → Display Name «رحلة مع القرآن», Version `2.0.0`, Build `1`; Deployment: **iPhone only** (avoids iPad
  screenshots), iOS 15+; portrait + landscape as the game supports.
- Info: `ITSAppUsesNonExemptEncryption = NO` (skips the export question every upload).
- Run on a real iPhone first (cable): check sound plays after the first tap, voices sync, 30+ fps on Lite, back
  gesture/status bar fine, the story quiz works offline (airplane mode).
- Product → Archive → Distribute App → App Store Connect → Upload.

## 3. App Store Connect
- New App: name «رحلة مع القرآن», primary language Arabic, bundle `com.mohamedjs.rehla`, SKU `rehla-ios`.
- Category Games → Educational (or Kids 6–8 if telemetry is off). Age rating 4+. Price Free.
- Privacy Policy URL: `https://3d-quranic.pages.dev/privacy.html`. App Privacy: match the telemetry decision.
- Screenshots: 6.9" iPhone (1320x2868 or 1290x2796), 3–5 shots from the game (village, grandma story, quiz, verse).
  Use the 9:16 capture method in the memory note `game-capture-phone-ui.md`.
- Description: same text as the Play listing / Instagram bio. Support URL: the site.
- TestFlight: add Mohamed (internal tester), install, play one full story. Then **Submit for Review**.
- Review notes: "Offline 3D educational game for children: Quran stories told by characters, no accounts, no ads,
  no purchases, no data collected."

## 4. If Apple rejects
Read the exact guideline number, fix only that, reply in Resolution Center, resubmit. Common ones for this app:
4.2 (looks like a website → point out the offline bundled 3D game), 1.3 Kids (analytics → telemetry off),
5.1.1 (privacy policy missing details).

## Rules
No secrets in the repo (signing is Xcode-managed; the Android keystore files stay out of git). Commit and push only
with Mohamed's OK. Log the work in Notion.
