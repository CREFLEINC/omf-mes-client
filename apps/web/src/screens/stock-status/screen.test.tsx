import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { pickDate } from '../../test/date-picker';
import { defaultBusinessPeriod } from './business-period';
import {
  expiredLotDetail,
  heldLotDetail,
  itemFixtures,
  itemViewFixtures,
  locationFixtures,
  locationViewFixtures,
  lotFixtures,
  lotViewFixtures,
  partnerFixtures,
  transactionDetailResponse,
  historyLineEntryFixtures,
  uomFixtures,
  warehouseFixtures,
} from './fixtures';
import { StockStatusScreen } from './screen';
import { openedCountDetailBody } from '../stocktaking/fixtures';
import type { LotDetailView } from './types';
import { SessionProvider } from '../../patterns/session';
import { SYNTHETIC_SESSION } from '../../test/session-harness';

const t = messages.stockStatus;

const ROUTE = '/logistics/stock-status';
const BALANCES_PATH = '/inventory/balances';
const WAREHOUSES_PATH = '/mdm/warehouses';
const LOCATIONS_PATH = '/mdm/locations';
const ITEMS_PATH = '/mdm/items';
const LOTS_PATH = '/trace/lots';
const UOMS_PATH = '/mdm/uoms';
const PARTNERS_PATH = '/mdm/partners';
const LOT_DETAIL_PATH = '/trace/lots/9401';
const TRANSACTIONS_PATH = '/inventory/transaction-lines';

const WITH_WAREHOUSE = '?wh=9101';

const LOT_VIEW = '?wh=9101&view=lot&item=9301';

const WAREHOUSE_LABEL = 'SAMPLE-WH-01 · 합성 자재창고 가';
const ITEM_LABEL = 'SAMPLE-ITEM-01 · 합성 품목 가';
const ITEM_NAME = '합성 품목 가';

interface RecordedRequest {
  method: string;
  url: URL;
}

const createRecordingFetch = (
  routes: StubRoute[],
): { fetch: StubFetch; requests: RecordedRequest[] } => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch(routes);

  const fetch: StubFetch = async (request) => {
    requests.push({ method: request.method, url: new URL(request.url) });

    return stub(request);
  };

  return { fetch, requests };
};

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const listBody = (
  items: unknown[],
  page: Partial<{ page: number; size: number; total: number }> = {},
) => ({ items, page: { page: 1, size: 50, total: items.length, ...page } });

const balanceRoute = (
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, BALANCES_PATH),
  respond: (request) => {
    const groupBy = new URL(request.url).searchParams.get('groupBy');
    const items =
      groupBy === 'LOT'
        ? lotViewFixtures
        : groupBy === 'LOCATION'
          ? locationViewFixtures
          : itemViewFixtures;

    return jsonResponse(listBody(items, page));
  },
});

const failingBalanceRoute = (status: number, body: unknown = { message: '' }): StubRoute => ({
  match: (request) => isGet(request, BALANCES_PATH),
  respond: () => jsonResponse(body, { status }),
});

const lookupRoute = (
  pathname: string,
  items: unknown[],
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse(listBody(items, page)),
});

const failingLookupRoute = (pathname: string): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
});

const lookupRoutes = (): StubRoute[] => [
  lookupRoute(WAREHOUSES_PATH, warehouseFixtures),
  lookupRoute(LOCATIONS_PATH, locationFixtures),
  lookupRoute(ITEMS_PATH, itemFixtures),
  itemDetailRoute(),
  lookupRoute(LOTS_PATH, lotFixtures),
  lookupRoute(UOMS_PATH, uomFixtures),
  lookupRoute(PARTNERS_PATH, partnerFixtures),
];

const itemDetailRoute = (items: { itemId: number }[] = itemFixtures): StubRoute => ({
  match: (request) =>
    request.method === 'GET' && /^\/mdm\/items\/\d+$/.test(new URL(request.url).pathname),
  respond: (request) => {
    const itemId = Number(new URL(request.url).pathname.split('/').at(-1));
    const item = items.find((each) => each.itemId === itemId);

    return item === undefined
      ? jsonResponse({ message: '' }, { status: 404 })
      : jsonResponse({ item, editability: { editableFields: [], readOnlyFields: [] } });
  },
});

const isLotDetailPath = (pathname: string): boolean => /^\/trace\/lots\/\d+$/.test(pathname);

const lotDetailRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname.startsWith(`${LOTS_PATH}/`));

const lotDetailRoute = (detail: LotDetailView): StubRoute => ({
  match: (request) => request.method === 'GET' && isLotDetailPath(new URL(request.url).pathname),
  respond: () => jsonResponse(detail),
});

const isTransactionDetailPath = (pathname: string): boolean =>
  /^\/inventory\/transactions\/[^\/]+\/[^\/]+$/.test(pathname);

const transactionDetailRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => isTransactionDetailPath(request.url.pathname));

const historyRoute = (
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, TRANSACTIONS_PATH),
  respond: () => jsonResponse(listBody(historyLineEntryFixtures, page)),
});

const failingHistoryRoute = (status = 500): StubRoute => ({
  match: (request) => isGet(request, TRANSACTIONS_PATH),
  respond: () => jsonResponse({ message: '' }, { status }),
});

const transactionDetailRoute = (
  detail: components['schemas']['InventoryTransactionDetailResponse'],
): StubRoute => ({
  match: (request) =>
    request.method === 'GET' && isTransactionDetailPath(new URL(request.url).pathname),
  respond: () => jsonResponse(detail),
});

const historyRoutes = (): StubRoute[] => [
  historyRoute(),
  transactionDetailRoute(transactionDetailResponse()),
];

const TODAY = new Date();

const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

const SearchProbe = ({ to }: { to: string }) => {
  const [, setSearchParams] = useSearchParams();

  return (
    <button
      type="button"
      onClick={() => {
        setSearchParams(new URLSearchParams(to));
      }}
    >
      주소 이동
    </button>
  );
};

const BackProbe = () => {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      onClick={() => {
        void navigate(-1);
      }}
    >
      뒤로
    </button>
  );
};

const renderScreen = (
  routes: StubRoute[],
  search = '',
  navigateTo = '',
): { requests: RecordedRequest[]; user: ReturnType<typeof userEvent.setup> } => {
  const { fetch, requests } = createRecordingFetch(routes);

  renderWithProviders(
    <>
      <SessionProvider>
        <StockStatusScreen />
      </SessionProvider>
      <LocationProbe />
      <BackProbe />
      <SearchProbe to={navigateTo} />
    </>,
    { fetch, route: `${ROUTE}${search}`, session: null },
  );

  return { requests, user: userEvent.setup() };
};

const clearItemAndSearch = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByLabelText(t.filterLabels.item));
  await user.click(await screen.findByRole('option', { name: t.filters.all }));
  await user.click(screen.getByRole('button', { name: messages.common.search }));
};

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

const lastQuery = (requests: RecordedRequest[], pathname: string): URLSearchParams | undefined =>
  requestsTo(requests, pathname).at(-1)?.url.searchParams;

const currentLocation = (): string => screen.getByTestId('location').textContent ?? '';

const balanceTable = (): HTMLElement => screen.getByRole('table');

const headerNames = (): string[] =>
  within(balanceTable())
    .getAllByRole('columnheader')
    .map((cell) => (cell.textContent ?? '').replace('drag_indicator', ''));

const sortedHeaderNames = (): string[] =>
  within(balanceTable())
    .getAllByRole('columnheader')
    .filter((cell) => {
      const direction = cell.getAttribute('aria-sort');

      return direction !== null && direction !== 'none';
    })
    .map((cell) => (cell.textContent ?? '').replace('drag_indicator', ''));

describe('StockStatusScreen — 창고를 고르기 전', () => {
  it('잔액 요청이 0회다', async () => {
    const { requests } = renderScreen([balanceRoute(), ...lookupRoutes()]);

    await screen.findByText(t.empty.notQueriedTitle);

    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(0);
  });

  it('들어오면 지금 공장의 재고를 바로 부른다', async () => {
    const { fetch, requests } = createRecordingFetch([
      balanceRoute(),
      ...lookupRoutes(),
      {
        match: (request) => isGet(request, '/mdm/code-values'),
        respond: () => jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } }),
      },
      {
        match: (request) => isGet(request, '/mdm/plants'),
        respond: () =>
          jsonResponse({
            items: [
              {
                plantId: 7,
                plantCode: 'PL11',
                plantName: '부품',
                businessUnitId: 1,
                isActive: true,
              },
            ],
            page: { page: 1, size: 100, total: 1 },
          }),
      },
    ]);
    renderWithProviders(
      <SessionProvider>
        <StockStatusScreen />
        <LocationProbe />
      </SessionProvider>,
      {
        fetch,
        route: ROUTE,
        session: { ...SYNTHETIC_SESSION, scopes: [{ businessUnitId: 1, plantId: 7 }] },
      },
    );

    await waitFor(() => {
      expect(lastQuery(requests, BALANCES_PATH)?.get('plantId')).toBe('7');
    });
    expect(lastQuery(requests, BALANCES_PATH)?.has('warehouseId')).toBe(false);
  });

  it('공장을 모르면 창고 전체 조회를 보내지 않는다', async () => {
    const { requests, user } = renderScreen([balanceRoute(), ...lookupRoutes()]);

    await screen.findByText(t.empty.notQueriedTitle);
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(currentLocation()).toBe(ROUTE);
    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(0);
  });

  it('위치·LOT 참조를 부르지 않는다', async () => {
    const { requests } = renderScreen([balanceRoute(), ...lookupRoutes()]);

    await screen.findByText(t.empty.notQueriedTitle);

    expect(requestsTo(requests, LOCATIONS_PATH)).toHaveLength(0);
    expect(requestsTo(requests, LOTS_PATH)).toHaveLength(0);
    expect(requestsTo(requests, WAREHOUSES_PATH)).toHaveLength(1);
    expect(requestsTo(requests, ITEMS_PATH)).toHaveLength(1);
  });
});

describe('StockStatusScreen — 완제품의 자재 재고', () => {
  const MATERIAL_PATH = '/inventory/material-stocks';
  const PART = {
    itemId: 9301,
    itemCode: 'SAMPLE-ITEM-01',
    itemName: '합성 품목 가',
    itemSpec: null,
    itemTypeCode: 'RAW_MATERIAL',
    uomId: 1,
    uomCode: 'EA',
    onHandQty: 0,
    availableQty: 0,
    reservedQty: 0,
    pickedQty: 0,
    blockedQty: 0,
    inTransitQty: 0,
    openPurchaseQty: 300,
    lastTransactionAt: null,
    status: 'NONE',
    unitRequiredQty: 2,
    requiredQty: 1000,
    regrindQty: 0,
    shortageQty: 1000,
    producibleQty: 0,
  };
  const PLANNED_PATH = '/logistics/material-issue-requests/planned-stock';
  const render = (
    route: string,
    scope: 'material' | 'product' = 'material',
    part: Partial<typeof PART & { unpickedRequestQty: number }> = {},
    counts: unknown[] = [],
  ) => {
    const { fetch, requests } = createRecordingFetch([
      {
        match: (request) => isGet(request, MATERIAL_PATH),
        respond: () =>
          jsonResponse({
            ...listBody([{ ...PART, ...part }]),
            counts: { all: 1, none: 1, short: 0, enough: 0, notRequired: 0 },
            producibleQty: 0,
          }),
      },
      lookupRoute('/inventory/counts', counts),
      lookupRoute('/planning/boms:where-used', []),
      lookupRoute(PLANNED_PATH, []),
      lookupRoute('/logistics/purchase-order-lines', []),
      lookupRoute('/mdm/code-values', []),
      lookupRoute('/mdm/plants', [
        { plantId: 7, plantCode: 'PL11', plantName: '부품', businessUnitId: 1, isActive: true },
      ]),
      balanceRoute(),
      ...lookupRoutes(),
    ]);
    renderWithProviders(
      <SessionProvider>
        <StockStatusScreen scope={scope} />
        <LocationProbe />
      </SessionProvider>,
      {
        fetch,
        route: `${ROUTE}${route}`,
        session: { ...SYNTHETIC_SESSION, scopes: [{ businessUnitId: 1, plantId: 7 }] },
      },
    );
    return { requests, user: userEvent.setup() };
  };

  it('사용 중지한 창고는 창고 선택 목록에 넣지 않는다', async () => {
    const [active, stopped] = warehouseFixtures;
    renderScreen([
      lookupRoute(WAREHOUSES_PATH, [active, { ...stopped, isActive: false }]),
      balanceRoute(),
      ...lookupRoutes(),
    ]);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('combobox', { name: t.filterLabels.warehouse }));

    expect(await screen.findByRole('option', { name: /SAMPLE-WH-01/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /SAMPLE-WH-02/ })).not.toBeInTheDocument();
  });

  it('품목별 목록은 품목과 단위 뒤에 수량, 상태, 최근 수불 순서로 열을 둔다', async () => {
    render('?wh=all');
    const table = await screen.findByRole('table', { name: t.panes.list });

    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => (cell.textContent ?? '').replace('drag_indicator', '')),
    ).toEqual([
      t.rowDetail.rowNo,
      t.table.itemCode,
      t.table.itemName,
      messages.common.itemSpec,
      t.table.uom,
      t.table.availableQty,
      t.material.table.unpickedRequestQty,
      t.material.table.afterRequestQty,
      t.material.table.shortageQty,
      t.table.onHandQty,
      t.table.inTransitQty,
      t.material.table.openPurchaseQty,
      t.material.table.status,
      t.table.lastTransactionAt,
    ]);
  });

  it('창고를 고르지 않으면 작업지시 요청만, 고르면 그 창고의 요청을 모두 부른다', async () => {
    const all = render('?wh=all', 'material', { unpickedRequestQty: 30 });
    await waitFor(() => {
      expect(lastQuery(all.requests, PLANNED_PATH)?.get('requestTypeCode')).toBe('WORK_ORDER');
    });
    expect(lastQuery(all.requests, PLANNED_PATH)?.has('sourceWarehouseId')).toBe(false);
    expect(lastQuery(all.requests, PLANNED_PATH)?.get('itemId')).toBe('9301');
    cleanup();

    const one = render(WITH_WAREHOUSE, 'material', { unpickedRequestQty: 30 });
    await waitFor(() => {
      expect(lastQuery(one.requests, PLANNED_PATH)?.get('sourceWarehouseId')).toBe('9101');
    });
    expect(lastQuery(one.requests, PLANNED_PATH)?.has('requestTypeCode')).toBe(false);
  });

  it('출고 요청이 없는 자재는 요청 목록을 부르지 않는다', async () => {
    const { requests } = render('?wh=all', 'material', { unpickedRequestQty: 0 });

    await screen.findByLabelText(t.material.figures.label);
    expect(lastQuery(requests, PLANNED_PATH)).toBeUndefined();
  });

  it('완제품을 실어 자재 재고를 부르고 재고 없는 자재의 상세를 연다', async () => {
    const { requests } = render('?wh=all&fg=9001');

    await screen.findByLabelText(t.material.figures.label);
    const query = lastQuery(requests, MATERIAL_PATH);
    expect(query?.get('plantId')).toBe('7');
    expect(query?.get('finishedItemId')).toBe('9001');
    expect(query?.has('productionQty')).toBe(false);
    expect(screen.queryByText('생산 수량')).not.toBeInTheDocument();
    expect(query?.has('warehouseId')).toBe(false);
    expect(screen.getByText(t.material.producible(0))).toBeInTheDocument();
  });

  it('완제품이 없으면 가용 수량이 많은 품목부터 부른다', async () => {
    const { requests } = render('');

    await waitFor(() => {
      expect(requestsTo(requests, MATERIAL_PATH)).toHaveLength(1);
    });
    expect(lastQuery(requests, MATERIAL_PATH)?.get('sort')).toBe('availableQty,desc');
  });

  it('완제품의 재고 있음은 1대 기준의 부족과 충분을 함께 부른다', async () => {
    const { requests, user } = render('?wh=all&fg=9001');

    await user.click(
      await screen.findByRole('button', { name: new RegExp(`^${t.material.status.inStock}`) }),
    );
    await waitFor(() => {
      expect(lastQuery(requests, MATERIAL_PATH)?.get('status')).toBe('SHORT,ENOUGH');
    });
  });

  it('출고 요청이 가용보다 많으면 모자란 양을 부족으로 보인다', async () => {
    render('?wh=all', 'material', { availableQty: 20, unpickedRequestQty: 70 });

    const table = await screen.findByRole('table', { name: t.panes.list });
    expect(await within(table).findByText('-50')).toBeInTheDocument();
    expect(within(table).getByText('50')).toBeInTheDocument();
  });

  it('품목 유형을 골라도 자재 재고 조회로 부르고 재고 상태를 함께 거른다', async () => {
    const { requests, user } = render('?type=RAW_MATERIAL');

    await waitFor(() => {
      expect(lastQuery(requests, MATERIAL_PATH)?.get('itemTypeCode')).toBe('RAW_MATERIAL');
    });
    expect(
      requestsTo(requests, BALANCES_PATH).some((request) =>
        new URL(request.url).searchParams.has('itemTypeCode'),
      ),
    ).toBe(false);

    await user.click(
      await screen.findByRole('button', { name: new RegExp(`^${t.material.status.inStock}`) }),
    );
    await waitFor(() => {
      expect(lastQuery(requests, MATERIAL_PATH)?.get('status')).toBe('ENOUGH');
    });
    expect(lastQuery(requests, MATERIAL_PATH)?.get('itemTypeCode')).toBe('RAW_MATERIAL');
  });

  it('LOT별 보기는 완제품의 자재 가운데 재고가 있는 줄만 부른다', async () => {
    const { requests } = render('?wh=all&view=lot&fg=9001&q=CASE');

    await waitFor(() => {
      expect(lastQuery(requests, BALANCES_PATH)?.get('finishedItemId')).toBe('9001');
    });
    const query = lastQuery(requests, BALANCES_PATH);
    expect(query?.has('includeUnstocked')).toBe(false);
    expect(query?.get('q')).toBe('CASE');
    expect(query?.has('itemTypeCode')).toBe(false);
  });

  it('제품 재고는 창고 전체에서도 첫 줄의 상세를 열고 발주와 자재 조회를 부르지 않는다', async () => {
    const { requests, user } = render('', 'product');

    await screen.findByLabelText(t.material.figures.label);
    expect(await screen.findByRole('table', { name: t.material.lots.title })).toBeInTheDocument();
    expect(
      requestsTo(requests, BALANCES_PATH).some((request) => {
        const query = new URL(request.url).searchParams;
        return query.get('groupBy') === 'LOCATION' && query.get('plantId') === '7';
      }),
    ).toBe(true);
    expect(requestsTo(requests, '/logistics/purchase-order-lines')).toHaveLength(0);
    expect(requestsTo(requests, '/planning/boms:where-used')).toHaveLength(0);

    await user.click(screen.getByRole('tab', { name: t.detailTabs.history }));
    await waitFor(() => {
      expect(lastQuery(requests, TRANSACTIONS_PATH)?.get('excludeLotRestructure')).toBe('true');
    });
    expect(lastQuery(requests, TRANSACTIONS_PATH)?.get('plantId')).toBe('7');
  });

  it('주소에 수불 이력 기간이 남아 있어도 블라인드 실사 중에는 재고 상세를 비우지 않는다(omf-all-around#536)', async () => {
    const { user } = render(
      '?wh=9101&view=location&hfrom=2026-07-10&hto=2026-08-10',
      'material',
      {},
      [openedCountDetailBody().inventoryCount],
    );

    await user.click((await screen.findAllByText(ITEM_NAME))[0] as HTMLElement);

    const panel = await screen.findByRole('tabpanel');

    expect(screen.queryByRole('tab', { name: t.detailTabs.history })).not.toBeInTheDocument();
    expect(panel).not.toBeEmptyDOMElement();
  });
});

describe('StockStatusScreen — 창고를 고른 뒤', () => {
  it('잔액 요청이 1회 나가고 창고가 실린다', async () => {
    const { requests } = renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findByText(ITEM_NAME);

    const list = requestsTo(requests, BALANCES_PATH);

    expect(list).toHaveLength(1);
    expect(list[0]?.url.searchParams.get('warehouseId')).toBe('9101');
  });

  it('주소의 조건이 요청 쿼리에 그대로 실린다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      '?wh=9101&item=9301&lot=9401&loc=9201&qs=SAMPLE_Q_A&is=SAMPLE_I_A&own=SAMPLE_OWN_A&zero=true',
    );

    await screen.findAllByText(ITEM_NAME);

    const query = lastQuery(requests, BALANCES_PATH);

    expect(query?.get('warehouseId')).toBe('9101');
    expect(query?.get('itemId')).toBe('9301');
    expect(query?.get('lotId')).toBe('9401');
    expect(query?.get('locationId')).toBe('9201');
    expect(query?.get('qualityStatusCode')).toBe('SAMPLE_Q_A');
    expect(query?.get('inventoryStatusCode')).toBe('SAMPLE_I_A');
    expect(query?.get('ownershipTypeCode')).toBe('SAMPLE_OWN_A');
    expect(query?.get('includeZero')).toBe('true');
  });

  it('창고가 정수가 아니면 조회하지 않는다', async () => {
    const { requests } = renderScreen([balanceRoute(), ...lookupRoutes()], '?wh=abc&item=9301');

    await screen.findByText(t.empty.notQueriedTitle);

    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(0);
  });

  it('창고가 0이면 조회하지 않는다', async () => {
    const { requests } = renderScreen([balanceRoute(), ...lookupRoutes()], '?wh=0');

    await screen.findByText(t.empty.notQueriedTitle);

    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(0);
  });

  it('쓰기 요청을 하나도 보내지 않는다', async () => {
    const { requests } = renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findByText(ITEM_NAME);

    expect(requests.every((request) => request.method === 'GET')).toBe(true);
  });

  it('조건 줄에서 조회하면 주소와 요청에 함께 나타난다', async () => {
    const { requests, user } = renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findByText(ITEM_NAME);

    await user.click(screen.getByLabelText(t.filterLabels.item));
    await user.click(await screen.findByRole('option', { name: ITEM_LABEL }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(2);
    });

    expect(currentLocation()).toContain('item=9301');
    expect(lastQuery(requests, BALANCES_PATH)?.get('itemId')).toBe('9301');
  });

  it('초기화가 창고·정렬까지 비우고 그 뒤 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&item=9301&zero=true&sort=onHandQty`,
    );

    await screen.findAllByText(ITEM_NAME);

    expect(sortedHeaderNames()).toEqual([t.table.onHandQty]);

    const before = requestsTo(requests, BALANCES_PATH).length;

    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(screen.getByText(t.empty.notQueriedTitle)).toBeInTheDocument();
    });

    for (const key of ['wh=', 'item=', 'zero=', 'sort=']) {
      expect(currentLocation()).not.toContain(key);
    }

    expect(sortedHeaderNames()).toEqual([]);
    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(before);
  });
});

describe('StockStatusScreen — 보기 전환', () => {
  it('품목별 보기는 groupBy를 싣지 않고 주소에도 적지 않는다', async () => {
    const { requests } = renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findAllByText(ITEM_NAME);

    expect(lastQuery(requests, BALANCES_PATH)?.has('groupBy')).toBe(false);
    expect(currentLocation()).not.toContain('view=');
  });

  it('위치별로 바꾸면 주소와 요청에 함께 실린다', async () => {
    const { requests, user } = renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findAllByText(ITEM_NAME);

    await user.click(
      within(screen.getByRole('group', { name: t.views.label })).getByRole('button', {
        name: t.views.location,
      }),
    );

    await waitFor(() => {
      expect(currentLocation()).toContain('view=location');
    });

    expect(lastQuery(requests, BALANCES_PATH)?.get('groupBy')).toBe('LOCATION');
  });

  it('LOT별로 바꾸면 groupBy=LOT이 실린다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&item=9301`,
    );

    await screen.findAllByText(ITEM_NAME);

    await user.click(
      within(screen.getByRole('group', { name: t.views.label })).getByRole('button', {
        name: t.views.lot,
      }),
    );

    await waitFor(() => {
      expect(lastQuery(requests, BALANCES_PATH)?.get('groupBy')).toBe('LOT');
    });
  });

  it('모르는 보기 값은 품목별로 읽고 요청에 싣지 않는다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&view=xyz`,
    );

    await screen.findAllByText(ITEM_NAME);

    expect(lastQuery(requests, BALANCES_PATH)?.has('groupBy')).toBe(false);
    expect(
      within(screen.getByRole('group', { name: t.views.label })).getByRole('button', {
        name: t.views.item,
      }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('보기를 바꿔도 조건이 남는다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&item=9301&zero=true`,
    );

    await screen.findAllByText(ITEM_NAME);

    await user.click(
      within(screen.getByRole('group', { name: t.views.label })).getByRole('button', {
        name: t.views.location,
      }),
    );

    await waitFor(() => {
      expect(currentLocation()).toContain('view=location');
    });

    expect(currentLocation()).toContain('wh=9101');
    expect(currentLocation()).toContain('item=9301');
    expect(currentLocation()).toContain('zero=true');

    const query = lastQuery(requests, BALANCES_PATH);

    expect(query?.get('warehouseId')).toBe('9101');
    expect(query?.get('itemId')).toBe('9301');
    expect(query?.get('includeZero')).toBe('true');
  });

  it('보기를 바꾸면 정렬이 그 보기의 기본값이 된다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&sort=onHandQty`,
    );

    await screen.findAllByText(ITEM_NAME);

    await user.click(
      within(screen.getByRole('group', { name: t.views.label })).getByRole('button', {
        name: t.views.location,
      }),
    );

    await waitFor(() => {
      expect(currentLocation()).toContain('view=location');
    });

    expect(currentLocation()).toContain('sort=locationCode');
    expect(lastQuery(requests, BALANCES_PATH)?.get('sort')).toBe('locationCode,asc');
  });

  it('품목 없이 LOT별 탭을 누르면 LOT별로 조회한다', async () => {
    const { requests, user } = renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findAllByText(ITEM_NAME);

    await user.click(
      within(screen.getByRole('group', { name: t.views.label })).getByRole('button', {
        name: t.views.lot,
      }),
    );

    await waitFor(() => {
      expect(currentLocation()).toContain('view=lot');
    });
    await waitFor(() => {
      expect(lastQuery(requests, BALANCES_PATH)?.get('groupBy')).toBe('LOT');
    });
  });
});

describe('StockStatusScreen — 정렬', () => {
  it('머리글을 누르면 열과 오름차순이 실린다', async () => {
    const { requests, user } = renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findAllByText(ITEM_NAME);

    await user.click(screen.getByRole('button', { name: t.table.onHandQty }));

    await waitFor(() => {
      expect(lastQuery(requests, BALANCES_PATH)?.get('sort')).toBe('onHandQty,asc');
    });
  });

  it('같은 머리글을 다시 누르면 내림차순, 한 번 더 누르면 해제된다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&sort=onHandQty%2Casc`,
    );

    await screen.findAllByText(ITEM_NAME);

    await user.click(screen.getByRole('button', { name: t.table.onHandQty }));

    await waitFor(() => {
      expect(lastQuery(requests, BALANCES_PATH)?.get('sort')).toBe('onHandQty,desc');
    });

    await user.click(screen.getByRole('button', { name: t.table.onHandQty }));

    await waitFor(() => {
      expect(currentLocation()).not.toContain('sort=');
    });
    expect(lastQuery(requests, BALANCES_PATH)?.has('sort')).toBe(false);
  });

  it('계약에 없는 정렬 열은 요청에 싣지 않는다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&sort=nope`,
    );

    await screen.findAllByText(ITEM_NAME);

    expect(lastQuery(requests, BALANCES_PATH)?.has('sort')).toBe(false);
  });

  it('그 보기의 열이 아닌 정렬은 싣지 않는다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&sort=locationCode`,
    );

    await screen.findAllByText(ITEM_NAME);

    expect(lastQuery(requests, BALANCES_PATH)?.has('sort')).toBe(false);
  });
});

describe('StockStatusScreen — 쪽 이동', () => {
  it('쪽을 옮기면 주소와 요청이 함께 바뀐다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute({ total: 120 }), ...lookupRoutes()],
      WITH_WAREHOUSE,
    );

    await screen.findAllByText(ITEM_NAME);

    await user.click(screen.getByRole('button', { name: t.actions.nextPage }));

    await waitFor(() => {
      expect(currentLocation()).toContain('page=2');
    });

    expect(lastQuery(requests, BALANCES_PATH)?.get('page')).toBe('2');
  });
});

describe('StockStatusScreen — 조회 실패', () => {
  it('배너와 다시 시도가 나오고 빈 상태 안내가 나오지 않는다', async () => {
    const { requests, user } = renderScreen(
      [failingBalanceRoute(500), ...lookupRoutes()],
      WITH_WAREHOUSE,
    );

    await screen.findByText(messages.httpError.loadTitle);

    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.empty.notQueriedTitle)).not.toBeInTheDocument();

    const before = requestsTo(requests, BALANCES_PATH).length;

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, BALANCES_PATH).length).toBeGreaterThan(before);
    });
  });
});

describe('StockStatusScreen — 참조 값의 네 갈래', () => {
  it('조건 줄의 다시 시도가 창고·위치·품목·LOT을 함께 다시 부른다', async () => {
    const { requests, user } = renderScreen(
      [
        balanceRoute(),
        failingLookupRoute(WAREHOUSES_PATH),
        lookupRoute(LOCATIONS_PATH, locationFixtures),
        lookupRoute(ITEMS_PATH, itemFixtures),
        lookupRoute(LOTS_PATH, lotFixtures),
        lookupRoute(UOMS_PATH, uomFixtures),
        lookupRoute(PARTNERS_PATH, partnerFixtures),
      ],
      `${WITH_WAREHOUSE}&item=9301&view=lot`,
    );

    await screen.findByText(t.reasons.filterReferencesFailed);

    const before = {
      warehouses: requestsTo(requests, WAREHOUSES_PATH).length,
      locations: requestsTo(requests, LOCATIONS_PATH).length,
      items: requestsTo(requests, ITEMS_PATH).length,
      lots: requestsTo(requests, LOTS_PATH).length,
    };

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, WAREHOUSES_PATH).length).toBeGreaterThan(before.warehouses);
    });
    expect(requestsTo(requests, LOCATIONS_PATH).length).toBeGreaterThan(before.locations);
    expect(requestsTo(requests, ITEMS_PATH).length).toBeGreaterThan(before.items);
    expect(requestsTo(requests, LOTS_PATH).length).toBeGreaterThan(before.lots);
  });

  it('목록 구획의 다시 시도가 단위·소유처를 함께 다시 부른다', async () => {
    const { requests, user } = renderScreen(
      [
        balanceRoute(),
        lookupRoute(WAREHOUSES_PATH, warehouseFixtures),
        lookupRoute(LOCATIONS_PATH, locationFixtures),
        lookupRoute(ITEMS_PATH, itemFixtures),
        lookupRoute(LOTS_PATH, lotFixtures),
        failingLookupRoute(UOMS_PATH),
        lookupRoute(PARTNERS_PATH, partnerFixtures),
      ],
      WITH_WAREHOUSE,
    );

    await screen.findByText(t.reasons.listReferencesFailed);

    expect(screen.queryByText(t.reasons.filterReferencesFailed)).not.toBeInTheDocument();

    const before = {
      uoms: requestsTo(requests, UOMS_PATH).length,
      partners: requestsTo(requests, PARTNERS_PATH).length,
    };

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, UOMS_PATH).length).toBeGreaterThan(before.uoms);
    });
    expect(requestsTo(requests, PARTNERS_PATH).length).toBeGreaterThan(before.partners);
  });
});

describe('StockStatusScreen — 매달린 참조', () => {
  it('위치 참조는 창고를 고른 뒤에만 부른다', async () => {
    const { requests } = renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findAllByText(ITEM_NAME);

    expect(requestsTo(requests, LOCATIONS_PATH)).toHaveLength(1);
    expect(lastQuery(requests, LOCATIONS_PATH)?.get('warehouseId')).toBe('9101');
  });

  it('LOT 참조는 품목만 골라서는 부르지 않는다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&item=9301`,
    );

    await screen.findAllByText(ITEM_NAME);

    expect(requestsTo(requests, LOTS_PATH)).toHaveLength(0);
  });

  it('품목을 고르고 LOT별 보기여야 LOT 참조를 부른다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&item=9301&view=lot`,
    );

    await screen.findAllByText(ITEM_NAME);

    await waitFor(() => {
      expect(requestsTo(requests, LOTS_PATH)).toHaveLength(1);
    });
    expect(lastQuery(requests, LOTS_PATH)?.get('itemId')).toBe('9301');
  });

  it('품목 없이 LOT별 주소로 들어오면 LOT별로 열리고 LOT 칸에 응답의 LOT 번호가 보인다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&view=lot`,
    );

    expect(
      await screen.findByRole('button', { name: t.actions.selectRow('SAMPLE-LOT-0001') }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: t.actions.selectRow('SAMPLE-LOT-0002') }),
    ).toBeInTheDocument();

    expect(
      within(screen.getByRole('group', { name: t.views.label })).getByRole('button', {
        name: t.views.lot,
      }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(lastQuery(requests, BALANCES_PATH)?.get('groupBy')).toBe('LOT');
    expect(requestsTo(requests, LOTS_PATH)).toHaveLength(0);
  });

  it('LOT별 보기에서 품목을 풀고 조회해도 LOT별 그대로다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&item=9301&view=lot`,
    );

    expect(
      await screen.findByRole('button', { name: t.actions.selectRow('SAMPLE-LOT-0001') }),
    ).toBeInTheDocument();

    await clearItemAndSearch(user);

    await waitFor(() => {
      expect(currentLocation()).not.toContain('item=');
    });

    expect(currentLocation()).toContain('view=lot');
    expect(lastQuery(requests, BALANCES_PATH)?.get('groupBy')).toBe('LOT');
    expect(
      await screen.findByRole('button', { name: t.actions.selectRow('SAMPLE-LOT-0001') }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: t.views.label })).getByRole('button', {
        name: t.views.lot,
      }),
    ).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('StockStatusScreen — 부모가 빠진 종속 조건', () => {
  it('품목을 풀고 조회하면 LOT 조건이 요청에서도 칩에서도 사라진다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&item=9301&lot=9401&view=lot`,
    );

    expect(await screen.findByText('LOT: SAMPLE-LOT-0001')).toBeInTheDocument();
    expect(lastQuery(requests, BALANCES_PATH)?.get('lotId')).toBe('9401');

    await clearItemAndSearch(user);

    await waitFor(() => {
      expect(lastQuery(requests, BALANCES_PATH)?.has('lotId')).toBe(false);
    });

    expect(screen.queryByText(/^LOT: /)).not.toBeInTheDocument();
    expect(screen.queryByText(`LOT: ${t.values.unknown}`)).not.toBeInTheDocument();
  });

  it('창고가 빠지면 위치 조건이 칩에서 사라진다', async () => {
    const { requests, user } = renderScreen([balanceRoute(), ...lookupRoutes()], `?loc=9201`);

    expect(await screen.findByText(t.empty.notQueriedTitle)).toBeInTheDocument();
    expect(screen.queryByText(/^위치: /)).not.toBeInTheDocument();

    await user.click(screen.getByLabelText(t.filterLabels.warehouse));
    await user.click(await screen.findByRole('option', { name: WAREHOUSE_LABEL }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(currentLocation()).toContain('wh=9101');
    });
    expect(lastQuery(requests, BALANCES_PATH)?.has('locationId')).toBe(false);
    expect(screen.queryByText(/^위치: /)).not.toBeInTheDocument();
    expect(screen.queryByText(`위치: ${t.values.unknown}`)).not.toBeInTheDocument();
  });

  it('품목을 다시 골라도 빠졌던 LOT 조건이 되살아나지 않는다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&item=9301&lot=9401&view=lot`,
    );

    await screen.findByText('LOT: SAMPLE-LOT-0001');

    await clearItemAndSearch(user);

    await waitFor(() => {
      expect(screen.queryByText(/^LOT: /)).not.toBeInTheDocument();
    });

    await user.click(screen.getByLabelText(t.filterLabels.item));
    await user.click(await screen.findByRole('option', { name: ITEM_LABEL }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(currentLocation()).toContain('item=9301');
    });

    expect(currentLocation()).not.toContain('lot=');
    expect(lastQuery(requests, BALANCES_PATH)?.has('lotId')).toBe(false);
    expect(screen.queryByText(/^LOT: /)).not.toBeInTheDocument();
  });

  it('품목별 보기라도 LOT 조건이 걸려 있으면 LOT 참조를 부르고 이름으로 낸다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&item=9301&lot=9401`,
    );

    expect(await screen.findByText('LOT: SAMPLE-LOT-0001')).toBeInTheDocument();
    expect(requestsTo(requests, LOTS_PATH)).toHaveLength(1);
    expect(screen.queryByText(`LOT: ${t.values.unknown}`)).not.toBeInTheDocument();
  });
});

describe('StockStatusScreen — 새로고침', () => {
  it('새로고침이 같은 조회를 다시 하고 주소를 바꾸지 않는다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute({ total: 120 }), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&item=9301&sort=onHandQty&page=2`,
    );

    await screen.findAllByText(ITEM_NAME);

    const before = currentLocation();
    const requestCount = requestsTo(requests, BALANCES_PATH).length;

    await user.click(screen.getByRole('button', { name: t.actions.refresh }));

    await waitFor(() => {
      expect(requestsTo(requests, BALANCES_PATH).length).toBeGreaterThan(requestCount);
    });

    expect(currentLocation()).toBe(before);

    const query = lastQuery(requests, BALANCES_PATH);

    expect(query?.get('warehouseId')).toBe('9101');
    expect(query?.get('itemId')).toBe('9301');
    expect(query?.get('sort')).toBe('onHandQty,asc');
    expect(query?.get('page')).toBe('2');
  });

  it('선택이 걸린 새로고침이 목록과 상세를 함께 다시 부른다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401`,
    );

    await screen.findByLabelText(t.material.figures.label);

    const listBefore = requestsTo(requests, BALANCES_PATH).length;
    const detailBefore = lotDetailRequests(requests).length;
    const before = currentLocation();

    await user.click(screen.getByRole('button', { name: t.actions.refresh }));

    await waitFor(() => {
      expect(lotDetailRequests(requests).length).toBeGreaterThan(detailBefore);
    });

    expect(requestsTo(requests, BALANCES_PATH).length).toBeGreaterThan(listBefore);
    expect(currentLocation()).toBe(before);
    expect(screen.getByLabelText(t.material.figures.label)).toBeInTheDocument();
  });

  it('선택이 없으면 새로고침이 상세를 부르지 않는다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...lookupRoutes()],
      LOT_VIEW,
    );

    await screen.findByText(t.empty.noSelectionTitle);

    const listBefore = requestsTo(requests, BALANCES_PATH).length;

    await user.click(screen.getByRole('button', { name: t.actions.refresh }));

    await waitFor(() => {
      expect(requestsTo(requests, BALANCES_PATH).length).toBeGreaterThan(listBefore);
    });

    expect(lotDetailRequests(requests)).toHaveLength(0);
  });

  it('아무것도 하지 않으면 요청이 늘지 않는다', async () => {
    const { requests, user } = renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findAllByText(ITEM_NAME);

    const before = requestsTo(requests, BALANCES_PATH).length;

    await user.click(
      within(screen.getByRole('region', { name: t.panes.search })).getByLabelText(
        t.filterLabels.qualityStatus,
      ),
    );
    await user.keyboard('{Escape}');
    await user.click(
      within(screen.getByRole('region', { name: t.panes.search })).getByLabelText(
        t.filterLabels.inventoryStatus,
      ),
    );
    await user.keyboard('{Escape}');

    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(before);
  });
});

const selectFirstLot = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(
    await screen.findByRole('button', { name: t.actions.selectRow('SAMPLE-LOT-0001') }),
  );
};

describe('StockStatusScreen — LOT 고르기', () => {
  it('고르기 전에는 상세를 부르지 않고 「선택한 LOT이 없습니다」를 낸다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...lookupRoutes()],
      LOT_VIEW,
    );

    await screen.findByText(t.empty.noSelectionTitle);

    expect(lotDetailRequests(requests)).toHaveLength(0);
  });

  it('고르면 주소에 sel이 붙고 상세를 1회 부른다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      LOT_VIEW,
    );

    await selectFirstLot(user);

    await waitFor(() => {
      expect(requestsTo(requests, LOT_DETAIL_PATH)).toHaveLength(1);
    });

    expect(currentLocation()).toContain('sel=9401');
    expect(lastQuery(requests, BALANCES_PATH)?.has('sel')).toBe(false);
  });

  it('다시 그려도 상세 요청이 늘지 않는다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      LOT_VIEW,
    );

    await selectFirstLot(user);

    await waitFor(() => {
      expect(requestsTo(requests, LOT_DETAIL_PATH)).toHaveLength(1);
    });

    await user.click(
      within(screen.getByRole('region', { name: t.panes.search })).getByLabelText(
        t.filterLabels.qualityStatus,
      ),
    );
    await user.keyboard('{Escape}');

    expect(requestsTo(requests, LOT_DETAIL_PATH)).toHaveLength(1);
  });

  it('고르기가 쪽·조건·보기·정렬을 바꾸지 않는다', async () => {
    const { requests, user } = renderScreen(
      [
        balanceRoute({ total: 300 }),
        lotDetailRoute(heldLotDetail(TODAY)),
        ...historyRoutes(),
        ...lookupRoutes(),
      ],
      `${LOT_VIEW}&sort=onHandQty&page=3`,
    );

    await screen.findByRole('button', { name: t.actions.selectRow('SAMPLE-LOT-0001') });

    const listRequests = requestsTo(requests, BALANCES_PATH).length;

    await selectFirstLot(user);

    await waitFor(() => {
      expect(currentLocation()).toContain('sel=9401');
    });

    expect(currentLocation()).toContain('page=3');
    expect(currentLocation()).toContain('sort=onHandQty');
    expect(currentLocation()).toContain('view=lot');
    expect(currentLocation()).toContain('item=9301');
    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(listRequests);
  });
});

describe('StockStatusScreen — 고른 LOT의 수명', () => {
  it('품목별 보기의 주소에 sel이 남아 있어도 상세를 부르지 않는다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&sel=9401`,
    );

    await screen.findAllByText(ITEM_NAME);

    expect(lotDetailRequests(requests)).toHaveLength(0);
    expect(currentLocation()).toContain('sel=9401');
  });

  it('조회 조건이 없으면 sel이 걸려 있어도 상세를 부르지 않는다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...lookupRoutes()],
      '?view=lot&item=9301&sel=9401',
    );

    await screen.findByText(t.empty.notQueriedTitle);

    expect(lotDetailRequests(requests)).toHaveLength(0);
    expect(screen.queryByRole('status', { name: t.loading.lotDetail })).not.toBeInTheDocument();
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();
  });

  it('번호가 아닌 sel로는 상세를 부르지 않는다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...lookupRoutes()],
      `${LOT_VIEW}&sel=0`,
    );

    await screen.findByText(t.empty.noSelectionTitle);

    expect(lotDetailRequests(requests)).toHaveLength(0);
  });
});

describe('StockStatusScreen — LOT 상세의 내용', () => {
  it('기한이 지난 LOT을 열어도 쓰기 요청이 없다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), lotDetailRoute(expiredLotDetail(TODAY)), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401`,
    );

    expect(await screen.findByText(t.detail.expiryPassed)).toBeInTheDocument();
    expect(requests.every((request) => request.method === 'GET')).toBe(true);
  });
});

const WITH_HISTORY = `${LOT_VIEW}&sel=9401&hfrom=2026-07-10&hto=2026-08-10`;

const historyPane = (): HTMLElement => screen.getByRole('region', { name: t.panes.history });

const historyRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, TRANSACTIONS_PATH);

const openFirstTransaction = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(
    await screen.findByRole('button', { name: t.history.showLinesRow('SAMPLE-IT-0001') }),
  );
};

describe('StockStatusScreen — 이력 기간의 수명', () => {
  it('LOT을 고르면 주소에 최근 1개월이 채워지고 이력을 1회 부른다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      LOT_VIEW,
    );

    await selectFirstLot(user);

    await waitFor(() => {
      expect(historyRequests(requests)).toHaveLength(1);
    });

    const expected = defaultBusinessPeriod(new Date());
    const query = lastQuery(requests, TRANSACTIONS_PATH);

    expect(currentLocation()).toContain(`hfrom=${expected.from}`);
    expect(currentLocation()).toContain(`hto=${expected.to}`);
    expect(query?.get('businessDateFrom')).toBe(expected.from);
    expect(query?.get('businessDateTo')).toBe(expected.to);
  });

  it('이력 요청에 고른 LOT이 실린다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      WITH_HISTORY,
    );

    await screen.findByRole('region', { name: t.panes.history });

    await waitFor(() => {
      expect(historyRequests(requests)).toHaveLength(1);
    });

    expect(lastQuery(requests, TRANSACTIONS_PATH)?.get('lotId')).toBe('9401');
  });

  it('첫 쪽은 싣지 않고 크기는 100건을 싣는다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      WITH_HISTORY,
    );

    await waitFor(() => {
      expect(historyRequests(requests)).toHaveLength(1);
    });

    const query = lastQuery(requests, TRANSACTIONS_PATH);

    expect(query?.has('page')).toBe(false);
    expect(query?.get('size')).toBe('100');
  });

  it('기간이 없으면 이력을 부르지 않고 「아직 조회하지 않았다」를 낸다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401`,
    );

    await user.click(await screen.findByRole('tab', { name: t.detailTabs.history }));

    await screen.findByText(t.history.empty.notQueriedTitle);

    expect(historyRequests(requests)).toHaveLength(0);
    expect(screen.queryByText(t.history.empty.noResultTitle)).not.toBeInTheDocument();
    expect(within(historyPane()).getByText(t.reasons.historyNeedsPeriod)).toBeInTheDocument();
  });

  it('없는 날짜로는 이력을 부르지 않는다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401&hfrom=2026-02-31&hto=2026-08-10`,
    );

    await screen.findByText(t.history.empty.notQueriedTitle);

    expect(historyRequests(requests)).toHaveLength(0);
    expect(within(historyPane()).getByText(t.reasons.historyNeedsPeriod)).toBeInTheDocument();
  });

  it('한쪽 날짜만 채운 기간으로는 이력을 부르지 않는다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401&hfrom=2026-07-10`,
    );

    await screen.findByText(t.history.empty.notQueriedTitle);

    expect(historyRequests(requests)).toHaveLength(0);
  });

  it('뒤집힌 기간으로는 이력을 부르지 않고 다른 사유를 낸다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401&hfrom=2026-08-10&hto=2026-07-10`,
    );

    await screen.findByText(t.history.empty.notQueriedTitle);

    expect(historyRequests(requests)).toHaveLength(0);
    expect(within(historyPane()).getByText(t.reasons.historyPeriodReversed)).toBeInTheDocument();
  });

  it('고른 LOT이 없으면 기간이 있어도 이력을 부르지 않는다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      `${LOT_VIEW}&hfrom=2026-07-10&hto=2026-08-10`,
    );

    await screen.findByText(t.empty.noSelectionTitle);

    expect(historyRequests(requests)).toHaveLength(0);
    expect(screen.queryByRole('region', { name: t.panes.history })).not.toBeInTheDocument();
  });

  it('기간을 바꿔 조회하면 주소와 요청이 함께 바뀌고 잔액 조건은 그대로다', async () => {
    const { requests, user } = renderScreen(
      [
        balanceRoute({ total: 300 }),
        lotDetailRoute(heldLotDetail(TODAY)),
        ...historyRoutes(),
        ...lookupRoutes(),
      ],
      `${WITH_HISTORY}&sort=onHandQty&page=3`,
    );

    await screen.findByRole('region', { name: t.panes.history });

    const balanceBefore = requestsTo(requests, BALANCES_PATH).length;

    await pickDate(user, screen.getByLabelText(t.history.periodFrom), '2026-05-01');
    await user.click(within(historyPane()).getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(lastQuery(requests, TRANSACTIONS_PATH)?.get('businessDateFrom')).toBe('2026-05-01');
    });

    expect(currentLocation()).toContain('hfrom=2026-05-01');
    expect(currentLocation()).toContain('sort=onHandQty');
    expect(currentLocation()).toContain('page=3');
    expect(currentLocation()).toContain('sel=9401');
    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(balanceBefore);
  });
});

describe('StockStatusScreen — 이력 쪽과 고른 거래', () => {
  it('거래를 고르면 영업일과 번호가 경로에 실려 1회 부른다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      WITH_HISTORY,
    );

    await openFirstTransaction(user);

    await waitFor(() => {
      expect(transactionDetailRequests(requests)).toHaveLength(1);
    });

    expect(transactionDetailRequests(requests)[0]?.url.pathname).toBe(
      '/inventory/transactions/2026-08-06/9901',
    );
    expect(currentLocation()).toContain('tx=2026-08-06%3A9901');
  });

  it('다른 영업일의 거래를 고르면 그 영업일이 실린다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      WITH_HISTORY,
    );

    await user.click(
      await screen.findByRole('button', { name: t.history.showLinesRow('SAMPLE-IT-0002') }),
    );

    await waitFor(() => {
      expect(transactionDetailRequests(requests)).toHaveLength(1);
    });

    expect(transactionDetailRequests(requests)[0]?.url.pathname).toBe(
      '/inventory/transactions/2026-08-07/9902',
    );
  });

  it('고르기 전에는 라인을 부르지 않고 「선택한 거래가 없습니다」를 낸다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      WITH_HISTORY,
    );

    await screen.findByText(t.history.empty.noSelectionTitle);

    expect(transactionDetailRequests(requests)).toHaveLength(0);
  });

  it('이력 쪽을 옮기면 고른 거래가 풀리고 잔액 쪽은 그대로다', async () => {
    const { requests, user } = renderScreen(
      [
        balanceRoute({ total: 300 }),
        lotDetailRoute(heldLotDetail(TODAY)),
        historyRoute({ total: 120 }),
        transactionDetailRoute(transactionDetailResponse()),
        ...lookupRoutes(),
      ],
      `${WITH_HISTORY}&page=3`,
    );

    await openFirstTransaction(user);

    await screen.findByRole('table', { name: new RegExp(`^${t.history.lines.title}`) });

    await user.click(within(historyPane()).getByRole('button', { name: t.actions.nextPage }));

    await waitFor(() => {
      expect(lastQuery(requests, TRANSACTIONS_PATH)?.get('page')).toBe('2');
    });

    expect(currentLocation()).toContain('hpage=2');
    expect(currentLocation()).not.toContain('tx=');
    expect(currentLocation()).toContain('page=3');
  });

  it('기간이 없으면 tx가 성해도 라인을 부르지 않는다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401&tx=2026-08-06%3A9901`,
    );

    await screen.findByText(t.history.empty.notQueriedTitle);

    expect(transactionDetailRequests(requests)).toHaveLength(0);
    expect(
      screen.queryByRole('status', { name: t.loading.transactionLines }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(t.history.empty.noSelectionTitle)).toBeNull();
    expect(currentLocation()).toContain('tx=2026-08-06%3A9901');
  });

  it('깨진 tx로는 라인을 부르지 않는다', async () => {
    for (const broken of ['abc', '2026-02-31%3A9901', '2026-08-06%3A0', '9901']) {
      const { requests } = renderScreen(
        [
          balanceRoute(),
          lotDetailRoute(heldLotDetail(TODAY)),
          ...historyRoutes(),
          ...lookupRoutes(),
        ],
        `${WITH_HISTORY}&tx=${broken}`,
      );

      await screen.findAllByText(t.history.empty.noSelectionTitle);

      expect(transactionDetailRequests(requests)).toHaveLength(0);
      cleanup();
    }
  });
});

describe('StockStatusScreen — 이력의 빈 상태와 실패', () => {
  it('응답의 원천 전표 번호와 공장 번호가 이력 표에 나오지 않는다', async () => {
    renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      WITH_HISTORY,
    );

    await screen.findByRole('region', { name: t.panes.history });

    const body = (await within(historyPane()).findByRole('table', { name: t.panes.history }))
      .textContent;

    expect(body).toContain('SAMPLE-IT-0001');
    expect(body).toContain(t.history.codeNames.sourceDocumentType.GOODS_RECEIPT ?? '');

    for (const leaked of ['9021', '9022', '9001', '9901', '9902']) {
      expect(body).not.toContain(leaked);
    }
  });

  it('이력의 다시 시도가 같은 조회를 다시 부른다', async () => {
    const { requests, user } = renderScreen(
      [
        balanceRoute(),
        lotDetailRoute(heldLotDetail(TODAY)),
        failingHistoryRoute(),
        transactionDetailRoute(transactionDetailResponse()),
        ...lookupRoutes(),
      ],
      WITH_HISTORY,
    );

    const retry = await within(historyPane()).findByRole('button', {
      name: messages.common.retry,
    });

    const before = historyRequests(requests).length;

    await user.click(retry);

    await waitFor(() => {
      expect(historyRequests(requests).length).toBeGreaterThan(before);
    });

    expect(lastQuery(requests, TRANSACTIONS_PATH)?.get('businessDateFrom')).toBe('2026-07-10');
    expect(currentLocation()).toContain('hfrom=2026-07-10');
  });

  it('이력이 실패해도 기간을 고쳐 다시 조회할 수 있다', async () => {
    const { requests, user } = renderScreen(
      [
        balanceRoute(),
        lotDetailRoute(heldLotDetail(TODAY)),
        failingHistoryRoute(),
        transactionDetailRoute(transactionDetailResponse()),
        ...lookupRoutes(),
      ],
      WITH_HISTORY,
    );

    await within(historyPane()).findByRole('button', { name: messages.common.retry });

    const before = historyRequests(requests).length;

    await pickDate(user, screen.getByLabelText(t.history.periodFrom), '2026-08-01');
    await user.click(within(historyPane()).getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(historyRequests(requests).length).toBeGreaterThan(before);
    });

    expect(lastQuery(requests, TRANSACTIONS_PATH)?.get('businessDateFrom')).toBe('2026-08-01');
    expect(currentLocation()).toContain('hfrom=2026-08-01');
  });
});

describe('StockStatusScreen — 이력과 다른 구획의 관계', () => {
  it('새로고침이 이력과 라인도 다시 부르고 주소를 바꾸지 않는다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      WITH_HISTORY,
    );

    await openFirstTransaction(user);

    await screen.findByRole('table', { name: new RegExp(`^${t.history.lines.title}`) });

    const historyBefore = historyRequests(requests).length;
    const lineBefore = transactionDetailRequests(requests).length;
    const before = currentLocation();

    await user.click(screen.getByRole('button', { name: t.actions.refresh }));

    await waitFor(() => {
      expect(transactionDetailRequests(requests).length).toBeGreaterThan(lineBefore);
    });

    expect(historyRequests(requests).length).toBeGreaterThan(historyBefore);
    expect(currentLocation()).toBe(before);
  });

  it('기간이 없으면 새로고침이 이력을 부르지 않는다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401`,
    );

    await user.click(await screen.findByRole('tab', { name: t.detailTabs.history }));

    await screen.findByText(t.history.empty.notQueriedTitle);

    await user.click(screen.getByRole('button', { name: t.actions.refresh }));

    await waitFor(() => {
      expect(requestsTo(requests, BALANCES_PATH).length).toBeGreaterThan(1);
    });

    expect(historyRequests(requests)).toHaveLength(0);
  });

  it('이력과 라인을 열어도 쓰기 요청이 없다', async () => {
    const { requests, user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      WITH_HISTORY,
    );

    await openFirstTransaction(user);

    await screen.findByRole('table', { name: new RegExp(`^${t.history.lines.title}`) });

    expect(requests.every((request) => request.method === 'GET')).toBe(true);
  });

  it('라인 표의 다시 시도가 품목·LOT·창고·위치·단위를 함께 다시 부른다', async () => {
    const { requests, user } = renderScreen(
      [
        balanceRoute(),
        lotDetailRoute(heldLotDetail(TODAY)),
        ...historyRoutes(),
        failingLookupRoute(UOMS_PATH),
        ...lookupRoutes(),
      ],
      WITH_HISTORY,
    );

    await openFirstTransaction(user);

    await screen.findByText(t.history.lines.referencesFailed);

    const before = [ITEMS_PATH, LOTS_PATH, WAREHOUSES_PATH, LOCATIONS_PATH, UOMS_PATH].map(
      (path) => requestsTo(requests, path).length,
    );

    await user.click(within(historyPane()).getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, UOMS_PATH).length).toBeGreaterThan(before[4] ?? 0);
    });

    for (const [index, path] of [
      ITEMS_PATH,
      LOTS_PATH,
      WAREHOUSES_PATH,
      LOCATIONS_PATH,
    ].entries()) {
      expect(requestsTo(requests, path).length).toBeGreaterThan(before[index] ?? 0);
    }
  });
});

describe('StockStatusScreen — 고르는 중인 창고의 위치 선택지', () => {
  it('창고만 고르면 조회 없이 그 창고의 위치 선택지가 채워진다', async () => {
    const { requests, user } = renderScreen([balanceRoute(), ...lookupRoutes()]);

    await user.click(await screen.findByLabelText(t.filterLabels.warehouse));
    await user.click(await screen.findByRole('option', { name: /SAMPLE-WH-01/ }));

    await waitFor(() => {
      expect(lastQuery(requests, LOCATIONS_PATH)?.get('warehouseId')).toBe('9101');
    });
    await user.click(screen.getByLabelText(t.filterLabels.location));

    expect(
      await screen.findByRole('option', { name: '합성 위치 가 (SAMPLE-LOC-01)' }),
    ).toBeInTheDocument();
    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(0);
  });
});
