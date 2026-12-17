// Tracks whether the app is in the background (hidden tab, screen lock, another app).
// Imports nothing from the game so audio, recitation and save can all subscribe safely.
let nativePaused = false;
let away = typeof document !== 'undefined' && !!document.hidden;
const listeners = new Set();

function sync() {
  const next = (typeof document !== 'undefined' && !!document.hidden) || nativePaused;
  if (next === away) return;
  away = next;
  for (const fn of [...listeners]) {
    if (!listeners.has(fn)) continue;
    try { fn(away); } catch { /* one listener throwing must not stop the others */ }
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', sync);
}
if (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()) {
  import('@capacitor/app').then(({ App }) => Promise.all([
    App.addListener('pause', () => { nativePaused = true; sync(); }),
    App.addListener('resume', () => { nativePaused = false; sync(); }),
  ])).catch(() => {});
}

export const isAway = () => away;

export function onAway(fn) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function whenBack() {
  if (!away) return Promise.resolve();
  return new Promise(resolve => {
    const off = onAway(a => {
      if (!a) { off(); resolve(); }
    });
  });
}
