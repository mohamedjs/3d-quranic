#!/usr/bin/env python3
"""Checks the Uzbek text (docs/063). Exit code 1 on any problem."""
import json, re, subprocess, sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
problems = []
def bad(where, msg): problems.append(f'{where}: {msg}')

data = json.loads((ROOT / 'public/data/encounters.json').read_text(encoding='utf-8'))
objs = []
def walk(o, path=''):
    if isinstance(o, dict):
        if isinstance(o.get('ar'), str) and 'en' in o: objs.append((path, o))
        for k, v in o.items(): walk(v, f'{path}.{o.get("id", k) if False else k}')
    elif isinstance(o, list):
        for i, v in enumerate(o):
            walk(v, f'{path}[{v["id"] if isinstance(v, dict) and "id" in v else i}]')
walk(data)

PH = re.compile(r'\{[^{}]*\}|%[sd]')
AR_DIGITS = str.maketrans('٠١٢٣٤٥٦٧٨٩', '0123456789')
digits = lambda s: sorted(re.findall(r'\d+', s.translate(AR_DIGITS)))
# words a grown-up must not use for the player (the game does not know if it is a boy or a girl)
FORBIDDEN = re.compile(r'o‘g‘lim|qizim|yigitcha|qizaloq', re.I)
CYR = re.compile(r'[\u0400-\u04FF]')
ARABIC = re.compile(r'[\u0600-\u06FF\uFD50-\uFDF9\uFDFB]')   # ﷺ is U+FDFA

# read by hand against the Arabic: Uzbek is simply shorter (or the English cuts the Arabic short)
REVIEWED = {'Fil egalari', 'Fil', 'Oq ip va qora ip', 'Uxla, gapirma'}
REVIEWED_LONG = 'Ya’ni: qarindoshlaringizdan xabar olasiz'

def common(where, uz):
    if CYR.search(uz): bad(where, f'Cyrillic letters: {uz}')
    if "'" in uz or '`' in uz or 'ʻ' in uz or 'ʼ' in uz: bad(where, f'wrong apostrophe: {uz}')
    if re.search(r'[ogOG]’(?=[a-z])', uz): bad(where, f'o’/g’ must use ‘: {uz}')
    if re.search(r'ﷺ[A-Za-z‘’]', uz): bad(where, f'suffix after ﷺ: {uz}')

for where, o in objs:
    ar, en, ru, uz = o['ar'], o.get('en', ''), o.get('ru', ''), o.get('uz')
    if not ar.strip(): continue
    if not uz or not uz.strip(): bad(where, 'no uz'); continue
    common(where, uz)
    if ARABIC.search(uz) and not ARABIC.search(o.get('fr', '')): bad(where, f'Arabic letters: {uz}')
    if FORBIDDEN.search(uz) and not re.search(r'[«“"]', uz): bad(where, f'gendered word for the player: {uz}')
    if sorted(PH.findall(uz)) != sorted(PH.findall(ar)): bad(where, 'placeholders differ from Arabic')
    if digits(uz) != digits(ar): bad(where, f'digits differ: {ar} | {uz}')
    if uz.count('ﷺ') != ar.count('ﷺ'): bad(where, f'ﷺ count: ar {ar.count("ﷺ")} uz {uz.count("ﷺ")}: {uz}')
    if uz in (en, ru) and len(uz.split()) > 2: bad(where, f'same as en/ru: {uz}')
    if uz not in REVIEWED and not uz.startswith(REVIEWED_LONG) and len(en) >= 12 and not 0.5 <= len(uz) / len(en) <= 1.9: bad(where, f'length {len(uz)/len(en):.2f} of English: {en} | {uz}')

# UI: every French key of the string table exists in Uzbek
js = """globalThis.document=undefined;
const src=(await import('node:fs')).readFileSync('src/game/ui/ui.js','utf8');
const a=src.indexOf('export const STR = {'), b=src.indexOf('\\n};\\n', a);
const arDigits=String, STR=eval('('+src.slice(a+'export const STR = '.length, b+2)+')');
console.log(JSON.stringify(Object.fromEntries(['fr','uz','ar'].map(l=>[l,Object.fromEntries(Object.entries(STR[l]??{}).map(([k,v])=>[k,typeof v==='function'?v(3):v]))]))));"""
S = json.loads(subprocess.run(['node', '--input-type=module', '-e', js], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
for k in S['fr']:
    uz = S['uz'].get(k)
    if not uz: bad(f'STR.uz.{k}', 'missing'); continue
    if k in ('alt', 'tagline2', 'unlockedAlt'): continue   # Arabic on purpose
    common(f'STR.uz.{k}', uz)
    if ARABIC.search(uz): bad(f'STR.uz.{k}', f'Arabic letters: {uz}')
    if sorted(PH.findall(uz)) != sorted(PH.findall(S['fr'][k])): bad(f'STR.uz.{k}', 'placeholders differ')

for p in problems: print(p)
print(f'{len(objs)} strings in encounters.json, {len(S["uz"])}/{len(S["fr"])} UI keys, {len(problems)} problems')
sys.exit(1 if problems else 0)
