// Native-app animated intro splash controller (Capacitor Android/iOS only; dev ?intro=1 flag in dev builds).
// Coordinates the full-screen <video> started synchronously in index.html with the game's ready point:
//   - Video ends before game ready  → holds on the calm last frame until game ready, then fades out (300 ms).
//   - Game ready before video ends  → keeps playing until video ends, then fades out (300 ms).
//   - Tap / click / key on intro    → skips immediately to #loading (or #title if already ready).
//   - Playback error / blocked      → falls back immediately to #loading.

function getCtrl() {
  return typeof window !== 'undefined' ? window.__rehlaIntro || null : null;
}

export function startIntro() {
  const el = document.getElementById('intro');
  if (!el) return null;
  if (window.__rehlaIntro) return window.__rehlaIntro;

  const state = {
    active: true,
    videoDone: false,
    gameReady: false,
    dismissed: false,
    video: null,
    stallTimer: 0,
    hideTimer: 0,
  };

  const cleanup = () => {
    clearTimeout(state.stallTimer);
    clearTimeout(state.hideTimer);
    if (state.video) {
      try {
        state.video.pause();
        state.video.removeAttribute('src');
        state.video.innerHTML = '';
        state.video.load();
      } catch { /* ignore */ }
    }
  };

  const dismiss = (fade) => {
    if (state.dismissed) return;
    state.dismissed = true;
    state.active = false;
    clearTimeout(state.stallTimer);
    el.removeEventListener('pointerdown', onSkip);
    el.removeEventListener('click', onSkip);
    window.removeEventListener('keydown', onKeySkip);
    if (fade) {
      el.classList.add('gone');
      state.hideTimer = setTimeout(() => {
        el.hidden = true;
        cleanup();
      }, 320);
    } else {
      el.hidden = true;
      el.classList.add('gone');
      cleanup();
    }
  };

  const maybeFinish = () => {
    if (state.videoDone && state.gameReady && !state.dismissed) {
      dismiss(true);
    }
  };

  const onSkip = (e) => {
    if (e && e.cancelable) e.preventDefault();
    dismiss(true);
  };

  const onKeySkip = (e) => {
    if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') {
      dismiss(true);
    }
  };

  const hideNativeSplash = () => {
    try {
      window.Capacitor?.Plugins?.SplashScreen?.hide?.().catch?.(() => {});
    } catch { /* ignore */ }
  };

  const video = document.createElement('video');
  video.id = 'intro-video';
  video.muted = true;
  video.defaultMuted = true;
  video.autoplay = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.setAttribute('muted', '');
  video.setAttribute('autoplay', '');
  video.preload = 'auto';
  video.poster = 'intro/intro-poster.jpg';

  const sMp4 = document.createElement('source');
  sMp4.src = 'intro/intro.mp4';
  sMp4.type = 'video/mp4';
  const sWebm = document.createElement('source');
  sWebm.src = 'intro/intro.webm';
  sWebm.type = 'video/webm';
  video.appendChild(sMp4);
  video.appendChild(sWebm);

  let startedPlaying = false;
  const onPlaying = () => {
    startedPlaying = true;
    clearTimeout(state.stallTimer);
    hideNativeSplash();
  };

  video.addEventListener('loadeddata', hideNativeSplash, { once: true });
  video.addEventListener('playing', onPlaying, { once: true });
  video.addEventListener('ended', () => {
    state.videoDone = true;
    maybeFinish();
  }, { once: true });

  // Fall back immediately if every source fails
  let failedSources = 0;
  const onSourceError = () => {
    failedSources++;
    if (failedSources >= 2) dismiss(false);
  };
  sMp4.addEventListener('error', onSourceError);
  sWebm.addEventListener('error', onSourceError);
  video.addEventListener('error', () => dismiss(false));

  el.innerHTML = '';
  el.appendChild(video);
  el.classList.remove('gone');
  el.hidden = false;
  state.video = video;

  el.addEventListener('pointerdown', onSkip);
  el.addEventListener('click', onSkip);
  window.addEventListener('keydown', onKeySkip);

  // Guard against stalled / silently blocked autoplay on strict WebViews
  state.stallTimer = setTimeout(() => {
    if (!startedPlaying && !state.videoDone && !state.dismissed) {
      dismiss(false);
    }
  }, 2500);

  const p = video.play?.();
  if (p && typeof p.catch === 'function') {
    p.catch(() => {
      if (!startedPlaying && !state.videoDone) dismiss(false);
    });
  }

  const ctrl = {
    isActive: () => state.active && !state.dismissed,
    onGameReady: () => {
      state.gameReady = true;
      maybeFinish();
    },
    dismissImmediate: () => dismiss(false),
    skip: () => dismiss(true),
  };
  window.__rehlaIntro = ctrl;
  return ctrl;
}

export function initIntro() {
  if (getCtrl()) return;
  let isQualityReload = false;
  try { isQualityReload = sessionStorage.getItem('rehla-quality-reload') === '1'; } catch { /* ignore */ }
  if (isQualityReload) return;

  const isNative = !!window.Capacitor?.isNativePlatform?.();
  // ?intro=1 shows it on the web too, but only in dev and on preview deployments, never on the live site
  const isPreviewHost = location.hostname !== '3d-quranic.pages.dev';
  const isDevFlag = (import.meta.env.DEV || isPreviewHost) && new URLSearchParams(location.search).get('intro') === '1';
  if (isNative || isDevFlag) {
    startIntro();
  }
}

export function isIntroActive() {
  return !!getCtrl()?.isActive?.();
}

export function notifyIntroGameReady() {
  getCtrl()?.onGameReady?.();
}

export function dismissIntroImmediate() {
  getCtrl()?.dismissImmediate?.();
}
