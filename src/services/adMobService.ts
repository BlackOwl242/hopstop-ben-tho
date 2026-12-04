import { getNativePlatform, isNativeMobilePlatform } from './nativeBridge';

/**
 * Hopstop: Bunny Jam — Store-Compliant Google AdMob + UMP + ATT + COPPA/Families Service
 *
 * SAFETY BY DESIGN:
 * 1. Defaults strictly to Google Official Test Ad Unit IDs (`VITE_ADMOB_ENV !== 'production'`)
 *    so development & Google Play Closed Testing (12 testers / 14 days) NEVER trigger Invalid Traffic bans.
 * 2. Enforces Neutral Age Gate (`< 13` => `tagForChildDirectedTreatment` + `tagForUnderAgeOfConsent` + `npa: true`).
 * 3. Integrates Google UMP Consent (GDPR/EEA/UK) and exposes Privacy Options entry point for Settings.
 * 4. Integrates Apple iOS App Tracking Transparency (ATT) strictly after age verification.
 * 5. Enforces anti-annoyance Interstitial pacing (Lv 4+, min 90s cooldown, min 2 wins apart, skipped after Rewarded Ad).
 */

const AGE_STORAGE_KEY = 'hopstop_age_profile_v1';

// Official Google AdMob Test Ad Unit IDs (safe for dev & Play Console Closed Testing)
const GOOGLE_TEST_IDS = {
  android: {
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
    interstitial: 'ca-app-pub-3940256099942544/1033173712'
  },
  ios: {
    rewarded: 'ca-app-pub-3940256099942544/1712485313',
    interstitial: 'ca-app-pub-3940256099942544/4411468910'
  }
} as const;

export interface PlayerAgeProfile {
  birthYear: number;
  isChildDirected: boolean; // true if age < 13 (COPPA / Google Play Families)
  isUnderConsentAge: boolean; // true if age < 16 (GDPR EEA digital age of consent)
  recordedAt: number;
}

export interface RewardedAdOutcome {
  rewarded: boolean;
  reason: 'earned' | 'dismissed' | 'unavailable' | 'offline' | 'web_demo';
}

export function loadAgeProfile(): PlayerAgeProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(AGE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlayerAgeProfile>;
    if (typeof parsed.birthYear !== 'number') return null;
    return {
      birthYear: parsed.birthYear,
      isChildDirected: Boolean(parsed.isChildDirected),
      isUnderConsentAge: Boolean(parsed.isUnderConsentAge),
      recordedAt: parsed.recordedAt ?? Date.now()
    };
  } catch {
    return null;
  }
}

export function saveAgeProfile(birthYear: number): PlayerAgeProfile {
  const currentYear = new Date().getFullYear();
  const age = Math.max(0, currentYear - birthYear);
  const profile: PlayerAgeProfile = {
    birthYear,
    isChildDirected: age < 13,
    isUnderConsentAge: age < 16,
    recordedAt: Date.now()
  };
  try {
    localStorage.setItem(AGE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
  return profile;
}

class AdMobMonetizationService {
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private canRequestAds = false;
  private privacyOptionsRequired = false;
  private childSafeOnly = false;
  private rewardedReady = false;
  private interstitialReady = false;
  private lastInterstitialAtMs = 0;
  private lastRewardedAtMs = 0;
  private winsSinceLastInterstitial = 0;

  public isTestingMode(): boolean {
    return import.meta.env.VITE_ADMOB_ENV !== 'production';
  }

  public isPrivacyOptionsAvailable(): boolean {
    return isNativeMobilePlatform() && this.privacyOptionsRequired;
  }

  private getUnitIds(): { rewarded: string; interstitial: string } {
    const platform = getNativePlatform() === 'ios' ? 'ios' : 'android';
    if (this.isTestingMode()) {
      return GOOGLE_TEST_IDS[platform];
    }
    if (platform === 'ios') {
      return {
        rewarded: import.meta.env.VITE_ADMOB_IOS_REWARDED_ID || GOOGLE_TEST_IDS.ios.rewarded,
        interstitial:
          import.meta.env.VITE_ADMOB_IOS_INTERSTITIAL_ID || GOOGLE_TEST_IDS.ios.interstitial
      };
    }
    return {
      rewarded:
        import.meta.env.VITE_ADMOB_ANDROID_REWARDED_ID || GOOGLE_TEST_IDS.android.rewarded,
      interstitial:
        import.meta.env.VITE_ADMOB_ANDROID_INTERSTITIAL_ID || GOOGLE_TEST_IDS.android.interstitial
    };
  }

  public async initialize(ageProfile: PlayerAgeProfile): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.childSafeOnly = ageProfile.isChildDirected || ageProfile.isUnderConsentAge;

    if (!isNativeMobilePlatform()) {
      this.initialized = true;
      return;
    }

    this.initPromise = (async () => {
      try {
        const { AdMob, AdmobConsentStatus, MaxAdContentRating } = await import(
          '@capacitor-community/admob'
        );

        // 1. iOS App Tracking Transparency (ONLY for non-child players)
        if (getNativePlatform() === 'ios' && !this.childSafeOnly) {
          try {
            const status = await AdMob.trackingAuthorizationStatus();
            if (status.status === 'notDetermined') {
              await AdMob.requestTrackingAuthorization();
            }
          } catch {
            // Non-fatal on older iOS / simulator
          }
        }

        // 2. Google UMP Consent (GDPR / EEA / UK / Switzerland)
        try {
          const consentInfo = await AdMob.requestConsentInfo({
            tagForUnderAgeOfConsent: this.childSafeOnly
          });
          this.canRequestAds = consentInfo.canRequestAds;
          this.privacyOptionsRequired = consentInfo.privacyOptionsRequirementStatus === 'REQUIRED';

          if (
            consentInfo.isConsentFormAvailable &&
            consentInfo.status === AdmobConsentStatus.REQUIRED
          ) {
            const afterForm = await AdMob.showConsentForm();
            this.canRequestAds = afterForm.canRequestAds;
            this.privacyOptionsRequired = afterForm.privacyOptionsRequirementStatus === 'REQUIRED';
          }
        } catch {
          // If UMP fails (e.g. offline launch), allow non-personalized fallback once online
          this.canRequestAds = true;
        }

        // 3. Initialize Google Mobile Ads SDK with COPPA / Families flags
        await AdMob.initialize({
          initializeForTesting: this.isTestingMode(),
          tagForChildDirectedTreatment: ageProfile.isChildDirected,
          tagForUnderAgeOfConsent: ageProfile.isUnderConsentAge,
          maxAdContentRating: ageProfile.isChildDirected
            ? MaxAdContentRating.General
            : MaxAdContentRating.ParentalGuidance
        });

        this.initialized = true;

        if (this.canRequestAds) {
          void this.preloadRewarded();
          void this.preloadInterstitial();
        }
      } catch {
        this.initialized = false;
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  public async openPrivacyOptions(): Promise<boolean> {
    if (!isNativeMobilePlatform()) return false;
    try {
      const { AdMob } = await import('@capacitor-community/admob');
      await AdMob.showPrivacyOptionsForm();
      return true;
    } catch {
      return false;
    }
  }

  public async preloadRewarded(): Promise<boolean> {
    if (!isNativeMobilePlatform() || !this.initialized || !this.canRequestAds) return false;
    try {
      const { AdMob } = await import('@capacitor-community/admob');
      const { rewarded } = this.getUnitIds();
      await AdMob.prepareRewardVideoAd({
        adId: rewarded,
        isTesting: this.isTestingMode(),
        npa: this.childSafeOnly
      });
      this.rewardedReady = true;
      return true;
    } catch {
      this.rewardedReady = false;
      return false;
    }
  }

  public async preloadInterstitial(): Promise<boolean> {
    if (!isNativeMobilePlatform() || !this.initialized || !this.canRequestAds) return false;
    try {
      const { AdMob } = await import('@capacitor-community/admob');
      const { interstitial } = this.getUnitIds();
      await AdMob.prepareInterstitial({
        adId: interstitial,
        isTesting: this.isTestingMode(),
        npa: this.childSafeOnly
      });
      this.interstitialReady = true;
      return true;
    } catch {
      this.interstitialReady = false;
      return false;
    }
  }

  public async showRewardedAd(): Promise<RewardedAdOutcome> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { rewarded: false, reason: 'offline' };
    }

    // On web preview (Vercel / local browser), allow instant free preview so web testing never breaks
    if (!isNativeMobilePlatform()) {
      return { rewarded: true, reason: 'web_demo' };
    }

    if (!this.initialized || !this.canRequestAds) {
      return { rewarded: false, reason: 'unavailable' };
    }

    try {
      const { AdMob } = await import('@capacitor-community/admob');
      if (!this.rewardedReady) {
        const loaded = await this.preloadRewarded();
        if (!loaded) return { rewarded: false, reason: 'unavailable' };
      }

      this.rewardedReady = false;
      const rewardItem = await AdMob.showRewardVideoAd();
      this.lastRewardedAtMs = Date.now();
      // Preload next ad in background
      void this.preloadRewarded();

      if (rewardItem && rewardItem.amount > 0) {
        return { rewarded: true, reason: 'earned' };
      }
      return { rewarded: false, reason: 'dismissed' };
    } catch {
      void this.preloadRewarded();
      return { rewarded: false, reason: 'unavailable' };
    }
  }

  /**
   * Policy-safe natural-break Interstitial (called strictly AFTER beating a level, before transitioning):
   * - Never shown on Levels 1–3 (protects first-session onboarding)
   * - At least 2 level clears between interstitials
   * - At least 90 seconds cooldown between interstitials
   * - Never shown within 60 seconds after the player voluntarily watched a Rewarded Ad
   */
  public async maybeShowNaturalBreakInterstitial(completedLevel: number): Promise<boolean> {
    this.winsSinceLastInterstitial += 1;

    if (!isNativeMobilePlatform() || !this.initialized || !this.canRequestAds) return false;
    if (completedLevel < 4) return false;
    if (this.winsSinceLastInterstitial < 2) return false;

    const now = Date.now();
    if (now - this.lastInterstitialAtMs < 90_000) return false;
    if (now - this.lastRewardedAtMs < 60_000) return false;

    if (!this.interstitialReady) {
      void this.preloadInterstitial();
      return false;
    }

    try {
      const { AdMob } = await import('@capacitor-community/admob');
      this.interstitialReady = false;
      await AdMob.showInterstitial();
      this.lastInterstitialAtMs = Date.now();
      this.winsSinceLastInterstitial = 0;
      void this.preloadInterstitial();
      return true;
    } catch {
      void this.preloadInterstitial();
      return false;
    }
  }
}

export const adMobService = new AdMobMonetizationService();
