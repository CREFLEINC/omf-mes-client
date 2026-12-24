import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { useState, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { SessionProvider, type Session } from '../../patterns/session';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { headerText } from '../../test/header-text';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { ProductionOrderScreen } from './screen';
import { reasonHelpText, reasonLabel } from './worklist-chips';

const t = messages.erpWorkOrderFlow;
const path = (request: Request) => new URL(request.url).pathname;
const optionNames = (): string[] =>
  screen.getAllByRole('option').map((option) => (option.textContent ?? '').replace(/^check/, ''));
const page = (items: unknown[]) => ({ items, page: { page: 1, size: 50, total: items.length } });

const order = (
  id: number,
  no: string,
  autoPlan: unknown,
  expanded = 0,
  worklistState = 'ACTION_REQUIRED',
  worklistReasons?: { code: string; workOrderCount: number }[],
) => ({
  productionOrderId: id,
  productionOrderNo: no,
  erpOrderNo: `ERP-${no}`,
  itemId: 7101,
  orderQty: 500,
  uomId: 8101,
  plannedStartDate: '2026-10-20',
  dueDate: '2026-10-31',
  statusCode: 'RECEIVED',
  expandedWorkOrderCount: expanded,
  plannedWorkOrderCount: expanded,
  autoPlan,
  worklistState,
  ...(worklistReasons === undefined ? {} : { worklistReasons }),
});

const REVIEW = order(701, 'SYN-PO-701', {
  status: 'NEEDS_REVIEW',
  reasons: ['BOM_MISSING', 'ROUTING_MISSING'],
});
const DONE_BLOCKED = order(
  702,
  'SYN-PO-702',
  { status: 'DONE', reasons: [] },
  2,
  'ACTION_REQUIRED',
  [{ code: 'WORK_ORDER_LINE_MISSING', workOrderCount: 1 }],
);
const DONE_READY = order(703, 'SYN-PO-703', { status: 'DONE', reasons: [] }, 1, 'RELEASE_PENDING');

const workOrder = (
  id: number,
  productionOrderId: number,
  line: number | null,
  extra: object = {},
) => ({
  workOrderId: id,
  workOrderNo: `SYN-WO-${String(id)}`,
  productionPlanId: 1,
  routingOperationId: 1,
  itemId: 7101,
  orderQty: 500,
  uomId: 8101,
  workOrderTypeCode: 'NORMAL',
  priorityNo: 100,
  statusCode: 'PLANNED',
  productionOrderId,
  ...(line === null ? {} : { productionLineId: line }),
  ...extra,
});

interface Options {
  orders: unknown[];
  released?: number[];
  forbidden?: boolean;
  plants?: { plantId: number; plantCode: string; plantName: string; isActive: boolean }[];
  oaCodes?: string[];
}

const stub = ({
  orders,
  released = [],
  forbidden = false,
  plants = [],
  oaCodes = [],
}: Options): { fetch: StubFetch; requests: Request[] } => {
  const requests: Request[] = [];
  const pending = [
    workOrder(9001, 702, null),
    workOrder(9002, 702, 11),
    workOrder(9003, 703, 11),
    workOrder(9004, 703, 11, { statusCode: 'CANCELLED' }),
  ];
  const fetch: StubFetch = async (request) => {
    requests.push(request.clone());
    const url = new URL(request.url);
    if (url.pathname.endsWith('/material-requirements')) return jsonResponse({ items: [] });
    if (path(request) === '/planning/production-orders' && forbidden) {
      return jsonResponse(
        { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message: '권한이 없습니다.' }] },
        { status: 403 },
      );
    }
    if (path(request) === '/planning/production-orders') {
      const state = url.searchParams.get('worklistState');
      const filtered = (orders as { worklistState: string }[]).filter(
        (item) => state === null || item.worklistState === state,
      );
      return jsonResponse(page(filtered));
    }
    if (path(request) === '/production/work-orders') {
      const owner = url.searchParams.get('productionOrderId');
      return jsonResponse(
        page(
          pending.filter(
            (item) =>
              !released.includes(item.workOrderId) &&
              (owner === null || String(item.productionOrderId) === owner),
          ),
        ),
      );
    }
    if (path(request) === '/planning/production-plans')
      return jsonResponse(
        page(
          pending.map((item) => ({
            productionPlanId: item.productionPlanId,
            productionOrderId: item.productionOrderId,
            planDate: '2099-01-01',
          })),
        ),
      );
    if (/^\/planning\/production-plans\/\d+$/.test(path(request)))
      return jsonResponse({
        productionPlanId: Number(path(request).split('/').at(-1)),
        planDate: '2099-01-01',
      });
    const detail = /^\/production\/work-orders\/(\d+)$/.exec(path(request));
    if (detail !== null && request.method === 'GET') {
      const id = Number(detail[1]);
      const base = pending.find((item) => item.workOrderId === id);
      return jsonResponse(
        id !== 9001 ? { ...base, defaultFgLocationId: 2, defaultScrapLocationId: 3 } : base,
        { headers: { ETag: '"1"' } },
      );
    }
    if (/:release$/.test(path(request)) && request.method === 'POST') {
      const id = Number(/work-orders\/(\d+):release/.exec(path(request))?.[1]);
      released.push(id);
      return jsonResponse({
        ...pending.find((item) => item.workOrderId === id),
        statusCode: 'RELEASED',
      });
    }
    const itemId = Number(/^\/mdm\/items\/(710[12])$/.exec(path(request))?.[1]);
    if (itemId > 0) {
      return jsonResponse({
        item: {
          itemId,
          itemCode: itemId === 7101 ? 'SYN-ITEM' : 'ABC-ITEM',
          itemName: '합성 품목',
          itemTypeCode: 'SEMI_FINISHED',
          baseUomId: 8101,
          defaultProductionLotSize: 100,
        },
      });
    }
    if (path(request).endsWith(':auto-plan'))
      return jsonResponse({
        productionOrderId: 701,
        outcome: 'DRAFT',
        productionPlanId: 501,
        reasons: ['LINE_UNKNOWN', 'PLAN_NOT_CONFIRMED'],
      });
    if (path(request) === '/mdm/uoms') {
      return jsonResponse(page([{ uomId: 8101, uomCode: 'EA', uomName: '개', isActive: true }]));
    }
    if (path(request) === '/mdm/code-values') {
      const group = new URL(request.url).searchParams.get('codeGroupCode');
      return jsonResponse(
        page(
          group === 'ITEM_TYPE'
            ? [{ code: 'SEMI_FINISHED', codeName: '반제품' }]
            : group === 'INSPECTION_SHEET_PLANT'
              ? oaCodes.map((code) => ({ code, codeName: code }))
              : [],
        ),
      );
    }
    if (path(request) === '/mdm/plants') return jsonResponse(page(plants));
    throw new Error(`unexpected request: ${request.method} ${request.url}`);
  };
  return { fetch, requests };
};

const Location = () => {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

const renderInSession = (
  ui: ReactNode,
  options: Parameters<typeof renderWithProviders>[1],
  scopes: Session['scopes'] = [],
) =>
  renderWithProviders(<SessionProvider>{ui}</SessionProvider>, {
    session: { ...SYNTHETIC_SESSION, scopes },
    ...options,
  });

const render = (
  options: Options,
  route = '/production/production-orders',
  scopes: Session['scopes'] = [],
  multiSelect = true,
) => {
  const harness = stub(options);
  renderInSession(
    <>
      <Routes>
        <Route
          path="/production/production-orders"
          element={<ProductionOrderScreen multiSelect={multiSelect} />}
        />
        <Route path="/production/production-orders/:id" element={<div />} />
      </Routes>
      <Location />
    </>,
    { fetch: harness.fetch, route },
    scopes,
  );
  return harness;
};

const SYN_PLANTS = [
  {
    plantId: 8401,
    plantCode: 'SYN-P1',
    plantName: '합성 공장 가',
    isActive: true,
    businessUnitId: 8301,
  },
  {
    plantId: 8402,
    plantCode: 'SYN-P2',
    plantName: '합성 공장 나',
    isActive: true,
    businessUnitId: 8301,
  },
];

const listQueries = (requests: Request[], size: string) =>
  requests
    .filter((request) => path(request) === '/planning/production-orders')
    .map((request) => new URL(request.url).searchParams)
    .filter((query) => query.get('size') === size);
const listPlantIds = (requests: Request[]) =>
  listQueries(requests, '50').map((query) => query.get('plantId'));
const countPlantIds = (requests: Request[]) =>
  listQueries(requests, '1').map((query) => query.get('plantId'));

describe('작업지시 목록 작업함', () => {
  it('ERP 계획 시작일(YY.MM.DD)을 납기일과 별도 열로 표시한다', async () => {
    render({ orders: [REVIEW] });
    const link = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    const row = link.closest('tr')!;
    expect(screen.getByRole('columnheader', { name: '계획 시작일' })).toBeVisible();
    const date = within(row).getByText('26.10.20', { exact: true });
    expect(date).toHaveAttribute('datetime', '2026-10-20');
    expect(date.closest('td')).toHaveAttribute('data-align', 'center');
    expect(within(row).getByText(t.status.ACTION_REQUIRED).closest('td')).not.toHaveAttribute(
      'data-align',
    );
    expect(within(row).getByText('2026-10-31', { exact: true })).toBeVisible();
  });

  it('단위는 품목 유형 뒤 자기 열에 두고 생산 오더 수량은 값만 보인다 · 필요한 조치 열은 없다', async () => {
    render({ orders: [REVIEW] });
    const link = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    const row = link.closest('tr')!;
    const headers = screen.getAllByRole('columnheader').map(headerText);
    expect(headers.slice(headers.indexOf(t.list.columns.itemCode))).toEqual(
      expect.arrayContaining([
        t.list.columns.itemCode,
        messages.common.itemSpec,
        t.list.columns.itemType,
        t.list.columns.uom,
        '생산 오더 수량',
      ]),
    );
    expect(headers).not.toContain(t.list.columns.itemName);
    expect(headers.indexOf(t.list.columns.uom)).toBe(headers.indexOf(t.list.columns.itemType) + 1);
    expect(headers).not.toContain('필요한 조치');
    expect(within(row).getByText('EA', { exact: true })).toBeVisible();
    expect(within(row).getByText('500', { exact: true }).closest('td')).toHaveAttribute(
      'data-align',
      'end',
    );
    expect(within(row).queryByText('500 EA')).toBeNull();
    expect(within(row).queryByText(t.reasons.BOM_MISSING)).toBeNull();
  });

  it('편성 수량은 편성 완료와 편성 중을 더한 한 열이다 — 생산 오더 = 편성 + 남은', async () => {
    render({
      orders: [{ ...REVIEW, confirmedPlanQty: 200, draftPlanQty: 100, remainingQty: 200 }],
    });
    const link = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    const row = link.closest('tr')!;
    const headers = screen.getAllByRole('columnheader').map(headerText);
    expect(headers).toContain(t.list.columns.planQty);
    expect(headers).not.toContain('편성 중 수량');
    expect(headers).not.toContain('편성 완료 수량');
    const cells = within(row).getAllByRole('cell');
    const at = (name: string) => cells[headers.indexOf(name)]?.textContent;
    expect(at('생산 오더 수량')).toBe('500');
    expect(at(t.list.columns.planQty)).toBe('300');
    expect(at(t.list.columns.remainingQty)).toBe('200');
  });

  it('만든 수량과 만들 예정을 열로 두고 주문보다 많으면 초과 예상으로 보인다', async () => {
    render({
      orders: [
        {
          ...REVIEW,
          confirmedPlanQty: 620,
          draftPlanQty: 0,
          remainingQty: -120,
          producedQty: 400,
          openWorkOrderQty: 220,
        },
      ],
    });
    const link = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    const headers = screen.getAllByRole('columnheader').map(headerText);
    const cells = within(link.closest('tr')!).getAllByRole('cell');
    const at = (name: string) => cells[headers.indexOf(name)]?.textContent;
    expect(at('편성 수량')).toBe('620');
    expect(at('만든 수량')).toBe('400');
    expect(at('만들 예정')).toBe('220');
    expect(at('남은 수량')).toBe('초과 예상 120');
  });

  it('새 수량을 보내지 않는 서버에서는 만든 수량과 만들 예정 열을 두지 않는다', async () => {
    render({ orders: [{ ...REVIEW, confirmedPlanQty: 200, remainingQty: 300 }] });
    await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    const headers = screen.getAllByRole('columnheader').map(headerText);
    expect(headers).toContain('남은 수량');
    expect(headers).not.toContain('만든 수량');
    expect(headers).not.toContain('만들 예정');
  });

  it('기본 조건은 「전체」이고 처리 상태를 목록에 보인다(C-17)', async () => {
    const { requests } = render({ orders: [REVIEW, DONE_BLOCKED, DONE_READY] });

    const link = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    expect(within(link.closest('tr')!).getByText(t.status.ACTION_REQUIRED)).toBeVisible();
    expect(await screen.findByRole('link', { name: t.list.openRow('SYN-PO-703') })).toBeVisible();
    const queries = requests
      .filter((request) => path(request) === '/planning/production-orders')
      .map((request) => new URL(request.url).searchParams);
    const list = queries.find((query) => query.get('size') === '50');
    expect(list?.get('worklistState')).toBeNull();
    expect(list?.has('autoPlanStatus')).toBe(false);
    const counts = queries.filter((query) => query.get('size') === '1');
    expect(counts.map((query) => query.get('worklistState')).sort()).toEqual([
      'ACTION_REQUIRED',
      'BEFORE_PLAN',
      'CANCELLED',
      'RELEASED',
      'RELEASE_PENDING',
      null,
    ]);
    expect(requests.some((request) => path(request) === '/production/work-orders')).toBe(false);
  });

  it('처리 상태는 조회 조건 줄의 선택 칸으로 고르며, 「전체」부터 처리 순서대로 이름만 보인다(C-17 · 건수와 검색창은 걷음 2026-12-05)', async () => {
    const user = userEvent.setup();
    render({
      orders: [
        REVIEW,
        DONE_BLOCKED,
        DONE_READY,
        order(721, 'SYN-PO-721', null, 0, 'BEFORE_PLAN'),
        order(722, 'SYN-PO-722', { status: 'DONE', reasons: [] }, 1, 'RELEASED'),
        order(723, 'SYN-PO-723', null, 0, 'CANCELLED'),
      ],
    });

    const filterPane = screen.getByRole('region', { name: t.filters.pane });
    const select = within(filterPane).getByLabelText(t.filters.state);
    await waitFor(() => expect(select).toHaveTextContent(new RegExp(`^${t.counts.allName}`)));
    expect(
      screen.queryByRole('button', { name: new RegExp(`^${t.status.BEFORE_PLAN}`) }),
    ).toBeNull();
    await user.click(select);
    expect(screen.queryByLabelText(messages.common.selectSearch)).toBeNull();
    await waitFor(() =>
      expect(optionNames()).toEqual([
        t.counts.allName,
        t.status.BEFORE_PLAN,
        t.status.ACTION_REQUIRED,
        t.status.RELEASE_PENDING,
        t.status.RELEASED,
        t.status.CANCELLED,
      ]),
    );
  });

  it.each(['BEFORE_PLAN', 'RELEASED', 'CANCELLED'] as const)(
    '새 상태 %s로 전환하고 검색 조건을 건수 조회에도 유지한다',
    async (state) => {
      const user = userEvent.setup();
      const { requests } = render(
        { orders: [REVIEW, order(731, 'SYN-PO-731', null, 0, state)] },
        '/production/production-orders?q=SYN&plannedFrom=2026-10-01&plannedTo=2026-10-31',
      );
      const select = screen.getByLabelText(t.filters.state);
      await user.click(select);
      await user.click(
        await screen.findByRole('option', { name: new RegExp(`^${t.status[state]}`) }),
      );
      expect(screen.getByTestId('location')).not.toHaveTextContent(`state=${state}`);
      await user.click(screen.getByRole('button', { name: messages.common.search }));
      await waitFor(() =>
        expect(
          requests.some((request) => {
            const query = new URL(request.url).searchParams;
            return (
              path(request) === '/planning/production-orders' &&
              query.get('size') === '50' &&
              query.get('worklistState') === state &&
              query.get('q') === 'SYN'
            );
          }),
        ).toBe(true),
      );
      const counts = requests.filter(
        (request) =>
          path(request) === '/planning/production-orders' &&
          new URL(request.url).searchParams.get('size') === '1',
      );
      expect(counts.length).toBeGreaterThanOrEqual(6);
      for (const request of counts) {
        const query = new URL(request.url).searchParams;
        expect(query.get('q')).toBe('SYN');
        expect(query.get('plannedStartDateFrom')).toBe('2026-10-01');
        expect(query.get('plannedStartDateTo')).toBe('2026-10-31');
      }

      await waitFor(() => expect(select).toHaveTextContent(new RegExp(`^${t.status[state]}`)));
      await user.click(screen.getByRole('button', { name: messages.common.reset }));
      await waitFor(() =>
        expect(screen.getByTestId('location')).toHaveTextContent(
          /^\/production\/production-orders$/,
        ),
      );
    },
  );

  it('처음은 ERP 수신 최신순이고, 「계획 시작일」 열 머리를 누르면 오래된순 → 최신순 → 다시 수신순이다', async () => {
    const user = userEvent.setup();
    const { requests } = render({ orders: [REVIEW] });
    const sorts = () =>
      requests
        .filter((request) => path(request) === '/planning/production-orders')
        .map((request) => new URL(request.url).searchParams)
        .filter((query) => query.get('size') === '50')
        .map((query) => query.get('sort'));
    const header = () =>
      screen.getByRole('columnheader', { name: t.list.columns.plannedStartDate });

    await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    expect(screen.queryByRole('button', { name: /오래된순|최신순/ })).toBeNull();
    expect(header()).toHaveAttribute('aria-sort', 'none');
    expect(sorts().at(-1)).toBe('receivedAt,desc');

    await user.click(within(header()).getByRole('button'));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('order=oldest'));
    await waitFor(() => expect(sorts().at(-1)).toBe('plannedStartDate,asc'));
    expect(header()).toHaveAttribute('aria-sort', 'ascending');

    await user.click(within(header()).getByRole('button'));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('order=newest'));
    await waitFor(() => expect(sorts().at(-1)).toBe('plannedStartDate,desc'));
    expect(header()).toHaveAttribute('aria-sort', 'descending');

    await user.click(within(header()).getByRole('button'));
    await waitFor(() => expect(screen.getByTestId('location')).not.toHaveTextContent('order='));
    await waitFor(() => expect(sorts().at(-1)).toBe('receivedAt,desc'));
  });

  it('「품목코드」 열 머리를 누르면 불러온 줄을 품목코드 오름차순 → 내림차순 → 다시 수신순으로 보인다', async () => {
    const user = userEvent.setup();
    const OTHER_ITEM = { ...order(704, 'SYN-PO-704', null), itemId: 7102 };
    const { requests } = render({ orders: [REVIEW, OTHER_ITEM] });
    const sorts = () =>
      requests
        .filter((request) => path(request) === '/planning/production-orders')
        .map((request) => new URL(request.url).searchParams)
        .filter((query) => query.get('size') === '50')
        .map((query) => query.get('sort'));
    const header = () => screen.getByRole('columnheader', { name: t.list.columns.itemCode });
    const orderNos = () =>
      screen
        .getAllByRole('link', { name: /SYN-PO-70[14]/ })
        .map((link) => link.getAttribute('aria-label'));
    const ascending = [t.list.openRow('SYN-PO-704'), t.list.openRow('SYN-PO-701')];

    await screen.findAllByText('ABC-ITEM');
    expect(header()).toHaveAttribute('aria-sort', 'none');
    expect(orderNos()).toEqual([...ascending].reverse());

    await user.click(within(header()).getByRole('button'));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('order=itemCodeAsc'),
    );
    expect(header()).toHaveAttribute('aria-sort', 'ascending');
    expect(orderNos()).toEqual(ascending);

    await user.click(within(header()).getByRole('button'));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('order=itemCodeDesc'),
    );
    expect(header()).toHaveAttribute('aria-sort', 'descending');
    expect(orderNos()).toEqual([...ascending].reverse());

    await user.click(within(header()).getByRole('button'));
    await waitFor(() => expect(screen.getByTestId('location')).not.toHaveTextContent('order='));
    expect(header()).toHaveAttribute('aria-sort', 'none');
    expect(new Set(sorts())).toEqual(new Set(['receivedAt,desc']));
  });

  it('행 상태 칩은 서버 판정(worklistState) 그대로다', async () => {
    const BEFORE = order(711, 'SYN-PO-711', null, 0, 'BEFORE_PLAN');
    const RELEASED = order(712, 'SYN-PO-712', { status: 'DONE', reasons: [] }, 1, 'RELEASED');
    const CANCELLED = order(713, 'SYN-PO-713', null, 0, 'CANCELLED');
    render(
      { orders: [BEFORE, REVIEW, DONE_READY, RELEASED, CANCELLED] },
      '/production/production-orders?state=ALL',
    );

    await screen.findByRole('link', { name: t.list.openRow('SYN-PO-711') });
    for (const [no, label] of [
      ['SYN-PO-711', '계획 전'],
      ['SYN-PO-701', '조치 필요'],
      ['SYN-PO-703', '배포 대기'],
      ['SYN-PO-712', '배포 완료'],
      ['SYN-PO-713', '취소'],
    ] as const) {
      const row = screen.getByRole('link', { name: t.list.openRow(no) }).closest('tr')!;
      expect(within(row).getByText(label, { exact: true })).toBeVisible();
    }
  });

  it('화면이 모르는 상태 코드는 빈 칩 대신 코드를 보이고, 서버가 수를 싣지 않으면 「배포 전 W/O」 칸을 비운다', async () => {
    const unknown = order(741, 'SYN-PO-741', { status: 'DONE', reasons: [] }, 1, 'NEW_STATE');
    render({ orders: [unknown] }, '/production/production-orders?state=ALL');

    const link = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-741') });
    const row = link.closest('tr')!;
    expect(within(row).getByText('NEW_STATE')).toBeVisible();
    expect(within(row).queryByText(/\d+ \/ \d+/)).toBeNull();
  });

  it('자동 배포 중인 행은 상태 칩 대신 「자동 배포 중」을 보이고, 끝날 때까지 3초마다 목록을 다시 읽는다', async () => {
    const running = {
      ...order(751, 'SYN-PO-751', null, 0, 'BEFORE_PLAN'),
      autoWorkOrderStateCode: 'RUNNING',
    };
    const orders: unknown[] = [running];
    const { requests } = render({ orders }, '/production/production-orders?state=ALL');

    const link = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-751') });
    const row = () =>
      screen.getByRole('link', { name: t.list.openRow('SYN-PO-751') }).closest('tr')!;
    expect(within(link.closest('tr')!).getByText(t.list.autoRelease.running)).toBeVisible();
    expect(within(row()).queryByText(t.status.BEFORE_PLAN)).toBeNull();
    const firstReads = listQueries(requests, '50').length;

    orders[0] = order(751, 'SYN-PO-751', { status: 'DONE', reasons: [] }, 1, 'RELEASED');
    await waitFor(
      () => expect(within(row()).getByText(t.status.RELEASED, { exact: true })).toBeVisible(),
      { timeout: 4500 },
    );
    expect(listQueries(requests, '50').length).toBe(firstReads + 1);
    expect(within(row()).queryByText(t.list.autoRelease.running)).toBeNull();

    await new Promise((resolve) => setTimeout(resolve, 3500));
    expect(listQueries(requests, '50').length).toBe(firstReads + 1);
  }, 12000);

  it('자동 배포 실패 행은 「자동 배포 실패」를 보이고, 마우스를 올리면 까닭과 다시 시도 안내를 보인다', async () => {
    const failed = {
      ...order(752, 'SYN-PO-752', null, 0, 'BEFORE_PLAN'),
      autoWorkOrderStateCode: 'FAILED',
      autoWorkOrderErrorText: '품목의 ERP 기본 BOM 이 없습니다.',
    };
    const user = userEvent.setup();
    const { requests } = render({ orders: [failed] }, '/production/production-orders?state=ALL');

    const link = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-752') });
    const mark = within(link.closest('tr')!).getByRole('button', {
      name: t.list.autoRelease.failed,
    });
    await user.hover(mark);
    const bubble = await screen.findByRole('tooltip');
    expect(bubble).toHaveTextContent('품목의 ERP 기본 BOM 이 없습니다.');
    expect(bubble).toHaveTextContent(t.list.autoRelease.retryLater);

    const reads = listQueries(requests, '50').length;
    await new Promise((resolve) => setTimeout(resolve, 3500));
    expect(listQueries(requests, '50').length).toBe(reads);
  }, 10000);

  it('「배포 전 W/O」 열은 서버가 센 배포 전 수와 전체 수를 보인다', async () => {
    const counts = (base: object, pending: number, live: number) => ({
      ...base,
      releasePendingWorkOrderCount: pending,
      liveWorkOrderCount: live,
    });
    render(
      {
        orders: [
          counts(
            order(731, 'SYN-PO-731', { status: 'DONE', reasons: [] }, 2, 'RELEASE_PENDING'),
            1,
            2,
          ),
          counts(order(732, 'SYN-PO-732', { status: 'DONE', reasons: [] }, 2, 'RELEASED'), 0, 2),
          counts(order(733, 'SYN-PO-733', null, 0, 'BEFORE_PLAN'), 0, 0),
        ],
      },
      '/production/production-orders?state=ALL',
    );

    expect(
      await screen.findByRole('columnheader', { name: t.list.columns.pendingWorkOrders }),
    ).toBeVisible();
    for (const [no, text] of [
      ['SYN-PO-731', '1 / 2'],
      ['SYN-PO-732', '0 / 2'],
      ['SYN-PO-733', '0 / 0'],
    ] as const) {
      const link = await screen.findByRole('link', { name: t.list.openRow(no) });
      expect(within(link.closest('tr')!).getByText(text)).toBeVisible();
    }
  });

  it('옛 주소 ?autoPlan=DONE은 「배포 대기」 조건으로 연다', async () => {
    const { requests } = render(
      { orders: [REVIEW, DONE_READY] },
      '/production/production-orders?autoPlan=DONE',
    );

    await screen.findByRole('link', { name: t.list.openRow('SYN-PO-703') });
    expect(screen.queryByRole('link', { name: t.list.openRow('SYN-PO-701') })).toBeNull();
    await waitFor(() =>
      expect(screen.getByLabelText(t.filters.state)).toHaveTextContent(
        new RegExp(`^${t.status.RELEASE_PENDING}`),
      ),
    );
    const list = requests.find(
      (request) =>
        path(request) === '/planning/production-orders' &&
        new URL(request.url).searchParams.get('size') === '50',
    );
    expect(new URL(list?.url ?? 'http://x').searchParams.get('worklistState')).toBe(
      'RELEASE_PENDING',
    );
  });

  it('목록을 볼 권한이 없으면 다시 시도 없이 없는 권한과 요청할 곳을 말하고, 처리 상태 선택지는 건수 없이 이름만 보인다', async () => {
    render({ orders: [REVIEW], forbidden: true });

    expect(await screen.findByText(t.access.forbiddenTitle)).toBeVisible();
    expect(screen.getByText(t.access.forbiddenNoMenu)).toBeVisible();
    expect(screen.queryByText(t.list.loadFailed)).toBeNull();
    expect(screen.queryByRole('button', { name: messages.common.retry })).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByLabelText(t.filters.state));
    await waitFor(() =>
      expect(optionNames()).toEqual([
        t.counts.allName,
        t.status.BEFORE_PLAN,
        t.status.ACTION_REQUIRED,
        t.status.RELEASE_PENDING,
        t.status.RELEASED,
        t.status.CANCELLED,
      ]),
    );
  });

  it('권한 안내는 라우트가 넘긴 메뉴 경로를 가리킨다', async () => {
    const harness = stub({ orders: [REVIEW], forbidden: true });
    renderInSession(<ProductionOrderScreen permissionMenuPath="시스템 관리 › 권한" />, {
      fetch: harness.fetch,
      route: '/production/production-orders',
    });

    expect(await screen.findByText(t.access.forbidden('시스템 관리 › 권한'))).toBeVisible();
  });

  it('조회 조건 때문에 비었으면 조건 없음 안내와 구별해 [초기화]를 두고, 누르면 조건만 지운다', async () => {
    const user = userEvent.setup();
    render({ orders: [] }, '/production/production-orders?q=NONE&state=RELEASE_PENDING');

    expect(await screen.findByText(t.list.emptyTitle)).toBeVisible();
    expect(screen.queryByText(t.list.emptyActionRequiredTitle)).toBeNull();
    const listPane = screen.getByRole('region', { name: t.list.pane });
    await user.click(within(listPane).getByRole('button', { name: messages.common.reset }));
    expect(screen.getByTestId('location')).toHaveTextContent(
      /^\/production\/production-orders\?state=RELEASE_PENDING$/,
    );
  });

  it('조건 없이 조치 필요가 0건이면 조치 필요 안내를 보인다', async () => {
    render({ orders: [] }, '/production/production-orders?state=ACTION_REQUIRED');

    expect(await screen.findByText(t.list.emptyActionRequiredTitle)).toBeVisible();
    const listPane = screen.getByRole('region', { name: t.list.pane });
    expect(within(listPane).queryByRole('button', { name: messages.common.reset })).toBeNull();
  });

  it('행을 누르면 업무 번호 주소의 처리 화면으로 간다. 체크박스 칸은 이동하지 않는다(C-1, T-W-C)', async () => {
    const user = userEvent.setup();
    render({ orders: [REVIEW] });

    const link = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    const row = link.closest('tr')!;
    await user.click(within(row).getByRole('checkbox'));
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/production\/production-orders$/);
    await user.click(within(row).getByText('SYN-PO-701'));
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/production/production-orders/SYN-PO-701',
    );
  });

  it('기본은 여러 건 고르기를 숨긴다 — 체크박스와 일괄 단추 없이 행을 눌러 한 건씩 연다(사용자 지시 2026-12-02)', async () => {
    const user = userEvent.setup();
    render({ orders: [REVIEW] }, undefined, undefined, false);

    const row = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByText(t.bulk.selected(0))).not.toBeInTheDocument();
    for (const name of [t.bulk.plan, t.bulk.autoPlan, t.bulk.release])
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: t.bulk.selectionActions })).not.toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: t.list.columns.plannedStartDate }),
    ).toHaveAttribute('aria-sort', 'none');
    expect(screen.getAllByRole('columnheader')[0]).toHaveTextContent(
      t.list.columns.plannedStartDate,
    );
    await user.click(within(row).getByText('SYN-PO-701'));
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/production/production-orders/SYN-PO-701',
    );
  });

  it('일괄 동작은 체크 전에는 잠기고 사유를 잇는다(C-4)', async () => {
    render({ orders: [REVIEW] });

    await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    const release = screen.getByRole('button', { name: t.bulk.release });
    expect(release).toBeDisabled();
    expect(release).toHaveAccessibleDescription(t.bulk.selected(0));
  });

  it('일괄 배포는 실행과 같은 판정으로 예고하고, 일부 처리를 따로 세며, 처리 상태 칸은 결과가 아니라 실제 상태를 보인다(C-16, C-18)', async () => {
    const user = userEvent.setup();
    render({ orders: [DONE_BLOCKED, DONE_READY] }, '/production/production-orders?state=ALL');

    const blocked = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-702') });
    const ready = screen.getByRole('link', { name: t.list.openRow('SYN-PO-703') });
    await user.click(within(blocked.closest('tr')!).getByRole('checkbox'));
    await user.click(within(ready.closest('tr')!).getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: t.bulk.release }));

    const dialog = screen.getByRole('dialog', { name: t.bulk.releaseDialog.title });
    expect(within(dialog).getByText(t.bulk.releaseDialog.target(2))).toBeVisible();
    expect(
      await within(dialog).findByText(t.bulk.releaseDialog.forecast(1, 1, 0, 2)),
    ).toBeVisible();
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: t.bulk.releaseDialog.confirm }),
      ).toBeEnabled(),
    );
    await user.click(within(dialog).getByRole('button', { name: t.bulk.releaseDialog.confirm }));

    const result = await screen.findByRole('region', { name: t.bulk.resultTitle.release });
    expect(
      within(result).getByText(
        `${t.bulk.resultTitle.release}: ${messages.screenPatterns.bulkResult.summary(1, 1, 0, 0)}`,
      ),
    ).toBeVisible();
    expect(
      within(result).getByText(messages.screenPatterns.bulkResult.items('W/O', 2, 1)),
    ).toBeVisible();
    expect(
      within(result).getByRole('link', {
        name: messages.screenPatterns.bulkResult.fixFor('SYN-PO-702'),
      }),
    ).toHaveAttribute('href', '/production/production-orders/SYN-PO-702');
    await user.click(
      within(result).getByRole('button', { name: messages.screenPatterns.bulkResult.onlyPartial }),
    );
    const narrowedLink = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-702') });
    const narrowed = narrowedLink.closest('tr')!;
    expect(
      within(narrowed).queryByText(messages.screenPatterns.bulkResult.outcome.partial),
    ).toBeNull();
    expect(within(narrowed).getByText(new RegExp(Object.values(t.status).join('|')))).toBeVisible();
    expect(screen.queryByRole('link', { name: t.list.openRow('SYN-PO-703') })).toBeNull();
  });

  it('모든 대상이 처리되지 않을 것이면 확인 창의 [배포]를 잠그고 이유를 적는다(C-18)', async () => {
    const user = userEvent.setup();
    render({ orders: [DONE_BLOCKED], released: [9002] }, '/production/production-orders?state=ALL');

    const blocked = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-702') });
    await user.click(within(blocked.closest('tr')!).getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: t.bulk.release }));
    const dialog = screen.getByRole('dialog', { name: t.bulk.releaseDialog.title });
    await within(dialog).findByText(t.bulk.releaseDialog.forecast(0, 0, 1, 0));
    const confirm = within(dialog).getByRole('button', { name: t.bulk.releaseDialog.confirm });
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAccessibleDescription(t.bulk.releaseDialog.nothing);
  });

  it('체크박스는 행마다 다른 이름이다(C-1)', async () => {
    render({ orders: [DONE_READY] }, '/production/production-orders?state=RELEASE_PENDING');

    const link = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-703') });
    expect(
      within(link.closest('tr')!).getByRole('checkbox', { name: t.list.checkRow('SYN-PO-703') }),
    ).toBeVisible();
  });

  it('머리의 전체 선택은 이 쪽 줄을 모두 고르고 다시 누르면 모두 푼다', async () => {
    const user = userEvent.setup();
    render({ orders: [DONE_BLOCKED, DONE_READY] }, '/production/production-orders?state=ALL');

    await screen.findByRole('link', { name: t.list.openRow('SYN-PO-703') });
    const all = screen.getByRole('checkbox', { name: t.list.checkAll });
    await user.click(all);
    expect(screen.getByText(t.bulk.selected(2))).toBeVisible();
    await user.click(all);
    expect(screen.getByText(t.bulk.selected(0))).toBeVisible();
  });

  it('위 줄 사업부(OA)의 공장 것만 조회한다 — 부품 공장 계획은 섞이지 않는다', async () => {
    const { requests } = render(
      { orders: [{ ...REVIEW, plantId: 8401 }], plants: SYN_PLANTS, oaCodes: ['SYN-P1'] },
      '/production/production-orders',
    );

    await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    expect(listPlantIds(requests)).toEqual(expect.arrayContaining(['8401']));
    expect(listPlantIds(requests).every((id) => id === '8401')).toBe(true);
    expect(countPlantIds(requests).every((id) => id === '8401')).toBe(true);
    expect(screen.getByTestId('location')).not.toHaveTextContent('plant=');
  });

  it('범위 안 공장이 하나면 그 공장으로 정해지고 공장 칸 · 공장 열 · 주소 값은 없다', async () => {
    const { requests } = render(
      { orders: [{ ...REVIEW, plantId: 8401 }], plants: SYN_PLANTS },
      '/production/production-orders',
      [{ businessUnitId: 8301, plantId: 8401 }],
    );

    await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    expect(screen.queryByLabelText(t.filters.plant)).toBeNull();
    expect(screen.queryByRole('columnheader', { name: '공장' })).toBeNull();
    expect(screen.getByTestId('location')).not.toHaveTextContent('plant=');
    expect(screen.queryByText(t.filters.plantChip('합성 공장 가'))).toBeNull();
    expect(
      within(screen.getByRole('region', { name: t.filters.pane })).queryByRole('button', {
        name: messages.common.reset,
      }),
    ).toBeNull();
    await waitFor(() => expect(listPlantIds(requests).at(-1)).toBe('8401'));
    expect(countPlantIds(requests).slice(-3)).toEqual(['8401', '8401', '8401']);
  });

  it('일괄 배포 중에 다른 화면으로 갔다 돌아와도 결과가 남는다', async () => {
    const user = userEvent.setup();
    const harness = stub({ orders: [DONE_READY] });
    const Toggle = () => {
      const [shown, setShown] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setShown((value) => !value)}>
            화면 전환
          </button>
          {shown && <ProductionOrderScreen multiSelect />}
        </>
      );
    };
    renderInSession(<Toggle />, {
      fetch: harness.fetch,
      route: '/production/production-orders?state=RELEASE_PENDING',
    });

    const ready = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-703') });
    await user.click(within(ready.closest('tr')!).getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: t.bulk.release }));
    const dialog = screen.getByRole('dialog', { name: t.bulk.releaseDialog.title });
    await within(dialog).findByText(t.bulk.releaseDialog.forecast(1, 0, 0, 1));
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: t.bulk.releaseDialog.confirm }),
      ).toBeEnabled(),
    );
    await user.click(within(dialog).getByRole('button', { name: t.bulk.releaseDialog.confirm }));
    await user.click(screen.getByRole('button', { name: '화면 전환' }));
    await waitFor(() => expect(harness.requests.some((r) => /:release$/.test(r.url))).toBe(true));
    await user.click(screen.getByRole('button', { name: '화면 전환' }));

    expect(await screen.findByRole('region', { name: t.bulk.resultTitle.release })).toBeVisible();
  });
});

describe('사유 칩 도움말', () => {
  it('계획 수량을 알면 주문과 계획 수량을 넣고, 모르면 수 없이 말한다', () => {
    expect(
      reasonHelpText([{ code: 'QTY_REMAINING' }], {
        orderQty: '1,000',
        plannedQty: '600',
        uom: 'EA',
      }),
    ).toBe(
      '주문 1,000\u00a0EA 중 600\u00a0EA만 계획되었습니다. 생산계획 단계에서 남은 수량을 계획해 주세요.',
    );
    expect(reasonHelpText([{ code: 'QTY_REMAINING' }])).toBe(
      '편성을 완료한 수량이 주문 수량보다 적습니다. 생산계획 단계에서 남은 수량을 계획해 주세요.',
    );
  });

  it('사유가 여럿이면 줄을 바꿔 모두 말한다', () => {
    expect(
      reasonHelpText([{ code: 'BOM_MISSING' }, { code: 'ROUTING_MISSING' }]).split('\n'),
    ).toEqual([
      '이 품목의 기본 BOM이 없거나 둘 이상입니다. 품목·BOM 정보에서 기본 BOM을 하나로 지정해 주세요.',
      '이 품목에 사용할 공정(Routing)이 없습니다. 공정(Routing) 화면에서 등록해 주세요.',
    ]);
  });

  it('모르는 사유 코드는 빈 칩이나 undefined 대신 코드와 일반 안내를 보인다', () => {
    expect(reasonLabel('NEW_CODE')).toBe('조치 필요(NEW_CODE)');
    expect(reasonLabel('more')).toBe('조치 필요(more)');
    expect(reasonHelpText([{ code: 'NEW_CODE' }])).toBe(
      '처리 화면을 열어 남은 작업을 확인해 주세요.',
    );
    expect(reasonLabel('BOM_MISSING')).toBe('기본 BOM 지정 필요');
  });
});
