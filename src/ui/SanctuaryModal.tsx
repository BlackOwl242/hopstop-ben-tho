import React, { useState } from 'react';
import { X } from 'lucide-react';
import { CarrotCoinIcon } from './GameIcons';
import { BoosterKind, BunnyColor, PlayerMetaProgress } from '../core/types';
import {
  BunnyEvolutionTier,
  getBunnyEvolutionPerks,
  getBunnyEvolutionTier
} from '../core/upgradeBonuses';
import { AppLanguage, tr } from '../i18n/locale';
import { Turntable3DPreview } from './Turntable3DPreview';

interface SanctuaryZoneDef {
  id: string;
  titleVi: string;
  titleEn: string;
  descVi: string;
  descEn: string;
  mascotColor: BunnyColor;
  baseCost: number;
  bonusCoinsOnUpgrade: number;
}

const SANCTUARY_ZONES: SanctuaryZoneDef[] = [
  {
    id: 'berry_patch',
    titleVi: '1. Vườn Dâu Tây Đỏ',
    titleEn: '1. Strawberry Patch',
    descVi: 'Luống dâu ngọt thơm cho đàn Thỏ Tai Cụp nghỉ ngơi',
    descEn: 'Sweet strawberry beds where Holland Lop bunnies unwind',
    mascotColor: 'red',
    baseCost: 70,
    bonusCoinsOnUpgrade: 25
  },
  {
    id: 'dutch_pond',
    titleVi: '2. Hồ Nước Trong Xanh',
    titleEn: '2. Bluebell Pond',
    descVi: 'Cầu gỗ nhỏ & ghế hóng gió cho Thỏ Dutch Khăn Cổ',
    descEn: 'Wooden footbridge & breezy benches for Dutch bunnies',
    mascotColor: 'blue',
    baseCost: 90,
    bonusCoinsOnUpgrade: 30
  },
  {
    id: 'daisy_hill',
    titleVi: '3. Đồi Hoa Cúc Nắng Ấm',
    titleEn: '3. Sunny Daisy Hill',
    descVi: 'Thảm hoa cúc trắng rực rỡ của Thỏ Bờm Sư Tử',
    descEn: 'Bright white daisy meadow loved by Lionhead bunnies',
    mascotColor: 'yellow',
    baseCost: 110,
    bonusCoinsOnUpgrade: 35
  },
  {
    id: 'clover_tea',
    titleVi: '4. Hiên Trà Mầm Non',
    titleEn: '4. Clover Tea Porch',
    descVi: 'Quán trà lá xanh mát lành của Thỏ Mầm Lá',
    descEn: 'Fresh herbal tea porch tended by Sprout bunnies',
    mascotColor: 'green',
    baseCost: 130,
    bonusCoinsOnUpgrade: 40
  },
  {
    id: 'angora_bakery',
    titleVi: '5. Tiệm Bánh Bông Tím',
    titleEn: '5. Lavender Bakery',
    descVi: 'Lò nướng bánh kem ấm áp của Thỏ Bông Angora',
    descEn: 'Warm pastry oven run by fluffy Angora bunnies',
    mascotColor: 'purple',
    baseCost: 150,
    bonusCoinsOnUpgrade: 45
  },
  {
    id: 'harvest_barn',
    titleVi: '6. Kho Lúa & Đèn Lồng',
    titleEn: '6. Harvest Lantern Barn',
    descVi: 'Trạm bảo dưỡng xe kéo mùa vụ của Thỏ Nón Rơm',
    descEn: 'Cozy seasonal car depot for Harvest bunnies',
    mascotColor: 'orange',
    baseCost: 170,
    bonusCoinsOnUpgrade: 55
  }
];

interface QuestDef {
  id: string;
  titleVi: string;
  titleEn: string;
  target: number;
  getCurrent: (m: PlayerMetaProgress) => number;
  rewardCoins: number;
  rewardBooster?: BoosterKind;
  rewardLabelVi: string;
  rewardLabelEn: string;
}

const QUEST_LIST: QuestDef[] = [
  {
    id: 'q_bunnies_30',
    titleVi: 'Đón đủ 30 bạn thỏ lên xe',
    titleEn: 'Board 30 bunnies onto cars',
    target: 30,
    getCurrent: m => m.totalBunniesRescued,
    rewardCoins: 80,
    rewardBooster: 'arrange',
    rewardLabelVi: '+80 xu và 1 còi xếp hàng',
    rewardLabelEn: '+80 coins & 1 Queue Sort'
  },
  {
    id: 'q_bunnies_120',
    titleVi: 'Đưa 120 bạn thỏ về tới bến',
    titleEn: 'Rescue 120 bunnies safely',
    target: 120,
    getCurrent: m => m.totalBunniesRescued,
    rewardCoins: 150,
    rewardBooster: 'vip',
    rewardLabelVi: '+150 xu và 1 bóng VIP',
    rewardLabelEn: '+150 coins & 1 VIP Balloon'
  },
  {
    id: 'q_level_5',
    titleVi: 'Chơi tới Màn 5',
    titleEn: 'Reach Level 5',
    target: 5,
    getCurrent: m => m.highestLevel,
    rewardCoins: 100,
    rewardBooster: 'jumble',
    rewardLabelVi: '+100 xu và 1 lần tráo màu',
    rewardLabelEn: '+100 coins & 1 Color Shuffle'
  },
  {
    id: 'q_streak_3',
    titleVi: 'Giữ chuỗi thắng 3 màn liền',
    titleEn: 'Reach a 3-Level Win Streak',
    target: 3,
    getCurrent: m => m.winStreak,
    rewardCoins: 120,
    rewardBooster: 'magnet',
    rewardLabelVi: '+120 xu và 1 nam châm',
    rewardLabelEn: '+120 coins & 1 Magnet'
  }
];

interface SanctuaryModalProps {
  lang: AppLanguage;
  meta: PlayerMetaProgress;
  onClose: () => void;
  onUpgradeZone: (zoneId: string, cost: number) => void;
  onClaimQuest: (questId: string, coins: number, booster?: BoosterKind) => void;
}

export const SanctuaryModal: React.FC<SanctuaryModalProps> = ({
  lang,
  meta,
  onClose,
  onUpgradeZone,
  onClaimQuest
}) => {
  const [tab, setTab] = useState<'sanctuary' | 'quests'>('sanctuary');
  const [selectedMascot, setSelectedMascot] = useState<BunnyColor>('red');

  const totalZoneStars = Object.values(meta.sanctuaryZones ?? {}).reduce((a, b) => a + b, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#4A3224]/45 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="game-parchment-panel animate-sheet-up flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-[26px] overflow-hidden text-[#5C3B28] sm:max-w-lg sm:rounded-[28px]"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b-[3px] border-[#5C3B28] bg-[#64D98B] px-3.5 py-2.5 text-white">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[16px] font-black leading-tight game-text-outline sm:text-lg">
              {tr(lang, 'Bunny Sanctuary', 'Sân vườn Bến Thỏ')}
            </h2>
            <p className="truncate text-[11px] font-extrabold text-[#F2FFF6]">
              {tr(
                lang,
                `Coins: ${meta.coins} • ★${totalZoneStars}/18 • ${meta.totalBunniesRescued ?? 0} bunnies`,
                `Xu: ${meta.coins} • ★${totalZoneStars}/18 • ${meta.totalBunniesRescued ?? 0} thỏ`
              )}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label={tr(lang, 'Close Garden', 'Đóng khu vườn')}
            className="game-medallion flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FFFDF8] text-[#5C3B28]"
          >
            <X className="h-5 w-5" strokeWidth={3} />
          </button>
        </div>

        <div className="flex flex-1 flex-col overflow-hidden px-3.5 pt-3 pb-3 safe-bottom">
          <div className="mb-2.5 grid grid-cols-2 gap-1 rounded-2xl border-2 border-[#D4B48C] bg-[#EFE0C6] p-1 text-[11.5px] font-black sm:text-xs">
            <button
              onClick={() => setTab('sanctuary')}
              className={`min-h-[38px] rounded-xl py-1.5 whitespace-nowrap transition ${
                tab === 'sanctuary'
                  ? 'bg-gradient-to-b from-[#FFE680] to-[#F5B025] text-[#4A2812] shadow-sm border border-[#8A4D06]'
                  : 'text-[#6E462A]'
              }`}
            >
              {tr(lang, 'Garden (6 Zones)', 'Khu Vườn (6 Khu)')}
            </button>
            <button
              onClick={() => setTab('quests')}
              className={`min-h-[38px] rounded-xl py-1.5 whitespace-nowrap transition ${
                tab === 'quests'
                  ? 'bg-gradient-to-b from-[#FFE680] to-[#F5B025] text-[#4A2812] shadow-sm border border-[#8A4D06]'
                  : 'text-[#6E462A]'
              }`}
            >
              {tr(lang, 'Reward Quests', 'Nhiệm Vụ Thưởng')}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto no-scrollbar space-y-2.5 pb-1">
            {tab === 'sanctuary' ? (
              <>
                <Turntable3DPreview
                  lang={lang}
                  mode="bunny"
                  bunnyColor={selectedMascot}
                  evolutionTier={getBunnyEvolutionTier(meta.sanctuaryZones, selectedMascot)}
                />
                {SANCTUARY_ZONES.map(z => {
                  const lv = Math.max(0, Math.min(3, meta.sanctuaryZones?.[z.id] ?? 0)) as BunnyEvolutionTier;
                  const nextLv = Math.min(3, lv + 1) as BunnyEvolutionTier;
                  const curPerks = getBunnyEvolutionPerks(lv);
                  const nextPerks = getBunnyEvolutionPerks(nextLv);
                  const cost = z.baseCost + lv * 50;
                  const canAfford = meta.coins >= cost && lv < 3;
                  const zTitle = lang === 'vi' ? z.titleVi : z.titleEn;
                  const zDesc = lang === 'vi' ? z.descVi : z.descEn;
                  const hopPct = Math.round((curPerks.hopSpeedMult - 1) * 100);
                  const nextHopPct = Math.round((nextPerks.hopSpeedMult - 1) * 100);
                  return (
                    <div
                      key={z.id}
                      onClick={() => setSelectedMascot(z.mascotColor)}
                      className={`cursor-pointer rounded-2xl border-2 p-2.5 transition ${
                        selectedMascot === z.mascotColor
                          ? 'border-[#4A3525] bg-[#FFF8E8]'
                          : 'border-[#EADBC8] bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <img
                            src={`/assets/sprites/bunny_${z.mascotColor}.png`}
                            alt={zTitle}
                            className="h-11 w-10 shrink-0 object-contain"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13px] font-black">{zTitle}</div>
                            <div className="mt-0.5 text-[11.5px] font-black text-[#F59E0B]">
                              {'★'.repeat(lv)}
                              <span className="text-[#D6C7B6]">{'★'.repeat(3 - lv)}</span>
                              <span className="ml-1.5 text-[11px] text-[#8C6D53]">
                                {lv === 0
                                  ? tr(lang, 'Locked', 'Chưa mở')
                                  : tr(lang, `Lv ${lv}/3`, `Cấp ${lv}/3`)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {lv < 3 ? (
                          <button
                            disabled={!canAfford}
                            onClick={e => {
                              e.stopPropagation();
                              setSelectedMascot(z.mascotColor);
                              onUpgradeZone(z.id, cost);
                            }}
                            className="cozy-btn shrink-0 rounded-xl bg-[#FFD166] px-2.5 py-1.5 text-[11px] font-black leading-tight text-[#4A3525]"
                          >
                            <div>
                              {lv === 0
                                ? tr(lang, 'Build', 'Xây Ngay')
                                : tr(lang, `Up ★${lv + 1}`, `Nâng ★${lv + 1}`)}
                            </div>
                            <div className="mt-0.5 inline-flex items-center justify-center gap-0.5 text-[10.5px]">
                              <CarrotCoinIcon className="h-3.5 w-3.5 shrink-0" />
                              <span>{cost}</span>
                            </div>
                          </button>
                        ) : (
                          <span className="shrink-0 rounded-xl bg-[#D8F3DC] px-2.5 py-1.5 text-[11px] font-black text-[#2D6A4F]">
                            {tr(lang, 'MAX ★3', 'MAX ★3')}
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 border-t border-[#F2E6D6] pt-1.5 space-y-1 text-[11px] leading-snug">
                        <p className="text-[#7D5E46]">{zDesc}</p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {lv > 0 && (
                            <span className="rounded-lg bg-[#E9F9EE] px-2 py-0.5 text-[10px] font-black text-[#1E6B38]">
                              {tr(
                                lang,
                                `Active: +${hopPct}% Hop • +${curPerks.bonusCoinsPerWin} Coins/Win`,
                                `Đang có: +${hopPct}% tốc độ nhảy • +${curPerks.bonusCoinsPerWin} Xu/màn`
                              )}
                            </span>
                          )}
                          <span className="rounded-lg bg-[#FFF4DC] px-2 py-0.5 text-[10px] font-extrabold text-[#8A5410]">
                            {lv < 3
                              ? tr(
                                  lang,
                                  `Next Lv${nextLv}: ${nextPerks.enVisual} (+${nextHopPct}% Hop, +${nextPerks.bonusCoinsPerWin} Coins)`,
                                  `Cấp ${nextLv}: ${nextPerks.viVisual} (+${nextHopPct}% nhảy, +${nextPerks.bonusCoinsPerWin} Xu)`
                                )
                              : tr(
                                  lang,
                                  `Max 3D: ${curPerks.enVisual}`,
                                  `Tối đa 3D: ${curPerks.viVisual}`
                                )}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </>
            ) : (
              <>
                {QUEST_LIST.map(q => {
                  const cur = Math.min(q.target, q.getCurrent(meta));
                  const done = cur >= q.target;
                  const claimed = (meta.claimedQuestIds ?? []).includes(q.id);
                  const pct = Math.round((cur / q.target) * 100);
                  return (
                    <div
                      key={q.id}
                      className="rounded-2xl border-2 border-[#EADBC8] bg-white p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-black">
                            {lang === 'vi' ? q.titleVi : q.titleEn}
                          </div>
                          <div className="text-xs font-bold text-[#D97706]">
                            {lang === 'vi' ? q.rewardLabelVi : q.rewardLabelEn}
                          </div>
                        </div>
                        {claimed ? (
                          <span className="rounded-xl bg-[#E2ECE9] px-3 py-1.5 text-xs font-black text-[#52796F]">
                            {tr(lang, 'Claimed ✓', 'Đã Nhận ✓')}
                          </span>
                        ) : (
                          <button
                            disabled={!done}
                            onClick={() => onClaimQuest(q.id, q.rewardCoins, q.rewardBooster)}
                            className="cozy-btn rounded-xl bg-[#7AE582] px-3 py-2 text-xs font-black text-[#1E4620]"
                          >
                            {done ? tr(lang, 'Claim!', 'Nhận Thưởng!') : `${cur}/${q.target}`}
                          </button>
                        )}
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F2E6D6]">
                        <div
                          className="h-full rounded-full bg-[#43B581] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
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
