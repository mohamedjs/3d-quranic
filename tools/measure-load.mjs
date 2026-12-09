// measure-load.mjs — how long the game takes to be playable on a phone over mobile data, and how much it downloads.
//   node tools/measure-load.mjs --url http://127.0.0.1:4173/ [--runs 3] [--net fast4g|none] [--out file.json]
// Emulates a mid Android phone (412x915, DPR 2.625, Chrome UA, touch), empty cache, DevTools "Fast 4G"
// (9 Mbps down, 1.5 Mbps up, 165 ms RTT). "ready" = the loading screen is dismissed (same moment as
// telemetry's `ready` event). Bytes = encoded bytes received until ready, per file and in total.
// Needs playwright-core: run with NODE_PATH pointing at a node_modules that has it, or --pw <path to playwright-core>.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const req = createRequire(import.meta.url);
const { chromium } = req(arg('pw', 'playwright-core'));
const URL = arg('url', 'http://127.0.0.1:4173/'), RUNS = +arg('runs', 3), NET = arg('net', 'fast4g');
const CHROME = arg('chrome', process.env.CHROME), CPU = +arg('cpu', 1);
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const runs = [];
for (let r = 0; r < RUNS; r++) {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: UA });
  const pg = await ctx.newPage();
  const cdp = await ctx.newCDPSession(pg);
  await cdp.send('Network.enable');
  // every run is a new browser profile, so the HTTP cache starts empty (a real first visit)
  if (NET === 'fast4g') await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 165, downloadThroughput: 9e6 / 8, uploadThroughput: 1.5e6 / 8 });
  if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const reqs = new Map(); let ready = false; const t0 = Date.now();
  cdp.on('Network.requestWillBeSent', e => reqs.set(e.requestId, { url: e.request.url, bytes: 0, done: false, start: Date.now() - t0 }));
  cdp.on('Network.loadingFinished', e => { const q = reqs.get(e.requestId); if (q) { q.bytes = e.encodedDataLength; q.done = true; q.beforeReady = !ready; q.at = Date.now() - t0; } });
  await pg.goto(URL, { waitUntil: 'commit' });
  await pg.waitForFunction(() => { return document.getElementById('loading')?.classList.contains('gone'); }, null, { timeout: 180000, polling: 100 });
  const readyMs = await pg.evaluate(() => Math.round(performance.now()));
  ready = true;
  const info = await pg.evaluate(() => ({ quality: window.__game?.save?.().settings?.quality, compileMs: window.__game?.compileMs, warmupMs: window.__game?.warmup, fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0) }));
  await pg.waitForTimeout(1500);
  const list = [...reqs.values()].filter(q => q.beforeReady);
  const total = list.reduce((a, q) => a + q.bytes, 0);
  const byType = {};
  for (const q of list) { const ext = (q.url.split('?')[0].match(/\.(\w+)$/) || [, 'other'])[1]; byType[ext] = (byType[ext] || 0) + q.bytes; }
  const top = list.sort((a, b) => b.bytes - a.bytes).slice(0, 15).map(q => [Math.round(q.bytes / 1024) + ' KB', q.url.replace(/^https?:\/\/[^/]+\//, '')]);
  const lastNet = Math.max(0, ...list.map(q => q.at || 0));
  runs.push({ readyMs, lastNetMs: lastNet, wallMs: Date.now() - t0, mb: +(total / 1048576).toFixed(2), files: list.length, byType: Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, +(v / 1048576).toFixed(2)])), info, top });
  console.log(`run ${r + 1}: ready ${readyMs} ms, last download done ${lastNet} ms (wall), ${runs.at(-1).mb} MB in ${list.length} files`, JSON.stringify(info));
  if (process.argv.includes('--waterfall') && r === 0) for (const q of [...reqs.values()].filter(q => q.beforeReady).sort((a, b) => a.start - b.start)) console.log(String(q.start).padStart(6), String(q.at).padStart(6), String(Math.round(q.bytes / 1024)).padStart(5) + 'K', q.url.replace(/^https?:\/\/[^/]+\//, ''));
  await b.close();
}
const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
const out = { url: URL, net: NET, medianReadyMs: med(runs.map(r => r.readyMs)), medianMB: med(runs.map(r => r.mb)), runs };
console.log('median ready', out.medianReadyMs, 'ms · median download', out.medianMB, 'MB');
console.log(JSON.stringify(runs[0].byType), '\n', runs[0].top.map(t => t.join('  ')).join('\n '));
if (arg('out')) fs.writeFileSync(arg('out'), JSON.stringify(out, null, 1));
