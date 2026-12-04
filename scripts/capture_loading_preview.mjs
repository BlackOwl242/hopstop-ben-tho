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
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

async function main() {
  const port = 5202;
  const baseUrl = `http://127.0.0.1:${port}`;
  const server = spawn(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: ROOT, stdio: 'ignore', shell: process.platform === 'win32' }
  );

  try {
    await waitForServer(baseUrl);
    const browser = await chromium.launch({
      executablePath: findBrowserExecutable(),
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
      deviceScaleFactor: 3,
      locale: 'en-US'
    });
    await context.addInitScript(() => {
      localStorage.setItem('hopstop_lang_v1', 'en');
    });

    const page = await context.newPage();

    // State 1: Subway Surfers-style Loading & Update Check (68%) with live 3D Blender Bunny!
    await page.goto(`${baseUrl}/?previewLoading=checking`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2200);
    await page.screenshot({ path: path.join(OUT_DIR, 'loading_01_checking_github_1080x1920.png') });
    console.log('Captured loading_01_checking_github_1080x1920.png');

    // State 2: GitHub Update Available Popup on top of Splash Loading
    await page.goto(`${baseUrl}/?previewLoading=update`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(OUT_DIR, 'loading_02_update_available_1080x1920.png') });
    console.log('Captured loading_02_update_available_1080x1920.png');

    await browser.close();
  } finally {
    server.kill();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
