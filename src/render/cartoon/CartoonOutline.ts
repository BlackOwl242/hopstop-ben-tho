import * as THREE from 'three';

/** Warm cocoa ink used for every outline, matching the loading-screen illustration. */
export const INK_HEX = '#8E6A5A';

/** `uv.x` value that marks ink triangles, so the realistic mode can fold them away. */
export const INK_UV = 109;

/** Overall line weight: below 1 the contour stays readable without crowding the picture. */
const INK_WEIGHT = 0.7;

/**
 * Builds an inside-out, slightly inflated copy of a mesh in ink colour. Merged into the source geometry it
 * draws a real hand-inked contour with no extra draw call: only the far side of the shell faces the camera,
 * so it shows as an even line around the silhouette and wherever one part overlaps another.
 *
 * Input and output carry `position`, `normal`, `uv` and `color`, so the result merges with baked parts.
 */
export function buildOutlineShell(
  source: THREE.BufferGeometry,
  thickness: number,
  inkHex: string = INK_HEX
): THREE.BufferGeometry {
  const width = thickness * INK_WEIGHT;
  const geo = source.index ? source.toNonIndexed() : source;
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const count = pos.count;

  // Corners must move along one shared direction or the shell would crack open at hard edges.
  const groups = new Map<string, THREE.Vector3[]>();
  const keys: string[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const key = `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
    keys[i] = key;
    let list = groups.get(key);
    if (!list) {
      list = [];
      groups.set(key, list);
    }
    const n = new THREE.Vector3(nor.getX(i), nor.getY(i), nor.getZ(i));
    if (!list.some(o => o.dot(n) > 0.985)) list.push(n);
  }
  const directions = new Map<string, THREE.Vector3>();
  groups.forEach((list, key) => {
    const sum = new THREE.Vector3();
    list.forEach(n => sum.add(n));
    if (sum.lengthSq() < 1e-6) sum.copy(list[0]);
    directions.set(key, sum.normalize());
  });

  const outPos = new Float32Array(count * 3);
  const outNor = new Float32Array(count * 3);
  const outCol = new Float32Array(count * 3);
  const ink = new THREE.Color(inkHex);
  for (let t = 0; t < count; t += 3) {
    for (let k = 0; k < 3; k++) {
      const from = t + (k === 0 ? 0 : k === 1 ? 2 : 1); // reversed winding
      const to = (t + k) * 3;
      const d = directions.get(keys[from])!;
      outPos[to] = pos.getX(from) + d.x * width;
      outPos[to + 1] = pos.getY(from) + d.y * width;
      outPos[to + 2] = pos.getZ(from) + d.z * width;
      outNor[to] = -d.x;
      outNor[to + 1] = -d.y;
      outNor[to + 2] = -d.z;
      ink.toArray(outCol, to);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(outNor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2).fill(INK_UV), 2));
  out.setAttribute('color', new THREE.BufferAttribute(outCol, 3));
  return out;
}

/** Outlines every part of an architecture bucket that is big enough for a line to read at game distance. */
export function outlineParts(
  parts: THREE.BufferGeometry[],
  thickness: number,
  minSize = 0.34
): THREE.BufferGeometry[] {
  const size = new THREE.Vector3();
  const shells: THREE.BufferGeometry[] = [];
  for (const part of parts) {
    if (!part.boundingBox) part.computeBoundingBox();
    part.boundingBox!.getSize(size);
    const sorted = [size.x, size.y, size.z].sort((a, b) => b - a);
    if (sorted[0] < minSize || sorted[1] < 0.05) continue;
    // Dense organic parts (domes, tori) already carry a soft ink rim from the shader.
    if (part.attributes.position.count > 420) continue;
    shells.push(buildOutlineShell(part, thickness));
  }
  return shells;
}
