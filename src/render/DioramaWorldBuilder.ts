import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  CORRAL_ENTRY_ARCHES,
  sampleCorralLoop,
  sampleFeederStream
} from '../core/corralTracks';
import {
  BAY_ROAD_Z,
  BAY_SLANT_ANGLE,
  getSlantedBayWorldPose
} from '../core/simulation';
import {
  SeasonConfig,
  WORLD_THEMES,
  WorldThemeConfig,
  resolveSeasonForLevel
} from '../themes/WorldThemeRegistry';
import {
  bakeVertexColorGradient,
  getCatSnackToonGradientMap,
  getCozyGlowMaterial,
  getCozyGroundSurfaceMaterial,
  getCozyToyMaterial,
  getCozyVertexColorMaterial,
  getCozyWoodCartMaterial,
  getPainterlyCloudSpriteTexture,
  getPainterlyFoliageTextures,
  getSoftBiomeGroundTextures
} from './shaders/CozyToyMaterial';

export interface BuiltDioramaHandles {
  plusBayMarkers: THREE.Object3D[];
  windmillBlades: THREE.Group | null;
  clouds: THREE.Object3D[];
  hotAirBalloons: THREE.Object3D[];
  chevronArrows: THREE.Mesh[];
  spotPadRings: THREE.Mesh[];
  waterUniforms: { uTime: { value: number }; uRtxMode: { value: number } } | null;
  puddleUniforms: { uTime: { value: number } } | null;
  skyLightningUniform: { value: number } | null;
  windUniforms: { uTime: { value: number } } | null;
  cloudSeaUniforms: { uTime: { value: number }; uEastOpen: { value: number } } | null;
  terrainShadowUniform: { value: number } | null;
  eastCloudNorth: THREE.Group | null;
  eastCloudSouth: THREE.Group | null;
  eastBarrierArm: THREE.Object3D | null;
  rabbitQueueCurve: THREE.CatmullRomCurve3;
  chimneyPositions: THREE.Vector3[];
}

/**
 * Sweeps a 2D `[offset, height]` profile along an XZ path with mitred corners,
 * outputting UVs + vertex colors compatible with `mergeGeometries`.
 */
function sweepProfileXZ(
  profile: Array<[number, number]>,
  path: Array<[number, number, number]>,
  hexTop: string | number,
  hexBot?: string | number,
  includeStripUV = false
): THREE.BufferGeometry {
  const n = path.length;
  const dirs: Array<[number, number]> = [];
  const arcDist: number[] = [0];

  const norm2 = (x: number, z: number): [number, number] => {
    const l = Math.hypot(x, z) || 1;
    return [x / l, z / l];
  };

  for (let i = 0; i < n; i++) {
    if (i > 0) {
      arcDist.push(
        arcDist[i - 1] +
          Math.hypot(path[i][0] - path[i - 1][0], path[i][2] - path[i - 1][2])
      );
    }
    const prev = path[Math.max(i - 1, 0)];
    const next = path[Math.min(i + 1, n - 1)];
    const cur = path[i];
    const d0 = norm2(cur[0] - prev[0], cur[2] - prev[2]);
    const d1 = norm2(next[0] - cur[0], next[2] - cur[2]);
    const a = i === 0 ? d1 : d0;
    const b = i === n - 1 ? d0 : d1;
    const n0: [number, number] = [-a[1], a[0]];
    const n1: [number, number] = [-b[1], b[0]];
    const m = norm2(n0[0] + n1[0], n0[1] + n1[1]);
    const k = 1 / Math.max(m[0] * n1[0] + m[1] * n1[1], 0.35);
    dirs.push([m[0] * k, m[1] * k]);
  }

  const maxOff = Math.max(0.001, ...profile.map(p => Math.abs(p[0])));
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];

  for (let seg = 0; seg < profile.length - 1; seg++) {
    const base = pos.length / 3;
    for (let r = 0; r < n; r++) {
      const [px, py, pz] = path[r];
      const [dx, dz] = dirs[r];
      const vCoord = arcDist[r];
      for (const [off, h] of [profile[seg], profile[seg + 1]]) {
        pos.push(px + dx * off, py + h, pz + dz * off);
        uvs.push(off / maxOff, vCoord);
      }
    }
    for (let r = 0; r < n - 1; r++) {
      const a = base + r * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (includeStripUV) {
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  }
  geo.setIndex(idx);
  geo.computeVertexNormals();

  if (includeStripUV) {
    const nonIdx = geo.toNonIndexed();
    nonIdx.computeVertexNormals();
    return nonIdx;
  }
  return bakeVertexColorGradient(geo, hexTop, hexBot, true);
}

function brookCenterZ(x: number): number {
  return -12.65 + Math.sin(x * 0.21 + 0.42) * 0.38;
}

/**
 * Multi-Tier Storybook Terrain Heightfield (`76m x 68m`):
 * - Flat 0.0m across Courtyard, Ring Road, Bay Road & Station Market Green
 * - Carved sunken riverbed along `brookCenterZ(x)`
 * - Tier 1 Leveled Village Terrace (`z = -13.6 .. -20.8`) for the Grand Bunny Village & Cottages
 * - Tier 2 Rolling Forested Foothills (`z = -21 .. -28.5`, `|x| > 14`) & South Entrance Berm (`z > 11.2`)
 * - Tier 3 Distant Alpine Horizon Ridges (`z = -28.5 .. -37`) for deep 2.5D/3D parallax!
 */
function terrainHeightAt(x: number, z: number): number {
  const bDist = Math.abs(z - brookCenterZ(x));
  let h = 0.0;

  if (z < -13.45) {
    // Smooth village plateau (`z = -13.5 .. -20.5` rises gently to ~0.34..0.58m)
    const villageT = Math.min(1, (-13.45 - z) / 5.5);
    const villageSmooth = villageT * villageT * (3 - 2 * villageT);
    h += villageSmooth * 0.42;

    // Outer foothills behind the village (`z < -20.2`)
    if (z < -20.2) {
      const hillT = Math.min(1, (-20.2 - z) / 8.5);
      const hillSmooth = hillT * hillT * (3 - 2 * hillT);
      const wave =
        0.65 +
        0.35 * Math.cos(x * 0.22 + 0.5) +
        0.25 * Math.sin(x * 0.41 - z * 0.22);
      h += hillSmooth * (1.65 + wave * 1.45);
    }

    // Distant storybook alpine peaks along the northern horizon (`z < -27.5`)
    if (z < -27.5) {
      const peakT = Math.min(1, (-27.5 - z) / 8.0);
      const peakWave =
        Math.pow(0.5 + 0.5 * Math.cos(x * 0.19 + 0.8), 1.5) * 3.6 +
        Math.pow(0.5 + 0.5 * Math.sin(x * 0.33 - 0.4), 1.6) * 2.1;
      h += peakT * peakT * (1.8 + peakWave);
    }

    // Keep watermill riverbank gently low (`x = -9.65, z = -14.15`)
    const millDist = Math.hypot(x - -9.65, z - -14.15);
    if (millDist < 2.8) {
      const mKeep = Math.min(1, Math.max(0, (millDist - 1.2) / 1.6));
      h = THREE.MathUtils.lerp(0.12, h, mKeep);
    }
  }

  // Gentle side orchard & farmstead terraces outside `|x| > 13.2`
  if (Math.abs(x) > 13.2) {
    const sideT = Math.min(1, (Math.abs(x) - 13.2) / 11.0);
    const sideSmooth = sideT * sideT * (3 - 2 * sideT);
    h += sideSmooth * (1.15 + 0.45 * Math.sin(z * 0.24 + x * 0.12));
  }

  // Soft foreground flower berm south of the ring road (`z > 11.4`)
  if (z > 11.4) {
    const southT = Math.min(1, (z - 11.4) / 8.5);
    const southSmooth = southT * southT * (3 - 2 * southT);
    h += southSmooth * (0.55 + 0.28 * Math.cos(x * 0.28));
  }

  // Sunken brook channel
  if (bDist < 1.32) {
    const t = bDist / 1.32;
    h -= (1 - t * t) * 0.38;
  }

  return h;
}

const cachedPlazaTexMap = new Map<
  string,
  { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }
>();
function getTravertineCourtyardTextures(
  plazaHex: string
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null {
  if (typeof document === 'undefined') return null;
  const cached = cachedPlazaTexMap.get(plazaHex);
  if (cached) return cached;

  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = plazaHex;
  ctx.fillRect(0, 0, size, size);

  const cb = document.createElement('canvas');
  cb.width = size;
  cb.height = size;
  const ctxB = cb.getContext('2d')!;
  ctxB.fillStyle = '#383838';
  ctxB.fillRect(0, 0, size, size);

  let seed = 777;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const rows = 8;
  const cols = 8;
  const cw = size / cols;
  const ch = size / rows;
  for (let r = 0; r < rows; r++) {
    const xShift = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const x = col * cw + xShift;
      const y = r * ch;
      const tone = rand();
      ctx.fillStyle =
        (r + col) % 2 === 0
          ? `rgba(255,254,250,${0.26 + tone * 0.14})`
          : `rgba(222,190,136,${0.08 + tone * 0.06})`;
      ctx.fillRect(x + 3, y + 3, cw - 6, ch - 6);

      // Clean Panel-08 warm sunlit tile bevel highlight & crisp cocoa-tan hand-drawn grout line
      ctx.fillStyle = 'rgba(255,255,252,0.42)';
      ctx.fillRect(x + 3, y + 3, cw - 6, 2.5);
      ctx.fillRect(x + 3, y + 3, 2.5, ch - 6);
      ctx.strokeStyle = 'rgba(156, 114, 72, 0.30)';
      ctx.lineWidth = 2.6;
      ctx.strokeRect(x + 1.5, y + 1.5, cw - 3, ch - 3);

      // Matching relief bump tile (raised stone slab, recessed mortar joints!)
      const bGrad = ctxB.createLinearGradient(x, y, x + cw, y + ch);
      bGrad.addColorStop(0, '#EBEBEB');
      bGrad.addColorStop(0.5, '#D2D2D2');
      bGrad.addColorStop(1, '#BCBCBC');
      ctxB.fillStyle = bGrad;
      ctxB.fillRect(x + 3.5, y + 3.5, cw - 7, ch - 7);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.5, 2.3);
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(cb);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2.5, 2.3);
  bumpMap.anisotropy = 4;

  const pair = { map, bumpMap };
  cachedPlazaTexMap.set(plazaHex, pair);
  return pair;
}

let cachedMeadowTex: THREE.CanvasTexture | null = null;
/**
 * Seamless 512x512 Hand-Painted Storybook Meadow, Clover & Grass-Blade Texture
 * (multiplied with vertex colors so there is NEVER bare untextured plastic green!).
 */
function getHandPaintedMeadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (cachedMeadowTex) return cachedMeadowTex;

  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  // Neutral sunlit white-sage base so vertexColors control macro biome tint cleanly
  ctx.fillStyle = '#F2FAE9';
  ctx.fillRect(0, 0, size, size);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Soft painterly clover & moss dapples (wrapped across all 4 edges for seamless tiling!)
  for (let i = 0; i < 120; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const r = 16 + rand() * 36;
    const isBright = i % 2 === 0;
    const fill = isBright ? 'rgba(255, 255, 232, 0.24)' : 'rgba(155, 204, 132, 0.22)';
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (cx + ox + r < 0 || cx + ox - r > size || cy + oy + r < 0 || cy + oy - r > size) continue;
        ctx.beginPath();
        ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
      }
    }
  }

  // 2. Hundreds of crisp painterly grass-blade tufts
  ctx.lineCap = 'round';
  for (let i = 0; i < 950; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const bladeH = 5 + rand() * 8;
    const lean = (rand() - 0.5) * 5;
    const stroke =
      i % 3 === 0
        ? 'rgba(116, 176, 92, 0.36)'
        : i % 3 === 1
          ? 'rgba(250, 255, 220, 0.34)'
          : 'rgba(138, 194, 110, 0.30)';
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.6;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (gx + ox < -12 || gx + ox > size + 12 || gy + oy < -12 || gy + oy > size + 12) continue;
        ctx.beginPath();
        ctx.moveTo(gx + ox, gy + oy);
        ctx.quadraticCurveTo(
          gx + ox + lean * 0.5,
          gy + oy - bladeH * 0.5,
          gx + ox + lean,
          gy + oy - bladeH
        );
        ctx.stroke();
      }
    }
  }

  // 3. Delicate micro-daisy & buttercup clover dots
  const dotColors = [
    'rgba(255, 253, 240, 0.55)',
    'rgba(255, 232, 128, 0.50)',
    'rgba(255, 192, 208, 0.42)'
  ];
  for (let i = 0; i < 85; i++) {
    const dx = rand() * size;
    const dy = rand() * size;
    ctx.fillStyle = dotColors[i % dotColors.length];
    ctx.beginPath();
    ctx.arc(dx, dy, 1.8 + rand() * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(17, 15);
  tex.anisotropy = 4;
  cachedMeadowTex = tex;
  return tex;
}

/**
 * Custom Hopstop Brand-Kit Pastel Bakery / Station Cottage:
 * Warm Milk-Cream plaster walls (`#FFF9ED`), pastel pitched roof, scalloped striped awning,
 * warm glowing arched windows & chimney — ZERO dark medieval grey stone, ZERO async pop-in!
 */
function appendHopstopPastelCottage(
  parts: THREE.BufferGeometry[],
  glowParts: THREE.BufferGeometry[],
  cx: number,
  cy: number,
  cz: number,
  rotY: number,
  width: number,
  depth: number,
  wallH: number,
  roofTopHex: string,
  roofBotHex: string,
  awningHex: string,
  isGrandStation = false
): void {
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const localToWorld = (lx: number, ly: number, lz: number): [number, number, number] => [
    cx + lx * cosY + lz * sinY,
    cy + ly,
    cz - lx * sinY + lz * cosY
  ];
  const pushLocalBox = (
    sx: number,
    sy: number,
    sz: number,
    bevel: number,
    lx: number,
    ly: number,
    lz: number,
    hexTop: string,
    hexBot?: string,
    rx = 0,
    rz = 0
  ) => {
    const g =
      bevel <= 0.055
        ? new THREE.BoxGeometry(sx, sy, sz)
        : new RoundedBoxGeometry(sx, sy, sz, 1, bevel);
    if (rx !== 0) g.rotateX(rx);
    if (rz !== 0) g.rotateZ(rz);
    g.rotateY(rotY);
    const [wx, wy, wz] = localToWorld(lx, ly, lz);
    g.translate(wx, wy, wz);
    parts.push(bakeVertexColorGradient(g, hexTop, hexBot, true));
  };

  // Warm cream biscuit plinth base
  pushLocalBox(width + 0.18, 0.24, depth + 0.18, 0.04, 0, 0.12, 0, '#EFE0C4', '#D7C09B');
  // Milk-cream stucco walls (`#FFFBF2` -> `#F4E7CF`)
  pushLocalBox(width, wallH, depth, 0.07, 0, 0.20 + wallH * 0.5, 0, '#FFFBF2', '#F2E4CA');
  // Pastel horizontal cornice trim band
  pushLocalBox(width + 0.14, 0.11, depth + 0.14, 0.03, 0, 0.20 + wallH, 0, '#FFFDF8', '#E7D6B8');

  // Plump Pitched Storybook Roof (`2` sloped pastel shingle wings + cream gable ends + ridge beam)
  const roofH = isGrandStation ? 1.18 : 0.96;
  const slopeLen = Math.hypot(depth * 0.58, roofH);
  const slopeTilt = Math.atan2(roofH, depth * 0.56);
  const roofBaseY = 0.22 + wallH;
  [-1, 1].forEach(sideZ => {
    pushLocalBox(
      width + 0.36,
      0.16,
      slopeLen,
      0.045,
      0,
      roofBaseY + roofH * 0.48,
      sideZ * (depth * 0.30),
      roofTopHex,
      roofBotHex,
      sideZ > 0 ? slopeTilt : -slopeTilt
    );
  });
  // Soft rounded gable attic triangle filler (tucked cleanly beneath the sloped pastel roof wings!)
  const gableGeo = new THREE.CylinderGeometry(0.06, depth * 0.43, width * 0.88, 3);
  gableGeo.rotateZ(Math.PI * 0.5);
  gableGeo.scale(1, (roofH * 0.84) / (depth * 0.42), 1);
  gableGeo.rotateY(rotY);
  const [gx, gy, gz] = localToWorld(0, roofBaseY + roofH * 0.30, 0);
  gableGeo.translate(gx, gy, gz);
  parts.push(bakeVertexColorGradient(gableGeo, '#FFFDF7', '#EFE1C7', true));

  // Milk-Cream Roof Ridge Cap + Cute Brick Chimney
  pushLocalBox(width + 0.40, 0.13, 0.18, 0.04, 0, roofBaseY + roofH + 0.03, 0, '#FFFDF8', '#EAD9BC');
  pushLocalBox(0.36, 0.85, 0.36, 0.04, -width * 0.30, roofBaseY + roofH * 0.72, -depth * 0.14, '#F6C6A8', '#DE9E78');
  pushLocalBox(0.44, 0.11, 0.44, 0.03, -width * 0.30, roofBaseY + roofH * 0.72 + 0.44, -depth * 0.14, '#FFFDF8', '#E5D3B3');

  // Front Facade (`+Z`): Honey-Wood Arched Door + Striped Scalloped Cafe Awning + Glowing Windows!
  const frontZ = depth * 0.5 + 0.02;
  // Honey-wood cozy front door
  pushLocalBox(0.58, 0.96, 0.09, 0.03, 0, 0.68, frontZ, '#E2A466', '#BE7E42');
  pushLocalBox(0.68, 0.09, 0.14, 0.025, 0, 1.18, frontZ + 0.02, '#FFFDF8', '#E8D8BC');

  // Striped Strawberry / Pastel Scalloped Shop Awning above front entrance!
  const awningW = isGrandStation ? width * 0.76 : width * 0.62;
  const stripeCount = isGrandStation ? 7 : 5;
  const sw = awningW / stripeCount;
  for (let s = 0; s < stripeCount; s++) {
    const sx = -awningW * 0.5 + sw * (s + 0.5);
    pushLocalBox(
      sw - 0.01,
      0.08,
      0.66,
      0.024,
      sx,
      1.36,
      frontZ + 0.28,
      s % 2 === 0 ? awningHex : '#FFFDF8',
      s % 2 === 0 ? roofBotHex : '#EFE3CE',
      0.34
    );
  }

  // Warm Glowing Windows with Cocoa Frames & Flowerboxes!
  const winXs = isGrandStation ? [-width * 0.32, width * 0.32] : [-width * 0.30, width * 0.30];
  const winYs = isGrandStation ? [0.92, 1.88] : [0.98];
  winYs.forEach((wy, rowIdx) => {
    winXs.forEach(wx => {
      if (rowIdx === 0 && Math.abs(wx) < 0.48) return;
      pushLocalBox(0.54, 0.54, 0.08, 0.025, wx, wy, frontZ, '#C68850', '#966032');
      const pane = new RoundedBoxGeometry(0.42, 0.42, 0.09, 1, 0.015);
      pane.rotateY(rotY);
      const [px, py, pz] = localToWorld(wx, wy, frontZ + 0.015);
      pane.translate(px, py, pz);
      glowParts.push(bakeVertexColorGradient(pane, '#FFF8CC', '#FFE078', false));
      // Window sill flowerbox
      pushLocalBox(0.60, 0.12, 0.16, 0.025, wx, wy - 0.31, frontZ + 0.06, '#FFFDF8', '#E5D3B3');
      pushLocalBox(0.50, 0.10, 0.12, 0.03, wx, wy - 0.21, frontZ + 0.06, '#8CE08A', '#5EB862');
    });
  });

  // Grand Station Round Clock Crest above the central awning!
  if (isGrandStation) {
    const [kx, ky, kz] = localToWorld(0, roofBaseY + 0.32, frontZ + 0.08);
    parts.push(cylPart(0.36, 0.36, 0.12, 16, kx, ky, kz, awningHex, roofBotHex, Math.PI * 0.5, rotY));
    const face = new THREE.CylinderGeometry(0.27, 0.27, 0.14, 16);
    face.rotateX(Math.PI * 0.5);
    face.rotateY(rotY);
    face.translate(kx, ky, kz + 0.02 * cosY);
    glowParts.push(bakeVertexColorGradient(face, '#FFFDF8', '#FFE89E', false));
  }
}

/**
 * Pastel Storybook Watermill replacing the dark medieval watermill GLB.
 */
function appendHopstopPastelWatermill(
  parts: THREE.BufferGeometry[],
  glowParts: THREE.BufferGeometry[],
  mx: number,
  my: number,
  mz: number,
  rotY: number
): void {
  appendHopstopPastelCottage(parts, glowParts, mx, my, mz, rotY, 2.2, 1.85, 1.55, '#7DE4B0', '#48B57E', '#FF8FA9', false);
  // Honey-wood paddle waterwheel mounted on the east side dipping toward the brook
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const wx = mx + 1.24 * cosY;
  const wz = mz - 1.24 * sinY;
  const wy = my + 0.72;
  const wheelRim = new THREE.TorusGeometry(0.68, 0.065, 8, 16);
  wheelRim.rotateY(Math.PI * 0.5 + rotY);
  wheelRim.translate(wx, wy, wz);
  parts.push(bakeVertexColorGradient(wheelRim, '#E2A466', '#B3743B', true));
  for (let p = 0; p < 6; p++) {
    const ang = (p / 6) * Math.PI * 2;
    const paddle = new RoundedBoxGeometry(0.24, 0.06, 0.24, 1, 0.015);
    paddle.translate(0, Math.sin(ang) * 0.68, Math.cos(ang) * 0.68);
    paddle.rotateY(rotY);
    paddle.translate(wx, wy, wz);
    parts.push(bakeVertexColorGradient(paddle, '#F0BE82', '#C58749', true));
  }
}

/**
 * Cute Cream & Honey Storybook Street Lamp replacing the dark medieval iron lantern GLB.
 */
function appendHopstopLampPost(
  parts: THREE.BufferGeometry[],
  glowParts: THREE.BufferGeometry[],
  lx: number,
  ly: number,
  lz: number
): void {
  parts.push(cylPart(0.11, 0.14, 0.16, 10, lx, ly + 0.08, lz, '#FFF9ED', '#DFC9A6'));
  parts.push(cylPart(0.042, 0.052, 1.05, 8, lx, ly + 0.62, lz, '#8C5B38', '#5C3B28'));
  parts.push(cylPart(0.13, 0.08, 0.08, 10, lx, ly + 1.12, lz, '#FF8FA9', '#DF6280'));
  const bulb = new THREE.SphereGeometry(0.11, 10, 8);
  bulb.translate(lx, ly + 1.24, lz);
  glowParts.push(bakeVertexColorGradient(bulb, '#FFFDF0', '#FFE07A', false));
  const cap = new THREE.ConeGeometry(0.15, 0.12, 10);
  cap.translate(lx, ly + 1.36, lz);
  parts.push(bakeVertexColorGradient(cap, '#FF8FA9', '#DF6280', true));
}

/**
 * Builds the Deep Multi-Layered AAA 2.5D/3D Storybook World:
 * - Layer 1 (Foreground & Flanking Biomes): Single-File Boarding Chute, Golden `#1` Pad,
 *   2 Scalloped-Awning Market Stalls, West Carrot & Cabbage Farmstead, East Wishing-Well Apiary,
 *   South Stone-Wall Entrance, Voronoï Caustic Brook with 2 Bridges, Mossy Boulders & Reeds.
 * - Layer 2 (Midground Bunny Origin Village): Grand Hobbit-Style Bunny Burrow Mound with Warm-Lit
 *   Archway, `stone-guildhall.glb`, 3 `timber-cottage-t3.glb` Homes, `watermill-t3.glb`,
 *   Village Wishing Well, Rotating Windmill & 8 Iron Street Lanterns.
 * - Layer 3 (Horizon Depth): 56 Instanced Conifer Pines + 38 Orchard/Blossom Puff-Trees +
 *   Sculpted Alpine Horizon Peaks & 8 Drifting Clouds (< 85 total WebGL draw calls!).
 */
/**
 * Cleanly disposes all procedural geometries & per-diorama shader/sprite materials inside `envGroup`
 * while preserving shared singleton materials so biome/season/Focus-Mode swaps NEVER leak VRAM!
 */
export function disposeDioramaGroup(envGroup: THREE.Group): void {
  const sharedProtectedMats = new Set<THREE.Material>([
    getCozyWoodCartMaterial(),
    getCozyGroundSurfaceMaterial(),
    getCozyVertexColorMaterial(0.7)
  ]);
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  envGroup.traverse(obj => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
      mesh.geometry.dispose();
      disposedGeos.add(mesh.geometry);
    }
    if (mesh.userData?.__rtxMat && !disposedMats.has(mesh.userData.__rtxMat)) {
      const rm = mesh.userData.__rtxMat as THREE.Material;
      if (!sharedProtectedMats.has(rm) && rm.userData?.disposeOnRebuild) {
        rm.dispose();
        disposedMats.add(rm);
      }
      mesh.userData.__rtxMat = undefined;
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (let i = 0; i < mats.length; i++) {
        const m = mats[i];
        if (m && !sharedProtectedMats.has(m) && !disposedMats.has(m)) {
          if (
            m instanceof THREE.ShaderMaterial ||
            m instanceof THREE.SpriteMaterial ||
            m.userData?.disposeOnRebuild
          ) {
            m.dispose();
            disposedMats.add(m);
          }
        }
      }
    }
  });
  envGroup.clear();
}

export function buildLiving25DDiorama(
  envGroup: THREE.Group,
  theme: WorldThemeConfig,
  seasonOverride?: SeasonConfig,
  levelNumber = 1,
  highContrastFocus = false
): BuiltDioramaHandles {
  disposeDioramaGroup(envGroup);
  const season = seasonOverride ?? resolveSeasonForLevel(levelNumber);
  const plusBayMarkers: THREE.Object3D[] = [];
  const clouds: THREE.Object3D[] = [];
  const hotAirBalloons: THREE.Object3D[] = [];
  const chevronArrows: THREE.Mesh[] = [];
  const woodCartMat = getCozyWoodCartMaterial();

  // 1. Season-Driven Sky Dome with Sun Halo & Storm Lightning Flash (`uFlash`)
  const skyLightningUniform = { value: 0 };
  const isCustomBiome = theme.ornamentKind !== 'meadow';
  const skyTopCol = new THREE.Color(season.skyTopHex);
  const skyMidCol = new THREE.Color(season.skyMidHex);
  if (isCustomBiome) {
    const biomeBlend = season.id === 'rain' ? 0.42 : season.id === 'winter' ? 0.48 : 0.78;
    skyTopCol.lerp(new THREE.Color(theme.biomeSkyTopHex), biomeBlend);
    skyMidCol.lerp(new THREE.Color(theme.biomeSkyMidHex), biomeBlend);
  }
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: skyTopCol },
      uMid: { value: skyMidCol },
      uBot: { value: new THREE.Color(season.skyBotHex) },
      uFlash: skyLightningUniform,
      uSunDir: {
        value: new THREE.Vector3(
          season.sunPos[0] * 0.03,
          season.sunPos[1] * 0.02,
          -0.82
        ).normalize()
      }
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uBot;
      uniform float uFlash;
      uniform vec3 uSunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y * 0.5 + 0.12, 0.0, 1.0);
        vec3 col = mix(uBot, uMid, smoothstep(0.0, 0.36, h));
        col = mix(col, uTop, smoothstep(0.36, 1.0, h));
        float sunDot = clamp(dot(normalize(vDir + vec3(1e-5)), uSunDir), 0.0, 1.0);
        col += vec3(1.0, 0.96, 0.82) * (pow(max(0.0001, sunDot), 10.0) * 0.24);
        col = mix(col, vec3(0.95, 0.98, 1.0), uFlash * 0.65);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(155, 24, 16), skyMat);
  skyDome.frustumCulled = false;
  // Render skyDome AFTER opaque terrain/village/cars so GPU Early-Z skips ~98% of sky fragments for free!
  skyDome.renderOrder = 999;
  envGroup.add(skyDome);

  // 2. Massive Expanded Multi-Tier Sculpted Terrain (`152m x 136m`, smooth 56x48 mesh + Cat Snack Bar Cel-Toon!)
  const nextTheme = WORLD_THEMES[(theme.tierIndex + 1) % WORLD_THEMES.length];
  const windUniforms = { uTime: { value: 0 } };
  const terrainGeo = new THREE.PlaneGeometry(152, 136, 56, 48);
  terrainGeo.rotateX(-Math.PI * 0.5);
  terrainGeo.translate(4, 0, -6.0);

  const tPos = terrainGeo.attributes.position;
  const tCols = new Float32Array(tPos.count * 3);
  const grassBright = new THREE.Color(isCustomBiome ? theme.biomeGroundBrightHex : season.grassBrightHex);
  const grassMid = new THREE.Color(isCustomBiome ? theme.biomeGroundHex : season.grassMidHex);
  const grassRich = new THREE.Color(isCustomBiome ? theme.biomeHillHex : season.grassHillHex);
  const alpineRidge = new THREE.Color(season.alpineRidgeHex);
  const alpineCrest = new THREE.Color(season.alpineCrestHex);
  if (isCustomBiome) {
    alpineRidge.lerp(grassRich, 0.55);
    if (season.id === 'winter') {
      // Soft winter frost overlay preserving the biome's unmistakable signature hue!
      grassMid.lerp(new THREE.Color('#EDF4FA'), 0.42);
      grassBright.lerp(new THREE.Color('#FFFFFF'), 0.48);
      grassRich.lerp(new THREE.Color('#C4D9EC'), 0.40);
    } else if (season.id === 'rain') {
      grassMid.multiplyScalar(0.88);
      grassBright.multiplyScalar(0.90);
      grassRich.multiplyScalar(0.86);
    }
  }
  const riverPebble = new THREE.Color(
    season.id === 'winter'
      ? '#B8D4E8'
      : theme.ornamentKind === 'tropical'
        ? '#E8C589'
        : theme.ornamentKind === 'bakery'
          ? '#F2B8CC'
          : theme.ornamentKind === 'galaxy'
            ? '#6476C8'
            : '#8BA899'
  );
  const villageCobbleTint = new THREE.Color(
    season.id === 'winter' ? '#E4EEF7' : theme.plazaMedallionHex
  );
  const nextBiomeGround = new THREE.Color(nextTheme.biomeGroundHex);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    const y = terrainHeightAt(x, z);
    tPos.setY(i, y);

    const bDist = Math.abs(z - brookCenterZ(x));
    const villageDist = Math.hypot((x + 0.8) * 0.65, z + 16.0);
    if (bDist < 1.18) {
      tmpCol.copy(riverPebble).lerp(grassMid, bDist / 1.18);
    } else if (z < -27.2 && y > 1.8) {
      const crestT = Math.min(1, (y - 1.8) / 4.8);
      tmpCol.copy(alpineRidge).lerp(alpineCrest, crestT * 0.78);
    } else if (villageDist < 3.6 && z < -13.7 && z > -18.8) {
      const cobT = Math.max(0, 1 - villageDist / 3.6);
      tmpCol.copy(grassMid).lerp(villageCobbleTint, cobT * 0.55);
    } else if (y > 0.55) {
      tmpCol.copy(grassMid).lerp(grassRich, Math.min(1, (y - 0.55) / 2.8));
    } else {
      const patch = 0.5 + 0.5 * Math.sin(x * 0.34 + z * 0.29);
      tmpCol.copy(grassMid).lerp(grassBright, patch * 0.48);
    }
    // East Frontier Next-World Teaser Blend (`x > 19.5`): reveals the next biome's colors down the East Highway!
    if (x > 19.5 && bDist >= 1.18) {
      const eastT = Math.min(1, (x - 19.5) / 14.0);
      tmpCol.lerp(nextBiomeGround, eastT * 0.85);
    }
    tCols[i * 3] = tmpCol.r;
    tCols[i * 3 + 1] = tmpCol.g;
    tCols[i * 3 + 2] = tmpCol.b;
  }
  terrainGeo.computeVertexNormals();
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(tCols, 3));

  const meadowTex = getHandPaintedMeadowTexture();
  const softGroundTex = getSoftBiomeGroundTextures();
  const terrainShadowUniform = { value: 0 };
  const useMeadowClover = theme.useMeadowCloverTex && season.id !== 'winter';
  const meadowMat = new THREE.MeshToonMaterial({
    map: useMeadowClover ? meadowTex : (softGroundTex?.map ?? null),
    vertexColors: true,
    gradientMap: getCatSnackToonGradientMap()
  });
  meadowMat.onBeforeCompile = shader => {
    shader.uniforms.uTime = terrainShadowUniform;
    shader.vertexShader =
      'varying vec3 vMeadowWorld;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vMeadowWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
    shader.fragmentShader =
      'uniform float uTime;\nvarying vec3 vMeadowWorld;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float cloudWave = sin(vMeadowWorld.x * 0.14 + uTime * 0.22) * cos(vMeadowWorld.z * 0.13 - uTime * 0.14);
         diffuseColor.rgb *= mix(0.95, 1.05, smoothstep(-0.35, 0.50, cloudWave));`
      );
  };
  meadowMat.customProgramCacheKey = () => `catsnack-meadow-toon-v1-${season.id}-${useMeadowClover ? 'm' : 'b'}`;

  const terrainMesh = new THREE.Mesh(terrainGeo, meadowMat);
  terrainMesh.receiveShadow = true;
  envGroup.add(terrainMesh);

  // 3. Weather-Interactive GLSL Voronoï Brook (Rushing + Raindrop Ripples in Rain, Frozen Crystalline Ice in Winter!)
  const waterPath: Array<[number, number, number]> = [];
  const waterLevelY = season.id === 'rain' ? -0.02 : -0.08; // Brook visibly swells higher during rainstorms!
  for (let s = 0; s <= 72; s++) {
    const x = -56 + (s / 72) * 112;
    waterPath.push([x, waterLevelY, brookCenterZ(x)]);
  }
  const waterGeo = sweepProfileXZ([[-1.08, 0], [1.08, 0]], waterPath, '#4FC3E0', undefined, true);
  const waterDeepCol = new THREE.Color(
    isCustomBiome ? theme.biomeWaterDeepHex : season.waterDeepHex
  );
  const waterShallowCol = new THREE.Color(
    isCustomBiome ? theme.biomeWaterShallowHex : season.waterShallowHex
  );
  if (isCustomBiome && season.id === 'winter') {
    waterDeepCol.lerp(new THREE.Color(season.waterDeepHex), 0.52);
    waterShallowCol.lerp(new THREE.Color(season.waterShallowHex), 0.55);
  }
  const waterUniforms = {
    uTime: { value: 0 },
    uRtxMode: { value: 0 },
    uFlowSpeed: { value: season.waterFlowSpeed },
    uRainRipples: { value: season.waterRainRipples },
    uFreeze: { value: season.waterFreeze },
    uDeepCol: { value: waterDeepCol },
    uShallowCol: { value: waterShallowCol },
    uFoamCol: { value: new THREE.Color(season.waterFoamHex) }
  };
  const waterMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: waterUniforms,
    vertexShader: `
      varying vec2 vStripUv;
      varying vec3 vWPos;
      void main() {
        vStripUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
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
        p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
        return fract(sin(p) * 43758.5453);
      }

      float rainSplashRipples(vec2 uv, float t) {
        vec2 cell = floor(uv);
        vec2 f = fract(uv) - 0.5;
        vec2 h = hash22(cell);
        float phase = fract(t * (0.9 + h.x * 0.6) + h.y * 6.28);
        float dist = length(f - (h - 0.5) * 0.35);
        float ring = smoothstep(0.06, 0.0, abs(dist - phase * 0.46)) * (1.0 - phase);
        return ring;
      }

      void main() {
        float crossAbs = abs(vStripUv.x);
        float flowT = uTime * uFlowSpeed;
        float u = vStripUv.y * 1.45 - flowT * 0.9;
        float v = vStripUv.x * 3.1;
        // Lush sparkling dual-harmonic analytical caustic + NaN-safe HDR sun glint!
        float w1 = sin(u * 2.4 + cos(v * 2.1 + flowT * 0.9));
        float w2 = cos(u * 3.5 - sin(v * 2.6 - flowT * 1.1));
        float causticNet = smoothstep(0.32, 0.90, 0.5 + 0.5 * w1 * w2);
        float sunSparkle = pow(max(0.0001, w1 * w2), 5.0) * 0.45;

        vec3 waterCol = mix(uDeepCol, uShallowCol, smoothstep(0.15, 0.88, crossAbs));
        waterCol = mix(waterCol, uFoamCol, clamp(causticNet * mix(0.45, 0.24, uFreeze) + sunSparkle, 0.0, 0.92));

        // RTX Ultra Real-Time Fresnel Sky Mirror Reflection & Sun Specular Path!
        if (uRtxMode > 0.5) {
          vec3 viewDir = normalize(cameraPosition - vWPos + vec3(1e-5));
          vec3 waveNorm = normalize(vec3(w1 * 0.14, 1.0, w2 * 0.14));
          float fresnel = pow(max(0.0001, 1.0 - clamp(dot(waveNorm, viewDir), 0.0, 1.0)), 3.2);
          vec3 skyRefl = mix(vec3(0.68, 0.88, 1.0), vec3(1.0, 0.97, 0.88), fresnel);
          waterCol = mix(waterCol, skyRefl, clamp(fresnel * 0.62 + 0.12, 0.0, 0.72));
          vec3 sunDir = normalize(vec3(0.46, 0.82, 0.34));
          vec3 halfV = normalize(sunDir + viewDir + vec3(1e-5));
          float specGlint = pow(max(0.0001, dot(waveNorm, halfV)), 42.0) * 1.65;
          waterCol += vec3(1.0, 0.95, 0.80) * specGlint * (0.45 + 0.55 * causticNet);
        }

        if (uFreeze > 0.1) {
          float glint = pow(max(0.0001, 0.5 + 0.5 * sin(vWPos.x * 3.2 + uTime * 2.0 + vWPos.z * 2.4)), 5.0);
          waterCol = mix(waterCol, vec3(0.95, 0.99, 1.0), clamp(causticNet * 0.45 + glint * 0.30, 0.0, 0.86) * uFreeze);
        }

        if (uRainRipples > 0.1) {
          float rip = rainSplashRipples(vWPos.xz * 1.45, uTime * 1.55);
          waterCol = mix(waterCol, vec3(0.96, 0.99, 1.0), clamp(rip * 0.78, 0.0, 0.85) * uRainRipples);
        }

        float bankWave = 0.77 + 0.06 * sin(vStripUv.y * 5.0 - flowT * 3.2);
        float foam = smoothstep(bankWave, 0.96, crossAbs);
        waterCol = mix(waterCol, uFoamCol, foam * mix(0.88, 0.96, uFreeze));

        float alpha = mix(0.92, 0.72, smoothstep(0.90, 1.0, crossAbs));
        gl_FragColor = vec4(waterCol, mix(alpha, 0.97, uFreeze));
      }
    `
  });
  envGroup.add(new THREE.Mesh(waterGeo, waterMat));

  // 4. THREE CONVERGING FEEDER ROADS (West, North, East) + SHARED LOOPING BUNNY CORRAL (`Chuồng Chung`)!
  const bridgeX = -1.75;
  const bridgeZ = brookCenterZ(bridgeX);
  const rabbitQueueCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.75, 0.12, -11.42),
    new THREE.Vector3(bridgeX, 0.40, bridgeZ),
    new THREE.Vector3(-0.35, 0.38, -15.30),
    new THREE.Vector3(-1.95, 0.48, -17.65)
  ]);

  const staticGroundParts: THREE.BufferGeometry[] = [];
  const staticWorldParts: THREE.BufferGeometry[] = [];
  const warmGlowParts: THREE.BufferGeometry[] = [];
  const spotPadRings: THREE.Mesh[] = [];
  const chevMat = getCozyGlowMaterial('#FFD166', 1.25);
  const chevBaseGeo = new THREE.ConeGeometry(0.15, 0.24, 3);
  chevBaseGeo.rotateZ(Math.PI * 0.5);
  chevBaseGeo.scale(1, 0.16, 1.2);

  // 4A. Sweep all 3 Outer Feeder Roads (West Farm/Mill, North Hobbit Village, East Windmill/Grove) into the Shared Corral!
  for (let sIdx = 0; sIdx < 3; sIdx++) {
    const fSamples: Array<[number, number, number]> = [];
    const fCount = 36;
    for (let i = 0; i <= fCount; i++) {
      const pt = sampleFeederStream(sIdx, i / fCount);
      fSamples.push([pt.x, pt.y - 0.10, pt.z]);
    }
    staticGroundParts.push(
      sweepProfileXZ(
        [
          [-0.64, -0.05],
          [-0.58, 0.07],
          [0.58, 0.07],
          [0.64, -0.05]
        ],
        fSamples,
        '#FFF5DC',
        '#E6CFA5'
      ),
      sweepProfileXZ(
        [
          [-0.75, -0.05],
          [-0.72, 0.16],
          [-0.57, 0.16],
          [-0.55, 0.07]
        ],
        fSamples,
        '#FFFDF8',
        '#DFC79C'
      ),
      sweepProfileXZ(
        [
          [0.55, 0.07],
          [0.57, 0.16],
          [0.72, 0.16],
          [0.75, -0.05]
        ],
        fSamples,
        '#FFFDF8',
        '#DFC79C'
      )
    );

    //Chevrons pointing INWARD (`u` decreases toward `0` = into the Shared Corral!)
    for (let c = 5; c <= 29; c += 8) {
      const pt = sampleFeederStream(sIdx, c / fCount);
      const chev = new THREE.Mesh(chevBaseGeo, chevMat);
      chev.position.set(pt.x, pt.y + 0.015, pt.z);
      chev.rotation.y = -Math.atan2(-pt.tz, -pt.tx);
      envGroup.add(chev);
      chevronArrows.push(chev);
    }
  }

  // 4B. Sweep the 3 Interwoven Closed Circulation Loop Racetracks inside the Shared Corral (`Chuồng Chung`)!
  for (let lIdx = 0; lIdx < 3; lIdx++) {
    const lSamples: Array<[number, number, number]> = [];
    const lCount = 48;
    for (let i = 0; i <= lCount; i++) {
      const pt = sampleCorralLoop(lIdx, i / lCount);
      lSamples.push([pt.x, pt.y - 0.105, pt.z]);
    }
    staticGroundParts.push(
      sweepProfileXZ(
        [
          [-0.46, -0.03],
          [-0.42, 0.055],
          [0.42, 0.055],
          [0.46, -0.03]
        ],
        lSamples,
        lIdx === 2 ? '#FFF8E4' : '#FCEFC9',
        '#E4CBA0'
      )
    );
  }

  // Animated Loop-Flow Chevrons inside the Shared Corral showing the continuous carousel circulation!
  [0, 1].forEach(lIdx => {
    [0.16, 0.48, 0.78].forEach(u => {
      const pt = sampleCorralLoop(lIdx, u);
      const chev = new THREE.Mesh(chevBaseGeo, chevMat);
      chev.position.set(pt.x, pt.y + 0.016, pt.z);
      chev.rotation.y = -Math.atan2(pt.tz, pt.tx);
      envGroup.add(chev);
      chevronArrows.push(chev);
    });
  });

  // 4C. ONE Wide Golden Boarding Spotlight Threshold Pad (`1 Cổng Ra Lớn Trung Tâm` at `x = 0, z = -8.36`)!
  const padBox = boxPart(1.78, 0.055, 0.58, 0.025, 0, 0.115, -8.36, '#FFE066', '#E59F28');
  staticGroundParts.push(padBox);

  const ringGeo = new THREE.TorusGeometry(0.62, 0.045, 8, 28);
  ringGeo.rotateX(Math.PI * 0.5);
  ringGeo.scale(1.42, 0.52, 1);
  const padRing = new THREE.Mesh(ringGeo, getCozyGlowMaterial('#FFE66D', 1.55));
  padRing.position.set(0, 0.148, -8.36);
  envGroup.add(padRing);
  spotPadRings.push(padRing);

  // 5. Three Bridges Across the Brook (West Timber Bridge, Central Voussoir Stone Bridge, East Timber Bridge)!
  appendRusticTimberFootbridgeParts(staticWorldParts, -7.65, brookCenterZ(-7.65));
  appendVoussoirStoneBridgeParts(staticWorldParts, bridgeX, bridgeZ);
  appendRusticTimberFootbridgeParts(staticWorldParts, 5.85, brookCenterZ(5.85));

  // 6. GRAND BUNNY ORIGIN VILLAGE (`Bối Cảnh Xuất Phát Của Đàn Thỏ` at `z = -14 .. -20.5`)!
  appendGrandBunnyOriginVillage(staticWorldParts, warmGlowParts, theme, season);

  // Hopstop Brand-Kit Pastel Village Ensemble (Instant frame-0 milk-cream cottages, bakery station, watermill & cozy lamps!)
  const stationRoofTop = theme.ornamentKind === 'sakura' ? '#FF9EB8' : theme.ornamentKind === 'royal' ? '#C7A6FF' : '#FF8FA9';
  const stationRoofBot = theme.ornamentKind === 'sakura' ? '#DB6889' : theme.ornamentKind === 'royal' ? '#9570E0' : '#E06886';
  appendHopstopPastelCottage(
    staticWorldParts,
    warmGlowParts,
    2.75,
    terrainHeightAt(2.75, -17.65) - 0.02,
    -17.65,
    -0.22,
    3.45,
    2.45,
    2.25,
    stationRoofTop,
    stationRoofBot,
    theme.biomeStallPrimaryHex,
    true
  );

  const cottageSpecs: Array<[number, number, number, string, string, string]> = [
    [-5.65, -15.75, 0.34, '#FFE066', '#DFA928', '#FF8FA9'],
    [7.45, -15.45, -0.36, '#7DE4B0', '#48B57E', '#FFE066'],
    [-7.25, -19.35, 0.18, '#FFAE74', '#DE7C3C', '#7DE4B0']
  ];
  cottageSpecs.forEach(([cx, cz, ry, rTop, rBot, awn]) => {
    appendHopstopPastelCottage(
      staticWorldParts,
      warmGlowParts,
      cx,
      terrainHeightAt(cx, cz) - 0.02,
      cz,
      ry,
      2.35,
      1.95,
      1.62,
      rTop,
      rBot,
      awn,
      false
    );
  });

  appendHopstopPastelWatermill(staticWorldParts, warmGlowParts, -10.35, 0.12, -14.15, 0.24);

  const lanternSpots: Array<[number, number, number]> = [
    [-1.62, 0.08, -8.08],
    [1.62, 0.08, -8.08],
    [-5.55, 0.08, -8.08],
    [5.55, 0.08, -8.08],
    [bridgeX - 1.25, 0.18, bridgeZ + 0.95],
    [bridgeX + 1.25, 0.18, bridgeZ + 0.95],
    [-0.85, terrainHeightAt(-0.85, -14.85), -14.85],
    [1.45, terrainHeightAt(1.45, -15.95), -15.95]
  ];
  lanternSpots.forEach(([lx, ly, lz]) => {
    appendHopstopLampPost(staticWorldParts, warmGlowParts, lx, ly, lz);
  });

  const chimneyPositions = [
    new THREE.Vector3(-2.85, terrainHeightAt(-2.85, -18.6) + 2.55, -18.6),
    new THREE.Vector3(-5.95, terrainHeightAt(-5.65, -15.75) + 3.15, -15.75),
    new THREE.Vector3(6.85, terrainHeightAt(7.45, -15.45) + 3.10, -15.45)
  ];

  // Rotating Wooden Windmill on Sunny East Hill (`X = +9.85, Z = -17.35`)
  const millY = terrainHeightAt(9.85, -17.35);
  const bladesPivot = appendWindmillParts(
    staticWorldParts,
    envGroup,
    theme.trimAccentHex,
    9.85,
    millY,
    -17.35
  );

  // 7. Shared Central Bunny Corral (`Chuồng Chung`), Panel-08 Bus Shelters, Lollipop Bus Signs & Butter-Cream Sidewalk!
  appendSharedBunnyCorralAndGates(staticWorldParts, staticGroundParts, warmGlowParts, theme);
  appendMarketStallParts(
    staticWorldParts,
    -8.85,
    0.0,
    -9.25,
    0.25,
    theme.biomeStallPrimaryHex,
    '#FFF8EC',
    true
  );
  appendMarketStallParts(
    staticWorldParts,
    8.85,
    0.0,
    -9.25,
    -0.25,
    theme.biomeStallSecondaryHex,
    '#FFF8EC',
    false
  );

  // 8. Surrounding 4-Direction Biomes + Biome-Signature 3D Landmarks + Season Props + Higher-Level Landmarks!
  appendSurroundingBiomesArchitecture(staticWorldParts, theme);
  appendBiomeSignatureLandmarks(staticWorldParts, warmGlowParts, theme);
  appendSeasonalDioramaProps(staticWorldParts, warmGlowParts, season);
  appendLevelProgressionLandmarks(
    staticWorldParts,
    warmGlowParts,
    envGroup,
    hotAirBalloons,
    levelNumber,
    theme.trimAccentHex
  );

  // 9. Warm Butter-Cream Ring-Road Driveway + Extended East Inter-Map Highway + East Frontier Portal!
  appendRingRoadAndBays(staticGroundParts, staticWorldParts, warmGlowParts, envGroup, theme, nextTheme, plusBayMarkers);

  // Flat paved surfaces (roads, curbs, loop paths, sidewalk slabs) — clean ink-free pastel toon receiving baked sun shadows!
  const mergedStaticGround = new THREE.Mesh(
    mergeGeometries(staticGroundParts, false),
    getCozyGroundSurfaceMaterial()
  );
  mergedStaticGround.castShadow = false;
  mergedStaticGround.receiveShadow = true;
  envGroup.add(mergedStaticGround);

  // All 3D vertical cottages, bus shelters, lollipop signs, fences & landmarks (baked static sun shadow once per level!)
  const archGeo = mergeGeometries(staticWorldParts, false);
  const mergedStaticArchitecture = new THREE.Mesh(archGeo, woodCartMat);
  mergedStaticArchitecture.castShadow = true;
  mergedStaticArchitecture.receiveShadow = true;
  envGroup.add(mergedStaticArchitecture);

  if (warmGlowParts.length > 0) {
    const mergedGlow = new THREE.Mesh(
      mergeGeometries(warmGlowParts, false),
      getCozyGlowMaterial('#FFE082', season.glowIntensity)
    );
    envGroup.add(mergedGlow);
  }

  // 10. Clean Cozy Cat Snack Bar Café-Stone Courtyard Island (60fps MeshToonMaterial!)
  const plazaHex = season.id === 'winter' ? '#F0F6FC' : theme.plazaHex;
  const plazaTexPair = getTravertineCourtyardTextures(plazaHex);
  const isRainy = season.surfaceWetness > 0.5;
  const plazaMat = new THREE.MeshToonMaterial({
    color:
      season.id === 'winter'
        ? new THREE.Color('#F2F7FC')
        : isRainy
          ? new THREE.Color('#D8E4EE')
          : plazaTexPair
            ? 0xffffff
            : new THREE.Color(plazaHex),
    map: plazaTexPair?.map ?? null,
    gradientMap: getCatSnackToonGradientMap()
  });
  const plazaTop = new THREE.Mesh(
    new THREE.BoxGeometry(13.35, 0.12, 12.35),
    plazaMat
  );
  plazaTop.position.set(0, 0.045, 2.15);
  plazaTop.receiveShadow = true;
  envGroup.add(plazaTop);

  // 10B. Animated Reflective Rain Puddles with Live GLSL Concentric Raindrop Ripples during `rain`!
  let puddleUniforms: { uTime: { value: number } } | null = null;
  if (season.waterRainRipples > 0.5) {
    puddleUniforms = { uTime: { value: 0 } };
    const puddleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: puddleUniforms,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWPos;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float edge = 1.0 - smoothstep(0.68, 0.98, r);
          if (edge <= 0.01) discard;
          float phase1 = fract(uTime * 1.15 + fract(vWPos.x * 0.37));
          float phase2 = fract(uTime * 1.45 + 0.5 + fract(vWPos.z * 0.41));
          float ring1 = smoothstep(0.08, 0.0, abs(r - phase1 * 0.82)) * (1.0 - phase1);
          float ring2 = smoothstep(0.07, 0.0, abs(length(p - vec2(0.22, -0.18)) - phase2 * 0.62)) * (1.0 - phase2);
          vec3 col = mix(vec3(0.32, 0.48, 0.64), vec3(0.76, 0.88, 0.98), clamp(0.35 + (ring1 + ring2) * 0.85, 0.0, 1.0));
          gl_FragColor = vec4(col, edge * 0.72);
        }
      `
    });
    const puddleSpots: Array<[number, number, number, number]> = [
      [-6.8, -5.8, 1.35, 0.055],
      [6.4, -5.8, 1.25, 0.055],
      [-7.6, 1.2, 1.15, 0.055],
      [7.6, 3.8, 1.20, 0.055],
      [-3.5, 9.15, 1.30, 0.055],
      [3.8, 9.15, 1.22, 0.055],
      [-1.1, -15.35, 1.45, terrainHeightAt(-1.1, -15.35) + 0.09],
      [-6.5, -9.2, 1.10, 0.05],
      [6.6, -9.4, 1.15, 0.05]
    ];
    const pGeo = new THREE.CircleGeometry(1, 20);
    pGeo.rotateX(-Math.PI * 0.5);
    puddleSpots.forEach(([px, pz, rad, py]) => {
      const m = new THREE.Mesh(pGeo, puddleMat);
      m.position.set(px, py, pz);
      m.scale.set(rad, 1, rad * 0.72);
      envGroup.add(m);
    });
  }

  // 11. GPU Instanced Painterly Nature + Ethereal Volumetric GLSL Cloud-Mist Veil & East Parting Gate!
  populateInstancedWorldNature(envGroup, theme, season, clouds, windUniforms);
  const { eastCloudNorth, eastCloudSouth, eastBarrierArm, cloudSeaUniforms } =
    buildPerimeterCloudVeilAndEastGate(envGroup, theme, season, nextTheme);

  // 12. HIGH-CONTRAST FOCUS MODE: Convert ALL scenery to calm monochrome matte alabaster-grey & hide decorative FX
  //     so ONLY the vibrant cars & matching rabbits carry color (100% laser puzzle readability!).
  if (highContrastFocus) {
    const monoVcolMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      gradientMap: getCatSnackToonGradientMap()
    });
    const monoFlatMat = new THREE.MeshToonMaterial({
      color: 0xdeded8,
      gradientMap: getCatSnackToonGradientMap()
    });
    // Clean pure-neutral matte stone-grey plaza pad (zero warm beige tint or distracting grout noise!)
    const monoPlazaMat = new THREE.MeshBasicMaterial({
      color: 0xe6e6e4
    });
    const monoWaterMat = new THREE.MeshBasicMaterial({
      color: 0xd4d6d8,
      transparent: true,
      opacity: 0.85,
      depthWrite: false
    });
    monoVcolMat.userData.disposeOnRebuild = true;
    monoFlatMat.userData.disposeOnRebuild = true;
    monoPlazaMat.userData.disposeOnRebuild = true;
    monoWaterMat.userData.disposeOnRebuild = true;

    const processedGeos = new Set<THREE.BufferGeometry>();
    envGroup.traverse(obj => {
      if (obj instanceof THREE.Sprite) {
        obj.visible = false;
        return;
      }
      if (obj instanceof THREE.Mesh) {
        if (obj === skyDome) {
          obj.visible = false;
          return;
        }
        if (obj === plazaTop) {
          obj.material = monoPlazaMat;
          obj.receiveShadow = false;
          return;
        }
        if (obj.material === waterMat) {
          obj.material = monoWaterMat;
          return;
        }
        // Desaturate geometry vertex colors cleanly into soft light alabaster-stone tones [0.74..0.94]
        const geo = obj.geometry;
        if (geo && geo.attributes.color && !processedGeos.has(geo)) {
          processedGeos.add(geo);
          const colAttr = geo.attributes.color;
          for (let i = 0; i < colAttr.count; i++) {
            const r = colAttr.getX(i);
            const g = colAttr.getY(i);
            const b = colAttr.getZ(i);
            const luma = 0.299 * r + 0.587 * g + 0.114 * b;
            const soft = 0.72 + luma * 0.22;
            colAttr.setXYZ(i, soft, soft, soft * 0.99);
          }
          colAttr.needsUpdate = true;
        }
        if (obj instanceof THREE.InstancedMesh && obj.instanceColor) {
          const ic = obj.instanceColor;
          for (let i = 0; i < obj.count; i++) {
            const r = ic.getX(i);
            const g = ic.getY(i);
            const b = ic.getZ(i);
            const luma = 0.299 * r + 0.587 * g + 0.114 * b;
            const soft = 0.78 + luma * 0.16;
            ic.setXYZ(i, soft, soft, soft * 0.99);
          }
          ic.needsUpdate = true;
        }
        obj.material = geo?.attributes.color ? monoVcolMat : monoFlatMat;
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });

    // Hide animated decorative rings, arrows, balloons, and cloud curtains in Focus Mode
    for (let i = 0; i < clouds.length; i++) clouds[i].visible = false;
    for (let i = 0; i < hotAirBalloons.length; i++) hotAirBalloons[i].visible = false;
    for (let i = 0; i < chevronArrows.length; i++) chevronArrows[i].visible = false;
    for (let i = 0; i < spotPadRings.length; i++) spotPadRings[i].visible = false;
    if (eastCloudNorth) eastCloudNorth.visible = false;
    if (eastCloudSouth) eastCloudSouth.visible = false;
  }

  return {
    plusBayMarkers,
    windmillBlades: bladesPivot,
    clouds,
    hotAirBalloons,
    chevronArrows,
    spotPadRings,
    waterUniforms,
    puddleUniforms,
    skyLightningUniform,
    windUniforms,
    cloudSeaUniforms,
    terrainShadowUniform,
    eastCloudNorth,
    eastCloudSouth,
    eastBarrierArm,
    rabbitQueueCurve,
    chimneyPositions
  };
}

function boxPart(
  sx: number,
  sy: number,
  sz: number,
  bevel: number,
  px: number,
  py: number,
  pz: number,
  hexTop: string | number,
  hexBot?: string | number,
  rotY = 0
): THREE.BufferGeometry {
  const g =
    bevel <= 0.022
      ? new THREE.BoxGeometry(sx, sy, sz)
      : new RoundedBoxGeometry(sx, sy, sz, 1, bevel);
  if (rotY !== 0) g.rotateY(rotY);
  g.translate(px, py, pz);
  return bakeVertexColorGradient(g, hexTop, hexBot, true);
}

function cylPart(
  rTop: number,
  rBot: number,
  h: number,
  radialSegs: number,
  px: number,
  py: number,
  pz: number,
  hexTop: string | number,
  hexBot?: string | number,
  rotX = 0,
  rotZ = 0
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, radialSegs);
  if (rotX !== 0) g.rotateX(rotX);
  if (rotZ !== 0) g.rotateZ(rotZ);
  g.translate(px, py, pz);
  return bakeVertexColorGradient(g, hexTop, hexBot, true);
}

function appendVoussoirStoneBridgeParts(
  parts: THREE.BufferGeometry[],
  bx: number,
  bz: number
): void {
  [-1.08, 1.08].forEach(sideX => {
    const courses = 7;
    for (let i = 0; i < courses; i++) {
      const u = (i / (courses - 1)) * 2 - 1;
      const archLift = (1 - u * u) * 0.16;
      const isKey = i === 3;
      const stoneHex = isKey ? '#EFE6D5' : i % 2 === 0 ? '#D6C5AC' : '#C4B197';
      parts.push(
        boxPart(
          0.22,
          0.50 + (isKey ? 0.08 : 0),
          0.34,
          0.025,
          bx + sideX,
          0.26 + archLift,
          bz + u * 1.04,
          stoneHex,
          '#9C8970'
        )
      );
    }
    parts.push(boxPart(0.26, 0.09, 2.48, 0.025, bx + sideX, 0.70, bz, '#AD7342', '#7D4F28'));
  });
}

function appendRusticTimberFootbridgeParts(
  parts: THREE.BufferGeometry[],
  bx: number,
  bz: number
): void {
  // Arched stringer beams + 9 cross-planks + post handrails (`x = +5.75`)
  [-0.65, 0.65].forEach(sx => {
    parts.push(boxPart(0.12, 0.14, 2.55, 0.02, bx + sx, 0.16, bz, '#8C5830', '#5E391D'));
    parts.push(boxPart(0.09, 0.07, 2.55, 0.015, bx + sx, 0.62, bz, '#BA804D', '#87542D'));
    [-1.05, 0, 1.05].forEach(pz => {
      parts.push(boxPart(0.11, 0.58, 0.11, 0.02, bx + sx, 0.36, bz + pz, '#87542D', '#593419'));
    });
  });
  for (let p = -4; p <= 4; p++) {
    const uz = p / 4;
    const arch = (1 - uz * uz) * 0.08;
    const shade = p % 2 === 0 ? '#CE925A' : '#BF824B';
    parts.push(boxPart(1.42, 0.06, 0.24, 0.015, bx, 0.23 + arch, bz + p * 0.27, shade, '#8E5A31'));
  }
}

/**
 * Builds the Centerpiece "Grand Bunny Origin Village" (`z = -14.0 .. -20.5`):
 * - Cobblestone Village Plaza Apron & Stepping Flagstones
 * - Grand Hobbit-Style Grassy Bunny Burrow Mound (`x = -1.95, z = -18.55`) with Round Timber Portal,
 *   Warm-Lit Burrow Interior, Sculpted Bunny-Ear Gables, Giant Golden Carrot Emblem, Glowing Windows & Chimney
 * - Village Stone Wishing Well (`well.js` recipe) + Hanging Carrot Inn Signboard + Coopered Barrels!
 */
function appendGrandBunnyOriginVillage(
  parts: THREE.BufferGeometry[],
  glowParts: THREE.BufferGeometry[],
  theme: WorldThemeConfig,
  season: SeasonConfig
): void {
  const accentHex = theme.trimAccentHex;
  const domeTop =
    theme.ornamentKind !== 'meadow' && season.id !== 'winter'
      ? theme.biomeGroundBrightHex
      : season.burrowDomeTopHex;
  const domeBot =
    theme.ornamentKind !== 'meadow' && season.id !== 'winter'
      ? theme.biomeHillHex
      : season.burrowDomeBotHex;
  // 1. Cobblestone Village Square Terrace Apron (`x = -1.1, z = -15.7`)
  const sqY = terrainHeightAt(-1.1, -15.7);
  parts.push(
    cylPart(2.85, 3.05, 0.12, 16, -1.1, sqY - 0.01, -15.75, season.id === 'winter' ? '#EDF4FA' : theme.plazaHex, theme.plazaMedallionHex)
  );
  // Decorative stone ring pavers in the center of the Village Square
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    parts.push(
      boxPart(
        0.48,
        0.05,
        0.34,
        0.02,
        -1.1 + Math.cos(a) * 2.45,
        sqY + 0.04,
        -15.75 + Math.sin(a) * 2.45,
        i % 2 === 0 ? '#FAF3E6' : theme.plazaMedallionHex,
        '#B5A084',
        -a
      )
    );
  }

  // 2. GRAND HOBBIT-STYLE BUNNY BURROW MOUND (`x = -1.95, z = -18.65`) — Where the Bunny Queue Begins!
  const bx = -1.95;
  const bz = -18.65;
  const by = terrainHeightAt(bx, bz);

  // Lush layered biome / snow dome over the burrow
  const mainDome = new THREE.SphereGeometry(2.25, 16, 12);
  mainDome.scale(1.18, 0.78, 0.92);
  mainDome.translate(bx, by + 0.52, bz - 0.25);
  parts.push(bakeVertexColorGradient(mainDome, domeTop, domeBot, true));

  const upperTurf = new THREE.SphereGeometry(1.45, 12, 10);
  upperTurf.scale(1.15, 0.65, 0.88);
  upperTurf.translate(bx + 0.35, by + 1.38, bz - 0.45);
  parts.push(bakeVertexColorGradient(upperTurf, domeTop, domeBot, true));

  // Retaining ashlar stone wing-walls flanking the burrow facade
  [-1.75, 1.75].forEach(wx => {
    parts.push(
      boxPart(1.15, 1.15, 0.48, 0.04, bx + wx, by + 0.56, bz + 0.92, '#E5D8C3', '#AE9A80', wx < 0 ? 0.22 : -0.22)
    );
    parts.push(
      boxPart(1.24, 0.12, 0.56, 0.025, bx + wx, by + 1.16, bz + 0.92, '#BA804D', '#87542D', wx < 0 ? 0.22 : -0.22)
    );
  });

  // Grand Round Oak Portal Frame (`r = 0.98m` right at `z = -17.65` where `rabbitQueueCurve` starts!)
  const archTorus = new THREE.TorusGeometry(0.95, 0.16, 10, 22, Math.PI);
  archTorus.translate(bx, by + 0.42, bz + 1.05);
  parts.push(bakeVertexColorGradient(archTorus, '#A86E3D', '#6E4220', true));

  [-0.95, 0.95].forEach(px => {
    parts.push(boxPart(0.30, 0.85, 0.32, 0.03, bx + px, by + 0.42, bz + 1.05, '#965E32', '#633B1C'));
  });

  // Warm Golden-Lit Interior Portal Disc (so bunnies emerge from a cozy glowing home!)
  const portalDisc = new THREE.CylinderGeometry(0.86, 0.86, 0.08, 18);
  portalDisc.rotateX(Math.PI * 0.5);
  portalDisc.translate(bx, by + 0.52, bz + 0.96);
  glowParts.push(bakeVertexColorGradient(portalDisc, '#FFF3B0', '#FFB703', false));

  // Sculpted Bunny-Ear Roof Finials + Giant Golden 3D Carrot Crest above the Burrow Archway!
  [-0.36, 0.36].forEach(ex => {
    const earOuter = new THREE.SphereGeometry(0.22, 10, 8);
    earOuter.scale(0.68, 1.85, 0.42);
    earOuter.rotateZ(ex < 0 ? 0.14 : -0.14);
    earOuter.translate(bx + ex, by + 1.72, bz + 0.98);
    parts.push(bakeVertexColorGradient(earOuter, '#FFF8EE', '#DFCBB2', true));

    const earInner = new THREE.SphereGeometry(0.13, 8, 6);
    earInner.scale(0.62, 1.45, 0.35);
    earInner.rotateZ(ex < 0 ? 0.14 : -0.14);
    earInner.translate(bx + ex, by + 1.70, bz + 1.06);
    parts.push(bakeVertexColorGradient(earInner, '#FF9EBB', '#E86F92', true));
  });

  // Golden 3D Carrot Emblem Plaque over the Portal
  const carrotBody = new THREE.ConeGeometry(0.16, 0.62, 8);
  carrotBody.rotateZ(Math.PI * 0.5);
  carrotBody.translate(bx, by + 1.42, bz + 1.22);
  parts.push(bakeVertexColorGradient(carrotBody, '#FF922B', '#E8590C', true));
  const carrotLeaves = new THREE.ConeGeometry(0.14, 0.26, 6);
  carrotLeaves.rotateZ(-Math.PI * 0.5);
  carrotLeaves.translate(bx - 0.34, by + 1.42, bz + 1.22);
  parts.push(bakeVertexColorGradient(carrotLeaves, '#69DB7C', '#2F9E44', true));

  // Two Round Glowing Hobbit Windows flanking the Burrow Door + Flowerboxes
  [-1.68, 1.68].forEach(wx => {
    const winFrame = new THREE.TorusGeometry(0.28, 0.055, 8, 16);
    winFrame.rotateY(wx < 0 ? 0.22 : -0.22);
    winFrame.translate(bx + wx, by + 0.72, bz + 1.18);
    parts.push(bakeVertexColorGradient(winFrame, '#8C5830', '#593419', true));

    const winPane = new THREE.CylinderGeometry(0.25, 0.25, 0.04, 14);
    winPane.rotateX(Math.PI * 0.5);
    winPane.rotateY(wx < 0 ? 0.22 : -0.22);
    winPane.translate(bx + wx, by + 0.72, bz + 1.16);
    glowParts.push(bakeVertexColorGradient(winPane, '#FFF6CC', '#FFD166', false));

    parts.push(
      boxPart(0.62, 0.14, 0.20, 0.02, bx + wx, by + 0.38, bz + 1.24, '#AD7342', '#7A4D27', wx < 0 ? 0.22 : -0.22)
    );
  });

  // Brick Chimney Stack on top of the Bunny Burrow
  parts.push(boxPart(0.42, 0.95, 0.42, 0.03, bx - 0.9, by + 2.02, bz + 0.05, '#D96B52', '#9E3F2C'));
  parts.push(boxPart(0.52, 0.12, 0.52, 0.02, bx - 0.9, by + 2.50, bz + 0.05, accentHex));

  // 3. Village Stone Wishing Well (`well.js` recipe at `x = -3.75, z = -14.95`)
  appendStoneWellParts(parts, -3.75, terrainHeightAt(-3.75, -14.95), -14.95, accentHex);

  // 4. Village Signboard & Coopered Barrels around the Square
  appendSignboardParts(parts, 1.35, terrainHeightAt(1.35, -14.35), -14.35, -0.35, accentHex);
  appendCooperedBarrelParts(parts, -4.65, terrainHeightAt(-4.65, -15.35), -15.35, 1.0);
  appendCooperedBarrelParts(parts, -4.25, terrainHeightAt(-4.25, -15.65), -15.65, 0.86);
  appendCooperedBarrelParts(parts, 4.45, terrainHeightAt(4.45, -15.25), -15.25, 1.0);
}

/**
 * Stone Draw-Well (`3dviz-pro-max/props/well.js` recipe):
 * Courser stone cylinder + coping ring + twin oak posts + pitched shingle roof + windlass & bucket!
 */
function appendStoneWellParts(
  parts: THREE.BufferGeometry[],
  wx: number,
  wy: number,
  wz: number,
  roofHex: string
): void {
  // Stone masonry drum + coping torus
  parts.push(cylPart(0.56, 0.62, 0.68, 12, wx, wy + 0.34, wz, '#DED3C1', '#9E8E78'));
  const coping = new THREE.TorusGeometry(0.58, 0.075, 8, 16);
  coping.rotateX(Math.PI * 0.5);
  coping.translate(wx, wy + 0.68, wz);
  parts.push(bakeVertexColorGradient(coping, '#EFE6D5', '#B5A38B', true));

  // Water disc inside well
  parts.push(cylPart(0.46, 0.46, 0.06, 12, wx, wy + 0.52, wz, '#4FC3E0', '#277DA1'));

  // Twin upright timber posts + windlass spindle + hanging oak bucket
  [-0.48, 0.48].forEach(px => {
    parts.push(boxPart(0.11, 1.18, 0.11, 0.02, wx + px, wy + 1.24, wz, '#8C5830', '#593419'));
  });
  parts.push(cylPart(0.055, 0.055, 0.96, 8, wx, wy + 1.42, wz, '#BA804D', '#7D4F28', 0, Math.PI * 0.5));
  parts.push(cylPart(0.13, 0.10, 0.22, 8, wx, wy + 1.06, wz, '#AD7342', '#6E4220'));

  // Pitched A-frame well roof
  [-0.36, 0.36].forEach(sideZ => {
    const slope = new RoundedBoxGeometry(1.36, 0.08, 0.82, 2, 0.02);
    slope.rotateX(sideZ < 0 ? 0.55 : -0.55);
    slope.translate(wx, wy + 1.92, wz + sideZ * 0.85);
    parts.push(bakeVertexColorGradient(slope, roofHex, undefined, true));
  });
  parts.push(boxPart(1.42, 0.09, 0.12, 0.02, wx, wy + 2.14, wz, '#87542D', '#593419'));
}

/**
 * Coopered Oak Barrel with Iron Hoops (`3dviz-pro-max/props/barrel.js` recipe)
 */
function appendCooperedBarrelParts(
  parts: THREE.BufferGeometry[],
  bx: number,
  by: number,
  bz: number,
  scale = 1.0
): void {
  const h = 0.62 * scale;
  const rMid = 0.24 * scale;
  const rEnd = 0.19 * scale;
  parts.push(cylPart(rMid, rEnd, h * 0.5, 10, bx, by + h * 0.25, bz, '#C68850', '#8C5830'));
  parts.push(cylPart(rEnd, rMid, h * 0.5, 10, bx, by + h * 0.75, bz, '#D49A64', '#9E6638'));
  [0.14, 0.48, 0.84].forEach(ht => {
    const r = ht === 0.48 ? rMid * 1.02 : rEnd * 1.06;
    const hoop = new THREE.TorusGeometry(r, 0.018 * scale, 6, 12);
    hoop.rotateX(Math.PI * 0.5);
    hoop.translate(bx, by + h * ht, bz);
    parts.push(bakeVertexColorGradient(hoop, '#49454E', '#252329', true));
  });
}

/**
 * Scalloped-Awning Village Market Stall (`3dviz-pro-max/buildings/market-stall.js` recipe)
 * stocked with Harvest Crates of Carrots, Apples & Honey Barrels!
 */
function appendMarketStallParts(
  parts: THREE.BufferGeometry[],
  mx: number,
  my: number,
  mz: number,
  rotY: number,
  stripeHexA: string,
  stripeHexB: string,
  isCarrotStall: boolean
): void {
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const toW = (lx: number, lz: number): [number, number] => [
    mx + lx * cosY + lz * sinY,
    mz - lx * sinY + lz * cosY
  ];

  // 4 Corner Timber Posts
  [
    [-1.08, -0.58],
    [1.08, -0.58],
    [-1.08, 0.58],
    [1.08, 0.58]
  ].forEach(([lx, lz]) => {
    const [wx, wz] = toW(lx, lz);
    const postH = lz > 0 ? 1.68 : 1.92;
    parts.push(boxPart(0.10, postH, 0.10, 0.02, wx, my + postH * 0.5, wz, '#8C5830', '#593419', rotY));
  });

  // Counter Apron & Plank Tabletop
  const [cx, cz] = toW(0, 0.12);
  parts.push(boxPart(2.26, 0.68, 0.88, 0.03, cx, my + 0.34, cz, '#CE925A', '#8E5A31', rotY));
  parts.push(boxPart(2.40, 0.09, 1.02, 0.02, cx, my + 0.72, cz, '#E5B27E', '#AD7342', rotY));

  // Striped Scalloped Cloth Canopy (`7` alternating awning stripes + front valance!)
  const stripeCount = 7;
  const totalW = 2.48;
  const sw = totalW / stripeCount;
  for (let s = 0; s < stripeCount; s++) {
    const lx = -totalW * 0.5 + sw * (s + 0.5);
    const [sx, sz] = toW(lx, 0.04);
    const col = s % 2 === 0 ? stripeHexA : stripeHexB;
    const stripeGeo = new RoundedBoxGeometry(sw + 0.015, 0.075, 1.56, 2, 0.02);
    stripeGeo.rotateX(0.16);
    stripeGeo.rotateY(rotY);
    stripeGeo.translate(sx, my + 1.82, sz);
    parts.push(bakeVertexColorGradient(stripeGeo, col, undefined, true));

    // Scalloped front valance tab
    const [vx, vz] = toW(lx, 0.80);
    parts.push(boxPart(sw * 0.92, 0.16, 0.06, 0.02, vx, my + 1.64, vz, col, undefined, rotY));
  }

  // 3 Wooden Display Crates on the Counter filled with Produce!
  [-0.68, 0, 0.68].forEach((lx, idx) => {
    const [kx, kz] = toW(lx, 0.14);
    parts.push(boxPart(0.54, 0.18, 0.52, 0.02, kx, my + 0.85, kz, '#C68850', '#8C5830', rotY));
    const prodCol = isCarrotStall
      ? idx === 1
        ? '#EF476F'
        : '#FB8500'
      : idx === 1
        ? '#9D6BFF'
        : '#FFD166';
    for (let p = -1; p <= 1; p++) {
      const [px, pz] = toW(lx + p * 0.13, 0.14 + (p % 2) * 0.08);
      const item = new THREE.SphereGeometry(0.10, 7, 6);
      item.translate(px, my + 0.97, pz);
      parts.push(bakeVertexColorGradient(item, prodCol, undefined, true));
    }
  });

  // Flanking Coopered Barrels beside each Market Stall
  const [b1x, b1z] = toW(-1.46, 0.18);
  const [b2x, b2z] = toW(1.46, 0.25);
  appendCooperedBarrelParts(parts, b1x, my, b1z, 0.92);
  appendCooperedBarrelParts(parts, b2x, my, b2z, 0.82);
}

function appendSignboardParts(
  parts: THREE.BufferGeometry[],
  sx: number,
  sy: number,
  sz: number,
  rotY: number,
  accentHex: string
): void {
  parts.push(boxPart(0.11, 1.65, 0.11, 0.02, sx, sy + 0.82, sz, '#87542D', '#593419', rotY));
  const armX = sx + Math.cos(rotY) * 0.32;
  const armZ = sz - Math.sin(rotY) * 0.32;
  parts.push(boxPart(0.76, 0.09, 0.09, 0.015, armX, sy + 1.52, armZ, '#87542D', '#593419', rotY));
  parts.push(boxPart(0.62, 0.42, 0.07, 0.02, armX + Math.cos(rotY) * 0.06, sy + 1.22, armZ - Math.sin(rotY) * 0.06, '#FFF8EC', '#DFCBB2', rotY));
  parts.push(boxPart(0.46, 0.14, 0.09, 0.02, armX + Math.cos(rotY) * 0.06, sy + 1.24, armZ - Math.sin(rotY) * 0.06, accentHex, undefined, rotY));
}

function appendWindmillParts(
  parts: THREE.BufferGeometry[],
  envGroup: THREE.Group,
  accentHex: string,
  wx: number,
  wy: number,
  wz: number
): THREE.Group {
  const tower = new THREE.CylinderGeometry(0.72, 1.12, 2.45, 10);
  tower.translate(wx, wy + 1.22, wz);
  parts.push(bakeVertexColorGradient(tower, '#FAF3E6', '#D8C8B0', true));

  const roof = new THREE.ConeGeometry(0.94, 0.95, 10);
  roof.translate(wx, wy + 2.88, wz);
  parts.push(bakeVertexColorGradient(roof, accentHex, undefined, true));

  const bladeParts: THREE.BufferGeometry[] = [];
  bladeParts.push(
    bakeVertexColorGradient(new THREE.SphereGeometry(0.17, 8, 8), '#7A4D27', '#543218', true)
  );
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const spar = new RoundedBoxGeometry(0.08, 1.92, 0.08, 1, 0.015);
    spar.translate(0, 0.96, 0);
    spar.rotateZ(ang);
    bladeParts.push(bakeVertexColorGradient(spar, '#8C5830', '#633B1C', true));

    const sail = new RoundedBoxGeometry(0.38, 1.42, 0.03, 1, 0.01);
    sail.translate(0.19, 1.10, 0.02);
    sail.rotateZ(ang);
    bladeParts.push(bakeVertexColorGradient(sail, '#FFFDF7', '#EAE0CE', true));
  }

  const bladesPivot = new THREE.Group();
  bladesPivot.position.set(wx, wy + 2.22, wz + 0.86);
  const bladesMesh = new THREE.Mesh(
    mergeGeometries(bladeParts, false),
    getCozyWoodCartMaterial()
  );
  bladesMesh.castShadow = true;
  bladesPivot.add(bladesMesh);
  envGroup.add(bladesPivot);
  return bladesPivot;
}

/**
 * Builds the Shared Central Bunny Corral (`Chuồng Thỏ Chung` at `x ∈ [-5.80, +5.80], z ∈ [-11.65, -8.18]`):
 * - Solid continuous honey-oak front fence wings (`x = -7.65..-1.22` & `+1.22..+7.65`)
 * - STRICTLY ONE Grand Wide Central Exit Gate (`x = -1.15 .. +1.15` = `2.30m` wide!) crowned by the Station Clock Archway
 * - 3 Perpendicular Timber Entry Archways (`West` at `-5.80, -9.95`, `North` at `-1.75, -11.65`, `East` at `+5.80, -9.95`)
 * - 2 Cute Clover & Carrot Grazing Islands (`x = ±2.55, z = -9.95`) inside the Butterfly Loops
 * - Planked Timber Boarding Deck & 8 Slanted Bay Step Ramps!
 */
function appendSharedBunnyCorralAndGates(
  parts: THREE.BufferGeometry[],
  groundParts: THREE.BufferGeometry[],
  glowParts: THREE.BufferGeometry[],
  theme: WorldThemeConfig
): void {
  const accentHex = theme.trimAccentHex;
  const fTop = theme.biomeFenceTopHex;
  const fBot = theme.biomeFenceBotHex;
  const frontZ = -8.18;
  const backZ = -11.65;

  // 1. Solid Left & Right Front Fence Wings — ONLY ONE Central Gate Opening (`|x| < 1.18`)!
  for (let fx = -7.6; fx <= 7.6; fx += 0.42) {
    if (Math.abs(fx) < 1.22) continue;
    parts.push(boxPart(0.13, 0.76, 0.09, 0.02, fx, 0.38, frontZ, fTop, fBot));
  }
  [-4.45, 4.45].forEach(spanCenterX => {
    parts.push(boxPart(6.45, 0.075, 0.065, 0.015, spanCenterX, 0.56, frontZ, fTop, fBot));
    parts.push(boxPart(6.45, 0.075, 0.065, 0.015, spanCenterX, 0.29, frontZ, fTop, fBot));
  });

  // 2. Back Corral Fence (`z = -11.65`, leaving clean North Entry Gate opening at `x = -1.75`)
  for (let bx = -5.8; bx <= 5.8; bx += 0.48) {
    if (Math.abs(bx - -1.75) < 0.74) continue;
    parts.push(boxPart(0.12, 0.74, 0.09, 0.02, bx, 0.37, backZ, fTop, fBot));
  }
  [
    [-4.15, 3.3],
    [2.4, 6.8]
  ].forEach(([cx, spanW]) => {
    parts.push(boxPart(spanW, 0.07, 0.06, 0.015, cx, 0.54, backZ, fTop, fBot));
    parts.push(boxPart(spanW, 0.07, 0.06, 0.015, cx, 0.28, backZ, fTop, fBot));
  });

  // 3. West & East Side Corral Fences (`x = ±5.80`, leaving clean West & East Entry Gate openings at `z = -9.95`)
  [-5.8, 5.8].forEach(sx => {
    for (let sz = -11.6; sz <= -8.22; sz += 0.48) {
      if (Math.abs(sz - -9.95) < 0.74) continue;
      parts.push(boxPart(0.09, 0.74, 0.12, 0.02, sx, 0.37, sz, fTop, fBot));
    }
    [
      [-11.18, 0.96],
      [-8.68, 1.02]
    ].forEach(([cz, spanL]) => {
      parts.push(boxPart(0.06, 0.07, spanL, 0.015, sx, 0.54, cz, fTop, fBot));
      parts.push(boxPart(0.06, 0.07, spanL, 0.015, sx, 0.28, cz, fTop, fBot));
    });
  });

  // 4. Three Pastel Honey-Wood Entry Archways (`West`, `North`, `East` gates into the Shared Corral!)
  const entryColors = ['#FFAE6B', accentHex, '#6BE2A2'];
  CORRAL_ENTRY_ARCHES.forEach((arch, idx) => {
    const cosY = Math.cos(arch.rotY);
    const sinY = Math.sin(arch.rotY);
    [-0.72, 0.72].forEach(off => {
      const px = arch.archX + off * cosY;
      const pz = arch.archZ - off * sinY;
      parts.push(boxPart(0.18, 1.42, 0.18, 0.03, px, 0.71, pz, '#E2A466', '#B8783E', arch.rotY));
    });
    parts.push(boxPart(1.74, 0.20, 0.32, 0.035, arch.archX, 1.48, arch.archZ, entryColors[idx], undefined, arch.rotY));
    parts.push(boxPart(1.90, 0.11, 0.42, 0.025, arch.archX, 1.62, arch.archZ, '#FFF9ED', '#E5D3B3', arch.rotY));
  });

  // 5. ONE GRAND WIDE CENTRAL EXIT GATE (`x = -1.20 .. +1.20`) in Hopstop Milk-Cream & Strawberry!
  [-1.20, 1.20].forEach(gx => {
    parts.push(boxPart(0.26, 1.72, 0.26, 0.04, gx, 0.86, frontZ, '#FFF9ED', '#E3CCA6'));
    const brassOrb = new THREE.SphereGeometry(0.09, 8, 6);
    brassOrb.translate(gx, 1.78, frontZ);
    parts.push(bakeVertexColorGradient(brassOrb, '#FFE066', '#DFAC24', true));
  });
  parts.push(boxPart(2.88, 0.28, 0.44, 0.045, 0, 1.76, frontZ, '#FF8FA9', '#DF6482'));
  parts.push(boxPart(3.12, 0.12, 0.56, 0.03, 0, 1.94, frontZ, '#E2A466', '#BA7B42'));

  // Hopstop Station Clock Medallion crowning the Overhead Central Gate Beam!
  parts.push(cylPart(0.35, 0.35, 0.12, 16, 0, 2.20, frontZ, '#FF8FA9', '#DF6482', Math.PI * 0.5, 0));
  const clockFace = new THREE.CylinderGeometry(0.26, 0.26, 0.14, 16);
  clockFace.rotateX(Math.PI * 0.5);
  clockFace.translate(0, 2.20, frontZ + 0.01);
  glowParts.push(bakeVertexColorGradient(clockFace, '#FFFDF8', '#FFEAA8', false));

  // 5B. TWIN PANEL-08 SLANTED SLATTED HONEY-WOOD BUS SHELTERS (`x = ±4.75, z = -7.82`)!
  [-4.75, 4.75].forEach(sx => {
    // Slender warm honey-wood corner posts + rear slatted windscreen panel
    [-0.98, 0.98].forEach(ox => {
      parts.push(boxPart(0.11, 1.24, 0.11, 0.025, sx + ox, 0.72, -8.06, '#E2A466', '#B6773D'));
      parts.push(boxPart(0.10, 1.12, 0.10, 0.025, sx + ox, 0.66, -7.52, '#E2A466', '#B6773D'));
    });
    // Back slatted wood screen panel & cozy waiting bench inside shelter
    parts.push(boxPart(1.94, 0.74, 0.06, 0.02, sx, 0.62, -8.06, '#EBB47A', '#C8894D'));
    parts.push(boxPart(1.76, 0.08, 0.30, 0.025, sx, 0.42, -7.86, '#F2C088', '#C98B4E'));
    [-0.68, 0.68].forEach(bx => {
      parts.push(boxPart(0.09, 0.24, 0.24, 0.02, sx + bx, 0.28, -7.86, '#BA7B42', '#8F5829'));
    });
    // Signature Panel-08 Slanted Slatted Honey-Cedar Roof Canopy (7 distinct wood slats!)
    const slatCount = 7;
    const roofW = 2.32;
    const slatW = (roofW - (slatCount - 1) * 0.03) / slatCount;
    for (let s = 0; s < slatCount; s++) {
      const slatX = sx - roofW * 0.5 + slatW * 0.5 + s * (slatW + 0.03);
      const slat = new RoundedBoxGeometry(slatW, 0.075, 0.94, 1, 0.02);
      slat.rotateX(0.18);
      slat.translate(slatX, 1.32, -7.78);
      parts.push(
        bakeVertexColorGradient(slat, s % 2 === 0 ? '#E8AD70' : '#DDA062', '#BA7B42', true)
      );
    }
    // Cross-beams supporting roof slats
    [-7.98, -7.58].forEach(bz => {
      parts.push(boxPart(2.26, 0.07, 0.08, 0.02, sx, 1.24 + (bz + 7.78) * -0.18, bz, '#C6864A', '#9A602E'));
    });
  });

  // 5C. ICONIC PANEL-08 ROUND LOLLIPOP "HOPSTOP" BUS-STOP SIGNS (`x = ±3.18` & `-1.65`)!
  [-3.18, 3.18].forEach(lx => {
    const lz = -7.54;
    // Cream pole with cozy round base
    parts.push(cylPart(0.10, 0.13, 0.12, 10, lx, 0.20, lz, '#FFF9ED', '#E2CFAF'));
    parts.push(cylPart(0.038, 0.042, 1.18, 8, lx, 0.80, lz, '#FFFDF8', '#E5D5B8'));
    // Strawberry-Pink & Milk-Cream Round Bus-Stop Disc!
    parts.push(cylPart(0.24, 0.24, 0.065, 16, lx, 1.44, lz, '#FF8FA9', '#DF6482', Math.PI * 0.5, 0));
    parts.push(cylPart(0.17, 0.17, 0.078, 16, lx, 1.44, lz, '#FFFDF8', '#F2E6D2', Math.PI * 0.5, 0));
    parts.push(cylPart(0.065, 0.065, 0.088, 12, lx, 1.44, lz, '#5C3B28', '#462B1C', Math.PI * 0.5, 0));
  });

  // 6. Two Cozy Clover & Carrot Grazing Islands inside the West & East Butterfly Loops (`x = ±2.45, z = -9.98`)!
  [-2.45, 2.45].forEach(ix => {
    parts.push(cylPart(0.66, 0.72, 0.11, 12, ix, 0.055, -9.98, '#E6BA86', '#C2905B'));
    parts.push(cylPart(0.58, 0.62, 0.15, 12, ix, 0.095, -9.98, '#AEE68E', '#7BC464'));
    parts.push(boxPart(0.56, 0.16, 0.28, 0.025, ix, 0.20, -9.98, '#E2A466', '#B6773D'));
    [-0.14, 0, 0.14].forEach(cxOff => {
      const miniCarrot = new THREE.SphereGeometry(0.068, 7, 6);
      miniCarrot.scale(1.2, 0.85, 0.85);
      miniCarrot.translate(ix + cxOff, 0.30, -9.98);
      parts.push(bakeVertexColorGradient(miniCarrot, '#FFA557', '#E67A28', true));
    });
  });

  // 7. PANEL-08 WARM BUTTER-CREAM TILED SIDEWALK PLATFORM (`Z = -7.68`) + CURB!
  const tileCols = 14;
  const tileW = 15.6 / tileCols;
  for (let c = 0; c < tileCols; c++) {
    const tx = -7.8 + tileW * (c + 0.5);
    const slabShade = c % 2 === 0 ? '#FCEEC3' : '#F8E6B3';
    groundParts.push(
      boxPart(tileW - 0.045, 0.17, 0.96, 0.025, tx, 0.085, -7.68, slabShade, '#DEC48C')
    );
  }
  // Raised rounded milk-cream sidewalk curb edge facing the bus bays
  groundParts.push(boxPart(15.6, 0.18, 0.13, 0.03, 0, 0.09, -7.16, '#FFF8E2', '#DEC48C'));
  groundParts.push(boxPart(15.4, 0.025, 0.06, 0.008, 0, 0.182, -7.16, '#FFE066', '#E5B43B'));

  for (let slot = 0; slot < 8; slot++) {
    const isVip = slot === 0;
    const bayIdx = slot - 1;
    const pose = getSlantedBayWorldPose(bayIdx, isVip);
    groundParts.push(boxPart(0.88, 0.09, 0.24, 0.025, pose.x + 0.18, 0.05, -7.02, '#FFF8E2', '#DEC48C'));
  }
}

/**
 * Surrounds West, East, and South sides of the puzzle courtyard with rich, grounded 3D vignettes:
 * - West (`x = -10.2 .. -14.5`): 2 Raised Carrot & Cabbage Farm Plots, Golden Hay Bales, Split-Rail Fence
 * - East (`x = +10.2 .. +14.5`): Wishing Well #2, 3 Pastel Wooden Beehives (Apiary), Picnic Table & Split-Rail Fence
 * - South (`z = +10.5 .. +13.5`): Low Ashlar Stone Garden Walls, Planter Boxes, Barrels & Village Signpost!
 */
function appendSurroundingBiomesArchitecture(
  parts: THREE.BufferGeometry[],
  theme: WorldThemeConfig
): void {
  const fTop = theme.biomeFenceTopHex;
  const fBot = theme.biomeFenceBotHex;
  // --- WEST GARDEN PLOTS (`x = -11.55`) ---
  [-1.6, 3.6].forEach(fz => {
    const fy = terrainHeightAt(-11.55, fz);
    // Border beams tinted to biome style
    parts.push(boxPart(2.55, 0.22, 0.14, 0.02, -11.55, fy + 0.11, fz - 1.55, fTop, fBot));
    parts.push(boxPart(2.55, 0.22, 0.14, 0.02, -11.55, fy + 0.11, fz + 1.55, fTop, fBot));
    parts.push(boxPart(0.14, 0.22, 3.24, 0.02, -12.76, fy + 0.11, fz, fTop, fBot));
    parts.push(boxPart(0.14, 0.22, 3.24, 0.02, -10.34, fy + 0.11, fz, fTop, fBot));
    // Rich bed floor matched to biome
    const bedTop =
      theme.ornamentKind === 'bakery'
        ? '#FFE4EE'
        : theme.ornamentKind === 'tropical'
          ? '#F6DFAA'
          : theme.ornamentKind === 'royal'
            ? '#EFE4FF'
            : theme.ornamentKind === 'galaxy'
              ? '#49529E'
              : '#6B442A';
    const bedBot =
      theme.ornamentKind === 'bakery'
        ? '#E3A4BC'
        : theme.ornamentKind === 'tropical'
          ? '#D4B06C'
          : theme.ornamentKind === 'royal'
            ? '#C8B0EC'
            : theme.ornamentKind === 'galaxy'
              ? '#2D3473'
              : '#4A2D1A';
    parts.push(boxPart(2.32, 0.14, 3.02, 0.02, -11.55, fy + 0.07, fz, bedTop, bedBot));
    if (theme.ornamentKind === 'meadow') {
      [-0.72, -0.24, 0.24, 0.72].forEach(rx => {
        parts.push(boxPart(0.32, 0.09, 2.76, 0.03, -11.55 + rx, fy + 0.16, fz, '#7D5133', '#563520'));
      });
    }
  });

  // Meadow-specific Hay Bales & Barrels ONLY in Meadow; other worlds replace this zone with signature biome landmarks!
  if (theme.ornamentKind === 'meadow') {
    [
      [-11.2, 6.85, 0.15],
      [-12.05, 7.15, -0.35],
      [-11.55, 7.0, 0.55]
    ].forEach(([hx, hz, ry], idx) => {
      const hy = terrainHeightAt(hx, hz) + (idx === 2 ? 0.48 : 0);
      const bale = new THREE.CylinderGeometry(0.38, 0.38, 0.76, 12);
      bale.rotateZ(Math.PI * 0.5);
      bale.rotateY(ry);
      bale.translate(hx, hy + 0.34, hz);
      parts.push(bakeVertexColorGradient(bale, '#FAD66B', '#D49E35', true));
    });
    appendCooperedBarrelParts(parts, -10.35, terrainHeightAt(-10.35, 1.05), 1.05, 0.95);
    appendCooperedBarrelParts(parts, -10.55, terrainHeightAt(-10.55, 1.55), 1.55, 0.82);
  }

  // West & East Split-Rail Biome Fences (`x = ±9.55, z = -4.2 .. +8.4`)
  [-9.55, 9.55].forEach(sideX => {
    for (let fz = -4.0; fz <= 8.0; fz += 2.4) {
      const fy = terrainHeightAt(sideX, fz);
      parts.push(boxPart(0.12, 0.68, 0.12, 0.02, sideX, fy + 0.34, fz, fTop, fBot));
      if (fz < 8.0) {
        parts.push(boxPart(0.06, 0.07, 2.45, 0.015, sideX, fy + 0.52, fz + 1.2, fTop, fBot));
        parts.push(boxPart(0.06, 0.07, 2.45, 0.015, sideX, fy + 0.28, fz + 1.2, fTop, fBot));
      }
    }
  });

  // --- EAST WISHING-WELL GROVE & PICNIC AREA (`x = +11.45`) ---
  appendStoneWellParts(parts, 11.45, terrainHeightAt(11.45, 0.55), 0.55, theme.trimAccentHex);

  if (theme.ornamentKind === 'meadow') {
    // 3 Cute Pastel Wooden Beehives (`Apiary`) exclusive to Meadow!
    [
      [11.45, -3.65, '#FFE066'],
      [12.15, -3.05, '#FF9EBB'],
      [11.35, -2.35, '#8CE99A']
    ].forEach(([bx, bz, roofCol]) => {
      const by = terrainHeightAt(bx as number, bz as number);
      parts.push(boxPart(0.56, 0.16, 0.56, 0.02, bx as number, by + 0.08, bz as number, '#87542D', '#593419'));
      parts.push(boxPart(0.48, 0.52, 0.48, 0.03, bx as number, by + 0.42, bz as number, '#FFFDF7', '#E4D8C5'));
      const hRoof = new THREE.ConeGeometry(0.44, 0.34, 4);
      hRoof.rotateY(Math.PI * 0.25);
      hRoof.translate(bx as number, by + 0.84, bz as number);
      parts.push(bakeVertexColorGradient(hRoof, roofCol as string, undefined, true));
    });
  }

  // Cozy Picnic Table & Twin Benches (`x = +11.35, z = +4.85`)
  const py = terrainHeightAt(11.35, 4.85);
  parts.push(boxPart(1.15, 0.08, 1.75, 0.02, 11.35, py + 0.56, 4.85, fTop, fBot));
  parts.push(boxPart(0.85, 0.52, 0.12, 0.02, 11.35, py + 0.28, 4.25, fBot, '#593419'));
  parts.push(boxPart(0.85, 0.52, 0.12, 0.02, 11.35, py + 0.28, 5.45, fBot, '#593419'));
  [-0.78, 0.78].forEach(bxOff => {
    parts.push(boxPart(0.32, 0.07, 1.65, 0.015, 11.35 + bxOff, py + 0.34, 4.85, fTop, fBot));
  });

  // --- SOUTH FOREGROUND ENTRANCE (`z = +10.6 .. +12.8`) ---
  [-5.2, 5.2].forEach(wx => {
    const sy = terrainHeightAt(wx, 10.75);
    parts.push(boxPart(4.4, 0.42, 0.36, 0.03, wx, sy + 0.21, 10.75, theme.plazaHex, theme.plazaMedallionHex));
    parts.push(boxPart(4.55, 0.09, 0.44, 0.02, wx, sy + 0.45, 10.75, '#FAF3E6', theme.walkwayTrimHex));
    parts.push(boxPart(1.65, 0.28, 0.52, 0.02, wx * 0.45, terrainHeightAt(wx * 0.45, 10.85) + 0.14, 10.85, fTop, fBot));
  });
  appendSignboardParts(parts, -8.35, terrainHeightAt(-8.35, 10.65), 10.65, 0.35, theme.trimAccentHex);
  appendCooperedBarrelParts(parts, 8.25, terrainHeightAt(8.25, 10.65), 10.65, 0.96);
  appendCooperedBarrelParts(parts, 8.75, terrainHeightAt(8.75, 10.95), 10.95, 0.82);
}

/**
 * Builds Unmistakable Biome-Exclusive 3D World Architecture & Hero Landmarks for Each of the 7 Worlds
 * (100% merged into staticWorldParts + warmGlowParts -> ZERO extra draw calls!):
 * - Tầng 2 (`bakery`): Giant Frosted Cupcakes, Pastel Macaron Towers, Striped Candy Canes & 3-Tier Cake!
 * - Tầng 3 (`sakura`): Vermilion Red Torii Shrine Gates, Glowing Chochin Paper Lanterns & Bamboo Groves!
 * - Tầng 4 (`tropical`): Sweeping Beach Palm Trees w/ Coconuts, Pink Flamingos, Surfboards & Ice-Cream Cones!
 * - Tầng 5 (`carnival`): Striped Circus Big-Top Tents, Glowing Ferris Wheel Skyline & Balloon Bouquets!
 * - Tầng 6 (`royal`): Fluted Marble & Gold Columns, Crystal Obelisk Spires & Golden Crown Fountain!
 * - Tầng 7 (`galaxy`): Floating Saturn-Ringed Mini-Planets, Bioluminescent Neon Crystals & Star-Gate Rings!
 */
function appendBiomeSignatureLandmarks(
  parts: THREE.BufferGeometry[],
  glowParts: THREE.BufferGeometry[],
  theme: WorldThemeConfig
): void {
  const kind = theme.ornamentKind;
  if (kind === 'meadow') return;

  if (kind === 'bakery') {
    // 1. 6 Giant 3D Frosted Cupcakes with Cherry Toppers!
    const cupcakes: Array<[number, number, string, string]> = [
      [-11.2, 7.1, '#FF9EBB', '#F06292'],
      [11.6, -3.1, '#A3F0D4', '#4ECDC4'],
      [-6.8, -8.7, '#FFE082', '#FFB74D'],
      [6.8, -8.7, '#CEB3FF', '#9D6BFF'],
      [-6.5, 10.7, '#FF9EBB', '#F06292'],
      [6.5, 10.7, '#A3F0D4', '#4ECDC4']
    ];
    cupcakes.forEach(([cx, cz, frostA, frostB]) => {
      const cy = terrainHeightAt(cx, cz);
      parts.push(cylPart(0.54, 0.38, 0.62, 10, cx, cy + 0.31, cz, '#E8A87C', '#B86E42'));
      const swirl1 = new THREE.SphereGeometry(0.56, 12, 8);
      swirl1.scale(1.06, 0.68, 1.06);
      swirl1.translate(cx, cy + 0.72, cz);
      parts.push(bakeVertexColorGradient(swirl1, frostA, frostB, true));
      const swirl2 = new THREE.SphereGeometry(0.36, 10, 8);
      swirl2.translate(cx, cy + 1.04, cz);
      parts.push(bakeVertexColorGradient(swirl2, '#FFFFFF', frostA, true));
      const cherry = new THREE.SphereGeometry(0.13, 8, 6);
      cherry.translate(cx, cy + 1.38, cz);
      parts.push(bakeVertexColorGradient(cherry, '#FF3B6B', '#B8143D', true));
    });

    // 2. 4 Stacked Pastel Macaron Towers!
    const macCols = ['#FF9EBB', '#A3F0D4', '#FFE599', '#D6B8FF'];
    [
      [-4.2, -14.2],
      [2.1, -14.3],
      [-10.4, 1.1],
      [10.4, 2.5]
    ].forEach(([mx, mz]) => {
      const my = terrainHeightAt(mx, mz);
      macCols.forEach((col, i) => {
        const yOff = my + 0.16 + i * 0.30;
        parts.push(cylPart(0.42 - i * 0.03, 0.42 - i * 0.03, 0.12, 12, mx, yOff, mz, col, '#E59BB5'));
        parts.push(cylPart(0.39 - i * 0.03, 0.39 - i * 0.03, 0.06, 12, mx, yOff + 0.09, mz, '#FFFDF7', '#F2E5D5'));
        parts.push(cylPart(0.42 - i * 0.03, 0.42 - i * 0.03, 0.10, 12, mx, yOff + 0.16, mz, col, '#E59BB5'));
      });
    });

    // 3. 6 Giant Striped Candy Canes framing Gate & Plaza!
    [
      [-2.1, -8.1],
      [2.1, -8.1],
      [-8.3, -4.5],
      [8.3, -4.5],
      [-8.3, 8.2],
      [8.3, 8.2]
    ].forEach(([kx, kz]) => {
      const ky = terrainHeightAt(kx, kz);
      for (let s = 0; s < 5; s++) {
        parts.push(
          cylPart(
            0.095,
            0.095,
            0.34,
            8,
            kx,
            ky + 0.17 + s * 0.34,
            kz,
            s % 2 === 0 ? '#FF4D79' : '#FFFFFF',
            s % 2 === 0 ? '#D92654' : '#F2DCE4'
          )
        );
      }
      const hook = new THREE.TorusGeometry(0.24, 0.09, 8, 12, Math.PI);
      hook.translate(kx + 0.24, ky + 1.84, kz);
      parts.push(bakeVertexColorGradient(hook, '#FF4D79', '#FFFFFF', true));
    });

    // 4. Giant 3-Tier Celebration Cake Monument in Village Square (`x = -0.35, z = -15.3`)!
    const ckx = -0.35;
    const ckz = -15.3;
    const cky = terrainHeightAt(ckx, ckz);
    parts.push(cylPart(1.15, 1.18, 0.56, 14, ckx, cky + 0.28, ckz, '#FFF4F7', '#F8BBD0'));
    parts.push(cylPart(0.84, 0.86, 0.50, 14, ckx, cky + 0.80, ckz, '#FFE8A3', '#F4C467'));
    parts.push(cylPart(0.54, 0.56, 0.44, 14, ckx, cky + 1.26, ckz, '#FF9EBB', '#F06292'));
    const candleFlame = new THREE.SphereGeometry(0.16, 8, 6);
    candleFlame.translate(ckx, cky + 1.85, ckz);
    glowParts.push(bakeVertexColorGradient(candleFlame, '#FFF3B0', '#FFB703', false));
    return;
  }

  if (kind === 'sakura') {
    // 1. 3 Iconic Vermilion Red Torii Shrine Gates (Central Gate, North Bridge, Village Square)!
    const appendTorii = (tx: number, tz: number, width: number, height: number) => {
      const ty = terrainHeightAt(tx, tz);
      const half = width * 0.5;
      [-half, half].forEach(ox => {
        parts.push(cylPart(0.14, 0.16, height, 8, tx + ox, ty + height * 0.5, tz, '#E63946', '#9E1926'));
        parts.push(cylPart(0.20, 0.22, 0.24, 8, tx + ox, ty + 0.12, tz, '#383038', '#1F1A20'));
      });
      // Lower tie beam (Nuki) & curved upper lintel (Kasagi) + black top cap!
      parts.push(boxPart(width + 0.72, 0.18, 0.20, 0.02, tx, ty + height - 0.52, tz, '#E63946', '#9E1926'));
      parts.push(boxPart(width + 1.22, 0.22, 0.34, 0.03, tx, ty + height + 0.05, tz, '#E63946', '#9E1926'));
      parts.push(boxPart(width + 1.38, 0.11, 0.40, 0.02, tx, ty + height + 0.21, tz, '#383038', '#1F1A20'));
      parts.push(boxPart(0.32, 0.42, 0.14, 0.02, tx, ty + height - 0.24, tz + 0.04, '#2A2226', '#161214'));
    };
    appendTorii(0, -8.18, 2.75, 2.45);
    appendTorii(-1.75, -13.65, 2.15, 2.20);
    appendTorii(-0.55, -16.15, 2.45, 2.35);

    // 2. 10 Glowing Red Japanese Chochin Paper Lanterns on Wooden Poles!
    [
      [-6.5, -8.5], [6.5, -8.5], [-8.6, -2.5], [8.6, -2.5],
      [-8.6, 4.5], [8.6, 4.5], [-4.5, 10.6], [4.5, 10.6],
      [-4.2, -14.3], [2.2, -14.3]
    ].forEach(([lx, lz]) => {
      const ly = terrainHeightAt(lx, lz);
      parts.push(cylPart(0.055, 0.07, 1.85, 6, lx, ly + 0.92, lz, '#7A3E24', '#4A2212'));
      parts.push(boxPart(0.45, 0.07, 0.07, 0.015, lx + 0.16, ly + 1.80, lz, '#7A3E24', '#4A2212'));
      const lantern = new THREE.SphereGeometry(0.22, 10, 8);
      lantern.scale(0.88, 1.32, 0.88);
      lantern.translate(lx + 0.30, ly + 1.50, lz);
      glowParts.push(bakeVertexColorGradient(lantern, '#FF5C77', '#D92647', false));
    });

    // 3. 8 Tall Segmented Green Bamboo Groves!
    [
      [-11.4, 6.8], [-12.2, 7.2], [11.6, -3.2], [12.3, -2.6],
      [-10.6, 1.2], [10.6, 2.6], [-8.8, 11.1], [8.8, 11.1]
    ].forEach(([bx, bz]) => {
      const by = terrainHeightAt(bx, bz);
      for (let s = 0; s < 3; s++) {
        const ox = (s - 1) * 0.24;
        const oz = (s % 2) * 0.18;
        const h = 2.35 + s * 0.35;
        parts.push(cylPart(0.07, 0.09, h, 7, bx + ox, by + h * 0.5, bz + oz, '#7AD957', '#3D8C34'));
      }
    });
    return;
  }

  if (kind === 'tropical') {
    // 1. 10 Sweeping Curved Tropical Palm Trees with Starburst Fronds & Coconuts!
    const palmSpots: Array<[number, number, number]> = [
      [-11.2, 6.8, 0.25], [-10.8, -5.2, -0.2], [11.4, -3.2, -0.25], [11.2, 6.8, 0.2],
      [-6.8, -8.8, 0.18], [6.8, -8.8, -0.18], [-7.2, 10.9, 0.22], [7.2, 10.9, -0.22],
      [-4.6, -14.5, 0.15], [2.4, -14.6, -0.15]
    ];
    palmSpots.forEach(([px, pz, lean]) => {
      const py = terrainHeightAt(px, pz);
      let topX = px;
      let topY = py;
      for (let seg = 0; seg < 5; seg++) {
        const sx = px + lean * seg * 0.34;
        const sy = py + 0.28 + seg * 0.52;
        parts.push(cylPart(0.12 - seg * 0.01, 0.15 - seg * 0.01, 0.56, 7, sx, sy, pz, '#C88D55', '#87542B'));
        topX = sx;
        topY = sy + 0.28;
      }
      // 6 lush radiating green palm fronds + 3 brown coconuts!
      for (let f = 0; f < 6; f++) {
        const ang = (f / 6) * Math.PI * 2;
        const frond = new THREE.ConeGeometry(0.24, 1.35, 5);
        frond.scale(1, 1, 0.28);
        frond.rotateZ(Math.PI * 0.38);
        frond.rotateY(ang);
        frond.translate(topX + Math.cos(ang) * 0.58, topY + 0.08, pz - Math.sin(ang) * 0.58);
        parts.push(bakeVertexColorGradient(frond, '#4CE068', '#1F9640', true));
      }
      for (let c = 0; c < 3; c++) {
        const a = (c / 3) * Math.PI * 2;
        const nut = new THREE.SphereGeometry(0.11, 7, 6);
        nut.translate(topX + Math.cos(a) * 0.15, topY - 0.10, pz + Math.sin(a) * 0.15);
        parts.push(bakeVertexColorGradient(nut, '#7D4B24', '#4A2B12', true));
      }
    });

    // 2. 6 Colorful Surfboards planted vertically in Golden Sand!
    [
      [-8.5, -1.5, '#FF5C8A'], [-8.5, 4.8, '#00C2E0'], [8.5, -1.5, '#FFE047'],
      [8.5, 4.8, '#FF8C42'], [-3.8, 10.9, '#00C2E0'], [3.8, 10.9, '#FF5C8A']
    ].forEach(([sx, sz, col]) => {
      const sy = terrainHeightAt(sx as number, sz as number);
      const board = new THREE.SphereGeometry(0.28, 10, 8);
      board.scale(0.92, 3.1, 0.18);
      board.rotateZ(0.12);
      board.translate(sx as number, sy + 0.78, sz as number);
      parts.push(bakeVertexColorGradient(board, col as string, '#FFFDF5', true));
    });

    // 3. 4 Cute Pink Flamingos wading along the turquoise lagoon banks!
    [
      [-4.2, -12.6], [1.6, -12.7], [4.1, -12.5], [-9.2, -12.7]
    ].forEach(([fx, fz]) => {
      parts.push(cylPart(0.025, 0.025, 0.62, 5, fx, 0.25, fz, '#FF85A1', '#D9436B'));
      const body = new THREE.SphereGeometry(0.22, 8, 6);
      body.scale(1.25, 0.85, 0.92);
      body.translate(fx, 0.64, fz);
      parts.push(bakeVertexColorGradient(body, '#FF6B9D', '#E83E74', true));
      parts.push(cylPart(0.04, 0.045, 0.42, 6, fx + 0.18, 0.92, fz, '#FF85A1', '#E83E74'));
      const head = new THREE.SphereGeometry(0.10, 7, 6);
      head.translate(fx + 0.22, 1.15, fz);
      parts.push(bakeVertexColorGradient(head, '#FF6B9D', '#E83E74', true));
    });
    return;
  }

  if (kind === 'carnival') {
    // 1. 2 Striped Circus Big-Top Pavilions overlooking the Village!
    [
      [-11.8, -17.5, '#EF476F'],
      [12.2, -17.0, '#3B9AE1']
    ].forEach(([tx, tz, stripeCol]) => {
      const ty = terrainHeightAt(tx as number, tz as number);
      parts.push(cylPart(2.25, 2.35, 1.55, 12, tx as number, ty + 0.78, tz as number, '#FFF8EC', '#E6D6C0'));
      const roof = new THREE.ConeGeometry(2.55, 2.05, 12);
      roof.translate(tx as number, ty + 2.55, tz as number);
      parts.push(bakeVertexColorGradient(roof, stripeCol as string, '#FFF8EC', true));
      const pole = new THREE.SphereGeometry(0.24, 8, 6);
      pole.translate(tx as number, ty + 3.68, tz as number);
      glowParts.push(bakeVertexColorGradient(pole, '#FFE066', '#FFB703', false));
    });

    // 2. Iconic Illuminated Carnival Ferris Wheel (`x = -1.6, z = -22.8`)!
    const fwX = -1.6;
    const fwZ = -22.8;
    const fwY = terrainHeightAt(fwX, fwZ) + 4.2;
    const wheelRim = new THREE.TorusGeometry(3.2, 0.14, 8, 24);
    wheelRim.translate(fwX, fwY, fwZ);
    parts.push(bakeVertexColorGradient(wheelRim, '#FFD166', '#E08E26', true));
    [-1.4, 1.4].forEach(lx => {
      parts.push(cylPart(0.14, 0.20, 4.6, 6, fwX + lx, fwY - 2.1, fwZ, '#F25C78', '#B82A48', 0, lx > 0 ? 0.28 : -0.28));
    });
    const podCols = ['#FF5C8A', '#3B9AE1', '#FFD166', '#43B581', '#9D6BFF', '#FF922B', '#00C2E0', '#F472B6'];
    for (let g = 0; g < 8; g++) {
      const a = (g / 8) * Math.PI * 2;
      const gx = fwX + Math.cos(a) * 3.2;
      const gy = fwY + Math.sin(a) * 3.2;
      const pod = new THREE.SphereGeometry(0.38, 8, 6);
      pod.translate(gx, gy, fwZ + 0.15);
      glowParts.push(bakeVertexColorGradient(pod, podCols[g], '#FFFFFF', false));
    }

    // 3. 10 Colorful Tethered Carnival Balloon Bouquets!
    [
      [-6.8, -8.8], [6.8, -8.8], [-8.5, -2.5], [8.5, -2.5], [-8.5, 5.2], [8.5, 5.2],
      [-5.5, 10.7], [5.5, 10.7], [-4.2, -14.2], [2.2, -14.2]
    ].forEach(([bx, bz], idx) => {
      const by = terrainHeightAt(bx, bz);
      parts.push(cylPart(0.02, 0.02, 1.65, 5, bx, by + 0.82, bz, '#FFFFFF', '#D8C8B4'));
      for (let k = 0; k < 3; k++) {
        const ox = (k - 1) * 0.24;
        const oy = 1.68 + (k === 1 ? 0.24 : 0);
        const bal = new THREE.SphereGeometry(0.24, 9, 7);
        bal.scale(1, 1.18, 1);
        bal.translate(bx + ox, by + oy, bz + (k === 1 ? 0.1 : -0.06));
        parts.push(bakeVertexColorGradient(bal, podCols[(idx + k) % podCols.length], '#FFFFFF', true));
      }
    });
    return;
  }

  if (kind === 'royal') {
    // 1. 8 Fluted White Marble & Gold-Capped Royal Columns!
    [
      [-6.8, -8.8], [6.8, -8.8], [-8.6, -2.8], [8.6, -2.8],
      [-8.6, 5.5], [8.6, 5.5], [-5.5, 10.8], [5.5, 10.8]
    ].forEach(([cx, cz]) => {
      const cy = terrainHeightAt(cx, cz);
      parts.push(boxPart(0.58, 0.24, 0.58, 0.03, cx, cy + 0.12, cz, '#FFFDF9', '#DFD3EC'));
      parts.push(cylPart(0.18, 0.22, 2.05, 10, cx, cy + 1.24, cz, '#FFFFFF', '#E6DCF5'));
      parts.push(boxPart(0.56, 0.22, 0.56, 0.03, cx, cy + 2.34, cz, '#FFE066', '#D49B24'));
      const orb = new THREE.SphereGeometry(0.19, 8, 6);
      orb.translate(cx, cy + 2.66, cz);
      glowParts.push(bakeVertexColorGradient(orb, '#FFF3B0', '#FFD166', false));
    });

    // 2. 4 Glowing Amethyst-Gold Crystal Obelisk Spires!
    [
      [-11.2, 6.8], [11.6, -3.1], [-4.3, -14.4], [2.2, -14.4]
    ].forEach(([sx, sz]) => {
      const sy = terrainHeightAt(sx, sz);
      parts.push(cylPart(0.55, 0.65, 0.35, 6, sx, sy + 0.17, sz, '#FFE066', '#C98F24'));
      const spire = new THREE.OctahedronGeometry(0.52, 0);
      spire.scale(0.85, 2.45, 0.85);
      spire.translate(sx, sy + 1.55, sz);
      glowParts.push(bakeVertexColorGradient(spire, '#E5D4FF', '#9D6BFF', false));
    });

    // 3. Royal Golden Crown perched atop the Central Exit Gate!
    const crown = new THREE.TorusGeometry(0.45, 0.11, 7, 12);
    crown.rotateX(Math.PI * 0.5);
    crown.translate(0, 2.66, -8.18);
    glowParts.push(bakeVertexColorGradient(crown, '#FFE680', '#E5A520', false));
    return;
  }

  if (kind === 'galaxy') {
    // 1. 4 Floating Pastel Mini-Planets with Tilted Saturn Rings (2 framed cleanly inside portrait village!)
    [
      [-4.6, 2.55, -14.8, 0.64, '#FF9EE5', '#67F2F5'],
      [4.9, 2.75, -14.5, 0.68, '#67F2F5', '#FFE066'],
      [-8.2, 2.8, 4.8, 0.62, '#C792FF', '#FF9EE5'],
      [8.2, 2.9, 4.4, 0.64, '#FFE066', '#67F2F5']
    ].forEach(([px, py, pz, r, colP, colR]) => {
      const planet = new THREE.SphereGeometry(r as number, 14, 10);
      planet.translate(px as number, py as number, pz as number);
      parts.push(bakeVertexColorGradient(planet, colP as string, '#5E4AE3', true));

      const ring = new THREE.TorusGeometry((r as number) * 1.62, 0.10, 6, 22);
      ring.rotateX(Math.PI * 0.38);
      ring.rotateZ(0.28);
      ring.translate(px as number, py as number, pz as number);
      glowParts.push(bakeVertexColorGradient(ring, colR as string, '#FFFFFF', false));
    });

    // 2. 12 Bioluminescent Neon Crystal Clusters across West/East/South!
    [
      [-11.2, 6.8], [-10.5, 1.2], [11.6, -3.1], [10.6, 2.6],
      [-6.8, -8.8], [6.8, -8.8], [-8.5, -2.5], [8.5, -2.5],
      [-5.6, 10.8], [5.6, 10.8], [-4.2, -14.3], [2.2, -14.3]
    ].forEach(([kx, kz], idx) => {
      const ky = terrainHeightAt(kx, kz);
      const col = idx % 3 === 0 ? '#67F2F5' : idx % 3 === 1 ? '#FF8EE2' : '#FFE066';
      for (let c = 0; c < 3; c++) {
        const cr = new THREE.ConeGeometry(0.18 + (c === 1 ? 0.08 : 0), 0.95 + (c === 1 ? 0.65 : 0), 6);
        cr.rotateZ((c - 1) * 0.28);
        cr.translate(kx + (c - 1) * 0.20, ky + 0.52 + (c === 1 ? 0.25 : 0), kz + (c === 1 ? 0.08 : -0.08));
        glowParts.push(bakeVertexColorGradient(cr, '#FFFFFF', col, false));
      }
    });

    // 3. Glowing Neon Star-Gate Arch over the Central Exit Gate & North Bridge!
    [
      [0, 1.15, -8.18, 1.75],
      [-1.75, 1.15, -13.65, 1.45]
    ].forEach(([gx, gy, gz, rad]) => {
      const gateRing = new THREE.TorusGeometry(rad, 0.11, 8, 22, Math.PI);
      gateRing.translate(gx, gy, gz);
      glowParts.push(bakeVertexColorGradient(gateRing, '#67F2F5', '#C792FF', false));
    });
  }
}

/**
 * Adds Season-Exclusive 3D World Landmarks & Props:
 * - 🌸 Spring: Extra Sakura Blossom Flower Urns & Tulip Arch Accents
 * - ☀️ Summer: 14 Giant 3D Blooming Sunflowers + 2 Striped Summer Parasols
 * - 🍁 Autumn: 20 Plump 3D Harvest Pumpkins clustered around the Burrow, Farm & Market Stalls
 * - ❄️ Winter: 5 Adorable 3D Snowmen (carrot nose, red scarf & top hat!) + Lit Holiday Pine Tree!
 */
function appendSeasonalDioramaProps(
  parts: THREE.BufferGeometry[],
  glowParts: THREE.BufferGeometry[],
  season: SeasonConfig
): void {
  if (season.id === 'winter') {
    // 5 Adorable 3D Snowmen (`Người Tuyết Mũi Cà Rốt & Mũ Nồi Đỏ`)!
    const snowmenSpots: Array<[number, number, number]> = [
      [-6.55, -8.85, 0.35],
      [6.55, -8.85, -0.35],
      [-0.45, -14.25, 0.12],
      [-10.35, 0.45, 0.45],
      [10.45, 2.55, -0.45]
    ];
    snowmenSpots.forEach(([sx, sz, ry]) => {
      const sy = terrainHeightAt(sx, sz);
      // 3 stacked snowballs
      const bot = new THREE.SphereGeometry(0.36, 10, 8);
      bot.translate(sx, sy + 0.32, sz);
      parts.push(bakeVertexColorGradient(bot, '#FFFFFF', '#D0E4F5', true));
      const mid = new THREE.SphereGeometry(0.26, 10, 8);
      mid.translate(sx, sy + 0.78, sz);
      parts.push(bakeVertexColorGradient(mid, '#FFFFFF', '#D8EAF8', true));
      const head = new THREE.SphereGeometry(0.19, 10, 8);
      head.translate(sx, sy + 1.14, sz);
      parts.push(bakeVertexColorGradient(head, '#FFFFFF', '#E2F0FA', true));

      // Red festive scarf ring + top hat + carrot nose!
      const scarf = new THREE.TorusGeometry(0.18, 0.045, 6, 12);
      scarf.rotateX(Math.PI * 0.5);
      scarf.translate(sx, sy + 0.96, sz);
      parts.push(bakeVertexColorGradient(scarf, '#EF476F', '#B52245', true));

      parts.push(cylPart(0.22, 0.22, 0.04, 10, sx, sy + 1.32, sz, '#3A323D', '#1F1B24'));
      parts.push(cylPart(0.14, 0.15, 0.24, 10, sx, sy + 1.44, sz, '#3A323D', '#1F1B24'));
      parts.push(cylPart(0.155, 0.155, 0.05, 10, sx, sy + 1.35, sz, '#EF476F', '#B52245'));

      const nose = new THREE.ConeGeometry(0.036, 0.18, 6);
      nose.rotateX(Math.PI * 0.5);
      nose.rotateY(ry);
      nose.translate(sx + Math.sin(ry) * 0.21, sy + 1.13, sz + Math.cos(ry) * 0.21);
      parts.push(bakeVertexColorGradient(nose, '#FF922B', '#E8590C', true));
    });

    // Grand Lit Festive Winter Holiday Pine Tree in the Village Square (`x = +1.95, z = -14.75`)!
    const tx = 1.95;
    const tz = -14.75;
    const ty = terrainHeightAt(tx, tz);
    parts.push(cylPart(0.14, 0.18, 0.55, 8, tx, ty + 0.26, tz, '#7A4D27', '#4A2B13'));
    [
      [0.95, 0.95, 0.85],
      [0.75, 0.85, 1.38],
      [0.52, 0.75, 1.86]
    ].forEach(([r, h, oy]) => {
      const tier = new THREE.ConeGeometry(r, h, 9);
      tier.translate(tx, ty + oy, tz);
      parts.push(bakeVertexColorGradient(tier, '#4EB068', '#236B3B', true));
    });
    // Glowing golden star topper + festive ornament baubles!
    const star = new THREE.OctahedronGeometry(0.20, 0);
    star.translate(tx, ty + 2.34, tz);
    glowParts.push(bakeVertexColorGradient(star, '#FFF3B0', '#FFD166', false));
    for (let b = 0; b < 8; b++) {
      const a = (b / 8) * Math.PI * 2;
      const rad = b % 2 === 0 ? 0.62 : 0.42;
      const byOff = b % 2 === 0 ? 0.92 : 1.48;
      const bulb = new THREE.SphereGeometry(0.075, 6, 6);
      bulb.translate(tx + Math.cos(a) * rad, ty + byOff, tz + Math.sin(a) * rad);
      glowParts.push(bakeVertexColorGradient(bulb, b % 3 === 0 ? '#FF6B6B' : '#FFE066', '#FFA94D', false));
    }

    // 3D Accumulated White Snowdrifts (`Tuyết Đọng Dày Trên Mái Cổng, Sạp Chợ, Giếng & Cầu!`)
    parts.push(boxPart(3.16, 0.14, 0.58, 0.05, 0, 2.04, -8.18, '#FFFFFF', '#DCECF8')); // Central Gate snow cap
    [-4.85, 4.85].forEach(sx => {
      parts.push(boxPart(2.22, 0.13, 0.86, 0.045, sx, 1.38, -7.72, '#FFFFFF', '#DCECF8')); // Shelter snow caps
    });
    CORRAL_ENTRY_ARCHES.forEach(arch => {
      parts.push(boxPart(1.94, 0.12, 0.46, 0.04, arch.archX, 1.71, arch.archZ, '#FFFFFF', '#DCECF8', arch.rotY));
    });
    // Snow cushions on Wishing Well roofs & Stone Bridge coping rails!
    [
      [-3.75, -14.95],
      [11.45, 0.55]
    ].forEach(([wx, wz]) => {
      const wy = terrainHeightAt(wx, wz);
      parts.push(boxPart(1.44, 0.12, 0.42, 0.04, wx, wy + 2.22, wz, '#FFFFFF', '#D8EAF8'));
    });
    [-1.08, 1.08].forEach(offX => {
      parts.push(boxPart(0.28, 0.09, 2.48, 0.03, -1.75 + offX, 0.78, brookCenterZ(-1.75), '#FFFFFF', '#DCECF8'));
    });
    return;
  }

  if (season.id === 'rain') {
    // 4 Colorful Open Rain Umbrellas (`Ô Che Mưa`) + Warm Lantern-Lit Shelters during Rainstorm!
    const umbrellaSpots: Array<[number, number, string, string]> = [
      [-6.55, -8.85, '#F25C78', '#FFF8EC'],
      [6.55, -8.85, '#3B9AE1', '#EBF7FF'],
      [11.35, 4.85, '#FFD166', '#FFFDF5'],
      [-3.15, -14.25, '#9D6BFF', '#F5EDFF']
    ];
    umbrellaSpots.forEach(([ux, uz, colA, colB]) => {
      const uy = terrainHeightAt(ux, uz);
      parts.push(cylPart(0.036, 0.04, 1.62, 6, ux, uy + 0.81, uz, '#5E391D', '#3D2412'));
      const canopy = new THREE.ConeGeometry(0.88, 0.36, 8);
      canopy.translate(ux, uy + 1.68, uz);
      parts.push(bakeVertexColorGradient(canopy, colA, colB, true));
    });
    return;
  }

  if (season.id === 'autumn') {
    // 20 Plump 3D Harvest Pumpkins (`Bí Ngô Mùa Thu`) clustered across Village, Burrow, Stalls & West Farm!
    const pumpkinSpots: Array<[number, number, number]> = [
      [-3.15, -17.35, 1.15], [-0.75, -17.35, 1.0], [-4.55, -14.75, 1.1], [1.65, -14.35, 1.05],
      [-6.35, -8.95, 1.05], [-6.85, -8.72, 0.82], [6.35, -8.95, 1.05], [6.85, -8.72, 0.85],
      [-10.45, -3.45, 1.15], [-10.65, -0.35, 0.95], [-10.45, 2.25, 1.12], [-10.75, 5.25, 1.0],
      [10.35, -1.65, 1.0], [10.45, 2.45, 1.1], [-7.55, 10.65, 0.95], [7.55, 10.65, 0.95],
      [-2.55, -10.35, 0.78], [2.55, -10.35, 0.78], [-8.85, -10.65, 0.92], [8.85, -10.65, 0.92]
    ];
    pumpkinSpots.forEach(([px, pz, sc], idx) => {
      const py = terrainHeightAt(px, pz);
      const body = new THREE.SphereGeometry(0.25 * sc, 10, 8);
      body.scale(1.18, 0.78, 1.18);
      body.translate(px, py + 0.19 * sc, pz);
      const colTop = idx % 3 === 0 ? '#FF8811' : idx % 3 === 1 ? '#F26419' : '#FFA62B';
      parts.push(bakeVertexColorGradient(body, colTop, '#B8420E', true));

      const stem = new THREE.CylinderGeometry(0.028 * sc, 0.042 * sc, 0.14 * sc, 6);
      stem.rotateZ(0.18);
      stem.translate(px, py + 0.39 * sc, pz);
      parts.push(bakeVertexColorGradient(stem, '#5B8E3A', '#345820', true));
    });
    return;
  }

  if (season.id === 'summer') {
    // 14 Giant 3D Blooming Sunflowers (`Hoa Hướng Dương Mùa Hè`) + 2 Striped Summer Parasols!
    const sunflowerSpots: Array<[number, number, number]> = [
      [-6.45, -8.85, 1.1], [6.45, -8.85, 1.1], [-4.35, -14.15, 1.05], [1.85, -14.45, 1.08],
      [-10.15, -3.55, 1.15], [-10.15, 0.85, 1.12], [-10.15, 5.25, 1.1],
      [10.25, -1.35, 1.1], [10.25, 2.75, 1.12], [10.25, 6.25, 1.05],
      [-7.45, 10.65, 1.0], [7.45, 10.65, 1.0], [-3.45, -17.45, 1.12], [0.45, -17.35, 1.08]
    ];
    sunflowerSpots.forEach(([sx, sz, sc]) => {
      const sy = terrainHeightAt(sx, sz);
      parts.push(cylPart(0.032 * sc, 0.042 * sc, 0.92 * sc, 6, sx, sy + 0.45 * sc, sz, '#58B647', '#2E7226'));
      // Golden sunflower ring + dark chocolate center disc!
      const petals = new THREE.CylinderGeometry(0.24 * sc, 0.22 * sc, 0.06 * sc, 10);
      petals.rotateX(Math.PI * 0.38);
      petals.translate(sx, sy + 0.92 * sc, sz + 0.04 * sc);
      parts.push(bakeVertexColorGradient(petals, '#FFE033', '#F59F00', true));

      const center = new THREE.SphereGeometry(0.13 * sc, 8, 6);
      center.scale(1, 0.55, 1);
      center.rotateX(Math.PI * 0.38);
      center.translate(sx, sy + 0.93 * sc, sz + 0.07 * sc);
      parts.push(bakeVertexColorGradient(center, '#5E381A', '#331C0B', true));
    });

    // 2 Colorful Striped Summer Picnic Parasols (`Ô Che Nắng Mùa Hè`) by East Picnic Table & Market!
    [
      [11.35, 4.85, '#3B9AE1'],
      [-8.75, -7.85, '#F25C78']
    ].forEach(([ux, uz, col]) => {
      const uy = terrainHeightAt(ux as number, uz as number);
      parts.push(cylPart(0.04, 0.04, 1.75, 6, ux as number, uy + 0.88, uz as number, '#FAF3E6', '#C8B8A0'));
      const canopy = new THREE.ConeGeometry(0.95, 0.42, 8);
      canopy.translate(ux as number, uy + 1.82, uz as number);
      parts.push(bakeVertexColorGradient(canopy, col as string, '#FFF8EC', true));
    });
    return;
  }

  // Spring: Lush Cherry Blossom Urns & Pastel Tulip Pots framing the Corral Gate & Bridges!
  [
    [-2.05, -8.08],
    [2.05, -8.08],
    [-3.15, -14.15],
    [0.65, -14.25]
  ].forEach(([tx, tz]) => {
    const ty = terrainHeightAt(tx, tz);
    parts.push(cylPart(0.22, 0.16, 0.30, 8, tx, ty + 0.15, tz, '#D9825B', '#9E4E2D'));
    const bush = new THREE.SphereGeometry(0.26, 8, 6);
    bush.translate(tx, ty + 0.38, tz);
    parts.push(bakeVertexColorGradient(bush, '#FFB3C9', '#F06595', true));
  });
}

/**
 * Evolves the 3D World Architecture at Higher Levels so advancing levels brings exciting new landmarks:
 * - Lv 3+: Colorful Festival Bunting Pennant Flags strung over the Corral Gate & Stone Bridge!
 * - Lv 5+: Twin Pastel-Stone Storybook Castle Turrets rising on the Northern Hills behind the Village!
 * - Lv 7+: 4 Colorful Floating Hot-Air Balloons drifting gracefully across the distant mountain sky!
 */
function appendLevelProgressionLandmarks(
  parts: THREE.BufferGeometry[],
  glowParts: THREE.BufferGeometry[],
  envGroup: THREE.Group,
  hotAirBalloons: THREE.Object3D[],
  levelNumber: number,
  accentHex: string
): void {
  const flagCols = ['#F25C78', '#FFD166', '#3B9AE1', '#43B581', '#9D6BFF'];

  // 1. Lv 3+: Festive Bunting Pennant Flags (`Dây Cờ Lễ Hội`)!
  if (levelNumber >= 3) {
    const spans: Array<[number, number, number, number, number]> = [
      [-5.6, -8.18, -1.25, -8.18, 1.55],
      [1.25, -8.18, 5.6, -8.18, 1.55],
      [-5.6, -11.65, -2.5, -11.65, 1.52],
      [-0.95, -11.65, 5.6, -11.65, 1.52]
    ];
    spans.forEach(([x0, z0, x1, z1, topY]) => {
      const count = 6;
      for (let i = 1; i <= count; i++) {
        const t = i / (count + 1);
        const fx = x0 + (x1 - x0) * t;
        const fz = z0 + (z1 - z0) * t;
        const sag = Math.sin(t * Math.PI) * 0.24;
        const flag = new THREE.ConeGeometry(0.14, 0.28, 3);
        flag.rotateX(Math.PI);
        flag.translate(fx, topY - sag, fz);
        parts.push(bakeVertexColorGradient(flag, flagCols[i % flagCols.length], undefined, true));
      }
    });
  }

  // 2. Lv 5+: Twin Pastel-Stone Storybook Castle Turrets (`Tháp Lâu Đài Cổ Tích`) overlooking the Village!
  if (levelNumber >= 5) {
    [
      [-11.8, -22.2, '#6BA8E5'],
      [11.8, -22.0, accentHex]
    ].forEach(([cx, cz, roofHex]) => {
      const cy = terrainHeightAt(cx as number, cz as number);
      parts.push(cylPart(1.25, 1.48, 3.8, 10, cx as number, cy + 1.85, cz as number, '#F7EFE4', '#CBBBA6'));
      parts.push(cylPart(1.42, 1.32, 0.42, 10, cx as number, cy + 3.85, cz as number, '#EAE0CE', '#B8A68E'));
      const spire = new THREE.ConeGeometry(1.52, 2.35, 10);
      spire.translate(cx as number, cy + 5.18, cz as number);
      parts.push(bakeVertexColorGradient(spire, roofHex as string, undefined, true));
      const finial = new THREE.SphereGeometry(0.22, 8, 6);
      finial.translate(cx as number, cy + 6.38, cz as number);
      glowParts.push(bakeVertexColorGradient(finial, '#FFF3B0', '#FFD166', false));
    });
  }

  // 3. Lv 7+: 4 Floating Festival Hot-Air Balloons (`Khinh Khí Cầu Lễ Hội`) drifting in the sky!
  if (levelNumber >= 7) {
    const balloonSpecs: Array<[number, number, number, string, string]> = [
      [-14.5, 8.2, -24.5, '#F25C78', '#FFE066'],
      [-4.2, 9.6, -27.0, '#3B9AE1', '#FFFFFF'],
      [6.8, 8.8, -25.5, '#9D6BFF', '#FFD166'],
      [15.2, 7.8, -23.5, '#43B581', '#FFF3B0']
    ];
    balloonSpecs.forEach(([bx, by, bz, colA, colB]) => {
      const bParts: THREE.BufferGeometry[] = [
        bakeVertexColorGradient(
          new THREE.SphereGeometry(0.92, 12, 10).scale(1, 1.18, 1).translate(0, 1.15, 0),
          colA,
          colB,
          true
        ),
        boxPart(0.42, 0.34, 0.42, 0.03, 0, 0, 0, '#C68850', '#7D4F28')
      ];
      const mesh = new THREE.Mesh(mergeGeometries(bParts, false), getCozyWoodCartMaterial());
      mesh.position.set(bx, by, bz);
      envGroup.add(mesh);
      hotAirBalloons.push(mesh);
    });
  }
}

function appendRingRoadAndBays(
  parts: THREE.BufferGeometry[],
  archParts: THREE.BufferGeometry[],
  glowParts: THREE.BufferGeometry[],
  envGroup: THREE.Group,
  theme: WorldThemeConfig,
  nextTheme: WorldThemeConfig,
  plusBayMarkers: THREE.Object3D[]
): void {
  const roadTop = theme.bayRoadHex;
  const roadBot = '#DFC793';

  // Main Bay Road + Extended East Inter-Map Highway (`x = -20 .. +48`, leading straight into the Next World!)
  parts.push(boxPart(68, 0.06, 2.62, 0.02, 14.0, 0.015, BAY_ROAD_Z, roadTop, roadBot));
  // Highway cream stone curbs & crisp dashed center-stripes heading East (`x = +9.2 .. +44`)!
  parts.push(boxPart(36, 0.14, 0.22, 0.025, 27.2, 0.07, BAY_ROAD_Z - 1.38, '#FFF7E0', '#DEC696'));
  parts.push(boxPart(36, 0.14, 0.22, 0.025, 27.2, 0.07, BAY_ROAD_Z + 1.38, '#FFF7E0', '#DEC696'));
  for (let ex = 9.8; ex <= 42.0; ex += 2.0) {
    parts.push(boxPart(0.86, 0.022, 0.11, 0.005, ex, 0.049, BAY_ROAD_Z, '#FFFDF8'));
  }

  // Ornate East Frontier Portal Arch (`Cổng Sang Map Mới` at `x = +14.6, z = BAY_ROAD_Z`) tinted to NEXT World!
  const gateX = 14.6;
  [-1.58, 1.58].forEach(zOff => {
    archParts.push(boxPart(0.34, 2.35, 0.34, 0.04, gateX, 1.18, BAY_ROAD_Z + zOff, '#FFF9ED', '#E2CFAF'));
    archParts.push(boxPart(0.46, 0.22, 0.46, 0.03, gateX, 0.12, BAY_ROAD_Z + zOff, '#E2A466', '#B8783E'));
    const lampOrb = new THREE.SphereGeometry(0.16, 8, 6);
    lampOrb.translate(gateX, 2.48, BAY_ROAD_Z + zOff);
    glowParts.push(bakeVertexColorGradient(lampOrb, '#FFF3B0', '#FFB703', false));
  });
  archParts.push(boxPart(0.46, 0.36, 3.68, 0.04, gateX, 2.36, BAY_ROAD_Z, nextTheme.trimAccentHex));
  archParts.push(boxPart(0.62, 0.14, 3.92, 0.03, gateX, 2.58, BAY_ROAD_Z, '#E2A466', '#B8783E'));
  // Glowing Golden East Arrow Crest pointing straight down the East Highway!
  const arrowTip = new THREE.ConeGeometry(0.28, 0.48, 4);
  arrowTip.rotateZ(-Math.PI * 0.5);
  arrowTip.translate(gateX + 0.36, 2.38, BAY_ROAD_Z);
  glowParts.push(bakeVertexColorGradient(arrowTip, '#FFE680', '#FFA928', false));
  [-7.65, 7.65].forEach(rx => {
    parts.push(boxPart(1.85, 0.06, 15.2, 0.02, rx, 0.015, 2.15, roadTop, roadBot));
    parts.push(
      boxPart(
        0.22,
        0.16,
        15.4,
        0.03,
        rx + (rx < 0 ? -0.98 : 0.98),
        0.08,
        2.15,
        '#FFF7E0',
        '#DEC696'
      )
    );
    for (let dz = -3.8; dz <= 8.2; dz += 1.55) {
      parts.push(boxPart(0.1, 0.02, 0.62, 0.005, rx, 0.048, dz, '#FFFDF8'));
    }
  });
  parts.push(boxPart(17.2, 0.06, 1.75, 0.02, 0, 0.015, 9.15, roadTop, roadBot));
  parts.push(boxPart(17.6, 0.15, 0.22, 0.025, 0, 0.075, 10.08, '#FFF7E0', '#DEC696'));
  for (let dx = -6.4; dx <= 6.4; dx += 1.6) {
    parts.push(boxPart(0.64, 0.02, 0.1, 0.005, dx, 0.048, 9.15, '#FFFDF8'));
  }

  parts.push(boxPart(13.65, 0.1, 12.65, 0.04, 0, 0.025, 2.15, '#FFF7E0', '#DEC696'));

  const plusMat = getCozyToyMaterial('#5CE094', 0.10, 0.5);
  for (let slot = 0; slot < 8; slot++) {
    const isVip = slot === 0;
    const bayIdx = slot - 1;
    const pose = getSlantedBayWorldPose(bayIdx, isVip);
    const borderHex = isVip ? '#FFD84D' : bayIdx >= 4 ? '#5CE094' : '#FFFDF8';
    const yaw = -BAY_SLANT_ANGLE;

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const toWorld = (lx: number, lz: number): [number, number] => [
      pose.x + lx * cosY + lz * sinY,
      pose.z - lx * sinY + lz * cosY
    ];

    [-0.68, 0.68].forEach(lz => {
      const [wx, wz] = toWorld(0, lz);
      parts.push(boxPart(2.12, 0.035, 0.1, 0.01, wx, 0.052, wz, borderHex, undefined, yaw));
    });
    const [fx, fz] = toWorld(1.04, 0);
    parts.push(boxPart(0.13, 0.075, 1.44, 0.015, fx, 0.06, fz, borderHex, undefined, yaw));

    if (isVip) {
      const vipBadge = new THREE.CylinderGeometry(0.3, 0.3, 0.035, 6);
      vipBadge.translate(pose.x, 0.052, pose.z);
      parts.push(bakeVertexColorGradient(vipBadge, '#FFD166', '#F4A261', true));
    } else if (bayIdx >= 4) {
      const b1 = new RoundedBoxGeometry(0.46, 0.04, 0.12, 1, 0.01);
      const b2 = new RoundedBoxGeometry(0.12, 0.04, 0.46, 1, 0.01);
      const pm = new THREE.Mesh(mergeGeometries([b1, b2], false), plusMat);
      pm.position.set(pose.x, 0.058, pose.z);
      pm.rotation.y = yaw;
      envGroup.add(pm);
      plusBayMarkers.push(pm);
    }
  }
}

/**
 * Populates 6 GPU-Instanced Nature Layers across all 4 directions & 3 depth horizons
 * (~320 rich 3D organic assets rendered in ONLY 8 total draw calls!):
 * 1. Multi-Puff Orchard & Blossom Trees (`38` instances)
 * 2. Layered Spruce/Pine Conifer Forest (`56` instances, `tree-conifer.js` recipe)
 * 3. Mossy Riverbank & Hillside Boulder Clusters (`42` instances, `rock-cluster.js` recipe)
 * 4. Wind-Swaying Cattail Water Reeds & Pink Lotus Lilypads (`38` instances, `reeds.js` recipe)
 * 5. Plump 3D Farm Carrots & Cabbages (`48` instances)
 * 6. Lush Wildflower & Clover Tufts (`96` instances) + `8` Fluffy Drifting Clouds!
 */
function populateInstancedWorldNature(
  envGroup: THREE.Group,
  theme: WorldThemeConfig,
  season: SeasonConfig,
  clouds: THREE.Object3D[],
  windUniforms: { uTime: { value: number } }
): void {
  const isCustomBiome = theme.ornamentKind !== 'meadow';
  const dummy = new THREE.Object3D();
  const vcolMat = getCozyVertexColorMaterial(0.80);

  // Shared Weather-Interactive Cat Snack Bar Cel-Toon Foliage Material (60fps, ZERO heavy bump/PBR ALU!)
  const foliageTexPair = getPainterlyFoliageTextures();
  const foliageMat = new THREE.MeshToonMaterial({
    map: foliageTexPair?.map ?? null,
    vertexColors: true,
    gradientMap: getCatSnackToonGradientMap()
  });
  foliageMat.userData.windUniforms = windUniforms;
  foliageMat.userData.windStrength = season.windStrength;
  foliageMat.onBeforeCompile = shader => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = { value: season.windStrength };
    shader.uniforms.uWindSpeed = { value: season.windSpeed };
    shader.uniforms.uWindLeanX = { value: season.windLeanX };
    shader.uniforms.uSnowDroop = { value: season.snowDroop };
    shader.vertexShader =
      'uniform float uTime;\nuniform float uWindStrength;\nuniform float uWindSpeed;\nuniform float uWindLeanX;\nuniform float uSnowDroop;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           float wPhase = instanceMatrix[3].x * 0.55 + instanceMatrix[3].z * 0.42;
         #else
           float wPhase = 0.0;
         #endif
         float swayH = max(position.y - 0.25, 0.0);
         float gust = 0.72 + 0.36 * sin(uTime * 0.85 + wPhase * 0.14);
         transformed.x += (uWindLeanX * gust + sin(uTime * uWindSpeed + wPhase) * 0.042 * uWindStrength * gust) * swayH;
         transformed.z += cos(uTime * (uWindSpeed * 0.72) + wPhase * 1.3) * 0.018 * uWindStrength * swayH;
         transformed.y += uSnowDroop * min(swayH, 1.35);`
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       vec3 fN = normalize(vNormal + vec3(1e-5));
       vec3 fV = normalize(vViewPosition + vec3(1e-5));
       float fInk = 1.0 - smoothstep(0.18, 0.30, clamp(abs(dot(fN, fV)), 0.0, 1.0));
       diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.055, 0.028), fInk * 0.72);
       totalEmissiveRadiance += diffuseColor.rgb * (0.14 * (1.0 - fInk));`
    );
  };
  foliageMat.customProgramCacheKey = () => `catsnack-foliage-toon-v2-${season.id}`;

  // Ultra-light smooth cel-shaded foliage bough (7x5 = 60 tris, silky toon lighting + single-pass cocoa rim!)
  const makeOrganicLeafBough = (
    r: number,
    ox: number,
    oy: number,
    oz: number,
    sx: number,
    sy: number,
    sz: number,
    seed: number,
    topHex: string,
    botHex: string
  ): THREE.BufferGeometry => {
    const g = new THREE.SphereGeometry(r, 10, 8);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const ruffle = 1.0 + 0.075 * Math.sin(vx * 4.8 + seed) * Math.cos(vz * 4.8 - seed * 0.7);
      p.setXYZ(i, vx * sx * ruffle + ox, vy * sy * ruffle + oy, vz * sz * ruffle + oz);
    }
    g.computeVertexNormals();
    return bakeVertexColorGradient(g, topHex, botHex, true);
  };

  // --- 1. LUSH PAINTERLY ORCHARD & SAKURA TREES (9-Bough Sculpted Crowns + Smooth Flared Trunk!) ---
  const roundTreeSpots: Array<[number, number, number]> = [
    [-12.8, -15.8, 1.25], [-9.2, -17.4, 1.15], [-4.3, -17.6, 1.05], [0.4, -18.8, 1.12],
    [5.2, -17.9, 1.18], [10.2, -15.2, 1.08], [12.8, -16.2, 1.28],
    [-10.9, -11.2, 0.96], [10.9, -11.2, 0.98], [-3.8, -11.8, 0.78], [3.6, -11.8, 0.80],
    [-11.2, -8.5, 1.06], [11.2, -8.5, 1.06],
    [-13.9, -4.6, 1.18], [-14.2, 0.8, 1.22], [-13.8, 6.2, 1.15],
    [13.8, -4.4, 1.16], [14.1, 1.2, 1.24], [13.7, 6.6, 1.14],
    [-10.3, -5.0, 0.94], [10.3, -5.0, 0.94], [-10.2, 8.8, 1.08], [10.2, 8.8, 1.08],
    [-11.8, 11.6, 1.22], [-7.4, 12.2, 1.05], [-2.8, 12.6, 0.98],
    [2.8, 12.6, 0.98], [7.4, 12.2, 1.05], [11.8, 11.6, 1.22],
    [-15.8, -10.6, 1.32], [15.8, -10.6, 1.32], [-16.2, 4.2, 1.30], [16.2, 4.2, 1.30],
    [-4.8, -20.8, 1.28], [4.8, -20.8, 1.28], [11.4, -20.2, 1.32], [-11.6, -20.2, 1.32],
    [0.0, -21.4, 1.35]
  ];

  const trunkGeo = bakeVertexColorGradient(
    new THREE.CylinderGeometry(0.14, 0.28, 1.04, 8).translate(0, 0.50, 0),
    '#8D5B32',
    '#573419',
    true
  );
  // Neutral sunlit leaf crown palette multiplied cleanly by per-instance biome/season tint
  const canopyBaseTop =
    season.id === 'winter' ? '#FFFFFF' : season.id === 'autumn' ? '#FFF8EE' : '#F8FFF4';
  const canopyBaseBot =
    season.id === 'winter' ? '#B9D6EC' : season.id === 'autumn' ? '#C79B74' : '#B3D4A8';
  const canopyParts = [
    makeOrganicLeafBough(0.74, 0, 1.32, 0, 1.22, 0.96, 1.18, 1.1, canopyBaseTop, canopyBaseBot),
    makeOrganicLeafBough(0.54, -0.46, 1.08, 0.22, 1.10, 0.90, 1.06, 2.3, canopyBaseTop, canopyBaseBot),
    makeOrganicLeafBough(0.54, 0.46, 1.12, -0.18, 1.10, 0.90, 1.08, 3.7, '#FFFFFF', canopyBaseBot),
    makeOrganicLeafBough(0.46, 0.14, 1.16, 0.44, 1.08, 0.88, 1.04, 4.9, canopyBaseTop, canopyBaseBot),
    makeOrganicLeafBough(0.46, -0.18, 1.14, -0.44, 1.06, 0.88, 1.08, 6.1, canopyBaseTop, canopyBaseBot)
  ];
  const canopyGeo = mergeGeometries(canopyParts, false);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, getCozyWoodCartMaterial(), roundTreeSpots.length);
  const canopyInst = new THREE.InstancedMesh(canopyGeo, foliageMat, roundTreeSpots.length);
  trunkInst.castShadow = true;
  canopyInst.castShadow = true;
  canopyInst.receiveShadow = false;

  const seasonTints = season.roundTreeTints.map(h => new THREE.Color(h));
  const biomeTints = theme.biomeFoliageTints.map(h => new THREE.Color(h));
  const springGreenTint = new THREE.Color('#A2E48C');
  const summerDeepTint = new THREE.Color('#8CD67A');

  roundTreeSpots.forEach(([tx, tz, sc], i) => {
    const ty = terrainHeightAt(tx, tz);
    dummy.position.set(tx, ty - 0.05, tz);
    dummy.rotation.set(0, i * 1.17, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    canopyInst.setMatrixAt(i, dummy.matrix);

    let tint: THREE.Color;
    if (isCustomBiome) {
      tint = biomeTints[i % biomeTints.length].clone();
      if (season.id === 'winter') tint.lerp(new THREE.Color('#FFFFFF'), 0.42);
    } else if (season.id === 'spring') {
      tint = i % 3 === 0 ? springGreenTint : seasonTints[i % seasonTints.length];
    } else if (season.id === 'summer') {
      tint = i % 5 === 2 ? seasonTints[2] : i % 2 === 0 ? summerDeepTint : springGreenTint;
    } else {
      tint = seasonTints[i % seasonTints.length];
    }
    canopyInst.setColorAt(i, tint);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  envGroup.add(trunkInst, canopyInst);

  // --- 2. LAYERED SPRUCE / PINE CONIFER FOREST (`3dviz-pro-max/nature/tree-conifer.js` recipe!) ---
  const pineSpots: Array<[number, number, number]> = [
    // Deep Alpine Forest Backdrop behind the Bunny Village (`z = -21.5 .. -30.5`)
    [-22, -25, 1.55], [-18.5, -24.2, 1.45], [-15.2, -23.4, 1.38], [-12.4, -24.6, 1.50],
    [-9.2, -23.2, 1.35], [-6.4, -24.8, 1.48], [-3.2, -23.6, 1.42], [0.2, -25.2, 1.55],
    [3.4, -23.8, 1.40], [6.6, -24.9, 1.52], [9.8, -23.5, 1.38], [13.2, -24.4, 1.46],
    [16.5, -23.8, 1.42], [19.8, -25.0, 1.56], [23.0, -24.5, 1.50],
    [-20, -28.5, 1.75], [-14.5, -28.2, 1.68], [-8.5, -28.8, 1.80], [-2.5, -28.4, 1.72],
    [3.5, -28.6, 1.76], [9.5, -28.2, 1.68], [15.5, -28.8, 1.78], [21.0, -28.4, 1.72],
    // Outer West & East Woodland Framing (hugging the inner edge of the Cloud Sea cleanly!)
    [-16.4, -18.5, 1.38], [-16.8, -14.2, 1.32], [-16.2, -7.8, 1.28], [-16.4, -1.5, 1.34],
    [-16.2, 5.2, 1.30], [-15.8, 11.4, 1.35], [-13.2, 13.0, 1.24],
    [16.4, -18.5, 1.38], [16.8, -14.2, 1.32], [16.6, -10.5, 1.28], [16.4, -1.5, 1.34],
    [16.2, 5.2, 1.30], [15.8, 11.4, 1.35], [13.2, 13.0, 1.24],
    // South Garden Border Pines (sitting cleanly between South Road & South Cloud Veil!)
    [-9.2, 12.8, 1.18], [9.2, 12.8, 1.18], [-4.8, 13.1, 1.12], [4.8, 13.1, 1.12]
  ];

  const pineTrunkGeo = bakeVertexColorGradient(
    new THREE.CylinderGeometry(0.11, 0.22, 0.88, 12).translate(0, 0.42, 0),
    '#7D4E2D',
    '#4E2E18',
    true
  );
  const pinePalette: Array<[string, string]> =
    isCustomBiome
      ? [
          [theme.biomePineTopHex, theme.biomePineBotHex],
          [theme.biomePineTopHex, theme.biomePineBotHex],
          [theme.biomeFoliageTints[0], theme.biomePineBotHex],
          [theme.biomeFoliageTints[1], theme.biomePineTopHex]
        ]
      : season.id === 'winter'
        ? [
            ['#EBF6FF', '#45768C'],
            ['#F2FAFF', '#54899E'],
            ['#FFFFFF', '#6B9FB3'],
            ['#FFFFFF', '#8BB8CA']
          ]
        : season.id === 'autumn'
          ? [
              ['#C97834', '#703A18'],
              ['#DF923B', '#854B1D'],
              ['#EEA842', '#995A22'],
              ['#F7C254', '#B06E29']
            ]
          : [
              ['#82D67E', '#58AC5C'],
              ['#92DF8B', '#66BA68'],
              ['#A4E89B', '#76C775'],
              ['#BBF2B0', '#8AD486']
            ];

  // Smooth 14-segment cel-shaded scalloped evergreen bough tiers (80% lighter for locked 60 FPS!)
  const makeSculptedPineTier = (
    radius: number,
    height: number,
    yCenter: number,
    lobes: number,
    phase: number,
    topHex: string,
    botHex: string
  ): THREE.BufferGeometry => {
    const g = new THREE.ConeGeometry(radius, height, 10, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const hNorm = (vy + height * 0.5) / height;
      const ang = Math.atan2(vz, vx);
      const bell = 1.0 + Math.sin(hNorm * Math.PI) * 0.16;
      const boughRuffle = 1.0 + (1.0 - hNorm) * 0.13 * Math.sin(ang * lobes + phase);
      p.setXYZ(i, vx * bell * boughRuffle, vy + yCenter, vz * bell * boughRuffle);
    }
    g.computeVertexNormals();
    return bakeVertexColorGradient(g, topHex, botHex, true);
  };

  const pineSkirts = [
    makeSculptedPineTier(0.96, 1.15, 1.12, 7, 0.2, pinePalette[0][0], pinePalette[0][1]),
    makeSculptedPineTier(0.76, 1.05, 1.76, 6, 1.3, pinePalette[1][0], pinePalette[1][1]),
    makeSculptedPineTier(0.52, 0.88, 2.36, 5, 2.4, pinePalette[2][0], pinePalette[2][1]),
    makeOrganicLeafBough(0.22, 0, 2.74, 0, 0.95, 1.1, 0.95, 4.2, pinePalette[3][0], pinePalette[2][1])
  ];
  const pineCanopyGeo = mergeGeometries(pineSkirts, false);

  const pineTrunkInst = new THREE.InstancedMesh(pineTrunkGeo, getCozyWoodCartMaterial(), pineSpots.length);
  const pineCanopyInst = new THREE.InstancedMesh(pineCanopyGeo, foliageMat, pineSpots.length);
  pineTrunkInst.castShadow = false;
  pineCanopyInst.castShadow = false;
  pineCanopyInst.receiveShadow = false;

  pineSpots.forEach(([px, pz, sc], i) => {
    const py = terrainHeightAt(px, pz);
    dummy.position.set(px, py - 0.06, pz);
    dummy.rotation.set(0, i * 0.83, 0);
    dummy.scale.set(sc, sc * (0.94 + (i % 3) * 0.08), sc);
    dummy.updateMatrix();
    pineTrunkInst.setMatrixAt(i, dummy.matrix);
    pineCanopyInst.setMatrixAt(i, dummy.matrix);
  });
  pineTrunkInst.instanceMatrix.needsUpdate = true;
  pineCanopyInst.instanceMatrix.needsUpdate = true;
  envGroup.add(pineTrunkInst, pineCanopyInst);

  // --- 3. SMOOTH CEL-SHADED RIVER PEBBLES (94% fewer triangles -> locked 60 FPS!) ---
  const makeSmoothRiverBoulder = (
    r: number,
    ox: number,
    oy: number,
    oz: number,
    sx: number,
    sy: number,
    sz: number,
    seed: number,
    topHex: string,
    botHex: string
  ): THREE.BufferGeometry => {
    const g = new THREE.IcosahedronGeometry(r, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const contour = 1.0 + 0.08 * Math.sin(vx * 6.0 + seed) * Math.cos(vz * 5.5 - seed);
      p.setXYZ(i, vx * sx * contour + ox, vy * sy * contour + oy, vz * sz * contour + oz);
    }
    g.computeVertexNormals();
    return bakeVertexColorGradient(g, topHex, botHex, true);
  };
  const rockGeo = mergeGeometries(
    [
      makeSmoothRiverBoulder(0.38, 0, 0.17, 0, 1.25, 0.74, 1.08, 1.2, '#B6C2BC', '#7C8A85'),
      makeSmoothRiverBoulder(0.24, 0.34, 0.12, 0.16, 1.12, 0.70, 0.96, 3.4, '#C5CFC9', '#87948F'),
      makeSmoothRiverBoulder(0.18, -0.28, 0.10, 0.22, 1.15, 0.65, 1.02, 5.7, '#99DE7E', '#67A853')
    ],
    false
  );
  const rockSpots: Array<[number, number, number]> = [
    [-11.8, brookCenterZ(-11.8) - 0.95, 1.15], [-9.3, brookCenterZ(-9.3) + 0.95, 1.05],
    [-6.2, brookCenterZ(-6.2) - 0.92, 0.95], [-4.1, brookCenterZ(-4.1) + 0.92, 0.88],
    [-0.4, brookCenterZ(-0.4) - 0.95, 0.92], [1.6, brookCenterZ(1.6) + 0.96, 1.02],
    [3.8, brookCenterZ(3.8) - 0.92, 0.90], [7.6, brookCenterZ(7.6) + 0.95, 1.08],
    [10.4, brookCenterZ(10.4) - 0.95, 1.12], [13.2, brookCenterZ(13.2) + 0.92, 1.18],
    [-4.6, -18.2, 1.25], [0.6, -19.2, 1.15], [5.8, -18.6, 1.20], [8.4, -16.8, 1.10],
    [-13.2, -8.2, 1.05], [13.2, -8.2, 1.05], [-13.4, 8.6, 1.12], [13.4, 8.6, 1.12],
    [-7.6, 11.2, 0.95], [7.6, 11.2, 0.95], [-1.8, 11.4, 0.82], [1.8, 11.4, 0.82]
  ];
  const rockInst = new THREE.InstancedMesh(rockGeo, getCozyWoodCartMaterial(), rockSpots.length);
  rockInst.castShadow = false;
  rockInst.receiveShadow = false;
  rockSpots.forEach(([rx, rz, sc], i) => {
    dummy.position.set(rx, terrainHeightAt(rx, rz) - 0.04, rz);
    dummy.rotation.set(0, i * 1.37, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  });
  rockInst.instanceMatrix.needsUpdate = true;
  envGroup.add(rockInst);

  // --- 4. WIND-SWAYING CATTAIL WATER REEDS & LILYPADS (with Planar UVs for Painterly Foliage!) ---
  const reedGeo = mergeGeometries(
    [
      bakeVertexColorGradient(new THREE.CylinderGeometry(0.018, 0.024, 0.68, 8).translate(-0.08, 0.32, 0), '#74C655', '#3F8230', true),
      bakeVertexColorGradient(new THREE.CylinderGeometry(0.038, 0.038, 0.18, 10).translate(-0.08, 0.58, 0), '#6E4220', '#4A2B13', true),
      bakeVertexColorGradient(new THREE.CylinderGeometry(0.018, 0.024, 0.58, 8).rotateZ(0.14).translate(0.07, 0.28, 0.05), '#82D462', '#468E35', true),
      bakeVertexColorGradient(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 10).rotateZ(0.14).translate(0.04, 0.50, 0.05), '#6E4220', '#4A2B13', true),
      bakeVertexColorGradient(new THREE.CylinderGeometry(0.22, 0.22, 0.025, 16).translate(0.22, 0.04, 0.18), '#57BE56', '#368537', true),
      bakeVertexColorGradient(new THREE.SphereGeometry(0.075, 10, 8).translate(0.22, 0.08, 0.18), '#FF8FA3', '#E64965', true)
    ],
    false
  );
  const reedSpots: Array<[number, number]> = [];
  for (let rx = -15.5; rx <= 15.5; rx += 1.45) {
    if (
      Math.abs(rx - -7.65) < 1.2 ||
      Math.abs(rx - -1.75) < 1.5 ||
      Math.abs(rx - 5.85) < 1.2
    ) {
      continue;
    }
    const bankSide = Math.round(rx * 10) % 2 === 0 ? -0.78 : 0.78;
    reedSpots.push([rx, brookCenterZ(rx) + bankSide]);
  }
  const reedInst = new THREE.InstancedMesh(reedGeo, foliageMat, reedSpots.length);
  reedSpots.forEach(([rx, rz], i) => {
    dummy.position.set(rx, -0.09, rz);
    dummy.rotation.set(0, i * 1.7, 0);
    dummy.scale.setScalar(0.88 + (i % 3) * 0.14);
    dummy.updateMatrix();
    reedInst.setMatrixAt(i, dummy.matrix);
  });
  reedInst.instanceMatrix.needsUpdate = true;
  envGroup.add(reedInst);

  // --- 5. BIOME-THEMED WEST GARDEN CROPS (`Carrots / Cupcakes / Sakura Buds / Pineapples / Lollipops / Roses / Crystals`!) ---
  const cropBaseCol =
    theme.ornamentKind === 'bakery'
      ? ['#FF9EBB', '#D85C84']
      : theme.ornamentKind === 'sakura'
        ? ['#FFB3C9', '#E05780']
        : theme.ornamentKind === 'tropical'
          ? ['#FFD43B', '#D9820B']
          : theme.ornamentKind === 'carnival'
            ? ['#FF6B9D', '#7C3AED']
            : theme.ornamentKind === 'royal'
              ? ['#FFE066', '#D99B26']
              : theme.ornamentKind === 'galaxy'
                ? ['#67F2F5', '#7C3AED']
                : ['#FF922B', '#E8590C'];
  const cropTopCol =
    theme.ornamentKind === 'bakery'
      ? ['#FFFFFF', '#FF9EBB']
      : theme.ornamentKind === 'galaxy'
        ? ['#FFFFFF', '#67F2F5']
        : theme.ornamentKind === 'royal'
          ? ['#FFF3B0', '#E5B43B']
          : ['#69DB7C', '#2B8A3E'];
  const cropGeo = mergeGeometries(
    [
      bakeVertexColorGradient(new THREE.SphereGeometry(0.11, 8, 6).scale(1, 1.35, 1).translate(0, 0.08, 0), cropBaseCol[0], cropBaseCol[1]),
      bakeVertexColorGradient(new THREE.ConeGeometry(0.12, 0.24, 6).rotateX(Math.PI).translate(0, 0.24, 0), cropTopCol[0], cropTopCol[1])
    ],
    false
  );
  const cropSpots: Array<[number, number]> = [];
  [-1.6, 3.6].forEach(plotZ => {
    [-0.72, -0.24, 0.24, 0.72].forEach(rx => {
      for (let rz = -1.1; rz <= 1.1; rz += 0.44) {
        cropSpots.push([-11.55 + rx, plotZ + rz]);
      }
    });
  });
  const cropInst = new THREE.InstancedMesh(cropGeo, vcolMat, cropSpots.length);
  cropSpots.forEach(([cx, cz], i) => {
    const cy = terrainHeightAt(cx, cz) + 0.18;
    dummy.position.set(cx, cy, cz);
    dummy.rotation.set(0, i * 0.9, 0);
    dummy.scale.setScalar(0.92 + (i % 3) * 0.12);
    dummy.updateMatrix();
    cropInst.setMatrixAt(i, dummy.matrix);
  });
  cropInst.instanceMatrix.needsUpdate = true;
  envGroup.add(cropInst);

  // --- 6. LUSH WILDFLOWER & CLOVER MEADOW TUFTS (Sway in wind & frost over in Winter!) ---
  const flowerLeafTop = season.id === 'winter' ? '#E4F2FC' : season.id === 'autumn' ? '#C79B44' : '#6AC455';
  const flowerLeafBot = season.id === 'winter' ? '#9AC2DE' : season.id === 'autumn' ? '#8A6228' : '#469236';
  const flowerGeo = mergeGeometries(
    [
      makeOrganicLeafBough(0.24, 0, 0.10, 0, 1.25, 0.58, 1.25, 2.2, flowerLeafTop, flowerLeafBot),
      bakeVertexColorGradient(
        new THREE.SphereGeometry(0.088, 8, 6).translate(-0.09, 0.22, 0.05),
        '#FFFFFF',
        season.id === 'winter' ? '#D6ECFA' : '#FFE066',
        true
      ),
      bakeVertexColorGradient(
        new THREE.SphereGeometry(0.088, 8, 6).translate(0.10, 0.23, -0.04),
        season.id === 'winter' ? '#EBF7FF' : '#FF8FA3',
        season.id === 'winter' ? '#B8D9F0' : '#FF5D8F',
        true
      ),
      bakeVertexColorGradient(
        new THREE.SphereGeometry(0.078, 8, 6).translate(0.0, 0.24, 0.09),
        season.id === 'winter' ? '#FFFFFF' : '#FFD166',
        season.id === 'winter' ? '#D0E6F7' : '#F4A261',
        true
      )
    ],
    false
  );

  const flowerSpots: Array<[number, number]> = [
    // Corral Flanking Gardens & Market Stalls (outside x = ±5.85!)
    [-6.3, -8.8], [-6.4, -11.1], [-10.4, -9.4], [-9.8, -11.1],
    [6.3, -8.8], [6.4, -11.1], [10.4, -9.4], [9.8, -11.1],
    [-2.65, -9.1], [2.65, -9.1], [0.0, -11.0],
    // Bunny Village Square & Burrow Hillside
    [-4.8, -14.2], [-3.2, -16.4], [-0.4, -14.1], [2.2, -14.4], [4.2, -14.2],
    [-5.2, -17.4], [5.2, -17.2], [-1.2, -19.8], [1.6, -19.6], [-8.2, -15.2], [8.2, -14.8],
    // West & East Flanking Verges
    [-9.0, -5.2], [-9.1, -2.4], [-9.0, 0.6], [-9.1, 3.4], [-9.0, 6.4], [-9.2, 8.8],
    [9.0, -5.2], [9.1, -2.4], [9.0, 0.6], [9.1, 3.4], [9.0, 6.4], [9.2, 8.8],
    [-13.2, -1.8], [-13.4, 3.6], [10.4, -2.8], [12.6, 2.2], [12.8, 6.4],
    // South Foreground Flowerbeds & Planters (`z = +10.4 .. +13.6`)
    [-7.2, 10.5], [-5.8, 11.3], [-4.2, 10.5], [-2.3, 10.85], [-1.8, 11.4],
    [0.0, 10.9], [1.8, 11.4], [2.3, 10.85], [4.2, 10.5], [5.8, 11.3], [7.2, 10.5],
    [-9.4, 11.8], [-6.2, 12.8], [-3.2, 12.4], [0.4, 12.6], [3.4, 12.4], [6.4, 12.8], [9.4, 11.8]
  ];
  const flowerInst = new THREE.InstancedMesh(flowerGeo, foliageMat, flowerSpots.length);
  flowerSpots.forEach(([fx, fz], i) => {
    const isPlanter = Math.abs(Math.abs(fx) - 2.34) < 0.6 && Math.abs(fz - 10.85) < 0.2;
    const fy = terrainHeightAt(fx, fz) + (isPlanter ? 0.24 : 0);
    dummy.position.set(fx, fy, fz);
    dummy.rotation.set(0, i * 0.95, 0);
    dummy.scale.setScalar(0.88 + (i % 3) * 0.16);
    dummy.updateMatrix();
    flowerInst.setMatrixAt(i, dummy.matrix);
  });
  flowerInst.instanceMatrix.needsUpdate = true;
  envGroup.add(flowerInst);

  // --- 7. EIGHT AIRY HAND-PAINTED DRIFTING SKY CLOUDS (Soft Watercolor Cumulus Sprites, ZERO Spheres!) ---
  const skyCloudTex = getPainterlyCloudSpriteTexture();
  const skyCloudMat = new THREE.SpriteMaterial({
    map: skyCloudTex,
    color: new THREE.Color(season.id === 'rain' ? '#C7D6E8' : '#FFFFFF'),
    transparent: true,
    opacity: season.id === 'rain' ? 0.84 : 0.72,
    depthWrite: false
  });
  [
    [-19, 8.6, -28, 7.2],
    [-10.5, 9.4, -30, 8.4],
    [-1.5, 10.0, -32, 9.2],
    [8.0, 9.1, -29.5, 7.6],
    [17.5, 8.5, -30.5, 7.2],
    [-15, 7.8, -22, 5.8],
    [13.5, 8.0, -23, 6.0],
    [2.5, 10.6, -35, 9.8]
  ].forEach(([cx, cy, cz, sc]) => {
    const sp = new THREE.Sprite(skyCloudMat);
    sp.position.set(cx, cy, cz);
    sp.scale.set(sc * 1.45, sc * 0.88, 1);
    envGroup.add(sp);
    clouds.push(sp);
  });
}

/**
 * ETHEREAL VOLUMETRIC GLSL CLOUD-MIST SEA + AIRY HAND-PAINTED CUMULUS SPRITES:
 * Completely replaces dense opaque low-poly sphere walls with:
 * 1. A seamless 5-octave domain-warped GLSL FBM Volumetric Cloud-Mist Veil smoothly feathering
 *    from transparent morning mist (`alpha = 0`) at the valley perimeter into dreamy sunlit cumulus sea
 *    far out (with directional FBM self-shadowing & live `uEastOpen` mist parting along the East Highway!).
 * 2. Light, airy, floating hand-painted watercolor cumulus sprites drifting gracefully along the outer rim
 *    and flanking the East Frontier Portal Gate (`eastCloudNorth`, `eastCloudSouth`)!
 */
function buildPerimeterCloudVeilAndEastGate(
  envGroup: THREE.Group,
  _theme: WorldThemeConfig,
  season: SeasonConfig,
  nextTheme: WorldThemeConfig
): {
  eastCloudNorth: THREE.Group;
  eastCloudSouth: THREE.Group;
  eastBarrierArm: THREE.Object3D;
  cloudSeaUniforms: { uTime: { value: number }; uEastOpen: { value: number } };
} {
  const cloudSeaUniforms = {
    uTime: { value: 0 },
    uEastOpen: { value: 0 }
  };

  // 1. ZERO-OVERDRAW CLOUD SEA: Full-screen FBM discard mist plane removed so mobile TBDR GPUs skip 100%
  //    of wasted full-viewport noise fragments; airy marshmallow cloud sprites frame the valley rim cleanly!
  // 2. SPARSE, AIRY WATERCOLOR CUMULUS SPRITES floating softly along outer rim!
  const cloudSpriteTex = getPainterlyCloudSpriteTexture();
  const spriteTint = new THREE.Color(season.id === 'rain' ? '#CEDCEB' : '#FFFFFF');
  const outerCloudMat = new THREE.SpriteMaterial({
    map: cloudSpriteTex,
    color: spriteTint,
    transparent: true,
    opacity: season.id === 'rain' ? 0.66 : 0.58,
    depthWrite: false
  });
  const outerPuffs: Array<[number, number, number, number]> = [
    [-20, 2.5, 21.5, 11.2], [-2, 2.5, 22.5, 11.4], [16, 2.6, 21.6, 11.2],
    [-25.5, 2.7, -12, 11.0], [-25.5, 2.7, 6, 11.0],
    [26.0, 2.8, -18, 11.0], [26.0, 2.7, 8, 11.2],
    [-16, 4.9, -33, 13.8], [10, 5.0, -33, 13.8]
  ];
  outerPuffs.forEach(([px, py, pz, sc]) => {
    const sp = new THREE.Sprite(outerCloudMat);
    sp.position.set(px, py, pz);
    sp.scale.set(sc * 1.48, sc * 0.86, 1);
    sp.renderOrder = 5;
    envGroup.add(sp);
  });

  // 3. ANIMATED EAST HIGHWAY PARTING PAINTERLY CLOUD CURTAIN (`x = +19.5 .. +29.5, z = BAY_ROAD_Z`)
  //    Soft airy painted cumulus puffs that drift smoothly apart North/South on Victory / Map Transition!
  const gateCloudMat = new THREE.SpriteMaterial({
    map: cloudSpriteTex,
    color: spriteTint,
    transparent: true,
    opacity: season.id === 'rain' ? 0.78 : 0.74,
    depthWrite: false
  });
  const makeHalfCurtain = (sideSign: -1 | 1): THREE.Group => {
    const grp = new THREE.Group();
    grp.position.set(0, 0, 0);
    const puffs: Array<[number, number, number, number]> = [
      [20.2, 2.1, BAY_ROAD_Z + sideSign * 1.45, 7.6],
      [23.8, 2.6, BAY_ROAD_Z + sideSign * 2.1, 9.2],
      [28.0, 3.0, BAY_ROAD_Z + sideSign * 1.65, 10.6],
      [22.0, 3.4, BAY_ROAD_Z + sideSign * 0.55, 6.8]
    ];
    puffs.forEach(([px, py, pz, sc]) => {
      const sp = new THREE.Sprite(gateCloudMat);
      sp.position.set(px, py, pz);
      sp.scale.set(sc * 1.42, sc * 0.85, 1);
      sp.renderOrder = 6;
      grp.add(sp);
    });
    envGroup.add(grp);
    return grp;
  };
  const eastCloudNorth = makeHalfCurtain(-1);
  const eastCloudSouth = makeHalfCurtain(1);

  // 4. East Frontier Lifting Highway Barrier Arm (`x = +14.6, z = BAY_ROAD_Z - 1.42`)
  const barrierPivot = new THREE.Group();
  barrierPivot.position.set(14.6, 0.96, BAY_ROAD_Z - 1.42);
  const barParts: THREE.BufferGeometry[] = [];
  for (let s = 0; s < 5; s++) {
    barParts.push(
      boxPart(
        0.14,
        0.14,
        0.54,
        0.02,
        0,
        0,
        0.30 + s * 0.56,
        s % 2 === 0 ? nextTheme.trimAccentHex : '#FFFFFF',
        s % 2 === 0 ? '#9E3828' : '#E5D8C5'
      )
    );
  }
  const barrierMesh = new THREE.Mesh(mergeGeometries(barParts, false), getCozyWoodCartMaterial());
  barrierPivot.add(barrierMesh);
  envGroup.add(barrierPivot);

  return { eastCloudNorth, eastCloudSouth, eastBarrierArm: barrierPivot, cloudSeaUniforms };
}
