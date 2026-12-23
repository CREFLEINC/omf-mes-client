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
  contradictoryApprovalDetailFixture,
  createdIssueLineResponseFixtures,
  createdIssueResponseFixture,
  goodsIssueLineResponseFixtures,
  goodsIssueResponseFixtures,
  goodsReceiptResponseFixtures,
  INTERNAL_IDS,
  itemFixtures,
  locationFixtures,
  lotFixturesByItem,
  PARTNER_LABEL,
  partnerFixtures,
  receiptLineResponseFixtures,
  SAMPLE_PARTNER_ROLE,
  SAMPLE_APPROVED_STATUS,
  SAMPLE_FORM_CODES,
  SAMPLE_DEFECT_WAREHOUSE_TYPE,
  uomFixtures,
  warehouseFixtures,
} from './fixtures';
import type { DisposalPartnerRoleCode } from './code-options';
import { balanceKeys } from './queries';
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

const SAMPLE_RECEIPT_TYPE = 'SAMPLE_GR_TYPE_A';
const SAMPLE_RECEIPT_STATUS = 'SAMPLE_GR_STATUS_A';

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

const fillCodeLists = (): void => {
  codeValues.receiptType = [SAMPLE_RECEIPT_TYPE];
  codeValues.status = [SAMPLE_RECEIPT_STATUS];
};

const fillDefectWarehouseTypes = (): void => {
  defectTypeCodes.push(SAMPLE_DEFECT_WAREHOUSE_TYPE);
};

const fillApprovedStatusCodes = (): void => {
  approvedStatusCodes.push(SAMPLE_APPROVED_STATUS);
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
const ITEM_NAME = '합성 자재 가';
const UOM_LABEL = 'SAMPLE-UOM-EA';
const LOCATION_LABEL = '합성 적치 가 (SAMPLE-LOC-01)';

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

const failingDetailRoute = (status: number, pathname = DETAIL_PATH): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse({ message: '' }, { status }),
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

const failingPartnersRoute = (): StubRoute => ({
  match: (request) => isGet(request, PARTNERS_PATH),
  respond: (request) =>
    new URL(request.url).searchParams.has('roleTypeCode')
      ? jsonResponse({ message: '' }, { status: 500 })
      : jsonResponse(listBody(partnerFixtures)),
});

const truncatedPartnersRoute = (): StubRoute => ({
  match: (request) => isGet(request, PARTNERS_PATH),
  respond: (request) =>
    jsonResponse(
      new URL(request.url).searchParams.has('roleTypeCode')
        ? listBody(partnerFixtures.slice(0, 1), { total: 120 })
        : listBody(partnerFixtures),
    ),
});

const emptyPartnersRoute = (): StubRoute => ({
  match: (request) => isGet(request, PARTNERS_PATH),
  respond: (request) =>
    jsonResponse(
      new URL(request.url).searchParams.has('roleTypeCode')
        ? listBody([])
        : listBody(partnerFixtures),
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

const disconnectedIssueDetailRoute = (): StubRoute => ({
  match: (request) => isGet(request, ISSUE_DETAIL_PATH),
  respond: () => {
    throw new TypeError('Failed to fetch');
  },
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

const expectNoInternalIds = (): void => {
  const pane = screen.getByRole('region', { name: t.panes.list });

  for (const id of INTERNAL_IDS) {
    expect(pane.textContent ?? '').not.toContain(id);
  }
};

describe('DisposalIssueScreen — 첫 진입 조회', () => {
  it('목록 요청이 1회 나가고 조건이 하나도 실리지 않는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await waitForList();

    const list = requestsTo(requests, LIST_PATH);

    expect(list).toHaveLength(1);
    expect(list[0]?.url.searchParams.has('warehouseId')).toBe(false);
    expect(list[0]?.url.searchParams.has('receiptDateFrom')).toBe(false);
    expect([...(list[0]?.url.searchParams.keys() ?? [])]).toEqual([]);
  });

  it('조건을 심지 않고 주소를 그대로 둔다', async () => {
    renderScreen(allRoutes());

    await waitForList();

    expect(currentLocation()).toBe(ROUTE);
  });

  it('결과가 표에 그려지고 배너가 없다', async () => {
    renderScreen(allRoutes());

    await waitForList();

    expect(within(listTable()).getAllByRole('row')).toHaveLength(
      goodsReceiptResponseFixtures.length + 1,
    );
    expect(screen.queryByText(messages.httpError.loadTitle)).not.toBeInTheDocument();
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

  it('목록에 내부 번호가 없고 이름은 보인다', async () => {
    renderScreen(allRoutes());

    await waitForList();

    expect(screen.getAllByText(WAREHOUSE_LABEL).length).toBeGreaterThan(0);
    expectNoInternalIds();
  });
});

describe('DisposalIssueScreen — 주소가 조건을 소유한다', () => {
  it('조회를 누르면 조건이 주소에 실린다', async () => {
    const { user } = renderScreen(allRoutes());

    await waitForList();
    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR-2026`);
    });
  });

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
    });
  });

  it('정수가 아닌 조건과 없는 날짜는 요청에 실리지 않는다', async () => {
    const { requests } = renderScreen(
      allRoutes(),
      '?wh=abc&page=0&gr=xyz&q=%20%20&from=2026-02-31&to=2026-13-01',
    );

    await waitForList();

    const list = requestsTo(requests, LIST_PATH);

    expect([...(list[0]?.url.searchParams.keys() ?? [])]).toEqual([]);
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

  it('조작 한 번에 주소 갱신도 한 번이다', async () => {
    const { user } = renderScreen(allRoutes(), '?page=2');

    await waitForList();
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

describe('DisposalIssueScreen — 수명 표', () => {
  it('조건을 바꾸면 첫 쪽으로 돌아가고 고른 전표가 풀린다', async () => {
    const { user } = renderScreen(allRoutes(), '?page=2&gr=9001');

    await waitForList();
    await user.type(screen.getByLabelText(t.fields.q), 'GR');
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR`);
    });
  });

  it('초기화가 조건·쪽·고른 전표를 함께 비운다', async () => {
    const { user } = renderScreen(allRoutes(), '?q=GR&page=2&gr=9001');

    await waitForList();
    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  it('쪽을 옮기면 고른 전표가 풀린다', async () => {
    const { user } = renderScreen(
      allRoutes([listRoute(goodsReceiptResponseFixtures, { total: 120 })]),
      '?gr=9001',
    );

    await waitForList();
    await user.click(screen.getByRole('button', { name: t.actions.nextPage }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?page=2`);
    });
  });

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
    });
  });

  it('전표를 골라도 조건과 쪽은 그대로다', async () => {
    const { user } = renderScreen(
      allRoutes([listRoute(goodsReceiptResponseFixtures, { page: 2, total: 120 })]),
      '?q=GR&page=2',
    );

    await waitForList();
    await selectReceipt(user, 'GR-2026-900001');

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR&page=2&gr=9001`);
    });
  });

  it('고른 전표를 다시 누르면 풀린다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await waitForList();
    await user.click(screen.getByRole('button', { name: t.actions.deselectRow('GR-2026-900001') }));

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  it('목록이 다시 도착해도 치던 조건이 사라지지 않는다', async () => {
    const { user } = renderScreen(allRoutes([changingListRoute()]));

    await waitForList();
    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');

    await refresh(user);

    await waitFor(() => {
      expect(screen.getByText(messages.screenPatterns.pageNav.total(5))).toBeInTheDocument();
    });

    expect(screen.getByLabelText(t.fields.q)).toHaveValue('GR-2026');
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

describe('DisposalIssueScreen — 빈 상태 세 갈래', () => {
  it('결과가 없으면 표의 빈 상태가 맡는다', async () => {
    renderScreen(allRoutes([listRoute([])]));

    expect(await screen.findByText(t.empty.noResultTitle)).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('쪽 밖이면 다른 안내를 낸다', async () => {
    renderScreen(allRoutes([listRoute([], { page: 9, total: 120 })]), '?page=9');

    expect(await screen.findByText(t.empty.beyondLastTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
  });

  it('전표를 고르기 전에는 고르라는 안내가 선다', async () => {
    const { user } = renderScreen(allRoutes());

    await waitForList();

    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();

    await selectReceipt(user, 'GR-2026-900001');

    await waitFor(() => {
      expect(screen.queryByText(t.empty.noSelectionTitle)).not.toBeInTheDocument();
    });
  });
});

describe('DisposalIssueScreen — 조회 실패', () => {
  it('조회 실패는 배너로 내고 빈 상태 문구를 함께 내지 않는다', async () => {
    renderScreen(allRoutes([failingListRoute(500)]));

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('권한 없음에는 다시 시도가 붙지 않는다', async () => {
    renderScreen(allRoutes([failingListRoute(403)]));

    expect(await screen.findByText(messages.httpError.title)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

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

  it('창고 목록이 잘려도 조건 줄에 안내문을 달지 않는다', async () => {
    renderScreen(allRoutes([warehousesRoute({ total: 120 })]));

    await waitForList();

    expect(screen.queryByText(t.filters.lookupTruncated)).not.toBeInTheDocument();
  });
});

describe('DisposalIssueScreen — 조건 코드 자리표시', () => {
  it('값 목록이 비면 선택지가 비고 칸 아래 안내문은 없다', async () => {
    renderScreen(allRoutes());

    await waitForList();

    expect(screen.getByLabelText(t.fields.receiptType)).toHaveTextContent(
      messages.pendingCode.placeholder,
    );
    expect(screen.queryByText(messages.pendingCode.note)).not.toBeInTheDocument();
  });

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

  it('값 목록이 채워지면 선택지가 서고 안내가 사라진다', async () => {
    fillCodeLists();

    const { user } = renderScreen(allRoutes());

    await waitForList();

    expect(screen.queryByText(messages.pendingCode.note)).not.toBeInTheDocument();

    const listbox = await openOptions(user, t.fields.receiptType);

    expect(within(listbox).getAllByRole('option')).toHaveLength(2);
    expect(within(listbox).getByRole('option', { name: t.filters.all })).toBeInTheDocument();
    expect(within(listbox).getByRole('option', { name: SAMPLE_RECEIPT_TYPE })).toBeInTheDocument();
  });
});

describe('DisposalIssueScreen — 폐기 대상 창고 좁힘', () => {
  it('자리표시가 비면 전체 창고를 보이고 안내를 적지 않는다', async () => {
    const { user } = renderScreen(allRoutes());

    await waitForList();

    expect(screen.queryByText(/가려내지 못해/)).not.toBeInTheDocument();

    const listbox = await openOptions(user, t.fields.warehouse);

    expect(within(listbox).getAllByRole('option')).toHaveLength(3);
    expect(within(listbox).getByRole('option', { name: WAREHOUSE_LABEL })).toBeInTheDocument();
    expect(
      within(listbox).getByRole('option', {
        name: `${OTHER_WAREHOUSE_LABEL}${t.values.inactiveSuffix}`,
      }),
    ).toBeInTheDocument();
  });

  it('자리표시를 채우면 그 유형만 남는다', async () => {
    fillDefectWarehouseTypes();

    const { user } = renderScreen(allRoutes());

    await waitForList();

    const listbox = await openOptions(user, t.fields.warehouse);

    expect(within(listbox).getAllByRole('option')).toHaveLength(2);
    expect(within(listbox).getByRole('option', { name: WAREHOUSE_LABEL })).toBeInTheDocument();
    expect(
      within(listbox).queryByRole('option', {
        name: `${OTHER_WAREHOUSE_LABEL}${t.values.inactiveSuffix}`,
      }),
    ).not.toBeInTheDocument();
  });

  it('좁힌 뒤에도 다른 창고의 입고 이름이 풀린다', async () => {
    fillDefectWarehouseTypes();

    renderScreen(allRoutes());

    await waitForList();

    expect(within(listTable()).getByText(OTHER_WAREHOUSE_LABEL)).toBeInTheDocument();
  });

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

describe('DisposalIssueScreen — 조건 칩', () => {
  it('접힌 조건만 칩으로 보이고 ×가 그 조건만 푼다', async () => {
    const { user } = renderScreen(allRoutes(), '?wh=9701&st=SAMPLE_ST_A&q=GR-2026');

    await waitForList();

    expect(screen.queryByText(t.filters.chipWarehouse(WAREHOUSE_LABEL))).not.toBeInTheDocument();
    expect(screen.getByText(t.filters.chipStatus('SAMPLE_ST_A'))).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.filters.chipRemoveStatus }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?wh=9701&q=GR-2026`);
    });
  });

  it('이름을 못 푼 창고 조건에도 번호를 내지 않는다', async () => {
    renderScreen(allRoutes(), '?wh=9799');

    await waitForList();

    expect(screen.getByText(t.filters.chipWarehouse(t.values.unknown))).toBeInTheDocument();
    expectNoInternalIds();
  });
});

const linesPane = (): HTMLElement => screen.getByRole('region', { name: t.panes.lines });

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
      expect(requestsTo(requests, path)).toHaveLength(2);
    }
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
      expect(requestsTo(requests, path)).toHaveLength(2);
    }
    expect(requestsTo(requests, WAREHOUSES_PATH)).toHaveLength(1);
  });
});

describe('DisposalIssueScreen — 상세가 없는 전표', () => {
  it('404면 안내가 서고 고른 전표가 주소에서 정리된다', async () => {
    renderScreen(allRoutes([failingDetailRoute(404)]), '?q=GR&gr=9001');

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR`);
    });

    expect(screen.queryByText(t.empty.noSelectionTitle)).not.toBeInTheDocument();
  });

  it('404 정리가 뒤로가기 기록을 늘리지 않는다', async () => {
    const { user } = renderScreen(
      allRoutes([failingDetailRoute(404, MISSING_DETAIL_PATH)]),
      '?q=GR',
      'gr=9002',
    );

    await waitForList();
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

  it('새 조회와 초기화가 없음 안내를 거둔다', async () => {
    const { user } = renderScreen(
      allRoutes([failingDetailRoute(404, MISSING_DETAIL_PATH)]),
      '?gr=9002',
    );

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await user.type(screen.getByLabelText(t.fields.q), 'GR');
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR`);
    });

    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();
  });

  it('초기화도 없음 안내를 거둔다', async () => {
    const { user } = renderScreen(
      allRoutes([failingDetailRoute(404, MISSING_DETAIL_PATH)]),
      '?q=GR&gr=9002',
    );

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });

    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
  });

  it('주소로 성한 전표를 고른 뒤 놓아도 없음 안내가 되살아나지 않는다', async () => {
    const { user } = renderScreen(
      allRoutes([failingDetailRoute(404, MISSING_DETAIL_PATH)]),
      '?gr=9002',
      'gr=9001',
    );

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitForLines();

    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });

    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();
  });

  it('다시 고르면 없음 안내가 사라진다', async () => {
    const { user } = renderScreen(
      allRoutes([failingDetailRoute(404, MISSING_DETAIL_PATH)]),
      '?gr=9002',
    );

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await selectReceipt(user, 'GR-2026-900001');
    await waitForLines();

    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
  });

  it('500이면 선택을 정리하지 않는다', async () => {
    renderScreen(allRoutes([failingDetailRoute(500)]), '?gr=9001');

    await waitForList();

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?gr=9001`);
    });

    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
  });

  it('403에도 없음 안내를 내지 않는다', async () => {
    renderScreen(allRoutes([failingDetailRoute(403)]), '?gr=9001');

    await waitForList();

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?gr=9001`);
    });

    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
  });
});

describe('DisposalIssueScreen — 라인 표와 폐기 수량', () => {
  it('제목줄과 라인 표가 서고 참조를 이름으로 푼다', async () => {
    renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();

    const pane = linesPane();

    expect(within(pane).getByText('GR-2026-900001')).toBeInTheDocument();
    expect(within(pane).getAllByText('SAMPLE-ITEM-01').length).toBeGreaterThan(0);
    expect((await within(pane).findAllByText(ITEM_NAME)).length).toBeGreaterThan(0);
    expect(within(pane).getByText('SAMPLE-LOT-0001')).toBeInTheDocument();
    expect(within(pane).getAllByText(LOCATION_LABEL).length).toBeGreaterThan(0);
    expect(within(pane).getByText(t.lineTable.receiptQtyPair(100, UOM_LABEL))).toBeInTheDocument();
  });

  it('좁힘 밖 창고의 전표를 골라도 제목줄이 이름으로 말한다', async () => {
    fillDefectWarehouseTypes();

    const { user } = renderScreen(
      allRoutes([
        {
          match: (request) => isGet(request, DETAIL_PATH),
          respond: () =>
            jsonResponse({
              goodsReceipt: { ...goodsReceiptResponseFixtures[0], warehouseId: 9702 },
              lines: receiptLineResponseFixtures,
            }),
        },
      ]),
      '?gr=9001',
    );

    await waitForLines();

    const pane = linesPane();

    expect(within(pane).getByText(OTHER_WAREHOUSE_LABEL)).toBeInTheDocument();
    expect(within(pane).queryByText(t.values.unknown)).not.toBeInTheDocument();

    const options = await openOptions(user, t.fields.warehouse);

    expect(
      within(options)
        .getAllByRole('option')
        .map((option) => option.getAttribute('aria-label') ?? option.textContent),
    ).not.toContain(OTHER_WAREHOUSE_LABEL);
  });

  it('아래 구획 어디에도 내부 번호가 없다', async () => {
    renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();

    const pane = linesPane();

    expect(within(pane).getByText('GR-2026-900001')).toBeInTheDocument();

    for (const id of INTERNAL_IDS) {
      expect(pane.textContent ?? '').not.toContain(id);
    }
  });

  it('폐기 수량 칸이 빈 칸으로 시작한다', async () => {
    renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();

    for (const ordinal of [1, 2, 3]) {
      expect(qtyInput(ordinal)).toHaveValue('');
    }
  });

  it('보유 수량을 상한으로 쓰고 가용 수량을 쓰지 않는다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();

    await screen.findByText(t.lineTable.onHandQtyPair(80, UOM_LABEL));

    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '41');

    expect(screen.queryByText(t.errors.qtyOverOnHand(45))).not.toBeInTheDocument();
    expect(screen.queryByText(t.errors.qtyOverOnHand(80))).not.toBeInTheDocument();
    expect(screen.getByText(t.selection.summary(1, 41, UOM_LABEL))).toBeInTheDocument();

    await user.clear(qtyInput(1));
    await user.type(qtyInput(1), '81');

    expect(await screen.findByText(t.errors.qtyOverOnHand(80))).toBeInTheDocument();
  });

  it('고른 줄의 수량이 비면 그 사유가 선다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();
    await user.click(lineCheckbox(1));

    expect(screen.queryByText(t.reasons.selectQtyMissing)).not.toBeInTheDocument();
    expect(submitButton()).toBeDisabled();

    await user.type(qtyInput(1), '5');

    await waitFor(() => {
      expect(screen.queryByText(t.reasons.selectQtyMissing)).not.toBeInTheDocument();
    });

    expect(screen.getByText(t.selection.summary(1, 5, UOM_LABEL))).toBeInTheDocument();
  });

  it('고르지 않은 줄에 친 수량은 요약에 들어가지 않는다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();
    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '5');
    await user.type(qtyInput(2), '7');

    expect(screen.getByText(t.selection.summary(1, 5, UOM_LABEL))).toBeInTheDocument();
    expect(screen.queryByText(t.selection.summary(2, 12, UOM_LABEL))).not.toBeInTheDocument();
  });

  it('단위가 다른 줄을 함께 고르면 합계를 내지 않는다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();
    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '5');
    await user.click(lineCheckbox(3));
    await user.type(qtyInput(3), '2');

    expect(screen.getByText(t.selection.summaryMixedUom(2))).toBeInTheDocument();
    expect(screen.queryByText(t.selection.summary(2, 7, UOM_LABEL))).not.toBeInTheDocument();
  });

  it('보류인 LOT도 고를 수 있다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();

    expect(await screen.findByText(t.values.lotHeld)).toBeInTheDocument();

    await user.click(lineCheckbox(2));
    await user.type(qtyInput(2), '3');

    expect(screen.getByText(t.errors.qtyOverOnHand(0))).toBeInTheDocument();
  });

  it('잔액 조회가 실패해도 선택과 입력이 막히지 않는다', async () => {
    const { user } = renderScreen(
      allRoutes([
        {
          match: (request) => isGet(request, BALANCES_PATH),
          respond: () => jsonResponse({ message: '' }, { status: 500 }),
        },
      ]),
      '?gr=9001',
    );

    await waitForLines();

    expect(await screen.findByText(t.reasons.balancesFailed)).toBeInTheDocument();
    expect(screen.getByText(t.reasons.onHandUnknownNote)).toBeInTheDocument();
    expect(screen.getAllByText(t.values.onHandUnknown).length).toBeGreaterThan(0);

    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '99999');

    expect(screen.getByText(t.selection.summary(1, 99999, UOM_LABEL))).toBeInTheDocument();
    expect(screen.queryByText(t.reasons.selectQtyInvalid)).not.toBeInTheDocument();
  });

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

  it('라인이 0건이면 표의 빈 상태가 맡는다', async () => {
    renderScreen(allRoutes([detailRoute([])]), '?gr=9001');

    expect(await screen.findByText(t.empty.noLinesTitle)).toBeInTheDocument();
    expect(within(linesPane()).getByRole('table')).toBeInTheDocument();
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

  it('전표를 바꾸면 고른 줄과 친 수량이 비워진다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();
    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '5');

    await user.click(screen.getByRole('button', { name: t.actions.deselectRow('GR-2026-900001') }));
    const confirm = messages.common.deselectConfirm;
    await user.click(
      within(await screen.findByRole('dialog', { name: confirm.title })).getByRole('button', {
        name: confirm.cancel,
      }),
    );
    expect(currentLocation()).toBe(`${ROUTE}?gr=9001`);
    expect(qtyInput(1)).toHaveValue('5');

    await user.click(screen.getByRole('button', { name: t.actions.deselectRow('GR-2026-900001') }));
    await user.click(
      within(await screen.findByRole('dialog', { name: confirm.title })).getByRole('button', {
        name: confirm.confirm,
      }),
    );

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });

    await selectReceipt(user, 'GR-2026-900001');
    await waitForLines();

    expect(lineCheckbox(1)).not.toBeChecked();
    expect(qtyInput(1)).toHaveValue('');
  });

  it('조건을 바꾸면 줄 초안도 사라진다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();
    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '5');

    await user.type(screen.getByLabelText(t.fields.q), 'GR');
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR`);
    });

    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();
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
  it('탭이 둘이고 이름이 스펙 문면 그대로다', async () => {
    renderScreen(allRoutes());

    await waitForList();

    expect(
      within(screen.getByRole('group', { name: t.tabs.label })).getAllByRole('button'),
    ).toHaveLength(2);
    expect(
      within(screen.getByRole('group', { name: t.tabs.label })).getByRole('button', {
        name: t.tabs.disposal,
      }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: t.tabs.label })).getByRole('button', {
        name: t.tabs.history,
      }),
    ).toBeInTheDocument();
  });

  it('탭 줄 위에 늘 떠 있는 안내가 없다', async () => {
    renderScreen(allRoutes());

    await waitForList();

    expect(screen.queryByText(/결재는 결재함에서 합니다/)).not.toBeInTheDocument();
  });

  it('탭 전환이 주소에 실리고 그 주소로 다시 들어가면 같은 탭이 열린다', async () => {
    const { user } = renderScreen(allRoutes());

    await waitForList();
    await openTab(user, t.tabs.history);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}${HISTORY_SEARCH}`);
    });

    await waitForIssueList();

    renderScreen(allRoutes(), HISTORY_SEARCH);

    for (const group of screen.getAllByRole('group', { name: t.tabs.label })) {
      expect(within(group).getByRole('button', { pressed: true })).toHaveAccessibleName(
        t.tabs.history,
      );
    }
  });

  it('기본 탭은 주소에 적히지 않는다', async () => {
    const { user } = renderScreen(allRoutes(), HISTORY_SEARCH);

    await waitForIssueList();
    await openTab(user, t.tabs.disposal);

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  it('비활성 탭의 내용이 DOM에 없다', async () => {
    const paneCount = (label: string): number =>
      document.querySelectorAll(`section[aria-label="${label}"]`).length;

    const { user } = renderScreen(allRoutes());

    await waitForList();

    expect(paneCount(t.panes.list)).toBe(1);
    expect(paneCount(t.panes.historyList)).toBe(0);
    expect(paneCount(t.panes.historyDetail)).toBe(0);

    await openTab(user, t.tabs.history);
    await waitForIssueList();

    expect(paneCount(t.panes.historyList)).toBe(1);
    expect(paneCount(t.panes.list)).toBe(0);
    expect(paneCount(t.panes.lines)).toBe(0);
  });

  it('비활성 탭의 표가 문서에 남지 않는다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();

    expect(document.querySelectorAll('table')).toHaveLength(2);

    await openTab(user, t.tabs.history);
    await waitForIssueList();

    expect(document.querySelectorAll('table')).toHaveLength(1);
  });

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

  it('탭을 오갔다 돌아와도 두 선택과 줄 초안이 그대로다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001&gi=9501');

    await waitForLines();
    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '5');

    await openTab(user, t.tabs.history);
    await waitForIssueLines();

    expect(within(historyDetailPane()).getByText('GI-2026-950001')).toBeInTheDocument();

    await openTab(user, t.tabs.disposal);
    await waitForLines();

    expect(lineCheckbox(1)).toBeChecked();
    expect(qtyInput(1)).toHaveValue('5');
    expect(currentLocation()).toBe(`${ROUTE}?gr=9001&gi=9501`);
  });

  it('탭 전환이 이력 조건과 대상 조건을 함께 나른다', async () => {
    const { user } = renderScreen(allRoutes(), '?q=GR&iq=GI');

    await waitForList();
    await openTab(user, t.tabs.history);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?tab=history&q=GR&iq=GI`);
    });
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
    expect([...(issueRequests[0]?.url.searchParams.keys() ?? [])]).toEqual([]);
  });

  it('이력 조건을 바꾸면 고른 품의가 풀린다', async () => {
    const { user } = renderScreen(allRoutes(), `${HISTORY_SEARCH}&gi=9501`);

    await waitForIssueLines();
    await user.type(screen.getByLabelText(t.historyFields.q), 'GI');
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?tab=history&iq=GI`);
    });

    expect(
      within(historyDetailPane()).getByText(t.empty.historyNoSelectionTitle),
    ).toBeInTheDocument();
  });

  it('초기화도 고른 품의를 푼다', async () => {
    const { user } = renderScreen(allRoutes(), `${HISTORY_SEARCH}&iq=GI&gi=9501`);

    await waitForIssueLines();
    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?tab=history`);
    });
  });

  it('이력 조건 변경이 대상 조건과 고른 전표를 건드리지 않는다', async () => {
    const { user } = renderScreen(allRoutes(), `${HISTORY_SEARCH}&q=GR&gr=9001`);

    await waitForIssueList();
    await user.type(screen.getByLabelText(t.historyFields.q), 'GI');
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?tab=history&q=GR&iq=GI&gr=9001`);
    });
  });

  it('이력 쪽 이동이 그 탭의 쪽만 옮기고 품의 선택을 푼다', async () => {
    const { user } = renderScreen(
      allRoutes([issueListRoute(goodsIssueResponseFixtures, { total: 120 })]),
      `${HISTORY_SEARCH}&page=3&gi=9501`,
    );

    await waitForIssueLines();
    await user.click(screen.getByRole('button', { name: t.actions.nextPage }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?tab=history&page=3&ipage=2`);
    });
  });
});

describe('DisposalIssueScreen — 대상 조건의 범위', () => {
  it('대상 조건 변경이 이력 조건과 고른 품의를 건드리지 않는다', async () => {
    const { user } = renderScreen(allRoutes(), '?iq=GI&gr=9001&gi=9501');

    await waitForList();
    await user.type(screen.getByLabelText(t.fields.q), 'GR');
    await search(user);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=GR&iq=GI&gi=9501`);
    });
  });

  it('대상 초기화가 이력 조건과 고른 품의를 건드리지 않는다', async () => {
    const { user } = renderScreen(allRoutes(), '?q=GR&iq=GI&gr=9001&gi=9501');

    await waitForList();
    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?iq=GI&gi=9501`);
    });
  });

  it('대상 쪽 이동이 이력 조건과 고른 품의를 건드리지 않는다', async () => {
    const { user } = renderScreen(
      allRoutes([listRoute(goodsReceiptResponseFixtures, { total: 120 })]),
      '?iq=GI&gr=9001&gi=9501',
    );

    await waitForList();
    await user.click(screen.getByRole('button', { name: t.actions.nextPage }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?page=2&iq=GI&gi=9501`);
    });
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

  it('고른 품의의 값과 라인이 그려진다', async () => {
    renderScreen(allRoutes(), `${HISTORY_SEARCH}&gi=9501`);

    await waitForIssueLines();

    const pane = historyDetailPane();

    expect(within(pane).getByText('GI-2026-950001')).toBeInTheDocument();
    expect(within(pane).getByText('2026-08-08 12:20')).toBeInTheDocument();
    expect(within(pane).getByText(WAREHOUSE_LABEL)).toBeInTheDocument();
    expect(within(pane).getByText(ITEM_NAME)).toBeInTheDocument();
    expect(within(pane).getByText(t.values.posted)).toBeInTheDocument();
    expect(within(pane).getByText(t.values.notPosted)).toBeInTheDocument();
  });

  it('출고 상세가 404면 안내가 서고 gi를 주소에서 정리한다', async () => {
    renderScreen(
      allRoutes([failingIssueDetailRoute(404, MISSING_ISSUE_DETAIL_PATH)]),
      `${HISTORY_SEARCH}&gi=9502`,
    );

    expect(await screen.findByText(t.empty.issueNotFoundTitle)).toBeVisible();

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?tab=history`);
    });

    expect(
      within(historyDetailPane()).queryByRole('button', { name: messages.common.retry }),
    ).not.toBeInTheDocument();
  });

  it('404 정리가 대상 탭의 조건과 선택을 건드리지 않는다', async () => {
    renderScreen(
      allRoutes([failingIssueDetailRoute(404, MISSING_ISSUE_DETAIL_PATH)]),
      `${HISTORY_SEARCH}&q=GR&gr=9001&gi=9502`,
    );

    await screen.findByText(t.empty.issueNotFoundTitle);

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?tab=history&q=GR&gr=9001`);
    });
  });

  it('상세가 500으로 실패하면 사유와 다시 시도가 서고 로딩 뼈대가 남지 않는다', async () => {
    renderScreen(allRoutes([failingIssueDetailRoute(500)]), `${HISTORY_SEARCH}&gi=9501`);

    const pane = historyDetailPane();

    expect(await within(pane).findByText(messages.httpError.loadTitle)).toBeVisible();
    expect(within(pane).getByRole('button', { name: messages.common.retry })).toBeEnabled();
    expect(
      within(pane).queryByRole('status', { name: t.loading.issueDetail }),
    ).not.toBeInTheDocument();
    expect(within(pane).queryByText('GI-2026-950001')).not.toBeInTheDocument();
  });

  it('상세 요청이 끊기면 오프라인 사유가 서고 로딩 뼈대가 남지 않는다', async () => {
    renderScreen(allRoutes([disconnectedIssueDetailRoute()]), `${HISTORY_SEARCH}&gi=9501`);

    const pane = historyDetailPane();

    expect(await within(pane).findByText(messages.httpError.offline)).toBeVisible();
    expect(
      within(pane).queryByRole('status', { name: t.loading.issueDetail }),
    ).not.toBeInTheDocument();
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

  it('위치만 실패해도 사유가 선다', async () => {
    renderScreen(allRoutes([failingReferenceRoute(LOCATIONS_PATH)]), `${HISTORY_SEARCH}&gi=9501`);

    expect(
      await within(historyDetailPane()).findByText(t.reasons.lineReferencesFailed),
    ).toBeVisible();
  });

  it('참조가 다 성공하면 사유가 서지 않는다', async () => {
    renderScreen(allRoutes(), `${HISTORY_SEARCH}&gi=9501`);

    await waitForIssueLines();

    expect(
      within(historyDetailPane()).queryByText(t.reasons.lineReferencesFailed),
    ).not.toBeInTheDocument();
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

  it('결재 진행이 세로 단계로 그려지고 서버가 준 단계 번호가 선다', async () => {
    renderScreen(allRoutes(), `${HISTORY_SEARCH}&gi=9501`);

    await waitForIssueLines();

    const progress = await screen.findByRole('group', { name: t.progress.label });

    expect(within(progress).getByText(t.progress.position(4, 4))).toBeInTheDocument();
    expect(within(progress).getByText('합성 승인자 가')).toBeInTheDocument();
    expect(within(progress).getByText('4')).toBeInTheDocument();
    expect(
      within(progress).getByText(messages.approvalInbox.requestStatusNames.APPROVED ?? ''),
    ).toBeInTheDocument();
    expect(within(progress).getByText(t.progress.waitingCurrent)).toBeInTheDocument();
  });

  it('서버 값과 배열 재계산이 어긋나는 응답에서도 서버 값을 따른다', async () => {
    renderScreen(
      allRoutes([approvalRoute(contradictoryApprovalDetailFixture)]),
      `${HISTORY_SEARCH}&gi=9501`,
    );

    const progress = await screen.findByRole('group', { name: t.progress.label });

    expect(within(progress).getByText(t.progress.position(3, 3))).toBeInTheDocument();
    expect(within(progress).queryByText(t.progress.position(1, 1))).not.toBeInTheDocument();
  });

  it('상신 사유 전문이 줄 단위로 보인다', async () => {
    renderScreen(allRoutes(), `${HISTORY_SEARCH}&gi=9501`);

    const reason = await screen.findByRole('group', { name: t.progress.reasonPane });

    expect(reason.querySelectorAll('p')).toHaveLength(3);
    expect(within(reason).getByText('합성 폐기 사유 첫 줄')).toBeInTheDocument();
    expect(within(reason).getByText('둘째 문단 — 근거를 적는 자리')).toBeInTheDocument();
  });

  it('이력 목록과 고른 품의 구획에 내부 번호가 없다', async () => {
    renderScreen(allRoutes(), `${HISTORY_SEARCH}&gi=9501`);

    await waitForIssueLines();

    expect(within(historyListPane()).getByText('GI-2026-950001')).toBeInTheDocument();
    expect(within(historyDetailPane()).getByText(ITEM_NAME)).toBeInTheDocument();

    for (const pane of [historyListPane(), historyDetailPane()]) {
      for (const id of INTERNAL_IDS) {
        expect(pane.textContent ?? '').not.toContain(id);
      }
    }
  });

  it('결재 진행 구획에 내부 번호가 없다', async () => {
    renderScreen(allRoutes(), `${HISTORY_SEARCH}&gi=9501`);

    const progress = await screen.findByRole('group', { name: t.progress.label });

    expect(within(progress).getByText('AP-2026-800001')).toBeInTheDocument();

    for (const id of INTERNAL_IDS) {
      expect(progress.textContent ?? '').not.toContain(id);
    }
  });
});

describe('DisposalIssueScreen — 결재 진행을 못 읽었을 때', () => {
  it('403이어도 품의 정보와 라인이 그대로 서고 화면 배너가 없다', async () => {
    renderScreen(allRoutes([failingApprovalRoute(403)]), `${HISTORY_SEARCH}&gi=9501`);

    await waitForIssueLines();

    const pane = historyDetailPane();

    expect(await within(pane).findByText(t.progress.forbiddenTitle)).toBeVisible();
    expect(within(pane).getByText('GI-2026-950001')).toBeInTheDocument();
    expect(within(pane).getByText(ITEM_NAME)).toBeInTheDocument();
    expect(screen.queryByText(messages.httpError.loadTitle)).not.toBeInTheDocument();
    expect(
      within(pane).queryByRole('button', { name: messages.common.retry }),
    ).not.toBeInTheDocument();
  });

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

  it('못 읽어도 할 수 있는 일이 달라지지 않는다는 사실을 밝힌다', async () => {
    renderScreen(allRoutes([failingApprovalRoute(404)]), `${HISTORY_SEARCH}&gi=9501`);

    expect(await screen.findByText(t.progress.loadFailedNote)).toBeVisible();
  });
});

describe('DisposalIssueScreen — 승인 뒤에 남은 일', () => {
  it('자리표시가 비어 있으면 승인 뒤 안내를 내지 않는다', async () => {
    renderScreen(allRoutes(), `${HISTORY_SEARCH}&gi=9501`);

    await screen.findByRole('group', { name: t.progress.reasonPane });

    expect(screen.queryByText(/판정하지 못/)).not.toBeInTheDocument();
    expect(screen.queryByText(/재고를 차감하지 않습니다/)).not.toBeInTheDocument();
    expect(screen.queryByText(t.progress.approvedNotPostedNote)).not.toBeInTheDocument();
  });

  it('자리표시를 채우면 승인 뒤 안내가 선다', async () => {
    fillApprovedStatusCodes();

    renderScreen(
      allRoutes([
        issueDetailRoute(
          goodsIssueLineResponseFixtures.map((line) => ({
            ...line,
            inventoryTransactionLineId: null,
          })),
        ),
      ]),
      `${HISTORY_SEARCH}&gi=9501`,
    );

    expect(await screen.findByText(t.progress.approvedNotPostedNote)).toBeVisible();
  });

  it('이미 전기된 전표에는 승인 뒤 안내를 내지 않는다', async () => {
    fillApprovedStatusCodes();

    renderScreen(allRoutes(), `${HISTORY_SEARCH}&gi=9501`);

    await waitForIssueLines();
    await screen.findByRole('group', { name: t.progress.reasonPane });

    expect(screen.queryByText(t.progress.approvedNotPostedNote)).not.toBeInTheDocument();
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

const resultPane = (): HTMLElement => screen.getByRole('region', { name: t.result.label });

const notSubmittedDetailRoute = (etag = '"token-9502"'): StubRoute => ({
  match: (request) => isGet(request, MISSING_ISSUE_DETAIL_PATH),
  respond: () =>
    jsonResponse(issueDetailBody(goodsIssueLineResponseFixtures, goodsIssueResponseFixtures[1]), {
      headers: { ETag: etag },
    }),
});

describe('DisposalIssueScreen — 「승인 요청」이 열리는 조건', () => {
  it('코드 값 목록이 비면 잠기고 사유가 버튼에 이어진다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();
    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '10');

    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAccessibleDescription(t.actionReasons.codeListPending);
  });

  it('도착지를 정하지 않으면 잠기고, 자체 폐기를 체크하면 열린다', async () => {
    fillFormCodeLists();

    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();
    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '10');
    await fillDisposalForm(user, '불량 판정분 폐기', false);

    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAccessibleDescription(t.actionReasons.disposalPartnerPending);

    await user.click(selfDisposalCheckbox());

    expect(submitButton()).toBeEnabled();
  });

  it('폐기 거래처 칸이 잠겨 있고 사유가 이름에 이어진다', async () => {
    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();

    const partner = screen.getByLabelText(t.formFields.disposalPartner);

    expect(partner).toBeDisabled();
    expect(partner).toHaveAccessibleDescription(expect.stringContaining(messages.pendingCode.note));

    await user.click(selfDisposalCheckbox());

    expect(partner).toBeDisabled();
    expect(partner).toHaveAccessibleDescription(expect.stringContaining(t.form.selfDisposalChosen));
  });

  it('값 목록을 채우고 다 넣으면 열린다', async () => {
    await setupReadyToSubmit();

    expect(submitButton()).toBeEnabled();
  });

  it('버튼의 보이는 글자가 통지 문면 그대로다', async () => {
    await setupReadyToSubmit();

    expect(submitButton()).toHaveTextContent(/^승인 요청$/);
  });

  it('상신 사유가 공백만이면 잠기고 그 사유가 보인다', async () => {
    await setupReadyToSubmit(allRoutes(chainRoutes()), '   ');

    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAccessibleDescription(t.actionReasons.needsReason);
  });

  it('고른 줄이 없으면 줄 사유가 나온다', async () => {
    fillFormCodeLists();

    const { user } = renderScreen(allRoutes(chainRoutes()), '?gr=9001');

    await waitForLines();
    await fillDisposalForm(user);

    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAccessibleDescription(t.reasons.selectNone);
  });
});

describe('DisposalIssueScreen — 확인 창을 지나야 나간다', () => {
  it('버튼을 눌러도 확인 전에는 어떤 쓰기도 나가지 않는다', async () => {
    const { requests, user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(requests.filter((request) => request.method !== 'GET')).toEqual([]);
  });

  it('창이 전표·코드·일시·줄·사유를 보인다', async () => {
    const { user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);

    const dialog = screen.getByRole('dialog');

    expect(within(dialog).getByText('GR-2026-900001')).toBeInTheDocument();
    expect(within(dialog).getByText(SAMPLE_FORM_CODES.issueType)).toBeInTheDocument();
    expect(within(dialog).getByText(SAMPLE_FORM_CODES.reason)).toBeInTheDocument();
    expect(within(dialog).getByText('2026-08-11 09:30')).toBeInTheDocument();
    expect(within(dialog).getByText(t.dialog.targetHead(1))).toBeInTheDocument();
    expect(within(dialog).getByText(ITEM_NAME)).toBeInTheDocument();
    expect(within(dialog).getByText('SAMPLE-ITEM-01')).toBeInTheDocument();
    expect(within(dialog).getByText(`${t.lineTable.lot} SAMPLE-LOT-0001`)).toBeInTheDocument();
    expect(within(dialog).getByText('10 SAMPLE-UOM-EA')).toBeInTheDocument();
    expect(within(dialog).queryByText(/합성 낱개/)).not.toBeInTheDocument();
    expect(within(dialog).getByText(t.dialog.submitEffects)).toBeInTheDocument();
  });

  it('창 안에 선택칸이 없다', async () => {
    const { user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);

    expect(within(screen.getByRole('dialog')).queryAllByRole('combobox')).toHaveLength(0);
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

describe('DisposalIssueScreen — 연쇄가 끝난 뒤', () => {
  it('결과 구획·초안 비움·주소가 함께 이루어진다', async () => {
    const { user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(t.result.submittedTitle('GI-2026-950004'));

    expect(within(resultPane()).getByText('SAMPLE_GI_STATUS_B')).toBeInTheDocument();
    expect(within(resultPane()).getByText(t.result.lineCount(1))).toBeInTheDocument();
    expect(lineCheckbox(1)).not.toBeChecked();
    expect(qtyInput(1)).toHaveValue('');
    expect(screen.getByLabelText(t.formFields.submitReason)).toHaveValue('');
    await waitFor(() => {
      expect(currentLocation()).toContain('gi=9504');
    });
  });

  it('결과에 승인 요청 번호가 없다', async () => {
    const { user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(t.result.submittedTitle('GI-2026-950004'));

    expect(within(resultPane()).getByText(t.result.submittedNoRequestNo)).toBeInTheDocument();
    expect(resultPane().textContent ?? '').not.toContain('9523');
  });

  it('이 품의 열기가 이력 탭으로 옮기고 그 품의를 고른다', async () => {
    const { user } = await setupReadyToSubmit(
      allRoutes([
        ...chainRoutes(),
        {
          match: (request) => isGet(request, CREATED_DETAIL_PATH),
          respond: () =>
            jsonResponse(createdDetailBody(), { headers: { ETag: CREATED_DETAIL_ETAG } }),
        },
      ]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);
    await screen.findByText(t.result.submittedTitle('GI-2026-950004'));
    await user.click(screen.getByRole('button', { name: t.actions.openIssue }));

    expect(currentLocation()).toContain('tab=history');
    expect(currentLocation()).toContain('gi=9504');
    await screen.findByRole('region', { name: t.panes.historyDetail });
  });

  it('만들어진 품의를 열면 그 전표의 상세가 선다', async () => {
    const { user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);
    await confirmSubmit(user);
    await screen.findByText(t.result.submittedTitle('GI-2026-950004'));

    await user.click(screen.getByRole('button', { name: t.actions.openIssue }));

    const detail = await screen.findByRole('region', { name: t.panes.historyDetail });

    expect(within(detail).getByText('GI-2026-950004')).toBeInTheDocument();
  });
});

describe('DisposalIssueScreen — 부분 실패', () => {
  it('전표 번호와 함께 그 사실을 말하고 이어서 상신할 길을 낸다', async () => {
    const { user } = await setupReadyToSubmit(
      allRoutes([createRoute(), createdDetailRoute(), failingApprovalSubmitRoute(500)]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(t.result.partialTitle('GI-2026-950004'));

    expect(within(resultPane()).getByText(t.result.partialDescription)).toBeInTheDocument();
    expect(within(resultPane()).getByText(t.result.notSubmittedYet)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.openIssue })).toBeInTheDocument();
    expect(screen.queryByText(t.result.submittedTitle('GI-2026-950004'))).not.toBeInTheDocument();
  });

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

  it('전표 생성이 실패하면 결과 구획이 없고 배너만 선다', async () => {
    const { user } = await setupReadyToSubmit(allRoutes([failingCreateRoute(403)]));

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(messages.httpError.forbidden);

    expect(screen.queryByRole('region', { name: t.result.label })).not.toBeInTheDocument();
  });

  it('네트워크 갈래에만 「전달됐는지 확인할 수 없습니다」가 붙는다', async () => {
    const { user } = await setupReadyToSubmit(
      allRoutes([
        {
          match: (request) => isPost(request, ISSUES_PATH),
          respond: () => {
            throw new TypeError('network down');
          },
        },
      ]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(t.notes.submitRecheck);
  });

  it('403에는 그 안내가 붙지 않는다', async () => {
    const { user } = await setupReadyToSubmit(allRoutes([failingCreateRoute(403)]));

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(messages.httpError.forbidden);

    expect(screen.queryByText(t.notes.submitRecheck)).not.toBeInTheDocument();
  });

  it('전표 생성이 실패하면 줄과 품의 정보가 그대로 남는다', async () => {
    const { user } = await setupReadyToSubmit(allRoutes([failingCreateRoute(400)]));

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(messages.httpError.description);

    expect(lineCheckbox(1)).toBeChecked();
    expect(qtyInput(1)).toHaveValue('10');
    expect(screen.getByLabelText(t.formFields.submitReason)).toHaveValue('불량 판정분 폐기');
  });
});

describe('DisposalIssueScreen — 전송 중 잠금', () => {
  it('보내는 동안 입력·버튼·목록·탭이 잠긴다', async () => {
    const { user, release } = await setupReadyToSubmit(allRoutes(chainRoutes()), undefined, [
      ISSUES_PATH,
    ]);

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    expect(screen.getByLabelText(t.formFields.submitReason)).toBeDisabled();
    expect(lineCheckbox(1)).toBeDisabled();
    expect(screen.getByRole('button', { name: messages.common.search })).toBeDisabled();
    expect(screen.getByRole('button', { name: t.actions.refresh })).toBeDisabled();
    expect(
      within(screen.getByRole('group', { name: t.tabs.label })).getByRole('button', {
        name: t.tabs.history,
      }),
    ).toBeDisabled();

    release();
  });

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

  it('보내는 동안 탭을 눌러도 주소가 바뀌지 않는다', async () => {
    const { user, release } = await setupReadyToSubmit(allRoutes(chainRoutes()), undefined, [
      ISSUES_PATH,
    ]);

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    const before = currentLocation();

    await user.click(
      within(screen.getByRole('group', { name: t.tabs.label })).getByRole('button', {
        name: t.tabs.history,
      }),
    );

    expect(currentLocation()).toBe(before);

    release();
  });
});

describe('DisposalIssueScreen — 배너와 결과의 매임', () => {
  it('다른 입고 전표를 고르면 실패 배너와 결과가 사라진다', async () => {
    const { user } = await setupReadyToSubmit(allRoutes([failingCreateRoute(403)]));

    await openSubmitConfirm(user);
    await confirmSubmit(user);
    await screen.findByText(messages.httpError.forbidden);

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900002') }));

    await waitFor(() => {
      expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();
    });
  });

  it('사유를 고쳐도 실패 배너가 남는다', async () => {
    const { user } = await setupReadyToSubmit(allRoutes([failingCreateRoute(403)]));

    await openSubmitConfirm(user);
    await confirmSubmit(user);
    await screen.findByText(messages.httpError.forbidden);

    await user.type(screen.getByLabelText(t.formFields.submitReason), '더');

    expect(screen.getByText(messages.httpError.forbidden)).toBeInTheDocument();
  });

  it('다시 조회로 응답이 도착해도 실패 배너가 남는다', async () => {
    const { user } = await setupReadyToSubmit(
      allRoutes([failingCreateRoute(403), changingListRoute()]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);
    await screen.findByText(messages.httpError.forbidden);

    await refresh(user);

    await waitFor(() => {
      expect(within(listTable()).getByText('GR-2026-900001')).toBeInTheDocument();
    });
    expect(screen.getByText(messages.httpError.forbidden)).toBeInTheDocument();
  });
});

describe('DisposalIssueScreen — 이력 탭의 재상신', () => {
  it('미상신 전표에 사유 칸과 재상신 버튼이 선다', async () => {
    renderScreen(allRoutes([notSubmittedDetailRoute()]), `${HISTORY_SEARCH}&gi=9502`);

    await screen.findByRole('region', { name: t.resubmit.label });

    expect(screen.getByText(t.resubmit.lead)).toBeInTheDocument();
    expect(screen.getByLabelText(t.formFields.submitReason)).toBeInTheDocument();
    expect(resubmitButton()).toBeDisabled();
    expect(resubmitButton()).toHaveAccessibleDescription(t.actionReasons.needsReason);
  });

  it('이미 상신된 품의에는 사유 칸이 없고 사유가 보인다', async () => {
    renderScreen(allRoutes(), `${HISTORY_SEARCH}&gi=9501`);

    await screen.findByRole('region', { name: t.resubmit.label });

    expect(screen.getByText(t.resubmit.submittedLead)).toBeInTheDocument();
    expect(screen.queryByLabelText(t.formFields.submitReason)).not.toBeInTheDocument();
    expect(resubmitButton()).toBeDisabled();
    expect(resubmitButton()).toHaveAccessibleDescription(t.actionReasons.alreadySubmitted);
  });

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

  it('403에는 최신 불러오기가 없다', async () => {
    const { user } = await setupReadyToSubmit(allRoutes([failingCreateRoute(403)]));

    await openSubmitConfirm(user);
    await confirmSubmit(user);
    await screen.findByText(messages.httpError.forbidden);

    expect(
      screen.queryByRole('button', { name: messages.conflict.reloadAction }),
    ).not.toBeInTheDocument();
  });
});

describe('DisposalIssueScreen — 결과 구획에 번호가 새지 않는다', () => {
  it('업무 번호는 보이고 내부 번호는 보이지 않는다', async () => {
    const { user } = await setupReadyToSubmit();

    await openSubmitConfirm(user);
    await confirmSubmit(user);
    await screen.findByText(t.result.submittedTitle('GI-2026-950004'));

    expect(within(resultPane()).getByText('GI-2026-950004')).toBeInTheDocument();

    for (const id of INTERNAL_IDS) {
      expect(resultPane().textContent ?? '').not.toContain(id);
    }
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

describe('DisposalIssueScreen — 잠금이 닿지 않는 두 길', () => {
  it('보내는 동안 조건 칩의 ×를 눌러도 주소가 바뀌지 않는다', async () => {
    const { user, release } = await setupReadyToSubmit(
      allRoutes(chainRoutes()),
      undefined,
      [ISSUES_PATH],
      '?gr=9001&st=SAMPLE_ST_A',
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    const before = currentLocation();
    const chipRemove = screen.getByRole('button', { name: t.filters.chipRemoveStatus });

    expect(chipRemove).toBeEnabled();

    await user.click(chipRemove);

    expect(currentLocation()).toBe(before);

    release();
  });

  it('보내는 동안 주소로 대상을 바꾸면 뒤늦게 온 실패가 서지 않는다', async () => {
    const { user, release } = await setupReadyToSubmit(
      allRoutes([
        failingCreateRoute(403),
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
      expect(submitButton()).toBeDisabled();
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    release();

    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    await waitFor(() => {
      expect(within(linesPane()).getByText('GR-2026-900002')).toBeInTheDocument();
    });
    expect(screen.getByLabelText(t.formFields.submitReason)).toBeInTheDocument();

    expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();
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

describe('DisposalIssueScreen — 창은 자기 맥락보다 오래 살지 않는다', () => {
  it('탭을 옮겼다 돌아와도 확인 창이 다시 뜨지 않는다', async () => {
    const { user } = await setupReadyToSubmit(
      allRoutes(chainRoutes()),
      undefined,
      [],
      '?gr=9001',
      '?tab=history&gr=9001',
    );

    await openSubmitConfirm(user);

    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(currentLocation()).toContain('tab=history');
    });

    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(currentLocation()).not.toContain('tab=history');
    });
    await waitForLines();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('DisposalIssueScreen — 열린 창이 갱신에 닫히지 않는다', () => {
  it('상세가 다시 도착해도 확인 창이 열려 있다', async () => {
    const { user } = await setupReadyToSubmit(allRoutes([...chainRoutes(), changingDetailRoute()]));

    await openSubmitConfirm(user);

    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: t.actions.refresh }));

    await waitFor(() => {
      expect(within(linesPane()).getByText('2026-08-06 07:12')).toBeInTheDocument();
    });

    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

const fieldErrorBody = (field: string, message: string) => ({
  errors: [{ scope: 'field', field, code: 'SAMPLE_INVALID', message }],
});

const SAMPLE_ISSUED_AT_ERROR = '출고 일시가 영업일과 맞지 않습니다';
const SAMPLE_REASON_ERROR = '사유가 결재선 규칙에 맞지 않습니다';

describe('DisposalIssueScreen — 400이 필드에 매겨져 올 때', () => {
  it('등록 400의 필드 오류가 그 칸 옆에 서고 배너로 새지 않는다', async () => {
    const { user } = await setupReadyToSubmit(
      allRoutes([failingCreateRoute(400, fieldErrorBody('issuedAt', SAMPLE_ISSUED_AT_ERROR))]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(SAMPLE_ISSUED_AT_ERROR);

    expect(screen.getByLabelText(t.formFields.issuedDate)).toHaveAccessibleDescription(
      SAMPLE_ISSUED_AT_ERROR,
    );
    expect(screen.getAllByText(SAMPLE_ISSUED_AT_ERROR)).toHaveLength(1);
    expect(screen.queryByText(messages.httpError.description)).not.toBeInTheDocument();
  });

  it('상신 400의 사유 오류가 상신 사유 칸에 선다', async () => {
    const { user } = await setupReadyToSubmit(
      allRoutes([
        createRoute(),
        createdDetailRoute(),
        failingApprovalSubmitRoute(400, fieldErrorBody('reason', SAMPLE_REASON_ERROR)),
      ]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(SAMPLE_REASON_ERROR);

    expect(screen.getByLabelText(t.formFields.submitReason)).toHaveAccessibleDescription(
      expect.stringContaining(SAMPLE_REASON_ERROR),
    );
    expect(screen.getByLabelText(t.formFields.reason)).not.toHaveAccessibleDescription(
      expect.stringContaining(SAMPLE_REASON_ERROR),
    );
  });

  it('필드 오류만 온 상신 400에서도 부분 실패라고 말한다', async () => {
    const { user } = await setupReadyToSubmit(
      allRoutes([
        createRoute(),
        createdDetailRoute(),
        failingApprovalSubmitRoute(400, fieldErrorBody('reason', SAMPLE_REASON_ERROR)),
      ]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(t.result.partialTitle('GI-2026-950004'));

    expect(within(resultPane()).getByText(t.result.partialDescription)).toBeInTheDocument();
    expect(within(resultPane()).queryByText(t.result.submitting)).not.toBeInTheDocument();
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

  it('400의 서버 문구를 그대로 내고 사유 입력이 남는다', async () => {
    await setupResubmit([
      failingApprovalSubmitRoute(
        400,
        { message: '결재선이 설정되지 않았습니다' },
        RESUBMIT_APPROVAL_PATH,
      ),
    ]);

    await screen.findByText('결재선이 설정되지 않았습니다');

    expect(screen.getByLabelText(t.formFields.submitReason)).toHaveValue('이어서 상신');
  });

  it('403은 권한 문구를 내고 최신 불러오기를 붙이지 않는다', async () => {
    await setupResubmit([failingApprovalSubmitRoute(403, { message: '' }, RESUBMIT_APPROVAL_PATH)]);

    await screen.findByText(messages.httpError.forbidden);

    expect(
      screen.queryByRole('button', { name: messages.conflict.reloadAction }),
    ).not.toBeInTheDocument();
  });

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

  it('네트워크 끊김에만 「전달됐는지 확인할 수 없습니다」가 붙는다', async () => {
    await setupResubmit([
      {
        match: (request) => isPost(request, RESUBMIT_APPROVAL_PATH),
        respond: () => {
          throw new TypeError('network down');
        },
      },
    ]);

    await screen.findByText(t.notes.submitRecheck);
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

describe('DisposalIssueScreen — 버릴 것이 있는가', () => {
  it('줄만 골라도 「입력 지우기」가 열린다', async () => {
    const { user } = renderScreen(allRoutes(chainRoutes()), '?gr=9001');

    await waitForLines();

    await user.click(screen.getByRole('button', { name: t.actions.discardDrafts }));
    await user.click(screen.getByRole('button', { name: t.actions.confirmDiscard }));

    const discard = screen.getByRole('button', { name: t.actions.discardDrafts });

    expect(discard).toBeDisabled();
    expect(discard).toHaveAccessibleDescription(t.actionReasons.nothingToDiscard);
    expect(screen.getByText(t.actionReasons.nothingToDiscard)).toHaveClass('visually-hidden');

    await user.click(lineCheckbox(1));

    expect(screen.getByRole('button', { name: t.actions.discardDrafts })).toBeEnabled();
  });

  it('품의 정보만 채워도 「입력 지우기」가 열린다', async () => {
    const { user } = renderScreen(allRoutes(chainRoutes()), '?gr=9001');

    await waitForLines();
    await user.type(screen.getByLabelText(t.formFields.submitReason), '사유');

    expect(screen.getByRole('button', { name: t.actions.discardDrafts })).toBeEnabled();
  });
});

describe('DisposalIssueScreen — 복구 경로를 끝까지 밟은 뒤', () => {
  it('재상신 성공 뒤 발의 탭이 부분 실패라고 말하지 않는다', async () => {
    let submitCalls = 0;

    const { user } = await setupReadyToSubmit(
      allRoutes([
        createRoute(),
        createdDetailRoute(),
        {
          match: (request) => isPost(request, CREATED_APPROVAL_PATH),
          respond: () => {
            submitCalls += 1;

            return submitCalls === 1
              ? jsonResponse({ message: '' }, { status: 500 })
              : jsonResponse({ approvalRequestId: 9523 }, { status: 202 });
          },
        },
      ]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);
    await screen.findByText(t.result.partialTitle('GI-2026-950004'));

    await user.click(screen.getByRole('button', { name: t.actions.openIssue }));
    await screen.findByRole('region', { name: t.resubmit.label });
    await user.type(screen.getByLabelText(t.formFields.submitReason), '이어서 상신');
    await user.click(resubmitButton());
    await confirmSubmit(user);

    await waitFor(() => {
      expect(screen.getByLabelText(t.formFields.submitReason)).toHaveValue('');
    });

    await user.click(
      within(screen.getByRole('group', { name: t.tabs.label })).getByRole('button', {
        name: t.tabs.disposal,
      }),
    );
    await waitForLines();

    expect(
      within(resultPane()).getByText(t.result.submittedTitle('GI-2026-950004')),
    ).toBeInTheDocument();
    expect(screen.queryByText(t.result.partialTitle('GI-2026-950004'))).not.toBeInTheDocument();
    expect(screen.queryByText(t.result.partialDescription)).not.toBeInTheDocument();
    expect(screen.queryByText(t.result.notSubmittedYet)).not.toBeInTheDocument();
    expect(screen.queryByText(messages.httpError.description)).not.toBeInTheDocument();
  });

  it('다른 전표를 재상신하면 발의 자리의 부분 실패가 남는다', async () => {
    const { user } = await setupReadyToSubmit(
      allRoutes([
        createRoute(),
        createdDetailRoute(),
        failingApprovalSubmitRoute(500),
        approvalSubmitRoute(RESUBMIT_APPROVAL_PATH),
        notSubmittedDetailRoute(),
      ]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);
    await screen.findByText(t.result.partialTitle('GI-2026-950004'));

    fireEvent.click(
      within(screen.getByRole('group', { name: t.tabs.label })).getByRole('button', {
        name: t.tabs.history,
      }),
    );
    await screen.findByText('GI-2026-950002');
    await user.click(
      screen.getByRole('button', { name: t.actions.selectIssueRow('GI-2026-950002') }),
    );
    await screen.findByRole('region', { name: t.resubmit.label });
    await user.type(screen.getByLabelText(t.formFields.submitReason), '다른 전표를 올린다');
    await user.click(resubmitButton());
    await confirmSubmit(user);

    await waitFor(() => {
      expect(screen.getByLabelText(t.formFields.submitReason)).toHaveValue('');
    });

    await user.click(
      within(screen.getByRole('group', { name: t.tabs.label })).getByRole('button', {
        name: t.tabs.disposal,
      }),
    );
    await waitForLines();

    expect(
      within(resultPane()).getByText(t.result.partialTitle('GI-2026-950004')),
    ).toBeInTheDocument();
  });
});

describe('DisposalIssueScreen — 「최신 불러오기」가 실패할 때', () => {
  it('재조회가 실패하면 그 사실이 화면에 선다', async () => {
    let detailCalls = 0;

    const { user } = await setupReadyToSubmit(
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

    await user.click(screen.getByRole('button', { name: messages.conflict.reloadAction }));

    await screen.findByText(t.notes.reloadFailed);
  });

  it('재조회에 성공하면 그 안내가 서지 않는다', async () => {
    const { user } = await setupReadyToSubmit(
      allRoutes([
        createRoute(),
        rotatingCreatedDetailRoute(),
        failingApprovalSubmitRoute(409, { conflictCause: 'user', message: '' }),
      ]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);
    await screen.findByText(messages.conflict.user);

    await user.click(screen.getByRole('button', { name: messages.conflict.reloadAction }));

    await waitFor(() => {
      expect(screen.getByText(messages.conflict.user)).toBeInTheDocument();
    });
    expect(screen.queryByText(t.notes.reloadFailed)).not.toBeInTheDocument();
  });

  it('입력 지우기가 재조회 실패 안내를 함께 거둔다', async () => {
    let detailCalls = 0;

    const { user } = await setupReadyToSubmit(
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

    await user.click(screen.getByRole('button', { name: messages.conflict.reloadAction }));
    await screen.findByText(t.notes.reloadFailed);

    await fillDisposalForm(user);
    await user.click(screen.getByRole('button', { name: t.actions.discardDrafts }));
    await user.click(screen.getByRole('button', { name: t.actions.confirmDiscard }));

    await waitFor(() => {
      expect(screen.queryByText(t.notes.reloadFailed)).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('region', { name: t.result.label })).not.toBeInTheDocument();
  });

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

describe('DisposalIssueScreen — 「이 요청 열기」도 잠금 안에 있다', () => {
  it('보내는 동안에는 잠기고 사유가 붙는다', async () => {
    const { user, release } = await setupReadyToSubmit(allRoutes(chainRoutes()), undefined, [
      CREATED_APPROVAL_PATH,
    ]);

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    const open = await screen.findByRole('button', { name: t.actions.openIssue });

    expect(open).toBeDisabled();
    expect(open).toHaveAccessibleDescription(t.actionReasons.openIssueLocked);

    release();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.actions.openIssue })).toBeEnabled();
    });
  });
});

describe('DisposalIssueScreen — 떠난 뒤 돌아왔을 때', () => {
  it('전송 중 떠났다가 돌아오면 만들어진 전표가 결과 구획에 선다', async () => {
    const { user, release } = await setupReadyToSubmit(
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
      [CREATED_APPROVAL_PATH],
      '?gr=9001',
      '?gr=9002',
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(t.result.createdTitle('GI-2026-950004'));

    fireEvent.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9002');
    });

    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    await waitFor(() => {
      expect(currentLocation()).toContain('gr=9001');
    });
    await waitForLines();

    expect(within(resultPane()).getByText('GI-2026-950004')).toBeInTheDocument();

    release();

    expect(
      await within(resultPane()).findByText(t.result.submittedTitle('GI-2026-950004')),
    ).toBeVisible();
  });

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

const issueStatusRoute = (issue: Record<string, unknown>): StubRoute => ({
  match: (request) => isGet(request, ISSUE_DETAIL_PATH),
  respond: () =>
    jsonResponse(
      issueDetailBody(postableIssueLines, { ...goodsIssueResponseFixtures[0], ...issue }),
      { headers: { ETag: ISSUE_DETAIL_ETAG } },
    ),
});

const sameUomDetailRoute = (): StubRoute => ({
  match: (request) => isGet(request, ISSUE_DETAIL_PATH),
  respond: () =>
    jsonResponse(issueDetailBody(postableIssueLines.map((line) => ({ ...line, uomId: 9801 }))), {
      headers: { ETag: ISSUE_DETAIL_ETAG },
    }),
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

const invalidatedBalanceCount = (queryClient: QueryClient): number =>
  queryClient
    .getQueryCache()
    .getAll()
    .filter((query) => query.queryKey[0] === balanceKeys.all[0])
    .filter((query) => query.state.isInvalidated).length;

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
  it('상신된 품의에서 버튼이 열려 있다', async () => {
    await setupReadyToPost();

    expect(postButton()).toBeEnabled();
  });

  it('버튼 위에 늘 떠 있는 문장이 없다', async () => {
    await setupReadyToPost();

    const pane = screen.getByRole('region', { name: t.post.label });

    expect(within(pane).queryByText(/재고를 차감합니다/)).not.toBeInTheDocument();
    expect(within(pane).queryByText(/판정하지 못/)).not.toBeInTheDocument();
  });

  it('미상신 품의에서는 잠기고 사유가 버튼 옆에서 읽힌다', async () => {
    await setupReadyToPost(allRoutes([notSubmittedDetailRoute()]), `${HISTORY_SEARCH}&gi=9502`);

    expect(postButton()).toBeDisabled();
    expect(postButton()).toHaveAccessibleDescription(t.actionReasons.postNeedsSubmission);
  });

  it('잠긴 버튼을 눌러도 창이 열리지 않고 요청이 0회다', async () => {
    const { requests, user } = await setupReadyToPost(
      allRoutes([notSubmittedDetailRoute()]),
      `${HISTORY_SEARCH}&gi=9502`,
    );

    await user.click(postButton());

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writesTo(requests, MISSING_POST_PATH)).toHaveLength(0);
  });

  it('자리표시를 채우면 승인 전 전표에서 잠긴다', async () => {
    approvedStatusCodes.push('SAMPLE_AP_STATUS_OTHER');

    await setupReadyToPost();

    expect(postButton()).toBeDisabled();
    expect(postButton()).toHaveAccessibleDescription(t.actionReasons.postNotApproved);
  });

  it.each(['PENDING', 'REJECTED'])('결재 상태가 %s 이면 처리 버튼이 잠긴다', async (statusCode) => {
    approvedStatusCodes.push('APPROVED');
    const { request } = approvalRequestDetailFixture;

    await setupReadyToPost(
      allRoutes([
        postableDetailRoute(),
        {
          match: (target) => isGet(target, APPROVAL_DETAIL_PATH),
          respond: () =>
            jsonResponse({ ...approvalRequestDetailFixture, request: { ...request, statusCode } }),
        },
      ]),
    );
    await screen.findByText(request.approvalRequestNo);

    expect(postButton()).toBeDisabled();
    expect(postButton()).toHaveAccessibleDescription(t.actionReasons.postNotApproved);
    expect(screen.queryAllByText(t.resubmit.rejectedLead)).toHaveLength(
      statusCode === 'REJECTED' ? 1 : 0,
    );
  });

  it('자리표시를 채우고 승인됐으면 열린다', async () => {
    fillApprovedStatusCodes();

    await setupReadyToPost();

    expect(postButton()).toBeEnabled();
  });
});

describe('DisposalIssueScreen — 처리도 확인 창을 지나야 나간다', () => {
  it('버튼을 눌러도 창만 열리고 요청이 0회다', async () => {
    const { requests, user } = await setupReadyToPost();

    await user.click(postButton());

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(writesTo(requests, POST_PATH)).toHaveLength(0);
  });

  it('창이 전표 번호·줄 수·합계 수량·사유 첫 줄과 두 사실을 보인다', async () => {
    const { user } = await setupReadyToPost(allRoutes([sameUomDetailRoute(), postRoute()]));

    await user.click(postButton());

    const dialog = screen.getByRole('dialog');

    expect(within(dialog).getByText('GI-2026-950001')).toBeVisible();
    expect(within(dialog).getByText(t.dialog.lineCount(2))).toBeVisible();
    expect(within(dialog).getByText(`45 ${UOM_LABEL}`)).toBeVisible();
    expect(within(dialog).getByText('합성 폐기 사유 첫 줄')).toBeVisible();
    expect(within(dialog).getByText(t.dialog.postDeducts)).toBeVisible();
    expect(within(dialog).getByText(t.dialog.postNoUndo)).toBeVisible();
  });

  it('창 안에 선택칸이 없다', async () => {
    const { user } = await setupReadyToPost();

    await user.click(postButton());

    expect(within(screen.getByRole('dialog')).queryAllByRole('combobox')).toHaveLength(0);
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

  it('승인받은 전표도 취소를 요청하면 처리 버튼을 잠그고 처리하라고 안내하지 않는다', async () => {
    const { request } = approvalRequestDetailFixture;

    await setupReadyToPost(
      allRoutes([
        issueStatusRoute({ statusCode: 'CANCEL_REQUESTED' }),
        {
          match: (target) => isGet(target, APPROVAL_DETAIL_PATH),
          respond: () =>
            jsonResponse({
              ...approvalRequestDetailFixture,
              request: {
                ...request,
                approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
                statusCode: 'APPROVED',
              },
            }),
        },
      ]),
    );
    await screen.findByText(request.approvalRequestNo);

    expect(postButton()).toBeDisabled();
    expect(postButton()).toHaveAccessibleDescription(t.actionReasons.postCancelRequested);
    expect(screen.queryByText(t.progress.approvedNotPostedNote)).not.toBeInTheDocument();
  });

  it.each([
    ['REGISTERED', 1],
    ['POSTED', 0],
    ['CANCEL_REQUESTED', 0],
    ['CANCELLED', 0],
  ])('미요청 전표가 %s 이면 승인 요청 칸은 %i개다', async (statusCode, count) => {
    await setupReadyToPost(allRoutes([issueStatusRoute({ statusCode, approvalRequestId: null })]));

    expect(screen.queryAllByRole('region', { name: t.resubmit.label })).toHaveLength(count);
    expect(screen.queryAllByText(t.progress.notSubmittedDescription)).toHaveLength(count);
    expect(postButton()).toBeDisabled();
  });

  it.each([
    ['GOODS_ISSUE_DISPOSAL', 1],
    ['GOODS_ISSUE_CANCEL', 0],
  ])('승인된 결재가 %s 이면 폐기 승인 완료 표시는 %i개다', async (approvalTypeCode, count) => {
    const { request } = approvalRequestDetailFixture;

    await setupReadyToPost(
      allRoutes([
        postableDetailRoute(),
        {
          match: (target) => isGet(target, APPROVAL_DETAIL_PATH),
          respond: () =>
            jsonResponse({
              ...approvalRequestDetailFixture,
              request: { ...request, approvalTypeCode, statusCode: 'APPROVED' },
            }),
        },
      ]),
    );
    await screen.findByText(request.approvalRequestNo);

    expect(screen.queryAllByText(t.resubmit.approved)).toHaveLength(count);
    expect(postButton()).toHaveProperty('disabled', count === 0);
  });

  it('전기 전 전표에는 그 문장이 없다', async () => {
    const { user } = await setupReadyToPost();

    await user.click(postButton());

    expect(screen.queryByText(t.dialog.postAlreadyPosted)).not.toBeInTheDocument();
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
  it('결과 구획이 서버 상태 코드와 ERP 적재를 말한다', async () => {
    const { user } = await setupReadyToPost(
      allRoutes([
        postableDetailRoute(),
        postRoute({ ...goodsIssueResponseFixtures[0], statusCode: 'SAMPLE_GI_STATUS_Z' }),
      ]),
    );

    await user.click(postButton());
    await confirmPost(user);

    const pane = await screen.findByRole('region', { name: t.result.postLabel });

    expect(within(pane).getByText(t.result.postedTitle('GI-2026-950001'))).toBeVisible();
    expect(postButton()).toBeDisabled();
    expect(postButton()).toHaveAccessibleDescription(t.actionReasons.alreadyPosted);
    expect(within(pane).getByText('SAMPLE_GI_STATUS_Z')).toBeVisible();
    expect(within(pane).getByText(t.values.erpQueued)).toBeVisible();
    expect(pane.textContent ?? '').not.toContain('전송');
  });

  it('상태 코드가 전기 전과 같아도 처리했다고 말한다', async () => {
    const { user } = await setupReadyToPost();

    await user.click(postButton());
    await confirmPost(user);

    const pane = await screen.findByRole('region', { name: t.result.postLabel });

    expect(within(pane).getByText('SAMPLE_GI_STATUS_A')).toBeVisible();
    expect(within(pane).getByText(t.result.postedTitle('GI-2026-950001'))).toBeVisible();
  });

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

  it('성공 뒤 다시 부른 상세가 전기 표식을 세우고 승인 뒤 안내를 거둔다', async () => {
    fillApprovedStatusCodes();

    let posted = false;

    const { user } = await setupReadyToPost(
      allRoutes([
        {
          match: (request) => isGet(request, ISSUE_DETAIL_PATH),
          respond: () =>
            jsonResponse(
              issueDetailBody(
                posted
                  ? goodsIssueLineResponseFixtures.map((line, index) => ({
                      ...line,
                      inventoryTransactionLineId: 9541 + index,
                    }))
                  : postableIssueLines,
              ),
              { headers: { ETag: ISSUE_DETAIL_ETAG } },
            ),
        },
        {
          match: (request) => isPost(request, POST_PATH),
          respond: () => {
            posted = true;

            return jsonResponse(goodsIssueResponseFixtures[0]);
          },
        },
      ]),
    );

    const detailPane = historyDetailPane();

    expect(await within(detailPane).findByText(t.progress.approvedNotPostedNote)).toBeVisible();
    expect(within(detailPane).getAllByText(t.values.notPosted).length).toBe(
      goodsIssueLineResponseFixtures.length,
    );
    expect(within(detailPane).queryByText(t.values.posted)).not.toBeInTheDocument();

    await user.click(postButton());
    await confirmPost(user);
    await screen.findByRole('region', { name: t.result.postLabel });

    await waitFor(() => {
      expect(within(historyDetailPane()).getAllByText(t.values.posted).length).toBe(
        goodsIssueLineResponseFixtures.length,
      );
    });
    await waitFor(() => {
      expect(
        within(historyDetailPane()).queryByText(t.progress.approvedNotPostedNote),
      ).not.toBeInTheDocument();
    });
    expect(within(historyDetailPane()).queryByText(t.values.notPosted)).not.toBeInTheDocument();
  });

  it('성공 뒤 잔액이 낡은 것으로 표시된다', async () => {
    const { user, queryClient } = renderScreen(
      allRoutes([postableDetailRoute(), postRoute()]),
      '?gr=9001',
    );

    await waitForLines();
    await openTab(user, t.tabs.history);
    await waitForIssueList();
    await selectIssue(user, 'GI-2026-950001');
    await screen.findByRole('region', { name: t.post.label });

    expect(invalidatedBalanceCount(queryClient)).toBe(0);

    await user.click(postButton());
    await confirmPost(user);

    await waitFor(() => {
      expect(invalidatedBalanceCount(queryClient)).toBeGreaterThan(0);
    });
  });

  it('성공 뒤 주소가 그대로다', async () => {
    const { user } = await setupReadyToPost();

    const before = currentLocation();

    await user.click(postButton());
    await confirmPost(user);

    await screen.findByRole('region', { name: t.result.postLabel });

    expect(currentLocation()).toBe(before);
  });
});

describe('DisposalIssueScreen — 처리 전송 중 잠금', () => {
  it('보내는 동안 버튼·목록·탭이 잠긴다', async () => {
    const { user, release } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), postRoute()]),
      `${HISTORY_SEARCH}&gi=9501`,
      '',
      [POST_PATH],
    );

    await user.click(postButton());
    await confirmPost(user);

    await waitFor(() => {
      expect(postButton()).toBeDisabled();
    });

    expect(postButton()).toHaveAccessibleDescription(t.actionReasons.postLocked);
    expect(screen.getByRole('button', { name: t.actions.refresh })).toBeDisabled();
    expect(
      within(screen.getByRole('group', { name: t.tabs.label })).getByRole('button', {
        name: t.tabs.disposal,
      }),
    ).toBeDisabled();

    release();
  });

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

  it('보내는 동안 이력 조건 칩의 ×를 눌러도 주소가 바뀌지 않는다', async () => {
    const { user, release } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), postRoute()]),
      `${HISTORY_SEARCH}&ist=SAMPLE_GI_STATUS_A&gi=9501`,
      '',
      [POST_PATH],
    );

    await user.click(postButton());
    await confirmPost(user);

    await waitFor(() => {
      expect(postButton()).toBeDisabled();
    });

    const before = currentLocation();
    const chipRemove = screen.getByRole('button', { name: t.historyFilters.chipRemoveStatus });

    expect(chipRemove).toBeEnabled();

    await user.click(chipRemove);

    expect(currentLocation()).toBe(before);

    release();
  });

  it('보내는 동안 탭을 눌러도 주소가 바뀌지 않는다', async () => {
    const { user, release } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), postRoute()]),
      `${HISTORY_SEARCH}&gi=9501`,
      '',
      [POST_PATH],
    );

    await user.click(postButton());
    await confirmPost(user);

    await waitFor(() => {
      expect(postButton()).toBeDisabled();
    });

    const before = currentLocation();

    await user.click(
      within(screen.getByRole('group', { name: t.tabs.label })).getByRole('button', {
        name: t.tabs.disposal,
      }),
    );

    expect(currentLocation()).toBe(before);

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

  it('탭을 옮겼다 돌아와도 처리 확인 창이 다시 뜨지 않는다', async () => {
    const { user } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), postRoute()]),
      `${HISTORY_SEARCH}&gi=9501`,
      '?gi=9501',
    );

    await user.click(postButton());

    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(currentLocation()).not.toContain('tab=history');
    });

    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(currentLocation()).toContain('tab=history');
    });
    await screen.findByRole('region', { name: t.post.label });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('전송 중 떠났다가 돌아오면 뒤늦게 온 결과가 선다', async () => {
    const { user, release } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), postRoute(), notSubmittedDetailRoute()]),
      `${HISTORY_SEARCH}&gi=9501`,
      `${HISTORY_SEARCH.slice(1)}&gi=9502`,
      [POST_PATH],
    );

    await user.click(postButton());
    await confirmPost(user);
    await waitFor(() => {
      expect(postButton()).toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: '주소 이동' }));
    await screen.findByText(t.resubmit.lead);

    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    await waitFor(() => {
      expect(currentLocation()).toContain('gi=9501');
    });

    release();

    expect(await screen.findByRole('region', { name: t.result.postLabel })).toBeVisible();
  });

  it('다른 품의를 고르면 처리 결과가 사라진다', async () => {
    const { user } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), postRoute(), notSubmittedDetailRoute()]),
    );

    await user.click(postButton());
    await confirmPost(user);
    await screen.findByRole('region', { name: t.result.postLabel });

    await selectIssue(user, 'GI-2026-950002');

    await waitFor(() => {
      expect(screen.queryByRole('region', { name: t.result.postLabel })).not.toBeInTheDocument();
    });
  });
});

describe('DisposalIssueScreen — 처리 실패의 갈래', () => {
  it('400의 서버 문구가 배너에 그대로 선다', async () => {
    const { user } = await setupReadyToPost(
      allRoutes([
        postableDetailRoute(),
        failingPostRoute(400, {
          errors: [
            { scope: 'screen', code: 'STATE_LOCKED', message: '승인이 끝나야 처리할 수 있습니다.' },
          ],
        }),
      ]),
    );

    await user.click(postButton());
    await confirmPost(user);

    expect(await screen.findByText('승인이 끝나야 처리할 수 있습니다.')).toBeVisible();
    expect(screen.queryByRole('region', { name: t.result.postLabel })).not.toBeInTheDocument();
  });

  it('403은 권한 없음으로 갈린다', async () => {
    const { user } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), failingPostRoute(403)]),
    );

    await user.click(postButton());
    await confirmPost(user);

    expect(await screen.findByText(messages.httpError.forbidden)).toBeVisible();
    expect(screen.queryByText(t.notes.postRecheck)).not.toBeInTheDocument();
  });

  it('네트워크 끊김에만 확인 불가 안내가 붙는다', async () => {
    const { user } = await setupReadyToPost(
      allRoutes([
        postableDetailRoute(),
        {
          match: (request) => isPost(request, POST_PATH),
          respond: () => {
            throw new TypeError('Failed to fetch');
          },
        },
      ]),
    );

    await user.click(postButton());
    await confirmPost(user);

    expect(await screen.findByText(t.notes.postRecheck)).toBeVisible();
  });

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

  it('실패 뒤에도 처리 버튼이 다시 열린다', async () => {
    const { user } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), failingPostRoute(403)]),
    );

    await user.click(postButton());
    await confirmPost(user);
    await screen.findByText(messages.httpError.forbidden);

    expect(postButton()).toBeEnabled();
  });
});

describe('DisposalIssueScreen — 처리 배너의 매임', () => {
  it('다른 품의를 고르면 처리 실패 배너가 사라진다', async () => {
    const { user } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), failingPostRoute(403), notSubmittedDetailRoute()]),
    );

    await user.click(postButton());
    await confirmPost(user);
    await screen.findByText(messages.httpError.forbidden);

    await selectIssue(user, 'GI-2026-950002');

    await waitFor(() => {
      expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();
    });
  });

  it('입고 전표를 바꿔도 처리 실패 배너가 남는다', async () => {
    const { user } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), failingPostRoute(403)]),
      `?gr=9001&${HISTORY_SEARCH.slice(1)}&gi=9501`,
    );

    await user.click(postButton());
    await confirmPost(user);
    await screen.findByText(messages.httpError.forbidden);

    await openTab(user, t.tabs.disposal);
    await waitForLines();
    await selectReceipt(user, 'GR-2026-900002');
    await openTab(user, t.tabs.history);

    expect(screen.getByText(messages.httpError.forbidden)).toBeInTheDocument();
  });

  it('보내는 동안 주소로 품의를 바꾸면 뒤늦게 온 실패가 서지 않는다', async () => {
    const { user, release } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), failingPostRoute(403), notSubmittedDetailRoute()]),
      `${HISTORY_SEARCH}&gi=9501`,
      `${HISTORY_SEARCH.slice(1)}&gi=9502`,
      [POST_PATH],
    );

    await user.click(postButton());
    await confirmPost(user);

    await waitFor(() => {
      expect(postButton()).toBeDisabled();
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    release();

    await screen.findByText(t.resubmit.lead);

    await waitFor(() => {
      expect(postButton()).toHaveAccessibleDescription(t.actionReasons.postNeedsSubmission);
    });
    expect(screen.queryByText(messages.httpError.forbidden)).not.toBeInTheDocument();
  });

  it('보내는 동안 주소로 품의를 바꾸면 뒤늦게 온 결과가 서지 않는다', async () => {
    const { user, release } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), postRoute(), notSubmittedDetailRoute()]),
      `${HISTORY_SEARCH}&gi=9501`,
      `${HISTORY_SEARCH.slice(1)}&gi=9502`,
      [POST_PATH],
    );

    await user.click(postButton());
    await confirmPost(user);

    await waitFor(() => {
      expect(postButton()).toBeDisabled();
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    release();

    await screen.findByText(t.resubmit.lead);

    await waitFor(() => {
      expect(postButton()).toHaveAccessibleDescription(t.actionReasons.postNeedsSubmission);
    });
    expect(screen.queryByRole('region', { name: t.result.postLabel })).not.toBeInTheDocument();
  });

  it('다시 조회로 응답이 도착해도 처리 실패 배너가 남는다', async () => {
    const { user } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), failingPostRoute(403), changingApprovalRoute()]),
    );

    await user.click(postButton());
    await confirmPost(user);
    await screen.findByText(messages.httpError.forbidden);

    await refresh(user);

    await screen.findByText('SAMPLE_AP_STATUS_2');

    expect(screen.getByText(messages.httpError.forbidden)).toBeInTheDocument();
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

describe('DisposalIssueScreen — 승인 조회가 실패해도', () => {
  it('처리 버튼이 그대로 열려 있고 창이 그 사실을 적는다', async () => {
    const { user } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), postRoute(), failingApprovalRoute(403)]),
    );

    await screen.findByText(t.progress.forbiddenTitle);

    expect(postButton()).toBeEnabled();

    await user.click(postButton());

    const dialog = screen.getByRole('dialog');

    expect(within(dialog).getByText(t.dialog.postProgressUnread)).toBeVisible();
    expect(within(dialog).queryByText(t.dialog.postReasonFirstLine)).not.toBeInTheDocument();
  });

  it('자리표시가 채워져 있어도 진행을 못 읽었으면 잠기지 않는다', async () => {
    fillApprovedStatusCodes();

    await setupReadyToPost(
      allRoutes([postableDetailRoute(), postRoute(), failingApprovalRoute(404)]),
    );

    await screen.findByText(t.progress.notFoundTitle);

    expect(postButton()).toBeEnabled();
  });

  it('처리한 뒤 승인 조회가 실패해도 결과가 남는다', async () => {
    const { user } = await setupReadyToPost(
      allRoutes([postableDetailRoute(), postRoute(), failingApprovalRoute(403)]),
    );

    await user.click(postButton());
    await confirmPost(user);

    expect(await screen.findByRole('region', { name: t.result.postLabel })).toBeVisible();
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

  it('선택지 조회가 실패하면 칸의 안내와 트리거가 함께 실패를 말한다', async () => {
    fillFormCodeLists();
    fillPartnerRole();

    const { user } = renderScreen(allRoutes([failingPartnersRoute()]), '?gr=9001');

    await waitForLines();
    await waitFor(() => {
      expect(partnerBox()).toHaveAccessibleDescription(
        expect.stringContaining(t.form.partnerFailedNote),
      );
    });

    expect(partnerBox()).toHaveTextContent(t.form.partnerFailedPlaceholder);
    expect(partnerBox()).not.toHaveTextContent(messages.pendingCode.placeholder);
    expect(partnerBox()).toBeDisabled();

    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '10');
    await fillDisposalForm(user, '불량 판정분 폐기', false);

    expect(submitButton()).toHaveAccessibleDescription(t.actionReasons.disposalPartnerUnavailable);
  });

  it('선택지 목록이 잘리면 그 사실이 칸에 닿고 칸은 열려 있다', async () => {
    fillPartnerRole();

    renderScreen(allRoutes([truncatedPartnersRoute()]), '?gr=9001');

    await waitForLines();
    await waitFor(() => {
      expect(partnerBox()).toBeEnabled();
    });

    expect(partnerBox()).toHaveAccessibleDescription(
      expect.stringContaining(t.form.partnerTruncatedNote),
    );
    expect(partnerBox()).not.toHaveTextContent(messages.pendingCode.placeholder);
  });

  it('선택지가 0건이면 그 사실을 말하고 준비 중이라 하지 않는다', async () => {
    fillFormCodeLists();
    fillPartnerRole();

    const { user } = renderScreen(allRoutes([emptyPartnersRoute()]), '?gr=9001');

    await waitForLines();
    await waitFor(() => {
      expect(partnerBox()).toHaveTextContent(t.form.partnerEmptyPlaceholder);
    });

    expect(partnerBox()).not.toHaveTextContent(messages.pendingCode.placeholder);

    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '10');
    await fillDisposalForm(user, '불량 판정분 폐기', false);

    expect(submitButton()).toHaveAccessibleDescription(t.actionReasons.disposalPartnerUnavailable);
    await user.click(selfDisposalCheckbox());

    expect(submitButton()).toBeEnabled();
  });

  it('역할 코드를 채우면 하나뿐인 폐기 거래처가 미리 채워져 승인 요청이 열린다', async () => {
    fillFormCodeLists();
    fillPartnerRole();

    const { user } = renderScreen(allRoutes(), '?gr=9001');

    await waitForLines();
    await user.click(lineCheckbox(1));
    await user.type(qtyInput(1), '10');
    await fillDisposalForm(user, '불량 판정분 폐기', false);

    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
    expect(screen.getByText(PARTNER_LABEL)).toBeInTheDocument();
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

  it('체크하면 화면에서도 고른 거래처가 비워진다', async () => {
    const { user } = await setupReadyWithPartner();

    expect(partnerBox()).toHaveTextContent(PARTNER_LABEL);

    await user.click(selfDisposalCheckbox());

    expect(partnerBox()).not.toHaveTextContent(PARTNER_LABEL);
    expect(partnerBox()).toBeDisabled();

    await openSubmitConfirm(user);

    const dialog = screen.getByRole('dialog');

    expect(within(dialog).getByText(t.values.selfDisposal)).toBeInTheDocument();
    expect(within(dialog).queryByText(PARTNER_LABEL)).not.toBeInTheDocument();
  });

  it('체크를 풀어도 비운 거래처가 되살아나지 않는다', async () => {
    const { user } = await setupReadyWithPartner();

    await user.click(selfDisposalCheckbox());
    await user.click(selfDisposalCheckbox());

    expect(selfDisposalCheckbox()).not.toBeChecked();
    expect(partnerBox()).toBeEnabled();
    expect(partnerBox()).not.toHaveTextContent(PARTNER_LABEL);
    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAccessibleDescription(t.actionReasons.needsDisposalDestination);
  });

  it('거래처 400의 필드 오류가 그 칸 옆에 서고 배너로 새지 않는다', async () => {
    const SAMPLE_PARTNER_ERROR = '폐기처리 역할이 없는 거래처입니다';
    const { user } = await setupReadyWithPartner(
      allRoutes([failingCreateRoute(400, fieldErrorBody('destinationId', SAMPLE_PARTNER_ERROR))]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(SAMPLE_PARTNER_ERROR);

    expect(partnerBox()).toHaveAccessibleDescription(expect.stringContaining(SAMPLE_PARTNER_ERROR));
    expect(screen.getAllByText(SAMPLE_PARTNER_ERROR)).toHaveLength(1);
  });

  it('자체 폐기로 올린 뒤 온 거래처 오류도 삼키지 않는다', async () => {
    const SAMPLE_PARTNER_ERROR = '도착지를 확인할 수 없습니다';
    const { user } = await setupReadyToSubmit(
      allRoutes([failingCreateRoute(400, fieldErrorBody('destinationId', SAMPLE_PARTNER_ERROR))]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    await screen.findByText(SAMPLE_PARTNER_ERROR);

    expect(partnerBox()).toBeDisabled();
    expect(partnerBox()).toHaveAccessibleDescription(expect.stringContaining(SAMPLE_PARTNER_ERROR));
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

  it('짝이 없는 전표는 자체 폐기라 말한다', async () => {
    await setupReadyToPost(allRoutes([notSubmittedDetailRoute()]), `${HISTORY_SEARCH}&gi=9502`);

    expect(within(postPane()).getByText(t.values.selfDisposal)).toBeInTheDocument();
  });

  it('목록 밖 거래처는 알 수 없음이라 말하고 번호를 내지 않는다', async () => {
    await setupReadyToPost(
      allRoutes([
        issueDetailRoute(
          goodsIssueLineResponseFixtures,
          goodsIssueResponseFixtures[2],
          '/logistics/goods-issues/9503',
        ),
        approvalRoute(),
      ]),
      `${HISTORY_SEARCH}&gi=9503`,
    );

    await waitFor(() => {
      expect(within(postPane()).getByText(t.values.unknown)).toBeInTheDocument();
    });

    for (const id of INTERNAL_IDS) {
      expect(within(postPane()).queryByText(new RegExp(id))).not.toBeInTheDocument();
    }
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

  it('그 사이 다른 사람이 먼저 요청했으면 알리고, 다시 불러오면 요청한 줄이 잠긴다', async () => {
    let taken = false;
    const { user } = await setupReadyToSubmit(
      allRoutes([
        {
          match: (request) => isGet(request, ISSUES_PATH) && isRequestedLotLookup(request),
          respond: () => jsonResponse(listBody(taken ? [requestedIssue] : [])),
        },
        issueDetailRoute(undefined, requestedIssue),
        requestedApprovalRoute('PENDING'),
        {
          match: (request) => isPost(request, ISSUES_PATH),
          respond: () => {
            taken = true;

            return jsonResponse(
              { conflictCause: 'user', code: 'DISPOSAL_ALREADY_REQUESTED', message: '' },
              { status: 409 },
            );
          },
        },
      ]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    expect(await screen.findByText(t.errors.alreadyRequested)).toBeInTheDocument();
    expect(screen.queryByText(messages.conflict.user)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.conflict.reloadAction }));

    await waitFor(() => {
      expect(lineCheckbox(1)).toBeDisabled();
    });
    expect(screen.queryByText(t.errors.alreadyRequested)).not.toBeInTheDocument();
  });

  it('모든 줄을 요청했으면 입력칸 대신 요청한 정보를 보이고 그 요청을 열 수 있다', async () => {
    fillFormCodeLists();
    const { user } = renderScreen(
      allRoutes([
        requestedRoute(ALL_LOTS),
        issueDetailRoute(undefined, requestedIssue),
        requestedApprovalRoute('PENDING'),
      ]),
      '?gr=9001',
    );
    await waitForLines();

    expect(await screen.findByText(t.requested.allTitle)).toBeInTheDocument();
    expect(screen.queryByLabelText(t.formFields.submitReason)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: t.actions.submitDisposal }),
    ).not.toBeInTheDocument();

    const info = await screen.findByRole('group', { name: t.requested.label('GI-2026-950099') });

    expect(await within(info).findByText(/합성 폐기 사유 첫 줄/)).toBeInTheDocument();
    expect(within(info).getAllByText('결재 대기')).toHaveLength(2);
    expect(within(info).getByText('확인용 비고')).toBeInTheDocument();
    expect(within(info).getAllByRole('listitem')).toHaveLength(
      goodsIssueLineResponseFixtures.length,
    );

    await user.click(within(info).getByRole('button', { name: t.requested.openDetail }));
    expect(currentLocation()).toContain('gi=9501');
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

  it('요청 여부를 확인하지 못하면 승인 요청을 보낼 수 없다', async () => {
    await setupReadyToSubmit(
      allRoutes([
        {
          match: (request) => isGet(request, ISSUES_PATH) && isRequestedLotLookup(request),
          respond: () => jsonResponse({ message: '' }, { status: 500 }),
        },
      ]),
    );

    expect(submitButton()).toBeDisabled();
    expect(screen.getAllByText(t.actionReasons.requestedLotsFailed).length).toBeGreaterThan(0);
  });

  it('승인 요청을 보낸 직후 그 줄이 막힌다', async () => {
    let created = false;
    const { user } = await setupReadyToSubmit(
      allRoutes([
        {
          match: (request) => isGet(request, ISSUES_PATH) && isRequestedLotLookup(request),
          respond: (request) =>
            jsonResponse(
              listBody(
                created && new URL(request.url).searchParams.get('lotId') === '9601'
                  ? [requestedIssue]
                  : [],
              ),
            ),
        },
        requestedApprovalRoute('PENDING'),
        {
          match: (request) => {
            if (isPost(request, ISSUES_PATH)) created = true;

            return false;
          },
          respond: () => jsonResponse({}),
        },
        ...chainRoutes(),
      ]),
    );

    await openSubmitConfirm(user);
    await confirmSubmit(user);

    expect(
      await within(resultPane()).findByText(t.result.submittedTitle('GI-2026-950004')),
    ).toBeVisible();
    await waitFor(() => {
      expect(lineCheckbox(1)).toBeDisabled();
      expect(lineCheckbox(2)).toBeEnabled();
    });

    expect(screen.getByLabelText(t.formFields.issueType)).toHaveTextContent(
      SAMPLE_FORM_CODES.issueType,
    );
    expect(screen.getByLabelText(t.formFields.sourceDocumentType)).toHaveTextContent(
      SAMPLE_FORM_CODES.sourceDocumentType,
    );
    expect(screen.getByLabelText(t.formFields.issuedDate)).not.toHaveTextContent(
      messages.common.selectDate,
    );
    expect(screen.getByLabelText(t.formFields.submitReason)).toHaveValue('');
  });
});
