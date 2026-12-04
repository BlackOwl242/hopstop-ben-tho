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
import { AppLanguage, SEASON_EN_LABELS, tr } from '../i18n/locale';
import { PRIVACY_POLICY_URL, SUPPORT_URL, openExternalUrl } from '../services/nativeBridge';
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
  lang: AppLanguage;
  meta: PlayerMetaProgress;
  activeSeason: SeasonConfig;
  nextHeartInSec: number;
  hasUnclaimedChest: boolean;
  showPrivacyOptionsBtn: boolean;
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
  onToggleLanguage: () => void;
  onOpenPrivacyOptions: () => void;
}

export const HomeMenuScreen: React.FC<HomeMenuScreenProps> = ({
  lang,
  meta,
  activeSeason,
  nextHeartInSec,
  hasUnclaimedChest,
  showPrivacyOptionsBtn,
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
  onToggleHighContrast,
  onToggleLanguage,
  onOpenPrivacyOptions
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

  const seasonName = lang === 'vi' ? activeSeason.viName : SEASON_EN_LABELS[activeSeason.id].name;
  const seasonShort =
    lang === 'vi' ? activeSeason.shortLabel : SEASON_EN_LABELS[activeSeason.id].shortLabel;

  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-between overflow-hidden">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#FFF8EB]/55 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#FFF4E0]/70 via-[#FFF4E0]/20 to-transparent"
        aria-hidden="true"
      />

      {/* 1. TOP CURRENCY CAPSULES & SETTINGS */}
      <header className="pointer-events-auto relative z-10 flex items-center justify-between gap-2 px-3 safe-top sm:mx-auto sm:w-full sm:max-w-md sm:px-4">
        <div className="flex items-center gap-2.5">
          <button
            onClick={meta.hearts < MAX_HEARTS ? onRefillHearts : () => onOpenTab('map')}
            title={
              meta.hearts < MAX_HEARTS
                ? tr(
                    lang,
                    `Refill Hearts (${HEART_REFILL_COST_COINS} Coins)`,
                    `Hồi đầy Tim (${HEART_REFILL_COST_COINS} Xu)`
                  )
                : tr(lang, 'Hearts Full', 'Tim đã đầy')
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

          <button
            onClick={() => onOpenTab('showroom')}
            title={tr(lang, 'Carrot Coins', 'Xu Cà Rốt')}
            className="game-meter relative flex h-10 items-center pl-8 pr-3.5 active:scale-95 transition-transform"
          >
            <CarrotCoinIcon className="absolute -left-2 h-9 w-9" />
            <span className="text-sm font-black tracking-tight text-[#C26E11]">
              {meta.coins}
            </span>
          </button>
        </div>

        <button
          onClick={() => setSettingsOpen(true)}
          aria-label={tr(lang, 'Game Settings', 'Cài đặt game')}
          className="game-medallion flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FFF6D6]"
        >
          <GearSettingsIcon className="h-7 w-7" />
        </button>
      </header>

      {/* 2. LOGO + SIDE PILLOWS + PLAY CTA */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-between px-3 py-1.5 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="pointer-events-auto flex flex-col items-center pt-0.5">
          <img
            src={lang === 'vi' ? '/assets/ui/hopstop-logo.png' : '/assets/ui/hopstop-logo-en.png'}
            alt={tr(lang, 'Hopstop: Bunny Jam', 'Hopstop: Bến Thỏ')}
            className="w-[278px] max-w-[82vw] select-none object-contain"
            draggable={false}
          />
          <div className="-mt-1.5 inline-flex items-center gap-1.5 rounded-full border-2 border-[#5C3B28] bg-[#FFFDF8]/95 px-3.5 py-0.5 text-[11px] font-black text-[#5C3B28] shadow-[0_3px_0_rgba(92,59,40,0.22)]">
            <span>{seasonName}</span>
            <span className="text-[#FF7D9B]">•</span>
            <span>{tr(lang, `Level ${playLv}`, `Màn ${playLv}`)}</span>
          </div>
        </div>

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
              {tr(lang, 'Daily Gift', 'Quà 7 ngày')}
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
              {seasonShort}
            </span>
          </button>
        </div>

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
            <span>{tr(lang, `PLAY · LEVEL ${playLv}`, `CHƠI · MÀN ${playLv}`)}</span>
          </button>
        </div>
      </div>

      {/* 3. BOTTOM 4-TAB NAVIGATION */}
      <nav
        aria-label={tr(lang, 'Game Navigation', 'Thanh điều hướng game')}
        className="pointer-events-auto relative z-10 border-t-[3px] border-[#5C3B28] bg-[#FFFDF8] px-2 pt-2 safe-bottom shadow-[0_-4px_16px_rgba(92,59,40,0.14)] sm:mx-auto sm:mb-2 sm:w-full sm:max-w-md sm:rounded-3xl sm:border-[3px]"
      >
        <div className="grid grid-cols-4 gap-1.5">
          <button className="-mt-3 flex flex-col items-center justify-center rounded-2xl border-[2.5px] border-[#5C3B28] bg-[#FFE680] py-1.5 shadow-[0_4px_0_#D9A01C]">
            <CottageHomeIcon className="h-7 w-7" />
            <span className="mt-0.5 text-[11px] font-black text-[#5C3B28]">
              {tr(lang, 'Home', 'Trang chủ')}
            </span>
          </button>

          <button
            onClick={() => onOpenTab('map')}
            className="relative flex flex-col items-center justify-center rounded-2xl bg-[#FFF4E2] py-1.5 border-2 border-[#E6D0B3] active:scale-95 transition-transform"
          >
            <SagaMapIcon className="h-7 w-7" />
            <span className="mt-0.5 text-[11px] font-black text-[#6E4934]">
              {tr(lang, 'Map', 'Bản đồ')}
            </span>
            {hasUnclaimedChest && (
              <span className="absolute right-2.5 top-1 h-3 w-3 rounded-full border-2 border-[#5C3B28] bg-[#FF6B8B]" />
            )}
          </button>

          <button
            onClick={() => onOpenTab('sanctuary')}
            className="flex flex-col items-center justify-center rounded-2xl bg-[#EEFBF2] py-1.5 border-2 border-[#C6EBD2] active:scale-95 transition-transform"
          >
            <GardenPatchIcon className="h-7 w-7" />
            <span className="mt-0.5 text-[11px] font-black text-[#3B6E4C]">
              {tr(lang, 'Garden', 'Khu vườn')}
            </span>
          </button>

          <button
            onClick={() => onOpenTab('showroom')}
            className="flex flex-col items-center justify-center rounded-2xl bg-[#FFF0F4] py-1.5 border-2 border-[#F5C6D4] active:scale-95 transition-transform"
          >
            <WoodCartIcon className="h-7 w-7" />
            <span className="mt-0.5 text-[11px] font-black text-[#8A4458]">
              {tr(lang, '3D Garage', 'Xưởng 3D')}
            </span>
          </button>
        </div>
      </nav>

      {/* 4. SETTINGS POPUP (Includes Language, Privacy Policy & GDPR Ad Options) */}
      {settingsOpen && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#4A3224]/45 p-4"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="game-parchment-panel animate-sheet-up max-h-[88dvh] w-full max-w-xs overflow-y-auto rounded-[28px] p-5"
            onClick={e => e.stopPropagation()}
          >
            <div className="game-wood-ribbon -mt-2 mx-auto mb-4 w-fit rounded-2xl px-6 py-2 text-center text-base font-black">
              {tr(lang, 'Settings', 'Cài Đặt')}
            </div>

            <div className="space-y-2.5">
              <button
                onClick={onToggleLanguage}
                className="game-tile-btn flex h-[48px] w-full items-center justify-between rounded-2xl px-4 py-2"
              >
                <span className="text-sm font-black text-[#4A2812]">
                  {tr(lang, 'Language', 'Ngôn ngữ')}
                </span>
                <span className="rounded-full bg-[#FF8BA7] px-3 py-1 text-xs font-black text-white">
                  {lang === 'vi' ? 'Tiếng Việt' : 'English'}
                </span>
              </button>

              <button
                onClick={onToggleSound}
                className="game-tile-btn flex h-[48px] w-full items-center justify-between rounded-2xl px-4 py-2"
              >
                <div className="flex items-center gap-3">
                  <SoundWoodIcon muted={!meta.soundEnabled} className="h-6 w-6" />
                  <span className="text-sm font-black text-[#4A2812]">
                    {tr(lang, 'Sound', 'Âm thanh')}
                  </span>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black text-white ${
                    meta.soundEnabled ? 'bg-[#2EC466]' : 'bg-[#A68B73]'
                  }`}
                >
                  {meta.soundEnabled ? tr(lang, 'ON', 'BẬT') : tr(lang, 'OFF', 'TẮT')}
                </span>
              </button>

              <button
                onClick={onToggleHaptics}
                className="game-tile-btn flex h-[48px] w-full items-center justify-between rounded-2xl px-4 py-2"
              >
                <div className="flex items-center gap-3">
                  <GearSettingsIcon className="h-6 w-6" />
                  <span className="text-sm font-black text-[#4A2812]">
                    {tr(lang, 'Haptics', 'Rung phản hồi')}
                  </span>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black text-white ${
                    meta.hapticsEnabled ? 'bg-[#2EC466]' : 'bg-[#A68B73]'
                  }`}
                >
                  {meta.hapticsEnabled ? tr(lang, 'ON', 'BẬT') : tr(lang, 'OFF', 'TẮT')}
                </span>
              </button>

              <button
                onClick={onToggleGraphics}
                className="game-tile-btn flex h-[48px] w-full items-center justify-between rounded-2xl px-4 py-2"
              >
                <div className="flex items-center gap-3">
                  <GoldStarIcon filled className="h-6 w-6" />
                  <span className="text-sm font-black text-[#4A2812]">
                    {tr(lang, 'Graphics', 'Đồ họa')}
                  </span>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black text-white ${
                    graphicsQuality === 'high' ? 'bg-[#FF8BA7]' : 'bg-[#4AAEE8]'
                  }`}
                >
                  {graphicsQuality === 'high'
                    ? tr(lang, 'HIGH', 'ĐẸP NHẤT')
                    : tr(lang, 'SMOOTH', 'SIÊU MƯỢT')}
                </span>
              </button>

              <button
                onClick={onToggleHighContrast}
                className="game-tile-btn flex h-[48px] w-full items-center justify-between rounded-2xl px-4 py-2"
              >
                <div className="flex items-center gap-3">
                  <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden="true">
                    <circle cx="12" cy="12" r="9.5" fill="#FFFDF8" stroke="#5C3B28" strokeWidth="2.2" />
                    <path d="M12 2.5A9.5 9.5 0 0 1 12 21.5Z" fill="#5C3B28" />
                  </svg>
                  <span className="text-sm font-black text-[#4A2812]">
                    {tr(lang, 'Focus Mode', 'Tương phản cao')}
                  </span>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black text-white ${
                    highContrastMode ? 'bg-[#2B2B2B]' : 'bg-[#A68B73]'
                  }`}
                >
                  {highContrastMode ? tr(lang, 'ON', 'BẬT') : tr(lang, 'OFF', 'TẮT')}
                </span>
              </button>

              <button
                onClick={onToggleFpsHud}
                className="game-tile-btn flex h-[48px] w-full items-center justify-between rounded-2xl px-4 py-2"
              >
                <div className="flex items-center gap-3">
                  <StreakBadgeIcon crowned={false} className="h-6 w-6" />
                  <span className="text-sm font-black text-[#4A2812]">
                    {tr(lang, 'Show FPS', 'Hiện FPS thực')}
                  </span>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black text-white ${
                    showFpsHud ? 'bg-[#2EC466]' : 'bg-[#A68B73]'
                  }`}
                >
                  {showFpsHud ? tr(lang, 'ON', 'BẬT') : tr(lang, 'OFF', 'TẮT')}
                </span>
              </button>

              {showPrivacyOptionsBtn && (
                <button
                  onClick={onOpenPrivacyOptions}
                  className="game-tile-btn flex h-[44px] w-full items-center justify-center rounded-2xl !bg-[#EEF8FF] px-4 text-xs font-black text-[#266999]"
                >
                  {tr(lang, 'Privacy & Ad Preferences', 'Tùy chọn Quyền riêng tư & Quảng cáo')}
                </button>
              )}

              <div className="flex items-center justify-center gap-4 pt-1 text-[11px] font-extrabold text-[#8A6953]">
                <button
                  type="button"
                  onClick={() => openExternalUrl(PRIVACY_POLICY_URL)}
                  className="underline hover:text-[#4A2812]"
                >
                  {tr(lang, 'Privacy Policy', 'Chính sách bảo mật')}
                </button>
                <span>•</span>
                <button
                  type="button"
                  onClick={() => openExternalUrl(SUPPORT_URL)}
                  className="underline hover:text-[#4A2812]"
                >
                  {tr(lang, 'Support', 'Hỗ trợ')}
                </button>
              </div>
            </div>

            <button
              onClick={() => setSettingsOpen(false)}
              className="game-cta-green mt-4 flex h-12 w-full items-center justify-center text-base font-black"
            >
              {tr(lang, 'Done', 'Xong')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
