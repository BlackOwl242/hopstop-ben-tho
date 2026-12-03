import React, { useState } from 'react';
import { X } from 'lucide-react';
import { generateEndlessLevelState } from '../core/endlessGenerator';
import { getFormationViName } from '../core/formations';
import {
  HEART_REFILL_COST_COINS,
  MAX_HEARTS,
  getWinStreakTierInfo
} from '../core/sagaSystem';
import { PlayerMetaProgress } from '../core/types';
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
  levelNumber: number;
  meta: PlayerMetaProgress;
  onClose: () => void;
  onLaunchLevel: (levelNumber: number, options: PreLevelLaunchOptions) => void;
  onRefillHearts: () => void;
}

export const PreLevelSheet: React.FC<PreLevelSheetProps> = ({
  levelNumber,
  meta,
  onClose,
  onLaunchLevel,
  onRefillHearts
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
  const hasHearts = meta.hearts > 0;

  const canUseArrange = (meta.boosters.arrange ?? 0) > 0;
  const canUseExtraBay = (meta.boosters.vip ?? 0) > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#4A3224]/45 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="game-parchment-panel animate-sheet-up w-full max-w-md rounded-t-[28px] p-5 pb-4 safe-bottom sm:rounded-[28px]"
        onClick={e => e.stopPropagation()}
      >
        {/* Wooden Ribbon Header + Close */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-[#EBD8B7]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-[#592C10] bg-gradient-to-b from-[#FFFFFF] to-[#F2E4CB]">
              <WeatherArtIcon season={season.id} className="h-8 w-8" />
            </div>
            <div>
              <h2 className="text-xl font-black text-[#4A2812] leading-tight">
                Màn {levelNumber}
                {previewSim.difficultyTag === 'hard' && (
                  <span className="ml-2 rounded-lg bg-[#E12D56] px-2 py-0.5 text-[11px] font-black text-white align-middle">
                    KHÓ
                  </span>
                )}
                {previewSim.difficultyTag === 'boss' && (
                  <span className="ml-2 rounded-lg bg-[#7C3AED] px-2 py-0.5 text-[11px] font-black text-white align-middle">
                    BOSS
                  </span>
                )}
              </h2>
              <p className="text-xs font-bold text-[#7A5434]">
                {world.viTitle.replace(/^Tầng \d+:\s*/, '')} • {getFormationViName(previewSim.formation)}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Đóng"
            className="game-medallion flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b from-[#FF869E] to-[#E03A5D] text-white"
          >
            <X className="h-5 w-5" strokeWidth={3} />
          </button>
        </div>

        {/* Goal & Stars Plaque */}
        <div className="mt-3.5 rounded-2xl border-2 border-[#DFC49B] bg-[#FFF6E5] px-3.5 py-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-extrabold text-[#9A6326]">Mục tiêu màn chơi</div>
              <div className="text-base font-black text-[#4A2812]">
                Đón đủ {previewSim.totalBunniesInitial} chú thỏ ({previewSim.carts.length} xe)
              </div>
            </div>
            <div className="flex items-center gap-0.5">
              {[1, 2, 3].map(s => (
                <GoldStarIcon key={s} filled={s <= bestStars} className="h-6 w-6" />
              ))}
            </div>
          </div>
          <div className="mt-2 border-t border-[#EBD8B7] pt-1.5 text-[11px] font-bold text-[#7A5434]">
            <span className="font-black text-[#C26E11]">Đạt 3 sao:</span> Không dùng Cứu nguy và mở tối đa 2 ô phụ (chơi lại vẫn được 3 sao).
          </div>
        </div>

        {/* Win Streak Perk Strip */}
        <div className="mt-3 flex items-center gap-3 rounded-2xl border-2 border-[#E6C374] bg-[#FFF2C6] px-3.5 py-2.5">
          <StreakBadgeIcon crowned={streakInfo.tier >= 3} className="h-8 w-8 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-[#59330A]">{streakInfo.label}</span>
              <span className="text-[11px] font-black text-[#9A5B0C]">
                {streakInfo.tier}/3
              </span>
            </div>
            <p className="text-[11px] font-bold text-[#7A5117]">{streakInfo.perkDesc}</p>
          </div>
        </div>

        {/* Starter Boosters */}
        <div className="mt-4">
          <div className="mb-2 text-xs font-black text-[#5E3818]">
            Mang theo vật phẩm (Tùy chọn)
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
                <div className="truncate text-xs font-black text-[#4A2812]">Xếp Thỏ Đầu</div>
                <div className="text-[11px] font-bold text-[#7A5434]">
                  Có {meta.boosters.arrange}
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
                <div className="truncate text-xs font-black text-[#4A2812]">+1 Ô Đón Phụ</div>
                <div className="text-[11px] font-bold text-[#7A5434]">
                  Dùng 1 ({meta.boosters.vip})
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Big Juicy Play Button */}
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
              <span>CHƠI · MÀN {levelNumber}</span>
            </button>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-center gap-1.5 text-xs font-black text-[#C42548]">
                <RubyHeartIcon className="h-5 w-5" />
                <span>Hết tim rồi, nạp đủ {MAX_HEARTS} tim để vào màn ngay.</span>
              </div>
              <button
                onClick={onRefillHearts}
                disabled={meta.coins < HEART_REFILL_COST_COINS}
                className="game-cta-gold flex h-[54px] w-full items-center justify-center gap-2 text-base font-black"
              >
                <span>Hồi Đầy {MAX_HEARTS} Tim ({HEART_REFILL_COST_COINS} Xu)</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
