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
import { filterExcesses, InboundExcessScreen } from './excess-screen';
import type { UnallocatedLine } from './excess-types';
import { candidateFixture, excessFixture } from './fixtures';

const te = messages.inboundSchedule.excess;

const ROUTE = '/logistics/inbound-excess';
/** 초과분 발주 연결(서버 장부 P-115 입하 ↔ P/O 배정) — 계약 밖 경로 셋. */
const EXCESS_PATH = '/logistics/inbound-unallocated';
const CANDIDATES_PATH = /^\/logistics\/inbound-receipt-lines\/\d+\/allocation-candidates$/;
const ALLOCATIONS_PATH = /^\/logistics\/inbound-receipt-lines\/(\d+)\/allocations$/;

const QTY = '30 SAMPLE-EA';
const ORDER_LINE = te.orderLine('SAMPLE-PO-0001', 1);

const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 50, total: items.length },
});

/** 초과분이 남은 입하 줄 목록(서버 「미배정」). */
const excessListRoute = (unlinked: UnallocatedLine[]): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === EXCESS_PATH,
  respond: () => jsonResponse(listBody(unlinked)),
});

const candidatesRoute = (items: unknown[]): StubRoute => ({
  match: (request) =>
    request.method === 'GET' && CANDIDATES_PATH.test(new URL(request.url).pathname),
  respond: () => jsonResponse({ items }),
});

/** 연결(서버 「배정」) — 본문과 경로를 모은다. 응답은 주어진 것(기본 201 배정 한 몫). */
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

const renderTab = (routes: StubRoute[], search = '') => {
  renderWithProviders(<InboundExcessScreen />, {
    fetch: createStubFetch(routes),
    route: `${ROUTE}${search}`,
  });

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
          /* 수량 일치 후보가 따로 있어도 사람이 라인에서 고른 줄이 남는다. */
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
    /* 후보 표식 — 수량 일치 · 입고 관리에서 보던 발주. */
    expect(within(detailPane()).getByText(te.candidates.exact)).toBeInTheDocument();
    expect(within(detailPane()).getByText(te.candidates.current)).toBeInTheDocument();

    await user.click(within(detailPane()).getByRole('button', { name: te.actions.link }));

    /* 확인 팝업이 먼저 뜬다 — 입하 줄 · 연결할 발주 · 연결 수량을 보이고, [연결] 전에는 보내지 않는다. */
    const ask = await screen.findByRole('dialog', { name: te.linkDialog.title });
    expect(within(ask).getByText(ORDER_LINE)).toBeInTheDocument();
    expect(within(ask).getByText(QTY)).toBeInTheDocument();
    expect(bodies).toEqual([]);
    await user.click(within(ask).getByRole('button', { name: te.linkDialog.confirm }));

    expect(
      await within(detailPane()).findByText(te.done.linked(QTY, ORDER_LINE)),
    ).toBeInTheDocument();
    /* 그 입하 줄의 초과분 전부를 싣는다. */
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
    const { queryClient } = renderWithProviders(<InboundExcessScreen />, {
      fetch: createStubFetch([
        excessListRoute([excessFixture()]),
        candidatesRoute([candidateFixture()]),
        allocationWriteRoute([], []),
      ]),
      route: `${ROUTE}?receiptLine=9411&line=7301&po=7101`,
    });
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

    const headers = (await within(listPane()).findAllByRole('columnheader')).map(
      (header) => header.textContent,
    );
    expect(headers).toEqual([
      te.table.receiptDate,
      te.table.supplier,
      te.table.itemCode,
      te.table.itemName,
      te.table.excessQty,
    ]);
    expect(await within(detailPane()).findByText('SAMPLE-IR-0001')).toBeInTheDocument();
  });

  it('후보 표는 발주번호만(줄 번호 없이) 싣고 고른 초과분의 품목코드를 함께 보인다', async () => {
    renderTab([excessListRoute([excessFixture()]), candidatesRoute([candidateFixture()])]);

    const pick = await within(detailPane()).findByRole('button', {
      name: te.pickLine('SAMPLE-PO-0001', 1),
    });
    const row = pick.closest('tr') as HTMLElement;

    expect(pick).toHaveTextContent(/^SAMPLE-PO-0001$/);
    expect(within(row).getByText('SAMPLE-ITEM-01')).toBeInTheDocument();
    expect(
      within(detailPane()).getByRole('columnheader', { name: te.candidates.itemCode }),
    ).toBeInTheDocument();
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
    /* 그 전표의 초과분이 하나뿐이라 골라 두고, 후보도 하나뿐이라 골라 둔다. */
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

describe('filterExcesses — 조회 조건(공급사 · 품목코드)', () => {
  const rows = [
    excessFixture({ inboundReceiptLineId: 1, supplierId: 10, itemCode: 'AB-100' }),
    excessFixture({ inboundReceiptLineId: 2, supplierId: 20, itemCode: 'AB-200' }),
    excessFixture({ inboundReceiptLineId: 3, supplierId: 10, itemCode: 'cd-300' }),
  ];
  const ids = (filtered: UnallocatedLine[]) => filtered.map((row) => row.inboundReceiptLineId);

  it('빈 조건이면 모두, 공급사는 번호가 같은 줄만', () => {
    expect(ids(filterExcesses(rows, { supplier: '', itemCode: '' }))).toEqual([1, 2, 3]);
    expect(ids(filterExcesses(rows, { supplier: '10', itemCode: '' }))).toEqual([1, 3]);
  });

  it('품목코드는 일부만 쳐도, 대소문자 없이 걸리고 공급사와 함께 걸린다', () => {
    expect(ids(filterExcesses(rows, { supplier: '', itemCode: ' CD ' }))).toEqual([3]);
    expect(ids(filterExcesses(rows, { supplier: '20', itemCode: 'ab' }))).toEqual([2]);
  });
});
