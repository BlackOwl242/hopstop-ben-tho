import * as THREE from 'three';
import { LEAF_BILLBOARD_DECL, LEAF_BILLBOARD_PROJECT, keepFrameOpaque } from './cartoon/CartoonFoliage';
import { GRASS_UP_NORMAL_CHUNK } from './cartoon/CartoonShading';
import { getBotanicalPetalPbr } from './shaders/PhotorealPbrTextures';
import { createUltraSurfaceMaterial, createUltraUvMaterial, useAnalyticSky } from './ultra/UltraMaterials';
import { UltraSurfaceKind, getUltraFoliageAtlas, getUltraGrassTuft } from './ultra/UltraTextures';

export { RtxPostComposer } from './ultra/UltraPost';

/** Which realistic material replaces each storybook surface. */
const ULTRA_SURFACES: Record<string, UltraSurfaceKind> = {
  cobblestone: 'slabs',
  cobblestone_soft: 'gravel',
  road: 'setts',
  meadow: 'turf',
  bark: 'bark',
  fieldstone: 'fieldstone',
  granite: 'rock',
  stucco: 'plaster',
  wood_stucco: 'plaster'
};

let sharedRtxRotatorMat: THREE.MeshPhysicalMaterial | null = null;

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
 * Dynamically upgrades or restores all `MeshToonMaterial` meshes inside a diorama group
 * to energy-conserving physically-based `MeshStandardMaterial` / `MeshPhysicalMaterial`
 * (preserving textures, vertex colors, transparency, and foliage wind sway!) with zero diorama rebuild!
 */
export function applyDioramaRtxPbrUpgrade(envGroup: THREE.Group, enabled: boolean): void {
  const matCache = new Map<string, THREE.Material>();
  const petalPbr = enabled ? getBotanicalPetalPbr() : null;

  envGroup.traverse(obj => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    // Drawn contours belong to the storybook modes only.
    if (mesh.userData.isInk) mesh.visible = !enabled;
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
          map: (isGroundClump ? getUltraGrassTuft() : null) ?? stdMat.map,
          normalMap: isGroundClump ? null : cardNormal,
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
               ${isGroundClump ? 'diffuseColor.rgb = texture2D(map, vMapUv).rgb * mix(0.8, 1.35, vMapUv.y) * mix(vec3(1.0), diffuseColor.rgb / max(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.02), 0.12);' : ''}
               vec3 goldenLeafGlow = diffuseColor.rgb * vec3(1.08, 1.04, 0.80) * (0.045 + 0.095 * backTrans * clamp(vLeafHeight, 0.30, 1.0));
               totalEmissiveRadiance += goldenLeafGlow;`
            );
          if (isGroundClump) {
            shader.vertexShader =
              LEAF_BILLBOARD_DECL + shader.vertexShader.replace('#include <project_vertex>', LEAF_BILLBOARD_PROJECT);
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <normal_fragment_maps>',
              GRASS_UP_NORMAL_CHUNK
            );
          }
        };
        pbr.customProgramCacheKey = () =>
          `ultra-botanical-card-pbr-v8-${isGroundClump ? 'g' : 't'}-${windStrength.toFixed(2)}`;
        rtxMat = pbr;
      } else if (pbrSurface === 'canopy_core') {
        const pbr = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: getUltraFoliageAtlas() ?? stdMat.map,
          alphaTest: stdMat.alphaTest,
          alphaToCoverage: stdMat.alphaToCoverage,
          vertexColors: true,
          roughness: 0.7,
          metalness: 0.0,
          envMapIntensity: 0.7
        });
        const windUniforms = stdMat.userData?.windUniforms as { uTime: { value: number } } | undefined;
        const windStrength = Number(stdMat.userData?.windStrength ?? 1.0);
        pbr.onBeforeCompile = shader => {
          if (windUniforms) {
            shader.uniforms.uTime = windUniforms.uTime;
            shader.uniforms.uWindStrength = { value: windStrength };
            shader.vertexShader =
              LEAF_BILLBOARD_DECL +
              'uniform float uTime;\nuniform float uWindStrength;\n' +
              shader.vertexShader.replace('#include <project_vertex>', LEAF_BILLBOARD_PROJECT).replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                 #ifdef USE_INSTANCING
                   float wPhase = instanceMatrix[3].x * 0.55 + instanceMatrix[3].z * 0.42;
                 #else
                   float wPhase = position.x * 0.5 + position.z * 0.4;
                 #endif
                 float swayH = max(position.y - 0.30, 0.0);
                 transformed.x += sin(uTime * 1.9 + wPhase) * 0.044 * swayH * uWindStrength;
                 transformed += normal * sin(uTime * 3.0 + wPhase * 2.0 + dot(position, vec3(2.6, 1.7, 2.2))) * 0.015 * min(uWindStrength, 1.8);
                 transformed.z += cos(uTime * 1.5 + wPhase * 1.3) * 0.022 * swayH * uWindStrength;`
              );
          }
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
             {
               // Candy tints become chlorophyll: darker, less saturated, greens leaning to olive
               float fl = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
               vec3 leafC = mix(vec3(fl), diffuseColor.rgb, 0.86);
               float green = clamp((leafC.g - max(leafC.r, leafC.b)) * 6.0, 0.0, 1.0);
               leafC *= mix(vec3(1.18, 0.98, 1.06), vec3(0.86, 0.80, 0.34), green);
               diffuseColor.rgb = max(leafC, vec3(0.0));
             }
             #if NUM_DIR_LIGHTS > 0
               // Sun shining through thin leaves on the far side
               float through = max(0.0, dot(-normalize(vNormal), directionalLights[0].direction)) * 0.5 + 0.12;
               totalEmissiveRadiance += diffuseColor.rgb * vec3(1.25, 1.2, 0.5) * through * 0.35;
             #endif`
          );
        };
        pbr.customProgramCacheKey = () => `ultra-canopy-core-pbr-v7-${windStrength.toFixed(2)}`;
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
             {
               // Petals keep their hue; stems and leaves lose the neon
               float pl = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
               float leafy = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * 5.0, 0.0, 1.0);
               diffuseColor.rgb = mix(vec3(pl), diffuseColor.rgb, 0.88) * mix(vec3(0.84), vec3(0.54, 0.50, 0.30), leafy);
             }`
          );
        };
        pbr.customProgramCacheKey = () => `ultra-botanical-petal-pbr-v4-${windStrength.toFixed(2)}`;
        rtxMat = pbr;
      } else if (ULTRA_SURFACES[pbrSurface]) {
        rtxMat = createUltraSurfaceMaterial(stdMat, ULTRA_SURFACES[pbrSurface]);
      } else if (pbrSurface === 'wood_plank' || pbrSurface === 'shingle_roof') {
        rtxMat = createUltraUvMaterial(pbrSurface === 'wood_plank' ? 'wood' : 'tiles');
      } else {
        const pbr = new THREE.MeshStandardMaterial({
          color: stdMat.color.clone(),
          emissive: stdMat.emissive.clone(),
          emissiveIntensity: stdMat.emissiveIntensity * 0.65,
          map: stdMat.map,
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
                   diffuseColor.rgb *= vec3(0.74, 0.76, 0.42);
                   totalEmissiveRadiance += diffuseColor.rgb * vec3(1.14, 1.04, 0.72) * (0.04 + 0.11 * clamp(vGrassTip, 0.0, 1.0));`
                );
              shader.fragmentShader = shader.fragmentShader.replace(
                '#include <normal_fragment_maps>',
                GRASS_UP_NORMAL_CHUNK
              );
            };
            pbr.customProgramCacheKey = () => `ultra-grass-pbr-wind-v6-${windStrength.toFixed(2)}`;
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

      if (rtxMat instanceof THREE.MeshStandardMaterial) useAnalyticSky(rtxMat);
      rtxMat.shadowSide = stdMat.shadowSide;
      if (rtxMat.alphaToCoverage) keepFrameOpaque(rtxMat);
      rtxMat.userData.disposeOnRebuild = true;
      matCache.set(cacheKey, rtxMat);
    }

    mesh.userData.__rtxMat = rtxMat;
    mesh.material = rtxMat;
  });
}
