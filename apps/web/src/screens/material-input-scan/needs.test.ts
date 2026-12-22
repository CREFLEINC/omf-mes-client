import { describe, expect, it } from 'vitest';

import type { MaterialRow } from './material-rows';
import { toNeedRows, type NeedSources } from './needs';
import type { IssuedLotRow, PendingIssueRow } from './queries';

const issued = (extra: Partial<IssuedLotRow> = {}): IssuedLotRow => ({
  lotId: 1,
  lotNo: 'SYN-A-LOT1',
  itemId: 1,
  itemCode: 'SYN-A',
  itemName: '합성 자재 A',
  lotTypeCode: 'MATERIAL',
  uomId: 1,
  uomCode: 'KG',
  issuedQty: 25,
  fieldReturnQty: 0,
  warehouseReturnQty: 0,
  returnedQty: 0,
  scrappedQty: 0,
  filledQty: 0,
  transferredInQty: 0,
  transferredOutQty: 0,
  purgedQty: 0,
  remainingQty: 25,
  inputState: 'NONE',
  inputRequired: true,
  ...extra,
});

const waiting = (itemId: number): PendingIssueRow => ({
  materialIssueRequestId: 61,
  materialIssueRequestNo: 'SYN-MIR-1',
  statusCode: 'WAITING',
  issueWorkDate: null,
  itemId,
  itemCode: `SYN-${String(itemId)}`,
  itemName: '합성 부자재',
  requestedQty: 300,
  issuedQty: 0,
  remainingQty: 300,
  uomId: 1,
  uomCode: 'EA',
});

const needsOf = (
  sources: Partial<Omit<NeedSources, 'recordedOf' | 'isRecorded'>>,
  recorded: Readonly<Record<number, { qty: number; uom: string }>> = {},
) =>
  toNeedRows({
    issuedLots: [],
    pendingIssues: [],
    rows: [],
    uomOf: () => 'KG',
    labelOf: (row: MaterialRow) => ({ code: `ITEM-${String(row.itemId)}`, name: '합성 품목' }),
    ...sources,
    isRecorded: (lotId) => recorded[lotId] !== undefined,
    recordedOf: (lotId) => recorded[lotId] ?? null,
  });

describe('투입할 자재', () => {
  it('같은 품목 LOT 을 한 줄로 더하고 출고 − 투입을 잔량으로 보인다', () => {
    const [row, ...rest] = needsOf(
      { issuedLots: [issued(), issued({ lotId: 2, inputState: 'SCANNED' })] },
      { 2: { qty: 10, uom: 'KG' } },
    );

    expect(rest).toHaveLength(0);
    expect(row).toMatchObject({
      itemCode: 'SYN-A',
      given: { kind: 'sum', qty: 50, uom: 'KG' },
      used: { kind: 'sum', qty: 10, uom: 'KG' },
      left: { kind: 'sum', qty: 40, uom: 'KG' },
      isOpen: true,
    });
  });

  it('아직 투입하지 않았으면 투입을 0 으로 보인다', () => {
    expect(needsOf({ issuedLots: [issued()] })[0]?.used).toMatchObject({ kind: 'sum', qty: 0 });
  });

  it('LOT 을 모두 투입한 품목은 덜 끝난 품목 아래로 간다', () => {
    const rows = needsOf(
      { issuedLots: [issued(), issued({ lotId: 2, itemId: 2, itemCode: 'SYN-B' })] },
      { 1: { qty: 25, uom: 'KG' } },
    );

    expect(rows.map((row) => [row.itemCode, row.isOpen])).toEqual([
      ['SYN-B', true],
      ['SYN-A', false],
    ]);
  });

  it('출고 대기 자재는 LOT 이 없어도 줄로 보인다', () => {
    expect(needsOf({ pendingIssues: [waiting(5)] })[0]).toMatchObject({
      itemCode: 'SYN-5',
      isOpen: true,
      isIssueWaiting: true,
    });
  });

  it('출고보다 많이 투입해도 잔량을 음수로 보이지 않고, 단위가 다르면 더하지 않는다', () => {
    expect(
      needsOf({ issuedLots: [issued()] }, { 1: { qty: 30, uom: 'KG' } })[0]?.left,
    ).toMatchObject({ kind: 'sum', qty: 0 });
    expect(needsOf({ issuedLots: [issued()] }, { 1: { qty: 30, uom: 'EA' } })[0]?.left).toEqual({
      kind: 'mixed',
    });
  });
});
