import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BunnyColor } from '../../core/types';
import { BunnyEvolutionTier, getBunnyEvolutionTier } from '../../core/upgradeBonuses';
import {
  ALL_BUNNY_COLORS,
  ALL_RABBIT_SPECIES_IDS,
  BUNNY_BREEDS,
  RABBIT_SPECIES_CATALOG,
  RabbitSpeciesId
} from '../../themes/WorldThemeRegistry';
import { weldGeometry } from '../cartoon/CartoonShading';
import { useAnalyticSky } from '../ultra/UltraMaterials';
import {
  bakeVertexColorGradient,
  getCatSnackToonGradientMap,
  getCozyVertexColorMaterial,
  getSoftContactShadowMaterial,
  getVelvetFurNormalMap
} from '../shaders/CozyToyMaterial';
import { getRabbitGroomedFurPbr } from '../shaders/PhotorealPbrTextures';

export type { RabbitSpeciesId };
export type BunnyEarVariant = 'lop' | 'alt';

/** Shared clock uniform driving GPU skeletal bunny motion & staggered eyelid-blinking across all 3D rabbits! */
export const rabbitSoulUniforms = {
  uTime: { value: 0 }
};

/**
 * Shared GPU Procedural Rabbit Skeleton Vertex Deformation GLSL:
 * Animates EVERY rabbit's breathing belly, alternating running paws, wagging cotton tail,
 * expressive looking/tilting head, AND follow-through bouncing upright & lop ears
 * identically across both the velvet coat pass AND the cocoa ink outline pass (0 outline slip!).
 */
const RABBIT_VERTEX_ANIM_DECLARATIONS = `
uniform float uTime;
attribute vec4 aEarRig;
#ifdef USE_INSTANCING
  attribute vec4 aBunnyAnim;
#endif
`;

const RABBIT_VERTEX_ANIM_BODY = `
  #ifdef USE_INSTANCING
    vec4 bAnim = aBunnyAnim;
  #else
    // Studio 3D Showroom turntable pose: lively airy lop-ear flutter + gentle curious head look!
    vec4 bAnim = vec4(0.35, 0.36, 1.0, 0.68);
  #endif
  float bPhase = bAnim.x;
  float bStride = bAnim.y;
  float bEarEnergy = bAnim.z;
  float bLook = bAnim.w;

  // Exact Blender-baked per-vertex skeletal rigging weights (COLOR_0 -> aEarRig)!
  // x = upright ear only (0 on skull/hat/props), y = lop ear only (0 on cheeks/mane), z = head + ears + crown props
  float upEarW = aEarRig.x;
  float lopEarW = aEarRig.y;
  float headW = aEarRig.z;

  float fastBeat = sin(uTime * 9.5 + bPhase);
  float slowBeat = sin(uTime * 2.3 + bPhase * 1.2);
  float earLagWave = sin(uTime * 9.5 + bPhase - 0.95);
  float breezeWave = sin(uTime * 3.8 + bPhase * 0.7);

  // 1. TRUE HINGED FLOPPY-EAR "TAI BAY" WING ANIMATION (Strictly lop ears; 0.000mm cheek/face warp!)
  // Applied in head-local space BEFORE head tilt so ear root stays 100% locked to the crown socket!
  if (lopEarW > 0.001) {
    float lopSide = position.z >= 0.0 ? 1.0 : -1.0;
    vec3 lopHinge = vec3(0.005, 0.595, lopSide * 0.145);
    vec3 ld = transformed - lopHinge;
    // Outward & upward plush wing lift ("tai bay") on every hop + gentle breezy float while idle!
    float hopLift = (0.24 + 0.28 * earLagWave) * bStride;
    float idleFlutter = (0.10 + 0.14 * breezeWave) * bEarEnergy;
    float wingAng = clamp(lopEarW * (hopLift + idleFlutter), -0.02, 0.58);
    float ca = cos(wingAng);
    float sa = sin(wingAng);
    // Rigid length-preserving rotation in (Y, Z) outward & upward around crown hinge X-axis!
    float ny = ld.y * ca + lopSide * ld.z * sa;
    float nz = -lopSide * ld.y * sa + ld.z * ca;
    // Soft backward wind-stream trail when hopping/running!
    float windDrag = lopEarW * (0.048 * bStride + 0.022 * max(0.0, earLagWave) * bEarEnergy);
    transformed.x = lopHinge.x + ld.x - windDrag;
    transformed.y = lopHinge.y + ny;
    transformed.z = lopHinge.z + nz;
  }

  // 2. TRUE HINGED UPRIGHT-EAR FLEX (Strictly upright ears; 0.000mm forehead/skull/hat warp!)
  if (upEarW > 0.001) {
    float upSide = position.z >= 0.0 ? 1.0 : -1.0;
    vec3 upHinge = vec3(0.015, 0.618, upSide * 0.088);
    vec3 ud = transformed - upHinge;
    float backAng = upEarW * (earLagWave * (0.26 * bStride + 0.12 * bEarEnergy) + 0.10 * bStride);
    float flareAng = upEarW * (0.06 * breezeWave * bEarEnergy + 0.06 * bStride);
    float cb = cos(backAng);
    float sb = sin(backAng);
    float nx = ud.x * cb - ud.y * sb;
    float ny = ud.x * sb + ud.y * cb;
    transformed.x = upHinge.x + nx;
    transformed.y = upHinge.y + ny;
    transformed.z = upHinge.z + ud.z + upSide * flareAng * max(0.0, ud.y);
  }

  // 3. Soft Cozy Breathing Belly Pulse (strictly lower torso, never head or ears!)
  float bodyOnly = 1.0 - headW;
  float bellyMask = bodyOnly * smoothstep(0.08, 0.20, transformed.y) * (1.0 - smoothstep(0.32, 0.42, transformed.y));
  transformed.xz *= 1.0 + bellyMask * slowBeat * 0.028;

  // 4. Crisp Alternating Gallop / Running Paws (strictly y < 0.175 on body!)
  float pawMask = bodyOnly * (1.0 - smoothstep(0.08, 0.175, transformed.y));
  if (pawMask > 0.001 && bStride > 0.01) {
    float frontBack = transformed.x >= 0.0 ? 1.0 : -1.0;
    float kick = fastBeat * frontBack * bStride;
    transformed.x += pawMask * kick * 0.085;
    transformed.y += pawMask * max(0.0, kick) * 0.052;
  }

  // 5. Expressive Head Nod & Curious Tilt (rigid-preserving cos/sin around neck pivot using exact headW!)
  if (headW > 0.001) {
    vec3 neckPivot = vec3(0.025, 0.35, 0.0);
    vec3 rel = transformed - neckPivot;
    float hYaw = slowBeat * 0.18 * bLook * headW;
    float hPitch = fastBeat * (0.07 * bStride + 0.04 * bEarEnergy) * headW;
    float cy = cos(hYaw);
    float sy = sin(hYaw);
    float rx = rel.x * cy + rel.z * sy;
    float rz = -rel.x * sy + rel.z * cy;
    float cp = cos(hPitch);
    float sp = sin(hPitch);
    float fx = rx * cp - rel.y * sp;
    float fy = rx * sp + rel.y * cp;
    transformed = neckPivot + vec3(fx, fy, rz);
  }
`;

const SIGNATURE_SPECIES_BY_COLOR: Record<BunnyColor, RabbitSpeciesId> = {
  red: 'holland_lop',
  yellow: 'lionhead',
  purple: 'angora',
  blue: 'dutch',
  green: 'netherland_dwarf',
  orange: 'papillon_spot'
};

const WEIGHTED_MIX_POOL: RabbitSpeciesId[] = [
  'holland_lop',
  'holland_lop',
  'lionhead',
  'angora',
  'lion_lop',
  'lion_lop',
  'fuzzy_lop',
  'half_lop',
  'half_lop',
  'dutch',
  'netherland_dwarf',
  'papillon_spot'
];

export function pickRabbitSpecies(color: BunnyColor, seed: number): RabbitSpeciesId {
  const h = ((seed * 2654435761) ^ (ALL_BUNNY_COLORS.indexOf(color) * 374761393)) >>> 0;
  if (h % 100 < 38) {
    return SIGNATURE_SPECIES_BY_COLOR[color];
  }
  return WEIGHTED_MIX_POOL[(h >>> 8) % WEIGHTED_MIX_POOL.length];
}

export function pickBunnyEarVariant(seed: number): BunnyEarVariant {
  const hash = ((seed * 2654435761) >>> 0) % 100;
  return hash < 74 ? 'lop' : 'alt';
}

/** Coats sit a touch softer than the raw breed colour so a crowd of bunnies does not glow neon. */
function softCoat(hex: string): THREE.Color {
  return new THREE.Color(hex).lerp(new THREE.Color('#FFE6D4'), 0.13);
}

const linearCoatColors: Record<BunnyColor, THREE.Color> = {
  red: softCoat(BUNNY_BREEDS.red.coatHex),
  blue: softCoat(BUNNY_BREEDS.blue.coatHex),
  yellow: softCoat(BUNNY_BREEDS.yellow.coatHex),
  green: softCoat(BUNNY_BREEDS.green.coatHex),
  purple: softCoat(BUNNY_BREEDS.purple.coatHex),
  orange: softCoat(BUNNY_BREEDS.orange.coatHex)
};

const speciesGeometryMap = new Map<RabbitSpeciesId, THREE.BufferGeometry>();
const showroomHqGeometryMap = new Map<RabbitSpeciesId, THREE.BufferGeometry>();
let sharedInstancedCoatMat: THREE.MeshToonMaterial | null = null;
let sharedRtxInstancedCoatMat: THREE.MeshPhysicalMaterial | null = null;
let sharedRabbitOutlineMat: THREE.MeshBasicMaterial | null = null;
let sharedAccessoryMat: THREE.MeshPhysicalMaterial | null = null;
let sharedAccessoryToonMat: THREE.MeshToonMaterial | null = null;
let fallbackWhiteDataTex: THREE.DataTexture | null = null;
const singleCoatMatByColor = new Map<BunnyColor, THREE.Material>();
const evolutionAccessoryGeoCache = new Map<1 | 2 | 3, THREE.BufferGeometry>();

function getFallbackFurTex(): THREE.Texture {
  const furPbr = getRabbitGroomedFurPbr();
  if (furPbr?.map) return furPbr.map;
  if (!fallbackWhiteDataTex) {
    fallbackWhiteDataTex = new THREE.DataTexture(new Uint8Array([235, 232, 226, 255]), 1, 1);
    fallbackWhiteDataTex.needsUpdate = true;
  }
  return fallbackWhiteDataTex;
}

/**
 * Shared Glossy Enameled Gold & Velvet Material for 3D Bunny Evolution Gear
 * (Golden Bell Collar, Blooming Spring Flower Garland, Royal Jeweled Crown & Velvet Cape),
 * synchronized 1:1 with the GPU skeletal bunny animation (`RABBIT_VERTEX_ANIM_BODY`)!
 */
function getBunnyEvolutionAccessoryMaterial(): THREE.MeshPhysicalMaterial {
  if (sharedAccessoryMat) return sharedAccessoryMat;
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.24,
    metalness: 0.28,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    envMapIntensity: 0.95
  });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = rabbitSoulUniforms.uTime;
    shader.vertexShader =
      RABBIT_VERTEX_ANIM_DECLARATIONS +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         ${RABBIT_VERTEX_ANIM_BODY}`
      );
  };
  mat.customProgramCacheKey = () => 'hopstop-bunny-evo-accessory-pbr-v1';
  sharedAccessoryMat = mat;
  return mat;
}

const FUR_LAYERS = 5;
let sharedFurMat: THREE.MeshStandardMaterial | null = null;

/** Stacks slightly inflated copies of the coat; the fragment shader keeps only strands, giving real pile. */
function buildFurShellGeometry(base: THREE.BufferGeometry): THREE.BufferGeometry {
  const src = base.index ? base.toNonIndexed() : base;
  const names = ['position', 'normal', 'uv', 'aEarRig'].filter(n => src.attributes[n]);
  const count = src.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const name of names) {
    const attr = src.attributes[name];
    const data = new Float32Array(count * attr.itemSize * FUR_LAYERS);
    for (let l = 0; l < FUR_LAYERS; l++) {
      for (let i = 0; i < count * attr.itemSize; i++) {
        const v = Math.floor(i / attr.itemSize);
        data[l * count * attr.itemSize + i] = attr.getComponent(v, i % attr.itemSize);
      }
    }
    out.setAttribute(name, new THREE.BufferAttribute(data, attr.itemSize));
  }
  const layer = new Float32Array(count * FUR_LAYERS);
  for (let l = 0; l < FUR_LAYERS; l++) layer.fill((l + 1) / FUR_LAYERS, l * count, (l + 1) * count);
  out.setAttribute('aFurLayer', new THREE.BufferAttribute(layer, 1));
  return weldGeometry(out);
}

function createFurMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map, roughness: 0.92, metalness: 0, envMapIntensity: 0.8 });
  applyRabbitCoatTintShaderPatch(mat, new THREE.Color(0xffffff), 'ultra-rabbit-fur-v1', 0.2, true);
  const patchCoat = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    patchCoat(shader, renderer);
    shader.vertexShader =
      'attribute float aFurLayer;\nvarying float vFur;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `vFur = aFurLayer;
         // Pile lies back over the body and hangs a little at the tips.
         transformed += normalize( normal + vec3( -0.35, -0.15, 0.0 ) ) * aFurLayer * 0.030 * ( 1.0 - step( 0.85, aEarRig.w ) );
         transformed.y -= aFurLayer * aFurLayer * 0.006;
         #include <project_vertex>`
      );
    shader.fragmentShader =
      'varying float vFur;\nfloat furHash( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) ); p += dot( p, p.yzx + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }\n' +
      shader.fragmentShader
        .replace(
          '#include <alphatest_fragment>',
          `if ( coatMask < 0.4 || vWhiskerFlag > 0.85 ) discard;
           {
             // Strands never get thinner than a pixel: density halves with distance instead of shimmering.
             vec3 q = vBunnyLocalPos * 150.0;
             float px = max( length( dFdx( q ) ), length( dFdy( q ) ) );
             q /= exp2( max( 0.0, ceil( log2( px * 1.1 ) ) ) );
             vec3 cell = floor( q );
             float len = furHash( cell );
             if ( len < vFur * 0.86 ) discard;
             float around = length( fract( q ) - 0.5 );
             if ( around > 0.78 - vFur * 0.42 ) discard;
             diffuseColor.rgb *= mix( 0.42, 1.16, vFur ) * ( 0.84 + 0.32 * furHash( cell + 7.0 ) );
           }`
        );
  };
  mat.customProgramCacheKey = () => 'ultra-rabbit-fur-v1';
  useAnalyticSky(mat);
  return mat;
}

/** Toon version of the accessory material for the default modes: matches the art style and skips clearcoat cost. */
function getBunnyEvolutionToonMaterial(): THREE.MeshToonMaterial {
  if (sharedAccessoryToonMat) return sharedAccessoryToonMat;
  const mat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    gradientMap: getCatSnackToonGradientMap()
  });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = rabbitSoulUniforms.uTime;
    shader.vertexShader =
      RABBIT_VERTEX_ANIM_DECLARATIONS +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         ${RABBIT_VERTEX_ANIM_BODY}`
      );
  };
  mat.customProgramCacheKey = () => 'cartoon-bunny-accessory-v1';
  sharedAccessoryToonMat = mat;
  return mat;
}

/**
 * Builds Unmistakable Sculpted 3D Bunny Evolution Accessories synchronized to head & body bones (`aEarRig`):
 * - Tier 1: Satin Silk Neckerchief Collar + Twin Bow Loops + Gleaming Golden Bell Pendant
 * - Tier 2: Tier 1 Collar + Blooming 3D Spring Rose & Leaf Garland Wreath circling the crown
 * - Tier 3: Sculpted 5-Point Jeweled Royal Golden Crown + Draped Royal Velvet Cape with Ermine Trim!
 */
export function getBunnyEvolutionAccessoryGeometry(tier: 1 | 2 | 3): THREE.BufferGeometry {
  const cached = evolutionAccessoryGeoCache.get(tier);
  if (cached) return cached;

  const parts: THREE.BufferGeometry[] = [];
  const headFlags: boolean[] = [];
  const pushPart = (g: THREE.BufferGeometry, attachToHead: boolean) => {
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
    if (!nonIdx.attributes.uv) {
      nonIdx.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nonIdx.attributes.position.count * 2), 2));
    }
    parts.push(nonIdx);
    headFlags.push(attachToHead);
  };

  // --- TIER 1+: SATIN RIBBON COLLAR + GOLDEN BELL PENDANT (Anchored to neck/torso!) ---
  const collarRing = new THREE.TorusGeometry(0.165, 0.024, 7, 18);
  collarRing.rotateX(Math.PI * 0.5);
  collarRing.rotateZ(0.14);
  collarRing.translate(0.032, 0.342, 0);
  pushPart(
    bakeVertexColorGradient(
      collarRing,
      tier >= 3 ? '#E03152' : '#FF7597',
      tier >= 3 ? '#8F122C' : '#C9385E',
      true
    ),
    false
  );

  // Cute front bow loops + golden bell hanging cleanly at chest front (`x = +0.20, y = 0.31`)
  [-1, 1].forEach(side => {
    const bowLoop = new THREE.SphereGeometry(0.036, 7, 5);
    bowLoop.scale(0.65, 0.85, 1.38);
    bowLoop.translate(0.195, 0.328, side * 0.044);
    pushPart(bakeVertexColorGradient(bowLoop, tier >= 3 ? '#FF4D73' : '#FF96B0', '#B5244A', true), false);
  });
  const goldBell = new THREE.SphereGeometry(0.038, 10, 8);
  goldBell.translate(0.208, 0.296, 0);
  pushPart(bakeVertexColorGradient(goldBell, '#FFF4A8', '#D98E14', true), false);
  const bellBand = new THREE.TorusGeometry(0.036, 0.008, 5, 12);
  bellBand.rotateX(Math.PI * 0.5);
  bellBand.translate(0.208, 0.296, 0);
  pushPart(bakeVertexColorGradient(bellBand, '#FFE066', '#B8720E', true), false);

  // --- TIER 2: BLOOMING 3D SPRING FLOWER GARLAND WREATH (Rides smoothly with head!) ---
  if (tier === 2) {
    const vine = new THREE.TorusGeometry(0.132, 0.014, 6, 18);
    vine.rotateX(Math.PI * 0.5);
    vine.rotateZ(-0.18);
    vine.translate(0.068, 0.608, 0);
    pushPart(bakeVertexColorGradient(vine, '#8CE864', '#3D8430', true), true);

    const roseCols: Array<[string, string]> = [
      ['#FFE0EC', '#FF5C8D'],
      ['#FFF6B0', '#F5AD28'],
      ['#FFFFFF', '#FFD8E6'],
      ['#E4D0FF', '#9D6BFF'],
      ['#FFD0B0', '#F26B4E']
    ];
    for (let f = 0; f < 7; f++) {
      const a = -Math.PI * 0.65 + (f / 6) * Math.PI * 1.30;
      const fx = 0.068 + Math.cos(a) * 0.136;
      const fz = Math.sin(a) * 0.136;
      const fy = 0.614 + Math.cos(a) * 0.018;
      const [cTop, cBot] = roseCols[f % roseCols.length];
      // 4 sculpted mini rose petals + golden heart + green leaf
      const bud = new THREE.SphereGeometry(0.036, 7, 5);
      bud.scale(1.0, 0.72, 1.0);
      bud.translate(fx, fy + 0.012, fz);
      pushPart(bakeVertexColorGradient(bud, cTop, cBot, true), true);
      const heart = new THREE.SphereGeometry(0.016, 5, 4);
      heart.translate(fx, fy + 0.026, fz);
      pushPart(bakeVertexColorGradient(heart, '#FFF4A0', '#E59618', true), true);
      const leaf = new THREE.ConeGeometry(0.022, 0.056, 4);
      leaf.rotateZ(-Math.PI * 0.35);
      leaf.rotateY(-a + 0.6);
      leaf.translate(fx, fy + 0.004, fz);
      pushPart(bakeVertexColorGradient(leaf, '#9CF072', '#449234', true), true);
    }
  }

  // --- TIER 3: JEWELED 5-POINT ROYAL GOLDEN CROWN + VELVET ROYAL CAPE WITH ERMINE TRIM! ---
  if (tier >= 3) {
    // 1. Gleaming 5-point Golden Crown perched proudly atop the forehead/crown (`headW = 1.0`)
    const cx = 0.062;
    const cy = 0.648;
    const band = new THREE.CylinderGeometry(0.098, 0.084, 0.058, 12);
    band.rotateZ(-0.16);
    band.translate(cx, cy, 0);
    pushPart(bakeVertexColorGradient(band, '#FFF6B8', '#D98C12', true), true);

    const velvetCap = new THREE.SphereGeometry(0.078, 10, 7);
    velvetCap.scale(1.0, 0.68, 1.0);
    velvetCap.translate(cx, cy + 0.032, 0);
    pushPart(bakeVertexColorGradient(velvetCap, '#F0385E', '#8F102B', true), true);

    const jewelCols = ['#FF3B6B', '#4CE0FF', '#64F09A', '#4CE0FF', '#FF3B6B'];
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      const sx = cx + Math.cos(a) * 0.082;
      const sz = Math.sin(a) * 0.082;
      const spike = new THREE.ConeGeometry(0.028, 0.086, 5);
      spike.translate(sx, cy + 0.064, sz);
      pushPart(bakeVertexColorGradient(spike, '#FFFAD0', '#E09614', true), true);

      const orb = new THREE.SphereGeometry(0.018, 6, 5);
      orb.translate(sx, cy + 0.112, sz);
      pushPart(bakeVertexColorGradient(orb, jewelCols[p], '#FFFFFF', true), true);
    }
    const topOrb = new THREE.SphereGeometry(0.024, 7, 6);
    topOrb.translate(cx, cy + 0.092, 0);
    pushPart(bakeVertexColorGradient(topOrb, '#FFF8C4', '#E59C18', true), true);

    // 2. Draped Royal Crimson Velvet Mantle Cape flowing down the bunny's back with white ermine trim!
    const cape = new THREE.CylinderGeometry(0.175, 0.245, 0.27, 12, 2, true, Math.PI * 0.56, Math.PI * 0.88);
    cape.rotateZ(0.24);
    cape.translate(-0.048, 0.228, 0);
    pushPart(bakeVertexColorGradient(cape, '#E63258', '#8B102C', true), false);

    // Snowy white ermine fur shoulder trim collar crowning the royal cape
    const ermine = new THREE.TorusGeometry(0.172, 0.032, 7, 16, Math.PI * 1.15);
    ermine.rotateX(Math.PI * 0.5);
    ermine.rotateY(Math.PI * 0.42);
    ermine.rotateZ(0.14);
    ermine.translate(0.015, 0.352, 0);
    pushPart(bakeVertexColorGradient(ermine, '#FFFFFF', '#EDE5D8', true), false);
  }

  // Stamp exact `aEarRig` per sub-part so head crowns nod cleanly and neck collars/capes hug the torso!
  parts.forEach((g, idx) => {
    const count = g.attributes.position.count;
    const rig = new Float32Array(count * 4);
    const hw = headFlags[idx] ? 1.0 : 0.0;
    for (let i = 0; i < count; i++) {
      rig[i * 4] = 0;
      rig[i * 4 + 1] = 0;
      rig[i * 4 + 2] = hw;
      rig[i * 4 + 3] = 0.5;
    }
    g.setAttribute('aEarRig', new THREE.BufferAttribute(rig, 4));
  });

  const merged = mergeGeometries(parts, false);
  merged.computeBoundingSphere();
  evolutionAccessoryGeoCache.set(tier, merged);
  return merged;
}
const pendingListeners: Array<() => void> = [];
const pendingShowroomListeners: Array<() => void> = [];
let assetsLoadStarted = false;
let assetsLoaded = false;
let showroomHqLoadStarted = false;
let showroomHqLoaded = false;

/**
 * Normal-extruded Inverted-Hull Warm Cocoa Ink Outline (`#4B2E1E`)
 * synchronized 1:1 with the GPU skeletal rabbit animation!
 */
export function getRabbitOutlineMaterial(): THREE.MeshBasicMaterial {
  if (sharedRabbitOutlineMat) return sharedRabbitOutlineMat;
  const mat = new THREE.MeshBasicMaterial({
    color: 0x6a3f31,
    side: THREE.BackSide
  });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = rabbitSoulUniforms.uTime;
    shader.vertexShader =
      RABBIT_VERTEX_ANIM_DECLARATIONS +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `vec3 transformed = vec3( position );
         ${RABBIT_VERTEX_ANIM_BODY}
         transformed += normalize( normal + vec3(1e-5) ) * 0.017 * ( 1.0 - step( 0.85, aEarRig.w ) );`
      );
  };
  mat.customProgramCacheKey = () => 'hopstop-rabbit-ink-outline-anim-v4';
  sharedRabbitOutlineMat = mat;
  return mat;
}

/**
 * Matte Velvet-Plush Shader + GPU Skeletal Animation + Selective Coat Tint + Real-Time Eyelid Blinking!
 * Supports both Cat Snack Bar Cel-Toon (`MeshToonMaterial`) and RTX Ultra Backlit Velvet (`MeshPhysicalMaterial`)!
 */
function applyRabbitCoatTintShaderPatch(
  mat: THREE.MeshToonMaterial | THREE.MeshPhysicalMaterial,
  coatColor: THREE.Color,
  cacheTag: string,
  rimStrength = 0.14,
  rtxPlushMode = false
): void {
  mat.onBeforeCompile = shader => {
    shader.uniforms.uCoatColor = { value: coatColor };
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.uniforms.uTime = rabbitSoulUniforms.uTime;
    shader.uniforms.uFurDetailMap = { value: getFallbackFurTex() };

    shader.vertexShader =
      RABBIT_VERTEX_ANIM_DECLARATIONS +
      'varying vec3 vBunnyLocalPos;\nvarying vec3 vBunnyLocalNormal;\nvarying float vBlinkSeed;\nvarying float vWhiskerFlag;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vBunnyLocalPos = position;
         vBunnyLocalNormal = normalize( normal + vec3( 1e-5 ) );
         vWhiskerFlag = aEarRig.w;
         ${RABBIT_VERTEX_ANIM_BODY}
         #ifdef USE_INSTANCING
           vBlinkSeed = bPhase * 0.21 + float( gl_InstanceID ) * 0.371;
         #else
           vBlinkSeed = 0.25;
         #endif`
      );

    const rimChunk = rtxPlushMode
      ? `#include <emissivemap_fragment>
         vec3 nView = normalize(vNormal + vec3(1e-5));
         vec3 vDir = normalize(vViewPosition + vec3(1e-5));
         float ndotv = clamp(abs(dot(nView, vDir)), 0.0, 1.0);
         // Pixar-Grade Golden-Hour Backlit Peach-Fuzz Velvet Rim + Dual-Catchlight Liquid-Glass Eyes!
         float velvetRim = pow(max(0.0001, 1.0 - ndotv), 2.15);
         float fuzzTex = mix(0.88, 1.14, bunnyFurStrand);
         vec3 furHalo = diffuseColor.rgb * vec3(1.18, 1.09, 0.86) * (0.060 + velvetRim * 0.26 * fuzzTex) * (1.0 - bunnyEyeGloss);
         // Warm translucent rose subsurface glow inside pink nose & soft inner ears!
         vec3 pinkSub = vec3(1.0, 0.48, 0.56) * bunnyPinkSoft * 0.18;
         // Crisp sunlit dual-catchlight specular glints on living liquid-glass bunny eyes!
         vec3 eyeHalf1 = normalize(normalize(vec3(0.42, 0.64, 0.64)) + vDir);
         vec3 eyeHalf2 = normalize(normalize(vec3(-0.36, 0.48, 0.78)) + vDir);
         float eyeSpark = (pow(max(0.0001, dot(nView, eyeHalf1)), 86.0) * 1.65 + pow(max(0.0001, dot(nView, eyeHalf2)), 48.0) * 0.48) * bunnyEyeGloss;
         totalEmissiveRadiance += furHalo + pinkSub + vec3(1.0, 0.99, 0.95) * eyeSpark;`
      : `#include <emissivemap_fragment>
         vec3 nView = normalize(vNormal + vec3(1e-5));
         vec3 vDir = normalize(vViewPosition + vec3(1e-5));
         float ndotv = clamp(abs(dot(nView, vDir)), 0.0, 1.0);
         // Crisp Warm Cocoa #4A2812 Fresnel silhouette ink rim + cheerful sunlit bounce!
         float inkEdge = 1.0 - smoothstep(0.13, 0.25, ndotv);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.060, 0.030), inkEdge * 0.72 * (1.0 - step(0.85, vWhiskerFlag)));
         float fuzz = smoothstep(0.66, 0.32, ndotv) * (1.0 - inkEdge) * clamp(nView.y * 0.65 + 0.35, 0.0, 1.0);
         totalEmissiveRadiance += diffuseColor.rgb * (0.075 * (1.0 - inkEdge)) + mix(diffuseColor.rgb, vec3(1.0, 0.95, 0.86), 0.4) * fuzz * 0.26;
         // One hard toon catchlight keeps the eyes alive.
         vec3 eyeHalf = normalize(normalize(vec3(0.42, 0.64, 0.64)) + vDir);
         totalEmissiveRadiance += vec3(1.0) * smoothstep(0.93, 0.955, dot(nView, eyeHalf)) * bunnyEyeGloss * 0.9;`;

    let frag =
      'uniform vec3 uCoatColor;\nuniform float uRimStrength;\nuniform float uTime;\nuniform sampler2D uFurDetailMap;\nvarying vec3 vBunnyLocalPos;\nvarying vec3 vBunnyLocalNormal;\nvarying float vBlinkSeed;\nvarying float vWhiskerFlag;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          '// vColor selectively applied via coatMask inside map_fragment'
        )
        .replace(
          '#include <map_fragment>',
          `float bunnyEyeGloss = 0.0;
           float bunnyPinkSoft = 0.0;
           float bunnyFurStrand = 0.85;
           #ifdef USE_MAP
             vec4 sampledDiffuseColor = texture2D( map, vMapUv );
             float coatMask = sampledDiffuseColor.a;
             vec3 targetCoat = uCoatColor;
             #if defined( USE_INSTANCING_COLOR ) || defined( USE_COLOR )
               targetCoat *= vColor;
             #endif

             ${
               rtxPlushMode
                 ? `// TRUE 3-AXIS TRI-PLANAR OBJECT-SPACE PLUSH VELVET MICRO-TEXTURE (Ultra only — 0 UV seams/stripes!)
             vec3 triW = pow( abs( normalize( vBunnyLocalNormal + vec3( 1e-5 ) ) ), vec3( 4.0 ) );
             triW /= max( triW.x + triW.y + triW.z, 1e-4 );
             float furScale = 4.6;
             float sXY = dot( texture2D( uFurDetailMap, vBunnyLocalPos.xy * furScale ).rgb, vec3( 0.3333 ) );
             float sYZ = dot( texture2D( uFurDetailMap, vBunnyLocalPos.yz * furScale ).rgb, vec3( 0.3333 ) );
             float sXZ = dot( texture2D( uFurDetailMap, vBunnyLocalPos.xz * furScale ).rgb, vec3( 0.3333 ) );
             bunnyFurStrand = sYZ * triW.x + sXZ * triW.y + sXY * triW.z;`
                 : `// Fast Smooth/High mode skips 3x tri-planar texture lookups per rabbit pixel!`
             }
             ${rtxPlushMode ? 'targetCoat = mix( vec3( dot( targetCoat, vec3( 0.2126, 0.7152, 0.0722 ) ) ), targetCoat, 0.88 ) * 0.88;' : ''}
             // Subtle fine velvety micro-tuft depth strictly on fur coat (NEVER bands hats, ears or face!)
             float furActive = smoothstep( 0.35, 0.85, coatMask );
             float groomedLockShade = mix( 0.93, 1.07, smoothstep( 0.62, 0.98, bunnyFurStrand ) );

             // Smooth sunlit plush shading matching Pixar velvety toys
             float furLuma = clamp( dot( sampledDiffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) ), 0.0, 1.0 );
             float furMicroShade = mix( 0.88, 1.08, smoothstep( 0.28, 0.96, furLuma ) ) * mix( 1.0, groomedLockShade, furActive );
             float heightBright = smoothstep( 0.05, 0.64, vBunnyLocalPos.y );
             ${
               rtxPlushMode
                 ? `vec3 sunlitCoat = mix( targetCoat * 0.95, targetCoat * 1.12, heightBright );`
                 : `// Painted form shading: sunlit crown and back, cool underside, soft occlusion under the chin.
             float upFace = clamp( vBunnyLocalNormal.y * 0.5 + 0.5, 0.0, 1.0 );
             float formLight = clamp( heightBright * 0.55 + upFace * 0.55, 0.0, 1.0 );
             float chinShade = 1.0 - 0.24 * smoothstep( 0.075, 0.0, abs( vBunnyLocalPos.y - 0.335 ) ) * ( 1.0 - upFace );
             vec3 sunlitCoat = targetCoat * mix( vec3( 0.66, 0.62, 0.78 ), vec3( 1.17, 1.14, 1.06 ), formLight ) * chinShade;`
             }
             vec3 richCoat = sunlitCoat * furMicroShade;
             vec3 finalAlbedo = mix( sampledDiffuseColor.rgb * 1.04, richCoat, coatMask );

             // Detect sparkling liquid-glass eyes & warm translucent pink nose/inner-ears!
             bool inEyeBox = coatMask < 0.08 && vBunnyLocalPos.x > 0.105 && vBunnyLocalPos.y > 0.422 && vBunnyLocalPos.y < 0.515 && abs( vBunnyLocalPos.z ) > 0.068 && abs( vBunnyLocalPos.z ) < 0.152;
             if ( inEyeBox && furLuma < 0.28 ) {
               bunnyEyeGloss = 1.0;
             }
             if ( coatMask < 0.35 && sampledDiffuseColor.r > sampledDiffuseColor.b + 0.10 && sampledDiffuseColor.r > 0.48 ) {
               bunnyPinkSoft = 1.0;
             }

             // Silky pearlescent 3D rabbit whiskers!
             if ( vWhiskerFlag > 0.85 ) {
               finalAlbedo = vec3( 0.98, 0.95, 0.90 );
               bunnyEyeGloss = 0.0;
               bunnyPinkSoft = 0.0;
             }

             // Natural staggered ~3.6s eyelid blink across front eye sockets!
             float blinkCycle = fract( uTime * 0.27 + vBlinkSeed );
             float blinkAmt = smoothstep( 0.945, 0.972, blinkCycle ) * ( 1.0 - smoothstep( 0.972, 0.998, blinkCycle ) );
             if ( blinkAmt > 0.01 && vWhiskerFlag < 0.85 && inEyeBox ) {
               float lidLine = mix( 0.514, 0.424, blinkAmt );
               float closedMask = smoothstep( lidLine - 0.004, lidLine + 0.004, vBunnyLocalPos.y );
               float lashStroke = ( 1.0 - smoothstep( 0.0, 0.0045, abs( vBunnyLocalPos.y - lidLine ) ) ) * step( 0.35, blinkAmt );
               vec3 lidCol = mix( richCoat * 0.96, vec3( 0.16, 0.07, 0.04 ), lashStroke * 0.85 );
               finalAlbedo = mix( finalAlbedo, lidCol, closedMask );
               bunnyEyeGloss *= ( 1.0 - closedMask );
             }

             sampledDiffuseColor.rgb = finalAlbedo;
             sampledDiffuseColor.a = 1.0;
             diffuseColor *= sampledDiffuseColor;
           #endif`
        )
        .replace('#include <emissivemap_fragment>', rimChunk);

    if (rtxPlushMode) {
      frag = frag.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         roughnessFactor = mix( roughnessFactor, 0.03, bunnyEyeGloss );
         roughnessFactor = mix( roughnessFactor, 0.52, bunnyPinkSoft );`
      );
    }
    shader.fragmentShader = frag;
  };
  mat.customProgramCacheKey = () => cacheTag;
}

function buildInstantSpeciesFallback(species: RabbitSpeciesId): THREE.BufferGeometry {
  const spec = RABBIT_SPECIES_CATALOG[species];
  const parts: THREE.BufferGeometry[] = [
    bakeVertexColorGradient(
      new THREE.SphereGeometry(0.22, 14, 12).translate(0, 0.21, 0),
      '#FFFFFF',
      '#EAE2D8'
    ),
    bakeVertexColorGradient(
      new THREE.SphereGeometry(0.23, 14, 12).translate(0.03, 0.46, 0),
      '#FFFFFF',
      '#F3ECE2'
    )
  ];

  if (spec.isLopFamily) {
    parts.push(
      bakeVertexColorGradient(
        new THREE.CapsuleGeometry(0.06, 0.2, 6, 10).rotateX(0.32).translate(0.02, 0.43, -0.22),
        '#FFFFFF',
        '#F3ECE2'
      ),
      bakeVertexColorGradient(
        new THREE.CapsuleGeometry(0.06, 0.2, 6, 10).rotateX(-0.32).translate(0.02, 0.43, 0.22),
        '#FFFFFF',
        '#F3ECE2'
      )
    );
  } else {
    const earLen = species === 'netherland_dwarf' ? 0.1 : 0.21;
    parts.push(
      bakeVertexColorGradient(
        new THREE.CapsuleGeometry(0.052, earLen, 6, 10).translate(0.01, 0.72, -0.09),
        '#FFFFFF',
        '#F3ECE2'
      ),
      bakeVertexColorGradient(
        new THREE.CapsuleGeometry(0.052, earLen, 6, 10).translate(0.01, 0.72, 0.09),
        '#FFFFFF',
        '#F3ECE2'
      )
    );
  }
  const merged = mergeGeometries(parts, false);
  const posAttr = merged.attributes.position;
  const rigArr = new Float32Array(posAttr.count * 4);
  for (let i = 0; i < posAttr.count; i++) {
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const headW = THREE.MathUtils.smoothstep(y, 0.30, 0.40);
    const upW = !spec.isLopFamily ? THREE.MathUtils.smoothstep(y, 0.62, 0.80) : 0;
    const lopW = spec.isLopFamily && Math.abs(z) > 0.19 ? THREE.MathUtils.smoothstep(0.56 - y, 0.0, 0.28) : 0;
    rigArr[i * 4] = upW;
    rigArr[i * 4 + 1] = lopW;
    rigArr[i * 4 + 2] = headW;
    rigArr[i * 4 + 3] = 0.5;
  }
  merged.setAttribute('aEarRig', new THREE.BufferAttribute(rigArr, 4));
  return merged;
}

function extractSpeciesGeometriesFromGltf(
  sceneRoot: THREE.Object3D,
  targetMap: Map<RabbitSpeciesId, THREE.BufferGeometry>
): void {
  sceneRoot.traverse(obj => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const match = /^Species_([a-z_]+)$/i.exec(mesh.name);
      if (match) {
        const sid = match[1].toLowerCase() as RabbitSpeciesId;
        if (sid in RABBIT_SPECIES_CATALOG) {
          const geo = mesh.geometry.clone();
          mesh.updateMatrix();
          geo.applyMatrix4(mesh.matrix);
          // Move Blender-baked RigWeights (`COLOR_0`) into dedicated `aEarRig` so Three.js NEVER treats it as diffuse vertex color!
          const rigCol = geo.attributes.color;
          if (rigCol) {
            const count = rigCol.count;
            const itemSize = rigCol.itemSize;
            const rigArr = new Float32Array(count * 4);
            for (let i = 0; i < count; i++) {
              rigArr[i * 4] = rigCol.getX(i);
              rigArr[i * 4 + 1] = rigCol.getY(i);
              rigArr[i * 4 + 2] = rigCol.getZ(i);
              rigArr[i * 4 + 3] = itemSize >= 4 ? rigCol.getW(i) : 0.5;
            }
            geo.setAttribute('aEarRig', new THREE.BufferAttribute(rigArr, 4));
            geo.deleteAttribute('color');
          } else {
            const posAttr = geo.attributes.position;
            const fallbackRig = new Float32Array(posAttr.count * 4);
            for (let i = 0; i < posAttr.count; i++) {
              fallbackRig[i * 4 + 2] = THREE.MathUtils.smoothstep(posAttr.getY(i), 0.30, 0.40);
              fallbackRig[i * 4 + 3] = 0.5;
            }
            geo.setAttribute('aEarRig', new THREE.BufferAttribute(fallbackRig, 4));
          }
          // Append 6 delicate curved 3D rabbit whiskers (3 per cheek, head-bone locked `aEarRig = (0,0,1,1)`)!
          const baseNonIdx = geo.index ? geo.toNonIndexed() : geo;
          if (!baseNonIdx.attributes.normal) baseNonIdx.computeVertexNormals();
          if (!baseNonIdx.attributes.uv) {
            baseNonIdx.setAttribute(
              'uv',
              new THREE.BufferAttribute(new Float32Array(baseNonIdx.attributes.position.count * 2), 2)
            );
          }
          for (const attr of Object.keys(baseNonIdx.attributes)) {
            if (attr !== 'position' && attr !== 'normal' && attr !== 'uv' && attr !== 'aEarRig') {
              baseNonIdx.deleteAttribute(attr);
            }
          }
          // Append 6 sleek curved 3D rabbit whiskers tucked neatly along the lower muzzle cheeks!
          const whiskerGeos: THREE.BufferGeometry[] = [baseNonIdx];
          for (const side of [-1, 1]) {
            const whiskerSpecs: Array<[number, number, number]> = [
              [0.431, 0.10, 0.078],
              [0.421, -0.02, 0.088],
              [0.411, -0.14, 0.074]
            ];
            for (const [wy, pitchY, wLen] of whiskerSpecs) {
              const wg = new THREE.ConeGeometry(0.0028, wLen, 4, 1);
              wg.translate(0, wLen * 0.5, 0);
              wg.rotateX(side * (Math.PI * 0.5 - 0.14));
              wg.rotateZ(pitchY);
              wg.rotateY(side * -0.28);
              wg.translate(0.194, wy, side * 0.068);
              const wn = wg.toNonIndexed();
              wn.computeVertexNormals();
              const wCount = wn.attributes.position.count;
              wn.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(wCount * 2), 2));
              const wRig = new Float32Array(wCount * 4);
              for (let k = 0; k < wCount; k++) {
                wRig[k * 4] = 0;
                wRig[k * 4 + 1] = 0;
                wRig[k * 4 + 2] = 1.0; // Follow head nod & yaw 100%!
                wRig[k * 4 + 3] = 1.0; // Whisker material flag!
              }
              wn.setAttribute('aEarRig', new THREE.BufferAttribute(wRig, 4));
              whiskerGeos.push(wn);
            }
          }
          const enrichedGeo = mergeGeometries(whiskerGeos, false) ?? baseNonIdx;
          enrichedGeo.computeBoundingSphere();
          targetMap.set(sid, enrichedGeo);
        }
      }
    }
  });
}

function ensureShowroomHqRabbitModelsLoaded(onLoaded?: () => void): void {
  if (showroomHqLoaded) {
    onLoaded?.();
    return;
  }
  if (onLoaded) {
    pendingShowroomListeners.push(onLoaded);
  }
  if (showroomHqLoadStarted || typeof window === 'undefined') return;
  showroomHqLoadStarted = true;

  const gltfLoader = new GLTFLoader();
  gltfLoader.load(
    '/assets/models/rabbits_9breeds.glb?v=quad5',
    gltf => {
      extractSpeciesGeometriesFromGltf(gltf.scene, showroomHqGeometryMap);
      showroomHqLoaded = true;
      while (pendingShowroomListeners.length > 0) {
        pendingShowroomListeners.pop()?.();
      }
    },
    undefined,
    () => {
      showroomHqLoaded = true;
      while (pendingShowroomListeners.length > 0) {
        pendingShowroomListeners.pop()?.();
      }
    }
  );
}

export function ensureBlenderRabbitModelsLoaded(onLoaded?: () => void): void {
  if (assetsLoaded) {
    onLoaded?.();
    return;
  }
  if (onLoaded) {
    pendingListeners.push(onLoaded);
  }
  if (assetsLoadStarted || typeof window === 'undefined') return;
  assetsLoadStarted = true;

  let glbDone = false;
  let texDone = false;
  let loadedTex: THREE.Texture | null = null;

  const tryFinalize = () => {
    if (!glbDone || !texDone) return;

    if (loadedTex) {
      loadedTex.colorSpace = THREE.SRGBColorSpace;
      loadedTex.flipY = false;
      loadedTex.anisotropy = 4;
      loadedTex.needsUpdate = true;

      const instMat = new THREE.MeshToonMaterial({
        color: 0xffffff,
        map: loadedTex,
        gradientMap: getCatSnackToonGradientMap()
      });
      applyRabbitCoatTintShaderPatch(
        instMat,
        new THREE.Color(0xffffff),
        'catsnack-rabbit-inst-toon-v7-form',
        0.12
      );
      sharedInstancedCoatMat = instMat;

      // Silky Backlit Tri-Planar Velvet Plush Material (NO stretched atlas normalMap stripes!) + Sparkling Glass Eyes!
      const rtxInstMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: loadedTex,
        roughness: 0.78,
        metalness: 0.0,
        sheen: 1.0,
        sheenRoughness: 0.34,
        sheenColor: new THREE.Color('#FFF5DC'),
        envMapIntensity: 0.72
      });
      applyRabbitCoatTintShaderPatch(
        rtxInstMat,
        new THREE.Color(0xffffff),
        'ultra-rabbit-inst-plush-v8-natural',
        0.20,
        true
      );
      useAnalyticSky(rtxInstMat);
      sharedRtxInstancedCoatMat = rtxInstMat;
      sharedFurMat = createFurMaterial(loadedTex);

      for (const col of ALL_BUNNY_COLORS) {
        const cMat = new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          map: loadedTex,
          roughness: 0.76,
          metalness: 0.0,
          sheen: 1.0,
          sheenRoughness: 0.32,
          sheenColor: new THREE.Color('#FFF5DC'),
          envMapIntensity: 0.74
        });
        applyRabbitCoatTintShaderPatch(
          cMat,
          linearCoatColors[col],
          'ultra-rabbit-single-plush-v7-natural',
          0.20,
          true
        );
        singleCoatMatByColor.set(col, cMat);
      }
    }

    assetsLoaded = true;
    while (pendingListeners.length > 0) {
      const fn = pendingListeners.pop();
      fn?.();
    }
  };

  // Load crisp ~970-tri gameplay LOD GLB (3.5x faster mobile vertex/fragment shading & 2.4x faster download!)
  const gltfLoader = new GLTFLoader();
  gltfLoader.load(
    '/assets/models/rabbits_9breeds_lod.glb?v=lod1',
    gltf => {
      extractSpeciesGeometriesFromGltf(gltf.scene, speciesGeometryMap);
      glbDone = true;
      tryFinalize();
    },
    undefined,
    () => {
      // Fallback to full-res quad GLB if LOD file is unavailable
      gltfLoader.load(
        '/assets/models/rabbits_9breeds.glb?v=quad5',
        gltf => {
          extractSpeciesGeometriesFromGltf(gltf.scene, speciesGeometryMap);
          glbDone = true;
          tryFinalize();
        },
        undefined,
        () => {
          glbDone = true;
          tryFinalize();
        }
      );
    }
  );

  const texLoader = new THREE.TextureLoader();
  texLoader.load(
    '/assets/models/rabbits_9breeds_atlas.png?v=quad5',
    tex => {
      loadedTex = tex;
      texDone = true;
      tryFinalize();
    },
    undefined,
    () => {
      texDone = true;
      tryFinalize();
    }
  );
}

export function getRabbitSpeciesGeometry(species: RabbitSpeciesId): THREE.BufferGeometry {
  let geo = speciesGeometryMap.get(species);
  if (!geo) {
    geo = buildInstantSpeciesFallback(species);
    speciesGeometryMap.set(species, geo);
  }
  ensureBlenderRabbitModelsLoaded();
  return geo;
}

export function getRabbitSingleMaterial(color: BunnyColor): THREE.Material {
  return singleCoatMatByColor.get(color) ?? getCozyVertexColorMaterial(0.84);
}

export function getRabbitInstancedMaterial(rtxMode = false): THREE.Material {
  if (rtxMode && sharedRtxInstancedCoatMat) return sharedRtxInstancedCoatMat;
  return sharedInstancedCoatMat ?? getCozyVertexColorMaterial(0.84);
}

export interface BunnyMeshOptions {
  seated?: boolean;
  scale?: number;
  species?: RabbitSpeciesId;
  evolutionTier?: BunnyEvolutionTier;
}

/**
 * Standalone 3D Plush Rabbit `THREE.Group` with Groomed Fur PBR, 3D Whiskers, Sparkling Glass Eyes,
 * and Visible 3D Upgrade Evolution Gear (`Lv 1 Collar Bell`, `Lv 2 Flower Garland`, `Lv 3 Royal Crown & Cape`)!
 */
export function createBunnyMesh3D(
  color: BunnyColor,
  _worldTierIndex = 0,
  opts: BunnyMeshOptions = {}
): THREE.Group {
  const species = opts.species ?? SIGNATURE_SPECIES_BY_COLOR[color];
  const evolutionTier = opts.evolutionTier ?? 0;
  const group = new THREE.Group();
  const geo = showroomHqGeometryMap.get(species) ?? getRabbitSpeciesGeometry(species);

  const mesh = new THREE.Mesh(geo, getRabbitSingleMaterial(color));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  // Attach visible 3D Sanctuary Evolution Gear (`Lv 1 -> Lv 3`) directly on the Showroom / Sanctuary bunny!
  if (evolutionTier === 1 || evolutionTier === 2 || evolutionTier === 3) {
    const accGeo = getBunnyEvolutionAccessoryGeometry(evolutionTier);
    const accMesh = new THREE.Mesh(accGeo, getBunnyEvolutionAccessoryMaterial());
    accMesh.castShadow = true;
    group.add(accMesh);
  }

  if (!assetsLoaded) {
    ensureBlenderRabbitModelsLoaded(() => {
      const finalGeo = showroomHqGeometryMap.get(species) ?? getRabbitSpeciesGeometry(species);
      mesh.geometry = finalGeo;
      mesh.material = getRabbitSingleMaterial(color);
    });
  }
  if (!showroomHqLoaded) {
    ensureShowroomHqRabbitModelsLoaded(() => {
      const hqGeo = showroomHqGeometryMap.get(species);
      if (hqGeo) mesh.geometry = hqGeo;
    });
  }

  const sc = opts.scale ?? 1.0;
  group.scale.setScalar(sc);
  return group;
}

/**
 * GPU `InstancedMesh` Batcher rendering ALL 54 Plush Combinations + Storybook Ink Outlines
 * with per-bunny 3D pitch/roll orientation AND per-bunny `aBunnyAnim` skeletal motion channels!
 */
export class BunnyInstancedBatcher {
  public readonly root = new THREE.Group();
  private meshes = new Map<RabbitSpeciesId, THREE.InstancedMesh>();
  private readonly inkMeshes = new Map<RabbitSpeciesId, THREE.InstancedMesh>();
  private readonly furMeshes = new Map<RabbitSpeciesId, THREE.InstancedMesh>();
  private animAttrs = new Map<RabbitSpeciesId, THREE.InstancedBufferAttribute>();
  private counts = new Map<RabbitSpeciesId, number>();
  private colorDirty = new Map<RabbitSpeciesId, boolean>();
  private animDirty = new Map<RabbitSpeciesId, boolean>();
  private prevCounts = new Map<RabbitSpeciesId, number>();
  private readonly maxPerSpecies: number;
  private readonly shadowInst: THREE.InstancedMesh;
  private readonly maxShadows: number;
  private shadowCount = 0;
  private rtxMode = false;
  private closeupHq = false;
  private sanctuaryZones: Record<string, number> = {};
  private readonly accMeshes = new Map<1 | 2 | 3, THREE.InstancedMesh>();
  private readonly accAnimAttrs = new Map<1 | 2 | 3, THREE.InstancedBufferAttribute>();
  private readonly accCounts = new Map<1 | 2 | 3, number>();
  private readonly maxAccPerTier: number;

  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpMat = new THREE.Matrix4();

  constructor(maxPerSpecies = 96) {
    this.maxPerSpecies = maxPerSpecies;
    this.maxShadows = Math.max(512, maxPerSpecies * 3);
    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI * 0.5);
    this.shadowInst = new THREE.InstancedMesh(
      shadowGeo,
      getSoftContactShadowMaterial(),
      this.maxShadows
    );
    this.shadowInst.count = 0;
    this.shadowInst.frustumCulled = false;
    this.shadowInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(this.shadowInst);

    const initMat = getRabbitInstancedMaterial();
    const whiteCol = new THREE.Color(0xffffff);

    for (const species of ALL_RABBIT_SPECIES_IDS) {
      const animArray = new Float32Array(maxPerSpecies * 4);
      const animAttr = new THREE.InstancedBufferAttribute(animArray, 4);
      animAttr.setUsage(THREE.DynamicDrawUsage);
      this.animAttrs.set(species, animAttr);

      const geo = getRabbitSpeciesGeometry(species).clone();
      geo.setAttribute('aBunnyAnim', animAttr);

      const inst = new THREE.InstancedMesh(geo, initMat, maxPerSpecies);
      for (let i = 0; i < maxPerSpecies; i++) {
        inst.setColorAt(i, whiteCol);
      }
      if (inst.instanceColor) {
        inst.instanceColor.setUsage(THREE.DynamicDrawUsage);
      }
      inst.count = 0;
      inst.castShadow = false;
      inst.receiveShadow = false;
      inst.frustumCulled = false;
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

      this.meshes.set(species, inst);
      this.counts.set(species, 0);
      this.root.add(inst);

      const ink = new THREE.InstancedMesh(geo, getRabbitOutlineMaterial(), maxPerSpecies);
      ink.instanceMatrix = inst.instanceMatrix;
      ink.count = 0;
      ink.frustumCulled = false;
      ink.castShadow = false;
      this.inkMeshes.set(species, ink);
      this.root.add(ink);

      const fur = new THREE.InstancedMesh(geo, initMat, maxPerSpecies);
      fur.instanceMatrix = inst.instanceMatrix;
      fur.instanceColor = inst.instanceColor;
      fur.count = 0;
      fur.visible = false;
      fur.frustumCulled = false;
      this.furMeshes.set(species, fur);
      this.root.add(fur);
    }

    // 3 Zero-Overhead Instanced Evolution Accessory Pools (`Lv 1 Collar Bell`, `Lv 2 Flower Wreath`, `Lv 3 Royal Crown & Cape`)
    this.maxAccPerTier = Math.max(128, maxPerSpecies * 2);
    const accMat = getBunnyEvolutionToonMaterial();
    ([1, 2, 3] as const).forEach(tier => {
      const aGeo = getBunnyEvolutionAccessoryGeometry(tier).clone();
      const aAnim = new THREE.InstancedBufferAttribute(new Float32Array(this.maxAccPerTier * 4), 4);
      aAnim.setUsage(THREE.DynamicDrawUsage);
      aGeo.setAttribute('aBunnyAnim', aAnim);
      const aInst = new THREE.InstancedMesh(aGeo, accMat, this.maxAccPerTier);
      aInst.count = 0;
      aInst.castShadow = false;
      aInst.receiveShadow = false;
      aInst.frustumCulled = false;
      aInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.accMeshes.set(tier, aInst);
      this.accAnimAttrs.set(tier, aAnim);
      this.accCounts.set(tier, 0);
      this.root.add(aInst);
    });

    ensureBlenderRabbitModelsLoaded(() => {
      this.refreshSpeciesMeshes();
    });
  }

  private refreshSpeciesMeshes(): void {
    const instMat = getRabbitInstancedMaterial(this.rtxMode);
    // Performance Smart-LOD: Use crisp 970-tri mesh with Groomed Fur PBR + 3D Whiskers at gameplay overview
    // (saves ~250k vertex transforms/frame!) and swap instantly to full 3,380-tri HQ mesh during `Soi thỏ` close-up!
    const useHqMesh = this.rtxMode && this.closeupHq;
    const accMat = this.rtxMode ? getBunnyEvolutionAccessoryMaterial() : getBunnyEvolutionToonMaterial();
    this.accMeshes.forEach(accInst => {
      accInst.material = accMat;
    });
    for (const species of ALL_RABBIT_SPECIES_IDS) {
      const baseGeo =
        useHqMesh && showroomHqGeometryMap.has(species)
          ? showroomHqGeometryMap.get(species)!
          : getRabbitSpeciesGeometry(species);
      const finalGeo = baseGeo.clone();
      const animAttr = this.animAttrs.get(species);
      if (animAttr) {
        finalGeo.setAttribute('aBunnyAnim', animAttr);
      }
      const inst = this.meshes.get(species);
      if (inst) {
        inst.geometry.dispose();
        inst.geometry = finalGeo;
        const ink = this.inkMeshes.get(species);
        if (ink) {
          ink.geometry = finalGeo;
          ink.visible = !this.rtxMode;
        }
        const fur = this.furMeshes.get(species);
        if (fur) {
          if (fur.userData.ownGeometry) fur.geometry.dispose();
          fur.visible = this.rtxMode && sharedFurMat !== null;
          if (fur.visible) {
            const furGeo = buildFurShellGeometry(baseGeo);
            if (animAttr) furGeo.setAttribute('aBunnyAnim', animAttr);
            fur.geometry = furGeo;
            fur.material = sharedFurMat!;
            fur.userData.ownGeometry = true;
          } else {
            fur.geometry = finalGeo;
            fur.userData.ownGeometry = false;
          }
        }
        inst.material = instMat;
        inst.castShadow = false; // Bunnies already render grounded soft shadows via shadowInst (saves ~140k shadow tris!)
        inst.receiveShadow = this.rtxMode;
      }
    }
  }

  public setSanctuaryZones(zones: Record<string, number> | undefined): void {
    this.sanctuaryZones = zones ? { ...zones } : {};
  }

  public setCloseupHq(enabled: boolean): void {
    if (this.closeupHq === enabled) return;
    this.closeupHq = enabled;
    if (enabled && this.rtxMode && !showroomHqLoaded) {
      ensureShowroomHqRabbitModelsLoaded(() => {
        if (this.rtxMode && this.closeupHq) this.refreshSpeciesMeshes();
      });
    }
    if (this.rtxMode) {
      this.refreshSpeciesMeshes();
    }
  }

  /**
   * Switches between Cel-Toon (`false`) and Groomed Plush Fur PBR + Sparkling Glass Eyes + Live Shadows (`true`)!
   */
  public setRtxMode(enabled: boolean): void {
    if (this.rtxMode === enabled) return;
    this.rtxMode = enabled;
    if (enabled && this.closeupHq && !showroomHqLoaded) {
      ensureShowroomHqRabbitModelsLoaded(() => {
        if (this.rtxMode && this.closeupHq) this.refreshSpeciesMeshes();
      });
    }
    this.refreshSpeciesMeshes();
  }

  public beginFrame(): void {
    for (const species of ALL_RABBIT_SPECIES_IDS) {
      this.counts.set(species, 0);
      this.colorDirty.set(species, false);
      this.animDirty.set(species, false);
    }
    this.accCounts.set(1, 0);
    this.accCounts.set(2, 0);
    this.accCounts.set(3, 0);
    this.shadowCount = 0;
  }

  public pushBunny(
    color: BunnyColor,
    x: number,
    y: number,
    z: number,
    yawRad: number,
    sx: number,
    sy: number,
    sz: number,
    species?: RabbitSpeciesId,
    pitchRad = 0,
    rollRad = 0,
    animPhase = 0,
    strideAmp = 0.85,
    earEnergy = 0.9,
    headLookAmp = 0.45,
    groundShadowY?: number,
    forceEvolutionTier?: 0 | 1 | 2 | 3
  ): void {
    const chosenSpecies = species ?? SIGNATURE_SPECIES_BY_COLOR[color];
    const idx = this.counts.get(chosenSpecies) ?? 0;
    if (idx >= this.maxPerSpecies) return;
    const inst = this.meshes.get(chosenSpecies)!;
    const animAttr = this.animAttrs.get(chosenSpecies);

    this.tmpPos.set(x, y, z);
    // Rabbit local forward is +X, so pitch-forward rotates around local Z, side-waddle roll rotates around local X!
    this.tmpEuler.set(rollRad, yawRad, pitchRad, 'YXZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.tmpScale.set(sx, sy, sz);
    this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);

    inst.setMatrixAt(idx, this.tmpMat);

    // Dirty-check instanceColor & aBunnyAnim -> skips ~18 redundant gl.bufferSubData GPU uploads every steady frame!
    const targetCol = linearCoatColors[color];
    const colAttr = inst.instanceColor;
    if (colAttr) {
      const arr = colAttr.array as Float32Array;
      const o = idx * 3;
      if (arr[o] !== targetCol.r || arr[o + 1] !== targetCol.g || arr[o + 2] !== targetCol.b) {
        arr[o] = targetCol.r;
        arr[o + 1] = targetCol.g;
        arr[o + 2] = targetCol.b;
        this.colorDirty.set(chosenSpecies, true);
      }
    }
    if (animAttr) {
      const arr = animAttr.array as Float32Array;
      const o = idx * 4;
      if (
        arr[o] !== animPhase ||
        arr[o + 1] !== strideAmp ||
        arr[o + 2] !== earEnergy ||
        arr[o + 3] !== headLookAmp
      ) {
        arr[o] = animPhase;
        arr[o + 1] = strideAmp;
        arr[o + 2] = earEnergy;
        arr[o + 3] = headLookAmp;
        this.animDirty.set(chosenSpecies, true);
      }
    }
    this.counts.set(chosenSpecies, idx + 1);

    // Push matching 3D Sanctuary Evolution Gear (or forced Tier 3 Royal Crown & Velvet Cape for Giant Bunnies!)
    const evoTier = forceEvolutionTier ?? getBunnyEvolutionTier(this.sanctuaryZones, color);
    if (evoTier === 1 || evoTier === 2 || evoTier === 3) {
      const aIdx = this.accCounts.get(evoTier) ?? 0;
      if (aIdx < this.maxAccPerTier) {
        const aInst = this.accMeshes.get(evoTier)!;
        const aAnim = this.accAnimAttrs.get(evoTier)!;
        aInst.setMatrixAt(aIdx, this.tmpMat);
        const arr = aAnim.array as Float32Array;
        const ao = aIdx * 4;
        arr[ao] = animPhase;
        arr[ao + 1] = strideAmp;
        arr[ao + 2] = earEnergy;
        arr[ao + 3] = headLookAmp;
        this.accCounts.set(evoTier, aIdx + 1);
      }
    }

    // Soft warm honey-cocoa contact oval underneath every standing/hopping bunny (Panel 08 grounding!)
    if (groundShadowY !== undefined && this.shadowCount < this.maxShadows) {
      const liftFade = Math.max(0.62, 1.0 - Math.max(0, y - groundShadowY) * 0.9);
      this.tmpPos.set(x, groundShadowY + 0.02, z);
      this.tmpEuler.set(0, yawRad, 0, 'YXZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpScale.set(sx * 0.62 * liftFade, 1, sz * 0.54 * liftFade);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.shadowInst.setMatrixAt(this.shadowCount++, this.tmpMat);
    }
  }

  public endFrame(): void {
    for (const species of ALL_RABBIT_SPECIES_IDS) {
      const inst = this.meshes.get(species)!;
      const animAttr = this.animAttrs.get(species);
      const used = this.counts.get(species) ?? 0;
      const prev = this.prevCounts.get(species) ?? -1;
      const countChanged = used !== prev;
      this.prevCounts.set(species, used);
      inst.count = used;
      const ink = this.inkMeshes.get(species);
      if (ink) ink.count = used;
      const fur = this.furMeshes.get(species);
      if (fur) fur.count = used;
      if (used > 0) {
        // Upload ONLY active instances via exact byte range; skip color/anim uploads when unchanged!
        inst.instanceMatrix.clearUpdateRanges();
        inst.instanceMatrix.addUpdateRange(0, used * 16);
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor && (countChanged || this.colorDirty.get(species))) {
          inst.instanceColor.clearUpdateRanges();
          inst.instanceColor.addUpdateRange(0, used * 3);
          inst.instanceColor.needsUpdate = true;
        }
        if (animAttr && (countChanged || this.animDirty.get(species))) {
          animAttr.clearUpdateRanges();
          animAttr.addUpdateRange(0, used * 4);
          animAttr.needsUpdate = true;
        }
      }
    }
    this.shadowInst.count = this.shadowCount;
    if (this.shadowCount > 0) {
      this.shadowInst.instanceMatrix.clearUpdateRanges();
      this.shadowInst.instanceMatrix.addUpdateRange(0, this.shadowCount * 16);
      this.shadowInst.instanceMatrix.needsUpdate = true;
    }
    ([1, 2, 3] as const).forEach(tier => {
      const aInst = this.accMeshes.get(tier)!;
      const aAnim = this.accAnimAttrs.get(tier)!;
      const used = this.accCounts.get(tier) ?? 0;
      aInst.count = used;
      if (used > 0) {
        aInst.instanceMatrix.clearUpdateRanges();
        aInst.instanceMatrix.addUpdateRange(0, used * 16);
        aInst.instanceMatrix.needsUpdate = true;
        aAnim.clearUpdateRanges();
        aAnim.addUpdateRange(0, used * 4);
        aAnim.needsUpdate = true;
      }
    });
  }
}
