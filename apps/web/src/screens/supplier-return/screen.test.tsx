import { messages } from '@omf-mes/i18n';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { QueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { pickDate, pickDateRange } from '../../test/date-picker';
import {
  balanceFixtures,
  goodsIssue,
  goodsIssueLineFixtures,
  goodsReceiptFixtures,
  goodsReceiptLineFixtures,
  INTERNAL_IDS,
  itemFixtures,
  locationFixtures,
  lotFixtures,
  ON_HAND_9601,
  PARTNER_LABEL,
  partnerFixtures,
  uomFixtures,
  warehouseFixtures,
} from './fixtures';
import { SELECTION_KEYS } from './filters';
import { LOT_PAGE_SIZE } from './lookups';
import { BALANCE_PAGE_SIZE, balanceKeys, receiptKeys } from './queries';
import { SupplierReturnScreen } from './screen';
import { SessionProvider } from '../../patterns/session';

const t = messages.supplierReturn;

const { codeValues } = vi.hoisted(() => ({
  codeValues: {
    issueType: [] as string[],
    sourceDocumentType: [] as string[],
    destinationType: [] as string[],
    reason: [] as string[],
    receiptType: [] as string[],
    status: [] as string[],
  },
}));

vi.mock('./code-options', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./code-options')>();

  return {
    ...actual,
    PLACEHOLDER_SUPPLIER_RETURN_CODES: codeValues,
    withRuntimeSupplierReturnCodes: () => codeValues,
  };
});

vi.mock('./queries', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./queries')>();

  return {
    ...actual,
    useSupplierReturnCodeValues: () => ({ data: [], isError: false }),
  };
});

const SAMPLE_ISSUE_TYPE = 'SAMPLE_ISSUE_TYPE_A';
const SAMPLE_SOURCE_TYPE = 'SAMPLE_SOURCE_TYPE_A';
const DESTINATION_TYPE = 'PARTNER';
const DESTINATION_TYPE_LABEL = t.codeNames.destinationType.PARTNER;
const OUT_OF_CONTRACT_DESTINATION_TYPE = 'SAMPLE_DESTINATION_TYPE_A';
const SAMPLE_REASON = 'SAMPLE_REASON_A';

const clearCodeLists = (): void => {
  codeValues.issueType = [];
  codeValues.sourceDocumentType = [];
  codeValues.destinationType = [];
  codeValues.reason = [];
  codeValues.receiptType = [];
  codeValues.status = [];
};

const fillCodeLists = (): void => {
  codeValues.issueType = [SAMPLE_ISSUE_TYPE];
  codeValues.sourceDocumentType = [SAMPLE_SOURCE_TYPE];
  codeValues.destinationType = [DESTINATION_TYPE];
  codeValues.reason = [SAMPLE_REASON];
};

beforeEach(clearCodeLists);

const ROUTE = '/logistics/supplier-return';
const LIST_PATH = '/logistics/goods-receipts';
const DETAIL_PATH = '/logistics/goods-receipts/9001';
const OTHER_DETAIL_PATH = '/logistics/goods-receipts/9002';
const MISSING_DETAIL_PATH = '/logistics/goods-receipts/9003';
const LINES_PATH = '/logistics/goods-receipts/9001/lines';
const ISSUES_PATH = '/logistics/goods-issues';
const BALANCES_PATH = '/inventory/balances';
const PARTNERS_PATH = '/mdm/partners';

const WAREHOUSES_PATH = '/mdm/warehouses';
const itemPath = (itemId: number): string => `/mdm/items/${String(itemId)}`;
const ITEM_PATHS = itemFixtures.map((item) => itemPath(item.itemId));
const UOMS_PATH = '/mdm/uoms';
const LOTS_PATH = '/trace/lots';
const LOCATIONS_PATH = '/mdm/locations';

const LINES_PATH_MARKER_QTY = 777;

const WAREHOUSE_LABEL = 'SAMPLE-WH-01 · 합성 창고 가';
const ITEM_LABEL = 'SAMPLE-ITEM-01 · 합성 품목 가';
const ITEM_LABEL_B = 'SAMPLE-ITEM-02 · 합성 품목 나';
const ITEM_CODE = 'SAMPLE-ITEM-01';
const ITEM_CODE_B = 'SAMPLE-ITEM-02';
const UOM_LABEL = 'SAMPLE-EA';
const LOCATION_LABEL = 'SAMPLE-LOC-A1 · 합성 열 가1';

interface RecordedRequest {
  method: string;
  url: URL;
  headers: Headers;
  body: unknown;
}

const createRecordingFetch = (
  routes: StubRoute[],
  hold: string[] = [],
): { fetch: StubFetch; requests: RecordedRequest[]; release: () => void } => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch(routes);
  let release = (): void => {
  };
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const fetch: StubFetch = async (request) => {
    const body: unknown = request.method === 'GET' ? null : await request.clone().json();

    requests.push({
      method: request.method,
      url: new URL(request.url),
      headers: new Headers(request.headers),
      body,
    });

    if (hold.includes(new URL(request.url).pathname)) await gate;

    return stub(request);
  };

  return {
    fetch,
    requests,
    release: () => {
      release();
    },
  };
};

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const listBody = (
  items: unknown[],
  page: Partial<{ page: number; size: number; total: number }> = {},
) => ({ items, page: { page: 1, size: 50, total: items.length, ...page } });

const listRoute = (
  items: unknown[] = goodsReceiptFixtures,
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: () => jsonResponse(listBody(items, page)),
});

const failingListRoute = (status: number, body: unknown = { message: '' }): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: () => jsonResponse(body, { status }),
});

const changingListRoute = (): StubRoute => {
  let call = 0;

  return {
    match: (request) => isGet(request, LIST_PATH),
    respond: () => {
      call += 1;

      return jsonResponse(
        listBody(goodsReceiptFixtures, { total: goodsReceiptFixtures.length + call }),
      );
    },
  };
};

const detailBody = (receiptIndex = 0, lines: unknown[] = goodsReceiptLineFixtures) => ({
  goodsReceipt: goodsReceiptFixtures[receiptIndex],
  lines,
});

const detailRoute = (lines: unknown[] = goodsReceiptLineFixtures): StubRoute => ({
  match: (request) => isGet(request, DETAIL_PATH),
  respond: () => jsonResponse(detailBody(0, lines)),
});

const changingDetailRoute = (): StubRoute => {
  let call = 0;

  return {
    match: (request) => isGet(request, DETAIL_PATH),
    respond: () => {
      call += 1;

      return jsonResponse({
        goodsReceipt: {
          ...goodsReceiptFixtures[0],
          statusCode: `SAMPLE_GR_STATUS_CALL_${String(call)}`,
        },
        lines: goodsReceiptLineFixtures,
      });
    },
  };
};

const changingLinesRoute = (): StubRoute => {
  let call = 0;

  return {
    match: (request) => isGet(request, DETAIL_PATH),
    respond: () => {
      call += 1;

      return jsonResponse(
        detailBody(0, call === 1 ? goodsReceiptLineFixtures : goodsReceiptLineFixtures.slice(1)),
      );
    },
  };
};

const otherDetailRoute = (): StubRoute => ({
  match: (request) => isGet(request, OTHER_DETAIL_PATH),
  respond: () => jsonResponse({ goodsReceipt: goodsReceiptFixtures[1], lines: [] }),
});

const missingDetailRoute = (): StubRoute => ({
  match: (request) => isGet(request, MISSING_DETAIL_PATH),
  respond: () => jsonResponse({ message: '' }, { status: 404 }),
});

const failingDetailRoute = (status = 500): StubRoute => ({
  match: (request) => isGet(request, DETAIL_PATH),
  respond: () => jsonResponse({ message: '' }, { status }),
});

const linesPathRoute = (): StubRoute => ({
  match: (request) => isGet(request, LINES_PATH),
  respond: () =>
    jsonResponse({
      items: [
        {
          ...goodsReceiptLineFixtures[0],
          goodsReceiptLineId: 9411,
          receiptQty: LINES_PATH_MARKER_QTY,
        },
      ],
    }),
});

const partnersRoute = (
  items: unknown[] = partnerFixtures,
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, PARTNERS_PATH),
  respond: () => jsonResponse(listBody(items, page)),
});

const failingPartnersRoute = (): StubRoute => ({
  match: (request) => isGet(request, PARTNERS_PATH),
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
});

const postRoute = (): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === ISSUES_PATH,
  respond: () =>
    jsonResponse(
      { goodsIssue: goodsIssue(), lines: goodsIssueLineFixtures },
      { status: 201, headers: { ETag: '42' } },
    ),
});

const failingPostRoute = (status: number, body: unknown = { message: '' }): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === ISSUES_PATH,
  respond: () => jsonResponse(body, { status }),
});

const brokenPostRoute = (): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === ISSUES_PATH,
  respond: () => {
    throw new TypeError('Failed to fetch');
  },
});

const balancesRoute = (
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, BALANCES_PATH),
  respond: (request) => {
    const itemId = new URL(request.url).searchParams.get('itemId');
    const items = balanceFixtures.filter((balance) => String(balance.itemId) === itemId);

    return jsonResponse(listBody(items, page));
  },
});

const failingBalancesRoute = (): StubRoute => ({
  match: (request) => isGet(request, BALANCES_PATH),
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
});

const changingBalancesRoute = (): StubRoute => {
  const callsByItem = new Map<string, number>();

  return {
    match: (request) => isGet(request, BALANCES_PATH),
    respond: (request) => {
      const itemId = new URL(request.url).searchParams.get('itemId') ?? '';
      const call = (callsByItem.get(itemId) ?? 0) + 1;

      callsByItem.set(itemId, call);

      const items = balanceFixtures
        .filter((balance) => String(balance.itemId) === itemId)
        .map((balance) =>
          balance.lotId === 9601
            ? { ...balance, onHandQty: balance.onHandQty - (call - 1) * 5 }
            : balance,
        );

      return jsonResponse(listBody(items));
    },
  };
};

const lookupRoute = (
  pathname: string,
  items: unknown[],
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse(listBody(items, page)),
});

const lotsRoute = (page?: Partial<{ page: number; size: number; total: number }>): StubRoute => ({
  match: (request) => isGet(request, LOTS_PATH),
  respond: (request) => {
    const itemId = new URL(request.url).searchParams.get('itemId');
    const items =
      itemId === null ? lotFixtures : lotFixtures.filter((lot) => String(lot.itemId) === itemId);

    return jsonResponse(listBody(items, page));
  },
});

const failingLookupRoute = (pathname: string): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
});

const partialFailingLotsRoute = (failingItemId: string): StubRoute => ({
  match: (request) => isGet(request, LOTS_PATH),
  respond: (request) => {
    const itemId = new URL(request.url).searchParams.get('itemId');

    if (itemId === failingItemId) return jsonResponse({ message: '' }, { status: 500 });

    return jsonResponse(listBody(lotFixtures.filter((lot) => String(lot.itemId) === itemId)));
  },
});

const lookupRoutes = (): StubRoute[] => [
  lookupRoute(WAREHOUSES_PATH, warehouseFixtures),
  ...itemFixtures.map((item) => ({
    match: (request: Request) => isGet(request, itemPath(item.itemId)),
    respond: () => jsonResponse({ item, editability: {} }),
  })),
  lookupRoute(UOMS_PATH, uomFixtures),
  lotsRoute(),
  lookupRoute(LOCATIONS_PATH, locationFixtures),
];

const allRoutes = (extra: StubRoute[] = []): StubRoute[] => [
  ...extra,
  listRoute(),
  detailRoute(),
  otherDetailRoute(),
  missingDetailRoute(),
  linesPathRoute(),
  balancesRoute(),
  partnersRoute(),
  postRoute(),
  ...lookupRoutes(),
];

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
  hold: string[] = [],
): {
  requests: RecordedRequest[];
  queryClient: QueryClient;
  release: () => void;
  user: ReturnType<typeof userEvent.setup>;
} => {
  const { fetch, requests, release } = createRecordingFetch(routes, hold);

  const { queryClient } = renderWithProviders(
    <>
      <SessionProvider>
        <SupplierReturnScreen />
      </SessionProvider>
      <LocationProbe />
      <BackProbe />
      <SearchProbe to={navigateTo} />
    </>,
    { fetch, route: `${ROUTE}${search}`, session: null },
  );

  return { requests, queryClient, release, user: userEvent.setup() };
};

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

const KNOWN_PATHS = [
  LIST_PATH,
  DETAIL_PATH,
  OTHER_DETAIL_PATH,
  MISSING_DETAIL_PATH,
  WAREHOUSES_PATH,
  ...ITEM_PATHS,
  UOMS_PATH,
  LOTS_PATH,
  LOCATIONS_PATH,
  BALANCES_PATH,
  PARTNERS_PATH,
  ISSUES_PATH,
];

const expectNoUnknownPath = (requests: RecordedRequest[]): void => {
  expect(
    requests
      .filter((request) => !KNOWN_PATHS.includes(request.url.pathname))
      .map((request) => `${request.method} ${request.url.pathname}`),
  ).toEqual([]);
};

const expectNoFailedQuery = (queryClient: QueryClient): void => {
  expect(
    queryClient
      .getQueryCache()
      .getAll()
      .filter((query) => query.state.status === 'error')
      .map((query) => JSON.stringify(query.queryKey)),
  ).toEqual([]);
};

const currentLocation = (): string => screen.getByTestId('location').textContent ?? '';

const tableAt = (index: number, label: string): HTMLElement => {
  const table = screen.getAllByRole('table')[index];

  if (table === undefined) throw new Error(`${label} 표가 없다`);

  return table;
};

const listTable = (): HTMLElement => tableAt(0, '입고 전표 목록');

const lineTable = (): HTMLElement => tableAt(1, '입고 라인');

const selectReceipt = async (
  user: ReturnType<typeof userEvent.setup>,
  goodsReceiptNo: string,
): Promise<void> => {
  await user.click(screen.getByRole('button', { name: t.actions.selectRow(goodsReceiptNo) }));
};

const search = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByRole('button', { name: messages.common.search }));
};

const refresh = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByRole('button', { name: t.actions.refresh }));
};

const selectBox = (ordinal: number): HTMLElement =>
  screen.getByRole('checkbox', { name: t.lineTable.selectLabel(ordinal) });

const qtyBox = (ordinal: number): HTMLElement =>
  screen.getByRole('textbox', { name: t.lineTable.returnQtyLabel(ordinal) });

const openReceipt = async (
  user: ReturnType<typeof userEvent.setup>,
  goodsReceiptNo = 'GR-2026-900001',
): Promise<void> => {
  await selectReceipt(user, goodsReceiptNo);
  await screen.findAllByText(ITEM_CODE);
};

const expectNoInternalIds = (): void => {
  const panes = [
    screen.getByRole('region', { name: t.panes.list }),
    screen.getByRole('region', { name: t.panes.lines }),
  ];

  for (const pane of panes) {
    for (const id of INTERNAL_IDS) {
      expect(pane.textContent ?? '').not.toContain(id);
    }
  }
};

const submitButton = (): HTMLElement => screen.getByRole('button', { name: t.actions.submit });

const discardButton = (): HTMLElement =>
  screen.getByRole('button', { name: t.actions.discardDrafts });

const issueRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => request.method === 'POST' && request.url.pathname === ISSUES_PATH);

const chooseOption = async (
  user: ReturnType<typeof userEvent.setup>,
  fieldLabel: string,
  optionLabel: string,
): Promise<void> => {
  await user.click(screen.getByRole('combobox', { name: fieldLabel }));
  await user.click(screen.getByRole('option', { name: optionLabel }));
};

const setIssuedTime = (value: string): void => {
  fireEvent.change(screen.getByLabelText(t.fields.issuedTime), { target: { value } });
};

const fillReturnForm = async (
  user: ReturnType<typeof userEvent.setup>,
  destinationType: string = DESTINATION_TYPE,
): Promise<void> => {
  await chooseOption(user, t.fields.supplier, PARTNER_LABEL);
  await chooseOption(user, t.fields.issueType, SAMPLE_ISSUE_TYPE);
  await chooseOption(user, t.fields.sourceDocumentType, SAMPLE_SOURCE_TYPE);
  await chooseOption(
    user,
    t.fields.destinationType,
    destinationType === DESTINATION_TYPE ? DESTINATION_TYPE_LABEL : destinationType,
  );
  await chooseOption(user, t.fields.reason, SAMPLE_REASON);
  await pickDate(user, screen.getByLabelText(t.fields.issuedDate), '2026-08-06');
  setIssuedTime('09:12');
};

const pickLine = async (
  user: ReturnType<typeof userEvent.setup>,
  ordinal = 1,
  qty = '30',
): Promise<void> => {
  await user.click(selectBox(ordinal));
  await user.type(qtyBox(ordinal), qty);
};

const setupReadyToSubmit = async (
  routes: StubRoute[] = allRoutes(),
  search = '',
  navigateTo = '',
  hold: string[] = [],
): Promise<ReturnType<typeof renderScreen>> => {
  fillCodeLists();

  const rendered = renderScreen(routes, search, navigateTo, hold);

  if (search.includes(`${SELECTION_KEYS.goodsReceipt}=`)) {
    await screen.findAllByText(ITEM_CODE);
  } else {
    await screen.findByText('GR-2026-900001');
    await openReceipt(rendered.user);
  }

  await pickLine(rendered.user);
  await fillReturnForm(rendered.user);

  return rendered;
};

const openConfirm = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(submitButton());
};

const confirmSubmit = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: t.actions.confirmSubmit }),
  );
};

describe('SupplierReturnScreen — 첫 진입 조회', () => {
  it('목록 요청이 1회 나가고 조건이 하나도 실리지 않는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    const list = requestsTo(requests, LIST_PATH);

    expect(list).toHaveLength(1);
    expect(list[0]?.url.searchParams.has('receiptDateFrom')).toBe(false);
    expect(list[0]?.url.searchParams.has('receiptDateTo')).toBe(false);
    expect([...(list[0]?.url.searchParams.keys() ?? [])]).toEqual([]);
  });

  it('조건을 심지 않고 주소를 그대로 둔다', async () => {
    renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    expect(currentLocation()).toBe(ROUTE);
  });

  it('결과가 표에 그려지고 배너가 없다', async () => {
    renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    expect(within(listTable()).getAllByRole('row')).toHaveLength(goodsReceiptFixtures.length + 1);
    expect(screen.queryByText(messages.httpError.loadTitle)).not.toBeInTheDocument();
  });

  it('전표를 고르기 전에는 상세를 부르지 않는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(0);
  });

  it('전표를 고르기 전에는 품목·단위·LOT·위치를 부르지 않는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    for (const path of [...ITEM_PATHS, UOMS_PATH, LOTS_PATH, LOCATIONS_PATH]) {
      expect(requestsTo(requests, path)).toHaveLength(0);
    }

    expect(requestsTo(requests, WAREHOUSES_PATH)).toHaveLength(1);
  });

  it('어떤 쓰기 요청도 보내지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');
    await screen.findAllByText(ITEM_CODE);

    expect(requestsTo(requests, ISSUES_PATH)).toHaveLength(0);
    expect(requests.map((request) => request.method)).toEqual(requests.map(() => 'GET'));
    expect(requests.map((request) => request.body)).toEqual(requests.map(() => null));
    expect(requests.length).toBeGreaterThan(0);
  });

  it('전표를 고르기 전에는 거래처를 부르지 않는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    expect(requestsTo(requests, PARTNERS_PATH)).toHaveLength(0);
  });

  it('전표를 고르면 거래처를 한 번 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await waitFor(() => {
      expect(requestsTo(requests, PARTNERS_PATH)).toHaveLength(1);
    });

    expect(requestsTo(requests, PARTNERS_PATH)[0]?.url.searchParams.has('includeInactive')).toBe(
      false,
    );
  });

  it('전표를 고르기 전에는 잔액을 부르지 않는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(0);
    expectNoUnknownPath(requests);
  });
});

describe('SupplierReturnScreen — 주소가 조건을 소유한다', () => {
  it('조회를 누르면 조건이 주소에 실린다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR-2026`);
    });
  });

  it('기간을 고르면 주소와 요청에 함께 실린다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await pickDateRange(
      user,
      screen.getByLabelText(t.fields.periodFrom),
      screen.getByLabelText(t.fields.periodTo),
      '2026-08-01',
      '2026-08-05',
    );
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toContain('from=2026-08-01');
    });

    const list = requestsTo(requests, LIST_PATH);
    const last = list[list.length - 1];

    expect(last?.url.searchParams.get('receiptDateFrom')).toBe('2026-08-01');
    expect(last?.url.searchParams.get('receiptDateTo')).toBe('2026-08-05');
  });

  it('그 주소로 다시 들어가면 같은 조건으로 조회한다', async () => {
    const { requests } = renderScreen(allRoutes(), '?wh=9701&ty=SAMPLE_TY_A&q=GR-2026&page=2');

    await screen.findByText('GR-2026-900001');

    const list = requestsTo(requests, LIST_PATH);

    expect(list).toHaveLength(1);
    expect(Object.fromEntries(list[0]?.url.searchParams ?? [])).toEqual({
      warehouseId: '9701',
      receiptTypeCode: 'SAMPLE_TY_A',
      q: 'GR-2026',
      page: '2',
    });
  });

  it('정수가 아닌 조건은 요청에 실리지 않는다', async () => {
    const { requests } = renderScreen(allRoutes(), '?wh=abc&page=0&gr=xyz&q=%20%20');

    await screen.findByText('GR-2026-900001');

    const list = requestsTo(requests, LIST_PATH);

    expect([...(list[0]?.url.searchParams.keys() ?? [])]).toEqual([]);
    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(0);
  });

  it('조건을 치는 동안에는 주소가 바뀌지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');

    expect(currentLocation()).toBe(ROUTE);
    expect(requestsTo(requests, LIST_PATH)).toHaveLength(1);
  });

  it('조작 한 번에 주소 갱신도 한 번이다', async () => {
    const { user } = renderScreen(allRoutes(), '?page=2');

    await screen.findByText('GR-2026-900001');
    await user.type(screen.getByLabelText(t.fields.q), 'GR');
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR`);
    });

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?page=2`);
    });
  });
});

describe('SupplierReturnScreen — 수명 표', () => {
  it('조건을 바꾸면 첫 쪽으로 돌아가고 고른 전표가 풀린다', async () => {
    const { user } = renderScreen(allRoutes(), '?page=2&gr=9001');

    await screen.findAllByText('GR-2026-900001');
    await user.type(screen.getByLabelText(t.fields.q), 'GR');
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR`);
    });
  });

  it('초기화가 조건·쪽·고른 전표를 함께 비운다', async () => {
    const { user } = renderScreen(allRoutes(), '?q=GR&page=2&gr=9001');

    await screen.findAllByText('GR-2026-900001');
    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  it('쪽을 옮기면 고른 전표가 풀린다', async () => {
    const { user } = renderScreen(
      allRoutes([listRoute(goodsReceiptFixtures, { total: 120 })]),
      '?gr=9001',
    );

    await screen.findAllByText('GR-2026-900001');
    await user.click(screen.getByRole('button', { name: t.actions.nextPage }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?page=2`);
    });
  });

  it('전표를 골라도 조건과 쪽은 그대로다', async () => {
    const { user } = renderScreen(
      allRoutes([listRoute(goodsReceiptFixtures, { page: 2, total: 120 })]),
      '?q=GR&page=2',
    );

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR&page=2&gr=9001`);
    });
  });

  it('고른 전표를 다시 누르면 풀린다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await screen.findAllByText(ITEM_CODE);
    await user.click(screen.getByRole('button', { name: t.actions.deselectRow('GR-2026-900001') }));

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  it('목록이 다시 도착해도 치던 조건이 사라지지 않는다', async () => {
    const { user } = renderScreen(allRoutes([changingListRoute()]));

    await screen.findByText('GR-2026-900001');
    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');

    await refresh(user);

    await waitFor(() => {
      expect(screen.getByText(messages.screenPatterns.pageNav.total(5))).toBeInTheDocument();
    });

    expect(screen.getByLabelText(t.fields.q)).toHaveValue('GR-2026');
  });
});

describe('SupplierReturnScreen — 전표를 고른 뒤', () => {
  it('상세를 1회 부르고 그 응답의 라인을 그린다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');
    await screen.findAllByText(ITEM_CODE);

    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(1);
    expect(within(lineTable()).getAllByRole('row')).toHaveLength(
      goodsReceiptLineFixtures.length + 1,
    );
  });

  it('라인 전용 경로를 부르지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');
    await screen.findAllByText(ITEM_CODE);

    expect(requestsTo(requests, LINES_PATH)).toHaveLength(0);
    expect(screen.getByRole('region', { name: t.panes.lines }).textContent ?? '').not.toContain(
      String(LINES_PATH_MARKER_QTY),
    );
  });

  it('제목줄이 상세 응답의 값을 낸다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');

    const summary = await screen.findByRole('group', { name: t.summary.label });

    expect(summary).toHaveTextContent('GR-2026-900001');
    expect(summary).toHaveTextContent(WAREHOUSE_LABEL);
  });

  it('위치를 그 전표의 창고로 조회한다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');
    await screen.findByText(LOCATION_LABEL);

    const locations = requestsTo(requests, LOCATIONS_PATH);

    expect(locations).toHaveLength(1);
    expect(locations[0]?.url.searchParams.get('warehouseId')).toBe('9701');
  });

  it('자재 LOT을 품목마다 한 번씩 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');
    await screen.findByText('LOT-2026-900010');

    const lots = requestsTo(requests, LOTS_PATH);

    expect(lots).toHaveLength(2);
    expect(lots.map((request) => request.url.searchParams.get('itemId')).sort()).toEqual([
      '9301',
      '9302',
    ]);
    expect(lots[0]?.url.searchParams.get('size')).toBe(String(LOT_PAGE_SIZE));
  });

  it('참조 조회가 미사용까지 받는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');
    await screen.findByText(LOCATION_LABEL);

    for (const path of [WAREHOUSES_PATH, UOMS_PATH, LOCATIONS_PATH]) {
      const sent = requestsTo(requests, path);

      expect(sent).toHaveLength(1);
      expect(sent[0]?.url.searchParams.get('includeInactive')).toBe('true');
    }

    expect(requestsTo(requests, LOTS_PATH)[0]?.url.searchParams.has('includeInactive')).toBe(false);
  });

  it('미사용 창고를 선택지에 남기고 표식을 붙인다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await user.click(screen.getByLabelText(t.fields.warehouse));

    expect(
      screen.getByText(`SAMPLE-WH-02 · 합성 창고 나${t.values.inactiveSuffix}`),
    ).toBeInTheDocument();
    expect(screen.getAllByText(WAREHOUSE_LABEL).length).toBeGreaterThan(0);
    expect(
      screen.queryByText(`${WAREHOUSE_LABEL}${t.values.inactiveSuffix}`),
    ).not.toBeInTheDocument();
  });

  it('보류 중인 LOT에 표식이 붙고 푸는 수단이 없다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');

    expect(await screen.findByText(t.values.lotHeld)).toBeInTheDocument();
    expect(screen.getByText(t.notes.lotHold)).toBeInTheDocument();

    for (const button of screen.getAllByRole('button')) {
      expect(button.textContent ?? '').not.toContain('보류 해제');
    }
  });

  it('보류 여부가 오지 않으면 표식을 내지 않는다', async () => {
    const { user } = renderScreen(
      allRoutes([
        {
          match: (request) => isGet(request, LOTS_PATH),
          respond: (request) => {
            const itemId = new URL(request.url).searchParams.get('itemId');

            return jsonResponse(
              listBody(
                lotFixtures
                  .filter((lot) => String(lot.itemId) === itemId)
                  .map(({ held: _held, ...rest }) => rest),
              ),
            );
          },
        },
      ]),
    );

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');

    expect(await screen.findByText('LOT-2026-900011')).toBeInTheDocument();
    expect(screen.queryByText(t.values.lotHeld)).not.toBeInTheDocument();
    expect(screen.queryByText(t.notes.lotHold)).not.toBeInTheDocument();
  });

  it('두 구획 어디에도 내부 번호가 없다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');

    await screen.findAllByText(ITEM_CODE);

    expect(screen.getAllByText(WAREHOUSE_LABEL).length).toBeGreaterThan(0);
    expect(screen.getByText(t.lineTable.receiptQtyPair(100, UOM_LABEL))).toBeInTheDocument();
    expectNoInternalIds();
  });

  it('참조가 아직 오지 않은 동안 알 수 없음으로 내지 않는다', async () => {
    const { release } = renderScreen(allRoutes(), '?gr=9001', '', ITEM_PATHS);

    await waitFor(() => {
      expect(screen.getAllByText(t.values.referenceLoading)).toHaveLength(
        goodsReceiptLineFixtures.length,
      );
    });

    release();

    expect(await screen.findAllByText(ITEM_CODE)).toHaveLength(2);
  });

  it('없는 품목은 실패가 아니라 알 수 없음이고 복구 수단을 세우지 않는다', async () => {
    const { user } = renderScreen(
      allRoutes([
        {
          match: (request: Request) => isGet(request, itemPath(9302)),
          respond: () => jsonResponse({ message: '' }, { status: 404 }),
        },
      ]),
    );

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');

    await waitFor(() => {
      expect(screen.getAllByText(ITEM_CODE).length).toBeGreaterThan(0);
    });

    expect(screen.queryByText(ITEM_CODE_B)).not.toBeInTheDocument();
    expect(screen.getAllByText(t.values.unknown).length).toBeGreaterThan(0);
    expect(screen.queryByText(t.reasons.lineReferencesFailed)).not.toBeInTheDocument();
    expectNoInternalIds();
  });

  it('참조 목록이 잘려도 조건 줄에 안내문을 달지 않는다', async () => {
    const { user } = renderScreen(
      allRoutes([
        lotsRoute({ total: 99 }),
        lookupRoute(WAREHOUSES_PATH, warehouseFixtures, { total: 99 }),
      ]),
    );

    await screen.findByText('GR-2026-900001');

    expect(screen.queryByText(t.filters.lookupTruncated)).not.toBeInTheDocument();

    await selectReceipt(user, 'GR-2026-900001');

    expect(await screen.findByText(t.reasons.lineReferencesTruncated)).toBeInTheDocument();
  });

  it('잘리지 않았으면 그 안내를 내지 않는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    expect(screen.getAllByText(WAREHOUSE_LABEL).length).toBeGreaterThan(0);
    expect(screen.queryByText(t.filters.lookupTruncated)).not.toBeInTheDocument();

    await selectReceipt(user, 'GR-2026-900001');
    await screen.findAllByText(ITEM_CODE);

    expect(screen.queryByText(t.reasons.lineReferencesTruncated)).not.toBeInTheDocument();
  });

  it('품목 하나만 LOT 조회에 실패해도 실패로 낸다', async () => {
    const { user } = renderScreen(allRoutes([partialFailingLotsRoute('9302')]));

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');

    expect(await screen.findByText(t.reasons.lineReferencesFailed)).toBeInTheDocument();
    expect(screen.getAllByText(t.values.referenceFailed)).toHaveLength(
      goodsReceiptLineFixtures.length,
    );
    expect(screen.queryByText(t.values.lotHeld)).not.toBeInTheDocument();
  });

  it('창고 이름이 아직 오지 않은 동안 알 수 없음으로 내지 않는다', async () => {
    const { release } = renderScreen(allRoutes(), '', '', [WAREHOUSES_PATH]);

    await waitFor(() => {
      expect(screen.getAllByText(t.values.referenceLoading)).toHaveLength(
        goodsReceiptFixtures.length,
      );
    });

    expect(screen.queryByText(t.values.unknown)).not.toBeInTheDocument();

    release();

    expect(await screen.findAllByText(WAREHOUSE_LABEL)).toHaveLength(1);
  });
});

describe('SupplierReturnScreen — 다시 조회', () => {
  it('목록과 상세를 함께 부른다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([changingListRoute(), changingDetailRoute()]),
    );

    await screen.findByText('GR-2026-900001');
    await selectReceipt(user, 'GR-2026-900001');
    await screen.findByText('SAMPLE_GR_STATUS_CALL_1');

    await refresh(user);

    expect(await screen.findByText('SAMPLE_GR_STATUS_CALL_2')).toBeInTheDocument();
    expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(2);
  });

  it('잔액도 함께 부르고 보유 수량이 실제로 갱신된다', async () => {
    const { requests, user } = renderScreen(allRoutes([changingBalancesRoute()]));

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);
    await screen.findAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL));

    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(2);

    await refresh(user);

    await waitFor(() => {
      expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(4);
    });

    await screen.findAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601 - 10, UOM_LABEL));
    expect(
      screen.queryByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL)),
    ).not.toBeInTheDocument();
  });

  it('고르지 않았으면 상세도 잔액도 부르지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes([changingListRoute()]));

    await screen.findByText('GR-2026-900001');
    await refresh(user);

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    });

    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(0);
    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(0);
  });

  it('고르지 않은 채 다시 조회해도 예상 밖 경로로 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes([changingListRoute()]));

    await screen.findByText('GR-2026-900001');
    await refresh(user);

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    });

    expectNoUnknownPath(requests);
    expect(requests.length).toBeGreaterThan(1);
  });

  it('고르지 않은 채 다시 조회해도 쓸모없는 실패를 만들지 않는다', async () => {
    const { queryClient, requests, user } = renderScreen(allRoutes([changingListRoute()]));

    await screen.findByText('GR-2026-900001');
    await refresh(user);

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    });

    expectNoFailedQuery(queryClient);
  });

  it('조건·쪽·고른 전표를 바꾸지 않는다', async () => {
    const { user } = renderScreen(allRoutes([changingListRoute()]), '?q=GR&page=2&gr=9001');

    await screen.findAllByText(ITEM_CODE);
    await refresh(user);

    expect(currentLocation()).toBe(`${ROUTE}?q=GR&page=2&gr=9001`);
  });
});

describe('SupplierReturnScreen — 없는 전표', () => {
  it('상세가 404면 고른 번호를 주소에서 정리하고 사유를 밝힌다', async () => {
    renderScreen(allRoutes(), '?gr=9003');

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  it('주소로 없는 번호를 넣어도 정리된다', async () => {
    const { user } = renderScreen(allRoutes(), '', 'gr=9003');

    await screen.findByText('GR-2026-900001');
    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  it('다시 고르면 그 안내를 거둔다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9003');

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await selectReceipt(user, 'GR-2026-900001');

    await waitFor(() => {
      expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
    });
  });

  it('주소로 유효한 번호를 넣어도 그 안내를 거둔다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9003', 'gr=9001');

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    expect(await screen.findByRole('group', { name: t.summary.label })).toBeInTheDocument();
    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
  });

  it('새로 조회하면 404 안내를 거둔다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9003');

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });

    await user.type(screen.getByLabelText(t.fields.q), 'GR');
    await search(user);

    expect(await screen.findByText(t.empty.noSelectionTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
  });

  it('404 정리가 뒤로가기 기록을 늘리지 않는다', async () => {
    const { user } = renderScreen(allRoutes(), '?q=GR', 'gr=9003');

    await screen.findByText('GR-2026-900001');
    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR`);
    });
  });

  it('404가 아닌 상세 실패는 배너와 다시 시도로 낸다', async () => {
    const { requests, user } = renderScreen(
      [
        failingDetailRoute(),
        listRoute(),
        otherDetailRoute(),
        missingDetailRoute(),
        linesPathRoute(),
        partnersRoute(),
        postRoute(),
        ...lookupRoutes(),
      ],
      '?gr=9001',
    );

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
    expect(currentLocation()).toBe(`${ROUTE}?gr=9001`);

    await user.click(
      within(screen.getByRole('region', { name: t.panes.lines })).getByRole('button', {
        name: messages.common.retry,
      }),
    );

    await waitFor(() => {
      expect(requestsTo(requests, DETAIL_PATH).length).toBeGreaterThan(1);
    });
  });
});

describe('SupplierReturnScreen — 빈 상태 네 갈래', () => {
  it('목록에 결과가 없으면 그 사실을 낸다', async () => {
    renderScreen(allRoutes([listRoute([])]));

    expect(await screen.findByText(t.empty.noResultTitle)).toBeInTheDocument();
  });

  it('쪽 밖이면 첫 쪽으로 가는 길을 낸다', async () => {
    const { user } = renderScreen(allRoutes([listRoute([], { page: 9, total: 120 })]), '?page=9');

    expect(await screen.findByText(t.empty.beyondLastTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  it('전표를 고르기 전에는 아래 구획이 그 사실을 낸다', async () => {
    renderScreen(allRoutes());

    expect(await screen.findByText(t.empty.noSelectionTitle)).toBeInTheDocument();
  });

  it('그 전표에 라인이 없으면 표의 빈 상태가 맡는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900002');
    await selectReceipt(user, 'GR-2026-900002');

    expect(await screen.findByText(t.empty.noLinesTitle)).toBeInTheDocument();
    expect(within(lineTable()).getByText(t.empty.noLinesTitle)).toBeInTheDocument();
  });
});

describe('SupplierReturnScreen — 조회 실패', () => {
  it('목록 조회 실패는 배너로 내고 빈 상태 문구를 함께 내지 않는다', async () => {
    renderScreen(allRoutes([failingListRoute(500)]));

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.empty.beyondLastTitle)).not.toBeInTheDocument();
  });

  it('실패해도 조건 줄은 남는다', async () => {
    renderScreen(allRoutes([failingListRoute(500)]));

    await screen.findByText(messages.httpError.loadTitle);

    expect(screen.getByLabelText(t.fields.q)).toBeInTheDocument();
  });

  it('「다시 시도」가 그 경로를 실제로 다시 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes([failingListRoute(500)]));

    await screen.findByText(messages.httpError.loadTitle);

    const before = requestsTo(requests, LIST_PATH).length;

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH).length).toBeGreaterThan(before);
    });
  });

  it('참조 실패에는 사유와 복구 경로가 붙는다', async () => {
    renderScreen(allRoutes([failingLookupRoute(WAREHOUSES_PATH)]));

    await screen.findByText('GR-2026-900001');

    expect(screen.getByText(t.reasons.referencesFailed)).toBeInTheDocument();
    expect(screen.getAllByText(t.values.referenceFailed).length).toBe(goodsReceiptFixtures.length);
  });
});

describe('SupplierReturnScreen — 값 목록이 확정되지 않은 코드', () => {
  it('입고 유형·상태 선택지가 비어도 칸 아래 안내문은 없다', async () => {
    renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');

    expect(screen.getByLabelText(t.fields.receiptType)).toHaveTextContent(
      messages.pendingCode.placeholder,
    );
    expect(screen.getByLabelText(t.fields.status)).toHaveTextContent(
      messages.pendingCode.placeholder,
    );
    expect(screen.queryByText(messages.pendingCode.note)).not.toBeInTheDocument();
  });
});

describe('SupplierReturnScreen — 보유 수량 조회', () => {
  it('창고·품목·묶는 축·0 포함·쪽 크기를 함께 싣는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    const balances = requestsTo(requests, BALANCES_PATH);

    expect(balances.length).toBeGreaterThan(0);
    expect(Object.fromEntries(balances[0]?.url.searchParams ?? [])).toEqual({
      warehouseId: '9701',
      itemId: '9301',
      groupBy: 'LOCATION',
      includeZero: 'true',
      size: String(BALANCE_PAGE_SIZE),
    });
  });

  it('품목마다 한 번씩 부르고 같은 품목은 한 번만 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await waitFor(() => {
      expect(
        screen.getAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL)).length,
      ).toBeGreaterThan(0);
    });

    expect(
      requestsTo(requests, BALANCES_PATH)
        .map((request) => request.url.searchParams.get('itemId'))
        .sort(),
    ).toEqual(['9301', '9302']);
  });

  it('전표를 고른 뒤에도 예상 밖 경로로 요청이 나가지 않는다', async () => {
    const { requests, queryClient, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    expectNoUnknownPath(requests);
    expectNoFailedQuery(queryClient);
  });

  it('잔액이 아직 오지 않은 동안 확인하지 못함으로 내지 않는다', async () => {
    const { release, user } = renderScreen(allRoutes(), '', '', [BALANCES_PATH]);

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    expect(screen.getAllByText(t.values.onHandLoading).length).toBe(
      goodsReceiptLineFixtures.length,
    );
    expect(screen.queryByText(t.values.onHandUnknown)).not.toBeInTheDocument();
    expect(screen.queryByText(t.reasons.onHandUnknownNote)).not.toBeInTheDocument();

    release();

    await waitFor(() => {
      expect(
        screen.getAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL)).length,
      ).toBeGreaterThan(0);
    });
  });

  it('그 LOT의 잔액이 없는 줄은 확인하지 못함으로 낸다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await screen.findByText(t.values.onHandUnknown);
    expect(screen.getByText(t.reasons.onHandUnknownNote)).toBeInTheDocument();
  });

  it('같은 LOT의 여러 줄을 더해 보인다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await waitFor(() => {
      expect(
        screen.getAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL)).length,
      ).toBeGreaterThan(0);
    });
  });

  it('잔액 조회가 실패하면 사유와 복구 경로가 붙는다', async () => {
    const { requests, user } = renderScreen(allRoutes([failingBalancesRoute()]));

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await screen.findByText(t.reasons.balancesFailed);

    const before = requestsTo(requests, BALANCES_PATH).length;

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, BALANCES_PATH).length).toBeGreaterThan(before);
    });
  });

  it('잔액 목록이 잘리면 상한으로 쓰지 않는다', async () => {
    const { user } = renderScreen(
      allRoutes([balancesRoute({ total: balanceFixtures.length + 1 })]),
    );

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await screen.findByText(t.reasons.balancesTruncated);
    expect(screen.getAllByText(t.values.onHandUnknown).length).toBeGreaterThan(0);
  });

  it('다른 전표를 고르면 그 전표의 창고로 다시 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);
    await selectReceipt(user, 'GR-2026-900002');

    await waitFor(() => {
      expect(screen.getByText(t.empty.noLinesTitle)).toBeInTheDocument();
    });

    expect(
      requestsTo(requests, BALANCES_PATH).every(
        (request) => request.url.searchParams.get('warehouseId') === '9701',
      ),
    ).toBe(true);
  });
});

describe('SupplierReturnScreen — 줄 선택과 반품 수량', () => {
  it('반품 수량 칸이 빈 칸으로 시작한다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    expect(qtyBox(1)).toHaveValue('');
    expect(qtyBox(2)).toHaveValue('');
    expect(screen.getByText(t.lineTable.receiptQtyPair(100, UOM_LABEL))).toBeInTheDocument();
  });

  it('줄을 고르고 수량을 치면 요약이 그만큼 늘어난다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    expect(screen.queryByText(t.selection.none)).not.toBeInTheDocument();

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    expect(screen.getByText(t.selection.summary(1, 10, UOM_LABEL))).toBeInTheDocument();
  });

  it('고른 줄을 다시 누르면 풀린다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.click(selectBox(1));

    expect(selectBox(1)).not.toBeChecked();
    expect(screen.queryByText(t.selection.summary(1, 10, UOM_LABEL))).not.toBeInTheDocument();
  });

  it('수량 0을 인라인 오류로 막는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '0');

    expect(screen.getByText(t.errors.qtyNotPositive)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it('숫자가 아닌 글자를 인라인 오류로 막는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '열개');

    expect(screen.getByText(t.errors.qtyNotNumber)).toBeInTheDocument();
  });

  it('보유 수량을 넘으면 인라인 오류로 막는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await waitFor(() => {
      expect(
        screen.getAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL)).length,
      ).toBeGreaterThan(0);
    });

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '121');

    expect(screen.getByText(t.errors.qtyOverOnHand(ON_HAND_9601))).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it('상한과 같은 값은 막지 않는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await waitFor(() => {
      expect(
        screen.getAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL)).length,
      ).toBeGreaterThan(0);
    });

    await user.click(selectBox(1));
    await user.type(qtyBox(1), String(ON_HAND_9601));

    expect(screen.queryByText(t.errors.qtyOverOnHand(ON_HAND_9601))).not.toBeInTheDocument();
    expect(screen.getByText(t.selection.summary(1, ON_HAND_9601, UOM_LABEL))).toBeInTheDocument();
  });

  it('상한을 확인하지 못한 줄은 아무리 큰 수량이어도 막지 않는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await screen.findByText(t.values.onHandUnknown);

    await user.click(selectBox(2));
    await user.type(qtyBox(2), '999999');

    for (const reason of [
      t.reasons.selectQtyInvalid,
      t.reasons.selectQtyMissing,
      t.reasons.selectNone,
    ]) {
      expect(screen.queryByText(reason)).not.toBeInTheDocument();
    }
  });

  it('고르지 않은 줄의 빈 수량은 막지 않는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    expect(qtyBox(2)).toHaveValue('');
    expect(screen.queryByText(t.reasons.selectQtyMissing)).not.toBeInTheDocument();
  });

  it('고를 수 없는 줄은 사유와 함께 잠긴다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    expect(selectBox(3)).toBeDisabled();
    expect(qtyBox(3)).toBeDisabled();
    expect(selectBox(3)).not.toBeChecked();
    expect(screen.getByText(t.reasons.lineQtyNotPositive)).toBeInTheDocument();
  });

  it('한 줄에 쳐도 다른 줄의 값이 남는다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.type(qtyBox(1), '10');
    await user.type(qtyBox(2), '5');

    expect(qtyBox(1)).toHaveValue('10');
    expect(qtyBox(2)).toHaveValue('5');
  });

  it('줄을 고르고 수량을 쳐도 쓰기 요청이 없다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    expect(requestsTo(requests, ISSUES_PATH)).toHaveLength(0);
    expect(requests.map((request) => request.method)).toEqual(requests.map(() => 'GET'));
    expect(requests.map((request) => request.body)).toEqual(requests.map(() => null));
    expect(requests.length).toBeGreaterThan(0);
  });

  it('반품 처리 버튼이 잠긴 채로 사유와 함께 보인다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    const button = await screen.findByRole('button', { name: t.actions.submit });

    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(t.actionReasons.codeListPending);
  });

  it('줄을 골라도 두 구획 어디에도 내부 번호가 없다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    expect(screen.getAllByText(ITEM_CODE).length).toBeGreaterThan(0);
    expectNoInternalIds();
  });
});

describe('SupplierReturnScreen — 줄 초안의 수명', () => {
  it('다시 조회해도 고른 줄과 친 수량이 남는다', async () => {
    const { user } = renderScreen(allRoutes([changingListRoute(), changingDetailRoute()]));

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    await refresh(user);

    await screen.findByText('SAMPLE_GR_STATUS_CALL_2');

    expect(qtyBox(1)).toHaveValue('10');
    expect(selectBox(1)).toBeChecked();
  });

  it('줄 하나가 사라져도 남은 줄에 친 수량이 살아 있다', async () => {
    const { user } = renderScreen(allRoutes([changingListRoute(), changingLinesRoute()]));

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(2));
    await user.type(qtyBox(2), '10');

    await refresh(user);

    await waitFor(() => {
      expect(screen.getAllByRole('textbox', { name: /번째 줄 반품 수량$/ })).toHaveLength(
        goodsReceiptLineFixtures.length - 1,
      );
    });

    expect(qtyBox(1)).toHaveValue('10');
    expect(selectBox(1)).toBeChecked();
    expect(screen.getByText(t.selection.summary(1, 10, UOM_LABEL))).toBeInTheDocument();
  });

  it('잔액이 늦게 도착해도 친 수량이 사라지지 않는다', async () => {
    const { release, user } = renderScreen(allRoutes(), '', '', [BALANCES_PATH]);

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.type(qtyBox(1), '10');

    release();

    await waitFor(() => {
      expect(
        screen.getAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL)).length,
      ).toBeGreaterThan(0);
    });

    expect(qtyBox(1)).toHaveValue('10');
  });

  it('다른 전표를 고르면 초안이 비워진다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    await selectReceipt(user, 'GR-2026-900002');
    await screen.findByText(t.empty.noLinesTitle);

    await selectReceipt(user, 'GR-2026-900001');
    await screen.findAllByText(ITEM_CODE);

    expect(qtyBox(1)).toHaveValue('');
    expect(selectBox(1)).not.toBeChecked();
  });

  it('주소로 대상을 바꿔도 초안이 비워진다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001', '?gr=9002');

    await screen.findAllByText(ITEM_CODE);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await screen.findByText(t.empty.noLinesTitle);

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900001') }));
    await screen.findAllByText(ITEM_CODE);

    expect(qtyBox(1)).toHaveValue('');
    expect(selectBox(1)).not.toBeChecked();
  });

  it('조건을 바꾸면 초안이 비워진다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await screen.findAllByText(ITEM_CODE);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');
    await search(user);

    await screen.findByText(t.empty.noSelectionTitle);

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900001') }));
    await screen.findAllByText(ITEM_CODE);

    expect(qtyBox(1)).toHaveValue('');
    expect(selectBox(1)).not.toBeChecked();
  });
});

describe('SupplierReturnScreen — 코드 목록이 채워지면', () => {
  it('사유가 「목록 미확정」에서 「고르세요」로 바뀐다', async () => {
    fillCodeLists();

    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    expect(submitButton()).toBeDisabled();
    expect(submitButton()).not.toHaveAccessibleDescription(t.actionReasons.codeListPending);
    expect(submitButton()).toHaveAccessibleDescription(t.reasons.selectNone);
  });

  it('준비 중 안내가 사라지고 코드를 고를 수 있다', async () => {
    fillCodeLists();

    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    const pane = screen.getByRole('region', { name: t.panes.form });

    expect(within(pane).queryByText(messages.pendingCode.note)).not.toBeInTheDocument();

    await chooseOption(user, t.fields.issueType, SAMPLE_ISSUE_TYPE);

    expect(screen.getByRole('combobox', { name: t.fields.issueType })).toHaveTextContent(
      SAMPLE_ISSUE_TYPE,
    );
  });

  it('줄과 반품 정보를 다 채우면 반품 처리가 열린다', async () => {
    const { requests } = await setupReadyToSubmit();

    expect(submitButton()).not.toBeDisabled();
    expect(issueRequests(requests)).toHaveLength(0);
  });

  it('값 목록이 비어 있으면 줄과 수량을 채워도 잠긴 채 요청이 없다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);
    await pickLine(user);

    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAccessibleDescription(t.actionReasons.codeListPending);
    expect(issueRequests(requests)).toHaveLength(0);
  });

  it('공급사를 고르지 않으면 그 사유로 잠긴다', async () => {
    fillCodeLists();

    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);
    await pickLine(user);
    await chooseOption(user, t.fields.issueType, SAMPLE_ISSUE_TYPE);

    expect(submitButton()).toHaveAccessibleDescription(t.actionReasons.needsSupplier);
  });

  it('출고 일자와 시각이 비면 각각 그 사유로 잠긴다', async () => {
    fillCodeLists();

    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);
    await pickLine(user);
    await chooseOption(user, t.fields.supplier, PARTNER_LABEL);
    await chooseOption(user, t.fields.issueType, SAMPLE_ISSUE_TYPE);
    await chooseOption(user, t.fields.sourceDocumentType, SAMPLE_SOURCE_TYPE);
    await chooseOption(user, t.fields.destinationType, DESTINATION_TYPE_LABEL);
    await chooseOption(user, t.fields.reason, SAMPLE_REASON);

    expect(submitButton()).toBeEnabled();
    expect(submitButton()).not.toHaveAccessibleDescription(t.actionReasons.needsIssuedDate);
    expect(submitButton()).not.toHaveAccessibleDescription(t.actionReasons.needsIssuedTime);
  });

  it('코드가 상한을 넘으면 인라인 오류를 내고 보내지 않는다', async () => {
    fillCodeLists();
    codeValues.reason = ['A'.repeat(51)];

    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);
    await pickLine(user);
    await chooseOption(user, t.fields.supplier, PARTNER_LABEL);
    await chooseOption(user, t.fields.issueType, SAMPLE_ISSUE_TYPE);
    await chooseOption(user, t.fields.sourceDocumentType, SAMPLE_SOURCE_TYPE);
    await chooseOption(user, t.fields.destinationType, DESTINATION_TYPE_LABEL);
    await chooseOption(user, t.fields.reason, 'A'.repeat(51));
    await pickDate(user, screen.getByLabelText(t.fields.issuedDate), '2026-08-06');
    setIssuedTime('09:12');

    await openConfirm(user);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(t.errors.codeTooLong(50))).toBeInTheDocument();
    expect(issueRequests(requests)).toHaveLength(0);
  });

  it('계약이 모르는 도착지 유형이 선택지에 실려도 요청이 나가지 않는다', async () => {
    fillCodeLists();
    codeValues.destinationType = [OUT_OF_CONTRACT_DESTINATION_TYPE];

    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);
    await pickLine(user);
    await fillReturnForm(user, OUT_OF_CONTRACT_DESTINATION_TYPE);

    await openConfirm(user);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(OUT_OF_CONTRACT_DESTINATION_TYPE);

    await confirmSubmit(user);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(issueRequests(requests)).toHaveLength(0);
  });
});

describe('SupplierReturnScreen — 확인 창', () => {
  it('누르면 창이 먼저 뜨고 확인 전에는 요청이 없다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openConfirm(user);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(issueRequests(requests)).toHaveLength(0);
  });

  it('창이 공급사·코드 넷·출고 일시·영업일·줄을 그대로 보인다', async () => {
    const { user } = await setupReadyToSubmit();

    await openConfirm(user);

    const dialog = screen.getByRole('dialog');

    expect(dialog).toHaveTextContent(PARTNER_LABEL);
    expect(dialog).toHaveTextContent(SAMPLE_ISSUE_TYPE);
    expect(dialog).toHaveTextContent(SAMPLE_SOURCE_TYPE);
    expect(dialog).toHaveTextContent(t.codeNames.destinationType.PARTNER);
    expect(dialog).toHaveTextContent(SAMPLE_REASON);
    expect(dialog).toHaveTextContent('2026-08-06 09:12');
    expect(
      within(dialog).getByText(t.dialog.businessDateDerived('2026-08-06')),
    ).toBeInTheDocument();
    const targetLine = dialog.querySelector('.info-facts dl');
    expect(targetLine).toHaveTextContent(ITEM_LABEL);
    expect(targetLine).toHaveTextContent('LOT-2026-900010');
    expect(targetLine).toHaveTextContent(t.lineTable.returnQtyPair(30, UOM_LABEL));
    expect(within(dialog).getByText(t.dialog.submitNoUndoHere)).toBeInTheDocument();
    expect(within(dialog).getByText(t.dialog.submitLotHoldKept)).toBeInTheDocument();

    for (const id of INTERNAL_IDS) {
      expect(dialog.textContent ?? '').not.toContain(id);
    }
  });

  it('상한을 확인하지 못한 줄이 섞이면 창이 그 사실을 밝힌다', async () => {
    const { user } = await setupReadyToSubmit();

    await openConfirm(user);

    expect(
      within(screen.getByRole('dialog')).queryByText(t.dialog.submitOnHandUnknown),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.keepEditing }));

    await pickLine(user, 2, '5');
    await openConfirm(user);

    expect(
      within(screen.getByRole('dialog')).getByText(t.dialog.submitOnHandUnknown),
    ).toBeInTheDocument();
  });

  it('두 창 안에 선택칸이 없다', async () => {
    const { user } = await setupReadyToSubmit();

    await openConfirm(user);
    expect(within(screen.getByRole('dialog')).queryAllByRole('combobox')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: t.actions.keepEditing }));
    await user.click(discardButton());

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).queryAllByRole('combobox')).toHaveLength(0);
  });

  it('창이 열린 채 주소로 대상이 바뀌면 닫히고 요청이 없다', async () => {
    const { requests, user } = await setupReadyToSubmit(allRoutes(), '?gr=9001', 'gr=9002');

    await openConfirm(user);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(issueRequests(requests)).toHaveLength(0);
  });

  it('대상이 그대로면 창이 남는다', async () => {
    const { user } = await setupReadyToSubmit();

    await openConfirm(user);
    await user.type(screen.getByLabelText(t.fields.remarks), '합');

    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('계속 입력을 누르면 창이 닫히고 요청이 나가지 않는다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openConfirm(user);
    await user.click(screen.getByRole('button', { name: t.actions.keepEditing }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(issueRequests(requests)).toHaveLength(0);
  });

  it('창이 열린 동안 상한이 줄면 확인해도 요청이 나가지 않는다', async () => {
    fillCodeLists();

    const { requests, queryClient, user } = renderScreen(
      allRoutes([changingBalancesRoute()]),
      '?gr=9001',
    );

    await screen.findAllByText(ITEM_CODE);
    await pickLine(user, 1, '115');
    await fillReturnForm(user);

    expect(submitButton()).not.toBeDisabled();

    await openConfirm(user);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: balanceKeys.onHand(9701, 9301) });
    });

    await screen.findByText(t.lineTable.onHandQtyPair(ON_HAND_9601 - 10, UOM_LABEL));

    expect(currentLocation()).toContain('gr=9001');
    expect(qtyBox(1)).toHaveValue('115');

    await confirmSubmit(user);

    expect(issueRequests(requests)).toHaveLength(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAccessibleDescription(t.reasons.selectQtyInvalid);
  });

  it('창이 열린 동안 고른 줄이 사라지면 확인해도 요청이 나가지 않는다', async () => {
    const { requests, queryClient, user } = await setupReadyToSubmit(
      allRoutes([changingLinesRoute()]),
      '?gr=9001',
    );

    await openConfirm(user);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: receiptKeys.detail(9001) });
    });

    await waitFor(() => {
      expect(screen.queryByRole('checkbox', { name: t.lineTable.selectLabel(3) })).toBeNull();
    });

    expect(currentLocation()).toContain('gr=9001');

    await confirmSubmit(user);

    expect(issueRequests(requests)).toHaveLength(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAccessibleDescription(t.reasons.selectNone);
  });
});

describe('SupplierReturnScreen — 실제로 보내는 것', () => {
  it('본문에 `postImmediately: true`와 `sendToErp`가 늘 실린다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    const body = issueRequests(requests)[0]?.body as Record<string, unknown>;

    expect(body.postImmediately).toBe(true);
    expect(body.sendToErp).toBe(true);
    expect(Object.keys(body)).toEqual(expect.arrayContaining(['postImmediately', 'sendToErp']));
  });

  it('본문이 고른 전표와 표의 줄에서 나온다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    const body = issueRequests(requests)[0]?.body as Record<string, unknown>;

    expect(body.sourceDocumentId).toBe(9001);
    expect(body.sourceWarehouseId).toBe(9701);
    expect(body.destinationId).toBe(9901);
    expect(body.issueTypeCode).toBe(SAMPLE_ISSUE_TYPE);
    expect(body.sourceDocumentTypeCode).toBe(SAMPLE_SOURCE_TYPE);
    expect(body.destinationTypeCode).toBe(DESTINATION_TYPE);
    expect(body.reasonCode).toBe(SAMPLE_REASON);
    expect(body.issuedAt).toMatch(/^2026-08-06T09:12:00[+-]\d{2}:\d{2}$/);
    expect(body.businessDate).toBe('2026-08-06');
    expect(body.occurredAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
    expect(body.lines).toEqual([
      { itemId: 9301, lotId: 9601, issueQty: 30, uomId: 9501, sourceLocationId: 9801 },
    ]);
  });

  it('고르지 않은 줄의 수량은 실리지 않는다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await user.type(qtyBox(2), '5');

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    const body = issueRequests(requests)[0]?.body as { lines: unknown[] };

    expect(body.lines).toHaveLength(1);
  });

  it('`If-Match`를 보내지 않고 멱등 키는 보낸다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    const headers = issueRequests(requests)[0]?.headers;

    expect(headers?.has('If-Match')).toBe(false);
    expect(headers?.get('Idempotency-Key') ?? '').not.toBe('');
  });

  it('전기·취소·라인 치환 경로로 나가지 않는다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    expect(
      requests
        .filter((request) => request.url.pathname !== ISSUES_PATH)
        .map((request) => request.url.pathname)
        .filter((pathname) => pathname.startsWith('/logistics/goods-issues')),
    ).toEqual([]);
    expectNoUnknownPath(requests);
  });
});

describe('SupplierReturnScreen — 전송 중', () => {
  it('연타해도 요청이 1회이고 컨트롤이 잠긴다', async () => {
    const { requests, release, user } = await setupReadyToSubmit(allRoutes(), '', '', [
      ISSUES_PATH,
    ]);

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    expect(submitButton()).toBeDisabled();
    expect(discardButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: messages.common.search })).toBeDisabled();
    expect(screen.getByRole('button', { name: t.actions.refresh })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900002') }));
    expect(currentLocation()).toContain('gr=9001');
    expect(currentLocation()).not.toContain('gr=9002');
    expect(selectBox(1)).toBeDisabled();
    expect(qtyBox(1)).toBeDisabled();
    expect(screen.getByRole('combobox', { name: t.fields.supplier })).toBeDisabled();

    await user.click(submitButton());

    expect(issueRequests(requests)).toHaveLength(1);

    release();

    await screen.findByRole('status', { name: t.result.label });
  });

  it('전송 중에는 조건 칩의 ×로도 대상이 바뀌지 않는다', async () => {
    const { release, user } = await setupReadyToSubmit(allRoutes(), '?st=SAMPLE_ST_A&gr=9001', '', [
      ISSUES_PATH,
    ]);

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    const chip = screen.getByRole('button', { name: t.filters.chipRemoveStatus });

    expect(chip).not.toBeDisabled();

    await user.click(chip);

    expect(currentLocation()).toContain('st=SAMPLE_ST_A');
    expect(currentLocation()).toContain('gr=9001');

    release();

    await screen.findByRole('status', { name: t.result.label });
  });
});

describe('SupplierReturnScreen — 처리 성공', () => {
  const succeed = async (
    routes: StubRoute[] = allRoutes(),
    search = '',
  ): Promise<ReturnType<typeof renderScreen>> => {
    const rendered = await setupReadyToSubmit(routes, search);

    await openConfirm(rendered.user);
    await confirmSubmit(rendered.user);
    await screen.findByRole('status', { name: t.result.label });

    return rendered;
  };

  it('초안 두 벌이 비고 고른 전표는 남는다', async () => {
    await succeed(allRoutes(), '?gr=9001');

    expect(selectBox(1)).not.toBeChecked();
    expect(qtyBox(1)).toHaveValue('');
    expect(screen.getByRole('combobox', { name: t.fields.supplier })).not.toHaveTextContent(
      PARTNER_LABEL,
    );
    expect(currentLocation()).toContain('gr=9001');
  });

  it('목록·상세·잔액을 다시 부르고 이름 참조는 다시 부르지 않는다', async () => {
    const { requests } = await succeed(allRoutes(), '?gr=9001');

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    });

    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(2);
    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(4);

    for (const path of ITEM_PATHS) {
      expect(requestsTo(requests, path)).toHaveLength(1);
    }
    expect(requestsTo(requests, UOMS_PATH)).toHaveLength(1);
    expect(requestsTo(requests, LOCATIONS_PATH)).toHaveLength(1);
    expect(requestsTo(requests, PARTNERS_PATH)).toHaveLength(1);
    expect(requestsTo(requests, WAREHOUSES_PATH)).toHaveLength(1);
  });

  it('전표 번호·상태 코드·서버가 준 줄·ERP 적재를 낸다', async () => {
    await succeed();

    const pane = screen.getByRole('status', { name: t.result.label });

    expect(pane).toHaveTextContent('GI-2026-950001');
    expect(pane).toHaveTextContent('SAMPLE_GI_STATUS_A');
    expect(within(pane).getByText(t.result.erpQueued)).toBeInTheDocument();
    expect(within(pane).getByText(t.result.notConfirmed)).toBeInTheDocument();
    expect(pane.textContent ?? '').not.toContain('재고가 차감');
    expect(pane.textContent ?? '').not.toContain('전기 완료');
  });

  it('줄 목록이 화면이 보낸 줄이 아니라 서버가 준 줄이다', async () => {
    await succeed();

    const pane = screen.getByRole('status', { name: t.result.label });

    expect(pane).toHaveTextContent(
      t.result.linePair(ITEM_LABEL, 'LOT-2026-900010', t.lineTable.returnQtyPair(30, UOM_LABEL)),
    );
    expect(pane).toHaveTextContent('LOT-2026-900011');
  });

  it('결과에 내부 번호가 없다', async () => {
    await succeed();

    const pane = screen.getByRole('status', { name: t.result.label });

    expect(pane.textContent ?? '').toContain(ITEM_LABEL);
    expect(pane.textContent ?? '').toContain('GI-2026-950001');

    for (const id of INTERNAL_IDS) {
      expect(pane.textContent ?? '').not.toContain(id);
    }
  });

  it('창이 닫히고 배너가 없다', async () => {
    await succeed();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(messages.httpError.title)).not.toBeInTheDocument();
  });
});

describe('SupplierReturnScreen — 처리 실패', () => {
  const fail = async (route: StubRoute): Promise<ReturnType<typeof renderScreen>> => {
    const rendered = await setupReadyToSubmit(allRoutes([route]));

    await openConfirm(rendered.user);
    await confirmSubmit(rendered.user);

    return rendered;
  };

  it('검증 실패는 서버 문구를 내고 입력이 남는다', async () => {
    await fail(
      failingPostRoute(400, {
        errors: [{ scope: 'field', field: 'remarks', code: 'INVALID', message: '합성 서버 오류' }],
      }),
    );

    expect(await screen.findByText('합성 서버 오류')).toBeInTheDocument();
    expect(qtyBox(1)).toHaveValue('30');
    expect(screen.getByRole('combobox', { name: t.fields.supplier })).toHaveTextContent(
      PARTNER_LABEL,
    );
    expect(screen.queryByRole('status', { name: t.result.label })).not.toBeInTheDocument();
  });

  it('권한 없음은 다른 문구이고 「최신 불러오기」가 없다', async () => {
    await fail(failingPostRoute(403));

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: messages.conflict.reloadAction }),
    ).not.toBeInTheDocument();
  });

  it('충돌에만 「최신 불러오기」가 붙는다', async () => {
    await fail(failingPostRoute(409, { conflictCause: 'user', message: '' }));

    expect(await screen.findByText(messages.conflict.user)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: messages.conflict.reloadAction }),
    ).toBeInTheDocument();
  });

  it('응답이 없으면 확인 불가 안내가 함께 붙는다', async () => {
    await fail(brokenPostRoute());

    expect(await screen.findByText(messages.httpError.offline)).toBeInTheDocument();
    expect(screen.getByText(t.notes.submitRecheck)).toBeInTheDocument();
  });

  it('다른 갈래에는 확인 불가 안내가 붙지 않는다', async () => {
    await fail(failingPostRoute(403));

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.queryByText(t.notes.submitRecheck)).not.toBeInTheDocument();
  });

  it('성공 뒤 다시 보내 실패하면 결과가 사라지고 배너가 선다', async () => {
    let call = 0;
    const flakyRoute: StubRoute = {
      match: (request) =>
        request.method === 'POST' && new URL(request.url).pathname === ISSUES_PATH,
      respond: () => {
        call += 1;

        return call === 1
          ? jsonResponse(
              { goodsIssue: goodsIssue(), lines: goodsIssueLineFixtures },
              { status: 201 },
            )
          : jsonResponse({ message: '' }, { status: 403 });
      },
    };

    const { user } = await setupReadyToSubmit(allRoutes([flakyRoute]));

    await openConfirm(user);
    await confirmSubmit(user);
    await screen.findByRole('status', { name: t.result.label });

    await pickLine(user);
    await fillReturnForm(user);
    await openConfirm(user);
    await confirmSubmit(user);

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: t.result.label })).not.toBeInTheDocument();
  });
});

describe('SupplierReturnScreen — 실패 배너의 수명', () => {
  const failOnce = async (search: string): Promise<ReturnType<typeof renderScreen>> => {
    const rendered = await setupReadyToSubmit(allRoutes([failingPostRoute(403)]), search);

    await openConfirm(rendered.user);
    await confirmSubmit(rendered.user);
    await screen.findByText(messages.httpError.forbidden);

    return rendered;
  };

  it('실패한 자리에 배너가 그대로 선다', async () => {
    const { user } = await failOnce('?gr=9001');

    await user.type(screen.getByLabelText(t.fields.remarks), '합성');

    expect(screen.getByText(messages.httpError.forbidden)).toBeInTheDocument();
  });

  it('줄 선택과 수량을 바꿔도 배너가 남는다', async () => {
    const { user } = await failOnce('?gr=9001');

    await user.click(selectBox(2));
    await user.type(qtyBox(2), '5');

    expect(screen.getByText(messages.httpError.forbidden)).toBeInTheDocument();
  });

  it('다른 전표로 옮기면 배너가 사라진다', async () => {
    const { user } = await failOnce('?gr=9001');

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900002') }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();
  });

  it('주소로 대상이 바뀌어도 배너가 사라진다', async () => {
    const { user } = await setupReadyToSubmit(
      allRoutes([failingPostRoute(403)]),
      '?gr=9001',
      'gr=9002',
    );

    await openConfirm(user);
    await confirmSubmit(user);
    await screen.findByText(messages.httpError.forbidden);

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();
  });
});

describe('SupplierReturnScreen — 입력 지우기', () => {
  it('버릴 것이 없으면 잠기고 사유가 화면 읽기용으로만 붙는다', async () => {
    fillCodeLists();

    const { user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    expect(discardButton()).toBeEnabled();
    await user.click(discardButton());
    await user.click(screen.getByRole('button', { name: t.actions.confirmDiscard }));

    expect(discardButton()).toBeDisabled();
    expect(discardButton()).toHaveAccessibleDescription(t.actionReasons.nothingToDiscard);
    expect(screen.getByText(t.actionReasons.nothingToDiscard)).toHaveClass('visually-hidden');
  });

  it('두 초안을 확인 창을 거쳐 함께 버린다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await user.click(discardButton());
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.confirmDiscard }));

    expect(qtyBox(1)).toHaveValue('');
    expect(selectBox(1)).not.toBeChecked();
    expect(screen.getByRole('combobox', { name: t.fields.supplier })).not.toHaveTextContent(
      PARTNER_LABEL,
    );
    expect(issueRequests(requests)).toHaveLength(0);
  });

  it('계속 입력을 누르면 초안이 그대로다', async () => {
    const { user } = await setupReadyToSubmit();

    await user.click(discardButton());
    await user.click(screen.getByRole('button', { name: t.actions.keepEditing }));

    expect(qtyBox(1)).toHaveValue('30');
  });
});

describe('SupplierReturnScreen — 대상이 바뀔 때 두 초안', () => {
  const moveToOtherReceipt = async (): Promise<ReturnType<typeof renderScreen>> => {
    const rendered = await setupReadyToSubmit(allRoutes(), '?gr=9001');

    await rendered.user.click(
      screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900002') }),
    );

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    return rendered;
  };

  it('전표를 옮겨도 반품 정보는 그대로 남는다', async () => {
    await moveToOtherReceipt();

    expect(screen.getByRole('combobox', { name: t.fields.supplier })).toHaveTextContent(
      PARTNER_LABEL,
    );
    expect(screen.getByRole('combobox', { name: t.fields.issueType })).toHaveTextContent(
      SAMPLE_ISSUE_TYPE,
    );
    expect(screen.getByRole('combobox', { name: t.fields.sourceDocumentType })).toHaveTextContent(
      SAMPLE_SOURCE_TYPE,
    );
    expect(screen.getByRole('combobox', { name: t.fields.destinationType })).toHaveTextContent(
      DESTINATION_TYPE_LABEL,
    );
    expect(screen.getByRole('combobox', { name: t.fields.reason })).toHaveTextContent(
      SAMPLE_REASON,
    );
    expect(screen.getByLabelText(t.fields.issuedDate)).toHaveTextContent('2026-08-06');
    expect(screen.getByLabelText(t.fields.issuedTime)).toHaveValue('09:12');
  });

  it('전표를 옮기면 줄과 수량은 비워진다', async () => {
    const { user } = await moveToOtherReceipt();

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900001') }));
    await screen.findAllByText(ITEM_CODE);

    expect(selectBox(1)).not.toBeChecked();
    expect(qtyBox(1)).toHaveValue('');
    expect(screen.getByRole('combobox', { name: t.fields.supplier })).toHaveTextContent(
      PARTNER_LABEL,
    );
  });

  it('줄만 빈 상태에서도 입력 지우기가 열려 있다', async () => {
    await moveToOtherReceipt();

    expect(discardButton()).not.toBeDisabled();
    expect(discardButton()).not.toHaveAccessibleDescription(t.actionReasons.nothingToDiscard);
  });

  it('전표를 옮기면 앞 전표의 결과 구획이 사라진다', async () => {
    const { user } = await setupReadyToSubmit(allRoutes(), '?gr=9001');

    await openConfirm(user);
    await confirmSubmit(user);
    await screen.findByRole('status', { name: t.result.label });

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900002') }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    expect(screen.queryByRole('status', { name: t.result.label })).not.toBeInTheDocument();
  });

  it('같은 전표에 머무는 동안에는 결과가 남는다', async () => {
    const { user } = await setupReadyToSubmit(allRoutes(), '?gr=9001');

    await openConfirm(user);
    await confirmSubmit(user);
    await screen.findByRole('status', { name: t.result.label });

    await user.type(screen.getByLabelText(t.fields.remarks), '합성');

    expect(screen.getByRole('status', { name: t.result.label })).toBeInTheDocument();
  });
});

describe('SupplierReturnScreen — 확인 창과 요청의 줄이 같다', () => {
  const dialogLine = (item: string, lot: string, qty: string): string =>
    `${t.dialog.item}${item}${t.lineTable.lot}${lot}${t.dialog.returnQty}${qty}`;

  const dialogLineTexts = (): string[] =>
    [
      ...(screen.getByRole('dialog').querySelector('.info-facts')?.querySelectorAll('dl') ?? []),
    ].map((row) => row.textContent ?? '');

  const requestLineTexts = (requests: RecordedRequest[]): string[] => {
    const body = issueRequests(requests)[0]?.body as {
      lines: { itemId: number; lotId: number; issueQty: number }[];
    };
    const itemNames: Record<number, string> = { 9301: ITEM_LABEL, 9302: ITEM_LABEL_B };
    const lotNames: Record<number, string> = {
      9601: 'LOT-2026-900010',
      9602: 'LOT-2026-900011',
    };

    return body.lines.map((line) =>
      dialogLine(
        itemNames[line.itemId] ?? '',
        lotNames[line.lotId] ?? '',
        t.lineTable.returnQtyPair(line.issueQty, UOM_LABEL),
      ),
    );
  };

  it('고르지 않았는데 수량이 남은 줄은 창에도 요청에도 없다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await user.click(selectBox(2));
    await user.type(qtyBox(2), '5');
    await user.click(selectBox(2));

    expect(qtyBox(2)).toHaveValue('5');
    expect(selectBox(2)).not.toBeChecked();

    await openConfirm(user);

    expect(dialogLineTexts()).toEqual([
      dialogLine(ITEM_LABEL, 'LOT-2026-900010', t.lineTable.returnQtyPair(30, UOM_LABEL)),
    ]);

    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    const body = issueRequests(requests)[0]?.body as { lines: { lotId: number }[] };

    expect(body.lines.map((line) => line.lotId)).toEqual([9601]);
  });

  it('창이 보인 줄과 요청에 실린 줄이 차례까지 같다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await user.click(selectBox(2));
    await user.type(qtyBox(2), '5');

    await openConfirm(user);

    const shown = dialogLineTexts();

    expect(shown).toHaveLength(2);

    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    expect(requestLineTexts(requests)).toEqual(shown);
  });
});

describe('SupplierReturnScreen — 서버 필드 오류의 자리', () => {
  const failWithFieldError = async (
    field: string,
    message: string,
  ): Promise<ReturnType<typeof renderScreen>> => {
    const rendered = await setupReadyToSubmit(
      allRoutes([
        failingPostRoute(400, {
          errors: [{ scope: 'field', field, code: 'INVALID', message }],
        }),
      ]),
    );

    await openConfirm(rendered.user);
    await confirmSubmit(rendered.user);
    await screen.findByText(message);

    return rendered;
  };

  it('반품 사유 오류가 그 선택칸에 붙는다', async () => {
    await failWithFieldError('reasonCode', '합성 사유 오류');

    expect(screen.getByRole('combobox', { name: t.fields.reason })).toHaveAccessibleDescription(
      expect.stringContaining('합성 사유 오류'),
    );
  });

  it('공급사 오류가 그 선택칸에 붙는다', async () => {
    await failWithFieldError('destinationId', '합성 공급사 오류');

    expect(screen.getByRole('combobox', { name: t.fields.supplier })).toHaveAccessibleDescription(
      expect.stringContaining('합성 공급사 오류'),
    );
  });

  it('출고 일시 오류를 날짜 칸과 시각 칸이 함께 가리킨다', async () => {
    await failWithFieldError('issuedAt', '합성 일시 오류');

    expect(screen.getByLabelText(t.fields.issuedTime)).toHaveAccessibleDescription(
      expect.stringContaining('합성 일시 오류'),
    );
    expect(screen.getByLabelText(t.fields.issuedDate)).toHaveAccessibleDescription(
      expect.stringContaining('합성 일시 오류'),
    );
  });

  it('전표를 옮기면 서버가 준 필드 오류도 사라진다', async () => {
    const { user } = await failWithFieldError('reasonCode', '합성 사유 오류');

    expect(screen.getByRole('combobox', { name: t.fields.reason })).toHaveAccessibleDescription(
      expect.stringContaining('합성 사유 오류'),
    );

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900002') }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    expect(screen.queryByText('합성 사유 오류')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: t.fields.reason })).not.toHaveAccessibleDescription(
      expect.stringContaining('합성 사유 오류'),
    );
  });

  it('대상을 떠났다가 되돌아와도 앞 필드 오류가 되살아나지 않는다', async () => {
    const { user } = await failWithFieldError('reasonCode', '합성 사유 오류');

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900002') }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900001') }));
    await screen.findAllByText(ITEM_CODE);

    expect(currentLocation()).toContain('gr=9001');
    expect(screen.queryByText('합성 사유 오류')).not.toBeInTheDocument();
  });

  it('화면에 칸이 없는 필드의 오류는 배너로 올라간다', async () => {
    await failWithFieldError('sourceWarehouseId', '합성 창고 오류');

    for (const control of screen.getAllByRole('combobox')) {
      expect(control).not.toHaveAccessibleDescription(expect.stringContaining('합성 창고 오류'));
    }

    expect(screen.getByText('합성 창고 오류')).toBeInTheDocument();
  });
});

describe('SupplierReturnScreen — 전송 중 주소가 바뀌면', () => {
  const navigateWhileSending = async (
    routes: StubRoute[],
  ): Promise<ReturnType<typeof renderScreen>> => {
    const rendered = await setupReadyToSubmit(routes, '?gr=9001', 'gr=9002', [ISSUES_PATH]);

    await openConfirm(rendered.user);
    await confirmSubmit(rendered.user);

    await waitFor(() => {
      expect(issueRequests(rendered.requests)).toHaveLength(1);
    });

    await rendered.user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    expect(screen.queryByRole('status', { name: t.result.label })).not.toBeInTheDocument();

    return rendered;
  };

  it('늦게 도착한 성공 결과가 다른 전표 위에 서지 않는다', async () => {
    const { requests, release, user } = await navigateWhileSending(allRoutes());

    release();

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH).length).toBeGreaterThan(1);
    });

    expect(screen.queryByRole('status', { name: t.result.label })).not.toBeInTheDocument();
    expect(screen.queryByText('GI-2026-950001')).not.toBeInTheDocument();

    expect(screen.getByRole('combobox', { name: t.fields.supplier })).toHaveTextContent(
      PARTNER_LABEL,
    );
    expect(screen.getByLabelText(t.fields.issuedTime)).toHaveValue('09:12');

    await waitFor(() => {
      expect(discardButton()).not.toBeDisabled();
    });

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900001') }));
    await screen.findAllByText(ITEM_CODE);

    expect(screen.queryByRole('status', { name: t.result.label })).not.toBeInTheDocument();
  });

  it('늦게 도착한 실패 배너가 다른 전표 위에 서지 않는다', async () => {
    const { release } = await navigateWhileSending(allRoutes([failingPostRoute(403)]));

    release();

    await waitFor(() => {
      expect(discardButton()).not.toBeDisabled();
    });

    expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();
    expect(screen.queryByText(t.notes.submitRecheck)).not.toBeInTheDocument();
  });

  it('늦게 도착한 인라인 필드 오류가 다른 전표의 칸에 붙지 않는다', async () => {
    const { release } = await navigateWhileSending(
      allRoutes([
        failingPostRoute(400, {
          errors: [
            { scope: 'field', field: 'reasonCode', code: 'INVALID', message: '합성 사유 오류' },
          ],
        }),
      ]),
    );

    release();

    await waitFor(() => {
      expect(discardButton()).not.toBeDisabled();
    });

    expect(screen.queryByText('합성 사유 오류')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: t.fields.reason })).not.toHaveAccessibleDescription(
      expect.stringContaining('합성 사유 오류'),
    );
  });

  it('대상을 떠났다가 되돌아와도 앞 실패가 되살아나지 않는다', async () => {
    const { user } = await setupReadyToSubmit(allRoutes([failingPostRoute(403)]), '?gr=9001');

    await openConfirm(user);
    await confirmSubmit(user);
    await screen.findByText(messages.httpError.forbidden);

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900002') }));

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900001') }));
    await screen.findAllByText(ITEM_CODE);

    expect(currentLocation()).toContain('gr=9001');
    expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();
  });

  it('대상이 그대로면 늦게 도착한 결과가 선다', async () => {
    const { release, user } = await setupReadyToSubmit(allRoutes(), '?gr=9001', '', [ISSUES_PATH]);

    await openConfirm(user);
    await confirmSubmit(user);

    expect(screen.queryByRole('status', { name: t.result.label })).not.toBeInTheDocument();

    release();

    expect(await screen.findByRole('status', { name: t.result.label })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: t.result.label })).toHaveTextContent(
      'GI-2026-950001',
    );
  });
});
