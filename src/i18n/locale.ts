import { BunnyColor, FormationKind } from '../core/types';
import { SeasonId } from '../themes/WorldThemeRegistry';

export type AppLanguage = 'en' | 'vi';

const LANG_STORAGE_KEY = 'hopstop_lang_v1';

export function detectInitialLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'vi') return saved;
  } catch {
    // Ignore storage errors
  }
  const navLang = (typeof navigator !== 'undefined' ? navigator.language : 'en') || 'en';
  return navLang.toLowerCase().startsWith('vi') ? 'vi' : 'en';
}

export function saveLanguage(lang: AppLanguage): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors
  }
}

export function tr(lang: AppLanguage, en: string, vi: string): string {
  return lang === 'vi' ? vi : en;
}

export const SEASON_EN_LABELS: Record<SeasonId, { name: string; shortLabel: string; desc: string }> = {
  spring: {
    name: 'Spring Blossom',
    shortLabel: 'Spring',
    desc: 'Warm morning sunshine & drifting sakura petals'
  },
  summer: {
    name: 'Sunny Meadow',
    shortLabel: 'Summer',
    desc: 'Golden midday skies & gentle fireflies'
  },
  rain: {
    name: 'Cozy Rain',
    shortLabel: 'Rainy',
    desc: 'Soft afternoon drizzle & shimmering puddles'
  },
  autumn: {
    name: 'Amber Autumn',
    shortLabel: 'Autumn',
    desc: 'Crisp sunset breeze & falling maple leaves'
  },
  winter: {
    name: 'Snowy Village',
    shortLabel: 'Winter',
    desc: 'Powder snow flurries & cozy lantern glow'
  }
};

export const WORLD_EN_TITLES: readonly string[] = [
  'Meadow Plaza',
  'Sakura Station',
  'Harbor Market',
  'Lavender Terrace',
  'Lantern Courtyard',
  'Maple Overpass',
  'Starlight Summit'
];

export function getWorldTitle(lang: AppLanguage, levelNumber: number, viTitle: string): string {
  if (lang === 'vi') return viTitle.replace(/^Tầng \d+:\s*/, '');
  const idx = Math.floor((Math.max(1, levelNumber) - 1) / 5) % WORLD_EN_TITLES.length;
  return WORLD_EN_TITLES[idx];
}

export const FORMATION_EN_NAMES: Record<FormationKind, string> = {
  nautilus_spiral: '360° Nautilus Spiral',
  herringbone_45: '±45° Herringbone Weave',
  leaf_wave_frame: 'Curved Leaf Wave',
  amphitheater_ring: 'Amphitheater Arc',
  labyrinth_spiral: 'Winding Labyrinth',
  sunburst_pinwheel: 'Sunburst Pinwheel',
  heart_bouquet: 'Festival Heart Ring',
  butterfly_cross: 'Butterfly Cross'
};

export const BUNNY_COLOR_EN_NAMES: Record<BunnyColor, string> = {
  red: 'Strawberry Lop',
  blue: 'Blue Dutch',
  yellow: 'Golden Lionhead',
  green: 'Clover Sprout',
  purple: 'Lavender Angora',
  orange: 'Harvest Spot'
};

export function getDailyTreatTitle(lang: AppLanguage, day: number, fallbackVi: string): string {
  if (lang === 'vi') return fallbackVi;
  switch (day) {
    case 1:
      return '+60 Carrot Coins';
    case 2:
      return '+1 Queue Horn';
    case 3:
      return '+100 Carrot Coins';
    case 4:
      return '+1 Color Shuffle';
    case 5:
      return '+1 VIP Balloon';
    case 6:
      return '+1 Magnet + Full Hearts';
    case 7:
      return 'Grand Feast Chest';
    default:
      return fallbackVi;
  }
}

export function getWinStreakCopy(
  lang: AppLanguage,
  tier: 0 | 1 | 2 | 3,
  fallbackViLabel: string,
  fallbackViDesc: string
): { label: string; perkDesc: string } {
  if (lang === 'vi') return { label: fallbackViLabel, perkDesc: fallbackViDesc };
  switch (tier) {
    case 3:
      return {
        label: 'Max Win Streak x3+',
        perkDesc: '+30% bonus coins & smoother opening waves'
      };
    case 2:
      return {
        label: 'Hot Streak x2',
        perkDesc: '+20% bonus coins on victory'
      };
    case 1:
      return {
        label: 'Warm Streak x1',
        perkDesc: '+10% bonus coins — win 2 more for Max Streak'
      };
    default:
      return {
        label: 'Start a Win Streak',
        perkDesc: 'Win levels in a row to earn up to +30% bonus coins'
      };
  }
}

export const RABBIT_SPECIES_EN: Record<string, { featureTag: string; desc: string }> = {
  holland_lop: {
    featureTag: 'Double Spoon Lop Ears',
    desc: 'Chubby mochi cheeks, soft spoon-shaped lop ears, and a sweet red strawberry.'
  },
  lionhead: {
    featureTag: '2-Tier Fluffy Mane',
    desc: 'Plush double-layer lion mane wrapping cheeks and neck with a bright white daisy.'
  },
  angora: {
    featureTag: 'Cloud Fur + Ear Tassels',
    desc: 'Cotton-candy fluff across cheeks and chest topped with adorable ear tassels.'
  },
  lion_lop: {
    featureTag: 'Lion Mane + Lop Ears',
    desc: 'A cozy hybrid sporting both a fluffy mane, soft lop ears, and a golden bell.'
  },
  fuzzy_lop: {
    featureTag: 'Fuzzy Lop + Ear Bow',
    desc: 'Wide fuzzy lop ears accented with pom-pom tips and a cute pastel ear bow.'
  },
  half_lop: {
    featureTag: '1 Lop • 1 Perky Ear',
    desc: 'One ear floppy and one playfully perked up, crowned with a fresh green sprout.'
  },
  dutch: {
    featureTag: 'Classic V-Blaze',
    desc: 'Crisp white V-blaze down the nose, matching collar markings, and a sailor scarf.'
  },
  netherland_dwarf: {
    featureTag: 'Tiny Upright Ears',
    desc: 'The tiniest round-headed bunny with petite upright ears and a lucky clover.'
  },
  papillon_spot: {
    featureTag: 'Eye Rings & Back Spots',
    desc: 'Panda eye rings paired with classic spotted flanks and a sunny straw hat.'
  }
};

export const CART_CLASS_EN: Record<string, { name: string; seatsLabel: string; roleDesc: string }> = {
  scooter: {
    name: 'Mini Roadster',
    seatsLabel: '2 Seats',
    roleDesc: 'Ultra-compact open-top 2-seater built for squeezing out of tight jams'
  },
  stroller: {
    name: 'Cozy Coupe',
    seatsLabel: '4 Seats',
    roleDesc: 'Rounded cream-pastel mini car that weaves easily through the plaza'
  },
  pickup: {
    name: 'Farm Pickup Truck',
    seatsLabel: '4 Pickup',
    roleDesc: 'Classic open-bed timber-rail pickup truck carrying bunnies in the rear bed'
  },
  trolley: {
    name: 'Sunroof Van',
    seatsLabel: '6 Seats',
    roleDesc: 'Spacious skylight van built to pick up a full matching bunny flock'
  },
  convertible: {
    name: 'Stretch Roadster Limo',
    seatsLabel: '8 Limo',
    roleDesc: 'Low-slung open-top vintage convertible limousine with swept tailfins'
  },
  wagon: {
    name: 'Village Tour Bus',
    seatsLabel: '10 Seats',
    roleDesc: 'Long-haul panoramic tour bus that clears crowded levels briskly'
  },
  double_decker: {
    name: 'Sightseeing Double-Decker',
    seatsLabel: '12 Double',
    roleDesc: 'Grand 2-story open-top parade bus with upper-deck promenade rails'
  },
  articulated_bus: {
    name: 'Articulated Bendy Bus',
    seatsLabel: '16 Bendy',
    roleDesc: '3-axle twin-coach articulated city bus joined by a flexible bellows joint'
  },
  mega_coach: {
    name: 'Grand Mega Liner',
    seatsLabel: '24 Mega',
    roleDesc: 'Massive 3-axle 2-story touring liner built for huge bunny crowds'
  },
  mega_train: {
    name: 'Colossal Parade Train',
    seatsLabel: '40 Titan',
    roleDesc: 'Epic 4-axle 2-story locomotive parade land-train carrying 40 bunnies at once!'
  },
  giant_carrier: {
    name: 'Giant Bunny Royal Chariot',
    seatsLabel: '1 Giant',
    roleDesc: 'Exclusive 3-axle royal throne flatbed built solely to carry a matching-color Giant Bunny!'
  },
  twin_color: {
    name: 'Twin-Color Shuttle',
    seatsLabel: '3+3 Dual',
    roleDesc: 'Dual-cabin shuttle that boards two bunny colors in any order'
  },
  rainbow: {
    name: 'Rainbow VIP Car',
    seatsLabel: '4 Wildcard',
    roleDesc: 'Candy rainbow car that boards any waiting bunny at the front gate'
  }
};

export function localizeSimMessage(lang: AppLanguage, msg: string): string {
  if (lang === 'vi' || !msg) return msg;
  if (msg.includes('Vương Miện Liên Thắng')) {
    const m = msg.match(/x(\d+)/i);
    return `Win Streak x${m ? m[1] : '3'}: Revealed a mystery car & thawed 1 ice!`;
  }
  if (msg.includes('Thỏ Khổng Lồ đã lên Xe Ngai')) {
    return 'Giant Bunny boarded its Royal Chariot! +35 Bonus Coins!';
  }
  if (msg.includes('Chưa có xe nào vừa gọi')) return 'No dispatched car to undo yet!';
  if (msg.includes('Đã điều xe')) {
    const capM = msg.match(/\((\d+)/);
    const bayM = msg.match(/#(\d+)/);
    return `Dispatched ${capM ? `${capM[1]}-seat ` : ''}car to Bay #${bayM ? bayM[1] : '1'}!`;
  }
  if (msg.includes(' xe · ') && msg.includes(' thỏ')) {
    const m = msg.match(/(\d+)\s*xe\s*·\s*(\d+)\s*thỏ/);
    return m ? `${m[1]} cars · ${m[2]} bunnies ready!` : 'Board ready!';
  }
  if (msg.includes('Khinh Khí Cầu VIP')) return 'VIP Balloon lifted the car straight to the VIP Bay!';
  if (msg.includes('xoay đồng loạt') && msg.includes('ra bến')) {
    const m = msg.match(/(\d+)/);
    return `Car departed & rotated ${m ? m[1] : ''} linked cars by +90°!`;
  }
  if (msg.includes('xoay đồng loạt')) {
    const m = msg.match(/(\d+)/);
    return `Rotated ${m ? m[1] : ''} linked turntable cars by +90°!`;
  }
  if (msg.includes('kẹt băng')) {
    const m = msg.match(/(\d+)/);
    return `Frozen in ice — clear ${m ? m[1] : 'more'} departing cars to thaw!`;
  }
  if (msg.includes('Dây leo quấn')) return 'Locked by vines! Dispatch the Golden Key car first.';
  if (msg.includes('Thanh chắn đang hạ')) return 'Gate is down — make 1 more move to raise it.';
  if (msg.includes('Vướng xe phía trước')) return 'Blocked ahead! Clear the vehicle in front first.';
  if (msg.includes('Kín cả 4 ô đón')) return 'All boarding bays are full! Wait for a car or unlock a + bay.';
  if (msg.includes('Xe Khẩn Cấp') && msg.includes('ưu tiên')) return 'Emergency Car dispatched! Priority boarding underway!';
  if (msg.includes('hết lượt chờ')) return 'Emergency car timer expired! Rescue siren cars first.';
  if (msg.includes('Chìa Khóa Cà Rốt Vàng')) return 'Golden Carrot Key unlocked the vine-locked car!';
  if (msg.includes('Nam Châm Cà Rốt')) return 'Carrot Magnet filled the car and sent it off!';
  if (msg.includes('Arrange:')) return 'Queue Sort called matching bunnies straight to the gate!';
  if (msg.includes('Jumble:')) return 'Color Shuffle remixed plaza cars cleanly!';
  if (msg.includes('Hoàn Tác')) return 'You can only Undo a car before any bunny boards it!';
  if (msg.includes('quay lại vị trí ban đầu')) return 'Undid the last car back to its plaza spot!';
  if (msg.includes('Ô Đón Phụ')) return 'Unlocked an extra boarding bay!';
  if (msg.includes('cứu nguy')) return 'Revived! Cleared bay space and called matching bunnies!';
  if (msg.includes('Giải cứu xe khẩn cấp thành công')) return 'Emergency rescue complete! +45 Bonus Coins!';
  if (msg.includes('Trong chuồng chưa có')) return 'No matching bunnies at the front yet — clear another color first!';
  if (msg.includes('Kẹt kín cả bến')) return 'All bays jammed with no matching bunnies left!';
  if (msg.includes('Xong Màn')) return 'Level cleared! Every bunny is safely on board!';
  if (msg.includes('Góc Giải Đố Rõ Sân')) return 'Clear Puzzle View (55°)';
  if (msg.includes('Toàn Cảnh Làng Thỏ')) return 'Scenic Bunny Village Panorama (35°)';
  if (msg.includes('Góc Nhìn Trên Cao')) return 'Top-Down Tactical View (66°)';
  return msg;
}

