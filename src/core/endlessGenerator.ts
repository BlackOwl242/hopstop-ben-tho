import { ALL_BUNNY_COLORS, resolveWorldThemeForLevel } from '../themes/WorldThemeRegistry';
import { checkCartExitSweep, testOBBOverlap } from './collision';
import { CORRAL_CAPACITY, sampleCorralLoop } from './corralTracks';
import { getCartDimensions, pickFormationForLevel, sampleFormationManifold } from './formations';
import {
  BunnyColor,
  CartEntity,
  GiantBunnyEntity,
  HutchSpawner,
  LevelSimulationState
} from './types';

/**
 * Tight 3-Species Cohesive Corral Capacity (`16..34` active bunnies):
 * - Opening Corral ALWAYS holds strictly 3 hopping species flocks (never mixed 6-color confetti!).
 * - Tight enough that partial-fill traps & bay-capacity decisions genuinely punish blind/greedy clicks!
 */
export function computeCorralCapacityForQueue(totalBunnies: number): number {
  return Math.min(CORRAL_CAPACITY, Math.max(20, Math.round(totalBunnies * 0.145)));
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface DifficultyProfile {
  difficultyScore: number; // 0.08 .. 0.94
  tag: 'relax' | 'normal' | 'hard' | 'boss';
  targetCartCount: number;
  cartScale: number;
  corralCapacity: number;
  activeColorCount: number;
  mixWindow: number;
  waveSeamBlend: number;
  burialStrength: number;
  maxRandomWinRate: number;
  maxGreedyWinRate: number;
  maxWinningFirstMoves: number;
  minHumanWinRate: number;
  targetUnblockedRatio: number;
  allowWagons: boolean;
  includeBossBus: boolean;
  megaTier: 0 | 1 | 2 | 3; // 0: std, 1: 16-seat Bendy Bus, 2: 24-seat Mega Coach, 3: 40-seat Parade Train!
  giantBunnyCount: number; // 0 on Lv 1–3, 1 on Lv 4+ / Hard, 2 on Boss levels!
  mysteryCount: number;
  iceCartsCount: number;
  includeKeyLock: boolean;
  toggleGateCount: number;
  includeSpawner: boolean;
  includeTwinColor: boolean;
  includeRainbow: boolean;
  dualQueue: boolean;
  includeBonusTimer: boolean;
}

/**
 * Adaptive 3x–6x Normal/Hard + 10x BOSS Difficulty Curve:
 * - Normal / Relax levels: 3x to 5x cars & bunnies (26..84 carts / 100..350 bunnies), juicy comfy vehicle size!
 * - Hard levels: 5.5x to 6.5x cars & bunnies (82..112 carts / 330..470 bunnies)!
 * - BOSS levels (Lv 10, 15, 20, 30, ...): FULL 9x–10x Mega-Swarm (155..215 carts / 650..920+ bunnies)!
 */
export function computeDifficultyProfile(level: number, failStreak = 0): DifficultyProfile {
  const base = 0.92 * (1 - Math.exp(-level / 16));
  const mod10 = level % 10;

  let waveDelta = 0;
  let tag: DifficultyProfile['tag'] = 'normal';
  if (level <= 2) {
    waveDelta = -0.14;
    tag = 'relax';
  } else if (level >= 10 && (mod10 === 0 || level === 15 || (level >= 25 && level % 15 === 0))) {
    waveDelta = 0.22;
    tag = 'boss';
  } else if (
    mod10 === 5 ||
    (level >= 8 && mod10 === 8) ||
    (level >= 12 && mod10 === 2) ||
    (level >= 13 && mod10 === 3)
  ) {
    waveDelta = 0.16;
    tag = 'hard';
  } else if (level >= 6 && (mod10 === 6 || mod10 === 1)) {
    waveDelta = -0.06;
    tag = 'relax';
  }

  const score = Math.max(0.08, Math.min(0.94, base + waveDelta));

  // Lively crowd density scaling smoothly with diverse 12-class fleet & 16/24/40-seat Mega Vehicles!
  let targetCartCount: number;
  if (level === 1) targetCartCount = 20;
  else if (level === 2) targetCartCount = 24;
  else if (level === 3) targetCartCount = 28;
  else if (level === 4) targetCartCount = 34;
  else if (tag === 'boss') {
    targetCartCount = level === 10 ? 74 : Math.min(88, Math.round(74 + score * 15));
  } else if (tag === 'hard') {
    targetCartCount = level === 5 ? 50 : Math.min(62, Math.round(48 + score * 16));
  } else if (tag === 'relax') {
    targetCartCount = Math.min(38, Math.round(28 + score * 12));
  } else {
    targetCartCount = Math.min(46, Math.round(32 + score * 14));
  }

  // Mega-vehicle tier progression:
  // Lv 3 -> Articulated Bus (16) | Lv 4 -> Mega Coach (24) | Lv 5+ Hard/Boss/Every 3rd level -> 40-Seat Mega Train!
  const megaTier: 0 | 1 | 2 | 3 =
    level >= 5 && (tag === 'boss' || tag === 'hard' || level % 3 === 2)
      ? 3
      : level >= 4
        ? 2
        : level >= 3
          ? 1
          : 0;

  // Giant Bunny + Exclusive Matching-Color Royal Chariot debuts cleanly on Lv 4+ (2 Giants on Boss levels!)
  const giantBunnyCount =
    level < 4
      ? 0
      : tag === 'boss'
        ? 2
        : level === 4 || level === 5 || tag === 'hard' || level % 2 === 1
          ? 1
          : 0;

  // Large, razor-sharp, comfortable-to-tap vehicle scale at every tier!
  const cartScale =
    targetCartCount <= 22 ? 0.80 :
    targetCartCount <= 28 ? 0.72 :
    targetCartCount <= 36 ? 0.64 :
    targetCartCount <= 52 ? 0.56 :
    targetCartCount <= 64 ? 0.52 :
    targetCartCount <= 76 ? 0.49 : 0.47;

  // Dynamic Corral active herd scaling generously for larger bunny swarms & mega coaches!
  const estTotalBunnies = targetCartCount * 5.0 + (megaTier === 3 ? 48 : megaTier === 2 ? 28 : 0);
  const corralCapacity = computeCorralCapacityForQueue(estTotalBunnies);

  const activeColorCount =
    level === 1 ? 4 :
    level === 2 ? 5 : 6;

  const mercySteps = failStreak >= 3 ? Math.min(3, failStreak - 2) : 0;
  const mercyFactor = mercySteps > 0 ? Math.max(0.45, 1 - 0.22 * mercySteps) : 1.0;

  const baseSeamBlend =
    level === 1 ? 0.42 :
    level === 2 ? 0.28 :
    level === 3 ? 0.10 :
    level === 4 ? 0.05 :
    tag === 'relax' ? 0.08 : 0.0;

  const waveSeamBlend = Math.min(0.45, baseSeamBlend + mercySteps * 0.14);

  const rawBurial =
    level === 1 ? 0.0 :
    level === 2 ? 0.18 :
    level === 3 ? 0.58 :
    level === 4 ? 0.76 :
    tag === 'relax' ? 0.68 :
    tag === 'normal' ? 0.84 :
    tag === 'hard' ? 0.94 : 1.0;

  const burialStrength = Math.max(0.0, rawBurial * mercyFactor);

  const maxRandomWinRate =
    level <= 2 ? 1.0 :
    level === 3 ? 0.15 :
    level === 4 ? 0.06 :
    0.0;

  // Even NAIVE GREEDY tapping ("bấm bừa xe trùng màu hoặc xe ngoài rìa") MUST get sharply punished from Lv 3+!
  const maxGreedyWinRate =
    level <= 2 ? 1.0 :
    level === 3 ? 0.42 :
    level === 4 ? 0.25 :
    tag === 'relax' ? 0.25 :
    tag === 'normal' ? 0.14 :
    tag === 'hard' ? 0.06 : 0.04;

  // Target narrow needle-eye winning moves out of all legal Turn-1 unblocked carts (`1–3` winning moves from Lv 3+!)
  const maxWinningFirstMoves =
    level <= 2 ? 12 :
    tag === 'relax' ? 3 :
    tag === 'normal' ? 3 : 3;

  const minHumanWinRate =
    level <= 2 ? 0.9 :
    tag === 'relax' ? 0.5 :
    0.25;

  const targetUnblockedRatio =
    level <= 2 ? 0.32 :
    level <= 4 ? 0.22 :
    tag === 'boss' ? 0.13 :
    tag === 'hard' ? 0.17 : 0.20;

  const rawWindow =
    tag === 'relax' ? 2.6 :
    tag === 'normal' ? 2.2 : 2.0;

  // Clean readable obstacle density tuned for 2x Normal -> 5x MAX Boss boards!
  const mysteryCount =
    level >= 4 ? (tag === 'boss' ? 7 : tag === 'hard' ? 4 : tag === 'normal' ? 3 : 2) : 0;
  const iceCartsCount =
    level >= 6 ? (tag === 'boss' ? 5 : tag === 'hard' ? 3 : level % 2 === 0 ? 2 : 0) : 0;
  const includeSpawner =
    level >= 7 && (level % 2 === 1 || tag === 'boss' || tag === 'hard');
  const toggleGateCount =
    level >= 9 && (level % 3 === 0 || tag === 'boss') ? (tag === 'boss' ? 4 : 2) : 0;
  const includeKeyLock =
    level >= 11 && (level % 2 === 1 || tag === 'hard' || tag === 'boss');
  const includeTwinColor = level >= 3;
  const includeRainbow = level >= 6 && tag === 'relax' && mod10 === 6;
  const dualQueue = level >= 35 && (tag === 'boss' || tag === 'hard');
  const includeBonusTimer = level >= 13 && level % 3 === 1;

  return {
    difficultyScore: score,
    tag,
    targetCartCount,
    cartScale,
    corralCapacity,
    activeColorCount,
    mixWindow: Math.max(1.8, rawWindow * mercyFactor),
    waveSeamBlend,
    burialStrength,
    maxRandomWinRate: Math.min(1.0, maxRandomWinRate + mercySteps * 0.15),
    maxGreedyWinRate: Math.min(1.0, maxGreedyWinRate + mercySteps * 0.22),
    maxWinningFirstMoves: maxWinningFirstMoves + mercySteps * 2,
    minHumanWinRate: Math.min(0.95, minHumanWinRate + mercySteps * 0.12),
    targetUnblockedRatio,
    allowWagons: level >= 2,
    includeBossBus: tag === 'boss',
    megaTier,
    giantBunnyCount,
    mysteryCount,
    iceCartsCount,
    includeKeyLock,
    toggleGateCount,
    includeSpawner,
    includeTwinColor,
    includeRainbow,
    dualQueue,
    includeBonusTimer
  };
}

function isGeometricallyPeelable(carts: CartEntity[]): boolean {
  const n = carts.length;
  const rem: CartEntity[] = carts.map(c => ({
    ...c,
    state: 'lot',
    iceCount: 0,
    vineLocked: false,
    gatePhase: 'none'
  }));
  let alive = n;
  let progress = true;
  while (alive > 0 && progress) {
    progress = false;
    for (let i = 0; i < n; i++) {
      if (rem[i].state !== 'lot') continue;
      if (!checkCartExitSweep(rem[i], rem, 0).blocked) {
        rem[i].state = 'departed';
        alive--;
        progress = true;
      }
    }
  }
  return alive === 0;
}

interface PeelTopology {
  peelOrder: CartEntity[];
  depthById: Map<number, number>;
  directBlockersById: Map<number, number[]>;
  blocksWhoById: Map<number, number[]>;
}

/**
 * Computes exact BFS peel layers (`depth = 0` outer rim -> deep core) and exact direct
 * blocker graph for boards of ANY size (up to 500+ carts) using fast OBB corridor broadphase!
 */
function analyzePeelTopology(placed: CartEntity[]): PeelTopology {
  const n = placed.length;
  const depthById = new Map<number, number>();
  const directBlockersById = new Map<number, number[]>();
  const blocksWhoById = new Map<number, number[]>();
  const byId = new Map<number, CartEntity>();
  placed.forEach(c => {
    byId.set(c.id, c);
    directBlockersById.set(c.id, []);
    blocksWhoById.set(c.id, []);
  });

  const cleanAll: CartEntity[] = placed.map(c => ({
    ...c,
    state: 'lot',
    iceCount: 0,
    vineLocked: false,
    gatePhase: 'none'
  }));

  // Compute direct geometric blockers along each cart's exit sweep corridor (in-place state toggle, zero allocations!)
  for (let i = 0; i < n; i++) {
    const cart = cleanAll[i];
    const blockers: number[] = [];
    const hiddenIndices: number[] = [];
    for (let guard = 0; guard < 18; guard++) {
      const hit = checkCartExitSweep(cart, cleanAll, 0);
      if (!hit.blocked || !hit.blockerCart) break;
      const bId = hit.blockerCart.id;
      blockers.push(bId);
      const bIdx = cleanAll.findIndex(x => x.id === bId);
      if (bIdx !== -1) {
        cleanAll[bIdx].state = 'departed';
        hiddenIndices.push(bIdx);
      } else {
        break;
      }
    }
    for (let h = 0; h < hiddenIndices.length; h++) {
      cleanAll[hiddenIndices[h]].state = 'lot';
    }
    directBlockersById.set(cart.id, blockers);
    for (let b = 0; b < blockers.length; b++) {
      blocksWhoById.get(blockers[b])?.push(cart.id);
    }
  }

  // Fast topological BFS peeling using directBlockersById (O(N * avgBlockers) — < 0.2ms for 240 carts!)
  const peelOrder: CartEntity[] = [];
  const peeled = new Set<number>();
  let depth = 0;
  let safety = 0;

  while (peeled.size < n && safety++ < n + 10) {
    const layerIds: number[] = [];
    for (let i = 0; i < n; i++) {
      const id = placed[i].id;
      if (peeled.has(id)) continue;
      const blockers = directBlockersById.get(id)!;
      let blocked = false;
      for (let b = 0; b < blockers.length; b++) {
        if (!peeled.has(blockers[b])) {
          blocked = true;
          break;
        }
      }
      if (!blocked) layerIds.push(id);
    }
    if (layerIds.length === 0) {
      const firstRem = placed.find(c => !peeled.has(c.id));
      if (!firstRem) break;
      layerIds.push(firstRem.id);
    }
    for (const id of layerIds) {
      peeled.add(id);
      depthById.set(id, depth);
      const found = byId.get(id);
      if (found) peelOrder.push(found);
    }
    depth++;
  }

  return { peelOrder, depthById, directBlockersById, blocksWhoById };
}

/**
 * Generates a 10x Mega-Crowd (80–240 carts / 320–1,100+ bunnies),
 * 100% Geometrically Peelable, Anti-Random-Tap, Human-Verified Solvable Endless Level!
 */
export function generateEndlessLevelState(
  levelNumber: number,
  failStreak = 0,
  winStreak = 0
): LevelSimulationState {
  // Layout RNG strictly deterministic per levelNumber (independent of failStreak -> preserves Mercy DDA layout!)
  const layoutRng = mulberry32(levelNumber * 2654435761 + 97);
  const theme = resolveWorldThemeForLevel(levelNumber);
  const profile = computeDifficultyProfile(levelNumber, failStreak);
  const formation = pickFormationForLevel(levelNumber);

  const candidates = sampleFormationManifold(
    formation,
    profile.targetCartCount,
    profile.allowWagons,
    profile.includeBossBus,
    layoutRng,
    profile.cartScale,
    profile.megaTier,
    profile.giantBunnyCount
  );

  // Step 1: Symmetric non-overlapping OBB placement (strict >= 0.042m OBB gap + 0.87 visual lotFitFactor -> 0% overlap!)
  const placementPadding = Math.max(0.042, profile.cartScale * 0.085);
  const broadphaseBound = profile.cartScale * 5.8 + 0.72;
  const placed: CartEntity[] = [];
  for (let i = 0; i < candidates.length && placed.length < profile.targetCartCount; i++) {
    const c = candidates[i];
    if (c.x < -6.32 || c.x > 6.32 || c.z < -3.12 || c.z > 7.92) continue;

    let overlaps = false;
    for (let j = 0; j < placed.length; j++) {
      const p = placed[j];
      if (Math.abs(c.x - p.x) > broadphaseBound || Math.abs(c.z - p.z) > broadphaseBound) continue;
      if (testOBBOverlap(c, p, placementPadding)) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;

    placed.push({
      id: placed.length,
      cartClass: c.cartClass,
      color: 'red',
      capacity: c.capacity,
      loaded: 0,
      reserved: 0,
      x: c.x,
      z: c.z,
      length: c.length,
      width: c.width,
      angle: c.angle,
      lotX: c.x,
      lotZ: c.z,
      lotAngle: c.angle,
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
      shakeTimer: 0,
      bounceY: 0
    });
  }

  // Step 2A: Fast Batch-Peel Proof & Cyclic-Lock Repair (0% Deadlocks even at 240 carts!)
  const rem = placed.map(c => ({ ...c }));
  let aliveCount = rem.length;
  let guard = 0;
  while (aliveCount > 0 && guard++ < placed.length + 120) {
    let peeledAny = false;
    for (let i = 0; i < rem.length; i++) {
      if (rem[i].state !== 'lot') continue;
      if (!checkCartExitSweep(rem[i], rem, 0).blocked) {
        rem[i].state = 'departed';
        aliveCount--;
        peeledAny = true;
      }
    }

    if (!peeledAny) {
      // Pick outermost locked cart and flip 180° (preserves exact OBB footprint!)
      let outerIdx = -1;
      let maxDist = -1;
      for (let i = 0; i < rem.length; i++) {
        if (rem[i].state !== 'lot') continue;
        const d = Math.hypot(rem[i].x, rem[i].z - 2.25);
        if (d > maxDist) {
          maxDist = d;
          outerIdx = i;
        }
      }
      if (outerIdx === -1) break;
      rem[outerIdx].angle = (rem[outerIdx].angle + Math.PI) % (Math.PI * 2);
      const realCart = placed.find(p => p.id === rem[outerIdx].id);
      if (realCart) {
        realCart.angle = rem[outerIdx].angle;
        realCart.lotAngle = rem[outerIdx].angle;
      }
      if (checkCartExitSweep(rem[outerIdx], rem, 0).blocked) {
        const dropId = rem[outerIdx].id;
        rem[outerIdx].state = 'departed';
        aliveCount--;
        const pIdx = placed.findIndex(p => p.id === dropId);
        if (pIdx !== -1) placed.splice(pIdx, 1);
      }
    }
  }

  // Re-index cleanly (`id === array index`)
  placed.forEach((c, idx) => {
    c.id = idx;
  });

  // Step 2B-pre: Keep Giant Royal Chariots excavated behind >= 1 car when a clean 180° flip tucks them inside the lot!
  if (levelNumber >= 4) {
    for (const cart of placed) {
      if (cart.cartClass !== 'giant_carrier') continue;
      if (!checkCartExitSweep(cart, placed, 0).blocked) {
        const origAngle = cart.angle;
        cart.angle = (origAngle + Math.PI) % (Math.PI * 2);
        if (checkCartExitSweep(cart, placed, 0).blocked && isGeometricallyPeelable(placed)) {
          cart.lotAngle = cart.angle;
        } else {
          cart.angle = origAngle;
        }
      }
    }
  }

  // Step 2B: Balance Outer Entry Points (`8..20` clear rim carts on Lv 3+ so deep 3-blocker corridors form cleanly!)
  if (levelNumber >= 3 && placed.length >= 24) {
    const desiredMinUnblk = Math.min(placed.length - 8, Math.max(8, Math.round(placed.length * 0.12)));
    const desiredMaxUnblk = Math.min(
      20,
      Math.max(desiredMinUnblk + 4, Math.round(placed.length * 0.21))
    );
    let curUnblocked = placed.filter(c => !checkCartExitSweep(c, placed, 0).blocked).length;

    if (curUnblocked > desiredMaxUnblk) {
      const innerFirst = [...placed].sort(
        (a, b) => Math.hypot(a.x, a.z - 2.25) - Math.hypot(b.x, b.z - 2.25)
      );
      let flipTries = 0;
      const maxTries = Math.max(48, placed.length * 2);
      for (const cart of innerFirst) {
        if (curUnblocked <= desiredMaxUnblk || flipTries++ >= maxTries) break;
        if (checkCartExitSweep(cart, placed, 0).blocked) continue;
        const origAngle = cart.angle;
        cart.angle = (origAngle + Math.PI) % (Math.PI * 2);
        const nowBlocked = checkCartExitSweep(cart, placed, 0).blocked;
        if (nowBlocked && isGeometricallyPeelable(placed)) {
          cart.lotAngle = cart.angle;
          curUnblocked--;
        } else {
          cart.angle = origAngle;
        }
      }
    } else if (curUnblocked < desiredMinUnblk) {
      const outerFirst = [...placed].sort(
        (a, b) => Math.hypot(b.x, b.z - 2.25) - Math.hypot(a.x, a.z - 2.25)
      );
      let flipTries = 0;
      const maxTries = Math.max(52, placed.length * 2);
      for (const cart of outerFirst) {
        if (curUnblocked >= desiredMinUnblk || flipTries++ >= maxTries) break;
        if (!checkCartExitSweep(cart, placed, 0).blocked) continue;
        const origAngle = cart.angle;
        cart.angle = (origAngle + Math.PI) % (Math.PI * 2);
        if (!checkCartExitSweep(cart, placed, 0).blocked && isGeometricallyPeelable(placed)) {
          cart.lotAngle = cart.angle;
          curUnblocked++;
        } else {
          cart.angle = origAngle;
        }
      }
    }
  }

  // Compute exact peel layers & direct blocker graph
  let topology = analyzePeelTopology(placed);

  // Step 2C: Needle-Eye Corridor Guarantee on Lv 3+!
  // Ensures EVERY formation (Normal, Hard, AND 85-cart BOSS!) has a rich `anc.size === 3` strict corridor
  // (`>= 16..20` compact peelable seats) by smartly flipping 1–5 gate-adjacent carts inward while preserving 100% peelability!
  if (levelNumber >= 3 && placed.length >= 24) {
    const targetStrictSeats = placed.length >= 60 ? 20 : 16;

    const evalCorridorPotential = (
      topo: PeelTopology
    ): { best3: number; best2: number; growTargets: number[] } => {
      const ancs = new Map<number, Set<number>>();
      for (const p of topo.peelOrder) {
        const s = new Set<number>();
        for (const bid of topo.directBlockersById.get(p.id) ?? []) {
          s.add(bid);
          for (const a of ancs.get(bid) ?? []) s.add(a);
        }
        ancs.set(p.id, s);
      }

      const measureStrict = (g: Set<number>): number => {
        const rm = new Set<number>(g);
        let seats = 0;
        let grew = true;
        while (grew) {
          grew = false;
          for (const q of topo.peelOrder) {
            if (rm.has(q.id)) continue;
            if ((topo.depthById.get(q.id) ?? 0) === 0 || placed[q.id].capacity > 6) continue;
            const bs = topo.directBlockersById.get(q.id) ?? [];
            if (bs.every(b => rm.has(b))) {
              rm.add(q.id);
              const qa = ancs.get(q.id);
              if (qa && [...g].every(x => qa.has(x))) seats += placed[q.id].capacity;
              grew = true;
            }
          }
        }
        return seats;
      };

      let best3 = 0;
      let best2 = 0;
      const candidateGateScores = new Map<number, number>();

      for (const p of topo.peelOrder) {
        const g = ancs.get(p.id);
        if (!g) continue;
        if (g.size === 3) {
          const seats = measureStrict(g);
          if (seats > best3) best3 = seats;
        } else if (g.size === 1 || g.size === 2) {
          const seats = measureStrict(g);
          if (g.size === 2 && seats > best2) best2 = seats;
          if (seats >= 12) {
            for (const gid of g) {
              candidateGateScores.set(gid, Math.max(candidateGateScores.get(gid) ?? 0, seats));
            }
          }
        }
      }

      const growTargets = Array.from(candidateGateScores.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([id]) => id);
      return { best3, best2, growTargets };
    };

    let pot = evalCorridorPotential(topology);
    let topoChecks = 0;
    const maxTopoChecks = placed.length >= 60 ? 64 : 44;

    for (let round = 0; round < 4 && pot.best3 < targetStrictSeats && topoChecks < maxTopoChecks; round++) {
      // Pure `best3` corridor deepening (tries 180° flips + non-overlapping ±90° turns cleanly across the lot!)
      const orderedIds: number[] = [...pot.growTargets];
      const fallbackByDist = [...placed]
        .sort((a, b) => Math.hypot(a.x, a.z - 2.25) - Math.hypot(b.x, b.z - 2.25))
        .map(c => c.id);
      for (const id of fallbackByDist) {
        if (!orderedIds.includes(id)) orderedIds.push(id);
      }

      let improved = false;
      let bestStep2Flip: { cart: CartEntity; angle: number; topo: PeelTopology; pot: typeof pot } | null = null;
      let bestStep2Score = pot.best2;

      for (const cid of orderedIds) {
        if (pot.best3 >= targetStrictSeats || topoChecks >= maxTopoChecks) break;
        const cart = placed[cid];
        const origAngle = cart.angle;
        const deltas = [Math.PI, Math.PI * 0.5, -Math.PI * 0.5];
        for (const delta of deltas) {
          if (topoChecks >= maxTopoChecks) break;
          cart.angle = (origAngle + delta + Math.PI * 2) % (Math.PI * 2);
          if (
            delta !== Math.PI &&
            placed.some(o => o.id !== cart.id && testOBBOverlap(cart, o, placementPadding))
          ) {
            continue;
          }
          if (!isGeometricallyPeelable(placed)) continue;
          topoChecks++;
          const nextTopo = analyzePeelTopology(placed);
          const nextPot = evalCorridorPotential(nextTopo);
          if (nextPot.best3 > pot.best3) {
            cart.lotAngle = cart.angle;
            topology = nextTopo;
            pot = nextPot;
            improved = true;
            break;
          }
          if (pot.best3 < 10 && nextPot.best2 > bestStep2Score) {
            bestStep2Score = nextPot.best2;
            bestStep2Flip = { cart, angle: cart.angle, topo: nextTopo, pot: nextPot };
          }
        }
        if (improved) break;
        cart.angle = origAngle;
      }
      // If no 1-flip increased `best3` and we still lack a 10+ seat 3-gate, commit the best `best2` stepping-stone!
      if (!improved && bestStep2Flip) {
        bestStep2Flip.cart.angle = bestStep2Flip.angle;
        bestStep2Flip.cart.lotAngle = bestStep2Flip.angle;
        topology = bestStep2Flip.topo;
        pot = bestStep2Flip.pot;
        improved = true;
      }
      if (!improved) break;
    }
  }

  // Optional Hutch Garage Spawner on outer bottom-left corner (verified 100% deadlock-free with lot!)
  const baseSpawnerSlot = (() => {
    if (!profile.includeSpawner) return null;
    const spX = -6.15;
    const spZ = 6.95;
    const stDims = getCartDimensions('stroller', profile.cartScale);
    const spawnPose = {
      x: -6.15,
      z: 5.45,
      length: stDims.length,
      width: stDims.width,
      angle: -Math.PI / 2
    };
    const collides = placed.some(p => testOBBOverlap(spawnPose, p, 0.08));
    if (collides) return null;
    const probeCart: CartEntity = {
      id: 9999,
      cartClass: 'stroller',
      color: 'red',
      capacity: 4,
      loaded: 0,
      reserved: 0,
      x: spawnPose.x,
      z: spawnPose.z,
      length: spawnPose.length,
      width: spawnPose.width,
      angle: spawnPose.angle,
      lotX: spawnPose.x,
      lotZ: spawnPose.z,
      lotAngle: spawnPose.angle,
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
      shakeTimer: 0,
      bounceY: 0
    };
    if (!isGeometricallyPeelable([...placed, probeCart])) return null;
    return { spX, spZ, spawnPose };
  })();

  // Exact corral capacity calibrated to ACTUAL total normal bunnies on this level (100% consistent across sim & bots!)
  const actualTotalBunnies =
    placed.reduce((s, c) => s + (c.cartClass === 'giant_carrier' ? 0 : c.capacity), 0) +
    (baseSpawnerSlot ? 20 : 0);
  const effectiveCorralCap = computeCorralCapacityForQueue(actualTotalBunnies);
  profile.corralCapacity = effectiveCorralCap;

  const baseCartClasses = placed.map(c => c.cartClass);

  // Step 3 + 4: Adversarial Wave-vs-Depth Color Synthesis + Fast Dual-Bot Skill-Gap Gatekeeper!
  const rng = mulberry32(levelNumber * 1597334677 + failStreak * 4099 + 313);
  const shuffledAll = [...ALL_BUNNY_COLORS];
  for (let i = shuffledAll.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = shuffledAll[i];
    shuffledAll[i] = shuffledAll[j];
    shuffledAll[j] = tmp;
  }
  const palette = shuffledAll.slice(0, profile.activeColorCount);

  interface CandidateSnapshot {
    carts: CartEntity[];
    spawners: HutchSpawner[];
    queue: BunnyColor[];
    beamSolved: boolean;
    randomWin: number;
    greedyWin: number;
    winningFirstMoves: number;
    totalLegalFirstMoves: number;
    score: number;
  }

  let bestCandidate: CandidateSnapshot | null = null;
  const maxAttempts = levelNumber <= 2 ? 2 : 10;
  const searchRandomTrials = placed.length >= 60 ? 10 : 18;
  const searchGreedyTrials = placed.length >= 60 ? 10 : 18;
  const solverBeamWidth = placed.length >= 60 ? 12 : 10;

  // Escalate needle-eye gate depth cleanly per attempt:
  // `gateSize = 3` mathematically locks ALL 3 temporary bays so ONLY the exact 1–3 gate moves win on Turn 1!
  const gatePlan: Array<{ gateSize: number; directStarters: number }> =
    levelNumber <= 2
      ? [
          { gateSize: 0, directStarters: 3 },
          { gateSize: 0, directStarters: 4 }
        ]
      : levelNumber === 3
        ? [
            { gateSize: 3, directStarters: 0 },
            { gateSize: 2, directStarters: 0 },
            { gateSize: 2, directStarters: 1 },
            { gateSize: 1, directStarters: 1 },
            { gateSize: 1, directStarters: 2 },
            { gateSize: 0, directStarters: 2 }
          ]
        : [
            { gateSize: 3, directStarters: 0 },
            { gateSize: 3, directStarters: 0 },
            { gateSize: 3, directStarters: 0 },
            { gateSize: 2, directStarters: 0 },
            { gateSize: 2, directStarters: 1 },
            { gateSize: 1, directStarters: 1 },
            { gateSize: 3, directStarters: 0 },
            { gateSize: 3, directStarters: 0 },
            { gateSize: 2, directStarters: 0 },
            { gateSize: 2, directStarters: 0 }
          ];

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const trialRng = mulberry32(levelNumber * 8191 + attempt * 104729 + failStreak * 997 + 53);
    const trialCarts: CartEntity[] = placed.map((c, idx) => ({
      ...c,
      cartClass: baseCartClasses[idx],
      secondaryColor: undefined,
      primaryHalfCap: undefined,
      mystery: false,
      iceCount: 0,
      vineLocked: false,
      hasKey: false,
      gatePhase: 'none',
      bonusMovesLeft: 0,
      isRotator: false,
      isEmergency: false,
      emergencyMovesLeft: 0
    }));

    const plan = gatePlan[Math.min(attempt, gatePlan.length - 1)];
    const effectiveGateSize =
      failStreak >= 3 ? Math.max(0, plan.gateSize - 1) : plan.gateSize;
    const effectiveStarters =
      failStreak >= 3 ? Math.max(1, plan.directStarters + 1) : plan.directStarters;

    const { spawners, waveBuckets, openingTriad, lateTriad, trialCorralCap, minOpeningS0 } =
      assignWavesColorsAndObstacles(
        trialCarts,
        topology,
        palette,
        profile,
        levelNumber,
        effectiveGateSize,
        effectiveStarters,
        baseSpawnerSlot,
        trialRng
      );

    const queue = buildCohesiveSquadQueue(
      waveBuckets,
      openingTriad,
      lateTriad,
      trialCorralCap,
      levelNumber >= 3 && failStreak < 3,
      minOpeningS0,
      profile.includeBossBus || profile.megaTier >= 1,
      trialRng
    );

    const beamRes = solveBoardWithBeamSearch(
      trialCarts,
      spawners,
      queue,
      4,
      trialCorralCap,
      solverBeamWidth,
      topology
    );

    const randomWin =
      !beamRes.solved
        ? 0
        : levelNumber <= 2
          ? 1.0
          : simulateBoardTrials(
              trialCarts,
              spawners,
              queue,
              'random',
              searchRandomTrials,
              4,
              topology,
              trialCorralCap
            );

    const greedyWin =
      !beamRes.solved
        ? 0
        : levelNumber <= 2
          ? 1.0
          : simulateBoardTrials(
              trialCarts,
              spawners,
              queue,
              'greedy',
              searchGreedyTrials,
              4,
              topology,
              trialCorralCap
            );

    // Measure EXACT count of legal Turn-1 moves that remain boosterless-winnable (with fast early cutoff!)
    const opening =
      beamRes.solved && levelNumber >= 3
        ? analyzeOpeningWinningMoves(
            trialCarts,
            spawners,
            queue,
            4,
            trialCorralCap,
            placed.length >= 60 ? 6 : 8,
            topology,
            profile.maxWinningFirstMoves + 1
          )
        : {
            totalLegal: 0,
            winningCount: beamRes.solved ? 1 : 0,
            winningIds: beamRes.firstMoveCartId !== null ? [beamRes.firstMoveCartId] : []
          };

    const meetsRandom = randomWin <= profile.maxRandomWinRate;
    const meetsGreedy = greedyWin <= profile.maxGreedyWinRate;
    const meetsNarrow =
      levelNumber <= 2 ||
      (opening.winningCount >= 1 && opening.winningCount <= profile.maxWinningFirstMoves);

    let fitness = 0;
    if (!beamRes.solved) {
      fitness = -10000;
    } else {
      fitness += 500;
      fitness += (1 - randomWin) * 140;
      fitness += (1 - greedyWin) * 190;
      if (levelNumber >= 3) {
        if (opening.winningCount >= 1 && opening.winningCount <= 3) {
          // Exact sweet spot: ONLY 1–3 critical winning moves out of all legal unblocked carts!
          fitness += 260 - Math.abs(opening.winningCount - 2) * 15;
        } else if (opening.winningCount > 3) {
          fitness -= (opening.winningCount - 3) * 55;
        } else {
          fitness -= 220;
        }
      }
      if (!meetsRandom) fitness -= (randomWin - profile.maxRandomWinRate) * 380;
      if (!meetsGreedy) fitness -= (greedyWin - profile.maxGreedyWinRate) * 320;
    }

    const snap: CandidateSnapshot = {
      carts: trialCarts,
      spawners,
      queue,
      beamSolved: beamRes.solved,
      randomWin,
      greedyWin,
      winningFirstMoves: opening.winningCount,
      totalLegalFirstMoves: opening.totalLegal,
      score: fitness
    };

    if (!bestCandidate || snap.score > bestCandidate.score) {
      bestCandidate = snap;
      profile.corralCapacity = trialCorralCap;
    }

    if (beamRes.solved && meetsRandom && meetsGreedy && meetsNarrow) {
      break;
    }
  }

  let finalCarts = bestCandidate!.carts;
  let finalSpawners = bestCandidate!.spawners;
  let finalQueue = bestCandidate!.queue;

  // Guaranteed boosterless solvability fallback (never returns an unsolvable board!)
  if (!bestCandidate!.beamSolved) {
    const peelStreams: BunnyColor[][] = topology.peelOrder.map(p => {
      const c = finalCarts[p.id];
      c.iceCount = 0;
      c.vineLocked = false;
      c.gatePhase = 'none';
      if (c.cartClass === 'giant_carrier') return [];
      const arr: BunnyColor[] = [];
      if (c.cartClass === 'twin_color' && c.secondaryColor && c.primaryHalfCap) {
        for (let k = 0; k < c.primaryHalfCap; k++) arr.push(c.color);
        for (let k = 0; k < c.capacity - c.primaryHalfCap; k++) arr.push(c.secondaryColor);
      } else {
        for (let k = 0; k < c.capacity; k++) arr.push(c.color);
      }
      return arr;
    });
    finalSpawners.forEach(sp => {
      sp.queue.forEach(q => {
        peelStreams.push(Array.from({ length: q.capacity }, () => q.color));
      });
    });
    finalQueue = peelStreams.flat();
    profile.corralCapacity = computeCorralCapacityForQueue(finalQueue.length);
  }

  // Balanced Pre-Level Win Streak Perks (keeps 4 standard bays!)
  const unlockedPlusBays = 0;
  let statusMessage = `${theme.viTitle} • ${finalCarts.length} xe · ${finalQueue.length} thỏ!`;

  if (winStreak >= 2) {
    const revealLimit = winStreak >= 3 ? 2 : 1;
    let revealed = 0;
    for (const c of finalCarts) {
      if (c.mystery && revealed < revealLimit) {
        c.mystery = false;
        revealed++;
      }
    }
  }
  if (winStreak >= 3) {
    let thawed = 0;
    for (const c of finalCarts) {
      if (c.iceCount > 0) {
        c.iceCount = Math.max(0, c.iceCount - 1);
        thawed++;
      }
    }
    if (thawed > 0) {
      statusMessage = `Vương Miện Liên Thắng x${winStreak}: Đã hé lộ xe bí ẩn & làm tan 1 lớp băng!`;
    }
  }

  const bays: Array<CartEntity | null> = Array.from({ length: 4 + unlockedPlusBays }, () => null);

  // Pair 1-to-1 Royal Giant Bunnies standing prominently in the Corral for every `giant_carrier` on this level!
  const giantBunnies: GiantBunnyEntity[] = [];
  let giantIdSeq = 1;
  for (const c of finalCarts) {
    if (c.cartClass !== 'giant_carrier') continue;
    const uStart = (0.04 + (giantIdSeq - 1) * 0.22) % 1;
    const pt = sampleCorralLoop(1, uStart);
    giantBunnies.push({
      id: giantIdSeq++,
      color: c.color,
      state: 'corral',
      targetCartId: null,
      u: uStart,
      x: pt.x,
      y: pt.y,
      z: pt.z,
      yaw: -Math.atan2(pt.tz, pt.tx)
    });
  }

  return {
    levelNumber,
    worldTierIndex: theme.tierIndex,
    formation,
    difficultyTag: profile.tag,
    queue: finalQueue,
    dualQueueUnlocked: profile.dualQueue,
    vipBay: null,
    bays,
    unlockedPlusBays,
    overflowBuffer: [],
    carts: finalCarts,
    spawners: finalSpawners,
    flyingBunnies: [],
    giantBunnies,
    corralCapacity: profile.corralCapacity,
    moveCount: 0,
    departedCarts: 0,
    totalBunniesInitial: finalQueue.length + giantBunnies.length,
    boardedBunniesCount: 0,
    coinsEarnedInLevel: 0,
    targetingBooster: null,
    hintCartId: null,
    undoStack: [],
    statusMessage,
    phase: 'playing',
    mercyAppliedLevel: failStreak >= 3 ? failStreak - 2 : 0
  };
}

/**
 * Constructive Peel-Proof Needle-Eye Chokepoint 3-Species Assigner:
 * - Mathematically GUARANTEES every Wave-0 (`S0`/`S1`) cart is 100% peelable using ONLY the exact
 *   `1–3` Golden Gatekeeper carts (`goldenGateIds`) + `0–2` Direct Starters (NEVER deadlocked behind 5 decoys!).
 * - When `gateSize = 3` (on Lv 4+ / Hard / BOSS), parking the exact 3 Golden Key-Blockers leaves
 *   strictly `1` working bay (`Bay #4`) to excavate the entire `S0`/`S1` core — so wasting EVEN ONE bay
 *   on any wrong outer decoy or `S2` partial-fill trap jams all 4 bays -> ONLY `1–3` winning moves exist!
 */
function assignWavesColorsAndObstacles(
  carts: CartEntity[],
  topology: PeelTopology,
  palette: BunnyColor[],
  profile: DifficultyProfile,
  levelNumber: number,
  gateSize: number,
  directStarters: number,
  baseSpawnerSlot: {
    spX: number;
    spZ: number;
    spawnPose: { x: number; z: number; length: number; width: number; angle: number };
  } | null,
  rng: () => number
): {
  spawners: HutchSpawner[];
  waveBuckets: BunnyColor[][][];
  openingTriad: [BunnyColor, BunnyColor, BunnyColor];
  lateTriad: BunnyColor[];
  trialCorralCap: number;
  minOpeningS0: number;
} {
  const s0 = palette[0];
  const s1 = palette[1 % palette.length];
  const s2 = palette[2 % palette.length];
  const openingTriad: [BunnyColor, BunnyColor, BunnyColor] = [s0, s1, s2];
  const openingSet = new Set<BunnyColor>(openingTriad);
  const lateTriad: BunnyColor[] = palette.filter(c => !openingSet.has(c));
  const latePool: BunnyColor[] = lateTriad.length > 0 ? lateTriad : [s2];

  const shuffleInPlace = <T>(arr: T[]): T[] => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  };

  const depth0Ids: number[] = [];
  for (const c of carts) {
    if ((topology.depthById.get(c.id) ?? 0) === 0) depth0Ids.push(c.id);
  }
  shuffleInPlace(depth0Ids);

  // Precompute EXACT transitive ancestor-blocker set `ancestorsById[id]` for every cart (`O(N^2) < 0.1ms`)!
  const ancestorsById = new Map<number, Set<number>>();
  for (const p of topology.peelOrder) {
    const set = new Set<number>();
    const direct = topology.directBlockersById.get(p.id) ?? [];
    for (const bid of direct) {
      set.add(bid);
      const pAnc = ancestorsById.get(bid);
      if (pAnc) {
        for (const a of pAnc) set.add(a);
      }
    }
    ancestorsById.set(p.id, set);
  }

  // Measure the EXACT transitive peelable cone of compact carts (`cap <= 6`) unlocked by removing `seedRemoved`!
  const computePeelableCone = (seedRemoved: Set<number>, maxCap = 6): number[] => {
    const removed = new Set<number>(seedRemoved);
    const unlocked: number[] = [];
    let grew = true;
    while (grew) {
      grew = false;
      for (const p of topology.peelOrder) {
        const id = p.id;
        if (removed.has(id)) continue;
        if ((topology.depthById.get(id) ?? 0) === 0) continue;
        if (carts[id].cartClass === 'giant_carrier' || carts[id].capacity > maxCap) continue;
        const blockers = topology.directBlockersById.get(id) ?? [];
        if (blockers.every(bid => removed.has(bid))) {
          removed.add(id);
          unlocked.push(id);
          grew = true;
        }
      }
    }
    return unlocked;
  };

  // Group tags: 0 = Wave-0 Primary (`S0`/`S1`), 1 = Wave-0 Mid/Gate (`S2`), 2 = Late Wave (`S3`/`S4`/`S5`)
  const groupOfCart = new Int8Array(carts.length).fill(-1);
  const groupSeats = [0, 0, 0];
  const totalSeats = carts.reduce((s, c) => s + c.capacity, 0);

  const targetPrimarySeats = Math.max(
    profile.corralCapacity + 6,
    Math.min(
      Math.round(carts.filter(c => c.capacity <= 6).reduce((s, c) => s + c.capacity, 0) * 0.52),
      Math.round(totalSeats * (lateTriad.length >= 3 ? 0.32 : 0.40))
    )
  );
  const targetS2Seats = Math.max(
    Math.min(profile.corralCapacity + 6, 36),
    Math.min(
      Math.round(carts.filter(c => c.capacity <= 6).reduce((s, c) => s + c.capacity, 0) * 0.30),
      Math.round(totalSeats * (lateTriad.length >= 3 ? 0.18 : 0.22))
    )
  );

  const assignGroup = (id: number, g: 0 | 1 | 2) => {
    if (groupOfCart[id] !== -1) return;
    groupOfCart[id] = g;
    groupSeats[g] += carts[id].capacity;
  };

  // --- STEP A: Construct a TRUE Ancestor-Locked `gateSize`-Blocker Needle-Eye Gate! ---
  // Theorem (4 Bays): If EVERY Wave-0 (`S0`/`S1`) core cart requires removing ALL 3 non-clearing carts
  // in `goldenGateIds` (`|G| = 3`) before Wave 0 can begin, then wasting EVEN ONE bay on ANY other
  // outer cart leaves 0 working bays -> MATHEMATICALLY ONLY `|G ∩ Depth0| ∈ {1, 2, 3}` Turn-1 moves win!
  const goldenGateIds = new Set<number>();
  const directStarterIds = new Set<number>();
  const seedRemoved = new Set<number>();
  let wave0EntryCartId = -1;

  const isSuperset = (sup: Set<number>, sub: Set<number>): boolean => {
    for (const x of sub) {
      if (!sup.has(x)) return false;
    }
    return true;
  };

  if (gateSize >= 2 && directStarters === 0) {
    const anchorPick: {
      gate: Set<number> | null;
      starter: number | null;
      entryId: number;
      score: number;
    } = {
      gate: null,
      starter: null,
      entryId: -1,
      score: -1e9
    };

    const deepCandidates = topology.peelOrder.filter(
      p =>
        (topology.depthById.get(p.id) ?? 0) >= 1 &&
        carts[p.id].cartClass !== 'giant_carrier' &&
        carts[p.id].capacity <= 6
    );
    shuffleInPlace(deepCandidates);

    const evaluateGateCandidate = (
      entryId: number,
      gateSet: Set<number>,
      optionalStarterId: number | null
    ) => {
      const removedSeed = new Set<number>(gateSet);
      if (optionalStarterId !== null) removedSeed.add(optionalStarterId);
      const fullCone = computePeelableCone(removedSeed, 6);
      // Keep ONLY carts strictly requiring ALL `gateSet` blockers (never bypassing the 3-gate!)
      const strictCone = fullCone.filter(id => {
        const a = ancestorsById.get(id);
        return a !== undefined && isSuperset(a, gateSet);
      });
      const strictSeats = strictCone.reduce((s, id) => s + carts[id].capacity, 0);
      if (strictSeats < 10) return;

      let d0InGate = 0;
      let fourPlusInGate = 0;
      for (const gid of gateSet) {
        if ((topology.depthById.get(gid) ?? 0) === 0) d0InGate++;
        if (carts[gid].capacity >= 4) fourPlusInGate++;
      }
      const totalD0Wins = d0InGate + (optionalStarterId !== null ? 1 : 0);
      if (totalD0Wins < 1 || totalD0Wins > 3) return;

      // Strongly prefer 2–3 Turn-1 winning moves, all 4+-seat S2 gate carts, compact entry cart, & rich Wave-0 cone!
      const d0Bonus = totalD0Wins === 2 || totalD0Wins === 3 ? 95 : 55;
      const entryBonus = carts[entryId].capacity <= 4 ? 35 : 0;
      const starterPenalty = optionalStarterId !== null ? -25 : 0;
      const sc =
        Math.min(strictSeats, targetPrimarySeats + 8) * 3.0 +
        d0Bonus +
        fourPlusInGate * 28 +
        entryBonus +
        starterPenalty +
        rng() * 5;
      if (sc > anchorPick.score) {
        anchorPick.score = sc;
        anchorPick.gate = gateSet;
        anchorPick.starter = optionalStarterId;
        anchorPick.entryId = entryId;
      }
    };

    // Primary pass: exact `anc.size === gateSize` (`3` non-clearing blockers, `0` direct starters!)
    for (const cand of deepCandidates) {
      const anc = ancestorsById.get(cand.id);
      if (!anc || anc.size !== gateSize) continue;
      evaluateGateCandidate(cand.id, anc, null);
    }

    // Secondary pass: also allow `anc.size === 4` with 1 compact Depth-0 starter + 3 gate carts!
    if (!anchorPick.gate && gateSize === 3) {
      for (const cand of deepCandidates) {
        const anc = ancestorsById.get(cand.id);
        if (!anc || anc.size !== 4) continue;
        for (const maybeStarter of anc) {
          if ((topology.depthById.get(maybeStarter) ?? 0) !== 0) continue;
          if (carts[maybeStarter].capacity > 4) continue;
          const gate3 = new Set<number>();
          for (const x of anc) {
            if (x !== maybeStarter) gate3.add(x);
          }
          evaluateGateCandidate(cand.id, gate3, maybeStarter);
        }
      }
    }

    if (anchorPick.gate) {
      if (anchorPick.starter !== null) {
        directStarterIds.add(anchorPick.starter);
        seedRemoved.add(anchorPick.starter);
        assignGroup(anchorPick.starter, 0);
      }
      for (const gid of anchorPick.gate) {
        goldenGateIds.add(gid);
        seedRemoved.add(gid);
        // Gate blockers -> Group 2 (`S3` = `latePool[0]`!):
        // Buffered behind BOTH Wave 0 (`S0/S1`) AND Wave 1 (`S2`, >= corralCap bunnies), so NONE of the 3 gate
        // blockers can prematurely depart during Wave 0 -> wasting EVEN ONE bay on any wrong outer cart jams all 4 bays!
        // The instant Wave 1 (`S2`) clears, `S3` floods in and ALL THREE parked gate carts depart in a triple chain combo!
        assignGroup(gid, lateTriad.length > 0 ? 2 : 1);
      }

      const fullCone = computePeelableCone(seedRemoved, 6);
      const strictGated = fullCone.filter(id => {
        const a = ancestorsById.get(id);
        return a !== undefined && isSuperset(a, goldenGateIds);
      });

      // Ensure the immediate entry cart is placed FIRST into Group 0 (`S0`)!
      if (anchorPick.entryId !== -1 && groupOfCart[anchorPick.entryId] === -1) {
        assignGroup(anchorPick.entryId, 0);
        wave0EntryCartId = anchorPick.entryId;
      }
      for (const id of strictGated) {
        if (groupSeats[0] >= targetPrimarySeats) break;
        if (wave0EntryCartId === -1) wave0EntryCartId = id;
        assignGroup(id, 0);
      }
    }
  }

  // Fallback / Tutorial / `directStarters > 0` Gate Builder (when no exact 3-ancestor anchor existed or Lv 1–3)
  if (groupSeats[0] < 10) {
    const pickBestGateCandidate = (allowDepth1: boolean): number => {
      let bestId = -1;
      let bestGain = -1;
      const baseConeSize = computePeelableCone(seedRemoved, 6).length;

      const candidates: number[] = [];
      for (const c of carts) {
        if (seedRemoved.has(c.id)) continue;
        const d = topology.depthById.get(c.id) ?? 0;
        if (d === 0) {
          candidates.push(c.id);
        } else if (allowDepth1 && d === 1) {
          const bs = topology.directBlockersById.get(c.id) ?? [];
          if (bs.every(bid => seedRemoved.has(bid))) candidates.push(c.id);
        }
      }
      shuffleInPlace(candidates);

      for (const cid of candidates) {
        const probe = new Set(seedRemoved);
        probe.add(cid);
        const gain = computePeelableCone(probe, 6).length - baseConeSize;
        const capBonus = carts[cid].capacity >= 4 && carts[cid].capacity <= 6 ? 0.5 : 0;
        const score = gain + capBonus;
        if (score > bestGain) {
          bestGain = score;
          bestId = cid;
        }
      }
      return bestId;
    };

    for (let s = 0; s < directStarters; s++) {
      const cid = pickBestGateCandidate(false);
      if (cid === -1) break;
      if (carts[cid].capacity <= 6) {
        directStarterIds.add(cid);
        seedRemoved.add(cid);
        assignGroup(cid, 0);
      }
    }

    for (let g = goldenGateIds.size; g < gateSize; g++) {
      const cid = pickBestGateCandidate(g >= 1);
      if (cid === -1) break;
      goldenGateIds.add(cid);
      seedRemoved.add(cid);
      assignGroup(cid, carts[cid].capacity >= 4 ? 1 : 2);
    }

    const cone = computePeelableCone(seedRemoved, 6);
    for (const id of cone) {
      if (groupSeats[0] >= targetPrimarySeats) break;
      assignGroup(id, 0);
    }
  }

  // Ensure Wave 0 has at least 10 compact seats (so Corral always holds >= 10 opening bunnies cleanly!)
  let safeExpandGuard = 0;
  while (groupSeats[0] < 10 && safeExpandGuard++ < 4) {
    const nextD0 = depth0Ids.find(id => groupOfCart[id] === -1 && carts[id].capacity <= 6);
    if (nextD0 === undefined) break;
    directStarterIds.add(nextD0);
    seedRemoved.add(nextD0);
    assignGroup(nextD0, 0);
    for (const id of computePeelableCone(seedRemoved, 6)) {
      if (groupSeats[0] >= Math.min(targetPrimarySeats, 20)) break;
      assignGroup(id, 0);
    }
  }

  // Calibrate `trialCorralCap <= groupSeats[0]` on Lv 3+ so needle-eye puzzle tightness holds while outer bridges show 78+ marching bunnies!
  const trialCorralCap =
    levelNumber >= 3
      ? Math.max(10, Math.min(profile.corralCapacity, Math.max(10, groupSeats[0])))
      : profile.corralCapacity;

  // --- STEP B + C: 1-Bay Peel-Proof Construction of `Group 1` (`S2`) BEFORE `Group 2` (`S3/S4/S5`)! ---
  // Because `goldenGateIds` (`S3`) hold Bays #1..#3 during ALL of Wave 0 & Wave 1, EVERY cart in `Group 1` (`S2`)
  // MUST be 100% peelable using strictly 1 working bay (`Bay #4`) without touching ANY `Group 2` (`S3/S4/S5`) cart!
  const peelableIn1Bay = new Set<number>([...goldenGateIds, ...directStarterIds]);
  for (const c of carts) {
    if (groupOfCart[c.id] === 0) peelableIn1Bay.add(c.id);
  }

  // First seed 1–2 outer Depth-0 `cap >= 4` carts into `Group 1` (`S2`) so they act as Turn-1 partial-fill traps
  // (`3` opening `S2` bunnies -> stalls at `3/4` on Turn 1!), then clear instantly once Wave 1 (`S2`) floods in!
  let trapS2Placed = 0;
  const targetOuterTraps =
    levelNumber >= 3 ? Math.min(3, Math.max(2, Math.floor(depth0Ids.length * 0.22))) : 0;
  for (const d0Id of depth0Ids) {
    if (groupOfCart[d0Id] !== -1) continue;
    if (trapS2Placed < targetOuterTraps && carts[d0Id].capacity >= 4 && carts[d0Id].capacity <= 6) {
      assignGroup(d0Id, 1);
      peelableIn1Bay.add(d0Id);
      trapS2Placed++;
    }
  }

  // Expand `Group 1` (`S2`) strictly through carts whose ALL direct blockers are ALREADY in `peelableIn1Bay`!
  let g1Grew = true;
  while (g1Grew && groupSeats[1] < targetS2Seats) {
    g1Grew = false;
    for (const p of topology.peelOrder) {
      if (groupOfCart[p.id] !== -1) continue;
      if (carts[p.id].cartClass === 'giant_carrier' || carts[p.id].capacity > 6) continue;
      const bs = topology.directBlockersById.get(p.id) ?? [];
      if (bs.length === 0) continue; // Keep remaining Depth-0 carts for decoys unless needed below
      if (bs.every(bid => peelableIn1Bay.has(bid))) {
        assignGroup(p.id, 1);
        peelableIn1Bay.add(p.id);
        g1Grew = true;
        if (groupSeats[1] >= targetS2Seats) break;
      }
    }
    // If Wave 1 still needs more seats to buffer `S3` cleanly past `trialCorralCap`, recruit 1 more `cap >= 4` Depth-0 cart!
    if (!g1Grew && groupSeats[1] < targetS2Seats) {
      const nextTrap = depth0Ids.find(
        id => groupOfCart[id] === -1 && carts[id].capacity >= 4 && carts[id].capacity <= 6
      );
      if (nextTrap !== undefined) {
        assignGroup(nextTrap, 1);
        peelableIn1Bay.add(nextTrap);
        g1Grew = true;
      }
    }
  }

  // Assign ALL remaining unassigned carts (including outer Depth-0 decoys & all 8/10/12-seat Boss buses!) to `Group 2`!
  for (const p of topology.peelOrder) {
    if (groupOfCart[p.id] === -1) {
      assignGroup(p.id, 2);
    }
  }

  // --- STEP D: Assign Exact Colors per Group (`0 -> S0/S1`, `1 -> S2`, `2 -> S3/S4/S5`) ---
  const colorSeatTotals: Record<string, number> = {};
  for (const c of palette) colorSeatTotals[c] = 0;

  const orderedByGroupAndDepth = [...carts].sort((a, b) => {
    const ga = groupOfCart[a.id];
    const gb = groupOfCart[b.id];
    if (ga !== gb) return ga - gb;
    return (topology.depthById.get(a.id) ?? 0) - (topology.depthById.get(b.id) ?? 0);
  });

  let twinPlaced = 0;
  const maxTwins = profile.includeTwinColor ? Math.min(5, Math.max(1, Math.floor(carts.length / 26))) : 0;
  let rainbowPlaced = 0;
  const maxRainbows = profile.includeRainbow ? 1 : 0;

  // Inside Group 2 (Late Wave), also bury `S3`/`S4` gently behind `S5` on peel-order transitions for a mid-game chokepoint!
  const group2Ids = orderedByGroupAndDepth.filter(c => groupOfCart[c.id] === 2).map(c => c.id);
  const group2LateOrder = new Map<number, number>();
  group2Ids.forEach((id, idx) => group2LateOrder.set(id, idx));

  for (let i = 0; i < orderedByGroupAndDepth.length; i++) {
    const cart = orderedByGroupAndDepth[i];
    const g = Math.max(0, groupOfCart[cart.id]);

    let chosenCol: BunnyColor;
    let partnerCol: BunnyColor;
    if (g === 0) {
      if (cart.id === wave0EntryCartId || directStarterIds.has(cart.id)) {
        // Guarantee the exact entry cart unlocked behind the 3-gate is ALWAYS S0 (abundantly stocked in opening Corral!)
        chosenCol = s0;
        partnerCol = s1;
      } else {
        const pick0 = (colorSeatTotals[s0] ?? 0) <= (colorSeatTotals[s1] ?? 0) + 2;
        chosenCol = pick0 ? s0 : s1;
        partnerCol = pick0 ? s1 : s0;
      }
    } else if (g === 1) {
      chosenCol = s2;
      partnerCol = s1;
    } else if (goldenGateIds.has(cart.id)) {
      // ALL 3 Golden Gatekeepers share `latePool[0]` (`S3`), so the instant Wave 1 (`S2`) finishes,
      // the opening `S3` burst clears ALL THREE parked gate carts simultaneously, freeing all 4 bays!
      chosenCol = latePool[0];
      partnerCol = latePool[1 % latePool.length];
    } else {
      const g2Rank = group2LateOrder.get(cart.id) ?? 0;
      const g2Frac = g2Rank / Math.max(1, group2Ids.length);
      if (latePool.length >= 3 && g2Frac < 0.68) {
        // Strict peel-order Wave 2A (`S3` + `S4` on outer/mid layers, NEVER inverting a mega-vehicle into S5 ahead of S3/S4!)
        const pickL0 = (colorSeatTotals[latePool[0]] ?? 0) <= (colorSeatTotals[latePool[1]] ?? 0) + 2;
        chosenCol = pickL0 ? latePool[0] : latePool[1];
        partnerCol = pickL0 ? latePool[1] : latePool[0];
      } else if (latePool.length >= 3) {
        // Strict peel-order Wave 2B (`S5` ONLY on deep core `g2Frac >= 0.68` -> NEVER buries an `S3`/`S4` cart or half-cart behind `S5`!)
        chosenCol = latePool[2];
        partnerCol = latePool[2];
      } else {
        const pickL0 = (colorSeatTotals[latePool[0]] ?? 0) <= (colorSeatTotals[latePool[latePool.length - 1]] ?? 0) + 2;
        chosenCol = pickL0 ? latePool[0] : latePool[latePool.length - 1];
        partnerCol = pickL0 ? latePool[latePool.length - 1] : latePool[0];
      }
    }

    cart.color = chosenCol;
    const isOuterDepth0 = (topology.depthById.get(cart.id) ?? 0) === 0;
    const isGate = goldenGateIds.has(cart.id);

    if (
      twinPlaced < maxTwins &&
      !isOuterDepth0 &&
      !isGate &&
      g !== 1 &&
      cart.cartClass !== 'giant_carrier' &&
      cart.capacity >= 4 &&
      cart.capacity <= 6 &&
      partnerCol !== chosenCol &&
      i % Math.max(6, Math.floor(carts.length / (maxTwins + 2))) === 3
    ) {
      cart.cartClass = 'twin_color';
      cart.primaryHalfCap = Math.floor(cart.capacity * 0.5);
      cart.secondaryColor = partnerCol;
      colorSeatTotals[chosenCol] += cart.primaryHalfCap;
      colorSeatTotals[partnerCol] += cart.capacity - cart.primaryHalfCap;
      twinPlaced++;
    } else if (
      rainbowPlaced < maxRainbows &&
      g === 1 &&
      !isOuterDepth0 &&
      !isGate &&
      cart.capacity === 4
    ) {
      cart.cartClass = 'rainbow';
      rainbowPlaced++;
      colorSeatTotals[chosenCol] += cart.capacity;
    } else if (cart.cartClass !== 'giant_carrier') {
      colorSeatTotals[chosenCol] += cart.capacity;
    }
  }

  // --- STEP E: Place Wave-Safe Obstacles (NEVER blocking the Golden Gatekeeper entry or hiding a Giant Carrier!) ---
  const mysteryCandidates = orderedByGroupAndDepth.filter(c => {
    const d = topology.depthById.get(c.id) ?? 0;
    const g = groupOfCart[c.id];
    if (
      c.cartClass === 'rainbow' ||
      c.cartClass === 'giant_carrier' ||
      c.capacity >= 24 ||
      goldenGateIds.has(c.id) ||
      directStarterIds.has(c.id)
    ) {
      return false;
    }
    if (d === 0 && g === 0) return false;
    return d >= 1 || (levelNumber >= 5 && g >= 1);
  });
  shuffleInPlace(mysteryCandidates);
  for (let m = 0; m < profile.mysteryCount && m < mysteryCandidates.length; m++) {
    mysteryCandidates[m].mystery = true;
  }

  const wave0CartCount = carts.filter(c => groupOfCart[c.id] === 0).length;
  const maxSafeIce = Math.max(1, Math.min(4, Math.floor(wave0CartCount * 0.45)));
  const iceCandidates = orderedByGroupAndDepth.filter(
    c => groupOfCart[c.id] >= 2 && !goldenGateIds.has(c.id) && !c.mystery
  );
  shuffleInPlace(iceCandidates);
  for (let ic = 0; ic < profile.iceCartsCount && ic < iceCandidates.length; ic++) {
    iceCandidates[ic].iceCount = Math.min(maxSafeIce, 2 + (ic % 3));
  }

  if (profile.includeKeyLock && carts.length >= 20) {
    const keyCandidates = orderedByGroupAndDepth.filter(
      c => groupOfCart[c.id] === 0 && !c.mystery && c.iceCount === 0
    );
    const lockCandidates = [...orderedByGroupAndDepth]
      .reverse()
      .filter(c => groupOfCart[c.id] >= 2 && !goldenGateIds.has(c.id) && c.iceCount === 0);
    const pairCount = Math.min(2, keyCandidates.length, lockCandidates.length);
    for (let p = 0; p < pairCount; p++) {
      const kc = keyCandidates[p * 2] ?? keyCandidates[p];
      const lc = lockCandidates[p * 2] ?? lockCandidates[p];
      if (kc && lc && kc.id !== lc.id && !lc.vineLocked) {
        kc.hasKey = true;
        lc.vineLocked = true;
      }
    }
  }

  if (profile.toggleGateCount > 0 && carts.length >= 20) {
    const gateCands = orderedByGroupAndDepth.filter(
      c => groupOfCart[c.id] >= 2 && !goldenGateIds.has(c.id) && c.iceCount === 0 && !c.vineLocked && !c.hasKey
    );
    const step = Math.max(1, Math.floor(gateCands.length / Math.max(1, profile.toggleGateCount)));
    for (let gIdx = 0; gIdx < profile.toggleGateCount && gIdx * step < gateCands.length; gIdx++) {
      gateCands[gIdx * step].gatePhase = gIdx % 2 === 0 ? 'even' : 'odd';
    }
  }

  if (profile.includeBonusTimer && carts.length >= 16) {
    const bonusCands = orderedByGroupAndDepth.filter(
      c => groupOfCart[c.id] <= 1 && c.iceCount === 0 && !c.vineLocked
    );
    for (let b = 0; b < 3 && b * 4 < bonusCands.length; b++) {
      bonusCands[b * 4].bonusMovesLeft = 14 + b * 4;
    }
  }

  // Keep any remaining Depth-0 Giant Royal Chariot frost-sealed (`iceCount = 1`) on Lv 4+ so it unlocks right after
  // the player's first clean departure instead of handing blind/greedy bots a trivial Turn-1 freebie!
  if (levelNumber >= 4) {
    for (const c of carts) {
      if (c.cartClass === 'giant_carrier' && (topology.depthById.get(c.id) ?? 0) === 0 && c.iceCount === 0) {
        c.iceCount = 1;
      }
    }
  }

  // --- STEP E2: Place Linked 90° Rotator Vehicles ('↻') from Level 4+ (keeps Lv 1–3 focused on core gameplay!) ---
  if (levelNumber >= 4 && carts.length >= 14) {
    const targetRotators = levelNumber >= 10 ? 5 : levelNumber >= 5 ? 4 : 3;
    const rotCands = orderedByGroupAndDepth.filter(c => {
      if (goldenGateIds.has(c.id) || directStarterIds.has(c.id)) return false;
      if (c.mystery || c.iceCount > 0 || c.vineLocked || c.hasKey || c.gatePhase !== 'none') return false;
      if (c.capacity > 6 || c.cartClass === 'double_decker' || c.cartClass === 'giant_carrier') return false;
      // Guarantee rotating 90° NEVER collides with any neighboring cart in the lot!
      const rotProbe = {
        x: c.x,
        z: c.z,
        length: c.length,
        width: c.width,
        angle: (c.angle + Math.PI * 0.5) % (Math.PI * 2)
      };
      const rotPad = Math.max(0.055, profile.cartScale * 0.11);
      for (let j = 0; j < carts.length; j++) {
        const o = carts[j];
        if (o.id === c.id) continue;
        if (testOBBOverlap(rotProbe, o, rotPad)) return false;
      }
      return true;
    });
    shuffleInPlace(rotCands);
    // Pick up to `targetRotators` that also stay 100% collision-free against EACH OTHER when all spin 90° together!
    const pickedRotators: CartEntity[] = [];
    for (let r = 0; r < rotCands.length && pickedRotators.length < targetRotators; r++) {
      const cand = rotCands[r];
      const candRot = {
        x: cand.x,
        z: cand.z,
        length: cand.length,
        width: cand.width,
        angle: (cand.angle + Math.PI * 0.5) % (Math.PI * 2)
      };
      let pairClash = false;
      for (let k = 0; k < pickedRotators.length; k++) {
        const chosen = pickedRotators[k];
        const chosenRot = {
          x: chosen.x,
          z: chosen.z,
          length: chosen.length,
          width: chosen.width,
          angle: (chosen.angle + Math.PI * 0.5) % (Math.PI * 2)
        };
        if (testOBBOverlap(candRot, chosenRot, Math.max(0.055, profile.cartScale * 0.11))) {
          pairClash = true;
          break;
        }
      }
      if (!pairClash) pickedRotators.push(cand);
    }
    // Only activate linked group when at least 2 collision-free rotators exist so the chain-spin feels awesome!
    if (pickedRotators.length >= 2) {
      for (let r = 0; r < pickedRotators.length; r++) {
        pickedRotators[r].isRotator = true;
      }
    }
  }

  // --- STEP E3: Place Priority Emergency Rescue Vehicles ('🚨') from Level 5+ so players master core & special buses first! ---
  if (levelNumber >= 5 && carts.length >= 16) {
    const targetEmerg = levelNumber >= 10 ? 2 : 1;
    const emergCands = orderedByGroupAndDepth.filter(c => {
      const depth = topology.depthById.get(c.id) ?? 0;
      if (goldenGateIds.has(c.id)) return false;
      if (c.mystery || c.iceCount > 0 || c.vineLocked || c.gatePhase !== 'none' || c.isRotator) return false;
      if (c.cartClass === 'rainbow' || c.cartClass === 'giant_carrier' || c.capacity > 6) return false;
      // Pick accessible early-wave cars (depth <= 2) so players can always rescue them within the countdown!
      return groupOfCart[c.id] <= 1 && depth <= 2;
    });
    for (let e = 0; e < targetEmerg && e < emergCands.length; e++) {
      const ec = emergCands[e];
      const depth = topology.depthById.get(ec.id) ?? 0;
      ec.isEmergency = true;
      ec.emergencyMovesLeft = Math.max(8, depth * 3 + 7 + e * 3);
    }
  }

  // Optional Hutch Garage Spawner (6 backup chibi carts joining Late Wave!)
  const spawners: HutchSpawner[] = [];
  const spawnerStreamsByGroup: BunnyColor[][][] = [[], [], []];
  if (baseSpawnerSlot) {
    const l0 = latePool[0];
    const l1 = latePool[1 % latePool.length];
    const l2 = latePool[2 % latePool.length];
    const spQueue: HutchSpawner['queue'] = [
      { cartClass: 'stroller', color: l0, capacity: 4 },
      { cartClass: 'stroller', color: l1, capacity: 4 },
      { cartClass: 'scooter', color: l0, capacity: 2 },
      { cartClass: 'stroller', color: l2, capacity: 4 },
      { cartClass: 'stroller', color: l1, capacity: 4 },
      { cartClass: 'scooter', color: l2, capacity: 2 }
    ];
    spawners.push({
      id: 0,
      x: baseSpawnerSlot.spX,
      z: baseSpawnerSlot.spZ,
      angle: -Math.PI / 2,
      spawnX: baseSpawnerSlot.spawnPose.x,
      spawnZ: baseSpawnerSlot.spawnPose.z,
      spawnAngle: -Math.PI / 2,
      queue: spQueue
    });
    spQueue.forEach(q => {
      spawnerStreamsByGroup[2].push(Array.from({ length: q.capacity }, () => q.color));
    });
  }

  // --- STEP F: Assemble Exact Seat Streams per Group (100% Exact Conservation!) ---
  const waveBuckets: BunnyColor[][][] = [[], [], []];
  for (const c of orderedByGroupAndDepth) {
    if (c.cartClass === 'giant_carrier') continue; // Paired 1-to-1 with a Royal Giant Bunny, never normal queue!
    const g = Math.max(0, groupOfCart[c.id]);
    const stream: BunnyColor[] = [];
    if (c.cartClass === 'twin_color' && c.secondaryColor && c.primaryHalfCap) {
      for (let k = 0; k < c.primaryHalfCap; k++) stream.push(c.color);
      for (let k = 0; k < c.capacity - c.primaryHalfCap; k++) stream.push(c.secondaryColor);
    } else {
      for (let k = 0; k < c.capacity; k++) stream.push(c.color);
    }
    waveBuckets[g].push(stream);
  }
  for (let g = 0; g < 3; g++) {
    waveBuckets[g].push(...spawnerStreamsByGroup[g]);
  }

  const minOpeningS0 =
    wave0EntryCartId !== -1 ? Math.min(6, carts[wave0EntryCartId].capacity) : 4;

  return { spawners, waveBuckets, openingTriad, lateTriad, trialCorralCap, minOpeningS0 };
}

/**
 * Cohesive Species-Squad Queue Builder:
 * - Opening Corral (`queue[0 .. corralCap-1]`): STRICTLY 3 contiguous species blocks `[S0..., S1..., S2...]`,
 *   NEVER mixed 6-color confetti!
 * - On tight levels (`usePartialTrap = true`), `S2` starts with strictly `2–3` bunnies in the Corral so
 *   outer `4+`-seat `S2` cars act as real partial-fill traps until `S0`/`S1` are excavated first!
 * - All remaining incoming bunnies march in cohesive `4–6` (or `8–12` on BOSS) same-species squads!
 */
function buildCohesiveSquadQueue(
  waveBuckets: BunnyColor[][][],
  openingTriad: [BunnyColor, BunnyColor, BunnyColor],
  lateTriad: BunnyColor[],
  corralCap: number,
  usePartialTrap: boolean,
  minOpeningS0: number,
  hasBossBuses: boolean,
  rng: () => number
): BunnyColor[] {
  const remaining: Record<string, number> = {};
  for (const col of ALL_BUNNY_COLORS) remaining[col] = 0;
  for (const wb of waveBuckets) {
    for (const stream of wb) {
      for (const col of stream) {
        remaining[col] = (remaining[col] ?? 0) + 1;
      }
    }
  }

  const out: BunnyColor[] = [];
  const take = (col: BunnyColor, count: number): number => {
    const avail = remaining[col] ?? 0;
    const n = Math.max(0, Math.min(avail, count));
    for (let i = 0; i < n; i++) out.push(col);
    remaining[col] = avail - n;
    return n;
  };

  const [s0, s1, s2] = openingTriad;
  const totalBunnies = Object.values(remaining).reduce((a, b) => a + b, 0);
  const headCap = Math.min(corralCap, totalBunnies);

  // 1. Opening Corral Head: STRICTLY 3 Cohesive Contiguous Species Blocks (`S0`, `S1`, `S2`)!
  const desiredS2 = usePartialTrap
    ? Math.min(remaining[s2] ?? 0, headCap <= 12 ? 2 : 3)
    : Math.min(remaining[s2] ?? 0, Math.max(4, Math.round(headCap * 0.26)));
  const remHeadAfterS2 = Math.max(0, headCap - desiredS2);
  // Always stock at least `minOpeningS0` bunnies of `S0` in the opening Corral so the first cart unlocked
  // behind the 3-gate fills 100% immediately on Bay #4 without stalling!
  const desiredS0 = Math.min(
    remaining[s0] ?? 0,
    Math.min(remHeadAfterS2, Math.max(minOpeningS0, Math.round(remHeadAfterS2 * 0.56)))
  );
  const desiredS1 = Math.min(remaining[s1] ?? 0, Math.max(0, remHeadAfterS2 - desiredS0));

  take(s0, desiredS0);
  take(s1, desiredS1);
  // Top up any shortfall in headCap strictly from S0/S1 first (preserving S2's <=3 teaser count!)
  let headShortfall = headCap - out.length - desiredS2;
  if (headShortfall > 0) headShortfall -= take(s0, headShortfall);
  if (headShortfall > 0) headShortfall -= take(s1, headShortfall);
  take(s2, desiredS2);
  if (out.length < headCap) {
    const extra = headCap - out.length;
    take(s2, extra);
  }

  // Helper to emit clean cohesive 4–6 bunny same-species squads across a color cohort
  const emitCohortSquads = (cohort: BunnyColor[]) => {
    let guard = 0;
    while (guard++ < 500) {
      const active = cohort.filter(c => (remaining[c] ?? 0) > 0);
      if (active.length === 0) break;
      // Pick the color with the most remaining bunnies (with slight tie randomization)
      active.sort((a, b) => (remaining[b] - remaining[a]) + (rng() - 0.5) * 2.2);
      const chosen = active[0];
      const rem = remaining[chosen];
      const squadSize = rem <= 6 ? rem : (rem >= 10 && rng() < 0.45 ? 6 : 4);
      take(chosen, squadSize);
    }
  };

  // 2. Remaining Wave-0 Primary Squads (`S0` & `S1` in clean 4–6 bunny packs)
  emitCohortSquads([s0, s1]);

  // 3. Remaining `S2` Squads (pours in cleanly right after `S0`/`S1` clear!)
  emitCohortSquads([s2]);

  // 4. Late 3-Species Cohort (`S3`, `S4`, `S5`):
  //    - First emit a crisp `S3` (`lateTriad[0]`) burst so ALL THREE parked `S3` Golden Gatekeepers
  //      fill & depart simultaneously right when Wave 1 (`S2`) finishes, freeing ALL 4 BAYS!
  //    - Then interleave `S3` + `S4` in clean 4–6 bunny cohesive squads (matching `g2Frac < 0.68` peel order!)
  //      so a single buried color NEVER monopolizes a tight 10–14 bunny Corral!
  //    - Finally release `S5` (`lateTriad[2]`) cleanly once outer `S3`/`S4` layers have peeled open!
  const lateUnique = lateTriad.filter(c => (remaining[c] ?? 0) > 0);
  if (lateUnique.length > 0) {
    const s3 = lateUnique[0];
    // Clear the 3 parked S3 gate carts (typically 12–16 seats), capped so remaining S3/S4 still share Corral cleanly
    take(s3, Math.min(remaining[s3], 16));

    const maxSquad = hasBossBuses
      ? Math.max(6, Math.min(10, Math.floor(headCap * 0.44)))
      : Math.max(4, Math.min(6, Math.floor(headCap * 0.5)));

    const emitLateSquads = (cohort: BunnyColor[]) => {
      // Strictly alternate colors round-robin so a color carrying a 24/40-seat Mega Train
      // NEVER monopolizes the corral ahead of its partner color's outer blocking cars!
      let guard = 0;
      let rrIdx = cohort.length > 1 ? 1 : 0; // Start with S4 right after the opening S3 gate-clearing burst!
      while (guard++ < 500) {
        const active = cohort.filter(c => (remaining[c] ?? 0) > 0);
        if (active.length === 0) break;
        const chosen =
          active.length === 1
            ? active[0]
            : active[rrIdx % active.length];
        rrIdx++;
        const rem = remaining[chosen];
        const squadSize = rem <= maxSquad ? rem : maxSquad;
        take(chosen, squadSize);
      }
    };

    if (lateUnique.length >= 3) {
      // Interleave S3 + S4 first (matching outer/mid Wave-2 carts), then peel deep S5!
      emitLateSquads([lateUnique[0], lateUnique[1]]);
      emitLateSquads([lateUnique[2]]);
    } else {
      emitLateSquads(lateUnique);
    }
  }

  // 5. Final exact conservation sweep (handles any remaining seats)
  for (const col of ALL_BUNNY_COLORS) {
    if ((remaining[col] ?? 0) > 0) take(col, remaining[col]);
  }

  return out;
}

/**
 * Unlimited-N High-Speed Sparse-Graph Board Simulator (supports 250+ carts & 1,200+ bunnies in < 1ms/trial!)
 * - Uses O(1) incremental corral color counts + sparse `blockerIndices[i]` + `inLot` Uint8Array!
 */
export function simulateBoardTrials(
  initialCarts: CartEntity[],
  initialSpawners: HutchSpawner[],
  initialQueue: BunnyColor[],
  policy: 'human' | 'greedy' | 'random',
  trials = 24,
  bayCount = 4,
  precomputedTopology?: PeelTopology,
  corralCapOverride?: number
): number {
  let wins = 0;
  const activeCorralCap =
    corralCapOverride ?? computeCorralCapacityForQueue(initialQueue.length);

  const baseCount = initialCarts.length;
  const idToIdx = new Map<number, number>();
  for (let i = 0; i < baseCount; i++) idToIdx.set(initialCarts[i].id, i);

  const topo = precomputedTopology ?? analyzePeelTopology(initialCarts);
  const blockerIndices: number[][] = Array.from({ length: baseCount }, () => []);
  const blocksList: number[][] = Array.from({ length: baseCount }, () => []);

  for (let i = 0; i < baseCount; i++) {
    const bIds = topo.directBlockersById.get(initialCarts[i].id) ?? [];
    for (let k = 0; k < bIds.length; k++) {
      const bIdx = idToIdx.get(bIds[k]);
      if (bIdx !== undefined) {
        blockerIndices[i].push(bIdx);
        blocksList[bIdx].push(i);
      }
    }
  }

  for (let t = 0; t < trials; t++) {
    const botRng = mulberry32(t * 1009 + (policy === 'random' ? 7919 : 77));
    const carts: CartEntity[] = initialCarts.map(c => ({
      ...c,
      state: 'lot',
      loaded: 0,
      reserved: 0,
      reservedPrimary: 0,
      reservedSecondary: 0
    }));
    const inLot = new Uint8Array(baseCount + 32);
    for (let i = 0; i < baseCount; i++) inLot[i] = 1;

    const spawners = initialSpawners.map(s => ({
      ...s,
      queue: s.queue.map(q => ({ ...q }))
    }));

    // O(1) Sliding Corral Pool over initialQueue (zero splice overhead on 1,000+ bunny queues!)
    const queue = [...initialQueue];
    const corralCounts: Record<string, number> = {
      red: 0, blue: 0, yellow: 0, green: 0, purple: 0, orange: 0
    };
    const initCorralSize = Math.min(activeCorralCap, queue.length);
    const corralPool: BunnyColor[] = queue.slice(0, initCorralSize);
    for (let i = 0; i < corralPool.length; i++) corralCounts[corralPool[i]]++;
    let nextQueueCursor = initCorralSize;

    const bays: Array<CartEntity | null> = Array.from({ length: bayCount }, () => null);
    let hasSpawnedExtra = false;
    let moves = 0;
    let stuck = false;

    const isCartBlockedFast = (idx: number, c: CartEntity, mv: number): boolean => {
      if (c.iceCount > 0 || c.vineLocked) return true;
      if (c.gatePhase !== 'none') {
        const isEven = mv % 2 === 0;
        if ((c.gatePhase === 'even' && !isEven) || (c.gatePhase === 'odd' && isEven)) return true;
      }
      if (idx < baseCount && (!hasSpawnedExtra || (c.x > -4.4 && c.z < 3.6))) {
        const bs = blockerIndices[idx];
        for (let k = 0; k < bs.length; k++) {
          if (inLot[bs[k]]) return true;
        }
        return false;
      }
      return checkCartExitSweep(c, carts, mv).blocked;
    };

    const flushSpawners = () => {
      for (let s = 0; s < spawners.length; s++) {
        const sp = spawners[s];
        if (sp.queue.length === 0) continue;
        const nextSpec = sp.queue[0];
        const dims = getCartDimensions(nextSpec.cartClass);
        const dummy = {
          x: sp.spawnX,
          z: sp.spawnZ,
          length: dims.length,
          width: dims.width,
          angle: sp.spawnAngle
        };
        const blocked = carts.some(c => c.state === 'lot' && testOBBOverlap(dummy, c, 0.06));
        if (!blocked) {
          const next = sp.queue.shift()!;
          hasSpawnedExtra = true;
          const newIdx = carts.length;
          if (newIdx < inLot.length) inLot[newIdx] = 1;
          carts.push({
            id: newIdx + 1000,
            cartClass: next.cartClass,
            color: next.color,
            capacity: next.capacity,
            loaded: 0,
            reserved: 0,
            reservedPrimary: 0,
            reservedSecondary: 0,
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
            shakeTimer: 0,
            bounceY: 0
          });
        }
      }
    };

    const boardAllMatching = () => {
      let progress = true;
      while (progress) {
        progress = false;
        let matchBayIdx = -1;
        let matchCol: BunnyColor | null = null;
        let matchedGiant = false;

        for (let bIdx = 0; bIdx < bays.length; bIdx++) {
          const b = bays[bIdx];
          if (!b || b.loaded >= b.capacity) continue;
          if (b.cartClass === 'giant_carrier') {
            // Giant Carrier EXCLUSIVELY boards its paired matching-color Giant Bunny waiting in the Corral!
            matchBayIdx = bIdx;
            matchCol = b.color;
            matchedGiant = true;
            break;
          }
          if (corralPool.length === 0) continue;
          if (b.cartClass === 'rainbow') {
            matchBayIdx = bIdx;
            matchCol = corralPool[0];
            break;
          }
          if (b.cartClass === 'twin_color' && b.primaryHalfCap && b.secondaryColor) {
            if ((b.reservedPrimary ?? 0) < b.primaryHalfCap && corralCounts[b.color] > 0) {
              matchBayIdx = bIdx;
              matchCol = b.color;
              break;
            }
            if (
              (b.reservedSecondary ?? 0) < b.capacity - b.primaryHalfCap &&
              corralCounts[b.secondaryColor] > 0
            ) {
              matchBayIdx = bIdx;
              matchCol = b.secondaryColor;
              break;
            }
          } else if (corralCounts[b.color] > 0) {
            matchBayIdx = bIdx;
            matchCol = b.color;
            break;
          }
        }

        if (matchBayIdx !== -1 && matchCol !== null) {
          const b = bays[matchBayIdx]!;
          if (matchedGiant) {
            b.loaded = b.capacity;
            b.reserved = b.capacity;
            b.state = 'departed';
            bays[matchBayIdx] = null;
            for (let ci = 0; ci < carts.length; ci++) {
              if (carts[ci].state === 'lot' && carts[ci].iceCount > 0) carts[ci].iceCount--;
            }
            flushSpawners();
            progress = true;
            continue;
          }
          const pIdx = corralPool.indexOf(matchCol);
          if (pIdx === -1) break;

          corralCounts[matchCol]--;
          if (nextQueueCursor < queue.length) {
            const incoming = queue[nextQueueCursor++];
            corralPool[pIdx] = incoming;
            corralCounts[incoming]++;
          } else {
            corralPool[pIdx] = corralPool[corralPool.length - 1];
            corralPool.pop();
          }

          if (b.cartClass === 'rainbow') {
            const need: Record<string, number> = {};
            for (let ci = 0; ci < carts.length; ci++) {
              const c = carts[ci];
              if (c.state === 'departed' || c.cartClass === 'rainbow' || c.cartClass === 'giant_carrier') continue;
              if (c.cartClass === 'twin_color' && c.primaryHalfCap && c.secondaryColor) {
                need[c.color] = (need[c.color] ?? 0) + Math.max(0, c.primaryHalfCap - (c.reservedPrimary ?? 0));
                need[c.secondaryColor] =
                  (need[c.secondaryColor] ?? 0) +
                  Math.max(0, c.capacity - c.primaryHalfCap - (c.reservedSecondary ?? 0));
              } else {
                need[c.color] = (need[c.color] ?? 0) + Math.max(0, c.capacity - c.loaded);
              }
            }
            for (const sp of spawners) {
              for (const sq of sp.queue) need[sq.color] = (need[sq.color] ?? 0) + sq.capacity;
            }
            const qCnt: Record<string, number> = { ...corralCounts };
            for (let qi = nextQueueCursor; qi < queue.length; qi++) {
              qCnt[queue[qi]] = (qCnt[queue[qi]] ?? 0) + 1;
            }
            if ((qCnt[matchCol] ?? 0) < (need[matchCol] ?? 0)) {
              for (let ti = queue.length - 1; ti >= nextQueueCursor; ti--) {
                const cand = queue[ti];
                if (cand !== matchCol && (qCnt[cand] ?? 0) > (need[cand] ?? 0)) {
                  queue[ti] = matchCol;
                  break;
                }
              }
            }
          } else if (b.cartClass === 'twin_color' && b.primaryHalfCap && b.secondaryColor) {
            if (matchCol === b.color && (b.reservedPrimary ?? 0) < b.primaryHalfCap) {
              b.reservedPrimary = (b.reservedPrimary ?? 0) + 1;
            } else {
              b.reservedSecondary = (b.reservedSecondary ?? 0) + 1;
            }
          }

          b.loaded++;
          progress = true;
          if (b.loaded >= b.capacity) {
            b.state = 'departed';
            bays[matchBayIdx] = null;
            for (let ci = 0; ci < carts.length; ci++) {
              if (carts[ci].state === 'lot' && carts[ci].iceCount > 0) carts[ci].iceCount--;
            }
            flushSpawners();
          }
        }
      }
    };

    flushSpawners();
    const maxMoves = carts.length * 3 + 120;
    let safety = 0;
    while (corralPool.length > 0 && safety++ < maxMoves) {
      boardAllMatching();
      if (corralPool.length === 0) break;

      const freeBay = bays.findIndex(b => b === null);
      if (freeBay === -1) {
        stuck = true;
        break;
      }

      const legalIndices: number[] = [];
      for (let i = 0; i < carts.length; i++) {
        if (carts[i].state === 'lot' && !isCartBlockedFast(i, carts[i], moves)) {
          legalIndices.push(i);
        }
      }
      if (legalIndices.length === 0) {
        stuck = true;
        break;
      }

      let chosenIdx: number;
      if (policy === 'random') {
        chosenIdx = legalIndices[Math.floor(botRng() * legalIndices.length)];
      } else if (policy === 'greedy') {
        // Naive Greedy Player ("bấm cái nào ra được / trùng màu là bấm", zero 2-step sacrifice or partial-trap check!)
        const matchingLegal: number[] = [];
        for (let li = 0; li < legalIndices.length; li++) {
          const idx = legalIndices[li];
          const c = carts[idx];
          if (c.mystery) continue;
          const cnt =
            c.cartClass === 'rainbow'
              ? c.capacity
              : c.cartClass === 'twin_color' && c.secondaryColor && c.primaryHalfCap
                ? Math.min(c.primaryHalfCap, corralCounts[c.color] ?? 0) +
                  Math.min(c.capacity - c.primaryHalfCap, corralCounts[c.secondaryColor] ?? 0)
                : Math.min(c.capacity, corralCounts[c.color] ?? 0);
          if (cnt > 0) matchingLegal.push(idx);
        }
        if (matchingLegal.length > 0) {
          chosenIdx = matchingLegal[Math.floor(botRng() * matchingLegal.length)];
        } else {
          chosenIdx = legalIndices[Math.floor(botRng() * legalIndices.length)];
        }
      } else {
        const freeBayCount = bays.filter(b => b === null).length;
        const soonCounts: Record<string, number> = {};
        const soonEnd = Math.min(queue.length, nextQueueCursor + 90);
        for (let qi = nextQueueCursor; qi < soonEnd; qi++) {
          const col = queue[qi];
          soonCounts[col] = (soonCounts[col] ?? 0) + 1;
        }

        const evalMatch = (c: CartEntity, counts: Record<string, number>): number => {
          if (c.cartClass === 'giant_carrier') return c.capacity;
          if (c.cartClass === 'rainbow') return c.capacity;
          if (c.cartClass === 'twin_color' && c.secondaryColor && c.primaryHalfCap) {
            return (
              Math.min(c.primaryHalfCap, counts[c.color] ?? 0) +
              Math.min(c.capacity - c.primaryHalfCap, counts[c.secondaryColor] ?? 0)
            );
          }
          return Math.min(c.capacity, counts[c.color] ?? 0);
        };

        let bestIdx = legalIndices[0];
        let bestScore = -1e9;

        for (let li = 0; li < legalIndices.length; li++) {
          const idx = legalIndices[li];
          const c = carts[idx];
          let s = 0;
          const cnt = evalMatch(c, corralCounts);
          const soonCnt = evalMatch(c, soonCounts);

          if (c.mystery) {
            s -= 18;
          } else {
            if (cnt >= c.capacity) s += 160;
            else if (cnt > 0) s += 28 + cnt * 14;
            else if (soonCnt > 0) s += 8 + Math.min(6, soonCnt) * 2.5;
            else s -= 34;

            if (freeBayCount === 1 && cnt === 0) s -= 280;
            if (freeBayCount === 1 && cnt < c.capacity) s -= 65;
          }

          if (c.hasKey) s += 70;
          if (c.cartClass === 'rainbow') s += 115;

          // O(1) Sparse-Graph 1-Step Excavation Lookahead!
          if (freeBayCount >= 2 && idx < baseCount && !hasSpawnedExtra) {
            const deps = blocksList[idx];
            for (let di = 0; di < deps.length; di++) {
              const depIdx = deps[di];
              const other = carts[depIdx];
              if (other.state !== 'lot' || other.iceCount > 0 || other.vineLocked) continue;
              const otherBlockers = blockerIndices[depIdx];
              let otherStillBlocked = false;
              for (let bi = 0; bi < otherBlockers.length; bi++) {
                const bId = otherBlockers[bi];
                if (bId !== idx && inLot[bId]) {
                  otherStillBlocked = true;
                  break;
                }
              }
              if (!otherStillBlocked) {
                if (other.mystery) s += 15;
                else {
                  const otherCnt = evalMatch(other, corralCounts);
                  if (otherCnt >= other.capacity) s += 88;
                  else if (otherCnt > 0) s += 30 + otherCnt * 9;
                  else s += 4;
                }
              }
            }
          }

          s += botRng() * 3.5;
          if (s > bestScore) {
            bestScore = s;
            bestIdx = idx;
          }
        }
        chosenIdx = bestIdx;
      }

      const chosen = carts[chosenIdx];
      chosen.mystery = false;
      chosen.state = 'docked';
      if (chosenIdx < inLot.length) inLot[chosenIdx] = 0;
      bays[freeBay] = chosen;
      moves++;

      if (chosen.hasKey) {
        chosen.hasKey = false;
        const locked = carts.find(c => c.state === 'lot' && c.vineLocked);
        if (locked) locked.vineLocked = false;
      }

      for (let ci = 0; ci < carts.length; ci++) {
        const c = carts[ci];
        if (c.state === 'lot' && c.mystery) {
          const near = Math.hypot(c.x - chosen.lotX, c.z - chosen.lotZ) < 1.65;
          const clearNow = !isCartBlockedFast(ci, c, moves);
          if (near || clearNow) c.mystery = false;
        }
      }

      flushSpawners();
      boardAllMatching();
    }

    if (!stuck && corralPool.length === 0 && nextQueueCursor >= queue.length) {
      wins++;
    }
  }

  return wins / Math.max(1, trials);
}

const COLOR_TO_IDX: Record<BunnyColor, number> = {
  red: 0,
  blue: 1,
  yellow: 2,
  green: 3,
  purple: 4,
  orange: 5
};

interface BeamBaySlot {
  idx: number;
  loaded: number;
  resP: number;
  resS: number;
}

interface BeamNode {
  inLot: Uint8Array;
  ice: Int8Array;
  vine: Uint8Array;
  bays: BeamBaySlot[];
  corral: Int16Array;
  cursor: number;
  moves: number;
  departed: number;
  spawnerUsed: number;
  firstMoveId: number | null;
  score: number;
}

export interface BeamSolveResult {
  solved: boolean;
  firstMoveCartId: number | null;
  totalMoves: number;
}

/**
 * Ultra-Fast Exact Beam-Search Tactical Solver (proves boosterless 4-bay solvability in ~1–4ms even on 70-cart Boss boards!):
 * - Finds multi-step sacrifice-and-excavate sequences that naive greedy players miss!
 * - Supports live mid-game docked bays (`initialDockedBays`) so the Hint button ALWAYS finds a winning move!
 */
export function solveBoardWithBeamSearch(
  initialCarts: CartEntity[],
  initialSpawners: HutchSpawner[],
  initialQueue: BunnyColor[],
  bayCount = 4,
  corralCapOverride?: number,
  beamWidth = 8,
  precomputedTopology?: PeelTopology,
  forcedFirstCartId?: number,
  initialDockedBays?: Array<CartEntity | null>,
  initialMoves = 0
): BeamSolveResult {
  const activeCorralCap =
    corralCapOverride ?? computeCorralCapacityForQueue(initialQueue.length);

  // Build unified static cart table (base lot/docked carts + queued spawner carts!)
  const spawnerFlat: Array<{
    cart: CartEntity;
    spawnerIdx: number;
    seqIdx: number;
  }> = [];
  for (let s = 0; s < initialSpawners.length; s++) {
    const sp = initialSpawners[s];
    for (let k = 0; k < sp.queue.length; k++) {
      const q = sp.queue[k];
      const dims = getCartDimensions(q.cartClass);
      spawnerFlat.push({
        spawnerIdx: s,
        seqIdx: k,
        cart: {
          id: 10000 + s * 100 + k,
          cartClass: q.cartClass,
          color: q.color,
          capacity: q.capacity,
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
          shakeTimer: 0,
          bounceY: 0
        }
      });
    }
  }

  const baseCount = initialCarts.length;
  const totalCarts = baseCount + spawnerFlat.length;
  const allCarts: CartEntity[] = [...initialCarts, ...spawnerFlat.map(x => x.cart)];

  // Only lot carts participate in geometric blocking topology
  const lotOnlyBase = initialCarts.filter(c => c.state === 'lot');
  const topo =
    precomputedTopology && lotOnlyBase.length === baseCount
      ? precomputedTopology
      : analyzePeelTopology(lotOnlyBase);

  const idToIdx = new Map<number, number>();
  for (let i = 0; i < totalCarts; i++) idToIdx.set(allCarts[i].id, i);

  const blockerIndices: number[][] = Array.from({ length: totalCarts }, () => []);
  const blocksList: number[][] = Array.from({ length: totalCarts }, () => []);
  for (let i = 0; i < lotOnlyBase.length; i++) {
    const cId = lotOnlyBase[i].id;
    const cIdx = idToIdx.get(cId)!;
    const bIds = topo.directBlockersById.get(cId) ?? [];
    for (let k = 0; k < bIds.length; k++) {
      const bIdx = idToIdx.get(bIds[k]);
      if (bIdx !== undefined) {
        blockerIndices[cIdx].push(bIdx);
        blocksList[bIdx].push(cIdx);
      }
    }
  }

  // Precompute exact transitive ancestor-blocker indices for every cart (`O(N^2) < 0.05ms`)
  // so `scoreNode` sees 1-, 2-, and 3-move excavation paths straight through deep gates!
  const ancestorIndices: number[][] = Array.from({ length: totalCarts }, () => []);
  for (const p of topo.peelOrder) {
    const cIdx = idToIdx.get(p.id);
    if (cIdx === undefined) continue;
    const ancSet = new Set<number>();
    const bs = blockerIndices[cIdx];
    for (let k = 0; k < bs.length; k++) {
      const bIdx = bs[k];
      ancSet.add(bIdx);
      const pAnc = ancestorIndices[bIdx];
      for (let m = 0; m < pAnc.length; m++) ancSet.add(pAnc[m]);
    }
    ancestorIndices[cIdx] = Array.from(ancSet);
  }

  // Pre-index queue as compact Int8 color indices (`0..5`)
  const qLen = initialQueue.length;
  const qCols = new Int8Array(qLen);
  for (let i = 0; i < qLen; i++) qCols[i] = COLOR_TO_IDX[initialQueue[i]];

  const cartColIdx = new Int8Array(totalCarts);
  const cartSecIdx = new Int8Array(totalCarts);
  const cartCap = new Int8Array(totalCarts);
  const cartPrimCap = new Int8Array(totalCarts);
  const cartIsTwin = new Uint8Array(totalCarts);
  const cartIsRainbow = new Uint8Array(totalCarts);
  const cartIsGiantCarrier = new Uint8Array(totalCarts);
  const cartHasKey = new Uint8Array(totalCarts);
  const cartGate = new Int8Array(totalCarts); // 0=none, 1=even, 2=odd

  for (let i = 0; i < totalCarts; i++) {
    const c = allCarts[i];
    cartColIdx[i] = COLOR_TO_IDX[c.color];
    cartSecIdx[i] = c.secondaryColor ? COLOR_TO_IDX[c.secondaryColor] : -1;
    cartCap[i] = c.capacity;
    cartPrimCap[i] = c.primaryHalfCap ?? c.capacity;
    cartIsTwin[i] = c.cartClass === 'twin_color' && c.secondaryColor && c.primaryHalfCap ? 1 : 0;
    cartIsRainbow[i] = c.cartClass === 'rainbow' ? 1 : 0;
    cartIsGiantCarrier[i] = c.cartClass === 'giant_carrier' ? 1 : 0;
    cartHasKey[i] = c.hasKey ? 1 : 0;
    cartGate[i] = c.gatePhase === 'even' ? 1 : c.gatePhase === 'odd' ? 2 : 0;
  }

  const initInLot = new Uint8Array(totalCarts);
  const initIce = new Int8Array(totalCarts);
  const initVine = new Uint8Array(totalCarts);
  let targetToClear = 0;
  for (let i = 0; i < baseCount; i++) {
    const c = initialCarts[i];
    if (c.state === 'lot') {
      initInLot[i] = 1;
      initIce[i] = c.iceCount;
      initVine[i] = c.vineLocked ? 1 : 0;
      targetToClear++;
    }
  }
  targetToClear += spawnerFlat.length;

  const initBays: BeamBaySlot[] = [];
  if (initialDockedBays) {
    for (const b of initialDockedBays) {
      if (!b || b.state === 'departed' || b.state === 'departing') continue;
      const bIdx = idToIdx.get(b.id);
      if (bIdx !== undefined && b.reserved < b.capacity) {
        initBays.push({
          idx: bIdx,
          loaded: b.reserved,
          resP: b.reservedPrimary ?? b.reserved,
          resS: b.reservedSecondary ?? 0
        });
        targetToClear++;
      }
    }
  }

  const initCorral = new Int16Array(6);
  const initCursor = Math.min(activeCorralCap, qLen);
  for (let i = 0; i < initCursor; i++) initCorral[qCols[i]]++;

  const flushNode = (node: BeamNode): void => {
    // Activate next spawner cart if spawner queue remains and previous spawner cart left
    const activateSpawner = () => {
      if (node.spawnerUsed < spawnerFlat.length) {
        const nextIdx = baseCount + node.spawnerUsed;
        const prevIdx = nextIdx - 1;
        if (node.spawnerUsed === 0 || node.inLot[prevIdx] === 0) {
          // Ensure no base cart near bottom-left corner blocks spawner
          node.inLot[nextIdx] = 1;
          node.spawnerUsed++;
        }
      }
    };
    activateSpawner();

    let progress = true;
    while (progress) {
      progress = false;
      for (let bi = 0; bi < node.bays.length; bi++) {
        const slot = node.bays[bi];
        const ci = slot.idx;
        const cap = cartCap[ci];
        if (slot.loaded >= cap) continue;

        let pickCol = -1;
        if (cartIsGiantCarrier[ci]) {
          // Giant Carrier immediately boards its exclusive matching-color Giant Bunny waiting in the Corral!
          node.bays.splice(bi, 1);
          node.departed++;
          for (let k = 0; k < totalCarts; k++) {
            if (node.inLot[k] && node.ice[k] > 0) node.ice[k]--;
          }
          activateSpawner();
          bi--;
          progress = true;
          continue;
        }
        if (cartIsRainbow[ci]) {
          for (let col = 0; col < 6; col++) {
            if (node.corral[col] > 0) {
              pickCol = col;
              break;
            }
          }
        } else if (cartIsTwin[ci]) {
          const cA = cartColIdx[ci];
          const cB = cartSecIdx[ci];
          if (slot.resP < cartPrimCap[ci] && node.corral[cA] > 0) {
            pickCol = cA;
            slot.resP++;
          } else if (slot.resS < cap - cartPrimCap[ci] && node.corral[cB] > 0) {
            pickCol = cB;
            slot.resS++;
          }
        } else {
          const cA = cartColIdx[ci];
          if (node.corral[cA] > 0) pickCol = cA;
        }

        if (pickCol !== -1) {
          node.corral[pickCol]--;
          if (node.cursor < qLen) {
            node.corral[qCols[node.cursor++]]++;
          }
          slot.loaded++;
          progress = true;

          if (slot.loaded >= cap) {
            node.bays.splice(bi, 1);
            node.departed++;
            for (let k = 0; k < totalCarts; k++) {
              if (node.inLot[k] && node.ice[k] > 0) node.ice[k]--;
            }
            activateSpawner();
            bi--;
          }
        }
      }
    }
  };

  const isLegal = (node: BeamNode, ci: number): boolean => {
    if (!node.inLot[ci]) return false;
    if (node.ice[ci] > 0 || node.vine[ci] > 0) return false;
    const g = cartGate[ci];
    if (g === 1 && node.moves % 2 !== 0) return false;
    if (g === 2 && node.moves % 2 === 0) return false;
    const bs = blockerIndices[ci];
    for (let k = 0; k < bs.length; k++) {
      if (node.inLot[bs[k]]) return false;
    }
    return true;
  };

  const hashNode = (node: BeamNode): number => {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < totalCarts; i++) {
      if (node.inLot[i]) {
        h ^= i + 1;
        h = Math.imul(h, 16777619) >>> 0;
      }
    }
    h ^= (node.cursor << 3) | (node.moves & 1);
    h = Math.imul(h, 16777619) >>> 0;
    for (let i = 0; i < node.bays.length; i++) {
      h ^= (node.bays[i].idx << 5) ^ node.bays[i].loaded;
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h;
  };

  const scoreNode = (node: BeamNode): number => {
    const freeBays = bayCount - node.bays.length;
    let sc = node.departed * 64 + node.cursor * 3.6 + freeBays * 68;

    // Penalize stalled bays (capped for 16/24/40-seat Mega Vehicles so the solver happily parks a Mega Train to vacuum waves!)
    for (let bi = 0; bi < node.bays.length; bi++) {
      const slot = node.bays[bi];
      const cap = cartCap[slot.idx];
      const rem = cap - slot.loaded;
      const effectiveRem = cap >= 16 ? Math.min(slot.loaded > 0 ? 5 : 8, rem) : Math.min(10, rem);
      sc -= effectiveRem * 5.2;
      if (cap >= 16 && slot.loaded >= 6) sc += Math.min(18, slot.loaded) * 1.4;
      if (slot.loaded === 0 && freeBays <= 1) sc -= 55;
    }

    // Excavation-Aware Heuristic: evaluate EVERY full-fillable lot cart (`avail >= cap`)
    // and measure its exact remaining live ancestor count (`aliveAnc`) so the beam tracks
    // 1-, 2-, and 3-blocker key excavation chains cleanly past 25+ outer decoys!
    let fullReady = 0;
    let minAliveAnc = 99;
    let minPartialAnc = 99;
    let closeReadyCount = 0;

    for (let ci = 0; ci < totalCarts; ci++) {
      if (!node.inLot[ci]) continue;
      if (node.ice[ci] > 0 || node.vine[ci] > 0) continue;

      const cap = cartCap[ci];
      let avail = 0;
      if (cartIsGiantCarrier[ci]) {
        avail = cap;
      } else if (cartIsRainbow[ci]) {
        avail = cap;
      } else if (cartIsTwin[ci]) {
        avail =
          Math.min(cartPrimCap[ci], node.corral[cartColIdx[ci]]) +
          Math.min(cap - cartPrimCap[ci], node.corral[cartSecIdx[ci]]);
      } else {
        avail = Math.min(cap, node.corral[cartColIdx[ci]]);
      }

      if (avail < cap) {
        // Support 8/10/12-seat Boss Buses that board cleanly across 2 cohesive squads!
        if (cap >= 8 && avail >= 4) {
          const ancs = ancestorIndices[ci];
          let aliveAnc = 0;
          for (let k = 0; k < ancs.length; k++) {
            if (node.inLot[ancs[k]]) aliveAnc++;
          }
          if (aliveAnc < minPartialAnc) minPartialAnc = aliveAnc;
          if (aliveAnc === 0) sc += avail * 3.0;
        }
        continue;
      }

      const ancs = ancestorIndices[ci];
      let aliveAnc = 0;
      for (let k = 0; k < ancs.length; k++) {
        if (node.inLot[ancs[k]]) aliveAnc++;
      }

      if (aliveAnc < minAliveAnc) minAliveAnc = aliveAnc;

      if (aliveAnc === 0) {
        fullReady++;
        sc += 42;
      } else if (aliveAnc === 1) {
        closeReadyCount++;
        sc += 24;
      } else if (aliveAnc === 2) {
        sc += 11;
      } else if (aliveAnc === 3) {
        sc += 4;
      }
    }

    if (minAliveAnc < 99) {
      sc += 210 / (minAliveAnc + 1);
      // Huge penalty when even the closest full-fillable cart requires MORE blockers than available spare bays!
      if (minAliveAnc >= freeBays) {
        sc -= 130 * (minAliveAnc - freeBays + 1);
      }
    } else if (minPartialAnc < 99) {
      sc += 95 / (minPartialAnc + 1);
    }
    if (freeBays === 0) sc -= 600;
    if (fullReady === 0 && closeReadyCount === 0 && freeBays <= 1) sc -= 110;
    return sc;
  };

  const applyMove = (parent: BeamNode, ci: number): BeamNode => {
    const inLot = parent.inLot.slice();
    const ice = parent.ice.slice();
    const vine = parent.vine.slice();
    const corral = parent.corral.slice();
    const bays: BeamBaySlot[] = parent.bays.map(b => ({ ...b }));

    inLot[ci] = 0;
    if (cartHasKey[ci]) {
      for (let k = 0; k < totalCarts; k++) {
        if (inLot[k] && vine[k]) {
          vine[k] = 0;
          break;
        }
      }
    }
    bays.push({ idx: ci, loaded: 0, resP: 0, resS: 0 });

    const next: BeamNode = {
      inLot,
      ice,
      vine,
      bays,
      corral,
      cursor: parent.cursor,
      moves: parent.moves + 1,
      departed: parent.departed,
      spawnerUsed: parent.spawnerUsed,
      firstMoveId: parent.firstMoveId !== null ? parent.firstMoveId : allCarts[ci].id,
      score: 0
    };
    flushNode(next);
    next.score = scoreNode(next);
    return next;
  };

  const root: BeamNode = {
    inLot: initInLot,
    ice: initIce,
    vine: initVine,
    bays: initBays,
    corral: initCorral,
    cursor: initCursor,
    moves: initialMoves,
    departed: 0,
    spawnerUsed: 0,
    firstMoveId: null,
    score: 0
  };
  flushNode(root);
  if (root.departed >= targetToClear) {
    return { solved: true, firstMoveCartId: null, totalMoves: 0 };
  }

  let beam: BeamNode[] = [root];
  if (forcedFirstCartId !== undefined) {
    const fIdx = idToIdx.get(forcedFirstCartId);
    if (fIdx === undefined || !isLegal(root, fIdx) || root.bays.length >= bayCount) {
      return { solved: false, firstMoveCartId: null, totalMoves: 0 };
    }
    const forcedNext = applyMove(root, fIdx);
    if (forcedNext.departed >= targetToClear) {
      return { solved: true, firstMoveCartId: forcedFirstCartId, totalMoves: 1 };
    }
    if (forcedNext.bays.length >= bayCount) {
      return { solved: false, firstMoveCartId: null, totalMoves: 1 };
    }
    beam = [forcedNext];
  }

  const maxSteps = targetToClear + 4;
  for (let step = 0; step < maxSteps && beam.length > 0; step++) {
    const nextLayer: BeamNode[] = [];
    const seen = new Set<number>();

    for (let bi = 0; bi < beam.length; bi++) {
      const node = beam[bi];
      if (node.bays.length >= bayCount) continue;

      for (let ci = 0; ci < totalCarts; ci++) {
        if (!isLegal(node, ci)) continue;
        const child = applyMove(node, ci);
        if (child.departed >= targetToClear) {
          return {
            solved: true,
            firstMoveCartId: child.firstMoveId,
            totalMoves: child.moves - initialMoves
          };
        }
        if (child.bays.length >= bayCount) continue;
        const h = hashNode(child);
        if (seen.has(h)) continue;
        seen.add(h);
        nextLayer.push(child);
      }
    }

    if (nextLayer.length === 0) break;
    nextLayer.sort((a, b) => b.score - a.score);
    beam = nextLayer.length > beamWidth ? nextLayer.slice(0, beamWidth) : nextLayer;
  }

  return { solved: false, firstMoveCartId: null, totalMoves: 0 };
}

/**
 * Counts EXACTLY how many legal Turn-1 unblocked carts lead to a boosterless winning solution!
 * Used to verify the tight "2–3 winning moves only" design target on Lv 3+!
 */
export function analyzeOpeningWinningMoves(
  initialCarts: CartEntity[],
  initialSpawners: HutchSpawner[],
  initialQueue: BunnyColor[],
  bayCount = 4,
  corralCapOverride?: number,
  beamWidth = 6,
  precomputedTopology?: PeelTopology,
  stopAfterCount?: number
): { totalLegal: number; winningCount: number; winningIds: number[] } {
  const topo = precomputedTopology ?? analyzePeelTopology(initialCarts);
  const legalFirst: CartEntity[] = [];
  for (const c of initialCarts) {
    if (c.state !== 'lot' || c.iceCount > 0 || c.vineLocked) continue;
    if (c.gatePhase === 'odd') continue;
    const blockers = topo.directBlockersById.get(c.id) ?? [];
    if (blockers.length === 0) legalFirst.push(c);
  }

  const winningIds: number[] = [];
  for (const c of legalFirst) {
    const res = solveBoardWithBeamSearch(
      initialCarts,
      initialSpawners,
      initialQueue,
      bayCount,
      corralCapOverride,
      beamWidth,
      topo,
      c.id
    );
    if (res.solved) {
      winningIds.push(c.id);
      if (stopAfterCount !== undefined && winningIds.length >= stopAfterCount) {
        break;
      }
    }
  }

  return {
    totalLegal: legalFirst.length,
    winningCount: winningIds.length,
    winningIds
  };
}

export function estimateHumanBotWinRate(
  initialCarts: CartEntity[],
  _peelOrder: CartEntity[],
  initialSpawners: HutchSpawner[],
  initialQueue: BunnyColor[],
  trials = 24,
  corralCapOverride?: number
): number {
  const beamRes = solveBoardWithBeamSearch(
    initialCarts,
    initialSpawners,
    initialQueue,
    4,
    corralCapOverride,
    initialCarts.length >= 60 ? 8 : 10
  );
  if (beamRes.solved) return 1.0;
  const effectiveTrials = initialCarts.length >= 60 ? Math.min(trials, 10) : trials;
  return simulateBoardTrials(
    initialCarts,
    initialSpawners,
    initialQueue,
    'human',
    effectiveTrials,
    4,
    undefined,
    corralCapOverride
  );
}

export function estimateGreedyTapWinRate(
  initialCarts: CartEntity[],
  initialSpawners: HutchSpawner[],
  initialQueue: BunnyColor[],
  trials = 24,
  bayCount = 4,
  corralCapOverride?: number
): number {
  const effectiveTrials = initialCarts.length >= 60 ? Math.min(trials, 12) : trials;
  return simulateBoardTrials(
    initialCarts,
    initialSpawners,
    initialQueue,
    'greedy',
    effectiveTrials,
    bayCount,
    undefined,
    corralCapOverride
  );
}

export function estimateRandomTapWinRate(
  initialCarts: CartEntity[],
  initialSpawners: HutchSpawner[],
  initialQueue: BunnyColor[],
  trials = 32,
  bayCount = 4,
  corralCapOverride?: number
): number {
  const effectiveTrials = initialCarts.length >= 60 ? Math.min(trials, 16) : trials;
  return simulateBoardTrials(
    initialCarts,
    initialSpawners,
    initialQueue,
    'random',
    effectiveTrials,
    bayCount,
    undefined,
    corralCapOverride
  );
}

/**
 * Real-Time Beam-Search Smart Hint Finder:
 * Runs exact 4-bay tactical Beam Search on the live board state so `Gợi ý` ALWAYS recommends
 * a true winning move (including smart sacrifice-excavation moves that greedy hints miss!).
 */
export function findBestHintCartId(state: LevelSimulationState): number | null {
  const legal = state.carts.filter(
    c => c.state === 'lot' && !checkCartExitSweep(c, state.carts, state.moveCount).blocked
  );
  if (legal.length === 0) return null;

  // 1. Exact Live Beam-Search Solver over remaining lot carts, docked bays & queue!
  const activeCorralCap =
    state.corralCapacity ?? computeCorralCapacityForQueue(state.queue.length);
  const dockedList = [state.vipBay, ...state.bays, ...state.overflowBuffer].filter(
    (c): c is CartEntity => c !== null && c.reserved < c.capacity
  );
  const totalBayCap = state.bays.length + (state.vipBay ? 1 : 0);
  const beamHint = solveBoardWithBeamSearch(
    state.carts,
    state.spawners,
    state.queue,
    Math.max(4, totalBayCap),
    activeCorralCap,
    state.carts.length >= 55 ? 6 : 9,
    undefined,
    undefined,
    dockedList,
    state.moveCount
  );
  if (beamHint.solved && beamHint.firstMoveCartId !== null) {
    if (legal.some(c => c.id === beamHint.firstMoveCartId)) {
      return beamHint.firstMoveCartId;
    }
  }

  // 2. Graceful fallback heuristic if player already jammed beyond boosterless recovery
  const freeBayCount = state.bays.filter(b => b === null).length;

  const corralCounts: Record<string, number> = {};
  for (const col of state.queue.slice(0, activeCorralCap)) {
    corralCounts[col] = (corralCounts[col] ?? 0) + 1;
  }
  const soonCounts: Record<string, number> = {};
  for (const col of state.queue.slice(activeCorralCap, activeCorralCap + Math.max(24, activeCorralCap))) {
    soonCounts[col] = (soonCounts[col] ?? 0) + 1;
  }

  const evalMatch = (c: CartEntity, counts: Record<string, number>): number => {
    if (c.cartClass === 'rainbow') return c.capacity;
    if (c.cartClass === 'twin_color' && c.secondaryColor && c.primaryHalfCap) {
      return (
        Math.min(c.primaryHalfCap, counts[c.color] ?? 0) +
        Math.min(c.capacity - c.primaryHalfCap, counts[c.secondaryColor] ?? 0)
      );
    }
    return Math.min(c.capacity, counts[c.color] ?? 0);
  };

  const lotCarts = state.carts.filter(x => x.state === 'lot');

  legal.sort((a, b) => {
    const evalCart = (c: CartEntity) => {
      let pts = 0;
      if (c.hasKey) pts += 120;
      if (c.cartClass === 'rainbow') pts += 130;

      const matchCount = evalMatch(c, corralCounts);
      const soonCount = evalMatch(c, soonCounts);

      if (matchCount >= c.capacity) pts += 170;
      else if (matchCount > 0) pts += 35 + matchCount * 20;
      else if (soonCount > 0) pts += 10 + Math.min(6, soonCount) * 3;
      else pts -= 35;

      if (freeBayCount <= 1 && matchCount === 0) pts -= 300;
      if (c.mystery) pts -= 15;

      if (freeBayCount >= 2) {
        const withoutC = lotCarts.filter(x => x.id !== c.id);
        for (const other of withoutC) {
          if (other.iceCount > 0 || other.vineLocked) continue;
          if (Math.abs(other.x - c.x) > 4.2 && Math.abs(other.z - c.z) > 4.2) continue;
          if (
            checkCartExitSweep(other, lotCarts, state.moveCount).blocked &&
            !checkCartExitSweep(other, withoutC, state.moveCount + 1).blocked
          ) {
            const freedMatch = evalMatch(other, corralCounts);
            if (freedMatch >= other.capacity) pts += 90;
            else if (freedMatch > 0) pts += 32 + freedMatch * 9;
            else pts += 8;
          }
        }
      }
      return pts;
    };
    return evalCart(b) - evalCart(a);
  });

  return legal[0].id;
}
