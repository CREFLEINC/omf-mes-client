import { describe, expect, it } from 'vitest';

import {
  salesOrderDetailFixture,
  salesOrderListFixtures,
  createdShipmentRequestFixture,
} from './fixtures';
import {
  isCancelledSalesOrder,
  toCreatedShipmentRequestView,
  toSalesOrderDetailView,
  toSalesOrderView,
} from './types';

describe('toSalesOrderView', () => {
  it('목록 응답 한 건을 화면 타입으로 옮긴다', () => {
    const view = toSalesOrderView(salesOrderListFixtures[0]!);

    expect(view).toEqual({
      salesOrderId: 8101,
      salesOrderNo: 'SAMPLE-SO-0001',
      customerId: 8201,
      shipToPartnerId: 8211,
      orderDate: '2026-08-10',
      statusCode: 'SAMPLE_SO_S_A',
      shipStatusCode: null,
    });
  });
});

describe('toSalesOrderDetailView', () => {
  it('라인을 함께 옮긴다', () => {
    const view = toSalesOrderDetailView(salesOrderDetailFixture);

    expect(view.lines).toHaveLength(2);
    expect(view.lines[0]).toEqual({
      salesOrderLineId: 8601,
      lineNo: 1,
      itemId: 8301,
      orderedQty: 100,
      uomId: 8401,
      shippedQty: 20,
      assignedQty: 20,
      erpStorageLocationCode: 'SAMPLE-ERP-WH',
      cancelledAt: null,
    });
  });

  it('출하 진행 · 라인 취소 시각(계약 밖 칸)을 옮기고, 취소된 S/O 를 가려낸다', () => {
    const view = toSalesOrderDetailView({
      ...salesOrderDetailFixture,
      statusCode: 'CANCELLED',
      shipStatusCode: 'CANCELLED',
      lines: [{ ...salesOrderDetailFixture.lines![0]!, cancelledAt: '2026-10-20T08:17:52.481Z' }],
    } as Parameters<typeof toSalesOrderDetailView>[0]);

    expect(view.shipStatusCode).toBe('CANCELLED');
    expect(view.lines[0]?.cancelledAt).toBe('2026-10-20T08:17:52.481Z');
    expect(isCancelledSalesOrder(view)).toBe(true);
    expect(isCancelledSalesOrder({ statusCode: 'RECEIVED', shipStatusCode: 'NOT_STARTED' })).toBe(
      false,
    );
  });

  it('lines가 빈 배열이면 빈 배열이다', () => {
    const view = toSalesOrderDetailView({ ...salesOrderDetailFixture, lines: [] });

    expect(view.lines).toEqual([]);
  });
});

describe('toCreatedShipmentRequestView', () => {
  it('업무 번호·상태·라인 수를 옮긴다', () => {
    const view = toCreatedShipmentRequestView(createdShipmentRequestFixture);

    expect(view).toEqual({
      shipmentRequestNo: 'SAMPLE-SR-0001',
      statusCode: 'SAMPLE_SR_S_A',
      lineCount: 1,
    });
  });

  it('lines가 없으면 라인 수를 0으로 낸다 — 지어내지 않는다', () => {
    const view = toCreatedShipmentRequestView({
      ...createdShipmentRequestFixture,
      lines: [],
    });

    expect(view.lineCount).toBe(0);
  });
});
