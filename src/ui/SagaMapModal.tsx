import React from 'react';
import { Check, Lock, X } from 'lucide-react';
import {
  EPISODE_SIZE,
  HEART_REFILL_COST_COINS,
  MAX_HEARTS,
  canClaimDailyTreat,
  formatCountdownMMSS,
  getEpisodeChestReward,
  getWinStreakTierInfo
} from '../core/sagaSystem';
import { PlayerMetaProgress } from '../core/types';
import { AppLanguage, SEASON_EN_LABELS, getWorldTitle, tr } from '../i18n/locale';
import { resolveSeasonForLevel, resolveWorldThemeForLevel } from '../themes/WorldThemeRegistry';
import {
  CarrotCoinIcon,
  GiftBoxIcon,
  GoldStarIcon,
  RubyHeartIcon,
  StreakBadgeIcon,
  TreasureChestIcon,
  WeatherArtIcon
} from './GameIcons';

interface SagaMapModalProps {
  lang: AppLanguage;
  meta: PlayerMetaProgress;
  nextHeartInSec: number;
  onClose: () => void;
  onSelectLevel: (level: number) => void;
  onClaimEpisodeChest: (milestoneLevel: number) => void;
  onOpenDailyTreat: () => void;
  onRefillHearts: () => void;
}

const S_CURVE_OFFSETS = ['0%', '13%', '6%', '-12%', '-4%'];

export const SagaMapModal: React.FC<SagaMapModalProps> = ({
  lang,
  meta,
  nextHeartInSec,
  onClose,
  onSelectLevel,
  onClaimEpisodeChest,
  onOpenDailyTreat,
  onRefillHearts
}) => {
  const highest = Math.max(1, meta.highestLevel);
  const currentEpisodeIdx = Math.floor((highest - 1) / EPISODE_SIZE);
  const totalEpisodes = Math.max(7, currentEpisodeIdx + 3);
  const episodes = Array.from({ length: totalEpisodes }, (_, i) => i);

  const totalStars = Object.values(meta.levelStars ?? {}).reduce((s, v) => s + v, 0);
  const streakInfo = getWinStreakTierInfo(meta.winStreak);
  const dailyReady = canClaimDailyTreat(meta);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#4A3224]/45 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="game-parchment-panel animate-sheet-up flex h-[92dvh] w-full max-w-lg flex-col rounded-t-[28px] sm:h-[88vh] sm:rounded-[28px] overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b-[3px] border-[#5C3B28] bg-[#FF94AE] px-3.5 py-2.5 text-white">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[16px] font-black tracking-tight game-text-outline leading-tight sm:text-lg">
              {tr(lang, 'Village Route Map', 'Bản đồ các bến')}
            </h2>
            <p className="truncate text-[11px] font-extrabold text-[#FFF7FA]">
              {tr(
                lang,
                'New season & stage chest every 5 levels',
                'Mỗi 5 màn đổi mùa và mở 1 rương quà'
              )}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              onClick={onOpenDailyTreat}
              aria-label={tr(lang, 'Daily Rewards', 'Quà điểm danh hằng ngày')}
              className="game-medallion relative flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FFF3C4]"
            >
              <GiftBoxIcon className="h-6 w-6" />
              {dailyReady && (
                <span className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full border-2 border-[#5C3B28] bg-[#FF6B8B]" />
              )}
            </button>
            <button
              onClick={onClose}
              aria-label={tr(lang, 'Close Map', 'Đóng bản đồ')}
              className="game-medallion flex h-10 w-10 items-center justify-center rounded-2xl bg-[#FFFDF8] text-[#5C3B28]"
            >
              <X className="h-5 w-5" strokeWidth={3} />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-1.5 bg-[#FFF4E0] px-3 py-2 border-b-2 border-[#E6D0B3]">
          <button
            onClick={meta.hearts < MAX_HEARTS ? onRefillHearts : undefined}
            className="game-meter relative flex h-8 flex-1 min-w-0 items-center justify-center pl-6 pr-1.5"
            title={
              meta.hearts < MAX_HEARTS
                ? tr(
                    lang,
                    `Refill Hearts (${HEART_REFILL_COST_COINS} Coins)`,
                    `Hồi đầy tim (${HEART_REFILL_COST_COINS} Xu)`
                  )
                : tr(lang, 'Hearts Full', 'Tim đã đầy')
            }
          >
            <RubyHeartIcon className="absolute left-1 h-5 w-5" />
            <span className="text-[11px] font-black text-[#5C3B28] whitespace-nowrap">
              {meta.hearts}/{MAX_HEARTS}
            </span>
            {meta.hearts < MAX_HEARTS && (
              <span className="ml-1 text-[9.5px] font-bold text-[#D95B7A] whitespace-nowrap">
                {formatCountdownMMSS(nextHeartInSec)}
              </span>
            )}
          </button>

          <div className="game-meter relative flex h-8 flex-1 min-w-0 items-center justify-center pl-6 pr-1.5">
            <GoldStarIcon className="absolute left-1 h-5 w-5" />
            <span className="text-[11px] font-black text-[#C26E11] whitespace-nowrap">
              {tr(lang, `${totalStars} Stars`, `${totalStars} Sao`)}
            </span>
          </div>

          <div className="game-meter relative flex h-8 flex-1 min-w-0 items-center justify-center pl-6 pr-1.5">
            <StreakBadgeIcon crowned={streakInfo.tier >= 3} className="absolute left-1 h-5 w-5" />
            <span className="text-[11px] font-black text-[#D95B7A] whitespace-nowrap">
              {tr(lang, `Streak x${meta.winStreak}`, `Chuỗi x${meta.winStreak}`)}
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto no-scrollbar px-3.5 py-3.5 space-y-4 bg-[#FFF9EF]">
          {episodes.map(epIdx => {
            const startLv = epIdx * EPISODE_SIZE + 1;
            const endLv = startLv + EPISODE_SIZE - 1;
            const season = resolveSeasonForLevel(startLv);
            const worldTheme = resolveWorldThemeForLevel(startLv);
            const levels = Array.from({ length: EPISODE_SIZE }, (_, k) => startLv + k);

            const clearedInEpisode = levels.filter(
              lv => lv < highest || Boolean(meta.levelStars?.[lv])
            ).length;
            const chestReward = getEpisodeChestReward(endLv);
            const chestUnlocked = highest > endLv || Boolean(meta.levelStars?.[endLv]);
            const chestClaimed = (meta.claimedChestLevels ?? []).includes(endLv);
            const seasonShort =
              lang === 'vi' ? season.shortLabel : SEASON_EN_LABELS[season.id].shortLabel;

            return (
              <section
                key={epIdx}
                className="rounded-3xl border-2 border-[#D4B48C] bg-[#FFFBF2] p-4 shadow-[0_4px_0_#D4B48C]"
              >
                <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-[#EFE0C6]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-[#592C10] bg-gradient-to-b from-[#FFFFFF] to-[#F3E5CE]">
                      <WeatherArtIcon season={season.id} className="h-7 w-7" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-black text-[#9A6326]">
                        {tr(
                          lang,
                          `Stage ${epIdx + 1} • Lv ${startLv}–${endLv} • ${seasonShort}`,
                          `Chặng ${epIdx + 1} • Màn ${startLv}–${endLv} • ${seasonShort}`
                        )}
                      </div>
                      <h3 className="truncate text-sm font-black text-[#4A2812]">
                        {getWorldTitle(lang, startLv, worldTheme.viTitle)}
                      </h3>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <div className="text-xs font-black text-[#1F8A4C]">
                      {clearedInEpisode}/{EPISODE_SIZE}
                    </div>
                    <div className="mt-1 h-2 w-14 overflow-hidden rounded-full bg-[#E8D7BC] border border-[#C9AF89]">
                      <div
                        className="h-full rounded-full bg-[#2EC466]"
                        style={{ width: `${(clearedInEpisode / EPISODE_SIZE) * 100}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="relative py-4 flex flex-col items-center gap-4">
                  <div
                    className="pointer-events-none absolute top-6 bottom-6 w-1 border-l-[3px] border-dashed border-[#D6BA92]"
                    aria-hidden="true"
                  />

                  {levels.map((lv, idx) => {
                    const isUnlocked = lv <= highest;
                    const isFrontier = lv === highest;
                    const stars = meta.levelStars?.[lv] ?? (lv < highest ? 2 : 0);
                    const isBoss = lv % 5 === 0 && lv >= 5;
                    const isHard = !isBoss && lv % 5 === 4;

                    let nodeStyle =
                      'bg-[#EAE0D0] text-[#9A826A] border-[#BFA98E] shadow-[0_4px_0_#BFA98E]';
                    if (isFrontier) {
                      nodeStyle =
                        'bg-gradient-to-b from-[#5BE38A] to-[#1FA350] text-white border-[#146B34] shadow-[0_5px_0_#146B34] ring-4 ring-[#2EC466]/30';
                    } else if (isUnlocked && isBoss) {
                      nodeStyle =
                        'bg-gradient-to-b from-[#B388FF] to-[#7C3AED] text-white border-[#4C1D95] shadow-[0_4px_0_#4C1D95]';
                    } else if (isUnlocked && isHard) {
                      nodeStyle =
                        'bg-gradient-to-b from-[#FF7B98] to-[#E12D56] text-white border-[#991536] shadow-[0_4px_0_#991536]';
                    } else if (isUnlocked) {
                      nodeStyle =
                        'bg-gradient-to-b from-[#FFE680] to-[#F5B025] text-[#4A2812] border-[#8A4D06] shadow-[0_4px_0_#8A4D06]';
                    }

                    return (
                      <div
                        key={lv}
                        className="relative z-10 flex items-center gap-3"
                        style={{ transform: `translateX(${S_CURVE_OFFSETS[idx]})` }}
                      >
                        <button
                          disabled={!isUnlocked}
                          onClick={() => onSelectLevel(lv)}
                          className={`flex h-14 w-14 flex-col items-center justify-center rounded-full border-[2.5px] font-black transition active:translate-y-1 ${nodeStyle}`}
                        >
                          {isUnlocked ? (
                            <>
                              <span className="text-lg leading-none">{lv}</span>
                              {isBoss && <span className="text-[9px] font-black uppercase">Boss</span>}
                              {isHard && (
                                <span className="text-[9px] font-black uppercase">
                                  {tr(lang, 'Hard', 'Khó')}
                                </span>
                              )}
                            </>
                          ) : (
                            <Lock className="h-5 w-5 opacity-75" strokeWidth={2.5} />
                          )}
                        </button>

                        <div className="min-w-[96px]">
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3].map(s => (
                              <GoldStarIcon key={s} filled={s <= stars} className="h-5 w-5" />
                            ))}
                          </div>
                          <div className="mt-0.5 text-[11px] font-extrabold text-[#7A5434]">
                            {isFrontier
                              ? tr(lang, 'Next Level', 'Màn tiếp theo')
                              : isUnlocked
                              ? isBoss
                                ? tr(lang, 'Boss Stage', 'Màn Boss')
                                : isHard
                                ? tr(lang, 'Hard Stage', 'Màn Khó')
                                : tr(lang, 'Unlocked', 'Đã mở')
                              : tr(lang, 'Locked', 'Chưa mở')}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-1 flex items-center justify-between gap-3 rounded-2xl border-2 border-[#E4C280] bg-[#FFF4D6] px-3 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TreasureChestIcon className="h-10 w-10 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-black text-[#4A2812]">
                        {tr(lang, `Stage ${epIdx + 1} Chest`, `Rương Chặng ${epIdx + 1}`)}
                      </div>
                      <div className="flex items-center gap-1 text-[11px] font-extrabold text-[#9A5B0C]">
                        <CarrotCoinIcon className="h-4 w-4 shrink-0" />
                        <span className="truncate">
                          {tr(
                            lang,
                            `+${chestReward.coins} Coins · +1 Item`,
                            `+${chestReward.coins} Xu · +1 Quà`
                          )}
                        </span>
                      </div>
                    </div>
                  </div>

                  {chestClaimed ? (
                    <span className="inline-flex items-center gap-1 rounded-xl bg-[#DDF5E6] px-3 py-1.5 text-xs font-black text-[#1F8A4C]">
                      <Check className="h-4 w-4" strokeWidth={3} />
                      {tr(lang, 'Claimed', 'Đã nhận')}
                    </span>
                  ) : chestUnlocked ? (
                    <button
                      onClick={() => onClaimEpisodeChest(endLv)}
                      className="game-cta-gold shrink-0 px-3.5 py-2 text-xs font-black"
                    >
                      {tr(lang, 'Open', 'Mở Rương')}
                    </button>
                  ) : (
                    <span className="shrink-0 rounded-xl bg-[#ECD9B4] px-2.5 py-1.5 text-[11px] font-black text-[#7A5434]">
                      {tr(lang, `Lv ${endLv}`, `Màn ${endLv}`)}
                    </span>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        <div className="safe-bottom border-t-2 border-[#DEC49E] bg-[#FFF8EA] px-4 pt-3 pb-3">
          <button
            onClick={() => onSelectLevel(highest)}
            className="game-cta-green flex h-[54px] w-full items-center justify-center gap-2 text-base font-black"
          >
            <span>{tr(lang, `PLAY · LEVEL ${highest}`, `CHƠI · MÀN ${highest}`)}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
