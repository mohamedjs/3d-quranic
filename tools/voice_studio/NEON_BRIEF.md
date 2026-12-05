# Brief for Neon: record the game voices with Gemini TTS in AI Studio

Project: `/var/www/html/old/3d-quranic` (branch `gemini-studio-voices`). Work only inside
`tools/voice_studio/`. Do not touch `public/`, `src/`, git, or any other file.

## What to make
`tools/voice_studio/batches.json` lists 156 takes (`id`, `lang`, `voice`, `style`, `text`).
The text for each take is also in `tools/voice_studio/batches/<id>.txt`.
For each take, generate speech in Google AI Studio and save the audio to
`tools/voice_studio/takes/<id>.wav` (keep whatever format the page downloads and use its real
extension, for example `.wav`; never rename an mp3 to .wav).

## Where: Mohamed's own Chrome on http://127.0.0.1:9222
- Connect with `playwright-core` (already installed in `tools/voice_studio/node_modules`):
  `chromium.connectOverCDP('http://127.0.0.1:9222')`, then use the existing context
  (`browser.contexts()[0]`) and open **one** new tab with `context.newPage()`.
- Page: `https://aistudio.google.com/generate-speech`.
- Never close other tabs, never call `browser.close()`, and close only your tab at the end.
- Never sign in, sign out or switch accounts. Never read cookies, tokens or profile files.
  Never create an API key or project, and never open billing.
- **Stop and report** if a password, 2FA, CAPTCHA, terms to accept, or a quota/limit message appears.

## Settings for every take
- Mode: **single speaker**.
- Model: the newest free **Gemini Flash TTS** (it was "Gemini 3.8 Flash TTS" on 2026-12-02). Same model for every take.
- Voice: the take's `voice` field (Iapetus, Aoede, Leda, Vindemiatrix, Algenib, Charon, Sulafat, Mako).
- Style instructions: the take's `style` field, exactly.
- Text: the take's `text` field, exactly (paragraphs separated by one empty line). Nothing added.
- Temperature: leave the default.
- Run it, wait for the audio to finish, then get the audio with the page's own **Download** button
  (`page.waitForEvent('download')` → `download.saveAs(...)`).

## Step 1 (this run): build the recorder and test it on two takes
1. Write `tools/voice_studio/record.mjs`:
   - `node record.mjs <id> [<id> ...]` records those takes; `node record.mjs --all` records every
     take in `batches.json` that has no file in `takes/` yet, in file order (Arabic first).
   - One tab for the whole run, reused for every take. Wait ~5 s between takes.
   - After each take, print `✓ <id> <seconds>s` or `✗ <id> <reason>`. On a page error, retry that
     take up to 2 more times. If the page shows a quota / rate limit message, print it, stop the run,
     and exit with code 3 (the run will be continued later).
   - Write a short log of every run to `tools/voice_studio/record.log`.
2. Test it on exactly these two takes:
   `ar__companions-of-the-cave__sheikh__01` and `en__companions-of-the-cave__sheikh__01`.
3. Report back: the two saved files and their length (`ffprobe`), what the page looked like (the
   model name you chose, where the voice and style fields are), anything that needed a workaround,
   and any usage/limit numbers the page shows. Do **not** record any other take in this run.

## Step 2: record the remaining takes on the second Google account
The first account (Chrome `Profile 3`) hit `HTTP 429 Too Many Requests` after 48 takes. Mohamed asked to
continue on his other account, `mohamed7elm12@gmail.com` (Chrome `Profile 4`, same Chrome on port 9222).
Chrome does not let CDP open tabs in another profile, so Claude already opened ONE tab for you in that
profile at `https://aistudio.google.com/generate-speech`. Playwright sees it in `browser.contexts()[0].pages()`.

1. Add an option to `record.mjs`: `--attach <email>`. With it, do NOT call `context.newPage()`. Instead use
   the existing page whose URL starts with `https://aistudio.google.com/` and whose account button
   (`[aria-label*="@"]`, e.g. "Google Account: mohamed mahmoud (mohamed7elm12@gmail.com)") contains `<email>`.
   If there is no such page, exit with code 2 and say so. Before every take, check the account label still
   contains `<email>`; if not, stop (exit 2). Keep the tab open at the end (do not close it) when `--attach` is used.
   Everything else (navigation per take, 429 → exit 3, retries, log) stays as it is. Log the account email in RUN START.
2. Run: `node record.mjs --all --attach mohamed7elm12@gmail.com` (it skips the 50 takes already in `takes/`).
3. If it stops on 429 again, stop and report how many takes were recorded. Do not switch to any other account.
4. Report: takes recorded, failures and their reasons, and the final count of files in `takes/` (target 156).
