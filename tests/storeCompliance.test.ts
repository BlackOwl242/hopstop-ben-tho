import { describe, expect, it } from 'vitest';
import {
  FORMATION_EN_NAMES,
  SEASON_EN_LABELS,
  getWorldTitle,
  tr
} from '../src/i18n/locale';
import { ALL_FORMATIONS } from '../src/core/formations';
import { ALL_SEASON_IDS } from '../src/themes/WorldThemeRegistry';
import { adMobService } from '../src/services/adMobService';

describe('Mobile Store Compliance & Global i18n Invariants', () => {
  it('defaults AdMob strictly to test mode when VITE_ADMOB_ENV is not production', () => {
    expect(adMobService.isTestingMode()).toBe(true);
  });

  it('provides complete English labels for all 8 formations and all 5 weather seasons', () => {
    for (const f of ALL_FORMATIONS) {
      expect(FORMATION_EN_NAMES[f]).toBeTruthy();
    }
    for (const s of ALL_SEASON_IDS) {
      expect(SEASON_EN_LABELS[s].name).toBeTruthy();
      expect(SEASON_EN_LABELS[s].shortLabel).toBeTruthy();
    }
    expect(tr('en', 'Play', 'Chơi')).toBe('Play');
    expect(tr('vi', 'Play', 'Chơi')).toBe('Chơi');
    expect(getWorldTitle('en', 1, 'Tầng 1: Bến Cỏ')).toBe('Meadow Plaza');
    expect(getWorldTitle('vi', 1, 'Tầng 1: Bến Cỏ')).toBe('Bến Cỏ');
  });
});
