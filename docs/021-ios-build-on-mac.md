# 021 — Build the iPhone app on the Mac (branch `ios`)

The iOS project is ready in `ios/` (Capacitor 8, Swift Package Manager, no CocoaPods). The Mac only builds and tests it.
Full App Store steps: `docs/018-ios-app-store.md`.

## What is already set (no need to touch in Xcode)
- Bundle id `com.mohamedjs.rehla`, name «رحلة مع القرآن», version **2.1.0** build **1**, iOS 15+, **iPhone only**.
- App icon (1024, no transparency) and a cream splash with the game logo.
- `Info.plist`: `ITSAppUsesNonExemptEncryption = NO`, status bar hidden, arm64 + Metal, languages ar/en/ru.
- `AppDelegate.swift`: audio session `.playback`, so the recitation and voices play even on silent mode.
- Telemetry is off in the iPhone app (`src/telemetry.js`), so App Privacy = "Data Not Collected".
- The Palestine ribbon is web-only; it is removed in the Android and iPhone apps.

## On the Mac
Needs Xcode 16+ (opened once, iOS simulator runtime installed) and Node 22+.

```bash
git fetch origin && git checkout ios && git pull
npm ci
npm run build
npx cap sync ios
npx cap open ios
```

`ios/App/App/public` is not in git; `npm run build` + `npx cap sync ios` fill it (≈165 MB, the whole game, offline).

### Simulator check
In Xcode pick scheme **App** and a simulator (iPhone 16 / 16 Pro), press Run (⌘R). Or from the terminal:

```bash
npx cap run ios --target "iPhone 16"
```

Check:
1. The splash, then the title screen, in under ~15 s.
2. New journey → pick difficulty → walk (joystick / tap), coins count.
3. Talk to a character: the voice plays and the subtitles keep up.
4. A quiz, then the verse screen: the Minshawi recitation plays.
5. Settings → language English / Russian works; rotate to landscape and back.
6. No Palestine ribbon at the top (web only).
7. Xcode console: no red errors from `WebContent` / JS.

Simulator WebGL is software-rendered, so a low frame rate there is normal; judge speed on a real iPhone.

### Real iPhone / TestFlight (needs the Apple Developer account)
Target App → Signing & Capabilities → Team = Mohamed's team, "Automatically manage signing". Then Run on the
iPhone with a cable, or Product → Archive → Distribute App → App Store Connect → Upload.

### Background sound and saved progress (docs/024)
- Start a story, go to the Home Screen while a character talks and again during the recitation: all sound stops at
  once; coming back continues from the same place. Same with the side button (lock).
- Play a little, run the app again from Xcode (that is an update): «متابعة الرحلة» is there with the same progress.
- `PrivacyInfo.xcprivacy` (UserDefaults, CA92.1) is in the App target: `@capacitor/preferences` needs it.
