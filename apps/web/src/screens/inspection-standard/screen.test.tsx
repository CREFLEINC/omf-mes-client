import { messages } from '@omf-mes/i18n';
import type { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { inspectionPlanFixtures, inspectionPlanVersionFixtures } from './fixtures';
import { SessionProvider } from '../../patterns/session';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { InspectionStandardScreen } from './screen';

const oaSheet = vi.hoisted(() => ({ on: false }));
vi.mock('./type-options', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./type-options')>()),
  useSheetForPqc: () => oaSheet.on,
}));

const ROUTE = '/master-data/inspection-standard';
const t = messages.inspectionStandard;
const sheetT = messages.inspectionSheetTemplate;

const PLANS_PATH = '/quality/inspection-plans';

interface RecordedRequest {
  method: string;
  url: URL;
  headers: Headers;
  body: string;
}

const createRecordingFetch = (
  routes: StubRoute[],
): { fetch: StubFetch; requests: RecordedRequest[] } => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch(routes);

  const fetch: StubFetch = async (request) => {
    requests.push({
      method: request.method,
      url: new URL(request.url),
      headers: new Headers(request.headers),
      body: request.method === 'GET' ? '' : await request.clone().text(),
    });

    return stub(request);
  };

  return { fetch, requests };
};

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

interface PageStub {
  page: number;
  size: number;
  total: number;
}

const DEFAULT_PAGE: PageStub = { page: 1, size: 50, total: inspectionPlanFixtures.length };

const planListRoute = (
  items = inspectionPlanFixtures,
  pageMeta: PageStub = DEFAULT_PAGE,
): StubRoute => ({
  match: (request) => isGet(request, PLANS_PATH),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

const renderScreen = (
  routes: StubRoute[],
  search = '',
): {
  requests: RecordedRequest[];
  user: ReturnType<typeof userEvent.setup>;
  queryClient: QueryClient;
  router: ReturnType<typeof renderWithProviders>['router'];
} => {
  const { fetch, requests } = createRecordingFetch(routes);
  const { queryClient, router } = renderWithProviders(
    <SessionProvider>
      <InspectionStandardScreen />
    </SessionProvider>,
    {
      session: SYNTHETIC_SESSION,
      fetch,
      route: `${ROUTE}${search}`,
      dataRouter: true,
    },
  );

  return { requests, user: userEvent.setup(), queryClient, router };
};

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

const planRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, PLANS_PATH).filter((r) => r.url.searchParams.get('size') !== '1');

const planPane = (): HTMLElement => screen.getByRole('region', { name: '검사 기준' });

describe('InspectionStandardScreen — 기준 목록 조회', () => {
  it('화면에 들어오면 목록 요청이 한 번 나가고 조건이 없으면 쿼리도 없다', async () => {
    const { requests } = renderScreen([planListRoute()]);

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ })).toBeInTheDocument();

    const first = planRequests(requests);
    expect(first).toHaveLength(1);
    expect(first[0]?.url.search).toBe('');
  });

  it('서버 응답의 기준을 표에 그린다', async () => {
    renderScreen([planListRoute()]);

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /, 합성 검사기준 B$/ })).toBeInTheDocument();
    expect(screen.queryByText('합성 검사기준 A')).not.toBeInTheDocument();
    expect(screen.getByText('IQC')).toBeInTheDocument();
  });

  it('주소의 검색어와 고른 검사 유형이 요청 쿼리에 실린다', async () => {
    const { requests, user } = renderScreen([planListRoute()], '?q=SYN-PLAN-02');
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(
      within(screen.getByRole('search')).getByRole('combobox', { name: '검사 유형 선택' }),
    );
    await user.click(screen.getByRole('option', { name: 'PQC' }));
    await user.click(within(screen.getByRole('search')).getByRole('button', { name: '조회' }));

    const last = planRequests(requests).at(-1);
    expect(last?.url.searchParams.get('q')).toBe('SYN-PLAN-02');
    expect(last?.url.searchParams.get('inspectionTypeCode')).toBe('PQC');
  });

  it('XRF 필터는 접기 안에 기본 해제로 있고 체크·조건 해제가 서버 조회에 반영된다', async () => {
    const { requests, user } = renderScreen([planListRoute()]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });
    const checkbox = screen.getByLabelText(t.filters.hasXrf);
    expect(checkbox).not.toBeChecked();
    expect(checkbox).not.toBeVisible();
    expect(planRequests(requests)[0]?.url.searchParams.has('hasXrf')).toBe(false);
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    expect(checkbox).toBeVisible();
    await user.click(checkbox);
    await waitFor(() =>
      expect(planRequests(requests).at(-1)?.url.searchParams.get('hasXrf')).toBe('true'),
    );
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.close }));
    await user.click(screen.getByRole('button', { name: t.filters.chipRemoveXrf }));
    await waitFor(() =>
      expect(planRequests(requests).at(-1)?.url.searchParams.has('hasXrf')).toBe(false),
    );
  });

  it('미사용 포함이 꺼져 있으면 includeInactive를 싣지 않는다', async () => {
    const { requests } = renderScreen([planListRoute()]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    expect(planRequests(requests)[0]?.url.searchParams.has('includeInactive')).toBe(false);
  });

  it('상태를 확정으로 거르면 가장 높은 버전이 작성중인 기준은 빠진다', async () => {
    renderScreen([planListRoute(), versionListRoute(), ...lookupRoutes()], '?vstatus=confirmed');

    expect(await screen.findByText('조건에 맞는 검사 기준이 없습니다')).toBeInTheDocument();
    expect(screen.getByText('상태: 확정')).toBeInTheDocument();
  });

  it('상태를 작성중으로 거르면 기준이 남는다', async () => {
    renderScreen([planListRoute(), versionListRoute(), ...lookupRoutes()], '?vstatus=draft');

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ })).toBeInTheDocument();
  });

  it('상태로 거른 목록은 쪽을 넘겨도 기준 · 버전 목록을 다시 받지 않는다(성능 점검 중-1)', async () => {
    const many = Array.from({ length: 60 }, (_, index) => ({
      ...inspectionPlanFixtures[0]!,
      inspectionPlanId: 3100 + index,
      inspectionPlanCode: `SYN-MANY-${String(index).padStart(2, '0')}`,
      inspectionPlanName: `합성 다수 ${String(index).padStart(2, '0')}`,
    }));
    const { requests, user, queryClient } = renderScreen(
      [
        planListRoute(many, { page: 1, size: 100, total: 60 }),
        versionListRoute(),
        ...lookupRoutes(),
      ],
      '?vstatus=draft',
    );
    queryClient.setQueryDefaults(['inspection-plans'], { staleTime: 30_000 });
    queryClient.setQueryDefaults(['inspection-plan-versions'], { staleTime: 30_000 });
    expect(await screen.findByRole('button', { name: /, 합성 다수 00$/ })).toBeInTheDocument();
    await waitFor(() => {
      expect(requestsTo(requests, VERSIONS_PATH)).toHaveLength(60);
    });
    const planCount = planRequests(requests).length;

    await user.click(within(planPane()).getByRole('button', { name: '다음' }));

    expect(await screen.findByRole('button', { name: /, 합성 다수 59$/ })).toBeInTheDocument();
    expect(planRequests(requests)).toHaveLength(planCount);
    expect(requestsTo(requests, VERSIONS_PATH)).toHaveLength(60);
  });

  it('예전 주소의 미승인 조건은 무시하고 승인된 기준도 보인다', async () => {
    renderScreen([planListRoute()], '?inactive=1&unapproved=1');

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 C$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /, 합성 검사기준 A$/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '미승인 조건 제거' })).not.toBeInTheDocument();
  });

  it('미사용만 보기는 미사용인 기준만 남기고 includeInactive=true 로 받는다', async () => {
    const { requests } = renderScreen([planListRoute()], '?inactive=1&usage=off');

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 C$/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /, 합성 검사기준 A$/ })).not.toBeInTheDocument();
    expect(planRequests(requests)[0]?.url.searchParams.get('includeInactive')).toBe('true');
  });

  it('조회 조건은 주소에 남는다 — 새로고침·공유가 같은 결과를 낸다', async () => {
    const { requests } = renderScreen([planListRoute()], '?q=SYN&type=OQC&inactive=1');
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    const first = planRequests(requests)[0];
    expect(first?.url.searchParams.get('q')).toBe('SYN');
    expect(first?.url.searchParams.get('inspectionTypeCode')).toBe('OQC');
    expect(first?.url.searchParams.get('includeInactive')).toBe('true');
  });

  it('접힌 상태 조건 칩의 ×가 그 조건만 풀고 다시 조회한다', async () => {
    const { requests, user } = renderScreen(
      [planListRoute(), versionListRoute(), ...lookupRoutes()],
      '?q=SYN&vstatus=confirmed',
    );
    await screen.findByText('조건에 맞는 검사 기준이 없습니다');
    expect(screen.getByText('검색어: SYN')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '상태 조건 제거' }));

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ })).toBeInTheDocument();
    expect(planRequests(requests).at(-1)?.url.searchParams.get('q')).toBe('SYN');
  });

  it('조회에 실패하면 표와 빈 상태 대신 오류 배너와 다시 시도가 뜬다', async () => {
    renderScreen([
      {
        match: (request) => isGet(request, PLANS_PATH),
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);

    expect(await screen.findByText('목록을 불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('등록된 검사 기준이 없습니다')).not.toBeInTheDocument();
    expect(
      screen.getByText('잠시 뒤 재시도하세요. 지속적인 요청 불가 시 담당자에게 문의하세요.'),
    ).toBeInTheDocument();
  });

  it('403이면 권한 안내를 낸다', async () => {
    renderScreen([
      {
        match: (request) => isGet(request, PLANS_PATH),
        respond: () => jsonResponse({ message: '' }, { status: 403 }),
      },
    ]);

    expect(
      await screen.findByText(
        '이 작업을 수행할 권한이 없습니다. 권한이 필요하면 담당자에게 문의하세요.',
      ),
    ).toBeInTheDocument();
  });

  it('네트워크가 끊기면 연결 안내를 낸다', async () => {
    renderWithProviders(
      <SessionProvider>
        <InspectionStandardScreen />
      </SessionProvider>,
      {
        session: SYNTHETIC_SESSION,
        fetch: () => Promise.reject(new Error('네트워크 실패')),
        route: ROUTE,
        dataRouter: true,
      },
    );

    expect(
      await screen.findByText('네트워크 연결이 끊겼습니다. 연결을 확인한 뒤 다시 시도하세요.'),
    ).toBeInTheDocument();
  });

  it('다시 시도를 누르면 목록 요청이 한 번 더 나간다', async () => {
    const { requests, user } = renderScreen([
      {
        match: (request) => isGet(request, PLANS_PATH),
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);

    await user.click(await screen.findByRole('button', { name: '다시 시도' }));

    expect(planRequests(requests).length).toBeGreaterThan(1);
  });

  it('조건이 없는 0건이면 첫 등록을 권하고 조건 안내를 내지 않는다', async () => {
    renderScreen([planListRoute([], { page: 1, size: 50, total: 0 })]);

    expect(await screen.findByText('등록된 검사 기준이 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('조건에 맞는 검사 기준이 없습니다')).not.toBeInTheDocument();
  });

  it('조건이 걸린 0건이면 조건을 줄이라고 안내하고 초기화를 낸다', async () => {
    const { requests, user } = renderScreen(
      [planListRoute([], { page: 1, size: 50, total: 0 })],
      '?q=없는코드',
    );

    expect(await screen.findByText('조건에 맞는 검사 기준이 없습니다')).toBeInTheDocument();

    const emptyState = screen.getByText('조건에 맞는 검사 기준이 없습니다').closest('div');
    await user.click(within(emptyState as HTMLElement).getByRole('button', { name: '초기화' }));

    expect(planRequests(requests).at(-1)?.url.search).toBe('');
  });
});

describe('InspectionStandardScreen — 쪽 이동', () => {
  it('다음을 누르면 page가 오르고 요청에 실린다', async () => {
    const { requests, user } = renderScreen([
      planListRoute(inspectionPlanFixtures, { page: 1, size: 50, total: 240 }),
    ]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(within(planPane()).getByRole('button', { name: '다음' }));

    expect(planRequests(requests).at(-1)?.url.searchParams.get('page')).toBe('2');
  });

  it('첫 쪽에서는 이전이 비활성이다', async () => {
    renderScreen([planListRoute(inspectionPlanFixtures, { page: 1, size: 50, total: 240 })]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    expect(within(planPane()).getByRole('button', { name: '이전' })).toBeDisabled();
    expect(within(planPane()).getByRole('button', { name: '다음' })).toBeEnabled();
  });

  it('마지막 쪽에서는 다음이 비활성이다', async () => {
    renderScreen(
      [planListRoute(inspectionPlanFixtures, { page: 5, size: 50, total: 203 })],
      '?page=5',
    );
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    expect(within(planPane()).getByRole('button', { name: '다음' })).toBeDisabled();
    expect(within(planPane()).getByRole('button', { name: '이전' })).toBeEnabled();
  });

  it('전체가 쪽 크기의 배수여도 마지막 쪽에서 다음이 비활성이다', async () => {
    renderScreen(
      [planListRoute(inspectionPlanFixtures, { page: 2, size: 3, total: 6 })],
      '?page=2',
    );
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    expect(within(planPane()).getByRole('button', { name: '다음' })).toBeDisabled();
  });

  it('전체 0건이면 범위를 지어내지 않는다', async () => {
    renderScreen([planListRoute([], { page: 1, size: 50, total: 0 })]);

    expect(await screen.findByText('총 0건')).toBeInTheDocument();
  });

  it('조건이 바뀌면 주소에서 page·plan·ver가 사라진다', async () => {
    const { requests, user } = renderScreen(
      [planListRoute(inspectionPlanFixtures, { page: 3, size: 50, total: 240 })],
      '?page=3&plan=3001&ver=4001',
    );
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await user.click(
      within(screen.getByRole('search')).getByRole('combobox', { name: '검사 유형 선택' }),
    );
    await user.click(screen.getByRole('option', { name: 'PQC' }));

    const last = planRequests(requests).at(-1);
    expect(last?.url.searchParams.get('inspectionTypeCode')).toBe('PQC');
    expect(last?.url.searchParams.has('page')).toBe(false);
    expect(screen.queryByRole('button', { name: /, 합성 검사기준 A$/ })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('쪽을 옮기면 기준·버전 선택이 주소에서 사라진다', async () => {
    const { user } = renderScreen(
      [planListRoute(inspectionPlanFixtures, { page: 1, size: 50, total: 240 })],
      '?plan=3001&ver=4001',
    );

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ })).toHaveAttribute(
      'aria-current',
      'true',
    );

    await user.click(within(planPane()).getByRole('button', { name: '다음' }));

    expect(screen.getByRole('button', { name: /, 합성 검사기준 A$/ })).not.toHaveAttribute(
      'aria-current',
    );
  });
});

describe('InspectionStandardScreen — 기준 선택', () => {
  it('기준코드를 누르면 그 행에 선택 표식이 붙는다', async () => {
    const { user } = renderScreen([planListRoute()]);

    await user.click(await screen.findByRole('button', { name: /, 합성 검사기준 B$/ }));

    expect(screen.getByRole('button', { name: /, 합성 검사기준 B$/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('주소의 plan으로 선택이 복원된다', async () => {
    renderScreen([planListRoute()], '?plan=3003');

    expect(await screen.findByRole('button', { name: /, 합성 검사기준 C$/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('기준을 고르기 전에는 중·우 구획이 선택 안내를 낸다', async () => {
    renderScreen([planListRoute()]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    expect(screen.getByText('검사 기준을 선택하세요')).toBeInTheDocument();
    expect(screen.getByText('목록에서 선택하면 상세 정보가 표시됩니다.')).toBeInTheDocument();
  });
});

const PLAN_DETAIL_PATH = '/quality/inspection-plans/3001';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface EditabilityStub {
  codeEditable: boolean;
  reason: 'EDITABLE' | 'REFERENCED' | 'NOT_COUNTABLE' | 'RECEIVED_FROM_ERP';
  referenceCount?: number | null;
}

const DEFAULT_EDITABILITY: EditabilityStub = { codeEditable: true, reason: 'EDITABLE' };

const planDetailRoute = (
  plan = inspectionPlanFixtures[0]!,
  editability: EditabilityStub = DEFAULT_EDITABILITY,
  etag = '"7"',
): StubRoute => ({
  match: (request) => isGet(request, `${PLANS_PATH}/${String(plan.inspectionPlanId)}`),
  respond: () =>
    jsonResponse(
      { inspectionPlan: plan, editability, defectCodes: [] },
      { headers: { ETag: etag } },
    ),
});

const itemOptionsRoute = (): StubRoute => ({
  match: (request) => isGet(request, '/mdm/items'),
  respond: () =>
    jsonResponse({
      items: [
        {
          itemId: 5001,
          itemCode: 'SYN-ITEM-01',
          itemName: '합성 품목 A',
          itemTypeCode: 'PRODUCT',
          baseUomId: 41,
          lotControlled: true,
          serialControlTypeCode: 'NONE',
          shelfLifeDays: null,
          inspectionRequired: true,
          fifoPolicyCode: 'FIFO',
          negativeStockAllowed: false,
          storageConditionCode: null,
          openedShelfLifeHours: null,
          isActive: true,
        },
        {
          itemId: 5002,
          itemCode: 'SYN-ITEM-02',
          itemName: '합성 품목 B',
          itemTypeCode: 'PRODUCT',
          baseUomId: 41,
          lotControlled: true,
          serialControlTypeCode: 'NONE',
          shelfLifeDays: null,
          inspectionRequired: true,
          fifoPolicyCode: 'FIFO',
          negativeStockAllowed: false,
          storageConditionCode: null,
          openedShelfLifeHours: null,
          isActive: true,
        },
      ],
      page: { page: 1, size: 50, total: 2 },
    }),
});

const routingOptionsRoute = (): StubRoute => ({
  match: (request) => isGet(request, '/planning/routings'),
  respond: () =>
    jsonResponse({
      items: [
        {
          routingId: 7003,
          itemId: 5001,
          routingCode: 'SYN-ROUTE-01',
          routingVersion: 3,
          statusCode: 'DRAFT',
          effectiveFrom: '2026-03-01',
          effectiveTo: null,
        },
      ],
    }),
});

const planSaveRoute = (
  respond: StubRoute['respond'] = () => jsonResponse(inspectionPlanFixtures[0]),
): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' && new URL(request.url).pathname === PLAN_DETAIL_PATH,
  respond,
});

const planCreateRoute = (
  respond: StubRoute['respond'] = () =>
    jsonResponse(
      { ...inspectionPlanFixtures[0], inspectionPlanId: 3010, inspectionPlanCode: 'SYN-PLAN-10' },
      { status: 201 },
    ),
): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === PLANS_PATH,
  respond,
});

const CODE_VALUES: Record<string, { code: string; codeName: string }[]> = {
  INSPECTION_FREQUENCY: [
    { code: 'WORK_ORDER', codeName: '작업지시' },
    { code: 'PRODUCTION_LOT', codeName: '생산 LOT' },
  ],
  INSPECTION_FREQUENCY_INTERVAL_UOM: [
    { code: 'HOUR', codeName: '시간' },
    { code: 'QUANTITY', codeName: '수량' },
  ],
  INSPECTION_ITEM_SPEC_DATA_TYPE: [
    { code: 'NUMERIC', codeName: '수치' },
    { code: 'TEXT', codeName: '텍스트' },
    { code: 'BOOLEAN', codeName: '불리언' },
  ],
  INSPECTION_ITEM_SPEC_METHOD: [
    { code: 'VISUAL', codeName: '육안' },
    { code: 'MEASUREMENT', codeName: '측정' },
    { code: 'FUNCTIONAL', codeName: '기능' },
  ],
};

const codeValuesRoute = (): StubRoute => ({
  match: (request) => isGet(request, '/mdm/code-values'),
  respond: (request) => {
    const group = new URL(request.url).searchParams.get('codeGroupCode') ?? '';
    const items = (CODE_VALUES[group] ?? []).map((value, index) => ({
      codeValueId: 9000 + index,
      codeGroupId: 1,
      code: value.code,
      codeName: value.codeName,
      displayOrder: index + 1,
      isActive: true,
    }));

    return jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
  },
});

const lookupRoutes = (): StubRoute[] => [
  itemOptionsRoute(),
  routingOptionsRoute(),
  codeValuesRoute(),
];

const planForm = (): HTMLElement => screen.getByRole('region', { name: '기준 정보' });

const createForm = (): HTMLElement =>
  within(screen.getByRole('dialog', { name: '검사 기준 등록' })).getByRole('region', {
    name: '기준 정보',
  });

const pickPlanItem = async (user: ReturnType<typeof userEvent.setup>, itemCode: string) => {
  const form = screen.queryByRole('dialog') === null ? planForm() : createForm();
  await user.click(within(form).getByRole('combobox', { name: '품목' }));
  await user.click(await screen.findByRole('option', { name: new RegExp(itemCode) }));
};

const renderSelectedPlan = (extraRoutes: StubRoute[] = [], search = '?plan=3001') =>
  renderScreen([planListRoute(), planDetailRoute(), ...lookupRoutes(), ...extraRoutes], search);

const conditionRegion = (): HTMLElement =>
  screen.queryByRole('region', { name: '버전 정보' }) ??
  screen.getByRole('region', { name: t.versionSection.conditionsTitle });

const openConditionEdit = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(await screen.findByRole('button', { name: t.editMode.start }));
  await screen.findByRole('combobox', { name: t.detail.defaultSkipLabel });
};

const pickDefaultSkip = async (
  user: ReturnType<typeof userEvent.setup>,
  value: 'Y' | 'N',
): Promise<void> => {
  await user.click(screen.getByRole('combobox', { name: t.detail.defaultSkipLabel }));
  await user.click(screen.getByRole('option', { name: value }));
};

const saveConditions = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getAllByRole('button', { name: t.actions.tempSave })[0]!);
};

describe('InspectionStandardScreen — 기준 상세 조회', () => {
  it('기준을 고르기 전에는 상세 요청이 나가지 않는다', async () => {
    const { requests } = renderScreen([planListRoute(), planDetailRoute(), ...lookupRoutes()]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    expect(requestsTo(requests, PLAN_DETAIL_PATH)).toHaveLength(0);
  });

  it('기준을 고르면 상세 요청이 한 번 나가 기본 정보를 보이고, 버전 [수정]을 열면 다시 받는다', async () => {
    const { requests, user } = renderSelectedVersion();

    expect(await screen.findByText('SYN-PLAN-01')).toBeInTheDocument();
    expect(screen.getAllByText('합성 검사기준 A').length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(requestsTo(requests, PLAN_DETAIL_PATH)).toHaveLength(1);
    });
    await openConditionEdit(user);
    await waitFor(() => {
      expect(requestsTo(requests, PLAN_DETAIL_PATH)).toHaveLength(2);
    });
  });

  it('상세 조회에 실패하면 상세 대신 오류 배너가 나온다', async () => {
    renderScreen(
      [
        planListRoute(),
        {
          match: (request) => isGet(request, PLAN_DETAIL_PATH),
          respond: () => jsonResponse({ message: '상세를 불러오지 못했습니다.' }, { status: 500 }),
        },
        ...lookupRoutes(),
      ],
      '?plan=3001',
    );

    expect(await screen.findByText('상세를 불러오지 못했습니다.')).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: t.versionSection.conditionsTitle }),
    ).not.toBeInTheDocument();
  });

  it('상세에는 「기본 정보 수정」 단추가 없고 기준코드 · 기준명은 글자다', async () => {
    renderSelectedVersion();

    await screen.findByRole('region', { name: t.versionSection.conditionsTitle });
    expect(screen.queryByRole('button', { name: '기본 정보 수정' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('기준코드')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('기준명')).not.toBeInTheDocument();
  });

  it('고치는 중에 상세 캐시가 갱신돼도 고른 값이 유지된다', async () => {
    const { user, requests, queryClient } = renderSelectedVersion();

    await openConditionEdit(user);
    await pickDefaultSkip(user, 'Y');

    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['inspection-plans'] });
    });

    await waitFor(() => {
      expect(requestsTo(requests, PLAN_DETAIL_PATH).length).toBeGreaterThan(2);
    });

    expect(screen.getByRole('combobox', { name: t.detail.defaultSkipLabel })).toHaveTextContent(
      'Y',
    );
  });

  it('고친 값은 [취소]로 저장된 값으로 되돌아간다', async () => {
    const { user } = renderSelectedVersion();

    await openConditionEdit(user);
    await pickDefaultSkip(user, 'Y');
    await user.click(screen.getAllByRole('button', { name: '취소' })[0]!);

    expect(
      screen.queryByRole('combobox', { name: t.detail.defaultSkipLabel }),
    ).not.toBeInTheDocument();
    await openConditionEdit(user);
    expect(screen.getByRole('combobox', { name: t.detail.defaultSkipLabel })).toHaveTextContent(
      'N',
    );
  });
});

describe('InspectionStandardScreen — 운영 조건 저장', () => {
  it('운영 조건 제목 줄에는 [수정] 단추가 없다', async () => {
    renderSelectedVersion();

    const region = await awaitVersionForm();
    expect(within(region).queryByRole('button', { name: /수정/ })).not.toBeInTheDocument();
  });

  it('저장하면 멱등 키와 상세 경로에서 꺼낸 If-Match를 함께 실어 보내고 [수정]을 닫는다', async () => {
    const { requests, user } = renderSelectedVersion([planSaveRoute()]);

    await openConditionEdit(user);
    await pickDefaultSkip(user, 'Y');
    await saveConditions(user);

    await screen.findByText('저장했습니다');

    const put = requests.find((request) => request.method === 'PUT');
    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(put?.headers.get('If-Match')).toBe('"7"');
    expect(
      screen.queryByRole('combobox', { name: t.detail.defaultSkipLabel }),
    ).not.toBeInTheDocument();
  });

  it('저장 본문에 기본 생략을 싣고, 기본 정보는 그대로, 승인 정보와 사용 여부는 싣지 않는다', async () => {
    const { requests, user } = renderSelectedVersion([planSaveRoute()]);

    await openConditionEdit(user);
    await pickDefaultSkip(user, 'Y');
    await saveConditions(user);

    await screen.findByText('저장했습니다');

    const body = JSON.parse(
      requests.find((request) => request.method === 'PUT')?.body ?? '{}',
    ) as Record<string, unknown>;

    expect(body).toMatchObject({
      inspectionPlanCode: 'SYN-PLAN-01',
      inspectionPlanName: '합성 검사기준 A',
      inspectionTypeCode: 'IQC',
      itemId: 5001,
      defaultSkip: true,
    });
    expect('approvedBy' in body).toBe(false);
    expect('approvedAt' in body).toBe(false);
    expect('isActive' in body).toBe(false);
  });

  it('저장 충돌은 원인별 문구와 「최신 불러오기」로 낸다', async () => {
    const { user } = renderSelectedVersion([
      planSaveRoute(() => jsonResponse({ conflictCause: 'erpSync', message: '' }, { status: 409 })),
    ]);

    await openConditionEdit(user);
    await pickDefaultSkip(user, 'Y');
    await saveConditions(user);

    expect(
      await screen.findByText(
        '외부 시스템에서 이 항목이 다시 동기화됐습니다. 최신 내용을 불러온 뒤 다시 저장하세요.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '최신 불러오기' })).toBeInTheDocument();
  });

  it('「최신 불러오기」를 누르면 상세를 다시 조회한다', async () => {
    const { requests, user } = renderSelectedVersion([
      planSaveRoute(() => jsonResponse({ conflictCause: 'user', message: '' }, { status: 409 })),
    ]);

    await openConditionEdit(user);
    await pickDefaultSkip(user, 'Y');
    await saveConditions(user);
    const before = requestsTo(requests, PLAN_DETAIL_PATH).length;
    await user.click(await screen.findByRole('button', { name: '최신 불러오기' }));

    await waitFor(() => {
      expect(requestsTo(requests, PLAN_DETAIL_PATH).length).toBeGreaterThan(before);
    });
  });

  it('409가 아닌 실패에는 「최신 불러오기」를 내지 않는다', async () => {
    const { user } = renderSelectedVersion([
      planSaveRoute(() =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '' }] },
          { status: 400 },
        ),
      ),
    ]);

    await openConditionEdit(user);
    await pickDefaultSkip(user, 'Y');
    await saveConditions(user);

    expect(await screen.findByText('지금은 저장할 수 없는 상태입니다')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '최신 불러오기' })).not.toBeInTheDocument();
  });

  it('화면이 모르는 필드의 400 오류는 배너로 올린다', async () => {
    const { user } = renderSelectedVersion([
      planSaveRoute(() =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: '문자열',
                code: 'STANDARD',
                message: '알 수 없는 항목이 거부됐습니다.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    ]);

    await openConditionEdit(user);
    await pickDefaultSkip(user, 'Y');
    await saveConditions(user);

    expect(await screen.findByText('알 수 없는 항목이 거부됐습니다.')).toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 기준 등록', () => {
  it('「기준 추가」를 누르면 빈 등록 폼이 열린다', async () => {
    const { user } = renderScreen([planListRoute(), ...lookupRoutes(), planCreateRoute()]);

    await user.click(await screen.findByRole('button', { name: '기준' }));

    expect(await screen.findByLabelText('기준코드')).toHaveValue('');
    expect(screen.getByLabelText('기준명')).toHaveValue('');
    expect(within(createForm()).queryByText('미승인')).not.toBeInTheDocument();
  });

  it('등록은 If-Match 없이 멱등 키만 실어 보낸다', async () => {
    const { requests, user } = renderScreen([
      planListRoute(),
      ...lookupRoutes(),
      planCreateRoute(),
      planDetailRoute({ ...inspectionPlanFixtures[0]!, inspectionPlanId: 3010 }),
    ]);

    await user.click(await screen.findByRole('button', { name: '기준' }));
    await user.type(await screen.findByLabelText('기준코드'), 'SYN-PLAN-10');
    await user.type(screen.getByLabelText('기준명'), '합성 검사기준 J');
    await user.click(within(createForm()).getByRole('combobox', { name: '검사 유형' }));
    await user.click(screen.getByRole('option', { name: 'OQC' }));
    await user.click(within(createForm()).getByRole('combobox', { name: '품목' }));
    await user.click(await screen.findByRole('option', { name: /SYN-ITEM-01/ }));
    await user.click(within(createForm()).getByRole('button', { name: '기준 추가' }));

    await screen.findByText('등록했습니다');

    const post = requests.find((request) => request.method === 'POST');
    expect(post?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(post?.headers.get('If-Match')).toBeNull();
    expect(JSON.parse(post?.body ?? '{}')).toMatchObject({
      inspectionPlanCode: 'SYN-PLAN-10',
      inspectionPlanName: '합성 검사기준 J',
      inspectionTypeCode: 'OQC',
      itemId: 5001,
      processId: null,
      defaultSkip: false,
    });
  });

  it('등록에 성공하면 새 기준으로 옮겨 상세를 조회하고 목록도 다시 조회한다', async () => {
    const { requests, user } = renderScreen([
      planListRoute(),
      ...lookupRoutes(),
      planCreateRoute(),
      planDetailRoute({ ...inspectionPlanFixtures[0]!, inspectionPlanId: 3010 }),
    ]);

    await user.click(await screen.findByRole('button', { name: '기준' }));
    await user.type(await screen.findByLabelText('기준코드'), 'SYN-PLAN-10');
    await user.type(screen.getByLabelText('기준명'), '합성 검사기준 J');
    await user.click(within(createForm()).getByRole('combobox', { name: '검사 유형' }));
    await user.click(screen.getByRole('option', { name: 'OQC' }));
    await user.click(within(createForm()).getByRole('combobox', { name: '품목' }));
    await user.click(await screen.findByRole('option', { name: /SYN-ITEM-01/ }));
    await user.click(within(createForm()).getByRole('button', { name: '기준 추가' }));

    await waitFor(() => {
      expect(requestsTo(requests, `${PLANS_PATH}/3010`)).toHaveLength(1);
    });
    expect(planRequests(requests).length).toBeGreaterThan(1);
  });

  it('필수 칸을 다 채워야 「기준 추가」가 선다 — 공백만인 칸은 빈 칸이다', async () => {
    const { requests, user } = renderScreen([
      planListRoute(),
      ...lookupRoutes(),
      planCreateRoute(),
    ]);

    await user.click(await screen.findByRole('button', { name: '기준' }));
    const save = () => within(createForm()).getByRole('button', { name: '기준 추가' });
    expect(save()).toBeDisabled();

    await user.type(await screen.findByLabelText('기준코드'), 'SYN-PLAN-10');
    expect(save()).toBeDisabled();
    await user.type(screen.getByLabelText('기준명'), '   ');
    await user.click(within(createForm()).getByRole('combobox', { name: '검사 유형' }));
    await user.click(screen.getByRole('option', { name: 'OQC' }));
    expect(save()).toBeDisabled();

    await user.clear(screen.getByLabelText('기준명'));
    await user.type(screen.getByLabelText('기준명'), '합성 검사기준 J');
    expect(save()).toBeEnabled();
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });
});

describe('InspectionStandardScreen — 라우팅 선택의 품목 의존', () => {
  it('품목이 널인 기준에서는 라우팅 요청이 나가지 않고 라우팅 칸 대신 품목 옆에 안내가 선다', async () => {
    const { requests } = renderScreen(
      [
        planListRoute(),
        planDetailRoute(inspectionPlanFixtures[2]),
        itemOptionsRoute(),
        routingOptionsRoute(),
      ],
      '?plan=3003',
    );

    await screen.findByRole('region', { name: t.versionSection.conditionsTitle });
    expect(screen.queryByLabelText('라우팅')).not.toBeInTheDocument();
    expect(screen.queryByText('품목을 선택하면 라우팅이 표시됩니다.')).not.toBeInTheDocument();
    expect(requestsTo(requests, '/planning/routings')).toHaveLength(0);
  });

  it('품목이 있는 기준에도 상세 머리에 「라우팅 조회」가 없다', async () => {
    renderScreen(
      [
        planListRoute(),
        planDetailRoute(inspectionPlanFixtures[1]),
        ...lookupRoutes(),
        {
          match: (request) => isGet(request, '/mdm/items/5001'),
          respond: () =>
            jsonResponse({
              item: { itemId: 5001, itemCode: 'SYN-ITEM-01', itemName: '합성 품목 A' },
            }),
        },
      ],
      '?plan=3002',
    );

    await screen.findAllByText('SYN-ITEM-01');
    expect(screen.queryByRole('button', { name: '라우팅 조회' })).not.toBeInTheDocument();
  });

  it('주소에 edit=1 이 있으면 그 기준을 열고 그 키를 지운다', async () => {
    const { router } = renderScreen(
      [planListRoute(), planDetailRoute(inspectionPlanFixtures[1]), ...lookupRoutes()],
      '?plan=3002&edit=1',
    );

    expect(
      await screen.findByRole('region', { name: t.versionSection.conditionsTitle }),
    ).toBeInTheDocument();
    await waitFor(() => expect(router?.state.location.search).toBe('?plan=3002'));
  });

  it('등록 창에서 품목을 고르면 그 품목의 라우팅을 조회한다', async () => {
    const { requests, user } = renderScreen([planListRoute(), ...lookupRoutes()]);

    await user.click(await screen.findByRole('button', { name: t.actions.addPlanTarget }));
    await pickPlanItem(user, 'SYN-ITEM-01');

    await waitFor(() => {
      expect(requestsTo(requests, '/planning/routings')).toHaveLength(1);
    });
    await waitFor(() => {
      expect(screen.getByLabelText('라우팅')).toHaveTextContent('코드 SYN-ROUTE-01, Rev 3작성중');
    });
    expect(requestsTo(requests, '/planning/routings')[0]?.url.searchParams.get('itemId')).toBe(
      '5001',
    );
  });

  it('품목을 바꾸면 그 품목의 작성 중 최신 라우팅으로 바뀐다', async () => {
    const perItem: StubRoute = {
      match: (request) =>
        isGet(request, '/planning/routings') &&
        new URL(request.url).searchParams.get('itemId') === '5002',
      respond: () =>
        jsonResponse({
          items: [
            {
              routingId: 7011,
              itemId: 5002,
              routingCode: 'SYN-ROUTE-02',
              routingVersion: 2,
              statusCode: 'DRAFT',
              effectiveFrom: '2026-03-01',
              effectiveTo: null,
            },
            {
              routingId: 7010,
              itemId: 5002,
              routingCode: 'SYN-ROUTE-02',
              routingVersion: 1,
              statusCode: 'CONFIRMED',
              effectiveFrom: '2026-03-01',
              effectiveTo: null,
            },
          ],
        }),
    };
    const { user } = renderScreen([planListRoute(), perItem, ...lookupRoutes()]);

    await user.click(await screen.findByRole('button', { name: t.actions.addPlanTarget }));
    await pickPlanItem(user, 'SYN-ITEM-01');
    await waitFor(() => {
      expect(screen.getByLabelText('라우팅')).toHaveTextContent('코드 SYN-ROUTE-01, Rev 3작성중');
    });

    await pickPlanItem(user, 'SYN-ITEM-02');

    await waitFor(() => {
      expect(screen.getByLabelText('라우팅')).toHaveTextContent('코드 SYN-ROUTE-02, Rev 2작성중');
    });
  });

  it('작성 중 Rev 가 없으면 확정 최신 Rev 를 채운다', async () => {
    const perItem: StubRoute = {
      match: (request) =>
        isGet(request, '/planning/routings') &&
        new URL(request.url).searchParams.get('itemId') === '5002',
      respond: () =>
        jsonResponse({
          items: [
            {
              routingId: 7012,
              itemId: 5002,
              routingCode: 'SYN-ROUTE-02',
              routingVersion: 3,
              statusCode: 'OBSOLETE',
              effectiveFrom: '2026-03-01',
              effectiveTo: null,
            },
            {
              routingId: 7010,
              itemId: 5002,
              routingCode: 'SYN-ROUTE-02',
              routingVersion: 1,
              statusCode: 'CONFIRMED',
              effectiveFrom: '2026-03-01',
              effectiveTo: null,
            },
          ],
        }),
    };
    const { user } = renderScreen([planListRoute(), perItem, ...lookupRoutes()]);

    await user.click(await screen.findByRole('button', { name: t.actions.addPlanTarget }));
    await pickPlanItem(user, 'SYN-ITEM-02');

    await waitFor(() => {
      expect(screen.getByLabelText('라우팅')).toHaveTextContent('코드 SYN-ROUTE-02, Rev 1확정');
    });
  });

  it('지정된 품목이 선택 목록에 없으면 품목 상세로 이름을 채운다', async () => {
    const { requests } = renderScreen(
      [
        planListRoute(),
        planDetailRoute({ ...inspectionPlanFixtures[0]!, itemId: 5099 }),
        ...lookupRoutes(),
        {
          match: (request) => isGet(request, '/mdm/items/5099'),
          respond: () =>
            jsonResponse({
              item: {
                itemId: 5099,
                itemCode: 'SYN-ITEM-99',
                itemName: '합성 품목 Z',
                itemTypeCode: 'PRODUCT',
                baseUomId: 41,
                lotControlled: true,
                serialControlTypeCode: 'NONE',
                shelfLifeDays: null,
                inspectionRequired: true,
                fifoPolicyCode: 'FIFO',
                negativeStockAllowed: false,
                storageConditionCode: null,
                openedShelfLifeHours: null,
                isActive: true,
              },
            }),
        },
      ],
      '?plan=3001',
    );

    await waitFor(() => {
      expect(screen.getAllByText('SYN-ITEM-99').length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText('합성 품목 Z').length).toBeGreaterThan(0);
    expect(requestsTo(requests, '/mdm/items/5099')).toHaveLength(2);
  });

  it('지정된 품목이 없으면(404) 알 수 없음으로 낸다', async () => {
    renderScreen(
      [
        planListRoute(),
        planDetailRoute({ ...inspectionPlanFixtures[0]!, itemId: 5099 }),
        ...lookupRoutes(),
        {
          match: (request) => isGet(request, '/mdm/items/5099'),
          respond: () => jsonResponse({ message: '' }, { status: 404 }),
        },
      ],
      '?plan=3001',
    );

    await waitFor(() => {
      expect(
        within(
          document.querySelector<HTMLElement>('.inspection-standard-plan-facts')!,
        ).getAllByText(messages.common.reference.unknown).length,
      ).toBeGreaterThan(0);
    });
    expect(
      screen.queryByText('선택 목록을 불러오지 못했습니다. 지금 저장된 값만 표시됩니다.'),
    ).not.toBeInTheDocument();
  });
});

const DEACTIVATE_PATH = `${PLANS_PATH}/3001:deactivate`;

const planActionRoute = (
  action: 'deactivate' | 'activate',
  respond: StubRoute['respond'] = () => jsonResponse(inspectionPlanFixtures[0]),
): StubRoute => ({
  match: (request) =>
    request.method === 'POST' && new URL(request.url).pathname === `${PLANS_PATH}/3001:${action}`,
  respond,
});

const confirmDialogs = (): HTMLElement[] =>
  screen
    .queryAllByRole('dialog')
    .filter(
      (element) =>
        within(element).queryByRole('region', { name: '기준 정보' }) === null &&
        within(element).queryByRole('region', { name: '버전 목록' }) === null &&
        within(element).queryByRole('region', { name: '버전 정보' }) === null,
    );

const dialog = async (): Promise<HTMLElement> =>
  waitFor(() => {
    const [first] = confirmDialogs();
    if (first === undefined) throw new Error('확인 창이 없다');
    return first;
  });

describe('InspectionStandardScreen — 기준 승인(삭제)', () => {
  it('미승인 기준에도 승인 단추 · 승인 여부 칸이 없다', async () => {
    renderSelectedPlan();

    await screen.findByRole('region', { name: t.versionSection.conditionsTitle });
    expect(screen.queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
    expect(screen.queryByText('승인 여부')).not.toBeInTheDocument();
  });

  it('「기준 사용 중지」는 버전 메뉴 안에 있고, 사용 유무 칸에는 값만 있다', async () => {
    const { user } = renderSelectedVersion();

    const region = await screen.findByRole('region', { name: t.versionSection.conditionsTitle });
    expect(within(region).getAllByText('Y').length).toBeGreaterThan(0);
    expect(within(region).queryByRole('button', { name: /사용 중지/ })).not.toBeInTheDocument();

    await openVersionMenu(user);
    expect(screen.getByRole('button', { name: '기준 사용 중지' })).toBeInTheDocument();
  });

  it('등록 창에는 승인 · 사용 중지 단추가 없다', async () => {
    const { user } = renderScreen([planListRoute(), ...lookupRoutes()]);

    await user.click(await screen.findByRole('button', { name: '기준' }));

    const form = createForm();
    expect(within(form).getByRole('button', { name: '기준 추가' })).toBeInTheDocument();
    expect(within(form).queryByRole('button', { name: '버전 사용 중지' })).not.toBeInTheDocument();
    expect(within(form).queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
  });
});

const openVersionMenu = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(await screen.findByRole('button', { name: '버전' }));
};

describe('InspectionStandardScreen — 기준 사용 중지', () => {
  it('확인하면 If-Match를 함께 실어 보낸다', async () => {
    const { requests, user } = renderSelectedVersion([planActionRoute('deactivate')]);

    await openVersionMenu(user);
    await user.click(screen.getByRole('button', { name: '기준 사용 중지' }));
    await user.click(within(await dialog()).getByRole('button', { name: '사용 중지' }));

    await screen.findByText(t.result.deactivated);

    const posts = requestsTo(requests, DEACTIVATE_PATH);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(posts[0]?.headers.get('If-Match')).toBe('"7"');
  });

  it('확인 전에는 요청이 나가지 않는다', async () => {
    const { requests, user } = renderSelectedVersion([planActionRoute('deactivate')]);

    await openVersionMenu(user);
    await user.click(screen.getByRole('button', { name: '기준 사용 중지' }));

    expect(screen.getByText('검사 기준을 사용 중지하시겠습니까?')).toBeInTheDocument();
    expect(requestsTo(requests, DEACTIVATE_PATH)).toHaveLength(0);
  });

  it('이미 미사용인 기준에는 사용 중지 단추가 없다', async () => {
    const { user } = renderScreen(
      [planListRoute(), planDetailRoute(inspectionPlanFixtures[2]), ...lookupRoutes()],
      '?plan=3003',
    );

    await openVersionMenu(user);
    expect(screen.getByRole('button', { name: '기준 재사용' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '기준 사용 중지' })).not.toBeInTheDocument();
  });

  it('미사용 기준은 재사용 단추가 서고, 확인하면 If-Match 를 실어 다시 사용한다', async () => {
    const inactive = { ...inspectionPlanFixtures[0]!, isActive: false };
    const { requests, user } = renderScreen(
      [planListRoute(), planDetailRoute(inactive), ...lookupRoutes(), planActionRoute('activate')],
      '?plan=3001',
    );

    await openVersionMenu(user);
    await user.click(screen.getByRole('button', { name: '기준 재사용' }));
    expect(screen.getByText('검사 기준을 다시 사용하시겠습니까?')).toBeInTheDocument();
    expect(requestsTo(requests, `${PLANS_PATH}/3001:activate`)).toHaveLength(0);

    await user.click(within(await dialog()).getByRole('button', { name: '다시 사용' }));
    await screen.findByText(t.result.activated);

    const posts = requestsTo(requests, `${PLANS_PATH}/3001:activate`);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers.get('If-Match')).toBe('"7"');
  });

  it('사용 중인 기준에는 재사용 단추가 없다', async () => {
    const { user } = renderSelectedVersion();

    await openVersionMenu(user);
    expect(screen.getByRole('button', { name: '기준 사용 중지' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '기준 재사용' })).not.toBeInTheDocument();
  });

  it('충돌이면 원인 문구와 「최신 불러오기」가 확인 창 안에 나온다', async () => {
    const { user } = renderSelectedVersion([
      planActionRoute('deactivate', () =>
        jsonResponse({ conflictCause: 'workerLease', message: '' }, { status: 409 }),
      ),
    ]);

    await openVersionMenu(user);
    await user.click(screen.getByRole('button', { name: '기준 사용 중지' }));
    await user.click(within(await dialog()).getByRole('button', { name: '사용 중지' }));

    expect(
      await screen.findByText(
        '다른 작업에서 이 항목을 처리하는 중입니다. 잠시 뒤 최신 내용을 불러와 다시 저장하세요.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '최신 불러오기' })).toBeInTheDocument();
  });
});

const VERSIONS_PATH = '/quality/inspection-plan-versions';

const versionListRoute = (items = inspectionPlanVersionFixtures): StubRoute => ({
  match: (request) => isGet(request, VERSIONS_PATH),
  respond: () => jsonResponse({ items }),
});

const versionCreateRoute = (
  respond: StubRoute['respond'] = () =>
    jsonResponse(
      { ...inspectionPlanVersionFixtures[0], inspectionPlanVersionId: 4010, planVersion: 1 },
      { status: 201 },
    ),
): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === VERSIONS_PATH,
  respond,
});

const newRevisionRoute = (
  sourceVersionId = 4002,
  respond: StubRoute['respond'] = () =>
    jsonResponse(
      { ...inspectionPlanVersionFixtures[0], inspectionPlanVersionId: 4003, planVersion: 3 },
      { status: 201 },
    ),
): StubRoute => ({
  match: (request) =>
    request.method === 'POST' &&
    new URL(request.url).pathname === `${VERSIONS_PATH}/${String(sourceVersionId)}:new-revision`,
  respond,
});

const clickVersionMenu = async (name: string): Promise<void> => {
  if (screen.queryByRole('button', { name }) === null) {
    fireEvent.click(await screen.findByRole('button', { name: '버전' }));
  }
  fireEvent.click(await screen.findByRole('button', { name }));
};

const versionPane = async (): Promise<HTMLElement> => {
  if (screen.queryByRole('region', { name: '버전 목록' }) === null) {
    await clickVersionMenu('버전 목록');
  }
  const region = await screen.findByRole('region', { name: '버전 목록' });
  return region.closest('dialog') ?? region;
};

const versionRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, VERSIONS_PATH);

const confirmedOnlyVersionListRoute = (): StubRoute =>
  versionListRoute(
    inspectionPlanVersionFixtures.map((version) => ({ ...version, statusCode: 'CONFIRMED' })),
  );

const renderVersions = (extraRoutes: StubRoute[] = [], search = '?plan=3001') =>
  renderScreen(
    [...extraRoutes, planListRoute(), planDetailRoute(), versionListRoute(), ...lookupRoutes()],
    search,
  );

describe('InspectionStandardScreen — 버전 목록', () => {
  it('목록이 오면 줄마다 버전 상태를 한 번씩 조회해 상태 칸에 보인다', async () => {
    const { requests } = renderScreen([planListRoute(), versionListRoute(), ...lookupRoutes()]);
    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });

    await waitFor(() => {
      expect(versionRequests(requests)).toHaveLength(inspectionPlanFixtures.length);
    });
    const ids = versionRequests(requests).map((request) =>
      request.url.searchParams.get('inspectionPlanId'),
    );
    expect(new Set(ids).size).toBe(inspectionPlanFixtures.length);
  });

  it('기준을 고르면 기준 번호를 실은 버전 요청이 한 번 나가고 목록이 그려진다', async () => {
    const { requests, user } = renderScreen([
      planListRoute(),
      planDetailRoute(),
      versionListRoute(),
      ...lookupRoutes(),
    ]);

    await user.click(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ }));

    expect(
      await within(await versionPane()).findByRole('button', { name: '버전 2' }),
    ).toBeInTheDocument();

    const gets = versionRequests(requests).filter(
      (request) =>
        request.method === 'GET' && request.url.searchParams.get('inspectionPlanId') === '3001',
    );
    expect(gets.length).toBeGreaterThan(0);
  });

  it('목록에서 기준을 고르면 창을 띄우지 않고 작성중인 최신 버전을 바로 고른다', async () => {
    const { user } = renderScreen([
      planListRoute(),
      planDetailRoute(),
      versionListRoute(),
      ...lookupRoutes(),
    ]);

    await user.click(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ }));

    await waitFor(() => {
      expect(screen.queryAllByText('버전을 선택하세요')).toHaveLength(0);
    });
    expect(screen.queryByRole('region', { name: '버전 목록' })).not.toBeInTheDocument();
    expect(within(await versionPane()).getByRole('button', { name: '버전 2' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('최신 버전이 폐기면 확정된 버전을 고른다', async () => {
    const { user } = renderScreen([
      planListRoute(),
      planDetailRoute(),
      {
        match: (request) => isGet(request, VERSIONS_PATH),
        respond: () =>
          jsonResponse({
            items: inspectionPlanVersionFixtures.map((version) =>
              version.planVersion === 2 ? { ...version, statusCode: 'OBSOLETE' } : version,
            ),
          }),
      },
      ...lookupRoutes(),
    ]);

    await user.click(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ }));

    await waitFor(() => {
      expect(screen.queryAllByText('버전을 선택하세요')).toHaveLength(0);
    });
    expect(within(await versionPane()).getByRole('button', { name: '버전 1' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('고른 기준을 다시 누르면 선택이 풀린다', async () => {
    const { user } = renderVersions([], '?plan=3001&ver=4001');

    const code = await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });
    expect(code).toHaveAttribute('aria-current', 'true');

    await user.click(code);

    expect(await screen.findByText('검사 기준을 선택하세요')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /, 합성 검사기준 A$/ })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('버전을 누르면 주소에 남아 선택 표식이 붙는다', async () => {
    const { user } = renderVersions();

    await user.click(await within(await versionPane()).findByRole('button', { name: '버전 1' }));

    expect(within(await versionPane()).getByRole('button', { name: '버전 1' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('주소의 ver로 버전 선택이 복원된다', async () => {
    renderVersions([], '?plan=3001&ver=4001');

    expect(
      await within(await versionPane()).findByRole('button', { name: '버전 1' }),
    ).toHaveAttribute('aria-current', 'true');
  });

  it('기준을 바꾸면 버전 선택이 지워진다', async () => {
    const { user } = renderScreen(
      [
        planListRoute(),
        planDetailRoute(),
        planDetailRoute(inspectionPlanFixtures[1]),
        {
          match: (request) =>
            isGet(request, VERSIONS_PATH) &&
            new URL(request.url).searchParams.get('inspectionPlanId') === '3002',
          respond: () =>
            jsonResponse({
              items: inspectionPlanVersionFixtures.map((version) => ({
                ...version,
                inspectionPlanId: 3002,
                statusCode: 'OBSOLETE',
              })),
            }),
        },
        versionListRoute(),
        ...lookupRoutes(),
      ],
      '?plan=3001&ver=4001',
    );

    expect(
      await within(await versionPane()).findByRole('button', { name: '버전 1' }),
    ).toHaveAttribute('aria-current', 'true');

    await user.click(screen.getByRole('button', { name: /, 합성 검사기준 B$/ }));

    expect(within(await versionPane()).getByRole('button', { name: '버전 1' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('버전 조회에 실패하면 목록 대신 오류 배너가 나온다', async () => {
    renderScreen(
      [
        planListRoute(),
        planDetailRoute(),
        {
          match: (request) => isGet(request, VERSIONS_PATH),
          respond: () => jsonResponse({ message: '버전을 불러오지 못했습니다.' }, { status: 500 }),
        },
        ...lookupRoutes(),
      ],
      '?plan=3001',
    );

    await screen.findByRole('button', { name: /, 합성 검사기준 A$/ });
    expect(await screen.findByText('버전을 불러오지 못했습니다.')).toBeInTheDocument();
    expect(screen.queryByText('등록된 버전이 없습니다')).not.toBeInTheDocument();
  });

  it('인식하지 못한 상태 코드는 원문을 그대로 배지에 낸다', async () => {
    renderVersions([
      versionListRoute([{ ...inspectionPlanVersionFixtures[0]!, statusCode: 'IN_REVIEW' }]),
    ]);

    expect(await within(await versionPane()).findByText('IN_REVIEW')).toBeInTheDocument();
  });

  it('빈 상태 코드는 작성중으로 낸다', async () => {
    renderVersions([versionListRoute([{ ...inspectionPlanVersionFixtures[0]!, statusCode: '' }])]);

    expect(await within(await versionPane()).findByText('작성중')).toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 신규 버전 두 갈래', () => {
  it('버전이 0건이면 중 페인 액션이 「버전 등록」이다', async () => {
    renderVersions([versionListRoute([])]);

    expect(
      await within(await versionPane()).findByRole('button', { name: '버전 등록' }),
    ).toBeInTheDocument();
    expect(
      within(await versionPane()).queryByRole('button', { name: '신규 버전 발행' }),
    ).not.toBeInTheDocument();
  });

  it('버전이 1건 이상이면 중 페인 액션이 「신규 버전 발행」이다', async () => {
    renderVersions([confirmedOnlyVersionListRoute()]);

    expect(
      await within(await versionPane()).findByRole('button', { name: '신규 버전 발행' }),
    ).toBeInTheDocument();
    expect(
      within(await versionPane()).queryByRole('button', { name: '버전 등록' }),
    ).not.toBeInTheDocument();
  });

  it('「버전 등록」의 저장은 생성 경로로 나가고 기준 번호를 싣는다', async () => {
    const { requests, user } = renderVersions([versionListRoute([]), versionCreateRoute()]);

    await user.click(await within(await versionPane()).findByRole('button', { name: '버전 등록' }));

    const form = screen.getByRole('region', { name: '버전 정보' });
    expect(within(form).queryByLabelText('적용 시작일')).toBeNull();
    await user.click(within(form).getByRole('combobox', { name: '검사 방식' }));
    await user.click(screen.getByRole('option', { name: '샘플링(LOT 단위)' }));
    await user.type(within(form).getByLabelText(/샘플 비율/), '10');
    await user.click(within(form).getByRole('button', { name: '버전 등록' }));

    await screen.findByText('등록했습니다');

    const post = versionRequests(requests).find((request) => request.method === 'POST');
    expect(post?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(post?.headers.get('If-Match')).toBeNull();

    const body = JSON.parse(post?.body ?? '{}') as Record<string, unknown>;
    expect(body.inspectionPlanId).toBe(3001);
    expect('effectiveFrom' in body).toBe(false);
    expect('effectiveTo' in body).toBe(false);
    expect(body.samplingMethodCode).toBe('SAMPLE_BY_LOT');
    expect(body.samplingRatio).toBe(10);
    expect('inspectionFrequencyCode' in body).toBe(false);
    expect('planVersion' in body).toBe(false);
    expect('statusCode' in body).toBe(false);
  });

  it('「신규 버전 발행」은 개정 경로로 나가고 본문이 없다', async () => {
    const { requests, user } = renderVersions([
      confirmedOnlyVersionListRoute(),
      newRevisionRoute(),
    ]);

    await user.click(
      await within(await versionPane()).findByRole('button', { name: '신규 버전 발행' }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('region', { name: '버전 목록' })).not.toBeInTheDocument();
    });

    const posts = requestsTo(requests, `${VERSIONS_PATH}/4002:new-revision`);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toBe('');
    expect(posts[0]?.headers.get('If-Match')).toBeNull();
    expect(versionRequests(requests).filter((request) => request.method === 'POST')).toHaveLength(
      0,
    );
  });

  it('아무것도 고르지 않았으면 목록 첫 행을 원본으로 삼는다', async () => {
    const { requests, user } = renderVersions([
      confirmedOnlyVersionListRoute(),
      newRevisionRoute(4002),
    ]);

    await user.click(
      await within(await versionPane()).findByRole('button', { name: '신규 버전 발행' }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: '버전 목록' })).not.toBeInTheDocument();
    });

    expect(requestsTo(requests, `${VERSIONS_PATH}/4002:new-revision`)).toHaveLength(1);
    expect(requestsTo(requests, `${VERSIONS_PATH}/4001:new-revision`)).toHaveLength(0);
  });

  it('버전을 골랐으면 그 버전을 원본으로 삼는다', async () => {
    const { requests, user } = renderVersions(
      [confirmedOnlyVersionListRoute(), newRevisionRoute(4001)],
      '?plan=3001&ver=4001',
    );

    await user.click(
      await within(await versionPane()).findByRole('button', { name: '신규 버전 발행' }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: '버전 목록' })).not.toBeInTheDocument();
    });

    expect(requestsTo(requests, `${VERSIONS_PATH}/4001:new-revision`)).toHaveLength(1);
  });

  it('발행에 성공하면 새 버전으로 옮기고 버전 목록을 다시 조회한다', async () => {
    const { requests, user } = renderVersions([
      confirmedOnlyVersionListRoute(),
      newRevisionRoute(),
    ]);

    await within(await versionPane()).findByRole('button', { name: '신규 버전 발행' });
    const before = versionRequests(requests).filter((request) => request.method === 'GET').length;

    await user.click(within(await versionPane()).getByRole('button', { name: '신규 버전 발행' }));
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: '버전 목록' })).not.toBeInTheDocument();
    });

    await waitFor(() => {
      expect(
        versionRequests(requests).filter((request) => request.method === 'GET').length,
      ).toBeGreaterThan(before);
    });
  });

  it('상태 잠김은 「최신 불러오기」 없는 배너로 낸다', async () => {
    const { user } = renderVersions([
      confirmedOnlyVersionListRoute(),
      newRevisionRoute(4002, () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'screen',
                code: 'STATE_LOCKED',
                message: '확정된 버전에서만 신규 버전을 발행할 수 있습니다.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    ]);

    await user.click(
      await within(await versionPane()).findByRole('button', { name: '신규 버전 발행' }),
    );

    expect(
      await screen.findByText('확정된 버전에서만 신규 버전을 발행할 수 있습니다.'),
    ).toBeInTheDocument();
    expect(screen.getByText('지금은 저장할 수 없는 상태입니다')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '최신 불러오기' })).not.toBeInTheDocument();
  });

  it('등록 폼에서 로컬 검증에 걸리면 요청이 나가지 않는다', async () => {
    const { requests, user } = renderVersions([versionListRoute([]), versionCreateRoute()]);

    await user.click(await within(await versionPane()).findByRole('button', { name: '버전 등록' }));

    const form = screen.getByRole('region', { name: '버전 정보' });
    fireEvent.change(within(form).getByLabelText('합격 허용 불량 수'), {
      target: { value: '-1' },
    });
    await user.click(within(form).getByRole('button', { name: '버전 등록' }));

    expect(
      await screen.findByText('합격 허용 불량 수는 0 이상의 숫자여야 합니다.'),
    ).toBeInTheDocument();
    expect(within(form).queryByRole('button', { name: '확정' })).not.toBeInTheDocument();
    expect(within(form).queryByRole('button', { name: '버전 사용 중지' })).not.toBeInTheDocument();
    expect(versionRequests(requests).filter((request) => request.method === 'POST')).toHaveLength(
      0,
    );
  });

  it('작성중 버전이 있으면 확정 버전을 골라도 발행 단추 대신 안내만 보인다', async () => {
    const { requests } = renderVersions([newRevisionRoute(4001)], '?plan=3001&ver=4001');

    await waitFor(async () => {
      expect(
        within(await versionPane()).queryByRole('button', { name: '신규 버전 발행' }),
      ).not.toBeInTheDocument();
    });
    expect(
      screen.getAllByText('버전 2가 작성 중입니다. 확정하거나 작성을 취소해 주세요.').length,
    ).toBeGreaterThan(0);
    expect(requestsTo(requests, `${VERSIONS_PATH}/4001:new-revision`)).toHaveLength(0);
  });
});

const VERSION_DETAIL_PATH = `${VERSIONS_PATH}/4002`;
const ITEMS_PATH = `${VERSIONS_PATH}/4002/items`;

const versionDetailRoute = (
  version = inspectionPlanVersionFixtures[0]!,
  etag = '"11"',
): StubRoute => ({
  match: (request) => isGet(request, `${VERSIONS_PATH}/${String(version.inspectionPlanVersionId)}`),
  respond: () =>
    jsonResponse(
      { inspectionPlanVersion: version, editability: DEFAULT_EDITABILITY },
      { headers: { ETag: etag } },
    ),
});

const itemSpecFixture = {
  inspectionItemSpecId: 5101,
  inspectionPlanVersionId: 4002,
  sequenceNo: 10,
  inspectionItemCode: 'SYN-ITEM-CODE-01',
  inspectionItemName: '합성 항목 A',
  dataTypeCode: 'NUMERIC',
  uomId: 41,
  targetValue: 10,
  lowerLimit: 9,
  upperLimit: 11,
  measurementCount: 3,
  inspectionMethodCode: null,
  defaultInspectionEquipmentId: null,
  requiredFlag: true,
  automaticJudgment: true,
};

const itemListRoute = (versionId = 4002, items: unknown[] = [itemSpecFixture]): StubRoute => ({
  match: (request) => isGet(request, `${VERSIONS_PATH}/${String(versionId)}/items`),
  respond: () => jsonResponse({ items }),
});

const versionSaveRoute = (
  respond: StubRoute['respond'] = () => jsonResponse(inspectionPlanVersionFixtures[0]),
): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' && new URL(request.url).pathname === VERSION_DETAIL_PATH,
  respond,
});

const versionTransitionRoute = (
  action: 'confirm' | 'obsolete' | 'reactivate',
  versionId = 4002,
  respond: StubRoute['respond'] = () => jsonResponse(inspectionPlanVersionFixtures[0]),
): StubRoute => ({
  match: (request) =>
    request.method === 'POST' &&
    new URL(request.url).pathname === `${VERSIONS_PATH}/${String(versionId)}:${action}`,
  respond,
});

const versionForm = (): HTMLElement => screen.getByRole('region', { name: '버전 정보' });

const awaitVersionForm = async (): Promise<HTMLElement> => {
  const region = await screen.findByRole('region', { name: t.versionSection.conditionsTitle });
  await within(region).findByText(t.versionSection.sampleSize);
  return region;
};

const openVersionForm = async (): Promise<HTMLElement> => {
  await startEditing();
  return screen.findByRole('region', { name: '버전 정보' });
};

const startEditing = async (): Promise<void> => {
  if (screen.queryByRole('region', { name: '버전 정보' }) !== null) return;
  fireEvent.click(await screen.findByRole('button', { name: '수정' }));
  await screen.findByRole('region', { name: '버전 정보' });
};

const renderSelectedVersion = (extraRoutes: StubRoute[] = [], search = '?plan=3001&ver=4002') =>
  renderScreen(
    [
      ...extraRoutes,
      planListRoute(),
      planDetailRoute(),
      versionListRoute(),
      versionDetailRoute(),
      itemListRoute(),
      ...lookupRoutes(),
    ],
    search,
  );

describe('InspectionStandardScreen — 버전 상세와 샘플 비율 표기', () => {
  it('버전을 고르면 상세 요청이 한 번 나가고 폼이 응답 값으로 채워진다', async () => {
    const { requests, user } = renderScreen(
      [
        planListRoute(),
        planDetailRoute(),
        versionListRoute(),
        versionDetailRoute(),
        itemListRoute(),
        ...lookupRoutes(),
      ],
      '?plan=3001',
    );

    await user.click(await within(await versionPane()).findByRole('button', { name: '버전 2' }));

    expect(await within(await openVersionForm()).findByLabelText('합격 허용 불량 수')).toHaveValue(
      0,
    );
    expect(requestsTo(requests, VERSION_DETAIL_PATH)).toHaveLength(1);
  });

  it('버전을 고르기 전에는 상세 요청이 나가지 않는다', async () => {
    const { requests } = renderScreen(
      [
        planListRoute(),
        planDetailRoute(),
        versionListRoute(),
        versionDetailRoute(),
        itemListRoute(),
        ...lookupRoutes(),
      ],
      '?plan=3001',
    );
    await within(await versionPane()).findByRole('button', { name: '버전 2' });

    expect(requestsTo(requests, VERSION_DETAIL_PATH)).toHaveLength(0);
  });

  it('수정 모드 검사 조건에 검사 방식 · 샘플 · 적용 기간 칸이 없다', async () => {
    renderSelectedVersion();

    const form = await openVersionForm();
    expect(within(form).getByLabelText('합격 허용 불량 수')).toBeInTheDocument();
    expect(within(form).queryByLabelText('검사 방식')).not.toBeInTheDocument();
    expect(within(form).queryByLabelText('샘플 비율(%)')).not.toBeInTheDocument();
    expect(within(form).queryByLabelText(/샘플 수량/)).not.toBeInTheDocument();
    expect(within(form).queryByText('적용 기간')).not.toBeInTheDocument();
  });

  it('0인 합격판정개수가 빈 칸으로 뭉개지지 않는다', async () => {
    renderSelectedVersion();

    expect(await within(await openVersionForm()).findByLabelText('합격 허용 불량 수')).toHaveValue(
      0,
    );
  });

  it('상태 임시 안내가 남지 않는다', async () => {
    renderSelectedVersion();

    await awaitVersionForm();

    expect(screen.queryByText(/상태 표시는 임시입니다/)).not.toBeInTheDocument();
  });

  it('버전 상세 조회에 실패하면 폼 대신 오류 배너가 나온다', async () => {
    renderSelectedVersion([
      {
        match: (request) => isGet(request, VERSION_DETAIL_PATH),
        respond: () =>
          jsonResponse({ message: '버전 정보를 불러오지 못했습니다.' }, { status: 500 }),
      },
    ]);

    expect(await screen.findByText('버전 정보를 불러오지 못했습니다.')).toBeInTheDocument();
    expect(screen.queryByLabelText('샘플 비율(%)')).not.toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 버전 저장', () => {
  it('저장이 멱등 키와 If-Match를 함께 실어 나가고 금지 항목을 싣지 않는다', async () => {
    const { requests, user } = renderSelectedVersion([versionSaveRoute()]);

    const form = await openVersionForm();
    fireEvent.change(within(form).getByLabelText('합격 허용 불량 수'), { target: { value: '2' } });
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    await screen.findByText('저장했습니다');

    const put = requests.find(
      (request) => request.method === 'PUT' && request.url.pathname === VERSION_DETAIL_PATH,
    );
    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(put?.headers.get('If-Match')).toBe('"11"');

    const body = JSON.parse(put?.body ?? '{}') as Record<string, unknown>;
    expect(body.acceptanceNumber).toBe(2);
    expect('inspectionPlanId' in body).toBe(false);
    expect('planVersion' in body).toBe(false);
    expect('statusCode' in body).toBe(false);
  });

  it('저장에 성공하면 버전 설정 수정 창이 닫힌다', async () => {
    const { user } = renderSelectedVersion([versionSaveRoute()]);

    const form = await openVersionForm();
    fireEvent.change(within(form).getByLabelText('합격 허용 불량 수'), { target: { value: '2' } });
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    await screen.findByText('저장했습니다');

    expect(screen.queryByRole('region', { name: '버전 정보' })).not.toBeInTheDocument();
  });

  it('검사 방식 · 샘플 값은 화면에 없어도 저장된 값 그대로 실린다', async () => {
    const { requests, user } = renderSelectedVersion([versionSaveRoute()]);

    const form = await openVersionForm();
    fireEvent.change(within(form).getByLabelText('합격 허용 불량 수'), { target: { value: '2' } });
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    await screen.findByText('저장했습니다');

    const put = requests.find(
      (request) => request.method === 'PUT' && request.url.pathname === VERSION_DETAIL_PATH,
    );
    const body = JSON.parse(put?.body ?? '{}') as Record<string, unknown>;

    expect(body.samplingMethodCode).toBe('PENDING');
    expect(body.samplingRatio).toBe(30);
    expect(body.samplingQty).toBeNull();
  });

  it('서버의 합격 허용 불량 수 필드 오류가 표 밖 알림에 뜨고 칸이 걸린다', async () => {
    const { user } = renderSelectedVersion([
      versionSaveRoute(() =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'acceptanceNumber',
                code: 'INVALID',
                message: '합성 합격 수 서버 오류',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    ]);

    const form = await openVersionForm();
    const input = within(form).getByLabelText('합격 허용 불량 수');
    fireEvent.change(input, { target: { value: '2' } });
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    await screen.findByText('합성 합격 수 서버 오류');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getAllByText('합성 합격 수 서버 오류')).toHaveLength(1);
    const table = form.querySelector<HTMLElement>('.inspection-standard-conditions');
    expect(within(table!).queryByText('합성 합격 수 서버 오류')).not.toBeInTheDocument();
  });

  it('합격 허용 불량 수가 음수면 막히고, 문구는 표 밖에 뜬다', async () => {
    const { requests, user } = renderSelectedVersion([versionSaveRoute()]);

    const form = await openVersionForm();
    expect(within(form).queryByLabelText('불합격 판정 불량 수')).not.toBeInTheDocument();
    const input = within(form).getByLabelText('합격 허용 불량 수');
    fireEvent.change(input, { target: { value: '-1' } });
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    expect(
      await screen.findByText('합격 허용 불량 수는 0 이상의 숫자여야 합니다.'),
    ).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const table = form.querySelector<HTMLElement>('.inspection-standard-conditions');
    expect(
      within(table!).queryByText('합격 허용 불량 수는 0 이상의 숫자여야 합니다.'),
    ).not.toBeInTheDocument();
    expect(
      requests.filter(
        (request) => request.method === 'PUT' && request.url.pathname === VERSION_DETAIL_PATH,
      ),
    ).toHaveLength(0);
  });

  it('충돌이면 「최신 불러오기」가 나온다', async () => {
    const { user } = renderSelectedVersion([
      versionSaveRoute(() => jsonResponse({ conflictCause: 'user', message: '' }, { status: 409 })),
    ]);

    const form = await openVersionForm();
    fireEvent.change(within(form).getByLabelText('합격 허용 불량 수'), { target: { value: '2' } });
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    expect(
      await screen.findByText(
        '다른 사용자가 먼저 저장했습니다. 최신 내용을 불러온 뒤 다시 저장하세요.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '최신 불러오기' })).toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 상태 잠금', () => {
  it('확정 버전에서는 버전 설정을 고칠 길이 없다', async () => {
    renderSelectedVersion(
      [versionDetailRoute(inspectionPlanVersionFixtures[1]), itemListRoute(4001)],
      '?plan=3001&ver=4001',
    );

    expect(await screen.findByText(t.versionSection.conditionsTitle)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '버전 사용 중지' })).toBeEnabled();
    });
    expect(screen.queryByRole('button', { name: '버전 설정 수정' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('샘플 비율(%)')).not.toBeInTheDocument();
    expect(
      within(itemPane()).queryByText('검사 항목을 추가하려면 신규 버전을 발행하세요.'),
    ).not.toBeInTheDocument();
  });

  it('폐기 버전에서도 버전 설정을 고칠 길이 없다', async () => {
    renderSelectedVersion(
      [
        versionDetailRoute({ ...inspectionPlanVersionFixtures[1]!, statusCode: 'OBSOLETE' }),
        itemListRoute(4001),
      ],
      '?plan=3001&ver=4001',
    );

    expect(await screen.findByText(t.versionSection.conditionsTitle)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '버전 설정 수정' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('샘플 비율(%)')).not.toBeInTheDocument();
  });

  it('인식하지 못한 상태 코드에서는 편집이 열린다', async () => {
    renderSelectedVersion([
      versionDetailRoute({ ...inspectionPlanVersionFixtures[0]!, statusCode: 'IN_REVIEW' }),
    ]);

    expect(
      await within(await openVersionForm()).findByLabelText('합격 허용 불량 수'),
    ).toBeEnabled();
  });
});

describe('InspectionStandardScreen — 지시문 저장', () => {
  const editGuide = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
    await startEditing();
    const box = screen.getByRole('textbox', { name: t.fields.guideText });
    await user.clear(box);
    await user.type(box, text);
  };
  const guidePuts = (requests: RecordedRequest[]) =>
    requests.filter(
      (request) => request.method === 'PUT' && request.url.pathname === VERSION_DETAIL_PATH,
    );

  it('지시문은 「임시 저장」이 저장하고, 다 저장되면 읽기로 돌아간다', async () => {
    const { requests, user } = renderSelectedVersion([versionSaveRoute()]);

    await editGuide(user, '장갑 착용');
    expect(guidePuts(requests)).toHaveLength(0);
    expect(screen.queryByRole('button', { name: '확정' })).not.toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: t.actions.tempSave })[0]!);
    await waitFor(() => expect(guidePuts(requests)).toHaveLength(1));
    expect(JSON.parse(guidePuts(requests)[0]?.body ?? '{}').guideText).toBe('장갑 착용');
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: '버전 정보' })).not.toBeInTheDocument(),
    );
  });

  it('[취소]는 고친 지시문을 버리고 읽기로 돌아간다', async () => {
    const { requests, user } = renderSelectedVersion([versionSaveRoute()]);

    await editGuide(user, '장갑 착용');
    await user.click(screen.getAllByRole('button', { name: '취소' })[0]!);

    expect(screen.queryByRole('region', { name: '버전 정보' })).not.toBeInTheDocument();
    expect(screen.queryByText('장갑 착용')).not.toBeInTheDocument();
    expect(guidePuts(requests)).toHaveLength(0);
  });

  it('지시문 저장이 실패하면 수정 모드에 남고, 고친 글도 남는다', async () => {
    let fail = true;
    const { requests, user } = renderSelectedVersion([
      versionSaveRoute(() =>
        fail
          ? jsonResponse({ message: '' }, { status: 500 })
          : jsonResponse(inspectionPlanVersionFixtures[0]),
      ),
    ]);

    await editGuide(user, '장갑 착용');
    await user.click(screen.getAllByRole('button', { name: t.actions.tempSave })[0]!);
    await waitFor(() => expect(guidePuts(requests)).toHaveLength(1));
    expect(await screen.findByRole('region', { name: '버전 정보' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: t.fields.guideText })).toHaveValue('장갑 착용');

    fail = false;
    await user.click(screen.getAllByRole('button', { name: t.actions.tempSave })[0]!);
    await waitFor(() => expect(guidePuts(requests)).toHaveLength(2));
    expect(requestsTo(requests, `${VERSIONS_PATH}/4002:confirm`)).toHaveLength(0);
  });
});

describe('InspectionStandardScreen — 확정과 폐기', () => {
  it('「확정」은 확인 창을 거쳐 본문 없이 If-Match도 없이 나간다', async () => {
    const { requests, user } = renderSelectedVersion([versionTransitionRoute('confirm')]);

    await awaitVersionForm();
    await user.click(screen.getByRole('button', { name: '확정' }));

    expect(await dialog()).toBeInTheDocument();
    expect(requestsTo(requests, `${VERSIONS_PATH}/4002:confirm`)).toHaveLength(0);

    await user.click(within(await dialog()).getByRole('button', { name: '확정' }));
    await screen.findByText(t.result.confirmed);

    const posts = requestsTo(requests, `${VERSIONS_PATH}/4002:confirm`);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toBe('');
    expect(posts[0]?.headers.get('If-Match')).toBeNull();
    expect(posts[0]?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
  });

  it('전이에 성공하면 버전 목록·상세·항목을 다시 조회한다', async () => {
    const { requests, user } = renderSelectedVersion([versionTransitionRoute('confirm')]);

    await awaitVersionForm();
    const before = {
      detail: requestsTo(requests, VERSION_DETAIL_PATH).length,
      items: requestsTo(requests, ITEMS_PATH).length,
      list: versionRequests(requests).filter((request) => request.method === 'GET').length,
    };

    await user.click(screen.getByRole('button', { name: '확정' }));
    await user.click(within(await dialog()).getByRole('button', { name: '확정' }));
    await screen.findByText(t.result.confirmed);

    await waitFor(() => {
      expect(requestsTo(requests, VERSION_DETAIL_PATH).length).toBeGreaterThan(before.detail);
    });
    expect(requestsTo(requests, ITEMS_PATH).length).toBeGreaterThan(before.items);
    expect(
      versionRequests(requests).filter((request) => request.method === 'GET').length,
    ).toBeGreaterThan(before.list);
  });

  it('상태 조건이 걸린 채 확정하면 기준 목록을 다시 받고 기준 상세는 다시 받지 않는다', async () => {
    const { requests, user } = renderSelectedVersion(
      [versionTransitionRoute('confirm')],
      '?plan=3001&ver=4002&vstatus=draft',
    );

    await awaitVersionForm();
    const listRequests = () =>
      planRequests(requests).filter((r) => !r.url.searchParams.has('includeInactive'));
    const before = {
      list: listRequests().length,
      detail: requestsTo(requests, `${PLANS_PATH}/3001`).length,
    };

    await user.click(screen.getByRole('button', { name: '확정' }));
    await user.click(within(await dialog()).getByRole('button', { name: '확정' }));
    await screen.findByText(t.result.confirmed);

    await waitFor(() => {
      expect(listRequests().length).toBeGreaterThan(before.list);
    });
    expect(requestsTo(requests, `${PLANS_PATH}/3001`)).toHaveLength(before.detail);
  });

  it('전이에 실패해도 확인 창이 닫히지 않는다', async () => {
    const { user } = renderSelectedVersion([
      versionTransitionRoute('confirm', 4002, () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'LINE_REQUIRED', message: '' }] },
          { status: 400 },
        ),
      ),
    ]);

    await awaitVersionForm();
    await user.click(screen.getByRole('button', { name: '확정' }));
    await user.click(within(await dialog()).getByRole('button', { name: '확정' }));

    expect(
      await screen.findByText('검사 항목을 1건 이상 저장해야 확정할 수 있습니다.'),
    ).toBeInTheDocument();
    expect(confirmDialogs()).toHaveLength(1);
  });

  it('저장된 항목이 0건이면 확정이 비활성이고 사유가 보인다', async () => {
    renderSelectedVersion([itemListRoute(4002, [])]);

    await awaitVersionForm();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '확정' })).toBeDisabled();
    });
    expect(
      screen.getByText('검사 항목을 1건 이상 저장해야 확정할 수 있습니다.'),
    ).toBeInTheDocument();
  });

  it('수정 중에는 확정 · 신규 버전 발행 · 버전 띠가 없고, 제목 옆에 「버전 2 수정 중」이 선다', async () => {
    renderSelectedVersion();

    const form = await openVersionForm();
    fireEvent.change(within(form).getByLabelText('합격 허용 불량 수'), { target: { value: '2' } });

    expect(screen.queryByRole('button', { name: '확정' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '신규 버전 발행' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '버전' })).not.toBeInTheDocument();
    expect(screen.getByText(t.editMode.chip(2))).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '임시 저장' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: '임시 저장' })[0]).toBeEnabled();
  });

  it('작성중 버전에서는 폐기 단추가 없다', async () => {
    renderSelectedVersion();

    await awaitVersionForm();

    expect(screen.queryByRole('button', { name: '버전 사용 중지' })).not.toBeInTheDocument();
  });

  it('확정 버전에서는 폐기가 활성이고 확인하면 요청이 나간다', async () => {
    const { requests, user } = renderSelectedVersion(
      [
        versionDetailRoute(inspectionPlanVersionFixtures[1]),
        itemListRoute(4001),
        versionTransitionRoute('obsolete', 4001),
      ],
      '?plan=3001&ver=4001',
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '버전 사용 중지' })).toBeEnabled();
    });

    await user.click(screen.getByRole('button', { name: '버전 사용 중지' }));
    await user.click(within(await dialog()).getByRole('button', { name: '사용 중지' }));
    await screen.findByText(t.result.obsoleted);

    const posts = requestsTo(requests, `${VERSIONS_PATH}/4001:obsolete`);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers.get('If-Match')).toBeNull();
  });

  it('사용 중지 버전에서는 재사용이 서고 확인하면 요청이 나간다', async () => {
    const { requests, user } = renderSelectedVersion(
      [
        versionDetailRoute({ ...inspectionPlanVersionFixtures[1]!, statusCode: 'OBSOLETE' }),
        itemListRoute(4001),
        versionTransitionRoute('reactivate', 4001),
      ],
      '?plan=3001&ver=4001',
    );

    await user.click(await screen.findByRole('button', { name: '버전 재사용' }));
    expect(screen.queryByRole('button', { name: '버전 사용 중지' })).not.toBeInTheDocument();
    await user.click(within(await dialog()).getByRole('button', { name: '재사용' }));
    await screen.findByText(t.result.reactivated);

    const posts = requestsTo(requests, `${VERSIONS_PATH}/4001:reactivate`);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers.get('If-Match')).toBeNull();
  });

  it('작성중 버전의 작성 취소는 확인 창을 거쳐 DELETE로 나가고, 남은 최신 버전으로 옮긴다', async () => {
    const { requests, user } = renderSelectedVersion([
      {
        match: (request) =>
          request.method === 'DELETE' && new URL(request.url).pathname === VERSION_DETAIL_PATH,
        respond: () => new Response(null, { status: 204 }),
      },
    ]);

    await awaitVersionForm();
    await user.click(screen.getByRole('button', { name: '작성 취소' }));
    expect(
      requestsTo(requests, VERSION_DETAIL_PATH).filter((r) => r.method === 'DELETE'),
    ).toHaveLength(0);

    await user.click(within(await dialog()).getByRole('button', { name: '작성 취소' }));
    await screen.findByText(t.result.discarded);

    const deletes = requestsTo(requests, VERSION_DETAIL_PATH).filter((r) => r.method === 'DELETE');
    expect(deletes).toHaveLength(1);
    expect(deletes[0]?.headers.get('If-Match')).toBeNull();
    expect(deletes[0]?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    await waitFor(() => {
      expect(requestsTo(requests, `${VERSIONS_PATH}/4001`).length).toBeGreaterThan(0);
    });
  });

  it('확정 버전에서는 작성 취소를 두지 않는다', async () => {
    renderSelectedVersion(
      [versionDetailRoute(inspectionPlanVersionFixtures[1]), itemListRoute(4001)],
      '?plan=3001&ver=4001',
    );

    expect(await screen.findByRole('button', { name: '버전 사용 중지' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '작성 취소' })).not.toBeInTheDocument();
  });

  it('버전 비교 창이 고른 버전과 그 이전 버전의 설정 차이를 보인다', async () => {
    const { user } = renderSelectedVersion([
      versionDetailRoute(inspectionPlanVersionFixtures[1]),
      itemListRoute(4001),
    ]);

    await awaitVersionForm();

    await clickVersionMenu('버전 비교');
    const dialog = await screen.findByRole('dialog', { name: '버전 비교' });

    expect(await within(dialog).findByText('2026-07-01')).toBeInTheDocument();
    expect(within(dialog).getByText('2026-08-01')).toBeInTheDocument();
    expect(within(dialog).getByText('변경된 검사 항목이 없습니다.')).toBeInTheDocument();
  });

  it('버전 비교 창은 바뀐 기본 계측기를 설비 목록에 없어도 이름으로 보인다', async () => {
    renderSelectedVersion([
      versionDetailRoute(inspectionPlanVersionFixtures[1]),
      itemListRoute(4001, [{ ...itemSpecFixture, defaultInspectionEquipmentId: 6001 }]),
      itemListRoute(4002, [{ ...itemSpecFixture, defaultInspectionEquipmentId: 7002 }]),
      equipmentDetailRoute(6001, '합성 계측기 A'),
      equipmentDetailRoute(7002, '합성 계측기 B'),
    ]);

    await awaitVersionForm();
    await clickVersionMenu('버전 비교');
    const dialog = await screen.findByRole('dialog', { name: '버전 비교' });

    const changed = await within(dialog).findByRole('row', { name: /SYN-ITEM-CODE-01/ });
    const title = changed.querySelector('[title]')?.getAttribute('title') ?? '';
    expect(title).toContain('합성 계측기 A');
    expect(title).toContain('합성 계측기 B');
  });

  it('버전 비교에서 반대쪽에 고른 버전은 고를 수 없다', async () => {
    const { user } = renderSelectedVersion([
      versionDetailRoute(inspectionPlanVersionFixtures[1]),
      itemListRoute(4001),
    ]);

    await awaitVersionForm();
    await clickVersionMenu('버전 비교');
    const dialog = await screen.findByRole('dialog', { name: '버전 비교' });

    await user.click(within(dialog).getByRole('combobox', { name: '기준 버전' }));
    const options = screen.getAllByRole('option').map((option) => option.textContent);

    expect(options.some((label) => label?.includes('버전 1'))).toBe(true);
    expect(options.some((label) => label?.includes('버전 2'))).toBe(false);
  });

  it('「버전 이력」 창이 고른 버전의 감사 이력을 구분 · 처리자 · 바뀐 칸으로 보인다', async () => {
    const { requests, user } = renderSelectedVersion([
      {
        match: (request) => isGet(request, '/audit/events'),
        respond: () =>
          jsonResponse({
            items: [
              {
                auditEventId: 1,
                occurredAt: '2026-10-28T01:00:00Z',
                targetTypeCode: 'INSPECTION_PLAN_VERSION',
                targetId: 4002,
                eventTypeCode: 'UPDATE',
                beforeValue: { aqlValue: null },
                afterValue: { aqlValue: 0.65 },
                performedBy: 7,
              },
            ],
            page: { page: 1, size: 100, total: 1 },
          }),
      },
      {
        match: (request) => isGet(request, '/app/users/7'),
        respond: () =>
          jsonResponse({
            appUser: { appUserId: 7, loginId: 'syn', userName: '합성 사용자' },
            editability: { codeEditable: true, reason: 'EDITABLE' },
          }),
      },
    ]);

    await awaitVersionForm();
    expect(screen.queryByRole('tab', { name: '이력' })).not.toBeInTheDocument();
    await clickVersionMenu('버전 이력');
    const dialog = await screen.findByRole('dialog', { name: /^버전 이력/ });

    expect(await within(dialog).findByText('버전 설정')).toBeInTheDocument();
    expect(within(dialog).getByText('AQL')).toBeInTheDocument();
    expect(within(dialog).getByText('0.65')).toBeInTheDocument();
    expect(await within(dialog).findByText('합성 사용자')).toBeInTheDocument();

    const history = requestsTo(requests, '/audit/events')[0];
    expect(history?.url.searchParams.get('targetTypeCode')).toBe('INSPECTION_PLAN_VERSION');
    expect(history?.url.searchParams.get('targetId')).toBe('4002');
    expect(history?.url.searchParams.get('occurredFrom')).not.toBeNull();
  });

  it('버전별 설정은 검사 항목 · 검사 도면 · 검사 지시문 · 첨부 파일 순서로 늘 보인다', async () => {
    renderSelectedVersion([]);

    await awaitVersionForm();
    expect(screen.getByRole('region', { name: '검사 항목' })).toBeInTheDocument();
    expect(
      Array.from(document.querySelectorAll('.inspection-standard-setting-title')).map(
        (title) => title.textContent,
      ),
    ).toEqual(['검사 항목', '검사 도면', '검사 지시문', '첨부 파일']);
  });

  it('버전이 하나뿐이면 버전 비교 단추가 없다', async () => {
    renderSelectedVersion([
      versionListRoute([inspectionPlanVersionFixtures[0]!]),
      {
        match: (request) => isGet(request, '/audit/events'),
        respond: () => jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } }),
      },
    ]);

    await awaitVersionForm();

    fireEvent.click(await screen.findByRole('button', { name: '버전' }));
    expect(await screen.findByRole('button', { name: '버전 목록' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '버전 비교' })).not.toBeInTheDocument();
  });
});

const uomOptionsRoute = (total = 1): StubRoute => ({
  match: (request) => isGet(request, '/mdm/uoms'),
  respond: () =>
    jsonResponse({
      items: [{ uomId: 41, uomCode: 'EA', uomName: '개', decimalScale: 0, isActive: true }],
      page: { page: 1, size: 50, total },
    }),
});

const equipmentDetailRoute = (equipmentId: number, equipmentName: string): StubRoute => ({
  match: (request) => isGet(request, `/mdm/equipments/${String(equipmentId)}`),
  respond: () =>
    jsonResponse({
      equipment: {
        equipmentId,
        plantId: 1,
        equipmentCode: `SYN-EQ-${String(equipmentId)}`,
        equipmentName,
        equipmentTypeCode: 'PENDING',
        processId: null,
        productionLineId: null,
        statusCode: 'PENDING',
        calibrationRequired: false,
        lastCalibrationDate: null,
        calibrationDueDate: null,
        isActive: true,
      },
    }),
});

const itemsSaveRoute = (
  respond: StubRoute['respond'] = () => jsonResponse({ items: [itemSpecFixture] }),
): StubRoute => ({
  match: (request) => request.method === 'PUT' && new URL(request.url).pathname === ITEMS_PATH,
  respond,
});

const itemFixtures = [
  itemSpecFixture,
  {
    ...itemSpecFixture,
    inspectionItemSpecId: 5102,
    sequenceNo: 20,
    inspectionItemCode: 'SYN-ITEM-CODE-02',
    inspectionItemName: '합성 항목 B',
    dataTypeCode: 'TEXT',
    uomId: null,
    targetValue: null,
    lowerLimit: null,
    upperLimit: null,
    measurementCount: 1,
    requiredFlag: false,
    automaticJudgment: false,
  },
];

const itemPane = (): HTMLElement => screen.getByRole('region', { name: '검사 항목' });

const renderItems = (extraRoutes: StubRoute[] = [], search = '?plan=3001&ver=4002') =>
  renderScreen(
    [
      ...extraRoutes,
      planListRoute(),
      planDetailRoute(),
      versionListRoute(),
      versionDetailRoute(),
      itemListRoute(4002, itemFixtures),
      uomOptionsRoute(),
      ...lookupRoutes(),
    ],
    search,
  );

describe('InspectionStandardScreen — 검사 항목 조회', () => {
  it('버전을 고르면 항목 요청이 한 번 나간다', async () => {
    const { requests, user } = renderItems([], '?plan=3001');

    await user.click(await within(await versionPane()).findByRole('button', { name: '버전 2' }));

    expect(await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A')).toBeInTheDocument();
    expect(requestsTo(requests, ITEMS_PATH)).toHaveLength(1);
  });

  it('서버가 순서 값 10·20을 줘도 표시 번호는 1·2다', async () => {
    renderItems();

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');

    const rows = within(itemPane()).getAllByRole('row').slice(1);
    expect(within(rows[0]!).getByText('1')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('2')).toBeInTheDocument();
    expect(within(itemPane()).queryByText('10')).not.toBeInTheDocument();
  });

  it('단위 id를 선택 목록의 이름으로 옮겨 보인다', async () => {
    renderItems();

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');

    await waitFor(() => {
      expect(within(itemPane()).getByText('10 ±1 ea')).toBeInTheDocument();
    });
    expect(within(itemPane()).queryByText('9~11')).not.toBeInTheDocument();
  });

  it('단위 선택 목록이 잘리면 그 사실을 표 위에 낸다', async () => {
    renderItems([uomOptionsRoute(120)]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');

    expect(
      within(itemPane()).getByText(
        '선택 목록이 일부만 표시됩니다. 찾는 값이 없으면 담당자에게 알려 주세요.',
      ),
    ).toBeInTheDocument();
  });

  it('선택 목록에 없는 단위 값은 알 수 없음으로 낸다', async () => {
    renderItems([
      itemListRoute(4002, [{ ...itemSpecFixture, uomId: 99 }]),
      {
        match: (request) => isGet(request, '/mdm/uoms'),
        respond: () => jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } }),
      },
    ]);

    expect(
      await screen.findByText(`10 ±1 ${messages.common.reference.unknown}`),
    ).toBeInTheDocument();
    expect(screen.queryByText('10 99')).not.toBeInTheDocument();
  });

  it('항목 조회에 실패하면 표 대신 오류 배너가 나온다', async () => {
    renderItems([
      {
        match: (request) => isGet(request, ITEMS_PATH),
        respond: () =>
          jsonResponse({ message: '검사 항목을 불러오지 못했습니다.' }, { status: 500 }),
      },
    ]);

    expect(await screen.findByText('검사 항목을 불러오지 못했습니다.')).toBeInTheDocument();
    expect(screen.queryByText('등록된 검사 항목이 없습니다')).not.toBeInTheDocument();
  });
});

const addItemRow = async (
  user: ReturnType<typeof userEvent.setup>,
  no: number,
  values: { code: string; name: string },
): Promise<void> => {
  await user.click(screen.getByRole('button', { name: t.actions.addItemTarget }));
  const cell = (field: string) => `${String(no)}번 항목 ${field}`;
  await user.type(await screen.findByRole('textbox', { name: cell('코드') }), values.code);
  await user.type(screen.getByRole('textbox', { name: cell('검사 항목') }), values.name);
  await user.click(screen.getByRole('combobox', { name: cell('유형') }));
  await user.click(screen.getByRole('option', { name: '수치' }));
  await user.click(await screen.findByRole('combobox', { name: cell('단위') }));
  await user.click(screen.getByRole('option', { name: 'ea' }));
};

const itemPuts = (requests: RecordedRequest[]) =>
  requests.filter((request) => request.method === 'PUT' && request.url.pathname === ITEMS_PATH);

describe('InspectionStandardScreen — 검사 항목 편집', () => {
  it('「+ 항목」은 빈 줄을 더하고, 칸을 채워도 요청이 나가지 않는다', async () => {
    const { requests, user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    expect(screen.queryByRole('button', { name: '1번 항목 수정' })).not.toBeInTheDocument();
    await addItemRow(user, 3, { code: 'SYN-ITEM-CODE-09', name: '합성 항목 Z' });

    expect(screen.getByDisplayValue('합성 항목 Z')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(0);
  });

  it('같은 항목코드를 두 행에 넣으면 임시 저장이 막히고 그 칸이 걸린다', async () => {
    const { requests, user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await addItemRow(user, 3, { code: 'SYN-ITEM-CODE-01', name: '합성 항목 Z' });
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    expect(await screen.findByText(t.editMode.invalid)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '3번 항목 코드' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(itemPuts(requests)).toHaveLength(0);
  });

  it('줄에서 항목명을 고치면 그 칸에 바로 들어간다', async () => {
    const { user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.type(screen.getByRole('textbox', { name: '1번 항목 검사 항목' }), '-수정');

    expect(screen.getByDisplayValue('합성 항목 A-수정')).toBeInTheDocument();
  });

  it('상한이 하한보다 작아지면 임시 저장이 막힌다', async () => {
    const { requests, user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    fireEvent.change(screen.getByRole('textbox', { name: '1번 항목 공차 +' }), {
      target: { value: '-5' },
    });
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    expect(await screen.findByText(t.editMode.invalid)).toBeInTheDocument();
    expect(itemPuts(requests)).toHaveLength(0);
  });

  it('측정 횟수가 0이면 임시 저장이 막힌다', async () => {
    const { requests, user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    fireEvent.change(screen.getByRole('textbox', { name: '1번 항목 측정' }), {
      target: { value: '0' },
    });
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    expect(await screen.findByText(t.editMode.invalid)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '1번 항목 측정' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(itemPuts(requests)).toHaveLength(0);
  });

  it('유형을 불리언으로 바꾸면 그 줄의 규격 · 단위 칸이 사라진다', async () => {
    const { user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(screen.getByRole('combobox', { name: '1번 항목 유형' }));
    await user.click(screen.getByRole('option', { name: '양불' }));

    expect(screen.queryByRole('textbox', { name: '1번 항목 기준값' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: '1번 항목 단위' })).not.toBeInTheDocument();
  });

  it('[취소]하면 더한 줄이 사라진다', async () => {
    const { user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await addItemRow(user, 3, { code: 'SYN-BUFFER', name: '버릴 항목' });
    await user.click(screen.getAllByRole('button', { name: '취소' })[0]!);

    await startEditing();
    expect(screen.queryByDisplayValue('SYN-BUFFER')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: '3번 항목 코드' })).not.toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 검사 항목 저장', () => {
  it('저장이 If-Match 없이 나가고 순서·식별자·버전 번호를 계약대로 싣는다', async () => {
    const { requests, user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');

    await startEditing();
    await addItemRow(user, 3, { code: 'SYN-ITEM-CODE-09', name: '합성 항목 Z' });

    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);
    await screen.findByText('저장했습니다');

    const put = requests.find(
      (request) => request.method === 'PUT' && request.url.pathname === ITEMS_PATH,
    );
    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(put?.headers.get('If-Match')).toBeNull();

    const body = JSON.parse(put?.body ?? '{}') as {
      items: {
        sequenceNo: number;
        inspectionPlanVersionId: number;
        inspectionItemSpecId?: number;
      }[];
    };

    expect(body.items.map((item) => item.sequenceNo)).toEqual([1, 2, 3]);
    expect(body.items[0]?.inspectionItemSpecId).toBe(5101);
    expect('inspectionItemSpecId' in (body.items[2] ?? {})).toBe(false);
    expect(body.items.every((item) => item.inspectionPlanVersionId === 4002)).toBe(true);
  });

  it('자료형은 공통코드 값에서 골라 저장되고, 새 줄은 방법 없이 나간다', async () => {
    const { requests, user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(screen.getByRole('combobox', { name: '1번 항목 유형' }));
    for (const name of ['수치', '텍스트', '양불']) {
      expect(screen.getByRole('option', { name })).toBeInTheDocument();
    }
    expect(screen.getAllByRole('option')).toHaveLength(3);
    await user.keyboard('{Escape}');
    await addItemRow(user, 3, { code: 'SYN-ITEM-CODE-09', name: '합성 항목 Z' });

    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);
    await screen.findByText('저장했습니다');

    const put = requests.find(
      (request) => request.method === 'PUT' && request.url.pathname === ITEMS_PATH,
    );
    const body = JSON.parse(put?.body ?? '{}') as {
      items: { inspectionItemCode: string; dataTypeCode: string; inspectionMethodCode?: string }[];
    };
    const added = body.items.find((item) => item.inspectionItemCode === 'SYN-ITEM-CODE-09');

    expect(added?.dataTypeCode).toBe('NUMERIC');
    expect(added?.inspectionMethodCode ?? null).toBeNull();
  });

  it('버전 상세에 잠금 토큰이 없어도 항목 저장 요청이 나간다', async () => {
    const { requests, user } = renderItems([
      {
        match: (request) => isGet(request, VERSION_DETAIL_PATH),
        respond: () =>
          jsonResponse({
            inspectionPlanVersion: inspectionPlanVersionFixtures[0],
            editability: DEFAULT_EDITABILITY,
          }),
      },
      itemsSaveRoute(),
    ]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(within(itemPane()).getByRole('button', { name: '2번 항목 삭제' }));
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    await waitFor(() => {
      expect(
        requests.filter(
          (request) => request.method === 'PUT' && request.url.pathname === ITEMS_PATH,
        ),
      ).toHaveLength(1);
    });
    expect(
      screen.queryByText('최신 정보를 불러오는 중입니다. 잠시 뒤 다시 저장하세요.'),
    ).not.toBeInTheDocument();
  });

  it('수정 모드에서 순서를 바꿔도 서버 요청이 나가지 않고, 줄 끝에 삭제만 있다', async () => {
    const { requests, user } = renderItems([itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();

    expect(within(itemPane()).getByRole('button', { name: '1번 항목 삭제' })).toBeInTheDocument();
    expect(
      within(itemPane()).queryByRole('button', { name: '1번 항목 수정' }),
    ).not.toBeInTheDocument();
    within(itemPane())
      .getByRole('button', { name: /1번 항목 순서 변경/ })
      .focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');

    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(0);
  });

  it('저장 성공 후 서버 응답으로 초안을 다시 세운다', async () => {
    const { user } = renderItems([
      itemsSaveRoute(() =>
        jsonResponse({
          items: [{ ...itemSpecFixture, sequenceNo: 100, inspectionItemName: '서버가 고친 이름' }],
        }),
      ),
    ]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(within(itemPane()).getByRole('button', { name: '2번 항목 삭제' }));
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    expect(await screen.findByText('SYN-ITEM-CODE-01 · 서버가 고친 이름')).toBeInTheDocument();
    expect(within(itemPane()).queryByText('100')).not.toBeInTheDocument();
  });

  it('서버가 준 목록에 이미 중복 코드가 있으면 임시 저장이 보내지 않고 고칠 칸을 알린다', async () => {
    const { requests, user } = renderItems([
      itemListRoute(4002, [
        itemSpecFixture,
        { ...itemSpecFixture, inspectionItemSpecId: 5102, sequenceNo: 20 },
      ]),
      itemsSaveRoute(),
    ]);

    await screen.findAllByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);

    expect(await screen.findByText(t.editMode.invalid)).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(0);
    expect(screen.getByRole('region', { name: '버전 정보' })).toBeInTheDocument();
  });

  it('버전 설정과 항목을 함께 고치면 버전 → 항목 순서로 저장하고 읽기로 돌아간다', async () => {
    const { requests, user } = renderItems([versionSaveRoute(), itemsSaveRoute()]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');
    await startEditing();
    await user.click(within(itemPane()).getByRole('button', { name: '2번 항목 삭제' }));
    fireEvent.change(within(await openVersionForm()).getByLabelText('합격 허용 불량 수'), {
      target: { value: '2' },
    });
    expect(screen.getByText(t.editMode.changed(2))).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: '임시 저장' })[0]!);
    await waitFor(() =>
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(2),
    );
    expect(
      requests.filter((request) => request.method === 'PUT').map((request) => request.url.pathname),
    ).toEqual([VERSION_DETAIL_PATH, ITEMS_PATH]);
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: '버전 정보' })).not.toBeInTheDocument(),
    );
  });

  it('확정 버전에서는 항목 편집이 잠기고 순서 이동 열이 사라진다', async () => {
    renderItems(
      [versionDetailRoute(inspectionPlanVersionFixtures[1]), itemListRoute(4001, itemFixtures)],
      '?plan=3001&ver=4001',
    );

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');

    expect(screen.queryByRole('button', { name: t.actions.addItemTarget })).not.toBeInTheDocument();
    expect(
      within(itemPane()).queryByRole('button', { name: '1번 항목 수정' }),
    ).not.toBeInTheDocument();
    expect(
      within(itemPane()).queryByRole('button', { name: /아래로|위로/ }),
    ).not.toBeInTheDocument();
    expect(
      within(itemPane()).queryByText('검사 항목을 추가하려면 신규 버전을 발행하세요.'),
    ).not.toBeInTheDocument();
  });

  it('저장된 항목이 0건이면 확정이 비활성이고, 초안을 더하는 수정 중에는 확정이 없다', async () => {
    const { user } = renderItems([itemListRoute(4002, []), itemsSaveRoute()]);

    await screen.findByText('등록된 검사 항목이 없습니다');
    expect(await screen.findByRole('button', { name: '확정' })).toBeDisabled();
    expect(
      screen.getByText('검사 항목을 1건 이상 저장해야 확정할 수 있습니다.'),
    ).toBeInTheDocument();

    await startEditing();
    await addItemRow(user, 1, { code: 'SYN-ITEM-CODE-09', name: '합성 항목 Z' });

    expect(await screen.findByDisplayValue('합성 항목 Z')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '확정' })).not.toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 선택 목록 조회 실패', () => {
  it('품목 조회가 실패하면 기준 폼 위에 그 사실을 낸다', async () => {
    renderScreen(
      [
        {
          match: (request) => isGet(request, '/mdm/items'),
          respond: () => jsonResponse({ message: '' }, { status: 500 }),
        },
        planListRoute(),
        planDetailRoute(),
        versionListRoute(),
        routingOptionsRoute(),
      ],
      '?plan=3001',
    );

    fireEvent.click(await screen.findByRole('button', { name: t.actions.addPlanTarget }));
    const form = createForm();

    expect(
      await within(form).findByText(
        '선택 목록을 불러오지 못했습니다. 지금 저장된 값만 표시됩니다.',
      ),
    ).toBeInTheDocument();
    expect(
      within(form).queryByText(
        '선택 목록이 일부만 표시됩니다. 찾는 값이 없으면 담당자에게 알려 주세요.',
      ),
    ).not.toBeInTheDocument();
  });

  it('단위 조회가 실패하면 검사 항목 표 위에 그 사실을 내고 잘림 안내로 덮지 않는다', async () => {
    renderItems([
      {
        match: (request) => isGet(request, '/mdm/uoms'),
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);

    await screen.findByText('SYN-ITEM-CODE-01 · 합성 항목 A');

    expect(
      await within(itemPane()).findByText(
        '선택 목록을 불러오지 못했습니다. 지금 저장된 값만 표시됩니다.',
      ),
    ).toBeInTheDocument();
    expect(
      within(itemPane()).getByText(`10 ±1 ${messages.common.reference.failed}`),
    ).toBeInTheDocument();
    expect(within(itemPane()).queryByText('10 41')).not.toBeInTheDocument();
    expect(
      within(itemPane()).queryByText(
        '선택 목록이 일부만 표시됩니다. 찾는 값이 없으면 담당자에게 알려 주세요.',
      ),
    ).not.toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 선택을 옮기면 폼 편집도 비운다', () => {
  it('버전 폼을 고친 채 다른 기준을 고르면 신규 버전 발행이 다시 열린다', async () => {
    const { user } = renderScreen(
      [
        planListRoute(),
        planDetailRoute(),
        planDetailRoute(inspectionPlanFixtures[1]),
        {
          match: (request) =>
            isGet(request, VERSIONS_PATH) &&
            new URL(request.url).searchParams.get('inspectionPlanId') === '3002',
          respond: () =>
            jsonResponse({
              items: inspectionPlanVersionFixtures.map((version) => ({
                ...version,
                statusCode: 'CONFIRMED',
              })),
            }),
        },
        versionListRoute(),
        versionDetailRoute(),
        itemListRoute(),
        uomOptionsRoute(),
        ...lookupRoutes(),
      ],
      '?plan=3001&ver=4002',
    );

    const form = await openVersionForm();
    fireEvent.change(within(form).getByLabelText('합격 허용 불량 수'), { target: { value: '2' } });

    await user.click(screen.getByRole('button', { name: /, 합성 검사기준 B$/ }));
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );

    await waitFor(async () => {
      expect(
        within(await versionPane()).getByRole('button', { name: '신규 버전 발행' }),
      ).toBeEnabled();
    });
    expect(
      screen.queryByText(
        '저장하지 않은 내용이 있습니다. 저장하거나 취소한 뒤 신규 버전을 발행해 주세요.',
      ),
    ).not.toBeInTheDocument();
  });

  it('운영 조건을 고친 뒤 같은 기준을 풀었다 다시 고르면 고친 값이 남지 않는다', async () => {
    const { user } = renderSelectedVersion();

    await openConditionEdit(user);
    await pickDefaultSkip(user, 'Y');

    await user.click(screen.getByRole('button', { name: /, 합성 검사기준 A$/ }));
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );
    expect(await screen.findByText('검사 기준을 선택하세요')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /, 합성 검사기준 A$/ }));

    await openConditionEdit(user);
    expect(screen.getByRole('combobox', { name: t.detail.defaultSkipLabel })).toHaveTextContent(
      'N',
    );
  });
});

describe('InspectionStandardScreen — 임시 저장하지 않고 옮기면 묻는다', () => {
  it('「계속 편집」을 누르면 옮기지 않고 고친 값이 남는다', async () => {
    const { user } = renderSelectedVersion();

    await openConditionEdit(user);
    await pickDefaultSkip(user, 'Y');

    await user.click(screen.getByRole('button', { name: /, 합성 검사기준 A$/ }));
    const dialog = await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' });
    expect(
      within(dialog).getByText(/저장하지 않고 나가면 변경 사항이 사라집니다/),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /닫기|close/i })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: '계속 편집' }));

    expect(screen.queryByRole('dialog', { name: '저장되지 않은 변경 사항' })).toBeNull();
    expect(screen.getByRole('combobox', { name: t.detail.defaultSkipLabel })).toHaveTextContent(
      'Y',
    );
  });
});

describe('InspectionStandardScreen — 범위 밖 쪽', () => {
  it('결과가 있는데 이 쪽에 없으면 범위 밖 안내를 내고 0건 안내를 내지 않는다', async () => {
    renderScreen([planListRoute([], { page: 9, size: 50, total: 240 })], '?page=9');

    expect(await screen.findByText('이 쪽에는 결과가 없습니다')).toBeInTheDocument();
    expect(screen.getByText('첫 쪽으로 이동하세요.')).toBeInTheDocument();
    expect(screen.queryByText('등록된 검사 기준이 없습니다')).not.toBeInTheDocument();
    expect(screen.queryByText('조건에 맞는 검사 기준이 없습니다')).not.toBeInTheDocument();
  });

  it('「첫 쪽으로」를 누르면 첫 쪽을 다시 조회한다', async () => {
    const { requests, user } = renderScreen(
      [planListRoute([], { page: 9, size: 50, total: 240 })],
      '?page=9',
    );

    await user.click(await screen.findByRole('button', { name: '첫 쪽으로' }));

    expect(planRequests(requests).at(-1)?.url.searchParams.has('page')).toBe(false);
  });
});

const openCopyDialog = async (
  user: ReturnType<typeof userEvent.setup>,
  planName: string,
  version?: number,
): Promise<HTMLElement> => {
  await user.click(await screen.findByRole('button', { name: t.actions.addPlanTarget }));
  await user.click(await screen.findByRole('button', { name: t.detail.createCopy }));
  const dialog = await screen.findByRole('dialog', { name: t.detail.copyTitle });
  await user.click(within(dialog).getByRole('combobox', { name: t.detail.copySourcePlan }));
  await user.click(await screen.findByRole('option', { name: new RegExp(planName) }));
  const versionSelect = within(dialog).getByRole('combobox', { name: t.detail.copySourceVersion });
  await waitFor(() => expect(versionSelect).toHaveTextContent(/버전/));
  if (version !== undefined) {
    await user.click(versionSelect);
    await user.click(
      await screen.findByRole('option', { name: new RegExp(`버전 ${String(version)}`) }),
    );
  }
  return dialog;
};

describe('InspectionStandardScreen — 기준 복사', () => {
  const copyRoute: StubRoute = {
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === `${PLANS_PATH}/3001:copy`,
    respond: () =>
      jsonResponse({ inspectionPlanId: 3009, inspectionPlanVersionId: 4009 }, { status: 201 }),
  };

  it('상세에는 「복사」가 없다', async () => {
    renderVersions([copyRoute], '?plan=3001&ver=4001');

    await screen.findByRole('region', { name: t.versionSection.conditionsTitle });
    expect(screen.queryByRole('button', { name: t.actions.copy })).not.toBeInTheDocument();
  });

  it('「+ 기준」에서 기존 기준 복사를 고르고 원본을 고르면, 최신 버전이 잡히고 기준 코드 · 품목을 비운 채 원본 값으로 채운다', async () => {
    const { requests, user } = renderVersions([copyRoute], '?plan=3001&ver=4001');

    const dialog = await openCopyDialog(user, inspectionPlanFixtures[0]!.inspectionPlanName);

    expect(
      within(dialog).getByRole('combobox', { name: t.detail.copySourceVersion }),
    ).toHaveTextContent('버전 2');
    expect(within(dialog).getByLabelText('기준코드')).toHaveValue('');
    expect(within(dialog).getByLabelText('기준명')).toHaveValue(
      inspectionPlanFixtures[0]!.inspectionPlanName,
    );
    expect(requestsTo(requests, `${PLANS_PATH}/3001:copy`)).toHaveLength(0);
  });

  it('저장하면 고른 원본 버전을 실어 :copy 를 보내고, 만든 기준의 작성중 버전을 연다', async () => {
    const { requests, router, user } = renderVersions([copyRoute], '?plan=3001&ver=4001');

    const dialog = await openCopyDialog(user, inspectionPlanFixtures[0]!.inspectionPlanName, 1);
    await user.type(within(dialog).getByLabelText('기준코드'), 'SYN-PLAN-COPY');
    await user.click(within(dialog).getByRole('combobox', { name: '품목' }));
    await user.click(await screen.findByRole('option', { name: /SYN-ITEM-01/ }));
    await user.click(within(dialog).getByRole('button', { name: t.actions.addPlan }));

    await screen.findByText(t.result.copied);
    const posts = requestsTo(requests, `${PLANS_PATH}/3001:copy`);
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0]!.body)).toMatchObject({
      inspectionPlanCode: 'SYN-PLAN-COPY',
      inspectionTypeCode: inspectionPlanFixtures[0]!.inspectionTypeCode,
      sourceVersionId: 4001,
    });
    const search = new URLSearchParams(router?.state.location.search);
    expect(search.get('plan')).toBe('3009');
    expect(search.get('ver')).toBe('4009');

    await user.click(screen.getByRole('button', { name: t.actions.addPlanTarget }));
    expect(await screen.findByRole('dialog', { name: t.detail.createTitle })).toBeInTheDocument();
  });

  it('원본을 고르기 전에는 「기준 추가」가 눌리지 않고, 새로 만들기로 돌리면 빈 폼이다', async () => {
    const { user } = renderVersions([copyRoute], '?plan=3001&ver=4001');

    await user.click(await screen.findByRole('button', { name: t.actions.addPlanTarget }));
    await user.click(await screen.findByRole('button', { name: t.detail.createCopy }));
    const dialog = await screen.findByRole('dialog', { name: t.detail.copyTitle });
    expect(within(dialog).getByRole('button', { name: t.actions.addPlan })).toBeDisabled();

    await user.click(within(dialog).getByRole('button', { name: t.detail.createNew }));
    const form = await screen.findByRole('dialog', { name: t.detail.createTitle });
    expect(within(form).getByLabelText('기준명')).toHaveValue('');
  });
});

describe('InspectionStandardScreen — OA 공장 계정의 PQC(#255)', () => {
  afterEach(() => {
    oaSheet.on = false;
  });

  it('「기준 추가」에서 PQC 를 고르면 같은 창에 사업부 · 출력 양식 칸이 서고 품목 없이는 등록할 수 없으며, 다른 유형으로 돌리면 검사 기준 칸으로 돌아간다', async () => {
    oaSheet.on = true;
    const { requests, user } = renderScreen([
      planListRoute(),
      ...lookupRoutes(),
      planCreateRoute(),
    ]);

    await user.click(await screen.findByRole('button', { name: '기준' }));
    await user.click(within(createForm()).getByRole('combobox', { name: '검사 유형' }));
    await user.click(screen.getByRole('option', { name: 'PQC' }));

    const form = createForm();
    expect(within(form).getByText(sheetT.editor.layout)).toBeInTheDocument();
    expect(
      within(form).getByRole('button', { name: sheetT.editor.layoutNote }),
    ).toBeInTheDocument();
    expect(within(form).queryByText(sheetT.editor.layoutNote)).not.toBeInTheDocument();
    expect(within(form).getByText(sheetT.editor.businessUnit)).toBeInTheDocument();
    expect(within(form).getByText(t.fields.inspectionPlanCode)).toBeInTheDocument();
    expect(within(form).queryByText(t.fields.defaultSkip)).not.toBeInTheDocument();

    await user.type(within(form).getByLabelText('기준코드'), 'SYN-SHEET-01');
    await user.type(within(form).getByLabelText('기준명'), '합성 검사표');
    expect(within(form).getByRole('button', { name: t.actions.addPlan })).toBeDisabled();

    await user.click(within(form).getByRole('combobox', { name: '검사 유형' }));
    await user.click(screen.getByRole('option', { name: 'IQC' }));
    expect(within(createForm()).queryByText(sheetT.editor.layout)).not.toBeInTheDocument();
    expect(within(createForm()).getByText(t.fields.defaultSkip)).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });

  it('부품 공장 계정은 「기준 추가」에서 PQC 를 골라도 그대로 일반 기준을 짓는다', async () => {
    const { user } = renderScreen([planListRoute(), ...lookupRoutes(), planCreateRoute()]);

    await user.click(await screen.findByRole('button', { name: '기준' }));
    await user.click(within(createForm()).getByRole('combobox', { name: '검사 유형' }));
    await user.click(screen.getByRole('option', { name: 'PQC' }));

    expect(within(createForm()).getByRole('combobox', { name: '검사 유형' })).toHaveTextContent(
      'PQC',
    );
  });

  it('복사 창은 PQC 를 고를 수 없고, 원본이 PQC 면 유형을 비운다', async () => {
    oaSheet.on = true;
    const pqcPlan = inspectionPlanFixtures.find((plan) => plan.inspectionTypeCode === 'PQC')!;
    const { user } = renderScreen(
      [planListRoute(), planDetailRoute(pqcPlan), versionListRoute(), ...lookupRoutes()],
      `?plan=${String(pqcPlan.inspectionPlanId)}&ver=4001`,
    );

    const dialog = await openCopyDialog(user, pqcPlan.inspectionPlanName);
    const typeSelect = within(dialog).getByRole('combobox', { name: '검사 유형' });
    expect(typeSelect).not.toHaveTextContent('PQC');
    await user.click(typeSelect);

    expect(screen.queryByRole('option', { name: 'PQC' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'OQC' })).toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 목록 접기(#252 · #255)', () => {
  it('기준을 골라도 목록은 그대로이고, 접은 뒤 조회 조건을 바꾸면 다시 펼쳐진다(#350)', async () => {
    window.localStorage.removeItem('omf-mes:inspection-standard:split:collapsed');
    const { user } = renderScreen([planListRoute(), planDetailRoute(), ...lookupRoutes()]);

    await user.click(await screen.findByRole('button', { name: /, 합성 검사기준 A$/ }));
    expect(
      screen.queryByRole('button', { name: messages.inspectionStandard.panes.listExpand }),
    ).toBeNull();
    await user.click(
      screen.getAllByRole('button', { name: messages.inspectionStandard.panes.listCollapse })[0]!,
    );
    expect(
      (
        await screen.findAllByRole('button', { name: messages.inspectionStandard.panes.listExpand })
      )[0]!,
    ).toBeInTheDocument();

    await user.click(
      within(screen.getByRole('search')).getByRole('combobox', { name: '검사 유형 선택' }),
    );
    await user.click(screen.getByRole('option', { name: 'OQC' }));

    expect(
      (
        await screen.findAllByRole('button', {
          name: messages.inspectionStandard.panes.listCollapse,
        })
      )[0]!,
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('고른 기준 없이 열리면 접힌 채 저장된 목록을 펼친다', async () => {
    window.localStorage.setItem('omf-mes:inspection-standard:split:collapsed', '1');
    renderScreen([planListRoute(), ...lookupRoutes()]);

    expect(
      (
        await screen.findAllByRole('button', {
          name: messages.inspectionStandard.panes.listCollapse,
        })
      )[0]!,
    ).toHaveAttribute('aria-pressed', 'false');
    window.localStorage.removeItem('omf-mes:inspection-standard:split:collapsed');
  });
});

describe('InspectionStandardScreen — 상세 표시 순서(#256)', () => {
  const labelsIn = (selector: string): string[] => {
    const box = document.querySelector(selector);
    return Array.from(box?.querySelectorAll('dt') ?? []).map((dt) => dt.textContent ?? '');
  };

  it('기본 정보는 검사 유형 · 기준코드 · 품목코드 · 품목명 · 규격 · 기준명 순서다', async () => {
    renderSelectedVersion();
    await awaitVersionForm();

    expect(labelsIn('.inspection-standard-plan-facts').slice(0, 6)).toEqual([
      t.fields.inspectionType,
      t.fields.inspectionPlanCode,
      t.listColumns.itemCode,
      t.listColumns.itemName,
      messages.common.itemSpec,
      t.fields.inspectionPlanName,
    ]);
  });

  it('운영 조건은 기본 생략 · 사용 유무 · RoHS, 검사 조건 · 시료 수, 검사 수준 순서고, 버전 · 상태는 머리 줄에 있다', async () => {
    renderSelectedVersion();
    await awaitVersionForm();

    const heading = document.querySelector('.inspection-standard-version-heading');
    expect(heading?.textContent).toContain(t.values.version(2));
    const grid = document.querySelector('.inspection-standard-conditions');
    expect(Array.from(grid?.querySelectorAll('dt') ?? []).map((dt) => dt.textContent)).toEqual([
      t.detail.defaultSkipLabel,
      t.detail.activeLabel,
      t.detail.rohsLabel,
      t.versionSection.inspectionCondition,
      t.versionSection.sampleSize,
      t.itemLevel.label,
    ]);
    expect(document.querySelector('.inspection-standard-version-period')).toBeNull();
  });
});

describe('InspectionStandardScreen — 품목 검사 수준(#357)', () => {
  const LEVELS = '/quality/item-inspection-levels';
  const HISTORIES = '/quality/item-inspection-level-histories';
  const LEVEL = {
    itemInspectionLevelId: 9,
    itemId: 5001,
    itemCode: 'SYN-ITEM-01',
    itemName: '합성 품목 A',
    inspectionLevelCode: 'NORMAL',
    autoSwitchEnabled: false,
    consecutiveAcceptCount: 0,
    updatedAt: '2026-11-01T00:00:00Z',
    versionNo: 3,
  };
  const HISTORY_ROW = {
    itemInspectionLevelHistoryId: 1,
    itemId: 5001,
    itemCode: 'SYN-ITEM-01',
    itemName: '합성 품목 A',
    fromLevelCode: null,
    toLevelCode: 'NORMAL',
    changeTypeCode: 'MANUAL',
    consecutiveAcceptCount: null,
    inspectionRequestId: null,
    inspectionRequestNo: null,
    reason: '합성 최초 지정',
    changedAt: '2026-11-01T00:00:00Z',
    changedByName: '합성 사용자',
  };
  const levelRoutes = (levels: object[], histories: object[] = [HISTORY_ROW]): StubRoute[] => [
    {
      match: (request) => isGet(request, LEVELS),
      respond: () =>
        jsonResponse({ items: levels, page: { page: 1, size: 1, total: levels.length } }),
    },
    {
      match: (request) =>
        request.method === 'PUT' && new URL(request.url).pathname === `${LEVELS}/9`,
      respond: () => jsonResponse({ ...LEVEL, inspectionLevelCode: 'TIGHTENED', versionNo: 4 }),
    },
    {
      match: (request) => request.method === 'POST' && new URL(request.url).pathname === LEVELS,
      respond: () => jsonResponse({ ...LEVEL, versionNo: 1 }, { status: 201 }),
    },
    {
      match: (request) => isGet(request, HISTORIES),
      respond: () =>
        jsonResponse({
          items: histories,
          page: { page: 1, size: 50, total: histories.length },
        }),
    },
  ];
  const levelSelect = () => within(conditionRegion()).getByRole('combobox', { name: '검사 수준' });

  it('운영 조건의 검사 수준 칸은 수준과 「변경 이력」만 보인다', async () => {
    renderSelectedPlan(levelRoutes([LEVEL]));

    const region = await screen.findByRole('region', { name: t.versionSection.conditionsTitle });
    expect(await within(region).findByText('보통')).toBeInTheDocument();
    expect(within(region).queryByRole('combobox', { name: '검사 수준' })).not.toBeInTheDocument();
    expect(within(region).getByRole('button', { name: '변경 이력' })).toBeInTheDocument();
  });

  const levelWrites = (requests: { method: string; url: URL }[]) =>
    requests.filter(
      (r) => (r.method === 'PUT' || r.method === 'POST') && r.url.pathname.startsWith(LEVELS),
    );

  it('수준만 바꿔도 기준 수정 요청 하나에 수준 · 사유를 실어 보내고 [수정]을 닫는다', async () => {
    const { requests, user } = renderSelectedVersion([planSaveRoute(), ...levelRoutes([LEVEL])]);
    await openConditionEdit(user);

    await user.click(await waitFor(levelSelect));
    await user.click(screen.getByRole('option', { name: '엄격' }));
    await user.type(within(conditionRegion()).getByLabelText('변경 사유'), '고객 클레임');
    await saveConditions(user);

    await screen.findByText('저장했습니다');
    const puts = requests.filter((r) => r.method === 'PUT' && r.url.pathname === PLAN_DETAIL_PATH);
    expect(puts).toHaveLength(1);
    expect(JSON.parse(puts[0]?.body ?? '{}')).toMatchObject({
      inspectionLevelCode: 'TIGHTENED',
      inspectionLevelReason: '고객 클레임',
      inspectionLevelVersionNo: 3,
    });
    expect(levelWrites(requests)).toHaveLength(0);
    expect(screen.queryByRole('combobox', { name: '검사 수준' })).not.toBeInTheDocument();
  });

  it('기본 생략과 수준을 함께 바꿔도 요청은 하나다', async () => {
    const { requests, user } = renderSelectedVersion([planSaveRoute(), ...levelRoutes([LEVEL])]);

    await openConditionEdit(user);
    await pickDefaultSkip(user, 'Y');
    await user.click(await waitFor(levelSelect));
    await user.click(screen.getByRole('option', { name: '엄격' }));
    await saveConditions(user);

    await screen.findByText('저장했습니다');
    const puts = requests.filter((r) => r.method === 'PUT' && r.url.pathname === PLAN_DETAIL_PATH);
    expect(puts).toHaveLength(1);
    expect(JSON.parse(puts[0]?.body ?? '{}')).toMatchObject({ inspectionLevelCode: 'TIGHTENED' });
    expect(JSON.parse(puts[0]?.body ?? '{}')).not.toHaveProperty('inspectionLevelReason');
    expect(levelWrites(requests)).toHaveLength(0);
  });

  it('수준을 그대로 두면 수준 칸을 싣지 않는다', async () => {
    const { requests, user } = renderSelectedVersion([planSaveRoute(), ...levelRoutes([LEVEL])]);

    await openConditionEdit(user);
    await waitFor(levelSelect);
    await pickDefaultSkip(user, 'Y');
    await saveConditions(user);

    await screen.findByText('저장했습니다');
    const put = requests.find((r) => r.method === 'PUT' && r.url.pathname === PLAN_DETAIL_PATH);
    expect(JSON.parse(put?.body ?? '{}')).not.toHaveProperty('inspectionLevelCode');
  });

  it('수준이 없는 품목은 「미지정」에서 골라 지정한다', async () => {
    const { requests, user } = renderSelectedVersion([planSaveRoute(), ...levelRoutes([])]);
    await openConditionEdit(user);

    await user.click(await waitFor(levelSelect));
    expect(screen.getByRole('option', { name: '미지정' })).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: '수월' }));
    await saveConditions(user);

    await screen.findByText('저장했습니다');
    const put = requests.find((r) => r.method === 'PUT' && r.url.pathname === PLAN_DETAIL_PATH);
    expect(JSON.parse(put?.body ?? '{}')).toMatchObject({
      inspectionLevelCode: 'REDUCED',
      inspectionLevelVersionNo: null,
    });
    expect(levelWrites(requests)).toHaveLength(0);
  });

  it('서버가 수준을 거절하면 [수정]이 열린 채 표 위 알림에 알리고 아무것도 저장되지 않는다', async () => {
    const { user } = renderSelectedVersion([
      planSaveRoute(() =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'inspectionLevelCode',
                code: 'INVALID',
                message: '검사 수준은 품목이 있는 IQC 검사 기준에서만 정할 수 있습니다.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
      ...levelRoutes([LEVEL]),
    ]);
    await openConditionEdit(user);

    await user.click(await waitFor(levelSelect));
    await user.click(screen.getByRole('option', { name: '엄격' }));
    await saveConditions(user);

    expect(
      await within(conditionRegion()).findByText(
        '검사 수준은 품목이 있는 IQC 검사 기준에서만 정할 수 있습니다.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('저장했습니다')).not.toBeInTheDocument();
  });

  it('IQC 기준은 검사 수준 칸 옆 「변경 이력」 창에서 그 품목의 변경 이력을 보인다', async () => {
    const { requests, user } = renderSelectedPlan(levelRoutes([LEVEL]));

    expect(screen.queryByRole('tab', { name: '버전 관리' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '검사 수준 이력' })).not.toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: '변경 이력' }));
    const section = await screen.findByRole('region', { name: '검사 수준 변경 이력' });
    expect(await within(section).findByText('합성 최초 지정')).toBeInTheDocument();
    expect(within(section).queryByRole('heading')).not.toBeInTheDocument();
    const headers = within(section)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));
    expect(headers.slice(0, 4)).toEqual(['변경 일시', '변경 전', '변경 후', '변경자']);
    expect(within(section).getByText('최초 지정')).toBeInTheDocument();
    expect(within(section).getByText('합성 사용자')).toBeInTheDocument();
    expect(requestsTo(requests, HISTORIES)[0]?.url.searchParams.get('itemId')).toBe('5001');

    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(screen.getByRole('button', { name: /, 합성 검사기준 A$/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('변경 일시 머리를 누르면 오름 · 내림이 바뀌고, 사유는 글이면 왼쪽 · 「—」면 가운데로 놓는다', async () => {
    const later = {
      ...HISTORY_ROW,
      itemInspectionLevelHistoryId: 2,
      fromLevelCode: 'NORMAL',
      toLevelCode: 'TIGHTENED',
      reason: null,
      changedAt: '2026-11-05T00:00:00Z',
    };
    const { user } = renderSelectedPlan(levelRoutes([LEVEL], [later, HISTORY_ROW]));

    await user.click(await screen.findByRole('button', { name: '변경 이력' }));
    const section = await screen.findByRole('region', { name: '검사 수준 변경 이력' });
    await within(section).findByText('합성 최초 지정');
    const firstRowText = () => within(section).getAllByRole('row')[1]?.textContent ?? '';
    const header = within(section).getByRole('columnheader', { name: /변경 일시/ });

    expect(header).toHaveAttribute('aria-sort', 'descending');
    expect(firstRowText()).toContain('엄격');
    expect(within(section).getByText('—')).toHaveClass('is-empty');
    expect(within(section).getByText('합성 최초 지정')).not.toHaveClass('is-empty');

    await user.click(within(header).getByRole('button', { name: /변경 일시/ }));
    expect(header).toHaveAttribute('aria-sort', 'ascending');
    expect(firstRowText()).toContain('합성 최초 지정');

    await user.click(within(header).getByRole('button', { name: /변경 일시/ }));
    expect(header).toHaveAttribute('aria-sort', 'descending');
    expect(firstRowText()).toContain('엄격');
  });

  it('수준 변경 이력이 없으면 「검사 수준 변경 이력이 없습니다.」라고 낸다', async () => {
    const { user } = renderSelectedPlan(levelRoutes([LEVEL], []));

    await user.click(await screen.findByRole('button', { name: '변경 이력' }));
    const section = await screen.findByRole('region', { name: '검사 수준 변경 이력' });
    expect(await within(section).findByText('검사 수준 변경 이력이 없습니다.')).toBeInTheDocument();
  });

  it('「버전 이력」 창에는 검사 기준 이력만 있다 — 검사 수준 이력은 「변경 이력」 창 한 곳(#357)', async () => {
    const { user } = renderSelectedVersion([
      ...levelRoutes([LEVEL]),
      {
        match: (request) => isGet(request, '/audit/events'),
        respond: () => jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } }),
      },
    ]);
    await awaitVersionForm();

    await clickVersionMenu('버전 이력');
    const dialog = await screen.findByRole('dialog', { name: /^버전 이력/ });
    expect(within(dialog).queryByRole('tab')).not.toBeInTheDocument();
    expect(within(dialog).getByText('최근 1년')).toBeInTheDocument();
    expect(within(dialog).queryByText('합성 최초 지정')).not.toBeInTheDocument();
  });
});

describe('InspectionStandardScreen — 불량코드 목록', () => {
  const planDefect = (
    id: number,
    code: string,
    name: string,
    parent: [number, string, string],
    isActive = true,
  ) => ({
    defectCodeId: id,
    defectCode: code,
    defectName: name,
    parentDefectCodeId: parent[0],
    parentDefectCode: parent[1],
    parentDefectName: parent[2],
    isActive,
  });
  const APP: [number, string, string] = [100, 'APP', '외관'];
  const MLD: [number, string, string] = [200, 'MLD', '성형'];

  const detailWithDefects = (defectCodes: unknown[]): StubRoute => ({
    match: (request) => isGet(request, PLAN_DETAIL_PATH),
    respond: () =>
      jsonResponse(
        {
          inspectionPlan: inspectionPlanFixtures[0],
          editability: DEFAULT_EDITABILITY,
          defectCodes,
        },
        { headers: { ETag: '"7"' } },
      ),
  });
  const masterRoute: StubRoute = {
    match: (request) => isGet(request, '/quality/defect-codes'),
    respond: () =>
      jsonResponse({
        items: [
          {
            defectCodeId: 100,
            defectCode: 'APP',
            defectName: '외관',
            parentDefectCodeId: null,
            isActive: true,
          },
          {
            defectCodeId: 101,
            defectCode: 'APP-01',
            defectName: '스크래치',
            parentDefectCodeId: 100,
            isActive: true,
          },
          {
            defectCodeId: 102,
            defectCode: 'APP-02',
            defectName: '얼룩',
            parentDefectCodeId: 100,
            isActive: true,
          },
          {
            defectCodeId: 200,
            defectCode: 'MLD',
            defectName: '성형',
            parentDefectCodeId: null,
            isActive: true,
          },
          {
            defectCodeId: 201,
            defectCode: 'MLD-01',
            defectName: '미성형',
            parentDefectCodeId: 200,
            isActive: true,
          },
        ],
        page: { page: 1, size: 200, total: 5 },
      }),
  };
  const putRoute: StubRoute = {
    match: (request) =>
      request.method === 'PUT' && new URL(request.url).pathname === PLAN_DETAIL_PATH,
    respond: () => jsonResponse(inspectionPlanFixtures[0], { headers: { ETag: '"8"' } }),
  };

  it('대분류마다 한 줄로 상세 코드를 보이고 사용 중지 코드는 표시를 붙인다', async () => {
    renderSelectedVersion([
      detailWithDefects([
        planDefect(101, 'APP-01', '스크래치', APP),
        planDefect(102, 'APP-02', '얼룩', APP, false),
        planDefect(201, 'MLD-01', '미성형', MLD),
      ]),
    ]);

    const section = await screen.findByRole('region', { name: '불량코드' });
    expect(within(section).getByText('3개')).toBeInTheDocument();
    expect(within(section).getByText('스크래치 · 얼룩(사용 중지)')).toBeInTheDocument();
    expect(within(section).getByText('미성형')).toBeInTheDocument();
  });

  it('불량코드는 검사 지시문 바로 아래에 있다', async () => {
    renderSelectedVersion([detailWithDefects([planDefect(101, 'APP-01', '스크래치', APP)])]);

    const section = await screen.findByRole('region', { name: '불량코드' });
    const guideRow = (await screen.findByText(t.versionSection.rowGuide)).closest(
      '.inspection-standard-setting-row',
    );
    expect(guideRow?.nextElementSibling).toBe(section);
  });

  it('목록이 비면 결과 입력에서 전체가 보인다고 알린다', async () => {
    renderSelectedVersion([detailWithDefects([])]);

    const section = await screen.findByRole('region', { name: '불량코드' });
    expect(within(section).getByText(t.defectCodes.empty)).toBeInTheDocument();
  });

  it('[수정]에서 대분류를 모두 고르면 그 상세가 목록으로 저장되고 사용 중지 코드는 남는다', async () => {
    const { user, requests } = renderSelectedVersion([
      putRoute,
      masterRoute,
      detailWithDefects([planDefect(103, 'APP-03', '옛 코드', APP, false)]),
    ]);

    const section = await screen.findByRole('region', { name: '불량코드' });
    await user.click(within(section).getByRole('button', { name: '불량코드 수정' }));
    const dialog = await screen.findByRole('dialog', { name: '불량코드 선택' });
    await user.click(await within(dialog).findByRole('checkbox', { name: '외관 모두 선택' }));
    await user.click(within(dialog).getByRole('checkbox', { name: '미성형' }));
    expect(within(dialog).getByText('3개 선택')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: messages.common.save }));

    await waitFor(() => {
      expect(requests.some((request) => request.method === 'PUT')).toBe(true);
    });
    const put = requests.find((request) => request.method === 'PUT');
    expect(put?.headers.get('If-Match')).toBe('"7"');
    const body = JSON.parse(put?.body ?? '{}') as {
      defectCodeIds: number[];
      inspectionPlanCode: string;
    };
    expect([...body.defectCodeIds].sort()).toEqual([101, 102, 103, 201]);
    expect(body.inspectionPlanCode).toBe(inspectionPlanFixtures[0]!.inspectionPlanCode);
  });
});
