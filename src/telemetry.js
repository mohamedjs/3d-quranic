// Anonymous play statistics → Supabase table `public.play_events` (project rehla-ma3-alquran, Frankfurt).
// The game is for children, so nothing here can point to a person or a device:
//   no IP (never stored), no user agent, no id that lasts beyond one page load, no device model / GPU / screen,
//   no full URLs. The database adds only the country (from the network, 2 letters) and the time.
// Rows (kind):
//   visit : one per launch — platform, phone/tablet/desktop, OS family, language, graphics level, the site that sent
//           the player (host only), and two yes/no flags: first launch on this device today / played on an earlier day
//           (both from a date kept on the device; no id is sent)
//   ready : the world finished loading (num = ms since page start)
//   start : a story was started (story_id, detail = difficulty)
//   story : a story was finished (story_id, num = stories done, detail = difficulty)
//   time  : active (visible) play time so far in this launch (num = seconds, detail = average fps), sent when hidden
//   appstore : the App Store card on iPhone/iPad (detail = shown / tap / close)
//   crash : uncaught error / rejected promise / React error — short message only, at most 5 per launch, no repeats
// Fire-and-forget fetches with keepalive, never awaited, errors swallowed. Off on localhost and branch previews unless
// localStorage['quran-journey-telemetry'] = '1'. The public key can only INSERT; reading is done in the Supabase
// dashboard (views in the private `stats` schema: daily · stories · sources · audience · crashes).
const URL_ = 'https://jyxlaiyiymcahxjlwyzi.supabase.co/rest/v1/play_events';
const KEY = 'sb_publishable_2XbnPlF49_8BE32etSn_6g__P60BFMs';   // public by design: it can only INSERT rows
const VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

const native = !!window.Capacitor?.isNativePlatform?.();          // the apps run on host "localhost" too: they are not a dev machine
const local = !native && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const preview = /\.3d-quranic\.pages\.dev$/.test(location.hostname);   // Cloudflare branch previews are tests, not players
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { return null; } return v; };
// The Android app sends too: Google Play's Data safety answers list these anonymous numbers (app interactions, crash
// logs, diagnostics, approximate location, a random id; for analytics; checked in Play Console 2026-12-22).
// the iPhone app sends nothing: the App Store privacy answer stays "Data Not Collected" (Kids category, docs/018)
const iosApp = typeof window !== 'undefined' && window.Capacitor?.getPlatform?.() === 'ios';
const enabled = !iosApp && ((!local && !preview) || store('quran-journey-telemetry') === '1');
function uuid() {   // random per page load, kept in memory only (links a story start to its finish)
  if (crypto.randomUUID) try { return crypto.randomUUID(); } catch { /* insecure context */ }
  const b = new Uint8Array(16); crypto.getRandomValues(b); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
const launchId = uuid();

// first launch today / played before: only a date is kept on the device, nothing identifying is sent
const today = new Date().toLocaleDateString('en-CA');            // YYYY-MM-DD, local time
const lastDay = store('quran-journey-last-day');
const hadOldId = store('quran-journey-visitor') != null;          // the old version kept a permanent id: remove it
if (hadOldId) store('quran-journey-visitor', null);
const newToday = lastDay !== today;
const seenBefore = (lastDay != null && lastDay !== today) || (lastDay == null && hadOldId);
store('quran-journey-last-day', today);

// ---- device: coarse classes only -----------------------------------------------------------------
function device() {
  const ua = navigator.userAgent;
  const ipad = /iPad/.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
  const os_family = /Android/.test(ua) ? 'android' : /(iPhone|iPod)/.test(ua) || ipad ? 'ios' : /Windows/.test(ua) ? 'windows'
    : /CrOS/.test(ua) ? 'chromeos' : /Mac OS X/.test(ua) ? 'macos' : /Linux/.test(ua) ? 'linux' : 'other';
  const phone = /Mobi|iPhone|iPod|Android.*Mobile/.test(ua), tablet = ipad || (/Android/.test(ua) && !/Mobile/.test(ua));
  const pwa = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;
  // 'android-app' / 'ios-app' — the native shell says which (an iOS app is coming, docs/018)
  return { platform: native ? `${window.Capacitor.getPlatform()}-app` : pwa ? 'pwa' : 'web', device_class: tablet ? 'tablet' : phone ? 'phone' : 'desktop', os_family };
}
import { perfSummary } from './perf.js';
const quality = () => { const q = window.__game?.store?.getState?.().quality ?? window.__quality?.level ?? null; return q == null ? null : String(q).slice(0, 12); };
function gameLang() {   // the language chosen in the game (ar / en / ru …), not the browser's
  try { return window.__game?.save?.()?.settings?.lang ?? JSON.parse(localStorage.getItem('quran-journey-v1'))?.settings?.lang ?? null; } catch { return null; }
}
const lang = l => String(l || gameLang() || 'ar').slice(0, 8);
function referrerHost() {
  try { const h = document.referrer ? new URL(document.referrer).hostname : ''; return h && h !== location.hostname ? h.slice(0, 80) : null; } catch { return null; }
}

// ---- send ------------------------------------------------------------------------------------------
let base = null;
function send(kind, row = {}) {
  if (!enabled || !navigator.onLine) return;
  try {
    base ??= { launch_id: launchId, app_version: String(VERSION).slice(0, 40), ...device() };
    const body = JSON.stringify({ kind, ...base, quality: quality(), ...row, lang: lang(row.lang) });
    fetch(URL_, { method: 'POST', keepalive: true, mode: 'cors', credentials: 'omit',
      headers: { apikey: KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body }).catch(() => {});
  } catch { /* never let statistics break the game */ }
}
const clip = (s, n) => (s == null ? null : String(s).slice(0, n));
const int = n => (Number.isFinite(n) ? Math.max(0, Math.min(86400000, Math.round(n))) : null);

// one visit per launch, once the game had a moment to load (never competes with the first frames)
function visit() {
  const go = () => send('visit', { new_today: newToday, seen_before: seenBefore, referrer_host: referrerHost() });
  const later = () => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 8000 }) : setTimeout(go, 1500));
  if (document.readyState === 'complete') setTimeout(later, 3000); else addEventListener('load', () => setTimeout(later, 3000), { once: true });
}

// ---- crashes ---------------------------------------------------------------------------------------
const seen = new Set(); let crashes = 0;
const NOISE = /ResizeObserver loop|^Script error\.?$|chrome-extension:|moz-extension:|safari-extension:|Non-Error promise rejection|AbortError|The play\(\) request was interrupted/i;
// An error thrown by a script that isn't ours: in-app browsers (Instagram's Android WebView injects
// `navigation_performance_logger_android`, which throws "Java object is gone"), extensions, ads.
// It is not a game failure, so it is neither reported nor allowed to stop the loading screen.
export function isForeignError(e) {
  const f = e?.filename;
  if (!f) return false;
  try { return new URL(f).origin !== location.origin; }   // our scripts always report a full URL on this origin
  catch { return true; }                                   // not a URL at all, e.g. 'navigation_performance_logger_android'
}
export function reportCrash(err, where = 'error', extra = {}) {
  try {
    const message = String(err?.message ?? err ?? 'unknown'), stack = err?.stack ? String(err.stack) : '';
    if (NOISE.test(message) || NOISE.test(stack)) return;
    const key = message + '|' + where;
    if (seen.has(key) || crashes >= 5) return;
    seen.add(key); crashes++;
    send('crash', { detail: clip(`${where}${extra.src ? ` @${extra.src}` : ''}: ${message}`, 300) });
  } catch { /* ignore */ }
}
const diff = extra => (extra?.difficulty != null ? clip(`difficulty=${extra.difficulty}`, 300) : null);
export function trackStory(id, extra = {}) { send('story', { story_id: clip(id, 64), num: int(extra.done), detail: diff(extra) }); }
let readySent = false;
export function trackReady() { if (readySent) return; readySent = true; send('ready', { num: int(performance.now()) }); }
export function trackAppStore(what) { send('appstore', { detail: clip(what, 12) }); }
export function trackStart(id, extra = {}) { send('start', { story_id: clip(id, 64), detail: diff(extra), lang: extra.lang }); }

// active play time: counts only while the page is visible; reported whenever it gets hidden/closed
let active = 0, since = document.visibilityState === 'visible' ? performance.now() : null, lastSent = 0;
function reportTime() {
  if (since != null) { active += performance.now() - since; since = null; }
  const sec = Math.round(active / 1000);
  if (sec >= 5 && sec - lastSent >= 5) { lastSent = sec; const perf = perfSummary(); send('time', { num: sec, detail: perf ? `fps=${perf.fps}` : null }); }
}

if (typeof window !== 'undefined') {
  addEventListener('error', e => !isForeignError(e) && reportCrash(e.error ?? e.message, 'error', { src: e.filename ? `${e.filename.split('/').pop()}:${e.lineno}:${e.colno}` : null }));
  addEventListener('unhandledrejection', e => reportCrash(e.reason, 'promise'));
  visit();
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') reportTime(); else since = performance.now(); });
  addEventListener('pagehide', reportTime);
}
