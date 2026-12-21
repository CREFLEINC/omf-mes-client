import { messages } from '@omf-mes/i18n';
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
    <>
      <DocumentProgressScreen />
      <LocationProbe />
      <SearchProbe to={navigateTo} />
      <BackProbe />
    </>,
    { fetch, route: `${ROUTE}${search}` },
  );

  return { requests, release, user: userEvent.setup() };
};

const withoutStatusOptions = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter(
    (request) =>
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

  it('빈 표가 아니라 「선택지 준비 중」 안내가 선다', () => {
    renderScreen([]);

    expect(screen.getByText(t.empty.typesPendingTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
  });

  it('조건 줄은 그대로 서 있다', () => {
    renderScreen([]);

    expect(screen.getByLabelText(t.fields.documentType)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: messages.common.search })).toBeEnabled();
  });

  it('쪽 이동이 서지 않는다', () => {
    renderScreen([]);

    expect(screen.queryByRole('navigation', { name: t.pageNav.label })).not.toBeInTheDocument();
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

  it('오른쪽 구획이 비어 있다', () => {
    renderScreen([]);

    expect(screen.getByRole('region', { name: t.panes.detail })).toBeEmptyDOMElement();
    expect(screen.queryByText(t.empty.noSelectionTitle)).not.toBeInTheDocument();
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

  it('유형 표에 막힌 줄이 있어도 조건 줄에 안내문을 달지 않는다', () => {
    fillDocumentTypes();
    renderScreen([listRoute()]);

    expect(
      screen.queryByText(/합성 유형 다: 이 유형에는 상태 컬럼이 없어/),
    ).not.toBeInTheDocument();
  });

  it('막힌 줄이 없으면 그 안내가 서지 않는다', () => {
    documentTypes.push({
      code: SELECTABLE_TYPE,
      label: '합성 유형 가',
      cancelResource: null,
      disabledReason: null,
    });
    renderScreen([listRoute()]);

    expect(screen.queryByText(/고를 수 없는 유형이 있습니다/)).not.toBeInTheDocument();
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

  it('이름을 못 받아도 목록은 코드로 나온다', async () => {
    fillDocumentTypes();
    renderScreen([listRoute()], `?ty=${SELECTABLE_TYPE}`);

    expect((await screen.findAllByText('SYN_STATUS_A')).length).toBeGreaterThan(0);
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

  it('검색어가 실리고 옛 번호 조건은 실리지 않는다', async () => {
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
    expect(query.has('warehouseId')).toBe(false);
    expect(query.get('q')).toBe('SYN-GR');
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

describe('목록이 그려진다', () => {
  it('불러오는 동안 로딩 표시가 선다', async () => {
    fillDocumentTypes();
    renderScreen([listRoute()], `?ty=${SELECTABLE_TYPE}`);

    expect(screen.getByRole('status', { name: t.loading.list })).toBeInTheDocument();

    expect(
      await screen.findByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0001') }),
    ).toBeInTheDocument();
  });

  it('후속 건수와 취소 가능 여부가 목록 열에서 보인다', async () => {
    fillDocumentTypes();
    renderScreen([listRoute()], `?ty=${SELECTABLE_TYPE}`);

    expect(
      await screen.findByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0002') }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('cell', { name: 'N' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('cell', { name: 'Y' }).length).toBeGreaterThan(0);
  });

  it('0건이면 빈 상태 문구가 보인다', async () => {
    fillDocumentTypes();
    renderScreen([listRoute([])], `?ty=${SELECTABLE_TYPE}`);

    expect(await screen.findByText(t.empty.noResultTitle)).toBeInTheDocument();
  });

  it('내부 식별자가 화면에 나오지 않는다', async () => {
    fillDocumentTypes();
    renderScreen([listRoute()], `?ty=${SELECTABLE_TYPE}`);

    expect(
      await screen.findByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0001') }),
    ).toBeInTheDocument();
    expect(screen.queryByText('9001')).not.toBeInTheDocument();
    expect(screen.queryByText('9501')).not.toBeInTheDocument();
    expect(screen.queryByText('SYN-SCREEN-01')).not.toBeInTheDocument();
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

  it('총 건수가 보인다', async () => {
    fillDocumentTypes();
    renderScreen([listRoute(documentProgressFixtures, { total: 120 })], `?ty=${SELECTABLE_TYPE}`);

    expect(await screen.findByText(messages.screenPatterns.pageNav.total(120))).toBeInTheDocument();
  });

  it('조건이 바뀌면 첫 쪽으로 되돌린다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(
      [listRoute(documentProgressFixtures, { total: 120 })],
      `?ty=${SELECTABLE_TYPE}&page=2`,
    );

    expect(
      await screen.findByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0001') }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(t.fields.q), 'SYN-GR');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(locationOf()).not.toContain('page=');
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

  it('요약이 목록 행이 아니라 상세 응답의 값을 보인다', async () => {
    fillDocumentTypes();
    renderScreen(
      [
        listRoute([documentProgress({ statusCode: 'SYN_STATUS_LIST' })]),
        detailRoute(
          documentProgressDetail({
            progress: documentProgress({ statusCode: 'SYN_STATUS_DETAIL' }),
          }),
        ),
      ],
      `?ty=${SELECTABLE_TYPE}&sel=9001`,
    );

    const summary = await screen.findByRole('group', {
      name: t.detail.summary('SYN-GR-2026-0001'),
    });

    expect(within(summary).getByText('SYN_STATUS_DETAIL')).toBeInTheDocument();
    expect(within(summary).queryByText('SYN_STATUS_LIST')).not.toBeInTheDocument();
  });

  it('처리 경과와 후속 목록이 함께 선다', async () => {
    fillDocumentTypes();
    renderScreen([listRoute(), detailRoute()], `?ty=${SELECTABLE_TYPE}&sel=9001`);

    expect(await screen.findByRole('table', { name: t.steps.caption })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: t.successors.caption })).toBeInTheDocument();
    expect(screen.getByText(t.ledger.pair('SYN-TX-9001', '2026-08-06'))).toBeInTheDocument();
  });

  it('고르기 전에는 고르라고 안내한다', async () => {
    fillDocumentTypes();
    renderScreen([listRoute()], `?ty=${SELECTABLE_TYPE}`);

    expect(await screen.findByText(t.empty.noSelectionTitle)).toBeInTheDocument();
  });

  it('고른 줄을 다시 누르면 선택이 풀린다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen([listRoute(), detailRoute()], `?ty=${SELECTABLE_TYPE}&sel=9001`);

    expect(await screen.findByRole('table', { name: t.steps.caption })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0001') }));

    expect(locationOf()).not.toContain('sel=');
    expect(await screen.findByText(t.empty.noSelectionTitle)).toBeInTheDocument();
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

  it('조건을 바꿔 조회하면 고른 문서가 풀린다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen([listRoute(), detailRoute()], `?ty=${SELECTABLE_TYPE}&sel=9001`);

    expect(await screen.findByRole('table', { name: t.steps.caption })).toBeInTheDocument();

    await user.type(screen.getByLabelText(t.fields.q), 'SYN-GR');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(locationOf()).not.toContain('sel=');
    });
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();
  });

  it('쪽을 옮기면 고른 문서가 풀린다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(
      [listRoute(documentProgressFixtures, { total: 120 }), detailRoute()],
      `?ty=${SELECTABLE_TYPE}&sel=9001`,
    );

    expect(await screen.findByRole('table', { name: t.steps.caption })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.nextPage }));

    await waitFor(() => {
      expect(locationOf()).toContain('page=2');
    });
    expect(locationOf()).not.toContain('sel=');
  });

  it('열기 손잡이가 없다', async () => {
    fillDocumentTypes();
    renderScreen([listRoute(), detailRoute()], `?ty=${SELECTABLE_TYPE}&sel=9001`);

    expect(await screen.findByRole('table', { name: t.successors.caption })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.openDocument })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: t.successors.open })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: t.actions.openSuccessor('SYN-GI-2026-0101') }),
    ).not.toBeInTheDocument();
  });

  it('표를 채우면 열기가 서고 눌렀을 때 그 주소로 옮겨 간다', async () => {
    fillDocumentTypes();
    screenRoutes['SYN-SCREEN-01'] = '/logistics/synthetic-document';
    const { user } = renderScreen([listRoute(), detailRoute()], `?ty=${SELECTABLE_TYPE}&sel=9001`);

    await user.click(await screen.findByRole('button', { name: t.actions.openDocument }));

    await waitFor(() => {
      expect(locationOf()).toBe('/logistics/synthetic-document');
    });
  });

  it('유형을 바꿔 같은 번호를 고르면 그 유형의 상세가 보인다', async () => {
    fillDocumentTypes();
    const otherType = 'GOODS_ISSUE';
    const { user } = renderScreen(
      [
        listRoute(),
        detailRoute(),
        detailRoute(
          documentProgressDetail({
            progress: documentProgress({
              documentTypeCode: otherType,
              statusCode: 'SYN_STATUS_OTHER_TYPE',
            }),
          }),
          detailPathOf(otherType, 9001),
        ),
      ],
      `?ty=${SELECTABLE_TYPE}&sel=9001`,
      `ty=${otherType}&sel=9001`,
    );

    const summary = await screen.findByRole('group', {
      name: t.detail.summary('SYN-GR-2026-0001'),
    });

    expect(within(summary).getByText('SYN_STATUS_DETAIL')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(screen.getByText('SYN_STATUS_OTHER_TYPE')).toBeInTheDocument();
    });
  });
});

describe('상세 조회가 실패하면', () => {
  it('「불러오는 중」이 아니라 실패 표시가 보인다', async () => {
    fillDocumentTypes();
    renderScreen([listRoute(), failingDetailRoute(500)], `?ty=${SELECTABLE_TYPE}&sel=9001`);

    expect(await screen.findByText('상세를 불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: t.loading.detail })).not.toBeInTheDocument();
  });

  it('목록은 그대로 남는다', async () => {
    fillDocumentTypes();
    renderScreen([listRoute(), failingDetailRoute(500)], `?ty=${SELECTABLE_TYPE}&sel=9001`);

    expect(await screen.findByText('상세를 불러오지 못했습니다')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0001') }),
    ).toBeInTheDocument();
  });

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

  it('404면 주소의 선택만 지우고 사실을 말한다', async () => {
    fillDocumentTypes();
    renderScreen(
      [listRoute(), failingDetailRoute(404)],
      `?ty=${SELECTABLE_TYPE}&q=SYN-GR&sel=9001`,
    );

    expect(await screen.findByText(t.empty.detailNotFoundTitle)).toBeInTheDocument();
    await waitFor(() => {
      expect(locationOf()).toBe(`${ROUTE}?ty=${SELECTABLE_TYPE}&q=SYN-GR`);
    });
  });

  it('404 정리가 뒤로가기 기록을 늘리지 않는다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(
      [listRoute(), failingDetailRoute(404)],
      `?ty=${SELECTABLE_TYPE}&q=SYN-GR`,
      `ty=${SELECTABLE_TYPE}&q=SYN-GR&sel=9001`,
    );

    await screen.findByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0001') });
    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    expect(await screen.findByText(t.empty.detailNotFoundTitle)).toBeInTheDocument();
    await waitFor(() => {
      expect(locationOf()).toBe(`${ROUTE}?ty=${SELECTABLE_TYPE}&q=SYN-GR`);
    });

    const mark = locationLog.length;

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(locationOf()).toBe(`${ROUTE}?ty=${SELECTABLE_TYPE}&q=SYN-GR`);
    });
    expect(locationLog.slice(mark).filter((entry) => entry.includes('sel='))).toEqual([]);
  });

  it('404 뒤 다른 문서를 고르면 없음 안내가 사라진다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(
      [
        listRoute(),
        failingDetailRoute(404),
        detailRoute(documentProgressDetail(), detailPathOf(SELECTABLE_TYPE, 9002)),
      ],
      `?ty=${SELECTABLE_TYPE}&sel=9001`,
    );

    expect(await screen.findByText(t.empty.detailNotFoundTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0002') }));

    expect(await screen.findByRole('table', { name: t.steps.caption })).toBeInTheDocument();
    expect(screen.queryByText(t.empty.detailNotFoundTitle)).not.toBeInTheDocument();
  });

  it('새 조회가 없음 안내를 거둔다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(
      [listRoute(), failingDetailRoute(404)],
      `?ty=${SELECTABLE_TYPE}&sel=9001`,
    );

    expect(await screen.findByText(t.empty.detailNotFoundTitle)).toBeInTheDocument();

    await user.type(screen.getByLabelText(t.fields.q), 'SYN-GR');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(screen.queryByText(t.empty.detailNotFoundTitle)).not.toBeInTheDocument();
    });
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();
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

  it('실패를 빈 상태로 보이지 않는다', async () => {
    fillDocumentTypes();
    renderScreen([failingListRoute(500)], `?ty=${SELECTABLE_TYPE}`);

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('덮지 않는 문서 유형(400)은 다른 문면을 낸다', async () => {
    fillDocumentTypes();
    renderScreen(
      [failingListRoute(400, { message: '지원하지 않는 유형' })],
      `?ty=${SELECTABLE_TYPE}`,
    );

    expect(await screen.findByText(t.errors.unsupportedTitle)).toBeInTheDocument();
    expect(screen.queryByText(messages.httpError.loadTitle)).not.toBeInTheDocument();
  });
});

const selectCancelTarget = `?ty=${CANCEL_TYPE}&sel=9001`;

describe('취소 리소스가 없는 유형 — C3-1', () => {
  it('취소 요청 손잡이도 사유 칸도 서지 않는다', async () => {
    fillDocumentTypes();
    renderScreen([listRoute(), detailRoute()], `?ty=${SELECTABLE_TYPE}&sel=9001`);

    await screen.findByRole('region', { name: t.cancelRequest.label });

    expect(
      within(cancelPane()).queryByRole('button', { name: t.cancelRequest.label }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText(t.cancelRequest.reason)).not.toBeInTheDocument();
    expect(screen.getByText(t.cancelRequest.unsupportedTitle)).toBeInTheDocument();
  });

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
  it('cancellable이 거짓이면 사유 칸 · 단추 없이 사유 문면만 보인다', async () => {
    fillDocumentTypes();
    renderScreen(
      cancelRoutes([
        detailRoute(
          cancelableDetail({ cancellable: false, cancelBlockedReasonCode: 'SUCCESSOR_EXISTS' }),
          CANCEL_DETAIL_PATH,
        ),
      ]),
      selectCancelTarget,
    );

    expect(
      await screen.findByText(t.cancelRequest.blocked(t.blockReasons.SUCCESSOR_EXISTS)),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(t.cancelRequest.reason)).not.toBeInTheDocument();
    expect(
      within(cancelPane()).queryByRole('button', { name: t.cancelRequest.label }),
    ).not.toBeInTheDocument();
  });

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

  it('다른 문서를 고르면 적던 사유가 따라오지 않는다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(cancelRoutes(), selectCancelTarget);

    await user.type(await screen.findByLabelText(t.cancelRequest.reason), '9001에 적던 사유');
    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0002') }));

    await waitFor(() => {
      expect(locationOf()).toContain('sel=9002');
    });

    expect(await screen.findByLabelText(t.cancelRequest.reason)).toHaveValue('');
  });

  it('사유 칸에 도움말이 없다', async () => {
    fillDocumentTypes();
    renderScreen(cancelRoutes(), selectCancelTarget);

    expect(await screen.findByLabelText(t.cancelRequest.reason)).not.toHaveAccessibleDescription(
      /다른 문서를 고르면/u,
    );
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
  it('대상 문서번호와 처리 안내를 말하고 철회 제한은 말하지 않는다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(cancelRoutes(), selectCancelTarget);

    await user.type(await screen.findByLabelText(t.cancelRequest.reason), '사유');
    await user.click(requestCancelButton());

    const dialog = await screen.findByRole('dialog', {
      name: t.cancelDialog.title(t.documentTypes[CANCEL_TYPE]),
    });

    expect(within(dialog).getByText('SYN-GR-2026-0001')).toBeInTheDocument();
    expect(within(dialog).getByText(t.cancelDialog.lead)).toBeInTheDocument();
    expect(within(dialog).queryByText(/철회할 수 없습니다/u)).not.toBeInTheDocument();
  });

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

  it('성공 안내에 승인 요청 번호가 보이지 않는다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(cancelRoutes(), selectCancelTarget);

    await submitCancel(user);

    expect(await screen.findByText(t.cancelRequest.submitted)).toBeInTheDocument();
    expect(screen.queryByText(new RegExp(String(APPROVAL_REQUEST_ID)))).not.toBeInTheDocument();
  });

  it('창이 닫히고 사유 칸이 비워진다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(cancelRoutes(), selectCancelTarget);

    await submitCancel(user);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByLabelText(t.cancelRequest.reason)).toHaveValue('');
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

  it('후속 문면이 승인을 말하지 않는다', async () => {
    await submitWith([
      failingRequestCancelRoute(400, {
        errors: [{ scope: 'screen', code: 'SUCCESSOR_EXISTS', message: '후속 문서가 있습니다' }],
      }),
    ]);

    expect(await screen.findByText(t.cancelRequest.successorBlocked)).toBeInTheDocument();
    expect(t.cancelRequest.successorBlocked).not.toContain('승인');
  });

  it('그 밖의 400은 서버 문구가 그대로 보이고 후속 문면이 서지 않는다', async () => {
    await submitWith([
      failingRequestCancelRoute(400, {
        errors: [
          { scope: 'screen', code: 'ALREADY_CANCELLED', message: '이미 취소된 문서입니다.' },
        ],
      }),
    ]);

    expect(await screen.findByText('이미 취소된 문서입니다.')).toBeInTheDocument();
    expect(screen.queryByText(t.cancelRequest.successorBlocked)).not.toBeInTheDocument();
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

  it('사유 필드 오류는 사유 칸 옆에 붙는다', async () => {
    await submitWith([
      failingRequestCancelRoute(400, {
        errors: [
          { scope: 'field', field: 'reason', code: 'TOO_SHORT', message: '사유가 짧습니다.' },
        ],
      }),
    ]);

    expect(await screen.findByText('사유가 짧습니다.')).toBeInTheDocument();

    expect(screen.getByLabelText(t.cancelRequest.reason)).toHaveAccessibleDescription(
      /사유가 짧습니다\./,
    );
  });

  it('창을 닫으면 서버 거절이 걷힌다', async () => {
    const { user } = await submitWith([
      failingRequestCancelRoute(400, {
        errors: [
          { scope: 'field', field: 'reason', code: 'TOO_SHORT', message: '사유가 짧습니다.' },
        ],
      }),
    ]);

    await screen.findByText('사유가 짧습니다.');

    await user.click(screen.getByRole('button', { name: t.cancelDialog.keepEditing }));

    expect(screen.queryByText('사유가 짧습니다.')).not.toBeInTheDocument();
    expect(screen.getByLabelText(t.cancelRequest.reason)).toBeInTheDocument();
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

  it.each([403, 404, 409])('%s에서도 창이 열린 채 배너로 이유를 말한다', async (status) => {
    await submitWith([
      failingRequestCancelRoute(status, { message: `합성 실패 ${String(status)}` }),
    ]);

    const dialog = await screen.findByRole('dialog');

    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toBeInTheDocument();
    });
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
  it('단계 노드가 응답의 번호로 그려진다', async () => {
    fillDocumentTypes();
    renderScreen(executeRoutes(), selectCancelTarget);

    await screen.findByRole('region', { name: t.approval.label });

    for (const stepNo of ['11', '12', '13']) {
      expect(await within(approvalPane()).findByText(stepNo)).toBeInTheDocument();
    }
  });

  it('승인 요청의 내부 번호가 화면에 나오지 않는다', async () => {
    fillDocumentTypes();
    renderScreen(executeRoutes(), selectCancelTarget);

    await within(await screen.findByRole('region', { name: t.approval.label })).findByText(
      'SYN-AP-2026-0001',
    );

    expect(
      screen.queryByText(new RegExp(String(CANCEL_APPROVAL_REQUEST_ID))),
    ).not.toBeInTheDocument();
  });

  it('403이면 다시 시도가 없다', async () => {
    fillDocumentTypes();
    renderScreen(executeRoutes([failingApprovalRoute(403)]), selectCancelTarget);

    await screen.findByText(t.approval.forbiddenTitle);

    expect(
      within(approvalPane()).queryByRole('button', { name: messages.common.retry }),
    ).not.toBeInTheDocument();
  });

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

  it('승인 진행이 실패해도 진행현황과 취소 축이 그대로 보인다', async () => {
    fillDocumentTypes();
    renderScreen(executeRoutes([failingApprovalRoute(500)]), selectCancelTarget);

    await screen.findByText(t.approval.loadFailedTitle);

    expect(within(approvalPane()).getByText(t.approval.loadFailedTitle)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: t.steps.caption })).toBeInTheDocument();
    expect(screen.getByLabelText(t.cancelRequest.reason)).toBeInTheDocument();
    expect(executeButton()).toBeInTheDocument();
  });

  it('결재 대기면 승인 완료 문면이 서지 않고 판정을 미룬다는 안내도 없다', async () => {
    fillDocumentTypes();
    renderScreen(
      executeRoutes([approvalRoute(approvalRequestDetail({ statusCode: 'PENDING' }))]),
      selectCancelTarget,
    );

    await within(await screen.findByRole('region', { name: t.approval.label })).findByText(
      'SYN-AP-2026-0001',
    );

    expect(screen.queryByText(t.approval.approvedNote)).not.toBeInTheDocument();
    expect(screen.queryByText(/확인하지 못했습니다/u)).not.toBeInTheDocument();
  });

  it('승인되면 승인 문면이 선다', async () => {
    fillDocumentTypes();
    renderScreen(executeRoutes(), selectCancelTarget);

    expect(await screen.findByText(t.approval.approvedNote)).toBeInTheDocument();
  });
});

describe('실행 버튼의 근거 — C4-7 · C4-8', () => {
  it('cancellable이 거짓이어도 요청이 있으면 실행 버튼이 선다', async () => {
    fillDocumentTypes();
    renderScreen(
      executeRoutes(
        [],
        requestedDetail(CANCEL_APPROVAL_REQUEST_ID, {
          cancellable: false,
          cancelBlockedReasonCode: 'CANCEL_IN_PROGRESS',
        }),
      ),
      selectCancelTarget,
    );

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });

    expect(
      within(cancelPane()).queryByRole('button', { name: t.cancelRequest.label }),
    ).not.toBeInTheDocument();
  });

  it('요청이 없으면 실행 버튼을 그리지 않는다', async () => {
    fillDocumentTypes();
    renderScreen(executeRoutes([anyApprovalRoute], cancelableDetail()), selectCancelTarget);

    await screen.findByLabelText(t.cancelRequest.reason);

    expect(screen.queryByRole('region', { name: t.executeCancel.label })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.executeCancel.label })).not.toBeInTheDocument();
  });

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

  it('승인되면 실행 버튼이 열린다', async () => {
    fillDocumentTypes();
    renderScreen(executeRoutes(), selectCancelTarget);

    await screen.findByText(t.approval.approvedNote);

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    expect(screen.queryByText(t.executeCancel.waitingApproval)).not.toBeInTheDocument();
  });

  it('승인 진행을 못 읽으면 실행 버튼이 잠긴다', async () => {
    fillDocumentTypes();
    renderScreen(executeRoutes([failingApprovalRoute(403)]), selectCancelTarget);

    await screen.findByText(t.approval.forbiddenTitle);

    expect(executeButton()).toBeDisabled();
  });

  it('취소 경로가 없는 유형에는 두 구획이 서지 않는다', async () => {
    fillDocumentTypes();
    renderScreen([listRoute(), detailRoute()], `?ty=${SELECTABLE_TYPE}&sel=9001`);

    await screen.findByText(t.cancelRequest.unsupportedTitle);

    expect(screen.queryByRole('region', { name: t.approval.label })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: t.executeCancel.label })).not.toBeInTheDocument();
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

  it('창이 고른 문서의 번호를 말한다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(executeRoutes(), selectCancelTarget);

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    await user.click(executeButton());

    const dialog = screen.getByRole('dialog', { name: t.executeDialog.title });
    expect(within(dialog).getByText('SYN-GR-2026-0001')).toBeInTheDocument();
    expect(within(dialog).getByText(t.executeDialog.question)).toBeInTheDocument();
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

  it('리소스 상세가 오기 전에는 실행 버튼이 잠긴다', async () => {
    fillDocumentTypes();
    const { release } = renderScreen(executeRoutes(), selectCancelTarget, '', [
      CANCEL_RESOURCE_PATH,
    ]);

    await screen.findByText(t.approval.approvedNote);

    expect(executeButton()).toBeDisabled();
    expect(screen.getByText(t.executeCancel.preparing)).toBeInTheDocument();

    release();

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
  });
});

describe('실행 200 — C4-12', () => {
  it('reversed가 참이면 역트랜잭션 번호와 영업일이 함께 보인다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(executeRoutes(), selectCancelTarget);

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    await confirmExecute(user);

    expect(await screen.findByText(t.executionResult.reversedTitle)).toBeInTheDocument();
    expect(screen.getByText(t.ledger.pair('SYN-TX-9501', '2026-08-07'))).toBeInTheDocument();
  });

  it('reversed가 거짓이면 다른 문면이 선다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(
      executeRoutes([
        executeCancelRoute(
          cancelResult({
            reversed: false,
            reversalTransactionNo: null,
            reversalBusinessDate: null,
          }),
        ),
      ]),
      selectCancelTarget,
    );

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    await confirmExecute(user);

    expect(await screen.findByText(t.executionResult.notReversedTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.executionResult.reversedTitle)).not.toBeInTheDocument();
  });

  it('성공하면 창이 닫히고 안내가 뜬다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(executeRoutes(), selectCancelTarget);

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    await confirmExecute(user);

    expect(await screen.findByText(t.executeCancel.executed)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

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

  it('SUCCESSOR_EXISTS면 승인이 유효하다고 말한다', async () => {
    await executeWith([failingExecuteCancelRoute(400, successorBlocked)]);

    expect(await screen.findByText(t.blockedExecution.title)).toBeInTheDocument();
  });

  it('새 요청을 다시 올리라고 권하지 않는다', async () => {
    await executeWith([failingExecuteCancelRoute(400, successorBlocked)]);

    await screen.findByText(t.blockedExecution.title);

    const text = screen.getByRole('dialog').textContent ?? '';

    for (const forbidden of ['다시 요청', '다시 올리', '재요청', '새로 요청']) {
      expect(text).not.toContain(forbidden);
    }
  });

  it('SUCCESSOR_EXISTS면 진행현황 상세를 다시 부른다', async () => {
    const { requests } = await executeWith([failingExecuteCancelRoute(400, successorBlocked)]);

    await screen.findByText(t.blockedExecution.title);

    await waitFor(() => {
      expect(requestsTo(requests, CANCEL_DETAIL_PATH).length).toBeGreaterThan(1);
    });
  });

  it('걸린 후속의 문서번호가 그 자리에 보인다', async () => {
    await executeWith([failingExecuteCancelRoute(400, successorBlocked)]);

    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByText(/SYN-GI-2026-0101/)).toBeInTheDocument();
  });

  it('그 밖의 400은 서버 문구가 그대로 보이고 승인 문면이 서지 않는다', async () => {
    await executeWith([
      failingExecuteCancelRoute(400, {
        errors: [{ scope: 'screen', code: '', message: '승인이 끝나지 않았습니다' }],
      }),
    ]);

    expect(await screen.findByText('승인이 끝나지 않았습니다')).toBeInTheDocument();
    expect(screen.queryByText(t.blockedExecution.title)).not.toBeInTheDocument();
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

  it('실패해도 창이 닫히지 않고 배너로 이유가 보인다', async () => {
    await executeWith([failingExecuteCancelRoute(403, { message: '합성 권한 오류' })]);

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: t.executeDialog.title })).toBeInTheDocument();
  });
});

describe('실행의 대상 매임과 잠금 — C4-16', () => {
  it('다른 행을 고르면 실행 결과가 따라오지 않는다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(executeRoutes(), selectCancelTarget);

    await waitFor(() => {
      expect(executeButton()).toBeEnabled();
    });
    await confirmExecute(user);

    await screen.findByText(t.executionResult.reversedTitle);

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0002') }));

    await waitFor(() => {
      expect(locationOf()).toContain('sel=9002');
    });
    expect(screen.queryByText(t.executionResult.reversedTitle)).not.toBeInTheDocument();
  });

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

const failingWithdrawCancelRoute = (status: number, body: unknown): StubRoute => ({
  match: (request) => isPost(request, WITHDRAW_CANCEL_PATH),
  respond: () => jsonResponse(body, { status }),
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
  it('취소 요청 중인 전표에는 막힘 안내 아래에 회수 버튼이 선다', async () => {
    fillDocumentTypes();
    renderScreen(withdrawRoutes(), selectCancelTarget);

    await waitFor(() => {
      expect(withdrawButton()).toBeEnabled();
    });
    expect(
      within(cancelPane()).getByText(t.cancelRequest.blocked(t.blockReasons.CANCEL_IN_PROGRESS)),
    ).toBeInTheDocument();
  });

  it('결재 번호가 없는 옛 취소 요청 전표에도 회수 버튼이 선다', async () => {
    fillDocumentTypes();
    renderScreen(
      withdrawRoutes([anyApprovalRoute], cancelRequestedDetail(null)),
      selectCancelTarget,
    );

    await waitFor(() => {
      expect(withdrawButton()).toBeEnabled();
    });
    expect(screen.queryByRole('region', { name: t.executeCancel.label })).not.toBeInTheDocument();
  });

  it('취소 요청 중이 아니면 회수 버튼이 없다', async () => {
    fillDocumentTypes();
    renderScreen(
      executeRoutes(
        [],
        requestedDetail(CANCEL_APPROVAL_REQUEST_ID, {
          statusCode: 'POSTED',
          cancellable: false,
          cancelBlockedReasonCode: 'SUCCESSOR_EXISTS',
        }),
      ),
      selectCancelTarget,
    );

    await within(await screen.findByRole('region', { name: t.cancelRequest.label })).findByText(
      t.cancelRequest.blocked(t.blockReasons.SUCCESSOR_EXISTS),
    );

    expect(
      within(cancelPane()).queryByRole('button', { name: t.withdrawCancel.label }),
    ).not.toBeInTheDocument();
  });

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

  it('실패하면 창이 닫히지 않고 서버 문구가 보인다', async () => {
    fillDocumentTypes();
    const { user } = renderScreen(
      withdrawRoutes([
        failingWithdrawCancelRoute(400, {
          message: '합성 회수 거절',
          errors: [{ code: 'STATE_LOCKED', message: '합성 회수 거절' }],
        }),
      ]),
      selectCancelTarget,
    );

    await confirmWithdraw(user);

    const dialog = screen.getByRole('dialog', { name: t.withdrawDialog.title });
    expect(await within(dialog).findByText(/합성 회수 거절/u)).toBeInTheDocument();
  });

  it('회수가 나가는 중에는 다른 행을 고를 수 없다', async () => {
    fillDocumentTypes();
    const { release, user } = renderScreen(withdrawRoutes(), selectCancelTarget, '', [
      WITHDRAW_CANCEL_PATH,
    ]);

    await confirmWithdraw(user);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.withdrawDialog.confirm })).toBeDisabled();
    });

    expect(executeButton()).toBeDisabled();

    release();

    expect(await screen.findByText(t.withdrawCancel.withdrawn)).toBeInTheDocument();
  });
});
