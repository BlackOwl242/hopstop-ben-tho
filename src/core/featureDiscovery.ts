import { CartClass, LevelSimulationState } from './types';

export type FeatureDiscoveryCategory = 'gameplay' | 'vehicle' | 'effect';

export type DiscoveryIconKind =
  | 'guide_bus'
  | 'tap_hand'
  | 'bunny_hop'
  | 'parking_bay'
  | 'route_arrow'
  | 'hint_bulb'
  | 'vip_balloon'
  | 'giant_crown'
  | 'twin_palette'
  | 'articulated_bus'
  | 'mega_coach'
  | 'mega_train'
  | 'rainbow_arc'
  | 'mystery_gift'
  | 'rotator_disc'
  | 'emergency_siren'
  | 'ice_cube'
  | 'garage_arch'
  | 'barrier_gate'
  | 'golden_key'
  | 'bonus_clock';

export interface FeatureDiscoveryStep {
  iconKind: DiscoveryIconKind;
  viLabel: string;
  enLabel: string;
}

export interface FeatureDiscoveryItem {
  id: string;
  category: FeatureDiscoveryCategory;
  iconKind: DiscoveryIconKind;
  accentBg: string;
  accentBorder: string;
  badgeBg: string;
  badgeText: string;
  viTag: string;
  enTag: string;
  viTitle: string;
  enTitle: string;
  viSummary: string;
  enSummary: string;
  viTip: string;
  enTip: string;
  previewCartClass?: CartClass;
  steps?: FeatureDiscoveryStep[];
}

export const DISCOVERY_STORAGE_KEY = 'hopstop_seen_discoveries_v1';

export const FEATURE_DISCOVERY_CATALOG: Record<string, FeatureDiscoveryItem> = {
  tutorial_core: {
    id: 'tutorial_core',
    category: 'gameplay',
    iconKind: 'guide_bus',
    accentBg: '#FFF7E6',
    accentBorder: '#F2C97D',
    badgeBg: '#FFB830',
    badgeText: '#5C3B28',
    viTag: 'Hướng Dẫn Màn 1',
    enTag: 'Level 1 Guide',
    viTitle: 'Chào Mừng Đến Bến Thỏ!',
    enTitle: 'Welcome to Hopstop!',
    viSummary:
      'Chạm vào những chiếc xe đang thoáng đường theo hướng mũi tên để lái ra bến đón đàn thỏ cùng màu.',
    enSummary:
      'Tap vehicles with a clear path along their hood arrow to send them to the pickup bays for matching bunnies.',
    viTip: 'Chỉ có 4 ô đón trên đường, hãy ưu tiên gọi đúng màu đàn thỏ đang đứng sát cổng nhé!',
    enTip: 'You have 4 waiting bays, so prioritize colors matching the bunnies right at the gate!',
    steps: [
      { iconKind: 'tap_hand', viLabel: 'Chạm xe thoáng mũi tên', enLabel: 'Tap an unblocked car' },
      { iconKind: 'bunny_hop', viLabel: 'Thỏ trùng màu tự nhảy lên', enLabel: 'Matching bunnies hop in' },
      { iconKind: 'parking_bay', viLabel: 'Giữ trống 4 ô bến đón', enLabel: 'Keep the 4 bays open' }
    ]
  },
  tutorial_strategy: {
    id: 'tutorial_strategy',
    category: 'gameplay',
    iconKind: 'route_arrow',
    accentBg: '#EEF8FF',
    accentBorder: '#9FD3F5',
    badgeBg: '#4AAEE8',
    badgeText: '#FFFFFF',
    viTag: 'Hướng Dẫn Màn 2',
    enTag: 'Level 2 Strategy',
    viTitle: 'Mở Đường Đa Góc & Xe Dài',
    enTitle: 'Multi-Angle Paths & Longer Cars',
    viSummary:
      'Sân đỗ bắt đầu xếp đan xen nhiều hướng cùng các dòng xe Limo 8 chỗ và Xe Buýt 10 chỗ chở nhiều thỏ hơn.',
    enSummary:
      'Cars now park at interlocking angles alongside longer 8-seat Limos and 10-seat Buses carrying bigger crowds.',
    viTip: 'Hãy dọn xe ngoài rìa trước để mở lối bên trong, và dùng nút Gợi ý hoặc Hoàn tác bất cứ khi nào cần!',
    enTip: 'Clear outer-rim cars first to unlock inner lanes, and tap Hint or Undo whenever you need help!',
    steps: [
      { iconKind: 'route_arrow', viLabel: 'Xem hướng mũi tên thoát', enLabel: 'Check exit arrows' },
      { iconKind: 'hint_bulb', viLabel: 'Gợi ý & Hoàn tác miễn phí', enLabel: 'Use Hint & Undo anytime' },
      { iconKind: 'vip_balloon', viLabel: '4 trợ giúp gỡ kẹt nhanh', enLabel: '4 boosters save tight spots' }
    ]
  },
  vehicle_giant_carrier: {
    id: 'vehicle_giant_carrier',
    category: 'vehicle',
    iconKind: 'giant_crown',
    accentBg: '#FFF7E0',
    accentBorder: '#F2C14E',
    badgeBg: '#E69B19',
    badgeText: '#FFFFFF',
    viTag: 'Thỏ & Xe Đặc Biệt',
    enTag: 'Special Giant Pair',
    viTitle: 'Thỏ Khổng Lồ & Xe Ngai Hoàng Gia',
    enTitle: 'Royal Giant Bunny & Exclusive Chariot',
    viSummary:
      'Chú Thỏ Khổng Lồ đội vương miện vàng trong chuồng chỉ chịu bước lên đúng chiếc Xe Ngai đặc biệt cùng màu với mình!',
    enSummary:
      'The crowned Giant Bunny waiting in the corral can ONLY board its exclusive matching-color Royal Chariot!',
    viTip: 'Xe thường cùng màu không thể chở Thỏ Khổng Lồ. Giải phóng Xe Ngai đúng màu để đón thỏ và nhận ngay +35 Xu thưởng!',
    enTip: 'Regular cars cannot carry the Giant Bunny. Free its matching Royal Chariot to board it and win +35 Bonus Coins!',
    previewCartClass: 'giant_carrier'
  },
  vehicle_twin_color: {
    id: 'vehicle_twin_color',
    category: 'vehicle',
    iconKind: 'twin_palette',
    accentBg: '#FFF0F6',
    accentBorder: '#F3B2CC',
    badgeBg: '#FF6B9D',
    badgeText: '#FFFFFF',
    viTag: 'Xe Đặc Biệt Mới',
    enTag: 'New Special Vehicle',
    viTitle: 'Xe Kéo Đôi Hai Màu (3+3 Chỗ)',
    enTitle: 'Twin-Color Shuttle (3+3 Seats)',
    viSummary:
      'Thân xe sơn 2 màu riêng biệt, có thể đón cùng lúc 2 loài thỏ khác màu theo bất kỳ thứ tự nào.',
    enSummary:
      'Painted in two contrasting colors, this shuttle boards both bunny species in any arrival order.',
    viTip: 'Rất hiệu quả khi trước cổng đang có 2 đàn thỏ khác màu đứng cạnh nhau!',
    enTip: 'Ideal whenever two matching bunny colors are waiting together at the gate!',
    previewCartClass: 'twin_color'
  },
  vehicle_articulated_bus: {
    id: 'vehicle_articulated_bus',
    category: 'vehicle',
    iconKind: 'articulated_bus',
    accentBg: '#EEF8FF',
    accentBorder: '#9CCEF4',
    badgeBg: '#3D9AE2',
    badgeText: '#FFFFFF',
    viTag: 'Siêu Xe Cỡ Lớn',
    enTag: 'New Heavy Bus',
    viTitle: 'Xe Buýt Nối Toa 16 Chỗ',
    enTitle: '16-Seat Articulated Bus',
    viSummary:
      'Dòng xe buýt 3 trục thân dài có sức chứa tới 16 chú thỏ cùng màu và tốc độ đón khách siêu nhanh.',
    enSummary:
      'A 3-axle long city bus that holds 16 matching bunnies with turbo-speed rapid boarding.',
    viTip: 'Hãy gọi xe nối toa khi đàn thỏ trùng màu đang ùa ra đông để dọn sạch hàng chờ chỉ trong một lượt!',
    enTip: 'Dispatch it when a big crowd of its color arrives to drain the queue in one sweep!',
    previewCartClass: 'articulated_bus'
  },
  vehicle_mega_coach: {
    id: 'vehicle_mega_coach',
    category: 'vehicle',
    iconKind: 'mega_coach',
    accentBg: '#F4F0FF',
    accentBorder: '#C7B4FA',
    badgeBg: '#8B62EB',
    badgeText: '#FFFFFF',
    viTag: 'Siêu Xe 2 Tầng',
    enTag: 'New Mega Coach',
    viTitle: 'Siêu Buýt 2 Tầng 24 Chỗ',
    enTitle: '24-Seat Mega Touring Coach',
    viSummary:
      'Xe du lịch 2 tầng mở nóc 3 trục chở trọn 24 chú thỏ, thu hút liên tiếp nhiều đợt thỏ cùng màu.',
    enSummary:
      'A 3-axle open-top double-decker that sweeps up 24 matching bunnies across incoming waves.',
    viTip: 'Chừa ít nhất 2 ô đón còn trống để vừa xoay vòng các xe nhỏ vừa nạp đầy siêu buýt 24 chỗ!',
    enTip: 'Keep 2 spare bays free to cycle smaller cars while filling up the 24-seat coach!',
    previewCartClass: 'mega_coach'
  },
  vehicle_mega_train: {
    id: 'vehicle_mega_train',
    category: 'vehicle',
    iconKind: 'mega_train',
    accentBg: '#FFF1F3',
    accentBorder: '#F7ACBC',
    badgeBg: '#E84A72',
    badgeText: '#FFFFFF',
    viTag: 'Siêu Xe Khổng Lồ',
    enTag: 'Colossal Mega Train',
    viTitle: 'Siêu Đoàn Xe Thỏ Khổng Lồ (40 Chỗ)',
    enTitle: '40-Seat Mega Parade Train',
    viSummary:
      'Đoàn tàu diễu hành 4 trục 2 tầng lớn nhất Bến Thỏ, chở tới 40 chú thỏ với tốc độ lên xe cực đại!',
    enSummary:
      'The grandest 4-axle, 2-story parade train in Hopstop, holding 40 bunnies with ultra-rapid boarding!',
    viTip: 'Đậu Siêu Đoàn Xe ở 1 ô bến khi đợt màu tương ứng xuất hiện, rồi dùng 3 ô còn lại tiếp sức liên tục!',
    enTip: 'Park the Mega Train in 1 bay as its color wave enters, and use the other 3 bays to feed it!',
    previewCartClass: 'mega_train'
  },
  vehicle_rainbow: {
    id: 'vehicle_rainbow',
    category: 'vehicle',
    iconKind: 'rainbow_arc',
    accentBg: '#FFF7F0',
    accentBorder: '#F7C59F',
    badgeBg: '#FF7E5F',
    badgeText: '#FFFFFF',
    viTag: 'Xe VIP Đặc Biệt',
    enTag: 'VIP Wildcard Car',
    viTitle: 'Xe Hoa Cầu Vồng VIP',
    enTitle: 'Rainbow VIP Float',
    viSummary:
      'Chiếc xe lễ hội đa sắc có thể chở bất kỳ bạn thỏ thường nào đang đứng đợi ngay trước cổng bến!',
    enSummary:
      'A festive wildcard float that gladly welcomes any regular bunny waiting right at the gate!',
    viTip: 'Hãy giữ Xe Hoa Cầu Vồng cho lúc bến sắp kẹt hoặc cần đẩy nhanh đàn thỏ chắn cổng!',
    enTip: 'Save the Rainbow Float to break tight jams or clear blocking bunnies right at the gate!',
    previewCartClass: 'rainbow'
  },
  mech_mystery: {
    id: 'mech_mystery',
    category: 'effect',
    iconKind: 'mystery_gift',
    accentBg: '#FFF6EB',
    accentBorder: '#F2C38E',
    badgeBg: '#E68A2E',
    badgeText: '#FFFFFF',
    viTag: 'Hiệu Ứng Mới',
    enTag: 'New Mechanic',
    viTitle: 'Xe Hộp Quà Bí Ẩn',
    enTitle: 'Mystery Gift Vehicles',
    viSummary:
      'Xe bị bọc kín trong hộp quà nên chưa lộ màu thật. Chỉ cần giải phóng xe kề bên hoặc mở thoáng đường trước mũi xe, hộp quà sẽ tự mở!',
    enSummary:
      'Wrapped in mystery paper hiding its color. Clear a neighboring car or open its exit path to unwrap it!',
    viTip: 'Nếu chạm trực tiếp khi đã thoáng đường, hộp quà vẫn mở ngay và chạy thẳng ra bến đón.',
    enTip: 'Tapping an unblocked gift car unwraps it instantly as it rolls out to the bay.'
  },
  mech_rotator: {
    id: 'mech_rotator',
    category: 'effect',
    iconKind: 'rotator_disc',
    accentBg: '#EEF7FF',
    accentBorder: '#97CCF5',
    badgeBg: '#2F88D9',
    badgeText: '#FFFFFF',
    viTag: 'Hiệu Ứng Mới',
    enTag: 'New Mechanic',
    viTitle: 'Xe Xoay 90° Liên Kết',
    enTitle: 'Linked 90° Rotator Cars',
    viSummary:
      'Các xe mang đĩa xoay xanh-cam trên nóc được liên kết với nhau. Chạm xe xoay bị chặn hoặc cho xe xoay chạy ra sẽ quay đồng loạt tất cả xe xoay khác thêm 90°!',
    enSummary:
      'Cars wearing the blue-orange roof turntable are linked. Tapping a blocked rotator or dispatching one spins all linked rotators by 90°!',
    viTip: 'Tận dụng nhịp xoay 90° để đổi hướng mũi tên mở lối thoát cho những góc kẹt khó nhất!',
    enTip: 'Use the 90° linked spin to swing arrows out of deadlocks and open fresh exits!'
  },
  mech_emergency: {
    id: 'mech_emergency',
    category: 'effect',
    iconKind: 'emergency_siren',
    accentBg: '#FFF0F2',
    accentBorder: '#F6A8B4',
    badgeBg: '#E63956',
    badgeText: '#FFFFFF',
    viTag: 'Hiệu Ứng Mới',
    enTag: 'New Priority Event',
    viTitle: 'Xe Khẩn Cấp Ưu Tiên',
    enTitle: 'Priority Emergency Car',
    viSummary:
      'Xe gắn còi đèn đỏ-xanh và đồng hồ đếm ngược số lượt. Hãy đưa xe khẩn cấp ra bến trước khi bộ đếm về 0!',
    enSummary:
      'Equipped with flashing sirens and a move countdown. Rescue it before the counter hits 0!',
    viTip: 'Giải cứu thành công sẽ gọi thẳng đàn thỏ cùng màu lên đầu hàng và thưởng ngay +45 Xu Cà Rốt!',
    enTip: 'Rescuing it surges matching bunnies straight to the front and awards +45 bonus Coins!'
  },
  mech_ice: {
    id: 'mech_ice',
    category: 'effect',
    iconKind: 'ice_cube',
    accentBg: '#EDF9FF',
    accentBorder: '#9CDCF7',
    badgeBg: '#2FA6D6',
    badgeText: '#FFFFFF',
    viTag: 'Hiệu Ứng Mới',
    enTag: 'New Obstacle',
    viTitle: 'Xe Đóng Băng',
    enTitle: 'Frozen Ice Vehicles',
    viSummary:
      'Xe bị đóng băng không thể di chuyển ngay. Mỗi khi có bất kỳ chiếc xe nào đón đủ thỏ và xuất bến, lớp băng sẽ tan bớt 1 nấc.',
    enSummary:
      'Encased in ice and unable to move yet. Every vehicle that finishes boarding melts 1 ice layer.',
    viTip: 'Hãy cho các xe nhỏ xuất bến liên tục để phá băng nhanh trước khi cần dùng xe bên trong!',
    enTip: 'Depart quick smaller cars early to thaw frozen vehicles before you need them!'
  },
  mech_spawner: {
    id: 'mech_spawner',
    category: 'effect',
    iconKind: 'garage_arch',
    accentBg: '#F2FAF2',
    accentBorder: '#A3D9A5',
    badgeBg: '#4CAF50',
    badgeText: '#FFFFFF',
    viTag: 'Hiệu Ứng Mới',
    enTag: 'New Garage Mechanic',
    viTitle: 'Nhà Xe Tự Động Xuất Xe',
    enTitle: 'Auto Garage Spawner',
    viSummary:
      'Nhà xe ở góc sân cất giữ thêm các xe dự bị. Mỗi khi khoảng trống trước cửa nhà xe được dọn sạch, xe mới sẽ tự động lăn ra.',
    enSummary:
      'The corner garage holds backup vehicles. Whenever the space outside clears, the next car rolls out.',
    viTip: 'Đừng quên kiểm tra xe mới lăn ra từ góc sân vì đó thường là chiếc xe khớp màu đợt sau!',
    enTip: 'Watch the garage corner since newly spawned cars often match the late bunny waves!'
  },
  mech_toggle_gate: {
    id: 'mech_toggle_gate',
    category: 'effect',
    iconKind: 'barrier_gate',
    accentBg: '#FFF8EB',
    accentBorder: '#F2CA85',
    badgeBg: '#D98A1C',
    badgeText: '#FFFFFF',
    viTag: 'Hiệu Ứng Mới',
    enTag: 'New Gate Mechanic',
    viTitle: 'Rào Chắn Chẵn / Lẻ',
    enTitle: 'Alternating Toggle Gates',
    viSummary:
      'Một số xe có thanh rào chắn tự động nâng lên hoặc hạ xuống luân phiên sau mỗi lượt bạn bấm xe.',
    enSummary:
      'Some cars sit behind striped barrier gates that open and close alternately after each move.',
    viTip: 'Canh đúng nhịp thanh rào vừa hạ mở để phóng xe ra ngay lập tức!',
    enTip: 'Time your tap on the exact turn the barrier opens to send the car straight out!'
  },
  mech_key_lock: {
    id: 'mech_key_lock',
    category: 'effect',
    iconKind: 'golden_key',
    accentBg: '#F4FBE8',
    accentBorder: '#B7DE81',
    badgeBg: '#68A824',
    badgeText: '#FFFFFF',
    viTag: 'Hiệu Ứng Mới',
    enTag: 'New Lock Mechanic',
    viTitle: 'Chìa Khóa & Dây Leo Khóa Bánh',
    enTitle: 'Golden Key & Vine Lock',
    viSummary:
      'Xe bị dây leo trói chặt sẽ không chạy được cho tới khi bạn đưa chiếc xe mang Chìa Khóa Vàng ra bến.',
    enSummary:
      'Vine-locked cars stay rooted until you dispatch a car carrying a Golden Key.',
    viTip: 'Tìm biểu tượng Chìa Khóa Vàng xoay trên nóc xe để mở khóa sớm cho xe bị trói!',
    enTip: 'Spot the spinning Golden Key roof emblem first to free locked vehicles early!'
  },
  mech_bonus_timer: {
    id: 'mech_bonus_timer',
    category: 'effect',
    iconKind: 'bonus_clock',
    accentBg: '#FFF9E6',
    accentBorder: '#F4D171',
    badgeBg: '#E6A100',
    badgeText: '#FFFFFF',
    viTag: 'Hiệu Ứng Thưởng',
    enTag: 'Bonus Event',
    viTitle: 'Xe Đồng Hồ Thưởng Xu',
    enTitle: 'Bonus Coin Timer Cars',
    viSummary:
      'Giải phóng xe có đồng hồ vàng trước khi hết lượt đếm ngược để nhận thêm thưởng Xu Cà Rốt hậu hĩnh!',
    enSummary:
      'Dispatch gold-timer cars before their move counter expires to score extra Carrot Coins!',
    viTip: 'Hết giờ không làm thua màn mà chỉ mất phần Xu thưởng thêm, nên hãy ưu tiên nếu đường đã thoáng!',
    enTip: 'Running out only misses the bonus coins and never fails the level, so grab it when open!'
  }
};

/**
 * Dynamically detects all onboarding guides, special vehicles, and special effects
 * that ACTUALLY appear in `sim`, ordered cleanly for player introduction.
 */
export function detectLevelDiscoveries(sim: LevelSimulationState): FeatureDiscoveryItem[] {
  const items: FeatureDiscoveryItem[] = [];
  const pushId = (id: string) => {
    const entry = FEATURE_DISCOVERY_CATALOG[id];
    if (entry && !items.some(x => x.id === id)) {
      items.push(entry);
    }
  };

  if (sim.levelNumber === 1) {
    pushId('tutorial_core');
    return items;
  }
  if (sim.levelNumber === 2) {
    pushId('tutorial_strategy');
  }

  // Special vehicles present on the board (Royal Giant Bunny & Chariot spotlighted first!)
  if (
    sim.carts.some(c => c.cartClass === 'giant_carrier') ||
    (sim.giantBunnies?.length ?? 0) > 0
  ) {
    pushId('vehicle_giant_carrier');
  }
  if (sim.carts.some(c => c.cartClass === 'mega_train')) pushId('vehicle_mega_train');
  if (sim.carts.some(c => c.cartClass === 'mega_coach')) pushId('vehicle_mega_coach');
  if (sim.carts.some(c => c.cartClass === 'articulated_bus')) pushId('vehicle_articulated_bus');
  if (sim.carts.some(c => c.cartClass === 'twin_color')) pushId('vehicle_twin_color');
  if (sim.carts.some(c => c.cartClass === 'rainbow')) pushId('vehicle_rainbow');

  // Special effects / obstacles present on the board
  if (sim.carts.some(c => c.isEmergency)) pushId('mech_emergency');
  if (sim.carts.some(c => c.isRotator)) pushId('mech_rotator');
  if (sim.carts.some(c => c.mystery)) pushId('mech_mystery');
  if (sim.carts.some(c => c.iceCount > 0)) pushId('mech_ice');
  if (sim.spawners.length > 0) pushId('mech_spawner');
  if (sim.carts.some(c => c.gatePhase !== 'none')) pushId('mech_toggle_gate');
  if (sim.carts.some(c => c.hasKey || c.vineLocked)) pushId('mech_key_lock');
  if (sim.carts.some(c => c.bonusMovesLeft > 0)) pushId('mech_bonus_timer');

  return items;
}

export function getUnseenDiscoveriesForLevel(
  sim: LevelSimulationState,
  seenIds: ReadonlySet<string>
): FeatureDiscoveryItem[] {
  return detectLevelDiscoveries(sim).filter(item => !seenIds.has(item.id));
}

export function loadSeenDiscoveryIds(): string[] {
  try {
    const raw = localStorage.getItem(DISCOVERY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string');
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

export function saveSeenDiscoveryIds(ids: string[]): void {
  try {
    localStorage.setItem(DISCOVERY_STORAGE_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // Ignore storage quota errors
  }
}
