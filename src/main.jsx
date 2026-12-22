import { createRoot } from 'react-dom/client';
import './game/ui/style.css';
import './game/ui/clay.css';
import './telemetry.js';       // anonymous play statistics (visits, crashes) — background only
import './pwa/pwa.js';          // listens for beforeinstallprompt from the first moment
import { initDevPerfObservers } from './perf.js';
import { askFirstChoice, closeFirstChoice } from './game/ui/firstChoice.js';

initDevPerfObservers();

// Android app (Capacitor): the back button closes an open panel; on the map it sends the app
// to the background instead of killing it, so progress and the loaded world stay.
if (window.Capacitor?.isNativePlatform?.()) {
  import('@capacitor/app').then(({ App }) => App.addListener('backButton', () => {
    if (window.__gameMode?.() === 'panel') dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
    else App.minimizeApp();
  })).catch(() => {});
}

askFirstChoice();               // first visit: the language, while the game loads behind it
const msg = document.querySelector('#loading p');
import('./game/components/Game.jsx')
  .then(({ Game }) => {
    createRoot(document.getElementById('root')).render(<Game />);
  })
  .catch(e => { closeFirstChoice(); if (msg) { msg.textContent = 'Something went wrong while loading — تعذّر تحميل اللعبة:\n' + (e?.message || e); msg.style.whiteSpace = 'pre-line'; } });
