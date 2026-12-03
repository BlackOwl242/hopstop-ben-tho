import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Compass,
  RotateCcw,
  Target,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { soundJuice } from './audio/SoundJuiceEngine';
import {
  findBestHintCartId,
  generateEndlessLevelState
} from './core/endlessGenerator';
import { getFormationViName } from './core/formations';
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
  handleTapCart,
  stepSimulation,
  unlockExtraPlusBay
} from './core/simulation';
import {
  BoosterKind,
  CartClass,
  LevelSimulationState,
  PlayerMetaProgress
} from './core/types';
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
import { DailyRewardModal } from './ui/DailyRewardModal';
import {
  BalloonVipIcon,
  CarrotCoinIcon,
  CottageHomeIcon,
  GearSettingsIcon,
  GoldStarIcon,
  HintLanternIcon,
  HornArrangeIcon,
  MagicOrbJumbleIcon,
  MagnetBoostIcon,
  RubyHeartIcon,
  SagaMapIcon,
  SoundWoodIcon,
  StreakBadgeIcon,
  ToyCameraIcon,
  TreasureChestIcon,
  UndoWoodIcon,
  WeatherArtIcon
} from './ui/GameIcons';
import { HomeMenuScreen } from './ui/HomeMenuScreen';
import { PreLevelLaunchOptions, PreLevelSheet } from './ui/PreLevelSheet';
import { SagaMapModal } from './ui/SagaMapModal';
import { SanctuaryModal } from './ui/SanctuaryModal';
import { ShowroomModal } from './ui/ShowroomModal';

const STORAGE_KEY = 'bunny_cart_jam_meta_v2';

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
    trolley: 1,
    wagon: 1,
    double_decker: 2,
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

  const simRef = useRef<LevelSimulationState>(
    generateEndlessLevelState(meta.currentLevel, meta.failStreakOnCurrent, meta.winStreak)
  );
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
  const [seasonOverride, setSeasonOverride] = useState<SeasonId | null>(null);
  const [lastEarnedStars, setLastEarnedStars] = useState<1 | 2 | 3>(3);
  const [lastWinBreakdown, setLastWinBreakdown] = useState<VictoryStarCriterion[]>([]);
  const [graphicsQuality, setGraphicsQuality] = useState<'high' | 'smooth'>('high');
  const [showFpsHud, setShowFpsHud] = useState(false);
  const [highContrastMode, setHighContrastMode] = useState(false);
  const [nextHeartInSec, setNextHeartInSec] = useState(0);
  const [departingEast, setDepartingEast] = useState(false);
  const [cloudTransition, setCloudTransition] = useState<CloudTransitionState | null>(null);
  const transitionTimersRef = useRef<number[]>([]);

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const sceneControllerRef = useRef<ThreeGameScene | null>(null);

  const forceHudSync = useCallback(() => {
    setHudTick(v => (v + 1) % 100000);
  }, []);

  const showToast = useCallback((msg: string, durationMs = 2800) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      transitionTimersRef.current.forEach(id => window.clearTimeout(id));
      transitionTimersRef.current = [];
    };
  }, []);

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
      }
      forceHudSync();
    },
    [forceHudSync]
  );

  useEffect(() => {
    sceneControllerRef.current?.setMenuShowcaseMode(viewMode === 'menu');
  }, [viewMode]);

  useEffect(() => {
    sceneControllerRef.current?.setGraphicsQuality(graphicsQuality);
  }, [graphicsQuality]);

  useEffect(() => {
    sceneControllerRef.current?.setShowFpsHud(showFpsHud);
  }, [showFpsHud]);

  useEffect(() => {
    sceneControllerRef.current?.setHighContrastMode(highContrastMode);
  }, [highContrastMode]);

  const onToggleHighContrast = useCallback(() => {
    setHighContrastMode(prev => {
      const next = !prev;
      showToast(
        next
          ? 'Tương phản cao: BẬT (tập trung xe & thỏ)'
          : 'Tương phản cao: TẮT (hiện lại cảnh vật)',
        2400
      );
      return next;
    });
  }, [showToast]);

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

        if (res.accepted) {
          if (wasTargeting === 'vip') {
            soundJuice.playBoosterActivate();
            showToast(sim.statusMessage, 2600);
            setMeta(prev => ({
              ...prev,
              boosters: { ...prev.boosters, vip: Math.max(0, prev.boosters.vip - 1) }
            }));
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
            if (metaRef.current.hapticsEnabled) sceneCtrl.addCameraTrauma(0.12);
          } else if (res.soundEvent === 'blocked_cart') {
            soundJuice.playBlockedBump();
            showToast(sim.statusMessage, 3200);
            if (metaRef.current.hapticsEnabled) sceneCtrl.addCameraTrauma(0.26);
          } else {
            soundJuice.playDispatchCart();
            if (metaRef.current.hapticsEnabled) sceneCtrl.addCameraTrauma(0.08);
          }
        } else if (res.soundEvent !== 'none') {
          soundJuice.playBlockedBump();
          showToast(sim.statusMessage, 2400);
          if (metaRef.current.hapticsEnabled) sceneCtrl.addCameraTrauma(0.2);
        }
        forceHudSync();
      },
      () => {
        if (viewModeRef.current !== 'playing') return;
        const sim = simRef.current;
        const cost = 45;
        if (sim.unlockedPlusBays < 3) {
          if (metaRef.current.coins >= cost) {
            setMeta(prev => ({ ...prev, coins: prev.coins - cost }));
            unlockExtraPlusBay(sim);
            soundJuice.playBoosterActivate();
            showToast(`Đã mở thêm Ô Đón Phụ #${4 + sim.unlockedPlusBays}!`, 2400);
            forceHudSync();
          } else {
            showToast(`Cần ${cost} Xu Cà Rốt để mở thêm Ô Đón Phụ!`, 2600);
            soundJuice.playBlockedBump();
            forceHudSync();
          }
        }
      },
      viewModeRef.current === 'menu'
    );

    sceneControllerRef.current = sceneCtrl;
    sceneCtrl.setMenuShowcaseMode(viewModeRef.current === 'menu', true);
    sceneCtrl.rebuildForLevel(simRef.current, metaRef.current.cartStars);
    // Paint exact settled frame 0 immediately so the menu NEVER flashes or jumps on startup!
    sceneCtrl.renderFrame(simRef.current, metaRef.current.cartStars, 0);

    let rafId = 0;
    let lastTime: number | null = null;
    let uiAccum = 0;
    let pendingHudDirty = false;

    const frame = (now: number) => {
      const dt = lastTime === null ? 0 : Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
      lastTime = now;

      const sim = simRef.current;
      const stepEv = stepSimulation(sim, dt);

      let hudUrgent = false;
      if (stepEv.bunnySeatedPitchIndex !== null) {
        soundJuice.playBunnySeated(stepEv.bunnySeatedPitchIndex);
        pendingHudDirty = true;
      }
      if (stepEv.cartDeparted) {
        soundJuice.playCartDeparted();
        hudUrgent = true;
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
      // ZERO idle React re-renders! Sync React HUD strictly when gameplay state actually changes (max 4 Hz for boarding chains).
      if (hudUrgent || (pendingHudDirty && uiAccum >= 0.25)) {
        uiAccum = 0;
        pendingHudDirty = false;
        forceHudSync();
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      sceneCtrl.dispose();
      sceneControllerRef.current = null;
    };
  }, [forceHudSync, showToast]);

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
      showToast('Ô VIP đang đón thỏ! Hãy chờ xe VIP xuất bến.');
      return;
    }
    if (meta.boosters.vip <= 0 && meta.coins < 60) {
      showToast('Cần 60 Xu để gọi Khinh Khí Cầu VIP!');
      soundJuice.playBlockedBump();
      return;
    }
    if (meta.boosters.vip <= 0) {
      setMeta(prev => ({
        ...prev,
        coins: prev.coins - 60,
        boosters: { ...prev.boosters, vip: 1 }
      }));
    }
    sim.targetingBooster = sim.targetingBooster === 'vip' ? null : 'vip';
    if (!sim.targetingBooster) showToast('Đã hủy chọn VIP.', 1600);
    forceHudSync();
  };

  const onUseArrange = () => {
    if (sim.phase === 'won') return;
    if (meta.boosters.arrange <= 0) {
      if (meta.coins >= 50) {
        setMeta(prev => ({ ...prev, coins: prev.coins - 50 }));
      } else {
        showToast('Cần 50 Xu để dùng Còi Xếp Hàng!');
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
      showToast('Đã gọi đàn thỏ trùng màu lên sát cổng!');
      forceHudSync();
    }
  };

  const onUseJumble = () => {
    if (sim.phase !== 'playing') return;
    if (meta.boosters.jumble <= 0) {
      if (meta.coins >= 50) {
        setMeta(prev => ({ ...prev, coins: prev.coins - 50 }));
      } else {
        showToast('Cần 50 Xu để dùng Cầu Tráo Màu!');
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
      showToast('Đã tráo màu toàn bộ xe trên sân!');
      forceHudSync();
    }
  };

  const onToggleMagnet = () => {
    if (sim.phase !== 'playing') return;
    if (meta.boosters.magnet <= 0 && meta.coins < 75) {
      showToast('Cần 75 Xu để dùng Nam Châm Hút Đầy!');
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
    if (!sim.targetingBooster) showToast('Đã hủy chọn Nam Châm.', 1600);
    forceHudSync();
  };

  const onUseUndo = () => {
    if (applyUndoMove(sim)) {
      soundJuice.playDispatchCart();
      showToast('Đã hoàn tác xe vừa bấm!', 1800);
      forceHudSync();
    } else {
      soundJuice.playBlockedBump();
      showToast(sim.statusMessage, 2200);
      forceHudSync();
    }
  };

  const onUseHint = () => {
    const bestId = findBestHintCartId(sim);
    sim.hintCartId = bestId;
    if (bestId !== null) {
      const c = sim.carts.find(x => x.id === bestId);
      showToast(
        c
          ? `Gợi ý: Chạm xe ${BUNNY_BREEDS[c.color].viName} đang sáng vòng vàng!`
          : 'Đợi thỏ nhảy lên xe nhé!',
        2800
      );
      soundJuice.playDispatchCart();
    } else {
      showToast('Chưa thấy xe nào thoáng, thử gọi VIP hoặc dùng còi xếp hàng xem.', 2800);
      soundJuice.playBlockedBump();
    }
    forceHudSync();
  };

  const onRefillHearts = () => {
    if (meta.coins < HEART_REFILL_COST_COINS) {
      showToast(`Cần ${HEART_REFILL_COST_COINS} Xu để hồi đầy ${MAX_HEARTS} Tim!`);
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
    showToast(`Đã hồi đầy ${MAX_HEARTS} Tim!`);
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
      showToast(`Bắt đầu lại Màn ${sim.levelNumber} (còn ${nextHearts}/${MAX_HEARTS} Tim)`);
    }
  };

  const onReviveNow = () => {
    const reviveCost = 60;
    if (meta.coins < reviveCost) {
      showToast(`Cần ${reviveCost} Xu để Cứu Nguy giữ Chuỗi Thắng!`);
      soundJuice.playBlockedBump();
      return;
    }
    usedReviveRef.current = true;
    setMeta(prev => ({ ...prev, coins: prev.coins - reviveCost }));
    applySecondChanceRevive(sim);
    soundJuice.playBoosterActivate();
    showToast('Đã Cứu Nguy! Giữ nguyên Tim & Chuỗi Thắng!');
    forceHudSync();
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
    const nextLv = sim.levelNumber + 1;
    triggerEastMapTransition(nextLv, 0, metaRef.current.winStreak);
  };

  const onLaunchFromPreLevel = (lv: number, options: PreLevelLaunchOptions) => {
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
    showToast(`Mở Rương Màn ${milestoneLevel}: +${reward.coins} Xu & +1 Vật phẩm!`, 3200);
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
    showToast(`Đã nhận Quà Ngày ${dayIdx + 1}: ${reward.title}!`, 3200);
  };

  const onCycleSeason = () => {
    if (highContrastMode) {
      setHighContrastMode(false);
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
    showToast(
      nextOverride
        ? `${applied.viName}: ${applied.viDesc}`
        : `Tự động đổi 5 thời tiết mỗi 5 màn (${applied.viName})`,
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
          meta={meta}
          activeSeason={activeSeason}
          nextHeartInSec={nextHeartInSec}
          hasUnclaimedChest={hasUnclaimedChest}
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
          onToggleSound={() => setMeta(prev => ({ ...prev, soundEnabled: !prev.soundEnabled }))}
          onToggleHaptics={() => setMeta(prev => ({ ...prev, hapticsEnabled: !prev.hapticsEnabled }))}
          onToggleGraphics={() => setGraphicsQuality(q => (q === 'high' ? 'smooth' : 'high'))}
          onToggleFpsHud={() => setShowFpsHud(v => !v)}
          onToggleHighContrast={onToggleHighContrast}
        />
      )}

      {/* =====================================================================
          1. CAT SNACK BAR CREAM-PASTEL GAMEPLAY TOP HUD
         ===================================================================== */}
      {viewMode === 'playing' && (
        <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-3 safe-top sm:px-4">
          {/* Left: Cute Pastel Settings Gear + Cream-White Level & Progress Pill */}
          <div className="pointer-events-auto flex items-center gap-2 min-w-0">
            <button
              onClick={() => {
                setCameraDrawerOpen(false);
                setPauseOpen(true);
              }}
              aria-label="Mở cài đặt & tạm dừng"
              className="game-medallion flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFF6D6]"
            >
              <GearSettingsIcon className="h-7 w-7" />
            </button>

            <div className="game-meter flex h-11 items-center gap-2.5 px-3.5 min-w-0">
              <div className="leading-none">
                <div className="flex items-center gap-1.5">
                  <span className="text-[13px] font-black text-[#5C3B28] whitespace-nowrap">
                    Màn {sim.levelNumber}
                  </span>
                  {sim.difficultyTag === 'hard' && (
                    <span className="rounded-md bg-[#FF6B8B] px-1.5 py-0.5 text-[9px] font-black text-white">
                      KHÓ
                    </span>
                  )}
                  {sim.difficultyTag === 'boss' && (
                    <span className="rounded-md bg-[#9C6BFF] px-1.5 py-0.5 text-[9px] font-black text-white">
                      BOSS
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <div className="h-2 w-14 overflow-hidden rounded-full bg-[#F2E3CE] border border-[#CEB393] sm:w-24">
                    <div
                      className="h-full rounded-full bg-[#4CD97B] transition-all duration-300"
                      style={{ width: `${Math.max(8, progressPct)}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-black text-[#C26E11] whitespace-nowrap">
                    {sim.queue.length}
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
              className={`game-medallion flex h-11 w-11 items-center justify-center rounded-2xl transition-colors ${
                highContrastMode ? '!bg-[#2B2B2B] ring-2 ring-[#FFFDF8]' : 'bg-[#FFFDF8]'
              }`}
            >
              <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
                <circle
                  cx="12"
                  cy="12"
                  r="9.2"
                  fill={highContrastMode ? '#2B2B2B' : '#FFFDF8'}
                  stroke={highContrastMode ? '#FFFFFF' : '#5C3B28'}
                  strokeWidth="2.3"
                />
                <path
                  d="M12 2.8A9.2 9.2 0 0 1 12 21.2Z"
                  fill={highContrastMode ? '#FFFFFF' : '#5C3B28'}
                />
              </svg>
            </button>

            <button
              onClick={onCycleSeason}
              title={`Thời tiết: ${activeSeason.viName} (chạm để đổi thử 5 mùa!)`}
              className={`game-medallion flex h-11 items-center gap-1.5 rounded-2xl px-2.5 ${
                highContrastMode ? 'bg-[#EAEAE6] opacity-75' : 'bg-[#EBF7FF]'
              }`}
            >
              <WeatherArtIcon season={activeSeason.id} className="h-6 w-6 shrink-0" />
              <span className="hidden text-xs font-black text-[#5C3B28] sm:inline">
                {activeSeason.shortLabel}
              </span>
            </button>

            <button
              onClick={() => setShowroomOpen(true)}
              aria-label="Xu Cà Rốt"
              className="game-meter relative flex h-10 items-center pl-8 pr-3 active:scale-95 transition-transform"
            >
              <CarrotCoinIcon className="absolute -left-2 h-8 w-8" />
              <span className="text-sm font-black text-[#C26E11]">{meta.coins}</span>
            </button>
          </div>
        </header>
      )}

      {/* =====================================================================
          2. CAT SNACK BAR CREAM-PASTEL BOOSTER DOCK & FLOATING ACTION PILLS
         ===================================================================== */}
      {viewMode === 'playing' && (
        <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-20 mx-auto flex w-full max-w-md flex-col gap-2 px-3 safe-bottom sm:px-4">
          {/* Active Booster Targeting Banner or Transient Toast */}
          {sim.targetingBooster ? (
            <div className="pointer-events-auto mx-auto flex items-center gap-2 rounded-2xl border-2 border-[#5C3B28] bg-[#FFF6D6] px-3.5 py-2 text-xs font-black text-[#5C3B28] shadow-[0_4px_0_#D9A01C]">
              <span>
                {sim.targetingBooster === 'vip'
                  ? 'Chạm 1 xe bất kỳ để Khinh Khí Cầu nhấc vào Ô VIP!'
                  : 'Chạm 1 xe để Nam Châm hút đầy thỏ ngay!'}
              </span>
              <button
                onClick={() => {
                  sim.targetingBooster = null;
                  forceHudSync();
                }}
                className="rounded-xl bg-[#FF6B8B] px-2.5 py-1 text-[11px] font-black text-white"
              >
                Hủy
              </button>
            </div>
          ) : toastMsg && !cameraDrawerOpen ? (
            <div className="mx-auto max-w-full truncate rounded-full border-2 border-[#5C3B28] bg-[#FFFDF8] px-4 py-1.5 text-xs font-black text-[#5C3B28] shadow-[0_3px_0_#DFC6A8]">
              {toastMsg}
            </div>
          ) : null}

          {/* Clean Pastel Medallions Row (Undo · Hint | Soi Thỏ · Camera) */}
          <div className="flex items-end justify-between px-1">
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                onClick={onUseUndo}
                aria-label="Hoàn tác"
                title="Hoàn tác xe vừa bấm"
                className="game-medallion flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FFFDF8]"
              >
                <UndoWoodIcon className="h-6 w-6" />
              </button>

              <button
                onClick={onUseHint}
                aria-label="Gợi ý nước đi"
                title="Gợi ý nước đi"
                className="game-medallion flex h-11 items-center gap-1 rounded-2xl bg-[#FFE680] px-3"
              >
                <HintLanternIcon className="h-6 w-6" />
                <span className="text-xs font-black text-[#5C3B28]">Gợi ý</span>
              </button>
            </div>

            <div className="pointer-events-auto relative flex items-center gap-2">
              {cameraDrawerOpen && (
                <div className="game-wood-tray animate-sheet-up absolute bottom-[56px] right-0 z-30 flex flex-col items-center gap-1.5 p-1.5 rounded-2xl">
                  <button
                    onClick={() => {
                      sceneControllerRef.current?.zoomBy(0.76);
                      forceHudSync();
                    }}
                    aria-label="Phóng to"
                    className="game-tile-btn flex h-11 w-11 items-center justify-center rounded-xl text-[#5C3B28]"
                  >
                    <ZoomIn className="h-5 w-5" strokeWidth={2.75} />
                  </button>
                  <button
                    onClick={() => {
                      sceneControllerRef.current?.zoomBy(1.32);
                      forceHudSync();
                    }}
                    aria-label="Thu nhỏ"
                    className="game-tile-btn flex h-11 w-11 items-center justify-center rounded-xl text-[#5C3B28]"
                  >
                    <ZoomOut className="h-5 w-5" strokeWidth={2.75} />
                  </button>
                  <button
                    onClick={() => {
                      const ctrl = sceneControllerRef.current;
                      if (!ctrl) return;
                      showToast(ctrl.cycleCameraPitch(), 2200);
                      forceHudSync();
                    }}
                    aria-label="Đổi góc nghiêng"
                    className="game-tile-btn flex h-11 w-11 items-center justify-center rounded-xl text-[#2D8BC9]"
                  >
                    <Compass className="h-5 w-5" strokeWidth={2.75} />
                  </button>
                  <button
                    onClick={() => {
                      sceneControllerRef.current?.resetCamera();
                      setCameraDrawerOpen(false);
                      forceHudSync();
                    }}
                    aria-label="Căn lại camera"
                    className="game-tile-btn flex h-11 w-11 items-center justify-center rounded-xl text-[#5C3B28]"
                  >
                    <Target className="h-5 w-5" strokeWidth={2.75} />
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
                className={`game-medallion flex h-11 items-center gap-1.5 rounded-2xl px-2.5 ${
                  isCloseup
                    ? 'bg-[#FF8BA7] text-white'
                    : 'bg-[#FFFDF8] text-[#5C3B28]'
                }`}
              >
                <img
                  src="/assets/sprites/bunny_yellow.png"
                  alt=""
                  className="h-6 w-6 object-contain"
                />
                <span className="text-xs font-black">{isCloseup ? 'Toàn sân' : 'Soi thỏ'}</span>
              </button>

              <button
                onClick={() => setCameraDrawerOpen(v => !v)}
                aria-label="Mở công cụ góc nhìn Camera"
                className={`game-medallion flex h-11 w-11 items-center justify-center rounded-2xl ${
                  cameraDrawerOpen
                    ? 'bg-[#FF8BA7] text-white'
                    : 'bg-[#FFFDF8]'
                }`}
              >
                {cameraDrawerOpen ? (
                  <X className="h-5 w-5" strokeWidth={3} />
                ) : (
                  <ToyCameraIcon className="h-6 w-6" />
                )}
              </button>
            </div>
          </div>

          {/* CAT SNACK BAR CREAM-PASTEL 4-BOOSTER DOCK */}
          <div className="pointer-events-auto game-wood-tray p-2">
            <div className="grid grid-cols-4 gap-2">
              <button
                onClick={onToggleVIP}
                className={`game-tile-btn relative flex min-h-[62px] flex-col items-center justify-center rounded-2xl px-1 py-1.5 !bg-[#FFF2F6] ${
                  sim.targetingBooster === 'vip' ? 'ring-4 ring-[#FFD84D] !bg-[#FFF3BD]' : ''
                }`}
              >
                <BalloonVipIcon className="h-8 w-8" />
                <span className="mt-0.5 text-[11px] font-black leading-none text-[#5C3B28]">
                  VIP
                </span>
                <span className="absolute -right-1 -top-1.5 flex h-5 min-w-[22px] items-center justify-center rounded-full border-2 border-[#5C3B28] bg-[#FF6B8B] px-1 text-[10px] font-black text-white">
                  {meta.boosters.vip > 0 ? meta.boosters.vip : '60'}
                </span>
              </button>

              <button
                onClick={onUseArrange}
                className="game-tile-btn relative flex min-h-[62px] flex-col items-center justify-center rounded-2xl px-1 py-1.5 !bg-[#EEF8FF]"
              >
                <HornArrangeIcon className="h-8 w-8" />
                <span className="mt-0.5 text-[11px] font-black leading-none text-[#5C3B28]">
                  Xếp hàng
                </span>
                <span className="absolute -right-1 -top-1.5 flex h-5 min-w-[22px] items-center justify-center rounded-full border-2 border-[#5C3B28] bg-[#4AAEE8] px-1 text-[10px] font-black text-white">
                  {meta.boosters.arrange > 0 ? meta.boosters.arrange : '50'}
                </span>
              </button>

              <button
                onClick={onUseJumble}
                className="game-tile-btn relative flex min-h-[62px] flex-col items-center justify-center rounded-2xl px-1 py-1.5 !bg-[#F6F0FF]"
              >
                <MagicOrbJumbleIcon className="h-8 w-8" />
                <span className="mt-0.5 text-[11px] font-black leading-none text-[#5C3B28]">
                  Tráo màu
                </span>
                <span className="absolute -right-1 -top-1.5 flex h-5 min-w-[22px] items-center justify-center rounded-full border-2 border-[#5C3B28] bg-[#9B72F2] px-1 text-[10px] font-black text-white">
                  {meta.boosters.jumble > 0 ? meta.boosters.jumble : '50'}
                </span>
              </button>

              <button
                onClick={onToggleMagnet}
                className={`game-tile-btn relative flex min-h-[62px] flex-col items-center justify-center rounded-2xl px-1 py-1.5 !bg-[#EEFCF3] ${
                  sim.targetingBooster === 'magnet' ? 'ring-4 ring-[#FFD84D] !bg-[#FFF3BD]' : ''
                }`}
              >
                <MagnetBoostIcon className="h-8 w-8" />
                <span className="mt-0.5 text-[11px] font-black leading-none text-[#5C3B28]">
                  Hút đầy
                </span>
                <span className="absolute -right-1 -top-1.5 flex h-5 min-w-[22px] items-center justify-center rounded-full border-2 border-[#5C3B28] bg-[#4CD97B] px-1 text-[10px] font-black text-white">
                  {meta.boosters.magnet > 0 ? meta.boosters.magnet : '75'}
                </span>
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* =====================================================================
          3. REVIVE MODAL (No Blur!)
         ===================================================================== */}
      {viewMode === 'playing' && sim.phase === 'overflow_failed' && (() => {
        const failedByEmergency = sim.carts.some(
          c => c.state === 'lot' && c.isEmergency && (c.emergencyMovesLeft ?? 0) === 0
        );
        return (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#4A3224]/45 p-4">
          <div className="game-parchment-panel animate-sheet-up w-full max-w-sm rounded-[28px] p-5 text-center">
            <div className="game-wood-ribbon -mt-9 mx-auto mb-3 w-fit rounded-2xl px-6 py-2 text-base font-black">
              {failedByEmergency ? '🚨 Hết giờ xe khẩn cấp!' : 'Kẹt bến mất rồi!'}
            </div>

            <img
              src="/assets/sprites/bunny_red.png"
              alt="Thỏ tai cụp"
              className="mx-auto h-16 w-16 object-contain"
            />
            <p className="mt-1 text-sm font-extrabold text-[#5E3818]">
              {failedByEmergency ? (
                <>
                  Xe khẩn cấp đã hết lượt chờ. Cứu nguy sẽ cấp thêm{' '}
                  <span className="font-black text-[#D90429]">+8 lượt</span> và dọn thoáng ô đón!
                </>
              ) : (
                <>
                  Chỉ còn đúng{' '}
                  <span className="font-black text-[#D97406]">{sim.queue.length} bạn thỏ</span> nữa
                  là xong màn này.
                </>
              )}
            </p>

            <div className="mt-3 flex items-center justify-center gap-3 rounded-2xl border-2 border-[#F5B7C5] bg-[#FFF0F4] px-3 py-2 text-xs font-black text-[#B81642]">
              <span className="inline-flex items-center gap-1">
                <RubyHeartIcon className="h-5 w-5" />
                Chơi lại mất 1 Tim
              </span>
              {meta.winStreak > 0 && (
                <span className="inline-flex items-center gap-1">
                  <StreakBadgeIcon className="h-5 w-5" />
                  Mất chuỗi x{meta.winStreak}
                </span>
              )}
            </div>

            <div className="mt-4 space-y-2.5">
              <button
                onClick={onReviveNow}
                className="game-cta-green flex h-[54px] w-full items-center justify-center gap-2 text-base font-black"
              >
                <CarrotCoinIcon className="h-6 w-6" />
                <span>Cứu Nguy & Giữ Chuỗi (60)</span>
              </button>
              <button
                onClick={onRetryAfterFail}
                className="game-tile-btn flex h-12 w-full items-center justify-center gap-1.5 rounded-2xl text-xs font-black text-[#5E3818]"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={2.5} />
                <span>Chơi Lại Màn {sim.levelNumber}</span>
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
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#4A3224]/45 p-4">
          <div className="game-parchment-panel animate-sheet-up w-full max-w-sm rounded-[28px] p-5 text-center">
            <div className="game-wood-ribbon -mt-9 mx-auto mb-3 w-fit rounded-2xl px-7 py-2 text-lg font-black">
              THẮNG MÀN {sim.levelNumber}!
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
              {theme.viTitle.replace(/^Tầng \d+:\s*/, '')} • {activeSeason.viName}
            </p>

            {/* Crystal-Clear 3-Star Criteria Breakdown */}
            {lastWinBreakdown.length > 0 && (
              <div className="mt-3 space-y-1.5 rounded-2xl border-2 border-[#E6D2B5] bg-[#FFFDF8] px-3 py-2 text-left">
                {lastWinBreakdown.map(item => (
                  <div key={item.star} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className={`font-extrabold ${item.met ? 'text-[#2D6A4F]' : 'text-[#A6634B]'}`}>
                      {item.met ? '✓' : '✕'} ★{item.star}: {item.label}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black ${
                        item.met
                          ? 'bg-[#E3F9EC] text-[#1F8A4C]'
                          : 'bg-[#FFF0EB] text-[#C84B31]'
                      }`}
                    >
                      {item.detail}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Harvest Rewards & Episode Chest Track */}
            <div className="my-4 space-y-2.5 rounded-2xl border-2 border-[#DFC49B] bg-[#FFF5E2] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#7A5434]">Thu hoạch</span>
                <span className="inline-flex items-center gap-1 text-lg font-black text-[#C96F06]">
                  <CarrotCoinIcon className="h-6 w-6" />+{sim.coinsEarnedInLevel}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs font-black">
                <span className="inline-flex items-center gap-1 text-[#1F8A4C]">
                  <StreakBadgeIcon crowned={meta.winStreak >= 3} className="h-5 w-5" />
                  Chuỗi x{meta.winStreak}
                </span>
                <span className="inline-flex items-center gap-1 text-[#7A5434]">
                  <TreasureChestIcon className="h-5 w-5" />
                  Chặng {episodeNumber}: {stepInEpisode}/{EPISODE_SIZE}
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
                  <span>MỞ RƯƠNG CHẶNG {episodeNumber}</span>
                </button>
              )}
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => setViewMode('menu')}
                className="game-tile-btn flex h-[54px] w-14 shrink-0 items-center justify-center rounded-2xl"
                aria-label="Về Menu chính"
              >
                <CottageHomeIcon className="h-7 w-7" />
              </button>
              <button
                onClick={() => setSagaMapOpen(true)}
                className="game-tile-btn flex h-[54px] w-14 shrink-0 items-center justify-center rounded-2xl"
                aria-label="Mở Bản Đồ"
              >
                <SagaMapIcon className="h-7 w-7" />
              </button>
              <button
                onClick={onAdvanceNextLevel}
                className="game-cta-green flex h-[54px] flex-1 items-center justify-center text-base font-black"
              >
                MÀN {sim.levelNumber + 1} ➔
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#4A3224]/45 p-4"
          onClick={() => setPauseOpen(false)}
        >
          <div
            className="game-parchment-panel animate-sheet-up w-full max-w-xs rounded-[28px] p-5"
            onClick={e => e.stopPropagation()}
          >
            <div className="game-wood-ribbon -mt-9 mx-auto mb-4 w-fit rounded-2xl px-6 py-2 text-base font-black">
              Tạm Dừng • Màn {sim.levelNumber}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={() => setMeta(prev => ({ ...prev, soundEnabled: !prev.soundEnabled }))}
                className="game-tile-btn flex h-12 items-center justify-center gap-2 rounded-2xl px-2 text-xs font-black text-[#4A2812]"
              >
                <SoundWoodIcon muted={!meta.soundEnabled} className="h-6 w-6" />
                <span>{meta.soundEnabled ? 'Âm: Bật' : 'Âm: Tắt'}</span>
              </button>

              <button
                onClick={() =>
                  setMeta(prev => ({ ...prev, hapticsEnabled: !prev.hapticsEnabled }))
                }
                className="game-tile-btn flex h-12 items-center justify-center gap-2 rounded-2xl px-2 text-xs font-black text-[#4A2812]"
              >
                <GearSettingsIcon className="h-6 w-6" />
                <span>{meta.hapticsEnabled ? 'Rung: Bật' : 'Rung: Tắt'}</span>
              </button>

              <button
                onClick={() => setGraphicsQuality(q => (q === 'high' ? 'smooth' : 'high'))}
                className="game-tile-btn flex h-12 items-center justify-center gap-1.5 rounded-2xl px-2 text-xs font-black text-[#4A2812]"
              >
                <GoldStarIcon filled className="h-5 w-5" />
                <span>{graphicsQuality === 'high' ? 'Ảnh: Đẹp' : 'Ảnh: Mượt'}</span>
              </button>

              <button
                onClick={() => setShowFpsHud(v => !v)}
                className="game-tile-btn flex h-12 items-center justify-center gap-1.5 rounded-2xl px-2 text-xs font-black text-[#4A2812]"
              >
                <StreakBadgeIcon crowned={false} className="h-5 w-5" />
                <span>{showFpsHud ? 'FPS: Bật' : 'FPS: Tắt'}</span>
              </button>
            </div>

            <button
              onClick={onToggleHighContrast}
              className="game-tile-btn mt-2.5 flex h-12 w-full items-center justify-between rounded-2xl px-3.5 text-xs font-black text-[#4A2812]"
            >
              <span className="flex items-center gap-2">
                <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
                  <circle cx="12" cy="12" r="9.2" fill="#FFFDF8" stroke="#5C3B28" strokeWidth="2.3" />
                  <path d="M12 2.8A9.2 9.2 0 0 1 12 21.2Z" fill="#5C3B28" />
                </svg>
                <span>Tương phản cao (tập trung xe & thỏ)</span>
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-black text-white ${
                  highContrastMode ? 'bg-[#2B2B2B]' : 'bg-[#A68B73]'
                }`}
              >
                {highContrastMode ? 'BẬT' : 'TẮT'}
              </span>
            </button>

            <div className="mt-4 space-y-2.5">
              <button
                onClick={() => setPauseOpen(false)}
                className="game-cta-green flex h-[52px] w-full items-center justify-center text-base font-black"
              >
                TIẾP TỤC CHƠI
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
                  <span>Bản Đồ</span>
                </button>

                <button
                  onClick={() => {
                    setPauseOpen(false);
                    startLevel(sim.levelNumber, meta.failStreakOnCurrent, meta.winStreak);
                    showToast(`Đã làm mới Màn ${sim.levelNumber}!`);
                  }}
                  className="game-tile-btn flex h-12 items-center justify-center gap-1.5 rounded-2xl text-xs font-black text-[#4A2812]"
                >
                  <UndoWoodIcon className="h-6 w-6" />
                  <span>Chơi lại</span>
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
                <span>Về Màn Hình Menu Chính</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          5. GAME MODALS (Saga Map, Pre-Level, Daily Treat, Showroom, Sanctuary)
         ===================================================================== */}
      {sagaMapOpen && (
        <SagaMapModal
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
          levelNumber={preLevelTarget}
          meta={meta}
          onClose={() => setPreLevelTarget(null)}
          onLaunchLevel={onLaunchFromPreLevel}
          onRefillHearts={onRefillHearts}
        />
      )}

      {dailyModalOpen && (
        <DailyRewardModal
          meta={meta}
          onClose={() => setDailyModalOpen(false)}
          onClaimToday={onClaimDailyToday}
        />
      )}

      {showroomOpen && (
        <ShowroomModal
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
          meta={meta}
          onClose={() => setSanctuaryOpen(false)}
          onUpgradeZone={(zoneId: string, cost: number) => {
            setMeta(prev => {
              const curLv = prev.sanctuaryZones?.[zoneId] ?? 0;
              if (prev.coins < cost || curLv >= 3) return prev;
              return {
                ...prev,
                coins: prev.coins - cost + 25,
                sanctuaryZones: {
                  ...(prev.sanctuaryZones ?? {}),
                  [zoneId]: curLv + 1
                }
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
      <CloudTransitionOverlay transition={cloudTransition} />
    </div>
  );
};
