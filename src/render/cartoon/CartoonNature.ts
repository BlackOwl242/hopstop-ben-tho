import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** One rounded foliage puff: centre, radius and vertical squash. */
export interface FoliageLobe {
  x: number;
  y: number;
  z: number;
  r: number;
  sy?: number;
}

interface FoliagePalette {
  top: string;
  mid: string;
  bottom: string;
}

let leafTexture: THREE.CanvasTexture | null = null;

/** Tileable hand-painted leaf clusters: overlapping rounded leaves, each with a lit rim and soft underside. */
export function getCartoonLeafTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (leafTexture) return leafTexture;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#E2E4DE';
  ctx.fillRect(0, 0, size, size);

  let seed = 90210;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const rows = 9;
  const cols = 8;
  const cw = size / cols;
  const ch = size / rows;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const x = (k + (r % 2) * 0.5 + (rand() - 0.5) * 0.35) * cw;
      const y = (r + 0.5 + (rand() - 0.5) * 0.3) * ch;
      const rx = cw * (0.5 + rand() * 0.16);
      const ry = ch * (0.52 + rand() * 0.16);
      const tilt = (rand() - 0.5) * 0.7;
      const bright = 0.55 + rand() * 0.4;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const px = x + ox;
          const py = y + oy;
          if (px < -cw * 2 || px > size + cw * 2 || py < -ch * 2 || py > size + ch * 2) continue;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(tilt);
          ctx.fillStyle = 'rgba(122, 132, 140, 0.32)';
          ctx.beginPath();
          ctx.ellipse(0, ry * 0.24, rx * 1.04, ry * 1.04, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(250, 255, 242, ${bright * 0.62})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(255, 255, 250, ${bright * 0.5})`;
          ctx.beginPath();
          ctx.ellipse(-rx * 0.12, -ry * 0.3, rx * 0.56, ry * 0.36, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 2;
  leafTexture = tex;
  return tex;
}

/**
 * Builds a rounded cartoon crown out of overlapping puffs. Triangles buried inside a neighbouring puff are
 * dropped, normals blend each puff with the whole crown (soft clumps, one readable volume) and creases
 * between puffs get painted occlusion.
 */
export function buildPuffFoliage(
  lobes: FoliageLobe[],
  palette: FoliagePalette,
  detail = 2,
  crownBlend = 0.34
): THREE.BufferGeometry {
  let minY = Infinity;
  let maxY = -Infinity;
  const crown = new THREE.Vector3();
  let weight = 0;
  for (const l of lobes) {
    const sy = l.sy ?? 0.86;
    minY = Math.min(minY, l.y - l.r * sy);
    maxY = Math.max(maxY, l.y + l.r * sy);
    crown.x += l.x * l.r;
    crown.y += l.y * l.r;
    crown.z += l.z * l.r;
    weight += l.r;
  }
  crown.multiplyScalar(1 / weight);
  crown.y -= (maxY - minY) * 0.16;
  const spanY = Math.max(0.01, maxY - minY);

  const top = new THREE.Color(palette.top);
  const mid = new THREE.Color(palette.mid);
  const bottom = new THREE.Color(palette.bottom);
  const col = new THREE.Color();
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const dir = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const tri = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const triDir = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

  /** < 1 means the point lies inside that puff. */
  const depthIn = (p: THREE.Vector3, l: FoliageLobe) => {
    const sy = l.sy ?? 0.86;
    return Math.hypot((p.x - l.x) / l.r, (p.y - l.y) / (l.r * sy), (p.z - l.z) / l.r);
  };

  lobes.forEach((l, li) => {
    const sy = l.sy ?? 0.86;
    const base = new THREE.IcosahedronGeometry(1, detail);
    const bp = base.attributes.position;
    for (let t = 0; t < bp.count; t += 3) {
      for (let k = 0; k < 3; k++) {
        dir.set(bp.getX(t + k), bp.getY(t + k), bp.getZ(t + k)).normalize();
        triDir[k].copy(dir);
        const lump =
          1 + 0.055 * Math.sin(dir.x * 5.2 + li * 2.1) * Math.cos(dir.z * 4.8 - li) + 0.03 * Math.sin(dir.y * 8 + li);
        tri[k].set(l.x + dir.x * l.r * lump, l.y + dir.y * l.r * sy * lump, l.z + dir.z * l.r * lump);
      }
      const buried = lobes.some(
        (o, oi) => oi !== li && depthIn(tri[0], o) < 0.93 && depthIn(tri[1], o) < 0.93 && depthIn(tri[2], o) < 0.93
      );
      if (buried) continue;
      // The camera always looks down at the world, so the underside of a puff is never on screen.
      if (triDir[0].y < -0.42 && triDir[1].y < -0.42 && triDir[2].y < -0.42) continue;

      const u0 = Math.atan2(triDir[0].z, triDir[0].x) / (Math.PI * 2);
      for (let k = 0; k < 3; k++) {
        const p = tri[k];
        const d = triDir[k];
        nrm.set(p.x - crown.x, p.y - crown.y, p.z - crown.z).normalize();
        nrm.lerp(d, 1 - crownBlend).normalize();

        const h = (p.y - minY) / spanY;
        const facing = d.y * 0.5 + 0.5;
        const light = Math.max(0, Math.min(1, h * 0.52 + facing * 0.56 - 0.04));
        if (light < 0.5) col.copy(bottom).lerp(mid, light * 2);
        else col.copy(mid).lerp(top, (light - 0.5) * 2);
        let nearest = 9;
        for (let oi = 0; oi < lobes.length; oi++) {
          if (oi !== li) nearest = Math.min(nearest, depthIn(p, lobes[oi]));
        }
        const crease = Math.max(0, Math.min(1, (nearest - 0.94) / 0.3));
        col.multiplyScalar(0.7 + 0.3 * crease);

        let u = Math.atan2(d.z, d.x) / (Math.PI * 2);
        if (u - u0 > 0.5) u -= 1;
        else if (u - u0 < -0.5) u += 1;
        positions.push(p.x, p.y, p.z);
        normals.push(nrm.x, nrm.y, nrm.z);
        colors.push(col.r, col.g, col.b);
        uvs.push(u * 4 * Math.max(0.6, l.r * 1.7) + li * 0.37, (Math.asin(d.y) / Math.PI) * 3 * Math.max(0.6, l.r * 1.7));
      }
    }
    base.dispose();
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

/** Broadleaf crown: a big centre puff ringed by smaller ones, sized to sit on the existing trunk. */
export function buildCartoonTreeCrown(isWinter: boolean): THREE.BufferGeometry {
  return buildPuffFoliage(
    [
      { x: 0, y: 1.74, z: 0, r: 0.78, sy: 0.88 },
      { x: 0.62, y: 1.42, z: 0.2, r: 0.52 },
      { x: -0.58, y: 1.46, z: 0.28, r: 0.5 },
      { x: 0.12, y: 1.4, z: 0.66, r: 0.5 },
      { x: -0.3, y: 1.42, z: -0.6, r: 0.5 },
      { x: 0.44, y: 1.52, z: -0.5, r: 0.44 },
      { x: 0.1, y: 2.24, z: 0.08, r: 0.46 }
    ],
    isWinter
      ? { top: '#FFFFFF', mid: '#EAF4FC', bottom: '#93B4D4' }
      : { top: '#FFFFF6', mid: '#F1F0EA', bottom: '#A79FBC' }
  );
}

/** Four stacked, scalloped skirts. Light needle tips against a dark inner fold read well from above. */
export function buildCartoonPineCrown(tipHex: string, innerHex: string): THREE.BufferGeometry {
  const tip = new THREE.Color(tipHex);
  const inner = new THREE.Color(innerHex);
  const deep = inner.clone().multiplyScalar(0.72);
  const col = new THREE.Color();
  const parts: THREE.BufferGeometry[] = [];
  const tiers: Array<[number, number, number]> = [
    // [base height, radius, tier height]
    [0.72, 0.98, 1.02],
    [1.3, 0.8, 0.94],
    [1.84, 0.6, 0.84],
    [2.34, 0.4, 0.82]
  ];
  const segs = 14;
  // [radius factor, height factor, colour: 0 = deep fold, 1 = tip]
  const profile: Array<[number, number, number]> = [
    [0.9, -0.05, 0.35],
    [1.0, 0.02, 1.0],
    [0.58, 0.36, 0.62],
    [0.05, 1.0, 0.1]
  ];
  tiers.forEach(([y0, radius, height], ti) => {
    const pos: number[] = [];
    const nor: number[] = [];
    const cols: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    profile.forEach(([rf, hf, tone], ri) => {
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2 + ti * 0.42;
        const scallop = ri <= 1 ? 1 + 0.11 * Math.cos(((s % segs) / segs) * Math.PI * 2 * 7) : 1;
        const rad = radius * rf * scallop;
        const droop = ri <= 1 ? -0.07 * (scallop - 1) * 6 * height * 0.4 : 0;
        pos.push(Math.cos(a) * rad, y0 + height * hf + droop, Math.sin(a) * rad);
        const ny = ri === 0 ? -0.35 : 0.62;
        const len = Math.hypot(1, ny);
        nor.push(Math.cos(a) / len, ny / len, Math.sin(a) / len);
        if (tone > 0.5) col.copy(inner).lerp(tip, (tone - 0.5) * 2);
        else col.copy(deep).lerp(inner, tone * 2);
        if (ri === 3 && ti === tiers.length - 1) col.copy(tip);
        cols.push(col.r, col.g, col.b);
        uv.push((s / segs) * 4 * radius, hf * 1.4 + ti * 0.3);
      }
    });
    for (let r = 0; r < profile.length - 1; r++) {
      for (let s = 0; s < segs; s++) {
        const a = r * (segs + 1) + s;
        const b = a + segs + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.setIndex(idx);
    parts.push(g);
  });
  return mergeGeometries(parts, false);
}

/** Low round hedge with a handful of blossoms resting on top. */
export function buildCartoonBush(
  palette: FoliagePalette,
  blossomHexes: string[]
): THREE.BufferGeometry {
  const lobes: FoliageLobe[] = [
    { x: 0, y: 0.3, z: 0, r: 0.38, sy: 0.92 },
    { x: 0.33, y: 0.2, z: 0.1, r: 0.27 },
    { x: -0.32, y: 0.21, z: 0.08, r: 0.28 },
    { x: 0.04, y: 0.18, z: 0.33, r: 0.25 },
    { x: -0.06, y: 0.2, z: -0.31, r: 0.26 }
  ];
  const parts = [buildPuffFoliage(lobes, palette, 1, 0.4)];
  const spots: Array<[number, number, number, number]> = [
    [0.12, 0.64, 0.14, 0.062],
    [-0.2, 0.57, 0.18, 0.054],
    [0.38, 0.42, 0.18, 0.056],
    [-0.42, 0.42, 0.14, 0.05],
    [0.02, 0.4, 0.5, 0.054],
    [-0.08, 0.55, -0.24, 0.05]
  ];
  spots.forEach(([x, y, z, r], i) => {
    const g = new THREE.OctahedronGeometry(r, 0).toNonIndexed();
    g.scale(1, 0.62, 1);
    g.rotateY(i * 0.8);
    g.translate(x, y, z);
    const n = g.attributes.position.count;
    const c = new THREE.Color(blossomHexes[i % blossomHexes.length]);
    const cols = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      c.toArray(cols, k * 3);
      nor[k * 3 + 1] = 1;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    parts.push(g);
  });
  return mergeGeometries(parts, false);
}

/** Lifts muddy or near-black foliage tints into the clean, saturated range the cartoon ramp expects. */
export function toCartoonFoliageTint(src: THREE.Color): THREE.Color {
  const hsl = { h: 0, s: 0, l: 0 };
  src.getHSL(hsl, THREE.SRGBColorSpace);
  // Whites (snow, white blossom) stay white; every other hue keeps enough chroma to survive shading.
  const isSnow = hsl.l > 0.9 && hsl.h > 0.5 && hsl.h < 0.67;
  if (hsl.s < 0.08 || hsl.l > 0.97 || isSnow) return src.clone();
  // Greens turn acid well before pinks do, so they get a gentler ceiling.
  const isGreen = hsl.h > 0.18 && hsl.h < 0.45;
  const s = Math.max(0.45, Math.min(isGreen ? 0.62 : 0.88, hsl.s));
  const l = Math.max(0.62, Math.min(isGreen ? 0.74 : 0.84, hsl.l));
  return new THREE.Color().setHSL(hsl.h, s, l, THREE.SRGBColorSpace);
}
