#!/usr/bin/env python3
"""Import generated voice clips into the game.
   python3 tools/voice_import.py <folder-with-wavs> [--no-post] [--lang=en|ru]   (--no-post: OmniVoice clones, no Habibi pitch/tempo filters)
   Each wav is named like tools/voice_lines.json ids with '/' → '__' (e.g. people-of-the-elephant__farmer-1a2b3c4d5e.wav).
   → public/audio/<enc>/<speaker>-<hash>.mp3 (mono, 24 kHz, 48 kbps) + public/audio/manifest.json {text: path}
   --girl: the girl hero's takes (tools/voice_lines_girl.json or tools/voice_lines_girl_<lang>.json) under speaker keys
   {"<enc>/<speaker>|<text>": path}, so the boy's takes of the same words stay as they are.
   --stories=ID,ID: new stories, the boy's and the girl's takes together (tools/studio_batches.py --stories). Every line gets
   its "<enc>/<speaker>|<text>" keys, the plain text key only when it is free: no existing take is ever replaced.
   Lines the same speaker already says in another story are pointed at that take."""
import json, os, sys, subprocess
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = sys.argv[1]
LANG = next((a.split('=')[1] for a in sys.argv if a.startswith('--lang=')), 'ar')   # --lang=en|fr|de|ru|uz
GIRL = '--girl' in sys.argv
fname = ('voice_lines_girl.json' if LANG == 'ar' else f'voice_lines_girl_{LANG}.json') if GIRL else ('voice_lines.json' if LANG == 'ar' else f'voice_lines_{LANG}.json')
lines = json.load(open(os.path.join(ROOT, 'tools', fname)))
STORIES = next((a.split('=', 1)[1].split(',') for a in sys.argv if a.startswith('--stories=')), None)
if STORIES:
    enc = {e['id']: e for e in json.load(open(os.path.join(ROOT, 'public/data/encounters.json')))['encounters'] if e['id'] in STORIES}
    host = lambda e: e.get('host')
    uses = {}                                                      # (speaker, text) -> stories that say it
    for e in enc.values():
        for s in e['steps']:
            if s['type'] not in ('say', 'choice', 'question'): continue
            sp = s.get('speaker') or host(e)
            say = [(sp, s)] if sp != 'player' or s['type'] == 'say' else []
            for o in s.get('options', []):
                if s['type'] == 'choice': say.append(('player', o))
                say += [(r.get('speaker') or host(e), r) for r in o.get('reply') or []]
            say += [(sp, s[f]) for f in ('hint', 'praise') if isinstance(s.get(f), dict)]
            for who, o in say: uses.setdefault((who, o[LANG]), set()).add(e['id'])
    narration = {e['narration'][LANG] for e in enc.values()}
    boy = [{**L, 'encs': sorted(uses[(L['speaker'], L['text'])]) if L['speaker'] != 'narrator' else []} for L in json.load(open(os.path.join(ROOT, 'tools', fname.replace('_girl', ''))))
           if (L['speaker'], L['text']) in uses or (L['speaker'] == 'narrator' and L['text'] in narration)]
    girl = json.load(open(os.path.join(ROOT, 'tools', 'voice_lines_girl.json' if LANG == 'ar' else f'voice_lines_girl_{LANG}.json')))
    girl = [L for L in girl if set(L['encs']) & set(enc) or (L['speaker'] == 'narrator')]
    lines = boy + [{**L, 'girl': True} for L in girl]
ONLY = next((set(a.split('=', 1)[1].split(',')) for a in sys.argv if a.startswith('--only=')), None)   # --only=ID,ID: just these lines
if ONLY: lines = [L for L in lines if L['id'] in ONLY]
voices = json.load(open(os.path.join(ROOT, 'tools/voices.json')))
mpath = os.path.join(ROOT, 'public/audio/manifest.json')
manifest = json.load(open(mpath)) if os.path.exists(mpath) else {}
done = reused = 0
missing = []
for L in lines:
    if STORIES:
        keys = [f"{e}/{L['speaker']}|{L['text']}" for e in L['encs'] if e in enc] if L['speaker'] != 'narrator' else []
        if L['speaker'] == 'narrator' or not L.get('girl'): keys.append(L['text'])
        if all(k in manifest for k in keys): continue
        name = os.path.basename(L['id'])                           # <speaker>-<hash of the text>: the same words by the same voice
        old = next((v for v in manifest.values() if isinstance(v, str) and os.path.basename(v.split('?')[0]) == name + '.mp3' and v.startswith('audio/' + (LANG + '/' if LANG != 'ar' else ''))), None)
        if old:
            for k in keys: manifest.setdefault(k, old)
            reused += 1; continue
    base = os.path.join(src, L['id'].replace('/', '__'))
    wav = next((base + x for x in ('.wav', '.mp3') if os.path.exists(base + x)), None)
    if not wav:
        missing.append(L['id'])
        continue
    rel = 'audio/' + L['id'] + '.mp3'; out = os.path.join(ROOT, 'public', rel)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    post = 'anull' if '--no-post' in sys.argv else (voices.get(L['speaker'], {}).get('post') or 'anull')
    af = f"silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,{post},areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse" + ("" if "--no-post" in sys.argv else ",loudnorm=I=-18:TP=-2")
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', af, '-ac', '1', '-ar', '24000', '-b:a', '48k', out], check=True)
    # several people say «أحسنتِ!»: each story looks it up under its own speaker; the narrator has no speaker key
    if STORIES:
        for k in keys: manifest.setdefault(k, rel)
        done += 1; continue
    if not GIRL or L['speaker'] == 'narrator': keys = [L['text']]
    else: keys = [f"{enc}/{L['speaker']}|{L['text']}" for enc in L.get('encs', [L['enc']])]
    for k in keys: manifest[k] = rel
    done += 1
json.dump(manifest, open(mpath, 'w'), ensure_ascii=False, indent=0)
print('imported', done, 'of', len(lines), '→ manifest entries', len(manifest))
if STORIES: print('reused', reused, '· still missing', len(missing), *missing, sep='\n  ' if missing else ' ')
