import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { checkCartExitSweep, pointInsideOBB } from '../core/collision';
import { TrackPoint3D, sampleFeederStreamInto } from '../core/corralTracks';
import {
  BAY_ROAD_Z,
  getSlantedBayWorldPose
} from '../core/simulation';
import { BunnyColor, CartClass, GraphicsQualityMode, LevelSimulationState } from '../core/types';
import {
  BUNNY_BREEDS,
  SEASON_CONFIGS,
  SeasonConfig,
  SeasonId,
  WORLD_THEMES,
  resolveSeasonForLevel
} from '../themes/WorldThemeRegistry';
import {
  BuiltDioramaHandles,
  buildLiving25DDiorama,
  disposeDioramaGroup
} from './DioramaWorldBuilder';
import {
  PARTICLE_PETAL,
  PARTICLE_PUFF,
  PARTICLE_STAR,
  ParticleShape,
  createParticleMesh
} from './cartoon/AmbientLife';
import { cartoonUniforms } from './cartoon/CartoonShading';
import {
  RtxPostComposer,
  applyDioramaRtxPbrUpgrade
} from './RtxLightingPipeline';
import { buildUltraEnvironment } from './ultra/UltraMaterials';
import { initUltraTextures, prepareUltraSurfaces } from './ultra/UltraTextures';
import {
  CartInstancedBatcher,
  CartVisualRig,
  createCartVisualRig
} from './models/CartEvolutionFactory';
import {
  BunnyInstancedBatcher,
  ensureBlenderRabbitModelsLoaded,
  pickRabbitSpecies,
  rabbitSoulUniforms
} from './models/RabbitFactory';
import {
  bakeVertexColorGradient,
  getCozyVertexColorMaterial,
  getCozyWoodCartMaterial
} from './shaders/CozyToyMaterial';

export interface RenderDiagnostics {
  fps: number;
  frameTimeMs: number;
  p95Ms: number;
  maxMs: number;
  spikesOver28ms: number;
  jsMaxMs: number;
  drawCalls: number;
  triangles: number;
  dpr: number;
}

/** Realistic mode uses real sun-to-sky contrast, far above the evenly lit storybook rig. */
const ULTRA_SUN_GAIN = 2.6;

const COLOR_ORDER: Record<BunnyColor, number> = {
  red: 0,
  blue: 1,
  yellow: 2,
  green: 3,
  purple: 4,
  orange: 5
};

const VILLAGE_RESIDENT_SPOTS: ReadonlyArray<
  readonly [number, number, number, number, BunnyColor, number]
> = [
  [-10.45, 0.20, -2.35, 1.1, 'red', 102],
  [-10.95, 0.18, 4.45, 1.7, 'green', 203],
  [10.85, 0.10, 4.35, -1.2, 'yellow', 304],
  [10.65, 0.10, 0.25, -2.4, 'purple', 404],
  [-3.15, 0.34, -15.25, 0.6, 'blue', 505],
  [2.55, 0.36, -15.55, -1.1, 'red', 607],
  [-6.85, 0.26, -14.85, 0.5, 'purple', 708],
  [6.45, 0.26, -14.75, -0.6, 'orange', 709],
  [-8.65, 0.22, -7.25, 0.8, 'yellow', 811],
  [8.65, 0.22, -7.15, -0.9, 'blue', 812],
  [-1.05, 0.42, -16.75, 0.15, 'green', 813],
  [4.15, 0.32, -14.65, -0.45, 'red', 814]
];

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  stretchY: number;
  tiltZ: number;
  growSpeed: number;
  life: number;
  maxLife: number;
  gravity: number;
}

interface VipBalloonLiftAnim {
  balloonGroup: THREE.Group;
  cartId: number;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  progress: number;
}

const MAX_POOLED_PARTICLES = 320;

export class ThreeGameScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sceneFog: THREE.Fog;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rtxBounceLight: THREE.DirectionalLight;
  private rtxRimLight: THREE.DirectionalLight;
  private rtxEnvMap: THREE.Texture | null = null;
  private ultraReady = false;
  private ultraPreparing = false;
  private ultraWanted = false;
  private isDisposed = false;
  private ultraNoticeEl: HTMLDivElement | null = null;
  private rtxComposer: RtxPostComposer | null = null;
  private baseCamDist = 34;
  private currentDpr = 1.5;
  private viewportW = 360;
  private viewportH = 640;
  private canvasRectLeft = 0;
  private canvasRectTop = 0;
  private canvasRectW = 360;
  private canvasRectH = 640;
  private resizeObserver: ResizeObserver | null = null;

  // Smooth Interactive Camera State (Zoom + Pan + Pitch Tilt + Yaw Orbit + Presets!)
  private targetZoom = 0.90;
  private currentZoom = 0.90;
  private targetPanX = 0;
  private currentPanX = 0;
  private targetPanZ = 0.35;
  private currentPanZ = 0.35;
  private targetPitchDeg = 55;
  private currentPitchDeg = 55;
  private targetYawDeg = -2.0;
  private currentYawDeg = -2.0;
  private bunnyCloseupActive = false;
  private menuShowcaseMode = false;
  private menuOrbitClock = 0;
  private pitchPresetIdx = 0;

  // Multi-Touch Pinch-Zoom & Smart Tap-vs-Pan Gesture State
  private activePointers = new Map<number, { x: number; y: number }>();
  private downStartX = 0;
  private downStartY = 0;
  private hasDragged = false;
  private maxTouchCount = 0;
  private isOrbitDrag = false;
  private prevPinchDist = 0;
  private prevMidX = 0;
  private prevMidY = 0;

  // Parallax + Trauma Screen Shake (per gamedev-skills/game-feel Pattern 1!)
  private targetParallaxX = 0;
  private currentParallaxX = 0;
  private trauma = 0;
  private shakeClock = 0;

  private envGroup: THREE.Group;
  private stdEnvGroup: THREE.Group;
  private hcEnvGroup: THREE.Group;
  private cartLayer: THREE.Group;
  private fxLayer: THREE.Group;

  private diorama: BuiltDioramaHandles | null = null;
  private stdDiorama: BuiltDioramaHandles | null = null;
  private hcDiorama: BuiltDioramaHandles | null = null;
  private stdDioramaBaseSig = '';
  private hcDioramaBaseSig = '';
  private bunnyBatcher: BunnyInstancedBatcher;
  private cartBatcher: CartInstancedBatcher;
  private cartRenderPos = new Map<
    number,
    {
      loaded: number;
      state: string;
      cart: LevelSimulationState['carts'][number];
      x: number;
      y: number;
      z: number;
      scale: number;
      seatSockets: THREE.Vector3[];
    }
  >();
  private cartVisualAngles = new Map<number, number>();

  // Zero-React 3D-Projected Overlay Pools (Docked Bay Seat Badges + Emergency Countdown Badges!)
  private overlayLayerEl: HTMLDivElement | null = null;
  private bayBadgePool: Array<{
    el: HTMLDivElement;
    dotEl: HTMLSpanElement;
    dot2El: HTMLSpanElement;
    txtEl: HTMLSpanElement;
    lastText: string;
    lastColor: string;
    lastColor2: string;
    lastX: number;
    lastY: number;
    visible: boolean;
  }> = [];
  private emergencyBadgePool: Array<{
    el: HTMLDivElement;
    lastText: string;
    lastUrgent: boolean;
    lastX: number;
    lastY: number;
    visible: boolean;
  }> = [];
  private readonly tmpProjVec = new THREE.Vector3();

  // Single-Draw-Call Instanced Particle Pool (0 runtime allocations!)
  private particleInst: THREE.InstancedMesh;
  private particleShapes!: THREE.InstancedBufferAttribute;
  private giantHaloInst: THREE.InstancedMesh;
  private particleSlots: PooledParticle[] = [];
  private vipBalloonAnim: VipBalloonLiftAnim | null = null;

  // East Frontier Highway Gate & Inter-Map Caravan Journey State
  private eastGateOpenProgress = 0;
  private mapTransitionPhase: 'idle' | 'departing_east' | 'arriving_west' = 'idle';
  private mapTransitionElapsed = 0;
  private caravanRig: CartVisualRig | null = null;
  private caravanX = 2.0;

  private currentLevelBuilt = -1;
  private currentThemeIdx = -1;
  private currentDioramaSignature = '';
  private seasonOverrideId: SeasonId | null = null;
  private activeSeason: SeasonConfig = SEASON_CONFIGS.spring;
  private animClock = 0;
  private puffSpawnAccum = 0;
  private chimneySmokeAccum = 0;
  private weatherSpawnAccum = 0;
  private lightningTimer = 3.2;
  private lightningFlash = 0;

  // Zero-allocation ring-buffer frametime & spike diagnostics (tracks last 300 frames!)
  private maxTargetDpr = 1.5;
  private ultraSlowStreak = 0;
  private slowFrameStreak = 0;
  private fastFrameStreak = 0;
  private frameAccumSec = 0;
  private frameCountWindow = 0;
  private lastFramePerfNow = 0;
  private readonly frameDtRing = new Float32Array(300);
  private readonly frameJsRing = new Float32Array(300);
  private readonly frameSortScratch = new Float32Array(300);
  private ringWriteIdx = 0;
  private ringFilled = 0;
  private perfDebugMode = false;
  private graphicsQuality: GraphicsQualityMode = 'high';
  private highContrastMode = false;
  private showFpsHud = false;
  private fpsBadgeEl: HTMLDivElement | null = null;
  private particleColorDirty = false;
  private readonly tmpStreamPlacedCounts: [number, number, number] = [0, 0, 0];
  private readonly tmpFeederPt: TrackPoint3D = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
  private diagnostics: RenderDiagnostics = {
    fps: 60,
    frameTimeMs: 4.0,
    p95Ms: 16.7,
    maxMs: 16.7,
    spikesOver28ms: 0,
    jsMaxMs: 2.0,
    drawCalls: 0,
    triangles: 0,
    dpr: 2.0
  };

  // Pre-allocated scratch math objects -> ZERO per-frame GC allocations!
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcVec = new THREE.Vector2();
  private readonly pickPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.35);
  private readonly tmpHitPt = new THREE.Vector3();
  private readonly tmpLookTarget = new THREE.Vector3();
  private readonly tmpEndPos = new THREE.Vector3();
  private readonly tmpPartMat = new THREE.Matrix4();
  private readonly tmpPartPos = new THREE.Vector3();
  private readonly tmpPartEuler = new THREE.Euler();
  private readonly tmpPartQuat = new THREE.Quaternion();
  private readonly tmpPartScale = new THREE.Vector3();
  private readonly tmpPartColor = new THREE.Color();

  private onSelectCart: (cartId: number) => void;
  private onSelectPlusBay: () => void;
  private lastSimState: LevelSimulationState | null = null;
  private hutchSharedGeo: THREE.BufferGeometry | null = null;

  constructor(
    container: HTMLElement,
    onSelectCart: (cartId: number) => void,
    onSelectPlusBay: () => void,
    initialMenuMode = false
  ) {
    this.container = container;
    this.onSelectCart = onSelectCart;
    this.onSelectPlusBay = onSelectPlusBay;

    // Initialize camera pose from frame 0 to exact Menu Showcase pose when launching into Menu (0 camera jump!)
    if (initialMenuMode) {
      this.menuShowcaseMode = true;
      this.menuOrbitClock = 0;
      this.targetZoom = 0.58;
      this.currentZoom = 0.58;
      this.targetPanX = 0;
      this.currentPanX = 0;
      this.targetPanZ = -11.4;
      this.currentPanZ = -11.4;
      this.targetPitchDeg = 42;
      this.currentPitchDeg = 42;
      this.targetYawDeg = 0;
      this.currentYawDeg = 0;
    }

    // Full Studio-Quality 60 FPS Cel-Toon Renderer with Baked Static Sun Shadows (0 shadow tris/frame during gameplay!)
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false
    });
    const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const isMobileViewport =
      typeof window !== 'undefined' && (window.innerWidth <= 900 || 'ontouchstart' in window);
    this.maxTargetDpr = Math.min(deviceDpr, isMobileViewport ? 1.5 : 2.0);
    this.currentDpr = this.maxTargetDpr;
    this.renderer.setPixelRatio(this.currentDpr);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // Crisp fast hardware 4-tap shadow filter!
    this.renderer.shadowMap.autoUpdate = false; // Baked ONCE per level/season -> ZERO shadow-pass work during gameplay!
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.info.autoReset = false; // Cumulative per-frame draw-call & triangle telemetry across post-processing passes!
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);
    this.initProjectedOverlayPools();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xfff5e4);
    // Warm buttercream horizon haze pushed far out so the entire courtyard & village stay crystal-sharp!
    this.sceneFog = new THREE.Fog(0xfff7e8, 108, 195);
    this.scene.fog = this.sceneFog;

    // 32° Natural Diorama Lens with far=280
    this.camera = new THREE.PerspectiveCamera(32, 1, 1.5, 280);

    // Crisp Cat Snack Bar Cel-Daylight Rig (clean vibrant lighting separation + baked static cottage/tree shadows!)
    this.hemiLight = new THREE.HemisphereLight(0xfffdf8, 0xd4e8c0, 0.88);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff8eb, 1.62);
    this.sunLight.position.set(12, 24, 13);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 72;
    this.sunLight.shadow.camera.left = -25;
    this.sunLight.shadow.camera.right = 25;
    this.sunLight.shadow.camera.top = 22;
    this.sunLight.shadow.camera.bottom = -22;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);

    // Secondary Sky Fill Bounce & Warm Golden Backlit Rim (golden-hour sunlight contrast!)
    this.rtxBounceLight = new THREE.DirectionalLight(0xa0d0ff, 0.24);
    this.rtxBounceLight.position.set(-16, 14, -14);
    this.rtxBounceLight.visible = false;
    this.scene.add(this.rtxBounceLight);

    this.rtxRimLight = new THREE.DirectionalLight(0xffd888, 0.36);
    this.rtxRimLight.position.set(-12, 10, -20);
    this.rtxRimLight.visible = false;
    this.scene.add(this.rtxRimLight);

    this.envGroup = new THREE.Group();
    this.stdEnvGroup = new THREE.Group();
    this.hcEnvGroup = new THREE.Group();
    this.hcEnvGroup.visible = false;
    this.envGroup.add(this.stdEnvGroup, this.hcEnvGroup);
    this.cartLayer = new THREE.Group();
    this.fxLayer = new THREE.Group();
    this.bunnyBatcher = new BunnyInstancedBatcher(240);
    this.cartBatcher = new CartInstancedBatcher();

    const giantRingGeo = new THREE.RingGeometry(0.68, 0.92, 28);
    giantRingGeo.rotateX(-Math.PI * 0.5);
    this.giantHaloInst = new THREE.InstancedMesh(
      giantRingGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffd54f,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
        depthWrite: false
      }),
      6
    );
    this.giantHaloInst.count = 0;
    this.giantHaloInst.frustumCulled = false;
    this.giantHaloInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.particleInst = this.initInstancedParticlePool();
    this.fxLayer.add(this.particleInst, this.giantHaloInst);

    this.scene.add(
      this.envGroup,
      this.cartLayer,
      this.cartBatcher.root,
      this.bunnyBatcher.root,
      this.fxLayer
    );

    // Kick off async load of Blender 5.3 sculpted `.glb` rabbits immediately
    ensureBlenderRabbitModelsLoaded();

    this.handleResize();

    // Expose standard Three.js debug/QA handle on window; ONLY emit #root[data-perf] when `?perf=1` is requested!
    if (typeof window !== 'undefined') {
      (window as unknown as Record<string, unknown>).__BUNNY_PERF__ = () => this.diagnostics;
      this.perfDebugMode = window.location.search.includes('perf=1');
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('wheel', this.handleWheel, { passive: false });
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
  }

  private initInstancedParticlePool(): THREE.InstancedMesh {
    const { mesh: inst, shapes } = createParticleMesh(MAX_POOLED_PARTICLES);
    this.particleShapes = shapes;

    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < MAX_POOLED_PARTICLES; i++) {
      inst.setColorAt(i, white);
      this.particleSlots.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 1,
        stretchY: 1,
        tiltZ: 0,
        growSpeed: 0,
        life: 0,
        maxLife: 1,
        gravity: 0
      });
    }
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    return inst;
  }

  private emitParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    hexColor: string | number,
    life: number,
    scale = 1.0,
    growSpeed = 1.2,
    gravity = 0,
    stretchY = 1.0,
    tiltZ = 0,
    shape: ParticleShape = PARTICLE_PUFF
  ): void {
    for (let i = 0; i < MAX_POOLED_PARTICLES; i++) {
      const slot = this.particleSlots[i];
      if (!slot.active) {
        slot.active = true;
        slot.x = x;
        slot.y = y;
        slot.z = z;
        slot.vx = vx;
        slot.vy = vy;
        slot.vz = vz;
        slot.scale = scale;
        slot.stretchY = stretchY;
        slot.tiltZ = tiltZ;
        slot.growSpeed = growSpeed;
        slot.life = life;
        slot.maxLife = life;
        slot.gravity = gravity;
        this.tmpPartColor.set(hexColor);
        this.particleInst.setColorAt(i, this.tmpPartColor);
        this.particleShapes.setX(i, shape);
        this.particleColorDirty = true;
        return;
      }
    }
  }

  private initProjectedOverlayPools(): void {
    if (typeof document === 'undefined') return;
    const layer = document.createElement('div');
    layer.style.cssText =
      'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:12;';
    this.container.appendChild(layer);
    this.overlayLayerEl = layer;

    for (let i = 0; i < 10; i++) {
      const el = document.createElement('div');
      el.style.cssText =
        'position:absolute;top:0;left:0;display:none;align-items:center;gap:2.5px;padding:1.5px 5px;border-radius:999px;background:#FFFDF8;border:2px solid #5C3B28;box-shadow:0 2px 0 rgba(92,59,40,0.28);font:900 10px/1.15 Nunito,system-ui,sans-serif;color:#5C3B28;white-space:nowrap;will-change:transform;';
      const dotEl = document.createElement('span');
      dotEl.style.cssText =
        'width:7px;height:7px;border-radius:999px;border:1.5px solid #5C3B28;flex-shrink:0;display:inline-block;';
      const dot2El = document.createElement('span');
      dot2El.style.cssText =
        'width:7px;height:7px;border-radius:999px;border:1.5px solid #5C3B28;flex-shrink:0;display:none;margin-left:-2.5px;';
      const txtEl = document.createElement('span');
      el.append(dotEl, dot2El, txtEl);
      layer.appendChild(el);
      this.bayBadgePool.push({
        el,
        dotEl,
        dot2El,
        txtEl,
        lastText: '',
        lastColor: '',
        lastColor2: '',
        lastX: -9999,
        lastY: -9999,
        visible: false
      });
    }

    for (let i = 0; i < 4; i++) {
      const el = document.createElement('div');
      el.style.cssText =
        'position:absolute;top:0;left:0;display:none;align-items:center;gap:3px;padding:2px 7px;border-radius:999px;background:#FF2A55;border:2px solid #FFFDF8;box-shadow:0 2px 6px rgba(180,18,52,0.45);font:900 11px/1.1 Nunito,system-ui,sans-serif;color:#FFFFFF;white-space:nowrap;will-change:transform;';
      const iconSpan = document.createElement('span');
      iconSpan.innerHTML =
        '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" style="display:block"><path d="M6 17h12l-1.5-7.5a4.5 4.5 0 0 0-9 0L6 17Z" fill="#FFE066" stroke="#5C3B28" stroke-width="2.2"/><rect x="4" y="16.5" width="16" height="3.5" rx="1.5" fill="#FFFDF8" stroke="#5C3B28" stroke-width="2"/></svg>';
      const numSpan = document.createElement('span');
      el.append(iconSpan, numSpan);
      layer.appendChild(el);
      this.emergencyBadgePool.push({
        el,
        lastText: '',
        lastUrgent: false,
        lastX: -9999,
        lastY: -9999,
        visible: false
      });
    }
  }

  public addCameraTrauma(amount: number): void {
    if (this.highContrastMode) return;
    this.trauma = Math.min(1.0, this.trauma + amount);
  }

  public getDiagnostics(): RenderDiagnostics {
    return this.diagnostics;
  }

  private isRtxActive(): boolean {
    return this.graphicsQuality === 'rtx' && !this.highContrastMode;
  }

  /**
   * Applies complete lighting, IBL reflections, shadow resolution, PBR material upgrades,
   * and HDR N8AO + Bloom + SMAA + DLSS-RCAS composer state for `smooth` / `high` / `rtx`!
   */
  /** Three little stars pop out of a seat when a bunny lands in it. */
  private emitBoardingSparkle(x: number, y: number, z: number, color: BunnyColor): void {
    const hex = BUNNY_BREEDS[color].lightHex;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + this.animClock * 3;
      this.emitParticle(
        x, y, z,
        Math.cos(a) * 1.15, 2.1, Math.sin(a) * 1.15,
        i === 0 ? '#FFE66D' : hex,
        0.55, 0.72, -0.4, 5.2, 1.0, 0, PARTICLE_STAR
      );
    }
  }

  /** Low ring of dust when a car sets off or parks. */
  private emitDustRing(x: number, y: number, z: number, radius: number): void {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      this.emitParticle(
        x + dx * radius, y, z + dz * radius,
        dx * 0.9, 0.42, dz * 0.9,
        '#FFF6EA',
        0.42, 0.5, 1.1, 0.4
      );
    }
  }

  private syncRtxAndGraphicsPipeline(warmUpRender = false): void {
    const rtxActive = this.isRtxActive();
    const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const isMobileViewport =
      typeof window !== 'undefined' && (window.innerWidth <= 900 || 'ontouchstart' in window);

    if (this.graphicsQuality === 'smooth') {
      this.maxTargetDpr = Math.min(deviceDpr, 1.0);
    } else if (rtxActive) {
      // Calibrated Retina DPR (1.35x mobile / 1.60x desktop) + 2x MSAA + 1-Pass HDR Cinema Filter -> ultra crisp at high FPS!
      // Four-sample edges already hide stair-steps here, so 1x monitors are not rendered larger than shown.
      this.maxTargetDpr = isMobileViewport ? Math.min(deviceDpr, 1.35) : Math.min(deviceDpr, 1.5);
    } else {
      // Desktop monitors at 1x are rendered a little larger than shown: smoother outlines and leaf edges.
      this.maxTargetDpr = isMobileViewport ? Math.min(deviceDpr, 1.5) : Math.min(Math.max(deviceDpr, 1.4), 1.75);
    }
    this.slowFrameStreak = 0;
    this.fastFrameStreak = 0;
    this.currentDpr = this.maxTargetDpr;
    this.renderer.setPixelRatio(this.currentDpr);

    // Shadows: Smart-Throttled 2048px PCFSoft in Siêu nét (-75% shadow GPU cost!), Baked 1024px in Đẹp, Off in Mượt
    const allowShadows = !this.highContrastMode && this.graphicsQuality !== 'smooth';
    this.renderer.shadowMap.enabled = allowShadows;
    this.renderer.shadowMap.type = rtxActive ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.sunLight.castShadow = allowShadows;

    const desiredShadowRes = rtxActive ? (isMobileViewport ? 2048 : 4096) : 1024;
    if (this.sunLight.shadow.mapSize.x !== desiredShadowRes) {
      this.sunLight.shadow.mapSize.set(desiredShadowRes, desiredShadowRes);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    this.sunLight.shadow.bias = rtxActive ? -0.00035 : -0.0005;
    this.sunLight.shadow.normalBias = rtxActive ? 0.022 : 0.03;

    // Fresh Luminous Sunny Daylight Tone Mapping (matches High's joyful brightness + richer PBR contrast, ZERO washout & ZERO xỉn màu!)
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = rtxActive ? 1.01 : 0.99;

    if (rtxActive) {
      if (!this.rtxEnvMap) {
        initUltraTextures(this.renderer, isMobileViewport);
        this.rtxEnvMap = buildUltraEnvironment(this.renderer);
      }
      this.scene.environment = this.rtxEnvMap;
      this.scene.environmentIntensity = 0.95;
    } else {
      this.scene.environment = null;
    }

    this.rtxBounceLight.visible = rtxActive;
    this.rtxRimLight.visible = rtxActive;
    // Sky, sun and ground light come from the environment; the extra studio lights stay almost off.
    this.rtxBounceLight.intensity = 0.0;
    this.rtxRimLight.intensity = 0.1;

    // Upgrade or restore PBR materials across Vehicles, Rabbits, and World Diorama
    this.cartBatcher.setRtxMode(rtxActive);
    this.bunnyBatcher.setRtxMode(rtxActive);
    applyDioramaRtxPbrUpgrade(this.stdEnvGroup, rtxActive);
    if (this.stdDiorama?.waterUniforms) {
      this.stdDiorama.waterUniforms.uRtxMode.value = rtxActive ? 1 : 0;
    }
    if (this.stdDiorama?.ultraSunbeams) {
      this.stdDiorama.ultraSunbeams.visible = rtxActive;
    }
    if (this.stdDiorama?.ultraSunMotes) {
      this.stdDiorama.ultraSunMotes.visible = rtxActive;
    }
    this.syncGrassCarpetDensity();

    // Lazy-init or dispose RTX Post-Processing Composer (N8AO + UnrealBloom + SMAA + ACES + DLSS-RCAS!)
    if (rtxActive) {
      if (!this.rtxComposer) {
        this.rtxComposer = new RtxPostComposer(
          this.renderer,
          this.scene,
          this.camera,
          this.viewportW,
          this.viewportH,
          this.currentDpr,
          isMobileViewport
        );
      } else {
        this.rtxComposer.setSize(this.viewportW, this.viewportH, this.currentDpr);
      }
    }

    this.applySeasonLighting(this.activeSeason);
    this.handleResize();

    if (allowShadows) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (warmUpRender) {
      this.renderer.compile(this.scene, this.camera);
      if (rtxActive && this.rtxComposer) {
        this.rtxComposer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
      this.lastFramePerfNow = 0;
    }
  }

  private getBaseDioramaSignature(
    worldTierIndex: number,
    seasonId: SeasonId,
    levelNumber: number
  ): string {
    return `${worldTierIndex}_${seasonId}_${this.getLandmarkTier(levelNumber)}`;
  }

  /**
   * Switches between Full Color Storybook Diorama (`stdEnvGroup`) and Monochrome Focus Mode (`hcEnvGroup`)
   * with dual-variant caching + `renderer.compile()` pre-warming so toggling back & forth is instant (<1ms)
   * and the first build happens cleanly behind the Focus Mode loading transition screen!
   */
  private ensureDioramaVariantActive(
    worldTierIndex: number,
    season: SeasonConfig,
    levelNumber: number,
    highContrast: boolean,
    warmUpRender = false
  ): void {
    const baseSig = this.getBaseDioramaSignature(worldTierIndex, season.id, levelNumber);
    const theme = WORLD_THEMES[worldTierIndex] ?? WORLD_THEMES[0];

    // If biome/season/landmark changed, dispose BOTH stale cached groups so VRAM never grows!
    if (this.stdDioramaBaseSig && this.stdDioramaBaseSig !== baseSig) {
      disposeDioramaGroup(this.stdEnvGroup);
      this.stdDiorama = null;
      this.stdDioramaBaseSig = '';
    }
    if (this.hcDioramaBaseSig && this.hcDioramaBaseSig !== baseSig) {
      disposeDioramaGroup(this.hcEnvGroup);
      this.hcDiorama = null;
      this.hcDioramaBaseSig = '';
    }

    let rebuilt = false;
    if (highContrast) {
      if (this.hcDioramaBaseSig !== baseSig || !this.hcDiorama) {
        this.hcDiorama = buildLiving25DDiorama(this.hcEnvGroup, theme, season, levelNumber, true);
        this.hcDioramaBaseSig = baseSig;
        rebuilt = true;
      }
      this.stdEnvGroup.visible = false;
      this.hcEnvGroup.visible = true;
      this.diorama = this.hcDiorama;
    } else {
      if (this.stdDioramaBaseSig !== baseSig || !this.stdDiorama) {
        this.stdDiorama = buildLiving25DDiorama(this.stdEnvGroup, theme, season, levelNumber, false);
        this.stdDioramaBaseSig = baseSig;
        rebuilt = true;
      }
      this.hcEnvGroup.visible = false;
      this.stdEnvGroup.visible = true;
      this.diorama = this.stdDiorama;
      const rtxNow = this.isRtxActive();
      applyDioramaRtxPbrUpgrade(this.stdEnvGroup, rtxNow);
      if (this.stdDiorama?.waterUniforms) {
        this.stdDiorama.waterUniforms.uRtxMode.value = rtxNow ? 1 : 0;
      }
      if (this.stdDiorama?.ultraSunbeams) {
        this.stdDiorama.ultraSunbeams.visible = rtxNow;
      }
      if (this.stdDiorama?.ultraSunMotes) {
        this.stdDiorama.ultraSunMotes.visible = rtxNow;
      }
      this.syncGrassCarpetDensity();
    }

    this.currentThemeIdx = worldTierIndex;
    this.currentDioramaSignature = `${baseSig}_${highContrast ? 'hc' : 'std'}`;

    const allowShadows = !highContrast && this.graphicsQuality !== 'smooth';
    if (allowShadows) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (rebuilt) {
      this.renderer.compile(this.scene, this.camera);
    }
    if (warmUpRender) {
      if (this.isRtxActive() && this.rtxComposer) {
        this.rtxComposer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
      // Reset frame timing anchor so the transition hold never registers as a gameplay frametime spike!
      this.lastFramePerfNow = 0;
    }
  }

  private syncGrassCarpetDensity(): void {
    const grass = this.stdDiorama?.grassInst;
    const maxCount = this.stdDiorama?.maxGrassCount ?? 0;
    if (grass && maxCount > 0) {
      if (this.highContrastMode || this.graphicsQuality === 'smooth') {
        grass.visible = false;
        grass.count = 0;
      } else if (this.graphicsQuality === 'rtx') {
        grass.visible = true;
        grass.count = Math.floor(maxCount * 0.5);
      } else {
        grass.visible = true;
        grass.count = Math.floor(maxCount * 0.28);
      }
    }
    const clumps = this.stdDiorama?.meadowClumpInst;
    const maxClumps = this.stdDiorama?.maxMeadowClumpCount ?? 0;
    if (clumps && maxClumps > 0) {
      if (this.highContrastMode || this.graphicsQuality === 'smooth') {
        clumps.visible = false;
        clumps.count = 0;
      } else if (this.graphicsQuality === 'rtx') {
        clumps.visible = true;
        clumps.count = maxClumps;
      } else {
        clumps.visible = true;
        clumps.count = Math.floor(maxClumps * 0.16);
      }
    }
    const flowers = this.stdDiorama?.flowerInst;
    if (flowers) {
      flowers.visible = !this.highContrastMode && this.graphicsQuality !== 'smooth';
    }
  }

  public setHighContrastMode(enabled: boolean): void {
    if (this.highContrastMode === enabled) return;
    this.highContrastMode = enabled;
    this.particleInst.visible = !enabled;
    if (enabled) {
      this.trauma = 0;
      for (let i = 0; i < MAX_POOLED_PARTICLES; i++) {
        this.particleSlots[i].active = false;
      }
      this.particleInst.count = 0;
    }
    this.syncRtxAndGraphicsPipeline(false);
    if (this.lastSimState) {
      this.ensureDioramaVariantActive(
        this.lastSimState.worldTierIndex,
        this.activeSeason,
        this.lastSimState.levelNumber,
        enabled,
        true
      );
    }
  }

  public setGraphicsQuality(mode: GraphicsQualityMode, warmUp = true): void {
    this.ultraWanted = mode === 'rtx';
    if (this.graphicsQuality === mode) return;
    if (mode === 'rtx' && !this.ultraReady) {
      // Dozens of shaders and surface scans: get them ready while the current mode keeps playing.
      if (!this.ultraPreparing) void this.prepareUltra();
      return;
    }
    this.graphicsQuality = mode;
    this.syncRtxAndGraphicsPipeline(warmUp);
  }

  /** Builds everything the realistic mode needs in the background, then switches to it in one frame. */
  private async prepareUltra(): Promise<void> {
    this.ultraPreparing = true;
    this.showUltraNotice(true);
    // A timer, not requestAnimationFrame: preparation should also finish while the tab is hidden.
    const nextFrame = () => new Promise<void>(resolve => setTimeout(resolve, 24));
    const compact = window.innerWidth <= 900 || 'ontouchstart' in window;
    try {
      await nextFrame();
      initUltraTextures(this.renderer, compact);
      await prepareUltraSurfaces(nextFrame);
      if (this.isDisposed) return;
      await nextFrame();
      if (!this.rtxEnvMap) this.rtxEnvMap = buildUltraEnvironment(this.renderer);
      await nextFrame();
      if (!this.highContrastMode) {
        // Dress the scene for Ultra just long enough to queue its shaders, then undress before the next frame.
        const playing = this.graphicsQuality;
        this.graphicsQuality = 'rtx';
        this.syncRtxAndGraphicsPipeline(false);
        const compiled = this.rtxComposer?.prepare();
        this.graphicsQuality = playing;
        this.syncRtxAndGraphicsPipeline(false);
        await compiled;
      }
      if (this.isDisposed) return;
      this.ultraReady = true;
      if (this.ultraWanted) {
        this.graphicsQuality = 'rtx';
        this.syncRtxAndGraphicsPipeline(true);
      }
    } finally {
      this.ultraPreparing = false;
      this.showUltraNotice(false);
    }
  }

  private showUltraNotice(visible: boolean): void {
    this.ultraNoticeEl?.remove();
    this.ultraNoticeEl = null;
    if (!visible || typeof document === 'undefined') return;
    const el = document.createElement('div');
    el.id = 'ultra-notice';
    el.setAttribute('role', 'status');
    el.style.cssText =
      'position:fixed;top:84px;left:50%;transform:translateX(-50%);z-index:9998;pointer-events:none;background:#FFFDF8;color:#5C3B28;border:2px solid #5C3B28;font:800 12px/1.2 Nunito,system-ui,sans-serif;padding:7px 14px;border-radius:999px;white-space:nowrap;box-shadow:0 3px 0 rgba(92,59,40,.35);';
    let english = false;
    try {
      english = localStorage.getItem('hopstop_lang_v1') === 'en';
    } catch {
      // Storage can be blocked; Vietnamese is the default language.
    }
    el.textContent = english ? 'Preparing Ultra graphics…' : 'Đang chuẩn bị đồ hoạ Ultra…';
    document.body.appendChild(el);
    this.ultraNoticeEl = el;
  }

  public setSanctuaryZones(zones: Record<string, number> | undefined): void {
    this.bunnyBatcher.setSanctuaryZones(zones);
  }

  public setShowFpsHud(enabled: boolean): void {
    this.showFpsHud = enabled;
    if (typeof document === 'undefined') return;
    if (enabled && !this.fpsBadgeEl) {
      const el = document.createElement('div');
      el.style.cssText =
        'position:fixed;top:58px;left:50%;transform:translateX(-50%);z-index:9999;pointer-events:none;background:rgba(46,28,18,0.82);color:#FFF8E7;font:800 10px/1.2 system-ui,sans-serif;padding:3px 9px;border-radius:999px;letter-spacing:0.2px;white-space:nowrap;';
      el.textContent = '-- FPS';
      document.body.appendChild(el);
      this.fpsBadgeEl = el;
    } else if (!enabled && this.fpsBadgeEl) {
      if (this.fpsBadgeEl.parentElement) {
        this.fpsBadgeEl.parentElement.removeChild(this.fpsBadgeEl);
      }
      this.fpsBadgeEl = null;
    }
  }

  public isBunnyCloseupMode(): boolean {
    return this.bunnyCloseupActive;
  }

  public setMenuShowcaseMode(active: boolean, immediate = false): void {
    if (this.menuShowcaseMode === active && !immediate) return;
    this.menuShowcaseMode = active;
    if (active) {
      this.bunnyCloseupActive = false;
      this.menuOrbitClock = 0;
      this.targetZoom = 0.58;
      this.targetPanX = 0;
      this.targetPanZ = -11.4;
      this.targetPitchDeg = 42;
      this.targetYawDeg = 0;
      this.targetParallaxX = 0;
      if (immediate) {
        this.currentZoom = this.targetZoom;
        this.currentPanX = this.targetPanX;
        this.currentPanZ = this.targetPanZ;
        this.currentPitchDeg = this.targetPitchDeg;
        this.currentYawDeg = this.targetYawDeg;
        this.currentParallaxX = 0;
        this.updateCameraTransform();
      }
    } else if (this.mapTransitionPhase === 'idle') {
      this.resetCamera();
    }
  }

  public zoomBy(multiplier: number): void {
    this.bunnyCloseupActive = false;
    this.targetZoom = THREE.MathUtils.clamp(this.targetZoom * multiplier, 0.14, 1.38);
  }

  private clearCaravanRig(): void {
    if (this.caravanRig) {
      this.fxLayer.remove(this.caravanRig.root);
      this.caravanRig = null;
    }
  }

  /**
   * Opens the East Frontier Highway Gate & Parts the East 3D Cloud Curtain,
   * pans the camera East along the highway, and drives a festive Bunny Caravan
   * straight through the portal toward the Next Map!
   */
  public startEastMapTransition(): void {
    this.mapTransitionPhase = 'departing_east';
    this.mapTransitionElapsed = 0;
    this.bunnyCloseupActive = false;
    this.menuShowcaseMode = false;

    // Cinematic pan East to showcase the lifting barrier, glowing East Portal Arch & parting clouds!
    this.targetPanX = 16.5;
    this.targetPanZ = BAY_ROAD_Z + 0.5;
    this.targetZoom = 0.78;
    this.targetPitchDeg = 44;
    this.targetYawDeg = -6.0;

    this.clearCaravanRig();
    const caravanDummy: LevelSimulationState['carts'][number] = {
      id: -999,
      cartClass: 'trolley',
      color: 'yellow',
      capacity: 6,
      loaded: 6,
      reserved: 0,
      x: 2.5,
      z: BAY_ROAD_Z,
      length: 2.65,
      width: 1.18,
      angle: 0,
      lotX: 2.5,
      lotZ: BAY_ROAD_Z,
      lotAngle: 0,
      state: 'departing',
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
    const worldTier = this.lastSimState?.worldTierIndex ?? 0;
    this.caravanRig = createCartVisualRig(caravanDummy, worldTier, 3);
    this.caravanX = 3.5;
    this.caravanRig.root.position.set(this.caravanX, 0.06, BAY_ROAD_Z);
    this.caravanRig.root.rotation.y = 0;
    this.fxLayer.add(this.caravanRig.root);
  }

  /**
   * Called at peak cloud-wipe cover right after swapping to the next world:
   * positions camera on the West approach and glides smoothly into the new map as clouds part!
   */
  public arriveFromWestIntoNewMap(): void {
    this.clearCaravanRig();
    this.mapTransitionPhase = 'arriving_west';
    this.mapTransitionElapsed = 0;
    this.eastGateOpenProgress = 0;
    this.bunnyCloseupActive = false;
    this.pitchPresetIdx = 0;

    this.currentPanX = -11.5;
    this.currentPanZ = -2.6;
    this.currentZoom = 0.84;
    this.currentPitchDeg = 46;
    this.currentYawDeg = 5.5;

    this.targetPanX = 0;
    this.targetPanZ = 0.25;
    this.targetZoom = 0.90;
    this.targetPitchDeg = 55;
    this.targetYawDeg = -2.0;
    this.updateCameraTransform();
  }

  public toggleBunnyCloseup(): boolean {
    this.bunnyCloseupActive = !this.bunnyCloseupActive;
    this.bunnyBatcher.setCloseupHq(this.bunnyCloseupActive);
    if (this.bunnyCloseupActive) {
      // Fly smoothly down into a panoramic 33° close-up of the Single-File Queue, Market Stalls, Brook & Grand Bunny Village!
      this.targetZoom = 0.44;
      this.targetPanX = -0.5;
      this.targetPanZ = -12.6;
      this.targetPitchDeg = 33;
      this.targetYawDeg = 5;
    } else if (this.mapTransitionPhase === 'idle') {
      this.resetCamera();
    }
    return this.bunnyCloseupActive;
  }

  public cycleCameraPitch(): string {
    this.bunnyCloseupActive = false;
    this.bunnyBatcher.setCloseupHq(false);
    const presets = [
      { pitch: 55, zoom: 0.90, panZ: 0.25, label: 'Góc Giải Đố Rõ Sân (55°)' },
      { pitch: 35, zoom: 0.82, panZ: -3.4, label: 'Toàn Cảnh Làng Thỏ & Núi Rừng 3D (35°)' },
      { pitch: 66, zoom: 0.96, panZ: 0.55, label: 'Góc Nhìn Trên Cao Rõ 4 Hướng (66°)' }
    ];
    this.pitchPresetIdx = (this.pitchPresetIdx + 1) % presets.length;
    const p = presets[this.pitchPresetIdx];
    this.targetPitchDeg = p.pitch;
    this.targetZoom = p.zoom;
    this.targetPanX = 0;
    this.targetPanZ = p.panZ;
    this.targetYawDeg = -2.0;
    return p.label;
  }

  public resetCamera(): void {
    this.bunnyCloseupActive = false;
    this.bunnyBatcher.setCloseupHq(false);
    this.pitchPresetIdx = 0;
    this.targetZoom = 0.90;
    this.targetPanX = 0;
    this.targetPanZ = 0.25;
    this.targetPitchDeg = 55;
    this.targetYawDeg = -2.0;
  }

  public dispose(): void {
    this.isDisposed = true;
    this.showUltraNotice(false);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    if (this.fpsBadgeEl && this.fpsBadgeEl.parentElement) {
      this.fpsBadgeEl.parentElement.removeChild(this.fpsBadgeEl);
      this.fpsBadgeEl = null;
    }
    if (this.overlayLayerEl && this.overlayLayerEl.parentElement) {
      this.overlayLayerEl.parentElement.removeChild(this.overlayLayerEl);
      this.overlayLayerEl = null;
    }
    disposeDioramaGroup(this.stdEnvGroup);
    disposeDioramaGroup(this.hcEnvGroup);
    this.stdDiorama = null;
    this.hcDiorama = null;
    this.rtxComposer?.dispose();
    this.rtxComposer = null;
    this.rtxEnvMap?.dispose();
    this.rtxEnvMap = null;
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private handleContextMenu = (ev: MouseEvent): void => {
    ev.preventDefault();
  };

  private handleWheel = (ev: WheelEvent): void => {
    ev.preventDefault();
    this.bunnyCloseupActive = false;
    const factor = Math.exp(ev.deltaY * 0.0011);
    this.targetZoom = THREE.MathUtils.clamp(this.targetZoom * factor, 0.14, 1.38);
  };

  private applyScreenPanDelta(dxPx: number, dyPx: number): void {
    const effectiveDist = this.baseCamDist * this.currentZoom;
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const worldPerPx =
      (2 * effectiveDist * Math.tan(fovRad * 0.5)) / Math.max(300, this.viewportH);

    const pitchSin = Math.max(0.42, Math.sin(THREE.MathUtils.degToRad(this.currentPitchDeg)));
    const localX = -dxPx * worldPerPx;
    const localZ = -(dyPx * worldPerPx) / pitchSin;

    const yawRad = THREE.MathUtils.degToRad(this.currentYawDeg);
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);

    this.targetPanX = THREE.MathUtils.clamp(
      this.targetPanX + localX * cosY + localZ * sinY,
      -14.5,
      17.5
    );
    this.targetPanZ = THREE.MathUtils.clamp(
      this.targetPanZ - localX * sinY + localZ * cosY,
      -18.5,
      9.0
    );
  }

  private handlePointerMove = (ev: PointerEvent): void => {
    const tracked = this.activePointers.get(ev.pointerId);
    if (!tracked) {
      const nx = (ev.clientX / Math.max(1, this.viewportW)) * 2 - 1;
      this.targetParallaxX = nx * 0.35;
      return;
    }

    const dx = ev.clientX - tracked.x;
    const dy = ev.clientY - tracked.y;
    tracked.x = ev.clientX;
    tracked.y = ev.clientY;

    if (this.activePointers.size === 1) {
      const movedFromStart = Math.hypot(
        ev.clientX - this.downStartX,
        ev.clientY - this.downStartY
      );
      if (movedFromStart > 8) {
        this.hasDragged = true;
      }
      if (this.hasDragged) {
        this.bunnyCloseupActive = false;
        if (this.isOrbitDrag) {
          this.targetYawDeg = THREE.MathUtils.clamp(this.targetYawDeg - dx * 0.28, -48, 48);
          this.targetPitchDeg = THREE.MathUtils.clamp(this.targetPitchDeg + dy * 0.25, 26, 68);
        } else {
          this.applyScreenPanDelta(dx, dy);
        }
      }
    } else if (this.activePointers.size >= 2) {
      this.hasDragged = true;
      this.bunnyCloseupActive = false;
      const pts = Array.from(this.activePointers.values());
      const p0 = pts[0];
      const p1 = pts[1];
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const midX = (p0.x + p1.x) * 0.5;
      const midY = (p0.y + p1.y) * 0.5;

      if (this.prevPinchDist > 8 && dist > 8) {
        const scaleRatio = this.prevPinchDist / dist;
        this.targetZoom = THREE.MathUtils.clamp(this.targetZoom * scaleRatio, 0.14, 1.38);
        this.applyScreenPanDelta(midX - this.prevMidX, midY - this.prevMidY);
      }
      this.prevPinchDist = dist;
      this.prevMidX = midX;
      this.prevMidY = midY;
    }
  };

  public handleResize = (): void => {
    const w = Math.max(300, this.container.clientWidth);
    const h = Math.max(400, this.container.clientHeight);
    this.viewportW = w;
    this.viewportH = h;
    this.renderer.setSize(w, h);
    if (this.rtxComposer && this.isRtxActive()) {
      this.rtxComposer.setSize(w, h, this.currentDpr);
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.canvasRectLeft = rect.left;
    this.canvasRectTop = rect.top;
    this.canvasRectW = Math.max(1, rect.width || w);
    this.canvasRectH = Math.max(1, rect.height || h);

    this.camera.aspect = w / h;
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const halfVertTan = Math.tan(fovRad * 0.5);
    const halfHorizTan = halfVertTan * this.camera.aspect;

    // Generous board framing so ALL outer carts & bunnies fit cleanly inside narrow 9:20 phones!
    const distW = 8.65 / halfHorizTan;
    const distH = 8.65 / halfVertTan;
    this.baseCamDist = Math.max(distW, distH, 28);

    this.updateCameraTransform();
    this.camera.updateProjectionMatrix();
  };

  private updateCameraTransform(): void {
    const pitch = THREE.MathUtils.degToRad(this.currentPitchDeg);
    const shake = this.trauma * this.trauma;
    const shakeX = shake * 0.22 * Math.sin(this.shakeClock * 1.7);
    const shakeZ = shake * 0.18 * Math.sin(this.shakeClock * 2.3);

    this.tmpLookTarget.set(this.currentPanX + shakeX, 0.22, this.currentPanZ + shakeZ);
    const azimuth =
      THREE.MathUtils.degToRad(this.currentYawDeg) + this.currentParallaxX * 0.012;

    const effectiveDist = this.baseCamDist * this.currentZoom;
    const horizDist = Math.cos(pitch) * effectiveDist;
    this.camera.position.set(
      this.tmpLookTarget.x + Math.sin(azimuth) * horizDist,
      this.tmpLookTarget.y + Math.sin(pitch) * effectiveDist,
      this.tmpLookTarget.z + Math.cos(azimuth) * horizDist
    );
    this.camera.lookAt(this.tmpLookTarget);

    // Push fog far behind the entire board & village regardless of portrait aspect or zoom!
    this.sceneFog.near = effectiveDist + 32;
    this.sceneFog.far = effectiveDist + 105;
  }

  private handlePointerDown = (ev: PointerEvent): void => {
    this.activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (this.activePointers.size === 1) {
      this.downStartX = ev.clientX;
      this.downStartY = ev.clientY;
      this.hasDragged = false;
      this.maxTouchCount = 1;
      this.isOrbitDrag = ev.button === 2 || ev.button === 1 || ev.shiftKey;
    } else {
      this.maxTouchCount = Math.max(this.maxTouchCount, this.activePointers.size);
      this.hasDragged = true;
      const pts = Array.from(this.activePointers.values());
      this.prevPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.prevMidX = (pts[0].x + pts[1].x) * 0.5;
      this.prevMidY = (pts[0].y + pts[1].y) * 0.5;
    }
  };

  private handlePointerUp = (ev: PointerEvent): void => {
    if (!this.activePointers.has(ev.pointerId)) return;
    const isCleanTap =
      !this.hasDragged &&
      this.maxTouchCount === 1 &&
      ev.type === 'pointerup' &&
      ev.button === 0;

    this.activePointers.delete(ev.pointerId);
    if (this.activePointers.size < 2) {
      this.prevPinchDist = 0;
    }

    if (isCleanTap) {
      this.selectAtClientPoint(ev.clientX, ev.clientY);
    }
  };

  private selectAtClientPoint(clientX: number, clientY: number): void {
    const state = this.lastSimState;
    if (!state) return;
    // Use cached viewport rect from handleResize/ResizeObserver -> ZERO forced layout reflow on tap!
    this.ndcVec.set(
      ((clientX - this.canvasRectLeft) / this.canvasRectW) * 2 - 1,
      -((clientY - this.canvasRectTop) / this.canvasRectH) * 2 + 1
    );

    this.raycaster.setFromCamera(this.ndcVec, this.camera);
    if (!this.raycaster.ray.intersectPlane(this.pickPlane, this.tmpHitPt)) return;

    const wx = this.tmpHitPt.x;
    const wz = this.tmpHitPt.z;

    // 1. Check '+' Expandable Bays along Bay Road
    if (wz >= BAY_ROAD_Z - 1.35 && wz <= BAY_ROAD_Z + 1.35) {
      // If Magnet targeting is active, allow selecting a docked cart right in the bay first!
      if (state.targetingBooster === 'magnet') {
        for (let i = 0; i < state.carts.length; i++) {
          const c = state.carts[i];
          if (c.state === 'docked' && Math.hypot(wx - c.x, wz - c.z) <= 0.95) {
            this.onSelectCart(c.id);
            return;
          }
        }
      }
      const nextLockedSlot = 4 + state.unlockedPlusBays;
      if (nextLockedSlot < 7) {
        const plusPose = getSlantedBayWorldPose(nextLockedSlot, false);
        if (Math.abs(wx - plusPose.x) < 2.9) {
          this.onSelectPlusBay();
          return;
        }
      }
    }

    // 2. Fast exact-OBB + forgiving smart-unblocked tap assist across all 80–240 chibi vehicles!
    const exactTolerance = 0.08;
    const haloTolerance = Math.min(0.32, 0.16 + this.currentZoom * 0.14);
    let exactBestId = -1;
    let exactBestDist = Infinity;
    let haloUnblockedId = -1;
    let haloUnblockedDist = Infinity;
    let haloAnyId = -1;
    let haloAnyDist = Infinity;

    for (let i = 0; i < state.carts.length; i++) {
      const c = state.carts[i];
      const selectable =
        c.state === 'lot' || (state.targetingBooster === 'magnet' && c.state === 'docked');
      if (!selectable) continue;

      const dist = Math.hypot(wx - c.x, wz - c.z);
      if (dist > c.length + haloTolerance + 0.35) continue;

      if (pointInsideOBB(wx, wz, c, exactTolerance)) {
        if (dist < exactBestDist) {
          exactBestDist = dist;
          exactBestId = c.id;
        }
      } else if (exactBestId === -1 && pointInsideOBB(wx, wz, c, haloTolerance)) {
        const isFree =
          c.state !== 'lot' ||
          state.targetingBooster === 'vip' ||
          state.targetingBooster === 'magnet' ||
          !checkCartExitSweep(c, state.carts, state.moveCount).blocked;
        if (isFree && dist < haloUnblockedDist) {
          haloUnblockedDist = dist;
          haloUnblockedId = c.id;
        }
        if (dist < haloAnyDist) {
          haloAnyDist = dist;
          haloAnyId = c.id;
        }
      }
    }

    const pickedId =
      exactBestId !== -1
        ? exactBestId
        : haloUnblockedId !== -1
          ? haloUnblockedId
          : haloAnyId;

    if (pickedId !== -1) {
      const picked = state.carts.find(x => x.id === pickedId);
      if (picked && state.targetingBooster === 'vip' && picked.state === 'lot') {
        this.triggerVipBalloonLiftVisual(picked.id, picked.x, picked.z);
      }
      this.onSelectCart(pickedId);
    }
  };

  public triggerVipBalloonLiftVisual(cartId: number, fromX: number, fromZ: number): void {
    if (this.vipBalloonAnim) {
      this.fxLayer.remove(this.vipBalloonAnim.balloonGroup);
      this.vipBalloonAnim = null;
    }

    const vipPose = getSlantedBayWorldPose(0, true);
    const parts: THREE.BufferGeometry[] = [];
    parts.push(
      bakeVertexColorGradient(
        new THREE.SphereGeometry(0.92, 16, 12).scale(1, 1.24, 1).translate(0, 2.55, 0),
        '#FF9F1C',
        '#E85D04'
      )
    );
    parts.push(
      bakeVertexColorGradient(
        new THREE.TorusGeometry(0.9, 0.075, 8, 20).rotateX(Math.PI * 0.5).translate(0, 2.55, 0),
        '#FFE066',
        '#F4A261'
      )
    );
    [
      [-0.38, -0.28],
      [0.38, -0.28],
      [-0.38, 0.28],
      [0.38, 0.28]
    ].forEach(([rx, rz]) => {
      parts.push(
        bakeVertexColorGradient(
          new THREE.CylinderGeometry(0.02, 0.02, 1.65, 5).translate(rx, 1.22, rz),
          '#8C5E3C'
        )
      );
    });

    const bGroup = new THREE.Group();
    bGroup.add(new THREE.Mesh(mergeGeometries(parts, false), getCozyVertexColorMaterial(0.65)));
    bGroup.position.set(fromX, 0.1, fromZ);
    this.fxLayer.add(bGroup);

    this.vipBalloonAnim = {
      balloonGroup: bGroup,
      cartId,
      startX: fromX,
      startZ: fromZ,
      endX: vipPose.x,
      endZ: vipPose.z,
      progress: 0
    };
  }

  public getActiveSeason(): SeasonConfig {
    return this.activeSeason;
  }

  public setSeasonOverride(seasonId: SeasonId | null): SeasonConfig {
    this.seasonOverrideId = seasonId;
    const lv = this.lastSimState?.levelNumber ?? 1;
    const resolved = seasonId ? SEASON_CONFIGS[seasonId] : resolveSeasonForLevel(lv);
    this.activeSeason = resolved;
    this.applySeasonLighting(resolved);
    if (this.lastSimState) {
      this.ensureDioramaVariantActive(
        this.lastSimState.worldTierIndex,
        resolved,
        lv,
        this.highContrastMode,
        false
      );
    }
    return resolved;
  }

  private getLandmarkTier(levelNumber: number): number {
    if (levelNumber >= 7) return 3;
    if (levelNumber >= 5) return 2;
    if (levelNumber >= 3) return 1;
    return 0;
  }

  private applySeasonLighting(season: SeasonConfig): void {
    if (this.highContrastMode) {
      this.scene.background = new THREE.Color(0xecece8);
      this.sunLight.color.set('#FFFFFF');
      this.sunLight.intensity = 1.48;
      this.sunLight.position.set(12, 24, 13);
      this.hemiLight.color.set('#FFFFFF');
      this.hemiLight.groundColor.set('#DCDCD8');
      this.hemiLight.intensity = 1.02;
      this.sceneFog.color.set('#ECECE8');
    } else {
      const rtxNow = this.isRtxActive();
      this.scene.background = new THREE.Color(0xfff5e4);
      if (rtxNow) {
        // Fresh Radiant Sunlit PBR Daylight (rich travertine bevel contrast + vibrant candy-pastel roofs + crisp 2048px shadows!)
        this.sunLight.color.set(
          season.id === 'winter' ? '#FFF8EE' : season.id === 'rain' ? '#EBF4FF' : '#FFF6DF'
        );
        this.sunLight.intensity = season.sunIntensity * ULTRA_SUN_GAIN;
        this.sunLight.position.set(15, 22, 14);
        this.hemiLight.color.set(season.id === 'winter' ? '#EEF7FF' : '#FFFDF6');
        this.hemiLight.groundColor.set(season.id === 'winter' ? '#B8D0E4' : '#E2D49C');
        this.hemiLight.intensity = season.hemiIntensity * 0.16;
        this.rtxBounceLight.color.set(season.id === 'autumn' ? '#FFE8C2' : season.id === 'winter' ? '#E6F5FF' : '#E4F3FF');
        this.rtxRimLight.color.set(season.id === 'winter' ? '#F8FCFF' : '#FFE4A0');
      } else {
        this.sunLight.color.set(season.sunHex);
        this.sunLight.intensity = season.sunIntensity * 0.92;
        this.sunLight.position.set(season.sunPos[0], season.sunPos[1], season.sunPos[2]);
        this.hemiLight.color.set(season.hemiSkyHex);
        this.hemiLight.groundColor.set(season.hemiGroundHex);
        this.hemiLight.intensity = season.hemiIntensity * 1.00;
      }
      this.sceneFog.color.set(season.fogHex);
    }
    this.cartBatcher.setSunDirection(
      this.sunLight.position.x,
      this.sunLight.position.y,
      this.sunLight.position.z
    );
    this.lightningFlash = 0;
    this.lightningTimer = season.hasLightning ? 2.2 : 6.0;
    for (let i = 0; i < MAX_POOLED_PARTICLES; i++) {
      this.particleSlots[i].active = false;
    }
    this.particleInst.count = 0;
  }

  public rebuildForLevel(
    state: LevelSimulationState,
    cartStars: Record<CartClass, 1 | 2 | 3>
  ): void {
    this.lastSimState = state;
    this.currentLevelBuilt = state.levelNumber;
    const resolvedSeason = this.seasonOverrideId
      ? SEASON_CONFIGS[this.seasonOverrideId]
      : resolveSeasonForLevel(state.levelNumber);
    this.activeSeason = resolvedSeason;
    this.applySeasonLighting(resolvedSeason);

    const sig = `${this.getBaseDioramaSignature(state.worldTierIndex, resolvedSeason.id, state.levelNumber)}_${this.highContrastMode ? 'hc' : 'std'}`;
    if (this.currentDioramaSignature !== sig || this.currentThemeIdx !== state.worldTierIndex || !this.diorama) {
      this.ensureDioramaVariantActive(
        state.worldTierIndex,
        resolvedSeason,
        state.levelNumber,
        this.highContrastMode,
        false
      );
    }

    this.clearCaravanRig();
    this.cartLayer.clear();
    this.cartRenderPos.clear();
    this.cartVisualAngles.clear();

    // Gentle staggered pop-in bounce for all 80–240 GPU-instanced vehicles (0 scene-graph Groups!)
    state.carts.forEach((c, idx) => {
      c.bounceY = 0.14 + (idx % 4) * 0.04;
    });

    state.spawners.forEach(sp => {
      const hutch = this.createMergedHutchDispenser();
      hutch.position.set(sp.x, 0.1, sp.z);
      hutch.rotation.y = -sp.angle;
      this.cartLayer.add(hutch);
    });

    // Warm-start instanced vehicle buckets on frame 0 (including spawner queues!) so mid-level taps NEVER build new geometry!
    this.ringWriteIdx = 0;
    this.ringFilled = 0;
    this.lastFramePerfNow = 0;
    this.cartBatcher.beginFrame();
    for (let i = 0; i < state.carts.length; i++) {
      const c = state.carts[i];
      const star = cartStars[c.cartClass] ?? 1;
      this.cartBatcher.pushCart(
        c,
        state.worldTierIndex,
        star,
        c.x,
        0.105,
        c.z,
        -c.angle,
        0,
        0,
        1.0,
        false,
        false,
        0
      );
    }
    for (let si = 0; si < state.spawners.length; si++) {
      const q = state.spawners[si].queue;
      for (let qi = 0; qi < q.length; qi++) {
        const spec = q[qi];
        const dummySpec: LevelSimulationState['carts'][number] = {
          id: -10000 - si * 100 - qi,
          cartClass: spec.cartClass,
          color: spec.color,
          capacity: spec.capacity,
          loaded: 0,
          reserved: 0,
          x: 0,
          z: 0,
          length: 1.4,
          width: 0.9,
          angle: 0,
          lotX: 0,
          lotZ: 0,
          lotAngle: 0,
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
        const star = cartStars[spec.cartClass] ?? 1;
        this.cartBatcher.pushCart(
          dummySpec,
          state.worldTierIndex,
          star,
          0,
          -50,
          0,
          0,
          0,
          0,
          0.001,
          false,
          false,
          0
        );
      }
    }
    this.cartBatcher.endFrame();

    // Pre-compile all active shaders once on level start so the first move NEVER stutters!
    this.renderer.compile(this.scene, this.camera);
  }

  /**
   * Handcrafted Lifelike Miniature Wooden Bunny Bus Depot / Garage Spawner:
   * Stone foundation plinth, vertical timber siding planks, recessed arched garage portal,
   * 4 overlapping roof shingle courses, gable trim, side mullioned windows & glowing brass entry lamp!
   */
  private createMergedHutchDispenser(): THREE.Mesh {
    if (!this.hutchSharedGeo) {
      const parts: THREE.BufferGeometry[] = [];
      // Stone foundation plinth
      parts.push(
        bakeVertexColorGradient(
          new RoundedBoxGeometry(1.64, 0.18, 1.58, 1, 0.03).translate(0, 0.09, 0),
          '#EAE0CE',
          '#BFA98E',
          true
        )
      );
      // Warm honey-timber depot body + 4 corner oak pilasters
      parts.push(
        bakeVertexColorGradient(
          new RoundedBoxGeometry(1.52, 0.96, 1.46, 1, 0.04).translate(0, 0.64, 0),
          '#FFF8EA',
          '#E7D4B6',
          true
        )
      );
      [-0.74, 0.74].forEach(cx => {
        [-0.71, 0.71].forEach(cz => {
          parts.push(
            bakeVertexColorGradient(
              new THREE.BoxGeometry(0.11, 0.98, 0.11).translate(cx, 0.64, cz),
              '#C68850',
              '#8A582E',
              true
            )
          );
        });
      });
      // Vertical honey-wood tongue-and-groove lower wainscot slats along left & right walls
      [-0.75, 0.75].forEach(sz => {
        for (let sx = -0.56; sx <= 0.56; sx += 0.28) {
          parts.push(
            bakeVertexColorGradient(
              new THREE.BoxGeometry(0.24, 0.44, 0.04).translate(sx, 0.39, sz),
              '#D49A60',
              '#9E6838',
              true
            )
          );
        }
        // Cozy side window frame + sunlit glass + flowerbox
        parts.push(
          bakeVertexColorGradient(
            new THREE.BoxGeometry(0.46, 0.36, 0.06).translate(0, 0.80, sz),
            '#A86E3D',
            '#734520',
            true
          )
        );
        parts.push(
          bakeVertexColorGradient(
            new THREE.BoxGeometry(0.36, 0.26, 0.075).translate(0, 0.80, sz),
            '#FFF5C2',
            '#FFD870',
            true
          )
        );
        parts.push(
          bakeVertexColorGradient(
            new THREE.BoxGeometry(0.035, 0.28, 0.085).translate(0, 0.80, sz),
            '#FFFDF8',
            '#E2CFAF',
            true
          )
        );
      });
      // Front Recessed Dark Garage Portal (`+X` face) + Cream Arch Surround + Brass Entry Lantern!
      parts.push(
        bakeVertexColorGradient(
          new THREE.BoxGeometry(0.10, 0.88, 1.06).translate(0.74, 0.58, 0),
          '#FFFDF8',
          '#E2CFAF',
          true
        )
      );
      parts.push(
        bakeVertexColorGradient(
          new THREE.BoxGeometry(0.12, 0.78, 0.90).translate(0.755, 0.54, 0),
          '#3B261C',
          '#1F130D',
          true
        )
      );
      // Striped red-and-cream garage portal header sign + glowing brass overhead bulb
      parts.push(
        bakeVertexColorGradient(
          new RoundedBoxGeometry(0.14, 0.14, 1.12, 1, 0.02).translate(0.78, 1.04, 0),
          '#FF8FA9',
          '#D85C7A',
          true
        )
      );
      parts.push(
        bakeVertexColorGradient(
          new THREE.SphereGeometry(0.075, 10, 8).translate(0.84, 1.04, 0),
          '#FFFDF0',
          '#FFE066',
          true
        )
      );
      // Pitched Shingled Timber Roof (2 slopes + 3 overlapping tile courses + ridge beam!)
      [-1, 1].forEach(sideZ => {
        const tilt = sideZ > 0 ? 0.52 : -0.52;
        const baseSlope = new RoundedBoxGeometry(1.78, 0.09, 1.06, 1, 0.02);
        baseSlope.rotateX(tilt);
        baseSlope.translate(0, 1.38, sideZ * 0.44);
        parts.push(bakeVertexColorGradient(baseSlope, '#E08B66', '#B35D3C', true));
        for (let r = 0; r < 3; r++) {
          const u = (r + 0.5) / 3;
          const course = new THREE.BoxGeometry(1.82, 0.045, 0.34);
          course.rotateX(tilt);
          course.translate(0, 1.18 + u * 0.44, sideZ * (0.82 * (1 - u) + 0.08));
          parts.push(bakeVertexColorGradient(course, r % 2 === 0 ? '#EA9A76' : '#D47E58', '#A85334', true));
        }
      });
      parts.push(
        bakeVertexColorGradient(
          new RoundedBoxGeometry(1.86, 0.10, 0.16, 1, 0.025).translate(0, 1.66, 0),
          '#FFFDF8',
          '#E2CFAF',
          true
        )
      );
      this.hutchSharedGeo = mergeGeometries(parts, false);
    }
    const m = new THREE.Mesh(this.hutchSharedGeo, getCozyWoodCartMaterial());
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.pbrSurface = 'wood_plank';
    return m;
  }

  public spawnCelebrationConfetti(worldX = 0, worldZ = -2, count = 36): void {
    if (this.highContrastMode) return;
    const colors = ['#F25C78', '#3B9AE1', '#F9C74F', '#43B581', '#9D6BFF', '#FB8500'];
    for (let i = 0; i < count; i++) {
      this.emitParticle(
        worldX + (Math.random() - 0.5) * 2.8,
        1.25,
        worldZ + (Math.random() - 0.5) * 2.0,
        (Math.random() - 0.5) * 8.5,
        4.8 + Math.random() * 6.0,
        (Math.random() - 0.5) * 8.5,
        colors[i % colors.length],
        1.45,
        0.95,
        -0.2,
        10.5,
        1.0,
        0,
        i % 3 === 0 ? PARTICLE_STAR : PARTICLE_PETAL
      );
    }
  }

  public renderFrame(
    state: LevelSimulationState,
    cartStars: Record<CartClass, 1 | 2 | 3>,
    rawDt: number
  ): void {
    if (typeof document !== 'undefined' && document.hidden) return;
    const frameStartMs = performance.now();
    const dt = Math.max(0, Math.min(0.05, Number.isFinite(rawDt) ? rawDt : 0));

    this.lastSimState = state;
    this.animClock += dt;
    rabbitSoulUniforms.uTime.value = this.animClock;
    cartoonUniforms.uTime.value = this.animClock;

    // Decay trauma smoothly in real time (per gamedev-skills/game-feel!)
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * 1.8);
      this.shakeClock += dt * 32;
    }

    if (this.currentLevelBuilt !== state.levelNumber) {
      this.rebuildForLevel(state, cartStars);
    }

    this.currentParallaxX = THREE.MathUtils.damp(
      this.currentParallaxX,
      this.targetParallaxX,
      4.5,
      dt
    );
    if (this.menuShowcaseMode) {
      // Smooth zero-jump diorama breathing pan starting from exact 0° with a 1.8s gentle ease-in!
      this.menuOrbitClock += Math.min(dt, 0.033);
      const swayEase = Math.max(0, Math.min(1, this.menuOrbitClock / 1.8));
      const smoothEase = swayEase * swayEase * (3 - 2 * swayEase);
      this.targetYawDeg = Math.sin(this.menuOrbitClock * 0.22) * 5.2 * smoothEase;
      this.targetPanX = Math.sin(this.menuOrbitClock * 0.16) * 0.72 * smoothEase;
    }

    // Smooth camera damping (slightly gentler during cinematic inter-map transitions!)
    const panLambda = this.mapTransitionPhase === 'idle' ? 10.5 : 4.2;
    const zoomLambda = this.mapTransitionPhase === 'idle' ? 9.5 : 4.5;
    this.currentZoom = THREE.MathUtils.damp(this.currentZoom, this.targetZoom, zoomLambda, dt);
    this.currentPanX = THREE.MathUtils.damp(this.currentPanX, this.targetPanX, panLambda, dt);
    this.currentPanZ = THREE.MathUtils.damp(this.currentPanZ, this.targetPanZ, panLambda, dt);
    this.currentPitchDeg = THREE.MathUtils.damp(this.currentPitchDeg, this.targetPitchDeg, 6.5, dt);
    this.currentYawDeg = THREE.MathUtils.damp(this.currentYawDeg, this.targetYawDeg, 6.5, dt);
    this.updateCameraTransform();

    // Auto-upgrade bunnies to the silky 3,380-tri all-quad showroom mesh whenever the player zooms in close!
    const wantHqBunnies = this.bunnyCloseupActive || this.currentZoom < 0.60;
    const keepHqBunnies = this.bunnyCloseupActive || this.currentZoom < 0.68;
    if (wantHqBunnies) {
      this.bunnyBatcher.setCloseupHq(true);
    } else if (!keepHqBunnies) {
      this.bunnyBatcher.setCloseupHq(false);
    }

    if (this.mapTransitionPhase === 'arriving_west') {
      this.mapTransitionElapsed += dt;
      if (this.mapTransitionElapsed > 1.35) {
        this.mapTransitionPhase = 'idle';
      }
    }

    // Update Living Diorama Uniforms & Weather-Interactive Scenery Animations (0 allocations!)
    if (this.diorama) {
      // East Highway Frontier Gate + Parting 3D Cloud Curtain:
      // Closed while solving level; swings open & parts wide apart on Victory or East Map Transition!
      const eastUnlocked =
        state.phase === 'won' || this.mapTransitionPhase === 'departing_east';
      this.eastGateOpenProgress = THREE.MathUtils.damp(
        this.eastGateOpenProgress,
        eastUnlocked ? 1 : 0,
        eastUnlocked ? 5.6 : 3.2,
        dt
      );
      if (this.diorama.eastBarrierArm) {
        this.diorama.eastBarrierArm.rotation.x = -this.eastGateOpenProgress * 1.28;
      }
      if (this.diorama.eastCloudNorth && this.diorama.eastCloudSouth) {
        const idleBreath = Math.sin(this.animClock * 0.9) * 0.20;
        const partOffsetZ = this.eastGateOpenProgress * 8.2;
        const liftY = this.eastGateOpenProgress * 1.45;
        const sc = 1 - this.eastGateOpenProgress * 0.25;
        this.diorama.eastCloudNorth.position.set(0, liftY, -partOffsetZ + idleBreath);
        this.diorama.eastCloudSouth.position.set(0, liftY, partOffsetZ - idleBreath);
        this.diorama.eastCloudNorth.scale.setScalar(sc);
        this.diorama.eastCloudSouth.scale.setScalar(sc);
      }

      if (this.diorama.cloudSeaUniforms) {
        this.diorama.cloudSeaUniforms.uTime.value = this.animClock;
        this.diorama.cloudSeaUniforms.uEastOpen.value = this.eastGateOpenProgress;
      }
      if (this.diorama.terrainShadowUniform) {
        this.diorama.terrainShadowUniform.value = this.animClock;
      }
      if (this.diorama.waterUniforms) {
        this.diorama.waterUniforms.uTime.value = this.animClock;
      }
      if (this.diorama.windUniforms) {
        this.diorama.windUniforms.uTime.value = this.animClock;
      }
      if (this.diorama.puddleUniforms) {
        this.diorama.puddleUniforms.uTime.value = this.animClock;
      }
      if (this.diorama.ultraAtmosphereUniforms && this.isRtxActive()) {
        this.diorama.ultraAtmosphereUniforms.uTime.value = this.animClock;
      }

      for (let i = 0; i < this.diorama.plusBayMarkers.length; i++) {
        this.diorama.plusBayMarkers[i].visible = i >= state.unlockedPlusBays;
      }

      if (!this.highContrastMode) {
        // Weather-Reactive Windmill: gusts wildly in Rain/Autumn storms, barely creeps in frozen Winter!
        if (this.diorama.windmillBlades) {
          const gustWave =
            this.activeSeason.windStrength > 1.8
              ? 0.72 + 0.48 * Math.sin(this.animClock * 1.15)
              : 1.0;
          this.diorama.windmillBlades.rotation.z -=
            dt * this.activeSeason.windmillSpeed * gustWave;
        }

        // Weather-Reactive Cloud Drift: fast storm clouds in Rain/Autumn, slow peaceful skies in Summer!
        for (let i = 0; i < this.diorama.clouds.length; i++) {
          const cl = this.diorama.clouds[i];
          cl.position.x += dt * (0.18 + (i % 4) * 0.04) * this.activeSeason.cloudSpeedMult;
          if (cl.position.x > 29) cl.position.x = -29;
        }

        // Weather-Reactive Hot-Air Balloons sway slightly harder in strong wind!
        const balloonSway = 0.35 * Math.max(0.65, Math.min(1.6, this.activeSeason.windStrength * 0.7));
        for (let i = 0; i < this.diorama.hotAirBalloons.length; i++) {
          const hb = this.diorama.hotAirBalloons[i];
          hb.position.y += Math.sin(this.animClock * 1.15 + i * 1.6) * dt * balloonSway;
          hb.rotation.y += dt * 0.18 * this.activeSeason.cloudSpeedMult;
        }

        // Distant Storm Lightning Flashes during Rainy Weather (Sky Dome + Brief Sun Flash!)
        if (this.activeSeason.hasLightning) {
          this.lightningTimer -= dt;
          if (this.lightningTimer <= 0) {
            this.lightningFlash = 1.0;
            this.lightningTimer = 4.2 + Math.random() * 5.2;
          }
          if (this.lightningFlash > 0) {
            this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.4);
          }
          if (this.diorama.skyLightningUniform) {
            this.diorama.skyLightningUniform.value = this.lightningFlash;
          }
          const sunMult = this.isRtxActive() ? ULTRA_SUN_GAIN : 0.88;
          this.sunLight.intensity = this.activeSeason.sunIntensity * sunMult + this.lightningFlash * 1.4;
        } else {
          this.lightningFlash = 0;
          if (this.diorama.skyLightningUniform) {
            this.diorama.skyLightningUniform.value = 0;
          }
          const sunMult = this.isRtxActive() ? ULTRA_SUN_GAIN : 0.88;
          this.sunLight.intensity = this.activeSeason.sunIntensity * sunMult;
        }

        // Real-Time 3D Weather Particles (skipped in Smooth mode for zero fillrate overhead on budget devices!)
        this.weatherSpawnAccum += dt;
        const wk = this.activeSeason.weatherKind;
        const weatherInterval =
          wk === 'rain' ? 0.022 : wk === 'snow' ? 0.048 : wk === 'leaves' ? 0.068 : 0.09;
        if (this.graphicsQuality !== 'smooth' && this.weatherSpawnAccum >= weatherInterval) {
          this.weatherSpawnAccum = 0;
          const cols = this.activeSeason.weatherColors;
          if (wk === 'rain') {
            for (let r = 0; r < 3; r++) {
              const col = cols[Math.floor(Math.random() * cols.length)];
              const wx = (Math.random() - 0.5) * 32;
              const wz = -19 + Math.random() * 29;
              this.emitParticle(
                wx,
                13.0 + Math.random() * 2.5,
                wz,
                2.5 + Math.random() * 0.6,
                -15.5 - Math.random() * 2.5,
                0.35,
                col,
                0.92,
                0.22,
                0,
                0,
                6.2,
                0.17
              );
            }
          } else {
            const col = cols[Math.floor(Math.random() * cols.length)];
            const wx = (Math.random() - 0.5) * 32;
            const wz = -19 + Math.random() * 29;
            if (wk === 'snow') {
              this.emitParticle(
                wx,
                11.8,
                wz,
                0.65 + (Math.random() - 0.5) * 0.85,
                -1.75 - Math.random() * 0.55,
                (Math.random() - 0.5) * 0.45,
                col,
                6.2,
                0.56,
                -0.02,
                0,
                1.0,
                0
              );
            } else if (wk === 'leaves') {
              this.emitParticle(
                wx - 4,
                10.5,
                wz,
                2.25 + Math.sin(this.animClock * 1.4) * 0.85 + Math.random() * 0.6,
                -1.45 - Math.random() * 0.45,
                0.35 + (Math.random() - 0.5) * 0.45,
                col,
                5.4,
                1.05,
                -0.03,
                0,
                1.0,
                0,
                PARTICLE_PETAL
              );
            } else if (wk === 'petals') {
              this.emitParticle(
                wx,
                10.2,
                wz,
                0.85 + Math.random() * 0.65,
                -1.05 - Math.random() * 0.35,
                0.2 + (Math.random() - 0.5) * 0.35,
                col,
                6.4,
                0.82,
                -0.02,
                0,
                1.0,
                0,
                PARTICLE_PETAL
              );
            } else {
              this.emitParticle(
                wx,
                0.8 + Math.random() * 3.5,
                wz,
                0.42 + Math.random() * 0.35,
                0.42 + Math.random() * 0.28,
                (Math.random() - 0.5) * 0.3,
                col,
                4.8,
                0.46,
                -0.04,
                0,
                1.0,
                0
              );
            }
          }
        }

        for (let r = 0; r < this.diorama.spotPadRings.length; r++) {
          const ring = this.diorama.spotPadRings[r];
          ring.visible = state.queue.length > 0;
          const pulse = 1.0 + 0.09 * Math.sin(this.animClock * 5.2 + r * 0.8);
          ring.scale.set(pulse, pulse, 1);
        }

        for (let i = 0; i < this.diorama.chevronArrows.length; i++) {
          const wave = 0.5 + 0.5 * Math.sin(this.animClock * 4.8 + i * 0.9);
          this.diorama.chevronArrows[i].scale.setScalar(0.84 + wave * 0.25);
        }

        if (this.graphicsQuality !== 'smooth' && this.activeSeason.chimneySmokeInterval > 0) {
          this.chimneySmokeAccum += dt;
          if (this.chimneySmokeAccum >= this.activeSeason.chimneySmokeInterval) {
            this.chimneySmokeAccum = 0;
            const isWinter = this.activeSeason.id === 'winter';
            const smokeTint = this.activeSeason.id === 'rain' ? '#D6DFEB' : '#FFFDF9';
            for (let ci = 0; ci < this.diorama.chimneyPositions.length; ci++) {
              const cp = this.diorama.chimneyPositions[ci];
              this.emitParticle(
                cp.x + (Math.random() - 0.5) * 0.12,
                cp.y,
                cp.z,
                this.activeSeason.chimneyWindVx + ci * 0.07,
                isWinter ? 0.96 : 0.78,
                (Math.random() - 0.5) * 0.14,
                smokeTint,
                isWinter ? 2.2 : 1.65,
                isWinter ? 0.88 : 0.68,
                isWinter ? 1.05 : 0.86,
                0,
                1.0,
                0
              );
            }
          }
        }
      }
    }

    // VIP Hot-Air Balloon Lift
    let vipLiftPose: { cartId: number; x: number; y: number; z: number } | null = null;
    if (this.vipBalloonAnim) {
      this.vipBalloonAnim.progress += dt * 1.9;
      const p = Math.min(1, this.vipBalloonAnim.progress);
      const bx = THREE.MathUtils.lerp(this.vipBalloonAnim.startX, this.vipBalloonAnim.endX, p);
      const bz = THREE.MathUtils.lerp(this.vipBalloonAnim.startZ, this.vipBalloonAnim.endZ, p);
      const liftArcY = 0.1 + Math.sin(p * Math.PI) * 2.5;
      this.vipBalloonAnim.balloonGroup.position.set(bx, liftArcY, bz);

      if (p < 0.98) {
        vipLiftPose = { cartId: this.vipBalloonAnim.cartId, x: bx, y: liftArcY, z: bz };
      }

      if (this.vipBalloonAnim.progress >= 1.15) {
        this.fxLayer.remove(this.vipBalloonAnim.balloonGroup);
        this.vipBalloonAnim = null;
      }
    }

    this.puffSpawnAccum += dt;
    let puffBudgetThisFrame = 0;
    if (this.puffSpawnAccum >= 0.11) {
      this.puffSpawnAccum = 0;
      puffBudgetThisFrame = 1; // At most 1 exhaust puff per 110ms even when 4 cars drive simultaneously!
    }
    const emitPuffNow = puffBudgetThisFrame > 0;

    // Begin GPU Instanced Rabbit Batch (draws ALL rabbits across the whole scene in 6 draw calls!)
    this.bunnyBatcher.beginFrame();

    // 0. Inter-Map East Highway Celebration Caravan (drives East through lifting barrier & parting clouds!)
    if (this.mapTransitionPhase === 'departing_east' && this.caravanRig) {
      this.mapTransitionElapsed += dt;
      const speed = 13.5 + Math.min(18, this.mapTransitionElapsed * 24);
      this.caravanX += dt * speed;
      const roadBounce = Math.abs(Math.sin(this.animClock * 16)) * 0.055;
      this.caravanRig.root.position.set(this.caravanX, 0.055 + roadBounce, BAY_ROAD_Z);
      for (let wi = 0; wi < this.caravanRig.wheels.length; wi++) {
        this.caravanRig.wheels[wi].rotation.z -= dt * 22;
      }
      if (emitPuffNow && this.caravanX < 34) {
        this.emitParticle(
          this.caravanX - 1.45,
          0.28,
          BAY_ROAD_Z + (Math.random() - 0.5) * 0.35,
          -1.8,
          0.95 + Math.random() * 0.45,
          (Math.random() - 0.5) * 0.5,
          Math.random() > 0.4 ? '#FFE66D' : '#FFFDF8',
          0.55,
          0.85,
          1.25,
          0
        );
      }
      const caravanColors: BunnyColor[] = ['red', 'yellow', 'blue', 'purple', 'green', 'orange'];
      for (let sIdx = 0; sIdx < this.caravanRig.seatSockets.length; sIdx++) {
        const sock = this.caravanRig.seatSockets[sIdx];
        const col = caravanColors[sIdx % caravanColors.length];
        const cheerPhase = this.animClock * 11.0 + sIdx * 0.9;
        const bob = Math.abs(Math.sin(cheerPhase)) * 0.11;
        this.bunnyBatcher.pushBunny(
          col,
          this.caravanX + sock.x,
          0.095 + roadBounce + sock.y + bob,
          BAY_ROAD_Z + sock.z,
          0,
          0.76,
          0.78 + bob * 0.75,
          0.76,
          pickRabbitSpecies(col, 900 + sIdx * 17),
          Math.sin(cheerPhase) * 0.12,
          Math.sin(cheerPhase * 0.5) * 0.14,
          sIdx * 1.1,
          0.35,
          1.6,
          0.9
        );
      }
    }

    // 1. GPU-Instanced Sync for ALL Vehicles (~35 Draw Calls Total at 60 FPS, zero per-frame allocations!)
    this.cartBatcher.beginFrame();
    const isEvenMove = state.moveCount % 2 === 0;

    for (let ci = 0; ci < state.carts.length; ci++) {
      const c = state.carts[ci];
      if (c.state === 'departed') continue;

      const star = cartStars[c.cartClass] ?? 1;
      const shakeOffset = Math.sin(c.shakeTimer * 32) * c.shakeTimer * 0.14;
      const ux = Math.cos(c.angle);
      const uz = Math.sin(c.angle);
      const groundY = c.state === 'lot' ? 0.105 : 0.048;

      let wx = c.x + ux * shakeOffset;
      let wy = groundY + Math.sin(c.bounceY * Math.PI) * 0.22;
      let wz = c.z + uz * shakeOffset;
      if (vipLiftPose && vipLiftPose.cartId === c.id) {
        wx = vipLiftPose.x;
        wy = vipLiftPose.y;
        wz = vipLiftPose.z;
      }

      const isHinted = state.hintCartId === c.id && c.state === 'lot';
      const isTargeted =
        (state.targetingBooster === 'vip' && c.state === 'lot') ||
        (state.targetingBooster === 'magnet' && (c.state === 'lot' || c.state === 'docked'));

      const gateClosed =
        c.gatePhase !== 'none' &&
        c.state === 'lot' &&
        ((c.gatePhase === 'even' && !isEvenMove) || (c.gatePhase === 'odd' && isEvenMove));

      // Dynamic Toy-Car Suspension Physics (road bounce + acceleration nose-lift + cozy idle purr!)
      let bodyY = 0;
      let pitchRad = 0;
      let rollRad = 0;
      // Squash on landing and stretch on the way up; blocked cars recoil. Zero at rest, so nothing re-uploads.
      let squash = 0;
      if (c.bounceY > 0) squash += Math.sin(c.bounceY * Math.PI * 4) * Math.min(1, c.bounceY * 5) * 0.13;
      if (c.shakeTimer > 0) squash -= Math.abs(Math.sin(c.shakeTimer * 16)) * c.shakeTimer * 0.12;
      if (c.state === 'driving' || c.state === 'departing') {
        const roadOsc = this.animClock * 16 + c.id * 1.7;
        squash += Math.sin(roadOsc * 2) * 0.03;
        bodyY = Math.abs(Math.sin(roadOsc)) * 0.036;
        pitchRad = 0.036 + Math.sin(roadOsc * 0.7) * 0.036;
        rollRad = Math.sin(roadOsc * 0.55) * 0.028;

        if (puffBudgetThisFrame > 0 && !this.highContrastMode && this.graphicsQuality !== 'smooth') {
          puffBudgetThisFrame--;
          const tailX = wx - ux * (c.length * 0.52);
          const tailZ = wz - uz * (c.length * 0.52);
          this.emitParticle(
            tailX + (Math.random() - 0.5) * 0.12,
            0.2,
            tailZ + (Math.random() - 0.5) * 0.12,
            (Math.random() - 0.5) * 0.4,
            0.55 + Math.random() * 0.28,
            (Math.random() - 0.5) * 0.4,
            star === 3 ? '#FFE66D' : '#FFFDF8',
            0.38,
            0.65,
            1.05,
            0
          );
        }
      } else if (isHinted) {
        // Animate idle bounce strictly on the 1 hinted car; docked cars still bounce cleanly on bunny arrival (`bounceY`)
        // without causing 60 Hz full-bucket + shadow GPU matrix uploads while waiting!
        const idleFreq = 9.5;
        const idleAmp = 0.03;
        bodyY = Math.max(0, Math.sin(this.animClock * idleFreq + c.id * 1.3)) * idleAmp;
        pitchRad = Math.sin(this.animClock * idleFreq + c.id) * 0.045;
        rollRad = Math.cos(this.animClock * (idleFreq * 0.8) + c.id) * 0.032;
      }

      // Gently scale docked/departing miniature cars up to fill the wide 1.88m slanted bays
      // without letting colossal 16/24/40-seat mega-vehicles collide with neighboring bays!
      const maxDockVisualLen =
        c.capacity >= 24 ? 2.62 : c.capacity >= 16 ? 2.48 : c.cartClass === 'giant_carrier' ? 2.38 : 2.25;
      const baseScaleGuess = Math.max(0.38, c.length / 1.92);
      const desiredDockMult = Math.min(1.52, Math.max(1.04, 0.62 / baseScaleGuess));
      const clampedDockMult = Math.min(desiredDockMult, Math.max(0.68, maxDockVisualLen / Math.max(0.5, c.length)));
      const scaleMultiplier =
        c.state === 'lot'
          ? 1.0
          : c.state === 'driving'
            ? 1.0 + (clampedDockMult - 1) * 0.55
            : clampedDockMult;

      // Smooth 90° turntable spin interpolation for linked rotator carts!
      let renderAngle = c.angle;
      if (c.isRotator && c.state === 'lot') {
        const prevVis = this.cartVisualAngles.get(c.id);
        if (prevVis === undefined) {
          this.cartVisualAngles.set(c.id, c.angle);
        } else {
          let diff = c.angle - prevVis;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const nextVis =
            Math.abs(diff) < 0.004 ? c.angle : prevVis + diff * Math.min(1, dt * 15);
          this.cartVisualAngles.set(c.id, nextVis);
          renderAngle = nextVis;
        }
      } else if (this.cartVisualAngles.has(c.id)) {
        this.cartVisualAngles.set(c.id, c.angle);
      }

      const pushed = this.cartBatcher.pushCart(
        c,
        state.worldTierIndex,
        star,
        wx,
        wy + bodyY,
        wz,
        -renderAngle,
        pitchRad,
        rollRad,
        scaleMultiplier,
        gateClosed,
        isHinted || isTargeted,
        this.animClock,
        squash
      );

      const prevRP = this.cartRenderPos.get(c.id);
      if (prevRP) {
        if (!this.highContrastMode) {
          if (c.loaded > prevRP.loaded && c.state !== 'lot') {
            this.emitBoardingSparkle(wx, wy + 0.75, wz, c.color);
          }
          if (c.state !== prevRP.state && (c.state === 'driving' || c.state === 'docked')) {
            this.emitDustRing(wx, groundY + 0.05, wz, c.length * 0.42);
          }
        }
        prevRP.loaded = c.loaded;
        prevRP.state = c.state;
        prevRP.cart = c;
        prevRP.x = wx;
        prevRP.y = wy + bodyY;
        prevRP.z = wz;
        prevRP.scale = pushed.renderScale;
        prevRP.seatSockets = pushed.seatSockets;
      } else {
        this.cartRenderPos.set(c.id, {
          cart: c,
          loaded: c.loaded,
          state: c.state,
          x: wx,
          y: wy + bodyY,
          z: wz,
          scale: pushed.renderScale,
          seatSockets: pushed.seatSockets
        });
      }
    }
    this.cartBatcher.endFrame();

    // 2. Adaptive Multi-Stream & Shared-Corral Bunny Swarm in STABLE INDEX ORDER:
    //    Village (fixed indices) -> Feeder -> Corral -> Seated -> Flying (tail!) so boarding NEVER shifts stationary indices!
    const corral = state.corralBunnies ?? [];
    const activeCorralCap = state.corralCapacity ?? 28;
    // Chunky, ultra-readable bunny scale: 0.90 (2x Normal) -> 0.70 (5x MAX BOSS)!
    const swarmT = THREE.MathUtils.clamp((activeCorralCap - 18) / 58, 0, 1);
    const corralBunnyScale = THREE.MathUtils.lerp(0.90, 0.70, swarmT);
    const feederBunnyScale = THREE.MathUtils.lerp(0.88, 0.68, swarmT);

    // 2A. Cheerful On-Screen Village Resident Bunnies (fixed slot indices 0..11; hidden in Focus Mode!)
    if (!this.highContrastMode) {
      const resScale = Math.max(0.58, corralBunnyScale * 1.02);
      for (let r = 0; r < VILLAGE_RESIDENT_SPOTS.length; r++) {
        const spot = VILLAGE_RESIDENT_SPOTS[r];
        const rx = spot[0];
        const ry = spot[1];
        const rz = spot[2];
        const ryaw = spot[3];
        const rcol = spot[4];
        const rseed = spot[5];
        const rPhase = r * 1.73;
        const hopOsc = Math.sin(this.animClock * 5.2 + rPhase);
        const hop = Math.max(0, hopOsc) * 0.16;
        const stretchF = hop > 0.02 ? 1 + hop * 0.9 : 0.95;
        const sp = pickRabbitSpecies(rcol, rseed + state.levelNumber * 11);
        this.bunnyBatcher.pushBunny(
          rcol,
          rx,
          ry + hop,
          rz,
          ryaw + Math.sin(this.animClock * 1.35 + rPhase) * 0.42,
          (resScale / Math.sqrt(stretchF)) * 1.06,
          resScale * stretchF,
          (resScale / Math.sqrt(stretchF)) * 1.06,
          sp,
          hop > 0.02 ? Math.cos(this.animClock * 5.2 + rPhase) * 0.18 : 0,
          Math.sin(this.animClock * 2.4 + rPhase) * 0.11,
          rPhase,
          hop > 0.02 ? 0.95 : 0.28,
          1.25,
          1.15,
          ry
        );
      }
    }

    // 2B. Abundant, Long Marching Species Parades across all 3 Outer Feeder Bridges
    //     Scales cleanly by quality tier (68 in Ultra, 56 in High, 36 in Smooth) while locking permanent tracks!
    const feederTierCap =
      this.graphicsQuality === 'smooth' ? 36 : this.graphicsQuality === 'high' ? 56 : 68;
    const maxVisibleFeeder = Math.min(feederTierCap, Math.max(36, Math.round(activeCorralCap * 2.2)));
    const feederCount = Math.min(maxVisibleFeeder, Math.max(0, state.queue.length - corral.length));
    const lanesPerStream = 2;
    const rowStepU = 0.044;
    this.tmpStreamPlacedCounts[0] = 0;
    this.tmpStreamPlacedCounts[1] = 0;
    this.tmpStreamPlacedCounts[2] = 0;

    for (let k = 0; k < feederCount; k++) {
      const col = state.queue[corral.length + k];
      const mappedTrack = state.corralFlockMap?.[col];
      const speciesIdx = COLOR_ORDER[col] ?? 0;
      const streamIdx = mappedTrack !== undefined ? mappedTrack : (speciesIdx % 3);
      const idxInStream = this.tmpStreamPlacedCounts[streamIdx]++;
      const exitedOnStream = state.streamExitedCounts?.[streamIdx] ?? 0;
      const stableIdx = exitedOnStream + idxInStream;
      const rowInStream =
        Math.floor(stableIdx / lanesPerStream) - Math.floor(exitedOnStream / lanesPerStream);
      const laneIdx = stableIdx % lanesPerStream;
      if (rowInStream > 14) continue;

      const scroll = state.streamScrollOffsets?.[streamIdx] ?? 0;
      const u = Math.min(0.988, 0.018 + (rowInStream + scroll) * rowStepU);
      const pt = sampleFeederStreamInto(streamIdx, u, this.tmpFeederPt);

      const nx = -pt.tz;
      const nz = pt.tx;
      const laneSpread = 0.24;
      const laneSide = (laneIdx - (lanesPerStream - 1) * 0.5) * laneSpread;

      const walkYaw = -Math.atan2(-pt.tz, -pt.tx);
      const isScrolling = scroll > 0.03;
      const stableRow = Math.floor(stableIdx / lanesPerStream);
      const flockBeat = speciesIdx * 1.65 - stableRow * 0.11;
      const hopFreq = isScrolling ? 7.4 : 5.8;
      const hopPhase = this.animClock * hopFreq + flockBeat;
      const sinHop = Math.sin(hopPhase);
      const absSin = Math.abs(sinHop);
      const hopAmp = (isScrolling ? 0.17 : 0.11) * (feederBunnyScale / 0.72);
      const hopH = Math.pow(absSin, 0.85) * hopAmp;

      const serialSeed = (streamIdx * 997 + stableIdx) * 41 + state.levelNumber * 17;
      const sp = pickRabbitSpecies(col, serialSeed);
      const stretchF = absSin < 0.15 ? 0.93 : 0.97 + absSin * (isScrolling ? 0.20 : 0.14);
      const pitchRad = Math.cos(hopPhase) * (sinHop >= 0 ? 1 : -1) * (isScrolling ? 0.19 : 0.11);
      const rollRad = Math.sin(hopPhase * 0.5) * (isScrolling ? 0.10 : 0.07);

      this.bunnyBatcher.pushBunny(
        col,
        pt.x + nx * laneSide,
        pt.y + hopH,
        pt.z + nz * laneSide,
        walkYaw + (isScrolling ? 0 : Math.sin(this.animClock * 1.4 + flockBeat) * 0.12),
        (feederBunnyScale / Math.sqrt(stretchF)) * 1.06,
        feederBunnyScale * stretchF,
        (feederBunnyScale / Math.sqrt(stretchF)) * 1.06,
        sp,
        pitchRad,
        rollRad,
        flockBeat,
        isScrolling ? 1.15 : 0.72,
        isScrolling ? 1.18 : 1.05,
        isScrolling ? 0.45 : 0.98,
        pt.y
      );
    }

    // 2C. Synchronized 3-Species Hopping Flocks (`West / Center / East` cohesive group rhythm — 0 allocations!)
    for (let i = 0; i < corral.length; i++) {
      const b = corral[i];
      const sp = pickRabbitSpecies(b.color, b.uid * 37 + state.levelNumber * 13);
      const speciesIdx = COLOR_ORDER[b.color] ?? 0;
      const rank = b.flockRank ?? 0;
      const flockBeat = speciesIdx * 1.65 - Math.floor(rank / 2) * 0.09;
      const hopPhase = this.animClock * 6.4 + flockBeat;
      const sinHop = Math.sin(hopPhase);
      const absSin = Math.abs(sinHop);
      const hopHeight = Math.pow(absSin, 0.82) * (0.17 + (1 - swarmT) * 0.05);
      const stretchFactor = absSin < 0.16 ? 0.91 : 0.96 + absSin * 0.22;
      const squashXZ = corralBunnyScale / Math.sqrt(stretchFactor);
      const stretchY = corralBunnyScale * stretchFactor;
      const hopPitch = Math.cos(hopPhase) * (sinHop >= 0 ? 1 : -1) * 0.21;
      const waddleRoll = Math.sin(hopPhase * 0.5) * 0.11;

      this.bunnyBatcher.pushBunny(
        b.color,
        b.x,
        b.y + hopHeight,
        b.z,
        b.yaw,
        squashXZ * 1.06,
        stretchY,
        squashXZ * 1.06,
        sp,
        hopPitch,
        waddleRoll,
        flockBeat,
        1.15,
        1.22,
        0.55,
        b.y
      );
    }

    // 2C-bis. Royal Giant Bunnies (`Thỏ Khổng Lồ` — ~2.05× scale with 3D Golden Crown, Velvet Cape & Golden Aura Halo!)
    let giantHaloCount = 0;
    const giants = state.giantBunnies ?? [];
    for (let gi = 0; gi < giants.length; gi++) {
      const gb = giants[gi];
      if (gb.state !== 'corral') continue;
      const gScale = Math.max(1.26, corralBunnyScale * 1.98);
      const gPhase = this.animClock * 4.3 + gb.id * 1.9;
      const gSin = Math.sin(gPhase);
      const gAbs = Math.abs(gSin);
      const gHopH = Math.pow(gAbs, 0.85) * 0.24;
      const gStretch = gAbs < 0.16 ? 0.90 : 0.96 + gAbs * 0.18;
      const gXZ = (gScale / Math.sqrt(gStretch)) * 1.08;
      const gY = gScale * gStretch;
      const gSpecies = pickRabbitSpecies(gb.color, gb.id * 97 + state.levelNumber * 29);

      this.bunnyBatcher.pushBunny(
        gb.color,
        gb.x,
        gb.y + gHopH,
        gb.z,
        gb.yaw,
        gXZ,
        gY,
        gXZ,
        gSpecies,
        Math.cos(gPhase) * (gSin >= 0 ? 1 : -1) * 0.15,
        Math.sin(gPhase * 0.5) * 0.09,
        gb.id * 2.1,
        1.05,
        1.35,
        0.72,
        gb.y,
        3 // Forced Tier 3 Golden Royal Crown & Velvet Mantle!
      );

      if (giantHaloCount < 6) {
        const pulse = 0.94 + Math.sin(this.animClock * 4.6 + gb.id) * 0.12;
        this.tmpPartPos.set(gb.x, gb.y + 0.045, gb.z);
        this.tmpPartEuler.set(0, this.animClock * 0.9 + gb.id, 0, 'YXZ');
        this.tmpPartQuat.setFromEuler(this.tmpPartEuler);
        this.tmpPartScale.set(pulse, 1, pulse);
        this.tmpPartMat.compose(this.tmpPartPos, this.tmpPartQuat, this.tmpPartScale);
        this.giantHaloInst.setMatrixAt(giantHaloCount++, this.tmpPartMat);
      }
    }
    this.giantHaloInst.count = giantHaloCount;
    if (giantHaloCount > 0) {
      this.giantHaloInst.instanceMatrix.needsUpdate = true;
    }

    // 2D. Seated Bunnies inside Docked & Departing Carts (pushed AFTER corral/feeder/village -> 0 upstream index churn!)
    for (let ci = 0; ci < state.carts.length; ci++) {
      const c = state.carts[ci];
      if (c.state === 'departed' || c.loaded <= 0) continue;
      const rp = this.cartRenderPos.get(c.id);
      if (!rp) continue;

      const cosA = Math.cos(-c.angle);
      const sinA = Math.sin(-c.angle);
      const rScale = rp.scale;
      const seatSockets = rp.seatSockets;
      const maxSocks = seatSockets.length;
      const isDeparting = c.state === 'departing';
      const cheerFreq = isDeparting ? 11.5 : 6.8;
      const isGiantCart = c.cartClass === 'giant_carrier';
      const seatBunnyBase = isGiantCart ? 1.24 : c.capacity >= 24 ? 0.50 : c.capacity >= 16 ? 0.58 : 0.74;
      const seatBunnyScale = Math.max(0.34, seatBunnyBase * rScale);

      if (c.loadedSlots && c.loadedSlots.length > 0) {
        for (let sIdx = 0; sIdx < maxSocks; sIdx++) {
          const seatCol = c.loadedSlots[sIdx];
          if (!seatCol) continue;
          const sock = seatSockets[sIdx];
          const sx = sock.x * rScale;
          const sy = sock.y * rScale;
          const sz = sock.z * rScale;
          const bwx = rp.x + sx * cosA + sz * sinA;
          const bwy = rp.y + sy;
          const bwz = rp.z - sx * sinA + sz * cosA;
          const bPhase = this.animClock * cheerFreq + sIdx * 1.15 + c.id;
          const bob = Math.abs(Math.sin(bPhase)) * (isDeparting ? 0.065 : 0.035);
          const seatSpecies = pickRabbitSpecies(
            seatCol,
            c.id * 31 + sIdx * 17 + state.levelNumber * 7
          );
          this.bunnyBatcher.pushBunny(
            seatCol,
            bwx,
            bwy + 0.025 + bob * 0.4,
            bwz,
            -c.angle,
            seatBunnyScale,
            seatBunnyScale + bob * 0.45,
            seatBunnyScale,
            seatSpecies,
            Math.sin(bPhase) * (isDeparting ? 0.12 : 0.06),
            Math.sin(bPhase * 0.5) * 0.11,
            c.id * 0.9 + sIdx * 1.4,
            isDeparting ? 0.35 : 0.12,
            isDeparting ? 1.55 : 1.05,
            0.95,
            undefined,
            isGiantCart ? 3 : undefined
          );
        }
      } else {
        const loadedCount = Math.min(c.loaded, maxSocks);
        for (let sIdx = 0; sIdx < loadedCount; sIdx++) {
          const sock = seatSockets[sIdx];
          const sx = sock.x * rScale;
          const sy = sock.y * rScale;
          const sz = sock.z * rScale;
          const bwx = rp.x + sx * cosA + sz * sinA;
          const bwy = rp.y + sy;
          const bwz = rp.z - sx * sinA + sz * cosA;

          const seatCol: BunnyColor =
            c.cartClass === 'twin_color' &&
            c.primaryHalfCap !== undefined &&
            c.secondaryColor &&
            sIdx >= c.primaryHalfCap
              ? c.secondaryColor
              : c.color;

          const bPhase = this.animClock * cheerFreq + sIdx * 1.15 + c.id;
          const bob = Math.abs(Math.sin(bPhase)) * (isDeparting ? 0.065 : 0.035);
          const seatSpecies = pickRabbitSpecies(
            seatCol,
            c.id * 31 + sIdx * 17 + state.levelNumber * 7
          );
          this.bunnyBatcher.pushBunny(
            seatCol,
            bwx,
            bwy + 0.025 + bob * 0.4,
            bwz,
            -c.angle,
            seatBunnyScale,
            seatBunnyScale + bob * 0.45,
            seatBunnyScale,
            seatSpecies,
            Math.sin(bPhase) * (isDeparting ? 0.12 : 0.06),
            Math.sin(bPhase * 0.5) * 0.11,
            c.id * 0.9 + sIdx * 1.4,
            isDeparting ? 0.35 : 0.12,
            isDeparting ? 1.55 : 1.05,
            0.95,
            undefined,
            isGiantCart ? 3 : undefined
          );
        }
      }
    }

    // 3. Push Parabolic Boarding Bunnies Performing Acrobatic Superman Leaps into Vehicles! (O(1) cached sockets!)
    for (let fi = 0; fi < state.flyingBunnies.length; fi++) {
      const fb = state.flyingBunnies[fi];
      const renderInfo = this.cartRenderPos.get(fb.targetCartId);
      this.tmpEndPos.set(0, 0.4, BAY_ROAD_Z);
      if (renderInfo) {
        const sock = renderInfo.seatSockets[fb.seatIndex];
        if (sock) {
          const cosA = Math.cos(-renderInfo.cart.angle);
          const sinA = Math.sin(-renderInfo.cart.angle);
          const sx = sock.x * renderInfo.scale;
          const sy = sock.y * renderInfo.scale;
          const sz = sock.z * renderInfo.scale;
          this.tmpEndPos.set(
            renderInfo.x + sx * cosA + sz * sinA,
            renderInfo.y + sy,
            renderInfo.z - sx * sinA + sz * cosA
          );
        }
      }

      const p = Math.min(1, fb.progress);
      const invP = 1 - p;
      const gateMidX = Math.max(-0.72, Math.min(0.72, fb.startX * 0.52));
      const gateMidZ = -7.30;
      const curX =
        invP * invP * fb.startX + 2 * invP * p * gateMidX + p * p * this.tmpEndPos.x;
      const curZ =
        invP * invP * fb.startZ + 2 * invP * p * gateMidZ + p * p * this.tmpEndPos.z;
      const arcHeight = fb.isGiant ? 2.48 : 1.75;
      const arcY =
        THREE.MathUtils.lerp(0.22, this.tmpEndPos.y, p) + Math.sin(p * Math.PI) * arcHeight;
      const dX = 2 * invP * (gateMidX - fb.startX) + 2 * p * (this.tmpEndPos.x - gateMidX);
      const dZ = 2 * invP * (gateMidZ - fb.startZ) + 2 * p * (this.tmpEndPos.z - gateMidZ);
      const jumpYaw = -Math.atan2(dZ, dX);
      const leapPitch = (0.5 - p) * 0.85;
      const leapRoll = Math.sin(p * Math.PI * 2) * 0.14;
      const flySpecies = pickRabbitSpecies(fb.color, fb.id * 37 + state.levelNumber * 13);
      const flyScale = fb.isGiant
        ? Math.max(1.22, corralBunnyScale * 1.92)
        : Math.max(0.52, corralBunnyScale * 0.96);

      this.bunnyBatcher.pushBunny(
        fb.color,
        curX,
        arcY,
        curZ,
        jumpYaw,
        flyScale * 0.94,
        flyScale * (fb.isGiant ? 1.18 : 1.24),
        flyScale * 0.94,
        flySpecies,
        leapPitch,
        leapRoll,
        fb.id * 1.1,
        1.45,
        1.65,
        0.2,
        undefined,
        fb.isGiant ? 3 : undefined
      );
    }

    this.bunnyBatcher.endFrame();

    // 4. Update Pooled Instanced Particles (skipped completely in Focus Mode!)
    if (!this.highContrastMode) {
      let activePartCount = 0;
      for (let i = 0; i < MAX_POOLED_PARTICLES; i++) {
        const slot = this.particleSlots[i];
        if (!slot.active) continue;
        slot.life -= dt;
        if (slot.life <= 0) {
          slot.active = false;
          this.tmpPartScale.setScalar(0);
          this.tmpPartMat.makeScale(0, 0, 0);
          this.particleInst.setMatrixAt(i, this.tmpPartMat);
          continue;
        }
        slot.vy -= slot.gravity * dt;
        slot.x += slot.vx * dt;
        slot.y += slot.vy * dt;
        slot.z += slot.vz * dt;
        slot.scale = Math.max(0.05, slot.scale + slot.growSpeed * dt);

        const fade = Math.min(1, (slot.life / slot.maxLife) * 1.4);
        const s = slot.scale * fade;
        this.tmpPartPos.set(slot.x, slot.y, slot.z);
        this.tmpPartScale.set(s, s * slot.stretchY, s);
        if (slot.tiltZ !== 0) {
          this.tmpPartEuler.set(0, 0, slot.tiltZ);
          this.tmpPartQuat.setFromEuler(this.tmpPartEuler);
        } else {
          this.tmpPartQuat.identity();
        }
        this.tmpPartMat.compose(this.tmpPartPos, this.tmpPartQuat, this.tmpPartScale);
        this.particleInst.setMatrixAt(i, this.tmpPartMat);
        activePartCount = i + 1;
      }
      this.particleInst.count = activePartCount;
      if (activePartCount > 0) {
        this.particleInst.instanceMatrix.clearUpdateRanges();
        this.particleInst.instanceMatrix.addUpdateRange(0, activePartCount * 16);
        this.particleInst.instanceMatrix.needsUpdate = true;
        if (this.particleColorDirty && this.particleInst.instanceColor) {
          this.particleInst.instanceColor.clearUpdateRanges();
          this.particleInst.instanceColor.addUpdateRange(0, activePartCount * 3);
          this.particleInst.instanceColor.needsUpdate = true;
          this.particleShapes.needsUpdate = true;
          this.particleColorDirty = false;
        }
      }
    }

    // 5. Static World Shadow Map stays baked once per level/season (moving vehicles use silky 60-FPS dual-layer ground shadows!)
    // 6. Render via Ultra Hardware-MSAA HDR Pipeline (RenderPass -> Neutral OutputPass -> RCAS) or Direct MSAA!
    this.renderer.info.reset();
    if (this.isRtxActive() && this.rtxComposer) {
      this.rtxComposer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.syncProjectedOverlayBadges(state);
    const t1 = performance.now();
    const jsSubmitMs = t1 - frameStartMs;
    const wallDeltaMs = this.lastFramePerfNow > 0 ? t1 - this.lastFramePerfNow : 16.67;
    this.lastFramePerfNow = t1;

    this.frameDtRing[this.ringWriteIdx] = wallDeltaMs;
    this.frameJsRing[this.ringWriteIdx] = jsSubmitMs;
    this.ringWriteIdx = (this.ringWriteIdx + 1) % this.frameDtRing.length;
    if (this.ringFilled < this.frameDtRing.length) this.ringFilled++;

    this.frameAccumSec += dt;
    this.frameCountWindow += 1;
    if (this.frameAccumSec >= 1.0) {
      const avgFps = Math.round(this.frameCountWindow / this.frameAccumSec);
      const avgFrameMs = (this.frameAccumSec / this.frameCountWindow) * 1000;

      // Compute p95, maxMs, spikesOver28ms & jsMaxMs across the rolling 5s window (zero allocations!)
      const n = this.ringFilled;
      let maxMs = 0;
      let jsMaxMs = 0;
      let spikes28 = 0;
      for (let i = 0; i < n; i++) {
        const d = this.frameDtRing[i];
        this.frameSortScratch[i] = d;
        if (d > maxMs) maxMs = d;
        if (d > 28.0) spikes28++;
        if (this.frameJsRing[i] > jsMaxMs) jsMaxMs = this.frameJsRing[i];
      }
      const view = this.frameSortScratch.subarray(0, n);
      view.sort();
      const p95Ms = n > 0 ? view[Math.min(n - 1, Math.floor(n * 0.95))] : avgFrameMs;

      this.diagnostics.fps = avgFps;
      this.diagnostics.frameTimeMs = Number(avgFrameMs.toFixed(1));
      this.diagnostics.p95Ms = Number(p95Ms.toFixed(1));
      this.diagnostics.maxMs = Number(maxMs.toFixed(1));
      this.diagnostics.spikesOver28ms = spikes28;
      this.diagnostics.jsMaxMs = Number(jsMaxMs.toFixed(1));
      this.diagnostics.drawCalls = this.renderer.info.render.calls;
      this.diagnostics.triangles = this.renderer.info.render.triangles;
      this.diagnostics.dpr = this.currentDpr;

      // Smooth Adaptive Dynamic Resolution Guard (protects real 2x/3x phones & 4K monitors against sustained GPU lag!)
      const nativeDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const ultraComposer = this.isRtxActive() ? this.rtxComposer : null;
      // Ultra gives up edge samples before it gives up sharpness
      if (ultraComposer && avgFrameMs > 19 && this.frameCountWindow >= 8) {
        if (++this.ultraSlowStreak === 3) ultraComposer.relaxEdges();
      } else {
        this.ultraSlowStreak = 0;
      }
      if ((nativeDpr > 1.05 || this.maxTargetDpr > 1.05 || ultraComposer) && this.frameCountWindow >= 8) {
        const dprFloor = this.graphicsQuality === 'high' ? 0.90 : 0.80;
        if (avgFrameMs > 26.5 && this.currentDpr > dprFloor + 0.02) {
          this.slowFrameStreak++;
          this.fastFrameStreak = 0;
          if (this.slowFrameStreak >= 2) {
            this.slowFrameStreak = 0;
            this.currentDpr = Math.max(dprFloor, Number((this.currentDpr - 0.15).toFixed(2)));
            this.renderer.setPixelRatio(this.currentDpr);
            if (this.rtxComposer && this.isRtxActive()) {
              this.rtxComposer.setSize(this.viewportW, this.viewportH, this.currentDpr);
            }
          }
        } else if (avgFrameMs < 15.5 && this.currentDpr < this.maxTargetDpr - 0.02) {
          this.fastFrameStreak++;
          this.slowFrameStreak = 0;
          if (this.fastFrameStreak >= 3) {
            this.fastFrameStreak = 0;
            this.currentDpr = Math.min(this.maxTargetDpr, Number((this.currentDpr + 0.10).toFixed(2)));
            this.renderer.setPixelRatio(this.currentDpr);
            if (this.rtxComposer && this.isRtxActive()) {
              this.rtxComposer.setSize(this.viewportW, this.viewportH, this.currentDpr);
            }
          }
        } else {
          this.slowFrameStreak = 0;
          this.fastFrameStreak = 0;
        }
      }

      if (this.showFpsHud && this.fpsBadgeEl) {
        this.fpsBadgeEl.textContent = `${this.diagnostics.fps} FPS · avg ${this.diagnostics.frameTimeMs}ms · max ${this.diagnostics.maxMs}ms · js ${this.diagnostics.jsMaxMs}ms · ${this.diagnostics.drawCalls}dc`;
      }

      // Emit #root[data-perf] ONLY when `?perf=1` is active (zero DOM mutation during normal play!)
      if (this.perfDebugMode && typeof document !== 'undefined') {
        const rootEl = document.getElementById('root');
        if (rootEl) {
          rootEl.setAttribute(
            'data-perf',
            `fps:${this.diagnostics.fps}|avg:${this.diagnostics.frameTimeMs}|p95:${this.diagnostics.p95Ms}|max:${this.diagnostics.maxMs}|sp28:${this.diagnostics.spikesOver28ms}|jsMax:${this.diagnostics.jsMaxMs}|dc:${this.diagnostics.drawCalls}|tris:${this.diagnostics.triangles}|dpr:${this.diagnostics.dpr}`
          );
        }
      }

      this.frameAccumSec = 0;
      this.frameCountWindow = 0;
    }
  }

  /**
   * Updates the pre-allocated zero-React 3D-projected HTML badge pools:
   * - Docked/Arriving Bay Seat Counters (`2/4`, `5/10`, etc. with matching breed color swatch!)
   * - Emergency Priority Vehicle Countdown Badges (`🚨 7` directly over siren roofs!)
   */
  private syncProjectedOverlayBadges(state: LevelSimulationState): void {
    if (!this.overlayLayerEl) return;
    // Use cached viewport dimensions from handleResize/ResizeObserver -> ZERO forced layout reflow inside rAF!
    const w = this.viewportW;
    const h = this.viewportH;
    const showBadges = !this.menuShowcaseMode && state.phase !== 'won' && w > 0 && h > 0;

    let bayUsed = 0;
    let emergUsed = 0;

    if (showBadges) {
      const pushBayBadge = (c: LevelSimulationState['carts'][number] | null) => {
        if (!c || bayUsed >= this.bayBadgePool.length) return;
        if (c.state !== 'docked') return;
        const rp = this.cartRenderPos.get(c.id);
        const wx = rp ? rp.x : c.x;
        const wz = rp ? rp.z : c.z;
        // Anchor neatly on the front-lower bay apron so adjacent bay badges never collide or obscure hopping bunnies!
        this.tmpProjVec.set(wx + 0.14, 0.28, wz + 1.04);
        this.tmpProjVec.project(this.camera);
        if (this.tmpProjVec.z > 1) return;

        const px = Math.round((this.tmpProjVec.x * 0.5 + 0.5) * w);
        const py = Math.round((-this.tmpProjVec.y * 0.5 + 0.5) * h);
        const slot = this.bayBadgePool[bayUsed++];
        const text = `${c.loaded}/${c.capacity}`;
        const col1 =
          c.cartClass === 'rainbow'
            ? 'conic-gradient(#FF7D9B,#FFE05C,#6BE2A2,#66BEFF,#BC96FF,#FF7D9B)'
            : BUNNY_BREEDS[c.color].hex;
        const col2 =
          c.cartClass === 'twin_color' && c.secondaryColor
            ? BUNNY_BREEDS[c.secondaryColor].hex
            : '';

        if (!slot.visible) {
          slot.el.style.display = 'inline-flex';
          slot.visible = true;
        }
        if (slot.lastText !== text) {
          slot.txtEl.textContent = text;
          slot.el.style.background = c.loaded >= c.capacity ? '#DFFAE9' : '#FFFDF8';
          slot.lastText = text;
        }
        if (slot.lastColor !== col1) {
          slot.dotEl.style.background = col1;
          slot.lastColor = col1;
        }
        if (slot.lastColor2 !== col2) {
          if (col2) {
            slot.dot2El.style.display = 'inline-block';
            slot.dot2El.style.background = col2;
          } else {
            slot.dot2El.style.display = 'none';
          }
          slot.lastColor2 = col2;
        }
        if (Math.abs(px - slot.lastX) >= 1 || Math.abs(py - slot.lastY) >= 1) {
          slot.el.style.transform = `translate3d(${px}px, ${py}px, 0) translate(-50%, -100%)`;
          slot.lastX = px;
          slot.lastY = py;
        }
      };

      pushBayBadge(state.vipBay);
      for (let i = 0; i < state.bays.length; i++) {
        pushBayBadge(state.bays[i]);
      }
      for (let i = 0; i < state.overflowBuffer.length; i++) {
        pushBayBadge(state.overflowBuffer[i]);
      }

      // Emergency Siren Countdown Pills directly above waiting Emergency vehicles in the lot!
      for (let i = 0; i < state.carts.length && emergUsed < this.emergencyBadgePool.length; i++) {
        const c = state.carts[i];
        if (c.state !== 'lot' || !c.isEmergency || (c.emergencyMovesLeft ?? 0) <= 0) continue;
        this.tmpProjVec.set(c.x, 1.38, c.z);
        this.tmpProjVec.project(this.camera);
        if (this.tmpProjVec.z > 1) continue;

        const px = Math.round((this.tmpProjVec.x * 0.5 + 0.5) * w);
        const py = Math.round((-this.tmpProjVec.y * 0.5 + 0.5) * h);
        const slot = this.emergencyBadgePool[emergUsed++];
        const left = c.emergencyMovesLeft ?? 0;
        const urgent = left <= 3;
        const text = `${left}`;
        if (!slot.visible) {
          slot.el.style.display = 'inline-flex';
          slot.visible = true;
        }
        if (slot.lastText !== text) {
          const numEl = slot.el.lastElementChild;
          if (numEl) numEl.textContent = text;
          else slot.el.textContent = text;
          slot.lastText = text;
        }
        if (slot.lastUrgent !== urgent) {
          slot.el.style.background = urgent ? '#D90429' : '#FF3B63';
          slot.el.style.borderColor = urgent ? '#FFE05C' : '#FFFDF8';
          slot.lastUrgent = urgent;
        }
        if (Math.abs(px - slot.lastX) >= 1 || Math.abs(py - slot.lastY) >= 1) {
          slot.el.style.transform = `translate3d(${px}px, ${py}px, 0) translate(-50%, -100%)`;
          slot.lastX = px;
          slot.lastY = py;
        }
      }
    }

    for (let i = bayUsed; i < this.bayBadgePool.length; i++) {
      const slot = this.bayBadgePool[i];
      if (slot.visible) {
        slot.el.style.display = 'none';
        slot.visible = false;
      }
    }
    for (let i = emergUsed; i < this.emergencyBadgePool.length; i++) {
      const slot = this.emergencyBadgePool[i];
      if (slot.visible) {
        slot.el.style.display = 'none';
        slot.visible = false;
      }
    }
  }
}
