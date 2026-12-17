// A second copy of the save in the phone's native storage (Android / iPhone apps only). App updates keep
// localStorage, but the system may clear WebView storage when space is low; then the copy brings progress back.
// On the web every function does nothing.
import { isNativeApp } from '../../pwa/pwa.js';

const KEY = 'quran-journey-v1', LIMIT = 1500;   // ms: a stuck plugin must never block the game
let last = null, known = false;                 // known: we are sure the copy holds nothing better than localStorage

const valid = v => { try { const o = JSON.parse(v); return !!o && typeof o === 'object' && !Array.isArray(o); } catch { return false; } };
const local = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
// the plugin is used inside `then`, never returned: Capacitor plugin proxies look like promises
const prefs = fn => import('@capacitor/preferences').then(({ Preferences }) => fn(Preferences));
const capped = p => Promise.race([p.catch(() => {}), new Promise(r => setTimeout(r, LIMIT))]);

export function restoreSave() {
  if (!isNativeApp()) return Promise.resolve();
  if (valid(local())) { known = true; return Promise.resolve(); }
  let late = false;
  return capped(prefs(P => P.get({ key: KEY })).then(({ value }) => {
    if (!valid(value)) { known = true; return; }
    if (late) return;                            // the game already started: leave the good copy alone
    localStorage.setItem(KEY, value); last = value; known = true;
  })).then(() => { late = true; });
}

export function backupSave() {
  if (!isNativeApp() || !known) return;
  const v = local();
  if (v === last || !valid(v)) return;
  last = v;
  prefs(P => P.set({ key: KEY, value: v })).catch(() => { last = null; });
}

export function clearBackup() {
  if (!isNativeApp()) return Promise.resolve();
  last = null; known = false;                    // nothing may be copied again before the reload
  return capped(prefs(P => P.remove({ key: KEY })));
}
