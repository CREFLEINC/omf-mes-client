import { describe, expect, it } from 'vitest';

import { isAdminHandled, pendingIssuedLots } from './issued-lots';
import type { IssuedLotRow } from './queries';

/** 값 없는 칸은 키를 뺀다(서버 관례). */
const withoutIssuedAt = (value: IssuedLotRow): IssuedLotRow => {
  const copy = { ...value };
  delete copy.lastIssuedAt;
  return copy;
};

const row = (extra: Partial<IssuedLotRow> = {}): IssuedLotRow => ({
  lotId: 1,
  lotNo: 'SYN-A-LOT1',
  itemId: 1,
  itemCode: 'SYN-A',
  itemName: '합성 자재 A',
  uomId: 1,
  uomCode: 'EA',
  issuedQty: 120,
  fieldReturnQty: 0,
  warehouseReturnQty: 0,
  returnedQty: 0,
  scrappedQty: 0,
  filledQty: 0,
  remainingQty: 120,
  inputState: 'NONE',
  inputRequired: true,
  lastIssuedAt: '2026-11-30T08:00:00+07:00',
  ...extra,
});

describe('미투입 LOT 목록(피처 020 계약 §4)', () => {
  it('US6-4 inputState ≠ SCANNED ∧ remaining > 0 — 나중에 나간 LOT 이 위', () => {
    const rows = pendingIssuedLots([
      row(),
      row({ lotId: 2, lotNo: 'SYN-A-LOT2', lastIssuedAt: '2026-11-30T09:00:00+07:00' }),
      row({ lotId: 3, lotNo: 'SYN-A-LOT3', inputState: 'SCANNED' }),
      row({ lotId: 4, lotNo: 'SYN-A-LOT4', remainingQty: 0 }),
      withoutIssuedAt(row({ lotId: 5, lotNo: 'SYN-B-LOT5', inputState: 'FILLED', issuedQty: 0 })),
    ]);
    expect(rows.map((item) => item.lotNo)).toEqual(['SYN-B-LOT5', 'SYN-A-LOT2', 'SYN-A-LOT1']);
  });

  it('정한 것 ② 관리자 투입 확인 · 채움 LOT 은 목록에 남고 「관리자 확인」 칩 대상', () => {
    expect(isAdminHandled(row({ inputState: 'CONFIRMED' }))).toBe(true);
    expect(isAdminHandled(row({ inputState: 'FILLED' }))).toBe(true);
    expect(isAdminHandled(row())).toBe(false);
    expect(pendingIssuedLots([row({ inputState: 'CONFIRMED' })])).toHaveLength(1);
  });
});
