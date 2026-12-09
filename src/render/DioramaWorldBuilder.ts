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
import {
  getBotanicalBushCardTextures,
  getBotanicalMeadowClumpCardTextures,
  getBotanicalOakLeafCardTextures,
  getBotanicalSpruceBoughCardTextures
} from './shaders/PhotorealPbrTextures';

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
  grassInst: THREE.InstancedMesh | null;
  maxGrassCount: number;
  meadowClumpInst: THREE.InstancedMesh | null;
  maxMeadowClumpCount: number;
  flowerInst: THREE.InstancedMesh | null;
  ultraSunbeams: THREE.Object3D | null;
  ultraSunMotes: THREE.Object3D | null;
  ultraAtmosphereUniforms: { uTime: { value: number } } | null;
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
  return -13.12 + Math.sin(x * 0.21 + 0.42) * 0.22;
}

/** Scenic winding Southern Riverfront channel framing the bottom foreground (`z ≈ +13.0 .. +17.8`)! */
function southRiverCenterZ(x: number): number {
  return 15.35 + Math.sin(x * 0.15 - 0.45) * 0.85;
}

/**
 * Multi-Tier Storybook Terrain Heightfield (`152m x 136m`):
 * - Flat 0.0m across Courtyard, Ring Road, Bay Road & Station Market Green
 * - Carved sunken northern brook (`brookCenterZ`) AND wide scenic Southern River (`southRiverCenterZ`)
 * - Tier 1 Leveled Village Terrace (`z = -13.6 .. -20.8`) for the Grand Bunny Village & Cottages
 * - Tier 2 Rolling Forested Foothills (`z = -21 .. -28.5`, `|x| > 14`) & Far South Riverbank (`z > 17.6`)
 * - Tier 3 Distant Alpine Horizon Ridges (`z = -28.5 .. -37`) for deep 2.5D/3D parallax!
 */
function terrainHeightAt(x: number, z: number): number {
  const bDist = Math.abs(z - brookCenterZ(x));
  const sRivZ = southRiverCenterZ(x);
  const sDist = Math.abs(z - sRivZ);
  let h = 0.0;

  if (z < -13.95) {
    // Smooth village plateau (`z = -14.0 .. -20.5` rises gently to ~0.34..0.58m)
    const villageT = Math.min(1, (-13.95 - z) / 5.5);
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

  // Far South Meadow Riverbank gently rising across the southern river (`z > sRivZ + 2.1`)
  if (z > sRivZ + 2.1) {
    const farT = Math.min(1, (z - (sRivZ + 2.1)) / 6.5);
    const farSmooth = farT * farT * (3 - 2 * farT);
    h += farSmooth * (0.62 + 0.32 * Math.cos(x * 0.24 + 0.4));
  }

  // Sunken northern brook channel (strictly north of Corral Back Fence `-11.65` with dry green bank!)
  if (bDist < 1.18) {
    const t = bDist / 1.18;
    const bowl = 1 - t * t;
    h -= bowl * 0.66;
  }

  // Carved sunlit Southern Riverbed (`width ~5.5m`, deep `-0.98m` channel so shimmering blue water gleams clearly!)
  if (sDist < 2.75) {
    const t = sDist / 2.75;
    const bowl = 1 - t * t;
    h = THREE.MathUtils.lerp(h, 0.0, bowl) - bowl * 0.98;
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

  // 1. Seamless smooth periodic sunlit turf waves (ZERO polka-dot dark circles!)
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const twoPi = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const ty = (y / size) * twoPi;
    for (let x = 0; x < size; x++) {
      const tx = (x / size) * twoPi;
      const w =
        Math.sin(tx * 2 + Math.cos(ty * 2 + 0.6)) * Math.cos(ty * 2 - tx) * 0.5 +
        Math.sin(tx * 5 - ty * 3) * 0.28 +
        Math.cos(tx * 9 + ty * 7) * 0.14;
      const t = Math.max(0, Math.min(1, 0.56 + w * 0.30));
      const o = (y * size + x) * 4;
      d[o] = Math.round(226 + t * 26);
      d[o + 1] = Math.round(240 + t * 14);
      d[o + 2] = Math.round(204 + t * 28);
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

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
  isGrandStation = false,
  roofOut?: THREE.BufferGeometry[]
): void {
  const roofTarget = roofOut ?? parts;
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
    rz = 0,
    targetArr: THREE.BufferGeometry[] = parts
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
    targetArr.push(bakeVertexColorGradient(g, hexTop, hexBot, true));
  };

  // Warm cream biscuit stone plinth base + 4 stepped corner plinth blocks
  pushLocalBox(width + 0.18, 0.24, depth + 0.18, 0.04, 0, 0.12, 0, '#EFE0C4', '#D7C09B');
  // Milk-cream stucco walls (`#FFFBF2` -> `#F4E7CF`)
  pushLocalBox(width, wallH, depth, 0.07, 0, 0.20 + wallH * 0.5, 0, '#FFFBF2', '#F2E4CA');
  // Half-timber corner pilasters & warm honey-wood mid-wainscot trim band!
  [-1, 1].forEach(sx => {
    [-1, 1].forEach(sz => {
      pushLocalBox(
        0.13,
        wallH + 0.02,
        0.13,
        0.02,
        sx * (width * 0.49),
        0.20 + wallH * 0.5,
        sz * (depth * 0.49),
        '#C88B52',
        '#956032'
      );
    });
  });
  pushLocalBox(width + 0.08, 0.08, depth + 0.08, 0.02, 0, 0.22 + wallH * 0.48, 0, '#D49A60', '#A46D3C');
  // Pastel horizontal cornice trim band
  pushLocalBox(width + 0.14, 0.11, depth + 0.14, 0.03, 0, 0.20 + wallH, 0, '#FFFDF8', '#E7D6B8');

  // Plump Pitched Storybook Roof (`2` sloped pastel shingle wings + 4 sculpted overlapping 3D shingle courses!)
  const roofH = isGrandStation ? 1.18 : 0.96;
  const slopeLen = Math.hypot(depth * 0.58, roofH);
  const slopeTilt = Math.atan2(roofH, depth * 0.56);
  const roofBaseY = 0.22 + wallH;
  const shingleCourses = isGrandStation ? 5 : 4;
  [-1, 1].forEach(sideZ => {
    const tilt = sideZ > 0 ? slopeTilt : -slopeTilt;
    pushLocalBox(
      width + 0.36,
      0.14,
      slopeLen,
      0.045,
      0,
      roofBaseY + roofH * 0.48,
      sideZ * (depth * 0.30),
      roofTopHex,
      roofBotHex,
      tilt,
      0,
      roofTarget
    );
    // Stepped 3D overlapping roof tile / shingle courses catching real directional sun & shadows!
    for (let c = 0; c < shingleCourses; c++) {
      const u = (c + 0.5) / shingleCourses; // 0 = eaves, 1 = ridge
      const zOff = sideZ * (depth * 0.56 * (1 - u) + 0.04);
      const yOff = roofBaseY + roofH * u + 0.09;
      pushLocalBox(
        width + 0.40,
        0.065,
        slopeLen / shingleCourses + 0.06,
        0.018,
        0,
        yOff,
        zOff,
        c % 2 === 0 ? roofTopHex : roofBotHex,
        roofBotHex,
        tilt,
        0,
        roofTarget
      );
    }
    // Carved milk-cream eaves bargeboard beams on both gable sides
    [-1, 1].forEach(endX => {
      pushLocalBox(
        0.09,
        0.19,
        slopeLen + 0.08,
        0.02,
        endX * (width * 0.5 + 0.18),
        roofBaseY + roofH * 0.49,
        sideZ * (depth * 0.30),
        '#FFFDF8',
        '#E2CFAF',
        tilt
      );
    });
  });
  // Soft rounded gable attic triangle filler (tucked cleanly beneath the sloped pastel roof wings!)
  const gableGeo = new THREE.CylinderGeometry(0.06, depth * 0.43, width * 0.88, 3);
  gableGeo.rotateZ(Math.PI * 0.5);
  gableGeo.scale(1, (roofH * 0.84) / (depth * 0.42), 1);
  gableGeo.rotateY(rotY);
  const [gx, gy, gz] = localToWorld(0, roofBaseY + roofH * 0.30, 0);
  gableGeo.translate(gx, gy, gz);
  parts.push(bakeVertexColorGradient(gableGeo, '#FFFDF7', '#EFE1C7', true));

  // Milk-Cream Roof Ridge Cap + Stepped Brick Chimney + Twin Terracotta Chimney Pots!
  pushLocalBox(width + 0.44, 0.14, 0.20, 0.04, 0, roofBaseY + roofH + 0.04, 0, '#FFFDF8', '#EAD9BC');
  const chimX = -width * 0.30;
  const chimY = roofBaseY + roofH * 0.72;
  const chimZ = -depth * 0.14;
  pushLocalBox(0.36, 0.85, 0.36, 0.04, chimX, chimY, chimZ, '#F6C6A8', '#DE9E78');
  pushLocalBox(0.45, 0.10, 0.45, 0.025, chimX, chimY + 0.43, chimZ, '#FFFDF8', '#E5D3B3');
  [-0.08, 0.08].forEach(potOff => {
    const [ppx, ppy, ppz] = localToWorld(chimX + potOff, chimY + 0.58, chimZ);
    parts.push(cylPart(0.058, 0.068, 0.22, 10, ppx, ppy, ppz, '#E88A66', '#B85A3A'));
    parts.push(cylPart(0.072, 0.072, 0.04, 10, ppx, ppy + 0.11, ppz, '#F29B78', '#C66A48'));
  });

  // Front Facade (`+Z`): Timber-Framed Cozy Door + Stone Step + Brass Knob + Striped Scalloped Cafe Awning!
  const frontZ = depth * 0.5 + 0.02;
  // Stone front doorstep slab
  pushLocalBox(0.84, 0.11, 0.30, 0.025, 0, 0.06, frontZ + 0.12, '#EFE6D5', '#C6B499');
  // Timber door surround frame + planked oak door + brass doorknob!
  pushLocalBox(0.68, 1.02, 0.07, 0.02, 0, 0.70, frontZ - 0.01, '#FFFDF8', '#E2CFAF');
  pushLocalBox(0.56, 0.94, 0.09, 0.03, 0, 0.67, frontZ, '#E2A466', '#BE7E42');
  // Vertical plank seam ribs on door
  [-0.14, 0.14].forEach(dx => {
    pushLocalBox(0.025, 0.88, 0.105, 0.008, dx, 0.67, frontZ + 0.008, '#B8783E', '#8F5829');
  });
  // Brass doorknob
  const [knx, kny, knz] = localToWorld(0.18, 0.64, frontZ + 0.065);
  const knob = new THREE.SphereGeometry(0.042, 8, 6);
  knob.translate(knx, kny, knz);
  parts.push(bakeVertexColorGradient(knob, '#FFE066', '#C98A1A', true));
  pushLocalBox(0.72, 0.10, 0.15, 0.025, 0, 1.19, frontZ + 0.02, '#FFFDF8', '#E8D8BC');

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
    // Scalloped front valance tab
    pushLocalBox(
      sw - 0.015,
      0.12,
      0.045,
      0.015,
      sx,
      1.20,
      frontZ + 0.58,
      s % 2 === 0 ? awningHex : '#FFFDF8',
      s % 2 === 0 ? roofBotHex : '#EFE3CE'
    );
  }

  // Warm Glowing Windows with Cocoa Frames, 3D Cross-Mullions, Pastel Shutters & Blooming 3D Flowerboxes!
  const winXs = isGrandStation ? [-width * 0.32, width * 0.32] : [-width * 0.30, width * 0.30];
  const winYs = isGrandStation ? [0.92, 1.88] : [0.98];
  const bloomCols: Array<[string, string]> = [
    ['#FFB3C9', '#E85C84'],
    ['#FFE066', '#E5A424'],
    ['#FFFFFF', '#F0E4CC']
  ];
  winYs.forEach((wy, rowIdx) => {
    winXs.forEach(wx => {
      if (rowIdx === 0 && Math.abs(wx) < 0.48) return;
      pushLocalBox(0.56, 0.56, 0.08, 0.025, wx, wy, frontZ, '#C68850', '#966032');
      const pane = new THREE.BoxGeometry(0.42, 0.42, 0.09);
      pane.rotateY(rotY);
      const [px, py, pz] = localToWorld(wx, wy, frontZ + 0.015);
      pane.translate(px, py, pz);
      glowParts.push(bakeVertexColorGradient(pane, '#FFF8CC', '#FFE078', false));
      // 3D Window cross-mullions (`+`) cleanly framing the warm glowing glass!
      pushLocalBox(0.045, 0.44, 0.11, 0.008, wx, wy, frontZ + 0.018, '#FFFDF8', '#E2CFAF');
      pushLocalBox(0.44, 0.045, 0.11, 0.008, wx, wy, frontZ + 0.018, '#FFFDF8', '#E2CFAF');
      // Flanking pastel wooden shutters
      [-0.36, 0.36].forEach(shOff => {
        pushLocalBox(0.14, 0.52, 0.06, 0.018, wx + shOff, wy, frontZ + 0.01, awningHex, roofBotHex);
      });
      // Window sill flowerbox + lush greenery + 3 tiny 3D blooming flowers!
      pushLocalBox(0.64, 0.12, 0.17, 0.025, wx, wy - 0.32, frontZ + 0.065, '#FFFDF8', '#E5D3B3');
      pushLocalBox(0.54, 0.10, 0.13, 0.028, wx, wy - 0.22, frontZ + 0.065, '#7DE078', '#4EA850');
      [-0.17, 0.0, 0.17].forEach((fx, fi) => {
        const [bx, by, bz] = localToWorld(wx + fx, wy - 0.14, frontZ + 0.08);
        const bloom = new THREE.SphereGeometry(0.055, 7, 5);
        bloom.scale(1.1, 0.72, 1.1);
        bloom.translate(bx, by, bz);
        parts.push(bakeVertexColorGradient(bloom, bloomCols[fi][0], bloomCols[fi][1], true));
      });
    });
  });

  // Grand Station Round Clock Crest with Crisp 3D Clock Hands (`10:10`) above the central awning!
  if (isGrandStation) {
    const [kx, ky, kz] = localToWorld(0, roofBaseY + 0.32, frontZ + 0.08);
    parts.push(cylPart(0.38, 0.38, 0.12, 20, kx, ky, kz, awningHex, roofBotHex, Math.PI * 0.5, rotY));
    parts.push(cylPart(0.32, 0.32, 0.13, 20, kx, ky, kz, '#FFE066', '#D49A24', Math.PI * 0.5, rotY));
    const face = new THREE.CylinderGeometry(0.27, 0.27, 0.14, 20);
    face.rotateX(Math.PI * 0.5);
    face.rotateY(rotY);
    face.translate(kx, ky, kz + 0.015 * cosY);
    glowParts.push(bakeVertexColorGradient(face, '#FFFDF8', '#FFE89E', false));
    // Crisp 3D dark-cocoa clock hands (`10:10`) + center brass pin
    pushLocalBox(0.036, 0.15, 0.03, 0.005, -0.04, roofBaseY + 0.35, frontZ + 0.17, '#4A2C1A', '#2D1A0E', 0, 0.65);
    pushLocalBox(0.032, 0.20, 0.03, 0.005, 0.06, roofBaseY + 0.37, frontZ + 0.17, '#4A2C1A', '#2D1A0E', 0, -0.82);
  }
}

/**
 * Lifelike Pastel Storybook Watermill with a 12-Bucket Overshot Wooden Millwheel & Millrace Trough!
 */
function appendHopstopPastelWatermill(
  parts: THREE.BufferGeometry[],
  glowParts: THREE.BufferGeometry[],
  mx: number,
  my: number,
  mz: number,
  rotY: number,
  roofOut?: THREE.BufferGeometry[]
): void {
  appendHopstopPastelCottage(parts, glowParts, mx, my, mz, rotY, 2.2, 1.85, 1.55, '#7DE4B0', '#48B57E', '#FF8FA9', false, roofOut);
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const wx = mx + 1.26 * cosY;
  const wz = mz - 1.26 * sinY;
  const wy = my + 0.72;

  // Heavy cast-iron axle shaft & central oak wheel hub
  const axle = new THREE.CylinderGeometry(0.11, 0.11, 0.56, 12);
  axle.rotateZ(Math.PI * 0.5);
  axle.rotateY(rotY);
  axle.translate(wx - 0.10 * cosY, wy, wz + 0.10 * sinY);
  parts.push(bakeVertexColorGradient(axle, '#68605C', '#383230', true));

  // Double concentric oak rims framing the 12 angled wooden water-buckets!
  [-0.14, 0.14].forEach(rimOff => {
    const rim = new THREE.TorusGeometry(0.72, 0.048, 8, 24);
    rim.rotateY(Math.PI * 0.5 + rotY);
    rim.translate(wx + rimOff * cosY, wy, wz - rimOff * sinY);
    parts.push(bakeVertexColorGradient(rim, '#D89658', '#985E2B', true));

    const innerRim = new THREE.TorusGeometry(0.46, 0.032, 6, 18);
    innerRim.rotateY(Math.PI * 0.5 + rotY);
    innerRim.translate(wx + rimOff * cosY, wy, wz - rimOff * sinY);
    parts.push(bakeVertexColorGradient(innerRim, '#BA7B42', '#7E4D22', true));
  });

  // 6 paired spokes + 12 angled wooden overshot buckets!
  for (let s = 0; s < 6; s++) {
    const ang = (s / 6) * Math.PI * 2;
    const spoke = new THREE.BoxGeometry(0.05, 1.40, 0.065);
    spoke.rotateX(ang);
    spoke.rotateY(rotY);
    spoke.translate(wx, wy, wz);
    parts.push(bakeVertexColorGradient(spoke, '#C4844A', '#87542A', true));
  }
  for (let p = 0; p < 12; p++) {
    const ang = (p / 12) * Math.PI * 2;
    const paddle = new THREE.BoxGeometry(0.32, 0.045, 0.22);
    paddle.rotateX(ang + 0.35);
    paddle.translate(0, Math.sin(ang) * 0.64, Math.cos(ang) * 0.64);
    paddle.rotateY(rotY);
    paddle.translate(wx, wy, wz);
    parts.push(bakeVertexColorGradient(paddle, p % 2 === 0 ? '#EBB57A' : '#DBA164', '#9E6632', true));
  }

  // Wooden overhead millrace flume trough feeding brook water onto the top buckets
  const flume = new THREE.BoxGeometry(0.68, 0.14, 0.26);
  flume.rotateY(rotY);
  flume.translate(wx - 0.22 * cosY, wy + 0.84, wz + 0.22 * sinY);
  parts.push(bakeVertexColorGradient(flume, '#BA7B42', '#7E4D22', true));
}

/**
 * Victorian Storybook Cast-Iron & Brass Street Lamp Post:
 * Fluted stone plinth, tapered dark-bronze column, decorative collar, hexagonal glass lantern cage
 * with 4 vertical brass mullions, warm glowing filament globe & tiered finial spire!
 */
function appendHopstopLampPost(
  parts: THREE.BufferGeometry[],
  glowParts: THREE.BufferGeometry[],
  lx: number,
  ly: number,
  lz: number
): void {
  // Stepped stone & cast-iron pedestal base
  parts.push(cylPart(0.13, 0.17, 0.16, 12, lx, ly + 0.08, lz, '#EFE5D3', '#C4B094'));
  parts.push(cylPart(0.085, 0.115, 0.20, 10, lx, ly + 0.24, lz, '#5A4A42', '#382D27'));
  // Tapered bronze post + ornamental mid-collar ring
  parts.push(cylPart(0.036, 0.052, 0.90, 10, lx, ly + 0.74, lz, '#665348', '#3D3029'));
  parts.push(cylPart(0.062, 0.062, 0.055, 10, lx, ly + 0.88, lz, '#D8A24A', '#9E6E24'));
  // Brass lantern cradle
  parts.push(cylPart(0.135, 0.072, 0.085, 6, lx, ly + 1.18, lz, '#5C483E', '#3A2C25'));
  // Glowing warm glass lantern prism
  const bulb = new THREE.CylinderGeometry(0.115, 0.090, 0.22, 6);
  bulb.translate(lx, ly + 1.32, lz);
  glowParts.push(bakeVertexColorGradient(bulb, '#FFFDF2', '#FFE078', false));
  // 4 slender bronze corner cage ribs framing the glass panes!
  for (let r = 0; r < 4; r++) {
    const a = (r / 4) * Math.PI * 2 + Math.PI * 0.25;
    parts.push(
      cylPart(0.011, 0.011, 0.23, 5, lx + Math.cos(a) * 0.105, ly + 1.32, lz + Math.sin(a) * 0.105, '#4A3A32', '#2B201B')
    );
  }
  // Tiered pagoda bronze lantern roof + golden finial orb!
  const cap = new THREE.ConeGeometry(0.175, 0.14, 6);
  cap.translate(lx, ly + 1.49, lz);
  parts.push(bakeVertexColorGradient(cap, '#FF8FA9', '#D65C7A', true));
  const fin = new THREE.SphereGeometry(0.036, 8, 6);
  fin.translate(lx, ly + 1.58, lz);
  parts.push(bakeVertexColorGradient(fin, '#FFE066', '#C98A1A', true));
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

  // 2. Massive Expanded Multi-Tier Sculpted Terrain (`152m x 136m`, smooth 96x84 natural earth mesh!)
  const nextTheme = WORLD_THEMES[(theme.tierIndex + 1) % WORLD_THEMES.length];
  const windUniforms = { uTime: { value: 0 } };
  const terrainGeo = new THREE.PlaneGeometry(152, 136, 76, 68);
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
    const sDist = Math.abs(z - southRiverCenterZ(x));
    const villageDist = Math.hypot((x + 0.8) * 0.65, z + 16.0);
    if (bDist < 1.18) {
      tmpCol.copy(riverPebble).lerp(grassMid, bDist / 1.18);
    } else if (sDist < 2.48) {
      // Warm sunlit pebble/sand riverbed & mossy grass embankment along the Southern Riverfront!
      const sT = Math.min(1, sDist / 2.48);
      const riverSand = new THREE.Color(season.id === 'winter' ? '#C4DDF0' : '#D9C79E');
      tmpCol.copy(riverPebble).lerp(riverSand, Math.min(1, sT * 1.35)).lerp(grassMid, Math.max(0, (sT - 0.55) / 0.45));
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
  terrainMesh.userData.pbrSurface = 'meadow';
  envGroup.add(terrainMesh);

  // 3. Weather-Interactive GLSL Voronoï Brook (Rushing + Raindrop Ripples in Rain, Frozen Crystalline Ice in Winter!)
  const waterPath: Array<[number, number, number]> = [];
  const waterLevelY = season.id === 'rain' ? -0.02 : -0.08; // Brook visibly swells higher during rainstorms!
  for (let s = 0; s <= 72; s++) {
    const x = -56 + (s / 72) * 112;
    waterPath.push([x, waterLevelY, brookCenterZ(x)]);
  }
  const waterGeo = sweepProfileXZ([[-0.92, 0], [0.92, 0]], waterPath, '#4FC3E0', undefined, true);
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
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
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

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      // Realistic scrolling river wave heightfield: fast 2-octave in Smooth/High, full 3-octave FBM in Ultra!
      float riverWave(vec2 wp, float t) {
        vec2 p1 = wp * vec2(1.15, 1.75) + vec2(-t * 0.85, t * 0.18);
        vec2 p2 = wp * vec2(2.45, 3.20) + vec2(-t * 1.35, -t * 0.34);
        float w = vnoise(p1) * 0.62 + vnoise(p2) * 0.38;
        if (uRtxMode > 0.5) {
          vec2 p3 = wp * vec2(5.10, 5.80) + vec2(-t * 1.90, t * 0.52);
          w = w * 0.84 + vnoise(p3) * 0.16;
        }
        return w;
      }

      void main() {
        float crossAbs = abs(vStripUv.x);
        float flowT = uTime * uFlowSpeed;

        // Organic broken bank contour (eliminates harsh ruler-straight solid white edge!)
        float edgeJitter = (vnoise(vWPos.xz * 2.2) - 0.5) * 0.13 + (vnoise(vWPos.xz * 5.5) - 0.5) * 0.05;
        float effCross = clamp(crossAbs + edgeJitter, 0.0, 1.0);
        float depthT = 1.0 - smoothstep(0.18, 0.96, effCross);

        // Analytical multi-octave ripple wave normal via finite differences!
        float eps = 0.08;
        float hC = riverWave(vWPos.xz, flowT);
        float hX = riverWave(vWPos.xz + vec2(eps, 0.0), flowT);
        float hZ = riverWave(vWPos.xz + vec2(0.0, eps), flowT);
        vec3 waveNorm = normalize(vec3((hC - hX) * 2.4, 1.0, (hC - hZ) * 2.4));

        // Subtle dappled underwater river-bed pebbles + delicate refracted sunlight caustics!
        float pebbleTex = vnoise(vWPos.xz * 6.5) * 0.6 + vnoise(vWPos.xz * 14.0) * 0.4;
        float causticA = vnoise(vWPos.xz * 2.8 + vec2(-flowT * 0.75, hC * 1.1));
        float causticB = vnoise(vWPos.xz * 4.4 + vec2(-flowT * 1.10, -hC * 0.9));
        float causticNet = smoothstep(0.56, 0.88, 1.0 - abs(causticA - causticB) * 1.8);

        // Natural clear-stream depth absorption (sandy translucent shallows -> lush crystal turquoise-teal!)
        vec3 sandyShallow = mix(uShallowCol, vec3(0.44, 0.72, 0.68), 0.38) * (0.86 + 0.24 * pebbleTex);
        vec3 crystalDeep = mix(uDeepCol, vec3(0.09, 0.46, 0.62), 0.45);
        vec3 refracted = mix(sandyShallow, crystalDeep, smoothstep(0.06, 0.72, depthT));
        refracted += vec3(0.28, 0.46, 0.48) * causticNet * (0.18 + 0.28 * (1.0 - depthT));

        // Authentic Schlick Fresnel Sky, Drifting Clouds & Sunlight Reflection!
        vec3 viewDir = normalize(cameraPosition - vWPos + vec3(1e-5));
        float ndotv = clamp(dot(waveNorm, viewDir), 0.0, 1.0);
        float fresnel = 0.08 + 0.92 * pow(1.0 - ndotv, 3.4);
        float cloudRefl = smoothstep(0.32, 0.82, vnoise(vWPos.xz * 0.24 + vec2(uTime * 0.04, 0.0) + waveNorm.xz * 0.9));
        vec3 skyMirror = mix(vec3(0.42, 0.78, 0.98), vec3(0.98, 0.99, 1.00), cloudRefl * 0.56);
        float reflMix = mix(0.26, 0.54, uRtxMode);
        vec3 waterCol = mix(refracted, skyMirror, clamp(fresnel * reflMix + 0.10, 0.0, 0.72));

        // Crisp pinpoint natural sunlight glints + Ultra dancing diamond micro-sparkles across wave facets!
        vec3 sunDir = normalize(vec3(0.48, 0.72, 0.46));
        vec3 halfV = normalize(sunDir + viewDir + vec3(1e-5));
        float specGlint = pow(max(0.0001, dot(waveNorm, halfV)), 84.0) * mix(0.85, 1.95, uRtxMode);
        if (uRtxMode > 0.5) {
          float microFacet = vnoise(vWPos.xz * 12.5 + vec2(-flowT * 2.4, flowT * 0.85));
          float diamondSpark = pow(max(0.0001, dot(waveNorm, halfV)), 28.0) * smoothstep(0.76, 0.94, microFacet) * 1.35;
          specGlint += diamondSpark * depthT;
          refracted += vec3(0.10, 0.22, 0.20) * causticNet * 0.22;
        }
        waterCol += vec3(1.0, 0.98, 0.86) * specGlint;

        if (uFreeze > 0.1) {
          float glint = pow(max(0.0001, hC), 4.0);
          waterCol = mix(waterCol, vec3(0.94, 0.98, 1.0), clamp(causticNet * 0.35 + glint * 0.42, 0.0, 0.86) * uFreeze);
        }

        if (uRainRipples > 0.1) {
          float rip = rainSplashRipples(vWPos.xz * 1.45, uTime * 1.55);
          waterCol = mix(waterCol, vec3(0.96, 0.99, 1.0), clamp(rip * 0.78, 0.0, 0.85) * uRainRipples);
        }

        // Delicate wispy organic shoreline foam ONLY in broken lapping patches (NO thick white ruler stripe!)
        float shoreBand = smoothstep(0.76, 0.91, effCross) * (1.0 - smoothstep(0.93, 1.0, effCross));
        float foamBreakup = smoothstep(0.44, 0.76, vnoise(vWPos.xz * 4.8 + vec2(-flowT * 0.55, 0.0)));
        waterCol = mix(waterCol, uFoamCol, shoreBand * foamBreakup * mix(0.48, 0.72, uFreeze));

        // Soft feathered translucent shoreline alpha blending seamlessly into wet pebble banks!
        float edgeFeather = 1.0 - smoothstep(0.82, 0.99, effCross);
        float alpha = mix(0.55, 0.90, smoothstep(0.0, 0.45, depthT)) * edgeFeather;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(waterCol, mix(alpha, 0.95 * edgeFeather, uFreeze));
      }
    `
  });
  envGroup.add(new THREE.Mesh(waterGeo, waterMat));

  // 3B. SCENIC SUNLIT SOUTHERN RIVERFRONT WATER RIBBON (`z ≈ +12.9 .. +17.9`, crystal-clear above carved riverbed!)
  const southWaterPath: Array<[number, number, number]> = [];
  for (let s = 0; s <= 72; s++) {
    const x = -56 + (s / 72) * 112;
    southWaterPath.push([x, waterLevelY, southRiverCenterZ(x)]);
  }
  const southWaterGeo = sweepProfileXZ([[-2.42, 0], [2.42, 0]], southWaterPath, '#35B8E8', undefined, true);
  envGroup.add(new THREE.Mesh(southWaterGeo, waterMat));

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
  const staticStoneParts: THREE.BufferGeometry[] = [];
  const staticWoodParts: THREE.BufferGeometry[] = [];
  const staticRoofParts: THREE.BufferGeometry[] = [];
  const warmGlowParts: THREE.BufferGeometry[] = [];
  const spotPadRings: THREE.Mesh[] = [];
  const chevMat = getCozyGlowMaterial('#FFD166', 1.25);
  const chevBaseGeo = new THREE.ConeGeometry(0.15, 0.24, 3);
  chevBaseGeo.rotateZ(Math.PI * 0.5);
  chevBaseGeo.scale(1, 0.16, 1.2);

  // 4A. Sweep all 3 Outer Feeder Roads (West Farm/Mill, North Hobbit Village, East Windmill/Grove) into the Shared Corral!
  // Dip feeder curbs cleanly below the Village Square cobble apron (`dist < 3.05`) so ZERO dark curb streaks ever poke through!
  for (let sIdx = 0; sIdx < 3; sIdx++) {
    const fSamples: Array<[number, number, number]> = [];
    const fCurbSamples: Array<[number, number, number]> = [];
    const fCount = 36;
    for (let i = 0; i <= fCount; i++) {
      const pt = sampleFeederStream(sIdx, i / fCount);
      const inVillageSq = sIdx === 1 && Math.hypot(pt.x + 1.1, pt.z + 15.75) < 3.12;
      fSamples.push([pt.x, pt.y - (inVillageSq ? 0.24 : 0.10), pt.z]);
      fCurbSamples.push([pt.x, pt.y - (inVillageSq ? 0.32 : 0.10), pt.z]);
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
        fCurbSamples,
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
        fCurbSamples,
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

  // 5. Three Bridges Across the Brook (West Timber Bridge -> wood, Central Voussoir Stone Bridge -> stone, East Timber Bridge -> wood)!
  appendRusticTimberFootbridgeParts(staticWoodParts, -7.65, brookCenterZ(-7.65));
  appendVoussoirStoneBridgeParts(staticStoneParts, bridgeX, bridgeZ);
  appendRusticTimberFootbridgeParts(staticWoodParts, 5.85, brookCenterZ(5.85));

  // 6. GRAND BUNNY ORIGIN VILLAGE (`Bối Cảnh Xuất Phát Của Đàn Thỏ` at `z = -14 .. -20.5`)!
  appendGrandBunnyOriginVillage(staticStoneParts, warmGlowParts, theme, season);

  // Hopstop Brand-Kit Pastel Village Ensemble (Stucco walls -> stucco, Shingled roofs -> shingle_roof!)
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
    true,
    staticRoofParts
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
      false,
      staticRoofParts
    );
  });

  appendHopstopPastelWatermill(staticWorldParts, warmGlowParts, -10.35, 0.12, -14.15, 0.24, staticRoofParts);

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
    appendHopstopLampPost(staticWoodParts, warmGlowParts, lx, ly, lz);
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
  appendSharedBunnyCorralAndGates(staticWoodParts, staticGroundParts, warmGlowParts, theme);
  appendMarketStallParts(
    staticWoodParts,
    -8.85,
    0.0,
    -9.25,
    0.25,
    theme.biomeStallPrimaryHex,
    '#FFF8EC',
    true
  );
  appendMarketStallParts(
    staticWoodParts,
    8.85,
    0.0,
    -9.25,
    -0.25,
    theme.biomeStallSecondaryHex,
    '#FFF8EC',
    false
  );

  // 8. Surrounding 4-Direction Biomes + Scenic South Riverfront + Lush West & East Countryside Flanks + Landmarks!
  appendSurroundingBiomesArchitecture(staticWoodParts, theme);
  appendSouthRiverfrontPromenade(staticGroundParts, staticStoneParts, staticWoodParts, warmGlowParts, theme);
  appendOuterEastWestCountryside(staticGroundParts, staticWorldParts, staticStoneParts, staticWoodParts, staticRoofParts, warmGlowParts, theme);
  appendBiomeSignatureLandmarks(staticWorldParts, warmGlowParts, theme);
  appendSeasonalDioramaProps(staticWorldParts, warmGlowParts, season);
  appendLevelProgressionLandmarks(
    staticStoneParts,
    warmGlowParts,
    envGroup,
    hotAirBalloons,
    levelNumber,
    theme.trimAccentHex
  );

  // 9. Warm Butter-Cream Ring-Road Driveway + Extended East Inter-Map Highway + East Frontier Portal!
  appendRingRoadAndBays(staticGroundParts, staticStoneParts, warmGlowParts, envGroup, theme, nextTheme, plusBayMarkers);

  // Flat paved surfaces (roads, curbs, loop paths, sidewalk slabs)
  const mergedStaticGround = new THREE.Mesh(
    mergeGeometries(staticGroundParts, false),
    getCozyGroundSurfaceMaterial()
  );
  mergedStaticGround.castShadow = false;
  mergedStaticGround.receiveShadow = true;
  mergedStaticGround.userData.pbrSurface = 'cobblestone_soft';
  envGroup.add(mergedStaticGround);

  // Material-Family PBR Architectural Meshes (4 clean merged meshes = real Stucco, Fieldstone, Cedar Wood & Clay Shingles!)
  const addArchBucket = (arr: THREE.BufferGeometry[], surfaceTag: string) => {
    if (arr.length === 0) return;
    const mesh = new THREE.Mesh(mergeGeometries(arr, false), woodCartMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.pbrSurface = surfaceTag;
    envGroup.add(mesh);
  };
  addArchBucket(staticWorldParts, 'stucco');
  addArchBucket(staticStoneParts, 'fieldstone');
  addArchBucket(staticWoodParts, 'wood_plank');
  addArchBucket(staticRoofParts, 'shingle_roof');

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
  plazaTop.userData.pbrSurface = 'cobblestone';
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

  // 11. GPU Instanced AAA Botanical Alpha-Card Nature + Wild Meadow Grass & Dandelions + East Gate!
  const { grassInst, maxGrassCount, meadowClumpInst, maxMeadowClumpCount, flowerInst } =
    populateInstancedWorldNature(
      envGroup,
      theme,
      season,
      clouds,
      windUniforms,
      highContrastFocus
    );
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
    if (grassInst) {
      grassInst.visible = false;
      grassInst.count = 0;
    }
    if (meadowClumpInst) {
      meadowClumpInst.visible = false;
      meadowClumpInst.count = 0;
    }
  }

  // 14. ULTRA-EXCLUSIVE CINEMATIC GOLDEN SUNBEAMS & GPU FLOATING POLLEN MOTES (2 draw calls, 0 CPU cost!)
  let ultraSunbeams: THREE.Object3D | null = null;
  let ultraSunMotes: THREE.Object3D | null = null;
  let ultraAtmosphereUniforms: { uTime: { value: number } } | null = null;

  if (!highContrastFocus && season.id !== 'rain') {
    ultraAtmosphereUniforms = { uTime: { value: 0 } };
    const beamTint =
      season.id === 'winter'
        ? new THREE.Color(0.88, 0.95, 1.0)
        : season.id === 'autumn'
          ? new THREE.Color(1.0, 0.86, 0.56)
          : new THREE.Color(1.0, 0.95, 0.76);

    // 5 soft angled volumetric golden sunlight shafts drifting over the village rooftops, brook & meadow
    const beamGeos: THREE.BufferGeometry[] = [];
    const beamSpecs: Array<[number, number, number, number, number, number]> = [
      [5.5, 6.2, -13.5, 4.8, 16.5, 0.0],
      [-2.8, 6.4, -14.8, 4.2, 15.8, 1.4],
      [11.2, 5.8, -6.2, 4.4, 15.2, 2.7],
      [-9.5, 5.8, -8.8, 3.8, 14.5, 4.1],
      [8.2, 5.6, 5.5, 4.2, 14.2, 5.2]
    ];
    for (const [bx, by, bz, bw, bh, phase] of beamSpecs) {
      const plane = new THREE.PlaneGeometry(bw, bh, 1, 1);
      plane.rotateX(-0.26);
      plane.rotateZ(0.46);
      plane.rotateY(-0.18);
      plane.translate(bx, by, bz);
      const nonIdx = plane.toNonIndexed();
      const vCnt = nonIdx.attributes.position.count;
      const pArr = new Float32Array(vCnt);
      pArr.fill(phase);
      nonIdx.setAttribute('aPhase', new THREE.BufferAttribute(pArr, 1));
      beamGeos.push(nonIdx);
    }
    const mergedBeams = mergeGeometries(beamGeos, false);
    const beamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: ultraAtmosphereUniforms.uTime,
        uColor: { value: beamTint }
      },
      vertexShader: /* glsl */ `
        attribute float aPhase;
        varying vec2 vUv;
        varying float vPhase;
        void main() {
          vUv = uv;
          vPhase = aPhase;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying float vPhase;
        void main() {
          // Soft horizontal beam envelope + graceful vertical top-to-ground fade
          float edgeX = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
          edgeX = edgeX * edgeX;
          float fadeY = smoothstep(0.0, 0.42, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
          float shimmer = 0.78 + 0.22 * sin(uTime * 0.55 + vPhase + vUv.x * 4.2);
          float alpha = edgeX * fadeY * shimmer * 0.120;
          if (alpha < 0.002) discard;
          gl_FragColor = vec4(uColor * alpha, alpha);
        }
      `
    });
    const beamMesh = new THREE.Mesh(mergedBeams, beamMat);
    beamMesh.visible = false; // Activated strictly in Ultra (`Siêu nét`)!
    beamMesh.renderOrder = 8;
    beamMesh.frustumCulled = false;
    envGroup.add(beamMesh);
    ultraSunbeams = beamMesh;

    // 84 GPU-animated floating golden sunlight pollen & blossom dust motes (0 CPU per frame!)
    const moteCount = 84;
    const motePositions = new Float32Array(moteCount * 3);
    const moteSeeds = new Float32Array(moteCount * 3);
    for (let m = 0; m < moteCount; m++) {
      const h1 = Math.sin(m * 12.9898 + 1.23) * 43758.5453;
      const h2 = Math.sin(m * 78.233 + 4.56) * 43758.5453;
      const h3 = Math.sin(m * 39.425 + 7.89) * 43758.5453;
      const r1 = h1 - Math.floor(h1);
      const r2 = h2 - Math.floor(h2);
      const r3 = h3 - Math.floor(h3);
      motePositions[m * 3] = (r1 - 0.5) * 28.0;
      motePositions[m * 3 + 1] = 1.2 + r2 * 6.2;
      motePositions[m * 3 + 2] = -18.5 + r3 * 34.0;
      moteSeeds[m * 3] = r1 * 6.283;
      moteSeeds[m * 3 + 1] = 0.55 + r2 * 0.95;
      moteSeeds[m * 3 + 2] = 0.65 + r3 * 0.75;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    moteGeo.setAttribute('aSeed', new THREE.BufferAttribute(moteSeeds, 3));
    const moteMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: ultraAtmosphereUniforms.uTime,
        uColor: { value: beamTint }
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        attribute vec3 aSeed;
        varying float vTwinkle;
        void main() {
          vec3 p = position;
          float t = uTime * aSeed.y + aSeed.x;
          p.x += sin(t * 0.65) * 0.85;
          p.y += sin(t * 0.92 + 1.3) * 0.42;
          p.z += cos(t * 0.52) * 0.72;
          vTwinkle = 0.42 + 0.58 * sin(uTime * 1.9 + aSeed.x * 2.1);
          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPos;
          gl_PointSize = clamp((95.0 / max(8.0, -mvPos.z)) * aSeed.z, 2.2, 6.2);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          float disc = smoothstep(0.5, 0.08, d);
          float a = disc * disc * vTwinkle * 0.62;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor * 1.25, a);
        }
      `
    });
    const motes = new THREE.Points(moteGeo, moteMat);
    motes.visible = false; // Activated strictly in Ultra (`Siêu nét`)!
    motes.renderOrder = 9;
    motes.frustumCulled = false;
    envGroup.add(motes);
    ultraSunMotes = motes;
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
    chimneyPositions,
    grassInst,
    maxGrassCount,
    meadowClumpInst,
    maxMeadowClumpCount,
    flowerInst,
    ultraSunbeams,
    ultraSunMotes,
    ultraAtmosphereUniforms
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
    bevel <= 0.048 || Math.min(sx, sy, sz) < 0.24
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
      const stoneHex = isKey ? '#F6EFE0' : i % 2 === 0 ? '#DECDB4' : '#CAB89E';
      parts.push(
        boxPart(
          0.22,
          0.50 + (isKey ? 0.10 : 0),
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
    parts.push(boxPart(0.28, 0.09, 2.52, 0.025, bx + sideX, 0.70, bz, '#B87C48', '#7D4F28'));
    // Sculpted stone corner newel posts with warm cream stone orb finials!
    [-1.24, 1.24].forEach(endZ => {
      parts.push(boxPart(0.32, 0.78, 0.32, 0.03, bx + sideX, 0.39, bz + endZ, '#EDE3D0', '#B3A086'));
      parts.push(boxPart(0.38, 0.08, 0.38, 0.02, bx + sideX, 0.80, bz + endZ, '#FAF3E6', '#C8B69D'));
      const orb = new THREE.SphereGeometry(0.11, 10, 8);
      orb.translate(bx + sideX, 0.94, bz + endZ);
      parts.push(bakeVertexColorGradient(orb, '#FFF9ED', '#D4C0A2', true));
    });
  });
  // Staggered cream flagstone deck slabs across the stone bridge walkway
  for (let s = -3; s <= 3; s++) {
    const u = s / 3;
    const arch = (1 - u * u) * 0.06;
    parts.push(
      boxPart(
        1.82,
        0.045,
        0.31,
        0.015,
        bx,
        0.18 + arch,
        bz + s * 0.35,
        s % 2 === 0 ? '#F4E9D6' : '#E8DAC2',
        '#B8A58C'
      )
    );
  }
}

function appendRusticTimberFootbridgeParts(
  parts: THREE.BufferGeometry[],
  bx: number,
  bz: number
): void {
  // Arched stringer beams + 9 cross-planks with iron nail heads + capped post handrails & side rope rails!
  [-0.65, 0.65].forEach(sx => {
    parts.push(boxPart(0.12, 0.14, 2.55, 0.02, bx + sx, 0.16, bz, '#8C5830', '#5E391D'));
    parts.push(boxPart(0.09, 0.07, 2.55, 0.015, bx + sx, 0.64, bz, '#BA804D', '#87542D'));
    // Lower braided hemp rope rail running between bridge posts
    parts.push(boxPart(0.045, 0.045, 2.38, 0.01, bx + sx, 0.43, bz, '#E5CE9E', '#B59B6B'));
    [-1.05, 0, 1.05].forEach(pz => {
      parts.push(boxPart(0.12, 0.62, 0.12, 0.02, bx + sx, 0.37, bz + pz, '#87542D', '#593419'));
      parts.push(boxPart(0.16, 0.06, 0.16, 0.015, bx + sx, 0.70, bz + pz, '#C88E56', '#8E5A31'));
    });
  });
  for (let p = -4; p <= 4; p++) {
    const uz = p / 4;
    const arch = (1 - uz * uz) * 0.08;
    const shade = p % 2 === 0 ? '#CE925A' : '#BF824B';
    parts.push(boxPart(1.42, 0.06, 0.24, 0.015, bx, 0.23 + arch, bz + p * 0.27, shade, '#8E5A31'));
    // Subtle dark-iron nail heads fastening each plank edge
    [-0.56, 0.56].forEach(nx => {
      parts.push(boxPart(0.035, 0.018, 0.035, 0.005, bx + nx, 0.266 + arch, bz + p * 0.27, '#544B48', '#2E2927'));
    });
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
  // 1. Cobblestone Village Square Terrace Apron (`x = -1.1, z = -15.7`, raised cleanly above dirt tracks -> ZERO z-fighting!)
  const sqY = terrainHeightAt(-1.1, -15.7) + 0.045;
  parts.push(
    cylPart(2.85, 3.05, 0.14, 24, -1.1, sqY - 0.01, -15.75, season.id === 'winter' ? '#EDF4FA' : theme.plazaHex, theme.plazaMedallionHex)
  );
  // Decorative stone ring pavers in the center of the Village Square
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    parts.push(
      boxPart(
        0.48,
        0.05,
        0.34,
        0.02,
        -1.1 + Math.cos(a) * 2.45,
        sqY + 0.055,
        -15.75 + Math.sin(a) * 2.45,
        i % 2 === 0 ? '#FAF3E6' : theme.plazaMedallionHex,
        '#B5A084',
        -a
      )
    );
  }

  // 2. GRAND HOBBIT-STYLE BUNNY BURROW MOUND (`x = -1.95, z = -18.65`) — Recessed cleanly behind the Round Oak Portal!
  const bx = -1.95;
  const bz = -18.65;
  const by = terrainHeightAt(bx, bz);

  // Lush layered grassy knoll sitting strictly BEHIND the front facade (`z <= bz + 0.90`) so Portal & Windows NEVER clip!
  const mainDome = new THREE.SphereGeometry(2.18, 20, 14);
  mainDome.scale(1.18, 0.78, 0.72);
  mainDome.translate(bx, by + 0.56, bz - 0.85);
  parts.push(bakeVertexColorGradient(mainDome, domeTop, domeBot, true));

  const upperTurf = new THREE.SphereGeometry(1.45, 16, 12);
  upperTurf.scale(1.16, 0.66, 0.74);
  upperTurf.translate(bx + 0.25, by + 1.44, bz - 0.98);
  parts.push(bakeVertexColorGradient(upperTurf, domeTop, domeBot, true));

  // Cozy milk-cream plastered front Hobbit burrow wall cleanly backing the stone arch & round windows!
  parts.push(boxPart(3.85, 1.52, 0.72, 0.06, bx, by + 0.76, bz + 0.58, '#FFF7E8', '#E2D0B2'));

  // Retaining ashlar stone wing-walls flanking the burrow facade
  [-2.05, 2.05].forEach(wx => {
    parts.push(
      boxPart(1.12, 1.15, 0.48, 0.04, bx + wx, by + 0.56, bz + 0.82, '#E5D8C3', '#AE9A80', wx < 0 ? 0.28 : -0.28)
    );
    parts.push(
      boxPart(1.22, 0.12, 0.56, 0.025, bx + wx, by + 1.16, bz + 0.82, '#BA804D', '#87542D', wx < 0 ? 0.28 : -0.28)
    );
  });

  // Grand Round Oak Portal Frame + Radiating Carved Stone Arch Voussoir Blocks!
  const archTorus = new THREE.TorusGeometry(0.95, 0.15, 12, 26, Math.PI);
  archTorus.translate(bx, by + 0.42, bz + 1.05);
  parts.push(bakeVertexColorGradient(archTorus, '#A86E3D', '#6E4220', true));
  for (let v = 0; v < 9; v++) {
    const va = (v / 8) * Math.PI;
    const vx = bx + Math.cos(va) * 1.12;
    const vy = by + 0.44 + Math.sin(va) * 1.12;
    const voussoir = new THREE.BoxGeometry(0.24, 0.20, 0.24);
    voussoir.rotateZ(va - Math.PI * 0.5);
    voussoir.translate(vx, vy, bz + 1.04);
    parts.push(bakeVertexColorGradient(voussoir, v === 4 ? '#FAF2E2' : v % 2 === 0 ? '#E8DAC2' : '#D4C2A6', '#9C8A70', true));
  }

  [-0.95, 0.95].forEach(px => {
    parts.push(boxPart(0.30, 0.85, 0.32, 0.03, bx + px, by + 0.42, bz + 1.05, '#965E32', '#633B1C'));
  });

  // Warm Golden-Lit Interior Portal Disc + Cream Cobble Threshold Step!
  const portalDisc = new THREE.CylinderGeometry(0.86, 0.86, 0.08, 22);
  portalDisc.rotateX(Math.PI * 0.5);
  portalDisc.translate(bx, by + 0.52, bz + 0.96);
  glowParts.push(bakeVertexColorGradient(portalDisc, '#FFF3B0', '#FFB703', false));
  parts.push(boxPart(1.85, 0.10, 0.52, 0.025, bx, by + 0.05, bz + 1.24, '#EFE5D3', '#C4B094'));

  // Sculpted Bunny-Ear Roof Finials + Giant Golden 3D Carrot Crest perched clearly above the Stone Arch!
  [-0.36, 0.36].forEach(ex => {
    const earOuter = new THREE.SphereGeometry(0.22, 12, 10);
    earOuter.scale(0.68, 1.85, 0.42);
    earOuter.rotateZ(ex < 0 ? 0.14 : -0.14);
    earOuter.translate(bx + ex, by + 1.88, bz + 0.96);
    parts.push(bakeVertexColorGradient(earOuter, '#FFF8EE', '#DFCBB2', true));

    const earInner = new THREE.SphereGeometry(0.13, 10, 8);
    earInner.scale(0.62, 1.45, 0.35);
    earInner.rotateZ(ex < 0 ? 0.14 : -0.14);
    earInner.translate(bx + ex, by + 1.86, bz + 1.05);
    parts.push(bakeVertexColorGradient(earInner, '#FF9EBB', '#E86F92', true));
  });

  // Golden 3D Carrot Emblem Plaque over the Portal
  const carrotBody = new THREE.ConeGeometry(0.16, 0.62, 10);
  carrotBody.rotateZ(Math.PI * 0.5);
  carrotBody.translate(bx, by + 1.56, bz + 1.18);
  parts.push(bakeVertexColorGradient(carrotBody, '#FF922B', '#E8590C', true));
  const carrotLeaves = new THREE.ConeGeometry(0.14, 0.26, 6);
  carrotLeaves.rotateZ(-Math.PI * 0.5);
  carrotLeaves.translate(bx - 0.34, by + 1.56, bz + 1.18);
  parts.push(bakeVertexColorGradient(carrotLeaves, '#69DB7C', '#2F9E44', true));

  // Two Round Glowing Hobbit Windows with 3D Cross-Mullions & Blooming Flowerboxes!
  [-1.56, 1.56].forEach(wx => {
    const winRot = wx < 0 ? 0.12 : -0.12;
    const winFrame = new THREE.TorusGeometry(0.28, 0.055, 10, 20);
    winFrame.rotateY(winRot);
    winFrame.translate(bx + wx, by + 0.78, bz + 0.96);
    parts.push(bakeVertexColorGradient(winFrame, '#8C5830', '#593419', true));

    const winPane = new THREE.CylinderGeometry(0.25, 0.25, 0.04, 18);
    winPane.rotateX(Math.PI * 0.5);
    winPane.rotateY(winRot);
    winPane.translate(bx + wx, by + 0.78, bz + 0.94);
    glowParts.push(bakeVertexColorGradient(winPane, '#FFF6CC', '#FFD166', false));

    // 3D cross-mullions across the round Hobbit window
    parts.push(boxPart(0.04, 0.50, 0.06, 0.008, bx + wx, by + 0.78, bz + 0.97, '#8C5830', '#593419', winRot));
    parts.push(boxPart(0.50, 0.04, 0.06, 0.008, bx + wx, by + 0.78, bz + 0.97, '#8C5830', '#593419', winRot));

    parts.push(
      boxPart(0.62, 0.14, 0.20, 0.02, bx + wx, by + 0.44, bz + 1.02, '#AD7342', '#7A4D27', winRot)
    );
    parts.push(
      boxPart(0.52, 0.09, 0.14, 0.02, bx + wx, by + 0.53, bz + 1.02, '#7CE078', '#4EA850', winRot)
    );
    [-0.16, 0, 0.16].forEach((ox, bi) => {
      const fl = new THREE.SphereGeometry(0.055, 7, 5);
      fl.translate(bx + wx + ox, by + 0.60, bz + 1.04);
      parts.push(bakeVertexColorGradient(fl, bi === 1 ? '#FFE066' : '#FFB3C9', '#E06488', true));
    });
  });

  // Brick Chimney Stack on top of the Bunny Burrow + Twin Terracotta Chimney Pots
  parts.push(boxPart(0.42, 0.95, 0.42, 0.03, bx - 0.9, by + 2.02, bz - 0.65, '#D96B52', '#9E3F2C'));
  parts.push(boxPart(0.52, 0.12, 0.52, 0.02, bx - 0.9, by + 2.50, bz - 0.65, '#FFF9ED', '#DECBB0'));
  parts.push(cylPart(0.068, 0.08, 0.22, 10, bx - 0.9, by + 2.66, bz - 0.65, '#E88A66', '#B35536'));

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
  // Stepped base stone ring + smooth inner stone masonry drum + 16 protruding staggered ashlar stones!
  parts.push(cylPart(0.66, 0.70, 0.12, 16, wx, wy + 0.06, wz, '#D4C7B2', '#998974'));
  parts.push(cylPart(0.56, 0.62, 0.68, 16, wx, wy + 0.34, wz, '#DED3C1', '#9E8E78'));
  for (let row = 0; row < 2; row++) {
    const stones = 8;
    const yRow = wy + 0.24 + row * 0.26;
    const rad = row === 0 ? 0.59 : 0.56;
    for (let s = 0; s < stones; s++) {
      const a = (s / stones) * Math.PI * 2 + row * (Math.PI / stones);
      const stoneCol = (s + row) % 2 === 0 ? '#EFE5D3' : '#CFC1AA';
      parts.push(
        boxPart(
          0.26,
          0.19,
          0.12,
          0.02,
          wx + Math.cos(a) * rad,
          yRow,
          wz + Math.sin(a) * rad,
          stoneCol,
          '#9C8B74',
          -a + Math.PI * 0.5
        )
      );
    }
  }
  const coping = new THREE.TorusGeometry(0.58, 0.075, 10, 20);
  coping.rotateX(Math.PI * 0.5);
  coping.translate(wx, wy + 0.68, wz);
  parts.push(bakeVertexColorGradient(coping, '#EFE6D5', '#B5A38B', true));

  // Water disc inside well
  parts.push(cylPart(0.46, 0.46, 0.06, 16, wx, wy + 0.52, wz, '#4FC3E0', '#277DA1'));

  // Twin upright timber posts + windlass spindle + coiled hemp rope + iron crank + banded oak bucket!
  [-0.48, 0.48].forEach(px => {
    parts.push(boxPart(0.11, 1.18, 0.11, 0.02, wx + px, wy + 1.24, wz, '#8C5830', '#593419'));
  });
  parts.push(cylPart(0.052, 0.052, 1.02, 10, wx, wy + 1.42, wz, '#BA804D', '#7D4F28', 0, Math.PI * 0.5));
  // Coiled hemp rope around windlass + vertical taut rope descending to bucket
  parts.push(cylPart(0.082, 0.082, 0.24, 10, wx, wy + 1.42, wz, '#EAD4A4', '#BFA370', 0, Math.PI * 0.5));
  parts.push(cylPart(0.016, 0.016, 0.32, 6, wx, wy + 1.26, wz, '#E8D2A0', '#BFA370'));
  // Iron L-crank handle on the right post
  parts.push(boxPart(0.14, 0.04, 0.04, 0.008, wx + 0.58, wy + 1.42, wz, '#49454E', '#2A272E'));
  parts.push(boxPart(0.04, 0.16, 0.04, 0.008, wx + 0.64, wy + 1.35, wz, '#49454E', '#2A272E'));
  parts.push(cylPart(0.024, 0.024, 0.12, 8, wx + 0.70, wy + 1.28, wz, '#BA804D', '#7D4F28', 0, Math.PI * 0.5));
  // Hanging banded oak bucket + iron hoops + curved bail handle
  parts.push(cylPart(0.14, 0.105, 0.23, 12, wx, wy + 1.04, wz, '#C88A52', '#7E4E26'));
  [0.98, 1.10].forEach(hy => {
    const hoop = new THREE.TorusGeometry(hy > 1.04 ? 0.138 : 0.118, 0.012, 6, 14);
    hoop.rotateX(Math.PI * 0.5);
    hoop.translate(wx, wy + hy, wz);
    parts.push(bakeVertexColorGradient(hoop, '#4B4750', '#252329', true));
  });
  const bail = new THREE.TorusGeometry(0.12, 0.012, 6, 12, Math.PI);
  bail.translate(wx, wy + 1.14, wz);
  parts.push(bakeVertexColorGradient(bail, '#4B4750', '#252329', true));

  // Pitched A-frame well roof + 3 overlapping 3D shingle rows on each slope + ridge cap!
  [-0.36, 0.36].forEach(sideZ => {
    const tilt = sideZ < 0 ? 0.55 : -0.55;
    const slope = new THREE.BoxGeometry(1.36, 0.075, 0.82);
    slope.rotateX(tilt);
    slope.translate(wx, wy + 1.92, wz + sideZ * 0.85);
    parts.push(bakeVertexColorGradient(slope, roofHex, undefined, true));
    for (let r = 0; r < 3; r++) {
      const u = (r + 0.5) / 3;
      const shingle = new THREE.BoxGeometry(1.40, 0.045, 0.28);
      shingle.rotateX(tilt);
      shingle.translate(
        wx,
        wy + 1.77 + u * 0.34,
        wz + sideZ * (1.28 * (1 - u) + 0.10)
      );
      parts.push(bakeVertexColorGradient(shingle, roofHex, '#8A4434', true));
    }
  });
  parts.push(boxPart(1.46, 0.10, 0.14, 0.02, wx, wy + 2.16, wz, '#FFF9ED', '#D8C4A0'));
}

/**
 * Lifelike Coopered Oak Barrel (16-Seg Curved 3-Band Bilge, Recessed Lid, Wooden Bung & 3 Iron Hoops!)
 */
function appendCooperedBarrelParts(
  parts: THREE.BufferGeometry[],
  bx: number,
  by: number,
  bz: number,
  scale = 1.0
): void {
  const h = 0.64 * scale;
  const rMid = 0.245 * scale;
  const rShld = 0.228 * scale;
  const rEnd = 0.188 * scale;
  parts.push(cylPart(rShld, rEnd, h * 0.28, 16, bx, by + h * 0.14, bz, '#C68850', '#87532B'));
  parts.push(cylPart(rMid, rShld, h * 0.22, 16, bx, by + h * 0.39, bz, '#D49860', '#965F33'));
  parts.push(cylPart(rShld, rMid, h * 0.22, 16, bx, by + h * 0.61, bz, '#DCA068', '#9E6638'));
  parts.push(cylPart(rEnd, rShld, h * 0.28, 16, bx, by + h * 0.86, bz, '#E0A670', '#A46C3E'));
  // Recessed oak lid + raised wooden rim lip + wooden bung stopper!
  const lidRim = new THREE.TorusGeometry(rEnd * 0.94, 0.018 * scale, 6, 16);
  lidRim.rotateX(Math.PI * 0.5);
  lidRim.translate(bx, by + h, bz);
  parts.push(bakeVertexColorGradient(lidRim, '#D49860', '#8C5830', true));
  parts.push(cylPart(0.024 * scale, 0.028 * scale, 0.03 * scale, 8, bx + 0.06 * scale, by + h + 0.01, bz + 0.04 * scale, '#8C5830', '#593419'));

  [0.14, 0.48, 0.84].forEach(ht => {
    const r = ht === 0.48 ? rMid * 1.025 : rEnd * 1.08;
    const hoop = new THREE.TorusGeometry(r, 0.017 * scale, 7, 16);
    hoop.rotateX(Math.PI * 0.5);
    hoop.translate(bx, by + h * ht, bz);
    parts.push(bakeVertexColorGradient(hoop, '#4B4750', '#252329', true));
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
    const stripeGeo = new THREE.BoxGeometry(sw + 0.015, 0.075, 1.56);
    stripeGeo.rotateX(0.16);
    stripeGeo.rotateY(rotY);
    stripeGeo.translate(sx, my + 1.82, sz);
    parts.push(bakeVertexColorGradient(stripeGeo, col, undefined, true));

    // Scalloped front valance tab
    const [vx, vz] = toW(lx, 0.80);
    parts.push(boxPart(sw * 0.92, 0.16, 0.06, 0.02, vx, my + 1.64, vz, col, undefined, rotY));
  }

  // 3 Slatted Wooden Display Crates stocked with Realistic 3D Leafy Carrots, Apples & Corked Honey Jars!
  [-0.68, 0, 0.68].forEach((lx, idx) => {
    const [kx, kz] = toW(lx, 0.14);
    parts.push(boxPart(0.56, 0.18, 0.52, 0.02, kx, my + 0.85, kz, '#C68850', '#8C5830', rotY));
    parts.push(boxPart(0.58, 0.035, 0.54, 0.01, kx, my + 0.94, kz, '#DCA26A', '#9E6636', rotY));
    if (isCarrotStall && idx !== 1) {
      // Real tapered 3D orange carrots with green frond tufts!
      for (let p = -1; p <= 1; p++) {
        const [px, pz] = toW(lx + p * 0.14, 0.14 + (p % 2) * 0.08);
        const carrot = new THREE.ConeGeometry(0.055, 0.24, 8);
        carrot.rotateZ(Math.PI * 0.38);
        carrot.rotateY(rotY + p * 0.3);
        carrot.translate(px, my + 0.99, pz);
        parts.push(bakeVertexColorGradient(carrot, '#FF9E32', '#E06008', true));
        const frond = new THREE.ConeGeometry(0.042, 0.12, 5);
        frond.rotateZ(-Math.PI * 0.35);
        frond.rotateY(rotY + p * 0.3);
        frond.translate(px + 0.12 * cosY, my + 1.02, pz - 0.12 * sinY);
        parts.push(bakeVertexColorGradient(frond, '#7CE874', '#38963E', true));
      }
    } else if (!isCarrotStall && idx !== 1) {
      // Golden corked glass honey jars!
      for (let p = -1; p <= 1; p += 2) {
        const [px, pz] = toW(lx + p * 0.12, 0.14);
        parts.push(cylPart(0.075, 0.085, 0.17, 10, px, my + 1.01, pz, '#FFE066', '#E59B18'));
        parts.push(cylPart(0.062, 0.062, 0.045, 10, px, my + 1.11, pz, '#FFFDF8', '#E5D3B3'));
      }
    } else {
      // Plump shiny orchard apples / berries with stems & tiny emerald leaves!
      const prodCol = isCarrotStall ? '#F24C6A' : '#9D6BFF';
      for (let p = -1; p <= 1; p++) {
        const [px, pz] = toW(lx + p * 0.13, 0.14 + (p % 2) * 0.08);
        const item = new THREE.SphereGeometry(0.095, 10, 8);
        item.translate(px, my + 0.99, pz);
        parts.push(bakeVertexColorGradient(item, prodCol, '#8A2442', true));
        parts.push(cylPart(0.01, 0.01, 0.06, 5, px, my + 1.09, pz, '#5C3A20', '#382210'));
        const leaf = new THREE.SphereGeometry(0.036, 6, 4);
        leaf.scale(1.4, 0.3, 0.8);
        leaf.translate(px + 0.035, my + 1.10, pz);
        parts.push(bakeVertexColorGradient(leaf, '#7AE068', '#3B8A3C', true));
      }
    }
  });
  // Hanging framed chalkboard menu sign beside the stall!
  const [sgx, sgz] = toW(1.18, 0.56);
  parts.push(boxPart(0.40, 0.30, 0.04, 0.012, sgx, my + 1.32, sgz, '#C68850', '#8C5830', rotY));
  parts.push(boxPart(0.32, 0.22, 0.052, 0.006, sgx, my + 1.32, sgz, '#3A4046', '#25292E', rotY));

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
  // Stepped stone plinth + 16-segment plastered windmill tower + cornice ring + door & round loft window!
  parts.push(cylPart(1.16, 1.24, 0.42, 16, wx, wy + 0.21, wz, '#E5DAC7', '#B2A088'));
  const tower = new THREE.CylinderGeometry(0.72, 1.12, 2.45, 16);
  tower.translate(wx, wy + 1.26, wz);
  parts.push(bakeVertexColorGradient(tower, '#FFFBF2', '#DECDB6', true));
  // Timber cornice gallery collar
  parts.push(cylPart(0.82, 0.78, 0.12, 16, wx, wy + 2.46, wz, '#C68850', '#8C5830'));
  // Cozy front oak door & loft window
  parts.push(boxPart(0.46, 0.76, 0.14, 0.025, wx, wy + 0.56, wz + 1.05, '#C68850', '#8C5830'));
  parts.push(cylPart(0.20, 0.20, 0.12, 14, wx, wy + 1.56, wz + 0.90, '#A86E3D', '#6E4220', Math.PI * 0.5, 0));
  parts.push(cylPart(0.14, 0.14, 0.14, 14, wx, wy + 1.56, wz + 0.91, '#FFF3B0', '#FFD166', Math.PI * 0.5, 0));

  const roof = new THREE.ConeGeometry(0.98, 1.02, 16);
  roof.translate(wx, wy + 2.98, wz);
  parts.push(bakeVertexColorGradient(roof, accentHex, undefined, true));
  // Brass spire finial
  parts.push(cylPart(0.03, 0.06, 0.24, 8, wx, wy + 3.55, wz, '#FFE066', '#C98A1A'));

  const bladeParts: THREE.BufferGeometry[] = [];
  bladeParts.push(
    bakeVertexColorGradient(new THREE.SphereGeometry(0.19, 12, 10), '#7A4D27', '#543218', true)
  );
  bladeParts.push(
    bakeVertexColorGradient(
      new THREE.CylinderGeometry(0.11, 0.11, 0.22, 12).rotateX(Math.PI * 0.5),
      '#FFE066',
      '#C98A1A',
      true
    )
  );
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const spar = new THREE.BoxGeometry(0.08, 1.96, 0.08);
    spar.translate(0, 0.98, 0);
    spar.rotateZ(ang);
    bladeParts.push(bakeVertexColorGradient(spar, '#8C5830', '#633B1C', true));

    const sail = new THREE.BoxGeometry(0.38, 1.44, 0.025);
    sail.translate(0.19, 1.12, 0.02);
    sail.rotateZ(ang);
    bladeParts.push(bakeVertexColorGradient(sail, '#FFFDF7', '#EAE0CE', true));

    // Crisp wooden lattice crossbars across every windmill sail!
    for (let r = 0; r < 4; r++) {
      const rung = new THREE.BoxGeometry(0.42, 0.035, 0.045);
      rung.translate(0.19, 0.52 + r * 0.40, 0.025);
      rung.rotateZ(ang);
      bladeParts.push(bakeVertexColorGradient(rung, '#9A6438', '#6B3F1E', true));
    }
  }

  const bladesPivot = new THREE.Group();
  bladesPivot.position.set(wx, wy + 2.26, wz + 0.86);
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

  // 1. Solid Left & Right Front Fence Wings — ONLY ONE Central Gate Opening (`|x| < 1.18`) + Pointed Picket Caps!
  for (let fx = -7.6; fx <= 7.6; fx += 0.42) {
    if (Math.abs(fx) < 1.22) continue;
    parts.push(boxPart(0.13, 0.74, 0.09, 0.02, fx, 0.37, frontZ, fTop, fBot));
    const cap = new THREE.ConeGeometry(0.088, 0.13, 4);
    cap.rotateY(Math.PI * 0.25);
    cap.translate(fx, 0.79, frontZ);
    parts.push(bakeVertexColorGradient(cap, '#FFF8EA', fTop, true));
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

  // Hopstop Station Clock Medallion with Gilded Ring & 3D Hands (`10:10`) crowning the Central Gate Beam!
  parts.push(cylPart(0.37, 0.37, 0.12, 22, 0, 2.20, frontZ, '#FF8FA9', '#DF6482', Math.PI * 0.5, 0));
  parts.push(cylPart(0.31, 0.31, 0.132, 22, 0, 2.20, frontZ, '#FFE066', '#D49A24', Math.PI * 0.5, 0));
  const clockFace = new THREE.CylinderGeometry(0.26, 0.26, 0.142, 22);
  clockFace.rotateX(Math.PI * 0.5);
  clockFace.translate(0, 2.20, frontZ + 0.01);
  glowParts.push(bakeVertexColorGradient(clockFace, '#FFFDF8', '#FFEAA8', false));
  // Crisp 3D cocoa clock hands (`10:10`) + central brass hub
  const hHand = new THREE.BoxGeometry(0.036, 0.14, 0.03);
  hHand.rotateZ(0.72);
  hHand.translate(-0.045, 2.23, frontZ + 0.095);
  parts.push(bakeVertexColorGradient(hHand, '#4A2C1A', '#2D1A0E', true));
  const mHand = new THREE.BoxGeometry(0.030, 0.19, 0.03);
  mHand.rotateZ(-0.82);
  mHand.translate(0.055, 2.24, frontZ + 0.095);
  parts.push(bakeVertexColorGradient(mHand, '#4A2C1A', '#2D1A0E', true));
  parts.push(cylPart(0.035, 0.035, 0.045, 10, 0, 2.20, frontZ + 0.095, '#FFE066', '#C98A1A', Math.PI * 0.5, 0));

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
      const slat = new THREE.BoxGeometry(slatW, 0.075, 0.94);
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
      const miniCarrot = new THREE.SphereGeometry(0.068, 8, 6);
      miniCarrot.scale(1.25, 0.85, 0.85);
      miniCarrot.translate(ix + cxOff, 0.30, -9.98);
      parts.push(bakeVertexColorGradient(miniCarrot, '#FFA557', '#E67A28', true));
      const leaf = new THREE.ConeGeometry(0.038, 0.11, 5);
      leaf.rotateZ(-0.55);
      leaf.translate(ix + cxOff + 0.09, 0.33, -9.98);
      parts.push(bakeVertexColorGradient(leaf, '#7CE878', '#3D9A44', true));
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

  // Meadow-specific Twine-Bound Hay Bales & Barrels ONLY in Meadow!
  if (theme.ornamentKind === 'meadow') {
    [
      [-11.2, 6.85, 0.15],
      [-12.05, 7.15, -0.35],
      [-11.55, 7.0, 0.55]
    ].forEach(([hx, hz, ry], idx) => {
      const hy = terrainHeightAt(hx, hz) + (idx === 2 ? 0.48 : 0);
      const bale = new THREE.CylinderGeometry(0.38, 0.38, 0.78, 16);
      bale.rotateZ(Math.PI * 0.5);
      bale.rotateY(ry);
      bale.translate(hx, hy + 0.34, hz);
      parts.push(bakeVertexColorGradient(bale, '#FBE07C', '#CFA034', true));
      // Twin hemp twine bindings wrapping each golden hay bale!
      [-0.20, 0.20].forEach(bOff => {
        const twine = new THREE.TorusGeometry(0.385, 0.018, 6, 16);
        twine.rotateY(Math.PI * 0.5 + ry);
        twine.translate(hx + Math.cos(ry) * bOff, hy + 0.34, hz - Math.sin(ry) * bOff);
        parts.push(bakeVertexColorGradient(twine, '#A8743E', '#754C22', true));
      });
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
    // 3 Lifelike Stacked Langstroth Wooden Beehives (`Apiary`) with Landing Boards & Pitched Roofs!
    [
      [11.45, -3.65, '#FFE066'],
      [12.15, -3.05, '#FF9EBB'],
      [11.35, -2.35, '#8CE99A']
    ].forEach(([bx, bz, roofCol]) => {
      const x = bx as number;
      const z = bz as number;
      const by = terrainHeightAt(x, z);
      // 4 wooden hive stand legs + bottom board + landing porch
      parts.push(boxPart(0.58, 0.14, 0.58, 0.02, x, by + 0.07, z, '#87542D', '#593419'));
      parts.push(boxPart(0.52, 0.05, 0.64, 0.012, x, by + 0.16, z + 0.06, '#C88E56', '#8E5A31'));
      // 3 stacked grooved wooden supers with dark entrance slot
      for (let tier = 0; tier < 3; tier++) {
        parts.push(boxPart(0.48, 0.155, 0.48, 0.018, x, by + 0.26 + tier * 0.17, z, '#FFFDF7', '#E6D9C5'));
      }
      parts.push(boxPart(0.24, 0.04, 0.06, 0.005, x, by + 0.20, z + 0.25, '#3A261A', '#22150E'));
      // Overhanging pitched roof lid
      [-0.17, 0.17].forEach(rz => {
        const lid = new THREE.BoxGeometry(0.60, 0.055, 0.38);
        lid.rotateX(rz > 0 ? 0.38 : -0.38);
        lid.translate(x, by + 0.78, z + rz);
        parts.push(bakeVertexColorGradient(lid, roofCol as string, '#B88450', true));
      });
    });
  }

  // Lifelike Planked Picnic Table with Checkered Cloth, Wicker Basket & Teapot + Mugs (`x = +11.35, z = +4.85`)!
  const py = terrainHeightAt(11.35, 4.85);
  // 5 individual tabletop planks with realistic wood gaps!
  for (let pl = -2; pl <= 2; pl++) {
    parts.push(boxPart(0.20, 0.06, 1.78, 0.014, 11.35 + pl * 0.23, py + 0.56, 4.85, pl % 2 === 0 ? fTop : '#DFAD76', fBot));
  }
  // Crossed A-frame trestle legs
  [4.25, 5.45].forEach(lz => {
    [-0.24, 0.24].forEach(dir => {
      const leg = new THREE.BoxGeometry(0.10, 0.62, 0.10);
      leg.rotateZ(dir > 0 ? 0.42 : -0.42);
      leg.translate(11.35 + dir, py + 0.28, lz);
      parts.push(bakeVertexColorGradient(leg, fBot, '#593419', true));
    });
    parts.push(boxPart(1.62, 0.08, 0.09, 0.015, 11.35, py + 0.26, lz, fBot, '#593419'));
  });
  [-0.78, 0.78].forEach(bxOff => {
    parts.push(boxPart(0.14, 0.055, 1.66, 0.012, 11.35 + bxOff - 0.08, py + 0.34, 4.85, fTop, fBot));
    parts.push(boxPart(0.14, 0.055, 1.66, 0.012, 11.35 + bxOff + 0.08, py + 0.34, 4.85, fTop, fBot));
  });
  // Draped pastel strawberry-cream picnic table runner + woven wicker basket + teapot & 2 mugs!
  parts.push(boxPart(1.22, 0.025, 0.66, 0.01, 11.35, py + 0.60, 4.85, '#FF9EB8', '#E57090'));
  parts.push(boxPart(0.36, 0.22, 0.26, 0.03, 11.32, py + 0.72, 4.62, '#DFAC68', '#9E6A32'));
  const basketHandle = new THREE.TorusGeometry(0.13, 0.018, 6, 12, Math.PI);
  basketHandle.translate(11.32, py + 0.83, 4.62);
  parts.push(bakeVertexColorGradient(basketHandle, '#C68846', '#875424', true));
  const teapot = new THREE.SphereGeometry(0.095, 10, 8);
  teapot.scale(1.0, 0.85, 1.0);
  teapot.translate(11.42, py + 0.69, 5.06);
  parts.push(bakeVertexColorGradient(teapot, '#FFFDF8', '#DCEAF4', true));
  [4.96, 5.18].forEach((mz, mi) => {
    parts.push(cylPart(0.042, 0.038, 0.075, 10, 11.18, py + 0.65, mz, mi === 0 ? '#FFE066' : '#8CE99A', '#D4B06A'));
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
 * SCENIC SUNLIT SOUTHERN RIVERFRONT PROMENADE, FISHING PIER & WOODEN ROWBOAT (`z = +11.4 .. +17.8`):
 * Transforms the wide-open bottom foreground into a living lakeside waterfront without obstructing gameplay:
 * - Curving stone-and-gravel riverside walkway following the river bend
 * - Handcrafted oak fishing jetty/pier with pilings, coiled mooring rope, tackle crate & brass pier lantern
 * - Cozy planked wooden rowboat with twin benches & 2 resting oars bobbing on the sunlit river
 * - 2 riverside wooden benches, Victorian brass lakeside lanterns & rustic timber-and-rope bank rails!
 */
function appendSouthRiverfrontPromenade(
  groundParts: THREE.BufferGeometry[],
  stoneParts: THREE.BufferGeometry[],
  woodParts: THREE.BufferGeometry[],
  glowParts: THREE.BufferGeometry[],
  theme: WorldThemeConfig
): void {
  // 1. Curving Sunlit Flagstone & Pebble Riverside Promenade hugging the north shoreline
  const walkPath: Array<[number, number, number]> = [];
  for (let i = 0; i <= 28; i++) {
    const x = -11.4 + (i / 28) * 22.8;
    const z = southRiverCenterZ(x) - 3.05;
    walkPath.push([x, terrainHeightAt(x, z) + 0.025, z]);
  }
  groundParts.push(
    sweepProfileXZ(
      [
        [-0.72, -0.04],
        [-0.66, 0.035],
        [0.66, 0.035],
        [0.72, -0.04]
      ],
      walkPath,
      '#FAF0DC',
      '#DCC59D'
    )
  );
  // Stepping stones linking South Plaza exit down to the riverside promenade
  for (let s = 0; s < 3; s++) {
    const sz = 10.85 + s * 0.42;
    const sx = (s % 2 === 0 ? -0.14 : 0.14);
    stoneParts.push(
      cylPart(0.32, 0.35, 0.06, 9, sx, terrainHeightAt(sx, sz) + 0.02, sz, '#EFE4CF', '#C9B594')
    );
  }

  // 2. Low Mossy Retaining Stone Embankment Edge along the center promenade
  for (let i = -8; i <= 8; i++) {
    const bx = i * 1.15;
    if (Math.abs(bx + 4.25) < 1.25 || Math.abs(bx - 3.2) < 0.95) continue; // Open for pier & boat landing!
    const bz = southRiverCenterZ(bx) - 2.38;
    const by = terrainHeightAt(bx, bz);
    stoneParts.push(
      boxPart(1.02, 0.24, 0.32, 0.04, bx, by + 0.06, bz, '#D6CBB8', '#9C907C')
    );
  }

  // 3. Handcrafted Weathered-Oak Fishing Pier / Timber Jetty (`x = -4.25, z = 12.6 .. 15.1`)
  const pierX = -4.25;
  const pierStartZ = southRiverCenterZ(pierX) - 2.75;
  const pierLen = 2.65;
  const pierW = 1.48;
  const pierY = 0.24;
  // 6 mossy timber support pilings sunk deep into the riverbed
  [-0.64, 0.64].forEach(ox => {
    [0.18, 1.32, 2.48].forEach(oz => {
      woodParts.push(
        cylPart(0.088, 0.102, 1.18, 8, pierX + ox, pierY - 0.34, pierStartZ + oz, '#8B6242', '#4F3320')
      );
      // Rope collar wrapped around piling heads
      if (oz > 2.0) {
        woodParts.push(
          cylPart(0.115, 0.115, 0.09, 10, pierX + ox, pierY + 0.18, pierStartZ + oz, '#D8BF92', '#A88A5A')
        );
      }
    });
  });
  // Twin longitudinal bearer beams
  [-0.56, 0.56].forEach(ox => {
    woodParts.push(
      boxPart(0.12, 0.12, pierLen + 0.08, 0.015, pierX + ox, pierY - 0.06, pierStartZ + pierLen * 0.5, '#7A5438', '#4F3420')
    );
  });
  // 10 weathered cross oak deck planks with authentic narrow gaps
  const plankCount = 10;
  for (let p = 0; p < plankCount; p++) {
    const pz = pierStartZ + 0.12 + (p / (plankCount - 1)) * (pierLen - 0.24);
    const shadeTop = p % 2 === 0 ? '#D9AD7C' : '#CFA06E';
    const shadeBot = p % 2 === 0 ? '#A47548' : '#96683C';
    woodParts.push(boxPart(pierW, 0.065, 0.21, 0.014, pierX, pierY + 0.02, pz, shadeTop, shadeBot));
  }
  // Wooden fishing tackle crate + coiled hemp rope + glowing brass dock lantern on pier end!
  woodParts.push(
    boxPart(0.36, 0.28, 0.32, 0.02, pierX - 0.42, pierY + 0.19, pierStartZ + 2.08, '#C8925C', '#8C5B32')
  );
  const ropeCoil = new THREE.TorusGeometry(0.13, 0.034, 7, 14);
  ropeCoil.rotateX(Math.PI * 0.5);
  ropeCoil.translate(pierX + 0.44, pierY + 0.085, pierStartZ + 1.88);
  woodParts.push(bakeVertexColorGradient(ropeCoil, '#E8D2A4', '#B59662', true));
  // Dock lantern post on right pier piling
  const dockLanternX = pierX + 0.64;
  const dockLanternZ = pierStartZ + 2.48;
  woodParts.push(cylPart(0.055, 0.075, 0.52, 8, dockLanternX, pierY + 0.42, dockLanternZ, '#5A4434', '#38281C'));
  woodParts.push(cylPart(0.03, 0.14, 0.12, 6, dockLanternX, pierY + 0.84, dockLanternZ, '#644834', '#3A281A'));
  const dockBulb = new THREE.CylinderGeometry(0.085, 0.072, 0.16, 6);
  dockBulb.translate(dockLanternX, pierY + 0.72, dockLanternZ);
  glowParts.push(bakeVertexColorGradient(dockBulb, '#FFF6CC', '#FFD166', false));

  // 4. Handcrafted Wooden Rowboat Floating Peacefully on the Sunlit River (`x = +3.65, z ≈ 15.1`)
  const boatX = 3.65;
  const boatZ = southRiverCenterZ(boatX) - 0.10;
  const boatY = 0.01;
  const boatYaw = 0.26;
  const boatLocal: THREE.BufferGeometry[] = [];
  // Tapered curved wooden hull (wide center, pointed bow & stern!)
  const hullOuter = new THREE.CylinderGeometry(0.56, 0.40, 0.36, 12);
  hullOuter.scale(1.68, 1.0, 0.78);
  hullOuter.translate(0, 0.14, 0);
  boatLocal.push(bakeVertexColorGradient(hullOuter, '#C98952', '#7A4A26', true));
  // Cream painted gunwale rim & inner wooden floorboards
  const gunwale = new THREE.TorusGeometry(0.56, 0.048, 8, 18);
  gunwale.rotateX(Math.PI * 0.5);
  gunwale.scale(1.66, 1.0, 0.78);
  gunwale.translate(0, 0.32, 0);
  boatLocal.push(bakeVertexColorGradient(gunwale, '#FFF5E1', '#DFC59C', true));
  boatLocal.push(boxPart(1.16, 0.05, 0.52, 0.015, 0, 0.14, 0, '#B57B48', '#7D4E28'));
  // 2 plank rowing benches (thwarts)
  [-0.26, 0.28].forEach(bx => {
    boatLocal.push(boxPart(0.24, 0.055, 0.72, 0.014, bx, 0.27, 0, '#E3B986', '#A87646'));
  });
  // 2 wooden oars resting cleanly across the boat benches!
  [-1, 1].forEach(side => {
    const shaft = new THREE.CylinderGeometry(0.018, 0.022, 1.18, 6);
    shaft.rotateZ(Math.PI * 0.5);
    shaft.rotateY(side * 0.14);
    shaft.translate(-0.08, 0.33, side * 0.22);
    boatLocal.push(bakeVertexColorGradient(shaft, '#EED0A2', '#BA8B56', true));
    const blade = new THREE.BoxGeometry(0.28, 0.024, 0.11);
    blade.rotateY(side * 0.14);
    blade.translate(-0.64, 0.33, side * 0.30);
    boatLocal.push(bakeVertexColorGradient(blade, theme.trimAccentHex, '#C96E4B', true));
  });
  boatLocal.forEach(g => {
    g.rotateY(boatYaw);
    g.translate(boatX, boatY, boatZ);
    woodParts.push(g);
  });
  // Timber mooring bollard on north bank + sagging mooring line to boat bow!
  const moorX = 2.85;
  const moorZ = southRiverCenterZ(moorX) - 2.15;
  const moorY = terrainHeightAt(moorX, moorZ);
  woodParts.push(cylPart(0.085, 0.10, 0.62, 8, moorX, moorY + 0.26, moorZ, '#8A6040', '#4E321E'));
  const bowX = boatX - Math.cos(boatYaw) * 0.85;
  const bowZ = boatZ + Math.sin(boatYaw) * 0.85;
  const lineDx = bowX - moorX;
  const lineDz = bowZ - moorZ;
  const lineLen = Math.hypot(lineDx, lineDz);
  const moorLine = new THREE.CylinderGeometry(0.016, 0.016, lineLen, 5);
  moorLine.rotateZ(Math.PI * 0.5);
  moorLine.rotateY(-Math.atan2(lineDz, lineDx));
  moorLine.translate((moorX + bowX) * 0.5, (moorY + 0.44 + boatY + 0.30) * 0.5 - 0.08, (moorZ + bowZ) * 0.5);
  woodParts.push(bakeVertexColorGradient(moorLine, '#E5CE9E', '#B59862', true));

  // 5. Two Cozy Wooden Park Benches Facing the River + 2 Victorian Brass Lakeside Lanterns!
  const benchXs = [-0.25, 6.25];
  benchXs.forEach(bx => {
    const bz = southRiverCenterZ(bx) - 3.45;
    const by = terrainHeightAt(bx, bz);
    // Cast-iron bench legs + armrests
    [-0.54, 0.54].forEach(ox => {
      woodParts.push(boxPart(0.07, 0.34, 0.44, 0.012, bx + ox, by + 0.17, bz, '#564336', '#36271E'));
      woodParts.push(boxPart(0.06, 0.44, 0.06, 0.012, bx + ox, by + 0.48, bz - 0.18, '#564336', '#36271E'));
    });
    // 2 slatted warm oak seat planks + 2 backrest planks
    woodParts.push(boxPart(1.26, 0.055, 0.18, 0.014, bx, by + 0.32, bz + 0.10, '#DDA974', '#A87342'));
    woodParts.push(boxPart(1.26, 0.055, 0.18, 0.014, bx, by + 0.32, bz - 0.09, '#D49E68', '#9D693B'));
    woodParts.push(boxPart(1.26, 0.12, 0.05, 0.014, bx, by + 0.52, bz - 0.19, '#DDA974', '#A87342'));
    woodParts.push(boxPart(1.26, 0.12, 0.05, 0.014, bx, by + 0.67, bz - 0.19, '#E4B480', '#AF7A48'));
  });
  [-1.65, 4.75].forEach(lx => {
    const lz = southRiverCenterZ(lx) - 3.35;
    appendHopstopLampPost(woodParts, glowParts, lx, terrainHeightAt(lx, lz), lz);
  });

  // 6. Rustic Timber Bank Guard-Posts Linked by Draped Rope along Left & Right River Overlooks
  const postXs = [-9.4, -7.8, -6.2, -2.2, 1.3, 7.8, 9.4];
  postXs.forEach((px, idx) => {
    const pz = southRiverCenterZ(px) - 2.48;
    const py = terrainHeightAt(px, pz);
    woodParts.push(cylPart(0.065, 0.078, 0.56, 7, px, py + 0.25, pz, '#9A724E', '#5E4128'));
    if (idx < postXs.length - 1) {
      const nx = postXs[idx + 1];
      if (nx - px < 2.2) {
        const nz = southRiverCenterZ(nx) - 2.48;
        const ny = terrainHeightAt(nx, nz);
        const segs = 4;
        for (let s = 0; s < segs; s++) {
          const t0 = s / segs;
          const t1 = (s + 1) / segs;
          const x0 = THREE.MathUtils.lerp(px, nx, t0);
          const z0 = THREE.MathUtils.lerp(pz, nz, t0);
          const y0 = THREE.MathUtils.lerp(py, ny, t0) + 0.44 - Math.sin(t0 * Math.PI) * 0.11;
          const x1 = THREE.MathUtils.lerp(px, nx, t1);
          const z1 = THREE.MathUtils.lerp(pz, nz, t1);
          const y1 = THREE.MathUtils.lerp(py, ny, t1) + 0.44 - Math.sin(t1 * Math.PI) * 0.11;
          const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
          const seg = new THREE.CylinderGeometry(0.018, 0.018, len + 0.02, 5);
          seg.translate(0, len * 0.5, 0);
          const dir = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0).normalize();
          const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          seg.applyQuaternion(q);
          seg.translate(x0, y0, z0);
          woodParts.push(bakeVertexColorGradient(seg, '#E6D0A2', '#B59660', true));
        }
      }
    }
  });
}

function appendHayBaleParts(
  parts: THREE.BufferGeometry[],
  hx: number,
  hy: number,
  hz: number,
  ry: number
): void {
  const bale = new THREE.CylinderGeometry(0.38, 0.38, 0.78, 12);
  bale.rotateZ(Math.PI * 0.5);
  bale.rotateY(ry);
  bale.translate(hx, hy + 0.34, hz);
  parts.push(bakeVertexColorGradient(bale, '#FBE07C', '#CFA034', true));
  [-0.20, 0.20].forEach(bOff => {
    const twine = new THREE.TorusGeometry(0.385, 0.018, 5, 12);
    twine.rotateY(Math.PI * 0.5 + ry);
    twine.translate(hx + Math.cos(ry) * bOff, hy + 0.34, hz - Math.sin(ry) * bOff);
    parts.push(bakeVertexColorGradient(twine, '#A8743E', '#754C22', true));
  });
}

/**
 * LUSH WEST ORCHARD FARMSTEAD (`x = -14 .. -28`) & EAST LAKESIDE PARK PAVILION (`x = +14 .. +28`):
 * Completely fills both wide-screen left & right flanks with grounded storybook buildings, gazebo,
 * curving pebble country lanes, garden plots, haystacks, fences & brass lamps (0 extra draw calls!).
 */
function appendOuterEastWestCountryside(
  groundParts: THREE.BufferGeometry[],
  stuccoParts: THREE.BufferGeometry[],
  stoneParts: THREE.BufferGeometry[],
  woodParts: THREE.BufferGeometry[],
  roofParts: THREE.BufferGeometry[],
  glowParts: THREE.BufferGeometry[],
  theme: WorldThemeConfig
): void {
  const fTop = theme.biomeFenceTopHex;
  const fBot = theme.biomeFenceBotHex;

  // --- WEST FLANK: BUNNY FARMSTEAD, ORCHARD COTTAGE & GARDEN BEDS (`x = -15 .. -26`) ---
  // Winding warm pebble country lane heading West (`x = -11.5 .. -25.5, z ≈ +1.2`)
  const westLane: Array<[number, number, number]> = [];
  for (let i = 0; i <= 14; i++) {
    const lx = -11.5 - (i / 14) * 14.0;
    const lz = 1.2 + Math.sin(i * 0.42) * 1.15;
    westLane.push([lx, terrainHeightAt(lx, lz) + 0.02, lz]);
  }
  groundParts.push(
    sweepProfileXZ([[-0.65, -0.04], [-0.58, 0.03], [0.58, 0.03], [0.65, -0.04]], westLane, '#FAF0DC', '#DEC79D')
  );

  // West Storybook Red-Roof Farm Cottage (`x = -19.8, z = -3.8`) & Honey-Roof Orchard Cottage (`x = -19.2, z = +6.4`)
  appendHopstopPastelCottage(
    stuccoParts, glowParts, -19.8, terrainHeightAt(-19.8, -3.8) - 0.02, -3.8, 0.36,
    2.55, 2.05, 1.72, '#FF8A65', '#D65A38', '#FFE066', false, roofParts
  );
  appendHopstopPastelCottage(
    stuccoParts, glowParts, -19.2, terrainHeightAt(-19.2, 6.4) - 0.02, 6.4, -0.28,
    2.35, 1.95, 1.60, '#FFE066', '#DDA424', '#FF94AE', false, roofParts
  );
  // 2 extra raised vegetable garden plots + hay bales + coopered barrels + warm honey-oak cottage yard fence accents!
  [-16.4, -23.2].forEach((gx, idx) => {
    const gz = idx === 0 ? -1.4 : 4.2;
    const gy = terrainHeightAt(gx, gz);
    woodParts.push(boxPart(2.2, 0.24, 2.6, 0.02, gx, gy + 0.12, gz, '#B8824E', '#7D522C'));
    woodParts.push(boxPart(1.94, 0.14, 2.34, 0.01, gx, gy + 0.19, gz, '#855C3B', '#613E24'));
    appendHayBaleParts(woodParts, gx - 1.55, terrainHeightAt(gx - 1.55, gz + 1.1), gz + 1.1, 0.4);
    appendCooperedBarrelParts(woodParts, gx + 1.45, terrainHeightAt(gx + 1.45, gz - 0.9), gz - 0.9, 0.9);
  });
  // Short warm honey-oak garden rail beside West farmstead cottage (no long white line cutting through trees!)
  for (let wx = -22.2; wx <= -17.4; wx += 1.6) {
    const fz = -1.6;
    const fy = terrainHeightAt(wx, fz);
    woodParts.push(boxPart(0.11, 0.62, 0.11, 0.015, wx, fy + 0.31, fz, '#C89056', '#8A582C'));
    if (wx + 1.6 <= -17.4) {
      woodParts.push(boxPart(1.65, 0.07, 0.06, 0.01, wx + 0.8, fy + 0.46, fz, '#D49E66', '#946234'));
      woodParts.push(boxPart(1.65, 0.07, 0.06, 0.01, wx + 0.8, fy + 0.24, fz, '#D49E66', '#946234'));
    }
  }
  [-16.8, -22.2].forEach(lx => {
    const lz = lx < -19 ? 2.4 : -0.4;
    appendHopstopLampPost(woodParts, glowParts, lx, terrainHeightAt(lx, lz), lz);
  });

  // --- EAST FLANK: SUNNY MEADOW COTTAGE & OCTAGONAL PARK GAZEBO PAVILION (`x = +15 .. +26`) ---
  const eastLane: Array<[number, number, number]> = [];
  for (let i = 0; i <= 14; i++) {
    const lx = 11.5 + (i / 14) * 14.0;
    const lz = 2.6 - Math.sin(i * 0.40) * 1.1;
    eastLane.push([lx, terrainHeightAt(lx, lz) + 0.02, lz]);
  }
  groundParts.push(
    sweepProfileXZ([[-0.65, -0.04], [-0.58, 0.03], [0.58, 0.03], [0.65, -0.04]], eastLane, '#FAF0DC', '#DEC79D')
  );

  // East Mint-Roof Country Cottage (`x = +20.2, z = -1.6`)
  appendHopstopPastelCottage(
    stuccoParts, glowParts, 20.2, terrainHeightAt(20.2, -1.6) - 0.02, -1.6, -0.34,
    2.45, 2.00, 1.68, '#7BE4AE', '#45B37C', '#FFE066', false, roofParts
  );

  // Sculpted Octagonal Timber Garden Gazebo Pavilion (`x = +19.4, z = +6.8`)!
  const gzX = 19.4;
  const gzZ = 6.8;
  const gzY = terrainHeightAt(gzX, gzZ);
  stoneParts.push(cylPart(1.72, 1.84, 0.24, 8, gzX, gzY + 0.12, gzZ, '#EFE4CF', '#BFA988'));
  for (let p = 0; p < 6; p++) {
    const a = (p / 6) * Math.PI * 2 + 0.25;
    const px = gzX + Math.cos(a) * 1.42;
    const pz = gzZ + Math.sin(a) * 1.42;
    woodParts.push(cylPart(0.085, 0.095, 1.72, 8, px, gzY + 1.08, pz, '#FFF6E6', '#D5BE9A'));
  }
  const gazRoof = new THREE.ConeGeometry(2.15, 1.25, 8);
  gazRoof.translate(gzX, gzY + 2.52, gzZ);
  roofParts.push(bakeVertexColorGradient(gazRoof, '#FF94AE', '#D96484', true));
  woodParts.push(cylPart(0.04, 0.09, 0.28, 8, gzX, gzY + 3.22, gzZ, '#FFE066', '#CC8E1E'));
  // Hanging warm brass chandelier inside the gazebo
  const gazLantern = new THREE.SphereGeometry(0.18, 8, 6);
  gazLantern.translate(gzX, gzY + 1.82, gzZ);
  glowParts.push(bakeVertexColorGradient(gazLantern, '#FFF8CC', '#FFD166', false));
  // Wooden table + 2 benches inside/beside the gazebo
  woodParts.push(boxPart(0.92, 0.08, 0.92, 0.015, gzX, gzY + 0.72, gzZ, '#DFA974', '#A67242'));
  woodParts.push(cylPart(0.10, 0.16, 0.48, 8, gzX, gzY + 0.46, gzZ, '#A87240', '#704824'));

  // Short warm honey-oak garden rail beside East cottage & gazebo + hay bale, barrels & brass lanterns!
  for (let ex = 17.8; ex <= 22.6; ex += 1.6) {
    const fz = 0.6;
    const fy = terrainHeightAt(ex, fz);
    woodParts.push(boxPart(0.11, 0.62, 0.11, 0.015, ex, fy + 0.31, fz, '#C89056', '#8A582C'));
    if (ex + 1.6 <= 22.6) {
      woodParts.push(boxPart(1.65, 0.07, 0.06, 0.01, ex + 0.8, fy + 0.46, fz, '#D49E66', '#946234'));
      woodParts.push(boxPart(1.65, 0.07, 0.06, 0.01, ex + 0.8, fy + 0.24, fz, '#D49E66', '#946234'));
    }
  }
  void fTop;
  void fBot;
  appendHayBaleParts(woodParts, 23.2, terrainHeightAt(23.2, 2.2), 2.2, -0.35);
  appendCooperedBarrelParts(woodParts, 17.4, terrainHeightAt(17.4, 0.4), 0.4, 0.92);
  appendCooperedBarrelParts(woodParts, 22.8, terrainHeightAt(22.8, 5.8), 5.8, 0.85);
  [16.8, 22.4].forEach(lx => {
    const lz = lx > 19 ? 3.8 : 1.2;
    appendHopstopLampPost(woodParts, glowParts, lx, terrainHeightAt(lx, lz), lz);
  });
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

  // Spring: Sculpted Fluted Terracotta Flower Urns filled with Lush Leaves & 5 3D Cupped Tulips!
  [
    [-2.05, -8.08],
    [2.05, -8.08],
    [-3.15, -14.15],
    [0.65, -14.25]
  ].forEach(([tx, tz]) => {
    const ty = terrainHeightAt(tx, tz);
    // Fluted terracotta urn body + rolled rim collar + dark garden soil
    parts.push(cylPart(0.22, 0.15, 0.30, 14, tx, ty + 0.15, tz, '#E28C62', '#A85430'));
    parts.push(cylPart(0.245, 0.235, 0.055, 14, tx, ty + 0.30, tz, '#ED9C74', '#BA623C'));
    parts.push(cylPart(0.20, 0.20, 0.03, 12, tx, ty + 0.31, tz, '#5E3D26', '#3D2516'));
    // 5 arching emerald tulip leaves + 5 cupped 3D pastel pink & cream tulip blooms!
    const tulipCols: Array<[string, string]> = [
      ['#FF9EB8', '#E04D78'],
      ['#FFF6CC', '#F2C14E'],
      ['#FFB8CC', '#E85A84'],
      ['#FFE066', '#E59B20'],
      ['#FF8FA9', '#D6426C']
    ];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + tx * 0.7;
      const rad = k === 0 ? 0.02 : 0.11;
      const fx = tx + Math.cos(a) * rad;
      const fz = tz + Math.sin(a) * rad;
      const fh = 0.22 + (k % 2) * 0.07;
      // Arched green leaf
      const leaf = new THREE.ConeGeometry(0.042, 0.26, 4);
      leaf.rotateZ(0.36);
      leaf.rotateY(a);
      leaf.translate(tx + Math.cos(a) * 0.14, ty + 0.38, tz - Math.sin(a) * 0.14);
      parts.push(bakeVertexColorGradient(leaf, '#7FE06C', '#3B8A3C', true));
      // Stem + cupped tulip bud
      parts.push(cylPart(0.011, 0.014, fh, 5, fx, ty + 0.32 + fh * 0.5, fz, '#68C454', '#388430'));
      const cup = new THREE.SphereGeometry(0.062, 7, 5);
      cup.scale(0.86, 1.32, 0.86);
      cup.translate(fx, ty + 0.34 + fh, fz);
      parts.push(bakeVertexColorGradient(cup, tulipCols[k][0], tulipCols[k][1], true));
    }
  });
}

/**
 * Evolves the 3D World Architecture at Higher Levels so advancing levels brings exciting new landmarks:
 * - Lv 3+: Colorful Festival Bunting Pennant Flags strung cleanly on catenary rope cords!
 * - Lv 5+: Twin Pastel-Stone Storybook Castle Turrets with battlements & arched windows!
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

  // 1. Lv 3+: Festive Bunting Pennant Flags hung on real sagging rope cords between timber posts!
  if (levelNumber >= 3) {
    const spans: Array<[number, number, number, number, number]> = [
      [-5.6, -8.18, -1.25, -8.18, 1.55],
      [1.25, -8.18, 5.6, -8.18, 1.55],
      [-5.6, -11.65, -2.5, -11.65, 1.52],
      [-0.95, -11.65, 5.6, -11.65, 1.52]
    ];
    spans.forEach(([x0, z0, x1, z1, topY]) => {
      // Wooden end posts anchoring the bunting cord cleanly!
      [[x0, z0], [x1, z1]].forEach(([px, pz]) => {
        if (Math.abs(px) > 1.3) {
          parts.push(cylPart(0.042, 0.052, topY, 6, px, topY * 0.5, pz, '#9A6438', '#5E391D'));
        }
      });
      // Continuous sagging catenary cord linking posts (10 connected line segments!)
      const segs = 10;
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const sx0 = x0 + (x1 - x0) * t0;
        const sy0 = topY - Math.sin(t0 * Math.PI) * 0.24;
        const sx1 = x0 + (x1 - x0) * t1;
        const sy1 = topY - Math.sin(t1 * Math.PI) * 0.24;
        const segLen = Math.hypot(sx1 - sx0, sy1 - sy0);
        const cord = new THREE.CylinderGeometry(0.012, 0.012, segLen + 0.015, 5);
        cord.rotateZ(Math.atan2(sy1 - sy0, sx1 - sx0) - Math.PI * 0.5);
        cord.translate((sx0 + sx1) * 0.5, (sy0 + sy1) * 0.5, z0);
        parts.push(bakeVertexColorGradient(cord, '#6E4A30', '#4A2F1C', true));
      }
      // Crisp flat triangular fabric bunting pennants hanging straight from the cord!
      const count = 7;
      for (let i = 1; i <= count; i++) {
        const t = i / (count + 1);
        const fx = x0 + (x1 - x0) * t;
        const fz = z0 + (z1 - z0) * t;
        const sag = Math.sin(t * Math.PI) * 0.24;
        const flag = new THREE.ConeGeometry(0.11, 0.22, 3);
        flag.scale(1.0, 1.0, 0.18);
        flag.rotateX(Math.PI);
        flag.translate(fx, topY - sag - 0.11, fz);
        parts.push(bakeVertexColorGradient(flag, flagCols[i % flagCols.length], '#FFFDF8', true));
      }
    });
  }

  // 2. Lv 5+: Twin Pastel-Stone Storybook Castle Turrets with Battlements & Glowing Arched Windows!
  if (levelNumber >= 5) {
    [
      [-11.8, -22.2, '#6BA8E5'],
      [11.8, -22.0, accentHex]
    ].forEach(([cx, cz, roofHex]) => {
      const x = cx as number;
      const z = cz as number;
      const cy = terrainHeightAt(x, z);
      parts.push(cylPart(1.25, 1.50, 3.85, 18, x, cy + 1.85, z, '#FAF2E6', '#CBBBA6'));
      parts.push(cylPart(1.44, 1.32, 0.42, 18, x, cy + 3.88, z, '#EFE5D4', '#B8A68E'));
      // 8 sculpted stone battlement merlons crowning the turret gallery!
      for (let m = 0; m < 8; m++) {
        const a = (m / 8) * Math.PI * 2;
        parts.push(
          boxPart(0.32, 0.28, 0.22, 0.02, x + Math.cos(a) * 1.36, cy + 4.22, z + Math.sin(a) * 1.36, '#FFF9ED', '#CBBBA6', -a + Math.PI * 0.5)
        );
      }
      // Glowing arched tower window on the front face
      parts.push(boxPart(0.42, 0.72, 0.16, 0.02, x, cy + 2.65, z + 1.28, '#9A6438', '#6B4220'));
      const winGlow = new THREE.BoxGeometry(0.28, 0.56, 0.18);
      winGlow.translate(x, cy + 2.65, z + 1.30);
      glowParts.push(bakeVertexColorGradient(winGlow, '#FFF8CC', '#FFD166', false));
      const spire = new THREE.ConeGeometry(1.56, 2.45, 18);
      spire.translate(x, cy + 5.28, z);
      parts.push(bakeVertexColorGradient(spire, roofHex as string, undefined, true));
      const finial = new THREE.SphereGeometry(0.20, 10, 8);
      finial.translate(x, cy + 6.56, z);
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
      const b1 = new THREE.BoxGeometry(0.46, 0.04, 0.12);
      const b2 = new THREE.BoxGeometry(0.12, 0.04, 0.46);
      const pm = new THREE.Mesh(mergeGeometries([b1, b2], false), plusMat);
      pm.position.set(pose.x, 0.058, pose.z);
      pm.rotation.y = yaw;
      envGroup.add(pm);
      plusBayMarkers.push(pm);
    }
  }
}

/**
 * Builds a single 7-blade curved, tapered 3D grass tuft geometry with upward-blended Ghibli normals
 * so blades seamlessly catch sunlight & shadows without harsh dark polygon flips!
 */
function buildCurvedGrassTuftGeometry(
  rootHex: string,
  midHex: string,
  tipHex: string
): THREE.BufferGeometry {
  const rootCol = new THREE.Color(rootHex);
  const midCol = new THREE.Color(midHex);
  const tipCol = new THREE.Color(tipHex);
  const tmpCol = new THREE.Color();

  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // 6 radiating layered blades (2 height segments -> 60% fewer tris while keeping silky arching meadow silhouette!)
  const bladeSpecs: Array<[number, number, number, number, number, number, number]> = [
    // [azimRad, offsetR, widthBase, height, droopOut, tiltTwist, heightSegs]
    [0.12, 0.015, 0.044, 0.34, 0.16, 0.12, 2],
    [1.24, 0.048, 0.040, 0.29, 0.19, -0.10, 2],
    [2.42, 0.056, 0.042, 0.32, 0.17, 0.09, 2],
    [3.68, 0.044, 0.040, 0.30, 0.18, -0.11, 2],
    [4.96, 0.025, 0.044, 0.36, 0.14, 0.06, 2],
    [1.86, 0.068, 0.036, 0.19, 0.14, 0.10, 2]
  ];

  let vOffset = 0;
  for (let b = 0; b < bladeSpecs.length; b++) {
    const [azim, offR, wBase, hBlade, droop, twist, segs] = bladeSpecs[b];
    const dirX = Math.cos(azim);
    const dirZ = Math.sin(azim);
    const sideX = -dirZ;
    const sideZ = dirX;
    const ox = dirX * offR;
    const oz = dirZ * offR;

    // Subtle per-blade color warmth so individual blades separate crisply up close!
    const warmth = b % 2 === 0 ? 1.04 : 0.94;

    for (let s = 0; s <= segs; s++) {
      const t = s / segs; // 0 = root, 1 = sharp tip
      const curveOut = t * t * droop;
      const y = hBlade * (t - 0.14 * t * t * t);
      const cx = ox + dirX * curveOut + sideX * (t * t * twist * 0.18);
      const cz = oz + dirZ * curveOut + sideZ * (t * t * twist * 0.18);

      // Smooth root -> mid -> sunlit tip color gradient
      if (t < 0.5) {
        tmpCol.copy(rootCol).lerp(midCol, t * 2.0);
      } else {
        tmpCol.copy(midCol).lerp(tipCol, (t - 0.5) * 2.0);
      }
      const cr = Math.min(1, tmpCol.r * warmth);
      const cg = Math.min(1, tmpCol.g * warmth);
      const cb = Math.min(1, tmpCol.b * warmth);

      // Upward-blended painterly normal (eliminates dark vertical grass artifacts!)
      const nx = dirX * (0.28 + t * 0.22);
      const ny = 0.94;
      const nz = dirZ * (0.28 + t * 0.22);
      const nLen = Math.hypot(nx, ny, nz) || 1;

      if (s === segs) {
        // Pointed blade tip (1 vertex)
        positions.push(cx, y, cz);
        normals.push(nx / nLen, ny / nLen, nz / nLen);
        colors.push(cr, cg, cb);
        uvs.push(0.5, 1.0);
      } else {
        const halfW = wBase * 0.5 * (1.0 - t * 0.78);
        // Left edge
        positions.push(cx - sideX * halfW, y, cz - sideZ * halfW);
        normals.push(nx / nLen, ny / nLen, nz / nLen);
        colors.push(cr, cg, cb);
        uvs.push(0.0, t);
        // Right edge
        positions.push(cx + sideX * halfW, y, cz + sideZ * halfW);
        normals.push(nx / nLen, ny / nLen, nz / nLen);
        colors.push(cr, cg, cb);
        uvs.push(1.0, t);
      }
    }

    for (let s = 0; s < segs; s++) {
      if (s < segs - 1) {
        const i0 = vOffset + s * 2;
        const i1 = i0 + 1;
        const i2 = i0 + 2;
        const i3 = i0 + 3;
        indices.push(i0, i1, i2, i1, i3, i2);
      } else {
        const i0 = vOffset + s * 2;
        const i1 = i0 + 1;
        const iTip = i0 + 2;
        indices.push(i0, i1, iTip);
      }
    }
    vOffset += segs * 2 + 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Spatial exclusion test ensuring 3D grass tufts NEVER poke through the courtyard plaza,
 * ring roads, parking bays, brook water, bridges, village square cobbles, cottages, wells, or market stalls!
 */
function isMeadowGrassAllowedAt(x: number, z: number): boolean {
  // 1. Courtyard plaza + surrounding West/East/South ring road + bus bays + tiled sidewalk
  if (Math.abs(x) < 9.05 && z > -8.35 && z < 10.35) return false;
  // 2. Main East/West Bay Highway corridor
  if (z > BAY_ROAD_Z - 1.65 && z < BAY_ROAD_Z + 1.65 && x > -20.5 && x < 48.5) return false;
  // 3. Northern Brook & Southern Riverfront channels + sandy pebble bank margins
  const brookDist = Math.abs(z - brookCenterZ(x));
  if (brookDist < 1.38) return false;
  const southRivZ = southRiverCenterZ(x);
  if (Math.abs(z - southRivZ) < 2.72) return false;
  // Southern riverside flagstone walkway & wooden fishing pier deck
  if (Math.abs(x) < 11.4 && Math.abs(z - (southRivZ - 3.05)) < 0.85) return false;
  if (Math.abs(x + 4.25) < 1.25 && z > southRivZ - 3.1 && z < southRivZ + 0.6) return false;
  // 4. Three bridges across the brook + bridge ramp approaches
  if (Math.abs(x + 7.65) < 1.15 && brookDist < 1.95) return false;
  if (Math.abs(x + 1.75) < 1.48 && brookDist < 2.15) return false;
  if (Math.abs(x - 5.85) < 1.15 && brookDist < 1.95) return false;
  // 5. Bunny Corral interior walking tracks (keep bunnies' butterfly dirt paths clean, allow grass outside fence!)
  if (Math.abs(x) < 5.95 && z > -11.75 && z < -8.05) return false;
  // 6. Central Village Square cobblestone apron & stepping stones
  if (Math.hypot(x + 1.1, z + 15.75) < 3.18) return false;
  // 7. Grand Bunny Burrow Mound & Cottages & Watermill & Windmill
  if (Math.hypot(x + 1.95, z + 18.65) < 2.90) return false;
  if (Math.hypot(x - 2.75, z + 17.65) < 2.45) return false;
  if (Math.hypot(x + 5.65, z + 15.75) < 1.88) return false;
  if (Math.hypot(x - 7.45, z + 15.45) < 1.88) return false;
  if (Math.hypot(x + 7.25, z + 19.35) < 1.88) return false;
  if (Math.hypot(x + 10.35, z + 14.15) < 2.12) return false;
  if (Math.hypot(x - 9.85, z + 17.35) < 1.62) return false;
  // 8. Wishing Wells, Market Stalls, Farm Beds, Picnic Table, South Stone Walls & Barrels
  if (Math.hypot(x + 3.75, z + 14.95) < 0.96) return false;
  if (Math.hypot(x - 11.45, z - 0.55) < 0.96) return false;
  if (Math.abs(Math.abs(x) - 8.85) < 1.72 && Math.abs(z + 9.25) < 1.12) return false;
  if (Math.abs(x + 11.55) < 1.56 && (Math.abs(z + 1.6) < 1.84 || Math.abs(z - 3.6) < 1.84)) {
    return false;
  }
  if (Math.abs(x - 11.35) < 1.30 && Math.abs(z - 4.85) < 1.18) return false;
  if (Math.abs(Math.abs(x) - 5.2) < 2.52 && Math.abs(z - 10.75) < 0.52) return false;
  if (Math.abs(Math.abs(x) - 2.34) < 0.95 && Math.abs(z - 10.85) < 0.48) return false;
  // 9. Outer East/West Countryside Cottages, Gazebo & Lanes
  if (Math.hypot(x + 19.8, z + 3.8) < 2.45) return false;
  if (Math.hypot(x + 19.2, z - 6.4) < 2.25) return false;
  if (Math.hypot(x - 20.2, z + 1.6) < 2.35) return false;
  if (Math.hypot(x - 19.4, z - 6.8) < 2.25) return false;
  return true;
}

/**
 * Builds a crisp, GPU-optimized Double-Ring Multi-Petal Botanical Daisy / Peony Blossom
 * (10 sculpted 3D petals + calyx cup + golden pollen dome + stem leaves, ~75% fewer tris, 100% crisp!).
 */
function append3DWildflowerBlossom(
  parts: THREE.BufferGeometry[],
  ox: number,
  oy: number,
  oz: number,
  stemH: number,
  tiltX: number,
  tiltZ: number,
  petalRadius: number,
  petalTopHex: string,
  petalBotHex: string,
  centerHex: string
): void {
  const stem = new THREE.CylinderGeometry(0.010, 0.015, stemH, 3);
  stem.translate(0, stemH * 0.5, 0);
  stem.rotateX(tiltX);
  stem.rotateZ(tiltZ);
  stem.translate(ox, oy, oz);
  parts.push(bakeVertexColorGradient(stem, '#8EE864', '#4B9A3A', true));

  const headX = ox - Math.sin(tiltZ) * stemH;
  const headY = oy + Math.cos(tiltX) * Math.cos(tiltZ) * stemH;
  const headZ = oz + Math.sin(tiltX) * stemH;

  const center = new THREE.SphereGeometry(petalRadius * 0.44, 4, 2);
  center.scale(1.0, 0.72, 1.0);
  center.translate(headX, headY + 0.016, headZ);
  parts.push(bakeVertexColorGradient(center, centerHex, '#DF9826', true));

  // 5 smooth rounded oval petals (`4x2` sphere -> ~65% fewer triangles across 103 wildflower clusters!)
  for (let p = 0; p < 5; p++) {
    const ang = (p / 5) * Math.PI * 2 + ox * 3.1;
    const petal = new THREE.SphereGeometry(petalRadius * 0.64, 4, 2);
    petal.scale(1.30, 0.28, 0.84);
    petal.translate(petalRadius * 0.64, 0, 0);
    petal.rotateZ(0.24);
    petal.rotateY(ang);
    petal.rotateX(tiltX * 0.60);
    petal.rotateZ(tiltZ * 0.60);
    petal.translate(headX, headY + 0.008, headZ);
    parts.push(bakeVertexColorGradient(petal, petalTopHex, petalBotHex, true));
  }
}

/** Builds a GPU-optimized Sculpted Cupped Tulip / Lily Chalice with Arching Spear Leaves! */
function appendSculptedCuppedTulip(
  parts: THREE.BufferGeometry[],
  ox: number,
  oy: number,
  oz: number,
  stemH: number,
  tiltX: number,
  tiltZ: number,
  cupRadius: number,
  petalTopHex: string,
  petalBotHex: string
): void {
  const stem = new THREE.CylinderGeometry(0.011, 0.016, stemH, 3);
  stem.translate(0, stemH * 0.5, 0);
  stem.rotateX(tiltX);
  stem.rotateZ(tiltZ);
  stem.translate(ox, oy, oz);
  parts.push(bakeVertexColorGradient(stem, '#8CE462', '#448E34', true));

  [-1, 1].forEach(side => {
    const lf = new THREE.ConeGeometry(cupRadius * 0.52, stemH * 0.88, 3);
    lf.scale(0.55, 1.0, 1.0);
    lf.translate(0, stemH * 0.40, 0);
    lf.rotateZ(side * 0.34);
    lf.rotateY(side * 0.45);
    lf.translate(ox, oy, oz);
    parts.push(bakeVertexColorGradient(lf, '#98EE6E', '#489436', true));
  });

  const headX = ox - Math.sin(tiltZ) * stemH;
  const headY = oy + Math.cos(tiltX) * Math.cos(tiltZ) * stemH;
  const headZ = oz + Math.sin(tiltX) * stemH;

  for (let p = 0; p < 4; p++) {
    const a = (p / 4) * Math.PI * 2;
    const pet = new THREE.SphereGeometry(cupRadius * 0.60, 4, 2);
    pet.scale(0.46, 1.45, 0.88);
    pet.translate(0, cupRadius * 0.56, 0);
    pet.rotateZ(-0.32);
    pet.rotateY(a);
    pet.rotateX(tiltX * 0.5);
    pet.rotateZ(tiltZ * 0.5);
    pet.translate(headX, headY, headZ);
    parts.push(bakeVertexColorGradient(pet, petalTopHex, petalBotHex, true));
  }
}

/** Builds a GPU-optimized Tall Blooming Lavender / Lupine Floral Spire with Tiered Spiraling 3D Florets! */
function appendLavenderFlowerSpire(
  parts: THREE.BufferGeometry[],
  ox: number,
  oy: number,
  oz: number,
  stemH: number,
  tiltX: number,
  tiltZ: number,
  topHex: string,
  botHex: string
): void {
  const stem = new THREE.CylinderGeometry(0.009, 0.014, stemH, 3);
  stem.translate(0, stemH * 0.5, 0);
  stem.rotateX(tiltX);
  stem.rotateZ(tiltZ);
  stem.translate(ox, oy, oz);
  parts.push(bakeVertexColorGradient(stem, '#84D862', '#428A34', true));

  for (let f = 0; f < 4; f++) {
    const t = f / 3;
    const hAlong = stemH * (0.50 + t * 0.54);
    const a = f * 2.15;
    const rad = 0.038 * (1.0 - t * 0.42);
    const fx = ox - Math.sin(tiltZ) * hAlong + Math.cos(a) * rad * 0.9;
    const fy = oy + Math.cos(tiltX) * Math.cos(tiltZ) * hAlong;
    const fz = oz + Math.sin(tiltX) * hAlong + Math.sin(a) * rad * 0.9;
    const floret = new THREE.SphereGeometry(0.040 * (1.0 - t * 0.30), 4, 2);
    floret.scale(1.15, 1.30, 0.90);
    floret.translate(fx, fy, fz);
    parts.push(bakeVertexColorGradient(floret, topHex, botHex, true));
  }
}

/**
 * Builds an arched 2x2 botanical foliage card (8 tris!) with SpeedTree-style spherical
 * outward-and-upward blended vertex normals so crossed leaf sprays NEVER show dark intersection planes!
 */
function buildArchedBotanicalCard(
  width: number,
  height: number,
  archCurve: number,
  ox: number,
  oy: number,
  oz: number,
  rx: number,
  ry: number,
  rz: number,
  crownCenterY: number,
  topHex: string,
  botHex: string
): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(width, height, 2, 2);
  // Shift pivot to bottom-center of the branch/clump card (`y ∈ [0, height]`)
  g.translate(0, height * 0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i);
    const vy = p.getY(i);
    const uX = vx / Math.max(0.001, width * 0.5);
    const vY = vy / Math.max(0.001, height);
    // Natural cupped leaf-spray bow + graceful tip droop!
    const zCurve = -(uX * uX) * (width * 0.14) - (vY * vY) * archCurve;
    p.setZ(i, zCurve);
  }
  if (rx !== 0) g.rotateX(rx);
  if (rz !== 0) g.rotateZ(rz);
  if (ry !== 0) g.rotateY(ry);
  g.translate(ox, oy, oz);

  const nonIdx = g.toNonIndexed();
  const np = nonIdx.attributes.position;
  const normals = new Float32Array(np.count * 3);
  const colors = new Float32Array(np.count * 3);
  const cTop = new THREE.Color(topHex);
  const cBot = new THREE.Color(botHex);
  const cTmp = new THREE.Color();

  nonIdx.computeBoundingBox();
  const minY = nonIdx.boundingBox!.min.y;
  const spanY = Math.max(0.01, nonIdx.boundingBox!.max.y - minY);

  for (let i = 0; i < np.count; i++) {
    const x = np.getX(i);
    const y = np.getY(i);
    const z = np.getZ(i);
    // Outward-and-upward radial crown normal (SpeedTree / Last of Us foliage lighting secret!)
    let nx = x * 0.65;
    let ny = (y - crownCenterY) * 0.65 + 0.72;
    let nz = z * 0.65;
    const len = Math.hypot(nx, ny, nz) || 1;
    normals[i * 3] = nx / len;
    normals[i * 3 + 1] = ny / len;
    normals[i * 3 + 2] = nz / len;

    const t = Math.max(0, Math.min(1, (y - minY) / spanY));
    cTmp.copy(cBot).lerp(cTop, t);
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  nonIdx.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  nonIdx.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return nonIdx;
}

/**
 * Creates a fast wind-swaying alpha-cutout botanical card material tagged cleanly so
 * `applyDioramaRtxPbrUpgrade()` upgrades it to backlit subsurface PBR + tangent normal maps in `Siêu nét`!
 */
function createBotanicalCardMaterial(
  cardTex: { map: THREE.CanvasTexture; normalMap: THREE.DataTexture } | null,
  windUniforms: { uTime: { value: number } },
  season: SeasonConfig,
  isGroundClump: boolean,
  cacheTag: string
): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    map: cardTex?.map ?? null,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    vertexColors: true,
    gradientMap: getCatSnackToonGradientMap()
  });
  mat.userData.windUniforms = windUniforms;
  mat.userData.windStrength = season.windStrength;
  mat.userData.botanicalCard = true;
  mat.userData.cardNormalMap = cardTex?.normalMap ?? null;
  mat.userData.isGroundClump = isGroundClump;
  mat.userData.disposeOnRebuild = true;
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWindStrength = { value: season.windStrength };
    shader.uniforms.uWindSpeed = { value: season.windSpeed };
    shader.uniforms.uWindLeanX = { value: season.windLeanX };
    shader.vertexShader =
      'uniform float uTime;\nuniform float uWindStrength;\nuniform float uWindSpeed;\nuniform float uWindLeanX;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        isGroundClump
          ? `#include <begin_vertex>
             #ifdef USE_INSTANCING
               float cPhase = instanceMatrix[3].x * 0.48 + instanceMatrix[3].z * 0.38;
             #else
               float cPhase = position.x * 0.48 + position.z * 0.38;
             #endif
             float bend = clamp(position.y / 0.48, 0.0, 1.35);
             float bSq = bend * bend;
             float gust = 0.68 + 0.42 * sin(uTime * 1.1 + cPhase * 0.4);
             transformed.x += (uWindLeanX * 0.45 * gust + sin(uTime * (uWindSpeed * 1.25) + cPhase * 1.9) * 0.072 * uWindStrength * gust) * bSq;
             transformed.z += cos(uTime * (uWindSpeed * 0.95) + cPhase * 1.5) * 0.036 * uWindStrength * bSq;`
          : `#include <begin_vertex>
             #ifdef USE_INSTANCING
               float wPhase = instanceMatrix[3].x * 0.55 + instanceMatrix[3].z * 0.42;
             #else
               float wPhase = position.x * 0.5 + position.z * 0.4;
             #endif
             float swayH = max(position.y - 0.30, 0.0);
             float flutter = sin(uTime * (uWindSpeed * 2.1) + wPhase * 2.4 + position.x * 4.5 + position.z * 4.5) * 0.022;
             float gust = 0.72 + 0.36 * sin(uTime * 0.85 + wPhase * 0.14);
             transformed.x += (uWindLeanX * gust + sin(uTime * uWindSpeed + wPhase) * 0.042 * uWindStrength * gust) * swayH + flutter;
             transformed.z += cos(uTime * (uWindSpeed * 0.72) + wPhase * 1.3) * 0.020 * uWindStrength * swayH + flutter * 0.6;`
      );
  };
  mat.customProgramCacheKey = () => `${cacheTag}-${season.id}`;
  return mat;
}

/**
 * Populates 8 GPU-Instanced AAA Botanical & PBR Nature Layers across all 4 directions & 3 depth horizons
 * (~10x higher real-life botanical detail at ~65% FEWER triangles than sphere/cone trees!):
 * 1. Branching Hardwood & Sakura Trees with Alpha-Cutout Serrated Leaf-Spray Cards (`38` instances)
 * 2. Alpine Spruce Conifers with 5-Tier Feathered Pine-Needle Bough Cards (`56` instances)
 * 3. Wet Mossy Granite River Boulders (`26` instances, real granite PBR!)
 * 4. Wind-Swaying Cattail Reeds, Sedge Blades & Notched Multi-Petal Pink Lotus Lilypads (`24` instances)
 * 5. West Garden Crops (`48` instances)
 * 6. True 3D Multi-Petal Wildflower & Clover Clusters (`86` instances)
 * 7. Flowering Botanical Garden Shrubs (`40` instances — ZERO round balls!)
 * 8. Overgrown Last-of-Us Meadow Tall Grass, Oat-Stalks & Dandelion Clumps (`2,400`) + 3D Curved Grass (`2,200`)!
 */
function populateInstancedWorldNature(
  envGroup: THREE.Group,
  theme: WorldThemeConfig,
  season: SeasonConfig,
  clouds: THREE.Object3D[],
  windUniforms: { uTime: { value: number } },
  highContrastFocus = false
): {
  grassInst: THREE.InstancedMesh | null;
  maxGrassCount: number;
  meadowClumpInst: THREE.InstancedMesh | null;
  maxMeadowClumpCount: number;
  flowerInst: THREE.InstancedMesh | null;
} {
  const isCustomBiome = theme.ornamentKind !== 'meadow';
  const dummy = new THREE.Object3D();
  const vcolMat = getCozyVertexColorMaterial(0.80);

  // Shared Weather-Interactive Material for 3D reeds & 3D multi-petal wildflower blooms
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
         float swayH = max(position.y - 0.12, 0.0);
         float gust = 0.72 + 0.36 * sin(uTime * 0.85 + wPhase * 0.14);
         transformed.x += (uWindLeanX * gust + sin(uTime * uWindSpeed + wPhase) * 0.042 * uWindStrength * gust) * swayH;
         transformed.z += cos(uTime * (uWindSpeed * 0.72) + wPhase * 1.3) * 0.018 * uWindStrength * swayH;
         transformed.y += uSnowDroop * min(swayH, 1.35);`
      );
  };
  foliageMat.customProgramCacheKey = () => `catsnack-foliage-toon-v3-${season.id}`;

  const oakCardMat = createBotanicalCardMaterial(
    getBotanicalOakLeafCardTextures(),
    windUniforms,
    season,
    false,
    'botanical-oak-card-v1'
  );
  const spruceCardMat = createBotanicalCardMaterial(
    getBotanicalSpruceBoughCardTextures(),
    windUniforms,
    season,
    false,
    'botanical-spruce-card-v1'
  );
  const bushCardMat = createBotanicalCardMaterial(
    getBotanicalBushCardTextures(),
    windUniforms,
    season,
    true,
    'botanical-bush-card-v1'
  );
  const meadowClumpMat = createBotanicalCardMaterial(
    getBotanicalMeadowClumpCardTextures(),
    windUniforms,
    season,
    true,
    'botanical-meadow-clump-v1'
  );

  // --- 1. AAA BOTANICAL BROADLEAF OAK & SAKURA TREES (Fissured Bark + Solid Lush Leafy Core + 28 Leaf-Spray Cards -> ZERO HOLES TOP-DOWN!) ---
  const roundTreeSpots: Array<[number, number, number]> = [
    [-12.8, -15.8, 1.28], [-9.2, -17.4, 1.18], [-4.3, -17.6, 1.08], [0.4, -18.8, 1.15],
    [5.2, -17.9, 1.20], [10.2, -15.2, 1.10], [12.8, -16.2, 1.30],
    [-10.9, -11.2, 0.98], [10.9, -11.2, 1.00], [-3.8, -11.8, 0.80], [3.6, -11.8, 0.82],
    [-11.2, -8.5, 1.08], [11.2, -8.5, 1.08],
    [-13.9, -4.6, 1.20], [-14.2, 0.8, 1.24], [-13.8, 6.2, 1.18],
    [13.8, -4.4, 1.18], [14.1, 1.2, 1.26], [13.7, 6.6, 1.16],
    [-10.3, -5.0, 0.96], [10.3, -5.0, 0.96], [-10.2, 8.8, 1.10], [10.2, 8.8, 1.10],
    // Scenic Framing Riverbank Trees (keeping center pier, rowboat & sunlit river wide open!) + Far South Shore!
    [-12.4, 11.8, 1.22], [-9.8, 11.4, 1.06], [9.8, 11.4, 1.06], [12.4, 11.8, 1.22],
    [-11.4, 19.2, 1.26], [-6.2, 19.6, 1.14], [0.2, 19.8, 1.18], [6.4, 19.4, 1.16], [11.6, 19.0, 1.24],
    [-15.8, -10.6, 1.34], [15.8, -10.6, 1.34], [-16.2, 4.2, 1.32], [16.2, 4.2, 1.32],
    // Extended Lush West Orchard & East Parkland Oak/Sakura Groves (`|x| = 17 .. 28`, ZERO empty sides!)
    [-18.6, -10.2, 1.24], [-22.4, -7.8, 1.32], [-24.8, -1.8, 1.36], [-23.4, 3.4, 1.26],
    [-24.2, 9.2, 1.34], [-17.4, 10.6, 1.18], [-21.8, 13.8, 1.28], [-17.8, 19.4, 1.30],
    [18.6, -9.8, 1.26], [22.8, -11.2, 1.32], [24.6, 0.6, 1.36], [23.2, 4.8, 1.24],
    [24.4, 10.4, 1.32], [17.4, 10.8, 1.18], [21.6, 13.6, 1.28], [18.2, 19.2, 1.30],
    [-4.8, -20.8, 1.30], [4.8, -20.8, 1.30], [11.4, -20.2, 1.34], [-11.6, -20.2, 1.34],
    [0.0, -21.4, 1.38]
  ];

  // Sculpted gnarled hardwood trunk + 3 surface roots + 4 spreading primary limbs (-55% tris across 57 trees!)
  const trunkParts: THREE.BufferGeometry[] = [];
  const mainTrunk = new THREE.CylinderGeometry(0.12, 0.27, 1.22, 8, 2);
  const tp = mainTrunk.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const vx = tp.getX(i);
    const vy = tp.getY(i);
    const vz = tp.getZ(i);
    const hT = (vy + 0.61) / 1.22;
    const flare = hT < 0.34 ? 1.0 + Math.pow((0.34 - hT) / 0.34, 1.65) * 0.50 : 1.0;
    const barkFlute = 1.0 + 0.09 * Math.sin(Math.atan2(vz, vx) * 5.0 + vy * 2.8);
    const leanX = Math.sin(hT * Math.PI * 0.85) * 0.06;
    tp.setXYZ(i, vx * flare * barkFlute + leanX, vy + 0.58, vz * flare * barkFlute);
  }
  mainTrunk.computeVertexNormals();
  trunkParts.push(bakeVertexColorGradient(mainTrunk, '#987254', '#5A3E2A', true));
  for (let r = 0; r < 3; r++) {
    const ang = (r / 3) * Math.PI * 2 + 0.35;
    const root = new THREE.CylinderGeometry(0.048, 0.115, 0.42, 5);
    root.rotateZ(0.84);
    root.rotateY(ang);
    root.translate(Math.cos(ang) * 0.25, 0.09, -Math.sin(ang) * 0.25);
    trunkParts.push(bakeVertexColorGradient(root, '#825F44', '#4B3220', true));
  }
  [
    [0.24, 1.02, 0.12, 0.42, -0.66, 0.78, 0.092],
    [-0.25, 0.98, -0.09, -0.36, 0.68, 0.76, 0.090],
    [0.04, 1.04, -0.22, -0.66, 0.16, 0.72, 0.084],
    [-0.08, 1.06, 0.21, 0.62, -0.20, 0.70, 0.080]
  ].forEach(([bx, by, bz, rx, rz, len, rad]) => {
    const branch = new THREE.CylinderGeometry(rad * 0.48, rad, len, 5);
    branch.rotateX(rx);
    branch.rotateZ(rz);
    branch.translate(bx, by, bz);
    trunkParts.push(bakeVertexColorGradient(branch, '#8C684C', '#543A26', true));
  });
  const trunkGeo = mergeGeometries(trunkParts, false);

  // Sculpted 5-Lobe Organic Leafy Inner Crown Core (`pbrSurface = 'canopy_core'`) so top-down views NEVER have holes!
  const makeOrganicCrownLobe = (r: number, ox: number, oy: number, oz: number, sx: number, sy: number, sz: number, seed: number): THREE.BufferGeometry => {
    const g = new THREE.IcosahedronGeometry(r, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const lump = 1.0 + 0.14 * Math.sin(vx * 7.0 + seed) * Math.cos(vz * 6.5 - seed);
      p.setXYZ(i, vx * sx * lump + ox, vy * sy * lump + oy, vz * sz * lump + oz);
    }
    g.computeVertexNormals();
    return bakeVertexColorGradient(g, '#F2FFE0', '#96CE72', true);
  };
  const oakCoreGeo = mergeGeometries(
    [
      makeOrganicCrownLobe(0.66, 0.0, 1.56, 0.0, 1.18, 0.76, 1.16, 1.1),
      makeOrganicCrownLobe(0.48, 0.38, 1.42, 0.24, 1.10, 0.76, 1.08, 2.7),
      makeOrganicCrownLobe(0.48, -0.38, 1.42, -0.22, 1.10, 0.76, 1.08, 4.3)
    ],
    false
  );

  // 28 dense billowing curved Botanical Leaf-Spray Cards wrapping the inner core + crowning the top dome!
  const canopyTopHex = '#FFFFFF';
  const canopyMidHex = season.id === 'winter' ? '#E4F3FC' : '#F2FCE4';
  const canopyBotHex = season.id === 'winter' ? '#B8D8EE' : '#B8D8A0';
  const canopyCards: THREE.BufferGeometry[] = [];
  // Tier 1: Wide spreading lower & mid bough leaf-sprays (`9` radiating curved cards)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.18;
    const rad = 0.48 + (i % 2) * 0.18;
    const yBase = 1.02 + (i % 3) * 0.12;
    canopyCards.push(
      buildArchedBotanicalCard(
        1.18,
        1.14,
        0.22,
        Math.cos(a) * rad,
        yBase,
        Math.sin(a) * rad,
        0.62 + (i % 2) * 0.20,
        -a + Math.PI * 0.5,
        (i % 2 === 0 ? 1 : -1) * 0.14,
        1.55,
        canopyMidHex,
        canopyBotHex
      )
    );
  }
  // Tier 2: Lush mid-upper crown sprays (`9` angled intersecting cards giving rich 360° silhouette!)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.52;
    const rad = 0.34 + (i % 2) * 0.16;
    const yBase = 1.38 + (i % 2) * 0.14;
    canopyCards.push(
      buildArchedBotanicalCard(
        1.14,
        1.08,
        0.22,
        Math.cos(a) * rad,
        yBase,
        Math.sin(a) * rad,
        0.52 + (i % 3) * 0.16,
        -a + Math.PI * 0.5,
        (i % 2 === 0 ? -1 : 1) * 0.18,
        1.55,
        canopyTopHex,
        canopyMidHex
      )
    );
  }
  // Tier 3: 10 wide horizontal crowning leaf fronds arching INWARD across the exact zenith (ZERO holes, ZERO bald core!)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.20;
    const isOuterCap = i < 6;
    canopyCards.push(
      buildArchedBotanicalCard(
        isOuterCap ? 1.24 : 1.22,
        isOuterCap ? 1.18 : 1.16,
        0.22,
        Math.cos(a) * (isOuterCap ? 0.52 : 0.40),
        isOuterCap ? 1.96 : 2.12,
        Math.sin(a) * (isOuterCap ? 0.52 : 0.40),
        isOuterCap ? -1.36 : -1.48,
        -a + Math.PI * 0.5,
        0.06,
        1.65,
        canopyTopHex,
        canopyMidHex
      )
    );
  }
  const canopyGeo = mergeGeometries(canopyCards, false);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, getCozyWoodCartMaterial(), roundTreeSpots.length);
  trunkInst.userData.pbrSurface = 'bark';
  const oakCoreInst = new THREE.InstancedMesh(oakCoreGeo, foliageMat, roundTreeSpots.length);
  oakCoreInst.userData.pbrSurface = 'canopy_core';
  const canopyInst = new THREE.InstancedMesh(canopyGeo, oakCardMat, roundTreeSpots.length);
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;
  oakCoreInst.castShadow = true;
  oakCoreInst.receiveShadow = true;
  canopyInst.castShadow = false; // Crisp organic shadow already cast by trunk + multi-lobe oakCoreInst -> +25% shadow perf!
  canopyInst.receiveShadow = true;

  const seasonTints = season.roundTreeTints.map(h => new THREE.Color(h));
  const biomeTints = theme.biomeFoliageTints.map(h => new THREE.Color(h));
  const richOakTintA = new THREE.Color('#9BF072');
  const richOakTintB = new THREE.Color('#7CD85E');
  const sakuraSoftTint = new THREE.Color('#FFD0E2');

  roundTreeSpots.forEach(([tx, tz, sc], i) => {
    const ty = terrainHeightAt(tx, tz);
    dummy.position.set(tx, ty - 0.05, tz);
    dummy.rotation.set(0, i * 1.17, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    oakCoreInst.setMatrixAt(i, dummy.matrix);
    canopyInst.setMatrixAt(i, dummy.matrix);

    let tint: THREE.Color;
    if (isCustomBiome) {
      tint = biomeTints[i % biomeTints.length].clone();
      if (season.id === 'winter') tint.lerp(new THREE.Color('#FFFFFF'), 0.42);
    } else if (season.id === 'spring') {
      tint = i % 4 === 1 ? sakuraSoftTint : i % 2 === 0 ? richOakTintA : richOakTintB;
    } else if (season.id === 'summer') {
      tint = i % 2 === 0 ? richOakTintB : richOakTintA;
    } else {
      tint = seasonTints[i % seasonTints.length];
    }
    oakCoreInst.setColorAt(i, tint);
    canopyInst.setColorAt(i, tint);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  oakCoreInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  if (oakCoreInst.instanceColor) oakCoreInst.instanceColor.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  envGroup.add(trunkInst, oakCoreInst, canopyInst);

  // --- 2. AAA ALPINE SPRUCE / PINE CONIFERS (Fissured Bark Trunk + 5-Tier Feathered Pine-Needle Bough Cards!) ---
  const pineSpots: Array<[number, number, number]> = [
    [-22, -25, 1.55], [-18.5, -24.2, 1.45], [-15.2, -23.4, 1.38], [-12.4, -24.6, 1.50],
    [-9.2, -23.2, 1.35], [-6.4, -24.8, 1.48], [-3.2, -23.6, 1.42], [0.2, -25.2, 1.55],
    [3.4, -23.8, 1.40], [6.6, -24.9, 1.52], [9.8, -23.5, 1.38], [13.2, -24.4, 1.46],
    [16.5, -23.8, 1.42], [19.8, -25.0, 1.56], [23.0, -24.5, 1.50],
    [-20, -28.5, 1.75], [-14.5, -28.2, 1.68], [-8.5, -28.8, 1.80], [-2.5, -28.4, 1.72],
    [3.5, -28.6, 1.76], [9.5, -28.2, 1.68], [15.5, -28.8, 1.78], [21.0, -28.4, 1.72],
    [-16.4, -18.5, 1.38], [-16.8, -14.2, 1.32], [-16.2, -7.8, 1.28], [-23.8, -0.8, 1.34],
    [-16.2, 5.2, 1.30], [-15.8, 11.4, 1.35], [-13.2, 13.0, 1.24],
    [16.4, -18.5, 1.38], [16.8, -14.2, 1.32], [16.6, -10.5, 1.28], [16.4, -1.5, 1.34],
    [16.2, 5.2, 1.30], [15.8, 11.4, 1.35], [14.2, 18.8, 1.28], [-14.2, 18.8, 1.28],
    [-8.8, 20.6, 1.24], [8.8, 20.6, 1.24], [-3.2, 21.0, 1.18], [3.2, 21.0, 1.18],
    // Extended West & East Evergreen Woodland Flanks (`|x| = 19 .. 29`)
    [-20.8, -16.4, 1.44], [-25.6, -12.6, 1.50], [-27.4, -5.8, 1.48], [-27.8, 1.4, 1.52],
    [-26.8, 7.6, 1.46], [-25.2, 12.8, 1.42], [-22.4, 19.8, 1.48], [-27.6, 19.2, 1.54],
    [20.8, -16.2, 1.44], [25.6, -12.4, 1.50], [27.4, -4.6, 1.48], [27.8, 2.2, 1.52],
    [26.8, 8.2, 1.46], [25.2, 12.8, 1.42], [22.4, 19.6, 1.48], [27.6, 19.0, 1.54]
  ];

  // Tall tapering redwood/spruce bark trunk visible authentically between the drooping needle whorls!
  const pineTrunkParts: THREE.BufferGeometry[] = [];
  const pTrunk = new THREE.CylinderGeometry(0.05, 0.24, 2.85, 7, 2);
  pTrunk.translate(0, 1.40, 0);
  pineTrunkParts.push(bakeVertexColorGradient(pTrunk, '#8A5D3B', '#4B2E1A', true));
  for (let r = 0; r < 3; r++) {
    const a = (r / 3) * Math.PI * 2;
    const rt = new THREE.CylinderGeometry(0.045, 0.10, 0.34, 5);
    rt.rotateZ(0.78);
    rt.rotateY(a);
    rt.translate(Math.cos(a) * 0.20, 0.08, -Math.sin(a) * 0.20);
    pineTrunkParts.push(bakeVertexColorGradient(rt, '#7A5032', '#442815', true));
  }
  const pineTrunkGeo = mergeGeometries(pineTrunkParts, false);

  const pineTopTint =
    isCustomBiome
      ? theme.biomePineTopHex
      : season.id === 'winter'
        ? '#F4FAFF'
        : season.id === 'autumn'
          ? '#EEA842'
          : '#B8F296';
  const pineBotTint =
    isCustomBiome
      ? theme.biomePineBotHex
      : season.id === 'winter'
        ? '#7AA8C0'
        : season.id === 'autumn'
          ? '#965824'
          : '#5C9858';

  // 5 Whorls of Drooping Feathered Spruce Needle-Bough Cards (`34` curved pine bough sprays -> ZERO cones!)
  const pineBoughs: THREE.BufferGeometry[] = [];
  const whorls: Array<[number, number, number, number, number]> = [
    // [yHeight, cardW, cardLen, droopTilt, count]
    [0.86, 1.05, 1.34, 1.24, 8],
    [1.38, 0.92, 1.16, 1.16, 7],
    [1.88, 0.78, 0.96, 1.06, 7],
    [2.34, 0.62, 0.76, 0.92, 6],
    [2.72, 0.46, 0.58, 0.68, 4]
  ];
  whorls.forEach(([yH, cW, cLen, tilt, cnt], wi) => {
    for (let k = 0; k < cnt; k++) {
      const a = (k / cnt) * Math.PI * 2 + wi * 0.47;
      pineBoughs.push(
        buildArchedBotanicalCard(
          cW,
          cLen,
          0.18,
          Math.cos(a) * 0.06,
          yH,
          Math.sin(a) * 0.06,
          tilt,
          -a + Math.PI * 0.5,
          0,
          1.75,
          pineTopTint,
          pineBotTint
        )
      );
    }
  });
  // Crossed feathered upright leader tip crowning the spruce!
  [0, Math.PI * 0.5].forEach(ry => {
    pineBoughs.push(
      buildArchedBotanicalCard(0.46, 0.62, 0.04, 0, 2.86, 0, 0.08, ry, 0, 2.8, pineTopTint, pineBotTint)
    );
  });
  const pineCanopyGeo = mergeGeometries(pineBoughs, false);

  // Ultra-slim inner shadow-core tucked 100% INSIDE the feathery spruce boughs (ZERO visible cone rings!)
  const pineCoreGeo = mergeGeometries(
    [
      bakeVertexColorGradient(new THREE.ConeGeometry(0.35, 1.05, 6).translate(0, 1.26, 0), pineTopTint, pineBotTint, true),
      bakeVertexColorGradient(new THREE.ConeGeometry(0.24, 0.96, 6).translate(0, 1.86, 0), pineTopTint, pineBotTint, true),
      bakeVertexColorGradient(new THREE.ConeGeometry(0.14, 0.78, 5).translate(0, 2.42, 0), pineTopTint, pineBotTint, true)
    ],
    false
  );

  const pineTrunkInst = new THREE.InstancedMesh(pineTrunkGeo, getCozyWoodCartMaterial(), pineSpots.length);
  pineTrunkInst.userData.pbrSurface = 'bark';
  const pineCoreInst = new THREE.InstancedMesh(pineCoreGeo, foliageMat, pineSpots.length);
  pineCoreInst.userData.pbrSurface = 'canopy_core';
  const pineCanopyInst = new THREE.InstancedMesh(pineCanopyGeo, spruceCardMat, pineSpots.length);
  pineTrunkInst.castShadow = true;
  pineCoreInst.castShadow = true;
  pineCoreInst.receiveShadow = true;
  pineCanopyInst.castShadow = false;
  pineCanopyInst.receiveShadow = true;

  pineSpots.forEach(([px, pz, sc], i) => {
    const py = terrainHeightAt(px, pz);
    dummy.position.set(px, py - 0.06, pz);
    dummy.rotation.set(0, i * 0.83, 0);
    dummy.scale.set(sc, sc * (0.94 + (i % 3) * 0.08), sc);
    dummy.updateMatrix();
    pineTrunkInst.setMatrixAt(i, dummy.matrix);
    pineCoreInst.setMatrixAt(i, dummy.matrix);
    pineCanopyInst.setMatrixAt(i, dummy.matrix);
  });
  pineTrunkInst.instanceMatrix.needsUpdate = true;
  pineCoreInst.instanceMatrix.needsUpdate = true;
  pineCanopyInst.instanceMatrix.needsUpdate = true;
  envGroup.add(pineTrunkInst, pineCoreInst, pineCanopyInst);

  // --- 3. SCULPTED MULTI-PEBBLE MOSSY RIVER BOULDERS (Subdivision-2 Organic Stone Clusters!) ---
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
      const contour =
        1.0 +
        0.09 * Math.sin(vx * 6.5 + seed) * Math.cos(vz * 6.0 - seed) +
        0.04 * Math.cos(vy * 9.0 + seed * 1.3);
      // Flat underside so stones sit heavily grounded into the riverbank
      const flatY = vy < 0 ? vy * 0.55 : vy;
      p.setXYZ(i, vx * sx * contour + ox, flatY * sy * contour + oy, vz * sz * contour + oz);
    }
    g.computeVertexNormals();
    return bakeVertexColorGradient(g, topHex, botHex, true);
  };
  const mossCapTop = season.id === 'winter' ? '#EEF7FF' : season.id === 'autumn' ? '#C79B44' : '#8BE070';
  const mossCapBot = season.id === 'winter' ? '#B8D4E8' : season.id === 'autumn' ? '#8A6228' : '#5AA648';
  const rockGeo = mergeGeometries(
    [
      makeSmoothRiverBoulder(0.40, 0, 0.16, 0, 1.30, 0.72, 1.12, 1.2, '#C8D0C8', '#85918B'),
      makeSmoothRiverBoulder(0.25, 0.34, 0.11, 0.17, 1.16, 0.68, 0.98, 3.4, '#D6DCD5', '#919D96'),
      // Lush velvety moss cushion perched naturally across the main stone shoulder!
      makeSmoothRiverBoulder(0.22, -0.05, 0.27, 0.05, 1.28, 0.34, 1.08, 9.4, mossCapTop, mossCapBot)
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
    [-7.6, 11.2, 0.95], [7.6, 11.2, 0.95], [-1.8, 11.4, 0.82], [1.8, 11.4, 0.82],
    // Additional cozy cottage garden border stones + Scenic Southern Riverbank Mossy Granite Boulders!
    [-4.1, -13.9, 0.65], [1.8, -13.9, 0.62], [-9.4, -10.5, 0.72], [9.4, -10.5, 0.70],
    [-11.6, southRiverCenterZ(-11.6) - 2.05, 1.18], [-8.6, southRiverCenterZ(-8.6) - 1.98, 1.04],
    [-6.2, southRiverCenterZ(-6.2) - 2.02, 0.96], [-2.1, southRiverCenterZ(-2.1) - 1.95, 0.92],
    [0.8, southRiverCenterZ(0.8) - 2.02, 1.02], [5.8, southRiverCenterZ(5.8) - 1.98, 1.06],
    [8.8, southRiverCenterZ(8.8) - 2.05, 1.12], [11.8, southRiverCenterZ(11.8) - 2.00, 1.18],
    [-10.4, southRiverCenterZ(-10.4) + 2.08, 1.24], [-6.8, southRiverCenterZ(-6.8) + 2.02, 1.14],
    [-3.2, southRiverCenterZ(-3.2) + 2.05, 1.08], [1.2, southRiverCenterZ(1.2) + 2.04, 1.15],
    [5.2, southRiverCenterZ(5.2) + 2.00, 1.12], [9.4, southRiverCenterZ(9.4) + 2.08, 1.22],
    // Outer West & East Countryside Mossy Boulders
    [-17.2, -7.2, 1.12], [-22.6, 0.4, 1.22], [-18.4, 11.4, 1.16], [-23.8, southRiverCenterZ(-23.8) - 2.1, 1.25],
    [17.2, -5.8, 1.10], [23.2, 0.8, 1.20], [18.4, 11.4, 1.14], [23.6, southRiverCenterZ(23.6) - 2.1, 1.24]
  ];
  const rockInst = new THREE.InstancedMesh(rockGeo, getCozyWoodCartMaterial(), rockSpots.length);
  rockInst.userData.pbrSurface = 'granite';
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  rockSpots.forEach(([rx, rz, sc], i) => {
    dummy.position.set(rx, terrainHeightAt(rx, rz) - 0.04, rz);
    dummy.rotation.set(0, i * 1.37, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  });
  rockInst.instanceMatrix.needsUpdate = true;
  envGroup.add(rockInst);

  // --- 4. WIND-SWAYING CATTAIL WATER REEDS, ARCHED BLADES & MULTI-PETAL PINK LOTUS LILYPADS ---
  const reedParts: THREE.BufferGeometry[] = [
    bakeVertexColorGradient(new THREE.CylinderGeometry(0.016, 0.022, 0.72, 5).translate(-0.08, 0.34, 0), '#74C655', '#3F8230', true),
    bakeVertexColorGradient(new THREE.CylinderGeometry(0.036, 0.036, 0.19, 6).translate(-0.08, 0.61, 0), '#6E4220', '#4A2B13', true),
    bakeVertexColorGradient(new THREE.CylinderGeometry(0.016, 0.022, 0.60, 5).rotateZ(0.14).translate(0.07, 0.29, 0.05), '#82D462', '#468E35', true),
    bakeVertexColorGradient(new THREE.CylinderGeometry(0.034, 0.034, 0.17, 6).rotateZ(0.14).translate(0.04, 0.52, 0.05), '#6E4220', '#4A2B13', true),
    // 2 arched slender reed leaves flanking the cattails
    bakeVertexColorGradient(new THREE.ConeGeometry(0.032, 0.56, 3).rotateZ(-0.28).translate(-0.18, 0.26, 0.04), '#94E06B', '#4A9638', true),
    bakeVertexColorGradient(new THREE.ConeGeometry(0.028, 0.48, 3).rotateZ(0.32).rotateY(0.9).translate(0.14, 0.22, -0.06), '#8AD862', '#438D34', true),
    // Sculpted notched lilypad discs (8-seg -> crisp V-notch silhouette at half triangles!)
    bakeVertexColorGradient(new THREE.CylinderGeometry(0.24, 0.24, 0.024, 8, 1, false, 0, Math.PI * 1.82).translate(0.23, 0.04, 0.18), '#60C85E', '#3A8D3B', true),
    bakeVertexColorGradient(new THREE.CylinderGeometry(0.15, 0.15, 0.020, 7, 1, false, 1.2, Math.PI * 1.82).translate(0.04, 0.038, 0.34), '#74D66D', '#439842', true)
  ];
  // 5-petal cupped pink water-lily blossom perched on the main lilypad!
  const lotusCenter = new THREE.SphereGeometry(0.042, 4, 2);
  lotusCenter.scale(1, 0.65, 1);
  lotusCenter.translate(0.23, 0.085, 0.18);
  reedParts.push(bakeVertexColorGradient(lotusCenter, '#FFE066', '#E89B24', true));
  for (let lp = 0; lp < 5; lp++) {
    const a = (lp / 5) * Math.PI * 2;
    const petal = new THREE.SphereGeometry(0.046, 4, 2);
    petal.scale(1.35, 0.38, 0.76);
    petal.translate(0.056, 0, 0);
    petal.rotateZ(0.42);
    petal.rotateY(a);
    petal.translate(0.23, 0.074, 0.18);
    reedParts.push(bakeVertexColorGradient(petal, '#FFD0DF', '#F06292', true));
  }
  const reedGeo = mergeGeometries(reedParts, false);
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
  // Lush cattail reeds, broad notched lilypads & blooming pink water-lilies tucked strictly along the Southern River shorelines!
  for (let rx = -13.5; rx <= 13.5; rx += 2.35) {
    const sRivZ = southRiverCenterZ(rx);
    if (Math.abs(rx + 4.25) > 1.55 && Math.abs(rx - 3.4) > 1.55) {
      reedSpots.push([rx, sRivZ - 1.86]);
    }
    reedSpots.push([rx + 0.85, sRivZ + 1.84]);
  }
  const reedInst = new THREE.InstancedMesh(reedGeo, foliageMat, reedSpots.length);
  reedInst.userData.pbrSurface = 'petal';
  reedSpots.forEach(([rx, rz], i) => {
    dummy.position.set(rx, rz > 0 ? -0.07 : -0.07, rz);
    dummy.rotation.set(0, i * 1.7, 0);
    dummy.scale.setScalar((rz > 0 ? 0.98 : 0.88) + (i % 3) * 0.12);
    dummy.updateMatrix();
    reedInst.setMatrixAt(i, dummy.matrix);
  });
  reedInst.instanceMatrix.needsUpdate = true;
  envGroup.add(reedInst);

  // --- 5. BIOME-THEMED WEST GARDEN CROPS (Multi-Frond Leafy Carrots / Cupcakes / Blossoms!) ---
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
          : ['#7CE878', '#2F9444'];
  const cropGeo = mergeGeometries(
    [
      bakeVertexColorGradient(new THREE.SphereGeometry(0.115, 10, 8).scale(1, 1.38, 1).translate(0, 0.08, 0), cropBaseCol[0], cropBaseCol[1], true),
      bakeVertexColorGradient(new THREE.ConeGeometry(0.055, 0.24, 6).rotateZ(0.28).translate(-0.04, 0.24, 0.02), cropTopCol[0], cropTopCol[1], true),
      bakeVertexColorGradient(new THREE.ConeGeometry(0.055, 0.26, 6).rotateZ(-0.24).rotateX(0.18).translate(0.04, 0.25, -0.02), cropTopCol[0], cropTopCol[1], true),
      bakeVertexColorGradient(new THREE.ConeGeometry(0.050, 0.22, 6).rotateX(-0.26).translate(0.0, 0.24, 0.04), cropTopCol[0], cropTopCol[1], true)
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
  // Fill both new West Orchard farmstead vegetable beds with fresh leafy carrots too!
  [[-16.4, -1.4], [-23.2, 4.2]].forEach(([px, pz]) => {
    [-0.58, 0.0, 0.58].forEach(rx => {
      for (let rz = -0.85; rz <= 0.85; rz += 0.56) {
        cropSpots.push([px + rx, pz + rz]);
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

  // --- 6. ULTRA-DETAILED MULTI-SPECIES BOTANICAL 3D FLOWERS (Double-Ring Peony/Daisy + 6-Petal Cupped Tulip + Lavender Spire!) ---
  const flowerLeafTop = season.id === 'winter' ? '#E4F2FC' : season.id === 'autumn' ? '#D6AA4E' : '#8CE864';
  const flowerLeafBot = season.id === 'winter' ? '#9AC2DE' : season.id === 'autumn' ? '#966C2E' : '#4C9C3C';
  const flowerParts: THREE.BufferGeometry[] = [];
  // 4 sculpted basal rosette leaves fanning outward near soil
  for (let cl = 0; cl < 4; cl++) {
    const a = (cl / 4) * Math.PI * 2 + 0.35;
    const leaf = new THREE.SphereGeometry(0.115, 4, 3);
    leaf.scale(1.52, 0.24, 0.78);
    leaf.translate(0.115, 0, 0);
    leaf.rotateZ(0.24);
    leaf.rotateY(a);
    leaf.translate(0, 0.055, 0);
    flowerParts.push(bakeVertexColorGradient(leaf, flowerLeafTop, flowerLeafBot, true));
  }
  // 1. Radiant Double-Ring White Sunlit Daisy / Peony (12 sculpted petals + calyx + pollen beads!)
  append3DWildflowerBlossom(
    flowerParts, -0.10, 0.04, 0.06, 0.25, 0.14, 0.14, 0.098,
    '#FFFFFF', season.id === 'winter' ? '#D6ECFA' : '#FFF4C8', '#FFD24C'
  );
  // 2. Sculpted 6-Petal Cupped Rose-Coral Tulip Chalice with Spear Leaves!
  appendSculptedCuppedTulip(
    flowerParts, 0.11, 0.04, -0.04, 0.24, -0.12, -0.15, 0.088,
    season.id === 'winter' ? '#EBF7FF' : '#FFBCD2',
    season.id === 'winter' ? '#B8D9F0' : '#F04E82'
  );
  // 3. Double-Ring Sunny Golden Buttercup / Marigold Blossom!
  append3DWildflowerBlossom(
    flowerParts, 0.02, 0.04, 0.10, 0.21, 0.20, -0.08, 0.086,
    season.id === 'winter' ? '#FFFFFF' : '#FFE47A',
    season.id === 'winter' ? '#D0E6F7' : '#F49D37',
    '#E07218'
  );
  // 4. Tall Blooming Lavender / Lupine Floral Spire with 12 Tiered 3D Florets!
  appendLavenderFlowerSpire(
    flowerParts, -0.04, 0.04, -0.10, 0.36, -0.14, 0.10,
    season.id === 'winter' ? '#E8F4FF' : '#DFC4FF',
    season.id === 'winter' ? '#9EC4E2' : '#965EFF'
  );
  const flowerGeo = mergeGeometries(flowerParts, false);

  const flowerSpots: Array<[number, number]> = [
    // Corral Flanking Gardens & Market Stalls (outside x = ±5.85!)
    [-6.3, -8.8], [-6.4, -11.1], [-10.4, -9.4], [-9.8, -11.1],
    [6.3, -8.8], [6.4, -11.1], [10.4, -9.4], [9.8, -11.1],
    [-2.65, -9.1], [2.65, -9.1], [0.0, -11.0],
    // Bunny Village Square, Cottage Yards & Burrow Hillside
    [-4.8, -14.2], [-3.2, -16.4], [-0.4, -14.1], [2.2, -14.4], [4.2, -14.2],
    [-5.2, -17.4], [5.2, -17.2], [-1.2, -19.8], [1.6, -19.6], [-8.2, -15.2], [8.2, -14.8],
    [-6.8, -14.2], [6.8, -14.1], [-3.8, -13.7], [3.1, -15.3], [-8.8, -16.8], [9.1, -15.6],
    [-0.2, -13.9], [4.9, -15.6], [-6.1, -17.9], [6.4, -18.2],
    // West & East Flanking Verges (lush garden edges framing the driving ring!)
    [-9.2, -5.2], [-9.3, -3.6], [-9.2, -1.8], [-9.3, 0.2], [-9.2, 2.0], [-9.3, 3.8], [-9.2, 5.6], [-9.3, 7.4], [-9.2, 9.0],
    [9.2, -5.2], [9.3, -3.6], [9.2, -1.8], [9.3, 0.2], [9.2, 2.0], [9.3, 3.8], [9.2, 5.6], [9.3, 7.4], [9.2, 9.0],
    [-10.6, -3.2], [-10.8, 0.8], [-10.6, 5.8], [-13.2, -1.8], [-13.4, 3.6], [-12.8, 8.2],
    [10.4, -2.8], [10.6, 2.2], [12.6, 2.2], [12.8, 6.4], [10.8, 7.8], [12.6, -1.0],
    // South Plaza Planters & Scenic North Riverbank Wildflower Ribbons (`z = +10.4 .. +13.2`)
    [-7.2, 10.5], [-5.8, 11.2], [-4.2, 10.5], [-2.3, 10.85], [-1.5, 11.2],
    [0.0, 10.9], [1.5, 11.2], [2.3, 10.85], [4.2, 10.5], [5.8, 11.2], [7.2, 10.5],
    [-8.8, southRiverCenterZ(-8.8) - 2.32], [-6.8, southRiverCenterZ(-6.8) - 2.32],
    [-2.4, southRiverCenterZ(-2.4) - 2.34], [-0.8, southRiverCenterZ(-0.8) - 2.30],
    [1.4, southRiverCenterZ(1.4) - 2.34], [4.6, southRiverCenterZ(4.6) - 2.32],
    [6.8, southRiverCenterZ(6.8) - 2.32], [8.8, southRiverCenterZ(8.8) - 2.34],
    [-10.8, 10.8], [10.8, 10.8],
    // Far South Riverbank Blooming Meadow Ribbon (`z = +17.5 .. +19.8`)
    [-10.2, southRiverCenterZ(-10.2) + 2.42], [-8.0, southRiverCenterZ(-8.0) + 2.38],
    [-5.6, southRiverCenterZ(-5.6) + 2.45], [-3.2, southRiverCenterZ(-3.2) + 2.38],
    [-0.8, southRiverCenterZ(-0.8) + 2.42], [1.8, southRiverCenterZ(1.8) + 2.38],
    [4.4, southRiverCenterZ(4.4) + 2.45], [7.0, southRiverCenterZ(7.0) + 2.40],
    [9.6, southRiverCenterZ(9.6) + 2.42], [-4.2, southRiverCenterZ(-4.2) + 3.45],
    [0.6, southRiverCenterZ(0.6) + 3.55], [5.4, southRiverCenterZ(5.4) + 3.45],
    // Northern Brook Wildflower Ribbons
    [-11.0, brookCenterZ(-11.0) + 1.45], [-8.8, brookCenterZ(-8.8) - 1.42],
    [-5.4, brookCenterZ(-5.4) + 1.42], [-3.5, brookCenterZ(-3.5) - 1.42],
    [0.5, brookCenterZ(0.5) - 1.42], [2.8, brookCenterZ(2.8) + 1.42],
    [7.8, brookCenterZ(7.8) - 1.45], [10.8, brookCenterZ(10.8) + 1.45]
  ];
  const flowerInst = new THREE.InstancedMesh(flowerGeo, foliageMat, flowerSpots.length);
  flowerInst.userData.pbrSurface = 'petal';
  flowerSpots.forEach(([fx, fz], i) => {
    const isPlanter = Math.abs(Math.abs(fx) - 2.34) < 0.6 && Math.abs(fz - 10.85) < 0.2;
    const fy = terrainHeightAt(fx, fz) + (isPlanter ? 0.24 : 0);
    dummy.position.set(fx, fy, fz);
    dummy.rotation.set(0, i * 0.95, 0);
    dummy.scale.setScalar(0.94 + (i % 3) * 0.16);
    dummy.updateMatrix();
    flowerInst.setMatrixAt(i, dummy.matrix);
  });
  flowerInst.instanceMatrix.needsUpdate = true;
  envGroup.add(flowerInst);

  // --- 6B. AAA BOTANICAL FLOWERING GARDEN SHRUBS (Lush Leafy Cushion Core + 8 Sunlit Flowering Cards!) ---
  const bushTop = '#FFFFFF';
  const bushBot = season.id === 'winter' ? '#B4D6EC' : season.id === 'autumn' ? '#B88040' : '#BCE0A4';
  const bushCoreGeo = makeOrganicCrownLobe(0.36, 0, 0.24, 0, 1.32, 0.82, 1.24, 3.7);
  const bushCards: THREE.BufferGeometry[] = [];
  for (let c = 0; c < 8; c++) {
    const a = (c / 8) * Math.PI * 2 + (c % 2) * 0.2;
    const isOuter = c < 5;
    bushCards.push(
      buildArchedBotanicalCard(
        isOuter ? 0.96 : 0.84,
        isOuter ? 0.74 : 0.68,
        0.16,
        Math.cos(a) * (isOuter ? 0.14 : 0.04),
        -0.02,
        Math.sin(a) * (isOuter ? 0.14 : 0.04),
        isOuter ? 0.48 : 0.85,
        -a + Math.PI * 0.5,
        0,
        0.34,
        bushTop,
        bushBot
      )
    );
  }
  const bushGeo = mergeGeometries(bushCards, false);
  const bushSpots: Array<[number, number, number]> = [
    // Flanking cottage foundations, Grand Station & Bunny Burrow
    [-4.35, -15.35, 1.05], [-6.85, -16.15, 1.12], [4.55, -17.35, 1.14], [1.05, -17.45, 0.98],
    [6.15, -15.15, 1.08], [8.75, -15.65, 1.10], [-8.55, -19.25, 1.15], [-5.95, -19.45, 1.06],
    [-4.25, -18.45, 1.10], [0.45, -18.25, 1.04], [11.15, -17.25, 1.12], [-11.65, -14.25, 1.08],
    // Bridge abutments & corral outer corners
    [-6.55, -11.45, 0.96], [6.55, -11.45, 0.96], [-6.55, -8.35, 0.92], [6.55, -8.35, 0.92],
    [-3.35, -13.65, 0.88], [0.05, -13.65, 0.88], [-8.95, -13.55, 0.94], [7.25, -13.55, 0.94],
    // West & East roadside fence accents & wishing well grove
    [-9.55, -4.45, 0.98], [-9.55, 1.25, 0.94], [-9.55, 8.25, 1.04],
    [9.55, -4.45, 0.98], [9.55, 1.25, 0.94], [9.55, 8.25, 1.04],
    [12.35, 0.45, 0.94], [10.45, 0.75, 0.90], [-10.25, -1.65, 0.92], [-10.25, 3.65, 0.92],
    // South stone garden wall & Both Southern Riverbanks + Hobbit Burrow Hillside Shrubs!
    [-7.85, 10.75, 1.08], [-3.25, 10.85, 0.96], [3.25, 10.85, 0.96], [7.85, 10.75, 1.08],
    [-10.25, 11.45, 1.14], [10.25, 11.45, 1.14],
    [-17.6, -2.6, 1.12], [-21.4, 2.2, 1.16], [-17.8, 7.6, 1.10], [-22.8, 8.8, 1.18],
    [17.6, -2.4, 1.12], [21.8, 1.6, 1.14], [17.4, 7.8, 1.12], [22.6, 8.4, 1.16],
    [-8.6, southRiverCenterZ(-8.6) + 2.65, 1.12], [-2.8, southRiverCenterZ(-2.8) + 2.55, 1.06],
    [3.6, southRiverCenterZ(3.6) + 2.62, 1.08], [8.6, southRiverCenterZ(8.6) + 2.68, 1.14],
    [-3.65, -17.95, 1.02], [-0.15, -17.85, 0.98], [-4.45, -14.65, 0.92], [2.45, -14.85, 0.94],
    [-2.85, -12.15, 0.86], [0.85, -12.15, 0.86]
  ];
  const bushCoreInst = new THREE.InstancedMesh(bushCoreGeo, foliageMat, bushSpots.length);
  bushCoreInst.userData.pbrSurface = 'canopy_core';
  const bushInst = new THREE.InstancedMesh(bushGeo, bushCardMat, bushSpots.length);
  bushCoreInst.castShadow = false;
  bushCoreInst.receiveShadow = true;
  bushInst.castShadow = false;
  bushInst.receiveShadow = true;
  bushSpots.forEach(([bx, bz, sc], i) => {
    dummy.position.set(bx, terrainHeightAt(bx, bz) - 0.03, bz);
    dummy.rotation.set(0, i * 1.41, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    bushCoreInst.setMatrixAt(i, dummy.matrix);
    bushInst.setMatrixAt(i, dummy.matrix);
  });
  bushCoreInst.instanceMatrix.needsUpdate = true;
  bushInst.instanceMatrix.needsUpdate = true;
  envGroup.add(bushCoreInst, bushInst);

  // --- 7. OVERGROWN LAST-OF-US MEADOW TALL GRASS, SEED-STALKS & DANDELIONS + 3D CURVED GRASS CARPET ---
  let grassInst: THREE.InstancedMesh | null = null;
  let maxGrassCount = 0;
  let meadowClumpInst: THREE.InstancedMesh | null = null;
  let maxMeadowClumpCount = 0;
  if (!highContrastFocus) {
    const grassRootHex =
      season.id === 'winter'
        ? '#8BB2CC'
        : season.id === 'autumn'
          ? '#7B5824'
          : isCustomBiome
            ? theme.biomeHillHex
            : '#3D7E30';
    const grassMidHex =
      season.id === 'winter'
        ? '#C2DDF0'
        : season.id === 'autumn'
          ? '#C8963B'
          : isCustomBiome
            ? theme.biomeGroundHex
            : '#6EC24E';
    const grassTipHex =
      season.id === 'winter'
        ? '#F4FAFF'
        : season.id === 'autumn'
          ? '#F2CF6B'
          : isCustomBiome
            ? theme.biomeGroundBrightHex
            : '#D6F688';

    const grassGeo = buildCurvedGrassTuftGeometry(grassRootHex, grassMidHex, grassTipHex);
    const grassMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      vertexColors: true,
      side: THREE.DoubleSide,
      gradientMap: getCatSnackToonGradientMap()
    });
    grassMat.userData.windUniforms = windUniforms;
    grassMat.userData.windStrength = season.windStrength;
    grassMat.userData.isGrassBlade = true;
    grassMat.userData.disposeOnRebuild = true;
    grassMat.onBeforeCompile = shader => {
      shader.uniforms.uTime = windUniforms.uTime;
      shader.uniforms.uWindStrength = { value: season.windStrength };
      shader.uniforms.uWindSpeed = { value: season.windSpeed };
      shader.uniforms.uWindLeanX = { value: season.windLeanX };
      shader.vertexShader =
        'uniform float uTime;\nuniform float uWindStrength;\nuniform float uWindSpeed;\nuniform float uWindLeanX;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           #ifdef USE_INSTANCING
             float gPhase = instanceMatrix[3].x * 0.42 + instanceMatrix[3].z * 0.36;
           #else
             float gPhase = position.x * 0.42 + position.z * 0.36;
           #endif
           float bendFactor = clamp(position.y / 0.30, 0.0, 1.25);
           bendFactor *= bendFactor;
           float gustWave = 0.65 + 0.45 * sin(uTime * 1.15 + gPhase * 0.45);
           float flutter = sin(uTime * (uWindSpeed * 1.35) + gPhase * 2.1);
           transformed.x += (uWindLeanX * 0.45 * gustWave + flutter * 0.068 * uWindStrength * gustWave) * bendFactor;
           transformed.z += cos(uTime * (uWindSpeed * 1.05) + gPhase * 1.7) * 0.036 * uWindStrength * bendFactor;`
        );
    };
    grassMat.customProgramCacheKey = () => `hopstop-grass-carpet-toon-v1-${season.id}`;

    // Crossed 3-Card Botanical Wild-Meadow Tall Grass, Oat-Stalks & Fluffy Dandelion Clump Geometry (`24` tris/clump!)
    const clumpTop = season.id === 'winter' ? '#EEF7FF' : season.id === 'autumn' ? '#F5D080' : '#FFFFFF';
    const clumpBot = season.id === 'winter' ? '#9EC2DC' : season.id === 'autumn' ? '#A4783A' : '#B4CE9E';
    const clumpGeo = mergeGeometries(
      [
        buildArchedBotanicalCard(0.76, 0.56, 0.08, 0, 0, 0, 0.14, 0.0, 0, 0.28, clumpTop, clumpBot),
        buildArchedBotanicalCard(0.76, 0.56, 0.08, 0, 0, 0, 0.14, Math.PI / 3, 0, 0.28, clumpTop, clumpBot),
        buildArchedBotanicalCard(0.76, 0.56, 0.08, 0, 0, 0, 0.14, (Math.PI * 2) / 3, 0, 0.28, clumpTop, clumpBot)
      ],
      false
    );

    // Deterministic LCG RNG for reproducible, evenly-distributed organic grass tufts & tall meadow clumps
    let gSeed = 24681357;
    const gRand = () => {
      gSeed = (gSeed * 16807) % 2147483647;
      return (gSeed - 1) / 2147483646;
    };

    const candidates: Array<[number, number, number, number, number]> = []; // [x, y, z, rotY, scale]
    for (let gz = -21.5; gz <= 21.0; gz += 0.78) {
      for (let gx = -26.5; gx <= 26.5; gx += 0.78) {
        const jx = gx + (gRand() - 0.5) * 0.62;
        const jz = gz + (gRand() - 0.5) * 0.62;
        if (!isMeadowGrassAllowedAt(jx, jz)) continue;
        const keepProb = jz < -19.2 || Math.abs(jx) > 22.0 ? 0.45 : 0.78;
        if (gRand() > keepProb) continue;
        const rotY = gRand() * Math.PI * 2;
        const nearWater =
          Math.abs(jz - brookCenterZ(jx)) < 2.2 || Math.abs(jz - southRiverCenterZ(jx)) < 3.4 ? 1.22 : 1.0;
        const sc = (0.88 + gRand() * 0.54) * nearWater;
        candidates.push([jx, terrainHeightAt(jx, jz) - 0.025, jz, rotY, sc]);
      }
    }

    // Extra dense framing clumps hugging riverbanks, roadsides, cottage yards & West/East countryside!
    for (let i = 0; i < 420; i++) {
      let ex = 0;
      let ez = 0;
      const band = i % 4;
      if (band === 0) {
        ex = (i % 8 < 4 ? -1 : 1) * (9.10 + gRand() * 14.5);
        ez = -8.2 + gRand() * 20.4;
      } else if (band === 1) {
        ex = (gRand() - 0.5) * 44.0;
        const sSign = i % 8 < 4 ? -1 : 1;
        ez = southRiverCenterZ(ex) + sSign * (2.68 + gRand() * 1.45);
      } else if (band === 2) {
        ex = (gRand() - 0.5) * 40.0;
        const bankSign = i % 8 < 4 ? -1 : 1;
        ez = brookCenterZ(ex) + bankSign * (1.28 + gRand() * 0.95);
      } else {
        ex = (gRand() - 0.5) * 28.0;
        ez = -19.5 + gRand() * 5.2;
      }
      if (!isMeadowGrassAllowedAt(ex, ez)) continue;
      candidates.push([ex, terrainHeightAt(ex, ez) - 0.025, ez, gRand() * Math.PI * 2, 0.92 + gRand() * 0.54]);
    }

    // Plant 42 lush wild grass & dandelion clumps RIGHT ON TOP of the Hobbit Burrow Mound roof
    const hbx = -1.95;
    const hbz = -19.50;
    const hby = terrainHeightAt(hbx, -18.65);
    const burrowClumps: Array<[number, number, number, number, number]> = [];
    for (let k = 0; k < 42; k++) {
      const ang = gRand() * Math.PI * 2;
      const rad = Math.sqrt(gRand()) * 0.92;
      const lx = Math.cos(ang) * rad * 2.25;
      const lz = Math.sin(ang) * rad * 1.32;
      const domeY = Math.sqrt(Math.max(0.05, 1.0 - rad * rad)) * 1.62;
      if (hbz + lz > -18.15) continue;
      burrowClumps.push([hbx + lx, hby + 0.52 + domeY - 0.08, hbz + lz, gRand() * Math.PI * 2, 0.88 + gRand() * 0.45]);
    }

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(gRand() * (i + 1));
      const tmp = candidates[i];
      candidates[i] = candidates[j];
      candidates[j] = tmp;
    }

    // 60-FPS optimized lush meadow budget: 960 full clumps + 960 3D tufts spanning the full wide map!
    const clumpSpots = [...burrowClumps, ...candidates.slice(0, 920)];
    maxMeadowClumpCount = clumpSpots.length;
    meadowClumpInst = new THREE.InstancedMesh(clumpGeo, meadowClumpMat, maxMeadowClumpCount);
    meadowClumpInst.castShadow = false;
    meadowClumpInst.receiveShadow = true;

    const patchTintA = new THREE.Color('#FFFFFF');
    const patchTintB = new THREE.Color('#E8FAD2');
    const patchTintC = new THREE.Color('#FFF8D4');
    const instCol = new THREE.Color();

    for (let i = 0; i < maxMeadowClumpCount; i++) {
      const [cx, cy, cz, ry, sc] = clumpSpots[i];
      dummy.position.set(cx, cy, cz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(sc, sc * (0.86 + (i % 5) * 0.10), sc);
      dummy.updateMatrix();
      meadowClumpInst.setMatrixAt(i, dummy.matrix);

      const sunWave = 0.5 + 0.5 * Math.sin(cx * 0.34 + cz * 0.29);
      instCol.copy(patchTintB).lerp(i % 4 === 0 ? patchTintC : patchTintA, sunWave);
      meadowClumpInst.setColorAt(i, instCol);
    }
    meadowClumpInst.instanceMatrix.needsUpdate = true;
    if (meadowClumpInst.instanceColor) meadowClumpInst.instanceColor.needsUpdate = true;
    envGroup.add(meadowClumpInst);

    const grassStart = Math.min(candidates.length, 260);
    const grassSlice = candidates.slice(grassStart, grassStart + 960);
    maxGrassCount = grassSlice.length;
    grassInst = new THREE.InstancedMesh(grassGeo, grassMat, maxGrassCount);
    grassInst.castShadow = false;
    grassInst.receiveShadow = true;

    for (let i = 0; i < maxGrassCount; i++) {
      const [gx, gy, gz, ry, sc] = grassSlice[i];
      dummy.position.set(gx, gy, gz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(sc, sc * (0.88 + (i % 5) * 0.08), sc);
      dummy.updateMatrix();
      grassInst.setMatrixAt(i, dummy.matrix);

      const sunWave = 0.5 + 0.5 * Math.sin(gx * 0.34 + gz * 0.29);
      instCol.copy(patchTintB).lerp(i % 4 === 0 ? patchTintC : patchTintA, sunWave);
      grassInst.setColorAt(i, instCol);
    }
    grassInst.instanceMatrix.needsUpdate = true;
    if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
    envGroup.add(grassInst);
  }

  // --- 8. EIGHT AIRY HAND-PAINTED DRIFTING SKY CLOUDS (Soft Watercolor Cumulus Sprites, ZERO Spheres!) ---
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

  return { grassInst, maxGrassCount, meadowClumpInst, maxMeadowClumpCount, flowerInst };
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
    [-20, 2.5, 31.5, 11.2], [-2, 2.5, 32.5, 11.4], [16, 2.6, 31.6, 11.2],
    [-33.5, 3.2, -12, 11.5], [-33.5, 3.2, 8, 11.5],
    [33.5, 3.2, -18, 11.5], [33.5, 3.2, 10, 11.5],
    [-16, 5.2, -34, 13.8], [10, 5.2, -34, 13.8]
  ];
  outerPuffs.forEach(([px, py, pz, sc]) => {
    const sp = new THREE.Sprite(outerCloudMat);
    sp.position.set(px, py, pz);
    sp.scale.set(sc * 1.48, sc * 0.86, 1);
    sp.renderOrder = 5;
    envGroup.add(sp);
  });

  // 3. ANIMATED EAST HIGHWAY PARTING PAINTERLY CLOUD CURTAIN (`x = +24.8 .. +33.0, z = BAY_ROAD_Z`)
  //    Soft airy painted cumulus puffs placed cleanly beyond the East flank forest so no treetop clips them!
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
      [25.2, 3.4, BAY_ROAD_Z + sideSign * 1.45, 7.6],
      [28.6, 3.8, BAY_ROAD_Z + sideSign * 2.1, 9.2],
      [32.4, 4.2, BAY_ROAD_Z + sideSign * 1.65, 10.6],
      [26.8, 4.4, BAY_ROAD_Z + sideSign * 0.55, 6.8]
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
