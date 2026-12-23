# 057: iPhone 1.0.3 with «ادعم اللعبة»

Branch `ios-support` = `ios-speed` (faster loading, language choice on the first start) + the optional payment from
`docs/056-support-the-game.md`. The girl hero is not in this branch. Version **1.0.3**, build **2** (1.0.2 is live).

## How it works on iPhone
- Same product id as Android, **`support_game`**, type **Consumable**. Same screen: Settings → last row → question for
  parents → pay. The row stays hidden until the App Store returns the product and its price.
- `@capgo/native-purchases` 8.11.2 finishes each transaction itself. iOS reports "User cancelled" and "Transaction
  pending" as messages without codes; `src/game/systems/support.js` handles both.
- Nothing is collected by us, so App Privacy stays **Data Not Collected**.

## A. App Store Connect
Mohamed does 1–3 himself (agreement, bank, tax and terms are never done for him).
1. Business: Paid Apps Agreement **Active**. As of 2026-12-22 it is "Pending User Info": bank in processing, U.S. tax form missing.
2. Bank account currency must be **USD** (it was saved as EGP; editable once processing ends).
3. Enrol in the App Store Small Business Program (15% commission).
4. App → Monetization → In-App Purchases → **+** → Consumable. Reference name `Support the game`, product ID
   `support_game` (it can't be changed or reused later). Price: Egypt the price point closest to 100 EGP, US 4.99,
   other countries as Apple converts. All countries.
   - ar: `ادعم اللعبة` / `دفعة اختيارية لدعم تطوير اللعبة`
   - en: `Support the game` / `Optional payment to support the game`
   - ru: `Поддержать игру` / `Необязательный платёж для поддержки`
   - Add a screenshot of the payment card for review. Never write "donation", «تبرع» or «صدقة».

## B. Build on the Mac
```bash
git fetch origin
git checkout ios-support
git pull
npm ci
npm run build
npx cap sync ios
npx cap open ios
```
Xcode: target App, check version 1.0.3 build 1 and the team. Let it resolve packages (`CapgoNativePurchases` is new).
Any iOS Device (arm64) → Product → Archive → Distribute App → App Store Connect → Upload.

## C. Test with TestFlight (payments there are not real)
Install 1.0.3 from TestFlight, then:
1. The row shows at the end of Settings with Apple's price. If not: the agreement isn't Active, or the product is missing details.
2. Wrong answer → a new question. Right answer → the pay button.
3. Pay → «شكرًا لدعمكم!». Pay **again** right away → it works again.
4. Cancel Apple's sheet → back to the pay button, with no error.
5. Play one story with sound; try a restart and airplane mode.

## D. Send for review
1. New version 1.0.3. Texts: `store/ios/listing-en-ru.md`, and the Arabic description in `IOS_MAC_GUIDE.md`. The old
   description and promotional text say "no purchases" in all three languages: replace them.
   Arabic What's New: `اللعبة بتفتح أسرع، وتقدر تختار لغتك من أول مرة، وفيه دفعة اختيارية للأهل لدعم اللعبة من الإعدادات.`
2. Publish the updated privacy page first (it still says there are no purchases on the live site).
3. Add the `support_game` purchase to the **same submission** as 1.0.3; the first purchase can't be reviewed alone.
4. Review notes: `Settings (gear on the title screen) → last row "Support the game" → "For parents" → answer the
   multiplication question → pay. It is an optional consumable tip to the developer. It unlocks nothing; every story is free.`

## Rating (build 2)
- `src/game/systems/review.js`: Apple's stars sheet after a finished story (replays count), then every 3 new stories.
  Never on launch or on a timer. Apple shows it at most 3 times a year and **never in TestFlight**. Native side:
  `ReviewPlugin` in `ios/App/App/SceneDelegate.swift`.
- Settings → «قيّم اللعبة» → question for parents → the App Store's write-a-review page.
- 1.0.3 goes out before the Paid Apps Agreement is active and before `support_game` exists, so the payment row stays
  hidden and the store texts do not mention a payment. When both are ready, submit the purchase with the next version.
