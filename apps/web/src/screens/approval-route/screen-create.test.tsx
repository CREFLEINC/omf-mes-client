import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { approvalTypeLabelOf } from './code-options';
import {
  BUSINESS_UNIT_LABEL,
  businessUnitFixtures,
  createdRouteFixture,
  routeFixtures,
} from './fixtures';
import { ApprovalRouteScreen } from './screen';

vi.mock('./code-options', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./code-options')>();

  return { ...actual, PLACEHOLDER_APPROVAL_TYPE_CODES: ['GOODS_ISSUE_DISPOSAL', 'PURCHASE_ORDER'] };
});

const t = messages.approvalRoute;

const ROUTE = '/system/approval-route';
const ROUTES_PATH = '/app/approval-routes';
const BUSINESS_UNITS_PATH = '/mdm/business-units';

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
  params.has('size') && params.get('size') !== '1' && params.has('approvalTypeCode');
const isProbe = (request: Request): boolean =>
  isGet(request, ROUTES_PATH) && isProbeQuery(new URL(request.url).searchParams);

const isActiveForCreate = (request: Request): boolean => {
  const params = new URL(request.url).searchParams;

  return (
    isGet(request, ROUTES_PATH) &&
    params.get('activeOnly') === 'true' &&
    params.has('size') &&
    params.get('size') !== '1' &&
    !params.has('approvalTypeCode')
  );
};

const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 20, total: items.length },
});

const probeRoute = (items: unknown[] = []): StubRoute => ({
  match: isProbe,
  respond: () => jsonResponse(listBody(items)),
});

const activeForCreateRoute = (
  items: unknown[] = [],
  page: Partial<{ page: number; size: number; total: number }> = {},
): StubRoute => ({
  match: isActiveForCreate,
  respond: () =>
    jsonResponse({ items, page: { page: 1, size: 100, total: items.length, ...page } }),
});

const createRoute = (saved: unknown = createdRouteFixture): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === ROUTES_PATH,
  respond: () => jsonResponse(saved, { status: 201, headers: { ETag: 'collection-token' } }),
});

const allRoutes = (extra: StubRoute[] = []): StubRoute[] => [
  ...extra,
  probeRoute(),
  activeForCreateRoute(),
  createRoute(),
  {
    match: (request) => isGet(request, ROUTES_PATH) && !isProbe(request),
    respond: () => jsonResponse(listBody(routeFixtures)),
  },
  {
    match: (request) =>
      request.method === 'GET' &&
      /^\/app\/approval-routes\/[^/]+$/.test(new URL(request.url).pathname),
    respond: () => jsonResponse(createdRouteFixture, { headers: { ETag: 'detail-token' } }),
  },
  {
    match: (request) =>
      request.method === 'GET' &&
      /^\/app\/approval-routes\/[^/]+\/steps$/.test(new URL(request.url).pathname),
    respond: () => jsonResponse({ items: [] }),
  },
  {
    match: (request) => isGet(request, BUSINESS_UNITS_PATH),
    respond: () => jsonResponse(listBody(businessUnitFixtures)),
  },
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
} => {
  const { fetch, requests, release } = createRecordingFetch(routes, hold);

  renderWithProviders(
    <>
      <ApprovalRouteScreen />
      <LocationProbe />
      <BackProbe />
      <SearchProbe to={navigateTo} />
    </>,
    { fetch, route: `${ROUTE}${search}`, dataRouter: true },
  );

  return { requests, release, user: userEvent.setup() };
};

const listRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter(
    (request) =>
      request.method === 'GET' &&
      request.url.pathname === ROUTES_PATH &&
      !request.url.searchParams.has('size'),
  );

const locationText = (): string => screen.getByTestId('location').textContent ?? '';

const createRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => request.method === 'POST' && request.url.pathname === ROUTES_PATH);

const probeRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => isProbe(new Request(request.url)));
const activeForCreateRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => isActiveForCreate(new Request(request.url)));

const openCreateForm = async (
  user: ReturnType<typeof userEvent.setup>,
  approvalTypeCode = 'PURCHASE_ORDER',
): Promise<HTMLElement> => {
  await screen.findByText('재고 조정');
  await user.click(screen.getByRole('button', { name: '결재선' }));

  const pane = await screen.findByRole('dialog', { name: t.panes.create });

  await user.click(within(pane).getByRole('combobox', { name: t.fields.approvalTypeCode }));
  await user.click(screen.getByRole('option', { name: approvalTypeLabelOf(approvalTypeCode) }));

  return pane;
};

describe('ApprovalRouteScreen(등록) — 값 목록이 차면 등록이 열린다', () => {
  it('선택지가 차면 자리표시 안내가 사라지고 유형을 고를 수 있다', async () => {
    const { user } = renderScreen(allRoutes());

    const pane = await openCreateForm(user);

    expect(within(pane).queryByText(messages.pendingCode.note)).not.toBeInTheDocument();
    expect(within(pane).queryByText(t.actionReasons.createPendingCode)).not.toBeInTheDocument();
    expect(within(pane).getByRole('button', { name: t.actions.submitCreate })).toBeEnabled();
  });

  it('유형을 고르기 전에는 등록이 잠겨 있고 칸이 고르라고 말한다', async () => {
    const { user } = renderScreen(allRoutes());

    await screen.findByText('재고 조정');
    await user.click(screen.getByRole('button', { name: '결재선' }));

    const pane = await screen.findByRole('dialog', { name: t.panes.create });

    expect(within(pane).getByRole('button', { name: t.actions.submitCreate })).toBeDisabled();
    expect(within(pane).queryByText(t.actionReasons.createNoType)).not.toBeInTheDocument();
    expect(
      within(pane).getByRole('combobox', { name: t.fields.approvalTypeCode }),
    ).toHaveTextContent(t.fields.approvalTypePlaceholder);
  });
});

describe('ApprovalRouteScreen(등록) — 요청', () => {
  it('등록 요청이 멱등 키를 싣고 If-Match는 싣지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    const pane = await openCreateForm(user);

    await user.click(within(pane).getByRole('button', { name: t.actions.submitCreate }));

    await waitFor(() => {
      expect(createRequests(requests)).toHaveLength(1);
    });

    const sent = createRequests(requests)[0];

    expect(sent?.headers.get('Idempotency-Key')).not.toBeNull();
    expect(sent?.headers.has('If-Match')).toBe(false);
  });

  it('등록 본문이 네 필드를 명시하고 비운 칸은 null이다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    const pane = await openCreateForm(user);

    await user.click(within(pane).getByRole('button', { name: t.actions.submitCreate }));

    await waitFor(() => {
      expect(createRequests(requests)).toHaveLength(1);
    });

    expect(createRequests(requests)[0]?.body).toEqual({
      approvalTypeCode: 'PURCHASE_ORDER',
      businessUnitId: null,
      minValue: null,
      maxValue: null,
    });
  });

  it('값 구간을 채우면 그 값이 실린다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    const pane = await openCreateForm(user);

    await user.type(within(pane).getByLabelText(t.fields.minValue), '0');
    await user.type(within(pane).getByLabelText(t.fields.maxValue), '500');
    await user.click(within(pane).getByRole('button', { name: t.actions.submitCreate }));

    await waitFor(() => {
      expect(createRequests(requests)).toHaveLength(1);
    });

    expect(createRequests(requests)[0]?.body).toMatchObject({ minValue: 0, maxValue: 500 });
  });
});

describe('ApprovalRouteScreen(등록) — 성공한 뒤', () => {
  it('새 결재선을 열고 히스토리가 한 칸만 는다', async () => {
    const { user } = renderScreen(allRoutes());

    const pane = await openCreateForm(user);

    await user.click(within(pane).getByRole('button', { name: t.actions.submitCreate }));

    await waitFor(() => {
      expect(locationText()).toContain('ar=9004');
    });
    expect(locationText()).not.toContain('new=');

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(locationText()).toContain('new=1');
    });
  });

  it('단계 구획이 빈 상태로 열리고 무엇을 더 해야 하는지 말한다', async () => {
    const { user } = renderScreen(allRoutes());

    const pane = await openCreateForm(user);

    await user.click(within(pane).getByRole('button', { name: t.actions.submitCreate }));

    expect(await screen.findByText(t.empty.noStepsTitle)).toBeInTheDocument();
    expect(screen.getByText(t.empty.noStepsDescription)).toBeInTheDocument();
  });

  it('새 결재선의 상세를 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    const pane = await openCreateForm(user);

    await user.click(within(pane).getByRole('button', { name: t.actions.submitCreate }));

    await waitFor(() => {
      expect(
        requests.filter((request) => request.url.pathname === '/app/approval-routes/9004'),
      ).not.toHaveLength(0);
    });
  });
});

describe('ApprovalRouteScreen(등록) — 활성 중복 선검사', () => {
  it('같은 유형·사업부로 사용 중인 결재선이 있으면 등록 전에 막히고 단추 아래 안내는 없다', async () => {
    const clash = { ...createdRouteFixture, approvalRouteId: 9007, businessUnitId: null };
    const { requests, user } = renderScreen(allRoutes([probeRoute([clash])]));

    const pane = await openCreateForm(user);

    await waitFor(() => {
      expect(
        within(pane).getByRole('button', { name: t.actions.openExisting }),
      ).toBeInTheDocument();
    });
    expect(within(pane).getByRole('button', { name: t.actions.submitCreate })).toBeDisabled();
    expect(screen.queryByText(t.actionReasons.duplicateActive)).toBeNull();
    expect(createRequests(requests)).toHaveLength(0);
  });

  it('유형을 고른 뒤에야 조준 조회가 나간다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await screen.findByText('재고 조정');
    await user.click(screen.getByRole('button', { name: '결재선' }));

    const pane = await screen.findByRole('dialog', { name: t.panes.create });

    expect(probeRequests(requests)).toHaveLength(0);

    await user.click(within(pane).getByRole('combobox', { name: t.fields.approvalTypeCode }));
    await user.click(screen.getByRole('option', { name: 'P/O' }));

    await waitFor(() => {
      expect(probeRequests(requests)).toHaveLength(1);
    });
    expect(probeRequests(requests)[0]?.url.searchParams.get('approvalTypeCode')).toBe(
      'PURCHASE_ORDER',
    );
  });

  it('유형을 고른 뒤 조준 조회가 실패하면 「등록할 때 다시 확인」 안내가 서고 막지 않는다', async () => {
    const { user } = renderScreen(
      allRoutes([{ match: isProbe, respond: () => jsonResponse({}, { status: 500 }) }]),
    );

    await screen.findByText('재고 조정');
    await user.click(screen.getByRole('button', { name: '결재선' }));
    const dialog = await screen.findByRole('dialog', { name: t.panes.create });

    expect(within(dialog).queryByText(t.notes.duplicateUnknownCreate)).toBeNull();

    await user.click(within(dialog).getByRole('combobox', { name: t.fields.approvalTypeCode }));
    await user.click(screen.getByRole('option', { name: approvalTypeLabelOf('PURCHASE_ORDER') }));

    expect(await within(dialog).findByText(t.notes.duplicateUnknownCreate)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: t.actions.submitCreate })).toBeEnabled();
  });

  it('유형을 고른 뒤 중복이 없으면 확인 안내가 서지 않는다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    const dialog = await openCreateForm(user);

    await waitFor(() => {
      expect(probeRequests(requests)).toHaveLength(1);
    });
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: t.actions.submitCreate })).toBeEnabled();
    });
    expect(within(dialog).queryByText(t.notes.duplicateUnknownCreate)).toBeNull();
  });
});

describe('ApprovalRouteScreen(등록) — 성공 뒤 목록', () => {
  it('등록에 성공하면 목록이 다시 와서 방금 만든 결재선을 담는다', async () => {
    let created = false;
    const growingList: StubRoute = {
      match: (request) => isGet(request, ROUTES_PATH) && !isProbe(request),
      respond: () =>
        jsonResponse(listBody(created ? [...routeFixtures, createdRouteFixture] : routeFixtures)),
    };
    const markCreated: StubRoute = {
      match: (request) =>
        request.method === 'POST' && new URL(request.url).pathname === ROUTES_PATH,
      respond: () => {
        created = true;

        return jsonResponse(createdRouteFixture, {
          status: 201,
          headers: { ETag: 'collection-token' },
        });
      },
    };

    const { requests, user } = renderScreen(allRoutes([markCreated, growingList]));

    const pane = await openCreateForm(user);
    const before = listRequests(requests).length;

    await user.click(within(pane).getByRole('button', { name: t.actions.submitCreate }));

    await waitFor(() => {
      expect(listRequests(requests).length).toBeGreaterThan(before);
    });

    const listPane = screen.getByRole('region', { name: t.panes.list });

    await waitFor(() => {
      expect(within(listPane).getByText('P/O')).toBeInTheDocument();
    });
  });
});

describe('ApprovalRouteScreen(등록) — 실패 배너의 매임', () => {
  const REJECTED = {
    errors: [{ scope: 'screen', code: 'SYNTH_REJECTED', message: '합성 등록 거절' }],
  };

  const failingCreateRoute = (): StubRoute => ({
    match: (request) => request.method === 'POST' && new URL(request.url).pathname === ROUTES_PATH,
    respond: () => jsonResponse(REJECTED, { status: 400 }),
  });

  it('등록 실패 배너가 폼을 닫았다 다시 열면 사라진다', async () => {
    const { user } = renderScreen(allRoutes([failingCreateRoute()]), '', '');

    const pane = await openCreateForm(user);

    await user.click(within(pane).getByRole('button', { name: t.actions.submitCreate }));
    expect(await screen.findByText('합성 등록 거절')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(locationText()).not.toContain('new=');
    });

    await user.click(screen.getByRole('button', { name: '결재선' }));

    const reopened = await screen.findByRole('dialog', { name: t.panes.create });

    expect(within(reopened).getByRole('button', { name: t.actions.submitCreate })).toBeDisabled();
    expect(screen.queryByText('합성 등록 거절')).not.toBeInTheDocument();
  });
});

describe('ApprovalRouteScreen(등록) — 전송 중 바깥 주소 이동', () => {
  const holdCreate = (request: Request): boolean =>
    request.method === 'POST' && new URL(request.url).pathname === ROUTES_PATH;

  it('등록이 나가는 중에 대상이 바뀌어도 잠금이 살아 있고 만든 결재선으로 옮겨 간다', async () => {
    const { requests, release, user } = renderScreen(allRoutes(), '', '', holdCreate);

    const pane = await openCreateForm(user);

    await user.click(within(pane).getByRole('button', { name: t.actions.submitCreate }));
    await waitFor(() => {
      expect(createRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: '주소 이동' }));
    await waitFor(() => {
      expect(locationText()).not.toContain('new=');
    });

    expect(screen.getByRole('button', { name: '결재선' })).toBeDisabled();

    release();

    expect(await screen.findByText(messages.common.created)).toBeInTheDocument();
    await waitFor(() => {
      expect(locationText()).toContain('ar=9004');
    });
  });
});

describe('ApprovalRouteScreen(등록) — 이미 쓰는 승인 유형 감추기', () => {
  const openDialog = async (user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> => {
    await screen.findByText('재고 조정');
    await user.click(screen.getByRole('button', { name: '결재선' }));

    return screen.findByRole('dialog', { name: t.panes.create });
  };

  const typeOptionNames = async (
    user: ReturnType<typeof userEvent.setup>,
    dialog: HTMLElement,
  ): Promise<string[]> => {
    const trigger = within(dialog).getByRole('combobox', { name: t.fields.approvalTypeCode });
    await user.click(trigger);
    const names = ['GOODS_ISSUE_DISPOSAL', 'PURCHASE_ORDER']
      .map(approvalTypeLabelOf)
      .filter((name) => screen.queryByRole('option', { name }) !== null);
    await user.click(trigger);

    return names;
  };

  const BU_ID = 9101;

  const activePurchaseOrder = (businessUnitId: number | null) => ({
    ...createdRouteFixture,
    approvalRouteId: 9010,
    approvalTypeCode: 'PURCHASE_ORDER',
    businessUnitId,
    isActive: true,
  });

  it('유형 없이 사용 중 결재선만 한 번 부른다', async () => {
    const { requests, user } = renderScreen(allRoutes());

    await openDialog(user);

    await waitFor(() => {
      expect(activeForCreateRequests(requests)).toHaveLength(1);
    });
    const params = activeForCreateRequests(requests)[0]?.url.searchParams;
    expect(params?.get('activeOnly')).toBe('true');
    expect(params?.get('size')).toBe('100');
    expect(params?.has('businessUnitId')).toBe(false);
  });

  it('전체 사업부에 이미 쓰는 유형은 선택지에 없고 다른 유형은 남는다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([activeForCreateRoute([activePurchaseOrder(null)])]),
    );

    const dialog = await openDialog(user);
    await waitFor(() => {
      expect(activeForCreateRequests(requests)).toHaveLength(1);
    });

    await waitFor(async () => {
      const names = await typeOptionNames(user, dialog);
      expect(names).not.toContain(approvalTypeLabelOf('PURCHASE_ORDER'));
      expect(names).toContain(approvalTypeLabelOf('GOODS_ISSUE_DISPOSAL'));
    });
  });

  it('다른 사업부에서만 쓰는 유형은 전체 사업부 등록에 남는다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([activeForCreateRoute([activePurchaseOrder(BU_ID)])]),
    );

    const dialog = await openDialog(user);
    await waitFor(() => {
      expect(activeForCreateRequests(requests)).toHaveLength(1);
    });

    expect(await typeOptionNames(user, dialog)).toContain(approvalTypeLabelOf('PURCHASE_ORDER'));
  });

  it('사업부를 바꿔 고른 유형이 그 사업부에서 이미 쓰이면 유형이 비워진다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([activeForCreateRoute([activePurchaseOrder(BU_ID)])]),
    );

    const dialog = await openCreateForm(user, 'PURCHASE_ORDER');
    await waitFor(() => {
      expect(activeForCreateRequests(requests)).toHaveLength(1);
    });
    const typeBox = within(dialog).getByRole('combobox', { name: t.fields.approvalTypeCode });
    expect(typeBox).toHaveTextContent(approvalTypeLabelOf('PURCHASE_ORDER'));

    await user.click(within(dialog).getByRole('combobox', { name: t.fields.businessUnit }));
    await user.click(await screen.findByRole('option', { name: BUSINESS_UNIT_LABEL }));

    await waitFor(() => {
      expect(typeBox).not.toHaveTextContent(approvalTypeLabelOf('PURCHASE_ORDER'));
    });
    expect(within(dialog).getByRole('button', { name: t.actions.submitCreate })).toBeDisabled();
    expect(await typeOptionNames(user, dialog)).not.toContain(
      approvalTypeLabelOf('PURCHASE_ORDER'),
    );
  });

  it('모든 유형이 쓰이면 선택칸을 펼쳐도 고를 유형이 없다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([
        activeForCreateRoute([
          activePurchaseOrder(null),
          {
            ...activePurchaseOrder(null),
            approvalRouteId: 9011,
            approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
          },
        ]),
      ]),
    );

    const dialog = await openDialog(user);
    await waitFor(() => {
      expect(activeForCreateRequests(requests)).toHaveLength(1);
    });

    await user.click(within(dialog).getByRole('combobox', { name: t.fields.approvalTypeCode }));

    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    expect(screen.queryAllByRole('option')).toHaveLength(0);
  });

  it('조회가 잘리면 아무 유형도 감추지 않는다', async () => {
    const { requests, user } = renderScreen(
      allRoutes([activeForCreateRoute([activePurchaseOrder(null)], { total: 150 })]),
    );

    const dialog = await openDialog(user);
    await waitFor(() => {
      expect(activeForCreateRequests(requests)).toHaveLength(1);
    });

    const names = await typeOptionNames(user, dialog);
    expect(names).toContain(approvalTypeLabelOf('PURCHASE_ORDER'));
    expect(names).toContain(approvalTypeLabelOf('GOODS_ISSUE_DISPOSAL'));
  });
});
