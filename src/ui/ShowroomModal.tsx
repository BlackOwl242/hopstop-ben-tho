import React, { useState } from 'react';
import { X } from 'lucide-react';
import { ALL_FORMATIONS, getFormationViName } from '../core/formations';
import { BunnyColor, CartClass, PlayerMetaProgress } from '../core/types';
import {
  AppLanguage,
  BUNNY_COLOR_EN_NAMES,
  CART_CLASS_EN,
  FORMATION_EN_NAMES,
  RABBIT_SPECIES_EN,
  getWorldTitle,
  tr
} from '../i18n/locale';
import {
  ALL_BUNNY_COLORS,
  ALL_RABBIT_SPECIES_IDS,
  BUNNY_BREEDS,
  RABBIT_SPECIES_CATALOG,
  RabbitSpeciesId,
  WORLD_THEMES,
  resolveWorldThemeForLevel
} from '../themes/WorldThemeRegistry';
import { Turntable3DPreview } from './Turntable3DPreview';

interface ShowroomModalProps {
  lang: AppLanguage;
  meta: PlayerMetaProgress;
  onClose: () => void;
  onJumpToLevel: (level: number) => void;
  onUpgradeCartStar: (cartClass: CartClass, cost: number) => void;
}

const CART_CLASSES_ORDER: Array<{
  cls: CartClass;
  seatsLabel: string;
  roleDesc: string;
  baseCost: number;
  previewImg: string;
  sampleColor: BunnyColor;
}> = [
  {
    cls: 'scooter',
    seatsLabel: '2 Chỗ',
    roleDesc: 'Xe mini hai chỗ mui trần, lách khe hẹp cứu bến phút chót',
    baseCost: 60,
    previewImg: '/assets/sprites/cart_4_iso.png',
    sampleColor: 'green'
  },
  {
    cls: 'stroller',
    seatsLabel: '4 Chỗ',
    roleDesc: 'Xe mini bo tròn màu kem pastel, dễ len lỏi nhất sân bến',
    baseCost: 80,
    previewImg: '/assets/sprites/cart_4_iso.png',
    sampleColor: 'red'
  },
  {
    cls: 'trolley',
    seatsLabel: '6 Chỗ',
    roleDesc: 'Xe van cửa sổ trời rộng rãi đón gọn một tốp thỏ cùng màu',
    baseCost: 100,
    previewImg: '/assets/sprites/cart_6_iso.png',
    sampleColor: 'blue'
  },
  {
    cls: 'wagon',
    seatsLabel: '10 Chỗ',
    roleDesc: 'Xe buýt đường dài chở khỏe cho các ván đông thỏ',
    baseCost: 140,
    previewImg: '/assets/sprites/cart_10_iso.png',
    sampleColor: 'orange'
  },
  {
    cls: 'double_decker',
    seatsLabel: '12 Chỗ Boss',
    roleDesc: 'Xe buýt hai tầng mui trần chuyên xuất hiện ở các màn Boss',
    baseCost: 180,
    previewImg: '/assets/sprites/cart_10_iso.png',
    sampleColor: 'purple'
  },
  {
    cls: 'twin_color',
    seatsLabel: '3+3 Hai Màu',
    roleDesc: 'Xe hai khoang đón liền hai màu thỏ theo bất kỳ thứ tự nào',
    baseCost: 150,
    previewImg: '/assets/sprites/cart_6_iso.png',
    sampleColor: 'yellow'
  },
  {
    cls: 'rainbow',
    seatsLabel: '4 Chỗ VIP',
    roleDesc: 'Xe kẹo cầu vồng đón được bất kỳ bạn thỏ nào ngay cổng',
    baseCost: 160,
    previewImg: '/assets/sprites/cart_4_iso.png',
    sampleColor: 'red'
  }
];

export const ShowroomModal: React.FC<ShowroomModalProps> = ({
  lang,
  meta,
  onClose,
  onJumpToLevel,
  onUpgradeCartStar
}) => {
  const [activeTab, setActiveTab] = useState<'bunnies' | 'garage' | 'worlds'>('bunnies');
  const [inspectSpecies, setInspectSpecies] = useState<RabbitSpeciesId>('lionhead');
  const [inspectBunny, setInspectBunny] = useState<BunnyColor>('yellow');
  const [inspectCart, setInspectCart] = useState<CartClass>('wagon');
  const activeWorld = resolveWorldThemeForLevel(meta.currentLevel);
  const currentSpeciesSpec = RABBIT_SPECIES_CATALOG[inspectSpecies];
  const currentSpeciesEn = RABBIT_SPECIES_EN[inspectSpecies];

  const selectedCartSpec =
    CART_CLASSES_ORDER.find(c => c.cls === inspectCart) ?? CART_CLASSES_ORDER[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#4A3224]/45 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="game-parchment-panel animate-sheet-up flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-[28px] overflow-hidden text-[#5C3B28] sm:rounded-[28px]"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b-[3px] border-[#5C3B28] bg-[#FF94AE] px-4 py-3 text-white">
          <div className="flex items-center gap-2.5">
            <img
              src={`/assets/sprites/bunny_${inspectBunny}.png`}
              alt="Hopstop bunny"
              className="h-11 w-11 object-contain drop-shadow-sm"
            />
            <div>
              <h2 className="text-lg font-black leading-tight game-text-outline">
                {tr(lang, '3D Garage & 9 Bunny Breeds', 'Xưởng Xe & 9 Loài Thỏ 3D')}
              </h2>
              <p className="text-[11px] font-extrabold text-[#FFF7FA]">
                {tr(
                  lang,
                  `Coins: ${meta.coins} • Level ${meta.currentLevel}`,
                  `Xu: ${meta.coins} • Màn ${meta.currentLevel}`
                )}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="game-medallion flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFFDF8] text-[#5C3B28]"
            aria-label={tr(lang, 'Close 3D Garage', 'Đóng phòng trưng bày')}
          >
            <X className="h-5 w-5" strokeWidth={3} />
          </button>
        </div>

        <div className="flex flex-1 flex-col overflow-hidden p-4 pb-5 safe-bottom">
          <div className="mb-3 grid grid-cols-3 gap-1.5 rounded-2xl border-2 border-[#D4B48C] bg-[#EFE0C6] p-1 text-xs font-black">
            <button
              onClick={() => setActiveTab('bunnies')}
              className={`min-h-[40px] rounded-xl py-2 transition ${
                activeTab === 'bunnies'
                  ? 'bg-gradient-to-b from-[#FFE680] to-[#F5B025] text-[#4A2812] shadow-sm border border-[#8A4D06]'
                  : 'text-[#6E462A]'
              }`}
            >
              {tr(lang, '9 Bunnies', '9 Loài Thỏ')}
            </button>
            <button
              onClick={() => setActiveTab('garage')}
              className={`min-h-[40px] rounded-xl py-2 transition ${
                activeTab === 'garage'
                  ? 'bg-gradient-to-b from-[#FFE680] to-[#F5B025] text-[#4A2812] shadow-sm border border-[#8A4D06]'
                  : 'text-[#6E462A]'
              }`}
            >
              {tr(lang, '3D Cars', 'Xưởng Xe 3D')}
            </button>
            <button
              onClick={() => setActiveTab('worlds')}
              className={`min-h-[40px] rounded-xl py-2 transition ${
                activeTab === 'worlds'
                  ? 'bg-gradient-to-b from-[#FFE680] to-[#F5B025] text-[#4A2812] shadow-sm border border-[#8A4D06]'
                  : 'text-[#6E462A]'
              }`}
            >
              {tr(lang, '7 Worlds', '7 Thế Giới')}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto pr-1 space-y-2.5">
            {activeTab === 'bunnies' && (
              <>
                <Turntable3DPreview
                  lang={lang}
                  mode="bunny"
                  bunnyColor={inspectBunny}
                  rabbitSpecies={inspectSpecies}
                  worldTierIndex={activeWorld.tierIndex}
                />

                <div className="rounded-2xl border-2 border-[#EADBC8] bg-[#FFFDF8] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-black text-[#4A3525]">
                        {currentSpeciesSpec.badgeEmoji}{' '}
                        {lang === 'vi' ? currentSpeciesSpec.viName : currentSpeciesSpec.enName}{' '}
                        {lang === 'vi' && (
                          <span className="font-semibold text-[#8C6D53]">
                            ({currentSpeciesSpec.enName})
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#7D5E46]">
                        {lang === 'vi'
                          ? currentSpeciesSpec.viDesc
                          : currentSpeciesEn?.desc ?? currentSpeciesSpec.enName}
                      </p>
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-1.5 border-t border-[#F0E3D2] pt-2">
                    <span className="text-[11px] font-extrabold text-[#6E523D]">
                      {tr(lang, '🎨 Coat color (54 combos):', '🎨 Đổi màu lông (54 tổ hợp):')}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {ALL_BUNNY_COLORS.map(col => {
                        const b = BUNNY_BREEDS[col];
                        const active = col === inspectBunny;
                        return (
                          <button
                            key={col}
                            onClick={() => setInspectBunny(col)}
                            title={lang === 'vi' ? b.viName : BUNNY_COLOR_EN_NAMES[col]}
                            className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs transition ${
                              active
                                ? 'scale-110 border-[#4A3525] shadow-md'
                                : 'border-white opacity-85 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: b.hex }}
                          >
                            {b.symbol}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {ALL_RABBIT_SPECIES_IDS.map(sid => {
                    const sp = RABBIT_SPECIES_CATALOG[sid];
                    const spEn = RABBIT_SPECIES_EN[sid];
                    const sigBreed = BUNNY_BREEDS[sp.signatureColor];
                    const selected = sid === inspectSpecies;
                    return (
                      <button
                        key={sid}
                        onClick={() => {
                          setInspectSpecies(sid);
                          setInspectBunny(sp.signatureColor);
                        }}
                        className={`rounded-2xl border-2 p-2.5 flex items-start gap-2 text-left transition ${
                          selected
                            ? 'border-[#4A3525] bg-[#FFF4DC] shadow-sm'
                            : 'border-[#EADBC8] bg-white hover:bg-[#FFFDF9]'
                        }`}
                      >
                        <div
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg shadow-inner"
                          style={{ backgroundColor: `${sigBreed.hex}24` }}
                        >
                          {sp.badgeEmoji}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-black leading-tight text-[#4A3525]">
                            {lang === 'vi' ? sp.viName : sp.enName}
                          </div>
                          {lang === 'vi' && (
                            <div className="truncate text-[10px] font-bold text-[#8C6D53]">
                              {sp.enName}
                            </div>
                          )}
                          <div
                            className="mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold text-white"
                            style={{ backgroundColor: sigBreed.hex }}
                          >
                            <span>{lang === 'vi' ? sp.featureTag : spEn?.featureTag ?? sp.enName}</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {activeTab === 'garage' && (
              <>
                <Turntable3DPreview
                  lang={lang}
                  mode="cart"
                  bunnyColor={selectedCartSpec.sampleColor}
                  cartClass={inspectCart}
                  starLevel={meta.cartStars[inspectCart] ?? 1}
                  worldTierIndex={activeWorld.tierIndex}
                />

                {CART_CLASSES_ORDER.map(item => {
                  const stars = meta.cartStars[item.cls] ?? 1;
                  const nextCost = item.baseCost * stars;
                  const canAfford = meta.coins >= nextCost && stars < 3;
                  const selected = item.cls === inspectCart;
                  const enSpec = CART_CLASS_EN[item.cls];
                  const seatsText = lang === 'vi' ? item.seatsLabel : enSpec?.seatsLabel ?? item.seatsLabel;
                  const nameText =
                    lang === 'vi' ? activeWorld.cartTierNames[item.cls] : enSpec?.name ?? item.cls;
                  const roleText = lang === 'vi' ? item.roleDesc : enSpec?.roleDesc ?? item.roleDesc;
                  return (
                    <div
                      key={item.cls}
                      onClick={() => setInspectCart(item.cls)}
                      className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-2xl border-2 p-2.5 transition ${
                        selected
                          ? 'border-[#4A3525] bg-[#FFF4DC]'
                          : 'border-[#EADBC8] bg-white'
                      }`}
                    >
                      <img
                        src={item.previewImg}
                        alt={seatsText}
                        className="h-12 w-14 shrink-0 object-contain"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-lg bg-[#F5E6D3] px-2 py-0.5 text-xs font-black">
                            {seatsText}
                          </span>
                          <span className="truncate text-sm font-black">{nameText}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#7D5E46]">{roleText}</p>
                        <div className="mt-0.5 text-xs font-black text-[#F59E0B]">
                          {'★'.repeat(stars)}
                          <span className="text-[#D6C7B6]">{'★'.repeat(3 - stars)}</span>
                        </div>
                      </div>

                      {stars < 3 ? (
                        <button
                          disabled={!canAfford}
                          onClick={e => {
                            e.stopPropagation();
                            onUpgradeCartStar(item.cls, nextCost);
                          }}
                          className="cozy-btn shrink-0 rounded-xl bg-[#7AE582] px-3 py-2 text-xs font-black text-[#234E26]"
                        >
                          {tr(lang, `Upgrade ★${stars + 1}`, `Nâng ★${stars + 1}`)}
                          <div className="text-[11px]">🥕 {nextCost}</div>
                        </button>
                      ) : (
                        <span className="shrink-0 rounded-xl bg-[#FFF3B0] px-2.5 py-1.5 text-xs font-black text-[#9C6B00]">
                          MAX ★3
                        </span>
                      )}
                    </div>
                  );
                })}
              </>
            )}

            {activeTab === 'worlds' && (
              <>
                <div className="rounded-2xl bg-[#FFF4E0] p-3 border border-[#E6CEAC]">
                  <div className="text-xs font-extrabold uppercase tracking-wide text-[#9C6B30]">
                    {tr(
                      lang,
                      'Quick Try: 8 Multi-Angle Formations (0°–360°)',
                      'Thử Nhanh 8 Đội Hình Đa Góc Độ (0°–360°)'
                    )}
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {ALL_FORMATIONS.map((fmt, idx) => {
                      const sampleLv = idx + 1;
                      return (
                        <button
                          key={fmt}
                          onClick={() => {
                            onJumpToLevel(sampleLv);
                            onClose();
                          }}
                          className="cozy-btn rounded-xl bg-white px-2.5 py-2 text-left text-xs font-bold hover:bg-[#FFF9EE]"
                        >
                          <span className="text-[#D97706]">#{idx + 1}</span>{' '}
                          {lang === 'vi' ? getFormationViName(fmt) : FORMATION_EN_NAMES[fmt]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="text-xs font-extrabold text-[#7D5E46] pt-1">
                  {tr(
                    lang,
                    '7 themed worlds with 5,000+ endless solvable levels',
                    '7 vùng bến xe và chế độ chơi không giới hạn (từ Màn 1 trở đi)'
                  )}
                </div>
                {WORLD_THEMES.map(w => {
                  const isCurrent = w.tierIndex === activeWorld.tierIndex;
                  return (
                    <div
                      key={w.id}
                      className={`flex items-center justify-between gap-2 rounded-2xl border-2 p-3 ${
                        isCurrent
                          ? 'border-[#4A3525] bg-[#FFF3D6]'
                          : 'border-[#EADBC8] bg-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="inline-block h-3.5 w-3.5 rounded-full border border-[#4A3525]"
                            style={{ backgroundColor: w.biomeGroundHex }}
                          />
                          <span className="truncate text-sm font-black">
                            {lang === 'vi'
                              ? w.viTitle
                              : `Tier ${w.tierIndex + 1}: ${getWorldTitle(lang, w.minLevel, w.viTitle)}`}
                          </span>
                        </div>
                        <p className="text-xs text-[#9B7E66] truncate mt-0.5">
                          {lang === 'vi'
                            ? `${w.maxLevelLabel} • ${w.viSubtitle}`
                            : `Starts at Level ${w.minLevel}`}
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          onJumpToLevel(w.minLevel);
                          onClose();
                        }}
                        className="cozy-btn shrink-0 rounded-xl bg-[#FFD166] px-3 py-2 text-xs font-black text-[#4A3525]"
                      >
                        {tr(lang, `Lv ${w.minLevel}`, `Màn ${w.minLevel}`)}
                      </button>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
