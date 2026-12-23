import React, { useState } from 'react';
import {
  EPISODE_SIZE,
  HEART_REFILL_COST_COINS,
  MAX_HEARTS,
  canClaimDailyTreat,
  formatCountdownMMSS,
  getWinStreakTierInfo
} from '../core/sagaSystem';
import { GraphicsQualityMode, PlayerMetaProgress } from '../core/types';
import { AppLanguage, SEASON_EN_LABELS, tr } from '../i18n/locale';
import { PRIVACY_POLICY_URL, SUPPORT_URL, openExternalUrl } from '../services/nativeBridge';
import { SeasonConfig } from '../themes/WorldThemeRegistry';
import {
  CarrotCoinIcon,
  CottageHomeIcon,
  FocusContrastIcon,
  FpsGaugeIcon,
  GardenPatchIcon,
  GearSettingsIcon,
  GiftBoxIcon,
  GoldStarIcon,
  GraphicsDisplayIcon,
  HapticsWoodIcon,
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
  noAdsPrice: string | null;
  noAdsOwned: boolean;
  billingBusy: boolean;
  billingConfigured: boolean;
  billingEligible: boolean;
  onBuyNoAds: () => void;
  onRestoreNoAds: () => void;
  onPlayNow: () => void;
  onOpenTab: (tab: Exclude<MenuTabId, 'home'>) => void;
  onOpenDailyTreat: () => void;
  onCycleWeatherPreview: () => void;
  onRefillHearts: () => void;
  graphicsQuality: GraphicsQualityMode;
  showFpsHud: boolean;
  highContrastMode: boolean;
  onToggleSound: () => void;
  onToggleHaptics: () => void;
  onSelectGraphics: (mode: GraphicsQualityMode) => void;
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
  noAdsPrice,
  noAdsOwned,
  billingBusy,
  billingConfigured,
  billingEligible,
  onBuyNoAds,
  onRestoreNoAds,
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
  onSelectGraphics,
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
        <div className="flex items-center gap-2 min-w-0">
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
            className="game-meter relative flex h-9 items-center pl-7 pr-2.5 active:scale-95 transition-transform sm:h-10 sm:pl-8 sm:pr-3"
          >
            <RubyHeartIcon className="absolute -left-1.5 h-8 w-8 sm:-left-2 sm:h-9 sm:w-9" />
            <span className="text-[13px] font-black tracking-tight text-[#5C3B28] whitespace-nowrap sm:text-sm">
              {meta.hearts}/{MAX_HEARTS}
            </span>
            {meta.hearts < MAX_HEARTS && (
              <span className="ml-1 text-[10px] font-extrabold text-[#D95B7A] whitespace-nowrap">
                {formatCountdownMMSS(nextHeartInSec)}
              </span>
            )}
          </button>

          <button
            onClick={() => onOpenTab('showroom')}
            title={tr(lang, 'Carrot Coins', 'Xu Cà Rốt')}
            className="game-meter relative flex h-9 items-center pl-7 pr-3 active:scale-95 transition-transform sm:h-10 sm:pl-8 sm:pr-3.5"
          >
            <CarrotCoinIcon className="absolute -left-1.5 h-8 w-8 sm:-left-2 sm:h-9 sm:w-9" />
            <span className="text-[13px] font-black tracking-tight text-[#C26E11] whitespace-nowrap sm:text-sm">
              {meta.coins}
            </span>
          </button>
        </div>

        <button
          onClick={() => setSettingsOpen(true)}
          aria-label={tr(lang, 'Game Settings', 'Cài đặt game')}
          className="game-medallion flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FFF6D6] sm:h-11 sm:w-11"
        >
          <GearSettingsIcon className="h-6 w-6 sm:h-7 sm:w-7" />
        </button>
      </header>

      {/* 2. LOGO + SIDE PILLOWS + PLAY CTA */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-between px-3 py-1 sm:mx-auto sm:w-full sm:max-w-md sm:py-1.5">
        <div className="pointer-events-auto flex flex-col items-center">
          <img
            src={lang === 'vi' ? '/assets/ui/hopstop-logo.png' : '/assets/ui/hopstop-logo-en.png'}
            alt={tr(lang, 'Hopstop: Bunny Jam', 'Hopstop: Bến Thỏ')}
            className="w-[min(260px,74vw)] max-h-[22dvh] select-none object-contain"
            draggable={false}
          />
          <div className="-mt-1 inline-flex items-center gap-1.5 rounded-full border-2 border-[#5C3B28] bg-[#FFFDF8]/95 px-3 py-0.5 text-[11px] font-black text-[#5C3B28] shadow-[0_3px_0_rgba(92,59,40,0.22)]">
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
            <div className="game-medallion relative flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF3C4] sm:h-14 sm:w-14">
              <GiftBoxIcon className="h-8 w-8 sm:h-9 sm:w-9" />
              {dailyReady && (
                <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#5C3B28] bg-[#FF6B8B] text-[10px] font-black text-white">
                  !
                </span>
              )}
            </div>
            <span className="mt-1 rounded-full bg-[#FFFDF8] px-2 py-0.5 text-[10px] font-black text-[#5C3B28] border border-[#5C3B28]/45 shadow-sm whitespace-nowrap">
              {tr(lang, 'Daily Gift', 'Quà 7 ngày')}
            </span>
          </button>

          <button
            onClick={onCycleWeatherPreview}
            className="pointer-events-auto flex flex-col items-center active:scale-95 transition-transform"
          >
            <div className="game-medallion flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EBF7FF] sm:h-14 sm:w-14">
              <WeatherArtIcon season={activeSeason.id} className="h-8 w-8 sm:h-9 sm:w-9" />
            </div>
            <span className="mt-1 rounded-full bg-[#FFFDF8] px-2 py-0.5 text-[10px] font-black text-[#5C3B28] border border-[#5C3B28]/45 shadow-sm whitespace-nowrap">
              {seasonShort}
            </span>
          </button>
        </div>

        <div className="pointer-events-auto w-full space-y-2 pb-1">
          <div className="flex items-center justify-between gap-1.5 px-0.5">
            <button
              onClick={() => onOpenTab('map')}
              className="game-meter flex h-9 flex-1 min-w-0 items-center gap-2 px-2.5 active:scale-95 transition-transform"
            >
              <TreasureChestIcon className="h-5 w-5 shrink-0 sm:h-6 sm:w-6" />
              <div className="flex-1 h-2 overflow-hidden rounded-full bg-[#F2E3CE] border border-[#C9AF8E]">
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

            <div className="game-meter flex h-9 shrink-0 items-center gap-1 px-2.5">
              <GoldStarIcon className="h-4 w-4 sm:h-5 sm:w-5" />
              <span className="text-xs font-black text-[#C26E11]">{totalStars}</span>
            </div>

            {meta.winStreak > 0 && (
              <div className="game-meter flex h-9 shrink-0 items-center gap-1 px-2.5">
                <StreakBadgeIcon crowned={streakInfo.tier >= 3} className="h-4 w-4 sm:h-5 sm:w-5" />
                <span className="text-xs font-black text-[#D95B7A]">x{meta.winStreak}</span>
              </div>
            )}
          </div>

          <button
            onClick={onPlayNow}
            className="game-cta-green flex h-[56px] w-full items-center justify-center gap-2.5 text-[19px] font-black tracking-wide sm:h-[60px] sm:text-[21px]"
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6 fill-white sm:h-7 sm:w-7" aria-hidden="true">
              <path d="M6 4.5v15l13-7.5-13-7.5Z" stroke="#268F4A" strokeWidth="1.8" strokeLinejoin="round" />
            </svg>
            <span>{tr(lang, `PLAY · LEVEL ${playLv}`, `CHƠI · MÀN ${playLv}`)}</span>
          </button>
        </div>
      </div>

      {/* 3. BOTTOM 4-TAB NAVIGATION */}
      <nav
        aria-label={tr(lang, 'Game Navigation', 'Thanh điều hướng game')}
        className="pointer-events-auto relative z-10 border-t-[3px] border-[#5C3B28] bg-[#FFFDF8] px-2 pt-1.5 safe-bottom shadow-[0_-4px_16px_rgba(92,59,40,0.14)] sm:mx-auto sm:mb-2 sm:w-full sm:max-w-md sm:rounded-3xl sm:border-[3px]"
      >
        <div className="grid grid-cols-4 gap-1.5">
          <button className="-mt-2 flex flex-col items-center justify-center rounded-2xl border-[2.5px] border-[#5C3B28] bg-[#FFE680] py-1.5 shadow-[0_3.5px_0_#D9A01C]">
            <CottageHomeIcon className="h-6 w-6 sm:h-7 sm:w-7" />
            <span className="mt-0.5 text-[10.5px] font-black leading-none text-[#5C3B28] whitespace-nowrap sm:text-[11px]">
              {tr(lang, 'Home', 'Trang chủ')}
            </span>
          </button>

          <button
            onClick={() => onOpenTab('map')}
            className="relative flex flex-col items-center justify-center rounded-2xl bg-[#FFF4E2] py-1.5 border-2 border-[#E6D0B3] active:scale-95 transition-transform"
          >
            <SagaMapIcon className="h-6 w-6 sm:h-7 sm:w-7" />
            <span className="mt-0.5 text-[10.5px] font-black leading-none text-[#6E4934] whitespace-nowrap sm:text-[11px]">
              {tr(lang, 'Map', 'Bản đồ')}
            </span>
            {hasUnclaimedChest && (
              <span className="absolute right-2 top-1 h-2.5 w-2.5 rounded-full border-2 border-[#5C3B28] bg-[#FF6B8B]" />
            )}
          </button>

          <button
            onClick={() => onOpenTab('sanctuary')}
            className="flex flex-col items-center justify-center rounded-2xl bg-[#EEFBF2] py-1.5 border-2 border-[#C6EBD2] active:scale-95 transition-transform"
          >
            <GardenPatchIcon className="h-6 w-6 sm:h-7 sm:w-7" />
            <span className="mt-0.5 text-[10.5px] font-black leading-none text-[#3B6E4C] whitespace-nowrap sm:text-[11px]">
              {tr(lang, 'Garden', 'Khu vườn')}
            </span>
          </button>

          <button
            onClick={() => onOpenTab('showroom')}
            className="flex flex-col items-center justify-center rounded-2xl bg-[#FFF0F4] py-1.5 border-2 border-[#F5C6D4] active:scale-95 transition-transform"
          >
            <WoodCartIcon className="h-6 w-6 sm:h-7 sm:w-7" />
            <span className="mt-0.5 text-[10.5px] font-black leading-none text-[#8A4458] whitespace-nowrap sm:text-[11px]">
              {tr(lang, '3D Garage', 'Xưởng 3D')}
            </span>
          </button>
        </div>
      </nav>

      {/* 4. SETTINGS POPUP (Includes Language, Privacy Policy & GDPR Ad Options) */}
      {settingsOpen && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#4A3224]/45 p-3.5 safe-top safe-bottom"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="game-parchment-panel animate-sheet-up max-h-[86dvh] w-full max-w-xs overflow-y-auto no-scrollbar rounded-[26px] p-4 pt-3"
            onClick={e => e.stopPropagation()}
          >
            <div className="game-wood-ribbon mx-auto mb-3.5 w-fit rounded-2xl px-6 py-1.5 text-center text-[15px] font-black">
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
                type="button"
                onClick={onToggleHaptics}
                aria-pressed={meta.hapticsEnabled}
                className="game-tile-btn flex h-[48px] w-full items-center justify-between rounded-2xl px-4 py-2"
              >
                <div className="flex items-center gap-3">
                  <HapticsWoodIcon muted={!meta.hapticsEnabled} className="h-6 w-6 shrink-0" />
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

              {/* 3-Tier Graphics Quality Selector: Smooth / High / Ultra (zero star icons, cozy storybook palette!) */}
              <div className="rounded-2xl border-[2.5px] border-[#5C3B28] bg-[#FFFFFF] px-3 py-2.5 shadow-[0_3.5px_0_#DFC7A9]">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <GraphicsDisplayIcon className="h-5 w-5 shrink-0" />
                    <span className="text-sm font-black text-[#4A2812]">
                      {tr(lang, 'Graphics & Lighting', 'Đồ họa & Ánh sáng')}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'smooth', label: tr(lang, 'Smooth', 'Mượt'), activeCls: 'bg-[#4AAEE8] text-white border-[#2274A5]' },
                      { id: 'high', label: tr(lang, 'High', 'Đẹp'), activeCls: 'bg-[#FF8BA7] text-white border-[#C84B6D]' },
                      { id: 'rtx', label: tr(lang, 'Ultra', 'Siêu nét'), activeCls: 'bg-[#F59F00] text-white border-[#B86800]' }
                    ] as const
                  ).map(opt => {
                    const active = graphicsQuality === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSelectGraphics(opt.id)}
                        className={`flex h-9 items-center justify-center rounded-xl border-2 text-xs font-black transition-transform active:scale-95 ${
                          active
                            ? opt.activeCls
                            : 'border-[#DFC6A8] bg-[#FFF8EB] text-[#6E4932]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[10.5px] font-bold leading-snug text-[#7B5740]">
                  {graphicsQuality === 'rtx'
                    ? tr(
                        lang,
                        'Maximum sharpness, realistic sunlit reflections, soft shadows & rich depth.',
                        'Độ phân giải siêu nét, ánh sáng chân thực, phản chiếu & đổ bóng mịn tối đa.'
                      )
                    : graphicsQuality === 'high'
                      ? tr(
                          lang,
                          'Balanced sunlit graphics with crisp shadows at steady 60 FPS.',
                          'Cân bằng bóng nắng ấm & độ nét cao, giữ 60 FPS ổn định trên điện thoại.'
                        )
                      : tr(
                          lang,
                          'Lightweight battery-saver mode for older phones.',
                          'Chế độ nhẹ tối đa, tiết kiệm pin cho máy cấu hình thấp.'
                        )}
                </p>
              </div>

              <button
                type="button"
                onClick={onToggleHighContrast}
                aria-pressed={highContrastMode}
                className="game-tile-btn flex h-[48px] w-full items-center justify-between rounded-2xl px-4 py-2"
              >
                <div className="flex items-center gap-3">
                  <FocusContrastIcon className="h-6 w-6 shrink-0" />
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
                type="button"
                onClick={onToggleFpsHud}
                aria-pressed={showFpsHud}
                className="game-tile-btn flex h-[48px] w-full items-center justify-between rounded-2xl px-4 py-2"
              >
                <div className="flex items-center gap-3">
                  <FpsGaugeIcon className="h-6 w-6 shrink-0" />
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

              {billingConfigured && (
                <div className="rounded-2xl border-2 border-[#E6C374] bg-[#FFF8DF] p-3 text-center">
                  <p className="text-sm font-black text-[#5E3818]">{tr(lang, 'Ad-free forever', 'Bỏ quảng cáo trọn đời')}</p>
                  <p className="mt-1 text-[11px] font-bold text-[#7A5434]">{tr(lang, 'Claim optional rewards directly, without watching ads.', 'Nhận trực tiếp các phần thưởng tùy chọn, không cần xem quảng cáo.')}</p>
                  {noAdsOwned ? (
                    <p className="mt-2 text-xs font-black text-[#1F8A4C]">{tr(lang, 'Purchased', 'Đã sở hữu')}</p>
                  ) : billingEligible && noAdsPrice ? (
                    <button disabled={billingBusy} onClick={onBuyNoAds} className="game-cta-gold mt-2 flex h-11 w-full items-center justify-center text-xs font-black disabled:opacity-50">
                      {tr(lang, `Buy once · ${noAdsPrice}`, `Mua một lần · ${noAdsPrice}`)}
                    </button>
                  ) : null}
                  <button disabled={billingBusy} onClick={onRestoreNoAds} className="mt-2 text-[11px] font-black text-[#266999] underline disabled:opacity-50">
                    {billingBusy ? tr(lang, 'Checking...', 'Đang kiểm tra...') : tr(lang, 'Restore purchase', 'Khôi phục giao dịch')}
                  </button>
                </div>
              )}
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
