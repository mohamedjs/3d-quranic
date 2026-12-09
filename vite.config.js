import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import pwa from './tools/vite-pwa.js';
import { execSync } from 'node:child_process';
import pkg from './package.json' with { type: 'json' };

// build id for the statistics rows: Railway / GitHub Actions / Cloudflare Pages give the commit in env vars, locally ask git
const sha = (process.env.RAILWAY_GIT_COMMIT_SHA || process.env.GITHUB_SHA || process.env.CF_PAGES_COMMIT_SHA || '').slice(0, 7) || (() => { try { return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'nogit'; } })();

// base './' so the built game runs from any sub-path (e.g. Apache at /old/3d-quranic/dist/)
// Vendor code is split into long-lived chunks (three · react/r3f) that download in parallel
// and stay cached across game updates; post-processing and the Piper voice are lazy chunks.
// tools/vite-pwa.js emits the service worker (offline play) with this build's precache list.
// The game module is imported only after the quality level is settled (main.jsx), so the browser
// would discover it ~0.3–0.6 s late. modulepreload fetches it (and its own imports) right away,
// next to three/react, without running it before the level is known.
const preloadGame = () => ({
  name: 'preload-game-chunk',
  transformIndexHtml: {
    order: 'post',
    handler(html, ctx) {
      const chunks = Object.values(ctx.bundle ?? {}).filter(c => c.type === 'chunk');
      const game = chunks.find(c => /components[\\/]Game\.jsx$/.test(c.facadeModuleId ?? ''));
      if (!game) return html;
      const files = [game.fileName, ...game.imports].filter(f => !html.includes(f));
      return files.map(f => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: './' + f }, injectTo: 'head' }));
    },
  },
});

export default defineConfig({
  base: './',
  plugins: [react(), pwa(), preloadGame()],
  define: { __APP_VERSION__: JSON.stringify(`${pkg.version}+${sha}`) },   // tagged on every statistics row
  build: {
    target: 'es2022', chunkSizeWarningLimit: 900,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three[\\/]/, priority: 20 },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|@react-three[\\/]fiber|@react-three[\\/]drei|zustand|its-fine|suspend-react|react-use-measure|use-sync-external-store)[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
});
