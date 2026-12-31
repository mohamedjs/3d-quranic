#!/usr/bin/env python3
"""Verify the girl hero maps, voice-line lists, studio batches, and audio lookup for ar/en/fr/de/ru/uz.

    python3 tools/check_girl_lines.py

Checks:
  1. Every key of GIRL_<L> in src/game/systems/girlLines.js exists in public/data/encounters.json
     for that language (and Python's parser in tools/voice_lines.py matches Node ESM exactly).
  2. French values follow docs/french-style.md typography (NBSP before ! ? : ; and inside « »).
  3. Counts of voice_lines_girl[_<l>].json (total, hers, said to her) and studio batches per language.
  4. Data-level walk simulating voice_import.py --girl --lang=<l> + story.js/game.js/audio.js:
     boy playback is untouched; girl plays player-girl takes for all of her lines and feminine takes
     for every changed spoken line.
"""
import ast, json, re, subprocess, sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LANGS = ('ar', 'en', 'fr', 'de', 'ru', 'uz')   # uz has no GIRL_UZ: same text for both heroes


def load_js_girl_maps():
    code = "import { GIRL } from './src/game/systems/girlLines.js'; console.log(JSON.stringify(GIRL));"
    out = subprocess.check_output(['node', '--input-type=module', '-e', code], cwd=ROOT, text=True)
    return json.loads(out)


def load_py_girl_map(lang):
    js = (ROOT / 'src/game/systems/girlLines.js').read_text(encoding='utf-8')
    m = re.search(rf'export const GIRL_{lang.upper()}\s*=\s*\{{(.*?)\n\}};', js, re.S)
    if not m:
        return {}
    pat = re.compile(r"""^\s*('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")\s*:\s*('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"),?\s*$""")
    fem = {}
    for line in m.group(1).splitlines():
        mm = pat.match(line)
        if mm:
            fem[ast.literal_eval(mm.group(1))] = ast.literal_eval(mm.group(2))
    return fem


def encounter_strings(data, lang):
    s = set()
    def add(v):
        if isinstance(v, str):
            s.add(v)
        elif isinstance(v, list):
            for x in v:
                if isinstance(x, str):
                    s.add(x)
    for v in data.get('narrator', {}).values():
        if isinstance(v, dict):
            add(v.get(lang))
    for e in data['encounters']:
        for f in ('greeting', 'after', 'locked', 'narration', 'title', 'objective'):
            if isinstance(e.get(f), dict):
                add(e[f].get(lang))
        for st in e['steps']:
            if st['type'] == 'say':
                add(st.get(lang))
            elif st['type'] in ('choice', 'question'):
                add(st.get(lang))
                for o in st.get('options', []):
                    add(o.get(lang))
                    rep = o.get('reply') or []
                    for r in (rep if isinstance(rep, list) else [rep]):
                        add(r.get(lang))
                for f in ('hint', 'praise', 'wrong', 'right'):
                    if isinstance(st.get(f), dict):
                        add(st[f].get(lang))
    return s


def speaker_id(enc):
    cs = enc.get('characters') or [enc.get('character')]
    host = enc.get('host') or cs[0].get('id')
    if not host:
        n = cs[0]['name']['en'].lower()
        host = 'hamdan' if 'hamdan' in n else 'amina' if 'amina' in n else 'farmer' if 'salim' in n else 'grandma'
    return host


def voice_key(sp):
    return 'zainab' if sp == 'grandma' else sp


def recorded(manifest, text, who=None):
    own = who and manifest.get(f'{who}|{text}')
    boy = who and who.endswith('/player-girl') and manifest.get(f'{who[:-5]}|{text}')
    for hit in (own, boy, manifest.get(text)):
        if isinstance(hit, str) and hit:
            return hit
    return None


def main():
    errors = []
    data = json.loads((ROOT / 'public/data/encounters.json').read_text(encoding='utf-8'))
    manifest = json.loads((ROOT / 'public/audio/manifest.json').read_text(encoding='utf-8'))
    girl_maps = load_js_girl_maps()

    print('=== 1. GIRL_<L> map keys vs encounters.json ===')
    for l in LANGS:
        g = girl_maps.get(l, {})
        py_g = load_py_girl_map(l)
        if g != py_g:
            errors.append(f'{l}: voice_lines.py parser mismatch vs Node ESM (js={len(g)}, py={len(py_g)})')
        enc_strs = encounter_strings(data, l)
        missing = [k for k in g if k not in enc_strs]
        unchanged = [k for k, v in g.items() if k == v]
        if missing:
            errors.append(f'{l}: {len(missing)} GIRL_{l.upper()} keys missing from encounters.json: {missing[:3]}')
        if unchanged:
            errors.append(f'{l}: {len(unchanged)} identity entries in GIRL_{l.upper()}')
        if l == 'fr':
            for k, v in g.items():
                # French typography: NBSP (\u00a0) before ! ? : ; and inside « »
                if re.search(r' [!?:;]', v):
                    errors.append(f'fr: plain space before punctuation in {v!r}')
                if re.search(r'«(?!\u00a0)|(?<!\u00a0)»', v):
                    errors.append(f'fr: missing NBSP inside guillemets in {v!r}')
                outside_quotes = re.sub(r'«[^»]*»', '', v)
                if re.search(r'\b(mon fils|ma fille)\b', outside_quotes, re.I):
                    errors.append(f'fr: disallowed vocative in {v!r}')
        print(f'  GIRL_{l.upper()}: {len(g)} keys (all in encounters.json, 0 identity)')

    print('\n=== 2. Girl voice lines & studio batches ===')
    for l in LANGS:
        vl_path = ROOT / ('tools/voice_lines_girl.json' if l == 'ar' else f'tools/voice_lines_girl_{l}.json')
        st_dir = ROOT / ('tools/voice_studio_girl' if l == 'ar' else f'tools/voice_studio_girl_{l}')
        vl = json.loads(vl_path.read_text(encoding='utf-8'))
        bs = json.loads((st_dir / 'batches.json').read_text(encoding='utf-8'))
        for extra_dir in sorted(ROOT.glob('tools/voice_studio_new_*')):      # studios of stories added later
            bs += [b for b in json.loads((extra_dir / 'batches.json').read_text(encoding='utf-8')) if b['lang'] == l and b['enc'] == 'new-girl']

        hers = [x for x in vl if x['speaker'] == 'player-girl']
        to_her = [x for x in vl if x['speaker'] != 'player-girl']
        b_hers = [b for b in bs if b['speaker'] == 'player-girl']
        b_fix = [b for b in bs if '__fix__' in b['id']]
        b_to_her = [b for b in bs if b['speaker'] != 'player-girl' and '__fix__' not in b['id']]
        b_ids = [ln['id'] for b in bs if '__fix__' not in b['id'] for ln in b['lines']]

        # Check studio scaffolding and batch integrity
        for req in ('record.mjs', 'package.json', 'batches.json'):
            if not (st_dir / req).exists():
                errors.append(f'{l}: missing {st_dir / req}')
        for b in b_hers:
            if b['voice'] != 'Zephyr':
                errors.append(f'{l}: batch {b["id"]} voice is {b["voice"]}, expected Zephyr')
        if l != 'ar':
            vl_ids = [x['id'] for x in vl]
            if len(vl_ids) != len(set(vl_ids)):
                errors.append(f'{l}: duplicate ids in {vl_path.name}')
            reused = {x['id'] for x in vl if x['id'] not in b_ids and any(Path(v.split('?')[0]).name == Path(x['id']).name + '.mp3' for v in manifest.values() if isinstance(v, str))}
            if set(vl_ids) - reused != set(b_ids):
                errors.append(f'{l}: batch line ids ({len(b_ids)}) != voice_lines_girl_{l} ({len(vl_ids)})')
            for x in vl:
                if not x['id'].startswith(f'{l}/'):
                    errors.append(f'{l}: id missing "{l}/" prefix: {x["id"]}')
                if not x.get('encs'):
                    errors.append(f'{l}: empty encs for {x["id"]}')
            # Verify studio_split.py -> voice_import.py filename compatibility
            for b in bs:
                if b['lang'] != l:
                    errors.append(f'{l}: batch {b["id"]} has lang={b["lang"]}')
                for ln in b['lines']:
                    split_wav = ln['id'].replace('/', '__') + '.wav'
                    if '/' in split_wav:
                        errors.append(f'{l}: bad split wav name {split_wav}')
        sp_counts = dict(Counter(x['speaker'] for x in to_her))
        extra = f' (+{len(b_fix)} fix)' if b_fix else ''
        print(f'  {l}: {len(vl)} lines ({len(hers)} hers, {len(to_her)} said to her {sp_counts}) · '
              f'{len(bs)} takes ({len(b_hers)} hers, {len(b_to_her)} said to her{extra})')

    print('\n=== 3. Simulated import + story walk (en, fr, de, ru) ===')
    for l in ('en', 'fr', 'de', 'ru', 'uz'):
        g = girl_maps.get(l, {})
        vl = json.loads((ROOT / f'tools/voice_lines_girl_{l}.json').read_text(encoding='utf-8'))
        sim = dict(manifest)
        for x in vl:
            rel = 'audio/' + x['id'] + '.mp3'
            keys = [x['text']] if x['speaker'] == 'narrator' else [f"{enc}/{x['speaker']}|{x['text']}" for enc in x.get('encs', [x['enc']])]
            for k in keys:
                if k in manifest and Path(manifest[k].split('?')[0]).name != Path(rel).name:   # recorded already: must be this very line
                    errors.append(f'{l}: girl import key collides with existing manifest key: {k!r}')
                sim.setdefault(k, rel)

        boy_steps = girl_steps = girl_own = girl_fem = 0
        for e in data['encounters']:
            eid = e['id']
            host = voice_key(speaker_id(e))
            spoken = []
            for st in e['steps']:
                sp = voice_key(st.get('speaker') or host)
                t = st['type']
                if t == 'say':
                    spoken.append((sp, st[l]))
                elif t in ('choice', 'question'):
                    if sp != 'player':
                        spoken.append((sp, st[l]))
                    for o in st.get('options', []):
                        if sp == 'player' or t == 'choice':
                            spoken.append(('player', o[l]))
                        rep = o.get('reply') or []
                        for r in (rep if isinstance(rep, list) else [rep]):
                            rsp = voice_key(r.get('speaker') or (host if st.get('speaker') == 'player' else sp))
                            spoken.append((rsp, r[l]))
                    for f in ('hint', 'praise'):
                        if isinstance(st.get(f), dict):
                            spoken.append((host if sp == 'player' else sp, st[f][l]))
            for sp, boy_txt in spoken:
                boy_steps += 1
                b_before = recorded(manifest, boy_txt, f'{eid}/{sp}')
                b_after = recorded(sim, boy_txt, f'{eid}/{sp}')
                if b_before != b_after:
                    errors.append(f'{l}: boy playback changed for {eid}/{sp}: {b_before} -> {b_after}')
                girl_steps += 1
                g_txt = g.get(boy_txt, boy_txt)
                g_sp = 'player-girl' if sp == 'player' else sp
                g_file = recorded(sim, g_txt, f'{eid}/{g_sp}')
                if sp == 'player':
                    girl_own += 1
                    if not g_file or not g_file.startswith(f'audio/{l}/') or '/player-girl-' not in g_file:
                        errors.append(f'{l}: girl own line did not resolve to player-girl take: {g_file}')
                elif g_txt != boy_txt:
                    girl_fem += 1
                    if not g_file or not g_file.startswith(f'audio/{l}/') or f'/{g_sp}-' not in g_file:
                        errors.append(f'{l}: girl changed line did not resolve to speaker take: {g_file}')
                elif g_file != b_before:
                    errors.append(f'{l}: unchanged line mismatch for {eid}/{g_sp}: boy={b_before} girl={g_file}')
        # Narrator lines (intro, next, per-story narration)
        narr_lines = [data['narrator']['intro'][l], data['narrator']['next'][l]] + [e['narration'][l] for e in data['encounters']]
        for boy_txt in narr_lines:
            b_before = recorded(manifest, boy_txt)
            b_after = recorded(sim, boy_txt)
            if b_before != b_after:
                errors.append(f'{l}: narrator boy playback changed: {boy_txt!r}')
            g_txt = g.get(boy_txt, boy_txt)
            g_file = recorded(sim, g_txt)
            if g_txt != boy_txt:
                girl_fem += 1
                if not g_file or not g_file.startswith(f'audio/{l}/narrator/'):
                    errors.append(f'{l}: changed narrator line missing take: {g_txt!r}')
            elif g_file != b_before:
                errors.append(f'{l}: unchanged narrator mismatch: boy={b_before} girl={g_file}')
        print(f'  {l}: walked {girl_steps} dialogue + {len(narr_lines)} narrator lines — boy untouched, '
              f'{girl_own} player-girl hits, {girl_fem} feminine speaker hits')

    if errors:
        print(f'\nFAILED with {len(errors)} error(s):', file=sys.stderr)
        for err in errors:
            print('  -', err, file=sys.stderr)
        sys.exit(1)
    print('\nALL CHECKS PASSED')


if __name__ == '__main__':
    main()
