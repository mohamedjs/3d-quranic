# 057: iPhone 1.0.3 with «ادعم اللعبة»

Branch `ios-support` = `ios-speed` (faster loading, language choice on the first start) + the optional payment from
`docs/056-support-the-game.md`. The girl hero is not in this branch. Version **1.0.3**, build **3** (1.0.2 is live).

## How it works on iPhone
- Same product id as Android, **`support_game`**, type **Consumable**. Same screen: Settings → last row → question for
  parents → pay. The row stays hidden until the App Store returns the product and its price.
- `@capgo/native-purchases` 8.11.2 finishes each transaction itself. iOS reports "User cancelled" and "Transaction
  pending" as messages without codes; `src/game/systems/support.js` handles both.
- Nothing is collected by us, so App Privacy stays **Data Not Collected**.

## A. App Store Connect
Mohamed does 1–3 himself (agreement, bank, tax and terms are never done for him).
1. Business: Paid Apps Agreement, bank and both U.S. tax forms are **Active** (2026-12-23).
2. Bank account currency must be **USD** (it was saved as EGP; editable once processing ends).
3. Enrol in the App Store Small Business Program (15% commission).
4. App → Monetization → In-App Purchases → **+** → Consumable. Reference name `Support the game`, product ID
   `support_game` (it can't be changed or reused later). Price: US **$20.00** (base), Egypt **99.99 EGP** (fixed),
   other countries as Apple converts. **Created 2026-12-23** (Apple ID 6851311091) with the prices and names below.
   Available in all countries since 2026-12-23. 1.0.3 was pulled from review the same day, to test the payment on
   TestFlight and resubmit it **together with** `support_game`.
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

## Rating (build 3)
- `src/game/systems/review.js`: Apple's stars sheet after a finished story (replays count), then every 3 new stories.
  Never on launch or on a timer. Apple shows it at most 3 times a year and **never in TestFlight**. Native side:
  `ReviewPlugin` in `ios/App/App/SceneDelegate.swift`.
- Settings → «قيّم اللعبة» → straight to the App Store's write-a-review page.
- 1.0.3 now ships with the payment (2026-12-23): store texts in ar/en/ru, review notes and the product's review
  screenshot are saved, the new privacy page is live, and both were submitted together on 2026-12-23 at 20:57.
- 1.0.3 with the payment went live on the App Store on 2026-12-24.
