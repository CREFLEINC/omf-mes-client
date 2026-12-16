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

const roleLookupRoute = (
  items = roleFixtures,
  pageMeta: PageStub = { page: 1, size: 50, total: roleFixtures.length },
): StubRoute => ({
  match: (request) => isGet(request, ROLES_PATH),
  respond: () => jsonResponse({ items, page: pageMeta }),
});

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

const roleRoutes = (appUserId = 1001): StubRoute[] => [
  roleLookupRoute(),
  userRolesRoute(appUserId),
  businessUnitsRoute(),
  plantsRoute(),
  userDataScopesRoute(appUserId),
];

const EDITABLE: Editability = { codeEditable: true, reason: 'EDITABLE', referenceCount: 0 };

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

const rolePermissionsRoute = (roleId = 5001, items = rolePermissionFixtures): StubRoute => ({
  match: (request) => isGet(request, rolePermissionsPath(roleId)),
  respond: () => jsonResponse({ items }),
});

const rolePermissionsErrorRoute = (roleId = 5001, status = 500): StubRoute => ({
  match: (request) => isGet(request, rolePermissionsPath(roleId)),
  respond: () => jsonResponse({ errors: [] }, { status }),
});

const permissionCatalogRoute = (items = permissionCatalogFixtures): StubRoute => ({
  match: (request) => isGet(request, '/app/permissions'),
  respond: () => jsonResponse({ items }),
});

const permissionCatalogErrorRoute = (status = 500): StubRoute => ({
  match: (request) => isGet(request, '/app/permissions'),
  respond: () => jsonResponse({ errors: [] }, { status }),
});

const permissionReplaceRoute = (
  roleId = 5001,
  respond: (request: Request) => Response = () => jsonResponse({ items: rolePermissionFixtures }),
): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' && new URL(request.url).pathname === rolePermissionsPath(roleId),
  respond,
});

const roleDetailRoutes = (roleId = 5001): StubRoute[] => [
  roleDetailRoute(roleFixtures.find((role) => role.roleId === roleId) ?? (roleFixtures[0] as Role)),
  rolePermissionsRoute(roleId),
  permissionCatalogRoute(),
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

const isInvalidated = (queryClient: QueryClient, queryKey: readonly unknown[]): boolean =>
  queryClient.getQueryState(queryKey)?.isInvalidated ?? false;

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

const userRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, USERS_PATH).filter((request) => !request.url.searchParams.has('statusCode'));

const userListPane = (): HTMLElement => screen.getByRole('region', { name: '사용자 목록' });

const userSearchPane = (): HTMLElement => screen.getByRole('region', { name: '사용자 조회 조건' });

const waitForUserList = async (requests: RecordedRequest[]): Promise<void> => {
  await waitFor(() => {
    expect(userRequests(requests).length).toBeGreaterThan(0);
  });
  await within(userListPane()).findByRole('table');
};

const roleListPane = (): HTMLElement => screen.getByRole('region', { name: '역할 목록' });

const roleSearchPane = (): HTMLElement => screen.getByRole('region', { name: '역할 조회 조건' });

const roleFormPane = (): HTMLElement => screen.getByRole('region', { name: '역할 상세 정보' });

const roleSettingsPane = (): HTMLElement => screen.getByRole('region', { name: '역할 설정' });

const roleCreateDialog = (): HTMLElement => screen.getByRole('dialog', { name: '역할 추가' });

const permissionPane = (): HTMLElement => screen.getByRole('region', { name: '기능 권한' });

const roleRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, ROLES_PATH).filter((request) => !request.url.searchParams.has('isActive'));

const waitForRoleList = async (requests: RecordedRequest[]): Promise<void> => {
  await waitFor(() => {
    expect(roleRequests(requests).length).toBeGreaterThan(0);
  });
  await within(roleListPane()).findByRole('table');
};

const ROLES_TAB = '?tab=roles';

const roleCodeField = (): HTMLElement => within(roleFormPane()).getByLabelText(/역할 코드/);

const roleNameField = (): HTMLElement => within(roleFormPane()).getByLabelText(/역할명/);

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

  it('빈 조건·꺼진 확인칸·첫 쪽은 요청에 실리지 않는다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()]);

    await waitForUserList(requests);

    const params = userRequests(requests)[0]?.url.searchParams;

    for (const key of ['q', 'departmentId', 'includeInactive', 'page']) {
      expect(params?.has(key)).toBe(false);
    }
  });

  it('머리글과 탐색경로가 없다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()]);

    await waitForUserList(requests);

    expect(screen.queryByRole('heading', { name: '사용자·역할·권한' })).not.toBeInTheDocument();
    expect(screen.queryByText('시스템 관리')).not.toBeInTheDocument();
  });
});

describe('UsersRolesScreen 탭', () => {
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

  it('부서 번호가 이상한 주소는 조건에서 빠지고 요청에도 실리지 않는다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()], '?dept=abc');

    await waitForUserList(requests);

    const url = userRequests(requests)[0]?.url;

    expect(url?.searchParams.has('departmentId')).toBe(false);
    expect(url?.href).not.toContain('NaN');
  });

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
const settingsPane = (): HTMLElement => screen.getByRole('region', { name: '사용자 설정' });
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
    expect(detailRequests(requests)).toHaveLength(1);
  });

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

  it('고르기 전에는 안내만 서고 역할·접근범위 카드는 없다', async () => {
    const { requests } = renderScreen([userListRoute(), departmentsRoute()]);

    await waitForUserList(requests);

    expect(
      within(settingsPane()).getByText(
        '선택한 사용자의 상세 정보, 역할, 데이터 접근 범위가 표시됩니다.',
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
    expect(within(userFormPane()).getByText(/이메일 형식이 올바르지 않습니다/)).toBeInTheDocument();
    expect(requests.some((request) => request.method === 'PUT')).toBe(false);
  });

  it('상한을 넘는 길이는 저장 전에 막히고 요청이 나가지 않는다', async () => {
    const { requests, user } = await openUserDetail([userUpdateRoute()]);

    await user.clear(within(userFormPane()).getByRole('textbox', { name: '이름' }));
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
      await within(userFormPane()).findByText(/공백만 입력할 수 없습니다/),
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
      plantsRoute(),
      dataScopeReplaceRoute(1009),
      ...extraRoutes,
    ]);

    await waitForUserList(rendered.requests);
    await rendered.user.click(screen.getByRole('button', { name: '사용자' }));
    await within(userFormPane()).findByRole('textbox', { name: '로그인 아이디' });

    await rendered.user.click(within(userFormPane()).getByLabelText('공장'));
    await rendered.user.click(
      await screen.findByRole('option', { name: 'SYN-PLT-01 · 합성 공장 A' }),
    );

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
      const { requests, user } = renderScreen([userListRoute(), departmentsRoute(), plantsRoute()]);

      await waitForUserList(requests);
      await user.click(screen.getByRole('button', { name: '사용자' }));
      const dialog = await screen.findByRole('dialog', { name: '사용자 추가' });

      expect(within(dialog).getByRole('button', { name: '사용자 추가' })).toBeDisabled();

      await user.type(
        within(dialog).getByRole('textbox', { name: '로그인 아이디' }),
        'SYN-LOGIN-09',
      );
      await user.type(within(dialog).getByRole('textbox', { name: '이름' }), '합성 사용자 Z');

      expect(within(dialog).getByRole('button', { name: '사용자 추가' })).toBeDisabled();

      await user.click(within(dialog).getByLabelText('공장'));
      await user.click(await screen.findByRole('option', { name: 'SYN-PLT-01 · 합성 공장 A' }));

      expect(within(dialog).getByRole('button', { name: '사용자 추가' })).toBeEnabled();
    });

    it('등록한 뒤 고른 공장을 그 계정의 권한 범위로 저장한다', async () => {
      const { requests, user } = await fillCreateForm([userCreateRoute()]);

      await user.click(within(createDialog()).getByRole('button', { name: '사용자 추가' }));

      await waitFor(() => {
        expect(
          requests.filter(
            (request) => request.method === 'PUT' && request.url.pathname === dataScopesPath(1009),
          ),
        ).toHaveLength(1);
      });
      const put = requests.find((request) => request.url.pathname === dataScopesPath(1009));
      expect(JSON.parse(put?.body ?? '{}')).toEqual({
        scopes: [{ businessUnitId: null, plantId: 4001 }],
      });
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

  describe('초기 비밀번호', () => {
    const SYNTHETIC_DEFAULT_PASSWORD = 'SynDefault-01';
    const SYNTHETIC_TYPED_PASSWORD = 'SynTyped02';

    const passwordErrorText = '초기 비밀번호는 숫자와 영문을 섞어 8자 이상으로 입력해 주세요.';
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

      await user.click(within(createDialog()).getByRole('button', { name: '사용자 추가' }));
      expect(requests.some((request) => request.method === 'POST')).toBe(false);
    });

    it('규칙을 어기는 값은 즉시 메시지가 뜨고 채우면 사라진다', async () => {
      vi.stubEnv('VITE_DEFAULT_INITIAL_PASSWORD', SYNTHETIC_DEFAULT_PASSWORD);

      const { user } = await openCreateForm();

      expect(passwordBoxOf()).toBeValid();

      await user.clear(passwordBoxOf());
      await user.type(passwordBoxOf(), 'aaaaaaaa');

      await waitFor(() => {
        expect(passwordBoxOf()).toBeInvalid();
      });
      expect(within(userFormPane()).getByText(passwordErrorText)).toBeInTheDocument();

      await user.type(passwordBoxOf(), '1');

      await waitFor(() => {
        expect(passwordBoxOf()).toBeValid();
      });
      expect(within(userFormPane()).queryByText(passwordErrorText)).not.toBeInTheDocument();
    });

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

describe('UsersRolesScreen 등록 저장 실패', () => {
  const SYNTHETIC_PASSING_PASSWORD = 'SynCreatePw1';

  const passwordErrorText = '초기 비밀번호는 숫자와 영문을 섞어 8자 이상으로 입력해 주세요.';

  const openFilledCreateForm = async (extraRoutes: StubRoute[]) => {
    const rendered = renderScreen([
      userListRoute(),
      departmentsRoute(),
      userDetailRoute(),
      plantsRoute(),
      ...extraRoutes,
    ]);

    await waitForUserList(rendered.requests);
    await rendered.user.click(screen.getByRole('button', { name: '사용자' }));
    await within(userFormPane()).findByRole('textbox', { name: '로그인 아이디' });

    await rendered.user.click(within(userFormPane()).getByLabelText('공장'));
    await rendered.user.click(
      await screen.findByRole('option', { name: 'SYN-PLT-01 · 합성 공장 A' }),
    );

    await rendered.user.type(
      within(userFormPane()).getByRole('textbox', { name: '로그인 아이디' }),
      'SYN-LOGIN-10',
    );
    await rendered.user.type(
      within(userFormPane()).getByRole('textbox', { name: '이름' }),
      '합성 사용자 필드오류',
    );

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

    expect(await within(userFormPane()).findByText(serverMessage)).toBeInTheDocument();
    expect(within(userFormPane()).getByLabelText('초기 비밀번호')).toBeInvalid();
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
    await within(userFormPane()).findByText(serverMessage);

    const passwordBox = within(userFormPane()).getByLabelText('초기 비밀번호');
    await user.clear(passwordBox);
    await user.type(passwordBox, 'aaaaaaaa');

    await waitFor(() => {
      expect(within(userFormPane()).getByText(passwordErrorText)).toBeInTheDocument();
    });
    expect(within(userFormPane()).queryByText(serverMessage)).not.toBeInTheDocument();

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

  it('창은 열기 전에는 DOM에 없다', async () => {
    await openUserDetail([userDeactivateRoute()]);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/로그인할 수 없습니다/)).not.toBeInTheDocument();
  });

  it('창이 대상과 로그인 불가를 밝히고 건수를 내지 않는다', async () => {
    await openDeactivateDialog([userDeactivateRoute()]);

    const dialog = screen.getByRole('dialog', { name: '계정 사용 중지' });

    expect(within(dialog).getByText('사용 중지 대상')).toBeInTheDocument();
    expect(within(dialog).getByText(/로그인할 수 없습니다/)).toBeInTheDocument();
    expect(dialog.textContent).not.toMatch(/\d+\s*건/);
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
  it('편집 중 목록 캐시가 갱신돼도 폼의 값이 되돌아가지 않는다', async () => {
    const { requests, user } = await openUserDetail([userUpdateRoute()]);

    await user.clear(within(userFormPane()).getByRole('textbox', { name: '이름' }));
    await user.type(within(userFormPane()).getByRole('textbox', { name: '이름' }), '합성 사용자 Z');

    await user.click(within(userSearchPane()).getByRole('checkbox', { name: '미사용 포함' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );
    await waitFor(() => {
      expect(userRequests(requests).length).toBeGreaterThan(1);
    });

    expect(screen.queryByRole('textbox', { name: '이름' })).not.toBeInTheDocument();
  });

  it('이미 본 사용자로 주소를 직접 되돌려도 폼이 그 사용자의 값으로 다시 세워진다', async () => {
    const nameBox = () => within(userFormPane()).getByRole('textbox', { name: '이름' });

    const { goTo, user } = await openUserDetail([
      userDetailRoute({ ...filledUserFixture, appUserId: 1002, userName: '합성 사용자 B' }),
      userRolesRoute(1002, []),
      userDataScopesRoute(1002, []),
    ]);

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

    goTo(`${ROUTE}?usr=1002`);

    await waitFor(() => {
      expect(nameBox()).toHaveValue('합성 사용자 B');
    });
  });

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

  it('등록에 실패한 뒤 폼을 닫았다 다시 열면 앞선 실패 배너가 없다', async () => {
    const { requests, user } = renderScreen([
      userListRoute(),
      departmentsRoute(),
      plantsRoute(),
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
    await user.click(within(userFormPane()).getByLabelText('공장'));
    await user.click(await screen.findByRole('option', { name: 'SYN-PLT-01 · 합성 공장 A' }));
    await user.click(within(createDialog()).getByRole('button', { name: '사용자 추가' }));
    await within(userFormPane()).findByText('등록이 막혔습니다.');

    await user.click(within(createDialog()).getByRole('button', { name: '취소' }));
    await user.click(screen.getByRole('button', { name: '사용자' }));

    await within(userFormPane()).findByRole('textbox', { name: '로그인 아이디' });
    expect(screen.queryByText('등록이 막혔습니다.')).not.toBeInTheDocument();
    expect(within(userFormPane()).getByRole('textbox', { name: '이름' })).toHaveValue('');
  });

  it('중지 요청이 진행되는 동안 창이 닫히지 않는다', async () => {
    const neverEndingResponse = (): Response =>
      new Response(
        new ReadableStream({
          start() {},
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

  it('저장 본문이 최종 상태 전체이고 순서는 고른 순서가 아니라 선택 목록 순서다', async () => {
    const { requests, user } = await openRoleAssign([roleAssignRoute()]);

    await user.click(roleCheckbox('합성 역할 B'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(userRolesRequests(requests).some((request) => request.method === 'PUT')).toBe(true);
    });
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
      within(roleAssignPane()).queryByText('선택할 수 있는 역할이 없습니다'),
    ).not.toBeInTheDocument();
    expect(within(roleAssignPane()).queryAllByRole('checkbox')).toHaveLength(0);
    expect(
      within(roleAssignPane()).queryByText(/선택 목록을 불러오지 못했습니다/),
    ).not.toBeInTheDocument();
    expect(requests.length).toBeGreaterThan(0);
  });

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
    expect(roleCheckbox('합성 역할 A')).not.toBeChecked();
  });

  it('치환 저장은 부여분만 다시 조회하고 상세·목록은 다시 부르지 않는다', async () => {
    const { requests, user } = await openRoleAssign([roleAssignRoute()]);

    const grantsBefore = userRolesRequests(requests).filter((r) => r.method === 'GET').length;
    const detailBefore = detailRequests(requests).length;
    const listBefore = userRequests(requests).length;

    await user.click(roleCheckbox('합성 역할 B'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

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

  it('고친 것이 없으면 저장이 비활성이고 사유 문구는 내지 않는다', async () => {
    await openRoleAssign([roleAssignRoute()]);

    expect(within(settingsPane()).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(
      within(roleAssignPane()).queryByText(/저장은 변경된 내용이 있을 때/),
    ).not.toBeInTheDocument();
  });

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
    expect(roleCheckbox('합성 역할 A')).not.toBeChecked();
  });

  it('이미 본 사용자로 주소를 직접 되돌려도 체크가 그 사용자의 부여분으로 다시 세워진다', async () => {
    const userB: AppUser = { ...filledUserFixture, appUserId: 1002, userName: '합성 사용자 B' };

    const { goTo } = await openRoleAssign([
      userDetailRoute(userB, { etag: 'W/"1002"' }),
      userRolesRoute(1002, [{ userRoleId: 7010, appUserId: 1002, roleId: 5002 }]),
      userDataScopesRoute(1002, []),
    ]);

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

  it('서버가 거부하면 화면 수준 오류가 배너로 나온다', async () => {
    const { user } = await openRoleAssign([screenErrorRoute()]);

    await user.click(roleCheckbox('합성 역할 B'));
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    expect(
      await within(roleAssignPane()).findByText('이 변경은 허용되지 않습니다.'),
    ).toBeInTheDocument();
  });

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

describe('UsersRolesScreen 역할 부여 — 화면이 잠금을 판정하지 않는다', () => {
  it('사용 중인 역할의 확인칸은 하나도 비활성이 아니다', async () => {
    await openRoleAssign([roleAssignRoute()]);

    expect(roleCheckbox('합성 역할 A')).toBeEnabled();
    expect(roleCheckbox('합성 역할 B')).toBeEnabled();
  });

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

  it('이미 있는 범위와 겹치는 줄은 확인이 비활성이다', async () => {
    const { user } = await openDataScopes([dataScopeReplaceRoute()]);

    await user.click(within(dataScopePane()).getByRole('button', { name: '범위 추가' }));

    const dialog = await screen.findByRole('dialog');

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

  it('서버가 거부하면 배너가 서고 표의 줄이 사라지지 않는다', async () => {
    const { user } = await openDataScopes([rejectRoute('PAIR', '범위를 확인하세요.')]);

    await user.click(
      within(dataScopePane()).getByRole('button', {
        name: 'SYN-BU-02 · 합성 사업부 B · (전체) 범위 삭제',
      }),
    );
    await user.click(within(settingsPane()).getByRole('button', { name: '저장' }));

    expect(await within(dataScopePane()).findByText('범위를 확인하세요.')).toBeInTheDocument();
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

  it('부서가 어떤 요청 쿼리에도 실리지 않는다', async () => {
    const { requests } = renderScreen([roleListRoute()], '?tab=roles&dept=3001&q=SYN');

    await waitForRoleList(requests);

    for (const request of requests) {
      expect(request.url.searchParams.has('departmentId')).toBe(false);
    }
  });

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

  it('조회에 실패하면 배너가 서고 표도 빈 상태도 나오지 않는다', async () => {
    const { requests } = renderScreen([roleListErrorRoute(500)], ROLES_TAB);

    await waitFor(() => {
      expect(roleRequests(requests).length).toBeGreaterThan(0);
    });

    expect(await within(roleListPane()).findByRole('alert')).toBeInTheDocument();
    expect(within(roleListPane()).queryByRole('table')).not.toBeInTheDocument();
    expect(within(roleListPane()).queryByText('등록된 역할이 없습니다')).not.toBeInTheDocument();
  });

  it('「다시 시도」를 누르면 목록을 실제로 다시 조회한다', async () => {
    const { requests, user } = renderScreen([roleListErrorRoute(500)], ROLES_TAB);

    await within(roleListPane()).findByRole('alert');

    const before = roleRequests(requests).length;

    await user.click(within(roleListPane()).getByRole('button', { name: '다시 시도' }));

    await waitFor(() => {
      expect(roleRequests(requests).length).toBeGreaterThan(before);
    });
  });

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

  it('역할 추가 팝업은 필수 칸이 차야 추가를 누를 수 있다', async () => {
    const { requests, user } = renderScreen([roleListRoute()], ROLES_TAB);

    await waitForRoleList(requests);
    await user.click(screen.getByRole('button', { name: '역할' }));

    const addButton = within(await screen.findByRole('dialog', { name: '역할 추가' })).getByRole(
      'button',
      { name: '역할 추가' },
    );
    expect(addButton).toBeDisabled();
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

  it('고친 것이 없으면 저장 · 취소가 비활성이다', async () => {
    const { requests } = renderScreen(editRoutes(), '?tab=roles&rol=5001');

    await waitForRoleList(requests);
    await waitForRoleForm('SYN-ROLE-01');

    expect(within(roleSettingsPane()).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(within(roleSettingsPane()).getByRole('button', { name: '취소' })).toBeDisabled();
  });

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

  it('실패하면 창이 닫히지 않고 배너가 창 안에 나온다', async () => {
    const { user } = await openDialog(
      deactivateRoutes(() => jsonResponse({ errors: [] }, { status: 500 })),
    );

    const dialog = await screen.findByRole('dialog');

    await user.click(within(dialog).getByRole('button', { name: '사용 중지' }));

    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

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
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );

    await waitForRoleForm('SYN-ROLE-02');
    expect(roleNameField()).toHaveValue('합성 역할 B');
  });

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
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );

    await waitForRoleForm('SYN-ROLE-02');

    expect(within(roleFormPane()).queryByText('필수 입력 항목입니다.')).not.toBeInTheDocument();
  });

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

  const gridCells = async (): Promise<HTMLElement[]> => {
    await within(permissionPane()).findByRole('table');

    return within(permissionPane())
      .getAllByRole('checkbox')
      .filter((box) => !(box.getAttribute('aria-label') ?? '').includes('그룹 전체'));
  };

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
    const groupBoxes = within(permissionPane()).getAllByRole('checkbox', { name: /그룹 전체/ });
    await user.click(groupBoxes[0] as HTMLElement);
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(replaceBodyOf(requests)).not.toEqual({});
    });
  });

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

  it('부여되지 않은 후보도 칸으로 서고 상태가 갈린다', async () => {
    await openRole();

    expect((await gridCells()).map((cell) => cell.getAttribute('aria-label'))).toEqual([
      'SYN-ROLE-01 · 합성 권한 하나 · 부여됨',
      'SYN-ROLE-01 · 합성 권한 둘 · 부여됨',
      'SYN-ROLE-01 · 합성 권한 셋 · 부여되지 않음',
    ]);
  });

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

  it('칸을 누르면 그 자리의 부여 상태가 바뀐다', async () => {
    const { user } = await openRole();

    const cells = await gridCells();

    expect(cells[2]).toBeEnabled();

    await user.click(cells[2] as HTMLElement);

    expect((await gridCells())[2]?.getAttribute('aria-label')).toBe(
      'SYN-ROLE-01 · 합성 권한 셋 · 부여됨',
    );
  });

  it('전체 선택을 누르면 표의 모든 권한이 켜진다', async () => {
    const { requests, user } = await openRole([...gridRoutes(), permissionReplaceRoute()]);

    await within(permissionPane()).findByRole('table');
    await user.click(within(permissionPane()).getByRole('button', { name: '모든 권한 선택' }));

    for (const box of await gridCells()) expect(box).toBeChecked();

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

  it('전체 해제 뒤 저장하면 빈 목록이 실린다', async () => {
    const { requests, user } = await openRole([...gridRoutes(), permissionReplaceRoute()]);

    await within(permissionPane()).findByRole('table');
    await user.click(within(permissionPane()).getByRole('button', { name: '모든 권한 해제' }));
    await user.click(within(roleSettingsPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(replaceBodyOf(requests)).toEqual({ permissionCodes: [] });
    });
  });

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

  it('고치기 전에는 저장이 비활성이다', async () => {
    await openRole();

    await within(permissionPane()).findByRole('table');

    expect(within(roleSettingsPane()).getByRole('button', { name: '저장' })).toBeDisabled();
  });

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

  it('저장이 끝나면 서버가 돌려준 부여분이 격자의 기준값이 된다', async () => {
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

    expect(within(roleSettingsPane()).getByRole('button', { name: '저장' })).toBeEnabled();

    await user.click(within(roleListPane()).getByRole('button', { name: 'SYN-ROLE-02' }));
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

    expect((await gridCells()).map((cell) => cell.getAttribute('aria-label'))).toEqual([
      'SYN-ROLE-02 · 합성 권한 하나 · 부여되지 않음',
      'SYN-ROLE-02 · 합성 권한 둘 · 부여되지 않음',
      'SYN-ROLE-02 · 합성 권한 셋 · 부여되지 않음',
    ]);
    expect(within(roleSettingsPane()).getByRole('button', { name: '저장' })).toBeDisabled();
  });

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
      await within(permissionPane()).findByText('이 권한을 가진 사용자가 없어집니다'),
    ).toBeInTheDocument();
    expect(within(permissionPane()).queryByText('last admin')).not.toBeInTheDocument();
  });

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

  it('후보가 0건이면 격자 머리줄 아래 빈 상태와 안내가 나온다', async () => {
    await openRole(gridRoutes([], []));

    expect(
      await within(permissionPane()).findByText('부여할 수 있는 기능 권한이 없습니다'),
    ).toBeInTheDocument();
    expect(within(within(permissionPane()).getByRole('table')).getAllByRole('row')).toHaveLength(2);
  });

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

describe('UsersRolesScreen 역할 쓰기가 사용자 탭의 선택 목록을 갱신한다', () => {
  const ROLE_LOOKUP_KEY = ['users-roles-lookups', 'roles'] as const;

  const warmRoleLookup = async (routes: StubRoute[]) => {
    const rendered = renderScreen(
      [userListRoute(), departmentsRoute(), userDetailRoute(), ...roleRoutes(), ...routes],
      '?usr=1001',
    );

    await waitForUserList(rendered.requests);
    await screen.findByRole('region', { name: '사용자 역할' });

    expect(rendered.queryClient.getQueryState(ROLE_LOOKUP_KEY)).toBeDefined();
    expect(isInvalidated(rendered.queryClient, ROLE_LOOKUP_KEY)).toBe(false);

    return rendered;
  };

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

  it('주소의 역할 등록 표시로는 추가 팝업이 열리지 않는다', async () => {
    const { requests } = renderScreen([roleListRoute()], '?tab=roles&new=role');

    await waitForRoleList(requests);

    expect(screen.queryByRole('dialog', { name: '역할 추가' })).not.toBeInTheDocument();
  });
});

describe('UsersRolesScreen 상세를 못 받은 역할의 기능 권한 격자', () => {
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

    await waitFor(() => {
      expect(requestsTo(requests, rolePermissionsPath(5001))).toHaveLength(1);
    });

    expect(await within(roleFormPane()).findByRole('alert')).toBeInTheDocument();

    expect(
      screen.queryByRole('status', { name: '기능 권한을 불러오는 중' }),
    ).not.toBeInTheDocument();
  });

  it('같은 실패를 두 번 말하지 않는다 — 격자 페인을 두지 않는다', async () => {
    const { requests } = renderScreen(orphanRoutes, '?tab=roles&rol=5001');

    await waitForRoleList(requests);
    await within(roleFormPane()).findByRole('alert');

    expect(screen.queryByRole('region', { name: '기능 권한' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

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

    expect(screen.queryByRole('region', { name: '기능 권한' })).not.toBeInTheDocument();

    failDetail = false;
    await user.click(within(roleFormPane()).getByRole('button', { name: '다시 시도' }));

    expect(await within(permissionPane()).findByRole('table')).toBeInTheDocument();
    expect(within(permissionPane()).getByText('SYN-ROLE-01 역할의 기능 권한')).toBeInTheDocument();
  });
});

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
