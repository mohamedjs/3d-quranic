// Ambience is synthesised (wind, water, birds, footsteps) so the game ships no audio files.
// Character voices play pre-recorded mp3s from public/audio/manifest.json. Quran recitation NEVER goes
// through here — it is recorded audio played by recitation.js.
import { waitUntilCalm, yieldToMain } from './yield.js';
import { isRemote, voiceBlob } from './voiceStore.js';
import { isAway, onAway, whenBack } from './appAway.js';
let ctx, master, amb, water, music, noiseBuf, ambStarted = false;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Silent while the game is in the background. Never awaited: resume() can stay pending for good when
// the phone wants a tap first, and the browser applies suspend/resume in the order they are called.
function syncCtx() {
  if (!ctx || ctx.state === 'closed') return;
  (isAway() ? ctx.suspend() : ctx.resume()).catch(() => {});
}
onAway(syncCtx);
// iOS may keep the sound interrupted after a call or another app: the next tap brings it back
addEventListener('pointerdown', () => { if (ctx && ctx.state !== 'running') syncCtx(); }, { capture: true, passive: true });

export const Sound = {
  get ready() { return !!ctx; },
  start(settings) {
    if (ctx) { if (ctx.state !== 'running') syncCtx(); return; }
    // Keep only AudioContext creation + GainNode setup synchronous inside the tap gesture (<1 ms)
    // so iOS/mobile unlocks audio without adding 50 ms of noise-buffer generation to INP.
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = settings.volume; master.connect(ctx.destination);
    amb = ctx.createGain(); amb.connect(master);
    water = ctx.createGain(); water.gain.value = 0; water.connect(amb);
    music = ctx.createGain(); music.gain.value = 0; music.connect(master);
    this.setMusic(settings.music);
    if (isAway()) syncCtx();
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
    if (!ctx || ctx.state !== 'running' || amb.gain.value < 0.05) return;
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
    if (!ctx || ctx.state !== 'running' || !noiseBuf) return;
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

// Character voices (never Quran): play only pre-recorded mp3 clips listed in
// public/audio/manifest.json (per language). Never fall back to synthetic TTS —
// if the manifest or a clip cannot load or play, warn once and let text continue.
const voiceAudio = new Audio();   // separate element: recitation has its own, they never mix
const MEDIA_ERR = { 1: 'MEDIA_ERR_ABORTED', 2: 'MEDIA_ERR_NETWORK', 3: 'MEDIA_ERR_DECODE', 4: 'MEDIA_ERR_SRC_NOT_SUPPORTED' };
let token = 0;
let cancelActiveClip = null;

export const Voice = {
  enabled: true,
  onUnavailable: null,            // () => void — fired at most once per session
  _notified: false,
  _warming: false,
  manifest: null,
  manifestFailed: false,
  _notifyUnavailable(reason) {
    console.warn('[voice]', reason);
    if (!this.enabled || this._notified) return;
    this._notified = true;
    this.onUnavailable?.();
  },
  loadManifest() {
    if (this.manifest) return this.manifest;
    this.manifest = fetch('./audio/manifest.json')
      .then(r => {
        if (!r.ok) throw new Error(`manifest HTTP ${r.status}`);
        return r.json();
      })
      .then(data => {
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('invalid manifest');
        return data;
      })
      .catch(e => {
        this.manifestFailed = true;
        this._notifyUnavailable(`manifest failed to load: ${e?.message || e}`);
        return {};
      });
    return this.manifest;
  },
  // Warm the recorded-voices manifest when idle so it never competes with taps.
  prepare() {
    this.warmManifest();
  },
  warmManifest() {
    if (this.manifest || this._warming || typeof fetch === 'undefined') return;
    this._warming = true;
    waitUntilCalm(1200, 3000).then(() => {
      if (!this.manifest) this.loadManifest();
    });
  },
  // `who` ("<story>/<speaker>") picks that speaker's own take when two characters say the same
  // words (the build adds "<story>/<speaker>|<text>" keys for those); else the text alone.
  // The girl hero ("<story>/player-girl") has her own keys; a line she has no take of yet
  // plays the boy's take, so a missing recording never leaves her silent.
  async recorded(text, who) {
    const m = await this.loadManifest(), own = who && m[who + '|' + text];
    const boy = who?.endsWith('/player-girl') && m[who.slice(0, -5) + '|' + text];
    return (typeof own === 'string' && own) || (typeof boy === 'string' && boy) || (typeof m[text] === 'string' && m[text]) || null;
  },
  // Plays one clip on the voice element. Resolves { ok: true } when it played to its end,
  // { ok: false, cancelled: true } when cut off by a newer line/cancel,
  // { ok: false, blocked: true } when blocked by browser autoplay policy, or
  // { ok: false, reason } on network/404/decode/play failure.
  // Only events of THIS clip count: the `pause` that cancel() queued for the previous clip
  // arrives before this clip's `playing` and is ignored, so it cannot end the new line early.
  clip(url, rate, my) {
    return new Promise(resolve => {
      if (my !== token) { resolve({ ok: false, cancelled: true }); return; }
      let started = false, settled = false, held = false, playAttempt = 0, loaded = false;
      let offAway = null;
      const cancel = () => end({ ok: false, cancelled: true });
      const end = v => {
        if (settled) return; settled = true;
        if (cancelActiveClip === cancel) cancelActiveClip = null;
        offAway?.();
        voiceAudio.removeEventListener('playing', onPlaying); voiceAudio.removeEventListener('pause', onPause);
        voiceAudio.removeEventListener('ended', onEnded); voiceAudio.removeEventListener('error', onError);
        resolve(v);
      };
      const onPlaying = () => {
        if (my !== token) { end({ ok: false, cancelled: true }); return; }
        started = true;
      };
      // a clip that reaches its end fires `pause` (with .ended set) right before `ended`
      const onPause = () => {
        if (my !== token) { end({ ok: false, cancelled: true }); return; }
        if (voiceAudio.ended) { end({ ok: true }); return; }
        if (held || !voiceAudio.paused) return;   // ignore our own pause while away (or a stale queued pause after fast resume)
        if (started) end({ ok: false, cancelled: true });
      };
      const onEnded = () => end(my === token ? { ok: true } : { ok: false, cancelled: true });
      const onError = () => {
        if (my !== token) { end({ ok: false, cancelled: true }); return; }
        const err = voiceAudio.error;
        const detail = err ? `${MEDIA_ERR[err.code] || 'MEDIA_ERR_' + err.code}${err.message ? ': ' + err.message : ''}` : 'audio error';
        end({ ok: false, reason: `failed to load/decode ${url} (${detail})` });
      };
      const playNow = () => {
        if (settled || my !== token) return;
        if (isAway()) { whenBack().then(playNow); return; }
        const attempt = ++playAttempt;
        if (!loaded) {
          loaded = true;
          voiceAudio.src = url;
          voiceAudio.playbackRate = rate;
        }
        voiceAudio.play().catch(e => {
          if (settled || my !== token) { end({ ok: false, cancelled: true }); return; }
          // pause() on going away aborts a pending play(); ignore it and resume on return
          if ((held || attempt !== playAttempt) && e?.name === 'AbortError') return;
          if (e?.name === 'NotAllowedError') { end({ ok: false, blocked: true }); return; }
          end({ ok: false, reason: `play() rejected for ${url} (${e?.name || 'Error'}: ${e?.message || e})` });
        });
      };
      cancelActiveClip = cancel;
      voiceAudio.addEventListener('playing', onPlaying); voiceAudio.addEventListener('pause', onPause);
      voiceAudio.addEventListener('ended', onEnded); voiceAudio.addEventListener('error', onError);
      offAway = onAway(away => {
        if (settled || my !== token) return;
        if (away) {
          if (!loaded) return;
          held = true;
          playAttempt++;
          voiceAudio.pause();
        } else if (held) {
          held = false;
          playNow();
        }
      });
      whenBack().then(playNow);   // a line asked for in the background waits for the return
    });
  },
  // Fetch lines that are about to be spoken, so a weak connection leaves no silence between them.
  // items: [{ text, who }] in the order they will be said. The newest call replaces what is still
  // queued. Failures are silent: speak() then plays the file straight from its URL.
  _blobs: new Map(),             // file → Promise<Blob|null>, oldest first
  _queue: [],
  _fetching: 0,
  async prefetch(items) {
    if (!this.enabled || !items?.length) return;
    const m = await this.loadManifest();
    if (this.manifestFailed || !m) return;
    const files = await Promise.all(items.map(i => this.recorded(i.text, i.who)));
    this._queue = [...new Set(files)].filter(f => f && !this._blobs.has(f));
    this._pump();
  },
  _pump() {
    while (this._fetching < 2 && this._queue.length) {
      const f = this._queue.shift();
      if (this._blobs.has(f)) continue;
      this._fetching++;
      const p = isRemote(f).then(far => (far ? voiceBlob(f) : fetch('./' + f, { priority: 'low' }).then(r => (r.ok ? r.blob() : null)))).catch(() => null)
        .then(b => { if (!b) this._blobs.delete(f); return b; });
      this._blobs.set(f, p);
      if (this._blobs.size > 12) this._blobs.delete(this._blobs.keys().next().value);
      p.then(() => { this._fetching--; this._pump(); });
    }
  },
  // Resolves when the line has been spoken: true = recorded clip played to the end,
  // false = nothing was voiced (disabled, blocked by autoplay, missing/failed, or interrupted).
  async speak(text, lang, who) {
    this.cancel();
    if (!this.enabled || !text) return false;
    const my0 = token, file = await this.recorded(text, who);
    if (my0 !== token) return false;                             // a newer line started meanwhile
    if (!file) {
      this._notifyUnavailable(this.manifestFailed
        ? `manifest unavailable for line (${who || lang || 'unknown'})`
        : `missing from manifest (${who || lang || 'unknown'}): ${text.slice(0, 60)}`);
      return false;
    }
    // already here, or on its way: worth a short wait; else the plain URL. A voice that is not inside the
    // Android app has no plain URL: it is fetched (and kept) now if nobody asked for it yet.
    const remote = await isRemote(file);
    const blob = await Promise.race([this._blobs.get(file) ?? (remote ? voiceBlob(file) : undefined), new Promise(r => setTimeout(r, remote ? 8000 : 2500))]);
    if (my0 !== token) return false;
    if (remote && !blob) { this._notifyUnavailable(`not on the phone and no connection: ${file}`); return false; }
    const url = blob ? URL.createObjectURL(blob) : './' + file;
    const res = await this.clip(url, 1, my0);
    if (blob) URL.revokeObjectURL(url);
    if (res.ok) return true;
    if (my0 !== token || res.cancelled || res.blocked) return false;
    this._notifyUnavailable(res.reason || `failed to play ${file}`);
    return false;
  },
  cancel() { token++; voiceAudio.pause(); cancelActiveClip?.(); },
};
