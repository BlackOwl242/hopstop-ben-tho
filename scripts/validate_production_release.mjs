import { readFileSync } from 'node:fs';
import { createPublicKey } from 'node:crypto';

const errors = [];
const appId = process.env.ADMOB_ANDROID_APP_ID || '';
const rewarded = process.env.VITE_ADMOB_ANDROID_REWARDED_ID || '';
try {
  const key = process.env.PLAY_BILLING_PUBLIC_KEY || '';
  if (!key || createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' }).asymmetricKeyType !== 'rsa') throw new Error('Invalid key');
} catch {
  errors.push('Set a valid RSA PLAY_BILLING_PUBLIC_KEY from Play Console.');
}
const appMatch = /^ca-app-pub-(\d{16})~\d{10}$/.exec(appId);
const unitPattern = /^ca-app-pub-(\d{16})\/\d{10}$/;
if (!appMatch || appMatch[1] === '3940256099942544') errors.push('Set a real ADMOB_ANDROID_APP_ID.');
for (const [name, value] of [['rewarded', rewarded]]) {
  const match = unitPattern.exec(value);
  if (!match || match[1] === '3940256099942544' || (appMatch && match[1] !== appMatch[1])) {
    errors.push(`Set a real ${name} AdMob unit belonging to the configured publisher.`);
  }
}
for (const name of ['ANDROID_KEYSTORE_BASE64', 'ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD']) {
  if (!process.env[name]) errors.push(`Missing ${name}.`);
}
const sellers = readFileSync('public/app-ads.txt', 'utf8');
if (!appMatch || !sellers.includes(`google.com, pub-${appMatch[1]}, DIRECT, f08c47fec0942fa0`)) {
  errors.push('Set the matching publisher ID in public/app-ads.txt.');
}
for (const path of ['public/privacy.html', 'public/support.html']) {
  const content = readFileSync(path, 'utf8');
  if (content.includes('support@hopstop.game') || /replace with your active support email|update to your live support email/i.test(content)) {
    errors.push(`Set a working public contact in ${path}.`);
  }
}
if (errors.length) {
  console.error(`Production release configuration is incomplete:\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log('Production configuration checks passed. Verify AdMob, consent, Play Console and the signed bundle separately.');
