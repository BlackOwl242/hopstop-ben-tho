import React, { useState } from 'react';
import { X } from 'lucide-react';
import { BoosterKind, BunnyColor, PlayerMetaProgress } from '../core/types';
import { Turntable3DPreview } from './Turntable3DPreview';

interface SanctuaryZoneDef {
  id: string;
  title: string;
  desc: string;
  mascotColor: BunnyColor;
  baseCost: number;
  bonusCoinsOnUpgrade: number;
}

const SANCTUARY_ZONES: SanctuaryZoneDef[] = [
  {
    id: 'berry_patch',
    title: '1. Vườn Dâu Tây Đỏ',
    desc: 'Luống dâu ngọt thơm cho đàn Thỏ Tai Cụp nghỉ ngơi',
    mascotColor: 'red',
    baseCost: 70,
    bonusCoinsOnUpgrade: 25
  },
  {
    id: 'dutch_pond',
    title: '2. Hồ Nước Trong Xanh',
    desc: 'Cầu gỗ nhỏ & ghế hóng gió cho Thỏ Dutch Khăn Cổ',
    mascotColor: 'blue',
    baseCost: 90,
    bonusCoinsOnUpgrade: 30
  },
  {
    id: 'daisy_hill',
    title: '3. Đồi Hoa Cúc Nắng Ấm',
    desc: 'Thảm hoa cúc trắng rực rỡ của Thỏ Bờm Sư Tử',
    mascotColor: 'yellow',
    baseCost: 110,
    bonusCoinsOnUpgrade: 35
  },
  {
    id: 'clover_tea',
    title: '4. Hiên Trà Mầm Non',
    desc: 'Quán trà lá xanh mát lành của Thỏ Mầm Lá',
    mascotColor: 'green',
    baseCost: 130,
    bonusCoinsOnUpgrade: 40
  },
  {
    id: 'angora_bakery',
    title: '5. Tiệm Bánh Bông Tím',
    desc: 'Lò nướng bánh kem ấm áp của Thỏ Bông Angora',
    mascotColor: 'purple',
    baseCost: 150,
    bonusCoinsOnUpgrade: 45
  },
  {
    id: 'harvest_barn',
    title: '6. Kho Lúa & Đèn Lồng',
    desc: 'Trạm bảo dưỡng xe kéo mùa vụ của Thỏ Nón Rơm',
    mascotColor: 'orange',
    baseCost: 170,
    bonusCoinsOnUpgrade: 55
  }
];

interface QuestDef {
  id: string;
  title: string;
  target: number;
  getCurrent: (m: PlayerMetaProgress) => number;
  rewardCoins: number;
  rewardBooster?: BoosterKind;
  rewardLabel: string;
}

const QUEST_LIST: QuestDef[] = [
  {
    id: 'q_bunnies_30',
    title: 'Đón đủ 30 bạn thỏ lên xe',
    target: 30,
    getCurrent: m => m.totalBunniesRescued,
    rewardCoins: 80,
    rewardBooster: 'arrange',
    rewardLabel: '+80 xu và 1 còi xếp hàng'
  },
  {
    id: 'q_bunnies_120',
    title: 'Đưa 120 bạn thỏ về tới bến',
    target: 120,
    getCurrent: m => m.totalBunniesRescued,
    rewardCoins: 150,
    rewardBooster: 'vip',
    rewardLabel: '+150 xu và 1 bóng VIP'
  },
  {
    id: 'q_level_5',
    title: 'Chơi tới Màn 5',
    target: 5,
    getCurrent: m => m.highestLevel,
    rewardCoins: 100,
    rewardBooster: 'jumble',
    rewardLabel: '+100 xu và 1 lần tráo màu'
  },
  {
    id: 'q_streak_3',
    title: 'Giữ chuỗi thắng 3 màn liền',
    target: 3,
    getCurrent: m => m.winStreak,
    rewardCoins: 120,
    rewardBooster: 'magnet',
    rewardLabel: '+120 xu và 1 nam châm'
  }
];

interface SanctuaryModalProps {
  meta: PlayerMetaProgress;
  onClose: () => void;
  onUpgradeZone: (zoneId: string, cost: number) => void;
  onClaimQuest: (questId: string, coins: number, booster?: BoosterKind) => void;
}

export const SanctuaryModal: React.FC<SanctuaryModalProps> = ({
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
        className="game-parchment-panel animate-sheet-up flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-[28px] overflow-hidden text-[#5C3B28] sm:rounded-[28px]"
        onClick={e => e.stopPropagation()}
      >
        {/* Cat Snack Bar Mint-Garden Pastel Header */}
        <div className="flex items-center justify-between border-b-[3px] border-[#5C3B28] bg-[#64D98B] px-4 py-3 text-white">
          <div>
            <h2 className="text-lg font-black leading-tight game-text-outline">
              Sân vườn Bến Thỏ
            </h2>
            <p className="text-[11px] font-extrabold text-[#F2FFF6]">
              Xu: {meta.coins} • Đã đón: {meta.totalBunniesRescued ?? 0} thỏ • Cấp vườn: ★{totalZoneStars}/18
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Đóng khu vườn"
            className="game-medallion flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFFDF8] text-[#5C3B28]"
          >
            <X className="h-5 w-5" strokeWidth={3} />
          </button>
        </div>

        <div className="flex flex-1 flex-col overflow-hidden p-4 pb-5 safe-bottom">
        {/* Segmented Control */}
        <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-2xl border-2 border-[#D4B48C] bg-[#EFE0C6] p-1 text-xs font-black">
          <button
            onClick={() => setTab('sanctuary')}
            className={`min-h-[40px] rounded-xl py-2 transition ${
              tab === 'sanctuary'
                ? 'bg-gradient-to-b from-[#FFE680] to-[#F5B025] text-[#4A2812] shadow-sm border border-[#8A4D06]'
                : 'text-[#6E462A]'
            }`}
          >
            Khu Vườn (6 Khu)
          </button>
          <button
            onClick={() => setTab('quests')}
            className={`min-h-[40px] rounded-xl py-2 transition ${
              tab === 'quests'
                ? 'bg-gradient-to-b from-[#FFE680] to-[#F5B025] text-[#4A2812] shadow-sm border border-[#8A4D06]'
                : 'text-[#6E462A]'
            }`}
          >
            Nhiệm Vụ Thưởng
          </button>
        </div>

        <div className="flex-1 overflow-y-auto pr-1 space-y-2.5">
          {tab === 'sanctuary' ? (
            <>
              <Turntable3DPreview mode="bunny" bunnyColor={selectedMascot} />
              {SANCTUARY_ZONES.map(z => {
                const lv = meta.sanctuaryZones?.[z.id] ?? 0;
                const cost = z.baseCost + lv * 50;
                const canAfford = meta.coins >= cost && lv < 3;
                return (
                  <div
                    key={z.id}
                    onClick={() => setSelectedMascot(z.mascotColor)}
                    className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-2xl border-2 p-3 transition ${
                      selectedMascot === z.mascotColor
                        ? 'border-[#4A3525] bg-[#FFF8E8]'
                        : 'border-[#EADBC8] bg-white'
                    }`}
                  >
                    <img
                      src={`/assets/sprites/bunny_${z.mascotColor}.png`}
                      alt={z.title}
                      className="h-14 w-12 shrink-0 object-contain"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-black">{z.title}</div>
                      <p className="text-xs text-[#7D5E46]">{z.desc}</p>
                      <div className="mt-1 text-xs font-black text-[#F59E0B]">
                        {'★'.repeat(lv)}
                        <span className="text-[#D6C7B6]">{'★'.repeat(3 - lv)}</span>
                        <span className="ml-1.5 text-[#8C6D53]">
                          {lv === 0 ? 'Chưa mở khóa' : `Cấp ${lv}/3`}
                        </span>
                      </div>
                    </div>

                    {lv < 3 ? (
                      <button
                        disabled={!canAfford}
                        onClick={e => {
                          e.stopPropagation();
                          onUpgradeZone(z.id, cost);
                        }}
                        className="cozy-btn shrink-0 rounded-xl bg-[#FFD166] px-3 py-2 text-xs font-black text-[#4A3525]"
                      >
                        {lv === 0 ? 'Xây Ngay' : `Nâng ★${lv + 1}`}
                        <div className="text-[11px]">🥕 {cost}</div>
                      </button>
                    ) : (
                      <span className="shrink-0 rounded-xl bg-[#D8F3DC] px-2.5 py-1.5 text-xs font-black text-[#2D6A4F]">
                        Hoàn Mỹ ★3
                      </span>
                    )}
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
                        <div className="text-sm font-black">{q.title}</div>
                        <div className="text-xs font-bold text-[#D97706]">{q.rewardLabel}</div>
                      </div>
                      {claimed ? (
                        <span className="rounded-xl bg-[#E2ECE9] px-3 py-1.5 text-xs font-black text-[#52796F]">
                          Đã Nhận ✓
                        </span>
                      ) : (
                        <button
                          disabled={!done}
                          onClick={() => onClaimQuest(q.id, q.rewardCoins, q.rewardBooster)}
                          className="cozy-btn rounded-xl bg-[#7AE582] px-3 py-2 text-xs font-black text-[#1E4620]"
                        >
                          {done ? 'Nhận Thưởng!' : `${cur}/${q.target}`}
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
