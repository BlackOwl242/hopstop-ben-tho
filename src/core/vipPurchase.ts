import { PlayerMetaProgress } from './types';

export const VIP_BAY_COIN_PRICE = 100_000;

/** Return null when a purchase cannot be made; never charge twice. */
export function purchaseVipBayWithCoins(meta: PlayerMetaProgress): PlayerMetaProgress | null {
  if (meta.vipBayUnlocked || !Number.isSafeInteger(meta.coins) || meta.coins < VIP_BAY_COIN_PRICE) return null;
  return { ...meta, coins: meta.coins - VIP_BAY_COIN_PRICE, vipBayUnlocked: true };
}
