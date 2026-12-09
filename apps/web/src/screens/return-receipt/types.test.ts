import { describe, expect, it } from 'vitest';

import { lotFixture, shipmentFixture } from './fixtures';
import {
  formatDate,
  formatQty,
  toLotLineSource,
  toReturnLineSources,
  toShipmentHead,
  toShipmentRow,
} from './types';

describe('toShipmentRow — 한 칸에 값 하나', () => {
  it('첫 품목코드 · 나머지 품목 수 · LOT 수 · 출하 수량을 든다', () => {
    const row = toShipmentRow(shipmentFixture());

    expect(row.shippedAtText).toBe('2026-08-28');
    expect(row).toMatchObject({
      firstItemCode: 'SYN-FG-1',
      otherItemCount: 0,
      lotCount: 2,
      shippedQty: 300,
      customerName: null,
    });
  });

  it('품목이 여럿이면 첫 코드와 나머지 수다 — 같은 품목의 라인은 한 번만 센다', () => {
    const base = shipmentFixture();
    const line = base.lines?.[0];
    if (line === undefined) throw new Error('받침에 라인이 없다');
    const other = {
      ...line,
      shipmentLineId: 9913,
      itemId: 2004,
      shippedQty: 50,
      allocations: (line.allocations ?? []).slice(0, 1).map((allocation) => ({
        ...allocation,
        shipmentLotAllocationId: 9929,
        itemId: 2004,
        itemCode: 'SYN-FG-2',
      })),
    };
    const row = toShipmentRow(shipmentFixture({ lines: [line, { ...line }, other] }));

    expect(row.firstItemCode).toBe('SYN-FG-1');
    expect(row.otherItemCount).toBe(1);
    expect(row.lotCount).toBe(5);
    expect(row.shippedQty).toBe(650);
  });

  /* 목록 응답에 라인이 없으면 「없다」가 아니라 «모른다»다 — 0 으로 접지 않는다. */
  it('라인이 없으면 품목 · LOT 수 · 수량 모두 null 이다', () => {
    const row = toShipmentRow(shipmentFixture({ lines: undefined }));

    expect(row.firstItemCode).toBeNull();
    expect(row.lotCount).toBeNull();
    expect(row.shippedQty).toBeNull();
  });

  it('배분이 빠진 라인이 하나라도 있으면 LOT 수는 모른다 — 품목은 번호로 적는다', () => {
    const shipment = shipmentFixture();
    const line = shipment.lines?.[0];
    const row = toShipmentRow(
      shipmentFixture({ lines: line === undefined ? [] : [{ ...line, allocations: undefined }] }),
    );

    expect(row.firstItemCode).toBe('2003');
    expect(row.lotCount).toBeNull();
    expect(row.shippedQty).toBe(300);
  });

  it('고객이 오면 이름을 든다', () => {
    const row = toShipmentRow(
      shipmentFixture({
        customer: { partnerId: 1, partnerCode: 'SYN-C-1', partnerName: '합성 고객' },
      }),
    );

    expect(row.customerName).toBe('합성 고객');
  });
});

describe('toShipmentHead — 상세 머리 표', () => {
  it('출고 창고 번호 · LOT 수 · 출하 수량을 든다. 안 온 값은 null 이다', () => {
    const head = toShipmentHead(shipmentFixture());

    expect(head).toMatchObject({
      shipmentNo: 'SH-TEST-0455',
      shippedAtText: '2026-08-28',
      statusCode: 'SHIPPED',
      customer: null,
      salesOrderNo: null,
      shipmentRequestNo: null,
      sourceWarehouses: [],
      sourceWarehouseId: 1002,
      lotCount: 2,
      shipped: { qty: 300, uomId: 7001 },
    });
  });

  it('고객과 출고 창고가 오면 코드와 이름을 든다', () => {
    const head = toShipmentHead(
      shipmentFixture({
        customer: { partnerId: 1, partnerCode: 'SYN-C-1', partnerName: '합성 고객' },
        warehouses: [
          {
            warehouseId: 1002,
            warehouseCode: 'SYN-WH-2',
            warehouseName: '합성 완제품창고',
            goodsIssueNos: [],
            qty: 300,
            locations: [],
          },
        ],
      }),
    );

    expect(head.customer).toMatchObject({ partnerCode: 'SYN-C-1', partnerName: '합성 고객' });
    expect(head.sourceWarehouses).toEqual([
      { warehouseCode: 'SYN-WH-2', warehouseName: '합성 완제품창고' },
    ]);
  });
});

describe('formatQty', () => {
  it('천 단위 쉼표를 찍고, 값이 없으면 빈 글이다', () => {
    expect(formatQty(12289)).toBe('12,289');
    expect(formatQty(null)).toBe('');
  });
});

describe('toReturnLineSources — 배분 한 줄이 반품 라인 한 줄이다', () => {
  it('배분 번호·LOT·출하 수량을 든다', () => {
    const sources = toReturnLineSources(shipmentFixture());

    expect(sources.map((source) => source.key)).toEqual(['alloc:9921', 'alloc:9922']);
    expect(sources[0]).toMatchObject({
      allocationId: 9921,
      itemId: 2003,
      itemCode: 'SYN-FG-1',
      itemName: '합성 품목',
      lotId: 8301,
      lotNo: 'LOT-TEST-0311',
      uomId: 7001,
      shippedQty: 180,
      plantId: null,
    });
  });

  it('직접 찾은 LOT 은 배분이 없고 상한도 없다', () => {
    expect(toLotLineSource(lotFixture())).toEqual({
      key: 'lot:8309',
      allocationId: null,
      itemId: 2004,
      itemCode: null,
      itemName: null,
      lotId: 8309,
      lotNo: 'LOT-TEST-0199',
      uomId: 7001,
      shippedQty: null,
      plantId: 11,
    });
  });
});

/* 출하 일시(date-time)의 날짜는 공장 시각(UTC+7)의 날짜다 — omf-all-around#20. */
describe('formatDate', () => {
  it('UTC 로 온 일시가 공장 시각으로 자정을 넘기면 다음날 날짜다', () => {
    expect(formatDate('2026-09-17T18:30:00Z')).toBe('2026-09-18');
  });

  it('공장 시각으로 읽지 못하는 값은 앞 10자를, 빈 값은 빈 칸을 낸다', () => {
    expect(formatDate('2026-09-17')).toBe('2026-09-17');
    expect(formatDate(null)).toBe('');
  });
});
