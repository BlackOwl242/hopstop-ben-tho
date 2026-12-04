import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT, 'store-assets', 'google-play', 'screenshots');
fs.mkdirSync(OUT_DIR, { recursive: true });

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

async function main() {
  const port = 5199;
  const baseUrl = `http://127.0.0.1:${port}`;
  const server = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: ROOT, stdio: 'ignore', shell: process.platform === 'win32' }
  );

  try {
    await waitForServer(baseUrl);
    const executablePath = findBrowserExecutable();
    console.log('Using browser:', executablePath ?? 'playwright default');

    const browser = await chromium.launch({
      executablePath,
      headless: true,
      args: [
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--use-gl=angle',
        '--use-angle=swiftshader-webgl',
        '--enable-unsafe-swiftshader',
        '--no-sandbox'
      ]
    });

    const context = await browser.newContext({
      viewport: { width: 360, height: 640 },
      deviceScaleFactor: 3, // Exact 1080 x 1920 Google Play Phone Screenshot!
      locale: 'en-US'
    });

    // Ensure English global language & unlocked showcase progress for rich screenshots
    await context.addInitScript(() => {
      localStorage.setItem('hopstop_lang_v1', 'en');
      localStorage.setItem(
        'bunny_cart_jam_meta_v2',
        JSON.stringify({
          currentLevel: 3,
          highestLevel: 6,
          coins: 540,
          winStreak: 3,
          failStreakOnCurrent: 0,
          boosters: { vip: 3, arrange: 3, jumble: 3, magnet: 2 },
          hearts: 5,
          lastHeartRegenAt: Date.now(),
          levelStars: { 1: 3, 2: 3, 3: 3, 4: 2, 5: 3 },
          claimedChestLevels: [],
          dailyStreakDay: 2,
          lastDailyClaimDate: null,
          cartStars: {
            scooter: 2,
            stroller: 2,
            trolley: 2,
            wagon: 2,
            double_decker: 2,
            twin_color: 2,
            rainbow: 2
          },
          sanctuaryZones: { berry_patch: 2, dutch_pond: 1 },
          totalBunniesRescued: 148,
          claimedQuestIds: [],
          unlockedWorlds: [0, 1],
          soundEnabled: true,
          hapticsEnabled: true,
          colorblindBadges: false
        })
      );
    });

    const page = await context.newPage();
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    // Wait until the Subway Surfers splash loading finishes & Home Menu Play button is visible
    await page.getByRole('button', { name: /PLAY · LEVEL/i }).waitFor({ state: 'visible', timeout: 12000 });
    await page.waitForTimeout(900);

    // 1. Home Menu (1080x1920)
    await page.screenshot({ path: path.join(OUT_DIR, '01_home_menu_1080x1920.png') });
    console.log('Captured 01_home_menu_1080x1920.png');

    // 2. Village Route Map
    await page.getByRole('button', { name: /^Map$/i }).click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(OUT_DIR, '02_village_map_1080x1920.png') });
    console.log('Captured 02_village_map_1080x1920.png');
    await page.getByRole('button', { name: /Close Map/i }).click();
    await page.waitForTimeout(450);

    // 3. 3D Garage & 9 Bunny Breeds
    await page.getByRole('button', { name: /3D Garage/i }).click();
    await page.waitForTimeout(1600);
    await page.screenshot({ path: path.join(OUT_DIR, '03_3d_bunnies_1080x1920.png') });
    console.log('Captured 03_3d_bunnies_1080x1920.png');
    await page.getByRole('button', { name: /Close 3D Garage/i }).click();
    await page.waitForTimeout(450);

    // 4. Live 3D Gameplay Plaza
    await page.getByRole('button', { name: /PLAY · LEVEL/i }).click();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: path.join(OUT_DIR, '04_gameplay_3d_1080x1920.png') });
    console.log('Captured 04_gameplay_3d_1080x1920.png');

    // 5. High-Contrast Focus Mode Gameplay
    await page.getByRole('button', { name: /Chế độ tương phản cao/i }).click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(OUT_DIR, '05_focus_mode_1080x1920.png') });
    console.log('Captured 05_focus_mode_1080x1920.png');

    await browser.close();
  } finally {
    server.kill();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
