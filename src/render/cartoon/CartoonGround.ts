import * as THREE from 'three';

const PLAZA_W = 13.35;
const PLAZA_D = 12.35;

function seeded(seedInit: number): () => number {
  let seed = seedInit;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function shade(hex: string, lightness: number, saturation = 0, hue = 0): string {
  const c = new THREE.Color(hex);
  c.offsetHSL(hue, saturation, lightness);
  return `#${c.getHexString()}`;
}

/** Darkens towards a soft mauve instead of along HSL: near-white creams would otherwise turn acid yellow. */
function stoneShade(hex: string, dark: number): string {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color(dark >= 0 ? '#7A5566' : '#FFFFFF'), Math.abs(dark));
  return `#${c.getHexString()}`;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const plazaCache = new Map<string, THREE.CanvasTexture>();

/**
 * One unique painting for the whole courtyard (not a repeating tile): individually tinted rounded pavers,
 * a border course, painted occlusion along the kerb, moss in the joints and scattered petals.
 */
export function getCartoonPlazaTexture(
  plazaHex: string,
  accentHex: string,
  mossHex: string,
  petals: string[]
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const key = `${plazaHex}|${accentHex}|${mossHex}|${petals.join()}`;
  const hit = plazaCache.get(key);
  if (hit) return hit;

  const W = 1024;
  const H = Math.round((W * PLAZA_D) / PLAZA_W);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const rand = seeded(20261);
  // Slightly cool, slightly darker stone than the theme's near-white cream, so saturated cars pop.
  const stone = `#${new THREE.Color(plazaHex).lerp(new THREE.Color('#D3C6D6'), 0.4).getHexString()}`;
  const grout = stoneShade(stone, 0.4);
  ctx.fillStyle = grout;
  ctx.fillRect(0, 0, W, H);

  // 1. Pavers: staggered courses with varied widths, bevel light on the upper-left, soft shade lower-right.
  const paver = (x: number, y: number, w: number, h: number, base: string, r: number) => {
    const jl = rand() * 0.13;
    const face = stoneShade(base, jl);
    ctx.fillStyle = stoneShade(base, jl + 0.2);
    roundRect(ctx, x, y + 1.5, w, h - 0.5, r);
    ctx.fill();
    ctx.fillStyle = face;
    roundRect(ctx, x, y, w - 1.5, h - 3, r);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 250, 0.5)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 2.4, y + h - r - 4);
    ctx.lineTo(x + 2.4, y + r);
    ctx.quadraticCurveTo(x + 2.4, y + 2.2, x + r, y + 2.2);
    ctx.lineTo(x + w - r - 3, y + 2.2);
    ctx.stroke();
    if (rand() < 0.2) {
      ctx.strokeStyle = 'rgba(140, 104, 70, 0.2)';
      ctx.lineWidth = 1.6;
      const cx = x + w * (0.25 + rand() * 0.4);
      const cy = y + h * (0.3 + rand() * 0.3);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 5 + rand() * 6, cy + 4 + rand() * 4);
      ctx.lineTo(cx + 11 + rand() * 7, cy + 2 + rand() * 8);
      ctx.stroke();
    }
  };

  const edge = 40;
  const rows = 15;
  const rowH = (H - edge * 2) / rows;
  for (let r = 0; r < rows; r++) {
    const y = edge + r * rowH;
    let x = edge - (r % 2 ? 34 : 0);
    while (x < W - edge) {
      const w = 56 + rand() * 32;
      const x0 = Math.max(edge, x);
      const x1 = Math.min(W - edge, x + w);
      if (x1 - x0 > 12) paver(x0 + 1.5, y + 1.5, x1 - x0 - 3, rowH - 3, stone, 8);
      x += w;
    }
  }

  // 2. Border course: alternating accent stones frame the play field.
  const accentA = `#${new THREE.Color(accentHex).lerp(new THREE.Color(stone), 0.5).getHexString()}`;
  const accentB = stoneShade(stone, -0.3);
  const course = (n: number, place: (i: number) => [number, number, number, number]) => {
    for (let i = 0; i < n; i++) {
      const [x, y, w, h] = place(i);
      paver(x + 1.5, y + 1.5, w - 3, h - 3, i % 2 ? accentA : accentB, 7);
    }
  };
  const nx = 20;
  const ny = 18;
  const sx = W / nx;
  const sy = (H - edge * 2) / ny;
  course(nx, i => [i * sx, 0, sx, edge]);
  course(nx, i => [i * sx, H - edge, sx, edge]);
  course(ny, i => [0, edge + i * sy, edge, sy]);
  course(ny, i => [W - edge, edge + i * sy, edge, sy]);

  // 3. Large, soft tonal patches so the field is never one flat colour.
  for (let i = 0; i < 26; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 70 + rand() * 130;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tint = i % 3 === 0 ? '255, 250, 226' : i % 3 === 1 ? '196, 150, 118' : '190, 170, 206';
    g.addColorStop(0, `rgba(${tint}, ${i % 3 === 0 ? 0.24 : 0.13})`);
    g.addColorStop(1, `rgba(${tint}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // 4. Painted occlusion just inside the border.
  const occl = (x0: number, y0: number, x1: number, y1: number, fx: number, fy: number, fw: number, fh: number) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(116, 74, 84, 0.26)');
    g.addColorStop(1, 'rgba(116, 74, 84, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(fx, fy, fw, fh);
  };
  const od = 30;
  occl(0, edge, 0, edge + od, edge, edge, W - edge * 2, od);
  occl(edge, 0, edge + od, 0, edge, edge, od, H - edge * 2);
  occl(W - edge, 0, W - edge - od * 0.6, 0, W - edge - od * 0.6, edge, od * 0.6, H - edge * 2);
  occl(0, H - edge, 0, H - edge - od * 0.6, edge, H - edge - od * 0.6, W - edge * 2, od * 0.6);

  // 5. Moss and grass sprigs, thick near the edges and thinning towards the middle.
  const mossDark = shade(mossHex, -0.12, 0.05);
  const mossLight = shade(mossHex, 0.1, 0.05);
  for (let i = 0; i < 150; i++) {
    const side = Math.floor(rand() * 4);
    const inset = Math.pow(rand(), 2.6) * 150 + 4;
    const along = rand();
    const x = side === 0 ? inset : side === 1 ? W - inset : along * W;
    const y = side === 2 ? inset : side === 3 ? H - inset : along * H;
    const s = 3 + rand() * 6 * (1 - inset / 220);
    ctx.fillStyle = mossDark;
    ctx.beginPath();
    ctx.ellipse(x, y + 1.5, s * 1.5, s * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = mossHex;
    ctx.beginPath();
    ctx.ellipse(x, y, s * 1.35, s * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = mossLight;
    ctx.beginPath();
    ctx.ellipse(x - s * 0.3, y - s * 0.2, s * 0.6, s * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 6. Fallen petals, each with a tiny drop shadow.
  if (petals.length > 0) {
    for (let i = 0; i < 90; i++) {
      const x = rand() * W;
      const y = rand() * H;
      const a = rand() * Math.PI;
      const s = 2.6 + rand() * 2.6;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.fillStyle = 'rgba(96, 62, 60, 0.2)';
      ctx.beginPath();
      ctx.ellipse(0.8, 1.6, s * 1.4, s * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = petals[i % petals.length];
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 1.4, s * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  plazaCache.set(key, tex);
  return tex;
}

let roadTexture: THREE.CanvasTexture | null = null;

/** Tileable packed-earth road paint: broad brush patches, wheel-worn streaks and a few pebbles. */
export function getCartoonRoadTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (roadTexture) return roadTexture;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#F3EDE6';
  ctx.fillRect(0, 0, size, size);
  const rand = seeded(5150);
  const wrapped = (x: number, y: number, r: number, draw: (px: number, py: number) => void) => {
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = x + ox;
        const py = y + oy;
        if (px + r < 0 || px - r > size || py + r < 0 || py - r > size) continue;
        draw(px, py);
      }
    }
  };
  for (let i = 0; i < 34; i++) {
    const r = 34 + rand() * 60;
    const light = i % 2 === 0;
    const rx = 0.7 + rand() * 0.5;
    wrapped(rand() * size, rand() * size, r * 1.3, (px, py) => {
      ctx.fillStyle = light ? 'rgba(255, 255, 250, 0.26)' : 'rgba(202, 172, 160, 0.12)';
      ctx.beginPath();
      ctx.ellipse(px, py, r * rx, r * 0.72, 0.4, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  for (let i = 0; i < 26; i++) {
    const r = 1.4 + rand() * 1.8;
    const tone = rand();
    wrapped(rand() * size, rand() * size, r * 2, (px, py) => {
      ctx.fillStyle = 'rgba(150, 112, 92, 0.32)';
      ctx.beginPath();
      ctx.ellipse(px + 0.8, py + 1.5, r * 1.2, r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = tone > 0.5 ? 'rgba(255, 253, 246, 0.9)' : 'rgba(226, 206, 190, 0.9)';
      ctx.beginPath();
      ctx.ellipse(px, py, r * 1.15, r * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  // Road UVs are baked at 1.4 per world unit; one painting then spans about 4.5 units.
  tex.repeat.set(0.16, 0.16);
  tex.anisotropy = 4;
  roadTexture = tex;
  return tex;
}

let paverTexture: THREE.CanvasTexture | null = null;

/** Tileable warm street pavers with a drawn joint, the same hand as the courtyard but smaller stones. */
export function getCartoonPaverTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (paverTexture) return paverTexture;
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#D8C4B6';
  ctx.fillRect(0, 0, S, S);
  const rand = seeded(8088);
  const rows = 10;
  const rh = S / rows;
  for (let r = 0; r < rows; r++) {
    const cuts: number[] = [];
    let x = (r % 2) * 60 + rand() * 24;
    while (x < S - 50) {
      cuts.push(x);
      x += 118 + rand() * 62;
    }
    cuts.forEach((x0, i) => {
      const x1 = i < cuts.length - 1 ? cuts[i + 1] : cuts[0] + S;
      const tone = rand();
      const face = tone < 0.2 ? '#FFF7EC' : tone < 0.45 ? '#F1DFD2' : tone < 0.7 ? '#F8EADC' : '#EBD8CE';
      for (const ox of [0, -S]) {
        const w = x1 - x0 - 7;
        if (x0 + ox + w < 0) continue;
        ctx.fillStyle = 'rgba(170, 134, 124, 0.5)';
        roundRect(ctx, x0 + ox + 3.5, r * rh + 5, w, rh - 7, 17);
        ctx.fill();
        ctx.fillStyle = face;
        roundRect(ctx, x0 + ox + 3.5, r * rh + 2.5, w, rh - 9, 17);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x0 + ox + 20, r * rh + 8);
        ctx.lineTo(x0 + ox + w * 0.62, r * rh + 8);
        ctx.stroke();
        if (tone > 0.86) {
          ctx.fillStyle = 'rgba(150, 112, 100, 0.25)';
          ctx.beginPath();
          ctx.ellipse(x0 + ox + w * 0.6, r * rh + rh * 0.55, 9, 6, 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  // UVs carry 1.4 per world unit: one painting spans 4.4 units, a stone is about 0.6 x 0.44.
  tex.repeat.set(0.162, 0.162);
  tex.anisotropy = 4;
  paverTexture = tex;
  return tex;
}

let roofTexture: THREE.CanvasTexture | null = null;

/** Overlapping fish-scale roof tiles in light neutral tones, tinted by the roof's own colour. */
export function getCartoonRoofTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (roofTexture) return roofTexture;
  const S = 512;
  const cols = 4;
  const rows = 4;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#B7A7B4';
  ctx.fillRect(0, 0, S, S);
  const rand = seeded(616);
  const w = S / cols;
  const h = S / rows;
  const tones: number[] = [];
  for (let i = 0; i < cols * rows; i++) tones.push(rand());
  // Lower courses are painted first so each row overlaps the one below it.
  for (let r = rows; r >= -1; r--) {
    for (let k = -1; k <= cols; k++) {
      const row = ((r % rows) + rows) % rows;
      const col = ((k % cols) + cols) % cols;
      const cx = (k + 0.5 + (row % 2) * 0.5) * w;
      const top = r * h - h * 0.45;
      const bottom = (r + 1) * h;
      const tile = (grow: number) => {
        ctx.beginPath();
        ctx.moveTo(cx - w * 0.5 - grow, top);
        ctx.lineTo(cx - w * 0.5 - grow, bottom - w * 0.42);
        ctx.bezierCurveTo(cx - w * 0.5 - grow, bottom + grow, cx + w * 0.5 + grow, bottom + grow, cx + w * 0.5 + grow, bottom - w * 0.42);
        ctx.lineTo(cx + w * 0.5 + grow, top);
        ctx.closePath();
      };
      ctx.fillStyle = '#9C8694';
      tile(3);
      ctx.fill();
      const t = tones[row * cols + col];
      const g = ctx.createLinearGradient(0, top + h * 0.4, 0, bottom);
      g.addColorStop(0, '#CDBFC8');
      g.addColorStop(0.45, t > 0.66 ? '#FFFFFF' : t > 0.33 ? '#F4ECEE' : '#E9DEE2');
      g.addColorStop(1, t > 0.5 ? '#FFFFFF' : '#F7F0F0');
      ctx.fillStyle = g;
      tile(-3);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / (cols * 0.3), 1 / (rows * 0.27));
  tex.anisotropy = 4;
  roofTexture = tex;
  return tex;
}

let edgeShadowTexture: THREE.CanvasTexture | null = null;

/** Soft occlusion halo that sits on the road around the raised courtyard, giving the kerb real thickness. */
export function buildPlazaEdgeShadow(): THREE.Mesh | null {
  if (typeof document === 'undefined') return null;
  if (!edgeShadowTexture) {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    for (let i = 0; i < 14; i++) {
      const inset = i * 1.1;
      ctx.fillStyle = 'rgba(34, 18, 30, 0.04)';
      roundRect(ctx, inset, inset, size - inset * 2, size - inset * 2, 14);
      ctx.fill();
    }
    edgeShadowTexture = new THREE.CanvasTexture(c);
    edgeShadowTexture.colorSpace = THREE.SRGBColorSpace;
  }
  // A frame, not a full quad: the hidden centre would only cost fill rate.
  const outerW = PLAZA_W + 1.5;
  const outerD = PLAZA_D + 1.5;
  const innerW = PLAZA_W + 0.1;
  const innerD = PLAZA_D + 0.1;
  const strips: Array<[number, number, number, number]> = [
    [-outerW / 2, -outerD / 2, outerW / 2, -innerD / 2],
    [-outerW / 2, innerD / 2, outerW / 2, outerD / 2],
    [-outerW / 2, -innerD / 2, -innerW / 2, innerD / 2],
    [innerW / 2, -innerD / 2, outerW / 2, innerD / 2]
  ];
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  strips.forEach(([x0, z0, x1, z1], i) => {
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
      pos.push(x, 0, z);
      uv.push(x / outerW + 0.5, 0.5 - z / outerD);
    }
    const b = i * 4;
    idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({
    map: edgeShadowTexture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3
  });
  mat.userData.disposeOnRebuild = true;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0.0765, 2.15);
  mesh.renderOrder = 1;
  return mesh;
}

/**
 * Stylised toon water: two flat depth bands, a drifting white cell network, blinking sparkles and a crisp
 * lapping foam edge. One Voronoi lookup replaces the ~18 noise lookups of the previous shader.
 */
export const CARTOON_WATER_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uRtxMode;
  uniform float uFlowSpeed;
  uniform float uRainRipples;
  uniform float uFreeze;
  uniform vec3 uDeepCol;
  uniform vec3 uShallowCol;
  uniform vec3 uFoamCol;
  varying vec2 vStripUv;
  varying vec3 vWPos;

  vec2 hash22(vec2 p) {
    vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    a += dot(a, a.yzx + 33.33);
    return fract((a.xx + a.yz) * a.zy);
  }

  float rainSplashRipples(vec2 uv, float t) {
    vec2 cell = floor(uv);
    vec2 f = fract(uv) - 0.5;
    vec2 h = hash22(cell);
    float phase = fract(t * (0.9 + h.x * 0.6) + h.y * 6.28);
    float dist = length(f - (h - 0.5) * 0.35);
    return smoothstep(0.06, 0.0, abs(dist - phase * 0.46)) * (1.0 - phase);
  }

  float wNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash22(i).x, hash22(i + vec2(1.0, 0.0)).x, f.x),
               mix(hash22(i + vec2(0.0, 1.0)).x, hash22(i + vec2(1.0, 1.0)).x, f.x), f.y);
  }
  float waves(vec2 p, float t) {
    // Each octave runs in its own direction so no lattice shows
    float h = wNoise(p * vec2(1.6, 2.4) + vec2(-t * 0.9, t * 0.12)) * 0.40;
    p = mat2(0.80, 0.60, -0.60, 0.80) * p;
    h += wNoise(p * vec2(4.2, 6.0) + vec2(-t * 1.3, -t * 0.4)) * 0.24;
    p = mat2(0.60, -0.80, 0.80, 0.60) * p;
    h += wNoise(p * 11.0 + vec2(-t * 1.7, t * 0.9)) * 0.13;
    p = mat2(0.80, 0.60, -0.60, 0.80) * p;
    h += wNoise(p * 23.0 + vec2(-t * 2.4, -t * 1.1)) * 0.06;
    return h;
  }
  vec3 skyAt(vec3 d) {
    float up = max(d.y, 0.0);
    vec3 sky = mix(vec3(0.80, 0.87, 0.95), vec3(0.17, 0.36, 0.76), pow(up, 0.55));
    // Bank trees stand in the lower part of the reflection
    float line = 0.34 + 0.16 * wNoise(vec2(d.x * 5.0 + vWPos.x * 0.35, 3.0)) + 0.06 * wNoise(vec2(d.x * 22.0 + vWPos.x * 1.7, 9.0));
    return mix(sky, vec3(0.05, 0.085, 0.035), smoothstep(line + 0.22, line - 0.18, d.y) * 0.85);
  }

  /** Realistic water: rippled surface, Fresnel reflection, depth absorption and sun glitter. */
  vec4 realWater() {
    float t = uTime * uFlowSpeed * 0.55;
    vec2 p = vWPos.xz;
    float e = 0.02;
    float h = waves(p, t);
    vec2 g = vec2(waves(p + vec2(e, 0.0), t) - h, waves(p + vec2(0.0, e), t) - h) / e;
    float calm = mix(1.0, 0.12, uFreeze);
    vec3 n = normalize(vec3(-g.x * 0.13 * calm, 1.0, -g.y * 0.13 * calm));
    vec3 v = normalize(cameraPosition - vWPos);
    float fres = 0.02 + 0.98 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
    vec3 r = reflect(-v, n);
    float across = clamp(abs(vStripUv.x) + (wNoise(p * 2.3) - 0.5) * 0.10, 0.0, 1.0);
    float depth = 1.0 - across * across;
    vec3 tint = mix(vec3(0.028, 0.095, 0.085), uDeepCol * 0.30, 0.30);
    vec3 body = mix(vec3(0.16, 0.18, 0.11), tint, smoothstep(0.0, 0.6, depth));
    vec3 col = mix(body, skyAt(r), clamp(fres * 1.5 + 0.10, 0.0, 1.0));
    vec3 sun = normalize(vec3(15.0, 22.0, 14.0));
    float spec = max(dot(r, sun), 0.0);
    col += vec3(1.0, 0.92, 0.78) * (pow(spec, 420.0) * 14.0 + pow(spec, 40.0) * 0.25) * (1.0 - uRainRipples * 0.8);
    if (uRainRipples > 0.1) col += vec3(0.35) * rainSplashRipples(p * 1.45, uTime * 1.55) * uRainRipples;
    col = mix(col, vec3(0.72, 0.80, 0.86) * (0.75 + 0.3 * h), uFreeze * 0.8);
    float foam = smoothstep(0.86, 0.97, across + (wNoise(p * 9.0 - vec2(t * 2.0, 0.0)) - 0.5) * 0.16) * 0.4;
    col = mix(col, vec3(0.75, 0.77, 0.74), foam);
    float alpha = mix(0.35, 0.94, smoothstep(0.0, 0.5, depth));
    alpha = max(alpha, foam) * (1.0 - smoothstep(0.97, 1.0, abs(vStripUv.x)));
    return vec4(col * mix(1.0, 0.55, uRainRipples), alpha);
  }

  void main() {
    if (uRtxMode > 0.5) {
      gl_FragColor = realWater();
      #include <colorspace_fragment>
      return;
    }
    float t = uTime * uFlowSpeed;
    vec2 p = vWPos.xz;

    float wobble = sin(p.x * 1.9 + t * 0.9) * 0.022 + sin(p.x * 4.3 - t * 1.4) * 0.013;
    float cross01 = clamp(abs(vStripUv.x) + wobble, 0.0, 1.0);

    // Depth in soft-edged cel bands.
    vec3 shallow = uShallowCol * 1.04;
    vec3 deep = mix(uShallowCol, uDeepCol, 0.82);
    vec3 col = mix(shallow, deep, 0.5 * (1.0 - smoothstep(0.70, 0.75, cross01)));
    col = mix(col, deep, 0.62 * (1.0 - smoothstep(0.36, 0.42, cross01 + sin(p.x * 0.8 + t * 0.3) * 0.06)));

    // Drifting cell network.
    vec2 q = p * vec2(0.92, 1.25) + vec2(-t * 0.42, 0.0);
    q += vec2(sin(q.y * 1.3 + t * 0.5), cos(q.x * 1.1 - t * 0.4)) * 0.22;
    vec2 cell = floor(q);
    vec2 f = fract(q);
    float f1 = 8.0;
    float f2 = 8.0;
    vec2 best = vec2(0.0);
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 h = hash22(cell + g);
        vec2 r = g + 0.5 + 0.36 * sin(t * 0.7 + 6.2831 * h) - f;
        float d = dot(r, r);
        if (d < f1) { f2 = f1; f1 = d; best = h; }
        else if (d < f2) { f2 = d; }
      }
    }
    float edgeDist = sqrt(f2) - sqrt(f1);
    float patchMask = smoothstep(-0.25, 0.45, sin(p.x * 0.55 - t * 0.22) * cos(p.y * 0.9 + p.x * 0.21));
    float net = (1.0 - smoothstep(0.035, 0.085, edgeDist)) * patchMask;
    col = mix(col, min(shallow * 1.28 + 0.10, vec3(1.0)), net * mix(0.62, 0.85, uFreeze));
    // Shaded side of each cell suggests gentle swells.
    col *= 1.0 - 0.07 * smoothstep(0.25, 0.7, sqrt(f1));

    // Star-shaped glints that blink on and off.
    float blink = smoothstep(0.82, 1.0, sin(uTime * (1.4 + best.x * 1.6) + best.y * 6.2831));
    float glint = smoothstep(0.085, 0.02, sqrt(f1)) * blink * step(0.45, best.x);
    col += vec3(1.0, 0.98, 0.90) * glint * mix(0.75, 1.5, uRtxMode) * (1.0 - uFreeze);

    if (uRainRipples > 0.1) {
      col = mix(col, vec3(0.96, 0.99, 1.0), rainSplashRipples(p * 1.45, uTime * 1.55) * 0.75 * uRainRipples);
    }
    col = mix(col, vec3(0.90, 0.96, 1.0), uFreeze * 0.42);

    // Lapping foam: a solid shoreline band plus one thin echo line that breathes in and out.
    float lap = 0.875 + sin(t * 0.8 + p.x * 0.6) * 0.018;
    float foam = smoothstep(lap, lap + 0.022, cross01);
    float echoAt = 0.79 + sin(t * 0.8 + p.x * 0.6 - 0.9) * 0.03;
    float echo = smoothstep(0.016, 0.006, abs(cross01 - echoAt)) * step(0.2, sin(p.x * 2.3 + sin(p.x * 0.9) * 2.0) + 0.7);
    col = mix(col, uFoamCol, max(foam * 0.92, echo * 0.6));

    // Unlit shader: follow the overcast light of rainy levels by hand.
    col *= mix(vec3(1.0), vec3(0.66, 0.72, 0.80), clamp(uRainRipples, 0.0, 1.0));

    float alpha = mix(0.90, 0.97, foam) * (1.0 - smoothstep(0.985, 1.0, cross01));
    if (alpha < 0.02) discard;
    gl_FragColor = vec4(col, alpha);
    #ifdef TONE_MAPPING
      // Keep the water in the same grade as the toon materials around it.
      gl_FragColor.rgb = clamp(mix(vec3(dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722))), gl_FragColor.rgb, 1.12), 0.0, 1.0);
    #endif
    #include <colorspace_fragment>
  }
`;
