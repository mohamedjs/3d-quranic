// Ambience is synthesised (wind, water, birds, footsteps) so the game ships no audio files.
// Character voices use the browser's speech synthesis. Quran recitation NEVER goes
// through here — it is recorded audio played by recitation.js.
import { waitUntilCalm, yieldToMain } from './yield.js';
let ctx, master, amb, water, music, noiseBuf, ambStarted = false;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const Sound = {
  get ready() { return !!ctx; },
  start(settings) {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
    // Keep only AudioContext creation + GainNode setup synchronous inside the tap gesture (<1 ms)
    // so iOS/mobile unlocks audio without adding 50 ms of noise-buffer generation to INP.
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = settings.volume; master.connect(ctx.destination);
    amb = ctx.createGain(); amb.connect(master);
    water = ctx.createGain(); water.gain.value = 0; water.connect(amb);
    music = ctx.createGain(); music.gain.value = 0; music.connect(master);
    this.setMusic(settings.music);
    if (ambStarted) return;
    ambStarted = true;
    const initialMusic = settings.music;
    setTimeout(async () => {
      if (!ctx) return;
      const len = ctx.sampleRate * 3;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0); let last = 0;
      const chunk = 24000;
      for (let i = 0; i < len; i++) {
        if (i > 0 && i % chunk === 0) await yieldToMain();
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        d[i] = last * 3.5;
      }
      noiseBuf = buf;
      // wind: brown noise, low-passed, slowly breathing
      const wind = this.loop(), lp = ctx.createBiquadFilter(), wg = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      lp.type = 'lowpass'; lp.frequency.value = 380; wg.gain.value = 0.22; lfo.frequency.value = 0.07; lg.gain.value = 0.12;
      lfo.connect(lg).connect(wg.gain); wind.connect(lp).connect(wg).connect(amb); lfo.start();
      // flowing water: band-passed, faded in near the river and canals
      const wsrc = this.loop(), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.6;
      wsrc.playbackRate.value = 3; wsrc.connect(bp).connect(water);
      // optional soft pad (off by default)
      const mf = ctx.createBiquadFilter(); mf.type = 'lowpass'; mf.frequency.value = 700; mf.connect(music);
      for (const f of [110, 164.81, 220.5]) { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = 0.05; o.connect(g).connect(mf); o.start(); }
      this.setMusic(this.musicOn ?? initialMusic);
      const birdLoop = () => { if (Math.random() < 0.55) this.chirp(); setTimeout(birdLoop, 600 + Math.random() * 2200); };
      birdLoop();
    }, 0);
  },
  loop() { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(); return s; },
  chirp() {
    if (!ctx || amb.gain.value < 0.05) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
    p.pan.value = Math.random() * 1.6 - 0.8;
    const base = 2600 + Math.random() * 1800, notes = 2 + ((Math.random() * 4) | 0);
    for (let i = 0; i < notes; i++) {
      const s = t + i * 0.11;
      o.frequency.setValueAtTime(base * (1 + Math.random() * 0.2), s);
      o.frequency.exponentialRampToValueAtTime(base * (0.7 + Math.random() * 0.6), s + 0.08);
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.035, s + 0.015); g.gain.exponentialRampToValueAtTime(0.001, s + 0.09);
    }
    o.connect(g).connect(p).connect(amb); o.start(t); o.stop(t + notes * 0.11 + 0.1);
  },
  step(surface) {
    if (!ctx || !noiseBuf) return;
    const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.playbackRate.value = 4;
    f.type = 'bandpass'; f.frequency.value = { wood: 350, sand: 700, grass: 1400 }[surface] ?? 900; f.Q.value = 1.2;
    g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    s.connect(f).connect(g).connect(amb); s.start(t, Math.random() * 2, 0.1);
  },
  // coin pickup: a bright two-note "ding"; `step` climbs a pentatonic scale for quick pickups
  coin(step = 0, big = false) {
    if (!ctx) return;
    const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24], t = ctx.currentTime;
    const f = (big ? 660 : 988) * Math.pow(2, PENTA[Math.min(step, PENTA.length - 1)] / 12);
    const out = ctx.createGain(); out.gain.value = big ? 0.2 : 0.14; out.connect(master);
    [[f, 0, 0.16], [f * 1.5, 0.07, 0.34]].forEach(([fr, d, len]) => {
      for (const [type, mul, v] of [['sine', 1, 1], ['triangle', 2, 0.25]]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; o.frequency.value = fr * mul;
        g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(v, t + d + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + d + len);
        o.connect(g).connect(out); o.start(t + d); o.stop(t + d + len + 0.02);
      }
    });
    if (big) setTimeout(() => this.combo(0.6), 90);
  },
  // ten in a row: a soft rising arpeggio
  combo(vol = 1) {
    if (!ctx) return;
    const t = ctx.currentTime, out = ctx.createGain(); out.gain.value = 0.12 * vol; out.connect(master);
    [1046.5, 1318.5, 1568, 2093].forEach((fr, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), s = t + i * 0.075;
      o.type = 'triangle'; o.frequency.value = fr;
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(1, s + 0.01); g.gain.exponentialRampToValueAtTime(0.001, s + 0.45);
      o.connect(g).connect(out); o.start(s); o.stop(s + 0.5);
    });
  },
  // a story just opened (its coin share reached): a bright rising fanfare over a warm chord
  unlock() {
    if (!ctx) return;
    const t = ctx.currentTime, out = ctx.createGain(); out.gain.value = 0.16; out.connect(master);
    const notes = [[523.25, 0], [659.25, 0.09], [783.99, 0.18], [1046.5, 0.27], [1318.5, 0.42], [1568, 0.42]];
    for (const [fr, d] of notes) for (const [type, mul, v] of [['triangle', 1, 1], ['sine', 2, 0.3]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(), s = t + d, len = d > 0.4 ? 1.1 : 0.4;
      o.type = type; o.frequency.value = fr * mul;
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(v, s + 0.012); g.gain.exponentialRampToValueAtTime(0.001, s + len);
      o.connect(g).connect(out); o.start(s); o.stop(s + len + 0.05);
    }
    setTimeout(() => this.combo(0.8), 520);
  },
  setWater(dist) { if (ctx) water.gain.setTargetAtTime(0.35 * (1 - smooth(3, 28, dist)), ctx.currentTime, 0.5); },
  // explore: full ambience · dialogue: softened · quran: silence so only the recitation is heard
  mode(m) {
    if (!ctx) return;
    const t = ctx.currentTime;
    amb.gain.setTargetAtTime({ explore: 1, dialogue: 0.4, quran: 0 }[m] ?? 1, t, 0.4);
    music.gain.setTargetAtTime(m === 'quran' || !this.musicOn ? 0 : 0.5, t, 0.4);
  },
  setVolume(v) { if (ctx) master.gain.value = v; },
  setMusic(on) { this.musicOn = on; if (ctx) music.gain.setTargetAtTime(on ? 0.5 : 0, ctx.currentTime, 0.5); },
};

// Character voices (never Quran). Order of preference:
//  1. a good installed system voice for the language (Windows/macOS/Android usually have one)
//  2. for Arabic: Piper neural TTS running in the page (ar_JO-kareem), downloaded once
//     (~63 MB) into the browser's private storage — this is what makes Linux Chrome talk,
//     since it ships no Arabic voice and speech-dispatcher only offers robotic eSpeak
//  3. nothing: the dialogue box always shows the text, so the game never waits on speech
const PIPER_VOICE = { ar: 'ar_JO-kareem-medium' };
const voiceAudio = new Audio();   // separate element: recitation has its own, they never mix
let piper = null, piperState = 'idle', token = 0;
const sentences = t => t.match(/[^.!?؟،,:«»"“”]+[.!?؟،,:«»"“”]*/g)?.map(x => x.trim()).filter(Boolean) ?? [t];

export const Voice = {
  enabled: true,
  onStatus: null,                     // (state, percent) → UI toast
  system(lang) {
    const vs = window.speechSynthesis?.getVoices() ?? [];
    const mine = vs.filter(v => v.lang.toLowerCase().startsWith(lang) && !/espeak/i.test(v.name));
    return mine.find(v => /google|natural|premium|online/i.test(v.name)) || mine[0] || null;
  },
  pick(lang) { return this.system(lang) || (PIPER_VOICE[lang] && piperState !== 'failed') ; },
  // Warm the recorded-voices manifest when idle. Piper neural TTS (~63 MB ONNX model whose
  // _OrtCreateSession stalls the main thread for ~4.6 s on phones) is only loaded lazily on
  // demand inside speak() if a line has no pre-recorded MP3 and no system voice — never eagerly,
  // since all Arabic story lines ship pre-recorded in public/audio/manifest.json.
  prepare() {
    this.warmManifest();
  },
  async loadPiper(lang) {
    if (!PIPER_VOICE[lang] || this.system(lang) || piperState !== 'idle') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;   // offline: text only, try again next start
    piperState = 'loading';
    try {
      await waitUntilCalm(1800, 3500);
      if (this.system(lang) || (typeof navigator !== 'undefined' && navigator.onLine === false)) { piperState = 'idle'; return; }
      const { TtsSession } = await import('@mintplex-labs/piper-tts-web');
      await waitUntilCalm(1500, 3000);
      piper = await TtsSession.create({
        voiceId: PIPER_VOICE[lang],
        progress: p => { if (p.total) this.onStatus?.('download', Math.round(p.loaded * 100 / p.total)); },
      });
      piperState = 'ready'; this.onStatus?.('ready', 100);
    } catch (e) {
      piperState = 'failed'; console.error('Piper TTS:', e); this.onStatus?.('failed', 0, e.message);
    }
  },
  // Recorded voice lines (public/audio/manifest.json: { "<exact text>": "audio/<file>" }),
  // made offline with tools/voice_lines.py + Habibi-TTS. Played first; TTS is the fallback.
  manifest: null,
  warmManifest() {
    if (this.manifest || typeof fetch === 'undefined') return;
    waitUntilCalm(1200, 3000).then(() => {
      if (!this.manifest) this.manifest = fetch('./audio/manifest.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}));
    });
  },
  // `who` ("<story>/<speaker>") picks that speaker's own take when two characters say the same
  // words (the build adds "<story>/<speaker>|<text>" keys for those); else the text alone.
  async recorded(text, who) {
    if (!this.manifest) this.manifest = fetch('./audio/manifest.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}));
    const m = await this.manifest, own = who && m[who + '|' + text];
    return (typeof own === 'string' && own) || (typeof m[text] === 'string' && m[text]) || null;
  },
  // Plays one clip on the voice element. Resolves true when it played to its end, false when it
  // was cut off (a newer line, cancel) or failed. Only events of THIS clip count: the `pause` that
  // cancel() queued for the previous clip arrives before this clip's `playing` and is ignored, so
  // it can no longer end the new line early.
  clip(url, rate, my) {
    return new Promise(resolve => {
      let started = false, settled = false;
      const end = v => {
        if (settled) return; settled = true;
        voiceAudio.removeEventListener('playing', onPlaying); voiceAudio.removeEventListener('pause', onPause);
        voiceAudio.removeEventListener('ended', onEnded); voiceAudio.removeEventListener('error', onError);
        resolve(v);
      };
      const onPlaying = () => { started = true; if (my !== token) end(false); };
      // a clip that reaches its end fires `pause` (with .ended set) right before `ended`
      const onPause = () => { if (started || my !== token) end(voiceAudio.ended && my === token); };
      const onEnded = () => end(my === token);
      const onError = () => end(false);
      voiceAudio.addEventListener('playing', onPlaying); voiceAudio.addEventListener('pause', onPause);
      voiceAudio.addEventListener('ended', onEnded); voiceAudio.addEventListener('error', onError);
      voiceAudio.src = url; voiceAudio.playbackRate = rate;
      voiceAudio.play().catch(e => end(e?.name === 'NotAllowedError' ? 'blocked' : false));
    });
  },
  // Resolves when the line has been spoken: true = a voice played to the end,
  // false = nothing was voiced (disabled, still downloading, blocked, or interrupted).
  // Every await is followed by a token check: a line that was interrupted while its clip was
  // still loading must NEVER fall back to speech synthesis — that used to read the old line
  // aloud (and, with Piper, take over the voice element) while the box showed the new one.
  async speak(text, lang, who) {
    this.cancel();
    if (!this.enabled) return false;
    const my0 = token, file = await this.recorded(text, who);
    if (my0 !== token) return false;                             // a newer line started meanwhile
    if (file) {
      const ok = await this.clip('./' + file, 1, my0);
      if (ok === true || my0 !== token) return ok === true;
      if (ok !== 'blocked' && voiceAudio.error == null) return false;   // stopped, not broken: no fallback
      /* missing / undecodable file, or autoplay blocked → fall back to TTS */
    }
    const clean = text.replace(/ﷺ/g, lang === 'ar' ? 'صلى الله عليه وسلم' : lang === 'ru' ? 'мир ему' : lang === 'de' ? 'Friede sei mit ihm' : lang === 'fr' ? 'paix et salut sur lui' : 'peace be upon him');
    const v = this.system(lang);
    if (v && window.speechSynthesis) {
      const u = new SpeechSynthesisUtterance(clean); u.voice = v; u.lang = v.lang; u.rate = 0.92;
      const my = token;
      return new Promise(r => {
        u.onend = () => r(my === token); u.onerror = () => r(false);
        speechSynthesis.speak(u);
      });
    }
    if (PIPER_VOICE[lang] && piperState === 'idle') { this.loadPiper(lang); return false; }
    if (piperState !== 'ready' || !PIPER_VOICE[lang]) return false;   // still downloading: text only
    // synthesise sentence by sentence; the next one renders while the current one plays
    // (never ++token here: that used to cancel whichever line was current by then)
    const my = token, parts = sentences(clean);
    let next = piper.predict(parts[0]);
    for (let i = 0; i < parts.length; i++) {
      let wav; try { wav = await next; } catch (e) { console.error('Piper TTS:', e); return false; }
      if (my !== token) return false;
      if (i + 1 < parts.length) next = piper.predict(parts[i + 1]);
      const url = URL.createObjectURL(wav);
      const ok = await this.clip(url, 0.95, my);
      URL.revokeObjectURL(url);
      if (my !== token || ok !== true) return false;
    }
    return true;
  },
  cancel() { token++; window.speechSynthesis?.cancel(); voiceAudio.pause(); },
};
