import type { ApiClient } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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
import { pickDateRange } from '../../test/date-picker';
import {
  SECOND_LINE_OF_MULTILINE_REASON,
  contradictoryMyTurnDetail,
  contradictoryNotMyTurnDetail,
  decidedDetail,
  finishedDetail,
  noScreenIdTargetDetail,
  outOfListDetail,
  requestFixtures,
  stalledDetail,
} from './fixtures';
import { requestDetailPath } from './queries';
import { ApprovalInboxScreen } from './screen';
import type { ApprovalRequestDetail } from './types';

const t = messages.approvalInbox;
const pn = messages.screenPatterns.pageNav;

const ROUTE = '/approval/inbox';
const REQUESTS_PATH = '/app/approval-requests';

interface RecordedRequest {
  method: string;
  url: URL;
  headers: Headers;
  body: unknown;
}

const createRecordingFetch = (
  routes: StubRoute[],
  hold: (request: Request) => boolean = () => false,
): { fetch: StubFetch; requests: RecordedRequest[]; release: () => void } => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch(routes);

  let release = (): void => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const fetch: StubFetch = async (request) => {
    const text = await request.clone().text();

    requests.push({
      method: request.method,
      url: new URL(request.url),
      headers: request.headers,
      body: text === '' ? undefined : (JSON.parse(text) as unknown),
    });

    if (hold(request)) await gate;

    return stub(request);
  };

  return { fetch, requests, release };
};

const isCountUrl = (url: URL): boolean =>
  url.pathname === REQUESTS_PATH && url.searchParams.has('myTurnOnly');

const isStatusCountUrl = (url: URL): boolean =>
  url.pathname === REQUESTS_PATH &&
  url.searchParams.has('statusCode') &&
  url.searchParams.get('size') === '1';

const isListUrl = (url: URL): boolean =>
  url.pathname === REQUESTS_PATH && !url.searchParams.has('myTurnOnly') && !isStatusCountUrl(url);

const isDetailPath = (pathname: string): boolean =>
  /^\/app\/approval-requests\/[^/:]+$/.test(pathname);

const isApprovePath = (pathname: string): boolean =>
  /^\/app\/approval-requests\/[^/]+:approve$/.test(pathname);
const isRejectPath = (pathname: string): boolean =>
  /^\/app\/approval-requests\/[^/]+:reject$/.test(pathname);

const listRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => isListUrl(request.url));
const countRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => isCountUrl(request.url));
const detailRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => isDetailPath(request.url.pathname));
const writeRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => request.method !== 'GET');
const approveRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => isApprovePath(request.url.pathname));
const rejectRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => isRejectPath(request.url.pathname));

const lastListQuery = (requests: RecordedRequest[]): URLSearchParams | undefined =>
  listRequests(requests).at(-1)?.url.searchParams;

const listBody = (
  items: unknown[],
  page: Partial<{ page: number; size: number; total: number }> = {},
) => ({ items, page: { page: 1, size: 20, total: items.length, ...page } });

const listRoute = (
  items: unknown[] = requestFixtures,
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isListUrl(new URL(request.url)),
  respond: () => jsonResponse(listBody(items, page)),
});

const failingListRoute = (status = 500): StubRoute => ({
  match: (request) => isListUrl(new URL(request.url)),
  respond: () => jsonResponse({ message: '' }, { status }),
});

const countRoute = (total = 0): StubRoute => ({
  match: (request) => isCountUrl(new URL(request.url)),
  respond: () => jsonResponse({ items: [], page: { page: 1, size: 1, total } }),
});

const DETAIL_ETAG = '"9"';

const detailRoute = (detail: ApprovalRequestDetail = contradictoryMyTurnDetail): StubRoute => ({
  match: (request) => isDetailPath(new URL(request.url).pathname),
  respond: () => jsonResponse(detail, { headers: { ETag: DETAIL_ETAG } }),
});

const failingDetailRoute = (status: number): StubRoute => ({
  match: (request) => isDetailPath(new URL(request.url).pathname),
  respond: () => jsonResponse({ message: '' }, { status }),
});

const statusCountRoute = (): StubRoute => ({
  match: (request) => isStatusCountUrl(new URL(request.url)),
  respond: () => jsonResponse({ items: [], page: { page: 1, size: 1, total: 2 } }),
});

const defaultRoutes = (total = 0): StubRoute[] => [
  listRoute(),
  countRoute(total),
  statusCountRoute(),
  detailRoute(),
];

const DECIDED_ETAG = '"10"';

const approveRoute = (detail: ApprovalRequestDetail = decidedDetail): StubRoute => ({
  match: (request) => isApprovePath(new URL(request.url).pathname),
  respond: () => jsonResponse(detail, { headers: { ETag: DECIDED_ETAG } }),
});

const rejectRoute = (detail: ApprovalRequestDetail = decidedDetail): StubRoute => ({
  match: (request) => isRejectPath(new URL(request.url).pathname),
  respond: () => jsonResponse(detail, { headers: { ETag: DECIDED_ETAG } }),
});

const failingApproveRoute = (status: number, body: unknown = { message: '' }): StubRoute => ({
  match: (request) => isApprovePath(new URL(request.url).pathname),
  respond: () => jsonResponse(body, { status }),
});

const offlineApproveRoute = (): StubRoute => ({
  match: (request) => isApprovePath(new URL(request.url).pathname),
  respond: () => {
    throw new TypeError('네트워크가 끊겼습니다');
  },
});

const decisionRoutes = (extra: StubRoute[] = []): StubRoute[] => [
  ...extra,
  listRoute(),
  countRoute(),
  detailRoute(),
  approveRoute(),
  rejectRoute(),
];

const detailPane = (): HTMLElement => screen.getByRole('region', { name: t.panes.detail });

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
  hold?: (request: Request) => boolean,
): {
  requests: RecordedRequest[];
  release: () => void;
  user: ReturnType<typeof userEvent.setup>;
  apiClient: ApiClient;
} => {
  const { fetch, requests, release } = createRecordingFetch(routes, hold);

  const { apiClient } = renderWithProviders(
    <>
      <ApprovalInboxScreen />
      <LocationProbe />
      <BackProbe />
      <SearchProbe to={navigateTo} />
    </>,
    { fetch, route: `${ROUTE}${search}` },
  );

  return { requests, release, user: userEvent.setup(), apiClient };
};

const currentLocation = (): string => screen.getByTestId('location').textContent ?? '';

const requestTable = (): HTMLElement => {
  const table = screen
    .getAllByRole('table')
    .find((element) => element.closest('.approval-inbox-detail-section') === null);
  if (table === undefined) throw new Error('승인 요청 목록 표가 없다');
  return table;
};

const tabFor = (label: string): HTMLElement => screen.getByRole('tab', { name: new RegExp(label) });

const waitForList = async (): Promise<void> => {
  await waitFor(() => {
    expect(within(requestTable()).getByText('SYNTH-REQ-001')).toBeInTheDocument();
  });
};

describe('첫 진입', () => {
  it('목록과 대기 건수를 한 번씩 부른다', async () => {
    const { requests } = renderScreen(defaultRoutes(3));

    await waitForList();

    await waitFor(() => {
      expect(countRequests(requests)).toHaveLength(1);
    });
    expect(listRequests(requests)).toHaveLength(1);
  });

  it('기본 탭이 「내 결재 대기」이고 계약이 그 탭이라 적은 조합을 싣는다', async () => {
    const { requests } = renderScreen(defaultRoutes());

    await waitForList();

    const query = lastListQuery(requests);

    expect(query?.get('assignedToMe')).toBe('true');
    expect(query?.get('pendingOnly')).toBe('true');
    expect(query?.get('requestedByMe')).toBeNull();
    expect(query?.get('myTurnOnly')).toBeNull();
    expect(tabFor(t.tabs.pending)).toHaveAttribute('aria-selected', 'true');
  });

  it('조건이 없으면 조건을 싣지 않는다 — 생략이 곧 「거르지 않음」이다', async () => {
    const { requests } = renderScreen(defaultRoutes());

    await waitForList();

    expect([...(lastListQuery(requests)?.keys() ?? [])].sort()).toEqual([
      'assignedToMe',
      'pendingOnly',
    ]);
  });

  it('목록 값이 화면에 보인다', async () => {
    renderScreen(defaultRoutes());

    await waitForList();

    const table = within(requestTable());

    expect(table.getByText('재고 조정')).toBeInTheDocument();
    expect(table.getAllByText('합성 상신자1').length).toBe(2);
    expect(table.getByText('2026-08-06 12:20')).toBeInTheDocument();
    expect(screen.queryByText(SECOND_LINE_OF_MULTILINE_REASON)).not.toBeInTheDocument();
  });

  it('목록이 확정된 여섯 열로만 그려진다', async () => {
    renderScreen(defaultRoutes());

    await waitForList();

    const headers = within(requestTable())
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));

    expect(headers).toEqual([
      t.fields.approvalRequestNo,
      t.fields.approvalTypeCode,
      t.fields.status,
      t.fields.requestedByName,
      t.fields.requestedAt,
      t.fields.reason,
    ]);
    expect(within(requestTable()).queryByText('합성 대상 문서 나')).not.toBeInTheDocument();
  });
});

describe('탭', () => {
  it('「내가 올린 것」으로 옮기면 축이 바뀐다', async () => {
    const { requests, user } = renderScreen(defaultRoutes());

    await waitForList();
    await user.click(tabFor(t.tabs.requested));

    await waitFor(() => {
      expect(listRequests(requests)).toHaveLength(2);
    });

    const query = lastListQuery(requests);

    expect(query?.get('requestedByMe')).toBe('true');
    expect(query?.get('assignedToMe')).toBeNull();
    expect(query?.get('pendingOnly')).toBeNull();
    expect(currentLocation()).toContain('tab=requested');
  });

  it('탭 전환이 쪽과 고른 요청을 비운다', async () => {
    const { user } = renderScreen(defaultRoutes(), '?page=3&rq=9001');

    await waitForList();
    await user.click(tabFor(t.tabs.requested));

    await waitFor(() => {
      expect(currentLocation()).toContain('tab=requested');
    });
    expect(currentLocation()).not.toContain('page=');
    expect(currentLocation()).not.toContain('rq=');
  });

  it('탭 전환 한 번에 히스토리가 한 칸만 늘어난다', async () => {
    const { user } = renderScreen(defaultRoutes(), '?page=3');

    await waitForList();
    await user.click(tabFor(t.tabs.requested));

    await waitFor(() => {
      expect(currentLocation()).toContain('tab=requested');
    });

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?page=3`);
    });
  });

  it('「전체」 탭을 그리지 않는다', async () => {
    renderScreen(defaultRoutes());

    await waitForList();

    expect(screen.getAllByRole('tab')).toHaveLength(2);
    expect(screen.queryByRole('tab', { name: new RegExp(t.tabs.all) })).not.toBeInTheDocument();
  });

  it('주소로 「전체」를 가리켜도 조건 없는 조회가 나가지 않는다', async () => {
    const { requests } = renderScreen(defaultRoutes(), '?tab=all');

    await waitForList();

    const query = lastListQuery(requests);

    expect(query?.get('assignedToMe')).toBe('true');
    expect(tabFor(t.tabs.pending)).toHaveAttribute('aria-selected', 'true');
  });

  it('탭을 옮겨도 조건은 그대로다', async () => {
    const { requests, user } = renderScreen(defaultRoutes(), '?q=SYNTH&ty=GOODS_ISSUE_DISPOSAL');

    await waitForList();
    await user.click(tabFor(t.tabs.requested));

    await waitFor(() => {
      expect(lastListQuery(requests)?.get('requestedByMe')).toBe('true');
    });

    expect(currentLocation()).toContain('q=SYNTH');
    expect(lastListQuery(requests)?.get('q')).toBe('SYNTH');
    expect(lastListQuery(requests)?.get('approvalTypeCode')).toBe('GOODS_ISSUE_DISPOSAL');
  });
});

describe('대기 건수', () => {
  it('전용 조회로 한 번만 부르고 크기를 1로 싣는다', async () => {
    const { requests } = renderScreen(defaultRoutes(3));

    await waitForList();

    await waitFor(() => {
      expect(countRequests(requests)).toHaveLength(1);
    });

    const query = countRequests(requests)[0]?.url.searchParams;

    expect(query?.get('myTurnOnly')).toBe('true');
    expect(query?.get('size')).toBe('1');
  });

  it('뱃지가 전용 조회의 전체 건수를 낸다 — 쪽 안의 행 수를 세지 않는다', async () => {
    renderScreen(defaultRoutes(7));

    await waitForList();

    expect(await screen.findByLabelText(t.tabs.pendingBadge(7))).toHaveTextContent('7');
  });

  it('0건이면 뱃지를 내지 않는다', async () => {
    renderScreen(defaultRoutes(0));

    await waitForList();

    await waitFor(() => {
      expect(screen.queryByLabelText(t.tabs.pendingBadge(0))).not.toBeInTheDocument();
    });
    expect(tabFor(t.tabs.pending)).toHaveTextContent(t.tabs.pending);
  });

  it('99를 넘으면 줄여 내되 접근 이름은 실제 수를 말한다', async () => {
    renderScreen(defaultRoutes(120));

    await waitForList();

    expect(await screen.findByLabelText(t.tabs.pendingBadge(120))).toHaveTextContent('99+');
  });

  it('탭을 옮겨도 같은 값이다 — 지금 보지 않는 곳의 대기를 알리는 것이 뱃지의 목적이다', async () => {
    const { user } = renderScreen(defaultRoutes(7));

    await waitForList();
    await user.click(tabFor(t.tabs.requested));

    expect(await screen.findByLabelText(t.tabs.pendingBadge(7))).toBeInTheDocument();
  });
});

describe('조회 조건', () => {
  it('조건이 주소와 요청에 함께 실린다', async () => {
    const { requests, user } = renderScreen(defaultRoutes());

    await waitForList();

    await user.type(screen.getByLabelText(t.fields.q), 'SYNTH-REQ-002');
    await pickDateRange(
      user,
      screen.getByLabelText(t.fields.periodFrom),
      screen.getByLabelText(t.fields.periodTo),
      '2026-07-20',
      '2026-07-25',
    );
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(listRequests(requests).length).toBeGreaterThan(1);
    });

    expect(currentLocation()).toContain('q=SYNTH-REQ-002');
    expect(currentLocation()).toContain('from=2026-07-20');

    const query = lastListQuery(requests);

    expect(query?.get('q')).toBe('SYNTH-REQ-002');
    expect(query?.get('requestedAtFrom')).toBe('2026-07-20');
    expect(query?.get('requestedAtTo')).toBe('2026-07-25');
  });

  it('주소로 들어오면 같은 조건으로 조회한다', async () => {
    const { requests } = renderScreen(
      defaultRoutes(),
      '?ty=GOODS_ISSUE_DISPOSAL&st=SAMPLE-STATUS-OPEN&q=SYNTH',
    );

    await waitForList();

    const query = lastListQuery(requests);

    expect(query?.get('approvalTypeCode')).toBe('GOODS_ISSUE_DISPOSAL');
    expect(query?.get('statusCode')).toBe('SAMPLE-STATUS-OPEN');
    expect(query?.get('q')).toBe('SYNTH');
  });

  it('조건 변경이 첫 쪽으로 되돌리고 고른 요청을 비운다', async () => {
    const { user } = renderScreen(defaultRoutes(), '?page=2&rq=9001');

    await waitForList();

    await user.type(screen.getByLabelText(t.fields.q), 'SYNTH');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(currentLocation()).toContain('q=SYNTH');
    });
    expect(currentLocation()).not.toContain('page=');
    expect(currentLocation()).not.toContain('rq=');
  });

  it('초기화가 조건을 비운다', async () => {
    const { user } = renderScreen(defaultRoutes(), '?q=SYNTH&ty=GOODS_ISSUE_DISPOSAL&page=2');

    await waitForList();
    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  it('조건을 바꾸거나 초기화해도 보고 있던 탭은 그대로다', async () => {
    const { requests, user } = renderScreen(defaultRoutes(), '?tab=requested&q=SYNTH');

    await waitForList();
    await user.type(screen.getByLabelText(t.fields.q), '-002');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(currentLocation()).toContain('q=SYNTH-002');
    });
    expect(currentLocation()).toContain('tab=requested');

    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?tab=requested`);
    });
    expect(lastListQuery(requests)?.get('requestedByMe')).toBe('true');
  });

  it('뜻이 없는 주소 값은 요청에 실리지 않는다', async () => {
    const { requests } = renderScreen(
      defaultRoutes(),
      '?page=abc&rq=xyz&from=2026-02-31&to=&q=%20%20',
    );

    await waitForList();

    const query = lastListQuery(requests);

    expect(query?.get('assignedToMe')).toBe('true');

    expect(query?.get('page')).toBeNull();
    expect(query?.get('requestedAtFrom')).toBeNull();
    expect(query?.get('requestedAtTo')).toBeNull();
    expect(query?.get('q')).toBeNull();
  });

  it('식별자가 아닌 고른 요청 번호로는 상세를 부르지 않는다', async () => {
    const { requests } = renderScreen(defaultRoutes(), '?rq=xyz');

    await waitForList();

    expect(listRequests(requests)).toHaveLength(1);
    expect(detailRequests(requests)).toHaveLength(0);
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeVisible();
  });
});

describe('쪽 이동', () => {
  it('주소의 쪽과 서버가 준 쪽이 다르면 서버 쪽으로 읽힌다', async () => {
    renderScreen(
      [listRoute(requestFixtures, { page: 1, size: 20, total: 45 }), countRoute(), detailRoute()],
      '?page=5',
    );

    await waitForList();

    expect(screen.getByText(pn.total(45))).toBeInTheDocument();
    expect(screen.getByText(pn.position(1, 3))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: pn.prev })).toBeDisabled();
  });

  it('쪽만 옮기고 고른 요청을 비운다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(requestFixtures, { total: 120 }), countRoute(), detailRoute()],
      '?q=SYNTH&rq=9001',
    );

    await waitForList();
    await user.click(screen.getByRole('button', { name: pn.next }));

    await waitFor(() => {
      expect(currentLocation()).toContain('page=2');
    });
    expect(currentLocation()).toContain('q=SYNTH');
    expect(currentLocation()).not.toContain('rq=');
    expect(lastListQuery(requests)?.get('page')).toBe('2');
  });

  it('쪽을 옮겨도 보고 있던 탭은 그대로다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(requestFixtures, { total: 120 }), countRoute(), detailRoute()],
      '?tab=requested',
    );

    await waitForList();
    await user.click(screen.getByRole('button', { name: pn.next }));

    await waitFor(() => {
      expect(currentLocation()).toContain('page=2');
    });
    expect(currentLocation()).toContain('tab=requested');
    expect(lastListQuery(requests)?.get('requestedByMe')).toBe('true');
  });

  it('쪽 크기를 고르기 전에는 크기를 싣지 않는다', async () => {
    const { requests } = renderScreen([listRoute(), countRoute(), detailRoute()]);

    await waitForList();

    expect(lastListQuery(requests)?.has('size')).toBe(false);
  });

  it('쪽 크기를 고르면 첫 쪽으로 돌아가 그 크기로 조회하고, 조건이 바뀌어도 크기는 남는다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(requestFixtures, { total: 120 }), countRoute(), detailRoute()],
      '?page=2&tab=requested',
    );

    await waitForList();
    await user.click(screen.getByRole('combobox', { name: pn.pageSize }));
    await user.click(screen.getByRole('option', { name: pn.pageSizeOption(10) }));

    await waitFor(() => {
      expect(lastListQuery(requests)?.get('size')).toBe('10');
    });
    expect(currentLocation()).toContain('size=10');
    expect(currentLocation()).not.toContain('page=');
    expect(currentLocation()).toContain('tab=requested');

    await user.click(screen.getByRole('button', { name: pn.next }));

    await waitFor(() => {
      expect(currentLocation()).toContain('page=2');
    });
    expect(currentLocation()).toContain('size=10');
    expect(lastListQuery(requests)?.get('size')).toBe('10');
  });

  it('0건이면 쪽 이동 줄을 내지 않는다', async () => {
    renderScreen([listRoute([], { total: 0 }), countRoute(), detailRoute()]);

    await screen.findByText(t.empty.noResultTitle);

    expect(screen.queryByRole('navigation', { name: pn.label })).not.toBeInTheDocument();
  });
});

describe('요청 고르기', () => {
  it('요청번호를 누르면 주소에 실리고 안내가 사라진다', async () => {
    const { user } = renderScreen(defaultRoutes());

    await waitForList();

    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();

    await user.click(within(requestTable()).getByText('SYNTH-REQ-001'));

    await waitFor(() => {
      expect(currentLocation()).toContain('rq=9001');
    });
    expect(screen.queryByText(t.empty.noSelectionTitle)).not.toBeInTheDocument();
  });

  it('같은 요청을 다시 누르면 선택이 풀린다', async () => {
    const { user } = renderScreen(defaultRoutes(), '?rq=9001');

    await waitForList();
    await user.click(within(requestTable()).getByText('SYNTH-REQ-001'));

    await waitFor(() => {
      expect(currentLocation()).not.toContain('rq=');
    });
  });

  it('고르는 것이 보이는 행을 바꾸지 않는다', async () => {
    const { requests, user } = renderScreen(defaultRoutes(), '?tab=requested&page=2&q=SYNTH');

    await waitForList();

    const before = listRequests(requests).length;

    await user.click(within(requestTable()).getByText('SYNTH-REQ-001'));

    await waitFor(() => {
      expect(currentLocation()).toContain('rq=9001');
    });
    expect(currentLocation()).toContain('page=2');
    expect(currentLocation()).toContain('tab=requested');
    expect(currentLocation()).toContain('q=SYNTH');
    expect(listRequests(requests)).toHaveLength(before);
  });

  it('고르기 전에는 상세를 부르지 않는다 — 경로를 가리지 않고 센다', async () => {
    const { requests } = renderScreen(defaultRoutes(3));

    await waitForList();
    await waitFor(() => {
      expect(countRequests(requests)).toHaveLength(1);
    });

    expect(detailRequests(requests)).toHaveLength(0);
  });

  it('고르면 그 요청의 상세를 한 번 부른다', async () => {
    const { requests, user } = renderScreen(defaultRoutes());

    await waitForList();
    await user.click(within(requestTable()).getByText('SYNTH-REQ-001'));

    await waitFor(() => {
      expect(detailRequests(requests)).toHaveLength(1);
    });
    expect(detailRequests(requests)[0]?.url.pathname).toBe('/app/approval-requests/9001');
    expect(requestDetailPath(9001)).toBe(detailRequests(requests)[0]?.url.pathname);
  });

  it('상세 200이 상세 경로에 잠금 토큰을 남긴다 — 결재가 토큰을 얻는 유일한 자리다', async () => {
    const { requests, apiClient } = renderScreen(defaultRoutes(), '?rq=9001');

    await waitFor(() => {
      expect(detailRequests(requests)).toHaveLength(1);
    });

    expect(apiClient.etags.ifMatch(requestDetailPath(9001))).toBe(DETAIL_ETAG);
  });

  it('목록·건수 응답은 토큰을 남기지 않는다 — 목록 행에서 바로 결재할 수 없는 이유다', async () => {
    const { requests, apiClient } = renderScreen(defaultRoutes(3));

    await waitForList();
    await waitFor(() => {
      expect(countRequests(requests)).toHaveLength(1);
    });

    expect(apiClient.etags.ifMatch(REQUESTS_PATH)).toBeUndefined();
  });

  it('고르기를 풀면 상세를 다시 부르지 않는다', async () => {
    const { requests, user } = renderScreen(defaultRoutes(), '?rq=9001');

    await waitForList();
    await waitFor(() => {
      expect(detailRequests(requests)).toHaveLength(1);
    });

    await user.click(within(requestTable()).getByText('SYNTH-REQ-001'));

    await waitFor(() => {
      expect(currentLocation()).not.toContain('rq=');
    });
    expect(detailRequests(requests)).toHaveLength(1);
  });

  it('다른 요청을 누르면 선택이 그쪽으로 옮겨간다 — 앞 선택이 남지 않는다', async () => {
    const { requests, user } = renderScreen(defaultRoutes(), '?rq=9001');

    await waitForList();
    await waitFor(() => {
      expect(detailRequests(requests)).toHaveLength(1);
    });

    await user.click(within(requestTable()).getByText('SYNTH-REQ-002'));

    await waitFor(() => {
      expect(currentLocation()).toContain('rq=9002');
    });
    expect(currentLocation()).not.toContain('rq=9001');

    await waitFor(() => {
      expect(detailRequests(requests)).toHaveLength(2);
    });
    expect(detailRequests(requests)[1]?.url.pathname).toBe(requestDetailPath(9002));
  });

  it('선택을 옮겨도 보이는 행과 조건은 그대로다', async () => {
    const { user } = renderScreen(defaultRoutes(), '?rq=9001&page=2&q=SYNTH&tab=requested');

    await waitForList();
    await user.click(within(requestTable()).getByText('SYNTH-REQ-003'));

    await waitFor(() => {
      expect(currentLocation()).toContain('rq=9003');
    });
    expect(currentLocation()).toContain('page=2');
    expect(currentLocation()).toContain('q=SYNTH');
    expect(currentLocation()).toContain('tab=requested');
  });
});

describe('빈 상태와 조회 실패', () => {
  it('결과가 없으면 표의 빈 자리가 맡는다', async () => {
    renderScreen([listRoute([]), countRoute(), detailRoute()]);

    expect(await screen.findByText(t.empty.noResultTitle)).toBeInTheDocument();
    expect(requestTable()).toBeInTheDocument();
  });

  it('쪽 밖은 결과 없음과 다른 안내다', async () => {
    renderScreen([listRoute([], { page: 9, total: 45 }), countRoute(), detailRoute()], '?page=9');

    expect(await screen.findByText(t.empty.beyondLastTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
  });

  it('고르기 전에는 아래 구획이 고르라고 안내한다', async () => {
    renderScreen(defaultRoutes());

    await waitForList();

    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();
  });

  it('조회 실패는 빈 상태가 아니다', async () => {
    renderScreen([failingListRoute(), countRoute(), detailRoute()]);

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('실패해도 조건 줄과 탭은 남는다 — 조건을 고칠 수단이 사라지면 안 된다', async () => {
    renderScreen([failingListRoute(), countRoute(), detailRoute()]);

    await screen.findByText(messages.httpError.loadTitle);

    expect(screen.getByRole('button', { name: messages.common.search })).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(2);
  });

  it('다시 시도를 누르면 그 경로의 요청 수가 는다', async () => {
    const { requests, user } = renderScreen([failingListRoute(), countRoute(), detailRoute()]);

    await screen.findByText(messages.httpError.loadTitle);

    const before = listRequests(requests).length;

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(listRequests(requests).length).toBe(before + 1);
    });
  });

  it('권한 없음에는 다시 시도를 내지 않는다', async () => {
    renderScreen([failingListRoute(403), countRoute(), detailRoute()]);

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });
});

describe('같은 조건의 조회 = 다시 조회(#361)', () => {
  it('목록과 대기 건수를 함께 부른다 — 한쪽만 부르면 갱신된 값과 낡은 값이 섞인다', async () => {
    const { requests, user } = renderScreen(defaultRoutes(3));

    await waitForList();
    await waitFor(() => {
      expect(countRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(listRequests(requests)).toHaveLength(2);
    });
    expect(countRequests(requests)).toHaveLength(2);
  });

  it('고른 요청이 있으면 상세도 함께 부른다 — 갱신된 목록 옆에 낡은 상세가 서면 안 된다', async () => {
    const { requests, user } = renderScreen(defaultRoutes(3), '?rq=9001');

    await waitForList();
    await waitFor(() => {
      expect(detailRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(detailRequests(requests)).toHaveLength(2);
    });
    expect(listRequests(requests)).toHaveLength(2);
    expect(countRequests(requests)).toHaveLength(2);
  });

  it('고르지 않았으면 상세는 부를 대상이 없다', async () => {
    const { requests, user } = renderScreen(defaultRoutes(3));

    await waitForList();
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(listRequests(requests)).toHaveLength(2);
    });
    expect(detailRequests(requests)).toHaveLength(0);
  });

  it('아무 조건도 비우지 않는다 — 새로고침이 조건 변경으로 둔갑하면 안 된다', async () => {
    const { user } = renderScreen(defaultRoutes(), '?q=SYNTH&page=2&rq=9001');

    await waitForList();
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(currentLocation()).toBe(`${ROUTE}?q=SYNTH&page=2&rq=9001`);
  });
});

describe('조회만 하는 조작', () => {
  it('조회·탭 전환·다시 조회로는 쓰기가 나가지 않는다', async () => {
    const { requests, user } = renderScreen(defaultRoutes(3), '?rq=9001');

    await waitForList();
    await waitFor(() => {
      expect(detailRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: messages.common.search }));
    await user.click(tabFor(t.tabs.requested));

    await waitFor(() => {
      expect(listRequests(requests).length).toBeGreaterThan(1);
    });

    expect(writeRequests(requests)).toHaveLength(0);
    for (const request of requests) expect(request.method).toBe('GET');
  });

  it('상태 선택지가 비어도 조회·탭 전환·쪽 이동이 열려 있다', async () => {
    const { requests, user } = renderScreen([
      listRoute(requestFixtures, { total: 120 }),
      countRoute(),
      detailRoute(),
    ]);

    await waitForList();

    expect(screen.queryByText(messages.pendingCode.note)).toBeNull();

    await user.click(screen.getByRole('button', { name: pn.next }));

    await waitFor(() => {
      expect(lastListQuery(requests)?.get('page')).toBe('2');
    });

    await user.click(tabFor(t.tabs.requested));

    await waitFor(() => {
      expect(lastListQuery(requests)?.get('requestedByMe')).toBe('true');
    });
  });
});

describe('고른 요청 — 정보·대상·진행', () => {
  const renderSelected = async (
    detail: ApprovalRequestDetail = contradictoryMyTurnDetail,
    search = '?rq=9001',
  ): Promise<void> => {
    renderScreen([listRoute(), countRoute(), detailRoute(detail)], search);

    await waitForList();
    await screen.findByRole('group', { name: t.panes.progress });
  };

  it('네 구획이 이 차례로 선다 — 사유가 대상보다 위이고 결재가 맨 아래다', async () => {
    await renderSelected();

    const groups = [...detailPane().querySelectorAll('[role="group"][aria-label]')].map((group) =>
      group.getAttribute('aria-label'),
    );

    expect(groups.filter((label) => label !== t.panes.reason)).toEqual([
      t.panes.request,
      t.panes.target,
      t.panes.progress,
      t.panes.decision,
    ]);
  });

  it('사유 전문이 보이고 목록이 자른 둘째 줄이 여기서는 살아 있다', async () => {
    await renderSelected();

    const reason = screen.getByRole('group', { name: t.panes.reason });

    expect([...reason.children].map((line) => line.textContent)).toEqual([
      '합성 사유 첫 줄',
      SECOND_LINE_OF_MULTILINE_REASON,
    ]);
  });

  it('상세·대상·진행 어디에도 내부 번호가 없다', async () => {
    await renderSelected();

    const text = detailPane().textContent ?? '';

    expect(text).toContain('SYNTH-REQ-001');
    expect(text).toContain('합성 상신자1');
    expect(text).toContain('합성 승인자1');

    for (const internal of ['9001', '9301', '9401', '9501']) {
      expect(text).not.toContain(internal);
    }
  });

  it('대상 표시명을 그대로 내고 유형 코드로 이름을 지어내지 않는다', async () => {
    await renderSelected();

    const target = screen.getByRole('group', { name: t.panes.target });

    expect(within(target).getByText('합성 대상 문서 가')).toBeVisible();
    expect(target.textContent).not.toContain('GOODS_RECEIPT');
    expect(within(target).queryByRole('button', { name: t.target.note })).toBeNull();
  });

  it('미등록 화면 ID에서는 「열기」를 두지 않는다(#361)', async () => {
    await renderSelected();

    expect(screen.queryByRole('button', { name: t.target.open })).toBeNull();
  });

  it('W-04-02 대상을 열면 선택한 승인 요청 ID가 정식 주소에 실린다', async () => {
    const detail: ApprovalRequestDetail = {
      ...contradictoryMyTurnDetail,
      request: {
        ...contradictoryMyTurnDetail.request,
        target: { ...contradictoryMyTurnDetail.request.target, screenId: 'W-04-02' },
      },
    };
    renderScreen([listRoute(), countRoute(), detailRoute(detail)], '?rq=9001');
    await waitForList();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: t.target.open }));

    await waitFor(() => {
      expect(currentLocation()).toBe('/shipment/shipment-schedule?approvalRequestId=9001');
    });
  });

  it('열 수 없다고 온 대상에는 「열기」를 두지 않는다(#361)', async () => {
    await renderSelected(finishedDetail, '?rq=9002');

    expect(screen.queryByRole('button', { name: t.target.open })).toBeNull();
  });

  it('화면 ID가 오지 않은 대상에도 「열기」를 두지 않는다(#361)', async () => {
    await renderSelected(noScreenIdTargetDetail);

    expect(screen.queryByRole('button', { name: t.target.open })).toBeNull();
  });

  it('대상 표시명이 비어 오면 번호를 대신 내지 않는다', async () => {
    await renderSelected(contradictoryNotMyTurnDetail, '?rq=9003');

    const target = screen.getByRole('group', { name: t.panes.target });

    expect(within(target).getByText(t.values.unknownTarget)).toBeVisible();
    expect(target.textContent).not.toContain('9403');
  });
});

describe('고른 요청 — 순차 판정은 서버 값이다', () => {
  const renderDetail = async (detail: ApprovalRequestDetail, search: string): Promise<void> => {
    renderScreen([listRoute(), countRoute(), detailRoute(detail)], search);

    await screen.findByRole('group', { name: t.panes.progress });
  };

  it('현재 단계가 서버가 준 번호다 — 단계 배열로 다시 세지 않는다', async () => {
    await renderDetail(contradictoryMyTurnDetail, '?rq=9001');

    const progress = screen.getByRole('group', { name: t.panes.progress });

    expect(within(progress).getByText(t.progress.position(2, 3))).toBeVisible();
    expect(within(progress).queryByText(t.progress.position(1, 3))).not.toBeInTheDocument();
  });

  it('전체가 1단계면 진행 위치를 내지 않는다 — 단계 한 줄로 충분하다(#361)', async () => {
    await renderDetail(contradictoryNotMyTurnDetail, '?rq=9003');

    expect(screen.queryByText(t.progress.position(2, 1))).toBeNull();
  });

  it('끝난 요청은 종료라고 적고 0으로 메우지 않는다', async () => {
    await renderDetail(finishedDetail, '?rq=9002');

    expect(screen.getByText(t.progress.finished(2))).toBeVisible();
  });

  it('내 차례가 서버 값이다 — 배열로는 아닌데 서버가 맞다고 한 경우', async () => {
    await renderDetail(contradictoryMyTurnDetail, '?rq=9001');

    expect(screen.getByText(t.progress.myTurnBadge)).toBeVisible();
  });

  it('내 차례가 서버 값이다 — 배열로는 맞는데 서버가 아니라고 한 경우', async () => {
    await renderDetail(contradictoryNotMyTurnDetail, '?rq=9003');

    expect(screen.queryByText(t.progress.myTurnBadge)).not.toBeInTheDocument();
  });

  it('결재 결과는 상태 이름(APPROVED → 승인)으로, 의견은 응답 값 그대로, 시각은 공장 시각으로 낸다', async () => {
    await renderDetail(contradictoryMyTurnDetail, '?rq=9001');

    const progress = screen.getByRole('group', { name: t.panes.progress });

    expect(within(progress).queryByText('APPROVED')).toBeNull();
    expect(within(progress).getByText('승인')).toBeVisible();
    expect(within(progress).getByText('2026-08-06 13:02')).toBeVisible();
    expect(within(progress).getByText('합성 결재 의견 하나')).toBeVisible();
  });

  it('단계 이름은 서버가 매긴 단계 번호다(#361 — 「1단계」 줄)', async () => {
    await renderDetail(contradictoryMyTurnDetail, '?rq=9001');

    const progress = screen.getByRole('group', { name: t.panes.progress });

    expect(within(progress).getByText(t.progress.stepNo(1))).toBeVisible();
  });

  it('고정 반려 값이 아닌 결재 결과는 완료로 그린다', async () => {
    await renderDetail(finishedDetail, '?rq=9002');

    const progress = screen.getByRole('group', { name: t.panes.progress });
    const items = [...progress.querySelectorAll('tbody tr[data-status]')];

    expect(items).toHaveLength(2);
    expect(items.map((item) => item.getAttribute('data-status'))).toEqual(['complete', 'complete']);
  });

  it('승인자 이름이 없어 멈춘 요청은 오류가 아니라 안내다', async () => {
    await renderDetail(stalledDetail, '?rq=9004');

    const progress = screen.getByRole('group', { name: t.panes.progress });

    expect(within(progress).queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(messages.httpError.loadTitle)).not.toBeInTheDocument();
    expect(within(progress).getByText(t.values.unknownApprover)).toBeVisible();
    expect(within(progress).getByText(t.progress.waitingCurrent)).toBeVisible();
    expect(progress.textContent).not.toContain('9501');
  });
});

describe('고름 ≠ 보임 — 주소가 가리키는 것을 읽을 수 있는가', () => {
  it('상세가 오기 전에도 빈 구간이 남지 않는다', () => {
    renderScreen(defaultRoutes(), '?rq=9001');

    expect(screen.getByRole('status', { name: t.loading.detail })).toBeInTheDocument();
  });

  it('목록에 없는 요청이어도 읽을 수 있으면 그대로 보인다', async () => {
    renderScreen([listRoute(), countRoute(), detailRoute(outOfListDetail)], '?rq=9909');

    await waitForList();

    expect(await within(detailPane()).findByText('SYNTH-REQ-909')).toBeVisible();
    expect(within(requestTable()).queryByText('SYNTH-REQ-909')).not.toBeInTheDocument();
  });

  it('없는 요청이면 안내를 내고 주소에서 그 번호를 정리한다', async () => {
    const { requests } = renderScreen(
      [listRoute(), countRoute(), failingDetailRoute(404)],
      '?rq=9909&q=SYNTH',
    );

    const missing = await screen.findByText(t.empty.notFoundTitle);

    expect(missing).toBeVisible();
    expect(missing.closest('[role="status"]')).not.toBeNull();
    await waitFor(() => {
      expect(currentLocation()).not.toContain('rq=');
    });
    expect(currentLocation()).toContain('q=SYNTH');
    expect(screen.queryByText(t.empty.noSelectionTitle)).not.toBeInTheDocument();
    expect(detailRequests(requests)).toHaveLength(1);
  });

  it('없는 요청을 정리해도 히스토리가 늘지 않는다', async () => {
    const { user } = renderScreen(
      [listRoute(), countRoute(), failingDetailRoute(404)],
      '?q=OTHER',
      'rq=9909&q=SYNTH',
    );

    await waitForList();
    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await screen.findByText(t.empty.notFoundTitle);
    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(currentLocation()).toContain('q=OTHER');
    });
    expect(currentLocation()).not.toContain('rq=');
  });

  it('조건을 바꾸면 없음 안내를 거둔다 — 안내가 가리킬 것이 없어진다', async () => {
    const { user } = renderScreen([listRoute(), countRoute(), failingDetailRoute(404)], '?rq=9909');

    await screen.findByText(t.empty.notFoundTitle);
    await user.click(tabFor(t.tabs.requested));

    await waitFor(() => {
      expect(screen.getByText(t.empty.noSelectionTitle)).toBeVisible();
    });
    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
  });

  it('거둔 안내가 같은 조건으로 돌아와도 되살아나지 않는다', async () => {
    const { user } = renderScreen([listRoute(), countRoute(), failingDetailRoute(404)], '?rq=9909');

    await screen.findByText(t.empty.notFoundTitle);
    await user.click(tabFor(t.tabs.requested));
    await screen.findByText(t.empty.noSelectionTitle);

    await user.click(tabFor(t.tabs.pending));

    await waitFor(() => {
      expect(currentLocation()).not.toContain('tab=');
    });
    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeVisible();
  });

  it('주소를 직접 고쳐 조건이 바뀌어도 없음 안내가 남지 않는다', async () => {
    const { user } = renderScreen(
      [listRoute(), countRoute(), failingDetailRoute(404)],
      '?rq=9909',
      'q=OTHER',
    );

    await screen.findByText(t.empty.notFoundTitle);

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(currentLocation()).toContain('q=OTHER');
    });
    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeVisible();
  });

  it('뒤로가기로 앞 조건에 돌아가도 없음 안내가 따라오지 않는다', async () => {
    const { user } = renderScreen(
      [listRoute(), countRoute(), failingDetailRoute(404)],
      '?q=OTHER',
      'rq=9909&q=SYNTH',
    );

    await waitForList();
    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await screen.findByText(t.empty.notFoundTitle);

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(currentLocation()).toContain('q=OTHER');
    });
    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeVisible();
  });

  it('볼 권한이 없으면 다른 안내를 내고 고른 번호를 정리하지 않는다', async () => {
    const { requests } = renderScreen(
      [listRoute(), countRoute(), failingDetailRoute(403)],
      '?rq=9909',
    );

    const forbidden = await screen.findByText(t.empty.forbiddenTitle);

    expect(forbidden).toBeVisible();
    expect(forbidden.closest('[role="status"]')).not.toBeNull();

    await waitForList();
    await waitFor(() => {
      expect(countRequests(requests)).toHaveLength(1);
    });

    expect(currentLocation()).toContain('rq=9909');
    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
    expect(screen.getByText(t.empty.forbiddenTitle)).toBeVisible();
  });

  it('볼 권한이 없을 때는 다시 시도를 내지 않는다', async () => {
    renderScreen([listRoute(), countRoute(), failingDetailRoute(403)], '?rq=9909');

    await screen.findByText(t.empty.forbiddenTitle);

    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

  it('그 밖의 실패는 배너와 다시 시도이고, 누르면 상세를 다시 부른다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(), countRoute(), failingDetailRoute(500)],
      '?rq=9001',
    );

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeVisible();
    expect(currentLocation()).toContain('rq=9001');

    const before = detailRequests(requests).length;

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(detailRequests(requests).length).toBe(before + 1);
    });
  });

  it('상세가 실패해도 목록과 조건 줄은 살아 있다', async () => {
    renderScreen([listRoute(), countRoute(), failingDetailRoute(500)], '?rq=9001');

    await screen.findByText(messages.httpError.loadTitle);
    await waitForList();

    expect(screen.getByRole('button', { name: messages.common.search })).toBeInTheDocument();
  });
});

const renderDecision = async (
  routes: StubRoute[] = decisionRoutes(),
  search = '?rq=9001',
  navigateTo = '',
  hold?: (request: Request) => boolean,
): Promise<ReturnType<typeof renderScreen>> => {
  const rendered = renderScreen(routes, search, navigateTo, hold);

  await screen.findByRole('group', { name: t.panes.target });

  return rendered;
};

const decisionPane = (): HTMLElement => screen.getByRole('group', { name: t.panes.decision });
const approveButton = (): HTMLElement =>
  within(decisionPane()).getByRole('button', { name: t.decision.approve });
const rejectButton = (): HTMLElement =>
  within(decisionPane()).getByRole('button', { name: t.decision.reject });
const commentBox = (): HTMLElement => screen.getByLabelText(t.decision.commentLabel);
const confirmDialog = (): HTMLElement => screen.getByRole('dialog');
const confirmButton = (label: string): HTMLElement =>
  within(confirmDialog()).getByRole('button', { name: label });

const openRejectDialog = async (
  user: ReturnType<typeof userEvent.setup>,
  comment = '합성 반려 사유',
): Promise<void> => {
  await user.type(commentBox(), comment);
  await user.click(rejectButton());
};

const holdApprove = (request: Request): boolean => isApprovePath(new URL(request.url).pathname);

describe('결재 — 상시 문구', () => {
  it('내 차례가 아니면 결재 상자를 두지 않는다(#361)', async () => {
    await renderDecision(decisionRoutes([detailRoute(contradictoryNotMyTurnDetail)]), '?rq=9003');

    expect(screen.queryByRole('group', { name: t.panes.decision })).toBeNull();
  });

  it('결재에 성공한 뒤 알림에는 그 문장이 없다', async () => {
    const { user } = await renderDecision();

    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));

    const toast = await screen.findByText(t.toast.approved);

    expect(toast.closest('[role="status"], [role="alert"]')?.textContent).not.toContain(
      t.decision.lockNote,
    );
    expect(within(decisionPane()).getByRole('button', { name: t.decision.lockNote })).toBeVisible();
  });
});

describe('결재 — 내 차례 판정(첫째 겹)', () => {
  it('서버가 아니라고 하면 배열로 맞아도 잠기고 요청이 나가지 않는다', async () => {
    const { requests, user } = await renderDecision(
      decisionRoutes([detailRoute(contradictoryNotMyTurnDetail)]),
      '?rq=9003',
    );

    expect(screen.queryByRole('group', { name: t.panes.decision })).toBeNull();
    void user;

    expect(writeRequests(requests)).toHaveLength(0);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('서버가 맞다고 하면 배열로 아니어도 승인이 열린다', async () => {
    await renderDecision();

    expect(approveButton()).toBeEnabled();
  });

  it('멈춘 요청에서도 경보를 세우지 않고 결재 상자를 두지 않는다', async () => {
    await renderDecision(decisionRoutes([detailRoute(stalledDetail)]), '?rq=9004');

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('group', { name: t.panes.decision })).toBeNull();
  });
});

describe('결재 — 확인 창', () => {
  it('승인을 눌러도 확인하기 전에는 요청이 나가지 않는다', async () => {
    const { requests, user } = await renderDecision();

    await user.click(approveButton());

    expect(confirmDialog()).toBeInTheDocument();
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('반려도 확인하기 전에는 요청이 나가지 않는다', async () => {
    const { requests, user } = await renderDecision();

    await openRejectDialog(user);

    expect(confirmDialog()).toBeInTheDocument();
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('창이 구획에 적은 의견을 그대로 보여 준다', async () => {
    const { user } = await renderDecision();

    await user.type(commentBox(), '  합성 승인 의견  ');
    await user.click(approveButton());

    expect(within(confirmDialog()).getByText('합성 승인 의견')).toBeVisible();
  });

  it('공백만 친 의견은 승인 창이 「의견 없음」으로 말한다', async () => {
    const { user } = await renderDecision();

    await user.type(commentBox(), '   ');
    await user.click(approveButton());

    expect(within(confirmDialog()).getByText(t.dialog.noComment)).toBeVisible();
    expect(within(confirmDialog()).queryByText(t.dialog.commentHeading)).toBeNull();
  });

  it('두 창 어디에도 선택칸이 없다', async () => {
    const { user } = await renderDecision();

    await user.click(approveButton());
    expect(within(confirmDialog()).queryAllByRole('combobox')).toHaveLength(0);

    await user.click(confirmButton(messages.common.cancel));
    await openRejectDialog(user);

    expect(within(confirmDialog()).queryAllByRole('combobox')).toHaveLength(0);
  });

  it('창을 닫아도 적어 둔 의견이 남는다', async () => {
    const { user } = await renderDecision();

    await openRejectDialog(user);
    await user.click(confirmButton(messages.common.cancel));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(commentBox()).toHaveValue('합성 반려 사유');
  });

  it('Escape로 닫혀도 의견이 남고 요청은 나가지 않는다', async () => {
    const { requests, user } = await renderDecision();

    await openRejectDialog(user);
    fireEvent(confirmDialog(), new Event('cancel', { bubbles: false, cancelable: true }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(commentBox()).toHaveValue('합성 반려 사유');
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('창이 열린 사이 내 차례가 끝나면 보내지 않고 창을 닫는다', async () => {
    let decided = false;
    const flippingDetail: StubRoute = {
      match: (request) => isDetailPath(new URL(request.url).pathname),
      respond: () => {
        const body = decided ? decidedDetail : contradictoryMyTurnDetail;

        decided = true;

        return jsonResponse(body, { headers: { ETag: DETAIL_ETAG } });
      },
    };

    const { requests, user } = await renderDecision(decisionRoutes([flippingDetail]));

    await user.click(approveButton());
    expect(confirmDialog()).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.search }));
    await waitFor(() => {
      expect(screen.queryByText(t.progress.myTurnBadge)).toBeNull();
    });

    await user.click(confirmButton(t.decision.approve));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('상태가 그대로면 확인이 요청을 보낸다', async () => {
    const { requests, user } = await renderDecision();

    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));

    await waitFor(() => {
      expect(approveRequests(requests)).toHaveLength(1);
    });
  });
});

describe('결재 — 본문과 헤더', () => {
  it('승인 본문에 빈 의견을 싣지 않는다 — 키 자체가 없다', async () => {
    const { requests, user } = await renderDecision();

    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));

    await waitFor(() => {
      expect(approveRequests(requests)).toHaveLength(1);
    });
    expect(approveRequests(requests)[0]?.body).toEqual({});
  });

  it('승인 의견이 차 있으면 다듬은 값을 싣는다', async () => {
    const { requests, user } = await renderDecision();

    await user.type(commentBox(), '  합성 승인 의견  ');
    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));

    await waitFor(() => {
      expect(approveRequests(requests)).toHaveLength(1);
    });
    expect(approveRequests(requests)[0]?.body).toEqual({ comment: '합성 승인 의견' });
  });

  it('반려 본문이 다듬은 의견을 싣는다', async () => {
    const { requests, user } = await renderDecision();

    await openRejectDialog(user, '  합성 반려 사유  ');
    await user.click(confirmButton(t.decision.reject));

    await waitFor(() => {
      expect(rejectRequests(requests)).toHaveLength(1);
    });
    expect(rejectRequests(requests)[0]?.body).toEqual({ comment: '합성 반려 사유' });
    expect(approveRequests(requests)).toHaveLength(0);
  });

  it('창이 열린 사이 의견이 비면 보내지 않고 인라인 오류를 낸다', async () => {
    const { requests, user } = await renderDecision();

    await openRejectDialog(user);

    fireEvent.change(commentBox(), { target: { value: '   ' } });
    await user.click(confirmButton(t.decision.reject));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(writeRequests(requests)).toHaveLength(0);
    expect(screen.getByText(t.decision.commentRequired)).toBeVisible();
  });

  it('If-Match가 상세 200이 준 토큰이고 멱등 키가 uuid로 실린다', async () => {
    const { requests, user } = await renderDecision();

    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));

    await waitFor(() => {
      expect(approveRequests(requests)).toHaveLength(1);
    });

    const sent = approveRequests(requests)[0];

    expect(sent?.headers.get('If-Match')).toBe(DETAIL_ETAG);
    expect(sent?.headers.get('If-Match')).not.toBe(DECIDED_ETAG);
    expect(sent?.headers.get('Idempotency-Key')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it('반려도 같은 토큰 규약을 지킨다', async () => {
    const { requests, user } = await renderDecision();

    await openRejectDialog(user);
    await user.click(confirmButton(t.decision.reject));

    await waitFor(() => {
      expect(rejectRequests(requests)).toHaveLength(1);
    });
    expect(rejectRequests(requests)[0]?.headers.get('If-Match')).toBe(DETAIL_ETAG);
  });
});

describe('결재 — 성공한 뒤', () => {
  it('목록·대기 건수·상세를 모두 다시 부른다', async () => {
    const { requests, user } = await renderDecision();

    const before = {
      list: listRequests(requests).length,
      count: countRequests(requests).length,
      detail: detailRequests(requests).length,
    };

    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));

    await waitFor(() => {
      expect(listRequests(requests).length).toBeGreaterThan(before.list);
    });
    await waitFor(() => {
      expect(countRequests(requests).length).toBeGreaterThan(before.count);
    });
    await waitFor(() => {
      expect(detailRequests(requests).length).toBeGreaterThan(before.detail);
    });
  });

  it('반려에 성공한 뒤에도 셋을 모두 다시 부른다', async () => {
    const { requests, user } = await renderDecision();

    const before = {
      list: listRequests(requests).length,
      count: countRequests(requests).length,
      detail: detailRequests(requests).length,
    };

    await openRejectDialog(user);
    await user.click(confirmButton(t.decision.reject));

    await waitFor(() => {
      expect(listRequests(requests).length).toBeGreaterThan(before.list);
    });
    await waitFor(() => {
      expect(countRequests(requests).length).toBeGreaterThan(before.count);
    });
    await waitFor(() => {
      expect(detailRequests(requests).length).toBeGreaterThan(before.detail);
    });
  });

  it('고른 요청이 그대로 남고 창이 닫히며 알림이 뜬다', async () => {
    const { user } = await renderDecision();

    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));

    expect(await screen.findByText(t.toast.approved)).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(currentLocation()).toContain('rq=9001');
  });

  it('상세가 결재 응답 그대로 갱신된다 — 재조회를 기다리지 않는다', async () => {
    let served = 0;
    const slowSecondDetail: StubRoute = {
      match: (request) => isDetailPath(new URL(request.url).pathname),
      respond: () => {
        served += 1;

        return jsonResponse(contradictoryMyTurnDetail, { headers: { ETag: DETAIL_ETAG } });
      },
    };

    const { release, user } = await renderDecision(
      decisionRoutes([slowSecondDetail]),
      '?rq=9001',
      '',
      (request) => isDetailPath(new URL(request.url).pathname) && served >= 1,
    );

    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));

    expect(await screen.findByText('합성 결재 직후에 남은 의견')).toBeVisible();
    expect(screen.queryByRole('group', { name: t.panes.decision })).toBeNull();

    release();
  });

  it('성공한 뒤 의견 입력칸이 비워진다', async () => {
    const { user } = await renderDecision();

    await openRejectDialog(user);
    await user.click(confirmButton(t.decision.reject));

    await screen.findByText(t.toast.rejected);
    expect(commentBox()).toHaveValue('');
  });
});

describe('결재 — 실패 갈래', () => {
  const failing = (status: number, body?: unknown): StubRoute[] =>
    decisionRoutes([failingApproveRoute(status, body)]);

  const sendAndFail = async (routes: StubRoute[]): Promise<ReturnType<typeof userEvent.setup>> => {
    const { user } = await renderDecision(routes);

    await user.type(commentBox(), '합성 승인 의견');
    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));

    return user;
  };

  it('필드 오류는 그 입력칸에 붙고 의견이 남는다', async () => {
    await sendAndFail(
      failing(400, {
        errors: [{ scope: 'field', field: 'comment', code: 'INVALID', message: '합성 필드 오류' }],
      }),
    );

    expect(await screen.findByText('합성 필드 오류')).toBeVisible();
    expect(commentBox()).toHaveValue('합성 승인 의견');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('다시 읽어도 풀리지 않는 상태는 그렇게 말한다', async () => {
    await sendAndFail(
      failing(400, {
        errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '합성 잠금 사유' }],
      }),
    );

    expect(await screen.findByText(messages.stateLocked.title)).toBeVisible();
    expect(screen.getByText('합성 잠금 사유')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: messages.conflict.reloadAction }),
    ).not.toBeInTheDocument();
  });

  it('요청 내용 문제로 승인이 거절되면 반려 안내가 붙는다', async () => {
    await sendAndFail(
      failing(400, {
        errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '합성 잠금 사유' }],
      }),
    );

    expect(await screen.findByText('합성 잠금 사유')).toBeVisible();
    expect(screen.getByText(t.decision.approveRejectedHint)).toBeVisible();
    expect(commentBox()).toHaveValue('합성 승인 의견');
  });

  it('화면 단위 검증 오류로 승인이 거절돼도 반려 안내가 붙는다', async () => {
    await sendAndFail(
      failing(400, {
        errors: [{ scope: 'screen', code: 'INVALID', message: '합성 검증 사유' }],
      }),
    );

    expect(await screen.findByText('합성 검증 사유')).toBeVisible();
    expect(screen.getByText(t.decision.approveRejectedHint)).toBeVisible();
  });

  it('의견 칸 오류만 있으면 반려 안내가 붙지 않는다', async () => {
    await sendAndFail(
      failing(400, {
        errors: [{ scope: 'field', field: 'comment', code: 'INVALID', message: '합성 필드 오류' }],
      }),
    );

    await screen.findByText('합성 필드 오류');
    expect(screen.queryByText(t.decision.approveRejectedHint)).toBeNull();
  });

  it.each([
    ['권한 없음', 403, undefined],
    ['충돌', 409, { conflictCause: 'user', message: '' }],
    ['대상 없음', 404, undefined],
  ] as const)('%s에는 반려 안내가 붙지 않는다', async (_label, status, body) => {
    await sendAndFail(failing(status, body));

    await screen.findByRole('alert');
    expect(screen.queryByText(t.decision.approveRejectedHint)).toBeNull();
  });

  it('권한 없음은 다른 문구로 말한다', async () => {
    await sendAndFail(failing(403));

    expect(await screen.findByText(messages.httpError.forbidden)).toBeVisible();
    expect(screen.queryByText(messages.stateLocked.description)).toBeNull();
  });

  it('대상 없음은 일반 실패 문구로 말한다', async () => {
    await sendAndFail(failing(404));

    expect(await screen.findByText(messages.httpError.description)).toBeVisible();
  });

  it('충돌에는 최신 불러오기가 붙는다', async () => {
    await sendAndFail(failing(409, { conflictCause: 'user', message: '' }));

    expect(await screen.findByText(messages.conflict.user)).toBeVisible();
    expect(screen.getByRole('button', { name: messages.conflict.reloadAction })).toBeVisible();
  });

  it('네트워크 갈래에만 전달 여부 안내가 붙는다', async () => {
    const { user } = await renderDecision(decisionRoutes([offlineApproveRoute()]));

    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));

    expect(await screen.findByText(messages.httpError.offline)).toBeVisible();
    expect(screen.getByText(t.decision.deliveryUnknown)).toBeVisible();
  });

  it('충돌에는 전달 여부 안내가 붙지 않는다', async () => {
    await sendAndFail(failing(409, { conflictCause: 'user', message: '' }));

    await screen.findByText(messages.conflict.user);
    expect(screen.queryByText(t.decision.deliveryUnknown)).toBeNull();
  });

  it('최신 불러오기가 상세를 다시 불러 다음 요청의 토큰이 달라진다', async () => {
    let served = 0;
    const rotatingDetail: StubRoute = {
      match: (request) => isDetailPath(new URL(request.url).pathname),
      respond: () => {
        served += 1;

        return jsonResponse(contradictoryMyTurnDetail, {
          headers: { ETag: `"token-${String(served)}"` },
        });
      },
    };

    const { requests, user } = await renderDecision(
      decisionRoutes([
        rotatingDetail,
        {
          match: (request) => isApprovePath(new URL(request.url).pathname),
          respond: () =>
            approveRequests(requests).length === 1
              ? jsonResponse({ conflictCause: 'user', message: '' }, { status: 409 })
              : jsonResponse(decidedDetail, { headers: { ETag: DECIDED_ETAG } }),
        },
      ]),
    );

    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));

    const reload = await screen.findByRole('button', { name: messages.conflict.reloadAction });
    const beforeDetail = detailRequests(requests).length;

    await user.click(reload);

    await waitFor(() => {
      expect(detailRequests(requests).length).toBeGreaterThan(beforeDetail);
    });

    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));

    await waitFor(() => {
      expect(approveRequests(requests)).toHaveLength(2);
    });

    const [first, second] = approveRequests(requests);

    expect(first?.headers.get('If-Match')).toBe('"token-1"');
    expect(second?.headers.get('If-Match')).not.toBe(first?.headers.get('If-Match'));
  });
});

describe('결재 — 실패 배너가 매인 대상', () => {
  const failOnce = (): StubRoute[] =>
    decisionRoutes([failingApproveRoute(409, { conflictCause: 'user', message: '' })]);

  const sendFailingApprove = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));
    await screen.findByText(messages.conflict.user);
  };

  it('다른 요청으로 옮기면 사라진다', async () => {
    const { user } = await renderDecision(failOnce());

    await sendFailingApprove(user);

    await user.click(within(requestTable()).getByText('SYNTH-REQ-002'));

    await waitFor(() => {
      expect(screen.queryByText(messages.conflict.user)).toBeNull();
    });
  });

  it('의견을 고쳐도 남는다', async () => {
    const { user } = await renderDecision(failOnce());

    await sendFailingApprove(user);
    await user.type(commentBox(), '가');

    expect(screen.getByText(messages.conflict.user)).toBeVisible();
  });

  it('창을 다시 열고 닫아도 남는다', async () => {
    const { user } = await renderDecision(failOnce());

    await sendFailingApprove(user);

    await user.click(approveButton());
    expect(within(confirmDialog()).queryByText(messages.conflict.user)).toBeNull();
    expect(screen.getByText(messages.conflict.user)).toBeVisible();

    await user.click(confirmButton(messages.common.cancel));

    expect(screen.getByText(messages.conflict.user)).toBeVisible();
  });

  it('다시 조회로 상세가 새로 와도 남는다', async () => {
    let served = 0;
    const changingDetail: StubRoute = {
      match: (request) => isDetailPath(new URL(request.url).pathname),
      respond: () => {
        served += 1;

        return jsonResponse(
          served === 1
            ? contradictoryMyTurnDetail
            : {
                ...contradictoryMyTurnDetail,
                steps: [
                  { ...contradictoryMyTurnDetail.steps[0], decisionComment: '합성 재조회 뒤 의견' },
                ],
              },
          { headers: { ETag: DETAIL_ETAG } },
        );
      },
    };

    const { user } = await renderDecision(
      decisionRoutes([
        changingDetail,
        failingApproveRoute(409, { conflictCause: 'user', message: '' }),
      ]),
    );

    await sendFailingApprove(user);
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(await screen.findByText('합성 재조회 뒤 의견')).toBeVisible();
    expect(screen.getByText(messages.conflict.user)).toBeVisible();
  });
});

describe('결재 — 의견 초안이 매인 대상', () => {
  it('다른 요청으로 옮기면 적어 둔 의견이 남지 않는다', async () => {
    const { user } = await renderDecision();

    await user.type(commentBox(), '9001에만 해당하는 합성 반려 사유');
    await user.click(within(requestTable()).getByText('SYNTH-REQ-002'));

    await waitFor(() => {
      expect(currentLocation()).toContain('rq=9002');
    });
    expect(commentBox()).toHaveValue('');
  });

  it('같은 요청을 보는 동안 다시 조회해도 의견이 남는다', async () => {
    const { requests, user } = await renderDecision();

    await user.type(commentBox(), '합성 반려 사유');

    const before = detailRequests(requests).length;

    await user.click(screen.getByRole('button', { name: messages.common.search }));
    await waitFor(() => {
      expect(detailRequests(requests).length).toBeGreaterThan(before);
    });

    expect(commentBox()).toHaveValue('합성 반려 사유');
  });

  it('창이 열린 채 주소로 대상이 바뀌면 창이 닫히고 요청이 나가지 않는다', async () => {
    const { requests, user } = await renderDecision(decisionRoutes(), '?rq=9001', 'rq=9002');

    await openRejectDialog(user);
    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(writeRequests(requests)).toHaveLength(0);
    expect(commentBox()).toHaveValue('');
  });
});

describe('결재 — 전송 중', () => {
  it('연타해도 요청이 1회이고 컨트롤이 잠긴다', async () => {
    const { requests, release, user } = await renderDecision(
      decisionRoutes(),
      '?rq=9001',
      '',
      holdApprove,
    );

    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));

    await waitFor(() => {
      expect(approveRequests(requests)).toHaveLength(1);
    });

    expect(commentBox()).toBeDisabled();
    expect(approveButton()).toBeDisabled();
    expect(rejectButton()).toBeDisabled();
    expect(confirmButton(t.decision.approve)).toBeDisabled();

    await user.click(confirmButton(t.decision.approve));

    expect(approveRequests(requests)).toHaveLength(1);

    release();
    await screen.findByText(t.toast.approved);
  });

  it('탭·목록 행·쪽으로도 대상이 바뀌지 않는다', async () => {
    const { requests, release, user } = await renderDecision(
      [listRoute(requestFixtures, { total: 120 }), countRoute(), detailRoute(), approveRoute()],
      '?rq=9001',
      '',
      holdApprove,
    );

    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));
    await waitFor(() => {
      expect(approveRequests(requests)).toHaveLength(1);
    });

    await user.click(tabFor(t.tabs.requested));
    await user.click(within(requestTable()).getByText('SYNTH-REQ-002'));
    await user.click(screen.getByRole('button', { name: pn.next }));

    expect(currentLocation()).toContain('rq=9001');
    expect(currentLocation()).not.toContain('tab=requested');
    expect(currentLocation()).not.toContain('page=2');

    release();
    await screen.findByText(t.toast.approved);
  });

  it('전송 중 주소로 대상이 바뀌어도 무효화와 성공이 살아 있다', async () => {
    const { requests, release, user } = await renderDecision(
      decisionRoutes(),
      '?rq=9001',
      'rq=9002',
      holdApprove,
    );

    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));
    await waitFor(() => {
      expect(approveRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(currentLocation()).toContain('rq=9002');
    });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(approveButton()).toBeDisabled();

    const beforeList = listRequests(requests).length;

    release();

    expect(await screen.findByText(t.toast.approved)).toBeVisible();
    await waitFor(() => {
      expect(listRequests(requests).length).toBeGreaterThan(beforeList);
    });
    expect(screen.queryByText('합성 결재 직후에 남은 의견')).toBeNull();
  });

  it('전송 중 대상이 바뀌면 뒤늦게 온 실패가 새 대상에 서지 않는다', async () => {
    const { requests, release, user } = await renderDecision(
      decisionRoutes([failingApproveRoute(409, { conflictCause: 'user', message: '' })]),
      '?rq=9001',
      'rq=9002',
      holdApprove,
    );

    await user.click(approveButton());
    await user.click(confirmButton(t.decision.approve));
    await waitFor(() => {
      expect(approveRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(currentLocation()).toContain('rq=9002');
    });

    release();

    await waitFor(() => {
      expect(approveButton()).toBeEnabled();
    });
    expect(screen.queryByText(messages.conflict.user)).toBeNull();
  });
});

describe('결재 — 상세를 읽을 수 없게 된 뒤', () => {
  const failingSecondDetail = (status: number): StubRoute => {
    let served = 0;

    return {
      match: (request) => isDetailPath(new URL(request.url).pathname),
      respond: () => {
        served += 1;

        return served === 1
          ? jsonResponse(contradictoryMyTurnDetail, { headers: { ETag: DETAIL_ETAG } })
          : jsonResponse({ message: '' }, { status });
      },
    };
  };

  it('승인 창이 열린 사이 상세가 500이면 창이 사라지고 쓰기가 나가지 않는다', async () => {
    const { requests, user } = await renderDecision(decisionRoutes([failingSecondDetail(500)]));

    await user.click(approveButton());
    expect(confirmDialog()).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.search }));
    await screen.findByText(messages.httpError.loadTitle);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('반려 창이 열린 사이 상세가 500이면 창이 사라지고 쓰기가 나가지 않는다', async () => {
    const { requests, user } = await renderDecision(decisionRoutes([failingSecondDetail(500)]));

    await openRejectDialog(user);
    expect(confirmDialog()).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.search }));
    await screen.findByText(messages.httpError.loadTitle);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('상세가 403이면 안내가 서고 창이 남지 않는다', async () => {
    const { requests, user } = await renderDecision(decisionRoutes([failingSecondDetail(403)]));

    await user.click(approveButton());
    await user.click(screen.getByRole('button', { name: messages.common.search }));
    await screen.findByText(t.empty.forbiddenTitle);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('다시 시도로 상세가 돌아와도 창이 되살아나지 않는다', async () => {
    let served = 0;
    const flakyDetail: StubRoute = {
      match: (request) => isDetailPath(new URL(request.url).pathname),
      respond: () => {
        served += 1;

        return served === 2
          ? jsonResponse({ message: '' }, { status: 500 })
          : jsonResponse(contradictoryMyTurnDetail, { headers: { ETag: DETAIL_ETAG } });
      },
    };

    const { user } = await renderDecision(decisionRoutes([flakyDetail]));

    await user.click(approveButton());
    await user.click(screen.getByRole('button', { name: messages.common.search }));
    await screen.findByText(messages.httpError.loadTitle);

    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    await screen.findByRole('group', { name: t.panes.decision });

    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
