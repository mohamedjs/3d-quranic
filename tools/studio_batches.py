#!/usr/bin/env python3
"""Split the game's dialogue lines into short takes for Gemini TTS in AI Studio (generate-speech page).

    python3 tools/studio_batches.py            # Arabic: every line · English/Russian: only lines with no voice yet
    python3 tools/studio_batches.py --lang=de --studio=tools/voice_studio_de   # one language into its own studio folder
    python3 tools/studio_batches.py --girl     # the girl hero's Arabic lines (tools/voice_lines_girl.json) → tools/voice_studio_girl
    python3 tools/studio_batches.py --girl --lang=en   # girl hero lines for en/fr/de/ru/uz → tools/voice_studio_girl_<l>
    python3 tools/studio_batches.py --girl --only=ID,ID   # only these lines, one take per speaker (ar__fix__<speaker>__01),
                                                          # added to batches.json next to the takes already there
    python3 tools/studio_batches.py --stories=ID,ID --studio=tools/voice_studio_new_seven   # new stories only: every spoken line
                                                          # that has no take yet, all five languages, for the boy and the girl

One take = one story + one speaker, at most MAX_LINES lines / MAX_CHARS characters, read in ONE voice.
→ tools/voice_studio/batches.json   [{id, lang, enc, speaker, voice, style, lines:[{id, text}], text}]
  tools/voice_studio/batches/<id>.txt   the exact text to paste (one line per paragraph)
The recorded take goes to tools/voice_studio/takes/<id>.wav; tools/studio_split.py cuts it into lines.
"""
import json, re, shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
import sys
ARG = lambda k: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), None)
GIRL = '--girl' in sys.argv
STORIES = ARG('stories').split(',') if ARG('stories') else None
LANGS = (ARG('lang').split(',') if ARG('lang') else ['ar', 'en', 'ru', 'fr', 'de', 'uz']) if STORIES else (ARG('lang').split(',') if ARG('lang') else ['ar']) if GIRL else (ARG('lang').split(',') if ARG('lang') else ['ar', 'en', 'ru'])
DEFAULT_OUT = ('tools/voice_studio_girl' if LANGS == ['ar'] else f'tools/voice_studio_girl_{LANGS[0]}') if GIRL else 'tools/voice_studio'
OUT = ROOT / (ARG('studio') or DEFAULT_OUT)
ONLY = set(ARG('only').split(',')) if ARG('only') else None   # line ids to record again
MAX_LINES, MAX_CHARS = 12, 1100
voices = json.loads((ROOT / 'tools/voices_gemini.json').read_text())
manifest = json.loads((ROOT / 'public/audio/manifest.json').read_text())

STYLE = {
    'ar': ('{profile} Read in clear Modern Standard Arabic (فصحى), following the tashkeel exactly, '
           'natural storytelling for children. Read every paragraph word for word, nothing else, '
           'and leave a silent pause of about two seconds between paragraphs.'),
    'en': ('{profile} Read in clear, natural English, Arabic names said the Arabic way, '
           'natural storytelling for children. Read every paragraph word for word, nothing else, '
           'and leave a silent pause of about two seconds between paragraphs.'),
    'ru': ('{profile} Read in clear, natural Russian, Arabic names said the Arabic way, '
           'natural storytelling for children. Read every paragraph word for word, nothing else, '
           'and leave a silent pause of about two seconds between paragraphs.'),
    'fr': ('{profile} Read in clear, natural standard French, Arabic names said the Arabic way, '
           'natural storytelling for children. Read every paragraph word for word, nothing else, '
           'and leave a silent pause of about two seconds between paragraphs.'),
    'de': ('{profile} Read in clear, natural standard German (Hochdeutsch), Arabic names said the Arabic way, '
           'natural storytelling for children. Read every paragraph word for word, nothing else, '
           'and leave a silent pause of about two seconds between paragraphs.'),
    'uz': ('{profile} Read in clear, natural standard Uzbek of Tashkent (the text is Uzbek in Latin script), '
           'Arabic names said the way Uzbeks say them, natural storytelling for children. '
           'Read every paragraph word for word, nothing else, and leave a silent pause of about two seconds between paragraphs.'),
}
PBUH = {'ar': 'صلى الله عليه وسلم', 'en': 'peace be upon him', 'ru': 'мир ему', 'de': 'Friede sei mit ihm', 'fr': 'paix et salut sur lui', 'uz': 'sollallohu alayhi vasallam'}


def spoken(text, lang):
    if lang in ('de', 'fr', 'uz'):   # „den Propheten ﷺ empfangen“ → „den Propheten, Friede sei mit ihm, empfangen“
        text = re.sub(r'\s*ﷺ', f', {PBUH[lang]},', text)
        text = re.sub(r',\s*([,.!?;:“”…])', r'\1', text)
    return re.sub(r'\s+', ' ', text.replace('ﷺ', PBUH[lang])).strip()


def girl_keys(L):
    return [L['text']] if L['speaker'] == 'narrator' else [f"{enc}/{L['speaker']}|{L['text']}" for enc in L.get('encs', [L['enc']])]


def spoken_lines(lang):
    """[(hero, line)] of STORIES still without a take. Greetings and 'after' are bubbles: never spoken."""
    sfx = '' if lang == 'ar' else f'_{lang}'
    data = json.loads((ROOT / 'public/data/encounters.json').read_text())['encounters']
    enc = {e['id']: e for e in data if e['id'] in STORIES}
    if len(enc) != len(STORIES): sys.exit('no such story: ' + ', '.join(set(STORIES) - set(enc)))
    silent = {e[f][lang] for e in enc.values() for f in ('greeting', 'after')}
    narration = {e['narration'][lang] for e in enc.values()}
    out = []
    for L in json.loads((ROOT / f'tools/voice_lines{sfx}.json').read_text()):
        mine = L['text'] in narration if L['speaker'] == 'narrator' else L['enc'] in enc and L['text'] not in silent
        if mine and L['text'] not in manifest: out.append(('boy', L))
    for L in json.loads((ROOT / f'tools/voice_lines_girl{sfx}.json').read_text()):
        if L['speaker'] != 'narrator' and not set(L['encs']) & set(enc): continue
        if any(k in manifest for k in girl_keys(L)): continue
        out.append(('girl', L))
    return out


def story_batches(lang):
    """One voice per take, the lines of several stories together: fewer takes of the daily quota."""
    groups = {}
    for hero, L in spoken_lines(lang): groups.setdefault((hero, L['speaker']), []).append(L)
    for (hero, sp), ls in groups.items():
        chunk, size, part = [], 0, 1
        for L in ls + [None]:
            t = spoken(L['text'], lang) if L else ''
            if chunk and (L is None or len(chunk) >= MAX_LINES or size + len(t) > MAX_CHARS):
                v = voices[sp]
                yield {'id': f'{lang}__new-{hero}__{sp}__{part:02d}', 'lang': lang, 'enc': f'new-{hero}', 'speaker': sp, 'voice': v['voice'],
                       'style': STYLE[lang].format(profile=v['profile']), 'lines': chunk, 'text': '\n\n'.join(c['text'] for c in chunk)}
                chunk, size, part = [], 0, part + 1
            if L: chunk.append({'id': L['id'], 'text': t}); size += len(t)


batches = []
for lang in LANGS:
    if STORIES: batches += story_batches(lang); continue
    f = ('voice_lines_girl.json' if lang == 'ar' else f'voice_lines_girl_{lang}.json') if GIRL else ('voice_lines.json' if lang == 'ar' else f'voice_lines_{lang}.json')
    lines = json.loads((ROOT / 'tools' / f).read_text())
    if ONLY:
        missing = ONLY - {L['id'] for L in lines}
        if missing: sys.exit(f'no such line: {", ".join(sorted(missing))}')
        lines = [L for L in lines if L['id'] in ONLY]
    elif GIRL and lang != 'ar':
        lines = [L for L in lines if not all(k in manifest for k in girl_keys(L))]
    elif not GIRL and lang != 'ar':
        lines = [L for L in lines if L['text'] not in manifest]
    groups = {}
    for L in lines:
        # what others say to the girl: many short lines, so one take holds several stories of one speaker
        group = 'fix' if ONLY else 'to-girl' if GIRL and L['speaker'] != 'player-girl' else L['enc']
        groups.setdefault((group, L['speaker']), []).append(L)
    for (enc, sp), ls in groups.items():
        chunk, size, part = [], 0, 1
        for L in ls + [None]:
            t = spoken(L['text'], lang) if L else ''
            if chunk and (L is None or len(chunk) >= MAX_LINES or size + len(t) > MAX_CHARS):
                v = voices[sp]
                bid = f"{lang}__{enc}__{sp}__{part:02d}"
                batches.append({'id': bid, 'lang': lang, 'enc': enc, 'speaker': sp, 'voice': v['voice'],
                                'style': STYLE[lang].format(profile=v['profile']),
                                'lines': chunk, 'text': '\n\n'.join(c['text'] for c in chunk)})
                chunk, size, part = [], 0, part + 1
            if L:
                chunk.append({'id': L['id'], 'text': t}); size += len(t)

(OUT / 'batches').mkdir(parents=True, exist_ok=True)
(OUT / 'takes').mkdir(exist_ok=True)
if (GIRL or STORIES) and OUT != ROOT / 'tools/voice_studio_girl':
    src_studio = ROOT / 'tools/voice_studio_girl'
    for name in ('record.mjs', 'package.json'):
        dst = OUT / name
        if not dst.exists() and (src_studio / name).exists():
            shutil.copy2(src_studio / name, dst)
if ONLY:   # keep every other take; replace the earlier fix takes
    batches = [b for b in json.loads((OUT / 'batches.json').read_text()) if '__fix__' not in b['id']] + batches
else:
    for old in (OUT / 'batches').glob('*.txt'):
        old.unlink()
for b in batches:
    (OUT / 'batches' / f"{b['id']}.txt").write_text(b['text'] + '\n')
(OUT / 'batches.json').write_text(json.dumps(batches, ensure_ascii=False, indent=1))
for lang in LANGS:
    bs = [b for b in batches if b['lang'] == lang]
    print(lang, len(bs), 'takes,', sum(len(b['lines']) for b in bs), 'lines,', sum(len(b['text']) for b in bs), 'chars')
