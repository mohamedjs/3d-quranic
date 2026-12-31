// The Quran experience: verse text, recorded recitation, word-by-word highlighting.
// Text and audio come only from QuranService. Nothing here is spoken by TTS.
import { SURAHS_UZ } from './surahsUz.js';
import { QuranService } from './quran.js';
import { audioSrc } from './quranCache.js';
import { waitUntilCalm } from './yield.js';
import { isAway, onAway, whenBack } from './appAway.js';

const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
export const audio = new Audio();
audio.preload = 'auto';
// Called from the start tap so later play() calls are allowed (iOS needs the same element).
export function primeAudio() { audio.src = SILENT; audio.play().catch(() => {}); }

const fmt = s => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');
const PLAY = '<svg class="ic" aria-hidden="true"><use href="#i-play"/></svg>';
const PAUSE = '<svg class="ic" aria-hidden="true"><use href="#i-pause"/></svg>';

// A step may ask for part of one verse: `words: [first, last]` (1-based word positions,
// inclusive). Only those words are shown, and — when the reciter has word timings — only
// that stretch of the recording is played; without timings the whole verse is played.
// A partial verse shows the step's own `meaning` ({ar, en}) instead of the whole verse's
// tafsir/translation, which would explain the parts that were left out.
export function playRecitation({ from, to, words: part, meaning: note }, { reciter, lang, meaning, S }) {
  const R = document.getElementById('quran'), $ = s => R.querySelector(s);
  const text = $('.q-text'), msg = $('.q-msg'), toggle = $('.q-toggle');
  const progBar = $('.q-progress i'), timeEl = $('.q-time');
  let lastPlaying = null, lastTimeStr = '', lastPct = -1;
  R.hidden = false; R.dir = lang === 'ar' ? 'rtl' : 'ltr';
  requestAnimationFrame(() => R.classList.add('show'));
  msg.hidden = true; text.textContent = S.loading; text.classList.add('loading');
  $('.q-meaning').textContent = ''; $('.q-meaning').classList.remove('ready');
  $('.q-src').textContent = ''; $('.q-src').classList.remove('ready');
  $('.q-dots').innerHTML = ''; progBar.style.width = '0';
  for (const k of ['.q-surah', '.q-sub', '.q-vno', '.q-reciter']) $(k).textContent = '';   // nothing left over from the last recitation
  $('.q-time').textContent = '0:00';
  $('.q-retry').textContent = S.retry; $('.q-giveup').textContent = S.skip; $('.q-skip').title = S.skip;

  let verses = [], i = 0, raf = 0, done = false, spans = [], lastWord = -1, clip = null, preloadToken = 0, playSeq = 0, held = false;
  const preloader = new Audio(); preloader.preload = 'metadata';

  return new Promise(resolve => {
    const finish = () => {
      if (done) return; done = true; offAway();
      clearTimeout(autoGo); cancelAnimationFrame(raf); audio.pause(); audio.onended = audio.onerror = audio.onplay = audio.onpause = null;
      R.classList.remove('show'); setTimeout(() => { R.hidden = true; resolve(); }, 700);
    };
    let autoGo = 0;
    // in the background the recitation stops; it goes on from the same word on return, unless the child had paused it
    const offAway = onAway(away => {
      if (away) { if (!audio.paused) { held = true; audio.pause(); } }
      else if (held) { held = false; audio.play().catch(() => {}); }
    });
    const fail = m => { audio.pause(); msg.hidden = false; msg.classList.remove('soft'); msg.querySelector('p').textContent = m; $('.q-giveup').textContent = S.skip; };
    // Offline and this story's verses were never played / downloaded: say so kindly and let the
    // story go on by itself (the Journal replays them later); «try again» stays for when the
    // connection is back.
    const offlineFail = () => {
      fail(S.offlineVerse); msg.classList.add('soft'); $('.q-giveup').textContent = S.continue;
      text.classList.remove('loading'); text.textContent = '';
      clearTimeout(autoGo); autoGo = setTimeout(() => { if (!msg.hidden) finish(); }, 9000);
    };
    const offlineish = e => navigator.onLine === false || (e instanceof TypeError && /fetch|network|load failed/i.test(e.message || ''));
    $('.q-retry').onclick = () => { clearTimeout(autoGo); msg.hidden = true; verses.length ? playVerse(i) : load(); };
    $('.q-giveup').onclick = finish; $('.q-skip').onclick = finish;
    toggle.onclick = () => (audio.paused ? audio.play().catch(() => {}) : audio.pause());
    $('.q-replay').onclick = () => verses.length && playVerse(0);
    audio.onplay = () => { toggle.innerHTML = PAUSE; }; audio.onpause = () => { toggle.innerHTML = PLAY; };
    audio.onended = () => {
      if (done) return;
      clip && (clip.over = true);
      if (i + 1 < verses.length) setTimeout(() => !done && playVerse(i + 1), 450);
      else { spans.forEach(s => s.classList.add('read')); setTimeout(finish, 1600); }
    };
    audio.onerror = () => {
      if (done || !verses.length || audio.src === SILENT) return;
      if (navigator.onLine === false) offlineFail(); else fail(`${S.audioErr} (${audio.error?.message || audio.src})`);
    };

    async function load() {
      try {
        const surahNo = +from.split(':')[0];
        const [surah, vs, reciters] = await Promise.all([
          QuranService.getSurah(surahNo), QuranService.getVerses(from, to, reciter), QuranService.getReciters().catch(() => []),
        ]);
        verses = vs;
        clip = null;
        if (Array.isArray(part) && verses.length === 1) {
          const v = verses[0], a = Math.max(0, part[0] - 1), b = Math.min(v.words.length - 1, part[1] - 1);
          const t0 = v.timing.find(t => t.word === a), t1 = [...v.timing].reverse().find(t => t.word === b);
          clip = { a, b, from: t0?.from, to: t1?.to, timed: !!(t0 && t1 && t1.to > t0.from) };
        }
        $('.q-surah').textContent = `سورة ${surah.nameArabic}`;
        $('.q-sub').textContent = lang === 'uz' ? `${SURAHS_UZ[surahNo - 1]} surasi` : `Surah ${surah.nameSimple} · ${surah.nameTranslated}`;
        const rc = reciters.find(r => r.id === reciter);
        $('.q-reciter').textContent = `${S.reciting}: ${rc ? rc.name + (rc.style ? ` (${rc.style})` : '') : '#' + reciter}`;
        $('.q-dots').innerHTML = verses.map(() => '<i></i>').join('');
        if (!verses.every(v => v.audioUrl)) return fail(S.noAudio);
        playVerse(0); tick();
      } catch (e) { if (offlineish(e)) offlineFail(); else fail(`${S.offline}\n${e.message}`); }
    }

    function render(k) {
      const v = verses[k];
      text.classList.remove('loading'); text.textContent = '';
      const a = clip?.a ?? 0, b = clip?.b ?? v.words.length - 1;
      if (a > 0) text.append('… ');
      spans = v.words.slice(a, b + 1).map((w, n) => {
        const s = document.createElement('span'); s.className = 'w'; s.textContent = w;
        text.append(s); if (a + n < b) text.append(' ');
        return s;
      });
      if (b < v.words.length - 1) text.append(' …');
      else { const end = document.createElement('span'); end.className = 'ayah-end'; end.textContent = v.end; text.append(' ', end); }
      text.classList.toggle('whole', !v.timing.length);
      text.classList.remove('enter'); requestAnimationFrame(() => text.classList.add('enter'));
      $('.q-vno').textContent = clip ? `${S.partOf} ${v.verse}` : `${S.verse} ${v.verse} · ${k + 1} ${S.of} ${verses.length}`;
      [...$('.q-dots').children].forEach((d, n) => { d.className = n < k ? 'done' : n === k ? 'on' : ''; });
      const m = $('.q-meaning'), src = $('.q-src');
      const setMeaning = (txt, source) => {
        m.textContent = txt; src.textContent = source;
        m.classList.toggle('ready', !!txt); src.classList.toggle('ready', !!source);
      };
      setMeaning('', '');
      if (!meaning) return;
      if (clip) { const t = note?.[lang] ?? (lang !== 'ar' ? note?.en : null) ?? note?.ar; if (t) setMeaning(t, `${S.simple} · ${v.key}`); lastWord = -1; return; }
      if (lang !== 'ar') { const tx = lang === 'ru' ? v.translationRu || v.translation : (lang === 'de' || lang === 'fr' || lang === 'uz') ? v.translationLocal || v.translation : v.translation; setMeaning(lang === 'de' ? `„${tx}“` : lang === 'fr' ? `« ${tx} »` : lang === 'uz' ? `«${tx}»` : `“${tx}”`, `${S.translation} · ${v.key}`); }
      else QuranService.getTafsir(v.key).then(t => { if (verses[i] === v) setMeaning(t.text, `${S.tafsir} · ${v.key}`); }).catch(() => {});
      lastWord = -1;
    }

    function playVerse(k) {
      const seq = ++playSeq; held = false;
      if (isAway()) { whenBack().then(() => { if (!done && seq === playSeq) playVerse(k); }); return; }
      i = k; render(k); msg.hidden = true;
      // in the apps: the saved copy of this verse's mp3 (7 days), else the CDN while it is saved for next time
      audioSrc(verses[k].audioUrl).then(src => { if (!done && seq === playSeq) start(k, src); });
    }

    function start(k, src) {
      audio.src = src; audio.currentTime = 0;
      if (clip?.timed) {
        clip.over = false;
        const seek = () => { audio.currentTime = clip.from / 1000; };
        if (audio.readyState >= 1) seek(); else audio.addEventListener('loadedmetadata', seek, { once: true });
      }
      audio.play().catch(e => e.name !== 'AbortError' && fail(e.name === 'NotAllowedError' ? S.tapToPlay : `${S.audioErr} (${e.message})`));
      const next = verses[k + 1];
      const myPreload = ++preloadToken;
      if (next?.audioUrl) {
        waitUntilCalm(1500, 3000).then(() => {
          if (done || myPreload !== preloadToken) return;
          preloader.preload = 'auto';
          audioSrc(next.audioUrl).then(src => { if (!done && myPreload === preloadToken) preloader.src = src; });
        });
      }
    }

    function tick() {
      raf = requestAnimationFrame(tick);
      const v = verses[i]; if (!v) return;
      const t = audio.currentTime * 1000, dur = audio.duration;
      const playing = !audio.paused;
      if (playing !== lastPlaying) { lastPlaying = playing; text.classList.toggle('playing', playing); }
      if (clip?.timed && !clip.over && playing && t >= clip.to) {   // end of the chosen words
        clip.over = true; audio.pause(); audio.onended?.();
      }
      if (v.timing.length) {
        let w = lastWord;
        for (const seg of v.timing) if (t >= seg.from && t < seg.to) { w = seg.word - (clip?.a ?? 0); break; }
        if (w !== lastWord) { spans.forEach((s, n) => { s.classList.toggle('on', n === w); s.classList.toggle('read', n < w); }); lastWord = w; }
      }
      const f = clip?.timed ? Math.min(1, Math.max(0, (t - clip.from) / (clip.to - clip.from)))
        : isFinite(dur) && dur > 0 ? audio.currentTime / dur : 0;
      const pct = Math.round(((i + f) / verses.length) * 500) / 5;   // 0.2% resolution avoids 60 Hz micro-layouts
      if (pct !== lastPct) { lastPct = pct; progBar.style.width = `${pct}%`; }
      const ts = `${fmt(audio.currentTime)} / ${fmt(dur)}`;
      if (ts !== lastTimeStr) { lastTimeStr = ts; timeEl.textContent = ts; }
    }

    load();
  });
}
// exposed for the self-check in the browser console
window.__recitation = { audio };
