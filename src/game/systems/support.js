// One-time «Support the game» payments (four amounts) through Google Play or the App Store (phone apps only).
// The only file in the app that imports @capgo/native-purchases.
// No telemetry, no storage, no logging of purchase tokens or order ids.

// About $2, $5, $10 and $20; the store decides the price in each country.
export const PRODUCT_IDS = ['support_2', 'support_5', 'support_10', 'support_20'];
// The single amount of the versions before 1.0.9. Shown only while the store doesn't return the four above.
const OLD_ID = 'support_game';
const ALL_IDS = [...PRODUCT_IDS, OLD_ID];

const platform = () => (typeof window !== 'undefined' && window.Capacitor?.getPlatform?.()) || 'web';
const isAndroid = () => platform() === 'android';
const hasStore = () => isAndroid() || platform() === 'ios';

// Dev-only fake via ?support=paid|cancelled|pending|error|none (stripped from production builds).
function devFake() {
  if (!import.meta.env.DEV) return null;
  try {
    const mode = new URLSearchParams(location.search).get('support');
    return mode === 'paid' || mode === 'cancelled' || mode === 'pending' || mode === 'error' || mode === 'none' ? mode : null;
  } catch {
    return null;
  }
}

// The plugin is used inside `then`, never returned: Capacitor plugin proxies look like promises and hang.
const billing = fn => import('@capgo/native-purchases').then(({ NativePurchases }) => fn(NativePurchases));

// On Android every plugin call opens its own billing connection and ends the previous one, even in the middle of a
// query, whose answer may then never come. So the calls here (not the purchase itself) take turns, with a time limit.
const STORE_TIMEOUT_MS = 12000;
let storeQueue = Promise.resolve();
function inTurn(fn) {
  const run = storeQueue.then(() => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('store timeout')), STORE_TIMEOUT_MS);
    billing(fn).then(resolve, reject).finally(() => clearTimeout(timer));
  }));
  storeQueue = run.catch(() => {});
  return run;
}

let productsReq = null;

export function supportAvailable() {
  if (import.meta.env.DEV && devFake()) return true;
  return hasStore();
}

// → [{ id, price }], smallest amount first; empty when the store can't be reached. The prices are the store's own text.
export function loadProducts() {
  if (import.meta.env.DEV) {
    const fake = devFake();
    if (fake) return Promise.resolve(fake === 'none' ? [] : PRODUCT_IDS.map((id, n) => ({ id, price: ['$1.99', '$4.99', '$9.99', '$19.99'][n] })));
  }
  if (!hasStore()) return Promise.resolve([]);
  if (productsReq) return productsReq;
  productsReq = inTurn(NP => NP.getProducts({ productIdentifiers: ALL_IDS, productType: 'inapp' }))
    .then(res => {
      const found = new Map();
      for (const p of Array.isArray(res?.products) ? res.products : []) {
        const price = p?.priceString;
        if (ALL_IDS.includes(p?.identifier) && !found.has(p.identifier) && typeof price === 'string' && price.trim()) found.set(p.identifier, { id: p.identifier, price });
      }
      const tiers = PRODUCT_IDS.filter(id => found.has(id)).map(id => found.get(id));
      return tiers.length ? tiers : found.has(OLD_ID) ? [found.get(OLD_ID)] : [];
    })
    .catch(() => [])
    .finally(() => { productsReq = null; });
  return productsReq;
}

// Android only: on iOS the plugin itself finishes every transaction, late ones included.
export async function finishLeftovers() {
  if (!isAndroid()) return;
  try {
    const res = await inTurn(NP => NP.getPurchases({ productType: 'inapp' }));
    const purchases = Array.isArray(res?.purchases) ? res.purchases : [];
    for (const p of purchases) {
      if (!ALL_IDS.includes(p?.productIdentifier)) continue;
      if (p.purchaseState !== '1') continue;   // leave PENDING and other states alone
      if (!p.purchaseToken) continue;
      try {
        await inTurn(NP => NP.consumePurchase({ purchaseToken: p.purchaseToken }));
      } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
}

const purchaseOnce = id => billing(NP => NP.purchaseProduct({
  productIdentifier: id,
  productType: 'inapp',
  quantity: 1,
  isConsumable: true,
}));

export async function buy(id) {
  if (import.meta.env.DEV) {
    const fake = devFake();
    if (fake) {
      await new Promise(r => setTimeout(r, 350));
      return fake === 'none' ? 'error' : fake;
    }
  }
  if (!hasStore()) return 'error';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await purchaseOnce(id);
      return 'paid';
    } catch (err) {
      // Android gives a code; iOS gives only a message (@capgo/native-purchases 8.11.2).
      const code = err?.code, message = err?.message ?? '';
      if (code === 'USER_CANCELED' || /^user cancelled$/i.test(message)) return 'cancelled';
      if (code === 'PURCHASE_PENDING' || /^transaction pending$/i.test(message)) return 'pending';
      if (code === 'ITEM_ALREADY_OWNED' && attempt === 0) {
        await finishLeftovers();
        continue;
      }
      return 'error';
    }
  }
  return 'error';
}
