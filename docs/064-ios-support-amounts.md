# 064: iPhone 1.0.5 with four support amounts

The single $20 «ادعم اللعبة» becomes four amounts, and a heart opens it from the title screen and the game screen.
Version **1.0.5**, build **5**. Same plugin and same iPhone behaviour as `docs/057-ios-support-the-game.md`.

## A. App Store Connect (saved 2026-12-31, not submitted)
All four are **Consumable**, in all 175 countries, with names and descriptions in ar, en-US, ru, de and fr, a review
screenshot and review notes. Status: **Prepare for Submission**.

| Product ID | Apple ID | US price (base) | Egypt |
|---|---|---|---|
| `support_2` | 6854800221 | $1.99 | E£119.99 |
| `support_5` | 6854800197 | $4.99 | E£299.99 |
| `support_10` | 6854798006 | $9.99 | E£599.99 |
| `support_20` | 6854800257 | $19.99 | E£1,199.99 |

Keep `support_game` (Approved): the released app uses it, and the new one falls back to it if the store returns none of
the four.

## B. Build on the Mac
Uzbek is already merged into `feat/support-tiers`; build that branch.
```bash
git fetch origin
git checkout feat/support-tiers
git pull
npm ci
npm run build      # VITE_ALL_STORIES must not be set
npx cap sync ios
npx cap open ios
```
Xcode: target App, check version **1.0.5** build **5** and the team. Any iOS Device (arm64) → Product → Archive →
Distribute App → App Store Connect → Upload.

## C. Test with TestFlight (payments there are not real)
1. The heart is on the title screen and the game screen, and Settings has the row "Support the game".
2. Wrong answer → a new question. Right answer → **four** amounts with Apple's prices. Only one amount means the store
   returned none of the four (new products can take a few hours to appear).
3. Pay **each of the four** amounts → "Thank you" every time.
4. Pay one of them **again** right away → it works again (consumable).
5. Cancel Apple's sheet → back to the amounts, with no error.
6. Try it in Arabic too, and close the card with ✕.

## D. Send for review (the owner does this)
1. New version 1.0.5. Update What's New to mention the amounts.
2. On the version page, add all four purchases under In-App Purchases, so they go in the **same submission**.
3. Review notes: `Tap the heart on the title screen or the game screen (or Settings, last row "Support the game"),
   answer the multiplication question for parents, choose an amount. Optional consumable tip to the developer. It
   unlocks nothing; every story is free.`
