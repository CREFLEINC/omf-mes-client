import type { MaterialLotPurchaseOrderLine } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import {
  canEnterLineQty,
  lineIssuableQtyOf,
  lineIssueOf,
  pickLotsFor,
  trimBodyOf,
} from './line-qty';
import { labelLot } from './test-lots';

const line = (over: Partial<MaterialLotPurchaseOrderLine> = {}): MaterialLotPurchaseOrderLine => ({
  purchaseOrderLineId: 1,
  lineNo: 1,
  item: { itemId: 1, code: 'SYN-ITEM-01', name: '합성 품목 가', baseUomCode: 'EA' },
  uomCode: 'EA',
  orderedQty: 1050,
  receivedQty: 0,
  remainingQty: 1050,
  unprintedCount: 1,
  creatableCount: 10,
  printedCount: 0,
  printableQty: 1050,
  defaultsStatus: 'OK',
  lotDefaults: {
    lotQty: 100,
    packageUomId: null,
    packageUomCode: null,
    packageCount: null,
  },
  inspectionRequired: false,
  lastIssuedAt: null,
  shortageQty: 0,
  shortageDate: null,
  ...over,
});

const lots = (...qtys: number[]) =>
  qtys.map((lotQty, index) => labelLot(index + 1, { lotQty, labelQty: lotQty }));

describe('이번 수량', () => {
  it('비우면 미출력 전부, 넣으면 필요한 매수, 넘으면 0매다', () => {
    expect(lineIssueOf(line(), undefined)).toEqual({ qty: null, sheets: 11, isOver: false });
    expect(lineIssueOf(line(), '250')).toEqual({ qty: 250, sheets: 3, isOver: false });
    expect(lineIssueOf(line(), '1050')).toEqual({ qty: 1050, sheets: 11, isOver: false });
    expect(lineIssueOf(line(), '1051')).toEqual({ qty: 1051, sheets: 0, isOver: true });
    expect(lineIssueOf(line(), '0').sheets).toBe(0);
  });

  it('이미 출력한 만큼은 넣을 수 없다', () => {
    const half = line({
      unprintedCount: 0,
      creatableCount: 5,
      printedCount: 6,
      printableQty: 450,
    });

    expect(lineIssueOf(half, '450')).toEqual({ qty: 450, sheets: 5, isOver: false });
    expect(lineIssueOf(half, '451').isOver).toBe(true);
  });

  it('서버가 미출력 수량을 주지 않으면 매수와 LOT 수량으로 계산한다', () => {
    const { printableQty: _, ...old } = line({
      unprintedCount: 0,
      creatableCount: 5,
      printedCount: 6,
    });

    expect(lineIssuableQtyOf(old as MaterialLotPurchaseOrderLine)).toBe(500);
  });

  it('LOT 기본 수량이 없는 품목은 LOT 이 하나일 때만 넣는다', () => {
    const none = { defaultsStatus: 'NO_DEFAULT', lotDefaults: null } as const;

    expect(canEnterLineQty(line({ ...none, unprintedCount: 0, creatableCount: 1 }))).toBe(true);
    expect(canEnterLineQty(line({ ...none, unprintedCount: 3, creatableCount: 0 }))).toBe(false);
    expect(canEnterLineQty(line({ uomCode: 'KG' }))).toBe(false);
  });
});

describe('발행할 LOT 고르기', () => {
  it('수량에 맞는 LOT 이 있으면 고치지 않고, 없으면 큰 LOT 하나를 줄인다', () => {
    const exact = pickLotsFor(lots(100, 100, 50), 150);
    expect(exact.whole.map((lot) => lot.lotId)).toEqual([1, 3]);
    expect(exact.trim).toBeNull();

    const trimmed = pickLotsFor(lots(100, 100, 100), 150);
    expect(trimmed.whole.map((lot) => lot.lotId)).toEqual([1]);
    expect(trimmed.trim?.lotId).toBe(2);
    expect(trimmed.rest).toBe(50);
  });

  it('LOT 이 모자라면 남는 수량을 알린다', () => {
    expect(pickLotsFor(lots(100), 150)).toMatchObject({ trim: null, rest: 50 });
  });

  it('줄인 LOT 의 포장은 봉지 단위로 떨어질 때만 남긴다', () => {
    const pack = {
      uomId: 7,
      uomCode: 'BAG',
      uomName: 'BAG',
      count: 10,
      qtyPerPackage: 10,
    };

    expect(trimBodyOf({ package: pack }, 50).package).toEqual({
      uomId: 7,
      count: 5,
      qtyPerPackage: 10,
    });
    expect(trimBodyOf({ package: pack }, 5).package).toEqual({
      uomId: 7,
      count: 1,
      qtyPerPackage: 5,
    });
    expect(trimBodyOf({ package: pack }, 55).package).toBeNull();
    expect(trimBodyOf({ package: null }, 55).package).toBeNull();
  });
});
