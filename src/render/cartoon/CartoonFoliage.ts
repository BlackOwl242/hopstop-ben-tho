import * as THREE from 'three';
import type { FoliageLobe } from './CartoonNature';

/**
 * Storybook foliage: a small solid core wrapped in leaf-cluster sprites that always face the camera.
 * The silhouette is made of painted scalloped leaves instead of polygon edges, while normals taken from the
 * crown volume keep the lighting soft and round. A full tree costs roughly 300 triangles.
 */

/** Atlas cells, in units of half the texture: [u, v] of the lower-left corner. */
const CELL_SOLID: [number, number] = [0, 0.5];
const CELL_LEAF: [number, number] = [0.5, 0.5];
const CELL_BLOSSOM: [number, number] = [0, 0];
const CELL_NEEDLE: [number, number] = [0.5, 0];

let atlas: THREE.CanvasTexture | null = null;

export function getFoliageAtlas(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (atlas) return atlas;
  const S = 1024;
  const H = S / 2;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  let seed = 771;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Solid cell (top-left): fills gaps between clusters, so it stays plain and slightly shaded.
  ctx.fillStyle = '#C9CDD2';
  ctx.fillRect(0, 0, H, H);
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(236, 238, 236, 0.5)' : 'rgba(176, 180, 196, 0.4)';
    ctx.beginPath();
    ctx.arc(rand() * H, rand() * H, 24 + rand() * 30, 0, Math.PI * 2);
    ctx.fill();
  }

  /** One scalloped cloud of leaves; circles = [x, y, r] inside a unit cell. */
  const cluster = (ox: number, oy: number, circles: Array<[number, number, number]>, decorate: () => void) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, H, H);
    ctx.clip();
    ctx.translate(ox, oy);
    ctx.fillStyle = '#B9B4C4';
    circles.forEach(([x, y, r]) => {
      ctx.beginPath();
      ctx.arc(x * H, y * H, r * H + 11, 0, Math.PI * 2);
      ctx.fill();
    });
    // Back-to-front so each lobe overlaps the one above it like a petal of leaves.
    circles.forEach(([x, y, r]) => {
      const g = ctx.createRadialGradient(x * H - r * H * 0.25, y * H - r * H * 0.45, r * H * 0.1, x * H, y * H, r * H * 1.05);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.62, '#F6F6F3');
      g.addColorStop(1, '#D9D8DE');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x * H, y * H, r * H, 0, Math.PI * 2);
      ctx.fill();
    });
    decorate();
    ctx.restore();
  };
  const ringOf = (n: number, rad: number, r: number, wob: number): Array<[number, number, number]> => {
    const list: Array<[number, number, number]> = [];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + ((i + 0.5) / n) * Math.PI * 2;
      list.push([0.5 + Math.cos(a) * rad, 0.5 + Math.sin(a) * rad, r * (1 + (rand() - 0.5) * wob)]);
    }
    return list.sort((p, q) => p[1] - q[1]);
  };
  const leafMarks = () => {
    ctx.fillStyle = 'rgba(158, 154, 176, 0.42)';    ([[0.36, 0.36, -0.7], [0.64, 0.5, 0.5], [0.42, 0.68, 0.2]] as const).forEach(([x, y, tilt]) => {
      ctx.save();
      ctx.translate(x * H, y * H);
      ctx.rotate(tilt);
      ctx.beginPath();
      ctx.moveTo(-26, 0);
      ctx.quadraticCurveTo(0, -19, 26, 0);
      ctx.quadraticCurveTo(0, 19, -26, 0);
      ctx.fill();
      ctx.restore();
    });
  };
  cluster(H, 0, [...ringOf(10, 0.29, 0.145, 0.22), [0.5, 0.48, 0.29]], leafMarks);

  // Blossom cell (bottom-left)
  cluster(0, H, [...ringOf(8, 0.27, 0.175, 0.2), [0.5, 0.48, 0.26]], () => {
    ([[0.34, 0.38, 46], [0.63, 0.44, 54], [0.45, 0.68, 44]] as const).forEach(([x, y, r]) => {
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
        ctx.fillStyle = '#C2BACA';
        ctx.beginPath();
        ctx.ellipse(x * H + Math.cos(a) * r * 0.55, y * H + Math.sin(a) * r * 0.55 + 2, r * 0.48, r * 0.4, a, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(x * H + Math.cos(a) * r * 0.52, y * H + Math.sin(a) * r * 0.52, r * 0.42, r * 0.34, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#D2BFC8';
      ctx.beginPath();
      ctx.arc(x * H, y * H, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
    });
  });

  // Needle cell (bottom-right): a drooping fan with rounded tips.
  ctx.save();
  ctx.translate(H, H);
  const tips: Array<[number, number, number]> = [];
  for (let i = 0; i < 7; i++) {
    const t = i / 6 - 0.5;
    tips.push([0.5 + t * 0.78, 0.72 - Math.abs(t) * 0.42, 0.095]);
  }
  const fan = (grow: number, fill: string | CanvasGradient) => {
    ctx.fillStyle = fill;
    tips.forEach(([x, y, r]) => {
      ctx.beginPath();
      ctx.moveTo(0.5 * H - 40, 0.16 * H);
      ctx.quadraticCurveTo((x - 0.04) * H, 0.34 * H, x * H - r * H - grow, y * H);
      ctx.arc(x * H, y * H, r * H + grow, Math.PI, 0, true);
      ctx.quadraticCurveTo((x + 0.04) * H, 0.34 * H, 0.5 * H + 40, 0.16 * H);
      ctx.closePath();
      ctx.fill();
    });
  };
  fan(11, '#ABA8B6');
  const fg = ctx.createLinearGradient(0, 0.14 * H, 0, 0.84 * H);
  fg.addColorStop(0, '#B4B6BE');
  fg.addColorStop(0.55, '#E4E6E2');
  fg.addColorStop(1, '#FFFFFF');
  fan(0, fg);
  ctx.strokeStyle = 'rgba(120, 120, 140, 0.4)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.5) / 6 - 0.5;
    ctx.beginPath();
    ctx.moveTo((0.5 + t * 0.3) * H, 0.4 * H);
    ctx.lineTo((0.5 + t * 0.78) * H, (0.7 - Math.abs(t) * 0.42) * H);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  atlas = tex;
  return tex;
}

/**
 * Alpha-to-coverage writes the leaf's edge alpha into the frame, and the page behind the canvas then shines
 * through as pale specks. This blend keeps the colour as drawn and holds the frame's alpha at 1.
 */
export function keepFrameOpaque(mat: THREE.Material): void {
  mat.blending = THREE.CustomBlending;
  mat.blendSrc = THREE.OneFactor;
  mat.blendDst = THREE.ZeroFactor;
  mat.blendSrcAlpha = THREE.OneFactor;
  mat.blendDstAlpha = THREE.OneFactor;
}

/** Vertex code that turns each quad towards the camera. Needs `aLeaf` = corner offset (x, y), 0 for the core. */
export const LEAF_BILLBOARD_DECL = 'attribute vec2 aLeaf;\n';
export const LEAF_BILLBOARD_PROJECT = /* glsl */ `
	vec4 mvPosition = vec4( transformed, 1.0 );
	float leafScale = 1.0;
	#ifdef USE_INSTANCING
		mvPosition = instanceMatrix * mvPosition;
		leafScale = length( instanceMatrix[ 1 ].xyz );
	#endif
	mvPosition = modelViewMatrix * mvPosition;
	mvPosition.xy += aLeaf * leafScale;
	// Lean out of the solid core so leaves are never half swallowed by it.
	mvPosition.z += length( aLeaf ) * 0.32 * leafScale;
	gl_Position = projectionMatrix * mvPosition;
`;

interface Palette {
  top: THREE.Color;
  mid: THREE.Color;
  bottom: THREE.Color;
}

class LeafBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private leaf: number[] = [];
  private seed = 4711;
  private tmp = new THREE.Color();

  constructor(private palette: Palette, private minY: number, private spanY: number) {}

  rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }

  tone(y: number, up: number, occlusion: number): THREE.Color {
    const h = (y - this.minY) / this.spanY;
    const t = Math.max(0, Math.min(1, h * 0.62 + (up * 0.5 + 0.5) * 0.44 - 0.03));
    const { top, mid, bottom } = this.palette;
    if (t < 0.5) this.tmp.copy(bottom).lerp(mid, t * 2);
    else this.tmp.copy(mid).lerp(top, (t - 0.5) * 2);
    return this.tmp.multiplyScalar(occlusion);
  }

  coreTriangle(p: THREE.Vector3[], n: THREE.Vector3[]): void {
    for (let k = 0; k < 3; k++) {
      this.pos.push(p[k].x, p[k].y, p[k].z);
      this.nor.push(n[k].x, n[k].y, n[k].z);
      this.uv.push(CELL_SOLID[0] + 0.05 + (p[k].x * 0.12 + 0.2) * 0.9 * 0.5, CELL_SOLID[1] + 0.05 + (p[k].y * 0.1 + 0.05) * 0.5);
      const c = this.tone(p[k].y, n[k].y, 0.8);
      this.col.push(c.r, c.g, c.b);
      this.leaf.push(0, 0);
    }
  }

  card(center: THREE.Vector3, normal: THREE.Vector3, size: number, cell: [number, number], roll: number, bright = 1): void {
    const c = this.tone(center.y, normal.y, bright).clone();
    const cs = Math.cos(roll);
    const sn = Math.sin(roll);
    const inset = 0.004;
    const corners: Array<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    for (const [x, y] of corners) {
      this.pos.push(center.x, center.y, center.z);
      this.nor.push(normal.x, normal.y, normal.z);
      this.uv.push(
        cell[0] + (x < 0 ? inset : 0.5 - inset),
        cell[1] + (y < 0 ? inset : 0.5 - inset)
      );
      this.col.push(c.r, c.g, c.b);
      this.leaf.push((x * cs - y * sn) * size * 0.5, (x * sn + y * cs) * size * 0.5);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(this.leaf, 2));
    return g;
  }
}

function makePalette(hexes: { top: string; mid: string; bottom: string }): Palette {
  return { top: new THREE.Color(hexes.top), mid: new THREE.Color(hexes.mid), bottom: new THREE.Color(hexes.bottom) };
}

/** Rounded crown (tree or hedge) from a few lobes. `density` = leaf clusters per unit of lobe surface. */
export function buildLeafyCrown(
  lobes: FoliageLobe[],
  hexes: { top: string; mid: string; bottom: string },
  opts: { density: number; leafSize: number; blossomShare: number; coreShrink?: number }
): THREE.BufferGeometry {
  let minY = Infinity;
  let maxY = -Infinity;
  const crown = new THREE.Vector3();
  let weight = 0;
  for (const l of lobes) {
    const sy = l.sy ?? 0.86;
    minY = Math.min(minY, l.y - l.r * sy);
    maxY = Math.max(maxY, l.y + l.r * sy);
    crown.addScaledVector(new THREE.Vector3(l.x, l.y, l.z), l.r);
    weight += l.r;
  }
  crown.multiplyScalar(1 / weight);
  crown.y -= (maxY - minY) * 0.12;
  const b = new LeafBuilder(makePalette(hexes), minY, Math.max(0.01, maxY - minY));
  const inside = (p: THREE.Vector3, skip: number, limit: number) =>
    lobes.some((l, i) => {
      if (i === skip) return false;
      return Math.hypot((p.x - l.x) / l.r, (p.y - l.y) / (l.r * (l.sy ?? 0.86)), (p.z - l.z) / l.r) < limit;
    });
  const shrink = opts.coreShrink ?? 0.86;

  lobes.forEach((l, li) => {
    const sy = l.sy ?? 0.86;
    const ico = new THREE.IcosahedronGeometry(1, 1);
    const ip = ico.attributes.position;
    for (let t = 0; t < ip.count; t += 3) {
      const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      const n = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      for (let k = 0; k < 3; k++) {
        n[k].set(ip.getX(t + k), ip.getY(t + k), ip.getZ(t + k)).normalize();
        p[k].set(l.x + n[k].x * l.r * shrink, l.y + n[k].y * l.r * sy * shrink, l.z + n[k].z * l.r * shrink);
      }
      if (n[0].y < -0.5 && n[1].y < -0.5 && n[2].y < -0.5) continue;
      if (p.every(v => inside(v, li, shrink * 0.94))) continue;
      b.coreTriangle(p, n);
    }
    ico.dispose();

    const count = Math.max(6, Math.round(opts.density * l.r * l.r * 12));
    for (let i = 0; i < count; i++) {
      const y = 1 - ((i + 0.5) / count) * 1.62; // skip the hidden underside
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const a = i * 2.39996 + li * 1.3;
      const dir = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      const p = new THREE.Vector3(l.x + dir.x * l.r * 0.93, l.y + dir.y * l.r * sy * 0.93, l.z + dir.z * l.r * 0.93);
      if (inside(p, li, 0.86)) continue;
      const n = p.clone().sub(crown).normalize().lerp(dir, 0.45).normalize();
      const blossom = b.rand() < opts.blossomShare;
      b.card(p, n, opts.leafSize * (0.86 + b.rand() * 0.3), blossom ? CELL_BLOSSOM : CELL_LEAF, (b.rand() - 0.5) * 0.9, 0.94 + b.rand() * 0.12);
    }
  });
  return b.build();
}

/** Fir tree: tapering core plus overlapping rows of drooping boughs. */
export function buildLeafyPine(tipHex: string, innerHex: string): THREE.BufferGeometry {
  const tip = new THREE.Color(tipHex);
  const inner = new THREE.Color(innerHex);
  const b = new LeafBuilder(
    { top: tip.clone().lerp(new THREE.Color('#FFFFFF'), 0.12), mid: tip.clone().lerp(inner, 0.42), bottom: inner },
    0.5,
    2.9
  );
  const segs = 10;
  const rows: Array<[number, number]> = [[0.55, 0.8], [1.5, 0.52], [2.5, 0.22], [3.05, 0.01]];
  for (let r = 0; r < rows.length - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const v = (row: number, k: number) => {
        const a = (k / segs) * Math.PI * 2;
        return new THREE.Vector3(Math.cos(a) * rows[row][1], rows[row][0], Math.sin(a) * rows[row][1]);
      };
      const nn = (k: number) => {
        const a = (k / segs) * Math.PI * 2;
        return new THREE.Vector3(Math.cos(a), 0.4, Math.sin(a)).normalize();
      };
      b.coreTriangle([v(r, s), v(r + 1, s), v(r, s + 1)], [nn(s), nn(s), nn(s + 1)]);
      if (r < rows.length - 2) b.coreTriangle([v(r, s + 1), v(r + 1, s), v(r + 1, s + 1)], [nn(s + 1), nn(s), nn(s + 1)]);
    }
  }
  // [height, radius, boughs, size]
  const tiers: Array<[number, number, number, number]> = [
    [0.82, 0.78, 9, 0.98],
    [1.28, 0.64, 8, 0.88],
    [1.74, 0.48, 7, 0.78],
    [2.18, 0.34, 6, 0.66],
    [2.58, 0.2, 5, 0.54],
    [2.94, 0.05, 2, 0.46]
  ];
  tiers.forEach(([y, rad, count, size], ti) => {
    for (let i = 0; i < count; i++) {
      const a = ((i + (ti % 2) * 0.5) / count) * Math.PI * 2;
      const n = new THREE.Vector3(Math.cos(a), 0.62, Math.sin(a)).normalize();
      b.card(new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad), n, size, CELL_NEEDLE, Math.cos(a) * -0.28, 0.96 + b.rand() * 0.1);
    }
  });
  return b.build();
}

/** One camera-facing grass tuft: two triangles, always seen from its best side. */
export function buildGrassTuftCard(topHex: string, botHex: string): THREE.BufferGeometry {
  const top = new THREE.Color(topHex);
  const bot = new THREE.Color(botHex);
  const g = new THREE.BufferGeometry();
  const corners: Array<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(() => [0, 0.2, 0]), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(corners.flatMap(() => [0, 1, 0]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(corners.flatMap(([x, y]) => [x * 0.5 + 0.5, y * 0.5 + 0.5]), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(corners.flatMap(([, y]) => (y > 0 ? top : bot).toArray()), 3));
  g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(corners.flatMap(([x, y]) => [x * 0.3, y * 0.24]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

let tuftTexture: THREE.CanvasTexture | null = null;

/** Chunky painted grass tuft: a dozen fat blades with a dark edge, light tips and a couple of daisies. */
export function getGrassTuftTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (tuftTexture) return tuftTexture;
  const S = 256;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  let seed = 99;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const blades: Array<[number, number, number, number]> = [];
  for (let i = 0; i < 13; i++) {
    const t = i / 12 - 0.5;
    blades.push([S * (0.5 + t * 0.52), S * (0.5 + t * 0.92) + (rand() - 0.5) * 14, S * (0.4 + Math.abs(t) * 0.7 + rand() * 0.14), 15 + rand() * 6]);
  }
  blades.sort((a, b) => a[2] - b[2]);
  blades.forEach(([bx, tx, ty, w]) => {
    const shape = (grow: number) => {
      ctx.beginPath();
      ctx.moveTo(bx - w * 0.5 - grow, S);
      ctx.quadraticCurveTo(bx - w * 0.42 - grow, (S + ty) * 0.5, tx, ty - grow * 1.6);
      ctx.quadraticCurveTo(bx + w * 0.6 + grow, (S + ty) * 0.55, bx + w * 0.5 + grow, S);
      ctx.closePath();
    };
    ctx.fillStyle = '#4F9A4C';
    shape(3);
    ctx.fill();
    const g = ctx.createLinearGradient(0, S, 0, ty);
    g.addColorStop(0, '#5FB352');
    g.addColorStop(0.6, '#93D868');
    g.addColorStop(1, '#D3F48E');
    ctx.fillStyle = g;
    shape(0);
    ctx.fill();
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tuftTexture = tex;
  return tex;
}
