import * as THREE from 'three';
import {
  CART_IDLE_VERTEX_CHUNK,
  applyGroundCloudShadow,
  buildCartoonRampTexture,
  cartoonUniforms,
  installCartoonShaderChunks
} from '../cartoon/CartoonShading';
import { getCartoonRoadTexture } from '../cartoon/CartoonGround';

installCartoonShaderChunks();

export const COZY_OUTLINE_HEX = 0x5c3b28;

const toonMaterialCache = new Map<string, THREE.MeshToonMaterial>();
let sharedGradientMap: THREE.DataTexture | null = null;
let sharedVertexColorMat: THREE.MeshToonMaterial | null = null;
let sharedEmissiveVcolMat: THREE.MeshBasicMaterial | null = null;
let sharedWoodCartMat: THREE.MeshToonMaterial | null = null;
let sharedVehicleToonMat: THREE.MeshToonMaterial | null = null;
let sharedGroundSurfaceMat: THREE.MeshToonMaterial | null = null;
let sharedVehicleOutlineMat: THREE.MeshBasicMaterial | null = null;
let sharedArchOutlineMat: THREE.MeshBasicMaterial | null = null;
let softShadowTex: THREE.CanvasTexture | null = null;
let sharedDropShadowMat: THREE.MeshBasicMaterial | null = null;
let subtleGrainTex: THREE.CanvasTexture | null = null;
let cachedFoliageTex: THREE.CanvasTexture | null = null;
let cachedSoftGroundTex: THREE.CanvasTexture | null = null;
let cachedCloudSpriteTex: THREE.CanvasTexture | null = null;
let cachedCobblePbrMaps: { normalMap: THREE.DataTexture; roughnessMap: THREE.CanvasTexture } | null = null;
let cachedMeadowNormalMap: THREE.DataTexture | null = null;
let cachedWoodStuccoNormalMap: THREE.DataTexture | null = null;
let cachedVelvetFurNormalMap: THREE.DataTexture | null = null;

function createSeededRand(seedInit: number): () => number {
  let seed = seedInit;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/**
 * Shared cel ramp: cool lavender shadow -> warm midtone -> sunlit band, joined by short soft steps
 * (see `buildCartoonRampTexture`). Used by every toon material so the whole world shades alike.
 */
export function getCatSnackToonGradientMap(): THREE.DataTexture {
  if (!sharedGradientMap) sharedGradientMap = buildCartoonRampTexture();
  return sharedGradientMap;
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
 * Converts a tileable grayscale heightfield Canvas into a seamless tangent-space NormalMap (`DataTexture`)
 * using a wrapping 3x3 Sobel gradient kernel (0 external files, instant startup!).
 */
function heightCanvasToNormalTexture(
  canvas: HTMLCanvasElement,
  strength: number,
  repeatX: number,
  repeatY: number
): THREE.DataTexture {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d')!;
  const src = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);

  const sampleH = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nx = -dX;
      const ny = -dY;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);

      const idx = (y * w + x) * 4;
      out[idx] = Math.max(0, Math.min(255, Math.round((nx * invLen * 0.5 + 0.5) * 255)));
      out[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * invLen * 0.5 + 0.5) * 255)));
      out[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * invLen * 0.5 + 0.5) * 255)));
      out[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural 256x256 PBR Cobblestone Mortar Relief Normal Map + Roughness Map
 * matched 1:1 to the 8x8 staggered travertine courtyard slab layout (`repeat: 2.5 x 2.3`)!
 */
export function getCobblestonePbrMaps(): {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
} | null {
  if (typeof document === 'undefined') return null;
  if (cachedCobblePbrMaps) return cachedCobblePbrMaps;

  const size = 256;
  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const ctxH = hCanvas.getContext('2d')!;
  ctxH.fillStyle = '#242424'; // recessed mortar grout
  ctxH.fillRect(0, 0, size, size);

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const ctxR = rCanvas.getContext('2d')!;
  ctxR.fillStyle = '#F0F0F0'; // matte dusty grout joints (high roughness)
  ctxR.fillRect(0, 0, size, size);

  const rand = createSeededRand(777);
  const rows = 8;
  const cols = 8;
  const cw = size / cols;
  const ch = size / rows;

  for (let r = 0; r < rows; r++) {
    const xShift = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const x = col * cw + xShift;
      const y = r * ch;
      const elev = Math.round(212 + rand() * 34);
      // Soft beveled outer stone edge -> raised top face
      ctxH.fillStyle = `rgb(${elev - 48}, ${elev - 48}, ${elev - 48})`;
      ctxH.fillRect(x + 1.5, y + 1.5, cw - 3, ch - 3);
      ctxH.fillStyle = `rgb(${elev}, ${elev}, ${elev})`;
      ctxH.fillRect(x + 3.0, y + 3.0, cw - 6, ch - 6);

      // Subtle micro-pitting across stone face for tactile PBR light catch
      for (let p = 0; p < 8; p++) {
        const px = x + 4 + rand() * (cw - 8);
        const py = y + 4 + rand() * (ch - 8);
        const pit = elev - 18 + Math.round(rand() * 14);
        ctxH.fillStyle = `rgb(${pit}, ${pit}, ${pit})`;
        ctxH.fillRect(px, py, 2.2, 2.2);
      }

      // Smooth satin travertine stone face (lower roughness ~0.60..0.72)
      const roughByte = Math.round(156 + rand() * 32);
      ctxR.fillStyle = `rgb(${roughByte}, ${roughByte}, ${roughByte})`;
      ctxR.fillRect(x + 2.5, y + 2.5, cw - 5, ch - 5);
    }
  }

  const normalMap = heightCanvasToNormalTexture(hCanvas, 1.55, 2.5, 2.3);
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2.5, 2.3);
  roughnessMap.anisotropy = 4;

  cachedCobblePbrMaps = { normalMap, roughnessMap };
  return cachedCobblePbrMaps;
}

/**
 * Procedural 256x256 Seamless Meadow Micro-Blade & Clover Relief Normal Map!
 */
export function getMeadowMicroNormalMap(): THREE.DataTexture | null {
  if (typeof document === 'undefined') return null;
  if (cachedMeadowNormalMap) return cachedMeadowNormalMap;

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  const rand = createSeededRand(5151);
  // Soft undulating soil & moss pads
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 10 + rand() * 20;
    const bright = i % 2 === 0;
    ctx.fillStyle = bright ? 'rgba(210,210,210,0.22)' : 'rgba(60,60,60,0.22)';
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Crisp short micro-grass blade ridges
  ctx.lineCap = 'round';
  for (let i = 0; i < 620; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const len = 4 + rand() * 7;
    const dx = (rand() - 0.5) * 4.5;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(235,235,235,0.45)' : 'rgba(45,45,45,0.36)';
    ctx.lineWidth = 1.4;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (gx + ox < -10 || gx + ox > size + 10 || gy + oy < -10 || gy + oy > size + 10) continue;
        ctx.beginPath();
        ctx.moveTo(gx + ox, gy + oy);
        ctx.lineTo(gx + ox + dx, gy + oy - len);
        ctx.stroke();
      }
    }
  }

  cachedMeadowNormalMap = heightCanvasToNormalTexture(c, 1.35, 17, 15);
  return cachedMeadowNormalMap;
}

/**
 * Procedural 256x256 Handcrafted Painted Wood & Plaster Micro-Grain Normal Map
 * for cottages, bridges, fences, wells, and miniature architectural trim!
 */
export function getWoodStuccoNormalMap(): THREE.DataTexture | null {
  if (typeof document === 'undefined') return null;
  if (cachedWoodStuccoNormalMap) return cachedWoodStuccoNormalMap;

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  const rand = createSeededRand(8842);
  // Gentle horizontal wood grain fibers + handcrafted stucco stipple
  for (let y = 0; y < size; y += 2) {
    const v = 114 + Math.round(Math.sin(y * 0.24) * 14 + (rand() - 0.5) * 18);
    ctx.fillStyle = `rgba(${v},${v},${v},0.48)`;
    ctx.fillRect(0, y, size, 2);
  }
  for (let i = 0; i < 380; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.6 + rand() * 3.8;
    const shade = i % 2 === 0 ? 'rgba(215,215,215,0.22)' : 'rgba(55,55,55,0.18)';
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  cachedWoodStuccoNormalMap = heightCanvasToNormalTexture(c, 0.95, 2.4, 2.4);
  return cachedWoodStuccoNormalMap;
}

/**
 * Procedural 256x256 Soft Directional Plush Velvet Fur Micro-Weave Normal Map
 * for Ultra-mode 3,380-tri sculpted rabbits!
 */
export function getVelvetFurNormalMap(): THREE.DataTexture | null {
  if (typeof document === 'undefined') return null;
  if (cachedVelvetFurNormalMap) return cachedVelvetFurNormalMap;

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  const rand = createSeededRand(9921);
  ctx.lineCap = 'round';
  // Fine overlapping velvety plush fiber tufts
  for (let i = 0; i < 1100; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 3 + rand() * 5.5;
    const sway = (rand() - 0.5) * 2.2;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(232,232,232,0.42)' : 'rgba(52,52,52,0.34)';
    ctx.lineWidth = 1.2;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox < -8 || x + ox > size + 8 || y + oy < -8 || y + oy > size + 8) continue;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.lineTo(x + ox + sway, y + oy + len);
        ctx.stroke();
      }
    }
  }

  cachedVelvetFurNormalMap = heightCanvasToNormalTexture(c, 0.85, 5.0, 5.0);
  return cachedVelvetFurNormalMap;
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
         // Sky-lit rim just inside the ink line separates overlapping shapes and adds volume.
         float skyRim = smoothstep(0.62, 0.34, ndotv) * (1.0 - inkRim) * clamp(nView.y * 0.6 + 0.4, 0.0, 1.0);
         totalEmissiveRadiance += diffuseColor.rgb * (0.05 * (1.0 - inkRim)) + mix(diffuseColor.rgb, vec3(0.78, 0.88, 1.0), 0.35) * (skyRim * uRimStrength);`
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
  applyStorybookShaderPatch(mat, 'catsnack-vcol-toon-v3', 0.10, 0.45);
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
    map: getCartoonRoadTexture(),
    vertexColors: true,
    gradientMap: getCatSnackToonGradientMap()
  });
  applyGroundCloudShadow(mat, 'cartoon-road-v1', 0.12);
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
  applyStorybookShaderPatch(mat, 'catsnack-arch-toon-v3', 0.14, 0.72);
  sharedWoodCartMat = mat;
  return mat;
}

/**
 * Toy-car enamel: richer paint, a hard-edged cartoon highlight and GPU idle breathing.
 * Separate from the architecture material so buildings never pick up the vehicle animation.
 */
export function getVehicleToonMaterial(): THREE.MeshToonMaterial {
  if (sharedVehicleToonMat) return sharedVehicleToonMat;
  const mat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    gradientMap: getCatSnackToonGradientMap()
  });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = cartoonUniforms.uTime;
    shader.vertexShader =
      'uniform float uTime;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', CART_IDLE_VERTEX_CHUNK);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       {
         vec3 nView = normalize( vNormal + vec3( 1e-5 ) );
         vec3 vDir = normalize( vViewPosition + vec3( 1e-5 ) );
         float ndotv = clamp( abs( dot( nView, vDir ) ), 0.0, 1.0 );
         float paintLuma = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
         diffuseColor.rgb = max( mix( vec3( paintLuma ), diffuseColor.rgb, 1.02 ), vec3( 0.0 ) );
         // Fade the ink where normals change faster than a pixel (tiny bevels), which otherwise reads as dotted noise.
         // (Contours come from the modelled ink shell; the paint itself only gets a soft darker edge.)
         float ink = ( 1.0 - smoothstep( 0.10, 0.34, ndotv ) ) * 0.3 * ( 1.0 - smoothstep( 0.10, 0.30, fwidth( ndotv ) ) );
         diffuseColor.rgb *= 1.0 - ink;
         float gloss = 0.0;
         #if NUM_DIR_LIGHTS > 0
           vec3 halfV = normalize( directionalLights[ 0 ].direction + vDir );
           gloss = smoothstep( 0.955, 0.972, dot( nView, halfV ) ) * smoothstep( 0.05, 0.16, paintLuma );
         #endif
         float rim = smoothstep( 0.62, 0.34, ndotv ) * ( 1.0 - ink );
         totalEmissiveRadiance += diffuseColor.rgb * 0.06 * ( 1.0 - ink ) + vec3( 1.0, 0.97, 0.9 ) * gloss * 0.26 + diffuseColor.rgb * rim * 0.12;
       }`
    );
  };
  mat.customProgramCacheKey = () => 'cartoon-vehicle-v3';
  sharedVehicleToonMat = mat;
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
  applyStorybookShaderPatch(mat, 'catsnack-solid-toon-v2', 0.10);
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

let sharedVehicleShadowMat: THREE.MeshBasicMaterial | null = null;
let vehicleShadowTex: THREE.CanvasTexture | null = null;

/**
 * Crisp Rounded-Rectangle Ground Shadow Material for Dynamic Vehicles (60/120 FPS lockstep, ZERO shadow-map jitter!):
 * Soft feathered warm-cocoa shadow matching building/tree cast shadows with polygonOffset to eliminate Z-fighting!
 */
export function getVehicleGroundShadowMaterial(): THREE.MeshBasicMaterial {
  if (sharedVehicleShadowMat) return sharedVehicleShadowMat;

  if (!vehicleShadowTex && typeof document !== 'undefined') {
    const w = 128;
    const h = 64;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, w, h);

    const drawRoundRect = (x: number, y: number, rw: number, rh: number, rad: number) => {
      const r = Math.min(rad, rw * 0.5, rh * 0.5);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + rw - r, y);
      ctx.quadraticCurveTo(x + rw, y, x + rw, y + r);
      ctx.lineTo(x + rw, y + rh - r);
      ctx.quadraticCurveTo(x + rw, y + rh, x + rw - r, y + rh);
      ctx.lineTo(x + r, y + rh);
      ctx.quadraticCurveTo(x, y + rh, x, y + rh - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };

    // Multi-pass soft penumbra rounded rectangle -> crisp chassis silhouette with smooth feathered edge!
    const layers: Array<[number, number, string]> = [
      [4, 16, 'rgba(70, 38, 52, 0.09)'],
      [8, 14, 'rgba(70, 38, 52, 0.13)'],
      [13, 11, 'rgba(64, 34, 48, 0.17)'],
      [18, 9, 'rgba(58, 30, 44, 0.2)']
    ];
    for (const [pad, rad, fill] of layers) {
      drawRoundRect(pad, pad * 0.62, w - pad * 2, h - pad * 1.24, rad);
      ctx.fillStyle = fill;
      ctx.fill();
    }
    vehicleShadowTex = new THREE.CanvasTexture(c);
    vehicleShadowTex.needsUpdate = true;
  }

  sharedVehicleShadowMat = new THREE.MeshBasicMaterial({
    map: vehicleShadowTex ?? null,
    color: 0xffffff,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  return sharedVehicleShadowMat;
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
