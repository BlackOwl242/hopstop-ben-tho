import { describe, expect, it } from 'vitest';
import { VIP_BAY_COIN_PRICE, purchaseVipBayWithCoins } from '../src/core/vipPurchase';
import { PlayerMetaProgress } from '../src/core/types';

const metaWith = (coins: number, vipBayUnlocked = false) => ({ coins, vipBayUnlocked } as PlayerMetaProgress);

describe('permanent VIP bay purchase with coins', () => {
  it('charges exactly once and grants the unlock', () => {
    const before = metaWith(VIP_BAY_COIN_PRICE + 50);
    const after = purchaseVipBayWithCoins(before);
    expect(after?.coins).toBe(50);
    expect(after?.vipBayUnlocked).toBe(true);
    expect(before.vipBayUnlocked).toBe(false);
    expect(purchaseVipBayWithCoins(after!)).toBeNull();
  });
  it('rejects insufficient and invalid balances', () => {
    expect(purchaseVipBayWithCoins(metaWith(VIP_BAY_COIN_PRICE - 1))).toBeNull();
    expect(purchaseVipBayWithCoins(metaWith(Number.NaN))).toBeNull();
    expect(purchaseVipBayWithCoins(metaWith(Infinity))).toBeNull();
  });
});
