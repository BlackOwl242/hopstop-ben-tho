import * as THREE from 'three';
import { BunnyColor } from '../../core/types';
import { BUNNY_BREEDS } from '../../themes/WorldThemeRegistry';

const canvasTexCache = new Map<string, THREE.CanvasTexture>();
const furMatCache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Generates a 512x512 Spherical UV Hand-Painted Fur Texture for each of the 6 Rabbit Breeds!
 * Note on Three.js SphereGeometry UV mapping:
 * - Front centerline (+X) is at u = 0.5 (x = 256), Equator (y=0) is at v = 0.5 (y = 256)
 * - Top crown (+Y) is at y = 0, Bottom chin/belly (-Y) is at y = 512
 * - Back (-X) wraps at x = 0 / x = 512; Flanks (±Z) are at x = 128 and x = 384.
 */
export function getBreedFurToonMaterial(
  color: BunnyColor,
  part: 'head' | 'body'
): THREE.MeshStandardMaterial {
  const key = `fur_mat_${color}_${part}`;
  const cachedMat = furMatCache.get(key);
  if (cachedMat) return cachedMat;

  const breed = BUNNY_BREEDS[color];
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // 1. Warm Hand-Painted Gouache Base Fur Gradient (Sunlit Crown -> Rich Shaded Base)
  const baseGrad = ctx.createLinearGradient(0, 0, 0, 512);
  if (color === 'red') {
    baseGrad.addColorStop(0, '#EA7A6B');
    baseGrad.addColorStop(0.55, '#D95D4E');
    baseGrad.addColorStop(1, '#B33F32');
  } else if (color === 'blue') {
    baseGrad.addColorStop(0, '#8ECAFA');
    baseGrad.addColorStop(0.55, '#68AEEC');
    baseGrad.addColorStop(1, '#4889C7');
  } else if (color === 'yellow') {
    baseGrad.addColorStop(0, '#FFE48F');
    baseGrad.addColorStop(0.55, '#F8CA56');
    baseGrad.addColorStop(1, '#D89E2B');
  } else if (color === 'green') {
    baseGrad.addColorStop(0, '#B5ECCB');
    baseGrad.addColorStop(0.55, '#8ED8AD');
    baseGrad.addColorStop(1, '#63B084');
  } else if (color === 'purple') {
    baseGrad.addColorStop(0, '#D7C4F8');
    baseGrad.addColorStop(0.55, '#BDA3EC');
    baseGrad.addColorStop(1, '#9273CA');
  } else {
    // Orange Spotted
    baseGrad.addColorStop(0, '#FBB46B');
    baseGrad.addColorStop(0.55, '#F29540');
    baseGrad.addColorStop(1, '#C96D1E');
  }
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle painted fur brush strokes
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 90; i++) {
    const fx = ((i * 67) % 490) + 11;
    const fy = ((i * 43) % 470) + 20;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + 2, fy + 14);
    ctx.stroke();
  }

  if (part === 'head') {
    if (color === 'blue') {
      // Exact Blue Dutch White Inverted-V Blaze across nose, muzzle & cheeks!
      ctx.fillStyle = '#FCFBF9';
      ctx.beginPath();
      ctx.moveTo(256, 72); // Narrow white blaze between ears
      ctx.quadraticCurveTo(272, 195, 342, 315);
      ctx.quadraticCurveTo(360, 420, 340, 512);
      ctx.lineTo(172, 512);
      ctx.quadraticCurveTo(152, 420, 170, 315);
      ctx.quadraticCurveTo(240, 195, 256, 72);
      ctx.closePath();
      ctx.fill();
    } else if (color === 'red' || color === 'orange' || color === 'purple') {
      // Soft Cream Muzzle Patch on front snout
      const muzGrad = ctx.createRadialGradient(256, 315, 6, 256, 325, 62);
      muzGrad.addColorStop(0, '#FFF5E8');
      muzGrad.addColorStop(0.75, '#FCEAD7');
      muzGrad.addColorStop(1, 'rgba(252, 234, 215, 0)');
      ctx.fillStyle = muzGrad;
      ctx.beginPath();
      ctx.ellipse(256, 322, 56, 52, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Orange Spotted signature darker amber eye-patch & cheek freckles!
    if (color === 'orange') {
      ctx.fillStyle = 'rgba(184, 86, 14, 0.55)';
      ctx.beginPath();
      ctx.ellipse(298, 248, 22, 26, 0.2, 0, Math.PI * 2);
      ctx.fill();
      [
        [330, 290, 8],
        [344, 266, 6],
        [182, 285, 7]
      ].forEach(([sx, sy, sr]) => {
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Soft Rosy Cheek Blushes on all 6 breeds!
    [202, 310].forEach(cx => {
      const blush = ctx.createRadialGradient(cx, 292, 2, cx, 292, 26);
      blush.addColorStop(0, 'rgba(255, 118, 142, 0.48)');
      blush.addColorStop(1, 'rgba(255, 118, 142, 0)');
      ctx.fillStyle = blush;
      ctx.beginPath();
      ctx.arc(cx, 292, 26, 0, Math.PI * 2);
      ctx.fill();
    });
  } else {
    // BODY UV MAP
    if (color === 'blue') {
      // Blue Dutch white chest & shoulders front band!
      ctx.fillStyle = '#FCFBF9';
      ctx.fillRect(172, 0, 168, 305);
      // Softly curved saddle transition
      ctx.beginPath();
      ctx.ellipse(256, 305, 86, 32, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (color === 'red' || color === 'orange' || color === 'yellow') {
      // Plump Warm Cream Belly & Chest Oval on front (+X at x=256)
      const bellyGrad = ctx.createRadialGradient(256, 255, 14, 256, 255, 78);
      bellyGrad.addColorStop(0, '#FFF6E9');
      bellyGrad.addColorStop(0.78, '#FBE6CE');
      bellyGrad.addColorStop(1, 'rgba(251, 230, 206, 0)');
      ctx.fillStyle = bellyGrad;
      ctx.beginPath();
      ctx.ellipse(256, 258, 66, 98, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Orange Spotted back & haunch spots (on flanks x ≈ 115 & x ≈ 395)
    if (color === 'orange') {
      ctx.fillStyle = 'rgba(184, 86, 14, 0.62)';
      [
        [118, 250, 22, 16],
        [92, 310, 16, 13],
        [142, 330, 14, 11],
        [394, 250, 22, 16],
        [420, 310, 16, 13],
        [370, 330, 14, 11]
      ].forEach(([sx, sy, rx, ry]) => {
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx, ry, 0.3, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.82,
    metalness: 0.01,
    envMapIntensity: 0.72
  });
  furMatCache.set(key, mat);
  return mat;
}

/**
 * Woven Straw Hat Texture with concentric straw braids & dark ribbon!
 */
export function getWovenStrawTexture(): THREE.CanvasTexture {
  const key = 'woven_straw';
  const hit = canvasTexCache.get(key);
  if (hit) return hit;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#E5B667';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(132, 84, 28, 0.32)';
  ctx.lineWidth = 3;
  for (let y = 4; y < 256; y += 10) {
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 16) {
      ctx.lineTo(x, y + (x % 32 === 0 ? -2 : 2));
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  canvasTexCache.set(key, tex);
  return tex;
}

/**
 * Strawberry Surface Texture with golden seeds!
 */
export function getStrawberrySeedTexture(): THREE.CanvasTexture {
  const key = 'strawberry_seeds';
  const hit = canvasTexCache.get(key);
  if (hit) return hit;

  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#F04E4E');
  g.addColorStop(1, '#B82328');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = '#FFE17D';
  for (let row = 18; row < 112; row += 20) {
    const offset = (row % 40 === 18) ? 8 : 20;
    for (let col = offset; col < 124; col += 24) {
      ctx.beginPath();
      ctx.ellipse(col, row, 2.2, 3.6, 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  canvasTexCache.set(key, tex);
  return tex;
}

/**
 * Hand-painted warm wood-plank side texture with wood-grain fibers, #4A3525 ink seams,
 * brass corner rivets, and a rich color-washed storybook banner strip!
 */
export function getHandPaintedWoodSideTexture(
  color: BunnyColor,
  ornamentKind: string
): THREE.CanvasTexture {
  const key = `wood_side_${color}_${ornamentKind}`;
  const hit = canvasTexCache.get(key);
  if (hit) return hit;

  const breed = BUNNY_BREEDS[color];
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  let woodTop = '#B87E4B';
  let woodBot = '#885328';
  if (ornamentKind === 'bakery') {
    woodTop = '#DFAB7B';
    woodBot = '#B07B4E';
  } else if (ornamentKind === 'sakura') {
    woodTop = '#A45A49';
    woodBot = '#75382B';
  } else if (ornamentKind === 'royal') {
    woodTop = '#D8B47C';
    woodBot = '#A67F46';
  }

  const bgGrad = ctx.createLinearGradient(0, 0, 0, 256);
  bgGrad.addColorStop(0, woodTop);
  bgGrad.addColorStop(1, woodBot);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle organic wood-grain waves
  ctx.strokeStyle = 'rgba(62, 36, 16, 0.24)';
  ctx.lineWidth = 2.4;
  for (let g = 0; g < 30; g++) {
    const y0 = (g / 30) * 256;
    ctx.beginPath();
    ctx.moveTo(0, y0);
    ctx.bezierCurveTo(170, y0 + Math.sin(g) * 7, 340, y0 - Math.cos(g) * 7, 512, y0 + 2);
    ctx.stroke();
  }

  // Painted storybook middle plank in rich breed color wash
  const bandGrad = ctx.createLinearGradient(0, 74, 0, 174);
  bandGrad.addColorStop(0, breed.lightHex);
  bandGrad.addColorStop(0.5, breed.hex);
  bandGrad.addColorStop(1, breed.darkHex);
  ctx.globalAlpha = 0.88;
  ctx.fillStyle = bandGrad;
  ctx.fillRect(14, 76, 484, 96);
  ctx.globalAlpha = 1.0;

  // Hand-inked horizontal plank grooves (#4A3525)
  ctx.strokeStyle = '#4A3525';
  ctx.lineWidth = 5;
  [76, 172].forEach(py => {
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(512, py);
    ctx.stroke();
  });

  ctx.strokeStyle = '#4A3525';
  ctx.lineWidth = 7;
  ctx.strokeRect(3.5, 3.5, 505, 249);

  // White Painted Side Arrow (exact match to Mini Wheelbarrow on sheet!)
  ctx.save();
  ctx.translate(256, 124);
  ctx.fillStyle = '#FFFDF9';
  ctx.strokeStyle = '#4A3525';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-40, -13);
  ctx.lineTo(8, -13);
  ctx.lineTo(8, -26);
  ctx.lineTo(44, 0);
  ctx.lineTo(8, 26);
  ctx.lineTo(8, 13);
  ctx.lineTo(-40, 13);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  canvasTexCache.set(key, tex);
  return tex;
}

export function getTuftedCushionTexture(color: BunnyColor): THREE.CanvasTexture {
  const key = `cushion_${color}`;
  const hit = canvasTexCache.get(key);
  if (hit) return hit;

  const breed = BUNNY_BREEDS[color];
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  const g = ctx.createRadialGradient(50, 46, 8, 64, 64, 74);
  g.addColorStop(0, breed.lightHex);
  g.addColorStop(0.65, breed.hex);
  g.addColorStop(1, breed.darkHex);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = 'rgba(255, 250, 240, 0.52)';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, 104, 104);

  ctx.fillStyle = breed.darkHex;
  ctx.beginPath();
  ctx.arc(64, 64, 6.5, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  canvasTexCache.set(key, tex);
  return tex;
}

export function getBurlapRopeTexture(): THREE.CanvasTexture {
  const key = 'burlap_rope';
  const hit = canvasTexCache.get(key);
  if (hit) return hit;

  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#CEB793';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(105, 78, 45, 0.18)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 256; i += 7) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  canvasTexCache.set(key, tex);
  return tex;
}

export function getStorybookMeadowTexture(grassHex: string, flowerHex: string): THREE.CanvasTexture {
  const key = `meadow_${grassHex}_${flowerHex}`;
  const hit = canvasTexCache.get(key);
  if (hit) return hit;

  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = grassHex;
  ctx.fillRect(0, 0, 512, 512);

  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 150; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 235, 0.13)' : 'rgba(40, 85, 35, 0.08)';
    ctx.beginPath();
    ctx.ellipse(x, y, 22 + rand() * 34, 12 + rand() * 18, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(45, 90, 38, 0.28)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 95; i++) {
    const gx = rand() * 500 + 6;
    const gy = rand() * 500 + 6;
    [-4, 0, 4].forEach(dx => {
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + dx * 1.4, gy - 8 - rand() * 5);
      ctx.stroke();
    });
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 2);
  canvasTexCache.set(key, tex);
  return tex;
}

export function getStorybookCobbleTexture(plazaHex: string): THREE.CanvasTexture {
  const key = `cobble_${plazaHex}`;
  const hit = canvasTexCache.get(key);
  if (hit) return hit;

  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = plazaHex;
  ctx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const cols = 6;
  const rh = 512 / rows;
  const cw = 512 / cols;

  let seed = 109;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let r = 0; r < rows; r++) {
    const xOff = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const x = col * cw + xOff + 4;
      const y = r * rh + 4;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 255, 255, 0.28)' : 'rgba(138, 106, 74, 0.08)';
      ctx.strokeStyle = 'rgba(120, 92, 66, 0.17)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, y, cw - 8, rh - 8, 10);
      ctx.fill();
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4.5, 3.2);
  canvasTexCache.set(key, tex);
  return tex;
}
