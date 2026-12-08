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
let cachedRabbitFurPbr: PbrTextureSet | null = null;
let cachedBotanicalPetalPbr: PbrTextureSet | null = null;
let cachedCanopyCorePbr: PbrTextureSet | null = null;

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

  // Subtle short woody stem strictly at very bottom attachment
  ctx.strokeStyle = '#7D593A';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(256, 494);
  ctx.lineTo(256, 372);
  ctx.stroke();

  const drawBotanicalLeaf = (
    cx: number,
    cy: number,
    len: number,
    wid: number,
    ang: number,
    shadeLayer: number // 0 = rich emerald base leaf, 1 = vibrant sunlit mid leaf, 2 = glowing crown leaf
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);

    const g = ctx.createLinearGradient(0, 0, len, 0);
    if (shadeLayer === 0) {
      g.addColorStop(0, '#629E48');
      g.addColorStop(0.55, '#84C25E');
      g.addColorStop(1, '#A6DF74');
    } else if (shadeLayer === 1) {
      g.addColorStop(0, '#88C662');
      g.addColorStop(0.55, '#B4E47E');
      g.addColorStop(1, '#DCFA9E');
    } else {
      g.addColorStop(0, '#A8DE78');
      g.addColorStop(0.50, '#D6F598');
      g.addColorStop(1, '#F6FFCC');
    }

    const traceLeaf = (target: CanvasRenderingContext2D) => {
      target.beginPath();
      target.moveTo(0, 0);
      target.bezierCurveTo(len * 0.20, -wid * 0.85, len * 0.56, -wid * 1.05, len * 0.82, -wid * 0.42);
      target.quadraticCurveTo(len * 0.94, -wid * 0.18, len, 0);
      target.quadraticCurveTo(len * 0.94, wid * 0.18, len * 0.82, wid * 0.42);
      target.bezierCurveTo(len * 0.56, wid * 1.05, len * 0.20, wid * 0.85, 0, 0);
      target.closePath();
    };

    ctx.fillStyle = g;
    traceLeaf(ctx);
    ctx.fill();

    ctx.strokeStyle = 'rgba(62, 108, 46, 0.26)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.strokeStyle = shadeLayer === 2 ? 'rgba(255, 255, 224, 0.62)' : 'rgba(226, 250, 186, 0.44)';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(len * 0.06, 0);
    ctx.lineTo(len * 0.90, 0);
    ctx.stroke();

    ctx.lineWidth = 1.1;
    for (let v = 1; v <= 3; v++) {
      const vx = len * (0.20 + v * 0.19);
      const vw = wid * (0.64 - v * 0.10);
      ctx.beginPath();
      ctx.moveTo(vx, 0);
      ctx.lineTo(vx + len * 0.11, -vw);
      ctx.moveTo(vx, 0);
      ctx.lineTo(vx + len * 0.11, vw);
      ctx.stroke();
    }
    ctx.restore();

    hctx.save();
    hctx.translate(cx, cy);
    hctx.rotate(ang);
    const hg = hctx.createRadialGradient(len * 0.45, 0, 2, len * 0.45, 0, len * 0.58);
    const baseByte = shadeLayer === 0 ? 128 : shadeLayer === 1 ? 182 : 238;
    hg.addColorStop(0, `rgb(${baseByte},${baseByte},${baseByte})`);
    hg.addColorStop(1, `rgb(${Math.max(58, baseByte - 65)},${Math.max(58, baseByte - 65)},${Math.max(58, baseByte - 65)})`);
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

  // Pass 0 (28 broad dense backing leaves filling the inner bough completely — ZERO holes!)
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + rand() * 0.3;
    const rad = Math.sqrt(rand()) * 142;
    const cx = 256 + Math.cos(a) * rad * 1.05;
    const cy = 272 + Math.sin(a) * rad * 1.02;
    const outAng = Math.atan2(cy - 340, cx - 256) + (rand() - 0.5) * 0.7;
    const len = 84 + rand() * 44;
    const wid = len * (0.44 + rand() * 0.14);
    drawBotanicalLeaf(cx, cy, len, wid, outAng, 0);
  }
  // Pass 1 (32 lush mid-layer overlapping leaves sculpting natural billowing lobes)
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2 + 0.15 + rand() * 0.25;
    const rad = 32 + Math.sqrt(rand()) * 158;
    const cx = 256 + Math.cos(a) * rad * 1.02;
    const cy = 262 + Math.sin(a) * rad * 1.00;
    const outAng = Math.atan2(cy - 320, cx - 256) + (rand() - 0.5) * 0.65;
    const len = 74 + rand() * 38;
    const wid = len * (0.40 + rand() * 0.14);
    drawBotanicalLeaf(cx, cy, len, wid, outAng, 1);
  }
  // Pass 2 (26 bright sunlit top-facing crown leaves catching direct golden sun!)
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + 0.32 + rand() * 0.3;
    const rad = 18 + Math.sqrt(rand()) * 145;
    const cx = 256 + Math.cos(a) * rad * 0.98;
    const cy = 244 + Math.sin(a) * rad * 0.95;
    const outAng = Math.atan2(cy - 310, cx - 256) + (rand() - 0.5) * 0.75;
    const len = 62 + rand() * 34;
    const wid = len * (0.38 + rand() * 0.12);
    drawBotanicalLeaf(cx, cy, len, wid, outAng, 2);
  }

  cachedOakLeafCard = {
    map: finalizeColorTex(c, 1, 1, false),
    normalMap: buildNormalFromHeightCanvas(hc, 2.1, 1, 1, false)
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
    ctx.strokeStyle = '#624830';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    for (let i = 0; i <= density; i++) {
      const t = i / density;
      const px = x0 + dx * t;
      const py = y0 + dy * t;
      const taper = 1.0 - t * 0.42;
      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const nAng = shootAng + side * (0.34 + rand() * 0.66);
          const nLen = needleLen * taper * (0.76 + rand() * 0.48);
          const nx = px + Math.cos(nAng) * nLen;
          const ny = py + Math.sin(nAng) * nLen;

          const grad = ctx.createLinearGradient(px, py, nx, ny);
          if (k === 0) {
            grad.addColorStop(0, '#4E8E48');
            grad.addColorStop(0.65, '#72B45E');
            grad.addColorStop(1, '#9CD878');
          } else if (k === 1) {
            grad.addColorStop(0, '#68AA56');
            grad.addColorStop(0.65, '#96D472');
            grad.addColorStop(1, '#CCF296');
          } else {
            grad.addColorStop(0, '#88C868');
            grad.addColorStop(0.60, '#BEE888');
            grad.addColorStop(1, '#EAFFB6');
          }
          ctx.strokeStyle = grad;
          ctx.lineWidth = 5.4 - t * 1.4;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(nx, ny);
          ctx.stroke();

          hctx.strokeStyle = k === 0 ? '#A8A8A8' : k === 1 ? '#D6D6D6' : '#F4F4F4';
          hctx.lineWidth = 4.6;
          hctx.beginPath();
          hctx.moveTo(px, py);
          hctx.lineTo(nx, ny);
          hctx.stroke();
        }
      }
    }
  };

  // Dense multi-tiered pine bough plume covering ~80% of the fan cleanly!
  drawNeedleShoot(256, 488, 256, 42, 72, 42);
  drawNeedleShoot(256, 456, 72, 345, 62, 26);
  drawNeedleShoot(256, 456, 440, 345, 62, 26);
  drawNeedleShoot(256, 376, 58, 240, 58, 26);
  drawNeedleShoot(256, 376, 454, 240, 58, 26);
  drawNeedleShoot(256, 294, 86, 152, 52, 24);
  drawNeedleShoot(256, 294, 426, 152, 52, 24);
  drawNeedleShoot(256, 212, 134, 88, 44, 20);
  drawNeedleShoot(256, 212, 378, 88, 44, 20);
  drawNeedleShoot(256, 142, 186, 56, 36, 14);
  drawNeedleShoot(256, 142, 326, 56, 36, 14);

  cachedSpruceBoughCard = {
    map: finalizeColorTex(c, 1, 1, false),
    normalMap: buildNormalFromHeightCanvas(hc, 2.2, 1, 1, false)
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

  // Fan 76 broad, lush, overlapping sunlit garden leaves cleanly across a full dome (ZERO dark briars!)
  for (let i = 0; i < 76; i++) {
    const spread = (rand() - 0.5) * Math.PI * 0.96;
    const dist = 24 + Math.sqrt(rand()) * 224;
    const cx = 256 + Math.sin(spread) * dist * 0.92;
    const cy = 468 - Math.cos(spread) * dist * 1.15;
    const len = 62 + rand() * 44;
    const wid = len * 0.44;
    const ang = -Math.PI * 0.5 + spread + (rand() - 0.5) * 0.52;
    const bright = i > 50 ? 2 : i > 24 ? 1 : 0;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    const g = ctx.createLinearGradient(0, 0, len, 0);
    if (bright === 0) {
      g.addColorStop(0, '#589844');
      g.addColorStop(1, '#8ED064');
    } else if (bright === 1) {
      g.addColorStop(0, '#78BC54');
      g.addColorStop(1, '#B8E87E');
    } else {
      g.addColorStop(0, '#9AD86A');
      g.addColorStop(1, '#E6FCA4');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.48, -wid, len, 0);
    ctx.quadraticCurveTo(len * 0.48, wid, 0, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(64, 112, 46, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    hctx.save();
    hctx.translate(cx, cy);
    hctx.rotate(ang);
    hctx.fillStyle = bright === 2 ? '#E8E8E8' : bright === 1 ? '#B8B8B8' : '#848484';
    hctx.beginPath();
    hctx.moveTo(0, 0);
    hctx.quadraticCurveTo(len * 0.48, -wid, len, 0);
    hctx.quadraticCurveTo(len * 0.48, wid, 0, 0);
    hctx.fill();
    hctx.restore();
  }

  // 14 crisp double-ring botanical wild garden blossoms tucked cleanly across the foliage!
  const bloomPalettes = [
    ['#FFFFFF', '#FFF4CE', '#F5B82E'],
    ['#FFE0EC', '#FF8CB0', '#FFD858'],
    ['#FFF6B8', '#FFCA44', '#D9781A'],
    ['#EFE0FF', '#BE92FF', '#FFE66D']
  ];
  for (let b = 0; b < 14; b++) {
    const bx = 95 + rand() * 322;
    const by = 128 + rand() * 238;
    const r = 15 + rand() * 10;
    const pal = bloomPalettes[b % bloomPalettes.length];
    ctx.save();
    ctx.translate(bx, by);
    for (let p = 0; p < 7; p++) {
      const a = (p / 7) * Math.PI * 2 + b;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = p % 2 === 0 ? pal[0] : pal[1];
      ctx.beginPath();
      ctx.ellipse(r * 0.68, 0, r * 0.56, r * 0.34, 0, 0, Math.PI * 2);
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

  // 58 vibrant sunlit curved meadow grass blades rising smoothly from bottom edge (ZERO dark thorny bases!)
  for (let i = 0; i < 58; i++) {
    const baseX = 48 + (i / 57) * 416 + (rand() - 0.5) * 16;
    const h = 165 + rand() * 300;
    const bend = (baseX - 256) * (0.32 + rand() * 0.28) + (rand() - 0.5) * 62;
    const tipX = baseX + bend;
    const tipY = 508 - h;
    const ctrlX = baseX + bend * 0.35;
    const ctrlY = 508 - h * 0.56;
    const baseW = 8 + rand() * 6;

    const grad = ctx.createLinearGradient(baseX, 508, tipX, tipY);
    if (i % 4 === 0) {
      grad.addColorStop(0, '#6F9A44');
      grad.addColorStop(0.55, '#B6D26C');
      grad.addColorStop(1, '#F8EEAA');
    } else if (i % 3 === 0) {
      grad.addColorStop(0, '#508D3E');
      grad.addColorStop(0.60, '#84C45A');
      grad.addColorStop(1, '#C4EE88');
    } else {
      grad.addColorStop(0, '#62A448');
      grad.addColorStop(0.55, '#9ED666');
      grad.addColorStop(1, '#E6FC9E');
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(baseX - baseW * 0.5, 510);
    ctx.quadraticCurveTo(ctrlX - baseW * 0.24, ctrlY, tipX, tipY);
    ctx.quadraticCurveTo(ctrlX + baseW * 0.24, ctrlY, baseX + baseW * 0.5, 510);
    ctx.closePath();
    ctx.fill();

    hctx.fillStyle = i % 2 === 0 ? '#DCDCDC' : '#A4A4A4';
    hctx.beginPath();
    hctx.moveTo(baseX - baseW * 0.5, 510);
    hctx.quadraticCurveTo(ctrlX - baseW * 0.24, ctrlY, tipX, tipY);
    hctx.quadraticCurveTo(ctrlX + baseW * 0.24, ctrlY, baseX + baseW * 0.5, 510);
    hctx.closePath();
    hctx.fill();

    if (i % 12 === 4 && h > 330) {
      for (let g = 0; g < 6; g++) {
        const sx = tipX - bend * (g * 0.04) + (g % 2 === 0 ? 7 : -7);
        const sy = tipY + g * 12;
        ctx.fillStyle = '#F8ECA8';
        ctx.beginPath();
        ctx.ellipse(sx, sy, 5.4, 2.8, g % 2 === 0 ? -0.5 : 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 4 airy fluffy white dandelion seed puffs
  [
    [136, 198, 22],
    [362, 182, 20],
    [256, 238, 18],
    [194, 294, 15]
  ].forEach(([dx, dy, r]) => {
    ctx.strokeStyle = '#84BE5A';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(dx, dy + r * 0.6);
    ctx.quadraticCurveTo(dx + 8, (dy + 508) * 0.5, dx - 6, 510);
    ctx.stroke();

    const halo = ctx.createRadialGradient(dx, dy, 2, dx, dy, r);
    halo.addColorStop(0, 'rgba(255, 252, 232, 0.98)');
    halo.addColorStop(0.55, 'rgba(255, 254, 248, 0.90)');
    halo.addColorStop(1, 'rgba(255, 254, 248, 0.0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(dx, dy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 250, 0.95)';
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(dx + Math.cos(a) * r * 0.96, dy + Math.sin(a) * r * 0.96);
      ctx.stroke();
    }
    hctx.fillStyle = '#FFFFFF';
    hctx.beginPath();
    hctx.arc(dx, dy, r * 0.72, 0, Math.PI * 2);
    hctx.fill();
  });

  cachedMeadowClumpCard = {
    map: finalizeColorTex(c, 1, 1, false),
    normalMap: buildNormalFromHeightCanvas(hc, 1.9, 1, 1, false)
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

  // Smooth tileable periodic sunlit turf noise field (ZERO polka-dot circles, ZERO tile seams!)
  const colImg = ctx.createImageData(size, size);
  const hImg = hctx.createImageData(size, size);
  const rImg = rctx.createImageData(size, size);
  const cd = colImg.data;
  const hd = hImg.data;
  const rd = rImg.data;
  const twoPi = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const ty = (y / size) * twoPi;
    for (let x = 0; x < size; x++) {
      const tx = (x / size) * twoPi;
      const w1 = Math.sin(tx * 2 + Math.cos(ty * 2 + 0.7)) * Math.cos(ty * 2 - tx + 0.4);
      const w2 = Math.sin(tx * 5 - ty * 3 + 1.2) * Math.cos(ty * 5 + tx * 2);
      const w3 = Math.sin(tx * 11 + ty * 9) * 0.5 + Math.cos(tx * 13 - ty * 7) * 0.5;
      const turf = Math.max(0, Math.min(1, 0.54 + w1 * 0.20 + w2 * 0.13 + w3 * 0.08));

      const r = Math.round(224 + turf * 28);
      const g = Math.round(238 + turf * 16);
      const b = Math.round(198 + turf * 28);
      const o = (y * size + x) * 4;
      cd[o] = r;
      cd[o + 1] = g;
      cd[o + 2] = b;
      cd[o + 3] = 255;

      const hv = Math.round(108 + turf * 44);
      hd[o] = hd[o + 1] = hd[o + 2] = hv;
      hd[o + 3] = 255;

      const rv = Math.round(205 + (1 - turf) * 34);
      rd[o] = rd[o + 1] = rd[o + 2] = rv;
      rd[o + 3] = 255;
    }
  }
  ctx.putImageData(colImg, 0, 0);
  hctx.putImageData(hImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  const rand = createRng(80809);
  ctx.lineCap = 'round';
  hctx.lineCap = 'round';

  // 4,200 razor-fine natural multi-directional sunlit grass blades & micro-clover specks
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 4.5 + rand() * 9.5;
    const lean = (rand() - 0.5) * 6.5;
    const kind = i % 4;
    ctx.strokeStyle =
      kind === 0
        ? 'rgba(116, 170, 74, 0.34)'
        : kind === 1
          ? 'rgba(248, 255, 206, 0.44)'
          : kind === 2
            ? 'rgba(146, 198, 94, 0.32)'
            : 'rgba(182, 224, 118, 0.36)';
    ctx.lineWidth = 1.15 + rand() * 0.7;
    hctx.strokeStyle = kind === 1 ? 'rgba(244,244,244,0.48)' : 'rgba(64,64,64,0.34)';
    hctx.lineWidth = 1.3;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox < -12 || x + ox > size + 12 || y + oy < -12 || y + oy > size + 12) continue;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.quadraticCurveTo(x + ox + lean * 0.45, y + oy - len * 0.55, x + ox + lean, y + oy - len);
        ctx.stroke();
        hctx.beginPath();
        hctx.moveTo(x + ox, y + oy);
        hctx.lineTo(x + ox + lean, y + oy - len);
        hctx.stroke();
      }
    }
  }

  for (let k = 0; k < 240; k++) {
    const cx = rand() * size;
    const cy = rand() * size;
    ctx.fillStyle = k % 3 === 0 ? 'rgba(255,254,234,0.42)' : 'rgba(128,186,86,0.34)';
    for (let l = 0; l < 3; l++) {
      const a = (l / 3) * Math.PI * 2 + k;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 2.2, cy + Math.sin(a) * 2.2, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  cachedPhotorealMeadowPbr = {
    map: finalizeColorTex(c, 16, 14, true),
    normalMap: buildNormalFromHeightCanvas(hc, 2.0, 16, 14, true),
    roughnessMap: finalizeLinearTex(rc, 16, 14, true)
  };
  return cachedPhotorealMeadowPbr;
}

/**
 * 13. GROOMED DIRECTIONAL PLUSH RABBIT FUR PBR SET (512x512 Albedo + Normal + Roughness)
 * 4,200 feathery combed fur hair-strands & layered soft locks giving tactile real-fur depth
 * on every bunny's cheeks, forehead, ears, torso, paws & tail (sampled seamlessly in object space!).
 */
export function getRabbitGroomedFurPbr(): PbrTextureSet | null {
  if (typeof document === 'undefined') return null;
  if (cachedRabbitFurPbr) return cachedRabbitFurPbr;

  const size = 512;
  const c = document.createElement('canvas');
  const hc = document.createElement('canvas');
  const rc = document.createElement('canvas');
  c.width = hc.width = rc.width = size;
  c.height = hc.height = rc.height = size;
  const ctx = c.getContext('2d')!;
  const hctx = hc.getContext('2d')!;
  const rctx = rc.getContext('2d')!;

  ctx.fillStyle = '#EAE6E0';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#787878';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#C8C8C8';
  rctx.fillRect(0, 0, size, size);

  const rand = createRng(99107);
  ctx.lineCap = 'round';
  hctx.lineCap = 'round';
  rctx.lineCap = 'round';

  for (let i = 0; i < 900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 18 + rand() * 26;
    const drift = (rand() - 0.5) * 9;
    const shade = 206 + Math.round((rand() - 0.5) * 34);
    ctx.strokeStyle = `rgba(${shade}, ${shade - 3}, ${shade - 6}, 0.36)`;
    ctx.lineWidth = 4.2 + rand() * 2.8;
    const hVal = Math.round(90 + rand() * 115);
    hctx.strokeStyle = `rgba(${hVal},${hVal},${hVal},0.42)`;
    hctx.lineWidth = 4.0;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox < -32 || x + ox > size + 32 || y + oy < -32 || y + oy > size + 32) continue;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.quadraticCurveTo(x + ox + drift * 0.5, y + oy + len * 0.5, x + ox + drift, y + oy + len);
        ctx.stroke();
        hctx.beginPath();
        hctx.moveTo(x + ox, y + oy);
        hctx.quadraticCurveTo(x + ox + drift * 0.5, y + oy + len * 0.5, x + ox + drift, y + oy + len);
        hctx.stroke();
      }
    }
  }

  for (let i = 0; i < 3400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 10 + rand() * 22;
    const sway = (rand() - 0.5) * 7;
    const bright = i % 3 !== 0;
    const alpha = bright ? 0.42 : 0.28;
    ctx.strokeStyle = bright ? `rgba(255, 253, 248, ${alpha})` : `rgba(148, 134, 122, ${alpha})`;
    ctx.lineWidth = 1.0 + rand() * 1.1;
    hctx.strokeStyle = bright ? 'rgba(242,242,242,0.52)' : 'rgba(34,34,34,0.44)';
    hctx.lineWidth = 1.3;
    rctx.strokeStyle = bright ? 'rgba(155,155,155,0.45)' : 'rgba(235,235,235,0.45)';
    rctx.lineWidth = 1.5;

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox < -26 || x + ox > size + 26 || y + oy < -26 || y + oy > size + 26) continue;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.quadraticCurveTo(x + ox + sway * 0.45, y + oy + len * 0.55, x + ox + sway, y + oy + len);
        ctx.stroke();
        hctx.beginPath();
        hctx.moveTo(x + ox, y + oy);
        hctx.lineTo(x + ox + sway, y + oy + len);
        hctx.stroke();
        rctx.beginPath();
        rctx.moveTo(x + ox, y + oy);
        rctx.lineTo(x + ox + sway, y + oy + len);
        rctx.stroke();
      }
    }
  }

  cachedRabbitFurPbr = {
    map: finalizeColorTex(c, 1, 1, true),
    normalMap: buildNormalFromHeightCanvas(hc, 2.7, 1, 1, true),
    roughnessMap: finalizeLinearTex(rc, 1, 1, true)
  };
  return cachedRabbitFurPbr;
}

/**
 * 14. SILKY BOTANICAL FLOWER PETAL VEINING PBR SET (256x256 Albedo + Normal + Roughness)
 */
export function getBotanicalPetalPbr(): PbrTextureSet | null {
  if (typeof document === 'undefined') return null;
  if (cachedBotanicalPetalPbr) return cachedBotanicalPetalPbr;

  const size = 256;
  const c = document.createElement('canvas');
  const hc = document.createElement('canvas');
  const rc = document.createElement('canvas');
  c.width = hc.width = rc.width = size;
  c.height = hc.height = rc.height = size;
  const ctx = c.getContext('2d')!;
  const hctx = hc.getContext('2d')!;
  const rctx = rc.getContext('2d')!;

  ctx.fillStyle = '#FDFBF7';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#8C8C8C';
  rctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 48; i++) {
    const x = (i / 48) * size;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.45)' : 'rgba(222,208,196,0.22)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 4, size * 0.35, x - 4, size * 0.70, x, size);
    ctx.stroke();

    hctx.strokeStyle = i % 2 === 0 ? 'rgba(218,218,218,0.55)' : 'rgba(54,54,54,0.42)';
    hctx.lineWidth = 2.2;
    ctx.beginPath();
    hctx.beginPath();
    hctx.moveTo(x, 0);
    hctx.bezierCurveTo(x + 4, size * 0.35, x - 4, size * 0.70, x, size);
    hctx.stroke();
  }

  cachedBotanicalPetalPbr = {
    map: finalizeColorTex(c, 1, 1, true),
    normalMap: buildNormalFromHeightCanvas(hc, 1.8, 1, 1, true),
    roughnessMap: finalizeLinearTex(rc, 1, 1, true)
  };
  return cachedBotanicalPetalPbr;
}

/**
 * 15. DENSE SUNLIT INNER CANOPY LEAF-BED PBR SET (512x512 Albedo + Normal + Roughness)
 */
export function getCanopyCoreFoliagePbr(): PbrTextureSet | null {
  if (typeof document === 'undefined') return null;
  if (cachedCanopyCorePbr) return cachedCanopyCorePbr;

  const size = 512;
  const c = document.createElement('canvas');
  const hc = document.createElement('canvas');
  const rc = document.createElement('canvas');
  c.width = hc.width = rc.width = size;
  c.height = hc.height = rc.height = size;
  const ctx = c.getContext('2d')!;
  const hctx = hc.getContext('2d')!;
  const rctx = rc.getContext('2d')!;

  ctx.fillStyle = '#8CC862';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#5C5C5C';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#A8A8A8';
  rctx.fillRect(0, 0, size, size);

  const rand = createRng(65521);
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 24 + rand() * 24;
    const wid = len * 0.48;
    const ang = rand() * Math.PI * 2;
    const layer = i > 280 ? 2 : i > 130 ? 1 : 0;
    const col = layer === 0 ? '#6EA84C' : layer === 1 ? '#A2DC6C' : '#DCF89E';
    const hCol = layer === 0 ? '#8E8E8E' : layer === 1 ? '#CECECE' : '#F4F4F4';

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox < -40 || x + ox > size + 40 || y + oy < -40 || y + oy > size + 40) continue;
        ctx.save();
        ctx.translate(x + ox, y + oy);
        ctx.rotate(ang);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(len * 0.5, -wid, len, 0);
        ctx.quadraticCurveTo(len * 0.5, wid, 0, 0);
        ctx.fill();
        ctx.restore();

        hctx.save();
        hctx.translate(x + ox, y + oy);
        hctx.rotate(ang);
        hctx.fillStyle = hCol;
        hctx.beginPath();
        hctx.moveTo(0, 0);
        hctx.quadraticCurveTo(len * 0.5, -wid, len, 0);
        hctx.quadraticCurveTo(len * 0.5, wid, 0, 0);
        hctx.fill();
        hctx.restore();
      }
    }
  }

  cachedCanopyCorePbr = {
    map: finalizeColorTex(c, 2.2, 2.2, true),
    normalMap: buildNormalFromHeightCanvas(hc, 2.3, 2.2, 2.2, true),
    roughnessMap: finalizeLinearTex(rc, 2.2, 2.2, true)
  };
  return cachedCanopyCorePbr;
}
