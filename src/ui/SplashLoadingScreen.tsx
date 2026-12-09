import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, CloudDownload, RefreshCw, WifiOff } from 'lucide-react';
import { AppLanguage, tr } from '../i18n/locale';
import { ensureBlenderRabbitModelsLoaded } from '../render/models/RabbitFactory';
import {
  CURRENT_APP_VERSION,
  UpdateCheckResult,
  applyGitHubUpdate,
  checkGitHubUpdate,
  createPreviewUpdateResult
} from '../services/githubUpdateService';
import { GiftBoxIcon } from './GameIcons';
import { RunningBunny3D } from './RunningBunny3D';

interface SplashLoadingScreenProps {
  lang: AppLanguage;
  onToggleLanguage: () => void;
  onReady: () => void;
}

type LoadingPhase =
  | 'checking_github'
  | 'update_prompt'
  | 'downloading_update'
  | 'loading_assets'
  | 'ready_exiting';

const GAMEPLAY_TIPS: ReadonlyArray<{ en: string; vi: string }> = [
  {
    en: 'PRO TIP: Tap any linked ↻ turntable car to spin the entire group by +90°!',
    vi: 'MẸO HAY: Chạm 1 xe xoay ↻ bất kỳ để xoay cả nhóm xe liên kết thêm +90°!'
  },
  {
    en: 'PRO TIP: Rescue flashing siren cars first to earn +45 Bonus Coins!',
    vi: 'MẸO HAY: Ưu tiên mở đường cho xe khẩn cấp để nhận +45 Xu thưởng!'
  },
  {
    en: 'PRO TIP: Only a matching-color Royal Chariot can carry the crowned Giant Bunny!',
    vi: 'MẸO HAY: Chỉ Xe Ngai Hoàng Gia cùng màu mới chở được chú Thỏ Khổng Lồ đội vương miện!'
  },
  {
    en: 'PRO TIP: Toggle High-Contrast Focus Mode anytime to spotlight cars & bunnies.',
    vi: 'MẸO HAY: Bật Tương phản cao bất cứ lúc nào để làm nổi bật rõ xe & đàn thỏ!'
  },
  {
    en: 'PRO TIP: Beat 5 levels in a row to rotate weather seasons & unlock a Stage Chest!',
    vi: 'MẸO HAY: Qua mỗi 5 màn sẽ đổi mùa thời tiết và mở khóa Rương Chặng!'
  }
];

function getPreviewLoadingMode(): 'checking' | 'update' | null {
  if (typeof window === 'undefined') return null;
  const param = new URLSearchParams(window.location.search).get('previewLoading');
  if (param === 'checking' || param === 'update') return param;
  return null;
}

export const SplashLoadingScreen: React.FC<SplashLoadingScreenProps> = ({
  lang,
  onToggleLanguage,
  onReady
}) => {
  const previewMode = useMemo(() => getPreviewLoadingMode(), []);

  const [phase, setPhase] = useState<LoadingPhase>(() =>
    previewMode === 'update' ? 'update_prompt' : 'checking_github'
  );
  const [progress, setProgress] = useState<number>(() =>
    previewMode === 'checking' ? 68 : previewMode === 'update' ? 48 : 8
  );
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(() =>
    previewMode === 'update' ? createPreviewUpdateResult() : null
  );
  const [syncState, setSyncState] = useState<'checking' | 'synced' | 'update' | 'offline'>(() =>
    previewMode === 'update' ? 'update' : 'checking'
  );
  const [tipIndex, setTipIndex] = useState<number>(0);
  const [exiting, setExiting] = useState(false);

  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const finishStartedRef = useRef(false);

  // Rotate tips every 3.4s while on splash screen
  useEffect(() => {
    const id = window.setInterval(() => {
      setTipIndex(i => (i + 1) % GAMEPLAY_TIPS.length);
    }, 3400);
    return () => window.clearInterval(id);
  }, []);

  const runFinalAssetBoot = () => {
    if (finishStartedRef.current) return;
    finishStartedRef.current = true;
    setPhase('loading_assets');
    setProgress(p => Math.max(p, 62));

    let cur = 62;
    const rampTimer = window.setInterval(() => {
      cur = Math.min(96, cur + 6);
      setProgress(p => Math.max(p, cur));
    }, 85);

    try {
      ensureBlenderRabbitModelsLoaded();
    } catch {
      // Ignore loader errors in headless/test contexts
    }

    new Promise(r => setTimeout(r, 620)).finally(() => {
      window.clearInterval(rampTimer);
      setProgress(100);
      setPhase('ready_exiting');
      window.setTimeout(() => {
        setExiting(true);
        window.setTimeout(() => {
          onReadyRef.current();
        }, 380);
      }, 220);
    });
  };

  // Real startup sequence: check GitHub version.json + Releases API in parallel with 3D model preload
  useEffect(() => {
    if (previewMode) return;

    let cancelled = false;

    const animTimer = window.setInterval(() => {
      setProgress(p => (p < 46 ? p + 4 : p));
    }, 90);

    // Pre-warm 3D rabbit GLB in background while checking GitHub
    try {
      ensureBlenderRabbitModelsLoaded();
    } catch {
      // Non-fatal
    }

    void checkGitHubUpdate(2600).then(result => {
      window.clearInterval(animTimer);
      if (cancelled) return;
      setUpdateInfo(result);

      if (result.status === 'offline') {
        setSyncState('offline');
        setProgress(58);
        runFinalAssetBoot();
        return;
      }

      if (
        result.status === 'ota_available' ||
        result.status === 'store_update_available' ||
        result.status === 'mandatory_update'
      ) {
        setSyncState('update');
        setProgress(50);
        setPhase('update_prompt');
        return;
      }

      setSyncState('synced');
      setProgress(64);
      runFinalAssetBoot();
    });

    return () => {
      cancelled = true;
      window.clearInterval(animTimer);
    };
  }, [previewMode]);

  const handleStartUpdate = async () => {
    if (!updateInfo) return;
    setPhase('downloading_update');
    setProgress(55);
    const outcome = await applyGitHubUpdate(updateInfo, pct => {
      setProgress(Math.round(50 + pct * 0.5));
    });
    if (outcome === 'opened_external' && updateInfo.status !== 'mandatory_update') {
      runFinalAssetBoot();
    }
  };

  const handleSkipUpdate = () => {
    if (updateInfo?.status === 'mandatory_update') return;
    runFinalAssetBoot();
  };

  const statusLine = (() => {
    if (phase === 'checking_github') {
      return tr(lang, 'Checking for updates...', 'Đang kiểm tra bản cập nhật...');
    }
    if (phase === 'update_prompt' && updateInfo) {
      return tr(
        lang,
        `New update v${updateInfo.latestVersion} is ready!`,
        `Đã có bản cập nhật mới v${updateInfo.latestVersion}!`
      );
    }
    if (phase === 'downloading_update' && updateInfo) {
      return tr(
        lang,
        `Downloading update v${updateInfo.latestVersion} (${updateInfo.patchSizeLabel})...`,
        `Đang tải bản cập nhật v${updateInfo.latestVersion} (${updateInfo.patchSizeLabel})...`
      );
    }
    if (syncState === 'offline') {
      return tr(
        lang,
        'Offline Mode · Loading Bunny Village...',
        'Chế độ Ngoại tuyến · Đang vào Làng Thỏ...'
      );
    }
    if (phase === 'ready_exiting') {
      return tr(lang, 'All bunnies on board · Ready!', 'Đàn thỏ đã sẵn sàng · Vào bến!');
    }
    return tr(
      lang,
      'Loading 9 bunny breeds & 3D plaza...',
      'Đang gọi 9 giống thỏ & sân 3D...'
    );
  })();

  const clampedPct = Math.max(4, Math.min(100, Math.round(progress)));
  const currentTip = GAMEPLAY_TIPS[tipIndex];
  const notes =
    updateInfo && lang === 'vi'
      ? updateInfo.releaseNotesVi
      : updateInfo?.releaseNotesEn ?? [];

  return (
    <div
      className={`fixed inset-0 z-[80] overflow-hidden bg-[#87D6F7] select-none transition-all duration-400 ${
        exiting ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      aria-label={tr(lang, 'Loading Hopstop: Bunny Jam', 'Đang tải Hopstop: Bến Thỏ')}
    >
      {/* 1. FULL-BLEED SUBWAY SURFERS-STYLE 9:16 KEY ART */}
      <img
        src="/assets/ui/hopstop-loading-splash.jpg"
        alt=""
        draggable={false}
        className="splash-keyart-motion absolute inset-0 h-full w-full object-cover object-center"
      />

      {/* Subtle top & bottom gradient scrims so logo & loading bar pop with crystal readability */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-52 bg-gradient-to-b from-[#3A95D8]/35 via-[#FFFBF5]/10 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-[#3B2112]/88 via-[#4A2812]/48 to-transparent"
        aria-hidden="true"
      />

      {/* 2. MAIN FOREGROUND STACK (TOP STATUS + HERO LOGO | BOTTOM LOADING DOCK) */}
      <div className="relative z-10 flex h-full w-full flex-col justify-between px-4 safe-top safe-bottom sm:mx-auto sm:max-w-md">
        {/* TOP BAR: Version + GitHub Sync Status Pill + Quick EN/VI Toggle */}
        <div className="flex flex-col items-center">
          <div className="flex w-full items-center justify-between gap-2 pt-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#5C3B28] bg-[#FFFDF8]/95 px-3 py-1 text-[11px] font-black text-[#5C3B28] shadow-[0_3px_0_rgba(92,59,40,0.3)]">
              {syncState === 'checking' && (
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#D97706]" strokeWidth={2.8} />
              )}
              {syncState === 'synced' && (
                <CheckCircle2 className="h-3.5 w-3.5 text-[#2EC466]" strokeWidth={2.8} />
              )}
              {syncState === 'update' && (
                <CloudDownload className="h-3.5 w-3.5 text-[#E12D56]" strokeWidth={2.8} />
              )}
              {syncState === 'offline' && (
                <WifiOff className="h-3.5 w-3.5 text-[#8A6953]" strokeWidth={2.8} />
              )}
              <span>v{CURRENT_APP_VERSION}</span>
              <span className="text-[#C8A887]">•</span>
              <span className="text-[#7A5434]">
                {syncState === 'checking'
                  ? tr(lang, 'Checking...', 'Đang kiểm tra')
                  : syncState === 'synced'
                  ? tr(lang, 'Up to date', 'Mới nhất')
                  : syncState === 'update'
                  ? tr(lang, 'Update Ready', 'Có bản mới')
                  : tr(lang, 'Offline', 'Ngoại tuyến')}
              </span>
            </div>

            <button
              type="button"
              onClick={onToggleLanguage}
              className="rounded-full border-2 border-[#5C3B28] bg-[#FFFDF8]/95 px-3 py-1 text-[11px] font-black text-[#5C3B28] shadow-[0_3px_0_rgba(92,59,40,0.3)] active:translate-y-0.5"
            >
              {lang === 'vi' ? 'VN · Tiếng Việt' : 'EN · English'}
            </button>
          </div>

          {/* FLOATING GAME HERO LOGO */}
          <div className="splash-logo-float mt-1.5 flex flex-col items-center">
            <img
              src={lang === 'vi' ? '/assets/ui/hopstop-logo.png' : '/assets/ui/hopstop-logo-en.png'}
              alt={tr(lang, 'Hopstop: Bunny Jam', 'Hopstop: Bến Thỏ')}
              draggable={false}
              className={`${
                phase === 'update_prompt' ? 'w-[248px] max-w-[74vw]' : 'w-[288px] max-w-[84vw]'
              } object-contain drop-shadow-[0_10px_18px_rgba(74,40,18,0.34)] transition-all`}
            />
          </div>
        </div>

        {/* CENTER UPDATE DIALOG (ONLY WHEN GITHUB REPORTS NEWER VERSION) */}
        {phase === 'update_prompt' && updateInfo && (
          <div className="my-auto pb-4">
            <div className="game-parchment-panel animate-sheet-up mx-auto w-full max-w-[330px] rounded-[28px] p-5 pt-4 text-center">
              <div className="game-wood-ribbon -mt-9 mx-auto mb-2.5 inline-flex items-center gap-1.5 rounded-2xl px-5 py-1.5 text-sm font-black">
                <GiftBoxIcon className="h-5 w-5 shrink-0" />
                <span>
                  {tr(
                    lang,
                    `NEW UPDATE · v${updateInfo.latestVersion}`,
                    `BẢN CẬP NHẬT · v${updateInfo.latestVersion}`
                  )}
                </span>
              </div>

              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#DFC49B] bg-[#FFF5E2] px-3 py-0.5 text-[11px] font-black text-[#9A6326]">
                <CloudDownload className="h-3.5 w-3.5" />
                <span>
                  {tr(
                    lang,
                    `Update Package • ${updateInfo.patchSizeLabel}`,
                    `Gói cập nhật • ${updateInfo.patchSizeLabel}`
                  )}
                </span>
              </div>

              <ul className="mt-2.5 space-y-1.5 rounded-2xl border-2 border-[#EADBC8] bg-[#FFFDF8] p-3 text-left text-xs font-extrabold text-[#5C3B28]">
                {notes.map((line, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#4CD97B] text-[10px] font-black text-white">
                      ✓
                    </span>
                    <span className="leading-snug">{line}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-3.5 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    void handleStartUpdate();
                  }}
                  className="game-cta-green flex h-[50px] w-full items-center justify-center gap-2 text-base font-black"
                >
                  <CloudDownload className="h-5 w-5" strokeWidth={2.75} />
                  <span>{tr(lang, 'UPDATE NOW', 'CẬP NHẬT NGAY')}</span>
                </button>

                {updateInfo.status !== 'mandatory_update' && (
                  <button
                    type="button"
                    onClick={handleSkipUpdate}
                    className="game-tile-btn flex h-10 w-full items-center justify-center rounded-2xl text-xs font-black text-[#7A5434]"
                  >
                    {tr(lang, 'Play Current Version (Later)', 'Để sau · Vào chơi ngay')}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* BOTTOM SUBWAY SURFERS SIGNATURE LOADING DOCK */}
        {phase !== 'update_prompt' && (
          <div className="w-full space-y-1.5 pb-3">
            {/* Chunky 3D Candy-Stripe Progress Bar with EXACT In-Game 3D Running Bunny Model! */}
            <div className="relative pt-14">
              {/* Live 3D Blender Rabbit sprinting right along the progress bar top rim */}
              <div
                className="pointer-events-none absolute bottom-[12px] z-20 -translate-x-1/2 transition-[left] duration-150"
                style={{ left: `${Math.max(12, Math.min(89, clampedPct))}%` }}
              >
                <RunningBunny3D />
              </div>

              {/* Outer Chunky Cocoa Capsule */}
              <div className="relative h-7 w-full overflow-hidden rounded-full border-[3.5px] border-[#4A2812] bg-[#2D170A]/90 p-1 shadow-[0_5px_0_rgba(58,28,12,0.85),0_10px_22px_rgba(0,0,0,0.35)]">
                {/* Animated Gradient Fill + Diagonal Subway Candy Stripes + Top Gloss */}
                <div
                  className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-[#FF9F43] via-[#FFD84D] to-[#4CD97B] transition-[width] duration-150 ease-out"
                  style={{ width: `${clampedPct}%` }}
                >
                  <div className="subway-progress-stripes absolute inset-0" />
                  <div className="absolute inset-x-2 top-0.5 h-1.5 rounded-full bg-white/45" />
                </div>
              </div>
            </div>

            {/* Clean status text + bold percentage tucked right under the bar */}
            <div className="flex items-center justify-between gap-2 px-1.5 pt-0.5">
              <span className="splash-text-stroke text-xs font-black tracking-wide text-white">
                {statusLine}
              </span>
              <span className="splash-text-stroke shrink-0 text-sm font-black text-[#FFE680]">
                {clampedPct}%
              </span>
            </div>

            {/* Cozy Rotating Pro Tip Ribbon */}
            <div className="rounded-2xl border-2 border-[#5C3B28] bg-[#FFFDF8]/95 px-3.5 py-2 text-center shadow-[0_3px_0_rgba(74,40,18,0.45)]">
              <p className="text-[11px] font-black leading-snug text-[#5C3B28]">
                {lang === 'vi' ? currentTip.vi : currentTip.en}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
