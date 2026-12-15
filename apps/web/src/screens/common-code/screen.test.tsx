import type { ConflictCause, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { pickDate } from '../../test/date-picker';
import {
  codeGroupFixtures,
  codeValueFixtures,
  departmentFixtures,
  partnerFixtures,
  partnerRoleFixtures,
  workerFixtures,
} from './fixtures';
import type { PartnerRoleRow } from './partner-role-draft';
import { PARTNER_ROLE_CODES } from './partner-role-vocab';
import { CommonCodeScreen } from './screen';
import type { Partner } from './types';

type Editability = components['schemas']['Editability'];

const ROUTE = '/master-data/common-code';

const CODE_GROUPS_PATH = '/mdm/code-groups';
const CODE_VALUES_PATH = '/mdm/code-values';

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

const DEFAULT_PAGE: PageStub = { page: 1, size: 50, total: codeGroupFixtures.length };

const codeGroupListRoute = (
  items = codeGroupFixtures,
  pageMeta: PageStub = DEFAULT_PAGE,
): StubRoute => ({
  match: (request) => isGet(request, CODE_GROUPS_PATH),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

const codeGroupDetailRoute = (
  codeGroupId = 1001,
  editability: Editability = { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 },
): StubRoute => ({
  match: (request) => isGet(request, `${CODE_GROUPS_PATH}/${String(codeGroupId)}`),
  respond: () =>
    jsonResponse(
      {
        codeGroup: codeGroupFixtures.find((row) => row.codeGroupId === codeGroupId),
        editability,
      },
      { headers: { ETag: 'W/"7"' } },
    ),
});

interface HistoryProbe {
  search: () => string;
  entries: () => number;
  back: () => void;
}

let probeNavigate: ReturnType<typeof useNavigate> | null = null;
let probeSearch = '';
let probePathname = '';
let probeKeys: string[] = [];

const RouterProbe = () => {
  const location = useLocation();

  probeNavigate = useNavigate();
  probeSearch = location.search;
  probePathname = location.pathname;
  if (probeKeys.at(-1) !== location.key) probeKeys.push(location.key);

  return null;
};

const renderScreen = (routes: StubRoute[], search = '') => {
  const { fetch, requests } = createRecordingFetch(routes);

  probeNavigate = null;
  probeSearch = '';
  probeKeys = [];

  const { queryClient } = renderWithProviders(
    <>
      <CommonCodeScreen />
      <RouterProbe />
    </>,
    { fetch, route: `${ROUTE}${search}`, dataRouter: true },
  );

  const history: HistoryProbe = {
    search: () => probeSearch,
    entries: () => probeKeys.length,
    back: () => {
      act(() => {
        void probeNavigate?.(-1);
      });
    },
  };

  const goTo = (to: string) => {
    act(() => {
      void probeNavigate?.(to);
    });
  };

  return {
    requests,
    queryClient,
    history,
    goTo,
    pathname: () => probePathname,
    user: userEvent.setup(),
  };
};

const confirmDiscardSwitch = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  const leave = messages.common.unsavedLeave;
  await user.click(
    within(await screen.findByRole('dialog', { name: leave.title })).getByRole('button', {
      name: leave.confirm,
    }),
  );
};

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

const codeGroupRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, CODE_GROUPS_PATH);

const filterPane = (): HTMLElement => screen.getByRole('region', { name: '조회 조건' });

const codeGroupPane = (): HTMLElement => screen.getByRole('region', { name: '코드그룹' });

const codeGroupFormPane = (): HTMLElement =>
  screen.getByRole('region', { name: '코드그룹 상세 정보' });

const codeGroupCreateDialog = (): HTMLElement => screen.getByRole('dialog', { name: '그룹 추가' });

const codeValueCreateDialog = (): HTMLElement =>
  screen.getByRole('dialog', { name: '코드값 추가' });

const codeValuePane = (): HTMLElement => screen.getByRole('region', { name: '코드값' });

const codeValueEditDialog = (): HTMLElement => screen.getByRole('dialog', { name: '코드값 수정' });

const openCodeValueEdit = async (
  user: ReturnType<typeof userEvent.setup>,
  code = 'SYN-CV-01',
): Promise<void> => {
  await user.click(await screen.findByRole('button', { name: `${code} 수정` }));
  await within(await screen.findByRole('dialog', { name: '코드값 수정' })).findByRole('textbox', {
    name: '코드명',
  });
};

const codeValueListRoute = (
  items = codeValueFixtures,
  pageMeta: PageStub = { page: 1, size: 50, total: codeValueFixtures.length },
): StubRoute => ({
  match: (request) => isGet(request, CODE_VALUES_PATH),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

const codeValueRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, CODE_VALUES_PATH);

const codeValueDetailRoute = (
  codeValueId = 2001,
  editability: Editability = {
    codeEditable: false,
    reason: 'NOT_COUNTABLE',
    referenceCount: null,
  },
): StubRoute => ({
  match: (request) => isGet(request, `${CODE_VALUES_PATH}/${String(codeValueId)}`),
  respond: () =>
    jsonResponse(
      {
        codeValue: codeValueFixtures.find((row) => row.codeValueId === codeValueId),
        editability,
      },
      { headers: { ETag: 'W/"3"' } },
    ),
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEPARTMENTS_PATH = '/mdm/departments';
const BUSINESS_UNITS_PATH = '/mdm/business-units';

const isDepartmentOptionsRequest = (request: Request): boolean => {
  const url = new URL(request.url);

  return (
    url.searchParams.get('includeInactive') === 'true' &&
    !url.searchParams.has('q') &&
    !url.searchParams.has('businessUnitId') &&
    !url.searchParams.has('page')
  );
};

const departmentListRoute = (
  items = departmentFixtures,
  pageMeta: PageStub = { page: 1, size: 50, total: departmentFixtures.length },
): StubRoute => ({
  match: (request) => isGet(request, DEPARTMENTS_PATH) && !isDepartmentOptionsRequest(request),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

const businessUnitFixtures = [
  {
    businessUnitId: 4001,
    legalEntityId: 5001,
    businessUnitCode: 'SYN-BU-01',
    businessUnitName: '합성 사업부 A',
    isActive: true,
  },
];

const businessUnitsRoute = (
  items: unknown[] = businessUnitFixtures,
  pageMeta: PageStub = { page: 1, size: 50, total: businessUnitFixtures.length },
): StubRoute => ({
  match: (request) => isGet(request, BUSINESS_UNITS_PATH),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

const departmentOptionsRoute = (
  items = departmentFixtures,
  pageMeta: PageStub = { page: 1, size: 50, total: departmentFixtures.length },
): StubRoute => ({
  match: (request) => isGet(request, DEPARTMENTS_PATH) && isDepartmentOptionsRequest(request),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

const departmentDetailRoute = (
  departmentId = 3001,
  editability: Editability = { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 },
): StubRoute => ({
  match: (request) => isGet(request, `${DEPARTMENTS_PATH}/${String(departmentId)}`),
  respond: () =>
    jsonResponse(
      {
        department: departmentFixtures.find((row) => row.departmentId === departmentId),
        editability,
      },
      { headers: { ETag: 'W/"5"' } },
    ),
});

const departmentRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, DEPARTMENTS_PATH);

const departmentPane = (): HTMLElement => screen.getByRole('region', { name: '부서' });

const departmentFormPane = (): HTMLElement =>
  screen.getByRole('region', { name: '부서 상세 정보' });

const departmentCreateDialog = (): HTMLElement => screen.getByRole('dialog', { name: '부서 추가' });

const orgRoutes = (): StubRoute[] => [departmentListRoute(), businessUnitsRoute()];

const neverFinishingResponse = (): Response =>
  new Response(new ReadableStream({ start: () => undefined }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

const deferredJsonResponse = (
  status: number,
): { response: Response; release: (body: unknown) => void } => {
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;

  const response = new Response(
    new ReadableStream<Uint8Array>({
      start: (source) => {
        controller = source;
      },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );

  return {
    response,
    release: (body) => {
      controller?.enqueue(new TextEncoder().encode(JSON.stringify(body)));
      controller?.close();
    },
  };
};

const orgDetailRoutes = (
  editability: Editability = { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 },
): StubRoute[] => [
  departmentListRoute(),
  businessUnitsRoute(),
  departmentOptionsRoute(),
  departmentDetailRoute(3001, editability),
];

describe('CommonCodeScreen — 탭', () => {
  it('탭 묶음에 만든 탭만 렌더되고 첫 탭이 활성이다', async () => {
    renderScreen([codeGroupListRoute()]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    const tablist = screen.getByRole('tablist', { name: '공통코드·조직·작업자' });
    const tabs = within(tablist).getAllByRole('tab');

    expect(tabs.map((element) => element.textContent)).toEqual([
      '공통코드',
      '조직(부서)',
      '작업자',
      '거래처 역할',
    ]);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
  });

  it('주소의 탭 값이 모르는 값이면 공통코드 탭으로 떨어진다', async () => {
    renderScreen([codeGroupListRoute()], '?tab=xyz');

    expect(await screen.findByRole('button', { name: 'SYN-GRP-01' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '공통코드' })).toHaveAttribute('aria-selected', 'true');
  });

  it('주소의 탭 값이 비어 있어도 공통코드 탭으로 떨어진다', async () => {
    renderScreen([codeGroupListRoute()], '?tab=');

    expect(await screen.findByRole('button', { name: 'SYN-GRP-01' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '공통코드' })).toHaveAttribute('aria-selected', 'true');
  });

  it('←/→ 는 이웃 탭(끝에서 돌아감), Home/End 는 처음 · 마지막 탭으로 옮기고 포커스도 따라간다', async () => {
    const { history, user } = renderScreen([
      codeGroupListRoute(),
      ...orgRoutes(),
      ...workerRoutes(),
      ...partnerRoutes(),
    ]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });
    const tabOf = (name: string): HTMLElement => screen.getByRole('tab', { name });
    const expectActive = (name: string, tab: string): void => {
      expect(tabOf(name)).toHaveAttribute('aria-selected', 'true');
      expect(tabOf(name)).toHaveFocus();
      expect(history.search()).toContain(`tab=${tab}`);
    };

    tabOf('공통코드').focus();
    await user.keyboard('{ArrowRight}');
    expectActive('조직(부서)', 'org');
    await user.keyboard('{End}');
    expectActive('거래처 역할', 'partner');
    await user.keyboard('{ArrowRight}');
    expectActive('공통코드', 'code');
    await user.keyboard('{ArrowLeft}');
    expectActive('거래처 역할', 'partner');
    await user.keyboard('{Home}');
    expectActive('공통코드', 'code');
    expect(tabOf('공통코드')).not.toHaveAttribute('aria-current');
  });
});

describe('CommonCodeScreen — 코드그룹 목록 조회', () => {
  it('화면에 들어오면 목록 요청이 한 번 나가고 조건이 없으면 쿼리도 없다', async () => {
    const { requests } = renderScreen([codeGroupListRoute()]);

    expect(await screen.findByRole('button', { name: 'SYN-GRP-01' })).toBeInTheDocument();

    const first = codeGroupRequests(requests);
    expect(first).toHaveLength(1);
    expect(first[0]?.url.search).toBe('');
  });

  it('서버 응답의 코드그룹을 표에 그린다', async () => {
    renderScreen([codeGroupListRoute()]);

    expect(await screen.findByRole('button', { name: 'SYN-GRP-01' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'SYN-GRP-02' })).toBeInTheDocument();
    expect(screen.getByText('합성 코드그룹 A')).toBeInTheDocument();
  });

  it('검색어를 걸고 조회를 누르면 q가 요청 쿼리에 실린다', async () => {
    const { requests, user } = renderScreen([codeGroupListRoute()]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    await user.type(screen.getByLabelText('코드그룹 검색'), 'SYN');
    await user.click(within(filterPane()).getByRole('button', { name: '조회' }));

    expect(codeGroupRequests(requests).at(-1)?.url.searchParams.get('q')).toBe('SYN');
  });

  it('빈 검색어는 쿼리에 싣지 않는다', async () => {
    const { requests, user } = renderScreen([codeGroupListRoute()]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    await user.click(within(filterPane()).getByRole('button', { name: '조회' }));

    expect(codeGroupRequests(requests).at(-1)?.url.searchParams.has('q')).toBe(false);
  });

  it('미사용 포함이 꺼져 있으면 includeInactive를 싣지 않는다', async () => {
    const { requests } = renderScreen([codeGroupListRoute()]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    expect(codeGroupRequests(requests)[0]?.url.searchParams.has('includeInactive')).toBe(false);
  });

  it('미사용 포함을 켜면 includeInactive=true가 실린다', async () => {
    const { requests, user } = renderScreen([codeGroupListRoute()]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    await user.click(screen.getByRole('checkbox', { name: '미사용 포함' }));

    expect(codeGroupRequests(requests).at(-1)?.url.searchParams.get('includeInactive')).toBe(
      'true',
    );
  });

  it('조회 조건은 주소에 남는다 — 새로고침·공유가 같은 결과를 낸다', async () => {
    const { requests } = renderScreen([codeGroupListRoute()], '?q=SYN&inactive=1');
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    const first = codeGroupRequests(requests)[0];
    expect(first?.url.searchParams.get('q')).toBe('SYN');
    expect(first?.url.searchParams.get('includeInactive')).toBe('true');
    expect(screen.getByRole('checkbox', { name: '미사용 포함' })).toBeChecked();
  });

  it('코드그룹 목록 위에 「임시 목록」 안내를 두지 않는다', async () => {
    renderScreen([codeGroupListRoute()]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    expect(screen.queryByText(/임시 목록/)).toBeNull();
  });
});

describe('CommonCodeScreen — 조회 실패 (C10)', () => {
  it('조회에 실패하면 표와 빈 상태 대신 오류 배너와 다시 시도가 뜬다', async () => {
    renderScreen([
      {
        match: (request) => isGet(request, CODE_GROUPS_PATH),
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);

    expect(await screen.findByText('목록을 불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('등록된 코드그룹이 없습니다')).not.toBeInTheDocument();
    expect(
      screen.getByText('잠시 뒤 재시도하세요. 지속적인 요청 불가 시 담당자에게 문의하세요.'),
    ).toBeInTheDocument();
  });

  it('403이면 권한 안내를 낸다', async () => {
    renderScreen([
      {
        match: (request) => isGet(request, CODE_GROUPS_PATH),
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
    renderWithProviders(<CommonCodeScreen />, {
      fetch: () => Promise.reject(new Error('네트워크 실패')),
      route: ROUTE,
      dataRouter: true,
    });

    expect(
      await screen.findByText('네트워크 연결이 끊겼습니다. 연결을 확인한 뒤 다시 시도하세요.'),
    ).toBeInTheDocument();
  });

  it('다시 시도를 누르면 목록 요청이 한 번 더 나간다', async () => {
    const { requests, user } = renderScreen([
      {
        match: (request) => isGet(request, CODE_GROUPS_PATH),
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);
    await screen.findByText('목록을 불러오지 못했습니다');

    await user.click(screen.getByRole('button', { name: '다시 시도' }));

    expect(codeGroupRequests(requests).length).toBeGreaterThan(1);
  });
});

describe('CommonCodeScreen — 빈 상태 (C9)', () => {
  it('0건이면 등록된 것이 없다고 낸다', async () => {
    renderScreen([codeGroupListRoute([], { page: 1, size: 50, total: 0 })]);

    expect(await screen.findByText('등록된 코드그룹이 없습니다')).toBeInTheDocument();
  });

  it('조건이 걸린 0건에는 초기화로 돌아갈 길을 준다', async () => {
    const { requests, user } = renderScreen(
      [codeGroupListRoute([], { page: 1, size: 50, total: 0 })],
      '?q=SYN',
    );

    expect(await screen.findByText('조건에 맞는 코드그룹이 없습니다')).toBeInTheDocument();

    const emptyReset = screen.getAllByRole('button', { name: '초기화' }).at(-1);
    await user.click(emptyReset as HTMLElement);

    expect(codeGroupRequests(requests).at(-1)?.url.searchParams.has('q')).toBe(false);
  });
});

describe('CommonCodeScreen — 쪽 이동 (C7·C8)', () => {
  it('다음을 누르면 page가 오르고 요청에 실린다', async () => {
    const { requests, user } = renderScreen([
      codeGroupListRoute(codeGroupFixtures, { page: 1, size: 2, total: 10 }),
    ]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    await user.click(within(codeGroupPane()).getByRole('button', { name: '다음' }));

    expect(codeGroupRequests(requests).at(-1)?.url.searchParams.get('page')).toBe('2');
  });

  it('첫 쪽에서 이전이 비활성이다', async () => {
    renderScreen([codeGroupListRoute(codeGroupFixtures, { page: 1, size: 2, total: 10 })]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    expect(within(codeGroupPane()).getByRole('button', { name: '이전' })).toBeDisabled();
  });

  it('마지막 쪽에서 다음이 비활성이다', async () => {
    renderScreen(
      [codeGroupListRoute(codeGroupFixtures, { page: 5, size: 2, total: 10 })],
      '?page=5',
    );
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    expect(within(codeGroupPane()).getByRole('button', { name: '다음' })).toBeDisabled();
  });

  it('전체가 0건이면 범위를 지어내지 않는다', async () => {
    renderScreen([codeGroupListRoute([], { page: 1, size: 50, total: 0 })]);

    expect(await screen.findByText('총 0건')).toBeInTheDocument();
  });

  it('쪽을 옮기면 grp·val·vpage가 주소에서 사라진다', async () => {
    const { requests, user } = renderScreen(
      [
        codeGroupListRoute(codeGroupFixtures, { page: 1, size: 2, total: 10 }),
        codeGroupDetailRoute(),
      ],
      '?grp=1001&val=2001&vpage=3',
    );
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    await user.click(within(codeGroupPane()).getByRole('button', { name: '다음' }));

    expect(await screen.findByText('코드그룹을 선택하세요.')).toBeInTheDocument();
    expect(codeGroupRequests(requests).at(-1)?.url.searchParams.get('page')).toBe('2');
  });
});

describe('CommonCodeScreen — 조건 변경과 선택 (C6·C11)', () => {
  it('조건이 바뀌면 page·grp·val·vpage가 주소에서 사라진다', async () => {
    const { requests, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute()],
      '?page=3&grp=1001&val=2001&vpage=2&new=value',
    );
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    await user.type(screen.getByLabelText('코드그룹 검색'), 'SYN');
    await user.click(within(filterPane()).getByRole('button', { name: '조회' }));

    const last = codeGroupRequests(requests).at(-1);
    expect(last?.url.searchParams.has('page')).toBe(false);
    expect(last?.url.searchParams.get('q')).toBe('SYN');
    expect(await screen.findByText('코드그룹을 선택하세요.')).toBeInTheDocument();
  });

  it('그룹코드를 누르면 그 행에 선택 표식이 선다', async () => {
    const { user } = renderScreen([codeGroupListRoute(), codeGroupDetailRoute(1002)]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    await user.click(screen.getByRole('button', { name: 'SYN-GRP-02' }));

    expect(screen.getByRole('button', { name: 'SYN-GRP-02' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('고르기 전에는 우 칸이 선택 전 안내를 낸다', async () => {
    renderScreen([codeGroupListRoute()]);

    expect(await screen.findByText('코드그룹을 선택하세요.')).toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 코드그룹 상세 (C14·C15·C19)', () => {
  it('그룹을 고르면 상세 요청이 한 번 나간다', async () => {
    const { requests, user } = renderScreen([codeGroupListRoute(), codeGroupDetailRoute()]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    expect(requestsTo(requests, `${CODE_GROUPS_PATH}/1001`)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'SYN-GRP-01' }));
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });

    expect(requestsTo(requests, `${CODE_GROUPS_PATH}/1001`)).toHaveLength(1);
  });

  it('폼이 상세 값으로 채워진다', async () => {
    renderScreen([codeGroupListRoute(), codeGroupDetailRoute()], '?grp=1001');

    expect(await screen.findByLabelText('그룹코드')).toHaveValue('SYN-GRP-01');
    expect(screen.getByLabelText('그룹명')).toHaveValue('합성 코드그룹 A');
    expect(screen.getByLabelText('설명')).toHaveValue('합성 설명 A');
  });

  it('입력 중에 상세 캐시가 갱신돼도 입력값이 유지된다', async () => {
    const { user, requests, queryClient } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute()],
      '?grp=1001',
    );
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });

    await user.type(screen.getByLabelText('그룹명'), '-편집중');

    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['common-code-groups'] });
    });

    await waitFor(() => {
      expect(requestsTo(requests, `${CODE_GROUPS_PATH}/1001`).length).toBeGreaterThan(1);
    });

    expect(screen.getByLabelText('그룹명')).toHaveValue('합성 코드그룹 A-편집중');
  });

  it('codeEditable이 거짓이면 reason이 EDITABLE이어도 그룹코드가 잠긴다', async () => {
    renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(1001, {
          codeEditable: false,
          reason: 'EDITABLE',
          referenceCount: 3,
        }),
      ],
      '?grp=1001',
    );

    expect(await screen.findByLabelText('그룹코드')).toBeDisabled();
    expect(screen.queryByText('변경 불가')).toBeNull();
    expect(
      screen.getAllByTitle(
        '지금은 코드를 바꿀 수 없습니다. 변경이 필요하면 담당자에게 문의하세요.',
      )[0],
    ).toHaveTextContent(/^그룹코드/);
    expect(screen.getByLabelText('그룹코드')).toHaveAccessibleDescription(
      '지금은 코드를 바꿀 수 없습니다. 변경이 필요하면 담당자에게 문의하세요.',
    );
  });

  it('codeEditable이 참이면 그룹코드를 고칠 수 있다', async () => {
    renderScreen([codeGroupListRoute(), codeGroupDetailRoute()], '?grp=1001');

    expect(await screen.findByLabelText('그룹코드')).toBeEnabled();
  });

  it('상세 조회에 실패하면 폼 대신 배너를 낸다', async () => {
    renderScreen(
      [
        codeGroupListRoute(),
        {
          match: (request) => isGet(request, `${CODE_GROUPS_PATH}/1001`),
          respond: () => jsonResponse({ message: '' }, { status: 500 }),
        },
      ],
      '?grp=1001',
    );

    expect(await screen.findByText('목록을 불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '코드그룹 상세 정보' })).not.toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 코드그룹 수정 (C16·C17·C18·C20)', () => {
  const updateRoute: StubRoute = {
    match: (request) =>
      request.method === 'PUT' && new URL(request.url).pathname === `${CODE_GROUPS_PATH}/1001`,
    respond: () =>
      jsonResponse(
        { ...codeGroupFixtures[0], groupName: '고친 이름' },
        { headers: { ETag: 'W/"8"' } },
      ),
  };

  const openEditForm = async () => {
    const rendered = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), updateRoute],
      '?grp=1001',
    );
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });

    return rendered;
  };

  it('저장이 PUT으로 나가고 UUID 멱등 키와 If-Match가 둘 다 실린다', async () => {
    const { requests, user } = await openEditForm();

    await user.type(screen.getByLabelText('그룹명'), 'X');
    await user.click(within(codeGroupFormPane()).getByRole('button', { name: '저장' }));

    const put = await waitFor(() => {
      const found = requests.find((request) => request.method === 'PUT');
      expect(found).toBeDefined();
      return found as RecordedRequest;
    });

    expect(put.url.pathname).toBe(`${CODE_GROUPS_PATH}/1001`);
    expect(put.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(put.headers.get('If-Match')).toBe('W/"7"');
  });

  it('저장 본문에 isActive·codeGroupId가 없다', async () => {
    const { requests, user } = await openEditForm();

    await user.type(screen.getByLabelText('그룹명'), 'X');
    await user.click(within(codeGroupFormPane()).getByRole('button', { name: '저장' }));

    const put = await waitFor(() => {
      const found = requests.find((request) => request.method === 'PUT');
      expect(found).toBeDefined();
      return found as RecordedRequest;
    });

    const body = JSON.parse(put.body) as Record<string, unknown>;
    expect('isActive' in body).toBe(false);
    expect('codeGroupId' in body).toBe(false);
    expect(Object.keys(body).sort()).toEqual(['description', 'groupCode', 'groupName']);
  });

  it('필수를 비우면 요청이 나가지 않고 인라인 오류가 뜬다', async () => {
    const { requests, user } = await openEditForm();

    await user.clear(screen.getByLabelText('그룹명'));
    await user.click(within(codeGroupFormPane()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('필수 입력 항목입니다.')).toBeInTheDocument();
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  it('공백만 넣어도 막고, 값을 고치면 그 오류가 지워진다', async () => {
    const { requests, user } = await openEditForm();

    await user.clear(screen.getByLabelText('그룹명'));
    await user.type(screen.getByLabelText('그룹명'), '   ');
    await user.click(within(codeGroupFormPane()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('그룹명은 공백만으로 지정할 수 없습니다.')).toBeInTheDocument();
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);

    await user.type(screen.getByLabelText('그룹명'), '고친 이름');

    expect(screen.queryByText('그룹명은 공백만으로 지정할 수 없습니다.')).not.toBeInTheDocument();
  });

  it('길이 상한을 넘으면 막는다', async () => {
    const { requests, user } = await openEditForm();

    await user.clear(screen.getByLabelText('그룹코드'));
    await user.type(screen.getByLabelText('그룹코드'), 'A'.repeat(51));
    await user.click(within(codeGroupFormPane()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('그룹코드는 50자를 넘을 수 없습니다.')).toBeInTheDocument();
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  it('409면 원인별 문구와 최신 불러오기가 나온다', async () => {
    const { requests, user } = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        {
          match: (request) =>
            request.method === 'PUT' &&
            new URL(request.url).pathname === `${CODE_GROUPS_PATH}/1001`,
          respond: () => jsonResponse({ conflictCause: 'erpSync', message: '' }, { status: 409 }),
        },
      ],
      '?grp=1001',
    );
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });

    await user.type(screen.getByLabelText('그룹명'), 'X');
    await user.click(within(codeGroupFormPane()).getByRole('button', { name: '저장' }));

    expect(
      await screen.findByText(
        '외부 시스템에서 이 항목이 다시 동기화됐습니다. 최신 내용을 불러온 뒤 다시 저장하세요.',
      ),
    ).toBeInTheDocument();

    const before = requestsTo(requests, `${CODE_GROUPS_PATH}/1001`).filter(
      (request) => request.method === 'GET',
    ).length;

    await user.click(screen.getByRole('button', { name: '최신 불러오기' }));

    await waitFor(() => {
      expect(
        requestsTo(requests, `${CODE_GROUPS_PATH}/1001`).filter(
          (request) => request.method === 'GET',
        ).length,
      ).toBeGreaterThan(before);
    });
  });

  it('409가 아닌 실패에는 최신 불러오기를 내지 않는다', async () => {
    const { user } = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        {
          match: (request) =>
            request.method === 'PUT' &&
            new URL(request.url).pathname === `${CODE_GROUPS_PATH}/1001`,
          respond: () =>
            jsonResponse(
              { errors: [{ scope: 'screen', code: 'STANDARD', message: '저장할 수 없습니다.' }] },
              { status: 400 },
            ),
        },
      ],
      '?grp=1001',
    );
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });

    await user.type(screen.getByLabelText('그룹명'), 'X');
    await user.click(within(codeGroupFormPane()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('저장할 수 없습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '최신 불러오기' })).not.toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 코드그룹 등록 (C21)', () => {
  const createRoute: StubRoute = {
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === CODE_GROUPS_PATH,
    respond: () =>
      jsonResponse(
        {
          codeGroupId: 1009,
          groupCode: 'SYN-GRP-09',
          groupName: '합성 코드그룹 I',
          description: null,
          isActive: true,
        },
        { status: 201 },
      ),
  };

  const openCreateForm = async () => {
    const rendered = renderScreen([
      codeGroupListRoute(),
      createRoute,
      {
        match: (request) => isGet(request, `${CODE_GROUPS_PATH}/1009`),
        respond: () =>
          jsonResponse(
            {
              codeGroup: {
                codeGroupId: 1009,
                groupCode: 'SYN-GRP-09',
                groupName: '합성 코드그룹 I',
                description: null,
                isActive: true,
              },
              editability: { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 },
            },
            { headers: { ETag: 'W/"1"' } },
          ),
      },
    ]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    await rendered.user.click(screen.getByRole('button', { name: '코드그룹' }));
    await screen.findByRole('dialog', { name: '그룹 추가' });

    return rendered;
  };

  it('등록 저장이 POST로 나가고 If-Match가 없다', async () => {
    const { requests, user } = await openCreateForm();

    await user.type(screen.getByLabelText('그룹코드'), 'SYN-GRP-09');
    await user.type(screen.getByLabelText('그룹명'), '합성 코드그룹 I');
    await user.click(within(codeGroupCreateDialog()).getByRole('button', { name: '그룹 추가' }));

    const post = await waitFor(() => {
      const found = requests.find((request) => request.method === 'POST');
      expect(found).toBeDefined();
      return found as RecordedRequest;
    });

    expect(post.url.pathname).toBe(CODE_GROUPS_PATH);
    expect(post.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(post.headers.has('If-Match')).toBe(false);
  });

  it('등록에 성공하면 새 그룹으로 옮겨 가고 new가 사라진다', async () => {
    const { requests, user } = await openCreateForm();

    await user.type(screen.getByLabelText('그룹코드'), 'SYN-GRP-09');
    await user.type(screen.getByLabelText('그룹명'), '합성 코드그룹 I');
    await user.click(within(codeGroupCreateDialog()).getByRole('button', { name: '그룹 추가' }));

    await waitFor(() => {
      expect(requestsTo(requests, `${CODE_GROUPS_PATH}/1009`)).toHaveLength(1);
    });
    expect(await screen.findByRole('button', { name: '저장' })).toBeInTheDocument();
  });

  it('등록에 성공하면 목록이 다시 조회된다', async () => {
    const { requests, user } = await openCreateForm();
    const before = codeGroupRequests(requests).filter((request) => request.method === 'GET').length;

    await user.type(screen.getByLabelText('그룹코드'), 'SYN-GRP-09');
    await user.type(screen.getByLabelText('그룹명'), '합성 코드그룹 I');
    await user.click(within(codeGroupCreateDialog()).getByRole('button', { name: '그룹 추가' }));

    await waitFor(() => {
      expect(
        codeGroupRequests(requests).filter((request) => request.method === 'GET').length,
      ).toBeGreaterThan(before);
    });
  });

  it('등록 폼을 열면 고른 그룹의 상세를 조회하지 않는다', async () => {
    const { requests, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute()],
      '?grp=1001',
    );
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });
    const before = requestsTo(requests, `${CODE_GROUPS_PATH}/1001`).length;

    await user.click(screen.getByRole('button', { name: '코드그룹' }));

    expect(within(codeGroupCreateDialog()).getByLabelText('그룹코드')).toHaveValue('');
    expect(requestsTo(requests, `${CODE_GROUPS_PATH}/1001`)).toHaveLength(before);
  });
});

describe('CommonCodeScreen — 코드그룹 사용 중지 (C22)', () => {
  const deactivateRoute: StubRoute = {
    match: (request) =>
      request.method === 'POST' &&
      new URL(request.url).pathname === `${CODE_GROUPS_PATH}/1001:deactivate`,
    respond: () => jsonResponse({ ...codeGroupFixtures[0], isActive: false }),
  };

  const openEditForm = async (routes: StubRoute[] = [deactivateRoute]) => {
    const rendered = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), ...routes],
      '?grp=1001',
    );
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });

    return rendered;
  };

  it('사용 중지를 누르면 확인 창이 열리고 확인 전에는 요청이 나가지 않는다', async () => {
    const { requests, user } = await openEditForm();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(within(codeGroupFormPane()).getByRole('button', { name: '사용 중지' }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(requests.some((request) => request.method === 'POST')).toBe(false);
  });

  it('확인 창이 제목 · 설명 · 주의 줄을 내고 대상 줄은 없다', async () => {
    const { user } = await openEditForm();

    await user.click(within(codeGroupFormPane()).getByRole('button', { name: '사용 중지' }));

    const dialog = within(screen.getByRole('dialog', { name: '코드그룹 사용 중지' }));
    expect(dialog.queryByText('합성 코드그룹 A (SYN-GRP-01)')).toBeNull();
    expect(
      dialog.getByText(
        '사용을 중지하면 새로 선택할 수 없습니다. 기존 기록에는 이 코드그룹이 그대로 표시됩니다.',
      ),
    ).toBeInTheDocument();
    expect(dialog.getByText('사용 중지 후에는 사용을 재개할 수 없습니다.')).toBeInTheDocument();
  });

  it('확인하면 :deactivate로 나가고 멱등 키와 If-Match가 둘 다 실린다', async () => {
    const { requests, user } = await openEditForm();

    await user.click(within(codeGroupFormPane()).getByRole('button', { name: '사용 중지' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }));

    const post = await waitFor(() => {
      const found = requests.find((request) => request.method === 'POST');
      expect(found).toBeDefined();
      return found as RecordedRequest;
    });

    expect(post.url.pathname).toBe(`${CODE_GROUPS_PATH}/1001:deactivate`);
    expect(post.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(post.headers.get('If-Match')).toBe('W/"7"');
  });

  it('중지에 성공하면 상세와 목록이 다시 조회된다', async () => {
    const { requests, user } = await openEditForm();
    const beforeDetail = requestsTo(requests, `${CODE_GROUPS_PATH}/1001`).length;
    const beforeList = codeGroupRequests(requests).filter(
      (request) => request.method === 'GET',
    ).length;

    await user.click(within(codeGroupFormPane()).getByRole('button', { name: '사용 중지' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }));

    await waitFor(() => {
      expect(requestsTo(requests, `${CODE_GROUPS_PATH}/1001`).length).toBeGreaterThan(beforeDetail);
      expect(
        codeGroupRequests(requests).filter((request) => request.method === 'GET').length,
      ).toBeGreaterThan(beforeList);
    });
  });

  it('중지에 실패해도 확인 창이 닫히지 않는다', async () => {
    const { user } = await openEditForm([
      {
        match: (request) =>
          request.method === 'POST' &&
          new URL(request.url).pathname === `${CODE_GROUPS_PATH}/1001:deactivate`,
        respond: () => jsonResponse({ conflictCause: 'user', message: '' }, { status: 409 }),
      },
    ]);

    await user.click(within(codeGroupFormPane()).getByRole('button', { name: '사용 중지' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }));

    expect(
      await within(screen.getByRole('dialog')).findByText(
        '다른 사용자가 먼저 저장했습니다. 최신 내용을 불러온 뒤 다시 저장하세요.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('확인 창에 참조 건수를 내지 않는다', async () => {
    const { user } = await openEditForm();

    await user.click(within(codeGroupFormPane()).getByRole('button', { name: '사용 중지' }));

    expect(screen.getByRole('dialog').textContent).not.toMatch(/\d+\s*건/);
  });

  it('이미 미사용이면 사용 중지가 비활성이고 사유가 붙는다', async () => {
    renderScreen([codeGroupListRoute(), codeGroupDetailRoute(1003)], '?grp=1003');
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });

    const button = within(codeGroupFormPane()).getByRole('button', { name: '사용 중지' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(
      '이미 미사용인 코드그룹입니다. 다시 사용 중지할 수 없습니다.',
    );
  });

  it('창을 닫으면 DOM에서 사라진다', async () => {
    const { user } = await openEditForm();

    await user.click(within(codeGroupFormPane()).getByRole('button', { name: '사용 중지' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '취소' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 나가는 중인 코드그룹 저장의 매임과 잠금 (G-30)', () => {
  const codeGroupSaveButton = (): HTMLElement =>
    within(codeGroupFormPane()).getByRole('button', { name: '저장' });

  const codeGroupUpdateRoute = (codeGroupId: number, respond: StubRoute['respond']): StubRoute => ({
    match: (request) =>
      request.method === 'PUT' &&
      new URL(request.url).pathname === `${CODE_GROUPS_PATH}/${String(codeGroupId)}`,
    respond,
  });

  const twoGroupRoutes = (): StubRoute[] => [
    codeGroupListRoute(),
    codeGroupDetailRoute(1001),
    codeGroupDetailRoute(1002),
  ];

  const groupNameFieldFailure = {
    message: '',
    errors: [
      { scope: 'field', field: 'groupName', code: 'DUPLICATE', message: '이미 있는 그룹명입니다.' },
    ],
  };

  const createFailure = {
    message: '',
    errors: [
      { scope: 'screen', code: 'STANDARD', message: '저장할 수 없습니다.' },
      { scope: 'field', field: 'groupName', code: 'DUPLICATE', message: '이미 있는 그룹명입니다.' },
    ],
  };

  const codeGroupCreateRoute = (respond: StubRoute['respond']): StubRoute => ({
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === CODE_GROUPS_PATH,
    respond,
  });

  const addCodeGroupButton = (): HTMLElement =>
    within(codeGroupCreateDialog()).getByRole('button', { name: '그룹 추가' });

  const startCreate = async (user: ReturnType<typeof userEvent.setup>, groupName: string) => {
    await user.click(screen.getByRole('button', { name: '코드그룹' }));
    await screen.findByRole('dialog', { name: '그룹 추가' });
    await user.type(screen.getByLabelText('그룹코드'), 'SYN-GRP-09');
    await user.type(screen.getByLabelText('그룹명'), groupName);
    await user.click(addCodeGroupButton());
  };

  const reopenCreateFormWith = async (
    user: ReturnType<typeof userEvent.setup>,
    groupName: string,
  ) => {
    await user.click(within(codeGroupCreateDialog()).getByRole('button', { name: '취소' }));
    await user.click(screen.getByRole('button', { name: '코드그룹' }));
    await user.type(screen.getByLabelText('그룹명'), groupName);
  };

  const startSaveOnFirstGroup = async (user: ReturnType<typeof userEvent.setup>) => {
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });
    await user.type(screen.getByLabelText('그룹명'), 'X');
    await user.click(codeGroupSaveButton());
  };

  const selectSecondGroup = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(within(codeGroupPane()).getByRole('button', { name: 'SYN-GRP-02' }));
    await screen.findByDisplayValue('합성 코드그룹 B');
  };

  it('저장이 나가는 중에 옮겨 간 코드그룹은 진행 표시 없이 사유와 함께 잠긴다', async () => {
    const { user } = renderScreen(
      [...twoGroupRoutes(), codeGroupUpdateRoute(1001, neverFinishingResponse)],
      '?grp=1001',
    );

    await startSaveOnFirstGroup(user);
    await waitFor(() => {
      expect(codeGroupSaveButton()).toHaveAttribute('aria-busy', 'true');
    });

    await selectSecondGroup(user);

    const save = codeGroupSaveButton();

    expect(save).toBeDisabled();
    expect(within(codeGroupFormPane()).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(save).not.toHaveAttribute('aria-busy', 'true');
  });

  it('저장이 뒤늦게 실패해도 그사이 옮겨 간 코드그룹에 배너가 서지 않는다', async () => {
    const deferred = deferredJsonResponse(400);

    const { user } = renderScreen(
      [...twoGroupRoutes(), codeGroupUpdateRoute(1001, () => deferred.response)],
      '?grp=1001',
    );

    await startSaveOnFirstGroup(user);
    await selectSecondGroup(user);

    await user.type(screen.getByLabelText('그룹명'), 'Y');
    expect(within(codeGroupFormPane()).getByRole('button', { name: '저장' })).toBeDisabled();

    await act(async () => {
      deferred.release({
        message: '',
        errors: [{ scope: 'screen', code: 'STANDARD', message: '저장할 수 없습니다.' }],
      });
    });

    await waitFor(() => {
      expect(codeGroupSaveButton()).toBeEnabled();
    });
    expect(within(codeGroupFormPane()).queryByText('저장할 수 없습니다.')).not.toBeInTheDocument();
  });

  it('내 저장이 필드 오류로 실패하면 그 칸 옆에 사유가 선다', async () => {
    const { user } = renderScreen(
      [
        ...twoGroupRoutes(),
        codeGroupUpdateRoute(1001, () => jsonResponse(groupNameFieldFailure, { status: 400 })),
      ],
      '?grp=1001',
    );

    await startSaveOnFirstGroup(user);

    expect(
      await within(codeGroupFormPane()).findByText('이미 있는 그룹명입니다.'),
    ).toBeInTheDocument();
  });

  it('저장이 뒤늦게 실패해도 그사이 옮겨 간 코드그룹의 입력칸에 필드 오류가 서지 않는다', async () => {
    const deferred = deferredJsonResponse(400);

    const { user } = renderScreen(
      [...twoGroupRoutes(), codeGroupUpdateRoute(1001, () => deferred.response)],
      '?grp=1001',
    );

    await startSaveOnFirstGroup(user);
    await selectSecondGroup(user);
    await user.type(screen.getByLabelText('그룹명'), 'Y');

    await act(async () => {
      deferred.release(groupNameFieldFailure);
    });

    await waitFor(() => {
      expect(codeGroupSaveButton()).toBeEnabled();
    });
    expect(
      within(codeGroupFormPane()).queryByText('이미 있는 그룹명입니다.'),
    ).not.toBeInTheDocument();
  });

  it('저장이 나가는 중에 코드그룹을 옮겨도 그 저장의 되먹임이 끊기지 않는다', async () => {
    const deferred = deferredJsonResponse(200);

    const { requests, user } = renderScreen(
      [...twoGroupRoutes(), codeGroupUpdateRoute(1001, () => deferred.response)],
      '?grp=1001',
    );

    await startSaveOnFirstGroup(user);
    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });

    await selectSecondGroup(user);

    await act(async () => {
      deferred.release({ ...codeGroupFixtures[0], groupName: '고친 이름' });
    });

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
  });

  it('저장이 나가는 중에 코드그룹을 옮겨도 그 성공이 옮겨 간 코드그룹의 폼을 덮지 않는다', async () => {
    const deferred = deferredJsonResponse(200);
    let otherDetailCalls = 0;

    const { user } = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(1001),
        {
          match: (request) => isGet(request, `${CODE_GROUPS_PATH}/1002`),
          respond: () => {
            otherDetailCalls += 1;

            return otherDetailCalls === 1
              ? jsonResponse(
                  {
                    codeGroup: codeGroupFixtures[1],
                    editability: { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 },
                  },
                  { headers: { ETag: 'W/"7"' } },
                )
              : neverFinishingResponse();
          },
        },
        codeGroupUpdateRoute(1001, () => deferred.response),
      ],
      '?grp=1001',
    );

    await startSaveOnFirstGroup(user);
    await selectSecondGroup(user);

    await act(async () => {
      deferred.release({ ...codeGroupFixtures[0], groupName: '고친 이름' });
    });

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    expect(screen.getByLabelText('그룹코드')).toHaveValue('SYN-GRP-02');
    expect(screen.getByLabelText('그룹명')).toHaveValue('합성 코드그룹 B');
  });

  it('등록이 나가는 중에 다른 코드그룹을 골라도 그 성공이 주소를 끌고 가지 않는다', async () => {
    const deferred = deferredJsonResponse(201);

    const { requests, history, user } = renderScreen([
      codeGroupListRoute(),
      codeGroupDetailRoute(1002),
      {
        match: (request) =>
          request.method === 'POST' && new URL(request.url).pathname === CODE_GROUPS_PATH,
        respond: () => deferred.response,
      },
    ]);

    await user.click(await screen.findByRole('button', { name: '코드그룹' }));
    await user.type(screen.getByLabelText('그룹코드'), 'SYN-GRP-09');
    await user.type(screen.getByLabelText('그룹명'), '합성 코드그룹 I');
    await user.click(within(codeGroupCreateDialog()).getByRole('button', { name: '그룹 추가' }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
    });

    await selectSecondGroup(user);

    await act(async () => {
      deferred.release({
        codeGroupId: 1009,
        groupCode: 'SYN-GRP-09',
        groupName: '합성 코드그룹 I',
        description: null,
        isActive: true,
      });
    });

    expect(await screen.findByText('등록했습니다')).toBeInTheDocument();
    expect(history.search()).toContain('grp=1002');
    expect(requestsTo(requests, `${CODE_GROUPS_PATH}/1009`)).toHaveLength(0);
    expect(screen.getByLabelText('그룹명')).toHaveValue('합성 코드그룹 B');
  });

  it('남의 저장이 나가는 중에는 옮겨 간 코드그룹의 저장이 시작되지 않는다', async () => {
    const { requests, user } = renderScreen(
      [
        ...twoGroupRoutes(),
        codeGroupUpdateRoute(1001, neverFinishingResponse),
        codeGroupUpdateRoute(1002, neverFinishingResponse),
      ],
      '?grp=1001',
    );

    await startSaveOnFirstGroup(user);
    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });

    await selectSecondGroup(user);
    await user.type(screen.getByLabelText('그룹명'), 'Y');
    await user.click(codeGroupSaveButton());

    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    expect(within(codeGroupFormPane()).getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('내 저장이 성공하면 그 폼이 서버 응답으로 다시 서고 저장이 다시 잠긴다', async () => {
    const deferred = deferredJsonResponse(200);
    let detailCalls = 0;

    const { user } = renderScreen(
      [
        codeGroupListRoute(),
        {
          match: (request) => isGet(request, `${CODE_GROUPS_PATH}/1001`),
          respond: () => {
            detailCalls += 1;

            return detailCalls === 1
              ? jsonResponse(
                  {
                    codeGroup: codeGroupFixtures[0],
                    editability: { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 },
                  },
                  { headers: { ETag: 'W/"7"' } },
                )
              : neverFinishingResponse();
          },
        },
        codeGroupUpdateRoute(1001, () => deferred.response),
      ],
      '?grp=1001',
    );

    await startSaveOnFirstGroup(user);

    await act(async () => {
      deferred.release({ ...codeGroupFixtures[0], groupName: '서버가 다듬은 이름' });
    });

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    expect(screen.getByLabelText('그룹명')).toHaveValue('서버가 다듬은 이름');
    expect(codeGroupSaveButton()).toBeDisabled();
  });

  it('버린 등록의 뒤늦은 실패가 다시 연 초안에 서지 않는다', async () => {
    const deferred = deferredJsonResponse(400);

    const { user } = renderScreen([
      codeGroupListRoute(),
      codeGroupCreateRoute(() => deferred.response),
    ]);

    await startCreate(user, '버린 초안');

    await waitFor(() => {
      expect(addCodeGroupButton()).toHaveAttribute('aria-busy', 'true');
    });

    await reopenCreateFormWith(user, '새 초안');

    expect(addCodeGroupButton()).not.toHaveAttribute('aria-busy', 'true');
    expect(
      within(codeGroupCreateDialog()).getByRole('button', { name: '그룹 추가' }),
    ).toBeDisabled();

    await act(async () => {
      deferred.release(createFailure);
    });

    await waitFor(() => {
      expect(addCodeGroupButton()).toBeEnabled();
    });
    expect(
      within(codeGroupCreateDialog()).queryByText('저장할 수 없습니다.'),
    ).not.toBeInTheDocument();
    expect(
      within(codeGroupCreateDialog()).queryByText('이미 있는 그룹명입니다.'),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('그룹명')).toHaveValue('새 초안');
  });

  it('목록을 거쳐 뒤로가기로 다시 연 초안에도 버린 등록의 실패가 서지 않는다', async () => {
    const deferred = deferredJsonResponse(400);

    const { history, user } = renderScreen([
      codeGroupListRoute(),
      codeGroupDetailRoute(1002),
      codeGroupCreateRoute(() => deferred.response),
    ]);

    await startCreate(user, '버린 초안');
    await selectSecondGroup(user);
    history.back();

    await screen.findByRole('region', { name: '코드그룹 상세 정보' });
    await user.type(screen.getByLabelText('그룹명'), '되돌아온 초안');

    await act(async () => {
      deferred.release(createFailure);
    });

    await waitFor(() => {
      expect(addCodeGroupButton()).toBeEnabled();
    });
    expect(
      within(codeGroupCreateDialog()).queryByText('저장할 수 없습니다.'),
    ).not.toBeInTheDocument();
    expect(
      within(codeGroupCreateDialog()).queryByText('이미 있는 그룹명입니다.'),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('그룹명')).toHaveValue('되돌아온 초안');
  });

  it('등록이 실패하면 그 초안에 배너와 입력칸 사유가 함께 선다', async () => {
    const { user } = renderScreen([
      codeGroupListRoute(),
      codeGroupCreateRoute(() => jsonResponse(createFailure, { status: 400 })),
    ]);

    await startCreate(user, '합성 코드그룹 I');

    expect(
      await within(codeGroupCreateDialog()).findByText('저장할 수 없습니다.'),
    ).toBeInTheDocument();
    expect(
      within(codeGroupCreateDialog()).getByText('이미 있는 그룹명입니다.'),
    ).toBeInTheDocument();
  });

  it('버린 등록이 뒤늦게 성공해도 다시 연 초안을 두고 주소가 옮겨 가지 않는다', async () => {
    const deferred = deferredJsonResponse(201);

    const { requests, history, user } = renderScreen([
      codeGroupListRoute(),
      codeGroupCreateRoute(() => deferred.response),
    ]);

    await startCreate(user, '버린 초안');
    await reopenCreateFormWith(user, '새 초안');

    await act(async () => {
      deferred.release({
        codeGroupId: 1009,
        groupCode: 'SYN-GRP-09',
        groupName: '버린 초안',
        description: null,
        isActive: true,
      });
    });

    expect(await screen.findByText('등록했습니다')).toBeInTheDocument();
    expect(history.search()).toContain('new=group');
    expect(history.search()).not.toContain('grp=1009');
    expect(requestsTo(requests, `${CODE_GROUPS_PATH}/1009`)).toHaveLength(0);
    expect(screen.getByLabelText('그룹명')).toHaveValue('새 초안');
  });
});

describe('CommonCodeScreen — 코드값 목록 (C23·C24·C25·C29)', () => {
  it('그룹을 고르기 전에는 코드값 목록을 조회하지 않는다', async () => {
    const { requests } = renderScreen([codeGroupListRoute(), codeValueListRoute()]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    expect(codeValueRequests(requests)).toHaveLength(0);
    expect(screen.queryByRole('region', { name: '코드값' })).not.toBeInTheDocument();
    expect(screen.getByText('코드그룹을 선택하세요.')).toBeInTheDocument();
  });

  it('그룹을 고르면 codeGroupId를 실어 한 번 조회한다', async () => {
    const { requests, user } = renderScreen([
      codeGroupListRoute(),
      codeGroupDetailRoute(),
      codeValueListRoute(),
    ]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    await user.click(screen.getByRole('button', { name: 'SYN-GRP-01' }));
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    const list = codeValueRequests(requests);
    expect(list).toHaveLength(1);
    expect(list[0]?.url.searchParams.get('codeGroupId')).toBe('1001');
  });

  it('코드값 미사용 포함이 꺼져 있으면 includeInactive를 싣지 않는다', async () => {
    const { requests } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute()],
      '?grp=1001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    expect(codeValueRequests(requests)[0]?.url.searchParams.has('includeInactive')).toBe(false);
  });

  it('코드값 미사용 포함을 켜면 includeInactive=true가 실린다', async () => {
    const { requests, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute()],
      '?grp=1001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    await user.click(within(codeValuePane()).getByRole('checkbox', { name: '미사용 포함' }));

    await waitFor(() => {
      expect(codeValueRequests(requests).at(-1)?.url.searchParams.get('includeInactive')).toBe(
        'true',
      );
    });
  });

  it('코드값 쪽 이동은 vpage를 쓰고 좌 목록의 page와 섞이지 않는다', async () => {
    const { requests, user } = renderScreen(
      [
        codeGroupListRoute(codeGroupFixtures, { page: 1, size: 50, total: 3 }),
        codeGroupDetailRoute(),
        codeValueListRoute(codeValueFixtures, { page: 1, size: 2, total: 10 }),
      ],
      '?grp=1001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    const groupRequestsBefore = codeGroupRequests(requests).filter(
      (request) => request.method === 'GET',
    ).length;

    await user.click(within(codeValuePane()).getByRole('button', { name: '다음' }));

    await waitFor(() => {
      expect(codeValueRequests(requests).at(-1)?.url.searchParams.get('page')).toBe('2');
    });

    expect(codeGroupRequests(requests).filter((request) => request.method === 'GET').length).toBe(
      groupRequestsBefore,
    );
    expect(codeGroupRequests(requests).at(-1)?.url.searchParams.has('page')).toBe(false);
  });

  it('주소의 vpage로 들어오면 그 쪽을 조회한다', async () => {
    const { requests } = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        codeValueListRoute(codeValueFixtures, { page: 3, size: 2, total: 10 }),
      ],
      '?grp=1001&vpage=3',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    expect(codeValueRequests(requests)[0]?.url.searchParams.get('page')).toBe('3');
  });

  it('코드값이 정렬 순서 오름차순으로 그려진다', async () => {
    renderScreen([codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute()], '?grp=1001');
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    const codes = within(codeValuePane())
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[0]?.textContent ?? '');

    expect(codes).toEqual(['SYN-CV-02', 'SYN-CV-03', 'SYN-CV-01']);
  });

  it('코드를 누르면 그 행에 선택 표식이 선다', async () => {
    const { user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute()],
      '?grp=1001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    await user.click(screen.getByRole('button', { name: 'SYN-CV-02' }));

    expect(screen.getByRole('button', { name: 'SYN-CV-02' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('그룹을 바꾸면 val·vpage가 주소에서 사라진다', async () => {
    const { requests, user } = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(1001),
        codeGroupDetailRoute(1002),
        codeValueListRoute(),
      ],
      '?grp=1001&val=2001&vpage=2',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    await user.click(screen.getByRole('button', { name: 'SYN-GRP-02' }));

    await waitFor(() => {
      expect(codeValueRequests(requests).at(-1)?.url.searchParams.get('codeGroupId')).toBe('1002');
    });
    expect(codeValueRequests(requests).at(-1)?.url.searchParams.has('page')).toBe(false);
    expect(screen.getByRole('button', { name: 'SYN-CV-01' })).not.toHaveAttribute('aria-current');
  });

  it('코드값 조건을 바꾸면 val이 주소에서 사라진다', async () => {
    const { user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute()],
      '?grp=1001&val=2001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });
    expect(screen.getByRole('button', { name: 'SYN-CV-01' })).toHaveAttribute('aria-current');

    await user.click(within(codeValuePane()).getByRole('checkbox', { name: '미사용 포함' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'SYN-CV-01' })).not.toHaveAttribute('aria-current');
    });
  });

  it('코드값 조회에 실패하면 표 대신 배너를 낸다', async () => {
    renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        {
          match: (request) => isGet(request, CODE_VALUES_PATH),
          respond: () => jsonResponse({ message: '' }, { status: 500 }),
        },
      ],
      '?grp=1001',
    );

    expect(
      await within(codeValuePane()).findByText('목록을 불러오지 못했습니다'),
    ).toBeInTheDocument();
    expect(within(codeValuePane()).queryByRole('table')).not.toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 코드값 상세와 수정 (C30·C31·C32·C33·C36·C40)', () => {
  const updateRoute: StubRoute = {
    match: (request) =>
      request.method === 'PUT' && new URL(request.url).pathname.startsWith(`${CODE_VALUES_PATH}/`),
    respond: (request) =>
      jsonResponse(
        {
          ...codeValueFixtures[0],
          codeValueId: Number(new URL(request.url).pathname.split('/').pop()),
          displayOrder: 5,
        },
        { headers: { ETag: 'W/"4"' } },
      ),
  };

  const openCodeValueForm = async (routes: StubRoute[] = [], codeValueId = 2001) => {
    const rendered = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        codeValueListRoute(),
        codeValueDetailRoute(codeValueId),
        ...routes,
      ],
      `?grp=1001&val=${String(codeValueId)}`,
    );
    await openCodeValueEdit(
      rendered.user,
      codeValueFixtures.find((row) => row.codeValueId === codeValueId)?.code,
    );

    return rendered;
  };

  const codeValueFormPane = codeValueEditDialog;

  it('코드값을 고르면 상세 요청이 한 번 나간다', async () => {
    const { requests, user } = renderScreen([
      codeGroupListRoute(),
      codeGroupDetailRoute(),
      codeValueListRoute(),
      codeValueDetailRoute(2002),
    ]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    await user.click(screen.getByRole('button', { name: 'SYN-GRP-01' }));
    await screen.findByRole('button', { name: 'SYN-CV-02' });

    expect(requestsTo(requests, `${CODE_VALUES_PATH}/2002`)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'SYN-CV-02' }));

    await waitFor(() => expect(requestsTo(requests, `${CODE_VALUES_PATH}/2002`)).toHaveLength(1));
  });

  it('고른 코드값은 표 아래에 상세가 없고 줄의 [수정]으로 팝업이 열리며 [취소]로 닫힌다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute(), codeValueDetailRoute()],
      '?grp=1001&val=2001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    expect(screen.queryByRole('region', { name: '코드값 정보' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: '코드명' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'SYN-CV-01 사용 중지' })).toBeEnabled();

    await openCodeValueEdit(user);
    expect(within(codeValueFormPane()).getByRole('textbox', { name: '코드명' })).toHaveValue(
      '합성 코드값 A',
    );
    expect(within(codeValueFormPane()).queryByRole('button', { name: '사용 중지' })).toBeNull();
    await user.type(within(codeValueFormPane()).getByRole('textbox', { name: '코드명' }), 'X');

    await user.click(within(codeValueFormPane()).getByRole('button', { name: '취소' }));
    expect(screen.queryByRole('dialog', { name: '코드값 수정' })).toBeNull();
    expect(history.search()).toBe('?grp=1001&val=2001');

    await openCodeValueEdit(user);
    expect(within(codeValueFormPane()).getByRole('textbox', { name: '코드명' })).toHaveValue(
      '합성 코드값 A',
    );
  });

  it('고르지 않은 줄의 [수정]은 그 줄을 고르고 그 코드값의 수정 팝업을 연다', async () => {
    const { history, requests, user } = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        codeValueListRoute(),
        codeValueDetailRoute(2002),
      ],
      '?grp=1001',
    );

    await openCodeValueEdit(user, 'SYN-CV-02');

    expect(history.search()).toContain('val=2002');
    expect(requestsTo(requests, `${CODE_VALUES_PATH}/2002`)).toHaveLength(1);
    expect(within(codeValueFormPane()).getByLabelText('코드')).toHaveValue('SYN-CV-02');
  });

  it('코드값 줄의 다른 칸을 눌러도 그 코드값을 연다', async () => {
    const { history, user } = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        codeValueListRoute(),
        codeValueDetailRoute(2002),
      ],
      '?grp=1001',
    );
    const row = (await screen.findByRole('button', { name: 'SYN-CV-02' })).closest('tr');
    const cells = within(row as HTMLElement).getAllByRole('cell');

    await user.click(cells[cells.length - 1] as HTMLElement);

    await waitFor(() => expect(history.search()).toContain('val=2002'));
  });

  it('폼이 상세 값으로 채워진다', async () => {
    await openCodeValueForm();

    expect(screen.getByLabelText('코드')).toHaveValue('SYN-CV-01');
    expect(screen.getByLabelText('정렬 순서')).toHaveValue(30);
    expect(screen.getByLabelText('유효 시작')).toHaveTextContent('2026-07-01');
  });

  it('수정 폼의 코드 칸이 잠기고 셀 수 없다는 문구가 붙는다', async () => {
    await openCodeValueForm();

    expect(screen.getByLabelText('코드')).toBeDisabled();
    expect(
      screen.getByText(
        '이 코드를 참조하는 자료의 수를 확인할 수 없어 코드를 잠급니다. 변경이 필요하면 담당자에게 문의하세요.',
      ),
    ).toBeInTheDocument();
  });

  it('저장이 PUT으로 나가고 UUID 멱등 키와 If-Match가 둘 다 실린다', async () => {
    const { requests, user } = await openCodeValueForm([updateRoute]);

    await user.type(screen.getByLabelText('코드명'), 'X');
    await user.click(within(codeValueFormPane()).getByRole('button', { name: '저장' }));

    const put = await waitFor(() => {
      const found = requests.find((request) => request.method === 'PUT');
      expect(found).toBeDefined();
      return found as RecordedRequest;
    });

    expect(put.url.pathname).toBe(`${CODE_VALUES_PATH}/2001`);
    expect(put.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(put.headers.get('If-Match')).toBe('W/"3"');
  });

  it('저장 본문에 codeGroupId·isActive·codeValueId가 없다', async () => {
    const { requests, user } = await openCodeValueForm([updateRoute]);

    await user.type(screen.getByLabelText('코드명'), 'X');
    await user.click(within(codeValueFormPane()).getByRole('button', { name: '저장' }));

    const put = await waitFor(() => {
      const found = requests.find((request) => request.method === 'PUT');
      expect(found).toBeDefined();
      return found as RecordedRequest;
    });

    const body = JSON.parse(put.body) as Record<string, unknown>;
    expect('codeGroupId' in body).toBe(false);
    expect('isActive' in body).toBe(false);
    expect('codeValueId' in body).toBe(false);
  });

  it('정렬 순서를 고쳐 저장하면 PUT 요청이 정확히 한 번 나간다', async () => {
    const { requests, user } = await openCodeValueForm([updateRoute]);

    await user.clear(screen.getByLabelText('정렬 순서'));
    await user.type(screen.getByLabelText('정렬 순서'), '5');
    await user.click(within(codeValueFormPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });

    const puts = requests.filter((request) => request.method === 'PUT');
    expect(puts[0]?.url.pathname).toBe(`${CODE_VALUES_PATH}/2001`);
    expect(requestsTo(requests, `${CODE_VALUES_PATH}/2002`)).toHaveLength(0);
    expect(requestsTo(requests, `${CODE_VALUES_PATH}/2003`)).toHaveLength(0);
    expect(JSON.parse(puts[0]?.body ?? '{}')).toMatchObject({ displayOrder: 5 });
  });

  it('정렬 순서가 정수가 아니면 요청이 나가지 않고 인라인 오류가 뜬다', async () => {
    const { requests, user } = await openCodeValueForm([updateRoute]);

    await user.clear(screen.getByLabelText('정렬 순서'));
    await user.type(screen.getByLabelText('정렬 순서'), '1.5');
    await user.click(within(codeValueFormPane()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('정렬 순서는 정수로 입력해 주세요.')).toBeInTheDocument();
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  it('정렬 순서를 비우면 요청이 나가지 않는다', async () => {
    const { requests, user } = await openCodeValueForm([updateRoute]);

    await user.clear(screen.getByLabelText('정렬 순서'));
    await user.click(within(codeValueFormPane()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('필수 입력 항목입니다.')).toBeInTheDocument();
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  it('음수 정렬 순서는 막지 않고 그대로 보낸다', async () => {
    const { requests, user } = await openCodeValueForm([updateRoute]);

    await user.clear(screen.getByLabelText('정렬 순서'));
    await user.type(screen.getByLabelText('정렬 순서'), '-5');
    await user.click(within(codeValueFormPane()).getByRole('button', { name: '저장' }));

    const put = await waitFor(() => {
      const found = requests.find((request) => request.method === 'PUT');
      expect(found).toBeDefined();
      return found as RecordedRequest;
    });

    expect(JSON.parse(put.body)).toMatchObject({ displayOrder: -5 });
  });

  it('유효 종료가 유효 시작보다 앞이면 두 칸 모두에 오류가 뜨고 요청이 나가지 않는다', async () => {
    const { requests, user } = await openCodeValueForm([updateRoute]);

    await pickDate(user, screen.getByLabelText('유효 종료'), '2026-01-01');
    await user.click(within(codeValueFormPane()).getByRole('button', { name: '저장' }));

    expect(
      await screen.findAllByText('유효 종료는 유효 시작과 같거나 그 뒤여야 합니다.'),
    ).toHaveLength(2);
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  it('유효기간이 한쪽만 있으면 막지 않는다', async () => {
    const { requests, user } = await openCodeValueForm([updateRoute], 2003);

    await user.type(screen.getByLabelText('코드명'), 'X');
    await user.click(within(codeValueFormPane()).getByRole('button', { name: '저장' }));

    const put = await waitFor(() => {
      const found = requests.find((request) => request.method === 'PUT');
      expect(found).toBeDefined();
      return found as RecordedRequest;
    });

    expect(JSON.parse(put.body)).toMatchObject({ effectiveTo: null });
  });

  it('저장에 성공하면 목록과 상세가 다시 조회된다', async () => {
    const { requests, user } = await openCodeValueForm([updateRoute]);
    const beforeList = codeValueRequests(requests).length;
    const beforeDetail = requestsTo(requests, `${CODE_VALUES_PATH}/2001`).length;

    await user.type(screen.getByLabelText('코드명'), 'X');
    await user.click(within(codeValueFormPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(codeValueRequests(requests).length).toBeGreaterThan(beforeList);
      expect(requestsTo(requests, `${CODE_VALUES_PATH}/2001`).length).toBeGreaterThan(beforeDetail);
    });
  });

  it('저장에 성공하면 다른 화면의 코드값 조회도 무효화한다(#388)', async () => {
    const { queryClient, user } = await openCodeValueForm([updateRoute]);
    const lookupKeys = [
      ['oa-access', 'plants-and-codes'],
      ['iqc-inbound-lot', 'reinspection-reasons'],
      ['stock-status', 'code-names', 'STOCK_STATUS'],
      ['trace-tree', 'codes', 'LOT_STATUS'],
    ];
    for (const key of lookupKeys) queryClient.setQueryData(key, []);

    await user.type(screen.getByLabelText('코드명'), 'X');
    await user.click(within(codeValueFormPane()).getByRole('button', { name: '저장' }));
    await screen.findByText('저장했습니다');

    for (const key of lookupKeys) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
  });

  it('409면 원인별 문구와 최신 불러오기가 나온다', async () => {
    const { user } = await openCodeValueForm([
      {
        match: (request) =>
          request.method === 'PUT' && new URL(request.url).pathname === `${CODE_VALUES_PATH}/2001`,
        respond: () => jsonResponse({ conflictCause: 'workerLease', message: '' }, { status: 409 }),
      },
    ]);

    await user.type(screen.getByLabelText('코드명'), 'X');
    await user.click(within(codeValueFormPane()).getByRole('button', { name: '저장' }));

    expect(
      await screen.findByText(
        '다른 작업에서 이 항목을 처리하는 중입니다. 잠시 뒤 최신 내용을 불러와 다시 저장하세요.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '최신 불러오기' })).toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 저장하지 않은 편집을 두고 다른 화면으로 (#358)', () => {
  const leave = messages.common.unsavedLeave;

  const expectLeaveFlow = async ({
    goTo,
    pathname,
    user,
  }: Pick<ReturnType<typeof renderScreen>, 'goTo' | 'pathname' | 'user'>) => {
    goTo('/system/users-roles');
    const dialog = within(await screen.findByRole('dialog', { name: leave.title }));
    expect(dialog.getByText(leave.body)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: leave.keep }));
    expect(pathname()).toBe(ROUTE);

    goTo('/system/users-roles');
    await user.click(
      within(await screen.findByRole('dialog', { name: leave.title })).getByRole('button', {
        name: leave.confirm,
      }),
    );
    await waitFor(() => expect(pathname()).toBe('/system/users-roles'));
  };

  it('코드그룹 정보를 고친 채 다른 화면으로 가면 묻고, 계속 편집은 남고 나가기는 옮긴다', async () => {
    const rendered = renderScreen([codeGroupListRoute(), codeGroupDetailRoute()], '?grp=1001');
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });
    await rendered.user.type(screen.getByLabelText('그룹명'), '-편집중');

    await expectLeaveFlow(rendered);
  });

  it('코드값 정보를 고친 채 다른 화면으로 가도 묻는다', async () => {
    const rendered = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        codeValueListRoute(),
        codeValueDetailRoute(2001),
      ],
      '?grp=1001&val=2001',
    );
    await openCodeValueEdit(rendered.user);
    await rendered.user.type(screen.getByLabelText('코드명'), 'X');

    await expectLeaveFlow(rendered);
  });

  it('코드그룹 정보를 고친 채 다른 줄을 누르면 묻고, 계속 편집은 고친 값과 선택을 남기고 나가기는 옮긴다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeGroupDetailRoute(1002)],
      '?grp=1001',
    );
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });
    await user.type(screen.getByLabelText('그룹명'), '-편집중');
    const edited = (screen.getByLabelText('그룹명') as HTMLInputElement).value;

    await user.click(screen.getByRole('button', { name: 'SYN-GRP-02' }));
    const dialog = within(await screen.findByRole('dialog', { name: leave.title }));
    expect(dialog.getByText(leave.body)).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: /닫기/ })).toBeNull();
    await user.click(dialog.getByRole('button', { name: leave.keep }));
    expect(screen.queryByRole('dialog', { name: leave.title })).toBeNull();
    expect(history.search()).toBe('?grp=1001');
    expect(screen.getByLabelText('그룹명')).toHaveValue(edited);

    await user.click(screen.getByRole('button', { name: 'SYN-GRP-02' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: leave.title })).getByRole('button', {
        name: leave.confirm,
      }),
    );
    await waitFor(() => expect(history.search()).toBe('?grp=1002'));
    await waitFor(() =>
      expect(screen.getByLabelText('그룹명')).toHaveValue(codeGroupFixtures[1]?.groupName),
    );
  });

  it('코드값 정보를 고친 채 다른 코드값을 누르면 묻고, 계속 편집은 남고 나가기는 옮긴다', async () => {
    const { history, user } = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        codeValueListRoute(),
        codeValueDetailRoute(2001),
        codeValueDetailRoute(2002),
      ],
      '?grp=1001&val=2001',
    );
    await openCodeValueEdit(user);
    await user.type(screen.getByLabelText('코드명'), 'X');

    await user.click(screen.getByRole('button', { name: 'SYN-CV-02' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: leave.title })).getByRole('button', {
        name: leave.keep,
      }),
    );
    expect(history.search()).toBe('?grp=1001&val=2001');
    expect(screen.getByLabelText('코드명')).toHaveValue('합성 코드값 AX');

    await user.click(screen.getByRole('button', { name: 'SYN-CV-02' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: leave.title })).getByRole('button', {
        name: leave.confirm,
      }),
    );
    await waitFor(() => expect(history.search()).toBe('?grp=1001&val=2002'));
  });

  it('고친 채 탭을 바꾸려 하면 묻고, 계속 편집은 탭을 그대로 두고 나가기는 바꾼다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), ...orgRoutes()],
      '?grp=1001',
    );
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });
    await user.type(screen.getByLabelText('그룹명'), '-편집중');

    await user.click(screen.getByRole('tab', { name: '조직(부서)' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: leave.title })).getByRole('button', {
        name: leave.keep,
      }),
    );
    expect(history.search()).toBe('?grp=1001');
    expect(screen.getByRole('tab', { name: '공통코드' })).toHaveAttribute('aria-selected', 'true');
    expect((screen.getByLabelText('그룹명') as HTMLInputElement).value).toMatch(/-편집중$/);

    await user.click(screen.getByRole('tab', { name: '조직(부서)' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: leave.title })).getByRole('button', {
        name: leave.confirm,
      }),
    );
    await waitFor(() => expect(history.search()).toBe('?tab=org'));
    expect(await screen.findByRole('button', { name: 'SYN-DEPT-01' })).toBeInTheDocument();
  });

  const keepEditing = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
    const dialog = within(await screen.findByRole('dialog', { name: leave.title }));
    expect(dialog.getByText(leave.body)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: leave.keep }));
    expect(screen.queryByRole('dialog', { name: leave.title })).toBeNull();
  };

  const renderEditedGroup = async (routes: StubRoute[] = [codeGroupListRoute()]) => {
    const rendered = renderScreen([...routes, codeGroupDetailRoute()], '?grp=1001');
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });
    await rendered.user.type(screen.getByLabelText('그룹명'), '-편집중');
    return rendered;
  };

  it('코드그룹 정보를 고친 채 「그룹 추가」를 누르면 묻고, 계속 편집은 남고 나가기는 등록 창을 연다', async () => {
    const { history, user } = await renderEditedGroup();

    await user.click(screen.getByRole('button', { name: '코드그룹' }));
    await keepEditing(user);
    expect(history.search()).toBe('?grp=1001');
    expect(screen.queryByRole('dialog', { name: '그룹 추가' })).toBeNull();
    expect(screen.getByLabelText('그룹명')).toHaveValue('합성 코드그룹 A-편집중');

    await user.click(screen.getByRole('button', { name: '코드그룹' }));
    await confirmDiscardSwitch(user);
    expect(await screen.findByRole('dialog', { name: '그룹 추가' })).toBeInTheDocument();
    expect(history.search()).toBe('?grp=1001&new=group');
  });

  it('코드그룹 정보를 고친 채 「미사용 포함」을 바꾸면 묻고, 계속 편집은 조건을 그대로 둔다', async () => {
    const { history, user } = await renderEditedGroup();

    await user.click(within(filterPane()).getByRole('checkbox', { name: '미사용 포함' }));
    await keepEditing(user);
    expect(history.search()).toBe('?grp=1001');
    expect(within(filterPane()).getByRole('checkbox', { name: '미사용 포함' })).not.toBeChecked();
    expect(screen.getByLabelText('그룹명')).toHaveValue('합성 코드그룹 A-편집중');

    await user.click(within(filterPane()).getByRole('checkbox', { name: '미사용 포함' }));
    await confirmDiscardSwitch(user);
    await waitFor(() => expect(history.search()).toBe('?tab=code&inactive=1'));
  });

  it('코드그룹 정보를 고친 채 조회를 누르면 묻는다', async () => {
    const { history, user } = await renderEditedGroup();

    await user.click(within(filterPane()).getByRole('button', { name: '조회' }));
    await keepEditing(user);
    expect(history.search()).toBe('?grp=1001');

    await user.click(within(filterPane()).getByRole('button', { name: '조회' }));
    await confirmDiscardSwitch(user);
    await waitFor(() => expect(history.search()).not.toContain('grp='));
  });

  it('코드그룹 정보를 고친 채 쪽을 옮기면 묻는다', async () => {
    const { history, user } = await renderEditedGroup([
      codeGroupListRoute(codeGroupFixtures, { page: 1, size: 2, total: 10 }),
    ]);

    await user.click(within(codeGroupPane()).getByRole('button', { name: '다음' }));
    await keepEditing(user);
    expect(history.search()).toBe('?grp=1001');

    await user.click(within(codeGroupPane()).getByRole('button', { name: '다음' }));
    await confirmDiscardSwitch(user);
    await waitFor(() => expect(history.search()).toBe('?tab=code&page=2'));
  });

  it('코드값 정보를 고친 채 「코드값 추가」 · 「미사용 포함」을 누르면 묻는다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute(), codeValueDetailRoute()],
      '?grp=1001&val=2001',
    );
    await openCodeValueEdit(user);
    await user.type(screen.getByLabelText('코드명'), 'X');

    await user.click(within(codeValuePane()).getByRole('button', { name: '코드값 추가' }));
    await keepEditing(user);
    expect(history.search()).toBe('?grp=1001&val=2001');
    expect(screen.getByLabelText('코드명')).toHaveValue('합성 코드값 AX');

    await user.click(within(codeValuePane()).getByRole('checkbox', { name: '미사용 포함' }));
    await keepEditing(user);
    expect(history.search()).toBe('?grp=1001&val=2001');

    await user.click(within(codeValuePane()).getByRole('button', { name: '코드값 추가' }));
    await confirmDiscardSwitch(user);
    expect(await screen.findByRole('dialog', { name: '코드값 추가' })).toBeInTheDocument();
  });

  it('부서 정보를 고친 채 「부서 추가」를 누르면 묻고, 나가기는 등록 창을 연다', async () => {
    const { history, user } = renderScreen(orgDetailRoutes(), '?tab=org&dep=3001');
    await screen.findByDisplayValue('합성 부서 A');
    await user.type(screen.getByLabelText('부서명'), '-편집중');

    await user.click(screen.getByRole('button', { name: '부서' }));
    await keepEditing(user);
    expect(history.search()).toBe('?tab=org&dep=3001');
    expect(screen.getByLabelText('부서명')).toHaveValue('합성 부서 A-편집중');

    await user.click(screen.getByRole('button', { name: '부서' }));
    await confirmDiscardSwitch(user);
    expect(await screen.findByRole('dialog', { name: '부서 추가' })).toBeInTheDocument();
  });

  it('고친 것이 없으면 다른 줄을 눌러도 묻지 않는다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeGroupDetailRoute(1002)],
      '?grp=1001',
    );
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });

    await user.click(screen.getByRole('button', { name: 'SYN-GRP-02' }));
    await waitFor(() => expect(history.search()).toBe('?grp=1002'));
    expect(screen.queryByRole('dialog', { name: leave.title })).toBeNull();
  });

  it('고친 것이 없으면 묻지 않고 옮긴다', async () => {
    const { goTo, pathname } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute()],
      '?grp=1001',
    );
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });

    goTo('/system/users-roles');
    await waitFor(() => expect(pathname()).toBe('/system/users-roles'));
    expect(screen.queryByRole('dialog', { name: leave.title })).toBeNull();
  });
});

describe('CommonCodeScreen — 코드값 등록 (C37·C38)', () => {
  const createdCodeValue = {
    codeValueId: 2009,
    codeGroupId: 1001,
    code: 'SYN-CV-09',
    codeName: '합성 코드값 I',
    displayOrder: 40,
    effectiveFrom: null,
    effectiveTo: null,
    isActive: true,
  };

  const createRoute: StubRoute = {
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === CODE_VALUES_PATH,
    respond: () => jsonResponse(createdCodeValue, { status: 201 }),
  };

  const createdDetailRoute: StubRoute = {
    match: (request) => isGet(request, `${CODE_VALUES_PATH}/2009`),
    respond: () =>
      jsonResponse(
        {
          codeValue: createdCodeValue,
          editability: { codeEditable: false, reason: 'NOT_COUNTABLE', referenceCount: null },
        },
        { headers: { ETag: 'W/"1"' } },
      ),
  };

  it('그룹을 고르지 않았으면 코드값 추가가 보이지 않는다', async () => {
    renderScreen([codeGroupListRoute()]);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    expect(screen.queryByRole('button', { name: '코드값 추가' })).not.toBeInTheDocument();
  });

  it('등록 저장이 POST로 나가고 본문에 고른 그룹 번호가 실리며 If-Match가 없다', async () => {
    const { requests, user } = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        codeValueListRoute(),
        createRoute,
        createdDetailRoute,
      ],
      '?grp=1001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    await user.click(within(codeValuePane()).getByRole('button', { name: '코드값 추가' }));

    await user.type(await screen.findByLabelText('코드'), 'SYN-CV-09');
    await user.type(screen.getByLabelText('코드명'), '합성 코드값 I');
    await user.click(within(codeValueCreateDialog()).getByRole('button', { name: '코드값 추가' }));

    const post = await waitFor(() => {
      const found = requests.find((request) => request.method === 'POST');
      expect(found).toBeDefined();
      return found as RecordedRequest;
    });

    expect(post.url.pathname).toBe(CODE_VALUES_PATH);
    expect(post.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(post.headers.has('If-Match')).toBe(false);
    expect(JSON.parse(post.body)).toMatchObject({ codeGroupId: 1001 });
  });

  it('등록에 성공하면 새 코드값으로 옮겨 가고 목록이 다시 조회된다', async () => {
    const { requests, user } = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        codeValueListRoute(),
        createRoute,
        createdDetailRoute,
      ],
      '?grp=1001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });
    const beforeList = codeValueRequests(requests).length;

    await user.click(within(codeValuePane()).getByRole('button', { name: '코드값 추가' }));

    await user.type(await screen.findByLabelText('코드'), 'SYN-CV-09');
    await user.type(screen.getByLabelText('코드명'), '합성 코드값 I');
    await user.click(within(codeValueCreateDialog()).getByRole('button', { name: '코드값 추가' }));

    await waitFor(() => {
      expect(requestsTo(requests, `${CODE_VALUES_PATH}/2009`)).toHaveLength(1);
    });
    expect(codeValueRequests(requests).length).toBeGreaterThan(beforeList);
  });

  it('등록 폼을 열면 고른 코드값의 상세를 조회하지 않는다', async () => {
    const { requests, user } = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        codeValueListRoute(),
        {
          match: (request) => isGet(request, `${CODE_VALUES_PATH}/2001`),
          respond: () =>
            jsonResponse(
              {
                codeValue: codeValueFixtures[0],
                editability: { codeEditable: false, reason: 'NOT_COUNTABLE', referenceCount: null },
              },
              { headers: { ETag: 'W/"3"' } },
            ),
        },
      ],
      '?grp=1001&val=2001',
    );
    await waitFor(() => expect(requestsTo(requests, `${CODE_VALUES_PATH}/2001`)).toHaveLength(1));
    const before = requestsTo(requests, `${CODE_VALUES_PATH}/2001`).length;

    await user.click(within(codeValuePane()).getByRole('button', { name: '코드값 추가' }));

    expect(within(codeValueCreateDialog()).getByLabelText('코드')).toHaveValue('');
    expect(requestsTo(requests, `${CODE_VALUES_PATH}/2001`)).toHaveLength(before);
  });
});

describe('CommonCodeScreen — 코드값 사용 중지 (C39)', () => {
  const detailRoute: StubRoute = {
    match: (request) => isGet(request, `${CODE_VALUES_PATH}/2001`),
    respond: () =>
      jsonResponse(
        {
          codeValue: codeValueFixtures[0],
          editability: { codeEditable: false, reason: 'NOT_COUNTABLE', referenceCount: null },
        },
        { headers: { ETag: 'W/"3"' } },
      ),
  };

  const deactivateRoute: StubRoute = {
    match: (request) =>
      request.method === 'POST' &&
      new URL(request.url).pathname === `${CODE_VALUES_PATH}/2001:deactivate`,
    respond: () => jsonResponse({ ...codeValueFixtures[0], isActive: false }),
  };

  const openForm = async (routes: StubRoute[] = [deactivateRoute]) => {
    const rendered = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute(), detailRoute, ...routes],
      '?grp=1001&val=2001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    return rendered;
  };

  const rowDeactivate = (): HTMLElement =>
    screen.getByRole('button', { name: 'SYN-CV-01 사용 중지' });

  const confirmDeactivate = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
    const confirm = within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);
  };

  it('사용 중지를 누르면 확인 창이 열리고 확인 전에는 요청이 나가지 않는다', async () => {
    const { requests, user } = await openForm();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(rowDeactivate());

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(requests.some((request) => request.method === 'POST')).toBe(false);
  });

  it('확인하면 :deactivate로 나가고 멱등 키와 If-Match가 둘 다 실린다', async () => {
    const { requests, user } = await openForm();

    await user.click(rowDeactivate());
    await confirmDeactivate(user);

    const post = await waitFor(() => {
      const found = requests.find((request) => request.method === 'POST');
      expect(found).toBeDefined();
      return found as RecordedRequest;
    });

    expect(post.url.pathname).toBe(`${CODE_VALUES_PATH}/2001:deactivate`);
    expect(post.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(post.headers.get('If-Match')).toBe('W/"3"');
  });

  it('이미 미사용인 줄은 [사용 중지]가 잠긴다', async () => {
    renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        codeValueListRoute(
          codeValueFixtures.map((row) =>
            row.codeValueId === 2001 ? { ...row, isActive: false } : row,
          ),
        ),
      ],
      '?grp=1001',
    );

    expect(await screen.findByRole('button', { name: 'SYN-CV-01 사용 중지' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'SYN-CV-02 사용 중지' })).toBeEnabled();
  });

  it('고르지 않은 줄의 [사용 중지]는 그 줄을 고르고 그 코드값으로 :deactivate를 보낸다', async () => {
    const { history, requests, user } = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        codeValueListRoute(),
        detailRoute,
        deactivateRoute,
      ],
      '?grp=1001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    await user.click(rowDeactivate());
    expect(history.search()).toContain('val=2001');
    await confirmDeactivate(user);

    const post = await waitFor(() => {
      const found = requests.find((request) => request.method === 'POST');
      expect(found).toBeDefined();
      return found as RecordedRequest;
    });
    expect(post.url.pathname).toBe(`${CODE_VALUES_PATH}/2001:deactivate`);
    expect(post.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(post.headers.get('If-Match')).toBe('W/"3"');
  });

  /* 사용자 지시 2026-11-26 — 제목 · 대상 「코드명 (코드)」 · 설명 · 주의 줄. 대상은 이미 받은 목록 값이다. */
  it('확인 창이 제목 · 설명 · 주의 줄을 내고 대상 줄은 없다', async () => {
    const { user } = await openForm();

    await user.click(rowDeactivate());

    const dialog = within(screen.getByRole('dialog', { name: '코드값 사용 중지' }));
    expect(dialog.queryByText('합성 코드값 A (SYN-CV-01)')).toBeNull();
    expect(
      dialog.getByText(
        '사용을 중지하면 새로 선택할 수 없습니다. 기존 기록에는 이 코드값이 그대로 표시됩니다.',
      ),
    ).toBeInTheDocument();
    expect(dialog.getByText('사용 중지 후에는 사용을 재개할 수 없습니다.')).toBeInTheDocument();
  });

  it('확인 창에 참조 건수를 내지 않는다', async () => {
    const { user } = await openForm();

    await user.click(rowDeactivate());

    expect(screen.getByRole('dialog').textContent).not.toMatch(/\d+\s*건/);
  });

  it('중지에 성공하면 목록과 상세가 다시 조회된다', async () => {
    const { requests, user } = await openForm();
    const beforeList = codeValueRequests(requests).length;
    const beforeDetail = requestsTo(requests, `${CODE_VALUES_PATH}/2001`).length;

    await user.click(rowDeactivate());
    await confirmDeactivate(user);

    await waitFor(() => {
      expect(codeValueRequests(requests).length).toBeGreaterThan(beforeList);
      expect(requestsTo(requests, `${CODE_VALUES_PATH}/2001`).length).toBeGreaterThan(beforeDetail);
    });
  });

  it('중지에 실패해도 확인 창이 닫히지 않는다', async () => {
    const { user } = await openForm([
      {
        match: (request) =>
          request.method === 'POST' &&
          new URL(request.url).pathname === `${CODE_VALUES_PATH}/2001:deactivate`,
        respond: () => jsonResponse({ conflictCause: 'user', message: '' }, { status: 409 }),
      },
    ]);

    await user.click(rowDeactivate());
    await confirmDeactivate(user);

    expect(
      await within(screen.getByRole('dialog')).findByText(
        '다른 사용자가 먼저 저장했습니다. 최신 내용을 불러온 뒤 다시 저장하세요.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 주소만으로 등록 폼이 살아난다 (리뷰 Major ①)', () => {
  const createdCodeValue = {
    codeValueId: 2009,
    codeGroupId: 1001,
    code: 'SYN-CV-09',
    codeName: '합성 코드값 I',
    displayOrder: 40,
    effectiveFrom: null,
    effectiveTo: null,
    isActive: true,
  };

  it('?new=group으로 직접 들어와도 코드그룹 등록 폼이 뜬다', async () => {
    renderScreen([codeGroupListRoute()], '?new=group');

    expect(await screen.findByRole('dialog', { name: '그룹 추가' })).toBeInTheDocument();
    expect(screen.getByLabelText('그룹코드')).toHaveValue('');
    expect(
      within(codeGroupCreateDialog()).getByRole('button', {
        name: '그룹 추가',
      }),
    ).toBeInTheDocument();
  });

  it('?grp=1001&new=value로 직접 들어와도 코드값 등록 폼이 뜬다', async () => {
    renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute()],
      '?grp=1001&new=value',
    );

    expect(await screen.findByRole('dialog', { name: '코드값 추가' })).toBeInTheDocument();
    expect(screen.getByLabelText('코드')).toHaveValue('');
    expect(
      within(codeValueCreateDialog()).getByRole('button', {
        name: '코드값 추가',
      }),
    ).toBeInTheDocument();
  });

  it('?new=value만 있고 그룹이 없으면 등록 폼을 세우지 않는다', async () => {
    renderScreen([codeGroupListRoute()], '?new=value');
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    expect(screen.queryByLabelText('코드')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '코드값' })).not.toBeInTheDocument();
  });

  it('직접 들어온 등록 폼에서 그대로 저장할 수 있다', async () => {
    const { requests, user } = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        codeValueListRoute(),
        {
          match: (request) =>
            request.method === 'POST' && new URL(request.url).pathname === CODE_VALUES_PATH,
          respond: () => jsonResponse(createdCodeValue, { status: 201 }),
        },
        {
          match: (request) => isGet(request, `${CODE_VALUES_PATH}/2009`),
          respond: () =>
            jsonResponse(
              {
                codeValue: createdCodeValue,
                editability: { codeEditable: false, reason: 'NOT_COUNTABLE', referenceCount: null },
              },
              { headers: { ETag: 'W/"1"' } },
            ),
        },
      ],
      '?grp=1001&new=value',
    );

    await user.type(await screen.findByLabelText('코드'), 'SYN-CV-09');
    await user.type(screen.getByLabelText('코드명'), '합성 코드값 I');
    await user.click(
      within(codeValueCreateDialog()).getByRole('button', {
        name: '코드값 추가',
      }),
    );

    await waitFor(() => {
      expect(requests.some((request) => request.method === 'POST')).toBe(true);
    });
  });
});

describe('CommonCodeScreen — 등록 팝업을 열고 닫아도 고른 줄이 남는다', () => {
  it('코드그룹을 고른 채 그룹 추가 팝업을 열고 취소해도 고른 그룹과 뒤 상세가 남는다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute()],
      '?grp=1001',
    );
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    await user.click(screen.getByRole('button', { name: '코드그룹' }));
    const dialog = await screen.findByRole('dialog', { name: '그룹 추가' });

    expect(history.search()).toBe('?grp=1001&new=group');
    expect(screen.getByRole('button', { name: 'SYN-GRP-01' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(within(codeGroupFormPane()).getByLabelText('그룹명')).toHaveValue(
      codeGroupFixtures[0]?.groupName,
    );
    expect(within(codeValuePane()).getByRole('button', { name: 'SYN-CV-01' })).toBeInTheDocument();
    expect(within(dialog).getByLabelText('그룹명')).toHaveValue('');

    await user.click(within(dialog).getByRole('button', { name: '취소' }));

    expect(screen.queryByRole('dialog', { name: '그룹 추가' })).toBeNull();
    expect(history.search()).toBe('?grp=1001');
    expect(screen.getByRole('button', { name: 'SYN-GRP-01' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByLabelText('그룹명')).toHaveValue(codeGroupFixtures[0]?.groupName);
    expect(within(codeValuePane()).getByRole('button', { name: 'SYN-CV-01' })).toBeInTheDocument();
  });

  it('코드그룹 · 코드값을 고른 채 그룹 추가 팝업을 닫으면 고른 코드값도 남는다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute(), codeValueDetailRoute()],
      '?grp=1001&val=2001',
    );
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });

    await user.click(screen.getByRole('button', { name: '코드그룹' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: '그룹 추가' })).getByRole('button', {
        name: '취소',
      }),
    );

    expect(history.search()).toBe('?grp=1001&val=2001');
    expect(screen.getByRole('button', { name: 'SYN-CV-01' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('코드값을 고른 채 코드값 추가 팝업을 열고 취소해도 고른 코드값이 남는다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute(), codeValueDetailRoute()],
      '?grp=1001&val=2001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    await user.click(within(codeValuePane()).getByRole('button', { name: '코드값 추가' }));
    const dialog = await screen.findByRole('dialog', { name: '코드값 추가' });

    expect(new URLSearchParams(history.search()).get('val')).toBe('2001');
    expect(new URLSearchParams(history.search()).get('new')).toBe('value');
    expect(screen.getByRole('button', { name: 'SYN-CV-01' })).toHaveAttribute(
      'aria-current',
      'true',
    );

    await user.click(within(dialog).getByRole('button', { name: '취소' }));

    expect(screen.queryByRole('dialog', { name: '코드값 추가' })).toBeNull();
    expect(history.search()).toBe('?grp=1001&val=2001');
    expect(screen.getByRole('button', { name: 'SYN-CV-01' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByRole('button', { name: 'SYN-GRP-01' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('부서를 고른 채 부서 추가 팝업을 열고 취소해도 고른 부서와 뒤 상세가 남는다', async () => {
    const { history, user } = renderScreen(orgDetailRoutes(), '?tab=org&dep=3001');
    await screen.findByDisplayValue('합성 부서 A');

    await user.click(screen.getByRole('button', { name: '부서' }));
    const dialog = await screen.findByRole('dialog', { name: '부서 추가' });

    expect(new URLSearchParams(history.search()).get('dep')).toBe('3001');
    expect(new URLSearchParams(history.search()).get('new')).toBe('dept');
    expect(screen.getByRole('button', { name: 'SYN-DEPT-01' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(within(departmentFormPane()).getByLabelText('부서명')).toHaveValue('합성 부서 A');
    expect(within(dialog).getByLabelText('부서명')).toHaveValue('');

    await user.click(within(dialog).getByRole('button', { name: '취소' }));

    expect(screen.queryByRole('dialog', { name: '부서 추가' })).toBeNull();
    expect(history.search()).toBe('?tab=org&dep=3001');
    expect(screen.getByRole('button', { name: 'SYN-DEPT-01' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByLabelText('부서명')).toHaveValue('합성 부서 A');
  });
});

describe('CommonCodeScreen — 한 조작은 히스토리 한 칸이다 (리뷰 Major ②)', () => {
  it('코드값 추가를 누른 뒤 뒤로가기 한 번이면 직전 주소로 돌아간다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute(), codeValueDetailRoute()],
      '?grp=1001&val=2001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    const before = history.search();
    await user.click(within(codeValuePane()).getByRole('button', { name: '코드값 추가' }));
    await screen.findByRole('dialog', { name: '코드값 추가' });

    history.back();
    expect(history.search()).toBe(before);
  });

  it('코드값 행을 고른 뒤 뒤로가기 한 번이면 직전 주소로 돌아간다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute(), codeValueDetailRoute()],
      '?grp=1001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    const before = history.search();
    await user.click(screen.getByRole('button', { name: 'SYN-CV-01' }));

    history.back();
    expect(history.search()).toBe(before);
  });

  it('코드값 미사용 포함을 켠 뒤 뒤로가기 한 번이면 직전 주소로 돌아간다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute(), codeValueDetailRoute()],
      '?grp=1001&val=2001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    const before = history.search();
    await user.click(within(codeValuePane()).getByRole('checkbox', { name: '미사용 포함' }));

    history.back();
    expect(history.search()).toBe(before);
  });

  it('코드값 쪽을 옮긴 뒤 뒤로가기 한 번이면 직전 주소로 돌아간다', async () => {
    const { history, user } = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        codeValueListRoute(codeValueFixtures, { page: 1, size: 2, total: 10 }),
        codeValueDetailRoute(),
      ],
      '?grp=1001&val=2001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    const before = history.search();
    await user.click(within(codeValuePane()).getByRole('button', { name: '다음' }));

    history.back();
    expect(history.search()).toBe(before);
  });

  it('그룹 추가를 누른 뒤 뒤로가기 한 번이면 직전 주소로 돌아간다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute()],
      '?grp=1001',
    );
    await screen.findByRole('region', { name: '코드그룹 상세 정보' });

    const before = history.search();

    await user.click(screen.getByRole('button', { name: '코드그룹' }));
    await within(await screen.findByRole('dialog', { name: '그룹 추가' })).findByLabelText(
      '그룹코드',
    );

    history.back();
    expect(history.search()).toBe(before);
  });

  it('이미 고른 코드값을 다시 누르면 고르기가 풀린다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute(), codeValueDetailRoute()],
      '?grp=1001&val=2001',
    );
    await screen.findByRole('button', { name: 'SYN-CV-01' });

    await user.click(screen.getByRole('button', { name: 'SYN-CV-01' }));

    expect(new URLSearchParams(history.search()).get('val')).toBeNull();
    expect(new URLSearchParams(history.search()).get('grp')).toBe('1001');
  });

  it('코드값 등록에 성공한 뒤 뒤로가기 한 번이면 직전 주소로 돌아간다', async () => {
    const made = {
      codeValueId: 2009,
      codeGroupId: 1001,
      code: 'SYN-CV-09',
      codeName: '합성 코드값 I',
      displayOrder: 40,
      effectiveFrom: null,
      effectiveTo: null,
      isActive: true,
    };

    const { history, user } = renderScreen(
      [
        codeGroupListRoute(),
        codeGroupDetailRoute(),
        codeValueListRoute(),
        {
          match: (r) => r.method === 'POST' && new URL(r.url).pathname === CODE_VALUES_PATH,
          respond: () => jsonResponse(made, { status: 201 }),
        },
        {
          match: (r) => isGet(r, `${CODE_VALUES_PATH}/2009`),
          respond: () =>
            jsonResponse(
              {
                codeValue: made,
                editability: { codeEditable: false, reason: 'NOT_COUNTABLE', referenceCount: null },
              },
              { headers: { ETag: 'W/"1"' } },
            ),
        },
      ],
      '?grp=1001&new=value',
    );

    await user.type(await screen.findByLabelText('코드'), 'SYN-CV-09');
    await user.type(screen.getByLabelText('코드명'), '합성 코드값 I');

    const before = history.search();

    await user.click(
      within(codeValueCreateDialog()).getByRole('button', {
        name: '코드값 추가',
      }),
    );
    await waitFor(() => expect(history.search()).toBe('?grp=1001&val=2009'));
    expect(screen.queryByRole('dialog', { name: '코드값 추가' })).toBeNull();

    history.back();
    expect(history.search()).toBe(before);
  });

  it('코드그룹 등록에 성공한 뒤 뒤로가기 한 번이면 직전 주소로 돌아간다', async () => {
    const made = {
      codeGroupId: 1009,
      groupCode: 'SYN-GRP-09',
      groupName: '합성 코드그룹 I',
      description: null,
      isActive: true,
    };

    const { history, user } = renderScreen(
      [
        codeGroupListRoute(),
        {
          match: (r) => r.method === 'POST' && new URL(r.url).pathname === CODE_GROUPS_PATH,
          respond: () => jsonResponse(made, { status: 201 }),
        },
        {
          match: (r) => isGet(r, `${CODE_GROUPS_PATH}/1009`),
          respond: () =>
            jsonResponse(
              {
                codeGroup: made,
                editability: { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 },
              },
              { headers: { ETag: 'W/"1"' } },
            ),
        },
        codeValueListRoute(),
      ],
      '?new=group',
    );

    await user.type(await screen.findByLabelText('그룹코드'), 'SYN-GRP-09');
    await user.type(screen.getByLabelText('그룹명'), '합성 코드그룹 I');

    const before = history.search();

    await user.click(
      within(codeGroupCreateDialog()).getByRole('button', {
        name: '그룹 추가',
      }),
    );
    await screen.findByDisplayValue('SYN-GRP-09');

    history.back();
    expect(history.search()).toBe(before);
  });
});

describe('CommonCodeScreen — 부서 목록 조회 (C41·C45·C47)', () => {
  it('조직 탭에 들어오면 부서 목록 요청이 한 번 나간다', async () => {
    const { requests } = renderScreen(orgRoutes(), '?tab=org');

    expect(await screen.findByRole('button', { name: 'SYN-DEPT-01' })).toBeInTheDocument();

    const sent = departmentRequests(requests);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url.search).toBe('');
  });

  it('조직 탭에서는 코드그룹 목록을 조회하지 않는다', async () => {
    const { requests } = renderScreen(orgRoutes(), '?tab=org');
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    expect(codeGroupRequests(requests)).toHaveLength(0);
  });

  it('걸린 조건만 요청 쿼리에 실린다', async () => {
    const { requests } = renderScreen(orgRoutes(), '?tab=org&q=SYN&bu=4001&inactive=1');
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    const sent = departmentRequests(requests)[0];
    expect(sent?.url.searchParams.get('q')).toBe('SYN');
    expect(sent?.url.searchParams.get('businessUnitId')).toBe('4001');
    expect(sent?.url.searchParams.get('includeInactive')).toBe('true');
  });

  it('미사용 포함이 꺼져 있으면 그 키를 보내지 않는다', async () => {
    const { requests } = renderScreen(orgRoutes(), '?tab=org&q=SYN');
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    const sent = departmentRequests(requests)[0];
    expect(sent?.url.searchParams.has('includeInactive')).toBe(false);
    expect(sent?.url.searchParams.has('businessUnitId')).toBe(false);
  });

  it('사업부 선택지를 조회해 필터에 채운다', async () => {
    const { requests } = renderScreen(orgRoutes(), '?tab=org');
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    expect(requestsTo(requests, BUSINESS_UNITS_PATH)).toHaveLength(1);
    expect(screen.getByLabelText('사업부 선택')).toBeInTheDocument();
  });

  it('사업부 선택지가 잘리면 그 사실을 목록 위에 알린다', async () => {
    renderScreen(
      [
        departmentListRoute(),
        businessUnitsRoute(businessUnitFixtures, { page: 1, size: 1, total: 9 }),
      ],
      '?tab=org',
    );

    expect(
      await screen.findByText(
        '선택 목록이 일부만 표시됩니다. 찾는 값이 없으면 담당자에게 알려 주세요.',
      ),
    ).toBeInTheDocument();
  });

  it('사업부 선택지 조회가 실패하면 그 사실을 목록 위에 알린다', async () => {
    renderScreen(
      [
        departmentListRoute(),
        {
          match: (request) => isGet(request, BUSINESS_UNITS_PATH),
          respond: () => jsonResponse({ message: '' }, { status: 500 }),
        },
      ],
      '?tab=org',
    );

    expect(
      await screen.findByText('선택 목록을 불러오지 못했습니다. 지금 저장된 값만 표시됩니다.'),
    ).toBeInTheDocument();
  });

  it('0건이면 빈 상태를 내고 조건이 걸린 0건과 갈린다', async () => {
    renderScreen(
      [departmentListRoute([], { page: 1, size: 50, total: 0 }), businessUnitsRoute()],
      '?tab=org',
    );

    expect(await screen.findByText('등록된 부서가 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('조건에 맞는 부서가 없습니다')).not.toBeInTheDocument();
  });

  it('조건이 걸린 0건이면 조건을 줄이라는 안내가 나온다', async () => {
    renderScreen(
      [departmentListRoute([], { page: 1, size: 50, total: 0 }), businessUnitsRoute()],
      '?tab=org&q=SYN',
    );

    expect(await screen.findByText('조건에 맞는 부서가 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('등록된 부서가 없습니다')).not.toBeInTheDocument();
  });

  it('부서 목록 조회에 실패하면 배너를 내고 빈 상태를 함께 내지 않는다', async () => {
    renderScreen(
      [
        {
          match: (request) => isGet(request, DEPARTMENTS_PATH),
          respond: () => jsonResponse({ message: '' }, { status: 500 }),
        },
        businessUnitsRoute(),
      ],
      '?tab=org',
    );

    expect(await screen.findByText('목록을 불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('등록된 부서가 없습니다')).not.toBeInTheDocument();
  });

  it('부서 목록이 403이면 권한 안내를 낸다', async () => {
    renderScreen(
      [
        {
          match: (request) => isGet(request, DEPARTMENTS_PATH),
          respond: () => jsonResponse({ message: '' }, { status: 403 }),
        },
        businessUnitsRoute(),
      ],
      '?tab=org',
    );

    expect(
      await screen.findByText(
        '이 작업을 수행할 권한이 없습니다. 권한이 필요하면 담당자에게 문의하세요.',
      ),
    ).toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 부서 계층 표시 (C42·C43·C44)', () => {
  it('자기 자신을 상위로 가리키는 행이 뿌리로 접혀 그룹 대표가 된다', async () => {
    renderScreen(orgRoutes(), '?tab=org');
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    expect(screen.getByText('SYN-DEPT-01 · 합성 부서 A')).toBeInTheDocument();
    expect(screen.getByText('SYN-DEPT-03 · 합성 부서 C')).toBeInTheDocument();
  });

  it('상위를 이 쪽에서 찾을 수 없는 행은 고아 그룹으로 간다', async () => {
    renderScreen(
      [
        departmentListRoute([
          departmentFixtures[0]!,
          {
            departmentId: 3009,
            departmentCode: 'SYN-DEPT-09',
            departmentName: '합성 부서 I',
            parentDepartmentId: 9999,
            businessUnitId: null,
            isActive: true,
          },
        ]),
        businessUnitsRoute(),
      ],
      '?tab=org',
    );

    expect(await screen.findByText('상위 부서가 이 쪽에 없음')).toBeInTheDocument();
  });

  it('3단 이상 계층이 있으면 목록 위에 안내가 뜬다', async () => {
    renderScreen(
      [
        departmentListRoute([
          departmentFixtures[0]!,
          departmentFixtures[1]!,
          {
            departmentId: 3006,
            departmentCode: 'SYN-DEPT-06',
            departmentName: '합성 부서 F',
            parentDepartmentId: 3002,
            businessUnitId: null,
            isActive: true,
          },
        ]),
        businessUnitsRoute(),
      ],
      '?tab=org',
    );

    expect(await screen.findByText(/3단계 이상인 부서가 있습니다/)).toBeInTheDocument();
  });

  it('2단까지면 3단 안내가 뜨지 않는다', async () => {
    renderScreen(orgRoutes(), '?tab=org');
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    expect(screen.queryByText(/3단계 이상인 부서가 있습니다/)).not.toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 부서 조건과 선택 (C46)', () => {
  it('부서코드를 누르면 주소에 dep가 붙고 그 행에 선택 표식이 선다', async () => {
    const { history, user } = renderScreen(orgRoutes(), '?tab=org');
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    await user.click(screen.getByRole('button', { name: 'SYN-DEPT-02' }));

    expect(history.search()).toBe('?tab=org&dep=3002');
    expect(screen.getByRole('button', { name: 'SYN-DEPT-02' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('조건을 바꾸면 주소에서 dep와 new가 사라진다', async () => {
    const { history, user } = renderScreen(orgRoutes(), '?tab=org&dep=3002&new=dept&page=3');
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    await user.type(screen.getByLabelText('부서 검색'), 'SYN');
    await user.click(within(filterPane()).getByRole('button', { name: '조회' }));

    expect(history.search()).toBe('?tab=org&q=SYN');
  });

  it('쪽을 옮기면 주소에서 dep와 new가 사라진다', async () => {
    const { history, user } = renderScreen(
      [
        departmentListRoute(departmentFixtures, { page: 1, size: 2, total: 9 }),
        businessUnitsRoute(),
      ],
      '?tab=org&dep=3002&new=dept',
    );
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    await user.click(within(departmentPane()).getByRole('button', { name: '다음' }));

    expect(history.search()).toBe('?tab=org&page=2');
  });

  it('선택 번호가 0이면 아무 행도 고르지 않은 것으로 본다', async () => {
    renderScreen(orgRoutes(), '?tab=org&dep=0');
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    for (const code of ['SYN-DEPT-01', 'SYN-DEPT-02', 'SYN-DEPT-03']) {
      expect(screen.getByRole('button', { name: code })).not.toHaveAttribute('aria-current');
    }
  });

  it('부서를 고른 뒤 뒤로가기 한 번이면 직전 주소로 돌아간다', async () => {
    const { history, user } = renderScreen(orgRoutes(), '?tab=org&new=dept');
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    const before = history.search();

    await user.click(screen.getByRole('button', { name: 'SYN-DEPT-02' }));
    expect(history.search()).toBe('?tab=org&dep=3002');

    history.back();
    expect(history.search()).toBe(before);
  });

  it('부서 추가를 누른 뒤 뒤로가기 한 번이면 직전 주소로 돌아간다', async () => {
    const { history, user } = renderScreen(orgRoutes(), '?tab=org&dep=3002');
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    const before = history.search();

    await user.click(screen.getByRole('button', { name: '부서' }));
    expect(history.search()).toBe('?tab=org&dep=3002&new=dept');

    history.back();
    expect(history.search()).toBe(before);
  });
});

describe('CommonCodeScreen — 탭 전환 (C13)', () => {
  it('조직 탭으로 바꾸면 이전 탭의 조건·선택이 주소에서 모두 사라진다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute(), ...orgRoutes()],
      '?q=SYN&inactive=1&page=2&grp=1001&val=2001&vpage=3&vinactive=1',
    );
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    await user.click(screen.getByRole('tab', { name: '조직(부서)' }));

    expect(history.search()).toBe('?tab=org');
    expect(await screen.findByRole('button', { name: 'SYN-DEPT-01' })).toBeInTheDocument();
  });

  it('공통코드 탭으로 되돌아가면 조직 탭의 조건·선택이 사라진다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), ...orgRoutes()],
      '?tab=org&q=SYN&bu=4001&inactive=1&page=2&dep=3002',
    );
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    await user.click(screen.getByRole('tab', { name: '공통코드' }));

    expect(history.search()).toBe('?tab=code');
    expect(await screen.findByRole('button', { name: 'SYN-GRP-01' })).toBeInTheDocument();
  });

  it('탭을 바꾼 뒤 뒤로가기 한 번이면 직전 주소로 돌아간다', async () => {
    const { history, user } = renderScreen([codeGroupListRoute(), ...orgRoutes()], '?q=SYN');
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    const before = history.search();

    await user.click(screen.getByRole('tab', { name: '조직(부서)' }));
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    history.back();
    expect(history.search()).toBe(before);
  });
});

describe('CommonCodeScreen — 부서 상세 (C48·C54)', () => {
  it('부서를 고르면 상세 요청이 한 번 나가고 고르기 전에는 나가지 않는다', async () => {
    const { requests, user } = renderScreen(orgDetailRoutes(), '?tab=org');
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    expect(requestsTo(requests, `${DEPARTMENTS_PATH}/3001`)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'SYN-DEPT-01' }));
    await screen.findByDisplayValue('SYN-DEPT-01');

    expect(requestsTo(requests, `${DEPARTMENTS_PATH}/3001`)).toHaveLength(1);
  });

  it('폼이 상세 값으로 채워진다', async () => {
    renderScreen(orgDetailRoutes(), '?tab=org&dep=3001');

    expect(await screen.findByDisplayValue('SYN-DEPT-01')).toBeInTheDocument();
    expect(screen.getByDisplayValue('합성 부서 A')).toBeInTheDocument();
  });

  it('편집 불가면 사유가 EDITABLE이어도 부서코드 칸이 잠긴다', async () => {
    renderScreen(
      orgDetailRoutes({ codeEditable: false, reason: 'EDITABLE', referenceCount: 3 }),
      '?tab=org&dep=3001',
    );

    expect(await screen.findByLabelText('부서코드')).toBeDisabled();
  });

  it('편집 가능하면 부서코드와 부서명이 모두 열려 있다', async () => {
    renderScreen(orgDetailRoutes(), '?tab=org&dep=3001');

    expect(await screen.findByLabelText('부서코드')).toBeEnabled();
    expect(screen.getByLabelText('부서명')).toBeEnabled();
  });

  it('입력 중에 캐시가 갱신돼도 입력값이 유지된다', async () => {
    const { queryClient, user } = renderScreen(orgDetailRoutes(), '?tab=org&dep=3001');
    await screen.findByDisplayValue('합성 부서 A');

    await user.clear(screen.getByLabelText('부서명'));
    await user.type(screen.getByLabelText('부서명'), '합성 부서 Z');

    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['common-code-departments'] });
    });

    expect(screen.getByLabelText('부서명')).toHaveValue('합성 부서 Z');
  });
});

describe('CommonCodeScreen — 부서 수정 (C49·C50·C52·C53)', () => {
  const updateRoute = (respond: StubRoute['respond']): StubRoute => ({
    match: (request) =>
      request.method === 'PUT' && new URL(request.url).pathname === `${DEPARTMENTS_PATH}/3001`,
    respond,
  });

  const savedDepartment = { ...departmentFixtures[0]!, departmentName: '합성 부서 Z' };

  it('저장이 PUT으로 나가고 멱등 키와 If-Match가 둘 다 실린다', async () => {
    const { requests, user } = renderScreen(
      [...orgDetailRoutes(), updateRoute(() => jsonResponse(savedDepartment))],
      '?tab=org&dep=3001',
    );
    await screen.findByDisplayValue('합성 부서 A');

    await user.clear(screen.getByLabelText('부서명'));
    await user.type(screen.getByLabelText('부서명'), '합성 부서 Z');
    await user.click(within(departmentFormPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });

    const sent = requests.find((request) => request.method === 'PUT');
    expect(sent?.url.pathname).toBe(`${DEPARTMENTS_PATH}/3001`);
    expect(sent?.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(sent?.headers.get('If-Match')).toBe('W/"5"');
  });

  it('수정 본문에 사용 여부·번호가 없고 상위·사업부는 널로 명시된다', async () => {
    const { requests, user } = renderScreen(
      [...orgDetailRoutes(), updateRoute(() => jsonResponse(savedDepartment))],
      '?tab=org&dep=3001',
    );
    await screen.findByDisplayValue('합성 부서 A');

    await user.clear(screen.getByLabelText('부서명'));
    await user.type(screen.getByLabelText('부서명'), '합성 부서 Z');
    await user.click(within(departmentFormPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });

    const body = JSON.parse(
      requests.find((request) => request.method === 'PUT')?.body ?? '{}',
    ) as Record<string, unknown>;

    expect('isActive' in body).toBe(false);
    expect('departmentId' in body).toBe(false);
    expect('parentDepartmentId' in body).toBe(true);
    expect(body.parentDepartmentId).toBeNull();
    expect(body.businessUnitId).toBe(4001);
  });

  it('필수 칸을 비우면 요청이 나가지 않고 인라인 오류가 뜬다', async () => {
    const { requests, user } = renderScreen(orgDetailRoutes(), '?tab=org&dep=3001');
    await screen.findByDisplayValue('합성 부서 A');

    await user.clear(screen.getByLabelText('부서명'));
    await user.click(within(departmentFormPane()).getByRole('button', { name: '저장' }));

    expect(screen.getByText('필수 입력 항목입니다.')).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(0);
  });

  it('공백만 넣어도 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(orgDetailRoutes(), '?tab=org&dep=3001');
    await screen.findByDisplayValue('합성 부서 A');

    await user.clear(screen.getByLabelText('부서명'));
    await user.type(screen.getByLabelText('부서명'), '   ');
    await user.click(within(departmentFormPane()).getByRole('button', { name: '저장' }));

    expect(screen.getByText('부서명은 공백만으로 지정할 수 없습니다.')).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(0);
  });

  it('순환 참조를 서버가 400으로 거부하면 그 사유가 배너에 나온다', async () => {
    const { user } = renderScreen(
      [
        ...orgDetailRoutes(),
        updateRoute(() =>
          jsonResponse(
            {
              message: '',
              errors: [
                { scope: 'screen', code: 'CYCLE', message: '상위 부서가 순환 참조를 만듭니다.' },
              ],
            },
            { status: 400 },
          ),
        ),
      ],
      '?tab=org&dep=3001',
    );
    await screen.findByDisplayValue('합성 부서 A');

    await user.clear(screen.getByLabelText('부서명'));
    await user.type(screen.getByLabelText('부서명'), '합성 부서 Z');
    await user.click(within(departmentFormPane()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('상위 부서가 순환 참조를 만듭니다.')).toBeInTheDocument();
  });

  it('409면 원인별 문구와 최신 불러오기가 나온다', async () => {
    const { user } = renderScreen(
      [
        ...orgDetailRoutes(),
        updateRoute(() => jsonResponse({ message: '', conflictCause: 'user' }, { status: 409 })),
      ],
      '?tab=org&dep=3001',
    );
    await screen.findByDisplayValue('합성 부서 A');

    await user.clear(screen.getByLabelText('부서명'));
    await user.type(screen.getByLabelText('부서명'), '합성 부서 Z');
    await user.click(within(departmentFormPane()).getByRole('button', { name: '저장' }));

    expect(await screen.findByRole('button', { name: '최신 불러오기' })).toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 상위 부서 선택지 (C51·C52)', () => {
  it('상위 부서 선택지에 자기 자신이 없다', async () => {
    const { user } = renderScreen(orgDetailRoutes(), '?tab=org&dep=3001');
    await screen.findByDisplayValue('SYN-DEPT-01');

    await user.click(screen.getByLabelText('상위 부서'));

    expect(screen.queryByRole('option', { name: /SYN-DEPT-01/ })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: /SYN-DEPT-02/ })).toBeInTheDocument();
  });

  it('자기 자신 말고는 빼지 않는다 — 후손(3002)이 선택지에 남는다', async () => {
    const { user } = renderScreen(orgDetailRoutes(), '?tab=org&dep=3001');
    await screen.findByDisplayValue('SYN-DEPT-01');

    await user.click(screen.getByLabelText('상위 부서'));

    expect(screen.getAllByRole('option')).toHaveLength(3);
    expect(screen.getByRole('option', { name: /없음 \(최상위 부서\)/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /SYN-DEPT-02/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /SYN-DEPT-03/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /SYN-DEPT-01/ })).not.toBeInTheDocument();
  });

  it('상위로 고를 다른 부서가 없으면 선택칸이 비활성이고 사유가 붙는다', async () => {
    renderScreen(
      [
        departmentListRoute([departmentFixtures[0]!]),
        businessUnitsRoute(),
        departmentOptionsRoute([departmentFixtures[0]!], { page: 1, size: 50, total: 1 }),
        departmentDetailRoute(),
      ],
      '?tab=org&dep=3001',
    );

    expect(await screen.findByLabelText('상위 부서')).toBeDisabled();
    expect(screen.getByText(/선택할 수 있는 다른 부서가 없어 상위 부서를/)).toBeInTheDocument();
  });

  it('부서를 고르기 전에는 상위 선택지를 조회하지 않는다', async () => {
    const { requests } = renderScreen(orgDetailRoutes(), '?tab=org');
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    expect(departmentRequests(requests)).toHaveLength(1);
  });
});

describe('CommonCodeScreen — 부서 등록 (C55)', () => {
  const createRoute = (respond: StubRoute['respond']): StubRoute => ({
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === DEPARTMENTS_PATH,
    respond,
  });

  const madeDepartment = {
    departmentId: 3009,
    departmentCode: 'SYN-DEPT-09',
    departmentName: '합성 부서 I',
    parentDepartmentId: null,
    businessUnitId: null,
    isActive: true,
  };

  const madeDetailRoute: StubRoute = {
    match: (request) => isGet(request, `${DEPARTMENTS_PATH}/3009`),
    respond: () =>
      jsonResponse(
        {
          department: madeDepartment,
          editability: { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 },
        },
        { headers: { ETag: 'W/"1"' } },
      ),
  };

  it('주소로 바로 들어와도 등록 폼이 선다', async () => {
    renderScreen(orgDetailRoutes(), '?tab=org&new=dept');

    const dialog = await screen.findByRole('dialog', { name: '부서 추가' });
    expect(within(dialog).getByLabelText('부서코드')).toHaveValue('');
    expect(within(dialog).getByRole('button', { name: '부서 추가' })).toBeInTheDocument();
  });

  it('등록 저장이 POST로 나가고 If-Match가 없다', async () => {
    const { requests, user } = renderScreen(
      [
        ...orgDetailRoutes(),
        createRoute(() => jsonResponse(madeDepartment, { status: 201 })),
        madeDetailRoute,
      ],
      '?tab=org&new=dept',
    );

    await user.type(await screen.findByLabelText('부서코드'), 'SYN-DEPT-09');
    await user.type(screen.getByLabelText('부서명'), '합성 부서 I');
    await user.click(within(departmentCreateDialog()).getByRole('button', { name: '부서 추가' }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
    });

    const sent = requests.find((request) => request.method === 'POST');
    expect(sent?.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(sent?.headers.has('If-Match')).toBe(false);
  });

  it('등록 본문은 비어 있는 상위·사업부의 키 자체를 싣지 않는다', async () => {
    const { requests, user } = renderScreen(
      [
        ...orgDetailRoutes(),
        createRoute(() => jsonResponse(madeDepartment, { status: 201 })),
        madeDetailRoute,
      ],
      '?tab=org&new=dept',
    );

    await user.type(await screen.findByLabelText('부서코드'), 'SYN-DEPT-09');
    await user.type(screen.getByLabelText('부서명'), '합성 부서 I');
    await user.click(within(departmentCreateDialog()).getByRole('button', { name: '부서 추가' }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
    });

    const body = JSON.parse(
      requests.find((request) => request.method === 'POST')?.body ?? '{}',
    ) as Record<string, unknown>;

    expect('parentDepartmentId' in body).toBe(false);
    expect('businessUnitId' in body).toBe(false);
  });

  it('등록에 성공하면 새 부서로 옮겨 가고 new가 사라진다', async () => {
    const { history, user } = renderScreen(
      [
        ...orgDetailRoutes(),
        createRoute(() => jsonResponse(madeDepartment, { status: 201 })),
        madeDetailRoute,
      ],
      '?tab=org&new=dept',
    );

    await user.type(await screen.findByLabelText('부서코드'), 'SYN-DEPT-09');
    await user.type(screen.getByLabelText('부서명'), '합성 부서 I');
    await user.click(within(departmentCreateDialog()).getByRole('button', { name: '부서 추가' }));

    await waitFor(() => {
      expect(history.search()).toBe('?tab=org&dep=3009');
    });
  });

  it('등록에 성공한 뒤 뒤로가기 한 번이면 직전 주소로 돌아간다', async () => {
    const { history, user } = renderScreen(
      [
        ...orgDetailRoutes(),
        createRoute(() => jsonResponse(madeDepartment, { status: 201 })),
        madeDetailRoute,
      ],
      '?tab=org&new=dept',
    );

    await user.type(await screen.findByLabelText('부서코드'), 'SYN-DEPT-09');
    await user.type(screen.getByLabelText('부서명'), '합성 부서 I');

    const before = history.search();

    await user.click(within(departmentCreateDialog()).getByRole('button', { name: '부서 추가' }));
    await waitFor(() => {
      expect(history.search()).toBe('?tab=org&dep=3009');
    });

    history.back();
    expect(history.search()).toBe(before);
  });
});

describe('CommonCodeScreen — 부서 사용 중지 (C56)', () => {
  const deactivateRoute = (respond: StubRoute['respond']): StubRoute => ({
    match: (request) =>
      request.method === 'POST' &&
      new URL(request.url).pathname === `${DEPARTMENTS_PATH}/3001:deactivate`,
    respond,
  });

  it('사용 중지를 누르면 확인 창이 열리고 확인 전에는 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(orgDetailRoutes(), '?tab=org&dep=3001');
    await screen.findByDisplayValue('SYN-DEPT-01');

    await user.click(within(departmentFormPane()).getByRole('button', { name: '사용 중지' }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });

  it('확인 창에 참조 건수가 없고 되돌릴 수 없다는 사실을 밝힌다', async () => {
    const { user } = renderScreen(
      orgDetailRoutes({ codeEditable: false, reason: 'REFERENCED', referenceCount: 3 }),
      '?tab=org&dep=3001',
    );
    await screen.findByDisplayValue('SYN-DEPT-01');

    await user.click(within(departmentFormPane()).getByRole('button', { name: '사용 중지' }));

    const dialog = screen.getByRole('dialog', { name: '부서 사용 중지' });
    expect(within(dialog).queryByText('합성 부서 A (SYN-DEPT-01)')).toBeNull();
    expect(
      within(dialog).getByText(
        '사용을 중지하면 새로 선택할 수 없습니다. 기존 기록에는 이 부서가 그대로 표시됩니다.',
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('사용 중지 후에는 사용을 재개할 수 없습니다.'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/3건/)).not.toBeInTheDocument();
  });

  it('확인하면 사용 중지 요청이 나가고 If-Match가 실린다', async () => {
    const { requests, user } = renderScreen(
      [...orgDetailRoutes(), deactivateRoute(() => jsonResponse(departmentFixtures[0]))],
      '?tab=org&dep=3001',
    );
    await screen.findByDisplayValue('SYN-DEPT-01');

    await user.click(within(departmentFormPane()).getByRole('button', { name: '사용 중지' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
    });

    const sent = requests.find((request) => request.method === 'POST');
    expect(sent?.url.pathname).toBe(`${DEPARTMENTS_PATH}/3001:deactivate`);
    expect(sent?.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(sent?.headers.get('If-Match')).toBe('W/"5"');
  });

  it('사용 중지에 실패해도 확인 창이 닫히지 않는다', async () => {
    const { user } = renderScreen(
      [
        ...orgDetailRoutes(),
        deactivateRoute(() =>
          jsonResponse({ message: '', conflictCause: 'user' }, { status: 409 }),
        ),
      ],
      '?tab=org&dep=3001',
    );
    await screen.findByDisplayValue('SYN-DEPT-01');

    await user.click(within(departmentFormPane()).getByRole('button', { name: '사용 중지' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('사용 중지에 성공하면 상세와 목록이 다시 조회된다', async () => {
    const { requests, user } = renderScreen(
      [...orgDetailRoutes(), deactivateRoute(() => jsonResponse(departmentFixtures[0]))],
      '?tab=org&dep=3001',
    );
    await screen.findByDisplayValue('SYN-DEPT-01');

    const before = departmentRequests(requests).length;
    const beforeDetail = requestsTo(requests, `${DEPARTMENTS_PATH}/3001`).length;

    await user.click(within(departmentFormPane()).getByRole('button', { name: '사용 중지' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }));

    await waitFor(() => {
      expect(requestsTo(requests, `${DEPARTMENTS_PATH}/3001`).length).toBeGreaterThan(beforeDetail);
    });
    expect(departmentRequests(requests).length).toBeGreaterThan(before);
  });

  it('이미 미사용인 부서는 사용 중지가 비활성이고 사유가 붙는다', async () => {
    renderScreen(
      [
        departmentListRoute(),
        businessUnitsRoute(),
        departmentOptionsRoute(),
        departmentDetailRoute(3004),
      ],
      '?tab=org&dep=3004',
    );

    expect(await screen.findByDisplayValue('SYN-DEPT-04')).toBeInTheDocument();
    const button = within(departmentFormPane()).getByRole('button', { name: '사용 중지' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(
      '이미 미사용인 부서입니다. 다시 사용 중지할 수 없습니다.',
    );
  });
});

describe('CommonCodeScreen — 나가는 중인 부서 저장의 매임과 잠금 (G-30)', () => {
  const departmentSaveButton = (): HTMLElement =>
    within(departmentFormPane()).getByRole('button', { name: '저장' });

  const addDepartmentButton = (): HTMLElement =>
    within(departmentCreateDialog()).getByRole('button', { name: '부서 추가' });

  const departmentUpdateRoute = (
    departmentId: number,
    respond: StubRoute['respond'],
  ): StubRoute => ({
    match: (request) =>
      request.method === 'PUT' &&
      new URL(request.url).pathname === `${DEPARTMENTS_PATH}/${String(departmentId)}`,
    respond,
  });

  const departmentCreateRoute = (respond: StubRoute['respond']): StubRoute => ({
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === DEPARTMENTS_PATH,
    respond,
  });

  const twoDepartmentRoutes = (): StubRoute[] => [
    departmentListRoute(),
    businessUnitsRoute(),
    departmentOptionsRoute(),
    departmentDetailRoute(3001),
    departmentDetailRoute(3002),
  ];

  const departmentNameFieldFailure = {
    message: '',
    errors: [
      {
        scope: 'field',
        field: 'departmentName',
        code: 'DUPLICATE',
        message: '이미 있는 부서명입니다.',
      },
    ],
  };

  const createFailure = {
    message: '',
    errors: [
      { scope: 'screen', code: 'STANDARD', message: '저장할 수 없습니다.' },
      {
        scope: 'field',
        field: 'departmentName',
        code: 'DUPLICATE',
        message: '이미 있는 부서명입니다.',
      },
    ],
  };

  const startCreate = async (user: ReturnType<typeof userEvent.setup>, departmentName: string) => {
    await user.click(await screen.findByRole('button', { name: '부서' }));
    await user.type(await screen.findByLabelText('부서코드'), 'SYN-DEPT-09');
    await user.type(screen.getByLabelText('부서명'), departmentName);
    await user.click(addDepartmentButton());
  };

  const reopenCreateFormWith = async (
    user: ReturnType<typeof userEvent.setup>,
    departmentName: string,
  ) => {
    await user.click(within(departmentCreateDialog()).getByRole('button', { name: '취소' }));
    await user.click(screen.getByRole('button', { name: '부서' }));
    await user.type(await screen.findByLabelText('부서명'), departmentName);
  };

  const startSaveOnFirstDepartment = async (user: ReturnType<typeof userEvent.setup>) => {
    await screen.findByDisplayValue('합성 부서 A');
    await user.type(screen.getByLabelText('부서명'), 'X');
    await user.click(departmentSaveButton());
  };

  const selectSecondDepartment = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(within(departmentPane()).getByRole('button', { name: 'SYN-DEPT-02' }));
    await screen.findByDisplayValue('합성 부서 B');
  };

  it('저장이 나가는 중에 옮겨 간 부서는 진행 표시 없이 사유와 함께 잠긴다', async () => {
    const { user } = renderScreen(
      [...twoDepartmentRoutes(), departmentUpdateRoute(3001, neverFinishingResponse)],
      '?tab=org&dep=3001',
    );

    await startSaveOnFirstDepartment(user);
    await waitFor(() => {
      expect(departmentSaveButton()).toHaveAttribute('aria-busy', 'true');
    });

    await selectSecondDepartment(user);

    const save = departmentSaveButton();

    expect(save).toBeDisabled();
    expect(within(departmentFormPane()).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(save).not.toHaveAttribute('aria-busy', 'true');
  });

  it('저장이 뒤늦게 실패해도 그사이 옮겨 간 부서에 배너가 서지 않는다', async () => {
    const deferred = deferredJsonResponse(400);

    const { user } = renderScreen(
      [...twoDepartmentRoutes(), departmentUpdateRoute(3001, () => deferred.response)],
      '?tab=org&dep=3001',
    );

    await startSaveOnFirstDepartment(user);
    await selectSecondDepartment(user);

    await user.type(screen.getByLabelText('부서명'), 'Y');
    expect(within(departmentFormPane()).getByRole('button', { name: '저장' })).toBeDisabled();

    await act(async () => {
      deferred.release({
        message: '',
        errors: [{ scope: 'screen', code: 'STANDARD', message: '저장할 수 없습니다.' }],
      });
    });

    await waitFor(() => {
      expect(departmentSaveButton()).toBeEnabled();
    });
    expect(within(departmentFormPane()).queryByText('저장할 수 없습니다.')).not.toBeInTheDocument();
  });

  it('내 저장이 필드 오류로 실패하면 그 칸 옆에 사유가 선다', async () => {
    const { user } = renderScreen(
      [
        ...twoDepartmentRoutes(),
        departmentUpdateRoute(3001, () =>
          jsonResponse(departmentNameFieldFailure, { status: 400 }),
        ),
      ],
      '?tab=org&dep=3001',
    );

    await startSaveOnFirstDepartment(user);

    expect(
      await within(departmentFormPane()).findByText('이미 있는 부서명입니다.'),
    ).toBeInTheDocument();
  });

  it('저장이 뒤늦게 실패해도 그사이 옮겨 간 부서의 입력칸에 필드 오류가 서지 않는다', async () => {
    const deferred = deferredJsonResponse(400);

    const { user } = renderScreen(
      [...twoDepartmentRoutes(), departmentUpdateRoute(3001, () => deferred.response)],
      '?tab=org&dep=3001',
    );

    await startSaveOnFirstDepartment(user);
    await selectSecondDepartment(user);
    await user.type(screen.getByLabelText('부서명'), 'Y');

    await act(async () => {
      deferred.release(departmentNameFieldFailure);
    });

    await waitFor(() => {
      expect(departmentSaveButton()).toBeEnabled();
    });
    expect(
      within(departmentFormPane()).queryByText('이미 있는 부서명입니다.'),
    ).not.toBeInTheDocument();
  });

  it('저장이 나가는 중에 부서를 옮겨도 그 저장의 되먹임이 끊기지 않는다', async () => {
    const deferred = deferredJsonResponse(200);

    const { requests, user } = renderScreen(
      [...twoDepartmentRoutes(), departmentUpdateRoute(3001, () => deferred.response)],
      '?tab=org&dep=3001',
    );

    await startSaveOnFirstDepartment(user);
    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });

    await selectSecondDepartment(user);

    await act(async () => {
      deferred.release({ ...departmentFixtures[0], departmentName: '고친 이름' });
    });

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
  });

  it('저장이 나가는 중에 부서를 옮겨도 그 성공이 옮겨 간 부서의 폼을 덮지 않는다', async () => {
    const deferred = deferredJsonResponse(200);
    let otherDetailCalls = 0;

    const { user } = renderScreen(
      [
        departmentListRoute(),
        businessUnitsRoute(),
        departmentOptionsRoute(),
        departmentDetailRoute(3001),
        {
          match: (request) => isGet(request, `${DEPARTMENTS_PATH}/3002`),
          respond: () => {
            otherDetailCalls += 1;

            return otherDetailCalls === 1
              ? jsonResponse(
                  {
                    department: departmentFixtures[1],
                    editability: { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 },
                  },
                  { headers: { ETag: 'W/"5"' } },
                )
              : neverFinishingResponse();
          },
        },
        departmentUpdateRoute(3001, () => deferred.response),
      ],
      '?tab=org&dep=3001',
    );

    await startSaveOnFirstDepartment(user);
    await selectSecondDepartment(user);

    await act(async () => {
      deferred.release({ ...departmentFixtures[0], departmentName: '고친 이름' });
    });

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    expect(screen.getByLabelText('부서코드')).toHaveValue('SYN-DEPT-02');
    expect(screen.getByLabelText('부서명')).toHaveValue('합성 부서 B');
  });

  it('등록이 나가는 중에 다른 부서를 골라도 그 성공이 주소를 끌고 가지 않는다', async () => {
    const deferred = deferredJsonResponse(201);

    const { requests, history, user } = renderScreen(
      [
        departmentListRoute(),
        businessUnitsRoute(),
        departmentOptionsRoute(),
        departmentDetailRoute(3002),
        departmentCreateRoute(() => deferred.response),
      ],
      '?tab=org',
    );

    await startCreate(user, '합성 부서 I');

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
    });

    await selectSecondDepartment(user);

    await act(async () => {
      deferred.release({
        departmentId: 3009,
        departmentCode: 'SYN-DEPT-09',
        departmentName: '합성 부서 I',
        parentDepartmentId: null,
        businessUnitId: null,
        isActive: true,
      });
    });

    expect(await screen.findByText('등록했습니다')).toBeInTheDocument();
    expect(history.search()).toContain('dep=3002');
    expect(requestsTo(requests, `${DEPARTMENTS_PATH}/3009`)).toHaveLength(0);
    expect(screen.getByLabelText('부서명')).toHaveValue('합성 부서 B');
  });

  it('남의 저장이 나가는 중에는 옮겨 간 부서의 저장이 시작되지 않는다', async () => {
    const { requests, user } = renderScreen(
      [
        ...twoDepartmentRoutes(),
        departmentUpdateRoute(3001, neverFinishingResponse),
        departmentUpdateRoute(3002, neverFinishingResponse),
      ],
      '?tab=org&dep=3001',
    );

    await startSaveOnFirstDepartment(user);
    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });

    await selectSecondDepartment(user);
    await user.type(screen.getByLabelText('부서명'), 'Y');
    await user.click(departmentSaveButton());

    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    expect(within(departmentFormPane()).getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('내 저장이 성공하면 그 폼이 서버 응답으로 다시 서고 저장이 다시 잠긴다', async () => {
    const deferred = deferredJsonResponse(200);
    let detailCalls = 0;

    const { user } = renderScreen(
      [
        departmentListRoute(),
        businessUnitsRoute(),
        departmentOptionsRoute(),
        {
          match: (request) => isGet(request, `${DEPARTMENTS_PATH}/3001`),
          respond: () => {
            detailCalls += 1;

            return detailCalls === 1
              ? jsonResponse(
                  {
                    department: departmentFixtures[0],
                    editability: { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 },
                  },
                  { headers: { ETag: 'W/"5"' } },
                )
              : neverFinishingResponse();
          },
        },
        departmentUpdateRoute(3001, () => deferred.response),
      ],
      '?tab=org&dep=3001',
    );

    await startSaveOnFirstDepartment(user);

    await act(async () => {
      deferred.release({ ...departmentFixtures[0], departmentName: '서버가 다듬은 이름' });
    });

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    expect(screen.getByLabelText('부서명')).toHaveValue('서버가 다듬은 이름');
    expect(departmentSaveButton()).toBeDisabled();
  });

  it('버린 등록의 뒤늦은 실패가 다시 연 초안에 서지 않는다', async () => {
    const deferred = deferredJsonResponse(400);

    const { user } = renderScreen(
      [
        departmentListRoute(),
        businessUnitsRoute(),
        departmentOptionsRoute(),
        departmentCreateRoute(() => deferred.response),
      ],
      '?tab=org',
    );

    await startCreate(user, '버린 초안');

    await waitFor(() => {
      expect(addDepartmentButton()).toHaveAttribute('aria-busy', 'true');
    });

    await reopenCreateFormWith(user, '새 초안');

    expect(addDepartmentButton()).not.toHaveAttribute('aria-busy', 'true');
    expect(
      within(departmentCreateDialog()).getByRole('button', { name: '부서 추가' }),
    ).toBeDisabled();

    await act(async () => {
      deferred.release(createFailure);
    });

    await waitFor(() => {
      expect(addDepartmentButton()).toBeEnabled();
    });
    expect(
      within(departmentCreateDialog()).queryByText('저장할 수 없습니다.'),
    ).not.toBeInTheDocument();
    expect(
      within(departmentCreateDialog()).queryByText('이미 있는 부서명입니다.'),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('부서명')).toHaveValue('새 초안');
  });

  it('목록을 거쳐 뒤로가기로 다시 연 초안에도 버린 등록의 실패가 서지 않는다', async () => {
    const deferred = deferredJsonResponse(400);

    const { history, user } = renderScreen(
      [
        departmentListRoute(),
        businessUnitsRoute(),
        departmentOptionsRoute(),
        departmentDetailRoute(3002),
        departmentCreateRoute(() => deferred.response),
      ],
      '?tab=org',
    );

    await startCreate(user, '버린 초안');
    await selectSecondDepartment(user);
    history.back();

    await user.type(await screen.findByLabelText('부서명'), '되돌아온 초안');

    await act(async () => {
      deferred.release(createFailure);
    });

    await waitFor(() => {
      expect(addDepartmentButton()).toBeEnabled();
    });
    expect(
      within(departmentCreateDialog()).queryByText('저장할 수 없습니다.'),
    ).not.toBeInTheDocument();
    expect(
      within(departmentCreateDialog()).queryByText('이미 있는 부서명입니다.'),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('부서명')).toHaveValue('되돌아온 초안');
  });

  it('등록이 실패하면 그 초안에 배너와 입력칸 사유가 함께 선다', async () => {
    const { user } = renderScreen(
      [
        departmentListRoute(),
        businessUnitsRoute(),
        departmentOptionsRoute(),
        departmentCreateRoute(() => jsonResponse(createFailure, { status: 400 })),
      ],
      '?tab=org',
    );

    await startCreate(user, '합성 부서 I');

    expect(
      await within(departmentCreateDialog()).findByText('저장할 수 없습니다.'),
    ).toBeInTheDocument();
    expect(
      within(departmentCreateDialog()).getByText('이미 있는 부서명입니다.'),
    ).toBeInTheDocument();
  });

  it('버린 등록이 뒤늦게 성공해도 다시 연 초안을 두고 주소가 옮겨 가지 않는다', async () => {
    const deferred = deferredJsonResponse(201);

    const { requests, history, user } = renderScreen(
      [
        departmentListRoute(),
        businessUnitsRoute(),
        departmentOptionsRoute(),
        departmentCreateRoute(() => deferred.response),
      ],
      '?tab=org',
    );

    await startCreate(user, '버린 초안');
    await reopenCreateFormWith(user, '새 초안');

    await act(async () => {
      deferred.release({
        departmentId: 3009,
        departmentCode: 'SYN-DEPT-09',
        departmentName: '버린 초안',
        parentDepartmentId: null,
        businessUnitId: null,
        isActive: true,
      });
    });

    expect(await screen.findByText('등록했습니다')).toBeInTheDocument();
    expect(history.search()).toContain('new=dept');
    expect(history.search()).not.toContain('dep=3009');
    expect(requestsTo(requests, `${DEPARTMENTS_PATH}/3009`)).toHaveLength(0);
    expect(screen.getByLabelText('부서명')).toHaveValue('새 초안');
  });
});

const WORKERS_PATH = '/mdm/workers';
const PLANTS_PATH = '/mdm/plants';

const workerListRoute = (
  items = workerFixtures,
  pageMeta: PageStub = { page: 1, size: 50, total: workerFixtures.length },
): StubRoute => ({
  match: (request) => isGet(request, WORKERS_PATH),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

const workerDetailRoute = (
  workerId = 5001,
  editability: Editability = { codeEditable: false, reason: 'EDITABLE', referenceCount: 3 },
): StubRoute => ({
  match: (request) => isGet(request, `${WORKERS_PATH}/${String(workerId)}`),
  respond: () =>
    jsonResponse({
      worker: workerFixtures.find((row) => row.workerId === workerId),
      editability,
    }),
});

const plantsRoute = (): StubRoute => ({
  match: (request) => isGet(request, PLANTS_PATH),
  respond: () =>
    jsonResponse({
      items: [
        {
          plantId: 6001,
          legalEntityId: 5001,
          businessUnitId: 4001,
          plantCode: 'SYN-PLT-01',
          plantName: '합성 공장 1',
          timezoneCode: 'STANDARD',
          isActive: true,
        },
      ],
      page: { page: 1, size: 50, total: 1 },
    }),
});

const workerRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, WORKERS_PATH);

const workerPane = (): HTMLElement => screen.getByRole('region', { name: '작업자' });

const workerDetailPane = (): HTMLElement =>
  screen.getByRole('region', { name: '작업자 상세 정보' });

const findLoadedWorkerDetailPane = async (): Promise<HTMLElement> => {
  await screen.findByRole('button', { name: /ERP에서 받은 정보라/ });
  return workerDetailPane();
};

const workerRoutes = (): StubRoute[] => [
  workerListRoute(),
  departmentOptionsRoute(),
  workerDetailRoute(),
  businessUnitsRoute(),
  plantsRoute(),
];

describe('CommonCodeScreen — 작업자 목록 조회 (C57)', () => {
  it('작업자 탭에 들어오면 목록 요청이 한 번 나간다', async () => {
    const { requests } = renderScreen(workerRoutes(), '?tab=worker');

    expect(await screen.findByRole('button', { name: 'SYN-W-0001' })).toBeInTheDocument();
    expect(workerRequests(requests)).toHaveLength(1);
    expect(workerRequests(requests)[0]?.url.search).toBe('');
  });

  it('걸린 조건만 요청 쿼리에 실린다', async () => {
    const { requests } = renderScreen(workerRoutes(), '?tab=worker&q=SYN&dept=3001&inactive=1');
    await screen.findByRole('button', { name: 'SYN-W-0001' });

    const sent = workerRequests(requests)[0];
    expect(sent?.url.searchParams.get('q')).toBe('SYN');
    expect(sent?.url.searchParams.get('departmentId')).toBe('3001');
    expect(sent?.url.searchParams.get('includeInactive')).toBe('true');
  });

  it('공장·사업부를 쿼리에 싣지 않는다', async () => {
    const { requests } = renderScreen(workerRoutes(), '?tab=worker&q=SYN&dept=3001');
    await screen.findByRole('button', { name: 'SYN-W-0001' });

    const sent = workerRequests(requests)[0];
    expect(sent?.url.searchParams.has('plantId')).toBe(false);
    expect(sent?.url.searchParams.has('businessUnitId')).toBe(false);
  });

  it('미사용 포함이 꺼져 있으면 그 키를 보내지 않는다', async () => {
    const { requests } = renderScreen(workerRoutes(), '?tab=worker');
    await screen.findByRole('button', { name: 'SYN-W-0001' });

    expect(workerRequests(requests)[0]?.url.searchParams.has('includeInactive')).toBe(false);
  });

  it('다른 탭의 목록을 함께 조회하지 않는다', async () => {
    const { requests } = renderScreen(workerRoutes(), '?tab=worker');
    await screen.findByRole('button', { name: 'SYN-W-0001' });

    expect(codeGroupRequests(requests)).toHaveLength(0);
    expect(departmentRequests(requests)).toHaveLength(1);
    expect(departmentRequests(requests)[0]?.url.searchParams.get('includeInactive')).toBe('true');
  });

  it('작업자 목록 조회에 실패하면 배너를 내고 빈 상태를 함께 내지 않는다', async () => {
    renderScreen(
      [
        {
          match: (request) => isGet(request, WORKERS_PATH),
          respond: () => jsonResponse({ message: '' }, { status: 500 }),
        },
        departmentOptionsRoute(),
      ],
      '?tab=worker',
    );

    expect(await screen.findByText('목록을 불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByText('등록된 작업자가 없습니다')).not.toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 작업자 선택과 기본 정보 (C58~C63)', () => {
  it('작업자를 고르면 상세 요청이 한 번 나가고 주소에 wkr가 붙는다', async () => {
    const { requests, history, user } = renderScreen(workerRoutes(), '?tab=worker');
    await screen.findByRole('button', { name: 'SYN-W-0001' });

    expect(requestsTo(requests, `${WORKERS_PATH}/5001`)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'SYN-W-0001' }));
    await findLoadedWorkerDetailPane();

    expect(requestsTo(requests, `${WORKERS_PATH}/5001`)).toHaveLength(1);
    expect(history.search()).toBe('?tab=worker&wkr=5001');
    expect(screen.getByRole('button', { name: 'SYN-W-0001' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('기본 정보 구획에 입력칸도 버튼도 없다', async () => {
    renderScreen(workerRoutes(), '?tab=worker&wkr=5001');

    const pane = await findLoadedWorkerDetailPane();

    expect(within(pane).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(pane).queryAllByRole('combobox')).toHaveLength(0);
    expect(within(pane).queryAllByRole('checkbox')).toHaveLength(0);
    expect(
      within(pane)
        .queryAllByRole('button')
        .filter((button) => !button.classList.contains('info-tip')),
    ).toHaveLength(0);
  });

  it('편집 가능 여부와 무관하게 외부 수신본 안내가 보인다', async () => {
    renderScreen(
      [
        workerListRoute(),
        departmentOptionsRoute(),
        workerDetailRoute(5001, { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 }),
        businessUnitsRoute(),
        plantsRoute(),
      ],
      '?tab=worker&wkr=5001',
    );

    expect(
      await screen.findByRole('button', {
        name: 'ERP에서 받은 정보라 여기서 수정할 수 없습니다. ERP에서 변경해 주세요.',
      }),
    ).toBeInTheDocument();
  });

  it('작업자 경로로 나가는 요청에 If-Match가 하나도 없다', async () => {
    const { requests } = renderScreen(workerRoutes(), '?tab=worker&wkr=5001');
    await findLoadedWorkerDetailPane();

    const workerPathRequests = requests.filter((request) =>
      request.url.pathname.startsWith(WORKERS_PATH),
    );

    expect(workerPathRequests.length).toBeGreaterThan(0);
    for (const request of workerPathRequests) {
      expect(request.headers.has('If-Match')).toBe(false);
    }
  });

  it('작업자 경로로 나가는 쓰기 요청이 없다', async () => {
    const { requests, user } = renderScreen(workerRoutes(), '?tab=worker&wkr=5001');
    await findLoadedWorkerDetailPane();
    await screen.findByRole('button', { name: 'SYN-W-0002' });

    await user.click(screen.getByRole('button', { name: 'SYN-W-0002' }));

    const writes = requests.filter(
      (request) => request.url.pathname.startsWith(WORKERS_PATH) && request.method !== 'GET',
    );

    expect(writes).toHaveLength(0);
  });

  it('사업부·공장·부서를 이름으로 낸다', async () => {
    renderScreen(workerRoutes(), '?tab=worker&wkr=5001');
    await findLoadedWorkerDetailPane();

    expect(await screen.findByText('SYN-BU-01 · 합성 사업부 A')).toBeInTheDocument();
    const pane = workerDetailPane();
    expect(within(pane).getByText('합성 공장 1')).toBeInTheDocument();
    expect(within(pane).getByText('SYN-DEPT-01 · 합성 부서 A')).toBeInTheDocument();
  });

  it('상태 코드를 원본 문자열 그대로 낸다', async () => {
    renderScreen(
      [
        workerListRoute(),
        departmentOptionsRoute(),
        workerDetailRoute(5002),
        businessUnitsRoute(),
        plantsRoute(),
      ],
      '?tab=worker&wkr=5002',
    );

    expect(await screen.findByText('SYN-UNKNOWN-STATUS')).toBeInTheDocument();
  });

  it('계정 연결을 연결 여부로만 낸다', async () => {
    renderScreen(
      [
        workerListRoute(),
        departmentOptionsRoute(),
        workerDetailRoute(5002),
        businessUnitsRoute(),
        plantsRoute(),
      ],
      '?tab=worker&wkr=5002',
    );

    expect(await screen.findByText('미연결')).toBeInTheDocument();
    expect(screen.queryByText('7001')).not.toBeInTheDocument();
  });

  it('계정이 연결된 작업자도 번호를 내지 않는다', async () => {
    renderScreen(workerRoutes(), '?tab=worker&wkr=5001');
    await findLoadedWorkerDetailPane();

    expect(within(workerDetailPane()).getByText('연결됨')).toBeInTheDocument();
    expect(within(workerDetailPane()).queryByText('7001')).not.toBeInTheDocument();
  });

  it('선택 목록에 없는 부서 번호는 「알 수 없음」이 된다', async () => {
    renderScreen(
      [
        workerListRoute(),
        departmentOptionsRoute(),
        workerDetailRoute(5003),
        businessUnitsRoute(),
        plantsRoute(),
      ],
      '?tab=worker&wkr=5003',
    );

    await findLoadedWorkerDetailPane();

    await screen.findByText('합성 공장 1');
    expect(within(workerDetailPane()).getByText('알 수 없음')).toBeInTheDocument();
    expect(screen.queryByText('9999')).not.toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 작업자 조건과 탭 전환', () => {
  it('조건을 바꾸면 주소에서 wkr가 사라진다', async () => {
    const { history, user } = renderScreen(workerRoutes(), '?tab=worker&wkr=5001&page=3');
    await screen.findByRole('button', { name: 'SYN-W-0001' });

    await user.type(screen.getByLabelText('작업자 검색'), 'SYN');
    await user.click(within(filterPane()).getByRole('button', { name: '조회' }));

    expect(history.search()).toBe('?tab=worker&q=SYN');
  });

  it('작업자를 고른 뒤 뒤로가기 한 번이면 직전 주소로 돌아간다', async () => {
    const { history, user } = renderScreen(workerRoutes(), '?tab=worker');
    await screen.findByRole('button', { name: 'SYN-W-0001' });

    const before = history.search();

    await user.click(screen.getByRole('button', { name: 'SYN-W-0001' }));
    expect(history.search()).toBe('?tab=worker&wkr=5001');

    history.back();
    expect(history.search()).toBe(before);
  });

  it('작업자 탭으로 바꾸면 조직 탭의 조건·선택이 사라진다', async () => {
    const { history, user } = renderScreen(
      [...orgDetailRoutes(), ...workerRoutes()],
      '?tab=org&q=SYN&bu=4001&inactive=1&page=2&dep=3001',
    );
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    await user.click(screen.getByRole('tab', { name: '작업자' }));

    expect(history.search()).toBe('?tab=worker');
    expect(await screen.findByRole('button', { name: 'SYN-W-0001' })).toBeInTheDocument();
  });

  it('탭 묶음에 만든 탭 넷이 렌더된다', async () => {
    renderScreen(workerRoutes(), '?tab=worker');
    await screen.findByRole('button', { name: 'SYN-W-0001' });

    const tabs = within(screen.getByRole('tablist', { name: '공통코드·조직·작업자' })).getAllByRole(
      'tab',
    );

    expect(tabs.map((element) => element.textContent)).toEqual([
      '공통코드',
      '조직(부서)',
      '작업자',
      '거래처 역할',
    ]);
  });
});

const qualificationsPath = (workerId: number): string =>
  `${WORKERS_PATH}/${String(workerId)}/qualifications`;

const PROCESSES_PATH = '/mdm/processes';

const savedQualifications = [
  {
    workerQualificationId: 8001,
    workerId: 5001,
    processId: 6001,
    certificateNo: 'SYN-CERT-01',
    validFrom: '2026-08-01',
    validTo: '2026-12-31',
    certifiedBy: 7001,
  },
];

const qualificationListRoute = (
  items: unknown[] = savedQualifications,
  { withEtag = true } = {},
): StubRoute => ({
  match: (request) => isGet(request, qualificationsPath(5001)),
  respond: () => jsonResponse({ items }, withEtag ? { headers: { ETag: 'W/"9"' } } : {}),
});

const processesRoute = (): StubRoute => ({
  match: (request) => isGet(request, PROCESSES_PATH),
  respond: () =>
    jsonResponse({
      items: [
        {
          processId: 6001,
          processCode: 'SYN-OP-01',
          processName: '합성 공정 A',
          processTypeCode: 'STANDARD',
          isActive: true,
        },
      ],
      page: { page: 1, size: 50, total: 1 },
    }),
});

const qualificationPane = (): HTMLElement => screen.getByRole('region', { name: '자격 및 인증' });

const qualificationRoutes = (items: unknown[] = savedQualifications): StubRoute[] => [
  ...workerRoutes(),
  qualificationListRoute(items),
  processesRoute(),
];

describe('CommonCodeScreen — 자격 조회 (C64·C75)', () => {
  it('작업자를 고르면 자격 목록 요청이 한 번 나가고 고르기 전에는 나가지 않는다', async () => {
    const { requests, user } = renderScreen(qualificationRoutes(), '?tab=worker');
    await screen.findByRole('button', { name: 'SYN-W-0001' });

    expect(requestsTo(requests, qualificationsPath(5001))).toHaveLength(0);
    expect(screen.getByText('작업자를 선택하세요.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '자격 및 인증' })).toBeNull();
    expect(screen.queryByRole('button', { name: '자격 추가' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'SYN-W-0001' }));
    await screen.findByText('SYN-CERT-01');

    expect(requestsTo(requests, qualificationsPath(5001))).toHaveLength(1);
    expect(screen.getByRole('region', { name: '자격 및 인증' })).toBeInTheDocument();
  });

  it('공정 이름을 조회 목록에서 찾아 표에 낸다', async () => {
    renderScreen(qualificationRoutes(), '?tab=worker&wkr=5001');

    expect(await screen.findByText('합성 공정 A')).toBeInTheDocument();
  });

  it('공정을 비운 자격은 「(전체 공정)」으로 표기한다', async () => {
    renderScreen(
      qualificationRoutes([{ ...savedQualifications[0], processId: null }]),
      '?tab=worker&wkr=5001',
    );

    expect(await screen.findByText('(전체 공정)')).toBeInTheDocument();
  });

  it('공정 선택지 조회가 실패하면 그 사실을 작업자 상세 제목 옆에 알린다', async () => {
    renderScreen(
      [
        ...workerRoutes(),
        qualificationListRoute(),
        {
          match: (request) => isGet(request, PROCESSES_PATH),
          respond: () => jsonResponse({ message: '' }, { status: 500 }),
        },
      ],
      '?tab=worker&wkr=5001',
    );

    const note = await screen.findByText(
      '선택 목록을 불러오지 못했습니다. 지금 저장된 값만 표시됩니다.',
    );
    expect(note.parentElement).toHaveTextContent('작업자 상세 정보');
    expect(within(qualificationPane()).queryByText(/선택 목록을/)).not.toBeInTheDocument();
  });

  it('자격이 0건이면 빈 상태를 낸다', async () => {
    renderScreen(qualificationRoutes([]), '?tab=worker&wkr=5001');

    expect(await screen.findByText('등록된 자격 및 인증이 없습니다')).toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 자격 편집과 저장 (C65~C68·C74)', () => {
  const replaceRoute = (respond: StubRoute['respond']): StubRoute => ({
    match: (request) =>
      request.method === 'PUT' && new URL(request.url).pathname === qualificationsPath(5001),
    respond,
  });

  const replacedResponse = {
    items: [
      { ...savedQualifications[0], workerQualificationId: 9001, certificateNo: 'SYN-CERT-77' },
    ],
  };

  const openEditDialog = async (user: ReturnType<typeof userEvent.setup>) => {
    await screen.findByText('SYN-CERT-01');
    await user.click(screen.getByRole('button', { name: /합성 공정 A 자격 수정/ }));
    return screen.getByRole('dialog');
  };

  it('창에서 확인해도 서버 요청이 나가지 않고 표에만 반영된다', async () => {
    const { requests, user } = renderScreen(qualificationRoutes(), '?tab=worker&wkr=5001');

    const dialog = await openEditDialog(user);
    const certificate = within(dialog).getByLabelText('인증번호');
    await user.clear(certificate);
    await user.type(certificate, 'SYN-CERT-77');
    await user.click(within(dialog).getByRole('button', { name: '확인' }));

    expect(await screen.findByText('SYN-CERT-77')).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(0);
  });

  it('창 안에 저장 안내 문구와 닫기(X)가 없다(사용자 지시 2026-11-25)', async () => {
    const { user } = renderScreen(qualificationRoutes(), '?tab=worker&wkr=5001');

    const dialog = await openEditDialog(user);

    expect(
      within(dialog).queryByText('확인한 뒤 「저장」을 눌러야 저장됩니다.'),
    ).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: '닫기' })).not.toBeInTheDocument();
  });

  it('창을 닫았다 다시 열면 지난 입력이 남지 않는다', async () => {
    const { user } = renderScreen(qualificationRoutes(), '?tab=worker&wkr=5001');

    const dialog = await openEditDialog(user);
    await user.clear(within(dialog).getByLabelText('인증번호'));
    await user.type(within(dialog).getByLabelText('인증번호'), 'SYN-CERT-77');
    await user.click(within(dialog).getByRole('button', { name: '취소' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /합성 공정 A 자격 수정/ }));
    expect(within(screen.getByRole('dialog')).getByLabelText('인증번호')).toHaveValue(
      'SYN-CERT-01',
    );
  });

  it('저장이 치환 경로로 실제로 나가고 목록 조회의 ETag를 If-Match로 되돌려 보낸다', async () => {
    const { requests, user } = renderScreen(
      [...qualificationRoutes(), replaceRoute(() => jsonResponse(replacedResponse))],
      '?tab=worker&wkr=5001',
    );

    const dialog = await openEditDialog(user);
    await user.clear(within(dialog).getByLabelText('인증번호'));
    await user.type(within(dialog).getByLabelText('인증번호'), 'SYN-CERT-77');
    await user.click(within(dialog).getByRole('button', { name: '확인' }));

    await user.click(within(qualificationPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });

    const sent = requests.find((request) => request.method === 'PUT');
    expect(sent?.url.pathname).toBe(qualificationsPath(5001));
    expect(sent?.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(sent?.headers.get('If-Match')).toBe('W/"9"');
  });

  it('목록 조회에 잠금 토큰이 없으면 자격 저장이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(
      [
        ...workerRoutes(),
        qualificationListRoute(savedQualifications, { withEtag: false }),
        processesRoute(),
        replaceRoute(() => jsonResponse(replacedResponse)),
      ],
      '?tab=worker&wkr=5001',
    );

    const dialog = await openEditDialog(user);
    await user.clear(within(dialog).getByLabelText('인증번호'));
    await user.type(within(dialog).getByLabelText('인증번호'), 'SYN-CERT-77');
    await user.click(within(dialog).getByRole('button', { name: '확인' }));

    await user.click(within(qualificationPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(0);
    });
    expect(
      await screen.findByText('최신 정보를 불러오는 중입니다. 잠시 뒤 다시 저장하세요.'),
    ).toBeInTheDocument();
  });

  it('요청 본문의 어느 항목에도 행 식별자와 작업자 번호가 없다', async () => {
    const { requests, user } = renderScreen(
      [...qualificationRoutes(), replaceRoute(() => jsonResponse(replacedResponse))],
      '?tab=worker&wkr=5001',
    );

    const dialog = await openEditDialog(user);
    await user.clear(within(dialog).getByLabelText('인증번호'));
    await user.type(within(dialog).getByLabelText('인증번호'), 'SYN-CERT-77');
    await user.click(within(dialog).getByRole('button', { name: '확인' }));
    await user.click(within(qualificationPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });

    const body = JSON.parse(requests.find((request) => request.method === 'PUT')?.body ?? '{}') as {
      qualifications: Record<string, unknown>[];
    };

    expect(body.qualifications).toHaveLength(1);
    for (const item of body.qualifications) {
      expect('workerQualificationId' in item).toBe(false);
      expect('workerId' in item).toBe(false);
    }
  });

  it('기존 행의 인증자가 서버가 준 값 그대로 실린다', async () => {
    const { requests, user } = renderScreen(
      [...qualificationRoutes(), replaceRoute(() => jsonResponse(replacedResponse))],
      '?tab=worker&wkr=5001',
    );

    const dialog = await openEditDialog(user);
    await user.clear(within(dialog).getByLabelText('인증번호'));
    await user.type(within(dialog).getByLabelText('인증번호'), 'SYN-CERT-77');
    await user.click(within(dialog).getByRole('button', { name: '확인' }));
    await user.click(within(qualificationPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });

    const body = JSON.parse(requests.find((request) => request.method === 'PUT')?.body ?? '{}') as {
      qualifications: Record<string, unknown>[];
    };

    expect(body.qualifications[0]?.certifiedBy).toBe(7001);
  });

  it('새로 더한 행에는 인증자 키 자체가 없다', async () => {
    const { requests, user } = renderScreen(
      [...qualificationRoutes([]), replaceRoute(() => jsonResponse({ items: [] }))],
      '?tab=worker&wkr=5001',
    );
    await screen.findByText('등록된 자격 및 인증이 없습니다');

    await user.click(within(qualificationPane()).getByRole('button', { name: '자격 추가' }));

    const dialog = screen.getByRole('dialog');
    await pickDate(user, within(dialog).getByLabelText('유효 시작'), '2026-08-01');
    await user.click(within(dialog).getByRole('button', { name: '확인' }));

    await user.click(within(qualificationPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });

    const body = JSON.parse(requests.find((request) => request.method === 'PUT')?.body ?? '{}') as {
      qualifications: Record<string, unknown>[];
    };

    expect('certifiedBy' in (body.qualifications[0] ?? {})).toBe(false);
  });

  it('저장에 성공하면 서버가 돌려준 값이 정본이 된다', async () => {
    let current: unknown[] = savedQualifications;

    const { user } = renderScreen(
      [
        ...workerRoutes(),
        processesRoute(),
        {
          match: (request) => isGet(request, qualificationsPath(5001)),
          respond: () => jsonResponse({ items: current }, { headers: { ETag: 'W/"9"' } }),
        },
        replaceRoute(() => {
          current = replacedResponse.items;
          return jsonResponse(replacedResponse);
        }),
      ],
      '?tab=worker&wkr=5001',
    );

    const dialog = await openEditDialog(user);
    await user.clear(within(dialog).getByLabelText('인증번호'));
    await user.type(within(dialog).getByLabelText('인증번호'), 'SYN-CERT-99');
    await user.click(within(dialog).getByRole('button', { name: '확인' }));
    await user.click(within(qualificationPane()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('SYN-CERT-77')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('SYN-CERT-99')).not.toBeInTheDocument();
    });
  });

  it('저장에 성공하면 재조회가 도착하기 전에도 표가 저장 전 값으로 되돌아가지 않는다', async () => {
    let listCalls = 0;

    const { user } = renderScreen(
      [
        ...workerRoutes(),
        processesRoute(),
        {
          match: (request) => isGet(request, qualificationsPath(5001)),
          respond: () => {
            listCalls += 1;

            return listCalls === 1
              ? jsonResponse({ items: savedQualifications }, { headers: { ETag: 'W/"9"' } })
              : neverFinishingResponse();
          },
        },
        replaceRoute(() => jsonResponse(replacedResponse)),
      ],
      '?tab=worker&wkr=5001',
    );

    const dialog = await openEditDialog(user);
    await user.clear(within(dialog).getByLabelText('인증번호'));
    await user.type(within(dialog).getByLabelText('인증번호'), 'SYN-CERT-99');
    await user.click(within(dialog).getByRole('button', { name: '확인' }));
    await user.click(within(qualificationPane()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('SYN-CERT-77')).toBeInTheDocument();
    expect(screen.queryByText('SYN-CERT-01')).not.toBeInTheDocument();
    expect(screen.queryByText('SYN-CERT-99')).not.toBeInTheDocument();
  });

  it('서버가 저장 전과 같은 값을 돌려주면 사용자가 고친 초안이 남지 않는다', async () => {
    const { user } = renderScreen(
      [...qualificationRoutes(), replaceRoute(() => jsonResponse({ items: savedQualifications }))],
      '?tab=worker&wkr=5001',
    );

    const dialog = await openEditDialog(user);
    await user.clear(within(dialog).getByLabelText('인증번호'));
    await user.type(within(dialog).getByLabelText('인증번호'), 'SYN-CERT-99');
    await user.click(within(dialog).getByRole('button', { name: '확인' }));
    await screen.findByText('SYN-CERT-99');

    await user.click(within(qualificationPane()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('SYN-CERT-01')).toBeInTheDocument();
    });
    expect(screen.queryByText('SYN-CERT-99')).not.toBeInTheDocument();
  });

  it('행을 지우고 저장하면 그 행이 본문에서 빠진다', async () => {
    const { requests, user } = renderScreen(
      [...qualificationRoutes(), replaceRoute(() => jsonResponse({ items: [] }))],
      '?tab=worker&wkr=5001',
    );
    await screen.findByText('SYN-CERT-01');

    await user.click(screen.getByRole('button', { name: /합성 공정 A 자격 삭제/ }));
    await user.click(within(qualificationPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });

    const body = JSON.parse(requests.find((request) => request.method === 'PUT')?.body ?? '{}') as {
      qualifications: unknown[];
    };

    expect(body.qualifications).toHaveLength(0);
  });

  it('서버가 준 목록에 이미 겹친 짝이 있으면 저장이 비활성이고 사유가 붙는다', async () => {
    renderScreen(
      qualificationRoutes([
        { ...savedQualifications[0], workerQualificationId: 8001, processId: null },
        { ...savedQualifications[0], workerQualificationId: 8002, processId: null },
      ]),
      '?tab=worker&wkr=5001',
    );

    await screen.findAllByText('(전체 공정)');

    expect(within(qualificationPane()).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('저장에 실패하면 배너에 사유가 나온다', async () => {
    const { user } = renderScreen(
      [
        ...qualificationRoutes(),
        replaceRoute(() =>
          jsonResponse(
            {
              message: '',
              errors: [{ scope: 'screen', code: 'UNIQUE', message: '이미 있는 자격입니다.' }],
            },
            { status: 400 },
          ),
        ),
      ],
      '?tab=worker&wkr=5001',
    );

    const dialog = await openEditDialog(user);
    await user.clear(within(dialog).getByLabelText('인증번호'));
    await user.type(within(dialog).getByLabelText('인증번호'), 'SYN-CERT-77');
    await user.click(within(dialog).getByRole('button', { name: '확인' }));
    await user.click(within(qualificationPane()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('이미 있는 자격입니다.')).toBeInTheDocument();
  });

  it('저장에 실패한 뒤 조건을 바꿨다 돌아오면 지난 실패 배너가 남지 않는다', async () => {
    const { history, user } = renderScreen(
      [
        ...qualificationRoutes(),
        replaceRoute(() =>
          jsonResponse(
            {
              message: '',
              errors: [{ scope: 'screen', code: 'UNIQUE', message: '이미 있는 자격입니다.' }],
            },
            { status: 400 },
          ),
        ),
      ],
      '?tab=worker&wkr=5001',
    );

    const dialog = await openEditDialog(user);
    await user.clear(within(dialog).getByLabelText('인증번호'));
    await user.type(within(dialog).getByLabelText('인증번호'), 'SYN-CERT-77');
    await user.click(within(dialog).getByRole('button', { name: '확인' }));
    await user.click(within(qualificationPane()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('이미 있는 자격입니다.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('작업자 검색'), 'SYN');
    await user.click(within(filterPane()).getByRole('button', { name: '조회' }));
    await confirmDiscardSwitch(user);
    expect(history.search()).toBe('?tab=worker&q=SYN');

    history.back();
    expect(history.search()).toBe('?tab=worker&wkr=5001');

    await screen.findByText('SYN-CERT-01');
    expect(screen.queryByText('이미 있는 자격입니다.')).not.toBeInTheDocument();
  });

  it('다른 작업자를 고르면 편집 중이던 초안이 비워진다', async () => {
    const { user } = renderScreen(
      [
        ...qualificationRoutes(),
        workerDetailRoute(5002),
        {
          match: (request) => isGet(request, qualificationsPath(5002)),
          respond: () => jsonResponse({ items: [] }, { headers: { ETag: 'W/"9"' } }),
        },
      ],
      '?tab=worker&wkr=5001',
    );

    const dialog = await openEditDialog(user);
    await user.clear(within(dialog).getByLabelText('인증번호'));
    await user.type(within(dialog).getByLabelText('인증번호'), 'SYN-CERT-77');
    await user.click(within(dialog).getByRole('button', { name: '확인' }));
    await screen.findByText('SYN-CERT-77');

    await user.click(screen.getByRole('button', { name: 'SYN-W-0002' }));
    await confirmDiscardSwitch(user);

    expect(await screen.findByText('등록된 자격 및 인증이 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('SYN-CERT-77')).not.toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 나가는 중인 자격 저장의 매임과 잠금 (G-30)', () => {
  const otherWorkerQualifications = [
    {
      ...savedQualifications[0],
      workerQualificationId: 8002,
      workerId: 5002,
      certificateNo: 'SYN-CERT-02',
    },
  ];

  const twoWorkerRoutes = (): StubRoute[] => [
    ...qualificationRoutes(),
    workerDetailRoute(5002),
    {
      match: (request) => isGet(request, qualificationsPath(5002)),
      respond: () =>
        jsonResponse({ items: otherWorkerQualifications }, { headers: { ETag: 'W/"9"' } }),
    },
  ];

  const replaceRoute = (workerId: number, respond: StubRoute['respond']): StubRoute => ({
    match: (request) =>
      request.method === 'PUT' && new URL(request.url).pathname === qualificationsPath(workerId),
    respond,
  });

  const qualificationSaveButton = (): HTMLElement =>
    within(qualificationPane()).getByRole('button', { name: '저장' });

  const startSaveOnFirstWorker = async (user: ReturnType<typeof userEvent.setup>) => {
    await screen.findByText('SYN-CERT-01');
    await user.click(screen.getByRole('button', { name: /합성 공정 A 자격 삭제/ }));
    await user.click(qualificationSaveButton());
  };

  const selectSecondWorker = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: 'SYN-W-0002' }));
    await screen.findByText('SYN-CERT-02');
  };

  it('저장이 나가는 중에 옮겨 간 작업자는 진행 표시 없이 사유와 함께 잠긴다', async () => {
    const { user } = renderScreen(
      [...twoWorkerRoutes(), replaceRoute(5001, neverFinishingResponse)],
      '?tab=worker&wkr=5001',
    );

    await startSaveOnFirstWorker(user);
    await waitFor(() => {
      expect(qualificationSaveButton()).toBeDisabled();
    });

    await selectSecondWorker(user);

    const pane = qualificationPane();
    const save = qualificationSaveButton();

    expect(save).toBeDisabled();
    expect(within(pane).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(save).not.toHaveAttribute('aria-busy', 'true');
  });

  it('저장이 뒤늦게 실패해도 그사이 옮겨 간 작업자에 배너가 서지 않는다', async () => {
    const deferred = deferredJsonResponse(400);

    const { user } = renderScreen(
      [...twoWorkerRoutes(), replaceRoute(5001, () => deferred.response)],
      '?tab=worker&wkr=5001',
    );

    await startSaveOnFirstWorker(user);
    await selectSecondWorker(user);

    expect(within(qualificationPane()).getByRole('button', { name: '저장' })).toBeDisabled();

    await act(async () => {
      deferred.release({
        message: '',
        errors: [{ scope: 'screen', code: 'UNIQUE', message: '이미 있는 자격입니다.' }],
      });
    });

    await waitFor(() => {
      expect(within(qualificationPane()).getByRole('button', { name: '자격 추가' })).toBeEnabled();
    });
    expect(
      within(qualificationPane()).queryByText('이미 있는 자격입니다.'),
    ).not.toBeInTheDocument();
  });

  it('저장이 나가는 중에 작업자를 옮겨도 그 저장의 되먹임이 끊기지 않는다', async () => {
    const deferred = deferredJsonResponse(200);

    const { requests, user } = renderScreen(
      [...twoWorkerRoutes(), replaceRoute(5001, () => deferred.response)],
      '?tab=worker&wkr=5001',
    );

    await startSaveOnFirstWorker(user);
    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });

    await selectSecondWorker(user);

    await act(async () => {
      deferred.release({ items: [] });
    });

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
  });

  it('저장이 나가는 중에 작업자를 옮겨도 그 응답이 옮겨 간 작업자의 표를 덮지 않는다', async () => {
    const deferred = deferredJsonResponse(200);
    let otherListCalls = 0;

    const { requests, user } = renderScreen(
      [
        ...qualificationRoutes(),
        workerDetailRoute(5002),
        {
          match: (request) => isGet(request, qualificationsPath(5002)),
          respond: () => {
            otherListCalls += 1;

            return otherListCalls === 1
              ? jsonResponse({ items: otherWorkerQualifications }, { headers: { ETag: 'W/"9"' } })
              : neverFinishingResponse();
          },
        },
        replaceRoute(5001, () => deferred.response),
      ],
      '?tab=worker&wkr=5001',
    );

    await startSaveOnFirstWorker(user);
    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });

    await selectSecondWorker(user);

    await act(async () => {
      deferred.release({ items: [] });
    });

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    expect(within(qualificationPane()).getByText('SYN-CERT-02')).toBeInTheDocument();
    expect(
      within(qualificationPane()).queryByText('등록된 자격 및 인증이 없습니다'),
    ).not.toBeInTheDocument();
  });

  it('남의 저장이 나가는 중에는 옮겨 간 작업자의 저장이 시작되지 않는다', async () => {
    const { requests, user } = renderScreen(
      [
        ...twoWorkerRoutes(),
        replaceRoute(5001, neverFinishingResponse),
        replaceRoute(5002, neverFinishingResponse),
      ],
      '?tab=worker&wkr=5001',
    );

    await startSaveOnFirstWorker(user);
    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    });

    await selectSecondWorker(user);
    await user.click(screen.getByRole('button', { name: /합성 공정 A 자격 삭제/ }));
    await user.click(qualificationSaveButton());

    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
    expect(within(qualificationPane()).getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('저장이 나가는 중에는 자격 구획의 다섯 컨트롤이 모두 잠긴다', async () => {
    const { user } = renderScreen(
      [...qualificationRoutes(), replaceRoute(5001, neverFinishingResponse)],
      '?tab=worker&wkr=5001',
    );

    await screen.findByText('SYN-CERT-01');
    await user.click(screen.getByRole('button', { name: /합성 공정 A 자격 수정/ }));

    const dialog = screen.getByRole('dialog');
    await user.clear(within(dialog).getByLabelText('인증번호'));
    await user.type(within(dialog).getByLabelText('인증번호'), 'SYN-CERT-77');
    await user.click(within(dialog).getByRole('button', { name: '확인' }));
    await user.click(qualificationSaveButton());

    const pane = qualificationPane();

    await waitFor(() => {
      expect(within(pane).getByRole('button', { name: '자격 추가' })).toBeDisabled();
    });
    expect(within(pane).getByRole('button', { name: /합성 공정 A 자격 수정/ })).toBeDisabled();
    expect(within(pane).getByRole('button', { name: /합성 공정 A 자격 삭제/ })).toBeDisabled();
    expect(within(pane).getByRole('button', { name: '취소' })).toBeDisabled();
    expect(qualificationSaveButton()).toBeDisabled();
  });
});

describe('CommonCodeScreen — 탭마다 자기 선택 축 키를 쓴다', () => {
  it('작업자 탭에서 부서를 골라 조회하면 dept로 실리고 요청에도 실린다', async () => {
    const { requests, history, user } = renderScreen(workerRoutes(), '?tab=worker');
    await screen.findByRole('button', { name: 'SYN-W-0001' });

    await user.click(within(filterPane()).getByLabelText('부서 선택'));
    await user.click(screen.getByRole('option', { name: /SYN-DEPT-01/ }));
    await user.click(within(filterPane()).getByRole('button', { name: '조회' }));

    expect(history.search()).toContain('dept=3001');
    expect(history.search()).not.toContain('bu=');

    await waitFor(() => {
      expect(workerRequests(requests).at(-1)?.url.searchParams.get('departmentId')).toBe('3001');
    });
  });

  it('조직 탭에서 사업부를 골라 조회하면 bu로 실리고 요청에도 실린다', async () => {
    const { requests, history, user } = renderScreen(orgRoutes(), '?tab=org');
    await screen.findByRole('button', { name: 'SYN-DEPT-01' });

    await user.click(within(filterPane()).getByLabelText('사업부 선택'));
    await user.click(screen.getByRole('option', { name: /SYN-BU-01/ }));
    await user.click(within(filterPane()).getByRole('button', { name: '조회' }));

    expect(history.search()).toContain('bu=4001');
    expect(history.search()).not.toContain('dept=');

    await waitFor(() => {
      expect(departmentRequests(requests).at(-1)?.url.searchParams.get('businessUnitId')).toBe(
        '4001',
      );
    });
  });
});

const PARTNERS_PATH = '/mdm/partners';

const partnerRolesPath = (partnerId: number): string =>
  `${PARTNERS_PATH}/${String(partnerId)}/roles`;

const partnerListRoute = (
  items = partnerFixtures,
  pageMeta: PageStub = { page: 1, size: 50, total: partnerFixtures.length },
): StubRoute => ({
  match: (request) => isGet(request, PARTNERS_PATH),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

const partnerDetailPath = (partnerId: number): string => `${PARTNERS_PATH}/${String(partnerId)}`;

const outsideListPartner: Partner = {
  partnerId: 9999,
  partnerCode: 'SAMPLE-PTNR-Z',
  partnerName: '샘플 거래처 지',
  countryCode: 'SAMPLE-CTRY',
  erpPartnerCode: 'SAMPLE-ERP-Z',
  isActive: true,
};

const partnerDetailRoute = (partnerId = 9001, partner?: Partner): StubRoute => ({
  match: (request) => isGet(request, partnerDetailPath(partnerId)),
  respond: () => {
    const found = partner ?? partnerFixtures.find((row) => row.partnerId === partnerId);

    if (found === undefined) {
      throw new Error(`거래처 ${String(partnerId)} 픽스처가 없습니다 — 기본 정보를 넘기세요.`);
    }

    return jsonResponse(found);
  },
});

const ROLES_ETAG = '"7"';

const ROLES_ETAG_AFTER_RELOAD = '"8"';

const rolesResponse = (roles: unknown): Response =>
  jsonResponse(roles, { headers: { ETag: ROLES_ETAG } });

const partnerRolesRoute = (partnerId = 9001, roles = partnerRoleFixtures): StubRoute => ({
  match: (request) => isGet(request, partnerRolesPath(partnerId)),
  respond: () => rolesResponse(roles),
});

const partnerRolesRouteWithoutEtag = (
  partnerId = 9001,
  roles: PartnerRoleRow[] = vocabularyRoleFixtures,
): StubRoute => ({
  match: (request) => isGet(request, partnerRolesPath(partnerId)),
  respond: () => jsonResponse(roles),
});

const partnerRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, PARTNERS_PATH);

const partnerDetailRequests = (requests: RecordedRequest[], partnerId = 9001): RecordedRequest[] =>
  requestsTo(requests, partnerDetailPath(partnerId));

const roleGetRequests = (requests: RecordedRequest[], partnerId = 9001): RecordedRequest[] =>
  requests.filter(
    (request) => request.method === 'GET' && request.url.pathname === partnerRolesPath(partnerId),
  );

const partnerPane = (): HTMLElement => screen.getByRole('region', { name: '거래처' });

const partnerRolePane = (): HTMLElement => screen.getByRole('region', { name: '거래처 역할' });

const factValue = (pane: HTMLElement, label: string): HTMLElement => {
  const term = within(pane).getByText(label, { selector: 'dt' });
  const value = term.nextElementSibling;
  if (!(value instanceof HTMLElement) || value.tagName !== 'DD')
    throw new Error(`${label} 값 없음`);
  return value;
};

const partnerRoutes = (): StubRoute[] => [
  partnerListRoute(),
  partnerDetailRoute(),
  partnerRolesRoute(),
];

describe('CommonCodeScreen — 거래처 목록 조회 (C14·C16)', () => {
  it('거래처 탭에 들어오면 목록 요청이 한 번 나가고 조건이 없으면 쿼리도 없다', async () => {
    const { requests } = renderScreen(partnerRoutes(), '?tab=partner');

    expect(await screen.findByRole('button', { name: 'SAMPLE-PTNR-A' })).toBeInTheDocument();
    expect(partnerRequests(requests)).toHaveLength(1);
    expect(partnerRequests(requests)[0]?.url.search).toBe('');
  });

  it('걸린 조건만 요청 쿼리에 실린다', async () => {
    const { requests } = renderScreen(partnerRoutes(), '?tab=partner&q=SAMPLE&inactive=1&page=2');
    await screen.findByRole('button', { name: 'SAMPLE-PTNR-A' });

    const sent = partnerRequests(requests)[0];
    expect(sent?.url.searchParams.get('q')).toBe('SAMPLE');
    expect(sent?.url.searchParams.get('includeInactive')).toBe('true');
    expect(sent?.url.searchParams.get('page')).toBe('2');
  });

  it('역할 코드를 목록 쿼리에 싣지 않는다', async () => {
    const { requests } = renderScreen(partnerRoutes(), '?tab=partner&q=SAMPLE');
    await screen.findByRole('button', { name: 'SAMPLE-PTNR-A' });

    expect(partnerRequests(requests)[0]?.url.searchParams.has('roleTypeCode')).toBe(false);
  });

  it('다른 탭의 목록을 함께 조회하지 않는다', async () => {
    const { requests } = renderScreen(partnerRoutes(), '?tab=partner');
    await screen.findByRole('button', { name: 'SAMPLE-PTNR-A' });

    expect(codeGroupRequests(requests)).toHaveLength(0);
    expect(departmentRequests(requests)).toHaveLength(0);
    expect(workerRequests(requests)).toHaveLength(0);
  });

  it('다른 탭에 있는 동안에는 거래처를 조회하지 않는다', async () => {
    const { requests } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute()],
      '?q=SYN&grp=1001&ptn=9001',
    );
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    expect(partnerRequests(requests)).toHaveLength(0);
    expect(partnerDetailRequests(requests)).toHaveLength(0);
    expect(requestsTo(requests, partnerRolesPath(9001))).toHaveLength(0);
  });

  it('거래처 목록 조회에 실패하면 배너를 내고 빈 상태를 함께 내지 않는다', async () => {
    renderScreen(
      [
        {
          match: (request) => isGet(request, PARTNERS_PATH),
          respond: () => jsonResponse({ message: '' }, { status: 500 }),
        },
      ],
      '?tab=partner',
    );

    expect(await screen.findByText('목록을 불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByText('등록된 거래처가 없습니다')).not.toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 거래처 선택과 역할 읽기 (C15·C17·C19·C20)', () => {
  it('거래처를 고르면 상세와 역할 요청이 한 번씩 나가고 주소에 ptn이 붙는다', async () => {
    const { requests, history, user } = renderScreen(partnerRoutes(), '?tab=partner');
    await screen.findByRole('button', { name: 'SAMPLE-PTNR-A' });

    expect(requestsTo(requests, partnerRolesPath(9001))).toHaveLength(0);
    expect(partnerDetailRequests(requests)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'SAMPLE-PTNR-A' }));
    await screen.findByText('고객사');

    expect(requestsTo(requests, partnerRolesPath(9001))).toHaveLength(1);
    expect(partnerDetailRequests(requests)).toHaveLength(1);
    expect(history.search()).toBe('?tab=partner&ptn=9001');
    expect(screen.getByRole('button', { name: 'SAMPLE-PTNR-A' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('주소로 바로 들어와도 고른 거래처의 역할이 선다', async () => {
    const { requests } = renderScreen(partnerRoutes(), '?tab=partner&ptn=9001');

    expect(await screen.findByText('고객사')).toBeInTheDocument();
    expect(requestsTo(requests, partnerRolesPath(9001))).toHaveLength(1);
  });

  it('고른 거래처의 기본 정보가 값 표기와 사유로 선다', async () => {
    renderScreen(partnerRoutes(), '?tab=partner&ptn=9001');

    const pane = await screen.findByRole('region', { name: '거래처 상세 정보' });

    expect(factValue(pane, '거래처코드')).toHaveTextContent('SAMPLE-PTNR-A');
    expect(within(pane).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(pane).queryAllByRole('button')).toHaveLength(0);
    expect(within(pane).queryByText(/ERP에서 받은 정보라/)).toBeNull();
    expect(within(pane).getByRole('heading', { name: '거래처 상세 정보' })).toBeInTheDocument();
  });

  it('고르기 전에는 무엇이 채워지는지 안내한다', async () => {
    renderScreen(partnerRoutes(), '?tab=partner');
    await screen.findByRole('button', { name: 'SAMPLE-PTNR-A' });

    expect(screen.getByText('거래처를 선택하세요.')).toBeInTheDocument();
  });

  it('목록에 없는 거래처를 주소가 가리켜도 기본 정보와 역할이 선다', async () => {
    renderScreen(
      [
        partnerListRoute(),
        partnerDetailRoute(9999, outsideListPartner),
        partnerRolesRoute(9999, vocabularyRoleFixtures),
      ],
      '?tab=partner&ptn=9999',
    );

    const pane = await screen.findByRole('region', { name: '거래처 상세 정보' });

    expect(factValue(pane, '거래처코드')).toHaveTextContent('SAMPLE-PTNR-Z');
    expect(await screen.findByText('고객사')).toBeInTheDocument();
  });

  it('목록 조회가 실패해도 고른 거래처의 기본 정보와 역할이 선다', async () => {
    renderScreen(
      [
        {
          match: (request) => isGet(request, PARTNERS_PATH),
          respond: () => jsonResponse({ message: '' }, { status: 500 }),
        },
        partnerDetailRoute(),
        partnerRolesRoute(),
      ],
      '?tab=partner&ptn=9001',
    );

    const pane = await screen.findByRole('region', { name: '거래처 상세 정보' });

    expect(factValue(pane, '거래처코드')).toHaveTextContent('SAMPLE-PTNR-A');
    expect(await screen.findByText('고객사')).toBeInTheDocument();
    expect(within(partnerPane()).getByText('목록을 불러오지 못했습니다')).toBeInTheDocument();
  });

  it('상세를 불러오는 동안 진행 안내가 선다', () => {
    renderScreen(partnerRoutes(), '?tab=partner&ptn=9001');

    expect(
      within(partnerRolePane()).getByRole('status', { name: '거래처 정보를 불러오는 중' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '거래처 상세 정보' })).not.toBeInTheDocument();
  });

  it('상세 조회에 실패하면 재시도 배너가 서고 없는 거래처로 말하지 않는다', async () => {
    renderScreen(
      [
        partnerListRoute(),
        {
          match: (request) => isGet(request, partnerDetailPath(9001)),
          respond: () => jsonResponse({ message: '' }, { status: 500 }),
        },
        partnerRolesRoute(),
      ],
      '?tab=partner&ptn=9001',
    );

    const pane = await screen.findByRole('region', { name: '거래처 역할' });

    await waitFor(() => {
      expect(within(pane).getByText('목록을 불러오지 못했습니다')).toBeInTheDocument();
    });
    expect(within(pane).getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(screen.queryByText('선택한 거래처를 찾을 수 없습니다')).not.toBeInTheDocument();
  });

  it('없는 거래처를 주소가 가리키면 안내만 내고 주소는 그대로 둔다', async () => {
    const { history } = renderScreen(
      [
        partnerListRoute(),
        {
          match: (request) => isGet(request, partnerDetailPath(9999)),
          respond: () => jsonResponse({ message: '' }, { status: 404 }),
        },
        partnerRolesRoute(9999, []),
      ],
      '?tab=partner&ptn=9999',
    );

    expect(await screen.findByText('선택한 거래처를 찾을 수 없습니다')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
    expect(history.search()).toBe('?tab=partner&ptn=9999');
  });

  it('어휘 밖 역할이 표식과 함께 보인다', async () => {
    renderScreen(partnerRoutes(), '?tab=partner&ptn=9001');
    await screen.findByText('고객사');

    const pane = partnerRolePane();
    expect(within(pane).getByText('샘플 역할 엑스')).toBeInTheDocument();
    expect(within(pane).getByText('알 수 없는 역할')).toBeInTheDocument();
  });

  it('역할 조회에 실패하면 배너를 내고 빈 상태를 함께 내지 않는다', async () => {
    renderScreen(
      [
        partnerListRoute(),
        partnerDetailRoute(),
        {
          match: (request) => isGet(request, partnerRolesPath(9001)),
          respond: () => jsonResponse({ message: '' }, { status: 500 }),
        },
      ],
      '?tab=partner&ptn=9001',
    );

    expect(await screen.findByRole('region', { name: '거래처 상세 정보' })).toBeInTheDocument();
    expect(await screen.findByText('목록을 불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByText('지정된 역할이 없습니다')).not.toBeInTheDocument();
  });

  it('역할이 하나도 없으면 없다고 낸다', async () => {
    renderScreen(
      [partnerListRoute(), partnerDetailRoute(), partnerRolesRoute(9001, [])],
      '?tab=partner&ptn=9001',
    );

    expect(await screen.findByText('지정된 역할이 없습니다')).toBeInTheDocument();
  });

  it('거래처를 고르기만 하면 쓰기 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(
      [
        partnerListRoute(),
        partnerDetailRoute(),
        partnerDetailRoute(9002),
        partnerRolesRoute(),
        partnerRolesRoute(9002, []),
      ],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(screen.getByRole('button', { name: 'SAMPLE-PTNR-B' }));
    await screen.findByText('지정된 역할이 없습니다');

    const writes = requests.filter(
      (request) => request.url.pathname.startsWith(PARTNERS_PATH) && request.method !== 'GET',
    );

    expect(writes).toHaveLength(0);
  });
});

describe('CommonCodeScreen — 거래처 조건과 탭 전환 (C11·C15)', () => {
  it('조건을 바꾸면 선택이 주소에서 사라진다', async () => {
    const { history, user } = renderScreen(partnerRoutes(), '?tab=partner&ptn=9001');
    await screen.findByText('고객사');

    await user.click(within(filterPane()).getByRole('checkbox', { name: '미사용 포함' }));

    expect(history.search()).toBe('?tab=partner&inactive=1');
  });

  it('쪽을 옮기면 선택이 주소에서 사라진다', async () => {
    const { history, user } = renderScreen(
      [
        partnerListRoute(partnerFixtures, { page: 1, size: 2, total: 9 }),
        partnerDetailRoute(),
        partnerRolesRoute(),
      ],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(within(partnerPane()).getByRole('button', { name: '다음' }));

    expect(history.search()).toBe('?tab=partner&page=2');
  });

  it('거래처 탭으로 바꾸면 이전 탭의 조건·선택이 사라진다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), codeGroupDetailRoute(), codeValueListRoute(), ...partnerRoutes()],
      '?q=SYN&inactive=1&page=2&grp=1001',
    );
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    await user.click(screen.getByRole('tab', { name: '거래처 역할' }));

    expect(history.search()).toBe('?tab=partner');
    expect(await screen.findByRole('button', { name: 'SAMPLE-PTNR-A' })).toBeInTheDocument();
  });

  it('거래처 탭에서 다른 탭으로 바꾸면 거래처 조건·선택이 사라진다', async () => {
    const { history, user } = renderScreen(
      [codeGroupListRoute(), ...partnerRoutes()],
      '?tab=partner&q=SAMPLE&inactive=1&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(screen.getByRole('tab', { name: '공통코드' }));

    expect(history.search()).toBe('?tab=code');
    expect(await screen.findByRole('button', { name: 'SYN-GRP-01' })).toBeInTheDocument();
  });

  it('거래처 탭으로 바꾼 뒤 뒤로가기 한 번이면 직전 주소로 돌아간다', async () => {
    const { history, user } = renderScreen([codeGroupListRoute(), ...partnerRoutes()], '?q=SYN');
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    const before = history.search();

    await user.click(screen.getByRole('tab', { name: '거래처 역할' }));
    await screen.findByRole('button', { name: 'SAMPLE-PTNR-A' });

    history.back();
    expect(history.search()).toBe(before);
  });
});

const UNKNOWN_ROLE_CODE = 'SAMPLE-ROLE-X';

const UNKNOWN_ROLE_LABEL = '샘플 역할 엑스 알 수 없는 역할';

const roleCheckbox = (name: string): HTMLElement =>
  within(partnerRolePane()).getByRole('checkbox', { name });

const partnerSaveButton = (): HTMLElement =>
  within(partnerRolePane()).getByRole('button', { name: '저장' });

const rolesReplaceRoute = (respond: StubRoute['respond'], partnerId = 9001): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' && new URL(request.url).pathname === partnerRolesPath(partnerId),
  respond,
});

const vocabularyRoleFixtures = partnerRoleFixtures.filter(
  (role) => role.roleTypeCode !== UNKNOWN_ROLE_CODE,
);

const vocabularyPartnerRoutes = (): StubRoute[] => [
  partnerListRoute(),
  partnerDetailRoute(),
  partnerRolesRoute(9001, vocabularyRoleFixtures),
];

const replacedRoles = [
  { roleTypeCode: UNKNOWN_ROLE_CODE, roleTypeName: '샘플 역할 엑스' },
  { roleTypeCode: PARTNER_ROLE_CODES.disposal, roleTypeName: '폐기처리' },
];

const putRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter((request) => request.method === 'PUT');

const sentRoleCodes = (requests: RecordedRequest[]): unknown => {
  const body = JSON.parse(putRequests(requests)[0]?.body ?? '{}') as { roleTypeCodes?: unknown };

  return body.roleTypeCodes;
};

describe('CommonCodeScreen — 역할 체크와 저장 (C24·C29·C30)', () => {
  it('체크를 바꾸기 전에는 저장이 잠겨 있고 바꾸면 열린다', async () => {
    const { user } = renderScreen(partnerRoutes(), '?tab=partner&ptn=9001');
    await screen.findByText('고객사');

    expect(partnerSaveButton()).toBeDisabled();

    await user.click(roleCheckbox('공급사'));

    expect(partnerSaveButton()).toBeEnabled();
  });

  it('체크를 껐다 다시 켜면 저장이 다시 잠긴다', async () => {
    const { user } = renderScreen(partnerRoutes(), '?tab=partner&ptn=9001');
    await screen.findByText('고객사');

    await user.click(roleCheckbox('고객사'));
    expect(partnerSaveButton()).toBeEnabled();

    await user.click(roleCheckbox('고객사'));
    expect(partnerSaveButton()).toBeDisabled();
  });

  it('취소를 누르면 체크가 서버 상태로 되돌아가고 저장이 다시 잠긴다', async () => {
    const { user } = renderScreen(partnerRoutes(), '?tab=partner&ptn=9001');
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(within(partnerRolePane()).getByRole('button', { name: '취소' }));

    expect(roleCheckbox('공급사')).not.toBeChecked();
    expect(partnerSaveButton()).toBeDisabled();
  });

  it('추가만 하는 저장은 확인 창 없이 치환 경로로 나가고 If-Match를 싣는다', async () => {
    const { requests, user } = renderScreen(
      [...vocabularyPartnerRoutes(), rolesReplaceRoute(() => jsonResponse(replacedRoles))],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(putRequests(requests)).toHaveLength(1);
    });

    const sent = putRequests(requests)[0];
    expect(sent?.url.pathname).toBe(partnerRolesPath(9001));
    expect(sent?.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(sent?.headers.get('If-Match')).toBe(ROLES_ETAG);
  });

  it('재조회가 새 토큰을 주면 다음 저장이 그 새 값을 싣는다', async () => {
    let roleCalls = 0;

    const { requests, user } = renderScreen(
      [
        partnerListRoute(),
        partnerDetailRoute(),
        {
          match: (request) => isGet(request, partnerRolesPath(9001)),
          respond: () => {
            roleCalls += 1;

            return jsonResponse(vocabularyRoleFixtures, {
              headers: { ETag: roleCalls === 1 ? ROLES_ETAG : ROLES_ETAG_AFTER_RELOAD },
            });
          },
        },
        rolesReplaceRoute(() => jsonResponse(vocabularyRoleFixtures)),
      ],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    await waitFor(() => {
      expect(putRequests(requests)).toHaveLength(1);
    });
    expect(putRequests(requests)[0]?.headers.get('If-Match')).toBe(ROLES_ETAG);

    await waitFor(() => {
      expect(roleGetRequests(requests)).toHaveLength(2);
    });
    await waitFor(() => {
      expect(partnerSaveButton()).toBeDisabled();
    });

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    await waitFor(() => {
      expect(putRequests(requests)).toHaveLength(2);
    });
    expect(putRequests(requests)[1]?.headers.get('If-Match')).toBe(ROLES_ETAG_AFTER_RELOAD);
  });

  it('잠금 토큰을 못 얻으면 저장이 요청을 만들지 않고 사실대로 안내한다', async () => {
    const { requests, user } = renderScreen(
      [
        partnerListRoute(),
        partnerDetailRoute(),
        partnerRolesRouteWithoutEtag(),
        rolesReplaceRoute(() => jsonResponse(replacedRoles)),
      ],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    const notice = await within(partnerRolePane()).findByText(
      messages.commonCode.partnerRole.saveTokenUnavailable,
    );

    expect(notice).toBeInTheDocument();
    expect(notice).toHaveTextContent('담당자에게 문의해 주세요');
    expect(screen.queryByText(messages.save.staleToken)).not.toBeInTheDocument();
    expect(putRequests(requests)).toHaveLength(0);
  });

  it('어휘 밖 역할이 붙은 거래처에서 확인 창을 승낙해도 요청이 나가지 않고 창 안에 사유가 선다', async () => {
    const { requests, user } = renderScreen(
      [
        partnerListRoute(),
        partnerDetailRoute(),
        partnerRolesRouteWithoutEtag(9001, partnerRoleFixtures),
        rolesReplaceRoute(() => jsonResponse(replacedRoles)),
      ],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('샘플 역할 엑스')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: '해제하고 저장' }));

    const notice = await within(dialog).findByText(
      messages.commonCode.partnerRole.saveTokenUnavailable,
    );

    expect(notice).toBeInTheDocument();
    expect(notice).toHaveTextContent('담당자에게 문의해 주세요');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(putRequests(requests)).toHaveLength(0);
  });

  it('본문에 최종 상태 전부가 정해진 차례로 실린다', async () => {
    const { requests, user } = renderScreen(
      [...vocabularyPartnerRoutes(), rolesReplaceRoute(() => jsonResponse(replacedRoles))],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    await waitFor(() => {
      expect(putRequests(requests)).toHaveLength(1);
    });

    expect(sentRoleCodes(requests)).toEqual([
      PARTNER_ROLE_CODES.customer,
      PARTNER_ROLE_CODES.supplier,
      PARTNER_ROLE_CODES.disposal,
    ]);
  });

  it('어휘 밖 코드는 본문에서 빠지고 확인 창이 그 이름을 밝힌다', async () => {
    const { requests, user } = renderScreen(
      [...partnerRoutes(), rolesReplaceRoute(() => jsonResponse(replacedRoles))],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('샘플 역할 엑스')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: '해제하고 저장' }));

    await waitFor(() => {
      expect(putRequests(requests)).toHaveLength(1);
    });

    expect(sentRoleCodes(requests)).toEqual([
      PARTNER_ROLE_CODES.customer,
      PARTNER_ROLE_CODES.supplier,
      PARTNER_ROLE_CODES.disposal,
    ]);
  });

  it('저장에 성공하면 ERP 거래처 화면의 그 거래처 역할도 무효화한다(#388)', async () => {
    const { queryClient, user } = renderScreen(
      [...vocabularyPartnerRoutes(), rolesReplaceRoute(() => jsonResponse(replacedRoles))],
      '?tab=partner&ptn=9001',
    );
    const erpRolesKey = ['erp-partner', 'roles', 9001];
    queryClient.setQueryData(erpRolesKey, []);
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());
    await screen.findByText('저장했습니다');

    expect(queryClient.getQueryState(erpRolesKey)?.isInvalidated).toBe(true);
  });

  it('저장에 성공하면 성공 알림이 뜬다', async () => {
    const { user } = renderScreen(
      [...vocabularyPartnerRoutes(), rolesReplaceRoute(() => jsonResponse(replacedRoles))],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
  });

  it('저장 응답으로 체크 상태를 다시 세운다 — 재조회를 기다리지 않는다', async () => {
    let rolesCalls = 0;

    const { user } = renderScreen(
      [
        partnerListRoute(),
        partnerDetailRoute(),
        {
          match: (request) => isGet(request, partnerRolesPath(9001)),
          respond: () => {
            rolesCalls += 1;

            return rolesCalls === 1
              ? rolesResponse(vocabularyRoleFixtures)
              : neverFinishingResponse();
          },
        },
        rolesReplaceRoute(() => jsonResponse(replacedRoles)),
      ],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    await waitFor(() => {
      expect(roleCheckbox('고객사')).not.toBeChecked();
    });
    expect(roleCheckbox('공급사')).not.toBeChecked();
    expect(roleCheckbox('폐기 업체')).toBeChecked();
    expect(partnerSaveButton()).toBeDisabled();
  });

  it('저장 응답이 저장 전과 값이 같아도 체크를 서버 상태로 다시 세운다', async () => {
    const { user } = renderScreen(
      [
        partnerListRoute(),
        partnerDetailRoute(),
        partnerRolesRoute(9001, vocabularyRoleFixtures),
        rolesReplaceRoute(() => jsonResponse(vocabularyRoleFixtures)),
      ],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    await waitFor(() => {
      expect(roleCheckbox('공급사')).not.toBeChecked();
    });
    expect(partnerSaveButton()).toBeDisabled();
  });

  it('저장에 성공하면 서버가 돌려준 상태가 정본이 된다', async () => {
    let current = vocabularyRoleFixtures;

    const { requests, user } = renderScreen(
      [
        partnerListRoute(),
        partnerDetailRoute(),
        {
          match: (request) => isGet(request, partnerRolesPath(9001)),
          respond: () => rolesResponse(current),
        },
        rolesReplaceRoute(() => {
          current = replacedRoles;
          return jsonResponse(replacedRoles);
        }),
      ],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    await waitFor(() => {
      expect(roleCheckbox('고객사')).not.toBeChecked();
    });
    expect(roleCheckbox('공급사')).not.toBeChecked();
    expect(roleCheckbox('폐기 업체')).toBeChecked();
    expect(partnerSaveButton()).toBeDisabled();

    await waitFor(() => {
      expect(roleGetRequests(requests)).toHaveLength(2);
    });
  });

  it('저장에 성공해도 기본 정보와 목록은 다시 조회하지 않는다', async () => {
    const { requests, user } = renderScreen(
      [...vocabularyPartnerRoutes(), rolesReplaceRoute(() => jsonResponse(replacedRoles))],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());
    await screen.findByText('저장했습니다');

    await waitFor(() => {
      expect(roleGetRequests(requests)).toHaveLength(2);
    });
    expect(partnerDetailRequests(requests)).toHaveLength(1);
    expect(partnerRequests(requests)).toHaveLength(1);
  });
});

describe('CommonCodeScreen — 해제 확인 창 (C25·C26·C27)', () => {
  it('해제되는 역할이 없으면 확인 창이 뜨지 않는다', async () => {
    const { user } = renderScreen(
      [...vocabularyPartnerRoutes(), rolesReplaceRoute(() => jsonResponse(replacedRoles))],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('해제되는 역할이 있으면 확인 창이 그 이름을 밝히고 확인 전에는 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(
      [...partnerRoutes(), rolesReplaceRoute(() => jsonResponse(replacedRoles))],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('고객사'));
    await user.click(partnerSaveButton());

    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByText('저장하면 아래 역할이 해제됩니다.')).toBeInTheDocument();
    expect(within(dialog).getByText('고객사')).toBeInTheDocument();
    expect(putRequests(requests)).toHaveLength(0);
  });

  it('어휘 밖 역할을 끄면 그 이름도 확인 창에 나온다', async () => {
    const { user } = renderScreen(
      [...partnerRoutes(), rolesReplaceRoute(() => jsonResponse(replacedRoles))],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox(UNKNOWN_ROLE_LABEL));
    await user.click(partnerSaveButton());

    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByText('샘플 역할 엑스')).toBeInTheDocument();
    expect(within(dialog).queryByText('고객사')).not.toBeInTheDocument();
  });

  it('확인 창에서 계속 편집을 고르면 요청이 나가지 않고 체크가 그대로 남는다', async () => {
    const { requests, user } = renderScreen(
      [...partnerRoutes(), rolesReplaceRoute(() => jsonResponse(replacedRoles))],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('고객사'));
    await user.click(partnerSaveButton());
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '계속 편집' }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(putRequests(requests)).toHaveLength(0);
    expect(roleCheckbox('고객사')).not.toBeChecked();
  });

  it('전부 해제하면 하나도 남지 않는다는 사실이 함께 나오고 빈 배열이 나간다', async () => {
    const { requests, user } = renderScreen(
      [...partnerRoutes(), rolesReplaceRoute(() => jsonResponse([]))],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('고객사'));
    await user.click(roleCheckbox('폐기 업체'));
    await user.click(roleCheckbox(UNKNOWN_ROLE_LABEL));
    await user.click(partnerSaveButton());

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText('저장하면 이 거래처의 역할이 하나도 남지 않습니다.'),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: '해제하고 저장' }));

    await waitFor(() => {
      expect(putRequests(requests)).toHaveLength(1);
    });
    expect(sentRoleCodes(requests)).toEqual([]);
  });

  it('확인하면 남은 역할만 실려 나가고 창이 닫힌다', async () => {
    const { requests, user } = renderScreen(
      [...partnerRoutes(), rolesReplaceRoute(() => jsonResponse(replacedRoles))],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('고객사'));
    await user.click(partnerSaveButton());
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '해제하고 저장' }),
    );

    await waitFor(() => {
      expect(putRequests(requests)).toHaveLength(1);
    });
    expect(sentRoleCodes(requests)).toEqual([PARTNER_ROLE_CODES.disposal]);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});

describe('CommonCodeScreen — 저장이 나가는 중 (C33)', () => {
  it('구획의 체크칸과 저장·취소가 잠긴다', async () => {
    const { user } = renderScreen(
      [...vocabularyPartnerRoutes(), rolesReplaceRoute(neverFinishingResponse)],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    await waitFor(() => {
      expect(partnerSaveButton()).toBeDisabled();
    });
    expect(roleCheckbox('공급사')).toBeDisabled();
    expect(within(partnerRolePane()).getByRole('button', { name: '취소' })).toBeDisabled();
  });

  it('확인 창의 두 버튼도 함께 잠긴다', async () => {
    const { user } = renderScreen(
      [...partnerRoutes(), rolesReplaceRoute(neverFinishingResponse)],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('고객사'));
    await user.click(partnerSaveButton());

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '해제하고 저장' }));

    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: '해제하고 저장' })).toBeDisabled();
    });
    expect(within(dialog).getByRole('button', { name: '계속 편집' })).toBeDisabled();
  });
});

describe('CommonCodeScreen — 나가는 중인 저장의 매임 (M-1·F-1)', () => {
  const twoPartnerRoutes = (): StubRoute[] => [
    partnerListRoute(),
    partnerDetailRoute(),
    partnerDetailRoute(9002),
    partnerRolesRoute(9001, vocabularyRoleFixtures),
    partnerRolesRoute(9002, []),
  ];

  it('저장이 나가는 중에 옮겨 간 거래처는 진행 표시 없이 사유와 함께 잠긴다', async () => {
    const { user } = renderScreen(
      [...twoPartnerRoutes(), rolesReplaceRoute(neverFinishingResponse)],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());
    await waitFor(() => {
      expect(partnerSaveButton()).toBeDisabled();
    });

    await user.click(screen.getByRole('button', { name: 'SAMPLE-PTNR-B' }));
    await screen.findByText('지정된 역할이 없습니다');

    const pane = partnerRolePane();

    expect(partnerSaveButton()).toBeDisabled();
    expect(within(pane).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(within(pane).queryByText(/저장은 역할을 고친 뒤에/)).not.toBeInTheDocument();
  });

  it('남의 저장이 나가는 중에는 새 거래처의 저장이 시작되지 않는다', async () => {
    const { requests, user } = renderScreen(
      [...twoPartnerRoutes(), rolesReplaceRoute(neverFinishingResponse)],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());
    await waitFor(() => {
      expect(putRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: 'SAMPLE-PTNR-B' }));
    await screen.findByText('지정된 역할이 없습니다');
    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    expect(putRequests(requests)).toHaveLength(1);
    expect(within(partnerRolePane()).getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('남의 저장이 나가는 중에는 해제 확인 창이 서지 않는다', async () => {
    const { requests, user } = renderScreen(
      [
        partnerListRoute(),
        partnerDetailRoute(),
        partnerDetailRoute(9002),
        partnerRolesRoute(9001, vocabularyRoleFixtures),
        partnerRolesRoute(9002, [{ roleTypeCode: PARTNER_ROLE_CODES.customer }]),
        rolesReplaceRoute(neverFinishingResponse),
      ],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());
    await waitFor(() => {
      expect(putRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: 'SAMPLE-PTNR-B' }));
    await waitFor(() => {
      expect(roleCheckbox('고객사')).toBeChecked();
    });

    await user.click(roleCheckbox('고객사'));
    await user.click(partnerSaveButton());

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(putRequests(requests)).toHaveLength(1);
  });

  it('저장이 뒤늦게 실패해도 그사이 옮겨 간 거래처에 배너가 서지 않는다', async () => {
    const deferred = deferredJsonResponse(400);

    const { requests, user } = renderScreen(
      [...twoPartnerRoutes(), rolesReplaceRoute(() => deferred.response)],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());
    await waitFor(() => {
      expect(putRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: 'SAMPLE-PTNR-B' }));
    await screen.findByText('지정된 역할이 없습니다');

    expect(within(partnerRolePane()).getByRole('button', { name: '저장' })).toBeDisabled();

    await act(async () => {
      deferred.release({
        message: '',
        errors: [{ scope: 'screen', code: 'DENIED', message: '저장이 막혔습니다.' }],
      });
    });

    await waitFor(() => {
      expect(roleCheckbox('고객사')).toBeEnabled();
    });
    expect(within(partnerRolePane()).queryByText('저장이 막혔습니다.')).not.toBeInTheDocument();
  });

  it('저장이 나가는 중에 거래처를 옮겨도 그 저장의 되먹임이 끊기지 않는다', async () => {
    const deferred = deferredJsonResponse(200);

    const { requests, user } = renderScreen(
      [...twoPartnerRoutes(), rolesReplaceRoute(() => deferred.response)],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('고객사'));
    await user.click(partnerSaveButton());
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '해제하고 저장' }),
    );
    await waitFor(() => {
      expect(putRequests(requests)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: 'SAMPLE-PTNR-B' }));
    await screen.findByText('지정된 역할이 없습니다');

    await act(async () => {
      deferred.release(replacedRoles);
    });

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 저장 실패와 초안 수명 (C32·C34)', () => {
  const failedRoute = (status: number): StubRoute =>
    rolesReplaceRoute(() =>
      jsonResponse(
        {
          message: '',
          errors: [{ scope: 'screen', code: 'DENIED', message: '저장이 막혔습니다.' }],
        },
        { status },
      ),
    );

  it('확인 창을 거친 저장이 실패해도 창이 닫히지 않고 사유가 보인다', async () => {
    const { user } = renderScreen([...partnerRoutes(), failedRoute(400)], '?tab=partner&ptn=9001');
    await screen.findByText('고객사');

    await user.click(roleCheckbox('고객사'));
    await user.click(partnerSaveButton());
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '해제하고 저장' }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('저장이 막혔습니다.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '해제하고 저장' })).toBeInTheDocument();
  });

  it('권한에 막힌 저장도 창을 닫지 않고 사유를 낸다', async () => {
    const { user } = renderScreen([...partnerRoutes(), failedRoute(403)], '?tab=partner&ptn=9001');
    await screen.findByText('고객사');

    await user.click(roleCheckbox('고객사'));
    await user.click(partnerSaveButton());
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '해제하고 저장' }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('저장이 막혔습니다.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '해제하고 저장' })).toBeInTheDocument();
  });

  it('필드에 붙은 오류도 배너로 올라온다', async () => {
    const { user } = renderScreen(
      [
        ...vocabularyPartnerRoutes(),
        rolesReplaceRoute(() =>
          jsonResponse(
            {
              message: '',
              errors: [
                {
                  scope: 'field',
                  field: 'roleTypeCodes',
                  code: 'UNKNOWN_CODE',
                  message: '모르는 역할 코드입니다.',
                },
              ],
            },
            { status: 400 },
          ),
        ),
      ],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    expect(
      await within(partnerRolePane()).findByText('모르는 역할 코드입니다.'),
    ).toBeInTheDocument();
  });

  it('확인 창 없는 저장이 실패하면 구획 배너에 사유가 나온다', async () => {
    const { user } = renderScreen(
      [...vocabularyPartnerRoutes(), failedRoute(404)],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    expect(await within(partnerRolePane()).findByText('저장이 막혔습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('거래처 선택이 바뀌면 초안과 저장 실패 배너가 비워진다', async () => {
    const { user } = renderScreen(
      [
        partnerListRoute(),
        partnerDetailRoute(),
        partnerDetailRoute(9002),
        partnerRolesRoute(9001, vocabularyRoleFixtures),
        partnerRolesRoute(9002, []),
        failedRoute(400),
      ],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());
    await within(partnerRolePane()).findByText('저장이 막혔습니다.');

    await user.click(screen.getByRole('button', { name: 'SAMPLE-PTNR-B' }));
    await confirmDiscardSwitch(user);
    await screen.findByText('지정된 역할이 없습니다');

    expect(within(partnerRolePane()).queryByText('저장이 막혔습니다.')).not.toBeInTheDocument();
    expect(roleCheckbox('공급사')).not.toBeChecked();
    expect(partnerSaveButton()).toBeDisabled();
  });

  it('탭을 옮겼다 돌아와 같은 거래처를 다시 골라도 초안이 남아 있지 않다', async () => {
    const { user } = renderScreen(
      [codeGroupListRoute(), ...partnerRoutes()],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(screen.getByRole('tab', { name: '공통코드' }));
    await confirmDiscardSwitch(user);
    await screen.findByRole('button', { name: 'SYN-GRP-01' });

    await user.click(screen.getByRole('tab', { name: '거래처 역할' }));
    await user.click(await screen.findByRole('button', { name: 'SAMPLE-PTNR-A' }));
    await screen.findByText('고객사');

    expect(roleCheckbox('공급사')).not.toBeChecked();
    expect(partnerSaveButton()).toBeDisabled();
  });

  it('조건을 바꾸면 편집 중이던 초안이 남지 않는다', async () => {
    const { user } = renderScreen(partnerRoutes(), '?tab=partner&ptn=9001');
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(within(filterPane()).getByRole('checkbox', { name: '미사용 포함' }));
    await confirmDiscardSwitch(user);

    await screen.findByText('거래처를 선택하세요.');
    expect(screen.queryByRole('checkbox', { name: '공급사' })).not.toBeInTheDocument();
  });
});

describe('CommonCodeScreen — 역할 저장 충돌 (#174)', () => {
  const CONFLICT_CAUSES: ConflictCause[] = ['user', 'erpSync', 'workerLease'];

  const reloadedRoles: PartnerRoleRow[] = [
    { roleTypeCode: PARTNER_ROLE_CODES.subcontractor, roleTypeName: null },
  ];

  const conflictRoutes = (cause: ConflictCause): StubRoute[] => {
    let roleCalls = 0;

    return [
      partnerListRoute(),
      partnerDetailRoute(),
      {
        match: (request) => isGet(request, partnerRolesPath(9001)),
        respond: () => {
          roleCalls += 1;

          return roleCalls === 1
            ? jsonResponse(vocabularyRoleFixtures, { headers: { ETag: ROLES_ETAG } })
            : jsonResponse(reloadedRoles, { headers: { ETag: ROLES_ETAG_AFTER_RELOAD } });
        },
      },
      rolesReplaceRoute(() => jsonResponse({ conflictCause: cause, message: '' }, { status: 409 })),
    ];
  };

  it.each(CONFLICT_CAUSES)(
    '충돌 원인 %s에 맞는 문구와 최신 불러오기가 함께 선다',
    async (cause) => {
      const { user } = renderScreen(conflictRoutes(cause), '?tab=partner&ptn=9001');
      await screen.findByText('고객사');

      await user.click(roleCheckbox('공급사'));
      await user.click(partnerSaveButton());

      const pane = partnerRolePane();

      expect(await within(pane).findByText(messages.conflict[cause])).toBeInTheDocument();
      expect(within(pane).getByRole('button', { name: '최신 불러오기' })).toBeInTheDocument();
      expect(within(pane).getByText(messages.conflict.reloadNote)).toBeInTheDocument();
    },
  );

  it('최신 불러오기를 누르면 다시 조회하고 배너가 사라지고 초안이 서버 최신값으로 되세워진다', async () => {
    const { requests, user } = renderScreen(conflictRoutes('user'), '?tab=partner&ptn=9001');
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());
    await within(partnerRolePane()).findByText(messages.conflict.user);

    expect(roleGetRequests(requests)).toHaveLength(1);

    await user.click(within(partnerRolePane()).getByRole('button', { name: '최신 불러오기' }));

    await waitFor(() => {
      expect(roleGetRequests(requests)).toHaveLength(2);
    });

    await waitFor(() => {
      expect(roleCheckbox('외주 제작사')).toBeChecked();
    });
    expect(roleCheckbox('고객사')).not.toBeChecked();
    expect(roleCheckbox('공급사')).not.toBeChecked();
    expect(partnerSaveButton()).toBeDisabled();

    expect(within(partnerRolePane()).queryByText(messages.conflict.user)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '최신 불러오기' })).not.toBeInTheDocument();
  });

  it('확인 창을 거친 저장이 충돌하면 창 안에 사유가 서고 최신 불러오기를 누르면 창이 닫힌다', async () => {
    const { requests, user } = renderScreen(conflictRoutes('user'), '?tab=partner&ptn=9001');
    await screen.findByText('고객사');

    await user.click(roleCheckbox('고객사'));
    await user.click(partnerSaveButton());

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '해제하고 저장' }));

    expect(await within(dialog).findByText(messages.conflict.user)).toBeInTheDocument();
    expect(screen.getAllByText(messages.conflict.user)).toHaveLength(1);

    await user.click(within(dialog).getByRole('button', { name: '최신 불러오기' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(roleGetRequests(requests)).toHaveLength(2);
    });
    expect(roleCheckbox('외주 제작사')).toBeChecked();
  });

  it('다시 부른 뒤의 저장은 갱신된 토큰을 싣는다', async () => {
    const { requests, user } = renderScreen(conflictRoutes('user'), '?tab=partner&ptn=9001');
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());
    await within(partnerRolePane()).findByText(messages.conflict.user);

    expect(putRequests(requests)[0]?.headers.get('If-Match')).toBe(ROLES_ETAG);

    await user.click(within(partnerRolePane()).getByRole('button', { name: '최신 불러오기' }));
    await waitFor(() => {
      expect(roleCheckbox('외주 제작사')).toBeChecked();
    });

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    await waitFor(() => {
      expect(putRequests(requests)).toHaveLength(2);
    });
    expect(putRequests(requests)[1]?.headers.get('If-Match')).toBe(ROLES_ETAG_AFTER_RELOAD);
  });

  it('충돌이 아닌 저장 실패에는 최신 불러오기가 서지 않는다', async () => {
    const { user } = renderScreen(
      [
        ...vocabularyPartnerRoutes(),
        rolesReplaceRoute(() =>
          jsonResponse(
            {
              message: '',
              errors: [{ scope: 'screen', code: 'DENIED', message: '저장이 막혔습니다.' }],
            },
            { status: 400 },
          ),
        ),
      ],
      '?tab=partner&ptn=9001',
    );
    await screen.findByText('고객사');

    await user.click(roleCheckbox('공급사'));
    await user.click(partnerSaveButton());

    expect(await within(partnerRolePane()).findByText('저장이 막혔습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '최신 불러오기' })).not.toBeInTheDocument();
  });
});
