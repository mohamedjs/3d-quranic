#!/usr/bin/env python3
"""Import generated voice clips into the game.
   python3 tools/voice_import.py <folder-with-wavs> [--no-post] [--lang=en|ru]   (--no-post: OmniVoice clones, no Habibi pitch/tempo filters)
   Each wav is named like tools/voice_lines.json ids with '/' → '__' (e.g. people-of-the-elephant__farmer-1a2b3c4d5e.wav).
   → public/audio/<enc>/<speaker>-<hash>.mp3 (mono, 24 kHz, 48 kbps) + public/audio/manifest.json {text: path}
   --girl: the girl hero's takes (tools/voice_lines_girl.json or tools/voice_lines_girl_<lang>.json) under speaker keys
   {"<enc>/<speaker>|<text>": path}, so the boy's takes of the same words stay as they are."""
import json, os, sys, subprocess
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = sys.argv[1]
LANG = next((a.split('=')[1] for a in sys.argv if a.startswith('--lang=')), 'ar')   # --lang=en|fr|de|ru
GIRL = '--girl' in sys.argv
fname = ('voice_lines_girl.json' if LANG == 'ar' else f'voice_lines_girl_{LANG}.json') if GIRL else ('voice_lines.json' if LANG == 'ar' else f'voice_lines_{LANG}.json')
lines = json.load(open(os.path.join(ROOT, 'tools', fname)))
ONLY = next((set(a.split('=', 1)[1].split(',')) for a in sys.argv if a.startswith('--only=')), None)   # --only=ID,ID: just these lines
if ONLY: lines = [L for L in lines if L['id'] in ONLY]
voices = json.load(open(os.path.join(ROOT, 'tools/voices.json')))
mpath = os.path.join(ROOT, 'public/audio/manifest.json')
manifest = json.load(open(mpath)) if os.path.exists(mpath) else {}
done = 0
for L in lines:
    base = os.path.join(src, L['id'].replace('/', '__'))
    wav = next((base + x for x in ('.wav', '.mp3') if os.path.exists(base + x)), None)
    if not wav: continue
    rel = 'audio/' + L['id'] + '.mp3'; out = os.path.join(ROOT, 'public', rel)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    post = 'anull' if '--no-post' in sys.argv else (voices.get(L['speaker'], {}).get('post') or 'anull')
    af = f"silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,{post},areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse" + ("" if "--no-post" in sys.argv else ",loudnorm=I=-18:TP=-2")
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', af, '-ac', '1', '-ar', '24000', '-b:a', '48k', out], check=True)
    # several people say «أحسنتِ!»: each story looks it up under its own speaker; the narrator has no speaker key
    if not GIRL or L['speaker'] == 'narrator': keys = [L['text']]
    else: keys = [f"{enc}/{L['speaker']}|{L['text']}" for enc in L.get('encs', [L['enc']])]
    for k in keys: manifest[k] = rel
    done += 1
json.dump(manifest, open(mpath, 'w'), ensure_ascii=False, indent=0)
print('imported', done, 'of', len(lines), '→ manifest entries', len(manifest))
