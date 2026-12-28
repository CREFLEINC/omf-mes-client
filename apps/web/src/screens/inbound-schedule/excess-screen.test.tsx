import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider } from '../../patterns/session';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { headerText } from '../../test/header-text';
import { InboundExcessScreen } from './excess-screen';
import { type UnallocatedLine } from './excess-types';
import {
  candidateFixture,
  excessFixture,
  excessLotFixture,
  lotCandidateFixture,
  plantFixtures,
} from './fixtures';

const te = messages.inboundSchedule.excess;

const ROUTE = '/logistics/inbound-excess';
const EXCESS_PATH = '/logistics/inbound-unallocated';
const CANDIDATES_PATH = /^\/logistics\/inbound-receipt-lines\/\d+\/allocation-candidates$/;
const ALLOCATIONS_PATH = /^\/logistics\/inbound-receipt-lines\/(\d+)\/allocations$/;

const QTY = '30 SAMPLE-EA';
const ORDER_LINE = te.orderLine('SAMPLE-PO-0001', 1);

const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 50, total: items.length },
});

const excessListRoute = (unlinked: UnallocatedLine[]): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === EXCESS_PATH,
  respond: () => jsonResponse(listBody(unlinked)),
});

const candidatesRoute = (items: unknown[]): StubRoute => ({
  match: (request) =>
    request.method === 'GET' && CANDIDATES_PATH.test(new URL(request.url).pathname),
  respond: () => jsonResponse({ items }),
});

const allocationWriteRoute = (
  bodies: unknown[],
  paths: string[] = [],
  respond: () => Response = () =>
    jsonResponse(
      {
        inboundReceiptPoAllocationId: 9702,
        inboundReceiptLineId: 9411,
        allocatedQty: 30,
        allocatedAt: '2026-10-21T03:00:00.000Z',
        orderLine: {
          purchaseOrderLineId: 7301,
          purchaseOrderId: 7101,
          purchaseOrderNo: 'SAMPLE-PO-0001',
          erpPurchaseOrderNo: 'SAMPLE-ERP-0001',
          lineNo: 1,
        },
      },
      { status: 201 },
    ),
): StubRoute => ({
  match: (request) =>
    request.method === 'POST' && ALLOCATIONS_PATH.test(new URL(request.url).pathname),
  respond: async (request) => {
    paths.push(new URL(request.url).pathname);
    const text = await request.clone().text();
    bodies.push(text === '' ? null : JSON.parse(text));

    return respond();
  },
});

const LOTS_PATH = '/logistics/inbound-lots';
const LOT_CANDIDATES_PATH = /^\/logistics\/inbound-lots\/\d+\/allocation-candidates$/;
const LOT_ALLOCATIONS_PATH = /^\/logistics\/inbound-lots\/(\d+)\/po-allocations$/;

const lotsRoute = (lots: unknown[], queries: URLSearchParams[] = []): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === LOTS_PATH,
  respond: (request) => {
    const query = new URL(request.url).searchParams;
    queries.push(query);
    const plantId = Number(query.get('plantId'));

    return jsonResponse(
      listBody(lots.filter((lot) => (lot as { plantId: number }).plantId === plantId)),
    );
  },
});

const lotCandidatesRoute = (items: unknown[]): StubRoute => ({
  match: (request) =>
    request.method === 'GET' && LOT_CANDIDATES_PATH.test(new URL(request.url).pathname),
  respond: () => jsonResponse({ items }),
});

const lotAllocationWriteRoute = (bodies: unknown[], paths: string[]): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' && LOT_ALLOCATIONS_PATH.test(new URL(request.url).pathname),
  respond: async (request) => {
    paths.push(new URL(request.url).pathname);
    bodies.push(JSON.parse(await request.clone().text()));

    return jsonResponse({ ...excessLotFixture(), unallocatedQty: 0, events: [], lots: [] });
  },
});

const sharedRoutes: StubRoute[] = [
  {
    match: (request) => request.method === 'GET' && new URL(request.url).pathname === '/mdm/plants',
    respond: () => jsonResponse(listBody(plantFixtures)),
  },
  lotsRoute([]),
];

const renderTab = (routes: StubRoute[], search = '') => {
  renderWithProviders(
    <SessionProvider>
      <InboundExcessScreen />
    </SessionProvider>,
    {
      fetch: createStubFetch([...routes, ...sharedRoutes]),
      route: `${ROUTE}${search}`,
      session: SYNTHETIC_SESSION,
    },
  );

  return userEvent.setup();
};

const listPane = (): HTMLElement => screen.getByRole('region', { name: te.listTitle });
const detailPane = (): HTMLElement => screen.getByRole('region', { name: te.candidates.title });

describe('InboundExcessScreen — 초과분 발주 연결 탭', () => {
  it('주소가 실은 초과분 · 라인을 고른 채로 서고, 「연결」만 누르면 된다', async () => {
    const bodies: unknown[] = [];
    const paths: string[] = [];
    const user = renderTab(
      [
        excessListRoute([excessFixture()]),
        candidatesRoute([
          candidateFixture({
            purchaseOrderLineId: 7388,
            purchaseOrderId: 7188,
            purchaseOrderNo: 'SAMPLE-PO-0088',
            roomQty: 30,
            exactMatch: true,
          }),
          candidateFixture(),
        ]),
        allocationWriteRoute(bodies, paths),
      ],
      '?receiptLine=9411&line=7301&po=7101',
    );

    expect(
      await within(detailPane()).findByText(te.confirmLink(QTY, ORDER_LINE)),
    ).toBeInTheDocument();
    expect(within(detailPane()).getByText(te.candidates.exact)).toBeInTheDocument();
    expect(within(detailPane()).getByText(te.candidates.current)).toBeInTheDocument();

    await user.click(within(detailPane()).getByRole('button', { name: te.actions.link }));

    const ask = await screen.findByRole('dialog', { name: te.linkDialog.title });
    expect(within(ask).getByText(ORDER_LINE)).toBeInTheDocument();
    expect(within(ask).getByText(QTY)).toBeInTheDocument();
    expect(bodies).toEqual([]);
    await user.click(within(ask).getByRole('button', { name: te.linkDialog.confirm }));

    expect(
      await within(detailPane()).findByText(te.done.linked(QTY, ORDER_LINE)),
    ).toBeInTheDocument();
    expect(bodies).toEqual([{ purchaseOrderLineId: 7301, qty: 30 }]);
    expect(paths).toEqual(['/logistics/inbound-receipt-lines/9411/allocations']);
  });

  it('목록은 입하번호 열 없이 품목코드 · 품목명을 따로 세운다 — 입하번호는 고른 초과분 머리에 선다', async () => {
    renderTab([excessListRoute([excessFixture()]), candidatesRoute([])]);

    const headers = (await within(listPane()).findAllByRole('columnheader')).map(headerText);
    expect(headers).toEqual([
      te.table.receiptDate,
      te.table.supplier,
      te.table.itemCode,
      te.table.itemName,
      messages.common.itemSpec,
      te.table.excessQty,
    ]);
    expect(await within(detailPane()).findByText('SAMPLE-IR-0001')).toBeInTheDocument();
  });
});

describe('InboundExcessScreen — 입하 LOT(새 흐름)의 P/O 없음', () => {
  it('입하 마감한 입하 LOT 의 P/O 없음을 옛 입하 줄과 함께 보이고, 공장마다 입하 완료 · 새 흐름 · P/O 없음이 남은 것만 부른다', async () => {
    const queries: URLSearchParams[] = [];
    renderTab([lotsRoute([excessLotFixture()], queries), excessListRoute([excessFixture()])]);

    const pane = listPane();
    expect(await within(pane).findByText('200 SAMPLE-EA')).toBeInTheDocument();
    expect(within(pane).getByText(QTY)).toBeInTheDocument();
    expect(queries.map((query) => query.get('plantId')).sort()).toEqual(['8201', '8202']);
    expect(queries[0]?.get('statusCode')).toBe('RECEIVED');
    expect(queries[0]?.get('erpSendModeCode')).toBe('ON_FINALIZE');
    expect(queries.every((query) => query.get('hasUnallocated') === 'true')).toBe(true);
  });

  it('입하 LOT 을 고르면 그 후보를 보이고, 연결하면 지금 배정에 새 라인을 더해 통째로 저장한다', async () => {
    const bodies: unknown[] = [];
    const paths: string[] = [];
    const user = renderTab(
      [
        lotsRoute([excessLotFixture()]),
        excessListRoute([]),
        lotCandidatesRoute([lotCandidateFixture()]),
        lotAllocationWriteRoute(bodies, paths),
      ],
      '?lot=9801',
    );
    const order = te.orderLine('SAMPLE-PO-0002', 1);

    expect(
      await within(detailPane()).findByText(te.confirmLink('200 SAMPLE-EA', order)),
    ).toBeInTheDocument();
    expect(within(detailPane()).getByText('IL-20261214-0001')).toBeInTheDocument();
    expect(within(detailPane()).getByText(te.candidates.exact)).toBeInTheDocument();

    await user.click(within(detailPane()).getByRole('button', { name: te.actions.link }));
    await user.click(
      within(await screen.findByRole('dialog', { name: te.linkDialog.title })).getByRole('button', {
        name: te.linkDialog.confirm,
      }),
    );

    expect(
      await within(detailPane()).findByText(te.done.linked('200 SAMPLE-EA', order)),
    ).toBeInTheDocument();
    expect(paths).toEqual(['/logistics/inbound-lots/9801/po-allocations']);
    expect(bodies).toEqual([
      {
        versionNo: 5,
        allocations: [
          { purchaseOrderLineId: 7301, qty: 1000 },
          { purchaseOrderLineId: 7302, qty: 200 },
        ],
      },
    ]);
  });

  it('후보 라인의 남은 한도가 P/O 없음보다 작으면 한도만큼만 연결한다', async () => {
    const bodies: unknown[] = [];
    const user = renderTab(
      [
        lotsRoute([excessLotFixture({ unallocatedQty: 100 })]),
        excessListRoute([]),
        lotCandidatesRoute([lotCandidateFixture({ orderedQty: 60, maxQty: 60 })]),
        lotAllocationWriteRoute(bodies, []),
      ],
      '?lot=9801',
    );
    const order = te.orderLine('SAMPLE-PO-0002', 1);

    await within(detailPane()).findByText(te.confirmLink('60 SAMPLE-EA', order));
    await user.click(within(detailPane()).getByRole('button', { name: te.actions.link }));
    await user.click(
      within(await screen.findByRole('dialog', { name: te.linkDialog.title })).getByRole('button', {
        name: te.linkDialog.confirm,
      }),
    );

    await within(detailPane()).findByText(te.done.linked('60 SAMPLE-EA', order));
    expect(bodies).toEqual([
      {
        versionNo: 5,
        allocations: [
          { purchaseOrderLineId: 7301, qty: 1000 },
          { purchaseOrderLineId: 7302, qty: 60 },
        ],
      },
    ]);
  });
});
