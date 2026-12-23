import { isNativeMobilePlatform, openExternalUrl } from './nativeBridge';

/**
 * Hopstop: Bunny Jam — GitHub Synchronized Version Check & Safe OTA Update Service
 *
 * Google Play Policy Compliant:
 * - Never downloads or sideloads native executable code (.apk/.dex/.so) outside Google Play.
 * - Checks `public/version.json` on GitHub (`raw.githubusercontent.com`) + GitHub Releases API
 *   with a fast 2.8s timeout so offline players NEVER stall on the loading screen.
 * - Web builds can refresh their cache; native builds open the Google Play listing.
 */

export const GITHUB_REPO = 'BlackOwl242/hopstop-ben-tho';
export const CURRENT_APP_VERSION = import.meta.env.VITE_APP_VERSION || '1.0.0';
export const CURRENT_BUILD_CODE = Number(import.meta.env.VITE_APP_BUILD_CODE || '1');

const GITHUB_RAW_VERSION_URL = `https://raw.githubusercontent.com/${GITHUB_REPO}/main/public/version.json`;
const GITHUB_LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const LAST_SYNC_STORAGE_KEY = 'hopstop_github_sync_v1';

export interface RemoteVersionManifest {
  version: string;
  buildCode: number;
  minSupportedVersion?: string;
  releaseDate?: string;
  channel?: string;
  updateKind?: 'ota' | 'store';
  patchSizeLabel?: string;
  releaseNotes?: {
    en?: string[];
    vi?: string[];
  };
  ota?: {
    patchId?: string;
    webAppUrl?: string;
  };
  storeUrls?: {
    android?: string;
    githubReleases?: string;
  };
}

export type UpdateStatus =
  | 'up_to_date'
  | 'ota_available'
  | 'store_update_available'
  | 'mandatory_update'
  | 'offline';

export interface UpdateCheckResult {
  status: UpdateStatus;
  currentVersion: string;
  currentBuildCode: number;
  latestVersion: string;
  latestBuildCode: number;
  patchSizeLabel: string;
  releaseNotesEn: string[];
  releaseNotesVi: string[];
  storeUrl: string;
  githubReleaseUrl: string;
  webAppUrl: string;
  source: 'github_raw' | 'github_release' | 'local_offline';
}

export function normalizeSemver(raw: string): [number, number, number] {
  const clean = (raw || '0.0.0').trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map(n => {
    const parsed = Number.parseInt(n, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  });
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

/**
 * Returns > 0 if `a > b`, < 0 if `a < b`, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const pa = normalizeSemver(a);
  const pb = normalizeSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

export function isUpdateAvailable(
  currentVersion: string,
  currentBuild: number,
  remoteVersion: string,
  remoteBuild: number
): boolean {
  const cmp = compareSemver(remoteVersion, currentVersion);
  if (cmp > 0) return true;
  if (cmp === 0 && remoteBuild > currentBuild) return true;
  return false;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs: number): Promise<T | null> {
  if (typeof fetch !== 'function') return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface GitHubReleasePayload {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
}

function parseReleaseBullets(body?: string): string[] {
  if (!body) return [];
  return body
    .split(/\r?\n/)
    .map(line => line.replace(/^\s*[-*•]\s*/, '').trim())
    .filter(line => line.length > 0 && !line.startsWith('#'))
    .slice(0, 4);
}

export async function checkGitHubUpdate(timeoutMs = 2800): Promise<UpdateCheckResult> {
  const defaultStoreUrl = 'https://play.google.com/store/apps/details?id=com.hopstop.bunnyjam';
  const defaultGithubUrl = `https://github.com/${GITHUB_REPO}/releases/latest`;
  const defaultWebUrl = 'https://hopstop-ben-tho.vercel.app';

  // Android releases are independent from web/GitHub releases and are updated by
  // Google Play. Never let a web release force a Play user into an update loop.
  if (isNativeMobilePlatform()) {
    return {
      status: 'up_to_date', currentVersion: CURRENT_APP_VERSION,
      currentBuildCode: CURRENT_BUILD_CODE, latestVersion: CURRENT_APP_VERSION,
      latestBuildCode: CURRENT_BUILD_CODE, patchSizeLabel: '0 MB',
      releaseNotesEn: [], releaseNotesVi: [], storeUrl: defaultStoreUrl,
      githubReleaseUrl: defaultGithubUrl, webAppUrl: defaultWebUrl, source: 'local_offline'
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      status: 'offline',
      currentVersion: CURRENT_APP_VERSION,
      currentBuildCode: CURRENT_BUILD_CODE,
      latestVersion: CURRENT_APP_VERSION,
      latestBuildCode: CURRENT_BUILD_CODE,
      patchSizeLabel: '0 MB',
      releaseNotesEn: [],
      releaseNotesVi: [],
      storeUrl: defaultStoreUrl,
      githubReleaseUrl: defaultGithubUrl,
      webAppUrl: defaultWebUrl,
      source: 'local_offline'
    };
  }

  // Query GitHub raw version.json (no API rate limit!) and GitHub latest release in parallel
  const bust = Date.now();
  const [manifest, ghRelease] = await Promise.all([
    fetchJsonWithTimeout<RemoteVersionManifest>(`${GITHUB_RAW_VERSION_URL}?t=${bust}`, timeoutMs),
    fetchJsonWithTimeout<GitHubReleasePayload>(GITHUB_LATEST_RELEASE_API, timeoutMs)
  ]);

  if (!manifest && !ghRelease) {
    return {
      status: 'offline',
      currentVersion: CURRENT_APP_VERSION,
      currentBuildCode: CURRENT_BUILD_CODE,
      latestVersion: CURRENT_APP_VERSION,
      latestBuildCode: CURRENT_BUILD_CODE,
      patchSizeLabel: '0 MB',
      releaseNotesEn: [],
      releaseNotesVi: [],
      storeUrl: defaultStoreUrl,
      githubReleaseUrl: defaultGithubUrl,
      webAppUrl: defaultWebUrl,
      source: 'local_offline'
    };
  }

  let latestVersion = manifest?.version || CURRENT_APP_VERSION;
  const latestBuildCode = manifest?.buildCode ?? CURRENT_BUILD_CODE;
  let source: UpdateCheckResult['source'] = 'github_raw';

  if (ghRelease?.tag_name && compareSemver(ghRelease.tag_name, latestVersion) > 0) {
    latestVersion = ghRelease.tag_name.replace(/^v/i, '');
    source = 'github_release';
  }

  const ghBullets = parseReleaseBullets(ghRelease?.body);
  const releaseNotesEn =
    ghBullets.length > 0
      ? ghBullets
      : manifest?.releaseNotes?.en ?? ['Performance upgrades & new cozy bunny levels'];
  const releaseNotesVi =
    manifest?.releaseNotes?.vi ??
    (ghBullets.length > 0 ? ghBullets : ['Tối ưu hiệu năng 3D & thêm màn chơi mới']);

  const minSupported = manifest?.minSupportedVersion || '1.0.0';
  const mandatory = compareSemver(minSupported, CURRENT_APP_VERSION) > 0;
  const hasNewer = isUpdateAvailable(
    CURRENT_APP_VERSION,
    CURRENT_BUILD_CODE,
    latestVersion,
    latestBuildCode
  );

  let status: UpdateStatus = 'up_to_date';
  if (mandatory) {
    status = 'mandatory_update';
  } else if (hasNewer) {
    status =
      isNativeMobilePlatform()
        ? 'store_update_available'
        : 'ota_available';
  }

  try {
    localStorage.setItem(
      LAST_SYNC_STORAGE_KEY,
      JSON.stringify({ checkedAt: Date.now(), latestVersion, latestBuildCode, status })
    );
  } catch {
    // Ignore storage errors
  }

  return {
    status,
    currentVersion: CURRENT_APP_VERSION,
    currentBuildCode: CURRENT_BUILD_CODE,
    latestVersion,
    latestBuildCode,
    patchSizeLabel: manifest?.patchSizeLabel || '2.4 MB',
    releaseNotesEn,
    releaseNotesVi,
    storeUrl: defaultStoreUrl,
    githubReleaseUrl: ghRelease?.html_url || manifest?.storeUrls?.githubReleases || defaultGithubUrl,
    webAppUrl: manifest?.ota?.webAppUrl || defaultWebUrl,
    source
  };
}

/**
 * Applies the GitHub-synchronized update:
 * - For OTA/Web live patch: refreshes browser/WebView caches cleanly with progress feedback and reloads.
 * - For native updates: opens Google Play.
 */
export async function applyGitHubUpdate(
  result: UpdateCheckResult,
  onProgress: (pct: number) => void
): Promise<'reloading' | 'opened_external'> {
  if (result.status === 'store_update_available' || (result.status === 'mandatory_update' && isNativeMobilePlatform())) {
    openExternalUrl(isNativeMobilePlatform() ? result.storeUrl : result.githubReleaseUrl);
    return 'opened_external';
  }

  // Safe OTA patch sync (re-fetches fresh manifest/assets and clears stale SW/browser caches)
  onProgress(15);
  try {
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
  } catch {
    // Ignore cache API restrictions
  }
  onProgress(45);

  // Warm-fetch latest index & manifest from Vercel/GitHub origin
  try {
    await fetchJsonWithTimeout(`${GITHUB_RAW_VERSION_URL}?sync=${Date.now()}`, 2500);
  } catch {
    // Non-fatal
  }
  onProgress(85);

  await new Promise(r => setTimeout(r, 260));
  onProgress(100);

  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.set('v', `${result.latestVersion}-b${result.latestBuildCode}`);
    url.searchParams.delete('previewLoading');
    window.location.replace(url.toString());
  }
  return 'reloading';
}

export function createPreviewUpdateResult(): UpdateCheckResult {
  return {
    status: 'ota_available',
    currentVersion: CURRENT_APP_VERSION,
    currentBuildCode: CURRENT_BUILD_CODE,
    latestVersion: '1.1.0',
    latestBuildCode: CURRENT_BUILD_CODE + 1,
    patchSizeLabel: '3.2 MB',
    releaseNotesEn: [
      'New Sakura Express seasonal plaza & 250 fresh solvable levels',
      'Faster 60 FPS 3D loading & upgraded bunny animations',
      'Smoother weather transitions & general polish'
    ],
    releaseNotesVi: [
      'Thêm quảng trường Hoa Anh Đào mới & 250 màn giải đố mới',
      'Tăng tốc tải đồ họa 3D 60 FPS & hoạt ảnh đàn thỏ mượt hơn',
      'Cải thiện hiệu ứng thời tiết & tối ưu trải nghiệm chơi'
    ],
    storeUrl: 'https://play.google.com/store/apps/details?id=com.hopstop.bunnyjam',
    githubReleaseUrl: `https://github.com/${GITHUB_REPO}/releases/latest`,
    webAppUrl: 'https://hopstop-ben-tho.vercel.app',
    source: 'github_release'
  };
}
