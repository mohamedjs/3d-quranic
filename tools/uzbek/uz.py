#!/usr/bin/env python3
"""Export/merge the Uzbek strings of public/data/encounters.json.

    python3 tools/uzbek/uz.py export N     # untranslated strings of story N (index, or "top"), numbered, unique by (ar, en)
    python3 tools/uzbek/uz.py merge FILE   # FILE: lines "number<TAB or space>Uzbek"; adds "uz" (before "fr")

In FILE type a plain ' : after o/g it becomes ‘ (U+2018), elsewhere ’ (U+2019).
"""
import json, re, sys, os
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent.parent
P = ROOT / 'public/data/encounters.json'
MAP = Path(os.environ.get('UZ_MAP', '/tmp/claude-1000/s/983468054953/scratchpad/uzmap.json'))

def load(): return json.loads(P.read_text())
def dump(d): P.write_text(json.dumps(d, ensure_ascii=False, indent=2) + '\n')

def walk(o, path=()):
    if isinstance(o, dict):
        if isinstance(o.get('ar'), str) and 'en' in o: yield path, o
        for k, v in o.items(): yield from walk(v, path + (k,))
    elif isinstance(o, list):
        for i, v in enumerate(o): yield from walk(v, path + (i,))

def fix(t):
    t = re.sub(r"(?<=[oOgG])'", '‘', t).replace("'", '’')
    return t.replace('\\n', '\n')

def put(o, uz):
    items = list(o.items()); o.clear()
    for k, v in items:
        if k == 'uz': continue
        if k == 'fr': o['uz'] = uz
        o[k] = v
    o.setdefault('uz', uz)

def main():
    d = load()
    memory = {(o['ar'], o['en']): o['uz'] for _, o in walk(d) if 'uz' in o}
    if sys.argv[1] == 'export':
        n = sys.argv[2]
        if n == 'top': objs = [(p, o) for p, o in walk(d) if p[0] != 'encounters']
        else: objs = list(walk(d['encounters'][int(n)], ('encounters', int(n))))
        keys = []
        if n != 'top':
            e = d['encounters'][int(n)]; print('#', n, e['id'], '| host', e.get('host'), '|', e['title']['en'])
        for p, o in objs:
            k = (o['ar'], o['en'])
            if 'uz' in o or k in memory or k in keys or not o['ar']: continue
            keys.append(k)
            sp = o.get('speaker', '')
            tag = next((str(x) for x in reversed(p) if isinstance(x, str) and x in ('options', 'reply', 'hint', 'praise', 'greeting', 'after', 'narration', 'name', 'role', 'meaning', 'title', 'reward')), '')
            print(len(keys), f'[{tag} {sp}]' if tag or sp else '', o['ar'].replace('\n', '\\n'), '‖', o['en'].replace('\n', '\\n'))
        MAP.write_text(json.dumps(keys, ensure_ascii=False))
        print(len(keys), 'to translate')
    else:
        keys = [tuple(k) for k in json.loads(MAP.read_text())]
        tr = {}
        for line in Path(sys.argv[2]).read_text().splitlines():
            if not line.strip(): continue
            m = re.match(r'(\d+)\s+(.*)', line)
            tr[int(m[1])] = fix(m[2].strip())
        miss = [i for i in range(1, len(keys) + 1) if i not in tr]
        extra = [i for i in tr if not 1 <= i <= len(keys)]
        if miss or extra: sys.exit(f'missing {miss} extra {extra}')
        for i, k in enumerate(keys, 1): memory[k] = tr[i]
    for _, o in walk(d):
        k = (o['ar'], o['en'])
        if not o['ar'] and not o['en']: put(o, '')
        elif k in memory and 'uz' not in o: put(o, memory[k])
    dump(d)
    left = sum('uz' not in o for _, o in walk(d))
    if sys.argv[1] == 'merge': print('merged; strings left:', left)

main()
