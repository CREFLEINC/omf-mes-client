import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { IssuedLotsBlock, isAdminHandled, pendingIssuedLots } from './issued-lots';
import type { IssuedLotRow, PendingIssueRow } from './queries';

const withoutIssuedAt = (value: IssuedLotRow): IssuedLotRow => {
  const copy = { ...value };
  delete copy.lastIssuedAt;
  return copy;
};

const waiting = (extra: Partial<PendingIssueRow> = {}): PendingIssueRow => ({
  materialIssueRequestId: 61,
  materialIssueRequestNo: 'MIR-20261216-0061',
  statusCode: 'WAITING',
  issueWorkDate: '2026-12-18',
  itemId: 9,
  itemCode: 'SYN-SUB',
  itemName: '합성 부자재',
  requestedQty: 300,
  issuedQty: 0,
  remainingQty: 300,
  uomId: 1,
  uomCode: 'EA',
  ...extra,
});

const row = (extra: Partial<IssuedLotRow> = {}): IssuedLotRow => ({
  lotId: 1,
  lotNo: 'SYN-A-LOT1',
  itemId: 1,
  itemCode: 'SYN-A',
  itemName: '합성 자재 A',
  lotTypeCode: 'MATERIAL',
  uomId: 1,
  uomCode: 'EA',
  issuedQty: 120,
  fieldReturnQty: 0,
  warehouseReturnQty: 0,
  returnedQty: 0,
  scrappedQty: 0,
  filledQty: 0,
  transferredInQty: 0,
  transferredOutQty: 0,
  purgedQty: 0,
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

describe('투입 대기 LOT 구획', () => {
  const t = messages.materialInputScan.issuedLots;
  const describeItem = (itemId: number): string => `ITEM-${String(itemId)}`;

  it('출고된 LOT 이 하나도 없으면 그리지 않는다 — 「모든 자재 투입 완료」라고 말하지 않는다', () => {
    const { container } = render(
      <IssuedLotsBlock rows={[]} isError={false} describeItem={describeItem} />,
    );

    expect(container.childElementCount).toBe(0);
    expect(screen.queryByText(t.emptyTitle)).toBeNull();
  });

  it('출고된 LOT 을 모두 넣었으면 완료를 알린다', () => {
    render(
      <IssuedLotsBlock
        rows={[row({ inputState: 'SCANNED' })]}
        isError={false}
        describeItem={describeItem}
      />,
    );

    expect(screen.getByText(t.emptyTitle)).toBeTruthy();
  });

  it('출고된 LOT 을 다 넣었어도 출고 대기 자재가 남으면 완료라고 말하지 않는다', () => {
    render(
      <IssuedLotsBlock
        rows={[row({ inputState: 'SCANNED' })]}
        pendingIssues={[waiting()]}
        isError={false}
        describeItem={describeItem}
      />,
    );

    expect(screen.queryByText(t.emptyTitle)).toBeNull();
    expect(screen.getByText('SYN-SUB')).toBeTruthy();
    expect(screen.getByText('합성 부자재')).toBeTruthy();
    expect(screen.getByText(t.waitingStatus.WAITING)).toBeTruthy();
    expect(screen.getByText('300 EA')).toBeTruthy();
    expect(screen.getByText(t.waitingWorkDate('12-18'))).toBeTruthy();
  });

  it('출고된 LOT 이 없어도 출고 대기 자재를 보인다', () => {
    render(
      <IssuedLotsBlock
        rows={[]}
        pendingIssues={[waiting({ statusCode: 'REGISTERED', issueWorkDate: null })]}
        isError={false}
        describeItem={describeItem}
      />,
    );

    expect(screen.getByText(t.waitingStatus.REGISTERED)).toBeTruthy();
    expect(screen.queryByText(t.emptyTitle)).toBeNull();
  });

  it('투입 대기 LOT 과 출고 대기 자재가 같이 있으면 한 표에 함께 보인다', () => {
    render(
      <IssuedLotsBlock
        rows={[row()]}
        pendingIssues={[waiting()]}
        isError={false}
        describeItem={describeItem}
      />,
    );

    expect(screen.getByText('SYN-A-LOT1')).toBeTruthy();
    expect(screen.getByText(t.waitingStatus.WAITING)).toBeTruthy();
  });
});

describe('투입 대기 LOT 줄', () => {
  const t = messages.materialInputScan.issuedLots;

  it('넘겨받은 LOT 에 이관 표시를 단다', () => {
    render(
      <IssuedLotsBlock
        rows={[
          row({ transferredInQty: 120, issuedQty: 0 }),
          row({ lotId: 2, lotNo: 'SYN-A-LOT2' }),
        ]}
        isError={false}
        describeItem={String}
      />,
    );
    expect(screen.getAllByText(t.transferred)).toHaveLength(1);
  });

  it('일부만 투입한 수령 LOT 은 투입한 만큼 뺀 잔량을 보인다', () => {
    render(
      <IssuedLotsBlock
        rows={[]}
        receiptRows={[
          {
            key: 'lot-31',
            lotId: 31,
            lotNo: 'SYN-A-LOT31',
            itemId: 1,
            receipt: {
              lineId: 1,
              itemId: 1,
              itemCode: 'SYN-A',
              itemName: '합성 자재 A',
              lotId: 31,
              lotNo: 'SYN-A-LOT31',
              issuedQty: 100,
              receivedQty: 100,
              uomId: 1,
              status: 'matched',
            } as never,
          },
        ]}
        inputQtyOf={() => 30}
        isError={false}
        describeItem={String}
        describeUom={() => 'EA'}
      />,
    );
    expect(screen.getByText('70 EA')).toBeTruthy();
  });
});
