# Record the voices of the seven new stories (Gemini Helium)

You are the recorder. The texts, voices and scripts are final: do not edit any file, do not commit, do not push.

- Folder: `/var/www/html/old/3d-quranic-stories/tools/voice_studio_new_seven` (138 takes in `batches.json`: ar, en, ru, fr, de; boy and girl).
- Recording happens in Google AI Studio (https://aistudio.google.com/generate-speech, model "Gemini 3.8 Flash TTS") in Mohamed's Chrome on 127.0.0.1:9222, on the profiles that are already signed in. The script picks the voice, pastes the text, generates and downloads each take.

## Do
1. `npm run status`. If the service is `active`, someone is already recording: do not start another run.
2. `npm run record` once. It starts `rehla-seven-voices.service`, which records on the three accounts, checks every take with Whisper, records bad takes again once, imports, builds and pushes the preview.
3. Run `npm run status` every few minutes until the service is `inactive`.
4. If takes are left because of one account's page error (not quota), start it once more.

## Never
- Never sign in or out, switch accounts, read cookies or tokens, or pass a CAPTCHA, new terms, password or 2FA prompt. If one appears, stop and report it.
- Never use another voice engine, an API key or a paid plan. If the quota is out on all accounts, stop and report the reset time.
- Never touch other Chrome tabs, other folders or other services.

## Report
Takes recorded / left, the quota or blocker messages seen (exact words), and the ids that failed the check.
