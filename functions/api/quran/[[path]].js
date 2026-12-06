// Cloudflare Pages Function: the game's server-side gateway to the Quran Foundation Content API.
//
// The old public API (api.quran.com/api/v4) is deprecated since 2026-12-01. Its successor
// (apis.quran.foundation/content/api/v4) needs an OAuth2 client-credentials token, and the client
// secret must never reach the browser. So the game asks this function instead:
//   GET /api/quran/<v4 path>?<query>  →  GET https://apis.quran.foundation/content/api/v4/<path>?<query>
// Endpoints, query parameters and JSON shapes are the same as the old v4 API.
//
// Secrets (Cloudflare dashboard → Pages project → Settings → Variables and Secrets):
//   QF_CLIENT_ID, QF_CLIENT_SECRET   (set them as "Secret", per environment: Preview / Production)
//   QF_ENV = 'prelive' (optional)    → the test servers instead of production
//
// Only the read-only routes the game uses are allowed. Responses are cached at Cloudflare's edge
// for at most 7 days (the Quran Foundation terms allow caching content for up to one week).

const ROUTES = [
  /^verses\/by_key\/\d{1,3}:\d{1,3}$/,
  /^chapters\/\d{1,3}$/,
  /^resources\/recitations$/,
  /^tafsirs\/\d{1,4}\/by_ayah\/\d{1,3}:\d{1,3}$/,
  /^chapter_recitations\/\d{1,4}\/\d{1,3}$/,
];
const WEEK = 7 * 24 * 3600;
const UA = 'QuranJourney/1.0 (+https://3d-quranic.pages.dev)';

const hosts = env => env.QF_ENV === 'prelive'
  ? { auth: 'https://prelive-oauth2.quran.foundation', api: 'https://apis-prelive.quran.foundation' }
  : { auth: 'https://oauth2.quran.foundation', api: 'https://apis.quran.foundation' };

const cors = h => {
  h.set('Access-Control-Allow-Origin', '*');
  h.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  h.set('Vary', 'Origin');
  return h;
};
const json = (status, body, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: cors(new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra })),
});

// One token per isolate, refreshed a minute before it expires (tokens live 3600 s).
let token = null, tokenUntil = 0, pending = null;
async function getToken(env, force = false) {
  if (!force && token && Date.now() < tokenUntil) return token;
  if (!pending) {
    pending = (async () => {
      const { auth } = hosts(env);
      const r = await fetch(`${auth}/oauth2/token`, {
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + btoa(`${env.QF_CLIENT_ID}:${env.QF_CLIENT_SECRET}`),
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': UA, Accept: 'application/json',
        },
        body: 'grant_type=client_credentials&scope=' + encodeURIComponent('content.quran.read content.translations.read content.audio.read content.tafsirs.read'),
      });
      if (!r.ok) throw new Error(`token ${r.status}`);
      const j = await r.json();
      token = j.access_token; tokenUntil = Date.now() + Math.max(60, (j.expires_in || 3600) - 60) * 1000;
      return token;
    })().finally(() => { pending = null; });
  }
  return pending;
}

async function upstream(env, path, search) {
  const { api } = hosts(env);
  const url = `${api}/content/api/v4/${path}${search}`;
  const call = async t => fetch(url, { headers: { 'x-auth-token': t, 'x-client-id': env.QF_CLIENT_ID, 'User-Agent': UA, Accept: 'application/json' } });
  let r = await call(await getToken(env));
  if (r.status === 401) r = await call(await getToken(env, true));   // token revoked or expired early: one fresh try
  return r;
}

export async function onRequest({ request, env, params, waitUntil }) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(new Headers({ 'Access-Control-Max-Age': '86400' })) });
  if (request.method !== 'GET' && request.method !== 'HEAD') return json(405, { error: 'method not allowed' });
  if (!env.QF_CLIENT_ID || !env.QF_CLIENT_SECRET) return json(503, { error: 'Quran Foundation credentials are not configured' });

  const path = [].concat(params.path || []).join('/');
  if (!ROUTES.some(re => re.test(path))) return json(404, { error: 'unknown route' });

  const url = new URL(request.url);
  const key = new Request(`${url.origin}/api/quran/${path}${url.search}`, { method: 'GET' });
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) { const h = cors(new Headers(hit.headers)); h.set('X-Quran-Cache', 'HIT'); return new Response(request.method === 'HEAD' ? null : hit.body, { status: hit.status, headers: h }); }

  let r;
  try { r = await upstream(env, path, url.search); }
  catch (e) { return json(502, { error: 'Quran Foundation unreachable', detail: String(e.message || e) }); }

  const body = await r.text();
  const h = cors(new Headers({ 'Content-Type': r.headers.get('Content-Type') || 'application/json; charset=utf-8' }));
  h.set('X-Quran-Source', 'quran-foundation');
  if (r.ok) {
    h.set('Cache-Control', `public, max-age=${WEEK}`);
    waitUntil(cache.put(key, new Response(body, { status: 200, headers: h })));
  } else h.set('Cache-Control', 'no-store');
  h.set('X-Quran-Cache', 'MISS');
  return new Response(request.method === 'HEAD' ? null : body, { status: r.status, headers: h });
}
