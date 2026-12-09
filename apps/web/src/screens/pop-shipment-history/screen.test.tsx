import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { PopShipmentHistoryScreen } from './screen';

const t = messages.popShipmentHistory;

/* 값은 모두 지어낸 것이다. */
const SHIPMENT = {
  shipmentId: 31,
  shipmentNo: 'SYN-SH-31',
  shipmentRequestId: 11,
  shipmentRequestNo: 'SYN-SR-11',
  warehouseId: null,
  shippedAt: '2026-12-08T03:10:00Z',
  statusCode: 'CONFIRMED',
  expedited: false,
  customer: { partnerId: 1, partnerCode: 'SYN-C', partnerName: '합성 고객사' },
  shipTo: { partnerId: 2, partnerCode: 'SYN-T', partnerName: '합성 납품처' },
  salesOrderNo: 'SYN-SO-7',
  completedWorker: { workerId: 5, workerNo: '3391', workerName: '합성 작업자' },
};

const DETAIL = {
  ...SHIPMENT,
  lines: [
    {
      shipmentLineId: 2,
      lineNo: 2,
      shipmentRequestLineId: 2,
      itemId: 8,
      shippedQty: 30,
      uomId: 5,
      allocations: [
        {
          shipmentLotAllocationId: 203,
          shipmentId: 31,
          shipmentLineId: 2,
          itemId: 8,
          itemCode: 'SYN-FG-B',
          itemName: '합성 제품 B',
          lotId: 903,
          lotNo: 'SYN-LOT-903',
          warehouseId: 1,
          allocatedQty: 30,
          uomId: 5,
          oqcPassed: false,
        },
      ],
    },
    {
      shipmentLineId: 1,
      lineNo: 1,
      shipmentRequestLineId: 1,
      itemId: 7,
      shippedQty: 100,
      uomId: 5,
      allocations: [
        {
          shipmentLotAllocationId: 201,
          shipmentId: 31,
          shipmentLineId: 1,
          itemId: 7,
          itemCode: 'SYN-FG-A',
          itemName: '합성 제품 A',
          lotId: 901,
          lotNo: 'SYN-LOT-901',
          warehouseId: 1,
          allocatedQty: 60,
          uomId: 5,
          oqcPassed: true,
        },
      ],
    },
  ],
};

const renderScreen = () => {
  const calls: URLSearchParams[] = [];
  const pathOf = (request: Request): string => new URL(request.url).pathname;
  const routes: StubRoute[] = [
    {
      match: (request) => pathOf(request) === '/logistics/shipments',
      respond: (request) => {
        calls.push(new URL(request.url).searchParams);

        return jsonResponse({ items: [SHIPMENT], page: { page: 1, size: 6, total: 1 } });
      },
    },
    {
      match: (request) => pathOf(request) === '/logistics/shipments/31',
      respond: () => jsonResponse(DETAIL),
    },
    {
      match: (request) => pathOf(request) === '/mdm/uoms',
      respond: () =>
        jsonResponse({ items: [{ uomId: 5, uomCode: 'EA', uomName: '개', decimalScale: 0 }] }),
    },
  ];

  renderWithProviders(<PopShipmentHistoryScreen />, {
    fetch: createStubFetch(routes),
    route: '/pop/shipment-history',
  });

  return { calls };
};

describe('P-04-09 출하 이력', () => {
  it('최근 7일의 출하를 출하 날짜로 최신순으로 묻고, 카드에 고객 · 지시서를 보인다', async () => {
    const { calls } = renderScreen();

    const card = await screen.findByRole('button', { name: /SYN-SH-31/u });

    expect(within(card).getByText('합성 고객사')).toBeTruthy();
    expect(within(card).getByText('SYN-SR-11')).toBeTruthy();
    expect(within(card).getByText(t.status.CONFIRMED)).toBeTruthy();

    const search = calls[0];
    const from = Date.parse(`${search?.get('shipDateFrom') ?? ''}T00:00:00Z`);
    const to = Date.parse(`${search?.get('shipDateTo') ?? ''}T00:00:00Z`);

    /* 양 끝 날짜를 포함한 7일. */
    expect((to - from) / (24 * 60 * 60 * 1000)).toBe(6);
    expect(search?.get('sort')).toBe('shippedAtDesc');
    expect(search?.has('q')).toBe(false);
  });

  it('출하를 고르면 요약과 품목 줄 차례의 출하 LOT 을 보인다', async () => {
    const user = userEvent.setup();

    renderScreen();
    await user.click(await screen.findByRole('button', { name: /SYN-SH-31/u }));

    expect(await screen.findByText('SYN-LOT-901')).toBeTruthy();
    expect(screen.getByText('SYN-SO-7')).toBeTruthy();
    expect(screen.getByText('합성 납품처')).toBeTruthy();
    expect(screen.getByText(/합성 작업자 \(3391\)/u)).toBeTruthy();

    const [first, second] = screen.getAllByRole('row').slice(1) as [HTMLElement, HTMLElement];

    /* 품목 줄 번호(lineNo) 차례 — 받은 차례가 뒤섞여 와도 1번 줄의 LOT 이 먼저다. */
    expect(within(first).getByText('SYN-FG-A')).toBeTruthy();
    expect(within(first).getByText('합성 제품 A')).toBeTruthy();
    expect(within(first).getByText('60 EA')).toBeTruthy();
    expect(within(first).getByText(t.lots.passed)).toBeTruthy();
    expect(within(second).getByText('SYN-LOT-903')).toBeTruthy();
    expect(within(second).queryByText(t.lots.passed)).toBeNull();
  });
});
