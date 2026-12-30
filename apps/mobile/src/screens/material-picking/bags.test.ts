import { describe, expect, it } from 'vitest';

import {
  bagGroupsOf,
  keepOpen,
  openBagsOf,
  pendingIssueKeysOf,
  scanBagOf,
  toBagIssueDraft,
  toUnpickDrafts,
  type PickedLot,
} from './bags';
import type { PickingLine, PickingOrder } from './picking';

const lot = (lotId: number, overrides: Partial<PickedLot> = {}): PickedLot => ({
  lotId,
  lotNo: `BOX|1000|261218|100019|0001-S${String(lotId)}`,
  qty: 25,
  issuedQty: 0,
  splitFromLot: { lotId: 1, lotNo: 'BOX|1000|261218|100019|0001' },
  locationId: 21,
  locationCode: 'A-01-03',
  locationAliasName: null,
  ...overrides,
});

const line = (pickingLineId: number, pickedLots: PickedLot[] = []): PickingLine => ({
  pickingLineId,
  pickingOrderId: 7,
  lineNo: pickingLineId,
  itemId: 31,
  lotId: 1,
  locationId: 21,
  plannedQty: 100,
  pickedQty: 75,
  uomId: 9,
  statusCode: 'ASSIGNED',
  recommended: true,
  pickedLots,
  lotRemainingQty: 925,
});

const order = { pickingOrderId: 7, pickingOrderNo: 'PK-7', warehouseId: 11 } as PickingOrder;

describe('봉지', () => {
  it('다 나간 봉지와 전송 대기 출고에 실린 봉지는 낼 봉지에서 뺀다', () => {
    const lines = [line(41, [lot(1), lot(2, { issuedQty: 25 }), lot(3)])];
    const pending = pendingIssueKeysOf(
      [
        {
          path: '/logistics/goods-issues',
          body: {
            sourceDocumentTypeCode: 'PICKING_ORDER',
            sourceDocumentId: 7,
            lines: [{ pickingLineId: 41, lotId: 3 }],
          },
        },
        {
          path: '/logistics/goods-issues',
          body: {
            sourceDocumentTypeCode: 'PICKING_ORDER',
            sourceDocumentId: 8,
            lines: [{ pickingLineId: 41, lotId: 1 }],
          },
        },
      ],
      7,
    );

    expect(openBagsOf(lines, pending).map((bag) => bag.lot.lotId)).toEqual([1]);
  });

  it('스캔 결과를 봉지, 이미 확인, 이미 출고, 박스 라벨, 다른 것으로 가른다', () => {
    const lines = [line(41, [lot(1), lot(2, { issuedQty: 25 })])];
    const open = openBagsOf(lines);
    const scanned = new Set([open[0]!.key]);

    expect(scanBagOf(lot(1).lotNo, lines, open, new Set()).kind).toBe('ok');
    expect(scanBagOf(lot(1).lotNo, lines, open, scanned).kind).toBe('again');
    expect(scanBagOf(lot(2).lotNo, lines, open, scanned).kind).toBe('issued');
    expect(scanBagOf('BOX|1000|261218|100019|0001', lines, open, scanned).kind).toBe('box');
    expect(scanBagOf('NOPE', lines, open, scanned).kind).toBe('other');
  });

  it('봉지로 나누지 않고 집힌 양이 있으면 박스 라벨로 그만큼 낸다', () => {
    const box = 'BOX|1000|261218|100019|0001';
    const lines = [line(41, [lot(1, { lotNo: box, qty: 40, splitFromLot: null }), lot(2)])];
    const open = openBagsOf(lines);
    const found = scanBagOf(box, lines, open, new Set());

    expect(found.kind).toBe('ok');
    expect(found.kind === 'ok' ? found.bags[0]?.qty : 0).toBe(40);
  });

  it('같은 LOT을 두 줄에서 집었으면 라벨 한 장으로 함께 확인한다', () => {
    const box = 'BOX|1000|261218|100019|0001';
    const whole = lot(1, { lotNo: box, splitFromLot: null });
    const lines = [line(41, [whole]), line(42, [whole])];
    const open = openBagsOf(lines);
    const found = scanBagOf(box, lines, open, new Set([open[0]!.key]));

    expect(found.kind === 'ok' ? found.bags : []).toEqual(open);
    expect(scanBagOf(box, lines, open, new Set(open.map((bag) => bag.key))).kind).toBe('again');
  });

  it('출고는 등록과 전기를 한 요청으로 보내고, 묶음일 때만 bundled 를 싣는다', () => {
    const bags = openBagsOf([line(41, [lot(1)])]);
    const bodyOf = (bundled: boolean) =>
      toBagIssueDraft(order, bags, 'PRODUCTION', 'b', new Date(), '100027', bundled).body;

    expect(bodyOf(false)).toMatchObject({
      issueTypeCode: 'PRODUCTION',
      sourceDocumentTypeCode: 'PICKING_ORDER',
      sourceDocumentId: 7,
      sourceWarehouseId: 11,
      postImmediately: true,
      sendToErp: true,
    });
    expect(bodyOf(false)).not.toHaveProperty('bundled');
    expect(bodyOf(false)).not.toHaveProperty('destinationWarehouseId');
    expect(bodyOf(true)).toMatchObject({ bundled: true });
  });

  it('출고 줄은 봉지 하나에 한 줄, 봉지 수량 전량과 봉지 위치를 싣는다', () => {
    const bags = openBagsOf([line(41, [lot(1), lot(2, { qty: 10, locationId: 22 })])]);
    const draft = toBagIssueDraft(order, bags, 'PRODUCTION', 'b', new Date(), '100027');

    expect((draft.body as { lines: unknown[] }).lines).toEqual([
      { pickingLineId: 41, itemId: 31, lotId: 1, issueQty: 25, uomId: 9, sourceLocationId: 21 },
      { pickingLineId: 41, itemId: 31, lotId: 2, issueQty: 10, uomId: 9, sourceLocationId: 22 },
    ]);
  });

  it('봉지 빼기는 라인마다 한 건으로 보낸다', () => {
    const bags = openBagsOf([line(41, [lot(1), lot(2)]), line(42, [lot(3)])]);
    const drafts = toUnpickDrafts(order, bags, 'b', new Date('2026-12-21T03:00:00Z'), '100027');

    expect(bagGroupsOf(bags)).toHaveLength(2);
    expect(drafts.map((draft) => draft.path)).toEqual([
      '/logistics/picking-orders/7/lines/41:unpick-lots',
      '/logistics/picking-orders/7/lines/42:unpick-lots',
    ]);
    expect(drafts.map((draft) => (draft.body as { lotIds: number[] }).lotIds)).toEqual([
      [1, 2],
      [3],
    ]);
  });

  it('출고 직전에 사라진 봉지는 확인에서 뺀다', () => {
    const before = openBagsOf([line(41, [lot(1), lot(2)])]);
    const after = openBagsOf([line(41, [lot(2)])]);

    expect(keepOpen(new Set(before.map((bag) => bag.key)), after)).toEqual({
      kept: new Set([after[0]!.key]),
      gone: [before[0]!.key],
    });
  });
});
