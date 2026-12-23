import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const billing = vi.hoisted(() => ({
  getCached: vi.fn(), restore: vi.fn(), getOffer: vi.fn(), purchase: vi.fn(), addListener: vi.fn()
}));
const platform = vi.hoisted(() => ({ current: 'android' }));
vi.mock('@capacitor/core', () => ({ registerPlugin: () => billing }));
vi.mock('../src/services/nativeBridge', () => ({ getNativePlatform: () => platform.current }));

describe('Play Billing fallback', () => {
  beforeEach(() => { vi.resetAllMocks(); platform.current = 'android'; });
  afterEach(() => vi.useRealTimers());

  it('preserves a previously verified entitlement if Play is unavailable', async () => {
    billing.restore.mockRejectedValue(new Error('offline'));
    const { noAdsBilling } = await import('../src/services/noAdsBilling');
    expect(await noAdsBilling.restore(true)).toMatchObject({ owned: true, state: 'billing_unavailable' });
    expect(await noAdsBilling.restore(false)).toMatchObject({ owned: false, state: 'billing_unavailable' });
  });

  it('does not hang startup when Play does not answer', async () => {
    vi.useFakeTimers();
    billing.restore.mockReturnValue(new Promise(() => {}));
    const { noAdsBilling } = await import('../src/services/noAdsBilling');
    const result = noAdsBilling.restore(true);
    await vi.advanceTimersByTimeAsync(8000);
    expect(await result).toMatchObject({ owned: true, state: 'billing_unavailable' });
  });

  it('does not call Play Billing on the web', async () => {
    platform.current = 'web';
    const { noAdsBilling } = await import('../src/services/noAdsBilling');
    expect((await noAdsBilling.purchase()).owned).toBe(false);
    expect(billing.purchase).not.toHaveBeenCalled();
  });
});
