import React, { useState } from 'react';
import { Play, X } from 'lucide-react';
import { generateEndlessLevelState } from '../core/endlessGenerator';
import { getFormationViName } from '../core/formations';
import {
  HEART_REFILL_COST_COINS,
  MAX_HEARTS,
  getWinStreakTierInfo
} from '../core/sagaSystem';
import { PlayerMetaProgress } from '../core/types';
import {
  AppLanguage,
  FORMATION_EN_NAMES,
  getWinStreakCopy,
  getWorldTitle,
  tr
} from '../i18n/locale';
import { resolveSeasonForLevel, resolveWorldThemeForLevel } from '../themes/WorldThemeRegistry';
import {
  BalloonVipIcon,
  GoldStarIcon,
  HornArrangeIcon,
  RubyHeartIcon,
  StreakBadgeIcon,
  WeatherArtIcon
} from './GameIcons';

export interface PreLevelLaunchOptions {
  useStarterArrange: boolean;
  useStarterExtraBay: boolean;
}

interface PreLevelSheetProps {
  lang: AppLanguage;
  levelNumber: number;
  meta: PlayerMetaProgress;
  adBusy?: boolean;
  showRewardedOffer?: boolean;
  noAdsOwned?: boolean;
  onClose: () => void;
  onLaunchLevel: (levelNumber: number, options: PreLevelLaunchOptions) => void;
  onRefillHearts: () => void;
  onWatchAdForHearts: () => void;
}

export const PreLevelSheet: React.FC<PreLevelSheetProps> = ({
  lang,
  levelNumber,
  meta,
  adBusy = false,
  showRewardedOffer = true,
  noAdsOwned = false,
  onClose,
  onLaunchLevel,
  onRefillHearts,
  onWatchAdForHearts
}) => {
  const [useStarterArrange, setUseStarterArrange] = useState(false);
  const [useStarterExtraBay, setUseStarterExtraBay] = useState(false);

  const previewSim = React.useMemo(
    () => generateEndlessLevelState(levelNumber, meta.failStreakOnCurrent, meta.winStreak),
    [levelNumber, meta.failStreakOnCurrent, meta.winStreak]
  );

  const season = resolveSeasonForLevel(levelNumber);
  const world = resolveWorldThemeForLevel(levelNumber);
  const bestStars = meta.levelStars?.[levelNumber] ?? 0;
  const streakInfo = getWinStreakTierInfo(meta.winStreak);
  const streakCopy = getWinStreakCopy(lang, streakInfo.tier, streakInfo.label, streakInfo.perkDesc);
  const hasHearts = meta.hearts > 0;

  const canUseArrange = (meta.boosters.arrange ?? 0) > 0;
  const canUseExtraBay = (meta.boosters.vip ?? 0) > 0;
  const formationName =
    lang === 'vi'
      ? getFormationViName(previewSim.formation)
      : FORMATION_EN_NAMES[previewSim.formation];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#4A3224]/45 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="game-parchment-panel animate-sheet-up max-h-[90dvh] w-full max-w-md overflow-y-auto no-scrollbar rounded-t-[26px] p-4 pb-4 safe-bottom sm:rounded-[28px]"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b-2 border-[#EBD8B7]">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-[#592C10] bg-gradient-to-b from-[#FFFFFF] to-[#F2E4CB]">
              <WeatherArtIcon season={season.id} className="h-7 w-7" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-lg font-black text-[#4A2812] leading-tight sm:text-xl">
                {tr(lang, `Level ${levelNumber}`, `Màn ${levelNumber}`)}
                {previewSim.difficultyTag === 'hard' && (
                  <span className="ml-1.5 rounded-lg bg-[#E12D56] px-1.5 py-0.5 text-[10px] font-black text-white align-middle">
                    {tr(lang, 'HARD', 'KHÓ')}
                  </span>
                )}
                {previewSim.difficultyTag === 'boss' && (
                  <span className="ml-1.5 rounded-lg bg-[#7C3AED] px-1.5 py-0.5 text-[10px] font-black text-white align-middle">
                    BOSS
                  </span>
                )}
              </h2>
              <p className="truncate text-[11.5px] font-bold text-[#7A5434]">
                {getWorldTitle(lang, levelNumber, world.viTitle)} • {formationName}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label={tr(lang, 'Close', 'Đóng')}
            className="game-medallion flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b from-[#FF869E] to-[#E03A5D] text-white"
          >
            <X className="h-5 w-5" strokeWidth={3} />
          </button>
        </div>

        <div className="mt-3.5 rounded-2xl border-2 border-[#DFC49B] bg-[#FFF6E5] px-3.5 py-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-extrabold text-[#9A6326]">
                {tr(lang, 'Level Goal', 'Mục tiêu màn chơi')}
              </div>
              <div className="text-base font-black text-[#4A2812]">
                {tr(
                  lang,
                  `Board all ${previewSim.totalBunniesInitial} bunnies (${previewSim.carts.length} cars)`,
                  `Đón đủ ${previewSim.totalBunniesInitial} chú thỏ (${previewSim.carts.length} xe)`
                )}
              </div>
            </div>
            <div className="flex items-center gap-0.5">
              {[1, 2, 3].map(s => (
                <GoldStarIcon key={s} filled={s <= bestStars} className="h-6 w-6" />
              ))}
            </div>
          </div>
          <div className="mt-2 border-t border-[#EBD8B7] pt-1.5 text-[11px] font-bold text-[#7A5434]">
            <span className="font-black text-[#C26E11]">
              {tr(lang, '3-Star Rule:', 'Đạt 3 sao:')}
            </span>{' '}
            {tr(
              lang,
              'Clear without Revive and open at most 2 extra bays.',
              'Không dùng Cứu nguy và mở tối đa 2 ô phụ (chơi lại vẫn được 3 sao).'
            )}
          </div>
        </div>

        <div className="mt-3 flex items-center gap-3 rounded-2xl border-2 border-[#E6C374] bg-[#FFF2C6] px-3.5 py-2.5">
          <StreakBadgeIcon crowned={streakInfo.tier >= 3} className="h-8 w-8 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-[#59330A]">{streakCopy.label}</span>
              <span className="text-[11px] font-black text-[#9A5B0C]">{streakInfo.tier}/3</span>
            </div>
            <p className="text-[11px] font-bold text-[#7A5117]">{streakCopy.perkDesc}</p>
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-2 text-xs font-black text-[#5E3818]">
            {tr(lang, 'Starter Boosters (Optional)', 'Mang theo vật phẩm (Tùy chọn)')}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              disabled={!canUseArrange}
              onClick={() => setUseStarterArrange(v => !v)}
              className={`game-tile-btn flex items-center gap-2.5 rounded-2xl p-2.5 text-left ${
                useStarterArrange ? 'ring-2 ring-[#2EC466] !bg-[#E9FAEE]' : ''
              }`}
            >
              <HornArrangeIcon className="h-9 w-9 shrink-0" />
              <div className="min-w-0">
                <div className="truncate text-xs font-black text-[#4A2812]">
                  {tr(lang, 'Sort Queue', 'Xếp Thỏ Đầu')}
                </div>
                <div className="text-[11px] font-bold text-[#7A5434]">
                  {tr(lang, `Owned: ${meta.boosters.arrange}`, `Có ${meta.boosters.arrange}`)}
                </div>
              </div>
            </button>

            <button
              disabled={!canUseExtraBay}
              onClick={() => setUseStarterExtraBay(v => !v)}
              className={`game-tile-btn flex items-center gap-2.5 rounded-2xl p-2.5 text-left ${
                useStarterExtraBay ? 'ring-2 ring-[#2EC466] !bg-[#E9FAEE]' : ''
              }`}
            >
              <BalloonVipIcon className="h-9 w-9 shrink-0" />
              <div className="min-w-0">
                <div className="truncate text-xs font-black text-[#4A2812]">
                  {tr(lang, '+1 Extra Bay', '+1 Ô Đón Phụ')}
                </div>
                <div className="text-[11px] font-bold text-[#7A5434]">
                  {tr(lang, `Use 1 (${meta.boosters.vip})`, `Dùng 1 (${meta.boosters.vip})`)}
                </div>
              </div>
            </button>
          </div>
        </div>

        <div className="mt-5">
          {hasHearts ? (
            <button
              onClick={() =>
                onLaunchLevel(levelNumber, {
                  useStarterArrange,
                  useStarterExtraBay
                })
              }
              className="game-cta-green flex h-[56px] w-full items-center justify-center gap-2 text-lg font-black"
            >
              <span>{tr(lang, `PLAY · LEVEL ${levelNumber}`, `CHƠI · MÀN ${levelNumber}`)}</span>
            </button>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-center gap-1.5 text-xs font-black text-[#C42548]">
                <RubyHeartIcon className="h-5 w-5" />
                <span>
                  {tr(
                    lang,
                    showRewardedOffer ? (noAdsOwned ? 'Out of hearts! Claim hearts or refill with coins.' : 'Out of hearts! Watch an ad or refill with coins.') : 'Out of hearts! Wait for a refill or use coins.',
                    showRewardedOffer ? (noAdsOwned ? 'Hết tim rồi, nhận thêm tim hoặc nạp bằng Xu.' : `Hết tim rồi, xem quảng cáo hoặc nạp ${MAX_HEARTS} tim bằng Xu.`) : 'Hết tim rồi, hãy chờ hồi tim hoặc dùng Xu.'
                  )}
                </span>
              </div>
              {showRewardedOffer && <button
                onClick={onWatchAdForHearts}
                disabled={adBusy}
                className="game-cta-green flex h-[52px] w-full items-center justify-center gap-2 text-base font-black"
              >
                <Play className="h-5 w-5 fill-white" />
                <span>
                  {adBusy
                    ? tr(lang, 'Loading Ad...', 'Đang tải quảng cáo...')
                    : noAdsOwned ? tr(lang, 'Claim +2 Hearts', 'Nhận +2 Tim') : tr(lang, 'Watch Ad · +2 Free Hearts', 'Xem QC · +2 Tim Miễn Phí')}
                </span>
              </button>
              }
              <button
                onClick={onRefillHearts}
                disabled={adBusy || meta.coins < HEART_REFILL_COST_COINS}
                className="game-cta-gold flex h-[48px] w-full items-center justify-center gap-2 text-sm font-black"
              >
                <span>
                  {tr(
                    lang,
                    `Refill ${MAX_HEARTS} Hearts (${HEART_REFILL_COST_COINS} Coins)`,
                    `Hồi Đầy ${MAX_HEARTS} Tim (${HEART_REFILL_COST_COINS} Xu)`
                  )}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
