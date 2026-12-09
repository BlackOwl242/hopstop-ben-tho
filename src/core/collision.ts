import { CartEntity } from './types';

export interface OBB2D {
  x: number;
  z: number;
  length: number;
  width: number;
  angle: number;
}

/**
 * Exact 2D Oriented Bounding Box (SAT — Separating Axis Theorem) overlap test
 * supporting arbitrary continuous angles in [0, 2π).
 */
export function testOBBOverlap(a: OBB2D, b: OBB2D, padding = 0): boolean {
  const ca = Math.cos(a.angle);
  const sa = Math.sin(a.angle);
  const cb = Math.cos(b.angle);
  const sb = Math.sin(b.angle);

  const dx = b.x - a.x;
  const dz = b.z - a.z;

  const halfPad = padding * 0.5;
  const hla = a.length * 0.5 + halfPad;
  const hwa = a.width * 0.5 + halfPad;
  const hlb = b.length * 0.5 + halfPad;
  const hwb = b.width * 0.5 + halfPad;

  // Unrolled 4-axis SAT test (uA, vA, uB, vB) -> ZERO heap array allocations on hot tap/sweep loops!
  // Axis 0: (ca, sa)
  let c0 = Math.abs(dx * ca + dz * sa);
  let pA = hla;
  let pB = hlb * Math.abs(cb * ca + sb * sa) + hwb * Math.abs(-sb * ca + cb * sa);
  if (c0 > pA + pB) return false;

  // Axis 1: (-sa, ca)
  c0 = Math.abs(-dx * sa + dz * ca);
  pA = hwa;
  pB = hlb * Math.abs(-cb * sa + sb * ca) + hwb * Math.abs(sb * sa + cb * ca);
  if (c0 > pA + pB) return false;

  // Axis 2: (cb, sb)
  c0 = Math.abs(dx * cb + dz * sb);
  pA = hla * Math.abs(ca * cb + sa * sb) + hwa * Math.abs(-sa * cb + ca * sb);
  pB = hlb;
  if (c0 > pA + pB) return false;

  // Axis 3: (-sb, cb)
  c0 = Math.abs(-dx * sb + dz * cb);
  pA = hla * Math.abs(-ca * sb + sa * cb) + hwa * Math.abs(sa * sb + ca * cb);
  pB = hwb;
  if (c0 > pA + pB) return false;

  return true;
}

/**
 * Checks whether a point (px, pz) falls inside an OBB with optional tap tolerance.
 */
export function pointInsideOBB(px: number, pz: number, box: OBB2D, tolerance = 0.2): boolean {
  const dx = px - box.x;
  const dz = pz - box.z;
  const c = Math.cos(-box.angle);
  const s = Math.sin(-box.angle);
  const localX = dx * c - dz * s;
  const localZ = dx * s + dz * c;
  return (
    Math.abs(localX) <= box.length * 0.5 + tolerance &&
    Math.abs(localZ) <= box.width * 0.5 + tolerance
  );
}

export interface SweepHitResult {
  blocked: boolean;
  reason: 'clear' | 'cart' | 'ice' | 'vine' | 'gate';
  blockerCart: CartEntity | null;
  freeAdvanceDist: number;
}

/**
 * Continuous Swept-OBB Forward Ray Check along the cart's exact nose direction
 * (cos(angle), sin(angle)) across the entire open plaza out to the perimeter road!
 */
export function checkCartExitSweep(
  cart: CartEntity,
  allCarts: CartEntity[],
  moveCount = 0
): SweepHitResult {
  if (cart.iceCount > 0) {
    return { blocked: true, reason: 'ice', blockerCart: null, freeAdvanceDist: 0 };
  }
  if (cart.vineLocked) {
    return { blocked: true, reason: 'vine', blockerCart: null, freeAdvanceDist: 0 };
  }
  if (cart.gatePhase !== 'none') {
    const isEven = moveCount % 2 === 0;
    if ((cart.gatePhase === 'even' && !isEven) || (cart.gatePhase === 'odd' && isEven)) {
      return { blocked: true, reason: 'gate', blockerCart: null, freeAdvanceDist: 0 };
    }
  }

  const sweepDist = 28.0; // Sweeps clear out past the entire plaza perimeter
  const ux = Math.cos(cart.angle);
  const uz = Math.sin(cart.angle);

  // Swept corridor strictly ahead of cart's front bumper (+length/2 .. +length/2 + sweepDist)
  const lateralShrink = Math.min(0.12, cart.width * 0.14); // Scales cleanly for chibi-toy 10x vehicles!
  const corridorHalfW = Math.max(0.18, cart.width * 0.5 - lateralShrink);
  const corridor: OBB2D = {
    x: cart.x + ux * (cart.length * 0.5 + sweepDist * 0.5 + 0.025),
    z: cart.z + uz * (cart.length * 0.5 + sweepDist * 0.5 + 0.025),
    length: sweepDist,
    width: corridorHalfW * 2,
    angle: cart.angle
  };

  let closestBlocker: CartEntity | null = null;
  let minProj = Infinity;

  for (let i = 0; i < allCarts.length; i++) {
    const other = allCarts[i];
    if (other.id === cart.id || other.state !== 'lot') continue;

    // Fast O(1) oriented corridor broadphase: rejects ~95% of non-blocking carts in 4 flops!
    const relX = other.x - cart.x;
    const relZ = other.z - cart.z;
    const otherR = (other.length + other.width) * 0.52;
    const forwardProj = relX * ux + relZ * uz;
    if (forwardProj <= -otherR || forwardProj >= minProj + otherR) continue;
    const lateralDist = Math.abs(-relX * uz + relZ * ux);
    if (lateralDist > corridorHalfW + otherR) continue;

    if (testOBBOverlap(corridor, other, 0)) {
      if (forwardProj < minProj) {
        minProj = forwardProj;
        closestBlocker = other;
      }
    }
  }

  if (closestBlocker) {
    const approxGap = Math.max(0, minProj - (cart.length * 0.5 + closestBlocker.width * 0.5));
    return {
      blocked: true,
      reason: 'cart',
      blockerCart: closestBlocker,
      freeAdvanceDist: approxGap
    };
  }

  return {
    blocked: false,
    reason: 'clear',
    blockerCart: null,
    freeAdvanceDist: sweepDist
  };
}
