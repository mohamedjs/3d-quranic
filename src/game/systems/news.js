// "New in the journey" card: a small message we post from outside the app, without an update.
// The game reads public/news.json from the live site when the title screen opens and shows the newest
// message the player has not seen yet (once per message). When a message needs a newer app version
// than the one installed (minVersion), the card asks to update and its button opens the store.
// Offline, a missing file or a broken file: nothing is shown. No personal data is sent.
//
// news.json (newest first):
// { "items": [ {
//     "id": "2027-01-yusuf",                       // unique, never reused
//     "title": { "ar": "قصة جديدة!", "en": "A new story!" },
//     "text":  { "ar": "نزلت قصة سيدنا يوسف…", "en": "The story of Prophet Yusuf…" },
//     "from": "2027-01-10", "until": "2027-02-10",  // optional: show only between these days
//     "minVersion": { "ios": "1.0.2", "android": "2.2.0" },   // optional: older apps are asked to update
//     "platforms": ["ios", "android", "web"]       // optional: who sees it (default everyone)
// } ] }
// the apps read it from the Cloudflare site; the web reads its own copy (Cloudflare or GitHub Pages)
const SITE = import.meta.env?.VITE_NEWS_SITE || 'https://3d-quranic.pages.dev';
const SEEN_KEY = 'qj-news-seen';
export const STORE = {
  ios: 'https://apps.apple.com/app/id6847266682',
  android: 'https://play.google.com/store/apps/details?id=com.atharstudio.rehla',
};

const platform = () => window.Capacitor?.isNativePlatform?.() ? window.Capacitor.getPlatform() : 'web';
const newsUrl = () => (platform() === 'web' ? new URL('news.json', document.baseURI).href : SITE + '/news.json');
const seen = () => { try { const a = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
export function markSeen(id) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen().filter(x => x !== id), id].slice(-50))); } catch { /* ignore */ }
}
// '1.0.10' > '1.0.9'
export function olderThan(a, b) {
  const p = s => String(s).split('.').map(n => parseInt(n, 10) || 0), x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); }
  return false;
}
const day = s => { const t = Date.parse(s); return Number.isFinite(t) ? t : null; };

async function appVersion() {
  if (platform() === 'web') return null;
  try { const { App } = await import('@capacitor/app'); return (await App.getInfo()).version; } catch { return null; }
}

// → { item, update, store } or null
export async function latestNews() {
  try {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(newsUrl(), { cache: 'no-store', signal: ctl.signal }).finally(() => clearTimeout(timer));
    if (!r.ok) return null;
    const items = (await r.json())?.items;
    if (!Array.isArray(items)) return null;
    const pf = platform(), done = new Set(seen()), now = Date.now();
    const item = items.find(n => n && typeof n.id === 'string' && n.title && !done.has(n.id)
      && (!Array.isArray(n.platforms) || n.platforms.includes(pf))
      && (day(n.from) == null || now >= day(n.from))
      && (day(n.until) == null || now < day(n.until) + 864e5));
    if (!item) return null;
    const need = item.minVersion?.[pf], have = need ? await appVersion() : null;
    const update = !!(need && have && olderThan(have, need));
    return { item, update, store: STORE[pf] ?? null };
  } catch { return null; }
}
