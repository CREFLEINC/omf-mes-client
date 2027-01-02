import { describe, expect, it } from 'vitest';

import type { RejectedRecord } from '../../patterns/outbox';
import { resolvedPickIdsOf } from './resolved-picks';

const record = (id: string, path: string, itemCode: string, body: unknown): RejectedRecord => ({
  entry: {
    id,
    label: '피킹',
    itemCode,
    idempotencyKey: id,
    method: 'POST',
    path,
    body,
    occurredAt: '2027-01-02T01:00:00Z',
    confirmation: 'pending',
  },
  error: { kind: 'network', cause: null } as never,
  cascaded: false,
  rejectedAt: '2027-01-02T01:00:01Z',
});

const ITEM_PICK = '/logistics/picking-orders/7:pick-item';
const LINE_PICK = '/logistics/picking-orders/7/lines/41:pick';
const RETRIED = { itemCode: 'PIN', lotId: 5, lotNo: 'LOT-A' };

const REJECTED = [
  record('same-lot', ITEM_PICK, 'PIN', { lotNo: 'LOT-A' }),
  record('same-lot-by-line', LINE_PICK, 'PIN', { lotId: 5 }),
  record('other-lot', ITEM_PICK, 'PIN', { lotNo: 'LOT-B' }),
  record('other-item', ITEM_PICK, 'BUSH', { lotNo: 'LOT-A' }),
  record('other-order', '/logistics/picking-orders/8:pick-item', 'PIN', { lotNo: 'LOT-A' }),
  record('unpick', '/logistics/picking-orders/7:unpick', 'PIN', { lotNo: 'LOT-A' }),
];

describe('resolvedPickIdsOf', () => {
  it('품목이 아직 남았으면 같은 LOT의 실패만 해결된 것으로 본다', () => {
    expect(resolvedPickIdsOf(REJECTED, 7, RETRIED, false)).toEqual([
      'same-lot',
      'same-lot-by-line',
    ]);
  });

  it('품목을 다 채웠으면 그 품목의 피킹 실패를 모두 해결된 것으로 본다', () => {
    expect(resolvedPickIdsOf(REJECTED, 7, RETRIED, true)).toEqual([
      'same-lot',
      'same-lot-by-line',
      'other-lot',
    ]);
  });
});
