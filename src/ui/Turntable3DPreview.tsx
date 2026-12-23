import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { getCartDimensions } from '../core/formations';
import { BunnyColor, CartClass, CartEntity } from '../core/types';
import {
  BunnyEvolutionTier,
  getBunnyEvolutionPerks,
  getCartStarPerks
} from '../core/upgradeBonuses';
import { AppLanguage, tr } from '../i18n/locale';
import { Rotate360Icon } from './GameIcons';
import {
  createCartVisualRig,
  getCanonicalCartDimensions,
  syncCartSeatedBunnies
} from '../render/models/CartEvolutionFactory';
import {
  RabbitSpeciesId,
  createBunnyMesh3D,
  rabbitSoulUniforms
} from '../render/models/RabbitFactory';
import {
  attachCozyOutline,
  getCozyToyMaterial,
  getSoftContactShadowMaterial
} from '../render/shaders/CozyToyMaterial';

interface Turntable3DPreviewProps {
  lang?: AppLanguage;
  mode: 'bunny' | 'cart';
  bunnyColor: BunnyColor;
  rabbitSpecies?: RabbitSpeciesId;
  cartClass?: CartClass;
  starLevel?: 1 | 2 | 3;
  evolutionTier?: BunnyEvolutionTier;
  worldTierIndex?: number;
  hideStageBadge?: boolean;
}

/**
 * Interactive 360° Three.js Studio Turntable allowing the player to inspect
 * every sculpted 3D Rabbit Species (with Groomed Fur PBR, 3D Whiskers & Lv 0..3 Evolution Gear!)
 * and 3D Vehicle Evolution (`★1 -> ★2 Sport -> ★3 Royal Crown`) up close!
 */
export const Turntable3DPreview: React.FC<Turntable3DPreviewProps> = ({
  lang = 'en',
  mode,
  bunnyColor,
  rabbitSpecies = 'holland_lop',
  cartClass = 'stroller',
  starLevel = 1,
  evolutionTier = 0,
  worldTierIndex = 0,
  hideStageBadge = false
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const w = Math.max(240, host.clientWidth);
    const h = 176;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.04;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.55;
    pmrem.dispose();

    const canonCart = mode === 'cart' ? getCanonicalCartDimensions(cartClass) : { length: 1.92, width: 1.06 };
    const cartZoomFactor = mode === 'cart' ? Math.max(1.0, canonCart.length / 2.75) : 1.0;

    const camera = new THREE.PerspectiveCamera(26, w / h, 0.1, 45);
    camera.position.set(
      0,
      mode === 'bunny' ? 1.38 : 2.15 * cartZoomFactor,
      mode === 'bunny' ? 3.25 : 5.35 * cartZoomFactor
    );
    camera.lookAt(0, mode === 'bunny' ? 0.48 : 0.55, 0);

    const hemi = new THREE.HemisphereLight(0xfffaf2, 0xc8a47c, 1.05);
    const dir = new THREE.DirectionalLight(0xfff1d6, 1.55);
    dir.position.set(4, 8, 5);
    scene.add(hemi, dir);

    const stage = new THREE.Group();
    scene.add(stage);

    // Cozy Wooden Turntable Pedestal Disc (expands smoothly for 16/24/40-seat Mega Coaches & Parade Trains!)
    const pedestalRadius = mode === 'bunny' ? 0.68 : Math.max(2.15, canonCart.length * 0.58);
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(pedestalRadius, pedestalRadius * 1.06, 0.12, 32),
      getCozyToyMaterial('#DFC39D', 0.03, 0.72)
    );
    pedestal.position.y = -0.06;
    attachCozyOutline(pedestal, 1.04);
    stage.add(pedestal);

    let liveBunny: THREE.Group | null = null;
    const baseBunnyScale = 1.28;

    let shadowGeometry: THREE.BufferGeometry | null = null;
    if (mode === 'bunny') {
      const shadowDisc = new THREE.Mesh(
        new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI * 0.5),
        getSoftContactShadowMaterial()
      );
      shadowGeometry = shadowDisc.geometry;
      shadowDisc.position.y = 0.004;
      stage.add(shadowDisc);

      liveBunny = createBunnyMesh3D(bunnyColor, worldTierIndex, {
        scale: baseBunnyScale,
        species: rabbitSpecies,
        evolutionTier
      });
      stage.add(liveBunny);
    } else {
      const dims = getCartDimensions(cartClass);
      const sampleLoaded =
        cartClass === 'giant_carrier'
          ? 1
          : cartClass === 'mega_train'
            ? 12
            : cartClass === 'mega_coach'
              ? 8
              : cartClass === 'articulated_bus'
                ? 6
                : cartClass === 'twin_color'
                  ? 4
                  : Math.min(4, dims.capacity);
      const dummyCart: CartEntity = {
        id: 1,
        cartClass,
        color: bunnyColor,
        secondaryColor: bunnyColor === 'red' ? 'blue' : 'red',
        primaryHalfCap: Math.floor(dims.capacity * 0.5),
        capacity: dims.capacity,
        loaded: sampleLoaded,
        reserved: sampleLoaded,
        x: 0,
        z: 0,
        length: dims.length,
        width: dims.width,
        angle: 0,
        lotX: 0,
        lotZ: 0,
        lotAngle: 0,
        state: 'lot',
        bayIndex: -1,
        isVipBay: false,
        waypoints: [],
        mystery: false,
        iceCount: 0,
        vineLocked: false,
        hasKey: false,
        gatePhase: 'none',
        bonusMovesLeft: 0,
        shakeTimer: 0,
        bounceY: 0
      };
      const rig = createCartVisualRig(dummyCart, worldTierIndex, starLevel);
      syncCartSeatedBunnies(rig, dummyCart, worldTierIndex);
      stage.add(rig.root);
    }

    let yaw = -1.18;
    let dragging = false;
    let startX = 0;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      startX = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      startX = e.clientX;
      yaw += dx * 0.015;
    };
    const onUp = () => {
      dragging = false;
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    let raf = 0;
    let last = performance.now();
    let localClock = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      localClock += dt;
      rabbitSoulUniforms.uTime.value = now * 0.001;
      if (!dragging) yaw += dt * 0.58;
      stage.rotation.y = yaw;

      // Subtle living plush breathing & curious head/body sway so the rabbit feels warm & alive!
      if (liveBunny) {
        const breath = Math.sin(localClock * 2.8);
        liveBunny.scale.set(
          baseBunnyScale * (1 - breath * 0.010),
          baseBunnyScale * (1 + breath * 0.018),
          baseBunnyScale * (1 - breath * 0.010)
        );
        liveBunny.rotation.z = Math.sin(localClock * 1.45) * 0.028;
      }

      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    if (!document.hidden) raf = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      cancelAnimationFrame(raf);
      pedestal.geometry.dispose();
      shadowGeometry?.dispose();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [mode, bunnyColor, rabbitSpecies, cartClass, starLevel, evolutionTier, worldTierIndex]);

  const stagePill =
    mode === 'bunny'
      ? lang === 'vi'
        ? getBunnyEvolutionPerks(evolutionTier).viStage
        : getBunnyEvolutionPerks(evolutionTier).enStage
      : lang === 'vi'
        ? getCartStarPerks(starLevel).viStage
        : getCartStarPerks(starLevel).enStage;

  return (
    <div className="relative w-full overflow-hidden rounded-2xl border-2 border-[#EADBC8] bg-gradient-to-b from-[#FFFDF9] to-[#F5E9D6]">
      <div ref={hostRef} className="h-[176px] w-full cursor-grab active:cursor-grabbing" />
      {!hideStageBadge && (
        <div className="pointer-events-none absolute top-1.5 left-2 rounded-full border border-[#E6B84C] bg-[#FFF8DC]/95 px-2.5 py-0.5 text-[10px] font-black text-[#6B4208] shadow-sm">
          {stagePill}
        </div>
      )}
      <div className="pointer-events-none absolute bottom-1.5 right-2 inline-flex items-center gap-1 rounded-full bg-[#4A3525]/80 px-2.5 py-0.5 text-[10px] font-extrabold text-[#FFFBF5]">
        <Rotate360Icon className="h-3.5 w-3.5" />
        <span>{tr(lang, 'Drag 360°', 'Kéo xoay 360°')}</span>
      </div>
    </div>
  );
};
