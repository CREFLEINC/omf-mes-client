import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider, UNKNOWN_POP_IDENTITY } from '../../patterns/pop-identity';
import { POP_SCREENS } from '../../patterns/pop-screen-catalog';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import type { PickingOrder } from './issue-requests';
import { PopHomeScreen } from './screen';
import { rememberPopViewMode } from '../../patterns/pop-view-mode';

const t = messages.popChrome.home;

const SESSION = {
  userId: 1001,
  loginId: 'pop.terminal',
  userName: '합성 단말',
  scopes: [{ businessUnitId: 1001 }],
  permissions: ['P-02-01', 'P-02-04', 'P-02-17', 'P-05-02'],
};

const Here = () => {
  const { pathname, search, state } = useLocation();
  return (
    <>
      <p>지금: {pathname}</p>
      {search !== '' && <p>주소 조건: {search}</p>}
      {state !== null && <p>넘긴 것: {JSON.stringify(state)}</p>}
    </>
  );
};

const EQUIPMENT = { equipmentId: 31, equipmentCode: 'EQ-31', equipmentName: '조립 1호기' };

const TOTALS: Record<string, number> = { IN_PROGRESS: 1, RELEASED: 5, 'COMPLETED,CLOSED': 3 };

const NEXT = {
  workOrderId: 77,
  workOrderNo: 'WO-20261117-0003',
  itemId: 9,
  itemCode: 'FG-COVER',
  orderQty: 200,
};

const setup = (
  counts: Record<string, number>,
  equipment: typeof EQUIPMENT | null = null,
  workOrderQueries: URL[] = [],
  terminalId: number | null = null,
  next: Record<string, unknown> = NEXT,
  todayNext: Record<string, unknown> | null = next,
  earlier = 0,
) =>
  renderWithProviders(
    <PopIdentityProvider
      value={{ ...UNKNOWN_POP_IDENTITY, terminalId, workerNo: '2048', equipment }}
    >
      <PopHomeScreen />
      <Here />
    </PopIdentityProvider>,
    {
      fetch: createStubFetch([
        {
          match: (request) => request.url.endsWith('/app/sessions/current'),
          respond: () => jsonResponse(SESSION),
        },
        {
          match: (request) => new URL(request.url).pathname === '/production/work-orders',
          respond: (request) => {
            const url = new URL(request.url);
            workOrderQueries.push(url);
            const status = url.searchParams.get('statusCode') ?? '';
            const todayOnly = url.searchParams.get('plannedStartFrom') !== null;
            if (earlier > 0 && status === 'RELEASED' && !todayOnly) {
              const page = Number(url.searchParams.get('page'));
              const size = Number(url.searchParams.get('size'));
              const isEarlierOnly = url.searchParams.get('plannedStartTo') !== null;

              return jsonResponse({
                items: Array.from({ length: size }, (_, index) => ({
                  ...NEXT,
                  workOrderId: (page - 1) * size + index + 1000,
                })),
                page: { page, size, total: isEarlierOnly ? earlier : earlier + 60 },
              });
            }
            return jsonResponse({
              items:
                status !== 'RELEASED'
                  ? []
                  : todayOnly
                    ? todayNext === null
                      ? []
                      : [todayNext]
                    : [next],
              page: { page: 1, size: 1, total: TOTALS[status] ?? 0 },
            });
          },
        },
        {
          match: (request) => new URL(request.url).pathname === '/app/terminal-work-counts',
          respond: () =>
            jsonResponse({
              workStart: 0,
              emergencyWorkOrder: 0,
              reworkResult: 0,
              oqcInspection: 0,
              ...counts,
            }),
        },
      ]),
      route: '/pop/home',
    },
  );

afterEach(() => {
  window.localStorage.clear();
});

describe('PopHomeScreen — 홈(#291)', () => {
  it('오늘 작업 현황 — 이 단말 설비의 진행 중·대기·완료 수와 다음 작업을 보인다', async () => {
    const user = userEvent.setup();
    const queries: URL[] = [];
    setup({}, EQUIPMENT, queries);

    const card = within(await screen.findByRole('region', { name: t.statusTitle }));
    expect(await card.findByText(t.statusCount(5))).toBeInTheDocument();
    expect(card.getByText(t.statusCount(1))).toBeInTheDocument();
    expect(card.getByText(t.statusCount(3))).toBeInTheDocument();
    expect(card.getByText(NEXT.workOrderNo)).toBeInTheDocument();
    expect(card.getByText(t.nextPlan('FG-COVER', '200'))).toBeInTheDocument();

    const counts = queries.filter(
      (url) =>
        url.searchParams.get('withProgress') === null &&
        url.searchParams.get('plannedStartFrom') === null &&
        url.searchParams.get('plannedStartTo') === null,
    );
    expect(counts.map((url) => url.searchParams.get('statusCode')).sort()).toEqual([
      'COMPLETED,CLOSED',
      'IN_PROGRESS',
      'RELEASED',
    ]);
    const today = queries.find((url) => url.searchParams.get('plannedStartFrom') !== null);
    expect(today?.searchParams.get('statusCode')).toBe('RELEASED');
    expect(today?.searchParams.get('plannedStartTo')).not.toBeNull();
    for (const url of queries) {
      const done = url.searchParams.get('statusCode') === 'COMPLETED,CLOSED';
      expect(url.searchParams.get('open')).toBe(done ? null : 'true');
      if (done) expect(url.searchParams.get('updatedSince')).not.toBeNull();
      expect(url.searchParams.get('plannedEquipmentId')).toBe('31');
      expect(url.searchParams.get('includeUnplannedEquipment')).toBe('true');
    }

    await user.click(card.getByRole('button', { name: new RegExp(NEXT.workOrderNo, 'u') }));
    expect(screen.getByText('지금: /pop/work-start')).toBeInTheDocument();
    expect(
      screen.getByText(
        `넘긴 것: ${JSON.stringify({ workOrderId: NEXT.workOrderId, allEquipment: false })}`,
      ),
    ).toBeInTheDocument();
  });

  it('진행 중·대기·완료 칸을 누르면 그 작업지시를 아래에 보이고, 줄을 누르면 작업지시 목록으로 간다', async () => {
    const user = userEvent.setup();
    const queries: URL[] = [];
    setup({}, EQUIPMENT, queries);

    const card = within(await screen.findByRole('region', { name: t.statusTitle }));
    const tile = (label: string) =>
      card.getByRole('button', { name: new RegExp(`^${label}`, 'u'), pressed: undefined });
    expect(tile(t.inProgress)).toHaveAttribute('aria-pressed', 'true');
    expect(await card.findByText(t.listEmpty)).toBeInTheDocument();

    await user.click(tile(t.waiting));
    expect(tile(t.waiting)).toHaveAttribute('aria-pressed', 'true');
    const row = await card.findByRole('button', { name: new RegExp(`${t.listPlan('200')}$`, 'u') });
    const listed = queries.filter((url) => url.searchParams.get('withProgress') === 'true');
    expect(listed.map((url) => url.searchParams.get('statusCode'))).toEqual([
      'IN_PROGRESS',
      'RELEASED',
    ]);
    for (const url of listed) {
      expect(url.searchParams.get('open')).toBe('true');
      expect(url.searchParams.get('plannedEquipmentId')).toBe('31');
    }

    await user.click(row);
    expect(screen.getByText('지금: /pop/work-start')).toBeInTheDocument();
    expect(
      screen.getByText(
        `넘긴 것: ${JSON.stringify({ workOrderId: NEXT.workOrderId, allEquipment: false })}`,
      ),
    ).toBeInTheDocument();
  });

  it('설비가 지정된 단말은 [전체 설비]로 바꿔 전체를 셀 수 있다', async () => {
    const user = userEvent.setup();
    const queries: URL[] = [];
    setup({}, EQUIPMENT, queries, 7);

    const toggle = within(await screen.findByRole('tablist', { name: t.statusScopeLabel }));
    expect(toggle.getByRole('tab', { name: t.statusMyEquipment('조립 1호기') })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await waitFor(() => expect(queries).toHaveLength(6));

    await user.click(toggle.getByRole('tab', { name: t.statusEveryEquipment }));
    await waitFor(() => expect(queries).toHaveLength(12));
    for (const url of queries.slice(6)) {
      expect(url.searchParams.get('plannedEquipmentId')).toBeNull();
    }
  });

  it('단말에 설비가 없으면 전체 설비로 세고 그렇다고 적는다', async () => {
    const queries: URL[] = [];
    setup({}, null, queries, 7);

    const card = within(
      await screen.findByRole('region', { name: new RegExp(t.statusTitle, 'u') }),
    );
    expect(card.getByText(t.statusAllEquipment)).toBeInTheDocument();
    expect(await card.findByText(t.statusCount(5))).toBeInTheDocument();
    for (const url of queries) {
      expect(url.searchParams.get('plannedEquipmentId')).toBeNull();
    }
  });

  it('[편집]으로 바로가기를 빼고 넣으면 단말에 남고, [기본 설정]으로 되돌린다', async () => {
    const user = userEvent.setup();
    setup({}, EQUIPMENT);

    const shortcuts = () =>
      within(screen.getByRole('region', { name: new RegExp(t.shortcutsTitle, 'u') }));
    const tileNames = () =>
      shortcuts()
        .getAllByRole('button')
        .filter((button) => button.classList.contains('home-tile'))
        .map((tile) => tile.querySelector('.name')?.textContent);

    await waitFor(() => {
      expect(tileNames()).toEqual(['W/O 목록', '작업 이력']);
    });

    await user.click(shortcuts().getByRole('button', { name: t.edit }));
    await user.click(shortcuts().getByRole('button', { name: t.editPicked('작업 이력') }));
    await user.click(shortcuts().getByRole('button', { name: '비가동 실적 입력' }));
    await user.click(shortcuts().getByRole('button', { name: t.editDone }));

    expect(tileNames()).toEqual(['W/O 목록', '비가동 실적 입력']);
    expect(JSON.parse(window.localStorage.getItem('omf.pop.home.shortcuts') ?? 'null')).toEqual([
      '/pop/work-start',
      '/pop/downtime',
    ]);

    await user.click(shortcuts().getByRole('button', { name: t.edit }));
    await user.click(shortcuts().getByRole('button', { name: t.editReset }));
    await user.click(shortcuts().getByRole('button', { name: t.editDone }));
    expect(tileNames()).toEqual(['W/O 목록', '작업 이력']);
    expect(window.localStorage.getItem('omf.pop.home.shortcuts')).toBeNull();
  });
});

const WAREHOUSE_CODES = [
  'P-01-01',
  'P-01-02',
  'P-01-03',
  'P-06-01',
  'P-06-02',
  'P-06-04',
  'P-04-06',
];

const ISSUE_ORDER = {
  pickingOrderId: 501,
  sourceDocumentTypeCode: 'MATERIAL_ISSUE_REQUEST',
  itemCount: 3,
  pickedLotCount: 0,
  stockAvailable: true,
  requiredAt: null,
  toWarehouse: { warehouseId: 41, warehouseCode: 'SYN-WH41', warehouseName: '합성 창고' },
  leadItem: { itemId: 9, itemCode: 'SYN-ITEM', itemName: '합성 자재' },
} as Partial<PickingOrder>;

const setupWarehouse = (
  codes: readonly string[],
  calls: URL[] = [],
  pickingOrders: () => Response = () =>
    jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } }),
  workerNo: string | null = '2048',
  warehouseTypeCode = 'MATERIAL',
) =>
  renderWithProviders(
    <PopIdentityProvider
      value={{
        ...UNKNOWN_POP_IDENTITY,
        workerNo,
        plantId: 1001,
        warehouseId: 31,
        warehouses: [
          {
            warehouseId: 31,
            warehouseCode: 'SYN-WH31',
            warehouseName: '합성 창고',
            warehouseTypeCode,
          },
        ],
      }}
    >
      <PopHomeScreen />
      <Here />
    </PopIdentityProvider>,
    {
      fetch: createStubFetch([
        {
          match: (request) => request.url.endsWith('/app/sessions/current'),
          respond: () => jsonResponse({ ...SESSION, permissions: codes }),
        },
        {
          match: (request) => new URL(request.url).pathname === '/app/terminal-work-counts',
          respond: () => jsonResponse({ oqcInspection: 2, workStart: 0 }),
        },
        {
          match: (request) => new URL(request.url).pathname === '/logistics/material-lot-pairs',
          respond: () =>
            jsonResponse({
              items: [],
              page: { page: 1, size: 1, total: 0 },
              summary: { unprintedCount: 1 },
            }),
        },
        {
          match: (request) => new URL(request.url).pathname === '/logistics/print-labels',
          respond: () =>
            jsonResponse({
              items: [],
              page: { page: 1, size: 1, total: 21 },
              kindCounts: { split: 21, bundle: 0, cart: 0, direct: 0 },
              otherStateTotal: null,
            }),
        },
        {
          match: (request) => new URL(request.url).pathname === '/logistics/picking-orders',
          respond: (request) => {
            calls.push(new URL(request.url));
            return pickingOrders();
          },
        },
        {
          match: (request) => new URL(request.url).pathname === '/inventory/balances',
          respond: (request) => {
            const url = new URL(request.url);
            calls.push(url);
            const isHeldOnly = url.searchParams.get('heldOnly') === 'true';
            const isInTransit = url.searchParams.get('inventoryStatusCode') === 'IN_TRANSIT';
            return jsonResponse({
              items: [],
              page: { page: 1, size: 1, total: isInTransit ? 4 : isHeldOnly ? 2 : 12 },
              summary: {
                itemCount: 12,
                lotCount: 48,
                onHandQty: 0,
                availableQty: 0,
                blockedQty: 0,
                asOf: '2026-12-15T05:02:00Z',
              },
            });
          },
        },
        {
          match: (request) => new URL(request.url).pathname === '/inventory/material-stocks',
          respond: (request) => {
            calls.push(new URL(request.url));
            return jsonResponse({
              items: [],
              page: { page: 1, size: 1, total: 12 },
              counts: {
                all: 12,
                none: 0,
                short: 0,
                enough: 12,
                notRequired: 0,
                requestShort: 3,
                incoming: 7,
              },
              producibleQty: null,
            });
          },
        },
        {
          match: (request) => new URL(request.url).pathname === '/production/work-orders',
          respond: (request) => {
            calls.push(new URL(request.url));
            return jsonResponse({ items: [], page: { page: 1, size: 1, total: 0 } });
          },
        },
      ]),
      route: '/pop/home',
    },
  );

const remainingRows = (): HTMLElement[] =>
  within(screen.getByRole('region', { name: new RegExp(`^${t.remainingTitle}`, 'u') }))
    .queryAllByRole('button')
    .filter((button) => button.classList.contains('home-row'));

describe('PopHomeScreen — 창고 단말 홈', () => {
  beforeEach(() => {
    rememberPopViewMode('pop');
  });

  it('생산 현황 대신 출고 요청 · 확인할 재고 · 남은 작업 · 창고 바로가기를 보인다', async () => {
    const calls: URL[] = [];
    setupWarehouse(WAREHOUSE_CODES, calls);

    await waitFor(() => {
      expect(remainingRows()).toHaveLength(3);
    });
    const rows = remainingRows();
    expect(rows[0]).toHaveTextContent(t.remainingCount(21));
    expect(rows[1]).toHaveTextContent(t.remainingCount(2));
    expect(rows[2]).toHaveTextContent(t.remainingCount(1));

    const stock = screen.getByRole('region', { name: new RegExp(`^${t.stockTitle}`, 'u') });
    expect(await within(stock).findByText(t.stockItemCount(2))).toBeInTheDocument();
    expect(
      await within(stock).findByRole('button', {
        name: `${t.stockRequestShort}${t.stockItemCount(3)}`,
      }),
    ).toBeInTheDocument();
    expect(
      within(stock).getByRole('button', { name: `${t.stockIncoming}${t.stockItemCount(7)}` }),
    ).toBeInTheDocument();
    const [materialQuery] = calls.filter((url) => url.pathname === '/inventory/material-stocks');
    expect(materialQuery?.searchParams.get('plantId')).toBe('1001');
    expect(materialQuery?.searchParams.get('warehouseId')).toBe('31');
    expect(await within(stock).findByText(t.stockTotals(12, 48))).toBeInTheDocument();
    const balances = calls.filter((url) => url.pathname === '/inventory/balances');
    expect(balances.map((url) => url.searchParams.get('warehouseId'))).toEqual(['31', '31']);
    expect(balances.map((url) => url.searchParams.get('groupBy'))).toEqual(['ITEM', 'ITEM']);

    expect(screen.queryByRole('region', { name: new RegExp(`^${t.statusTitle}`, 'u') })).toBeNull();
    expect(calls.some((url) => url.pathname === '/production/work-orders')).toBe(false);

    const tiles = within(screen.getByRole('region', { name: t.shortcutsTitle }))
      .getAllByRole('button')
      .filter((button) => button.classList.contains('home-tile'));
    expect(tiles).toHaveLength(6);
    expect(tiles.map((tile) => tile.querySelector('.name')?.textContent)).toEqual(
      [
        '/pop/material-lot-label',
        '/pop/goods-issue-qr',
        '/pop/material-return',
        '/pop/stock',
        '/pop/location-label',
        '/pop/label-history',
      ].map((path) => POP_SCREENS.find((each) => each.path === path)?.name),
    );
  });

  it('생산 창고 단말의 입고 예정은 미입고 발주가 아니라 그 창고로 이동 중인 품목 수다', async () => {
    const calls: URL[] = [];
    setupWarehouse(WAREHOUSE_CODES, calls, undefined, '2048', 'PRODUCTION');

    expect(
      await screen.findByRole('button', { name: `${t.stockIncoming}${t.stockItemCount(4)}` }),
    ).toBeInTheDocument();
    const inTransit = calls.find(
      (url) => url.searchParams.get('inventoryStatusCode') === 'IN_TRANSIT',
    );
    expect(inTransit?.searchParams.get('warehouseId')).toBe('31');
    expect(inTransit?.searchParams.get('groupBy')).toBe('ITEM');
  });

  it('재고 조회 화면이 없는 창고 단말은 재고 칸 없이 출고 요청과 남은 작업을 보인다', async () => {
    const calls: URL[] = [];
    setupWarehouse(['P-01-02', 'P-04-06'], calls);

    await waitFor(() => {
      expect(remainingRows()).toHaveLength(2);
    });
    expect(screen.queryByRole('region', { name: new RegExp(`^${t.stockTitle}`, 'u') })).toBeNull();
    expect(calls.some((url) => url.pathname === '/inventory/balances')).toBe(false);
  });

  it('이 창고에서 피킹이 끝나지 않은 자재 출고 요청만 조회해 보인다', async () => {
    const calls: URL[] = [];
    setupWarehouse(WAREHOUSE_CODES, calls, () =>
      jsonResponse({
        items: [
          { ...ISSUE_ORDER, itemCount: 3, pickedItemCount: 2, pickedLotCount: 4 },
          { ...ISSUE_ORDER, pickingOrderId: 502, sourceDocumentTypeCode: 'SHIPMENT_REQUEST' },
        ],
        page: { page: 1, size: 100, total: 2 },
      }),
    );

    const table = within(await screen.findByRole('table', { name: t.issueTitle }));
    expect(table.getAllByRole('row')).toHaveLength(2);
    expect(table.getByText(t.issuePicking(2, 3))).toBeInTheDocument();

    const [query] = calls.filter((url) => url.pathname === '/logistics/picking-orders');
    expect(query?.searchParams.get('statusCode')).toBe('REGISTERED');
    expect(query?.searchParams.get('warehouseId')).toBe('31');
    expect(query?.searchParams.get('wholeLot')).toBeNull();
  });

  it('출고 요청을 조회할 수 없어도 재고와 남은 작업은 그대로 쓴다', async () => {
    setupWarehouse(WAREHOUSE_CODES, [], () => jsonResponse({}, { status: 403 }));

    expect(await screen.findByText(t.issueFailed)).toBeInTheDocument();
    await waitFor(() => {
      expect(remainingRows()).toHaveLength(3);
    });
  });
});

describe('PopHomeScreen — PC 모드', () => {
  it('홈 없이 창고의 첫 화면인 재고 조회로 바로 간다', async () => {
    setupWarehouse(WAREHOUSE_CODES);

    expect(await screen.findByText(/^지금: \/pop\/stock$/u)).toBeInTheDocument();
  });

  it('사번이 없으면 첫 화면으로 넘기지 않고 로그인을 안내한다', async () => {
    setupWarehouse(WAREHOUSE_CODES, [], undefined, null);

    expect(await screen.findByText(t.greetingAnonymous)).toBeInTheDocument();
    expect(screen.getByText(/^지금: \/pop\/home$/u)).toBeInTheDocument();
  });
});
