// Rating the game in the store (the phone apps only, never on the website).
// The store's own stars sheet is asked for at a calm moment: only after a finished story (a replay counts, so
// players who finished everything before this version are asked too), then again every 3 new stories. The store decides
// whether it really shows (Apple: at most 3 times a year, never in TestFlight; Google: its own quota, only when the
// app was installed from Google Play), so nothing may depend on it.
// openReviewPage: the App Store's «write a review» page or the game's Google Play page, from the Settings row.
import { STORE } from './news.js';

const platform = () => (typeof window !== 'undefined' && window.Capacitor?.getPlatform?.()) || 'web';
const KEY = 'qj-review-asked', EVERY = 3;   // KEY holds how many stories were done when we last asked
const lastAsked = () => { try { const v = localStorage.getItem(KEY); return v === null ? null : +v || 0; } catch { return 0; } };

export const reviewAvailable = () => platform() === 'ios' || platform() === 'android';

export function askReview(done) {
  const last = lastAsked();
  if (!reviewAvailable() || done < 1 || (last !== null && done < last + EVERY)) return;
  try { localStorage.setItem(KEY, String(done)); } catch { return; }
  // native side: ReviewPlugin in ios/App/App/SceneDelegate.swift and in ReviewPlugin.java. The proxy is used inside `then`, never returned.
  import('@capacitor/core').then(({ registerPlugin }) => registerPlugin('Review').ask()).catch(() => {});
}

export const openReviewPage = () => { window.open(platform() === 'ios' ? `${STORE.ios}?action=write-review` : STORE.android, '_blank'); };
