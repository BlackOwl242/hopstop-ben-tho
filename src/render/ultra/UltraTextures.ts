import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { PhotoTextures, loadPhotoScan } from './UltraPhotoScans';

/**
 * Realistic surface scans. Photographed maps are used where available (see UltraPhotoScans); every other
 * surface is computed on the GPU from one height field, so relief, colour and shine always agree.
 */
export type UltraSurfaceKind =
  | 'slabs'
  | 'setts'
  | 'turf'
  | 'gravel'
  | 'plaster'
  | 'wood'
  | 'fieldstone'
  | 'tiles'
  | 'bark'
  | 'rock';

export interface UltraSurfaceMaps {
  albedo: THREE.Texture;
  normal: THREE.Texture;
  /** r = occlusion, g = roughness, b = height */
  orm: THREE.Texture;
  /** Size of one tile in world units. */
  tile: number;
}

const KIND_INDEX: Record<UltraSurfaceKind, number> = {
  slabs: 0, setts: 1, turf: 2, gravel: 3, plaster: 4, wood: 5, fieldstone: 6, tiles: 7, bark: 8, rock: 9
};

/** Tile size of the computed scans in world units. */
const TILE_SIZE: Record<UltraSurfaceKind, number> = {
  slabs: 3.6, setts: 2.4, turf: 2.6, gravel: 1.7, plaster: 2.4, wood: 1.5, fieldstone: 2.2, tiles: 1.2, bark: 0.9, rock: 1.5
};

/** Relief strength used when turning height into normals. */
const RELIEF: Record<UltraSurfaceKind, number> = {
  slabs: 0.011, setts: 0.016, turf: 0.02, gravel: 0.011, plaster: 0.0035, wood: 0.0045, fieldstone: 0.02, tiles: 0.022, bark: 0.026, rock: 0.022
};

const BAKE_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUv;
layout( location = 0 ) out vec4 outColor;
layout( location = 1 ) out vec4 outOrm;

float h1(vec2 p, vec2 per) {
  p = mod(p, per);
  vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  a += dot(a, a.yzx + 33.33);
  return fract((a.x + a.y) * a.z);
}
vec2 h2(vec2 p, vec2 per) { return vec2(h1(p, per), h1(p + 57.0, per + 0.0)); }

float vnoise(vec2 p, vec2 per) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(h1(i, per), h1(i + vec2(1, 0), per), f.x),
             mix(h1(i + vec2(0, 1), per), h1(i + vec2(1, 1), per), f.x), f.y);
}
float fbm(vec2 uv, vec2 per, int oct) {
  float a = 0.5;
  float s = 0.0;
  float n = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= oct) break;
    s += a * vnoise(uv * per, per);
    n += a;
    per *= 2.0;
    a *= 0.52;
  }
  return s / n;
}
// F1, F2 and cell id
vec4 voro(vec2 uv, vec2 per, float jitter) {
  vec2 p = uv * per;
  vec2 i = floor(p);
  vec2 f = fract(p);
  float d1 = 9.0;
  float d2 = 9.0;
  vec2 id = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 c = i + g;
    vec2 r = g + 0.5 + (vec2(h1(c, per), h1(c + 31.0, per + 0.0)) - 0.5) * jitter - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = mod(c, per); }
    else if (d < d2) d2 = d;
  }
  return vec4(sqrt(d1), sqrt(d2), id);
}
float ridge(float n) { return 1.0 - abs(n * 2.0 - 1.0); }

struct Surf { vec3 col; float h; float r; float ao; };

// Coursed stones with uneven widths. Returns edge distance (0 at joint) and a per-stone random.
vec3 courses(vec2 uv, float rows, float cols, float wobble) {
  vec2 w = vec2(fbm(uv + 0.13, vec2(9.0), 3), fbm(uv + 0.71, vec2(9.0), 3)) - 0.5;
  vec2 q = uv + w * wobble;
  float y = q.y * rows;
  float r = mod(floor(y), rows);
  float off = h1(vec2(r, 3.0), vec2(64.0)) * 0.8 + mod(r, 2.0) * 0.5;
  float x = q.x * cols + off;
  float c = floor(x);
  float a = (h1(vec2(mod(c, cols), r + 9.0), vec2(97.0)) - 0.5) * 0.42;
  float b = (h1(vec2(mod(c + 1.0, cols), r + 9.0), vec2(97.0)) - 0.5) * 0.42;
  float fx = x - c;
  float id = c;
  if (fx < a) { id = c - 1.0; b = a; a = (h1(vec2(mod(id, cols), r + 9.0), vec2(97.0)) - 0.5) * 0.42 - 1.0; }
  else { b += 1.0; if (fx > b) { id = c + 1.0; a = b; b = (h1(vec2(mod(id + 1.0, cols), r + 9.0), vec2(97.0)) - 0.5) * 0.42 + 2.0; } }
  float ex = min(fx - a, b - fx) / cols;
  float fy = fract(y);
  float ey = min(fy, 1.0 - fy) / rows;
  // rounded corners
  float rad = 0.012;
  vec2 k = max(vec2(rad) - vec2(ex, ey), 0.0);
  float e = min(ex, ey);
  if (ex < rad && ey < rad) e = rad - length(k);
  return vec3(e, h1(vec2(mod(id, cols), r), vec2(71.0)), h1(vec2(mod(id, cols) + 5.0, r + 2.0), vec2(83.0)));
}

Surf surface(vec2 uv) {
  Surf s;
  s.ao = 1.0;
#if KIND == 0
  {
    // Worn limestone slabs
    vec3 c = courses(uv, 6.0, 5.0, 0.012);
    float face = smoothstep(0.0022, 0.0085, c.x);
    float n = fbm(uv, vec2(7.0), 7);
    float fine = fbm(uv + 0.37, vec2(48.0), 5);
    float pits = smoothstep(0.74, 0.82, vnoise(uv * 110.0, vec2(110.0))) * smoothstep(0.5, 0.65, n);
    vec4 cr = voro(uv + (vec2(fbm(uv, vec2(12.0), 3), fbm(uv + 0.5, vec2(12.0), 3)) - 0.5) * 0.06, vec2(5.0), 1.0);
    float crack = (1.0 - smoothstep(0.0, 0.018, cr.y - cr.x)) * step(0.72, c.y);
    s.h = face * (0.62 + 0.14 * c.z + 0.16 * n + 0.07 * fine - 0.12 * pits - 0.22 * crack) + (1.0 - face) * (0.14 + 0.1 * fine);
    vec3 stone = mix(vec3(0.42, 0.375, 0.315), vec3(0.50, 0.475, 0.43), c.y);
    stone = mix(stone, vec3(0.40, 0.33, 0.265), smoothstep(0.6, 1.0, c.z) * 0.6);
    stone *= 0.72 + 0.42 * n + 0.18 * (fine - 0.5);
    stone = mix(stone, vec3(0.20, 0.17, 0.13), smoothstep(0.52, 0.8, fbm(uv + 0.9, vec2(3.0), 5)) * 0.38);
    stone *= 1.0 - 0.5 * crack - 0.35 * pits;
    vec3 joint = mix(vec3(0.115, 0.095, 0.07), vec3(0.10, 0.13, 0.045), smoothstep(0.5, 0.66, fbm(uv + 0.21, vec2(6.0), 4)));
    s.col = mix(joint * (0.7 + 0.6 * fine), stone, face);
    s.r = mix(0.95, 0.60 + 0.22 * fine - 0.10 * n, face);
    s.ao = mix(0.45, 1.0, smoothstep(0.0, 0.016, c.x));
  }
#elif KIND == 1
  {
    // Granite setts, domed by decades of wheels
    vec3 c = courses(uv, 12.0, 8.0, 0.014);
    float dome = smoothstep(0.0, 0.03, c.x);
    float face = smoothstep(0.002, 0.008, c.x);
    float n = fbm(uv, vec2(10.0), 6);
    float speck = vnoise(uv * 210.0, vec2(210.0));
    float speck2 = vnoise(uv * 130.0 + 7.0, vec2(130.0));
    s.h = face * (0.35 + 0.42 * dome + 0.12 * n + 0.06 * speck + 0.1 * c.y) + (1.0 - face) * 0.12;
    vec3 g = mix(vec3(0.235, 0.215, 0.20), vec3(0.345, 0.315, 0.285), c.y);
    g = mix(g, vec3(0.30, 0.225, 0.185), step(0.72, c.z) * 0.7);
    g *= 0.72 + 0.5 * n;
    g = mix(g, vec3(0.52, 0.50, 0.47), smoothstep(0.72, 0.85, speck) * 0.4);
    g = mix(g, vec3(0.06), smoothstep(0.74, 0.86, speck2) * 0.45);
    vec3 sand = vec3(0.19, 0.155, 0.115) * (0.6 + 0.8 * vnoise(uv * 160.0, vec2(160.0)));
    s.col = mix(sand, g, face);
    s.r = mix(0.96, 0.52 + 0.28 * speck, face);
    s.ao = mix(0.4, 1.0, smoothstep(0.0, 0.022, c.x));
  }
#elif KIND == 2
  {
    // Lawn: three layers of individual blades over soil and thatch
    float soil = fbm(uv, vec2(14.0), 6);
    vec3 col = mix(vec3(0.045, 0.034, 0.018), vec3(0.11, 0.095, 0.04), soil);
    float h = 0.12 * soil;
    for (int l = 0; l < 4; l++) {
      float fl = float(l);
      vec2 per = vec2(26.0 + fl * 8.0);
      vec2 p = uv * per + fl * 0.37;
      vec2 ip = floor(p);
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 c = ip + vec2(float(x), float(y));
        for (int k = 0; k < 2; k++) {
          float fk = float(k) * 17.0 + fl * 5.0;
          float a = (h1(c + fk, per) * 2.0 - 1.0) * 2.2 + 1.57;
          vec2 o = c + vec2(h1(c + 3.0 + fk, per), h1(c + 7.0 + fk, per));
          vec2 d = p - o;
          vec2 dir = vec2(cos(a), sin(a));
          float t = dot(d, dir) + 0.75;
          float bend = (h1(c + 11.0 + fk, per) - 0.5) * 0.5;
          float side = dot(d, vec2(-dir.y, dir.x)) - bend * t * t * 0.45;
          float w = 0.105 * (1.0 - clamp(t / 1.45, 0.0, 1.0));
          float m = smoothstep(w, w * 0.45, abs(side)) * step(0.0, t) * step(t, 1.45);
          float bh = 0.2 + fl * 0.14 + t * 0.2;
          if (m > 0.3 && bh > h) {
            float v = h1(c + 19.0 + fk, per);
            vec3 blade = mix(vec3(0.075, 0.135, 0.03), vec3(0.19, 0.265, 0.065), v);
            blade = mix(blade, vec3(0.33, 0.29, 0.13), step(0.9, h1(c + 23.0 + fk, per)) * 0.75);
            col = blade * (0.45 + 0.5 * bh + 0.25 * t) * (0.86 + 0.28 * smoothstep(-w, w, side));
            h = bh;
          }
        }
      }
    }
    s.col = col;
    s.h = h;
    s.r = 0.86 - 0.16 * h;
    s.ao = 0.42 + 0.58 * smoothstep(0.05, 0.75, h);
  }
#elif KIND == 3
  {
    // Compacted gravel and sand
    vec4 a = voro(uv, vec2(34.0), 1.0);
    vec4 b = voro(uv + 0.3, vec2(70.0), 1.0);
    float big = smoothstep(0.42, 0.16, a.x) * step(0.45, h1(a.zw, vec2(91.0)));
    float small = smoothstep(0.45, 0.12, b.x);
    float n = fbm(uv, vec2(5.0), 7);
    s.h = 0.3 * n + 0.22 * small + 0.4 * big;
    vec3 base = mix(vec3(0.30, 0.245, 0.17), vec3(0.42, 0.355, 0.26), n);
    vec3 peb = mix(vec3(0.24, 0.22, 0.20), vec3(0.52, 0.47, 0.40), h1(b.zw + 3.0, vec2(97.0)));
    s.col = mix(base, peb, small * 0.65);
    s.col = mix(s.col, mix(vec3(0.27, 0.25, 0.23), vec3(0.55, 0.5, 0.43), h1(a.zw + 5.0, vec2(91.0))), big);
    s.r = 0.93;
    s.ao = 0.62 + 0.38 * smoothstep(0.15, 0.6, s.h);
  }
#elif KIND == 4
  {
    // Lime plaster: trowel sweeps, hairline cracks, rain stains (neutral, tinted by the wall colour)
    float n = fbm(uv, vec2(4.0), 7);
    float fine = fbm(uv + 0.4, vec2(60.0), 4);
    float sweep = fbm(uv * vec2(1.0, 1.0) + vec2(n * 0.2, 0.0), vec2(6.0, 22.0), 4);
    vec4 cr = voro(uv + (vec2(n, fbm(uv + 0.6, vec2(6.0), 4)) - 0.5) * 0.14, vec2(3.0), 1.0);
    float crack = (1.0 - smoothstep(0.0, 0.007, cr.y - cr.x)) * smoothstep(0.52, 0.6, n);
    s.h = 0.45 * n + 0.25 * sweep + 0.3 * fine - 0.4 * crack;
    s.col = vec3(0.84, 0.82, 0.785) * (0.80 + 0.3 * n + 0.08 * (fine - 0.5));
    s.col *= 1.0 - vec3(0.10, 0.13, 0.18) * smoothstep(0.5, 0.85, fbm(uv + 0.27, vec2(5.0, 2.0), 5));
    s.col *= 1.0 - 0.4 * crack;
    s.r = 0.88;
  }
#elif KIND == 5
  {
    // Weathered timber, grain along u (neutral, tinted)
    float warp = fbm(uv, vec2(2.0, 5.0), 4);
    vec2 g = vec2(uv.x, uv.y + (warp - 0.5) * 0.09);
    float rings = fbm(g, vec2(2.0, 34.0), 5);
    float fibre = fbm(g + 0.3, vec2(5.0, 150.0), 4);
    float knotD = length((fract(uv * vec2(1.0, 2.0) + vec2(0.3, 0.2)) - 0.5) * vec2(1.6, 1.0));
    float knot = smoothstep(0.07, 0.0, knotD);
    float split = smoothstep(0.60, 0.70, fbm(g + 0.8, vec2(2.0, 46.0), 3)) * 0.6;
    s.h = 0.55 * rings + 0.35 * fibre - 0.55 * split - 0.2 * knot;
    s.col = mix(vec3(0.52, 0.47, 0.42), vec3(0.98, 0.94, 0.88), rings * 0.7 + fibre * 0.4);
    s.col *= 1.0 - 0.55 * split;
    s.col = mix(s.col, vec3(0.24, 0.16, 0.11), knot * 0.8);
    s.r = 0.72 + 0.2 * fibre;
    s.ao = 1.0 - 0.45 * split;
  }
#elif KIND == 6
  {
    // Random rubble wall (neutral, tinted)
    vec2 q = uv + (vec2(fbm(uv, vec2(8.0), 4), fbm(uv + 0.5, vec2(8.0), 4)) - 0.5) * 0.05;
    vec4 v = voro(q, vec2(7.0, 9.0), 0.85);
    float e = v.y - v.x;
    float face = smoothstep(0.03, 0.14, e);
    float n = fbm(uv, vec2(16.0), 6);
    float id = h1(v.zw, vec2(61.0));
    s.h = face * (0.5 + 0.3 * smoothstep(0.05, 0.4, e) + 0.2 * n) + (1.0 - face) * 0.1;
    vec3 st = mix(vec3(0.50, 0.47, 0.43), vec3(0.86, 0.82, 0.75), id) * (0.7 + 0.5 * n);
    st = mix(st, vec3(0.55, 0.60, 0.42), smoothstep(0.58, 0.75, fbm(uv + 0.33, vec2(7.0), 5)) * 0.35);
    s.col = mix(vec3(0.36, 0.33, 0.29) * (0.7 + 0.6 * n), st, face);
    s.r = 0.86;
    s.ao = mix(0.45, 1.0, smoothstep(0.0, 0.2, e));
  }
#elif KIND == 7
  {
    // Fired clay scale tiles, 4 x 4 per tile, each course lapping the one below (neutral, tinted)
    vec2 grid = vec2(4.0, 4.0);
    float best = -1.0;
    float shade = 0.0;
    float id = 0.0;
    float edge = 0.0;
    for (int k = 0; k < 2; k++) {
      float row = floor((1.0 - uv.y) * grid.y) - float(k) + 1.0;
      float rowId = mod(row, grid.y);
      float shift = mod(rowId, 2.0) * 0.5;
      float cx = uv.x * grid.x - shift;
      float ci = floor(cx);
      vec2 l = vec2(fract(cx) - 0.5, (1.0 - uv.y) * grid.y - (row - 1.0));
      // l.y runs from 0 (hidden top) to 2 (rounded lower lip)
      float lip = 1.62 + 0.36 * sqrt(max(0.0, 1.0 - 4.0 * l.x * l.x * 0.96));
      float inside = step(l.y, lip) * step(-0.01, l.y);
      float rid = h1(vec2(mod(ci, grid.x), rowId), vec2(53.0));
      float hh = 0.18 + 0.36 * l.y + 0.1 * (rid - 0.5) + 0.06 * (1.0 - 4.0 * l.x * l.x);
      if (inside > 0.5 && hh > best) {
        best = hh;
        id = rid;
        edge = min(lip - l.y, 0.5 - abs(l.x));
        shade = l.y;
      }
    }
    float n = fbm(uv, vec2(18.0), 6);
    float fine = fbm(uv + 0.6, vec2(70.0), 3);
    s.h = max(best, 0.05) + 0.1 * n + 0.04 * fine;
    s.col = mix(vec3(0.60, 0.56, 0.53), vec3(1.0, 0.95, 0.90), id) * (0.72 + 0.45 * n);
    s.col = mix(s.col, vec3(0.50, 0.52, 0.44), smoothstep(0.62, 0.8, fbm(uv + 0.45, vec2(6.0), 5)) * 0.5);
    s.col *= 0.82 + 0.18 * smoothstep(0.0, 0.05, edge);
    s.r = 0.74 + 0.16 * fine;
    s.ao = mix(0.42, 1.0, smoothstep(0.75, 1.15, shade)) * (0.7 + 0.3 * smoothstep(0.0, 0.06, edge));
  }
#elif KIND == 8
  {
    // Furrowed bark, grain along v
    vec2 q = uv + vec2((fbm(uv, vec2(6.0, 2.0), 5) - 0.5) * 0.16, 0.0);
    vec4 v = voro(q, vec2(11.0, 3.0), 0.9);
    float e = smoothstep(0.02, 0.34, v.y - v.x);
    float n = fbm(uv, vec2(26.0, 9.0), 6);
    s.h = 0.7 * e + 0.3 * n;
    s.col = mix(vec3(0.045, 0.032, 0.022), vec3(0.245, 0.185, 0.13), e * (0.45 + 0.75 * n));
    s.col = mix(s.col, vec3(0.13, 0.17, 0.06), smoothstep(0.55, 0.75, fbm(uv + 0.5, vec2(4.0), 5)) * 0.4);
    s.r = 0.93;
    s.ao = 0.4 + 0.6 * e;
  }
#else
  {
    // Weathered boulder (neutral, tinted)
    float n = fbm(uv, vec2(5.0), 8);
    float rr = ridge(fbm(uv + 0.4, vec2(4.0), 6));
    float fine = fbm(uv + 0.2, vec2(60.0), 4);
    s.h = 0.55 * n + 0.3 * rr + 0.15 * fine;
    s.col = mix(vec3(0.38, 0.365, 0.34), vec3(0.80, 0.77, 0.72), n * 0.7 + fine * 0.35);
    s.col = mix(s.col, vec3(0.66, 0.66, 0.50), smoothstep(0.62, 0.72, fbm(uv + 0.77, vec2(11.0), 5)) * 0.55);
    s.r = 0.84;
    s.ao = 0.6 + 0.4 * smoothstep(0.2, 0.6, s.h);
  }
#endif
  return s;
}

void main() {
  Surf s = surface(vUv);
  outColor = vec4(max(s.col, vec3(0.0)), s.h);
  outOrm = vec4(clamp(s.ao, 0.0, 1.0), clamp(s.r, 0.04, 1.0), clamp(s.h, 0.0, 1.0), 1.0);
}
`;

/**
 * Final maps, 8 bits per channel: half the memory and bandwidth of the half-float bake they are made from.
 * Computed scans get their normals from the baked height; photos are normalised in brightness and hue.
 */
const PACK_FRAGMENT = /* glsl */ `
precision highp float;
in vec2 vUv;
layout( location = 0 ) out vec4 outAlbedo;
layout( location = 1 ) out vec4 outOrm;
layout( location = 2 ) out vec4 outNormal;
uniform sampler2D tColor;
uniform sampler2D tOrm;
#ifdef PHOTO
uniform sampler2D tNormal;
uniform float uLuma;
uniform float uNeutral;
uniform float uTurn;
uniform vec4 uGrade;
uniform float uContrast;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec2 uv = uTurn > 0.5 ? vec2(vUv.y, -vUv.x) : vUv;
  vec3 c = texture(tColor, uv).rgb;
  vec3 mean = max(textureLod(tColor, uv, 20.0).rgb, vec3(0.004));
  // Even out broad light and dark areas: they are what gives a repeating photo away
  float broad = luma(textureLod(tColor, uv, log2(float(textureSize(tColor, 0).x)) - 3.0).rgb) / luma(mean);
  c /= mix(1.0, broad, 0.6);
  float l = luma(c) / luma(mean);
  c *= pow(max(l, 0.02), uContrast - 1.0);
  l = pow(max(l, 0.02), uContrast);
  vec3 arm = texture(tOrm, uv).rgb;
  vec3 graded = c * uLuma / mix(vec3(luma(mean)), mean, uNeutral);
  graded = mix(graded, uGrade.rgb * (luma(graded) / luma(uGrade.rgb)), uGrade.a);
  outAlbedo = vec4(min(graded, vec3(1.0)), 1.0);
  outOrm = vec4(arm.r, arm.g, clamp(0.45 + 0.5 * (l - 1.0), 0.0, 1.0) * mix(0.5, 1.0, arm.r), 1.0);
  vec3 n = texture(tNormal, uv).xyz * 2.0 - 1.0;
  if (uTurn > 0.5) n.xy = vec2(-n.y, n.x);
  outNormal = vec4(normalize(n) * 0.5 + 0.5, 1.0);
}
#else
uniform float uTexel;
uniform float uRelief;
float height(vec2 o) { return textureLod(tColor, vUv + o, 0.0).a; }
void main() {
  float hx = height(vec2(uTexel, 0.0)) - height(vec2(-uTexel, 0.0));
  float hy = height(vec2(0.0, uTexel)) - height(vec2(0.0, -uTexel));
  outAlbedo = vec4(min(textureLod(tColor, vUv, 0.0).rgb, vec3(1.0)), 1.0);
  outOrm = textureLod(tOrm, vUv, 0.0);
  outNormal = vec4(normalize(vec3(-vec2(hx, hy) * uRelief / (2.0 * uTexel), 1.0)) * 0.5 + 0.5, 1.0);
}
#endif
`;

let bakeRenderer: THREE.WebGLRenderer | null = null;
let bakeSize = 1024;
const cache = new Map<UltraSurfaceKind, UltraSurfaceMaps>();

/** Must be called once before Ultra materials are requested; without it they fall back to flat colour. */
export function initUltraTextures(renderer: THREE.WebGLRenderer, compact: boolean): void {
  // Baked maps live in one GL context; a remounted game needs its own set.
  if (bakeRenderer !== renderer) {
    cache.clear();
    warmed = null;
  }
  bakeRenderer = renderer;
  bakeSize = compact ? 512 : 1024;
}

let warmed: { surfaces: Map<UltraSurfaceKind, THREE.ShaderMaterial>; pack: THREE.ShaderMaterial } | null = null;

function createSurfaceMaterial(kind: UltraSurfaceKind): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    glslVersion: THREE.GLSL3,
    defines: { KIND: KIND_INDEX[kind] },
    vertexShader: 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: BAKE_FRAGMENT
  });
}

function createPackMaterial(photo: boolean): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = { tColor: { value: null }, tOrm: { value: null } };
  const extra = photo ? ['tNormal', 'uLuma', 'uNeutral', 'uTurn', 'uGrade', 'uContrast'] : ['uTexel', 'uRelief'];
  extra.forEach(name => (uniforms[name] = { value: name === 'tNormal' ? null : 0 }));
  return new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    glslVersion: THREE.GLSL3,
    defines: photo ? { PHOTO: 1 } : {},
    uniforms,
    vertexShader: 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: PACK_FRAGMENT
  });
}

/** Albedo (sRGB), occlusion/roughness/height and normals, tiling and mipmapped. */
function createMapsTarget(size: number): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(size, size, {
    count: 3,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    anisotropy: 4
  });
  target.textures[0].colorSpace = THREE.SRGBColorSpace;
  return target;
}

function drawInto(renderer: THREE.WebGLRenderer, material: THREE.Material, target: THREE.WebGLRenderTarget): void {
  const previous = renderer.getRenderTarget();
  const quad = new FullScreenQuad(material);
  renderer.setRenderTarget(target);
  quad.render(renderer);
  renderer.setRenderTarget(previous);
  quad.dispose();
}

function storeMaps(kind: UltraSurfaceKind, target: THREE.WebGLRenderTarget, tile: number): UltraSurfaceMaps {
  const [albedo, orm, normal] = target.textures;
  const maps: UltraSurfaceMaps = { albedo, orm, normal, tile };
  cache.set(kind, maps);
  return maps;
}

function packPhoto(renderer: THREE.WebGLRenderer, kind: UltraSurfaceKind, photo: PhotoTextures, material: THREE.ShaderMaterial): void {
  const u = material.uniforms;
  u.tColor.value = photo.color;
  u.tOrm.value = photo.arm;
  u.tNormal.value = photo.normal;
  u.uLuma.value = photo.scan.luma;
  u.uNeutral.value = photo.scan.neutral ? 1 : 0;
  u.uTurn.value = photo.scan.turn ? 1 : 0;
  u.uContrast.value = photo.scan.contrast ?? 1;
  const grade = photo.scan.grade;
  u.uGrade.value = grade ? new THREE.Vector4(...grade.hue, grade.amount) : new THREE.Vector4(1, 1, 1, 0);
  const target = createMapsTarget(bakeSize);
  drawInto(renderer, material, target);
  storeMaps(kind, target, photo.scan.tile);
}

/** Compiles shaders on the driver's own threads; resolves when all are ready, without blocking a frame. */
export function compileInBackground(
  renderer: THREE.WebGLRenderer,
  materials: THREE.Material[],
  target: THREE.WebGLRenderTarget | null
): Promise<unknown> {
  const scene = new THREE.Scene();
  const plane = new THREE.PlaneGeometry(2, 2);
  materials.forEach(m => scene.add(new THREE.Mesh(plane, m)));
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  const done = renderer.compileAsync(scene, new THREE.OrthographicCamera());
  renderer.setRenderTarget(previous);
  return done.then(() => plane.dispose());
}

/** Prepares every surface over several frames so the game keeps running meanwhile. */
export async function prepareUltraSurfaces(nextFrame: () => Promise<void>): Promise<void> {
  const renderer = bakeRenderer;
  if (!renderer) return;
  const missing = (Object.keys(KIND_INDEX) as UltraSurfaceKind[]).filter(k => !cache.has(k));
  if (missing.length === 0) return;

  const photos = new Map<UltraSurfaceKind, PhotoTextures>();
  await Promise.all(missing.map(async kind => {
    const photo = await loadPhotoScan(kind);
    if (photo) photos.set(kind, photo);
  }));
  const kinds = missing.filter(k => !photos.has(k));
  const set = { surfaces: new Map(kinds.map(k => [k, createSurfaceMaterial(k)] as const)), pack: createPackMaterial(false) };
  const packPhotoMaterial = createPackMaterial(true);
  const release = () => {
    set.surfaces.forEach(m => m.dispose());
    set.pack.dispose();
    packPhotoMaterial.dispose();
    photos.forEach(p => [p.color, p.normal, p.arm].forEach(tex => tex.dispose()));
    if (warmed === set) warmed = null;
  };

  if (bakeRenderer === renderer) {
    const scanProbe = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, count: 2, depthBuffer: false });
    const mapsProbe = createMapsTarget(4);
    await Promise.all([
      compileInBackground(renderer, [...set.surfaces.values()], scanProbe),
      compileInBackground(renderer, photos.size > 0 ? [set.pack, packPhotoMaterial] : [set.pack], mapsProbe)
    ]);
    scanProbe.dispose();
    mapsProbe.dispose();
  }
  if (bakeRenderer === renderer) warmed = set;
  for (const kind of missing) {
    await nextFrame();
    if (bakeRenderer !== renderer) break;
    const photo = photos.get(kind);
    if (photo) packPhoto(renderer, kind, photo, packPhotoMaterial);
    else getUltraSurface(kind);
  }
  release();
}

export function getUltraSurface(kind: UltraSurfaceKind): UltraSurfaceMaps | null {
  const hit = cache.get(kind);
  if (hit) return hit;
  const renderer = bakeRenderer;
  if (!renderer) return null;

  const shared = warmed;
  const surfaceMaterial = shared?.surfaces.get(kind) ?? createSurfaceMaterial(kind);
  const packMaterial = shared?.pack ?? createPackMaterial(false);
  // Half float while baking: normals taken from an 8-bit height would show steps.
  const scan = new THREE.WebGLRenderTarget(bakeSize, bakeSize, {
    type: THREE.HalfFloatType,
    count: 2,
    depthBuffer: false,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping
  });
  drawInto(renderer, surfaceMaterial, scan);
  const u = packMaterial.uniforms;
  u.tColor.value = scan.textures[0];
  u.tOrm.value = scan.textures[1];
  u.uTexel.value = 1 / bakeSize;
  u.uRelief.value = RELIEF[kind] * (3 / TILE_SIZE[kind]);
  const target = createMapsTarget(bakeSize);
  drawInto(renderer, packMaterial, target);
  scan.dispose();
  if (!shared) {
    surfaceMaterial.dispose();
    packMaterial.dispose();
  }
  return storeMaps(kind, target, TILE_SIZE[kind]);
}

let grassTuft: THREE.CanvasTexture | null = null;

/** Real grass clump: many thin blades fanning out of one small root, darker inside, a few dry stems. */
export function getUltraGrassTuft(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (grassTuft) return grassTuft;
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  let seed = 4411;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 130; i++) {
    const front = i / 130;
    const spread = (rand() - 0.5) * 2;
    const rootX = S * 0.5 + spread * S * 0.13;
    const height = S * (0.4 + rand() * 0.52) * (1 - Math.abs(spread) * 0.3);
    const tipX = rootX + spread * S * (0.18 + rand() * 0.24) + (rand() - 0.5) * 30;
    const tipY = S - height;
    const midX = rootX + (tipX - rootX) * 0.3;
    const midY = S - height * 0.62;
    const w = 5 + rand() * 4;
    const dry = rand() < 0.12;
    const v = 0.55 + front * 0.45;
    const g = ctx.createLinearGradient(0, S, 0, tipY);
    const c = (r: number, gr: number, b: number) => `rgb(${Math.round(r * v)}, ${Math.round(gr * v)}, ${Math.round(b * v)})`;
    g.addColorStop(0, c(58, 72, 34));
    g.addColorStop(0.45, dry ? c(168, 152, 92) : c(104, 142, 56));
    g.addColorStop(1, dry ? c(214, 196, 132) : c(164, 194, 92));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(rootX - w * 0.5, S);
    ctx.quadraticCurveTo(midX - w * 0.55, midY, tipX, tipY);
    ctx.quadraticCurveTo(midX + w * 0.55, midY, rootX + w * 0.5, S);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  grassTuft = tex;
  return tex;
}

let foliageAtlas: THREE.CanvasTexture | null = null;

/**
 * Photographic-looking foliage with the same four cells as the cartoon atlas (dense fill, leaf spray,
 * blossom spray, needle bough), so the premium mode can swap art without touching geometry.
 */
export function getUltraFoliageAtlas(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (foliageAtlas) return foliageAtlas;
  const S = 1024;
  const H = S / 2;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  let seed = 20261;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const tone = (v: number, warm: number) =>
    `rgb(${Math.round(v * (0.94 + warm * 0.12))}, ${Math.round(v)}, ${Math.round(v * (0.86 - warm * 0.12))})`;

  const leaf = (x: number, y: number, len: number, ang: number, v: number) => {
    const w = len * (0.24 + rand() * 0.1);
    const warm = rand();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    // Each half of the blade catches the light differently, split by the midrib.
    [1, -1].forEach(side => {
      ctx.fillStyle = tone(v * (side > 0 ? 1.08 : 0.86), warm);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(len * 0.25, side * w * 1.15, len * 0.65, side * w, len, 0);
      ctx.lineTo(0, 0);
      ctx.fill();
    });
    ctx.strokeStyle = tone(Math.min(255, v * 1.28), warm);
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len * 0.94, 0);
    ctx.stroke();
    ctx.restore();
  };
  const spray = (ox: number, oy: number, count: number, len: number, lo: number, hi: number, radius: number) => {
    for (let i = 0; i < count; i++) {
      const depth = i / count;
      const a = rand() * Math.PI * 2;
      const r = Math.pow(rand(), 0.62) * radius * (0.82 + 0.18 * Math.sin(a * 5 + ox));
      const x = ox + H * 0.5 + Math.cos(a) * r * H;
      const y = oy + H * 0.5 + Math.sin(a) * r * H * 0.94;
      const light = lo + (hi - lo) * Math.pow(depth, 1.25) * (0.72 + 0.28 * (1 - (y - oy) / H));
      leaf(x, y, len * (0.7 + rand() * 0.55), a + (rand() - 0.5) * 1.7, light * (0.82 + rand() * 0.3));
    }
  };
  const inCell = (ox: number, oy: number, draw: () => void) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox + 3, oy + 3, H - 6, H - 6);
    ctx.clip();
    draw();
    ctx.restore();
  };

  // Dense fill: the shaded inside of a crown
  ctx.fillStyle = '#2B2F22';
  ctx.fillRect(0, 0, H, H);
  inCell(0, 0, () => {
    for (let i = 0; i < 900; i++) leaf(rand() * H, rand() * H, 22 + rand() * 16, rand() * Math.PI * 2, 46 + (i / 900) * 84 * (0.7 + rand() * 0.5));
  });
  // Leaf spray
  inCell(H, 0, () => {
    ctx.strokeStyle = '#4A3A28';
    ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rand();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(H * 1.5, H * 0.5);
      ctx.quadraticCurveTo(H * (1.5 + Math.cos(a) * 0.15), H * (0.5 + Math.sin(a) * 0.18), H * (1.5 + Math.cos(a) * 0.38), H * (0.5 + Math.sin(a) * 0.38));
      ctx.stroke();
    }
    spray(H, 0, 520, 38, 78, 236, 0.42);
  });
  // Blossom spray
  inCell(0, H, () => {
    spray(0, H, 170, 32, 70, 170, 0.4);
    for (let i = 0; i < 175; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.pow(rand(), 0.6) * 0.41 * H;
      const x = H * 0.5 + Math.cos(a) * r;
      const y = H * 1.5 + Math.sin(a) * r * 0.94;
      const s = 9 + rand() * 7;
      const v = 178 + (i / 175) * 74;
      const spin = rand() * 6;
      for (let k = 0; k < 5; k++) {
        const pa = spin + (k / 5) * Math.PI * 2;
        const g = ctx.createRadialGradient(x, y, 1, x, y, s * 1.5);
        g.addColorStop(0, `rgb(${v - 34}, ${v - 62}, ${v - 48})`);
        g.addColorStop(1, `rgb(${v}, ${v - 5}, ${v - 2})`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(pa) * s * 0.75, y + Math.sin(pa) * s * 0.75, s * 0.72, s * 0.52, pa, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#C9A24A';
      ctx.beginPath();
      ctx.arc(x, y, s * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  // Needle bough: twigs fanning downwards, thousands of fine needles
  inCell(H, H, () => {
    const twig = (x0: number, y0: number, a: number, len: number, level: number) => {
      const x1 = x0 + Math.cos(a) * len;
      const y1 = y0 + Math.sin(a) * len;
      ctx.strokeStyle = '#4B3826';
      ctx.lineWidth = level === 0 ? 5 : 2.4;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      const n = Math.round(len * 0.9);
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const px = x0 + (x1 - x0) * t;
        const py = y0 + (y1 - y0) * t;
        [-1, 1].forEach(side => {
          const na = a + side * (0.5 + rand() * 0.55);
          const nl = (24 + rand() * 12) * (1 - t * 0.35);
          ctx.strokeStyle = tone(70 + rand() * 90 + t * 72, rand() * 0.6);
          ctx.lineWidth = 1.7;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + Math.cos(na) * nl, py + Math.sin(na) * nl);
          ctx.stroke();
        });
      }
      if (level < 1) {
        for (let k = 1; k <= 4; k++) {
          const t = k / 5;
          [-1, 1].forEach(side => twig(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, a + side * 0.72, len * 0.42 * (1.15 - t * 0.5), level + 1));
        }
      }
    };
    [-0.78, -0.4, 0, 0.4, 0.78].forEach(o => twig(H * 1.5 + o * 30, H * 1.12, Math.PI / 2 + o * -0.95, H * (0.7 - Math.abs(o) * 0.12), 0));
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  foliageAtlas = tex;
  return tex;
}
