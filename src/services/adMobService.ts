import { getNativePlatform, isNativeMobilePlatform } from './nativeBridge';

/** AdMob integration. Ads are disabled for players who may be under 16.
 * For other players, UMP must allow ad requests before the SDK is initialized.
 * Test IDs are used unless production is explicitly configured.
 */

const AGE_STORAGE_KEY = 'hopstop_age_profile_v2';

// Official Google AdMob Test Ad Unit IDs (safe for dev & Play Console Closed Testing)
const GOOGLE_TEST_IDS = {
  android: {
    rewarded: 'ca-app-pub-3940256099942544/5224354917'
  },
  ios: {
    rewarded: 'ca-app-pub-3940256099942544/1712485313'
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
  reason: 'earned' | 'dismissed' | 'unavailable' | 'offline' | 'web_demo' | 'no_ads';
}

export function createAgeProfile(birthYear: number, currentYear = new Date().getFullYear()): PlayerAgeProfile {
  if (!Number.isInteger(birthYear) || birthYear > currentYear || birthYear < currentYear - 120) {
    throw new Error('Invalid birth year');
  }
  // With year alone, a birthday may not yet have occurred. Treat boundary years conservatively.
  const youngestPossibleAge = currentYear - birthYear - 1;
  return {
    birthYear,
    isChildDirected: youngestPossibleAge < 13,
    isUnderConsentAge: youngestPossibleAge < 16,
    recordedAt: Date.now()
  };
}

export function loadAgeProfile(): PlayerAgeProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(AGE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlayerAgeProfile>;
    if (typeof parsed.birthYear !== 'number') return null;
    return createAgeProfile(parsed.birthYear);
  } catch {
    return null;
  }
}

export function saveAgeProfile(birthYear: number): PlayerAgeProfile {
  const profile = createAgeProfile(birthYear);
  try {
    localStorage.setItem(AGE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors.
  }
  return profile;
}

class AdMobMonetizationService {
  private noAdsOwned = false;
  public setNoAdsOwned(owned: boolean): void {
    if (this.noAdsOwned === owned) return;
    this.noAdsOwned = owned;
    this.consentRevision++;
    this.rewardedReady = false;
    if (!owned && this.initialized && this.canRequestAds) void this.preloadRewarded();
  }
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private canRequestAds = false;
  private privacyOptionsRequired = false;
  private childSafeOnly = false;
  private ageProfile: PlayerAgeProfile | null = null;
  private rewardedReady = false;
  private rewardedLoad: Promise<boolean> | null = null;
  private consentRevision = 0;

  public isTestingMode(): boolean {
    return import.meta.env.VITE_ADMOB_ENV !== 'production';
  }

  public isPrivacyOptionsAvailable(): boolean {
    return isNativeMobilePlatform() && this.privacyOptionsRequired;
  }

  private getRewardedUnitId(): string {
    const platform = getNativePlatform() === 'ios' ? 'ios' : 'android';
    if (this.isTestingMode()) return GOOGLE_TEST_IDS[platform].rewarded;
    return platform === 'ios'
      ? import.meta.env.VITE_ADMOB_IOS_REWARDED_ID || GOOGLE_TEST_IDS.ios.rewarded
      : import.meta.env.VITE_ADMOB_ANDROID_REWARDED_ID || GOOGLE_TEST_IDS.android.rewarded;
  }

  public async initialize(ageProfile: PlayerAgeProfile): Promise<void> {
    this.ageProfile = ageProfile;
    if (this.noAdsOwned) return;
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.childSafeOnly = ageProfile.isChildDirected || ageProfile.isUnderConsentAge;
    // Until child-directed ad delivery is independently verified, do not initialize
    // the ads or consent SDK for users who might be under 16.
    if (this.childSafeOnly) return;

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
          // A failed consent request is not permission to request ads.
          this.canRequestAds = false;
          return;
        }
        if (!this.canRequestAds || this.noAdsOwned) return;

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
      // Block ad requests immediately and invalidate any load started under old choices.
      this.canRequestAds = false;
      this.rewardedReady = false;
      this.consentRevision++;
      await AdMob.showPrivacyOptionsForm();
      // Let any old load settle before replacing the SDK's cached ad.
      if (this.rewardedLoad) await this.rewardedLoad;
      const info = await AdMob.requestConsentInfo({ tagForUnderAgeOfConsent: false });
      this.canRequestAds = info.canRequestAds;
      this.privacyOptionsRequired = info.privacyOptionsRequirementStatus === 'REQUIRED';
      if (this.canRequestAds && this.initialized) {
        void this.preloadRewarded();
      } else if (this.canRequestAds && this.ageProfile) {
        await this.initialize(this.ageProfile);
      }
      return true;
    } catch {
      return false;
    }
  }

  public async preloadRewarded(): Promise<boolean> {
    if (this.noAdsOwned || !isNativeMobilePlatform() || !this.initialized || !this.canRequestAds) return false;
    if (this.rewardedLoad) return this.rewardedLoad;
    const revision = this.consentRevision;
    const load = (async () => {
      try {
        const { AdMob } = await import('@capacitor-community/admob');
        await AdMob.prepareRewardVideoAd({
          adId: this.getRewardedUnitId(),
          isTesting: this.isTestingMode(),
          npa: this.childSafeOnly
        });
        this.rewardedReady = revision === this.consentRevision && this.canRequestAds;
        return this.rewardedReady;
      } catch {
        this.rewardedReady = false;
        return false;
      }
    })();
    this.rewardedLoad = load;
    try {
      return await load;
    } finally {
      if (this.rewardedLoad === load) this.rewardedLoad = null;
    }
  }

  public async showRewardedAd(): Promise<RewardedAdOutcome> {
    if (this.noAdsOwned && isNativeMobilePlatform()) return { rewarded: true, reason: 'no_ads' };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { rewarded: false, reason: 'offline' };
    }

    // On web preview (Vercel / local browser), allow instant free preview so web testing never breaks
    if (!isNativeMobilePlatform()) {
      return { rewarded: true, reason: 'web_demo' };
    }

    // A launch-time network/consent error must not permanently disable retry.
    if (!this.initialized && this.ageProfile && !this.childSafeOnly) {
      await this.initialize(this.ageProfile);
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
      if (this.noAdsOwned || !this.canRequestAds || !this.rewardedReady) return { rewarded: false, reason: 'unavailable' };

      this.rewardedReady = false;
      const rewardItem = await AdMob.showRewardVideoAd();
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


}

export const adMobService = new AdMobMonetizationService();
