import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  createBunnyMesh3D,
  ensureBlenderRabbitModelsLoaded,
  rabbitSoulUniforms
} from '../render/models/RabbitFactory';
import { getSoftContactShadowMaterial } from '../render/shaders/CozyToyMaterial';

interface RunningBunny3DProps {
  className?: string;
}

/**
 * Renders the EXACT in-game sculpted 3D Blender rabbit model (`holland_lop`, cream-yellow)
 * with RoomEnvironment studio lighting, real GPU skeletal "tai bay" ear flutter + galloping paws,
 * hopping cleanly right along the top rim of the loading progress bar.
 */
export const RunningBunny3D: React.FC<RunningBunny3DProps> = ({ className }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const w = 112;
    const h = 104;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.06;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.58;
    pmrem.dispose();

    // Generous framing so the crown, floppy ears, and peak hop NEVER clip the viewport
    const camera = new THREE.PerspectiveCamera(26, w / h, 0.1, 20);
    camera.position.set(0.0, 1.28, 3.65);
    camera.lookAt(0.0, 0.56, 0);

    const hemi = new THREE.HemisphereLight(0xfffdf8, 0xcba880, 1.12);
    const dir = new THREE.DirectionalLight(0xfff3d8, 1.58);
    dir.position.set(3.2, 6.8, 5.2);
    scene.add(hemi, dir);

    // Subtle soft contact shadow grounded on the progress bar top rim (shrinks mid-hop)
    const shadowDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(0.82, 0.56).rotateX(-Math.PI * 0.5),
      getSoftContactShadowMaterial()
    );
    shadowDisc.position.set(0, -0.04, 0);
    scene.add(shadowDisc);

    const runnerPivot = new THREE.Group();
    scene.add(runnerPivot);

    let activeBunny: THREE.Group | null = null;
    let disposed = false;
    const mountRealModel = () => {
      if (disposed) return;
      if (activeBunny) {
        runnerPivot.remove(activeBunny);
      }
      // Exact in-game Blender GLB rabbit ('holland_lop' cream-yellow with strawberry crown)
      activeBunny = createBunnyMesh3D('yellow', 0, {
        scale: 1.12,
        species: 'holland_lop'
      });
      // Model faces +X natively; -0.94 yaw gives an unmistakable 3/4 rightward running angle showing both glossy eyes & floppy ears!
      activeBunny.rotation.y = -0.94;
      runnerPivot.add(activeBunny);
    };

    mountRealModel();
    ensureBlenderRabbitModelsLoaded(() => {
      mountRealModel();
    });

    let raf = 0;
    let clockSec = 0.24;
    let lastMs = performance.now();

    const tick = (nowMs: number) => {
      const dt = Math.min(0.05, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      clockSec += dt;

      // Drive the exact in-game GPU skeletal vertex shader (galloping paws + flapping lop ears + blink)
      rabbitSoulUniforms.uTime.value = clockSec * 1.45;

      // Energetic parabolic bunny sprint hop cleanly above the progress bar rim
      const cycle = clockSec * 7.2;
      const sinWave = Math.sin(cycle);
      const hop = Math.abs(sinWave);
      const velocity = Math.cos(cycle) * (sinWave >= 0 ? 1 : -1);

      runnerPivot.position.y = -0.04 + hop * 0.21;
      runnerPivot.rotation.z = -0.05 - velocity * 0.12;

      const stretchY = 0.92 + hop * 0.14;
      const squashXZ = 1.0 + (1.0 - hop) * 0.08 - hop * 0.03;
      runnerPivot.scale.set(squashXZ, stretchY, squashXZ);

      const shadowScale = 1.0 - hop * 0.34;
      shadowDisc.scale.set(shadowScale, 1, shadowScale);

      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (!raf) {
        lastMs = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    if (!document.hidden) raf = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      cancelAnimationFrame(raf);
      shadowDisc.geometry.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className={`relative h-[104px] w-[112px] ${className ?? ''}`} aria-hidden="true">
      <div
        ref={hostRef}
        className="h-full w-full"
        style={{
          filter:
            'drop-shadow(1.3px 0 0 #4A2812) drop-shadow(-1.3px 0 0 #4A2812) drop-shadow(0 1.3px 0 #4A2812) drop-shadow(0 -1.3px 0 #4A2812) drop-shadow(0 3px 4px rgba(74,40,18,0.42))'
        }}
      />
    </div>
  );
};
