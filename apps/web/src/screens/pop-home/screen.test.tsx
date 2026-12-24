import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import { PopIdentityProvider, UNKNOWN_POP_IDENTITY } from '../../patterns/pop-identity';
import { POP_SCREENS } from '../../patterns/pop-screen-catalog';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { PopHomeScreen } from './screen';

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
  it('Q21 인사, 남은 작업, 이 단말이 갈 수 있는 바로가기만 보인다', async () => {
    setup({ workStart: 3 });

    expect(screen.getByRole('heading', { name: t.greeting('2048') })).toBeInTheDocument();
    expect(screen.queryByText(/사번을 입력해 주세요/u)).toBeNull();
    expect(screen.getByText(t.greetingSub)).toBeInTheDocument();
    const remaining = await within(
      screen.getByRole('region', { name: new RegExp(`^${t.remainingTitle}`, 'u') }),
    ).findByRole('button', { name: messages.popChrome.remaining.count('작업지시 목록', 3) });
    expect(remaining).toHaveTextContent(t.remainingCount(3));

    const shortcuts = within(screen.getByRole('region', { name: t.shortcutsTitle }));
    expect(
      shortcuts
        .getAllByRole('button')
        .filter((button) => button.classList.contains('home-tile'))
        .map((tile) => tile.querySelector('.name')?.textContent),
    ).toEqual(['작업지시 목록', '작업 이력']);
  });

  it('남은 작업·바로가기를 누르면 그 화면으로 간다', async () => {
    const user = userEvent.setup();
    setup({ workStart: 3 });

    await user.click(
      await within(
        screen.getByRole('region', { name: new RegExp(`^${t.remainingTitle}`, 'u') }),
      ).findByRole('button', { name: messages.popChrome.remaining.count('작업지시 목록', 3) }),
    );
    expect(screen.getByText('지금: /pop/work-start')).toBeInTheDocument();
  });

  it('사번을 모르면 홈 내용은 그대로 보이고 바로가기 · 다음 작업이 잠긴다', async () => {
    renderWithProviders(
      <PopIdentityProvider value={UNKNOWN_POP_IDENTITY}>
        <PopHomeScreen />
        <Here />
      </PopIdentityProvider>,
      {
        fetch: createStubFetch([
          {
            match: (request) => request.url.endsWith('/app/sessions/current'),
            respond: () => jsonResponse(SESSION),
          },
        ]),
        route: '/pop/home',
      },
    );

    const shortcuts = await screen.findByRole('region', { name: t.shortcutsTitle });
    await waitFor(() => {
      expect(within(shortcuts).getAllByRole('button').length).toBeGreaterThan(1);
    });
    const tiles = within(shortcuts)
      .getAllByRole('button')
      .filter((button) => button.classList.contains('home-tile'));
    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) expect(tile).toBeDisabled();
    expect(screen.getByText('지금: /pop/home')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: t.greetingAnonymous })).toBeInTheDocument();
    const hint = screen.getByText(
      (_, element) =>
        element?.tagName === 'P' &&
        element.textContent === t.greetingLoginHint.replace('{login}', messages.popChrome.login),
    );
    expect(within(hint).getByText(messages.popChrome.login)).toHaveClass('pu-chip');
    expect(within(hint).queryByRole('button')).toBeNull();
    expect(screen.queryByText(t.greetingSub)).toBeNull();
  });

  it('남은 작업이 없으면 그렇게 말한다', async () => {
    setup({});

    await waitFor(() => {
      expect(screen.getByRole('region', { name: t.shortcutsTitle })).toBeInTheDocument();
    });
    expect(screen.getByText(t.remainingNone)).toBeInTheDocument();
  });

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

  it('다음 작업은 계획 시작이 오늘인 대기 W/O 를 먼저 고르고, 없으면 가장 오래된 대기 W/O 다', async () => {
    const today = { ...NEXT, workOrderId: 902, workOrderNo: 'WO-TODAY-0001' };
    setup({}, EQUIPMENT, [], null, NEXT, today);

    const card = within(await screen.findByRole('region', { name: t.statusTitle }));
    expect(await card.findByText('WO-TODAY-0001')).toBeInTheDocument();
    expect(card.queryByText(NEXT.workOrderNo)).toBeNull();
  });

  it('오늘 계획한 대기 W/O 가 없으면 다음 작업은 가장 오래된 대기 W/O 다', async () => {
    setup({}, EQUIPMENT, [], null, NEXT, null);

    const card = within(await screen.findByRole('region', { name: t.statusTitle }));
    expect(await card.findByText(NEXT.workOrderNo)).toBeInTheDocument();
  });

  it('다음 작업이 긴급 W/O 면 작업지시 목록을 「긴급」 보기로 연다', async () => {
    const user = userEvent.setup();
    setup({}, EQUIPMENT, [], null, { ...NEXT, workOrderTypeCode: 'EMERGENCY' });

    const card = within(await screen.findByRole('region', { name: t.statusTitle }));
    await user.click(await card.findByRole('button', { name: new RegExp(NEXT.workOrderNo, 'u') }));
    expect(screen.getByText('지금: /pop/work-start')).toBeInTheDocument();
    expect(screen.getByText('주소 조건: ?type=emergency')).toBeInTheDocument();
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

  it('지난 작업지시가 많으면 오늘 것이 든 묶음까지 받아 이어 보인다', async () => {
    const user = userEvent.setup();
    const queries: URL[] = [];
    setup({}, EQUIPMENT, queries, null, NEXT, NEXT, 40);

    const card = within(await screen.findByRole('region', { name: t.statusTitle }));
    await user.click(await card.findByRole('button', { name: new RegExp(`^${t.waiting}`, 'u') }));
    await waitFor(() => {
      expect(card.getAllByRole('listitem')).toHaveLength(60);
    });

    const pages = queries
      .filter(
        (url) =>
          url.searchParams.get('withProgress') === 'true' &&
          url.searchParams.get('statusCode') === 'RELEASED',
      )
      .map((url) => `${url.searchParams.get('page') ?? ''}:${url.searchParams.get('size') ?? ''}`);
    expect(pages).toEqual(['1:30', '2:30']);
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
      expect(tileNames()).toEqual(['작업지시 목록', '작업 이력']);
    });

    await user.click(shortcuts().getByRole('button', { name: t.edit }));
    await user.click(shortcuts().getByRole('button', { name: t.editPicked('작업 이력') }));
    await user.click(shortcuts().getByRole('button', { name: '비가동 실적 입력' }));
    await user.click(shortcuts().getByRole('button', { name: t.editDone }));

    expect(tileNames()).toEqual(['작업지시 목록', '비가동 실적 입력']);
    expect(JSON.parse(window.localStorage.getItem('omf.pop.home.shortcuts') ?? 'null')).toEqual([
      '/pop/work-start',
      '/pop/downtime',
    ]);

    await user.click(shortcuts().getByRole('button', { name: t.edit }));
    await user.click(shortcuts().getByRole('button', { name: t.editReset }));
    await user.click(shortcuts().getByRole('button', { name: t.editDone }));
    expect(tileNames()).toEqual(['작업지시 목록', '작업 이력']);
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

const setupWarehouse = (codes: readonly string[], calls: URL[] = []) =>
  renderWithProviders(
    <PopIdentityProvider
      value={{ ...UNKNOWN_POP_IDENTITY, workerNo: '2048', plantId: 1001, warehouseId: 31 }}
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
          match: (request) => new URL(request.url).pathname === '/logistics/split-material-lots',
          respond: () =>
            jsonResponse({ items: [], page: { page: 1, size: 1, total: 21 }, unprintedCount: 21 }),
        },
        {
          match: (request) => new URL(request.url).pathname === '/inventory/balances',
          respond: (request) => {
            calls.push(new URL(request.url));
            return jsonResponse({
              items: [],
              page: { page: 1, size: 1, total: 12 },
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

describe('PopHomeScreen — 창고 단말 홈(점검 2 · 안 A)', () => {
  it('생산 현황 대신 창고 남은 작업 · 이 창고 재고 · 창고 바로가기를 보인다', async () => {
    const calls: URL[] = [];
    setupWarehouse(WAREHOUSE_CODES, calls);

    await waitFor(() => {
      expect(remainingRows()).toHaveLength(3);
    });
    const rows = remainingRows();
    expect(rows[0]).toHaveTextContent(t.remainingHints['/pop/goods-issue-qr'] ?? '');
    expect(rows[0]).toHaveTextContent(t.remainingCount(21));
    expect(rows[1]).toHaveTextContent(t.remainingCount(2));
    expect(rows[2]).toHaveTextContent(t.remainingHints['/pop/material-lot-label'] ?? '');
    expect(rows[2]).toHaveTextContent(t.remainingCount(1));

    const stock = screen.getByRole('region', { name: new RegExp(`^${t.stockTitle}`, 'u') });
    expect(await within(stock).findByText(t.stockItemCount(12))).toBeInTheDocument();
    expect(within(stock).getByText(t.stockLotCount(48))).toBeInTheDocument();
    const balance = calls.find((url) => url.pathname === '/inventory/balances');
    expect(balance?.searchParams.get('warehouseId')).toBe('31');
    expect(balance?.searchParams.get('groupBy')).toBe('ITEM');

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

  it('창고 단말의 바로가기 편집은 홈에 보이는 화면만 고른 것으로 보인다', async () => {
    const user = userEvent.setup();
    setupWarehouse(WAREHOUSE_CODES);

    const card = within(
      await screen.findByRole('region', { name: new RegExp(`^${t.shortcutsTitle}`, 'u') }),
    );
    await user.click(card.getByRole('button', { name: t.edit }));

    expect(card.getAllByRole('button', { pressed: true })).toHaveLength(6);
    expect(card.getByText(t.editCount(6, 6))).toBeInTheDocument();
  });

  it('재고 조회 화면이 없는 창고 단말은 재고 칸 없이 남은 작업만 넓게 보인다', async () => {
    const calls: URL[] = [];
    setupWarehouse(['P-01-02', 'P-04-06'], calls);

    await waitFor(() => {
      expect(remainingRows()).toHaveLength(2);
    });
    expect(screen.queryByRole('region', { name: new RegExp(`^${t.stockTitle}`, 'u') })).toBeNull();
    expect(calls.some((url) => url.pathname === '/inventory/balances')).toBe(false);
  });

  it('재고 조회 열기를 누르면 재고 조회 화면으로 간다', async () => {
    const user = userEvent.setup();
    setupWarehouse(WAREHOUSE_CODES);

    await user.click(await screen.findByRole('button', { name: t.stockOpen }));
    expect(screen.getByText('지금: /pop/stock')).toBeInTheDocument();
  });
});
