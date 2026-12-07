import type { components } from '@omf-mes/api-client';
import type { QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import {
  appUserFixtures,
  businessUnitFixtures,
  departmentFixtures,
  filledUserFixture,
  plantFixtures,
  roleFixtures,
  permissionCatalogFixtures,
  rolePermissionFixtures,
  userDataScopeFixtures,
  userRoleFixtures,
} from './fixtures';
import { sessionKeys } from '../../patterns/session';
import { FALLBACK_INITIAL_PASSWORD } from './initial-password';
import { UsersRolesScreen } from './screen';
import type { AppUser, Role, RolePermission } from './types';

type Editability = components['schemas']['Editability'];

const ROUTE = '/system/users-roles';

const USERS_PATH = '/app/users';
const ROLES_PATH = '/app/roles';
const DEPARTMENTS_PATH = '/mdm/departments';
const CODE_VALUES_PATH = '/mdm/code-values';

const BUSINESS_UNITS_PATH = '/mdm/business-units';
const PLANTS_PATH = '/mdm/plants';

const userRolesPath = (appUserId: number): string => `${USERS_PATH}/${String(appUserId)}/roles`;

const dataScopesPath = (appUserId: number): string =>
  `${USERS_PATH}/${String(appUserId)}/data-scopes`;

interface RecordedRequest {
  method: string;
  url: URL;
  headers: Headers;
  body: string;
}

/** 요청을 기록하면서 스텁 규칙으로 응답한다. 규칙에 없는 요청은 하네스가 던져 스텁 누락을 드러낸다. */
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

const DEFAULT_PAGE: PageStub = { page: 1, size: 50, total: appUserFixtures.length };

const userListRoute = (items = appUserFixtures, pageMeta: PageStub = DEFAULT_PAGE): StubRoute => ({
  match: (request) => isGet(request, USERS_PATH),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

const forbiddenResponse = {
  errors: [
    { scope: 'screen', code: 'PERMISSION_DENIED', message: '이 기능을 쓸 권한이 없습니다.' },
  ],
};

const userListErrorRoute = (status: number, body: unknown = { errors: [] }): StubRoute => ({
  match: (request) => isGet(request, USERS_PATH),
  respond: () => jsonResponse(body, { status }),
});

const departmentsRoute = (
  items = departmentFixtures,
  pageMeta: PageStub = { page: 1, size: 50, total: departmentFixtures.length },
): StubRoute => ({
  match: (request) => isGet(request, DEPARTMENTS_PATH),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

const userStatusRoute = (pageMeta: PageStub = { page: 1, size: 3, total: 3 }): StubRoute => ({
  match: (request) =>
    isGet(request, CODE_VALUES_PATH) &&
    new URL(request.url).searchParams.get('codeGroupCode') === 'APP_USER_STATUS',
  respond: () =>
    jsonResponse({
      items: [
        {
          codeValueId: 9101,
          codeGroupId: 9100,
          code: 'EMPLOYED',
          codeName: '재직',
          displayOrder: 1,
          effectiveFrom: null,
          effectiveTo: null,
          isActive: true,
        },
        {
          codeValueId: 9102,
          codeGroupId: 9100,
          code: 'ON_LEAVE',
          codeName: '휴직',
          displayOrder: 2,
          effectiveFrom: null,
          effectiveTo: null,
          isActive: true,
        },
        {
          codeValueId: 9103,
          codeGroupId: 9100,
          code: 'RESIGNED',
          codeName: '퇴사',
          displayOrder: 3,
          effectiveFrom: null,
          effectiveTo: null,
          isActive: true,
        },
      ],
      page: pageMeta,
    }),
});

/** 역할 선택 목록 — `includeInactive=true`로 받으므로 미사용 역할도 함께 온다. */
const roleLookupRoute = (
  items = roleFixtures,
  pageMeta: PageStub = { page: 1, size: 50, total: roleFixtures.length },
): StubRoute => ({
  match: (request) => isGet(request, ROLES_PATH),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

/** 이 사용자에게 부여된 역할. **쪽 나눔이 없다** — 계약이 `items`만 준다. */
const userRolesRoute = (appUserId = 1001, items = userRoleFixtures): StubRoute => ({
  match: (request) => isGet(request, userRolesPath(appUserId)),
  respond: () => jsonResponse({ items }),
});

const roleAssignRoute = (
  appUserId = 1001,
  respond: (request: Request) => Response = () => jsonResponse({ items: userRoleFixtures }),
): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' && new URL(request.url).pathname === userRolesPath(appUserId),
  respond,
});

const businessUnitsRoute = (
  items = businessUnitFixtures,
  pageMeta: PageStub = { page: 1, size: 50, total: businessUnitFixtures.length },
): StubRoute => ({
  match: (request) => isGet(request, BUSINESS_UNITS_PATH),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

const plantsRoute = (
  items = plantFixtures,
  pageMeta: PageStub = { page: 1, size: 50, total: plantFixtures.length },
): StubRoute => ({
  match: (request) => isGet(request, PLANTS_PATH),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

/** 이 사용자에게 지정된 접근범위. 부여분과 같이 **쪽 나눔이 없다.** */
const userDataScopesRoute = (appUserId = 1001, items = userDataScopeFixtures): StubRoute => ({
  match: (request) => isGet(request, dataScopesPath(appUserId)),
  respond: () => jsonResponse({ items }),
});

const dataScopeReplaceRoute = (
  appUserId = 1001,
  respond: (request: Request) => Response = () => jsonResponse({ items: userDataScopeFixtures }),
): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' && new URL(request.url).pathname === dataScopesPath(appUserId),
  respond,
});

/** 고른 사용자가 있으면 언제나 함께 도는 조회들. 부서 선택 목록과 같은 자리다. */
const roleRoutes = (appUserId = 1001): StubRoute[] => [
  roleLookupRoute(),
  userRolesRoute(appUserId),
  businessUnitsRoute(),
  plantsRoute(),
  userDataScopesRoute(appUserId),
];

const EDITABLE: Editability = { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 };

/** 사용자 상세 — `ETag`가 함께 온다(계약 실측). 저장의 `If-Match`가 이 값에서 나온다. */
const userDetailRoute = (
  appUser: AppUser = filledUserFixture,
  {
    etag = 'W/"7"',
    editability = EDITABLE,
  }: { etag?: string | null; editability?: Editability } = {},
): StubRoute => ({
  match: (request) => isGet(request, `${USERS_PATH}/${String(appUser.appUserId)}`),
  respond: () =>
    jsonResponse({ appUser, editability }, etag === null ? {} : { headers: { ETag: etag } }),
});

const userUpdateRoute = (
  appUserId = 1001,
  respond: (request: Request) => Response = () => jsonResponse(filledUserFixture),
): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' &&
    new URL(request.url).pathname === `${USERS_PATH}/${String(appUserId)}`,
  respond,
});

const userCreateRoute = (
  respond: (request: Request) => Response = () =>
    jsonResponse({ ...filledUserFixture, appUserId: 1009 }, { status: 201 }),
): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === USERS_PATH,
  respond,
});

const userDeactivateRoute = (
  appUserId = 1001,
  respond: (request: Request) => Response = () => jsonResponse(filledUserFixture),
): StubRoute => ({
  match: (request) =>
    request.method === 'POST' &&
    new URL(request.url).pathname === `${USERS_PATH}/${String(appUserId)}:deactivate`,
  respond,
});

const userActivateRoute = (
  appUserId = 1003,
  respond: (request: Request) => Response = () =>
    jsonResponse({ ...filledUserFixture, appUserId, isActive: true }),
): StubRoute => ({
  match: (request) =>
    request.method === 'POST' &&
    new URL(request.url).pathname === `${USERS_PATH}/${String(appUserId)}:activate`,
  respond,
});

const userResetPasswordRoute = (
  appUserId = 1001,
  respond: (request: Request) => Response = () =>
    // 합성 값이다 — 실제 계정에 쓰이는 값이 아니다.
    jsonResponse({
      appUserId,
      temporaryPassword: 'SynTmp9x2k',
      resetAt: '2026-09-18T09:00:00+09:00',
    }),
): StubRoute => ({
  match: (request) =>
    request.method === 'POST' &&
    new URL(request.url).pathname === `${USERS_PATH}/${String(appUserId)}:reset-password`,
  respond,
});

/* ── 역할·권한 탭의 스텁 ───────────────────────────────────────────────────
 *
 * 목록은 **사용자 탭의 역할 선택 목록과 같은 경로**를 쓰지만 조회 목적이 달라 캐시가 갈린다.
 * 한 탭에서 둘이 함께 돌지 않으므로(선택 목록은 고른 사용자가 있을 때만 켜진다) 규칙 하나로 받는다.
 */

const rolePath = (roleId: number): string => `${ROLES_PATH}/${String(roleId)}`;

const rolePermissionsPath = (roleId: number): string => `${rolePath(roleId)}/permissions`;

const ROLE_PAGE: PageStub = { page: 1, size: 50, total: roleFixtures.length };

const roleListRoute = (items = roleFixtures, pageMeta: PageStub = ROLE_PAGE): StubRoute => ({
  match: (request) => isGet(request, ROLES_PATH),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

const roleListErrorRoute = (status: number, body: unknown = { errors: [] }): StubRoute => ({
  match: (request) => isGet(request, ROLES_PATH),
  respond: () => jsonResponse(body, { status }),
});

/** 역할 상세 — `ETag`가 함께 온다(계약 실측). 저장의 `If-Match`가 이 값에서 나온다. */
const roleDetailRoute = (
  role: Role = roleFixtures[0] as Role,
  {
    etag = 'W/"9"',
    editability = EDITABLE,
  }: { etag?: string | null; editability?: Editability } = {},
): StubRoute => ({
  match: (request) => isGet(request, rolePath(role.roleId)),
  respond: () =>
    jsonResponse({ role, editability }, etag === null ? {} : { headers: { ETag: etag } }),
});

const roleUpdateRoute = (
  roleId = 5001,
  respond: (request: Request) => Response = () => jsonResponse(roleFixtures[0]),
): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' && new URL(request.url).pathname === rolePath(roleId),
  respond,
});

const roleCreateRoute = (
  respond: (request: Request) => Response = () =>
    jsonResponse({ ...roleFixtures[0], roleId: 5009 }, { status: 201 }),
): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === ROLES_PATH,
  respond,
});

const roleDeactivateRoute = (
  roleId = 5001,
  respond: (request: Request) => Response = () => jsonResponse(roleFixtures[0]),
): StubRoute => ({
  match: (request) =>
    request.method === 'POST' && new URL(request.url).pathname === `${rolePath(roleId)}:deactivate`,
  respond,
});

/** 이 역할에 부여된 기능 권한. **쪽 나눔이 없다** — 계약이 `items`만 준다. */
const rolePermissionsRoute = (roleId = 5001, items = rolePermissionFixtures): StubRoute => ({
  match: (request) => isGet(request, rolePermissionsPath(roleId)),
  respond: () => jsonResponse({ items }),
});

const rolePermissionsErrorRoute = (roleId = 5001, status = 500): StubRoute => ({
  match: (request) => isGet(request, rolePermissionsPath(roleId)),
  respond: () => jsonResponse({ errors: [] }, { status }),
});

/**
 * 부여할 수 있는 **후보** 목록 — 격자의 열을 만든다.
 *
 * ⚠ **역할과 무관하게 돈다.** 역할을 고르지 않아도 화면이 이 경로를 부르므로, 이 자리를 빼면
 * 역할 탭의 시험이 전부 열 없는 격자를 보게 된다.
 */
const permissionCatalogRoute = (items = permissionCatalogFixtures): StubRoute => ({
  match: (request) => isGet(request, '/app/permissions'),
  respond: () => jsonResponse({ items }),
});

const permissionCatalogErrorRoute = (status = 500): StubRoute => ({
  match: (request) => isGet(request, '/app/permissions'),
  respond: () => jsonResponse({ errors: [] }, { status }),
});

/** 기능 권한 치환. 성공하면 서버가 **치환 뒤의 부여분**을 돌려준다. */
const permissionReplaceRoute = (
  roleId = 5001,
  respond: (request: Request) => Response = () => jsonResponse({ items: rolePermissionFixtures }),
): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' && new URL(request.url).pathname === rolePermissionsPath(roleId),
  respond,
});

/** 역할을 고르면 언제나 함께 도는 조회들. */
const roleDetailRoutes = (roleId = 5001): StubRoute[] => [
  roleDetailRoute(roleFixtures.find((role) => role.roleId === roleId) ?? (roleFixtures[0] as Role)),
  rolePermissionsRoute(roleId),
  permissionCatalogRoute(),
];

/** UUID 형식인지. 고정 문자열 멱등 키를 쓰면 서버가 400으로 되돌린다(계약 실측). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 주소를 읽고 **직접 바꿔 보기 위한** 탐침. 하네스가 `MemoryRouter`라
 * 트리 안에서 읽고 옮기는 수밖에 없다.
 *
 * 주소를 직접 옮기는 경로는 뒤로가기·주소 손 편집·공유 링크가 밟는 길이며,
 * 클릭 핸들러가 하는 정리를 하나도 거치지 않는다 — 그래서 따로 밟아 봐야 한다.
 */
let probeSearch = '';
let probePathname = '';
let probeNavigate: ((to: string) => void) | null = null;

const RouterProbe = () => {
  const location = useLocation();
  probeSearch = location.search;
  probePathname = location.pathname;
  probeNavigate = useNavigate();

  return null;
};

const renderScreen = (routes: StubRoute[], search = '') => {
  const { fetch, requests } = createRecordingFetch([...routes, userStatusRoute()]);

  probeSearch = '';
  probeNavigate = null;

  const { queryClient } = renderWithProviders(
    <>
      <UsersRolesScreen />
      <RouterProbe />
    </>,
    { fetch, route: `${ROUTE}${search}`, dataRouter: true },
  );

  const goTo = (to: string) => {
    act(() => {
      probeNavigate?.(to);
    });
  };

  return {
    requests,
    search: () => probeSearch,
    pathname: () => probePathname,
    goTo,
    queryClient,
    user: userEvent.setup(),
  };
};

/**
 * 그 키가 무효화 표시를 받았는가.
 *
 * **요청 수로는 이 갈래를 볼 수 없다.** 무효화는 지금 화면에 붙어 있는(active) 조회만 다시
 * 부르고, 다른 탭의 선택 목록은 그 시점에 붙어 있지 않다. 그런데 앱의 기본 `staleTime`이
 * 30초라(`app/providers.tsx`) **무효화 표시가 없으면 다시 열어도 낡은 값이 그대로 쓰인다** —
 * 테스트 하네스는 `staleTime`을 0으로 두어 언제나 다시 부르므로 요청 수로는 구분되지 않는다.
 * 그래서 캐시가 받은 표시를 직접 본다.
 */
const isInvalidated = (queryClient: QueryClient, queryKey: readonly unknown[]): boolean =>
  queryClient.getQueryState(queryKey)?.isInvalidated ?? false;

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

/*
 * 목록 조회만 센다 — 탭 줄 재직 상태 칩이 상태마다 건수를 따로 묻는다(omf-all-around#333). 그 건수 조회는
 * 상태 조건이 실린 요청이라, 상태 조건을 걸지 않은 시험에서는 상태가 실린 요청을 빼면 목록 조회만 남는다.
 */
const userRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, USERS_PATH).filter((request) => !request.url.searchParams.has('statusCode'));

const userListPane = (): HTMLElement => screen.getByRole('region', { name: '사용자 목록' });

/** 위 조회 묶음 — 검색 · 사용 중지 계정 포함 · 소속 부서 · 조회 · 초기화 · 사용자 추가(수입검사와 같은 틀 · #333). */
const userSearchPane = (): HTMLElement => screen.getByRole('region', { name: '사용자 조회 조건' });

const waitForUserList = async (requests: RecordedRequest[]): Promise<void> => {
  await waitFor(() => {
    expect(userRequests(requests).length).toBeGreaterThan(0);
  });
  // 우 칸에도 표가 있다(접근범위) — 기다리는 대상을 좌 페인으로 좁힌다.
  await within(userListPane()).findByRole('table');
};

const roleListPane = (): HTMLElement => screen.getByRole('region', { name: '역할 목록' });

/** 위 조회 묶음 — 역할 검색 · 미사용 포함 · 조회 · 초기화 · 역할 추가(사용자 탭과 같은 틀 · #333). */
const roleSearchPane = (): HTMLElement => screen.getByRole('region', { name: '역할 조회 조건' });

const roleFormPane = (): HTMLElement => screen.getByRole('region', { name: '역할 상세 정보' });

/** 오른쪽 역할 설정 카드 — 아래 [취소][저장] 한 줄이 역할 정보 · 기능 권한을 함께 저장한다(#333). */
const roleSettingsPane = (): HTMLElement => screen.getByRole('region', { name: '역할 설정' });

const roleCreateDialog = (): HTMLElement => screen.getByRole('dialog', { name: '역할 추가' });

const permissionPane = (): HTMLElement => screen.getByRole('region', { name: '기능 권한' });

/* 목록 조회만 센다 — 탭 줄 사용 · 미사용 라벨이 상태마다 건수를 따로 묻는다(isActive 가 실린 요청 · #333). */
const roleRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, ROLES_PATH).filter((request) => !request.url.searchParams.has('isActive'));

const waitForRoleList = async (requests: RecordedRequest[]): Promise<void> => {
  await waitFor(() => {
    expect(roleRequests(requests).length).toBeGreaterThan(0);
  });
  await within(roleListPane()).findByRole('table');
};

/** 역할 탭에서 시작한다. 탭 값이 없으면 사용자 탭이 열려 다른 조회가 돈다. */
const ROLES_TAB = '?tab=roles';

const roleCodeField = (): HTMLElement => within(roleFormPane()).getByLabelText(/역할 코드/);

const roleNameField = (): HTMLElement => within(roleFormPane()).getByLabelText(/역할명/);

/**
 * 폼이 그 역할의 값으로 설 때까지 기다린다.
 *
 * **페인 요소를 미리 붙잡지 않는다** — 불러오는 중과 폼은 서로 다른 구획이라
 * 미리 잡아 두면 갈아 끼워진 뒤의 내용을 영영 찾지 못한다.
 */
const waitForRoleForm = async (roleCode: string): Promise<void> => {
  await waitFor(() => {
    expect(roleCodeField()).toHaveValue(roleCode);
  });
};

describe('UsersRolesScreen 진입과 조회', () => {
  it('화면에 들어오면 조건 없이 목록을 조회한다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()]);

    await waitForUserList(requests);

    const list = userRequests(requests);

    expect(list).toHaveLength(1);
    expect(list[0]?.method).toBe('GET');
  });

  /** 빈 조건을 실어 보내면 「보내지 않음」과 「빈 값을 보냄」 두 상태가 생겨 캐시 키가 갈린다. */
  it('빈 조건·꺼진 확인칸·첫 쪽은 요청에 실리지 않는다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()]);

    await waitForUserList(requests);

    const params = userRequests(requests)[0]?.url.searchParams;

    for (const key of ['q', 'departmentId', 'includeInactive', 'page']) {
      expect(params?.has(key)).toBe(false);
    }
  });

  /** 머리글(경로 · 화면 이름)을 두지 않는다 — 탭부터 선다(omf-all-around#333). */
  it('머리글과 탐색경로가 없다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()]);

    await waitForUserList(requests);

    expect(screen.queryByRole('heading', { name: '사용자·역할·권한' })).not.toBeInTheDocument();
    expect(screen.queryByText('시스템 관리')).not.toBeInTheDocument();
  });
});

describe('UsersRolesScreen 탭', () => {
  /** 자리만 먼저 두면 「탭은 있는데 눌러도 빈 화면인」 상태가 된다. */
  it('만든 탭만 렌더된다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()]);

    await waitForUserList(requests);

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      '사용자 관리',
      '역할·권한 관리',
    ]);
  });

  it('주소에 모르는 탭 값이 와도 첫 탭이 열린다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()], '?tab=permissions');

    await waitForUserList(requests);

    expect(screen.getByRole('tab', { name: '사용자 관리' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});

describe('UsersRolesScreen 조건과 주소', () => {
  it('검색어·부서·미사용 포함이 요청 쿼리에 실리고 주소에도 남는다', async () => {
    const { requests, search, user } = renderScreen([userListRoute(), departmentsRoute()]);

    await waitForUserList(requests);

    await user.type(within(userSearchPane()).getByLabelText('사용자 검색'), 'syn');
    // 디자인 시스템 `Select`는 네이티브 `<select>`가 아니라 트리거를 누른 뒤 선택지를 누른다.
    await user.click(within(userSearchPane()).getByLabelText('소속 부서 선택'));
    await user.click(await screen.findByRole('option', { name: /SYN-DEPT-01/ }));
    await user.click(within(userSearchPane()).getByRole('button', { name: '조회' }));

    await waitFor(() => {
      expect(userRequests(requests).length).toBeGreaterThan(1);
    });

    const params = userRequests(requests).at(-1)?.url.searchParams;

    expect(params?.get('q')).toBe('syn');
    expect(params?.get('departmentId')).toBe('3001');

    expect(new URLSearchParams(search()).get('q')).toBe('syn');
    expect(new URLSearchParams(search()).get('dept')).toBe('3001');
  });

  it('주소로 직접 들어와도 그 조건으로 조회된다 — 새로고침·공유가 같은 결과를 낸다', async () => {
    const { requests } = renderScreen(
      [userListRoute(), departmentsRoute()],
      '?q=syn&dept=3001&inactive=1&page=2',
    );

    await waitForUserList(requests);

    const params = userRequests(requests)[0]?.url.searchParams;

    expect(params?.get('q')).toBe('syn');
    expect(params?.get('departmentId')).toBe('3001');
    expect(params?.get('includeInactive')).toBe('true');
    expect(params?.get('page')).toBe('2');
  });

  /**
   * 주소는 손으로 고쳐지는 자리다. 거르지 않으면 `?dept=abc`가
   * **`departmentId=NaN`을 서버로 보낸다.**
   */
  it('부서 번호가 이상한 주소는 조건에서 빠지고 요청에도 실리지 않는다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()], '?dept=abc');

    await waitForUserList(requests);

    const url = userRequests(requests)[0]?.url;

    expect(url?.searchParams.has('departmentId')).toBe(false);
    expect(url?.href).not.toContain('NaN');
  });

  /** 보이는 행이 달라지는데 선택이 남으면 우 칸의 폼이 어디서 온 것인지 알 수 없다. */
  it('조건이 바뀌면 쪽과 선택이 주소에서 사라진다', async () => {
    const { requests, search, user } = renderScreen(
      [userListRoute(), departmentsRoute(), ...roleRoutes()],
      '?page=3&usr=1001',
    );

    await waitForUserList(requests);

    await user.click(within(userSearchPane()).getByRole('checkbox', { name: '미사용 포함' }));

    await waitFor(() => {
      expect(new URLSearchParams(search()).get('inactive')).toBe('1');
    });

    const params = new URLSearchParams(search());

    expect(params.has('page')).toBe(false);
    expect(params.has('usr')).toBe(false);
    expect(params.has('new')).toBe(false);
  });

  /* 추가는 팝업이라 뒤의 고른 사용자가 남는다(omf-all-around#358 — 종전엔 주소에서 빠졌다). */
  it('추가 팝업을 열어도 고른 사용자가 주소에 남는다', async () => {
    const { requests, search, user } = renderScreen(
      [userListRoute(), departmentsRoute(), ...roleRoutes()],
      '?usr=1001',
    );

    await waitForUserList(requests);

    await user.click(screen.getByRole('button', { name: '사용자' }));

    await waitFor(() => {
      expect(new URLSearchParams(search()).get('new')).toBe('user');
    });
    expect(new URLSearchParams(search()).get('usr')).toBe('1001');
  });

  it('사용자를 고르면 등록 폼이 주소에서 빠진다', async () => {
    const { requests, search, user } = renderScreen(
      [userListRoute(), departmentsRoute(), ...roleRoutes()],
      '?new=user',
    );

    await waitForUserList(requests);

    await user.click(within(userListPane()).getByRole('button', { name: 'SYN-LOGIN-01' }));

    await waitFor(() => {
      expect(new URLSearchParams(search()).get('usr')).toBe('1001');
    });
    expect(new URLSearchParams(search()).has('new')).toBe(false);
  });
});

describe('UsersRolesScreen 쪽 이동', () => {
  it('마지막 쪽에서는 다음이 비활성이다', async () => {
    const { requests } = renderScreen(
      [userListRoute(appUserFixtures, { page: 2, size: 3, total: 6 }), departmentsRoute()],
      '?page=2',
    );

    await waitForUserList(requests);

    expect(within(userListPane()).getByRole('button', { name: '다음' })).toBeDisabled();
    expect(within(userListPane()).getByRole('button', { name: '이전' })).toBeEnabled();
  });

  it('결과가 0건이면 앞뒤 이동이 모두 막힌다', async () => {
    const { requests } = renderScreen([
      userListRoute([], { page: 1, size: 50, total: 0 }),
      departmentsRoute(),
    ]);

    await waitForUserList(requests);

    expect(within(userListPane()).getByRole('button', { name: '다음' })).toBeDisabled();
    expect(within(userListPane()).getByRole('button', { name: '이전' })).toBeDisabled();
  });

  it('쪽을 옮기면 주소와 요청에 그 쪽이 실린다', async () => {
    const { requests, search, user } = renderScreen([
      userListRoute(appUserFixtures, { page: 1, size: 3, total: 9 }),
      departmentsRoute(),
    ]);

    await waitForUserList(requests);

    await user.click(within(userListPane()).getByRole('button', { name: '다음' }));

    await waitFor(() => {
      expect(new URLSearchParams(search()).get('page')).toBe('2');
    });
    await waitFor(() => {
      expect(userRequests(requests).at(-1)?.url.searchParams.get('page')).toBe('2');
    });
  });

  /** 결과는 있는데 이 쪽에 없다 — 「등록된 것이 없다」로 내면 거짓말이 된다. */
  it('범위 밖 쪽에는 다른 안내가 나온다', async () => {
    const { requests } = renderScreen(
      [userListRoute([], { page: 9, size: 3, total: 6 }), departmentsRoute()],
      '?page=9',
    );

    await waitForUserList(requests);

    expect(screen.getByText('이 쪽에는 결과가 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('등록된 사용자가 없습니다')).not.toBeInTheDocument();
  });
});

describe('UsersRolesScreen 목록 표시', () => {
  it('응답 건수만큼 행이 그려지고 값이 없는 칸은 대시다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()]);

    await waitForUserList(requests);

    const table = within(userListPane()).getByRole('table');

    expect(within(table).getAllByRole('row')).toHaveLength(appUserFixtures.length + 1);
    expect(within(table).getAllByText('—').length).toBeGreaterThan(0);
  });

  it('부서 번호가 아니라 이름이 보인다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()]);

    await waitForUserList(requests);

    const table = within(userListPane()).getByRole('table');

    await waitFor(() => {
      expect(within(table).getByText('SYN-DEPT-01 · 합성 부서 A')).toBeInTheDocument();
    });
    expect(within(table).queryByText('3001')).not.toBeInTheDocument();
  });

  it('0건이면 빈 상태가 나온다', async () => {
    const { requests } = renderScreen([
      userListRoute([], { page: 1, size: 50, total: 0 }),
      departmentsRoute(),
    ]);

    await waitForUserList(requests);

    expect(screen.getByText('등록된 사용자가 없습니다')).toBeInTheDocument();
  });

  it('선택 목록이 잘리면 안내가 나온다 — 고를 수 없는 값이 있다는 뜻이다', async () => {
    const { requests } = renderScreen([
      userListRoute(),
      departmentsRoute(departmentFixtures, { page: 1, size: 1, total: 99 }),
    ]);

    await waitForUserList(requests);

    expect(await screen.findByText(/선택 목록이 일부만 표시됩니다/)).toBeInTheDocument();
  });

  it('선택 목록 조회가 실패해도 목록은 그대로 보이고 사실을 알린다', async () => {
    const { requests } = renderScreen([
      userListRoute(),
      {
        match: (request) => isGet(request, DEPARTMENTS_PATH),
        respond: () => jsonResponse({}, { status: 500 }),
      },
    ]);

    await waitForUserList(requests);

    expect(await screen.findByText(/선택 목록을 불러오지 못했습니다/)).toBeInTheDocument();
    expect(within(userListPane()).getByRole('table')).toBeInTheDocument();
  });
});

describe('UsersRolesScreen 조회 실패', () => {
  /** 조회 실패는 표·빈 상태 대신 배너가 서는 자리다 — 「없습니다」로 내면 사실과 다른 안내가 된다. */
  it('조회에 실패하면 배너가 서고 표도 빈 상태도 나오지 않는다', async () => {
    const { requests } = renderScreen([userListErrorRoute(500), departmentsRoute()]);

    await waitFor(() => {
      expect(userRequests(requests)).toHaveLength(1);
    });

    expect(await screen.findByText('목록을 불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('등록된 사용자가 없습니다')).not.toBeInTheDocument();
    expect(screen.queryByText('조건에 맞는 사용자가 없습니다')).not.toBeInTheDocument();
  });

  /**
   * 조회 실패에서 사용자가 할 수 있는 조치는 재시도뿐이다.
   * **버튼이 있는지만 보면 안 된다** — 눌러도 아무 일이 없으면 사용자를 헛돌게 한다.
   */
  it('「다시 시도」를 누르면 목록을 실제로 다시 조회한다', async () => {
    const { requests, user } = renderScreen([userListErrorRoute(500), departmentsRoute()]);

    await waitFor(() => {
      expect(userRequests(requests)).toHaveLength(1);
    });

    await user.click(await screen.findByRole('button', { name: '다시 시도' }));

    await waitFor(() => {
      expect(userRequests(requests).length).toBeGreaterThan(1);
    });
  });

  /** 접근 확인을 다시 하는 동안에는 이미 확인한 선택 상세를 지우지 않는다. */
  it('일반 목록 재조회 중과 500 실패 뒤에는 기존 선택 상세가 남는다', async () => {
    const listRoute = userListRoute();
    let listCalls = 0;
    let finishRefetch: ((response: Response) => void) | null = null;
    const { requests, queryClient } = renderScreen(
      [
        {
          match: listRoute.match,
          respond: (request) => {
            listCalls += 1;
            if (listCalls === 1) return listRoute.respond(request);
            return new Promise<Response>((resolve) => {
              finishRefetch = resolve;
            });
          },
        },
        departmentsRoute(),
        userDetailRoute(),
        ...roleRoutes(),
      ],
      '?usr=1001',
    );

    expect(await screen.findByRole('textbox', { name: '이름' })).toHaveValue('합성 사용자 A');

    act(() => {
      void queryClient.invalidateQueries({ queryKey: ['users-roles-users', 'list'] });
    });
    await waitFor(() => expect(userRequests(requests)).toHaveLength(2));
    expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue(
      '합성 사용자 A',
    );

    await act(async () => {
      finishRefetch?.(jsonResponse({ errors: [] }, { status: 500 }));
    });
    expect(
      await within(userListPane()).findByText('목록을 불러오지 못했습니다'),
    ).toBeInTheDocument();
    expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue(
      '합성 사용자 A',
    );
  });

  /** 서버가 빈 문구를 주는 일이 실제로 있다 — 빈 배너가 아니라 기본 안내가 나와야 한다. */
  it('서버가 빈 문구를 줘도 배너 본문이 비지 않는다', async () => {
    const { requests } = renderScreen([
      userListErrorRoute(500, { message: '', errors: [] }),
      departmentsRoute(),
    ]);

    await waitFor(() => {
      expect(requestsTo(requests, USERS_PATH).length).toBeGreaterThan(0);
    });

    expect(await screen.findByText(/잠시 뒤 재시도하세요/)).toBeInTheDocument();
  });

  /**
   * 계약이 「이 화면 자체가 권한 관리 화면이라 진입 자체를 막고 배너로 사유를 표시한다」고 못 박았다.
   * 표·빈 상태를 함께 내면 볼 수 없는 자료가 있는 것처럼 읽힌다.
   */
  it('권한이 없으면 지난 선택 주소여도 관리 본문과 상세 요청을 막는다', async () => {
    const { requests } = renderScreen(
      [
        userListErrorRoute(403, forbiddenResponse),
        departmentsRoute(),
        userDetailRoute(),
        ...roleRoutes(),
      ],
      '?usr=1001',
    );

    expect(await screen.findByText(/이 작업을 수행할 권한이 없습니다/)).toBeInTheDocument();
    expect(detailRequests(requests)).toHaveLength(0);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '사용자 상세 정보' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '사용자 역할' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '데이터 접근 범위' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '사용자 조회 조건' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '사용자 추가' })).not.toBeInTheDocument();
    expect(within(userListPane()).queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByText('등록된 사용자가 없습니다')).not.toBeInTheDocument();
    expect(screen.queryByText('조건에 맞는 사용자가 없습니다')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
  });
});

const userFormPane = (): HTMLElement => screen.getByRole('region', { name: '사용자 상세 정보' });
/** 오른쪽 한 카드 — 고른 사용자의 설정 전부(omf-all-around#333). 고르기 전에도 선다. */
const settingsPane = (): HTMLElement => screen.getByRole('region', { name: '사용자 설정' });
/** 사용자 추가 팝업(사용자 지시 2026-11-20 · #333). */
const createDialog = (): HTMLElement => screen.getByRole('dialog', { name: '사용자 추가' });

const detailRequests = (requests: RecordedRequest[], appUserId = 1001): RecordedRequest[] =>
  requestsTo(requests, `${USERS_PATH}/${String(appUserId)}`);

const openUserDetail = async (
  extraRoutes: StubRoute[] = [],
  appUser: AppUser = filledUserFixture,
  options: { etag?: string | null; editability?: Editability } = {},
) => {
  const rendered = renderScreen(
    [
      userListRoute(),
      departmentsRoute(),
      userDetailRoute(appUser, options),
      /* 부여분 규칙을 갈아 끼우려는 시험이 먼저 잡도록 기본 규칙을 뒤에 둔다. */
      ...extraRoutes,
      ...roleRoutes(appUser.appUserId),
    ],
    `?usr=${String(appUser.appUserId)}`,
  );

  await screen.findByRole('region', { name: '사용자 상세 정보' });
  await waitFor(() => {
    expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toBeInTheDocument();
  });

  return rendered;
};

describe('UsersRolesScreen 상세 열기', () => {
  it('고른 줄이 추가 팝업을 열고 닫아도 유지된다(omf-all-around#358)', async () => {
    const { requests, search, user } = await openUserDetail();
    const row = () =>
      within(userListPane()).getByRole('button', { name: 'SYN-LOGIN-01', hidden: true });
    expect(row()).toHaveAttribute('aria-current', 'true');

    await user.click(screen.getByRole('button', { name: '사용자' }));
    await screen.findByRole('dialog', { name: '사용자 추가' });
    // 팝업이 열려 있는 동안에도 목록의 고른 줄 표시와 뒤의 상세가 그대로다.
    expect(row()).toHaveAttribute('aria-current', 'true');
    expect(within(settingsPane()).getAllByText('SYN-LOGIN-01').length).toBeGreaterThan(0);

    await user.click(within(createDialog()).getByRole('button', { name: '취소' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '사용자 추가' })).not.toBeInTheDocument();
    });

    const params = new URLSearchParams(search());
    expect(params.get('usr')).toBe('1001');
    expect(params.has('new')).toBe(false);
    expect(row()).toHaveAttribute('aria-current', 'true');
    expect(within(userFormPane()).getByText('SYN-LOGIN-01')).toBeInTheDocument();
    expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toBeInTheDocument();
    // 상세를 다시 부르지 않는다 — 선택이 한 번도 풀리지 않았다.
    expect(detailRequests(requests)).toHaveLength(1);
  });

  /* 고른 줄을 다시 누르면 선택이 풀린다(사용자 지시 2026-11-20 · #333). */
  it('고른 줄을 다시 누르면 선택이 풀리고 안내로 돌아간다', async () => {
    const { search, user } = await openUserDetail();

    await user.click(within(userListPane()).getByRole('button', { name: 'SYN-LOGIN-01' }));

    await waitFor(() => {
      expect(new URLSearchParams(search()).has('usr')).toBe(false);
    });
    expect(within(settingsPane()).getByText('사용자를 선택하세요.')).toBeInTheDocument();
  });

  it('로그인 ID를 누르면 주소가 붙고 상세를 조회해 폼이 채워진다', async () => {
    const { requests, search, user } = renderScreen([
      userListRoute(),
      departmentsRoute(),
      userDetailRoute(),
      ...roleRoutes(),
    ]);

    await waitForUserList(requests);
    await user.click(within(userListPane()).getByRole('button', { name: 'SYN-LOGIN-01' }));

    await waitFor(() => {
      expect(new URLSearchParams(search()).get('usr')).toBe('1001');
    });
    await waitFor(() => {
      expect(detailRequests(requests)).toHaveLength(1);
    });

    expect(await within(userFormPane()).findByRole('textbox', { name: '이름' })).toHaveValue(
      '합성 사용자 A',
    );
  });

  /** 새로고침·공유·뒤로가기가 같은 화면을 내야 한다. */
  it('주소로 직접 들어와도 같은 상태가 복원된다', async () => {
    const { requests } = await openUserDetail();

    expect(detailRequests(requests)).toHaveLength(1);
    expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue(
      '합성 사용자 A',
    );
  });

  it('고르기 전에는 폼이 아니라 안내가 나온다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()]);

    await waitForUserList(requests);

    expect(within(settingsPane()).getByText('사용자를 선택하세요.')).toBeInTheDocument();
    expect(within(settingsPane()).queryByRole('textbox')).not.toBeInTheDocument();
  });

  /** 선택 전에는 설정 카드에 안내만 서고, 상세·역할·접근 범위 구역은 서지 않는다(수입검사와 같은 빈 상태 · #333). */
  it('고르기 전에는 안내만 서고 역할·접근범위 카드는 없다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()]);

    await waitForUserList(requests);

    expect(
      within(settingsPane()).getByText(
        '선택한 사용자의 상세 정보 · 역할 · 데이터 접근 범위가 표시됩니다.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '사용자 상세 정보' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '사용자 역할' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '데이터 접근 범위' })).not.toBeInTheDocument();
  });

  it('사용자 추가는 빈 폼을 열고 상세를 조회하지 않는다', async () => {
    const { requests, user } = renderScreen([
      userListRoute(),
      departmentsRoute(),
      userDetailRoute(),
    ]);

    await waitForUserList(requests);
    await user.click(screen.getByRole('button', { name: '사용자' }));

    expect(
      await within(userFormPane()).findByRole('textbox', { name: '로그인 아이디' }),
    ).toHaveValue('');
    expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue('');
    expect(detailRequests(requests)).toHaveLength(0);
  });

  it('상세 조회가 실패하면 빈 폼 대신 배너가 나온다', async () => {
    const { requests } = renderScreen(
      [
        userListRoute(),
        departmentsRoute(),
        {
          match: (request) => isGet(request, `${USERS_PATH}/1001`),
          respond: () => jsonResponse({}, { status: 500 }),
        },
        ...roleRoutes(),
      ],
      '?usr=1001',
    );

    await waitForUserList(requests);

    expect(await screen.findByText(/잠시 뒤 재시도하세요/)).toBeInTheDocument();
    expect(within(userFormPane()).queryByRole('textbox')).not.toBeInTheDocument();
  });
});

describe('UsersRolesScreen 로그인 ID 잠금', () => {
  /** 계약의 수정 본문에 그 키가 아예 없다 — 잠긴 입력칸은 「언젠가 열린다」는 뜻이 된다. */
  /* 바꿀 수 없다는 안내 문구는 두지 않는다 — 값 표기가 그 뜻을 보인다(사용자 지시 2026-11-20 · #333). */
  it('수정에서는 입력칸이 아니라 값 표기이고 안내 문구는 없다', async () => {
    await openUserDetail();

    expect(
      within(userFormPane()).queryByRole('textbox', { name: '로그인 아이디' }),
    ).not.toBeInTheDocument();
    expect(within(userFormPane()).getByText('SYN-LOGIN-01')).toBeInTheDocument();
    expect(within(userFormPane()).queryByText(/변경할 수 없습니다/)).not.toBeInTheDocument();
  });

  it('등록에서만 입력칸이다', async () => {
    const { requests, user } = renderScreen([
      userListRoute(),
      departmentsRoute(),
      userCreateRoute(),
    ]);

    await waitForUserList(requests);
    await user.click(screen.getByRole('button', { name: '사용자' }));

    expect(
      await within(userFormPane()).findByRole('textbox', { name: '로그인 아이디' }),
    ).toBeInTheDocument();
  });
});

describe('UsersRolesScreen 수정 저장', () => {
  const saveEdit = async (extraRoutes: StubRoute[] = []) => {
    const rendered = await openUserDetail([userUpdateRoute(), ...extraRoutes]);

    await rendered.user.clear(within(userFormPane()).getByRole('textbox', { name: '이름' }));
    await rendered.user.type(
      within(userFormPane()).getByRole('textbox', { name: '이름' }),
      '합성 사용자 Z',
    );
    await rendered.user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    return rendered;
  };

  const updateBodyOf = (requests: RecordedRequest[]): Record<string, unknown> => {
    const put = requests.find((request) => request.method === 'PUT');

    expect(put).toBeDefined();

    return JSON.parse(put?.body ?? '{}') as Record<string, unknown>;
  };

  /* 내 계정의 이름을 고치면 화면 위 이름이 새로고침 없이 따라오도록 세션을 다시 읽는다(omf-all-around#388). */
  it('사용자 정보를 저장하면 로그인 세션을 다시 읽는다', async () => {
    const rendered = await openUserDetail([userUpdateRoute()]);
    const refetch = vi.spyOn(rendered.queryClient, 'refetchQueries');
    const nameField = within(userFormPane()).getByRole('textbox', { name: '이름' });

    await rendered.user.clear(nameField);
    await rendered.user.type(nameField, '합성 사용자 Z');
    await rendered.user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(refetch).toHaveBeenCalledWith({ queryKey: sessionKeys.current });
    });
  });

  it('수정 본문에 로그인 ID가 없다', async () => {
    const { requests } = await saveEdit();

    await waitFor(() => {
      expect(requests.some((request) => request.method === 'PUT')).toBe(true);
    });
    expect(Object.keys(updateBodyOf(requests))).not.toContain('loginId');
  });

  it('계약이 필수로 둔 이름과 상태 코드가 반드시 실린다', async () => {
    const { requests } = await saveEdit();

    await waitFor(() => {
      expect(requests.some((request) => request.method === 'PUT')).toBe(true);
    });

    const body = updateBodyOf(requests);

    expect(body.userName).toBe('합성 사용자 Z');
    expect(Object.keys(body)).toContain('statusCode');
  });

  /** 화면이 고른 적이 없는 값이다 — 지어내지도, 빼지도 않는다. */
  it('상태 코드는 서버가 준 값이 그대로 되돌아간다', async () => {
    const { requests } = await saveEdit();

    await waitFor(() => {
      expect(requests.some((request) => request.method === 'PUT')).toBe(true);
    });
    expect(updateBodyOf(requests).statusCode).toBe('SYN-STATUS-A');
  });

  it('수정 요청에 멱등 키와 낙관적 잠금 토큰이 둘 다 실린다', async () => {
    const { requests } = await saveEdit();

    await waitFor(() => {
      expect(requests.some((request) => request.method === 'PUT')).toBe(true);
    });

    const put = requests.find((request) => request.method === 'PUT');

    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID);
    // 값은 **상세 경로**가 준 ETag다. 액션 경로로 꺼내면 언제나 비어 있다.
    expect(put?.headers.get('If-Match')).toBe('W/"7"');
  });

  it('저장에 성공하면 목록과 상세를 다시 조회한다', async () => {
    const { requests } = await saveEdit();

    await waitFor(() => {
      expect(userRequests(requests).length).toBeGreaterThan(1);
    });
    await waitFor(() => {
      expect(detailRequests(requests).length).toBeGreaterThan(1);
    });
  });

  /** 빈 If-Match는 계약 위반이라 서버가 400으로 되돌린다 — 보내지 않고 멈춘다. */
  it('잠금 토큰을 확보하지 못했으면 요청을 보내지 않고 안내한다', async () => {
    const { requests, user } = await openUserDetail([userUpdateRoute()], filledUserFixture, {
      etag: null,
    });

    await user.type(within(userFormPane()).getByRole('textbox', { name: '이름' }), 'Z');
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText(/최신 정보를 불러오는 중입니다/)).toBeInTheDocument();
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  it('검증에 걸리면 인라인 오류가 나오고 요청이 한 건도 나가지 않는다', async () => {
    const { requests, user } = await openUserDetail([userUpdateRoute()]);

    await user.clear(within(userFormPane()).getByRole('textbox', { name: '이름' }));
    await user.clear(within(userFormPane()).getByRole('textbox', { name: '이메일' }));
    await user.type(within(userFormPane()).getByRole('textbox', { name: '이메일' }), 'syn.user.a');
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    expect(await within(userFormPane()).findByText('필수 입력 항목입니다.')).toBeInTheDocument();
    expect(within(userFormPane()).getByText(/이메일 형식이 아닙니다/)).toBeInTheDocument();
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  /** 서버 왕복은 정의상 요청이 나간 뒤다 — C16은 **저장 전에** 막을 것을 요구한다. */
  it('상한을 넘는 길이는 저장 전에 막히고 요청이 나가지 않는다', async () => {
    const { requests, user } = await openUserDetail([userUpdateRoute()]);

    await user.clear(within(userFormPane()).getByRole('textbox', { name: '이름' }));
    // 한 자씩 두드리면 느리다 — 붙여넣기와 같은 경로로 넣는다.
    await user.click(within(userFormPane()).getByRole('textbox', { name: '이름' }));
    await user.paste('가'.repeat(201));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    expect(
      await within(userFormPane()).findByText('이름은 200자를 넘을 수 없습니다.'),
    ).toBeInTheDocument();
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  it('공백만 넣은 필수 칸도 요청 없이 막힌다', async () => {
    const { requests, user } = await openUserDetail([userUpdateRoute()]);

    await user.clear(within(userFormPane()).getByRole('textbox', { name: '이름' }));
    await user.type(within(userFormPane()).getByRole('textbox', { name: '이름' }), '   ');
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    expect(
      await within(userFormPane()).findByText(/공백만으로 지정할 수 없습니다/),
    ).toBeInTheDocument();
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  it('고친 것이 없으면 저장이 비활성이다', async () => {
    await openUserDetail([userUpdateRoute()]);

    expect(within(settingsPane()).getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('취소는 요청을 보내지 않고 값을 기준값으로 되돌린다', async () => {
    const { requests, user } = await openUserDetail([userUpdateRoute()]);

    const before = requests.length;

    await user.type(within(userFormPane()).getByRole('textbox', { name: '이름' }), 'Z');
    await user.click(within(settingsPane()).getByRole('button', { name: '취소' }));

    expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue(
      '합성 사용자 A',
    );
    expect(requests).toHaveLength(before);
  });
});

describe('UsersRolesScreen 저장 실패', () => {
  const validationErrorResponse = (errors: unknown[]): Response =>
    jsonResponse({ errors }, { status: 400 });

  it('아는 필드의 400은 그 칸 옆 인라인으로 나온다', async () => {
    const { user } = await openUserDetail([
      userUpdateRoute(1001, () =>
        validationErrorResponse([
          { scope: 'field', field: 'userName', code: 'REQUIRED', message: '이름을 확인하세요.' },
        ]),
      ),
    ]);

    await user.type(within(userFormPane()).getByRole('textbox', { name: '이름' }), 'Z');
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    expect(await within(userFormPane()).findByText('이름을 확인하세요.')).toBeInTheDocument();
  });

  /** 서버가 화면이 모르는 필드명을 내려주며, 그것을 버리면 어디에도 표시되지 않는 오류가 생긴다. */
  it('화면이 모르는 필드의 400과 화면 수준 오류는 배너로 나온다', async () => {
    const { user } = await openUserDetail([
      userUpdateRoute(1001, () =>
        validationErrorResponse([
          { scope: 'field', field: 'syntheticUnknown', code: 'RANGE', message: '모르는 칸 오류.' },
          { scope: 'screen', code: 'STATE_LOCKED', message: '화면 수준 오류.' },
        ]),
      ),
    ]);

    await user.type(within(userFormPane()).getByRole('textbox', { name: '이름' }), 'Z');
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    expect(await within(userFormPane()).findByText('모르는 칸 오류.')).toBeInTheDocument();
    expect(within(userFormPane()).getByText('화면 수준 오류.')).toBeInTheDocument();
  });

  /**
   * 세 원인은 대응 방법이 서로 다르다 — 한 문구로 뭉개면 사용자가 다음 행동을 정할 수 없다.
   * 그래서 **다른 두 원인의 문구가 나오지 않는 것**까지 함께 본다.
   */
  const CONFLICT_CASES = [
    { cause: 'user', phrase: '다른 사용자가 먼저 저장했습니다' },
    { cause: 'erpSync', phrase: '외부 시스템에서 이 항목이 다시 동기화됐습니다' },
    { cause: 'workerLease', phrase: '다른 작업에서 이 항목을 처리하는 중입니다' },
  ] as const;

  for (const { cause, phrase } of CONFLICT_CASES) {
    it(`충돌 원인 ${cause}에는 그 원인만의 문구와 「최신 불러오기」가 나온다`, async () => {
      const { user } = await openUserDetail([
        userUpdateRoute(1001, () =>
          jsonResponse({ conflictCause: cause, message: '' }, { status: 409 }),
        ),
      ]);

      await user.type(within(userFormPane()).getByRole('textbox', { name: '이름' }), 'Z');
      await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

      expect(await screen.findByText(new RegExp(phrase))).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '최신 불러오기' })).toBeInTheDocument();

      for (const other of CONFLICT_CASES) {
        if (other.cause === cause) continue;
        expect(screen.queryByText(new RegExp(other.phrase))).not.toBeInTheDocument();
      }
    });
  }

  /** 실패에도 폼을 닫으면 사용자는 자기가 무엇을 하려 했는지 잃는다. */
  it('저장에 실패해도 폼이 닫히지 않고 입력값이 남는다', async () => {
    const { user } = await openUserDetail([
      userUpdateRoute(1001, () =>
        validationErrorResponse([
          { scope: 'screen', code: 'STATE_LOCKED', message: '막혔습니다.' },
        ]),
      ),
    ]);

    await user.clear(within(userFormPane()).getByRole('textbox', { name: '이름' }));
    await user.type(within(userFormPane()).getByRole('textbox', { name: '이름' }), '합성 사용자 Z');
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    expect(await within(userFormPane()).findByText('막혔습니다.')).toBeInTheDocument();
    expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue(
      '합성 사용자 Z',
    );
  });
});

describe('UsersRolesScreen 등록', () => {
  /*
   * ⚠⚠ **이 describe 의 모든 등록 경로가 환경변수 기본값에 매여 있다.** 등록 폼은 초기
   * 비밀번호 칸을 `defaultInitialPassword()`로 채우고, 그 값이 화면 규칙(숫자+알파벳 8자
   * 이상)을 못 채우면 `handleSaveUser`가 요청을 아예 보내지 않는다(`screen.tsx`). 아래
   * `fillCreateForm`을 부르는 시험들(멱등 키만 실림 · 상태 코드 미포함 · 성공 후 이동 · 사용
   * 중지 부재)은 **초기 비밀번호 칸을 직접 채우지 않는다** — 즉 전부 「기본값이 규칙을
   * 통과한다」에 암묵적으로 매여 있다.
   *
   * 이 저장소에는 실제로 `apps/web/.env.local`이 있고 vite 는 모드와 무관하게 그것을 읽어
   * vitest 에도 싣는다. 누가 거기에 규칙을 어기는 값을 넣으면 위 네 시험이 **그 기계에서만**
   * 「초기 비밀번호가 이상해서」가 아니라 「요청이 아예 안 나갔다」는 엉뚱한 이유로 실패한다.
   * 그래서 이 describe 최상위에서 값을 합성 상수로 못 박는다 — 안쪽 `describe('초기
   * 비밀번호')`가 자기 갈래(환경변수 있음/없음/규칙 위반)를 재려고 다시 `vi.stubEnv`를 부르는
   * 것은 그대로 둔다(더 안쪽 stub 이 이 stub 을 덮어써도 맞는 동작이다).
   */
  const SYNTHETIC_PASSING_DEFAULT_PASSWORD = 'SynParentPw1';

  beforeEach(() => {
    vi.stubEnv('VITE_DEFAULT_INITIAL_PASSWORD', SYNTHETIC_PASSING_DEFAULT_PASSWORD);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const fillCreateForm = async (extraRoutes: StubRoute[] = []) => {
    const rendered = renderScreen([
      userListRoute(),
      departmentsRoute(),
      userDetailRoute(),
      ...extraRoutes,
    ]);

    await waitForUserList(rendered.requests);
    await rendered.user.click(screen.getByRole('button', { name: '사용자' }));
    await within(userFormPane()).findByRole('textbox', { name: '로그인 아이디' });

    await rendered.user.type(
      within(userFormPane()).getByRole('textbox', { name: '로그인 아이디' }),
      'SYN-LOGIN-09',
    );
    await rendered.user.type(
      within(userFormPane()).getByRole('textbox', { name: '이름' }),
      '합성 사용자 Z',
    );

    return rendered;
  };

  /* 사용자 추가 팝업(사용자 지시 2026-11-20 · #333) — 필수 칸이 차면 누를 수 있고, 사번을 적으면 등록 뒤 연결한다. */
  describe('팝업', () => {
    const workerDirectoryRoute = (items: object[]): StubRoute => ({
      match: (request) =>
        request.method === 'GET' && new URL(request.url).pathname === '/mdm/workers',
      respond: () => jsonResponse({ items, page: { page: 1, size: 2, total: items.length } }),
    });
    const workerLinkPutRoute = (): StubRoute => ({
      match: (request) =>
        request.method === 'PUT' && new URL(request.url).pathname === `${USERS_PATH}/1009/worker`,
      respond: () =>
        jsonResponse({ workerId: 8501, workerNo: 'SYN-W-01', workerName: '합성 작업자' }),
    });
    const FREE_WORKER = {
      workerId: 8501,
      workerNo: 'SYN-W-01',
      workerName: '합성 작업자',
      appUserId: null,
    };

    it('필수 칸이 비어 있으면 사용자 추가를 누를 수 없고, 다 차면 누를 수 있다', async () => {
      const { requests, user } = renderScreen([userListRoute(), departmentsRoute()]);

      await waitForUserList(requests);
      await user.click(screen.getByRole('button', { name: '사용자' }));
      const dialog = await screen.findByRole('dialog', { name: '사용자 추가' });

      expect(within(dialog).getByRole('button', { name: '사용자 추가' })).toBeDisabled();

      await user.type(
        within(dialog).getByRole('textbox', { name: '로그인 아이디' }),
        'SYN-LOGIN-09',
      );
      await user.type(within(dialog).getByRole('textbox', { name: '이름' }), '합성 사용자 Z');

      expect(within(dialog).getByRole('button', { name: '사용자 추가' })).toBeEnabled();
    });

    it('눈 아이콘으로 초기 비밀번호를 보고 숨긴다', async () => {
      const { user } = await fillCreateForm();
      const password = within(createDialog()).getByLabelText('초기 비밀번호');

      expect(password).toHaveAttribute('type', 'password');
      await user.click(within(createDialog()).getByRole('button', { name: '비밀번호 보기' }));
      expect(password).toHaveAttribute('type', 'text');
      await user.click(within(createDialog()).getByRole('button', { name: '비밀번호 숨기기' }));
      expect(password).toHaveAttribute('type', 'password');
    });

    it('사번을 적으면 등록한 뒤 그 계정에 작업자를 연결한다', async () => {
      const { requests, user } = await fillCreateForm([
        userCreateRoute(),
        workerDirectoryRoute([FREE_WORKER]),
        workerLinkPutRoute(),
      ]);

      await user.type(
        within(createDialog()).getByRole('textbox', { name: '연결할 작업자 사번' }),
        'SYN-W-01',
      );
      await user.click(within(createDialog()).getByRole('button', { name: '사용자 추가' }));

      await waitFor(() => {
        expect(
          requests.filter(
            (request) =>
              request.method === 'PUT' && request.url.pathname === `${USERS_PATH}/1009/worker`,
          ),
        ).toHaveLength(1);
      });
      const put = requests.find((request) => request.url.pathname === `${USERS_PATH}/1009/worker`);
      expect(JSON.parse(put?.body ?? '{}')).toEqual({ workerId: 8501 });
    });

    it('없는 사번이면 아무것도 만들지 않고 칸 아래에 이유를 낸다', async () => {
      const { requests, user } = await fillCreateForm([
        userCreateRoute(),
        workerDirectoryRoute([]),
      ]);

      await user.type(
        within(createDialog()).getByRole('textbox', { name: '연결할 작업자 사번' }),
        'NOPE',
      );
      await user.click(within(createDialog()).getByRole('button', { name: '사용자 추가' }));

      // 칸 설명(숨김)과 보이는 안내 줄, 두 곳에 같은 문장이 선다.
      expect(
        await within(createDialog()).findAllByText('재직 중인 작업자 사번이 없습니다.'),
      ).toHaveLength(2);
      expect(
        within(createDialog()).getByRole('textbox', { name: '연결할 작업자 사번' }),
      ).toHaveAccessibleDescription('재직 중인 작업자 사번이 없습니다.');
      expect(requests.some((request) => request.method === 'POST')).toBe(false);
    });
  });

  const createBodyOf = (requests: RecordedRequest[]): Record<string, unknown> => {
    const post = requests.find(
      (request) => request.method === 'POST' && request.url.pathname === USERS_PATH,
    );

    expect(post).toBeDefined();

    return JSON.parse(post?.body ?? '{}') as Record<string, unknown>;
  };

  it('등록 요청에 멱등 키만 실린다 — 아직 잠글 대상이 없다', async () => {
    const { requests, user } = await fillCreateForm([userCreateRoute()]);

    await user.click(within(createDialog()).getByRole('button', { name: '사용자 추가' }));

    await waitFor(() => {
      expect(requests.some((request) => request.method === 'POST')).toBe(true);
    });

    const post = requests.find((request) => request.method === 'POST');

    expect(post?.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(post?.headers.get('If-Match')).toBeNull();
  });

  /* 재직 상태는 「재직」이 미리 골라진 채 열린다(사용자 지시 2026-11-20 · #333) — 서버 기본값과 같은 값이 실린다. */
  it('등록 본문에 미리 골라진 재직 상태가 실린다', async () => {
    const { requests, user } = await fillCreateForm([userCreateRoute()]);

    await user.click(within(createDialog()).getByRole('button', { name: '사용자 추가' }));

    await waitFor(() => {
      expect(requests.some((request) => request.method === 'POST')).toBe(true);
    });
    expect(createBodyOf(requests).statusCode).toBe('EMPLOYED');
    expect(createBodyOf(requests).loginId).toBe('SYN-LOGIN-09');
  });

  it('등록에 성공하면 방금 만든 사용자가 열린다', async () => {
    const { requests, search, user } = await fillCreateForm([
      userCreateRoute(),
      userDetailRoute({ ...filledUserFixture, appUserId: 1009 }),
    ]);

    await user.click(within(createDialog()).getByRole('button', { name: '사용자 추가' }));

    await waitFor(() => {
      expect(new URLSearchParams(search()).get('usr')).toBe('1009');
    });
    expect(new URLSearchParams(search()).has('new')).toBe(false);
    expect(requests.length).toBeGreaterThan(0);
  });

  it('등록에는 사용 중지가 없다 — 아직 없는 자원을 중지할 수 없다', async () => {
    await fillCreateForm([userCreateRoute()]);

    expect(
      within(userFormPane()).queryByRole('button', { name: '사용 중지' }),
    ).not.toBeInTheDocument();
  });

  /**
   * 초기 비밀번호 칸의 화면 시험.
   *
   * ⚠⚠ **vite 는 모드와 무관하게 `.env.local`을 읽고 그 값이 vitest 에도 실린다.** 이 저장소에는
   * 이미 `apps/web/.env.local`이 있다 — 누가 거기에 `VITE_DEFAULT_INITIAL_PASSWORD`를 넣으면
   * **그 기계에서만** 아래 시험들이 갈린다. 그래서 기본값에 닿는 시험마다 `vi.stubEnv`로 값을 못
   * 박는다. **이 stub을 지우지 마라** — 지우면 이 그룹이 다시 기계 종속이 된다.
   */
  describe('초기 비밀번호', () => {
    /* 공개 저장소에 실리는 값이다 — 합성 접두 없이도 명백히 지어낸 값을 쓴다. */
    const SYNTHETIC_DEFAULT_PASSWORD = 'SynDefault-01';
    const SYNTHETIC_TYPED_PASSWORD = 'SynTyped02';

    const passwordErrorText = '초기 비밀번호는 숫자와 알파벳을 함께 넣어 8자 이상이어야 합니다.';
    const passwordRequiredText = '필수 입력 항목입니다.';

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    const openCreateForm = async () => {
      const rendered = renderScreen([userListRoute(), departmentsRoute(), userDetailRoute()]);

      await waitForUserList(rendered.requests);
      await rendered.user.click(screen.getByRole('button', { name: '사용자' }));
      await within(userFormPane()).findByLabelText('초기 비밀번호');

      return rendered;
    };

    const passwordBoxOf = (): HTMLElement => within(userFormPane()).getByLabelText('초기 비밀번호');

    it('등록 본문에 고친 초기 비밀번호가 실린다', async () => {
      const { requests, user } = await fillCreateForm([userCreateRoute()]);

      await user.clear(passwordBoxOf());
      await user.type(passwordBoxOf(), SYNTHETIC_TYPED_PASSWORD);
      await user.click(within(createDialog()).getByRole('button', { name: '사용자 추가' }));

      await waitFor(() => {
        expect(requests.some((request) => request.method === 'POST')).toBe(true);
      });
      expect(createBodyOf(requests).password).toBe(SYNTHETIC_TYPED_PASSWORD);
    });

    it('손대지 않으면 환경변수 기본값이 그대로 실린다', async () => {
      vi.stubEnv('VITE_DEFAULT_INITIAL_PASSWORD', SYNTHETIC_DEFAULT_PASSWORD);

      const { requests, user } = await fillCreateForm([userCreateRoute()]);

      expect(passwordBoxOf()).toHaveValue(SYNTHETIC_DEFAULT_PASSWORD);

      await user.click(within(createDialog()).getByRole('button', { name: '사용자 추가' }));

      await waitFor(() => {
        expect(requests.some((request) => request.method === 'POST')).toBe(true);
      });
      expect(createBodyOf(requests).password).toBe(SYNTHETIC_DEFAULT_PASSWORD);
    });

    /** 「환경변수가 없을 때」도 값을 못 박는다 — 빈 문자열을 명시한다. */
    it('환경변수가 없으면 코드 기본값이 실린다', async () => {
      vi.stubEnv('VITE_DEFAULT_INITIAL_PASSWORD', '');

      const { requests, user } = await fillCreateForm([userCreateRoute()]);

      expect(passwordBoxOf()).toHaveValue(FALLBACK_INITIAL_PASSWORD);

      await user.click(within(createDialog()).getByRole('button', { name: '사용자 추가' }));

      await waitFor(() => {
        expect(requests.some((request) => request.method === 'POST')).toBe(true);
      });
      expect(createBodyOf(requests).password).toBe(FALLBACK_INITIAL_PASSWORD);
    });

    it('폼을 열면 아직 손대지 않아 안내도 필수 표시도 없다', async () => {
      vi.stubEnv('VITE_DEFAULT_INITIAL_PASSWORD', SYNTHETIC_DEFAULT_PASSWORD);

      await openCreateForm();

      expect(passwordBoxOf()).toHaveValue(SYNTHETIC_DEFAULT_PASSWORD);
      expect(passwordBoxOf()).toBeValid();
      expect(within(userFormPane()).queryByText(passwordErrorText)).not.toBeInTheDocument();
      expect(within(userFormPane()).queryByText(passwordRequiredText)).not.toBeInTheDocument();
    });

    it('비우면 저장을 누르지 않아도 즉시 필수 안내가 서고 요청이 나가지 않는다', async () => {
      vi.stubEnv('VITE_DEFAULT_INITIAL_PASSWORD', SYNTHETIC_DEFAULT_PASSWORD);

      const { requests, user } = await openCreateForm();

      await user.clear(passwordBoxOf());

      await waitFor(() => {
        expect(within(userFormPane()).getByText(passwordRequiredText)).toBeInTheDocument();
      });
      expect(passwordBoxOf()).toBeInvalid();

      // 저장을 눌러도 화면 검증이 막아 요청을 보내지 않는다.
      await user.click(within(createDialog()).getByRole('button', { name: '사용자 추가' }));
      expect(requests.some((request) => request.method === 'POST')).toBe(false);
    });

    it('규칙을 어기는 값은 즉시 메시지가 뜨고 채우면 사라진다', async () => {
      vi.stubEnv('VITE_DEFAULT_INITIAL_PASSWORD', SYNTHETIC_DEFAULT_PASSWORD);

      const { user } = await openCreateForm();

      // 양성을 먼저 세운다 — 시작 값(환경변수 기본값)은 규칙을 통과한다.
      expect(passwordBoxOf()).toBeValid();

      await user.clear(passwordBoxOf());
      await user.type(passwordBoxOf(), 'aaaaaaaa'); // 알파벳뿐 — 숫자가 없어 규칙을 어긴다

      await waitFor(() => {
        expect(passwordBoxOf()).toBeInvalid();
      });
      expect(within(userFormPane()).getByText(passwordErrorText)).toBeInTheDocument();

      await user.type(passwordBoxOf(), '1'); // 숫자를 더해 조건을 채운다

      await waitFor(() => {
        expect(passwordBoxOf()).toBeValid();
      });
      expect(within(userFormPane()).queryByText(passwordErrorText)).not.toBeInTheDocument();
    });

    /**
     * `isPasswordTouched`를 `formState` 안에 둔 근거가 이것이다 — 별 상태로 두면 폼을 닫는 길
     * (여기서는 취소)에서 초기화를 잊을 수 있는데, 폼 값과 수명이 같으면 잊을 자리가 없다.
     */
    it('폼을 닫았다 다시 열면 앞선 흔적이 남지 않는다', async () => {
      vi.stubEnv('VITE_DEFAULT_INITIAL_PASSWORD', SYNTHETIC_DEFAULT_PASSWORD);

      const { user } = await openCreateForm();

      await user.clear(passwordBoxOf());
      await waitFor(() => {
        expect(within(userFormPane()).getByText(passwordRequiredText)).toBeInTheDocument();
      });

      await user.click(within(createDialog()).getByRole('button', { name: '취소' }));
      await waitFor(() => {
        expect(within(settingsPane()).queryByLabelText('초기 비밀번호')).not.toBeInTheDocument();
      });

      await user.click(screen.getByRole('button', { name: '사용자' }));
      const reopened = await within(userFormPane()).findByLabelText('초기 비밀번호');

      expect(reopened).toHaveValue(SYNTHETIC_DEFAULT_PASSWORD);
      expect(within(userFormPane()).queryByText(passwordRequiredText)).not.toBeInTheDocument();
    });

    it('수정 폼에는 칸이 없다', async () => {
      await openUserDetail([userUpdateRoute()]);

      expect(within(userFormPane()).queryByLabelText('초기 비밀번호')).not.toBeInTheDocument();
    });
  });
});

/**
 * `USER_CREATE_FORM_FIELDS`가 `USER_FORM_FIELDS`를 등록·수정으로 가른 것의 배선 시험.
 * `user-validation.test.ts`는 상수 배열만 단언한다 — 배열은 맞는데
 * `userCreateWrite`(`knownFields`) → `splitError` → `fieldErrors` 병합 → `UserFormPane` 렌더
 * 중 한 곳이 끊겨도 그 시험은 잡지 못한다. 이 describe 는 그 배선 전체를 화면까지 재는
 * 등록 모드 판이다 — 선례는 위 `describe('UsersRolesScreen 저장 실패')`의 `userName` 인라인
 * 시험(수정 모드)이고, 이 아래는 그 꼴을 등록 모드 · `password` 칸으로 옮긴 것이다.
 *
 * ⚠ **이 describe 는 `describe('UsersRolesScreen 등록')`의 `beforeEach` 밖에 있다** —
 * 환경변수 기본값에 기대지 않고 초기 비밀번호 칸을 직접 규칙 통과 값으로 채운다. 그래서
 * 여기서는 `vi.stubEnv`를 쓰지 않는다.
 */
describe('UsersRolesScreen 등록 저장 실패', () => {
  // 환경변수 기본값과 무관하게 규칙을 통과하는 값 — 이 describe 가 그 stub 에 기대지 않는 근거다.
  const SYNTHETIC_PASSING_PASSWORD = 'SynCreatePw1';

  // `initial-password.ts`의 `t.initialPasswordWeak(INITIAL_PASSWORD_MIN_LENGTH)` 실측(위 중첩
  // describe('초기 비밀번호')와 같은 문구 — 그쪽도 상수로 옮기지 않고 문구 그대로 못 박는다).
  const passwordErrorText = '초기 비밀번호는 숫자와 알파벳을 함께 넣어 8자 이상이어야 합니다.';

  const openFilledCreateForm = async (extraRoutes: StubRoute[]) => {
    const rendered = renderScreen([
      userListRoute(),
      departmentsRoute(),
      userDetailRoute(),
      ...extraRoutes,
    ]);

    await waitForUserList(rendered.requests);
    await rendered.user.click(screen.getByRole('button', { name: '사용자' }));
    await within(userFormPane()).findByRole('textbox', { name: '로그인 아이디' });

    await rendered.user.type(
      within(userFormPane()).getByRole('textbox', { name: '로그인 아이디' }),
      'SYN-LOGIN-10',
    );
    await rendered.user.type(
      within(userFormPane()).getByRole('textbox', { name: '이름' }),
      '합성 사용자 필드오류',
    );

    /*
     * 초기 비밀번호 칸은 가려진 칸이라 `role="textbox"`로 잡히지 않는다 — `getByLabelText`로
     * 찾는다. 환경변수 기본값에 기대지 않도록 명시로 규칙 통과 값을 채운다.
     */
    const passwordBox = within(userFormPane()).getByLabelText('초기 비밀번호');
    await rendered.user.clear(passwordBox);
    await rendered.user.type(passwordBox, SYNTHETIC_PASSING_PASSWORD);

    return rendered;
  };

  it('서버가 초기 비밀번호 칸에 낸 400은 그 칸 옆에 인라인으로 선다 — 배너로 새지 않는다', async () => {
    const serverMessage = '서버가 정한 초기 비밀번호 오류(합성).';
    const { user } = await openFilledCreateForm([
      userCreateRoute(() =>
        jsonResponse(
          {
            errors: [{ scope: 'field', field: 'password', code: 'RANGE', message: serverMessage }],
          },
          { status: 400 },
        ),
      ),
    ]);

    await user.click(within(createDialog()).getByRole('button', { name: '사용자 추가' }));

    // 인라인 — 그 칸 옆에 선다.
    expect(await within(userFormPane()).findByText(serverMessage)).toBeInTheDocument();
    expect(within(userFormPane()).getByLabelText('초기 비밀번호')).toBeInvalid();
    // 배너로 새지 않는다 — `AlertBanner`의 `variant="error"`만 `role="alert"`를 갖는다.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('서버 오류가 선 뒤 규칙을 어기는 값을 치면 로컬 문구가 그 서버 오류를 덮는다', async () => {
    const serverMessage = '서버가 정한 초기 비밀번호 오류(합성).';
    const { user } = await openFilledCreateForm([
      userCreateRoute(() =>
        jsonResponse(
          {
            errors: [{ scope: 'field', field: 'password', code: 'RANGE', message: serverMessage }],
          },
          { status: 400 },
        ),
      ),
    ]);

    await user.click(within(createDialog()).getByRole('button', { name: '사용자 추가' }));
    // 이 병합 순간에는 값이 화면 규칙을 통과한 채였다 — 파생값이 비어 서버 오류가 그대로 보인다
    // (screen.tsx 주석의 그 갈래).
    await within(userFormPane()).findByText(serverMessage);

    const passwordBox = within(userFormPane()).getByLabelText('초기 비밀번호');
    await user.clear(passwordBox);
    await user.type(passwordBox, 'aaaaaaaa'); // 알파벳뿐 — 숫자가 없어 규칙을 어긴다

    await waitFor(() => {
      expect(within(userFormPane()).getByText(passwordErrorText)).toBeInTheDocument();
    });
    expect(within(userFormPane()).queryByText(serverMessage)).not.toBeInTheDocument();

    /*
     * ⚠ 여기서 숫자를 더해 값이 다시 규칙을 통과해도 서버 문구는 돌아오지 않는다 —
     * `changeUserValues`(`screen.tsx`)가 이 칸을 고칠 때마다
     * `activeUserWrite.clearFieldError('password')`를 불러 서버 필드 오류 자체를 지우기
     * 때문이다. 「값이 규칙을 통과하면 파생값이 비어 서버 오류가 다시 보인다」는 병합 순서는
     * **아직 아무도 그 칸을 고치지 않은 순간**(위 시험이 잰 400 직후)에만 관찰된다 — 한 번
     * 고치고 나면 지울 서버 오류 자체가 남아 있지 않다.
     */
    await user.type(passwordBox, '1');
    await waitFor(() => {
      expect(within(userFormPane()).queryByText(passwordErrorText)).not.toBeInTheDocument();
    });
    expect(within(userFormPane()).queryByText(serverMessage)).not.toBeInTheDocument();
  });
});

describe('UsersRolesScreen 사용 중지', () => {
  const openDeactivateDialog = async (extraRoutes: StubRoute[] = []) => {
    const rendered = await openUserDetail(extraRoutes);

    await rendered.user.click(within(userFormPane()).getByRole('button', { name: '사용 중지' }));
    await screen.findByRole('dialog');

    return rendered;
  };

  /** 닫힌 창을 남겨 두면 지난 값이 그대로 살아 있다. */
  it('창은 열기 전에는 DOM에 없다', async () => {
    await openUserDetail([userDeactivateRoute()]);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/로그인할 수 없습니다/)).not.toBeInTheDocument();
  });

  /* 대상 · 질문 · 경고 라벨(사용자 시안 2026-11-20 · #333). */
  it('창이 대상과 로그인 불가를 밝히고 건수를 내지 않는다', async () => {
    await openDeactivateDialog([userDeactivateRoute()]);

    const dialog = screen.getByRole('dialog', { name: '계정 사용 중지' });

    expect(within(dialog).getByText('사용 중지 대상')).toBeInTheDocument();
    expect(within(dialog).getByText(/로그인할 수 없습니다/)).toBeInTheDocument();
    expect(dialog.textContent).not.toMatch(/\d+\s*건/);
    // 사용자 지시(2026-09-18) — 사용자 사용 중지 창에는 오른쪽 위 X 가 없다.
    expect(within(dialog).queryByRole('button', { name: '닫기' })).not.toBeInTheDocument();
  });

  it('확인 요청에 멱등 키와 상세 경로의 잠금 토큰이 둘 다 실린다', async () => {
    const { requests, user } = await openDeactivateDialog([userDeactivateRoute()]);

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }));

    await waitFor(() => {
      expect(requests.some((request) => request.url.pathname.endsWith(':deactivate'))).toBe(true);
    });

    const action = requests.find((request) => request.url.pathname.endsWith(':deactivate'));

    expect(action?.headers.get('Idempotency-Key')).toMatch(UUID);
    // 액션 경로에는 ETag가 보관되지 않는다 — 그 경로로 꺼내면 언제나 비어 있다.
    expect(action?.headers.get('If-Match')).toBe('W/"7"');
  });

  it('성공하면 창이 닫히고 목록과 상세를 다시 조회한다', async () => {
    const { requests, user } = await openDeactivateDialog([userDeactivateRoute()]);

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(userRequests(requests).length).toBeGreaterThan(1);
    });
  });

  /** 닫으면 사용자는 무엇이 막았는지 모른 채 같은 버튼을 다시 누른다. */
  it('실패하면 창이 닫히지 않고 배너가 창 안에 나온다', async () => {
    const { user } = await openDeactivateDialog([
      userDeactivateRoute(1001, () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '중지할 수 없습니다.' }] },
          { status: 400 },
        ),
      ),
    ]);

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }));

    expect(
      await within(screen.getByRole('dialog')).findByText('중지할 수 없습니다.'),
    ).toBeInTheDocument();
  });

  /* 사용자 결정(2026-12-07 · omf-all-around#457) — 미사용이면 「사용 중지」 자리에 「사용 재개」. */
  it('이미 미사용인 사용자는 사용 중지 대신 사용 재개가 서고 표제에 「미사용」이 붙는다', async () => {
    await openUserDetail([userDeactivateRoute(1003)], {
      ...filledUserFixture,
      appUserId: 1003,
      isActive: false,
    });

    expect(
      within(userFormPane()).queryByRole('button', { name: '사용 중지' }),
    ).not.toBeInTheDocument();
    expect(within(userFormPane()).getByRole('button', { name: '사용 재개' })).toBeEnabled();
    expect(
      within(userFormPane()).getByRole('heading', { name: '사용자 상세 정보' }).parentElement,
    ).toHaveTextContent('미사용');
  });
});

describe('UsersRolesScreen 사용 재개', () => {
  const inactiveUser: AppUser = { ...filledUserFixture, appUserId: 1003, isActive: false };

  const openActivateDialog = async (extraRoutes: StubRoute[] = [userActivateRoute()]) => {
    const rendered = await openUserDetail(extraRoutes, inactiveUser);

    await rendered.user.click(within(userFormPane()).getByRole('button', { name: '사용 재개' }));
    await screen.findByRole('dialog');

    return rendered;
  };

  it('창이 사용 중지 창과 같은 꼴로 대상과 다시 로그인할 수 있음을 밝힌다', async () => {
    await openActivateDialog();

    const dialog = screen.getByRole('dialog', { name: '계정 사용 재개' });

    expect(within(dialog).getByText('사용 재개 대상')).toBeInTheDocument();
    expect(within(dialog).getByText(/다시 로그인할 수 있습니다/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: '닫기' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '취소' })).toBeInTheDocument();
  });

  it('확인하면 :activate 에 멱등 키와 상세 경로의 잠금 토큰이 실리고, 창이 닫히며 다시 조회한다', async () => {
    const { requests, user } = await openActivateDialog();

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 재개' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const action = requests.find((request) => request.url.pathname.endsWith(':activate'));

    expect(action?.url.pathname).toBe('/app/users/1003:activate');
    expect(action?.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(action?.headers.get('If-Match')).toBe('W/"7"');
    expect(requests.some((request) => request.url.pathname.endsWith(':deactivate'))).toBe(false);
    await waitFor(() => {
      expect(detailRequests(requests, 1003).length).toBeGreaterThan(1);
    });
  });

  it('취소하면 요청을 보내지 않는다', async () => {
    const { requests, user } = await openActivateDialog();

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '취소' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests.some((request) => request.url.pathname.endsWith(':activate'))).toBe(false);
  });

  it('실패하면 창이 닫히지 않고 배너가 창 안에 나온다', async () => {
    const { user } = await openActivateDialog([
      userActivateRoute(1003, () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '재개할 수 없습니다.' }] },
          { status: 400 },
        ),
      ),
    ]);

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 재개' }));

    expect(
      await within(screen.getByRole('dialog')).findByText('재개할 수 없습니다.'),
    ).toBeInTheDocument();
  });
});

describe('UsersRolesScreen 비밀번호 초기화', () => {
  const resetRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
    requests.filter((request) => request.url.pathname.endsWith(':reset-password'));

  const confirmReset = async (extraRoutes: StubRoute[] = [userResetPasswordRoute()]) => {
    const rendered = await openUserDetail(extraRoutes);

    await rendered.user.click(
      within(userFormPane()).getByRole('button', { name: '비밀번호 초기화' }),
    );
    await rendered.user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '비밀번호 초기화' }),
    );

    return rendered;
  };

  it('확인 전에는 요청하지 않는다 — 취소하면 아무것도 나가지 않는다', async () => {
    const { requests, user } = await openUserDetail([userResetPasswordRoute()]);

    await user.click(within(userFormPane()).getByRole('button', { name: '비밀번호 초기화' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '취소' }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(resetRequests(requests)).toHaveLength(0);
  });

  /** 계약이 멱등 키만 요구한다 — 잠금 토큰 파라미터가 없다. */
  it('요청에 멱등 키만 싣고 본문·잠금 토큰이 없다', async () => {
    const { requests } = await confirmReset();

    await waitFor(() => {
      expect(resetRequests(requests)).toHaveLength(1);
    });

    const action = resetRequests(requests)[0];

    expect(action?.url.pathname).toBe('/app/users/1001:reset-password');
    expect(action?.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(action?.headers.get('If-Match')).toBeNull();
  });

  it('성공하면 받은 임시 비밀번호를 한 번 보여 주고, 닫으면 사라진다', async () => {
    const { user } = await confirmReset();

    const dialog = await screen.findByRole('dialog', { name: '임시 비밀번호' });

    expect(within(dialog).getByText('SynTmp9x2k')).toBeInTheDocument();
    expect(within(dialog).getByText('SYN-LOGIN-01')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: '닫기' }));

    await waitFor(() => {
      expect(screen.queryByText('SynTmp9x2k')).not.toBeInTheDocument();
    });
  });

  /** 서버는 사용자 행을 바꾸지 않는다 — 상세를 다시 부르면 편집 중이던 폼이 되돌아간다. */
  it('초기화해도 상세를 다시 조회하지 않아 편집 중이던 값이 남는다', async () => {
    const { requests, user } = await openUserDetail([userResetPasswordRoute()]);

    const name = within(userFormPane()).getByRole('textbox', { name: '이름' });
    await user.clear(name);
    await user.type(name, '편집 중 이름');
    const detailCount = detailRequests(requests).length;

    await user.click(within(userFormPane()).getByRole('button', { name: '비밀번호 초기화' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '비밀번호 초기화' }),
    );
    await screen.findByText('SynTmp9x2k');

    expect(detailRequests(requests)).toHaveLength(detailCount);
    expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue(
      '편집 중 이름',
    );
  });

  it('실패하면 확인 창이 닫히지 않고 배너가 창 안에 나온다', async () => {
    await confirmReset([
      userResetPasswordRoute(1001, () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'FORBIDDEN', message: '권한이 없습니다.' }] },
          { status: 403 },
        ),
      ),
    ]);

    const dialog = screen.getByRole('dialog');

    /* omf-all-around#242 — 봉투에 담긴 403 은 할 일(권한 요청)을 먼저 말하고 서버 사유를 덧붙인다. */
    expect(
      await within(dialog).findByText(
        '이 작업을 수행할 권한이 없습니다. 권한이 필요하면 담당자에게 문의하세요.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('권한이 없습니다.')).toBeInTheDocument();
    expect(screen.queryByText('SynTmp9x2k')).not.toBeInTheDocument();
  });
});

describe('UsersRolesScreen 초안 수명', () => {
  /** 편집 중에 캐시가 갱신돼도 값이 되돌아가면 사용자는 자기가 쓰던 것을 잃는다. */
  it('편집 중 목록 캐시가 갱신돼도 폼의 값이 되돌아가지 않는다', async () => {
    const { requests, user } = await openUserDetail([userUpdateRoute()]);

    await user.clear(within(userFormPane()).getByRole('textbox', { name: '이름' }));
    await user.type(within(userFormPane()).getByRole('textbox', { name: '이름' }), '합성 사용자 Z');

    // 목록만 다시 조회한다 — 상세 응답 객체는 그대로다.
    await user.click(within(userSearchPane()).getByRole('checkbox', { name: '미사용 포함' }));
    /* 편집 중이라 먼저 묻는다(#333) — 나가기를 고르면 조건이 걸린다. */
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );
    await waitFor(() => {
      expect(userRequests(requests).length).toBeGreaterThan(1);
    });

    // 조건이 바뀌면 선택이 사라지는 것이 규칙이라 폼 자체가 닫힌다 — 값이 서버 값으로 되돌아 남지 않는다.
    expect(screen.queryByRole('textbox', { name: '이름' })).not.toBeInTheDocument();
  });

  /**
   * 뒤로가기·주소 손 편집·공유 링크가 밟는 길이다. **클릭 핸들러의 정리를 하나도 거치지 않는다.**
   *
   * 그리고 **한 번 본 사용자로 되돌아가는 경우**를 밟는다 — 상세가 이미 캐시에 있어
   * 「불러오는 중」이 한 번도 지나가지 않는다. 그 빈틈이 없으면 초안을 다시 세우는 판정은
   * **출처 비교뿐**이라, 비교가 없으면 앞 사용자의 값이 그대로 남는다.
   */
  it('이미 본 사용자로 주소를 직접 되돌려도 폼이 그 사용자의 값으로 다시 세워진다', async () => {
    const nameBox = () => within(userFormPane()).getByRole('textbox', { name: '이름' });

    const { goTo, user } = await openUserDetail([
      userDetailRoute({ ...filledUserFixture, appUserId: 1002, userName: '합성 사용자 B' }),
      userRolesRoute(1002, []),
      userDataScopesRoute(1002, []),
    ]);

    // 1002를 한 번 열어 상세를 캐시에 올린다.
    goTo(`${ROUTE}?usr=1002`);
    await waitFor(() => {
      expect(nameBox()).toHaveValue('합성 사용자 B');
    });

    goTo(`${ROUTE}?usr=1001`);
    await waitFor(() => {
      expect(nameBox()).toHaveValue('합성 사용자 A');
    });

    await user.clear(nameBox());
    await user.type(nameBox(), '고치던 값');

    // 캐시가 더워 「불러오는 중」이 지나가지 않는다.
    goTo(`${ROUTE}?usr=1002`);

    await waitFor(() => {
      expect(nameBox()).toHaveValue('합성 사용자 B');
    });
  });

  /**
   * **대상이 그대로인 채 서버 값만 바뀌는 유일한 길**이다. 편집 대상에 묶인 정리는 여기서 돌지 않으므로
   * 초안을 다시 세우는 판정은 **출처 비교뿐**이다.
   *
   * 충돌 배너가 「최신 내용을 불러오면 입력한 내용은 사라집니다」라고 약속하므로,
   * 다시 세우지 않으면 화면이 그 약속을 어긴다 — 사용자는 남의 값 위에 자기 값을 덮어쓰게 된다.
   */
  it('충돌 뒤 「최신 불러오기」를 누르면 폼이 서버의 최신 값으로 다시 세워진다', async () => {
    let serverName = '합성 사용자 A';

    const { requests, user } = renderScreen(
      [
        userListRoute(),
        departmentsRoute(),
        {
          match: (request) => isGet(request, `${USERS_PATH}/1001`),
          respond: () =>
            jsonResponse(
              { appUser: { ...filledUserFixture, userName: serverName }, editability: EDITABLE },
              { headers: { ETag: 'W/"7"' } },
            ),
        },
        userUpdateRoute(1001, () =>
          jsonResponse({ conflictCause: 'user', message: '' }, { status: 409 }),
        ),
      ],
      '?usr=1001',
    );

    await waitForUserList(requests);
    const nameBox = () => within(userFormPane()).getByRole('textbox', { name: '이름' });
    await waitFor(() => {
      expect(nameBox()).toHaveValue('합성 사용자 A');
    });

    await user.clear(nameBox());
    await user.type(nameBox(), '내가 고치던 값');
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));
    await screen.findByText(/다른 사용자가 먼저 저장했습니다/);

    // 그동안 남이 저장해 둔 값.
    serverName = '남이 저장한 이름';
    await user.click(screen.getByRole('button', { name: '최신 불러오기' }));

    await waitFor(() => {
      expect(nameBox()).toHaveValue('남이 저장한 이름');
    });
  });

  it('다른 사용자를 고르면 폼이 그 사용자의 값으로 다시 세워진다', async () => {
    const { user } = await openUserDetail([
      userDetailRoute({ ...filledUserFixture, appUserId: 1002, userName: '합성 사용자 B' }),
    ]);

    await user.clear(within(userFormPane()).getByRole('textbox', { name: '이름' }));
    await user.type(within(userFormPane()).getByRole('textbox', { name: '이름' }), '고치던 값');

    await user.click(within(userListPane()).getByRole('button', { name: 'SYN-LOGIN-02' }));
    /* 저장하지 않은 변경이 있어 먼저 묻는다(omf-all-around#333) — 버리기를 고르면 옮긴다. */
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );

    await waitFor(() => {
      expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue(
        '합성 사용자 B',
      );
    });
  });

  /** #358 — 저장하지 않은 변경을 두고 다른 화면(사이드바 · 뒤로가기)으로 가도 같은 창으로 묻는다. */
  it('고치던 중 다른 화면으로 가면 묻고, 계속 편집은 남고 나가기는 옮긴다', async () => {
    const { goTo, pathname, user } = await openUserDetail();

    await user.clear(within(userFormPane()).getByRole('textbox', { name: '이름' }));
    await user.type(within(userFormPane()).getByRole('textbox', { name: '이름' }), '고치던 값');

    goTo('/system/approval-route');
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '계속 편집' },
      ),
    );
    expect(pathname()).toBe(ROUTE);
    expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue('고치던 값');

    goTo('/system/approval-route');
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );
    await waitFor(() => expect(pathname()).toBe('/system/approval-route'));
  });

  /** omf-all-around#333 — 저장하지 않은 변경이 사용자 전환으로 말없이 사라지지 않는다. */
  it('고치던 중 다른 사용자를 고르고 「계속 편집」을 누르면 그대로 남는다', async () => {
    const { requests, user } = await openUserDetail([
      userDetailRoute({ ...filledUserFixture, appUserId: 1002, userName: '합성 사용자 B' }),
    ]);

    await user.clear(within(userFormPane()).getByRole('textbox', { name: '이름' }));
    await user.type(within(userFormPane()).getByRole('textbox', { name: '이름' }), '고치던 값');
    const detailCalls = requests.filter((request) => request.url.pathname.endsWith('/1002')).length;

    await user.click(within(userListPane()).getByRole('button', { name: 'SYN-LOGIN-02' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '계속 편집' },
      ),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue('고치던 값');
    expect(requests.filter((request) => request.url.pathname.endsWith('/1002')).length).toBe(
      detailCalls,
    );
  });
});

/**
 * 창·오류의 수명이 **편집 대상**에 묶여 있는지 본다.
 *
 * 클릭 핸들러에만 정리를 두면 뒤로가기·주소 손 편집·공유 링크가 핸들러를 거치지 않고 샌다.
 * 그 경로에서 창이 살아남으면 **A를 중지하려고 연 창이 B를 중지한다** — 쓰기 대상은 지금 주소를
 * 읽기 때문이다. 계약에 되살리는 오퍼레이션이 없어 복구 경로가 없다.
 */
describe('UsersRolesScreen 창·오류의 수명', () => {
  const USER_B: AppUser = { ...filledUserFixture, appUserId: 1002, userName: '합성 사용자 B' };

  const openDialogOnUserA = async (extraRoutes: StubRoute[] = []) => {
    const rendered = await openUserDetail([
      userDetailRoute(USER_B, { etag: 'W/"1002"' }),
      userDeactivateRoute(1001),
      userDeactivateRoute(1002),
      userRolesRoute(1002, []),
      userDataScopesRoute(1002, []),
      ...extraRoutes,
    ]);

    await rendered.user.click(within(userFormPane()).getByRole('button', { name: '사용 중지' }));
    await screen.findByRole('dialog');

    return rendered;
  };

  /** 가장 심각한 갈래 — 어느 경로로 요청이 나갔는지까지 봐야 대상이 갈리는 문제를 잡는다. */
  it('창을 연 채 주소로 다른 사용자에 가면 창이 닫히고 아무 요청도 나가지 않는다', async () => {
    const { requests, goTo } = await openDialogOnUserA();

    goTo(`${ROUTE}?usr=1002`);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(requests.some((request) => request.url.pathname.endsWith(':deactivate'))).toBe(false);
  });

  it('그 뒤 다시 중지하면 지금 보고 있는 사용자에게만 나간다', async () => {
    const { requests, goTo, user } = await openDialogOnUserA();

    goTo(`${ROUTE}?usr=1002`);
    await waitFor(() => {
      expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue(
        '합성 사용자 B',
      );
    });

    await user.click(within(userFormPane()).getByRole('button', { name: '사용 중지' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '사용 중지' }),
    );

    await waitFor(() => {
      expect(requests.some((request) => request.url.pathname.endsWith(':deactivate'))).toBe(true);
    });

    const actions = requests.filter((request) => request.url.pathname.endsWith(':deactivate'));

    expect(actions).toHaveLength(1);
    expect(actions[0]?.url.pathname).toBe('/app/users/1002:deactivate');
    expect(actions[0]?.headers.get('If-Match')).toBe('W/"1002"');
  });

  /** 선택이 사라진 주소에서 창이 남으면 존재하지 않는 번호로 요청이 나간다. */
  it('창을 연 채 선택 없는 주소로 가면 창이 닫히고 번호 없는 요청이 나가지 않는다', async () => {
    const { requests, goTo } = await openDialogOnUserA();

    goTo(ROUTE);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(requests.some((request) => request.url.pathname.includes('/app/users/0'))).toBe(false);
    expect(requests.some((request) => request.url.pathname.endsWith(':deactivate'))).toBe(false);
  });

  it('앞 사용자의 인라인 오류가 다음 사용자의 폼에 따라오지 않는다', async () => {
    const { goTo, user } = await openUserDetail([
      userDetailRoute(USER_B, { etag: 'W/"1002"' }),
      userRolesRoute(1002, []),
      userDataScopesRoute(1002, []),
      userUpdateRoute(),
    ]);

    await user.clear(within(userFormPane()).getByRole('textbox', { name: '이름' }));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));
    await within(userFormPane()).findByText('필수 입력 항목입니다.');

    goTo(`${ROUTE}?usr=1002`);

    await waitFor(() => {
      expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue(
        '합성 사용자 B',
      );
    });
    expect(within(userFormPane()).queryByText('필수 입력 항목입니다.')).not.toBeInTheDocument();
  });

  it('앞 사용자의 저장 실패 배너가 다음 사용자의 폼 위에 남지 않는다', async () => {
    const { goTo, user } = await openUserDetail([
      userDetailRoute(USER_B, { etag: 'W/"1002"' }),
      userRolesRoute(1002, []),
      userDataScopesRoute(1002, []),
      userUpdateRoute(1001, () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '앞 사용자의 실패.' }] },
          { status: 400 },
        ),
      ),
    ]);

    await user.type(within(userFormPane()).getByRole('textbox', { name: '이름' }), 'Z');
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));
    await within(userFormPane()).findByText('앞 사용자의 실패.');

    goTo(`${ROUTE}?usr=1002`);

    await waitFor(() => {
      expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue(
        '합성 사용자 B',
      );
    });
    expect(screen.queryByText('앞 사용자의 실패.')).not.toBeInTheDocument();
  });

  /**
   * 짝이 되는 반대쪽 — **같은 대상이면 닫지 않는다.**
   * 아무 렌더에나 정리가 돌면 창이 열리자마자 사라져 사용자가 확인을 누를 수 없다.
   */
  it('같은 사용자를 다시 고르면 창이 닫히지 않는다', async () => {
    const { goTo } = await openDialogOnUserA();

    goTo(`${ROUTE}?usr=1001`);
    await waitFor(() => {
      expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue(
        '합성 사용자 A',
      );
    });

    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  /**
   * 편집 대상 판정의 **등록 폼 쪽 절반**. 고른 사용자가 없는 상태에서 `new`만 켜졌다 꺼지므로
   * 선택 번호만 보면 「아무것도 안 바뀐 것」으로 읽혀 앞선 실패가 그대로 남는다.
   *
   * 등록 폼을 닫는 자리에서 오류를 직접 비우던 코드를 걷어내고 이 규칙에 그 몫을 넘겼으므로,
   * 이 경로가 실제로 정리되는지를 여기서 고정한다.
   */
  it('등록에 실패한 뒤 폼을 닫았다 다시 열면 앞선 실패 배너가 없다', async () => {
    const { requests, user } = renderScreen([
      userListRoute(),
      departmentsRoute(),
      userCreateRoute(() =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '등록이 막혔습니다.' }] },
          { status: 400 },
        ),
      ),
    ]);

    await waitForUserList(requests);
    await user.click(screen.getByRole('button', { name: '사용자' }));

    await user.type(
      await within(userFormPane()).findByRole('textbox', { name: '로그인 아이디' }),
      'SYN-LOGIN-09',
    );
    await user.type(within(userFormPane()).getByRole('textbox', { name: '이름' }), '합성 사용자 Z');
    await user.click(within(createDialog()).getByRole('button', { name: '사용자 추가' }));
    await within(userFormPane()).findByText('등록이 막혔습니다.');

    await user.click(within(createDialog()).getByRole('button', { name: '취소' }));
    await user.click(screen.getByRole('button', { name: '사용자' }));

    await within(userFormPane()).findByRole('textbox', { name: '로그인 아이디' });
    expect(screen.queryByText('등록이 막혔습니다.')).not.toBeInTheDocument();
    expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue('');
  });

  /**
   * 결과를 기다리는 동안 창이 사라지면 사용자는 무엇이 진행 중인지 잃는다(계획 §12-15 후단).
   *
   * 응답 본문을 끝내지 않는 흐름으로 두어 **요청이 실제로 떠 있는 상태**를 만든다 —
   * 곧바로 응답하면 성공 처리가 끼어들어 「진행 중」을 한 번도 지나가지 않는다.
   */
  it('중지 요청이 진행되는 동안 창이 닫히지 않는다', async () => {
    const neverEndingResponse = (): Response =>
      new Response(
        new ReadableStream({
          start() {
            /* 끝내지 않는다 — 요청이 진행 중인 상태를 유지한다. */
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    const { user } = await openUserDetail([
      {
        match: (request) =>
          request.method === 'POST' && new URL(request.url).pathname.endsWith(':deactivate'),
        respond: neverEndingResponse,
      },
    ]);

    await user.click(within(userFormPane()).getByRole('button', { name: '사용 중지' }));
    const dialog = await screen.findByRole('dialog');

    await user.click(within(dialog).getByRole('button', { name: '사용 중지' }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    // 연타로 요청이 두 번 나가지 않는다.
    expect(
      within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }),
    ).toBeDisabled();
  });
});

const roleAssignPane = (): HTMLElement => screen.getByRole('region', { name: '사용자 역할' });

const roleCheckbox = (name: string): HTMLElement =>
  within(roleAssignPane()).getByRole('checkbox', { name });

const userRolesRequests = (requests: RecordedRequest[], appUserId = 1001): RecordedRequest[] =>
  requestsTo(requests, userRolesPath(appUserId));

const roleAssignBodyOf = (
  requests: RecordedRequest[],
  appUserId = 1001,
): { roleIds?: number[] } => {
  const put = userRolesRequests(requests, appUserId).find((request) => request.method === 'PUT');

  expect(put).toBeDefined();

  return JSON.parse(put?.body ?? '{}') as { roleIds?: number[] };
};

/** 확인칸이 실제로 그려진 뒤에야 조작할 수 있다 — 선택 목록과 부여분이 둘 다 있어야 한다. */
const openRoleAssign = async (
  extraRoutes: StubRoute[] = [],
  appUser: AppUser = filledUserFixture,
  options: { etag?: string | null } = {},
) => {
  const rendered = await openUserDetail(extraRoutes, appUser, options);

  await screen.findByRole('region', { name: '사용자 역할' });
  await waitFor(() => {
    expect(within(roleAssignPane()).getAllByRole('checkbox').length).toBeGreaterThan(0);
  });

  return rendered;
};

describe('UsersRolesScreen 역할 부여', () => {
  it('사용자를 고르면 부여분을 조회하고 체크 상태가 그 결과와 일치한다', async () => {
    const { requests } = await openRoleAssign([roleAssignRoute()]);

    expect(userRolesRequests(requests).filter((request) => request.method === 'GET')).toHaveLength(
      1,
    );
    expect(roleCheckbox('합성 역할 A')).toBeChecked();
    expect(roleCheckbox('합성 역할 B')).not.toBeChecked();
  });

  /** 누구에게 주는 것인지 알 수 없는 자리에 빈 페인을 두면 「여기서 무언가 된다」고 읽힌다. */
  it('고르기 전에는 페인이 없고 부여분을 조회하지도 않는다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()]);

    await waitForUserList(requests);

    expect(screen.queryByRole('region', { name: '사용자 역할' })).not.toBeInTheDocument();
    expect(userRolesRequests(requests)).toHaveLength(0);
  });

  it('등록 중에는 페인이 없다 — 아직 부여할 대상이 없다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()], '?new=user');

    await waitForUserList(requests);

    expect(screen.queryByRole('region', { name: '사용자 역할' })).not.toBeInTheDocument();
    expect(userRolesRequests(requests)).toHaveLength(0);
  });

  /** 계약이 전체 치환이다 — 바뀐 것만 실으면 나머지가 전부 회수된다. */
  it('저장 본문이 최종 상태 전체이고 순서는 고른 순서가 아니라 선택 목록 순서다', async () => {
    const { requests, user } = await openRoleAssign([roleAssignRoute()]);

    await user.click(roleCheckbox('합성 역할 B'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(userRolesRequests(requests).some((request) => request.method === 'PUT')).toBe(true);
    });
    // 나중에 체크한 5002가 목록 순서에 따라 가운데로 들어간다.
    expect(roleAssignBodyOf(requests).roleIds).toEqual([5001, 5002, 5003]);
  });

  it('체크를 하나 풀어도 나머지가 전부 실린다', async () => {
    const { requests, user } = await openRoleAssign([roleAssignRoute()]);

    await user.click(roleCheckbox('합성 역할 A'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(userRolesRequests(requests).some((request) => request.method === 'PUT')).toBe(true);
    });
    expect(roleAssignBodyOf(requests).roleIds).toEqual([5003]);
  });

  /**
   * **부여·회수 형이라 낙관적 잠금이 없다**(계약에 `If-Match` 파라미터 자체가 없다).
   * 마스터 형 쓰기를 그대로 베끼면 계약에 없는 헤더가 나가고, 토큰을 찾지 못해
   * 저장이 **시작조차 하지 않는다**.
   */
  it('치환 요청에 멱등 키가 실리고 잠금 토큰은 실리지 않는다', async () => {
    const { requests, user } = await openRoleAssign([roleAssignRoute()]);

    await user.click(roleCheckbox('합성 역할 B'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(userRolesRequests(requests).some((request) => request.method === 'PUT')).toBe(true);
    });

    const put = userRolesRequests(requests).find((request) => request.method === 'PUT');

    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(put?.headers.get('If-Match')).toBeNull();
  });

  /**
   * **낙관적 잠금이 없다는 것은 헤더 하나의 문제가 아니다.** 잠금 토큰을 꺼낼 경로를 넘기면
   * 토큰이 없을 때 훅이 요청을 **보내지 않고 멈춘다** — 저장을 눌러도 아무 일이 없는 상태가 된다.
   * 상세 응답에 `ETag`가 없는 상황이 그 갈래를 드러낸다.
   */
  it('상세에 잠금 토큰이 없어도 치환 저장이 그대로 나간다', async () => {
    const { requests, user } = await openRoleAssign([roleAssignRoute()], filledUserFixture, {
      etag: null,
    });

    await user.click(roleCheckbox('합성 역할 B'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(userRolesRequests(requests).some((request) => request.method === 'PUT')).toBe(true);
    });
    expect(
      within(roleAssignPane()).queryByText(/최신 정보를 불러오는 중입니다/),
    ).not.toBeInTheDocument();
  });

  /** 빼 버리면 저장할 때 그 부여가 조용히 사라진다. */
  it('미사용 역할은 목록에 남고 잠기며 저장 본문에도 그대로 실린다', async () => {
    const { requests, user } = await openRoleAssign([roleAssignRoute()]);

    const inactive = roleCheckbox('합성 역할 C (미사용)');

    expect(inactive).toBeChecked();
    expect(inactive).toBeDisabled();

    await user.click(roleCheckbox('합성 역할 B'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(userRolesRequests(requests).some((request) => request.method === 'PUT')).toBe(true);
    });
    expect(roleAssignBodyOf(requests).roleIds).toContain(5003);
  });

  it('부여되지 않은 미사용 역할은 확인칸이 서지 않는다', async () => {
    await openRoleAssign([roleAssignRoute(), userRolesRoute(1001, [])]);

    expect(
      within(roleAssignPane()).queryByRole('checkbox', { name: /SYN-ROLE-03/ }),
    ).not.toBeInTheDocument();
  });

  /**
   * **역할 선택 목록은 이 구획의 보조가 아니라 내용 그 자체다.**
   * 못 불러왔을 때 빈 상태를 내면 「역할이 등록되면 여기에서 부여할 수 있습니다」가 되어
   * **없는 사실을 단정한다** — 역할이 없는 것이 아니라 못 불러온 것이고,
   * 이 사용자에게 이미 부여된 역할이 있을 수도 있다(부여분 조회는 성공했다).
   */
  it('역할 선택 목록 조회가 실패하면 빈 상태가 아니라 조회 실패 배너가 나온다', async () => {
    const { requests } = await openUserDetail([
      {
        match: (request) => isGet(request, ROLES_PATH),
        respond: () => jsonResponse({}, { status: 500 }),
      },
    ]);

    const pane = await screen.findByRole('region', { name: '사용자 역할' });

    await waitFor(() => {
      expect(within(pane).getByText(/잠시 뒤 재시도하세요/)).toBeInTheDocument();
    });

    expect(
      within(roleAssignPane()).queryByText('고를 수 있는 역할이 없습니다'),
    ).not.toBeInTheDocument();
    expect(within(roleAssignPane()).queryAllByRole('checkbox')).toHaveLength(0);
    // 같은 뜻의 경고를 겹쳐 내지 않는다 — 배너 둘이 서면 다른 두 가지 일로 읽힌다.
    expect(
      within(roleAssignPane()).queryByText(/선택 목록을 불러오지 못했습니다/),
    ).not.toBeInTheDocument();
    expect(requests.length).toBeGreaterThan(0);
  });

  /** 조회 실패에 사용자가 할 수 있는 조치는 재시도뿐이다 — 눌러야 실제로 다시 조회한다. */
  it('역할 선택 목록 조회 실패의 「다시 시도」가 실제로 다시 조회한다', async () => {
    const { requests, user } = await openUserDetail([
      {
        match: (request) => isGet(request, ROLES_PATH),
        respond: () => jsonResponse({}, { status: 500 }),
      },
    ]);

    await screen.findByRole('region', { name: '사용자 역할' });
    await waitFor(() => {
      expect(
        within(roleAssignPane()).getByRole('button', { name: '다시 시도' }),
      ).toBeInTheDocument();
    });

    const before = requestsTo(requests, ROLES_PATH).length;

    await user.click(within(roleAssignPane()).getByRole('button', { name: '다시 시도' }));

    await waitFor(() => {
      expect(requestsTo(requests, ROLES_PATH).length).toBeGreaterThan(before);
    });
  });

  it('선택 목록이 잘리면 안내가 나온다 — 고를 수 없는 역할이 있다는 뜻이다', async () => {
    await openRoleAssign([
      roleAssignRoute(),
      roleLookupRoute(roleFixtures, { page: 1, size: 3, total: 9 }),
    ]);

    expect(within(roleAssignPane()).getByText(/선택 목록이 일부만 표시됩니다/)).toBeInTheDocument();
  });

  /** 서버가 조정한 결과를 화면이 그대로 받아야 다음 저장이 옛 상태 위에서 돌지 않는다. */
  it('저장에 성공하면 부여분을 다시 조회하고 서버가 답한 상태로 다시 세운다', async () => {
    const replaced: typeof userRoleFixtures = [{ userRoleId: 7003, appUserId: 1001, roleId: 5002 }];
    let served = userRoleFixtures;

    const { requests, user } = await openRoleAssign([
      {
        match: (request) => isGet(request, userRolesPath(1001)),
        respond: () => jsonResponse({ items: served }),
      },
      roleAssignRoute(1001, () => {
        served = replaced;

        return jsonResponse({ items: replaced });
      }),
    ]);

    await user.click(roleCheckbox('합성 역할 B'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(
        userRolesRequests(requests).filter((request) => request.method === 'GET').length,
      ).toBeGreaterThan(1);
    });

    await waitFor(() => {
      expect(roleCheckbox('합성 역할 B')).toBeChecked();
    });
    // 보낸 것이 아니라 **서버가 답한 것**이 화면에 남는다.
    expect(roleCheckbox('합성 역할 A')).not.toBeChecked();
  });

  /**
   * **무효화를 넓히면 아무것도 빨개지지 않는다.** 이 치환은 사용자 행도 잠금 토큰도 바꾸지
   * 않으므로(`user_role`에 `version_no`가 없다) 상세·목록을 다시 부를 이유가 없다.
   * 넓히면 왕복 둘이 늘고, 상세 응답이 조금이라도 달라지는 순간 **바로 위 칸에서 편집 중이던
   * 폼이 서버 값으로 되돌아간다.** 「선례와 같게 맞춘다」는 이름의 되돌림을 여기서 잡는다.
   *
   * 무효화는 걸린 조회를 **한 번에** 다시 띄우고 요청은 뜨는 시점에 기록되므로,
   * 부여분 재조회가 기록됐다면 넓힌 무효화의 상세·목록도 이미 기록돼 있다.
   */
  it('치환 저장은 부여분만 다시 조회하고 상세·목록은 다시 부르지 않는다', async () => {
    const { requests, user } = await openRoleAssign([roleAssignRoute()]);

    const grantsBefore = userRolesRequests(requests).filter((r) => r.method === 'GET').length;
    const detailBefore = detailRequests(requests).length;
    const listBefore = userRequests(requests).length;

    await user.click(roleCheckbox('합성 역할 B'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    // 선행 단언 — 무효화가 실제로 돌았는지 먼저 본다. 없으면 아래 비교가 빈 확인이 된다.
    await waitFor(() => {
      expect(userRolesRequests(requests).filter((r) => r.method === 'GET').length).toBeGreaterThan(
        grantsBefore,
      );
    });

    expect(detailRequests(requests)).toHaveLength(detailBefore);
    expect(userRequests(requests)).toHaveLength(listBefore);
  });

  it('취소는 요청을 보내지 않고 체크를 기준값으로 되돌린다', async () => {
    const { requests, user } = await openRoleAssign([roleAssignRoute()]);

    await user.click(roleCheckbox('합성 역할 B'));

    const before = requests.length;

    await user.click(within(settingsPane()).getByRole('button', { name: '취소' }));

    expect(roleCheckbox('합성 역할 B')).not.toBeChecked();
    expect(roleCheckbox('합성 역할 A')).toBeChecked();
    expect(requests).toHaveLength(before);
  });

  /** 사용자 지시(2026-09-18)로 이 화면의 저장 사유 문구는 내지 않는다 — 비활성만으로 알린다. */
  it('고친 것이 없으면 저장이 비활성이고 사유 문구는 내지 않는다', async () => {
    await openRoleAssign([roleAssignRoute()]);

    expect(within(settingsPane()).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(
      within(roleAssignPane()).queryByText(/저장은 변경된 내용이 있을 때/),
    ).not.toBeInTheDocument();
  });

  /** 되돌려 놓았는데 「고쳤다」로 남으면 취소·저장이 사실과 어긋난다. */
  it('켰다가 다시 끄면 고친 것이 없는 상태로 돌아온다', async () => {
    const { user } = await openRoleAssign([roleAssignRoute()]);

    await user.click(roleCheckbox('합성 역할 B'));
    await user.click(roleCheckbox('합성 역할 B'));

    expect(within(settingsPane()).getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('다른 사용자를 고르면 체크가 그 사용자의 부여분으로 다시 세워진다', async () => {
    const userB: AppUser = { ...filledUserFixture, appUserId: 1002, userName: '합성 사용자 B' };

    const { goTo } = await openRoleAssign([
      userDetailRoute(userB, { etag: 'W/"1002"' }),
      userRolesRoute(1002, [{ userRoleId: 7010, appUserId: 1002, roleId: 5002 }]),
      userDataScopesRoute(1002, []),
    ]);

    expect(roleCheckbox('합성 역할 A')).toBeChecked();

    goTo(`${ROUTE}?usr=1002`);

    await waitFor(() => {
      expect(roleCheckbox('합성 역할 B')).toBeChecked();
    });
    // 앞 사용자의 체크가 남지 않는다.
    expect(roleCheckbox('합성 역할 A')).not.toBeChecked();
  });

  /**
   * **한 번 본 사용자로 되돌아가는 길**이다. 부여분이 이미 캐시에 있어 「불러오는 중」이
   * 한 번도 지나가지 않는다 — 조회가 비는 순간에 기대는 정리는 이 길을 덮지 못한다.
   * 뒤로가기·주소 손 편집·공유 링크가 밟는다.
   */
  it('이미 본 사용자로 주소를 직접 되돌려도 체크가 그 사용자의 부여분으로 다시 세워진다', async () => {
    const userB: AppUser = { ...filledUserFixture, appUserId: 1002, userName: '합성 사용자 B' };

    const { goTo } = await openRoleAssign([
      userDetailRoute(userB, { etag: 'W/"1002"' }),
      userRolesRoute(1002, [{ userRoleId: 7010, appUserId: 1002, roleId: 5002 }]),
      userDataScopesRoute(1002, []),
    ]);

    // 1002를 한 번 열어 부여분을 캐시에 올린다.
    goTo(`${ROUTE}?usr=1002`);
    await waitFor(() => {
      expect(roleCheckbox('합성 역할 B')).toBeChecked();
    });

    goTo(`${ROUTE}?usr=1001`);

    await waitFor(() => {
      expect(roleCheckbox('합성 역할 A')).toBeChecked();
    });
    expect(roleCheckbox('합성 역할 B')).not.toBeChecked();
  });

  /*
   * 저장은 카드 아래 하나다(사용자 지시 2026-11-20 · #333) — 정보와 체크를 함께 고쳤으면 둘 다 나간다.
   * 저장 길은 그대로 둘이다(정보 수정 · 역할 치환).
   */
  it('아래 저장 하나로 고친 정보와 체크가 함께 저장된다', async () => {
    const { requests, user } = await openRoleAssign([roleAssignRoute(), userUpdateRoute()]);

    await user.click(roleCheckbox('합성 역할 B'));

    await user.type(within(userFormPane()).getByRole('textbox', { name: '이름' }), 'Z');
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(
        userRolesRequests(requests).filter((request) => request.method !== 'GET'),
      ).toHaveLength(1);
    });
    expect(
      requests.filter(
        (request) => request.method === 'PUT' && request.url.pathname === '/app/users/1001',
      ),
    ).toHaveLength(1);
  });
});

describe('UsersRolesScreen 역할 부여 저장 실패', () => {
  const screenErrorRoute = (appUserId = 1001): StubRoute =>
    roleAssignRoute(appUserId, () =>
      jsonResponse(
        {
          errors: [
            { scope: 'screen', code: 'STATE_LOCKED', message: '이 변경은 허용되지 않습니다.' },
          ],
        },
        { status: 400 },
      ),
    );

  /**
   * 화면이 무엇을 막을지 정하지 않으므로 **이 배너가 사용자가 거부 이유를 아는 유일한 자리**다
   * (계획 결정 4). 삼키면 저장이 조용히 실패한 것처럼 보인다.
   */
  it('서버가 거부하면 화면 수준 오류가 배너로 나온다', async () => {
    const { user } = await openRoleAssign([screenErrorRoute()]);

    await user.click(roleCheckbox('합성 역할 B'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    expect(
      await within(roleAssignPane()).findByText('이 변경은 허용되지 않습니다.'),
    ).toBeInTheDocument();
  });

  /** 실패했다고 서버 값으로 되돌리면 사용자는 자기가 무엇을 하려 했는지 잃는다. */
  it('거부돼도 고친 체크가 그대로 남고 바로 다시 저장할 수 있다', async () => {
    const { requests, user } = await openRoleAssign([screenErrorRoute()]);

    await user.click(roleCheckbox('합성 역할 B'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await within(roleAssignPane()).findByText('이 변경은 허용되지 않습니다.');

    expect(roleCheckbox('합성 역할 B')).toBeChecked();

    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(
        userRolesRequests(requests).filter((request) => request.method === 'PUT'),
      ).toHaveLength(2);
    });
  });
});

/**
 * 이슈 §6이 요구한 두 잠금(자기 자신의 권한 회수 금지 · 마지막 한 사람 회수 금지)을
 * **화면이 판정할 근거가 계약에 하나도 없다** — 지금 로그인한 사람이 누구인지, 어느 역할이
 * 특별한지, 그 역할을 가진 사람이 몇이나 남는지 알려 주는 오퍼레이션이 없다.
 *
 * 그래서 화면은 **아무것도 선제 차단하지 않고** 서버 거부를 옮기기만 한다(계획 결정 4).
 * 이 묶음은 그 「하지 않음」을 고정한다 — 선제 차단을 넣는 것이 곧 결함이다.
 * 선의로 들어오는 결함이라 사람이 검토로 잡기 어려운 자리다.
 */
describe('UsersRolesScreen 역할 부여 — 화면이 잠금을 판정하지 않는다', () => {
  it('사용 중인 역할의 확인칸은 하나도 비활성이 아니다', async () => {
    await openRoleAssign([roleAssignRoute()]);

    expect(roleCheckbox('합성 역할 A')).toBeEnabled();
    expect(roleCheckbox('합성 역할 B')).toBeEnabled();
  });

  /** 확인칸만 열어 두고 저장에서 회수를 걸러 내는 갈래는 체크 상태만 봐서는 잡히지 않는다. */
  it('이미 부여된 역할을 풀면 그 회수가 실제로 요청에 실린다', async () => {
    const { requests, user } = await openRoleAssign([roleAssignRoute()]);

    await user.click(roleCheckbox('합성 역할 A'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(userRolesRequests(requests).some((request) => request.method === 'PUT')).toBe(true);
    });
    expect(roleAssignBodyOf(requests).roleIds).not.toContain(5001);
  });

  it('부여분이 하나뿐인 사용자도 그 마지막 하나를 풀어 빈 배열을 보낼 수 있다', async () => {
    const { requests, user } = await openRoleAssign([
      roleAssignRoute(),
      userRolesRoute(1001, [{ userRoleId: 7001, appUserId: 1001, roleId: 5001 }]),
    ]);

    await user.click(roleCheckbox('합성 역할 A'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(userRolesRequests(requests).some((request) => request.method === 'PUT')).toBe(true);
    });
    expect(roleAssignBodyOf(requests).roleIds).toEqual([]);
  });

  /** 거부를 학습해 그 역할을 잠그면 화면이 서버를 흉내 내기 시작한다. */
  it('서버가 거부해도 화면이 그 역할을 잠그지 않는다', async () => {
    const { user } = await openRoleAssign([
      roleAssignRoute(1001, () =>
        jsonResponse(
          {
            errors: [
              { scope: 'screen', code: 'STATE_LOCKED', message: '이 변경은 허용되지 않습니다.' },
            ],
          },
          { status: 400 },
        ),
      ),
    ]);

    await user.click(roleCheckbox('합성 역할 A'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await within(roleAssignPane()).findByText('이 변경은 허용되지 않습니다.');

    expect(roleCheckbox('합성 역할 A')).toBeEnabled();
    expect(roleCheckbox('합성 역할 B')).toBeEnabled();
  });
});

const dataScopePane = (): HTMLElement => screen.getByRole('region', { name: '데이터 접근 범위' });

const dataScopeRows = (): HTMLElement[] =>
  within(within(dataScopePane()).getByRole('table')).getAllByRole('row').slice(1);

const dataScopeRequests = (requests: RecordedRequest[], appUserId = 1001): RecordedRequest[] =>
  requestsTo(requests, dataScopesPath(appUserId));

const dataScopeBodyOf = (requests: RecordedRequest[]): { scopes?: Record<string, unknown>[] } => {
  const put = dataScopeRequests(requests).find((request) => request.method === 'PUT');

  expect(put).toBeDefined();

  return JSON.parse(put?.body ?? '{}') as { scopes?: Record<string, unknown>[] };
};

const openDataScopes = async (
  extraRoutes: StubRoute[] = [],
  options: { etag?: string | null } = {},
) => {
  const rendered = await openUserDetail(extraRoutes, filledUserFixture, options);

  await screen.findByRole('region', { name: '데이터 접근 범위' });
  await waitFor(() => {
    expect(within(dataScopePane()).getByRole('table')).toBeInTheDocument();
  });

  return rendered;
};

const waitForDataScopePut = async (requests: RecordedRequest[]): Promise<void> => {
  await waitFor(() => {
    expect(dataScopeRequests(requests).some((request) => request.method === 'PUT')).toBe(true);
  });
};

describe('UsersRolesScreen 데이터 접근범위', () => {
  it('사용자를 고르면 접근범위를 조회하고 표가 그 결과와 일치한다', async () => {
    const { requests } = await openDataScopes([dataScopeReplaceRoute()]);

    expect(dataScopeRequests(requests).filter((request) => request.method === 'GET')).toHaveLength(
      1,
    );
    expect(dataScopeRows()).toHaveLength(2);
    expect(
      within(dataScopeRows()[0] as HTMLElement).getByText('SYN-BU-01 · 합성 사업부 A'),
    ).toBeInTheDocument();
  });

  /** 빈 축은 「고르지 않음」이 아니라 그 축 전체를 뜻하는 고른 값이다. */
  it('빈 축이 「(전체)」로 보인다', async () => {
    await openDataScopes([dataScopeReplaceRoute()]);

    expect(within(dataScopeRows()[1] as HTMLElement).getByText('(전체)')).toBeInTheDocument();
  });

  it('고르기 전에는 페인이 없고 접근범위를 조회하지도 않는다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()]);

    await waitForUserList(requests);

    expect(screen.queryByRole('region', { name: '데이터 접근 범위' })).not.toBeInTheDocument();
    expect(dataScopeRequests(requests)).toHaveLength(0);
  });

  it('등록 중에는 페인이 없다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()], '?new=user');

    await waitForUserList(requests);

    expect(screen.queryByRole('region', { name: '데이터 접근 범위' })).not.toBeInTheDocument();
  });

  /** 확인이 저장이면 사용자는 창을 닫는 순간 저장된 줄 안다. */
  it('창의 확인은 서버를 부르지 않고 표에만 반영된다', async () => {
    const { requests, user } = await openDataScopes([dataScopeReplaceRoute()]);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const before = requests.length;

    await user.click(within(dataScopePane()).getByRole('button', { name: '범위 추가' }));

    const dialog = await screen.findByRole('dialog');

    await user.click(within(dialog).getByLabelText('사업부'));
    await user.click(await screen.findByRole('option', { name: 'SYN-BU-02 · 합성 사업부 B' }));
    await user.click(within(dialog).getByLabelText('공장'));
    await user.click(await screen.findByRole('option', { name: 'SYN-PLT-02 · 합성 공장 B' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '추가' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(dataScopeRows()).toHaveLength(3);
    expect(requests).toHaveLength(before);
  });

  /**
   * 계약의 요청 항목은 두 축뿐이다. **빈 축은 키를 빼지 않고 널을 명시한다** —
   * 여기서 빈 축은 사용자가 고른 「(전체)」다.
   */
  it('저장 본문에 식별자가 없고 빈 축이 널로 실린다', async () => {
    const { requests, user } = await openDataScopes([dataScopeReplaceRoute()]);

    await user.click(
      within(dataScopePane()).getByRole('button', {
        name: 'SYN-BU-01 · 합성 사업부 A · SYN-PLT-01 · 합성 공장 A 범위 삭제',
      }),
    );
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitForDataScopePut(requests);

    const scopes = dataScopeBodyOf(requests).scopes ?? [];

    expect(scopes).toEqual([{ businessUnitId: 2002, plantId: null }]);
    expect(Object.keys(scopes[0] ?? {})).toEqual(['businessUnitId', 'plantId']);
  });

  it('저장 요청에 멱등 키가 실리고 잠금 토큰은 실리지 않는다', async () => {
    const { requests, user } = await openDataScopes([dataScopeReplaceRoute()]);

    await user.click(
      within(dataScopePane()).getByRole('button', {
        name: 'SYN-BU-02 · 합성 사업부 B · (전체) 범위 삭제',
      }),
    );
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitForDataScopePut(requests);

    const put = dataScopeRequests(requests).find((request) => request.method === 'PUT');

    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(put?.headers.get('If-Match')).toBeNull();
  });

  /** 헤더가 아니라 **저장이 시작조차 하지 않는** 갈래다 — 역할 부여와 같은 자리다. */
  it('상세에 잠금 토큰이 없어도 치환 저장이 그대로 나간다', async () => {
    const { requests, user } = await openDataScopes([dataScopeReplaceRoute()], { etag: null });

    await user.click(
      within(dataScopePane()).getByRole('button', {
        name: 'SYN-BU-02 · 합성 사업부 B · (전체) 범위 삭제',
      }),
    );
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitForDataScopePut(requests);
    expect(
      within(dataScopePane()).queryByText(/최신 정보를 불러오는 중입니다/),
    ).not.toBeInTheDocument();
  });

  /** 전체 회수도 정상 조작이다 — 「보낼 것이 없다」로 요청을 건너뛰면 지울 수가 없다. */
  it('줄을 전부 지우고 저장하면 빈 배열이 실린다', async () => {
    const { requests, user } = await openDataScopes([dataScopeReplaceRoute()]);

    for (const name of [
      'SYN-BU-01 · 합성 사업부 A · SYN-PLT-01 · 합성 공장 A 범위 삭제',
      'SYN-BU-02 · 합성 사업부 B · (전체) 범위 삭제',
    ]) {
      await user.click(within(dataScopePane()).getByRole('button', { name }));
    }

    expect(within(dataScopePane()).getByText('지정된 범위가 없습니다')).toBeInTheDocument();

    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitForDataScopePut(requests);
    expect(dataScopeBodyOf(requests).scopes).toEqual([]);
  });

  it('저장에 성공하면 접근범위를 다시 조회하고 서버가 답한 상태로 다시 세운다', async () => {
    const replaced = [
      { userDataScopeId: 9010, appUserId: 1001, businessUnitId: 2002, plantId: null },
    ];
    let served = userDataScopeFixtures;

    const { requests, user } = await openDataScopes([
      {
        match: (request) => isGet(request, dataScopesPath(1001)),
        respond: () => jsonResponse({ items: served }),
      },
      dataScopeReplaceRoute(1001, () => {
        served = replaced;

        return jsonResponse({ items: replaced });
      }),
    ]);

    await user.click(
      within(dataScopePane()).getByRole('button', {
        name: 'SYN-BU-01 · 합성 사업부 A · SYN-PLT-01 · 합성 공장 A 범위 삭제',
      }),
    );
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(
        dataScopeRequests(requests).filter((request) => request.method === 'GET').length,
      ).toBeGreaterThan(1);
    });
    await waitFor(() => {
      expect(dataScopeRows()).toHaveLength(1);
    });
  });

  /** 역할 부여와 같은 자리다 — 이 치환도 사용자 행과 잠금 토큰을 바꾸지 않는다. */
  it('치환 저장은 접근범위만 다시 조회하고 상세·목록은 다시 부르지 않는다', async () => {
    const { requests, user } = await openDataScopes([dataScopeReplaceRoute()]);

    const scopesBefore = dataScopeRequests(requests).filter((r) => r.method === 'GET').length;
    const detailBefore = detailRequests(requests).length;
    const listBefore = userRequests(requests).length;

    await user.click(
      within(dataScopePane()).getByRole('button', {
        name: 'SYN-BU-02 · 합성 사업부 B · (전체) 범위 삭제',
      }),
    );
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(dataScopeRequests(requests).filter((r) => r.method === 'GET').length).toBeGreaterThan(
        scopesBefore,
      );
    });

    expect(detailRequests(requests)).toHaveLength(detailBefore);
    expect(userRequests(requests)).toHaveLength(listBefore);
  });

  it('취소는 요청을 보내지 않고 표를 기준값으로 되돌린다', async () => {
    const { requests, user } = await openDataScopes([dataScopeReplaceRoute()]);

    await user.click(
      within(dataScopePane()).getByRole('button', {
        name: 'SYN-BU-02 · 합성 사업부 B · (전체) 범위 삭제',
      }),
    );

    expect(dataScopeRows()).toHaveLength(1);

    const before = requests.length;

    await user.click(within(settingsPane()).getByRole('button', { name: '취소' }));

    expect(dataScopeRows()).toHaveLength(2);
    expect(requests).toHaveLength(before);
  });

  /** 사용자 지시(2026-09-18)로 이 화면의 저장 사유 문구는 내지 않는다 — 비활성만으로 알린다. */
  it('고친 것이 없으면 저장이 비활성이고 사유 문구는 내지 않는다', async () => {
    await openDataScopes([dataScopeReplaceRoute()]);

    expect(within(settingsPane()).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(
      within(dataScopePane()).queryByText(/저장은 변경된 내용이 있을 때/),
    ).not.toBeInTheDocument();
  });

  it('다른 사용자를 고르면 표가 그 사용자의 접근범위로 다시 세워진다', async () => {
    const userB: AppUser = { ...filledUserFixture, appUserId: 1002, userName: '합성 사용자 B' };

    const { goTo } = await openDataScopes([
      userDetailRoute(userB, { etag: 'W/"1002"' }),
      userRolesRoute(1002, []),
      userDataScopesRoute(1002, [
        { userDataScopeId: 9020, appUserId: 1002, businessUnitId: null, plantId: 4002 },
      ]),
    ]);

    expect(dataScopeRows()).toHaveLength(2);

    goTo(`${ROUTE}?usr=1002`);

    await waitFor(() => {
      expect(dataScopeRows()).toHaveLength(1);
    });
    expect(
      within(dataScopeRows()[0] as HTMLElement).getByText('SYN-PLT-02 · 합성 공장 B'),
    ).toBeInTheDocument();
  });

  /** 한 번 본 사용자로 되돌아가는 길 — 접근범위가 캐시에 있어 조회가 비는 순간이 없다. */
  it('이미 본 사용자로 주소를 직접 되돌려도 표가 그 사용자의 접근범위로 다시 세워진다', async () => {
    const userB: AppUser = { ...filledUserFixture, appUserId: 1002, userName: '합성 사용자 B' };

    const { goTo } = await openDataScopes([
      userDetailRoute(userB, { etag: 'W/"1002"' }),
      userRolesRoute(1002, []),
      userDataScopesRoute(1002, [
        { userDataScopeId: 9020, appUserId: 1002, businessUnitId: null, plantId: 4002 },
      ]),
    ]);

    goTo(`${ROUTE}?usr=1002`);
    await waitFor(() => {
      expect(dataScopeRows()).toHaveLength(1);
    });

    goTo(`${ROUTE}?usr=1001`);

    await waitFor(() => {
      expect(dataScopeRows()).toHaveLength(2);
    });
    expect(
      within(dataScopeRows()[0] as HTMLElement).getByText('SYN-BU-01 · 합성 사업부 A'),
    ).toBeInTheDocument();
  });

  /** 초안이 사라진 뒤에 창만 남으면 그 창의 확인이 어느 줄을 고치는 것인지 알 수 없다. */
  it('창을 연 채 다른 사용자로 옮기면 창이 닫힌다', async () => {
    const userB: AppUser = { ...filledUserFixture, appUserId: 1002, userName: '합성 사용자 B' };

    const { goTo, user } = await openDataScopes([
      userDetailRoute(userB, { etag: 'W/"1002"' }),
      userRolesRoute(1002, []),
      userDataScopesRoute(1002, []),
    ]);

    await user.click(within(dataScopePane()).getByRole('button', { name: '범위 추가' }));
    await screen.findByRole('dialog');

    goTo(`${ROUTE}?usr=1002`);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});

describe('UsersRolesScreen 데이터 접근범위 — 만들 수 없는 줄', () => {
  /**
   * 계약의 `ck_user_data_scope_target`이 두 축 중 하나 이상을 요구한다.
   * **목 서버는 둘 다 널인 본문에도 200을 준다** — 화면이 막지 않으면
   * 실서버에 붙기 전까지 아무도 이 결함을 보지 못한다.
   */
  it('두 축이 모두 비면 확인이 비활성이고 줄이 만들어지지 않으며 요청도 나가지 않는다', async () => {
    const { requests, user } = await openDataScopes([dataScopeReplaceRoute()]);

    const before = requests.length;

    await user.click(within(dataScopePane()).getByRole('button', { name: '범위 추가' }));

    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByRole('button', { name: '추가' })).toBeDisabled();
    expect(within(dialog).queryByText(/적어도 하나를 고른 뒤에/)).not.toBeInTheDocument();
    expect(dataScopeRows()).toHaveLength(2);
    expect(requests).toHaveLength(before);
  });

  /** 유일 제약이 빈 축을 접어 판정한다 — 사업부만 고른 두 줄은 서버에게 같은 짝이다. */
  it('이미 있는 범위와 겹치는 줄은 확인이 비활성이다', async () => {
    const { user } = await openDataScopes([dataScopeReplaceRoute()]);

    await user.click(within(dataScopePane()).getByRole('button', { name: '범위 추가' }));

    const dialog = await screen.findByRole('dialog');

    // 이미 「합성 사업부 B · (전체)」 줄이 있다 — 빈 공장은 0으로 접혀 같은 짝이 된다.
    await user.click(within(dialog).getByLabelText('사업부'));
    await user.click(await screen.findByRole('option', { name: 'SYN-BU-02 · 합성 사업부 B' }));

    expect(within(screen.getByRole('dialog')).getByRole('button', { name: '추가' })).toBeDisabled();
    expect(
      within(screen.getByRole('dialog')).getByText(/중복되지 않도록 선택해 주세요/),
    ).toBeInTheDocument();
  });

  it('겹치지 않는 짝으로 고치면 확인이 다시 열린다', async () => {
    const { user } = await openDataScopes([dataScopeReplaceRoute()]);

    await user.click(within(dataScopePane()).getByRole('button', { name: '범위 추가' }));

    const dialog = await screen.findByRole('dialog');

    await user.click(within(dialog).getByLabelText('사업부'));
    await user.click(await screen.findByRole('option', { name: 'SYN-BU-02 · 합성 사업부 B' }));
    await user.click(within(screen.getByRole('dialog')).getByLabelText('공장'));
    await user.click(await screen.findByRole('option', { name: 'SYN-PLT-02 · 합성 공장 B' }));

    expect(within(screen.getByRole('dialog')).getByRole('button', { name: '추가' })).toBeEnabled();
  });
});

describe('UsersRolesScreen 데이터 접근범위 저장 실패', () => {
  const rejectRoute = (code: string, message: string): StubRoute =>
    dataScopeReplaceRoute(1001, () =>
      jsonResponse({ errors: [{ scope: 'screen', code, message }] }, { status: 400 }),
    );

  /** 서버가 백스톱으로 막는 자리다 — 화면이 삼키면 저장이 조용히 실패한 것처럼 보인다. */
  it('서버가 거부하면 배너가 서고 표의 줄이 사라지지 않는다', async () => {
    const { user } = await openDataScopes([rejectRoute('PAIR', '범위를 확인하세요.')]);

    await user.click(
      within(dataScopePane()).getByRole('button', {
        name: 'SYN-BU-02 · 합성 사업부 B · (전체) 범위 삭제',
      }),
    );
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    expect(await within(dataScopePane()).findByText('범위를 확인하세요.')).toBeInTheDocument();
    // 사용자가 지운 줄이 되살아나지 않는다 — 실패에 초안을 되돌리면 한 일을 잃는다.
    expect(dataScopeRows()).toHaveLength(1);
  });

  it('거부된 뒤에도 바로 다시 저장할 수 있다', async () => {
    const { requests, user } = await openDataScopes([
      rejectRoute('UNIQUE_VIOLATION', '이미 있는 범위입니다.'),
    ]);

    await user.click(
      within(dataScopePane()).getByRole('button', {
        name: 'SYN-BU-02 · 합성 사업부 B · (전체) 범위 삭제',
      }),
    );
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await within(dataScopePane()).findByText('이미 있는 범위입니다.');

    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(
        dataScopeRequests(requests).filter((request) => request.method === 'PUT'),
      ).toHaveLength(2);
    });
  });
});

/* ══ 역할·권한 탭 ═══════════════════════════════════════════════════════════ */

describe('UsersRolesScreen 역할 탭 진입과 조건', () => {
  it('역할 탭 주소로 들어오면 역할 목록을 조회한다', async () => {
    const { requests } = renderScreen([roleListRoute()], ROLES_TAB);

    await waitForRoleList(requests);

    expect(screen.getByRole('tab', { name: '역할·권한 관리' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(roleRequests(requests)).toHaveLength(1);
  });

  it('빈 조건·꺼진 확인칸·첫 쪽은 요청에 실리지 않는다', async () => {
    const { requests } = renderScreen([roleListRoute()], ROLES_TAB);

    await waitForRoleList(requests);

    const params = roleRequests(requests)[0]?.url.searchParams;

    for (const key of ['q', 'includeInactive', 'page']) {
      expect(params?.has(key)).toBe(false);
    }
  });

  it('검색어·미사용 포함이 요청 쿼리에 실리고 주소에도 남는다', async () => {
    const { requests, search, user } = renderScreen([roleListRoute()], ROLES_TAB);

    await waitForRoleList(requests);

    await user.type(within(roleSearchPane()).getByLabelText('역할 검색'), 'SYN');
    await user.click(within(roleSearchPane()).getByRole('button', { name: '조회' }));

    await waitFor(() => {
      expect(roleRequests(requests).length).toBeGreaterThan(1);
    });

    expect(roleRequests(requests).at(-1)?.url.searchParams.get('q')).toBe('SYN');
    expect(new URLSearchParams(search()).get('q')).toBe('SYN');
  });

  /**
   * 계약의 역할 목록 쿼리에 부서가 없다. 주소에 `dept`가 남아 있어도(탭을 손으로 오간 주소)
   * 그 값이 요청으로 나가면 서버가 모르는 조건이 실린다.
   */
  it('부서가 어떤 요청 쿼리에도 실리지 않는다', async () => {
    const { requests } = renderScreen([roleListRoute()], '?tab=roles&dept=3001&q=SYN');

    await waitForRoleList(requests);

    for (const request of requests) {
      expect(request.url.searchParams.has('departmentId')).toBe(false);
    }
  });

  /** 부서 선택 목록은 사용자 탭의 조건·폼이 쓰는 것이다 — 이 탭에서 부르면 쓰지 않는 요청이 는다. */
  it('부서 선택 목록을 조회하지 않는다', async () => {
    const { requests } = renderScreen([roleListRoute()], ROLES_TAB);

    await waitForRoleList(requests);

    expect(requestsTo(requests, DEPARTMENTS_PATH)).toHaveLength(0);
  });

  it('조건이 바뀌면 쪽과 선택이 주소에서 사라진다', async () => {
    const { requests, search, user } = renderScreen(
      [roleListRoute(), ...roleDetailRoutes()],
      '?tab=roles&page=3&rol=5001',
    );

    await waitForRoleList(requests);

    await user.click(within(roleSearchPane()).getByRole('checkbox', { name: '미사용 포함' }));

    await waitFor(() => {
      expect(new URLSearchParams(search()).get('inactive')).toBe('1');
    });

    const params = new URLSearchParams(search());

    expect(params.has('page')).toBe(false);
    expect(params.has('rol')).toBe(false);
    expect(params.has('new')).toBe(false);
  });

  it('쪽을 옮기면 주소와 요청에 그 쪽이 실린다', async () => {
    const { requests, search, user } = renderScreen(
      [roleListRoute(roleFixtures, { page: 1, size: 3, total: 9 })],
      ROLES_TAB,
    );

    await waitForRoleList(requests);

    await user.click(within(roleListPane()).getByRole('button', { name: '다음' }));

    await waitFor(() => {
      expect(new URLSearchParams(search()).get('page')).toBe('2');
    });
    expect(roleRequests(requests).at(-1)?.url.searchParams.get('page')).toBe('2');
  });
});

describe('UsersRolesScreen 탭 전환', () => {
  /**
   * 탭마다 목록이 통째로 다르다 — 검색어를 넘기면 「역할을 찾던 말」로 사용자를 조회한 결과가 나오고,
   * 선택 번호를 넘기면 그 탭에 없는 자원의 상세를 조회하게 된다.
   */
  it('탭을 바꾸면 주소에 탭 값 하나만 남는다', async () => {
    const { requests, search, user } = renderScreen(
      [userListRoute(), departmentsRoute(), ...roleRoutes(), roleListRoute()],
      '?q=syn&dept=3001&inactive=1&page=2&usr=1001',
    );

    await waitForUserList(requests);

    await user.click(screen.getByRole('tab', { name: '역할·권한 관리' }));

    await waitFor(() => {
      expect(new URLSearchParams(search()).get('tab')).toBe('roles');
    });

    expect([...new URLSearchParams(search()).keys()]).toEqual(['tab']);
  });

  it('역할 탭에서 사용자 탭으로 돌아갈 때도 탭 값 하나만 남는다', async () => {
    const { requests, search, user } = renderScreen(
      [roleListRoute(), ...roleDetailRoutes(), userListRoute(), departmentsRoute()],
      '?tab=roles&q=SYN&inactive=1&rol=5001',
    );

    await waitForRoleList(requests);

    await user.click(screen.getByRole('tab', { name: '사용자 관리' }));

    await waitFor(() => {
      expect(new URLSearchParams(search()).get('tab')).toBe('users');
    });

    expect([...new URLSearchParams(search()).keys()]).toEqual(['tab']);
  });

  /** 앞 탭의 검색어가 넘어가면 「역할을 찾던 말」로 사용자를 조회한 결과가 나온다. */
  it('앞 탭의 검색어가 다음 탭의 요청에 새지 않는다', async () => {
    const { requests, user } = renderScreen(
      [userListRoute(), departmentsRoute(), roleListRoute()],
      '?q=syn',
    );

    await waitForUserList(requests);

    await user.click(screen.getByRole('tab', { name: '역할·권한 관리' }));

    await waitForRoleList(requests);

    expect(roleRequests(requests).at(-1)?.url.searchParams.has('q')).toBe(false);
  });

  /** 그 탭에 없는 자원의 상세를 조회하게 된다 — 스텁에 없는 요청이면 하네스가 던진다. */
  it('앞 탭의 선택이 다음 탭으로 넘어가지 않는다', async () => {
    const { requests, user } = renderScreen(
      [userListRoute(), departmentsRoute(), ...roleRoutes(), roleListRoute()],
      '?usr=1001',
    );

    await waitForUserList(requests);

    await user.click(screen.getByRole('tab', { name: '역할·권한 관리' }));

    await waitForRoleList(requests);

    expect(within(roleSettingsPane()).getByText('역할을 선택해 주세요.')).toBeInTheDocument();
    expect(requestsTo(requests, `${ROLES_PATH}/1001`)).toHaveLength(0);
  });
});

describe('UsersRolesScreen 역할 목록 표시', () => {
  it('응답 건수만큼 행이 그려지고 미사용 표식이 붙는다', async () => {
    const { requests } = renderScreen([roleListRoute()], ROLES_TAB);

    await waitForRoleList(requests);

    expect(within(roleListPane()).getAllByRole('row')).toHaveLength(roleFixtures.length + 1);
    expect(within(roleListPane()).getByText('미사용')).toBeInTheDocument();
  });

  it('0건이면 빈 상태가 나온다', async () => {
    const { requests } = renderScreen(
      [roleListRoute([], { page: 1, size: 50, total: 0 })],
      ROLES_TAB,
    );

    await waitForRoleList(requests);

    expect(within(roleListPane()).getByText('등록된 역할이 없습니다')).toBeInTheDocument();
  });

  /** 실패를 「등록된 역할이 없습니다」로 내면 사실과 다른 안내가 된다. */
  it('조회에 실패하면 배너가 서고 표도 빈 상태도 나오지 않는다', async () => {
    const { requests } = renderScreen([roleListErrorRoute(500)], ROLES_TAB);

    await waitFor(() => {
      expect(roleRequests(requests).length).toBeGreaterThan(0);
    });

    expect(await within(roleListPane()).findByRole('alert')).toBeInTheDocument();
    expect(within(roleListPane()).queryByRole('table')).not.toBeInTheDocument();
    expect(within(roleListPane()).queryByText('등록된 역할이 없습니다')).not.toBeInTheDocument();
  });

  /** 버튼만 있고 아무 일도 하지 않는 갈래를 잡는다 — 클릭 뒤 요청 수가 늘어야 한다. */
  it('「다시 시도」를 누르면 목록을 실제로 다시 조회한다', async () => {
    const { requests, user } = renderScreen([roleListErrorRoute(500)], ROLES_TAB);

    await within(roleListPane()).findByRole('alert');

    const before = roleRequests(requests).length;

    await user.click(within(roleListPane()).getByRole('button', { name: '다시 시도' }));

    await waitFor(() => {
      expect(roleRequests(requests).length).toBeGreaterThan(before);
    });
  });

  /** 계약이 「이 화면 자체가 권한 관리 화면이라 진입 자체를 막고 배너로 사유를 표시한다」고 못 박았다. */
  it('권한이 없으면 지난 역할 선택 주소여도 관리 본문과 상세 요청을 막는다', async () => {
    const { requests } = renderScreen(
      [roleListErrorRoute(403, forbiddenResponse), ...roleDetailRoutes()],
      `${ROLES_TAB}&rol=5001`,
    );

    const banner = await screen.findByRole('alert');

    expect(within(banner).queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
    expect(within(roleListPane()).queryByRole('table')).not.toBeInTheDocument();
    expect(requestsTo(requests, rolePath(5001))).toHaveLength(0);
    expect(screen.queryByRole('region', { name: '역할 상세 정보' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '기능 권한' })).not.toBeInTheDocument();
    expect(
      within(roleListPane()).queryByRole('button', { name: '역할 추가' }),
    ).not.toBeInTheDocument();
    expect(within(roleListPane()).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('범위 밖 쪽에는 다른 안내가 나온다', async () => {
    const { requests } = renderScreen(
      [roleListRoute([], { page: 9, size: 3, total: 6 })],
      '?tab=roles&page=9',
    );

    await waitForRoleList(requests);

    expect(within(roleListPane()).getByText('이 쪽에는 결과가 없습니다')).toBeInTheDocument();
  });
});

describe('UsersRolesScreen 역할 상세 열기', () => {
  it('역할 코드를 누르면 주소가 붙고 상세를 조회해 폼이 채워진다', async () => {
    const { requests, search, user } = renderScreen(
      [roleListRoute(), ...roleDetailRoutes()],
      ROLES_TAB,
    );

    await waitForRoleList(requests);

    await user.click(within(roleListPane()).getByRole('button', { name: 'SYN-ROLE-01' }));

    await waitFor(() => {
      expect(new URLSearchParams(search()).get('rol')).toBe('5001');
    });

    await waitForRoleForm('SYN-ROLE-01');
    expect(within(roleFormPane()).getByDisplayValue('합성 역할 A')).toBeInTheDocument();
    expect(requestsTo(requests, rolePath(5001))).toHaveLength(1);
  });

  it('주소로 직접 들어와도 같은 상태가 복원된다', async () => {
    const { requests } = renderScreen(
      [roleListRoute(), ...roleDetailRoutes()],
      '?tab=roles&rol=5001',
    );

    await waitForRoleList(requests);

    await waitForRoleForm('SYN-ROLE-01');
  });

  it('고르기 전에는 폼이 아니라 안내가 나온다', async () => {
    const { requests } = renderScreen([roleListRoute()], ROLES_TAB);

    await waitForRoleList(requests);

    expect(within(roleSettingsPane()).getByText('역할을 선택해 주세요.')).toBeInTheDocument();
    expect(requestsTo(requests, rolePath(5001))).toHaveLength(0);
  });

  /* 역할 추가는 팝업 — 필수 칸(역할 코드 · 역할명)이 차야 누를 수 있다(사용자 추가 팝업과 같다 · #333). */
  it('역할 추가 팝업은 필수 칸이 차야 추가를 누를 수 있다', async () => {
    const { requests, user } = renderScreen([roleListRoute()], ROLES_TAB);

    await waitForRoleList(requests);
    await user.click(screen.getByRole('button', { name: '역할' }));

    const addButton = within(await screen.findByRole('dialog', { name: '역할 추가' })).getByRole(
      'button',
      { name: '역할 추가' },
    );
    expect(addButton).toBeDisabled();
    /* 역할 코드는 미리 채워진다 — 비우면 빨간 테두리. 설명은 「(선택)」(사용자 지시 2026-11-20 · #333). */
    await waitFor(() => {
      expect(roleCodeField()).toHaveValue('ROLE_001');
    });
    await user.clear(roleCodeField());
    expect(roleCodeField().closest('.users-roles-required-empty')).not.toBeNull();
    expect(roleNameField().closest('.users-roles-required-empty')).not.toBeNull();
    expect(within(roleFormPane()).getByText('(선택)')).toBeInTheDocument();

    await user.type(roleCodeField(), 'SYN-NEW');
    await user.type(roleNameField(), '합성 새 역할');

    expect(addButton).toBeEnabled();
    expect(roleCodeField().closest('.users-roles-required-empty')).toBeNull();
    expect(roleNameField().closest('.users-roles-required-empty')).toBeNull();
  });

  it('역할 추가는 빈 폼을 열고 상세를 조회하지 않는다', async () => {
    const { requests, search, user } = renderScreen([roleListRoute()], ROLES_TAB);

    await waitForRoleList(requests);

    await user.click(screen.getByRole('button', { name: '역할' }));

    await screen.findByRole('dialog', { name: '역할 추가' });
    await waitFor(() => {
      expect(roleCodeField()).toHaveValue('ROLE_001');
    });
    expect(requestsTo(requests, rolePath(5001))).toHaveLength(0);
    /* 팝업은 주소에 남기지 않는다(#333). */
    expect(new URLSearchParams(search()).has('new')).toBe(false);
  });

  it('역할을 고르면 등록 폼이 주소에서 빠진다', async () => {
    const { requests, search, user } = renderScreen(
      [roleListRoute(), ...roleDetailRoutes()],
      '?tab=roles&new=role',
    );

    await waitForRoleList(requests);

    await user.click(within(roleListPane()).getByRole('button', { name: 'SYN-ROLE-01' }));

    await waitFor(() => {
      expect(new URLSearchParams(search()).get('rol')).toBe('5001');
    });
    expect(new URLSearchParams(search()).has('new')).toBe(false);
  });

  /* 역할 코드는 ROLE_ 일련번호로 미리 채우고 고칠 수 있다(사용자 결정 2026-11-20 · #333). */
  it('역할 추가 팝업은 역할 코드를 ROLE_ 일련번호로 미리 채우고 고칠 수 있다', async () => {
    const { requests, user } = renderScreen([roleListRoute()], ROLES_TAB);

    await waitForRoleList(requests);
    await user.click(screen.getByRole('button', { name: '역할' }));

    await screen.findByRole('dialog', { name: '역할 추가' });
    await waitFor(() => {
      expect(roleCodeField()).toHaveValue('ROLE_001');
    });

    await user.clear(roleCodeField());
    await user.type(roleCodeField(), 'ROLE_CUSTOM');
    expect(roleCodeField()).toHaveValue('ROLE_CUSTOM');
  });

  /* 목록에서 고른 채로 역할 추가를 눌러도 선택이 풀리지 않는다(사용자 지시 2026-11-20 · #333). */
  it('역할 추가 팝업을 열어도 고른 역할이 그대로 남는다', async () => {
    const { requests, search, user } = renderScreen(
      [roleListRoute(), ...roleDetailRoutes()],
      '?tab=roles&rol=5001',
    );

    await waitForRoleList(requests);

    await waitForRoleForm('SYN-ROLE-01');
    await user.click(screen.getByRole('button', { name: '역할' }));

    const dialog = await screen.findByRole('dialog', { name: '역할 추가' });
    await waitFor(() => {
      expect(within(dialog).getByLabelText(/역할 코드/)).toHaveValue('ROLE_001');
    });
    expect(new URLSearchParams(search()).get('rol')).toBe('5001');
    expect(within(roleListPane()).getByRole('button', { name: 'SYN-ROLE-01' })).toHaveAttribute(
      'aria-current',
    );
  });

  it('상세 조회가 실패하면 빈 폼 대신 배너가 나온다', async () => {
    const { requests } = renderScreen(
      [
        roleListRoute(),
        {
          match: (request) => isGet(request, rolePath(5001)),
          respond: () => jsonResponse({ errors: [] }, { status: 500 }),
        },
        rolePermissionsRoute(),
      ],
      '?tab=roles&rol=5001',
    );

    await waitForRoleList(requests);

    expect(await within(roleFormPane()).findByRole('alert')).toBeInTheDocument();
    expect(within(roleFormPane()).queryByLabelText(/역할명/)).not.toBeInTheDocument();
  });

  /** 판정의 주인은 `codeEditable`이다 — 조합 5종은 부품 테스트가 지킨다. */
  it('상세가 준 잠금 판정이 코드 칸에 그대로 걸린다', async () => {
    const { requests } = renderScreen(
      [
        roleListRoute(),
        roleDetailRoute(roleFixtures[0] as Role, {
          editability: { codeEditable: false, reason: 'REFERENCED', referenceCount: 3 },
        }),
        rolePermissionsRoute(),
      ],
      '?tab=roles&rol=5001',
    );

    await waitForRoleList(requests);

    await waitForRoleForm('SYN-ROLE-01');

    expect(roleCodeField()).toBeDisabled();
  });
});

describe('UsersRolesScreen 역할 수정 저장', () => {
  const editRoutes = (respond?: (request: Request) => Response): StubRoute[] => [
    roleListRoute(),
    ...roleDetailRoutes(),
    roleUpdateRoute(5001, respond),
  ];

  const openAndEdit = async (routes: StubRoute[] = editRoutes()) => {
    const rendered = renderScreen(routes, '?tab=roles&rol=5001');

    await waitForRoleList(rendered.requests);
    await waitForRoleForm('SYN-ROLE-01');

    await rendered.user.type(roleNameField(), 'X');

    return rendered;
  };

  const roleWrites = (requests: RecordedRequest[]): RecordedRequest[] =>
    requestsTo(requests, rolePath(5001)).filter((request) => request.method === 'PUT');

  it('수정 본문에 역할 코드와 역할명이 실린다', async () => {
    const { requests, user } = await openAndEdit();

    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(roleWrites(requests)).toHaveLength(1);
    });

    const body = JSON.parse(roleWrites(requests)[0]?.body ?? '{}') as Record<string, unknown>;

    expect(body.roleCode).toBe('SYN-ROLE-01');
    expect(body.roleName).toBe('합성 역할 AX');
    expect(body).not.toHaveProperty('isActive');
    expect(body).not.toHaveProperty('roleId');
  });

  /** 헤더 하나가 빠지면 저장이 통째로 실패한다 — 잠금 토큰은 **상세 경로**에서 나온다. */
  it('수정 요청에 멱등 키와 상세 경로의 잠금 토큰이 둘 다 실린다', async () => {
    const { requests, user } = await openAndEdit();

    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(roleWrites(requests)).toHaveLength(1);
    });

    const headers = roleWrites(requests)[0]?.headers;

    expect(headers?.get('If-Match')).toBe('W/"9"');
    expect(headers?.get('Idempotency-Key')).toMatch(UUID);
  });

  it('저장에 성공하면 목록과 상세를 다시 조회한다', async () => {
    const { requests, user } = await openAndEdit();

    const before = roleRequests(requests).length;

    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(roleRequests(requests).length).toBeGreaterThan(before);
      expect(
        requestsTo(requests, rolePath(5001)).filter((r) => r.method === 'GET').length,
      ).toBeGreaterThan(1);
    });
  });

  /** 빈 `If-Match`는 계약 위반이라 서버가 400으로 되돌린다. 보내지 않고 멈춘다. */
  it('잠금 토큰을 확보하지 못했으면 요청을 보내지 않고 안내한다', async () => {
    const { requests, user } = await openAndEdit([
      roleListRoute(),
      roleDetailRoute(roleFixtures[0] as Role, { etag: null }),
      rolePermissionsRoute(),
      roleUpdateRoute(),
    ]);

    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await within(roleFormPane()).findByRole('alert');

    expect(roleWrites(requests)).toHaveLength(0);
  });

  /** 보내 놓고 서버가 되돌려 주기를 기다리면 사용자가 두 번 기다린다. */
  it('검증에 걸리면 인라인 오류가 나오고 요청이 한 건도 나가지 않는다', async () => {
    const { requests, user } = await openAndEdit();

    await user.clear(roleNameField());
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    expect(await within(roleFormPane()).findByText('필수 입력 항목입니다.')).toBeInTheDocument();
    expect(roleWrites(requests)).toHaveLength(0);
  });

  it('역할 코드 중복은 그 칸 옆 인라인으로 나온다', async () => {
    const { requests, user } = await openAndEdit(
      editRoutes(() =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'roleCode',
                code: 'UNIQUE_VIOLATION',
                message: '이미 쓰고 있는 역할 코드입니다.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    );

    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(roleWrites(requests)).toHaveLength(1);
    });

    expect(
      await within(roleFormPane()).findByText('이미 쓰고 있는 역할 코드입니다.'),
    ).toBeInTheDocument();
  });

  it('저장에 실패해도 폼이 닫히지 않고 입력값이 남는다', async () => {
    const { user } = await openAndEdit(
      editRoutes(() => jsonResponse({ errors: [] }, { status: 500 })),
    );

    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await within(roleFormPane()).findByRole('alert');

    expect(roleNameField()).toHaveValue('합성 역할 AX');
  });

  /* 카드 아래 [취소][저장]은 사용자 설정 카드처럼 사유 문구 없이 비활성만 한다(#333). */
  it('고친 것이 없으면 저장 · 취소가 비활성이다', async () => {
    const { requests } = renderScreen(editRoutes(), '?tab=roles&rol=5001');

    await waitForRoleList(requests);
    await waitForRoleForm('SYN-ROLE-01');

    expect(within(roleSettingsPane()).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(within(roleSettingsPane()).getByRole('button', { name: '취소' })).toBeDisabled();
  });

  /** 취소는 **서버를 부르지 않는다** — 초안을 기준값으로 되돌릴 뿐이다. */
  it('취소는 요청을 보내지 않고 값을 기준값으로 되돌린다', async () => {
    const { requests, user } = await openAndEdit();

    const before = requests.length;

    await user.click(within(roleSettingsPane()).getByRole('button', { name: '취소' }));

    expect(roleNameField()).toHaveValue('합성 역할 A');
    expect(requests).toHaveLength(before);
  });
});

describe('UsersRolesScreen 역할 등록', () => {
  const createRoutes = (respond?: (request: Request) => Response): StubRoute[] => [
    roleListRoute(),
    roleCreateRoute(respond),
    roleDetailRoute({ ...(roleFixtures[0] as Role), roleId: 5009 }),
    rolePermissionsRoute(5009),
  ];

  const openAndFill = async (routes: StubRoute[] = createRoutes()) => {
    const rendered = renderScreen(routes, ROLES_TAB);

    await waitForRoleList(rendered.requests);
    await rendered.user.click(screen.getByRole('button', { name: '역할' }));

    /* 미리 채운 역할 코드를 지우고 고친다(#333). */
    await waitFor(() => {
      expect(roleCodeField()).toHaveValue('ROLE_001');
    });
    await rendered.user.clear(roleCodeField());
    await rendered.user.type(roleCodeField(), 'SYN-ROLE-09');
    await rendered.user.type(roleNameField(), '합성 역할 D');

    return rendered;
  };

  const roleCreates = (requests: RecordedRequest[]): RecordedRequest[] =>
    roleRequests(requests).filter((request) => request.method === 'POST');

  it('등록 요청에 멱등 키만 실린다 — 아직 잠글 대상이 없다', async () => {
    const { requests, user } = await openAndFill();

    await user.click(within(roleCreateDialog()).getByRole('button', { name: '역할 추가' }));

    await waitFor(() => {
      expect(roleCreates(requests)).toHaveLength(1);
    });

    const headers = roleCreates(requests)[0]?.headers;

    expect(headers?.get('Idempotency-Key')).toMatch(UUID);
    expect(headers?.has('If-Match')).toBe(false);
  });

  it('등록 본문에 사용 여부가 실리지 않는다', async () => {
    const { requests, user } = await openAndFill();

    await user.click(within(roleCreateDialog()).getByRole('button', { name: '역할 추가' }));

    await waitFor(() => {
      expect(roleCreates(requests)).toHaveLength(1);
    });

    const body = JSON.parse(roleCreates(requests)[0]?.body ?? '{}') as Record<string, unknown>;

    expect(body.roleCode).toBe('SYN-ROLE-09');
    expect(body.roleName).toBe('합성 역할 D');
    expect(body).not.toHaveProperty('isActive');
  });

  it('등록에 성공하면 방금 만든 역할이 열린다', async () => {
    const { search, user } = await openAndFill();

    await user.click(within(roleCreateDialog()).getByRole('button', { name: '역할 추가' }));

    await waitFor(() => {
      expect(new URLSearchParams(search()).get('rol')).toBe('5009');
    });
    expect(new URLSearchParams(search()).has('new')).toBe(false);
  });

  it('등록에는 사용 중지가 없다 — 아직 없는 자원을 중지할 수 없다', async () => {
    await openAndFill();

    expect(within(roleFormPane()).queryByText('사용 중지')).not.toBeInTheDocument();
  });

  /** 등록 중인 역할에는 아직 부여분이 없다 — 빈 페인을 두면 여기서 무언가 할 수 있다고 읽힌다. */
  it('등록 중에는 기능 권한 페인이 없다', async () => {
    const { requests } = renderScreen(createRoutes(), '?tab=roles&new=role');

    await waitForRoleList(requests);

    expect(screen.queryByRole('region', { name: '기능 권한' })).not.toBeInTheDocument();
  });
});

describe('UsersRolesScreen 역할 사용 중지', () => {
  const deactivateRoutes = (respond?: (request: Request) => Response): StubRoute[] => [
    roleListRoute(),
    ...roleDetailRoutes(),
    roleDeactivateRoute(5001, respond),
  ];

  const openDialog = async (routes: StubRoute[] = deactivateRoutes()) => {
    const rendered = renderScreen(routes, '?tab=roles&rol=5001');

    await waitForRoleList(rendered.requests);
    await waitForRoleForm('SYN-ROLE-01');

    await rendered.user.click(within(roleFormPane()).getByRole('button', { name: '사용 중지' }));

    return rendered;
  };

  const deactivateRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
    requestsTo(requests, `${rolePath(5001)}:deactivate`);

  it('창은 열기 전에는 DOM에 없다', async () => {
    const { requests } = renderScreen(deactivateRoutes(), '?tab=roles&rol=5001');

    await waitForRoleList(requests);
    await waitForRoleForm('SYN-ROLE-01');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('창이 역할의 결과를 밝히고 건수를 내지 않는다', async () => {
    await openDialog();

    const dialog = await screen.findByRole('dialog', { name: '역할 사용 중지' });

    /* 계정 사용 중지 창과 같은 모양 — 대상(역할명 · 역할 코드) · 질문 · 경고(사용자 지시 2026-11-20 · #333). */
    expect(within(dialog).getByText('합성 역할 A')).toBeInTheDocument();
    expect(within(dialog).getByText('역할 코드: SYN-ROLE-01')).toBeInTheDocument();
    expect(within(dialog).getByText(/신규 부여가 제한되며/)).toBeInTheDocument();
    expect(dialog.textContent).not.toMatch(/\d+\s*건/);
  });

  it('확인 요청에 멱등 키와 상세 경로의 잠금 토큰이 둘 다 실린다', async () => {
    const { requests, user } = await openDialog();

    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '사용 중지' }),
    );

    await waitFor(() => {
      expect(deactivateRequests(requests)).toHaveLength(1);
    });

    const headers = deactivateRequests(requests)[0]?.headers;

    expect(headers?.get('If-Match')).toBe('W/"9"');
    expect(headers?.get('Idempotency-Key')).toMatch(UUID);
  });

  it('성공하면 창이 닫히고 목록과 상세를 다시 조회한다', async () => {
    const { requests, user } = await openDialog();

    const before = roleRequests(requests).length;

    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '사용 중지' }),
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(roleRequests(requests).length).toBeGreaterThan(before);
  });

  /** 닫으면 사용자는 무엇이 막았는지 모른 채 같은 버튼을 다시 누른다. */
  it('실패하면 창이 닫히지 않고 배너가 창 안에 나온다', async () => {
    const { user } = await openDialog(
      deactivateRoutes(() => jsonResponse({ errors: [] }, { status: 500 })),
    );

    const dialog = await screen.findByRole('dialog');

    await user.click(within(dialog).getByRole('button', { name: '사용 중지' }));

    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  /* 사용 중지는 표제 줄 단추 — 사용자 상세 정보처럼 사유 문구 없이 비활성만 한다(#333). */
  it('이미 미사용인 역할은 사용 중지가 비활성이다', async () => {
    const inactive = roleFixtures[2] as Role;
    const { requests } = renderScreen(
      [roleListRoute(), roleDetailRoute(inactive), rolePermissionsRoute(inactive.roleId)],
      `?tab=roles&rol=${String(inactive.roleId)}`,
    );

    await waitForRoleList(requests);
    await waitForRoleForm('SYN-ROLE-03');

    expect(within(roleFormPane()).getByRole('button', { name: '사용 중지' })).toBeDisabled();
  });
});

describe('UsersRolesScreen 역할 초안·창의 수명', () => {
  const routesFor = (roleId: number): StubRoute[] => [
    roleListRoute(),
    roleDetailRoute(
      roleFixtures.find((role) => role.roleId === roleId) ?? (roleFixtures[0] as Role),
    ),
    rolePermissionsRoute(roleId),
  ];

  it('다른 역할을 고르면 폼이 그 역할의 값으로 다시 세워진다', async () => {
    const { requests, user } = renderScreen(
      [roleListRoute(), ...routesFor(5001).slice(1), ...routesFor(5002).slice(1)],
      '?tab=roles&rol=5001',
    );

    await waitForRoleList(requests);
    await waitForRoleForm('SYN-ROLE-01');

    await user.type(roleNameField(), 'X');

    await user.click(within(roleListPane()).getByRole('button', { name: 'SYN-ROLE-02' }));
    /* 저장하지 않은 변경이 있어 먼저 묻는다(사용자 탭과 같다 · #333) — 버리기를 고르면 옮긴다. */
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );

    await waitForRoleForm('SYN-ROLE-02');
    expect(roleNameField()).toHaveValue('합성 역할 B');
  });

  /* 조건 · 탭을 바꾸면 고른 역할이 풀린다 — 편집 중이면 먼저 묻는다(말없이 사라지던 문제 · #333). */
  /* 리뷰 지적(#1721) — 「저장하지 않고 나가기」를 골랐으면 고친 내용이 실제로 되돌아간다. */
  it('편집 중에 역할 추가를 누르고 나가기를 고르면 고친 내용이 되돌아간다', async () => {
    const { requests, user } = renderScreen(routesFor(5001), '?tab=roles&rol=5001');

    await waitForRoleList(requests);
    await waitForRoleForm('SYN-ROLE-01');
    await user.type(roleNameField(), 'X');

    await user.click(screen.getByRole('button', { name: '역할' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );
    await user.click(
      within(await screen.findByRole('dialog', { name: '역할 추가' })).getByRole('button', {
        name: '취소',
      }),
    );

    expect(roleNameField()).toHaveValue('합성 역할 A');
  });

  /* 리뷰 지적(#1721) — 팝업은 주소에 없어, 탭을 떠났다 돌아와도 지난 팝업이 다시 서지 않아야 한다. */
  it('역할 추가 팝업을 연 채 주소로 탭을 옮겼다 돌아오면 팝업이 다시 열리지 않는다', async () => {
    const { requests, goTo, user } = renderScreen(
      [...routesFor(5001), userListRoute(), departmentsRoute()],
      '?tab=roles',
    );

    await waitForRoleList(requests);
    await user.click(screen.getByRole('button', { name: '역할' }));
    await screen.findByRole('dialog', { name: '역할 추가' });

    goTo(`${ROUTE}?tab=users`);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '역할 추가' })).not.toBeInTheDocument();
    });
    goTo(`${ROUTE}?tab=roles`);
    await waitForRoleList(requests);

    expect(screen.queryByRole('dialog', { name: '역할 추가' })).not.toBeInTheDocument();
  });

  it('편집 중에 사용자 관리 탭으로 옮기면 먼저 묻고, 나가기를 고르면 옮긴다', async () => {
    const { requests, search, user } = renderScreen(
      [...routesFor(5001), userListRoute(), departmentsRoute()],
      '?tab=roles&rol=5001',
    );

    await waitForRoleList(requests);
    await waitForRoleForm('SYN-ROLE-01');
    await user.type(roleNameField(), 'X');

    await user.click(screen.getByRole('tab', { name: '사용자 관리' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );

    await waitFor(() => {
      expect(new URLSearchParams(search()).get('tab')).toBe('users');
    });
  });

  /**
   * 주소를 직접 옮기는 경로는 뒤로가기·주소 손 편집·공유 링크가 밟는 길이며
   * 클릭 핸들러가 하는 정리를 하나도 거치지 않는다.
   */
  it('주소를 직접 옮겨도 폼이 그 역할의 값으로 다시 세워진다', async () => {
    const { requests, goTo, user } = renderScreen(
      [roleListRoute(), ...routesFor(5001).slice(1), ...routesFor(5002).slice(1)],
      '?tab=roles&rol=5001',
    );

    await waitForRoleList(requests);
    await waitForRoleForm('SYN-ROLE-01');

    await user.type(roleNameField(), 'X');

    goTo('/system/users-roles?tab=roles&rol=5002');

    await waitForRoleForm('SYN-ROLE-02');
    expect(roleNameField()).toHaveValue('합성 역할 B');
  });

  /**
   * 창을 클릭 핸들러로만 닫으면 주소를 직접 옮기는 경로가 샌다 —
   * 앞 역할을 중지하려고 연 창이 **다음 역할을 중지한다.**
   */
  it('창을 연 채 주소로 다른 역할에 가면 창이 닫히고 아무 요청도 나가지 않는다', async () => {
    const { requests, goTo, user } = renderScreen(
      [
        roleListRoute(),
        ...routesFor(5001).slice(1),
        ...routesFor(5002).slice(1),
        roleDeactivateRoute(5001),
        roleDeactivateRoute(5002),
      ],
      '?tab=roles&rol=5001',
    );

    await waitForRoleList(requests);
    await waitForRoleForm('SYN-ROLE-01');

    await user.click(within(roleFormPane()).getByRole('button', { name: '사용 중지' }));
    await screen.findByRole('dialog');

    goTo('/system/users-roles?tab=roles&rol=5002');

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(requests.filter((request) => request.url.pathname.includes(':deactivate'))).toHaveLength(
      0,
    );
  });

  it('앞 역할의 인라인 오류가 다음 역할의 폼에 따라오지 않는다', async () => {
    const { requests, user } = renderScreen(
      [
        roleListRoute(),
        ...routesFor(5001).slice(1),
        ...routesFor(5002).slice(1),
        roleUpdateRoute(),
      ],
      '?tab=roles&rol=5001',
    );

    await waitForRoleList(requests);
    await waitForRoleForm('SYN-ROLE-01');

    await user.clear(roleNameField());
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    expect(await within(roleFormPane()).findByText('필수 입력 항목입니다.')).toBeInTheDocument();

    await user.click(within(roleListPane()).getByRole('button', { name: 'SYN-ROLE-02' }));
    /* 저장하지 않은 변경이 있어 먼저 묻는다(사용자 탭과 같다 · #333) — 버리기를 고르면 옮긴다. */
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );

    await waitForRoleForm('SYN-ROLE-02');

    expect(within(roleFormPane()).queryByText('필수 입력 항목입니다.')).not.toBeInTheDocument();
  });

  /**
   * 편집 대상이 그대로면 초안을 다시 세우지 않는다 — **출처가 바뀔 때만** 세운다.
   * 매 렌더 다시 세우면 사용자가 입력하는 동안 값이 서버 값으로 되돌아간다.
   */
  it('같은 역할을 다시 골라도 고치던 값이 남는다', async () => {
    const { requests, user } = renderScreen(
      [roleListRoute(), ...routesFor(5001).slice(1)],
      '?tab=roles&rol=5001',
    );

    await waitForRoleList(requests);
    await waitForRoleForm('SYN-ROLE-01');

    await user.type(roleNameField(), 'X');

    await user.click(within(roleListPane()).getByRole('button', { name: 'SYN-ROLE-01' }));

    expect(roleNameField()).toHaveValue('합성 역할 AX');
  });
});

describe('UsersRolesScreen 기능 권한 격자', () => {
  const gridRoutes = (
    items = rolePermissionFixtures,
    catalog = permissionCatalogFixtures,
  ): StubRoute[] => [
    roleListRoute(),
    roleDetailRoute(),
    rolePermissionsRoute(5001, items),
    permissionCatalogRoute(catalog),
  ];

  const openRole = async (routes: StubRoute[] = gridRoutes()) => {
    const rendered = renderScreen(routes, '?tab=roles&rol=5001');

    await waitForRoleList(rendered.requests);

    return rendered;
  };

  /**
   * 권한 확인칸 — 표가 세로라 **행마다 하나씩**이다(#1308). 차례는 묶음 차례 그대로다.
   * 이름이 「역할 · 권한 이름 · 상태」라 그 값으로 상태를 읽는다.
   */
  const gridCells = async (): Promise<HTMLElement[]> => {
    await within(permissionPane()).findByRole('table');

    /* 묶음 머리 확인칸(「묶음 전체」)은 빼고 권한 행의 칸만 센다(#333). */
    return within(permissionPane())
      .getAllByRole('checkbox')
      .filter((box) => !(box.getAttribute('aria-label') ?? '').includes('묶음 전체'));
  };

  /* 역할 설정 카드 아래 [저장] 한 번이 고친 구역(역할 정보 · 기능 권한)을 모두 보낸다(사용자 탭과 같다 · #333). */
  it('역할 정보와 권한을 함께 고치면 저장 한 번에 둘 다 나간다', async () => {
    const { requests, user } = await openRole([
      ...gridRoutes(),
      roleUpdateRoute(),
      permissionReplaceRoute(),
    ]);

    const cells = await gridCells();
    await waitForRoleForm('SYN-ROLE-01');
    await user.type(roleNameField(), 'X');
    await user.click(cells[2] as HTMLElement);
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(
        requests.filter(
          (request) =>
            request.method === 'PUT' &&
            [rolePath(5001), rolePermissionsPath(5001)].includes(request.url.pathname),
        ),
      ).toHaveLength(2);
    });
  });

  it('묶음 확인칸을 누르면 그 묶음만 켜져 저장 본문에 실린다', async () => {
    const { requests, user } = await openRole([...gridRoutes(), permissionReplaceRoute()]);

    await gridCells();
    const groupBoxes = within(permissionPane()).getAllByRole('checkbox', { name: /묶음 전체/ });
    await user.click(groupBoxes[0] as HTMLElement);
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(replaceBodyOf(requests)).not.toEqual({});
    });
  });

  /* 내 역할의 권한을 바꾸면 메뉴 · 다른 화면 버튼이 새로고침 없이 따라오도록 세션을 다시 읽는다(omf-all-around#388). */
  it('권한을 저장하면 로그인 세션을 다시 읽는다', async () => {
    const { queryClient, user } = await openRole([...gridRoutes(), permissionReplaceRoute()]);
    const refetch = vi.spyOn(queryClient, 'refetchQueries');

    const cells = await gridCells();
    await user.click(cells[2] as HTMLElement);
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(refetch).toHaveBeenCalledWith({ queryKey: sessionKeys.current });
    });
  });

  /* 고른 줄을 다시 누르면 선택이 풀린다(사용자 목록과 같다 · #333). */
  it('고른 역할을 다시 누르면 선택이 풀리고 안내로 돌아간다', async () => {
    const { search, user } = await openRole();

    await waitForRoleForm('SYN-ROLE-01');
    await user.click(within(roleListPane()).getByRole('button', { name: 'SYN-ROLE-01' }));

    await waitFor(() => {
      expect(new URLSearchParams(search()).has('rol')).toBe(false);
    });
    expect(within(roleSettingsPane()).getByText('역할을 선택해 주세요.')).toBeInTheDocument();
  });

  const replaceBodyOf = (requests: RecordedRequest[]): Record<string, unknown> => {
    const put = requests.find(
      (request) => request.method === 'PUT' && request.url.pathname === rolePermissionsPath(5001),
    );

    return JSON.parse(put?.body ?? '{}') as Record<string, unknown>;
  };

  /**
   * ⭐ **행은 후보 목록에서 온다.** 부여분만 보면 아무것도 받지 않은 역할에 행이 하나도 서지
   * 않아 **권한을 새로 줄 수 없다** — 표가 보기 전용으로 닫혀 있던 까닭이 그것이었다.
   */
  it('역할을 고르면 후보와 부여분을 둘 다 조회하고 후보 이름이 행으로 나온다', async () => {
    const { requests } = await openRole();

    await within(permissionPane()).findByRole('table');

    expect(requestsTo(requests, rolePermissionsPath(5001))).toHaveLength(1);
    expect(requestsTo(requests, '/app/permissions')).toHaveLength(1);

    const rowText = within(permissionPane())
      .getAllByRole('row')
      .map((row) => row.textContent ?? '');

    for (const name of ['합성 권한 하나', '합성 권한 둘', '합성 권한 셋']) {
      expect(rowText.some((line) => line.includes(name))).toBe(true);
    }
  });

  /** 부여되지 않은 칸이 **실제로 선다** — 그 칸이 없으면 권한을 새로 줄 자리가 없다. */
  it('부여되지 않은 후보도 칸으로 서고 상태가 갈린다', async () => {
    await openRole();

    expect((await gridCells()).map((cell) => cell.getAttribute('aria-label'))).toEqual([
      'SYN-ROLE-01 · 합성 권한 하나 · 부여됨',
      'SYN-ROLE-01 · 합성 권한 둘 · 부여됨',
      'SYN-ROLE-01 · 합성 권한 셋 · 부여되지 않음',
    ]);
  });

  /**
   * 표가 세로가 되면서 역할은 행이 아니라 **표의 대상**이다. 어느 역할의 표인지가 설명과
   * 칸 이름에 남아야 한다 — 남지 않으면 역할을 바꿨는지 화면에서 읽을 수 없다.
   */
  it('표가 어느 역할의 것인지 말한다', async () => {
    await openRole();

    await within(permissionPane()).findByRole('table');

    expect(within(permissionPane()).getByText('SYN-ROLE-01 역할의 기능 권한')).toBeInTheDocument();
    expect((await gridCells())[0]?.getAttribute('aria-label')).toContain('SYN-ROLE-01');
  });

  it('고르기 전에는 페인이 없고 그 역할의 부여분을 조회하지도 않는다', async () => {
    const { requests } = renderScreen(gridRoutes(), ROLES_TAB);

    await waitForRoleList(requests);

    expect(screen.queryByRole('region', { name: '기능 권한' })).not.toBeInTheDocument();
    expect(requestsTo(requests, rolePermissionsPath(5001))).toHaveLength(0);
  });

  /** 칸을 눌러야 권한을 줄 수 있다 — 키보드로도 닿아야 해서 표식이 붙는다. */
  it('칸을 누르면 그 자리의 부여 상태가 바뀐다', async () => {
    const { user } = await openRole();

    const cells = await gridCells();

    /* 확인칸이라 키보드로 바로 닿는다 — 가로 격자 때는 셀에 tabindex 를 얹어야 했다. */
    expect(cells[2]).toBeEnabled();

    await user.click(cells[2] as HTMLElement);

    expect((await gridCells())[2]?.getAttribute('aria-label')).toBe(
      'SYN-ROLE-01 · 합성 권한 셋 · 부여됨',
    );
  });

  /**
   * ⭐ **전체 선택·해제는 고르기만 한다**(#1308 · 사용자 지시). 권한이 117개라 손으로 켜는
   * 비용이 크다. 서버로 나가는 것은 「저장」뿐이라 한 번의 오조작이 바로 반영되지 않는다.
   */
  it('전체 선택을 누르면 표의 모든 권한이 켜진다', async () => {
    const { requests, user } = await openRole([...gridRoutes(), permissionReplaceRoute()]);

    await within(permissionPane()).findByRole('table');
    await user.click(within(permissionPane()).getByRole('button', { name: '모든 권한 선택' }));

    for (const box of await gridCells()) expect(box).toBeChecked();

    /* 고르기만 한다 — 아직 아무것도 나가지 않았다. */
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  it('전체 해제를 누르면 표의 모든 권한이 꺼진다', async () => {
    const { user } = await openRole();

    await within(permissionPane()).findByRole('table');
    await user.click(within(permissionPane()).getByRole('button', { name: '모든 권한 해제' }));

    for (const box of await gridCells()) expect(box).not.toBeChecked();
  });

  it('전체 선택 뒤 저장하면 후보 전부가 본문에 실린다', async () => {
    const { requests, user } = await openRole([...gridRoutes(), permissionReplaceRoute()]);

    await within(permissionPane()).findByRole('table');
    await user.click(within(permissionPane()).getByRole('button', { name: '모든 권한 선택' }));
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(replaceBodyOf(requests)).toEqual({
        permissionCodes: ['SYN-PERM-01', 'SYN-PERM-02', 'SYN-PERM-03'],
      });
    });
  });

  /** ⛔ 전체 회수도 **명시적으로** 보낸다 — 빈 본문이 곧 「전부 거둔다」다. */
  it('전체 해제 뒤 저장하면 빈 목록이 실린다', async () => {
    const { requests, user } = await openRole([...gridRoutes(), permissionReplaceRoute()]);

    await within(permissionPane()).findByRole('table');
    await user.click(within(permissionPane()).getByRole('button', { name: '모든 권한 해제' }));
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(replaceBodyOf(requests)).toEqual({ permissionCodes: [] });
    });
  });

  /** 되돌리는 길은 「취소」다 — 전체 해제가 되돌릴 수 없는 조작이 아니어야 한다. */
  it('전체 해제한 뒤 취소하면 서버 부여분으로 돌아온다', async () => {
    const { user } = await openRole();

    await within(permissionPane()).findByRole('table');
    await user.click(within(permissionPane()).getByRole('button', { name: '모든 권한 해제' }));
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '취소' }));

    expect((await gridCells()).map((box) => box.getAttribute('aria-label'))).toEqual([
      'SYN-ROLE-01 · 합성 권한 하나 · 부여됨',
      'SYN-ROLE-01 · 합성 권한 둘 · 부여됨',
      'SYN-ROLE-01 · 합성 권한 셋 · 부여되지 않음',
    ]);
  });

  /** ⛔ 고친 것이 없으면 저장이 서지 않는다 — 누를 것이 없는 버튼을 두지 않는다. */
  it('고치기 전에는 저장이 비활성이다', async () => {
    await openRole();

    await within(permissionPane()).findByRole('table');

    expect(within(roleSettingsPane()).getByRole('button', { name: '저장' })).toBeDisabled();
  });

  /**
   * ⭐ **전체 치환이다.** 바뀐 것만 실으면 나머지가 통째로 회수된다.
   * 차례는 격자가 그린 차례라 같은 선택에서 늘 같은 본문이 나간다.
   */
  it('저장하면 최종 목록 전체를 한 번에 치환한다', async () => {
    const { requests, user } = await openRole([...gridRoutes(), permissionReplaceRoute()]);

    const cells = await gridCells();

    await user.click(cells[2] as HTMLElement);
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(replaceBodyOf(requests)).toEqual({
        permissionCodes: ['SYN-PERM-01', 'SYN-PERM-02', 'SYN-PERM-03'],
      });
    });
  });

  /**
   * 계약에 이 쓰기의 `If-Match` 파라미터 자체가 없다 — `role_permission`에는 `version_no`가
   * 없어 낙관적 잠금 대상이 아니다. 상세 경로를 넘기면 토큰을 못 찾아 **요청이 나가지 않는다.**
   */
  it('치환에 멱등 키가 실리고 잠금 토큰은 실리지 않는다', async () => {
    const { requests, user } = await openRole([...gridRoutes(), permissionReplaceRoute()]);

    const cells = await gridCells();

    await user.click(cells[2] as HTMLElement);
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(requests.some((request) => request.method === 'PUT')).toBe(true);
    });

    const put = requests.find((request) => request.method === 'PUT');

    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID);
    expect(put?.headers.get('If-Match')).toBeNull();
  });

  /**
   * **서버 응답이 정본이다** — 보낸 목록을 그대로 두면 서버가 접은 중복이나 조정을 놓친다.
   *
   * 스텁이 **상태를 갖는다.** 치환 뒤의 재조회가 옛 값을 돌려주면 이 시험은 화면이 무엇을
   * 기준값으로 삼는지 재지 못한다 — 실제 서버처럼 치환한 값이 다시 나와야 한다.
   */
  it('저장이 끝나면 서버가 돌려준 부여분이 격자의 기준값이 된다', async () => {
    /* 서버가 「합성 권한 셋」만 남기도록 조정했다고 본다. */
    let stored: RolePermission[] = rolePermissionFixtures;
    const adjusted: RolePermission[] = [
      { rolePermissionId: 8003, roleId: 5001, permissionCode: 'SYN-PERM-03' },
    ];

    const { user } = await openRole([
      roleListRoute(),
      roleDetailRoute(),
      {
        match: (request) => isGet(request, rolePermissionsPath(5001)),
        respond: () => jsonResponse({ items: stored }),
      },
      permissionCatalogRoute(),
      permissionReplaceRoute(5001, () => {
        stored = adjusted;

        return jsonResponse({ items: adjusted });
      }),
    ]);

    const cells = await gridCells();

    await user.click(cells[2] as HTMLElement);
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(async () => {
      expect((await gridCells()).map((cell) => cell.getAttribute('aria-label'))).toEqual([
        'SYN-ROLE-01 · 합성 권한 하나 · 부여되지 않음',
        'SYN-ROLE-01 · 합성 권한 둘 · 부여되지 않음',
        'SYN-ROLE-01 · 합성 권한 셋 · 부여됨',
      ]);
    });
  });

  /**
   * ⛔ **고친 채 다른 역할로 옮기면 체크가 따라가면 안 된다.** 초안은 출처(부여분 응답)가
   * 바뀔 때만 다시 세우는데, 그 판정이 무너지면 **A 역할에서 켠 칸이 B 역할에 켜진 채로
   * 보이고 그대로 저장된다.** 같은 화면의 다른 초안 넷이 모두 이 시험을 갖는다.
   */
  it('다른 역할을 고르면 초안이 그 역할의 부여분으로 다시 세워진다', async () => {
    const { user } = await openRole([
      roleListRoute(),
      roleDetailRoute(),
      roleDetailRoute(roleFixtures[1] as Role),
      rolePermissionsRoute(5001, rolePermissionFixtures),
      rolePermissionsRoute(5002, []),
      permissionCatalogRoute(),
    ]);

    const cells = await gridCells();

    await user.click(cells[2] as HTMLElement);

    /* 선행 단언 — 지금은 고친 상태다. 이것이 없으면 뒤 단언이 무엇을 보는지 알 수 없다. */
    expect(within(roleSettingsPane()).getByRole('button', { name: '저장' })).toBeEnabled();

    await user.click(within(roleListPane()).getByRole('button', { name: 'SYN-ROLE-02' }));
    /* 저장하지 않은 변경이 있어 먼저 묻는다(사용자 탭과 같다 · #333) — 버리기를 고르면 옮긴다. */
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );

    await waitFor(() => {
      expect(
        within(permissionPane()).getByText('SYN-ROLE-02 역할의 기능 권한'),
      ).toBeInTheDocument();
    });

    /* B 역할은 부여가 0건이다 — A 에서 켠 칸이 따라오지 않는다. */
    expect((await gridCells()).map((cell) => cell.getAttribute('aria-label'))).toEqual([
      'SYN-ROLE-02 · 합성 권한 하나 · 부여되지 않음',
      'SYN-ROLE-02 · 합성 권한 둘 · 부여되지 않음',
      'SYN-ROLE-02 · 합성 권한 셋 · 부여되지 않음',
    ]);
    expect(within(roleSettingsPane()).getByRole('button', { name: '저장' })).toBeDisabled();
  });

  /**
   * ⛔ **후보 밖 열을 끄면 열이 사라지면 안 된다.** 사라지면 무엇을 껐는지도 모르고, 되돌리려면
   * 다른 편집까지 버리는 「취소」밖에 남지 않는다. 열이 빠지며 칸 위치가 밀려 오클릭도 난다.
   */
  it('후보 밖 부여분을 꺼도 열이 남아 다시 켤 수 있다', async () => {
    const { user } = await openRole(
      gridRoutes(rolePermissionFixtures, [
        { code: 'SYN-PERM-01', name: '합성 권한 하나', groupCode: '01' },
      ]),
    );

    const labelsOf = async (): Promise<(string | null)[]> =>
      (await gridCells()).map((cell) => cell.getAttribute('aria-label'));

    expect(await labelsOf()).toEqual([
      'SYN-ROLE-01 · 합성 권한 하나 · 부여됨',
      'SYN-ROLE-01 · SYN-PERM-02 · 부여됨',
    ]);

    const unlisted = (await gridCells())[1] as HTMLElement;

    await user.click(unlisted);

    expect(await labelsOf()).toEqual([
      'SYN-ROLE-01 · 합성 권한 하나 · 부여됨',
      'SYN-ROLE-01 · SYN-PERM-02 · 부여되지 않음',
    ]);

    await user.click((await gridCells())[1] as HTMLElement);

    expect(await labelsOf()).toEqual([
      'SYN-ROLE-01 · 합성 권한 하나 · 부여됨',
      'SYN-ROLE-01 · SYN-PERM-02 · 부여됨',
    ]);
  });

  it('취소하면 고치기 전 상태로 돌아간다', async () => {
    const { requests, user } = await openRole([...gridRoutes(), permissionReplaceRoute()]);

    const cells = await gridCells();

    await user.click(cells[2] as HTMLElement);
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '취소' }));

    expect((await gridCells())[2]?.getAttribute('aria-label')).toBe(
      'SYN-ROLE-01 · 합성 권한 셋 · 부여되지 않음',
    );
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  /**
   * ⭐ **마지막 관리자 차단은 화면이 미리 판정하지 않는다.** 판정 기준이 「그 권한 보유자 수」라
   * 화면에는 셀 근거가 없다. 서버 거부를 받아 **무엇을 하면 되는지**로 옮긴다(공유계약 G-3).
   */
  it('마지막 관리자 차단(LAST_ADMIN)은 화면의 말로 되말한다', async () => {
    const { user } = await openRole([
      ...gridRoutes(),
      permissionReplaceRoute(5001, () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'LAST_ADMIN', message: 'last admin' }] },
          { status: 400 },
        ),
      ),
    ]);

    const cells = await gridCells();

    await user.click(cells[0] as HTMLElement);
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    expect(
      await within(permissionPane()).findByText('이 권한을 가진 사람이 없어집니다'),
    ).toBeInTheDocument();
    expect(within(permissionPane()).queryByText('last admin')).not.toBeInTheDocument();
  });

  /** ⛔ 모르는 코드까지 삼키면 서버가 새 오류를 내려도 화면이 옛말만 하게 된다. */
  it('그 밖의 저장 실패는 서버 문구를 그대로 낸다', async () => {
    const { user } = await openRole([
      ...gridRoutes(),
      permissionReplaceRoute(5001, () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'SYN-OTHER', message: '합성 서버 문구' }] },
          { status: 400 },
        ),
      ),
    ]);

    const cells = await gridCells();

    await user.click(cells[0] as HTMLElement);
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    expect(await within(permissionPane()).findByText('합성 서버 문구')).toBeInTheDocument();
  });

  /**
   * ⛔ **후보에 없는 부여분을 빼지 않는다.** 빼면 실제로 가진 권한이 화면에서 사라지고,
   * 그 상태로 저장하면 보여 준 적도 없는 부여가 조용히 회수된다.
   */
  it('후보에 없는 부여분도 열로 서고 그 사실을 알린다', async () => {
    await openRole(
      gridRoutes(rolePermissionFixtures, [
        { code: 'SYN-PERM-01', name: '합성 권한 하나', groupCode: '01' },
      ]),
    );

    expect((await gridCells()).map((cell) => cell.getAttribute('aria-label'))).toEqual([
      'SYN-ROLE-01 · 합성 권한 하나 · 부여됨',
      'SYN-ROLE-01 · SYN-PERM-02 · 부여됨',
    ]);
    expect(
      within(permissionPane()).getByText(/목록에 없는 권한이 이 역할에 남아 있습니다/),
    ).toBeVisible();
  });

  /**
   * 열 없는 격자는 라벨 칸만 남은 빈 표가 된다. 이것은 「부여가 0건」이 아니라
   * **「줄 수 있는 후보가 0건」**이다 — 그 둘을 가려 말한다.
   */
  it('후보가 0건이면 격자 머리줄 아래 빈 상태와 안내가 나온다', async () => {
    await openRole(gridRoutes([], []));

    expect(
      await within(permissionPane()).findByText('부여할 수 있는 기능 권한이 없습니다'),
    ).toBeInTheDocument();
    /* 빈 목록 통일(2026-11-25) — 머리줄 + 빈 줄 하나뿐, 권한 줄은 없다. */
    expect(within(within(permissionPane()).getByRole('table')).getAllByRole('row')).toHaveLength(2);
  });

  /** 실패를 빈 상태로 내면 「부여된 권한이 없습니다」가 되어 없는 사실을 단정한다. */
  it('부여분 조회가 실패하면 빈 상태가 아니라 배너가 나온다', async () => {
    await openRole([
      roleListRoute(),
      roleDetailRoute(),
      rolePermissionsErrorRoute(),
      permissionCatalogRoute(),
    ]);

    expect(await within(permissionPane()).findByRole('alert')).toBeInTheDocument();
    expect(
      within(permissionPane()).queryByText('부여할 수 있는 기능 권한이 없습니다'),
    ).not.toBeInTheDocument();
    expect(within(permissionPane()).queryByRole('table')).not.toBeInTheDocument();
  });

  /**
   * ⛔ **반쪽 격자에서 저장하게 두지 않는다.** 후보를 못 받으면 줄 수 있는 칸을 모르는데,
   * 그 상태의 격자는 「없다」고 말하게 되고 저장하면 못 본 권한이 회수된다.
   */
  it('후보 조회가 실패해도 격자를 내지 않고 배너를 낸다', async () => {
    await openRole([
      roleListRoute(),
      roleDetailRoute(),
      rolePermissionsRoute(),
      permissionCatalogErrorRoute(),
    ]);

    expect(await within(permissionPane()).findByRole('alert')).toBeInTheDocument();
    expect(within(permissionPane()).queryByRole('table')).not.toBeInTheDocument();
  });

  it('권한 조회 실패의 「다시 시도」가 실제로 다시 조회한다', async () => {
    const { requests, user } = await openRole([
      roleListRoute(),
      roleDetailRoute(),
      rolePermissionsErrorRoute(),
      permissionCatalogRoute(),
    ]);

    await within(permissionPane()).findByRole('alert');

    const before = requestsTo(requests, rolePermissionsPath(5001)).length;

    await user.click(within(permissionPane()).getByRole('button', { name: '다시 시도' }));

    await waitFor(() => {
      expect(requestsTo(requests, rolePermissionsPath(5001)).length).toBeGreaterThan(before);
    });
  });
});

/**
 * 역할을 만들고 고치고 중지하는 일은 **역할·권한 탭**에서 일어나는데, 그 결과가 보이는 자리는
 * **사용자 탭의 역할 부여 확인칸**이다. 앱의 기본 `staleTime`이 30초라 재마운트만으로는 다시
 * 조회되지 않으므로, 무효화하지 않으면 방금 만든 역할이 부여 목록에 없고 고친 이름이 옛 이름
 * 그대로이며 중지한 역할에 「(미사용)」이 붙지 않는다.
 */
describe('UsersRolesScreen 역할 쓰기가 사용자 탭의 선택 목록을 갱신한다', () => {
  const ROLE_LOOKUP_KEY = ['users-roles-lookups', 'roles'] as const;

  /** 사용자 탭에서 부여 목록을 먼저 본다 — 그래야 선택 목록이 캐시에 오른다. */
  const warmRoleLookup = async (routes: StubRoute[]) => {
    const rendered = renderScreen(
      [userListRoute(), departmentsRoute(), userDetailRoute(), ...roleRoutes(), ...routes],
      '?usr=1001',
    );

    await waitForUserList(rendered.requests);
    await screen.findByRole('region', { name: '사용자 역할' });

    // 선행 단언 — 아직 아무것도 무효화되지 않았다. 이것이 없으면 뒤 단언이 무엇을 보는지 알 수 없다.
    expect(rendered.queryClient.getQueryState(ROLE_LOOKUP_KEY)).toBeDefined();
    expect(isInvalidated(rendered.queryClient, ROLE_LOOKUP_KEY)).toBe(false);

    return rendered;
  };

  /**
   * 좁힘이 유지되는 키들. 역할 쓰기는 사용자 자료를 바꾸지 않으므로 여기까지 무효화하면
   * 사용자 탭에서 편집 중이던 폼과 초안이 서버 값으로 되돌아간다(PR ②가 세운 규칙).
   */
  const expectUserSideUntouched = (queryClient: QueryClient): void => {
    expect(isInvalidated(queryClient, ['users-roles-users', 'detail', 1001])).toBe(false);
    expect(isInvalidated(queryClient, ['users-roles-users', 'roles', 1001])).toBe(false);
    expect(isInvalidated(queryClient, ['users-roles-users', 'data-scopes', 1001])).toBe(false);
  };

  it('역할을 새로 만들면 선택 목록이 무효화된다', async () => {
    const { requests, queryClient, goTo, user } = await warmRoleLookup([
      roleListRoute(),
      roleCreateRoute(),
      roleDetailRoute({ ...(roleFixtures[0] as Role), roleId: 5009 }),
      rolePermissionsRoute(5009),
    ]);

    goTo(`${ROUTE}?tab=roles`);
    await waitForRoleList(requests);
    await user.click(screen.getByRole('button', { name: '역할' }));

    await waitFor(() => {
      expect(roleCodeField()).toHaveValue('ROLE_001');
    });
    await user.clear(roleCodeField());
    await user.type(roleCodeField(), 'SYN-ROLE-09');
    await user.type(roleNameField(), '합성 역할 D');
    /*
     * 추가 팝업이 다음 역할 코드를 정하려고 선택 목록을 쓰고 있어(#333) 무효화되면 곧바로 다시 받는다 —
     * 무효화 표시 대신 다시 받은 요청으로 확인한다.
     */
    const lookupCalls = (): number =>
      requests.filter(
        (request) =>
          request.url.pathname === ROLES_PATH && request.url.search === '?includeInactive=true',
      ).length;
    const before = lookupCalls();
    await user.click(within(roleCreateDialog()).getByRole('button', { name: '역할 추가' }));

    await waitFor(() => {
      expect(isInvalidated(queryClient, ROLE_LOOKUP_KEY) || lookupCalls() > before).toBe(true);
    });

    expectUserSideUntouched(queryClient);
  });

  it('역할 이름을 고치면 선택 목록이 무효화된다', async () => {
    const { requests, queryClient, goTo, user } = await warmRoleLookup([
      roleListRoute(),
      ...roleDetailRoutes(),
      roleUpdateRoute(),
    ]);

    goTo(`${ROUTE}?tab=roles&rol=5001`);
    await waitForRoleList(requests);
    await waitForRoleForm('SYN-ROLE-01');

    await user.type(roleNameField(), 'X');
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(isInvalidated(queryClient, ROLE_LOOKUP_KEY)).toBe(true);
    });

    expectUserSideUntouched(queryClient);
  });

  it('역할을 사용 중지하면 선택 목록이 무효화된다', async () => {
    const { requests, queryClient, goTo, user } = await warmRoleLookup([
      roleListRoute(),
      ...roleDetailRoutes(),
      roleDeactivateRoute(),
    ]);

    goTo(`${ROUTE}?tab=roles&rol=5001`);
    await waitForRoleList(requests);
    await waitForRoleForm('SYN-ROLE-01');

    await user.click(within(roleFormPane()).getByRole('button', { name: '사용 중지' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '사용 중지' }),
    );

    await waitFor(() => {
      expect(isInvalidated(queryClient, ROLE_LOOKUP_KEY)).toBe(true);
    });

    expectUserSideUntouched(queryClient);
  });

  /* 사용 중지한 역할의 권한은 세션에서 빠진다 — 내 역할이면 메뉴가 새로고침 없이 따라온다(omf-all-around#388). */
  it('역할을 사용 중지하면 로그인 세션을 다시 읽는다', async () => {
    const { requests, queryClient, goTo, user } = await warmRoleLookup([
      roleListRoute(),
      ...roleDetailRoutes(),
      roleDeactivateRoute(),
    ]);
    const refetch = vi.spyOn(queryClient, 'refetchQueries');

    goTo(`${ROUTE}?tab=roles&rol=5001`);
    await waitForRoleList(requests);
    await waitForRoleForm('SYN-ROLE-01');

    await user.click(within(roleFormPane()).getByRole('button', { name: '사용 중지' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '사용 중지' }),
    );

    await waitFor(() => {
      expect(refetch).toHaveBeenCalledWith({ queryKey: sessionKeys.current });
    });
  });
});

/**
 * 주소는 손으로 고쳐지는 자리다. 조건 쪽에는 이미 그 검사가 있으나(부서 번호·쪽 번호)
 * **선택 쪽**에는 없었다 — 탭이 둘이 되면서 「그 탭에 없는 자원의 선택 번호」가 실제로 들어온다.
 * 그 번호를 읽으면 **보이지도 않는 자원의 상세를 조회한다.**
 */
describe('UsersRolesScreen 탭·모드가 아닌 선택 번호는 읽지 않는다', () => {
  it('사용자 탭에서는 역할 선택 번호를 읽지 않는다', async () => {
    const { requests } = renderScreen(
      [userListRoute(), departmentsRoute(), roleDetailRoute(), rolePermissionsRoute()],
      '?tab=users&rol=5001',
    );

    await waitForUserList(requests);

    expect(requestsTo(requests, rolePath(5001))).toHaveLength(0);
    expect(requestsTo(requests, rolePermissionsPath(5001))).toHaveLength(0);
    expect(screen.queryByRole('region', { name: '기능 권한' })).not.toBeInTheDocument();
  });

  it('역할 탭에서는 사용자 선택 번호를 읽지 않는다', async () => {
    const { requests } = renderScreen(
      [roleListRoute(), userDetailRoute(), userRolesRoute(), userDataScopesRoute()],
      '?tab=roles&usr=1001',
    );

    await waitForRoleList(requests);

    expect(requestsTo(requests, `${USERS_PATH}/1001`)).toHaveLength(0);
    expect(requestsTo(requests, userRolesPath(1001))).toHaveLength(0);
    expect(requestsTo(requests, dataScopesPath(1001))).toHaveLength(0);
    expect(screen.queryByRole('region', { name: '사용자 역할' })).not.toBeInTheDocument();
  });

  /** 만들고 있는 자원에는 상세가 없다 — 등록 폼이 열려 있는데 남의 상세를 부르면 폼이 그 값으로 채워진다. */
  /* 역할 추가는 팝업이라 주소에 남지 않는다 — 옛 주소의 등록 표시는 팝업을 열지 않는다(#333). */
  it('주소의 역할 등록 표시로는 추가 팝업이 열리지 않는다', async () => {
    const { requests } = renderScreen([roleListRoute()], '?tab=roles&new=role');

    await waitForRoleList(requests);

    expect(screen.queryByRole('dialog', { name: '역할 추가' })).not.toBeInTheDocument();
  });
});

/**
 * 행 라벨을 지어내지 않는 판단은 옳으나, **기다려도 오지 않는 경우**가 있다 —
 * 상세가 실패하고 그 역할이 지금 쪽의 목록에도 없으면(주소로 직접 들어온 자리) 이름을 영영 못 받고,
 * 앱이 `retry: 0`이라 스스로 회복되지도 않는다. 그때 진행 표시로 두면
 * **권한 자료는 이미 손에 있는데 「불러오는 중」이 굳는다.**
 */
describe('UsersRolesScreen 상세를 못 받은 역할의 기능 권한 격자', () => {
  /** 목록에 5002만 있다 — 고른 5001의 이름을 목록에서도 찾을 수 없다. */
  const orphanRoutes: StubRoute[] = [
    roleListRoute([roleFixtures[1] as Role], { page: 1, size: 50, total: 1 }),
    {
      match: (request) => isGet(request, rolePath(5001)),
      respond: () => jsonResponse({ errors: [] }, { status: 500 }),
    },
    rolePermissionsRoute(),
    permissionCatalogRoute(),
  ];

  it('상세가 실패하고 목록에도 없으면 진행 표시로 굳지 않는다', async () => {
    const { requests } = renderScreen(orphanRoutes, '?tab=roles&rol=5001');

    await waitForRoleList(requests);

    // 권한 조회는 성공했다 — 자료가 손에 있는데도 굳는가를 보는 것이 이 테스트다.
    await waitFor(() => {
      expect(requestsTo(requests, rolePermissionsPath(5001))).toHaveLength(1);
    });

    // 상세 실패는 역할 정보 페인이 이미 말하고 있다.
    expect(await within(roleFormPane()).findByRole('alert')).toBeInTheDocument();

    expect(
      screen.queryByRole('status', { name: '기능 권한을 불러오는 중' }),
    ).not.toBeInTheDocument();
  });

  /** 하나의 실패를 배너 둘로 내면 사용자가 서로 다른 두 가지 일이 났다고 읽는다. */
  it('같은 실패를 두 번 말하지 않는다 — 격자 페인을 두지 않는다', async () => {
    const { requests } = renderScreen(orphanRoutes, '?tab=roles&rol=5001');

    await waitForRoleList(requests);
    await within(roleFormPane()).findByRole('alert');

    expect(screen.queryByRole('region', { name: '기능 권한' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  /** 다시 시도가 성공하면 이름이 오고 격자가 선다 — 페인을 영영 지우는 것이 아니다. */
  it('「다시 시도」로 상세가 오면 표가 선다', async () => {
    let failDetail = true;

    const { requests, user } = renderScreen(
      [
        roleListRoute([roleFixtures[1] as Role], { page: 1, size: 50, total: 1 }),
        {
          match: (request) => isGet(request, rolePath(5001)),
          respond: () =>
            failDetail
              ? jsonResponse({ errors: [] }, { status: 500 })
              : jsonResponse(
                  { role: roleFixtures[0], editability: EDITABLE },
                  { headers: { ETag: 'W/"9"' } },
                ),
        },
        rolePermissionsRoute(),
        permissionCatalogRoute(),
      ],
      '?tab=roles&rol=5001',
    );

    await waitForRoleList(requests);
    await within(roleFormPane()).findByRole('alert');

    // 선행 단언 — 지금은 표가 없다. 이것이 없으면 뒤 단언이 무엇을 보는지 알 수 없다.
    expect(screen.queryByRole('region', { name: '기능 권한' })).not.toBeInTheDocument();

    failDetail = false;
    await user.click(within(roleFormPane()).getByRole('button', { name: '다시 시도' }));

    expect(await within(permissionPane()).findByRole('table')).toBeInTheDocument();
    expect(within(permissionPane()).getByText('SYN-ROLE-01 역할의 기능 권한')).toBeInTheDocument();
  });
});

/* 「저장」 한 번에 알림 하나 — 역할·범위를 따로 저장해도 「저장했습니다」는 한 번(omf-all-around#456). */
describe('UsersRolesScreen 저장 알림', () => {
  const editRolesAndScopes = async (routes: StubRoute[]) => {
    const rendered = await openDataScopes(routes);

    await waitFor(() => {
      expect(within(roleAssignPane()).getAllByRole('checkbox').length).toBeGreaterThan(0);
    });
    await rendered.user.click(roleCheckbox('합성 역할 B'));
    await rendered.user.click(
      within(dataScopePane()).getByRole('button', {
        name: 'SYN-BU-01 · 합성 사업부 A · SYN-PLT-01 · 합성 공장 A 범위 삭제',
      }),
    );
    await rendered.user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    return rendered;
  };

  it('역할과 범위를 함께 저장해도 알림은 하나다', async () => {
    const { requests } = await editRolesAndScopes([roleAssignRoute(), dataScopeReplaceRoute()]);

    await waitForDataScopePut(requests);
    await waitFor(() => {
      expect(userRolesRequests(requests).some((request) => request.method === 'PUT')).toBe(true);
    });
    // 알림은 묶음의 마지막 성공에서만 난다 — 보이면 두 응답이 모두 처리된 뒤다.
    await screen.findByText('저장했습니다');
    expect(screen.getAllByText('저장했습니다')).toHaveLength(1);
  });

  it('한 구역이라도 실패하면 성공 알림을 내지 않는다', async () => {
    const { requests } = await editRolesAndScopes([
      roleAssignRoute(),
      dataScopeReplaceRoute(1001, () =>
        jsonResponse(
          {
            errors: [
              { scope: 'screen', code: 'STATE_LOCKED', message: '범위를 저장할 수 없습니다.' },
            ],
          },
          { status: 400 },
        ),
      ),
    ]);

    expect(await screen.findByText('범위를 저장할 수 없습니다.')).toBeInTheDocument();
    await waitFor(() => {
      expect(userRolesRequests(requests).some((request) => request.method === 'PUT')).toBe(true);
    });
    // 역할 저장은 성공했다 — 서버 응답(B 없음)으로 체크가 다시 선다. 그래도 성공 알림은 없다.
    await waitFor(() => {
      expect(roleCheckbox('합성 역할 B')).not.toBeChecked();
    });
    expect(screen.queryByText('저장했습니다')).not.toBeInTheDocument();
  });

  it('한 구역만 고쳤으면 그 저장의 알림이 그대로 하나 나온다', async () => {
    const { user } = await openRoleAssign([roleAssignRoute()]);

    await user.click(roleCheckbox('합성 역할 B'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    expect(screen.getAllByText('저장했습니다')).toHaveLength(1);
  });
});
