import { BUNNY_BREEDS } from '../themes/WorldThemeRegistry';
import { checkCartExitSweep, testOBBOverlap } from './collision';
import {
  CORRAL_CAPACITY,
  CORRAL_ENTRY_ARCHES,
  CORRAL_EXIT_GATES,
  TrackPoint3D,
  clampCorralSafeX,
  clampCorralSafeZ,
  clampInsideCorralSafeZone,
  getCorralLoopLength,
  sampleCorralLoop,
  sampleCorralLoopInto
} from './corralTracks';
import { findBestHintCartId } from './endlessGenerator';
import { getCartDimensions } from './formations';
import {
  BunnyColor,
  CartClass,
  CartEntity,
  CorralBunnyAgent,
  LevelSimulationState,
  Waypoint2D
} from './types';
import {
  getBunnyEvolutionPerks,
  getBunnyEvolutionTier,
  getCartStarPerks
} from './upgradeBonuses';

export const BAY_ROAD_Z = -6.35;
export const BAY_SLANT_ANGLE = -Math.PI * 0.5 - 0.36; // Authentic -21° slanted parking bay!
export const GATE_WORLD_POS = { x: 0, z: -8.05 };

/**
 * Computes the exact 3D world pose of any of the 8 slanted parking bays:
 * Slot 0 = Golden VIP Bay, Slots 1..7 = Normal & '+' Expandable Bays!
 */
export function getSlantedBayWorldPose(bayIndex: number, isVip: boolean): {
  x: number;
  z: number;
  angle: number;
} {
  const spacing = 1.88;
  const startX = -6.58; // 8 slots -> -6.58 to +6.58
  const slotPos = isVip ? 0 : bayIndex + 1;
  return {
    x: startX + slotPos * spacing,
    z: BAY_ROAD_Z,
    angle: BAY_SLANT_ANGLE
  };
}

/**
 * Builds smooth Perimeter Highway Waypoints around the Open Courtyard Plaza
 * so a cart exits along its exact nose vector (cos θ, sin θ) and steers cleanly into its bay!
 */
function buildPerimeterWaypoints(
  cart: CartEntity,
  bayPose: { x: number; z: number; angle: number }
): Waypoint2D[] {
  const ux = Math.cos(cart.angle);
  const uz = Math.sin(cart.angle);

  // Advance along nose ray until reaching open perimeter highway ring
  let exitX = cart.x;
  let exitZ = cart.z;
  for (let d = 0.5; d <= 18; d += 0.5) {
    const tx = cart.x + ux * d;
    const tz = cart.z + uz * d;
    exitX = tx;
    exitZ = tz;
    if (Math.abs(tx) >= 7.35 || tz <= -4.15 || tz >= 8.95) {
      break;
    }
  }

  exitX = Math.max(-7.65, Math.min(7.65, exitX));
  exitZ = Math.max(-4.35, Math.min(9.15, exitZ));

  const wps: Waypoint2D[] = [{ x: exitX, z: exitZ }];

  // Route around outer left or right highway lane if exiting downward or sideways
  if (exitZ > -3.75) {
    const laneX = exitX < 0 ? -7.65 : 7.65;
    wps.push({ x: laneX, z: exitZ });
    wps.push({ x: laneX, z: -4.45 });
  }

  wps.push({ x: bayPose.x + 0.35, z: -4.65 });
  wps.push({ x: bayPose.x, z: bayPose.z, targetAngle: bayPose.angle });
  return wps;
}

export function getActiveAcceptedColor(cart: CartEntity): string {
  if (cart.cartClass === 'rainbow') return 'wildcard';
  if (
    cart.cartClass === 'twin_color' &&
    cart.primaryHalfCap &&
    cart.secondaryColor &&
    (cart.reservedPrimary ?? 0) >= cart.primaryHalfCap
  ) {
    return cart.secondaryColor;
  }
  return cart.color;
}

/**
 * Checks whether `cart` currently has an open seat compartment matching `bunnyCol`.
 * - For `giant_carrier`: EXCLUSIVELY accepts a matching-color Royal Giant Bunny (`isGiant === true`)!
 * - For all other vehicles (including `rainbow`): ONLY accepts normal bunnies (`isGiant === false`)!
 * - For `twin_color`: BOTH painted compartments accept matching normal bunnies in ANY arrival order!
 */
export function canCartAcceptBunny(
  cart: CartEntity,
  bunnyCol: string,
  isGiant = false
): boolean {
  if (cart.reserved >= cart.capacity) return false;
  if (cart.cartClass === 'giant_carrier') {
    return isGiant && cart.color === bunnyCol;
  }
  if (isGiant) return false;
  if (cart.cartClass === 'rainbow') return true;
  if (cart.cartClass === 'twin_color' && cart.primaryHalfCap && cart.secondaryColor) {
    const pCap = cart.primaryHalfCap;
    const sCap = cart.capacity - pCap;
    const resP = cart.reservedPrimary ?? 0;
    const resS = cart.reservedSecondary ?? 0;
    if (bunnyCol === cart.color && resP < pCap) return true;
    if (bunnyCol === cart.secondaryColor && resS < sCap) return true;
    return false;
  }
  return cart.color === bunnyCol;
}

/**
 * Reserves the exact physical seat index (`0 .. capacity-1`) for `bunnyCol` inside `cart`.
 */
export function reserveSeatForBunny(cart: CartEntity, bunnyCol: CartEntity['color']): number {
  if (!cart.loadedSlots || cart.loadedSlots.length !== cart.capacity) {
    cart.loadedSlots = Array.from({ length: cart.capacity }, () => null);
  }
  if (cart.cartClass === 'twin_color' && cart.primaryHalfCap && cart.secondaryColor) {
    const pCap = cart.primaryHalfCap;
    const sCap = cart.capacity - pCap;
    const resP = cart.reservedPrimary ?? 0;
    const resS = cart.reservedSecondary ?? 0;
    if (bunnyCol === cart.color && resP < pCap) {
      cart.reservedPrimary = resP + 1;
      cart.reserved++;
      return resP;
    }
    if (bunnyCol === cart.secondaryColor && resS < sCap) {
      cart.reservedSecondary = resS + 1;
      cart.reserved++;
      return pCap + resS;
    }
  }
  const seatIdx = cart.reserved;
  cart.reserved++;
  return seatIdx;
}

export function getCartAcceptedColorList(cart: CartEntity): string[] {
  if (cart.reserved >= cart.capacity) return [];
  if (cart.cartClass === 'rainbow') return ['wildcard'];
  if (cart.cartClass === 'twin_color' && cart.primaryHalfCap && cart.secondaryColor) {
    const out: string[] = [];
    if ((cart.reservedPrimary ?? 0) < cart.primaryHalfCap) out.push(cart.color);
    if ((cart.reservedSecondary ?? 0) < cart.capacity - cart.primaryHalfCap) {
      out.push(cart.secondaryColor);
    }
    return out;
  }
  return [cart.color];
}

export interface TapOutcome {
  accepted: boolean;
  soundEvent:
    | 'dispatch'
    | 'rotate_group'
    | 'emergency_dispatch'
    | 'blocked_cart'
    | 'blocked_ice'
    | 'blocked_vine'
    | 'blocked_gate'
    | 'bays_full'
    | 'vip_lift'
    | 'magnet_clear'
    | 'none';
}

/**
 * Rotates all active linked `isRotator` lot carts simultaneously by +90° (+π/2),
 * verifying zero OBB overlap so rotated vehicles never clip into neighbors.
 */
function rotateLinkedRotators90(state: LevelSimulationState, excludeCartId: number): number {
  let rotated = 0;
  for (let i = 0; i < state.carts.length; i++) {
    const c = state.carts[i];
    if (c.state !== 'lot' || !c.isRotator || c.id === excludeCartId) continue;
    const nextAngle = (c.angle + Math.PI * 0.5) % (Math.PI * 2);
    const probe = { x: c.x, z: c.z, length: c.length, width: c.width, angle: nextAngle };
    let overlaps = false;
    for (let j = 0; j < state.carts.length; j++) {
      const o = state.carts[j];
      if (o.state !== 'lot' || o.id === c.id) continue;
      if (testOBBOverlap(probe, o, 0.06)) {
        overlaps = true;
        break;
      }
    }
    if (!overlaps) {
      c.angle = nextAngle;
      c.bounceY = 0.28;
      rotated++;
    } else {
      // Fallback 180° flip (exact same footprint) if a neighbor moved right alongside
      c.angle = (c.angle + Math.PI) % (Math.PI * 2);
      c.bounceY = 0.24;
      rotated++;
    }
  }
  return rotated;
}

/**
 * Pulls up to `needed` matching bunnies toward the front of `state.queue` / corral
 * when an Emergency Priority vehicle is rescued so they rush straight aboard!
 */
function surgeMatchingBunniesForEmergency(state: LevelSimulationState, cart: CartEntity): void {
  const needed = Math.max(0, cart.capacity - cart.reserved);
  if (needed === 0 || state.queue.length === 0) return;
  const corralCap = state.corralCapacity ?? CORRAL_CAPACITY;
  let alreadyInCorral = 0;
  const scanFront = Math.min(corralCap, state.queue.length);
  for (let i = 0; i < scanFront; i++) {
    if (canCartAcceptBunny(cart, state.queue[i])) alreadyInCorral++;
  }
  let toPull = Math.max(0, needed - alreadyInCorral);
  if (toPull === 0) return;

  const pulled: BunnyColor[] = [];
  for (let i = scanFront; i < state.queue.length && toPull > 0; i++) {
    if (canCartAcceptBunny(cart, state.queue[i])) {
      pulled.push(state.queue[i]);
      state.queue.splice(i, 1);
      i--;
      toPull--;
    }
  }
  if (pulled.length > 0) {
    state.queue.unshift(...pulled);
    state.corralBunnies = [];
    ensureCorralStateSynced(state);
  }
}

export function handleTapCart(state: LevelSimulationState, cartId: number): TapOutcome {
  if (state.phase !== 'playing') return { accepted: false, soundEvent: 'none' };
  const cart = state.carts.find(c => c.id === cartId);
  if (!cart) return { accepted: false, soundEvent: 'none' };

  state.hintCartId = null;

  // 1. Targeted Booster: VIP Balloon/Drone Lift (works on ANY lot cart, even blocked/frozen!)
  if (state.targetingBooster === 'vip') {
    if (cart.state !== 'lot') return { accepted: false, soundEvent: 'none' };
    state.targetingBooster = null;
    cart.iceCount = 0;
    cart.vineLocked = false;
    cart.mystery = false;
    cart.gatePhase = 'none';
    if (cart.isEmergency) cart.emergencyMovesLeft = 0;
    const vipPose = getSlantedBayWorldPose(0, true);
    cart.state = 'docked';
    cart.isVipBay = true;
    cart.x = vipPose.x;
    cart.z = vipPose.z;
    cart.angle = vipPose.angle;
    state.vipBay = cart;
    triggerKeyAndMysteryReveals(state, cart);
    tryFlushSpawners(state);
    state.statusMessage = `Khinh Khí Cầu VIP đã đưa xe ${BUNNY_BREEDS[cart.color].viName} vào Ô VIP!`;
    return { accepted: true, soundEvent: 'vip_lift' };
  }

  // 2. Targeted Booster: Carrot Magnet Instant Fill & Clear!
  if (state.targetingBooster === 'magnet') {
    if (cart.state !== 'lot' && cart.state !== 'docked') {
      return { accepted: false, soundEvent: 'none' };
    }
    state.targetingBooster = null;
    if (cart.isEmergency) cart.emergencyMovesLeft = 0;
    instantMagnetFillCart(state, cart);
    return { accepted: true, soundEvent: 'magnet_clear' };
  }

  // Normal tap requires cart in lot
  if (cart.state !== 'lot') return { accepted: false, soundEvent: 'none' };

  const sweep = checkCartExitSweep(cart, state.carts, state.moveCount);
  if (sweep.blocked) {
    // LINKED 90° ROTATOR CARS ('↻'): tapping a geometrically blocked rotator spins ALL linked rotators +90°!
    if (cart.isRotator && sweep.reason === 'cart') {
      const spun = rotateLinkedRotators90(state, -1);
      state.statusMessage = `↻ Đã xoay đồng loạt ${spun} xe xoay chiều thêm 90°!`;
      return { accepted: true, soundEvent: 'rotate_group' };
    }

    cart.shakeTimer = 1.0;
    if (sweep.blockerCart) sweep.blockerCart.shakeTimer = 0.7;

    if (sweep.reason === 'ice') {
      state.statusMessage = `Xe đang kẹt băng, chờ thêm ${cart.iceCount} chuyến rời bến là tự tan.`;
      return { accepted: false, soundEvent: 'blocked_ice' };
    }
    if (sweep.reason === 'vine') {
      state.statusMessage = `Dây leo quấn chặt rồi. Cho xe gắn chìa khóa vàng chạy trước để mở.`;
      return { accepted: false, soundEvent: 'blocked_vine' };
    }
    if (sweep.reason === 'gate') {
      state.statusMessage = `Thanh chắn đang hạ, đi thêm 1 lượt khác là barie tự nâng.`;
      return { accepted: false, soundEvent: 'blocked_gate' };
    }
    state.statusMessage = `Vướng xe phía trước mũi rồi. Dọn xe chắn đường ra trước đã.`;
    return { accepted: false, soundEvent: 'blocked_cart' };
  }

  const freeBayIdx = state.bays.findIndex(b => b === null);
  if (freeBayIdx === -1) {
    cart.shakeTimer = 0.6;
    state.statusMessage = `Kín cả 4 ô đón rồi. Chờ một chuyến đầy thỏ chạy đi hoặc mở thêm ô bên cạnh.`;
    return { accepted: false, soundEvent: 'bays_full' };
  }

  // Save compact Undo snapshot in a single pass (only active mystery/rotator/emergency carts!)
  const wasMysteryStates: Array<{ id: number; mystery: boolean }> = [];
  const wasRotatorAngles: Array<{ id: number; angle: number }> = [];
  const wasEmergencyTimers: Array<{ id: number; left: number }> = [];
  for (let i = 0; i < state.carts.length; i++) {
    const c = state.carts[i];
    if (c.state !== 'lot') continue;
    if (c.mystery) wasMysteryStates.push({ id: c.id, mystery: true });
    if (c.isRotator) wasRotatorAngles.push({ id: c.id, angle: c.angle });
    if (c.isEmergency) wasEmergencyTimers.push({ id: c.id, left: c.emergencyMovesLeft ?? 0 });
  }
  state.undoStack.push({
    cartId: cart.id,
    wasMysteryStates,
    wasRotatorAngles,
    wasEmergencyTimers,
    moveCountBefore: state.moveCount
  });
  if (state.undoStack.length > 5) state.undoStack.shift();

  cart.mystery = false;
  cart.state = 'driving';
  cart.bayIndex = freeBayIdx;
  state.bays[freeBayIdx] = cart;
  state.moveCount++;

  // If a linked rotator cart dispatches, spin ALL OTHER remaining linked rotator lot carts +90° together!
  let spunOthers = 0;
  if (cart.isRotator) {
    spunOthers = rotateLinkedRotators90(state, cart.id);
  }

  // Tick down optional bonus coin timers & priority Emergency countdowns
  let expiredEmergency: CartEntity | null = null;
  state.carts.forEach(c => {
    if (c.state === 'lot' && c.bonusMovesLeft > 0) c.bonusMovesLeft--;
    if (c.state === 'lot' && c.isEmergency && (c.emergencyMovesLeft ?? 0) > 0) {
      c.emergencyMovesLeft = Math.max(0, (c.emergencyMovesLeft ?? 1) - 1);
      if (c.emergencyMovesLeft === 0) {
        expiredEmergency = c;
      }
    }
  });

  if (cart.bonusMovesLeft > 0) {
    state.coinsEarnedInLevel += 25;
    cart.bonusMovesLeft = 0;
  }

  const bayPose = getSlantedBayWorldPose(freeBayIdx, false);
  cart.waypoints = buildPerimeterWaypoints(cart, bayPose);

  triggerKeyAndMysteryReveals(state, cart);
  tryFlushSpawners(state);

  if (cart.isEmergency) {
    cart.emergencyMovesLeft = 0;
    surgeMatchingBunniesForEmergency(state, cart);
    state.statusMessage = `Xe Khẩn Cấp ${BUNNY_BREEDS[cart.color].viName} lên bến ưu tiên! Đàn thỏ đang chạy thẳng tới cổng!`;
    return { accepted: true, soundEvent: 'emergency_dispatch' };
  }

  if (expiredEmergency) {
    (expiredEmergency as CartEntity).shakeTimer = 1.0;
    state.phase = 'overflow_failed';
    state.statusMessage = `Xe khẩn cấp đã hết lượt chờ! Hãy ưu tiên mở đường cho xe có đèn còi trước.`;
    return { accepted: true, soundEvent: 'blocked_cart' };
  }

  if (spunOthers > 0) {
    state.statusMessage = `Xe đã ra bến & xoay đồng loạt ${spunOthers} xe xoay chiều còn lại thêm 90°!`;
    return { accepted: true, soundEvent: 'rotate_group' };
  }

  state.statusMessage = `Đã điều xe ${BUNNY_BREEDS[cart.color].viName} (${cart.capacity} chỗ) lên Ô Đón #${freeBayIdx + 1}!`;
  return { accepted: true, soundEvent: 'dispatch' };
}

function triggerKeyAndMysteryReveals(state: LevelSimulationState, dispatched: CartEntity): void {
  if (dispatched.hasKey) {
    dispatched.hasKey = false;
    const locked = state.carts.find(c => c.state === 'lot' && c.vineLocked);
    if (locked) {
      locked.vineLocked = false;
      locked.bounceY = 0.45;
      state.statusMessage = `Chìa Khóa Cà Rốt Vàng đã mở dây leo cho xe ${BUNNY_BREEDS[locked.color].viName}!`;
    }
  }

  // Reveal any Mystery '?' cart whose exit path is now clear or immediately adjacent!
  for (let i = 0; i < state.carts.length; i++) {
    const c = state.carts[i];
    if (c.state !== 'lot' || !c.mystery) continue;
    const dx = c.x - dispatched.lotX;
    const dz = c.z - dispatched.lotZ;
    const near = dx * dx + dz * dz < 1.65 * 1.65;
    if (near || !checkCartExitSweep(c, state.carts, state.moveCount).blocked) {
      c.mystery = false;
      c.bounceY = 0.3;
    }
  }
}

function tryFlushSpawners(state: LevelSimulationState): void {
  // Compute true board scale using each cart's own canonical length (fixes 5.20m mega_train inflating spawner scale!)
  const refCart = state.carts[0];
  const refCanonLen = refCart ? getCartDimensions(refCart.cartClass, 1.0).length : 1.92;
  const refScale = refCart ? Math.max(0.38, Math.min(0.75, refCart.length / Math.max(0.5, refCanonLen))) : 0.56;
  state.spawners.forEach(sp => {
    if (sp.queue.length === 0) return;
    const nextSpec = sp.queue[0];
    const dims = getCartDimensions(nextSpec.cartClass, refScale);
    const probe = {
      x: sp.spawnX,
      z: sp.spawnZ,
      length: dims.length,
      width: dims.width,
      angle: sp.spawnAngle
    };
    const occupied = state.carts.some(c => c.state === 'lot' && testOBBOverlap(probe, c, 0.12));
    if (!occupied) {
      sp.queue.shift();
      const newId = state.carts.reduce((m, c) => Math.max(m, c.id), 0) + 1;
      state.carts.push({
        id: newId,
        cartClass: nextSpec.cartClass,
        color: nextSpec.color,
        capacity: nextSpec.capacity,
        loaded: 0,
        reserved: 0,
        x: sp.spawnX,
        z: sp.spawnZ,
        length: dims.length,
        width: dims.width,
        angle: sp.spawnAngle,
        lotX: sp.spawnX,
        lotZ: sp.spawnZ,
        lotAngle: sp.spawnAngle,
        state: 'lot',
        bayIndex: -1,
        isVipBay: false,
        waypoints: [],
        mystery: false,
        iceCount: 0,
        vineLocked: false,
        hasKey: false,
        gatePhase: 'none',
        bonusMovesLeft: 0,
        spawnerId: sp.id,
        shakeTimer: 0,
        bounceY: 0.35
      });
    }
  });
}

/**
 * Pigeonhole-Principle Invariant Guard for Wildcard (`rainbow`) Carts:
 * When a `rainbow` cart boards a bunny of color `pickedCol`, if remaining `pickedCol` bunnies
 * would drop below remaining non-rainbow `pickedCol` seats, convert 1 surplus bunny at the far
 * tail of `state.queue` (deep in the village burrow) into `pickedCol` so 100% solvability holds!
 */
function rebalanceQueueAfterWildcard(state: LevelSimulationState, pickedCol: BunnyColor): void {
  const neededByColor: Record<string, number> = {};
  for (const c of state.carts) {
    if (
      c.state === 'departing' ||
      c.state === 'departed' ||
      c.cartClass === 'rainbow' ||
      c.cartClass === 'giant_carrier'
    ) {
      continue;
    }
    if (c.cartClass === 'twin_color' && c.primaryHalfCap && c.secondaryColor) {
      const remP = Math.max(0, c.primaryHalfCap - (c.reservedPrimary ?? 0));
      const remS = Math.max(0, c.capacity - c.primaryHalfCap - (c.reservedSecondary ?? 0));
      neededByColor[c.color] = (neededByColor[c.color] ?? 0) + remP;
      neededByColor[c.secondaryColor] = (neededByColor[c.secondaryColor] ?? 0) + remS;
    } else {
      const rem = Math.max(0, c.capacity - c.reserved);
      neededByColor[c.color] = (neededByColor[c.color] ?? 0) + rem;
    }
  }
  for (const sp of state.spawners) {
    for (const q of sp.queue) {
      if (q.cartClass !== 'rainbow') {
        neededByColor[q.color] = (neededByColor[q.color] ?? 0) + q.capacity;
      }
    }
  }

  const queueCounts: Record<string, number> = {};
  for (const col of state.queue) {
    queueCounts[col] = (queueCounts[col] ?? 0) + 1;
  }

  if ((queueCounts[pickedCol] ?? 0) >= (neededByColor[pickedCol] ?? 0)) {
    return;
  }

  // Convert 1 surplus bunny from the back of the queue (outside the visible corral!) into `pickedCol`
  for (let i = state.queue.length - 1; i >= 0; i--) {
    const cand = state.queue[i];
    if (cand !== pickedCol && (queueCounts[cand] ?? 0) > (neededByColor[cand] ?? 0)) {
      state.queue[i] = pickedCol;
      return;
    }
  }
}

function instantMagnetFillCart(state: LevelSimulationState, cart: CartEntity): void {
  if (cart.cartClass === 'giant_carrier') {
    const giant = (state.giantBunnies ?? []).find(
      g => g.state === 'corral' && canCartAcceptBunny(cart, g.color, true)
    );
    if (giant) {
      giant.state = 'seated';
      giant.targetCartId = cart.id;
      const sIdx = reserveSeatForBunny(cart, giant.color);
      if (cart.loadedSlots) cart.loadedSlots[sIdx] = giant.color;
      cart.loaded = 1;
      state.boardedBunniesCount++;
      state.coinsEarnedInLevel += 35;
    }
    if (cart.isVipBay) state.vipBay = null;
    else if (cart.bayIndex >= 0) state.bays[cart.bayIndex] = null;
    cart.state = 'departed';
    state.departedCarts++;
    thawIceOnDeparture(state);
    triggerKeyAndMysteryReveals(state, cart);
    tryFlushSpawners(state);
    state.statusMessage = `Nam Châm đã đón Thỏ Khổng Lồ lên Xe Ngai Hoàng Gia! +35 Xu thưởng!`;
    return;
  }
  const needed = cart.capacity - cart.reserved;
  for (let k = 0; k < needed; k++) {
    const idx = state.queue.findIndex(col => canCartAcceptBunny(cart, col));
    if (idx !== -1 && state.queue.length > 0) {
      const pickedCol = state.queue[idx];
      state.queue.splice(idx, 1);
      const sIdx = reserveSeatForBunny(cart, pickedCol);
      if (cart.loadedSlots) cart.loadedSlots[sIdx] = pickedCol;
      cart.loaded++;
      state.boardedBunniesCount++;
    }
  }
  if (cart.isVipBay) state.vipBay = null;
  else if (cart.bayIndex >= 0) state.bays[cart.bayIndex] = null;

  cart.state = 'departed';
  state.departedCarts++;
  state.coinsEarnedInLevel += cart.capacity * 2;
  state.corralBunnies = [];
  ensureCorralStateSynced(state);
  thawIceOnDeparture(state);
  triggerKeyAndMysteryReveals(state, cart);
  tryFlushSpawners(state);
  state.statusMessage = `Nam Châm Cà Rốt đã hút đầy ${cart.capacity} thỏ và cho xe xuất bến!`;
}

function thawIceOnDeparture(state: LevelSimulationState): void {
  state.carts.forEach(c => {
    if (c.state === 'lot' && c.iceCount > 0) {
      c.iceCount--;
      if (c.iceCount === 0) c.bounceY = 0.35;
    }
  });
}

// --- IN-GAME BOOSTERS & RECOVERY ACTIONS ---

export function applyArrangeBooster(state: LevelSimulationState): boolean {
  if (state.queue.length === 0) return false;
  const activeDocked = [
    state.vipBay,
    ...state.bays,
    ...state.overflowBuffer
  ].filter((c): c is CartEntity => c !== null && c.reserved < c.capacity);

  let targetColors: string[] = [];
  if (activeDocked.length > 0) {
    targetColors = activeDocked
      .flatMap(c => getCartAcceptedColorList(c))
      .filter(col => col !== 'wildcard');
  }
  if (targetColors.length === 0) {
    const bestId = findBestHintCartId(state);
    const bestCart = state.carts.find(c => c.id === bestId);
    if (bestCart) targetColors = [bestCart.color];
  }
  if (targetColors.length === 0) targetColors = [state.queue[0]];

  const primarySet = new Set(targetColors);
  const frontWave = state.queue.filter(col => primarySet.has(col));
  const restWave = state.queue.filter(col => !primarySet.has(col));
  state.queue = [...frontWave, ...restWave];
  state.corralBunnies = [];
  ensureCorralStateSynced(state);
  state.phase = 'playing';
  state.statusMessage = `📯 Arrange: Đã gọi toàn bộ thỏ trùng màu từ 3 hướng vào thẳng Chuồng Chung sát Cổng Ra!`;
  return true;
}

/**
 * Smart Color-Conserving Jumble:
 * Permutes colors strictly within equal-capacity single-color cart equivalence classes
 * so Total Seats(color) === Total Queue Bunnies(color) is 100% INVARIANT!
 */
export function applyJumbleBooster(state: LevelSimulationState): boolean {
  const eligible = state.carts.filter(
    c =>
      c.state === 'lot' &&
      c.cartClass !== 'twin_color' &&
      c.cartClass !== 'rainbow' &&
      c.cartClass !== 'giant_carrier'
  );
  if (eligible.length < 2) return false;

  const groupsByCap = new Map<number, CartEntity[]>();
  eligible.forEach(c => {
    const arr = groupsByCap.get(c.capacity) ?? [];
    arr.push(c);
    groupsByCap.set(c.capacity, arr);
  });

  const desiredFront = state.queue[0];
  groupsByCap.forEach(group => {
    if (group.length < 2) return;
    const cols = group.map(g => g.color);
    cols.unshift(cols.pop()!); // Guaranteed cycle change

    // Bring front bunny color onto an unblocked outer cart whenever available!
    const wantIdx = cols.indexOf(desiredFront);
    const openIdx = group.findIndex(
      g => !checkCartExitSweep(g, state.carts, state.moveCount).blocked
    );
    if (wantIdx !== -1 && openIdx !== -1) {
      const tmp = cols[openIdx];
      cols[openIdx] = cols[wantIdx];
      cols[wantIdx] = tmp;
    }

    group.forEach((g, idx) => {
      g.color = cols[idx];
      g.mystery = false;
      g.bounceY = 0.32;
    });
  });

  state.statusMessage = `🔮 Jumble: Đã tráo màu đàn xe thông minh (bảo toàn 100% số ghế mỗi màu)!`;
  return true;
}

export function applyUndoMove(state: LevelSimulationState): boolean {
  const snap = state.undoStack.pop();
  if (!snap) {
    state.statusMessage = `Chưa có xe nào vừa gọi để Hoàn Tác!`;
    return false;
  }
  const cart = state.carts.find(c => c.id === snap.cartId);
  if (!cart || cart.reserved > 0 || (cart.state !== 'driving' && cart.state !== 'docked')) {
    state.statusMessage = `Chỉ có thể Hoàn Tác xe chưa đón chú thỏ nào lên ghế!`;
    return false;
  }

  if (cart.bayIndex >= 0 && state.bays[cart.bayIndex]?.id === cart.id) {
    state.bays[cart.bayIndex] = null;
  }
  cart.state = 'lot';
  cart.bayIndex = -1;
  cart.waypoints = [];
  cart.x = cart.lotX;
  cart.z = cart.lotZ;
  cart.angle = cart.lotAngle;
  state.moveCount = snap.moveCountBefore;
  state.phase = 'playing';

  snap.wasMysteryStates.forEach(ms => {
    const target = state.carts.find(c => c.id === ms.id);
    if (target && target.state === 'lot') target.mystery = ms.mystery;
  });
  snap.wasRotatorAngles?.forEach(ra => {
    const target = state.carts.find(c => c.id === ra.id);
    if (target && target.state === 'lot') target.angle = ra.angle;
  });
  snap.wasEmergencyTimers?.forEach(et => {
    const target = state.carts.find(c => c.id === et.id);
    if (target && target.state === 'lot') target.emergencyMovesLeft = et.left;
  });

  state.statusMessage = `↩️ Đã đưa xe quay lại vị trí ban đầu trong sân!`;
  return true;
}

export function unlockExtraPlusBay(state: LevelSimulationState): boolean {
  if (state.unlockedPlusBays >= 3) return false;
  state.unlockedPlusBays++;
  state.bays.push(null);
  state.phase = 'playing';
  state.statusMessage = `➕ Đã mở thêm Ô Đón Phụ #${4 + state.unlockedPlusBays}!`;
  return true;
}

/** Apply an earned extra-bay reward only to the same active level. */
export function claimRewardedExtraBay(
  requestedState: LevelSimulationState,
  currentState: LevelSimulationState,
  rewarded: boolean
): boolean {
  if (!rewarded || requestedState !== currentState || currentState.phase !== 'playing') return false;
  return unlockExtraPlusBay(currentState);
}

export function applySecondChanceRevive(state: LevelSimulationState): void {
  // Move up to 2 clogging bays to the VIP/Overflow side buffer + sort queue!
  let moved = 0;
  for (let i = state.bays.length - 1; i >= 0 && moved < 2; i--) {
    const b = state.bays[i];
    if (b && b.state === 'docked') {
      state.bays[i] = null;
      b.bayIndex = -1;
      state.overflowBuffer.push(b);
      moved++;
    }
  }
  if (state.unlockedPlusBays < 3) {
    state.unlockedPlusBays++;
    state.bays.push(null);
  }
  // Reset any expired or urgent Emergency siren timers (+8 moves) so Revive rescues cleanly!
  for (let i = 0; i < state.carts.length; i++) {
    const c = state.carts[i];
    if (c.state === 'lot' && c.isEmergency && (c.emergencyMovesLeft ?? 0) <= 3) {
      c.emergencyMovesLeft = 8;
    }
  }
  applyArrangeBooster(state);
  state.phase = 'playing';
  state.statusMessage = `Đã cứu nguy dời ${moved} xe sang làn phụ & gọi thỏ trùng màu lên cổng!`;
}

// --- COHESIVE 3-SPECIES FLOCK CORRAL ("CHUỒNG CHUNG") SYNCHRONIZATION & SIMULATION ---

const FLOCK_PACE_MPS = 4.25;
const FLOCK_ROW_GAP_U = 0.038;
const FLOCK_PAIR_SPREAD = 0.22;

let nextCorralUid = 1;

const ALL_BUNNY_COLORS: readonly BunnyColor[] = ['red', 'blue', 'yellow', 'green', 'purple', 'orange'];
const _trackScratch: [CorralBunnyAgent[], CorralBunnyAgent[], CorralBunnyAgent[]] = [[], [], []];

/**
 * Permanently locks every bunny species in the level onto a dedicated, immutable outer bridge
 * & corral track (`0 = West`, `1 = Center`, `2 = East`) so feeder parades NEVER jump sideways
 * from one bridge to another when a color clears out of the corral or boosters reorder the queue!
 */
function ensurePermanentSpeciesTrackMap(state: LevelSimulationState): Partial<Record<BunnyColor, 0 | 1 | 2>> {
  if (!state.corralFlockMap) {
    state.corralFlockMap = {};
  }
  const map = state.corralFlockMap;
  let assignedCount = 0;
  for (let i = 0; i < ALL_BUNNY_COLORS.length; i++) {
    if (map[ALL_BUNNY_COLORS[i]] !== undefined) assignedCount++;
  }
  if (assignedCount >= ALL_BUNNY_COLORS.length) return map;

  // Assign colors actually present in this level in first-appearance order across Bridges 0, 1, 2
  const seenQueue = state.queue;
  let nextSlot = assignedCount;
  for (let i = 0; i < seenQueue.length && nextSlot < ALL_BUNNY_COLORS.length; i++) {
    const col = seenQueue[i];
    if (map[col] === undefined) {
      map[col] = (nextSlot % 3) as 0 | 1 | 2;
      nextSlot++;
    }
  }
  // Fill any remaining palette colors deterministically so lookup is always O(1) defined
  for (let i = 0; i < ALL_BUNNY_COLORS.length; i++) {
    const col = ALL_BUNNY_COLORS[i];
    if (map[col] === undefined) {
      map[col] = (nextSlot % 3) as 0 | 1 | 2;
      nextSlot++;
    }
  }
  return map;
}

function resolveFlockTrackForColor(state: LevelSimulationState, color: BunnyColor): 0 | 1 | 2 {
  const map = ensurePermanentSpeciesTrackMap(state);
  return map[color] ?? ((colorSlotIndex(color) % 3) as 0 | 1 | 2);
}

function compareFlockAgents(a: CorralBunnyAgent, b: CorralBunnyAgent): number {
  if (a.color !== b.color) return a.color < b.color ? -1 : 1;
  return a.uid - b.uid;
}

function reconcileCorralFlocks(state: LevelSimulationState): void {
  if (!state.corralFlockU) {
    state.corralFlockU = [0.06, 0.39, 0.72];
  }
  ensurePermanentSpeciesTrackMap(state);
  const corral = state.corralBunnies ?? [];

  // Assign contiguous 2-abreast formation ranks per track, keeping each species permanently on its bridge!
  _trackScratch[0].length = 0;
  _trackScratch[1].length = 0;
  _trackScratch[2].length = 0;
  for (let i = 0; i < corral.length; i++) {
    const b = corral[i];
    const track = resolveFlockTrackForColor(state, b.color);
    b.loopIndex = track;
    b.speedMetersPerSec = FLOCK_PACE_MPS;
    _trackScratch[track].push(b);
  }

  for (let t = 0; t < 3; t++) {
    const group = _trackScratch[t];
    if (group.length > 1) {
      group.sort(compareFlockAgents);
    }
    for (let r = 0; r < group.length; r++) {
      group[r].flockRank = r;
      group[r].laneJitter = r % 2 === 0 ? -FLOCK_PAIR_SPREAD : FLOCK_PAIR_SPREAD;
    }
  }
}

function spawnCohesiveFlockAgent(
  state: LevelSimulationState,
  color: BunnyColor,
  rankOnTrack: number
): CorralBunnyAgent {
  if (!state.corralFlockU) {
    state.corralFlockU = [0.06, 0.39, 0.72];
  }
  const track = resolveFlockTrackForColor(state, color);
  const row = Math.floor(rankOnTrack / 2);
  const colSide = rankOnTrack % 2 === 0 ? -1 : 1;
  const jitter = colSide * FLOCK_PAIR_SPREAD;
  const u = (((state.corralFlockU[track] - row * FLOCK_ROW_GAP_U) % 1) + 1) % 1;
  const pt = sampleCorralLoop(track, u);
  const gateTaper = pt.z > -9.1 && Math.abs(pt.x) < 1.35 ? 0.25 : 1.0;
  const [sx, sz] = clampInsideCorralSafeZone(
    pt.x - pt.tz * jitter * gateTaper,
    pt.z + pt.tx * jitter * gateTaper
  );

  return {
    uid: nextCorralUid++,
    color,
    loopIndex: track,
    u,
    speedMetersPerSec: FLOCK_PACE_MPS,
    laneJitter: jitter,
    flockRank: rankOnTrack,
    entryProgress: 1,
    entryStartX: sx,
    entryStartZ: sz,
    x: sx,
    y: pt.y,
    z: sz,
    yaw: -Math.atan2(pt.tz, pt.tx)
  };
}

const _colorDiffScratch = new Int32Array(6);

function colorSlotIndex(c: BunnyColor): number {
  switch (c) {
    case 'red':
      return 0;
    case 'blue':
      return 1;
    case 'yellow':
      return 2;
    case 'green':
      return 3;
    case 'purple':
      return 4;
    case 'orange':
      return 5;
  }
}

function multisetMatchesSlice(
  agents: CorralBunnyAgent[],
  queue: BunnyColor[],
  count: number
): boolean {
  if (agents.length !== count) return false;
  _colorDiffScratch[0] = 0;
  _colorDiffScratch[1] = 0;
  _colorDiffScratch[2] = 0;
  _colorDiffScratch[3] = 0;
  _colorDiffScratch[4] = 0;
  _colorDiffScratch[5] = 0;
  for (let i = 0; i < count; i++) {
    _colorDiffScratch[colorSlotIndex(queue[i])]++;
    _colorDiffScratch[colorSlotIndex(agents[i].color)]--;
  }
  return (
    _colorDiffScratch[0] === 0 &&
    _colorDiffScratch[1] === 0 &&
    _colorDiffScratch[2] === 0 &&
    _colorDiffScratch[3] === 0 &&
    _colorDiffScratch[4] === 0 &&
    _colorDiffScratch[5] === 0
  );
}

/**
 * Ensures `state.corralBunnies` (the active 3-species flocks circulating inside the Shared Corral)
 * stays 100% synchronized with the front `Math.min(CORRAL_CAPACITY, state.queue.length)`
 * bunnies of `state.queue`, grouped cleanly onto 3 dedicated non-crossing promenade tracks!
 */
export function ensureCorralStateSynced(state: LevelSimulationState): void {
  if (!state.streamScrollOffsets) {
    state.streamScrollOffsets = [0, 0, 0];
  }
  if (!state.streamExitedCounts) {
    state.streamExitedCounts = [0, 0, 0];
  }
  if (!state.corralFlockU) {
    state.corralFlockU = [0.06, 0.39, 0.72];
  }
  ensurePermanentSpeciesTrackMap(state);
  const activeCap = state.corralCapacity ?? CORRAL_CAPACITY;
  const targetCount = Math.min(activeCap, state.queue.length);
  if (!state.corralBunnies) {
    state.corralBunnies = [];
  }
  if (multisetMatchesSlice(state.corralBunnies, state.queue, targetCount)) {
    return;
  }

  // Partition opening slice by species onto their permanent Tracks 0 (West), 1 (Center), 2 (East)!
  state.corralBunnies = [];
  const trackRankCounts: [number, number, number] = [0, 0, 0];

  // Assign opening species in exact first-appearance order so S0->West, S1->Center, S2->East
  for (let i = 0; i < targetCount; i++) {
    const col = state.queue[i];
    const track = resolveFlockTrackForColor(state, col);
    const rank = trackRankCounts[track]++;
    state.corralBunnies.push(spawnCohesiveFlockAgent(state, col, rank));
  }
  reconcileCorralFlocks(state);
}

// --- FRAME-BY-FRAME SIMULATION STEP ---

export interface StepEvents {
  bunnySeatedPitchIndex: number | null; // Triggers ascending C5..C7 musical chime!
  cartDeparted: boolean;
  levelWon: boolean;
  levelOverflowed: boolean;
}

let nextFlyingId = 1;
const gateCooldowns = [0, 0, 0];
let comboPitchCounter = 0;
let comboResetTimer = 0;

// Pre-allocated hot-loop scratch objects -> ZERO per-frame heap allocations in stepSimulation!
const _stepEvents: StepEvents = {
  bunnySeatedPitchIndex: null,
  cartDeparted: false,
  levelWon: false,
  levelOverflowed: false
};
const _samplePt: TrackPoint3D = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
const _dockedScratch: CartEntity[] = [];

function collectAcceptingDockedCarts(state: LevelSimulationState, out: CartEntity[]): number {
  out.length = 0;
  if (state.vipBay && state.vipBay.state === 'docked' && state.vipBay.reserved < state.vipBay.capacity) {
    out.push(state.vipBay);
  }
  for (let i = 0; i < state.bays.length; i++) {
    const b = state.bays[i];
    if (b && b.state === 'docked' && b.reserved < b.capacity) {
      out.push(b);
    }
  }
  for (let i = 0; i < state.overflowBuffer.length; i++) {
    const o = state.overflowBuffer[i];
    if (o && o.state === 'docked' && o.reserved < o.capacity) {
      out.push(o);
    }
  }
  return out.length;
}

export function stepSimulation(
  state: LevelSimulationState,
  dt: number,
  upgrades?: {
    cartStars?: Record<CartClass, 1 | 2 | 3>;
    sanctuaryZones?: Record<string, number>;
  }
): StepEvents {
  _stepEvents.bunnySeatedPitchIndex = null;
  _stepEvents.cartDeparted = false;
  _stepEvents.levelWon = false;
  _stepEvents.levelOverflowed = false;

  if (state.phase === 'won') return _stepEvents;

  ensureCorralStateSynced(state);

  if (state.moveCount === 0 && state.flyingBunnies.length === 0) {
    for (let g = 0; g < gateCooldowns.length; g++) {
      if (gateCooldowns[g] > 0) gateCooldowns[g] = 0;
    }
  }

  comboResetTimer -= dt;
  if (comboResetTimer <= 0) comboPitchCounter = 0;

  // Smoothly decay scroll animation offsets for the 3 Outer Feeder Streams (West, North, East)
  if (state.streamScrollOffsets) {
    for (let s = 0; s < 3; s++) {
      if (state.streamScrollOffsets[s] > 0) {
        state.streamScrollOffsets[s] = Math.max(0, state.streamScrollOffsets[s] - dt * 3.8);
      }
    }
  }

  // 1. Advance the 3 Unified Species Flock Clocks (`West`, `Center`, `East`) so every species hops together!
  if (!state.corralFlockU) {
    state.corralFlockU = [0.06, 0.39, 0.72];
  }
  for (let t = 0; t < 3; t++) {
    const loopLen = getCorralLoopLength(t);
    state.corralFlockU[t] = (state.corralFlockU[t] + (FLOCK_PACE_MPS / loopLen) * dt) % 1;
  }

  const corral = state.corralBunnies!;
  for (let i = 0; i < corral.length; i++) {
    const b = corral[i];
    const track = (b.loopIndex % 3) as 0 | 1 | 2;
    const rank = b.flockRank ?? 0;
    const row = Math.floor(rank / 2);
    const targetU = (((state.corralFlockU[track] - row * FLOCK_ROW_GAP_U) % 1) + 1) % 1;
    const jit = b.laneJitter ?? 0;

    if (b.entryProgress < 1) {
      b.entryProgress = Math.min(1, b.entryProgress + dt * 6.5);
      b.u = targetU;
      sampleCorralLoopInto(track, targetU, _samplePt);
      const gateTaper = _samplePt.z > -9.1 && Math.abs(_samplePt.x) < 1.35 ? 0.25 : 1.0;
      const destX = _samplePt.x - _samplePt.tz * jit * gateTaper;
      const destZ = _samplePt.z + _samplePt.tx * jit * gateTaper;
      const p = b.entryProgress;
      const safeX = clampCorralSafeX(b.entryStartX + (destX - b.entryStartX) * p);
      const safeZ = clampCorralSafeZ(safeX, b.entryStartZ + (destZ - b.entryStartZ) * p);
      b.x = safeX;
      b.z = safeZ;
      b.y = _samplePt.y;
      b.yaw = -Math.atan2(destZ - b.entryStartZ, destX - b.entryStartX);
    } else {
      const loopLen = getCorralLoopLength(track);
      b.u = (b.u + (FLOCK_PACE_MPS / loopLen) * dt) % 1;
      // Gently close formation ranks along shortest circular arc without teleporting!
      const du = ((((targetU - b.u + 0.5) % 1) + 1) % 1) - 0.5;
      b.u = (((b.u + du * Math.min(1, dt * 5.2)) % 1) + 1) % 1;

      sampleCorralLoopInto(track, b.u, _samplePt);
      const gateTaper = _samplePt.z > -9.1 && Math.abs(_samplePt.x) < 1.35 ? 0.25 : 1.0;
      const safeX = clampCorralSafeX(_samplePt.x - _samplePt.tz * jit * gateTaper);
      const safeZ = clampCorralSafeZ(safeX, _samplePt.z + _samplePt.tx * jit * gateTaper);
      b.x = safeX;
      b.y = _samplePt.y;
      b.z = safeZ;
      b.yaw = -Math.atan2(_samplePt.tz, _samplePt.tx);
    }
  }

  // 1B. Advance Royal Giant Bunnies (`Thỏ Khổng Lồ`) promenading proudly along the front-center Corral loop!
  const giants = state.giantBunnies ?? [];
  if (giants.length > 0) {
    const giantLoopLen = getCorralLoopLength(1);
    for (let gi = 0; gi < giants.length; gi++) {
      const gb = giants[gi];
      if (gb.state !== 'corral') continue;
      gb.u = (gb.u + ((FLOCK_PACE_MPS * 0.58) / giantLoopLen) * dt) % 1;
      sampleCorralLoopInto(1, gb.u, _samplePt);
      const safeX = clampCorralSafeX(_samplePt.x);
      const safeZ = clampCorralSafeZ(safeX, _samplePt.z);
      gb.x = safeX;
      gb.y = _samplePt.y;
      gb.z = safeZ;
      gb.yaw = -Math.atan2(_samplePt.tz, _samplePt.tx);
    }
  }

  // 2. Update cart driving along Perimeter Highway Waypoints & departing carts (scales with ★1..★3 Car Upgrades!)
  const baseDriveSpeed = 25.5;
  for (let ci = 0; ci < state.carts.length; ci++) {
    const c = state.carts[ci];
    const cartStar = upgrades?.cartStars?.[c.cartClass] ?? 1;
    const driveSpeed = baseDriveSpeed * getCartStarPerks(cartStar).driveSpeedMult;
    if (c.shakeTimer > 0) c.shakeTimer = Math.max(0, c.shakeTimer - dt * 4.2);
    if (c.bounceY > 0) c.bounceY = Math.max(0, c.bounceY - dt * 2.4);

    if (c.state === 'driving' && c.waypoints.length > 0) {
      const wp = c.waypoints[0];
      const dx = wp.x - c.x;
      const dz = wp.z - c.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= driveSpeed * dt) {
        c.x = wp.x;
        c.z = wp.z;
        if (wp.targetAngle !== undefined) c.angle = wp.targetAngle;
        c.waypoints.shift();
        if (c.waypoints.length === 0) {
          c.state = 'docked';
          c.bounceY = 0.25;
          if (corral.length > 0 || giants.length > 0) {
            let hasInCorral = false;
            if (c.cartClass === 'giant_carrier') {
              for (let gi = 0; gi < giants.length; gi++) {
                if (giants[gi].state === 'corral' && canCartAcceptBunny(c, giants[gi].color, true)) {
                  hasInCorral = true;
                  break;
                }
              }
            } else {
              for (let bi = 0; bi < corral.length; bi++) {
                if (canCartAcceptBunny(c, corral[bi].color, false)) {
                  hasInCorral = true;
                  break;
                }
              }
            }
            if (!hasInCorral) {
              state.statusMessage =
                c.cartClass === 'giant_carrier'
                  ? `Xe Ngai chỉ chở Thỏ Khổng Lồ ${BUNNY_BREEDS[c.color].viName}!`
                  : `Trong chuồng chưa có ${BUNNY_BREEDS[c.color].viName}. Đón bớt đàn đang đứng trước để tốp sau kịp chạy vào.`;
            }
          }
        }
      } else {
        const travelAngle = Math.atan2(dz, dx);
        let diff = travelAngle - c.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        c.angle += diff * Math.min(1, dt * 16);
        c.x += (dx / dist) * driveSpeed * dt;
        c.z += (dz / dist) * driveSpeed * dt;
      }
    } else if (c.state === 'departing') {
      c.x += 23.5 * dt; // Drives briskly off right highway exit!
      c.angle += (0 - c.angle) * Math.min(1, dt * 10);
      if (c.x > 13.5) {
        c.state = 'departed';
      }
    }
  }

  // 3. Update Parabolic Flying Bunnies hopping onto Cart Seat Cushions (scales with Lv 0..3 Bunny Evolution!)
  for (let i = state.flyingBunnies.length - 1; i >= 0; i--) {
    const fb = state.flyingBunnies[i];
    const bTier = getBunnyEvolutionTier(upgrades?.sanctuaryZones, fb.color);
    const hopMult = getBunnyEvolutionPerks(bTier).hopSpeedMult;
    fb.progress += (dt * hopMult) / fb.duration;
    if (fb.progress >= 1) {
      let targetCart: CartEntity | undefined;
      for (let ci = 0; ci < state.carts.length; ci++) {
        if (state.carts[ci].id === fb.targetCartId) {
          targetCart = state.carts[ci];
          break;
        }
      }
      if (targetCart) {
        if (!targetCart.loadedSlots || targetCart.loadedSlots.length !== targetCart.capacity) {
          targetCart.loadedSlots = Array.from({ length: targetCart.capacity }, () => null);
        }
        targetCart.loadedSlots[fb.seatIndex] = fb.color;
        targetCart.loaded++;
        targetCart.bounceY = fb.isGiant ? 0.42 : 0.22;
        if (fb.isGiant && fb.giantBunnyId !== undefined) {
          const landedGiant = (state.giantBunnies ?? []).find(g => g.id === fb.giantBunnyId);
          if (landedGiant) landedGiant.state = 'seated';
        }
        state.boardedBunniesCount++;
        _stepEvents.bunnySeatedPitchIndex = comboPitchCounter;
        comboPitchCounter = Math.min(11, comboPitchCounter + 1);
        comboResetTimer = 0.85;

        if (targetCart.loaded >= targetCart.capacity) {
          if (targetCart.isVipBay) state.vipBay = null;
          else if (targetCart.bayIndex >= 0 && state.bays[targetCart.bayIndex]?.id === targetCart.id) {
            state.bays[targetCart.bayIndex] = null;
          } else {
            const ovIdx = state.overflowBuffer.findIndex(o => o.id === targetCart!.id);
            if (ovIdx !== -1) state.overflowBuffer.splice(ovIdx, 1);
          }

          targetCart.state = 'departing';
          state.departedCarts++;
          state.coinsEarnedInLevel +=
            targetCart.cartClass === 'giant_carrier' ? 35 : targetCart.capacity * 2;
          thawIceOnDeparture(state);
          if (targetCart.cartClass === 'giant_carrier') {
            state.statusMessage = `Thỏ Khổng Lồ đã lên Xe Ngai Hoàng Gia! +35 Xu thưởng!`;
          }
          if (targetCart.isEmergency) {
            // Emergency Rescue Hero Reward: +45 bonus coins, extra ice thaw & mystery box reveal!
            state.coinsEarnedInLevel += 45;
            thawIceOnDeparture(state);
            for (let m = 0; m < state.carts.length; m++) {
              if (state.carts[m].state === 'lot' && state.carts[m].mystery) {
                state.carts[m].mystery = false;
                state.carts[m].bounceY = 0.32;
                break;
              }
            }
            state.statusMessage = `Giải cứu xe khẩn cấp thành công! +45 Xu thưởng & tan thêm 1 lớp băng!`;
          }
          tryFlushSpawners(state);
          _stepEvents.cartDeparted = true;
        }
      }
      state.flyingBunnies.splice(i, 1);
    }
  }

  // 4. Multi-Exit Boarding (`4 Lối Ra Đón Xe`): zero-allocation gate checks!
  for (let g = 0; g < gateCooldowns.length; g++) {
    if (gateCooldowns[g] > 0) gateCooldowns[g] = Math.max(0, gateCooldowns[g] - dt);
  }

  // 4A. Exclusive Giant Bunny Boarding (`Thỏ Khổng Lồ` leaps straight onto its matching-color `giant_carrier`!)
  let launchedGiantAny = false;
  if (giants.length > 0 && state.phase === 'playing' && collectAcceptingDockedCarts(state, _dockedScratch) > 0) {
    for (let di = 0; di < _dockedScratch.length; di++) {
      const dc = _dockedScratch[di];
      if (dc.cartClass !== 'giant_carrier' || dc.reserved >= dc.capacity) continue;
      for (let gi = 0; gi < giants.length; gi++) {
        const gb = giants[gi];
        if (gb.state !== 'corral' || !canCartAcceptBunny(dc, gb.color, true)) continue;
        const seatIdx = reserveSeatForBunny(dc, gb.color);
        gb.state = 'flying';
        gb.targetCartId = dc.id;
        state.flyingBunnies.push({
          id: nextFlyingId++,
          color: gb.color,
          startX: gb.x,
          startZ: gb.z,
          targetCartId: dc.id,
          seatIndex: seatIdx,
          progress: 0,
          duration: 0.32,
          isGiant: true,
          giantBunnyId: gb.id
        });
        launchedGiantAny = true;
        break;
      }
    }
  }

  if ((corral.length > 0 || giants.some(g => g.state === 'corral')) && state.phase === 'playing') {
    let launchedAny = launchedGiantAny;

    for (let g = 0; g < CORRAL_EXIT_GATES.length; g++) {
      if (gateCooldowns[g] > 0) continue;
      if (collectAcceptingDockedCarts(state, _dockedScratch) === 0) break;
      const gate = CORRAL_EXIT_GATES[g];

      // Find the closest circulating bunny anywhere under or entering the wide Central Exit Gate roof
      let bestBunnyIdx = -1;
      let bestGateDist = 999;

      // Check if any waiting docked vehicle is a 16/24/40-seat Mega Coach/Train -> turbo-pull bunnies rapidly!
      let hasMegaAccepting = false;
      for (let di = 0; di < _dockedScratch.length; di++) {
        if (_dockedScratch[di].capacity >= 16) {
          hasMegaAccepting = true;
          break;
        }
      }
      const gateHalfX = hasMegaAccepting ? 2.15 : 1.45;
      const gateMinZ = hasMegaAccepting ? -9.85 : -9.35;
      const reachX = hasMegaAccepting ? 1.65 : 1.05;
      const reachZ = hasMegaAccepting ? 1.42 : 1.02;

      for (let bi = 0; bi < corral.length; bi++) {
        const b = corral[bi];
        // Wait until newly trotting bunnies visibly enter the meadow (`>= 0.72`) so 40-seat boarding shows a full joyous parade!
        if (b.entryProgress < 0.72) continue;
        if (Math.abs(b.x) > gateHalfX || b.z < gateMinZ) continue;
        const dx = Math.abs(b.x - gate.x);
        const dz = Math.abs(b.z - gate.z);
        if (dx <= reachX && dz <= reachZ) {
          let canMatch = false;
          for (let di = 0; di < _dockedScratch.length; di++) {
            if (canCartAcceptBunny(_dockedScratch[di], b.color)) {
              canMatch = true;
              break;
            }
          }
          if (canMatch) {
            const d = dx + dz;
            if (d < bestGateDist) {
              bestGateDist = d;
              bestBunnyIdx = bi;
            }
          }
        }
      }

      if (bestBunnyIdx !== -1) {
        const boardingAgent = corral[bestBunnyIdx];
        let chosenCart: CartEntity | null = null;
        for (let di = 0; di < _dockedScratch.length; di++) {
          const cand = _dockedScratch[di];
          if (!canCartAcceptBunny(cand, boardingAgent.color)) continue;
          if (!chosenCart) {
            chosenCart = cand;
          } else if (cand.isEmergency && !chosenCart.isEmergency) {
            // Emergency vehicles always get priority express boarding!
            chosenCart = cand;
          } else if (!cand.isEmergency && chosenCart.isEmergency) {
            continue;
          } else {
            const fillDiff = cand.reserved / cand.capacity - chosenCart.reserved / chosenCart.capacity;
            if (
              fillDiff > 0.05 ||
              (Math.abs(fillDiff) <= 0.05 &&
                Math.abs(cand.x - gate.x) < Math.abs(chosenCart.x - gate.x))
            ) {
              chosenCart = cand;
            }
          }
        }

        if (chosenCart) {
          const seatIdx = reserveSeatForBunny(chosenCart, boardingAgent.color);

          // Remove this bunny from both `corral` and `state.queue` (preserving 100% multiset sync!)
          corral.splice(bestBunnyIdx, 1);
          const qIdx = state.queue.indexOf(boardingAgent.color);
          if (qIdx !== -1) {
            state.queue.splice(qIdx, 1);
          }
          if (chosenCart.cartClass === 'rainbow') {
            rebalanceQueueAfterWildcard(state, boardingAgent.color);
          }

          state.flyingBunnies.push({
            id: nextFlyingId++,
            color: boardingAgent.color,
            startX: boardingAgent.x,
            startZ: boardingAgent.z,
            targetCartId: chosenCart.id,
            seatIndex: seatIdx,
            progress: 0,
            duration: chosenCart.isEmergency ? 0.15 : chosenCart.capacity >= 16 ? 0.17 : 0.20
          });

          // Promote 1 fresh bunny from its species' permanent Entry Arch (West / North / East) into the Corral!
          // Keep `corralFlockMap` permanent so outer bridge queues NEVER jump between bridges,
          // and advance `streamExitedCounts` monotonically so left/right bridge lanes NEVER zig-zag!
          if (state.queue.length > corral.length) {
            const incomingColor = state.queue[corral.length];
            const incomingTrack = resolveFlockTrackForColor(state, incomingColor);
            const arch = CORRAL_ENTRY_ARCHES[incomingTrack];
            if (!state.streamExitedCounts) {
              state.streamExitedCounts = [0, 0, 0];
            }
            const prevExited = state.streamExitedCounts[incomingTrack];
            const nextExited = prevExited + 1;
            state.streamExitedCounts[incomingTrack] = nextExited;
            // Only advance the 2-abreast row scroll when a full pair finishes stepping off the bridge -> C⁰ continuous!
            if (state.streamScrollOffsets && nextExited % 2 === 0) {
              state.streamScrollOffsets[incomingTrack] = Math.min(
                2.5,
                state.streamScrollOffsets[incomingTrack] + 1.0
              );
            }
            sampleCorralLoopInto(incomingTrack, arch.mergeU, _samplePt);
            corral.push({
              uid: nextCorralUid++,
              color: incomingColor,
              loopIndex: incomingTrack,
              u: arch.mergeU,
              speedMetersPerSec: FLOCK_PACE_MPS,
              laneJitter: prevExited % 2 === 0 ? -FLOCK_PAIR_SPREAD : FLOCK_PAIR_SPREAD,
              flockRank: corral.length,
              entryProgress: 0,
              entryStartX: arch.x,
              entryStartZ: arch.z,
              x: arch.x,
              y: _samplePt.y,
              z: arch.z,
              yaw: arch.rotY
            });
          }

          gateCooldowns[g] = chosenCart.capacity >= 16 ? 0.062 : 0.055;
          launchedAny = true;
        }
      }
    }

    // Reconcile flock tracks ONCE per frame after all gates launch (cuts up to 6x redundant sorts/frame -> 1x!)
    if (launchedAny) {
      reconcileCorralFlocks(state);
    }

    // Check Overflow Failure ONLY when ALL normal bays are docked, zero bunnies are mid-air,
    // AND zero bunnies circulating inside the Shared Corral match ANY docked cart!
    if (!launchedAny && state.flyingBunnies.length === 0) {
      let allBaysOccupiedAndDocked = true;
      for (let i = 0; i < state.bays.length; i++) {
        const b = state.bays[i];
        if (!b || b.state !== 'docked') {
          allBaysOccupiedAndDocked = false;
          break;
        }
      }
      if (allBaysOccupiedAndDocked) {
        const dockedCount = collectAcceptingDockedCarts(state, _dockedScratch);
        let anyCorralCanMatch = false;
        outerMatch: for (let di = 0; di < dockedCount; di++) {
          const dc = _dockedScratch[di];
          if (dc.cartClass === 'giant_carrier') {
            for (let gi = 0; gi < giants.length; gi++) {
              if (giants[gi].state === 'corral' && canCartAcceptBunny(dc, giants[gi].color, true)) {
                anyCorralCanMatch = true;
                break outerMatch;
              }
            }
          } else {
            for (let bi = 0; bi < corral.length; bi++) {
              if (canCartAcceptBunny(dc, corral[bi].color, false)) {
                anyCorralCanMatch = true;
                break outerMatch;
              }
            }
          }
        }
        if (!anyCorralCanMatch) {
          state.phase = 'overflow_failed';
          state.statusMessage = `Kẹt kín cả bến rồi, trong chuồng không còn bạn thỏ nào cùng màu xe đang đỗ.`;
          _stepEvents.levelOverflowed = true;
        }
      }
    }
  }

  // 5. Check Victory Condition (zero allocations!)
  let anyWaitingGiant = false;
  for (let gi = 0; gi < giants.length; gi++) {
    if (giants[gi].state !== 'seated') {
      anyWaitingGiant = true;
      break;
    }
  }
  if (
    state.phase === 'playing' &&
    state.queue.length === 0 &&
    state.flyingBunnies.length === 0 &&
    !anyWaitingGiant
  ) {
    let allClear = true;
    for (let ci = 0; ci < state.carts.length; ci++) {
      const st = state.carts[ci].state;
      if (st !== 'departing' && st !== 'departed') {
        allClear = false;
        break;
      }
    }
    if (allClear) {
      for (let si = 0; si < state.spawners.length; si++) {
        if (state.spawners[si].queue.length > 0) {
          allClear = false;
          break;
        }
      }
    }
    if (allClear) {
      state.phase = 'won';
      state.coinsEarnedInLevel += 30 + state.levelNumber * 2;
      state.statusMessage = `Xong Màn ${state.levelNumber}, cả bến sạch bóng xe.`;
      _stepEvents.levelWon = true;
    }
  }

  return _stepEvents;
}
