import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  createBunnyMesh3D,
  ensureBlenderRabbitModelsLoaded,
  rabbitSoulUniforms
} from '../render/models/RabbitFactory';

interface RunningBunny3DProps {
  className?: string;
}

/**
 * Renders the EXACT in-game sculpted 3D Blender rabbit model (`holland_lop`, cream-yellow)
 * with RoomEnvironment studio lighting, real GPU skeletal "tai bay" ear flutter + galloping paws,
 * hopping right along the top edge of the loading progress bar!
 */
export const RunningBunny3D: React.FC<RunningBunny3DProps> = ({ className }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const w = 96;
    const h = 84;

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
    scene.environmentIntensity = 0.6;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(26, w / h, 0.1, 20);
    camera.position.set(0.0, 1.05, 2.85);
    camera.lookAt(0.0, 0.42, 0);

    const hemi = new THREE.HemisphereLight(0xfffdf8, 0xcba880, 1.15);
    const dir = new THREE.DirectionalLight(0xfff3d8, 1.55);
    dir.position.set(3.2, 6.8, 5.0);
    scene.add(hemi, dir);

    const runnerPivot = new THREE.Group();
    scene.add(runnerPivot);

    let activeBunny: THREE.Group | null = null;
    const mountRealModel = () => {
      if (activeBunny) {
        runnerPivot.remove(activeBunny);
      }
      // Exact in-game Blender GLB rabbit ('holland_lop' cream-yellow with strawberry crown)
      activeBunny = createBunnyMesh3D('yellow', 0, {
        scale: 1.28,
        species: 'holland_lop'
      });
      // Model faces +X natively; -0.68 yaw gives an adorable 3/4 rightward running angle showing both eyes & lop ears!
      activeBunny.rotation.y = -0.68;
      runnerPivot.add(activeBunny);
    };

    mountRealModel();
    ensureBlenderRabbitModelsLoaded(() => {
      mountRealModel();
    });

    let raf = 0;
    let clockSec = 0.22;
    let lastMs = performance.now();

    const tick = (nowMs: number) => {
      const dt = Math.min(0.05, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      clockSec += dt;

      // Drive the exact in-game GPU skeletal vertex shader (galloping paws + flapping lop ears + blink!)
      rabbitSoulUniforms.uTime.value = clockSec * 1.45;

      // Energetic parabolic bunny sprint hop anchored tightly to the top of the progress bar
      const cycle = clockSec * 7.4;
      const sinWave = Math.sin(cycle);
      const hop = Math.abs(sinWave);
      const velocity = Math.cos(cycle) * (sinWave >= 0 ? 1 : -1);

      runnerPivot.position.y = -0.10 + hop * 0.24;
      runnerPivot.rotation.z = -0.06 - velocity * 0.14;

      const stretchY = 0.91 + hop * 0.16;
      const squashXZ = 1.0 + (1.0 - hop) * 0.09 - hop * 0.04;
      runnerPivot.scale.set(squashXZ, stretchY, squashXZ);

      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className={`relative h-[84px] w-[96px] ${className ?? ''}`} aria-hidden="true">
      {/* Cozy dust puffs trailing behind the 3D bunny's kicking paws */}
      <svg
        viewBox="0 0 36 28"
        className="bunny-dust-1 pointer-events-none absolute bottom-1 left-0 h-7 w-9"
        fill="none"
      >
        <circle cx="14" cy="18" r="5.5" fill="#FFFDF8" stroke="#5C3B28" strokeWidth="2.4" />
        <circle cx="22" cy="20" r="3.8" fill="#FFFDF8" stroke="#5C3B28" strokeWidth="2.2" />
      </svg>
      <svg
        viewBox="0 0 28 24"
        className="bunny-dust-2 pointer-events-none absolute bottom-3 -left-2 h-6 w-7"
        fill="none"
      >
        <circle cx="10" cy="14" r="3.4" fill="#FFFDF8" stroke="#5C3B28" strokeWidth="2.1" />
        <path d="M12 6H22" stroke="#FFFDF8" strokeWidth="2.8" strokeLinecap="round" />
      </svg>
      <div
        ref={hostRef}
        className="h-full w-full"
        style={{
          filter:
            'drop-shadow(1.4px 0 0 #4A2812) drop-shadow(-1.4px 0 0 #4A2812) drop-shadow(0 1.4px 0 #4A2812) drop-shadow(0 -1.4px 0 #4A2812) drop-shadow(0 4px 4px rgba(74,40,18,0.45))'
        }}
      />
    </div>
  );
};
