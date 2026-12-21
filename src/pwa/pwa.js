// Installable offline app: service-worker registration, the «update available» toast, the
// install button on the title screen (Android/desktop Chrome) or an Add-to-Home-Screen hint
// (iOS Safari), and "download every story for offline play" (Settings).
import { QuranService, verseKeys } from '../game/systems/quran.js';
import { waitUntilCalm, onUserInteraction } from '../game/systems/yield.js';
import { trackAppStore } from '../telemetry.js';
import { PAINTED } from '../game/ui/scenes.js';

const $ = id => document.getElementById(id);
// inside the Android app (Capacitor) the files are already on the phone: no service worker, no install popup
export const isNativeApp = () => typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.();
const supported = !isNativeApp() && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1');

// beforeinstallprompt can fire before the game UI exists: catch it from the first moment
let deferredInstall = null, onInstallable = null;
if (typeof window !== 'undefined') {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; onInstallable?.(); });
  addEventListener('appinstalled', () => { deferredInstall = null; pwa.onInstallChange?.(); installed = true; askOffline(); });
}
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const isSafari = () => /safari/i.test(navigator.userAgent) && !/crios|fxios|edgios|opios|chrome|android/i.test(navigator.userAgent);
export const isStandalone = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;

export const pwa = { registration: null, version: null, ready: false, supported };

// What the service worker keeps for later: in a browser tab the voices of the story ahead, in the
// installed game every story in the child's language (so it plays without internet).
let want = null, installed = false;
function askOffline() {
  if (!supported || !want || !pwa.registration) return;
  const msg = { type: 'BACKFILL', lang: want.lang, stories: installed || isStandalone() ? null : [want.story] };
  navigator.serviceWorker.ready.then(r => r.active?.postMessage(msg)).catch(() => {});
}
export function wantOffline(w) { want = w; askOffline(); }

// S(): the current language's strings · toast(text, ms) · busy(): true while a story / verse / sheet
// is on screen (the install popup waits for a calm moment)
const DISMISS_KEY = 'quran-journey-install-dismissed';
export const APPSTORE_URL = 'https://apps.apple.com/app/id6847266682';
export const canInstall = () => !isNativeApp() && !isStandalone() && (!!deferredInstall || (isIOS() && isSafari()));
// ask the browser to install (Android / desktop Chrome, Edge…); iOS Safari has no prompt → false
export async function installApp() {
  if (!deferredInstall) return false;
  const e = deferredInstall; deferredInstall = null;
  e.prompt(); const { outcome } = await e.userChoice.catch(() => ({}));
  pwa.onInstallChange?.();
  return outcome === 'accepted';
}
export function initPWA({ S, toast, busy = () => false, delay = 2500 }) {
  // ---- install ---------------------------------------------------------------------------
  const btn = $('btn-install');
  const refresh = () => {
    if (btn) { btn.hidden = !canInstall(); if (!btn.hidden) btn.textContent = S().install; }
    if (!canInstall()) closePopup();
  };
  pwa.onInstallChange = refresh;
  if (btn) btn.onclick = async () => { if (!(await installApp()) && isIOS()) toast(S().iosHint, 9000); refresh(); };

  // the install popup: once the game is ready for offline play (service worker active) and the
  // browser offers installing, at a calm moment (title screen or walking). Install, or ✕ to
  // close it — then it stays away for a week; Settings always has «Install the game».
  let pop = null;
  function closePopup(remember = false) {
    if (remember) try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* ignore */ }
    if (!pop) return; const el = pop; pop = null; el.classList.remove('show'); setTimeout(() => el.remove(), 300);
  }
  function openPopup() {
    if (pop || !canInstall()) return;
    const ios = !deferredInstall;
    pop = document.createElement('div'); pop.id = 'install-pop'; pop.setAttribute('role', 'dialog');
    pop.innerHTML = `<button type="button" class="x" aria-label="${S().close}"><svg class="ic" aria-hidden="true"><use href="#i-close"/></svg></button>
      <img class="app" src="icons/icon-192.png" alt="">
      <div class="tx"><b>${S().installTitle}</b><small>${ios ? S().iosHint : S().installText}</small></div>
      ${ios ? '' : `<button type="button" class="go"><svg class="ic" aria-hidden="true"><use href="#i-download"/></svg>${S().installNow}</button>`}`;
    document.body.append(pop); requestAnimationFrame(() => pop?.classList.add('show'));
    pop.querySelector('.x').onclick = () => closePopup(true);
    const go = pop.querySelector('.go');
    if (go) go.onclick = async () => { const ok = await installApp(); closePopup(!ok); refresh(); };
  }
  const recentlyDismissed = () => { try { return Date.now() - +(localStorage.getItem(DISMISS_KEY) || 0) < 7 * 864e5; } catch { return false; } };

  // iPhone / iPad in the browser (or added to the home screen): the game is on the App Store now.
  // Instead of the Add-to-Home-Screen hint, offer the real app as soon as the game has loaded, every time it is opened or the player comes back to it.
  if (isIOS() && !isNativeApp()) {
    const shut = () => {
      if (!pop) return; const el = pop; pop = null; el.classList.remove('show'); setTimeout(() => el.remove(), 300);
    };
    const open = () => {
      if (pop) return;
      pop = document.createElement('div'); pop.id = 'install-pop'; pop.className = 'appstore'; pop.setAttribute('role', 'dialog');
      pop.innerHTML = `<button type="button" class="x" aria-label="${S().close}"><svg class="ic" aria-hidden="true"><use href="#i-close"/></svg></button>
        <img class="app" src="icons/icon-192.png" alt="">
        <div class="tx"><b>${S().appStoreTitle}</b><small>${S().appStoreText}</small></div>
        <a class="go" href="${APPSTORE_URL}" target="_blank" rel="noopener"><svg class="ic" aria-hidden="true"><use href="#i-download"/></svg>${S().appStoreGo}</a>`;
      document.body.append(pop); requestAnimationFrame(() => pop?.classList.add('show'));
      trackAppStore('shown');
      pop.querySelector('.x').onclick = () => { trackAppStore('close'); shut(); };
      pop.querySelector('.go').onclick = () => { trackAppStore('tap'); setTimeout(() => shut(), 300); };
    };
    // the game has finished loading once the loading screen is hidden or faded out
    const loaded = () => { const l = document.getElementById('loading'); return !l || l.hidden || l.classList.contains('gone'); };
    let waiting = null;
    const openWhenLoaded = () => {
      if (waiting) return;
      waiting = setInterval(() => { if (!loaded()) return; clearInterval(waiting); waiting = null; open(); }, 300);
    };
    openWhenLoaded();                                        // right after the game loads, no other wait
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') openWhenLoaded(); });
    addEventListener('pageshow', e => { if (e.persisted) openWhenLoaded(); });   // back from the App Store / Safari cache
  }
  const offerTimer = setInterval(() => {
    if (isIOS()) return clearInterval(offerTimer);           // iOS gets the App Store card above
    if (!canInstall() || isStandalone()) return;
    if (recentlyDismissed()) return clearInterval(offerTimer);
    if (supported && !pwa.ready) return;                     // wait until it really works offline
    if (busy()) return;
    clearInterval(offerTimer); openPopup();
  }, 2000);
  onInstallable = refresh;
  refresh();
  pwa.relabel = () => { if (btn && !btn.hidden) btn.textContent = S().install; const u = $('update'); if (u && !u.hidden) u.textContent = S().updateReady; };

  // ---- service worker ----------------------------------------------------------------------
  if (!supported) return;
  let reloading = false, asked = false;
  const offerUpdate = reg => {
    const u = $('update'); if (!u || !reg.waiting) return;
    u.textContent = S().updateReady; u.hidden = false;
    u.onclick = () => { asked = true; u.disabled = true; reg.waiting?.postMessage({ type: 'SKIP_WAITING' }); setTimeout(() => location.reload(), 4000); };
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (asked && !reloading) { reloading = true; location.reload(); }   // only when the child tapped «update»
  });
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data?.type === 'SW_ACTIVE') {
      pwa.version = e.data.version; pwa.ready = true;
    }
    if (e.data?.type === 'BACKFILL_DONE') toast(S().offlineReady, 4000);   // installed game: every story is now on the device
  });
  // Pause background voice-line caching in the service worker for 2 s after any tap/key so
  // background I/O and Cache Storage puts never contend with active player interactions.
  let lastPauseSent = 0;
  onUserInteraction(() => {
    const now = performance.now();
    if (now - lastPauseSent < 400) return;
    lastPauseSent = now;
    navigator.serviceWorker.controller?.postMessage({ type: 'PAUSE_BACKFILL', ms: 2000 });
  });

  const register = async () => {
    if (navigator.onLine === false && navigator.serviceWorker.controller) {
      pwa.ready = true;
      addEventListener('online', () => { register(); }, { once: true });
      return;
    }
    try {
      await waitUntilCalm(1800, 4000);
      const reg = await navigator.serviceWorker.register(new URL('sw.js', document.baseURI).href, { updateViaCache: 'none' });
      pwa.registration = reg;
      if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(reg); });
      });
      if (navigator.serviceWorker.controller) pwa.ready = true;
      // asked again on every visit in case the browser stopped the worker before it finished
      waitUntilCalm(2000, 5000).then(askOffline);
      // look for a new version now and then (and when the app comes back to the foreground)
      setInterval(() => reg.update().catch(() => {}), 30 * 60e3);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    } catch (e) { console.warn('service worker:', e); }
  };
  // after the world is up and idle, so precache never competes with load or taps
  setTimeout(register, delay);
}

// ---- download every story for offline play -------------------------------------------------
// Fetches exactly what the stories use — each chapter's info, the verses (text, word timings,
// translation, audio link) for the chosen reciter, the Arabic tafsir, and the recitation mp3s —
// a few at a time (gentle on Quran.com). The service worker keeps every response. Of the local voice
// lines only the current language's, plus the illustrations.
export async function downloadAllStories({ data, reciter, lang, onProgress }) {
  if (!supported) throw new Error('no service worker');
  if (!navigator.onLine) throw new Error('offline');
  await navigator.serviceWorker.ready;                                   // responses are only kept once it controls the page
  if (!navigator.serviceWorker.controller) await new Promise(r => { navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }); setTimeout(r, 8000); });
  const keys = new Set(), surahs = new Set();
  for (const e of data.encounters) for (const s of e.steps ?? []) {
    if (s.type !== 'verses') continue;
    for (const k of verseKeys(s.from, s.to ?? s.from)) { keys.add(k); surahs.add(+k.split(':')[0]); }
  }
  const jobs = [
    () => QuranService.getReciters(),
    ...[...surahs].map(n => () => QuranService.getSurah(n)),
    ...[...keys].map(k => () => QuranService.getTafsir(k)),
  ];
  const audio = [];
  for (const k of keys) jobs.push(async () => { const v = await QuranService.getVerse(k, reciter); if (v.audioUrl) audio.push(v.audioUrl); });
  const local = await fetch('./audio/manifest.json').then(r => r.json()).then(m => [...new Set(Object.values(m).filter(f => typeof f === 'string' && f.startsWith('audio/') && (/^audio\/(en|ru|de|fr)\//.exec(f)?.[1] ?? 'ar') === lang))].map(f => './' + f)).catch(() => []);
  local.push(...PAINTED.map(n => `./illustrations/${n}.webp`));
  let done = 0, failed = 0, total = jobs.length + keys.size + local.length;
  const tick = () => onProgress?.(done, total, failed);
  const run = async (list, n) => {
    let i = 0;
    await Promise.all(Array.from({ length: n }, async () => {
      while (i < list.length) {
        const job = list[i++];
        try { await job(); } catch (e) { failed++; console.warn('offline download:', e.message || e); }
        done++; tick();
      }
    }));
  };
  tick();
  await run(jobs, 3);
  total = jobs.length + audio.length + local.length; tick();
  // opaque (no-cors) like the <audio> element: the service worker stores the whole file
  await run(audio.map(u => () => fetch(u, { mode: 'no-cors', credentials: 'omit' }).then(r => { if (r.type !== 'opaque' && !r.ok) throw new Error(`${r.status} ${u}`); return r.arrayBuffer(); })), 2);
  await run(local.map(u => () => fetch(u).then(r => { if (!r.ok) throw new Error(`${r.status} ${u}`); return r.arrayBuffer(); })), 4);
  return { done, total, failed, verses: keys.size, audio: audio.length };
}
