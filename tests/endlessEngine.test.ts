import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { checkCartExitSweep, testOBBOverlap } from '../src/core/collision';
import {
  analyzeOpeningWinningMoves,
  estimateGreedyTapWinRate,
  estimateHumanBotWinRate,
  estimateRandomTapWinRate,
  findBestHintCartId,
  generateEndlessLevelState,
  solveBoardWithBeamSearch
} from '../src/core/endlessGenerator';
import {
  HEART_REGEN_MS,
  MAX_HEARTS,
  canClaimDailyTreat,
  computeLevelVictoryStars,
  getEpisodeChestReward,
  getWinStreakTierInfo,
  syncHeartsRegen
} from '../src/core/sagaSystem';
import {
  applyArrangeBooster,
  applyJumbleBooster,
  applySecondChanceRevive,
  applyUndoMove,
  canCartAcceptBunny,
  handleTapCart,
  stepSimulation
} from '../src/core/simulation';
import {
  computeUpgradeVictoryCoinBonus,
  getBunnyEvolutionPerks,
  getCartStarPerks
} from '../src/core/upgradeBonuses';
import { createCartVisualRig } from '../src/render/models/CartEvolutionFactory';
import { getBunnyEvolutionAccessoryGeometry } from '../src/render/models/RabbitFactory';
import { getCartDimensions } from '../src/core/formations';
import {
  detectLevelDiscoveries,
  getUnseenDiscoveriesForLevel
} from '../src/core/featureDiscovery';
import { BunnyColor, CartClass, CartEntity, PlayerMetaProgress } from '../src/core/types';
import { buildLiving25DDiorama, disposeDioramaGroup } from '../src/render/DioramaWorldBuilder';
import { applyDioramaRtxPbrUpgrade } from '../src/render/RtxLightingPipeline';
import { CartInstancedBatcher } from '../src/render/models/CartEvolutionFactory';
import { pickRabbitSpecies } from '../src/render/models/RabbitFactory';
import {
  ALL_BUNNY_COLORS,
  ALL_RABBIT_SPECIES_IDS,
  resolveSeasonForLevel,
  resolveWorldThemeForLevel
} from '../src/themes/WorldThemeRegistry';

function makeDummyCart(
  id: number,
  x: number,
  z: number,
  angle: number,
  length = 2.0,
  width = 1.05
): CartEntity {
  return {
    id,
    cartClass: 'stroller',
    color: 'red',
    capacity: 4,
    loaded: 0,
    reserved: 0,
    x,
    z,
    length,
    width,
    angle,
    lotX: x,
    lotZ: z,
    lotAngle: angle,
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
}

describe('Continuous 360° Swept-OBB Collision Engine', () => {
  it('detects diagonal +45° forward blockage while allowing parallel diagonal lanes to pass', () => {
    const diagAngle = Math.PI / 4; // 45 degrees
    const mover = makeDummyCart(1, 0, 0, diagAngle);
    const directlyAhead = makeDummyCart(2, 2.2, 2.2, diagAngle + Math.PI / 2);
    const parallelLane = makeDummyCart(3, -1.3, 1.3, diagAngle); // Offset perpendicular to 45° ray!

    const blockedRes = checkCartExitSweep(mover, [mover, directlyAhead], 0);
    expect(blockedRes.blocked).toBe(true);
    expect(blockedRes.blockerCart?.id).toBe(2);

    const clearParallelRes = checkCartExitSweep(mover, [mover, parallelLane], 0);
    expect(clearParallelRes.blocked).toBe(false);
  });
});

describe('Endless Solvable Level Generator & Invariants (Lv 1 -> Lv 5000)', () => {
  it('generates non-overlapping multi-angle formations with 100% seat-to-queue conservation across all 7 worlds', () => {
    const sampleLevels = [
      1, 2, 3, 4, 5, 6, 7, 8, 10, 15, 22, 35, 55, 80, 100, 145, 210, 290, 999, 5000
    ];

    for (const lv of sampleLevels) {
      const state = generateEndlessLevelState(lv, 0, 0);

      // Bounded asymptotic 2x Normal & 5x MAX Boss scale check (never bloats even at Level 5000!)
      expect(state.carts.length).toBeGreaterThanOrEqual(14);
      expect(state.carts.length).toBeLessThanOrEqual(105);

      // Strict pairwise OBB non-overlap check on initial plaza placement (including Police/Emergency & Mega cars!)
      for (let i = 0; i < state.carts.length; i++) {
        for (let j = i + 1; j < state.carts.length; j++) {
          expect(testOBBOverlap(state.carts[i], state.carts[j], 0.04)).toBe(false);
        }
      }

      // Exact total bunny conservation check (normal queue + 1-to-1 Royal Giant Bunnies!)
      const giantBunnies = state.giantBunnies ?? [];
      const totalNormalCartSeats = state.carts
        .filter(c => c.cartClass !== 'giant_carrier')
        .reduce((sum, c) => sum + c.capacity, 0);
      const totalGiantCarrierSeats = state.carts
        .filter(c => c.cartClass === 'giant_carrier')
        .reduce((sum, c) => sum + c.capacity, 0);
      const totalSpawnerSeats = state.spawners.reduce(
        (sum, sp) => sum + sp.queue.reduce((s2, item) => s2 + item.capacity, 0),
        0
      );
      expect(state.queue.length).toBe(totalNormalCartSeats + totalSpawnerSeats);
      expect(giantBunnies.length).toBe(totalGiantCarrierSeats);
      expect(state.totalBunniesInitial).toBe(state.queue.length + giantBunnies.length);

      // Per-color Giant Bunny <-> Giant Royal Chariot strict 1-to-1 color pairing
      const giantCarrierByCol: Record<string, number> = {};
      state.carts
        .filter(c => c.cartClass === 'giant_carrier')
        .forEach(c => {
          giantCarrierByCol[c.color] = (giantCarrierByCol[c.color] ?? 0) + 1;
        });
      const giantBunnyByCol: Record<string, number> = {};
      giantBunnies.forEach(g => {
        giantBunnyByCol[g.color] = (giantBunnyByCol[g.color] ?? 0) + 1;
      });
      expect(giantBunnyByCol).toEqual(giantCarrierByCol);

      // Per-color normal queue conservation (allowing rainbow wildcards to absorb remaining seats)
      const seatCounts: Record<string, number> = {};
      let wildcardSeats = 0;
      state.carts.forEach(c => {
        if (c.cartClass === 'giant_carrier') return;
        if (c.cartClass === 'rainbow') {
          wildcardSeats += c.capacity;
        } else if (c.cartClass === 'twin_color' && c.primaryHalfCap && c.secondaryColor) {
          seatCounts[c.color] = (seatCounts[c.color] ?? 0) + c.primaryHalfCap;
          seatCounts[c.secondaryColor] =
            (seatCounts[c.secondaryColor] ?? 0) + (c.capacity - c.primaryHalfCap);
        } else {
          seatCounts[c.color] = (seatCounts[c.color] ?? 0) + c.capacity;
        }
      });
      state.spawners.forEach(sp => {
        sp.queue.forEach(q => {
          seatCounts[q.color] = (seatCounts[q.color] ?? 0) + q.capacity;
        });
      });

      const queueCounts: Record<string, number> = {};
      state.queue.forEach(col => {
        queueCounts[col] = (queueCounts[col] ?? 0) + 1;
      });

      let deficitForWildcards = 0;
      Object.keys(queueCounts).forEach(col => {
        const diff = queueCounts[col] - (seatCounts[col] ?? 0);
        expect(diff).toBeGreaterThanOrEqual(0);
        deficitForWildcards += diff;
      });
      expect(deficitForWildcards).toBe(wildcardSeats);
    }
  });

  it('proves generated levels across all 8 formations are 100% boosterless solvable while enforcing needle-eye 1–3 winning moves and punishing blind & naive greedy tapping from Lv 3+', () => {
    let randomSumLv4To15 = 0;
    let greedySumLv4To15 = 0;
    let narrowNeedleEyeCount = 0;

    for (let lv = 1; lv <= 16; lv++) {
      const state = generateEndlessLevelState(lv, 0, 0);
      const cap = state.corralCapacity ?? 18;
      const beam = solveBoardWithBeamSearch(state.carts, state.spawners, state.queue, 4, cap, 10);
      expect(
        beam.solved,
        `Level ${lv} (${state.formation}, carts=${state.carts.length}) must be 100% boosterless solvable on 4 bays`
      ).toBe(true);

      const winRate = estimateHumanBotWinRate(
        state.carts,
        state.carts,
        state.spawners,
        state.queue,
        24,
        cap
      );
      expect(winRate, `Level ${lv} human/beam win rate`).toBeGreaterThan(0);

      if (lv >= 3 && lv <= 15) {
        const opening = analyzeOpeningWinningMoves(state.carts, state.spawners, state.queue, 4, cap, 8);
        expect(opening.winningCount, `Level ${lv} must have >= 1 winning Turn-1 move`).toBeGreaterThanOrEqual(1);
        if (opening.winningCount <= 3) narrowNeedleEyeCount++;

        if (lv >= 4) {
          const randomWinRate = estimateRandomTapWinRate(state.carts, state.spawners, state.queue, 20, 4, cap);
          const greedyWinRate = estimateGreedyTapWinRate(state.carts, state.spawners, state.queue, 20, 4, cap);
          randomSumLv4To15 += randomWinRate;
          greedySumLv4To15 += greedyWinRate;

          expect(
            randomWinRate,
            `Level ${lv} blind random-tap win rate must stay <= 10% (got ${(randomWinRate * 100).toFixed(0)}%)`
          ).toBeLessThanOrEqual(0.10);
          expect(
            greedyWinRate,
            `Level ${lv} naive greedy-tap win rate must stay <= 20% (got ${(greedyWinRate * 100).toFixed(0)}%)`
          ).toBeLessThanOrEqual(0.20);
        }
      }
    }

    // At least 10 of 13 levels (Lv 3..15) hit strict 1–3 winning opening moves out of 7–27 unblocked carts!
    expect(narrowNeedleEyeCount).toBeGreaterThanOrEqual(10);
    expect(randomSumLv4To15 / 12).toBeLessThanOrEqual(0.03);
    expect(greedySumLv4To15 / 12).toBeLessThanOrEqual(0.08);

    // Verify Beam-Search live Hint points strictly to a proven winning excavation move on tight boards!
    for (const tightLv of [5, 10]) {
      const s = generateEndlessLevelState(tightLv, 0, 0);
      const cap = s.corralCapacity ?? 16;
      const opening = analyzeOpeningWinningMoves(s.carts, s.spawners, s.queue, 4, cap, 8);
      expect(opening.winningCount).toBeGreaterThanOrEqual(1);
      expect(opening.winningCount).toBeLessThanOrEqual(3);
      const hintId = findBestHintCartId(s);
      expect(hintId).not.toBeNull();
      expect(opening.winningIds).toContain(hintId!);
    }

    // Verify early obstacle cadence AND 2x normal vs ~5x MAX BOSS scaling!
    const lv4 = generateEndlessLevelState(4, 0, 0);
    expect(lv4.carts.some(c => c.mystery)).toBe(true);
    expect(lv4.carts.length).toBeGreaterThanOrEqual(22);
    expect(lv4.carts.length).toBeLessThanOrEqual(42);
    const lv6 = generateEndlessLevelState(6, 0, 0);
    expect(lv6.carts.some(c => c.iceCount > 0)).toBe(true);
    const lv10 = generateEndlessLevelState(10, 0, 0);
    expect(lv10.difficultyTag).toBe('boss');
    expect(lv10.carts.length).toBeGreaterThanOrEqual(60);
    expect(lv10.carts.some(c => c.gatePhase !== 'none')).toBe(true);
    const lv15 = generateEndlessLevelState(15, 0, 0);
    expect(lv15.difficultyTag).toBe('boss');
    expect(lv15.carts.length).toBeGreaterThanOrEqual(68);
    expect(lv15.carts.some(c => c.vineLocked) && lv15.carts.some(c => c.hasKey)).toBe(true);
  });

  it('activates Mercy DDA smoothing after 3+ consecutive losses', () => {
    const normal = generateEndlessLevelState(25, 0, 0);
    const mercy = generateEndlessLevelState(25, 4, 0);
    expect(normal.mercyAppliedLevel).toBe(0);
    expect(mercy.mercyAppliedLevel).toBe(2);
    expect(mercy.carts.length).toBe(normal.carts.length); // Same layout preserved!
  });
});

describe('Boosters, Undo & Second-Chance Revive Invariants', () => {
  it('preserves exact per-color seat counts during Jumble color shuffle', () => {
    const state = generateEndlessLevelState(18, 0, 0);
    const countColors = () => {
      const m: Record<BunnyColor, number> = {
        red: 0,
        blue: 0,
        yellow: 0,
        green: 0,
        purple: 0,
        orange: 0
      };
      state.carts.forEach(c => {
        if (c.cartClass !== 'rainbow' && c.cartClass !== 'twin_color') {
          m[c.color] += c.capacity;
        }
      });
      return m;
    };

    const before = countColors();
    const applied = applyJumbleBooster(state);
    expect(applied).toBe(true);
    const after = countColors();
    expect(after).toEqual(before);
  });

  it('supports dispatching an unblocked cart, undoing before boarding, VIP lift, Arrange, and Revive', () => {
    const state = generateEndlessLevelState(4, 0, 0);
    const openCart = state.carts.find(
      c => !checkCartExitSweep(c, state.carts, state.moveCount).blocked
    );
    expect(openCart).toBeDefined();

    const tapRes = handleTapCart(state, openCart!.id);
    expect(tapRes.accepted).toBe(true);
    expect(openCart!.state).toBe('driving');

    // Undo immediately before any bunny boards
    expect(applyUndoMove(state)).toBe(true);
    expect(openCart!.state).toBe('lot');

    // VIP Lift on any cart (even blocked inner cart!)
    const anyCart = state.carts[0];
    state.targetingBooster = 'vip';
    const vipRes = handleTapCart(state, anyCart.id);
    expect(vipRes.accepted).toBe(true);
    expect(state.vipBay?.id).toBe(anyCart.id);

    // Arrange sorts matching bunnies to front of queue
    expect(applyArrangeBooster(state)).toBe(true);
    expect(canCartAcceptBunny(anyCart, state.queue[0])).toBe(true);

    // Step simulation to verify boarding & progression
    for (let step = 0; step < 30; step++) {
      stepSimulation(state, 0.05);
    }
    expect(state.boardedBunniesCount).toBeGreaterThan(0);

    // Simulate overflow state and verify Second-Chance Revive clears bays
    state.phase = 'overflow_failed';
    applySecondChanceRevive(state);
    expect(state.phase).toBe('playing');
  });

  it('opens every level with strictly 3 cohesive species flocks hopping together on dedicated meadow tracks', () => {
    for (const lv of [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 50, 5000]) {
      const state = generateEndlessLevelState(lv, 0, 0);
      const cap = state.corralCapacity ?? 16;
      const openingSlice = state.queue.slice(0, cap);
      const openingSpecies = new Set(openingSlice);

      // Strictly 3 distinct species in the opening Corral (never 4–6 color confetti!)
      expect(
        openingSpecies.size,
        `Level ${lv} opening corral must have strictly 3 cohesive species`
      ).toBe(3);

      // Queue marches in cohesive same-species squads (average run length >= 3.0!)
      let colorRuns = 1;
      for (let i = 1; i < state.queue.length; i++) {
        if (state.queue[i] !== state.queue[i - 1]) colorRuns++;
      }
      const avgRunLength = state.queue.length / colorRuns;
      expect(avgRunLength).toBeGreaterThanOrEqual(3.0);

      // Step simulation and verify every bunny of the same color shares ONE dedicated flock track & unified pace!
      stepSimulation(state, 0.05);
      const trackByColor = new Map<BunnyColor, Set<number>>();
      for (const b of state.corralBunnies ?? []) {
        const set = trackByColor.get(b.color) ?? new Set<number>();
        set.add(b.loopIndex);
        trackByColor.set(b.color, set);
      }
      expect(trackByColor.size).toBe(3);
      for (const [col, tracks] of trackByColor.entries()) {
        expect(tracks.size, `Lv ${lv} species ${col} must stay unified on 1 track`).toBe(1);
      }
    }

    // Verify all 9 famous species (including Lionhead, Angora, Holland Lop, Lion-Lop, Fuzzy Lop,
    // Half-Lop, Dutch, Netherland Dwarf, Papillon/Hotot) still appear richly across all 6 pastel colors!
    const seenSpecies = new Set<string>();
    const seenPairs = new Set<string>();
    for (let s = 0; s < 600; s++) {
      const col = ALL_BUNNY_COLORS[s % ALL_BUNNY_COLORS.length];
      const sp = pickRabbitSpecies(col, s * 37 + 13);
      seenSpecies.add(sp);
      seenPairs.add(`${sp}_${col}`);
    }
    expect(seenSpecies.size).toBe(ALL_RABBIT_SPECIES_IDS.length);
    expect(seenPairs.size).toBeGreaterThanOrEqual(45);
  });

  it('allows twin_color carts to board secondaryColor and primary color in ANY arrival order and builds the multi-layer 3D world cleanly', () => {
    const state = generateEndlessLevelState(2, 0, 0);
    const twin = makeDummyCart(99, 0, -6.35, -Math.PI * 0.5);
    twin.cartClass = 'twin_color';
    twin.color = 'yellow';
    twin.secondaryColor = 'purple';
    twin.capacity = 4;
    twin.primaryHalfCap = 2;
    twin.state = 'docked';
    twin.bayIndex = 0;

    state.carts = [twin];
    state.bays = [twin, null, null, null];
    // Secondary color ('purple') stands at #1 BEFORE primary color ('yellow')!
    state.queue = ['purple', 'yellow', 'purple', 'yellow'];
    state.totalBunniesInitial = 4;
    state.boardedBunniesCount = 0;
    state.spawners = [];

    for (let step = 0; step < 80; step++) {
      stepSimulation(state, 0.04);
    }

    expect(state.queue.length).toBe(0);
    expect(state.boardedBunniesCount).toBe(4);
    expect(twin.loaded).toBe(4);
    expect(twin.loadedSlots).toEqual(['yellow', 'yellow', 'purple', 'purple']);
    expect(['departing', 'departed']).toContain(twin.state);

    // Verify non-front bunnies inside the Shared Corral loop past the 4 Exit Gates & board WITHOUT being blocked by queue[0]!
    const corralState = generateEndlessLevelState(3, 0, 0);
    const yellowCart = makeDummyCart(101, -4.7, -6.35, -Math.PI * 0.5);
    yellowCart.color = 'yellow';
    yellowCart.capacity = 4;
    yellowCart.state = 'docked';
    yellowCart.bayIndex = 0;

    corralState.carts = [yellowCart];
    corralState.bays = [yellowCart, null, null, null];
    corralState.corralCapacity = 14;
    // 6 purple bunnies ahead of 4 yellow bunnies in the queue, plus 14 blue bunnies in the outer 3 feeder streams!
    corralState.queue = [
      'purple', 'purple', 'purple', 'purple', 'purple', 'purple',
      'yellow', 'yellow', 'yellow', 'yellow',
      ...Array.from({ length: 14 }, () => 'blue' as BunnyColor)
    ];
    corralState.totalBunniesInitial = corralState.queue.length;
    corralState.boardedBunniesCount = 0;
    corralState.spawners = [];

    for (let step = 0; step < 120; step++) {
      stepSimulation(corralState, 0.04);
      // Prove ZERO corral bunnies EVER step or poke outside the fence bounds!
      for (const b of corralState.corralBunnies ?? []) {
        expect(b.x).toBeGreaterThanOrEqual(-5.25);
        expect(b.x).toBeLessThanOrEqual(5.25);
        expect(b.z).toBeGreaterThanOrEqual(-11.15);
        if (Math.abs(b.x) > 1.06) {
          // Strictly >= 60cm behind front fence (z = -8.18) everywhere outside the ONE 2.16m Central Gate!
          expect(b.z).toBeLessThanOrEqual(-8.78);
        } else {
          expect(b.z).toBeLessThanOrEqual(-8.34);
        }
      }
    }
    // All 4 yellow bunnies circulated through the ONE Central Exit Gate, jumped onto yellowCart, AND 4 blue bunnies entered!
    expect(yellowCart.loaded).toBe(4);
    expect(['departing', 'departed']).toContain(yellowCart.state);
    expect(corralState.corralBunnies?.length).toBe(14);

    // Verify 5-level automatic weather rotation (Lv 1–5 Spring, 6–10 Summer, 11–15 Rain, 16–20 Autumn, 21–25 Winter, 26 Spring!)
    expect(resolveSeasonForLevel(1).id).toBe('spring');
    expect(resolveSeasonForLevel(5).id).toBe('spring');
    expect(resolveSeasonForLevel(6).id).toBe('summer');
    expect(resolveSeasonForLevel(10).id).toBe('summer');
    expect(resolveSeasonForLevel(11).id).toBe('rain');
    expect(resolveSeasonForLevel(15).id).toBe('rain');
    expect(resolveSeasonForLevel(16).id).toBe('autumn');
    expect(resolveSeasonForLevel(20).id).toBe('autumn');
    expect(resolveSeasonForLevel(21).id).toBe('winter');
    expect(resolveSeasonForLevel(25).id).toBe('winter');
    expect(resolveSeasonForLevel(26).id).toBe('spring');

    // Verify ALL 7 Biome Worlds (`meadow`, `bakery`, `sakura`, `tropical`, `carnival`, `royal`, `galaxy`)
    // AND ALL 5 Weather-Interactive Seasons build cleanly with 0 geometry-merge errors!
    const envGroup = new THREE.Group();
    const biomeTestLevels = [1, 6, 11, 16, 21, 26, 31];
    biomeTestLevels.forEach(lv => {
      const theme = resolveWorldThemeForLevel(lv);
      const season = resolveSeasonForLevel(lv);
      const handles = buildLiving25DDiorama(envGroup, theme, season, lv);
      expect(handles.spotPadRings.length).toBe(1);
      expect(handles.chimneyPositions.length).toBe(3);
      expect(handles.skyLightningUniform).not.toBeNull();
      expect(handles.cloudSeaUniforms).not.toBeNull();
      expect(handles.terrainShadowUniform).not.toBeNull();
      expect(handles.eastCloudNorth).not.toBeNull();
      expect(handles.eastCloudSouth).not.toBeNull();
      expect(handles.eastBarrierArm).not.toBeNull();
      expect(handles.puddleUniforms !== null).toBe(season.id === 'rain');
      expect(handles.hotAirBalloons.length).toBe(lv >= 7 ? 4 : 0);
      expect(envGroup.children.length).toBeGreaterThanOrEqual(10);
    });

    // Verify CartInstancedBatcher cleanly merges chassis + lamps + wheels across ALL 7 vehicle classes!
    const cartBatcher = new CartInstancedBatcher();
    cartBatcher.beginFrame();
    const lv15Boss = generateEndlessLevelState(15, 0, 0);
    for (const c of lv15Boss.carts) {
      const pushed = cartBatcher.pushCart(c, 2, 2, c.x, 0.1, c.z, -c.angle, 0, 0, 1.0, false, false, 0);
      expect(pushed.seatSockets.length).toBe(c.capacity);
    }
    cartBatcher.endFrame();
  });

  it('runs Candy Crush Saga hearts regeneration, 1-3 star mastery, episode chests & win-streak tiers accurately', () => {
    const baseMs = 1_700_000_000_000;
    const mockMeta: PlayerMetaProgress = {
      currentLevel: 1,
      highestLevel: 6,
      coins: 200,
      winStreak: 3,
      failStreakOnCurrent: 0,
      boosters: { vip: 1, arrange: 1, jumble: 1, magnet: 1 },
      hearts: 2,
      lastHeartRegenAt: baseMs,
      levelStars: {},
      claimedChestLevels: [],
      dailyStreakDay: 0,
      lastDailyClaimDate: '2026-12-01',
      cartStars: {
        scooter: 1,
        stroller: 1,
        pickup: 1,
        trolley: 1,
        convertible: 1,
        wagon: 1,
        double_decker: 1,
        articulated_bus: 1,
        mega_coach: 1,
        mega_train: 1,
        giant_carrier: 1,
        twin_color: 1,
        rainbow: 1
      },
      sanctuaryZones: {},
      totalBunniesRescued: 0,
      claimedQuestIds: [],
      unlockedWorlds: [0],
      soundEnabled: true,
      hapticsEnabled: true,
      colorblindBadges: false
    };

    // After 2.5 heart intervals -> +2 hearts (2 -> 4) with ~12.5m left for 5th heart
    const regened = syncHeartsRegen(mockMeta, baseMs + Math.floor(HEART_REGEN_MS * 2.5));
    expect(regened.hearts).toBe(4);
    expect(regened.nextHeartInSec).toBeGreaterThan(700);
    expect(regened.nextHeartInSec).toBeLessThanOrEqual(760);

    // After 10 intervals -> capped cleanly at MAX_HEARTS (5)
    const full = syncHeartsRegen(mockMeta, baseMs + HEART_REGEN_MS * 10);
    expect(full.hearts).toBe(MAX_HEARTS);
    expect(full.nextHeartInSec).toBe(0);

    // Generous additive 1–3 Star mastery (retrying a hard level never blocks 3 stars!)
    expect(computeLevelVictoryStars(0, false, 0)).toBe(3);
    expect(computeLevelVictoryStars(3, false, 2)).toBe(3);
    expect(computeLevelVictoryStars(0, false, 3)).toBe(2);
    expect(computeLevelVictoryStars(0, true, 2)).toBe(2);
    expect(computeLevelVictoryStars(0, true, 3)).toBe(1);
    expect(getWinStreakTierInfo(3).tier).toBe(3);
    expect(getEpisodeChestReward(5).coins).toBeGreaterThanOrEqual(100);
    expect(canClaimDailyTreat(mockMeta, '2026-12-03')).toBe(true);
    expect(canClaimDailyTreat(mockMeta, '2026-12-01')).toBe(false);
  });

  it('supports linked 90-degree rotator vehicles, priority emergency vehicles, and high-contrast monochrome focus mode', () => {
    // 1. Verify Lv 5 & Lv 10 generate collision-free linked 90° rotators and reachable emergency vehicles
    for (const lv of [5, 10]) {
      const s = generateEndlessLevelState(lv, 0, 0);
      const rotators = s.carts.filter(c => c.isRotator);
      const emergencies = s.carts.filter(c => c.isEmergency);

      expect(rotators.length, `Lv ${lv} should have >= 2 linked rotators`).toBeGreaterThanOrEqual(2);
      expect(emergencies.length, `Lv ${lv} should have >= 1 emergency vehicle`).toBeGreaterThanOrEqual(1);

      // Pairwise 90° simultaneous spin must stay 100% OBB collision-free!
      const rotatedSnapshots = rotators.map(r => ({
        ...r,
        angle: (r.angle + Math.PI * 0.5) % (Math.PI * 2)
      }));
      for (let i = 0; i < rotatedSnapshots.length; i++) {
        for (let j = i + 1; j < rotatedSnapshots.length; j++) {
          expect(testOBBOverlap(rotatedSnapshots[i], rotatedSnapshots[j], 0.02)).toBe(false);
        }
      }
    }

    // 2. Verify blocked-rotator tap spins ALL linked rotators +90° AND free-rotator tap dispatches + spins others + Undo restores angles
    const rotSim = generateEndlessLevelState(5, 0, 0);
    const r0 = makeDummyCart(501, 0, 1.5, 0, 1.4, 0.9);
    const r1 = makeDummyCart(502, -3.5, 1.5, Math.PI * 0.5, 1.4, 0.9);
    const blocker = makeDummyCart(503, 1.8, 1.5, Math.PI * 0.5, 1.6, 0.9);
    r0.isRotator = true;
    r1.isRotator = true;
    rotSim.carts = [r0, r1, blocker];
    rotSim.bays = [null, null, null, null];
    rotSim.queue = ['red', 'red', 'red', 'red', 'red', 'red', 'red', 'red', 'red', 'red', 'red', 'red'];
    rotSim.totalBunniesInitial = rotSim.queue.length;
    rotSim.spawners = [];

    // r0 faces +X directly into blocker -> tapping blocked r0 spins BOTH r0 & r1 by +90°!
    const spinRes = handleTapCart(rotSim, r0.id);
    expect(spinRes.accepted).toBe(true);
    expect(spinRes.soundEvent).toBe('rotate_group');
    expect(r0.state).toBe('lot');
    expect(r0.angle).toBeCloseTo(Math.PI * 0.5, 5);
    expect(r1.angle).toBeCloseTo(Math.PI, 5);

    // Now r0 faces +Z (completely clear!) -> tapping free r0 dispatches it AND spins r1 by another +90°!
    const dispRes = handleTapCart(rotSim, r0.id);
    expect(dispRes.accepted).toBe(true);
    expect(dispRes.soundEvent).toBe('rotate_group');
    expect(r0.state).toBe('driving');
    expect(r1.angle).toBeCloseTo(Math.PI * 1.5, 5);

    // Undo restores r0 back to lot AND rolls r1 angle back to Math.PI!
    expect(applyUndoMove(rotSim)).toBe(true);
    expect(r0.state).toBe('lot');
    expect(r1.angle).toBeCloseTo(Math.PI, 5);

    // 3. Verify Priority Emergency Vehicle countdown, bunny surge, +45 bonus coins, timeout fail & Revive +8 reset
    const emSim = generateEndlessLevelState(3, 0, 0);
    const normalCart = makeDummyCart(601, -4.0, 2.0, Math.PI, 1.4, 0.9);
    normalCart.color = 'blue';
    const emergCart = makeDummyCart(602, 4.0, 2.0, 0, 1.4, 0.9);
    emergCart.color = 'yellow';
    emergCart.isEmergency = true;
    emergCart.emergencyMovesLeft = 2;
    emSim.carts = [normalCart, emergCart];
    emSim.bays = [null, null, null, null];
    emSim.corralCapacity = 4;
    emSim.queue = ['blue', 'blue', 'blue', 'blue', 'yellow', 'yellow', 'yellow', 'yellow'];
    emSim.totalBunniesInitial = emSim.queue.length;
    emSim.spawners = [];

    // Normal dispatch ticks emergency countdown 2 -> 1
    expect(handleTapCart(emSim, normalCart.id).accepted).toBe(true);
    expect(emergCart.emergencyMovesLeft).toBe(1);

    // Rescuing emergency cart triggers siren + surges yellow bunnies to front of queue!
    const emTap = handleTapCart(emSim, emergCart.id);
    expect(emTap.accepted).toBe(true);
    expect(emTap.soundEvent).toBe('emergency_dispatch');
    expect(emSim.queue.slice(0, 4).every(c => c === 'yellow')).toBe(true);

    // Step simulation until emergency cart boards all 4 yellow bunnies and departs with +45 bonus coins!
    for (let step = 0; step < 120; step++) {
      stepSimulation(emSim, 0.04);
    }
    expect(['departing', 'departed']).toContain(emergCart.state);
    expect(emSim.coinsEarnedInLevel).toBeGreaterThanOrEqual(45);

    // Verify timeout when emergency countdown reaches 0 & Revive restores +8 moves!
    const failSim = generateEndlessLevelState(3, 0, 0);
    const cNormal = makeDummyCart(701, -4.0, 2.0, Math.PI, 1.4, 0.9);
    const cUrgent = makeDummyCart(702, 4.0, 2.0, 0, 1.4, 0.9);
    cUrgent.isEmergency = true;
    cUrgent.emergencyMovesLeft = 1;
    failSim.carts = [cNormal, cUrgent];
    failSim.bays = [null, null, null, null];
    failSim.queue = ['red', 'red', 'red', 'red', 'red', 'red', 'red', 'red'];
    failSim.totalBunniesInitial = failSim.queue.length;
    failSim.spawners = [];

    handleTapCart(failSim, cNormal.id);
    expect(cUrgent.emergencyMovesLeft).toBe(0);
    expect(failSim.phase).toBe('overflow_failed');

    applySecondChanceRevive(failSim);
    expect(failSim.phase).toBe('playing');
    expect(cUrgent.emergencyMovesLeft).toBeGreaterThanOrEqual(8);

    // 4. Verify High-Contrast Focus Mode diorama builds & disposes cleanly with zero errors!
    const hcGroup = new THREE.Group();
    const hcHandles = buildLiving25DDiorama(
      hcGroup,
      resolveWorldThemeForLevel(5),
      resolveSeasonForLevel(5),
      5,
      true
    );
    expect(hcHandles.spotPadRings.length).toBe(1);
    expect(hcHandles.hotAirBalloons.length).toBe(0);
    expect(hcGroup.children.length).toBeGreaterThanOrEqual(8);
    disposeDioramaGroup(hcGroup);
    expect(hcGroup.children.length).toBe(0);
  });

  it('handles rapid consecutive multi-car dispatches & simultaneous boarding with zero lag or state drift', () => {
    const state = generateEndlessLevelState(10, 0, 0);
    const t0 = performance.now();

    let dispatchedCount = 0;
    for (let attempt = 0; attempt < state.carts.length && dispatchedCount < 4; attempt++) {
      const c = state.carts[attempt];
      if (c.state !== 'lot') continue;
      if (!checkCartExitSweep(c, state.carts, state.moveCount).blocked) {
        const res = handleTapCart(state, c.id);
        if (res.accepted) {
          dispatchedCount++;
          // Simulate tiny 3-frame gap between rapid consecutive taps (~50ms apart)
          stepSimulation(state, 0.016);
          stepSimulation(state, 0.016);
          stepSimulation(state, 0.016);
        }
      }
    }
    expect(dispatchedCount).toBeGreaterThanOrEqual(3);

    // Step 240 frames of simultaneous multi-car driving + docking + multi-gate boarding
    for (let f = 0; f < 240; f++) {
      stepSimulation(state, 0.016);
    }
    const elapsedMs = performance.now() - t0;

    // 4 rapid dispatches + 240 full simulation frames on 60+ car Boss level must stay well under 40ms CPU total!
    expect(elapsedMs).toBeLessThan(40);
    // Queue + waiting giants + flying + boarded conservation holds 100%!
    const waitingGiants = (state.giantBunnies ?? []).filter(g => g.state === 'corral').length;
    expect(state.boardedBunniesCount + state.flyingBunnies.length + state.queue.length + waitingGiants).toBe(
      state.totalBunniesInitial
    );
  });

  it('builds unified beveled 3D rotator emblem and cleanly toggles RTX Ultra PBR upgrades', () => {
    // 1. CartInstancedBatcher builds the fixed 32-seg unified curved-arrow rotator emblem & toggles RTX clearcoat!
    const batcher = new CartInstancedBatcher();
    expect(batcher.root.children.length).toBeGreaterThanOrEqual(10);
    batcher.setRtxMode(true);
    batcher.setRtxMode(false);

    // 2. Diorama RTX PBR material upgrade & clean Cel-Toon restoration (zero leaks!)
    const stdGroup = new THREE.Group();
    const handles = buildLiving25DDiorama(
      stdGroup,
      resolveWorldThemeForLevel(1),
      resolveSeasonForLevel(1),
      1,
      false
    );
    expect(handles.waterUniforms).not.toBeNull();
    expect(handles.ultraSunbeams).not.toBeNull();
    expect(handles.ultraSunMotes).not.toBeNull();

    // Enforce strict Diorama + 50-Car Level 5 triangle optimization budgets (prevents geometry bloat regressions!)
    let dioramaTris = 0;
    stdGroup.traverse(obj => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      const g = m.geometry;
      const perMesh = g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3;
      const instCount = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1;
      dioramaTris += perMesh * instCount;
    });
    expect(dioramaTris).toBeLessThan(280000);

    const lv5Sim = generateEndlessLevelState(5, 0, 0);
    batcher.beginFrame();
    lv5Sim.carts.forEach(c => batcher.pushCart(c, 0, 1, c.x, 0.1, c.z, -c.angle, 0, 0, 1, false, false, 0));
    batcher.endFrame();
    let lv5CartTris = 0;
    batcher.root.children.forEach(ch => {
      const inst = ch as THREE.InstancedMesh;
      if (inst.isInstancedMesh && inst.count > 0 && inst.geometry) {
        const g = inst.geometry;
        const tp = g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3;
        lv5CartTris += tp * inst.count;
      }
    });
    expect(lv5CartTris).toBeLessThan(215000);

    const originalToonMeshes: Array<{ mesh: THREE.Mesh; mat: THREE.Material }> = [];
    stdGroup.traverse(obj => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.material instanceof THREE.MeshToonMaterial) {
        originalToonMeshes.push({ mesh: m, mat: m.material });
      }
    });
    expect(originalToonMeshes.length).toBeGreaterThan(5);

    applyDioramaRtxPbrUpgrade(stdGroup, true);
    const upgradedCount = originalToonMeshes.filter(
      item =>
        item.mesh.material instanceof THREE.MeshStandardMaterial ||
        item.mesh.material instanceof THREE.MeshPhysicalMaterial
    ).length;
    expect(upgradedCount).toBe(originalToonMeshes.length);

    applyDioramaRtxPbrUpgrade(stdGroup, false);
    for (const item of originalToonMeshes) {
      expect(item.mesh.material).toBe(item.mat);
    }

    disposeDioramaGroup(stdGroup);
    expect(stdGroup.children.length).toBe(0);
  });

  it('visibly evolves 3D car & bunny models across upgrade tiers and awards real speed + coin perks', () => {
    const sim = generateEndlessLevelState(5);
    const sampleCart = sim.carts[0];

    const rig1 = createCartVisualRig(sampleCart, 0, 1);
    const rig2 = createCartVisualRig(sampleCart, 0, 2);
    const rig3 = createCartVisualRig(sampleCart, 0, 3);
    const countVerts = (root: THREE.Object3D) => {
      let total = 0;
      root.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.geometry?.attributes?.position) {
          total += m.geometry.attributes.position.count;
        }
      });
      return total;
    };
    const v1 = countVerts(rig1.bodyGroup);
    const v2 = countVerts(rig2.bodyGroup);
    const v3 = countVerts(rig3.bodyGroup);
    expect(v2).toBeGreaterThan(v1);
    expect(v3).toBeGreaterThan(v2);

    const acc1 = getBunnyEvolutionAccessoryGeometry(1);
    const acc2 = getBunnyEvolutionAccessoryGeometry(2);
    const acc3 = getBunnyEvolutionAccessoryGeometry(3);
    expect(acc1.attributes.position.count).toBeGreaterThan(0);
    expect(acc2.attributes.position.count).toBeGreaterThan(acc1.attributes.position.count);
    expect(acc3.attributes.position.count).toBeGreaterThan(acc1.attributes.position.count);
    expect(acc3.attributes.aEarRig).toBeDefined();

    expect(getCartStarPerks(3).driveSpeedMult).toBeGreaterThan(getCartStarPerks(1).driveSpeedMult);
    expect(getBunnyEvolutionPerks(3).hopSpeedMult).toBeGreaterThan(getBunnyEvolutionPerks(0).hopSpeedMult);
    const bonus = computeUpgradeVictoryCoinBonus(
      {
        cartStars: {
          scooter: 3,
          stroller: 2,
          pickup: 1,
          trolley: 1,
          convertible: 1,
          wagon: 1,
          double_decker: 1,
          articulated_bus: 1,
          mega_coach: 1,
          mega_train: 2,
          giant_carrier: 1,
          twin_color: 1,
          rainbow: 1
        },
        sanctuaryZones: { berry_patch: 3, dutch_pond: 2 }
      },
      ['scooter', 'stroller', 'mega_train']
    );
    expect(bonus).toBeGreaterThan(15);
  });

  it('builds all 13 vehicle classes up to 40-seat Mega Parade Train & Giant Royal Chariot with exact seat counts and 60-FPS grounded dual-layer shadows', () => {
    const allClasses: CartClass[] = [
      'scooter',
      'stroller',
      'pickup',
      'trolley',
      'convertible',
      'wagon',
      'double_decker',
      'articulated_bus',
      'mega_coach',
      'mega_train',
      'giant_carrier',
      'twin_color',
      'rainbow'
    ];
    const batcher = new CartInstancedBatcher();
    batcher.setSunDirection(15, 22, 14);
    batcher.setRtxMode(true);
    batcher.beginFrame();

    for (let i = 0; i < allClasses.length; i++) {
      const cls = allClasses[i];
      const dims = getCartDimensions(cls, 0.62);
      const cart: CartEntity = {
        ...makeDummyCart(i + 1, i === 0 ? 0 : 9.2, i === 0 ? 1.5 : -6.35, 0, dims.length, dims.width),
        cartClass: cls,
        capacity: dims.capacity,
        secondaryColor: cls === 'twin_color' ? 'blue' : undefined,
        primaryHalfCap: cls === 'twin_color' ? 3 : undefined
      };
      const pushed = batcher.pushCart(cart, 0, 2, cart.x, i === 0 ? 0.105 : 0.048, cart.z, 0, 0, 0, 1.0, false, false, 0);
      expect(pushed.seatSockets.length, `${cls} seat sockets must match capacity ${dims.capacity}`).toBe(dims.capacity);
    }
    batcher.endFrame();

    // Dual-layer shadows: 2 instances (contact + sun-projected cast) per car, positioned strictly above plaza/road surface!
    const shadowInst = batcher.root.children[0] as THREE.InstancedMesh;
    expect(shadowInst.count).toBe(allClasses.length * 2);
    const m = new THREE.Matrix4();
    shadowInst.getMatrixAt(0, m); // Plaza car contact shadow -> y >= 0.109
    expect(m.elements[13]).toBeGreaterThan(0.108);
    shadowInst.getMatrixAt(2, m); // Bay road car contact shadow -> y >= 0.052
    expect(m.elements[13]).toBeGreaterThan(0.051);
    expect(m.elements[13]).toBeLessThan(0.08);

    // Dynamic vehicle buckets must NOT cast choppy shadow-map shadows (castShadow === false)
    batcher.root.children.forEach((child, idx) => {
      if (idx > 0 && child instanceof THREE.InstancedMesh) {
        expect(child.castShadow).toBe(false);
      }
    });

    // Level 5 & Level 10 spawn colossal 40-seat Mega Parade Train + rich diverse vehicle fleet & bigger bunny swarms!
    const lv5 = generateEndlessLevelState(5, 0, 0);
    expect(lv5.carts.some(c => c.cartClass === 'mega_train' && c.capacity === 40)).toBe(true);
    expect(lv5.totalBunniesInitial).toBeGreaterThanOrEqual(220);

    const lv10 = generateEndlessLevelState(10, 0, 0);
    expect(lv10.carts.some(c => c.cartClass === 'mega_train' && c.capacity === 40)).toBe(true);
    expect(lv10.carts.some(c => c.cartClass === 'mega_coach' && c.capacity === 24)).toBe(true);
    expect(lv10.totalBunniesInitial).toBeGreaterThanOrEqual(400);
  });

  it('keeps Levels 1-2 focused purely on core gameplay and triggers unseen discovery notifications for special vehicles & effects from Lv 3+', () => {
    const lv1 = generateEndlessLevelState(1, 0, 0);
    expect(lv1.carts.every(c => !c.isRotator && !c.isEmergency && !c.mystery && c.capacity <= 6)).toBe(true);
    expect(detectLevelDiscoveries(lv1).map(d => d.id)).toEqual(['tutorial_core']);

    const lv2 = generateEndlessLevelState(2, 0, 0);
    expect(lv2.carts.every(c => !c.isRotator && !c.isEmergency && !c.mystery && c.cartClass !== 'twin_color' && c.capacity <= 12)).toBe(true);
    expect(detectLevelDiscoveries(lv2).map(d => d.id)).toEqual(['tutorial_strategy']);

    const lv3 = generateEndlessLevelState(3, 0, 0);
    expect(lv3.carts.every(c => !c.isRotator && !c.isEmergency && !c.mystery)).toBe(true);
    const lv3Disc = detectLevelDiscoveries(lv3).map(d => d.id);
    expect(lv3Disc).toContain('vehicle_articulated_bus');

    const lv4 = generateEndlessLevelState(4, 0, 0);
    const lv4Disc = detectLevelDiscoveries(lv4).map(d => d.id);
    expect(lv4Disc).toContain('vehicle_mega_coach');
    expect(lv4Disc).toContain('vehicle_giant_carrier');
    expect(lv4Disc).toContain('mech_mystery');
    expect(lv4Disc).toContain('mech_rotator');

    const seenThroughLv4 = new Set<string>([...lv3Disc, ...lv4Disc, 'tutorial_core', 'tutorial_strategy']);
    const lv5 = generateEndlessLevelState(5, 0, 0);
    const unseenLv5 = getUnseenDiscoveriesForLevel(lv5, seenThroughLv4).map(d => d.id);
    expect(unseenLv5).toContain('vehicle_mega_train');
    expect(unseenLv5).toContain('mech_emergency');
    expect(unseenLv5).not.toContain('vehicle_articulated_bus');
    expect(unseenLv5).not.toContain('mech_mystery');
  });

  it('enforces exclusive 1-to-1 Royal Giant Bunny <-> matching Giant Chariot boarding and permanent per-species feeder bridge tracks', () => {
    const redGiantCarrier: CartEntity = {
      ...makeDummyCart(101, 0, 0, 0, 1.8, 0.9),
      cartClass: 'giant_carrier',
      color: 'red',
      capacity: 1
    };
    const blueGiantCarrier: CartEntity = {
      ...makeDummyCart(102, 0, 0, 0, 1.8, 0.9),
      cartClass: 'giant_carrier',
      color: 'blue',
      capacity: 1
    };
    const redRegularCar: CartEntity = {
      ...makeDummyCart(103, 0, 0, 0, 1.4, 0.7),
      cartClass: 'mega_train',
      color: 'red',
      capacity: 40
    };
    const rainbowCar: CartEntity = {
      ...makeDummyCart(104, 0, 0, 0, 1.4, 0.7),
      cartClass: 'rainbow',
      color: 'red',
      capacity: 4
    };

    // Strict bi-directional Giant Bunny exclusivity
    expect(canCartAcceptBunny(redGiantCarrier, 'red', true)).toBe(true);
    expect(canCartAcceptBunny(redGiantCarrier, 'red', false)).toBe(false);
    expect(canCartAcceptBunny(redGiantCarrier, 'blue', true)).toBe(false);
    expect(canCartAcceptBunny(blueGiantCarrier, 'red', true)).toBe(false);
    expect(canCartAcceptBunny(redRegularCar, 'red', true)).toBe(false);
    expect(canCartAcceptBunny(rainbowCar, 'red', true)).toBe(false);

    // End-to-end Giant Bunny boarding & +35 Royal Bonus Coins & Victory transition
    const lv4 = generateEndlessLevelState(4, 0, 0);
    expect((lv4.giantBunnies ?? []).length).toBeGreaterThanOrEqual(1);
    const lv5 = generateEndlessLevelState(5, 0, 0);
    expect((lv5.giantBunnies ?? []).length).toBeGreaterThanOrEqual(1);
    const lv10 = generateEndlessLevelState(10, 0, 0);
    expect((lv10.giantBunnies ?? []).length).toBeGreaterThanOrEqual(2);

    // Standalone Giant Bunny solo boarding simulation
    const giantState = generateEndlessLevelState(1, 0, 0);
    const soloCarrier: CartEntity = {
      ...makeDummyCart(999, 0, -2, -Math.PI / 2, 1.8, 0.9),
      cartClass: 'giant_carrier',
      color: 'purple',
      capacity: 1,
      state: 'docked',
      bayIndex: 0
    };
    giantState.carts = [soloCarrier];
    giantState.bays = [soloCarrier, null, null, null];
    giantState.queue = [];
    giantState.corralBunnies = [];
    giantState.spawners = [];
    giantState.giantBunnies = [
      { id: 1, color: 'purple', u: 0.05, x: 0, y: 0.25, z: -8.6, yaw: 0, state: 'corral', targetCartId: null }
    ];
    giantState.totalBunniesInitial = 1;
    giantState.boardedBunniesCount = 0;
    giantState.coinsEarnedInLevel = 0;
    giantState.phase = 'playing';

    for (let f = 0; f < 120; f++) {
      stepSimulation(giantState, 0.016);
      if ((giantState.phase as string) === 'won') break;
    }
    expect(giantState.phase).toBe('won');
    expect(giantState.boardedBunniesCount).toBe(1);
    expect(giantState.coinsEarnedInLevel).toBeGreaterThanOrEqual(35);
    expect(giantState.giantBunnies?.[0]?.state).toBe('seated');

    // Permanent per-species outer feeder track map: never changes or drops a species' bridge mid-level!
    const simTrack = generateEndlessLevelState(5, 0, 0);
    stepSimulation(simTrack, 0.016);
    const initialMap = { ...(simTrack.corralFlockMap ?? {}) };
    expect(Object.keys(initialMap).length).toBe(6);

    // Clear all red bunnies from corral by dispatching available unblocked carts & stepping 180 frames
    for (let i = 0; i < simTrack.carts.length; i++) {
      const c = simTrack.carts[i];
      if (c.state === 'lot' && !checkCartExitSweep(c, simTrack.carts, simTrack.moveCount).blocked) {
        handleTapCart(simTrack, c.id);
        break;
      }
    }
    for (let f = 0; f < 180; f++) {
      stepSimulation(simTrack, 0.016);
    }
    expect(simTrack.corralFlockMap).toEqual(initialMap);
  });
});
