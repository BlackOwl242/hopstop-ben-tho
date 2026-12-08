import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface BotanicalCardTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
}

function createRng(seedInit: number): () => number {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Tileable 3x3 Sobel gradient converter turning any grayscale height canvas into a
 * seamless tangent-space NormalMap (`DataTexture`) with 4x anisotropy.
 */
function buildNormalFromHeightCanvas(
  hCanvas: HTMLCanvasElement,
  strength: number,
  repeatX = 1,
  repeatY = 1,
  wrap = true
): THREE.DataTexture {
  const w = hCanvas.width;
  const h = hCanvas.height;
  const src = hCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);

  const sample = (x: number, y: number): number => {
    const wx = wrap ? ((x % w) + w) % w : Math.max(0, Math.min(w - 1, x));
    const wy = wrap ? ((y % h) + h) % h : Math.max(0, Math.min(h - 1, y));
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const inv = 1.0 / Math.hypot(nx, ny, nz);

      const o = (y * w + x) * 4;
      out[o] = Math.max(0, Math.min(255, Math.round((nx * inv * 0.5 + 0.5) * 255)));
      out[o + 1] = Math.max(0, Math.min(255, Math.round((ny * inv * 0.5 + 0.5) * 255)));
      out[o + 2] = Math.max(0, Math.min(255, Math.round((nz * inv * 0.5 + 0.5) * 255)));
      out[o + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function finalizeColorTex(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  wrap = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

function finalizeLinearTex(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  wrap = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

let cachedOakLeafCard: BotanicalCardTextureSet | null = null;
let cachedSpruceBoughCard: BotanicalCardTextureSet | null = null;
let cachedBushLeafCard: BotanicalCardTextureSet | null = null;
let cachedMeadowClumpCard: BotanicalCardTextureSet | null = null;
let cachedBarkPbr: PbrTextureSet | null = null;
let cachedWoodPlankPbr: PbrTextureSet | null = null;
let cachedFieldstonePbr: PbrTextureSet | null = null;
let cachedShingleRoofPbr: PbrTextureSet | null = null;
let cachedStuccoPbr: PbrTextureSet | null = null;
let cachedGraniteRockPbr: PbrTextureSet | null = null;
let cachedPhotorealPlazaPbr: PbrTextureSet | null = null;
let cachedPhotorealMeadowPbr: PbrTextureSet | null = null;

/**
 * 1. AAA BOTANICAL BROADLEAF BRANCH SPRAY CARD (512x512 RGBA Alpha-Cutout + Normal Map)
 * Renders ~34 crisp, realistic serrated oak/maple leaves on branching twigs in ONE 2-tri quad!
 * Neutral white-emerald luminance so vertex/instance colors tint it cleanly for Spring/Summer/Autumn/Winter/Sakura!
 */
export function getBotanicalOakLeafCardTextures(): BotanicalCardTextureSet | null {
  if (typeof document === 'undefined') return null;
  if (cachedOakLeafCard) return cachedOakLeafCard;

  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const hc = document.createElement('canvas');
  hc.width = size;
  hc.height = size;
  const hctx = hc.getContext('2d')!;
  hctx.fillStyle = '#000000';
  hctx.fillRect(0, 0, size, size);

  const rand = createRng(104729);

  // Dark woody central twig & forked sub-twigs anchoring the leaf cluster
  const drawTwig = (x0: number, y0: number, x1: number, y1: number, w: number) => {
    ctx.strokeStyle = '#5B4028';
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) * 0.5 + (rand() - 0.5) * 18, (y0 + y1) * 0.5, x1, y1);
    ctx.stroke();

    hctx.strokeStyle = '#707070';
    hctx.lineWidth = w;
    hctx.lineCap = 'round';
    hctx.beginPath();
    hctx.moveTo(x0, y0);
    hctx.lineTo(x1, y1);
    hctx.stroke();
  };

  drawTwig(256, 488, 256, 108, 9);
  drawTwig(256, 370, 118, 255, 6);
  drawTwig(256, 352, 396, 240, 6);
  drawTwig(256, 255, 132, 138, 5);
  drawTwig(256, 240, 382, 132, 5);

  const drawBotanicalLeaf = (
    cx: number,
    cy: number,
    len: number,
    wid: number,
    ang: number,
    shadeLayer: number // 0 = deep shadow under-leaf, 1 = mid, 2 = sunlit outer leaf
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);

    // Rich botanical leaf gradient (darker base -> bright sunlit vein tip, neutral-tinted for biome/season color!)
    const g = ctx.createLinearGradient(0, 0, len, 0);
    if (shadeLayer === 0) {
      g.addColorStop(0, '#5B7C4B');
      g.addColorStop(0.6, '#769B60');
      g.addColorStop(1, '#8EB372');
    } else if (shadeLayer === 1) {
      g.addColorStop(0, '#7CA264');
      g.addColorStop(0.55, '#A6CC82');
      g.addColorStop(1, '#C9E69E');
    } else {
      g.addColorStop(0, '#9EC47A');
      g.addColorStop(0.5, '#C8E89E');
      g.addColorStop(1, '#EEF9C6');
    }

    // Sculpted pointed serrated botanical leaf silhouette
    const traceLeaf = (target: CanvasRenderingContext2D) => {
      target.beginPath();
      target.moveTo(0, 0);
      target.bezierCurveTo(len * 0.22, -wid * 0.72, len * 0.56, -wid * 0.96, len * 0.80, -wid * 0.36);
      target.quadraticCurveTo(len * 0.92, -wid * 0.16, len, 0);
      target.quadraticCurveTo(len * 0.92, wid * 0.16, len * 0.80, wid * 0.36);
      target.bezierCurveTo(len * 0.56, wid * 0.96, len * 0.22, wid * 0.72, 0, 0);
      target.closePath();
    };

    ctx.fillStyle = g;
    traceLeaf(ctx);
    ctx.fill();

    // Fine dark botanical edge contour + central leaf midrib & lateral veins!
    ctx.strokeStyle = 'rgba(42, 62, 34, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.strokeStyle = shadeLayer === 2 ? 'rgba(245, 255, 210, 0.55)' : 'rgba(210, 236, 175, 0.38)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(len * 0.05, 0);
    ctx.lineTo(len * 0.90, 0);
    ctx.stroke();

    ctx.lineWidth = 1.1;
    for (let v = 1; v <= 4; v++) {
      const vx = len * (0.16 + v * 0.16);
      const vw = wid * (0.58 - v * 0.08);
      ctx.beginPath();
      ctx.moveTo(vx, 0);
      ctx.lineTo(vx + len * 0.10, -vw);
      ctx.moveTo(vx, 0);
      ctx.lineTo(vx + len * 0.10, vw);
      ctx.stroke();
    }
    ctx.restore();

    // Matching leaf curvature height for normal map (convex cupped blade + center vein ridge!)
    hctx.save();
    hctx.translate(cx, cy);
    hctx.rotate(ang);
    const hg = hctx.createRadialGradient(len * 0.45, 0, 2, len * 0.45, 0, len * 0.55);
    const baseByte = shadeLayer === 0 ? 110 : shadeLayer === 1 ? 168 : 225;
    hg.addColorStop(0, `rgb(${baseByte},${baseByte},${baseByte})`);
    hg.addColorStop(1, `rgb(${Math.max(40, baseByte - 70)},${Math.max(40, baseByte - 70)},${Math.max(40, baseByte - 70)})`);
    hctx.fillStyle = hg;
    traceLeaf(hctx);
    hctx.fill();
    hctx.strokeStyle = '#FFFFFF';
    hctx.lineWidth = 2.0;
    hctx.beginPath();
    hctx.moveTo(len * 0.08, 0);
    hctx.lineTo(len * 0.88, 0);
    hctx.stroke();
    hctx.restore();
  };

  // Paint 3 depth passes (38 crisp botanical leaves clustered organically around the forked twigs!)
  const anchorPts: Array<[number, number, number]> = [
    [256, 400, -1.6], [230, 360, -2.4], [282, 355, -0.7],
    [168, 305, -2.5], [122, 260, -2.9], [148, 232, -2.0], [194, 280, -2.2],
    [344, 298, -0.6], [392, 248, -0.2], [364, 222, -1.1], [318, 272, -0.9],
    [256, 295, -1.5], [220, 250, -2.1], [292, 245, -1.0],
    [176, 198, -2.5], [134, 148, -2.7], [174, 132, -1.9], [208, 178, -2.1],
    [336, 192, -0.6], [378, 140, -0.4], [340, 126, -1.2], [306, 174, -1.0],
    [256, 175, -1.55], [228, 130, -1.9], [284, 126, -1.2], [256, 98, -1.57],
    // Dense outer foliage rim sprays
    [98, 210, -2.7], [412, 200, -0.4], [146, 330, -2.9], [368, 326, -0.25],
    [192, 92, -2.1], [322, 90, -1.0], [256, 224, -1.4], [244, 325, -1.9],
    [274, 320, -1.1], [156, 170, -2.3], [356, 168, -0.8], [256, 136, -1.58]
  ];

  anchorPts.forEach(([x, y, baseAng], i) => {
    const layer = i < 12 ? 0 : i < 26 ? 1 : 2;
    const len = 62 + rand() * 36;
    const wid = len * (0.34 + rand() * 0.14);
    const jitterAng = baseAng + (rand() - 0.5) * 0.55;
    drawBotanicalLeaf(x, y, len, wid, jitterAng, layer);
  });

  cachedOakLeafCard = {
    map: finalizeColorTex(c, 1, 1, false),
    normalMap: buildNormalFromHeightCanvas(hc, 2.2, 1, 1, false)
  };
  return cachedOakLeafCard;
}

/**
 * 2. AAA BOTANICAL SPRUCE / PINE EVERGREEN BOUGH CARD (512x512 RGBA + Normal Map)
 * Hundreds of individual crisp pine needles fanning from branching dark-wood pine twigs!
 */
export function getBotanicalSpruceBoughCardTextures(): BotanicalCardTextureSet | null {
  if (typeof document === 'undefined') return null;
  if (cachedSpruceBoughCard) return cachedSpruceBoughCard;

  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const hc = document.createElement('canvas');
  hc.width = size;
  hc.height = size;
  const hctx = hc.getContext('2d')!;
  hctx.fillStyle = '#000000';
  hctx.fillRect(0, 0, size, size);

  const rand = createRng(71821);

  // Paint a feathery branched evergreen bough spraying outward from base (256, 480) to tip (256, 36)!
  const drawNeedleShoot = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    needleLen: number,
    density: number
  ) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const shootAng = Math.atan2(dy, dx);

    // Woody twig spine
    ctx.strokeStyle = '#563923';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    for (let i = 0; i <= density; i++) {
      const t = i / density;
      const px = x0 + dx * t;
      const py = y0 + dy * t;
      const taper = 1.0 - t * 0.55;
      for (const side of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const nAng = shootAng + side * (0.48 + rand() * 0.48);
          const nLen = needleLen * taper * (0.72 + rand() * 0.45);
          const nx = px + Math.cos(nAng) * nLen;
          const ny = py + Math.sin(nAng) * nLen;

          const grad = ctx.createLinearGradient(px, py, nx, ny);
          if (k === 0) {
            grad.addColorStop(0, '#3C6A42');
            grad.addColorStop(0.7, '#5C915A');
            grad.addColorStop(1, '#84B876');
          } else {
            grad.addColorStop(0, '#588856');
            grad.addColorStop(0.65, '#86BE7A');
            grad.addColorStop(1, '#BBE29E');
          }
          ctx.strokeStyle = grad;
          ctx.lineWidth = 3.2 - t * 1.1;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(nx, ny);
          ctx.stroke();

          hctx.strokeStyle = k === 0 ? '#9C9C9C' : '#E6E6E6';
          hctx.lineWidth = 3.0;
          hctx.beginPath();
          hctx.moveTo(px, py);
          hctx.lineTo(nx, ny);
          hctx.stroke();
        }
      }
    }
  };

  // Main spruce leader branch + 8 lateral feathery side shoots
  drawNeedleShoot(256, 480, 256, 48, 56, 36);
  drawNeedleShoot(256, 420, 96, 325, 48, 22);
  drawNeedleShoot(256, 420, 416, 325, 48, 22);
  drawNeedleShoot(256, 336, 78, 224, 44, 22);
  drawNeedleShoot(256, 336, 434, 224, 44, 22);
  drawNeedleShoot(256, 245, 114, 138, 38, 18);
  drawNeedleShoot(256, 245, 398, 138, 38, 18);
  drawNeedleShoot(256, 165, 168, 76, 30, 14);
  drawNeedleShoot(256, 165, 344, 76, 30, 14);

  cachedSpruceBoughCard = {
    map: finalizeColorTex(c, 1, 1, false),
    normalMap: buildNormalFromHeightCanvas(hc, 2.4, 1, 1, false)
  };
  return cachedSpruceBoughCard;
}

/**
 * 3. AAA FLOWERING GARDEN SHRUB / FERN FOLIAGE CARD (512x512 RGBA + Normal Map)
 * Dense dark-to-emerald garden foliage sprigs studded with realistic tiny wild blooms!
 */
export function getBotanicalBushCardTextures(): BotanicalCardTextureSet | null {
  if (typeof document === 'undefined') return null;
  if (cachedBushLeafCard) return cachedBushLeafCard;

  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const hc = document.createElement('canvas');
  hc.width = size;
  hc.height = size;
  const hctx = hc.getContext('2d')!;
  hctx.fillStyle = '#000000';
  hctx.fillRect(0, 0, size, size);

  const rand = createRng(88213);

  // Fan 44 lush arching shrub leaves outward from bottom center (256, 485)
  for (let i = 0; i < 44; i++) {
    const spread = (rand() - 0.5) * Math.PI * 0.92;
    const dist = 42 + rand() * 240;
    const cx = 256 + Math.sin(spread) * dist * 0.85;
    const cy = 468 - Math.cos(spread) * dist * 1.18;
    const len = 52 + rand() * 44;
    const wid = len * 0.34;
    const ang = -Math.PI * 0.5 + spread + (rand() - 0.5) * 0.45;
    const bright = i > 26 ? 2 : i > 12 ? 1 : 0;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    if (bright === 0) {
      g.addColorStop(0, '#3D6A36');
      g.addColorStop(1, '#689C56');
    } else if (bright === 1) {
      g.addColorStop(0, '#5A8E4A');
      g.addColorStop(1, '#92C872');
    } else {
      g.addColorStop(0, '#7EB662');
      g.addColorStop(1, '#CBEB96');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.48, -wid, len, 0);
    ctx.quadraticCurveTo(len * 0.48, wid, 0, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(34, 58, 28, 0.38)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();

    hctx.save();
    hctx.translate(cx, cy);
    hctx.rotate(ang);
    hctx.fillStyle = bright === 2 ? '#DCDCDC' : bright === 1 ? '#A6A6A6' : '#707070';
    hctx.beginPath();
    hctx.moveTo(0, 0);
    hctx.quadraticCurveTo(len * 0.48, -wid, len, 0);
    hctx.quadraticCurveTo(len * 0.48, wid, 0, 0);
    hctx.fill();
    hctx.restore();
  }

  // 10 delicate crisp 5-petal wild garden blossoms tucked cleanly inside the foliage!
  const bloomPalettes = [
    ['#FFFFFF', '#FFF3CC', '#F2B830'],
    ['#FFD4E2', '#FF94B4', '#FFD166'],
    ['#FFF2A6', '#F5B83D', '#C96D18'],
    ['#E8D4FF', '#B589FF', '#FFE066']
  ];
  for (let b = 0; b < 10; b++) {
    const bx = 115 + rand() * 282;
    const by = 135 + rand() * 225;
    const r = 13 + rand() * 9;
    const pal = bloomPalettes[b % bloomPalettes.length];
    ctx.save();
    ctx.translate(bx, by);
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2 + b;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = p % 2 === 0 ? pal[0] : pal[1];
      ctx.beginPath();
      ctx.ellipse(r * 0.65, 0, r * 0.58, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = pal[2];
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    hctx.fillStyle = '#FFFFFF';
    hctx.beginPath();
    hctx.arc(bx, by, r * 0.9, 0, Math.PI * 2);
    hctx.fill();
  }

  cachedBushLeafCard = {
    map: finalizeColorTex(c, 1, 1, false),
    normalMap: buildNormalFromHeightCanvas(hc, 2.0, 1, 1, false)
  };
  return cachedBushLeafCard;
}

/**
 * 4. WILD MEADOW TALL GRASS, SEED-HEADS & DANDELION CLUMP CARD (512x512 RGBA + Normal Map)
 * Modeled straight after The Last of Us sunlit overgrown meadow grass + feathery stalks + white dandelion puffs!
 */
export function getBotanicalMeadowClumpCardTextures(): BotanicalCardTextureSet | null {
  if (typeof document === 'undefined') return null;
  if (cachedMeadowClumpCard) return cachedMeadowClumpCard;

  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const hc = document.createElement('canvas');
  hc.width = size;
  hc.height = size;
  const hctx = hc.getContext('2d')!;
  hctx.fillStyle = '#000000';
  hctx.fillRect(0, 0, size, size);

  const rand = createRng(44197);
  ctx.lineCap = 'round';
  hctx.lineCap = 'round';

  // 52 layered curved realistic grass blades rising from bottom edge (y = 508)
  for (let i = 0; i < 52; i++) {
    const baseX = 56 + (i / 51) * 400 + (rand() - 0.5) * 18;
    const h = 155 + rand() * 310;
    const bend = (baseX - 256) * (0.35 + rand() * 0.32) + (rand() - 0.5) * 70;
    const tipX = baseX + bend;
    const tipY = 508 - h;
    const ctrlX = baseX + bend * 0.35;
    const ctrlY = 508 - h * 0.56;
    const baseW = 7 + rand() * 6;

    const grad = ctx.createLinearGradient(baseX, 508, tipX, tipY);
    if (i % 4 === 0) {
      // Sun-bleached golden-wheat meadow stalk!
      grad.addColorStop(0, '#4F6C32');
      grad.addColorStop(0.55, '#9AB05A');
      grad.addColorStop(1, '#EAE09A');
    } else if (i % 3 === 0) {
      // Deep shaded rich meadow emerald blade
      grad.addColorStop(0, '#2F5526');
      grad.addColorStop(0.6, '#5D9242');
      grad.addColorStop(1, '#9FD06A');
    } else {
      // Vibrant sunlit chartreuse-emerald blade
      grad.addColorStop(0, '#3C692E');
      grad.addColorStop(0.55, '#78B24E');
      grad.addColorStop(1, '#D4F288');
    }

    // Tapered blade polygon so every blade ends in a razor-sharp botanical point!
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(baseX - baseW * 0.5, 510);
    ctx.quadraticCurveTo(ctrlX - baseW * 0.25, ctrlY, tipX, tipY);
    ctx.quadraticCurveTo(ctrlX + baseW * 0.25, ctrlY, baseX + baseW * 0.5, 510);
    ctx.closePath();
    ctx.fill();

    hctx.fillStyle = i % 2 === 0 ? '#D4D4D4' : '#969696';
    hctx.beginPath();
    hctx.moveTo(baseX - baseW * 0.5, 510);
    hctx.quadraticCurveTo(ctrlX - baseW * 0.25, ctrlY, tipX, tipY);
    hctx.quadraticCurveTo(ctrlX + baseW * 0.25, ctrlY, baseX + baseW * 0.5, 510);
    hctx.closePath();
    hctx.fill();

    // Subtle wild seed heads / feathery golden oat grains on select tall stalks
    if (i % 13 === 4 && h > 340) {
      for (let g = 0; g < 6; g++) {
        const sx = tipX - bend * (g * 0.04) + (g % 2 === 0 ? 7 : -7);
        const sy = tipY + g * 12;
        ctx.fillStyle = '#EFE2A0';
        ctx.beginPath();
        ctx.ellipse(sx, sy, 5, 2.6, g % 2 === 0 ? -0.5 : 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 3 delicate fluffy white meadow dandelion / wildflower puffs (signature Last of Us foreground detail!)
  [
    [146, 206, 20],
    [354, 186, 18],
    [258, 258, 16]
  ].forEach(([dx, dy, r]) => {
    // Slender stem down to soil
    ctx.strokeStyle = '#6D9E4A';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(dx, dy + r * 0.6);
    ctx.quadraticCurveTo(dx + 8, (dy + 508) * 0.5, dx - 6, 510);
    ctx.stroke();

    // Airy golden-white dandelion fluff rays
    const halo = ctx.createRadialGradient(dx, dy, 2, dx, dy, r);
    halo.addColorStop(0, 'rgba(255, 250, 224, 0.96)');
    halo.addColorStop(0.55, 'rgba(255, 253, 245, 0.85)');
    halo.addColorStop(1, 'rgba(255, 253, 245, 0.0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(dx, dy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 254, 248, 0.92)';
    ctx.lineWidth = 1.4;
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(dx + Math.cos(a) * r * 0.95, dy + Math.sin(a) * r * 0.95);
      ctx.stroke();
    }
    hctx.fillStyle = '#FFFFFF';
    hctx.beginPath();
    hctx.arc(dx, dy, r * 0.72, 0, Math.PI * 2);
    hctx.fill();
  });

  cachedMeadowClumpCard = {
    map: finalizeColorTex(c, 1, 1, false),
    normalMap: buildNormalFromHeightCanvas(hc, 2.0, 1, 1, false)
  };
  return cachedMeadowClumpCard;
}

/**
 * 5. REAL FISSURED TREE BARK PBR TEXTURE SET (512x512 Albedo + Normal + Roughness)
 */
export function getPhotorealBarkPbr(): PbrTextureSet | null {
  if (typeof document === 'undefined') return null;
  if (cachedBarkPbr) return cachedBarkPbr;

  const size = 512;
  const c = document.createElement('canvas');
  const hc = document.createElement('canvas');
  const rc = document.createElement('canvas');
  c.width = hc.width = rc.width = size;
  c.height = hc.height = rc.height = size;
  const ctx = c.getContext('2d')!;
  const hctx = hc.getContext('2d')!;
  const rctx = rc.getContext('2d')!;

  ctx.fillStyle = '#6E4B32';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#707070';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#DCDCDC';
  rctx.fillRect(0, 0, size, size);

  const rand = createRng(55101);
  // Deep vertical bark furrows + gnarled ridges + warm lichen & moss patches!
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const w = 3 + rand() * 14;
    const dark = i % 3 === 0;
    ctx.fillStyle = dark ? 'rgba(42, 25, 14, 0.55)' : 'rgba(148, 108, 74, 0.36)';
    hctx.fillStyle = dark ? 'rgba(24, 24, 24, 0.65)' : 'rgba(220, 220, 220, 0.55)';
    for (const ox of [-size, 0, size]) {
      ctx.beginPath();
      ctx.moveTo(x + ox, 0);
      ctx.bezierCurveTo(x + ox + 12, size * 0.33, x + ox - 12, size * 0.66, x + ox, size);
      ctx.lineWidth = w;
      ctx.strokeStyle = ctx.fillStyle;
      ctx.stroke();

      hctx.beginPath();
      hctx.moveTo(x + ox, 0);
      hctx.bezierCurveTo(x + ox + 12, size * 0.33, x + ox - 12, size * 0.66, x + ox, size);
      hctx.lineWidth = w;
      hctx.strokeStyle = hctx.fillStyle;
      hctx.stroke();
    }
  }
  // Subtle olive-emerald bark moss accents!
  for (let m = 0; m < 28; m++) {
    const mx = rand() * size;
    const my = rand() * size;
    const mr = 10 + rand() * 24;
    ctx.fillStyle = 'rgba(92, 134, 62, 0.28)';
    ctx.beginPath();
    ctx.ellipse(mx, my, mr, mr * 1.4, rand(), 0, Math.PI * 2);
    ctx.fill();
  }

  cachedBarkPbr = {
    map: finalizeColorTex(c, 2, 2, true),
    normalMap: buildNormalFromHeightCanvas(hc, 2.8, 2, 2, true),
    roughnessMap: finalizeLinearTex(rc, 2, 2, true)
  };
  return cachedBarkPbr;
}

/**
 * 6. REAL WEATHERED CEDAR & OAK WOOD PLANK PBR SET (512x512 Albedo + Normal + Roughness)
 * Neutral warm brightness so vertexColors still preserve each bridge/fence/door/shelter's exact tint!
 */
export function getPhotorealWoodPlankPbr(): PbrTextureSet | null {
  if (typeof document === 'undefined') return null;
  if (cachedWoodPlankPbr) return cachedWoodPlankPbr;

  const size = 512;
  const c = document.createElement('canvas');
  const hc = document.createElement('canvas');
  const rc = document.createElement('canvas');
  c.width = hc.width = rc.width = size;
  c.height = hc.height = rc.height = size;
  const ctx = c.getContext('2d')!;
  const hctx = hc.getContext('2d')!;
  const rctx = rc.getContext('2d')!;

  ctx.fillStyle = '#EAE0D2';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#9C9C9C';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#B8B8B8';
  rctx.fillRect(0, 0, size, size);

  const rand = createRng(62143);
  const planks = 6;
  const ph = size / planks;
  for (let p = 0; p < planks; p++) {
    const y0 = p * ph;
    const shade = 228 + Math.round((rand() - 0.5) * 26);
    ctx.fillStyle = `rgb(${shade}, ${shade - 8}, ${shade - 18})`;
    ctx.fillRect(0, y0 + 2, size, ph - 4);

    // Rich woodgrain fibers + subtle wood knots
    for (let f = 0; f < 42; f++) {
      const fy = y0 + 4 + rand() * (ph - 8);
      const dark = f % 2 === 0;
      ctx.strokeStyle = dark ? 'rgba(116, 82, 52, 0.22)' : 'rgba(255, 250, 240, 0.20)';
      ctx.lineWidth = 1.2 + rand() * 2.0;
      ctx.beginPath();
      ctx.moveTo(0, fy);
      ctx.bezierCurveTo(size * 0.33, fy + (rand() - 0.5) * 8, size * 0.66, fy + (rand() - 0.5) * 8, size, fy);
      ctx.stroke();

      hctx.strokeStyle = dark ? 'rgba(62,62,62,0.45)' : 'rgba(210,210,210,0.40)';
      hctx.lineWidth = 1.5;
      hctx.beginPath();
      hctx.moveTo(0, fy);
      hctx.lineTo(size, fy);
      hctx.stroke();
    }
    // Wood knot whorl
    const kx = 40 + rand() * (size - 80);
    const ky = y0 + 18 + rand() * (ph - 36);
    ctx.strokeStyle = 'rgba(92, 62, 36, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(kx, ky, 14, 6, 0.08, 0, Math.PI * 2);
    ctx.stroke();

    // Recessed plank seam groove
    ctx.fillStyle = 'rgba(66, 44, 26, 0.42)';
    ctx.fillRect(0, y0, size, 3);
    hctx.fillStyle = '#1E1E1E';
    hctx.fillRect(0, y0, size, 4);
    rctx.fillStyle = '#F2F2F2';
    rctx.fillRect(0, y0, size, 4);
  }

  cachedWoodPlankPbr = {
    map: finalizeColorTex(c, 2.2, 2.2, true),
    normalMap: buildNormalFromHeightCanvas(hc, 2.2, 2.2, 2.2, true),
    roughnessMap: finalizeLinearTex(rc, 2.2, 2.2, true)
  };
  return cachedWoodPlankPbr;
}

/**
 * 7. REAL COURSED FIELDSTONE & MORTAR MASONRY PBR SET (512x512 Albedo + Normal + Roughness)
 */
export function getPhotorealFieldstonePbr(): PbrTextureSet | null {
  if (typeof document === 'undefined') return null;
  if (cachedFieldstonePbr) return cachedFieldstonePbr;

  const size = 512;
  const c = document.createElement('canvas');
  const hc = document.createElement('canvas');
  const rc = document.createElement('canvas');
  c.width = hc.width = rc.width = size;
  c.height = hc.height = rc.height = size;
  const ctx = c.getContext('2d')!;
  const hctx = hc.getContext('2d')!;
  const rctx = rc.getContext('2d')!;

  ctx.fillStyle = '#A89E90';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#202020';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#F2F2F2';
  rctx.fillRect(0, 0, size, size);

  const rand = createRng(93211);
  const rows = 8;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = -(r % 2) * 34;
    while (x < size + 40) {
      const bw = 54 + rand() * 44;
      const tone = 216 + Math.round((rand() - 0.5) * 44);
      const warm = Math.round((rand() - 0.5) * 14);
      ctx.fillStyle = `rgb(${tone + warm}, ${tone}, ${tone - warm})`;
      ctx.beginPath();
      ctx.roundRect(x + 3, r * rh + 3, bw - 6, rh - 6, 8);
      ctx.fill();

      // Mineral grain speckles & subtle moss at mortar corners
      for (let sp = 0; sp < 14; sp++) {
        ctx.fillStyle = sp % 2 === 0 ? 'rgba(255,252,245,0.22)' : 'rgba(92,84,72,0.18)';
        ctx.fillRect(x + 6 + rand() * (bw - 12), r * rh + 6 + rand() * (rh - 12), 4, 3);
      }
      if (rand() < 0.28) {
        ctx.fillStyle = 'rgba(98, 134, 68, 0.24)';
        ctx.beginPath();
        ctx.arc(x + 6, r * rh + rh - 5, 7 + rand() * 6, 0, Math.PI * 2);
        ctx.fill();
      }

      const hb = 185 + Math.round(rand() * 58);
      hctx.fillStyle = `rgb(${hb},${hb},${hb})`;
      hctx.beginPath();
      hctx.roundRect(x + 4, r * rh + 4, bw - 8, rh - 8, 8);
      hctx.fill();

      const rb = 148 + Math.round(rand() * 48);
      rctx.fillStyle = `rgb(${rb},${rb},${rb})`;
      rctx.beginPath();
      rctx.roundRect(x + 3, r * rh + 3, bw - 6, rh - 6, 8);
      rctx.fill();
      x += bw;
    }
  }

  cachedFieldstonePbr = {
    map: finalizeColorTex(c, 2.0, 2.0, true),
    normalMap: buildNormalFromHeightCanvas(hc, 2.8, 2.0, 2.0, true),
    roughnessMap: finalizeLinearTex(rc, 2.0, 2.0, true)
  };
  return cachedFieldstonePbr;
}

/**
 * 8. REAL SCALLOPED CLAY SHINGLE ROOF TILE PBR SET (512x512 Albedo + Normal + Roughness)
 */
export function getPhotorealShingleRoofPbr(): PbrTextureSet | null {
  if (typeof document === 'undefined') return null;
  if (cachedShingleRoofPbr) return cachedShingleRoofPbr;

  const size = 512;
  const c = document.createElement('canvas');
  const hc = document.createElement('canvas');
  const rc = document.createElement('canvas');
  c.width = hc.width = rc.width = size;
  c.height = hc.height = rc.height = size;
  const ctx = c.getContext('2d')!;
  const hctx = hc.getContext('2d')!;
  const rctx = rc.getContext('2d')!;

  ctx.fillStyle = '#D8CFC6';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#404040';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#C8C8C8';
  rctx.fillRect(0, 0, size, size);

  const rand = createRng(77401);
  const rows = 10;
  const cols = 10;
  const tw = size / cols;
  const th = size / rows;
  for (let r = 0; r < rows; r++) {
    const shift = (r % 2) * (tw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const tx = col * tw + shift;
      const ty = r * th;
      const v = 224 + Math.round((rand() - 0.5) * 32);

      // Overlapping scalloped clay tile gradient (bright rounded lip -> dark overlap shadow underneath!)
      const tg = ctx.createLinearGradient(tx, ty, tx, ty + th);
      tg.addColorStop(0, `rgb(${v - 34},${v - 38},${v - 40})`);
      tg.addColorStop(0.28, `rgb(${v},${v - 2},${v - 4})`);
      tg.addColorStop(0.86, `rgb(${Math.min(255, v + 12)},${Math.min(255, v + 10)},${Math.min(255, v + 6)})`);
      tg.addColorStop(1, `rgb(${v - 48},${v - 50},${v - 52})`);
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.roundRect(tx + 1.5, ty + 1, tw - 3, th - 1.5, [0, 0, tw * 0.36, tw * 0.36]);
      ctx.fill();

      const hg = hctx.createLinearGradient(tx, ty, tx, ty + th);
      hg.addColorStop(0, '#505050');
      hg.addColorStop(0.75, '#DCDCDC');
      hg.addColorStop(0.92, '#FFFFFF');
      hg.addColorStop(1, '#1E1E1E');
      hctx.fillStyle = hg;
      hctx.beginPath();
      hctx.roundRect(tx + 2, ty + 1, tw - 4, th - 2, [0, 0, tw * 0.36, tw * 0.36]);
      hctx.fill();

      const rb = 120 + Math.round(rand() * 44);
      rctx.fillStyle = `rgb(${rb},${rb},${rb})`;
      rctx.fillRect(tx + 2, ty + 2, tw - 4, th - 4);
    }
  }

  cachedShingleRoofPbr = {
    map: finalizeColorTex(c, 2.2, 2.2, true),
    normalMap: buildNormalFromHeightCanvas(hc, 2.8, 2.2, 2.2, true),
    roughnessMap: finalizeLinearTex(rc, 2.2, 2.2, true)
  };
  return cachedShingleRoofPbr;
}

/**
 * 9. ARTISAN HAND-TROWELED STUCCO & PLASTER PBR SET (512x512 Albedo + Normal + Roughness)
 */
export function getPhotorealStuccoPbr(): PbrTextureSet | null {
  if (typeof document === 'undefined') return null;
  if (cachedStuccoPbr) return cachedStuccoPbr;

  const size = 512;
  const c = document.createElement('canvas');
  const hc = document.createElement('canvas');
  const rc = document.createElement('canvas');
  c.width = hc.width = rc.width = size;
  c.height = hc.height = rc.height = size;
  const ctx = c.getContext('2d')!;
  const hctx = hc.getContext('2d')!;
  const rctx = rc.getContext('2d')!;

  ctx.fillStyle = '#F6F2EA';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#CCCCCC';
  rctx.fillRect(0, 0, size, size);

  const rand = createRng(314159);
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 4 + rand() * 18;
    const bright = i % 2 === 0;
    ctx.fillStyle = bright ? 'rgba(255, 253, 248, 0.24)' : 'rgba(182, 166, 144, 0.14)';
    hctx.fillStyle = bright ? 'rgba(195, 195, 195, 0.26)' : 'rgba(65, 65, 65, 0.24)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    hctx.beginPath();
    hctx.arc(x, y, r, 0, Math.PI * 2);
    hctx.fill();
  }

  cachedStuccoPbr = {
    map: finalizeColorTex(c, 2.0, 2.0, true),
    normalMap: buildNormalFromHeightCanvas(hc, 1.35, 2.0, 2.0, true),
    roughnessMap: finalizeLinearTex(rc, 2.0, 2.0, true)
  };
  return cachedStuccoPbr;
}

/**
 * 10. REAL WET MOSSY RIVER GRANITE BOULDER PBR SET (512x512 Albedo + Normal + Roughness)
 */
export function getPhotorealGraniteRockPbr(): PbrTextureSet | null {
  if (typeof document === 'undefined') return null;
  if (cachedGraniteRockPbr) return cachedGraniteRockPbr;

  const size = 512;
  const c = document.createElement('canvas');
  const hc = document.createElement('canvas');
  const rc = document.createElement('canvas');
  c.width = hc.width = rc.width = size;
  c.height = hc.height = rc.height = size;
  const ctx = c.getContext('2d')!;
  const hctx = hc.getContext('2d')!;
  const rctx = rc.getContext('2d')!;

  ctx.fillStyle = '#B8B4AC';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#A8A8A8';
  rctx.fillRect(0, 0, size, size);

  const rand = createRng(40921);
  // Fractured mineral patches + crystalline granite speckles + lush wet river moss!
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 5 + rand() * 24;
    const ry = 4 + rand() * 18;
    const ang = rand() * Math.PI;
    const dark = i % 3 === 0;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = dark ? 'rgba(68, 66, 62, 0.34)' : 'rgba(228, 224, 214, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    hctx.save();
    hctx.translate(x, y);
    hctx.rotate(ang);
    hctx.fillStyle = dark ? 'rgba(42,42,42,0.45)' : 'rgba(218,218,218,0.42)';
    hctx.beginPath();
    hctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    hctx.fill();
    hctx.restore();
  }
  // Fine dark mica flecks
  for (let m = 0; m < 1200; m++) {
    ctx.fillStyle = m % 2 === 0 ? 'rgba(34,34,32,0.38)' : 'rgba(245,242,236,0.32)';
    ctx.fillRect(rand() * size, rand() * size, 2.2, 2.2);
  }
  // Damp river moss patches
  for (let ms = 0; ms < 24; ms++) {
    const mx = rand() * size;
    const my = rand() * size;
    const mr = 14 + rand() * 28;
    ctx.fillStyle = 'rgba(78, 122, 54, 0.34)';
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
    rctx.fillStyle = 'rgba(225,225,225,0.45)';
    rctx.beginPath();
    rctx.arc(mx, my, mr, 0, Math.PI * 2);
    rctx.fill();
  }

  cachedGraniteRockPbr = {
    map: finalizeColorTex(c, 2.0, 2.0, true),
    normalMap: buildNormalFromHeightCanvas(hc, 2.6, 2.0, 2.0, true),
    roughnessMap: finalizeLinearTex(rc, 2.0, 2.0, true)
  };
  return cachedGraniteRockPbr;
}

/**
 * 11. PHOTOREALISTIC EUROPEAN TRAVERTINE COBBLESTONE COURTYARD PBR SET (512x512 Albedo + Normal + Roughness)
 * Rich warm sun-baked stone slabs with individual mineral grain, deeply recessed mortar crevices,
 * micro-chipping, and subtle satin stone sheen (ZERO flat bleached grid!).
 */
export function getPhotorealCourtyardPlazaPbr(): PbrTextureSet | null {
  if (typeof document === 'undefined') return null;
  if (cachedPhotorealPlazaPbr) return cachedPhotorealPlazaPbr;

  const size = 512;
  const c = document.createElement('canvas');
  const hc = document.createElement('canvas');
  const rc = document.createElement('canvas');
  c.width = hc.width = rc.width = size;
  c.height = hc.height = rc.height = size;
  const ctx = c.getContext('2d')!;
  const hctx = hc.getContext('2d')!;
  const rctx = rc.getContext('2d')!;

  // Rich warm earthy sand-mortar grout bed
  ctx.fillStyle = '#B79C75';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#181818';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#F2F2F2';
  rctx.fillRect(0, 0, size, size);

  const rand = createRng(202607);
  const rows = 8;
  const cols = 8;
  const cw = size / cols;
  const ch = size / rows;

  for (let r = 0; r < rows; r++) {
    const xShift = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const x = col * cw + xShift;
      const y = r * ch;

      // Warm golden sun-baked limestone / travertine color variation per slab!
      const v = rand();
      const baseR = Math.round(236 + (v - 0.5) * 26);
      const baseG = Math.round(218 + (v - 0.5) * 26);
      const baseB = Math.round(182 + (v - 0.5) * 26);

      // Soft beveled outer stone shoulder
      ctx.fillStyle = `rgb(${baseR - 22},${baseG - 22},${baseB - 24})`;
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, cw - 4, ch - 4, 5);
      ctx.fill();

      // Sunlit top stone slab face
      const sg = ctx.createLinearGradient(x, y, x + cw, y + ch);
      sg.addColorStop(0, `rgb(${Math.min(255, baseR + 10)},${Math.min(255, baseG + 8)},${Math.min(255, baseB + 4)})`);
      sg.addColorStop(0.55, `rgb(${baseR},${baseG},${baseB})`);
      sg.addColorStop(1, `rgb(${baseR - 14},${baseG - 15},${baseB - 18})`);
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.roundRect(x + 4, y + 4, cw - 8, ch - 8, 4);
      ctx.fill();

      // Fine natural limestone mineral veins, fossils & pores!
      for (let p = 0; p < 22; p++) {
        const px = x + 6 + rand() * (cw - 12);
        const py = y + 6 + rand() * (ch - 12);
        ctx.fillStyle = p % 2 === 0 ? 'rgba(255,250,238,0.28)' : 'rgba(136,108,72,0.16)';
        ctx.fillRect(px, py, 2 + rand() * 5, 1.5 + rand() * 3);
      }

      // Subtle micro-moss / warm dust tucked in occasional mortar corners
      if (rand() < 0.22) {
        ctx.fillStyle = 'rgba(110, 146, 72, 0.26)';
        ctx.beginPath();
        ctx.arc(x + 3, y + 3, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Deep crisp stone slab relief height + micro-pitting for real sunlight catch!
      const elev = 200 + Math.round(rand() * 44);
      hctx.fillStyle = `rgb(${elev - 55},${elev - 55},${elev - 55})`;
      hctx.beginPath();
      hctx.roundRect(x + 2, y + 2, cw - 4, ch - 4, 5);
      hctx.fill();
      hctx.fillStyle = `rgb(${elev},${elev},${elev})`;
      hctx.beginPath();
      hctx.roundRect(x + 5, y + 5, cw - 10, ch - 10, 4);
      hctx.fill();
      for (let p = 0; p < 16; p++) {
        const px = x + 6 + rand() * (cw - 12);
        const py = y + 6 + rand() * (ch - 12);
        const pit = elev - 30 + Math.round(rand() * 26);
        hctx.fillStyle = `rgb(${pit},${pit},${pit})`;
        hctx.fillRect(px, py, 3, 2.5);
      }

      // Realistic satin weathered stone roughness (0.50..0.72 on worn stone centers, matte 0.94 in grout!)
      const rb = 128 + Math.round(rand() * 44);
      rctx.fillStyle = `rgb(${rb},${rb},${rb})`;
      rctx.beginPath();
      rctx.roundRect(x + 3, y + 3, cw - 6, ch - 6, 4);
      rctx.fill();
    }
  }

  cachedPhotorealPlazaPbr = {
    map: finalizeColorTex(c, 2.5, 2.3, true),
    normalMap: buildNormalFromHeightCanvas(hc, 2.4, 2.5, 2.3, true),
    roughnessMap: finalizeLinearTex(rc, 2.5, 2.3, true)
  };
  return cachedPhotorealPlazaPbr;
}

/**
 * 12. PHOTOREALISTIC SUN-DAPPLED MEADOW SOIL, MOSS, CLOVER & BLADE GROUND PBR SET (512x512)
 */
export function getPhotorealMeadowGroundPbr(): PbrTextureSet | null {
  if (typeof document === 'undefined') return null;
  if (cachedPhotorealMeadowPbr) return cachedPhotorealMeadowPbr;

  const size = 512;
  const c = document.createElement('canvas');
  const hc = document.createElement('canvas');
  const rc = document.createElement('canvas');
  c.width = hc.width = rc.width = size;
  c.height = hc.height = rc.height = size;
  const ctx = c.getContext('2d')!;
  const hctx = hc.getContext('2d')!;
  const rctx = rc.getContext('2d')!;

  ctx.fillStyle = '#DCECC6';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#7C7C7C';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#DCDCDC';
  rctx.fillRect(0, 0, size, size);

  const rand = createRng(80809);
  // Rich organic soil / sunlit moss / clover patches (seamlessly wrapped!)
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 14 + rand() * 38;
    const kind = i % 3;
    const fill =
      kind === 0
        ? 'rgba(246, 252, 206, 0.28)'
        : kind === 1
          ? 'rgba(98, 148, 66, 0.24)'
          : 'rgba(116, 98, 66, 0.14)'; // tiny warm earth soil peeking through grass!
    const hFill = kind === 0 ? 'rgba(210,210,210,0.22)' : 'rgba(54,54,54,0.24)';
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
        hctx.fillStyle = hFill;
        hctx.beginPath();
        hctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        hctx.fill();
      }
    }
  }
  // 1,600 crisp fine grass-blade & clover texture strokes
  ctx.lineCap = 'round';
  hctx.lineCap = 'round';
  for (let i = 0; i < 1600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 5 + rand() * 10;
    const lean = (rand() - 0.5) * 6;
    ctx.strokeStyle =
      i % 3 === 0
        ? 'rgba(84, 134, 52, 0.44)'
        : i % 3 === 1
          ? 'rgba(232, 248, 172, 0.42)'
          : 'rgba(116, 168, 76, 0.38)';
    ctx.lineWidth = 1.5;
    hctx.strokeStyle = i % 2 === 0 ? 'rgba(236,236,236,0.48)' : 'rgba(42,42,42,0.38)';
    hctx.lineWidth = 1.5;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox < -12 || x + ox > size + 12 || y + oy < -12 || y + oy > size + 12) continue;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.lineTo(x + ox + lean, y + oy - len);
        ctx.stroke();
        hctx.beginPath();
        hctx.moveTo(x + ox, y + oy);
        hctx.lineTo(x + ox + lean, y + oy - len);
        hctx.stroke();
      }
    }
  }

  cachedPhotorealMeadowPbr = {
    map: finalizeColorTex(c, 16, 14, true),
    normalMap: buildNormalFromHeightCanvas(hc, 2.2, 16, 14, true),
    roughnessMap: finalizeLinearTex(rc, 16, 14, true)
  };
  return cachedPhotorealMeadowPbr;
}
