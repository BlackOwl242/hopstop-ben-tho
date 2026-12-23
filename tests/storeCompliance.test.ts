import { describe, expect, it } from 'vitest';
import {
  FORMATION_EN_NAMES,
  SEASON_EN_LABELS,
  getWorldTitle,
  tr
} from '../src/i18n/locale';
import { ALL_FORMATIONS } from '../src/core/formations';
import { ALL_SEASON_IDS } from '../src/themes/WorldThemeRegistry';
import { adMobService, createAgeProfile } from '../src/services/adMobService';
import { compareSemver, isUpdateAvailable } from '../src/services/githubUpdateService';

describe('Mobile Store Compliance & Global i18n Invariants', () => {
  it('defaults AdMob strictly to test mode when VITE_ADMOB_ENV is not production', () => {
    expect(adMobService.isTestingMode()).toBe(true);
  });

  it('conservatively treats an unknown birthday at age boundaries', () => {
    expect(createAgeProfile(2013, 2026).isChildDirected).toBe(true);
    expect(createAgeProfile(2012, 2026).isChildDirected).toBe(false);
    expect(createAgeProfile(2010, 2026).isUnderConsentAge).toBe(true);
    expect(createAgeProfile(2009, 2026).isUnderConsentAge).toBe(false);
    expect(createAgeProfile(2010, 2027).isUnderConsentAge).toBe(false);
    expect(() => createAgeProfile(2027, 2026)).toThrow();
  });

  it('accurately compares GitHub SemVer tags and build codes for OTA update detection', () => {
    expect(compareSemver('v1.1.0', '1.0.0')).toBeGreaterThan(0);
    expect(compareSemver('1.0.0', 'v1.0.0')).toBe(0);
    expect(compareSemver('1.0.2', '1.0.10')).toBeLessThan(0);
    expect(isUpdateAvailable('1.0.0', 1, '1.0.1', 1)).toBe(true);
    expect(isUpdateAvailable('1.0.0', 1, '1.0.0', 2)).toBe(true);
    expect(isUpdateAvailable('1.1.0', 3, '1.0.9', 5)).toBe(false);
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
