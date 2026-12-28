import { messages } from '@omf-mes/i18n';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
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
import { SessionProvider } from '../../patterns/session';
import { pickDateRange } from '../../test/date-picker';
import type { DocumentTypeEntry } from './document-types';
import {
  approvalRequestDetail,
  cancelResult,
  documentProgress,
  documentProgressDetail,
  documentProgressFixtures,
  documentTypeFixtures,
  toDetailResponse,
  toProgressResponse,
} from './fixtures';

const t = messages.documentProgress;

const documentTypes: DocumentTypeEntry[] = [];

vi.mock('./document-types', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./document-types')>();

  return { ...actual, DOCUMENT_TYPES: documentTypes };
});

const screenRoutes: Record<string, string> = {};

vi.mock('./screen-routes', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./screen-routes')>();

  return { ...actual, SCREEN_ROUTES: screenRoutes };
});

const { DocumentProgressScreen } = await import('./screen');

const ROUTE = '/logistics/document-progress';
const LIST_PATH = '/logistics/document-progress';

const SELECTABLE_TYPE = 'GOODS_RECEIPT';
const DISABLED_TYPE = 'INBOUND_RECEIPT';

beforeEach(() => {
  documentTypes.length = 0;
  locationLog.length = 0;

  for (const key of Object.keys(screenRoutes)) delete screenRoutes[key];
});

const fillDocumentTypes = (): void => {
  documentTypes.push(...documentTypeFixtures);
};

interface RecordedRequest {
  method: string;
  url: URL;
  headers: Headers;
  body: unknown;
  rawBody: string;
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
    const rawBody = request.method === 'GET' ? '' : await request.clone().text();

    requests.push({
      method: request.method,
      url: new URL(request.url),
      headers: new Headers(request.headers),
      body: rawBody === '' ? null : JSON.parse(rawBody),
      rawBody,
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

const isPost = (request: Request, pathname: string): boolean =>
  request.method === 'POST' && new URL(request.url).pathname === pathname;

const listBody = (
  items: unknown[],
  page: Partial<{ page: number; size: number; total: number }> = {},
) => ({
  items,
  page: { page: 1, size: 50, total: items.length, ...page },
});

const listRoute = (
  items = documentProgressFixtures,
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: () => jsonResponse(listBody(items.map(toProgressResponse), page)),
});

const failingListRoute = (status: number, body: unknown = { message: '' }): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: () => jsonResponse(body, { status }),
});

const detailPathOf = (documentTypeCode: string, documentId: number): string =>
  `${LIST_PATH}/${documentTypeCode}/${String(documentId)}`;

const DETAIL_PATH = detailPathOf(SELECTABLE_TYPE, 9001);

const detailRoute = (detail = documentProgressDetail(), pathname = DETAIL_PATH): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse(toDetailResponse(detail)),
});

const failingDetailRoute = (status: number, pathname = DETAIL_PATH): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse({ message: '상세를 불러오지 못했습니다' }, { status }),
});

const detailRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter(
    (request) => request.method === 'GET' && request.url.pathname.startsWith(`${LIST_PATH}/`),
  );

const CANCEL_TYPE = 'GOODS_ISSUE';

const CANCEL_RESOURCE_PATH = '/logistics/goods-receipts/9001';
const OTHER_CANCEL_RESOURCE_PATH = '/logistics/goods-receipts/9002';
const REQUEST_CANCEL_PATH = `${LIST_PATH}/${CANCEL_TYPE}/9001:request-cancel`;

const CANCEL_DETAIL_PATH = detailPathOf(CANCEL_TYPE, 9001);
const OTHER_CANCEL_DETAIL_PATH = detailPathOf(CANCEL_TYPE, 9002);

const CANCEL_RESOURCE_ETAG = '"token-9001"';

const cancelableRows = documentProgressFixtures.map((row) => ({
  ...row,
  documentTypeCode: CANCEL_TYPE,
}));

const cancelableDetail = (
  progress: Partial<(typeof documentProgressFixtures)[number]> = {},
  detail: Parameters<typeof documentProgressDetail>[0] = {},
) =>
  documentProgressDetail({
    progress: documentProgress({
      documentTypeCode: CANCEL_TYPE,
      statusCode: 'SYN_STATUS_DETAIL',
      ...progress,
    }),
    ...detail,
  });

const cancelResourceRoute = (
  etag = CANCEL_RESOURCE_ETAG,
  pathname = CANCEL_RESOURCE_PATH,
): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse({}, { headers: { ETag: etag } }),
});

const failingCancelResourceRoute = (status: number, message = '리소스 상세 실패'): StubRoute => ({
  match: (request) => isGet(request, CANCEL_RESOURCE_PATH),
  respond: () => jsonResponse({ message }, { status }),
});

const APPROVAL_REQUEST_ID = 9601;

const requestCancelRoute = (): StubRoute => ({
  match: (request) => isPost(request, REQUEST_CANCEL_PATH),
  respond: () => jsonResponse({ approvalRequestId: APPROVAL_REQUEST_ID }, { status: 202 }),
});

const failingRequestCancelRoute = (status: number, body: unknown): StubRoute => ({
  match: (request) => isPost(request, REQUEST_CANCEL_PATH),
  respond: () => jsonResponse(body, { status }),
});

const cancelRoutes = (overrides: StubRoute[] = []): StubRoute[] => [
  ...overrides,
  listRoute(cancelableRows),
  detailRoute(cancelableDetail(), CANCEL_DETAIL_PATH),
  detailRoute(cancelableDetail(), OTHER_CANCEL_DETAIL_PATH),
  cancelResourceRoute(),
  cancelResourceRoute('"token-9002"', OTHER_CANCEL_RESOURCE_PATH),
  requestCancelRoute(),
];

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

const writesTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.method === 'POST' && request.url.pathname === pathname);

const cancelPane = (): HTMLElement => screen.getByRole('region', { name: t.cancelRequest.label });

const requestCancelButton = (): HTMLElement =>
  within(cancelPane()).getByRole('button', { name: t.cancelRequest.label });

const locationLog: string[] = [];

const LocationProbe = () => {
  const location = useLocation();
  const current = `${location.pathname}${location.search}`;

  locationLog.push(current);

  return <output data-testid="location">{current}</output>;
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
  release: () => void;
  user: ReturnType<typeof userEvent.setup>;
} => {
  const { fetch, requests, release } = createRecordingFetch(routes, hold);

  renderWithProviders(
    <SessionProvider>
      <DocumentProgressScreen />
      <LocationProbe />
      <SearchProbe to={navigateTo} />
      <BackProbe />
    </SessionProvider>,
    { fetch, session: null, route: `${ROUTE}${search}` },
  );

  return { requests, release, user: userEvent.setup() };
};

const withoutStatusOptions = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter(
    (request) =>
      request.url.pathname !== '/mdm/warehouses' &&
      !(
        request.url.pathname === '/mdm/code-values' &&
        request.url.searchParams.get('codeGroupCode') === 'LOGISTICS_DOCUMENT_STATUS'
      ),
  );

const listRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === LIST_PATH);

const lastListQuery = (requests: RecordedRequest[]): URLSearchParams => {
  const calls = listRequests(requests);
  const last = calls[calls.length - 1];

  if (last === undefined) throw new Error('목록 요청이 한 번도 나가지 않았다');

  return last.url.searchParams;
};

const locationOf = (): string => screen.getByTestId('location').textContent ?? '';

describe('유형 자리표시가 비어 있는 동안', () => {
  it('목록 요청이 한 번도 나가지 않는다', async () => {
    const { requests, user } = renderScreen([], '', `ty=${SELECTABLE_TYPE}&page=2`);

    expect(listRequests(requests)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: messages.common.search }));
    expect(listRequests(requests)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationOf()).toContain(`ty=${SELECTABLE_TYPE}`);
    });
    expect(listRequests(requests)).toHaveLength(0);

    expect(withoutStatusOptions(requests)).toHaveLength(0);
  });

  it('주소에 고른 문서가 실려 있어도 상세를 한 번도 부르지 않는다', async () => {
    const { requests, user } = renderScreen(
      [],
      `?ty=${SELECTABLE_TYPE}&sel=9001`,
      `ty=${SELECTABLE_TYPE}&sel=9002`,
    );

    expect(withoutStatusOptions(requests)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationOf()).toContain('sel=9002');
    });

    expect(withoutStatusOptions(requests)).toHaveLength(0);
  });
});

describe('유형 표를 채우면 — 조회가 살아난다', () => {
  it('유형을 고르면 그 값이 질의에 실린다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen([listRoute()]);

    expect(listRequests(requests)).toHaveLength(0);

    await user.click(screen.getByLabelText(t.fields.documentType));
    await user.click(screen.getByRole('option', { name: '합성 유형 가' }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(listRequests(requests)).toHaveLength(1);
    });
    expect(lastListQuery(requests).get('documentTypeCode')).toBe(SELECTABLE_TYPE);
  });

  it('주소에 유형이 실려 들어와도 곧바로 조회한다', async () => {
    fillDocumentTypes();
    const { requests } = renderScreen([listRoute()], `?ty=${SELECTABLE_TYPE}`);

    await waitFor(() => {
      expect(listRequests(requests)).toHaveLength(1);
    });
  });

  it('고를 수 없는 유형이 주소에 실려도 조회하지 않는다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen([listRoute()], `?ty=${DISABLED_TYPE}`);

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(listRequests(requests)).toHaveLength(0);
    expect(screen.getByText(t.empty.noDocumentTypeTitle)).toBeInTheDocument();
  });
});

describe('코드 이름', () => {
  const codeRoute: StubRoute = {
    match: (request) => isGet(request, '/mdm/code-values'),
    respond: (request) =>
      jsonResponse(
        listBody(
          new URL(request.url).searchParams.get('codeGroupCode') === 'LOGISTICS_DOCUMENT_STATUS'
            ? [{ code: 'SYN_STATUS_A', codeName: '합성 상태 이름' }]
            : [{ code: 'SYN_SUB_A', codeName: '합성 구분 이름' }],
        ),
      ),
  };

  it('세부구분과 상태가 코드 대신 이름으로 나오고, 세부구분은 유형에 맞는 그룹에서 받는다', async () => {
    fillDocumentTypes();
    const { requests } = renderScreen([listRoute(), codeRoute], `?ty=${SELECTABLE_TYPE}`);

    expect((await screen.findAllByText('합성 상태 이름')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('합성 구분 이름').length).toBeGreaterThan(0);
    expect(screen.queryByText('SYN_STATUS_A')).not.toBeInTheDocument();
    expect(
      requests
        .filter((request) => request.url.pathname === '/mdm/code-values')
        .map((request) => request.url.searchParams.get('codeGroupCode'))
        .sort(),
    ).toEqual(['LOGISTICS_DOCUMENT_STATUS', 'RECEIPT_TYPE']);
  });
});

describe('초기화', () => {
  it('초기화가 주소의 조건을 비우고 옛 조건으로 다시 나가지 않는다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(
      [listRoute()],
      `?ty=${SELECTABLE_TYPE}&q=SYN-GR&item=9301&conly=1&page=2`,
    );

    await waitFor(() => {
      expect(listRequests(requests)).toHaveLength(1);
    });
    expect(lastListQuery(requests).get('q')).toBe('SYN-GR');

    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(locationOf()).toBe('/logistics/document-progress');
    });

    await waitFor(() => {
      expect(screen.getByText(t.empty.noDocumentTypeTitle)).toBeInTheDocument();
    });
    expect(lastListQuery(requests).get('q')).toBe('SYN-GR');
    expect(listRequests(requests)).toHaveLength(1);
  });

  it('초기화 뒤 유형을 다시 고르면 옛 조건 없이 조회한다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen([listRoute()], `?ty=${SELECTABLE_TYPE}&q=SYN-GR`);

    await waitFor(() => {
      expect(listRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: messages.common.reset }));
    await user.click(screen.getByLabelText(t.fields.documentType));
    await user.click(screen.getByRole('option', { name: '합성 유형 가' }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(listRequests(requests)).toHaveLength(2);
    });

    const query = lastListQuery(requests);

    expect(query.get('documentTypeCode')).toBe(SELECTABLE_TYPE);
    expect(query.has('q')).toBe(false);
  });
});

describe('조회 조건이 질의로 나간다', () => {
  it('취소 가능 조건을 끄면 거짓이 실린다 — 빠지지 않는다', async () => {
    fillDocumentTypes();
    const { requests } = renderScreen([listRoute()], `?ty=${SELECTABLE_TYPE}`);

    await waitFor(() => {
      expect(listRequests(requests)).toHaveLength(1);
    });

    const query = lastListQuery(requests);

    expect(query.has('cancellableOnly')).toBe(true);
    expect(query.get('cancellableOnly')).toBe('false');
  });

  it('취소 가능 조건을 켜면 참이 실린다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen([listRoute()], `?ty=${SELECTABLE_TYPE}`);

    await waitFor(() => {
      expect(listRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await user.click(screen.getByRole('checkbox', { name: t.fields.cancellableOnly }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(lastListQuery(requests).get('cancellableOnly')).toBe('true');
    });
  });

  it('접힌 「지금 취소 가능한 것만」은 칩으로 보이고 ×로 풀면 다시 조회한다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen([listRoute()], `?ty=${SELECTABLE_TYPE}&conly=1`);

    await waitFor(() => {
      expect(lastListQuery(requests).get('cancellableOnly')).toBe('true');
    });

    await user.click(screen.getByRole('button', { name: t.filters.chipRemoveCancellableOnly }));

    await waitFor(() => {
      expect(lastListQuery(requests).get('cancellableOnly')).toBe('false');
    });
    expect(locationOf()).not.toContain('conly');
  });

  it('기간을 고르면 두 값이 함께 실린다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen([listRoute()], `?ty=${SELECTABLE_TYPE}`);

    await waitFor(() => {
      expect(listRequests(requests)).toHaveLength(1);
    });

    await pickDateRange(
      user,
      screen.getByLabelText(t.fields.periodFrom),
      screen.getByLabelText(t.fields.periodTo),
      '2026-08-01',
      '2026-08-05',
    );
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      const query = lastListQuery(requests);
      expect(query.get('documentDateFrom')).toBe('2026-08-01');
      expect(query.get('documentDateTo')).toBe('2026-08-05');
    });
  });

  it('검색어와 창고가 실리고 옛 번호 조건은 실리지 않는다', async () => {
    fillDocumentTypes();
    const { requests } = renderScreen(
      [listRoute()],
      `?ty=${SELECTABLE_TYPE}&item=9301&lot=9601&wh=9701&q=SYN-GR`,
    );

    await waitFor(() => {
      expect(listRequests(requests)).toHaveLength(1);
    });

    const query = lastListQuery(requests);

    expect(query.has('itemId')).toBe(false);
    expect(query.has('lotId')).toBe(false);
    expect(query.get('warehouseId')).toBe('9701');
    expect(query.get('q')).toBe('SYN-GR');
  });

  it('엑셀 다운로드는 창고를 골라 조회한 뒤에만 누를 수 있고 조회에 쓴 조건으로 줄을 묻는다', async () => {
    fillDocumentTypes();
    const linesPath = `${LIST_PATH}/lines`;
    const warehouses: StubRoute = {
      match: (request) => isGet(request, '/mdm/warehouses'),
      respond: () =>
        jsonResponse(
          listBody([
            {
              warehouseId: 9701,
              warehouseCode: 'WH-A',
              warehouseName: '자재 창고',
              isActive: true,
              plantId: 1,
            },
          ]),
        ),
    };
    const lines: StubRoute = {
      match: (request) => isGet(request, linesPath),
      respond: () => jsonResponse({ message: '' }, { status: 500 }),
    };
    const exportButton = { name: messages.stockStatus.material.export };

    const without = renderScreen([listRoute(), warehouses], `?ty=${SELECTABLE_TYPE}`);
    await screen.findByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0001') });
    expect(screen.getByRole('button', exportButton)).toBeDisabled();
    expect(without.requests.some((request) => request.url.pathname === linesPath)).toBe(false);
    cleanup();

    const { requests, user } = renderScreen(
      [listRoute(), warehouses, lines],
      `?ty=${SELECTABLE_TYPE}&wh=9701&from=2026-12-01&page=2`,
    );
    await waitFor(() => {
      expect(screen.getByRole('button', exportButton)).toBeEnabled();
    });
    await user.click(screen.getByRole('button', exportButton));

    await waitFor(() => {
      expect(requests.some((request) => request.url.pathname === linesPath)).toBe(true);
    });
    const asked = requests.find((request) => request.url.pathname === linesPath);
    expect(Object.fromEntries(asked?.url.searchParams ?? [])).toEqual({
      documentTypeCode: SELECTABLE_TYPE,
      warehouseId: '9701',
      documentDateFrom: '2026-12-01',
      cancellableOnly: 'false',
      page: '1',
      size: '200',
    });
  });

  it('상태 자리표시가 비어 있어도 목록이 나온다', async () => {
    fillDocumentTypes();
    const { requests } = renderScreen([listRoute()], `?ty=${SELECTABLE_TYPE}`);

    await waitFor(() => {
      expect(listRequests(requests)).toHaveLength(1);
    });
    expect(lastListQuery(requests).has('statusCode')).toBe(false);
    expect(
      await screen.findByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0001') }),
    ).toBeInTheDocument();
  });
});

describe('쪽 이동', () => {
  it('쪽을 옮기면 주소와 질의가 함께 바뀐다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(
      [listRoute(documentProgressFixtures, { total: 120 })],
      `?ty=${SELECTABLE_TYPE}`,
    );

    expect(
      await screen.findByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0001') }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.nextPage }));

    await waitFor(() => {
      expect(locationOf()).toContain('page=2');
    });
    await waitFor(() => {
      expect(lastListQuery(requests).get('page')).toBe('2');
    });
  });

  it('쪽 밖에서 「첫 쪽으로」를 누르면 주소와 질의가 첫 쪽으로 돌아온다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(
      [listRoute([], { page: 5, total: 120 })],
      `?ty=${SELECTABLE_TYPE}&page=5`,
    );

    expect(await screen.findByText(t.empty.beyondLastTitle)).toBeInTheDocument();
    expect(lastListQuery(requests).get('page')).toBe('5');

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    await waitFor(() => {
      expect(locationOf()).not.toContain('page=');
    });
    await waitFor(() => {
      expect(lastListQuery(requests).has('page')).toBe(false);
    });
  });
});

describe('고른 문서의 상세', () => {
  it('행을 고르면 유형과 번호가 둘 다 실린 경로로 상세를 부른다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen([listRoute(), detailRoute()], `?ty=${SELECTABLE_TYPE}`);

    expect(
      await screen.findByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0001') }),
    ).toBeInTheDocument();
    expect(detailRequests(requests)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0001') }));

    await waitFor(() => {
      expect(detailRequests(requests)).toHaveLength(1);
    });
    expect(detailRequests(requests)[0]?.url.pathname).toBe(DETAIL_PATH);
    await waitFor(() => {
      expect(locationOf()).toContain('sel=9001');
    });
  });

  it('주소에 고른 문서가 실려 들어오면 곧바로 상세를 부른다', async () => {
    fillDocumentTypes();
    const { requests } = renderScreen(
      [listRoute(), detailRoute()],
      `?ty=${SELECTABLE_TYPE}&sel=9001`,
    );

    await waitFor(() => {
      expect(detailRequests(requests)).toHaveLength(1);
    });
    expect(detailRequests(requests)[0]?.url.pathname).toBe(DETAIL_PATH);
  });

  it('목록이 실패해도 상세는 부르고 아래 구획이 선다', async () => {
    fillDocumentTypes();
    const { requests } = renderScreen(
      [failingListRoute(500), detailRoute()],
      `?ty=${SELECTABLE_TYPE}&sel=9001`,
    );

    await waitFor(() => {
      expect(detailRequests(requests)).toHaveLength(1);
    });
    expect(await screen.findByRole('table', { name: t.steps.caption })).toBeInTheDocument();
    expect(screen.getByText(messages.httpError.loadTitle)).toBeInTheDocument();
  });

  it('문서를 골라도 보던 쪽이 그대로다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(
      [listRoute(documentProgressFixtures, { page: 2, total: 120 }), detailRoute()],
      `?ty=${SELECTABLE_TYPE}&page=2`,
    );

    expect(
      await screen.findByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0001') }),
    ).toBeInTheDocument();
    expect(lastListQuery(requests).get('page')).toBe('2');

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0001') }));

    await waitFor(() => {
      expect(locationOf()).toContain('sel=9001');
    });
    expect(locationOf()).toContain('page=2');
    expect(lastListQuery(requests).get('page')).toBe('2');
  });
});

describe('상세 조회가 실패하면', () => {
  it('다시 시도가 같은 상세를 한 번 더 부른다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(
      [listRoute(), failingDetailRoute(500)],
      `?ty=${SELECTABLE_TYPE}&sel=9001`,
    );

    expect(await screen.findByText('상세를 불러오지 못했습니다')).toBeInTheDocument();
    expect(detailRequests(requests)).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(detailRequests(requests)).toHaveLength(2);
    });
    expect(detailRequests(requests)[1]?.url.pathname).toBe(DETAIL_PATH);
  });
});

describe('조회에 실패하면', () => {
  it('배너와 「다시 시도」가 서고 다시 시도가 같은 조회를 한 번 더 부른다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(
      [failingListRoute(500, { message: '일시적인 오류입니다' })],
      `?ty=${SELECTABLE_TYPE}`,
    );

    expect(await screen.findByText('일시적인 오류입니다')).toBeInTheDocument();
    expect(listRequests(requests)).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(listRequests(requests)).toHaveLength(2);
    });
    expect(lastListQuery(requests).get('documentTypeCode')).toBe(SELECTABLE_TYPE);
  });
});

const selectCancelTarget = `?ty=${CANCEL_TYPE}&sel=9001`;

describe('취소 리소스가 없는 유형 — C3-1', () => {
  it('리소스 상세를 한 번도 부르지 않는다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(
      [
        listRoute(),
        detailRoute(),
        detailRoute(documentProgressDetail(), detailPathOf(SELECTABLE_TYPE, 9002)),
      ],
      `?ty=${SELECTABLE_TYPE}&sel=9001`,
      `ty=${SELECTABLE_TYPE}&sel=9002`,
    );

    await screen.findByText(t.cancelRequest.unsupportedTitle);
    expect(
      requests.filter((request) => request.url.pathname.startsWith('/logistics/goods-')),
    ).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationOf()).toContain('sel=9002');
    });

    expect(
      requests.filter((request) => request.url.pathname.startsWith('/logistics/goods-')),
    ).toHaveLength(0);
  });

  it('리소스가 있는 유형에서는 취소 축이 선다', async () => {
    fillDocumentTypes();
    renderScreen(cancelRoutes(), selectCancelTarget);

    expect(await screen.findByLabelText(t.cancelRequest.reason)).toBeInTheDocument();
    expect(requestCancelButton()).toBeInTheDocument();
    expect(screen.queryByText(t.cancelRequest.unsupportedTitle)).not.toBeInTheDocument();
  });
});

describe('잠금 토큰 — C3-3 · C3-9', () => {
  it('문서를 고르면 리소스 상세를 부른다', async () => {
    fillDocumentTypes();
    const { requests } = renderScreen(cancelRoutes(), selectCancelTarget);

    await waitFor(() => {
      expect(requestsTo(requests, CANCEL_RESOURCE_PATH)).toHaveLength(1);
    });
  });

  it('리소스 상세가 오기 전에는 요청 버튼이 잠긴다', async () => {
    fillDocumentTypes();
    const { requests, release, user } = renderScreen(cancelRoutes(), selectCancelTarget, '', [
      CANCEL_RESOURCE_PATH,
    ]);

    await user.type(await screen.findByLabelText(t.cancelRequest.reason), '사유');

    expect(requestsTo(requests, CANCEL_RESOURCE_PATH)).toHaveLength(1);
    expect(requestCancelButton()).toBeDisabled();
    expect(screen.getByText(t.cancelRequest.preparing)).toBeInTheDocument();

    release();

    await waitFor(() => {
      expect(requestCancelButton()).toBeEnabled();
    });
  });

  it('요청에 멱등 키와 리소스 상세가 준 If-Match가 함께 실린다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(cancelRoutes(), selectCancelTarget);

    await user.type(await screen.findByLabelText(t.cancelRequest.reason), '잘못 등록했습니다');
    await user.click(requestCancelButton());
    await user.click(screen.getByRole('button', { name: t.cancelDialog.confirm }));

    await waitFor(() => {
      expect(writesTo(requests, REQUEST_CANCEL_PATH)).toHaveLength(1);
    });

    const sent = writesTo(requests, REQUEST_CANCEL_PATH)[0];

    expect(sent?.headers.get('If-Match')).toBe(CANCEL_RESOURCE_ETAG);
    expect(sent?.headers.get('Idempotency-Key') ?? '').toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('본문이 사유 하나뿐이고 다듬은 값이 나간다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(cancelRoutes(), selectCancelTarget);

    await user.type(await screen.findByLabelText(t.cancelRequest.reason), '  수량 오류  ');
    await user.click(requestCancelButton());
    await user.click(screen.getByRole('button', { name: t.cancelDialog.confirm }));

    await waitFor(() => {
      expect(writesTo(requests, REQUEST_CANCEL_PATH)).toHaveLength(1);
    });

    expect(writesTo(requests, REQUEST_CANCEL_PATH)[0]?.body).toEqual({ reason: '수량 오류' });
  });
});

describe('리소스 상세 실패 — C3-4', () => {
  it.each([
    [403, t.cancelRequest.lockForbiddenTitle],
    [404, t.cancelRequest.lockNotFoundTitle],
    [500, t.cancelRequest.lockFailedTitle],
  ])('%s이면 취소 축만 잠기고 진행현황은 그대로 보인다', async (status, title) => {
    fillDocumentTypes();
    renderScreen(cancelRoutes([failingCancelResourceRoute(status as number)]), selectCancelTarget);

    expect(await screen.findByText(title as string)).toBeInTheDocument();
    expect(requestCancelButton()).toBeDisabled();

    expect(screen.getByRole('table', { name: t.steps.caption })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: t.successors.caption })).toBeInTheDocument();
    expect(screen.queryByText(messages.httpError.loadTitle)).not.toBeInTheDocument();
  });

  it('404의 다시 시도가 리소스 상세를 한 번 더 부른다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(
      cancelRoutes([failingCancelResourceRoute(404)]),
      selectCancelTarget,
    );

    await screen.findByText(t.cancelRequest.lockNotFoundTitle);
    expect(requestsTo(requests, CANCEL_RESOURCE_PATH)).toHaveLength(1);

    await user.click(within(cancelPane()).getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, CANCEL_RESOURCE_PATH)).toHaveLength(2);
    });
  });
});

describe('서버가 막은 문서 — C3-2', () => {
  it('막혀 있어도 리소스 상세는 부른다', async () => {
    fillDocumentTypes();
    const { requests } = renderScreen(
      cancelRoutes([
        detailRoute(
          cancelableDetail({ cancellable: false, cancelBlockedReasonCode: 'CANCEL_IN_PROGRESS' }),
          CANCEL_DETAIL_PATH,
        ),
      ]),
      selectCancelTarget,
    );

    await screen.findByText(t.cancelRequest.blocked(t.blockReasons.CANCEL_IN_PROGRESS));

    expect(requestsTo(requests, CANCEL_RESOURCE_PATH)).toHaveLength(1);
  });
});

describe('사유는 필수다 — C3-5', () => {
  it('사유가 비면 버튼이 잠겨 창이 열리지 않는다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(cancelRoutes(), selectCancelTarget);

    await waitFor(() => {
      expect(requestsTo(requests, CANCEL_RESOURCE_PATH)).toHaveLength(1);
    });
    await screen.findByLabelText(t.cancelRequest.reason);
    expect(requestCancelButton()).toBeDisabled();
    await user.click(requestCancelButton());

    expect(screen.queryByText(t.cancelRequest.reasonRequired)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writesTo(requests, REQUEST_CANCEL_PATH)).toHaveLength(0);
  });

  it('공백만인 사유도 막힌다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(cancelRoutes(), selectCancelTarget);

    await user.type(await screen.findByLabelText(t.cancelRequest.reason), '   ');
    expect(requestCancelButton()).toBeDisabled();
    await user.click(requestCancelButton());

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writesTo(requests, REQUEST_CANCEL_PATH)).toHaveLength(0);
  });

  it('사유를 치면 버튼이 열린다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(cancelRoutes(), selectCancelTarget);

    await user.type(await screen.findByLabelText(t.cancelRequest.reason), '사유');

    await waitFor(() => {
      expect(requestCancelButton()).toBeEnabled();
    });
  });
});

describe('확인 창이 뜬다 — C3-6', () => {
  it('창을 열기만 해서는 요청이 나가지 않는다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(cancelRoutes(), selectCancelTarget);

    await user.type(await screen.findByLabelText(t.cancelRequest.reason), '사유');
    await user.click(requestCancelButton());

    expect(writesTo(requests, REQUEST_CANCEL_PATH)).toHaveLength(0);
  });
});

describe('202를 받으면 — C3-10', () => {
  const submitCancel = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
    await user.type(await screen.findByLabelText(t.cancelRequest.reason), '잘못 등록했습니다');
    await user.click(requestCancelButton());
    await user.click(screen.getByRole('button', { name: t.cancelDialog.confirm }));
  };

  it('목록·진행현황 상세·리소스 상세를 다시 부른다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(cancelRoutes(), selectCancelTarget);

    await waitFor(() => {
      expect(requestsTo(requests, CANCEL_RESOURCE_PATH)).toHaveLength(1);
    });
    await screen.findByLabelText(t.cancelRequest.reason);

    const before = {
      list: listRequests(requests).length,
      detail: requestsTo(requests, CANCEL_DETAIL_PATH).length,
      resource: requestsTo(requests, CANCEL_RESOURCE_PATH).length,
    };

    await submitCancel(user);

    await waitFor(() => {
      expect(listRequests(requests).length).toBeGreaterThan(before.list);
    });
    await waitFor(() => {
      expect(requestsTo(requests, CANCEL_DETAIL_PATH).length).toBeGreaterThan(before.detail);
    });
    await waitFor(() => {
      expect(requestsTo(requests, CANCEL_RESOURCE_PATH).length).toBeGreaterThan(before.resource);
    });
  });
});

describe('400을 받으면 — C3-11 · C3-12', () => {
  const submitWith = async (routes: StubRoute[]) => {
    fillDocumentTypes();
    const rendered = renderScreen(cancelRoutes(routes), selectCancelTarget);

    await rendered.user.type(await screen.findByLabelText(t.cancelRequest.reason), '사유');
    await rendered.user.click(requestCancelButton());
    await rendered.user.click(screen.getByRole('button', { name: t.cancelDialog.confirm }));

    return rendered;
  };

  it('SUCCESSOR_EXISTS면 진행현황 상세를 다시 부른다', async () => {
    const { requests } = await submitWith([
      failingRequestCancelRoute(400, {
        errors: [{ scope: 'screen', code: 'SUCCESSOR_EXISTS', message: '후속 문서가 있습니다' }],
      }),
    ]);

    await screen.findByText(t.cancelRequest.successorBlocked);

    await waitFor(() => {
      expect(requestsTo(requests, CANCEL_DETAIL_PATH).length).toBeGreaterThan(1);
    });
  });

  it('그 밖의 400은 진행현황 상세를 다시 부르지 않는다', async () => {
    const { requests } = await submitWith([
      failingRequestCancelRoute(400, {
        errors: [{ scope: 'screen', code: 'NO_APPROVAL_ROUTE', message: '결재선이 없습니다.' }],
      }),
    ]);

    await screen.findByText('결재선이 없습니다.');

    expect(requestsTo(requests, CANCEL_DETAIL_PATH)).toHaveLength(1);
  });

  it('나가는 중 창이 닫힌 뒤 도착한 거절은 칸을 비우면 걷힌다', async () => {
    fillDocumentTypes();
    const { requests, release, user } = renderScreen(
      cancelRoutes([
        failingRequestCancelRoute(400, {
          errors: [
            { scope: 'field', field: 'reason', code: 'TOO_SHORT', message: '사유가 짧습니다.' },
          ],
        }),
      ]),
      selectCancelTarget,
      '',
      [REQUEST_CANCEL_PATH],
    );

    await user.type(await screen.findByLabelText(t.cancelRequest.reason), '짧은 사유');
    await user.click(requestCancelButton());
    await user.click(screen.getByRole('button', { name: t.cancelDialog.confirm }));

    await waitFor(() => {
      expect(writesTo(requests, REQUEST_CANCEL_PATH)).toHaveLength(1);
    });

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    release();

    expect(await screen.findByText('사유가 짧습니다.')).toBeInTheDocument();

    await user.clear(screen.getByLabelText(t.cancelRequest.reason));

    expect(requestCancelButton()).toBeDisabled();
    expect(screen.queryByText('사유가 짧습니다.')).not.toBeInTheDocument();
  });

  it('걷힌 뒤 칸을 비우면 요청 버튼이 잠긴다', async () => {
    const { user } = await submitWith([
      failingRequestCancelRoute(400, {
        errors: [
          { scope: 'field', field: 'reason', code: 'TOO_SHORT', message: '사유가 짧습니다.' },
        ],
      }),
    ]);

    await screen.findByText('사유가 짧습니다.');

    await user.click(screen.getByRole('button', { name: t.cancelDialog.keepEditing }));
    await user.clear(screen.getByLabelText(t.cancelRequest.reason));

    expect(requestCancelButton()).toBeDisabled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('나가는 중 — C3-13의 두 축', () => {
  const submitAndHold = async () => {
    fillDocumentTypes();
    const rendered = renderScreen(
      cancelRoutes(),
      selectCancelTarget,
      `ty=${CANCEL_TYPE}&sel=9002`,
      [REQUEST_CANCEL_PATH],
    );

    await rendered.user.type(await screen.findByLabelText(t.cancelRequest.reason), '사유');
    await rendered.user.click(requestCancelButton());
    await rendered.user.click(screen.getByRole('button', { name: t.cancelDialog.confirm }));

    return rendered;
  };

  it('창이 닫혀도 나가는 동안 다른 행을 고를 수 없다', async () => {
    const { requests, user } = await submitAndHold();

    await waitFor(() => {
      expect(writesTo(requests, REQUEST_CANCEL_PATH)).toHaveLength(1);
    });

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const before = requestsTo(requests, OTHER_CANCEL_DETAIL_PATH).length;
    const handle = screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0002') });

    await user.click(handle);

    expect(locationOf()).toContain('sel=9001');
    expect(requestsTo(requests, OTHER_CANCEL_DETAIL_PATH)).toHaveLength(before);
  });

  it('창이 닫혀도 나가는 동안 조건을 다시 조회할 수 없다', async () => {
    const { requests, user } = await submitAndHold();

    await waitFor(() => {
      expect(writesTo(requests, REQUEST_CANCEL_PATH)).toHaveLength(1);
    });

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const before = listRequests(requests).length;

    await user.type(screen.getByLabelText(t.fields.q), 'SYN-GR');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(locationOf()).not.toContain('q=SYN-GR');
    expect(listRequests(requests)).toHaveLength(before);
  });

  it('바깥 주소 이동으로 대상이 바뀌면 진행 표시가 따라오지 않는다', async () => {
    const { requests, user } = await submitAndHold();

    await waitFor(() => {
      expect(writesTo(requests, REQUEST_CANCEL_PATH)).toHaveLength(1);
    });

    expect(screen.getByRole('button', { name: t.cancelDialog.confirm })).toHaveAttribute(
      'aria-busy',
      'true',
    );

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationOf()).toContain('sel=9002');
    });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(requestCancelButton()).not.toHaveAttribute('aria-busy', 'true');
    });
  });

  it('창을 Escape로 닫아도 성공 후처리가 그대로 온다', async () => {
    const { requests, release } = await submitAndHold();

    await waitFor(() => {
      expect(writesTo(requests, REQUEST_CANCEL_PATH)).toHaveLength(1);
    });

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    release();

    expect(await screen.findByText(t.cancelRequest.submitted)).toBeInTheDocument();
    await waitFor(() => {
      expect(requestsTo(requests, CANCEL_RESOURCE_PATH).length).toBeGreaterThan(1);
    });
  });

  it('대상이 바뀐 뒤 도착한 사유 오류가 새 대상의 칸에 붙지 않는다', async () => {
    fillDocumentTypes();
    const { requests, release, user } = renderScreen(
      cancelRoutes([
        failingRequestCancelRoute(400, {
          errors: [
            { scope: 'field', field: 'reason', code: 'TOO_SHORT', message: '사유가 짧습니다.' },
          ],
        }),
      ]),
      selectCancelTarget,
      `ty=${CANCEL_TYPE}&sel=9002`,
      [REQUEST_CANCEL_PATH],
    );

    await user.type(await screen.findByLabelText(t.cancelRequest.reason), '사유');
    await user.click(requestCancelButton());
    await user.click(screen.getByRole('button', { name: t.cancelDialog.confirm }));

    await waitFor(() => {
      expect(writesTo(requests, REQUEST_CANCEL_PATH)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationOf()).toContain('sel=9002');
    });

    release();

    await waitFor(() => {
      expect(screen.getByLabelText(t.cancelRequest.reason)).toBeEnabled();
    });
    expect(screen.queryByText('사유가 짧습니다.')).not.toBeInTheDocument();
  });

  it('창이 닫힌 뒤 도착한 실패는 구획에 선다', async () => {
    fillDocumentTypes();
    const { requests, release, user } = renderScreen(
      cancelRoutes([failingRequestCancelRoute(500, { message: '합성 서버 오류' })]),
      selectCancelTarget,
      '',
      [REQUEST_CANCEL_PATH],
    );

    await user.type(await screen.findByLabelText(t.cancelRequest.reason), '사유');
    await user.click(requestCancelButton());
    await user.click(screen.getByRole('button', { name: t.cancelDialog.confirm }));

    await waitFor(() => {
      expect(writesTo(requests, REQUEST_CANCEL_PATH)).toHaveLength(1);
    });

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    release();

    expect(await screen.findByText('합성 서버 오류')).toBeInTheDocument();
    expect(within(cancelPane()).getByRole('alert')).toBeInTheDocument();
  });
});

const CANCEL_APPROVAL_REQUEST_ID = 9501;
const APPROVAL_PATH = `/app/approval-requests/${String(CANCEL_APPROVAL_REQUEST_ID)}`;

const EXECUTE_CANCEL_PATH = `${LIST_PATH}/${CANCEL_TYPE}/9001:cancel`;

const approvedApprovalDetail = () => approvalRequestDetail({ statusCode: 'APPROVED' });

const approvalRoute = (detail = approvedApprovalDetail()): StubRoute => ({
  match: (request) => isGet(request, APPROVAL_PATH),
  respond: () => jsonResponse(detail),
});

const failingApprovalRoute = (status: number, message = '합성 승인 조회 오류'): StubRoute => ({
  match: (request) => isGet(request, APPROVAL_PATH),
  respond: () => jsonResponse({ message }, { status }),
});

const anyApprovalRoute: StubRoute = {
  match: (request) =>
    request.method === 'GET' && new URL(request.url).pathname.startsWith('/app/approval-requests/'),
  respond: () => jsonResponse({ message: '이 주소는 나가면 안 된다' }, { status: 500 }),
};

const executeCancelRoute = (result = cancelResult()): StubRoute => ({
  match: (request) => isPost(request, EXECUTE_CANCEL_PATH),
  respond: () => jsonResponse(result),
});

const failingExecuteCancelRoute = (status: number, body: unknown): StubRoute => ({
  match: (request) => isPost(request, EXECUTE_CANCEL_PATH),
  respond: () => jsonResponse(body, { status }),
});

const requestedDetail = (
  cancelApprovalRequestId: number | null = CANCEL_APPROVAL_REQUEST_ID,
  progress: Partial<(typeof documentProgressFixtures)[number]> = {},
) => cancelableDetail(progress, { cancelApprovalRequestId });

const executeRoutes = (
  overrides: StubRoute[] = [],
  detail = requestedDetail(),
  otherDetail = detail,
): StubRoute[] => [
  ...overrides,
  listRoute(cancelableRows),
  detailRoute(detail, CANCEL_DETAIL_PATH),
  detailRoute(otherDetail, OTHER_CANCEL_DETAIL_PATH),
  cancelResourceRoute(),
  cancelResourceRoute('"token-9002"', OTHER_CANCEL_RESOURCE_PATH),
  requestCancelRoute(),
  approvalRoute(),
  executeCancelRoute(),
];

const approvalPane = (): HTMLElement => screen.getByRole('region', { name: t.approval.label });

const executePane = (): HTMLElement => screen.getByRole('region', { name: t.executeCancel.label });

const executeButton = (): HTMLElement =>
  within(executePane()).getByRole('button', { name: t.executeCancel.label });

const approvalRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname.startsWith('/app/approval-requests/'));

const confirmExecute = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(executeButton());
  await user.click(screen.getByRole('button', { name: t.executeDialog.confirm }));
};

describe('승인 진행 조회를 부르는 조건 — C4-1 · C4-2', () => {
  it('취소 요청이 없으면 승인 진행을 한 번도 부르지 않는다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(
      executeRoutes([anyApprovalRoute], cancelableDetail()),
      selectCancelTarget,
      `ty=${CANCEL_TYPE}&sel=9002`,
    );

    expect(await screen.findByLabelText(t.cancelRequest.reason)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: t.approval.label })).not.toBeInTheDocument();
    expect(approvalRequests(requests)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationOf()).toContain('sel=9002');
    });

    expect(approvalRequests(requests)).toHaveLength(0);
  });

  it.each([0, -1, 1.5])('조회할 수 없는 값(%s)이면 부르지 않고 그 사실을 말한다', async (raw) => {
    fillDocumentTypes();
    const { requests } = renderScreen(
      executeRoutes([anyApprovalRoute], requestedDetail(raw)),
      selectCancelTarget,
    );

    expect(await screen.findByText(t.approval.unusableTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.approval.notSubmittedTitle)).not.toBeInTheDocument();
    expect(approvalRequests(requests)).toHaveLength(0);

    expect(executeButton()).toBeInTheDocument();
  });

  it('쓸 수 있는 값이면 그 번호의 승인 요청을 부른다', async () => {
    fillDocumentTypes();
    const { requests } = renderScreen(executeRoutes(), selectCancelTarget);

    await waitFor(() => {
      expect(approvalRequests(requests)).toHaveLength(1);
    });

    expect(approvalRequests(requests)[0]?.url.pathname).toBe(APPROVAL_PATH);
  });
});

describe('승인 진행 구획이 선다 — C4-3 · C4-4 · C4-5 · C4-6', () => {
  it('404면 다시 시도가 승인 진행을 한 번 더 부른다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(
      executeRoutes([failingApprovalRoute(404)]),
      selectCancelTarget,
    );

    await screen.findByText(t.approval.notFoundTitle);
    const before = approvalRequests(requests).length;

    await user.click(within(approvalPane()).getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(approvalRequests(requests).length).toBeGreaterThan(before);
    });
  });
});

describe('실행 버튼의 근거 — C4-7 · C4-8', () => {
  it('결재 대기 중이면 실행 버튼이 잠기고 승인 뒤에 실행할 수 있다고 말한다', async () => {
    fillDocumentTypes();
    const { requests } = renderScreen(
      executeRoutes([approvalRoute(approvalRequestDetail({ statusCode: 'PENDING' }))]),
      selectCancelTarget,
    );

    await within(await screen.findByRole('region', { name: t.approval.label })).findByText(
      'SYN-AP-2026-0001',
    );

    expect(executeButton()).toBeDisabled();
    expect(within(executePane()).getByText(t.executeCancel.waitingApproval)).toBeInTheDocument();
    expect(writesTo(requests, EXECUTE_CANCEL_PATH)).toHaveLength(0);
  });
});

describe('실행 확인 창 — C4-9 · C4-10 · C4-11', () => {
  it('창을 열기만 해서는 실행이 나가지 않는다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(executeRoutes(), selectCancelTarget);

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    await user.click(executeButton());

    expect(screen.getByRole('dialog', { name: t.executeDialog.title })).toBeInTheDocument();
    expect(writesTo(requests, EXECUTE_CANCEL_PATH)).toHaveLength(0);
  });

  it('멱등 키와 리소스 상세가 준 If-Match가 실리고 본문이 없다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(executeRoutes(), selectCancelTarget);

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    await confirmExecute(user);

    await waitFor(() => {
      expect(writesTo(requests, EXECUTE_CANCEL_PATH)).toHaveLength(1);
    });

    const sent = writesTo(requests, EXECUTE_CANCEL_PATH)[0];

    expect(sent?.headers.get('Idempotency-Key')).not.toBeNull();
    expect(sent?.headers.get('If-Match')).toBe(CANCEL_RESOURCE_ETAG);
    expect(sent?.rawBody).toBe('');
  });
});

describe('실행 200 — C4-12', () => {
  it('목록·진행현황 상세·리소스 상세·승인 진행을 다시 부른다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(executeRoutes(), selectCancelTarget);

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });

    const before = {
      list: listRequests(requests).length,
      detail: requestsTo(requests, CANCEL_DETAIL_PATH).length,
      resource: requestsTo(requests, CANCEL_RESOURCE_PATH).length,
      approval: approvalRequests(requests).length,
    };

    await confirmExecute(user);

    await waitFor(() => {
      expect(listRequests(requests).length).toBeGreaterThan(before.list);
    });
    await waitFor(() => {
      expect(requestsTo(requests, CANCEL_DETAIL_PATH).length).toBeGreaterThan(before.detail);
    });
    await waitFor(() => {
      expect(requestsTo(requests, CANCEL_RESOURCE_PATH).length).toBeGreaterThan(before.resource);
    });
    await waitFor(() => {
      expect(approvalRequests(requests).length).toBeGreaterThan(before.approval);
    });
  });

  it('취소 요청 202도 승인 진행을 다시 부른다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(executeRoutes(), selectCancelTarget);

    await user.type(await screen.findByLabelText(t.cancelRequest.reason), '사유');
    await waitFor(() => {
      expect(requestCancelButton()).toBeEnabled();
    });

    const before = approvalRequests(requests).length;

    await user.click(requestCancelButton());
    await user.click(screen.getByRole('button', { name: t.cancelDialog.confirm }));

    await waitFor(() => {
      expect(approvalRequests(requests).length).toBeGreaterThan(before);
    });
  });
});

describe('실행 400 — C4-13 · C4-14', () => {
  const successorBlocked = {
    errors: [{ scope: 'screen', code: 'SUCCESSOR_EXISTS', message: '후속 문서가 있습니다' }],
  };

  const executeWith = async (routes: StubRoute[]) => {
    fillDocumentTypes();
    const rendered = renderScreen(executeRoutes(routes), selectCancelTarget);

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    await confirmExecute(rendered.user);

    return rendered;
  };

  it('SUCCESSOR_EXISTS면 진행현황 상세를 다시 부른다', async () => {
    const { requests } = await executeWith([failingExecuteCancelRoute(400, successorBlocked)]);

    await screen.findByText(t.blockedExecution.title);

    await waitFor(() => {
      expect(requestsTo(requests, CANCEL_DETAIL_PATH).length).toBeGreaterThan(1);
    });
  });

  it('그 밖의 400은 진행현황 상세를 다시 부르지 않는다', async () => {
    const { requests } = await executeWith([
      failingExecuteCancelRoute(400, {
        errors: [{ scope: 'screen', code: '', message: '승인이 끝나지 않았습니다' }],
      }),
    ]);

    await screen.findByText('승인이 끝나지 않았습니다');

    expect(requestsTo(requests, CANCEL_DETAIL_PATH)).toHaveLength(1);
  });
});

describe('실행의 대상 매임과 잠금 — C4-16', () => {
  it('나가는 중 대상이 바뀌면 도착한 결과가 새 대상에 서지 않는다', async () => {
    fillDocumentTypes();
    const { requests, release, user } = renderScreen(
      executeRoutes(),
      selectCancelTarget,
      `ty=${CANCEL_TYPE}&sel=9002`,
      [EXECUTE_CANCEL_PATH],
    );

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    await confirmExecute(user);

    await waitFor(() => {
      expect(writesTo(requests, EXECUTE_CANCEL_PATH)).toHaveLength(1);
    });

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationOf()).toContain('sel=9002');
    });

    release();

    expect(await screen.findByText(t.executeCancel.executed)).toBeInTheDocument();
    expect(screen.queryByText(t.executionResult.reversedTitle)).not.toBeInTheDocument();
  });

  it('나가는 중 대상이 바뀌면 도착한 실패가 새 대상의 구획에 서지 않는다', async () => {
    fillDocumentTypes();
    const { requests, release, user } = renderScreen(
      executeRoutes([failingExecuteCancelRoute(500, { message: '합성 실행 서버 오류' })]),
      selectCancelTarget,
      `ty=${CANCEL_TYPE}&sel=9002`,
      [EXECUTE_CANCEL_PATH],
    );

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    await confirmExecute(user);

    await waitFor(() => {
      expect(writesTo(requests, EXECUTE_CANCEL_PATH)).toHaveLength(1);
    });

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationOf()).toContain('sel=9002');
    });

    release();

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    expect(screen.queryByText('합성 실행 서버 오류')).not.toBeInTheDocument();
  });

  it('취소 요청이 나가는 중이어도 실행 버튼은 돌지 않는다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(executeRoutes(), selectCancelTarget, '', [
      REQUEST_CANCEL_PATH,
    ]);

    await user.type(await screen.findByLabelText(t.cancelRequest.reason), '사유');
    await waitFor(() => {
      expect(requestCancelButton()).toBeEnabled();
    });

    await user.click(requestCancelButton());
    await user.click(screen.getByRole('button', { name: t.cancelDialog.confirm }));

    await waitFor(() => {
      expect(writesTo(requests, REQUEST_CANCEL_PATH)).toHaveLength(1);
    });

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(requestCancelButton()).toHaveAttribute('aria-busy', 'true');

    expect(executeButton()).toBeDisabled();
    expect(executeButton()).not.toHaveAttribute('aria-busy');
  });

  it('실행이 나가는 중이면 실행 버튼만 돈다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(executeRoutes(), selectCancelTarget, '', [
      EXECUTE_CANCEL_PATH,
    ]);

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    await confirmExecute(user);

    await waitFor(() => {
      expect(writesTo(requests, EXECUTE_CANCEL_PATH)).toHaveLength(1);
    });

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(executeButton()).toHaveAttribute('aria-busy', 'true');
    expect(requestCancelButton()).not.toHaveAttribute('aria-busy');
  });

  it('나가는 중 대상이 바뀌면 새 대상의 실행 버튼이 돌지 않는다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(
      executeRoutes(),
      selectCancelTarget,
      `ty=${CANCEL_TYPE}&sel=9002`,
      [EXECUTE_CANCEL_PATH],
    );

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    await confirmExecute(user);

    await waitFor(() => {
      expect(writesTo(requests, EXECUTE_CANCEL_PATH)).toHaveLength(1);
    });

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(executeButton()).toHaveAttribute('aria-busy', 'true');

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationOf()).toContain('sel=9002');
    });

    await waitFor(() => {
      expect(executeButton()).not.toHaveAttribute('aria-busy');
    });
    expect(executeButton()).toBeDisabled();
  });

  it('실행이 나가는 중에는 다른 조작이 잠긴다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(executeRoutes(), selectCancelTarget, '', [
      EXECUTE_CANCEL_PATH,
    ]);

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    await user.type(screen.getByLabelText(t.cancelRequest.reason), '사유');
    await confirmExecute(user);

    await waitFor(() => {
      expect(writesTo(requests, EXECUTE_CANCEL_PATH)).toHaveLength(1);
    });

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(requestCancelButton()).toBeDisabled();
    expect(executeButton()).toBeDisabled();

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0002') }));
    expect(locationOf()).toContain('sel=9001');
  });

  it('창을 Escape로 닫아도 성공 후처리가 그대로 온다', async () => {
    fillDocumentTypes();
    const { requests, release, user } = renderScreen(executeRoutes(), selectCancelTarget, '', [
      EXECUTE_CANCEL_PATH,
    ]);

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    await confirmExecute(user);

    await waitFor(() => {
      expect(writesTo(requests, EXECUTE_CANCEL_PATH)).toHaveLength(1);
    });

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    release();

    expect(await screen.findByText(t.executeCancel.executed)).toBeInTheDocument();
    expect(await screen.findByText(t.executionResult.reversedTitle)).toBeInTheDocument();
  });

  it('창이 닫힌 뒤 도착한 실패는 실행 구획에 선다', async () => {
    fillDocumentTypes();
    const { requests, release, user } = renderScreen(
      executeRoutes([failingExecuteCancelRoute(500, { message: '합성 실행 서버 오류' })]),
      selectCancelTarget,
      '',
      [EXECUTE_CANCEL_PATH],
    );

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    await confirmExecute(user);

    await waitFor(() => {
      expect(writesTo(requests, EXECUTE_CANCEL_PATH)).toHaveLength(1);
    });

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    release();

    expect(await screen.findByText('합성 실행 서버 오류')).toBeInTheDocument();
    expect(within(executePane()).getByRole('alert')).toBeInTheDocument();
  });
});

const WITHDRAW_CANCEL_PATH = `${LIST_PATH}/${CANCEL_TYPE}/9001:withdraw-cancel`;

const withdrawCancelRoute = (): StubRoute => ({
  match: (request) => isPost(request, WITHDRAW_CANCEL_PATH),
  respond: () =>
    jsonResponse({ documentTypeCode: CANCEL_TYPE, documentId: 9001, statusCode: 'POSTED' }),
});

const cancelRequestedDetail = (
  cancelApprovalRequestId: number | null = CANCEL_APPROVAL_REQUEST_ID,
) =>
  requestedDetail(cancelApprovalRequestId, {
    statusCode: 'CANCEL_REQUESTED',
    cancellable: false,
    cancelBlockedReasonCode: 'CANCEL_IN_PROGRESS',
  });

const withdrawRoutes = (
  overrides: StubRoute[] = [],
  detail = cancelRequestedDetail(),
): StubRoute[] => [...overrides, withdrawCancelRoute(), ...executeRoutes([], detail)];

const withdrawButton = (): HTMLElement =>
  within(cancelPane()).getByRole('button', { name: t.withdrawCancel.label });

const confirmWithdraw = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await waitFor(() => {
    expect(withdrawButton()).toBeEnabled();
  });
  await user.click(withdrawButton());
  await user.click(screen.getByRole('button', { name: t.withdrawDialog.confirm }));
};

describe('취소 요청 회수', () => {
  it('창을 열기만 해서는 회수가 나가지 않고 창이 문서번호를 말한다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(withdrawRoutes(), selectCancelTarget);

    await waitFor(() => {
      expect(withdrawButton()).toBeEnabled();
    });
    await user.click(withdrawButton());

    const dialog = screen.getByRole('dialog', { name: t.withdrawDialog.title });
    expect(within(dialog).getByText('SYN-GR-2026-0001')).toBeInTheDocument();
    expect(within(dialog).getByText(t.withdrawDialog.lead)).toBeInTheDocument();
    expect(writesTo(requests, WITHDRAW_CANCEL_PATH)).toHaveLength(0);
  });

  it('멱등 키와 리소스 상세가 준 If-Match가 실리고 본문이 없다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(withdrawRoutes(), selectCancelTarget);

    await confirmWithdraw(user);

    await waitFor(() => {
      expect(writesTo(requests, WITHDRAW_CANCEL_PATH)).toHaveLength(1);
    });

    const sent = writesTo(requests, WITHDRAW_CANCEL_PATH)[0];

    expect(sent?.headers.get('Idempotency-Key')).not.toBeNull();
    expect(sent?.headers.get('If-Match')).toBe(CANCEL_RESOURCE_ETAG);
    expect(sent?.rawBody).toBe('');
  });

  it('성공하면 창이 닫히고 안내가 뜨며 상세·목록·리소스 상세를 다시 부른다', async () => {
    fillDocumentTypes();
    const { requests, user } = renderScreen(withdrawRoutes(), selectCancelTarget);

    await waitFor(() => {
      expect(withdrawButton()).toBeEnabled();
    });

    const before = {
      list: listRequests(requests).length,
      detail: requestsTo(requests, CANCEL_DETAIL_PATH).length,
      resource: requestsTo(requests, CANCEL_RESOURCE_PATH).length,
    };

    await confirmWithdraw(user);

    expect(await screen.findByText(t.withdrawCancel.withdrawn)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(listRequests(requests).length).toBeGreaterThan(before.list);
    });
    await waitFor(() => {
      expect(requestsTo(requests, CANCEL_DETAIL_PATH).length).toBeGreaterThan(before.detail);
    });
    await waitFor(() => {
      expect(requestsTo(requests, CANCEL_RESOURCE_PATH).length).toBeGreaterThan(before.resource);
    });
  });
});
