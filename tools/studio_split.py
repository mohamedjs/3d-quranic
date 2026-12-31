#!/usr/bin/env python3
"""Cut every recorded AI Studio take into one file per line and check each line with Whisper.

    python3 tools/studio_split.py                 # every take in tools/voice_studio/takes/ not split yet
    python3 tools/studio_split.py --redo ID ...   # split these takes again
    python3 tools/studio_split.py --recut         # cut every good take again at its report times (no alignment)
      [--studio=DIR] [--shard=i/n] [--per-line] [--no-requeue]   (other studio folder · run n side by side ·
      keep each passing line of a failed take · never move a failed take aside)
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
ST = Path(next((a.split('=', 1)[1] for a in sys.argv if a.startswith('--studio=')), ROOT / 'tools/voice_studio'))
sys.path.insert(0, str(ROOT / 'tools'))
TAKES, LINES, REPORT = ST / 'takes', ST / 'lines', ST / 'report.json'
SR, FRAME = 16000, 160                 # 10 ms frames
SIL_DB, MIN_GAP = -40, 0.35            # silence threshold, shortest pause counted as a cut
MIN_SCORE = 0.6
WHISPER = {'ar': 'mobiuslabsgmbh/faster-whisper-large-v3-turbo', 'ru': 'mobiuslabsgmbh/faster-whisper-large-v3-turbo',
           'en': 'mobiuslabsgmbh/faster-whisper-large-v3-turbo', 'de': 'mobiuslabsgmbh/faster-whisper-large-v3-turbo', 'fr': 'mobiuslabsgmbh/faster-whisper-large-v3-turbo',
           'uz': 'mobiuslabsgmbh/faster-whisper-large-v3-turbo'}


def norm(t):
    t = t.lower().replace('300', 'ثلاث مئة')          # Whisper writes the number in digits
    t = re.sub('[ً-ْٰـ]', '', t)                       # tashkeel, dagger alif, tatweel
    t = re.sub('[إأآٱا]', 'ا', t).replace('ى', 'ي').replace('ة', 'ه').replace('ё', 'е')
    return re.sub(r'[^a-z0-9äöüßàâçéèêëîïôûùÿœæа-яء-ي]', '', t)


# Whisper is weak on Uzbek: left alone it often writes it as Azeri, Persian or Kazakh. A short Latin Uzbek prompt (not the
# line's own words) keeps it in Latin script, and both texts are folded to the sounds it cannot tell apart before comparing.
PROMPT = {'uz': 'Assalomu alaykum, bolajonim! Bugun senga o‘zbek tilida chiroyli bir qissa aytib beraman. Qani, yonimga o‘tir.'}
UZ_FOLD = str.maketrans({'ə': 'a', 'o': 'a', 'ı': 'i', 'ü': 'u', 'ö': 'a', 'ç': 'c', 'c': 'j', 'ş': 's', 'ğ': 'g', 'ñ': 'n', 'x': 'h', 'q': 'k', 'w': 'v', 'e': 'i'})


CYR = str.maketrans(dict(zip('абвгдежзийклмнопрстуфхцыэәіұүөқғңһў',
                             'abvgdejziyklmnoprstufhsiaaiuuaaknhu', strict=True))) | str.maketrans({'ч': 'ç', 'ш': 'ş', 'ю': 'yu', 'я': 'ya', 'ь': '', 'ъ': ''})


def uz_fold(t):
    t = t.lower().translate(CYR).replace('ch', 'ç').replace('sh', 'ş').replace('gh', 'g').replace('kh', 'h').replace('ng', 'n')
    return re.sub(r'(.)\1+', r'\1', norm(t.translate(UZ_FOLD)))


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


PER_LINE = '--per-line' in sys.argv     # keep each line that passes even when others of its take fail


def split_by_pauses(b, take, x):
    """Fallback when Whisper loses its way in a long take: the takes are asked for a pause of two seconds between
    paragraphs, so cut in the middle of the n-1 longest silences. Every line is still checked on its own."""
    n = len(b['lines'])
    voiced = silences(x, 0, len(x) // FRAME)
    head = voiced[0][1] if voiced and voiced[0][0] == 0 else 0
    tail = voiced[-1][0] if voiced and voiced[-1][1] >= len(x) // FRAME else len(x) // FRAME
    runs = sorted((r for r in voiced if r[0] > head and r[1] < tail), key=lambda r: r[0] - r[1])[:n - 1]
    if len(runs) < n - 1 or any((e - s) * FRAME / SR < 0.6 for s, e in runs):
        return None
    cuts = sorted((s + e) / 2 * FRAME / SR for s, e in runs)
    edges = [max(0.0, head * FRAME / SR - .05)] + cuts + [min(len(x) / SR, tail * FRAME / SR + .08)]
    res = [{'id': L['id'], 'want': L['text'], 'start': round(edges[i], 2), 'end': round(edges[i + 1], 2)}
           for i, L in enumerate(b['lines'])]
    return write_checked(b, take, res, per_line=PER_LINE)


def split(b, take):
    r = split_by_words(b, take)
    if not r['ok'] and b['lang'] == 'uz':
        # --per-line: the second cut deletes the files of the lines it fails, so keep the first cut's good ones
        files = [LINES / (L['id'].replace('/', '__') + '.wav') for L in b['lines']]
        good = {f: f.read_bytes() for f in files if f.exists()} if PER_LINE else {}
        p = split_by_pauses(b, take, load(take))
        if p and (p['ok'] or sum(not l['why'] for l in p['lines']) > sum(not l['why'] for l in r.get('lines', []))):
            if PER_LINE and not p['ok']:      # the lines of this cut are the ones on disk
                return p
            r = p
        for f, data in good.items():
            f.write_bytes(data)
    return r


def split_by_words(b, take):
    """Whisper the whole take with word times, align its letters to the script's letters,
    and cut between lines at the longest silence between one line's last letter and the next one's first."""
    x = load(take)
    fold = uz_fold if b['lang'] == 'uz' else norm
    pad = int(SR * 0.3)
    xp = np.pad(x, (pad, pad))
    wc, wl = [], []                                   # wanted letters and their line index
    for li, L in enumerate(b['lines']):
        for c in fold(L['text']):
            wc.append(c); wl.append(li)
    n = len(b['lines'])
    script = (PROMPT.get(b['lang'], '') + ' ' + ' '.join(l['text'] for l in b['lines']))[:400].strip()
    # uz: the script in the prompt can make Whisper skip those very words, so it gets the short prompt, then none
    for prompt in ([PROMPT[b['lang']], None] if b['lang'] in PROMPT else [script]):
        words = [w for sg in whisper(b['lang']).transcribe(xp, language=b['lang'], beam_size=5, word_timestamps=True,
                                                           condition_on_previous_text=False, initial_prompt=prompt)[0]
                 for w in sg.words]
        hc, ht = [], []                               # heard letters and their times
        for w in words:
            t = fold(w.word)
            ws = max(0.0, w.start - 0.3)
            we = max(ws, w.end - 0.3)
            for i, c in enumerate(t):
                hc.append(c); ht.append(ws + (we - ws) * (i + .5) / len(t))
        m = difflib.SequenceMatcher(None, wc, hc, autojunk=False)
        first, last = {}, {}
        for blk in m.get_matching_blocks():
            for k in range(blk.size):
                li, t = wl[blk.a + k], ht[blk.b + k]
                first.setdefault(li, t); last[li] = t
        if len(first) == n: break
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
    res = [{'id': L['id'], 'want': L['text'], 'start': round(edges[i], 2), 'end': round(edges[i + 1], 2)}
           for i, L in enumerate(b['lines'])]
    return write_checked(b, take, res, per_line=PER_LINE)


def cut(take, a0, a1, dst):
    """One line, cut from the DECODED take. Never `-ss X -i take`: AI Studio's wav downloads carry a wrong
    byte rate in their header (96000 for 24 kHz mono 16-bit = twice the real one), so ffmpeg's input
    seek lands at 2·X — the file got another line's words, or nothing at all past half the take."""
    af = (f'atrim=start={a0}:end={a1},asetpts=PTS-STARTPTS,'
          'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse,'
          'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse')
    # loudnorm runs as its own pass: chained after areverse it can hang ffmpeg forever on some pieces
    raw = Path(str(dst) + '.raw.wav')
    ff = ['ffmpeg', '-y', '-v', 'error', '-i']
    subprocess.run(ff + [str(take), '-af', af, '-ac', '1', '-ar', '24000', str(raw)], check=True, timeout=120)
    subprocess.run(ff + [str(raw), '-af', 'loudnorm=I=-18:TP=-2', '-ac', '1', '-ar', '24000', str(dst)], check=True, timeout=120)
    raw.unlink(missing_ok=True)


def write_checked(b, take, res, per_line=False):
    """Cut every line, then check THE FILE THAT WAS WRITTEN (not the in-memory slice): Whisper without a
    prompt, the whole-line score, and both ends (no words of the line cut off, no neighbour's words leaked in).
    Lines are only moved into LINES when every line of the take passes (per_line: each line that passes;
    a line that fails gets NO file — no audio is better than the wrong audio)."""
    from voice_verify import check
    tmp = ST / f'lines_tmp_{take.stem}'; tmp.mkdir(parents=True, exist_ok=True)
    ok = True
    for r in res:
        dst = tmp / (r['id'].replace('/', '__') + '.wav')
        cut(take, r['start'], r['end'], dst)
        dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(dst)],
                                   capture_output=True, text=True).stdout.strip() or 0)
        xp = np.pad(load(dst), (int(SR * 0.3), int(SR * 0.3)))
        # with a prompt Whisper sometimes drops a line's first words: a failing uz line gets a second hearing without it
        for i, prompt in enumerate([PROMPT[b['lang']], None] if b['lang'] in PROMPT else [None]):
            seg, _ = whisper(b['lang']).transcribe(xp, language=b['lang'], beam_size=5, condition_on_previous_text=False, initial_prompt=prompt)
            heard = ''.join(sg.text for sg in seg).strip()
            sc, why = check(r['want'], heard, lang=b['lang'])
            if not i or not why: r['heard'], r['score'], r['why'] = heard, sc, why
            if not why: break
        if dur < 0.3: r['why'].append(f'empty file ({dur:.2f} s)')
        # a line read twice passes the word check (Whisper drops the repeat): the length gives it away
        if b['lang'] == 'uz' and len(r['want']) > 20 and len(r['want']) / dur < 6.5: r['why'].append(f'too long ({dur:.1f} s): read twice?')
        ok &= not r['why']
    out = {'ok': ok, 'lines': res}
    LINES.mkdir(parents=True, exist_ok=True)
    for r in res:
        n = r['id'].replace('/', '__') + '.wav'
        if ok or (per_line and not r['why']): (tmp / n).replace(LINES / n)
        else:
            (tmp / n).unlink(missing_ok=True)
            if per_line: (LINES / n).unlink(missing_ok=True)
    if not ok:
        out['error'] = 'line text does not match: ' + ', '.join(f"{r['id']} ({'; '.join(r['why'])})" for r in res if r['why'])
    return out


def takes_now():
    return {p.stem: p for p in TAKES.iterdir() if p.suffix.lower() in ('.wav', '.mp3', '.m4a', '.ogg', '.flac')}


def main():
    batches = {b['id']: b for b in json.loads((ST / 'batches.json').read_text())}
    report = json.loads(REPORT.read_text()) if REPORT.exists() else {}
    redo = {a for a in sys.argv[sys.argv.index('--redo') + 1:] if not a.startswith('--')} if '--redo' in sys.argv else None
    if '--recut' in sys.argv:            # cut again at the report's times (files written by the old seek bug)
        k, n = map(int, next((a.split('=')[1] for a in sys.argv if a.startswith('--shard=')), '0/1').split('/'))
        for j, (bid, take) in enumerate(sorted(takes_now().items())):
            rep = report.get(bid)
            if j % n != k: continue
            if bid not in batches or not rep or not rep.get('ok') or rep.get('mtime') != take.stat().st_mtime: continue
            r = write_checked(batches[bid], take, [{f: L[f] for f in ('id', 'want', 'start', 'end')} for L in rep['lines']], per_line=True)
            r['mtime'] = take.stat().st_mtime; r['recut'] = True
            out = ST / f'recut_{k}of{n}.json'          # one file per shard: shards run side by side
            done = json.loads(out.read_text()) if out.exists() else {}
            done[bid] = r; out.write_text(json.dumps(done, ensure_ascii=False, indent=1))
            print(('✓ ' if r['ok'] else '✗ ') + bid, '' if r['ok'] else '— ' + r['error'], flush=True)
        return
    takes = takes_now()
    k, n = map(int, next((a.split('=')[1] for a in sys.argv if a.startswith('--shard=')), '0/1').split('/'))
    out_report = REPORT if n == 1 else ST / f'report_{k}of{n}.json'   # shards: one report each, merge after
    out_report = Path(next((a.split('=', 1)[1] for a in sys.argv if a.startswith('--report-to=')), out_report))
    for j, (bid, take) in enumerate(sorted(takes.items())):
        if j % n != k: continue
        if bid not in batches:
            print('?', take.name, '— no batch with this id'); continue
        if redo is not None and bid not in redo: continue
        if redo is None and report.get(bid, {}).get('ok') and report[bid].get('mtime') == take.stat().st_mtime: continue
        r = split(batches[bid], take); r['mtime'] = take.stat().st_mtime
        if not r['ok'] and '--no-requeue' not in sys.argv:
            # first failure: move the take aside so `record.mjs --all` records it again; a second
            # failure stays in the report for a person to look at
            rej = ST / 'takes_rejected'; rej.mkdir(exist_ok=True)
            if not (rej / take.name).exists():
                take.rename(rej / take.name); r['requeued'] = True
        report[bid] = r
        if out_report is REPORT: REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=1))
        else:
            mine = json.loads(out_report.read_text()) if out_report.exists() else {}
            mine[bid] = r; out_report.write_text(json.dumps(mine, ensure_ascii=False, indent=1))
        print(('✓ ' if r['ok'] else '✗ ') + bid, '' if r['ok'] else '— ' + r['error'], flush=True)
    done = [b for b in batches if report.get(b, {}).get('ok')]
    bad = [b for b in batches if b in report and not report[b]['ok']]
    print(f'\n{len(done)}/{len(batches)} takes good · {len(bad)} to record again · {len(batches) - len(done) - len(bad)} not recorded')
    for b in bad:
        print('  again:', b, '—', report[b]['error'])


if __name__ == '__main__':
    main()
