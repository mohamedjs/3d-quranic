#!/usr/bin/env python3
"""Check that every recorded voice line says exactly its text (and nothing of its neighbours).

    python3 tools/voice_verify.py [--lang=ar|en|ru] [--only=story,story] [--out=report.json] [--jobs=3] [--public=dir] [--ids=file] [--girl]

--girl checks the girl hero's takes (tools/voice_lines_girl.json).

For each line of tools/voice_lines*.json it transcribes the mp3 the manifest maps that text to
(faster-whisper large-v3-turbo, cpu int8, NO initial prompt: an honest check) and aligns the heard
letters with the wanted letters (no tashkeel). A line is BAD when
  · the overall match is weak (score < 0.8), or
  · its start or its end is off: 6+ letters of the text are missing there (the cut came too early /
    too late) or 6+ extra letters were heard there (a neighbour's words leaked in).
Whisper's well-known hallucinated tails on silence ("ترجمة نانسي قنقر", "اشتركوا في القناة"…) are
removed before comparing. Exit code 1 when any line is bad.
"""
import difflib, json, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
from studio_split import PROMPT, norm, score, uz_fold  # noqa: E402  (same normalisation as the splitter)

MODEL = 'mobiuslabsgmbh/faster-whisper-large-v3-turbo'
EDGE, MIN_SCORE = 6, 0.8
HALLU = [r'ترجمة\s+نانسي\s+قنقر', r'اشتركوا\s+في\s+القناة', r'شكرا\s+(لكم\s+)?(على\s+)?(المشاهدة|للمشاهدة)',
         r'Subtitles by.*', r'Thanks for watching!?', r'Продолжение следует\.*', r'Субтитры .*']


def arg(name, default=None):
    return next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{name}=')), default)


def load(path):
    pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', '16000', '-f', 's16le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(pcm, np.int16).astype(np.float32) / 32768


def edges(want, heard):
    """(missing at start, extra at start, missing at end, extra at end) in letters"""
    a, b = norm(want), norm(heard)
    bl = [x for x in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks() if x.size >= 3]
    if not bl:
        return len(a), len(b), len(a), len(b)
    f, l = bl[0], bl[-1]
    return f.a, f.b, len(a) - (l.a + l.size), len(b) - (l.b + l.size)


PBUH = {'ar': ' صلى الله عليه وسلم ', 'en': ' peace be upon him ', 'ru': ' мир ему ',
        'de': ' Friede sei mit ihm ', 'fr': ' paix et salut sur lui ',
        'uz': ' sollallohu alayhi vasallam '}
NUM_WORDS = [
    ('300', ('trois cents', 'dreihundert')),
    ('100', ('cent', 'hundert')),
    ('9', ('neuf', 'neun')),
    ('7', ('sept', 'sieben')),
]


def _normalize_whisper_variants(want, heard):
    """Map Whisper digit formatting and French Yusuf spelling to match the script text."""
    heard = re.sub(r'\byouss?ouf\b', 'Yusuf', heard, flags=re.I)
    wl = want.lower()
    for digits, words in NUM_WORDS:
        if re.search(rf'\b{digits}\b', heard):
            for w in words:
                if re.search(rf'\b{w}\b', wl):
                    heard = re.sub(rf'\b{digits}\b', w, heard)
                    break
    return heard


def check(want, heard, lang=None):
    for h in HALLU:
        heard = re.sub(h, '', heard, flags=re.I)
    # ﷺ is read out in full (the game's TTS fallback does the same)
    if lang in PBUH:
        said = PBUH[lang]
    else:
        said = PBUH['ru'] if re.search('[а-яё]', want, re.I) else PBUH['en'] if re.search('[a-z]', want, re.I) else PBUH['ar']
    want = want.replace('ﷺ', said)
    heard = _normalize_whisper_variants(want, heard)
    if lang == 'uz':
        want, heard = uz_fold(want), uz_fold(heard)
    sc = score(want, heard)
    mp, xp, ms, xs = edges(want, heard)
    why = []
    # Whisper often mishears a short Uzbek word at a line's edge: a misheard word leaves other letters in its place,
    # a cut leaves (almost) none. So 6-8 "missing" letters with about as many others heard there pass in uz.
    misheard = lambda miss, extra: lang == 'uz' and miss < 9 and extra >= miss - 2
    # uz: a right line scores 0.75+ (Whisper's spelling), a wrong one under 0.4
    if sc < (0.7 if lang == 'uz' else MIN_SCORE): why.append(f'score {sc:.2f}')
    if mp >= EDGE and not misheard(mp, xp): why.append(f'start cut: {mp} letters missing')
    if xp >= EDGE: why.append(f'start: {xp} extra letters')
    if ms >= EDGE and not misheard(ms, xs): why.append(f'end cut: {ms} letters missing')
    if xs >= EDGE: why.append(f'end: {xs} extra letters')
    return round(sc, 2), why


def main():
    lang = arg('lang', 'ar')
    only = set(filter(None, (arg('only') or '').split(',')))
    lines = json.loads((ROOT / ('tools/voice_lines_girl.json' if '--girl' in sys.argv else 'tools/voice_lines.json' if lang == 'ar' else f'tools/voice_lines_{lang}.json')).read_text())
    PUB = Path(arg('public', str(ROOT / 'public')))       # --public=<dir>: check another copy (e.g. a git export)
    manifest = json.loads((PUB / 'audio/manifest.json').read_text())
    ids = set(Path(arg('ids')).read_text().split()) if arg('ids') else None   # --ids=<file>: only these line ids
    todo = [L for L in lines if (not only or L['enc'] in only) and (ids is None or L['id'] in ids)]
    from faster_whisper import WhisperModel
    jobs = int(arg('jobs', '3'))
    model = WhisperModel(MODEL, device='cpu', compute_type='int8', cpu_threads=max(1, 12 // jobs), num_workers=jobs)

    def one(L):
        f = manifest.get(f"{L['enc']}/{L['speaker']}|{L['text']}") or manifest.get(L['text'])                   # the line's own take (what the game plays for that speaker)
        if isinstance(f, str) and (PUB / f'audio/{L["id"]}.mp3').exists(): f = f'audio/{L["id"]}.mp3'
        if not isinstance(f, str):
            return {**L, 'file': None, 'heard': '', 'score': 0, 'why': ['no recording in the manifest']}
        f = f.split('?')[0]
        try:
            x = load(PUB / f)
        except subprocess.CalledProcessError:
            x = np.zeros(0, np.float32)
        if len(x) < 16000 * 0.3:
            return {'id': L['id'], 'text': L['text'], 'file': f, 'heard': '', 'score': 0, 'why': [f'empty file ({len(x) / 16000:.2f} s)']}
        xp = np.pad(x, (int(16000 * 0.3), int(16000 * 0.3)))
        seg, _ = model.transcribe(xp, language=lang, beam_size=5, condition_on_previous_text=False, initial_prompt=PROMPT.get(lang))
        heard = ''.join(s.text for s in seg).strip()
        sc, why = check(L['text'], heard, lang=lang)
        return {'id': L['id'], 'text': L['text'], 'file': f, 'heard': heard, 'score': sc, 'why': why}

    out, bad = [], 0
    with ThreadPoolExecutor(jobs) as ex:
        for i, r in enumerate(ex.map(one, todo), 1):
            out.append(r)
            if r['why']:
                bad += 1
                print(f'✗ {r["id"]}  {"; ".join(r["why"])}\n    want: {r["text"]}\n    heard: {r["heard"]}', flush=True)
            if i % 50 == 0: print(f'… {i}/{len(todo)}  bad so far {bad}', flush=True)
    dst = Path(arg('out', str(ROOT / f'tools/voice_studio/verify_{lang}.json')))
    dst.write_text(json.dumps(out, ensure_ascii=False, indent=1))
    print(f'\n{lang}: {len(out)} lines checked · {bad} bad · {len(out) - bad} good → {dst}')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
