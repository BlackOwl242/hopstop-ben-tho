/**
 * Pure-math Multi-Stream & Shared-Corral Track Geometry (`0` Three.js dependency so both
 * `simulation.ts` and `DioramaWorldBuilder.ts` / `ThreeGameScene.ts` share 100% identical 3D paths!).
 *
 * Layout:
 * - 3 Outer Feeder Streams (West Farm/Watermill, North Hobbit-Burrow Village, East Windmill/Orchard)
 *   enter perpendicularly through 3 Entry Arches into the Shared Central Bunny Corral (`Chuồng Chung`).
 * - Corral Fence Box: `x ∈ [-5.80, +5.80]`, `z ∈ [-11.65, -8.18]` (strictly enforced safe zone inside!).
 * - ONE Grand Wide Central Exit Gate (`x = 0, z = -8.18`, clear doorway `x ∈ [-1.08, +1.08]` = `2.16m` wide)
 *   with 3 parallel sub-lanes inside that single gate so multiple bunnies can leap out through the open
 *   gate simultaneously onto any matching docked cart, while non-matching bunnies curve smoothly back
 *   inside the corral (`lặp đi lặp lại`) without ever touching or crossing any fence!
 */

export interface TrackPoint3D {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
}

export const CORRAL_CAPACITY = 34;

export const CORRAL_FENCE_BOUNDS = {
  minX: -5.8,
  maxX: 5.8,
  backZ: -11.65,
  frontZ: -8.18,
  centralGateHalfWidth: 1.08
} as const;

// 3 parallel boarding lanes inside the ONE Wide Central Exit Gate (`x = 0, width = 2.16m`)
export const CORRAL_EXIT_GATES: ReadonlyArray<{ x: number; z: number }> = [
  { x: -0.48, z: -8.42 }, // Left lane of the ONE Central Gate
  { x: 0.0, z: -8.38 },   // Center lane of the ONE Central Gate
  { x: 0.48, z: -8.42 }   // Right lane of the ONE Central Gate
];

// Perpendicular entry points safely inside the 3 Corral Entry Arches (zero fence-corner clipping!)
export const CORRAL_ENTRY_ARCHES: ReadonlyArray<{
  archX: number;
  archZ: number;
  x: number;
  z: number;
  rotY: number;
  targetLoop: 0 | 1 | 2;
  mergeU: number;
}> = [
  { archX: -5.8, archZ: -9.95, x: -5.22, z: -9.95, rotY: Math.PI * 0.5, targetLoop: 0, mergeU: 0.76 },
  { archX: -1.75, archZ: -11.65, x: -1.75, z: -11.08, rotY: 0, targetLoop: 1, mergeU: 0.72 },
  { archX: 5.8, archZ: -9.95, x: 5.22, z: -9.95, rotY: -Math.PI * 0.5, targetLoop: 2, mergeU: 0.76 }
];

export function brookCenterZAt(x: number): number {
  return -13.12 + Math.sin(x * 0.21 + 0.42) * 0.22;
}

/**
 * Enforces >= 62cm wall clearance inside all 4 corral fences (`x = ±5.80`, `z = -11.65`, `z = -8.18`),
 * allowing approach up to `z = -8.36` ONLY inside the open mouth of the ONE Central Gate (`|x| < 0.80`).
 */
export function clampCorralSafeX(x: number): number {
  return x < -5.12 ? -5.12 : x > 5.12 ? 5.12 : x;
}

export function clampCorralSafeZ(clampedX: number, z: number): number {
  const absX = clampedX < 0 ? -clampedX : clampedX;
  const gateOpenMask = absX < 1.04 ? 1 - absX / 1.04 : 0;
  const maxAllowedZ = -8.84 + gateOpenMask * 0.48; // -8.84 behind fences, -8.36 inside full 2.16m open gate!
  return z < -11.02 ? -11.02 : z > maxAllowedZ ? maxAllowedZ : z;
}

export function clampInsideCorralSafeZone(x: number, z: number): [number, number] {
  const cx = clampCorralSafeX(x);
  return [cx, clampCorralSafeZ(cx, z)];
}

// Control points for the 3 Outer Feeder Streams (`u = 0` perpendicularly inside Entry Arch -> `u = 1` in origin!)
export const FEEDER_CONTROL_POINTS: ReadonlyArray<ReadonlyArray<[number, number, number]>> = [
  // Stream 0: West Stream (enters straight east along z = -9.95 through West Entry Arch!)
  [
    [-5.25, 0.12, -9.95],
    [-6.45, 0.12, -9.95],
    [-7.55, 0.14, -10.85],
    [-7.65, 0.18, -11.65],
    [-7.65, 0.36, brookCenterZAt(-7.65)],
    [-7.65, 0.26, -13.95],
    [-6.65, 0.34, -15.15],
    [-8.45, 0.44, -16.85],
    [-10.25, 0.52, -18.15]
  ],
  // Stream 1: North Stream (enters straight south along x = -1.75 from Stone Bridge through North Entry Arch!)
  [
    [-1.75, 0.12, -11.10],
    [-1.75, 0.16, -12.02],
    [-1.75, 0.40, brookCenterZAt(-1.75)],
    [-1.75, 0.30, -13.95],
    [-0.35, 0.38, -15.30],
    [-0.95, 0.44, -16.55],
    [-1.95, 0.48, -17.65],
    [-1.95, 0.50, -18.45]
  ],
  // Stream 2: East Stream (enters straight west along z = -9.95 through East Entry Arch!)
  [
    [5.25, 0.12, -9.95],
    [6.45, 0.12, -9.95],
    [6.05, 0.14, -10.85],
    [5.85, 0.18, -11.62],
    [5.85, 0.36, brookCenterZAt(5.85)],
    [5.85, 0.28, -13.85],
    [6.75, 0.36, -15.05],
    [8.55, 0.65, -16.45],
    [9.65, 0.85, -17.55]
  ]
];

// 3 Clean, Harmonious, Same-Direction Species Flock Promenades inside the Corral!
// Each active species flock hops together cleanly in its own dedicated zone (West / Center / East)
// and sweeps smoothly past the ONE Wide Central Exit Gate (`x = 0, z = -8.40`) without chaotic criss-crossing!
export const CORRAL_LOOP_CONTROL_POINTS: ReadonlyArray<ReadonlyArray<[number, number, number]>> = [
  // Flock Track 0: West Meadow Species Pack (loops smoothly West -> Central Gate -> West Meadow)
  [
    [-1.45, 0.12, -8.98],
    [-0.48, 0.12, -8.44],
    [0.08, 0.12, -8.42],
    [-0.25, 0.12, -9.45],
    [-1.65, 0.12, -10.72],
    [-3.65, 0.12, -10.78],
    [-4.68, 0.12, -9.95],
    [-3.55, 0.12, -9.12]
  ],
  // Flock Track 1: Central Promenade Species Pack (cozy balanced oval sweeping straight across the Central Gate)
  [
    [-1.55, 0.12, -9.05],
    [-0.55, 0.12, -8.48],
    [0.0, 0.12, -8.38],
    [0.55, 0.12, -8.48],
    [1.65, 0.12, -9.08],
    [2.15, 0.12, -10.02],
    [0.0, 0.12, -10.72],
    [-2.15, 0.12, -10.02]
  ],
  // Flock Track 2: East Meadow Species Pack (loops smoothly East -> Central Gate -> East Meadow)
  [
    [1.45, 0.12, -8.98],
    [0.48, 0.12, -8.44],
    [-0.08, 0.12, -8.42],
    [0.25, 0.12, -9.45],
    [1.65, 0.12, -10.72],
    [3.65, 0.12, -10.78],
    [4.68, 0.12, -9.95],
    [3.55, 0.12, -9.12]
  ]
];

interface ArcLengthLut {
  samples: TrackPoint3D[];
  totalLength: number;
  closed: boolean;
}

function catmullRom1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function buildArcLengthLut(
  pts: ReadonlyArray<[number, number, number]>,
  closed: boolean,
  clampCorral: boolean,
  lutCount = 160
): ArcLengthLut {
  const n = pts.length;
  const segCount = closed ? n : n - 1;
  const rawSteps = segCount * 24;
  const raw: Array<{ x: number; y: number; z: number; s: number }> = [];

  const getPt = (idx: number): [number, number, number] => {
    if (closed) {
      return pts[((idx % n) + n) % n];
    }
    return pts[Math.max(0, Math.min(n - 1, idx))];
  };

  let accumS = 0;
  for (let step = 0; step <= rawSteps; step++) {
    const f = (step / rawSteps) * segCount;
    const seg = Math.min(segCount - 1, Math.floor(f));
    const localT = f - seg;
    const p0 = getPt(seg - 1);
    const p1 = getPt(seg);
    const p2 = getPt(seg + 1);
    const p3 = getPt(seg + 2);

    let x = catmullRom1D(p0[0], p1[0], p2[0], p3[0], localT);
    const y = catmullRom1D(p0[1], p1[1], p2[1], p3[1], localT);
    let z = catmullRom1D(p0[2], p1[2], p2[2], p3[2], localT);

    if (clampCorral) {
      [x, z] = clampInsideCorralSafeZone(x, z);
    }

    if (step > 0) {
      const prev = raw[step - 1];
      accumS += Math.hypot(x - prev.x, z - prev.z);
    }
    raw.push({ x, y, z, s: accumS });
  }

  const totalLength = Math.max(0.001, accumS);
  const samples: TrackPoint3D[] = [];
  let rIdx = 0;

  for (let i = 0; i <= lutCount; i++) {
    const targetS = (i / lutCount) * totalLength;
    while (rIdx < raw.length - 2 && raw[rIdx + 1].s < targetS) {
      rIdx++;
    }
    const a = raw[rIdx];
    const b = raw[rIdx + 1];
    const span = Math.max(1e-6, b.s - a.s);
    const alpha = Math.max(0, Math.min(1, (targetS - a.s) / span));
    const x = a.x + (b.x - a.x) * alpha;
    const y = a.y + (b.y - a.y) * alpha;
    const z = a.z + (b.z - a.z) * alpha;

    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dLen = Math.hypot(dx, dz) || 1;
    samples.push({ x, y, z, tx: dx / dLen, tz: dz / dLen });
  }

  return { samples, totalLength, closed };
}

const LOOP_LUTS: ArcLengthLut[] = CORRAL_LOOP_CONTROL_POINTS.map(pts =>
  buildArcLengthLut(pts, true, true, 180)
);
const FEEDER_LUTS: ArcLengthLut[] = FEEDER_CONTROL_POINTS.map(pts =>
  buildArcLengthLut(pts, false, false, 140)
);

function sampleLutInto(lut: ArcLengthLut, uRaw: number, out: TrackPoint3D): TrackPoint3D {
  const u = lut.closed
    ? ((uRaw % 1) + 1) % 1
    : Math.max(0, Math.min(1, uRaw));
  const maxIdx = lut.samples.length - 1;
  const f = u * maxIdx;
  const i0 = Math.min(maxIdx - 1, Math.floor(f));
  const alpha = f - i0;
  const a = lut.samples[i0];
  const b = lut.samples[i0 + 1];
  const tx = a.tx + (b.tx - a.tx) * alpha;
  const tz = a.tz + (b.tz - a.tz) * alpha;
  const tLen = Math.hypot(tx, tz) || 1;
  out.x = a.x + (b.x - a.x) * alpha;
  out.y = a.y + (b.y - a.y) * alpha;
  out.z = a.z + (b.z - a.z) * alpha;
  out.tx = tx / tLen;
  out.tz = tz / tLen;
  return out;
}

export function sampleCorralLoopInto(loopIdx: number, u: number, out: TrackPoint3D): TrackPoint3D {
  return sampleLutInto(LOOP_LUTS[loopIdx % LOOP_LUTS.length], u, out);
}

export function sampleCorralLoop(loopIdx: number, u: number): TrackPoint3D {
  return sampleLutInto(LOOP_LUTS[loopIdx % LOOP_LUTS.length], u, { x: 0, y: 0, z: 0, tx: 0, tz: 0 });
}

export function getCorralLoopLength(loopIdx: number): number {
  return LOOP_LUTS[loopIdx % LOOP_LUTS.length].totalLength;
}

export function sampleFeederStreamInto(
  streamIdx: number,
  u: number,
  out: TrackPoint3D
): TrackPoint3D {
  return sampleLutInto(FEEDER_LUTS[streamIdx % FEEDER_LUTS.length], u, out);
}

export function sampleFeederStream(streamIdx: number, u: number): TrackPoint3D {
  return sampleLutInto(FEEDER_LUTS[streamIdx % FEEDER_LUTS.length], u, {
    x: 0,
    y: 0,
    z: 0,
    tx: 0,
    tz: 0
  });
}

export function getFeederStreamLength(streamIdx: number): number {
  return FEEDER_LUTS[streamIdx % FEEDER_LUTS.length].totalLength;
}
