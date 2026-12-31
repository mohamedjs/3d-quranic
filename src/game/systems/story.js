// Runs one data-driven encounter: say / choice / question / verses / reward steps.
// Multi-speaker: a step's `speaker` is a character id from enc.characters, or "player" for
// the child's own lines; it defaults to enc.host. The name tag follows the speaker, the
// speaking character plays its talk clip, and hooks.speaker(id) lets the camera follow.
// A choice option may carry `reply` (one line or a list, each with an optional speaker).
// Never gated on voice audio — every line waits for a tap (or reading time), so a missing clip is harmless.
import { sceneSVG } from '../ui/scenes.js';
import { Voice } from './audio.js';
import { whenBack } from './appAway.js';
import { portrait, heroLook } from '../ui/ui.js';
import { GIRL } from './girlLines.js';

const box = () => document.getElementById('dialogue');
const $ = s => box().querySelector(s);

const YOU = { name: { ar: 'أنا', en: 'Me', ru: 'Я', de: 'Ich', fr: 'Moi', uz: 'Men' }, role: { ar: '', en: '', ru: '', de: '', fr: '', uz: '' } };

// tools/voice_lines.py speaker_ids(): a single-character story whose character has no id in the data
// (Hamdan, Amina, Salim…) gets the id "main" in cast.js, but its recordings are named after the character.
const nameVoice = c => {
  const n = (c?.name?.en ?? '').toLowerCase();
  return n.includes('hamdan') ? 'hamdan' : n.includes('amina') ? 'amina' : n.includes('salim') ? 'farmer' : 'grandma';
};
const voiceId = (enc, id) => (id === 'main' ? nameVoice(enc.characters?.find(c => c.id === 'main') ?? enc.character) : id);

export class Story {
  constructor({ lang, hooks }) { this.lang = lang; this.hooks = hooks; }
  t(o) {
    const l = this.lang();
    const used = o?.[l] != null ? l : (l !== 'ar' && o?.en != null ? 'en' : o?.ar != null ? 'ar' : null);
    const text = used ? o[used] : '';
    return typeof text === 'string' && heroLook() === 'girl' ? GIRL[used]?.[text] ?? text : text;   // her own words, and what is said to her, in the feminine
  }

  // group: { setTalking(id|null) } — the encounter's cast plus the player
  async run(enc, group) {
    const d = box(); d.hidden = false; d.dir = this.lang() === 'ar' ? 'rtl' : 'ltr';
    $('.name').innerHTML = `<span class="portrait"></span><span class="nm"><small></small><b></b></span>`;
    delete d.dataset.lesson;
    this.script = this.linesOf(enc); this.at = 0;
    this.enc = enc; this.group = group; this.speaker = undefined;
    requestAnimationFrame(() => d.classList.add('show'));
    try {
      for (const step of enc.steps) {
        if (step.type !== 'verses' && step.type !== 'reward') this.setSpeaker(step.speaker ?? enc.host);
        await this[step.type](step, enc);
      }
    } finally {
      Voice.cancel(); this.talk(false); this.scene(null);
      d.classList.remove('show'); setTimeout(() => { d.hidden = true; }, 400);
      this.enc = this.group = null;
    }
  }

  who(id) {
    if (id === 'player') return { ...YOU, ...this.enc.player };
    return this.enc.characters?.find(c => c.id === id) ?? this.enc.character;
  }
  setSpeaker(id) {
    if (id === this.speaker) return;
    const prevSide = this.speaker === 'player' ? 'player' : this.speaker ? 'npc' : null;
    const nextSide = id === 'player' ? 'player' : 'npc';
    this.talk(false); this.speaker = id;
    const w = this.who(id);
    box().dataset.speaker = nextSide; box().dataset.who = id;
    let tag = $('.name');
    // When the badge switches sides (NPC start <-> player end), replace the node cleanly so
    // it fades in on the new side instead of shifting the same DOM node across the viewport (CLS).
    if (prevSide && prevSide !== nextSide && tag) {
      const fresh = document.createElement('div');
      fresh.className = 'name swap';
      fresh.innerHTML = `<span class="portrait"></span><span class="nm"><small></small><b></b></span>`;
      tag.replaceWith(fresh);
      tag = fresh;
    } else if (tag) {
      tag.classList.remove('swap');
      requestAnimationFrame(() => tag.classList.add('swap'));
    }
    if (tag) {
      tag.querySelector('small').textContent = this.t(w.role);
      tag.querySelector('b').textContent = this.t(w.name);
      tag.querySelector('.portrait').innerHTML = portrait(id, w);
    }
    this.hooks.speaker?.(id);
  }
  talk(on) { this.group?.setTalking(on ? this.speaker : null); }
  // "<story>/<speaker>" as tools/voice_lines.py names the recordings (grandma's voice is zainab's).
  // The girl hero speaks with her own takes ("<story>/player-girl"); audio.js falls back to the boy's take
  // for a line she has no recording of yet (other languages).
  // A story with one character and no host id (Hamdan, Amina) names its voice from the character, as
  // tools/voice_lines.py does: the lines said to the girl there are only under that speaker's keys.
  voiceOf() {
    if (!this.enc) return undefined;
    const id = voiceId(this.enc, this.speaker ?? this.enc.host);
    if (!id) return undefined;
    const sp = id === 'grandma' ? 'zainab' : id === 'player' && heroLook() === 'girl' ? 'player-girl' : id;
    return `${this.enc.id}/${sp}`;
  }

  // What the encounter will say, in order, as Voice.prefetch() wants it: the same t() and voiceOf()
  // as when it is spoken. Of a choice only the first answer (the one picked by itself).
  linesOf(enc) {
    const keep = [this.enc, this.speaker], out = [];
    const add = (o, id) => { this.speaker = id; const text = this.t(o); if (typeof text === 'string' && text) out.push({ text, who: this.voiceOf() }); };
    this.enc = enc;
    try {
      for (const s of enc.steps) {
        if (s.type === 'verses' || s.type === 'reward') continue;
        const who = s.speaker ?? enc.host, asking = who === 'player';
        if (s.type !== 'choice' || !asking) add(s, who);
        if (s.type === 'choice') {
          const o = s.options?.[0]; if (!o) continue;
          add(o, 'player');
          for (const r of [].concat(o.reply ?? [])) add(r, r.speaker ?? (asking ? enc.host : who));
        }
        if (s.type === 'question' && s.praise) add(s.praise, who);
      }
    } finally { [this.enc, this.speaker] = keep; }
    return out;
  }
  // a story the child is heading to: its first lines, fetched while he walks and collects coins
  prepare(enc) { Voice.prefetch(this.linesOf(enc).slice(0, 6)); }

  scene(name) {
    const el = document.getElementById('scene');
    if (!name) { el.classList.remove('show'); el.dataset.name = ''; return; }
    if (el.dataset.name === name) return;
    const html = sceneSVG(name, this.lang());
    if (!html) { el.classList.remove('show'); el.dataset.name = ''; return; }   // no painting/SVG for this scene (yet)
    el.dataset.name = name; el.hidden = false;
    el.innerHTML = html;
    el.classList.remove('show'); requestAnimationFrame(() => el.classList.add('show'));
  }

  // Keeps an invisible copy of the full line in the same grid cell so #dialogue .box starts at
  // its final height on frame 0 and never grows/shifts line-by-line while typing out characters.
  setLineText(full, typed) {
    const el = $('.text');
    let ghost = el.querySelector('.t-ghost'), live = el.querySelector('.t-live');
    if (!ghost || !live) {
      el.textContent = '';
      ghost = document.createElement('span'); ghost.className = 't-ghost'; ghost.setAttribute('aria-hidden', 'true');
      live = document.createElement('span'); live.className = 't-live';
      el.append(ghost, live);
    }
    if (ghost.textContent !== full) ghost.textContent = full;
    live.textContent = typed;
  }

  // Types a line out; first tap finishes it, second tap continues.
  line(text, { wait = true } = {}) {
    const next = $('.next');
    this.stopLine?.();  // a hint may still be typing when the next line starts
    this.talk(true);
    const t0 = performance.now(), spoken = Voice.speak(text, this.lang(), this.voiceOf()); this.lastSpoken = spoken;
    const i = this.script?.findIndex((l, k) => k >= this.at && l.text === text) ?? -1;
    if (i >= 0) { this.at = i + 1; Voice.prefetch(this.script.slice(i + 1, i + 4)); }
    this.setLineText(text, ''); next.hidden = true;
    let n = 0, full = false, finished = false, autoTimer = 0;
    return new Promise(resolve => {
      const timer = setInterval(() => { n += 2; this.setLineText(text, text.slice(0, n)); if (n >= text.length) complete(); }, 28);
      this.stopLine = () => { clearInterval(timer); clearTimeout(autoTimer); off(); };
      const complete = () => { clearInterval(timer); this.setLineText(text, text); full = true; next.hidden = !wait; if (!wait) done(); };
      const done = () => { if (finished) return; finished = true; clearTimeout(autoTimer); off(); resolve(); };
      // Auto-advance: when the voice finishes (or, with no voice, after a comfortable reading
      // time) the dialogue moves on by itself. A tap still skips ahead at any moment.
      if (wait && this.autoAdvance !== false) {
        const readMs = Math.max(2200, 900 + text.length * 70);
        spoken.then(voiced => {
          if (finished) return;
          const left = voiced ? 650 : Math.max(0, readMs - (performance.now() - t0));
          autoTimer = setTimeout(() => whenBack().then(() => { if (finished) return; if (!full) complete(); this.talk(false); done(); }), left);   // never moves on in the background
        });
      }
      const advance = e => {
        if (e.type === 'keydown' && !['Space', 'Enter', 'KeyE'].includes(e.code)) return;
        if (e.type === 'keydown') e.preventDefault();
        if (!full) complete(); else if (wait) { this.talk(false); done(); }
      };
      const off = () => { $('.box').removeEventListener('click', advance); removeEventListener('keydown', advance); };
      $('.box').addEventListener('click', advance); addEventListener('keydown', advance);
    });
  }

  options(opts, onPick, auto = null) {
    const c = $('.choices'); c.innerHTML = '';
    return new Promise(resolve => {
      let settled = false; const finish = o => { settled = true; resolve(o); };
      const buttons = opts.map((o, k) => {
        const b = document.createElement('button');
        b.innerHTML = `<i>${k + 1}</i><span></span>`; b.querySelector('span').textContent = this.t(o);
        b.onclick = async () => { if (b.disabled) return; if (settled) return; if (await onPick(o, b)) { off(); c.classList.remove('show'); setTimeout(() => { c.innerHTML = ''; }, 250); finish(o); } };
        c.append(b); return b;
      });
      const key = e => { const k = +e.key - 1; if (buttons[k]) buttons[k].click(); };
      const off = () => removeEventListener('keydown', key);
      addEventListener('keydown', key);
      requestAnimationFrame(() => c.classList.add('show'));
      auto?.then(() => { if (!settled && buttons[0]) { buttons[0].classList.add('picked'); buttons[0].click(); } });
    });
  }

  // Wait until the current line's voice has finished (or a reading time when nothing is voiced).
  async spokenEnd(text) {
    const t0 = performance.now(), voiced = await this.lastSpoken;
    const readMs = Math.max(1200, 500 + text.length * 60);
    await new Promise(r => setTimeout(r, voiced ? 450 : Math.max(0, readMs - (performance.now() - t0))));
  }

  async say(step) { this.scene(step.scene); await this.line(this.t(step)); }

  // The prompt (optional) is spoken by the step's speaker; the options are the child's answers.
  // With speaker "player" the child is the one asking: the prompt ("Ask:") is shown quietly,
  // and the picked question is then said aloud as the child's line before the replies.
  async choice(step, enc) {
    this.scene(step.scene);
    const asking = step.speaker === 'player', prompt = this.t(step);
    if (prompt && !asking) await this.line(prompt, { wait: false });
    else { this.stopLine?.(); this.setLineText(prompt, prompt); $('.next').hidden = true; }
    // Auto-advance: after the prompt has been said, the child picks the first option himself,
    // so the conversation flows like a dialogue (quiz questions stay interactive).
    const auto = this.autoAdvance !== false
      ? (async () => { if (prompt && !asking) await this.lastSpoken; await new Promise(r => setTimeout(r, asking ? 600 : 900)); })()
      : null;
    const picked = await this.options(step.options, async () => true, auto);
    this.talk(false);
    // The child says what he picked — his question, or his answer to the elder — and the
    // replies only start once his voice has finished (never cut him off mid-sentence).
    const said = this.t(picked);
    if (said) {
      this.setSpeaker('player');
      await this.line(said, { wait: false });
      await this.spokenEnd(said);
      this.talk(false);
    }
    for (const r of [].concat(picked.reply ?? [])) {
      this.setSpeaker(r.speaker ?? (asking ? enc.host : step.speaker ?? enc.host));
      this.scene(r.scene ?? step.scene);
      await this.line(this.t(r));
    }
  }

  async question(step) {
    this.scene(step.scene);
    // the "what do we learn?" question gets the lightbulb lesson chip
    const lesson = step.lesson ?? /نتعلّم|نتعلم|\blearn/i.test(`${step.ar ?? ''} ${step.en ?? ''}`);
    if (lesson) box().dataset.lesson = ''; else delete box().dataset.lesson;
    try { await this.askQuestion(step); } finally { delete box().dataset.lesson; }
  }
  async askQuestion(step) {
    await this.line(this.t(step), { wait: false });
    // The data always lists the right answer first: show the options in a new random order each time.
    const opts = step.options.slice();
    for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
    await this.options(opts, async (o, b) => {
      if (o.correct) { b.classList.add('right'); await new Promise(r => setTimeout(r, 450)); return true; }
      b.classList.add('wrong'); b.disabled = true;
      this.line(this.t(step.hint), { wait: false });
      return false;
    });
    await this.line(this.t(step.praise));
  }

  async verses(step, enc) {
    Voice.cancel(); this.talk(false); this.scene(null);
    box().classList.remove('show');
    await this.hooks.verses(step, enc);
    box().classList.add('show');
  }

  async reward(step, enc) {
    Voice.cancel(); this.talk(false); this.scene(null);
    box().classList.remove('show');
    await this.hooks.reward(enc);
  }
}
