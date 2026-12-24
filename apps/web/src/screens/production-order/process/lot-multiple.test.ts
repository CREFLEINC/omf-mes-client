import { describe, expect, it } from 'vitest';
import { fillableQty, lotNotice, nearLotMultiples } from './lot-multiple';
import {
  previewSegments,
  type DistributionSegment,
  type DistributionTarget,
} from './segmented-distribution-model';
import { shortageMessage } from './distribution-summary';

const dates = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    new Date(Date.UTC(2026, 11, 1 + index)).toISOString().slice(0, 10),
  );
const target = (patch: Partial<DistributionTarget> = {}): DistributionTarget => ({
  id: 'A',
  label: 'A',
  unit: 'EA',
  pending: 30_000,
  decimalScale: 0,
  bottleneckCycleTimeSec: 1,
  lotSize: 672,
  lines: [{ id: 1, code: 'L1', name: '라인 1' }],
  ...patch,
});
const segment = (quantity: string, days: number): DistributionSegment => ({
  id: '1',
  owner: 'A',
  start: '2026-12-01',
  end: dates(days).at(-1)!,
  lineId: '1',
  shiftId: '',
  mode: 'equal',
  includeHolidays: true,
  quantity,
  daily: {},
});
const run = (
  quantity: string,
  capacities: readonly number[],
  patch: Partial<DistributionTarget> = {},
) =>
  previewSegments(
    [target(patch)],
    [segment(quantity, capacities.length)],
    [],
    new Map([
      [
        '1',
        dates(capacities.length).map((date, index) => ({
          date,
          statusCode: 'WORKING',
          capacityQty: capacities[index]!,
        })),
      ],
    ]),
  );
const quantities = (result: ReturnType<typeof run>) =>
  result.drafts.map((row) => Number(row.plannedQty));

describe('자동 분배를 LOT 크기 배수로 맞춘다', () => {
  it('교대 최대 2,880, LOT 672 이면 2,688 씩 넣고 자투리는 마지막에 둔다', () => {
    const result = run('30000', Array(14).fill(2880));
    expect(quantities(result)).toEqual([...Array(11).fill(2688), 432]);
    expect(result.shortages).toEqual([]);
  });

  it('LOT 크기가 없으면 교대 최대 수량까지 채운다', () => {
    const result = run('30000', Array(14).fill(2880), { lotSize: null });
    expect(quantities(result)).toEqual([...Array(10).fill(2880), 1200]);
  });

  it('교대 최대 수량이 LOT 하나보다 적은 교대는 내리지 않는다', () => {
    expect(quantities(run('1100', [500, 500, 500]))).toEqual([500, 500, 100]);
  });

  it('다음 교대가 없으면 자투리를 여유가 있는 마지막 교대에 함께 넣는다', () => {
    const result = run('5500', [2880, 2880]);
    expect(quantities(result)).toEqual([2688, 2812]);
    expect(result.shortages).toEqual([]);
  });

  it('기간이 모자라면 LOT 단위로 넣을 수 있는 수량으로 부족을 알린다', () => {
    const result = run('6000', [2880, 2880]);
    expect(quantities(result)).toEqual([2688, 2688]);
    expect(result.shortages).toEqual([
      { owner: 'A', lineId: '1', quantity: 624, capacity: 5376, byLot: true },
    ]);
    expect(shortageMessage([target()], result.shortages[0]!).title).toContain(
      'LOT 단위로 생산할 수 있는 수량(5,376 EA)',
    );
  });

  it('표준 C/T 가 없는 균등 분배도 LOT 배수로 나누고 자투리는 마지막 칸에 둔다', () => {
    const patch = { bottleneckCycleTimeSec: null };
    expect(
      quantities(
        run(
          '5000',
          [0, 0, 0].map(() => 1),
          patch,
        ),
      ),
    ).toEqual([2016, 1344, 1640]);
    expect(quantities(run('1000', [1, 1, 1, 1], patch))).toEqual([672, 328]);
    expect(quantities(run('500', [1, 1, 1], patch))).toEqual([500]);
  });
});

describe('손으로 넣은 수량 안내', () => {
  it('배수가 아니면 가까운 배수를 알린다', () => {
    expect(nearLotMultiples(2880, 672, 30_000)).toEqual([2688, 3360]);
    expect(lotNotice(2880, 672, 30_000)).toBe(
      'LOT 크기 672의 배수가 아닙니다. 가까운 배수는 2,688 또는 3,360입니다.',
    );
  });

  it('넣을 수 있는 수량을 넘는 배수는 권하지 않는다', () => {
    expect(nearLotMultiples(2880, 672, 3000)).toEqual([2688]);
    expect(nearLotMultiples(432, 672, 432)).toEqual([]);
  });

  it('배수이거나 LOT 크기가 없거나 숫자가 아니면 안내하지 않는다', () => {
    expect(lotNotice(2688, 672, 30_000)).toBeNull();
    expect(lotNotice(2880, null, 30_000)).toBeNull();
    expect(lotNotice(Number('가'), 672, 30_000)).toBeNull();
  });

  it('칸에 먼저 채우는 수량은 남은 수량이 다 들어가지 않을 때만 배수로 내린다', () => {
    expect(fillableQty(30_000, 2880, 672, 0)).toBe(2688);
    expect(fillableQty(1200, 2880, 672, 0)).toBe(1200);
    expect(fillableQty(30_000, 500, 672, 0)).toBe(500);
  });
});
