import { describe, expect, it } from 'vitest';

import { plannedRounds, type PlannedRoundsInput } from './planned-rounds';
import type { RoundRow } from './round-summary';

const row = (round: number, extra: Partial<RoundRow> = {}): RoundRow => ({
  lotId: round,
  lotNo: `LOT-${String(round)}`,
  round,
  plannedQty: 672,
  carriedQty: 0,
  goodQty: 672,
  defectQty: 0,
  enteredAt: null,
  state: 'done',
  ...extra,
});

const planned = (extra: Partial<PlannedRoundsInput>) =>
  plannedRounds({
    rows: [],
    orderQty: 2688,
    goodQty: 0,
    lotSize: 672,
    isPlanAchieved: false,
    isExtraLotOpen: false,
    ...extra,
  }).map((one) => [one.round, one.plannedQty, one.state]);

describe('plannedRounds', () => {
  it('아직 만든 LOT이 없으면 계획 수량을 LOT 크기로 나눠 모두 보인다', () => {
    expect(planned({})).toEqual([
      [1, 672, 'current'],
      [2, 672, 'waiting'],
      [3, 672, 'waiting'],
      [4, 672, 'waiting'],
    ]);
  });

  it('마지막 LOT이 모자라도 LOT 크기 그대로 보인다', () => {
    expect(planned({ orderQty: 2700 })).toHaveLength(5);
    expect(planned({ orderQty: 2700 })[4]).toEqual([5, 672, 'waiting']);
  });

  it('채우는 중인 LOT이 있으면 그 뒤만 대기로 보인다', () => {
    expect(
      planned({ rows: [row(1), row(2, { goodQty: 0, state: 'current' })], goodQty: 672 }),
    ).toEqual([
      [3, 672, 'waiting'],
      [4, 672, 'waiting'],
    ]);
  });

  it('이어받은 LOT은 남은 자리만큼만 이번 계획에서 뺀다', () => {
    const carried = row(1, { carriedQty: 400, goodQty: 0, state: 'current' });

    expect(planned({ rows: [carried], orderQty: 272 })).toEqual([]);
    expect(planned({ rows: [carried], orderQty: 944 })).toEqual([[2, 672, 'waiting']]);
  });

  it('LOT 크기를 바꾸면 남은 줄의 크기와 수가 바뀐다', () => {
    expect(planned({ rows: [row(1)], goodQty: 672, lotSize: 1008 })).toEqual([
      [2, 1008, 'current'],
      [3, 1008, 'waiting'],
    ]);
  });

  it('계획을 채우면 줄이 없고, LOT을 추가하면 한 줄만 생긴다', () => {
    const rows = [row(1), row(2), row(3), row(4)];
    const done = { rows, goodQty: 2688, isPlanAchieved: true };

    expect(planned(done)).toEqual([]);
    expect(planned({ ...done, isExtraLotOpen: true })).toEqual([[5, 672, 'current']]);
  });

  it('미리 만든 LOT이 있거나 LOT 크기를 모르면 줄을 더하지 않는다', () => {
    const waiting = [1, 2, 3, 4].map((round) => row(round, { goodQty: 0, state: 'waiting' }));

    expect(planned({ rows: waiting })).toEqual([]);
    expect(planned({ lotSize: null })).toEqual([]);
  });
});
