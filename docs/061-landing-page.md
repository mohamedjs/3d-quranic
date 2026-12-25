# 061 Landing page with the App Store and Google Play links

Work only in the worktree `/var/www/html/old/3d-quranic-landing` (branch `feat/landing-page`, from origin/main).
Read the skill `~/.claude/skills/landing-notebook/SKILL.md` first and follow its design system.

## Build
- `public/get.html`, one self-contained static page (inline CSS/JS), served at `/get`. Assets in `public/landing/`.
  Same pattern as `public/iphone.html`. Do not touch any other page, game code, or `_headers`.
- Phone first (most visitors come from Instagram/TikTok in-app browsers), good at 360, 390, 768 and 1440 px.
- Above the fold on a 390x844 phone: logo, name «رحلة مع القرآن», one line of what it is, and both store buttons.
  On iPhone show App Store first, on Android show Google Play first, desktop shows both plus a small "play in the browser" link.
- Links:
  - App Store: https://apps.apple.com/app/id6847266682
  - Google Play: https://play.google.com/store/apps/details?id=com.atharstudio.rehla
  - Browser: https://3d-quranic.pages.dev/
- `const ANDROID_LIVE = false;` at the top of the script. false: the Android button reads «قريبًا على Google Play»
  (translated), is not a link, and is greyed. true: a normal link. Test both states. Leave it false.
- Languages: ar (default, RTL), en, de, fr, ru. Pick from `?lang=`, else the browser language, else ar. Visible language switch.
  Egyptian Arabic copy. French follows docs/french-style.md on branch feat/german. No em dashes.
- Sections: hero, 3 or 4 real game screenshots, what the child does (walk the village, live the story, answer a question,
  hear the verses recited by Sheikh al-Minshawi), short note for parents (free; voices are made with AI), store buttons again,
  footer with a link to `/privacy`.
- Be truthful: the iPhone version in the store is older. Do NOT mention the number of stories, playing as a girl, or anything new.
  No ratings, download counts, testimonials or "no ads / no data" claims unless `public/privacy.html` says so.
- Logo: `/mnt/data/motion-graphic/product-videos/rehla/brand/logo-1024.png` (never video/img/logo.png). Resize to webp.
- Screenshots: real frames of the game from the store screenshots (docs/040) or `ad-v9-ar-stores/source`; boy player only,
  no burned-in ad captions, webp, under 120 KB each. Whole page under 900 KB.
- Open Graph title, description and a 1200x630 image `public/landing/og.jpg` with absolute https://3d-quranic.pages.dev URLs.
- No analytics, no cookies, no external scripts. Fonts self-hosted or system. Respect prefers-reduced-motion.

## Check
- `npm install` here (never symlink node_modules; copy root package-lock.json first), `npm run build`, and confirm `dist/get.html`
  exists and the service worker config does not serve the game shell for `/get` or precache the landing images.
- Playwright screenshots into `/mnt/data/renders/landing/`: ar at 360, 390, 1440; en, de, fr, ru at 390; ANDROID_LIVE=true ar 390.
  Check no horizontal scroll, no console errors, no missing files, buttons at least 44 px high.
- Commit on the branch (no push). Commit message ends with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Report: files, page weight, check results, anything not done.
