import * as THREE from 'three';
import type { UltraSurfaceKind } from './UltraTextures';

/**
 * Photographed materials for the Ultra mode. A surface uses its photo when all three maps
 * (`<id>_diff_1k`, `<id>_nor_gl_1k`, `<id>_arm_1k`) are present in `src/assets/ultra`; otherwise it keeps
 * the computed scan, so the game never depends on them.
 */
export interface PhotoScan {
  id: string;
  /** Size of one photo tile in world units. */
  tile: number;
  /** Mean brightness the photo is normalised to, so lighting stays balanced whichever photo is used. */
  luma: number;
  /** Removes the photo's average hue; for surfaces that are dyed by the storybook colour. */
  neutral: boolean;
  /** Quarter turn, for photos whose grain runs across instead of along u. */
  turn?: boolean;
  /** Above 1 deepens the photo's own light and dark detail, for scans taken in flat light. */
  contrast?: number;
  /** Hue the photo is graded towards (linear, any brightness) and how strongly. */
  grade?: { hue: [number, number, number]; amount: number };
}

/** Roof tiles are absent on purpose: their relief has to line up with the modelled scale edge. */
export const PHOTO_SCANS: Partial<Record<UltraSurfaceKind, PhotoScan>> = {
  slabs: { id: 'pavement_01', tile: 4.6, luma: 0.4, neutral: false, contrast: 1.4, grade: { hue: [1.0, 0.95, 0.86], amount: 0.55 } },
  setts: { id: 'cobblestone_floor_08', tile: 3.0, luma: 0.2, neutral: false },
  turf: { id: 'leafy_grass', tile: 2.2, luma: 0.125, neutral: false, contrast: 1.7, grade: { hue: [0.62, 1.1, 0.2], amount: 0.72 } },
  gravel: { id: 'gravel_floor_02', tile: 2.2, luma: 0.34, neutral: false, grade: { hue: [1.0, 0.9, 0.72], amount: 0.6 } },
  plaster: { id: 'painted_plaster_wall', tile: 2.4, luma: 0.72, neutral: true },
  wood: { id: 'wood_table_worn', tile: 1.5, luma: 0.66, neutral: true, contrast: 1.25 },
  fieldstone: { id: 'stone_wall', tile: 2.2, luma: 0.56, neutral: true },
  bark: { id: 'bark_brown_02', tile: 1.0, luma: 0.1, neutral: false },
  rock: { id: 'rock_boulder_dry', tile: 1.8, luma: 0.56, neutral: true }
};

const FILES = import.meta.glob('../../assets/ultra/*.{jpg,webp}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

function fileUrl(id: string, map: 'diff' | 'nor_gl' | 'arm'): string | null {
  const hit = Object.keys(FILES).find(path => path.includes(`/${id}_${map}_`));
  return hit ? FILES[hit] : null;
}

export interface PhotoTextures {
  scan: PhotoScan;
  color: THREE.Texture;
  normal: THREE.Texture;
  /** r = occlusion, g = roughness, b = metalness */
  arm: THREE.Texture;
}

/** Loads the photos of one surface, or resolves to null when they are missing or unreadable. */
export async function loadPhotoScan(kind: UltraSurfaceKind): Promise<PhotoTextures | null> {
  const scan = PHOTO_SCANS[kind];
  if (!scan || typeof document === 'undefined') return null;
  const urls = [fileUrl(scan.id, 'diff'), fileUrl(scan.id, 'nor_gl'), fileUrl(scan.id, 'arm')];
  if (urls.some(url => !url)) return null;
  const loader = new THREE.TextureLoader();
  const results = await Promise.allSettled(
    urls.map(async url => {
      const tex = await loader.loadAsync(url!);
      // Decoding ahead of the upload keeps it off the frame that first uses the photo.
      await (tex.image as HTMLImageElement).decode?.();
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      return tex;
    })
  );
  const loaded = results.map(r => (r.status === 'fulfilled' ? r.value : null));
  const [color, normal, arm] = loaded;
  if (!color || !normal || !arm) {
    loaded.forEach(tex => tex?.dispose());
    return null;
  }
  color.colorSpace = THREE.SRGBColorSpace;
  return { scan, color, normal, arm };
}
