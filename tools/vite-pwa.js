// Tiny PWA build step (no Workbox: `npm i vite-plugin-pwa` could not finish on this machine).
// On `vite build` it emits next to index.html:
//   sw.js                 src/pwa/sw.js + the precache list (every file of THIS build + public/)
//   manifest.webmanifest  (from public/, copied by Vite as usual)
// All URLs are relative, so the same dist/ works at /old/3d-quranic/dist/ and on GitHub Pages
// (/<repo>/). Unused Draco copies bundled by three are left out.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const SKIP = [/^assets\/draco_/, /^models\/README/, /^textures\/env\/(1024|2048)\//, /^textures\/v4\/(1024|2048)\//, /^models\/env\/.*_hi\.glb$/, /(^|\/)\.[^/]+$/, /\.map$/, /^_(headers|redirects)$/, /^get\.html$/, /^landing\//];   // Cloudflare Pages config, landing page & lazy High/Ultra env textures, never precached
const OPTIONAL = [/^audio\/(?!manifest\.json)/, /^illustrations\//, /^icons\/(?!icon-192)/];   // listed, but cached when used or when the page asks (sw.js backfill)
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

// The website (Cloudflare Pages) has the game at "/" and the landing page at /get, like every other build.
// Only the old GitHub Pages address (WEB_HOME=redirect in build.yml) differs: its game is at /play and its
// front page sends visitors on to the website's landing page.
const REDIRECT_HOME = process.env.WEB_HOME === 'redirect';
const SHELL_FILE = REDIRECT_HOME ? 'play.html' : 'index.html';
const SITE = 'https://3d-quranic.pages.dev';
// the game added to the home screen before the move still starts at the front page: send it on to the game
const IS_APP = `navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches`;
const redirectHome = () => `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>رحلة مع القرآن</title>
<link rel="canonical" href="${SITE}/get">
<script>location.replace((${IS_APP} ? './play' : '${SITE}/get') + location.search + location.hash);</script>
<noscript><meta http-equiv="refresh" content="0; url=${SITE}/get"></noscript>
</head>
<body><a href="${SITE}/get">رحلة مع القرآن</a></body>
</html>
`;
export default function pwa({ swSource = 'src/pwa/sw.js' } = {}) {
  let config, manifestOut = null, webManifestOut = null;
  return {
    name: 'quran-journey-pwa',
    apply: 'build', enforce: 'post',          // after Vite has emitted index.html
    configResolved(c) { config = c; },
    // The game chunk, the stories and the Draco decoder are only discovered after three.js has
    // downloaded and run (about a second on a weak connection): ask for them in the HTML itself.
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!bundle) return;
        const game = Object.values(bundle).find(c => c.type === 'chunk' && /\/Game\.jsx$/.test(c.facadeModuleId ?? ''));
        const js = game ? [game.fileName, ...game.imports].filter(f => !html.includes(f)) : [];
        return [
          ...js.map(f => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: './' + f }, injectTo: 'head' })),
          ...['data/encounters.json', 'draco/draco_wasm_wrapper.js', 'draco/draco_decoder.wasm']
            .map(f => ({ tag: 'link', attrs: { rel: 'preload', as: 'fetch', crossorigin: true, href: './' + f }, injectTo: 'head' })),
        ];
      },
    },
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
      if (REDIRECT_HOME) {
        const m = JSON.parse(fs.readFileSync(path.join(config.publicDir, 'manifest.webmanifest'), 'utf8'));
        webManifestOut = JSON.stringify({ ...m, start_url: './play' }, null, 2);
        files.set('manifest.webmanifest', { size: Buffer.byteLength(webManifestOut), rev: md5(webManifestOut) });
        files.set(SHELL_FILE, files.get('index.html')); files.delete('index.html');
      }
      const list = [...files].filter(([u]) => !SKIP.some(re => re.test(u)) && u !== 'sw.js')
        .map(([url, { size, rev }]) => ({ url, rev, size, core: !OPTIONAL.some(re => re.test(url)) }))
        .sort((a, b) => (a.core !== b.core ? (a.core ? -1 : 1) : a.url.localeCompare(b.url)));
      const version = md5(JSON.stringify(list.map(e => e.url + e.rev)));
      const total = list.reduce((a, e) => a + e.size, 0), core = list.filter(e => e.core).reduce((a, e) => a + e.size, 0);
      const sw = `self.__SHELL = ${JSON.stringify(SHELL_FILE)};\nself.__VERSION = ${JSON.stringify(version)};\nself.__PRECACHE = ${JSON.stringify(list)};\n` + fs.readFileSync(path.resolve(config.root, swSource), 'utf8');
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
      this.emitFile({ type: 'asset', fileName: 'precache-report.json', source: JSON.stringify({ version, files: list.length, bytes: total, coreBytes: core }, null, 1) });
      config.logger.info(`\n[pwa] sw.js ${version}: precache ${list.length} files, ${(total / 1048576).toFixed(1)} MB (installed at once: ${(core / 1048576).toFixed(1)} MB)`);
    },
    // Vite copies public/ as it is; the versioned manifest replaces that copy once the build is written.
    closeBundle() {
      const dist = f => path.resolve(config.root, config.build.outDir, f);
      if (manifestOut) fs.writeFileSync(dist('audio/manifest.json'), manifestOut);
      if (webManifestOut) {
        fs.writeFileSync(dist('manifest.webmanifest'), webManifestOut);
        fs.renameSync(dist('index.html'), dist(SHELL_FILE));
        fs.writeFileSync(dist('index.html'), redirectHome());
      }
    },
  };
}
