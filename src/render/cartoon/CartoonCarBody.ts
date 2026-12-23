import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { INK_HEX, buildOutlineShell } from './CartoonOutline';

/**
 * Plump toy-car bodies built as continuous lofts. A car is a stack of rounded-rectangle rings: the outer
 * skin bulges, rolls over the shoulder, runs across bonnet and boot, then folds down into the cabin.
 * One smooth surface replaces the old pile of chamfered boxes.
 */

/** What a car part is made of, stored as `uv.x = 100 + id`. Only the realistic mode reads it. */
export const CAR_PART = { paint: 1, chrome: 2, glass: 3, rubber: 4, fabric: 5, leather: 6, lamp: 7 } as const;

/** Marks an already baked geometry as one kind of car part. */
export function tagCarPart(geo: THREE.BufferGeometry, part: number): THREE.BufferGeometry {
  const n = geo.attributes.position.count;
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) uv[i * 2] = 100 + part;
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

type Ring = Array<[number, number, number]>;

interface PlanShape {
  cx: number;
  halfL: number;
  halfW: number;
  rFront: number;
  rRear: number;
}

const CORNER_STEPS = 4;
const END_STEPS = 2;

/** Rounded rectangle in plan view, starting mid-nose and running towards +Z. Same point count for any size. */
function planRing(shape: PlanShape, sideSteps: number): Array<[number, number]> {
  const { cx, halfL, halfW } = shape;
  const rf = Math.min(shape.rFront, halfW * 0.96, halfL * 0.9);
  const rr = Math.min(shape.rRear, halfW * 0.96, halfL * 0.9);
  const pts: Array<[number, number]> = [];
  const corner = (px: number, pz: number, r: number, from: number) => {
    for (let i = 0; i < CORNER_STEPS; i++) {
      const a = from + (i / CORNER_STEPS) * Math.PI * 0.5;
      pts.push([px + Math.cos(a) * r, pz + Math.sin(a) * r]);
    }
  };
  const line = (x0: number, z0: number, x1: number, z1: number, steps: number) => {
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      pts.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
    }
  };
  const xf = cx + halfL;
  const xr = cx - halfL;
  line(xf, 0, xf, halfW - rf, END_STEPS / 2);
  corner(xf - rf, halfW - rf, rf, 0);
  line(xf - rf, halfW, xr + rr, halfW, sideSteps);
  corner(xr + rr, halfW - rr, rr, Math.PI * 0.5);
  line(xr, halfW - rr, xr, -(halfW - rr), END_STEPS);
  corner(xr + rr, -(halfW - rr), rr, Math.PI);
  line(xr + rr, -halfW, xf - rf, -halfW, sideSteps);
  corner(xf - rf, -(halfW - rf), rf, Math.PI * 1.5);
  line(xf, -(halfW - rf), xf, 0, END_STEPS / 2);
  return pts;
}

/** Colour for one quad corner: (x, y, z) of the vertex, x of the quad centre, ring and column index. */
type Paint = (x: number, y: number, z: number, quadX: number, ring: number, col: number) => THREE.Color;

/** Skins consecutive rings with smooth normals. Colours are per quad corner, so paint edges stay crisp. */
function loft(
  rings: Ring[],
  paint: Paint,
  closeTop = false,
  part: number | ((ring: number, col: number) => number) = CAR_PART.paint
): THREE.BufferGeometry {
  const n = rings[0].length;
  const all = rings.slice();
  if (closeTop) {
    const last = rings[rings.length - 1];
    let x = 0;
    let y = 0;
    let z = 0;
    last.forEach(p => {
      x += p[0] / n;
      y += p[1] / n;
      z += p[2] / n;
    });
    all.push(last.map(() => [x, y, z] as [number, number, number]));
  }
  const m = all.length;
  const normals: THREE.Vector3[] = Array.from({ length: m * n }, () => new THREE.Vector3());
  const at = (r: number, i: number) => all[r][(i + n) % n];
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const addFace = (a: number[], b: number[], c: number[], ids: number[]) => {
    v1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    v2.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    v1.cross(v2);
    ids.forEach(id => normals[id].add(v1));
  };
  for (let r = 0; r < m - 1; r++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = r * n + i;
      const b = r * n + j;
      const c = (r + 1) * n + i;
      const d = (r + 1) * n + j;
      addFace(at(r, i), at(r + 1, i), at(r, j), [a, c, b]);
      addFace(at(r, j), at(r + 1, i), at(r + 1, j), [b, c, d]);
    }
  }
  if (closeTop) {
    const apex = new THREE.Vector3();
    for (let i = 0; i < n; i++) apex.add(normals[(m - 1) * n + i]);
    for (let i = 0; i < n; i++) normals[(m - 1) * n + i].copy(apex);
  }
  normals.forEach(v => (v.lengthSq() > 1e-12 ? v.normalize() : v.set(0, 1, 0)));

  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const parts: number[] = [];
  const push = (r: number, i: number, quadX: number, qr: number, qi: number) => {
    parts.push(typeof part === 'number' ? part : part(qr, qi));
    const j = (i + n) % n;
    const p = all[r][j];
    const v = normals[r * n + j];
    pos.push(p[0], p[1], p[2]);
    nor.push(v.x, v.y, v.z);
    const c = paint(p[0], p[1], p[2], quadX, qr, qi);
    col.push(c.r, c.g, c.b);
  };
  for (let r = 0; r < m - 1; r++) {
    for (let i = 0; i < n; i++) {
      const quadX = (at(r, i)[0] + at(r, i + 1)[0]) * 0.5;
      push(r, i, quadX, r, i);
      push(r + 1, i, quadX, r, i);
      push(r, i + 1, quadX, r, i);
      if (closeTop && r === m - 2) continue;
      push(r, i + 1, quadX, r, i);
      push(r + 1, i, quadX, r, i);
      push(r + 1, i + 1, quadX, r, i);
    }
  }
  return finish(pos, nor, col, parts);
}

function finish(pos: number[], nor: number[], col: number[], part: number | number[]): THREE.BufferGeometry {
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let i = 0; i < uv.length / 2; i++) uv[i * 2] = 100 + (typeof part === 'number' ? part : part[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Round bar following a path, with tapered rounded ends (bumpers, rails). */
function tube(path: Ring, radius: number, top: THREE.Color, bottom: THREE.Color, radial = 7, part: number = CAR_PART.chrome): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const rows: Array<Array<{ p: THREE.Vector3; n: THREE.Vector3 }>> = [];
  const up = new THREE.Vector3(0, 1, 0);
  path.forEach((pt, i) => {
    const prev = path[Math.max(0, i - 1)];
    const next = path[Math.min(path.length - 1, i + 1)];
    const dir = new THREE.Vector3(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]).normalize();
    const side = new THREE.Vector3().crossVectors(dir, up).normalize();
    const lift = new THREE.Vector3().crossVectors(side, dir).normalize();
    const end = i === 0 || i === path.length - 1;
    const r = radius * (end ? 0.55 : 1);
    const row: Array<{ p: THREE.Vector3; n: THREE.Vector3 }> = [];
    for (let k = 0; k < radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      const n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(lift, Math.sin(a));
      row.push({ p: new THREE.Vector3(...pt).addScaledVector(n, r), n });
    }
    rows.push(row);
  });
  const c = new THREE.Color();
  const push = (v: { p: THREE.Vector3; n: THREE.Vector3 }) => {
    pos.push(v.p.x, v.p.y, v.p.z);
    nor.push(v.n.x, v.n.y, v.n.z);
    c.copy(bottom).lerp(top, v.n.y * 0.5 + 0.5);
    col.push(c.r, c.g, c.b);
  };
  for (let i = 0; i < rows.length - 1; i++) {
    for (let k = 0; k < radial; k++) {
      const a = rows[i][k];
      const b = rows[i][(k + 1) % radial];
      const d = rows[i + 1][k];
      const e = rows[i + 1][(k + 1) % radial];
      [a, d, b, b, d, e].forEach(push);
    }
  }
  return finish(pos, nor, col, part);
}

export function blob(
  rx: number, ry: number, rz: number,
  x: number, y: number, z: number,
  topHex: string, botHex: string,
  w = 10, h = 7,
  part: number = 0
): THREE.BufferGeometry {
  const s = new THREE.SphereGeometry(1, w, h).toNonIndexed();
  const p = s.attributes.position;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const top = new THREE.Color(topHex);
  const bot = new THREE.Color(botHex);
  const c = new THREE.Color();
  const n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const ux = p.getX(i);
    const uy = p.getY(i);
    const uz = p.getZ(i);
    pos.push(x + ux * rx, y + uy * ry, z + uz * rz);
    n.set(ux / rx, uy / ry, uz / rz).normalize();
    nor.push(n.x, n.y, n.z);
    c.copy(bot).lerp(top, uy * 0.5 + 0.5);
    col.push(c.r, c.g, c.b);
  }
  return finish(pos, nor, col, part);
}

export interface CartoonCarSpec {
  L: number;
  W: number;
  floorY: number;
  beltY: number;
  roofY: number;
  cabFrontX: number;
  cabRearX: number;
  cabW: number;
  /** Paint, light to dark. The rear pair differs only on two-colour cars. */
  paint: { top: string; mid: string; dark: string };
  rearPaint: { top: string; mid: string; dark: string };
  interiorTop: string;
  interiorBot: string;
  /** open = no greenhouse, wind = windscreen only, frame = open-roof cabin, cap = closed roof */
  cabin: 'wind' | 'frame' | 'cap';
  windowPillars: number;
  /** Long vehicles leave the bonnet to a special nose (train). */
  nose: 'bonnet' | 'none';
  /** Extra open storey above the cabin. */
  upperDeckH: number;
}

export interface CartoonCarParts {
  solid: THREE.BufferGeometry[];
  lamps: THREE.BufferGeometry[];
  shells: THREE.BufferGeometry[];
  /** Height of the bonnet surface at x, for badges. */
  bonnetY: number;
}

const CREAM_TOP = '#FFF9EC';
const CREAM_BOT = '#E9D3B2';

export function buildCartoonCar(spec: CartoonCarSpec): CartoonCarParts {
  const { L, W, floorY, beltY, roofY, cabFrontX, cabRearX, cabW } = spec;
  const solid: THREE.BufferGeometry[] = [];
  const lamps: THREE.BufferGeometry[] = [];
  const shells: THREE.BufferGeometry[] = [];

  const halfL = L * 0.5;
  const halfW = W * 0.5;
  const bodyH = beltY - floorY;
  const sideSteps = L > 3.3 ? 5 : 3;
  const rFront = W * 0.36;
  const rRear = W * 0.28;

  const mk = (hex: string) => new THREE.Color(hex);
  const front = { top: mk(spec.paint.top), mid: mk(spec.paint.mid), dark: mk(spec.paint.dark) };
  const rear = { top: mk(spec.rearPaint.top), mid: mk(spec.rearPaint.mid), dark: mk(spec.rearPaint.dark) };
  const creamTop = mk(CREAM_TOP);
  const creamBot = mk(CREAM_BOT);
  const tmp = new THREE.Color();
  const bodyPaint: Paint = (_x, y, _z, quadX) => {
    const p = quadX < 0 ? rear : front;
    const t = (y - floorY) / Math.max(0.01, bodyH);
    if (t < 0.4) return tmp.copy(p.dark).lerp(p.mid, Math.max(0, (t + 0.25) / 0.65));
    return tmp.copy(p.mid).lerp(p.top, Math.min(1, (t - 0.4) / 0.62));
  };

  // --- Lower body -------------------------------------------------------------------------------------
  const noseDrop = (x: number) => {
    const t = Math.max(0, Math.min(1, (x - cabFrontX) / Math.max(0.1, halfL - cabFrontX)));
    return t * t * 0.075;
  };
  const outer = (inset: number, y: number, dropWeight = 1): Ring =>
    planRing({ cx: 0, halfL: halfL - inset, halfW: halfW - inset, rFront: rFront - inset * 0.6, rRear: rRear - inset * 0.6 }, sideSteps).map(
      ([x, z]) => [x, y - noseDrop(x) * dropWeight, z]
    );
  const openFront = cabFrontX - 0.03;
  const openRear = cabRearX + 0.07;
  const openShape = (grow: number): PlanShape => ({
    cx: (openFront + openRear) * 0.5,
    halfL: (openFront - openRear) * 0.5 + grow,
    halfW: cabW * 0.5 - 0.035 + grow,
    rFront: 0.13 + grow,
    rRear: 0.13 + grow
  });
  const opening = (grow: number, y: number): Ring => planRing(openShape(grow), sideSteps).map(([x, z]) => [x, y, z]);

  const shoulder = outer(0.075, beltY + 0.012);
  const lipOuter = opening(0.05, beltY + 0.035);
  // Bonnet and boot swell between shoulder and cabin; the narrow side sills stay almost flat.
  const swell: Ring = shoulder.map((p, i) => {
    const q = lipOuter[i];
    const dist = Math.hypot(p[0] - q[0], p[2] - q[2]);
    const dome = 0.075 * Math.max(0, Math.min(1, (dist - 0.08) / 0.35));
    const x = p[0] * 0.5 + q[0] * 0.5;
    return [x, (p[1] + q[1]) * 0.5 + dome - noseDrop(x) * 0.2, p[2] * 0.5 + q[2] * 0.5];
  });
  const skinRings: Ring[] = [
    outer(0.11, floorY - 0.1, 0),
    outer(0.02, floorY + 0.02, 0),
    outer(0, floorY + bodyH * 0.42, 0.4),
    outer(0.018, beltY - bodyH * 0.2),
    shoulder,
    swell,
    lipOuter
  ];
  const skin = loft(skinRings, bodyPaint);
  solid.push(skin);
  // The contour only ever shows up to the shoulder, so the shell stops there.
  shells.push(buildOutlineShell(loft(skinRings.slice(0, 5), bodyPaint), 0.03));

  // Cream piping around the cabin edge, then the tinted tub.
  solid.push(
    loft([lipOuter, opening(0.03, beltY + 0.072), opening(0.0, beltY + 0.05)], (_x, y) =>
      tmp.copy(creamBot).lerp(creamTop, Math.min(1, (y - beltY - 0.02) / 0.04))
    , false, CAR_PART.chrome)
  );
  const tubTop = mk(spec.interiorTop);
  const tubBot = mk(spec.interiorBot);
  solid.push(
    loft([opening(0.0, beltY + 0.05), opening(-0.03, floorY + 0.045)], (_x, y) =>
      tmp.copy(tubBot).lerp(tubTop, Math.max(0, Math.min(1, (y - floorY) / bodyH)))
    , false, CAR_PART.fabric),
    // The floor is its own flat piece: sharing normals with the walls would smear light across it.
    loft([opening(-0.03, floorY + 0.045)], () => tmp.copy(tubBot).lerp(tubTop, 0.12), true, CAR_PART.fabric)
  );

  // --- Greenhouse -------------------------------------------------------------------------------------
  const glassLight = mk('#E3F8FF');
  const glassDeep = mk('#7CC9EA');
  const cabH = roofY - beltY;
  const cabShape = (t: number, grow: number): PlanShape => {
    const rake = 0.2 * t;
    const back = 0.07 * t;
    const x1 = cabFrontX + 0.05 - rake;
    const x0 = cabRearX + back;
    return {
      cx: (x0 + x1) * 0.5,
      halfL: (x1 - x0) * 0.5 + grow,
      halfW: cabW * 0.5 - 0.028 * t + grow,
      rFront: 0.2 + grow,
      rRear: 0.17 + grow
    };
  };
  const cab = (t: number, grow: number, dy = 0): Ring =>
    planRing(cabShape(t, grow), sideSteps).map(([x, z]) => [x, beltY + 0.03 + (cabH - 0.03) * t + dy, z]);

  const n = skinRings[0].length;
  const sideStart = END_STEPS / 2 + CORNER_STEPS;
  const isPillar = (col: number): boolean => {
    // Slim posts at the four corners plus evenly spaced ones along each side.
    const c = col % n;
    const mirrored = c >= n / 2 ? n - 1 - c : c;
    if (mirrored === sideStart - 2) return true;
    if (mirrored === sideStart + sideSteps + 1) return true;
    return false;
  };
  const cabPaint: Paint = (x, y, z, quadX, ring, col) => {
    if (ring === 1 && !isPillar(col)) {
      const t = Math.max(0, Math.min(1, (y - beltY) / cabH));
      return tmp.copy(glassDeep).lerp(glassLight, t * t);
    }
    return bodyPaint(x, floorY + bodyH * 0.9, z, quadX, ring, col);
  };

  if (spec.cabin === 'wind') {
    // Raked, wrap-around windscreen only.
    const base = cab(0, 0);
    const top = cab(1, 0);
    const keep = (i: number) => base[i][0] > cabFrontX - 0.2;
    const ids: number[] = [];
    for (let i = Math.floor(n / 2); i < n; i++) if (keep(i)) ids.push(i);
    for (let i = 0; i < Math.floor(n / 2); i++) if (keep(i)) ids.push(i);
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    for (let k = 0; k < ids.length - 1; k++) {
      const quad = [base[ids[k]], top[ids[k]], base[ids[k + 1]], top[ids[k + 1]]];
      e1.set(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1], quad[1][2] - quad[0][2]);
      e2.set(quad[2][0] - quad[0][0], quad[2][1] - quad[0][1], quad[2][2] - quad[0][2]);
      e1.cross(e2).normalize();
      const shine = k === 1 ? 1 : 0;
      for (const flip of [false, true]) {
        const order = flip ? [0, 2, 1, 2, 3, 1] : [0, 1, 2, 2, 1, 3];
        for (const o of order) {
          pos.push(quad[o][0] - (flip ? 0.012 : 0), quad[o][1], quad[o][2]);
          nor.push(flip ? -e1.x : e1.x, flip ? -e1.y : e1.y, flip ? -e1.z : e1.z);
          tmp.copy(glassDeep).lerp(glassLight, shine ? 1 : o % 2 === 1 ? 0.85 : 0.1);
          col.push(tmp.r, tmp.g, tmp.b);
        }
      }
    }
    solid.push(finish(pos, nor, col, CAR_PART.glass));
    const rail = tube(ids.map(i => top[i]), 0.034, creamTop, creamBot);
    solid.push(rail);
    shells.push(buildOutlineShell(rail, 0.02));
  } else {
    const glassTopT = 0.78;
    const wall = loft([cab(0, 0.012), cab(0.1, 0.004), cab(glassTopT, 0.004), cab(0.86, 0.02)], cabPaint, false, (ring, col) =>
      ring === 1 && !isPillar(col) ? CAR_PART.glass : CAR_PART.paint
    );
    solid.push(wall);
    const rimPaint: Paint = (x, _y, z, quadX, ring, col) =>
      ring >= 1 && ring <= 2
        ? tmp.copy(creamTop)
        : bodyPaint(x, floorY + bodyH * 0.92, z, quadX, ring, col);
    if (spec.cabin === 'cap') {
      const roof = loft(
        [cab(0.86, 0.02), cab(0.97, 0.026), cab(1.08, 0.0), cab(1.17, -0.07), cab(1.22, -0.17)],
        (x, _y, z, quadX, ring, col) => bodyPaint(x, floorY + bodyH * (0.8 + ring * 0.07), z, quadX, ring, col),
        true
      );
      solid.push(roof);
      shells.push(buildOutlineShell(roof, 0.026));
    } else {
      const rim = loft([cab(0.86, 0.02), cab(0.97, 0.026), cab(1.07, 0.0), cab(1.07, -0.055), cab(0.97, -0.085)], rimPaint, false, ring =>
        ring >= 1 && ring <= 2 ? CAR_PART.chrome : CAR_PART.paint
      );
      solid.push(rim);
      shells.push(buildOutlineShell(loft([cab(0.86, 0.02), cab(0.97, 0.026), cab(1.07, 0.0)], rimPaint), 0.026));
      // Inside of the same windows, visible through the open roof.
      solid.push(
        loft([cab(0.97, -0.085), cab(0.1, -0.05)], (x, y, z, quadX, ring, col) => {
          if (!isPillar(col)) {
            const t = Math.max(0, Math.min(1, (y - beltY) / cabH));
            return tmp.copy(glassDeep).lerp(glassLight, t);
          }
          return bodyPaint(x, floorY + bodyH * 0.5, z, quadX, ring, col);
        }, false, (_ring, col) => (isPillar(col) ? CAR_PART.paint : CAR_PART.glass))
      );
    }
    // Slim rounded window posts along the sides of longer cabins.
    const postPaint = spec.paint.mid;
    for (let p = 1; p <= spec.windowPillars; p++) {
      const step = (p / (spec.windowPillars + 1)) * sideSteps;
      const k = Math.floor(step);
      const f = step - k;
      [0, 1].forEach(sideIdx => {
        const base = sideIdx === 0 ? sideStart + k : n - (sideStart + k);
        const next = sideIdx === 0 ? base + 1 : base - 1;
        const lerpRow = (t: number): [number, number, number] => {
          const row = cab(t, 0.008);
          const a = row[(base + n) % n];
          const c = row[(next + n) % n];
          return [a[0] + (c[0] - a[0]) * f, a[1], a[2] + (c[2] - a[2]) * f];
        };
        solid.push(tube([lerpRow(0.02), lerpRow(0.45), lerpRow(0.88)], 0.032, mk(postPaint), mk(postPaint), 5, CAR_PART.paint));
      });
    }
    if (spec.upperDeckH > 0) {
      const h = spec.upperDeckH / cabH;
      const deck = loft(
        [cab(1.0, 0.03), cab(1.0 + h * 0.5, 0.045), cab(1.0 + h * 0.94, 0.03), cab(1.0 + h * 1.08, 0.0), cab(1.0 + h * 1.05, -0.06)],
        (x, _y, z, quadX, ring, col) =>
          ring >= 3 ? tmp.copy(creamTop) : bodyPaint(x, floorY + bodyH * (0.55 + ring * 0.2), z, quadX, ring, col),
        false,
        ring => (ring >= 3 ? CAR_PART.chrome : CAR_PART.paint)
      );
      solid.push(deck);
      shells.push(buildOutlineShell(loft([cab(1.0, 0.03), cab(1.0 + h * 0.5, 0.045), cab(1.0 + h * 1.08, 0.0)], rimPaint), 0.028));
      solid.push(
        loft([cab(1.0 + h * 1.05, -0.06), cab(1.12, -0.075), cab(1.1, -0.12)], (_x, y) =>
          tmp.copy(tubBot).lerp(tubTop, Math.max(0, Math.min(1, (y - roofY) / spec.upperDeckH)))
        , true, CAR_PART.fabric)
      );
    }
  }

  // --- Trim -------------------------------------------------------------------------------------------
  const plan = planRing({ cx: 0, halfL, halfW, rFront, rRear }, sideSteps);
  const bumper = (isFront: boolean) => {
    const ids: number[] = [];
    if (isFront) {
      for (let i = n - CORNER_STEPS - 1; i < n; i++) ids.push(i);
      for (let i = 0; i <= CORNER_STEPS; i++) ids.push(i);
    } else {
      const mid = END_STEPS / 2 + CORNER_STEPS + sideSteps;
      for (let i = mid + 1; i <= mid + CORNER_STEPS * 2 + END_STEPS - 1; i++) ids.push(i);
    }
    const y = floorY + 0.045;
    const path: Ring = ids.map(i => {
      const [x, z] = plan[i % n];
      return [x + (isFront ? 0.022 : -0.022), y, z * 1.01];
    });
    const bar = tube(path, 0.066, creamTop, creamBot, 5);
    solid.push(bar);
    shells.push(buildOutlineShell(bar, 0.02));
  };
  if (spec.nose === 'bonnet') bumper(true);
  bumper(false);

  const frontX = (z: number): number => {
    const over = Math.abs(z) - (halfW - rFront);
    return over <= 0 ? halfL : halfL - rFront + Math.sqrt(Math.max(0, rFront * rFront - over * over));
  };
  const rearX = (z: number): number => {
    const over = Math.abs(z) - (halfW - rRear);
    return -(over <= 0 ? halfL : halfL - rRear + Math.sqrt(Math.max(0, rRear * rRear - over * over)));
  };

  if (spec.nose === 'bonnet') {
    const ly = floorY + bodyH * 0.6;
    [-1, 1].forEach(side => {
      const lz = side * W * 0.33;
      const lx = frontX(lz);
      const bezel = blob(0.075, 0.115, 0.115, lx - 0.01, ly, lz, CREAM_TOP, CREAM_BOT, 9, 5, CAR_PART.chrome);
      solid.push(bezel);
      shells.push(buildOutlineShell(bezel, 0.018));
      lamps.push(blob(0.06, 0.082, 0.082, lx + 0.034, ly, lz, '#FFFBE0', '#FFD873', 9, 5, CAR_PART.lamp));
    });
    // Smiling grille
    const grille = blob(0.045, 0.082, W * 0.17, halfL - 0.012, floorY + bodyH * 0.44, 0, CREAM_TOP, CREAM_BOT, 10, 5, CAR_PART.chrome);
    solid.push(grille);
    solid.push(blob(0.045, 0.052, W * 0.135, halfL + 0.004, floorY + bodyH * 0.44, 0, '#7A5240', '#5A372A', 8, 4, CAR_PART.rubber));
  }
  [-1, 1].forEach(side => {
    const tz = side * W * 0.34;
    const ty = floorY + bodyH * 0.58;
    lamps.push(blob(0.045, 0.07, 0.058, rearX(tz) - 0.002, ty, tz, '#FF8A9E', '#E8415F', 7, 4, CAR_PART.lamp));
    // Rosy cheek-like door handle and mirror
    if (spec.nose === 'bonnet' && spec.upperDeckH === 0) {
      const mirror = blob(0.07, 0.062, 0.05, cabFrontX + 0.02, beltY + 0.11, side * (cabW * 0.5 + 0.085), spec.paint.top, spec.paint.mid, 7, 5, CAR_PART.paint);
      solid.push(mirror);
      shells.push(buildOutlineShell(blob(0.07, 0.062, 0.05, cabFrontX + 0.02, beltY + 0.11, side * (cabW * 0.5 + 0.085), INK_HEX, INK_HEX, 6, 4), 0.022));
    }
    const doorX = (cabFrontX + cabRearX) * 0.5 + 0.12;
    solid.push(blob(0.06, 0.018, 0.016, doorX - 0.1, beltY - bodyH * 0.24, side * (halfW - 0.004), CREAM_TOP, CREAM_BOT, 5, 3, CAR_PART.chrome));
    solid.push(blob(0.008, bodyH * 0.36, 0.012, doorX, floorY + bodyH * 0.5, side * (halfW - 0.008), '#5A372A', '#5A372A', 4, 5, CAR_PART.rubber));
  });

  return { solid, lamps, shells, bonnetY: beltY + 0.085 };
}

/** Fat rounded tyre with a cream dish hub facing +Z (turn it round for the other side of the axle). */
export function buildCartoonWheel(radius: number, width: number, accentHex: string): THREE.BufferGeometry {
  const segs = 14;
  const half = width * 0.5;
  const make = (profile: Array<[number, number, string]>, part: number): THREE.BufferGeometry => {
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const c0 = new THREE.Color();
    const pn: Array<[number, number]> = profile.map((_, i) => {
      const a = profile[Math.max(0, i - 1)];
      const b = profile[Math.min(profile.length - 1, i + 1)];
      const dr = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.hypot(dr, dz) || 1;
      return [-dz / l, dr / l];
    });
    for (let i = 0; i < profile.length - 1; i++) {
      for (let s = 0; s < segs; s++) {
        const a0 = (s / segs) * Math.PI * 2;
        const a1 = ((s + 1) / segs) * Math.PI * 2;
        const v = (k: number, a: number) => {
          const [r, z, hex] = profile[k];
          const [nr, nz] = pn[k];
          pos.push(Math.cos(a) * r, Math.sin(a) * r, z);
          nor.push(Math.cos(a) * nr, Math.sin(a) * nr, nz);
          c0.set(hex);
          col.push(c0.r, c0.g, c0.b);
        };
        // The hub starts at a single point: its first band only needs one triangle per step.
        if (profile[i][0] > 0.001) {
          v(i, a0); v(i + 1, a0); v(i, a1);
        }
        v(i, a1); v(i + 1, a0); v(i + 1, a1);
      }
    }
    return finish(pos, nor, col, part);
  };
  // Profiles run from +Z face over the tread to the -Z face (outward normals).
  const rubber = '#54403A';
  const rubberLight = '#6B544B';
  const tyre = make([
    [radius * 0.5, half * 0.86, rubber],
    [radius * 0.84, half, rubberLight],
    [radius, half * 0.5, rubber],
    [radius * 0.98, -half * 0.8, rubber]
  ], CAR_PART.rubber);
  const hub = make([
      [0.0001, half * 1.22, accentHex],
      [radius * 0.24, half * 1.16, accentHex],
      [radius * 0.3, half * 1.0, '#FFF4DE'],
      [radius * 0.58, half * 0.96, '#F3DFC0']
  ], CAR_PART.chrome);
  const contour = make([
    [radius * 0.86, half, rubber],
    [radius, half * 0.4, rubber],
    [radius, -half * 0.6, rubber]
  ], CAR_PART.rubber);
  return mergeGeometries([tyre, hub, buildOutlineShell(contour, 0.024)], false);
}
