import { CartCapacity, CartClass, FormationKind } from './types';

export interface CandidatePose {
  x: number;
  z: number;
  angle: number;
  cartClass: CartClass;
  capacity: CartCapacity;
  length: number;
  width: number;
}

const CANONICAL_DIMS: Record<CartClass, { capacity: CartCapacity; length: number; width: number }> = {
  scooter: { capacity: 2, length: 1.32, width: 0.98 },
  stroller: { capacity: 4, length: 1.92, width: 1.06 },
  pickup: { capacity: 4, length: 2.18, width: 1.08 },
  rainbow: { capacity: 4, length: 1.92, width: 1.06 },
  trolley: { capacity: 6, length: 2.58, width: 1.10 },
  twin_color: { capacity: 6, length: 2.66, width: 1.12 },
  convertible: { capacity: 8, length: 3.04, width: 1.12 },
  wagon: { capacity: 10, length: 3.42, width: 1.15 },
  double_decker: { capacity: 12, length: 3.55, width: 1.28 },
  articulated_bus: { capacity: 16, length: 4.18, width: 1.28 },
  mega_coach: { capacity: 24, length: 4.55, width: 1.38 },
  mega_train: { capacity: 40, length: 5.20, width: 1.48 },
  giant_carrier: { capacity: 1, length: 2.86, width: 1.38 }
};

/**
 * Computes physical lot dimensions for any cart class scaled smoothly by `cartScale`:
 * - `0.62..0.72` on Normal 3x–4x levels (juicy, super-tappable vintage toys!)
 * - `0.48..0.55` on Hard 5x–6x levels
 * - `0.38..0.42` on Mega-BOSS 10x levels (160–215+ cars packed across the courtyard!)
 */
export function getCartDimensions(
  cartClass: CartClass,
  cartScale = 0.56
): {
  capacity: CartCapacity;
  length: number;
  width: number;
} {
  const base = CANONICAL_DIMS[cartClass];
  return {
    capacity: base.capacity,
    length: Number((base.length * cartScale).toFixed(3)),
    width: Number((base.width * cartScale).toFixed(3))
  };
}

export const ALL_FORMATIONS: FormationKind[] = [
  'nautilus_spiral',
  'herringbone_45',
  'leaf_wave_frame',
  'amphitheater_ring',
  'labyrinth_spiral',
  'sunburst_pinwheel',
  'heart_bouquet',
  'butterfly_cross'
];

export function getFormationViName(kind: FormationKind): string {
  switch (kind) {
    case 'nautilus_spiral':
      return 'Xoắn Ốc 360°';
    case 'herringbone_45':
      return 'Đan Chéo Xương Cá ±45°';
    case 'leaf_wave_frame':
      return 'Sóng Chiếc Lá Lượn Xiên';
    case 'amphitheater_ring':
      return 'Vòng Cung Bán Nguyệt';
    case 'labyrinth_spiral':
      return 'Mê Cung Xoắn Ốc';
    case 'sunburst_pinwheel':
      return 'Cối Xay Gió Hướng Dương';
    case 'heart_bouquet':
      return 'Vòng Trái Tim Mùa Lễ';
    case 'butterfly_cross':
      return 'Cánh Hồ Điệp Đan Chéo';
  }
}

export function pickFormationForLevel(level: number): FormationKind {
  if (level === 1) return 'herringbone_45';
  if (level === 2) return 'nautilus_spiral';
  if (level === 3) return 'amphitheater_ring';
  if (level === 4) return 'labyrinth_spiral';
  if (level === 5) return 'leaf_wave_frame';
  if (level === 6) return 'sunburst_pinwheel';
  if (level === 7) return 'heart_bouquet';
  return ALL_FORMATIONS[(level - 1) % ALL_FORMATIONS.length];
}

/**
 * Generates adaptive-density continuous-angle poses spanning the courtyard plaza
 * (`x ∈ [-6.35, 6.35]`, `z ∈ [-3.15, 7.95]`), automatically adapting pitch & spacing
 * to `cartScale` so 3x–6x Normal/Hard levels and 10x Mega-BOSS levels both fill the courtyard symmetrically!
 */
export function sampleFormationManifold(
  kind: FormationKind,
  targetCount: number,
  allowLargeWagons: boolean,
  includeBossBus: boolean,
  rng: () => number,
  cartScale = 0.56,
  megaTier: 0 | 1 | 2 | 3 = 0,
  giantCount = 0
): CandidatePose[] {
  const cz = 2.25;
  const list: CandidatePose[] = [];
  // Spacing scale relative to the 10x baseline (`0.40`)
  const sp = Math.max(0.95, cartScale / 0.40);

  const pushPose = (x: number, z: number, angle: number, cls: CartClass) => {
    if (x < -6.32 || x > 6.32 || z < -3.12 || z > 7.92) return;
    const dims = getCartDimensions(cls, cartScale);
    list.push({
      x,
      z,
      angle,
      cartClass: cls,
      capacity: dims.capacity,
      length: dims.length,
      width: dims.width
    });
  };

  // Hero Mega-Vehicles anchored cleanly near courtyard heart (non-overlapping & 100% peelable outward!)
  // megaTier 1: Articulated 16-seat Bus | megaTier 2: + 24-seat Mega Coach | megaTier 3: + COLOSSAL 40-SEAT PARADE TRAIN!
  if (megaTier >= 3) {
    // Colossal 40-bunny Parade Land-Train proudly anchoring center plaza!
    pushPose(0, cz + 0.10, rng() < 0.5 ? 0 : Math.PI, 'mega_train');
    if (includeBossBus) {
      pushPose(-0.35, cz - 1.25 * Math.min(1.45, sp), Math.PI, 'mega_coach');
      pushPose(0.35, cz + 1.45 * Math.min(1.45, sp), 0, 'articulated_bus');
    } else {
      pushPose(0.25, cz - 1.28 * Math.min(1.45, sp), Math.PI, 'articulated_bus');
    }
  } else if (megaTier === 2) {
    pushPose(0, cz, rng() < 0.5 ? 0 : Math.PI, 'mega_coach');
    pushPose(0.2, cz - 1.30 * Math.min(1.45, sp), Math.PI, 'articulated_bus');
  } else if (megaTier === 1) {
    pushPose(0, cz + 0.05, rng() < 0.5 ? 0 : Math.PI, 'articulated_bus');
  }

  // Special Giant-Bunny Royal Chariot Flatbeds anchored cleanly on SW/NE royal flanks (preserves center 3-gate corridors!)
  if (giantCount >= 1) {
    pushPose(-2.65 * Math.min(1.18, sp * 0.92), cz + 2.25 * Math.min(1.22, sp), 0, 'giant_carrier');
  }
  if (giantCount >= 2) {
    pushPose(2.65 * Math.min(1.18, sp * 0.92), cz - 2.15 * Math.min(1.22, sp), Math.PI, 'giant_carrier');
  }

  // Classic 12-seat Double-Decker Coaches anchoring Boss/Mid formations
  if (includeBossBus) {
    const bossCount = megaTier >= 3 ? 2 : targetCount >= 140 ? 3 : 2;
    for (let b = 0; b < bossCount; b++) {
      const bx = (b === 0 ? -2.25 : 2.25) * Math.min(1.25, sp * 0.85);
      const bz = cz + (b % 2 === 0 ? -2.15 : 2.35);
      pushPose(bx, bz, (b % 2 === 0 ? 0 : Math.PI) + (rng() - 0.5) * 0.18, 'double_decker');
    }
  }

  const pickStandardClass = (idx: number): CartClass => {
    const k = Math.abs(idx);
    if (allowLargeWagons && k % 17 === 0) return 'double_decker';
    if (allowLargeWagons && k % 13 === 0) return 'wagon';
    if (allowLargeWagons && k % 11 === 2) return 'convertible';
    if (k % 5 === 3) return 'scooter';
    if (k % 4 === 0) return 'trolley';
    if (k % 3 === 1) return 'pickup';
    return 'stroller';
  };

  switch (kind) {
    case 'nautilus_spiral': {
      const growth = 0.115 * sp;
      let theta = includeBossBus ? 4.4 : 0.4;
      for (let k = 0; k < 360; k++) {
        const r = 0.45 * sp + theta * growth;
        if (r > 5.85) break;
        const x = Math.cos(theta) * r * 1.08;
        const z = cz + Math.sin(theta) * r * 0.94;
        const dxdt = growth * Math.cos(theta) * 1.08 - r * Math.sin(theta) * 1.08;
        const dzdt = growth * Math.sin(theta) * 0.94 + r * Math.cos(theta) * 0.94;
        const tangent = Math.atan2(dzdt, dxdt);
        const cls = r < 1.35 * sp ? 'scooter' : pickStandardClass(k);
        const dims = getCartDimensions(cls, cartScale);
        pushPose(x, z, tangent, cls);
        theta += (dims.length + 0.11 * sp) / Math.max(0.75 * sp, r * 1.01);
      }
      break;
    }

    case 'herringbone_45': {
      const angles = [-Math.PI / 4, (3 * Math.PI) / 4, Math.PI / 4, (-3 * Math.PI) / 4];
      const stepX = 0.74 * sp;
      const stepZ = 0.64 * sp;
      const maxCol = Math.ceil(6.0 / stepX);
      const maxRow = Math.ceil(5.2 / stepZ);
      for (let row = -maxRow; row <= maxRow; row++) {
        for (let col = -maxCol; col <= maxCol; col++) {
          const x = col * stepX + (row % 2) * 0.12 * sp;
          const z = cz + row * stepZ;
          const isLeftHalf = x < 0;
          const a = isLeftHalf
            ? angles[(Math.abs(row + col) % 2) === 0 ? 0 : 1]
            : angles[(Math.abs(row - col) % 2) === 0 ? 2 : 3];
          pushPose(x, z, a, pickStandardClass(row * 7 + col * 3 + 20));
        }
      }
      break;
    }

    case 'leaf_wave_frame': {
      const stepX = 0.82 * sp;
      const stepZ = 0.64 * sp;
      const maxCol = Math.ceil(5.2 / stepX);
      const maxRow = Math.ceil(4.4 / stepZ);
      for (let row = -maxRow; row <= maxRow; row++) {
        for (let col = -maxCol; col <= maxCol - 1; col++) {
          const x = -0.55 + col * stepX + row * 0.16 * sp;
          const z = cz - 0.35 + row * stepZ + Math.sin(col * 0.65) * 0.40;
          const slope = Math.atan2(0.40 * 0.65 * Math.cos(col * 0.65), stepX) - 0.52;
          const flip = (row + col + 20) % 2 === 0 ? 0 : Math.PI;
          pushPose(x, z, slope + flip, Math.abs(row) >= maxRow - 1 ? 'scooter' : pickStandardClass(row * 5 + col));
        }
      }
      for (const gx of [4.35, 5.45]) {
        for (let z = -2.6; z <= 6.8; z += 0.64 * sp) {
          pushPose(gx, z, 0, pickStandardClass(Math.round(z * 5) + 12));
        }
      }
      for (const gz of [6.45, 7.35]) {
        for (let x = -5.6; x <= 5.2; x += 0.70 * sp) {
          pushPose(x, gz, Math.PI / 2, pickStandardClass(Math.round(x * 5) + 15));
        }
      }
      break;
    }

    case 'amphitheater_ring': {
      const ringStep = 0.66 * sp;
      for (let rIdx = 0; ; rIdx++) {
        const rad = 0.95 * sp + rIdx * ringStep;
        if (rad > 5.85) break;
        const arcLen = Math.PI * rad;
        const count = Math.max(5, Math.floor(arcLen / (0.86 * sp)));
        for (let i = 0; i < count; i++) {
          const phi = 0.08 + (i / Math.max(1, count - 1)) * (Math.PI - 0.16);
          const x = Math.cos(phi) * rad * 1.06;
          const z = cz - 1.15 + Math.sin(phi) * rad * 1.02;
          const tangent = phi - Math.PI / 2 + (i % 2 === 0 ? 0.24 : -0.24);
          pushPose(x, z, tangent, rIdx <= 1 ? 'scooter' : pickStandardClass(i * 3 + rIdx));
        }
      }
      for (let row = 0; row < 3; row++) {
        for (let x = -5.4; x <= 5.4; x += 0.96 * sp) {
          const z = cz - 2.25 - row * 0.64 * sp;
          pushPose(x, z, x < 0 ? Math.PI : 0, pickStandardClass(Math.round(x * 3) + row * 4));
        }
      }
      break;
    }

    case 'labyrinth_spiral': {
      const ringStep = 0.68 * sp;
      const step = 0.88 * sp;
      for (let rIdx = 0; ; rIdx++) {
        const halfSpan = 0.82 * sp + rIdx * ringStep;
        if (halfSpan > 5.8) break;
        const zScale = 0.88;
        for (let x = -halfSpan + 0.3; x <= halfSpan - 0.3; x += step) {
          pushPose(x, cz - halfSpan * zScale, Math.PI, pickStandardClass(rIdx + Math.round(x * 3)));
          pushPose(x, cz + halfSpan * zScale, 0, pickStandardClass(rIdx + 2 + Math.round(x * 3)));
        }
        for (let zOff = -halfSpan * zScale + 0.58 * sp; zOff <= halfSpan * zScale - 0.58 * sp; zOff += step) {
          pushPose(-halfSpan - 0.05, cz + zOff, Math.PI / 2, pickStandardClass(rIdx + 4));
          pushPose(halfSpan + 0.05, cz + zOff, -Math.PI / 2, pickStandardClass(rIdx + 6));
        }
      }
      break;
    }

    case 'sunburst_pinwheel': {
      const ringStep = 0.72 * sp;
      for (let rIdx = 0; ; rIdx++) {
        const rad = 0.90 * sp + rIdx * ringStep;
        if (rad > 5.75) break;
        const spokes = Math.max(7, Math.floor((2 * Math.PI * rad) / (0.74 * sp)));
        const twist = rIdx % 2 === 0 ? 0.54 : -0.54;
        for (let s = 0; s < spokes; s++) {
          const a = (s / spokes) * Math.PI * 2 + rIdx * 0.14;
          const x = Math.cos(a) * rad * 1.08;
          const z = cz + Math.sin(a) * rad * 0.93;
          pushPose(x, z, a + Math.PI * twist, rIdx === 0 ? 'scooter' : pickStandardClass(s + rIdx * 5));
        }
      }
      break;
    }

    case 'heart_bouquet': {
      const shellStep = 0.048 * sp;
      for (let layer = 0; ; layer++) {
        const scale = 0.08 * sp + layer * shellStep;
        if (scale > 0.39) break;
        const samples = Math.max(10, Math.round((12 + layer * 10) / Math.sqrt(sp)));
        for (let i = 0; i < samples; i++) {
          const t = (i / samples) * Math.PI * 2;
          const hx = 16 * Math.pow(Math.sin(t), 3);
          const hz = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
          const dx = 48 * Math.pow(Math.sin(t), 2) * Math.cos(t);
          const dz = 13 * Math.sin(t) - 10 * Math.sin(2 * t) - 6 * Math.sin(3 * t) - 4 * Math.sin(4 * t);
          const x = hx * scale * 0.96;
          const z = cz + 0.30 + hz * scale * 0.88;
          const tang = Math.atan2(dz, dx) + (layer % 2 === 0 ? -0.32 : 0.32);
          pushPose(x, z, tang, layer <= 1 ? 'scooter' : pickStandardClass(i + layer * 3));
        }
      }
      for (let z = -2.4; z <= 6.8; z += 0.68 * sp) {
        pushPose(-5.75, z, Math.PI, Math.round(z * 3) % 2 === 0 ? 'scooter' : 'stroller');
        pushPose(5.75, z, 0, Math.round(z * 3) % 2 === 0 ? 'scooter' : 'stroller');
      }
      break;
    }

    case 'butterfly_cross': {
      const shells = Math.max(3, Math.round(5 / Math.sqrt(sp)));
      for (let wIdx = 0; wIdx < shells; wIdx++) {
        const ws = 0.34 + (wIdx / Math.max(1, shells - 1)) * 0.66;
        const count = Math.max(14, Math.round((16 + wIdx * 11) / Math.sqrt(sp)));
        for (let tIdx = 0; tIdx < count; tIdx++) {
          const t = (tIdx / count) * Math.PI * 2;
          const denom = 1 + Math.sin(t) * Math.sin(t) * 0.45;
          const x = (5.6 * ws * Math.cos(t)) / denom;
          const z = cz + (4.2 * ws * Math.sin(t) * Math.cos(t) * 1.52) / denom;
          const dt = 0.05;
          const x2 = (5.6 * ws * Math.cos(t + dt)) / (1 + Math.pow(Math.sin(t + dt), 2) * 0.45);
          const z2 = cz + (4.2 * ws * Math.sin(t + dt) * Math.cos(t + dt) * 1.52) / (1 + Math.pow(Math.sin(t + dt), 2) * 0.45);
          pushPose(x, z, Math.atan2(z2 - z, x2 - x), wIdx === 0 ? 'scooter' : pickStandardClass(tIdx + wIdx * 4));
        }
      }
      for (const rzOff of [0, 0.72 * sp]) {
        for (let x = -5.4; x <= 5.4; x += 0.84 * sp) {
          pushPose(x, cz - 3.9 - rzOff + Math.abs(x) * 0.10, -Math.PI / 2 + x * 0.05, pickStandardClass(Math.round(x * 3) + 8));
          pushPose(x, cz + 4.0 + rzOff - Math.abs(x) * 0.10, Math.PI / 2 - x * 0.05, pickStandardClass(Math.round(x * 3) + 12));
        }
      }
      for (let z = -2.4; z <= 6.8; z += 0.68 * sp) {
        pushPose(-5.75, z, Math.PI, Math.round(z * 3) % 2 === 0 ? 'scooter' : 'stroller');
        pushPose(5.75, z, 0, Math.round(z * 3) % 2 === 0 ? 'scooter' : 'stroller');
      }
      break;
    }
  }

  // Adaptive micro-chevron infill so every formation reliably hits its 3x–6x Normal or 10x Boss target count!
  const infillAngles = [0, Math.PI, Math.PI / 2, -Math.PI / 2, Math.PI / 4, (-3 * Math.PI) / 4];
  const ixStep = 0.72 * sp;
  const izStep = 0.60 * sp;
  const iMaxCol = Math.ceil(6.0 / ixStep);
  const iMaxRow = Math.ceil(5.2 / izStep);
  for (let row = -iMaxRow; row <= iMaxRow; row++) {
    for (let col = -iMaxCol; col <= iMaxCol; col++) {
      const x = col * ixStep + (row % 2) * 0.22 * sp;
      const z = cz + row * izStep;
      const a = infillAngles[Math.abs(row * 5 + col * 3 + 17) % infillAngles.length];
      pushPose(x, z, a, (row + col) % 3 === 0 ? 'scooter' : 'stroller');
    }
  }

  return list;
}
