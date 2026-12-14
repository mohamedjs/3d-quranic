// Main-thread scheduling helpers: cooperative yielding (scheduler.yield with MessageChannel /
// setTimeout(0) fallback), idle scheduling, and an interaction-activity cooldown so background
// work (voice/manifest prefetch, SW backfill, lazy NPC loads) pauses while the child taps.

let mc, mcQueue = [];
function yieldFallback() {
  if (typeof MessageChannel === 'function') {
    if (!mc) {
      mc = new MessageChannel();
      mc.port1.onmessage = () => {
        const q = mcQueue; mcQueue = [];
        for (let i = 0; i < q.length; i++) q[i]();
      };
    }
    return new Promise(res => {
      mcQueue.push(res);
      if (mcQueue.length === 1) mc.port2.postMessage(null);
    });
  }
  return new Promise(res => setTimeout(res, 0));
}

export function yieldToMain() {
  if (typeof globalThis.scheduler?.yield === 'function') {
    return globalThis.scheduler.yield();
  }
  return yieldFallback();
}

// Returns a cooperative budget checker: call `await slice()` inside heavy loops and it yields
// only when `budgetMs` (default 10 ms) has elapsed since the previous yield.
export function createTimeSlicer(budgetMs = 10) {
  let start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return async () => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - start >= budgetMs) {
      await yieldToMain();
      start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    }
  };
}

// Schedule background work during browser idle time with a safe timeout fallback (Safari).
export function scheduleIdle(fn, timeout = 2500) {
  if (typeof requestIdleCallback === 'function') {
    return requestIdleCallback(fn, { timeout });
  }
  return setTimeout(() => fn({ didTimeout: true, timeRemaining: () => 0 }), Math.min(timeout, 250));
}

export function cancelIdle(id) {
  if (typeof cancelIdleCallback === 'function') cancelIdleCallback(id);
  else clearTimeout(id);
}

// ---- Interaction activity cooldown ------------------------------------------------------------
// Tracks the last pointerdown / keydown so background audio/SW queues step aside for 1.5–2 s
// after any tap, keeping the main thread and I/O pipe clear for the child's interaction.
let lastInteraction = 0;
const interactionListeners = new Set();

export function noteUserInteraction() {
  lastInteraction = typeof performance !== 'undefined' ? performance.now() : Date.now();
  for (const fn of interactionListeners) {
    try { fn(lastInteraction); } catch { /* ignore */ }
  }
}

export function onUserInteraction(fn) {
  interactionListeners.add(fn);
  return () => interactionListeners.delete(fn);
}

export function isUserInteracting(cooldownMs = 1800) {
  if (!lastInteraction) return false;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return now - lastInteraction < cooldownMs;
}

// Resolves once the user hasn't interacted for `cooldownMs` AND the browser hits an idle slot.
export function waitUntilCalm(cooldownMs = 1800, idleTimeout = 2500) {
  return new Promise(resolve => {
    const check = () => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const left = lastInteraction ? cooldownMs - (now - lastInteraction) : 0;
      if (left > 0) {
        setTimeout(check, Math.min(left + 50, cooldownMs));
        return;
      }
      scheduleIdle(() => {
        const now2 = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (lastInteraction && now2 - lastInteraction < cooldownMs) check();
        else resolve();
      }, idleTimeout);
    };
    check();
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', noteUserInteraction, { capture: true, passive: true });
  window.addEventListener('keydown', noteUserInteraction, { capture: true, passive: true });
}
