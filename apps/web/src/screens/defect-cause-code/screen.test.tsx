import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import type { QueryClient } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import {
  deepHierarchyCodeFixtures,
  defectCodeFixtures,
  legacyThreeLevelCodeFixtures,
} from './fixtures';
import { DefectCauseCodeScreen } from './screen';
import { CODE_TABS } from './tabs';

const ROUTE = '/master-data/defect-cause-code';

const TAB_ROUTE: Record<'defect', string> = { defect: ROUTE };

const DEFECT_LIST_PATH = '/quality/defect-codes';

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

const listBody = (items: unknown[], total = items.length): unknown => ({
  items,
  page: { page: 1, size: 50, total },
});

const defectListRoute = (items: unknown[] = defectCodeFixtures, total?: number): StubRoute => ({
  match: (request) => isGet(request, DEFECT_LIST_PATH),
  respond: () => jsonResponse(listBody(items, total ?? items.length)),
});

const defectOptionsRoute = (items: unknown[] = defectCodeFixtures, total?: number): StubRoute => ({
  match: (request) =>
    isGet(request, DEFECT_LIST_PATH) &&
    new URL(request.url).searchParams.get('includeInactive') === 'true',
  respond: () => jsonResponse(listBody(items, total ?? items.length)),
});

const activeDefectFixtures = defectCodeFixtures.filter((item) => item.isActive);

const defectCreateRoute = (respond: StubRoute['respond']): StubRoute => ({
  match: (request) =>
    request.method === 'POST' && new URL(request.url).pathname === DEFECT_LIST_PATH,
  respond,
});

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SELECTED_ID = 7101;
const PRESERVED_PROCESS_ID = 7001;
const TAB_ETAG = '"9"';

const DEFAULT_EDITABILITY = { codeEditable: true, reason: 'EDITABLE' as const };

interface EditabilityStub {
  codeEditable: boolean;
  reason: 'EDITABLE' | 'REFERENCED' | 'NOT_COUNTABLE' | 'RECEIVED_FROM_ERP';
  referenceCount?: number | null;
}

const defectDetailRoute = (
  code: Record<string, unknown> = defectCodeFixtures[0]!,
  editability: EditabilityStub = DEFAULT_EDITABILITY,
  etag: string | null = '"7"',
): StubRoute => ({
  match: (request) => isGet(request, `${DEFECT_LIST_PATH}/${String(code.defectCodeId)}`),
  respond: () =>
    jsonResponse(
      { defectCode: code, editability },
      etag === null ? {} : { headers: { ETag: etag } },
    ),
});

const defectUpdateRoute = (id: number, respond: StubRoute['respond']): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' &&
    new URL(request.url).pathname === `${DEFECT_LIST_PATH}/${String(id)}`,
  respond,
});

const pageListRequests = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter(
    (request) =>
      request.url.pathname === pathname &&
      request.method === 'GET' &&
      request.url.searchParams.get('includeInactive') !== 'true',
  );

const pickCode = async (
  user: ReturnType<typeof userEvent.setup>,
  fieldLabel: string,
  code: string,
): Promise<void> => {
  await user.click(screen.getByLabelText(fieldLabel));
  await screen.findByRole('searchbox', { name: messages.common.selectSearch });
  await user.keyboard(code);
  await user.click(await screen.findByRole('option', { name: new RegExp(`^${code} · `) }));
};

const isHeadRow = (code: string): boolean =>
  screen.getByText(code, { selector: '.defect-cause-open' }).closest('.defect-cause-tree-head') !==
  null;

const LIST_REGION = '불량코드 목록';
const DETAIL_REGION = '불량코드 상세';

const findRow = async (code: string): Promise<HTMLElement> => {
  const list = await screen.findByRole('region', { name: LIST_REGION });
  const [cell] = await within(list).findAllByText(code, { selector: '.defect-cause-open' });
  const row = cell?.closest('tr') ?? null;
  if (row === null) throw new Error(`${code} 줄이 없습니다.`);
  return row;
};

const pickRow = async (code: string): Promise<void> => {
  const row = await findRow(code);
  const pick = within(row).getByRole('button', { name: code });
  if (pick.getAttribute('aria-current') === 'true') return;
  await userEvent.setup().click(pick);
};

const findRowButton = async (code: string, name: string): Promise<HTMLElement> => {
  await pickRow(code);
  const detail = await screen.findByRole('region', { name: DETAIL_REGION });
  const button = await within(detail).findByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  return button;
};

const openEdit = async (code: string): Promise<void> => {
  await userEvent.setup().click(await findRowButton(code, '수정'));
};

const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

const RoutedScreen = () => <DefectCauseCodeScreen />;

const renderScreen = (
  routes: StubRoute[],
  search = '',
  path = ROUTE,
): {
  requests: RecordedRequest[];
  user: ReturnType<typeof userEvent.setup>;
  queryClient: QueryClient;
} => {
  const { fetch, requests } = createRecordingFetch([
    ...routes,
    {
      match: (request) => isGet(request, '/mdm/processes'),
      respond: () => jsonResponse(listBody([])),
    },
  ]);

  const { queryClient } = renderWithProviders(
    <>
      <RoutedScreen />
      <LocationProbe />
    </>,
    { withSessionProvider: true, session: null, fetch, route: `${path}${search}` },
  );

  return { requests, user: userEvent.setup(), queryClient };
};

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

const currentLocation = (): string => screen.getByTestId('location').textContent ?? '';

describe('DefectCauseCodeScreen — 목록 조회', () => {
  it('화면에 들어오면 선택을 기다리지 않고 목록을 조회한다', async () => {
    const { requests } = renderScreen([defectListRoute()]);

    expect(await screen.findByText('DF-10')).toBeInTheDocument();
    expect(pageListRequests(requests, DEFECT_LIST_PATH)).toHaveLength(1);
  });

  it('조건이 없으면 q·includeInactive를 요청에 싣지 않는다', async () => {
    const { requests } = renderScreen([defectListRoute()]);
    await screen.findByText('DF-10');

    const first = requestsTo(requests, DEFECT_LIST_PATH)[0];
    expect(first?.url.searchParams.has('q')).toBe(false);
    expect(first?.url.searchParams.has('includeInactive')).toBe(false);
  });

  it('조건을 적용하면 요청 쿼리와 주소에 함께 실린다', async () => {
    const { requests, user } = renderScreen([defectListRoute()], '?inactive=1');
    await screen.findByText('DF-10');

    await pickCode(user, '불량코드 검색', 'DF-11');
    await user.click(screen.getByRole('button', { name: '조회' }));

    const last = requestsTo(requests, DEFECT_LIST_PATH)
      .filter((request) => request.url.searchParams.get('q') === 'DF-11')
      .at(-1);
    expect(last?.url.searchParams.get('includeInactive')).toBe('true');
    expect(currentLocation()).toContain('q=DF-11');
    expect(currentLocation()).toContain('inactive=1');
  });

  it('공정 조건은 서버 요청에 실린다 — 처분 유형 조건은 걷어 옛 주소의 disp 는 무시한다(#209 · 2026-12-09)', async () => {
    const { requests } = renderScreen([defectListRoute()], '?proc=3001&disp=SCRAP');

    expect(
      await screen.findByText(`총 ${String(defectCodeFixtures.length)}건`),
    ).toBeInTheDocument();
    expect(
      pageListRequests(requests, DEFECT_LIST_PATH).every(
        (request) => request.url.searchParams.get('processId') === '3001',
      ),
    ).toBe(true);
    expect(screen.queryByRole('combobox', { name: '처분 유형 선택' })).toBeNull();
  });

  it('주소에 있던 조건이 첫 조회에 그대로 실린다 — 새로고침·공유가 같은 결과를 낸다', async () => {
    const { requests } = renderScreen([defectListRoute()], '?q=DF&inactive=1');
    await screen.findByText('DF-10');

    const first = requestsTo(requests, DEFECT_LIST_PATH)[0];
    expect(first?.url.searchParams.get('q')).toBe('DF');
    expect(first?.url.searchParams.get('includeInactive')).toBe('true');
  });

  it('표 아래에 총 건수와 쪽 이동이 서고, 다음 쪽을 누르면 그 쪽을 조회한다(#209)', async () => {
    const { requests, user } = renderScreen([defectListRoute(defectCodeFixtures, 120)]);

    expect(await screen.findByText('총 120건')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '처음' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '이전' })).toBeDisabled();
    expect(pageListRequests(requests, DEFECT_LIST_PATH).at(-1)?.url.searchParams.get('size')).toBe(
      '100',
    );

    await user.click(screen.getByRole('button', { name: '다음' }));

    await waitFor(() => {
      expect(
        pageListRequests(requests, DEFECT_LIST_PATH).at(-1)?.url.searchParams.get('page'),
      ).toBe('2');
    });
    await user.click(screen.getByRole('button', { name: '마지막' }));
    await waitFor(() => {
      expect(
        pageListRequests(requests, DEFECT_LIST_PATH).at(-1)?.url.searchParams.get('page'),
      ).toBe('3');
    });
  });

  it('다시 시도를 누르면 목록 요청이 한 번 더 나간다', async () => {
    const { requests, user } = renderScreen([
      {
        match: (request) => isGet(request, DEFECT_LIST_PATH),
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);

    await user.click(await screen.findByRole('button', { name: '다시 시도' }));

    expect(requestsTo(requests, DEFECT_LIST_PATH).length).toBeGreaterThan(1);
  });
});

describe('DefectCauseCodeScreen — 탭', () => {
  it('종전 주소의 tab=cause 는 불량코드를 보이고 원인코드를 조회하지 않는다', async () => {
    const { requests } = renderScreen([defectListRoute()], '?tab=cause');

    expect(await screen.findByText('DF-10')).toBeInTheDocument();
    expect(
      requests.some((request) => request.url.pathname.startsWith('/quality/cause-codes')),
    ).toBe(false);
  });

  it('모르는 탭 값이면 첫 탭으로 떨어진다', async () => {
    const { requests } = renderScreen([defectListRoute()], '?tab=xyz');

    expect(await screen.findByText('DF-10')).toBeInTheDocument();
    expect(pageListRequests(requests, DEFECT_LIST_PATH)).toHaveLength(1);
  });
});

const CREATED_DEFECT = {
  defectCodeId: 1100,
  defectCode: 'DF-30',
  defectName: '신규',
  parentDefectCodeId: null,
  isActive: true,
};

const createFlowRoutes = (post: StubRoute): StubRoute[] => [
  defectOptionsRoute(),
  defectListRoute(activeDefectFixtures),
  post,
];

describe('DefectCauseCodeScreen — 등록 폼 열기', () => {
  it('대분류 머리글 · 상위 선택지용으로 미사용까지 포함한 목록을 따로 조회한다', async () => {
    const { requests } = renderScreen([
      defectOptionsRoute(),
      defectListRoute(activeDefectFixtures),
    ]);
    await screen.findByText('DF-10');

    await waitFor(() => {
      expect(
        requests.some((request) => request.url.searchParams.get('includeInactive') === 'true'),
      ).toBe(true);
    });
  });

  it('주소의 공정 값이 숫자가 아니면 조건에서 뺀다(#209 버그 수정)', async () => {
    const { requests } = renderScreen([defectListRoute()], '?proc=abc');
    await screen.findByText('DF-10');

    expect(
      pageListRequests(requests, DEFECT_LIST_PATH).every(
        (request) => !request.url.searchParams.has('processId'),
      ),
    ).toBe(true);
  });
});

describe('DefectCauseCodeScreen — 등록 저장', () => {
  it('저장하면 UUID 멱등 키를 실은 POST가 나가고 본문에 공정 번호가 없다', async () => {
    const { requests, user } = renderScreen(
      createFlowRoutes(defectCreateRoute(() => jsonResponse(CREATED_DEFECT, { status: 201 }))),
      '?mode=create',
    );

    await user.type(await screen.findByLabelText('불량코드'), 'DF-30');
    await user.type(screen.getByLabelText('불량명'), '신규');
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(await screen.findByText('등록했습니다')).toBeInTheDocument();

    const post = requests.find((request) => request.method === 'POST');
    expect(post?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(post?.headers.get('If-Match')).toBeNull();

    const body: unknown = JSON.parse(post?.body ?? '{}');
    expect(body).toEqual({ defectCode: 'DF-30', defectName: '신규' });
  });

  it('한국어명 · 베트남어명을 넣으면 등록 본문에 실린다(#209)', async () => {
    const { requests, user } = renderScreen(
      createFlowRoutes(defectCreateRoute(() => jsonResponse(CREATED_DEFECT, { status: 201 }))),
      '?mode=create',
    );

    await user.type(await screen.findByLabelText('불량코드'), 'DF-30');
    await user.type(screen.getByLabelText('불량명'), '신규');
    await user.type(screen.getByLabelText('한국어명'), ' 신규 한글 ');
    await user.type(screen.getByLabelText('베트남어명'), 'Mới');
    await user.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('등록했습니다');

    const post = requests.find((request) => request.method === 'POST');
    expect(JSON.parse(post?.body ?? '{}')).toEqual({
      defectCode: 'DF-30',
      defectName: '신규',
      nameKo: '신규 한글',
      nameVi: 'Mới',
    });
  });

  it('상세로 등록하면 상위 번호가 본문에 실린다', async () => {
    const { requests, user } = renderScreen(
      createFlowRoutes(
        defectCreateRoute(() =>
          jsonResponse({ ...CREATED_DEFECT, parentDefectCodeId: 1001 }, { status: 201 }),
        ),
      ),
      '?mode=create&parent=1001',
    );

    await user.type(await screen.findByLabelText('불량코드'), 'DF-13');
    await user.type(screen.getByLabelText('불량명'), '눌림');
    await user.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('등록했습니다');

    const post = requests.find((request) => request.method === 'POST');
    expect(JSON.parse(post?.body ?? '{}')).toMatchObject({ parentDefectCodeId: 1001 });
  });

  it('등록에 성공하면 목록을 다시 조회하고 창이 닫힌다', async () => {
    const { requests, user } = renderScreen(
      createFlowRoutes(defectCreateRoute(() => jsonResponse(CREATED_DEFECT, { status: 201 }))),
      '?mode=create',
    );

    await user.type(await screen.findByLabelText('불량코드'), 'DF-30');
    await user.type(screen.getByLabelText('불량명'), '신규');

    const before = requests.filter((request) => request.method === 'GET').length;
    await user.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('등록했습니다');

    expect(requests.filter((request) => request.method === 'GET').length).toBeGreaterThan(before);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('코드·명칭이 공백만이면 요청을 보내지 않고 인라인 오류만 보인다', async () => {
    const { requests, user } = renderScreen(
      createFlowRoutes(defectCreateRoute(() => jsonResponse(CREATED_DEFECT, { status: 201 }))),
      '?mode=create',
    );

    await user.type(await screen.findByLabelText('불량코드'), '   ');
    await user.type(screen.getByLabelText('불량명'), '  ');
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(screen.getByText('코드에 공백만 입력할 수 없습니다.')).toBeInTheDocument();
    expect(screen.getByText('필수 입력 항목입니다.')).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });

  it('씨앗이 상세 코드이면 등록 요청이 나가지 않고 사유가 보인다', async () => {
    const { requests, user } = renderScreen(
      createFlowRoutes(defectCreateRoute(() => jsonResponse(CREATED_DEFECT, { status: 201 }))),
      '?mode=create&parent=1002',
    );

    await user.type(await screen.findByLabelText('불량코드'), 'DF-99');
    await user.type(screen.getByLabelText('불량명'), '신규');
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(screen.getByText('상위 코드로는 대분류만 지정할 수 있습니다.')).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });
});

const editFlowRoutes = (...extra: StubRoute[]): StubRoute[] => [
  defectOptionsRoute(),
  defectListRoute(activeDefectFixtures),
  ...extra,
];

describe('DefectCauseCodeScreen — 상세 조회', () => {
  it('고르기 전에도 목록 「사용 건수」에 건수를 낸다(#360)', async () => {
    const { requests } = renderScreen([
      defectListRoute(
        activeDefectFixtures.map((item) =>
          item.defectCodeId === 1002 ? { ...item, referenceCount: 4, processes: [] } : item,
        ),
      ),
    ]);
    const row = (await screen.findByText('DF-11')).closest('tr')!;

    expect(await within(row).findByText('4건')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '불량코드 상세' })).not.toBeInTheDocument();
    expect(requestsTo(requests, `${DEFECT_LIST_PATH}/1002`)).toHaveLength(0);
    expect(requestsTo(requests, `${DEFECT_LIST_PATH}/1002/processes`)).toHaveLength(0);
  });

  it('상세 위 「수정」을 누르면 그 코드의 값이 채워진 수정 창을 연다(2026-12-09)', async () => {
    const { requests, user } = renderScreen(
      editFlowRoutes(defectDetailRoute(defectCodeFixtures[1])),
    );

    await user.click(await findRowButton('DF-11', '수정'));

    expect(await screen.findByLabelText('불량코드')).toHaveValue('DF-11');
    expect(screen.getByLabelText('불량명')).toHaveValue('스크래치');
    expect(screen.getByRole('dialog', { name: '불량코드 수정' })).toBeInTheDocument();
    expect(requestsTo(requests, `${DEFECT_LIST_PATH}/1002`).length).toBeGreaterThan(0);
  });
});

describe('DefectCauseCodeScreen — 수정 저장', () => {
  it('저장된 한국어명 · 베트남어명이 수정 창에 채워지고, 지우면 null 로 보낸다(#209)', async () => {
    const withNames = { ...defectCodeFixtures[0], nameKo: '외관 한글', nameVi: 'Ngoại quan' };
    const { requests, user } = renderScreen(
      editFlowRoutes(
        defectDetailRoute(withNames),
        defectUpdateRoute(1001, () =>
          jsonResponse({ ...withNames, nameVi: null }, { headers: { ETag: '"8"' } }),
        ),
      ),
    );

    await openEdit('DF-10');
    expect(await screen.findByLabelText('한국어명')).toHaveValue('외관 한글');
    expect(screen.getByLabelText('베트남어명')).toHaveValue('Ngoại quan');

    await user.clear(screen.getByLabelText('베트남어명'));
    await user.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장했습니다');

    const put = requests.find((request) => request.method === 'PUT');
    expect(JSON.parse(put?.body ?? '{}')).toMatchObject({ nameKo: '외관 한글', nameVi: null });
  });

  it('저장하면 멱등 키와 상세 경로의 If-Match가 함께 실리고 공정 번호가 보존된다', async () => {
    const { requests, user } = renderScreen(
      editFlowRoutes(
        defectDetailRoute(),
        defectUpdateRoute(1001, () =>
          jsonResponse(
            { ...defectCodeFixtures[0], defectName: '외관가' },
            { headers: { ETag: '"8"' } },
          ),
        ),
      ),
    );

    await openEdit('DF-10');
    await user.type(await screen.findByLabelText('불량명'), '가');
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();

    const put = requests.find((request) => request.method === 'PUT');
    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(put?.headers.get('If-Match')).toBe('"7"');
    expect(JSON.parse(put?.body ?? '{}')).toEqual({
      defectCode: 'DF-10',
      defectName: '외관가',
      nameKo: null,
      nameVi: null,
      parentDefectCodeId: null,
      processId: 3001,
    });
  });

  it('공정 번호가 없는 코드는 그 키를 싣지 않는다', async () => {
    const { requests, user } = renderScreen(
      editFlowRoutes(
        defectDetailRoute(defectCodeFixtures[1]),
        defectUpdateRoute(1002, () =>
          jsonResponse(
            { ...defectCodeFixtures[1], defectName: '스크래치가' },
            { headers: { ETag: '"8"' } },
          ),
        ),
      ),
    );

    await openEdit('DF-11');
    await user.type(await screen.findByLabelText('불량명'), '가');
    await user.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장했습니다');

    const put = requests.find((request) => request.method === 'PUT');
    expect(JSON.parse(put?.body ?? '{}')).not.toHaveProperty('processId');
    expect(JSON.parse(put?.body ?? '{}')).toMatchObject({ parentDefectCodeId: 1001 });
  });

  it('저장에 성공하면 목록을 다시 조회하고 그 값이 새 기준값이 된다', async () => {
    const { requests, user } = renderScreen(
      editFlowRoutes(
        defectDetailRoute(),
        defectUpdateRoute(1001, () =>
          jsonResponse(
            { ...defectCodeFixtures[0], defectName: '외관가' },
            { headers: { ETag: '"8"' } },
          ),
        ),
      ),
    );

    await openEdit('DF-10');
    await user.type(await screen.findByLabelText('불량명'), '가');

    const before = requests.filter((request) => request.method === 'GET').length;
    await user.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장했습니다');

    expect(requests.filter((request) => request.method === 'GET').length).toBeGreaterThan(before);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('이어서 한 번 더 저장하면 갱신된 잠금 토큰이 실린다', async () => {
    let etag = '"7"';

    const { requests, user } = renderScreen([
      defectOptionsRoute(),
      defectListRoute(activeDefectFixtures),
      {
        match: (request) => isGet(request, `${DEFECT_LIST_PATH}/1001`),
        respond: () =>
          jsonResponse(
            { defectCode: defectCodeFixtures[0], editability: DEFAULT_EDITABILITY },
            { headers: { ETag: etag } },
          ),
      },
      defectUpdateRoute(1001, () => {
        etag = '"8"';
        return jsonResponse({ ...defectCodeFixtures[0] }, { headers: { ETag: '"8"' } });
      }),
    ]);

    await openEdit('DF-10');
    await user.type(await screen.findByLabelText('불량명'), '가');
    await user.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장했습니다');

    await openEdit('DF-10');
    await user.type(await screen.findByLabelText('불량명'), '나');
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(2);
    });
    expect(
      requests
        .filter((request) => request.method === 'PUT')
        .at(-1)
        ?.headers.get('If-Match'),
    ).toBe('"8"');
  });

  it('잠금 토큰을 확보하지 못했으면 요청을 보내지 않고 안내한다', async () => {
    const { requests, user } = renderScreen(
      editFlowRoutes(
        defectDetailRoute(defectCodeFixtures[0], DEFAULT_EDITABILITY, null),
        defectUpdateRoute(1001, () => jsonResponse(defectCodeFixtures[0])),
      ),
    );

    await openEdit('DF-10');
    await user.type(await screen.findByLabelText('불량명'), '가');
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(
      await screen.findByText('최신 정보를 불러오는 중입니다. 잠시 뒤 다시 저장하세요.'),
    ).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(0);
  });

  it('저장 전 화면 검증에 걸리면 요청을 보내지 않는다', async () => {
    const { requests, user } = renderScreen(
      editFlowRoutes(
        defectDetailRoute(),
        defectUpdateRoute(1001, () => jsonResponse(defectCodeFixtures[0])),
      ),
    );

    await openEdit('DF-10');
    await user.clear(await screen.findByLabelText('불량명'));
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(screen.getByText('필수 입력 항목입니다.')).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(0);
  });
});

describe('DefectCauseCodeScreen — 이미 3계층인 기존 데이터', () => {
  const legacyRoutes = (...extra: StubRoute[]): StubRoute[] => [
    defectOptionsRoute(legacyThreeLevelCodeFixtures),
    defectListRoute(legacyThreeLevelCodeFixtures),
    ...extra,
  ];

  it('상위와 하위를 동시에 가진 코드도 명칭만 고쳐 저장할 수 있다', async () => {
    const { requests, user } = renderScreen(
      legacyRoutes(
        defectDetailRoute(legacyThreeLevelCodeFixtures[1]),
        defectUpdateRoute(4002, () =>
          jsonResponse(
            { ...legacyThreeLevelCodeFixtures[1], defectName: '체결 불량' },
            { headers: { ETag: '"8"' } },
          ),
        ),
      ),
    );

    await openEdit('DF-41');
    await user.type(await screen.findByLabelText('불량명'), ' 불량');
    await user.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장했습니다');

    const put = requests.find((request) => request.method === 'PUT');
    expect(put?.url.pathname).toBe(`${DEFECT_LIST_PATH}/4002`);
    expect(JSON.parse(put?.body ?? '{}')).toMatchObject({ parentDefectCodeId: 4001 });
  });

  it('상위가 상세 코드인 행도 명칭만 고쳐 저장할 수 있다', async () => {
    const { requests, user } = renderScreen(
      legacyRoutes(
        defectDetailRoute(legacyThreeLevelCodeFixtures[2]),
        defectUpdateRoute(4003, () =>
          jsonResponse(
            { ...legacyThreeLevelCodeFixtures[2], defectName: '토크 미달 심함' },
            { headers: { ETag: '"8"' } },
          ),
        ),
      ),
    );

    await openEdit('DF-42');
    await user.type(await screen.findByLabelText('불량명'), ' 심함');
    await user.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장했습니다');

    expect(
      JSON.parse(requests.find((request) => request.method === 'PUT')?.body ?? '{}'),
    ).toMatchObject({ parentDefectCodeId: 4002 });
  });

  it('상위를 대분류로 고쳐 저장하는 정상 흐름은 그대로 통과한다', async () => {
    const { requests, user } = renderScreen(
      legacyRoutes(
        defectDetailRoute(legacyThreeLevelCodeFixtures[2]),
        defectUpdateRoute(4003, () =>
          jsonResponse(
            { ...legacyThreeLevelCodeFixtures[2], parentDefectCodeId: 4001 },
            { headers: { ETag: '"8"' } },
          ),
        ),
      ),
    );

    await openEdit('DF-42');
    await screen.findByLabelText('불량명');
    await user.click(screen.getByRole('combobox', { name: '상위 대분류' }));
    await user.click(await screen.findByRole('option', { name: 'DF-40 · 조립' }));
    await user.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장했습니다');

    expect(
      JSON.parse(requests.find((request) => request.method === 'PUT')?.body ?? '{}'),
    ).toMatchObject({ parentDefectCodeId: 4001 });
  });
});

describe('DefectCauseCodeScreen — 상위가 상세 코드이면서 하위도 가진 행', () => {
  const deepRoutes = (...extra: StubRoute[]): StubRoute[] => [
    defectOptionsRoute(deepHierarchyCodeFixtures),
    defectListRoute(deepHierarchyCodeFixtures),
    ...extra,
  ];

  it('명칭만 고쳐 저장할 수 있다 — 두 규칙이 서로의 탈출구를 막지 않는다', async () => {
    const { requests, user } = renderScreen(
      deepRoutes(
        defectDetailRoute(deepHierarchyCodeFixtures[2]),
        defectUpdateRoute(5003, () =>
          jsonResponse(
            { ...deepHierarchyCodeFixtures[2], defectName: '기포 다수' },
            { headers: { ETag: '"8"' } },
          ),
        ),
      ),
    );

    await openEdit('DF-52');
    await user.type(await screen.findByLabelText('불량명'), ' 다수');
    await user.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장했습니다');

    expect(
      JSON.parse(requests.find((request) => request.method === 'PUT')?.body ?? '{}'),
    ).toMatchObject({ parentDefectCodeId: 5002 });
  });
});

describe('DefectCauseCodeScreen — 상세 코드를 대분류로 되돌리기', () => {
  it('상위를 비워 저장하면 본문에 null이 명시된다', async () => {
    const { requests, user } = renderScreen(
      editFlowRoutes(
        defectDetailRoute(defectCodeFixtures[1]),
        defectUpdateRoute(1002, () =>
          jsonResponse(
            { ...defectCodeFixtures[1], parentDefectCodeId: null },
            { headers: { ETag: '"8"' } },
          ),
        ),
      ),
    );

    await openEdit('DF-11');
    await screen.findByLabelText('불량명');
    await user.click(screen.getByRole('combobox', { name: '상위 대분류' }));
    await user.click(screen.getByRole('option', { name: '없음 (대분류)' }));
    await user.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByText('저장했습니다');

    const put = requests.find((request) => request.method === 'PUT');
    expect(JSON.parse(put?.body ?? '{}')).toMatchObject({ parentDefectCodeId: null });
  });
});

describe('DefectCauseCodeScreen — 저장 충돌', () => {
  const conflictRoutes = (cause: string): StubRoute[] =>
    editFlowRoutes(
      defectDetailRoute(),
      defectUpdateRoute(1001, () =>
        jsonResponse({ conflictCause: cause, message: '' }, { status: 409 }),
      ),
    );

  it('최신 불러오기를 누르면 상세를 다시 조회하고 입력한 내용이 사라진다', async () => {
    const { requests, user } = renderScreen(conflictRoutes('user'));

    await openEdit('DF-10');
    await user.type(await screen.findByLabelText('불량명'), '가');
    await user.click(screen.getByRole('button', { name: '저장' }));
    await screen.findByRole('button', { name: '최신 불러오기' });

    const before = requestsTo(requests, `${DEFECT_LIST_PATH}/1001`).length;
    await user.click(screen.getByRole('button', { name: '최신 불러오기' }));

    await waitFor(() => {
      expect(requestsTo(requests, `${DEFECT_LIST_PATH}/1001`).length).toBeGreaterThan(before);
    });
    expect(await screen.findByLabelText('불량명')).toHaveValue('외관');
  });
});

const defectDeactivateRoute = (id: number, respond: StubRoute['respond']): StubRoute => ({
  match: (request) =>
    request.method === 'POST' &&
    new URL(request.url).pathname === `${DEFECT_LIST_PATH}/${String(id)}:deactivate`,
  respond,
});

describe('DefectCauseCodeScreen — 사용 중지', () => {
  const openDialog = async (
    routes: StubRoute[],
    code: string,
  ): Promise<ReturnType<typeof renderScreen>> => {
    const rendered = renderScreen(routes);

    await rendered.user.click(await findRowButton(code, '사용 중지'));

    return rendered;
  };

  it('확인하면 상세 경로의 잠금 토큰을 실은 사용 중지 요청이 나간다', async () => {
    const { requests, user } = await openDialog(
      editFlowRoutes(
        defectDetailRoute(),
        defectDeactivateRoute(1001, () =>
          jsonResponse({ ...defectCodeFixtures[0], isActive: false }),
        ),
      ),
      'DF-10',
    );

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }));
    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();

    const request = requests.find((candidate) => candidate.method === 'POST');
    expect(request?.url.pathname).toBe(`${DEFECT_LIST_PATH}/1001:deactivate`);
    expect(request?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(request?.headers.get('If-Match')).toBe('"7"');
  });

  it('성공하면 창이 닫히고 목록·상세를 다시 조회한다', async () => {
    const { requests, user } = await openDialog(
      editFlowRoutes(
        defectDetailRoute(),
        defectDeactivateRoute(1001, () =>
          jsonResponse({ ...defectCodeFixtures[0], isActive: false }),
        ),
      ),
      'DF-10',
    );

    const before = requests.filter((request) => request.method === 'GET').length;
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }));
    await screen.findByText('저장했습니다');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'GET').length).toBeGreaterThan(before);
  });

  it('미사용 코드는 재사용 확인 뒤 :activate 를 잠금 토큰과 함께 보낸다(#209)', async () => {
    const { requests, user } = renderScreen(
      [
        defectOptionsRoute(),
        {
          match: (request) =>
            request.method === 'POST' &&
            new URL(request.url).pathname === '/quality/defect-codes/1006:activate',
          respond: () => jsonResponse({ ...defectCodeFixtures[5], isActive: true }),
        },
        defectListRoute(),
        defectDetailRoute(defectCodeFixtures[5]),
      ],
      '?inactive=1',
    );

    await user.click(await findRowButton('DF-90', '재사용'));
    const dialog = await screen.findByRole('dialog', { name: '불량코드 재사용' });
    await user.click(within(dialog).getByRole('button', { name: '재사용' }));

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument();
    const post = requests.find((request) => request.method === 'POST');
    expect(post?.url.pathname).toBe('/quality/defect-codes/1006:activate');
    expect(post?.headers.get('If-Match')).toBe('"7"');
    expect(requests.some((request) => request.url.pathname.endsWith(':deactivate'))).toBe(false);
  });
});

describe.each(CODE_TABS.map((definition) => [definition.adapter.labels.tab, definition] as const))(
  'DefectCauseCodeScreen — %s 탭',
  (_label, definition) => {
    const detailPath = definition.adapter.detailPath(SELECTED_ID);
    const listPath = detailPath.slice(0, detailPath.lastIndexOf('/'));
    const fixtures = defectCodeFixtures;
    const firstCode = 'DF-10';

    const routes: StubRoute[] = [
      {
        match: (request) => isGet(request, listPath),
        respond: () => jsonResponse(listBody(fixtures)),
      },
    ];

    it('진입 즉시 그 탭의 목록을 조회하고 대분류로 묶어 그린다', async () => {
      const { requests } = renderScreen(routes, '', TAB_ROUTE[definition.kind]);

      expect(await screen.findByText(firstCode)).toBeInTheDocument();
      expect(isHeadRow(firstCode)).toBe(true);
      expect(pageListRequests(requests, listPath)).toHaveLength(1);
    });

    it('조건이 그 탭의 요청 쿼리에 실린다', async () => {
      const { requests, user } = renderScreen(routes, '', TAB_ROUTE[definition.kind]);
      await screen.findByText(firstCode);

      await pickCode(user, definition.adapter.labels.searchLabel, firstCode);
      await user.click(screen.getByRole('button', { name: '조회' }));

      expect(requestsTo(requests, listPath).at(-1)?.url.searchParams.get('q')).toBe(firstCode);
    });

    it('등록 요청이 그 탭의 경로와 필드 이름으로 나간다', async () => {
      const fields = definition.adapter.serverFields;
      const created: Record<string, unknown> = {
        [`${definition.kind}CodeId`]: 1100,
        [fields.code]: 'X-01',
        [fields.name]: '새 코드',
        [fields.parentId]: null,
        isActive: true,
      };

      const { requests, user } = renderScreen(
        [
          ...routes,
          {
            match: (request) =>
              request.method === 'POST' && new URL(request.url).pathname === listPath,
            respond: () => jsonResponse(created, { status: 201 }),
          },
        ],
        '?mode=create',
        TAB_ROUTE[definition.kind],
      );

      await user.type(await screen.findByLabelText(definition.adapter.labels.code), 'X-01');
      await user.type(screen.getByLabelText(definition.adapter.labels.name), '새 코드');
      await user.click(screen.getByRole('button', { name: '저장' }));
      await screen.findByText('등록했습니다');

      const post = requests.find((request) => request.method === 'POST');
      expect(post?.url.pathname).toBe(listPath);
      expect(post?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
      expect(JSON.parse(post?.body ?? '{}')).toEqual({
        [fields.code]: 'X-01',
        [fields.name]: '새 코드',
      });
    });

    const editFields = definition.adapter.serverFields;
    const idField = `${definition.kind}CodeId`;

    const codeRow = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
      [idField]: SELECTED_ID,
      [editFields.code]: 'X-10',
      [editFields.name]: '대분류',
      [editFields.parentId]: null,
      processId: PRESERVED_PROCESS_ID,
      isActive: true,
      ...overrides,
    });

    const detailBody = (): Record<string, unknown> => ({
      [editFields.code]: codeRow(),
      editability: DEFAULT_EDITABILITY,
    });

    const tabEditRoutes = (...extra: StubRoute[]): StubRoute[] => [
      {
        match: (request) =>
          isGet(request, listPath) &&
          new URL(request.url).searchParams.get('includeInactive') === 'true',
        respond: () => jsonResponse(listBody([codeRow()])),
      },
      {
        match: (request) => isGet(request, listPath),
        respond: () => jsonResponse(listBody([codeRow()])),
      },
      {
        match: (request) => isGet(request, detailPath),
        respond: () => jsonResponse(detailBody(), { headers: { ETag: TAB_ETAG } }),
      },
      ...extra,
    ];

    it('수정 요청이 그 탭의 경로·필드 이름으로 나가고 공정 번호가 보존된다', async () => {
      const { requests, user } = renderScreen(
        tabEditRoutes({
          match: (request) =>
            request.method === 'PUT' && new URL(request.url).pathname === detailPath,
          respond: () =>
            jsonResponse(codeRow({ [editFields.name]: '대분류가' }), {
              headers: { ETag: '"10"' },
            }),
        }),
        '',
        TAB_ROUTE[definition.kind],
      );

      await openEdit('X-10');
      await user.type(await screen.findByLabelText(definition.adapter.labels.name), '가');
      await user.click(screen.getByRole('button', { name: '저장' }));
      await screen.findByText('저장했습니다');

      const put = requests.find((request) => request.method === 'PUT');
      expect(put?.url.pathname).toBe(detailPath);
      expect(put?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
      expect(put?.headers.get('If-Match')).toBe(TAB_ETAG);
      expect(JSON.parse(put?.body ?? '{}')).toEqual({
        [editFields.code]: 'X-10',
        [editFields.name]: '대분류가',
        nameKo: null,
        nameVi: null,
        [editFields.parentId]: null,
        processId: PRESERVED_PROCESS_ID,
      });
    });

    it('사용 중지 요청이 그 탭의 경로와 상세 경로의 잠금 토큰으로 나간다', async () => {
      const deactivatePath = `${detailPath}:deactivate`;

      const { requests, user } = renderScreen(
        tabEditRoutes({
          match: (request) =>
            request.method === 'POST' && new URL(request.url).pathname === deactivatePath,
          respond: () => jsonResponse(codeRow({ isActive: false })),
        }),
        '',
        TAB_ROUTE[definition.kind],
      );

      await user.click(await findRowButton('X-10', '사용 중지'));
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }),
      );
      await screen.findByText('저장했습니다');

      const request = requests.find(
        (candidate) => candidate.method === 'POST' && candidate.url.pathname === deactivatePath,
      );
      expect(request).toBeDefined();
      expect(request?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
      expect(request?.headers.get('If-Match')).toBe(TAB_ETAG);
    });
  },
);
