// Rating the game on the App Store (iPhone / iPad app only).
// Apple's own stars sheet is asked for at a calm moment: only after a finished story (a replay counts, so
// players who finished everything before this version are asked too), then again every 3 new stories. Apple decides
// whether it really shows (at most 3 times a year per device, never in TestFlight), so nothing may depend on it.
// openReviewPage: the App Store's «write a review» page, from the Settings row for parents.
import { STORE } from './news.js';

const isIOS = () => typeof window !== 'undefined' && window.Capacitor?.getPlatform?.() === 'ios';
const KEY = 'qj-review-asked', EVERY = 3;   // KEY holds how many stories were done when we last asked
const lastAsked = () => { try { const v = localStorage.getItem(KEY); return v === null ? null : +v || 0; } catch { return 0; } };

export const reviewAvailable = isIOS;

export function askReview(done) {
  const last = lastAsked();
  if (!isIOS() || done < 1 || (last !== null && done < last + EVERY)) return;
  try { localStorage.setItem(KEY, String(done)); } catch { return; }
  // native side: ReviewPlugin in ios/App/App/SceneDelegate.swift. The proxy is used inside `then`, never returned.
  import('@capacitor/core').then(({ registerPlugin }) => registerPlugin('Review').ask()).catch(() => {});
}

export const openReviewPage = () => { window.open(`${STORE.ios}?action=write-review`, '_blank'); };
