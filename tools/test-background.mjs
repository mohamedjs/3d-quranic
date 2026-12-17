// Checks that the game is silent in the background and that the save survives (docs/024).
//   node tools/test-background.mjs      (starts its own vite on port 5193; needs internet for the recitation)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
const { chromium } = createRequire('/var/www/html/old/3d-quranic/video/package.json')('playwright-core');
const pw = `${process.env.HOME}/.cache/ms-playwright`, dir = readdirSync(pw).filter(d => /^chromium-\d+$/.test(d)).sort().pop();
const exe = process.env.CHROME ?? `${pw}/${dir}/${readdirSync(`${pw}/${dir}`).find(d => d.startsWith('chrome-linux'))}/chrome`;
const BASE = 'http://localhost:5193/';
const vite = spawn('node_modules/.bin/vite', ['--port', '5193', '--strictPort'], { stdio: 'ignore' });
let failed = 0, b;
const ok = (name, pass, info = '') => { if (!pass) failed++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : '  ' + JSON.stringify(info)}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const save = extra => JSON.stringify({ done: ['people-of-the-elephant'], points: 30, pos: [0, 0, 0], coins: [], settings: { lang: 'ar', quality: 'lite' }, ...extra });

const helpers = () => {
  let hidden = false;
  Object.defineProperty(document, 'hidden', { get: () => hidden });
  Object.defineProperty(document, 'visibilityState', { get: () => (hidden ? 'hidden' : 'visible') });
  window.leave = () => { hidden = true; document.dispatchEvent(new Event('visibilitychange')); };
  window.back = () => { hidden = false; document.dispatchEvent(new Event('visibilitychange')); };
  window.zz = ms => new Promise(r => setTimeout(r, ms));
  const AC = window.AudioContext, A = window.Audio;
  window.ctxs = []; window.AudioContext = class extends AC { constructor(...a) { super(...a); window.ctxs.push(this); } };
  window.els = []; window.Audio = function (...a) { const e = new A(...a); window.els.push(e); return e; };
};
// a pretend Android bridge with only the Preferences plugin
const bridge = ({ stored, hang, hangRemove }) => {
  window.store = { v: sessionStorage.getItem('mock') ?? stored ?? null }; sessionStorage.setItem('mock', window.store.v ?? '');
  if (window.store.v === '') window.store.v = null;
  window.androidBridge = { postMessage() {} };
  const keep = v => { window.store.v = v; sessionStorage.setItem('mock', v ?? ''); };
  const M = n => ({ name: n, rtype: 'promise' });
  window.Capacitor = {
    isNativePlatform: () => true, getPlatform: () => 'android',
    PluginHeaders: [{ name: 'Preferences', methods: ['get', 'set', 'remove'].map(M) }],
    nativePromise: (p, m, o) => (hang || (hangRemove && m === 'remove')) ? new Promise(() => {})
      : Promise.resolve(m === 'get' ? { value: window.store.v } : (keep(m === 'set' ? o.value : null), {})),
    nativeCallback: () => 'x',
  };
};
async function open(init = {}) {
  const c = await b.newContext({ viewport: { width: 900, height: 600 } }), p = await c.newPage();
  await p.addInitScript(helpers);
  if (init.native) await p.addInitScript(bridge, init.native);
  if (init.local !== undefined) await p.addInitScript(v => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', 1); if (v !== null) localStorage.setItem('quran-journey-v1', v); } }, init.local);
  await p.goto(BASE, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__game && document.getElementById('loading')?.hidden !== false, null, { timeout: 120000 });
  return p;
}

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE)).ok) break; } catch { await sleep(250); } }
  b = await chromium.launch({ executablePath: exe, args: ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  let p = await open({ local: save() });
  await p.waitForTimeout(1500);
  await p.evaluate(() => document.getElementById('btn-continue').click());
  await p.waitForFunction(() => window.__gameMode() === 'explore');
  await p.waitForTimeout(6000);

  let r = await p.evaluate(async () => {
    const c = ctxs[0], o = [c.state]; leave(); await zz(300); o.push(c.state); const t = c.currentTime; await zz(1500); o.push(c.currentTime === t);
    back(); await zz(300); o.push(c.state);
    for (let i = 0; i < 5; i++) { leave(); back(); } await zz(400); o.push(c.state);
    leave(); back(); leave(); await zz(400); o.push(c.state); back(); await zz(300); return o;
  });
  ok('ambience stops in the background and returns', r.join() === 'running,suspended,true,running,running,suspended', r);

  r = await p.evaluate(async () => {
    const was = __game.save().pos; localStorage.setItem('quran-journey-v1', JSON.stringify({ ...__game.save(), pos: null }));
    leave(); const s = JSON.parse(localStorage.getItem('quran-journey-v1')); back(); return [was, s.pos, s.done];
  });
  ok('position and progress are saved the moment the player leaves', Array.isArray(r[1]) && r[2].length === 1, r);

  r = await p.evaluate(async () => {
    const { Voice } = await import('/src/game/systems/audio.js'), m = await Voice.loadManifest();
    const keys = Object.keys(m).filter(k => /^audio\//.test(m[k]) && !k.includes('|') && k.length > 45);
    const voice = () => els.find(e => /\/audio\//.test(e.src)), out = {};
    Voice.cancel(); await zz(500);
    let res = "pending"; const line = Voice.speak(keys[0], 'ar').then(v => (res = v)); await zz(1200);
    const e = voice(); out.played = !e.paused && e.currentTime > 0.2; leave(); await zz(100); const t = e.currentTime; await zz(2000);
    out.frozen = e.paused && e.currentTime === t && res === 'pending'; back(); await zz(700); out.goesOn = !e.paused && e.currentTime > t;
    await Promise.race([line, zz(30000)]); out.ended = res;
    res = 'pending'; Voice.speak(keys[1], 'ar').then(v => (res = v)); await zz(800); leave(); await zz(100); Voice.cancel(); await zz(100);
    out.cancelSettles = res; back(); await zz(500); out.cancelSilent = voice().paused;
    leave(); await zz(50); const t2 = keys[2]; res = 'pending'; Voice.speak(t2, 'ar').then(v => (res = v)); await zz(800);
    out.waits = voice().paused && res === 'pending'; back(); await zz(900); out.thenPlays = !voice().paused; Voice.cancel(); await zz(100); return out;
  });
  ok('voice pauses, freezes, continues and ends normally', r.played && r.frozen && r.goesOn && r.ended === true, r);
  ok('voice cancelled in the background never hangs or plays', r.cancelSettles === false && r.cancelSilent, r);
  ok('voice asked for in the background waits for the return', r.waits && r.thenPlays, r);

  r = await p.evaluate(async () => {
    const a = __recitation.audio, out = {}, err = () => !document.querySelector('#quran .q-msg').hidden;
    const until = async (f, ms = 30000) => { const t = performance.now(); while (!f() && performance.now() - t < ms) await zz(50); return f(); };
    __game.recite({ from: '112:1', to: '112:4' });
    out.started = await until(() => !a.paused && a.currentTime > 0.5 && a.duration > 1);
    leave(); await zz(100); const t = a.currentTime; await zz(1500); out.frozen = a.paused && a.currentTime === t;
    back(); await zz(700); out.goesOn = !a.paused && a.currentTime > t;
    document.querySelector('.q-toggle').click(); await zz(200); leave(); await zz(200); back(); await zz(500); out.handPaused = a.paused;
    document.querySelector('.q-toggle').click(); await zz(300);
    const src = a.src; await new Promise(r => a.addEventListener('ended', r, { once: true })); leave(); await zz(1500);
    out.noNext = a.src === src; back(); out.next = await until(() => a.src !== src && !a.paused, 8000);
    a.pause(); leave(); await zz(50); back(); out.error = err(); document.querySelector('.q-skip').click(); return out;
  });
  ok('recitation pauses and continues from the same place', r.started && r.frozen && r.goesOn, r);
  ok('recitation paused by hand stays paused', r.handPaused, r);
  ok('next verse waits for the return, without an error message', r.noNext && r.next && !r.error, r);
  await p.context().close();

  const good = save({ points: 77 }), pts = pg => pg.evaluate(() => __game.save().points);
  p = await open({ native: { stored: good }, local: null }); ok('lost save comes back from the copy', await pts(p) === 77, await pts(p)); await p.context().close();
  p = await open({ native: { stored: good }, local: '{broken' }); ok('broken save comes back from the copy', await pts(p) === 77, await pts(p)); await p.context().close();
  p = await open({ native: { stored: good }, local: save({ points: 5 }) }); ok('a good save is never overwritten', await pts(p) === 5, await pts(p));
  await p.evaluate(() => { leave(); back(); }); await p.waitForTimeout(800);
  r = await p.evaluate(() => JSON.parse(store.v).points); ok('leaving updates the copy', r === 5, r);
  await p.context().close();
  p = await open({ native: { hang: true }, local: null }); ok('a stuck plugin does not stop the game', await pts(p) === 0); await p.context().close();

  // Settings → start over on the title screen
  p = await open({ native: { stored: good }, local: good });
  await p.evaluate(() => { document.getElementById('btn-settings').click(); });
  await p.waitForTimeout(800);
  p.on('dialog', d => d.accept());
  const nav = p.waitForNavigation({ timeout: 15000 }).catch(() => null);
  r = await p.evaluate(() => { const x = document.querySelector('#panel [name=reset], #panel .reset, #panel .danger'); x?.click(); return x?.outerHTML ?? document.querySelector('#panel').innerHTML.slice(-900); });
  const went = await nav; if (went) await p.waitForFunction(() => window.__game, null, { timeout: 60000 });
  ok('"start over" does not bring the old save back', !!went && await pts(p) === 0, r);
} catch (e) { failed++; console.error('FAIL ', e); } finally { await b?.close(); vite.kill(); }
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
