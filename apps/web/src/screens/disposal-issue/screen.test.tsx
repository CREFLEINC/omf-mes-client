import { messages } from '@omf-mes/i18n';
import type { QueryClient } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
  approvalRequestDetailFixture,
  balanceResponseFixturesByItem,
  createdIssueLineResponseFixtures,
  createdIssueResponseFixture,
  goodsIssueLineResponseFixtures,
  goodsIssueResponseFixtures,
  goodsReceiptResponseFixtures,
  itemFixtures,
  locationFixtures,
  lotFixturesByItem,
  PARTNER_LABEL,
  partnerFixtures,
  receiptLineResponseFixtures,
  SAMPLE_PARTNER_ROLE,
  SAMPLE_FORM_CODES,
  SAMPLE_DEFECT_WAREHOUSE_TYPE,
  uomFixtures,
  warehouseFixtures,
} from './fixtures';
import type { DisposalPartnerRoleCode } from './code-options';
import { DisposalIssueScreen } from './screen';
import { SessionProvider } from '../../patterns/session';

const t = messages.disposalIssue;

const { codeValues, defectTypeCodes, approvedStatusCodes, partnerRole } = vi.hoisted(() => {
  const partnerRole: { code: DisposalPartnerRoleCode } = { code: '' };

  return {
    codeValues: {
      issueType: [] as string[],
      sourceDocumentType: [] as string[],
      reason: [] as string[],
      receiptType: [] as string[],
      status: [] as string[],
      issueStatus: [] as string[],
    },
    defectTypeCodes: [] as string[],
    approvedStatusCodes: [] as string[],
    partnerRole,
  };
});

vi.mock('./code-options', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./code-options')>();

  return {
    ...actual,
    PLACEHOLDER_DISPOSAL_ISSUE_CODES: codeValues,
    useDisposalCodeLists: () => ({
      values: codeValues,
      names: {
        issueType: new Map<string, string>(),
        sourceDocumentType: new Map<string, string>(),
        reason: new Map<string, string>(),
        receiptType: new Map<string, string>(),
        status: new Map<string, string>(),
        issueStatus: new Map<string, string>(),
      },
      historyIssueTypes: codeValues.issueType,
    }),
    DEFECT_WAREHOUSE_TYPE_CODES: defectTypeCodes,
    get DISPOSAL_PARTNER_ROLE_CODE(): DisposalPartnerRoleCode {
      return partnerRole.code;
    },
  };
});

vi.mock('./approval-progress', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./approval-progress')>();

  return { ...actual, APPROVED_APPROVAL_STATUS_CODES: approvedStatusCodes };
});

beforeEach(() => {
  codeValues.receiptType = [];
  codeValues.status = [];
  codeValues.issueType = [];
  codeValues.reason = [];
  codeValues.issueStatus = [];
  defectTypeCodes.length = 0;
  approvedStatusCodes.length = 0;
  partnerRole.code = '';
});

const fillDefectWarehouseTypes = (): void => {
  defectTypeCodes.push(SAMPLE_DEFECT_WAREHOUSE_TYPE);
};

const fillPartnerRole = (): void => {
  partnerRole.code = SAMPLE_PARTNER_ROLE;
};

const ROUTE = '/logistics/disposal-issue';
const LIST_PATH = '/logistics/goods-receipts';
const WAREHOUSES_PATH = '/mdm/warehouses';

const DETAIL_PATH = '/logistics/goods-receipts/9001';
const MISSING_DETAIL_PATH = '/logistics/goods-receipts/9002';
const BALANCES_PATH = '/inventory/balances';
const itemPath = (itemId: number): string => `/mdm/items/${String(itemId)}`;
const ITEM_PATHS = itemFixtures.map((item) => itemPath(item.itemId));
const ITEM_TEXTS_PATH = '/mdm/item-texts';
const PARTNERS_PATH = '/mdm/partners';
const UOMS_PATH = '/mdm/uoms';
const LOTS_PATH = '/trace/lots';
const LOCATIONS_PATH = '/mdm/locations';

const ISSUES_PATH = '/logistics/goods-issues';
const ISSUE_DETAIL_PATH = '/logistics/goods-issues/9501';
const CREATED_DETAIL_PATH = '/logistics/goods-issues/9504';
const CREATED_APPROVAL_PATH = '/logistics/goods-issues/9504:request-approval';
const RESUBMIT_APPROVAL_PATH = '/logistics/goods-issues/9502:request-approval';
const POST_PATH = '/logistics/goods-issues/9501:post';
const MISSING_POST_PATH = '/logistics/goods-issues/9502:post';
const MISSING_ISSUE_DETAIL_PATH = '/logistics/goods-issues/9502';
const APPROVAL_DETAIL_PATH = '/app/approval-requests/9521';

const LINES_PATH = '/logistics/goods-receipts/9001/lines';
const ISSUE_LINES_PATH = '/logistics/goods-issues/9501/lines';
const APPROVAL_LIST_PATH = '/app/approval-requests';

const WAREHOUSE_LABEL = 'SAMPLE-WH-01 · 합성 폐기창고 가';
const OTHER_WAREHOUSE_LABEL = 'SAMPLE-WH-02 · 합성 자재창고 나';

const LINES_ONLY_QTY = 7777;

interface RecordedRequest {
  method: string;
  url: URL;
  headers: Headers;
  body: unknown;
}

const isRequestedLotLookup = (request: Request): boolean =>
  request.method === 'GET' && new URL(request.url).searchParams.has('sourceDocumentTypeCode');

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

    if (hold.includes(new URL(request.url).pathname) && !isRequestedLotLookup(request)) await gate;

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
  items: unknown[] = goodsReceiptResponseFixtures,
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
        listBody(goodsReceiptResponseFixtures, {
          total: goodsReceiptResponseFixtures.length + call,
        }),
      );
    },
  };
};

const warehousesRoute = (
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, WAREHOUSES_PATH),
  respond: () => jsonResponse(listBody(warehouseFixtures, page)),
});

const failingWarehousesRoute = (): StubRoute => ({
  match: (request) => isGet(request, WAREHOUSES_PATH),
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
});

const detailBody = (lines: unknown[] = receiptLineResponseFixtures) => ({
  goodsReceipt: goodsReceiptResponseFixtures[0],
  lines,
});

const detailRoute = (lines?: unknown[]): StubRoute => ({
  match: (request) => isGet(request, DETAIL_PATH),
  respond: () => jsonResponse(detailBody(lines)),
});

const changingDetailRoute = (): StubRoute => {
  let call = 0;

  return {
    match: (request) => isGet(request, DETAIL_PATH),
    respond: () => {
      call += 1;

      return jsonResponse({
        goodsReceipt: {
          ...goodsReceiptResponseFixtures[0],
          receiptDatetime: `2026-08-06T09:${String(10 + call).padStart(2, '0')}:00+09:00`,
        },
        lines: receiptLineResponseFixtures.map((line, index) =>
          index === 2 ? { ...line, receiptQty: line.receiptQty + call } : line,
        ),
      });
    },
  };
};

const balancesRoute = (): StubRoute => ({
  match: (request) => isGet(request, BALANCES_PATH),
  respond: (request) => {
    const itemId = Number(new URL(request.url).searchParams.get('itemId'));

    return jsonResponse(listBody(balanceResponseFixturesByItem[itemId] ?? []));
  },
});

const failingReferenceRoute = (pathname: string): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
});

const lineReferenceRoutes = (): StubRoute[] => [
  ...itemFixtures.map((item) => ({
    match: (request: Request) => isGet(request, itemPath(item.itemId)),
    respond: () => jsonResponse({ item, editability: {} }),
  })),
  {
    match: (request) => isGet(request, ITEM_TEXTS_PATH),
    respond: () =>
      jsonResponse({ items: itemFixtures.map((item) => ({ ...item, itemSpec: null })) }),
  },
  {
    match: (request) => isGet(request, UOMS_PATH),
    respond: () => jsonResponse(listBody(uomFixtures)),
  },
  {
    match: (request) => isGet(request, LOTS_PATH),
    respond: (request) => {
      const itemId = Number(new URL(request.url).searchParams.get('itemId'));

      return jsonResponse(listBody(lotFixturesByItem[itemId] ?? []));
    },
  },
  {
    match: (request) => isGet(request, LOCATIONS_PATH),
    respond: () => jsonResponse(listBody(locationFixtures)),
  },
  partnersRoute(),
];

const partnersRoute = (): StubRoute => ({
  match: (request) => isGet(request, PARTNERS_PATH),
  respond: (request) =>
    jsonResponse(
      listBody(
        new URL(request.url).searchParams.has('roleTypeCode')
          ? partnerFixtures.slice(0, 1)
          : partnerFixtures,
      ),
    ),
});

const issueListRoute = (
  items: unknown[] = goodsIssueResponseFixtures,
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, ISSUES_PATH),
  respond: () => jsonResponse(listBody(items, page)),
});

const failingIssueListRoute = (status: number): StubRoute => ({
  match: (request) => isGet(request, ISSUES_PATH),
  respond: () => jsonResponse({ message: '' }, { status }),
});

const issueDetailBody = (
  lines: unknown[] = goodsIssueLineResponseFixtures,
  issue: unknown = goodsIssueResponseFixtures[0],
) => ({ goodsIssue: issue, lines });

const issueDetailRoute = (
  lines?: unknown[],
  issue?: unknown,
  pathname = ISSUE_DETAIL_PATH,
): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse(issueDetailBody(lines, issue)),
});

const failingIssueDetailRoute = (status: number, pathname = ISSUE_DETAIL_PATH): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse({ message: '' }, { status }),
});

const changingApprovalRoute = (): StubRoute => {
  let call = 0;

  return {
    match: (request) => isGet(request, APPROVAL_DETAIL_PATH),
    respond: () => {
      call += 1;

      return jsonResponse({
        ...approvalRequestDetailFixture,
        request: {
          ...approvalRequestDetailFixture.request,
          statusCode: `SAMPLE_AP_STATUS_${String(call)}`,
        },
      });
    },
  };
};

const approvalRoute = (detail: unknown = approvalRequestDetailFixture): StubRoute => ({
  match: (request) => isGet(request, APPROVAL_DETAIL_PATH),
  respond: () => jsonResponse(detail),
});

const failingApprovalRoute = (status: number): StubRoute => ({
  match: (request) => isGet(request, APPROVAL_DETAIL_PATH),
  respond: () => jsonResponse({ message: '' }, { status }),
});

const CREATED_DETAIL_ETAG = '"token-created-detail"';
const COLLECTION_ETAG = '"token-collection"';

const isPost = (request: Request, pathname: string): boolean =>
  request.method === 'POST' && new URL(request.url).pathname === pathname;

const createdDetailBody = (lines: unknown[] = createdIssueLineResponseFixtures) => ({
  goodsIssue: createdIssueResponseFixture,
  lines,
});

const createRoute = (): StubRoute => ({
  match: (request) => isPost(request, ISSUES_PATH),
  respond: () =>
    jsonResponse(createdDetailBody(), { status: 201, headers: { ETag: COLLECTION_ETAG } }),
});

const failingCreateRoute = (status: number, body: unknown = { message: '' }): StubRoute => ({
  match: (request) => isPost(request, ISSUES_PATH),
  respond: () => jsonResponse(body, { status }),
});

const createdDetailRoute = (etag = CREATED_DETAIL_ETAG): StubRoute => ({
  match: (request) => isGet(request, CREATED_DETAIL_PATH),
  respond: () => jsonResponse(createdDetailBody(), { headers: { ETag: etag } }),
});

const rotatingCreatedDetailRoute = (): StubRoute => {
  let served = 0;

  return {
    match: (request) => isGet(request, CREATED_DETAIL_PATH),
    respond: () => {
      served += 1;

      return jsonResponse(createdDetailBody(), { headers: { ETag: `"token-${String(served)}"` } });
    },
  };
};

const approvalSubmitRoute = (pathname = CREATED_APPROVAL_PATH): StubRoute => ({
  match: (request) => isPost(request, pathname),
  respond: () => jsonResponse({ approvalRequestId: 9523 }, { status: 202 }),
});

const failingApprovalSubmitRoute = (
  status: number,
  body: unknown = { message: '' },
  pathname = CREATED_APPROVAL_PATH,
): StubRoute => ({
  match: (request) => isPost(request, pathname),
  respond: () => jsonResponse(body, { status }),
});

const chainRoutes = (): StubRoute[] => [createRoute(), createdDetailRoute(), approvalSubmitRoute()];

const laterPhaseRoutes = (): StubRoute[] => [
  {
    match: (request) => isGet(request, LINES_PATH),
    respond: () =>
      jsonResponse(listBody([{ ...receiptLineResponseFixtures[0], receiptQty: LINES_ONLY_QTY }])),
  },
  {
    match: (request) => isGet(request, ISSUE_LINES_PATH),
    respond: () => jsonResponse(listBody(goodsIssueLineResponseFixtures)),
  },
  {
    match: (request) => isGet(request, APPROVAL_LIST_PATH),
    respond: () => jsonResponse(listBody([])),
  },
  {
    match: (request) => request.method === 'POST' && new URL(request.url).pathname === ISSUES_PATH,
    respond: () => jsonResponse({}, { status: 201 }),
  },
  {
    match: (request) => isPost(request, MISSING_POST_PATH),
    respond: () => jsonResponse(goodsIssueResponseFixtures[1]),
  },
];

const allRoutes = (extra: StubRoute[] = []): StubRoute[] => [
  ...extra,
  listRoute(),
  warehousesRoute(),
  detailRoute(),
  balancesRoute(),
  issueListRoute(),
  issueDetailRoute(),
  approvalRoute(),
  ...lineReferenceRoutes(),
  ...laterPhaseRoutes(),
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
  strict = false,
): {
  requests: RecordedRequest[];
  queryClient: QueryClient;
  user: ReturnType<typeof userEvent.setup>;
  release: () => void;
} => {
  const { fetch, requests, release } = createRecordingFetch(routes, hold);

  const tree = (
    <>
      <SessionProvider>
        <DisposalIssueScreen />
      </SessionProvider>
      <LocationProbe />
      <BackProbe />
      <SearchProbe to={navigateTo} />
    </>
  );

  const { queryClient } = renderWithProviders(strict ? <StrictMode>{tree}</StrictMode> : tree, {
    fetch,
    route: `${ROUTE}${search}`,
    session: null,
  });

  return { requests, queryClient, user: userEvent.setup(), release };
};

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

const KNOWN_PATHS = [
  ITEM_TEXTS_PATH,
  '/mdm/items',
  LIST_PATH,
  WAREHOUSES_PATH,
  DETAIL_PATH,
  BALANCES_PATH,
  ...ITEM_PATHS,
  UOMS_PATH,
  LOTS_PATH,
  LOCATIONS_PATH,
  PARTNERS_PATH,
  ISSUES_PATH,
  ISSUE_DETAIL_PATH,
  MISSING_ISSUE_DETAIL_PATH,
  APPROVAL_DETAIL_PATH,
  CREATED_DETAIL_PATH,
  CREATED_APPROVAL_PATH,
  RESUBMIT_APPROVAL_PATH,
  POST_PATH,
  MISSING_POST_PATH,
];

const expectNoUnknownPath = (requests: RecordedRequest[]): void => {
  expect(
    requests
      .filter((request) => !KNOWN_PATHS.includes(request.url.pathname))
      .map((request) => `${request.method} ${request.url.pathname}`),
  ).toEqual([]);
};

const SELECTION_PATHS = [
  DETAIL_PATH,
  BALANCES_PATH,
  ...ITEM_PATHS,
  UOMS_PATH,
  LOTS_PATH,
  LOCATIONS_PATH,
];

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

const listTable = (): HTMLElement => {
  const table = screen.getAllByRole('table')[0];

  if (table === undefined) throw new Error('입고 전표 목록 표가 없다');

  return table;
};

const waitForList = async (): Promise<void> => {
  await waitFor(() => {
    expect(within(listTable()).getByText('GR-2026-900001')).toBeInTheDocument();
  });
};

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

const openOptions = async (
  user: ReturnType<typeof userEvent.setup>,
  label: string,
): Promise<HTMLElement> => {
  await user.click(screen.getByLabelText(label));

  return screen.getByRole('listbox');
};

describe('DisposalIssueScreen — 첫 진입 조회', () => {
  it('목록 요청이 1회 나가고 조건이 하나도 실리지 않는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await waitForList();

    const list = requestsTo(requests, LIST_PATH);

    expect(list).toHaveLength(1);
    expect(list[0]?.url.searchParams.has('warehouseId')).toBe(false);
    expect(list[0]?.url.searchParams.has('receiptDateFrom')).toBe(false);
    expect([...(list[0]?.url.searchParams.keys() ?? [])]).toEqual(['size']);
  });

  it('창고 이름을 첫 진입에 1회 받는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await waitForList();

    expect(requestsTo(requests, WAREHOUSES_PATH)).toHaveLength(1);
    expect(screen.getAllByText(WAREHOUSE_LABEL).length).toBeGreaterThan(0);
  });

  it('고르기 전에는 목록과 창고 말고 어느 경로도 부르지 않는다', async () => {
    const { requests, queryClient } = renderScreen(allRoutes());

    await waitForList();

    expect(
      requests
        .filter((request) => request.url.pathname !== LIST_PATH)
        .filter((request) => request.url.pathname !== WAREHOUSES_PATH)
        .map((request) => `${request.method} ${request.url.pathname}`),
    ).toEqual([]);
    expectNoUnknownPath(requests);
    expectNoFailedQuery(queryClient);
  });

  it('어떤 쓰기 요청도 보내지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await waitForList();
    await selectReceipt(user, 'GR-2026-900001');
    await user.type(screen.getByLabelText(t.fields.q), 'GR');
    await search(user);

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH).length).toBeGreaterThan(1);
    });

    expect(requests.map((request) => request.method)).toEqual(requests.map(() => 'GET'));
    expect(requests.map((request) => request.body)).toEqual(requests.map(() => null));
    expect(requests.length).toBeGreaterThan(0);
  });
});

describe('DisposalIssueScreen — 주소가 조건을 소유한다', () => {
  it('기간을 고르면 주소와 요청에 함께 실린다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await waitForList();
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
    const { requests } = renderScreen(
      allRoutes(),
      '?wh=9701&from=2026-08-01&to=2026-08-05&ty=SAMPLE_TY_A&st=SAMPLE_ST_A&q=GR-2026&page=2',
    );

    await waitForList();

    const list = requestsTo(requests, LIST_PATH);

    expect(list).toHaveLength(1);
    expect(Object.fromEntries(list[0]?.url.searchParams ?? [])).toEqual({
      warehouseId: '9701',
      receiptDateFrom: '2026-08-01',
      receiptDateTo: '2026-08-05',
      receiptTypeCode: 'SAMPLE_TY_A',
      statusCode: 'SAMPLE_ST_A',
      q: 'GR-2026',
      page: '2',
      size: '100',
    });
  });

  it('정수가 아닌 조건과 없는 날짜는 요청에 실리지 않는다', async () => {
    const { requests } = renderScreen(
      allRoutes(),
      '?wh=abc&page=0&gr=xyz&q=%20%20&from=2026-02-31&to=2026-13-01',
    );

    await waitForList();

    const list = requestsTo(requests, LIST_PATH);

    expect([...(list[0]?.url.searchParams.keys() ?? [])]).toEqual(['size']);
    expect(list).toHaveLength(1);
  });

  it('실존하는 날짜는 요청에 실린다', async () => {
    const { requests } = renderScreen(allRoutes(), '?from=2026-02-28');

    await waitForList();

    expect(requestsTo(requests, LIST_PATH)[0]?.url.searchParams.get('receiptDateFrom')).toBe(
      '2026-02-28',
    );
  });

  it('조건을 치는 동안에는 주소가 바뀌지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await waitForList();
    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');

    expect(currentLocation()).toBe(ROUTE);
    expect(requestsTo(requests, LIST_PATH)).toHaveLength(1);
  });
});

describe('DisposalIssueScreen — 수명 표', () => {
  it('조건이 걸린 상태에서 쪽을 옮기면 조건은 남고 선택만 풀린다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([listRoute(goodsReceiptResponseFixtures, { total: 120 })]),
      '?wh=9701&q=GR&gr=9001',
    );

    await waitForList();
    await user.click(screen.getByRole('button', { name: t.actions.nextPage }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?wh=9701&q=GR&page=2`);
    });

    const last = requestsTo(requests, LIST_PATH).at(-1);

    expect(Object.fromEntries(last?.url.searchParams ?? [])).toEqual({
      warehouseId: '9701',
      q: 'GR',
      page: '2',
      size: '100',
    });
  });

  it('고르기 전 다시 조회는 목록만 다시 부르고 참조는 건드리지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes([changingListRoute()]));

    await waitForList();

    expect(requestsTo(requests, WAREHOUSES_PATH)).toHaveLength(1);

    await refresh(user);

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    });

    expect(requestsTo(requests, WAREHOUSES_PATH)).toHaveLength(1);
    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(0);
    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(0);
  });

  it('다시 조회가 조건과 선택을 그대로 둔다', async () => {
    const { requests, user } = renderScreen(allRoutes([changingListRoute()]), '?q=GR&gr=9001');

    await waitForList();
    await refresh(user);

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH).length).toBe(2);
    });

    expect(currentLocation()).toBe(`${ROUTE}?q=GR&gr=9001`);
  });
});

describe('DisposalIssueScreen — 조회 실패', () => {
  it('다시 시도를 누르면 그 경로의 요청 수가 는다', async () => {
    const { requests, user } = renderScreen(allRoutes([failingListRoute(500)]));

    await screen.findByText(messages.httpError.loadTitle);

    expect(requestsTo(requests, LIST_PATH)).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    });
  });

  it('창고 이름 조회가 실패해도 목록이 산다', async () => {
    const { requests, user } = renderScreen(allRoutes([failingWarehousesRoute()]));

    await waitForList();

    expect(screen.getByText(t.reasons.referencesFailed)).toBeInTheDocument();
    expect(screen.getAllByText(t.values.referenceFailed).length).toBe(
      goodsReceiptResponseFixtures.length,
    );

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, WAREHOUSES_PATH).length).toBe(2);
    });
  });
});

describe('DisposalIssueScreen — 조건 코드 자리표시', () => {
  it('값 목록이 비어도 조회를 막지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await waitForList();

    expect(screen.getByRole('button', { name: messages.common.search })).not.toBeDisabled();

    await user.type(screen.getByLabelText(t.fields.q), 'GR');
    await search(user);

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    });
  });
});

describe('DisposalIssueScreen — 폐기 대상 창고 좁힘', () => {
  it('좁힘을 요청 조건으로 만들지 않는다', async () => {
    fillDefectWarehouseTypes();

    const { requests } = renderScreen(allRoutes());

    await waitForList();

    expect(
      requestsTo(requests, WAREHOUSES_PATH)[0]?.url.searchParams.has('warehouseTypeCode'),
    ).toBe(false);
    expect(requestsTo(requests, LIST_PATH)[0]?.url.searchParams.has('warehouseId')).toBe(false);
  });

  it('좁힘 밖 창고를 주소로 걸어도 칩이 이름으로 말한다', async () => {
    fillDefectWarehouseTypes();

    const { requests, user } = renderScreen(allRoutes(), '?wh=9702');

    await waitForList();

    expect(screen.getByText(t.filters.chipWarehouse(OTHER_WAREHOUSE_LABEL))).toBeInTheDocument();
    expect(screen.queryByText(t.filters.chipWarehouse(t.values.unknown))).not.toBeInTheDocument();

    expect(requestsTo(requests, LIST_PATH)[0]?.url.searchParams.get('warehouseId')).toBe('9702');

    const listbox = await openOptions(user, t.fields.warehouse);

    expect(
      within(listbox).queryByRole('option', {
        name: `${OTHER_WAREHOUSE_LABEL}${t.values.inactiveSuffix}`,
      }),
    ).not.toBeInTheDocument();
    expect(within(listbox).getByRole('option', { name: WAREHOUSE_LABEL })).toBeInTheDocument();
  });
});

const qtyInput = (ordinal: number): HTMLElement =>
  screen.getByRole('textbox', { name: t.lineTable.disposalQtyLabel(ordinal) });

const lineCheckbox = (ordinal: number): HTMLElement =>
  screen.getByRole('checkbox', { name: t.lineTable.selectLabel(ordinal) });

const waitForLines = async (): Promise<void> => {
  await screen.findByRole('checkbox', { name: t.lineTable.selectLabel(1) });
};

describe('DisposalIssueScreen — 고른 전표의 상세 조회', () => {
  it('고르기 전에는 0회, 고른 뒤에 1회씩 부른다', async () => {
    const { requests, queryClient, user } = renderScreen(allRoutes());

    await waitForList();

    for (const path of SELECTION_PATHS) {
      expect(requestsTo(requests, path)).toHaveLength(0);
    }

    await selectReceipt(user, 'GR-2026-900001');
    await waitForLines();

    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(1);
    for (const path of ITEM_PATHS) {
      expect(requestsTo(requests, path)).toHaveLength(1);
    }
    expect(requestsTo(requests, ITEM_TEXTS_PATH)).toHaveLength(1);
    expect(requestsTo(requests, UOMS_PATH)).toHaveLength(1);
    expect(requestsTo(requests, LOCATIONS_PATH)).toHaveLength(1);
    expectNoUnknownPath(requests);
    expectNoFailedQuery(queryClient);
  });

  it('라인 전용 경로를 부르지 않는다', async () => {
    const { requests } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();

    expect(requestsTo(requests, LINES_PATH)).toHaveLength(0);
    expect(document.body.textContent ?? '').not.toContain(String(LINES_ONLY_QTY));
  });

  it('주소에 실린 전표로 곧바로 상세를 부른다', async () => {
    const { requests } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();

    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(1);
  });

  it('잔액을 품목마다 한 번만 부르고 조건 넷을 싣는다', async () => {
    const { requests } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();

    await waitFor(() => {
      expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(2);
    });

    const itemIds = requestsTo(requests, BALANCES_PATH)
      .map((request) => request.url.searchParams.get('itemId'))
      .sort();

    expect(itemIds).toEqual(['9301', '9302']);

    for (const request of requestsTo(requests, BALANCES_PATH)) {
      expect(request.url.searchParams.get('groupBy')).toBe('LOT');
      expect(request.url.searchParams.get('includeZero')).toBe('true');
      expect(request.url.searchParams.get('warehouseId')).toBe('9701');
    }
  });

  it('잔액과 위치는 조건 줄의 창고가 아니라 고른 전표의 창고로 부른다', async () => {
    const { requests } = renderScreen(allRoutes(), '?wh=9702&gr=9001');

    await waitForLines();

    await waitFor(() => {
      expect(requestsTo(requests, BALANCES_PATH).length).toBeGreaterThan(0);
    });

    for (const request of requestsTo(requests, BALANCES_PATH)) {
      expect(request.url.searchParams.get('warehouseId')).toBe('9701');
    }

    expect(requestsTo(requests, LOCATIONS_PATH)[0]?.url.searchParams.get('warehouseId')).toBe(
      '9701',
    );
    expect(requestsTo(requests, LIST_PATH)[0]?.url.searchParams.get('warehouseId')).toBe('9702');
  });

  it('다시 조회가 목록·상세·잔액을 함께 부른다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([changingListRoute(), changingDetailRoute()]),
      '?gr=9001',
    );

    await waitForLines();

    await waitFor(() => {
      expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(2);
    });

    await refresh(user);

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
      expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(2);
      expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(4);
    });

    for (const path of ITEM_PATHS) {
      expect(requestsTo(requests, path)).toHaveLength(1);
    }
    expect(requestsTo(requests, ITEM_TEXTS_PATH)).toHaveLength(1);
    expect(requestsTo(requests, WAREHOUSES_PATH)).toHaveLength(1);
  });
});

describe('DisposalIssueScreen — 라인 표와 폐기 수량', () => {
  it('잔액 「다시 시도」가 잔액만 다시 부른다', async () => {
    let failing = true;

    const { requests, user } = renderScreen(
      allRoutes([
        {
          match: (request) => isGet(request, BALANCES_PATH),
          respond: (request) => {
            if (failing) return jsonResponse({ message: '' }, { status: 500 });

            const itemId = Number(new URL(request.url).searchParams.get('itemId'));

            return jsonResponse(listBody(balanceResponseFixturesByItem[itemId] ?? []));
          },
        },
      ]),
      '?gr=9001',
    );

    await waitForLines();
    await screen.findByText(t.reasons.balancesFailed);

    failing = false;
    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(screen.queryByText(t.reasons.balancesFailed)).not.toBeInTheDocument();
    });

    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(1);
    expect(requestsTo(requests, LIST_PATH)).toHaveLength(1);
  });
});

describe('DisposalIssueScreen — 줄 초안의 수명', () => {
  it('다시 조회로 상세가 새로 도착해도 고른 줄과 친 수량이 남는다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([changingListRoute(), changingDetailRoute()]),
      '?gr=9001',
    );

    await waitForLines();
    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '5');

    await refresh(user);

    await waitFor(() => {
      expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(2);
    });

    expect(lineCheckbox(1)).toBeChecked();
    expect(qtyInput(1)).toHaveValue('5');
  });
});

describe('DisposalIssueScreen — 이 회차에도 쓰기가 없다', () => {
  it('줄을 고르고 수량을 쳐도 어떤 쓰기 요청도 보내지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes([changingDetailRoute()]), '?gr=9001');

    await waitForLines();
    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '5');
    await user.click(lineCheckbox(3));
    await user.type(qtyInput(3), '2');
    await refresh(user);

    await waitFor(() => {
      expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(2);
    });

    expect(requests.map((request) => request.method)).toEqual(requests.map(() => 'GET'));
    expectNoUnknownPath(requests);
  });
});

const HISTORY_SEARCH = '?tab=history';

const historyListPane = (): HTMLElement =>
  screen.getByRole('region', { name: t.panes.historyList });

const historyDetailPane = (): HTMLElement =>
  screen.getByRole('region', { name: t.panes.historyDetail });

const historyTable = (): HTMLElement => {
  const table = within(historyListPane()).getAllByRole('table')[0];

  if (table === undefined) throw new Error('처리 이력 목록 표가 없다');

  return table;
};

const waitForIssueList = async (): Promise<void> => {
  await waitFor(() => {
    expect(within(historyTable()).getByText('GI-2026-950001')).toBeInTheDocument();
  });
};

const selectIssue = async (
  user: ReturnType<typeof userEvent.setup>,
  goodsIssueNo: string,
): Promise<void> => {
  await user.click(screen.getByRole('button', { name: t.actions.selectIssueRow(goodsIssueNo) }));
};

const openTab = async (user: ReturnType<typeof userEvent.setup>, label: string): Promise<void> => {
  await user.click(
    within(screen.getByRole('group', { name: t.tabs.label })).getByRole('button', { name: label }),
  );
};

const waitForIssueLines = async (): Promise<void> => {
  await within(historyDetailPane()).findByText('SAMPLE-LOT-0001');
};

describe('DisposalIssueScreen — 탭 둘', () => {
  it('발의 탭에 있는 동안 출고 목록을 부르지 않는다', async () => {
    const { requests } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();

    expect(
      requestsTo(requests, ISSUES_PATH).filter(
        (request) => !request.url.searchParams.has('sourceDocumentTypeCode'),
      ),
    ).toHaveLength(0);
    expect(requestsTo(requests, ISSUE_DETAIL_PATH)).toHaveLength(0);
    expect(requestsTo(requests, APPROVAL_DETAIL_PATH)).toHaveLength(0);
    expectNoUnknownPath(requests);
  });

  it('이력 탭에 있는 동안 입고 목록·상세·잔액을 부르지 않는다', async () => {
    const { requests } = renderScreen(allRoutes(), `${HISTORY_SEARCH}&gr=9001&gi=9501`);

    await waitForIssueLines();

    expect(requestsTo(requests, LIST_PATH)).toHaveLength(0);
    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(0);
    expect(requestsTo(requests, BALANCES_PATH)).toHaveLength(0);
    expectNoUnknownPath(requests);
  });

  it('이력 탭의 다시 조회가 입고 목록을 부르지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes(), HISTORY_SEARCH);

    await waitForIssueList();
    await refresh(user);

    await waitFor(() => {
      expect(requestsTo(requests, ISSUES_PATH).length).toBeGreaterThan(1);
    });

    expect(requestsTo(requests, LIST_PATH)).toHaveLength(0);
  });
});

describe('DisposalIssueScreen — 이력 조건', () => {
  it('이력 조건이 주소에 실리고 요청에 계약 이름으로 나간다', async () => {
    const { requests, user } = renderScreen(allRoutes(), HISTORY_SEARCH);

    await waitForIssueList();
    await user.type(screen.getByLabelText(t.historyFields.q), 'GI-2026');
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?tab=history&iq=GI-2026`);
    });

    await waitFor(() => {
      expect(requestsTo(requests, ISSUES_PATH)).toHaveLength(2);
    });

    expect(requestsTo(requests, ISSUES_PATH)[1]?.url.searchParams.get('q')).toBe('GI-2026');
  });

  it('첫 진입에는 조건이 하나도 실리지 않는다', async () => {
    const { requests } = renderScreen(allRoutes(), HISTORY_SEARCH);

    await waitForIssueList();

    const issueRequests = requestsTo(requests, ISSUES_PATH);

    expect(issueRequests).toHaveLength(1);
    expect([...(issueRequests[0]?.url.searchParams.keys() ?? [])]).toEqual(['size']);
  });
});

describe('DisposalIssueScreen — 고른 품의의 상세 조회', () => {
  it('고르기 전에는 부르지 않고 고르면 한 번 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes(), HISTORY_SEARCH);

    await waitForIssueList();

    expect(requestsTo(requests, ISSUE_DETAIL_PATH)).toHaveLength(0);
    expect(requestsTo(requests, APPROVAL_DETAIL_PATH)).toHaveLength(0);

    await selectIssue(user, 'GI-2026-950001');
    await waitForIssueLines();

    expect(requestsTo(requests, ISSUE_DETAIL_PATH)).toHaveLength(1);
    expectNoUnknownPath(requests);
  });

  it('상세 실패의 다시 시도가 같은 품의를 다시 조회한다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([failingIssueDetailRoute(500)]),
      `${HISTORY_SEARCH}&gi=9501`,
    );

    const pane = historyDetailPane();

    await within(pane).findByText(messages.httpError.loadTitle);
    expect(requestsTo(requests, ISSUE_DETAIL_PATH)).toHaveLength(1);

    await user.click(within(pane).getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, ISSUE_DETAIL_PATH)).toHaveLength(2);
    });
  });

  it('다시 조회가 이력 목록·상세·승인 요청을 함께 부른다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([changingApprovalRoute()]),
      `${HISTORY_SEARCH}&gi=9501`,
    );

    await waitForIssueLines();

    expect(requestsTo(requests, ISSUES_PATH)).toHaveLength(1);
    expect(requestsTo(requests, ISSUE_DETAIL_PATH)).toHaveLength(1);
    expect(requestsTo(requests, APPROVAL_DETAIL_PATH)).toHaveLength(1);

    await refresh(user);

    await waitFor(() => {
      expect(requestsTo(requests, ISSUES_PATH)).toHaveLength(2);
    });
    await waitFor(() => {
      expect(requestsTo(requests, ISSUE_DETAIL_PATH)).toHaveLength(2);
    });
    await waitFor(() => {
      expect(requestsTo(requests, APPROVAL_DETAIL_PATH)).toHaveLength(2);
    });
  });

  it('이력 목록 조회 실패는 배너와 다시 시도를 낸다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([failingIssueListRoute(500)]),
      HISTORY_SEARCH,
    );

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.historyNoResultTitle)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, ISSUES_PATH).length).toBeGreaterThan(1);
    });
  });
});

describe('DisposalIssueScreen — 이력 라인 표의 참조 실패', () => {
  it('자재 LOT만 실패해도 사유와 다시 시도가 선다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([failingReferenceRoute(LOTS_PATH)]),
      `${HISTORY_SEARCH}&gi=9501`,
    );

    const pane = historyDetailPane();

    expect(await within(pane).findByText(t.reasons.lineReferencesFailed)).toBeVisible();

    await user.click(within(pane).getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, LOTS_PATH).length).toBeGreaterThan(1);
    });
  });
});

describe('DisposalIssueScreen — 결재 진행', () => {
  it('승인 요청 값이 있으면 한 번 부르고 경로 조각이 응답 값과 같다', async () => {
    const { requests } = renderScreen(allRoutes(), `${HISTORY_SEARCH}&gi=9501`);

    await waitForIssueLines();

    const approvalRequests = requestsTo(requests, APPROVAL_DETAIL_PATH);

    expect(approvalRequests).toHaveLength(1);
    expect(approvalRequests[0]?.url.pathname).toBe(
      `/app/approval-requests/${String(goodsIssueResponseFixtures[0]?.approvalRequestId)}`,
    );
    expectNoUnknownPath(requests);
  });

  it('미상신 품의에는 승인 조회가 나가지 않고 그 사실을 밝힌다', async () => {
    const { requests } = renderScreen(
      allRoutes([
        issueDetailRoute(
          goodsIssueLineResponseFixtures,
          goodsIssueResponseFixtures[1],
          MISSING_ISSUE_DETAIL_PATH,
        ),
      ]),
      `${HISTORY_SEARCH}&gi=9502`,
    );

    expect(await screen.findByText(t.progress.notSubmittedTitle)).toBeVisible();

    expect(
      requests.filter((request) => request.url.pathname.startsWith('/app/approval-requests')),
    ).toHaveLength(0);
    expectNoUnknownPath(requests);
  });

  it('승인 요청 목록 경로로는 부르지 않는다', async () => {
    const { requests } = renderScreen(allRoutes(), `${HISTORY_SEARCH}&gi=9501`);

    await waitForIssueLines();

    expect(requestsTo(requests, APPROVAL_LIST_PATH)).toHaveLength(0);
    expect(requestsTo(requests, APPROVAL_DETAIL_PATH)).toHaveLength(1);
  });
});

describe('DisposalIssueScreen — 결재 진행을 못 읽었을 때', () => {
  it('404·500에는 다시 시도가 있고 누르면 다시 부른다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([failingApprovalRoute(500)]),
      `${HISTORY_SEARCH}&gi=9501`,
    );

    await waitForIssueLines();

    const pane = historyDetailPane();

    expect(await within(pane).findByText(t.progress.loadFailedTitle)).toBeVisible();

    await user.click(within(pane).getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, APPROVAL_DETAIL_PATH).length).toBeGreaterThan(1);
    });
  });
});

describe('DisposalIssueScreen — 이력 탭에도 쓰기가 없다', () => {
  it('탭을 오가고 품의를 골라도 어떤 쓰기 요청도 보내지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();
    await openTab(user, t.tabs.history);
    await waitForIssueList();
    await selectIssue(user, 'GI-2026-950001');
    await waitForIssueLines();
    await refresh(user);

    await waitFor(() => {
      expect(requestsTo(requests, ISSUES_PATH).length).toBeGreaterThan(1);
    });

    expect(requests.map((request) => request.method)).toEqual(requests.map(() => 'GET'));
    expectNoUnknownPath(requests);
  });
});

const fillFormCodeLists = (): void => {
  codeValues.issueType = [SAMPLE_FORM_CODES.issueType];
  codeValues.sourceDocumentType = [SAMPLE_FORM_CODES.sourceDocumentType];
  codeValues.reason = [SAMPLE_FORM_CODES.reason];
};

const chooseOption = async (
  user: ReturnType<typeof userEvent.setup>,
  fieldLabel: string,
  optionLabel: string,
): Promise<void> => {
  await user.click(screen.getByRole('combobox', { name: fieldLabel }));
  await user.click(screen.getByRole('option', { name: optionLabel }));
};

const setIssuedTime = (value: string): void => {
  fireEvent.change(screen.getByLabelText(t.formFields.issuedTime), { target: { value } });
};

const submitButton = (): HTMLElement =>
  screen.getByRole('button', { name: t.actions.submitDisposal });

const resubmitButton = (): HTMLElement => screen.getByRole('button', { name: t.actions.resubmit });

const selfDisposalCheckbox = (): HTMLElement => screen.getByLabelText(t.formFields.selfDisposal);

const fillDisposalForm = async (
  user: ReturnType<typeof userEvent.setup>,
  reason = '불량 판정분 폐기',
  withDestination = true,
): Promise<void> => {
  await chooseOption(user, t.formFields.issueType, SAMPLE_FORM_CODES.issueType);
  await chooseOption(user, t.formFields.sourceDocumentType, SAMPLE_FORM_CODES.sourceDocumentType);
  await chooseOption(user, t.formFields.reason, SAMPLE_FORM_CODES.reason);
  await pickDate(user, screen.getByLabelText(t.formFields.issuedDate), '2026-08-11');
  setIssuedTime('09:30');

  if (withDestination) await user.click(selfDisposalCheckbox());

  if (reason !== '') await user.type(screen.getByLabelText(t.formFields.submitReason), reason);
};

const setupReadyToSubmit = async (
  routes: StubRoute[] = allRoutes(chainRoutes()),
  reason?: string,
  hold: string[] = [],
  search = '?gr=9001',
  navigateTo = '',
  strict = false,
): Promise<ReturnType<typeof renderScreen>> => {
  fillFormCodeLists();

  const rendered = renderScreen(routes, search, navigateTo, hold, strict);

  await waitForLines();
  await rendered.user.click(lineCheckbox(1));
  await rendered.user.type(qtyInput(1), '10');
  await fillDisposalForm(rendered.user, reason);

  return rendered;
};

const openSubmitConfirm = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(submitButton());
};

const confirmSubmit = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(
    screen.queryByRole('button', { name: t.actions.requestApproval }) ??
      screen.getByRole('button', { name: t.actions.confirmSubmit }),
  );
};

const writesTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.method === 'POST' && request.url.pathname === pathname);

const notSubmittedDetailRoute = (etag = '"token-9502"'): StubRoute => ({
  match: (request) => isGet(request, MISSING_ISSUE_DETAIL_PATH),
  respond: () =>
    jsonResponse(issueDetailBody(postableIssueLines, goodsIssueResponseFixtures[1]), {
      headers: { ETag: etag },
    }),
});

describe('DisposalIssueScreen — 확인 창을 지나야 나간다', () => {
  it('버튼을 눌러도 확인 전에는 어떤 쓰기도 나가지 않는다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(requests.filter((request) => request.method !== 'GET')).toEqual([]);
  });

  it('창이 열린 사이에 사유가 비면 전표도 만들지 않는다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);
    fireEvent.change(screen.getByLabelText(t.formFields.submitReason), { target: { value: '  ' } });
    await confirmSubmit(user);

    expect(writesTo(requests, ISSUES_PATH)).toHaveLength(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(t.errors.reasonRequired)).toBeInTheDocument();
  });

  it('창이 열린 사이에 줄이 풀리면 보내지 않는다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);
    await user.click(lineCheckbox(1));
    await confirmSubmit(user);

    expect(requests.filter((request) => request.method !== 'GET')).toEqual([]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('DisposalIssueScreen — 연쇄가 실제로 보내는 것', () => {
  it('전표 생성·상세 조회·상신을 차례로 보낸다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(writesTo(requests, CREATED_APPROVAL_PATH)).toHaveLength(1);
    });

    expect(writesTo(requests, ISSUES_PATH)).toHaveLength(1);
    expect(requestsTo(requests, CREATED_DETAIL_PATH).length).toBeGreaterThan(0);
    expectNoUnknownPath(requests);
  });

  it('전표 생성 본문에 postImmediately가 거짓으로 실린다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(writesTo(requests, ISSUES_PATH)).toHaveLength(1);
    });

    const body = writesTo(requests, ISSUES_PATH)[0]?.body as Record<string, unknown>;

    expect(body.postImmediately).toBe(false);
  });

  it('본문의 줄·원천·일시가 화면의 값에서 온다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(writesTo(requests, ISSUES_PATH)).toHaveLength(1);
    });

    const body = writesTo(requests, ISSUES_PATH)[0]?.body as Record<string, unknown>;

    expect(body.sourceDocumentId).toBe(9001);
    expect(body.sourceWarehouseId).toBe(9701);
    expect(body.issuedAt).toMatch(/^2026-08-11T09:30:00/);
    expect(body.businessDate).toBe('2026-08-11');
    expect(body.reasonCode).toBe(SAMPLE_FORM_CODES.reason);
    expect(body.lines).toEqual([
      { itemId: 9301, lotId: 9601, issueQty: 10, uomId: 9801, sourceLocationId: 9901 },
    ]);
  });

  it('자체 폐기로 올리면 나가는 본문에 도착지 두 키가 없다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(writesTo(requests, ISSUES_PATH)).toHaveLength(1);
    });

    const body = writesTo(requests, ISSUES_PATH)[0]?.body as Record<string, unknown>;

    expect(body.issueTypeCode).toBe(SAMPLE_FORM_CODES.issueType);
    expect(Object.keys(body)).not.toContain('destinationTypeCode');
    expect(Object.keys(body)).not.toContain('destinationId');
  });

  it('확인 창이 보인 도착지와 나가는 본문이 같은 사실을 말한다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);

    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByText(t.formFields.disposalPartner)).toBeInTheDocument();
    expect(within(dialog).getByText(t.values.selfDisposal)).toBeInTheDocument();

    await confirmSubmit(user);

    await waitFor(() => {
      expect(writesTo(requests, ISSUES_PATH)).toHaveLength(1);
    });

    const body = writesTo(requests, ISSUES_PATH)[0]?.body as Record<string, unknown>;

    expect(body.issueTypeCode).toBe(SAMPLE_FORM_CODES.issueType);
    expect(Object.keys(body)).not.toContain('destinationTypeCode');
    expect(Object.keys(body)).not.toContain('destinationId');
  });

  it('상신 본문이 다듬은 사유 하나다', async () => {
    const { requests, user } = await setupReadyToSubmit(
      allRoutes(chainRoutes()),
      '  불량 판정분 폐기  ',
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(writesTo(requests, CREATED_APPROVAL_PATH)).toHaveLength(1);
    });

    expect(writesTo(requests, CREATED_APPROVAL_PATH)[0]?.body).toEqual({
      reason: '불량 판정분 폐기',
    });
  });

  it('상신의 If-Match가 상세 200의 토큰이고 등록에는 실리지 않는다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(writesTo(requests, CREATED_APPROVAL_PATH)).toHaveLength(1);
    });

    const create = writesTo(requests, ISSUES_PATH)[0];
    const submit = writesTo(requests, CREATED_APPROVAL_PATH)[0];

    expect(create?.headers.has('If-Match')).toBe(false);
    expect(submit?.headers.get('If-Match')).toBe(CREATED_DETAIL_ETAG);
    expect(submit?.headers.get('If-Match')).not.toBe(COLLECTION_ETAG);
  });

  it('두 쓰기에 uuid 멱등 키가 실린다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(writesTo(requests, CREATED_APPROVAL_PATH)).toHaveLength(1);
    });

    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    for (const path of [ISSUES_PATH, CREATED_APPROVAL_PATH]) {
      expect(writesTo(requests, path)[0]?.headers.get('Idempotency-Key') ?? '').toMatch(uuid);
    }
  });
});

describe('DisposalIssueScreen — 부분 실패', () => {
  it('창이 열린 사이 줄이 풀리면 보내지 않고 앞 성공의 결과 구획도 남지 않는다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(t.result.submittedTitle('GI-2026-950004'));

    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '10');
    await fillDisposalForm(user);

    await openSubmitConfirm(user);
    await screen.findByRole('dialog');

    fireEvent.click(lineCheckbox(1));
    await confirmSubmit(user);

    await waitFor(() => {
      expect(screen.queryByRole('region', { name: t.result.label })).not.toBeInTheDocument();
    });
    expect(writesTo(requests, ISSUES_PATH)).toHaveLength(1);
  });
});

describe('DisposalIssueScreen — 전송 중 잠금', () => {
  it('보내는 동안 연타해도 전표 생성이 1회다', async () => {
    const { requests, user, release } = await setupReadyToSubmit(
      allRoutes(chainRoutes()),
      undefined,
      [ISSUES_PATH],
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(writesTo(requests, ISSUES_PATH)).toHaveLength(1);
    });

    await user.click(submitButton());

    expect(writesTo(requests, ISSUES_PATH)).toHaveLength(1);

    release();
  });
});

describe('DisposalIssueScreen — 이력 탭의 재상신', () => {
  it('사유를 적고 확인하면 그 전표의 상신 경로로 나간다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([approvalSubmitRoute(RESUBMIT_APPROVAL_PATH), notSubmittedDetailRoute()]),
      `${HISTORY_SEARCH}&gi=9502`,
    );

    await screen.findByRole('region', { name: t.resubmit.label });
    await user.type(screen.getByLabelText(t.formFields.submitReason), '이어서 상신');
    await user.click(resubmitButton());
    await confirmSubmit(user);

    await waitFor(() => {
      expect(writesTo(requests, RESUBMIT_APPROVAL_PATH)).toHaveLength(1);
    });

    const sent = writesTo(requests, RESUBMIT_APPROVAL_PATH)[0];

    expect(sent?.body).toEqual({ reason: '이어서 상신' });
    expect(sent?.headers.get('If-Match')).toBe('"token-9502"');
  });

  it('확인 전에는 재상신 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([approvalSubmitRoute(RESUBMIT_APPROVAL_PATH), notSubmittedDetailRoute()]),
      `${HISTORY_SEARCH}&gi=9502`,
    );

    await screen.findByRole('region', { name: t.resubmit.label });
    await user.type(screen.getByLabelText(t.formFields.submitReason), '이어서 상신');
    await user.click(resubmitButton());

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(requests.filter((request) => request.method !== 'GET')).toEqual([]);
  });
});

describe('DisposalIssueScreen — 확정 전 공급사 반품', () => {
  it('승인 요청과 출고 처리를 두지 않고 공급사 반품 화면을 안내한다', async () => {
    renderScreen(
      allRoutes([
        issueDetailRoute(postableIssueLines, {
          ...goodsIssueResponseFixtures[0],
          issueTypeCode: 'SUPPLIER_RETURN',
          statusCode: 'REGISTERED',
          approvalRequestId: null,
        }),
      ]),
      `${HISTORY_SEARCH}&gi=9501`,
    );

    expect(await screen.findByText(t.notes.openReturn)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: t.resubmit.label })).toBeNull();
    expect(screen.queryByRole('region', { name: t.post.label })).toBeNull();
  });
});

describe('DisposalIssueScreen — 409 뒤의 길', () => {
  it('상신 409 뒤 다시 읽고 이어서 상신하면 토큰이 새것이다', async () => {
    let submitCalls = 0;

    const { requests, user } = await setupReadyToSubmit(
      allRoutes([
        createRoute(),
        rotatingCreatedDetailRoute(),
        {
          match: (request) => isPost(request, CREATED_APPROVAL_PATH),
          respond: () => {
            submitCalls += 1;

            return submitCalls === 1
              ? jsonResponse({ conflictCause: 'user', message: '' }, { status: 409 })
              : jsonResponse({ approvalRequestId: 9523 }, { status: 202 });
          },
        },
      ]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(t.result.partialTitle('GI-2026-950004'));
    expect(screen.getByText(messages.conflict.user)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.conflict.reloadAction }));

    await user.click(screen.getByRole('button', { name: t.actions.openIssue }));
    await screen.findByRole('region', { name: t.resubmit.label });

    await user.type(screen.getByLabelText(t.formFields.submitReason), '이어서 상신');
    await user.click(resubmitButton());
    await confirmSubmit(user);

    await waitFor(() => {
      expect(writesTo(requests, CREATED_APPROVAL_PATH)).toHaveLength(2);
    });

    const [first, second] = writesTo(requests, CREATED_APPROVAL_PATH);

    expect(first?.headers.get('If-Match')).toBe('"token-1"');
    expect(second?.headers.get('If-Match')).not.toBe(first?.headers.get('If-Match'));
  });
});

describe('DisposalIssueScreen — 재상신도 보내는 자리가 다시 본다', () => {
  it('창이 열린 사이에 사유가 비면 보내지 않는다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([approvalSubmitRoute(RESUBMIT_APPROVAL_PATH), notSubmittedDetailRoute()]),
      `${HISTORY_SEARCH}&gi=9502`,
    );

    await screen.findByRole('region', { name: t.resubmit.label });
    await user.type(screen.getByLabelText(t.formFields.submitReason), '이어서 상신');
    await user.click(resubmitButton());

    fireEvent.change(screen.getByLabelText(t.formFields.submitReason), {
      target: { value: '   ' },
    });
    await confirmSubmit(user);

    expect(writesTo(requests, RESUBMIT_APPROVAL_PATH)).toHaveLength(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(t.errors.reasonRequired)).toBeInTheDocument();
  });
});

describe('DisposalIssueScreen — 상신 성공 뒤 무효화', () => {
  it('재상신에 성공하면 이력 목록과 그 전표의 상세를 다시 부른다', async () => {
    let submitted = false;

    const { requests, user } = renderScreen(
      allRoutes([
        {
          match: (request) => isPost(request, RESUBMIT_APPROVAL_PATH),
          respond: () => {
            submitted = true;

            return jsonResponse({ approvalRequestId: 9523 }, { status: 202 });
          },
        },
        {
          match: (request) => isGet(request, MISSING_ISSUE_DETAIL_PATH),
          respond: () =>
            jsonResponse(
              issueDetailBody(goodsIssueLineResponseFixtures, {
                ...goodsIssueResponseFixtures[1],
                ...(submitted ? { approvalRequestId: 9523 } : {}),
              }),
              { headers: { ETag: '"token-9502"' } },
            ),
        },
      ]),
      `${HISTORY_SEARCH}&gi=9502`,
    );

    await screen.findByRole('region', { name: t.resubmit.label });

    const beforeList = requestsTo(requests, ISSUES_PATH).length;
    const beforeDetail = requestsTo(requests, MISSING_ISSUE_DETAIL_PATH).length;

    await user.type(screen.getByLabelText(t.formFields.submitReason), '이어서 상신');
    await user.click(resubmitButton());
    await confirmSubmit(user);

    await waitFor(() => {
      expect(requestsTo(requests, ISSUES_PATH).length).toBeGreaterThan(beforeList);
    });
    await waitFor(() => {
      expect(requestsTo(requests, MISSING_ISSUE_DETAIL_PATH).length).toBeGreaterThan(beforeDetail);
    });

    await waitFor(() => {
      expect(screen.queryByText(t.progress.notSubmittedTitle)).not.toBeInTheDocument();
    });
  });
});

describe('DisposalIssueScreen — 나가는 중인 연쇄는 끊지 않는다', () => {
  it('보내는 동안 주소로 대상을 바꿔도 상신까지 이어진다', async () => {
    const { requests, user, release } = await setupReadyToSubmit(
      allRoutes([
        ...chainRoutes(),
        {
          match: (request) => isGet(request, MISSING_DETAIL_PATH),
          respond: () =>
            jsonResponse({
              goodsReceipt: goodsReceiptResponseFixtures[1],
              lines: receiptLineResponseFixtures,
            }),
        },
      ]),
      undefined,
      [ISSUES_PATH],
      '?gr=9001',
      '?gr=9002',
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(writesTo(requests, ISSUES_PATH)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    release();

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    await waitFor(() => {
      expect(writesTo(requests, CREATED_APPROVAL_PATH)).toHaveLength(1);
    });

    expect(screen.queryByRole('region', { name: t.result.label })).not.toBeInTheDocument();
  });
});

describe('DisposalIssueScreen — 재상신의 실패 갈래', () => {
  const setupResubmit = async (extra: StubRoute[]): Promise<ReturnType<typeof renderScreen>> => {
    const rendered = renderScreen(
      allRoutes([...extra, notSubmittedDetailRoute()]),
      `${HISTORY_SEARCH}&gi=9502`,
    );

    await screen.findByRole('region', { name: t.resubmit.label });
    await rendered.user.type(screen.getByLabelText(t.formFields.submitReason), '이어서 상신');
    await rendered.user.click(resubmitButton());
    await confirmSubmit(rendered.user);

    return rendered;
  };

  it('409에는 최신 불러오기가 붙고 누르면 상세를 다시 부른다', async () => {
    const { requests, user } = await setupResubmit([
      failingApprovalSubmitRoute(
        409,
        { conflictCause: 'user', message: '' },
        RESUBMIT_APPROVAL_PATH,
      ),
    ]);

    await screen.findByText(messages.conflict.user);

    const before = requestsTo(requests, MISSING_ISSUE_DETAIL_PATH).length;

    await user.click(screen.getByRole('button', { name: messages.conflict.reloadAction }));

    await waitFor(() => {
      expect(requestsTo(requests, MISSING_ISSUE_DETAIL_PATH).length).toBeGreaterThan(before);
    });
  });
});

describe('DisposalIssueScreen — 「최신 불러오기」가 실제로 다시 읽는다', () => {
  it('버튼을 누르면 그 자리에서 출고 상세를 다시 부른다', async () => {
    const { requests, user } = await setupReadyToSubmit(
      allRoutes([
        createRoute(),
        rotatingCreatedDetailRoute(),
        failingApprovalSubmitRoute(409, { conflictCause: 'user', message: '' }),
      ]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(messages.conflict.user);

    const before = requestsTo(requests, CREATED_DETAIL_PATH).length;

    expect(before).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: messages.conflict.reloadAction }));

    await waitFor(() => {
      expect(requestsTo(requests, CREATED_DETAIL_PATH).length).toBe(before + 1);
    });

    expect(currentLocation()).not.toContain('tab=history');
  });
});

describe('DisposalIssueScreen — 연쇄 가운데의 틈', () => {
  it('토큰을 얻는 동안에도 탭과 조회가 잠겨 있다', async () => {
    const { requests, user, release } = await setupReadyToSubmit(
      allRoutes(chainRoutes()),
      undefined,
      [CREATED_DETAIL_PATH],
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(requestsTo(requests, CREATED_DETAIL_PATH)).toHaveLength(1);
    });

    expect(writesTo(requests, CREATED_APPROVAL_PATH)).toHaveLength(0);
    expect(
      within(screen.getByRole('group', { name: t.tabs.label })).getByRole('button', {
        name: t.tabs.history,
      }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: messages.common.search })).toBeDisabled();
    expect(screen.getByRole('button', { name: t.actions.refresh })).toBeDisabled();

    release();

    await waitFor(() => {
      expect(writesTo(requests, CREATED_APPROVAL_PATH)).toHaveLength(1);
    });
  });

  it('엄격 모드의 이중 발화에도 상신이 1회다', async () => {
    const { requests, user } = await setupReadyToSubmit(
      allRoutes(chainRoutes()),
      undefined,
      [],
      '?gr=9001',
      '',
      true,
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(t.result.submittedTitle('GI-2026-950004'));

    expect(writesTo(requests, CREATED_APPROVAL_PATH)).toHaveLength(1);
    expect(writesTo(requests, ISSUES_PATH)).toHaveLength(1);
  });
});

describe('DisposalIssueScreen — 「최신 불러오기」가 실패할 때', () => {
  it('창이 열린 사이 줄이 풀리면 배너·최신 불러오기·재조회 실패 안내가 함께 사라진다', async () => {
    let detailCalls = 0;

    const { requests, user } = await setupReadyToSubmit(
      allRoutes([
        createRoute(),
        {
          match: (request) => isGet(request, CREATED_DETAIL_PATH),
          respond: () => {
            detailCalls += 1;

            return detailCalls === 1
              ? jsonResponse(createdDetailBody(), { headers: { ETag: CREATED_DETAIL_ETAG } })
              : jsonResponse({ message: '' }, { status: 500 });
          },
        },
        failingApprovalSubmitRoute(409, { conflictCause: 'user', message: '' }),
      ]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(messages.conflict.user);
    expect(screen.getByRole('region', { name: t.result.label })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.conflict.reloadAction }));
    await screen.findByText(t.notes.reloadFailed);

    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '10');
    await fillDisposalForm(user);

    await openSubmitConfirm(user);
    await screen.findByRole('dialog');

    fireEvent.click(lineCheckbox(1));
    await confirmSubmit(user);

    await waitFor(() => {
      expect(screen.queryByRole('region', { name: t.result.label })).not.toBeInTheDocument();
    });
    expect(screen.queryByText(messages.conflict.user)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: messages.conflict.reloadAction }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(t.notes.reloadFailed)).not.toBeInTheDocument();
    expect(writesTo(requests, ISSUES_PATH)).toHaveLength(1);
  });

  it('등록이 실패한 뒤 창이 열린 사이 줄이 풀리면 그 배너도 사라진다', async () => {
    const { requests, user } = await setupReadyToSubmit(allRoutes([failingCreateRoute(403)]));

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(messages.httpError.forbidden);

    await openSubmitConfirm(user);
    await screen.findByRole('dialog');

    fireEvent.click(lineCheckbox(1));
    await confirmSubmit(user);

    await waitFor(() => {
      expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();
    });
    expect(writesTo(requests, ISSUES_PATH)).toHaveLength(1);
  });
});

describe('DisposalIssueScreen — 떠난 뒤 돌아왔을 때', () => {
  it('전송 중 떠났다가 다시 고르면 결과 구획이 서지 않는다', async () => {
    const { requests, user, release } = await setupReadyToSubmit(
      allRoutes([
        ...chainRoutes(),
        {
          match: (request) => isGet(request, MISSING_DETAIL_PATH),
          respond: () =>
            jsonResponse({
              goodsReceipt: goodsReceiptResponseFixtures[1],
              lines: receiptLineResponseFixtures,
            }),
        },
      ]),
      undefined,
      [ISSUES_PATH],
      '?gr=9001',
      '?gr=9002',
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(writesTo(requests, ISSUES_PATH)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    release();

    await waitFor(() => {
      expect(writesTo(requests, CREATED_APPROVAL_PATH)).toHaveLength(1);
    });

    const previousReceipt = screen.getByRole('button', {
      name: t.actions.selectRow('GR-2026-900001'),
    });

    await waitFor(() => {
      expect(previousReceipt).toBeEnabled();
      expect(currentLocation()).toContain('gi=9504');
    });

    await user.click(previousReceipt);
    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9001');
    });
    await waitForLines();

    expect(screen.queryByRole('region', { name: t.result.label })).not.toBeInTheDocument();
    expect(currentLocation()).toContain('gi=9504');
  });
});

const ISSUE_DETAIL_ETAG = '"token-9501"';

const postableIssueLines = goodsIssueLineResponseFixtures.map((line) => ({
  ...line,
  inventoryTransactionLineId: null,
}));

const postableDetailRoute = (etag = ISSUE_DETAIL_ETAG): StubRoute => ({
  match: (request) => isGet(request, ISSUE_DETAIL_PATH),
  respond: () => jsonResponse(issueDetailBody(postableIssueLines), { headers: { ETag: etag } }),
});

const postedDetailRoute = (issue: Record<string, string>): StubRoute => ({
  match: (request) => isGet(request, ISSUE_DETAIL_PATH),
  respond: () =>
    jsonResponse(
      issueDetailBody(goodsIssueLineResponseFixtures, {
        ...goodsIssueResponseFixtures[0],
        ...issue,
      }),
      { headers: { ETag: ISSUE_DETAIL_ETAG } },
    ),
});

const postRoute = (issue: unknown = goodsIssueResponseFixtures[0]): StubRoute => ({
  match: (request) => isPost(request, POST_PATH),
  respond: () => jsonResponse(issue),
});

const failingPostRoute = (status: number, body: unknown = { message: '' }): StubRoute => ({
  match: (request) => isPost(request, POST_PATH),
  respond: () => jsonResponse(body, { status }),
});

const postButton = (): HTMLElement => screen.getByRole('button', { name: t.actions.postIssue });

const confirmPost = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByRole('button', { name: t.actions.confirmPost }));
};

const setupReadyToPost = async (
  routes: StubRoute[] = allRoutes([postableDetailRoute(), postRoute()]),
  search = `${HISTORY_SEARCH}&gi=9501`,
  navigateTo = '',
  hold: string[] = [],
): Promise<ReturnType<typeof renderScreen>> => {
  const rendered = renderScreen(routes, search, navigateTo, hold);

  await screen.findByRole('region', { name: t.post.label });

  return rendered;
};

describe('DisposalIssueScreen — 기타출고 처리가 열리는 조건', () => {
  it('잠긴 버튼을 눌러도 창이 열리지 않고 요청이 0회다', async () => {
    const { requests, user } = await setupReadyToPost(
      allRoutes([notSubmittedDetailRoute()]),
      `${HISTORY_SEARCH}&gi=9502`,
    );

    await user.click(postButton());

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writesTo(requests, MISSING_POST_PATH)).toHaveLength(0);
  });
});

describe('DisposalIssueScreen — 처리도 확인 창을 지나야 나간다', () => {
  it('버튼을 눌러도 창만 열리고 요청이 0회다', async () => {
    const { requests, user } = await setupReadyToPost();

    await user.click(postButton());

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(writesTo(requests, POST_PATH)).toHaveLength(0);
  });

  it('이미 처리한 기타출고 전표를 열면 버튼 대신 완료 문구가 보인다', async () => {
    await setupReadyToPost(allRoutes([postedDetailRoute({ issueTypeCode: 'OTHER' })]));

    expect(screen.getByText(t.post.done)).toBeVisible();
    expect(screen.queryByRole('button', { name: t.actions.postIssue })).not.toBeInTheDocument();
  });

  it.each([
    ['다른 출고 유형', { issueTypeCode: 'PRODUCTION' }, t.actionReasons.alreadyPosted],
    [
      '취소된 전표',
      { issueTypeCode: 'OTHER', statusCode: 'CANCELLED' },
      t.actionReasons.postCancelled,
    ],
  ])('%s는 처리됐어도 기타출고 완료라 하지 않고 버튼만 잠근다', async (_name, issue, reason) => {
    await setupReadyToPost(allRoutes([postedDetailRoute(issue)]));

    expect(screen.queryByText(t.post.done)).not.toBeInTheDocument();
    expect(postButton()).toBeDisabled();
    expect(postButton()).toHaveAccessibleDescription(reason);
  });
});

describe('DisposalIssueScreen — 전기가 실제로 보내는 것', () => {
  it('본문이 영업일과 발생 시각 둘이고 영업일이 출고 일시의 날짜다', async () => {
    const { requests, user } = await setupReadyToPost();

    await user.click(postButton());
    await confirmPost(user);

    await waitFor(() => {
      expect(writesTo(requests, POST_PATH)).toHaveLength(1);
    });

    const sent = writesTo(requests, POST_PATH)[0];
    const body = sent?.body as { businessDate: string; occurredAt: string };

    expect(Object.keys(body).sort()).toEqual(['businessDate', 'occurredAt']);
    expect(body.businessDate).toBe('2026-08-08');
    expect(body.occurredAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
  });

  it('잠금 토큰이 그 전표의 상세 경로에서 오고 멱등 키가 uuid다', async () => {
    const { requests, user } = await setupReadyToPost();

    await user.click(postButton());
    await confirmPost(user);

    await waitFor(() => {
      expect(writesTo(requests, POST_PATH)).toHaveLength(1);
    });

    const sent = writesTo(requests, POST_PATH)[0];

    expect(sent?.headers.get('If-Match')).toBe(ISSUE_DETAIL_ETAG);
    expect(sent?.headers.get('Idempotency-Key')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it('예상 밖 경로로 요청이 나가지 않는다', async () => {
    const { requests, user, queryClient } = await setupReadyToPost();

    await user.click(postButton());
    await confirmPost(user);

    await waitFor(() => {
      expect(writesTo(requests, POST_PATH)).toHaveLength(1);
    });

    expectNoUnknownPath(requests);
    expectNoFailedQuery(queryClient);
  });
});

describe('DisposalIssueScreen — 처리 성공 뒤', () => {
  it('성공 뒤 이력 목록·상세·승인 요청을 다시 부른다', async () => {
    const { requests, user } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), postRoute(), changingApprovalRoute()]),
    );

    const beforeList = requestsTo(requests, ISSUES_PATH).length;
    const beforeDetail = requestsTo(requests, ISSUE_DETAIL_PATH).length;
    const beforeApproval = requestsTo(requests, APPROVAL_DETAIL_PATH).length;

    await user.click(postButton());
    await confirmPost(user);

    await waitFor(() => {
      expect(requestsTo(requests, ISSUES_PATH).length).toBeGreaterThan(beforeList);
    });
    await waitFor(() => {
      expect(requestsTo(requests, ISSUE_DETAIL_PATH).length).toBeGreaterThan(beforeDetail);
    });
    await waitFor(() => {
      expect(requestsTo(requests, APPROVAL_DETAIL_PATH).length).toBeGreaterThan(beforeApproval);
    });
  });
});

describe('DisposalIssueScreen — 처리 전송 중 잠금', () => {
  it('보내는 동안 연타해도 전기가 1회다', async () => {
    const { requests, user, release } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), postRoute()]),
      `${HISTORY_SEARCH}&gi=9501`,
      '',
      [POST_PATH],
    );

    await user.click(postButton());
    await confirmPost(user);

    await waitFor(() => {
      expect(writesTo(requests, POST_PATH)).toHaveLength(1);
    });

    await user.click(postButton());

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writesTo(requests, POST_PATH)).toHaveLength(1);

    release();
  });
});

describe('DisposalIssueScreen — 처리 창과 결과의 수명', () => {
  it('창이 열린 채 주소로 품의가 바뀌면 창이 닫히고 요청이 0회다', async () => {
    const { requests, user } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), postRoute(), notSubmittedDetailRoute()]),
      `${HISTORY_SEARCH}&gi=9502`,
      `${HISTORY_SEARCH.slice(1)}&gi=9502`,
    );

    await screen.findByText(t.resubmit.lead);
    await selectIssue(user, 'GI-2026-950001');
    await waitFor(() => {
      expect(postButton()).toBeEnabled();
    });

    await user.click(postButton());

    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    expect(screen.getByText(t.resubmit.lead)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(writesTo(requests, POST_PATH)).toHaveLength(0);
  });

  it('전송 중 떠나도 무효화가 그대로 일어난다', async () => {
    const { requests, user, release } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), postRoute(), notSubmittedDetailRoute()]),
      `${HISTORY_SEARCH}&gi=9501`,
      `${HISTORY_SEARCH.slice(1)}&gi=9502`,
      [POST_PATH],
    );

    await user.click(postButton());
    await confirmPost(user);

    await waitFor(() => {
      expect(writesTo(requests, POST_PATH)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    const beforeList = requestsTo(requests, ISSUES_PATH).length;

    release();

    await waitFor(() => {
      expect(requestsTo(requests, ISSUES_PATH).length).toBeGreaterThan(beforeList);
    });
  });
});

describe('DisposalIssueScreen — 처리 실패의 갈래', () => {
  it('409 뒤 최신 불러오기가 상세를 다시 읽는다', async () => {
    const { requests, user } = await setupReadyToPost(
      allRoutes([
        postableDetailRoute(),
        failingPostRoute(409, { conflictCause: 'user', message: '' }),
      ]),
    );

    await user.click(postButton());
    await confirmPost(user);
    await screen.findByText(messages.conflict.user);

    const before = requestsTo(requests, ISSUE_DETAIL_PATH).length;

    await user.click(screen.getByRole('button', { name: messages.conflict.reloadAction }));

    await waitFor(() => {
      expect(requestsTo(requests, ISSUE_DETAIL_PATH).length).toBeGreaterThan(before);
    });
  });
});

describe('DisposalIssueScreen — 처리도 보내는 자리가 다시 본다', () => {
  it('창이 열린 사이에 미상신으로 바뀌면 보내지 않는다', async () => {
    let submitted = true;

    const { requests, user } = await setupReadyToPost(
      allRoutes([
        {
          match: (request) => isGet(request, ISSUE_DETAIL_PATH),
          respond: () =>
            jsonResponse(
              issueDetailBody(postableIssueLines, {
                ...goodsIssueResponseFixtures[0],
                ...(submitted ? {} : { approvalRequestId: undefined }),
              }),
              { headers: { ETag: ISSUE_DETAIL_ETAG } },
            ),
        },
        postRoute(),
      ]),
    );

    await user.click(postButton());

    expect(screen.getByRole('dialog')).toBeInTheDocument();

    submitted = false;
    await refresh(user);
    await waitFor(() => {
      expect(screen.getByText(t.progress.notSubmittedTitle)).toBeInTheDocument();
    });

    await confirmPost(user);

    expect(writesTo(requests, POST_PATH)).toHaveLength(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

const partnerBox = (): HTMLElement => screen.getByLabelText(t.formFields.disposalPartner);

const partnerRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === PARTNERS_PATH);

const setupReadyWithPartner = async (
  routes: StubRoute[] = allRoutes(chainRoutes()),
): Promise<ReturnType<typeof renderScreen>> => {
  fillFormCodeLists();
  fillPartnerRole();

  const rendered = renderScreen(routes, '?gr=9001');

  await waitForLines();
  await rendered.user.click(lineCheckbox(1));
  await rendered.user.type(qtyInput(1), '10');
  await fillDisposalForm(rendered.user, '불량 판정분 폐기', false);

  await waitFor(() => {
    expect(partnerBox()).toBeEnabled();
  });
  await chooseOption(rendered.user, t.formFields.disposalPartner, PARTNER_LABEL);

  return rendered;
};

describe('DisposalIssueScreen — 폐기 거래처 선택지가 열리는 조건', () => {
  it('역할 코드가 비면 선택지 조회가 나가지 않고 칸이 잠긴다', async () => {
    const { requests } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();

    expect(partnerBox()).toBeInTheDocument();
    expect(partnerRequests(requests)).toEqual([]);
    expect(partnerBox()).toBeDisabled();
    expect(partnerBox()).toHaveAccessibleDescription(
      expect.stringContaining(messages.pendingCode.note),
    );
  });

  it('역할 코드를 채우면 그 값이 질의로 실려 나가고 칸이 열린다', async () => {
    fillPartnerRole();

    const { requests, user } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();
    await waitFor(() => {
      expect(partnerBox()).toBeEnabled();
    });

    const calls = partnerRequests(requests);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url.searchParams.get('roleTypeCode')).toBe(SAMPLE_PARTNER_ROLE);
    expect(partnerBox()).not.toHaveAccessibleDescription(
      expect.stringContaining(messages.pendingCode.note),
    );
    expect(partnerBox()).not.toHaveTextContent(messages.pendingCode.placeholder);

    await user.click(partnerBox());

    expect(screen.getByRole('option', { name: PARTNER_LABEL })).toBeInTheDocument();
  });

  it('역할 코드가 비어도 자체 폐기로 요청이 나간다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(writesTo(requests, ISSUES_PATH)).toHaveLength(1);
    });

    const body = writesTo(requests, ISSUES_PATH)[0]?.body as Record<string, unknown>;

    expect(partnerRequests(requests)).toEqual([]);
    expect(Object.keys(body)).not.toContain('destinationTypeCode');
    expect(Object.keys(body)).not.toContain('destinationId');
    expect(body.issueTypeCode).toBe(SAMPLE_FORM_CODES.issueType);
  });

  it('거래처를 고르면 도착지 짝이 함께 실린다', async () => {
    const { requests, user } = await setupReadyWithPartner();

    await openSubmitConfirm(user);

    expect(within(screen.getByRole('dialog')).getByText(PARTNER_LABEL)).toBeInTheDocument();

    await confirmSubmit(user);

    await waitFor(() => {
      expect(writesTo(requests, ISSUES_PATH)).toHaveLength(1);
    });

    const body = writesTo(requests, ISSUES_PATH)[0]?.body as Record<string, unknown>;

    expect(body.destinationTypeCode).toBe('DISPOSAL_SITE');
    expect(body.destinationId).toBe(9561);
  });
});

const postPane = (): HTMLElement => screen.getByRole('region', { name: t.post.label });

describe('DisposalIssueScreen — ③ 구획이 말하는 도착지', () => {
  it('도착지가 있는 전표는 「코드 · 이름」으로 말한다', async () => {
    await setupReadyToPost();

    await waitFor(() => {
      expect(within(postPane()).getByText(PARTNER_LABEL)).toBeInTheDocument();
    });
    expect(within(postPane()).getByText(t.post.destinationLabel)).toBeInTheDocument();
  });

  it('이름 풀이 조회는 역할 코드를 싣지 않는다', async () => {
    fillPartnerRole();

    const { requests } = await setupReadyToPost();

    await waitFor(() => {
      expect(within(postPane()).getByText(PARTNER_LABEL)).toBeInTheDocument();
    });

    const calls = partnerRequests(requests);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url.searchParams.has('roleTypeCode')).toBe(false);
    expect(calls[0]?.url.searchParams.get('includeInactive')).toBe('true');
  });

  it('자체 폐기 전표에서는 이름 풀이를 부르지 않는다', async () => {
    const { requests } = await setupReadyToPost(
      allRoutes([notSubmittedDetailRoute()]),
      `${HISTORY_SEARCH}&gi=9502`,
    );

    expect(within(postPane()).getByText(t.values.selfDisposal)).toBeInTheDocument();
    expect(partnerRequests(requests)).toEqual([]);
  });
});

describe('DisposalIssueScreen — 이미 승인 요청을 보낸 품목', () => {
  const REQUESTED_APPROVAL_PATH = '/app/approval-requests/9599';

  const requestedIssue = {
    ...goodsIssueResponseFixtures[0],
    goodsIssueId: 9501,
    goodsIssueNo: 'GI-2026-950099',
    issueTypeCode: 'OTHER',
    sourceDocumentTypeCode: 'GOODS_RECEIPT',
    sourceDocumentId: 9001,
    statusCode: 'REGISTERED',
    approvalRequestId: 9599,
    remarks: '확인용 비고',
  };

  const requestedRoute = (lotIds: number[], issue: unknown = requestedIssue): StubRoute => ({
    match: (request) => isGet(request, ISSUES_PATH) && isRequestedLotLookup(request),
    respond: (request) =>
      jsonResponse(
        listBody(
          lotIds.includes(Number(new URL(request.url).searchParams.get('lotId'))) ? [issue] : [],
        ),
      ),
  });

  const requestedApprovalRoute = (statusCode: string): StubRoute => ({
    match: (request) => isGet(request, REQUESTED_APPROVAL_PATH),
    respond: () =>
      jsonResponse({
        ...approvalRequestDetailFixture,
        request: { ...approvalRequestDetailFixture.request, approvalRequestId: 9599, statusCode },
      }),
  });

  const ALL_LOTS = [9601, 9602, 9603];

  it.each(['PENDING', 'APPROVED'])(
    '결재 상태가 %s 이면 그 줄만 막고 나머지는 그대로 둔다',
    async (code) => {
      fillFormCodeLists();
      renderScreen(
        allRoutes([
          requestedRoute([9601]),
          issueDetailRoute(undefined, requestedIssue),
          requestedApprovalRoute(code),
        ]),
        '?gr=9001',
      );
      await waitForLines();

      await waitFor(() => {
        expect(lineCheckbox(1)).toBeDisabled();
      });
      expect(qtyInput(1)).toBeDisabled();
      await waitFor(() => {
        expect(qtyInput(1)).toHaveValue('40');
      });
      expect(screen.getByText(t.reasons.lineAlreadyRequested('GI-2026-950099'))).toHaveClass(
        'visually-hidden',
      );
      expect(lineCheckbox(2)).toBeEnabled();
      expect(screen.getByLabelText(t.formFields.submitReason)).toBeEnabled();
      expect(screen.getByText(t.requested.partialTitle)).toBeInTheDocument();
    },
  );

  it('공급사 반품으로 등록된 전표는 폐기 요청으로 보지 않는다', async () => {
    fillFormCodeLists();
    const { requests } = renderScreen(
      allRoutes([
        requestedRoute(ALL_LOTS, { ...requestedIssue, issueTypeCode: 'SUPPLIER_RETURN' }),
      ]),
      '?gr=9001',
    );
    await waitForLines();
    await waitFor(() => {
      expect(requestsTo(requests, ISSUES_PATH)).not.toHaveLength(0);
    });

    await waitFor(() => {
      expect(lineCheckbox(1)).toBeEnabled();
    });
    expect(screen.queryByText(t.requested.allTitle)).not.toBeInTheDocument();
  });

  it('결재가 반려된 요청은 막지 않는다', async () => {
    const { requests } = renderScreen(
      allRoutes([requestedRoute(ALL_LOTS), requestedApprovalRoute('REJECTED')]),
      '?gr=9001',
    );
    await waitForLines();
    await waitFor(() => {
      expect(requestsTo(requests, REQUESTED_APPROVAL_PATH)).toHaveLength(1);
    });

    await waitFor(() => {
      expect(lineCheckbox(1)).toBeEnabled();
    });
    expect(screen.queryByText(t.requested.allTitle)).not.toBeInTheDocument();
  });

  it.each([
    ['출고 처리가 끝난 요청', { statusCode: 'POSTED' }],
    ['다른 입고 전표의 요청', { sourceDocumentId: 9002 }],
  ])('%s은 막지 않는다', async (_name, override) => {
    const { requests } = renderScreen(
      allRoutes([requestedRoute(ALL_LOTS, { ...requestedIssue, ...override })]),
      '?gr=9001',
    );
    await waitForLines();
    await waitFor(() => {
      expect(requestsTo(requests, ISSUES_PATH)).toHaveLength(ALL_LOTS.length);
    });

    expect(lineCheckbox(1)).toBeEnabled();
    expect(screen.queryByText(t.requested.allTitle)).not.toBeInTheDocument();
  });
});
