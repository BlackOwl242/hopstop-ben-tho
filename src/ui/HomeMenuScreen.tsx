import React, { useState } from 'react';
import {
  EPISODE_SIZE,
  HEART_REFILL_COST_COINS,
  MAX_HEARTS,
  canClaimDailyTreat,
  formatCountdownMMSS,
  getWinStreakTierInfo
} from '../core/sagaSystem';
import { PlayerMetaProgress } from '../core/types';
import { SeasonConfig } from '../themes/WorldThemeRegistry';
import {
  CarrotCoinIcon,
  CottageHomeIcon,
  GardenPatchIcon,
  GearSettingsIcon,
  GiftBoxIcon,
  GoldStarIcon,
  RubyHeartIcon,
  SagaMapIcon,
  SoundWoodIcon,
  StreakBadgeIcon,
  TreasureChestIcon,
  WeatherArtIcon,
  WoodCartIcon
} from './GameIcons';

export type MenuTabId = 'home' | 'map' | 'sanctuary' | 'showroom';

interface HomeMenuScreenProps {
  meta: PlayerMetaProgress;
  activeSeason: SeasonConfig;
  nextHeartInSec: number;
  hasUnclaimedChest: boolean;
  onPlayNow: () => void;
  onOpenTab: (tab: Exclude<MenuTabId, 'home'>) => void;
  onOpenDailyTreat: () => void;
  onCycleWeatherPreview: () => void;
  onRefillHearts: () => void;
  graphicsQuality: 'high' | 'smooth';
  showFpsHud: boolean;
  highContrastMode: boolean;
  onToggleSound: () => void;
  onToggleHaptics: () => void;
  onToggleGraphics: () => void;
  onToggleFpsHud: () => void;
  onToggleHighContrast: () => void;
}

export const HomeMenuScreen: React.FC<HomeMenuScreenProps> = ({
  meta,
  activeSeason,
  nextHeartInSec,
  hasUnclaimedChest,
  onPlayNow,
  onOpenTab,
  onOpenDailyTreat,
  onCycleWeatherPreview,
  onRefillHearts,
  graphicsQuality,
  showFpsHud,
  highContrastMode,
  onToggleSound,
  onToggleHaptics,
  onToggleGraphics,
  onToggleFpsHud,
  onToggleHighContrast
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);

  const playLv = Math.max(1, meta.currentLevel);
  const highest = Math.max(1, meta.highestLevel);
  const episodeNumber = Math.floor((playLv - 1) / EPISODE_SIZE) + 1;
  const clearedInEpisode = Math.min(
    EPISODE_SIZE,
    Math.max(0, highest - 1 - (episodeNumber - 1) * EPISODE_SIZE)
  );
  const totalStars = Object.values(meta.levelStars ?? {}).reduce((a, b) => a + b, 0);
  const dailyReady = canClaimDailyTreat(meta);
  const streakInfo = getWinStreakTierInfo(meta.winStreak);

  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-between overflow-hidden">
      {/* Ultra-soft pastel edge tint (keeps Cat Snack Bar live village bright & cozy!) */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#FFF8EB]/55 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#FFF4E0]/70 via-[#FFF4E0]/20 to-transparent"
        aria-hidden="true"
      />

      {/* =====================================================================
          1. CAT SNACK BAR CREAM-WHITE PILL CURRENCY CAPSULES!
         ===================================================================== */}
      <header className="pointer-events-auto relative z-10 flex items-center justify-between gap-2 px-3 safe-top sm:mx-auto sm:w-full sm:max-w-md sm:px-4">
        <div className="flex items-center gap-2.5">
          {/* Ruby Heart Pill */}
          <button
            onClick={meta.hearts < MAX_HEARTS ? onRefillHearts : () => onOpenTab('map')}
            title={
              meta.hearts < MAX_HEARTS
                ? `Hồi đầy Tim (${HEART_REFILL_COST_COINS} Xu)`
                : 'Tim đã đầy'
            }
            className="game-meter relative flex h-10 items-center pl-8 pr-3 active:scale-95 transition-transform"
          >
            <RubyHeartIcon className="absolute -left-2 h-9 w-9" />
            <span className="text-sm font-black tracking-tight text-[#5C3B28]">
              {meta.hearts}/{MAX_HEARTS}
            </span>
            {meta.hearts < MAX_HEARTS && (
              <span className="ml-1.5 text-[10px] font-extrabold text-[#D95B7A]">
                {formatCountdownMMSS(nextHeartInSec)}
              </span>
            )}
          </button>

          {/* Golden Carrot Coin Pill */}
          <button
            onClick={() => onOpenTab('showroom')}
            title="Xu Cà Rốt"
            className="game-meter relative flex h-10 items-center pl-8 pr-3.5 active:scale-95 transition-transform"
          >
            <CarrotCoinIcon className="absolute -left-2 h-9 w-9" />
            <span className="text-sm font-black tracking-tight text-[#C26E11]">
              {meta.coins}
            </span>
          </button>
        </div>

        {/* Cute Pastel Butter Settings Medallion */}
        <button
          onClick={() => setSettingsOpen(true)}
          aria-label="Cài đặt game"
          className="game-medallion flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FFF6D6]"
        >
          <GearSettingsIcon className="h-7 w-7" />
        </button>
      </header>

      {/* =====================================================================
          2. GOOGLE PLAY STORE-GRADE HOPSTOP GAME TITLE LOGO + 2 CLEAN SIDE PILLOWS
         ===================================================================== */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-between px-3 py-1.5 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="pointer-events-auto flex flex-col items-center pt-0.5">
          <img
            src="/assets/ui/hopstop-logo.png"
            alt="Hopstop: Bến Thỏ"
            className="w-[278px] max-w-[82vw] select-none object-contain"
            draggable={false}
          />
          <div className="-mt-1.5 inline-flex items-center gap-1.5 rounded-full border-2 border-[#5C3B28] bg-[#FFFDF8]/95 px-3.5 py-0.5 text-[11px] font-black text-[#5C3B28] shadow-[0_3px_0_rgba(92,59,40,0.22)]">
            <span>{activeSeason.viName}</span>
            <span className="text-[#FF7D9B]">•</span>
            <span>Màn {playLv}</span>
          </div>
        </div>

        {/* 2 Clean Pastel Floating Icon Buttons */}
        <div className="flex w-full items-center justify-between px-0.5">
          <button
            onClick={onOpenDailyTreat}
            className="pointer-events-auto flex flex-col items-center active:scale-95 transition-transform"
          >
            <div className="game-medallion relative flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF3C4]">
              <GiftBoxIcon className="h-9 w-9" />
              {dailyReady && (
                <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#5C3B28] bg-[#FF6B8B] text-[10px] font-black text-white">
                  !
                </span>
              )}
            </div>
            <span className="mt-1 rounded-full bg-[#FFFDF8]/90 px-2 py-0.5 text-[10px] font-black text-[#5C3B28] border border-[#5C3B28]/30">
              Quà 7 ngày
            </span>
          </button>

          <button
            onClick={onCycleWeatherPreview}
            className="pointer-events-auto flex flex-col items-center active:scale-95 transition-transform"
          >
            <div className="game-medallion flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EBF7FF]">
              <WeatherArtIcon season={activeSeason.id} className="h-9 w-9" />
            </div>
            <span className="mt-1 rounded-full bg-[#FFFDF8]/90 px-2 py-0.5 text-[10px] font-black text-[#5C3B28] border border-[#5C3B28]/30">
              {activeSeason.shortLabel}
            </span>
          </button>
        </div>

        {/* Bottom Play Block: Cream Progress Capsule + Signature Mint PLAY CTA! */}
        <div className="pointer-events-auto w-full space-y-2.5 pb-1.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              onClick={() => onOpenTab('map')}
              className="game-meter flex h-9 flex-1 items-center gap-2 px-2.5 active:scale-95 transition-transform"
            >
              <TreasureChestIcon className="h-6 w-6 shrink-0" />
              <div className="flex-1 h-2.5 overflow-hidden rounded-full bg-[#F2E3CE] border border-[#C9AF8E]">
                <div
                  className="h-full rounded-full bg-[#4CD97B]"
                  style={{
                    width: `${Math.max(12, (clearedInEpisode / EPISODE_SIZE) * 100)}%`
                  }}
                />
              </div>
              <span className="text-[11px] font-black text-[#5C3B28] whitespace-nowrap">
                {clearedInEpisode}/{EPISODE_SIZE}
              </span>
            </button>

            <div className="game-meter flex h-9 items-center gap-1 px-2.5">
              <GoldStarIcon className="h-5 w-5" />
              <span className="text-xs font-black text-[#C26E11]">{totalStars}</span>
            </div>

            {meta.winStreak > 0 && (
              <div className="game-meter flex h-9 items-center gap-1 px-2.5">
                <StreakBadgeIcon crowned={streakInfo.tier >= 3} className="h-5 w-5" />
                <span className="text-xs font-black text-[#D95B7A]">x{meta.winStreak}</span>
              </div>
            )}
          </div>

          <button
            onClick={onPlayNow}
            className="game-cta-green flex h-[62px] w-full items-center justify-center gap-3 text-[21px] font-black tracking-wide"
          >
            <svg viewBox="0 0 24 24" className="h-7 w-7 fill-white" aria-hidden="true">
              <path d="M6 4.5v15l13-7.5-13-7.5Z" stroke="#268F4A" strokeWidth="1.8" strokeLinejoin="round" />
            </svg>
            <span>CHƠI · MÀN {playLv}</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          3. CAT SNACK BAR AIRY CREAM-PASTEL 4-TAB BOTTOM BAR!
         ===================================================================== */}
      <nav
        aria-label="Thanh điều hướng game"
        className="pointer-events-auto relative z-10 border-t-[3px] border-[#5C3B28] bg-[#FFFDF8] px-2 pt-2 safe-bottom shadow-[0_-4px_16px_rgba(92,59,40,0.14)] sm:mx-auto sm:mb-2 sm:w-full sm:max-w-md sm:rounded-3xl sm:border-[3px]"
      >
        <div className="grid grid-cols-4 gap-1.5">
          {/* Active Home Tab Pops Upward in Butter Yellow! */}
          <button className="-mt-3 flex flex-col items-center justify-center rounded-2xl border-[2.5px] border-[#5C3B28] bg-[#FFE680] py-1.5 shadow-[0_4px_0_#D9A01C]">
            <CottageHomeIcon className="h-7 w-7" />
            <span className="mt-0.5 text-[11px] font-black text-[#5C3B28]">Trang chủ</span>
          </button>

          <button
            onClick={() => onOpenTab('map')}
            className="relative flex flex-col items-center justify-center rounded-2xl bg-[#FFF4E2] py-1.5 border-2 border-[#E6D0B3] active:scale-95 transition-transform"
          >
            <SagaMapIcon className="h-7 w-7" />
            <span className="mt-0.5 text-[11px] font-black text-[#6E4934]">Bản đồ</span>
            {hasUnclaimedChest && (
              <span className="absolute right-2.5 top-1 h-3 w-3 rounded-full border-2 border-[#5C3B28] bg-[#FF6B8B]" />
            )}
          </button>

          <button
            onClick={() => onOpenTab('sanctuary')}
            className="flex flex-col items-center justify-center rounded-2xl bg-[#EEFBF2] py-1.5 border-2 border-[#C6EBD2] active:scale-95 transition-transform"
          >
            <GardenPatchIcon className="h-7 w-7" />
            <span className="mt-0.5 text-[11px] font-black text-[#3B6E4C]">Khu vườn</span>
          </button>

          <button
            onClick={() => onOpenTab('showroom')}
            className="flex flex-col items-center justify-center rounded-2xl bg-[#FFF0F4] py-1.5 border-2 border-[#F5C6D4] active:scale-95 transition-transform"
          >
            <WoodCartIcon className="h-7 w-7" />
            <span className="mt-0.5 text-[11px] font-black text-[#8A4458]">Xưởng 3D</span>
          </button>
        </div>
      </nav>

      {/* =====================================================================
          4. CAT SNACK BAR CREAM SETTINGS POPUP (No Heavy Blur!)
         ===================================================================== */}
      {settingsOpen && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#4A3224]/45 p-4"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="game-parchment-panel animate-sheet-up w-full max-w-xs rounded-[28px] p-5"
            onClick={e => e.stopPropagation()}
          >
            <div className="game-wood-ribbon -mt-9 mx-auto mb-4 w-fit rounded-2xl px-6 py-2 text-center text-base font-black">
              Cài Đặt
            </div>

            <div className="space-y-3">
              <button
                onClick={onToggleSound}
                className="game-tile-btn flex h-[52px] w-full items-center justify-between rounded-2xl px-4 py-2.5"
              >
                <div className="flex items-center gap-3">
                  <SoundWoodIcon muted={!meta.soundEnabled} className="h-7 w-7" />
                  <span className="text-sm font-black text-[#4A2812]">Âm thanh</span>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black text-white ${
                    meta.soundEnabled ? 'bg-[#2EC466]' : 'bg-[#A68B73]'
                  }`}
                >
                  {meta.soundEnabled ? 'BẬT' : 'TẮT'}
                </span>
              </button>

              <button
                onClick={onToggleHaptics}
                className="game-tile-btn flex h-[52px] w-full items-center justify-between rounded-2xl px-4 py-2.5"
              >
                <div className="flex items-center gap-3">
                  <GearSettingsIcon className="h-7 w-7" />
                  <span className="text-sm font-black text-[#4A2812]">Rung phản hồi</span>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black text-white ${
                    meta.hapticsEnabled ? 'bg-[#2EC466]' : 'bg-[#A68B73]'
                  }`}
                >
                  {meta.hapticsEnabled ? 'BẬT' : 'TẮT'}
                </span>
              </button>

              <button
                onClick={onToggleGraphics}
                className="game-tile-btn flex h-[52px] w-full items-center justify-between rounded-2xl px-4 py-2.5"
              >
                <div className="flex items-center gap-3">
                  <GoldStarIcon filled className="h-6 w-6" />
                  <span className="text-sm font-black text-[#4A2812]">Đồ họa</span>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black text-white ${
                    graphicsQuality === 'high' ? 'bg-[#FF8BA7]' : 'bg-[#4AAEE8]'
                  }`}
                >
                  {graphicsQuality === 'high' ? 'ĐẸP NHẤT' : 'SIÊU MƯỢT'}
                </span>
              </button>

              <button
                onClick={onToggleHighContrast}
                className="game-tile-btn flex h-[52px] w-full items-center justify-between rounded-2xl px-4 py-2.5"
              >
                <div className="flex items-center gap-3">
                  <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden="true">
                    <circle cx="12" cy="12" r="9.5" fill="#FFFDF8" stroke="#5C3B28" strokeWidth="2.2" />
                    <path d="M12 2.5A9.5 9.5 0 0 1 12 21.5Z" fill="#5C3B28" />
                  </svg>
                  <span className="text-sm font-black text-[#4A2812]">Tương phản cao</span>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black text-white ${
                    highContrastMode ? 'bg-[#2B2B2B]' : 'bg-[#A68B73]'
                  }`}
                >
                  {highContrastMode ? 'BẬT' : 'TẮT'}
                </span>
              </button>

              <button
                onClick={onToggleFpsHud}
                className="game-tile-btn flex h-[52px] w-full items-center justify-between rounded-2xl px-4 py-2.5"
              >
                <div className="flex items-center gap-3">
                  <StreakBadgeIcon crowned={false} className="h-6 w-6" />
                  <span className="text-sm font-black text-[#4A2812]">Hiện FPS thực</span>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black text-white ${
                    showFpsHud ? 'bg-[#2EC466]' : 'bg-[#A68B73]'
                  }`}
                >
                  {showFpsHud ? 'BẬT' : 'TẮT'}
                </span>
              </button>
            </div>

            <button
              onClick={() => setSettingsOpen(false)}
              className="game-cta-green mt-5 flex h-12 w-full items-center justify-center text-base font-black"
            >
              Xong
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
