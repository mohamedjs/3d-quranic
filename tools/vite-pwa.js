// Tiny PWA build step (no Workbox: `npm i vite-plugin-pwa` could not finish on this machine).
// On `vite build` it emits next to index.html:
//   sw.js                 src/pwa/sw.js + the precache list (every file of THIS build + public/)
//   manifest.webmanifest  (from public/, copied by Vite as usual)
// All URLs are relative, so the same dist/ works at /old/3d-quranic/dist/ and on GitHub Pages
// (/<repo>/). Unused Draco copies bundled by three are left out.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const SKIP = [/^assets\/draco_/, /^models\/README/, /^textures\/env\/(1024|2048)\//, /^textures\/v4\/(1024|2048)\//, /^models\/env\/.*_hi\.glb$/, /^intro\//, /(^|\/)\.[^/]+$/, /\.map$/, /^_(headers|redirects)$/, /^news\.json$/];   // Cloudflare Pages config, the live news file (always from the network), native-only intro splash & lazy High/Ultra env textures, never precached
const OPTIONAL = [/^audio\/(?!manifest\.json)/, /^illustrations\//, /^icons\/(?!icon-192)/];   // fetched again at runtime if they fail
// Voice lines of the first EARLY_STORIES stories (in play order: each category's 1st, 2nd, 3rd… story)
// and the narrator are installed with the game; every other story's voice lines are `late`: the
// service worker fetches them in the background after the game is ready, while the child plays.
const EARLY_STORIES = 10;
function earlyStories(publicDir) {
  try {
    const enc = JSON.parse(fs.readFileSync(path.join(publicDir, 'data/encounters.json'), 'utf8')).encounters;
    return new Set(enc.map((e, i) => ({ id: e.id, o: e.order ?? 99, i })).sort((a, b) => a.o - b.o || a.i - b.i)
      .slice(0, EARLY_STORIES).map(e => e.id).concat('narrator'));
  } catch { return null; }
}
const storyOf = url => (/^audio\/(?:(?:en|ru)\/)?([^/]+)\//.exec(url) || [])[1];
const md5 = buf => crypto.createHash('md5').update(buf).digest('hex').slice(0, 10);

function walk(dir, base = dir, out = []) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p, base, out); else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}

// audio/manifest.json as it ships: every voice file gets `?v=<content hash>`, so a re-recorded line
// that kept its file name is a NEW url — no browser HTTP cache, WebView cache or old service-worker
// copy can ever play the old take under the new text. And where two characters say the very same
// words (one text key, one file), "<story>/<speaker>|<text>" keys point each speaker to its own take.
function versionVoices(root, files) {
  const src = path.join(root, 'public/audio/manifest.json');
  if (!fs.existsSync(src)) return null;
  const m = JSON.parse(fs.readFileSync(src, 'utf8')), out = {};
  const ver = f => (files.get(f) ? `${f}?v=${files.get(f).rev}` : f);
  for (const [k, v] of Object.entries(m)) out[k] = typeof v === 'string' && v.startsWith('audio/') ? ver(v) : v;
  for (const lang of ['', '_en', '_ru']) {
    const lf = path.join(root, `tools/voice_lines${lang}.json`);
    if (!fs.existsSync(lf)) continue;
    for (const L of JSON.parse(fs.readFileSync(lf, 'utf8'))) {
      const own = `audio/${L.id}.mp3`;
      if (files.has(own) && typeof m[L.text] === 'string' && m[L.text] !== own) out[`${L.enc}/${L.speaker}|${L.text}`] = ver(own);
    }
  }
  const text = JSON.stringify(out);
  files.set('audio/manifest.json', { size: Buffer.byteLength(text), rev: md5(text) });
  return text;
}

export default function pwa({ swSource = 'src/pwa/sw.js' } = {}) {
  let config, manifestOut = null;
  return {
    name: 'quran-journey-pwa',
    apply: 'build', enforce: 'post',          // after Vite has emitted index.html
    configResolved(c) { config = c; },
    generateBundle(_, bundle) {
      const files = new Map();
      for (const [name, item] of Object.entries(bundle)) {
        const src = item.type === 'chunk' ? item.code : item.source;
        files.set(name, { size: Buffer.byteLength(src), rev: md5(src) });
      }
      if (config.publicDir && fs.existsSync(config.publicDir)) {
        for (const rel of walk(config.publicDir)) {
          if (files.has(rel)) continue;
          const buf = fs.readFileSync(path.join(config.publicDir, rel));
          files.set(rel, { size: buf.length, rev: md5(buf) });
        }
      }
      manifestOut = versionVoices(config.root, files);
      const early = earlyStories(config.publicDir);
      const list = [...files].filter(([u]) => !SKIP.some(re => re.test(u)) && u !== 'sw.js')
        .map(([url, { size, rev }]) => {
          const e = { url, rev, size, core: !OPTIONAL.some(re => re.test(url)) }, st = storyOf(url);
          if (early && st && !early.has(st)) e.late = true;
          return e;
        })
        .sort((a, b) => (a.core !== b.core ? (a.core ? -1 : 1) : !!a.late !== !!b.late ? (a.late ? 1 : -1) : a.url.localeCompare(b.url)));
      const version = md5(JSON.stringify(list.map(e => e.url + e.rev)));
      const total = list.reduce((a, e) => a + e.size, 0), core = list.filter(e => e.core).reduce((a, e) => a + e.size, 0);
      const late = list.filter(e => e.late).reduce((a, e) => a + e.size, 0);
      const sw = `self.__VERSION = ${JSON.stringify(version)};\nself.__PRECACHE = ${JSON.stringify(list)};\n` + fs.readFileSync(path.resolve(config.root, swSource), 'utf8');
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
      this.emitFile({ type: 'asset', fileName: 'precache-report.json', source: JSON.stringify({ version, files: list.length, bytes: total, coreBytes: core, lateBytes: late, earlyStories: early ? [...early] : null }, null, 1) });
      config.logger.info(`\n[pwa] sw.js ${version}: precache ${list.length} files, ${(total / 1048576).toFixed(1)} MB (core ${(core / 1048576).toFixed(1)} MB, later in the background ${(late / 1048576).toFixed(1)} MB)`);
    },
    // Vite copies public/ as it is; the versioned manifest replaces that copy once the build is written.
    closeBundle() {
      if (manifestOut) fs.writeFileSync(path.resolve(config.root, config.build.outDir, 'audio/manifest.json'), manifestOut);
    },
  };
}
