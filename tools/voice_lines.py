#!/usr/bin/env python3
"""Collect every dialogue line the game speaks (Voice.speak) with its speaker.
   → tools/voice_lines.json (ar) / tools/voice_lines_<lang>.json  [{id, enc, speaker, text}]   (deduplicated by speaker+text)
   Also → tools/voice_lines_girl.json (ar) / tools/voice_lines_girl_<lang>.json, the takes for the girl hero:
   the child's lines (speaker "player-girl") and every line the others say to her in the feminine
   (src/game/systems/girlLines.js). `encs` lists every story where that speaker says it.
   Greetings are bubbles, never spoken: no take."""
import ast, json, hashlib, os, re, sys
L = sys.argv[1] if len(sys.argv) > 1 else "ar"   # ar | en | fr | de | ru | uz (uz has no GIRL_UZ map: her takes are only her own lines)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
data = json.load(open(os.path.join(ROOT, 'public/data/encounters.json')))

def speaker_ids(enc):
    cs = enc.get('characters') or [enc.get('character')]
    host = enc.get('host') or cs[0].get('id')
    if not host:   # single-character stories without ids: name the voice from the character
        n = cs[0]['name']['en'].lower()
        host = 'hamdan' if 'hamdan' in n else 'amina' if 'amina' in n else 'farmer' if 'salim' in n else 'grandma'
    return host

def voice_key(sp):
    return {'grandma': 'zainab'}.get(sp, sp)

out, seen, uses = [], set(), {}
def add(enc, sp, text, spoken=True):
    if not text or not text.strip(): return
    k = (sp, text)
    if spoken: uses.setdefault((voice_key(sp), text), []).append(enc)
    if k in seen: return
    seen.add(k)
    h = hashlib.sha1(text.encode()).hexdigest()[:10]
    out.append({'id': (f"{L}/" if L != 'ar' else '') + f"{enc}/{voice_key(sp)}-{h}", 'enc': enc, 'speaker': voice_key(sp), 'text': text})

for e in data['encounters']:
    host = speaker_ids(e)
    for f in ('greeting', 'after'):
        if isinstance(e.get(f), dict): add(e['id'], host, e[f].get(L), spoken=False)
    for s in e['steps']:
        sp = s.get('speaker') or host
        if s['type'] in ('say',): add(e['id'], sp, s.get(L))
        if s['type'] in ('choice', 'question'):
            if sp != 'player': add(e['id'], sp, s.get(L))
            for o in s.get('options', []):
                if sp == 'player' or s['type'] == 'choice': add(e['id'], 'player', o.get(L))
                rep = o.get('reply') or []
                for r in (rep if isinstance(rep, list) else [rep]): add(e['id'], r.get('speaker') or host, r.get(L))
            for f in ('hint', 'praise', 'wrong', 'right'):
                v = s.get(f)
                if isinstance(v, dict): add(e['id'], sp if sp != 'player' else host, v.get(L))
for k in ('intro', 'next'):
    add('narrator', 'narrator', data.get('narrator', {}).get(k, {}).get(L))
for e in data['encounters']:
    add('narrator', 'narrator', e.get('narration', {}).get(L))
json.dump(out, open(os.path.join(ROOT, 'tools/voice_lines.json' if L == 'ar' else f'tools/voice_lines_{L}.json'), 'w'), ensure_ascii=False, indent=0)
def load_girl_map(lang):
    js = open(os.path.join(ROOT, 'src/game/systems/girlLines.js'), encoding='utf-8').read()
    m = re.search(rf'export const GIRL_{lang.upper()}\s*=\s*\{{(.*?)\n\}};', js, re.S)
    if not m: return {}
    pat = re.compile(r"""^\s*('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")\s*:\s*('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"),?\s*$""")
    fem = {}
    for line in m.group(1).splitlines():
        mm = pat.match(line)
        if mm: fem[ast.literal_eval(mm.group(1))] = ast.literal_eval(mm.group(2))
    return fem

fem = load_girl_map(L)
girl = []
for x in out:
    sp, t = x['speaker'], fem.get(x['text'], x['text'])
    if sp != 'player' and (t == x['text'] or (sp, x['text']) not in uses): continue
    h = hashlib.sha1(t.encode()).hexdigest()[:10]
    sp2 = 'player-girl' if sp == 'player' else sp
    L2 = {'id': (f"{L}/" if L != 'ar' else '') + f"{x['enc']}/{sp2}-{h}", 'enc': x['enc'], 'speaker': sp2, 'text': t}
    L2['encs'] = sorted(set(uses[(sp, x['text'])]))   # every story that says it looks it up under its own key
    girl.append(L2)
girl_path = os.path.join(ROOT, 'tools/voice_lines_girl.json' if L == 'ar' else f'tools/voice_lines_girl_{L}.json')
json.dump(girl, open(girl_path, 'w'), ensure_ascii=False, indent=0)
print('girl:', len(girl), 'lines,', sum(t != x for t, x in fem.items()), 'in the feminine')
from collections import Counter
print(len(out), Counter(x['speaker'] for x in out), sum(len(x['text']) for x in out), 'chars')
