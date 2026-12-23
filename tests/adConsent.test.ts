import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requestConsentInfo: vi.fn(),
  showConsentForm: vi.fn(),
  showPrivacyOptionsForm: vi.fn(),
  initialize: vi.fn(),
  prepareRewardVideoAd: vi.fn(),
  showRewardVideoAd: vi.fn()
}));
vi.mock('../src/services/nativeBridge', () => ({
  isNativeMobilePlatform: () => true,
  getNativePlatform: () => 'android'
}));
vi.mock('@capacitor-community/admob', () => ({
  AdMob: mocks,
  AdmobConsentStatus: { REQUIRED: 'REQUIRED' },
  MaxAdContentRating: { General: 'G', ParentalGuidance: 'PG' }
}));

describe('Ad consent gating', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
  });

  it('does not initialize consent or ads for a player who may be under 16', async () => {
    const { adMobService, createAgeProfile } = await import('../src/services/adMobService');
    await adMobService.initialize(createAgeProfile(new Date().getFullYear() - 16));
    expect(mocks.requestConsentInfo).not.toHaveBeenCalled();
    expect(mocks.initialize).not.toHaveBeenCalled();
    expect(mocks.prepareRewardVideoAd).not.toHaveBeenCalled();
  });

  it('does not initialize or load ads when consent gathering fails', async () => {
    mocks.requestConsentInfo.mockRejectedValue(new Error('offline'));
    const { adMobService, createAgeProfile } = await import('../src/services/adMobService');
    await adMobService.initialize(createAgeProfile(1980));
    expect(mocks.initialize).not.toHaveBeenCalled();
    expect(mocks.prepareRewardVideoAd).not.toHaveBeenCalled();
  });

  it('initializes and loads ads only after UMP allows requests', async () => {
    mocks.requestConsentInfo.mockResolvedValue({ canRequestAds: true, isConsentFormAvailable: false });
    mocks.initialize.mockResolvedValue(undefined);
    mocks.prepareRewardVideoAd.mockResolvedValue(undefined);
    const { adMobService, createAgeProfile } = await import('../src/services/adMobService');
    await adMobService.initialize(createAgeProfile(1980));
    expect(mocks.initialize).toHaveBeenCalledOnce();
    expect(mocks.requestConsentInfo.mock.invocationCallOrder[0]).toBeLessThan(mocks.initialize.mock.invocationCallOrder[0]);
  });

  it('grants a reward only after the SDK reports the reward was earned', async () => {
    mocks.requestConsentInfo.mockResolvedValue({ canRequestAds: true, isConsentFormAvailable: false });
    mocks.initialize.mockResolvedValue(undefined);
    mocks.prepareRewardVideoAd.mockResolvedValue(undefined);
    mocks.showRewardVideoAd.mockResolvedValue({ amount: 1, type: 'reward' });
    const { adMobService, createAgeProfile } = await import('../src/services/adMobService');
    await adMobService.initialize(createAgeProfile(1980));
    const result = await adMobService.showRewardedAd();
    expect(result).toEqual({ rewarded: true, reason: 'earned' });
  });

  it('does not grant a reward when the ad is closed or fails', async () => {
    mocks.requestConsentInfo.mockResolvedValue({ canRequestAds: true, isConsentFormAvailable: false });
    mocks.initialize.mockResolvedValue(undefined);
    mocks.prepareRewardVideoAd.mockResolvedValue(undefined);
    mocks.showRewardVideoAd.mockRejectedValue(new Error('dismissed'));
    const { adMobService, createAgeProfile } = await import('../src/services/adMobService');
    await adMobService.initialize(createAgeProfile(1980));
    const result = await adMobService.showRewardedAd();
    expect(result.rewarded).toBe(false);
  });


  it('retries consent after a launch-time error before attempting to show an ad', async () => {
    mocks.requestConsentInfo.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ canRequestAds: true, isConsentFormAvailable: false });
    mocks.initialize.mockResolvedValue(undefined);
    mocks.prepareRewardVideoAd.mockResolvedValue(undefined);
    mocks.showRewardVideoAd.mockResolvedValue({ amount: 1, type: 'reward' });
    const { adMobService, createAgeProfile } = await import('../src/services/adMobService');
    await adMobService.initialize(createAgeProfile(1980));
    expect((await adMobService.showRewardedAd()).rewarded).toBe(true);
    expect(mocks.requestConsentInfo).toHaveBeenCalledTimes(2);
  });

  it('never shows an ad loaded under stale privacy choices', async () => {
    let finishLoad!: () => void;
    const oldLoad = new Promise<void>(resolve => { finishLoad = resolve; });
    mocks.requestConsentInfo
      .mockResolvedValueOnce({ canRequestAds: true, isConsentFormAvailable: false })
      .mockResolvedValueOnce({ canRequestAds: false, privacyOptionsRequirementStatus: 'REQUIRED' });
    mocks.initialize.mockResolvedValue(undefined);
    mocks.prepareRewardVideoAd.mockReturnValue(oldLoad);
    mocks.showPrivacyOptionsForm.mockResolvedValue(undefined);
    const { adMobService, createAgeProfile } = await import('../src/services/adMobService');
    await adMobService.initialize(createAgeProfile(1980));
    await vi.waitFor(() => expect(mocks.prepareRewardVideoAd).toHaveBeenCalledOnce());
    const changingPrivacy = adMobService.openPrivacyOptions();
    await vi.waitFor(() => expect(mocks.showPrivacyOptionsForm).toHaveBeenCalledOnce());
    finishLoad();
    await changingPrivacy;
    expect((await adMobService.showRewardedAd()).rewarded).toBe(false);
    expect(mocks.showRewardVideoAd).not.toHaveBeenCalled();
  });

  it('grants the ad-free benefit without initializing or loading advertising', async () => {
    const { adMobService, createAgeProfile } = await import('../src/services/adMobService');
    adMobService.setNoAdsOwned(true);
    await adMobService.initialize(createAgeProfile(1980));
    expect(await adMobService.showRewardedAd()).toEqual({ rewarded: true, reason: 'no_ads' });
    expect(mocks.requestConsentInfo).not.toHaveBeenCalled();
    expect(mocks.initialize).not.toHaveBeenCalled();
    expect(mocks.prepareRewardVideoAd).not.toHaveBeenCalled();
  });

  it('invalidates loaded ads when ad-free ownership becomes active', async () => {
    mocks.requestConsentInfo.mockResolvedValue({ canRequestAds: true, isConsentFormAvailable: false });
    mocks.initialize.mockResolvedValue(undefined);
    mocks.prepareRewardVideoAd.mockResolvedValue(undefined);
    const { adMobService, createAgeProfile } = await import('../src/services/adMobService');
    await adMobService.initialize(createAgeProfile(1980));
    adMobService.setNoAdsOwned(true);
    expect(await adMobService.showRewardedAd()).toEqual({ rewarded: true, reason: 'no_ads' });
    expect(mocks.showRewardVideoAd).not.toHaveBeenCalled();
  });

});
