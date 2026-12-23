export type BunnyColor = 'red' | 'blue' | 'yellow' | 'green' | 'purple' | 'orange';

export type CartCapacity = 1 | 2 | 4 | 6 | 8 | 10 | 12 | 16 | 24 | 40;

export type CartClass =
  | 'scooter'          // 2 seats, ultra-compact roadster
  | 'stroller'         // 4 seats, nimble cozy coupe
  | 'pickup'           // 4 seats, open-bed farm pickup truck
  | 'trolley'          // 6 seats, medium skylight van
  | 'convertible'      // 8 seats, open-top stretch roadster limousine
  | 'wagon'            // 10 seats, grand village tour bus
  | 'double_decker'    // 12 seats, classic 2-story sightseeing bus
  | 'articulated_bus'  // 16 seats, 3-axle bendy accordion articulated bus
  | 'mega_coach'       // 24 seats, giant 3-axle double-decker touring liner
  | 'mega_train'       // 40 seats, colossal 4-axle 2-story parade land-train!
  | 'giant_carrier'    // 1 royal throne seat — EXCLUSIVELY carries a matching-color Giant Bunny!
  | 'twin_color'       // 3+3 two-stage dual-color shuttle
  | 'rainbow';         // 4 seats wildcard (accepts any front normal bunny color!)

export type FormationKind =
  | 'nautilus_spiral'     // Level 18 style continuous 360° circular spiral
  | 'herringbone_45'      // Level 13 style ±45° / ±135° interlocking wings
  | 'leaf_wave_frame'     // Level 15 style curved diagonal wave + L-frame
  | 'amphitheater_ring'   // Level 8 style semi-circle arcs + core buses
  | 'labyrinth_spiral'    // Level 4 style square winding spiral
  | 'sunburst_pinwheel'   // Radial slanted star spokes + outer ring
  | 'heart_bouquet'       // Cozy romantic curved heart manifold
  | 'butterfly_cross';    // Twin-wing figure-X multi-angle weave

export type CartState = 'lot' | 'driving' | 'docked' | 'departing' | 'departed';

export interface Waypoint2D {
  x: number;
  z: number;
  targetAngle?: number;
}

export interface CartEntity {
  id: number;
  cartClass: CartClass;
  color: BunnyColor;
  secondaryColor?: BunnyColor; // Used by 'twin_color' dual-compartment cart
  primaryHalfCap?: number;
  reservedPrimary?: number;
  reservedSecondary?: number;
  loadedSlots?: Array<BunnyColor | null>;
  capacity: CartCapacity;
  loaded: number;
  reserved: number; // Optimistic reservation while bunnies jump through the air!
  // Continuous 2D ground-plane pose (X right, Z down-screen, angle in [0, 2π))
  x: number;
  z: number;
  length: number;
  width: number;
  angle: number;
  // Initial lot pose for Undo booster
  lotX: number;
  lotZ: number;
  lotAngle: number;
  // State & bay tracking
  state: CartState;
  bayIndex: number; // -1 if not in normal bay; 0..6 for bays 1..7
  isVipBay: boolean;
  waypoints: Waypoint2D[];
  // Advanced reference-game obstacles & mechanics
  mystery: boolean;       // '?' Burlap/Gift cover — reveals when path or neighbor clears
  iceCount: number;       // '❄' Thaws after N carts depart
  vineLocked: boolean;    // '🌿' Locked by vines until Key cart is dispatched
  hasKey: boolean;        // '🔑' Golden Carrot Key — unlocks a vine-locked cart on dispatch!
  gatePhase: 'none' | 'even' | 'odd'; // '🚧' Toggle barrier: open only on even or odd moveCount!
  bonusMovesLeft: number; // '⭐' Optional bonus coin timer (0 = none; never causes unfair loss!)
  isRotator?: boolean;    // '↻' Linked 90° turntable car: tapping 1 rotates the whole linked group 90°!
  isEmergency?: boolean;  // '🚨' Priority Emergency Rescue car with flashing siren & countdown timer!
  emergencyMovesLeft?: number; // Turns left to rescue this Emergency car from the lot before siren alarm!
  spawnerId?: number;     // Spawned from a Hutch garage
  // Visual feedback timers
  shakeTimer: number;
  bounceY: number;
}

export interface HutchSpawner {
  id: number;
  x: number;
  z: number;
  angle: number;
  spawnX: number;
  spawnZ: number;
  spawnAngle: number;
  queue: Array<{
    cartClass: CartClass;
    color: BunnyColor;
    capacity: CartCapacity;
  }>;
}

export interface FlyingBunnyAnim {
  id: number;
  color: BunnyColor;
  startX: number;
  startZ: number;
  targetCartId: number;
  seatIndex: number;
  progress: number; // 0..1 parabolic hop
  duration: number;
  isGiant?: boolean;
  giantBunnyId?: number;
}

export interface GiantBunnyEntity {
  id: number;
  color: BunnyColor;
  state: 'corral' | 'flying' | 'seated';
  targetCartId: number | null;
  u: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface CorralBunnyAgent {
  uid: number;
  color: BunnyColor;
  loopIndex: 0 | 1 | 2 | 3 | 4;
  u: number;               // 0..1 position along closed corral loop
  speedMetersPerSec: number;
  laneJitter?: number;     // Subtle formation rank offset inside its species flock
  flockRank?: number;      // Stable index inside its species flock for synchronized group hopping!
  entryProgress: number;   // 0..1 when trotting in from West/North/East Arch; 1 = circulating!
  entryStartX: number;
  entryStartZ: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface UndoSnapshot {
  cartId: number;
  wasMysteryStates: Array<{ id: number; mystery: boolean }>;
  wasRotatorAngles?: Array<{ id: number; angle: number }>;
  wasEmergencyTimers?: Array<{ id: number; left: number }>;
  moveCountBefore: number;
}

export type BoosterKind = 'vip' | 'arrange' | 'jumble' | 'magnet';

export type GraphicsQualityMode = 'smooth' | 'high' | 'rtx';

export interface BoosterInventory {
  vip: number;
  arrange: number;
  jumble: number;
  magnet: number;
}

export interface PlayerMetaProgress {
  currentLevel: number;
  highestLevel: number;
  coins: number;
  vipBayUnlocked?: boolean; // Local Android coin purchase; independent of paid ad removal.
  winStreak: number; // 0..3+ ("Giỏ Cà Rốt Liên Thắng" — Candy Crush Win Streak!)
  failStreakOnCurrent: number; // Powers 3-Strike Mercy DDA!
  boosters: BoosterInventory;
  // Candy Crush-inspired Saga Retention & Progression
  hearts: number; // 0..5 lives (regenerates 1 heart every 25 minutes)
  lastHeartRegenAt: number; // Epoch ms for offline heart regeneration
  levelStars: Record<number, 1 | 2 | 3>; // 1..3 star mastery per cleared level
  claimedChestLevels: number[]; // Milestone treasure chests claimed (Lv 5, 10, 15, ...)
  dailyStreakDay: number; // 0..6 (7-day Daily Treat calendar)
  lastDailyClaimDate: string | null; // YYYY-MM-DD local date string
  // Garage Star Evolution ★1 -> ★3 per cart class!
  cartStars: Record<CartClass, 1 | 2 | 3>;
  sanctuaryZones: Record<string, number>; // Zone ID -> Upgrade Level (0..3)
  totalBunniesRescued: number;
  claimedQuestIds: string[];
  unlockedWorlds: number[];
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  colorblindBadges: boolean;
}

export interface LevelSimulationState {
  levelNumber: number;
  worldTierIndex: number; // 0..6 (7 World Chapters)
  formation: FormationKind;
  difficultyTag: 'relax' | 'normal' | 'hard' | 'boss';
  // Queue(s): primary Figure-8 crowd + optional dual-tunnel secondary gate on Lv 110+
  queue: BunnyColor[];
  dualQueueUnlocked: boolean; // When true, front 2 bunnies can board simultaneously!
  // 8 Slanted Bays: 1 VIP Bay + up to 7 Normal Bays (4 open initially + 3 '+' expandable)
  vipBay: CartEntity | null;
  bays: Array<CartEntity | null>; // length = 4..7 (unlockedNormalBays)
  unlockedPlusBays: number;       // 0..3
  overflowBuffer: CartEntity[];   // Used by Second-Chance Revive!
  carts: CartEntity[];
  spawners: HutchSpawner[];
  flyingBunnies: FlyingBunnyAnim[];
  giantBunnies?: GiantBunnyEntity[];
  corralCapacity?: number;
  corralBunnies?: CorralBunnyAgent[];
  corralFlockMap?: Partial<Record<BunnyColor, 0 | 1 | 2>>;
  corralFlockU?: [number, number, number];
  streamScrollOffsets?: [number, number, number];
  streamExitedCounts?: [number, number, number];
  moveCount: number;
  departedCarts: number;
  totalBunniesInitial: number;
  boardedBunniesCount: number;
  coinsEarnedInLevel: number;
  // Active interactive target modes
  targetingBooster: 'vip' | 'magnet' | null;
  hintCartId: number | null;
  undoStack: UndoSnapshot[];
  statusMessage: string;
  phase: 'playing' | 'overflow_failed' | 'won';
  mercyAppliedLevel: number; // 0 = pure seed, 1+ = Mercy DDA active
}
