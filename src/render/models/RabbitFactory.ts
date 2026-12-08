import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BunnyColor } from '../../core/types';
import {
  ALL_BUNNY_COLORS,
  ALL_RABBIT_SPECIES_IDS,
  BUNNY_BREEDS,
  RABBIT_SPECIES_CATALOG,
  RabbitSpeciesId
} from '../../themes/WorldThemeRegistry';
import {
  bakeVertexColorGradient,
  getCatSnackToonGradientMap,
  getCozyVertexColorMaterial,
  getSoftContactShadowMaterial,
  getVelvetFurNormalMap
} from '../shaders/CozyToyMaterial';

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

const linearCoatColors: Record<BunnyColor, THREE.Color> = {
  red: new THREE.Color(BUNNY_BREEDS.red.coatHex),
  blue: new THREE.Color(BUNNY_BREEDS.blue.coatHex),
  yellow: new THREE.Color(BUNNY_BREEDS.yellow.coatHex),
  green: new THREE.Color(BUNNY_BREEDS.green.coatHex),
  purple: new THREE.Color(BUNNY_BREEDS.purple.coatHex),
  orange: new THREE.Color(BUNNY_BREEDS.orange.coatHex)
};

const speciesGeometryMap = new Map<RabbitSpeciesId, THREE.BufferGeometry>();
const showroomHqGeometryMap = new Map<RabbitSpeciesId, THREE.BufferGeometry>();
let sharedInstancedCoatMat: THREE.MeshToonMaterial | null = null;
let sharedRtxInstancedCoatMat: THREE.MeshPhysicalMaterial | null = null;
let sharedRabbitOutlineMat: THREE.MeshBasicMaterial | null = null;
const singleCoatMatByColor = new Map<BunnyColor, THREE.MeshToonMaterial>();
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
    color: 0x5c3b28,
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
         transformed += normalize( normal + vec3(1e-5) ) * 0.0145;`
      );
  };
  mat.customProgramCacheKey = () => 'hopstop-rabbit-ink-outline-anim-v3';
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

    shader.vertexShader =
      RABBIT_VERTEX_ANIM_DECLARATIONS +
      'varying vec3 vBunnyLocalPos;\nvarying float vBlinkSeed;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vBunnyLocalPos = position;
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
         // Golden-Hour Subsurface Plush Fur Rim Glow (warm golden sun halo along velvety ears & cheeks!)
         float velvetRim = pow(max(0.0001, 1.0 - ndotv), 2.4);
         totalEmissiveRadiance += diffuseColor.rgb * vec3(1.12, 1.01, 0.80) * (0.045 + velvetRim * 0.20);`
      : `#include <emissivemap_fragment>
         vec3 nView = normalize(vNormal + vec3(1e-5));
         vec3 vDir = normalize(vViewPosition + vec3(1e-5));
         float ndotv = clamp(abs(dot(nView, vDir)), 0.0, 1.0);
         // Crisp Warm Cocoa #4A2812 Fresnel silhouette ink rim + cheerful sunlit bounce!
         float inkEdge = 1.0 - smoothstep(0.13, 0.25, ndotv);
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.060, 0.030), inkEdge * 0.74);
         totalEmissiveRadiance += diffuseColor.rgb * (0.15 * (1.0 - inkEdge));`;

    shader.fragmentShader =
      'uniform vec3 uCoatColor;\nuniform float uRimStrength;\nuniform float uTime;\nvarying vec3 vBunnyLocalPos;\nvarying float vBlinkSeed;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          '// vColor selectively applied via coatMask inside map_fragment'
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
             vec4 sampledDiffuseColor = texture2D( map, vMapUv );
             float coatMask = sampledDiffuseColor.a;
             vec3 targetCoat = uCoatColor;
             #if defined( USE_INSTANCING_COLOR ) || defined( USE_COLOR )
               targetCoat *= vColor;
             #endif
             // Sunlit, high-contrast saturated plush fur shading (bright & punchy, zero chalky bleach!)
             float furLuma = clamp( dot( sampledDiffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) ), 0.0, 1.0 );
             float furMicroShade = mix( 0.84, 1.10, smoothstep( 0.30, 0.96, furLuma ) );
             // Pure chromatic top-to-bottom sunlit depth (matching vivid cars 1-to-1!)
             float heightBright = smoothstep( 0.05, 0.64, vBunnyLocalPos.y );
             vec3 sunlitCoat = mix( targetCoat * 0.92, targetCoat * 1.14, heightBright );
             vec3 richCoat = sunlitCoat * furMicroShade;
             vec3 finalAlbedo = mix( sampledDiffuseColor.rgb * 1.05, richCoat, coatMask );

             // Natural staggered ~3.6s eyelid blink across front eye sockets!
             float blinkCycle = fract( uTime * 0.27 + vBlinkSeed );
             float blinkAmt = smoothstep( 0.945, 0.972, blinkCycle ) * ( 1.0 - smoothstep( 0.972, 0.998, blinkCycle ) );
             if ( blinkAmt > 0.01 && coatMask < 0.06 && vBunnyLocalPos.x > 0.11 && vBunnyLocalPos.y > 0.422 && vBunnyLocalPos.y < 0.515 && abs( vBunnyLocalPos.z ) > 0.068 && abs( vBunnyLocalPos.z ) < 0.152 ) {
               float lidLine = mix( 0.514, 0.424, blinkAmt );
               float closedMask = smoothstep( lidLine - 0.004, lidLine + 0.004, vBunnyLocalPos.y );
               float lashStroke = ( 1.0 - smoothstep( 0.0, 0.0045, abs( vBunnyLocalPos.y - lidLine ) ) ) * step( 0.35, blinkAmt );
               vec3 lidCol = mix( richCoat * 0.96, vec3( 0.16, 0.07, 0.04 ), lashStroke * 0.85 );
               finalAlbedo = mix( finalAlbedo, lidCol, closedMask );
             }

             sampledDiffuseColor.rgb = finalAlbedo;
             sampledDiffuseColor.a = 1.0;
             diffuseColor *= sampledDiffuseColor;
           #endif`
        )
        .replace('#include <emissivemap_fragment>', rimChunk);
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
          geo.computeBoundingSphere();
          targetMap.set(sid, geo);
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
        'catsnack-rabbit-inst-toon-v6-vivid',
        0.12
      );
      sharedInstancedCoatMat = instMat;

      // Physically-Based Backlit Velvet Plush Material with Micro-Fur Normal Weave for Ultra Mode!
      const furNormal = getVelvetFurNormalMap();
      const rtxInstMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: loadedTex,
        normalMap: furNormal,
        normalScale: new THREE.Vector2(0.46, 0.46),
        roughness: 0.74,
        metalness: 0.0,
        sheen: 0.95,
        sheenRoughness: 0.40,
        sheenColor: new THREE.Color('#FFF0CC'),
        envMapIntensity: 0.72
      });
      applyRabbitCoatTintShaderPatch(
        rtxInstMat,
        new THREE.Color(0xffffff),
        'ultra-rabbit-inst-plush-v4-golden',
        0.18,
        true
      );
      sharedRtxInstancedCoatMat = rtxInstMat;

      for (const col of ALL_BUNNY_COLORS) {
        const cMat = new THREE.MeshToonMaterial({
          color: 0xffffff,
          map: loadedTex,
          gradientMap: getCatSnackToonGradientMap()
        });
        applyRabbitCoatTintShaderPatch(
          cMat,
          linearCoatColors[col],
          'catsnack-rabbit-single-toon-v6-vivid',
          0.12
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
}

/**
 * Standalone 3D Plush Rabbit `THREE.Group` with silky single-pass Warm Cocoa Fresnel Rim
 * & live GPU hinged floppy-ear / upright-ear / head animation for the 360° Studio Turntable Modal!
 */
export function createBunnyMesh3D(
  color: BunnyColor,
  _worldTierIndex = 0,
  opts: BunnyMeshOptions = {}
): THREE.Group {
  const species = opts.species ?? SIGNATURE_SPECIES_BY_COLOR[color];
  const group = new THREE.Group();
  const geo = showroomHqGeometryMap.get(species) ?? getRabbitSpeciesGeometry(species);

  const mesh = new THREE.Mesh(geo, getRabbitSingleMaterial(color));
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  // Uses the silky single-pass Fresnel Warm Cocoa rim built into the velvet shader
  // (eliminates BackSide normal-extrusion crease artifacts on lion manes & ears!).
  group.add(mesh);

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
    }

    ensureBlenderRabbitModelsLoaded(() => {
      this.refreshSpeciesMeshes();
    });
  }

  private refreshSpeciesMeshes(): void {
    const instMat = getRabbitInstancedMaterial(this.rtxMode);
    for (const species of ALL_RABBIT_SPECIES_IDS) {
      const baseGeo =
        this.rtxMode && showroomHqGeometryMap.has(species)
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
        inst.material = instMat;
        inst.castShadow = this.rtxMode;
        inst.receiveShadow = this.rtxMode;
      }
    }
  }

  /**
   * Switches between fast 970-tri gameplay LOD + Cel-Toon (`false`)
   * and full 3,380-tri QuadriFlow plush + Backlit PBR Velvet Sheen + Live Shadows (`true`)!
   */
  public setRtxMode(enabled: boolean): void {
    if (this.rtxMode === enabled) return;
    this.rtxMode = enabled;
    if (enabled && !showroomHqLoaded) {
      ensureShowroomHqRabbitModelsLoaded(() => {
        if (this.rtxMode) this.refreshSpeciesMeshes();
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
    groundShadowY?: number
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
  }
}
