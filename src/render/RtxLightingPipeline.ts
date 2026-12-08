import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { N8AOPass } from 'n8ao';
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
    normalScale: new THREE.Vector2(0.05, 0.05),
    vertexColors: true,
    roughness: 0.24,
    metalness: 0.10,
    clearcoat: 0.96,
    clearcoatRoughness: 0.09,
    reflectivity: 0.94,
    envMapIntensity: 1.05
  });
  mat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       float vLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
       // Dark vulcanized rubber tires & wheel-well liners -> crisp matte rubber!
       float rubberMask = 1.0 - smoothstep(0.06, 0.16, vLum);
       // Sky-tinted glass windshields & windows -> sleek mirror automotive glass!
       float glassMask = smoothstep(0.08, 0.22, diffuseColor.b - diffuseColor.r) * smoothstep(0.50, 0.72, diffuseColor.g);
       roughnessFactor = mix(roughnessFactor, 0.90, rubberMask);
       roughnessFactor = mix(roughnessFactor, 0.05, glassMask);`
    );
  };
  mat.customProgramCacheKey = () => 'hopstop-ultra-automotive-multimat-v2';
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
    roughness: 0.22,
    metalness: 0.10,
    clearcoat: 0.95,
    clearcoatRoughness: 0.09,
    envMapIntensity: 1.05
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
        vec3 zenith = vec3(0.36, 0.72, 1.06);
        vec3 horizon = vec3(1.26, 1.14, 0.88);
        vec3 ground = vec3(0.56, 0.74, 0.38);
        vec3 col = y >= 0.0
          ? mix(horizon, zenith, smoothstep(0.0, 0.56, y))
          : mix(horizon * 0.86, ground, smoothstep(0.0, 0.42, -y));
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
        const pbr = new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          map: petalPbr.map,
          normalMap: petalPbr.normalMap,
          normalScale: new THREE.Vector2(0.68, 0.68),
          roughnessMap: petalPbr.roughnessMap,
          vertexColors: true,
          roughness: 0.48,
          metalness: 0.0,
          clearcoat: 0.16,
          clearcoatRoughness: 0.34,
          envMapIntensity: 0.62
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
        rtxMat = new THREE.MeshPhysicalMaterial({
          color: stdMat.color.clone(),
          map: plazaPbr.map,
          normalMap: plazaPbr.normalMap,
          normalScale: new THREE.Vector2(0.88, 0.88),
          roughnessMap: plazaPbr.roughnessMap,
          roughness: 0.74,
          metalness: 0.0,
          clearcoat: 0.14,
          clearcoatRoughness: 0.34,
          envMapIntensity: 0.56
        });
      } else if (pbrSurface === 'meadow' && meadowPbr) {
        rtxMat = new THREE.MeshStandardMaterial({
          color: stdMat.color.clone(),
          map: meadowPbr.map,
          normalMap: meadowPbr.normalMap,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: meadowPbr.roughnessMap,
          vertexColors: true,
          roughness: 0.86,
          metalness: 0.0,
          envMapIntensity: 0.42
        });
      } else if (pbrSurface === 'bark' && barkPbr) {
        rtxMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: barkPbr.map,
          normalMap: barkPbr.normalMap,
          normalScale: new THREE.Vector2(1.15, 1.15),
          roughnessMap: barkPbr.roughnessMap,
          vertexColors: true,
          roughness: 0.90,
          metalness: 0.0,
          envMapIntensity: 0.40
        });
      } else if (pbrSurface === 'granite' && granitePbr) {
        rtxMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: granitePbr.map,
          normalMap: granitePbr.normalMap,
          normalScale: new THREE.Vector2(1.10, 1.10),
          roughnessMap: granitePbr.roughnessMap,
          vertexColors: true,
          roughness: 0.62,
          metalness: 0.04,
          envMapIntensity: 0.65
        });
      } else if (pbrSurface === 'fieldstone' && stonePbr) {
        rtxMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: stonePbr.map,
          normalMap: stonePbr.normalMap,
          normalScale: new THREE.Vector2(0.95, 0.95),
          roughnessMap: stonePbr.roughnessMap,
          vertexColors: true,
          roughness: 0.78,
          metalness: 0.02,
          envMapIntensity: 0.52
        });
      } else if (pbrSurface === 'shingle_roof' && shinglePbr) {
        rtxMat = new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          map: shinglePbr.map,
          normalMap: shinglePbr.normalMap,
          normalScale: new THREE.Vector2(1.05, 1.05),
          roughnessMap: shinglePbr.roughnessMap,
          vertexColors: true,
          roughness: 0.56,
          metalness: 0.02,
          clearcoat: 0.22,
          clearcoatRoughness: 0.36,
          envMapIntensity: 0.60
        });
      } else if (pbrSurface === 'wood_plank' && woodPbr) {
        rtxMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: woodPbr.map,
          normalMap: woodPbr.normalMap,
          normalScale: new THREE.Vector2(0.82, 0.82),
          roughnessMap: woodPbr.roughnessMap,
          vertexColors: true,
          roughness: 0.68,
          metalness: 0.02,
          envMapIntensity: 0.52
        });
      } else if ((pbrSurface === 'stucco' || pbrSurface === 'wood_stucco') && stuccoPbr) {
        rtxMat = new THREE.MeshPhysicalMaterial({
          color: stdMat.color.clone(),
          map: stuccoPbr.map,
          normalMap: stuccoPbr.normalMap,
          normalScale: new THREE.Vector2(0.55, 0.55),
          roughnessMap: stuccoPbr.roughnessMap,
          vertexColors: stdMat.vertexColors,
          roughness: 0.64,
          metalness: 0.02,
          clearcoat: 0.14,
          clearcoatRoughness: 0.38,
          envMapIntensity: 0.54
        });
      } else {
        const pbr = new THREE.MeshStandardMaterial({
          color: stdMat.color.clone(),
          emissive: stdMat.emissive.clone(),
          emissiveIntensity: stdMat.emissiveIntensity * 0.5,
          map: pbrSurface === 'cobblestone_soft' && stuccoPbr ? stuccoPbr.map : stdMat.map,
          normalMap: pbrSurface === 'cobblestone_soft' && stuccoPbr ? stuccoPbr.normalMap : null,
          normalScale: new THREE.Vector2(0.45, 0.45),
          vertexColors: stdMat.vertexColors,
          transparent: stdMat.transparent,
          opacity: stdMat.opacity,
          side: stdMat.side,
          roughness: isGrassBlade ? 0.64 : isFoliageWind ? 0.68 : 0.80,
          metalness: 0.0,
          envMapIntensity: isGrassBlade ? 0.54 : isFoliageWind ? 0.54 : 0.48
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
 * Robust Contrast-Adaptive Sharpening (RCAS) + Subtle Natural Clarity Pass:
 * Runs in sRGB space right after `OutputPass` to keep rabbit fur, eyes, car contours & bricks
 * crystal-sharp without haloing or over-brightening!
 */
const ULTRA_RCAS_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1024, 1024) },
    uSharpness: { value: 0.48 }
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
    uniform float uSharpness;
    varying vec2 vUv;

    float luma(vec3 c) {
      return dot(c, vec3(0.299, 0.587, 0.114));
    }

    void main() {
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec4 centerSample = texture2D(tDiffuse, vUv);
      vec3 e = centerSample.rgb;
      vec3 b = texture2D(tDiffuse, vUv + vec2(0.0, -texel.y)).rgb;
      vec3 d = texture2D(tDiffuse, vUv + vec2(-texel.x, 0.0)).rgb;
      vec3 f = texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb;
      vec3 h = texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb;

      float lE = luma(e);
      float lMin = min(lE, min(min(luma(b), luma(h)), min(luma(d), luma(f))));
      float lMax = max(lE, max(max(luma(b), luma(h)), max(luma(d), luma(f))));

      float peak = mix(-0.125, -0.21, clamp(uSharpness, 0.0, 1.0));
      float amp = clamp(min(lMin, 1.0 - lMax) / max(lMax, 0.0001), 0.0, 1.0);
      float w = sqrt(amp) * peak;

      vec3 sharp = (e + w * (b + d + f + h)) / max(1.0 + 4.0 * w, 0.0001);
      sharp = clamp(sharp, 0.0, 1.0);

      // Balanced Crisp Golden-Daylight Grading (fresh & sunlit like High, with deeper contrast & ZERO yellow blowout!)
      float lS = luma(sharp);
      vec3 shadowTone = vec3(0.96, 0.99, 1.03);
      vec3 sunHighlightTone = vec3(1.03, 1.00, 0.94);
      vec3 graded = sharp * mix(shadowTone, sunHighlightTone, smoothstep(0.20, 0.88, lS));
      graded = mix(graded, graded * graded * (3.0 - 2.0 * graded), 0.10);
      float lG = luma(graded);
      graded = mix(vec3(lG), graded, 1.12);

      // Subtle warm golden sky glow at upper-right corner
      float sunCorner = clamp(1.0 - length((vUv - vec2(0.88, 0.96)) * vec2(1.15, 1.35)), 0.0, 1.0);
      float rayAngle = atan(vUv.y - 1.04, vUv.x - 0.94);
      float rays = 0.55 + 0.45 * sin(rayAngle * 14.0) * cos(rayAngle * 7.0 + 0.8);
      float sunVeil = pow(sunCorner, 2.3) * (0.024 + 0.020 * rays);
      graded += vec3(1.0, 0.92, 0.68) * sunVeil;

      gl_FragColor = vec4(clamp(graded, 0.0, 1.0), centerSample.a);
    }
  `
};

/**
 * Self-Contained Ultra Lighting HDR Post-Processing Composer:
 * N8AO Real-Time Contact Ambient Occlusion -> Selective HDR Specular Bloom (strict threshold 1.38!) ->
 * SMAA Edge Anti-Aliasing -> ACES Filmic OutputPass -> Contrast-Adaptive Super-Sharpening!
 */
export class RtxPostComposer {
  private readonly composer: EffectComposer;
  private readonly n8aoPass: N8AOPass | null = null;
  private readonly bloomPass: UnrealBloomPass;
  private readonly smaaPass: SMAAPass;
  private readonly rcasPass: ShaderPass;
  private readonly renderTarget: THREE.WebGLRenderTarget;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    dpr: number,
    isMobile: boolean
  ) {
    const safeW = Math.max(256, Math.floor(width));
    const safeH = Math.max(256, Math.floor(height));

    this.renderTarget = new THREE.WebGLRenderTarget(safeW, safeH, {
      type: THREE.HalfFloatType,
      colorSpace: THREE.LinearSRGBColorSpace
    });

    this.composer = new EffectComposer(renderer, this.renderTarget);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(safeW, safeH);

    // 1. Performance-Optimized Sunlit Contact Ambient Occlusion (halfRes = 2.2x faster, warm bright shadow tint!)
    let attachedN8ao = false;
    try {
      const aoPass = new N8AOPass(scene, camera, safeW, safeH);
      aoPass.configuration.gammaCorrection = false; // Handled cleanly once by OutputPass!
      aoPass.configuration.aoRadius = 0.74;
      aoPass.configuration.distanceFalloff = 1.25;
      aoPass.configuration.intensity = 1.08;
      aoPass.configuration.color = new THREE.Color(0x4c3d28);
      aoPass.configuration.halfRes = true;
      aoPass.configuration.aoSamples = isMobile ? 4 : 6;
      aoPass.configuration.denoiseSamples = 4;
      aoPass.configuration.denoiseRadius = 6;
      aoPass.configuration.denoiseIterations = 1;
      this.composer.addPass(aoPass);
      this.n8aoPass = aoPass;
      attachedN8ao = true;
    } catch {
      attachedN8ao = false;
    }

    if (!attachedN8ao) {
      this.composer.addPass(new RenderPass(scene, camera));
    }

    // 2. Selective Golden Specular & Water-Sparkle Bloom (zero milky washout!)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(safeW, safeH),
      0.14,
      0.42,
      1.36
    );
    this.composer.addPass(this.bloomPass);

    // 3. Sub-Pixel Morphological Anti-Aliasing (razor-clean edges on cars, badges & rabbits)
    this.smaaPass = new SMAAPass(Math.round(safeW * dpr), Math.round(safeH * dpr));
    this.composer.addPass(this.smaaPass);

    // 4. ACES Filmic HDR Tone Mapping + Linear-to-sRGB Conversion (strictly once!)
    this.composer.addPass(new OutputPass());

    // 5. Adaptive Super-Sharpness Pass for Retina clarity
    this.rcasPass = new ShaderPass(ULTRA_RCAS_SHADER);
    this.rcasPass.uniforms.uResolution.value.set(safeW * dpr, safeH * dpr);
    this.rcasPass.uniforms.uSharpness.value = 0.48;
    this.composer.addPass(this.rcasPass);
  }

  public setSize(width: number, height: number, dpr: number): void {
    const safeW = Math.max(256, Math.floor(width));
    const safeH = Math.max(256, Math.floor(height));
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(safeW, safeH);
    this.rcasPass.uniforms.uResolution.value.set(safeW * dpr, safeH * dpr);
  }

  public render(): void {
    this.composer.render();
  }

  public dispose(): void {
    this.n8aoPass?.dispose();
    this.bloomPass.dispose();
    this.smaaPass.dispose();
    this.rcasPass.dispose();
    this.renderTarget.dispose();
    this.composer.dispose();
  }
}
