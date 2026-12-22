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
  plainLotDetail,
  transactionDetailResponse,
  transactionResponseFixtures,
  uomFixtures,
  warehouseFixtures,
} from './fixtures';
import { StockStatusScreen } from './screen';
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
const TRANSACTIONS_PATH = '/inventory/transactions';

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

const fixedBalanceRoute = (
  items: unknown[],
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, BALANCES_PATH),
  respond: () => jsonResponse(listBody(items, page)),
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

const truncatedLookupRoute = (pathname: string, items: unknown[]): StubRoute =>
  lookupRoute(pathname, items, { total: items.length + 1 });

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

const failingLotDetailRoute = (status = 500): StubRoute => ({
  match: (request) => request.method === 'GET' && isLotDetailPath(new URL(request.url).pathname),
  respond: () => jsonResponse({ message: '' }, { status }),
});

const isTransactionDetailPath = (pathname: string): boolean =>
  /^\/inventory\/transactions\/[^/]+\/[^/]+$/.test(pathname);

const transactionDetailRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => isTransactionDetailPath(request.url.pathname));

const historyRoute = (
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, TRANSACTIONS_PATH),
  respond: () => jsonResponse(listBody(transactionResponseFixtures, page)),
});

const emptyHistoryRoute = (): StubRoute => ({
  match: (request) => isGet(request, TRANSACTIONS_PATH),
  respond: () => jsonResponse(listBody([])),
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

const failingTransactionDetailRoute = (status = 500): StubRoute => ({
  match: (request) =>
    request.method === 'GET' && isTransactionDetailPath(new URL(request.url).pathname),
  respond: () => jsonResponse({ message: '' }, { status }),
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

const renderScreenHolding = (
  routes: StubRoute[],
  hold: string[],
  search = '',
): { release: () => void; user: ReturnType<typeof userEvent.setup> } => {
  const stub = createStubFetch(routes);
  let release = (): void => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const isHeld = (pathname: string): boolean =>
    hold.some((each) => pathname === each || pathname.startsWith(`${each}/`));

  const fetch: StubFetch = async (request) => {
    if (isHeld(new URL(request.url).pathname)) await gate;

    return stub(request);
  };

  renderWithProviders(
    <>
      <SessionProvider>
        <StockStatusScreen />
      </SessionProvider>
      <LocationProbe />
    </>,
    { fetch, route: `${ROUTE}${search}`, session: null },
  );

  return { release, user: userEvent.setup() };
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

  it('「결과 없음」·「쪽 밖」이 아니라 「아직 조회하지 않았다」를 낸다', async () => {
    renderScreen([balanceRoute(), ...lookupRoutes()]);

    await screen.findByText(t.empty.notQueriedTitle);

    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.empty.beyondLastTitle)).not.toBeInTheDocument();
  });

  it('창고 전체로 조회하면 지금 공장의 재고를 부른다', async () => {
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
    const user = userEvent.setup();

    await screen.findByText(t.empty.notQueriedTitle);
    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(lastQuery(requests, BALANCES_PATH)?.get('plantId')).toBe('7');
    });
    expect(lastQuery(requests, BALANCES_PATH)?.has('warehouseId')).toBe(false);
    expect(currentLocation()).toBe(`${ROUTE}?wh=all`);
  });

  it('공장을 모르면 창고 전체 조회를 보내지 않는다', async () => {
    const { requests, user } = renderScreen([balanceRoute(), ...lookupRoutes()]);

    await screen.findByText(t.empty.notQueriedTitle);
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(currentLocation()).toBe(`${ROUTE}?wh=all`);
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

  it('자리표시 조건을 주소에 심지 않는다', async () => {
    renderScreen([balanceRoute(), ...lookupRoutes()]);

    await screen.findByText(t.empty.notQueriedTitle);

    expect(currentLocation()).toBe(ROUTE);
  });
});

describe('StockStatusScreen — 품목 이름', () => {
  it('표의 품목 이름은 응답 값이고 품목 상세는 규격을 채우려고 품목마다 한 번만 부른다', async () => {
    const { requests } = renderScreen(
      [
        balanceRoute(),
        lookupRoute(WAREHOUSES_PATH, warehouseFixtures),
        lookupRoute(LOCATIONS_PATH, locationFixtures),
        truncatedLookupRoute(ITEMS_PATH, itemFixtures),
        itemDetailRoute(itemFixtures),
        lookupRoute(LOTS_PATH, lotFixtures),
        lookupRoute(UOMS_PATH, uomFixtures),
        lookupRoute(PARTNERS_PATH, partnerFixtures),
      ],
      WITH_WAREHOUSE,
    );

    expect(await screen.findByText('합성 품목 나')).toBeInTheDocument();
    expect(screen.getByText('SAMPLE-ITEM-02')).toBeInTheDocument();
    const detailPaths = requests
      .map((each) => each.url.pathname)
      .filter((path) => /^\/mdm\/items\/\d+$/.test(path));
    expect(detailPaths).toHaveLength(new Set(detailPaths).size);
  });

  it('참조 목록에 없는 품목도 「알 수 없음」이 아니다', async () => {
    renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findByText(ITEM_NAME);

    expect(balanceTable()).not.toHaveTextContent(t.values.unknown);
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

  it('기본값(page·size·groupBy·includeZero)을 싣지 않는다', async () => {
    const { requests } = renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findByText(ITEM_NAME);

    const query = lastQuery(requests, BALANCES_PATH);

    for (const key of ['page', 'size', 'groupBy', 'includeZero']) {
      expect(query?.has(key)).toBe(false);
    }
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

  it('정수가 아닌 번호 조건은 버리고 조회한다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      '?wh=9101&item=0&lot=1.5&loc=-3&page=0',
    );

    await screen.findByText(ITEM_NAME);

    const query = lastQuery(requests, BALANCES_PATH);

    expect(query?.has('itemId')).toBe(false);
    expect(query?.has('lotId')).toBe(false);
    expect(query?.has('locationId')).toBe(false);
    expect(query?.has('page')).toBe(false);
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

  it('조회 한 번에 히스토리가 한 칸만 늘어난다', async () => {
    const { user } = renderScreen(
      [balanceRoute({ total: 120 }), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&page=2`,
    );

    await screen.findAllByText(ITEM_NAME);

    await user.click(screen.getByLabelText(t.filterLabels.item));
    await user.click(await screen.findByRole('option', { name: ITEM_LABEL }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(currentLocation()).toContain('item=9301');
    });

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}${WITH_WAREHOUSE}&page=2`);
    });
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

  it('초기화 뒤 주소가 첫 진입과 같다', async () => {
    const { user } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&item=9301&sort=onHandQty&page=2`,
    );

    await screen.findAllByText(ITEM_NAME);

    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });
});

describe('StockStatusScreen — 위치 조건의 사용 중지된 위치', () => {
  const INACTIVE_LOCATION = {
    locationId: 9208,
    locationCode: 'SAMPLE-LOC-08',
    locationName: '합성 중지 위치',
    isActive: false,
  };
  const routes = (): StubRoute[] => [
    balanceRoute(),
    lookupRoute(LOCATIONS_PATH, [...locationFixtures, INACTIVE_LOCATION]),
    ...lookupRoutes(),
  ];
  const locationField = async (user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> => {
    await user.click(
      screen.getByRole('button', { name: new RegExp(`^${messages.common.filterMore.open}`) }),
    );
    return screen.getByLabelText(t.filterLabels.location);
  };

  it('고를 수 없다', async () => {
    const { user } = renderScreen(routes(), WITH_WAREHOUSE);
    await screen.findByText(ITEM_NAME);

    await user.click(await locationField(user));

    expect(await screen.findByRole('option', { name: /SAMPLE-LOC-01/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /SAMPLE-LOC-08/ })).toBeNull();
  });

  it('이미 적용된 조건이면 표시를 붙여 남긴다', async () => {
    const { user } = renderScreen(routes(), `${WITH_WAREHOUSE}&loc=9208`);
    await screen.findAllByText(ITEM_NAME);

    const field = await locationField(user);

    await waitFor(() => {
      expect(field).toHaveTextContent(
        `합성 중지 위치 (SAMPLE-LOC-08)${messages.common.reference.inactiveSuffix}`,
      );
    });
  });

  it('다른 창고로 바꾸면 앞 창고에 적용된 위치를 선택지에 섞지 않는다', async () => {
    const { user } = renderScreen(
      [
        balanceRoute(),
        {
          match: (request) =>
            isGet(request, LOCATIONS_PATH) &&
            new URL(request.url).searchParams.get('warehouseId') === '9102',
          respond: () =>
            jsonResponse(
              listBody([{ ...locationFixtures[0], locationId: 9301, locationCode: 'OTHER-LOC' }]),
            ),
        },
        ...lookupRoutes(),
      ],
      `${WITH_WAREHOUSE}&loc=9201`,
    );
    await screen.findAllByText(ITEM_NAME);

    await user.click(screen.getByLabelText(new RegExp(`^${t.filterLabels.warehouse}`)));
    await user.click(await screen.findByRole('option', { name: /SAMPLE-WH-02/ }));
    await user.click(await locationField(user));

    expect(await screen.findByRole('option', { name: /OTHER-LOC/ })).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });
});

describe('StockStatusScreen — 보기 전환', () => {
  it('보기 탭 셋이 있다', async () => {
    renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findAllByText(ITEM_NAME);

    const tabs = screen.getByRole('group', { name: t.views.label });

    expect(within(tabs).getAllByRole('button')).toHaveLength(3);
  });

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

  it('보기를 바꾸면 첫 쪽으로 돌아간다', async () => {
    const { user } = renderScreen(
      [balanceRoute({ total: 300 }), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&page=3`,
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

    expect(currentLocation()).not.toContain('page=');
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

  it('품목이 없어도 LOT별 탭이 열려 있다', async () => {
    renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findAllByText(ITEM_NAME);

    expect(
      within(screen.getByRole('group', { name: t.views.label })).getByRole('button', {
        name: t.views.lot,
      }),
    ).not.toHaveAttribute('aria-disabled');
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

  it('품목을 고르면 LOT별 탭이 열린다', async () => {
    renderScreen([balanceRoute(), ...lookupRoutes()], `${WITH_WAREHOUSE}&item=9301`);

    await screen.findAllByText(ITEM_NAME);

    expect(
      within(screen.getByRole('group', { name: t.views.label })).getByRole('button', {
        name: t.views.lot,
      }),
    ).not.toHaveAttribute('aria-disabled');
  });

  it('활성 보기의 표만 그린다', async () => {
    renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findAllByText(ITEM_NAME);

    expect(screen.getAllByRole('table')).toHaveLength(1);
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

  it('정렬을 바꾸면 첫 쪽으로 돌아간다', async () => {
    const { user } = renderScreen(
      [balanceRoute({ total: 300 }), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&page=3`,
    );

    await screen.findAllByText(ITEM_NAME);

    await user.click(screen.getByRole('button', { name: t.table.onHandQty }));

    await waitFor(() => {
      expect(currentLocation()).toContain('sort=onHandQty');
    });

    expect(currentLocation()).not.toContain('page=');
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

  it('창고를 고르기 전에는 표가 정렬 표시를 내지 않는다', async () => {
    renderScreen([balanceRoute(), ...lookupRoutes()], '?sort=onHandQty');

    await screen.findByText(t.empty.notQueriedTitle);

    expect(sortedHeaderNames()).toEqual([]);
    expect(currentLocation()).toContain('sort=onHandQty');
  });

  it('조회하면 같은 정렬이 표에 표시된다', async () => {
    renderScreen([balanceRoute(), ...lookupRoutes()], `${WITH_WAREHOUSE}&sort=onHandQty`);

    await screen.findAllByText(ITEM_NAME);

    expect(sortedHeaderNames()).toEqual([t.table.onHandQty]);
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

  it('첫 쪽으로 돌아오면 page 키가 주소에서 사라진다', async () => {
    const { user } = renderScreen(
      [balanceRoute({ page: 2, total: 120 }), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&page=2`,
    );

    await screen.findAllByText(ITEM_NAME);

    await user.click(screen.getByRole('button', { name: t.actions.prevPage }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}${WITH_WAREHOUSE}`);
    });
  });

  it('쪽 밖이면 첫 쪽으로 가는 안내가 보인다', async () => {
    const { user } = renderScreen(
      [fixedBalanceRoute([], { page: 9, total: 45 }), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&page=9`,
    );

    await screen.findByText(t.empty.beyondLastTitle);

    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}${WITH_WAREHOUSE}`);
    });
  });

  it('조회했는데 0건이면 「결과 없음」이고 「아직 조회하지 않았다」가 아니다', async () => {
    renderScreen([fixedBalanceRoute([], { total: 0 }), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findByText(t.empty.noResultTitle);

    expect(screen.queryByText(t.empty.notQueriedTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.empty.beyondLastTitle)).not.toBeInTheDocument();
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

  it('권한이 없으면 다시 시도를 내지 않는다', async () => {
    renderScreen([failingBalanceRoute(403), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findByText(messages.httpError.forbidden);

    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

  it('인증 만료(401)는 403이 아니라 500과 같은 갈래로 흐른다', async () => {
    renderScreen([failingBalanceRoute(401), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findByText(messages.httpError.loadTitle);

    expect(screen.getByRole('button', { name: messages.common.retry })).toBeInTheDocument();
    expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();
  });

  it('연결이 끊기면 그 사유를 낸다', async () => {
    renderScreen(
      [
        {
          match: (request) => isGet(request, BALANCES_PATH),
          respond: () => {
            throw new TypeError('네트워크 연결 실패');
          },
        },
        ...lookupRoutes(),
      ],
      WITH_WAREHOUSE,
    );

    expect(await screen.findByText(messages.httpError.offline)).toBeInTheDocument();
  });

  it('조회에 실패해도 조건 줄과 보기 탭이 남는다', async () => {
    renderScreen([failingBalanceRoute(500), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findByText(messages.httpError.loadTitle);

    expect(screen.getByRole('button', { name: messages.common.search })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: t.views.label })).toBeInTheDocument();
  });
});

describe('StockStatusScreen — 참조 값의 네 갈래', () => {
  it('참조 목록이 오면 이름으로 보인다', async () => {
    renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    expect(await screen.findAllByText(ITEM_NAME)).not.toHaveLength(0);
  });

  it('참조 목록이 늦게 오면 그 사이는 로딩 표기이고 「알 수 없음」이 아니다', async () => {
    const { release } = renderScreenHolding(
      [balanceRoute(), ...lookupRoutes()],
      [ITEMS_PATH, UOMS_PATH, PARTNERS_PATH],
      WITH_WAREHOUSE,
    );

    await screen.findByText(t.values.negativeOnHand);

    expect(balanceTable()).toHaveTextContent(t.values.referenceLoading);
    expect(balanceTable()).not.toHaveTextContent(t.values.unknown);

    release();

    expect(await screen.findAllByText(ITEM_NAME)).not.toHaveLength(0);
  });

  it('참조 목록에 없는 번호도 응답 값으로 보이고 「알 수 없음」이 아니다', async () => {
    renderScreen([balanceRoute(), ...lookupRoutes()], `${WITH_WAREHOUSE}&view=location`);

    expect(await screen.findAllByText('합성 위치 나 (SAMPLE-LOC-02)')).not.toHaveLength(0);
    expect(balanceTable()).not.toHaveTextContent(t.values.unknown);
  });

  it('참조를 못 푸는 상태에서도 화면에 내부 번호가 보이지 않는다', async () => {
    renderScreen(
      [
        balanceRoute(),
        failingLookupRoute(WAREHOUSES_PATH),
        failingLookupRoute(LOCATIONS_PATH),
        failingLookupRoute(ITEMS_PATH),
        failingLookupRoute(LOTS_PATH),
        failingLookupRoute(UOMS_PATH),
        failingLookupRoute(PARTNERS_PATH),
      ],
      `${WITH_WAREHOUSE}&item=9301&loc=9201`,
    );

    await screen.findByText(t.reasons.filterReferencesFailed);

    expect(screen.getAllByText(t.values.referenceFailed)).not.toHaveLength(0);

    const text = screen.getByRole('region', { name: t.panes.list }).textContent ?? '';

    for (const id of ['9101', '9201', '9301', '9302', '9501', '9601']) {
      expect(text).not.toContain(id);
    }
  });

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

    expect(await screen.findByText('SAMPLE-LOT-0001')).toBeInTheDocument();
    expect(screen.getByText('SAMPLE-LOT-0002')).toBeInTheDocument();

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

    expect(await screen.findByText('SAMPLE-LOT-0001')).toBeInTheDocument();

    await clearItemAndSearch(user);

    await waitFor(() => {
      expect(currentLocation()).not.toContain('item=');
    });

    expect(currentLocation()).toContain('view=lot');
    expect(lastQuery(requests, BALANCES_PATH)?.get('groupBy')).toBe('LOT');
    expect(await screen.findByText('SAMPLE-LOT-0001')).toBeInTheDocument();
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

describe('StockStatusScreen — 참조 선택지의 한계', () => {
  it('목록이 다 왔으면 잘림 안내를 내지 않는다', async () => {
    renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findAllByText(ITEM_NAME);

    expect(screen.queryByText(t.filters.lookupTruncated)).not.toBeInTheDocument();
  });

  it('참조 목록이 잘려도 조건 줄에 안내문을 달지 않는다', async () => {
    renderScreen(
      [
        balanceRoute(),
        truncatedLookupRoute(WAREHOUSES_PATH, warehouseFixtures),
        lookupRoute(LOCATIONS_PATH, locationFixtures),
        lookupRoute(ITEMS_PATH, itemFixtures),
        lookupRoute(LOTS_PATH, lotFixtures),
        lookupRoute(UOMS_PATH, uomFixtures),
        lookupRoute(PARTNERS_PATH, partnerFixtures),
      ],
      WITH_WAREHOUSE,
    );

    expect(screen.queryByText(t.filters.lookupTruncated)).not.toBeInTheDocument();
  });

  it('미사용 참조는 선택지에만 표식이 붙고 표 칸에는 붙지 않는다', async () => {
    const { user } = renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findAllByText(ITEM_NAME);

    expect(balanceTable()).not.toHaveTextContent(t.values.inactiveSuffix.trim());

    await user.click(screen.getByLabelText(t.filterLabels.item));

    expect(
      await screen.findByRole('option', {
        name: `SAMPLE-ITEM-09 · 합성 품목 자${t.values.inactiveSuffix}`,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('option', { name: ITEM_LABEL })).toBeInTheDocument();
  });
});

describe('StockStatusScreen — 코드 선택지', () => {
  it('조회 결과에서 관측한 코드가 선택지가 된다', async () => {
    const { user } = renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findAllByText(ITEM_NAME);

    await user.click(
      within(screen.getByRole('region', { name: t.panes.search })).getByLabelText(
        t.filterLabels.qualityStatus,
      ),
    );

    expect(screen.getByRole('option', { name: 'SAMPLE_Q_A' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'SAMPLE_Q_B' })).toBeInTheDocument();
  });

  it('결과에 없는 걸린 코드도 선택지에 남아 해제할 수 있다', async () => {
    const { user } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      `${WITH_WAREHOUSE}&qs=SAMPLE_Q_Z`,
    );

    await screen.findAllByText(ITEM_NAME);

    await user.click(
      within(screen.getByRole('region', { name: t.panes.search })).getByLabelText(
        t.filterLabels.qualityStatus,
      ),
    );

    expect(screen.getByRole('option', { name: 'SAMPLE_Q_Z' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: t.filters.all })).toBeInTheDocument();
  });
});

describe('StockStatusScreen — 조건 초안의 수명', () => {
  it('고르는 도중 목록 응답이 도착해도 값이 사라지지 않는다', async () => {
    const { release, user } = renderScreenHolding(
      [balanceRoute(), ...lookupRoutes()],
      [BALANCES_PATH],
      WITH_WAREHOUSE,
    );

    await screen.findByLabelText(t.filterLabels.item);

    await user.click(screen.getByLabelText(t.filterLabels.item));
    await user.click(await screen.findByRole('option', { name: ITEM_LABEL }));

    release();

    await screen.findAllByText(ITEM_NAME);

    expect(screen.getByLabelText(t.filterLabels.item)).toHaveTextContent(ITEM_LABEL);
    expect(currentLocation()).toBe(`${ROUTE}${WITH_WAREHOUSE}`);
  });

  it('바깥에서 주소가 바뀌면 조건 줄이 따라간다', async () => {
    const { user } = renderScreen(
      [balanceRoute(), ...lookupRoutes()],
      WITH_WAREHOUSE,
      'wh=9101&item=9301',
    );

    await screen.findAllByText(ITEM_NAME);

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(screen.getByLabelText(t.filterLabels.item)).toHaveTextContent(ITEM_LABEL);
    });
  });
});

describe('StockStatusScreen — 새로고침', () => {
  it('기준 시각을 내지 않는다', async () => {
    renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findAllByText(ITEM_NAME);

    expect(screen.queryByText(/마지막 갱신/)).not.toBeInTheDocument();
  });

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

    await screen.findByRole('group', { name: t.detail.quantities });

    const listBefore = requestsTo(requests, BALANCES_PATH).length;
    const detailBefore = lotDetailRequests(requests).length;
    const before = currentLocation();

    await user.click(screen.getByRole('button', { name: t.actions.refresh }));

    await waitFor(() => {
      expect(lotDetailRequests(requests).length).toBeGreaterThan(detailBefore);
    });

    expect(requestsTo(requests, BALANCES_PATH).length).toBeGreaterThan(listBefore);
    expect(currentLocation()).toBe(before);
    expect(screen.getByRole('group', { name: t.detail.quantities })).toBeInTheDocument();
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

describe('StockStatusScreen — 요약과 집계', () => {
  it('합계 행이 없다', async () => {
    renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findAllByText(ITEM_NAME);

    expect(balanceTable().querySelector('tfoot')).toBeNull();
  });

  it('가용 수량을 서버가 준 값 그대로 그린다', async () => {
    renderScreen([balanceRoute(), ...lookupRoutes()], WITH_WAREHOUSE);

    await screen.findAllByText(ITEM_NAME);

    expect(within(balanceTable()).getAllByText('77')).not.toHaveLength(0);
    expect(within(balanceTable()).queryByText('85')).not.toBeInTheDocument();
  });
});

const selectFirstLot = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(
    await screen.findByRole('button', { name: t.actions.selectRow('SAMPLE-LOT-0001') }),
  );
};

const detailPane = (): HTMLElement => screen.getByRole('region', { name: t.panes.detail });

const listPane = (): HTMLElement => screen.getByRole('region', { name: t.panes.list });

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

  it('다시 누르면 선택이 풀리고 구획이 되돌아간다', async () => {
    const { user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      LOT_VIEW,
    );

    await selectFirstLot(user);

    await screen.findByRole('group', { name: t.detail.quantities });

    await user.click(
      screen.getByRole('button', { name: t.actions.deselectRow('SAMPLE-LOT-0001') }),
    );

    await screen.findByText(t.empty.noSelectionTitle);

    expect(currentLocation()).not.toContain('sel=');
  });

  it('보기를 바꾸면 상세 구획이 사라진다', async () => {
    const { user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      LOT_VIEW,
    );

    await selectFirstLot(user);

    await screen.findByRole('group', { name: t.detail.quantities });

    await user.click(
      within(screen.getByRole('group', { name: t.views.label })).getByRole('button', {
        name: t.views.item,
      }),
    );

    await waitFor(() => {
      expect(currentLocation()).not.toContain('sel=');
    });

    expect(screen.queryByRole('region', { name: t.panes.detail })).not.toBeInTheDocument();
  });

  it('품목별 보기에는 상세 구획이 없다', async () => {
    renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...lookupRoutes()],
      WITH_WAREHOUSE,
    );

    await screen.findAllByText(ITEM_NAME);

    expect(screen.queryByRole('region', { name: t.panes.detail })).not.toBeInTheDocument();
  });
});

describe('StockStatusScreen — 고른 LOT의 수명', () => {
  it('결과에 없는 LOT을 주소로 넣으면 sel이 사라진다', async () => {
    const { user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...lookupRoutes()],
      LOT_VIEW,
      'wh=9101&view=lot&item=9301&sel=9999',
    );

    await screen.findByText(t.empty.noSelectionTitle);

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(currentLocation()).not.toContain('sel=');
    });

    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();
  });

  it('결과에 있는 LOT을 주소로 넣으면 상세가 열린다', async () => {
    renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401`,
    );

    expect(await screen.findByRole('group', { name: t.detail.quantities })).toBeInTheDocument();
    expect(currentLocation()).toContain('sel=9401');
  });

  it('목록 응답 전에는 선택을 지우지 않는다', async () => {
    const { release } = renderScreenHolding(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...lookupRoutes()],
      [BALANCES_PATH],
      `${LOT_VIEW}&sel=9401`,
    );

    await screen.findByRole('status', { name: t.loading.lotDetail });

    expect(currentLocation()).toContain('sel=9401');
    expect(screen.queryByText(t.empty.noSelectionTitle)).not.toBeInTheDocument();

    release();

    expect(await screen.findByRole('group', { name: t.detail.quantities })).toBeInTheDocument();
    expect(currentLocation()).toContain('sel=9401');
  });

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
  it('수량 다섯과 보류·외부 식별자를 낸다', async () => {
    renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401`,
    );

    await screen.findByRole('group', { name: t.detail.quantities });

    const pane = within(detailPane());

    for (const label of [
      t.detail.onHandQty,
      t.detail.reservedQty,
      t.detail.pickedQty,
      t.detail.blockedQty,
      t.detail.availableQty,
    ]) {
      expect(pane.getByText(label)).toBeInTheDocument();
    }

    expect(pane.getByText(t.detail.holds.wholeLot)).toBeInTheDocument();
    expect(pane.getByText('SAMPLE-EXT-0001')).toBeInTheDocument();
  });

  it('기한이 지난 LOT을 열어도 쓰기 요청이 없다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), lotDetailRoute(expiredLotDetail(TODAY)), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401`,
    );

    expect(await screen.findByText(t.detail.expiryPassed)).toBeInTheDocument();
    expect(requests.every((request) => request.method === 'GET')).toBe(true);
  });

  it('유효기한이 없으면 표식이 붙지 않는다', async () => {
    renderScreen(
      [balanceRoute(), lotDetailRoute(plainLotDetail()), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401`,
    );

    await screen.findByRole('group', { name: t.detail.quantities });

    expect(screen.queryByText(t.detail.expiryPassed)).not.toBeInTheDocument();
    expect(screen.queryByText(t.detail.expirySoon)).not.toBeInTheDocument();
  });

  it('예약·피킹은 목록이 아니라 상세에서만 보인다', async () => {
    renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401`,
    );

    await screen.findByRole('group', { name: t.detail.quantities });

    expect(within(detailPane()).getByText(t.detail.reservedQty)).toBeInTheDocument();
    expect(within(listPane()).getByRole('table').textContent?.includes(t.detail.reservedQty)).toBe(
      false,
    );
  });
});

describe('StockStatusScreen — 상세 조회 실패', () => {
  it('배너가 상세 구획에만 나오고 목록은 남는다', async () => {
    renderScreen(
      [balanceRoute(), failingLotDetailRoute(), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401`,
    );

    const retry = await screen.findByRole('button', { name: messages.common.retry });

    expect(detailPane()).toContainElement(retry);
    expect(
      within(within(listPane()).getByRole('table')).getAllByText('SAMPLE-LOT-0001').length,
    ).toBeGreaterThan(0);
  });

  it('실패를 빈 상태로 말하지 않는다', async () => {
    renderScreen(
      [balanceRoute(), failingLotDetailRoute(), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401`,
    );

    await screen.findByRole('region', { name: t.panes.detail });
    await screen.findByRole('button', { name: messages.common.retry });

    expect(screen.queryByText(t.empty.noSelectionTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.detail.holds.emptyTitle)).not.toBeInTheDocument();
  });

  it('권한이 없으면 다시 시도를 내지 않는다', async () => {
    renderScreen(
      [balanceRoute(), failingLotDetailRoute(403), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401`,
    );

    const pane = within(await screen.findByRole('region', { name: t.panes.detail }));

    expect(await pane.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(pane.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

  it('목록이 실패하면 상세 구획을 내지 않는다', async () => {
    renderScreen(
      [failingBalanceRoute(500), lotDetailRoute(heldLotDetail(TODAY)), ...lookupRoutes()],
      `${LOT_VIEW}&sel=9401`,
    );

    await screen.findByRole('button', { name: messages.common.retry });

    expect(screen.queryByRole('region', { name: t.panes.detail })).not.toBeInTheDocument();
  });
});

const WITH_HISTORY = `${LOT_VIEW}&sel=9401&hfrom=2026-07-10&hto=2026-08-10`;

const historyPane = (): HTMLElement => screen.getByRole('region', { name: t.panes.history });

const historyRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, TRANSACTIONS_PATH);

const historyTable = (): HTMLElement =>
  within(historyPane()).getByRole('table', { name: t.panes.history });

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

  it('첫 쪽과 크기를 싣지 않는다', async () => {
    const { requests } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      WITH_HISTORY,
    );

    await waitFor(() => {
      expect(historyRequests(requests)).toHaveLength(1);
    });

    const query = lastQuery(requests, TRANSACTIONS_PATH);

    expect(query?.has('page')).toBe(false);
    expect(query?.has('size')).toBe(false);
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

  it('거래가 0건이면 아랫단 「선택한 거래가 없습니다」를 내지 않고, 있으면 낸다(omf-all-around#451)', async () => {
    renderScreen(
      [
        balanceRoute(),
        lotDetailRoute(heldLotDetail(TODAY)),
        emptyHistoryRoute(),
        ...lookupRoutes(),
      ],
      WITH_HISTORY,
    );

    await within(historyPane()).findByText(t.history.empty.noResultTitle);
    expect(screen.queryByText(t.history.empty.noSelectionTitle)).toBeNull();
  });

  it('거래가 있으면 고르기 전 「선택한 거래가 없습니다」를 낸다', async () => {
    renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      WITH_HISTORY,
    );

    expect(await screen.findByText(t.history.empty.noSelectionTitle)).toBeInTheDocument();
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

  it('다시 누르면 선택이 풀리고 라인 표가 사라진다', async () => {
    const { user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      WITH_HISTORY,
    );

    await openFirstTransaction(user);

    await screen.findByRole('table', { name: new RegExp(`^${t.history.lines.title}`) });

    await user.click(
      screen.getByRole('button', { name: t.history.hideLinesRow('SAMPLE-IT-0001') }),
    );

    await screen.findByText(t.history.empty.noSelectionTitle);

    expect(currentLocation()).not.toContain('tx=');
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

  it('기간을 바꿔 조회하면 고른 거래가 풀린다', async () => {
    const { user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      WITH_HISTORY,
    );

    await openFirstTransaction(user);

    await screen.findByRole('table', { name: new RegExp(`^${t.history.lines.title}`) });

    await pickDate(user, screen.getByLabelText(t.history.periodTo), '2026-08-20');
    await user.click(within(historyPane()).getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(currentLocation()).not.toContain('tx=');
    });

    expect(screen.getByText(t.history.empty.noSelectionTitle)).toBeInTheDocument();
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
  it('이력이 0건이면 「기록이 없다」이고 미조회가 아니다', async () => {
    renderScreen(
      [
        balanceRoute(),
        lotDetailRoute(heldLotDetail(TODAY)),
        emptyHistoryRoute(),
        transactionDetailRoute(transactionDetailResponse()),
        ...lookupRoutes(),
      ],
      WITH_HISTORY,
    );

    await screen.findByText(t.history.empty.noResultTitle);

    expect(screen.queryByText(t.history.empty.notQueriedTitle)).not.toBeInTheDocument();
  });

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

  it('이력을 기다리는 동안 「기록이 없다」를 내지 않는다', async () => {
    const { release } = renderScreenHolding(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      [TRANSACTIONS_PATH],
      WITH_HISTORY,
    );

    await screen.findByRole('status', { name: t.loading.history });

    expect(screen.queryByText(t.history.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.history.empty.notQueriedTitle)).not.toBeInTheDocument();

    release();

    expect(await screen.findByText('SAMPLE-IT-0001')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: t.loading.history })).not.toBeInTheDocument();
  });

  it('이력 실패가 LOT 상세와 잔액 목록을 가리지 않는다', async () => {
    renderScreen(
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

    expect(historyPane()).toContainElement(retry);
    expect(screen.getByRole('tab', { name: t.detailTabs.info })).toBeEnabled();
    expect(
      within(within(listPane()).getByRole('table')).getAllByText('SAMPLE-LOT-0001').length,
    ).toBeGreaterThan(0);
  });

  it('이력 실패를 빈 상태로 말하지 않는다', async () => {
    renderScreen(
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

    expect(screen.queryByText(t.history.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.history.empty.notQueriedTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.history.empty.noSelectionTitle)).not.toBeInTheDocument();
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

  it('권한이 없어도 기간 두 칸과 조회는 남는다', async () => {
    renderScreen(
      [
        balanceRoute(),
        lotDetailRoute(heldLotDetail(TODAY)),
        failingHistoryRoute(403),
        transactionDetailRoute(transactionDetailResponse()),
        ...lookupRoutes(),
      ],
      WITH_HISTORY,
    );

    const pane = within(await screen.findByRole('region', { name: t.panes.history }));

    await pane.findByText(messages.httpError.forbidden);

    expect(screen.getByLabelText(t.history.periodFrom)).toBeEnabled();
    expect(pane.getByRole('button', { name: messages.common.search })).toBeEnabled();
  });

  it('이력에 권한이 없으면 다시 시도를 내지 않는다', async () => {
    renderScreen(
      [
        balanceRoute(),
        lotDetailRoute(heldLotDetail(TODAY)),
        failingHistoryRoute(403),
        transactionDetailRoute(transactionDetailResponse()),
        ...lookupRoutes(),
      ],
      WITH_HISTORY,
    );

    const pane = within(await screen.findByRole('region', { name: t.panes.history }));

    expect(await pane.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(pane.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

  it('라인 실패가 이력 목록을 가리지 않는다', async () => {
    const { user } = renderScreen(
      [
        balanceRoute(),
        lotDetailRoute(heldLotDetail(TODAY)),
        historyRoute(),
        failingTransactionDetailRoute(),
        ...lookupRoutes(),
      ],
      WITH_HISTORY,
    );

    await openFirstTransaction(user);

    await within(historyPane()).findByRole('button', { name: messages.common.retry });

    expect(within(historyTable()).getByText('SAMPLE-IT-0001')).toBeInTheDocument();
    expect(screen.queryByText(t.history.empty.noSelectionTitle)).not.toBeInTheDocument();
  });

  it('잔액 목록이 실패하면 이력 구획을 내지 않는다', async () => {
    renderScreen(
      [
        failingBalanceRoute(500),
        lotDetailRoute(heldLotDetail(TODAY)),
        ...historyRoutes(),
        ...lookupRoutes(),
      ],
      WITH_HISTORY,
    );

    await screen.findByRole('button', { name: messages.common.retry });

    expect(screen.queryByRole('region', { name: t.panes.history })).not.toBeInTheDocument();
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

  it('보기를 바꾸면 이력 기간과 고른 거래가 주소에서 사라진다', async () => {
    const { user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      WITH_HISTORY,
    );

    await openFirstTransaction(user);

    await screen.findByRole('table', { name: new RegExp(`^${t.history.lines.title}`) });

    await user.click(
      within(screen.getByRole('group', { name: t.views.label })).getByRole('button', {
        name: t.views.item,
      }),
    );

    await waitFor(() => {
      expect(currentLocation()).not.toContain('hfrom=');
    });

    expect(currentLocation()).not.toContain('hto=');
    expect(currentLocation()).not.toContain('tx=');
    expect(currentLocation()).not.toContain('sel=');
    expect(screen.queryByRole('region', { name: t.panes.history })).not.toBeInTheDocument();
  });

  it('잔액 조건을 바꿔 조회하면 이력 키가 함께 사라진다', async () => {
    const { user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      WITH_HISTORY,
    );

    await screen.findByRole('region', { name: t.panes.history });

    await user.click(
      within(screen.getByRole('region', { name: t.panes.search })).getByRole('button', {
        name: messages.common.search,
      }),
    );

    await waitFor(() => {
      expect(currentLocation()).not.toContain('sel=');
    });

    expect(currentLocation()).not.toContain('hfrom=');
    expect(currentLocation()).not.toContain('tx=');
  });

  it('결과에 없는 LOT으로 바뀌면 이력 키도 함께 사라진다', async () => {
    const { user } = renderScreen(
      [balanceRoute(), lotDetailRoute(heldLotDetail(TODAY)), ...historyRoutes(), ...lookupRoutes()],
      WITH_HISTORY,
      'wh=9101&view=lot&item=9301&sel=9999&hfrom=2026-07-10&hto=2026-08-10&tx=2026-08-06%3A9901',
    );

    await screen.findByRole('region', { name: t.panes.history });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(currentLocation()).not.toContain('sel=');
    });

    expect(currentLocation()).not.toContain('hfrom=');
    expect(currentLocation()).not.toContain('hto=');
    expect(currentLocation()).not.toContain('tx=');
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
