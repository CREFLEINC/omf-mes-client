import { messages } from '@omf-mes/i18n';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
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
import {
  APPROVER_OPTION_LABEL,
  BUSINESS_UNIT_LABEL,
  INACTIVE_BUSINESS_UNIT_LABEL,
  businessUnitFixtures,
  routeFixtures,
  stepFixtures,
  userFixtures,
} from './fixtures';
import { ApprovalRouteScreen } from './screen';

const t = messages.approvalRoute;

const ROUTE = '/system/approval-route';
const ROUTES_PATH = '/app/approval-routes';
const BUSINESS_UNITS_PATH = '/mdm/business-units';
const USERS_PATH = '/app/users';

const SELECTED = '?ar=9001';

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
  let release = (): void => {
  };
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const fetch: StubFetch = async (request) => {
    const raw = request.method === 'GET' ? '' : await request.clone().text();

    requests.push({
      method: request.method,
      url: new URL(request.url),
      headers: new Headers(request.headers),
      body: raw === '' ? null : (JSON.parse(raw) as unknown),
    });

    if (hold(request)) await gate;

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

const isProbeQuery = (params: URLSearchParams): boolean =>
  params.has('size') && params.get('size') !== '1';
const isProbe = (request: Request): boolean =>
  isGet(request, ROUTES_PATH) && isProbeQuery(new URL(request.url).searchParams);

const listBody = (
  items: unknown[],
  page: Partial<{ page: number; size: number; total: number }> = {},
) => ({ items, page: { page: 1, size: 20, total: items.length, ...page } });

const listRoute = (
  items: unknown[] = routeFixtures,
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, ROUTES_PATH) && !isProbe(request),
  respond: () => jsonResponse(listBody(items, page)),
});

const probeRoute = (
  items: unknown[] = [],
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: isProbe,
  respond: () => jsonResponse(listBody(items, page)),
});

const failingProbeRoute = (): StubRoute => ({
  match: isProbe,
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
});

const failingListRoute = (status = 500): StubRoute => ({
  match: (request) => isGet(request, ROUTES_PATH) && !isProbe(request),
  respond: () => jsonResponse({ message: '' }, { status }),
});

const isDetailPath = (pathname: string): boolean =>
  /^\/app\/approval-routes\/[^/]+$/.test(pathname);
const isStepsPath = (pathname: string): boolean =>
  /^\/app\/approval-routes\/[^/]+\/steps$/.test(pathname);

const detailRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => isDetailPath(request.url.pathname) && request.method === 'GET');
const stepsRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => isStepsPath(request.url.pathname));
const listRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter(
    (request) => request.url.pathname === ROUTES_PATH && !request.url.searchParams.has('size'),
  );
const probeRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter(
    (request) => request.url.pathname === ROUTES_PATH && isProbeQuery(request.url.searchParams),
  );
const writeRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => request.method !== 'GET');

const detailRoute = (route: unknown = routeFixtures[0]): StubRoute => ({
  match: (request) => request.method === 'GET' && isDetailPath(new URL(request.url).pathname),
  respond: () => jsonResponse(route, { headers: { ETag: 'token-0' } }),
});

const detailRouteById = (): StubRoute => ({
  match: (request) => request.method === 'GET' && isDetailPath(new URL(request.url).pathname),
  respond: (request) => {
    const id = Number(new URL(request.url).pathname.split('/').pop());
    const found = routeFixtures.find((route) => route.approvalRouteId === id) ?? routeFixtures[0];

    return jsonResponse(found, { headers: { ETag: `token-${String(id)}` } });
  },
});

const failingDetailRoute = (status = 500): StubRoute => ({
  match: (request) => request.method === 'GET' && isDetailPath(new URL(request.url).pathname),
  respond: () => jsonResponse({ message: '' }, { status }),
});

const stepsRoute = (items: unknown[] = stepFixtures): StubRoute => ({
  match: (request) => request.method === 'GET' && isStepsPath(new URL(request.url).pathname),
  respond: () => jsonResponse({ items }),
});

const failingStepsRoute = (status = 500): StubRoute => ({
  match: (request) => request.method === 'GET' && isStepsPath(new URL(request.url).pathname),
  respond: () => jsonResponse({ message: '' }, { status }),
});

const stepsReplaceRoute = (saved: unknown[] = stepFixtures): StubRoute => ({
  match: (request) => request.method === 'PUT' && isStepsPath(new URL(request.url).pathname),
  respond: () => jsonResponse({ items: saved }),
});

const failingStepsReplaceRoute = (status: number, body: unknown = { message: '' }): StubRoute => ({
  match: (request) => request.method === 'PUT' && isStepsPath(new URL(request.url).pathname),
  respond: () => jsonResponse(body, { status }),
});

const stepsReplaceRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => request.method === 'PUT' && isStepsPath(request.url.pathname));

const businessUnitRoute = (
  items: unknown[] = businessUnitFixtures,
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, BUSINESS_UNITS_PATH),
  respond: () => jsonResponse(listBody(items, page)),
});

const failingBusinessUnitRoute = (): StubRoute => ({
  match: (request) => isGet(request, BUSINESS_UNITS_PATH),
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
});

const usersRoute = (
  items: unknown[] = userFixtures,
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, USERS_PATH),
  respond: () => jsonResponse(listBody(items, page)),
});

const updateRoute = (saved: unknown = routeFixtures[0]): StubRoute => ({
  match: (request) => request.method === 'PUT' && isDetailPath(new URL(request.url).pathname),
  respond: () => jsonResponse(saved),
});

const failingUpdateRoute = (status: number, body: unknown = { message: '' }): StubRoute => ({
  match: (request) => request.method === 'PUT' && isDetailPath(new URL(request.url).pathname),
  respond: () => jsonResponse(body, { status }),
});

const isActionPath = (pathname: string, action: string): boolean =>
  new RegExp(`^/app/approval-routes/[^/]+:${action}$`).test(pathname);

const activationRoute = (action: 'deactivate' | 'activate', saved: unknown): StubRoute => ({
  match: (request) =>
    request.method === 'POST' && isActionPath(new URL(request.url).pathname, action),
  respond: () => jsonResponse(saved, { headers: { ETag: 'action-token' } }),
});

const failingActivationRoute = (
  action: 'deactivate' | 'activate',
  status: number,
  body: unknown = { message: '' },
): StubRoute => ({
  match: (request) =>
    request.method === 'POST' && isActionPath(new URL(request.url).pathname, action),
  respond: () => jsonResponse(body, { status }),
});

const activationRequests = (
  requests: RecordedRequest[],
  action: 'deactivate' | 'activate',
): RecordedRequest[] =>
  requests.filter(
    (request) => request.method === 'POST' && isActionPath(request.url.pathname, action),
  );

const createVersionedDetail = (
  initial: unknown = routeFixtures[0],
): { route: StubRoute; setBody: (next: unknown) => void } => {
  let body = initial;
  let version = 0;

  return {
    route: {
      match: (request) => request.method === 'GET' && isDetailPath(new URL(request.url).pathname),
      respond: () => {
        version += 1;

        return jsonResponse(body, { headers: { ETag: `token-${String(version)}` } });
      },
    },
    setBody: (next) => {
      body = next;
    },
  };
};

const allRoutes = (extra: StubRoute[] = []): StubRoute[] => [
  ...extra,
  probeRoute(),
  listRoute(),
  detailRoute(),
  stepsRoute(),
  businessUnitRoute(),
  usersRoute(),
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
  hold?: (request: Request) => boolean,
): {
  requests: RecordedRequest[];
  release: () => void;
  user: ReturnType<typeof userEvent.setup>;
  router: ReturnType<typeof renderWithProviders>['router'];
} => {
  const { fetch, requests, release } = createRecordingFetch(routes, hold);

  const { router } = renderWithProviders(
    <>
      <ApprovalRouteScreen />
      <LocationProbe />
      <BackProbe />
      <SearchProbe to={navigateTo} />
    </>,
    { fetch, route: `${ROUTE}${search}`, dataRouter: true },
  );

  return { requests, release, user: userEvent.setup(), router };
};

const locationText = (): string => screen.getByTestId('location').textContent ?? '';

const confirmDiscardSwitch = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  const leave = messages.common.unsavedLeave;
  await user.click(
    within(await screen.findByRole('dialog', { name: leave.title })).getByRole('button', {
      name: leave.confirm,
    }),
  );
};

const selectRouteButton = (approvalTypeCode: string, businessUnitLabel: string): HTMLElement =>
  screen.getByRole('button', { name: t.actions.selectRow(approvalTypeCode, businessUnitLabel) });

const waitForList = async (): Promise<void> => {
  await screen.findByText('재고 조정');
};

const waitForForm = async (): Promise<HTMLElement> => screen.findByLabelText(t.fields.minValue);

const saveButton = (): HTMLElement => screen.getByRole('button', { name: t.actions.saveRoute });

const dirtyForm = async (user: ReturnType<typeof userEvent.setup>, text = '7'): Promise<void> => {
  const field = await waitForForm();

  await user.clear(field);
  await user.type(field, text);
};

const findDetailPane = async (): Promise<HTMLElement> =>
  screen.findByRole('region', { name: t.panes.detail });

const clearBusinessUnit = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  const pane = await findDetailPane();

  await user.click(within(pane).getByRole('combobox', { name: t.fields.businessUnit }));
  await user.click(screen.getByRole('option', { name: t.values.allBusinessUnitsOption }));
};

describe('ApprovalRouteScreen — 조회 조건', () => {
  it('첫 진입에 목록을 1회 부르고 activeOnly=true를 싣는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await waitForList();

    const calls = listRequests(requests);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url.searchParams.get('activeOnly')).toBe('true');
  });

  it('「미사용 포함」이 켜지면 activeOnly=false를 싣는다 — 파라미터를 빼지 않는다', async () => {
    const { requests } = renderScreen(allRoutes(), '?inactive=1');

    await waitForList();

    const query = listRequests(requests)[0]?.url.searchParams;

    expect(query?.has('activeOnly')).toBe(true);
    expect(query?.get('activeOnly')).toBe('false');
  });

  it('주소의 조건 넷이 그대로 조회에 실린다', async () => {
    const { requests } = renderScreen(
      allRoutes(),
      '?ty=GOODS_ISSUE_DISPOSAL&bu=9101&q=SAMPLE&page=2',
    );

    await waitForList();

    const query = listRequests(requests)[0]?.url.searchParams;

    expect(query?.get('approvalTypeCode')).toBe('GOODS_ISSUE_DISPOSAL');
    expect(query?.get('businessUnitId')).toBe('9101');
    expect(query?.get('q')).toBe('SAMPLE');
    expect(query?.get('page')).toBe('2');
  });

  it('식별자가 아닌 사업부·쪽은 조회에 실리지 않는다', async () => {
    const { requests } = renderScreen(allRoutes(), '?bu=abc&page=-1');

    await waitForList();

    const query = listRequests(requests)[0]?.url.searchParams;

    expect(query?.has('businessUnitId')).toBe(false);
    expect(query?.has('page')).toBe(false);
  });

  it('공백만인 검색어는 주소에도 요청에도 실리지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await waitForList();
    await user.type(screen.getByLabelText(t.fields.q), '   ');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(locationText()).not.toContain('q=');
    });
    for (const request of listRequests(requests)) {
      expect(request.url.searchParams.has('q')).toBe(false);
    }
  });

  it('조건을 바꾸면 첫 쪽으로 되돌리고 고른 결재선을 비운다', async () => {
    const { user } = renderScreen(allRoutes(), '?page=3&ar=9001');

    await waitForList();
    await user.type(screen.getByLabelText(t.fields.q), 'SAMPLE');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(locationText()).toContain('q=SAMPLE');
    });
    expect(locationText()).not.toContain('page=');
    expect(locationText()).not.toContain('ar=');
  });

  it('초기화는 조건을 통째로 비운다', async () => {
    const { user } = renderScreen(
      allRoutes(),
      '?ty=GOODS_ISSUE_DISPOSAL&q=SAMPLE&inactive=1&page=2',
    );

    await waitForList();
    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(locationText()).toBe(ROUTE);
    });
  });

  it('조작 한 번에 히스토리가 한 칸만 는다', async () => {
    const { user } = renderScreen(allRoutes(), '?page=3&ar=9001');

    await waitForList();
    await user.type(screen.getByLabelText(t.fields.q), 'SAMPLE');
    await user.click(screen.getByRole('button', { name: messages.common.search }));
    await waitFor(() => {
      expect(locationText()).toContain('q=SAMPLE');
    });

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(locationText()).toBe(`${ROUTE}?page=3&ar=9001`);
    });
  });

  it('쪽을 옮기면 쪽만 바뀌고 고른 결재선이 사라진다', async () => {
    const { user } = renderScreen(
      allRoutes([listRoute(routeFixtures, { total: 45 })]),
      '?q=SAMPLE&ar=9001',
    );

    await waitForList();
    await user.click(screen.getByRole('button', { name: messages.screenPatterns.pageNav.next }));

    await waitFor(() => {
      expect(locationText()).toContain('page=2');
    });
    expect(locationText()).toContain('q=SAMPLE');
    expect(locationText()).not.toContain('ar=');
  });

  it('치던 조건이 목록 응답 도착에 되돌아가지 않는다', async () => {
    const routes = allRoutes();
    const { fetch } = createRecordingFetch(routes);
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const holding: StubFetch = async (request) => {
      if (new URL(request.url).pathname === ROUTES_PATH) await gate;

      return fetch(request);
    };

    renderWithProviders(<ApprovalRouteScreen />, {
      fetch: holding,
      route: ROUTE,
      dataRouter: true,
    });

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(t.fields.q), 'SAMPLE');
    release();
    await waitForList();

    expect(screen.getByLabelText(t.fields.q)).toHaveValue('SAMPLE');
  });

  it('조건 그대로 [조회]를 누르면 목록과 사업부 참조를 다시 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes(), '?q=SAMPLE');

    await waitForList();

    const businessUnitCount = (): number =>
      requests.filter((request) => request.url.pathname === BUSINESS_UNITS_PATH).length;
    const before = { list: listRequests(requests).length, businessUnits: businessUnitCount() };

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(listRequests(requests).length).toBe(before.list + 1);
    });
    await waitFor(() => {
      expect(businessUnitCount()).toBe(before.businessUnits + 1);
    });
    expect(locationText()).toBe(`${ROUTE}?q=SAMPLE`);
  });

  it('참조가 실패해도 같은 조건의 [조회]로 이름을 되살릴 수 있다', async () => {
    let hasFailed = false;
    const flakyBusinessUnits: StubRoute = {
      match: (request) => isGet(request, BUSINESS_UNITS_PATH),
      respond: () => {
        if (hasFailed) return jsonResponse(listBody(businessUnitFixtures));
        hasFailed = true;

        return jsonResponse({ message: '' }, { status: 500 });
      },
    };

    const { user } = renderScreen(allRoutes([flakyBusinessUnits]));

    await waitForList();
    expect(screen.queryByText(t.filters.lookupFailed)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(await screen.findByText(BUSINESS_UNIT_LABEL)).toBeInTheDocument();
    expect(screen.queryByText(t.filters.lookupFailed)).not.toBeInTheDocument();
  });
});

describe('ApprovalRouteScreen — 목록', () => {
  it('사업부 이름과 파생값을 응답 그대로 낸다', async () => {
    renderScreen(allRoutes());

    await waitForList();

    const rows = screen.getAllByRole('row');
    const withUnit = rows.find((row) => within(row).queryByText(BUSINESS_UNIT_LABEL) !== null);

    expect(withUnit).toBeDefined();
    expect(within(withUnit as HTMLElement).getByText('3')).toBeInTheDocument();
  });

  it('사업부를 비운 결재선은 「전 사업부 공통」으로 읽힌다', async () => {
    renderScreen(allRoutes());

    await waitForList();

    expect(screen.getByText(t.values.allBusinessUnits)).toBeInTheDocument();
  });

  it('단계가 0인 결재선에 표식이 선다', async () => {
    renderScreen(allRoutes());

    await waitForList();

    expect(screen.getAllByText(t.values.noSteps).length).toBeGreaterThan(0);
  });

  it('참조가 아직 오지 않은 동안 이름을 「알 수 없음」으로 내지 않는다', async () => {
    const routes = allRoutes();
    const stub = createStubFetch(routes);
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const holding: StubFetch = async (request) => {
      if (new URL(request.url).pathname === BUSINESS_UNITS_PATH) await gate;

      return stub(request);
    };

    renderWithProviders(<ApprovalRouteScreen />, {
      fetch: holding,
      route: ROUTE,
      dataRouter: true,
    });

    await waitForList();

    expect(screen.getAllByText(t.values.referenceLoading).length).toBeGreaterThan(0);
    expect(screen.queryByText(t.values.unknown)).not.toBeInTheDocument();

    release();
    await screen.findAllByText(BUSINESS_UNIT_LABEL);
  });

  it('사업부 참조를 「미사용 포함」으로 부른다', async () => {
    const { requests } = renderScreen(allRoutes());

    await waitForList();

    const calls = requests.filter((request) => request.url.pathname === BUSINESS_UNITS_PATH);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url.searchParams.get('includeInactive')).toBe('true');

    expect(await screen.findByText(INACTIVE_BUSINESS_UNIT_LABEL)).toBeInTheDocument();
  });

  it('주소의 쪽과 서버가 준 쪽이 다르면 서버 쪽으로 읽힌다', async () => {
    renderScreen(
      allRoutes([listRoute(routeFixtures, { page: 1, size: 20, total: 45 })]),
      '?page=5',
    );

    await waitForList();

    expect(screen.getByText(messages.screenPatterns.pageNav.position(1, 3))).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: messages.screenPatterns.pageNav.prev }),
    ).toBeDisabled();
  });

  it('참조 목록이 잘려도 조건 줄에 안내문을 달지 않는다', async () => {
    renderScreen(
      allRoutes([
        businessUnitRoute(businessUnitFixtures, { total: businessUnitFixtures.length + 1 }),
      ]),
    );

    await waitForList();

    expect(screen.queryByText(t.filters.lookupTruncated)).not.toBeInTheDocument();
  });

  it('참조 조회가 실패해도 「전 사업부 공통」은 흔들리지 않는다', async () => {
    renderScreen(allRoutes([failingBusinessUnitRoute()]));

    await waitForList();

    expect(screen.queryByText(t.filters.lookupFailed)).not.toBeInTheDocument();
    expect(screen.getByText(t.values.allBusinessUnits)).toBeInTheDocument();
    expect(screen.getAllByText(t.values.referenceFailed).length).toBeGreaterThan(0);
  });

  it('목록 어디에도 내부 번호가 없다', async () => {
    renderScreen(allRoutes());

    await waitForList();

    const table = screen.getByRole('table');

    expect(within(table).getAllByText(BUSINESS_UNIT_LABEL).length).toBeGreaterThan(0);
    expect(table.textContent).not.toContain('9001');
    expect(table.textContent).not.toContain('9101');
  });

  it('고정 OpenAPI의 승인 유형을 선택지로 제공한다', async () => {
    const { user } = renderScreen(allRoutes());

    await waitForList();

    await user.click(screen.getByRole('combobox', { name: t.filters.approvalTypeSelect }));

    expect(screen.getAllByRole('option')).toHaveLength(9);
    expect(screen.queryByRole('option', { name: 'PQC_SKIP' })).toBeNull();
    expect(screen.queryByRole('option', { name: 'IQC_SKIP' })).toBeNull();
    expect(screen.queryByRole('option', { name: '생산 실적 정정' })).toBeNull();
    expect(screen.queryByText(messages.pendingCode.note)).toBeNull();
  });
});

describe('ApprovalRouteScreen — 고른 결재선', () => {
  it('고르기 전에는 상세도 단계도 부르지 않는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await waitForList();

    expect(detailRequests(requests)).toHaveLength(0);
    expect(stepsRequests(requests)).toHaveLength(0);
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();
  });

  it('고르면 상세와 단계를 각각 1회 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await waitForList();
    await user.click(selectRouteButton('폐기 출고', BUSINESS_UNIT_LABEL));

    await screen.findByRole('region', { name: t.panes.steps });

    expect(detailRequests(requests)).toHaveLength(1);
    expect(stepsRequests(requests)).toHaveLength(1);
    expect(locationText()).toContain('ar=9001');
  });

  it('고른 결재선을 다시 누르면 선택이 풀린다(사용자 지시 2026-11-24)', async () => {
    const { user } = renderScreen(allRoutes());

    await waitForList();
    await user.click(selectRouteButton('폐기 출고', BUSINESS_UNIT_LABEL));
    await screen.findByRole('region', { name: t.panes.steps });
    await user.click(selectRouteButton('폐기 출고', BUSINESS_UNIT_LABEL));

    expect(await screen.findByText(t.empty.noSelectionTitle)).toBeInTheDocument();
    expect(locationText()).not.toContain('ar=');
  });

  it('고르기는 조건과 쪽을 건드리지 않는다', async () => {
    const { user } = renderScreen(
      allRoutes([listRoute(routeFixtures, { page: 2, total: 45 })]),
      '?q=SAMPLE&page=2',
    );

    await waitForList();
    await user.click(selectRouteButton('폐기 출고', BUSINESS_UNIT_LABEL));

    await waitFor(() => {
      expect(locationText()).toContain('ar=9001');
    });
    expect(locationText()).toContain('q=SAMPLE');
    expect(locationText()).toContain('page=2');
  });

  it('고른 결재선 위에 등록 팝업이 열린 주소면 상세 · 단계를 그대로 부르고 팝업을 띄운다', async () => {
    const { requests } = renderScreen(allRoutes(), '?ar=9001&new=1');

    expect(await screen.findByRole('dialog', { name: t.panes.create })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: t.panes.steps })).toBeInTheDocument();
    expect(selectRouteButton('폐기 출고', BUSINESS_UNIT_LABEL)).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(detailRequests(requests).length).toBeGreaterThan(0);
    expect(stepsRequests(requests).length).toBeGreaterThan(0);
  });

  it('상세와 단계를 함께 그린다', async () => {
    renderScreen(allRoutes(), SELECTED);

    await screen.findByRole('region', { name: t.panes.steps });

    expect(screen.getByRole('button', { name: t.notes.inProgressSome(3) })).toBeInTheDocument();
    expect(screen.getByText('합성 승인자1 · 합성부서 가')).toBeInTheDocument();
    expect(screen.getByText(t.values.approverUnknown)).toBeInTheDocument();
  });

  it('단계를 그리는 데 사용자 목록을 다시 부르지 않는다 — 고른 뒤 선택지로 한 번뿐이다', async () => {
    const { requests } = renderScreen(allRoutes(), SELECTED);

    await screen.findByRole('region', { name: t.panes.steps });

    expect(screen.getByText('합성 승인자1 · 합성부서 가')).toBeInTheDocument();
    await waitFor(() => {
      expect(requests.filter((request) => request.url.pathname === USERS_PATH)).toHaveLength(1);
    });
  });

  it('승인자 조회가 「미사용 포함」을 켜지 않는다', async () => {
    const { requests } = renderScreen(allRoutes(), SELECTED);

    await screen.findByRole('region', { name: t.panes.steps });

    const sent = requests.filter((request) => request.url.pathname === USERS_PATH);

    expect(sent).toHaveLength(1);
    expect(sent[0]?.url.searchParams.has('includeInactive')).toBe(false);
  });

  it('승인자 목록이 잘리면 그 사실을 밝힌다', async () => {
    const { user } = renderScreen(
      allRoutes([usersRoute(userFixtures, { total: userFixtures.length + 1 })]),
      SELECTED,
    );

    await openAddRow(user);

    expect(await screen.findByText(t.notes.approverListTruncated)).toBeInTheDocument();
  });

  it('승인자 목록이 온전하면 잘림 표식이 없다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    const pane = await openAddRow(user);

    expect(
      within(pane).getByRole('combobox', { name: t.fields.approverSelect }),
    ).toBeInTheDocument();
    expect(screen.queryByText(t.notes.approverListTruncated)).not.toBeInTheDocument();
  });

  it('결재선을 고르기 전에는 사용자 목록을 부르지 않는다', async () => {
    const { requests } = renderScreen(allRoutes());

    await waitForList();

    expect(listRequests(requests).length).toBeGreaterThan(0);
    expect(requests.filter((request) => request.url.pathname === USERS_PATH)).toHaveLength(0);
  });

  it('상세가 404면 주소의 번호를 정리하고 사유를 밝힌다', async () => {
    renderScreen(allRoutes([failingDetailRoute(404)]), SELECTED);

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();
    await waitFor(() => {
      expect(locationText()).not.toContain('ar=');
    });
  });

  it('404 안내는 다른 결재선을 고르면 사라진다', async () => {
    const { user } = renderScreen(
      [
        listRoute(),
        {
          match: (request: Request) =>
            request.method === 'GET' && isDetailPath(new URL(request.url).pathname),
          respond: (request: Request) =>
            new URL(request.url).pathname.endsWith('9001')
              ? jsonResponse({ message: '' }, { status: 404 })
              : jsonResponse(routeFixtures[2]),
        },
        stepsRoute(),
        businessUnitRoute(),
        usersRoute(),
      ],
      SELECTED,
    );

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await user.click(selectRouteButton('재고 조정', INACTIVE_BUSINESS_UNIT_LABEL));

    await screen.findByRole('region', { name: t.panes.steps });
    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
  });

  it('404로 주소의 번호가 정리된 뒤에도 안내가 남는다', async () => {
    renderScreen(allRoutes([failingDetailRoute(404)]), SELECTED);

    await waitFor(() => {
      expect(locationText()).not.toContain('ar=');
    });

    expect(screen.getByText(t.empty.notFoundTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noSelectionTitle)).not.toBeInTheDocument();
  });

  it('404 정리가 뒤로가기를 막지 않는다', async () => {
    const { user } = renderScreen(allRoutes([failingDetailRoute(404)]), '?q=SAMPLE', SELECTED);

    await waitForList();
    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();
    await waitFor(() => {
      expect(locationText()).not.toContain('ar=');
    });

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(locationText()).toBe(`${ROUTE}?q=SAMPLE`);
    });
  });

  it('404 안내는 주소가 바깥에서 바뀌어도 사라진다', async () => {
    const { user } = renderScreen(allRoutes([failingDetailRoute(404)]), SELECTED, '?q=SAMPLE');

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
    });
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();
  });

  it('404 정리 뒤 같은 조건에서 다른 결재선을 열면 안내가 아니라 내용이 선다', async () => {
    const { user } = renderScreen(
      [
        listRoute(),
        {
          match: (request: Request) =>
            request.method === 'GET' && isDetailPath(new URL(request.url).pathname),
          respond: (request: Request) =>
            new URL(request.url).pathname.endsWith('9001')
              ? jsonResponse({ message: '' }, { status: 404 })
              : jsonResponse(routeFixtures[2]),
        },
        stepsRoute(),
        businessUnitRoute(),
        usersRoute(),
      ],
      SELECTED,
      '?ar=9003',
    );

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();
    await waitFor(() => {
      expect(locationText()).not.toContain('ar=');
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await screen.findByRole('region', { name: t.panes.steps });
    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
  });

  it('조건을 바꾼 뒤 404가 나도 그 조건 위에 안내가 남는다', async () => {
    const { user } = renderScreen(allRoutes([failingDetailRoute(404)]), '', '?q=SAMPLE&ar=9001');

    await waitForList();
    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();
    await waitFor(() => {
      expect(locationText()).not.toContain('ar=');
    });

    expect(locationText()).toContain('q=SAMPLE');
    expect(screen.getByText(t.empty.notFoundTitle)).toBeInTheDocument();
  });

  it('404 안내는 쪽만 바뀌어도 사라진다', async () => {
    const { user } = renderScreen(
      allRoutes([failingDetailRoute(404), listRoute(routeFixtures, { total: 45 })]),
      SELECTED,
      '?page=2',
    );

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();
    await waitFor(() => {
      expect(locationText()).not.toContain('ar=');
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
    });
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();
  });

  it('404 안내는 조건을 바꾸면 사라진다', async () => {
    const { user } = renderScreen(allRoutes([failingDetailRoute(404)]), SELECTED);

    expect(await screen.findByText(t.empty.notFoundTitle)).toBeInTheDocument();

    await user.type(screen.getByLabelText(t.fields.q), 'SAMPLE');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
    });
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();
  });
});

describe('ApprovalRouteScreen — 빈 상태와 실패', () => {
  it('빈 상태 네 갈래가 서로 다른 안내를 낸다', async () => {
    const titles = new Set([
      t.empty.noResultTitle,
      t.empty.beyondLastTitle,
      t.empty.noSelectionTitle,
      t.empty.noStepsTitle,
    ]);

    expect(titles.size).toBe(4);

    renderScreen(allRoutes([listRoute([])]));

    expect(await screen.findByText(t.empty.noResultTitle)).toBeInTheDocument();
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();
  });

  it('범위 밖 쪽에는 첫 쪽 안내가 선다', async () => {
    renderScreen(allRoutes([listRoute([], { page: 5, total: 45 })]), '?page=5');

    expect(await screen.findByText(t.empty.beyondLastTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
  });

  it('고른 결재선에 단계가 없으면 그 사실을 낸다', async () => {
    renderScreen(allRoutes([detailRoute(routeFixtures[1]), stepsRoute([])]), '?ar=9002');

    expect(await screen.findByText(t.empty.noStepsTitle)).toBeInTheDocument();
  });

  it('목록 조회 실패는 빈 상태가 아니다', async () => {
    renderScreen(allRoutes([failingListRoute()]));

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
  });

  it('「다시 시도」를 누르면 그 경로를 다시 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes([failingListRoute()]));

    await screen.findByText(messages.httpError.loadTitle);

    const before = listRequests(requests).length;

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(listRequests(requests).length).toBe(before + 1);
    });
  });

  it('단계 조회 실패는 상세를 가리지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes([failingStepsRoute()]), SELECTED);

    await screen.findByRole('region', { name: t.panes.steps });

    const detailPane = await findDetailPane();

    expect(within(detailPane).getByText('폐기 출고')).toBeInTheDocument();
    const loadErrors = within(detailPane).getAllByText(messages.httpError.loadTitle);
    expect(loadErrors).toHaveLength(1);
    expect(screen.getByRole('region', { name: t.panes.steps })).toContainElement(
      loadErrors.at(0) ?? null,
    );

    const before = stepsRequests(requests).length;
    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(stepsRequests(requests).length).toBe(before + 1);
    });
  });

  it('상세 조회 실패는 404와 다른 안내를 낸다', async () => {
    renderScreen(allRoutes([failingDetailRoute(500)]), SELECTED);

    expect(await screen.findByText(messages.httpError.loadTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.notFoundTitle)).not.toBeInTheDocument();
    expect(locationText()).toContain('ar=9001');
  });
});

describe('ApprovalRouteScreen — 이 회차의 경계', () => {
  it('조회 조작만으로는 쓰기 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes(), SELECTED);

    await screen.findByRole('region', { name: t.panes.steps });
    await user.type(screen.getByLabelText(t.fields.q), 'SAMPLE');
    await user.click(screen.getByRole('button', { name: messages.common.search }));
    await waitFor(() => {
      expect(listRequests(requests).length).toBeGreaterThan(1);
    });

    expect(requests.length).toBeGreaterThan(0);
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('단계 편집 액션이 선다', async () => {
    renderScreen(allRoutes(), SELECTED);

    const stepPane = await screen.findByRole('region', { name: t.panes.steps });

    expect(within(stepPane).getByText('합성 승인자1 · 합성부서 가')).toBeInTheDocument();
    expect(within(stepPane).getByRole('button', { name: t.actions.addStep })).toBeInTheDocument();
    expect(within(stepPane).getByRole('button', { name: t.actions.saveSteps })).toBeInTheDocument();
    expect(within(stepPane).getAllByRole('button', { name: '위로 이동' })).toHaveLength(3);
  });

  it('주소로 대상이 바뀌어도 화면이 그 주소를 따른다', async () => {
    const { user } = renderScreen(allRoutes(), '', SELECTED);

    await waitForList();
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await findDetailPane();
  });
});

const activationDialog = (): HTMLElement => screen.getByRole('dialog');

const updateRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => request.method === 'PUT' && isDetailPath(request.url.pathname));

describe('ApprovalRouteScreen — 등록 폼', () => {
  it('「새 결재선」을 누르면 new가 서고 고른 결재선과 상세는 팝업 뒤에 그대로다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    await waitForForm();
    await screen.findByRole('region', { name: t.panes.steps });
    await user.click(screen.getByRole('button', { name: '결재선' }));

    await waitFor(() => {
      expect(locationText()).toContain('new=1');
    });
    expect(locationText()).toContain('ar=9001');
    expect(await screen.findByRole('dialog', { name: t.panes.create })).toBeInTheDocument();
    expect(selectRouteButton('폐기 출고', BUSINESS_UNIT_LABEL)).toHaveAttribute(
      'aria-current',
      'true',
    );

    const detail = await findDetailPane();
    expect(within(detail).getByRole('heading', { name: t.panes.basicInfo })).toBeInTheDocument();
    expect(within(detail).getByRole('region', { name: t.panes.steps })).toBeInTheDocument();
    expect(within(detail).queryByText(t.empty.noSelectionTitle)).toBeNull();
  });

  it('고른 결재선 위 팝업을 취소하면 같은 선택 · 같은 고친 값으로 돌아간다', async () => {
    const { user } = renderScreen(allRoutes(), '?q=SAMPLE&ar=9001');

    await dirtyForm(user, '77');
    await user.click(screen.getByRole('button', { name: '결재선' }));

    const dialog = await screen.findByRole('dialog', { name: t.panes.create });
    expect(within(dialog).getByLabelText(t.fields.minValue)).toHaveValue('');
    expect(within(await findDetailPane()).getAllByLabelText(t.fields.minValue)[0]).toHaveValue(
      '77',
    );

    await user.click(within(dialog).getByRole('button', { name: messages.common.cancel }));

    await waitFor(() => {
      expect(locationText()).toBe(`${ROUTE}?q=SAMPLE&ar=9001`);
    });
    expect(screen.queryByRole('dialog', { name: t.panes.create })).toBeNull();
    expect(selectRouteButton('폐기 출고', BUSINESS_UNIT_LABEL)).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByLabelText(t.fields.minValue)).toHaveValue('77');
    expect(saveButton()).toBeEnabled();
  });

  it('고른 결재선 위 팝업을 Esc로 닫아도 같은 선택으로 돌아간다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    await waitForForm();
    await user.click(screen.getByRole('button', { name: '결재선' }));
    const dialog = await screen.findByRole('dialog', { name: t.panes.create });

    fireEvent(dialog, new Event('cancel', { bubbles: false, cancelable: true }));

    await waitFor(() => {
      expect(locationText()).toBe(`${ROUTE}${SELECTED}`);
    });
    expect(screen.queryByRole('dialog', { name: t.panes.create })).toBeNull();
    expect(screen.getByRole('region', { name: t.panes.steps })).toBeInTheDocument();
  });

  it('등록 폼에는 단계 구획이 없고 상세·단계를 부르지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await waitForList();
    await user.click(screen.getByRole('button', { name: '결재선' }));

    expect(await screen.findByRole('dialog', { name: t.panes.create })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: t.panes.steps })).toBeNull();
    expect(detailRequests(requests)).toHaveLength(0);
    expect(stepsRequests(requests)).toHaveLength(0);
  });

  it('등록 폼에서도 고정 승인 유형을 고를 수 있다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await waitForList();
    await user.click(screen.getByRole('button', { name: '결재선' }));

    const createPane = await screen.findByRole('dialog', { name: t.panes.create });
    const approvalType = within(createPane).getByRole('combobox', {
      name: t.fields.approvalTypeCode,
    });
    await user.click(approvalType);
    await user.click(screen.getByRole('option', { name: '출하 취소' }));

    expect(approvalType).toHaveTextContent('출하 취소');
    expect(within(createPane).queryByText(t.actionReasons.createPendingCode)).toBeNull();
    expect(within(createPane).queryByText(messages.pendingCode.note)).toBeNull();
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('등록이 잠겨도 수정은 열려 있다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    await dirtyForm(user);

    expect(saveButton()).toBeEnabled();
  });

  it('등록 폼을 여는 데 히스토리가 한 칸만 는다', async () => {
    const { user } = renderScreen(allRoutes(), '?q=SAMPLE&ar=9001');

    await waitForForm();
    await user.click(screen.getByRole('button', { name: '결재선' }));
    await waitFor(() => {
      expect(locationText()).toContain('new=1');
    });

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(locationText()).toBe(`${ROUTE}?q=SAMPLE&ar=9001`);
    });
  });

  it('「새 결재선」을 두 번 눌러도 히스토리가 한 칸만 는다', async () => {
    const { user } = renderScreen(allRoutes(), '?q=SAMPLE');

    await waitForList();
    await user.click(screen.getByRole('button', { name: '결재선' }));
    await waitFor(() => {
      expect(locationText()).toContain('new=1');
    });
    await user.click(screen.getByRole('button', { name: '결재선' }));

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(locationText()).toBe(`${ROUTE}?q=SAMPLE`);
    });
  });

  it('고치던 중에 「새 결재선」을 누르면 빈 폼이 선다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    await dirtyForm(user, '77');
    await user.click(screen.getByRole('button', { name: '결재선' }));

    const pane = await screen.findByRole('dialog', { name: t.panes.create });

    expect(within(pane).getByLabelText(t.fields.minValue)).toHaveValue('');
    expect(within(pane).getByLabelText(t.fields.maxValue)).toHaveValue('');
  });

  it('등록 폼의 취소가 폼을 닫는다', async () => {
    const { user } = renderScreen(allRoutes());

    await waitForList();
    await user.click(screen.getByRole('button', { name: '결재선' }));
    await screen.findByRole('dialog', { name: t.panes.create });

    await user.click(screen.getByRole('button', { name: messages.common.cancel }));

    await waitFor(() => {
      expect(locationText()).not.toContain('new=');
    });
    expect(screen.getByText(t.empty.noSelectionTitle)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: t.panes.create })).toBeNull();
  });

  it('「새 결재선」은 등록 팝업을 열고 상세 자리는 빈 안내로 남는다', async () => {
    const { user } = renderScreen(allRoutes());

    await waitForList();
    expect(screen.queryByRole('dialog', { name: t.panes.create })).toBeNull();

    await user.click(screen.getByRole('button', { name: '결재선' }));

    const dialog = await screen.findByRole('dialog', { name: t.panes.create });
    const detail = await findDetailPane();

    expect(detail).toContainElement(screen.getByText(t.empty.noSelectionTitle));
    expect(within(dialog).queryByText(t.empty.noSelectionTitle)).toBeNull();
    expect(within(dialog).getByRole('button', { name: messages.common.cancel })).toBeEnabled();
    expect(within(dialog).getByRole('button', { name: t.actions.submitCreate })).toBeDisabled();
    expect(
      within(dialog).getByRole('combobox', { name: t.fields.approvalTypeCode }),
    ).toHaveTextContent(t.fields.approvalTypePlaceholder);
    expect(within(dialog).queryByText(t.notes.duplicateUnknownCreate)).toBeNull();
    expect(within(dialog).queryByText(t.notes.duplicateUnknown)).toBeNull();
  });
});

describe('ApprovalRouteScreen — 수정 저장', () => {
  it('수정 본문이 세 필드를 늘 명시하고 비운 칸은 null이다', async () => {
    const { requests, user } = renderScreen(allRoutes([updateRoute()]), SELECTED);

    const minField = await waitForForm();

    await user.clear(minField);
    await user.clear(screen.getByLabelText(t.fields.maxValue));
    await user.click(saveButton());

    await waitFor(() => {
      expect(updateRequests(requests)).toHaveLength(1);
    });

    expect(updateRequests(requests)[0]?.body).toEqual({
      businessUnitId: 9101,
      minValue: null,
      maxValue: null,
    });
  });

  it('수정 본문에 승인 유형과 사용 여부를 싣지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes([updateRoute()]), SELECTED);

    await dirtyForm(user);
    await user.click(saveButton());

    await waitFor(() => {
      expect(updateRequests(requests)).toHaveLength(1);
    });

    const body = updateRequests(requests)[0]?.body as Record<string, unknown>;

    expect(Object.keys(body).sort()).toEqual(['businessUnitId', 'maxValue', 'minValue']);
  });

  it('수정 요청이 상세 경로에서 꺼낸 If-Match와 멱등 키를 싣는다', async () => {
    const versioned = createVersionedDetail();
    const { requests, user } = renderScreen(allRoutes([versioned.route, updateRoute()]), SELECTED);

    await dirtyForm(user);
    await user.click(saveButton());

    await waitFor(() => {
      expect(updateRequests(requests)).toHaveLength(1);
    });

    const sent = updateRequests(requests)[0];

    expect(sent?.headers.get('If-Match')).toBe('token-1');
    expect(sent?.headers.get('Idempotency-Key')).not.toBeNull();
  });

  it('저장에 성공하면 상세를 다시 불러 두 번째 저장이 새 토큰을 싣는다', async () => {
    const versioned = createVersionedDetail();
    const { requests, user } = renderScreen(allRoutes([versioned.route, updateRoute()]), SELECTED);

    await dirtyForm(user, '7');
    const before = detailRequests(requests).length;

    await user.click(saveButton());
    await waitFor(() => {
      expect(updateRequests(requests)).toHaveLength(1);
    });
    await waitFor(() => {
      expect(detailRequests(requests).length).toBe(before + 1);
    });

    await dirtyForm(user, '8');
    await user.click(saveButton());
    await waitFor(() => {
      expect(updateRequests(requests)).toHaveLength(2);
    });

    const tokens = updateRequests(requests).map((request) => request.headers.get('If-Match'));

    expect(tokens[0]).toBe('token-1');
    expect(tokens[1]).not.toBe(tokens[0]);
  });

  it('저장에 성공하면 초안이 서버 응답으로 다시 선다', async () => {
    const saved = { ...routeFixtures[0], minValue: 42, maxValue: 999 };
    const { user } = renderScreen(allRoutes([updateRoute(saved)]), SELECTED);

    await dirtyForm(user, '7');
    await user.click(saveButton());

    await waitFor(() => {
      expect(screen.getByLabelText(t.fields.minValue)).toHaveValue('42');
    });
    expect(screen.getByLabelText(t.fields.maxValue)).toHaveValue('999');
    expect(screen.getByRole('button', { name: t.actions.saveRoute })).toBeDisabled();
  });

  it('고친 것이 없으면 저장이 잠기고 같은 안내를 되풀이하지 않는다', async () => {
    renderScreen(allRoutes(), SELECTED);

    await waitForForm();

    expect(saveButton()).toBeDisabled();
    expect(screen.queryByText(t.actionReasons.saveNoChanges)).toBeNull();
  });

  it('상한이 하한보다 작으면 저장을 눌러도 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes([updateRoute()]), SELECTED);

    const minField = await waitForForm();

    await user.clear(minField);
    await user.type(minField, '500');
    await user.clear(screen.getByLabelText(t.fields.maxValue));
    await user.type(screen.getByLabelText(t.fields.maxValue), '100');
    await user.click(saveButton());

    expect(await screen.findByText(t.validation.maxLessThanMin)).toBeInTheDocument();
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('숫자가 아닌 값은 저장되지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes([updateRoute()]), SELECTED);

    const minField = await waitForForm();

    await user.clear(minField);
    await user.type(minField, 'Infinity');
    await user.click(saveButton());

    expect(await screen.findByText(t.validation.valueNotNumber)).toBeInTheDocument();
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('사업부를 비우면 칸에 「전체 사업부」가 읽힌다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    await waitForForm();
    await clearBusinessUnit(user);

    const pane = await findDetailPane();
    expect(within(pane).getByRole('combobox', { name: t.fields.businessUnit })).toHaveTextContent(
      t.values.allBusinessUnitsOption,
    );
  });
});

describe('ApprovalRouteScreen — 활성 중복 선검사', () => {
  const OTHER_ACTIVE = { ...routeFixtures[0], approvalRouteId: 9005 };

  it('읽기만 하면 조준 조회가 나가지 않는다', async () => {
    const { requests } = renderScreen(allRoutes(), SELECTED);

    await waitForForm();
    expect(detailRequests(requests).length).toBeGreaterThan(0);
    expect(probeRequests(requests)).toHaveLength(0);
  });

  it('고치기 시작하면 조준 조회가 activeOnly=true와 size를 싣고 1회 나간다', async () => {
    const { requests, user } = renderScreen(allRoutes(), SELECTED);

    await dirtyForm(user);

    await waitFor(() => {
      expect(probeRequests(requests)).toHaveLength(1);
    });

    const query = probeRequests(requests)[0]?.url.searchParams;

    expect(query?.get('approvalTypeCode')).toBe('GOODS_ISSUE_DISPOSAL');
    expect(query?.get('activeOnly')).toBe('true');
    expect(query?.get('size')).toBe('100');
    expect(query?.has('businessUnitId')).toBe(false);
  });

  it('같은 유형·사업부로 사용 중인 결재선이 있으면 저장 전에 막힌다', async () => {
    const { requests, user } = renderScreen(allRoutes([probeRoute([OTHER_ACTIVE])]), SELECTED);

    await dirtyForm(user);

    expect(await screen.findByText(t.actionReasons.duplicateActive)).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();

    await user.click(saveButton());

    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('선검사가 자기 자신을 제외한다', async () => {
    const { requests, user } = renderScreen(allRoutes([probeRoute([routeFixtures[0]])]), SELECTED);

    await dirtyForm(user);
    await waitFor(() => {
      expect(probeRequests(requests)).toHaveLength(1);
    });

    expect(screen.queryByText(t.actionReasons.duplicateActive)).not.toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it('사업부를 비우면 전 사업부 공통본만 중복으로 센다', async () => {
    const { user } = renderScreen(allRoutes([probeRoute([routeFixtures[1]])]), SELECTED);

    await waitForForm();
    await clearBusinessUnit(user);

    expect(await screen.findByText(t.actionReasons.duplicateActive)).toBeInTheDocument();
  });

  it('사업부를 지정하면 전 사업부 공통본은 중복이 아니다', async () => {
    const { requests, user } = renderScreen(allRoutes([probeRoute([routeFixtures[1]])]), SELECTED);

    await dirtyForm(user);
    await waitFor(() => {
      expect(probeRequests(requests)).toHaveLength(1);
    });

    expect(screen.queryByText(t.actionReasons.duplicateActive)).not.toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it('조준 조회가 실패하면 「확인하지 못했습니다」가 뜨고 저장이 막히지 않는다', async () => {
    const { user } = renderScreen(allRoutes([failingProbeRoute()]), SELECTED);

    await dirtyForm(user);

    expect(await screen.findByText(t.notes.duplicateUnknown)).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it('조준 조회가 잘리면 판정하지 않고 막지도 않는다', async () => {
    const { user } = renderScreen(allRoutes([probeRoute([OTHER_ACTIVE], { total: 5 })]), SELECTED);

    await dirtyForm(user);

    expect(await screen.findByText(t.notes.duplicateUnknown)).toBeInTheDocument();
    expect(screen.queryByText(t.actionReasons.duplicateActive)).not.toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it('막혔을 때 기존 결재선으로 옮겨 가고 그 길에 추가 조회가 없다', async () => {
    const { requests, user } = renderScreen(allRoutes([probeRoute([OTHER_ACTIVE])]), SELECTED);

    await dirtyForm(user);
    await screen.findByText(t.actionReasons.duplicateActive);

    await user.click(screen.getByRole('button', { name: t.actions.openExisting }));
    await confirmDiscardSwitch(user);

    await waitFor(() => {
      expect(locationText()).toContain('ar=9005');
    });
    expect(probeRequests(requests)).toHaveLength(1);
  });
});

describe('ApprovalRouteScreen — 사용 전환', () => {
  const INACTIVE = { ...routeFixtures[0], isActive: false };

  const openDeactivate = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
    await waitForForm();
    await user.click(screen.getByRole('button', { name: messages.common.deactivate }));
  };

  it('확인 창이 먼저 뜨고 확인하기 전에는 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([activationRoute('deactivate', INACTIVE)]),
      SELECTED,
    );

    await openDeactivate(user);

    expect(activationDialog()).toBeInTheDocument();
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('확인 창이 막히는 것·진행 중 건수·되돌릴 수 있음을 밝힌다', async () => {
    const { user } = renderScreen(allRoutes([activationRoute('deactivate', INACTIVE)]), SELECTED);

    await openDeactivate(user);

    const dialog = activationDialog();

    expect(within(dialog).getByText(t.dialog.deactivateBlocks('폐기 출고'))).toBeInTheDocument();
    expect(within(dialog).getByText(t.dialog.deactivateInProgress(3))).toBeInTheDocument();
    expect(within(dialog).getByText(t.dialog.deactivateReversible)).toBeInTheDocument();
    expect(within(dialog).queryAllByRole('combobox')).toHaveLength(0);
  });

  it('끄기 요청이 상세 토큰을 싣고 본문 없이 나간다', async () => {
    const versioned = createVersionedDetail();
    const { requests, user } = renderScreen(
      allRoutes([versioned.route, activationRoute('deactivate', INACTIVE)]),
      SELECTED,
    );

    await openDeactivate(user);
    await user.click(
      within(activationDialog()).getByRole('button', { name: messages.common.deactivate }),
    );

    await waitFor(() => {
      expect(activationRequests(requests, 'deactivate')).toHaveLength(1);
    });

    const sent = activationRequests(requests, 'deactivate')[0];

    expect(sent?.headers.get('If-Match')).toBe('token-1');
    expect(sent?.headers.get('Idempotency-Key')).not.toBeNull();
    expect(sent?.body).toBeNull();
  });

  it('끄기 성공 뒤 상세를 다시 부르고 이어지는 켜기가 새 토큰을 싣는다', async () => {
    const versioned = createVersionedDetail();
    const { requests, user } = renderScreen(
      allRoutes([
        versioned.route,
        probeRoute(),
        activationRoute('deactivate', INACTIVE),
        activationRoute('activate', routeFixtures[0]),
      ]),
      SELECTED,
    );

    await openDeactivate(user);
    versioned.setBody(INACTIVE);

    const before = detailRequests(requests).length;

    await user.click(
      within(activationDialog()).getByRole('button', { name: messages.common.deactivate }),
    );

    await waitFor(() => {
      expect(detailRequests(requests).length).toBe(before + 1);
    });

    const activateButton = await screen.findByRole('button', { name: t.actions.activate });

    await user.click(activateButton);
    await user.click(within(activationDialog()).getByRole('button', { name: t.actions.activate }));

    await waitFor(() => {
      expect(activationRequests(requests, 'activate')).toHaveLength(1);
    });

    const deactivateToken = activationRequests(requests, 'deactivate')[0]?.headers.get('If-Match');
    const activateToken = activationRequests(requests, 'activate')[0]?.headers.get('If-Match');

    expect(deactivateToken).toBe('token-1');
    expect(activateToken).not.toBe(deactivateToken);
  });

  it('단계가 0이면 「다시 사용」이 잠기고 사유가 보이며 요청이 나가지 않는다', async () => {
    const noSteps = { ...routeFixtures[0], isActive: false, stepCount: 0 };
    const { requests, user } = renderScreen(
      allRoutes([detailRoute(noSteps), probeRoute()]),
      SELECTED,
    );

    const button = await screen.findByRole('button', { name: t.actions.activate });

    expect(button).toBeDisabled();
    expect(screen.getByText(t.actionReasons.activateNoSteps)).toBeInTheDocument();

    await user.click(button);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('활성 중복이면 「다시 사용」이 잠기고 사유가 보인다', async () => {
    const otherActive = { ...routeFixtures[0], approvalRouteId: 9005 };
    const { requests } = renderScreen(
      allRoutes([detailRoute(INACTIVE), probeRoute([otherActive])]),
      SELECTED,
    );

    expect(await screen.findByText(t.actionReasons.activateDuplicate)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.activate })).toBeDisabled();
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('켜기 중복 판정이 폼 값이 아니라 서버 값을 본다', async () => {
    const inactiveWithUnit = { ...routeFixtures[0], isActive: false };
    const clashOnOtherUnit = {
      ...routeFixtures[0],
      approvalRouteId: 9005,
      businessUnitId: 9102,
      isActive: true,
    };
    const { user } = renderScreen(
      allRoutes([detailRoute(inactiveWithUnit), probeRoute([clashOnOtherUnit])]),
      SELECTED,
    );

    expect(await screen.findByRole('button', { name: t.actions.activate })).toBeEnabled();

    const pane = await findDetailPane();

    await user.click(within(pane).getByRole('combobox', { name: t.fields.businessUnit }));
    await user.click(
      screen.getByRole('option', {
        name: `${INACTIVE_BUSINESS_UNIT_LABEL}${t.values.inactiveSuffix}`,
      }),
    );

    expect(await screen.findByText(t.actionReasons.duplicateActive)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.activate })).toBeEnabled();
    expect(screen.queryByText(t.actionReasons.activateDuplicate)).not.toBeInTheDocument();
  });

  it('창이 열린 채 주소로 대상이 바뀌면 창이 닫히고 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([activationRoute('deactivate', INACTIVE)]),
      SELECTED,
      '?ar=9002',
    );

    await openDeactivate(user);
    expect(activationDialog()).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('확인 창의 취소는 요청을 내지 않는다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([activationRoute('deactivate', INACTIVE)]),
      SELECTED,
    );

    await openDeactivate(user);
    await user.click(
      within(activationDialog()).getByRole('button', { name: messages.common.cancel }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('끄기에 성공하면 창이 닫힌다', async () => {
    const versioned = createVersionedDetail();
    const { user } = renderScreen(
      allRoutes([versioned.route, probeRoute(), activationRoute('deactivate', INACTIVE)]),
      SELECTED,
    );

    await openDeactivate(user);
    versioned.setBody(INACTIVE);
    await user.click(
      within(activationDialog()).getByRole('button', { name: messages.common.deactivate }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('끄기에 실패하면 창이 열린 채 사유가 창 안에 선다', async () => {
    const { user } = renderScreen(
      allRoutes([
        failingActivationRoute('deactivate', 409, { conflictCause: 'user', message: '' }),
      ]),
      SELECTED,
    );

    await openDeactivate(user);
    await user.click(
      within(activationDialog()).getByRole('button', { name: messages.common.deactivate }),
    );

    expect(await screen.findByText(messages.conflict.user)).toBeInTheDocument();
    expect(within(activationDialog()).getByText(messages.conflict.user)).toBeInTheDocument();
  });

  it('끄기 성공이 폼 초안을 건드리지 않는다', async () => {
    const versioned = createVersionedDetail();
    const { user } = renderScreen(
      allRoutes([versioned.route, probeRoute(), activationRoute('deactivate', INACTIVE)]),
      SELECTED,
    );

    await dirtyForm(user, '77');
    await user.click(screen.getByRole('button', { name: messages.common.deactivate }));
    versioned.setBody(INACTIVE);
    await user.click(
      within(activationDialog()).getByRole('button', { name: messages.common.deactivate }),
    );

    await screen.findByRole('button', { name: t.actions.activate });

    expect(screen.getByLabelText(t.fields.minValue)).toHaveValue('77');
  });
});

describe('ApprovalRouteScreen — 전송 중', () => {
  const holdSave = (request: Request): boolean =>
    request.method === 'PUT' && isDetailPath(new URL(request.url).pathname);

  it('연타해도 요청이 1회이고 컨트롤이 잠긴다', async () => {
    const { requests, release, user } = renderScreen(
      allRoutes([updateRoute()]),
      SELECTED,
      '',
      holdSave,
    );

    await dirtyForm(user);
    await user.click(saveButton());

    await waitFor(() => {
      expect(updateRequests(requests)).toHaveLength(1);
    });

    expect(screen.getByLabelText(t.fields.minValue)).toBeDisabled();
    expect(screen.getByLabelText(t.fields.maxValue)).toBeDisabled();
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: messages.common.deactivate })).toBeDisabled();
    expect(screen.getByRole('button', { name: '결재선' })).toBeDisabled();

    await user.click(saveButton());

    expect(updateRequests(requests)).toHaveLength(1);

    release();
    await screen.findByRole('status');
  });

  it('전송 중에는 목록 행으로도 대상이 바뀌지 않는다', async () => {
    const { requests, release, user } = renderScreen(
      allRoutes([updateRoute()]),
      SELECTED,
      '',
      holdSave,
    );

    await dirtyForm(user);
    await user.click(saveButton());
    await waitFor(() => {
      expect(updateRequests(requests)).toHaveLength(1);
    });

    await user.click(selectRouteButton('재고 조정', INACTIVE_BUSINESS_UNIT_LABEL));

    expect(locationText()).toContain('ar=9001');
    expect(locationText()).not.toContain('ar=9003');

    release();
    await screen.findByRole('status');
  });
});

describe('ApprovalRouteScreen — 저장 실패 갈래', () => {
  const FIELD_ERROR = {
    errors: [{ scope: 'field', field: 'minValue', code: 'INVALID', message: '합성 필드 오류' }],
  };
  const STATE_LOCKED = {
    errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '합성 상태 잠금' }],
  };
  const CONFLICT = { conflictCause: 'user', message: '' };

  const saveWith = async (route: StubRoute): Promise<RecordedRequest[]> => {
    const { requests, user } = renderScreen(allRoutes([route]), SELECTED);

    await dirtyForm(user, '77');
    await user.click(saveButton());

    return requests;
  };

  it('필드 오류가 그 입력칸에 붙고 입력이 남는다', async () => {
    await saveWith(failingUpdateRoute(400, FIELD_ERROR));

    await screen.findByText('합성 필드 오류');

    expect(screen.getByLabelText(t.fields.minValue)).toHaveAccessibleDescription('합성 필드 오류');
    expect(screen.getByLabelText(t.fields.maxValue)).not.toHaveAccessibleDescription(
      '합성 필드 오류',
    );
    expect(screen.getByLabelText(t.fields.minValue)).toHaveValue('77');
  });

  it('상태 잠금은 재시도를 권하지 않는다', async () => {
    await saveWith(failingUpdateRoute(400, STATE_LOCKED));

    expect(await screen.findByText(messages.stateLocked.title)).toBeInTheDocument();
    expect(screen.getByText('합성 상태 잠금')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.conflict.reloadAction })).toBeNull();
  });

  it('권한 없음은 그 사유를 낸다', async () => {
    await saveWith(failingUpdateRoute(403));

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.conflict.reloadAction })).toBeNull();
  });

  it('409에만 「최신 불러오기」가 붙는다', async () => {
    await saveWith(failingUpdateRoute(409, CONFLICT));

    expect(await screen.findByText(messages.conflict.user)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: messages.conflict.reloadAction }),
    ).toBeInTheDocument();
  });

  it('네트워크 갈래에만 「전달됐는지 확인할 수 없습니다」가 붙는다', async () => {
    const offline: StubRoute = {
      match: (request) => request.method === 'PUT' && isDetailPath(new URL(request.url).pathname),
      respond: () => {
        throw new Error('합성 네트워크 끊김');
      },
    };

    await saveWith(offline);

    expect(await screen.findByText(messages.httpError.offline)).toBeInTheDocument();
    expect(screen.getByText(t.notes.networkUnconfirmed)).toBeInTheDocument();
  });

  it('서버가 거절한 갈래에는 그 안내가 붙지 않는다', async () => {
    await saveWith(failingUpdateRoute(409, CONFLICT));

    expect(await screen.findByText(messages.conflict.user)).toBeInTheDocument();
    expect(screen.queryByText(t.notes.networkUnconfirmed)).not.toBeInTheDocument();
  });

  it('실패해도 입력이 남는다', async () => {
    await saveWith(failingUpdateRoute(409, CONFLICT));

    await screen.findByText(messages.conflict.user);
    expect(screen.getByLabelText(t.fields.minValue)).toHaveValue('77');
  });
});

describe('ApprovalRouteScreen — 배너 매임과 초안 수명', () => {
  const CONFLICT = { conflictCause: 'user', message: '' };

  const failThenSelect = async (
    extra: StubRoute[] = [],
  ): Promise<{
    requests: RecordedRequest[];
    user: ReturnType<typeof userEvent.setup>;
  }> => {
    const { requests, user } = renderScreen(
      allRoutes([...extra, failingUpdateRoute(409, CONFLICT)]),
      SELECTED,
    );

    await dirtyForm(user, '77');
    await user.click(saveButton());
    await screen.findByText(messages.conflict.user);

    return { requests, user };
  };

  it('실패 배너가 대상이 바뀌면 사라진다', async () => {
    const { user } = await failThenSelect();

    await user.click(selectRouteButton('재고 조정', INACTIVE_BUSINESS_UNIT_LABEL));
    await confirmDiscardSwitch(user);

    await waitFor(() => {
      expect(screen.queryByText(messages.conflict.user)).not.toBeInTheDocument();
    });
  });

  it('주소로 대상이 바뀌어도 실패 배너가 사라진다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([failingUpdateRoute(409, CONFLICT)]),
      SELECTED,
      '?ar=9002',
    );

    await dirtyForm(user, '77');
    await user.click(saveButton());
    await screen.findByText(messages.conflict.user);
    expect(updateRequests(requests)).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(screen.queryByText(messages.conflict.user)).not.toBeInTheDocument();
    });
  });

  it('실패 배너가 폼 입력에는 남는다', async () => {
    const { user } = await failThenSelect();

    await user.type(screen.getByLabelText(t.fields.maxValue), '9');

    expect(screen.getByText(messages.conflict.user)).toBeInTheDocument();
  });

  it('대상이 바뀌면 초안이 새 결재선의 값으로 다시 선다', async () => {
    const { user } = renderScreen(allRoutes([detailRoute(routeFixtures[2])]), SELECTED);

    await dirtyForm(user, '77');
    await user.click(selectRouteButton('재고 조정', INACTIVE_BUSINESS_UNIT_LABEL));
    await confirmDiscardSwitch(user);

    await waitFor(() => {
      expect(screen.getByLabelText(t.fields.minValue)).toHaveValue('0');
    });
  });

  it('변경 취소는 파기를 확인한 뒤에 되돌린다', async () => {
    const { requests, user } = renderScreen(allRoutes(), SELECTED);

    await dirtyForm(user, '77');
    await user.click(screen.getByRole('button', { name: t.actions.discardChanges }));

    expect(await screen.findByText(t.dialog.discardBody)).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.minValue)).toHaveValue('77');

    await user.click(screen.getByRole('button', { name: t.actions.discardDraft }));

    await waitFor(() => {
      expect(screen.getByLabelText(t.fields.minValue)).toHaveValue('100');
    });
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('계속 편집을 고르면 친 값이 그대로 남는다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    await dirtyForm(user, '77');
    await user.click(screen.getByRole('button', { name: t.actions.discardChanges }));
    await user.click(screen.getByRole('button', { name: t.actions.keepEditing }));

    await waitFor(() => {
      expect(screen.queryByText(t.dialog.discardBody)).not.toBeInTheDocument();
    });
    expect(screen.getByLabelText(t.fields.minValue)).toHaveValue('77');
  });
});

describe('ApprovalRouteScreen — 전송 중 바깥 주소 이동', () => {
  const holdUpdate = (request: Request): boolean =>
    request.method === 'PUT' && isDetailPath(new URL(request.url).pathname);
  const holdDeactivate = (request: Request): boolean =>
    request.method === 'POST' && isActionPath(new URL(request.url).pathname, 'deactivate');

  const createButton = (): HTMLElement => screen.getByRole('button', { name: '결재선' });

  it('수정이 나가는 중에 대상이 바뀌어도 잠금·무효화·성공 알림이 살아 있다', async () => {
    const { requests, release, user } = renderScreen(
      allRoutes([detailRouteById(), updateRoute()]),
      SELECTED,
      '?ar=9003',
      holdUpdate,
    );

    await dirtyForm(user, '77');
    await user.click(saveButton());
    await waitFor(() => {
      expect(updateRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationText()).toContain('ar=9003');
    });

    expect(createButton()).toBeDisabled();

    const beforeDetail = detailRequests(requests).length;

    release();

    expect(await screen.findByText(messages.common.saved)).toBeInTheDocument();
    await waitFor(() => {
      expect(detailRequests(requests).length).toBeGreaterThan(beforeDetail);
    });
  });

  it('수정 결과가 새 대상의 폼을 덮지 않는다', async () => {
    const saved = { ...routeFixtures[0], minValue: 42, maxValue: 999 };
    const { requests, release, user } = renderScreen(
      allRoutes([detailRouteById(), updateRoute(saved)]),
      SELECTED,
      '?ar=9003',
      holdUpdate,
    );

    await dirtyForm(user, '77');
    await user.click(saveButton());
    await waitFor(() => {
      expect(updateRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await screen.findByRole('button', { name: t.notes.approvalTypeFixed });

    release();
    await screen.findByText(messages.common.saved);

    await waitFor(() => {
      expect(screen.getByLabelText(t.fields.minValue)).toHaveValue('0');
    });
  });

  it('수정이 실패해도 그 결과가 삼켜지지 않고 잠금이 제때 풀린다', async () => {
    const { requests, release, user } = renderScreen(
      allRoutes([
        detailRouteById(),
        failingUpdateRoute(409, { conflictCause: 'user', message: '' }),
      ]),
      SELECTED,
      '?ar=9003',
      holdUpdate,
    );

    await dirtyForm(user, '77');
    await user.click(saveButton());
    await waitFor(() => {
      expect(updateRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    expect(createButton()).toBeDisabled();

    release();

    await waitFor(() => {
      expect(createButton()).toBeEnabled();
    });
    expect(screen.queryByText(messages.conflict.user)).not.toBeInTheDocument();
  });

  it('끄기가 나가는 중에 대상이 바뀌어도 잠금·무효화·성공 알림이 살아 있다', async () => {
    const { requests, release, user } = renderScreen(
      allRoutes([
        detailRouteById(),
        activationRoute('deactivate', { ...routeFixtures[0], isActive: false }),
      ]),
      SELECTED,
      '?ar=9003',
      holdDeactivate,
    );

    await waitForForm();
    await user.click(screen.getByRole('button', { name: messages.common.deactivate }));
    await user.click(
      within(activationDialog()).getByRole('button', { name: messages.common.deactivate }),
    );
    await waitFor(() => {
      expect(activationRequests(requests, 'deactivate')).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationText()).toContain('ar=9003');
    });

    expect(createButton()).toBeDisabled();

    const beforeDetail = detailRequests(requests).length;

    release();

    expect(await screen.findByText(messages.common.saved)).toBeInTheDocument();
    await waitFor(() => {
      expect(detailRequests(requests).length).toBeGreaterThan(beforeDetail);
    });
  });
});

describe('ApprovalRouteScreen — 확인 창이 열린 사이 상태가 뒤집히면', () => {
  it('상태가 그대로면 확인이 요청을 보낸다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([activationRoute('deactivate', { ...routeFixtures[0], isActive: false })]),
      SELECTED,
    );

    await waitForForm();
    await user.click(screen.getByRole('button', { name: messages.common.deactivate }));
    await user.click(
      within(activationDialog()).getByRole('button', { name: messages.common.deactivate }),
    );

    await waitFor(() => {
      expect(activationRequests(requests, 'deactivate')).toHaveLength(1);
    });
  });
});

describe('ApprovalRouteScreen — 「확인하지 못했습니다」의 범위', () => {
  it('꺼진 결재선을 고르기만 하면 조준 조회가 실패해도 안내가 뜨지 않는다', async () => {
    const { requests } = renderScreen(
      allRoutes([detailRoute({ ...routeFixtures[0], isActive: false }), failingProbeRoute()]),
      SELECTED,
    );

    await screen.findByRole('button', { name: t.actions.activate });
    await waitFor(() => {
      expect(probeRequests(requests)).toHaveLength(1);
    });

    expect(screen.queryByText(t.notes.duplicateUnknown)).not.toBeInTheDocument();
  });

  it('고치기 시작하면 그 안내가 선다', async () => {
    const { user } = renderScreen(
      allRoutes([detailRoute({ ...routeFixtures[0], isActive: false }), failingProbeRoute()]),
      SELECTED,
    );

    await dirtyForm(user, '77');

    expect(await screen.findByText(t.notes.duplicateUnknown)).toBeInTheDocument();
  });
});

describe('ApprovalRouteScreen — 전송 중 확인 창에서 나가기', () => {
  const holdDeactivate = (request: Request): boolean =>
    request.method === 'POST' && isActionPath(new URL(request.url).pathname, 'deactivate');

  it('창을 닫아도 전환의 되먹임이 끊기지 않는다', async () => {
    const versioned = createVersionedDetail();
    const { requests, release, user } = renderScreen(
      allRoutes([
        versioned.route,
        probeRoute(),
        activationRoute('deactivate', { ...routeFixtures[0], isActive: false }),
      ]),
      SELECTED,
      '',
      holdDeactivate,
    );

    await waitForForm();
    await user.click(screen.getByRole('button', { name: messages.common.deactivate }));
    await user.click(
      within(activationDialog()).getByRole('button', { name: messages.common.deactivate }),
    );
    await waitFor(() => {
      expect(activationRequests(requests, 'deactivate')).toHaveLength(1);
    });

    versioned.setBody({ ...routeFixtures[0], isActive: false });

    fireEvent(activationDialog(), new Event('cancel', { bubbles: false, cancelable: true }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    expect(screen.getByRole('button', { name: '결재선' })).toBeDisabled();

    const beforeDetail = detailRequests(requests).length;

    release();

    expect(await screen.findByText(messages.common.saved)).toBeInTheDocument();
    await waitFor(() => {
      expect(detailRequests(requests).length).toBeGreaterThan(beforeDetail);
    });
  });
});

describe('ApprovalRouteScreen — 되먹임의 매임은 실패에도 같은 축이다', () => {
  const CONFLICT = { conflictCause: 'user', message: '' };

  const holdUpdate = (request: Request): boolean =>
    request.method === 'PUT' && isDetailPath(new URL(request.url).pathname);

  it('들렀다 돌아온 대상의 거절 사유는 그대로 선다', async () => {
    const { requests, release, user } = renderScreen(
      allRoutes([detailRouteById(), failingUpdateRoute(409, CONFLICT)]),
      SELECTED,
      '?ar=9003',
      holdUpdate,
    );

    await dirtyForm(user, '77');
    await user.click(saveButton());
    await waitFor(() => {
      expect(updateRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationText()).toContain('ar=9003');
    });
    await user.click(screen.getByRole('button', { name: '뒤로' }));
    await waitFor(() => {
      expect(locationText()).toContain('ar=9001');
    });

    release();

    expect(await screen.findByText(messages.conflict.user)).toBeInTheDocument();
  });

  it('남의 필드 오류가 새 대상의 칸에 붙지 않는다', async () => {
    const FIELD_ERROR = {
      errors: [{ scope: 'field', field: 'minValue', code: 'INVALID', message: '합성 필드 오류' }],
    };
    const { requests, release, user } = renderScreen(
      allRoutes([detailRouteById(), failingUpdateRoute(400, FIELD_ERROR)]),
      SELECTED,
      '?ar=9003',
      holdUpdate,
    );

    await dirtyForm(user, '77');
    await user.click(saveButton());
    await waitFor(() => {
      expect(updateRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await screen.findByRole('button', { name: t.notes.approvalTypeFixed });

    release();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '결재선' })).toBeEnabled();
    });

    expect(screen.getByLabelText(t.fields.minValue)).toHaveValue('0');
    expect(screen.queryByText('합성 필드 오류')).not.toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.minValue)).not.toHaveAccessibleDescription(
      '합성 필드 오류',
    );
  });
});

const stepPane = async (): Promise<HTMLElement> =>
  screen.findByRole('region', { name: t.panes.steps });

const addStepButton = (): HTMLElement =>
  screen.getByRole('button', { name: t.actions.confirmAddStep });

const stepRows = (): HTMLElement[] =>
  within(screen.getByRole('region', { name: t.panes.steps })).getAllByRole('row');
const saveStepsButton = (): HTMLElement =>
  screen.getByRole('button', { name: t.actions.saveSteps });

const openAddRow = async (user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> => {
  const pane = await stepPane();

  await user.click(within(pane).getByRole('button', { name: t.actions.addStep }));

  return pane;
};

const addStep = async (
  user: ReturnType<typeof userEvent.setup>,
  label = APPROVER_OPTION_LABEL,
): Promise<void> => {
  const pane = await openAddRow(user);

  await user.click(within(pane).getByRole('combobox', { name: t.fields.approverSelect }));
  await user.click(screen.getByRole('option', { name: label }));
  await user.click(addStepButton());
};

const singleStepFixture = [stepFixtures[0]];

describe('ApprovalRouteScreen — 단계 편집', () => {
  it('승인자를 골라 단계를 더하면 맨 뒤에 한 줄이 는다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    await stepPane();
    expect(stepRows()).toHaveLength(stepFixtures.length + 1);

    await addStep(user);

    expect(stepRows()).toHaveLength(stepFixtures.length + 2);
    expect(screen.getByText('합성 승인자4')).toBeInTheDocument();
    expect(within(stepRows().at(-1) as HTMLElement).getByText('합성 승인자4')).toBeInTheDocument();
    expect(
      within(stepRows()[1] as HTMLElement).getByText('합성 승인자1 · 합성부서 가'),
    ).toBeInTheDocument();
  });

  it('단계를 더하면 「추가되었습니다.」 알림이 뜨고 저장 요청은 나가지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes(), SELECTED);

    await stepPane();
    expect(screen.queryByText(t.notes.stepAdded)).toBeNull();

    await addStep(user);

    expect(await screen.findByText(t.notes.stepAdded)).toBeInTheDocument();
    expect(writeRequests(requests)).toHaveLength(0);
  });

  it('단계를 지우면 그 줄만 사라진다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    await stepPane();
    await user.click(screen.getByRole('button', { name: t.actions.removeStep(2) }));

    expect(screen.queryByText('합성 승인자2 · 합성부서 나')).not.toBeInTheDocument();
    expect(screen.getByText('합성 승인자1 · 합성부서 가')).toBeInTheDocument();
    expect(screen.getByText(t.values.approverUnknown)).toBeInTheDocument();
  });

  it('단계가 하나뿐이면 삭제가 잠기고 사유가 그 버튼의 설명이 된다', async () => {
    renderScreen(allRoutes([stepsRoute(singleStepFixture)]), SELECTED);

    await stepPane();

    const button = screen.getByRole('button', { name: t.actions.removeStep(1) });

    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(t.actionReasons.stepRemoveLast);
  });

  it('순서 이동이 표에 보이는 차례를 바꾼다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    await stepPane();
    await user.click(screen.getAllByRole('button', { name: '아래로 이동' })[0] as HTMLElement);

    const rows = stepRows();

    expect(
      within(rows[1] as HTMLElement).getByText('합성 승인자2 · 합성부서 나'),
    ).toBeInTheDocument();
    expect(
      within(rows[2] as HTMLElement).getByText('합성 승인자1 · 합성부서 가'),
    ).toBeInTheDocument();
  });

  it('이미 있는 승인자를 또 넣으면 경고가 서되 저장이 열린다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    await stepPane();
    await addStep(user, '합성 승인자1 · sample.user1');

    expect(screen.getAllByText(t.notes.approverDuplicateWarning)).toHaveLength(2);
    expect(saveStepsButton()).toBeEnabled();
  });
});

describe('ApprovalRouteScreen — 단계 치환 저장', () => {
  it('치환 본문이 표에 보이는 순서 그대로다', async () => {
    const { requests, user } = renderScreen(allRoutes([stepsReplaceRoute()]), SELECTED);

    await stepPane();
    await user.click(screen.getAllByRole('button', { name: '아래로 이동' })[0] as HTMLElement);
    await user.click(saveStepsButton());

    await waitFor(() => {
      expect(stepsReplaceRequests(requests)).toHaveLength(1);
    });

    expect(stepsReplaceRequests(requests)[0]?.body).toEqual({
      steps: [
        { approverTypeCode: 'USER', approverUserId: 9302 },
        { approverTypeCode: 'USER', approverUserId: 9301 },
        { approverTypeCode: 'USER', approverUserId: 9303 },
      ],
    });
  });

  it('치환 본문에 순서·역할·부서가 없고 구분이 늘 사용자다', async () => {
    const { requests, user } = renderScreen(allRoutes([stepsReplaceRoute()]), SELECTED);

    await stepPane();
    await addStep(user);
    await user.click(saveStepsButton());

    await waitFor(() => {
      expect(stepsReplaceRequests(requests)).toHaveLength(1);
    });

    const body = stepsReplaceRequests(requests)[0]?.body as { steps: Record<string, unknown>[] };

    expect(body.steps).toHaveLength(4);
    for (const step of body.steps) {
      expect(Object.keys(step).sort()).toEqual(['approverTypeCode', 'approverUserId']);
      expect(step.approverTypeCode).toBe('USER');
    }
    expect(body.steps.at(-1)?.approverUserId).toBe(9304);
    expect(body.steps.map((step) => step.approverUserId)).toEqual([9301, 9302, 9303, 9304]);
  });

  it('치환 요청이 상세 경로에서 꺼낸 If-Match와 멱등 키를 싣는다', async () => {
    const versioned = createVersionedDetail();
    const { requests, user } = renderScreen(
      allRoutes([versioned.route, stepsReplaceRoute()]),
      SELECTED,
    );

    await stepPane();
    await addStep(user);
    await user.click(saveStepsButton());

    await waitFor(() => {
      expect(stepsReplaceRequests(requests)).toHaveLength(1);
    });

    const sent = stepsReplaceRequests(requests)[0];

    expect(sent?.headers.get('If-Match')).toBe('token-1');
    expect(sent?.headers.get('Idempotency-Key')).not.toBeNull();
  });

  it('저장에 성공하면 상세를 다시 불러 두 번째 저장이 새 토큰을 싣는다', async () => {
    const versioned = createVersionedDetail();
    const { requests, user } = renderScreen(
      allRoutes([versioned.route, stepsReplaceRoute()]),
      SELECTED,
    );

    await stepPane();
    await addStep(user);
    await user.click(saveStepsButton());
    await screen.findByText(messages.common.saved);

    await addStep(user, '합성 승인자5 · sample.user5');
    await waitFor(() => {
      expect(saveStepsButton()).toBeEnabled();
    });
    await user.click(saveStepsButton());

    await waitFor(() => {
      expect(stepsReplaceRequests(requests)).toHaveLength(2);
    });

    const sent = stepsReplaceRequests(requests);

    expect(sent[0]?.headers.get('If-Match')).toBe('token-1');
    expect(sent[1]?.headers.get('If-Match')).not.toBe(sent[0]?.headers.get('If-Match'));
  });

  it('저장에 성공하면 서버 응답으로 단계 초안을 다시 세운다', async () => {
    const saved = [
      { ...stepFixtures[0], approverName: '합성 승인자9', approverDepartmentName: '합성부서 다' },
    ];
    const { user } = renderScreen(allRoutes([stepsReplaceRoute(saved)]), SELECTED);

    await stepPane();
    await user.click(screen.getByRole('button', { name: t.actions.removeStep(3) }));
    await user.click(saveStepsButton());

    expect(await screen.findByText('합성 승인자9 · 합성부서 다')).toBeInTheDocument();
    await waitFor(() => {
      expect(stepRows()).toHaveLength(2);
    });
  });

  it('단계가 0이면 저장이 잠기고 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([stepsRoute([]), stepsReplaceRoute()]),
      SELECTED,
    );

    await stepPane();

    const button = saveStepsButton();

    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(t.actionReasons.stepSaveNoSteps);

    await user.click(button);

    expect(stepsReplaceRequests(requests)).toHaveLength(0);
  });

  it('승인자를 확인할 수 없는 행이 있으면 저장이 잠기고 요청이 나가지 않는다', async () => {
    const broken = [stepFixtures[0], { ...stepFixtures[1], approverUserId: undefined }];
    const { requests, user } = renderScreen(
      allRoutes([stepsRoute(broken), stepsReplaceRoute()]),
      SELECTED,
    );

    await stepPane();
    await user.click(screen.getAllByRole('button', { name: '아래로 이동' })[0] as HTMLElement);

    const button = saveStepsButton();

    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(t.actionReasons.stepSaveApproverMissing);

    await user.click(button);

    expect(stepsReplaceRequests(requests)).toHaveLength(0);
  });

  it('결재선 폼이 더러우면 단계 저장이 잠기고 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes([stepsReplaceRoute()]), SELECTED);

    await stepPane();
    await user.click(screen.getAllByRole('button', { name: '아래로 이동' })[0] as HTMLElement);

    expect(saveStepsButton()).toBeEnabled();

    await dirtyForm(user);

    const button = saveStepsButton();

    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(t.actionReasons.stepSaveFormDirty);

    await user.click(button);

    expect(stepsReplaceRequests(requests)).toHaveLength(0);
  });

  it('단계를 저장해도 사용자 목록을 다시 부르지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes([stepsReplaceRoute()]), SELECTED);

    await stepPane();
    await waitFor(() => {
      expect(requests.filter((request) => request.url.pathname === USERS_PATH)).toHaveLength(1);
    });

    await user.click(screen.getAllByRole('button', { name: '아래로 이동' })[0] as HTMLElement);
    await user.click(saveStepsButton());
    await screen.findByText(messages.common.saved);

    await waitFor(() => {
      expect(detailRequests(requests).length).toBeGreaterThan(1);
    });
    expect(requests.filter((request) => request.url.pathname === USERS_PATH)).toHaveLength(1);
  });

  it('사용 중지된 승인자가 있어도 저장할 수 있다', async () => {
    const { requests, user } = renderScreen(allRoutes([stepsReplaceRoute()]), SELECTED);

    await stepPane();

    expect(screen.getByText(t.notes.approverInactiveWarning)).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: '아래로 이동' })[0] as HTMLElement);
    await user.click(saveStepsButton());

    await waitFor(() => {
      expect(stepsReplaceRequests(requests)).toHaveLength(1);
    });
  });

  it('저장에 실패하면 사유가 구획 안에 서고 초안이 남는다', async () => {
    const { user } = renderScreen(
      allRoutes([failingStepsReplaceRoute(409, { conflictCause: 'user', message: '' })]),
      SELECTED,
    );

    await stepPane();
    await user.click(screen.getByRole('button', { name: t.actions.removeStep(3) }));
    await user.click(saveStepsButton());

    expect(await screen.findByText(messages.conflict.user)).toBeInTheDocument();
    expect(stepRows()).toHaveLength(3);
  });
});

describe('ApprovalRouteScreen — 단계 초안 수명', () => {
  it('폼을 고쳐도 단계 초안이 그대로다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    await stepPane();
    await user.click(screen.getByRole('button', { name: t.actions.removeStep(3) }));
    await dirtyForm(user);

    expect(stepRows()).toHaveLength(3);
  });

  it('대상이 바뀌면 단계 초안이 서버 값으로 다시 선다', async () => {
    const { user } = renderScreen(allRoutes([detailRouteById()]), SELECTED, '?ar=9003');

    await stepPane();
    await user.click(screen.getByRole('button', { name: t.actions.removeStep(3) }));
    expect(stepRows()).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationText()).toContain('ar=9003');
    });

    await waitFor(() => {
      expect(stepRows()).toHaveLength(stepFixtures.length + 1);
    });
  });

  it('대상이 바뀌면 추가 줄에서 고르던 승인자가 사라진다', async () => {
    const { user } = renderScreen(allRoutes([detailRouteById()]), SELECTED, '?ar=9003');

    await stepPane();
    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationText()).toContain('ar=9003');
    });
    await user.click(screen.getByRole('button', { name: '뒤로' }));
    await waitFor(() => {
      expect(locationText()).toContain('ar=9001');
    });

    const pane = await openAddRow(user);

    await user.click(within(pane).getByRole('combobox', { name: t.fields.approverSelect }));
    await user.click(screen.getByRole('option', { name: APPROVER_OPTION_LABEL }));

    expect(within(pane).getByRole('combobox', { name: t.fields.approverSelect })).toHaveTextContent(
      APPROVER_OPTION_LABEL,
    );

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationText()).toContain('ar=9003');
    });

    await openAddRow(user);
    expect(
      within(screen.getByRole('region', { name: t.panes.steps })).getByRole('combobox', {
        name: t.fields.approverSelect,
      }),
    ).not.toHaveTextContent(APPROVER_OPTION_LABEL);
  });

  it('파기가 두 초안을 함께 되돌린다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    await stepPane();
    await user.click(screen.getByRole('button', { name: t.actions.removeStep(3) }));
    await dirtyForm(user);
    await user.click(screen.getByRole('button', { name: t.actions.discardChanges }));
    await user.click(screen.getByRole('button', { name: t.actions.discardDraft }));

    await waitFor(() => {
      expect(stepRows()).toHaveLength(stepFixtures.length + 1);
    });
    expect(screen.getByLabelText(t.fields.minValue)).toHaveValue('100');
  });
});

describe('ApprovalRouteScreen — 단계 배너의 매임', () => {
  const CONFLICT = { conflictCause: 'user', message: '' };

  const failStepsSave = async (
    search = SELECTED,
    navigateTo = '',
  ): Promise<{ user: ReturnType<typeof userEvent.setup> }> => {
    const { user } = renderScreen(
      allRoutes([detailRouteById(), failingStepsReplaceRoute(409, CONFLICT)]),
      search,
      navigateTo,
    );

    await stepPane();
    await user.click(screen.getAllByRole('button', { name: '아래로 이동' })[0] as HTMLElement);
    await user.click(saveStepsButton());
    await screen.findByText(messages.conflict.user);

    return { user };
  };

  it('단계 실패 배너가 대상을 떠났다 돌아와도 살아 있지 않다', async () => {
    const { user } = await failStepsSave(SELECTED, '?ar=9003');

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationText()).toContain('ar=9003');
    });

    expect(screen.queryByText(messages.conflict.user)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '뒤로' }));
    await waitFor(() => {
      expect(locationText()).toContain('ar=9001');
    });
    await stepPane();

    expect(screen.queryByText(messages.conflict.user)).not.toBeInTheDocument();
  });

  it('단계 실패 배너가 단계를 더 고쳐도 남는다', async () => {
    const { user } = await failStepsSave();

    await user.click(screen.getAllByRole('button', { name: '아래로 이동' })[1] as HTMLElement);
    expect(screen.getByText(messages.conflict.user)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.removeStep(1) }));
    expect(screen.getByText(messages.conflict.user)).toBeInTheDocument();

    await addStep(user);
    expect(screen.getByText(messages.conflict.user)).toBeInTheDocument();
  });
});

describe('ApprovalRouteScreen — 단계 저장이 나가는 중', () => {
  const holdStepsReplace = (request: Request): boolean =>
    request.method === 'PUT' && isStepsPath(new URL(request.url).pathname);

  /** 넷째 쓰기도 공동 잠금에 든다 — 동시에 나가면 뒤엣것이 반드시 409다. */
  it('단계 저장 중에는 결재선 폼의 저장도 잠긴다', async () => {
    const { requests, release, user } = renderScreen(
      allRoutes([stepsReplaceRoute()]),
      SELECTED,
      '',
      holdStepsReplace,
    );

    await stepPane();
    await user.click(screen.getAllByRole('button', { name: '아래로 이동' })[0] as HTMLElement);
    await user.click(saveStepsButton());
    await waitFor(() => {
      expect(stepsReplaceRequests(requests)).toHaveLength(1);
    });

    expect(screen.getByRole('button', { name: '결재선' })).toBeDisabled();
    expect(screen.getByLabelText(t.fields.minValue)).toBeDisabled();

    release();
    await screen.findByText(messages.common.saved);
  });

  it('연타해도 치환 요청이 1회이고 단계 구획이 잠긴다', async () => {
    const { requests, release, user } = renderScreen(
      allRoutes([stepsReplaceRoute()]),
      SELECTED,
      '',
      holdStepsReplace,
    );

    await openAddRow(user);
    await user.click(screen.getAllByRole('button', { name: '아래로 이동' })[0] as HTMLElement);
    await user.click(saveStepsButton());
    await waitFor(() => {
      expect(stepsReplaceRequests(requests)).toHaveLength(1);
    });

    expect(saveStepsButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: t.actions.removeStep(1) })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: t.fields.approverSelect })).toBeDisabled();
    expect(screen.getByRole('button', { name: t.actions.addStep })).toBeDisabled();

    await user.click(saveStepsButton());

    expect(stepsReplaceRequests(requests)).toHaveLength(1);

    release();
    await screen.findByText(messages.common.saved);
  });

  it('나가는 중에 대상이 바뀌어도 잠금·무효화·성공 알림이 살아 있다', async () => {
    const { requests, release, user } = renderScreen(
      allRoutes([detailRouteById(), stepsReplaceRoute()]),
      SELECTED,
      '?ar=9003',
      holdStepsReplace,
    );

    await stepPane();
    await user.click(screen.getAllByRole('button', { name: '아래로 이동' })[0] as HTMLElement);
    await user.click(saveStepsButton());
    await waitFor(() => {
      expect(stepsReplaceRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationText()).toContain('ar=9003');
    });

    expect(screen.getByRole('button', { name: '결재선' })).toBeDisabled();

    const beforeDetail = detailRequests(requests).length;

    release();

    expect(await screen.findByText(messages.common.saved)).toBeInTheDocument();
    await waitFor(() => {
      expect(detailRequests(requests).length).toBeGreaterThan(beforeDetail);
    });
  });

  it('단계 저장 결과가 새 대상의 표를 덮지 않는다', async () => {
    const saved = [
      { ...stepFixtures[0], approverName: '합성 승인자9', approverDepartmentName: '합성부서 다' },
    ];
    const { requests, release, user } = renderScreen(
      allRoutes([detailRouteById(), stepsReplaceRoute(saved)]),
      SELECTED,
      '?ar=9003',
      holdStepsReplace,
    );

    await stepPane();
    await user.click(screen.getAllByRole('button', { name: '아래로 이동' })[0] as HTMLElement);
    await user.click(saveStepsButton());
    await waitFor(() => {
      expect(stepsReplaceRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationText()).toContain('ar=9003');
    });

    release();
    await screen.findByText(messages.common.saved);

    expect(screen.queryByText('합성 승인자9 · 합성부서 다')).not.toBeInTheDocument();
  });
});

describe('ApprovalRouteScreen — 저장하지 않은 편집을 두고 다른 화면으로 (#358)', () => {
  const leave = messages.common.unsavedLeave;
  const OTHER = '/system/users-roles';

  const goTo = async (router: ReturnType<typeof renderScreen>['router']): Promise<void> => {
    await act(async () => {
      await router?.navigate(OTHER);
    });
  };

  const expectLeaveFlow = async ({
    router,
    user,
  }: Pick<ReturnType<typeof renderScreen>, 'router' | 'user'>): Promise<void> => {
    await goTo(router);
    const dialog = within(await screen.findByRole('dialog', { name: leave.title }));
    expect(dialog.getByText(leave.body)).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: /닫기/ })).toBeNull();
    await user.click(dialog.getByRole('button', { name: leave.keep }));
    expect(router?.state.location.pathname).toBe(ROUTE);
    expect(screen.queryByRole('dialog', { name: leave.title })).toBeNull();

    await goTo(router);
    await user.click(
      within(await screen.findByRole('dialog', { name: leave.title })).getByRole('button', {
        name: leave.confirm,
      }),
    );
    await waitFor(() => expect(router?.state.location.pathname).toBe(OTHER));
  };

  it('고른 결재선 정보를 고친 채 다른 화면으로 가면 묻고, 계속 편집은 남고 나가기는 옮긴다', async () => {
    const rendered = renderScreen(allRoutes(), SELECTED);

    await dirtyForm(rendered.user, '77');
    await expectLeaveFlow(rendered);
  });

  it('계속 편집을 누르면 고친 값이 그대로 남는다', async () => {
    const { router, user } = renderScreen(allRoutes(), SELECTED);

    await dirtyForm(user, '77');
    await goTo(router);
    await user.click(
      within(await screen.findByRole('dialog', { name: leave.title })).getByRole('button', {
        name: leave.keep,
      }),
    );

    expect(screen.getByLabelText(t.fields.minValue)).toHaveValue('77');
  });

  it('단계만 고친 채 다른 화면으로 가도 묻는다', async () => {
    const rendered = renderScreen(allRoutes(), SELECTED);

    await stepPane();
    await addStep(rendered.user);
    await expectLeaveFlow(rendered);
  });

  it('등록 팝업에 값을 넣은 채 다른 화면으로 가도 묻는다', async () => {
    const rendered = renderScreen(allRoutes());

    await screen.findByText('재고 조정');
    await rendered.user.click(screen.getByRole('button', { name: '결재선' }));
    const pane = await screen.findByRole('dialog', { name: t.panes.create });
    await rendered.user.type(within(pane).getByLabelText(t.fields.minValue), '5');

    await expectLeaveFlow(rendered);
  });

  const keepEditing = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
    const dialog = within(await screen.findByRole('dialog', { name: leave.title }));
    expect(dialog.getByText(leave.body)).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: /닫기/ })).toBeNull();
    await user.click(dialog.getByRole('button', { name: leave.keep }));
    expect(screen.queryByRole('dialog', { name: leave.title })).toBeNull();
  };

  it('고친 채 다른 결재선 줄을 누르면 묻고, 계속 편집은 선택 · 값을 남기고 나가기는 옮긴다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    await dirtyForm(user, '77');
    await user.click(selectRouteButton('재고 조정', INACTIVE_BUSINESS_UNIT_LABEL));
    await keepEditing(user);
    expect(locationText()).toBe(`${ROUTE}${SELECTED}`);
    expect(screen.getByLabelText(t.fields.minValue)).toHaveValue('77');

    await user.click(selectRouteButton('재고 조정', INACTIVE_BUSINESS_UNIT_LABEL));
    await confirmDiscardSwitch(user);
    await waitFor(() => expect(locationText()).not.toBe(`${ROUTE}${SELECTED}`));
    expect(locationText()).toContain('ar=');
  });

  it('단계만 고친 채 다른 결재선 줄을 눌러도 묻는다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    await stepPane();
    await addStep(user);
    await user.click(selectRouteButton('재고 조정', INACTIVE_BUSINESS_UNIT_LABEL));
    await keepEditing(user);
    expect(locationText()).toBe(`${ROUTE}${SELECTED}`);
    expect(stepRows()).toHaveLength(stepFixtures.length + 2);
  });

  it('고친 채 조회 조건을 적용하면 묻고, 나가기는 조건을 적용한다', async () => {
    const { user } = renderScreen(allRoutes(), SELECTED);

    await dirtyForm(user, '77');
    await user.type(screen.getByLabelText(t.fields.q), 'SAMPLE');
    await user.click(screen.getByRole('button', { name: messages.common.search }));
    await keepEditing(user);
    expect(locationText()).toBe(`${ROUTE}${SELECTED}`);

    await user.click(screen.getByRole('button', { name: messages.common.search }));
    await confirmDiscardSwitch(user);
    await waitFor(() => expect(locationText()).toContain('SAMPLE'));
  });

  it('고친 것이 없으면 묻지 않고 옮긴다', async () => {
    const { router } = renderScreen(allRoutes(), SELECTED);

    await waitForForm();
    await stepPane();
    await goTo(router);

    await waitFor(() => expect(router?.state.location.pathname).toBe(OTHER));
    expect(screen.queryByRole('dialog', { name: leave.title })).toBeNull();
  });
});
