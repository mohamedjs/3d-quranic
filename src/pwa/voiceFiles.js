// Which recorded voice files a child needs: the language, and the hero he or she plays. Used by the game
// and by the build (tools/vite-pwa.js tags the service worker's list with it).
import { GIRL } from '../game/systems/girlLines.js';

const masc = new Set(), fem = new Set();                       // lines said to / by a boy · the same lines for a girl
for (const m of Object.values(GIRL)) for (const [b, g] of Object.entries(m)) if (b !== g) { masc.add(b); fem.add(g); }

export const heroOf = h => (h === 'girl' ? 'girl' : 'boy');    // no choice made yet: the boy
export const bare = f => f.split('?')[0];
export const voiceFile = f => { const m = /^audio\/(?:(en|ru|de|fr|uz)\/)?([^/]+)\//.exec(f); return m && { lang: m[1] || 'ar', story: m[2] }; };

// audio/manifest.json → Map(file without ?v= → 'boy' | 'girl' | 'both'). Its keys are the spoken lines ("<text>" or
// "<story>/<speaker>|<text>"), resolved like Voice.recorded(): the girl has her own takes
// (<story>/player-girl) and plays the boy's for a line she has none of.
export function voiceHeroes(manifest) {
  const out = new Map();
  for (const [key, file] of Object.entries(manifest)) {
    if (typeof file !== 'string') continue;
    const f = bare(file), v = voiceFile(f); if (!v) continue;
    const cut = key.indexOf('|'), who = cut > 0 ? key.slice(0, cut) : '', text = cut > 0 ? key.slice(cut + 1) : key;
    const girlTake = /\/player-girl(-|$)/.test(who || f), playerTake = !girlTake && /\/player(-|$)/.test(who || f);
    const boy = !girlTake && !fem.has(text);
    const girl = !masc.has(text) && !(playerTake && manifest[`${v.story}/player-girl|${text}`]);
    const was = out.get(f), now = boy && girl ? 'both' : boy ? 'boy' : girl ? 'girl' : null;
    if (now) out.set(f, !was || was === now ? now : 'both');
  }
  return out;
}
