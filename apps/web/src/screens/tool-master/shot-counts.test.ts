import { describe, expect, it } from 'vitest';

import { availableShots, isOverUsed, shotUsage, type ShotTarget } from './shot-counts';

const make = (overrides: Partial<ShotTarget> = {}): ShotTarget => ({
  guaranteedShotCount: 100_000,
  availableShotCount: 40_000,
  shotUsageRatio: 60,
  ...overrides,
});

describe('availableShots', () => {
  it('값이 오면 그 값을 그대로 든다', () => {
    expect(availableShots(make())).toEqual({ kind: 'value', value: 40_000 });
  });

  it('0 은 온 값이다', () => {
    expect(availableShots(make({ availableShotCount: 0 }))).toEqual({ kind: 'value', value: 0 });
  });

  it('음수도 온 값이다', () => {
    expect(availableShots(make({ availableShotCount: -2_500 }))).toEqual({
      kind: 'value',
      value: -2_500,
    });
  });

  it.each([null, undefined])('적정타수가 %s 면 「적정타수 미입력」이다', (guaranteed) => {
    expect(
      availableShots(make({ guaranteedShotCount: guaranteed, availableShotCount: null })),
    ).toEqual({ kind: 'guaranteedMissing' });
  });

  it('적정타수는 있는데 값이 없으면 「산출 불가」다', () => {
    expect(availableShots(make({ availableShotCount: null }))).toEqual({ kind: 'notCalculable' });
    expect(availableShots(make({ availableShotCount: undefined }))).toEqual({
      kind: 'notCalculable',
    });
  });

  it('못 셀 때 0 을 지어내지 않는다', () => {
    expect(availableShots(make({ availableShotCount: null }))).not.toEqual({
      kind: 'value',
      value: 0,
    });
  });
});

describe('shotUsage', () => {
  it('값이 오면 그대로 든다', () => {
    expect(shotUsage(make({ shotUsageRatio: 102.5 }))).toEqual({ kind: 'value', value: 102.5 });
  });

  it('적정타수가 비면 「적정타수 미입력」이다', () => {
    expect(shotUsage(make({ guaranteedShotCount: null, shotUsageRatio: null }))).toEqual({
      kind: 'guaranteedMissing',
    });
  });

  it('적정타수는 있는데 비율이 없으면 「산출 불가」다', () => {
    expect(shotUsage(make({ shotUsageRatio: null }))).toEqual({ kind: 'notCalculable' });
  });

  it('0% 도 온 값이다', () => {
    expect(shotUsage(make({ shotUsageRatio: 0 }))).toEqual({ kind: 'value', value: 0 });
  });
});

describe('isOverUsed', () => {
  it('100% 부터 넘어선 것으로 본다', () => {
    expect(isOverUsed({ kind: 'value', value: 99.9 })).toBe(false);
    expect(isOverUsed({ kind: 'value', value: 100 })).toBe(true);
    expect(isOverUsed({ kind: 'value', value: 102.5 })).toBe(true);
  });

  it('못 세는 값은 넘어섰다고 말하지 않는다', () => {
    expect(isOverUsed({ kind: 'guaranteedMissing' })).toBe(false);
    expect(isOverUsed({ kind: 'notCalculable' })).toBe(false);
  });
});
