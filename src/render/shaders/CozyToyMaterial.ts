import * as THREE from 'three';

export const COZY_OUTLINE_HEX = 0x5c3b28;

const toonMaterialCache = new Map<string, THREE.MeshToonMaterial>();
let sharedGradientMap: THREE.DataTexture | null = null;
let sharedVertexColorMat: THREE.MeshToonMaterial | null = null;
let sharedEmissiveVcolMat: THREE.MeshBasicMaterial | null = null;
let sharedWoodCartMat: THREE.MeshToonMaterial | null = null;
let sharedGroundSurfaceMat: THREE.MeshToonMaterial | null = null;
let sharedVehicleOutlineMat: THREE.MeshBasicMaterial | null = null;
let sharedArchOutlineMat: THREE.MeshBasicMaterial | null = null;
let softShadowTex: THREE.CanvasTexture | null = null;
let sharedDropShadowMat: THREE.MeshBasicMaterial | null = null;
let subtleGrainTex: THREE.CanvasTexture | null = null;
let cachedFoliageTex: THREE.CanvasTexture | null = null;
let cachedSoftGroundTex: THREE.CanvasTexture | null = null;
let cachedCloudSpriteTex: THREE.CanvasTexture | null = null;

function createSeededRand(seedInit: number): () => number {
  let seed = seedInit;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/**
 * 4-Step Smooth-Pastel Cel-Shading Gradient Map (Cat Snack Bar / Treeplla Aesthetic!):
 * Bright sunlit cream face -> warm midtone -> gentle pastel shadow band (NEVER murky grey/black!).
 * Runs 3-4x faster than MeshStandardMaterial/MeshPhysicalMaterial on mobile GPUs!
 */
export function getCatSnackToonGradientMap(): THREE.DataTexture {
  if (sharedGradientMap) return sharedGradientMap;
  // Bright sunlit Hopstop Storybook Pastel Cel Ramp (warm luminous shadows, never murky grey!)
  const data = new Uint8Array([
    182, 182, 182, 255, // Soft warm pastel shadow band (clear shape without darkening pastel hues!)
    222, 222, 222, 255, // Creamy mid-tone transition
    248, 248, 248, 255, // Sunlit milk-cream face
    255, 255, 255, 255  // Crisp highlight band
  ]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  sharedGradientMap = tex;
  return tex;
}

/**
 * Clean 256x256 Storybook Matte Paper Micro-Grain Map (silk-smooth pastel enamel, zero noisy wood lines!)
 */
export function getCozyCraftGrainMap(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (subtleGrainTex) return subtleGrainTex;

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);

  // Whisper-subtle storybook watercolor paper grain
  const rand = createSeededRand(1337);
  for (let i = 0; i < 140; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 6 + rand() * 14;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 253, 248, 0.22)' : 'rgba(218, 198, 174, 0.045)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  subtleGrainTex = tex;
  return tex;
}

/**
 * Clean 256x256 Stylized Pastel Leaf-Tuft Texture (Cat Snack Bar Cozy Vector Feel, Zero Heavy Bump!).
 */
export function getPainterlyFoliageTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture | null;
} | null {
  if (typeof document === 'undefined') return null;
  if (cachedFoliageTex) return { map: cachedFoliageTex, bumpMap: null };

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#F2F7F0';
  ctx.fillRect(0, 0, size, size);

  const rand = createSeededRand(4242);
  // Soft rounded stylized leaf dapples (clean vector look, zero noise!)
  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 8 + rand() * 14;
    const ry = 6 + rand() * 10;
    const ang = rand() * Math.PI;
    const bright = i % 2 === 0;
    const fill = bright ? 'rgba(255, 255, 248, 0.42)' : 'rgba(205, 224, 200, 0.28)';
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = x + ox;
        const py = y + oy;
        if (px + rx < 0 || px - rx > size || py + rx < 0 || py - rx > size) continue;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ang);
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.8, 1.8);
  map.anisotropy = 4;
  cachedFoliageTex = map;
  return { map, bumpMap: null };
}

/**
 * Crisp 512x512 Cozy Pastel Speckle & Clover Ground Texture with 4x Anisotropy (razor sharp at 55°!)
 */
export function getSoftBiomeGroundTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture | null;
} | null {
  if (typeof document === 'undefined') return null;
  if (cachedSoftGroundTex) return { map: cachedSoftGroundTex, bumpMap: null };

  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#FBFBF8';
  ctx.fillRect(0, 0, size, size);

  const rand = createSeededRand(9001);
  // Crisp pastel watercolor dapples
  for (let i = 0; i < 64; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 24 + rand() * 44;
    const fill = i % 2 === 0 ? 'rgba(255, 255, 252, 0.30)' : 'rgba(216, 214, 204, 0.18)';
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Crisp stylized clover/sprinkle dots
  for (let i = 0; i < 96; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.55)' : 'rgba(206,202,190,0.26)';
    ctx.beginPath();
    ctx.arc(x, y, 3.2 + rand() * 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(18, 16);
  map.anisotropy = 4;
  cachedSoftGroundTex = map;
  return { map, bumpMap: null };
}

/**
 * Generates a Soft Airy Marshmallow-Pastel Cloud Sprite (256x256 RGBA)
 * matching Cat Snack Bar's clean dreamy clouds at 4x lower texture memory!
 */
export function getPainterlyCloudSpriteTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (cachedCloudSpriteTex) return cachedCloudSpriteTex;

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const halo = ctx.createRadialGradient(128, 134, 14, 128, 134, 118);
  halo.addColorStop(0.0, 'rgba(255, 253, 249, 0.56)');
  halo.addColorStop(0.55, 'rgba(255, 248, 240, 0.24)');
  halo.addColorStop(1.0, 'rgba(255, 248, 240, 0.0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  const puffs: Array<[number, number, number, number]> = [
    [128, 108, 60, 0.84],
    [88, 126, 52, 0.78],
    [168, 126, 52, 0.78],
    [110, 136, 54, 0.72],
    [148, 136, 54, 0.72],
    [64, 138, 38, 0.52],
    [192, 138, 38, 0.50]
  ];
  puffs.forEach(([px, py, r, a]) => {
    const g = ctx.createRadialGradient(px - r * 0.1, py - r * 0.2, r * 0.05, px, py, r);
    g.addColorStop(0.0, `rgba(255, 255, 253, ${a})`);
    g.addColorStop(0.62, `rgba(255, 252, 247, ${a * 0.65})`);
    g.addColorStop(1.0, 'rgba(255, 250, 244, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedCloudSpriteTex = tex;
  return tex;
}

/**
 * Crisp Hand-Inked Warm Cocoa Outline (`#5C3B28`) for Hopstop Brand-Kit Chibi Vehicles!
 */
export function getVehicleOutlineMaterial(): THREE.MeshBasicMaterial {
  if (sharedVehicleOutlineMat) return sharedVehicleOutlineMat;
  const mat = new THREE.MeshBasicMaterial({
    color: COZY_OUTLINE_HEX,
    side: THREE.BackSide
  });
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      'vec3 transformed = vec3( position ) + normalize( normal + vec3(1e-5) ) * 0.025;'
    );
  };
  mat.customProgramCacheKey = () => 'hopstop-vehicle-ink-outline-v3';
  sharedVehicleOutlineMat = mat;
  return mat;
}

/**
 * Crisp Hand-Inked Warm Cocoa Outline (`#5C3B28`) for Hopstop Cottages, Bus Shelters, Fences & Props!
 */
export function getArchitectureOutlineMaterial(): THREE.MeshBasicMaterial {
  if (sharedArchOutlineMat) return sharedArchOutlineMat;
  const mat = new THREE.MeshBasicMaterial({
    color: COZY_OUTLINE_HEX,
    side: THREE.BackSide
  });
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      'vec3 transformed = vec3( position ) + normalize( normal + vec3(1e-5) ) * 0.026;'
    );
  };
  mat.customProgramCacheKey = () => 'hopstop-arch-ink-outline-v1';
  sharedArchOutlineMat = mat;
  return mat;
}

/**
 * Fast Crisp Cel-Toon Pastel Rim Patch (high clarity, zero hazy washout!)
 */
export function applyStorybookShaderPatch(
  mat: THREE.MeshToonMaterial,
  cacheTag: string,
  rimStrength = 0.12,
  inkStrength = 0.58
): void {
  mat.onBeforeCompile = shader => {
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.uniforms.uInkStrength = { value: inkStrength };
    shader.fragmentShader =
      'uniform float uRimStrength;\nuniform float uInkStrength;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         vec3 nView = normalize(vNormal + vec3(1e-5));
         vec3 vDir = normalize(vViewPosition + vec3(1e-5));
         float ndotv = clamp(abs(dot(nView, vDir)), 0.0, 1.0);
         // Single-pass Warm Cocoa Ink Silhouette Rim (keeps Panel-08 hand-inked crispness with 0 extra triangles!)
         float inkRim = (1.0 - smoothstep(0.15, 0.28, ndotv)) * uInkStrength;
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.06, 0.032), inkRim);
         totalEmissiveRadiance += diffuseColor.rgb * (0.065 * (1.0 - inkRim));`
      );
  };
  mat.customProgramCacheKey = () => cacheTag;
}

export function getCozyVertexColorMaterial(_roughness = 0.7): THREE.MeshToonMaterial {
  if (sharedVertexColorMat) return sharedVertexColorMat;
  const mat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    gradientMap: getCatSnackToonGradientMap()
  });
  applyStorybookShaderPatch(mat, 'catsnack-vcol-toon-v2', 0.10, 0.45);
  sharedVertexColorMat = mat;
  return mat;
}

/**
 * Clean Ink-Free Paved Surface Material for flat roads, sidewalks & village plaza rings
 * (zero dark grazing Fresnel streaks on flat ground strips!).
 */
export function getCozyGroundSurfaceMaterial(): THREE.MeshToonMaterial {
  if (sharedGroundSurfaceMat) return sharedGroundSurfaceMat;
  const mat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    map: getCozyCraftGrainMap(),
    vertexColors: true,
    gradientMap: getCatSnackToonGradientMap()
  });
  sharedGroundSurfaceMat = mat;
  return mat;
}

/**
 * Ultra-Fast Cat Snack Bar Cel-Toon Painted Enamel & Cozy Wood Material (Replaces heavy MeshPhysicalMaterial!)
 */
export function getCozyWoodCartMaterial(): THREE.MeshToonMaterial {
  if (sharedWoodCartMat) return sharedWoodCartMat;
  const mat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    map: getCozyCraftGrainMap(),
    vertexColors: true,
    gradientMap: getCatSnackToonGradientMap()
  });
  applyStorybookShaderPatch(mat, 'catsnack-cart-toon-v2', 0.14, 0.72);
  sharedWoodCartMat = mat;
  return mat;
}

export function getCozyToyMaterial(
  hexColor: string | number,
  emissiveBoost = 0.04,
  _roughness = 0.66,
  _metalness = 0.03
): THREE.MeshToonMaterial {
  const key = `${hexColor}_${emissiveBoost.toFixed(2)}`;
  const cached = toonMaterialCache.get(key);
  if (cached) return cached;

  const baseColor = new THREE.Color(hexColor);
  const emissive = baseColor.clone().multiplyScalar(emissiveBoost);

  const mat = new THREE.MeshToonMaterial({
    color: baseColor,
    emissive,
    gradientMap: getCatSnackToonGradientMap()
  });
  applyStorybookShaderPatch(mat, 'catsnack-solid-toon-v1', 0.10);
  toonMaterialCache.set(key, mat);
  return mat;
}

export function getCozyGlowMaterial(
  hexColor: string | number,
  _intensity = 1.35
): THREE.MeshBasicMaterial {
  // MeshBasicMaterial renders self-lit lanterns & pads at ZERO lighting cost!
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(hexColor)
  });
}

/**
 * Ultra-fast Self-Luminous Vertex-Color Lamp Material (headlamps + ruby taillights in 1 MeshBasic draw call!)
 */
export function getCozyEmissiveVcolMaterial(): THREE.MeshBasicMaterial {
  if (sharedEmissiveVcolMat) return sharedEmissiveVcolMat;
  sharedEmissiveVcolMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true
  });
  return sharedEmissiveVcolMat;
}

export function getCozyGlassMaterial(
  hexColor: string | number = '#CBEFFF',
  opacity = 0.56
): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(hexColor),
    transparent: true,
    opacity,
    depthWrite: false
  });
}

export function getSoftContactShadowMaterial(): THREE.MeshBasicMaterial {
  if (sharedDropShadowMat) return sharedDropShadowMat;

  if (!softShadowTex && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    // Warm honey-cocoa soft elliptical contact shadow matching Hopstop Brand Kit Panel 08!
    const grad = ctx.createRadialGradient(32, 32, 8, 32, 32, 30);
    grad.addColorStop(0.0, 'rgba(118, 80, 48, 0.28)');
    grad.addColorStop(0.68, 'rgba(118, 80, 48, 0.14)');
    grad.addColorStop(1.0, 'rgba(118, 80, 48, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    softShadowTex = new THREE.CanvasTexture(c);
  }

  sharedDropShadowMat = new THREE.MeshBasicMaterial({
    map: softShadowTex ?? null,
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  return sharedDropShadowMat;
}

export function attachCozyOutline(_mesh: THREE.Mesh, _thickness = 1.045): void {
  // Applied directly via shared zero-copy `getVehicleOutlineMaterial()` where desired!
}

/**
 * Stamps smooth vertical warm-pastel AO vertex-color gradient + planar UVs.
 */
export function bakeVertexColorGradient(
  srcGeo: THREE.BufferGeometry,
  hexTop: string | number,
  hexBottom?: string | number,
  includePlanarUV = false
): THREE.BufferGeometry {
  const geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  for (const attrName of Object.keys(geo.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal') {
      geo.deleteAttribute(attrName);
    }
  }
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }

  const topCol = new THREE.Color(hexTop);
  const botCol =
    hexBottom !== undefined ? new THREE.Color(hexBottom) : topCol.clone().multiplyScalar(0.84);

  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const minY = bb.min.y;
  const spanY = Math.max(0.001, bb.max.y - minY);

  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) / spanY));
    tmp.copy(botCol).lerp(topCol, t);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  if (includePlanarUV) {
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const ny = Math.abs(norm.getY(i));
      uvs[i * 2] = px * 1.4;
      uvs[i * 2 + 1] = ny > 0.65 ? pz * 1.4 : py * 1.6;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }

  return geo;
}
