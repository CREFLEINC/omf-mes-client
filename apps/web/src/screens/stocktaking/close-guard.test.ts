import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { closeBlockReason } from './close-guard';
import type { CountSummaryView } from './types';

const t = messages.stocktaking;

const CLOSABLE: CountSummaryView = {
  plannedCount: 40,
  countedCount: 40,
  uncountedCount: 0,
  varianceCount: 0,
};

const summaryOf = (overrides: Partial<CountSummaryView> = {}): CountSummaryView => ({
  ...CLOSABLE,
  ...overrides,
});

const summaryWithout = (field: keyof CountSummaryView): CountSummaryView => {
  const { [field]: _missing, ...rest } = CLOSABLE;

  return rest as CountSummaryView;
};

describe('closeBlockReason — 요약의 두 건수만 본다', () => {
  it('두 건수가 모두 0이면 막지 않는다', () => {
    expect(closeBlockReason({ summary: CLOSABLE, hasClosedInSession: false })).toBeNull();
  });

  it.each([1, 15, 60])('미실사가 %i건이면 그 건수를 인용해 막는다', (uncountedCount) => {
    expect(
      closeBlockReason({ summary: summaryOf({ uncountedCount }), hasClosedInSession: false }),
    ).toBe(t.actionReasons.closeUncounted(uncountedCount));
  });

  it.each([1, 6, 12])('차이가 %i건이면 그 건수를 인용해 막는다', (varianceCount) => {
    expect(
      closeBlockReason({ summary: summaryOf({ varianceCount }), hasClosedInSession: false }),
    ).toBe(t.actionReasons.closeVariance(varianceCount));
  });

  it('미실사와 차이가 함께 남으면 미실사를 먼저 말한다', () => {
    expect(
      closeBlockReason({
        summary: summaryOf({ uncountedCount: 15, varianceCount: 6 }),
        hasClosedInSession: false,
      }),
    ).toBe(t.actionReasons.closeUncounted(15));
  });

  it.each<[string, Partial<CountSummaryView>]>([
    ['조건을 다 채운', {}],
    ['미실사가 남은', { uncountedCount: 15 }],
    ['차이가 남은', { varianceCount: 6 }],
  ])('%s 요약이라도 이번 세션에서 마감했으면 그 사실을 먼저 말한다', (_label, overrides) => {
    expect(closeBlockReason({ summary: summaryOf(overrides), hasClosedInSession: true })).toBe(
      t.actionReasons.closeAlreadyClosed,
    );
  });

  it.each<[string, keyof CountSummaryView]>([
    ['미실사', 'uncountedCount'],
    ['차이', 'varianceCount'],
  ])('%s 건수가 응답에서 빠져 오면 열지 않고 막는다', (_label, field) => {
    expect(closeBlockReason({ summary: summaryWithout(field), hasClosedInSession: false })).toBe(
      t.actionReasons.closeSummaryUnavailable,
    );
  });

  it('계획·카운트 건수는 마감 판정에 쓰지 않는다', () => {
    expect(
      closeBlockReason({
        summary: summaryOf({ plannedCount: 1240, countedCount: 1180 }),
        hasClosedInSession: false,
      }),
    ).toBeNull();
  });

  it.each<[string, keyof CountSummaryView]>([
    ['계획', 'plannedCount'],
    ['카운트', 'countedCount'],
  ])('%s 건수가 빠져 와도 마감 판정은 그대로다', (_label, field) => {
    expect(
      closeBlockReason({ summary: summaryWithout(field), hasClosedInSession: false }),
    ).toBeNull();
  });
});
