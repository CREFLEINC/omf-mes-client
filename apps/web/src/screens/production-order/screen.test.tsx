import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { useState, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { SessionProvider, type Session } from '../../patterns/session';
import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { ProductionOrderScreen } from './screen';
import { reasonHelpText, reasonLabel } from './worklist-chips';

const t = messages.erpWorkOrderFlow;
const path = (request: Request) => new URL(request.url).pathname;
/** ERP W/O 단위 사유 — 서버가 workOrderCount 를 0 으로 준다. */
const PLAN_LEVEL_REASONS = new Set([
  'DRAFT_PLAN_PENDING',
  'PLAN_QTY_REMAINING',
  'NO_LIVE_WORK_ORDER',
]);
/** 펼친 선택지의 이름. 선택지마다 앞에 붙는 선택 표시 아이콘 글자(check)는 뺀다. */
const optionNames = (): string[] =>
  screen.getAllByRole('option').map((option) => (option.textContent ?? '').replace(/^check/, ''));
const page = (items: unknown[]) => ({ items, page: { page: 1, size: 20, total: items.length } });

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
  /** 목록과 건수 조회를 403(오류 봉투)으로 거절한다 */
  forbidden?: boolean;
  /** `/mdm/plants` 응답. 범위 안 공장 선택지와 공장 열의 이름이 된다. */
  plants?: { plantId: number; plantCode: string; plantName: string; isActive: boolean }[];
}

const stub = ({
  orders,
  released = [],
  forbidden = false,
  plants = [],
}: Options): { fetch: StubFetch; requests: Request[] } => {
  const requests: Request[] = [];
  /* 9004는 배포 시각이 없지만 취소된 W/O다. 배포 전 W/O로 세지 않는다. */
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
    if (path(request) === '/mdm/items/7101') {
      return jsonResponse({
        item: {
          itemId: 7101,
          itemCode: 'SYN-ITEM',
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
      return jsonResponse(
        page(
          new URL(request.url).searchParams.get('codeGroupCode') === 'ITEM_TYPE'
            ? [{ code: 'SEMI_FINISHED', codeName: '반제품' }]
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

/** 화면이 세션의 데이터 범위로 공장 선택지를 정한다. 범위 줄이 없으면 전체 공장(admin)이다. */
const renderInSession = (
  ui: ReactNode,
  options: Parameters<typeof renderWithProviders>[1],
  scopes: Session['scopes'] = [],
) =>
  renderWithProviders(<SessionProvider>{ui}</SessionProvider>, {
    session: { ...SYNTHETIC_SESSION, scopes },
    ...options,
  });

/** 일괄 동작 시험은 여러 건 고르기를 켜서 그린다 — 화면 기본은 숨김(사용자 지시 2026-12-02). */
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
        <Route
          path="/production/production-orders/auto-plan-results"
          element={<div>제안 검토 경로</div>}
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
  listQueries(requests, '20').map((query) => query.get('plantId'));
const countPlantIds = (requests: Request[]) =>
  listQueries(requests, '1').map((query) => query.get('plantId'));

describe('작업지시 목록 작업함', () => {
  it('ERP 계획 시작일을 납기일과 별도 열로 표시한다', async () => {
    render({ orders: [REVIEW] });
    const link = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    const row = link.closest('tr')!;
    expect(screen.getByRole('columnheader', { name: '계획 시작일' })).toBeVisible();
    expect(within(row).getByText('2026-10-20', { exact: true })).toBeVisible();
    expect(within(row).getByText('2026-10-31', { exact: true })).toBeVisible();
  });
  it('선택 대상 없이도 자동 전개 도움말을 읽고 닫으며 실행 요청은 보내지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = render({ orders: [REVIEW] });
    await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    expect(screen.getByRole('button', { name: t.bulk.autoPlan })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '생산계획 자동 전개 도움말' }));
    const dialog = screen.getByRole('dialog', { name: '생산계획 자동 전개 도움말' });
    expect(
      within(dialog).getByRole('heading', { name: '준비할 ERP 데이터와 MES 기준정보' }),
    ).toBeVisible();
    expect(within(dialog).getByText(/기본 BOM 개정이 정확히 1개/)).toBeVisible();
    expect(within(dialog).getByText(/저장된 미확정 계획 전부/)).toBeVisible();
    expect(
      requests.some((request) => request.method === 'POST' && request.url.includes('auto-plan')),
    ).toBe(false);
    await user.click(within(dialog).getAllByRole('button', { name: '닫기' }).at(-1)!);
    expect(screen.queryByRole('dialog', { name: '생산계획 자동 전개 도움말' })).toBeNull();
  });

  it('기본 조건은 「전체」이고 사유를 첫 칩과 「외 N」으로 목록에 보인다(C-17)', async () => {
    const { requests } = render({ orders: [REVIEW, DONE_BLOCKED, DONE_READY] });

    const row = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    expect(within(row).getByText(t.status.ACTION_REQUIRED)).toBeVisible();
    expect(within(row).getByText(t.reasons.BOM_MISSING)).toBeVisible();
    expect(within(row).getByText(t.reasons.more(1))).toBeVisible();
    expect(await screen.findByRole('link', { name: t.list.openRow('SYN-PO-703') })).toBeVisible();
    const queries = requests
      .filter((request) => path(request) === '/planning/production-orders')
      .map((request) => new URL(request.url).searchParams);
    const list = queries.find((query) => query.get('size') === '20');
    expect(list?.get('worklistState')).toBeNull();
    expect(list?.has('autoPlanStatus')).toBe(false);
    /* 칩 건수는 같은 조건에 쪽 크기 1로 센다. 「전체」는 거르지 않는다. */
    const counts = queries.filter((query) => query.get('size') === '1');
    expect(counts.map((query) => query.get('worklistState')).sort()).toEqual([
      'ACTION_REQUIRED',
      'BEFORE_PLAN',
      'CANCELLED',
      'RELEASED',
      'RELEASE_PENDING',
      null,
    ]);
    /* 배포 전 W/O 목록을 따로 불러 판정하지 않는다. */
    expect(requests.some((request) => path(request) === '/production/work-orders')).toBe(false);
  });

  it('처리 상태는 조회 조건 줄의 선택 칸으로 고르며, 「전체」부터 처리 순서대로 건수와 함께 보인다(C-17)', async () => {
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
    await waitFor(() =>
      expect(select).toHaveTextContent(new RegExp(`^${t.counts.allName} \\d+건`)),
    );
    /* 페이지 머리의 상태 탭은 없다(사용자 지시 2026-11-27). */
    expect(
      screen.queryByRole('button', { name: new RegExp(`^${t.status.BEFORE_PLAN}`) }),
    ).toBeNull();
    await user.click(select);
    await waitFor(() =>
      expect(optionNames()).toEqual([
        expect.stringMatching(new RegExp(`^${t.counts.allName} \\d+건`)),
        expect.stringMatching(new RegExp(`^${t.status.BEFORE_PLAN} \\d+건`)),
        expect.stringMatching(new RegExp(`^${t.status.ACTION_REQUIRED} \\d+건`)),
        expect.stringMatching(new RegExp(`^${t.status.RELEASE_PENDING} \\d+건`)),
        expect.stringMatching(new RegExp(`^${t.status.RELEASED} \\d+건`)),
        expect.stringMatching(new RegExp(`^${t.status.CANCELLED} \\d+건`)),
      ]),
    );
  });

  it.each(['BEFORE_PLAN', 'RELEASED', 'CANCELLED'] as const)(
    '새 상태 %s로 전환하고 검색 조건을 건수 조회에도 유지한다',
    async (state) => {
      const user = userEvent.setup();
      const { requests } = render(
        { orders: [REVIEW, order(731, 'SYN-PO-731', null, 0, state)] },
        '/production/production-orders?q=SYN&dueFrom=2026-10-01&dueTo=2026-10-31',
      );
      const select = screen.getByLabelText(t.filters.state);
      await user.click(select);
      await user.click(
        await screen.findByRole('option', { name: new RegExp(`^${t.status[state]}(?: |$)`) }),
      );
      /* 다른 조건 칸처럼 [조회]를 눌러야 걸린다. */
      expect(screen.getByTestId('location')).not.toHaveTextContent(`state=${state}`);
      await user.click(screen.getByRole('button', { name: messages.common.search }));
      await waitFor(() =>
        expect(
          requests.some((request) => {
            const query = new URL(request.url).searchParams;
            return (
              path(request) === '/planning/production-orders' &&
              query.get('size') === '20' &&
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
        expect(query.get('dueDateFrom')).toBe('2026-10-01');
        expect(query.get('dueDateTo')).toBe('2026-10-31');
      }

      /* 고른 상태는 선택 칸에 남고, [초기화]로 전체로 돌아간다. */
      await waitFor(() =>
        expect(select).toHaveTextContent(new RegExp(`^${t.status[state]}(?: |$)`)),
      );
      await user.click(screen.getByRole('button', { name: messages.common.reset }));
      await waitFor(() =>
        expect(screen.getByTestId('location')).toHaveTextContent(
          /^\/production\/production-orders$/,
        ),
      );
    },
  );

  it('정렬은 토글 단추라 누를 때마다 오래된순 ↔ 최신순이 주소와 조회에 실리고, 처음은 오래된순이다', async () => {
    const user = userEvent.setup();
    const { requests } = render({ orders: [REVIEW] });
    const sorts = () =>
      requests
        .filter((request) => path(request) === '/planning/production-orders')
        .map((request) => new URL(request.url).searchParams)
        .filter((query) => query.get('size') === '20')
        .map((query) => query.get('sort'));

    await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    /* 선택 칸이 아니다 — 펼칠 목록 없이 단추 하나다. */
    expect(screen.queryByRole('combobox', { name: t.list.order.label })).toBeNull();
    const order = screen.getByRole('button', {
      name: `${t.list.order.label}: ${t.list.order.oldest}`,
    });
    expect(order).toHaveTextContent(t.list.order.oldest);
    expect(sorts().at(-1)).toBe('plannedStartDate,asc');

    await user.click(order);

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('order=newest'));
    await waitFor(() => expect(sorts().at(-1)).toBe('plannedStartDate,desc'));
    expect(
      screen.getByRole('button', { name: `${t.list.order.label}: ${t.list.order.newest}` }),
    ).toHaveTextContent(t.list.order.newest);

    /* 다시 누르면 오래된순으로 돌아온다 — 기본값이라 주소에서 빠진다. */
    await user.click(
      screen.getByRole('button', { name: `${t.list.order.label}: ${t.list.order.newest}` }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('location')).not.toHaveTextContent('order=newest'),
    );
    await waitFor(() => expect(sorts().at(-1)).toBe('plannedStartDate,asc'));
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
      const row = screen.getByRole('link', { name: t.list.openRow(no) });
      expect(within(row).getByText(label, { exact: true })).toBeVisible();
    }
  });

  it('화면이 모르는 상태 코드는 빈 칩 대신 코드를 보이고, 서버가 수를 싣지 않으면 「배포 전 W/O」 칸을 비운다', async () => {
    const unknown = order(741, 'SYN-PO-741', { status: 'DONE', reasons: [] }, 1, 'NEW_STATE');
    render({ orders: [unknown] }, '/production/production-orders?state=ALL');

    const row = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-741') });
    expect(within(row).getByText('NEW_STATE')).toBeVisible();
    expect(within(row).queryByText(/\d+ \/ \d+/)).toBeNull();
  });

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
      const row = await screen.findByRole('link', { name: t.list.openRow(no) });
      expect(within(row).getByText(text)).toBeVisible();
    }
  });

  it.each([
    [
      'WORK_ORDER_LINE_MISSING',
      'W/O 생산 라인 지정 필요',
      '배포 전 W/O 2건에 생산 라인이 없습니다. 4M 배정 단계에서 생산 라인을 지정해야 합니다.',
    ],
    [
      'WORK_ORDER_LOCATION_MISSING',
      '생산품 입고 위치 지정 필요',
      '배포 전 W/O 2건에 생산품 입고 위치가 지정되지 않았습니다. 4M 배정 단계에서 입고 위치를 확인하세요.',
    ],
    [
      'LINE_PLANT_MISMATCH',
      'W/O 생산 라인 변경 필요',
      '배포 전 W/O 2건의 생산 라인이 이 ERP W/O와 다른 공장의 라인입니다. 4M 배정 단계에서 이 공장의 생산 라인으로 바꿔야 합니다.',
    ],
    [
      'NO_LIVE_WORK_ORDER',
      '계획 추가 필요',
      '확정한 계획의 W/O가 없거나 모두 취소되었습니다. 생산계획 단계에서 [수동 분배]로 필요한 수량을 다시 계획하고 [계획 확정 후 4M 배정]을 눌러야 합니다.',
    ],
    [
      'DRAFT_PLAN_PENDING',
      '생산계획 확정 필요',
      '작성 중인 생산계획이 있습니다. 생산계획 단계에서 계획을 확정해야 합니다.',
    ],
    [
      'PLAN_QTY_REMAINING',
      '남은 수량 계획 필요',
      '확정한 계획 수량이 주문 수량보다 적습니다. 생산계획 단계에서 남은 수량을 계획해야 합니다.',
    ],
    ['NEW_CODE', '조치 필요(NEW_CODE)', '처리 화면을 열어 남은 일을 확인해야 합니다.'],
  ])(
    '생산계획 자동 전개가 끝났는데 막힌 사유 %s는 칩 「%s」와 도움말로 보인다',
    async (code, label, help) => {
      const blocked = order(
        720,
        'SYN-PO-720',
        { status: 'DONE', reasons: [] },
        2,
        'ACTION_REQUIRED',
        [{ code, workOrderCount: PLAN_LEVEL_REASONS.has(code) ? 0 : 2 }],
      );
      render({ orders: [blocked] });

      const row = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-720') });
      expect(within(row).getByText(t.status.ACTION_REQUIRED)).toBeVisible();
      const chip = within(row).getByText(label);
      expect(chip).toBeVisible();
      expect(chip.closest('button')).toHaveAccessibleDescription(help);
    },
  );

  it('생산계획 자동 전개 확인 필요의 새 사유 AUTO_PLAN_RERUN_NEEDED는 다시 실행하라고 말한다', async () => {
    const rerun = order(721, 'SYN-PO-721', {
      status: 'NEEDS_REVIEW',
      reasons: ['AUTO_PLAN_RERUN_NEEDED'],
    });
    render({ orders: [rerun] });

    const row = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-721') });
    const chip = within(row).getByText('생산계획 자동 전개 다시 실행 필요');
    expect(chip.closest('button')).toHaveAccessibleDescription(
      '기준정보가 갖춰졌거나 생산계획 자동 전개가 실패했습니다. 처리 화면 오른쪽 위 [생산계획 자동 전개 다시 실행]을 눌러야 합니다.',
    );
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
        new RegExp(`^${t.status.RELEASE_PENDING} `),
      ),
    );
    const list = requests.find(
      (request) =>
        path(request) === '/planning/production-orders' &&
        new URL(request.url).searchParams.get('size') === '20',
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

  it('사유 칩은 키보드로 닿고, 초점을 두면 도움말 툴팁이 열린다', async () => {
    const user = userEvent.setup();
    render({ orders: [DONE_BLOCKED] });

    const row = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-702') });
    const trigger = within(row).getByRole('button', {
      name: new RegExp(t.reasons.WORK_ORDER_LINE_MISSING),
    });
    const help =
      '배포 전 W/O 1건에 생산 라인이 없습니다. 4M 배정 단계에서 생산 라인을 지정해야 합니다.';
    expect(trigger).toHaveAccessibleDescription(help);
    await user.click(within(row).getByRole('checkbox'));
    await user.tab();
    expect(trigger).toHaveFocus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent(help);
  });

  it('행을 누르면 업무 번호 주소의 처리 화면으로 간다. 체크박스 칸은 이동하지 않는다(C-1, T-W-C)', async () => {
    const user = userEvent.setup();
    render({ orders: [REVIEW] });

    const row = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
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
    expect(screen.getByRole('button', { name: new RegExp(t.list.order.label) })).toBeVisible();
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

  it('자동 전개는 즉시 처리 없이 선택한 ERP W/O의 제안 검토로 이동한다', async () => {
    const user = userEvent.setup();
    const { requests } = render({ orders: [REVIEW] });
    const row = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    await user.click(within(row).getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: t.bulk.autoPlan }));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/auto-plan-results?ids=701'),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(requests.some((request) => request.method === 'POST')).toBe(false);
  });
  it('복수 ERP W/O도 저장 요청 없이 선택 ID로 제안 화면에 이동한다', async () => {
    const user = userEvent.setup();
    const { requests } = render(
      { orders: [REVIEW, DONE_BLOCKED] },
      '/production/production-orders?state=ALL',
    );
    for (const no of ['SYN-PO-701', 'SYN-PO-702']) {
      const row = await screen.findByRole('link', { name: t.list.openRow(no) });
      await user.click(within(row).getByRole('checkbox'));
    }
    await user.click(screen.getByRole('button', { name: t.bulk.autoPlan }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('ids=701,702'));
    expect(requests.some((request) => request.method === 'POST')).toBe(false);
  });
  it('일괄 배포는 실행과 같은 판정으로 예고하고, 일부 처리를 따로 세며, 처리 상태 칸은 결과가 아니라 실제 상태를 보인다(C-16, C-18)', async () => {
    const user = userEvent.setup();
    render({ orders: [DONE_BLOCKED, DONE_READY] }, '/production/production-orders?state=ALL');

    const blocked = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-702') });
    const ready = screen.getByRole('link', { name: t.list.openRow('SYN-PO-703') });
    await user.click(within(blocked).getByRole('checkbox'));
    await user.click(within(ready).getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: t.bulk.release }));

    const dialog = screen.getByRole('dialog', { name: t.bulk.releaseDialog.title });
    expect(within(dialog).getByText(t.bulk.releaseDialog.target(2))).toBeVisible();
    /* 취소된 9004는 예고에도 배포에도 들지 않는다(서버 「배포 전」 수와 같은 조건). */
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
    const narrowed = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-702') });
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
    await user.click(within(blocked).getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: t.bulk.release }));
    const dialog = screen.getByRole('dialog', { name: t.bulk.releaseDialog.title });
    await within(dialog).findByText(t.bulk.releaseDialog.forecast(0, 0, 1, 0));
    const confirm = within(dialog).getByRole('button', { name: t.bulk.releaseDialog.confirm });
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAccessibleDescription(t.bulk.releaseDialog.nothing);
  });

  it('체크박스는 행마다 다른 이름이다(C-1)', async () => {
    render({ orders: [DONE_READY] }, '/production/production-orders?state=RELEASE_PENDING');

    const row = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-703') });
    expect(
      within(row).getByRole('checkbox', { name: t.list.checkRow('SYN-PO-703') }),
    ).toBeVisible();
  });

  it('범위가 없으면 공장은 「전체」로 열려 고를 수 있고, 고른 공장은 주소와 조회에 실린다', async () => {
    const user = userEvent.setup();
    const { requests } = render({
      orders: [{ ...REVIEW, plantId: 8402 }],
      plants: SYN_PLANTS,
    });

    const row = await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    /* 목록에는 공장 열이 없다. 품목은 코드와 이름을 열로 나눠 보인다. */
    expect(screen.queryByRole('columnheader', { name: '공장' })).toBeNull();
    expect(screen.getByRole('columnheader', { name: t.list.columns.itemCode })).toBeVisible();
    expect(screen.getByRole('columnheader', { name: t.list.columns.itemName })).toBeVisible();
    expect(within(row).getByText('SYN-ITEM')).toBeVisible();
    expect(within(row).getByText('합성 품목')).toBeVisible();
    /* 품목 유형(제품 · 반제품)은 코드값 이름으로 보인다. */
    expect(screen.getByRole('columnheader', { name: t.list.columns.itemType })).toBeVisible();
    expect(await within(row).findByText('반제품')).toBeVisible();
    /* 공장은 「조건 더보기」에 접혀 있다(C-6). */
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    const plant = screen.getByLabelText(t.filters.plant);
    expect(plant).toBeVisible();
    expect(plant).toBeEnabled();
    expect(plant).toHaveTextContent(t.filters.allPlants);

    await user.click(plant);
    await user.click(await screen.findByRole('option', { name: '합성 공장 나' }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('plant=8402'));
    await waitFor(() => expect(listPlantIds(requests)).toContain('8402'));
    expect(listPlantIds(requests)[0]).toBeNull();
  });

  it('범위 안 공장이 하나면 그 공장으로 정해지고 바꿀 수 없으며, 공장 열과 주소 값은 없다', async () => {
    const { requests } = render(
      { orders: [{ ...REVIEW, plantId: 8401 }], plants: SYN_PLANTS },
      '/production/production-orders',
      [{ businessUnitId: 8301, plantId: 8401 }],
    );

    await screen.findByRole('link', { name: t.list.openRow('SYN-PO-701') });
    const plant = screen.getByLabelText(t.filters.plant);
    await waitFor(() => expect(plant).toHaveTextContent('합성 공장 가'));
    expect(plant).toBeDisabled();
    expect(screen.queryByRole('columnheader', { name: '공장' })).toBeNull();
    expect(screen.getByTestId('location')).not.toHaveTextContent('plant=');
    /* 바꿀 수 없는 범위라 접힌 칸의 칩도, 「초기화」도 세우지 않는다. */
    expect(screen.queryByText(t.filters.plantChip('합성 공장 가'))).toBeNull();
    expect(
      within(screen.getByRole('region', { name: t.filters.pane })).queryByRole('button', {
        name: messages.common.reset,
      }),
    ).toBeNull();
    /* 목록과 칩 건수가 모두 그 공장으로 걸린다. */
    await waitFor(() => expect(listPlantIds(requests).at(-1)).toBe('8401'));
    expect(countPlantIds(requests).slice(-3)).toEqual(['8401', '8401', '8401']);
  });

  it('접힌 공장 조건만 칩이 되고, ×는 공장만 풀어 다시 조회한다 — 보이는 칸(번호)은 칩이 없다', async () => {
    const user = userEvent.setup();
    const { requests } = render(
      { orders: [{ ...REVIEW, plantId: 8402 }], plants: SYN_PLANTS },
      '/production/production-orders?q=SYN&plant=8402',
    );

    const filterPane = screen.getByRole('region', { name: t.filters.pane });
    expect(await within(filterPane).findByText(t.filters.plantChip('합성 공장 나'))).toBeVisible();
    /* 칩은 공장 하나뿐이다 — 보이는 칸의 번호는 칩으로 겹쳐 적지 않는다. */
    expect(within(filterPane).getAllByRole('button', { name: /조건 제거$/ })).toHaveLength(1);
    expect(screen.getByLabelText(t.filters.plant)).not.toBeVisible();

    await user.click(
      within(filterPane).getByRole('button', {
        name: messages.common.filterMore.remove(t.filters.plantChip('합성 공장 나')),
      }),
    );

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        /^\/production\/production-orders\?q=SYN$/,
      ),
    );
    await waitFor(() => expect(listPlantIds(requests).at(-1)).toBeNull());
    expect(within(filterPane).queryByText(t.filters.plantChip('합성 공장 나'))).toBeNull();
  });

  it('「초기화」는 조건 줄의 칸이 처음 값과 다를 때만 보이고, 펼치면 칩을 거둔다', async () => {
    const user = userEvent.setup();
    render({ orders: [REVIEW], plants: SYN_PLANTS }, '/production/production-orders?plant=8402');

    const filterPane = screen.getByRole('region', { name: t.filters.pane });
    /* 걸린 공장이 있으니 처음 값과 다르다. */
    expect(within(filterPane).getByRole('button', { name: messages.common.reset })).toBeVisible();
    await user.click(
      within(filterPane).getByRole('button', { name: messages.common.filterMore.open }),
    );
    expect(within(filterPane).queryByText(t.filters.plantChip('합성 공장 나'))).toBeNull();
    expect(screen.getByLabelText(t.filters.plant)).toBeVisible();
    await user.click(within(filterPane).getByRole('button', { name: messages.common.reset }));

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/production\/production-orders$/),
    );
    expect(within(filterPane).queryByRole('button', { name: messages.common.reset })).toBeNull();

    await user.type(within(filterPane).getByLabelText(t.filters.q), 'S');
    expect(within(filterPane).getByRole('button', { name: messages.common.reset })).toBeVisible();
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
    await user.click(within(ready).getByRole('checkbox'));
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
      '주문 1,000 EA 중 600 EA만 계획되었습니다. 생산계획 단계에서 남은 수량을 계획해야 합니다.',
    );
    expect(reasonHelpText([{ code: 'QTY_REMAINING' }])).toBe(
      '확정한 계획 수량이 주문 수량보다 적습니다. 생산계획 단계에서 남은 수량을 계획해야 합니다.',
    );
  });

  it('사유가 여럿이면 줄을 바꿔 모두 말한다', () => {
    expect(
      reasonHelpText([{ code: 'BOM_MISSING' }, { code: 'ROUTING_MISSING' }]).split('\n'),
    ).toEqual([
      '이 품목의 기본 BOM이 없거나 둘 이상입니다. 품목·BOM 정보에서 기본 BOM을 하나로 지정해야 합니다.',
      '이 품목에 쓸 수 있는 공정(Routing)이 없습니다. 공정(Routing) 화면에서 등록해야 합니다.',
    ]);
  });

  it('모르는 사유 코드는 빈 칩이나 undefined 대신 코드와 일반 안내를 보인다', () => {
    expect(reasonLabel('NEW_CODE')).toBe('조치 필요(NEW_CODE)');
    expect(reasonLabel('more')).toBe('조치 필요(more)');
    expect(reasonHelpText([{ code: 'NEW_CODE' }])).toBe(
      '처리 화면을 열어 남은 일을 확인해야 합니다.',
    );
    expect(reasonLabel('BOM_MISSING')).toBe('기본 BOM 지정 필요');
  });
});
