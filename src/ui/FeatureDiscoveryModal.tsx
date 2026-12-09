import React, { useEffect, useState } from 'react';
import { DiscoveryIconKind, FeatureDiscoveryItem } from '../core/featureDiscovery';
import { AppLanguage, tr } from '../i18n/locale';
import {
  BalloonVipIcon,
  BarrierGateIcon,
  BonusClockIcon,
  GarageArchIcon,
  GiftBoxIcon,
  GoldenKeyIcon,
  GuideBookIcon,
  HintLanternIcon,
  IceCubeIcon,
  PalettePaintIcon,
  ParkingBayIcon,
  RainbowArcIcon,
  RotatorDiscIcon,
  RouteArrowIcon,
  RoyalCrownIcon,
  SirenBeaconIcon,
  TapHandIcon,
  VehicleThumbIcon
} from './GameIcons';
import { Turntable3DPreview } from './Turntable3DPreview';

interface FeatureDiscoveryModalProps {
  items: FeatureDiscoveryItem[];
  levelNumber: number;
  worldTierIndex: number;
  lang: AppLanguage;
  onDismissAll: (acknowledgedIds: string[]) => void;
}

const DiscoveryVectorIcon: React.FC<{ kind: DiscoveryIconKind; className?: string }> = ({
  kind,
  className = 'h-5 w-5'
}) => {
  switch (kind) {
    case 'guide_bus':
      return <GuideBookIcon className={className} />;
    case 'tap_hand':
      return <TapHandIcon className={className} />;
    case 'bunny_hop':
      return (
        <img
          src="/assets/sprites/bunny_yellow.png"
          alt=""
          className={`${className} object-contain`}
        />
      );
    case 'parking_bay':
      return <ParkingBayIcon className={className} />;
    case 'route_arrow':
      return <RouteArrowIcon className={className} />;
    case 'hint_bulb':
      return <HintLanternIcon className={className} />;
    case 'vip_balloon':
      return <BalloonVipIcon className={className} />;
    case 'giant_crown':
      return <RoyalCrownIcon className={className} />;
    case 'twin_palette':
      return <PalettePaintIcon className={className} />;
    case 'articulated_bus':
      return <VehicleThumbIcon cartClass="articulated_bus" className={className} />;
    case 'mega_coach':
      return <VehicleThumbIcon cartClass="mega_coach" className={className} />;
    case 'mega_train':
      return <VehicleThumbIcon cartClass="mega_train" className={className} />;
    case 'rainbow_arc':
      return <RainbowArcIcon className={className} />;
    case 'mystery_gift':
      return <GiftBoxIcon className={className} />;
    case 'rotator_disc':
      return <RotatorDiscIcon className={className} />;
    case 'emergency_siren':
      return <SirenBeaconIcon className={className} />;
    case 'ice_cube':
      return <IceCubeIcon className={className} />;
    case 'garage_arch':
      return <GarageArchIcon className={className} />;
    case 'barrier_gate':
      return <BarrierGateIcon className={className} />;
    case 'golden_key':
      return <GoldenKeyIcon className={className} />;
    case 'bonus_clock':
      return <BonusClockIcon className={className} />;
  }
};

export const FeatureDiscoveryModal: React.FC<FeatureDiscoveryModalProps> = ({
  items,
  levelNumber,
  worldTierIndex,
  lang,
  onDismissAll
}) => {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [items]);

  if (items.length === 0) return null;
  const current = items[Math.min(idx, items.length - 1)];
  const isLast = idx >= items.length - 1;

  const handlePrimary = () => {
    if (!isLast) {
      setIdx(v => v + 1);
      return;
    }
    onDismissAll(items.map(it => it.id));
  };

  const handleSkipAll = () => {
    onDismissAll(items.map(it => it.id));
  };

  const tagLabel = lang === 'vi' ? current.viTag : current.enTag;
  const titleLabel = lang === 'vi' ? current.viTitle : current.enTitle;
  const summaryLabel = lang === 'vi' ? current.viSummary : current.enSummary;
  const tipLabel = lang === 'vi' ? current.viTip : current.enTip;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#4A3224]/45 p-3.5 safe-top safe-bottom"
      role="dialog"
      aria-modal="true"
      aria-label={titleLabel}
    >
      <div className="game-parchment-panel animate-sheet-up max-h-[90dvh] w-full max-w-[356px] overflow-y-auto no-scrollbar rounded-[28px] p-4 pt-3.5 text-center">
        {/* Top Tag Pill + Multi-card Step Counter (100% custom storybook vector icons!) */}
        <div className="flex items-center justify-between gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#5C3B28] px-3 py-1 text-[11px] font-black shadow-sm"
            style={{ backgroundColor: current.badgeBg, color: current.badgeText }}
          >
            <DiscoveryVectorIcon kind={current.iconKind} className="h-4 w-4 shrink-0" />
            <span>{tagLabel}</span>
          </span>
          <span className="rounded-full border-2 border-[#EADBC8] bg-[#FFFDF8] px-2.5 py-0.5 text-[11px] font-black text-[#8B6852]">
            {items.length > 1
              ? `${idx + 1}/${items.length}`
              : tr(lang, `Lv ${levelNumber}`, `Màn ${levelNumber}`)}
          </span>
        </div>

        {/* Visual Showcase: Live 3D Turntable for Special Vehicles, Illustrated Steps for Gameplay, Vector Medallion for Effects */}
        <div className="mt-3">
          {current.previewCartClass ? (
            <Turntable3DPreview
              mode="cart"
              cartClass={current.previewCartClass}
              bunnyColor={
                current.previewCartClass === 'giant_carrier'
                  ? 'red'
                  : current.previewCartClass === 'mega_train'
                    ? 'red'
                    : current.previewCartClass === 'articulated_bus'
                      ? 'blue'
                      : current.previewCartClass === 'mega_coach'
                        ? 'purple'
                        : 'orange'
              }
              starLevel={1}
              worldTierIndex={worldTierIndex}
              lang={lang}
              hideStageBadge
            />
          ) : current.steps && current.steps.length > 0 ? (
            <div
              className="rounded-2xl border-2 p-3"
              style={{
                backgroundColor: current.accentBg,
                borderColor: current.accentBorder
              }}
            >
              <div className="mb-2.5 flex items-center justify-center gap-3">
                <img
                  src="/assets/sprites/bunny_yellow.png"
                  alt=""
                  className="h-12 w-12 object-contain drop-shadow-sm"
                />
                <img
                  src="/assets/sprites/bunny_red.png"
                  alt=""
                  className="h-14 w-14 -mt-1 object-contain drop-shadow-sm"
                />
                <img
                  src="/assets/sprites/bunny_blue.png"
                  alt=""
                  className="h-12 w-12 object-contain drop-shadow-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {current.steps.map((step, sIdx) => (
                  <div
                    key={sIdx}
                    className="flex flex-col items-center rounded-xl border-2 border-[#EADBC8] bg-[#FFFDF9] px-1.5 py-2"
                  >
                    <DiscoveryVectorIcon kind={step.iconKind} className="h-7 w-7" />
                    <span className="mt-1 text-[10.5px] font-black leading-tight text-[#5C3B28] [text-wrap:balance]">
                      {lang === 'vi' ? step.viLabel : step.enLabel}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div
              className="flex flex-col items-center justify-center rounded-2xl border-2 py-5"
              style={{
                backgroundColor: current.accentBg,
                borderColor: current.accentBorder
              }}
            >
              <div className="flex h-20 w-20 items-center justify-center rounded-full border-[3px] border-[#5C3B28] bg-[#FFFDF9] shadow-[0_4px_0_#DFC5A4]">
                <DiscoveryVectorIcon kind={current.iconKind} className="h-12 w-12" />
              </div>
            </div>
          )}
        </div>

        {/* Title & Balanced Description */}
        <h2 className="mt-3 text-[18px] font-black leading-snug text-[#4E311E] [text-wrap:balance]">
          {titleLabel}
        </h2>
        <p className="mt-1.5 text-[13px] font-bold leading-relaxed text-[#6E4D38] [text-wrap:balance]">
          {summaryLabel}
        </p>

        {/* Actionable Pro Tip Box */}
        <div className="mt-3 rounded-2xl border-2 border-[#EED9B7] bg-[#FFF9ED] px-3 py-2 text-left text-[12px] font-extrabold leading-snug text-[#6B4423] [text-wrap:balance]">
          <span className="mr-1 font-black text-[#C97110]">
            {tr(lang, 'Tip:', 'Mẹo hay:')}
          </span>
          {tipLabel}
        </div>

        {/* Progress Dots when >1 item */}
        {items.length > 1 && (
          <div className="mt-3 flex items-center justify-center gap-1.5">
            {items.map((it, dotIdx) => (
              <span
                key={it.id}
                className={`h-2 rounded-full transition-all ${
                  dotIdx === idx ? 'w-6 bg-[#FF8BA7]' : 'w-2 bg-[#DFCDB8]'
                }`}
              />
            ))}
          </div>
        )}

        {/* Primary Action Button */}
        <div className="mt-3.5 flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrimary}
            className="game-cta-green flex h-[50px] w-full items-center justify-center text-[15px] font-black"
          >
            {isLast
              ? tr(lang, 'Got It! Let’s Play', 'Đã Hiểu! Chơi Ngay')
              : tr(lang, `Next (${idx + 1}/${items.length})`, `Tiếp Theo (${idx + 1}/${items.length})`)}
          </button>

          {items.length > 1 && !isLast && (
            <button
              type="button"
              onClick={handleSkipAll}
              className="py-1 text-[11.5px] font-extrabold text-[#8B6852] underline-offset-2 hover:underline"
            >
              {tr(lang, 'Skip remaining tips', 'Bỏ qua các giới thiệu còn lại')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
