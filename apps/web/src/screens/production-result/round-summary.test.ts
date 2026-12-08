import type { components } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import { buildRoundSummary } from './round-summary';

type Lot = components['schemas']['Lot'];
type ProductionResult = components['schemas']['ProductionResult'];

const lot = (lotId: number, extra: Partial<Lot> = {}): Lot => ({
  lotId,
  lotNo: `LOT-${String(lotId)}`,
  itemId: 1,
  lotTypeCode: 'PRODUCTION',
  plantId: 1,
  initialQty: 10,
  uomId: 1,
  sourceTypeCode: 'WORK_ORDER',
  sourceId: 1,
  statusCode: 'NORMAL',
  lifecycleStatusCode: 'WAITING',
  completedAt: null,
  ...extra,
});

const result = (
  id: number,
  allocations: { lotId: number; allocatedQty: number }[],
  defects: { defectCodeId: number; qty: number }[],
): ProductionResult => ({
  productionResultId: id,
  productionResultNo: `R${String(id)}`,
  workOrderId: 1,
  resultSequence: id,
  goodQty: allocations.reduce((sum, row) => sum + row.allocatedQty, 0),
  defectQty: defects.reduce((sum, row) => sum + row.qty, 0),
  holdQty: 0,
  scrapQty: 0,
  reworkQty: 0,
  uomId: 1,
  resultSourceCode: 'MANUAL',
  occurredAt: '2026-12-09T08:00:00+07:00',
  workerId: 1,
  statusCode: 'CONFIRMED',
  lotAllocations: allocations.map((row) => ({ ...row, lotNo: `LOT-${String(row.lotId)}` })),
  defects: defects.map((row, index) => ({
    defectRecordId: id * 10 + index,
    defectCode: 'D',
    defectName: 'D',
    ...row,
  })),
});

describe('buildRoundSummary', () => {
  it('LOT 을 만든 차례로 No. 를 매기고, 실적 배분으로 양품 · 불량을 센다', () => {
    const summary = buildRoundSummary(
      [
        lot(3),
        lot(2, { lifecycleStatusCode: 'ACTIVE' }),
        lot(1, { completedAt: '2026-12-09T09:00:00+07:00', lifecycleStatusCode: 'ACTIVE' }),
        /* 제품 분리 자식은 줄로 세우지 않는다. */
        lot(9, { parentLotId: 1 }),
      ],
      [
        result(1, [{ lotId: 1, allocatedQty: 10 }], [{ defectCodeId: 5, qty: 2 }]),
        result(2, [{ lotId: 2, allocatedQty: 4 }], []),
        /* 불량만 등록한 실적 — 어느 LOT 에도 붙지 않는다. */
        result(3, [], [{ defectCodeId: 5, qty: 3 }]),
      ],
      2,
    );

    expect(
      summary.rows.map((row) => [row.round, row.lotId, row.goodQty, row.defectQty, row.state]),
    ).toEqual([
      [1, 1, 10, 2, 'done'],
      [2, 2, 4, 0, 'current'],
      [3, 3, 0, 0, 'waiting'],
    ]);
    expect(summary.unassignedDefectQty).toBe(3);
    expect(summary.doneCount).toBe(1);
  });

  it('실적을 다 받지 못했으면 수량을 모른다고 둔다', () => {
    const summary = buildRoundSummary([lot(1)], null, null);
    expect(summary.rows[0]).toMatchObject({ goodQty: null, defectQty: null, state: 'waiting' });
    expect(summary.unassignedDefectQty).toBeNull();
  });

  it('마감 때 폐번된 슬롯은 폐번으로 보인다', () => {
    const summary = buildRoundSummary([lot(1, { lifecycleStatusCode: 'VOIDED' })], [], null);
    expect(summary.rows[0]?.state).toBe('voided');
  });
});
