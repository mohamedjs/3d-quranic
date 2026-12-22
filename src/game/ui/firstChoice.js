// First visit only (no language saved yet): choose the language before anything else. It is part of the
// small first script, so it shows while the world is still downloading behind it. The choice is written
// into the save the game reads when it starts; if the game got there first, `firstChoice` tells it.
const SAVE_KEY = 'quran-journey-v1';
const LANGS = {
  ar: { name: 'العربية', ask: 'اختر لغتك', wait: 'نبني العالم…' },
  en: { name: 'English', ask: 'Choose your language', wait: 'Building the world…' },
  ru: { name: 'Русский', ask: 'Выбери язык', wait: 'Строим мир…' },
  de: { name: 'Deutsch', ask: 'Wähle deine Sprache', wait: 'Die Welt wird gebaut…' },
  fr: { name: 'Français', ask: 'Choisis ta langue', wait: 'On construit le monde…' },
};
const readSave = () => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) ?? {}; } catch { return {}; } };

function keep(choice) {
  try {
    const s = readSave();
    localStorage.setItem(SAVE_KEY, JSON.stringify({ ...s, settings: { ...s.settings, ...choice } }));
  } catch { /* private mode: the game still gets it from the promise */ }
}

let tell;
export const firstChoice = new Promise(r => { tell = r; });   // the choice made on this visit; never settles for a returning player
export const choosing = () => !!document.getElementById('first');
export const closeFirstChoice = () => document.getElementById('first')?.remove();   // a loading error must be readable

// The device's language, when the game speaks it. Only a hint: many Arabic-speaking families keep
// their phone in English, so Arabic is always the first button.
function deviceLang() {
  for (const l of navigator.languages ?? [navigator.language]) {
    const k = String(l).slice(0, 2).toLowerCase();
    if (LANGS[k]) return k;
  }
  return 'ar';
}

export function askFirstChoice() {
  if (LANGS[readSave().settings?.lang] || choosing()) return;
  const hint = deviceLang(), order = [...new Set(['ar', hint, ...Object.keys(LANGS)])];
  const el = document.createElement('div');
  el.id = 'first';
  const second = hint === 'ar' ? 'en' : hint;
  el.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-labelledby="first-h">
    <h2 id="first-h" lang="ar" dir="rtl">${LANGS.ar.ask}</h2><p lang="${second}" dir="ltr">${LANGS[second].ask}</p>
    <div class="langs">${order.map(k => `<button type="button" data-l="${k}" lang="${k}" dir="${k === 'ar' ? 'rtl' : 'ltr'}"${k === hint ? ' class="cur"' : ''}>${LANGS[k].name}</button>`).join('')}</div></div>`;
  document.body.append(el);
  for (const b of el.querySelectorAll('[data-l]')) b.onclick = () => {
    const lang = b.dataset.l;
    document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    const p = document.querySelector('#loading p'); if (p) p.textContent = LANGS[lang].wait;
    keep({ lang });
    el.remove();
    tell({ lang });
  };
  el.querySelector('.cur')?.focus({ preventScroll: true });
}
