import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  IssuedLotsBlock,
  isAdminHandled,
  mergeInboundGroups,
  pendingIssuedLots,
} from './issued-lots';
import type { InboundGroupRow, IssuedLotRow, PendingIssueRow } from './queries';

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

describe('투입 가능 재고 구획', () => {
  const t = messages.materialInputScan.issuedLots;
  const describeItem = (itemId: number): string => `ITEM-${String(itemId)}`;
  const itemLabelOf = (itemId: number) => ({ code: `ITEM-${String(itemId)}`, name: '' });
  const group = (extra: Partial<InboundGroupRow> = {}): InboundGroupRow => ({
    itemId: 1,
    receivedDate: '2026-12-16',
    remainingQty: 300,
    uomCode: 'EA',
    lotCount: 1,
    ...extra,
  });
  const show = (
    inboundGroups: readonly InboundGroupRow[],
    rows: readonly IssuedLotRow[] = [row()],
    pendingIssues: readonly PendingIssueRow[] = [],
  ) =>
    render(
      <IssuedLotsBlock
        rows={rows}
        inboundGroups={inboundGroups}
        pendingIssues={pendingIssues}
        isError={false}
        describeItem={describeItem}
        itemLabelOf={itemLabelOf}
      />,
    );

  it('같은 품목 · 같은 입하일 묶음은 한 줄로 합치고 순서를 지킨다', () => {
    expect(
      mergeInboundGroups([
        group({ inboundLotNo: 'IL-1', remainingQty: 0.1 }),
        group({ inboundLotNo: 'IL-2', remainingQty: 0.2, lotCount: 3 }),
        group({ receivedDate: '2026-12-21' }),
      ]).map((one) => [one.receivedDate, one.remainingQty, one.lotCount]),
    ).toEqual([
      ['2026-12-16', 0.3, 4],
      ['2026-12-21', 300, 1],
    ]);
  });

  it('유효기한이 다르면 합치지 않고 유효기한을 보인다', () => {
    show([group({ expiryDate: '2027-01-10' }), group({ expiryDate: '2027-02-10' })]);

    expect(screen.getByText(t.expiry('2027-01-10'))).toBeTruthy();
    expect(screen.getByText(t.expiry('2027-02-10'))).toBeTruthy();
  });

  it('입하일 · LOT 수 · 재고 수량을 보이고 LOT 번호는 보이지 않는다', () => {
    show([group({ remainingQty: 4800, lotCount: 16 })]);

    expect(screen.getByRole('table', { name: t.groupTitle })).toBeTruthy();
    expect(screen.getByText('2026-12-16')).toBeTruthy();
    expect(screen.getByText('16')).toBeTruthy();
    expect(screen.getByText('4,800 EA')).toBeTruthy();
    expect(screen.queryByText('SYN-A-LOT1')).toBeNull();
  });

  it('묶음에 없는 품목의 안 쓴 LOT 은 번호 없이 수량만 남긴다', () => {
    show([group({ itemId: 2 })], [row({ remainingQty: 80 })]);

    expect(screen.getByText('80 EA')).toBeTruthy();
    expect(screen.queryByText('SYN-A-LOT1')).toBeNull();
  });

  it('재고가 없으면 투입 완료라고 하지 않는다', () => {
    show([], [row({ inputState: 'SCANNED' })]);

    expect(screen.getByText(t.groupEmpty)).toBeTruthy();
    expect(screen.queryByText(t.emptyTitle)).toBeNull();
  });

  it('출고 대기 자재는 재고로 보이지 않게 행에서 빼고 건수만 알린다', () => {
    show([group()], [row()], [waiting()]);

    expect(screen.getByText(t.waitingCount(1))).toBeTruthy();
    expect(screen.queryByText(t.waitingStatus.WAITING)).toBeNull();
    expect(screen.queryByText('SYN-SUB')).toBeNull();
  });

  it('출고 대기만 있고 재고가 없으면 투입 가능한 재고가 없다고 알린다', () => {
    show([], [], [waiting()]);

    expect(screen.getByText(t.groupEmpty)).toBeTruthy();
    expect(screen.getByText(t.waitingCount(1))).toBeTruthy();
  });
});
