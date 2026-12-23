import * as THREE from 'three';
import { CART_IDLE_VERTEX_CHUNK, cartoonUniforms } from '../cartoon/CartoonShading';
import { UltraSurfaceKind, getUltraSurface } from './UltraTextures';

/** How a surface combines its scanned colour with the storybook vertex colour underneath. */
interface SurfaceLook {
  /** 'own' keeps the scanned colour and only leans towards the tint; 'tint' multiplies a neutral scan. */
  mode: 'own' | 'tint';
  /** own: how far the hue leans to the tint. tint: saturation kept from the tint. */
  amount: number;
  /** Albedo multiplier. */
  gain: number;
  normal: number;
  env: number;
}

const LOOKS: Record<UltraSurfaceKind, SurfaceLook> = {
  slabs: { mode: 'own', amount: 0.22, gain: 0.98, normal: 0.55, env: 0.9 },
  setts: { mode: 'own', amount: 0.34, gain: 1.3, normal: 0.55, env: 0.9 },
  turf: { mode: 'own', amount: 0.34, gain: 1.85, normal: 0.6, env: 0.7 },
  gravel: { mode: 'own', amount: 0.3, gain: 1.15, normal: 0.6, env: 0.8 },
  plaster: { mode: 'tint', amount: 0.86, gain: 1.06, normal: 1.0, env: 0.8 },
  wood: { mode: 'tint', amount: 0.86, gain: 0.86, normal: 1.0, env: 0.8 },
  fieldstone: { mode: 'tint', amount: 0.55, gain: 0.95, normal: 1.0, env: 0.8 },
  tiles: { mode: 'tint', amount: 0.98, gain: 0.88, normal: 1.0, env: 0.8 },
  bark: { mode: 'own', amount: 0.0, gain: 1.45, normal: 1.2, env: 0.6 },
  rock: { mode: 'tint', amount: 0.35, gain: 0.66, normal: 1.0, env: 0.8 }
};

/**
 * Skylight for matte materials. Looking it up in the reflection map costs a dozen texture reads per pixel for
 * a result this smooth; two colours blended by direction look the same on stone, wood, leaves and fur.
 * Cars keep the real map.
 */
export function useAnalyticSky(mat: THREE.MeshStandardMaterial): void {
  const compile = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    compile.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <lights_fragment_maps>',
        `#if defined( RE_IndirectDiffuse ) && defined( USE_ENVMAP )
	{
		vec3 skyN = inverseTransformDirection( geometryNormal, viewMatrix );
		vec3 skyR = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix );
		iblIrradiance += PI * ultraSky( skyN ) * envMapIntensity;
		radiance += ultraSky( skyR ) * envMapIntensity;
	}
	#endif`
      )
      .replace(
        'void main() {',
        `vec3 ultraSky( vec3 d ) {
	float t = clamp( d.y * 0.5 + 0.5, 0.0, 1.0 );
	return mix( vec3( 0.25, 0.23, 0.18 ), vec3( 0.66, 0.76, 0.92 ), t * t * ( 3.0 - 2.0 * t ) );
}
void main() {`
      );
  };
  mat.customProgramCacheKey = () => `${key}|sky`;
}

const COMBINE_GLSL = /* glsl */ `
float uLuma( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
float uSat( vec3 c ) { float hi = max( c.r, max( c.g, c.b ) ); return ( hi - min( c.r, min( c.g, c.b ) ) ) / max( hi, 0.01 ); }
vec3 ultraOwn( vec3 scan, vec3 tint, float lean, float gain ) {
	float l = max( uLuma( tint ), 0.02 );
	return scan * gain * mix( vec3( 1.0 ), clamp( tint / l, 0.0, 2.6 ), lean );
}
vec3 ultraTint( vec3 scan, vec3 tint, float sat, float gain ) {
	return scan * mix( vec3( uLuma( tint ) ), tint, sat ) * gain;
}
`;

/**
 * Realistic material projected from world space along each face's dominant axis, so merged boxes, terrain and
 * instanced props all get correctly scaled, unstretched detail without authored UVs.
 */
export function createUltraSurfaceMaterial(std: THREE.MeshToonMaterial, kind: UltraSurfaceKind): THREE.MeshStandardMaterial {
  const look = LOOKS[kind];
  const mat = new THREE.MeshStandardMaterial({
    color: std.map && !std.vertexColors ? 0xffffff : std.color.clone(),
    vertexColors: std.vertexColors,
    roughness: 1,
    metalness: 0,
    envMapIntensity: look.env
  });
  const maps = getUltraSurface(kind);
  if (!maps) return mat;
  const ground = kind === 'slabs' || kind === 'setts' || kind === 'turf';
  const perUnit = (1 / maps.tile).toFixed(5);

  mat.onBeforeCompile = shader => {
    shader.uniforms.uAlb = { value: maps.albedo };
    shader.uniforms.uNrm = { value: maps.normal };
    shader.uniforms.uOrm = { value: maps.orm };
    shader.vertexShader =
      'varying vec3 vUPos;\nvarying vec3 vUNor;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
	{
		vec4 uwp = vec4( transformed, 1.0 );
		vec3 uwn = objectNormal;
		#ifdef USE_INSTANCING
			uwp = instanceMatrix * uwp;
			uwn = mat3( instanceMatrix ) * uwn;
		#endif
		vUPos = ( modelMatrix * uwp ).xyz;
		vUNor = mat3( modelMatrix ) * uwn;
	}`
      );
    shader.fragmentShader =
      `uniform sampler2D uAlb;\nuniform sampler2D uNrm;\nuniform sampler2D uOrm;\nvarying vec3 vUPos;\nvarying vec3 vUNor;\n${COMBINE_GLSL}` +
      shader.fragmentShader
        .replace('#include <map_fragment>', '')
        .replace(
          '#include <color_fragment>',
          `
	vec3 uAxis = abs( normalize( vUNor ) );
	${
    ground
      ? `// Ground is always seen from above: one projection, and the GPU's own (much cheaper) derivatives
	const int uFace = 0;
	vec2 uUv = vUPos.xz * vec2( 1.0, -1.0 ) * ${perUnit};
	vec3 uScan = texture2D( uAlb, uUv ).rgb;
	vec3 uOrmV = texture2D( uOrm, uUv ).rgb;
	vec3 uNt = texture2D( uNrm, uUv ).xyz * 2.0 - 1.0;`
      : `int uFace = uAxis.y > 0.62 ? 0 : ( uAxis.x > uAxis.z ? 1 : 2 );
	vec2 uUv = ( uFace == 0 ? vUPos.xz * vec2( 1.0, -1.0 ) : uFace == 1 ? vUPos.zy : vUPos.xy ) * ${perUnit};
	vec3 uDx = dFdx( vUPos );
	vec3 uDy = dFdy( vUPos );
	vec2 uGx = ( uFace == 0 ? uDx.xz * vec2( 1.0, -1.0 ) : uFace == 1 ? uDx.zy : uDx.xy ) * ${perUnit};
	vec2 uGy = ( uFace == 0 ? uDy.xz * vec2( 1.0, -1.0 ) : uFace == 1 ? uDy.zy : uDy.xy ) * ${perUnit};
	vec3 uScan = textureGrad( uAlb, uUv, uGx, uGy ).rgb;
	vec3 uOrmV = textureGrad( uOrm, uUv, uGx, uGy ).rgb;
	vec3 uNt = textureGrad( uNrm, uUv, uGx, uGy ).xyz * 2.0 - 1.0;`
  }
	${
    kind === 'turf'
      ? `// A second, turned and larger sample plus slow patches of dry and lush lawn hide the repeat.
	vec2 uUv2 = mat2( 0.8, 0.6, -0.6, 0.8 ) * uUv * 0.43 + 0.37;
	float uMixT = smoothstep( 0.35, 0.65, 0.5 + 0.5 * sin( vUPos.x * 0.83 + sin( vUPos.z * 0.61 ) * 1.7 ) * cos( vUPos.z * 0.71 - sin( vUPos.x * 0.47 ) * 1.3 ) );
	uScan = mix( uScan, texture2D( uAlb, uUv2 ).rgb * 1.06, uMixT * 0.55 );
	float uDry = 0.5 + 0.5 * sin( vUPos.x * 0.31 + 1.7 ) * sin( vUPos.z * 0.27 + sin( vUPos.x * 0.19 ) * 2.0 );
	uScan *= mix( vec3( 0.86, 0.96, 0.84 ), vec3( 1.22, 1.06, 0.92 ), uDry );`
      : ground
        ? `// Broad stains and sun-bleached areas, far larger than one tile
	float uWear = 0.5 + 0.5 * sin( vUPos.x * 0.57 + sin( vUPos.z * 0.43 ) * 1.9 ) * cos( vUPos.z * 0.49 - sin( vUPos.x * 0.37 ) * 1.5 );
	uScan *= 0.88 + 0.2 * uWear;`
        : ''
  }
	vec3 uTintC = diffuseColor.rgb;
	#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
		uTintC *= vColor;
	#endif
	diffuseColor.rgb = ${look.mode === 'own' ? 'ultraOwn' : 'ultraTint'}( uScan, uTintC, ${look.amount.toFixed(3)}, ${look.gain.toFixed(3)} );
	${
    kind === 'turf'
      ? `// Snow, sugar and sand worlds cover the lawn instead of dyeing it
	float uAlien = smoothstep( 0.0, 0.12, max( uTintC.r, uTintC.b ) - uTintC.g );
	diffuseColor.rgb = mix( diffuseColor.rgb, uTintC * ( 0.25 + 3.2 * uLuma( uScan ) ), uAlien * 0.8 );
	float uPale = smoothstep( 0.40, 0.68, min( uTintC.r, min( uTintC.g, uTintC.b ) ) );
	diffuseColor.rgb = mix( diffuseColor.rgb, uTintC * 0.8 * ( 0.7 + 1.6 * uLuma( uScan ) ), uPale );
	uNt = normalize( mix( uNt, vec3( 0.0, 0.0, 1.0 ), uPale * 0.6 ) );`
      : ''
  }
	${
    kind === 'gravel'
      ? `// Road paint: pure white or strongly coloured strips sit on top of the gravel, slightly worn
	float uPaint = max( smoothstep( 0.86, 0.94, min( uTintC.r, min( uTintC.g, uTintC.b ) ) ), smoothstep( 0.68, 0.76, uSat( uTintC ) ) );
	uPaint *= 1.0 - 0.55 * smoothstep( 0.62, 0.8, uOrmV.b );
	diffuseColor.rgb = mix( diffuseColor.rgb, uTintC * 0.66, uPaint );
	uNt = normalize( mix( uNt, vec3( 0.0, 0.0, 1.0 ), uPaint * 0.7 ) );`
      : ''
  }
	${
    kind === 'fieldstone'
      ? `// Painted or wooden parts share this bucket: calm the masonry on anything strongly coloured
	float uPainted = smoothstep( 0.40, 0.58, uSat( uTintC ) );
	diffuseColor.rgb = mix( diffuseColor.rgb, uTintC * ( 0.42 + 0.22 * uOrmV.b ), uPainted );
	uNt = normalize( mix( uNt, vec3( 0.0, 0.0, 1.0 ), uPainted * 0.85 ) );
	uOrmV.r = mix( uOrmV.r, 1.0, uPainted );`
      : ''
  }
	${
    kind === 'rock' || kind === 'fieldstone'
      ? `// Moss settles where rain sits
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.085, 0.125, 0.035 ) * ( 0.5 + uOrmV.b ), smoothstep( 0.72, 0.96, uAxis.y ) * smoothstep( 0.42, 0.6, uOrmV.b + 0.12 * sin( vUPos.x * 5.0 + vUPos.z * 3.7 ) ) * ${kind === 'rock' ? '0.7' : '0.3 * ( 1.0 - uPainted )'} );`
      : ''
  }
	${kind === 'plaster' ? '// Splash-back grime towards the ground\n	diffuseColor.rgb *= mix( vec3( 0.74, 0.70, 0.64 ), vec3( 1.0 ), smoothstep( 0.0, 0.75, vUPos.y - 0.05 ) );' : ''}`
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * uOrmV.g;')
        .replace(
          '#include <normal_fragment_maps>',
          `
	{
		vec3 wn = normalize( vUNor );
		vec3 wT = uFace == 1 ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 );
		vec3 wB = uFace == 0 ? vec3( 0.0, 0.0, -1.0 ) : vec3( 0.0, 1.0, 0.0 );
		vec3 bumped = normalize( wn * uNt.z + ( wT * uNt.x + wB * uNt.y ) * ${look.normal.toFixed(2)} );
		normal = normalize( ( viewMatrix * vec4( bumped, 0.0 ) ).xyz );
	}`
        )
        .replace(
          '#include <aomap_fragment>',
          `reflectedLight.indirectDiffuse *= uOrmV.r;
	reflectedLight.indirectSpecular *= uOrmV.r;
	reflectedLight.directDiffuse *= 0.55 + 0.45 * uOrmV.r;`
        );
  };
  mat.customProgramCacheKey = () => `ultra-surface-v5-${kind}-${maps.tile}`;
  return mat;
}

/** For parts that carry their own metre-scale UVs (planks along the grain, roof slabs). */
export function createUltraUvMaterial(kind: 'wood' | 'tiles'): THREE.MeshStandardMaterial {
  const look = LOOKS[kind];
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    envMapIntensity: look.env
  });
  const maps = getUltraSurface(kind);
  if (!maps) return mat;
  mat.map = maps.albedo;
  mat.normalMap = maps.normal;
  mat.roughnessMap = maps.orm;
  mat.onBeforeCompile = shader => {
    const scale = kind === 'tiles' ? 'vec2( 0.8333, 0.9259 )' : `vec2( ${(1 / maps.tile).toFixed(4)} )`;
    // Scale here rather than through texture.repeat: the maps are shared.
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
	vMapUv = uv * ${scale};
	vNormalMapUv = vMapUv;
	vRoughnessMapUv = vMapUv;`
    );
    shader.fragmentShader =
      COMBINE_GLSL +
      shader.fragmentShader
        .replace('#include <map_fragment>', 'vec3 uScan = texture2D( map, vMapUv ).rgb;\n	vec3 uOrmV = texture2D( roughnessMap, vRoughnessMapUv ).rgb;')
        .replace(
          '#include <color_fragment>',
          `vec3 uBase = diffuseColor.rgb * vColor;
	diffuseColor.rgb = ultraTint( uScan, uBase, ${look.amount.toFixed(3)}, ${look.gain.toFixed(3)} );
	${
    kind === 'wood'
      ? `// Green parts in the timber bucket are planted beds, not painted boards
	float uLeafy = smoothstep( 0.10, 0.22, uBase.g - max( uBase.r, uBase.b ) );
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.10, 0.155, 0.04 ) * ( 0.55 + 0.9 * uLuma( uScan ) ), uLeafy );`
      : ''
  }`
        )
        .replace(
          '#include <aomap_fragment>',
          `reflectedLight.indirectDiffuse *= uOrmV.r;
	reflectedLight.directDiffuse *= 0.55 + 0.45 * uOrmV.r;`
        );
  };
  mat.customProgramCacheKey = () => `ultra-uv-v4-${kind}-${maps.tile}`;
  return mat;
}

let carMaterial: THREE.MeshPhysicalMaterial | null = null;

/**
 * One physical material for whole vehicles. Parts announce what they are made of through `uv.x`
 * (see `CAR_PART` in CartoonCarBody): lacquered metal, chrome, glass, rubber, upholstery or lamps.
 */
export function getUltraCarMaterial(): THREE.MeshPhysicalMaterial {
  if (carMaterial) return carMaterial;
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.4,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.035,
    envMapIntensity: 1.15
  });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = cartoonUniforms.uTime;
    shader.vertexShader =
      'uniform float uTime;\nvarying float vPart;\nvarying vec3 vCarPos;\n#ifndef USE_UV\n#endif\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `${CART_IDLE_VERTEX_CHUNK}
	vPart = uv.x > 50.0 ? floor( uv.x - 99.5 ) : 0.0;
	vCarPos = position;
	// The drawn ink contour has no place in a photographic look: fold it away.
	if ( vPart > 8.5 ) transformed = vec3( 0.0, -5.0, 0.0 );`
      );
    shader.fragmentShader =
      `varying float vPart;
varying vec3 vCarPos;
float carHash( vec3 p ) { p = fract( p * vec3( 443.897, 441.423, 437.195 ) ); p += dot( p, p.yzx + 19.19 ); return fract( ( p.x + p.y ) * p.z ); }
` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
	int part = int( vPart + 0.5 );
	float pLum = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
	float pRough = 0.42;
	float pMetal = 0.0;
	float pCoat = 0.35;
	vec3 pGlow = vec3( 0.0 );
	if ( part == 1 ) {
		// Lacquered metallic paint: deep base colour, suspended flakes, thick clear coat
		vec3 deep = max( mix( vec3( pLum ), diffuseColor.rgb, 1.32 ), vec3( 0.0 ) );
		deep = pow( deep, vec3( 1.22 ) ) * 0.86;
		float flakeFade = 1.0 - smoothstep( 0.25, 0.9, length( fwidth( vCarPos ) ) * 160.0 );
		float flake = carHash( floor( vCarPos * 160.0 ) );
		diffuseColor.rgb = deep * ( 1.0 + ( flake - 0.5 ) * 0.5 * flakeFade );
		pRough = 0.36 - 0.12 * flake * flakeFade;
		pMetal = 0.32;
		pCoat = 1.0;
		// Road dust low on the sills
		float dust = smoothstep( 0.34, 0.1, vCarPos.y );
		diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.20, 0.17, 0.13 ), dust * 0.4 );
		pCoat *= 1.0 - dust * 0.8;
		pRough += dust * 0.4;
	} else if ( part == 2 ) {
		// Chrome trim up high, brushed alloy down at the wheels
		float alloy = step( vCarPos.y, 0.47 ) * step( 0.42, abs( vCarPos.z ) );
		diffuseColor.rgb = mix( vec3( 0.70, 0.705, 0.72 ), vec3( 0.82, 0.82, 0.80 ), alloy );
		pRough = mix( 0.12, 0.42, alloy );
		pMetal = mix( 1.0, 0.55, alloy );
		pCoat = 0.0;
	} else if ( part == 3 ) {
		diffuseColor.rgb = vec3( 0.018, 0.026, 0.03 );
		pRough = 0.03;
		pCoat = 1.0;
	} else if ( part == 4 ) {
		diffuseColor.rgb = vec3( 0.024, 0.024, 0.026 ) * ( 0.8 + 0.5 * carHash( floor( vCarPos * 60.0 ) ) );
		pRough = 0.88;
		pCoat = 0.0;
	} else if ( part == 5 ) {
		float weave = sin( vCarPos.x * 190.0 ) * sin( vCarPos.z * 190.0 );
		diffuseColor.rgb *= 0.44 + 0.06 * weave;
		pRough = 0.96;
		pCoat = 0.0;
	} else if ( part == 6 ) {
		diffuseColor.rgb = mix( vec3( pLum ), diffuseColor.rgb, 0.8 ) * 0.5;
		pRough = 0.46;
		pCoat = 0.12;
	} else if ( part == 7 ) {
		pGlow = diffuseColor.rgb * 0.35;
		diffuseColor.rgb *= 0.7;
		pRough = 0.08;
		pCoat = 1.0;
	} else {
		diffuseColor.rgb *= 0.86;
	}`
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pRough;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = pMetal;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += pGlow;')
        .replace(
          '#include <lights_physical_fragment>',
          `#include <lights_physical_fragment>
	material.clearcoat *= pCoat;`
        )
        .replace(
          '#include <aomap_fragment>',
          `{
		// Cabins and wheel arches see little sky
		float cavity = part == 2 ? 1.0 : part == 5 || part == 6 ? smoothstep( 0.16, 0.95, vCarPos.y ) * 0.6 + 0.4 : smoothstep( -0.02, 0.32, vCarPos.y ) * 0.55 + 0.45;
		reflectedLight.indirectDiffuse *= cavity;
		reflectedLight.indirectSpecular *= cavity;
	}`
        );
  };
  mat.customProgramCacheKey = () => 'ultra-car-v2';
  carMaterial = mat;
  return mat;
}

let carShadowMaterial: THREE.MeshBasicMaterial | null = null;

/** Sun shadow of a car: neutral, dark and crisp near the wheels, unlike the soft tinted storybook blob. */
export function getUltraCarShadowMaterial(): THREE.MeshBasicMaterial {
  if (carShadowMaterial) return carShadowMaterial;
  let map: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.filter = 'blur(5px)';
    ctx.fillStyle = 'rgba(10, 12, 18, 0.62)';
    ctx.beginPath();
    ctx.roundRect(22, 14, 212, 100, 34);
    ctx.fill();
    map = new THREE.CanvasTexture(canvas);
  }
  carShadowMaterial = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  return carShadowMaterial;
}

/** Sky, sun glow, clouds, a tree line and the ground, prefiltered for reflections and ambient light. */
export function buildUltraEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const scene = new THREE.Scene();
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      float hash( vec2 p ) { vec3 a = fract( vec3( p.xyx ) * 0.1031 ); a += dot( a, a.yzx + 33.33 ); return fract( ( a.x + a.y ) * a.z ); }
      float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
        return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + 1.0 ), f.x ), f.y ); }
      float fbm( vec2 p ) { float s = 0.0, a = 0.5; for ( int i = 0; i < 6; i++ ) { s += a * noise( p ); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
      void main() {
        vec3 d = normalize( vDir );
        vec3 sun = normalize( vec3( 15.0, 22.0, 14.0 ) );
        float up = max( d.y, 0.0 );
        vec3 sky = mix( vec3( 0.78, 0.86, 0.95 ), vec3( 0.16, 0.34, 0.74 ), pow( up, 0.55 ) );
        vec2 cp = d.xz / ( d.y + 0.22 );
        float cloud = smoothstep( 0.48, 0.78, fbm( cp * 1.3 + 3.0 ) ) * smoothstep( 0.02, 0.2, d.y );
        sky = mix( sky, vec3( 1.25, 1.2, 1.14 ), cloud * 0.85 );
        float s = max( dot( d, sun ), 0.0 );
        sky += vec3( 1.0, 0.86, 0.62 ) * ( pow( s, 24.0 ) * 0.8 + pow( s, 700.0 ) * 16.0 );
        vec3 ground = mix( vec3( 0.16, 0.17, 0.09 ), vec3( 0.26, 0.235, 0.2 ), smoothstep( 0.0, -0.5, d.y ) );
        vec3 col = d.y > 0.0 ? sky : ground;
        float az = atan( d.z, d.x );
        float trees = 0.09 + 0.10 * fbm( vec2( az * 6.0, 1.0 ) ) + 0.05 * noise( vec2( az * 40.0, 2.0 ) );
        col = mix( col, vec3( 0.045, 0.075, 0.03 ) * ( 0.6 + fbm( d.xy * 22.0 ) ), smoothstep( trees, trees - 0.02, d.y ) * smoothstep( -0.06, 0.0, d.y ) );
        gl_FragColor = vec4( col, 1.0 );
      }
    `
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 48, 32), material);
  scene.add(dome);
  const target = pmrem.fromScene(scene, 0);
  dome.geometry.dispose();
  material.dispose();
  pmrem.dispose();
  return target.texture;
}
