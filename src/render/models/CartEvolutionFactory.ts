import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BunnyColor, CartClass, CartEntity } from '../../core/types';
import { BUNNY_BREEDS, WORLD_THEMES } from '../../themes/WorldThemeRegistry';
import {
  getRtxClearcoatCartMaterial,
  getRtxRotatorBadgeMaterial
} from '../RtxLightingPipeline';
import {
  attachCozyOutline,
  bakeVertexColorGradient,
  getCozyEmissiveVcolMaterial,
  getCozyGlassMaterial,
  getCozyToyMaterial,
  getCozyVertexColorMaterial,
  getCozyWoodCartMaterial,
  getVehicleGroundShadowMaterial,
  getVehicleOutlineMaterial
} from '../shaders/CozyToyMaterial';
import { createBunnyMesh3D, pickRabbitSpecies } from './RabbitFactory';

export interface CartVisualRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  hitProxy: THREE.Mesh;
  wheels: THREE.Object3D[];
  seatSockets: THREE.Vector3[];
  seatedMeshes: THREE.Group[];
  mysteryGroup: THREE.Group | null;
  iceGroup: THREE.Group | null;
  vineGroup: THREE.Group | null;
  keyMesh: THREE.Object3D | null;
  gateBar: THREE.Object3D | null;
  highlightRing: THREE.Mesh;
  lastLoadedCount: number;
  lastMystery: boolean;
  lastIce: number;
  lastVine: boolean;
  lastHasKey: boolean;
  lastColor: BunnyColor;
}

interface CachedChassisData {
  geometry: THREE.BufferGeometry;
  lampGeometry: THREE.BufferGeometry | null;
  glassGeometry: THREE.BufferGeometry | null;
  seatSockets: THREE.Vector3[];
}

const chassisCache = new Map<string, CachedChassisData>();
const singleWheelGeoCache = new Map<string, THREE.BufferGeometry>();
const axlePairGeoCache = new Map<string, THREE.BufferGeometry>();
const mysteryGeoCache = new Map<string, THREE.BufferGeometry>();
const hitBoxMat = new THREE.MeshBasicMaterial({ visible: false });
const shadowQuadGeo = new THREE.PlaneGeometry(1, 1);
shadowQuadGeo.rotateX(-Math.PI * 0.5);

function cartPartBox(
  sx: number,
  sy: number,
  sz: number,
  bevel: number,
  px: number,
  py: number,
  pz: number,
  hexTop: string | number,
  hexBot?: string | number,
  rotZ = 0,
  rotY = 0
): THREE.BufferGeometry {
  // 1-segment chamfered box (108 tris vs 588 tris at seg=2 -> 5.4x faster mobile GPU vertex throughput!)
  const g = new RoundedBoxGeometry(sx, sy, sz, 1, bevel);
  if (rotZ !== 0) g.rotateZ(rotZ);
  if (rotY !== 0) g.rotateY(rotY);
  g.translate(px, py, pz);
  return bakeVertexColorGradient(g, hexTop, hexBot, true);
}

/** Ultra-lightweight 12-triangle box for flat trim stripes, handles, louvers, glass & seat pads! */
function cartFlatBox(
  sx: number,
  sy: number,
  sz: number,
  px: number,
  py: number,
  pz: number,
  hexTop: string | number,
  hexBot?: string | number,
  rotZ = 0,
  rotY = 0
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  if (rotZ !== 0) g.rotateZ(rotZ);
  if (rotY !== 0) g.rotateY(rotY);
  g.translate(px, py, pz);
  return bakeVertexColorGradient(g, hexTop, hexBot, true);
}

/**
 * Analytical Cabin Interior & Under-Carriage Contact Ambient Occlusion Pass
 * so sculpted hoods, tufted seats, dashboards, and wheel arches pop with tactile miniature depth!
 */
function applyCartCavityOcclusion(
  geo: THREE.BufferGeometry,
  L: number,
  W: number
): void {
  const pos = geo.attributes.position;
  const col = geo.attributes.color;
  if (!pos || !col) return;

  const halfInnerX = L * 0.42;
  const halfInnerZ = W * 0.40;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    let ao = 1.0;
    if (y < 0.22) {
      const t = 1 - Math.max(0, y) / 0.22;
      ao *= 1 - 0.14 * t * t;
    }
    if (y > 0.22 && y < 0.52 && Math.abs(x) <= halfInnerX && Math.abs(z) <= halfInnerZ) {
      const dx = Math.max(0, 1 - (halfInnerX - Math.abs(x)) / 0.14);
      const dz = Math.max(0, 1 - (halfInnerZ - Math.abs(z)) / 0.14);
      const floorCrease = Math.max(0, 1 - Math.abs(y - 0.28) / 0.12);
      const cavity = Math.max(dx, dz) * floorCrease;
      ao *= 1 - cavity * 0.12;
    }

    if (ao < 0.999) {
      col.setXYZ(
        i,
        col.getX(i) * (0.45 + 0.55 * ao),
        col.getY(i) * (0.40 + 0.60 * ao),
        col.getZ(i) * (0.38 + 0.62 * ao)
      );
    }
  }
}

/**
 * Sculpted Hopstop Chibi Toy Car Tire (16-Seg Beveled Rubber + Recessed Dish + 5-Spoke Alloy Rim + Hubcap!):
 * Crisp silhouette at ultra-close zoom while keeping shared GPU instancing zero-overhead!
 */
function getSingleWheelGeometry(wheelStyle: string, scale = 1.0): THREE.BufferGeometry {
  const key = `chibi_hd_${wheelStyle}_${scale.toFixed(2)}`;
  const hit = singleWheelGeoCache.get(key);
  if (hit) return hit;

  const radius = 0.22 * scale;
  const width = 0.148 * scale;
  const hubAccent =
    wheelStyle === 'royal_gold'
      ? '#FFE066'
      : wheelStyle === 'cookie'
        ? '#FF9EB6'
        : wheelStyle === 'hibiscus'
          ? '#FF8FA9'
          : wheelStyle === 'star_hover'
            ? '#8CE8FF'
            : '#FFE6B0';

  const parts: THREE.BufferGeometry[] = [];
  // 12-segment sculpted dark-cocoa rubber tread core (smooth silhouette at 30% fewer triangles!)
  const tireCore = new THREE.CylinderGeometry(radius, radius, width * 0.72, 12);
  tireCore.rotateX(Math.PI * 0.5);
  parts.push(bakeVertexColorGradient(tireCore, '#4D382D', '#2F2018', true));

  // Beveled rounded rubber tire sidewalls on both faces (gives soft inflated toy-rubber profile!)
  [-1, 1].forEach(side => {
    const bevel = new THREE.CylinderGeometry(
      side > 0 ? radius * 0.88 : radius,
      side > 0 ? radius : radius * 0.88,
      width * 0.18,
      12
    );
    bevel.rotateX(Math.PI * 0.5);
    bevel.translate(0, 0, side * width * 0.45);
    parts.push(bakeVertexColorGradient(bevel, '#594235', '#36251C', true));
  });

  // Recessed dark charcoal brake drum dish
  const brakeDish = new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, width * 1.06, 10);
  brakeDish.rotateX(Math.PI * 0.5);
  parts.push(bakeVertexColorGradient(brakeDish, '#3A2A22', '#261A14', true));

  // Outer sculpted cream alloy wheel lip ring on both faces
  [-1, 1].forEach(side => {
    const rimRing = new THREE.TorusGeometry(radius * 0.58, radius * 0.08, 6, 12);
    rimRing.translate(0, 0, side * width * 0.53);
    parts.push(bakeVertexColorGradient(rimRing, '#FFFDF8', '#E5D5B8', true));
  });

  // 5-Spoke Sculpted Alloy Star Spokes + Red Brake Caliper Accent + Lug Nuts spanning both faces!
  const caliper = new THREE.BoxGeometry(radius * 0.24, radius * 0.34, width * 0.96);
  caliper.translate(-radius * 0.30, radius * 0.14, 0);
  parts.push(bakeVertexColorGradient(caliper, '#E84A5F', '#A8263A', true));

  for (let s = 0; s < 5; s++) {
    const ang = (s / 5) * Math.PI * 2;
    const spoke = new THREE.BoxGeometry(radius * 0.54, radius * 0.13, width * 1.14);
    spoke.translate(radius * 0.27, 0, 0);
    spoke.rotateZ(ang);
    parts.push(bakeVertexColorGradient(spoke, '#FFFDF8', hubAccent, true));
  }

  // Domed center alloy lug hubcap
  const cap = new THREE.CylinderGeometry(radius * 0.23, radius * 0.26, width * 1.24, 10);
  cap.rotateX(Math.PI * 0.5);
  parts.push(bakeVertexColorGradient(cap, '#FFFDF8', hubAccent, true));

  const merged = mergeGeometries(parts, false);
  merged.computeBoundingSphere();
  singleWheelGeoCache.set(key, merged);
  return merged;
}

function getAxleWheelPairGeometry(wheelStyle: string, halfSpanZ: number): THREE.BufferGeometry {
  const key = `chibi_${wheelStyle}_${halfSpanZ.toFixed(3)}`;
  const hit = axlePairGeoCache.get(key);
  if (hit) return hit;

  const base = getSingleWheelGeometry(wheelStyle, 1.0);
  const left = base.clone().translate(0, 0, -halfSpanZ);
  const right = base.clone().translate(0, 0, halfSpanZ);

  const merged = mergeGeometries([left, right], false);
  merged.computeBoundingSphere();
  axlePairGeoCache.set(key, merged);
  return merged;
}

/**
 * Clean Hopstop Brand-Kit Directional Arrow Pill Badge:
 * Milk-Cream outer rim (`#FFFDF8`) + Cocoa Ink inner disc (`#5C3B28`) + Crisp Milk-Cream Arrow!
 */
function appendRefinedArrowCrest(
  parts: THREE.BufferGeometry[],
  cx: number,
  cy: number,
  cz: number,
  scale: number
): void {
  const rim = new THREE.CylinderGeometry(0.30 * scale, 0.31 * scale, 0.038, 24);
  rim.scale(1.18, 1, 0.92);
  rim.translate(cx, cy - 0.005, cz);
  parts.push(bakeVertexColorGradient(rim, '#FFFDF8', '#EFE4CE', true));

  const plate = new THREE.CylinderGeometry(0.255 * scale, 0.265 * scale, 0.044, 24);
  plate.scale(1.18, 1, 0.92);
  plate.translate(cx, cy + 0.002, cz);
  parts.push(bakeVertexColorGradient(plate, '#5C3B28', '#462B1C', true));

  // Crisp pure Milk-Cream directional arrow pointing cleanly +X!
  parts.push(
    cartFlatBox(
      0.27 * scale,
      0.056,
      0.125 * scale,
      cx - 0.08 * scale,
      cy + 0.026,
      cz,
      '#FFFDF8',
      '#F7EFE0'
    )
  );
  const head = new THREE.ConeGeometry(0.195 * scale, 0.27 * scale, 3);
  head.rotateZ(-Math.PI * 0.5);
  head.scale(1, 0.30, 1.16);
  head.translate(cx + 0.13 * scale, cy + 0.026, cz);
  parts.push(bakeVertexColorGradient(head, '#FFFDF8', '#F7EFE0', true));
}

function getAxlePositionsX(cartClass: CartClass, capacity: number, L: number): number[] {
  if (cartClass === 'mega_train') {
    return [-L * 0.40, -L * 0.14, L * 0.13, L * 0.37]; // 4 axles (8 heavy parade-train wheels!)
  }
  if (cartClass === 'mega_coach') {
    return [-L * 0.37, -L * 0.14, L * 0.34]; // 3 axles (twin-rear touring liner!)
  }
  if (cartClass === 'articulated_bus') {
    return [-L * 0.37, -L * 0.04, L * 0.35]; // 3 axles (front + center bellows + rear!)
  }
  if (cartClass === 'giant_carrier') {
    return [-L * 0.36, -L * 0.12, L * 0.34]; // 3 heavy royal flatbed axles (6 chunky gold wheels!)
  }
  if (capacity <= 2) return [-L * 0.25, L * 0.25];
  if (capacity >= 10) return [-L * 0.33, L * 0.33];
  return [-L * 0.30, L * 0.30];
}

function getOrBuildMergedChassis(
  cartClass: CartClass,
  color: BunnyColor,
  secondaryColor: BunnyColor | undefined,
  capacity: number,
  primaryHalfCap: number | undefined,
  L: number,
  W: number,
  starLevel: 1 | 2 | 3,
  ornamentKind: string
): CachedChassisData {
  const secKey = cartClass === 'twin_color' && secondaryColor ? secondaryColor : 'none';
  const cacheKey = `hopstop_chibi_lifelike_v9_${cartClass}_${color}_${secKey}_${capacity}_${starLevel}_${ornamentKind}`;
  const cached = chassisCache.get(cacheKey);
  if (cached) return cached;

  const breed = BUNNY_BREEDS[color];
  const secBreed = secondaryColor ? BUNNY_BREEDS[secondaryColor] : breed;
  const isTwin = cartClass === 'twin_color' && Boolean(secondaryColor);
  const isRainbow = cartClass === 'rainbow';
  const isPickup = cartClass === 'pickup';
  const isGiantCarrier = cartClass === 'giant_carrier';
  const isConvertible = cartClass === 'convertible';
  const isDoubleDecker = cartClass === 'double_decker';
  const isArticulated = cartClass === 'articulated_bus';
  const isMegaCoach = cartClass === 'mega_coach';
  const isMegaTrain = cartClass === 'mega_train';
  const isTwoStory = isDoubleDecker || isMegaCoach || isMegaTrain;
  const isMicro = capacity <= 2 && !isGiantCarrier;
  const isMini = capacity === 4 && !isPickup;

  const floorY = 0.22;
  const bodyH = isConvertible ? 0.38 : isMicro ? 0.42 : isMegaTrain || isMegaCoach ? 0.48 : 0.45;
  const beltY = floorY + bodyH;
  const cabinH = isTwoStory ? 0.48 : isConvertible ? 0.28 : isMicro ? 0.34 : 0.38;
  const roofY = beltY + cabinH;

  const creamTop = '#FFFDF8';
  const creamBot = '#EFE2CB';
  const cocoaTop = '#5C3B28';
  const cocoaBot = '#42281A';
  const glassTop = '#EFFAFF';
  const glassBot = '#C0E9FF';
  const glassShine = '#FFFFFF';
  const bodyTop = isRainbow ? '#FFF8EC' : breed.lightHex;
  const bodyBot = isRainbow ? '#FFE0EC' : breed.hex;
  const rearTop = isTwin ? secBreed.lightHex : bodyTop;
  const rearBot = isTwin ? secBreed.hex : bodyBot;

  const parts: THREE.BufferGeometry[] = [];
  const lampParts: THREE.BufferGeometry[] = [];
  const glassParts: THREE.BufferGeometry[] = [];
  const xAxles = getAxlePositionsX(cartClass, capacity, L);

  // =========================================================================
  // 1. PLUMP ROUNDED CHIBI LOWER CAR BODY (HOPSTOP BRAND KIT PANEL 08!)
  // =========================================================================
  // Recessed cozy milk-cream interior floor & crisp cocoa bottom pan
  parts.push(cartFlatBox(L * 0.88, 0.06, W * 0.86, 0, floorY - 0.02, 0, cocoaTop, cocoaBot));
  parts.push(cartFlatBox(L * 0.80, 0.055, W * 0.78, -L * 0.04, floorY + 0.02, 0, isPickup ? '#D9A773' : creamTop, isPickup ? '#9E6E3E' : creamBot));

  // Chunky Rounded Side Doors & Flared Fender Panels (85%+ pure pastel paint!)
  const wallThick = 0.14;
  const sideLen = isMini ? L * 0.84 : isMegaTrain ? L * 0.82 : L * 0.88;
  const sideCenterX = isMini ? -L * 0.04 : isMegaTrain ? -L * 0.07 : -L * 0.02;

  [-1, 1].forEach(side => {
    const zSide = side * (W * 0.5 - wallThick * 0.48);
    if (isTwin) {
      parts.push(
        cartPartBox(sideLen * 0.50, bodyH, wallThick + 0.04, 0.045, sideCenterX + sideLen * 0.25, floorY + bodyH * 0.5, zSide, bodyTop, bodyBot)
      );
      parts.push(
        cartPartBox(sideLen * 0.50, bodyH, wallThick + 0.04, 0.045, sideCenterX - sideLen * 0.25, floorY + bodyH * 0.5, zSide, rearTop, rearBot)
      );
    } else {
      parts.push(
        cartPartBox(sideLen, bodyH, wallThick + 0.04, 0.045, sideCenterX, floorY + bodyH * 0.5, zSide, bodyTop, bodyBot)
      );
    }
    // Chrome waist trim belt molding + lower cream rocker sill + recessed vertical door shut-line + sculpted door handle!
    parts.push(
      cartFlatBox(sideLen * 0.86, 0.028, 0.026, sideCenterX, beltY - 0.035, side * (W * 0.5 + 0.012), '#FFFFFF', '#DFD2BC')
    );
    parts.push(
      cartFlatBox(sideLen * 0.62, 0.052, 0.036, sideCenterX, floorY + 0.09, side * (W * 0.5 + 0.015), creamTop, creamBot)
    );
    parts.push(
      cartFlatBox(0.018, bodyH * 0.74, 0.024, sideCenterX - sideLen * 0.04, floorY + bodyH * 0.50, side * (W * 0.5 + 0.008), cocoaTop, cocoaBot)
    );
    parts.push(
      cartPartBox(0.14, 0.038, 0.044, 0.012, sideCenterX + sideLen * 0.04, beltY - 0.10, side * (W * 0.5 + 0.02), '#FFFFFF', creamBot)
    );
    // Dark recessed wheel-well liner + rounded wheel-arch fender eyebrow flares cleanly framing each axle wheel!
    xAxles.forEach(ax => {
      const liner = new THREE.CylinderGeometry(0.24, 0.24, 0.08, 10, 1, false, 0, Math.PI);
      liner.rotateX(Math.PI * 0.5);
      liner.rotateZ(Math.PI * 0.5);
      liner.translate(ax, 0.22, side * (W * 0.45));
      parts.push(bakeVertexColorGradient(liner, '#2D201A', '#1B120E', true));

      const arch = new THREE.TorusGeometry(0.248, 0.038, 6, 12, Math.PI);
      arch.translate(ax, 0.22, side * (W * 0.508));
      parts.push(bakeVertexColorGradient(arch, ax < 0 ? rearTop : bodyTop, ax < 0 ? rearBot : bodyBot, true));
    });
  });

  // =========================================================================
  // 2. SCULPTED CHIBI FRONT HOOD, 16-SEG ROUND HEADLIGHTS, SMILE GRILLE & BUMPERS!
  // =========================================================================
  const hoodLen = isMegaTrain
    ? 0.94
    : isMini
      ? L * 0.34
      : isPickup
        ? L * 0.28
        : isMicro
          ? L * 0.32
          : Math.min(0.68, L * 0.24);
  const hoodH = bodyH * 0.94;
  const hoodCenterX = L * 0.5 - hoodLen * 0.52;

  // Plump Rounded Pastel Bonnet Hood (`+X` nose) — or Iconic Vintage Express Locomotive Nose on 40-seat Mega Train!
  if (isMegaTrain) {
    // Cylindrical painted locomotive boiler barrel + twin gleaming brass bands + angled cowcatcher plow + stubby brass smokestack!
    const boiler = new THREE.CylinderGeometry(W * 0.34, W * 0.36, hoodLen * 0.96, 14);
    boiler.rotateZ(Math.PI * 0.5);
    boiler.translate(hoodCenterX - 0.02, floorY + bodyH * 0.66, 0);
    parts.push(bakeVertexColorGradient(boiler, bodyTop, bodyBot, true));

    // Rounded cream-and-gold boiler nose cap + glowing central golden brass locomotive headlamp!
    const noseCap = new THREE.CylinderGeometry(W * 0.29, W * 0.33, 0.14, 14);
    noseCap.rotateZ(Math.PI * 0.5);
    noseCap.translate(L * 0.5 - 0.04, floorY + bodyH * 0.66, 0);
    parts.push(bakeVertexColorGradient(noseCap, '#4A3428', '#2B1D16', true));

    const mainLamp = new THREE.SphereGeometry(0.13, 10, 8);
    mainLamp.scale(0.65, 1, 1);
    mainLamp.translate(L * 0.5 + 0.05, floorY + bodyH * 0.72, 0);
    lampParts.push(bakeVertexColorGradient(mainLamp, '#FFFEE8', '#FFD84D', false));

    // Twin gleaming brass boiler straps
    [-0.18, 0.16].forEach(bx => {
      const band = new THREE.TorusGeometry(W * 0.355, 0.026, 6, 14);
      band.rotateY(Math.PI * 0.5);
      band.translate(hoodCenterX + bx, floorY + bodyH * 0.66, 0);
      parts.push(bakeVertexColorGradient(band, '#FFF2A6', '#D4921A', true));
    });

    // Cute stubby vintage smokestack + brass bell atop boiler!
    const stack = new THREE.CylinderGeometry(0.14, 0.095, 0.34, 10);
    stack.translate(hoodCenterX + 0.16, floorY + bodyH * 1.15, 0);
    parts.push(bakeVertexColorGradient(stack, '#5C3B28', '#2E1C13', true));
    const stackRim = new THREE.TorusGeometry(0.14, 0.028, 6, 10);
    stackRim.rotateX(Math.PI * 0.5);
    stackRim.translate(hoodCenterX + 0.16, floorY + bodyH * 1.32, 0);
    parts.push(bakeVertexColorGradient(stackRim, '#FFE066', '#CC8816', true));

    const bell = new THREE.ConeGeometry(0.085, 0.12, 8);
    bell.translate(hoodCenterX - 0.18, floorY + bodyH * 1.10, 0);
    parts.push(bakeVertexColorGradient(bell, '#FFF2A6', '#D4921A', true));

    // Iconic angled red-and-gold cowcatcher plow guarding the front bumper!
    const plow = new THREE.ConeGeometry(W * 0.52, 0.34, 4);
    plow.rotateY(Math.PI * 0.25);
    plow.rotateZ(-Math.PI * 0.5);
    plow.scale(1.0, 0.58, 1.0);
    plow.translate(L * 0.5 + 0.16, floorY + 0.08, 0);
    parts.push(bakeVertexColorGradient(plow, '#FF758F', '#C92A4A', true));
  } else {
    parts.push(
      cartPartBox(hoodLen, hoodH, W * 0.96, 0.11, hoodCenterX, floorY + hoodH * 0.5, 0, bodyTop, bodyBot)
    );
  }
  // Subtle Milk-Cream Twin Bonnet Accent Stripes for extra storybook polish
  if (!isTwoStory) {
    [-W * 0.22, W * 0.22].forEach(sz => {
      parts.push(
        cartFlatBox(hoodLen * 0.72, 0.025, 0.055, hoodCenterX + 0.02, floorY + hoodH + 0.005, sz, creamTop, creamBot)
      );
    });
  }

  // Sculpted Rounded Milk-Cream Front & Rear Bumpers + Vertical Chrome Bumper Over-Riders!
  parts.push(
    cartPartBox(0.12, 0.115, W * 0.99, 0.035, L * 0.5 + 0.03, floorY + 0.08, 0, creamTop, creamBot)
  );
  parts.push(
    cartPartBox(0.12, 0.115, W * 0.99, 0.035, -L * 0.5 - 0.03, floorY + 0.08, 0, creamTop, creamBot)
  );
  [-W * 0.26, W * 0.26].forEach(bz => {
    parts.push(cartFlatBox(0.055, 0.15, 0.055, L * 0.5 + 0.08, floorY + 0.09, bz, '#FFFFFF', '#E2D4BC'));
    parts.push(cartFlatBox(0.055, 0.15, 0.055, -L * 0.5 - 0.08, floorY + 0.09, bz, '#FFFFFF', '#E2D4BC'));
  });

  // Cute Chibi Front Pill Radiator Grille with 3 sculpted horizontal louvers & mini golden hood emblem!
  const noseX = L * 0.5 + 0.008;
  parts.push(
    cartPartBox(0.06, 0.155, W * 0.38, 0.02, noseX, floorY + 0.22, 0, creamTop, creamBot)
  );
  [-0.042, 0.0, 0.042].forEach(gy => {
    parts.push(
      cartFlatBox(0.042, 0.018, W * 0.29, noseX + 0.022, floorY + 0.22 + gy, 0, cocoaTop, cocoaBot)
    );
  });
  const hoodEmblem = new THREE.CylinderGeometry(0.036, 0.040, 0.026, 12);
  hoodEmblem.rotateZ(Math.PI * 0.5);
  hoodEmblem.translate(noseX + 0.02, floorY + hoodH * 0.84, 0);
  parts.push(bakeVertexColorGradient(hoodEmblem, '#FFE066', '#D49A24', true));

  // Adorable Plump 16-Seg Round Headlights (Cream Chrome-Ring Bezel + Convex Glass Dome Lens + Turn Signal!)
  [-W * 0.33, W * 0.33].forEach(lz => {
    const ly = floorY + hoodH * 0.64;
    const bezel = new THREE.CylinderGeometry(0.098, 0.104, 0.085, 16);
    bezel.rotateZ(Math.PI * 0.5);
    bezel.translate(noseX - 0.01, ly, lz);
    parts.push(bakeVertexColorGradient(bezel, '#FFFFFF', creamBot, true));

    const chromeRing = new THREE.TorusGeometry(0.086, 0.014, 7, 16);
    chromeRing.rotateY(Math.PI * 0.5);
    chromeRing.translate(noseX + 0.036, ly, lz);
    parts.push(bakeVertexColorGradient(chromeRing, '#FFFDF8', '#D8C7AB', true));

    const lens = new THREE.SphereGeometry(0.074, 12, 8);
    lens.scale(0.55, 1.0, 1.0);
    lens.translate(noseX + 0.034, ly, lz);
    lampParts.push(bakeVertexColorGradient(lens, '#FFFEE8', '#FFE478', false));

    // Tiny amber corner indicator blinker below each headlight
    const blink = new THREE.SphereGeometry(0.030, 8, 6);
    blink.scale(0.65, 1.0, 1.0);
    blink.translate(noseX + 0.026, floorY + 0.17, lz * 1.12);
    lampParts.push(bakeVertexColorGradient(blink, '#FFB732', '#E87810', false));
  });

  // Plump Rounded Rear Trunk Cowl + 16-Seg Rosy Taillights + Recessed License Plate + Chrome Exhaust Pipe!
  const rearLen = isMini ? 0.24 : 0.22;
  parts.push(
    cartFlatBox(rearLen, bodyH * 0.98, W * 0.96, -L * 0.5 + rearLen * 0.5, floorY + bodyH * 0.49, 0, rearTop, rearBot)
  );
  parts.push(
    cartFlatBox(0.042, 0.115, W * 0.29, -L * 0.5 - 0.012, floorY + 0.21, 0, creamTop, creamBot)
  );
  parts.push(
    cartFlatBox(0.048, 0.024, W * 0.18, -L * 0.5 - 0.018, floorY + 0.21, 0, cocoaTop, cocoaBot)
  );
  // Little chromed toy exhaust tailpipe tucked neatly under rear bumper
  const exhaust = new THREE.CylinderGeometry(0.032, 0.032, 0.14, 10);
  exhaust.rotateZ(Math.PI * 0.5);
  exhaust.translate(-L * 0.5 - 0.05, floorY - 0.005, -W * 0.28);
  parts.push(bakeVertexColorGradient(exhaust, '#E6E2DC', '#8C847C', true));

  [-W * 0.34, W * 0.34].forEach(tz => {
    const tailBezel = new THREE.CylinderGeometry(0.072, 0.076, 0.062, 16);
    tailBezel.rotateZ(Math.PI * 0.5);
    tailBezel.translate(-L * 0.5 - 0.005, floorY + bodyH * 0.62, tz);
    parts.push(bakeVertexColorGradient(tailBezel, creamTop, creamBot, true));

    const ruby = new THREE.SphereGeometry(0.056, 12, 8);
    ruby.scale(0.55, 1.0, 1.0);
    ruby.translate(-L * 0.5 - 0.034, floorY + bodyH * 0.62, tz);
    lampParts.push(bakeVertexColorGradient(ruby, '#FF6E8D', '#E03E62', false));
  });

  // Sculpted Round Side Mirrors with Stalk Arms on Mini-Cars & Vans!
  if (!isTwoStory) {
    [-1, 1].forEach(side => {
      const mX = hoodCenterX - hoodLen * 0.42;
      // Angled cream mirror stalk
      parts.push(
        cartFlatBox(0.036, 0.036, 0.10, mX, beltY + 0.045, side * (W * 0.51), creamTop, creamBot)
      );
      // Rounded oval mirror housing
      const mHead = new THREE.SphereGeometry(0.068, 10, 8);
      mHead.scale(0.75, 0.85, 1.15);
      mHead.translate(mX, beltY + 0.075, side * (W * 0.57));
      parts.push(bakeVertexColorGradient(mHead, bodyTop, bodyBot, true));
    });
  }

  // =========================================================================
  // 3. DISTINCT SILHOUETTE GREENHOUSE CABINS (PICKUP, CONVERTIBLE, BENDY BUS, MEGA COACH, 40-SEAT TRAIN!)
  // =========================================================================
  const cabFrontX = isMegaTrain
    ? L * 0.31
    : isGiantCarrier
      ? L * 0.30
      : isPickup
        ? L * 0.20
        : isMini
          ? L * 0.19
          : isMicro
            ? L * 0.18
            : isConvertible
              ? L * 0.24
              : L * 0.33;
  const cabRearX = isGiantCarrier ? L * 0.04 : isPickup ? -L * 0.06 : -L * 0.46;
  const cabLen = Math.max(0.54, cabFrontX - cabRearX);
  const cabMidX = (cabFrontX + cabRearX) * 0.5;
  const cabW = W * 0.88;

  // Slanted Glossy Sky-Cream Front Windshield + Diagonal Pure-White Reflection Bar!
  const wsH = cabinH * 0.94;
  const wsTilt = isConvertible ? 0.44 : isMini || isMicro || isPickup ? 0.32 : 0.16;
  const wsMidY = beltY + wsH * 0.48;
  const wsFrame = new THREE.BoxGeometry(0.085, wsH + 0.05, cabW + 0.02);
  wsFrame.rotateZ(wsTilt);
  wsFrame.translate(cabFrontX, wsMidY, 0);
  parts.push(bakeVertexColorGradient(wsFrame, bodyTop, bodyBot, true));

  const wsGlass = new THREE.BoxGeometry(0.092, wsH * 0.78, cabW * 0.82);
  wsGlass.rotateZ(wsTilt);
  wsGlass.translate(cabFrontX + 0.014, wsMidY + 0.01, 0);
  parts.push(bakeVertexColorGradient(wsGlass, glassTop, glassBot, true));

  // Crisp Storybook Twin Diagonal White Reflection Streaks + Dual Windshield Wiper Blades + Rear-View Mirror!
  [-0.14, 0.10].forEach((sz, idx) => {
    const streak = new THREE.BoxGeometry(0.03, wsH * 0.62, idx === 0 ? 0.085 : 0.042);
    streak.rotateX(0.32);
    streak.rotateZ(wsTilt);
    streak.translate(cabFrontX + 0.052, wsMidY + 0.01, sz);
    parts.push(bakeVertexColorGradient(streak, glassShine, '#E6F7FF', true));
  });
  [-cabW * 0.18, cabW * 0.16].forEach(wz => {
    const wiper = new THREE.BoxGeometry(0.025, 0.022, cabW * 0.28);
    wiper.rotateX(0.12);
    wiper.rotateZ(wsTilt);
    wiper.translate(cabFrontX + 0.072, beltY + 0.055, wz);
    parts.push(bakeVertexColorGradient(wiper, '#3D2B22', '#221712', true));
  });
  // Interior hanging rear-view mirror tucked beneath windshield visor
  parts.push(cartFlatBox(0.035, 0.055, 0.15, cabFrontX - 0.05, roofY - 0.085, 0, '#3D2B22', '#221712'));

  if (isConvertible) {
    // ICONIC STRETCH OPEN-TOP CONVERTIBLE LIMO: NO overhead roof frame, sleek swept side rails & twin 1950s rear tailfins!
    [-1, 1].forEach(side => {
      const zSide = side * (W * 0.46);
      parts.push(cartFlatBox(cabLen * 0.98, 0.055, 0.075, cabMidX, beltY + 0.035, zSide, '#FFFFFF', '#D8CCB6'));
      const fin = new THREE.BoxGeometry(L * 0.26, 0.22, 0.085);
      fin.rotateZ(-0.24);
      fin.translate(-L * 0.34, beltY + 0.11, zSide);
      parts.push(bakeVertexColorGradient(fin, bodyTop, bodyBot, true));
      parts.push(cartFlatBox(L * 0.26, 0.035, 0.095, -L * 0.34, beltY + 0.21, zSide, '#FFFDF8', '#E2D0B0', -0.24));
    });
    parts.push(cartPartBox(0.24, 0.14, cabW * 0.94, 0.04, -L * 0.42, beltY + 0.07, 0, creamTop, creamBot));
  } else {
    // Rounded Rear Window Frame & Glass Panel (`-X`)
    const rwFrame = new THREE.BoxGeometry(0.085, wsH + 0.04, cabW);
    rwFrame.rotateZ(-0.18);
    rwFrame.translate(cabRearX, wsMidY, 0);
    parts.push(bakeVertexColorGradient(rwFrame, rearTop, rearBot, true));

    const rwGlass = new THREE.BoxGeometry(0.092, wsH * 0.72, cabW * 0.78);
    rwGlass.rotateZ(-0.18);
    rwGlass.translate(cabRearX - 0.012, wsMidY + 0.01, 0);
    parts.push(bakeVertexColorGradient(rwGlass, glassTop, glassBot, true));

    // Side Cabin Window Bands + Cream-Capped Pastel Roof Ring framing the Open Panoramic Sunroof!
    const sideWinLen = Math.max(0.36, cabLen - 0.16);
    [-1, 1].forEach(side => {
      const zCab = side * (cabW * 0.5 - 0.045);
      parts.push(
        cartFlatBox(sideWinLen, cabinH * 0.56, 0.075, cabMidX, beltY + cabinH * 0.36, zCab, glassTop, glassBot)
      );
      if (isTwin) {
        parts.push(
          cartFlatBox(cabLen * 0.49, 0.095, 0.12, cabMidX + cabLen * 0.24, roofY - 0.02, zCab, bodyTop, bodyBot)
        );
        parts.push(
          cartFlatBox(cabLen * 0.49, 0.095, 0.12, cabMidX - cabLen * 0.24, roofY - 0.02, zCab, rearTop, rearBot)
        );
      } else {
        parts.push(
          cartFlatBox(cabLen * 0.98, 0.095, 0.12, cabMidX, roofY - 0.02, zCab, bodyTop, bodyBot)
        );
      }
      parts.push(
        cartFlatBox(cabLen * 0.94, 0.04, 0.075, cabMidX, roofY + 0.03, zCab, creamTop, creamBot)
      );
      // Multiple panoramic window pillars on Vans, Buses & Mega Coaches
      const pillarCount = capacity >= 24 ? 4 : capacity >= 16 ? 3 : capacity >= 6 ? 1 : 0;
      for (let pi = 0; pi < pillarCount; pi++) {
        const px = cabRearX + ((pi + 1) / (pillarCount + 1)) * cabLen;
        parts.push(
          cartFlatBox(0.085, cabinH * 0.88, 0.09, px, beltY + cabinH * 0.44, zCab, isTwin ? creamTop : bodyTop, isTwin ? creamBot : bodyBot)
        );
      }
    });

    // Front & Rear Pastel Roof Visor Bars closing the panoramic sunroof neatly!
    parts.push(
      cartFlatBox(0.16, 0.095, cabW + 0.02, cabFrontX - 0.07, roofY - 0.01, 0, bodyTop, bodyBot)
    );
    parts.push(
      cartFlatBox(0.16, 0.095, cabW + 0.02, cabRearX + 0.05, roofY - 0.01, 0, rearTop, rearBot)
    );
  }

  // GIANT BUNNY ROYAL CHARIOT TRUCK: Solid Forward Cab + Twin Upright Chrome Exhausts + Wide Gold-Railed Royal Throne Deck!
  if (isGiantCarrier) {
    const goldTop = '#FFE680';
    const goldBot = '#CC8B14';
    // Solid royal cream-gold roof cap over forward cab + mini royal crest bar
    parts.push(cartPartBox(cabLen * 0.94, 0.08, cabW * 0.96, 0.024, cabMidX, roofY + 0.02, 0, creamTop, creamBot));
    parts.push(cartFlatBox(cabLen * 0.64, 0.045, cabW * 0.62, cabMidX, roofY + 0.075, 0, goldTop, goldBot));
    // Twin upright chrome truck exhaust stacks flanking behind the forward cab
    [-1, 1].forEach(side => {
      const stack = new THREE.CylinderGeometry(0.042, 0.048, cabinH + 0.24, 10);
      stack.translate(cabRearX - 0.06, beltY + (cabinH + 0.18) * 0.5, side * (cabW * 0.48));
      parts.push(bakeVertexColorGradient(stack, '#FFFFFF', '#B8C0CC', true));
      const tip = new THREE.CylinderGeometry(0.052, 0.044, 0.06, 10);
      tip.translate(cabRearX - 0.06, beltY + cabinH + 0.24, side * (cabW * 0.48));
      parts.push(bakeVertexColorGradient(tip, goldTop, goldBot, true));
    });
    // Wide Open Royal Throne Flatbed Deck (`-L*0.47 .. cabRearX - 0.12`)
    const deckStart = -L * 0.47;
    const deckEnd = cabRearX - 0.11;
    const deckLen = Math.max(1.10, deckEnd - deckStart);
    const deckMid = (deckStart + deckEnd) * 0.5;
    // Raised golden-edged royal carpet platform
    parts.push(cartPartBox(deckLen, 0.085, W * 0.96, 0.025, deckMid, floorY + 0.14, 0, goldTop, goldBot));
    parts.push(cartFlatBox(deckLen * 0.88, 0.04, W * 0.82, deckMid, floorY + 0.185, 0, bodyTop, bodyBot));
    // Sculpted Golden Side Railings + 4 Royal Brass Finial Corner Posts!
    [-1, 1].forEach(side => {
      const rz = side * (W * 0.455);
      parts.push(cartFlatBox(deckLen * 0.94, 0.055, 0.065, deckMid, beltY + 0.10, rz, goldTop, goldBot));
      [deckStart + 0.08, deckMid, deckEnd - 0.08].forEach(px => {
        parts.push(cartFlatBox(0.068, 0.26, 0.068, px, beltY - 0.02, rz, goldTop, goldBot));
        const orb = new THREE.SphereGeometry(0.056, 8, 6);
        orb.translate(px, beltY + 0.14, rz);
        parts.push(bakeVertexColorGradient(orb, '#FFF5B8', goldBot, true));
      });
    });
    // Low curved golden tailgate rail at rear of deck
    parts.push(cartFlatBox(0.075, 0.14, W * 0.94, deckStart + 0.04, beltY + 0.04, 0, goldTop, goldBot));
  }

  // FARM PICKUP TRUCK: Solid front cab roof cap + twin chrome rollbar hoops + Open Honey-Timber Slatted Cargo Bed!
  if (isPickup) {
    parts.push(cartPartBox(cabLen * 0.92, 0.07, cabW * 0.96, 0.02, cabMidX, roofY + 0.02, 0, creamTop, creamBot));
    const rollBar = new THREE.TorusGeometry(cabW * 0.44, 0.036, 6, 12, Math.PI);
    rollBar.rotateY(Math.PI * 0.5);
    rollBar.translate(cabRearX - 0.08, beltY + 0.04, 0);
    parts.push(bakeVertexColorGradient(rollBar, '#FFFFFF', '#C6CCD6', true));
    const bedStart = -L * 0.46;
    const bedEnd = cabRearX - 0.10;
    const bedLen = Math.max(0.55, bedEnd - bedStart);
    const bedMid = (bedStart + bedEnd) * 0.5;
    [-1, 1].forEach(side => {
      const bz = side * (W * 0.45);
      [0.14, 0.28].forEach(ry => {
        parts.push(cartFlatBox(bedLen, 0.055, 0.055, bedMid, beltY + ry, bz, '#E5B076', '#A8703B'));
      });
      for (let st = 0; st < 3; st++) {
        const sx = bedStart + 0.08 + (st / 2) * (bedLen - 0.16);
        parts.push(cartFlatBox(0.065, 0.34, 0.065, sx, beltY + 0.16, bz, '#CFA068', '#8F5B2D'));
      }
    });
    parts.push(cartFlatBox(0.06, 0.16, W * 0.92, bedStart + 0.03, beltY + 0.10, 0, '#E5B076', '#A8703B'));
  }

  // ARTICULATED BENDY BUS (16) & 40-SEAT MEGA PARADE TRAIN:
  // Sleek outer-wall coach coupling trim ONLY (100% open unobstructed interior & panoramic roof — ZERO dark bar blocking the middle!)
  if (isArticulated) {
    const jointX = -0.02;
    // Flat floor turntable mat inside aisle (sits cleanly under seats, zero obstruction!)
    const turnMat = new THREE.CylinderGeometry(W * 0.44, W * 0.44, 0.028, 14);
    turnMat.translate(jointX, floorY + 0.018, 0);
    parts.push(bakeVertexColorGradient(turnMat, '#E8DAC2', '#CBB99B', true));
    // Flush sculpted cream-champagne accordion ribs strictly on the LEFT & RIGHT outer sidewalls
    [-1, 1].forEach(side => {
      const zWall = side * (W * 0.49);
      for (let rib = -1; rib <= 1; rib++) {
        const rx = jointX + rib * 0.095;
        parts.push(
          cartFlatBox(0.055, bodyH * 0.94, 0.068, rx, floorY + bodyH * 0.48, zWall, '#F4E8D4', '#CBB89E')
        );
      }
      // Sleek matching brass-accented side post bridging window beltline on outer rail only
      parts.push(
        cartFlatBox(0.14, cabinH * 0.92, 0.082, jointX, beltY + cabinH * 0.46, side * (cabW * 0.485), creamTop, '#D8C5A8')
      );
      // Slim aerodynamic roof-edge luggage rails (strictly on left/right rims, leaving panoramic sunroof wide open!)
      parts.push(
        cartFlatBox(cabLen * 0.78, 0.045, 0.06, cabMidX, roofY + 0.06, side * (cabW * 0.46), '#FFF9EC', '#D9C7AA')
      );
    });
  } else if (isMegaTrain) {
    const jointX = -0.22;
    // Low golden brass coupler plate on cabin floor + twin gleaming brass outer divider posts (100% open upper & lower decks!)
    parts.push(cartFlatBox(0.18, 0.03, W * 0.96, jointX, floorY + 0.02, 0, '#E8C56A', '#B88928'));
    [-1, 1].forEach(side => {
      const zOuter = side * (cabW * 0.475);
      // Sculpted cream-and-gold outer coach divider column (strictly on side edges, never crossing the center!)
      parts.push(
        cartFlatBox(0.11, bodyH + cabinH + 0.24, 0.088, jointX, floorY + (bodyH + cabinH + 0.24) * 0.5, zOuter, '#FFE58F', '#C98E1E')
      );
      // Cute brass globe finial perched on the outer upper-deck rail post
      const finial = new THREE.SphereGeometry(0.052, 8, 6);
      finial.translate(jointX, roofY + 0.34, zOuter);
      parts.push(bakeVertexColorGradient(finial, '#FFF5B8', '#D99416', true));
    });
  }

  // Rainbow Wildcard Pastel Candy Roof Dots!
  if (isRainbow) {
    const cols = ['#FF7D9B', '#FFE05C', '#6BE2A2', '#66BEFF', '#BC96FF'];
    cols.forEach((rc, idx) => {
      [-1, 1].forEach(side => {
        const orb = new THREE.SphereGeometry(0.075, 7, 5);
        orb.translate(cabRearX + 0.12 + idx * (cabLen * 0.19), roofY + 0.05, side * (cabW * 0.45));
        parts.push(bakeVertexColorGradient(orb, rc, '#FFFDF8', true));
      });
    });
  }

  // Two-Story Upper Observation Deck (Double-Decker 12, Mega Coach 24 & Colossal 40-Seat Mega Train!)
  if (isTwoStory) {
    parts.push(
      cartFlatBox(cabLen * 0.96, 0.08, cabW + 0.04, cabMidX, roofY + 0.04, 0, creamTop, creamBot)
    );
    [-1, 1].forEach(side => {
      parts.push(
        cartFlatBox(cabLen * 0.94, 0.25, 0.085, cabMidX, roofY + 0.18, side * (cabW * 0.46), bodyTop, bodyBot)
      );
      parts.push(
        cartFlatBox(cabLen * 0.96, 0.045, 0.098, cabMidX, roofY + 0.31, side * (cabW * 0.46), isMegaTrain ? '#FFE066' : creamTop, isMegaTrain ? '#D4921A' : creamBot)
      );
    });
    parts.push(
      cartFlatBox(0.11, 0.27, cabW, cabFrontX - 0.04, roofY + 0.18, 0, bodyTop, bodyBot)
    );
    parts.push(
      cartFlatBox(0.11, 0.27, cabW, cabRearX + 0.04, roofY + 0.18, 0, rearTop, rearBot)
    );
    if (isMegaCoach || isMegaTrain) {
      parts.push(cartFlatBox(0.08, 0.13, cabW * 0.72, cabFrontX + 0.03, roofY + 0.18, 0, '#3D281E', '#24160F'));
      lampParts.push(
        bakeVertexColorGradient(
          new THREE.BoxGeometry(0.03, 0.08, cabW * 0.62).translate(cabFrontX + 0.075, roofY + 0.18, 0),
          '#FFF5B0',
          '#FFCC33',
          false
        )
      );
    }
  }

  // =========================================================================
  // 4. INTERIOR DASHBOARD, SPEEDOMETER DIALS, 3-SPOKE STEERING WHEEL, SHIFTER & PLUSH SEATS!
  // =========================================================================
  const dashX = cabFrontX - 0.10;
  parts.push(
    cartPartBox(0.16, 0.15, cabW * 0.84, 0.03, dashX, beltY - 0.06, 0, creamTop, '#E8D5B5')
  );
  const steerZ = -cabW * 0.21;
  // Twin recessed speedometer / tachometer gauge dials in front of driver
  [-0.048, 0.048].forEach(dz => {
    const dial = new THREE.CylinderGeometry(0.036, 0.036, 0.024, 12);
    dial.rotateZ(Math.PI * 0.5);
    dial.translate(dashX - 0.078, beltY - 0.018, steerZ + dz);
    parts.push(bakeVertexColorGradient(dial, '#FFFFFF', '#D8E6F2', true));
  });
  // Center wooden gear-shifter lever + ball knob
  const shiftStick = new THREE.CylinderGeometry(0.012, 0.016, 0.15, 7);
  shiftStick.rotateZ(-0.18);
  shiftStick.translate(dashX - 0.16, floorY + 0.16, 0);
  parts.push(bakeVertexColorGradient(shiftStick, '#D8D4CC', '#8A847C', true));
  const shiftKnob = new THREE.SphereGeometry(0.028, 8, 6);
  shiftKnob.translate(dashX - 0.14, floorY + 0.24, 0);
  parts.push(bakeVertexColorGradient(shiftKnob, '#FF8FA9', '#D65A78', true));

  const steerCol = new THREE.CylinderGeometry(0.022, 0.026, 0.16, 8);
  steerCol.rotateZ(Math.PI * 0.34);
  steerCol.translate(dashX - 0.07, beltY - 0.01, steerZ);
  parts.push(bakeVertexColorGradient(steerCol, cocoaTop, cocoaBot, true));
  const steerWheel = new THREE.TorusGeometry(0.095, 0.018, 8, 18);
  steerWheel.rotateY(Math.PI * 0.5);
  steerWheel.rotateZ(-0.42);
  steerWheel.translate(dashX - 0.13, beltY + 0.03, steerZ);
  parts.push(bakeVertexColorGradient(steerWheel, '#6B432C', cocoaBot, true));
  // 3 metallic inner steering wheel spokes
  for (let sp = 0; sp < 3; sp++) {
    const a = (sp / 3) * Math.PI * 2 + 0.5;
    const spGeo = new THREE.BoxGeometry(0.016, 0.088, 0.016);
    spGeo.translate(0, 0.044, 0);
    spGeo.rotateX(a);
    spGeo.rotateZ(-0.42);
    spGeo.translate(dashX - 0.13, beltY + 0.03, steerZ);
    parts.push(bakeVertexColorGradient(spGeo, '#EFE8DC', '#B8AC9A', true));
  }
  const steerHub = new THREE.SphereGeometry(0.028, 8, 6);
  steerHub.translate(dashX - 0.13, beltY + 0.03, steerZ);
  parts.push(bakeVertexColorGradient(steerHub, '#FFE066', '#D49A24', true));

  const seatSockets: THREE.Vector3[] = [];
  const cushionY = floorY + 0.19;

  const addPlushCarSeat = (pos: THREE.Vector3, useSecondary: boolean, scaleX = 0.90, compactBench = false) => {
    const b = useSecondary ? secBreed : breed;
    if (compactBench) {
      parts.push(
        cartFlatBox(0.24 * scaleX, 0.10, 0.28, pos.x, pos.y, pos.z, creamTop, '#F2E3C6')
      );
      parts.push(
        cartFlatBox(0.075, 0.20, 0.26, pos.x - 0.09 * scaleX, pos.y + 0.11, pos.z, creamTop, b.lightHex, 0.12)
      );
      return;
    }
    parts.push(
      cartFlatBox(0.32 * scaleX, 0.12, 0.32, pos.x, pos.y, pos.z, creamTop, '#F2E3C6')
    );
    parts.push(
      cartFlatBox(0.095, 0.24, 0.30, pos.x - 0.13 * scaleX, pos.y + 0.13, pos.z, creamTop, b.lightHex, 0.14)
    );
    // Cute rounded headrest bolster pillow crowning each seat!
    parts.push(
      cartPartBox(0.075, 0.075, 0.20, 0.022, pos.x - 0.155 * scaleX, pos.y + 0.28, pos.z, '#FFFFFF', '#EDE0C6', 0.14)
    );
  };

  if (isGiantCarrier) {
    // ONE Grand Central Royal Giant Throne Seat positioned heroically on the open flatbed!
    const throneX = -L * 0.21;
    const throneY = floorY + 0.22;
    seatSockets.push(new THREE.Vector3(throneX, throneY, 0));
    // Oversized plush velvet cushion + golden ornate armrests + tall royal backrest with sculpted crown arch!
    parts.push(cartPartBox(0.74, 0.14, W * 0.64, 0.04, throneX, throneY + 0.04, 0, creamTop, '#E8D2AA'));
    parts.push(cartPartBox(0.14, 0.42, W * 0.62, 0.04, throneX - 0.34, throneY + 0.24, 0, bodyTop, bodyBot, 0.14));
    parts.push(cartFlatBox(0.16, 0.065, W * 0.66, throneX - 0.35, throneY + 0.46, 0, '#FFE680', '#CC8B14'));
    // Sculpted 3-prong golden mini crown crest topping the throne backrest
    [-0.14, 0, 0.14].forEach((cz, ci) => {
      const spk = new THREE.ConeGeometry(0.048, ci === 1 ? 0.16 : 0.11, 5);
      spk.translate(throneX - 0.35, throneY + (ci === 1 ? 0.56 : 0.53), cz);
      parts.push(bakeVertexColorGradient(spk, '#FFF3A8', '#D49014', true));
    });
    [-1, 1].forEach(side => {
      parts.push(cartPartBox(0.62, 0.12, 0.10, 0.03, throneX - 0.04, throneY + 0.16, side * (W * 0.31), '#FFE680', '#CC8B14'));
    });
  } else if (capacity === 2) {
    [-1, 1].forEach(side => {
      const pos = new THREE.Vector3(-0.10, cushionY, side * 0.21);
      seatSockets.push(pos);
      addPlushCarSeat(pos, false, 0.86);
    });
  } else if (isPickup) {
    const bedSeatX = -L * 0.28;
    const cabSeatX = cabMidX - 0.02;
    [bedSeatX, cabSeatX].forEach(sx => {
      [-1, 1].forEach(side => {
        const pos = new THREE.Vector3(sx, cushionY + (sx < 0 ? 0.04 : 0), side * (cabW * 0.23));
        seatSockets.push(pos);
        addPlushCarSeat(pos, false, 0.86);
      });
    });
  } else if (isTwoStory) {
    const seatsPerDeck = Math.ceil(capacity / 2);
    const rowsPerDeck = Math.ceil(seatsPerDeck / 2);
    const isUltraDense = capacity >= 24;
    const marginX = isMegaTrain ? 0.24 : 0.34;
    const spanX = Math.max(0.4, cabLen - marginX * 2);
    const colZ = cabW * (isMegaTrain ? 0.25 : 0.23);

    [cushionY, roofY + 0.16].forEach(deckY => {
      for (let r = 0; r < rowsPerDeck; r++) {
        const t = rowsPerDeck === 1 ? 0.5 : r / (rowsPerDeck - 1);
        const sx = cabRearX + marginX + t * spanX;
        [-1, 1].forEach(side => {
          if (seatSockets.length < capacity) {
            const pos = new THREE.Vector3(sx, deckY, side * colZ);
            seatSockets.push(pos);
            if (!isUltraDense || r % 2 === 0) {
              addPlushCarSeat(pos, false, isUltraDense ? 0.72 : 0.84, isUltraDense);
            }
          }
        });
      }
    });
  } else {
    const rows = Math.ceil(capacity / 2);
    const isDenseSingle = capacity >= 16;
    const marginX = isDenseSingle ? 0.24 : 0.30;
    for (let r = 0; r < rows; r++) {
      const t = rows === 1 ? 0.5 : r / (rows - 1);
      const sx = cabRearX + marginX + t * Math.max(0.20, cabLen - marginX * 2);
      [-1, 1].forEach(side => {
        if (seatSockets.length < capacity) {
          const idx = seatSockets.length;
          const pos = new THREE.Vector3(sx, cushionY, side * (cabW * 0.23));
          seatSockets.push(pos);
          const useSec =
            cartClass === 'twin_color' && primaryHalfCap !== undefined && idx >= primaryHalfCap;
          addPlushCarSeat(pos, useSec, rows >= 4 ? 0.76 : 0.88, isDenseSingle);
        }
      });
    }
  }

  // =========================================================================
  // 5. CRISP HOPSTOP DIRECTIONAL ARROW BADGE ON BONNET / ROOF FRONT!
  // =========================================================================
  const arrowScale = isMicro ? 0.86 : capacity >= 24 ? 1.24 : capacity >= 10 ? 1.12 : 1.00;
  const arrowX = isTwoStory ? cabFrontX - 0.12 : hoodCenterX + 0.02;
  const arrowY = isTwoStory ? roofY + 0.36 : floorY + hoodH + 0.04;
  appendRefinedArrowCrest(parts, arrowX, arrowY, 0, arrowScale);

  // =========================================================================
  // 6. VISIBLE 3D STAR EVOLUTION BODYKIT (`★2` Deluxe Sport -> `★3` Royal Crown Edition!)
  // =========================================================================
  if (starLevel >= 2) {
    const goldTop = '#FFF2A6';
    const goldBot = '#E09A1E';
    const chromeTop = '#FFFFFF';
    const chromeBot = '#B8C4D0';

    if (!isMegaTrain) {
      [-0.10, 0.10].forEach(sz => {
        parts.push(
          cartFlatBox(hoodLen * 0.82, 0.016, 0.052, hoodCenterX, floorY + hoodH + 0.014, sz, goldTop, goldBot)
        );
      });
    }

    [-1, 1].forEach(side => {
      const exPipe = new THREE.CylinderGeometry(0.028, 0.032, L * 0.52, 8);
      exPipe.rotateZ(Math.PI * 0.5);
      exPipe.translate(-L * 0.08, floorY + 0.04, side * (W * 0.50 + 0.025));
      parts.push(bakeVertexColorGradient(exPipe, chromeTop, chromeBot, true));

      const fogHousing = new THREE.CylinderGeometry(0.052, 0.056, 0.045, 10);
      fogHousing.rotateZ(Math.PI * 0.5);
      fogHousing.translate(L * 0.50 + 0.035, floorY + 0.14, side * (W * 0.28));
      parts.push(bakeVertexColorGradient(fogHousing, goldTop, goldBot, true));
      const fogLens = new THREE.SphereGeometry(0.042, 8, 6);
      fogLens.scale(0.55, 1, 1);
      fogLens.translate(L * 0.50 + 0.06, floorY + 0.14, side * (W * 0.28));
      lampParts.push(bakeVertexColorGradient(fogLens, '#FFF6A8', '#FFB82E', false));

      if (!isConvertible) {
        const railTopY = isTwoStory ? roofY + 0.36 : roofY + 0.08;
        parts.push(
          cartFlatBox(cabLen * 0.78, 0.032, 0.032, cabMidX, railTopY, side * (cabW * 0.44), goldTop, goldBot)
        );
        [-cabLen * 0.30, cabLen * 0.30].forEach(rx => {
          parts.push(
            cartFlatBox(0.032, 0.075, 0.032, cabMidX + rx, railTopY - 0.035, side * (cabW * 0.44), goldTop, goldBot)
          );
        });
      }
    });

    if (starLevel >= 3) {
      const wingY = isTwoStory ? roofY + 0.42 : isConvertible ? beltY + 0.26 : roofY + 0.14;
      const wingX = isPickup ? -L * 0.44 : cabRearX - 0.02;
      [-1, 1].forEach(side => {
        parts.push(
          cartFlatBox(0.06, 0.15, 0.045, wingX + 0.06, wingY - 0.06, side * (cabW * 0.36), goldTop, goldBot, -0.22)
        );
        parts.push(
          cartFlatBox(0.24, 0.10, 0.028, wingX, wingY + 0.02, side * (cabW * 0.49), goldTop, goldBot)
        );
      });
      parts.push(
        cartPartBox(0.20, 0.042, cabW * 0.98, 0.014, wingX, wingY + 0.02, 0, bodyTop, goldTop, 0.14)
      );

      const crX = isTwoStory ? cabRearX + 0.24 : cabFrontX - 0.08;
      const crY = isTwoStory ? roofY + 0.36 : isConvertible ? beltY + wsH + 0.04 : roofY + 0.06;
      const crownBase = new THREE.CylinderGeometry(0.125, 0.105, 0.070, 8);
      crownBase.translate(crX, crY, 0);
      parts.push(bakeVertexColorGradient(crownBase, '#FFF4B0', '#D98E14', true));
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        const spike = new THREE.ConeGeometry(0.036, 0.105, 4);
        spike.translate(crX + Math.cos(a) * 0.094, crY + 0.078, Math.sin(a) * 0.094);
        parts.push(bakeVertexColorGradient(spike, '#FFF9CC', '#E09A18', true));
        const jewel = new THREE.SphereGeometry(0.022, 5, 4);
        jewel.translate(crX + Math.cos(a) * 0.094, crY + 0.132, Math.sin(a) * 0.094);
        lampParts.push(
          bakeVertexColorGradient(jewel, p % 2 === 0 ? '#FF5C8D' : '#64E8FF', '#FFFFFF', false)
        );
      }

      parts.push(
        cartPartBox(0.07, 0.09, W * 0.92, 0.02, L * 0.50 + 0.045, floorY + 0.08, 0, goldTop, goldBot),
        cartPartBox(0.07, 0.09, W * 0.92, 0.02, -L * 0.50 - 0.045, floorY + 0.08, 0, goldTop, goldBot)
      );
      if (!isTwoStory && !isMicro && !isConvertible && !isPickup) {
        const trunkX = cabRearX + 0.34;
        const trunkY = roofY + 0.11;
        parts.push(
          cartPartBox(0.36, 0.17, cabW * 0.58, 0.035, trunkX, trunkY, 0, '#C9844E', '#7A4620')
        );
        [-0.14, 0.14].forEach(sz => {
          parts.push(
            cartFlatBox(0.38, 0.185, 0.04, trunkX, trunkY, sz, goldTop, goldBot)
          );
        });
      }
    }
  }

  const merged = mergeGeometries(parts, false);
  applyCartCavityOcclusion(merged, L, W);
  merged.computeBoundingSphere();

  const lampGeometry = lampParts.length > 0 ? mergeGeometries(lampParts, false) : null;
  const glassGeometry = glassParts.length > 0 ? mergeGeometries(glassParts, false) : null;

  const data: CachedChassisData = {
    geometry: merged,
    lampGeometry,
    glassGeometry,
    seatSockets
  };
  chassisCache.set(cacheKey, data);
  return data;
}

function getOrBuildMysteryGeometry(L: number, W: number): THREE.BufferGeometry {
  const key = `${L.toFixed(2)}_${W.toFixed(2)}`;
  const hit = mysteryGeoCache.get(key);
  if (hit) return hit;

  const floorY = 0.24;
  const wallH = 0.56;
  const boxH = wallH + 0.38;
  const centerY = floorY + boxH * 0.5;
  const topY = floorY + boxH;
  const parts: THREE.BufferGeometry[] = [];
  // Cream gift wrap cleanly concealing the painted chassis color
  parts.push(
    cartPartBox(L + 0.18, boxH, W + 0.18, 0.09, 0, centerY, 0, '#FFF5E1', '#E3CAA5')
  );
  // Strawberry pastel ribbons matching Cat Snack Bar aesthetic
  [-0.22, 0.22].forEach(rx => {
    parts.push(
      cartPartBox(0.08, boxH + 0.03, W + 0.22, 0.024, rx * L, centerY, 0, '#FF7D9E', '#D94D72')
    );
  });
  // '?' Emblem badge on rear half of gift box
  parts.push(cartPartBox(0.42, 0.06, 0.42, 0.025, -L * 0.16, topY + 0.01, 0, '#FF7D9E', '#D94D72'));
  parts.push(cartPartBox(0.16, 0.07, 0.07, 0.015, -L * 0.13, topY + 0.045, 0, '#FFFDF9'));
  parts.push(cartPartBox(0.07, 0.07, 0.07, 0.015, -L * 0.24, topY + 0.045, 0, '#FFFDF9'));
  // Crisp directional arrow crest on the front half so players ALWAYS read exit direction!
  appendRefinedArrowCrest(parts, L * 0.25, topY + 0.03, 0, 0.94);

  const merged = mergeGeometries(parts, false);
  merged.computeBoundingSphere();
  mysteryGeoCache.set(key, merged);
  return merged;
}

export function getCanonicalCartDimensions(cartClass: CartClass): {
  length: number;
  width: number;
} {
  switch (cartClass) {
    case 'scooter':
      return { length: 1.32, width: 0.98 };
    case 'stroller':
    case 'rainbow':
      return { length: 1.92, width: 1.06 };
    case 'pickup':
      return { length: 2.18, width: 1.08 };
    case 'trolley':
      return { length: 2.58, width: 1.10 };
    case 'twin_color':
      return { length: 2.66, width: 1.12 };
    case 'convertible':
      return { length: 3.04, width: 1.12 };
    case 'wagon':
      return { length: 3.42, width: 1.15 };
    case 'double_decker':
      return { length: 3.55, width: 1.28 };
    case 'articulated_bus':
      return { length: 4.18, width: 1.28 };
    case 'mega_coach':
      return { length: 4.55, width: 1.38 };
    case 'mega_train':
      return { length: 5.20, width: 1.48 };
    case 'giant_carrier':
      return { length: 2.86, width: 1.38 };
  }
}

export function createCartVisualRig(
  cart: CartEntity,
  worldTierIndex: number,
  starLevel: 1 | 2 | 3 = 1
): CartVisualRig {
  const theme = WORLD_THEMES[worldTierIndex] ?? WORLD_THEMES[0];
  const canon = getCanonicalCartDimensions(cart.cartClass);
  const L = canon.length;
  const W = canon.width;
  const floorY = 0.24;
  const wallH = 0.43;
  const railY = floorY + wallH + 0.035;

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const woodCartMat = getCozyWoodCartMaterial();
  const vcolMat = getCozyVertexColorMaterial(0.66);

  const dropShadow = new THREE.Mesh(shadowQuadGeo, getVehicleGroundShadowMaterial());
  dropShadow.scale.set(L * 1.22, 1, W * 1.26);
  dropShadow.position.y = 0.006;
  root.add(dropShadow);

  const hitProxy = new THREE.Mesh(new THREE.BoxGeometry(L + 0.16, 0.84, W + 0.16), hitBoxMat);
  hitProxy.position.y = 0.42;
  hitProxy.userData.cartId = cart.id;
  root.add(hitProxy);

  const chassisData = getOrBuildMergedChassis(
    cart.cartClass,
    cart.color,
    cart.secondaryColor,
    cart.capacity,
    cart.primaryHalfCap,
    L,
    W,
    starLevel,
    theme.ornamentKind
  );
  const chassisMesh = new THREE.Mesh(chassisData.geometry, woodCartMat);
  chassisMesh.castShadow = true;
  chassisMesh.receiveShadow = true;
  attachCozyOutline(chassisMesh, 1.022);
  bodyGroup.add(chassisMesh);

  // Clean Cat Snack Bar Soft Cocoa Ink Outline (`#5C3B28`, zero-copy shared chassis geometry!)
  const outlineMesh = new THREE.Mesh(chassisData.geometry, getVehicleOutlineMaterial());
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  bodyGroup.add(outlineMesh);

  if (chassisData.lampGeometry) {
    const lampMesh = new THREE.Mesh(chassisData.lampGeometry, getCozyEmissiveVcolMaterial());
    bodyGroup.add(lampMesh);
  }
  if (chassisData.glassGeometry) {
    const glassMesh = new THREE.Mesh(
      chassisData.glassGeometry,
      getCozyGlassMaterial('#BCEEFF', 0.48)
    );
    bodyGroup.add(glassMesh);
  }

  const wheels: THREE.Object3D[] = [];
  const xAxles = getAxlePositionsX(cart.cartClass, cart.capacity, L);
  const effectiveWheelStyle = cart.cartClass === 'giant_carrier' || starLevel >= 2 ? 'royal_gold' : theme.wheelStyle;
  const axleGeo = getAxleWheelPairGeometry(effectiveWheelStyle, W * 0.50);
  for (const wx of xAxles) {
    const axleMesh = new THREE.Mesh(axleGeo, woodCartMat);
    axleMesh.position.set(wx, 0.22, 0);
    bodyGroup.add(axleMesh);
    wheels.push(axleMesh);
  }

  let mysteryGroup: THREE.Group | null = null;
  if (cart.mystery) {
    mysteryGroup = new THREE.Group();
    const tarpMesh = new THREE.Mesh(getOrBuildMysteryGeometry(L, W), woodCartMat);
    tarpMesh.castShadow = true;
    mysteryGroup.add(tarpMesh);
    bodyGroup.add(mysteryGroup);
  }

  let iceGroup: THREE.Group | null = null;
  if (cart.iceCount > 0) {
    iceGroup = new THREE.Group();
    const iceCube = new THREE.Mesh(
      new RoundedBoxGeometry(L + 0.22, wallH + 0.56, W + 0.22, 2, 0.08),
      getCozyGlassMaterial('#A5ECFF', 0.46)
    );
    iceCube.position.set(0, floorY + (wallH + 0.56) * 0.5 - 0.02, 0);
    iceGroup.add(iceCube);
    bodyGroup.add(iceGroup);
  }

  let vineGroup: THREE.Group | null = null;
  if (cart.vineLocked) {
    vineGroup = new THREE.Group();
    const vineParts = [-0.22, 0.22].map(vx =>
      cartPartBox(0.11, wallH + 0.22, W + 0.16, 0.03, vx * L, floorY + wallH * 0.5, 0, '#4E8C57', '#315C38')
    );
    const vineMesh = new THREE.Mesh(mergeGeometries(vineParts, false), vcolMat);
    vineGroup.add(vineMesh);
    bodyGroup.add(vineGroup);
  }

  let keyMesh: THREE.Object3D | null = null;
  if (cart.hasKey) {
    const kRing = bakeVertexColorGradient(new THREE.TorusGeometry(0.16, 0.05, 8, 16), '#FFE066', '#F59F00');
    const kShaft = bakeVertexColorGradient(
      new THREE.CylinderGeometry(0.04, 0.04, 0.32, 8).translate(0, -0.22, 0),
      '#FFE066',
      '#F59F00'
    );
    const km = new THREE.Mesh(mergeGeometries([kRing, kShaft], false), vcolMat);
    km.position.set(-0.1, railY + 0.65, 0);
    bodyGroup.add(km);
    keyMesh = km;
  }

  let gateBar: THREE.Object3D | null = null;
  if (cart.gatePhase !== 'none') {
    const gb = new THREE.Mesh(
      new RoundedBoxGeometry(0.12, 0.16, W + 0.42, 2, 0.03),
      getCozyToyMaterial('#EF233C', 0.12)
    );
    gb.position.set(L * 0.5 + 0.16, 0.45, 0);
    gb.visible = false;
    bodyGroup.add(gb);
    gateBar = gb;
  }

  const highlightRing = new THREE.Mesh(
    new THREE.RingGeometry(Math.max(L, W) * 0.54, Math.max(L, W) * 0.66, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffd166,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92
    })
  );
  highlightRing.rotation.x = -Math.PI * 0.5;
  highlightRing.position.y = 0.035;
  highlightRing.visible = false;
  root.add(highlightRing);

  return {
    root,
    bodyGroup,
    hitProxy,
    wheels,
    seatSockets: chassisData.seatSockets.map(v => v.clone()),
    seatedMeshes: [],
    mysteryGroup,
    iceGroup,
    vineGroup,
    keyMesh,
    gateBar,
    highlightRing,
    lastLoadedCount: 0,
    lastMystery: cart.mystery,
    lastIce: cart.iceCount,
    lastVine: cart.vineLocked,
    lastHasKey: cart.hasKey,
    lastColor: cart.color
  };
}

export function syncCartSeatedBunnies(
  rig: CartVisualRig,
  cart: CartEntity,
  worldTierIndex: number
): void {
  while (rig.seatedMeshes.length < cart.loaded && rig.seatedMeshes.length < rig.seatSockets.length) {
    const idx = rig.seatedMeshes.length;
    const seatColor: BunnyColor =
      cart.cartClass === 'twin_color' &&
      cart.primaryHalfCap &&
      cart.secondaryColor &&
      idx >= cart.primaryHalfCap
        ? cart.secondaryColor
        : cart.color;

    const isGiantSeat = cart.cartClass === 'giant_carrier';
    const bunny = createBunnyMesh3D(seatColor, worldTierIndex, {
      seated: true,
      scale: isGiantSeat ? 1.15 : cart.capacity >= 24 ? 0.50 : cart.capacity >= 16 ? 0.56 : 0.66,
      species: pickRabbitSpecies(seatColor, cart.id * 31 + idx * 17),
      evolutionTier: isGiantSeat ? 3 : 0
    });
    bunny.position.copy(rig.seatSockets[idx]);
    rig.bodyGroup.add(bunny);
    rig.seatedMeshes.push(bunny);
  }
  rig.lastLoadedCount = cart.loaded;
}

// =========================================================================
// HIGH-SPEED GPU INSTANCED VEHICLE BATCHER (220+ COLLECTIBLE CARS AT 60 FPS!)
// =========================================================================

const batchedCartGeoCache = new Map<string, { geometry: THREE.BufferGeometry; seatSockets: THREE.Vector3[] }>();

function getOrBuildBatchedCartData(
  cart: CartEntity,
  worldTierIndex: number,
  starLevel: 1 | 2 | 3
): { key: string; geometry: THREE.BufferGeometry; seatSockets: THREE.Vector3[]; canonL: number; canonW: number } {
  const theme = WORLD_THEMES[worldTierIndex] ?? WORLD_THEMES[0];
  const canon = getCanonicalCartDimensions(cart.cartClass);
  const L = canon.length;
  const W = canon.width;
  const key = [
    cart.cartClass,
    cart.color,
    cart.secondaryColor ?? '',
    cart.capacity,
    cart.primaryHalfCap ?? 0,
    starLevel,
    theme.wheelStyle,
    theme.ornamentKind
  ].join('_');

  const hit = batchedCartGeoCache.get(key);
  if (hit) {
    return { key, geometry: hit.geometry, seatSockets: hit.seatSockets, canonL: L, canonW: W };
  }

  const chassis = getOrBuildMergedChassis(
    cart.cartClass,
    cart.color,
    cart.secondaryColor,
    cart.capacity,
    cart.primaryHalfCap,
    L,
    W,
    starLevel,
    theme.ornamentKind
  );

  // Normalize every part to the exact shared attribute signature (`position`, `normal`, `uv`, `color`)
  // so `mergeGeometries` NEVER fails when merging UV-less emissive lamps with UV-mapped chassis/wheels!
  const normalizePart = (src: THREE.BufferGeometry): THREE.BufferGeometry => {
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    const vCount = g.attributes.position.count;
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2));
    }
    if (!g.attributes.color) {
      const white = new Float32Array(vCount * 3);
      white.fill(1);
      g.setAttribute('color', new THREE.BufferAttribute(white, 3));
    }
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'uv' && attr !== 'color') {
        g.deleteAttribute(attr);
      }
    }
    return g;
  };

  // Merge chassis + static spoked wheels + glowing headlamps into ONE single vertex-colored BufferGeometry!
  const mergeList: THREE.BufferGeometry[] = [normalizePart(chassis.geometry)];
  if (chassis.lampGeometry) {
    mergeList.push(normalizePart(chassis.lampGeometry));
  }

  const xAxles = getAxlePositionsX(cart.cartClass, cart.capacity, L);
  const effectiveWheelStyle = cart.cartClass === 'giant_carrier' || starLevel >= 2 ? 'royal_gold' : theme.wheelStyle;
  const axleGeo = getAxleWheelPairGeometry(effectiveWheelStyle, W * 0.50);
  for (const wx of xAxles) {
    const a = normalizePart(axleGeo);
    a.translate(wx, 0.22, 0);
    mergeList.push(a);
  }

  const merged = mergeGeometries(mergeList, false);
  if (!merged) {
    throw new Error(`Failed to merge batched cart geometry for ${key}`);
  }
  merged.computeBoundingSphere();
  const data = { geometry: merged, seatSockets: chassis.seatSockets };
  batchedCartGeoCache.set(key, data);
  return { key, geometry: merged, seatSockets: chassis.seatSockets, canonL: L, canonW: W };
}

export function getCartSeatSockets(
  cart: CartEntity,
  worldTierIndex: number,
  starLevel: 1 | 2 | 3 = 1
): { seatSockets: THREE.Vector3[]; canonL: number } {
  const d = getOrBuildBatchedCartData(cart, worldTierIndex, starLevel);
  return { seatSockets: d.seatSockets, canonL: d.canonL };
}

interface CartBucket {
  inst: THREE.InstancedMesh;
  count: number;
  prevCount: number;
  dirtyMin: number;
  dirtyMax: number;
  capacity: number;
}

/**
 * Compares 16 floats before writing into an InstancedMesh matrix buffer so stationary
 * parked cars NEVER trigger redundant `gl.bufferSubData` GPU uploads every frame!
 */
function writeInstMatrixDirty(
  mesh: THREE.InstancedMesh,
  index: number,
  mat: THREE.Matrix4
): boolean {
  const arr = mesh.instanceMatrix.array as Float32Array;
  const e = mat.elements;
  const o = index * 16;
  let changed = false;
  for (let i = 0; i < 16; i++) {
    if (arr[o + i] !== e[i]) {
      arr[o + i] = e[i];
      changed = true;
    }
  }
  return changed;
}

interface CachedCartBinding {
  sig: number;
  bucket: CartBucket;
  seatSockets: THREE.Vector3[];
  canonL: number;
  canonW: number;
}

const CART_COLOR_BIT: Record<BunnyColor, number> = {
  red: 1,
  blue: 2,
  yellow: 3,
  green: 4,
  purple: 5,
  orange: 6
};

const CART_CLASS_BIT: Record<CartClass, number> = {
  scooter: 1,
  stroller: 2,
  pickup: 3,
  trolley: 4,
  convertible: 5,
  wagon: 6,
  double_decker: 7,
  articulated_bus: 8,
  mega_coach: 9,
  mega_train: 10,
  giant_carrier: 11,
  twin_color: 12,
  rainbow: 13
};

/**
 * Zero-Allocation GPU `InstancedMesh` Batcher rendering ALL 80–240+ plump chibi vehicles
 * with single-pass Warm Cocoa Fresnel ink rims, WeakMap-cached bindings (0 strings/objects per frame!),
 * and exact `addUpdateRange` partial GPU buffer uploads!
 */
export class CartInstancedBatcher {
  public readonly root = new THREE.Group();
  private buckets = new Map<string, CartBucket>();
  private cartBindings = new WeakMap<CartEntity, CachedCartBinding>();
  private cartMat: THREE.Material = getCozyWoodCartMaterial();
  private rtxMode = false;
  private readonly tmpPushResult: { seatSockets: THREE.Vector3[]; renderScale: number } = {
    seatSockets: [],
    renderScale: 1
  };

  private readonly shadowInst: THREE.InstancedMesh;
  private readonly mysteryInst: THREE.InstancedMesh;
  private readonly iceInst: THREE.InstancedMesh;
  private readonly vineInst: THREE.InstancedMesh;
  private readonly keyInst: THREE.InstancedMesh;
  private readonly gateInst: THREE.InstancedMesh;
  private readonly hintInst: THREE.InstancedMesh;
  private readonly rotatorInst: THREE.InstancedMesh;
  private readonly emergencyBarInst: THREE.InstancedMesh;
  private readonly emergencyRedInst: THREE.InstancedMesh;
  private readonly emergencyBlueInst: THREE.InstancedMesh;

  private shadowCount = 0;
  private mysteryCount = 0;
  private iceCount = 0;
  private vineCount = 0;
  private keyCount = 0;
  private gateCount = 0;
  private hintCount = 0;
  private rotatorCount = 0;
  private emergencyBarCount = 0;
  private emergencyRedCount = 0;
  private emergencyBlueCount = 0;

  private prevShadowCount = -1;
  private prevMysteryCount = -1;
  private prevIceCount = -1;
  private prevVineCount = -1;
  private prevKeyCount = -1;
  private prevGateCount = -1;
  private prevHintCount = -1;
  private prevRotatorCount = -1;
  private prevEmergencyBarCount = -1;
  private prevEmergencyRedCount = -1;
  private prevEmergencyBlueCount = -1;

  private shadowDirtyMin = 999999;
  private shadowDirtyMax = -1;
  private mysteryDirty = false;
  private iceDirty = false;
  private vineDirty = false;
  private keyDirty = false;
  private gateDirty = false;
  private hintDirty = false;
  private rotatorDirty = false;
  private emergencyBarDirty = false;
  private emergencyRedDirty = false;
  private emergencyBlueDirty = false;

  private readonly maxShadows = 640; // Dual-layer 60-FPS grounded shadow (tight contact + sun-projected cast shadow per car!)
  private sunCastScaleX = -15 / 22;
  private sunCastScaleZ = -14 / 22;
  private readonly maxMystery = 96;
  private readonly maxIce = 96;
  private readonly maxVine = 48;
  private readonly maxKey = 24;
  private readonly maxGate = 48;
  private readonly maxHint = 8;
  private readonly maxRotator = 24;
  private readonly maxEmergency = 12;

  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpMat = new THREE.Matrix4();

  constructor() {
    this.shadowInst = new THREE.InstancedMesh(
      shadowQuadGeo,
      getVehicleGroundShadowMaterial(),
      this.maxShadows
    );
    this.shadowInst.count = 0;
    this.shadowInst.renderOrder = 2;
    this.shadowInst.frustumCulled = false;
    this.shadowInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    // Normalized mystery gift box (built at canonical stroller 1.92x1.06, scaled per car!)
    this.mysteryInst = new THREE.InstancedMesh(
      getOrBuildMysteryGeometry(1.92, 1.06),
      this.cartMat,
      this.maxMystery
    );
    this.mysteryInst.count = 0;
    this.mysteryInst.frustumCulled = false;
    this.mysteryInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    // Sculpted Crystalline Ice Encasement Block (chamfered frosted ice shell + crystalline corner shards!)
    const iceParts: THREE.BufferGeometry[] = [];
    const iceCore = new RoundedBoxGeometry(2.14, 0.98, 1.28, 2, 0.12);
    iceCore.translate(0, 0.72, 0);
    iceParts.push(iceCore.toNonIndexed());
    [
      [-0.86, 1.18, -0.48, 0.22, 0.36],
      [0.82, 1.20, 0.46, 0.20, 0.32],
      [-0.78, 1.15, 0.50, 0.18, 0.28],
      [0.86, 1.16, -0.46, 0.19, 0.30]
    ].forEach(([ix, iy, iz, r, h]) => {
      const shard = new THREE.ConeGeometry(r, h, 5);
      shard.rotateZ(ix > 0 ? -0.22 : 0.22);
      shard.translate(ix, iy, iz);
      iceParts.push(shard.toNonIndexed());
    });
    const iceGeo = mergeGeometries(iceParts, false);
    this.iceInst = new THREE.InstancedMesh(
      iceGeo,
      getCozyGlassMaterial('#B5F0FF', 0.44),
      this.maxIce
    );
    this.iceInst.count = 0;
    this.iceInst.frustumCulled = false;
    this.iceInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    // Lifelike Braided 3D Leafy Vine Restraint with Sculpted Leaves & Tiny Blossoms!
    const vineParts: THREE.BufferGeometry[] = [];
    [-0.42, 0.42].forEach((vx, vi) => {
      // Arched braided rope-vine hoop arching snugly across roof & sides
      const arch = new THREE.TorusGeometry(0.62, 0.048, 7, 16, Math.PI);
      arch.rotateY(Math.PI * 0.5);
      arch.scale(1.0, 0.94, 1.05);
      arch.translate(vx, 0.48, 0);
      vineParts.push(bakeVertexColorGradient(arch, '#5CA654', '#2F6632', true));
      // 7 sculpted heart-shaped emerald vine leaves + 2 tiny blossoms clinging along each vine!
      for (let lf = 0; lf < 7; lf++) {
        const a = (lf / 6) * Math.PI;
        const ly = 0.48 + Math.sin(a) * 0.60;
        const lz = Math.cos(a) * 0.66;
        const leaf = new THREE.SphereGeometry(0.095, 7, 5);
        leaf.scale(1.35, 0.30, 0.85);
        leaf.rotateY((lf + vi) * 1.1);
        leaf.rotateZ(a - Math.PI * 0.5);
        leaf.translate(vx + (lf % 2 === 0 ? 0.06 : -0.06), ly, lz);
        vineParts.push(bakeVertexColorGradient(leaf, '#7CE068', '#3B8A3C', true));
        if (lf === 2 || lf === 4) {
          const fl = new THREE.SphereGeometry(0.055, 7, 5);
          fl.scale(1.1, 0.55, 1.1);
          fl.translate(vx + (lf === 2 ? -0.05 : 0.05), ly + 0.05, lz * 0.96);
          vineParts.push(bakeVertexColorGradient(fl, lf === 2 ? '#FFB3C9' : '#FFE066', '#E5789A', true));
        }
      }
    });
    this.vineInst = new THREE.InstancedMesh(
      mergeGeometries(vineParts, false),
      getCozyVertexColorMaterial(0.66),
      this.maxVine
    );
    this.vineInst.count = 0;
    this.vineInst.frustumCulled = false;
    this.vineInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    // Antique Sculpted Golden Key (16-seg bow ring + decorative inner filigree + collared shaft + notched key teeth!)
    const keyParts: THREE.BufferGeometry[] = [
      bakeVertexColorGradient(new THREE.TorusGeometry(0.22, 0.058, 8, 18), '#FFF08A', '#DF9210', true),
      bakeVertexColorGradient(new THREE.TorusGeometry(0.11, 0.025, 6, 12), '#FFE066', '#C97C0A', true),
      bakeVertexColorGradient(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 12).translate(0, -0.22, 0), '#FFF08A', '#D48A10', true),
      bakeVertexColorGradient(new THREE.CylinderGeometry(0.048, 0.048, 0.46, 12).translate(0, -0.44, 0), '#FFE878', '#D98C0E', true),
      // Twin precision-notched key bit teeth!
      cartFlatBox(0.17, 0.065, 0.055, 0.09, -0.52, 0, '#FFF08A', '#D48A10'),
      cartFlatBox(0.13, 0.060, 0.055, 0.07, -0.62, 0, '#FFF08A', '#D48A10')
    ];
    this.keyInst = new THREE.InstancedMesh(
      mergeGeometries(keyParts, false),
      getCozyVertexColorMaterial(0.55),
      this.maxKey
    );
    this.keyInst.count = 0;
    this.keyInst.frustumCulled = false;
    this.keyInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    // Striped Red-and-Cream Crossing Lock Gate Bar with Side Pillar Posts!
    const gateParts: THREE.BufferGeometry[] = [];
    for (let s = 0; s < 5; s++) {
      const gz = -0.62 + s * 0.31;
      gateParts.push(
        cartPartBox(
          0.14,
          0.16,
          0.30,
          0.025,
          1.12,
          0.48,
          gz,
          s % 2 === 0 ? '#FF4763' : '#FFFDF8',
          s % 2 === 0 ? '#C91D3A' : '#E5D8C5'
        )
      );
    }
    [-0.76, 0.76].forEach(pz => {
      gateParts.push(cartPartBox(0.18, 0.56, 0.18, 0.03, 1.12, 0.32, pz, '#FFFDF8', '#D8C6AC'));
      gateParts.push(
        bakeVertexColorGradient(
          new THREE.SphereGeometry(0.10, 10, 8).translate(1.12, 0.64, pz),
          '#FF4763',
          '#C91D3A',
          true
        )
      );
    });
    this.gateInst = new THREE.InstancedMesh(
      mergeGeometries(gateParts, false),
      getCozyVertexColorMaterial(0.58),
      this.maxGate
    );
    this.gateInst.count = 0;
    this.gateInst.frustumCulled = false;
    this.gateInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const hintGeo = new THREE.RingGeometry(0.56, 0.72, 24);
    hintGeo.rotateX(-Math.PI * 0.5);
    this.hintInst = new THREE.InstancedMesh(
      hintGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.94
      }),
      this.maxHint
    );
    this.hintInst.count = 0;
    this.hintInst.frustumCulled = false;
    this.hintInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    // Linked 90° Rotator Emblem ('↻'): Smooth 32-Segment Navy-Rimmed White Disc + Unified Beveled Curved Arrows!
    const rotParts: THREE.BufferGeometry[] = [];
    const rotRim = new THREE.CylinderGeometry(0.455, 0.475, 0.062, 32);
    rotRim.translate(0, 0.024, 0);
    rotParts.push(bakeVertexColorGradient(rotRim, '#283A63', '#16223F', true));
    const rotPlate = new THREE.CylinderGeometry(0.395, 0.395, 0.056, 32);
    rotPlate.translate(0, 0.046, 0);
    rotParts.push(bakeVertexColorGradient(rotPlate, '#FFFFFF', '#EDF3FF', true));

    const buildCurvedArrowGeo = (
      startDeg: number,
      neckDeg: number,
      tipDeg: number,
      hexTop: string,
      hexBot: string
    ): THREE.BufferGeometry => {
      const deg = Math.PI / 180;
      const aStart = startDeg * deg;
      const aNeck = neckDeg * deg;
      const aTip = tipDeg * deg;
      const rOut = 0.295;
      const rIn = 0.200;
      const rMid = (rOut + rIn) * 0.5;
      const rWingOut = 0.352;
      const rWingIn = 0.142;
      const steps = 16;

      const shape = new THREE.Shape();
      shape.moveTo(Math.cos(aStart) * rOut, Math.sin(aStart) * rOut);
      for (let s = 1; s <= steps; s++) {
        const a = aStart + ((aNeck - aStart) * s) / steps;
        shape.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
      }
      // Crisp integrated arrowhead pointing cleanly along the clockwise tangent!
      shape.lineTo(Math.cos(aNeck) * rWingOut, Math.sin(aNeck) * rWingOut);
      shape.lineTo(Math.cos(aTip) * rMid, Math.sin(aTip) * rMid);
      shape.lineTo(Math.cos(aNeck) * rWingIn, Math.sin(aNeck) * rWingIn);
      for (let s = 0; s <= steps; s++) {
        const a = aNeck + ((aStart - aNeck) * s) / steps;
        shape.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
      }
      shape.closePath();

      const extrude = new THREE.ExtrudeGeometry(shape, {
        depth: 0.042,
        bevelEnabled: true,
        bevelThickness: 0.010,
        bevelSize: 0.007,
        bevelSegments: 2,
        curveSegments: 16
      });
      extrude.rotateX(-Math.PI * 0.5);
      extrude.translate(0, 0.072, 0);
      return bakeVertexColorGradient(extrude, hexTop, hexBot, true);
    };

    // Exact 180° rotational twins sweeping clockwise ('↻') with clean 34° white separation gaps!
    rotParts.push(buildCurvedArrowGeo(162, 52, 16, '#0096FF', '#005AD6'));
    rotParts.push(buildCurvedArrowGeo(342, 232, 196, '#FF9F0A', '#DC6A00'));

    this.rotatorInst = new THREE.InstancedMesh(
      mergeGeometries(rotParts, false),
      getCozyVertexColorMaterial(0.55),
      this.maxRotator
    );
    this.rotatorInst.count = 0;
    this.rotatorInst.frustumCulled = false;
    this.rotatorInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    // Priority Emergency Siren Roof Lightbar (Aerodynamic Chrome Mount + 16-Seg Domed Glass Beacons!)
    const barBase = cartPartBox(0.30, 0.095, 0.78, 0.03, 0, 0, 0, '#FFFFFF', '#DCE0E8');
    const crossH = cartFlatBox(0.16, 0.04, 0.06, 0, 0.06, 0, '#FF2A55', '#D4123B');
    const crossV = cartFlatBox(0.06, 0.04, 0.16, 0, 0.06, 0, '#FF2A55', '#D4123B');
    const redCollar = bakeVertexColorGradient(
      new THREE.CylinderGeometry(0.125, 0.132, 0.04, 16).translate(0, 0.055, -0.22),
      '#F4F6FA',
      '#B8C0CC',
      true
    );
    const blueCollar = bakeVertexColorGradient(
      new THREE.CylinderGeometry(0.125, 0.132, 0.04, 16).translate(0, 0.055, 0.22),
      '#F4F6FA',
      '#B8C0CC',
      true
    );
    this.emergencyBarInst = new THREE.InstancedMesh(
      mergeGeometries([barBase, crossH, crossV, redCollar, blueCollar], false),
      getCozyVertexColorMaterial(0.5),
      this.maxEmergency
    );
    this.emergencyBarInst.count = 0;
    this.emergencyBarInst.frustumCulled = false;
    this.emergencyBarInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const redBulbGeo = new THREE.SphereGeometry(0.112, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
    redBulbGeo.scale(1.0, 1.35, 1.0);
    redBulbGeo.translate(0, 0.068, -0.22);
    this.emergencyRedInst = new THREE.InstancedMesh(
      redBulbGeo,
      new THREE.MeshBasicMaterial({ color: 0xff2244 }),
      this.maxEmergency
    );
    this.emergencyRedInst.count = 0;
    this.emergencyRedInst.frustumCulled = false;
    this.emergencyRedInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const blueBulbGeo = new THREE.SphereGeometry(0.112, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
    blueBulbGeo.scale(1.0, 1.35, 1.0);
    blueBulbGeo.translate(0, 0.068, 0.22);
    this.emergencyBlueInst = new THREE.InstancedMesh(
      blueBulbGeo,
      new THREE.MeshBasicMaterial({ color: 0x18b4ff }),
      this.maxEmergency
    );
    this.emergencyBlueInst.count = 0;
    this.emergencyBlueInst.frustumCulled = false;
    this.emergencyBlueInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.root.add(
      this.shadowInst,
      this.mysteryInst,
      this.iceInst,
      this.vineInst,
      this.keyInst,
      this.gateInst,
      this.hintInst,
      this.rotatorInst,
      this.emergencyBarInst,
      this.emergencyRedInst,
      this.emergencyBlueInst
    );
  }

  public beginFrame(): void {
    this.buckets.forEach(b => {
      b.count = 0;
      b.dirtyMin = 999999;
      b.dirtyMax = -1;
    });
    this.shadowCount = 0;
    this.mysteryCount = 0;
    this.iceCount = 0;
    this.vineCount = 0;
    this.keyCount = 0;
    this.gateCount = 0;
    this.hintCount = 0;
    this.rotatorCount = 0;
    this.emergencyBarCount = 0;
    this.emergencyRedCount = 0;
    this.emergencyBlueCount = 0;
    this.shadowDirtyMin = 999999;
    this.shadowDirtyMax = -1;
    this.mysteryDirty = false;
    this.iceDirty = false;
    this.vineDirty = false;
    this.keyDirty = false;
    this.gateDirty = false;
    this.hintDirty = false;
    this.rotatorDirty = false;
    this.emergencyBarDirty = false;
    this.emergencyRedDirty = false;
    this.emergencyBlueDirty = false;
  }

  /** Syncs the real-time 60-FPS projected vehicle ground shadow vector strictly opposite the active directional sun! */
  public setSunDirection(sunX: number, sunY: number, sunZ: number): void {
    const safeY = Math.max(6, sunY);
    this.sunCastScaleX = -sunX / safeY;
    this.sunCastScaleZ = -sunZ / safeY;
  }

  private getOrCreateBucket(
    key: string,
    geometry: THREE.BufferGeometry
  ): CartBucket {
    const existing = this.buckets.get(key);
    if (existing) return existing;

    const capacity = 96;
    const inst = new THREE.InstancedMesh(geometry, this.cartMat, capacity);
    inst.count = 0;
    // Dynamic vehicles use silky 60/120-FPS dual-layer ground shadows (ZERO 15-Hz shadow-map jitter or ghosting!),
    // while still receiving crisp baked 2048px shadows from static cottages & trees!
    inst.castShadow = false;
    inst.receiveShadow = this.rtxMode;
    inst.frustumCulled = false;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const bucket: CartBucket = {
      inst,
      count: 0,
      prevCount: -1,
      dirtyMin: 0,
      dirtyMax: -1,
      capacity
    };
    this.buckets.set(key, bucket);
    this.root.add(inst);
    return bucket;
  }

  public pushCart(
    cart: CartEntity,
    worldTierIndex: number,
    starLevel: 1 | 2 | 3,
    x: number,
    y: number,
    z: number,
    yawRad: number,
    pitchRad: number,
    rollRad: number,
    scaleMultiplier: number,
    gateClosed: boolean,
    isHinted: boolean,
    animClock: number
  ): { seatSockets: THREE.Vector3[]; renderScale: number } {
    // Collision-free integer signature supporting all 12 classes (2..40 seats), 6 colors, 3 stars & 7 worlds!
    const colBit = CART_COLOR_BIT[cart.color] ?? 0;
    const secBit = cart.secondaryColor ? (CART_COLOR_BIT[cart.secondaryColor] ?? 0) : 0;
    const clsBit = CART_CLASS_BIT[cart.cartClass] ?? 0;
    const sig =
      (worldTierIndex << 16) |
      (starLevel << 13) |
      (clsBit << 9) |
      (colBit << 5) |
      (secBit << 1);
    let binding = this.cartBindings.get(cart);
    if (!binding || binding.sig !== sig) {
      const data = getOrBuildBatchedCartData(cart, worldTierIndex, starLevel);
      const bucket = this.getOrCreateBucket(data.key, data.geometry);
      binding = {
        sig,
        bucket,
        seatSockets: data.seatSockets,
        canonL: data.canonL,
        canonW: data.canonW
      };
      this.cartBindings.set(cart, binding);
    }

    // Keep lot chassis scaled cleanly at 87% of its OBB collision rectangle so sculpted front/rear bumpers,
    // locomotive cowcatchers & side mirrors stay strictly inside their OBB with 0% visual car-on-car overlap!
    const lotFitFactor = cart.state === 'lot' ? 0.87 : 1.0;
    const baseScale = (cart.length / binding.canonL) * lotFitFactor;
    const renderScale = baseScale * scaleMultiplier;
    const bucket = binding.bucket;
    if (bucket.count < bucket.capacity) {
      this.tmpPos.set(x, y, z);
      this.tmpEuler.set(rollRad, yawRad, pitchRad, 'YXZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(renderScale);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      const bIdx = bucket.count;
      if (writeInstMatrixDirty(bucket.inst, bIdx, this.tmpMat)) {
        if (bIdx < bucket.dirtyMin) bucket.dirtyMin = bIdx;
        if (bIdx > bucket.dirtyMax) bucket.dirtyMax = bIdx;
      }
      bucket.count++;
    }

    // Dual-Layer Real-Time 60/120-FPS Ground-Glued Vehicle Shadows (1 single instanced draw call for ALL cars!):
    // Automatically tracks exact surface elevation (plaza 0.105 vs bay/perimeter road 0.048) with ZERO jitter or lag!
    const overPlaza = Math.abs(x) < 7.45 && z > -5.55 && z < 8.65;
    const surfaceY = overPlaza ? 0.111 : 0.054;
    const liftH = Math.max(0, y - surfaceY);
    const isTallCoach =
      cart.cartClass === 'double_decker' ||
      cart.cartClass === 'mega_coach' ||
      cart.cartClass === 'mega_train';
    const worldL = binding.canonL * renderScale;
    const worldW = binding.canonW * renderScale;

    this.tmpEuler.set(0, yawRad, 0, 'YXZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);

    // Layer 1: Tight Under-Chassis Contact Shadow directly grounding all wheels to the stone/asphalt!
    if (this.shadowCount < this.maxShadows) {
      const contactShrink = Math.max(0.45, 1.0 - liftH * 0.24);
      this.tmpPos.set(x, surfaceY + 0.002, z);
      this.tmpScale.set(worldL * 1.12 * contactShrink, 1, worldW * 1.18 * contactShrink);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      const sIdx = this.shadowCount++;
      if (writeInstMatrixDirty(this.shadowInst, sIdx, this.tmpMat)) {
        if (sIdx < this.shadowDirtyMin) this.shadowDirtyMin = sIdx;
        if (sIdx > this.shadowDirtyMax) this.shadowDirtyMax = sIdx;
      }
    }

    // Layer 2: Sun-Projected Directional Cast Shadow gliding pixel-for-pixel along the exact opposite sun ray!
    if (this.shadowCount < this.maxShadows) {
      const castHeight = (isTallCoach ? 0.62 : 0.36) * renderScale + liftH * 0.85;
      const sx = x + this.sunCastScaleX * castHeight;
      const sz = z + this.sunCastScaleZ * castHeight;
      const castSpread = 1.0 + Math.min(0.32, liftH * 0.10);
      this.tmpPos.set(sx, surfaceY, sz);
      this.tmpScale.set(worldL * 1.22 * castSpread, 1, worldW * 1.26 * castSpread);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      const sIdx2 = this.shadowCount++;
      if (writeInstMatrixDirty(this.shadowInst, sIdx2, this.tmpMat)) {
        if (sIdx2 < this.shadowDirtyMin) this.shadowDirtyMin = sIdx2;
        if (sIdx2 > this.shadowDirtyMax) this.shadowDirtyMax = sIdx2;
      }
    }

    // Normalized overlay matrix factors relative to canonical stroller (1.92 x 1.06)
    const sxOv = (binding.canonL / 1.92) * renderScale;
    const syOv = renderScale;
    const szOv = (binding.canonW / 1.06) * renderScale;

    if (cart.mystery && this.mysteryCount < this.maxMystery) {
      this.tmpPos.set(x, y, z);
      this.tmpEuler.set(rollRad, yawRad, pitchRad, 'YXZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(sxOv, syOv, szOv);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      if (writeInstMatrixDirty(this.mysteryInst, this.mysteryCount++, this.tmpMat)) {
        this.mysteryDirty = true;
      }
    }

    if (cart.iceCount > 0 && this.iceCount < this.maxIce) {
      this.tmpPos.set(x, y, z);
      this.tmpEuler.set(rollRad, yawRad, pitchRad, 'YXZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(sxOv, syOv, szOv);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      if (writeInstMatrixDirty(this.iceInst, this.iceCount++, this.tmpMat)) {
        this.iceDirty = true;
      }
    }

    if (cart.vineLocked && this.vineCount < this.maxVine) {
      this.tmpPos.set(x, y, z);
      this.tmpEuler.set(rollRad, yawRad, pitchRad, 'YXZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(sxOv, syOv, szOv);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      if (writeInstMatrixDirty(this.vineInst, this.vineCount++, this.tmpMat)) {
        this.vineDirty = true;
      }
    }

    if (cart.hasKey && this.keyCount < this.maxKey) {
      this.tmpPos.set(x, y + 0.72 + Math.sin(animClock * 4.2 + cart.id) * 0.07, z);
      this.tmpEuler.set(0, animClock * 2.8 + cart.id, 0, 'YXZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(Math.max(0.65, renderScale * 1.45));
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      if (writeInstMatrixDirty(this.keyInst, this.keyCount++, this.tmpMat)) {
        this.keyDirty = true;
      }
    }

    if (gateClosed && this.gateCount < this.maxGate) {
      this.tmpPos.set(x, y, z);
      this.tmpEuler.set(0, yawRad, 0, 'YXZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(sxOv, Math.max(0.65, syOv * 1.3), szOv);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      if (writeInstMatrixDirty(this.gateInst, this.gateCount++, this.tmpMat)) {
        this.gateDirty = true;
      }
    }

    if (isHinted && this.hintCount < this.maxHint) {
      const pulse = 1.0 + Math.sin(animClock * 8.5) * 0.14;
      const ringRadius = Math.max(cart.length, cart.width) * 1.25 * pulse;
      this.tmpPos.set(x, 0.04, z);
      this.tmpEuler.set(0, 0, 0, 'YXZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(ringRadius, 1, ringRadius);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      if (writeInstMatrixDirty(this.hintInst, this.hintCount++, this.tmpMat)) {
        this.hintDirty = true;
      }
    }

    // Linked 90° Rotator Turntable Emblem ('↻') floating crisply above cabin roof!
    if (cart.isRotator && cart.state === 'lot' && this.rotatorCount < this.maxRotator) {
      const badgeScale = Math.max(0.76, renderScale * 1.18);
      this.tmpPos.set(x, y + 1.08 * renderScale + 0.06, z);
      this.tmpEuler.set(0, yawRad - animClock * 1.35, 0, 'YXZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(badgeScale);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      if (writeInstMatrixDirty(this.rotatorInst, this.rotatorCount++, this.tmpMat)) {
        this.rotatorDirty = true;
      }
    }

    // Priority Emergency Rescue Lightbar + Alternating Red/Blue Flashing Siren Beacons!
    if (cart.isEmergency && this.emergencyBarCount < this.maxEmergency) {
      const barScale = Math.max(0.82, renderScale * 1.15);
      const roofTopY = y + 1.10 * renderScale + 0.04;
      this.tmpPos.set(x, roofTopY, z);
      this.tmpEuler.set(rollRad, yawRad, pitchRad, 'YXZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.setScalar(barScale);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      if (writeInstMatrixDirty(this.emergencyBarInst, this.emergencyBarCount++, this.tmpMat)) {
        this.emergencyBarDirty = true;
      }

      // Alternating high-visibility Red / Blue pulse at ~5 Hz!
      const redPhase = Math.sin(animClock * 16.0 + cart.id) >= 0;
      const redPulse = redPhase ? 1.24 : 0.72;
      const bluePulse = redPhase ? 0.72 : 1.24;

      if (this.emergencyRedCount < this.maxEmergency) {
        this.tmpScale.set(barScale * redPulse, barScale * redPulse, barScale * redPulse);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        if (writeInstMatrixDirty(this.emergencyRedInst, this.emergencyRedCount++, this.tmpMat)) {
          this.emergencyRedDirty = true;
        }
      }
      if (this.emergencyBlueCount < this.maxEmergency) {
        this.tmpScale.set(barScale * bluePulse, barScale * bluePulse, barScale * bluePulse);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        if (writeInstMatrixDirty(this.emergencyBlueInst, this.emergencyBlueCount++, this.tmpMat)) {
          this.emergencyBlueDirty = true;
        }
      }
    }

    this.tmpPushResult.seatSockets = binding.seatSockets;
    this.tmpPushResult.renderScale = renderScale;
    return this.tmpPushResult;
  }

  /**
   * Switches all instanced vehicles, roof badges & siren beacons between fast Cel-Toon (`false`)
   * and RTX Ultra Mirror-Clearcoat PBR + Live Moving Shadows + HDR Bloom Siren Beacons (`true`)!
   */
  public setRtxMode(enabled: boolean): void {
    if (this.rtxMode === enabled) return;
    this.rtxMode = enabled;
    this.cartMat = enabled ? getRtxClearcoatCartMaterial() : getCozyWoodCartMaterial();
    const badgeMat = enabled ? getRtxRotatorBadgeMaterial() : getCozyVertexColorMaterial(0.55);

    this.buckets.forEach(b => {
      b.inst.material = this.cartMat;
      b.inst.castShadow = false; // Silky 60-FPS dual-layer ground shadows handle moving vehicles with zero jitter!
      b.inst.receiveShadow = enabled;
    });
    this.mysteryInst.material = this.cartMat;
    this.mysteryInst.castShadow = false;
    this.mysteryInst.receiveShadow = enabled;
    this.vineInst.material = enabled ? this.cartMat : getCozyVertexColorMaterial(0.66);
    this.vineInst.castShadow = false;
    this.keyInst.material = badgeMat;
    this.keyInst.castShadow = false;
    this.gateInst.material = badgeMat;
    this.gateInst.castShadow = false;
    this.rotatorInst.material = badgeMat;
    this.rotatorInst.castShadow = false;
    this.emergencyBarInst.material = badgeMat;
    this.emergencyBarInst.castShadow = false;

    // Boost emergency red/blue beacons into HDR (> 1.0) in RTX mode so UnrealBloom creates a crisp halo!
    const redMat = this.emergencyRedInst.material as THREE.MeshBasicMaterial;
    const blueMat = this.emergencyBlueInst.material as THREE.MeshBasicMaterial;
    if (enabled) {
      redMat.color.setRGB(2.4, 0.24, 0.42);
      blueMat.color.setRGB(0.20, 1.55, 2.65);
    } else {
      redMat.color.setHex(0xff2244);
      blueMat.color.setHex(0x18b4ff);
    }
  }

  public endFrame(): void {
    this.buckets.forEach(b => {
      const countChanged = b.count !== b.prevCount;
      b.prevCount = b.count;
      b.inst.count = b.count;
      if (b.count > 0 && (b.dirtyMax >= b.dirtyMin || countChanged)) {
        const start = countChanged ? 0 : b.dirtyMin;
        const end = countChanged ? b.count - 1 : b.dirtyMax;
        if (end >= start) {
          b.inst.instanceMatrix.clearUpdateRanges();
          b.inst.instanceMatrix.addUpdateRange(start * 16, (end - start + 1) * 16);
          b.inst.instanceMatrix.needsUpdate = true;
        }
      }
    });

    const shadowCountChanged = this.shadowCount !== this.prevShadowCount;
    this.prevShadowCount = this.shadowCount;
    this.shadowInst.count = this.shadowCount;
    if (this.shadowCount > 0 && (this.shadowDirtyMax >= this.shadowDirtyMin || shadowCountChanged)) {
      const start = shadowCountChanged ? 0 : this.shadowDirtyMin;
      const end = shadowCountChanged ? this.shadowCount - 1 : this.shadowDirtyMax;
      if (end >= start) {
        this.shadowInst.instanceMatrix.clearUpdateRanges();
        this.shadowInst.instanceMatrix.addUpdateRange(start * 16, (end - start + 1) * 16);
        this.shadowInst.instanceMatrix.needsUpdate = true;
      }
    }

    const syncOverlay = (
      mesh: THREE.InstancedMesh,
      cnt: number,
      prevCnt: number,
      dirty: boolean
    ): number => {
      mesh.count = cnt;
      if (cnt > 0 && (dirty || cnt !== prevCnt)) {
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, cnt * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
      return cnt;
    };
    this.prevMysteryCount = syncOverlay(this.mysteryInst, this.mysteryCount, this.prevMysteryCount, this.mysteryDirty);
    this.prevIceCount = syncOverlay(this.iceInst, this.iceCount, this.prevIceCount, this.iceDirty);
    this.prevVineCount = syncOverlay(this.vineInst, this.vineCount, this.prevVineCount, this.vineDirty);
    this.prevKeyCount = syncOverlay(this.keyInst, this.keyCount, this.prevKeyCount, this.keyDirty);
    this.prevGateCount = syncOverlay(this.gateInst, this.gateCount, this.prevGateCount, this.gateDirty);
    this.prevHintCount = syncOverlay(this.hintInst, this.hintCount, this.prevHintCount, this.hintDirty);
    this.prevRotatorCount = syncOverlay(this.rotatorInst, this.rotatorCount, this.prevRotatorCount, this.rotatorDirty);
    this.prevEmergencyBarCount = syncOverlay(this.emergencyBarInst, this.emergencyBarCount, this.prevEmergencyBarCount, this.emergencyBarDirty);
    this.prevEmergencyRedCount = syncOverlay(this.emergencyRedInst, this.emergencyRedCount, this.prevEmergencyRedCount, this.emergencyRedDirty);
    this.prevEmergencyBlueCount = syncOverlay(this.emergencyBlueInst, this.emergencyBlueCount, this.prevEmergencyBlueCount, this.emergencyBlueDirty);
  }
}
