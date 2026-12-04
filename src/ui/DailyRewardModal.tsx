import React from 'react';
import { Check, X } from 'lucide-react';
import { DAILY_TREAT_CALENDAR, canClaimDailyTreat } from '../core/sagaSystem';
import { PlayerMetaProgress } from '../core/types';
import { AppLanguage, getDailyTreatTitle, tr } from '../i18n/locale';
import {
  BalloonVipIcon,
  CarrotCoinIcon,
  GiftBoxIcon,
  HornArrangeIcon,
  MagicOrbJumbleIcon,
  MagnetBoostIcon,
  RubyHeartIcon,
  TreasureChestIcon
} from './GameIcons';

interface DailyRewardModalProps {
  lang: AppLanguage;
  meta: PlayerMetaProgress;
  onClose: () => void;
  onClaimToday: () => void;
}

export const DailyRewardModal: React.FC<DailyRewardModalProps> = ({
  lang,
  meta,
  onClose,
  onClaimToday
}) => {
  const claimable = canClaimDailyTreat(meta);
  const currentDayIndex = (meta.dailyStreakDay ?? 0) % 7;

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
            <GiftBoxIcon className="h-9 w-9 shrink-0" />
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[16px] font-black text-[#4A2812] leading-tight sm:text-lg">
                {tr(lang, '7-Day Daily Rewards', 'Quà điểm danh 7 ngày')}
              </h2>
              <p className="truncate text-[11px] font-bold text-[#7A5434]">
                {tr(
                  lang,
                  'Check in daily for the Day 7 Grand Chest.',
                  'Ghé mỗi ngày mở rương lớn ngày thứ 7.'
                )}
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

        <div className="mt-3 grid grid-cols-3 gap-2">
          {DAILY_TREAT_CALENDAR.map((item, idx) => {
            const isPast = idx < currentDayIndex;
            const isToday = idx === currentDayIndex;
            const isGrand = Boolean(item.highlight);

            const renderRewardArt = () => {
              if (isPast) return <Check className="h-6 w-6 text-[#1F8A4C]" strokeWidth={3} />;
              if (isGrand) return <TreasureChestIcon className="h-10 w-10" />;
              if (item.booster === 'arrange') return <HornArrangeIcon className="h-8 w-8" />;
              if (item.booster === 'jumble') return <MagicOrbJumbleIcon className="h-8 w-8" />;
              if (item.booster === 'vip') return <BalloonVipIcon className="h-8 w-8" />;
              if (item.booster === 'magnet') return <MagnetBoostIcon className="h-8 w-8" />;
              if (item.fullHearts) return <RubyHeartIcon className="h-8 w-8" />;
              return <CarrotCoinIcon className="h-8 w-8" />;
            };

            return (
              <div
                key={item.day}
                className={`rounded-2xl border-2 p-2.5 text-center ${
                  isGrand ? 'col-span-3 flex items-center justify-between text-left px-4 py-3' : ''
                } ${
                  isToday && claimable
                    ? 'border-[#D9820B] bg-[#FFF1BD] shadow-[0_3px_0_#D9820B]'
                    : isPast
                    ? 'border-[#9AD4AE] bg-[#E8F9EE]'
                    : 'border-[#DFC49B] bg-[#FFFDF8]'
                }`}
              >
                <div className={isGrand ? 'flex items-center gap-3' : 'flex flex-col items-center'}>
                  <div className="flex h-10 w-10 items-center justify-center">
                    {renderRewardArt()}
                  </div>
                  <div className={isGrand ? '' : 'mt-1'}>
                    <div className="text-[11px] font-black text-[#9A6326]">
                      {tr(lang, `Day ${item.day}`, `Ngày ${item.day}`)}
                    </div>
                    <div className="text-xs font-black leading-tight text-[#4A2812]">
                      {getDailyTreatTitle(lang, item.day, item.title)}
                    </div>
                  </div>
                </div>

                {isGrand && (
                  <div className="flex items-center gap-1 rounded-xl bg-[#FFD859] border-2 border-[#8A4D06] px-2.5 py-1 text-xs font-black text-[#4A2812]">
                    <CarrotCoinIcon className="h-4 w-4" />
                    <span>+{item.coins}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-5">
          {claimable ? (
            <button
              onClick={onClaimToday}
              className="game-cta-green flex h-[54px] w-full items-center justify-center gap-2 text-base font-black"
            >
              <span>
                {tr(lang, `CLAIM DAY ${currentDayIndex + 1}`, `NHẬN QUÀ NGÀY ${currentDayIndex + 1}`)}
              </span>
            </button>
          ) : (
            <button
              onClick={onClose}
              className="game-tile-btn flex h-12 w-full items-center justify-center rounded-2xl text-sm font-black text-[#5E3818]"
            >
              {tr(lang, 'Claimed for today — see you tomorrow!', 'Hôm nay bạn nhận rồi, mai ghé lại nhé.')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
