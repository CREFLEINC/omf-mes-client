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
import { filterExcesses, InboundExcessScreen } from './excess-screen';
import {
  isLinkableLot,
  linkQtyOf,
  candidateOfLot,
  rowOfLot,
  type ExcessRow,
  type UnallocatedLine,
} from './excess-types';
import {
  candidateFixture,
  excessFixture,
  excessLotFixture,
  excessRowFixture,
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

  it('고르기 전에는 무엇을 고를지 말하고, 왼쪽 줄 · 후보 줄을 고르면 「연결」이 풀린다', async () => {
    const user = renderTab([
      excessListRoute([excessFixture(), excessFixture({ inboundReceiptLineId: 9412, lineNo: 2 })]),
      candidatesRoute([
        candidateFixture(),
        candidateFixture({ purchaseOrderLineId: 7302, lineNo: 2 }),
      ]),
    ]);

    expect(await within(detailPane()).findByText(te.blocked.noExcess)).toBeInTheDocument();

    await user.click(
      await within(listPane()).findByRole('button', { name: te.pickExcess('SAMPLE-IR-0001', 2) }),
    );

    expect(await within(detailPane()).findByText(te.blocked.noLine)).toBeInTheDocument();
    expect(within(detailPane()).getByRole('button', { name: te.actions.link })).toBeDisabled();

    await user.click(
      await within(detailPane()).findByRole('button', {
        name: te.pickLine('SAMPLE-PO-0001', 2),
      }),
    );

    expect(
      within(detailPane()).getByText(te.confirmLink(QTY, te.orderLine('SAMPLE-PO-0001', 2))),
    ).toBeInTheDocument();
    expect(within(detailPane()).getByRole('button', { name: te.actions.link })).toBeEnabled();
  });

  it('연결하면 받은 수량이 보이는 ERP 발주 목록 · 상세를 낡음 처리하고 선택지는 둔다(omf-all-around#388)', async () => {
    const { queryClient } = renderWithProviders(
      <SessionProvider>
        <InboundExcessScreen />
      </SessionProvider>,
      {
        fetch: createStubFetch([
          excessListRoute([excessFixture()]),
          candidatesRoute([candidateFixture()]),
          allocationWriteRoute([], []),
          ...sharedRoutes,
        ]),
        route: `${ROUTE}?receiptLine=9411&line=7301&po=7101`,
        session: SYNTHETIC_SESSION,
      },
    );
    const user = userEvent.setup();
    const poList = ['erp-purchase-order', 'list', {}];
    const poDetail = ['erp-purchase-order', 'detail', 7101];
    const poLookup = ['erp-purchase-order', 'lookup', 'plants'];
    for (const key of [poList, poDetail, poLookup]) queryClient.setQueryData(key, { seeded: true });

    await within(detailPane()).findByText(te.confirmLink(QTY, ORDER_LINE));
    await user.click(within(detailPane()).getByRole('button', { name: te.actions.link }));
    const ask = await screen.findByRole('dialog', { name: te.linkDialog.title });
    await user.click(within(ask).getByRole('button', { name: te.linkDialog.confirm }));
    await within(detailPane()).findByText(te.done.linked(QTY, ORDER_LINE));

    expect(queryClient.getQueryState(poList)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(poDetail)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(poLookup)?.isInvalidated).toBe(false);
  });

  it('고른 초과분 · 후보 줄을 다시 누르면 고르기를 푼다', async () => {
    const user = renderTab([
      excessListRoute([excessFixture(), excessFixture({ inboundReceiptLineId: 9412, lineNo: 2 })]),
      candidatesRoute([
        candidateFixture(),
        candidateFixture({ purchaseOrderLineId: 7302, lineNo: 2 }),
      ]),
    ]);

    const excess = await within(listPane()).findByRole('button', {
      name: te.pickExcess('SAMPLE-IR-0001', 2),
    });
    await user.click(excess);
    const line = await within(detailPane()).findByRole('button', {
      name: te.pickLine('SAMPLE-PO-0001', 2),
    });
    await user.click(line);
    expect(within(detailPane()).getByRole('button', { name: te.actions.link })).toBeEnabled();

    await user.click(line);
    expect(await within(detailPane()).findByText(te.blocked.noLine)).toBeInTheDocument();

    await user.click(excess);
    expect(await within(detailPane()).findByText(te.blocked.noExcess)).toBeInTheDocument();
  });

  it('목록은 입하번호 열 없이 품목코드 · 품목명을 따로 세운다 — 입하번호는 고른 초과분 머리에 선다', async () => {
    renderTab([excessListRoute([excessFixture()]), candidatesRoute([])]);

    const headers = (await within(listPane()).findAllByRole('columnheader')).map(headerText);
    expect(headers).toEqual([
      te.table.receiptDate,
      te.table.supplier,
      te.table.itemCode,
      te.table.itemName,
      te.table.excessQty,
    ]);
    expect(await within(detailPane()).findByText('SAMPLE-IR-0001')).toBeInTheDocument();
  });

  it('후보 표는 발주번호만(줄 번호 없이) 싣고 품목코드 열은 없다(모두 고른 초과분의 품목)', async () => {
    renderTab([excessListRoute([excessFixture()]), candidatesRoute([candidateFixture()])]);

    const pick = await within(detailPane()).findByRole('button', {
      name: te.pickLine('SAMPLE-PO-0001', 1),
    });
    const row = pick.closest('tr') as HTMLElement;

    expect(pick).toHaveTextContent(/^SAMPLE-PO-0001$/);
    expect(within(row).queryByText('SAMPLE-ITEM-01')).toBeNull();
    expect(
      within(detailPane()).queryByRole('columnheader', { name: te.candidates.itemCode }),
    ).toBeNull();
  });

  it('후보가 없으면 연결할 발주 라인이 없다고 말한다', async () => {
    renderTab([excessListRoute([excessFixture()]), candidatesRoute([])]);

    expect(await within(detailPane()).findByText(te.candidates.emptyTitle)).toBeInTheDocument();
  });

  it('「입하 등록」에서 건너온 전표의 초과분은 앞에 서고 「방금 등록」이 붙는다', async () => {
    renderTab(
      [
        excessListRoute([
          excessFixture({ inboundReceiptLineId: 9410, inboundReceiptNo: 'SAMPLE-IR-0000' }),
          excessFixture(),
        ]),
        candidatesRoute([candidateFixture()]),
      ],
      '?receipt=SAMPLE-IR-0001',
    );

    const rows = await within(listPane()).findAllByRole('row');
    const firstRow = rows[1] as HTMLElement;

    expect(
      within(firstRow).getByRole('button', { name: te.pickExcess('SAMPLE-IR-0001', 1) }),
    ).toBeInTheDocument();
    expect(within(firstRow).getByText(te.justRegistered)).toBeInTheDocument();
    expect(
      await within(detailPane()).findByText(te.confirmLink(QTY, ORDER_LINE)),
    ).toBeInTheDocument();
  });

  it('고른 초과분의 원 발주는 이미 들어간 발주 라인이다', async () => {
    renderTab([excessListRoute([excessFixture()]), candidatesRoute([])]);

    expect(
      await within(detailPane()).findByText(te.orderLine('SAMPLE-PO-0099', 1)),
    ).toBeInTheDocument();
  });

  it('연결이 막히면(남은 초과분을 넘음) 서버 사유를 배너로 낸다', async () => {
    const user = renderTab([
      excessListRoute([excessFixture()]),
      candidatesRoute([candidateFixture()]),
      allocationWriteRoute([], [], () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'qty',
                code: 'RANGE',
                message: '받은 수량 중 배정하지 않은 몫을 넘습니다.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    ]);

    await within(detailPane()).findByText(te.confirmLink(QTY, ORDER_LINE));
    await user.click(within(detailPane()).getByRole('button', { name: te.actions.link }));
    await user.click(
      within(await screen.findByRole('dialog', { name: te.linkDialog.title })).getByRole('button', {
        name: te.linkDialog.confirm,
      }),
    );

    expect(
      await within(detailPane()).findByText('받은 수량 중 배정하지 않은 몫을 넘습니다.'),
    ).toBeInTheDocument();
  });
});

describe('FR-035 InboundExcessScreen — 초과분 탭은 이전 데이터만, 새 흐름은 W-01-16', () => {
  it('FR-035 목록 위에 안내 · 작업 기록 링크를 두지 않는다(사용자 결정 2026-12-06 안 A)', async () => {
    renderTab([excessListRoute([excessFixture()]), candidatesRoute([])]);

    await within(listPane()).findByText(excessFixture().itemCode ?? '');
    expect(within(listPane()).queryByRole('link')).toBeNull();
  });

  it('FR-035 새 흐름 줄을 연결하려다 서버가 409 로 막으면 그 사유를 그대로 보인다', async () => {
    const user = renderTab([
      excessListRoute([excessFixture()]),
      candidatesRoute([candidateFixture()]),
      allocationWriteRoute([], [], () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'screen',
                code: 'STATE_LOCKED',
                message: '합성 사유 — W-01-16 에서 조정하세요',
              },
            ],
          },
          { status: 409 },
        ),
      ),
    ]);

    await within(detailPane()).findByText(te.confirmLink(QTY, ORDER_LINE));
    await user.click(within(detailPane()).getByRole('button', { name: te.actions.link }));
    await user.click(
      within(await screen.findByRole('dialog', { name: te.linkDialog.title })).getByRole('button', {
        name: te.linkDialog.confirm,
      }),
    );

    expect(
      await within(detailPane()).findByText('합성 사유 — W-01-16 에서 조정하세요'),
    ).toBeInTheDocument();
  });
});

describe('InboundExcessScreen — 입하 LOT(새 흐름)의 P/O 없음', () => {
  it('입하 마감한 입하 LOT 의 P/O 없음을 옛 입하 줄과 함께 보이고, 공장마다 입하 완료 · 새 흐름만 부른다', async () => {
    const queries: URLSearchParams[] = [];
    renderTab([lotsRoute([excessLotFixture()], queries), excessListRoute([excessFixture()])]);

    const pane = listPane();
    expect(await within(pane).findByText('200 SAMPLE-EA')).toBeInTheDocument();
    expect(within(pane).getByText(QTY)).toBeInTheDocument();
    expect(queries.map((query) => query.get('plantId')).sort()).toEqual(['8201', '8202']);
    expect(queries[0]?.get('statusCode')).toBe('RECEIVED');
    expect(queries[0]?.get('erpSendModeCode')).toBe('ON_FINALIZE');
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
    expect(within(detailPane()).getByText(te.candidates.afterClose)).toBeInTheDocument();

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

describe('입하 LOT 초과분 규칙', () => {
  it('입하 완료 · 새 흐름 · P/O 없음이 남은 입하 LOT 만 연결 대상이다', () => {
    expect(isLinkableLot(excessLotFixture())).toBe(true);
    expect(isLinkableLot(excessLotFixture({ statusCode: 'RECEIVING' }))).toBe(false);
    expect(isLinkableLot(excessLotFixture({ statusCode: 'FINALIZED' }))).toBe(false);
    expect(isLinkableLot(excessLotFixture({ erpSendModeCode: 'PER_RECEIPT' }))).toBe(false);
    expect(isLinkableLot(excessLotFixture({ unallocatedQty: 0 }))).toBe(false);
  });

  it('후보 한도는 이 입하 LOT 몫을 뺀 남은 자리이고, 연결 수량은 P/O 없음과 한도 중 작은 값이다', () => {
    const row = rowOfLot(excessLotFixture({ unallocatedQty: 100 }));
    const candidate = candidateOfLot(
      lotCandidateFixture({ orderedQty: 100, receivedQty: 30, thisLotQty: 30, maxQty: 105 }),
      100,
    );

    expect(candidate.roomQty).toBe(75);
    expect(candidate.exactMatch).toBe(true);
    expect(linkQtyOf(row, candidate)).toBe(75);
  });
});

describe('filterExcesses — 조회 조건(공급사 · 품목코드)', () => {
  const rows = [
    excessRowFixture({ inboundReceiptLineId: 1, supplierId: 10, itemCode: 'AB-100' }),
    excessRowFixture({ inboundReceiptLineId: 2, supplierId: 20, itemCode: 'AB-200' }),
    excessRowFixture({ inboundReceiptLineId: 3, supplierId: 10, itemCode: 'cd-300' }),
  ];
  const ids = (filtered: ExcessRow[]) => filtered.map((row) => row.id);

  it('빈 조건이면 모두, 공급사는 번호가 같은 줄만', () => {
    expect(ids(filterExcesses(rows, { supplier: '', itemCode: '' }))).toEqual([1, 2, 3]);
    expect(ids(filterExcesses(rows, { supplier: '10', itemCode: '' }))).toEqual([1, 3]);
  });

  it('품목코드는 일부만 쳐도, 대소문자 없이 걸리고 공급사와 함께 걸린다', () => {
    expect(ids(filterExcesses(rows, { supplier: '', itemCode: ' CD ' }))).toEqual([3]);
    expect(ids(filterExcesses(rows, { supplier: '20', itemCode: 'ab' }))).toEqual([2]);
  });
});
