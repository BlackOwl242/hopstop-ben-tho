import { BunnyColor, CartClass, PlayerMetaProgress } from './types';

export type BunnyEvolutionTier = 0 | 1 | 2 | 3;

export const SANCTUARY_ZONE_BY_COLOR: Record<BunnyColor, string> = {
  red: 'berry_patch',
  blue: 'dutch_pond',
  yellow: 'daisy_hill',
  green: 'clover_tea',
  purple: 'angora_bakery',
  orange: 'harvest_barn'
};

export const COLOR_BY_SANCTUARY_ZONE: Record<string, BunnyColor> = {
  berry_patch: 'red',
  dutch_pond: 'blue',
  daisy_hill: 'yellow',
  clover_tea: 'green',
  angora_bakery: 'purple',
  harvest_barn: 'orange'
};

export function getBunnyEvolutionTier(
  sanctuaryZones: Record<string, number> | undefined,
  color: BunnyColor
): BunnyEvolutionTier {
  const zoneId = SANCTUARY_ZONE_BY_COLOR[color];
  const raw = sanctuaryZones?.[zoneId] ?? 0;
  return Math.max(0, Math.min(3, Math.floor(raw))) as BunnyEvolutionTier;
}

export function getBunnyEvolutionPerks(tier: BunnyEvolutionTier): {
  viStage: string;
  enStage: string;
  viVisual: string;
  enVisual: string;
  hopSpeedMult: number;
  bonusCoinsPerWin: number;
} {
  if (tier >= 3) {
    return {
      viStage: 'Cấp 3 • Thỏ Hoàng Gia',
      enStage: 'Lv 3 • Royal Bunny',
      viVisual: 'Vương miện vàng đính ngọc & áo choàng nhung 3D',
      enVisual: '3D Jeweled Golden Crown & Velvet Royal Cape',
      hopSpeedMult: 1.38,
      bonusCoinsPerWin: 10
    };
  }
  if (tier === 2) {
    return {
      viStage: 'Cấp 2 • Thỏ Hoa Xuân',
      enStage: 'Lv 2 • Blossom Bunny',
      viVisual: 'Vòng hoa hồng 3D đội đầu & chuông cổ vàng',
      enVisual: '3D Blooming Flower Garland & Golden Bell',
      hopSpeedMult: 1.24,
      bonusCoinsPerWin: 5
    };
  }
  if (tier === 1) {
    return {
      viStage: 'Cấp 1 • Thỏ Khăn Chuông',
      enStage: 'Lv 1 • Ribbon Bunny',
      viVisual: 'Khăn lụa nơ cổ 3D & chuông vàng óng',
      enVisual: '3D Satin Ribbon Collar & Golden Bell',
      hopSpeedMult: 1.12,
      bonusCoinsPerWin: 2
    };
  }
  return {
    viStage: 'Cấp 0 • Cơ bản',
    enStage: 'Lv 0 • Natural',
    viVisual: 'Nâng cấp để mở khóa phụ kiện 3D & tăng tốc đón',
    enVisual: 'Upgrade to unlock 3D evolution gear & faster hops',
    hopSpeedMult: 1.0,
    bonusCoinsPerWin: 0
  };
}

export function getCartStarPerks(star: 1 | 2 | 3): {
  viStage: string;
  enStage: string;
  viVisual: string;
  enVisual: string;
  driveSpeedMult: number;
  coinBonusPct: number;
} {
  if (star >= 3) {
    return {
      viStage: '★3 • Hoàng Gia Đỉnh Cao',
      enStage: '★3 • Royal Crown Edition',
      viVisual: 'Vương miện mũi xe, cánh gió sau, hành lý da & mâm vàng 3D',
      enVisual: '3D Gold Hood Crown, Rear Wing, Roof Trunk & Gold Rims',
      driveSpeedMult: 1.30,
      coinBonusPct: 35
    };
  }
  if (star === 2) {
    return {
      viStage: '★2 • Thể Thao Cao Cấp',
      enStage: '★2 • Deluxe Sport',
      viVisual: 'Sọc đua ánh vàng, giá nóc, ống xả kép & đèn sương mù 3D',
      enVisual: '3D Gold Racing Stripes, Roof Rails, Dual Exhausts & Fog Lights',
      driveSpeedMult: 1.15,
      coinBonusPct: 15
    };
  }
  return {
    viStage: '★1 • Tiêu chuẩn',
    enStage: '★1 • Classic',
    viVisual: 'Nâng cấp để đổi ngoại hình 3D, tăng tốc & thêm Xu',
    enVisual: 'Upgrade to evolve 3D model, boost speed & bonus coins',
    driveSpeedMult: 1.0,
    coinBonusPct: 0
  };
}

/** Computes total victory bonus coins granted by upgraded cars & bunny sanctuary tiers! */
export function computeUpgradeVictoryCoinBonus(
  meta: Pick<PlayerMetaProgress, 'cartStars' | 'sanctuaryZones'>,
  usedCartClasses: CartClass[]
): number {
  let sanctuaryBonus = 0;
  for (const col of Object.keys(SANCTUARY_ZONE_BY_COLOR) as BunnyColor[]) {
    const tier = getBunnyEvolutionTier(meta.sanctuaryZones, col);
    sanctuaryBonus += getBunnyEvolutionPerks(tier).bonusCoinsPerWin;
  }
  let avgCartPct = 0;
  if (usedCartClasses.length > 0) {
    for (const cls of usedCartClasses) {
      const s = meta.cartStars?.[cls] ?? 1;
      avgCartPct += getCartStarPerks(s).coinBonusPct;
    }
    avgCartPct /= usedCartClasses.length;
  }
  const cartFlatBonus = Math.round(avgCartPct * 0.45);
  return sanctuaryBonus + cartFlatBonus;
}
