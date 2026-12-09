import { BunnyColor, CartClass } from '../core/types';

export type RabbitSpeciesId =
  | 'holland_lop'
  | 'lionhead'
  | 'angora'
  | 'lion_lop'
  | 'fuzzy_lop'
  | 'half_lop'
  | 'dutch'
  | 'netherland_dwarf'
  | 'papillon_spot';

export interface RabbitSpeciesSpec {
  id: RabbitSpeciesId;
  viName: string;
  enName: string;
  featureTag: string;
  viDesc: string;
  badgeEmoji: string;
  signatureColor: BunnyColor;
  isLopFamily: boolean;
}

export const ALL_RABBIT_SPECIES_IDS: RabbitSpeciesId[] = [
  'holland_lop',
  'lionhead',
  'angora',
  'lion_lop',
  'fuzzy_lop',
  'half_lop',
  'dutch',
  'netherland_dwarf',
  'papillon_spot'
];

export const RABBIT_SPECIES_CATALOG: Record<RabbitSpeciesId, RabbitSpeciesSpec> = {
  holland_lop: {
    id: 'holland_lop',
    viName: 'Thỏ Tai Cụp Hà Lan',
    enName: 'Holland Lop',
    featureTag: 'Tai Cụp Muỗng Đôi',
    viDesc: 'Má bánh bao phúng phính, đôi tai cụp hình muỗng rủ mềm hai bên má và quả dâu tây đỏ.',
    badgeEmoji: '🍓',
    signatureColor: 'red',
    isLopFamily: true
  },
  lionhead: {
    id: 'lionhead',
    viName: 'Thỏ Sư Tử Bờm Xù',
    enName: 'Lionhead',
    featureTag: 'Bờm Sư Tử 2 Tầng',
    viDesc: 'Bờm lông xù dày bao trọn quanh cổ & hai bên gò má kèm chỏm bờm trán và hoa cúc trắng.',
    badgeEmoji: '🦁',
    signatureColor: 'yellow',
    isLopFamily: false
  },
  angora: {
    id: 'angora',
    viName: 'Thỏ Bông Xù Angora',
    enName: 'English Angora',
    featureTag: 'Bông Mây + Tua Đỉnh Tai',
    viDesc: 'Lông bông xù tròn như kẹo gòn ở má, trán, ngực kèm 2 chùm bông tua rua đính trên chóp tai.',
    badgeEmoji: '☁️',
    signatureColor: 'purple',
    isLopFamily: false
  },
  lion_lop: {
    id: 'lion_lop',
    viName: 'Thỏ Sư Tử Tai Cụp',
    enName: 'Mini Lion-Lop',
    featureTag: 'Bờm Sư Tử + Tai Cụp',
    viDesc: 'Giống lai siêu đáng yêu mang cả bờm lông sư tử bồng bềnh lẫn đôi tai cụp tròn và chuông vàng.',
    badgeEmoji: '🔔',
    signatureColor: 'orange',
    isLopFamily: true
  },
  fuzzy_lop: {
    id: 'fuzzy_lop',
    viName: 'Thỏ Tai Cụp Lông Xù',
    enName: 'Cashmere Fuzzy Lop',
    featureTag: 'Tai Cụp Bông + Nơ Tai',
    viDesc: 'Tai cụp bản rộng đính bông tròn ở chóp tai, hai má xù mềm và chiếc nơ kẹp điệu đà trên tai.',
    badgeEmoji: '🎀',
    signatureColor: 'red',
    isLopFamily: true
  },
  half_lop: {
    id: 'half_lop',
    viName: 'Thỏ Chong Chóng Tai Lệch',
    enName: 'Helicopter Half-Lop',
    featureTag: '1 Tai Cụp • 1 Tai Vểnh',
    viDesc: 'Một bên tai cụp ôm má, một bên tai vểnh nghiêng tinh nghịch cùng mầm cây xanh trên đỉnh đầu.',
    badgeEmoji: '🌱',
    signatureColor: 'green',
    isLopFamily: true
  },
  dutch: {
    id: 'dutch',
    viName: 'Thỏ Khoang Hà Lan',
    enName: 'Dutch Rabbit',
    featureTag: 'Khoang Trắng Chữ V',
    viDesc: 'Mảng lông trắng chữ V ngược chính giữa sống mũi, khoang vai trắng tinh khôi và khăn cổ thủy thủ.',
    badgeEmoji: '🧣',
    signatureColor: 'blue',
    isLopFamily: false
  },
  netherland_dwarf: {
    id: 'netherland_dwarf',
    viName: 'Thỏ Lùn Mochi',
    enName: 'Netherland Dwarf',
    featureTag: 'Tai Nhí Siêu Lùn',
    viDesc: 'Loài thỏ nhỏ nhất thế giới với chiếc đầu tròn xoe và đôi tai ngắn tí hon dựng sát nhau kèm cỏ 3 lá.',
    badgeEmoji: '🍀',
    signatureColor: 'green',
    isLopFamily: false
  },
  papillon_spot: {
    id: 'papillon_spot',
    viName: 'Thỏ Đốm Bướm Mắt Kính',
    enName: 'Papillon / Hotot',
    featureTag: 'Mắt Kính & Đốm Lưng',
    viDesc: 'Viền mắt kính Panda kết hợp các đốm tròn dọc hông lưng đặc trưng và chiếc nón rơm mùa hè.',
    badgeEmoji: '👒',
    signatureColor: 'orange',
    isLopFamily: false
  }
};

export interface BunnyBreedSpec {
  color: BunnyColor;
  viName: string;
  symbol: string; // Colorblind-friendly badge symbol
  hex: string;
  coatHex: string; // Pastel-rich fur tint hex used on 3D RGBA coatMask shader!
  lightHex: string;
  darkHex: string;
  earStyle: 'lop' | 'upright' | 'lionhead' | 'clover' | 'angora' | 'perky';
}

export const BUNNY_BREEDS: Record<BunnyColor, BunnyBreedSpec> = {
  red: {
    color: 'red',
    viName: 'Thỏ Dâu Tai Cụp',
    symbol: '🍓',
    hex: '#FF4F7B',
    coatHex: '#FF4775',
    lightHex: '#FF85A6',
    darkHex: '#D42654',
    earStyle: 'lop'
  },
  blue: {
    color: 'blue',
    viName: 'Thỏ Khoang Hà Lan',
    symbol: '💧',
    hex: '#33A0FF',
    coatHex: '#2B9BFF',
    lightHex: '#73C4FF',
    darkHex: '#1570CC',
    earStyle: 'upright'
  },
  yellow: {
    color: 'yellow',
    viName: 'Thỏ Sư Tử Bờm Vàng',
    symbol: '🌼',
    hex: '#FFD426',
    coatHex: '#FFCE1A',
    lightHex: '#FFE970',
    darkHex: '#DBA000',
    earStyle: 'lionhead'
  },
  green: {
    color: 'green',
    viName: 'Thỏ Lùn Mầm Trà',
    symbol: '🍀',
    hex: '#22D686',
    coatHex: '#1CCF7E',
    lightHex: '#63EBAE',
    darkHex: '#0E9A5C',
    earStyle: 'clover'
  },
  purple: {
    color: 'purple',
    viName: 'Thỏ Bông Xù Angora',
    symbol: '🎀',
    hex: '#A566FF',
    coatHex: '#9E5EFF',
    lightHex: '#C9A3FF',
    darkHex: '#6F34D9',
    earStyle: 'angora'
  },
  orange: {
    color: 'orange',
    viName: 'Thỏ Đốm Bướm Mật Cam',
    symbol: '🥕',
    hex: '#FF832B',
    coatHex: '#FF7A1F',
    lightHex: '#FFB06B',
    darkHex: '#D95606',
    earStyle: 'perky'
  }
};

export const ALL_BUNNY_COLORS: BunnyColor[] = ['red', 'blue', 'yellow', 'green', 'purple', 'orange'];

export interface WorldThemeConfig {
  tierIndex: number; // 0..6
  id: string;
  minLevel: number;
  maxLevelLabel: string;
  viTitle: string;
  viSubtitle: string;
  costumeName: string;
  // Cohesive Pastel-Warm Cozy Tactile Toy 3D Palette (NEVER dark/jarring!)
  parkGrassHex: string;
  walkwayHex: string;
  walkwayTrimHex: string;
  bayRoadHex: string;
  plazaHex: string;
  plazaMedallionHex: string;
  trimAccentHex: string;
  ambientParticleHex: string;
  // Distinct 3D Biome Visual Identity (Terrain, Water, Sky, Foliage, Architecture!)
  biomeGroundHex: string;
  biomeGroundBrightHex: string;
  biomeHillHex: string;
  biomeWaterDeepHex: string;
  biomeWaterShallowHex: string;
  biomeSkyTopHex: string;
  biomeSkyMidHex: string;
  biomeFoliageTints: [string, string, string];
  biomePineTopHex: string;
  biomePineBotHex: string;
  biomeFenceTopHex: string;
  biomeFenceBotHex: string;
  biomeStallPrimaryHex: string;
  biomeStallSecondaryHex: string;
  biomeBuildingTintHex: string;
  useMeadowCloverTex: boolean;
  wheelStyle: 'wood' | 'cookie' | 'gold_wood' | 'hibiscus' | 'led_plush' | 'royal_gold' | 'star_hover';
  ornamentKind: 'meadow' | 'bakery' | 'sakura' | 'tropical' | 'carnival' | 'royal' | 'galaxy';
  cartTierNames: Record<CartClass, string>;
}

export const WORLD_THEMES: WorldThemeConfig[] = [
  {
    tierIndex: 0,
    id: 'meadow',
    minLevel: 1,
    maxLevelLabel: 'Lv 1 – 5',
    viTitle: 'Tầng 1: Nông Trại Nắng Sớm',
    viSubtitle: 'Đồng cỏ cà rốt, nhà gỗ & giỏ mây picnic mộc mạc',
    costumeName: 'Thỏ Nón Rơm Đồng Nội',
    parkGrassHex: '#CBEBA8',
    walkwayHex: '#FCEEC3',
    walkwayTrimHex: '#E3A96B',
    bayRoadHex: '#F4DF9F',
    plazaHex: '#FFF6D8',
    plazaMedallionHex: '#F5E2AE',
    trimAccentHex: '#FF8FA9',
    ambientParticleHex: '#FFF8B8',
    biomeGroundHex: '#BFE8A0',
    biomeGroundBrightHex: '#D9F4BC',
    biomeHillHex: '#92CE74',
    biomeWaterDeepHex: '#62C4EA',
    biomeWaterShallowHex: '#A6ECFA',
    biomeSkyTopHex: '#8AD0FA',
    biomeSkyMidHex: '#D8F1FF',
    biomeFoliageTints: ['#A5E68B', '#8FD97A', '#FFC2D4'],
    biomePineTopHex: '#8EDB85',
    biomePineBotHex: '#5CA860',
    biomeFenceTopHex: '#FFF9ED',
    biomeFenceBotHex: '#E0C7A2',
    biomeStallPrimaryHex: '#FF8FA9',
    biomeStallSecondaryHex: '#FFD84D',
    biomeBuildingTintHex: '#FFFDF8',
    useMeadowCloverTex: true,
    wheelStyle: 'wood',
    ornamentKind: 'meadow',
    cartTierNames: {
      scooter: 'Scooter Củ Cà Rốt (2 chỗ)',
      stroller: 'Xe Coupe Kem Sữa (4 chỗ)',
      pickup: 'Xe Bán Tải Nông Trại (4 chỗ)',
      trolley: 'Xe Van Cửa Sổ Trời (6 chỗ)',
      convertible: 'Xe Limo Mui Trần Vàng (8 chỗ)',
      wagon: 'Xe Buýt Làng Đèn Lồng (10 chỗ)',
      double_decker: 'Xe Buýt 2 Tầng Tham Quan (12 chỗ)',
      articulated_bus: 'Xe Buýt Nối Toa Khớp Gấp (16 chỗ)',
      mega_coach: 'Siêu Buýt 2 Tầng 3 Trục (24 chỗ)',
      mega_train: 'Siêu Đoàn Xe Thỏ Khổng Lồ (40 chỗ)',
      giant_carrier: 'Xe Ngai Chở Thỏ Khổng Lồ (Đặc biệt)',
      twin_color: 'Xe Kéo Đôi Hai Màu (3+3 chỗ)',
      rainbow: 'Xe Hoa Cầu Vồng VIP (4 chỗ)'
    }
  },
  {
    tierIndex: 1,
    id: 'bakery',
    minLevel: 6,
    maxLevelLabel: 'Lv 6 – 10',
    viTitle: 'Tầng 2: Thị Trấn Bánh Kem',
    viSubtitle: 'Đồi kem dâu hồng, tháp macaron & kẹo gậy ngọt ngào',
    costumeName: 'Thỏ Đầu Bếp Bánh Ngọt',
    parkGrassHex: '#FDE4EC',
    walkwayHex: '#FFF5DE',
    walkwayTrimHex: '#F09BB0',
    bayRoadHex: '#F5DFAD',
    plazaHex: '#FFF7E4',
    plazaMedallionHex: '#FBE2E8',
    trimAccentHex: '#FF8FA9',
    ambientParticleHex: '#FFC2D1',
    biomeGroundHex: '#FBE2EA',
    biomeGroundBrightHex: '#FFF4F7',
    biomeHillHex: '#F2BACB',
    biomeWaterDeepHex: '#F69EB8',
    biomeWaterShallowHex: '#FFD9E6',
    biomeSkyTopHex: '#FFB5CA',
    biomeSkyMidHex: '#FFEAF0',
    biomeFoliageTints: ['#FFB5CB', '#A5F0D4', '#FFE89E'],
    biomePineTopHex: '#FFB5CE',
    biomePineBotHex: '#E07FA0',
    biomeFenceTopHex: '#FFFDF8',
    biomeFenceBotHex: '#EFC3CE',
    biomeStallPrimaryHex: '#FF8FA9',
    biomeStallSecondaryHex: '#7CE4AE',
    biomeBuildingTintHex: '#FFF7F9',
    useMeadowCloverTex: false,
    wheelStyle: 'cookie',
    ornamentKind: 'bakery',
    cartTierNames: {
      scooter: 'Xe Bánh Donut Cốm (2 chỗ)',
      stroller: 'Xe Cupcake Kem Dâu (4 chỗ)',
      pickup: 'Xe Bán Tải Chở Bánh Ngọt (4 chỗ)',
      trolley: 'Xe Van Bánh Cuộn Kem (6 chỗ)',
      convertible: 'Limo Sô-cô-la Mui Trần (8 chỗ)',
      wagon: 'Xe Buýt Macaron Hoàng Gia (10 chỗ)',
      double_decker: 'Lâu Đài Bánh Kem 2 Tầng (12 chỗ)',
      articulated_bus: 'Xe Buýt Nối Toa Kẹo Ngọt (16 chỗ)',
      mega_coach: 'Siêu Xe Bánh Tầng 3 Trục (24 chỗ)',
      mega_train: 'Đoàn Tàu Bánh Kem Khổng Lồ (40 chỗ)',
      giant_carrier: 'Xe Ngai Bánh Kem Khổng Lồ (Đặc biệt)',
      twin_color: 'Xe Đôi Kem Vani – Dâu (3+3 chỗ)',
      rainbow: 'Xe Kẹo Bông Gòn 7 Màu (4 chỗ)'
    }
  },
  {
    tierIndex: 2,
    id: 'sakura',
    minLevel: 11,
    maxLevelLabel: 'Lv 11 – 15',
    viTitle: 'Tầng 3: Làng Sakura Onsen',
    viSubtitle: 'Cổng Torii đỏ son, rừng tre, lồng đèn & suối khoáng ấm',
    costumeName: 'Thỏ Kimono & Quýt Yuzu',
    parkGrassHex: '#F2CED8',
    walkwayHex: '#FFF6F2',
    walkwayTrimHex: '#D84A52',
    bayRoadHex: '#EAD7C2',
    plazaHex: '#FFF6EC',
    plazaMedallionHex: '#F4E3D7',
    trimAccentHex: '#D93B49',
    ambientParticleHex: '#FFAFCC',
    biomeGroundHex: '#B8D49E',
    biomeGroundBrightHex: '#F7D2DF',
    biomeHillHex: '#789E68',
    biomeWaterDeepHex: '#3AA6B9',
    biomeWaterShallowHex: '#A6E8EE',
    biomeSkyTopHex: '#E08DAA',
    biomeSkyMidHex: '#FFD9E3',
    biomeFoliageTints: ['#FF9EB8', '#FFC7DA', '#F76B94'],
    biomePineTopHex: '#FFAAC4',
    biomePineBotHex: '#B8476E',
    biomeFenceTopHex: '#D93B49',
    biomeFenceBotHex: '#8C1D28',
    biomeStallPrimaryHex: '#D93B49',
    biomeStallSecondaryHex: '#F2B749',
    biomeBuildingTintHex: '#FFF2EE',
    useMeadowCloverTex: false,
    wheelStyle: 'gold_wood',
    ornamentKind: 'sakura',
    cartTierNames: {
      scooter: 'Xe Gỗ Suối Khoáng Nhí (2 chỗ)',
      stroller: 'Xe Kéo Lụa Đào Sakura (4 chỗ)',
      pickup: 'Xe Tải Gỗ Chở Quýt Yuzu (4 chỗ)',
      trolley: 'Xe Van Trà Đạo Chiếu Hoa (6 chỗ)',
      convertible: 'Limo Đèn Lồng Mui Trần (8 chỗ)',
      wagon: 'Kiệu Lễ Hội Cá Koi Vàng (10 chỗ)',
      double_decker: 'Lầu Các Hoa Anh Đào 2 Tầng (12 chỗ)',
      articulated_bus: 'Xe Buýt Nối Toa Đỏ Son (16 chỗ)',
      mega_coach: 'Siêu Kiệu Anh Đào 2 Tầng (24 chỗ)',
      mega_train: 'Đoàn Tàu Lễ Hội Sakura (40 chỗ)',
      giant_carrier: 'Kiệu Ngai Thỏ Khổng Lồ Sakura (Đặc biệt)',
      twin_color: 'Kiệu Đôi Đèn Lồng Đỏ (3+3 chỗ)',
      rainbow: 'Cỗ Xe Hồ Ly Ánh Sắc (4 chỗ)'
    }
  },
  {
    tierIndex: 3,
    id: 'tropical',
    minLevel: 16,
    maxLevelLabel: 'Lv 16 – 20',
    viTitle: 'Tầng 4: Vịnh Kem Nhiệt Đới',
    viSubtitle: 'Bãi cát vàng biển xanh, hàng dừa, hồng hạc & ván lướt sóng',
    costumeName: 'Thỏ Kính Râm Trái Tim Aloha',
    parkGrassHex: '#F5DBA4',
    walkwayHex: '#FFFDF4',
    walkwayTrimHex: '#F49D52',
    bayRoadHex: '#F3DDA6',
    plazaHex: '#FFF8E3',
    plazaMedallionHex: '#F7E7C0',
    trimAccentHex: '#FF6B81',
    ambientParticleHex: '#A8F9FF',
    biomeGroundHex: '#F6DCA2',
    biomeGroundBrightHex: '#FFF0C6',
    biomeHillHex: '#E6BA73',
    biomeWaterDeepHex: '#00A8CC',
    biomeWaterShallowHex: '#5CEEFF',
    biomeSkyTopHex: '#1BB5F5',
    biomeSkyMidHex: '#9CEBFF',
    biomeFoliageTints: ['#4CD964', '#7AE582', '#FF85A1'],
    biomePineTopHex: '#3FD16F',
    biomePineBotHex: '#1C8547',
    biomeFenceTopHex: '#F5BA72',
    biomeFenceBotHex: '#C27E38',
    biomeStallPrimaryHex: '#00B4D8',
    biomeStallSecondaryHex: '#FF758F',
    biomeBuildingTintHex: '#FFF8EB',
    useMeadowCloverTex: false,
    wheelStyle: 'hibiscus',
    ornamentKind: 'tropical',
    cartTierNames: {
      scooter: 'Xe Ván Lướt Sóng Nhí (2 chỗ)',
      stroller: 'Xe Vỏ Sò Ngọc Trai (4 chỗ)',
      pickup: 'Xe Bán Tải Bãi Biển Aloha (4 chỗ)',
      trolley: 'Xe Van Hồng Hạc Kính Râm (6 chỗ)',
      convertible: 'Limo Bờ Biển Mui Trần (8 chỗ)',
      wagon: 'Xe Buýt Cá Voi Bông (10 chỗ)',
      double_decker: 'Du Thuyền San Hô 2 Tầng (12 chỗ)',
      articulated_bus: 'Xe Buýt Nối Toa Bờ Biển (16 chỗ)',
      mega_coach: 'Siêu Du Thuyền Đảo Dừa (24 chỗ)',
      mega_train: 'Đoàn Xe Đại Dương Khổng Lồ (40 chỗ)',
      giant_carrier: 'Xe Ngai San Hô Thỏ Khổng Lồ (Đặc biệt)',
      twin_color: 'Ca-nô Đôi Trái Dừa (3+3 chỗ)',
      rainbow: 'Vỏ Sò Cầu Vồng Đại Dương (4 chỗ)'
    }
  },
  {
    tierIndex: 4,
    id: 'carnival',
    minLevel: 21,
    maxLevelLabel: 'Lv 21 – 25',
    viTitle: 'Tầng 5: Công Viên Gấu Bông',
    viSubtitle: 'Rạp xiếc sọc đỏ, vòng đu quay & bóng bay lễ hội rực rỡ',
    costumeName: 'Thỏ Ảo Thuật Gia Mũ Chóp',
    parkGrassHex: '#FDE4CF',
    walkwayHex: '#FFFDF9',
    walkwayTrimHex: '#E08E45',
    bayRoadHex: '#F3DDB4',
    plazaHex: '#FFF5F0',
    plazaMedallionHex: '#F7E3DC',
    trimAccentHex: '#FF8811',
    ambientParticleHex: '#FFE66D',
    biomeGroundHex: '#FBD6B6',
    biomeGroundBrightHex: '#FFF0DF',
    biomeHillHex: '#E59F76',
    biomeWaterDeepHex: '#6EC5FF',
    biomeWaterShallowHex: '#C4ECFF',
    biomeSkyTopHex: '#FF8C69',
    biomeSkyMidHex: '#FFD59E',
    biomeFoliageTints: ['#FF7B9C', '#FFE066', '#6EC5FF'],
    biomePineTopHex: '#FF9E6D',
    biomePineBotHex: '#C4535E',
    biomeFenceTopHex: '#FF6B6B',
    biomeFenceBotHex: '#FFF5E1',
    biomeStallPrimaryHex: '#EF476F',
    biomeStallSecondaryHex: '#FFD166',
    biomeBuildingTintHex: '#FFF3E8',
    useMeadowCloverTex: false,
    wheelStyle: 'led_plush',
    ornamentKind: 'carnival',
    cartTierNames: {
      scooter: 'Giỏ Khinh Khí Cầu Nhí (2 chỗ)',
      stroller: 'Xe Đụng Gấu Bông (4 chỗ)',
      pickup: 'Xe Bán Tải Chở Bóng Bay (4 chỗ)',
      trolley: 'Cỗ Xe Ngựa Gỗ Vòng Quay (6 chỗ)',
      convertible: 'Limo Ảo Thuật Mui Trần (8 chỗ)',
      wagon: 'Xe Rồng Bông Siêu Cấp (10 chỗ)',
      double_decker: 'Sân Khấu Diễu Hành 2 Tầng (12 chỗ)',
      articulated_bus: 'Xe Xiếc Nối Toa Sọc Đỏ (16 chỗ)',
      mega_coach: 'Siêu Xe Diễu Hành 24 Chỗ (24 chỗ)',
      mega_train: 'Đoàn Tàu Lễ Hội Khổng Lồ (40 chỗ)',
      giant_carrier: 'Xe Ngai Rạp Xiếc Thỏ Khổng Lồ (Đặc biệt)',
      twin_color: 'Toa Tàu Xiếc Song Sinh (3+3 chỗ)',
      rainbow: 'Xe Ngựa Kỳ Lân 7 Sắc (4 chỗ)'
    }
  },
  {
    tierIndex: 5,
    id: 'royal',
    minLevel: 26,
    maxLevelLabel: 'Lv 26 – 30',
    viTitle: 'Tầng 6: Cung Điện Mây Pha Lê',
    viSubtitle: 'Đồi oải hương, cột cẩm thạch mạ vàng & tháp pha lê',
    costumeName: 'Thỏ Hoàng Gia Cánh Thiên Thần',
    parkGrassHex: '#E5D4FA',
    walkwayHex: '#FFFCFF',
    walkwayTrimHex: '#E5B43B',
    bayRoadHex: '#E9DCF8',
    plazaHex: '#FBF7FF',
    plazaMedallionHex: '#EEE4FC',
    trimAccentHex: '#E5B43B',
    ambientParticleHex: '#FFF3B0',
    biomeGroundHex: '#DFCCF9',
    biomeGroundBrightHex: '#F3EAFF',
    biomeHillHex: '#B695E6',
    biomeWaterDeepHex: '#7B6EF6',
    biomeWaterShallowHex: '#C6C0FF',
    biomeSkyTopHex: '#8E74EB',
    biomeSkyMidHex: '#E2D4FF',
    biomeFoliageTints: ['#FFFFFF', '#D9B8FF', '#FFE599'],
    biomePineTopHex: '#EDE0FF',
    biomePineBotHex: '#936CD4',
    biomeFenceTopHex: '#FFFDF7',
    biomeFenceBotHex: '#DFB34B',
    biomeStallPrimaryHex: '#9D6BFF',
    biomeStallSecondaryHex: '#FFD166',
    biomeBuildingTintHex: '#F7F0FF',
    useMeadowCloverTex: false,
    wheelStyle: 'royal_gold',
    ornamentKind: 'royal',
    cartTierNames: {
      scooter: 'Xe Nôi Đám Mây Bông (2 chỗ)',
      stroller: 'Cỗ Xe Bí Ngô Pha Lê (4 chỗ)',
      pickup: 'Xe Kiệu Chở Báu Vật Vàng (4 chỗ)',
      trolley: 'Cỗ Xe Bạch Mã Vương Gia (6 chỗ)',
      convertible: 'Limo Hoàng Gia Mui Trần (8 chỗ)',
      wagon: 'Chiến Hạm Thiên Nga Vàng (10 chỗ)',
      double_decker: 'Cung Điện Thiên Nga 2 Tầng (12 chỗ)',
      articulated_bus: 'Xe Hoàng Gia Nối Toa (16 chỗ)',
      mega_coach: 'Siêu Cung Điện Di Động (24 chỗ)',
      mega_train: 'Đoàn Xe Vương Triều 40 Chỗ (40 chỗ)',
      giant_carrier: 'Long Xa Chở Thỏ Khổng Lồ (Đặc biệt)',
      twin_color: 'Song Kiệu Nhật Nguyệt (3+3 chỗ)',
      rainbow: 'Cỗ Xe Pha Lê Cầu Vồng (4 chỗ)'
    }
  },
  {
    tierIndex: 6,
    id: 'galaxy',
    minLevel: 31,
    maxLevelLabel: 'Lv 31 – 35+',
    viTitle: 'Tầng 7: Ngân Hà Kẹo Sao Pastel',
    viSubtitle: 'Hành tinh vành đai lơ lửng, tinh thể phát sáng & sông cực quang',
    costumeName: 'Thỏ Phi Hành Gia Kính Cầu',
    parkGrassHex: '#8C9EE8',
    walkwayHex: '#E8F1FF',
    walkwayTrimHex: '#63D2FF',
    bayRoadHex: '#4E5C8C',
    plazaHex: '#DDE8FF',
    plazaMedallionHex: '#C5D6FC',
    trimAccentHex: '#5CE1E6',
    ambientParticleHex: '#B8E1FF',
    biomeGroundHex: '#7F91DF',
    biomeGroundBrightHex: '#A7B8F5',
    biomeHillHex: '#5664B5',
    biomeWaterDeepHex: '#3B28A8',
    biomeWaterShallowHex: '#67F2F5',
    biomeSkyTopHex: '#2C2B73',
    biomeSkyMidHex: '#7868D6',
    biomeFoliageTints: ['#67F2F5', '#C792FF', '#FF9EE5'],
    biomePineTopHex: '#72F0F5',
    biomePineBotHex: '#5A3EC2',
    biomeFenceTopHex: '#7CEEFF',
    biomeFenceBotHex: '#5A67D8',
    biomeStallPrimaryHex: '#6384E8',
    biomeStallSecondaryHex: '#E07BE0',
    biomeBuildingTintHex: '#DCE5FF',
    useMeadowCloverTex: false,
    wheelStyle: 'star_hover',
    ornamentKind: 'galaxy',
    cartTierNames: {
      scooter: 'Đĩa Bay UFO Tai Thỏ (2 chỗ)',
      stroller: 'Phi Thuyền Kẹo Sao (4 chỗ)',
      pickup: 'Xe Tự Hành Chở Thiên Thạch (4 chỗ)',
      trolley: 'Xe Van Mặt Trăng Bông (6 chỗ)',
      convertible: 'Limo Sao Băng Mui Trần (8 chỗ)',
      wagon: 'Tàu Cao Tốc Ngân Hà (10 chỗ)',
      double_decker: 'Mẫu Hạm Sao Băng 2 Tầng (12 chỗ)',
      articulated_bus: 'Tàu Nối Khoang Cực Quang (16 chỗ)',
      mega_coach: 'Siêu Mẫu Hạm Vũ Trụ (24 chỗ)',
      mega_train: 'Siêu Đoàn Tàu Ngân Hà 40 Chỗ (40 chỗ)',
      giant_carrier: 'Chiến Xa Vũ Trụ Thỏ Khổng Lồ (Đặc biệt)',
      twin_color: 'Tàu Vệ Tinh Kép Ngân Hà (3+3 chỗ)',
      rainbow: 'Đĩa Bay Tinh Vân Đa Sắc (4 chỗ)'
    }
  }
];

export type SeasonId = 'spring' | 'summer' | 'rain' | 'autumn' | 'winter';

export interface SeasonConfig {
  id: SeasonId;
  viName: string;
  shortLabel: string;
  emoji: string;
  viDesc: string;
  badgeBgHex: string;
  badgeTextHex: string;
  // Sky Dome Gradient
  skyTopHex: string;
  skyMidHex: string;
  skyBotHex: string;
  // Scene Lighting & Horizon Fog
  sunHex: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSkyHex: string;
  hemiGroundHex: string;
  hemiIntensity: number;
  fogHex: string;
  // Terrain & Mountain Horizon Palette
  grassMidHex: string;
  grassBrightHex: string;
  grassHillHex: string;
  alpineRidgeHex: string;
  alpineCrestHex: string;
  burrowDomeTopHex: string;
  burrowDomeBotHex: string;
  // Water Shader Palette & Physical Behavior
  waterDeepHex: string;
  waterShallowHex: string;
  waterFoamHex: string;
  waterFlowSpeed: number;
  waterRainRipples: number;
  waterFreeze: number;
  // Environmental Scenery Interaction Physics
  windStrength: number;
  windSpeed: number;
  windLeanX: number;
  snowDroop: number;
  windmillSpeed: number;
  cloudSpeedMult: number;
  cloudTopHex: string;
  cloudBotHex: string;
  surfaceWetness: number;      // 0 = dry matte stone, 1 = wet glossy reflective rain stone + puddles!
  glowIntensity: number;       // Lamps & cottage windows auto-brighten in Rain / Sunset / Winter!
  chimneySmokeInterval: number; // 0 = fireplaces OFF in hot Summer; lower = thicker Winter fireplace smoke!
  chimneyWindVx: number;
  hasLightning: boolean;
  // Foliage & Weather Particles
  roundTreeTints: [string, string, string];
  pineTintHex: string;
  weatherColors: string[];
  weatherKind: 'petals' | 'pollen' | 'rain' | 'leaves' | 'snow';
}

export const ALL_SEASON_IDS: SeasonId[] = ['spring', 'summer', 'rain', 'autumn', 'winter'];

export const SEASON_CONFIGS: Record<SeasonId, SeasonConfig> = {
  spring: {
    id: 'spring',
    viName: 'Xuân Hoa Anh Đào',
    shortLabel: 'Xuân',
    emoji: '🌸',
    viDesc: 'Gió xuân nhẹ, hoa anh đào bay & suối trong êm dịu',
    badgeBgHex: '#FFE0EB',
    badgeTextHex: '#9D224D',
    skyTopHex: '#5EB6E2',
    skyMidHex: '#CCF0B8',
    skyBotHex: '#FFF7E4',
    sunHex: '#FFF8EB',
    sunIntensity: 2.05,
    sunPos: [13, 25, 14],
    hemiSkyHex: '#FFFDF8',
    hemiGroundHex: '#F2DEB4',
    hemiIntensity: 1.24,
    fogHex: '#FFF9EC',
    grassMidHex: '#BDE69C',
    grassBrightHex: '#DAF5BC',
    grassHillHex: '#8EC972',
    alpineRidgeHex: '#88C4AC',
    alpineCrestHex: '#D0F0E0',
    burrowDomeTopHex: '#B6E694',
    burrowDomeBotHex: '#86C26A',
    waterDeepHex: '#2E99C7',
    waterShallowHex: '#6BD6ED',
    waterFoamHex: '#FAFDFF',
    waterFlowSpeed: 1.0,
    waterRainRipples: 0.0,
    waterFreeze: 0.0,
    windStrength: 1.0,
    windSpeed: 1.65,
    windLeanX: 0.03,
    snowDroop: 0.0,
    windmillSpeed: 0.72,
    cloudSpeedMult: 1.0,
    cloudTopHex: '#FFFFFF',
    cloudBotHex: '#EBF3FA',
    surfaceWetness: 0.0,
    glowIntensity: 1.25,
    chimneySmokeInterval: 0.78,
    chimneyWindVx: 0.32,
    hasLightning: false,
    roundTreeTints: ['#FFB5CB', '#FFFFFF', '#FFD2E0'],
    pineTintHex: '#E8FFF0',
    weatherColors: ['#FFB3C6', '#FFC8DD', '#FFF0F5'],
    weatherKind: 'petals'
  },
  summer: {
    id: 'summer',
    viName: 'Hạ Nắng Rực',
    shortLabel: 'Hạ',
    emoji: '☀️',
    viDesc: 'Nắng cao rực rỡ, hoa hướng dương xoay nắng & tắt lò sưởi',
    badgeBgHex: '#FFF3B0',
    badgeTextHex: '#8C5200',
    skyTopHex: '#288FD8',
    skyMidHex: '#8EE0FA',
    skyBotHex: '#FFF6CC',
    sunHex: '#FFF6D4',
    sunIntensity: 2.18,
    sunPos: [10, 29, 12],
    hemiSkyHex: '#FFFDF6',
    hemiGroundHex: '#F4DFAA',
    hemiIntensity: 1.28,
    fogHex: '#FFF9E4',
    grassMidHex: '#B4E290',
    grassBrightHex: '#D6F3AC',
    grassHillHex: '#86C468',
    alpineRidgeHex: '#7ABCA0',
    alpineCrestHex: '#BCE8D0',
    burrowDomeTopHex: '#B0E08A',
    burrowDomeBotHex: '#7EB860',
    waterDeepHex: '#1888BF',
    waterShallowHex: '#55D8F0',
    waterFoamHex: '#FFFFFF',
    waterFlowSpeed: 1.32,
    waterRainRipples: 0.0,
    waterFreeze: 0.0,
    windStrength: 0.78,
    windSpeed: 1.35,
    windLeanX: 0.01,
    snowDroop: 0.0,
    windmillSpeed: 0.55,
    cloudSpeedMult: 0.75,
    cloudTopHex: '#FFFFFF',
    cloudBotHex: '#F3F8FF',
    surfaceWetness: 0.0,
    glowIntensity: 0.55,
    chimneySmokeInterval: 0, // Hot summer day — cozy fireplaces off!
    chimneyWindVx: 0.15,
    hasLightning: false,
    roundTreeTints: ['#E8FFDA', '#FFFFFF', '#FFE894'],
    pineTintHex: '#DDFAD8',
    weatherColors: ['#FFF3B0', '#FFE066', '#FFFFFF'],
    weatherKind: 'pollen'
  },
  rain: {
    id: 'rain',
    viName: 'Mưa Rào Sấm Chớp',
    shortLabel: 'Mưa',
    emoji: '🌧️',
    viDesc: 'Cây nghiêng gió mưa, sân đá ướt bóng, vũng gợn sóng, suối chảy xiết & đèn sáng rực',
    badgeBgHex: '#CBD5E1',
    badgeTextHex: '#1E3A5F',
    skyTopHex: '#3B516E',
    skyMidHex: '#7E95AE',
    skyBotHex: '#C2D1E0',
    sunHex: '#C7DCFA',
    sunIntensity: 1.35,
    sunPos: [16, 20, 12],
    hemiSkyHex: '#A9C2DE',
    hemiGroundHex: '#5C7C6B',
    hemiIntensity: 1.05,
    fogHex: '#B6C7D8',
    grassMidHex: '#569F52',
    grassBrightHex: '#79BD6B',
    grassHillHex: '#3A743B',
    alpineRidgeHex: '#55738C',
    alpineCrestHex: '#8CA6BC',
    burrowDomeTopHex: '#5AA354',
    burrowDomeBotHex: '#356E34',
    waterDeepHex: '#1E5A82',
    waterShallowHex: '#4B90B5',
    waterFoamHex: '#EBF7FF',
    waterFlowSpeed: 2.35,
    waterRainRipples: 1.0,
    waterFreeze: 0.0,
    windStrength: 2.35,
    windSpeed: 2.65,
    windLeanX: 0.16,
    snowDroop: 0.0,
    windmillSpeed: 2.15,
    cloudSpeedMult: 2.45,
    cloudTopHex: '#94A6BC',
    cloudBotHex: '#5D6E85',
    surfaceWetness: 1.0,
    glowIntensity: 2.45,
    chimneySmokeInterval: 0.85,
    chimneyWindVx: 1.55,
    hasLightning: true,
    roundTreeTints: ['#69B862', '#82CC74', '#58A357'],
    pineTintHex: '#A9D6B8',
    weatherColors: ['#D6EEFF', '#B8E0FF', '#EBF7FF'],
    weatherKind: 'rain'
  },
  autumn: {
    id: 'autumn',
    viName: 'Thu Gió Lốc Lá Phong',
    shortLabel: 'Thu',
    emoji: '🍁',
    viDesc: 'Gió thu giật mạnh làm cây & khói bạt ngang, cối xay quay vù vù & lá phong rơi hoàng hôn',
    badgeBgHex: '#FFE0B8',
    badgeTextHex: '#9A3412',
    skyTopHex: '#5D528C',
    skyMidHex: '#F48E5E',
    skyBotHex: '#FFE2A8',
    sunHex: '#FFBE76',
    sunIntensity: 2.15,
    sunPos: [20, 15, 11],
    hemiSkyHex: '#FFE8CE',
    hemiGroundHex: '#C99B62',
    hemiIntensity: 1.08,
    fogHex: '#FFE8C8',
    grassMidHex: '#C7B65A',
    grassBrightHex: '#E5D37A',
    grassHillHex: '#9C7B3C',
    alpineRidgeHex: '#9B6C63',
    alpineCrestHex: '#E6A885',
    burrowDomeTopHex: '#D9A74A',
    burrowDomeBotHex: '#8E622B',
    waterDeepHex: '#2F6F8C',
    waterShallowHex: '#6DA8B5',
    waterFoamHex: '#FFF4E0',
    waterFlowSpeed: 1.50,
    waterRainRipples: 0.0,
    waterFreeze: 0.0,
    windStrength: 2.85,
    windSpeed: 2.85,
    windLeanX: 0.22,
    snowDroop: 0.0,
    windmillSpeed: 2.45,
    cloudSpeedMult: 2.65,
    cloudTopHex: '#FFF0DC',
    cloudBotHex: '#F2B88B',
    surfaceWetness: 0.0,
    glowIntensity: 2.15,
    chimneySmokeInterval: 0.56,
    chimneyWindVx: 2.45,
    hasLightning: false,
    roundTreeTints: ['#F26430', '#F7A134', '#FFD152'],
    pineTintHex: '#E5C69A',
    weatherColors: ['#E6492D', '#F48C26', '#FFD152'],
    weatherKind: 'leaves'
  },
  winter: {
    id: 'winter',
    viName: 'Đông Bão Tuyết & Băng',
    shortLabel: 'Đông',
    emoji: '❄️',
    viDesc: 'Suối đóng băng lấp lánh, tuyết đọng mái nhà & cành cây trĩu nặng, khói lò sưởi bốc dày',
    badgeBgHex: '#DBEAFE',
    badgeTextHex: '#1E40AF',
    skyTopHex: '#4A6CA8',
    skyMidHex: '#A7C6E6',
    skyBotHex: '#EDF5FC',
    sunHex: '#E4F1FF',
    sunIntensity: 1.92,
    sunPos: [14, 20, 16],
    hemiSkyHex: '#EBF5FF',
    hemiGroundHex: '#BBD1E8',
    hemiIntensity: 1.24,
    fogHex: '#EBF4FC',
    grassMidHex: '#EDF4FA',
    grassBrightHex: '#FFFFFF',
    grassHillHex: '#C4D9EC',
    alpineRidgeHex: '#88ABC9',
    alpineCrestHex: '#FFFFFF',
    burrowDomeTopHex: '#FFFFFF',
    burrowDomeBotHex: '#C5DCF0',
    waterDeepHex: '#6EAEDB',
    waterShallowHex: '#C8E8FC',
    waterFoamHex: '#FFFFFF',
    waterFlowSpeed: 0.04, // Frozen crystalline ice sheet!
    waterRainRipples: 0.0,
    waterFreeze: 1.0,
    windStrength: 0.68,
    windSpeed: 0.85,
    windLeanX: 0.02,
    snowDroop: -0.12, // Heavy snow weighs down tree & pine branches!
    windmillSpeed: 0.22, // Slow icy turn!
    cloudSpeedMult: 1.15,
    cloudTopHex: '#F7FBFF',
    cloudBotHex: '#C8DCEF',
    surfaceWetness: 0.35, // Crisp icy sheen on stone!
    glowIntensity: 2.55,
    chimneySmokeInterval: 0.36, // Cozy double-thick fireplace smoke!
    chimneyWindVx: 0.55,
    hasLightning: false,
    roundTreeTints: ['#E0F2FE', '#C2E0F8', '#FFFFFF'],
    pineTintHex: '#D8EEFF',
    weatherColors: ['#FFFFFF', '#E6F4FF', '#D0EBFF'],
    weatherKind: 'snow'
  }
};

/**
 * Automatically rotates weather & season every 5 levels:
 * Lv 1–5 Spring -> Lv 6–10 Summer -> Lv 11–15 Rainstorm -> Lv 16–20 Autumn Gale -> Lv 21–25 Winter Freeze!
 */
export function resolveSeasonForLevel(levelNumber: number): SeasonConfig {
  const idx = Math.floor(Math.max(0, levelNumber - 1) / 5) % ALL_SEASON_IDS.length;
  return SEASON_CONFIGS[ALL_SEASON_IDS[idx]];
}

export function resolveWorldThemeForLevel(levelNumber: number): WorldThemeConfig {
  if (levelNumber <= 5) return WORLD_THEMES[0];
  if (levelNumber <= 10) return WORLD_THEMES[1];
  if (levelNumber <= 15) return WORLD_THEMES[2];
  if (levelNumber <= 20) return WORLD_THEMES[3];
  if (levelNumber <= 25) return WORLD_THEMES[4];
  if (levelNumber <= 30) return WORLD_THEMES[5];
  // Endless World Tour from Lv 31+: rotates cleanly every 5 levels in lockstep with weather!
  const tourCycle = Math.floor((levelNumber - 31) / 5);
  return WORLD_THEMES[(6 + tourCycle) % WORLD_THEMES.length];
}
