import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, X } from 'lucide-react';
import { soundJuice } from './audio/SoundJuiceEngine';
import {
  AppLanguage,
  BUNNY_COLOR_EN_NAMES,
  SEASON_EN_LABELS,
  detectInitialLanguage,
  getWorldTitle,
  localizeSimMessage,
  saveLanguage,
  tr
} from './i18n/locale';
import {
  PlayerAgeProfile,
  adMobService,
  loadAgeProfile,
  saveAgeProfile
} from './services/adMobService';
import {
  PRIVACY_POLICY_URL,
  initNativeShell,
  isLowMemoryMobileDevice,
  isNativeMobilePlatform,
  openExternalUrl
} from './services/nativeBridge';
import { noAdsBilling, type BillingStatus } from './services/noAdsBilling';
import { AgeGateModal } from './ui/AgeGateModal';
import { SplashLoadingScreen } from './ui/SplashLoadingScreen';
import {
  findBestHintCartId,
  generateEndlessLevelState
} from './core/endlessGenerator';
import { getFormationViName } from './core/formations';
import { VIP_BAY_COIN_PRICE, purchaseVipBayWithCoins } from './core/vipPurchase';
import {
  DAILY_TREAT_CALENDAR,
  EPISODE_SIZE,
  HEART_REFILL_COST_COINS,
  MAX_HEARTS,
  VictoryStarCriterion,
  canClaimDailyTreat,
  computeLevelVictoryStars,
  getEpisodeChestReward,
  getLocalDateKey,
  getVictoryStarBreakdown,
  syncHeartsRegen
} from './core/sagaSystem';
import {
  applyArrangeBooster,
  applyJumbleBooster,
  applySecondChanceRevive,
  applyUndoMove,
  claimRewardedExtraBay,
  handleTapCart,
  stepSimulation,
  unlockExtraPlusBay
} from './core/simulation';
import {
  BoosterKind,
  CartClass,
  GraphicsQualityMode,
  LevelSimulationState,
  PlayerMetaProgress
} from './core/types';
import { computeUpgradeVictoryCoinBonus } from './core/upgradeBonuses';
import {
  FeatureDiscoveryItem,
  detectLevelDiscoveries,
  getUnseenDiscoveriesForLevel,
  loadSeenDiscoveryIds,
  saveSeenDiscoveryIds
} from './core/featureDiscovery';
import { ThreeGameScene } from './render/ThreeGameScene';
import {
  ALL_SEASON_IDS,
  BUNNY_BREEDS,
  SEASON_CONFIGS,
  SeasonId,
  resolveSeasonForLevel,
  resolveWorldThemeForLevel
} from './themes/WorldThemeRegistry';
import {
  CloudTransitionOverlay,
  CloudTransitionState
} from './ui/CloudTransitionOverlay';
import {
  FocusModeTransitionOverlay,
  FocusModeTransitionState
} from './ui/FocusModeTransitionOverlay';
import { DailyRewardModal } from './ui/DailyRewardModal';
import {
  BalloonVipIcon,
  CameraTiltIcon,
  CarrotCoinIcon,
  CottageHomeIcon,
  FocusContrastIcon,
  GearSettingsIcon,
  GoldStarIcon,
  GraphicsDisplayIcon,
  GuideBookIcon,
  HapticsWoodIcon,
  HintLanternIcon,
  HornArrangeIcon,
  MagicOrbJumbleIcon,
  MagnetBoostIcon,
  RecenterCrosshairIcon,
  RouteArrowIcon,
  RubyHeartIcon,
  SagaMapIcon,
  SirenBeaconIcon,
  SoundWoodIcon,
  StreakBadgeIcon,
  TapHandIcon,
  ToyCameraIcon,
  TreasureChestIcon,
  UndoWoodIcon,
  WeatherArtIcon,
  ZoomMinusIcon,
  ZoomPlusIcon
} from './ui/GameIcons';
import { HomeMenuScreen } from './ui/HomeMenuScreen';
import { PreLevelLaunchOptions, PreLevelSheet } from './ui/PreLevelSheet';
import { SagaMapModal } from './ui/SagaMapModal';
import { SanctuaryModal } from './ui/SanctuaryModal';
import { ShowroomModal } from './ui/ShowroomModal';
import { FeatureDiscoveryModal } from './ui/FeatureDiscoveryModal';

const STORAGE_KEY = 'bunny_cart_jam_meta_v2';
const GFX_STORAGE_KEY = 'hopstop_graphics_quality_v1';

function loadSavedGraphicsQuality(): GraphicsQualityMode {
  try {
    const raw = localStorage.getItem(GFX_STORAGE_KEY);
    if (raw === 'smooth' || raw === 'high' || raw === 'rtx') return raw;
  } catch {
    // Ignore storage access errors
  }
  return isLowMemoryMobileDevice() ? 'smooth' : 'high';
}

const DEFAULT_META: PlayerMetaProgress = {
  currentLevel: 1,
  highestLevel: 1,
  coins: 280,
  winStreak: 0,
  failStreakOnCurrent: 0,
  boosters: {
    vip: 3,
    arrange: 3,
    jumble: 3,
    magnet: 2
  },
  hearts: MAX_HEARTS,
  lastHeartRegenAt: Date.now(),
  levelStars: {},
  claimedChestLevels: [],
  dailyStreakDay: 0,
  lastDailyClaimDate: null,
  cartStars: {
    scooter: 1,
    stroller: 1,
    pickup: 1,
    trolley: 1,
    convertible: 1,
    wagon: 1,
    double_decker: 2,
    articulated_bus: 1,
    mega_coach: 1,
    mega_train: 2,
    giant_carrier: 1,
    twin_color: 1,
    rainbow: 2
  },
  sanctuaryZones: {
    berry_patch: 1
  },
  totalBunniesRescued: 0,
  claimedQuestIds: [],
  unlockedWorlds: [0],
  soundEnabled: true,
  hapticsEnabled: true,
  colorblindBadges: false
};

function loadSavedMeta(): PlayerMetaProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_META;
    const parsed = JSON.parse(raw) as Partial<PlayerMetaProgress>;
    const merged: PlayerMetaProgress = {
      ...DEFAULT_META,
      ...parsed,
      boosters: { ...DEFAULT_META.boosters, ...(parsed.boosters ?? {}) },
      cartStars: { ...DEFAULT_META.cartStars, ...(parsed.cartStars ?? {}) },
      sanctuaryZones: { ...DEFAULT_META.sanctuaryZones, ...(parsed.sanctuaryZones ?? {}) },
      levelStars: parsed.levelStars ?? {},
      claimedChestLevels: parsed.claimedChestLevels ?? []
    };
    const synced = syncHeartsRegen(merged, Date.now());
    return {
      ...merged,
      hearts: synced.hearts,
      lastHeartRegenAt: synced.lastHeartRegenAt
    };
  } catch {
    return DEFAULT_META;
  }
}

export const App: React.FC = () => {
  const [meta, setMeta] = useState<PlayerMetaProgress>(() => loadSavedMeta());
  const metaRef = useRef<PlayerMetaProgress>(meta);
  metaRef.current = meta;

  const simRef = useRef<LevelSimulationState>(null!);
  if (simRef.current === null) {
    simRef.current = generateEndlessLevelState(meta.currentLevel, meta.failStreakOnCurrent, meta.winStreak);
  }
  const usedReviveRef = useRef(false);

  const [, setHudTick] = useState(0);
  const [viewMode, setViewMode] = useState<'menu' | 'playing'>('menu');
  const viewModeRef = useRef<'menu' | 'playing'>('menu');
  viewModeRef.current = viewMode;
  const [pauseOpen, setPauseOpen] = useState(false);
  const [showroomOpen, setShowroomOpen] = useState(false);
  const [sanctuaryOpen, setSanctuaryOpen] = useState(false);
  const [sagaMapOpen, setSagaMapOpen] = useState(false);
  const [dailyModalOpen, setDailyModalOpen] = useState(false);
  const [preLevelTarget, setPreLevelTarget] = useState<number | null>(null);
  const [cameraDrawerOpen, setCameraDrawerOpen] = useState(false);
  const [extraBayOfferOpen, setExtraBayOfferOpen] = useState(false);
  const [vipPurchaseOpen, setVipPurchaseOpen] = useState(false);
  const vipPurchaseOpenRef = useRef(false);
  const extraBayOfferOpenRef = useRef(false);
  const [seasonOverride, setSeasonOverride] = useState<SeasonId | null>(null);
  const [lang, setLang] = useState<AppLanguage>(() => detectInitialLanguage());
  const langRef = useRef<AppLanguage>(lang);
  langRef.current = lang;

  const [splashDone, setSplashDone] = useState(false);

  const [ageProfile, setAgeProfile] = useState<PlayerAgeProfile | null>(() => loadAgeProfile());
  const [noAdsOwned, setNoAdsOwned] = useState(false);
  const noAdsOwnedRef = useRef(false);
  const [billingReady, setBillingReady] = useState(!isNativeMobilePlatform());
  const [billingConfigured, setBillingConfigured] = useState(false);
  const [noAdsPrice, setNoAdsPrice] = useState<string | null>(null);
  const [billingBusy, setBillingBusy] = useState(false);
  const [adBusy, setAdBusy] = useState(false);
  const adBusyRef = useRef(false);
  const showRewardedOffers = !isNativeMobilePlatform() || noAdsOwned || Boolean(ageProfile && !ageProfile.isUnderConsentAge && !ageProfile.isChildDirected);
  const showRewardedOffersRef = useRef(showRewardedOffers);
  showRewardedOffersRef.current = showRewardedOffers;
  const [doubledWinCoins, setDoubledWinCoins] = useState(false);
  const [privacyOptionsReady, setPrivacyOptionsReady] = useState(false);

  const [lastEarnedStars, setLastEarnedStars] = useState<1 | 2 | 3>(3);
  const [lastWinBreakdown, setLastWinBreakdown] = useState<VictoryStarCriterion[]>([]);
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQualityMode>(() =>
    loadSavedGraphicsQuality()
  );
  const graphicsQualityRef = useRef<GraphicsQualityMode>(graphicsQuality);
  graphicsQualityRef.current = graphicsQuality;
  const [showFpsHud, setShowFpsHud] = useState(false);
  const [highContrastMode, setHighContrastMode] = useState(false);
  const highContrastModeRef = useRef(false);
  highContrastModeRef.current = highContrastMode;
  const [focusTransition, setFocusTransition] = useState<FocusModeTransitionState | null>(null);
  const focusTransitionBusyRef = useRef(false);
  const focusTimersRef = useRef<number[]>([]);
  const focusRafsRef = useRef<number[]>([]);
  const [nextHeartInSec, setNextHeartInSec] = useState(0);
  const [departingEast, setDepartingEast] = useState(false);
  const [cloudTransition, setCloudTransition] = useState<CloudTransitionState | null>(null);
  const transitionTimersRef = useRef<number[]>([]);

  const toastBoxRef = useRef<HTMLDivElement | null>(null);
  const toastTextRef = useRef<HTMLSpanElement | null>(null);
  const onboardingTipRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const modalOverlayActiveRef = useRef(false);
  const seenDiscoveriesRef = useRef<Set<string>>(new Set(loadSeenDiscoveryIds()));
  const [discoveryModalItems, setDiscoveryModalItems] = useState<FeatureDiscoveryItem[]>([]);
  const [levelSessionTick, setLevelSessionTick] = useState(0);
  modalOverlayActiveRef.current =
    discoveryModalItems.length > 0 ||
    extraBayOfferOpen ||
    vipPurchaseOpen ||
    showroomOpen ||
    sanctuaryOpen ||
    pauseOpen ||
    sagaMapOpen ||
    dailyModalOpen ||
    preLevelTarget !== null;

  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const sceneControllerRef = useRef<ThreeGameScene | null>(null);
  const progressBarFillRef = useRef<HTMLDivElement | null>(null);
  const queueCountSpanRef = useRef<HTMLSpanElement | null>(null);

  const forceHudSync = useCallback(() => {
    setHudTick(v => (v + 1) % 100000);
  }, []);

  /**
   * Zero-React-re-render HUD sync for high-frequency gameplay counters (progress bar + remaining bunnies).
   * Eliminates full-App React reconciliations during rapid consecutive car dispatches & boarding chains!
   */
  const syncLightweightGameplayHud = useCallback(() => {
    const s = simRef.current;
    const pct =
      s.totalBunniesInitial > 0
        ? Math.round((s.boardedBunniesCount / s.totalBunniesInitial) * 100)
        : 100;
    if (progressBarFillRef.current) {
      const nextW = `${Math.max(8, pct)}%`;
      if (progressBarFillRef.current.style.width !== nextW) {
        progressBarFillRef.current.style.width = nextW;
      }
    }
    if (queueCountSpanRef.current) {
      let waitingGiants = 0;
      const gList = s.giantBunnies ?? [];
      for (let i = 0; i < gList.length; i++) {
        if (gList[i].state === 'corral') waitingGiants++;
      }
      const nextText = String(s.queue.length + waitingGiants);
      if (queueCountSpanRef.current.textContent !== nextText) {
        queueCountSpanRef.current.textContent = nextText;
      }
    }
  }, []);

  const hideToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (toastBoxRef.current) {
      toastBoxRef.current.style.opacity = '0';
      toastBoxRef.current.style.transform = 'translate3d(-50%, 6px, 0) scale(0.97)';
      toastBoxRef.current.dataset.visible = '0';
    }
    if (onboardingTipRef.current) {
      onboardingTipRef.current.style.opacity = '1';
    }
  }, []);

  /**
   * Zero-React-re-render, GPU-composited toast banner!
   * Updates text + opacity/transform directly via DOM refs so interactive gameplay
   * notifications NEVER cause a full-App React reconciliation or CSS flexbox reflow!
   */
  const showToast = useCallback(
    (msg: string, durationMs = 2800) => {
      const localized = localizeSimMessage(langRef.current, msg);
      if (toastTextRef.current) {
        toastTextRef.current.textContent = localized;
      }
      if (toastBoxRef.current) {
        toastBoxRef.current.style.opacity = '1';
        toastBoxRef.current.style.transform = 'translate3d(-50%, 0, 0) scale(1)';
        toastBoxRef.current.dataset.visible = '1';
      }
      if (onboardingTipRef.current) {
        onboardingTipRef.current.style.opacity = '0';
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        hideToast();
      }, durationMs);
    },
    [hideToast]
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      transitionTimersRef.current.forEach(id => window.clearTimeout(id));
      transitionTimersRef.current = [];
      focusTimersRef.current.forEach(id => window.clearTimeout(id));
      focusTimersRef.current = [];
      focusRafsRef.current.forEach(id => cancelAnimationFrame(id));
      focusRafsRef.current = [];
    };
  }, []);

  // Restore a verified Play receipt before deciding whether ads may initialize.
  useEffect(() => {
    if (!isNativeMobilePlatform()) { setBillingReady(true); return; }
    let cancelled = false;
    let listener: { remove: () => Promise<void> } | null = null;
    let eventRevision = 0;
    const apply = (status: BillingStatus) => {
      if (cancelled) return;
      noAdsOwnedRef.current = status.owned;
      adMobService.setNoAdsOwned(status.owned);
      setNoAdsOwned(status.owned);
      setBillingConfigured(status.configured);
    };
    const start = async () => {
      listener = await noAdsBilling.subscribe(status => { eventRevision++; apply(status); });
      if (cancelled) { void listener?.remove(); return; }
      const cachedRevision = eventRevision;
      const cached = await noAdsBilling.getCached();
      if (cancelled) return;
      if (eventRevision === cachedRevision) apply(cached);
      const restoreRevision = eventRevision;
      const restored = await noAdsBilling.restore(noAdsOwnedRef.current);
      if (cancelled) return;
      if (eventRevision === restoreRevision) apply(restored);
      setBillingReady(true);
      const offer = await noAdsBilling.getOffer();
      if (!cancelled) setNoAdsPrice(offer.state === 'available' ? offer.price ?? null : null);
    };
    void start();
    const refresh = () => {
      const revision = eventRevision;
      if (!document.hidden) void noAdsBilling.restore(noAdsOwnedRef.current).then(status => {
        if (revision === eventRevision) apply(status);
      });
    };
    document.addEventListener('visibilitychange', refresh);
    return () => { cancelled = true; document.removeEventListener('visibilitychange', refresh); void listener?.remove(); };
  }, []);

  // Do not request ads while restoring a non-consumable purchase.
  useEffect(() => {
    if (!billingReady || noAdsOwned) return;
    if (ageProfile) {
      void adMobService.initialize(ageProfile).then(() => {
        setPrivacyOptionsReady(adMobService.isPrivacyOptionsAvailable());
      });
    } else if (!isNativeMobilePlatform()) {
      void adMobService.initialize({ birthYear: new Date().getFullYear() - 20, isChildDirected: false, isUnderConsentAge: false, recordedAt: Date.now() });
    }
  }, [ageProfile, billingReady, noAdsOwned]);

  const handleBillingAction = async (action: 'buy' | 'restore') => {
    if (billingBusy) return;
    setBillingBusy(true);
    try {
      let result = action === 'buy' ? await noAdsBilling.purchase() : await noAdsBilling.restore(noAdsOwnedRef.current);
      if (action === 'buy' && result.state === 'billing_unavailable') {
        // This also recovers an already-owned item if Play rejected a duplicate purchase.
        result = await noAdsBilling.restore(noAdsOwnedRef.current);
      }
      noAdsOwnedRef.current = result.owned;
      adMobService.setNoAdsOwned(result.owned);
      setNoAdsOwned(result.owned);
      if (result.owned) showToast(tr(lang, 'Ad-free purchase restored!', 'Đã kích hoạt gói bỏ quảng cáo!'));
      else if (result.pending) showToast(tr(lang, 'Payment pending. Benefits start after payment completes.', 'Thanh toán đang chờ. Quyền lợi sẽ mở sau khi thanh toán hoàn tất.'));
      else if (result.state !== 'cancelled') showToast(tr(lang, 'Purchase not available. Please try again later.', 'Chưa thể mua hoặc khôi phục. Vui lòng thử lại sau.'));
    } finally { setBillingBusy(false); }
  };

  const handleConfirmBirthYear = useCallback((birthYear: number) => {
    const profile = saveAgeProfile(birthYear);
    setAgeProfile(profile);
  }, []);

  const handleToggleLanguage = useCallback(() => {
    setLang(prev => {
      const next: AppLanguage = prev === 'en' ? 'vi' : 'en';
      saveLanguage(next);
      return next;
    });
    hideToast();
  }, [hideToast]);

  const handleToggleSound = useCallback(() => {
    const next = !metaRef.current.soundEnabled;
    soundJuice.setSoundEnabled(next);
    setMeta(prev => ({ ...prev, soundEnabled: next }));
  }, []);

  const handleToggleHaptics = useCallback(() => {
    const next = !metaRef.current.hapticsEnabled;
    soundJuice.setHapticsEnabled(next);
    setMeta(prev => ({ ...prev, hapticsEnabled: next }));
  }, []);

  const handleOpenPrivacyOptions = useCallback(async () => {
    const opened = await adMobService.openPrivacyOptions();
    if (!opened) {
      openExternalUrl(PRIVACY_POLICY_URL);
    }
  }, []);

  // Native Android Hardware Back Button + StatusBar + SplashScreen lifecycle
  useEffect(() => {
    let dispose: (() => void) | null = null;
    void initNativeShell(() => {
      if (adBusyRef.current) return true;
      if (vipPurchaseOpenRef.current) {
        vipPurchaseOpenRef.current = false;
        setVipPurchaseOpen(false);
        return true;
      }
      if (extraBayOfferOpenRef.current) {
        extraBayOfferOpenRef.current = false;
        setExtraBayOfferOpen(false);
        return true;
      }
      if (discoveryModalItems.length > 0) {
        setDiscoveryModalItems([]);
        return true;
      }
      if (preLevelTarget !== null) {
        setPreLevelTarget(null);
        return true;
      }
      if (dailyModalOpen) {
        setDailyModalOpen(false);
        return true;
      }
      if (showroomOpen) {
        setShowroomOpen(false);
        return true;
      }
      if (sanctuaryOpen) {
        setSanctuaryOpen(false);
        return true;
      }
      if (sagaMapOpen) {
        setSagaMapOpen(false);
        return true;
      }
      if (pauseOpen) {
        setPauseOpen(false);
        return true;
      }
      if (cameraDrawerOpen) {
        setCameraDrawerOpen(false);
        return true;
      }
      if (viewModeRef.current === 'playing') {
        setPauseOpen(true);
        return true;
      }
      return false;
    }).then(fn => {
      dispose = fn;
    });
    return () => {
      dispose?.();
    };
  }, [discoveryModalItems.length, preLevelTarget, dailyModalOpen, showroomOpen, sanctuaryOpen, sagaMapOpen, pauseOpen, cameraDrawerOpen]);

  useEffect(() => {
    const tickHearts = () => {
      const curMeta = metaRef.current;
      // Never trigger periodic React re-renders while hearts are full or player is actively solving!
      if (curMeta.hearts >= MAX_HEARTS) return;
      const synced = syncHeartsRegen(curMeta, Date.now());
      if (synced.hearts !== curMeta.hearts) {
        setMeta(prev => ({
          ...prev,
          hearts: synced.hearts,
          lastHeartRegenAt: synced.lastHeartRegenAt
        }));
      }
      if (viewModeRef.current === 'menu' || simRef.current.phase === 'overflow_failed') {
        setNextHeartInSec(prev => (prev === synced.nextHeartInSec ? prev : synced.nextHeartInSec));
      }
    };
    tickHearts();
    const interval = window.setInterval(tickHearts, 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    soundJuice.soundEnabled = meta.soundEnabled;
    soundJuice.hapticsEnabled = meta.hapticsEnabled;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(meta));
    } catch {
      // Ignore storage quota errors
    }
  }, [meta]);

  const startLevel = useCallback(
    (
      levelNum: number,
      failStreak = 0,
      winStreak = metaRef.current.winStreak,
      options?: PreLevelLaunchOptions
    ) => {
      usedReviveRef.current = false;
      setDoubledWinCoins(false);
      const nextSim = generateEndlessLevelState(levelNum, failStreak, winStreak);

      if (options?.useStarterExtraBay && nextSim.unlockedPlusBays < 3) {
        unlockExtraPlusBay(nextSim);
        setMeta(prev => ({
          ...prev,
          boosters: { ...prev.boosters, vip: Math.max(0, prev.boosters.vip - 1) }
        }));
      }
      if (options?.useStarterArrange) {
        applyArrangeBooster(nextSim);
        setMeta(prev => ({
          ...prev,
          boosters: { ...prev.boosters, arrange: Math.max(0, prev.boosters.arrange - 1) }
        }));
      }

      simRef.current = nextSim;
      if (sceneControllerRef.current) {
        sceneControllerRef.current.rebuildForLevel(nextSim, metaRef.current.cartStars);
        // Paint settled frame 0 immediately so opening a Discovery Modal shows the crisp new board underneath!
        sceneControllerRef.current.renderFrame(nextSim, metaRef.current.cartStars, 0);
      }
      setLevelSessionTick(v => v + 1);
      forceHudSync();
    },
    [forceHudSync]
  );

  // Automatically introduce core gameplay (Lv 1–2) & every newly debuted special vehicle or effect on Lv 3+!
  useEffect(() => {
    if (viewMode !== 'playing' || !splashDone || cloudTransition !== null || focusTransition !== null) {
      return;
    }
    const curSim = simRef.current;
    if (curSim.phase !== 'playing') return;
    const unseen = getUnseenDiscoveriesForLevel(curSim, seenDiscoveriesRef.current);
    if (unseen.length > 0) {
      setDiscoveryModalItems(unseen);
    }
  }, [viewMode, splashDone, cloudTransition, focusTransition, levelSessionTick]);

  const handleDismissDiscoveryModal = useCallback((acknowledgedIds: string[]) => {
    acknowledgedIds.forEach(id => seenDiscoveriesRef.current.add(id));
    saveSeenDiscoveryIds(Array.from(seenDiscoveriesRef.current));
    setDiscoveryModalItems([]);
    soundJuice.playDispatchCart();
  }, []);

  useEffect(() => {
    sceneControllerRef.current?.setMenuShowcaseMode(viewMode === 'menu');
  }, [viewMode]);

  const onSelectGraphicsQuality = useCallback((next: GraphicsQualityMode) => {
    if (next === graphicsQualityRef.current || focusTransitionBusyRef.current) return;
    try {
      localStorage.setItem(GFX_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota errors
    }

    const involvesRtx = next === 'rtx' || graphicsQualityRef.current === 'rtx';
    if (!involvesRtx) {
      setGraphicsQuality(next);
      sceneControllerRef.current?.setGraphicsQuality(next, false);
      return;
    }

    // Mask RTX Ultra shader/IBL/N8AO/shadow-map compilation behind a silky 60 FPS GPU loading curtain!
    focusTransitionBusyRef.current = true;
    focusTimersRef.current.forEach(id => window.clearTimeout(id));
    focusTimersRef.current = [];
    focusRafsRef.current.forEach(id => cancelAnimationFrame(id));
    focusRafsRef.current = [];

    soundJuice.playDispatchCart();
    setFocusTransition({
      kind: 'rtx',
      phase: 'entering',
      targetQuality: next,
      progressPct: 24
    });

    const tCover = window.setTimeout(() => {
      setFocusTransition({
        kind: 'rtx',
        phase: 'loading',
        targetQuality: next,
        progressPct: 68
      });

      const raf1 = requestAnimationFrame(() => {
        const raf2 = requestAnimationFrame(() => {
          // If enabling RTX Ultra while Focus Mode is on, turn Focus Mode off so ray-traced lighting shines immediately!
          if (next === 'rtx' && highContrastModeRef.current) {
            setHighContrastMode(false);
            sceneControllerRef.current?.setHighContrastMode(false);
          }
          setGraphicsQuality(next);
          sceneControllerRef.current?.setGraphicsQuality(next, true);

          setFocusTransition({
            kind: 'rtx',
            phase: 'loading',
            targetQuality: next,
            progressPct: 100
          });

          const tExit = window.setTimeout(() => {
            setFocusTransition({
              kind: 'rtx',
              phase: 'exiting',
              targetQuality: next,
              progressPct: 100
            });
            const tDone = window.setTimeout(() => {
              setFocusTransition(null);
              focusTransitionBusyRef.current = false;
              focusTimersRef.current = [];
              focusRafsRef.current = [];
            }, 230);
            focusTimersRef.current.push(tDone);
          }, 160);
          focusTimersRef.current.push(tExit);
        });
        focusRafsRef.current.push(raf2);
      });
      focusRafsRef.current.push(raf1);
    }, 220);

    focusTimersRef.current.push(tCover);
  }, []);

  useEffect(() => {
    sceneControllerRef.current?.setShowFpsHud(showFpsHud);
  }, [showFpsHud]);

  const onToggleHighContrast = useCallback(() => {
    if (focusTransitionBusyRef.current) return;
    focusTransitionBusyRef.current = true;

    focusTimersRef.current.forEach(id => window.clearTimeout(id));
    focusTimersRef.current = [];
    focusRafsRef.current.forEach(id => cancelAnimationFrame(id));
    focusRafsRef.current = [];

    const next = !highContrastModeRef.current;
    soundJuice.playDispatchCart();

    // Phase 1: Pure GPU-composited curtain fades in smoothly (0 main-thread WebGL work!)
    setFocusTransition({
      kind: 'focus',
      phase: 'entering',
      targetHighContrast: next,
      progressPct: 24
    });

    const tCover = window.setTimeout(() => {
      setFocusTransition({
        kind: 'focus',
        phase: 'loading',
        targetHighContrast: next,
        progressPct: 68
      });

      // Wait 2 painted frames so the loading curtain is 100% visible on screen before touching WebGL!
      const raf1 = requestAnimationFrame(() => {
        const raf2 = requestAnimationFrame(() => {
          setHighContrastMode(next);
          sceneControllerRef.current?.setHighContrastMode(next);

          setFocusTransition({
            kind: 'focus',
            phase: 'loading',
            targetHighContrast: next,
            progressPct: 100
          });

          const tExit = window.setTimeout(() => {
            setFocusTransition({
              kind: 'focus',
              phase: 'exiting',
              targetHighContrast: next,
              progressPct: 100
            });
            const tDone = window.setTimeout(() => {
              setFocusTransition(null);
              focusTransitionBusyRef.current = false;
              focusTimersRef.current = [];
              focusRafsRef.current = [];
            }, 230);
            focusTimersRef.current.push(tDone);
          }, 150);
          focusTimersRef.current.push(tExit);
        });
        focusRafsRef.current.push(raf2);
      });
      focusRafsRef.current.push(raf1);
    }, 220);

    focusTimersRef.current.push(tCover);
  }, []);

  useEffect(() => {
    const container = canvasContainerRef.current;
    if (!container) return;

    const sceneCtrl = new ThreeGameScene(
      container,
      (cartId: number) => {
        if (viewModeRef.current !== 'playing') return;
        const sim = simRef.current;
        const wasTargeting = sim.targetingBooster;
        const res = handleTapCart(sim, cartId);

        let needsReactHudSync =
          wasTargeting !== null ||
          sim.phase !== 'playing' ||
          (sim.levelNumber <= 2 && sim.moveCount <= 3);
        if (res.accepted) {
          if (wasTargeting === 'vip') {
            soundJuice.playBoosterActivate();
            showToast(sim.statusMessage, 2600);
            if (!isNativeMobilePlatform() || !metaRef.current.vipBayUnlocked) {
              setMeta(prev => ({
                ...prev,
                boosters: { ...prev.boosters, vip: Math.max(0, prev.boosters.vip - 1) }
              }));
            }
          } else if (wasTargeting === 'magnet') {
            soundJuice.playBoosterActivate();
            showToast(sim.statusMessage, 2600);
            sceneCtrl.spawnCelebrationConfetti(0, -6, 18);
            setMeta(prev => ({
              ...prev,
              boosters: { ...prev.boosters, magnet: Math.max(0, prev.boosters.magnet - 1) }
            }));
          } else if (res.soundEvent === 'rotate_group') {
            soundJuice.playRotatorTurn();
            showToast(sim.statusMessage, 2400);
          } else if (res.soundEvent === 'emergency_dispatch') {
            soundJuice.playEmergencySiren();
            showToast(sim.statusMessage, 3000);
            if (metaRef.current.hapticsEnabled) sceneCtrl.addCameraTrauma(0.10);
          } else if (res.soundEvent === 'blocked_cart') {
            soundJuice.playBlockedBump();
            showToast(sim.statusMessage, 3200);
            if (metaRef.current.hapticsEnabled) sceneCtrl.addCameraTrauma(0.24);
          } else {
            // Normal car dispatch: zero camera-trauma badge thrash & ZERO full-App React re-render!
            soundJuice.playDispatchCart();
          }
        } else if (res.soundEvent !== 'none') {
          soundJuice.playBlockedBump();
          showToast(sim.statusMessage, 2400);
          if (metaRef.current.hapticsEnabled) sceneCtrl.addCameraTrauma(0.18);
        }
        syncLightweightGameplayHud();
        if (needsReactHudSync) {
          forceHudSync();
        }
      },
      () => {
        if (viewModeRef.current !== 'playing' || modalOverlayActiveRef.current || adBusyRef.current) return;
        const sim = simRef.current;
        const cost = 45;
        if (sim.phase !== 'playing') return;
        if (sim.unlockedPlusBays < 3) {
          if (isNativeMobilePlatform() && showRewardedOffersRef.current) {
            extraBayOfferOpenRef.current = true;
            modalOverlayActiveRef.current = true;
            setExtraBayOfferOpen(true);
            return;
          }
          if (metaRef.current.coins >= cost) {
            setMeta(prev => ({ ...prev, coins: prev.coins - cost }));
            unlockExtraPlusBay(sim);
            soundJuice.playBoosterActivate();
            showToast(
              tr(
                langRef.current,
                `Unlocked Extra Bay #${4 + sim.unlockedPlusBays}!`,
                `Đã mở thêm Ô Đón Phụ #${4 + sim.unlockedPlusBays}!`
              ),
              2400
            );
            forceHudSync();
          } else {
            showToast(
              tr(
                langRef.current,
                `Need ${cost} Carrot Coins to unlock an Extra Bay!`,
                `Cần ${cost} Xu Cà Rốt để mở thêm Ô Đón Phụ!`
              ),
              2600
            );
            soundJuice.playBlockedBump();
          }
        }
      },
      viewModeRef.current === 'menu'
    );

    sceneControllerRef.current = sceneCtrl;
    sceneCtrl.setMenuShowcaseMode(viewModeRef.current === 'menu', true);
    sceneCtrl.setSanctuaryZones(metaRef.current.sanctuaryZones);
    sceneCtrl.rebuildForLevel(simRef.current, metaRef.current.cartStars);
    if (graphicsQualityRef.current !== 'high') {
      sceneCtrl.setGraphicsQuality(graphicsQualityRef.current, false);
    }
    // Paint exact settled frame 0 immediately so the menu NEVER flashes or jumps on startup!
    sceneCtrl.renderFrame(simRef.current, metaRef.current.cartStars, 0);

    let rafId = 0;
    let lastTime: number | null = null;
    let uiAccum = 0;
    let modalKeepaliveAccum = 0;
    let pendingHudDirty = false;

    const frame = (now: number) => {
      const dt = lastTime === null ? 0 : Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
      lastTime = now;

      // While a full-screen interactive modal (Discovery, Garage, Pause, etc.) is open, pause simulation
      // and throttle background 3D repaint to ~5 Hz so the backdrop stays 100% painted (never blanking
      // WebGL's non-preserved buffer on UI repaints) while giving >91% GPU headroom to 3D modal previews!
      if (modalOverlayActiveRef.current) {
        modalKeepaliveAccum += dt;
        if (modalKeepaliveAccum >= 0.18) {
          modalKeepaliveAccum = 0;
          sceneCtrl.renderFrame(simRef.current, metaRef.current.cartStars, 0);
        }
        rafId = requestAnimationFrame(frame);
        return;
      }
      modalKeepaliveAccum = 0.18;

      const sim = simRef.current;
      const stepEv = stepSimulation(sim, dt, {
        cartStars: metaRef.current.cartStars,
        sanctuaryZones: metaRef.current.sanctuaryZones
      });

      let hudUrgent = false;
      if (stepEv.bunnySeatedPitchIndex !== null) {
        soundJuice.playBunnySeated(stepEv.bunnySeatedPitchIndex);
        pendingHudDirty = true;
      }
      if (stepEv.cartDeparted) {
        soundJuice.playCartDeparted();
        pendingHudDirty = true;
      }
      if (stepEv.levelWon) {
        soundJuice.playLevelVictory();
        sceneCtrl.spawnCelebrationConfetti(0, -3, 42);
        const stars = computeLevelVictoryStars(
          metaRef.current.failStreakOnCurrent,
          usedReviveRef.current,
          sim.unlockedPlusBays
        );
        setLastEarnedStars(stars);
        setLastWinBreakdown(
          getVictoryStarBreakdown(
            metaRef.current.failStreakOnCurrent,
            usedReviveRef.current,
            sim.unlockedPlusBays
          )
        );

        setMeta(prev => {
          const upgradeBonus = computeUpgradeVictoryCoinBonus(
            prev,
            sim.carts.map(c => c.cartClass)
          );
          sim.coinsEarnedInLevel += upgradeBonus;
          const earned = sim.coinsEarnedInLevel;
          const nextLv = Math.max(prev.highestLevel, sim.levelNumber + 1);
          const prevBest = prev.levelStars?.[sim.levelNumber] ?? 0;
          const bestStar = Math.max(prevBest, stars) as 1 | 2 | 3;
          return {
            ...prev,
            coins: prev.coins + earned,
            highestLevel: nextLv,
            winStreak: prev.winStreak + 1,
            failStreakOnCurrent: 0,
            levelStars: { ...(prev.levelStars ?? {}), [sim.levelNumber]: bestStar },
            totalBunniesRescued: (prev.totalBunniesRescued ?? 0) + sim.totalBunniesInitial
          };
        });
        hudUrgent = true;
      }
      if (stepEv.levelOverflowed) {
        soundJuice.playBlockedBump();
        if (metaRef.current.hapticsEnabled) sceneCtrl.addCameraTrauma(0.28);
        hudUrgent = true;
      }

      sceneCtrl.renderFrame(sim, metaRef.current.cartStars, dt);

      uiAccum += dt;
      // ZERO idle or boarding React re-renders! Update progress bar & queue count directly via DOM refs;
      // only trigger React reconciliation on actual phase transitions (won / overflow_failed)!
      if (hudUrgent) {
        uiAccum = 0;
        pendingHudDirty = false;
        syncLightweightGameplayHud();
        forceHudSync();
      } else if (pendingHudDirty && uiAccum >= 0.12) {
        uiAccum = 0;
        pendingHudDirty = false;
        syncLightweightGameplayHud();
      }

      rafId = requestAnimationFrame(frame);
    };

    // Stop simulation and rendering when the page or app is hidden.
    // Reset the clock on resume so time away cannot advance the game.
    const onVisibilityChange = () => {
      if (document.hidden) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!rafId) {
        lastTime = null;
        rafId = requestAnimationFrame(frame);
      }
    };
    if (!document.hidden) rafId = requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      cancelAnimationFrame(rafId);
      sceneCtrl.dispose();
      sceneControllerRef.current = null;
    };
  }, [forceHudSync, showToast, syncLightweightGameplayHud]);

  const sim = simRef.current;
  const theme = resolveWorldThemeForLevel(sim.levelNumber);
  const progressPct =
    sim.totalBunniesInitial > 0
      ? Math.round((sim.boardedBunniesCount / sim.totalBunniesInitial) * 100)
      : 100;

  const activeSeason = seasonOverride
    ? SEASON_CONFIGS[seasonOverride]
    : resolveSeasonForLevel(sim.levelNumber);

  const hasUnclaimedChest = (() => {
    const maxMilestone = Math.floor((meta.highestLevel - 1) / EPISODE_SIZE) * EPISODE_SIZE;
    for (let m = EPISODE_SIZE; m <= maxMilestone; m += EPISODE_SIZE) {
      if (!(meta.claimedChestLevels ?? []).includes(m)) return true;
    }
    return false;
  })();

  const onToggleVIP = () => {
    if (sim.phase !== 'playing') return;
    if (sim.vipBay !== null) {
      showToast(
        tr(
          lang,
          'VIP Bay is boarding! Wait for the VIP car to depart.',
          'Ô VIP đang đón thỏ! Hãy chờ xe VIP xuất bến.'
        )
      );
      return;
    }
    if (isNativeMobilePlatform() && !meta.vipBayUnlocked) {
      vipPurchaseOpenRef.current = true;
      modalOverlayActiveRef.current = true;
      setVipPurchaseOpen(true);
      return;
    }
    if (!isNativeMobilePlatform() && meta.boosters.vip <= 0 && meta.coins < 60) {
      showToast(tr(lang, 'Need 60 Coins to call the VIP Balloon!', 'Cần 60 Xu để gọi Khinh Khí Cầu VIP!'));
      soundJuice.playBlockedBump();
      return;
    }
    if (!isNativeMobilePlatform() && meta.boosters.vip <= 0) {
      setMeta(prev => ({
        ...prev,
        coins: prev.coins - 60,
        boosters: { ...prev.boosters, vip: 1 }
      }));
    }
    sim.targetingBooster = sim.targetingBooster === 'vip' ? null : 'vip';
    if (!sim.targetingBooster) showToast(tr(lang, 'VIP selection cancelled.', 'Đã hủy chọn VIP.'), 1600);
    forceHudSync();
  };

  const onUseArrange = () => {
    if (sim.phase === 'won') return;
    if (meta.boosters.arrange <= 0) {
      if (meta.coins >= 50) {
        setMeta(prev => ({ ...prev, coins: prev.coins - 50 }));
      } else {
        showToast(tr(lang, 'Need 50 Coins to use Queue Sort!', 'Cần 50 Xu để dùng Còi Xếp Hàng!'));
        soundJuice.playBlockedBump();
        return;
      }
    } else {
      setMeta(prev => ({
        ...prev,
        boosters: { ...prev.boosters, arrange: prev.boosters.arrange - 1 }
      }));
    }
    if (applyArrangeBooster(sim)) {
      soundJuice.playBoosterActivate();
      showToast(
        tr(lang, 'Called matching bunnies straight to the gate!', 'Đã gọi đàn thỏ trùng màu lên sát cổng!')
      );
      forceHudSync();
    }
  };

  const onUseJumble = () => {
    if (sim.phase !== 'playing') return;
    if (meta.boosters.jumble <= 0) {
      if (meta.coins >= 50) {
        setMeta(prev => ({ ...prev, coins: prev.coins - 50 }));
      } else {
        showToast(tr(lang, 'Need 50 Coins to use Color Shuffle!', 'Cần 50 Xu để dùng Cầu Tráo Màu!'));
        soundJuice.playBlockedBump();
        return;
      }
    } else {
      setMeta(prev => ({
        ...prev,
        boosters: { ...prev.boosters, jumble: prev.boosters.jumble - 1 }
      }));
    }
    if (applyJumbleBooster(sim)) {
      soundJuice.playBoosterActivate();
      showToast(
        tr(lang, 'Shuffled plaza vehicle colors!', 'Đã tráo màu toàn bộ xe trên sân!')
      );
      forceHudSync();
    }
  };

  const onToggleMagnet = () => {
    if (sim.phase !== 'playing') return;
    if (meta.boosters.magnet <= 0 && meta.coins < 75) {
      showToast(tr(lang, 'Need 75 Coins to use Carrot Magnet!', 'Cần 75 Xu để dùng Nam Châm Hút Đầy!'));
      soundJuice.playBlockedBump();
      return;
    }
    if (meta.boosters.magnet <= 0) {
      setMeta(prev => ({
        ...prev,
        coins: prev.coins - 75,
        boosters: { ...prev.boosters, magnet: 1 }
      }));
    }
    sim.targetingBooster = sim.targetingBooster === 'magnet' ? null : 'magnet';
    if (!sim.targetingBooster) {
      showToast(tr(lang, 'Magnet selection cancelled.', 'Đã hủy chọn Nam Châm.'), 1600);
    }
    forceHudSync();
  };

  const onUseUndo = () => {
    if (applyUndoMove(sim)) {
      soundJuice.playDispatchCart();
      showToast(tr(lang, 'Undid last dispatched car!', 'Đã hoàn tác xe vừa bấm!'), 1800);
      forceHudSync();
    } else {
      soundJuice.playBlockedBump();
      showToast(sim.statusMessage, 2200);
    }
  };

  const onUseHint = () => {
    const bestId = findBestHintCartId(sim);
    sim.hintCartId = bestId;
    if (bestId !== null) {
      const c = sim.carts.find(x => x.id === bestId);
      const colorLabel = c
        ? lang === 'vi'
          ? BUNNY_BREEDS[c.color].viName
          : BUNNY_COLOR_EN_NAMES[c.color]
        : '';
      showToast(
        c
          ? tr(
              lang,
              `Hint: Tap the highlighted ${colorLabel} car!`,
              `Gợi ý: Chạm xe ${colorLabel} đang sáng vòng vàng!`
            )
          : tr(lang, 'Wait for the bunnies to hop on board!', 'Đợi thỏ nhảy lên xe nhé!'),
        2800
      );
      soundJuice.playDispatchCart();
    } else {
      showToast(
        tr(
          lang,
          'No open car found — try VIP Balloon or Queue Sort!',
          'Chưa thấy xe nào thoáng, thử gọi VIP hoặc dùng còi xếp hàng xem.'
        ),
        2800
      );
      soundJuice.playBlockedBump();
    }
  };

  const onRefillHearts = () => {
    if (meta.coins < HEART_REFILL_COST_COINS) {
      showToast(
        tr(
          lang,
          `Need ${HEART_REFILL_COST_COINS} Coins to refill ${MAX_HEARTS} Hearts!`,
          `Cần ${HEART_REFILL_COST_COINS} Xu để hồi đầy ${MAX_HEARTS} Tim!`
        )
      );
      soundJuice.playBlockedBump();
      return;
    }
    setMeta(prev => ({
      ...prev,
      coins: prev.coins - HEART_REFILL_COST_COINS,
      hearts: MAX_HEARTS,
      lastHeartRegenAt: Date.now()
    }));
    soundJuice.playLevelVictory();
    showToast(tr(lang, `Refilled all ${MAX_HEARTS} Hearts!`, `Đã hồi đầy ${MAX_HEARTS} Tim!`));
  };

  const onRetryAfterFail = () => {
    const nextFailStreak = meta.failStreakOnCurrent + 1;
    const prevHearts = meta.hearts;
    const nextHearts = Math.max(0, prevHearts - 1);
    setMeta(prev => ({
      ...prev,
      winStreak: 0,
      failStreakOnCurrent: nextFailStreak,
      hearts: nextHearts,
      lastHeartRegenAt: prevHearts >= MAX_HEARTS ? Date.now() : prev.lastHeartRegenAt
    }));

    if (nextHearts === 0) {
      setPreLevelTarget(sim.levelNumber);
    } else {
      startLevel(sim.levelNumber, nextFailStreak, 0);
      showToast(
        tr(
          lang,
          `Restarted Level ${sim.levelNumber} (${nextHearts}/${MAX_HEARTS} Hearts left)`,
          `Bắt đầu lại Màn ${sim.levelNumber} (còn ${nextHearts}/${MAX_HEARTS} Tim)`
        )
      );
    }
  };

  const onReviveNow = () => {
    const reviveCost = 60;
    if (meta.coins < reviveCost) {
      showToast(
        tr(
          lang,
          showRewardedOffers ? `Need ${reviveCost} Coins to Revive (or watch a free ad)!` : `Need ${reviveCost} Coins to Revive!`,
          `Cần ${reviveCost} Xu để Cứu Nguy giữ Chuỗi Thắng!`
        )
      );
      soundJuice.playBlockedBump();
      return;
    }
    usedReviveRef.current = true;
    setMeta(prev => ({ ...prev, coins: prev.coins - reviveCost }));
    applySecondChanceRevive(sim);
    soundJuice.playBoosterActivate();
    showToast(
      tr(lang, 'Revived! Hearts & Win Streak saved!', 'Đã Cứu Nguy! Giữ nguyên Tim & Chuỗi Thắng!')
    );
    forceHudSync();
  };

  const onReviveWithAd = async () => {
    if (adBusyRef.current) return;
    adBusyRef.current = true;
    setAdBusy(true);
    try {
      const outcome = await adMobService.showRewardedAd();
      if (outcome.rewarded) {
        usedReviveRef.current = true;
        applySecondChanceRevive(sim);
        soundJuice.playBoosterActivate();
        showToast(
          tr(
            lang,
            noAdsOwned ? 'Revived! Hearts & Win Streak saved!' : 'Free Ad Revive! Hearts & Win Streak saved!',
            noAdsOwned ? 'Cứu Nguy thành công! Giữ nguyên Tim & Chuỗi Thắng!' : 'Cứu Nguy Miễn Phí thành công! Giữ nguyên Tim & Chuỗi Thắng!'
          )
        );
        forceHudSync();
      } else if (outcome.reason === 'offline') {
        showToast(
          tr(lang, 'Connect to the internet to watch a rewarded ad.', 'Cần kết nối mạng để xem quảng cáo thưởng.')
        );
      } else {
        showToast(
          tr(lang, 'Ad unavailable right now. Try again shortly.', 'Quảng cáo chưa sẵn sàng, hãy thử lại sau ít giây.')
        );
      }
    } finally {
      adBusyRef.current = false;
      setAdBusy(false);
    }
  };

  const closeExtraBayOffer = () => {
    if (adBusyRef.current) return;
    extraBayOfferOpenRef.current = false;
    setExtraBayOfferOpen(false);
  };

  const onBuyExtraBay = () => {
    const state = simRef.current;
    const cost = 45;
    if (adBusyRef.current || state.phase !== 'playing' || metaRef.current.coins < cost) return;
    if (!unlockExtraPlusBay(state)) return;
    setMeta(prev => ({ ...prev, coins: prev.coins - cost }));
    closeExtraBayOffer();
    soundJuice.playBoosterActivate();
    showToast(tr(lang, 'Extra bay unlocked for this level!', 'Đã mở thêm ô cho màn này!'));
    forceHudSync();
  };

  const onWatchAdForExtraBay = async () => {
    if (adBusyRef.current || !showRewardedOffersRef.current) return;
    const requestedState = simRef.current;
    if (requestedState.phase !== 'playing' || requestedState.unlockedPlusBays >= 3) return;
    adBusyRef.current = true;
    setAdBusy(true);
    try {
      const outcome = await adMobService.showRewardedAd();
      if (claimRewardedExtraBay(requestedState, simRef.current, outcome.rewarded)) {
        extraBayOfferOpenRef.current = false;
        setExtraBayOfferOpen(false);
        soundJuice.playBoosterActivate();
        showToast(tr(lang, 'Extra bay unlocked for this level!', 'Đã mở thêm ô cho màn này!'));
        forceHudSync();
      } else if (!outcome.rewarded) {
        showToast(outcome.reason === 'offline'
          ? tr(lang, 'Connect to the internet to watch a rewarded ad.', 'Cần kết nối mạng để xem quảng cáo thưởng.')
          : tr(lang, 'Ad unavailable or not completed. Please try again.', 'Quảng cáo chưa sẵn sàng hoặc chưa hoàn tất. Hãy thử lại.'));
      }
    } finally {
      adBusyRef.current = false;
      setAdBusy(false);
    }
  };

  const onWatchAdForHearts = async () => {
    if (adBusyRef.current) return;
    adBusyRef.current = true;
    setAdBusy(true);
    try {
      const outcome = await adMobService.showRewardedAd();
      if (outcome.rewarded) {
        setMeta(prev => ({
          ...prev,
          hearts: Math.min(MAX_HEARTS, prev.hearts + 2),
          lastHeartRegenAt: Date.now()
        }));
        soundJuice.playLevelVictory();
        showToast(tr(lang, '+2 Free Hearts added!', 'Đã tặng +2 Tim Miễn Phí!'));
      } else if (outcome.reason === 'offline') {
        showToast(
          tr(lang, 'Connect to the internet to watch a rewarded ad.', 'Cần kết nối mạng để xem quảng cáo thưởng.')
        );
      } else {
        showToast(
          tr(lang, 'Ad unavailable right now. Try again shortly.', 'Quảng cáo chưa sẵn sàng, hãy thử lại sau ít giây.')
        );
      }
    } finally {
      adBusyRef.current = false;
      setAdBusy(false);
    }
  };

  const onDoubleVictoryCoinsWithAd = async () => {
    if (adBusyRef.current || doubledWinCoins) return;
    adBusyRef.current = true;
    setAdBusy(true);
    try {
      const outcome = await adMobService.showRewardedAd();
      if (outcome.rewarded) {
        const bonus = sim.coinsEarnedInLevel;
        setDoubledWinCoins(true);
        setMeta(prev => ({ ...prev, coins: prev.coins + bonus }));
        soundJuice.playLevelVictory();
        showToast(
          tr(lang, `Bonus +${bonus} Carrot Coins!`, `Nhận thưởng gấp đôi +${bonus} Xu Cà Rốt!`)
        );
      } else if (outcome.reason === 'offline') {
        showToast(
          tr(lang, 'Connect to the internet to watch a rewarded ad.', 'Cần kết nối mạng để xem quảng cáo thưởng.')
        );
      } else {
        showToast(
          tr(lang, 'Ad unavailable right now. Try again shortly.', 'Quảng cáo chưa sẵn sàng, hãy thử lại sau ít giây.')
        );
      }
    } finally {
      adBusyRef.current = false;
      setAdBusy(false);
    }
  };

  const triggerEastMapTransition = useCallback(
    (
      targetLevel: number,
      failStreak: number,
      winStreak: number,
      options?: PreLevelLaunchOptions
    ) => {
      transitionTimersRef.current.forEach(id => window.clearTimeout(id));
      transitionTimersRef.current = [];

      setPreLevelTarget(null);
      setSagaMapOpen(false);
      setPauseOpen(false);
      setCameraDrawerOpen(false);
      setDepartingEast(true);
      setViewMode('playing');

      soundJuice.playCartDeparted();
      sceneControllerRef.current?.startEastMapTransition();

      const tEnter = window.setTimeout(() => {
        setCloudTransition({
          phase: 'entering',
          targetLevel,
          seasonOverride: seasonOverride ? SEASON_CONFIGS[seasonOverride] : null
        });
      }, 480);

      const tSwap = window.setTimeout(() => {
        setCloudTransition(prev => (prev ? { ...prev, phase: 'holding' } : null));
        setMeta(prev => ({
          ...prev,
          currentLevel: targetLevel,
          failStreakOnCurrent: failStreak
        }));
        startLevel(targetLevel, failStreak, winStreak, options);
        sceneControllerRef.current?.arriveFromWestIntoNewMap();
        setDepartingEast(false);
      }, 940);

      const tExit = window.setTimeout(() => {
        setCloudTransition(prev => (prev ? { ...prev, phase: 'exiting' } : null));
        soundJuice.playDispatchCart();
      }, 1220);

      const tDone = window.setTimeout(() => {
        setCloudTransition(null);
        transitionTimersRef.current = [];
      }, 1820);

      transitionTimersRef.current = [tEnter, tSwap, tExit, tDone];
    },
    [seasonOverride, startLevel]
  );

  const onAdvanceNextLevel = () => {
    if (adBusyRef.current) return;
    triggerEastMapTransition(sim.levelNumber + 1, 0, metaRef.current.winStreak);
  };

  const onLaunchFromPreLevel = (lv: number, options: PreLevelLaunchOptions) => {
    soundJuice.warmUp();
    const failStreak = lv === meta.currentLevel ? meta.failStreakOnCurrent : 0;
    if (lv !== simRef.current.levelNumber) {
      triggerEastMapTransition(lv, failStreak, meta.winStreak, options);
      return;
    }
    setPreLevelTarget(null);
    setSagaMapOpen(false);
    setPauseOpen(false);
    setCameraDrawerOpen(false);
    setViewMode('playing');
    setMeta(prev => ({
      ...prev,
      currentLevel: lv,
      failStreakOnCurrent: failStreak
    }));
    startLevel(lv, failStreak, meta.winStreak, options);
  };

  const onPlayFromMenu = () => {
    soundJuice.warmUp();
    if (meta.hearts <= 0) {
      setPreLevelTarget(meta.currentLevel);
      return;
    }
    setCameraDrawerOpen(false);
    setPauseOpen(false);
    setViewMode('playing');
    if (simRef.current.levelNumber !== meta.currentLevel || simRef.current.phase !== 'playing') {
      startLevel(meta.currentLevel, meta.failStreakOnCurrent, meta.winStreak);
    }
  };

  const onClaimEpisodeChest = (milestoneLevel: number) => {
    if ((meta.claimedChestLevels ?? []).includes(milestoneLevel)) return;
    const reward = getEpisodeChestReward(milestoneLevel);
    setMeta(prev => ({
      ...prev,
      coins: prev.coins + reward.coins,
      boosters: {
        ...prev.boosters,
        [reward.booster]: (prev.boosters[reward.booster] ?? 0) + reward.boosterQty
      },
      claimedChestLevels: [...(prev.claimedChestLevels ?? []), milestoneLevel]
    }));
    soundJuice.playLevelVictory();
    showToast(
      tr(
        lang,
        `Stage Chest Lv ${milestoneLevel}: +${reward.coins} Coins & +1 Booster!`,
        `Mở Rương Màn ${milestoneLevel}: +${reward.coins} Xu & +1 Vật phẩm!`
      ),
      3200
    );
  };

  const onClaimDailyToday = () => {
    const todayKey = getLocalDateKey();
    if (!canClaimDailyTreat(meta, todayKey)) return;
    const dayIdx = (meta.dailyStreakDay ?? 0) % 7;
    const reward = DAILY_TREAT_CALENDAR[dayIdx];
    setMeta(prev => ({
      ...prev,
      coins: prev.coins + reward.coins,
      hearts: reward.fullHearts ? MAX_HEARTS : prev.hearts,
      boosters: reward.booster
        ? {
            ...prev.boosters,
            [reward.booster]: (prev.boosters[reward.booster] ?? 0) + (reward.boosterQty ?? 1)
          }
        : prev.boosters,
      dailyStreakDay: (dayIdx + 1) % 7,
      lastDailyClaimDate: todayKey
    }));
    soundJuice.playLevelVictory();
    setDailyModalOpen(false);
    showToast(
      tr(
        lang,
        `Claimed Day ${dayIdx + 1} Reward (+${reward.coins} Coins)!`,
        `Đã nhận Quà Ngày ${dayIdx + 1}: ${reward.title}!`
      ),
      3200
    );
  };

  const onCycleSeason = () => {
    if (highContrastModeRef.current) {
      setHighContrastMode(false);
      sceneControllerRef.current?.setHighContrastMode(false);
    }
    const order: Array<SeasonId | null> = ['spring', 'summer', 'rain', 'autumn', 'winter', null];
    const curKey = seasonOverride ?? activeSeason.id;
    const curIdx = order.indexOf(curKey);
    const nextOverride =
      seasonOverride === null
        ? ALL_SEASON_IDS[(ALL_SEASON_IDS.indexOf(activeSeason.id) + 1) % ALL_SEASON_IDS.length]
        : order[(curIdx + 1) % order.length];
    setSeasonOverride(nextOverride);
    const applied =
      sceneControllerRef.current?.setSeasonOverride(nextOverride) ??
      (nextOverride ? SEASON_CONFIGS[nextOverride] : resolveSeasonForLevel(sim.levelNumber));
    const appliedName = lang === 'vi' ? applied.viName : SEASON_EN_LABELS[applied.id].name;
    const appliedDesc = lang === 'vi' ? applied.viDesc : SEASON_EN_LABELS[applied.id].desc;
    showToast(
      nextOverride
        ? `${appliedName}: ${appliedDesc}`
        : tr(
            lang,
            `Auto-rotating 5 seasons every 5 levels (${appliedName})`,
            `Tự động đổi 5 thời tiết mỗi 5 màn (${applied.viName})`
          ),
      3200
    );
    forceHudSync();
  };

  const episodeNumber = Math.floor((sim.levelNumber - 1) / EPISODE_SIZE) + 1;
  const stepInEpisode = ((sim.levelNumber - 1) % EPISODE_SIZE) + 1;
  const episodeMilestoneLv = episodeNumber * EPISODE_SIZE;
  const justUnlockedChest =
    stepInEpisode === EPISODE_SIZE && !(meta.claimedChestLevels ?? []).includes(episodeMilestoneLv);

  const isCloseup = sceneControllerRef.current?.isBunnyCloseupMode() ?? false;

  return (
    <div className="relative h-full w-full overflow-hidden select-none">
      {/* Full-Viewport 3D Three.js Diorama Canvas */}
      <div ref={canvasContainerRef} className="absolute inset-0 h-full w-full" />

      {/* =====================================================================
          0. MOBILE GAME HOME MENU (Royal Match / Candy Crush Tactile Art!)
         ===================================================================== */}
      {viewMode === 'menu' && (
        <HomeMenuScreen
          lang={lang}
          meta={meta}
          activeSeason={activeSeason}
          nextHeartInSec={nextHeartInSec}
          hasUnclaimedChest={hasUnclaimedChest}
          showPrivacyOptionsBtn={privacyOptionsReady && !noAdsOwned}
          noAdsPrice={noAdsPrice}
          noAdsOwned={noAdsOwned}
          billingBusy={billingBusy}
          billingConfigured={billingConfigured}
          billingEligible={Boolean(ageProfile && new Date().getFullYear() - ageProfile.birthYear - 1 >= 18)}
          onBuyNoAds={() => { void handleBillingAction('buy'); }}
          onRestoreNoAds={() => { void handleBillingAction('restore'); }}
          onPlayNow={onPlayFromMenu}
          onOpenTab={tab => {
            if (tab === 'map') setSagaMapOpen(true);
            if (tab === 'sanctuary') setSanctuaryOpen(true);
            if (tab === 'showroom') setShowroomOpen(true);
          }}
          onOpenDailyTreat={() => setDailyModalOpen(true)}
          onCycleWeatherPreview={onCycleSeason}
          onRefillHearts={onRefillHearts}
          graphicsQuality={graphicsQuality}
          showFpsHud={showFpsHud}
          highContrastMode={highContrastMode}
          onToggleSound={handleToggleSound}
          onToggleHaptics={handleToggleHaptics}
          onSelectGraphics={onSelectGraphicsQuality}
          onToggleFpsHud={() => setShowFpsHud(v => !v)}
          onToggleHighContrast={onToggleHighContrast}
          onToggleLanguage={handleToggleLanguage}
          onOpenPrivacyOptions={() => {
            void handleOpenPrivacyOptions();
          }}
        />
      )}

      {/* =====================================================================
          1. CAT SNACK BAR CREAM-PASTEL GAMEPLAY TOP HUD (Fluid 320px–430px Mobile Fit!)
         ===================================================================== */}
      {viewMode === 'playing' && (
        <header className="pointer-events-none absolute inset-x-0 top-0 z-20 mx-auto flex w-full max-w-md items-center justify-between gap-1.5 px-2.5 safe-top sm:max-w-lg sm:gap-2 sm:px-4">
          {/* Left: Cute Pastel Settings Gear + Compact Level & Progress Pill */}
          <div className="pointer-events-auto flex items-center gap-1.5 min-w-0">
            <button
              onClick={() => {
                setCameraDrawerOpen(false);
                setPauseOpen(true);
              }}
              aria-label="Mở cài đặt & tạm dừng"
              className="game-medallion flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FFF6D6] sm:h-11 sm:w-11"
            >
              <GearSettingsIcon className="h-6 w-6 sm:h-7 sm:w-7" />
            </button>

            <div className="game-meter flex h-10 items-center px-2.5 min-w-0 sm:h-11 sm:px-3.5">
              <div className="leading-none min-w-0">
                <div className="flex items-center gap-1">
                  <span className="text-[12px] font-black text-[#5C3B28] whitespace-nowrap sm:text-[13px]">
                    {tr(lang, `Lv ${sim.levelNumber}`, `Màn ${sim.levelNumber}`)}
                  </span>
                  {sim.difficultyTag === 'hard' && (
                    <span className="rounded-md bg-[#FF6B8B] px-1 py-0.5 text-[8.5px] font-black text-white">
                      {tr(lang, 'HARD', 'KHÓ')}
                    </span>
                  )}
                  {sim.difficultyTag === 'boss' && (
                    <span className="rounded-md bg-[#9C6BFF] px-1 py-0.5 text-[8.5px] font-black text-white">
                      BOSS
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <div className="h-1.5 w-11 overflow-hidden rounded-full bg-[#F2E3CE] border border-[#CEB393] sm:h-2 sm:w-20">
                    <div
                      ref={progressBarFillRef}
                      className="h-full rounded-full bg-[#4CD97B] transition-all duration-300"
                      style={{ width: `${Math.max(8, progressPct)}%` }}
                    />
                  </div>
                  <span
                    ref={queueCountSpanRef}
                    className="text-[10.5px] font-black text-[#C26E11] whitespace-nowrap sm:text-[11px]"
                  >
                    {sim.queue.length +
                      (sim.giantBunnies?.filter(g => g.state === 'corral').length ?? 0)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: 1-Tap High-Contrast Focus Mode + Weather Pill + Cream Carrot Coin Capsule */}
          <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
            <button
              onClick={onToggleHighContrast}
              aria-label="Chế độ tương phản cao"
              title="Tương phản cao: tắt màu cảnh & hiệu ứng để tập trung xe và thỏ"
              className={`game-medallion flex h-10 w-10 items-center justify-center rounded-2xl transition-colors sm:h-11 sm:w-11 ${
                highContrastMode ? '!bg-[#2B2B2B] ring-2 ring-[#FFFDF8]' : 'bg-[#FFFDF8]'
              }`}
            >
              <FocusContrastIcon className="h-6 w-6 sm:h-7 sm:w-7" />
            </button>

            <button
              onClick={onCycleSeason}
              title={`Thời tiết: ${activeSeason.viName} (chạm để đổi thử 5 mùa!)`}
              className={`game-medallion flex h-10 w-10 items-center justify-center gap-1.5 rounded-2xl sm:h-11 sm:w-auto sm:px-2.5 ${
                highContrastMode ? 'bg-[#EAEAE6] opacity-75' : 'bg-[#EBF7FF]'
              }`}
            >
              <WeatherArtIcon season={activeSeason.id} className="h-5 w-5 shrink-0 sm:h-6 sm:w-6" />
              <span className="hidden text-xs font-black text-[#5C3B28] sm:inline">
                {lang === 'vi' ? activeSeason.shortLabel : SEASON_EN_LABELS[activeSeason.id].shortLabel}
              </span>
            </button>

            <button
              onClick={() => setShowroomOpen(true)}
              aria-label="Xu Cà Rốt"
              className="game-meter relative flex h-9 items-center pl-6 pr-2.5 active:scale-95 transition-transform sm:h-10 sm:pl-8 sm:pr-3"
            >
              <CarrotCoinIcon className="absolute -left-1.5 h-7 w-7 sm:-left-2 sm:h-8 sm:w-8" />
              <span className="text-[13px] font-black text-[#C26E11] sm:text-sm">{meta.coins}</span>
            </button>
          </div>
        </header>
      )}

      {/* =====================================================================
          2. CAT SNACK BAR CREAM-PASTEL BOOSTER DOCK & FLOATING ACTION PILLS
         ===================================================================== */}
      {viewMode === 'playing' && (
        <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-20 mx-auto flex w-full max-w-md flex-col gap-1.5 px-2.5 safe-bottom sm:gap-2 sm:px-4">
          {/* Permanently mounted, GPU-composited, zero-React-re-render interactive toast pill */}
          <div
            ref={toastBoxRef}
            data-visible="0"
            aria-live="polite"
            className={`pointer-events-none text-balance absolute bottom-[134px] left-1/2 z-30 w-max max-w-[92%] rounded-2xl border-2 border-[#5C3B28] bg-[#FFFDF8] px-3.5 py-1.5 text-center text-[11.5px] font-black leading-snug text-[#5C3B28] shadow-[0_3px_0_#DFC6A8] transition-[opacity,transform] duration-150 ease-out sm:bottom-[148px] ${
              sim.targetingBooster || cameraDrawerOpen ? 'invisible' : ''
            }`}
            style={{
              opacity: 0,
              transform: 'translate3d(-50%, 6px, 0) scale(0.97)',
              willChange: 'opacity, transform'
            }}
          >
            <span ref={toastTextRef} />
          </div>

          {/* Active Booster Targeting Banner or Early-Level Onboarding Hint */}
          {sim.targetingBooster ? (
            <div className="pointer-events-auto mx-auto flex max-w-full items-center gap-2 rounded-2xl border-2 border-[#5C3B28] bg-[#FFF6D6] px-3 py-1.5 text-[11.5px] font-black text-[#5C3B28] shadow-[0_3px_0_#D9A01C]">
              <span className="leading-snug">
                {sim.targetingBooster === 'vip'
                  ? tr(
                      lang,
                      'Tap any car to lift it into the VIP Bay!',
                      'Chạm 1 xe bất kỳ để nhấc vào Ô VIP!'
                    )
                  : tr(
                      lang,
                      'Tap any car to fill it instantly with Magnet!',
                      'Chạm 1 xe để Nam Châm hút đầy thỏ ngay!'
                    )}
              </span>
              <button
                onClick={() => {
                  sim.targetingBooster = null;
                  forceHudSync();
                }}
                className="shrink-0 rounded-xl bg-[#FF6B8B] px-2.5 py-1 text-[11px] font-black text-white"
              >
                {tr(lang, 'Cancel', 'Hủy')}
              </button>
            </div>
          ) : !cameraDrawerOpen && discoveryModalItems.length === 0 && sim.levelNumber === 1 && sim.moveCount < 2 ? (
            <div
              ref={onboardingTipRef}
              className="text-balance mx-auto inline-flex max-w-[96%] items-center justify-center gap-1.5 rounded-2xl border-2 border-[#E8B84E] bg-[#FFFBEF]/95 px-3 py-1.5 text-center text-[11.5px] font-black leading-snug text-[#5C3B28] shadow-[0_3px_0_#E5CC94] transition-opacity duration-150"
            >
              {sim.moveCount === 0 ? (
                <TapHandIcon className="h-5 w-5 shrink-0" />
              ) : (
                <HintLanternIcon className="h-5 w-5 shrink-0" />
              )}
              <span>
                {sim.moveCount === 0
                  ? tr(
                      lang,
                      'Tap an unblocked car matching the bunnies waiting at the gate!',
                      'Chạm 1 xe thoáng đường trùng màu đàn thỏ đứng trước cổng!'
                    )
                  : tr(
                      lang,
                      'Great! Keep matching bunnies and leave room across the 4 bays!',
                      'Chuẩn rồi! Tiếp tục đón thỏ cùng màu và giữ trống 4 ô bến nhé!'
                    )}
              </span>
            </div>
          ) : !cameraDrawerOpen && discoveryModalItems.length === 0 && sim.levelNumber === 2 && sim.moveCount < 1 ? (
            <div
              ref={onboardingTipRef}
              className="text-balance mx-auto inline-flex max-w-[96%] items-center justify-center gap-1.5 rounded-2xl border-2 border-[#8EC7EE] bg-[#F2FAFF]/95 px-3 py-1.5 text-center text-[11.5px] font-black leading-snug text-[#3D5266] shadow-[0_3px_0_#C2DFEE] transition-opacity duration-150"
            >
              <RouteArrowIcon className="h-5 w-5 shrink-0" />
              <span>
                {tr(
                  lang,
                  'Level 2 Tip: Clear outer-rim cars first to unlock the inner spiral!',
                  'Mẹo Màn 2: Dọn các xe ngoài rìa trước để mở lối cho vòng xe bên trong!'
                )}
              </span>
            </div>
          ) : null}

          {/* Clean Pastel Medallions Row (Undo · Hint | Soi Thỏ · Camera) */}
          <div className="flex items-end justify-between px-0.5">
            <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
              <button
                onClick={onUseUndo}
                aria-label="Hoàn tác"
                title="Hoàn tác xe vừa bấm"
                className="game-medallion flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FFFDF8] sm:h-11 sm:w-11"
              >
                <UndoWoodIcon className="h-5 w-5 sm:h-6 sm:w-6" />
              </button>

              <button
                onClick={onUseHint}
                aria-label="Gợi ý nước đi"
                title="Gợi ý nước đi"
                className="game-medallion flex h-10 items-center gap-1 rounded-2xl bg-[#FFE680] px-2.5 sm:h-11 sm:px-3"
              >
                <HintLanternIcon className="h-5 w-5 sm:h-6 sm:w-6" />
                <span className="text-[11.5px] font-black text-[#5C3B28] sm:text-xs">
                  {tr(lang, 'Hint', 'Gợi ý')}
                </span>
              </button>
            </div>

            <div className="pointer-events-auto relative flex items-center gap-1.5 sm:gap-2">
              {cameraDrawerOpen && (
                <div className="game-wood-tray animate-sheet-up absolute bottom-[52px] right-0 z-30 flex flex-col items-center gap-1.5 p-1.5 rounded-2xl">
                  <button
                    onClick={() => {
                      sceneControllerRef.current?.zoomBy(0.76);
                    }}
                    aria-label="Phóng to"
                    className="game-tile-btn flex h-10 w-10 items-center justify-center rounded-xl text-[#5C3B28]"
                  >
                    <ZoomPlusIcon className="h-6 w-6" />
                  </button>
                  <button
                    onClick={() => {
                      sceneControllerRef.current?.zoomBy(1.32);
                    }}
                    aria-label="Thu nhỏ"
                    className="game-tile-btn flex h-10 w-10 items-center justify-center rounded-xl text-[#5C3B28]"
                  >
                    <ZoomMinusIcon className="h-6 w-6" />
                  </button>
                  <button
                    onClick={() => {
                      const ctrl = sceneControllerRef.current;
                      if (!ctrl) return;
                      showToast(ctrl.cycleCameraPitch(), 2200);
                    }}
                    aria-label="Đổi góc nghiêng"
                    className="game-tile-btn flex h-10 w-10 items-center justify-center rounded-xl text-[#2D8BC9]"
                  >
                    <CameraTiltIcon className="h-6 w-6" />
                  </button>
                  <button
                    onClick={() => {
                      sceneControllerRef.current?.resetCamera();
                      setCameraDrawerOpen(false);
                    }}
                    aria-label="Căn lại camera"
                    className="game-tile-btn flex h-10 w-10 items-center justify-center rounded-xl text-[#5C3B28]"
                  >
                    <RecenterCrosshairIcon className="h-6 w-6" />
                  </button>
                </div>
              )}

              <button
                onClick={() => {
                  const ctrl = sceneControllerRef.current;
                  if (!ctrl) return;
                  ctrl.toggleBunnyCloseup();
                  forceHudSync();
                }}
                aria-label="Soi cận cảnh đàn thỏ"
                className={`game-medallion flex h-10 items-center gap-1 rounded-2xl px-2.5 sm:h-11 sm:gap-1.5 ${
                  isCloseup
                    ? 'bg-[#FF8BA7] text-white'
                    : 'bg-[#FFFDF8] text-[#5C3B28]'
                }`}
              >
                <img
                  src="/assets/sprites/bunny_yellow.png"
                  alt=""
                  className="h-5 w-5 object-contain sm:h-6 sm:w-6"
                />
                <span className="text-[11.5px] font-black whitespace-nowrap sm:text-xs">
                  {isCloseup ? tr(lang, 'Overview', 'Toàn sân') : tr(lang, 'Bunnies', 'Soi thỏ')}
                </span>
              </button>

              <button
                onClick={() => setCameraDrawerOpen(v => !v)}
                aria-label="Mở công cụ góc nhìn Camera"
                className={`game-medallion flex h-10 w-10 items-center justify-center rounded-2xl sm:h-11 sm:w-11 ${
                  cameraDrawerOpen
                    ? 'bg-[#FF8BA7] text-white'
                    : 'bg-[#FFFDF8]'
                }`}
              >
                {cameraDrawerOpen ? (
                  <X className="h-5 w-5" strokeWidth={3} />
                ) : (
                  <ToyCameraIcon className="h-5 w-5 sm:h-6 sm:w-6" />
                )}
              </button>
            </div>
          </div>

          {/* CAT SNACK BAR CREAM-PASTEL 4-BOOSTER DOCK */}
          <div className="pointer-events-auto game-wood-tray p-1.5 sm:p-2">
            <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
              <button
                onClick={onToggleVIP}
                className={`game-tile-btn relative flex min-h-[56px] flex-col items-center justify-center rounded-2xl px-1 py-1 !bg-[#FFF2F6] sm:min-h-[62px] sm:py-1.5 ${
                  sim.targetingBooster === 'vip' ? 'ring-4 ring-[#FFD84D] !bg-[#FFF3BD]' : ''
                }`}
              >
                <BalloonVipIcon className="h-7 w-7 sm:h-8 sm:w-8" />
                <span className="mt-0.5 text-[10.5px] font-black leading-none text-[#5C3B28] whitespace-nowrap sm:text-[11px]">
                  VIP
                </span>
                <span className="absolute -right-1 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full border-2 border-[#5C3B28] bg-[#FF6B8B] px-1 text-[9.5px] font-black text-white">
                  {isNativeMobilePlatform() ? (meta.vipBayUnlocked ? '∞' : '🔒') : (meta.boosters.vip > 0 ? meta.boosters.vip : '60')}
                </span>
              </button>

              <button
                onClick={onUseArrange}
                className="game-tile-btn relative flex min-h-[56px] flex-col items-center justify-center rounded-2xl px-1 py-1 !bg-[#EEF8FF] sm:min-h-[62px] sm:py-1.5"
              >
                <HornArrangeIcon className="h-7 w-7 sm:h-8 sm:w-8" />
                <span className="mt-0.5 text-[10.5px] font-black leading-none text-[#5C3B28] whitespace-nowrap sm:text-[11px]">
                  {tr(lang, 'Sort', 'Xếp hàng')}
                </span>
                <span className="absolute -right-1 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full border-2 border-[#5C3B28] bg-[#4AAEE8] px-1 text-[9.5px] font-black text-white">
                  {meta.boosters.arrange > 0 ? meta.boosters.arrange : '50'}
                </span>
              </button>

              <button
                onClick={onUseJumble}
                className="game-tile-btn relative flex min-h-[56px] flex-col items-center justify-center rounded-2xl px-1 py-1 !bg-[#F6F0FF] sm:min-h-[62px] sm:py-1.5"
              >
                <MagicOrbJumbleIcon className="h-7 w-7 sm:h-8 sm:w-8" />
                <span className="mt-0.5 text-[10.5px] font-black leading-none text-[#5C3B28] whitespace-nowrap sm:text-[11px]">
                  {tr(lang, 'Shuffle', 'Tráo màu')}
                </span>
                <span className="absolute -right-1 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full border-2 border-[#5C3B28] bg-[#9B72F2] px-1 text-[9.5px] font-black text-white">
                  {meta.boosters.jumble > 0 ? meta.boosters.jumble : '50'}
                </span>
              </button>

              <button
                onClick={onToggleMagnet}
                className={`game-tile-btn relative flex min-h-[56px] flex-col items-center justify-center rounded-2xl px-1 py-1 !bg-[#EEFCF3] sm:min-h-[62px] sm:py-1.5 ${
                  sim.targetingBooster === 'magnet' ? 'ring-4 ring-[#FFD84D] !bg-[#FFF3BD]' : ''
                }`}
              >
                <MagnetBoostIcon className="h-7 w-7 sm:h-8 sm:w-8" />
                <span className="mt-0.5 text-[10.5px] font-black leading-none text-[#5C3B28] whitespace-nowrap sm:text-[11px]">
                  {tr(lang, 'Magnet', 'Hút đầy')}
                </span>
                <span className="absolute -right-1 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full border-2 border-[#5C3B28] bg-[#4CD97B] px-1 text-[9.5px] font-black text-white">
                  {meta.boosters.magnet > 0 ? meta.boosters.magnet : '75'}
                </span>
              </button>
            </div>
          </div>
        </footer>
      )}

      {vipPurchaseOpen && viewMode === 'playing' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#4A3224]/55 p-4 safe-top safe-bottom" role="dialog" aria-modal="true" aria-labelledby="vip-purchase-title">
          <div className="game-parchment-panel w-full max-w-sm rounded-[26px] p-5 text-center">
            <h2 id="vip-purchase-title" className="game-wood-ribbon mx-auto mb-3 w-fit rounded-2xl px-5 py-2 text-base font-black">
              {tr(lang, 'Unlock VIP Bay', 'Mở ô VIP')}
            </h2>
            <p className="mb-3 text-sm font-extrabold text-[#5E3818]">
              {tr(lang, 'Unlock the VIP bay permanently on this device. Lift any car for free when the bay is empty.', 'Mở ô VIP lâu dài trên thiết bị này. Đưa xe vào miễn phí mỗi khi ô VIP trống.')}
            </p>
            <p className="mb-4 text-xs font-bold text-[#7A5434]">
              {tr(lang, 'Ads remain unchanged. This local unlock may be lost if app data is deleted.', 'Quảng cáo không thay đổi. Quyền mở có thể mất nếu xóa dữ liệu ứng dụng.')}
            </p>
            <div className="space-y-2.5">
              <button
                disabled={meta.coins < VIP_BAY_COIN_PRICE}
                onClick={() => {
                  const updated = purchaseVipBayWithCoins(metaRef.current);
                  if (!updated) return;
                  metaRef.current = updated;
                  setMeta(updated);
                  vipPurchaseOpenRef.current = false;
                  setVipPurchaseOpen(false);
                  soundJuice.playLevelVictory();
                  showToast(tr(lang, 'VIP bay unlocked!', 'Đã mở ô VIP!'));
                }}
                className="game-cta-gold flex h-[54px] w-full items-center justify-center gap-2 text-sm font-black disabled:opacity-50"
              >
                <CarrotCoinIcon className="h-5 w-5" />
                {tr(lang, `Unlock for ${VIP_BAY_COIN_PRICE.toLocaleString('en-US')} Coins`, `Mở với ${VIP_BAY_COIN_PRICE.toLocaleString('vi-VN')} Xu`)}
              </button>
              <p className="text-xs font-bold text-[#7A5434]">{tr(lang, `Your coins: ${meta.coins.toLocaleString('en-US')}`, `Xu hiện có: ${meta.coins.toLocaleString('vi-VN')}`)}</p>
              <button onClick={() => { vipPurchaseOpenRef.current = false; setVipPurchaseOpen(false); }} className="game-tile-btn flex h-11 w-full items-center justify-center rounded-2xl text-xs font-black text-[#5E3818]">
                {tr(lang, 'Not now', 'Để sau')}
              </button>
            </div>
          </div>
        </div>
      )}

      {extraBayOfferOpen && viewMode === 'playing' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#4A3224]/55 p-4 safe-top safe-bottom" role="dialog" aria-modal="true" aria-labelledby="extra-bay-title">
          <div className="game-parchment-panel w-full max-w-sm rounded-[26px] p-5 text-center">
            <h2 id="extra-bay-title" className="game-wood-ribbon mx-auto mb-3 w-fit rounded-2xl px-5 py-2 text-base font-black">
              {tr(lang, 'Open an extra bay', 'Mở thêm ô đón')}
            </h2>
            <p className="mb-4 text-sm font-extrabold text-[#5E3818]">
              {tr(lang, 'Open one extra bay for this level. Using 3 extra bays affects your star rating.', 'Mở thêm 1 ô cho màn này. Dùng 3 ô phụ sẽ ảnh hưởng số sao.')}
            </p>
            <div className="space-y-2.5">
              <button onClick={() => { void onWatchAdForExtraBay(); }} disabled={adBusy} className="game-cta-green flex h-[54px] w-full items-center justify-center gap-2 text-sm font-black disabled:opacity-50">
                <Play className="h-5 w-5 fill-white" />
                {adBusy ? tr(lang, 'Loading Ad...', 'Đang tải quảng cáo...') : noAdsOwned ? tr(lang, 'Claim +1 Extra Bay', 'Nhận thêm 1 ô') : tr(lang, 'Watch Ad · +1 Extra Bay', 'Xem QC · Mở thêm 1 ô')}
              </button>
              <button onClick={onBuyExtraBay} disabled={adBusy || meta.coins < 45} className="game-cta-gold flex h-12 w-full items-center justify-center gap-2 text-sm font-black disabled:opacity-50">
                <CarrotCoinIcon className="h-5 w-5" />
                {tr(lang, 'Open with 45 Coins', 'Mở bằng 45 Xu')}
              </button>
              <button onClick={closeExtraBayOffer} disabled={adBusy} className="game-tile-btn flex h-11 w-full items-center justify-center rounded-2xl text-xs font-black text-[#5E3818] disabled:opacity-50">
                {tr(lang, 'Not now', 'Để sau')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          3. REVIVE MODAL (No Blur!)
         ===================================================================== */}
      {viewMode === 'playing' && sim.phase === 'overflow_failed' && (() => {
        const failedByEmergency = sim.carts.some(
          c => c.state === 'lot' && c.isEmergency && (c.emergencyMovesLeft ?? 0) === 0
        );
        return (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#4A3224]/45 p-3.5 safe-top safe-bottom">
          <div className="game-parchment-panel animate-sheet-up max-h-[88dvh] w-full max-w-sm overflow-y-auto no-scrollbar rounded-[26px] p-4 pt-3 text-center">
            <div className="game-wood-ribbon mx-auto mb-3 inline-flex w-fit items-center gap-1.5 rounded-2xl px-5 py-1.5 text-[15px] font-black">
              {failedByEmergency && <SirenBeaconIcon className="h-5 w-5 shrink-0" />}
              <span>
                {failedByEmergency
                  ? tr(lang, 'Emergency Timer Out!', 'Hết giờ xe khẩn cấp!')
                  : tr(lang, 'Plaza Jammed!', 'Kẹt bến mất rồi!')}
              </span>
            </div>

            <img
              src="/assets/sprites/bunny_red.png"
              alt="Hopstop bunny"
              className="mx-auto h-16 w-16 object-contain"
            />
            <p className="mt-1 text-sm font-extrabold text-[#5E3818]">
              {failedByEmergency ? (
                lang === 'vi' ? (
                  <>
                    Xe khẩn cấp đã hết lượt chờ. Cứu nguy sẽ cấp thêm{' '}
                    <span className="font-black text-[#D90429]">+8 lượt</span> và dọn thoáng ô đón!
                  </>
                ) : (
                  <>
                    The emergency car ran out of turns. Revive grants{' '}
                    <span className="font-black text-[#D90429]">+8 turns</span> and clears room at the bay!
                  </>
                )
              ) : lang === 'vi' ? (
                <>
                  Chỉ còn đúng{' '}
                  <span className="font-black text-[#D97406]">{sim.queue.length} bạn thỏ</span> nữa
                  là xong màn này.
                </>
              ) : (
                <>
                  Only{' '}
                  <span className="font-black text-[#D97406]">{sim.queue.length} bunnies</span> left
                  to clear this level!
                </>
              )}
            </p>

            <div className="mt-3 flex items-center justify-center gap-3 rounded-2xl border-2 border-[#F5B7C5] bg-[#FFF0F4] px-3 py-2 text-xs font-black text-[#B81642]">
              <span className="inline-flex items-center gap-1">
                <RubyHeartIcon className="h-5 w-5" />
                {tr(lang, 'Retry costs 1 Heart', 'Chơi lại mất 1 Tim')}
              </span>
              {meta.winStreak > 0 && (
                <span className="inline-flex items-center gap-1">
                  <StreakBadgeIcon className="h-5 w-5" />
                  {tr(lang, `Lose x${meta.winStreak} streak`, `Mất chuỗi x${meta.winStreak}`)}
                </span>
              )}
            </div>

            <div className="mt-4 space-y-2.5">
              {showRewardedOffers && <button
                onClick={() => {
                  void onReviveWithAd();
                }}
                disabled={adBusy}
                className="game-cta-green flex h-[54px] w-full items-center justify-center gap-2 text-base font-black"
              >
                <Play className="h-5 w-5 fill-white" />
                <span>
                  {adBusy
                    ? tr(lang, 'Loading Ad...', 'Đang tải quảng cáo...')
                    : noAdsOwned ? tr(lang, 'Claim Free Revive', 'Nhận Cứu Nguy Miễn Phí') : tr(lang, 'Watch Ad · Free Revive', 'Xem QC · Cứu Nguy Miễn Phí')}
                </span>
              </button>
              }
              <button
                disabled={adBusy}
                onClick={onReviveNow}
                className="game-cta-gold flex h-[48px] w-full items-center justify-center gap-2 text-sm font-black"
              >
                <CarrotCoinIcon className="h-5 w-5" />
                <span>{tr(lang, 'Revive with Coins (60)', 'Cứu Nguy bằng Xu (60)')}</span>
              </button>
              <button
                disabled={adBusy}
                onClick={onRetryAfterFail}
                className="game-tile-btn flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl text-xs font-black text-[#5E3818]"
              >
                <UndoWoodIcon className="h-5 w-5" />
                <span>{tr(lang, `Retry Level ${sim.levelNumber}`, `Chơi Lại Màn ${sim.levelNumber}`)}</span>
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* =====================================================================
          4. VICTORY 3-STAR CELEBRATION (Puffy Gold Stars + Wood Ribbon!)
         ===================================================================== */}
      {viewMode === 'playing' && sim.phase === 'won' && !departingEast && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#4A3224]/45 p-3.5 safe-top safe-bottom">
          <div className="game-parchment-panel animate-sheet-up max-h-[88dvh] w-full max-w-sm overflow-y-auto no-scrollbar rounded-[26px] p-4 pt-3 text-center">
            <div className="game-wood-ribbon mx-auto mb-2.5 w-fit rounded-2xl px-6 py-1.5 text-base font-black">
              {tr(lang, `LEVEL ${sim.levelNumber} CLEARED!`, `THẮNG MÀN ${sim.levelNumber}!`)}
            </div>

            {/* 3 Chunky Puffy Game Stars */}
            <div className="flex items-end justify-center gap-1.5 pt-1">
              {[1, 2, 3].map(s => (
                <div
                  key={s}
                  className={`animate-star-pop ${s === 2 ? '-translate-y-2' : ''}`}
                  style={{ animationDelay: `${(s - 1) * 110}ms` }}
                >
                  <GoldStarIcon
                    filled={s <= lastEarnedStars}
                    className={s === 2 ? 'h-14 w-14' : 'h-11 w-11'}
                  />
                </div>
              ))}
            </div>

            <p className="mt-1 text-xs font-extrabold text-[#7A5434]">
              {getWorldTitle(lang, sim.levelNumber, theme.viTitle)} •{' '}
              {lang === 'vi' ? activeSeason.viName : SEASON_EN_LABELS[activeSeason.id].name}
            </p>

            {/* Crystal-Clear 3-Star Criteria Breakdown */}
            {lastWinBreakdown.length > 0 && (
              <div className="mt-3 space-y-1.5 rounded-2xl border-2 border-[#E6D2B5] bg-[#FFFDF8] px-3 py-2 text-left">
                {lastWinBreakdown.map(item => {
                  const enLabel =
                    item.star === 1
                      ? 'Board every bunny'
                      : item.star === 2
                      ? 'No Revive used'
                      : 'Max 2 extra bays';
                  const enDetail = item.met
                    ? 'Done'
                    : item.star === 2
                    ? 'Revived'
                    : '3 bays used';
                  return (
                  <div key={item.star} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className={`font-extrabold ${item.met ? 'text-[#2D6A4F]' : 'text-[#A6634B]'}`}>
                      {item.met ? '✓' : '✕'} ★{item.star}: {lang === 'vi' ? item.label : enLabel}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black ${
                        item.met
                          ? 'bg-[#E3F9EC] text-[#1F8A4C]'
                          : 'bg-[#FFF0EB] text-[#C84B31]'
                      }`}
                    >
                      {lang === 'vi' ? item.detail : enDetail}
                    </span>
                  </div>
                  );
                })}
              </div>
            )}

            {/* Harvest Rewards & Episode Chest Track */}
            <div className="my-4 space-y-2.5 rounded-2xl border-2 border-[#DFC49B] bg-[#FFF5E2] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#7A5434]">
                  {tr(lang, 'Harvest Reward', 'Thu hoạch')}
                </span>
                <span className="inline-flex items-center gap-1 text-lg font-black text-[#C96F06]">
                  <CarrotCoinIcon className="h-6 w-6" />+
                  {doubledWinCoins ? sim.coinsEarnedInLevel * 2 : sim.coinsEarnedInLevel}
                </span>
              </div>

              {showRewardedOffers && !doubledWinCoins && (
                <button
                  onClick={() => {
                    void onDoubleVictoryCoinsWithAd();
                  }}
                  disabled={adBusy}
                  className="game-cta-gold flex h-10 w-full items-center justify-center gap-1.5 text-xs font-black"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>
                    {adBusy
                      ? tr(lang, 'Loading Ad...', 'Đang tải quảng cáo...')
                      : tr(
                          lang,
                          `${noAdsOwned ? 'Claim' : 'Watch Ad'} · 2x Coins (+${sim.coinsEarnedInLevel})`,
                          `${noAdsOwned ? 'Nhận' : 'Xem QC'} · Nhân Đôi Xu (+${sim.coinsEarnedInLevel})`
                        )}
                  </span>
                </button>
              )}

              <div className="flex items-center justify-between text-xs font-black">
                <span className="inline-flex items-center gap-1 text-[#1F8A4C]">
                  <StreakBadgeIcon crowned={meta.winStreak >= 3} className="h-5 w-5" />
                  {tr(lang, `Streak x${meta.winStreak}`, `Chuỗi x${meta.winStreak}`)}
                </span>
                <span className="inline-flex items-center gap-1 text-[#7A5434]">
                  <TreasureChestIcon className="h-5 w-5" />
                  {tr(
                    lang,
                    `Stage ${episodeNumber}: ${stepInEpisode}/${EPISODE_SIZE}`,
                    `Chặng ${episodeNumber}: ${stepInEpisode}/${EPISODE_SIZE}`
                  )}
                </span>
              </div>

              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E5D3B5] border border-[#C9AF89]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#FFCC33] to-[#2EC466]"
                  style={{ width: `${(stepInEpisode / EPISODE_SIZE) * 100}%` }}
                />
              </div>

              {justUnlockedChest && (
                <button
                  onClick={() => onClaimEpisodeChest(episodeMilestoneLv)}
                  className="game-cta-gold mt-1 flex h-11 w-full items-center justify-center gap-2 text-xs font-black"
                >
                  <TreasureChestIcon className="h-6 w-6" />
                  <span>
                    {tr(lang, `OPEN STAGE ${episodeNumber} CHEST`, `MỞ RƯƠNG CHẶNG ${episodeNumber}`)}
                  </span>
                </button>
              )}
            </div>

            <div className="flex gap-2">
              <button
                disabled={adBusy}
                onClick={() => setViewMode('menu')}
                className="game-tile-btn flex h-[54px] w-14 shrink-0 items-center justify-center rounded-2xl"
                aria-label={tr(lang, 'Home Menu', 'Về Menu chính')}
              >
                <CottageHomeIcon className="h-7 w-7" />
              </button>
              <button
                disabled={adBusy}
                onClick={() => setSagaMapOpen(true)}
                className="game-tile-btn flex h-[54px] w-14 shrink-0 items-center justify-center rounded-2xl"
                aria-label={tr(lang, 'Open Map', 'Mở Bản Đồ')}
              >
                <SagaMapIcon className="h-7 w-7" />
              </button>
              <button
                onClick={() => {
                  onAdvanceNextLevel();
                }}
                disabled={adBusy}
                className="game-cta-green flex h-[54px] flex-1 items-center justify-center text-base font-black"
              >
                {tr(lang, `LEVEL ${sim.levelNumber + 1} ➔`, `MÀN ${sim.levelNumber + 1} ➔`)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          4B. IN-GAME PAUSE & SETTINGS POPUP (Unified Carved-Wood Style!)
         ===================================================================== */}
      {pauseOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#4A3224]/45 p-3.5 safe-top safe-bottom"
          onClick={() => setPauseOpen(false)}
        >
          <div
            className="game-parchment-panel animate-sheet-up max-h-[88dvh] w-full max-w-xs overflow-y-auto no-scrollbar rounded-[26px] p-4 pt-3"
            onClick={e => e.stopPropagation()}
          >
            <div className="game-wood-ribbon mx-auto mb-3.5 w-fit rounded-2xl px-5 py-1.5 text-[15px] font-black">
              {tr(lang, `Paused • Level ${sim.levelNumber}`, `Tạm Dừng • Màn ${sim.levelNumber}`)}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleToggleSound}
                aria-pressed={meta.soundEnabled}
                className={`game-tile-btn flex h-11 items-center justify-between gap-1 rounded-2xl px-2.5 text-xs font-black text-[#4A2812] ${
                  meta.soundEnabled ? '!bg-[#FFFDF8]' : '!bg-[#F2EAE0]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <SoundWoodIcon muted={!meta.soundEnabled} className="h-5 w-5 shrink-0" />
                  <span className="truncate">{tr(lang, 'Sound', 'Âm')}</span>
                </span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-black text-white ${
                    meta.soundEnabled ? 'bg-[#2EC466]' : 'bg-[#A68B73]'
                  }`}
                >
                  {meta.soundEnabled ? tr(lang, 'ON', 'BẬT') : tr(lang, 'OFF', 'TẮT')}
                </span>
              </button>

              <button
                type="button"
                onClick={handleToggleHaptics}
                aria-pressed={meta.hapticsEnabled}
                className={`game-tile-btn flex h-11 items-center justify-between gap-1 rounded-2xl px-2.5 text-xs font-black text-[#4A2812] ${
                  meta.hapticsEnabled ? '!bg-[#FFFDF8]' : '!bg-[#F2EAE0]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <HapticsWoodIcon muted={!meta.hapticsEnabled} className="h-5 w-5 shrink-0" />
                  <span className="truncate">{tr(lang, 'Haptics', 'Rung')}</span>
                </span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-black text-white ${
                    meta.hapticsEnabled ? 'bg-[#2EC466]' : 'bg-[#A68B73]'
                  }`}
                >
                  {meta.hapticsEnabled ? tr(lang, 'ON', 'BẬT') : tr(lang, 'OFF', 'TẮT')}
                </span>
              </button>
            </div>

            {/* 3-Tier Graphics Preset Selector (Smooth / High / Ultra — zero star icon!) */}
            <div className="mt-2 rounded-2xl border-2 border-[#5C3B28] bg-[#FFFFFF] p-2 shadow-[0_3px_0_#DFC7A9]">
              <div className="mb-1.5 flex items-center justify-between px-0.5">
                <span className="flex items-center gap-1.5 text-[11px] font-black text-[#4A2812]">
                  <GraphicsDisplayIcon className="h-4 w-4 shrink-0" />
                  {tr(lang, 'Graphics', 'Đồ họa')}
                </span>
                <button
                  type="button"
                  onClick={handleToggleLanguage}
                  className="rounded-lg bg-[#FFF2DF] px-2 py-0.5 text-[10px] font-black text-[#6E4932]"
                >
                  {lang === 'vi' ? 'VI' : 'EN'}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'smooth', label: tr(lang, 'Smooth', 'Mượt'), activeCls: 'bg-[#4AAEE8] text-white border-[#2274A5]' },
                    { id: 'high', label: tr(lang, 'High', 'Đẹp'), activeCls: 'bg-[#FF8BA7] text-white border-[#C84B6D]' },
                    { id: 'rtx', label: tr(lang, 'Ultra', 'Siêu nét'), activeCls: 'bg-[#F59F00] text-white border-[#B86800]' }
                  ] as const
                ).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSelectGraphicsQuality(opt.id)}
                    className={`flex h-8 items-center justify-center rounded-xl border-2 text-[11px] font-black transition-transform active:scale-95 ${
                      graphicsQuality === opt.id
                        ? opt.activeCls
                        : 'border-[#DFC6A8] bg-[#FFF8EB] text-[#6E4932]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleHighContrast}
              aria-pressed={highContrastMode}
              className="game-tile-btn mt-2 flex h-11 w-full items-center justify-between gap-2 rounded-2xl px-3 text-xs font-black text-[#4A2812]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <FocusContrastIcon className="h-5 w-5 shrink-0" />
                <span className="truncate">{tr(lang, 'Focus Mode', 'Tương phản cao')}</span>
              </span>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-black text-white ${
                  highContrastMode ? 'bg-[#2B2B2B]' : 'bg-[#A68B73]'
                }`}
              >
                {highContrastMode ? tr(lang, 'ON', 'BẬT') : tr(lang, 'OFF', 'TẮT')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                const activeGuides = detectLevelDiscoveries(simRef.current);
                setPauseOpen(false);
                if (activeGuides.length > 0) {
                  setDiscoveryModalItems(activeGuides);
                } else {
                  showToast(
                    tr(
                      lang,
                      'Standard plaza level: tap unblocked cars matching waiting bunnies!',
                      'Màn tiêu chuẩn: chạm xe thoáng đường trùng màu đàn thỏ đang chờ!'
                    ),
                    2400
                  );
                }
              }}
              className="game-tile-btn mt-2 flex h-11 w-full items-center justify-between gap-2 rounded-2xl !bg-[#FFF8EB] px-3 text-xs font-black text-[#4A2812]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <GuideBookIcon className="h-5 w-5 shrink-0" />
                <span className="truncate">
                  {tr(lang, 'Guide & Special Vehicles', 'Hướng dẫn & Xe đặc biệt')}
                </span>
              </span>
              <span className="shrink-0 rounded-full bg-[#E8A23B] px-2.5 py-0.5 text-[10px] font-black text-white">
                {tr(lang, 'VIEW', 'XEM')}
              </span>
            </button>

            <div className="mt-4 space-y-2.5">
              <button
                onClick={() => setPauseOpen(false)}
                className="game-cta-green flex h-[52px] w-full items-center justify-center text-base font-black"
              >
                {tr(lang, 'RESUME', 'TIẾP TỤC CHƠI')}
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => {
                    setPauseOpen(false);
                    setSagaMapOpen(true);
                  }}
                  className="game-tile-btn flex h-12 items-center justify-center gap-1.5 rounded-2xl text-xs font-black text-[#4A2812]"
                >
                  <SagaMapIcon className="h-6 w-6" />
                  <span>{tr(lang, 'Map', 'Bản Đồ')}</span>
                </button>

                <button
                  onClick={() => {
                    setPauseOpen(false);
                    startLevel(sim.levelNumber, meta.failStreakOnCurrent, meta.winStreak);
                    showToast(
                      tr(lang, `Restarted Level ${sim.levelNumber}!`, `Đã làm mới Màn ${sim.levelNumber}!`)
                    );
                  }}
                  className="game-tile-btn flex h-12 items-center justify-center gap-1.5 rounded-2xl text-xs font-black text-[#4A2812]"
                >
                  <UndoWoodIcon className="h-6 w-6" />
                  <span>{tr(lang, 'Restart', 'Chơi lại')}</span>
                </button>
              </div>

              <button
                onClick={() => {
                  setPauseOpen(false);
                  setCameraDrawerOpen(false);
                  setViewMode('menu');
                }}
                className="game-tile-btn flex h-12 w-full items-center justify-center gap-2 rounded-2xl !bg-[#FFF0F4] text-xs font-black text-[#B81642]"
              >
                <CottageHomeIcon className="h-6 w-6" />
                <span>{tr(lang, 'Back to Home Menu', 'Về Màn Hình Menu Chính')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          5. GAME MODALS (Saga Map, Pre-Level, Daily Treat, Showroom, Sanctuary)
         ===================================================================== */}
      {viewMode === 'playing' && discoveryModalItems.length > 0 && (
        <FeatureDiscoveryModal
          items={discoveryModalItems}
          levelNumber={sim.levelNumber}
          worldTierIndex={theme.tierIndex}
          lang={lang}
          onDismissAll={handleDismissDiscoveryModal}
        />
      )}

      {sagaMapOpen && (
        <SagaMapModal
          lang={lang}
          meta={meta}
          nextHeartInSec={nextHeartInSec}
          onClose={() => setSagaMapOpen(false)}
          onSelectLevel={lv => setPreLevelTarget(lv)}
          onClaimEpisodeChest={onClaimEpisodeChest}
          onOpenDailyTreat={() => {
            setSagaMapOpen(false);
            setDailyModalOpen(true);
          }}
          onRefillHearts={onRefillHearts}
        />
      )}

      {preLevelTarget !== null && (
        <PreLevelSheet
          lang={lang}
          levelNumber={preLevelTarget}
          meta={meta}
          adBusy={adBusy}
          showRewardedOffer={showRewardedOffers}
          noAdsOwned={noAdsOwned}
          onClose={() => { if (!adBusyRef.current) setPreLevelTarget(null); }}
          onLaunchLevel={onLaunchFromPreLevel}
          onRefillHearts={onRefillHearts}
          onWatchAdForHearts={() => {
            void onWatchAdForHearts();
          }}
        />
      )}

      {dailyModalOpen && (
        <DailyRewardModal
          lang={lang}
          meta={meta}
          onClose={() => setDailyModalOpen(false)}
          onClaimToday={onClaimDailyToday}
        />
      )}

      {showroomOpen && (
        <ShowroomModal
          lang={lang}
          meta={meta}
          onClose={() => setShowroomOpen(false)}
          onJumpToLevel={(lv: number) => {
            setShowroomOpen(false);
            setPreLevelTarget(lv);
          }}
          onUpgradeCartStar={(cls: CartClass, cost: number) => {
            setMeta(prev => {
              const cur = prev.cartStars[cls] ?? 1;
              if (prev.coins < cost || cur >= 3) return prev;
              const nextStars = Math.min(3, cur + 1) as 1 | 2 | 3;
              const updated: PlayerMetaProgress = {
                ...prev,
                coins: prev.coins - cost,
                cartStars: { ...prev.cartStars, [cls]: nextStars }
              };
              if (sceneControllerRef.current) {
                sceneControllerRef.current.rebuildForLevel(simRef.current, updated.cartStars);
              }
              return updated;
            });
            soundJuice.playLevelVictory();
          }}
        />
      )}

      {sanctuaryOpen && (
        <SanctuaryModal
          lang={lang}
          meta={meta}
          onClose={() => setSanctuaryOpen(false)}
          onUpgradeZone={(zoneId: string, cost: number) => {
            setMeta(prev => {
              const curLv = prev.sanctuaryZones?.[zoneId] ?? 0;
              if (prev.coins < cost || curLv >= 3) return prev;
              const nextZones = {
                ...(prev.sanctuaryZones ?? {}),
                [zoneId]: curLv + 1
              };
              sceneControllerRef.current?.setSanctuaryZones(nextZones);
              return {
                ...prev,
                coins: prev.coins - cost + 25,
                sanctuaryZones: nextZones
              };
            });
            soundJuice.playLevelVictory();
          }}
          onClaimQuest={(questId: string, coins: number, booster?: BoosterKind) => {
            setMeta(prev => {
              if ((prev.claimedQuestIds ?? []).includes(questId)) return prev;
              const nextBoosters = { ...prev.boosters };
              if (booster) nextBoosters[booster] = (nextBoosters[booster] ?? 0) + 1;
              return {
                ...prev,
                coins: prev.coins + coins,
                boosters: nextBoosters,
                claimedQuestIds: [...(prev.claimedQuestIds ?? []), questId]
              };
            });
            soundJuice.playLevelVictory();
          }}
        />
      )}
      <CloudTransitionOverlay lang={lang} transition={cloudTransition} />
      <FocusModeTransitionOverlay lang={lang} transition={focusTransition} />
      {!splashDone && (
        <SplashLoadingScreen
          lang={lang}
          onToggleLanguage={handleToggleLanguage}
          onReady={() => setSplashDone(true)}
        />
      )}
      {splashDone && isNativeMobilePlatform() && ageProfile === null && (
        <AgeGateModal lang={lang} onConfirmBirthYear={handleConfirmBirthYear} />
      )}
    </div>
  );
};
