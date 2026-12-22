import { describe, expect, it } from 'vitest';

import type { MaterialRow } from './material-rows';
import { toNeedRows, type NeedSources } from './needs';
import type { IssuedLotRow, ItemRequirement, PendingIssueRow } from './queries';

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

const required = (extra: Partial<ItemRequirement> = {}): ItemRequirement => ({
  itemId: 1,
  itemCode: 'SYN-A',
  itemName: '합성 자재 A',
  requiredQty: 20,
  uomId: 1,
  uomCode: 'KG',
  ...extra,
});

const needsOf = (
  sources: Partial<Omit<NeedSources, 'recordedOf' | 'isRecorded'>>,
  recorded: Readonly<Record<number, { qty: number; uom: string }>> = {},
) =>
  toNeedRows({
    issuedLots: [],
    pendingIssues: [],
    requirements: [],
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

  it('출고가 소요보다 많아도 소요만큼 투입했으면 잔량이 0 이고 끝난 품목이다', () => {
    expect(
      needsOf(
        { issuedLots: [issued()], requirements: [required()] },
        { 1: { qty: 20, uom: 'KG' } },
      )[0],
    ).toMatchObject({
      basis: 'required',
      given: { kind: 'sum', qty: 20, uom: 'KG' },
      left: { kind: 'sum', qty: 0, uom: 'KG' },
      isOpen: false,
    });
  });

  it('출고된 LOT 을 모두 투입했어도 소요보다 적으면 덜 끝난 품목이다', () => {
    expect(
      needsOf(
        { issuedLots: [issued({ issuedQty: 15, remainingQty: 15 })], requirements: [required()] },
        { 1: { qty: 15, uom: 'KG' } },
      )[0],
    ).toMatchObject({ left: { kind: 'sum', qty: 5, uom: 'KG' }, isOpen: true });
  });

  it('출고되지 않은 품목도 소요가 있으면 줄로 보인다', () => {
    expect(needsOf({ requirements: [required({ itemId: 9, itemCode: 'SYN-9' })] })).toMatchObject([
      {
        itemCode: 'SYN-9',
        given: { kind: 'sum', qty: 20 },
        used: { kind: 'sum', qty: 0 },
        left: { kind: 'sum', qty: 20 },
        isOpen: true,
        isIssueWaiting: false,
      },
    ]);
  });

  it('소요를 재고 단위로 바꾸지 못한 품목은 출고 기준으로 보인다', () => {
    expect(
      needsOf(
        { issuedLots: [issued()], requirements: [required({ requiredQty: null })] },
        { 1: { qty: 10, uom: 'KG' } },
      )[0],
    ).toMatchObject({
      basis: 'issued',
      given: { kind: 'sum', qty: 25 },
      left: { kind: 'sum', qty: 15 },
    });
  });

  it('소요가 여섯 자리 소수여도 재고 단위 자릿수로 맞춰 남은 끝수 때문에 덜 끝나지 않는다', () => {
    const requirements = [required({ requiredQty: 83.333333 })];

    expect(needsOf({ requirements })[0]?.given).toMatchObject({ qty: 83.333 });
    expect(
      needsOf(
        { issuedLots: [issued({ issuedQty: 100, remainingQty: 100 })], requirements },
        { 1: { qty: 83.333, uom: 'KG' } },
      )[0],
    ).toMatchObject({ left: { qty: 0 }, isOpen: false });
  });

  it('소요와 투입의 단위가 다르면 빼지 않는다', () => {
    expect(
      needsOf(
        { requirements: [required()], issuedLots: [issued()] },
        { 1: { qty: 3, uom: 'EA' } },
      )[0]?.left,
    ).toEqual({ kind: 'mixed' });
  });
});
