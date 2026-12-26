import { messages } from '@omf-mes/i18n';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { QueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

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
const DISPOSITIONS_PATH = '/quality/disposition-decisions';
const PARTNERS_PATH = '/mdm/partners';

const WAREHOUSES_PATH = '/mdm/warehouses';
const itemPath = (itemId: number): string => `/mdm/items/${String(itemId)}`;
const ITEM_PATHS = itemFixtures.map((item) => itemPath(item.itemId));
const ITEM_TEXTS_PATH = '/mdm/item-texts';
const UOMS_PATH = '/mdm/uoms';
const LOTS_PATH = '/trace/lots';
const LOCATIONS_PATH = '/mdm/locations';

const LINES_PATH_MARKER_QTY = 777;
const ITEM_LABEL = 'SAMPLE-ITEM-01 · 합성 품목 가';
const ITEM_LABEL_B = 'SAMPLE-ITEM-02 · 합성 품목 나';
const ITEM_CODE = 'SAMPLE-ITEM-01';
const UOM_LABEL = 'SAMPLE-EA';
const LOCATION_LABEL = '합성 열 가1 (SAMPLE-LOC-A1)';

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
  let release = (): void => {};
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

    if (request.method !== 'GET' && hold.includes(new URL(request.url).pathname)) await gate;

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

interface PendingReturnStub {
  goodsIssueId: number;
  lotId: number;
  issueQty: number;
  sourceLocationId?: number;
  sourceDocumentTypeCode?: 'GOODS_RECEIPT' | 'DISPOSITION_DECISION';
  sourceDocumentId?: number;
}

const pendingReturnRoutes = (pending: PendingReturnStub[] = []): StubRoute[] => {
  const issueOf = (stub: PendingReturnStub) =>
    goodsIssue({
      goodsIssueId: stub.goodsIssueId,
      goodsIssueNo: `GI-PENDING-${String(stub.goodsIssueId)}`,
      issueTypeCode: 'SUPPLIER_RETURN',
      statusCode: 'REGISTERED',
      sourceDocumentTypeCode: stub.sourceDocumentTypeCode ?? 'GOODS_RECEIPT',
      sourceDocumentId: stub.sourceDocumentId ?? 9001,
    });

  return [
    {
      match: (request) => isGet(request, ISSUES_PATH),
      respond: (request) => {
        const lotId = Number(new URL(request.url).searchParams.get('lotId'));

        return jsonResponse(listBody(pending.filter((stub) => stub.lotId === lotId).map(issueOf)));
      },
    },
    ...pending.map((stub): StubRoute => ({
      match: (request) => isGet(request, `${ISSUES_PATH}/${String(stub.goodsIssueId)}`),
      respond: () =>
        jsonResponse({
          goodsIssue: issueOf(stub),
          lines: [
            {
              ...goodsIssueLineFixtures[0],
              goodsIssueId: stub.goodsIssueId,
              lotId: stub.lotId,
              issueQty: stub.issueQty,
              sourceLocationId: stub.sourceLocationId ?? 9801,
            },
          ],
        }),
    })),
  ];
};

const failingPendingReturnsRoute = (): StubRoute => ({
  match: (request) => isGet(request, ISSUES_PATH),
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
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

interface ReturnDecisionStub {
  dispositionDecisionId: number;
  decisionQty: number;
  followUpQty: number;
}

const returnDispositionsRoute = (byLot: Record<number, ReturnDecisionStub> = {}): StubRoute => ({
  match: (request) => isGet(request, DISPOSITIONS_PATH),
  respond: (request) => {
    const decision = byLot[Number(new URL(request.url).searchParams.get('lotId'))];

    return jsonResponse(listBody(decision === undefined ? [] : [decision]));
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

const lookupRoutes = (): StubRoute[] => [
  lookupRoute(WAREHOUSES_PATH, warehouseFixtures),
  ...itemFixtures.map((item) => ({
    match: (request: Request) => isGet(request, itemPath(item.itemId)),
    respond: () => jsonResponse({ item, editability: {} }),
  })),
  {
    match: (request) => isGet(request, ITEM_TEXTS_PATH),
    respond: () =>
      jsonResponse({ items: itemFixtures.map((item) => ({ ...item, itemSpec: null })) }),
  },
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
  returnDispositionsRoute(),
  partnersRoute(),
  postRoute(),
  ...pendingReturnRoutes(),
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
  ITEM_TEXTS_PATH,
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
  DISPOSITIONS_PATH,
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
    expect([...(list[0]?.url.searchParams.keys() ?? [])]).toEqual(['size']);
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

    expect(issueRequests(requests)).toHaveLength(0);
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
      size: '100',
    });
  });

  it('정수가 아닌 조건은 요청에 실리지 않는다', async () => {
    const { requests } = renderScreen(allRoutes(), '?wh=abc&page=0&gr=xyz&q=%20%20');

    await screen.findByText('GR-2026-900001');

    const list = requestsTo(requests, LIST_PATH);

    expect([...(list[0]?.url.searchParams.keys() ?? [])]).toEqual(['size']);
    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(0);
  });

  it('조건을 치는 동안에는 주소가 바뀌지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');

    expect(currentLocation()).toBe(ROUTE);
    expect(requestsTo(requests, LIST_PATH)).toHaveLength(1);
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
});

describe('SupplierReturnScreen — 없는 전표', () => {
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

describe('SupplierReturnScreen — 조회 실패', () => {
  it('「다시 시도」가 그 경로를 실제로 다시 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes([failingListRoute(500)]));

    await screen.findByText(messages.httpError.loadTitle);

    const before = requestsTo(requests, LIST_PATH).length;

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH).length).toBeGreaterThan(before);
    });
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
  it('줄을 고르고 수량을 쳐도 쓰기 요청이 없다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);

    await user.click(selectBox(1));
    await user.type(qtyBox(1), '10');

    expect(issueRequests(requests)).toHaveLength(0);
    expect(requests.map((request) => request.method)).toEqual(requests.map(() => 'GET'));
    expect(requests.map((request) => request.body)).toEqual(requests.map(() => null));
    expect(requests.length).toBeGreaterThan(0);
  });
});

describe('SupplierReturnScreen — 코드 목록이 채워지면', () => {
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
  it('본문에 `postImmediately: false`와 `sendToErp`가 늘 실린다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    const body = issueRequests(requests)[0]?.body as Record<string, unknown>;

    expect(body.postImmediately).toBe(false);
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

  const setupReturnDisposition = async (
    decision: ReturnDecisionStub,
  ): Promise<ReturnType<typeof renderScreen>> => {
    fillCodeLists();

    const rendered = renderScreen(allRoutes([returnDispositionsRoute({ 9601: decision })]));

    await screen.findByText('GR-2026-900001');
    await openReceipt(rendered.user);
    await pickLine(rendered.user);
    await chooseOption(rendered.user, t.fields.supplier, PARTNER_LABEL);
    await chooseOption(rendered.user, t.fields.issueType, SAMPLE_ISSUE_TYPE);
    await chooseOption(rendered.user, t.fields.destinationType, DESTINATION_TYPE_LABEL);
    await chooseOption(rendered.user, t.fields.reason, SAMPLE_REASON);
    await pickDate(rendered.user, screen.getByLabelText(t.fields.issuedDate), '2026-08-06');
    setIssuedTime('09:12');

    return rendered;
  };

  it('공급사 반품 처분이 있는 LOT 은 그 처분을 원천으로 보낸다', async () => {
    const { requests, user } = await setupReturnDisposition({
      dispositionDecisionId: 7001,
      decisionQty: 100,
      followUpQty: 0,
    });

    await openConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(1);
    });

    const body = issueRequests(requests)[0]?.body as Record<string, unknown>;

    expect(body.sourceDocumentTypeCode).toBe('DISPOSITION_DECISION');
    expect(body.sourceDocumentId).toBe(7001);
    expect(body.sourceWarehouseId).toBe(9701);
    expect(body.lines).toEqual([
      { itemId: 9301, lotId: 9601, issueQty: 30, uomId: 9501, sourceLocationId: 9801 },
    ]);
  });

  it('공급사 반품 처분 잔량보다 많으면 요청이 나가지 않는다', async () => {
    const { requests } = await setupReturnDisposition({
      dispositionDecisionId: 7001,
      decisionQty: 100,
      followUpQty: 80,
    });

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });
    expect(screen.getAllByText(t.returnSource.overRemaining(20)).length).toBeGreaterThan(0);
    expect(issueRequests(requests)).toHaveLength(0);
  });

  it('확정 전 반품에 든 수량을 처분 잔량에서 뺀다', async () => {
    fillCodeLists();

    const { user } = renderScreen(
      allRoutes([
        returnDispositionsRoute({
          9601: { dispositionDecisionId: 7001, decisionQty: 100, followUpQty: 0 },
        }),
        ...pendingReturnRoutes([
          {
            goodsIssueId: 9961,
            lotId: 9601,
            issueQty: 80,
            sourceDocumentTypeCode: 'DISPOSITION_DECISION',
            sourceDocumentId: 7001,
          },
        ]),
      ]),
    );

    await screen.findByText('GR-2026-900001');
    await openReceipt(user);
    await pickLine(user);

    expect(await screen.findByText(t.returnSource.overRemaining(20))).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it('확정 전 반품을 뺀 수량보다 많으면 등록할 수 없다', async () => {
    const { requests, user } = await setupReadyToSubmit(
      allRoutes(pendingReturnRoutes([{ goodsIssueId: 9961, lotId: 9601, issueQty: 100 }])),
    );

    expect(
      await screen.findByText(t.pending.overAvailable(20, ON_HAND_9601, 100)),
    ).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();

    await user.clear(qtyBox(1));
    await user.type(qtyBox(1), '20');

    expect(submitButton()).toBeEnabled();
    expect(issueRequests(requests)).toHaveLength(0);
  });

  it('확정 전 반품을 확인하지 못하면 등록할 수 없다', async () => {
    const { requests } = await setupReadyToSubmit(allRoutes([failingPendingReturnsRoute()]));

    expect((await screen.findAllByText(t.pending.failed)).length).toBeGreaterThan(0);
    expect(submitButton()).toBeDisabled();
    expect(issueRequests(requests)).toHaveLength(0);
  });

  it('답을 받지 못하고 그대로 다시 누르면 같은 요청을 보내고, 수량을 바꾸면 새 요청이 된다', async () => {
    const failingPostRoute: StubRoute = {
      match: (request) =>
        request.method === 'POST' && new URL(request.url).pathname === ISSUES_PATH,
      respond: () => {
        throw new TypeError('Failed to fetch');
      },
    };
    const { requests, user } = await setupReadyToSubmit(allRoutes([failingPostRoute]));

    await openConfirm(user);
    await confirmSubmit(user);
    await screen.findByText(t.notes.submitRecheck);

    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 60_000 });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    await openConfirm(user);
    await confirmSubmit(user);
    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(2);
    });

    await screen.findByText(t.notes.submitRecheck);
    await user.clear(qtyBox(1));
    await user.type(qtyBox(1), '29');
    await openConfirm(user);
    await confirmSubmit(user);
    await waitFor(() => {
      expect(issueRequests(requests)).toHaveLength(3);
    });

    const [first, second, third] = issueRequests(requests);
    const keyOf = (request: RecordedRequest | undefined) => request?.headers.get('Idempotency-Key');

    expect(keyOf(second)).toBe(keyOf(first));
    expect(second?.body).toEqual(first?.body);
    expect(keyOf(third)).not.toBe(keyOf(first));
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

  it('등록한 반품 번호를 알림으로 바로 알린다', async () => {
    await succeed();

    expect(await screen.findByText(t.result.done('GI-2026-950001'))).toBeInTheDocument();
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
    expect(requestsTo(requests, ITEM_TEXTS_PATH)).toHaveLength(1);
    expect(requestsTo(requests, UOMS_PATH)).toHaveLength(1);
    expect(requestsTo(requests, LOCATIONS_PATH)).toHaveLength(1);
    expect(requestsTo(requests, PARTNERS_PATH)).toHaveLength(1);
    expect(requestsTo(requests, WAREHOUSES_PATH)).toHaveLength(1);
  });
});

describe('SupplierReturnScreen — 입력 지우기', () => {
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
    expect(await screen.findByText(t.result.done('GI-2026-950001'))).toBeInTheDocument();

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
});
