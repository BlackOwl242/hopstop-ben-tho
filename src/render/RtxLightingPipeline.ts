import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { N8AOPass } from 'n8ao';
import { getCozyCraftGrainMap } from './shaders/CozyToyMaterial';

let sharedRtxCartMat: THREE.MeshPhysicalMaterial | null = null;
let sharedRtxRotatorMat: THREE.MeshPhysicalMaterial | null = null;

/**
 * Glossy Automotive-Lacquer Clearcoat PBR Material for Ultra Vehicles:
 * Calibrated energy-conserving enamel + crisp clearcoat sky reflections (vivid colors, zero whitewash!).
 */
export function getRtxClearcoatCartMaterial(): THREE.MeshPhysicalMaterial {
  if (sharedRtxCartMat) return sharedRtxCartMat;
  sharedRtxCartMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: getCozyCraftGrainMap(),
    vertexColors: true,
    roughness: 0.30,
    metalness: 0.05,
    clearcoat: 0.88,
    clearcoatRoughness: 0.14,
    reflectivity: 0.88,
    envMapIntensity: 0.92
  });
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

  // Calibrated outdoor sky-to-meadow reflection dome (rich chromatic reflections, never blown-out white!)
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
        vec3 zenith = vec3(0.32, 0.56, 0.86);
        vec3 horizon = vec3(0.86, 0.78, 0.66);
        vec3 ground = vec3(0.28, 0.36, 0.22);
        vec3 col = y >= 0.0
          ? mix(horizon, zenith, smoothstep(0.0, 0.65, y))
          : mix(horizon * 0.75, ground, smoothstep(0.0, 0.45, -y));
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(24, 24, 16), skyDomeMat);
  envScene.add(skyDome);

  // Tight golden sun disc strictly for crisp specular glints on clearcoat paint & water!
  const sunDiscGeo = new THREE.SphereGeometry(2.1, 14, 10);
  const sunDiscMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.3, 1.75) });
  const sunDisc = new THREE.Mesh(sunDiscGeo, sunDiscMat);
  sunDisc.position.set(11, 18, 12);
  envScene.add(sunDisc);

  // Subtle cool-sky fill card on opposite side for realistic 3D rim reflections on curved fenders
  const fillGeo = new THREE.PlaneGeometry(12, 8);
  const fillMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.75, 0.92, 1.15),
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
  const matCache = new Map<THREE.Material, THREE.Material>();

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
    let rtxMat = mesh.userData.__rtxMat as THREE.Material | undefined;
    if (!rtxMat) {
      rtxMat = matCache.get(stdMat);
    }
    if (!rtxMat) {
      const isFoliageWind = Boolean(stdMat.userData?.windUniforms);
      const isArchitectural = !isFoliageWind && !stdMat.map && stdMat.vertexColors === true;

      if (isArchitectural) {
        rtxMat = new THREE.MeshPhysicalMaterial({
          color: stdMat.color.clone(),
          emissive: stdMat.emissive.clone(),
          emissiveIntensity: stdMat.emissiveIntensity * 0.5,
          vertexColors: stdMat.vertexColors,
          transparent: stdMat.transparent,
          opacity: stdMat.opacity,
          side: stdMat.side,
          roughness: 0.56,
          metalness: 0.02,
          clearcoat: 0.24,
          clearcoatRoughness: 0.28,
          envMapIntensity: 0.58
        });
      } else {
        const pbr = new THREE.MeshStandardMaterial({
          color: stdMat.color.clone(),
          emissive: stdMat.emissive.clone(),
          emissiveIntensity: stdMat.emissiveIntensity * 0.5,
          map: stdMat.map,
          vertexColors: stdMat.vertexColors,
          transparent: stdMat.transparent,
          opacity: stdMat.opacity,
          side: stdMat.side,
          roughness: isFoliageWind ? 0.74 : 0.86,
          metalness: 0.0,
          envMapIntensity: isFoliageWind ? 0.42 : 0.36
        });

        // Preserve live breeze sway vertex animation on foliage & wildflower instanced meshes!
        if (isFoliageWind) {
          const windUniforms = stdMat.userData.windUniforms as { uTime: { value: number } };
          const windStrength = Number(stdMat.userData.windStrength ?? 1.0);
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
        rtxMat = pbr;
      }

      rtxMat.userData.disposeOnRebuild = true;
      matCache.set(stdMat, rtxMat);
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

      // Keep pastel colors rich and crisp under ACES Filmic tone mapping
      float lS = luma(sharp);
      vec3 graded = mix(vec3(lS), sharp, 1.07);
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

    // 1. Real-Time Contact Ambient Occlusion + Beauty Pass (warm sunlit cocoa crevices!)
    let attachedN8ao = false;
    try {
      const aoPass = new N8AOPass(scene, camera, safeW, safeH);
      aoPass.configuration.gammaCorrection = false; // Handled cleanly once by OutputPass!
      aoPass.configuration.aoRadius = 1.40;
      aoPass.configuration.distanceFalloff = 1.20;
      aoPass.configuration.intensity = 2.35;
      aoPass.configuration.color = new THREE.Color(0x3e2414);
      aoPass.configuration.halfRes = isMobile;
      aoPass.configuration.aoSamples = isMobile ? 8 : 16;
      aoPass.configuration.denoiseSamples = isMobile ? 4 : 8;
      aoPass.configuration.denoiseRadius = 8;
      aoPass.configuration.denoiseIterations = 2;
      this.composer.addPass(aoPass);
      this.n8aoPass = aoPass;
      attachedN8ao = true;
    } catch {
      attachedN8ao = false;
    }

    if (!attachedN8ao) {
      this.composer.addPass(new RenderPass(scene, camera));
    }

    // 2. Ultra-Selective HDR Specular & Siren Bloom (high threshold 1.38 -> NEVER washes out sunlit ground!)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(safeW, safeH),
      0.16, // subtle premium highlight shimmer
      0.42,
      1.38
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
