// One-time «Support the game» payment through Google Play or the App Store (phone apps only).
// The only file in the app that imports @capgo/native-purchases.
// No telemetry, no storage, no logging of purchase tokens or order ids.

export const PRODUCT_ID = 'support_game';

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

let productReq = null;

export function supportAvailable() {
  if (import.meta.env.DEV && devFake()) return true;
  return hasStore();
}

export function loadProduct() {
  if (import.meta.env.DEV) {
    const fake = devFake();
    if (fake) return Promise.resolve(fake === 'none' ? null : { price: '100 EGP' });
  }
  if (!hasStore()) return Promise.resolve(null);
  if (productReq) return productReq;
  productReq = billing(NP => NP.getProduct({ productIdentifier: PRODUCT_ID, productType: 'inapp' }))
    .then(res => {
      const price = res?.product?.priceString;
      return typeof price === 'string' && price.trim() ? { price } : null;
    })
    .catch(() => null)
    .finally(() => { productReq = null; });
  return productReq;
}

// Android only: on iOS the plugin itself finishes every transaction, late ones included.
export async function finishLeftovers() {
  if (!isAndroid()) return;
  try {
    const res = await billing(NP => NP.getPurchases({ productType: 'inapp' }));
    const purchases = Array.isArray(res?.purchases) ? res.purchases : [];
    for (const p of purchases) {
      if (p?.productIdentifier !== PRODUCT_ID) continue;
      if (p.purchaseState !== '1') continue;   // leave PENDING and other states alone
      if (!p.purchaseToken) continue;
      try {
        await billing(NP => NP.consumePurchase({ purchaseToken: p.purchaseToken }));
      } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
}

const purchaseOnce = () => billing(NP => NP.purchaseProduct({
  productIdentifier: PRODUCT_ID,
  productType: 'inapp',
  quantity: 1,
  isConsumable: true,
}));

export async function buy() {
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
      await purchaseOnce();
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
