import { describe, expect, it } from 'vitest';
import { generateEndlessLevelState } from '../src/core/endlessGenerator';
import { claimRewardedExtraBay } from '../src/core/simulation';

describe('rewarded extra bay', () => {
  it('opens exactly one bay only after the reward is earned', () => {
    const state = generateEndlessLevelState(1, 0, 0);
    const before = state.bays.length;
    expect(claimRewardedExtraBay(state, state, false)).toBe(false);
    expect(state.bays).toHaveLength(before);
    expect(claimRewardedExtraBay(state, state, true)).toBe(true);
    expect(state.unlockedPlusBays).toBe(1);
    expect(state.bays).toHaveLength(before + 1);
  });

  it('does not apply a late reward to another level or a completed game', () => {
    const original = generateEndlessLevelState(1, 0, 0);
    const next = generateEndlessLevelState(2, 0, 0);
    expect(claimRewardedExtraBay(original, next, true)).toBe(false);
    expect(next.unlockedPlusBays).toBe(0);
    original.phase = 'won';
    expect(claimRewardedExtraBay(original, original, true)).toBe(false);
    expect(original.unlockedPlusBays).toBe(0);
  });

  it('respects the three-bay limit', () => {
    const state = generateEndlessLevelState(1, 0, 0);
    for (let i = 0; i < 3; i++) expect(claimRewardedExtraBay(state, state, true)).toBe(true);
    const before = state.bays.length;
    expect(claimRewardedExtraBay(state, state, true)).toBe(false);
    expect(state.bays).toHaveLength(before);
  });
});
