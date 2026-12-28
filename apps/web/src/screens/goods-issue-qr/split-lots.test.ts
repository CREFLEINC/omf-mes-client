import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { demandWorkOrder, FAILED_ISSUE, PRINTED_ISSUE, splitLot } from './split-fixtures';
import {
  comparePrintOrder,
  isServerReasoned,
  isUnprinted,
  issuedRangeOf,
  matchesSplitLot,
  needsReissueReason,
  nextIssueSeq,
  familyKey,
  packageGroupNotes,
  siblingIds,
  sortForPrint,
  sourceOf,
  toIssueFields,
  toLabelLot,
  toRemainingFields,
} from './split-lots';

describe('분할 LOT 판정 (008 P-01-02)', () => {
  it('US2-1 · US2-3 발행 기록이 없거나 마지막 인쇄가 실패면 미발행이다 — PENDING 은 찍은 것으로 본다', () => {
    expect(isUnprinted(splitLot())).toBe(true);
    expect(isUnprinted(splitLot({ labelIssue: FAILED_ISSUE }))).toBe(true);
    expect(isUnprinted(splitLot({ labelIssue: PRINTED_ISSUE }))).toBe(false);
    expect(
      isUnprinted(splitLot({ labelIssue: { ...PRINTED_ISSUE, lastPrintOutcomeCode: 'PENDING' } })),
    ).toBe(false);
  });

  it('US2-4 발행 기록이 한 번이라도 있으면 재발행 사유가 필요하다(인쇄 실패 포함)', () => {
    expect(needsReissueReason(splitLot())).toBe(false);
    expect(needsReissueReason(splitLot({ labelIssue: FAILED_ISSUE }))).toBe(true);
    expect(needsReissueReason(splitLot({ labelIssue: PRINTED_ISSUE }))).toBe(true);
    expect(nextIssueSeq(splitLot())).toBe(1);
    expect(nextIssueSeq(splitLot({ labelIssue: { ...PRINTED_ISSUE, lastIssueSeq: 2 } }))).toBe(3);
  });

  it('찾기는 분할 LOT·원래 LOT 번호, 출고번호, 품목코드·품명을 본다', () => {
    const lot = splitLot();

    expect(matchesSplitLot(lot, '')).toBe(true);
    expect(matchesSplitLot(lot, lot.lotNo)).toBe(true);
    expect(matchesSplitLot(lot, lot.parentLot!.lotNo)).toBe(true);
    expect(matchesSplitLot(lot, 'gi-syn-0003')).toBe(true);
    expect(matchesSplitLot(lot, 'syn-item-a')).toBe(true);
    expect(matchesSplitLot(lot, '하우징')).toBe(true);
    expect(matchesSplitLot(lot, 'OTHER')).toBe(false);
  });

  it('US2-2 라벨 면 값 — 수량은 분할 수량이고, 공급사는 창고에 남는 LOT 에만 싣는다', () => {
    expect(toLabelLot(splitLot())).toEqual({
      itemCode: 'SYN-ITEM-A',
      itemName: '합성 커넥터 하우징',
      lotNo: 'SYN-ITEM-A|300|261117|100330|0001-S1',
      lotQty: 300,
      uomCode: 'EA',
      supplierCode: null,
      supplierName: null,
      package: null,
      lineCodes: [],
    });
    expect(toLabelLot(splitLot({ rowKind: 'REMAINING_PARENT' }))).toMatchObject({
      supplierCode: '100330',
      supplierName: '합성 공급사',
    });
  });

  it('라벨에 찍을 생산라인은 자재를 쓸 W/O 의 생산라인을 거듭 없이 받은 순서로 싣는다', () => {
    const first = demandWorkOrder(1, 'WC910');
    const lot = splitLot({
      demandWorkOrders: [
        first,
        { ...demandWorkOrder(2, 'WC910'), productionLine: first.productionLine },
        demandWorkOrder(3, null),
        demandWorkOrder(4, 'INJ-03'),
      ],
    });

    expect(toIssueFields(lot, 1).lineCodes).toEqual(['WC910', 'INJ-03']);
    expect(toLabelLot(lot).lineCodes).toEqual(['합성 WC910', '합성 INJ-03']);
    expect(toIssueFields(splitLot(), 1).lineCodes).toEqual([]);
  });

  it('찍음 보기의 출고일 범위는 공장 날짜 오늘까지다', () => {
    const now = new Date('2026-11-17T01:00:00Z');

    expect(issuedRangeOf('today', now)).toEqual({
      issuedFrom: '2026-11-17',
      issuedTo: '2026-11-17',
    });
    expect(issuedRangeOf('week', now)).toEqual({
      issuedFrom: '2026-11-11',
      issuedTo: '2026-11-17',
    });
    expect(issuedRangeOf('month', now)).toEqual({
      issuedFrom: '2026-10-19',
      issuedTo: '2026-11-17',
    });
  });

  describe('#407 남은 원래 LOT', () => {
    const remain = splitLot({
      rowKind: 'REMAINING_PARENT',
      lotId: 7100,
      lotNo: 'SYN-ITEM-A|1000|261117|100330|0001',
      qty: 700,
      parentLot: null,
      destination: null,
      labelIssue: { ...PRINTED_ISSUE, lastIssuedAt: '2026-11-10T00:00:00Z' },
    });

    it('마지막 라벨이 분할보다 앞서면 서버가 사유(LOT 분리)를 붙여 사유를 묻지 않는다', () => {
      expect(isServerReasoned(remain)).toBe(true);
      expect(needsReissueReason(remain)).toBe(false);
    });

    it('인쇄 실패 뒤(마지막 발행이 분할 뒤)에는 사람이 사유를 고른다', () => {
      const failed = {
        ...remain,
        labelIssue: { ...FAILED_ISSUE, lastIssuedAt: '2026-11-17T02:00:00Z' },
      };

      expect(isServerReasoned(failed)).toBe(false);
      expect(needsReissueReason(failed)).toBe(true);
    });

    it('분할 줄과 따로 골라지고, 함께 찍으면 차례는 분할 LOT 다음이다', () => {
      const split = splitLot();
      const other = splitLot({
        lotId: 9,
        parentLot: { lotId: 7099, lotNo: 'SYN-ITEM-B|500|261117|100330|0001' },
        goodsIssue: {
          goodsIssueId: 7501,
          goodsIssueNo: 'GI-SYN-0003',
          goodsIssueLineId: 7602,
          lineNo: 1,
        },
      });

      expect(siblingIds([split, remain, other], remain)).toEqual([remain.lotId]);
      expect(siblingIds([split, remain, other], split)).toEqual([split.lotId]);
      expect([remain, split].sort(comparePrintOrder).map((lot) => lot.lotId)).toEqual([
        split.lotId,
        remain.lotId,
      ]);
      expect(toLabelLot(remain).lotQty).toBe(700);
    });
  });
});

describe('발행 순서', () => {
  const lot = (lotId: number, itemId: number, splitAt: string) =>
    splitLot({
      lotId,
      item: { itemId, itemCode: `SYN-ITEM-${String(itemId)}`, itemName: `품목 ${String(itemId)}` },
      splitAt,
    });

  it('품목이 섞여 있으면 처음 나온 품목 차례로 같은 품목끼리 붙여 찍는다', () => {
    const lots = [
      lot(6, 37, '2026-11-17T01:06:00Z'),
      lot(1, 37, '2026-11-17T01:01:00Z'),
      lot(5, 22, '2026-11-17T01:05:00Z'),
      lot(3, 38, '2026-11-17T01:03:00Z'),
      lot(2, 37, '2026-11-17T01:02:00Z'),
      lot(4, 38, '2026-11-17T01:04:00Z'),
    ];

    expect(sortForPrint(lots).map((each) => each.lotId)).toEqual([1, 2, 6, 3, 4, 5]);
  });

  it('한 품목만 있으면 지금 차례와 같다', () => {
    const lots = [
      lot(3, 37, '2026-11-17T01:03:00Z'),
      lot(1, 37, '2026-11-17T01:01:00Z'),
      lot(2, 37, '2026-11-17T01:02:00Z'),
    ];

    expect(sortForPrint(lots)).toEqual([...lots].sort(comparePrintOrder));
  });
});

describe('소포장 묶음', () => {
  const piece = (lotId: number, qty: number, goodsIssueId = 7701) =>
    splitLot({
      lotId,
      qty,
      goodsIssue: {
        goodsIssueId,
        goodsIssueNo: `GI-SYN-${String(goodsIssueId)}`,
        goodsIssueLineId: 7800 + lotId,
        lineNo: lotId,
      },
    });
  const remainOf = (goodsIssueId: number) =>
    splitLot({
      rowKind: 'REMAINING_PARENT',
      lotId: 7100,
      parentLot: null,
      goodsIssue: {
        goodsIssueId,
        goodsIssueNo: `GI-SYN-${String(goodsIssueId)}`,
        goodsIssueLineId: 7899,
        lineNo: 9,
      },
    });

  it('같은 출고·같은 원래 LOT 의 소포장 LOT 은 하나를 고르면 함께 골라지고, 남은 원래 LOT 은 따로 고른다', () => {
    const lots = [
      piece(1, 100),
      piece(2, 100),
      piece(3, 50),
      remainOf(7701),
      splitLot({ lotId: 9 }),
    ];

    expect(siblingIds(lots, piece(2, 100))).toEqual([1, 2, 3]);
    expect(siblingIds(lots, remainOf(7701))).toEqual([7100]);
  });

  it('같은 원래 LOT 이라도 다른 출고의 조각·남은 원래 LOT 과는 묶이지 않는다', () => {
    const lots = [piece(1, 100), piece(2, 100, 7702), remainOf(7702)];

    expect(siblingIds(lots, piece(1, 100))).toEqual([1]);
    expect(siblingIds(lots, remainOf(7702))).toEqual([7100]);
  });

  it('묶음 안내는 목록 전체로 센다 — 나머지가 있으면 함께', () => {
    const notes = packageGroupNotes(
      [piece(1, 100), piece(2, 100), piece(3, 50), splitLot({ lotId: 9 })],
      String,
    );

    expect([...notes.keys()]).toEqual([familyKey(piece(1, 100))]);
    expect(notes.get(familyKey(piece(1, 100)))).toBe(
      messages.packageFit.labelGroup('100', 2, '50', 'EA'),
    );
  });

  it('나머지가 없으면 소포장 안내만', () => {
    expect(
      packageGroupNotes([piece(1, 100), piece(2, 100)], String).get(familyKey(piece(1, 100))),
    ).toBe(messages.packageFit.labelGroup('100', 2, null, 'EA'));
  });

  it('소포장 크기가 아닌 조각이 둘 이상이면 봉지 크기를 지어내지 않고 안내하지 않는다', () => {
    expect(packageGroupNotes([piece(1, 100), piece(2, 60), piece(3, 40)], String).size).toBe(0);
    expect(packageGroupNotes([piece(1, 300), piece(2, 200)], String).size).toBe(0);
  });
});

describe('피킹 때 나눈 봉지', () => {
  const picking = (lineId: number, lineNo: number) => ({
    pickingOrderId: 8801,
    pickingOrderNo: 'PK-SYN-0012',
    pickingLineId: lineId,
    lineNo,
  });
  const bag = (lotId: number, parentId: number, lineId: number, splitAt: string) =>
    splitLot({
      lotId,
      lotNo: `SYN-ITEM-A|25|261218|100330|${String(parentId)}-S${String(lotId)}`,
      parentLot: { lotId: parentId, lotNo: `SYN-ITEM-A|1000|261218|100330|${String(parentId)}` },
      goodsIssue: null,
      pickingOrder: picking(lineId, lineId - 8900),
      splitAt,
      qty: 25,
    });
  const rest = (parentId: number, lineId: number, splitAt: string) =>
    splitLot({
      rowKind: 'REMAINING_PARENT',
      lotId: parentId,
      lotNo: `SYN-ITEM-A|1000|261218|100330|${String(parentId)}`,
      parentLot: null,
      goodsIssue: null,
      destination: null,
      pickingOrder: picking(lineId, lineId - 8900),
      location: { locationId: 41, locationCode: 'A-01-04', aliasName: null },
      splitAt,
      qty: 800,
    });

  it('출고 전 봉지는 피킹 지시 번호와 라인으로 보이고, 찾기도 된다', () => {
    const one = bag(1, 7001, 8901, '2026-12-21T05:00:00Z');

    expect(sourceOf(one)).toEqual({ kind: 'picking', no: 'PK-SYN-0012', lineNo: 1 });
    expect(sourceOf(splitLot())).toEqual({ kind: 'issue', no: 'GI-SYN-0003', lineNo: 1 });
    expect(sourceOf(splitLot({ goodsIssue: null, pickingOrder: null }))).toBeNull();
    expect(matchesSplitLot(one, 'pk-syn-0012')).toBe(true);
  });

  it('같은 박스의 봉지는 함께 골라지고, 출력은 박스마다 봉지 다음 잔량이다', () => {
    const boxA = [
      bag(1, 7001, 8901, '2026-12-21T05:00:00Z'),
      bag(2, 7001, 8901, '2026-12-21T05:00:00Z'),
    ];
    const boxB = [
      bag(3, 7002, 8902, '2026-12-21T05:03:00Z'),
      bag(4, 7002, 8902, '2026-12-21T05:03:00Z'),
    ];
    const restB = rest(7002, 8902, '2026-12-21T05:03:00Z');
    const all = [restB, ...boxB, ...boxA];

    expect(siblingIds(all, boxA[0]!)).toEqual([1, 2]);
    expect(familyKey(boxA[0]!)).not.toBe(familyKey(boxB[0]!));
    expect(sortForPrint(all).map((lot) => lot.lotId)).toEqual([1, 2, 3, 4, 7002]);
  });

  it('잔량 라벨에 선반 위치를 넘긴다', () => {
    const restB = rest(7002, 8902, '2026-12-21T05:03:00Z');

    expect(toRemainingFields(restB, 1).locationCode).toBe('A-01-04');
    expect(toRemainingFields(splitLot({ rowKind: 'REMAINING_PARENT' }), 1).locationCode).toBeNull();
    expect(
      toRemainingFields(
        { ...restB, location: { locationId: 41, locationCode: 'A-01-04', aliasName: 'A1.1' } },
        1,
      ),
    ).toMatchObject({ locationCode: 'A-01-04', locationAliasName: 'A1.1' });
  });
});
