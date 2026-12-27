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
import { DEPARTMENT_LIST_KEY } from '../../patterns/department-list';
import { CODE_VALUE_LIST_KEY } from '../../patterns/code-value-list';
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
    url.searchParams.get('size') === '200'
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

describe('CommonCodeScreen — 코드그룹 목록 조회', () => {
  it('화면에 들어오면 목록 요청이 한 번 나가고 조건이 없으면 쪽 크기만 싣는다', async () => {
    const { requests } = renderScreen([codeGroupListRoute()]);

    expect(await screen.findByRole('button', { name: 'SYN-GRP-01' })).toBeInTheDocument();

    const first = codeGroupRequests(requests);
    expect(first).toHaveLength(1);
    expect(first[0]?.url.search).toBe('?size=100');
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
});

describe('CommonCodeScreen — 조회 실패 (C10)', () => {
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

  it('중지에 성공하면 다른 화면이 받아 둔 그 그룹의 코드값 목록도 다음에 다시 받게 한다', async () => {
    const { user, queryClient } = await openEditForm();
    const listOfOtherScreen = [...CODE_VALUE_LIST_KEY, { codeGroupCode: 'LOT_STATUS' }];
    queryClient.setQueryData(listOfOtherScreen, {
      items: [],
      page: { page: 1, size: 200, total: 0 },
      truncated: false,
    });

    await user.click(within(codeGroupFormPane()).getByRole('button', { name: '사용 중지' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }));

    await waitFor(() => {
      expect(queryClient.getQueryState(listOfOtherScreen)?.isInvalidated).toBe(true);
    });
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

  it('저장에 성공하면 다른 화면이 받아 둔 코드값 목록을 다음에 다시 받게 한다', async () => {
    const { user, queryClient } = await openCodeValueForm([updateRoute]);
    const listOfOtherScreen = [
      ...CODE_VALUE_LIST_KEY,
      { codeGroupCode: 'LOT_STATUS', includeInactive: true },
    ];
    queryClient.setQueryData(listOfOtherScreen, {
      items: [],
      page: { page: 1, size: 200, total: 0 },
      truncated: false,
    });

    await user.type(screen.getByLabelText('코드명'), 'X');
    await user.click(within(codeValueFormPane()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(queryClient.getQueryState(listOfOtherScreen)?.isInvalidated).toBe(true);
    });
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
});

describe('CommonCodeScreen — 부서 목록 조회 (C41·C45·C47)', () => {
  it('조직 탭에 들어오면 부서 목록 요청이 한 번 나간다', async () => {
    const { requests } = renderScreen(orgRoutes(), '?tab=org');

    expect(await screen.findByRole('button', { name: 'SYN-DEPT-01' })).toBeInTheDocument();

    const sent = departmentRequests(requests);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url.search).toBe('?size=100');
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
});

describe('CommonCodeScreen — 상위 부서 선택지 (C51·C52)', () => {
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

  it('사용 중지하면 다른 화면이 받아 둔 부서 목록을 낡은 것으로 돌려 다음에 다시 받게 한다', async () => {
    const { requests, user, queryClient } = renderScreen(
      [...orgDetailRoutes(), deactivateRoute(() => jsonResponse(departmentFixtures[0]))],
      '?tab=org&dep=3001',
    );
    const listOfOtherScreen = [...DEPARTMENT_LIST_KEY, 'valid-only'];
    queryClient.setQueryData(listOfOtherScreen, {
      items: [],
      page: { page: 1, size: 200, total: 0 },
      truncated: false,
    });
    await screen.findByDisplayValue('SYN-DEPT-01');

    await user.click(within(departmentFormPane()).getByRole('button', { name: '사용 중지' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
    });
    await waitFor(() => {
      expect(queryClient.getQueryState(listOfOtherScreen)?.isInvalidated).toBe(true);
    });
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
    expect(workerRequests(requests)[0]?.url.search).toBe('?size=100');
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

const partnerRolePane = (): HTMLElement => screen.getByRole('region', { name: '거래처 역할' });

const partnerRoutes = (): StubRoute[] => [
  partnerListRoute(),
  partnerDetailRoute(),
  partnerRolesRoute(),
];

describe('CommonCodeScreen — 거래처 목록 조회 (C14·C16)', () => {
  it('거래처 탭에 들어오면 목록 요청이 한 번 나가고 조건이 없으면 쪽 크기만 싣는다', async () => {
    const { requests } = renderScreen(partnerRoutes(), '?tab=partner');

    expect(await screen.findByRole('button', { name: 'SAMPLE-PTNR-A' })).toBeInTheDocument();
    expect(partnerRequests(requests)).toHaveLength(1);
    expect(partnerRequests(requests)[0]?.url.search).toBe('?size=100');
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

describe('CommonCodeScreen — 나가는 중인 저장의 매임 (M-1·F-1)', () => {
  const twoPartnerRoutes = (): StubRoute[] => [
    partnerListRoute(),
    partnerDetailRoute(),
    partnerDetailRoute(9002),
    partnerRolesRoute(9001, vocabularyRoleFixtures),
    partnerRolesRoute(9002, []),
  ];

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
});
