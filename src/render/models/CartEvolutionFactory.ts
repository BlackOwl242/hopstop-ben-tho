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
  getSoftContactShadowMaterial,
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
 * Clean Hopstop Brand-Kit Chibi Toy Car Tire (Panel 08 Style!):
 * Plump cocoa-charcoal rounded rubber tire + crisp Milk-Cream hubcap + warm center cap!
 */
function getSingleWheelGeometry(wheelStyle: string, scale = 1.0): THREE.BufferGeometry {
  const key = `chibi_${wheelStyle}_${scale.toFixed(2)}`;
  const hit = singleWheelGeoCache.get(key);
  if (hit) return hit;

  const radius = 0.22 * scale;
  const width = 0.145 * scale;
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
  // Plump rounded dark-cocoa charcoal tire cylinder (10-seg silky round chibi tires!)
  const tireCyl = new THREE.CylinderGeometry(radius, radius, width, 10);
  tireCyl.rotateX(Math.PI * 0.5);
  parts.push(bakeVertexColorGradient(tireCyl, '#523C30', '#38271E', true));

  // Crisp Milk-Cream Hubcap with warm hub accent gradient spanning both outer faces
  const cap = new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width * 1.14, 10);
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
  const rim = new THREE.CylinderGeometry(0.30 * scale, 0.31 * scale, 0.038, 12);
  rim.scale(1.18, 1, 0.92);
  rim.translate(cx, cy - 0.005, cz);
  parts.push(bakeVertexColorGradient(rim, '#FFFDF8', '#EFE4CE', true));

  const plate = new THREE.CylinderGeometry(0.255 * scale, 0.265 * scale, 0.044, 12);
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
  const cacheKey = `hopstop_chibi_v3_${cartClass}_${color}_${secKey}_${capacity}_${starLevel}_${ornamentKind}`;
  const cached = chassisCache.get(cacheKey);
  if (cached) return cached;

  const breed = BUNNY_BREEDS[color];
  const secBreed = secondaryColor ? BUNNY_BREEDS[secondaryColor] : breed;
  const isTwin = cartClass === 'twin_color' && Boolean(secondaryColor);
  const isRainbow = cartClass === 'rainbow';
  const isDoubleDecker = cartClass === 'double_decker';
  const isMicro = capacity <= 2;
  const isMini = capacity === 4;

  const floorY = 0.22;
  const bodyH = isMicro ? 0.42 : 0.45;
  const beltY = floorY + bodyH;
  const cabinH = isDoubleDecker ? 0.48 : isMicro ? 0.34 : 0.38;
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

  // =========================================================================
  // 1. PLUMP ROUNDED CHIBI LOWER CAR BODY (HOPSTOP BRAND KIT PANEL 08!)
  // =========================================================================
  // Recessed cozy milk-cream interior floor & crisp cocoa bottom pan
  parts.push(cartFlatBox(L * 0.88, 0.06, W * 0.86, 0, floorY - 0.02, 0, cocoaTop, cocoaBot));
  parts.push(cartFlatBox(L * 0.80, 0.055, W * 0.78, -L * 0.04, floorY + 0.02, 0, creamTop, creamBot));

  // Chunky Rounded Side Doors & Flared Fender Panels (85%+ pure pastel paint!)
  const wallThick = 0.14;
  const sideLen = isMini ? L * 0.84 : L * 0.88;
  const sideCenterX = isMini ? -L * 0.04 : -L * 0.02;

  [-1, 1].forEach(side => {
    const zSide = side * (W * 0.5 - wallThick * 0.48);
    if (isTwin) {
      parts.push(
        cartFlatBox(sideLen * 0.50, bodyH, wallThick + 0.04, sideCenterX + sideLen * 0.25, floorY + bodyH * 0.5, zSide, bodyTop, bodyBot)
      );
      parts.push(
        cartFlatBox(sideLen * 0.50, bodyH, wallThick + 0.04, sideCenterX - sideLen * 0.25, floorY + bodyH * 0.5, zSide, rearTop, rearBot)
      );
    } else {
      parts.push(
        cartFlatBox(sideLen, bodyH, wallThick + 0.04, sideCenterX, floorY + bodyH * 0.5, zSide, bodyTop, bodyBot)
      );
    }
    // Cute clean Milk-Cream lower rocker stripe & rounded door handle pill (12-tri flat boxes!)
    parts.push(
      cartFlatBox(sideLen * 0.62, 0.052, 0.036, sideCenterX, floorY + 0.09, side * (W * 0.5 + 0.015), creamTop, creamBot)
    );
    parts.push(
      cartFlatBox(0.14, 0.038, 0.04, sideCenterX + sideLen * 0.04, beltY - 0.10, side * (W * 0.5 + 0.02), creamTop, creamBot)
    );
  });

  // =========================================================================
  // 2. SCULPTED CHIBI FRONT HOOD, ROUND HEADLIGHTS, SMILE GRILLE & BUMPERS!
  // =========================================================================
  const hoodLen = isMini ? L * 0.34 : isMicro ? L * 0.32 : Math.min(0.68, L * 0.26);
  const hoodH = bodyH * 0.94;
  const hoodCenterX = L * 0.5 - hoodLen * 0.52;

  // Plump Rounded Pastel Bonnet Hood (`+X` nose)
  parts.push(
    cartPartBox(hoodLen, hoodH, W * 0.96, 0.11, hoodCenterX, floorY + hoodH * 0.5, 0, bodyTop, bodyBot)
  );
  // Subtle Milk-Cream Twin Bonnet Accent Stripes for extra storybook polish
  if (!isDoubleDecker) {
    [-W * 0.22, W * 0.22].forEach(sz => {
      parts.push(
        cartFlatBox(hoodLen * 0.72, 0.025, 0.055, hoodCenterX + 0.02, floorY + hoodH + 0.005, sz, creamTop, creamBot)
      );
    });
  }

  // Cute Rounded Milk-Cream Front & Rear Bumpers (12-tri mobile LOD!)
  parts.push(
    cartFlatBox(0.11, 0.11, W * 0.98, L * 0.5 + 0.03, floorY + 0.08, 0, creamTop, creamBot)
  );
  parts.push(
    cartFlatBox(0.11, 0.11, W * 0.98, -L * 0.5 - 0.03, floorY + 0.08, 0, creamTop, creamBot)
  );

  // Cute Chibi Front Pill Radiator Grille with subtle cocoa louvers
  const noseX = L * 0.5 + 0.005;
  parts.push(
    cartFlatBox(0.055, 0.145, W * 0.36, noseX, floorY + 0.22, 0, creamTop, creamBot)
  );
  [-0.032, 0.032].forEach(gy => {
    parts.push(
      cartFlatBox(0.04, 0.022, W * 0.26, noseX + 0.022, floorY + 0.22 + gy, 0, cocoaTop, cocoaBot)
    );
  });

  // Adorable Plump Round Headlights (Cream Bezel + Warm Butter-White Lens!)
  [-W * 0.33, W * 0.33].forEach(lz => {
    const ly = floorY + hoodH * 0.64;
    const bezel = new THREE.CylinderGeometry(0.095, 0.095, 0.085, 8);
    bezel.rotateZ(Math.PI * 0.5);
    bezel.translate(noseX - 0.01, ly, lz);
    parts.push(bakeVertexColorGradient(bezel, creamTop, creamBot, true));

    const lens = new THREE.CylinderGeometry(0.072, 0.072, 0.05, 8);
    lens.rotateZ(Math.PI * 0.5);
    lens.translate(noseX + 0.032, ly, lz);
    lampParts.push(bakeVertexColorGradient(lens, '#FFFCE5', '#FFE57A', false));
  });

  // Plump Rounded Rear Trunk Cowl + Twin Rosy Taillights + Cute Milk-Cream Plate
  const rearLen = isMini ? 0.24 : 0.22;
  parts.push(
    cartFlatBox(rearLen, bodyH * 0.98, W * 0.96, -L * 0.5 + rearLen * 0.5, floorY + bodyH * 0.49, 0, rearTop, rearBot)
  );
  parts.push(
    cartFlatBox(0.04, 0.11, W * 0.28, -L * 0.5 - 0.012, floorY + 0.21, 0, creamTop, creamBot)
  );
  [-W * 0.34, W * 0.34].forEach(tz => {
    const tailBezel = new THREE.CylinderGeometry(0.068, 0.068, 0.06, 8);
    tailBezel.rotateZ(Math.PI * 0.5);
    tailBezel.translate(-L * 0.5 - 0.005, floorY + bodyH * 0.62, tz);
    parts.push(bakeVertexColorGradient(tailBezel, creamTop, creamBot, true));

    const ruby = new THREE.CylinderGeometry(0.052, 0.052, 0.04, 8);
    ruby.rotateZ(Math.PI * 0.5);
    ruby.translate(-L * 0.5 - 0.032, floorY + bodyH * 0.62, tz);
    lampParts.push(bakeVertexColorGradient(ruby, '#FF6E8D', '#E03E62', false));
  });

  // Cute Round Side Mirrors on Mini-Cars & Vans!
  if (!isDoubleDecker) {
    [-1, 1].forEach(side => {
      const mX = hoodCenterX - hoodLen * 0.42;
      parts.push(
        cartFlatBox(0.09, 0.09, 0.12, mX, beltY + 0.06, side * (W * 0.53), bodyTop, bodyBot)
      );
    });
  }

  // =========================================================================
  // 3. PANEL-08 CHIBI GREENHOUSE CABIN, SKY-CREAM WINDSHIELD & OPEN SUNROOF!
  // =========================================================================
  const cabFrontX = isMini ? L * 0.19 : isMicro ? L * 0.18 : L * 0.31;
  const cabRearX = -L * 0.44;
  const cabLen = Math.max(0.58, cabFrontX - cabRearX);
  const cabMidX = (cabFrontX + cabRearX) * 0.5;
  const cabW = W * 0.88;

  // Slanted Glossy Sky-Cream Front Windshield + Diagonal Pure-White Reflection Bar!
  const wsH = cabinH * 0.94;
  const wsTilt = isMini || isMicro ? 0.32 : 0.18;
  const wsMidY = beltY + wsH * 0.48;
  const wsFrame = new THREE.BoxGeometry(0.085, wsH + 0.05, cabW + 0.02);
  wsFrame.rotateZ(wsTilt);
  wsFrame.translate(cabFrontX, wsMidY, 0);
  parts.push(bakeVertexColorGradient(wsFrame, bodyTop, bodyBot, true));

  const wsGlass = new THREE.BoxGeometry(0.092, wsH * 0.78, cabW * 0.82);
  wsGlass.rotateZ(wsTilt);
  wsGlass.translate(cabFrontX + 0.014, wsMidY + 0.01, 0);
  parts.push(bakeVertexColorGradient(wsGlass, glassTop, glassBot, true));

  // Crisp Storybook Twin Diagonal White Reflection Streaks on Windshield (Panel 08 signature!)
  [-0.14, 0.10].forEach((sz, idx) => {
    const streak = new THREE.BoxGeometry(0.03, wsH * 0.62, idx === 0 ? 0.085 : 0.042);
    streak.rotateX(0.32);
    streak.rotateZ(wsTilt);
    streak.translate(cabFrontX + 0.052, wsMidY + 0.01, sz);
    parts.push(bakeVertexColorGradient(streak, glassShine, '#E6F7FF', true));
  });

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
  const sideWinLen = Math.max(0.38, cabLen - 0.16);
  [-1, 1].forEach(side => {
    const zCab = side * (cabW * 0.5 - 0.045);
    // Low glossy sky-cream side windows (inset between A & C pillars so bunnies pop above!)
    parts.push(
      cartFlatBox(sideWinLen, cabinH * 0.56, 0.075, cabMidX, beltY + cabinH * 0.36, zCab, glassTop, glassBot)
    );
    // Side pastel roof rail beams framing the wide open panoramic sunroof!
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
    // Cute Milk-Cream Roof Trim Molding on top of the cabin rim!
    parts.push(
      cartFlatBox(cabLen * 0.94, 0.04, 0.075, cabMidX, roofY + 0.03, zCab, creamTop, creamBot)
    );
    // Mid B-pillar on Vans & Buses
    if (capacity >= 6) {
      parts.push(
        cartFlatBox(0.085, cabinH * 0.88, 0.09, cabMidX, beltY + cabinH * 0.44, zCab, isTwin ? creamTop : bodyTop, isTwin ? creamBot : bodyBot)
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

  // Double-Decker Sightseeing Bus Upper Deck!
  if (isDoubleDecker) {
    parts.push(
      cartFlatBox(cabLen * 0.96, 0.08, cabW + 0.04, cabMidX, roofY + 0.04, 0, creamTop, creamBot)
    );
    [-1, 1].forEach(side => {
      parts.push(
        cartFlatBox(cabLen * 0.94, 0.24, 0.085, cabMidX, roofY + 0.18, side * (cabW * 0.46), bodyTop, bodyBot)
      );
      parts.push(
        cartFlatBox(cabLen * 0.96, 0.042, 0.095, cabMidX, roofY + 0.31, side * (cabW * 0.46), creamTop, creamBot)
      );
    });
    parts.push(
      cartFlatBox(0.10, 0.26, cabW, cabFrontX - 0.04, roofY + 0.18, 0, bodyTop, bodyBot)
    );
    parts.push(
      cartFlatBox(0.10, 0.26, cabW, cabRearX + 0.04, roofY + 0.18, 0, rearTop, rearBot)
    );
  }

  // =========================================================================
  // 4. PLUSH MILK-CREAM SEATS (POSITIONED SO BUNNIES POP OUT THE SUNROOF!)
  // =========================================================================
  const seatSockets: THREE.Vector3[] = [];
  const cushionY = floorY + 0.19;

  const addPlushCarSeat = (pos: THREE.Vector3, useSecondary: boolean, scaleX = 0.90) => {
    const b = useSecondary ? secBreed : breed;
    parts.push(
      cartFlatBox(0.32 * scaleX, 0.12, 0.32, pos.x, pos.y, pos.z, creamTop, '#F2E3C6')
    );
    parts.push(
      cartFlatBox(0.09, 0.24, 0.30, pos.x - 0.13 * scaleX, pos.y + 0.13, pos.z, creamTop, b.lightHex, 0.14)
    );
  };

  if (capacity === 2) {
    [-1, 1].forEach(side => {
      const pos = new THREE.Vector3(-0.10, cushionY, side * 0.21);
      seatSockets.push(pos);
      addPlushCarSeat(pos, false, 0.86);
    });
  } else if (isDoubleDecker) {
    [cushionY, roofY + 0.16].forEach(deckY => {
      for (let r = 0; r < 3; r++) {
        const sx = cabRearX + 0.36 + (r / 2) * (cabLen - 0.72);
        [-1, 1].forEach(side => {
          const pos = new THREE.Vector3(sx, deckY, side * (cabW * 0.23));
          seatSockets.push(pos);
          addPlushCarSeat(pos, false, 0.84);
        });
      }
    });
  } else {
    const rows = Math.ceil(capacity / 2);
    for (let r = 0; r < rows; r++) {
      const t = rows === 1 ? 0.5 : r / (rows - 1);
      const sx = cabRearX + 0.30 + t * Math.max(0.20, cabLen - 0.62);
      [-1, 1].forEach(side => {
        if (seatSockets.length < capacity) {
          const idx = seatSockets.length;
          const pos = new THREE.Vector3(sx, cushionY, side * (cabW * 0.23));
          seatSockets.push(pos);
          const useSec =
            cartClass === 'twin_color' && primaryHalfCap !== undefined && idx >= primaryHalfCap;
          addPlushCarSeat(pos, useSec, rows >= 4 ? 0.78 : 0.88);
        }
      });
    }
  }

  // =========================================================================
  // 5. CRISP HOPSTOP DIRECTIONAL ARROW BADGE ON BONNET / ROOF FRONT!
  // =========================================================================
  const arrowScale = isMicro ? 0.86 : capacity >= 10 ? 1.12 : 1.00;
  const arrowX = isDoubleDecker ? cabFrontX - 0.10 : hoodCenterX + 0.02;
  const arrowY = isDoubleDecker ? roofY + 0.35 : floorY + hoodH + 0.04;
  appendRefinedArrowCrest(parts, arrowX, arrowY, 0, arrowScale);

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
    case 'trolley':
      return { length: 2.58, width: 1.10 };
    case 'twin_color':
      return { length: 2.66, width: 1.12 };
    case 'wagon':
      return { length: 3.42, width: 1.15 };
    case 'double_decker':
      return { length: 3.55, width: 1.28 };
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

  const dropShadow = new THREE.Mesh(shadowQuadGeo, getSoftContactShadowMaterial());
  dropShadow.scale.set(L * 1.36, 1, W * 1.38);
  dropShadow.position.y = 0.014;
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
  const xAxles =
    cart.capacity <= 2
      ? [-L * 0.25, L * 0.25]
      : cart.capacity >= 10
        ? [-L * 0.33, L * 0.33]
        : [-L * 0.30, L * 0.30];
  const axleGeo = getAxleWheelPairGeometry(theme.wheelStyle, W * 0.50);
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

    const bunny = createBunnyMesh3D(seatColor, worldTierIndex, {
      seated: true,
      scale: 0.66,
      species: pickRabbitSpecies(seatColor, cart.id * 31 + idx * 17)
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

  const xAxles =
    cart.capacity <= 2
      ? [-L * 0.25, L * 0.25]
      : cart.capacity >= 10
        ? [-L * 0.33, L * 0.33]
        : [-L * 0.30, L * 0.30];
  const axleGeo = getAxleWheelPairGeometry(theme.wheelStyle, W * 0.50);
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

  private readonly maxShadows = 320;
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
      getSoftContactShadowMaterial(),
      this.maxShadows
    );
    this.shadowInst.count = 0;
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

    const iceGeo = new RoundedBoxGeometry(2.14, 0.98, 1.28, 1, 0.08);
    iceGeo.translate(0, 0.72, 0);
    this.iceInst = new THREE.InstancedMesh(
      iceGeo,
      getCozyGlassMaterial('#A5ECFF', 0.46),
      this.maxIce
    );
    this.iceInst.count = 0;
    this.iceInst.frustumCulled = false;
    this.iceInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const vineParts = [-0.22, 0.22].map(vx =>
      cartFlatBox(0.11, 0.70, 1.24, vx * 1.92, 0.50, 0, '#4E8C57', '#315C38')
    );
    this.vineInst = new THREE.InstancedMesh(
      mergeGeometries(vineParts, false),
      getCozyVertexColorMaterial(0.66),
      this.maxVine
    );
    this.vineInst.count = 0;
    this.vineInst.frustumCulled = false;
    this.vineInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const kRing = bakeVertexColorGradient(new THREE.TorusGeometry(0.22, 0.07, 6, 10), '#FFE066', '#F59F00');
    const kShaft = bakeVertexColorGradient(
      new THREE.CylinderGeometry(0.055, 0.055, 0.42, 6).translate(0, -0.28, 0),
      '#FFE066',
      '#F59F00'
    );
    this.keyInst = new THREE.InstancedMesh(
      mergeGeometries([kRing, kShaft], false),
      getCozyVertexColorMaterial(0.66),
      this.maxKey
    );
    this.keyInst.count = 0;
    this.keyInst.frustumCulled = false;
    this.keyInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const gateGeo = new RoundedBoxGeometry(0.16, 0.22, 1.54, 1, 0.04);
    gateGeo.translate(1.12, 0.48, 0);
    this.gateInst = new THREE.InstancedMesh(
      gateGeo,
      getCozyToyMaterial('#EF233C', 0.12),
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

    // Priority Emergency Siren Roof Lightbar (White Mount Bar + Alternating Flashing Red/Blue Beacons!)
    const barBase = cartFlatBox(0.28, 0.10, 0.74, 0, 0, 0, '#FFFFFF', '#E6E2DC');
    const crossH = cartFlatBox(0.16, 0.04, 0.06, 0, 0.06, 0, '#FF2A55', '#D4123B');
    const crossV = cartFlatBox(0.06, 0.04, 0.16, 0, 0.06, 0, '#FF2A55', '#D4123B');
    this.emergencyBarInst = new THREE.InstancedMesh(
      mergeGeometries([barBase, crossH, crossV], false),
      getCozyVertexColorMaterial(0.5),
      this.maxEmergency
    );
    this.emergencyBarInst.count = 0;
    this.emergencyBarInst.frustumCulled = false;
    this.emergencyBarInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const redBulbGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.16, 8);
    redBulbGeo.translate(0, 0.10, -0.22);
    this.emergencyRedInst = new THREE.InstancedMesh(
      redBulbGeo,
      new THREE.MeshBasicMaterial({ color: 0xff2244 }),
      this.maxEmergency
    );
    this.emergencyRedInst.count = 0;
    this.emergencyRedInst.frustumCulled = false;
    this.emergencyRedInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const blueBulbGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.16, 8);
    blueBulbGeo.translate(0, 0.10, 0.22);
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

  private getOrCreateBucket(
    key: string,
    geometry: THREE.BufferGeometry
  ): CartBucket {
    const existing = this.buckets.get(key);
    if (existing) return existing;

    const capacity = 96;
    const inst = new THREE.InstancedMesh(geometry, this.cartMat, capacity);
    inst.count = 0;
    inst.castShadow = this.rtxMode;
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
    // Integer cache signature -> ZERO array/string/object allocations on steady-state frames!
    const colBit = CART_COLOR_BIT[cart.color] ?? 0;
    const secBit = cart.secondaryColor ? (CART_COLOR_BIT[cart.secondaryColor] ?? 0) : 0;
    const sig = (worldTierIndex << 14) | (starLevel << 11) | (cart.capacity << 6) | (colBit << 3) | secBit;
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

    const baseScale = cart.length / binding.canonL;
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

    // Soft contact shadow quad directly under the car (1 draw call for all 220 cars!)
    if (this.shadowCount < this.maxShadows) {
      this.tmpPos.set(x, 0.015, z);
      this.tmpEuler.set(0, yawRad, 0, 'YXZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(binding.canonL * renderScale * 1.32, 1, binding.canonW * renderScale * 1.34);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      const sIdx = this.shadowCount++;
      if (writeInstMatrixDirty(this.shadowInst, sIdx, this.tmpMat)) {
        if (sIdx < this.shadowDirtyMin) this.shadowDirtyMin = sIdx;
        if (sIdx > this.shadowDirtyMax) this.shadowDirtyMax = sIdx;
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
      b.inst.castShadow = enabled;
      b.inst.receiveShadow = enabled;
    });
    this.mysteryInst.material = this.cartMat;
    this.mysteryInst.castShadow = enabled;
    this.mysteryInst.receiveShadow = enabled;
    this.rotatorInst.material = badgeMat;
    this.rotatorInst.castShadow = enabled;
    this.emergencyBarInst.material = badgeMat;
    this.emergencyBarInst.castShadow = enabled;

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
