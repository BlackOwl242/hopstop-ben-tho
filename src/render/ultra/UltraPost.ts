import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { compileInBackground } from './UltraTextures';

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

/** Contact shadows from the depth buffer: where surfaces meet, less sky reaches them. */
const AO_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform highp sampler2D tDepth;
  uniform vec2 uTexel;
  uniform vec4 uProj; // near, far, tan(fov/2) * aspect, tan(fov/2)
  uniform float uPixelsPerUnit;
  float viewZ( float d ) { return ( uProj.x * uProj.y ) / ( ( uProj.y - uProj.x ) * d - uProj.y ); }
  vec3 viewPos( vec2 uv ) {
    float z = viewZ( textureLod( tDepth, uv, 0.0 ).x );
    return vec3( ( uv * 2.0 - 1.0 ) * uProj.zw * -z, z );
  }
  void main() {
    float d = textureLod( tDepth, vUv, 0.0 ).x;
    if ( d >= 0.9999 ) { gl_FragColor = vec4( 1.0, 0.0, 0.0, 1.0 ); return; }
    vec3 p = viewPos( vUv );
    vec3 r = viewPos( vUv + vec2( uTexel.x, 0.0 ) ) - p;
    vec3 l = p - viewPos( vUv - vec2( uTexel.x, 0.0 ) );
    vec3 u = viewPos( vUv + vec2( 0.0, uTexel.y ) ) - p;
    vec3 b = p - viewPos( vUv - vec2( 0.0, uTexel.y ) );
    vec3 n = normalize( cross( abs( r.z ) < abs( l.z ) ? r : l, abs( u.z ) < abs( b.z ) ? u : b ) );
    float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
    const float RADIUS = 0.62;
    vec2 span = RADIUS * uPixelsPerUnit / -p.z * uTexel;
    float occ = 0.0;
    for ( int i = 0; i < 12; i++ ) {
      float t = ( float( i ) + 0.5 ) / 12.0;
      float a = ign * 6.2831853 + float( i ) * 2.39996323;
      vec3 q = viewPos( vUv + vec2( cos( a ), sin( a ) ) * span * sqrt( t ) ) - p;
      float dd = dot( q, q );
      occ += max( 0.0, dot( q, n ) - 0.012 + p.z * 0.0004 ) / ( dd + 0.02 ) * smoothstep( RADIUS * RADIUS * 1.6, 0.0, dd );
    }
    gl_FragColor = vec4( clamp( 1.0 - occ * 0.085, 0.25, 1.0 ), -p.z * 0.01, 0.0, 1.0 );
  }
`;

const AO_BLUR_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tAo;
  uniform vec2 uTexel;
  void main() {
    vec2 c = texture2D( tAo, vUv ).xy;
    float s = 0.0;
    float w = 0.0;
    for ( int y = -2; y <= 1; y++ ) for ( int x = -2; x <= 1; x++ ) {
      vec2 v = texture2D( tAo, vUv + ( vec2( float( x ), float( y ) ) + 0.5 ) * uTexel ).xy;
      float k = exp( -abs( v.y - c.y ) * 260.0 ) + 0.001;
      s += v.x * k;
      w += k;
    }
    gl_FragColor = vec4( s / w, c.y, 0.0, 1.0 );
  }
`;

const BRIGHT_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform vec2 uTexel;
  void main() {
    vec3 s = vec3( 0.0 );
    float w = 0.0;
    for ( int y = -1; y <= 1; y++ ) for ( int x = -1; x <= 1; x++ ) {
      vec3 c = min( texture2D( tScene, vUv + vec2( float( x ), float( y ) ) * uTexel * 1.5 ).rgb, vec3( 24.0 ) );
      // Weighting by inverse brightness keeps single hot pixels from flickering.
      float k = 1.0 / ( 1.0 + max( c.r, max( c.g, c.b ) ) );
      s += c * k;
      w += k;
    }
    s /= w;
    float peak = max( s.r, max( s.g, s.b ) );
    gl_FragColor = vec4( s * smoothstep( 0.95, 2.2, peak ), 1.0 );
  }
`;

const BLUR_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tInput;
  uniform vec2 uDir;
  void main() {
    vec3 s = texture2D( tInput, vUv ).rgb * 0.1964;
    s += ( texture2D( tInput, vUv + uDir * 1.411 ).rgb + texture2D( tInput, vUv - uDir * 1.411 ).rgb ) * 0.2969;
    s += ( texture2D( tInput, vUv + uDir * 3.294 ).rgb + texture2D( tInput, vUv - uDir * 3.294 ).rgb ) * 0.0945;
    s += ( texture2D( tInput, vUv + uDir * 5.2 ).rgb + texture2D( tInput, vUv - uDir * 5.2 ).rgb ) * 0.0104;
    gl_FragColor = vec4( s, 1.0 );
  }
`;

const FINAL_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform sampler2D tAo;
  uniform sampler2D tBloomA;
  uniform sampler2D tBloomB;
  uniform vec2 uTexel;
  uniform float uExposure;
  uniform float uFocus; // camera distance to the play field: portrait screens stand much further back

  // Filmic response fitted to the ACES reference curve (Stephen Hill)
  vec3 filmic( vec3 c ) {
    const mat3 inM = mat3( 0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 );
    const mat3 outM = mat3( 1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602 );
    c = inM * c;
    c = ( c * ( c + 0.0245786 ) - 0.000090537 ) / ( c * ( 0.983729 * c + 0.4329510 ) + 0.238081 );
    return clamp( outM * c, 0.0, 1.0 );
  }
  vec3 toSrgb( vec3 c ) { return mix( c * 12.92, pow( c, vec3( 1.0 / 2.4 ) ) * 1.055 - 0.055, step( 0.0031308, c ) ); }

  void main() {
    vec3 c = texture2D( tScene, vUv ).rgb;
    // Gentle unsharp mask, limited so edges never ring
    vec3 around = ( texture2D( tScene, vUv + vec2( uTexel.x, 0.0 ) ).rgb + texture2D( tScene, vUv - vec2( uTexel.x, 0.0 ) ).rgb
      + texture2D( tScene, vUv + vec2( 0.0, uTexel.y ) ).rgb + texture2D( tScene, vUv - vec2( 0.0, uTexel.y ) ).rgb ) * 0.25;
    c = max( c + clamp( c - around, -0.05, 0.05 ) * 0.35, vec3( 0.0 ) );

    vec2 ao = texture2D( tAo, vUv ).xy;
    float lum = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    // Occlusion belongs to skylight, so directly sunlit pixels keep more of their value.
    float occ = mix( ao.x, 1.0, smoothstep( 0.35, 1.4, lum ) * 0.6 );
    c *= mix( vec3( occ ), vec3( 1.0 ), vec3( 0.06, 0.03, 0.0 ) );

    // Aerial haze only in the far distance
    float dist = ao.y * 100.0;
    c = mix( c, vec3( 0.60, 0.70, 0.82 ), ( 1.0 - exp( -max( dist / uFocus - 1.3, 0.0 ) * 0.55 ) ) * 0.26 );

    c += texture2D( tBloomA, vUv ).rgb * 0.16 + texture2D( tBloomB, vUv ).rgb * 0.12;
    c = filmic( c * uExposure );
    // Open the shadows: a sunny day fills them with skylight, film alone would leave them murky
    c = pow( c, vec3( 0.88 ) );
    float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    c = mix( vec3( l ), c, 1.16 );
    // Slightly cool shadows, slightly warm lights: daylight film stock
    c *= mix( vec3( 0.985, 0.995, 1.02 ), vec3( 1.025, 1.006, 0.965 ), smoothstep( 0.05, 0.6, l ) );
    vec2 v = ( vUv - 0.5 ) * vec2( 1.0, 0.9 );
    c *= 1.0 - smoothstep( 0.42, 0.95, length( v ) ) * 0.08;
    c = toSrgb( clamp( c, 0.0, 1.0 ) );
    // Fine grain also hides banding
    float g = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5;
    gl_FragColor = vec4( c + g * 0.012, 1.0 );
  }
`;

function pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>): FullScreenQuad {
  return new FullScreenQuad(
    new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false })
  );
}

/** HDR scene → contact occlusion → glare → filmic print. */
export class RtxPostComposer {
  private readonly sceneRt: THREE.WebGLRenderTarget;
  private readonly aoRt: THREE.WebGLRenderTarget;
  private readonly aoBlurRt: THREE.WebGLRenderTarget;
  private readonly bloom: THREE.WebGLRenderTarget[];
  private readonly aoPass: FullScreenQuad;
  private readonly aoBlurPass: FullScreenQuad;
  private readonly brightPass: FullScreenQuad;
  private readonly blurPass: FullScreenQuad;
  private readonly finalPass: FullScreenQuad;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    dpr: number,
    isMobile: boolean
  ) {
    const depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.sceneRt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: isMobile ? 2 : 4, depthTexture });
    const small = (type: THREE.TextureDataType) => new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false });
    this.aoRt = small(THREE.HalfFloatType);
    this.aoBlurRt = small(THREE.HalfFloatType);
    this.bloom = [0, 1, 2, 3].map(() => small(THREE.HalfFloatType));

    this.aoPass = pass(AO_FRAGMENT, {
      tDepth: { value: depthTexture },
      uTexel: { value: new THREE.Vector2() },
      uProj: { value: new THREE.Vector4() },
      uPixelsPerUnit: { value: 1 }
    });
    this.aoBlurPass = pass(AO_BLUR_FRAGMENT, { tAo: { value: this.aoRt.texture }, uTexel: { value: new THREE.Vector2() } });
    this.brightPass = pass(BRIGHT_FRAGMENT, { tScene: { value: this.sceneRt.texture }, uTexel: { value: new THREE.Vector2() } });
    this.blurPass = pass(BLUR_FRAGMENT, { tInput: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.finalPass = pass(FINAL_FRAGMENT, {
      tScene: { value: this.sceneRt.texture },
      tAo: { value: this.aoBlurRt.texture },
      tBloomA: { value: this.bloom[0].texture },
      tBloomB: { value: this.bloom[2].texture },
      uTexel: { value: new THREE.Vector2() },
      uExposure: { value: 1.2 },
      uFocus: { value: 30 }
    });
    this.setSize(width, height, dpr);
  }

  /** Compiles this pipeline and every material of the scene for it, off the main thread. */
  public prepare(): Promise<unknown> {
    const passes = [this.aoPass, this.aoBlurPass, this.brightPass, this.blurPass].map(q => q.material as THREE.Material);
    const r = this.renderer;
    r.setRenderTarget(this.sceneRt);
    const scene = r.compileAsync(this.scene, this.camera);
    r.setRenderTarget(null);
    return Promise.all([
      scene,
      compileInBackground(r, passes, this.aoRt),
      compileInBackground(r, [this.finalPass.material as THREE.Material], null)
    ]);
  }

  public setSize(width: number, height: number, dpr: number): void {
    const w = Math.max(256, Math.floor(width * dpr));
    const h = Math.max(256, Math.floor(height * dpr));
    this.sceneRt.setSize(w, h);
    const hw = Math.ceil(w / 2);
    const hh = Math.ceil(h / 2);
    this.aoRt.setSize(hw, hh);
    this.aoBlurRt.setSize(hw, hh);
    this.bloom.forEach((rt, i) => {
      const div = i < 2 ? 4 : 10;
      rt.setSize(Math.max(8, Math.ceil(w / div)), Math.max(8, Math.ceil(h / div)));
    });
    this.uniforms(this.aoPass).uTexel.value.set(1 / hw, 1 / hh);
    this.uniforms(this.aoBlurPass).uTexel.value.set(1 / hw, 1 / hh);
    this.uniforms(this.brightPass).uTexel.value.set(1 / w, 1 / h);
    this.uniforms(this.finalPass).uTexel.value.set(1 / w, 1 / h);
  }

  /**
   * Halves the edge samples on machines that cannot hold the frame rate; far less visible than a lower
   * resolution. Returns false when there was nothing left to give up.
   */
  public relaxEdges(): boolean {
    if (this.sceneRt.samples <= 2) return false;
    this.sceneRt.samples = 2;
    this.sceneRt.dispose();
    return true;
  }

  public render(): void {
    const r = this.renderer;
    r.setRenderTarget(this.sceneRt);
    r.clear();
    r.render(this.scene, this.camera);

    const cam = this.camera;
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.getEffectiveFOV() * 0.5));
    const ao = this.uniforms(this.aoPass);
    ao.uProj.value.set(cam.near, cam.far, tan * cam.aspect, tan);
    ao.uPixelsPerUnit.value = this.aoRt.height / (2 * tan);
    this.draw(this.aoPass, this.aoRt);
    this.draw(this.aoBlurPass, this.aoBlurRt);

    this.draw(this.brightPass, this.bloom[0]);
    this.blur(this.bloom[0], this.bloom[1]);
    this.uniforms(this.blurPass).tInput.value = this.bloom[0].texture;
    this.uniforms(this.blurPass).uDir.value.set(0, 0);
    this.draw(this.blurPass, this.bloom[2]);
    this.blur(this.bloom[2], this.bloom[3]);

    this.uniforms(this.finalPass).uFocus.value = Math.max(12, cam.position.length());
    this.draw(this.finalPass, null);
  }

  private blur(a: THREE.WebGLRenderTarget, b: THREE.WebGLRenderTarget): void {
    const u = this.uniforms(this.blurPass);
    u.tInput.value = a.texture;
    u.uDir.value.set(1 / a.width, 0);
    this.draw(this.blurPass, b);
    u.tInput.value = b.texture;
    u.uDir.value.set(0, 1 / a.height);
    this.draw(this.blurPass, a);
  }

  private draw(quad: FullScreenQuad, target: THREE.WebGLRenderTarget | null): void {
    this.renderer.setRenderTarget(target);
    quad.render(this.renderer);
  }

  private uniforms(quad: FullScreenQuad): Record<string, THREE.IUniform> {
    return (quad.material as THREE.ShaderMaterial).uniforms;
  }

  public dispose(): void {
    [this.aoPass, this.aoBlurPass, this.brightPass, this.blurPass, this.finalPass].forEach(q => {
      (q.material as THREE.Material).dispose();
      q.dispose();
    });
    this.sceneRt.depthTexture?.dispose();
    [this.sceneRt, this.aoRt, this.aoBlurRt, ...this.bloom].forEach(rt => rt.dispose());
  }
}
