import { registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { getNativePlatform } from './nativeBridge';

export type BillingState = 'owned' | 'pending' | 'not_owned' | 'available' | 'cancelled' | 'billing_not_configured' | 'billing_unavailable' | 'product_unavailable' | 'verification_failed' | 'acknowledgement_failed' | 'cached';
export interface BillingStatus { owned: boolean; pending: boolean; configured: boolean; state: BillingState; price?: string }
interface NoAdsBillingPlugin {
  getCached(): Promise<BillingStatus>;
  restore(): Promise<BillingStatus>;
  getOffer(): Promise<BillingStatus>;
  purchase(): Promise<BillingStatus>;
  addListener(event: 'purchaseChanged', listener: (status: BillingStatus) => void): Promise<PluginListenerHandle>;
}
const nativeBilling = registerPlugin<NoAdsBillingPlugin>('NoAdsBilling');
const unavailable = (): BillingStatus => ({ owned: false, pending: false, configured: false, state: 'billing_unavailable' });

// Do not block game startup indefinitely if Play services are unavailable.
async function bounded<T>(request: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([request, new Promise<T>(resolve => { timer = setTimeout(() => resolve(fallback), 8000); })]);
  } catch { return fallback; } finally { if (timer) clearTimeout(timer); }
}

export const noAdsBilling = {
  getCached: (): Promise<BillingStatus> => getNativePlatform() === 'android' ? bounded(nativeBilling.getCached(), unavailable()) : Promise.resolve(unavailable()),
  restore: (knownOwned = false): Promise<BillingStatus> => getNativePlatform() === 'android' ? bounded(nativeBilling.restore(), { ...unavailable(), owned: knownOwned }) : Promise.resolve(unavailable()),
  getOffer: (): Promise<BillingStatus> => getNativePlatform() === 'android' ? bounded(nativeBilling.getOffer(), unavailable()) : Promise.resolve(unavailable()),
  // A purchase flow can take as long as the user needs; do not time it out.
  purchase: async (): Promise<BillingStatus> => {
    if (getNativePlatform() !== 'android') return unavailable();
    try { return await nativeBilling.purchase(); } catch { return unavailable(); }
  },
  subscribe: async (listener: (status: BillingStatus) => void): Promise<PluginListenerHandle | null> => {
    if (getNativePlatform() !== 'android') return null;
    try { return await nativeBilling.addListener('purchaseChanged', listener); } catch { return null; }
  }
};
