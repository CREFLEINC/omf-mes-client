import { describe, expect, it } from 'vitest';

import {
  enteredGoodQty,
  rejectedForInput,
  rejectedResultOf,
  withOriginalWorkTime,
  withRejectedDefects,
  type RejectedResult,
} from './rejected-results';
import type { ProductionResultCreate } from './types';

type Fields = Partial<Omit<ProductionResultCreate, 'resultSourceCode'>>;

const body = (fields: Fields): ProductionResultCreate => ({
  workOrderId: 7,
  goodQty: 0,
  uomId: 1,
  occurredAt: '2026-12-29T19:52:00.000Z',
  resultSourceCode: 'MANUAL',
  ...fields,
});
const rejected = (key: string, fields: Fields): RejectedResult => ({
  idempotencyKey: key,
  workerNo: '1001',
  body: body(fields),
  keepsWorkTime: true,
});

const newLot = rejected('new', { goodQty: 500, newLot: true });
const onLot = rejected('lot', { goodQty: 272, lotAllocations: [{ lotId: 51, allocatedQty: 272 }] });
const defects = rejected('defects', { defects: [{ defectCodeId: 12, qty: 3 }] });
const other = rejected('other', { workOrderId: 8, goodQty: 672, newLot: true });
const all = [newLot, onLot, defects, other];

describe('거절된 실적 되살리기', () => {
  it('같은 작업지시에서 지금 입력하는 LOT의 것만 고른다', () => {
    const keys = (lot: { lotId: number | null; takesUnsavedNewLot?: boolean } | null) =>
      rejectedForInput(
        all,
        7,
        lot === null ? null : { takesUnsavedNewLot: lot.lotId === null, ...lot },
      ).map((one) => one.idempotencyKey);

    expect(keys({ lotId: null })).toEqual(['new', 'defects']);
    expect(keys({ lotId: 51 })).toEqual(['lot', 'defects']);
    expect(keys({ lotId: 52 })).toEqual(['defects']);
    expect(keys({ lotId: 52, takesUnsavedNewLot: true })).toEqual(['new', 'defects']);
    expect(keys(null)).toEqual(['defects']);
  });

  it('작업자가 입력했던 수량을 돌려주고, 불량만 거절됐으면 양품은 건드리지 않는다', () => {
    expect(enteredGoodQty([{ ...onLot, enteredGoodQty: '672' }])).toBe('672');
    expect(enteredGoodQty([newLot, defects])).toBe('500');
    expect(enteredGoodQty([defects])).toBeNull();
  });

  it('불량은 이미 적은 수량에 더한다', () => {
    expect(
      withRejectedDefects(
        [{ key: 'preset-12', defectCodeId: 12, qty: '2' }],
        [defects, rejected('more', { defects: [{ defectCodeId: 13, qty: 1 }] })],
      ),
    ).toEqual([
      { key: 'preset-12', defectCodeId: 12, qty: '5' },
      { key: 'rejected-13', defectCodeId: 13, qty: '1' },
    ]);
  });

  it('다시 저장할 때 처음 저장한 시각과 작업 세션을 쓴다', () => {
    const original = rejected('new', { goodQty: 500, newLot: true, workSessionId: 88 });
    const next = body({
      goodQty: 480,
      newLot: true,
      occurredAt: '2026-12-30T01:00:00.000Z',
      workSessionId: 99,
      moldId: 5,
    });

    expect(withOriginalWorkTime(next, [original])).toEqual({
      ...body({ goodQty: 480, newLot: true }),
      workSessionId: 88,
    });
    expect(withOriginalWorkTime(next, [defects])).toEqual(next);
  });

  it('시각 때문에 거절됐으면 지금 시각으로 다시 저장한다', () => {
    const original = rejectedResultOf(newLot, {
      kind: 'validation',
      errors: [{ scope: 'field', field: 'occurredAt', code: 'RANGE', message: '' }],
    } as unknown as Parameters<typeof rejectedResultOf>[1]);
    const next = body({ goodQty: 500, newLot: true, occurredAt: '2026-12-30T01:00:00.000Z' });

    expect(withOriginalWorkTime(next, [original])).toEqual(next);
  });
});
