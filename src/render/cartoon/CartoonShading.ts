import * as THREE from 'three';

/** Shared clock for every GPU-animated cartoon material. Written once per frame by `ThreeGameScene`. */
export const cartoonUniforms = {
  uTime: { value: 0 }
};

let shaderChunksInstalled = false;

/**
 * Two small overrides of three.js' built-in shader chunks, applied before any material compiles:
 *  - `gradientmap_pars_fragment`: three only reads the red channel of a toon ramp. Reading RGB lets the
 *    ramp carry a cool tint in its shadow band, which is what gives cel shading its depth.
 *  - `tonemapping_fragment`: a light saturation + contrast grade done in-material, so the default quality
 *    mode gets a finished look without a full-screen pass. (Off-screen passes skip it: no TONE_MAPPING.)
 */
export function installCartoonShaderChunks(): void {
  if (shaderChunksInstalled) return;
  shaderChunksInstalled = true;

  const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
  chunks.gradientmap_pars_fragment = /* glsl */ `
#ifdef USE_GRADIENTMAP
	uniform sampler2D gradientMap;
#endif
vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
	float dotNL = dot( normal, lightDirection );
	vec2 coord = vec2( dotNL * 0.5 + 0.5, 0.5 );
	#ifdef USE_GRADIENTMAP
		return texture2D( gradientMap, coord ).rgb;
	#else
		return vec3( smoothstep( 0.35, 0.75, coord.x ) );
	#endif
}
`;
  // Shadow filtering takes about twenty texture reads per pixel, yet only edges need them. Four probes first
  // decide whether a pixel is plainly lit or plainly shaded; the full filter runs on what is left.
  const shadowHead = 'if ( frustumTest ) {';
  const shadowTap = 'unpackRGBAToDepth( texture2D( depths, uv ) )';
  const shadowChunk = chunks.shadowmap_pars_fragment;
  const directional = shadowChunk.indexOf(shadowHead);
  const tail = shadowChunk.lastIndexOf('#endif', shadowChunk.indexOf('return mix( 1.0, shadow, shadowIntensity )', directional));
  if (directional > 0 && tail > directional && shadowChunk.includes(shadowTap)) {
    chunks.shadowmap_pars_fragment = (
      shadowChunk.slice(0, directional) +
      `if ( frustumTest ) {
			vec2 probe = max( 1.6, shadowRadius ) / shadowMapSize;
			float lit = texture2DCompare( shadowMap, shadowCoord.xy + probe, shadowCoord.z )
				+ texture2DCompare( shadowMap, shadowCoord.xy - probe, shadowCoord.z )
				+ texture2DCompare( shadowMap, shadowCoord.xy + vec2( probe.x, - probe.y ), shadowCoord.z )
				+ texture2DCompare( shadowMap, shadowCoord.xy + vec2( - probe.x, probe.y ), shadowCoord.z );
			if ( lit < 0.5 || lit > 3.5 ) {
				shadow = lit * 0.25;
			} else {
` +
      shadowChunk.slice(directional + shadowHead.length, tail) +
      '#endif\n			}\n' +
      shadowChunk.slice(tail + '#endif'.length)
    ).replace(shadowTap, 'unpackRGBAToDepth( textureLod( depths, uv, 0.0 ) )');
  }
  chunks.tonemapping_fragment = /* glsl */ `
#if defined( TONE_MAPPING )
	gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
	{
		vec3 cg = clamp( gl_FragColor.rgb, 0.0, 1.0 );
		cg = mix( vec3( dot( cg, vec3( 0.2126, 0.7152, 0.0722 ) ) ), cg, 0.90 );
		cg = clamp( cg, 0.0, 1.0 );
		gl_FragColor.rgb = mix( cg, cg * cg * ( 3.0 - 2.0 * cg ), 0.03 );
	}
#endif
`;
}

/**
 * Builds the cel ramp: a cool lavender shadow band, a warm midtone and a sunlit band, joined by short
 * soft steps (linear filtering) so curved surfaces read as cartoon volumes without aliased band edges.
 */
export function buildCartoonRampTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * 4);
  const shadow = [0.44, 0.42, 0.6];
  const mid = [0.76, 0.7, 0.72];
  const lit = [0.94, 0.92, 0.88];
  const peak = [1, 1, 1];
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i < size; i++) {
    const x = i / (size - 1); // half-Lambert: 0.5 = terminator
    const toMid = smooth(0.44, 0.58, x);
    const toLit = smooth(0.64, 0.74, x);
    const toPeak = smooth(0.84, 0.92, x);
    for (let c = 0; c < 3; c++) {
      let v = shadow[c] + (mid[c] - shadow[c]) * toMid;
      v += (lit[c] - v) * toLit;
      v += (peak[c] - v) * toPeak;
      data[i * 4 + c] = Math.round(v * 255);
    }
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * GPU idle "breathing" for parked vehicles. Each car squashes and stretches around its wheels with its own
 * phase, so the whole lot feels alive while instance matrices stay untouched (no per-frame uploads).
 */
export const CART_IDLE_VERTEX_CHUNK = /* glsl */ `#include <begin_vertex>
	#ifdef USE_INSTANCING
	{
		float idlePhase = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;
		float idleBreath = sin( uTime * 3.1 + idlePhase );
		float idleSway = sin( uTime * 1.55 + idlePhase * 0.7 );
		float bodyLift = max( position.y - 0.26, 0.0 );
		transformed.y += bodyLift * idleBreath * 0.034;
		transformed.xz *= 1.0 - idleBreath * 0.012 * step( 0.001, bodyLift );
		transformed.z += bodyLift * idleSway * 0.022;
	}
	#endif`;

/**
 * Lights grass blades like the ground they grow from. Double-sided cards otherwise flip their normals on
 * back faces, which drops half of every tuft into full shadow and reads as black spikes.
 */
export const GRASS_UP_NORMAL_CHUNK = /* glsl */ `#include <normal_fragment_maps>
	normal = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );`;

/** Soft drifting cloud shadows, shared by every ground material so they line up across surfaces. */
export const CLOUD_SHADOW_GLSL = /* glsl */ `
float cartoonCloudShade( vec2 p, float t ) {
	vec2 q = p * 0.115 + vec2( -t * 0.055, t * 0.018 );
	float n = sin( q.x * 1.7 + sin( q.y * 1.9 ) * 1.2 ) * cos( q.y * 1.4 - sin( q.x * 0.9 ) * 1.1 );
	return smoothstep( 0.42, 0.72, n );
}
`;

export function applyGroundCloudShadow(
  mat: THREE.Material,
  cacheTag: string,
  strength: number
): void {
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = cartoonUniforms.uTime;
    shader.vertexShader =
      'varying vec3 vCloudWorld;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vCloudWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;'
      );
    shader.fragmentShader =
      `uniform float uTime;\nvarying vec3 vCloudWorld;\n${CLOUD_SHADOW_GLSL}\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
	diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( ${(1 - strength).toFixed(3)}, ${(1 - strength * 0.92).toFixed(3)}, ${(1 - strength * 0.62).toFixed(3)} ), cartoonCloudShade( vCloudWorld.xz, uTime ) );`
      );
  };
  mat.customProgramCacheKey = () => `${cacheTag}-cloud-${strength.toFixed(2)}`;
}

/**
 * Welds bit-identical vertices of a non-indexed geometry into an indexed one. The rendered result is the
 * same; the GPU just stops shading duplicate vertices (roughly half of them in our merged models).
 */
export function weldGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geo.index || !geo.attributes.position) return geo;
  const names = Object.keys(geo.attributes);
  const count = geo.attributes.position.count;
  const views: Array<{ name: string; bits: Uint32Array; src: Float32Array; size: number }> = [];
  for (const name of names) {
    const attr = geo.attributes[name];
    if (!(attr instanceof THREE.BufferAttribute) || !(attr.array instanceof Float32Array)) return geo;
    if (attr.count !== count) return geo;
    const src = attr.array;
    views.push({
      name,
      src,
      bits: new Uint32Array(src.buffer, src.byteOffset, src.length),
      size: attr.itemSize
    });
  }

  let tableSize = 1;
  while (tableSize < count * 2) tableSize <<= 1;
  const mask = tableSize - 1;
  const table = new Int32Array(tableSize).fill(-1);
  const remap = new Uint32Array(count);
  const kept = new Uint32Array(count);
  let unique = 0;

  for (let v = 0; v < count; v++) {
    let h = 2166136261;
    for (let a = 0; a < views.length; a++) {
      const { bits, size } = views[a];
      for (let k = 0; k < size; k++) {
        h = Math.imul(h ^ bits[v * size + k], 16777619);
        h ^= h >>> 15;
      }
    }
    let slot = h & mask;
    for (;;) {
      const candidate = table[slot];
      if (candidate === -1) {
        table[slot] = unique;
        kept[unique] = v;
        remap[v] = unique++;
        break;
      }
      const other = kept[candidate];
      let same = true;
      for (let a = 0; a < views.length && same; a++) {
        const { bits, size } = views[a];
        for (let k = 0; k < size; k++) {
          if (bits[v * size + k] !== bits[other * size + k]) {
            same = false;
            break;
          }
        }
      }
      if (same) {
        remap[v] = candidate;
        break;
      }
      slot = (slot + 1) & mask;
    }
  }
  if (unique > count * 0.94) return geo;

  const out = new THREE.BufferGeometry();
  for (const { name, src, size } of views) {
    const dst = new Float32Array(unique * size);
    for (let i = 0; i < unique; i++) {
      const from = kept[i] * size;
      for (let k = 0; k < size; k++) dst[i * size + k] = src[from + k];
    }
    out.setAttribute(name, new THREE.BufferAttribute(dst, size));
  }
  out.setIndex(new THREE.BufferAttribute(unique < 65535 ? new Uint16Array(remap) : remap, 1));
  out.userData = geo.userData;
  if (geo.boundingSphere) out.boundingSphere = geo.boundingSphere.clone();
  if (geo.boundingBox) out.boundingBox = geo.boundingBox.clone();
  return out;
}

/**
 * Drops triangles that face the ground from a non-indexed geometry. Only for models that are always seen
 * from above and never drawn into the shadow map (which renders back faces).
 */
export function cullDownwardTriangles(geo: THREE.BufferGeometry, limit = -0.55): THREE.BufferGeometry {
  if (geo.index || !geo.attributes.normal) return geo;
  const normal = geo.attributes.normal;
  const position = geo.attributes.position;
  const keep: number[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let v = 0; v < normal.count; v += 3) {
    if (normal.getY(v) < limit && normal.getY(v + 1) < limit && normal.getY(v + 2) < limit) {
      a.fromBufferAttribute(position, v);
      b.fromBufferAttribute(position, v + 1).sub(a);
      c.fromBufferAttribute(position, v + 2).sub(a);
      b.cross(c).normalize();
      if (b.y < limit) continue;
    }
    keep.push(v);
  }
  if (keep.length * 3 === normal.count) return geo;
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(geo.attributes)) {
    const size = attr.itemSize;
    const src = attr.array;
    const dst = new Float32Array(keep.length * 3 * size);
    keep.forEach((v, i) => {
      for (let k = 0; k < 3 * size; k++) dst[i * 3 * size + k] = src[v * size + k];
    });
    out.setAttribute(name, new THREE.BufferAttribute(dst, size));
  }
  out.computeBoundingSphere();
  return out;
}

/** Welds every mesh geometry below `root`, keeping geometry shared between meshes shared. */
export function weldGroupGeometry(root: THREE.Object3D): void {
  const done = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  root.traverse(obj => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    let welded = done.get(mesh.geometry);
    if (!welded) {
      welded = weldGeometry(mesh.geometry);
      done.set(mesh.geometry, welded);
    }
    mesh.geometry = welded;
  });
}
