import { createRoot } from 'react-dom/client';
import './game/ui/style.css';
import './game/ui/clay.css';
import './telemetry.js';       // anonymous play statistics (visits, crashes) — background only
import './pwa/pwa.js';          // listens for beforeinstallprompt from the first moment
import { initDevPerfObservers } from './perf.js';
import { initIntro, notifyIntroGameReady } from './game/systems/intro.js';
import { restoreSave } from './game/systems/saveBackup.js';
import { askFirstChoice, closeFirstChoice, choosing } from './game/ui/firstChoice.js';

initIntro();
initDevPerfObservers();

// Android app (Capacitor): the back button closes an open panel; on the map it sends the app
// to the background instead of killing it, so progress and the loaded world stay.
if (window.Capacitor?.isNativePlatform?.()) {
  import('@capacitor/app').then(({ App }) => App.addListener('backButton', () => {
    if (window.__gameMode?.() === 'panel' || document.querySelector('#support:not([data-closing])')) dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
    else App.minimizeApp();
  })).catch(() => {});
}
// Android app: consume any unfinished «Support the game» purchase so Google Play does not refund it after 3 days.
if (window.Capacitor?.getPlatform?.() === 'android') {
  setTimeout(() => { import('./game/systems/support.js').then(m => m.finishLeftovers()).catch(() => {}); }, 6000);
}

const msg = document.querySelector('#loading p');
// the save is read while the game chunk loads, so a lost one must be back before that
restoreSave().then(() => {
  askFirstChoice();                                // first start: the choice, while the game loads behind it
  if (choosing()) notifyIntroGameReady();          // and the intro video doesn't wait for the world, only for its own end
  return import('./game/components/Game.jsx');
})
  .then(({ Game }) => {
    createRoot(document.getElementById('root')).render(<Game />);
  })
  .catch(e => { closeFirstChoice(); if (msg) { msg.textContent = 'Something went wrong while loading — تعذّر تحميل اللعبة:\n' + (e?.message || e); msg.style.whiteSpace = 'pre-line'; } });
