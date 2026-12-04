# Hopstop: Bunny Jam — Google Play Console Launch Playbook (Zero-Company / $25 Lean Path)

> This checklist covers everything already prepared in this repository and the exact manual steps you do in **Google Play Console**, **Google AdMob**, and **GitHub Actions** to ship globally (excluding Vietnam so no Decree 147/2024 G4 corporate license is required).

---

## 1. What Is Already Done in Codebase
- **App ID / Package Name:** `com.hopstop.bunnyjam` (Android `compileSdk 37` / `targetSdk 37`, exceeds Google Play's Android 16 / API 36 requirement; portrait locked; R8/ProGuard keep rules configured).
- **Global English-First + Bilingual Support:** Auto-detects English for all non-Vietnamese devices, with instant **English / Tiếng Việt** toggle in *Settings* and *Pause*.
- **Store Compliance Pages (deployed automatically with Vercel):**
  - Privacy Policy: `https://hopstop-ben-tho.vercel.app/privacy` (`public/privacy.html`)
  - Support & FAQ: `https://hopstop-ben-tho.vercel.app/support` (`public/support.html`)
  - AdMob seller verification: `https://hopstop-ben-tho.vercel.app/app-ads.txt` (`public/app-ads.txt`)
- **AdMob + UMP + ATT + COPPA / Families Protection:**
  - `src/services/adMobService.ts` defaults strictly to **Google Official Test Ad IDs** so Closed Testing (12 testers / 14 days) will **NEVER** trigger AdMob Invalid Traffic bans.
  - **Neutral Age Screen** (`src/ui/AgeGateModal.tsx`) runs on first native launch and automatically activates `tagForChildDirectedTreatment` + `tagForUnderAgeOfConsent` + non-personalized ads for players under 13 / 16.
  - **Rewarded Ads** wired cleanly to: Free Revive, +2 Free Hearts when out of lives, and optional 2x Victory Coins.
  - **Natural-Break Interstitials** paced gently (Lv 4+, min 2 wins apart, min 90s cooldown, skipped after Rewarded Ads).
- **Native Polish:** Capacitor 9 Haptics, Status Bar, Splash Screen, Android Hardware Back Button handling, low-RAM mobile graphics safeguard, launcher icons (`mipmap-*`), and `store-assets/google-play/` assets.
- **Zero-Android-Studio Cloud Builder:** `.github/workflows/build-android.yml` builds both `app-debug.apk` and signed `app-release.aab` for free on GitHub Actions!

---

## 2. Before First Release — Update These 2 Placeholders
1. Replace `support@hopstop.game` in `public/privacy.html` and `public/support.html` with your real public developer support email.
2. Push this updated repo to GitHub and verify Vercel deploys cleanly so these 3 links load `200 OK`:
   - `https://hopstop-ben-tho.vercel.app/privacy`
   - `https://hopstop-ben-tho.vercel.app/support`
   - `https://hopstop-ben-tho.vercel.app/app-ads.txt`

---

## 3. Step-by-Step Google Play Console Setup ($25 One-Time)

### Step A — Create Personal Developer Account ($25)
1. Sign up at `play.google.com/console/signup` using a dedicated Google account (separate from LBTStudio).
2. Choose **Yourself (Personal)**, verify ID (CCCD/Passport) + phone + Visa/Mastercard ($25 one-time).

### Step B — Generate Your Upload Keystore (Once Only — Keep Backup Forever!)
If you don't have Java on Windows, you can run this once inside GitHub Codespaces / WSL / any machine with Java, or install Temurin JDK 21:
```bash
keytool -genkey -v -keystore hopstop-upload.keystore -alias hopstop \
  -keyalg RSA -keysize 2048 -validity 10000
base64 -w 0 hopstop-upload.keystore > keystore.base64.txt
```
Save `hopstop-upload.keystore` safely in Google Drive / USB backup! Then add these **GitHub Repository Secrets** (`Settings -> Secrets and variables -> Actions`):
- `ANDROID_KEYSTORE_BASE64`: contents of `keystore.base64.txt`
- `ANDROID_KEYSTORE_PASSWORD`: your keystore password
- `ANDROID_KEY_ALIAS`: `hopstop`
- `ANDROID_KEY_PASSWORD`: your key password

### Step C — Build Your First Test `.aab` on GitHub Actions (Keep `admob_env = test`!)
1. On GitHub, go to **Actions -> Build Android (APK & Play Store AAB) -> Run workflow**.
2. Keep `admob_env = test`, `version_code = 1`, `version_name = 1.0.0`.
3. Download both artifacts:
   - `hopstop-debug-...-apk` -> install directly on your own Android phone to playtest!
   - `hopstop-release-...-aab` -> upload to Google Play Console **Closed Testing** track!

### Step D — Copy-Paste Store Listing Metadata (ASO-Ready & Global-Safe)
- **App Name (<=30 chars):** `Hopstop: Bunny Jam`
- **Short Description (<=80 chars):**
  `Solve cozy 3D parking jams, match pastel cars, and board 9 adorable bunny breeds!`
- **Full Description:**
  ```text
  Untangle the busiest cozy village plaza in Hopstop: Bunny Jam — a tactile 3D traffic puzzle with 5,000+ verified solvable levels!

  HOW TO PLAY
  • Tap pastel vehicles with a clear path to send them to the boarding bays.
  • Match each vehicle color to the waiting flocks of 9 sculpted rabbit breeds (Holland Lop, Lionhead, Angora, Dutch, Netherland Dwarf, and more).
  • Master linked 90° rotating turntable cars, priority siren emergency vehicles, vine locks, mystery cars, and 8 multi-angle plaza formations.
  • Switch on High-Contrast Focus Mode anytime to spotlight cars and bunnies clearly.

  FEATURES
  • 100% Solvable Endless Levels (Lv 1 to 5,000+) — zero pay-to-win walls!
  • 100% Free & Offline Playable — enjoy anywhere without Wi-Fi.
  • 5 Dynamic Weather Seasons rotating every 5 levels (Spring, Summer, Rainy, Autumn, Snowy Village).
  • Smooth & High Graphics Presets tuned for all Android devices.
  • Optional rewarded videos for free revives, extra hearts, and bonus coins.
  ```
- **Store Graphics Ready to Upload:**
  - App Icon: `store-assets/google-play/app-icon-512x512.png`
  - Feature Graphic (Global `HOPSTOP: BUNNY JAM`): `store-assets/google-play/feature-graphic-1024x500.png`
  - Phone Screenshots (`1080×1920`, ready to upload directly!): `store-assets/google-play/screenshots/01_home_menu_1080x1920.png` through `05_focus_mode_1080x1920.png` (regenerate anytime via `node scripts/capture_store_screenshots.mjs`).

### Step E — Critical Policy & Countries Configuration
1. **Countries / Regions (Production & Closed Testing):**
   - **UNCHECK Vietnam** (no Decree 147/2024 G4 corporate license needed!).
   - *(Optional for individual privacy)* Also uncheck the 27 EU countries initially if you don't want your personal street address displayed under EU DSA Trader rules — keep US, Canada, UK, Australia, New Zealand, Japan, South Korea, Singapore, Taiwan, etc.
2. **App Content -> Privacy Policy:** `https://hopstop-ben-tho.vercel.app/privacy`
3. **App Content -> Ads:** Select **Yes, my app contains ads**.
4. **App Content -> Target Audience & Content:**
   - Because the art style is cozy cartoon rabbits, declare **Mixed Audience (includes children under 13 — e.g. 9–12, 13–15, 16–17, 18+)** and confirm you use **Google AdMob** (a Google Play Families Self-Certified Ads SDK) with the built-in Neutral Age Gate (`AgeGateModal.tsx`).
5. **App Content -> Data Safety:**
   - Does your app collect or share user data? **Yes** (due to Google AdMob SDK).
   - Encrypted in transit? **Yes**.
   - Account creation supported? **No** (no Account Deletion URL required).
   - Data types shared with third parties (Google AdMob):
     - **Device or other IDs** (Advertising ID — Advertising/Marketing, Analytics, Fraud Prevention)
     - **Approximate location** (IP-derived — Advertising/Marketing, Analytics, Fraud Prevention)
     - **App activity -> App interactions** & **App info and performance -> Crash logs / Diagnostics** (Analytics, Fraud Prevention)
6. **App Content -> Advertising ID:** Select **Yes** -> Purpose: *Advertising or marketing* & *Analytics*.

### Step F — Pass Personal Account Closed Testing (12 Testers / 14 Days)
1. Invite **16–20 real friends/testers** (buffer above 12 so opt-outs never reset the 14-day timer).
2. Keep `admob_env = test` throughout all 14 days!
3. Push at least 1 small polish update (`version_code = 2`) during the 14 days.
4. After 14 continuous days, click **Apply for Production**.

---

## 4. Switching AdMob to Live Revenue (Right Before Production Go-Live)
1. Create your account at `admob.google.com`, complete **W-8BEN** (Vietnam individual, **DO NOT** tick US tax treaty claim!) + **Singapore Tax Info**, and add your Vietnam USD bank account (SWIFT).
2. Add app **Hopstop: Bunny Jam (Android)** in AdMob and create 2 Ad Units:
   - 1 **Rewarded** Ad Unit
   - 1 **Interstitial** Ad Unit
3. Replace `pub-0000000000000000` in `public/app-ads.txt` with your real AdMob Publisher ID and push to Vercel.
4. Add 3 GitHub Repository Secrets:
   - `ADMOB_ANDROID_APP_ID` (`ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY`)
   - `VITE_ADMOB_ANDROID_REWARDED_ID` (`ca-app-pub-XXXXXXXXXXXXXXXX/ZZZZZZZZZZ`)
   - `VITE_ADMOB_ANDROID_INTERSTITIAL_ID` (`ca-app-pub-XXXXXXXXXXXXXXXX/WWWWWWWWWW`)
5. Run GitHub Actions with `admob_env = production`, `version_code = 3`, download the signed `.aab`, upload to **Production** on Google Play Console, and publish!
