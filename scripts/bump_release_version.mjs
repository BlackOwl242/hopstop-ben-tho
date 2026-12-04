/**
 * Bump Hopstop version synchronously across package.json and public/version.json
 * so pushing to GitHub immediately notifies all installed clients on the Splash Loading Screen!
 *
 * Usage:
 *   node scripts/bump_release_version.mjs 1.1.0 2 "New Sakura Express levels"
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const [, , nextVersion, nextBuildRaw, noteEn, noteVi] = process.argv;

if (!nextVersion || !nextBuildRaw) {
  console.log('Usage: node scripts/bump_release_version.mjs <semver> <buildCode> ["EN release note"] ["VI release note"]');
  process.exit(0);
}

const nextBuild = Number.parseInt(nextBuildRaw, 10);
if (!Number.isFinite(nextBuild) || nextBuild < 1) {
  console.error('Invalid buildCode:', nextBuildRaw);
  process.exit(1);
}

const pkgPath = path.join(ROOT, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.version = nextVersion;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');

const verPath = path.join(ROOT, 'public', 'version.json');
const manifest = JSON.parse(fs.readFileSync(verPath, 'utf8'));
manifest.version = nextVersion;
manifest.buildCode = nextBuild;
manifest.releaseDate = new Date().toISOString().slice(0, 10);
if (manifest.ota) {
  manifest.ota.patchId = `${nextVersion}-b${nextBuild}`;
}
if (noteEn) {
  manifest.releaseNotes = manifest.releaseNotes || { en: [], vi: [] };
  manifest.releaseNotes.en = [noteEn, ...(manifest.releaseNotes.en || []).slice(0, 2)];
}
if (noteVi) {
  manifest.releaseNotes = manifest.releaseNotes || { en: [], vi: [] };
  manifest.releaseNotes.vi = [noteVi, ...(manifest.releaseNotes.vi || []).slice(0, 2)];
}
fs.writeFileSync(verPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log(`Synced version -> v${nextVersion} (build ${nextBuild}) in package.json and public/version.json`);
