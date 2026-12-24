# iPhone app: build and upload «رحلة مع القرآن» from the Mac

Read this whole file first. You are the AI assistant on Mohamed's Mac. Your job: build the iOS app from this
branch, run it on his iPhone, upload it to App Store Connect, fill in the App Store listing and send it for review.
Reply to Mohamed in Egyptian Arabic.

## What is already done (on the `ios` branch)
- Branch `ios-speed` (2026-12-22): main plus the loading-speed work (docs/053, 054): one language at a time (changing it restarts the game), and Settings → download now works in the app for the verses and recitations. Not uploaded; raise the version before the next archive.
- Capacitor 8 iOS project in `ios/App` (Swift Package Manager, no CocoaPods).
- Bundle ID **`com.atharstudio.rehla`** (same as the new Android app). Version **1.0.2**, build **1** (1.0.0 is live on the App Store since 2026-12-17; 1.0.1 build 1 was pulled from review on 2026-12-18 and replaced by build 4 with iPad, iOS 16, the 7-day Quran cache and the news card).
  iPhone + iPad (`TARGETED_DEVICE_FAMILY = "1,2"`, from 1.0.1 build 4), iOS 16+ (`IPHONEOS_DEPLOYMENT_TARGET = 16.0`; the game does not run on iOS 15). iPad runs full screen in all four orientations (`UIRequiresFullScreen`).
- Display name «رحلة مع القرآن». `ITSAppUsesNonExemptEncryption = NO` is already in `Info.plist`.
- New logo (option A: open Quran, path to a village, crescent): app icon
  `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png` (1024×1024, no transparency) and a new
  splash (logo on cream `#f3e2c4`). Web icons in `public/icons/` are the same logo.
- **The iPhone app sends no data at all**: `src/telemetry.js` turns telemetry off when
  `Capacitor.getPlatform() === 'ios'`. So the App Store privacy answer is **Data Not Collected**. Don't change that.
- Store images in `store/`:
  - `store/ios/01…06-1290x2796.png`: iPhone 6.9" screenshots (1290×2796), Arabic captions.
  - `store/ios/ipad/01…06-2064x2752.png`: iPad 13" screenshots (2064×2752), same captions, taken on the iPad Pro 13-inch simulator.
  - `store/logo/`: `icon-1024-ios.png`, `logo.svg`, `logo-1024.png`, `logo-wordmark.png`.
  - `store/play/`: the Google Play versions (for reference).
- All game audio, including the German and French voices, is bundled in the app (works offline). The web build
  is about 250 MB; that is fine for the App Store.
- Includes the INP/CLS speed work (self-hosted fonts) and recorded voices only — a notice shows if voices can't play.

## Version 1.0.3 (branch `ios-support`): «ادعم اللعبة»
Work from branch **`ios-support`**, not `ios`: `ios-speed` plus an optional one-time payment at the end of Settings.
Follow **`docs/057-ios-support-the-game.md`**; where it differs from the steps below (written for 1.0.0), it wins.

## Rules
- Never type Mohamed's Apple ID password or a 2FA code, and never accept agreements for him. When Xcode or App Store
  Connect asks for a sign-in, a code, or agreement acceptance, stop and ask him to do it.
- Don't change the bundle ID, the version, or the game code unless a build error forces you. If you must change code,
  commit it on this `ios` branch with a clear message and push.
- No music is ever added to anything.

## 0. Check before you start (ask Mohamed if any is missing)
1. The Apple Developer Program is **active** (he got the "Welcome to the Apple Developer Program" email). As of
   2026-12-14 the enrollment was paid and pending.
2. Xcode is installed (latest from the Mac App Store), opened once, and his Apple ID is added in
   Xcode → Settings → Accounts.
3. In App Store Connect → Business (Agreements), the **Free Apps** agreement is active. He accepts it himself.
4. Node 20+ (`node -v`). If missing: `brew install node`.

## 1. Get the code and build
```bash
git clone https://github.com/mohamedjs/3d-quranic.git   # or: cd into the existing clone and git fetch
cd 3d-quranic
git checkout ios && git pull
npm ci
npm run build
npx cap sync ios
npx cap open ios
```
`npx cap sync ios` copies `dist/` into `ios/App/App/public`. Run it again after every `npm run build`.

## 2. Xcode settings (target **App**)
- **Signing & Capabilities:** tick *Automatically manage signing*, Team = Mohamed's team (his name, Individual).
  Bundle Identifier must stay `com.atharstudio.rehla`. If Xcode says the ID is taken by another team, stop and tell him.
- **General:** Display Name «رحلة مع القرآن», Version `1.0.1`, Build `4`, iPhone + iPad, iOS 16.0.
  Device orientation: Portrait only, unless the game shows a problem (it is designed as a phone portrait game).
- Check `AppIcon` in Assets shows the new logo (open Quran + village + crescent, warm sunset colours).

## 3. Test on his iPhone (do not skip)
Plug in the iPhone, trust the Mac, enable Developer Mode on the phone if asked (Settings → Privacy & Security →
Developer Mode, the phone restarts). Select the iPhone as the run destination and press Run.
Check, and tell Mohamed what you saw:
1. The splash shows the new logo, then the game loads.
2. Sound and voices play after the first tap (iOS blocks audio before a tap; that is expected).
3. Play one full story (for example «أصحاب الفيل»): dialogue, the Sheikh's recitation, the quiz.
4. Switch the language in Settings to English, then German, and hear one line in each.
5. Turn on Airplane Mode, force-quit, reopen: the game must still start and a story must still play.
6. Notch / Dynamic Island and the home bar don't cover buttons. Rotating the phone doesn't break the layout.
7. Settings → change graphics quality: a loading screen «بنغيّر جودة الرسوم…» shows, the app reloads and comes back at the same spot.
8. First launch: the native splash (logo) shows for an instant, then the intro video (villagers gather around the circle, the name appears) plays with no white gap and fades into the title; a tap skips it.
If something fails, read the Xcode console, fix it in the web code (`src/`), rebuild (`npm run build && npx cap sync ios`),
and test again.

## 4. Upload the build
1. Run destination: **Any iOS Device (arm64)**.
2. Product → **Archive**. When it finishes, the Organizer opens.
3. **Distribute App → App Store Connect → Upload**, keep the defaults (automatic signing, upload symbols).
4. Wait for the email "The following build has completed processing" (5–30 min).
If the upload says the app record doesn't exist, do step 5 first, then upload again.

## 5. App Store Connect (https://appstoreconnect.apple.com), with Mohamed signed in
**New App** (Apps → +):
- Platform iOS. Name `رحلة مع القرآن` (if taken: `رحلة مع القرآن - قصص للأطفال`).
- Primary language **Arabic**. Bundle ID `com.atharstudio.rehla` (pick it from the list; if missing, create it at
  developer.apple.com → Identifiers, or upload the build once, which registers it). SKU `rehla-ios`. Full Access.

**App Information**
- Subtitle: `قصص القرآن للأطفال في قرية ثلاثية الأبعاد`
- Category: Primary **Education**, Secondary **Games** (Educational). Not the *Kids* category for the first
  release (Kids needs a parental gate before every outside link and extra review); Mohamed can decide later.
- Content rights: the app contains no third-party content that needs rights (the recitation audio is licensed for
  the game; ask Mohamed if Apple asks for proof).
- Age rating questionnaire: everything **None / No**, except "Cartoon or Fantasy Violence": **Infrequent/Mild**
  (stories mention battles and the army of the elephant, nothing is shown in a gory way). Result should be 4+ or 9+.
  "Made for Kids": No.

**Pricing and Availability:** Free, all countries.

**App Privacy** (Privacy Policy URL `https://mohamedjs.github.io/3d-quranic/privacy.html`):
"Do you or your third-party partners collect data from this app?" **No** → **Data Not Collected** (the iPhone
app has telemetry switched off). No tracking.

**Version 1.0.0 page**
- Screenshots: upload `store/ios/01-1290x2796.png` … `06-1290x2796.png` in that order to the **6.9" iPhone** slot, and `store/ios/ipad/01…06-2064x2752.png` to the **13" iPad** slot.
- Promotional text: `قصص الأنبياء والصحابة بصوت الجدة وأهل القرية، والآيات بصوت القارئ، بخمس لغات.`
- Description (Arabic):
```
رحلة مع القرآن… لعبة ثلاثية الأبعاد هادئة يتعرّف فيها أطفالنا على قصص القرآن الكريم بأسلوب قريب من قلوبهم.

🌾 قرية ريفية يتجوّل فيها طفلك
يمشي الطفل بين الحقول والنخيل والبيوت الطينية، ويقابل الجدة والجد وأهل القرية. يسألهم، فيحكون له القصة خطوة بخطوة، ثم يستمع إلى الآيات الكريمة بصوت القارئ.

📚 قصص مختارة
• قصص القرآن: أصحاب الفيل، وقصص من أسباب نزول الآيات
• قصص الأنبياء: نوح، إبراهيم، موسى، يوسف، عيسى، ومحمد ﷺ
• قصص الصحابة: أبو بكر، عمر، عثمان، وعلي رضي الله عنهم

⭐ لماذا ستعجبكم؟
• يتحرّك الطفل ويسأل ويختار بنفسه، فيتعلّم وهو يلعب
• لكل شخصية صوتها المسجّل
• أسئلة بعد كل قصة، وعملات تفتح قصصًا جديدة
• خمس لغات بالأصوات: العربية والإنجليزية والروسية والألمانية والفرنسية
• القصص تعمل بدون إنترنت، والاستماع إلى الآيات يحتاج إلى اتصال
• بدون إعلانات، وكل القصص مجانية. الدفعة الوحيدة اختيارية، للأهل الذين يحبون دعم اللعبة
```
- Keywords: `قرآن,قصص,أطفال,أنبياء,صحابة,إسلامي,تعليمي,Quran,stories,kids,Islamic,prophets`
- Support URL and Marketing URL: `https://3d-quranic.pages.dev`
- Copyright: `2026 Mohamed Mahmoud`
- Build: pick build 1 (1.0.0) once it has processed. Export compliance is already answered (no encryption).
- App Review Information: no sign-in needed. Contact: Mohamed's name, email and phone (he types them).
  Notes:
  the answers in `store/ios/app-review-reply.md` (verses need internet; do not call the app fully offline).

## 6. TestFlight, then review
1. TestFlight → Internal Testing → add Mohamed → install with the TestFlight app on his iPhone and play one story.
2. If all good: on the version page press **Add for Review → Submit**.
3. Review usually takes 1–3 days. Tell Mohamed the status.

## 7. If Apple rejects
Read the guideline number in the Resolution Center. Fix only that, rebuild with **Build 2** (same version 1.0.0),
upload, reply in the Resolution Center, resubmit. Likely ones:
- 4.2 (minimum functionality / "just a website"): reply that the game is fully offline, bundled 3D scenes, audio
  and quizzes, not a web wrapper of a site.
- 2.1 (crash or missing audio): test on a real device again, attach a short screen recording.
- 5.1.1 (privacy): make sure the App Privacy answers above match.

## When you finish
Write a short report for Mohamed in Egyptian Arabic: what was uploaded, the TestFlight result, the review status,
and anything you changed (with commit hashes). Push any code changes to the `ios` branch.

## Telling players about something new (no update needed)

The game reads `public/news.json` from **https://3d-quranic.pages.dev/news.json** each time the title screen
opens and shows the newest message the player has not seen yet, once, in the gold «جديد في الرحلة» card
(`src/game/systems/news.js`). The apps read the Cloudflare copy; the web reads its own copy. Offline or a broken
file: nothing is shown. No push notifications, no Firebase.

To post a message: add an item at the **top** of `items` in `public/news.json`, push it to the branch Cloudflare
Pages deploys (main), and every player sees it the next time they open the game.

```json
{ "items": [
  { "id": "2027-01-yusuf",
    "title": { "ar": "قصة جديدة: سيدنا يوسف!", "en": "New story: Prophet Yusuf!" },
    "text":  { "ar": "نزلت قصة سيدنا يوسف عليه السلام. حدِّث اللعبة عشان تسمعها مع الجدة.", "en": "…" },
    "minVersion": { "ios": "1.0.2", "android": "2.2.0" },
    "from": "2027-01-10", "until": "2027-02-10" }
] }
```

- `id` must be new each time (a player sees each id once). `title`/`text` per language (ar, en, ru, de, fr; missing ones fall back to en, then ar).
- `minVersion` (optional): players on an older app get «حدِّث اللعبة» (opens App Store / Google Play) and «لاحقًا». Leave it out for news that needs no update.
- `from` / `until` (optional): show only between those days. `platforms` (optional): `["ios", "android", "web"]`.
- Keep `public/_headers` `/news.json` rule (no-cache + `Access-Control-Allow-Origin: *`): the apps cannot read the file without it.
