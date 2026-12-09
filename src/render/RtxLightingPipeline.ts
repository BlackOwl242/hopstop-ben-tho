import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { getCozyCraftGrainMap } from './shaders/CozyToyMaterial';
import {
  getBotanicalPetalPbr,
  getCanopyCoreFoliagePbr,
  getPhotorealBarkPbr,
  getPhotorealCourtyardPlazaPbr,
  getPhotorealFieldstonePbr,
  getPhotorealGraniteRockPbr,
  getPhotorealMeadowGroundPbr,
  getPhotorealShingleRoofPbr,
  getPhotorealStuccoPbr,
  getPhotorealWoodPlankPbr
} from './shaders/PhotorealPbrTextures';

let sharedRtxCartMat: THREE.MeshPhysicalMaterial | null = null;
let sharedRtxRotatorMat: THREE.MeshPhysicalMaterial | null = null;

/**
 * Glossy Automotive-Lacquer Clearcoat PBR Material for Ultra Vehicles:
 * Calibrated energy-conserving enamel + crisp clearcoat sky reflections (vivid colors, zero whitewash!).
 */
/**
 * Photorealistic Automotive Multi-Material PBR Shader for Ultra Vehicles (1 draw call!):
 * Automatically differentiates Matte Rubber Tires (high roughness), Mirror-Reflective Tinted Glass
 * (near-zero roughness sky sheen), and Glossy Automotive Clearcoat Lacquer Enamel!
 */
export function getRtxClearcoatCartMaterial(): THREE.MeshPhysicalMaterial {
  if (sharedRtxCartMat) return sharedRtxCartMat;
  const microGrainNormal = getPhotorealStuccoPbr()?.normalMap ?? null;
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: getCozyCraftGrainMap(),
    normalMap: microGrainNormal,
    normalScale: new THREE.Vector2(0.032, 0.032),
    vertexColors: true,
    roughness: 0.25,
    metalness: 0.04,
    clearcoat: 0.94,
    clearcoatRoughness: 0.08,
    reflectivity: 0.92,
    envMapIntensity: 0.84
  });
  mat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         float vLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
         float maxCh = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
         float minCh = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
         float vSat = maxCh - minCh;
         // 1. Matte vulcanized rubber tires & wheel-well liners
         float rubberMask = 1.0 - smoothstep(0.06, 0.16, vLum);
         // 2. Sky-tinted mirror windshields & panoramic windows
         float glassMask = smoothstep(0.08, 0.22, diffuseColor.b - diffuseColor.r) * smoothstep(0.50, 0.72, diffuseColor.g);
         // 3. Pure neutral silver/white chrome bumpers, exhausts & mirror caps (NEVER match yellow paint!)
         float chromeMask = smoothstep(0.90, 0.98, vLum) * (1.0 - smoothstep(0.02, 0.05, vSat));
         roughnessFactor = mix(roughnessFactor, 0.90, rubberMask);
         roughnessFactor = mix(roughnessFactor, 0.04, glassMask);
         roughnessFactor = mix(roughnessFactor, 0.10, chromeMask);`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
         metalnessFactor = mix(metalnessFactor, 0.28, chromeMask);
         metalnessFactor = mix(metalnessFactor, 0.0, rubberMask);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         // Crisp die-cast porcelain lacquer glow + subtle sky-lit Fresnel rim sheen on curved hoods & roofs!
         vec3 cNorm = normalize(vNormal + vec3(1e-5));
         vec3 cView = normalize(vViewPosition + vec3(1e-5));
         float cFres = pow(1.0 - clamp(abs(dot(cNorm, cView)), 0.0, 1.0), 3.0);
         totalEmissiveRadiance += diffuseColor.rgb * (0.028 + 0.032 * chromeMask) + vec3(0.97, 0.98, 1.0) * (cFres * 0.072 * (1.0 - rubberMask));`
      );
  };
  mat.customProgramCacheKey = () => 'hopstop-ultra-automotive-multimat-v6-vivid';
  sharedRtxCartMat = mat;
  return sharedRtxCartMat;
}

/**
 * Glossy Enameled PBR Material for the 3D Linked 90° Rotator Roof Emblem & Siren Bar!
 */
export function getRtxRotatorBadgeMaterial(): THREE.MeshPhysicalMaterial {
  if (sharedRtxRotatorMat) return sharedRtxRotatorMat;
  sharedRtxRotatorMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.24,
    metalness: 0.02,
    clearcoat: 0.90,
    clearcoatRoughness: 0.09,
    envMapIntensity: 0.74
  });
  return sharedRtxRotatorMat;
}

/**
 * Generates an Energy-Conserving Outdoor Sunlit Sky-Dome + Meadow Bounce HDR Reflection Probe via PMREM.
 * Replaces blinding indoor white studio walls with calibrated sky-blue zenith, soft warm horizon,
 * meadow ground bounce, and ONE tight golden sun specular highlight — realistic reflections with ZERO blowout!
 */
export function buildOutdoorRtxEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();

  // Golden Late-Afternoon Clear Sky-to-Meadow Reflection Dome (rich golden sunlight vs cool sky blue!)
  const skyDomeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        float y = vDir.y;
        vec3 zenith = vec3(0.46, 0.80, 1.12);
        vec3 horizon = vec3(1.32, 1.24, 1.04);
        vec3 ground = vec3(0.76, 0.94, 0.56);
        vec3 col = y >= 0.0
          ? mix(horizon, zenith, smoothstep(0.0, 0.56, y))
          : mix(horizon * 0.90, ground, smoothstep(0.0, 0.42, -y));
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(24, 24, 16), skyDomeMat);
  envScene.add(skyDome);

  // Radiant golden sunlight disc aligned with key DirectionalLight `[16, 22, 14]` for bright crisp glints!
  const sunDiscGeo = new THREE.SphereGeometry(2.5, 14, 10);
  const sunDiscMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.4, 3.6, 2.3) });
  const sunDisc = new THREE.Mesh(sunDiscGeo, sunDiscMat);
  sunDisc.position.set(15, 20, 13);
  envScene.add(sunDisc);

  // Bright airy sky-blue fill bounce card opposite the sun for joyful sunny outdoor reflections!
  const fillGeo = new THREE.PlaneGeometry(14, 9);
  const fillMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.86, 1.08, 1.30),
    side: THREE.DoubleSide
  });
  const fillCard = new THREE.Mesh(fillGeo, fillMat);
  fillCard.position.set(-14, 9, -12);
  fillCard.lookAt(0, 0, 0);
  envScene.add(fillCard);

  const rt = pmrem.fromScene(envScene, 0.035);
  skyDome.geometry.dispose();
  skyDomeMat.dispose();
  sunDiscGeo.dispose();
  sunDiscMat.dispose();
  fillGeo.dispose();
  fillMat.dispose();
  pmrem.dispose();
  return rt.texture;
}

/**
 * Dynamically upgrades or restores all `MeshToonMaterial` meshes inside a diorama group
 * to energy-conserving physically-based `MeshStandardMaterial` / `MeshPhysicalMaterial`
 * (preserving textures, vertex colors, transparency, and foliage wind sway!) with zero diorama rebuild!
 */
export function applyDioramaRtxPbrUpgrade(envGroup: THREE.Group, enabled: boolean): void {
  const matCache = new Map<string, THREE.Material>();
  const plazaPbr = enabled ? getPhotorealCourtyardPlazaPbr() : null;
  const meadowPbr = enabled ? getPhotorealMeadowGroundPbr() : null;
  const barkPbr = enabled ? getPhotorealBarkPbr() : null;
  const woodPbr = enabled ? getPhotorealWoodPlankPbr() : null;
  const stonePbr = enabled ? getPhotorealFieldstonePbr() : null;
  const shinglePbr = enabled ? getPhotorealShingleRoofPbr() : null;
  const stuccoPbr = enabled ? getPhotorealStuccoPbr() : null;
  const granitePbr = enabled ? getPhotorealGraniteRockPbr() : null;
  const petalPbr = enabled ? getBotanicalPetalPbr() : null;
  const canopyCorePbr = enabled ? getCanopyCoreFoliagePbr() : null;

  envGroup.traverse(obj => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    if (Array.isArray(mesh.material)) return;

    if (!enabled) {
      if (mesh.userData.__stdMat) {
        mesh.material = mesh.userData.__stdMat as THREE.Material;
      }
      return;
    }

    const curMat = mesh.material;
    const stdMat: THREE.Material = (mesh.userData.__stdMat as THREE.Material) ?? curMat;
    if (!(stdMat instanceof THREE.MeshToonMaterial)) return;

    mesh.userData.__stdMat = stdMat;
    const pbrSurface = String(mesh.userData?.pbrSurface ?? '');
    const cacheKey = `${stdMat.uuid}_${pbrSurface}`;
    let rtxMat = mesh.userData.__rtxMat as THREE.Material | undefined;
    if (!rtxMat) {
      rtxMat = matCache.get(cacheKey);
    }
    if (!rtxMat) {
      const isFoliageWind = Boolean(stdMat.userData?.windUniforms);
      const isBotanicalCard = Boolean(stdMat.userData?.botanicalCard);
      const isGrassBlade = Boolean(stdMat.userData?.isGrassBlade);

      if (isBotanicalCard) {
        // AAA Botanical Alpha-Cutout PBR Foliage with Tangent Normal Map + Backlit Golden Subsurface Glow!
        const cardNormal = (stdMat.userData.cardNormalMap as THREE.DataTexture | null) ?? null;
        const isGroundClump = Boolean(stdMat.userData.isGroundClump);
        const windUniforms = stdMat.userData.windUniforms as { uTime: { value: number } };
        const windStrength = Number(stdMat.userData.windStrength ?? 1.0);
        const pbr = new THREE.MeshStandardMaterial({
          color: stdMat.color.clone(),
          map: stdMat.map,
          normalMap: cardNormal,
          normalScale: new THREE.Vector2(0.75, 0.75),
          alphaTest: stdMat.alphaTest || 0.34,
          vertexColors: stdMat.vertexColors,
          side: THREE.DoubleSide,
          roughness: isGroundClump ? 0.68 : 0.62,
          metalness: 0.0,
          envMapIntensity: 0.58
        });
        pbr.onBeforeCompile = shader => {
          shader.uniforms.uTime = windUniforms.uTime;
          shader.uniforms.uWindStrength = { value: windStrength };
          shader.vertexShader =
            'uniform float uTime;\nuniform float uWindStrength;\nvarying float vLeafHeight;\n' +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              isGroundClump
                ? `#include <begin_vertex>
                   #ifdef USE_INSTANCING
                     float cPhase = instanceMatrix[3].x * 0.48 + instanceMatrix[3].z * 0.38;
                   #else
                     float cPhase = position.x * 0.48 + position.z * 0.38;
                   #endif
                   float bend = clamp(position.y / 0.48, 0.0, 1.35);
                   vLeafHeight = bend;
                   float bSq = bend * bend;
                   float gust = 0.68 + 0.42 * sin(uTime * 1.1 + cPhase * 0.4);
                   transformed.x += sin(uTime * 2.25 + cPhase * 1.9) * 0.072 * uWindStrength * gust * bSq;
                   transformed.z += cos(uTime * 1.75 + cPhase * 1.5) * 0.036 * uWindStrength * gust * bSq;`
                : `#include <begin_vertex>
                   #ifdef USE_INSTANCING
                     float wPhase = instanceMatrix[3].x * 0.55 + instanceMatrix[3].z * 0.42;
                   #else
                     float wPhase = position.x * 0.5 + position.z * 0.4;
                   #endif
                   float swayH = max(position.y - 0.30, 0.0);
                   vLeafHeight = clamp(position.y / 2.2, 0.0, 1.0);
                   float flutter = sin(uTime * 3.8 + wPhase * 2.4 + position.x * 4.5 + position.z * 4.5) * 0.022;
                   transformed.x += sin(uTime * 1.9 + wPhase) * 0.048 * swayH * uWindStrength + flutter;
                   transformed.z += cos(uTime * 1.5 + wPhase * 1.3) * 0.024 * swayH * uWindStrength + flutter * 0.6;`
            );
          shader.fragmentShader =
            'varying float vLeafHeight;\n' +
            shader.fragmentShader.replace(
              '#include <emissivemap_fragment>',
              `#include <emissivemap_fragment>
               // Natural Sunlit Chlorophyll Leaf Translucency (rich emerald depth, ZERO neon glow blowout!)
               vec3 fV = normalize(vViewPosition + vec3(1e-5));
               vec3 sunView = normalize(vec3(0.52, 0.60, 0.42));
               float backTrans = pow(clamp(dot(-fV, sunView) * 0.5 + 0.5, 0.0, 1.0), 2.1);
               vec3 goldenLeafGlow = diffuseColor.rgb * vec3(1.08, 1.04, 0.80) * (0.045 + 0.095 * backTrans * clamp(vLeafHeight, 0.30, 1.0));
               totalEmissiveRadiance += goldenLeafGlow;`
            );
        };
        pbr.customProgramCacheKey = () =>
          `ultra-botanical-card-pbr-v3-${isGroundClump ? 'g' : 't'}-${windStrength.toFixed(2)}`;
        rtxMat = pbr;
      } else if (pbrSurface === 'canopy_core' && canopyCorePbr) {
        const pbr = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: canopyCorePbr.map,
          normalMap: canopyCorePbr.normalMap,
          normalScale: new THREE.Vector2(0.82, 0.82),
          roughnessMap: canopyCorePbr.roughnessMap,
          vertexColors: true,
          roughness: 0.66,
          metalness: 0.0,
          envMapIntensity: 0.56
        });
        const windUniforms = stdMat.userData?.windUniforms as { uTime: { value: number } } | undefined;
        const windStrength = Number(stdMat.userData?.windStrength ?? 1.0);
        pbr.onBeforeCompile = shader => {
          if (windUniforms) {
            shader.uniforms.uTime = windUniforms.uTime;
            shader.uniforms.uWindStrength = { value: windStrength };
            shader.vertexShader =
              'uniform float uTime;\nuniform float uWindStrength;\n' +
              shader.vertexShader.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                 #ifdef USE_INSTANCING
                   float wPhase = instanceMatrix[3].x * 0.55 + instanceMatrix[3].z * 0.42;
                 #else
                   float wPhase = position.x * 0.5 + position.z * 0.4;
                 #endif
                 float swayH = max(position.y - 0.30, 0.0);
                 transformed.x += sin(uTime * 1.9 + wPhase) * 0.044 * swayH * uWindStrength;
                 transformed.z += cos(uTime * 1.5 + wPhase * 1.3) * 0.022 * swayH * uWindStrength;`
              );
          }
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             totalEmissiveRadiance += diffuseColor.rgb * vec3(1.06, 1.03, 0.82) * 0.045;`
          );
        };
        pbr.customProgramCacheKey = () => `ultra-canopy-core-pbr-v2-${windStrength.toFixed(2)}`;
        rtxMat = pbr;
      } else if (pbrSurface === 'petal' && petalPbr) {
        const pbr = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: petalPbr.map,
          normalMap: petalPbr.normalMap,
          normalScale: new THREE.Vector2(0.68, 0.68),
          roughnessMap: petalPbr.roughnessMap,
          vertexColors: true,
          roughness: 0.44,
          metalness: 0.0,
          envMapIntensity: 0.58
        });
        const windUniforms = stdMat.userData?.windUniforms as { uTime: { value: number } } | undefined;
        const windStrength = Number(stdMat.userData?.windStrength ?? 1.0);
        pbr.onBeforeCompile = shader => {
          if (windUniforms) {
            shader.uniforms.uTime = windUniforms.uTime;
            shader.uniforms.uWindStrength = { value: windStrength };
            shader.vertexShader =
              'uniform float uTime;\nuniform float uWindStrength;\n' +
              shader.vertexShader.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                 #ifdef USE_INSTANCING
                   float wPhase = instanceMatrix[3].x * 0.45 + instanceMatrix[3].z * 0.35;
                 #else
                   float wPhase = position.x * 0.4 + position.z * 0.3;
                 #endif
                 float swayH = clamp(position.y, 0.0, 1.2);
                 transformed.x += sin(uTime * 2.0 + wPhase) * 0.048 * swayH * uWindStrength;
                 transformed.z += cos(uTime * 1.6 + wPhase * 1.2) * 0.026 * swayH * uWindStrength;`
              );
          }
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             totalEmissiveRadiance += diffuseColor.rgb * vec3(1.08, 1.04, 0.90) * 0.055;`
          );
        };
        pbr.customProgramCacheKey = () => `ultra-botanical-petal-pbr-v2-${windStrength.toFixed(2)}`;
        rtxMat = pbr;
      } else if (pbrSurface === 'cobblestone' && plazaPbr) {
        rtxMat = new THREE.MeshStandardMaterial({
          color: stdMat.color.clone().multiplyScalar(0.94),
          map: plazaPbr.map,
          normalMap: plazaPbr.normalMap,
          normalScale: new THREE.Vector2(1.06, 1.06),
          roughnessMap: plazaPbr.roughnessMap,
          roughness: 0.60,
          metalness: 0.0,
          envMapIntensity: 0.46
        });
      } else if (pbrSurface === 'meadow' && meadowPbr) {
        const pbr = new THREE.MeshStandardMaterial({
          color: stdMat.color.clone(),
          map: meadowPbr.map,
          normalMap: meadowPbr.normalMap,
          normalScale: new THREE.Vector2(0.74, 0.74),
          roughnessMap: meadowPbr.roughnessMap,
          vertexColors: true,
          roughness: 0.85,
          metalness: 0.0,
          envMapIntensity: 0.38
        });
        pbr.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             // Subtle sunlit chlorophyll bounce so spring grass stays fresh & vivid with rich contrast!
             totalEmissiveRadiance += diffuseColor.rgb * vec3(1.03, 1.05, 0.94) * 0.025;`
          );
        };
        pbr.customProgramCacheKey = () => 'ultra-meadow-fresh-pbr-v2';
        rtxMat = pbr;
      } else if (pbrSurface === 'bark' && barkPbr) {
        rtxMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: barkPbr.map,
          normalMap: barkPbr.normalMap,
          normalScale: new THREE.Vector2(1.05, 1.05),
          roughnessMap: barkPbr.roughnessMap,
          vertexColors: true,
          roughness: 0.88,
          metalness: 0.0,
          envMapIntensity: 0.40
        });
      } else if (pbrSurface === 'granite' && granitePbr) {
        rtxMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: granitePbr.map,
          normalMap: granitePbr.normalMap,
          normalScale: new THREE.Vector2(0.95, 0.95),
          roughnessMap: granitePbr.roughnessMap,
          vertexColors: true,
          roughness: 0.62,
          metalness: 0.02,
          envMapIntensity: 0.56
        });
      } else if (pbrSurface === 'fieldstone' && stonePbr) {
        rtxMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: stonePbr.map,
          normalMap: stonePbr.normalMap,
          normalScale: new THREE.Vector2(0.82, 0.82),
          roughnessMap: stonePbr.roughnessMap,
          vertexColors: true,
          roughness: 0.76,
          metalness: 0.0,
          envMapIntensity: 0.48
        });
      } else if (pbrSurface === 'shingle_roof' && shinglePbr) {
        const pbr = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: shinglePbr.map,
          normalMap: shinglePbr.normalMap,
          normalScale: new THREE.Vector2(0.88, 0.88),
          roughnessMap: shinglePbr.roughnessMap,
          vertexColors: true,
          roughness: 0.48,
          metalness: 0.0,
          envMapIntensity: 0.56
        });
        pbr.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             // Preserve cheerful candy-pink, honey & mint roof brightness in PBR daylight!
             totalEmissiveRadiance += diffuseColor.rgb * 0.028;`
          );
        };
        pbr.customProgramCacheKey = () => 'ultra-shingle-fresh-pbr-v2';
        rtxMat = pbr;
      } else if (pbrSurface === 'wood_plank' && woodPbr) {
        rtxMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: woodPbr.map,
          normalMap: woodPbr.normalMap,
          normalScale: new THREE.Vector2(0.76, 0.76),
          roughnessMap: woodPbr.roughnessMap,
          vertexColors: true,
          roughness: 0.66,
          metalness: 0.0,
          envMapIntensity: 0.46
        });
      } else if ((pbrSurface === 'stucco' || pbrSurface === 'wood_stucco') && stuccoPbr) {
        const pbr = new THREE.MeshStandardMaterial({
          color: stdMat.color.clone(),
          map: stuccoPbr.map,
          normalMap: stuccoPbr.normalMap,
          normalScale: new THREE.Vector2(0.54, 0.54),
          roughnessMap: stuccoPbr.roughnessMap,
          vertexColors: stdMat.vertexColors,
          roughness: 0.62,
          metalness: 0.0,
          envMapIntensity: 0.48
        });
        pbr.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             totalEmissiveRadiance += diffuseColor.rgb * 0.018;`
          );
        };
        pbr.customProgramCacheKey = () => 'ultra-stucco-fresh-pbr-v2';
        rtxMat = pbr;
      } else {
        const isSoftRoad = pbrSurface === 'cobblestone_soft';
        const pbr = new THREE.MeshStandardMaterial({
          color: stdMat.color.clone(),
          emissive: stdMat.emissive.clone(),
          emissiveIntensity: stdMat.emissiveIntensity * 0.65,
          map: isSoftRoad && stuccoPbr ? stuccoPbr.map : stdMat.map,
          normalMap: isSoftRoad && stuccoPbr ? stuccoPbr.normalMap : null,
          normalScale: new THREE.Vector2(0.42, 0.42),
          vertexColors: stdMat.vertexColors,
          transparent: stdMat.transparent,
          opacity: stdMat.opacity,
          side: stdMat.side,
          roughness: isGrassBlade ? 0.62 : isFoliageWind ? 0.66 : 0.76,
          metalness: 0.0,
          envMapIntensity: isGrassBlade ? 0.48 : isFoliageWind ? 0.48 : 0.42
        });

        // Preserve live breeze sway vertex animation on 3D grass blades, reeds & wildflowers!
        if (isFoliageWind) {
          const windUniforms = stdMat.userData.windUniforms as { uTime: { value: number } };
          const windStrength = Number(stdMat.userData.windStrength ?? 1.0);
          if (isGrassBlade) {
            pbr.onBeforeCompile = shader => {
              shader.uniforms.uTime = windUniforms.uTime;
              shader.uniforms.uWindStrength = { value: windStrength };
              shader.vertexShader =
                'uniform float uTime;\nuniform float uWindStrength;\nvarying float vGrassTip;\n' +
                shader.vertexShader.replace(
                  '#include <begin_vertex>',
                  `#include <begin_vertex>
                   #ifdef USE_INSTANCING
                     float gPhase = instanceMatrix[3].x * 0.42 + instanceMatrix[3].z * 0.36;
                   #else
                     float gPhase = position.x * 0.42 + position.z * 0.36;
                   #endif
                   float bend = clamp(position.y / 0.32, 0.0, 1.25);
                   vGrassTip = bend;
                   float bSq = bend * bend;
                   float gust = 0.65 + 0.45 * sin(uTime * 1.15 + gPhase * 0.45);
                   transformed.x += sin(uTime * 2.25 + gPhase * 2.1) * 0.068 * uWindStrength * gust * bSq;
                   transformed.z += cos(uTime * 1.75 + gPhase * 1.7) * 0.036 * uWindStrength * gust * bSq;`
                );
              shader.fragmentShader =
                'varying float vGrassTip;\n' +
                shader.fragmentShader.replace(
                  '#include <emissivemap_fragment>',
                  `#include <emissivemap_fragment>
                   // Golden-hour sunlit blade-tip translucency!
                   totalEmissiveRadiance += diffuseColor.rgb * vec3(1.14, 1.04, 0.72) * (0.04 + 0.11 * clamp(vGrassTip, 0.0, 1.0));`
                );
            };
            pbr.customProgramCacheKey = () => `ultra-grass-pbr-wind-v2-${windStrength.toFixed(2)}`;
          } else {
            pbr.onBeforeCompile = shader => {
              shader.uniforms.uTime = windUniforms.uTime;
              shader.uniforms.uWindStrength = { value: windStrength };
              shader.vertexShader =
                'uniform float uTime;\nuniform float uWindStrength;\n' +
                shader.vertexShader.replace(
                  '#include <begin_vertex>',
                  `#include <begin_vertex>
                   #ifdef USE_INSTANCING
                     float wPhase = instanceMatrix[3].x * 0.45 + instanceMatrix[3].z * 0.35;
                   #else
                     float wPhase = position.x * 0.4 + position.z * 0.3;
                   #endif
                   float swayH = clamp(position.y, 0.0, 2.2);
                   transformed.x += sin(uTime * 1.9 + wPhase) * 0.055 * swayH * uWindStrength;
                   transformed.z += cos(uTime * 1.55 + wPhase * 1.2) * 0.032 * swayH * uWindStrength;`
                );
            };
            pbr.customProgramCacheKey = () => `ultra-foliage-pbr-wind-v2-${windStrength.toFixed(2)}`;
          }
        }
        rtxMat = pbr;
      }

      rtxMat.userData.disposeOnRebuild = true;
      matCache.set(cacheKey, rtxMat);
    }

    mesh.userData.__rtxMat = rtxMat;
    mesh.material = rtxMat;
  });
}

/**
 * Unified 1-Pass HDR Cinema Composite Shader (Replaces 2-Pass OutputPass + Filmic Filter!):
 * Performs Selective Linear HDR Sun-Glint Bloom (> 0.92 HDR highlights only!), Khronos Neutral
 * HDR Tone Mapping, Linear-to-sRGB Conversion, Edge-Aware Anti-Shimmer Silk Filter, and
 * Cozy Golden-Hour Cinema Grading in ONE single full-screen pass (-50% post-processing cost!).
 */
const ULTRA_CINEMA_COMPOSITE_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1024, 1024) },
    uExposure: { value: 0.96 },
    uSoftness: { value: 0.40 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uExposure;
    uniform float uSoftness;
    varying vec2 vUv;

    float luma(vec3 c) {
      return dot(c, vec3(0.299, 0.587, 0.114));
    }

    // Exact Khronos PBR Neutral HDR Tone Mapping (vivid pastel fidelity + soft highlight roll-off!)
    vec3 neutralToneMap(vec3 color) {
      const float startCompression = 0.8 - 0.04;
      const float desaturation = 0.15;
      float x = min(color.r, min(color.g, color.b));
      float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
      color -= offset;
      float peak = max(color.r, max(color.g, color.b));
      if (peak < startCompression) return max(color, 0.0);
      const float d = 1.0 - startCompression;
      float newPeak = 1.0 - d * d / (peak + d - startCompression);
      color *= newPeak / max(peak, 1e-5);
      float g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
      return max(mix(color, vec3(newPeak), g), 0.0);
    }

    vec3 linearToSrgb(vec3 c) {
      return mix(c * 12.92, pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) * 1.055 - 0.055, step(vec3(0.0031308), c));
    }

    vec3 tonemapAndSrgb(vec3 lin) {
      return linearToSrgb(neutralToneMap(max(lin * uExposure, vec3(0.0))));
    }

    vec3 extractHdrBloom(vec3 lin) {
      float peak = max(lin.r, max(lin.g, lin.b));
      float excess = max(0.0, peak - 0.90);
      return lin * (excess / max(peak, 1e-4));
    }

    void main() {
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec4 rawC = texture2D(tDiffuse, vUv);

      // 1. Selective Linear HDR Sun-Glint Bloom (triggers ONLY on HDR chrome, sunbeams, water sparkles & sirens!)
      vec2 bStep = texel * 2.4;
      vec3 b0 = extractHdrBloom(texture2D(tDiffuse, vUv + vec2( bStep.x,  bStep.y)).rgb);
      vec3 b1 = extractHdrBloom(texture2D(tDiffuse, vUv + vec2(-bStep.x,  bStep.y)).rgb);
      vec3 b2 = extractHdrBloom(texture2D(tDiffuse, vUv + vec2( bStep.x, -bStep.y)).rgb);
      vec3 b3 = extractHdrBloom(texture2D(tDiffuse, vUv + vec2(-bStep.x, -bStep.y)).rgb);
      vec3 hdrBloom = (b0 + b1 + b2 + b3) * 0.25;

      // 2. Fast Linear-Space Edge-Aware Anti-Shimmer Blend -> SINGLE Neutral ToneMap + sRGB per pixel (5x less ALU!)
      vec3 linC = rawC.rgb + hdrBloom * vec3(1.06, 0.99, 0.86) * 0.40;
      vec3 linN = texture2D(tDiffuse, vUv + vec2(0.0, -texel.y)).rgb;
      vec3 linS = texture2D(tDiffuse, vUv + vec2(0.0,  texel.y)).rgb;
      vec3 linW = texture2D(tDiffuse, vUv + vec2(-texel.x, 0.0)).rgb;
      vec3 linE = texture2D(tDiffuse, vUv + vec2( texel.x, 0.0)).rgb;

      float lC = luma(linC);
      float lN = luma(linN);
      float lS = luma(linS);
      float lW = luma(linW);
      float lE = luma(linE);
      float spikeDelta = abs(lC - (lN + lS + lW + lE) * 0.25);
      float localRange = max(max(lC, max(lN, lS)), max(lW, lE)) - min(min(lC, min(lN, lS)), min(lW, lE));
      float antiSpikeAmt = clamp(smoothstep(0.055, 0.26, spikeDelta) * 0.56 + smoothstep(0.11, 0.36, localRange) * 0.12, 0.0, 0.48);
      vec3 linSilky = mix(linC, (linN + linS + linW + linE) * 0.25, antiSpikeAmt * clamp(uSoftness * 1.4, 0.0, 0.68));
      vec3 silky = tonemapAndSrgb(linSilky);

      // 3. Peak Studio Golden-Hour Color Harmony: calm electric lime grass, rich warm sunlight vs crisp cool shadows
      float limeExcess = clamp(silky.g - max(silky.r, silky.b), 0.0, 1.0);
      silky.g -= limeExcess * 0.090;
      silky.r += limeExcess * 0.032;
      silky.b += limeExcess * 0.016;

      float lS2 = luma(silky);
      vec3 shadowTint = vec3(0.985, 0.992, 1.018);
      vec3 midTint = vec3(1.014, 1.003, 0.980);
      vec3 hiTint = vec3(1.022, 1.002, 0.962);
      vec3 toneMult = mix(
        mix(shadowTint, midTint, smoothstep(0.10, 0.54, lS2)),
        hiTint,
        smoothstep(0.54, 0.94, lS2)
      );
      vec3 graded = silky * toneMult;

      // Subtle micro-contrast S-curve for studio depth without crushing shadows or blowing out cream paving
      vec3 sCurve = graded * graded * (3.0 - 2.0 * graded);
      graded = mix(graded, sCurve, 0.09);

      // Filmic anti-glare soft shoulder (> 0.86) so white roofs & stonework stay creamy and eye-comfortable
      vec3 shoulder = 0.86 + 0.14 * (1.0 - exp(-(max(graded - 0.86, 0.0)) / 0.16));
      graded = mix(graded, shoulder, step(vec3(0.86), graded));

      // Vibrant sunlit saturation polish (+4% natural vividness!)
      float lG = luma(graded);
      graded = mix(vec3(lG), graded, 1.04);

      // Dreamy upper-right golden sun corner radiance + whisper-soft studio framing
      float sunCorner = clamp(1.0 - length((vUv - vec2(0.88, 0.96)) * vec2(1.10, 1.30)), 0.0, 1.0);
      graded += vec3(1.0, 0.94, 0.78) * pow(sunCorner, 2.3) * 0.036;
      vec2 centeredUv = (vUv - 0.5) * vec2(1.0, 0.88);
      float softVig = smoothstep(0.54, 0.96, length(centeredUv));
      graded = mix(graded, graded * vec3(0.948, 0.936, 0.922), softVig * 0.40);

      gl_FragColor = vec4(clamp(graded, 0.0, 1.0), rawC.a);
    }
  `
};

/**
 * High-FPS Single-Pass Hardware MSAA Ultra HDR Post-Processing Composer:
 * Single-pass WebGL2 2x MSAA HDR RenderPass -> Unified HDR Bloom + Neutral ToneMap + Cinema Filmic Pass!
 * Eliminates the extra OutputPass framebuffer copy (-50% post-processing fillrate cost!).
 */
export class RtxPostComposer {
  private readonly composer: EffectComposer;
  private readonly filmicPass: ShaderPass;
  private readonly renderTarget: THREE.WebGLRenderTarget;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    dpr: number,
    _isMobile: boolean
  ) {
    const safeW = Math.max(256, Math.floor(width));
    const safeH = Math.max(256, Math.floor(height));

    // Hardware WebGL2 2x MSAA Half-Float RT -> silky smooth edges at HALF the MSAA resolve bandwidth of 4x!
    this.renderTarget = new THREE.WebGLRenderTarget(safeW, safeH, {
      type: THREE.HalfFloatType,
      colorSpace: THREE.LinearSRGBColorSpace,
      samples: 2
    });

    this.composer = new EffectComposer(renderer, this.renderTarget);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(safeW, safeH);

    // 1. Single Scene HDR Render Pass
    this.composer.addPass(new RenderPass(scene, camera));

    // 2. Unified Single-Pass HDR Sun-Glint Bloom + Neutral ToneMap + Edge-Aware Silk + Cinema Grading!
    this.filmicPass = new ShaderPass(ULTRA_CINEMA_COMPOSITE_SHADER);
    this.filmicPass.uniforms.uResolution.value.set(safeW * dpr, safeH * dpr);
    this.filmicPass.uniforms.uExposure.value = 0.96;
    this.filmicPass.uniforms.uSoftness.value = 0.40;
    this.composer.addPass(this.filmicPass);
  }

  public setSize(width: number, height: number, dpr: number): void {
    const safeW = Math.max(256, Math.floor(width));
    const safeH = Math.max(256, Math.floor(height));
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(safeW, safeH);
    this.filmicPass.uniforms.uResolution.value.set(safeW * dpr, safeH * dpr);
  }

  public render(): void {
    this.composer.render();
  }

  public dispose(): void {
    this.filmicPass.dispose();
    this.renderTarget.dispose();
    this.composer.dispose();
  }
}
