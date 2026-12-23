import * as THREE from 'three';
import { cartoonUniforms } from './CartoonShading';

export const PARTICLE_PUFF = 0;
export const PARTICLE_PETAL = 1;
export const PARTICLE_STAR = 2;
export type ParticleShape = typeof PARTICLE_PUFF | typeof PARTICLE_PETAL | typeof PARTICLE_STAR;

function tagged(geo: THREE.BufferGeometry, shape: ParticleShape): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count;
  g.setAttribute('aShape', new THREE.BufferAttribute(new Float32Array(n).fill(shape), 1));
  return g;
}

/**
 * Particle mesh holding three silhouettes (puff, petal, star). Each instance picks one through `iShape`;
 * the other two collapse to a point in the vertex shader, so every effect still costs one draw call.
 */
export function createParticleMesh(capacity: number): {
  mesh: THREE.InstancedMesh;
  shapes: THREE.InstancedBufferAttribute;
} {
  const puff = tagged(new THREE.IcosahedronGeometry(0.18, 1), PARTICLE_PUFF);

  const petalShape = new THREE.Shape();
  petalShape.moveTo(0, -0.2);
  petalShape.quadraticCurveTo(0.17, -0.04, 0.09, 0.16);
  petalShape.lineTo(0, 0.1);
  petalShape.lineTo(-0.09, 0.16);
  petalShape.quadraticCurveTo(-0.17, -0.04, 0, -0.2);
  const petal = tagged(new THREE.ShapeGeometry(petalShape, 3), PARTICLE_PETAL);

  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.24 : 0.11;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const star = tagged(new THREE.ShapeGeometry(starShape), PARTICLE_STAR);

  const pos: number[] = [];
  const shp: number[] = [];
  for (const g of [puff, petal, star]) {
    pos.push(...Array.from(g.attributes.position.array));
    shp.push(...Array.from(g.attributes.aShape.array));
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aShape', new THREE.Float32BufferAttribute(shp, 1));
  const shapes = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  shapes.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iShape', shapes);

  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = cartoonUniforms.uTime;
    shader.vertexShader =
      'uniform float uTime;\nattribute float aShape;\nattribute float iShape;\nvarying float vPartLight;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float keep = 1.0 - step( 0.5, abs( aShape - iShape ) );
         vPartLight = 0.90 + 0.16 * smoothstep( -0.12, 0.12, position.y );
         if ( iShape > 0.5 ) {
           // Flat confetti and petals tumble on two axes, each with its own phase.
           float ph = float( gl_InstanceID ) * 1.73;
           float a = uTime * ( 2.2 + fract( ph ) * 2.4 ) + ph;
           float b = uTime * 1.6 + ph * 2.1;
           float ca = cos( a ), sa = sin( a ), cb = cos( b ), sb = sin( b );
           transformed.xy = mat2( ca, sa, -sa, ca ) * transformed.xy;
           transformed.yz = mat2( cb, sb, -sb, cb ) * transformed.yz;
           vPartLight = 0.84 + 0.22 * abs( cb );
         }
         transformed *= keep;`
      );
    shader.fragmentShader =
      'varying float vPartLight;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n diffuseColor.rgb *= vPartLight;'
      );
  };
  mat.customProgramCacheKey = () => 'cartoon-particles-v1';

  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return { mesh, shapes };
}

const WING_FRAGMENT = /* glsl */ `
  varying vec4 vTint;
  void main() {
    gl_FragColor = vTint;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function buildButterflies(count: number): THREE.Mesh {
  // Two wings, each an upper and a lower lobe; x is the hinge distance used by the flap.
  const pos: number[] = [];
  const shade: number[] = [];
  const tri = (a: number[], b: number[], c: number[], s: number) => {
    pos.push(...a, ...b, ...c);
    shade.push(s, s, s);
  };
  for (const side of [-1, 1]) {
    tri([0, 0, 0.02], [side * 0.17, 0, 0.17], [side * 0.2, 0, 0.03], 1);
    tri([0, 0, 0.02], [side * 0.05, 0, 0.15], [side * 0.17, 0, 0.17], 1);
    tri([0, 0, 0.02], [side * 0.2, 0, 0.03], [side * 0.11, 0, -0.12], 0.84);
    tri([0, 0, 0.0], [side * 0.11, 0, -0.12], [side * 0.03, 0, -0.1], 0.84);
  }
  tri([-0.014, 0.01, -0.1], [0.014, 0.01, -0.1], [0, 0.01, 0.13], 0.12);

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1));
  const home = new Float32Array(count * 4);
  const tint = new Float32Array(count * 3);
  const palette = ['#FF8FB8', '#FFD54A', '#7CC8FF', '#C59BFF', '#FFFFFF', '#FFA562'];
  // Kept to the gardens around the courtyard so nothing flickers over the puzzle itself.
  const homes: Array<[number, number, number]> = [
    [-9.6, 0.9, -5.4], [9.5, 1.0, -3.4], [-9.9, 0.8, 1.6], [9.8, 0.9, 3.4], [-9.2, 0.9, 6.8], [9.4, 1.0, 8.4],
    [-5.2, 1.1, -13.9], [4.6, 1.2, -14.2], [0.4, 1.0, -11.3], [-3.6, 0.8, 11.0], [3.8, 0.8, 11.2], [0.2, 0.9, 11.4],
    [-7.8, 1.0, -9.4], [7.6, 1.0, -9.8]
  ];
  for (let i = 0; i < count; i++) {
    const [x, y, z] = homes[i % homes.length];
    home.set([x, y, z, i * 2.37], i * 4);
    new THREE.Color(palette[i % palette.length]).toArray(tint, i * 3);
  }
  geo.setAttribute('iHome', new THREE.InstancedBufferAttribute(home, 4));
  geo.setAttribute('iTint', new THREE.InstancedBufferAttribute(tint, 3));
  geo.instanceCount = count;

  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uTime: cartoonUniforms.uTime },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aShade;
      attribute vec4 iHome;
      attribute vec3 iTint;
      varying vec4 vTint;
      vec3 pathAt(float t, float ph) {
        return vec3(
          sin(t * 0.43 + ph) * 1.15 + sin(t * 0.97 + ph * 1.7) * 0.42,
          sin(t * 1.31 + ph) * 0.26 + abs(sin(t * 2.3 + ph)) * 0.12,
          cos(t * 0.37 + ph * 1.3) * 0.95 + sin(t * 0.83 + ph) * 0.36
        );
      }
      void main() {
        float ph = iHome.w;
        vec3 here = pathAt(uTime, ph);
        vec3 ahead = pathAt(uTime + 0.08, ph);
        vec2 dir = normalize(ahead.xz - here.xz + vec2(1e-4));
        // Bursts of flapping separated by short glides.
        float burst = 0.35 + 0.65 * smoothstep(-0.4, 0.5, sin(uTime * 1.1 + ph));
        float flap = (0.35 + 0.95 * abs(sin(uTime * 11.0 + ph * 3.0))) * burst;
        vec3 p = position;
        float w = abs(p.x);
        p.x = sign(p.x) * w * cos(flap);
        p.y += w * sin(flap);
        p *= 1.35;
        vec3 q = vec3(p.x * dir.y + p.z * dir.x, p.y, -p.x * dir.x + p.z * dir.y);
        vTint = vec4(iTint * aShade, 1.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(iHome.xyz + here + q, 1.0);
      }
    `,
    fragmentShader: WING_FRAGMENT
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

function buildBirds(count: number): THREE.Mesh {
  const pos: number[] = [];
  const shade: number[] = [];
  const tri = (a: number[], b: number[], c: number[], s: number) => {
    pos.push(...a, ...b, ...c);
    shade.push(s, s, s);
  };
  for (const side of [-1, 1]) {
    tri([0, 0, 0.16], [side * 0.34, 0, 0.1], [0, 0, -0.12], 1);
    tri([side * 0.34, 0, 0.1], [side * 0.7, 0, -0.1], [0, 0, -0.12], 0.93);
  }
  tri([-0.075, 0.03, 0.02], [0.075, 0.03, 0.02], [0, 0.03, 0.36], 0.98);
  tri([-0.075, 0.03, 0.02], [0, 0.03, -0.32], [0.075, 0.03, 0.02], 0.9);
  tri([-0.1, 0.02, -0.4], [0.1, 0.02, -0.4], [0, 0.03, -0.2], 0.84);

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1));
  // Every bird appears twice: once in the air and once as its flattened shadow on the ground.
  const slot = new Float32Array(count * 2 * 4);
  for (let i = 0; i < count; i++) {
    const rank = Math.ceil(i / 2);
    const lateral = (i % 2 === 0 ? 1 : -1) * rank * 0.95;
    for (let s = 0; s < 2; s++) slot.set([-rank * 0.9, lateral, i * 0.8, s], (i * 2 + s) * 4);
  }
  geo.setAttribute('iSlot', new THREE.InstancedBufferAttribute(slot, 4));
  geo.instanceCount = count * 2;

  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: cartoonUniforms.uTime },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aShade;
      attribute vec4 iSlot;
      varying vec4 vTint;
      void main() {
        const float SPAN = 118.0;
        float travel = uTime * 3.4;
        float lap = floor(travel / SPAN);
        float x = mod(travel, SPAN) - SPAN * 0.5 + iSlot.x;
        float lane = sin(lap * 2.4) * 7.0 - 1.5;
        float z = lane + iSlot.y + sin(uTime * 0.4) * 0.8;
        float flap = sin(uTime * 6.2 + iSlot.z) * (0.35 + 0.65 * smoothstep(-0.3, 0.4, sin(uTime * 0.7 + iSlot.z * 0.6)));
        vec3 p = position;
        float w = abs(p.x);
        p.y += w * flap * 0.62;
        p.x *= 1.0 - 0.18 * abs(flap);
        vec3 world = vec3(x + p.z, 7.4 + p.y + sin(uTime * 0.9 + iSlot.z) * 0.22, z - p.x);
        vTint = vec4(vec3(aShade) * vec3(1.0, 0.99, 0.97), 1.0);
        if (iSlot.w > 0.5) {
          world = vec3(world.x - 3.4, 0.13, world.z - 3.6);
          vTint = vec4(0.24, 0.15, 0.20, 0.20);
        }
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }
    `,
    fragmentShader: WING_FRAGMENT
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return mesh;
}

/** Butterflies in the gardens and an occasional flock overhead: two draw calls, no per-frame CPU work. */
export function buildAmbientLife(withButterflies = true): THREE.Group {
  const group = new THREE.Group();
  if (withButterflies) group.add(buildButterflies(14));
  group.add(buildBirds(5));
  return group;
}
