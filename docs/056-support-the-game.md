# 056 — «ادعم اللعبة»: one-time support payment through Google Play (Android only)

Worktree `/var/www/html/old/3d-quranic-support`, branch `feat/support-game` (from `android-girl-speed`).
A parent can pay a one-time amount (100 EGP in Egypt, about $5 elsewhere; Google Play decides the price from the
Play account's country). Nothing is unlocked. It can be paid again later. Children play this game, so it is quiet:
no pop-ups, no text aimed at the child, no game coins or points anywhere near it.

`@capgo/native-purchases` is already installed at exactly `8.11.2` (keep it; 9.x needs Capacitor 9).
Do not touch versionCode/versionName, keystores, or upload anything.

## Files
1. `src/game/systems/support.js` (new): the only file that talks to the plugin.
   - `export const PRODUCT_ID = 'support_game'`.
   - `supportAvailable()`: true only when `window.Capacitor?.getPlatform?.() === 'android'` (NOT isNativePlatform: iOS
     and the web must never show it), or in dev with the fake below.
   - `loadProduct()` → `{ price }` (the plugin's `priceString`) or `null` on any failure. `getProduct` with
     `productType: 'inapp'`. Never hardcode a price.
   - `buy()` → `'paid' | 'cancelled' | 'pending' | 'error'`; never throws. `purchaseProduct({ productIdentifier,
     productType: 'inapp', quantity: 1, isConsumable: true })`; this consumes the purchase, so it can be bought again.
     Error codes: `USER_CANCELED` → cancelled, `PURCHASE_PENDING` → pending, `ITEM_ALREADY_OWNED` → run
     `finishLeftovers()` and retry once, else error. Check the codes in the plugin's `BillingResponseCodes.java`.
   - `finishLeftovers()`: `getPurchases({ productType: 'inapp' })`; for our product with `purchaseState === '1'`
     (PURCHASED) call `consumePurchase({ purchaseToken })`. Leave PENDING ones alone. Swallow errors. Without this
     Google refunds an unfinished payment after 3 days.
   - Load the plugin with a dynamic `import()`. NEVER return the plugin proxy from an async function or a `then`:
     Capacitor proxies look like promises and hang (see the comment in `saveBackup.js`).
   - Dev fake: only under `import.meta.env.DEV`, with `?support=paid|cancelled|pending|error|none` in the URL
     (`none` = product missing). It must be gone from the production bundle.
   - No telemetry events, no storage, no logging of tokens or order ids.
2. `src/main.jsx`: once, some seconds after start on Android, run `finishLeftovers()` in the background.
3. `src/game/ui/ui.js`:
   - In `settings()`, a row as the last thing before the red reset button. Rendered `hidden`; revealed only after
     `loadProduct()` returns a product. So there is never a dead button (offline, or product not created yet).
     A heart badge (`si('heart', 'coral')`), the label, and a `type="button"` button.
   - The button opens a separate overlay card. Do NOT call `openPanel` from it: that overwrites `this.closePanel` and
     the Settings promise never resolves. Instead save `this.closePanel`, replace it with one that closes the card
     and restores the saved one. Then Escape and the Android back button (`game.js` ~422) close the card first and
     Settings second. The card must live OUTSIDE the settings `<form>`, whose `onchange` saves settings.
   - Steps in the card: (a) parents' question: a random `a × b`, both 6–9, with four answer buttons, no keyboard;
     a wrong answer gives a new question; Arabic digits in Arabic (`arDigits`). (b) short text + a pay button with
     Google's price. (c) result: paid → thanks; pending → the pending line; error → the error line and the pay
     button again; cancelled → back to (b) silently. Disable the pay button while Google's sheet is open.
     If the card was closed meanwhile, do nothing on the result.
   - Do not use the `coin` icon, `reward()`, points or medals.
4. `src/game/ui/clay.css` (or `style.css`, wherever the settings rows and the news card are styled): match the
   existing clay cards. RTL and LTR, works at 360×640.
5. `public/ui/icons.svg`: add `i-heart` in the style of the others if it is missing.
6. `public/privacy.html`: replace the "no in-app purchases" sentence in Arabic and English. Say: no ads and no
   third-party advertising or tracking tools; the only payment is an optional «Support the game» payment for parents
   in the Android app, nothing in the game depends on it, Google Play handles it and we never see card details.
   Keep the Egyptian Arabic tone of the page.
7. `android/`: whatever `npx cap sync android` changes in tracked files.

## Strings (add to all five languages in STR)
| key | ar | en | ru | de | fr |
|---|---|---|---|---|---|
| supRow | ادعم اللعبة | Support the game | Поддержать игру | Das Spiel unterstützen | Soutenir le jeu |
| supOpen | للأهل | For parents | Для родителей | Für Eltern | Pour les parents |
| supGate | سؤال للأهل | A question for parents | Вопрос для родителей | Eine Frage für Eltern | Une question pour les parents |
| supText | دفعة اختيارية لمرة واحدة تساعدنا على تطوير اللعبة. كل القصص متاحة بدونها. | An optional one-time payment that helps us improve the game. Every story is available without it. | Необязательный разовый платёж, который помогает развивать игру. Все истории доступны и без него. | Eine freiwillige einmalige Zahlung, die uns hilft, das Spiel zu verbessern. Alle Geschichten gibt es auch ohne sie. | Un paiement unique et facultatif qui nous aide à améliorer le jeu. Toutes les histoires restent accessibles sans lui. |
| supPay | ادعم بـ {price} | Support with {price} | Поддержать: {price} | Mit {price} unterstützen | Soutenir : {price} |
| supThanks | شكرًا لدعمكم! | Thank you for your support! | Спасибо за поддержку! | Danke für eure Unterstützung! | Merci pour votre soutien ! |
| supPending | الدفع قيد الانتظار، وسيكتمل من Google Play. | The payment is pending. Google Play will complete it. | Платёж ожидает завершения в Google Play. | Die Zahlung steht noch aus. Google Play schließt sie ab. | Le paiement est en attente. Google Play le finalisera. |
| supError | لم يتم الدفع. حاول مرة أخرى. | The payment did not go through. Please try again. | Платёж не прошёл. Попробуйте ещё раз. | Die Zahlung hat nicht geklappt. Bitte versuche es erneut. | Le paiement n’a pas abouti. Réessayez. |

Never use the words donation / تبرع / صدقة. Wrap the price in `<bdi>` and escape it.

## Checks (report each result)
- `npm run build` passes; `grep -r "support=" dist/assets` style check shows the dev fake is not in the bundle.
- `npx cap sync android`, then `cd android && ANDROID_HOME=/home/mohamed/Android ./gradlew --no-daemon assembleDebug`
  (write `android/local.properties` with `sdk.dir=/home/mohamed/Android`; no keystore needed). The merged manifest
  contains `com.android.vending.BILLING`.
- `git status --short`: only the files above.
