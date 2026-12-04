/**
 * One-command utility to update Developer Support Email, Studio Name, and Android App ID
 * across all web compliance pages and Android native config files simultaneously.
 *
 * Usage:
 *   node scripts/update_identity.mjs --email "your.email@gmail.com" --studio "Your Studio" --appId "com.yourstudio.hopstop"
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= process.argv.length) return null;
  return process.argv[idx + 1].trim();
}

const email = getArg('--email');
const studio = getArg('--studio');
const appId = getArg('--appId');

if (!email && !studio && !appId) {
  console.log(
    'Usage: node scripts/update_identity.mjs --email "hopstop.dev@gmail.com" [--studio "My Studio"] [--appId "com.mystudio.hopstop"]'
  );
  process.exit(0);
}

function replaceInFile(relPath, replacer) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return;
  const before = fs.readFileSync(full, 'utf8');
  const after = replacer(before);
  if (after !== before) {
    fs.writeFileSync(full, after, 'utf8');
    console.log('Updated:', relPath);
  }
}

if (email) {
  for (const file of ['public/privacy.html', 'public/support.html']) {
    replaceInFile(file, s =>
      s
        .replace(/mailto:[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, `mailto:${email}`)
        .replace(/>[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}<\/a>/g, `>${email}</a>`)
        .replace(/\s*<em>\((?:update|replace)[^<]*<\/em>/gi, '')
    );
  }
}

if (studio) {
  for (const file of ['public/privacy.html', 'public/support.html']) {
    replaceInFile(file, s => s.replace(/Hopstop Studio/g, studio));
  }
}

if (appId) {
  replaceInFile('capacitor.config.ts', s =>
    s.replace(/appId:\s*'[^']+'/, `appId: '${appId}'`)
  );
  replaceInFile('android/app/build.gradle', s =>
    s
      .replace(/namespace\s*=\s*"[^"]+"/, `namespace = "${appId}"`)
      .replace(/applicationId\s+"[^"]+"/, `applicationId "${appId}"`)
  );
  replaceInFile('android/app/src/main/res/values/strings.xml', s =>
    s
      .replace(/<string name="package_name">[^<]+<\/string>/, `<string name="package_name">${appId}</string>`)
      .replace(/<string name="custom_url_scheme">[^<]+<\/string>/, `<string name="custom_url_scheme">${appId}</string>`)
  );
  replaceInFile('public/privacy.html', s =>
    s.replace(/App ID: <code>[^<]+<\/code>/, `App ID: <code>${appId}</code>`)
  );

  // Move MainActivity.java to matching Java package directory so Gradle compiles cleanly
  const javaRoot = path.join(ROOT, 'android', 'app', 'src', 'main', 'java');
  if (fs.existsSync(javaRoot)) {
    const findMainActivity = dir => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          const found = findMainActivity(p);
          if (found) return found;
        } else if (entry.name === 'MainActivity.java') {
          return p;
        }
      }
      return null;
    };
    const oldMain = findMainActivity(javaRoot);
    const newDir = path.join(javaRoot, ...appId.split('.'));
    const newMain = path.join(newDir, 'MainActivity.java');
    if (oldMain && path.resolve(oldMain) !== path.resolve(newMain)) {
      fs.mkdirSync(newDir, { recursive: true });
      const javaSrc = fs
        .readFileSync(oldMain, 'utf8')
        .replace(/^package\s+[^;]+;/m, `package ${appId};`);
      fs.writeFileSync(newMain, javaSrc, 'utf8');
      fs.unlinkSync(oldMain);
      console.log('Moved MainActivity.java to:', path.relative(ROOT, newMain));
    }
  }
}

console.log('Identity sync complete! Remember to run: npm run mobile:sync');
