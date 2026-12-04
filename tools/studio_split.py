#!/usr/bin/env python3
"""Cut every recorded AI Studio take into one file per line and check each line with Whisper.

    python3 tools/studio_split.py                 # every take in tools/voice_studio/takes/ not split yet
    python3 tools/studio_split.py --redo ID ...   # split these takes again
    python3 tools/voice_import.py tools/voice_studio/lines --no-post [--lang=en|ru]   # → public/audio + manifest

Take: tools/voice_studio/takes/<batch id>.(wav|mp3|m4a|ogg) recorded from tools/voice_studio/batches/<id>.txt.
Whisper transcribes the whole take with word times; its letters are aligned to the script's letters, and each cut
goes in the longest silence between one line's last letter and the next line's first. Each piece is transcribed and compared with its line (letters only, no tashkeel). A take passes only if every
line matches (score >= MIN_SCORE); then its lines are written (loudness -18 LUFS, mono 24 kHz) to
tools/voice_studio/lines/<line id with / → __>.wav. Results: tools/voice_studio/report.json.
A failed take writes nothing: record it again (overwrite the take file) and run with --redo <id>.
"""
import difflib, json, re, subprocess, sys
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
ST = ROOT / 'tools/voice_studio'
TAKES, LINES, REPORT = ST / 'takes', ST / 'lines', ST / 'report.json'
SR, FRAME = 16000, 160                 # 10 ms frames
SIL_DB, MIN_GAP = -40, 0.35            # silence threshold, shortest pause counted as a cut
MIN_SCORE = 0.6
WHISPER = {'ar': 'mobiuslabsgmbh/faster-whisper-large-v3-turbo', 'ru': 'mobiuslabsgmbh/faster-whisper-large-v3-turbo',
           'en': 'mobiuslabsgmbh/faster-whisper-large-v3-turbo'}


def norm(t):
    t = t.lower()
    t = re.sub('[ً-ْٰـ]', '', t)                       # tashkeel, dagger alif, tatweel
    t = re.sub('[إأآٱا]', 'ا', t).replace('ى', 'ي').replace('ة', 'ه').replace('ё', 'е')
    return re.sub(r'[^a-z0-9а-яء-ي]', '', t)


def score(want, heard):
    a, b = norm(want), norm(heard)
    return difflib.SequenceMatcher(None, a, b, autojunk=False).ratio() if a and b else 0.0


def load(path):
    pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(pcm, np.int16).astype(np.float32) / 32768


def gaps(x):
    n = len(x) // FRAME
    rms = np.sqrt(np.mean(x[:n * FRAME].reshape(n, FRAME) ** 2, axis=1) + 1e-12)
    quiet = 20 * np.log10(rms) < SIL_DB
    voiced = np.flatnonzero(~quiet)
    if not len(voiced):
        return [], 0, 0
    first, last = voiced[0], voiced[-1]
    out, s = [], None
    for k in range(first, last + 1):
        if quiet[k] and s is None:
            s = k
        if not quiet[k] and s is not None:
            if (k - s) * FRAME / SR >= MIN_GAP:
                out.append((s, k))
            s = None
    return out, first, last + 1


_models = {}
def whisper(lang):
    if lang not in _models:
        from faster_whisper import WhisperModel
        _models[lang] = WhisperModel(WHISPER[lang], device='cpu', compute_type='int8')
    return _models[lang]


def silences(x, a, b):
    """silent runs (start, end) in frames between sample frames a and b"""
    n = len(x) // FRAME
    rms = np.sqrt(np.mean(x[:n * FRAME].reshape(n, FRAME) ** 2, axis=1) + 1e-12)
    quiet = 20 * np.log10(rms) < SIL_DB
    out, s = [], None
    for k in range(max(0, a), min(n, b) + 1):
        q = k < n and quiet[k]
        if q and s is None: s = k
        if not q and s is not None: out.append((s, k)); s = None
    return out


def split(b, take):
    """Whisper the whole take with word times, align its letters to the script's letters,
    and cut between lines at the longest silence between one line's last letter and the next one's first."""
    x = load(take)
    words = [w for sg in whisper(b['lang']).transcribe(x, language=b['lang'], beam_size=5, word_timestamps=True,
                                                       initial_prompt=' '.join(l['text'] for l in b['lines'])[:400])[0]
             for w in sg.words]
    hc, ht = [], []                                   # heard letters and their times
    for w in words:
        t = norm(w.word)
        for i, c in enumerate(t):
            hc.append(c); ht.append(w.start + (w.end - w.start) * (i + .5) / len(t))
    wc, wl = [], []                                   # wanted letters and their line index
    for li, L in enumerate(b['lines']):
        for c in norm(L['text']):
            wc.append(c); wl.append(li)
    m = difflib.SequenceMatcher(None, wc, hc, autojunk=False)
    first, last = {}, {}
    for blk in m.get_matching_blocks():
        for k in range(blk.size):
            li, t = wl[blk.a + k], ht[blk.b + k]
            first.setdefault(li, t); last[li] = t
    n = len(b['lines'])
    if len(first) < n:
        miss = [b['lines'][i]['id'] for i in range(n) if i not in first]
        return {'ok': False, 'error': 'lines not heard at all: ' + ', '.join(miss)}
    voiced = silences(x, 0, len(x) // FRAME)
    t_begin = voiced[0][1] * FRAME / SR if voiced and voiced[0][0] == 0 else 0.0
    t_end = voiced[-1][0] * FRAME / SR if voiced and voiced[-1][1] >= len(x) // FRAME else len(x) / SR
    cuts = []
    for i in range(n - 1):
        a, c = last[i], first[i + 1]
        if c <= a:
            return {'ok': False, 'error': f'lines {i + 1} and {i + 2} overlap in the take'}
        runs = silences(x, int(a * SR / FRAME), int(c * SR / FRAME))
        if runs:
            s, e = max(runs, key=lambda r: r[1] - r[0]); cuts.append(((s + e) / 2) * FRAME / SR)
        else:
            cuts.append((a + c) / 2)
    edges = [max(0.0, t_begin - .05)] + cuts + [min(len(x) / SR, t_end + .08)]
    res, ok = [], True
    for i, L in enumerate(b['lines']):
        a0, a1 = edges[i], edges[i + 1]
        seg, _ = whisper(b['lang']).transcribe(x[int(a0 * SR):int(a1 * SR)], language=b['lang'], beam_size=5)   # no prompt: an honest check
        heard = ''.join(sg.text for sg in seg).strip()
        sc = score(L['text'], heard)
        ok &= sc >= MIN_SCORE
        res.append({'id': L['id'], 'want': L['text'], 'heard': heard, 'score': round(sc, 2),
                    'start': round(a0, 2), 'end': round(a1, 2)})
    out = {'ok': ok, 'lines': res}
    if not ok:
        out['error'] = 'line text does not match: ' + ', '.join(r['id'] for r in res if r['score'] < MIN_SCORE)
        return out
    LINES.mkdir(parents=True, exist_ok=True)
    for r in res:
        dst = LINES / (r['id'].replace('/', '__') + '.wav')
        af = ('silenceremove=start_periods=1:start_threshold=-45dB,areverse,'
              'silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-18:TP=-2')
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-ss', str(r['start']), '-to', str(r['end']), '-i', str(take),
                        '-af', af, '-ac', '1', '-ar', '24000', str(dst)], check=True)
    return out


def main():
    batches = {b['id']: b for b in json.loads((ST / 'batches.json').read_text())}
    report = json.loads(REPORT.read_text()) if REPORT.exists() else {}
    redo = set(sys.argv[sys.argv.index('--redo') + 1:]) if '--redo' in sys.argv else None
    takes = {p.stem: p for p in TAKES.iterdir() if p.suffix.lower() in ('.wav', '.mp3', '.m4a', '.ogg', '.flac')}
    for bid, take in sorted(takes.items()):
        if bid not in batches:
            print('?', take.name, '— no batch with this id'); continue
        if redo is not None and bid not in redo: continue
        if redo is None and report.get(bid, {}).get('ok') and report[bid].get('mtime') == take.stat().st_mtime: continue
        r = split(batches[bid], take); r['mtime'] = take.stat().st_mtime
        if not r['ok']:
            # first failure: move the take aside so `record.mjs --all` records it again; a second
            # failure stays in the report for a person to look at
            rej = ST / 'takes_rejected'; rej.mkdir(exist_ok=True)
            if not (rej / take.name).exists():
                take.rename(rej / take.name); r['requeued'] = True
        report[bid] = r
        REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=1))
        print(('✓ ' if r['ok'] else '✗ ') + bid, '' if r['ok'] else '— ' + r['error'], flush=True)
    done = [b for b in batches if report.get(b, {}).get('ok')]
    bad = [b for b in batches if b in report and not report[b]['ok']]
    print(f'\n{len(done)}/{len(batches)} takes good · {len(bad)} to record again · {len(batches) - len(done) - len(bad)} not recorded')
    for b in bad:
        print('  again:', b, '—', report[b]['error'])


if __name__ == '__main__':
    main()
