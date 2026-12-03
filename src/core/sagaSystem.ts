import { BoosterKind, PlayerMetaProgress } from './types';

export const MAX_HEARTS = 5;
export const HEART_REGEN_MS = 25 * 60 * 1000; // 25 minutes per heart (Candy Crush classic pacing)
export const HEART_REFILL_COST_COINS = 90;
export const EPISODE_SIZE = 5; // Matches 5-level Weather Rotation perfectly!

export interface DailyTreatReward {
  day: number; // 1..7
  title: string;
  coins: number;
  booster?: BoosterKind;
  boosterQty?: number;
  fullHearts?: boolean;
  highlight?: boolean;
}

export const DAILY_TREAT_CALENDAR: ReadonlyArray<DailyTreatReward> = [
  { day: 1, title: '+60 Xu Cà Rốt', coins: 60 },
  { day: 2, title: '+1 Xếp Hàng', coins: 40, booster: 'arrange', boosterQty: 1 },
  { day: 3, title: '+100 Xu Cà Rốt', coins: 100 },
  { day: 4, title: '+1 Tráo Màu', coins: 50, booster: 'jumble', boosterQty: 1 },
  { day: 5, title: '+1 Khinh Khí Cầu', coins: 60, booster: 'vip', boosterQty: 1 },
  { day: 6, title: '+1 Nam Châm + Tim', coins: 80, booster: 'magnet', boosterQty: 1, fullHearts: true },
  {
    day: 7,
    title: 'Rương Đại Tiệc',
    coins: 250,
    booster: 'magnet',
    boosterQty: 2,
    fullHearts: true,
    highlight: true
  }
];

export interface EpisodeChestReward {
  milestoneLevel: number; // 5, 10, 15, ...
  coins: number;
  booster: BoosterKind;
  boosterQty: number;
}

export function getEpisodeChestReward(milestoneLevel: number): EpisodeChestReward {
  const cycleIdx = Math.floor((milestoneLevel - 1) / EPISODE_SIZE) % 4;
  const boosterCycle: BoosterKind[] = ['arrange', 'vip', 'jumble', 'magnet'];
  return {
    milestoneLevel,
    coins: 90 + Math.min(200, milestoneLevel * 4),
    booster: boosterCycle[cycleIdx],
    boosterQty: 1
  };
}

/**
 * Regenerates hearts offline & online based on elapsed timestamps.
 */
export function syncHeartsRegen(
  meta: PlayerMetaProgress,
  nowMs: number = Date.now()
): { hearts: number; lastHeartRegenAt: number; nextHeartInSec: number } {
  const curHearts = Math.max(0, Math.min(MAX_HEARTS, meta.hearts ?? MAX_HEARTS));
  if (curHearts >= MAX_HEARTS) {
    return { hearts: MAX_HEARTS, lastHeartRegenAt: nowMs, nextHeartInSec: 0 };
  }

  const baseAnchor = meta.lastHeartRegenAt && meta.lastHeartRegenAt > 0 ? meta.lastHeartRegenAt : nowMs;
  const elapsed = Math.max(0, nowMs - baseAnchor);
  const gained = Math.floor(elapsed / HEART_REGEN_MS);

  if (gained > 0) {
    const updatedHearts = Math.min(MAX_HEARTS, curHearts + gained);
    if (updatedHearts >= MAX_HEARTS) {
      return { hearts: MAX_HEARTS, lastHeartRegenAt: nowMs, nextHeartInSec: 0 };
    }
    const remainder = elapsed % HEART_REGEN_MS;
    return {
      hearts: updatedHearts,
      lastHeartRegenAt: nowMs - remainder,
      nextHeartInSec: Math.ceil((HEART_REGEN_MS - remainder) / 1000)
    };
  }

  return {
    hearts: curHearts,
    lastHeartRegenAt: baseAnchor,
    nextHeartInSec: Math.ceil((HEART_REGEN_MS - elapsed) / 1000)
  };
}

/**
 * Computes generous, fair 1–3 Star mastery score strictly from the winning run
 * (retrying a tough level NEVER penalizes your stars!):
 * - ★1: Beat the level
 * - +★1: No Revive used in the winning run
 * - +★1: Opened at most 2 extra '+' bays (didn't max out all 3)
 */
export function computeLevelVictoryStars(
  _failStreakBeforeWin: number,
  usedRevive: boolean,
  unlockedPlusBays: number
): 1 | 2 | 3 {
  let stars = 1;
  if (!usedRevive) stars += 1;
  if (unlockedPlusBays <= 2) stars += 1;
  return stars as 1 | 2 | 3;
}

export interface VictoryStarCriterion {
  star: 1 | 2 | 3;
  met: boolean;
  label: string;
  detail: string;
}

/**
 * Returns the exact 1-to-1 additive checklist explaining WHY a level earned 1, 2, or 3 stars.
 */
export function getVictoryStarBreakdown(
  _failStreakBeforeWin: number,
  usedRevive: boolean,
  unlockedPlusBays: number
): VictoryStarCriterion[] {
  const noRevive = !usedRevive;
  const fewBays = unlockedPlusBays <= 2;

  return [
    { star: 1, met: true, label: 'Đón hết đàn thỏ qua màn', detail: 'Đạt' },
    {
      star: 2,
      met: noRevive,
      label: 'Không dùng Cứu nguy',
      detail: noRevive ? 'Đạt' : 'Đã dùng Cứu nguy'
    },
    {
      star: 3,
      met: fewBays,
      label: 'Mở tối đa 2 ô đón phụ',
      detail: fewBays ? 'Đạt' : 'Đã mở kín 3 ô phụ'
    }
  ];
}

export function getLocalDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function canClaimDailyTreat(meta: PlayerMetaProgress, todayKey: string = getLocalDateKey()): boolean {
  return meta.lastDailyClaimDate !== todayKey;
}

export function getWinStreakTierInfo(winStreak: number): {
  tier: 0 | 1 | 2 | 3;
  label: string;
  perkDesc: string;
  bonusCoins: number;
} {
  if (winStreak >= 3) {
    return {
      tier: 3,
      label: 'Vương miện cà rốt (Mức 3)',
      perkDesc: 'Vào trận bến mở sẵn 2 hộp quà bí ẩn, làm tan 1 lớp băng và thưởng thêm 50 xu.',
      bonusCoins: 50
    };
  }
  if (winStreak === 2) {
    return {
      tier: 2,
      label: 'Đang vào guồng (Mức 2)',
      perkDesc: 'Mở sẵn 1 hộp quà bí ẩn đầu màn và thưởng thêm 30 xu.',
      bonusCoins: 30
    };
  }
  if (winStreak === 1) {
    return {
      tier: 1,
      label: 'Mới nóng máy (Mức 1)',
      perkDesc: 'Thưởng thêm 15 xu, thắng tiếp 2 màn nữa để lên mức vương miện.',
      bonusCoins: 15
    };
  }
  return {
    tier: 0,
    label: 'Chưa có chuỗi thắng',
    perkDesc: 'Qua mấy màn liền không thua, bến sẽ tặng thêm xu và gỡ sẵn bẫy đầu trận.',
    bonusCoins: 0
  };
}

export function formatCountdownMMSS(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
