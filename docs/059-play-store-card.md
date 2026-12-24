# 059: Google Play card for Android players on the website
Status: Ready
Worktree `/var/www/html/old/3d-quranic-playcard`, branch `feat/play-store-card` (from `origin/main`). Do NOT commit or push; touch no other worktree
and nothing in `docs/`. This will be a pull request that stays unmerged until the game is public on Google Play.

Goal: Android phones and tablets in the browser (or the installed web app) get the same card iPhone players get today for the App Store.
- `src/pwa/pwa.js`: export `PLAY_URL = 'https://play.google.com/store/apps/details?id=com.atharstudio.rehla'` and `isAndroid()` (user agent has
  `Android`, not the native app). Turn the existing iPhone block into ONE helper used by both platforms (`{ url, title, text, go, track }`): same
  moment (after loading and after the language choice, on every open and every return), same look, same close. No copy of the block.
- iPhone behaviour, texts and tracking stay exactly as they are.
- On Android this card replaces the automatic «install the web app» popup (never both). `btn-install` and the Settings install row stay.
- Desktop: nothing changes. Android and iPhone native apps: no card.
- `src/game/ui/ui.js` strings in all five languages (German „Google Play“, etc.):

| key | ar | en | ru | de | fr |
|---|---|---|---|---|---|
| playTitle | «رحلة مع القرآن» بقت على الأندرويد! | Quran Journey is now on Android! | «Путешествие с Кораном» теперь на Android! | „Reise mit dem Koran“ gibt es jetzt für Android! | « Voyage avec le Coran » est maintenant sur Android ! |
| playText | نزّل التطبيق من Google Play: أسرع، وتفتحه بلمسة. | Get the app from Google Play: faster, and one tap to open. | Скачай приложение в Google Play: быстрее и открывается одним касанием. | Hol dir die App bei Google Play: schneller und mit einem Tipp geöffnet. | Télécharge l’app sur Google Play : plus rapide, et elle s’ouvre d’un geste. |
| playGo | حمّلها من Google Play | Get it on Google Play | Скачать в Google Play | Bei Google Play laden | Télécharger sur Google Play |

- `src/telemetry.js`: the database accepts only the existing kinds, so reuse kind `appstore` with detail `play-shown` / `play-tap` / `play-close`
  (max 12 characters). Update the comment. No database change.
- `clay.css`: reuse the `.appstore` look.
Checks: `npm ci` (real install, no symlink), `npm run build`; own headless Chromium (not port 9222) with an Android phone, an iPhone and a desktop
user agent: Android sees only the Play card with the right link, iPhone only the App Store card, desktop neither; ✕ closes it; it returns when the page is
hidden and shown again. All five languages fit at 360x640. Screenshots to `/mnt/data/renders/play-card/`. Report real output.
