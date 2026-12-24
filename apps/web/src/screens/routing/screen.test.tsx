import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import {
  itemFixtures,
  processFixtures,
  routingFixtures,
  routingOperationFixtures,
} from './fixtures';
import { SessionProvider } from '../../patterns/session';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { RoutingScreen } from './screen';
import type { Routing } from './types';

const ROUTE = '/master-data/routing';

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
  page: { page: 1, size: 20, total },
});

const itemListRoute = (items = itemFixtures, total = items.length): StubRoute => ({
  match: (request) => isGet(request, '/mdm/items'),
  respond: () => jsonResponse(listBody(items, total)),
});

const revisionListRoute = (items = routingFixtures): StubRoute => ({
  match: (request) => isGet(request, '/planning/routings'),
  respond: () => jsonResponse({ items }),
});

const DEFAULT_EDITABILITY = { codeEditable: true, reason: 'EDITABLE' as const };

interface EditabilityStub {
  codeEditable: boolean;
  reason: 'EDITABLE' | 'REFERENCED' | 'NOT_COUNTABLE' | 'RECEIVED_FROM_ERP';
  referenceCount?: number | null;
}

const routingDetailRoute = (
  routing: Routing = routingFixtures[0]!,
  editability: EditabilityStub = DEFAULT_EDITABILITY,
  etag = '"7"',
): StubRoute => ({
  match: (request) => isGet(request, `/planning/routings/${String(routing.routingId)}`),
  respond: () => jsonResponse({ routing, editability }, { headers: { ETag: etag } }),
});

const openHistory = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(await screen.findByRole('tab', { name: 'Rev 이력' }));
};

const renderScreen = (routes: StubRoute[], search = '') => {
  const { fetch, requests } = createRecordingFetch(routes);
  const { router } = renderWithProviders(
    <SessionProvider>
      <RoutingScreen />
    </SessionProvider>,
    {
      session: SYNTHETIC_SESSION,
      fetch,
      route: `${ROUTE}${search}`,
      dataRouter: true,
    },
  );

  return { requests, router, user: userEvent.setup() };
};

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

const itemRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, '/mdm/items').filter(
    (request) => request.url.searchParams.get('size') !== '1',
  );

const revisionRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, '/planning/routings');

const headerRegion = (): HTMLElement => screen.getByRole('region', { name: 'Routing 정보' });

const actionsRegion = (): HTMLElement => screen.getByRole('region', { name: '편집 단추' });

describe('RoutingScreen — 품목 검색·선택', () => {
  it('검색어와 주소의 진행 상태 「미등록」이 요청 쿼리에 실린다', async () => {
    const { requests, user } = renderScreen([itemListRoute()], '?noRouting=1');
    await screen.findByRole('button', { name: 'ITM-001' });

    await user.click(screen.getByLabelText('품목 검색'));
    await user.click(await screen.findByRole('option', { name: 'ITM-002 · 브래킷' }));
    await user.click(screen.getByRole('button', { name: '조회' }));

    const last = itemRequests(requests)
      .filter((request) => request.url.searchParams.has('q'))
      .at(-1);
    expect(last?.url.searchParams.get('q')).toBe('ITM-002');
    expect(last?.url.searchParams.get('hasRouting')).toBe('false');
  });

  it('진행 상태가 「전체」면 hasRouting · latestRoutingStatus 를 싣지 않는다 — true는 뜻이 정반대가 된다', async () => {
    const { requests } = renderScreen([itemListRoute()], '?status=ALL');
    await screen.findByRole('button', { name: 'ITM-001' });

    const first = itemRequests(requests)[0];
    expect(first?.url.searchParams.has('hasRouting')).toBe(false);
    expect(first?.url.searchParams.has('latestRoutingStatus')).toBe(false);
  });

  it('처음 목록은 최신 Rev 가 확정인 품목만 요청한다', async () => {
    const { requests } = renderScreen([itemListRoute()]);
    await screen.findByRole('button', { name: 'ITM-001' });

    const first = itemRequests(requests)[0];
    expect(first?.url.searchParams.get('latestRoutingStatus')).toBe('CONFIRMED');
    expect(first?.url.searchParams.has('hasRouting')).toBe(false);
  });

  it('상태를 전체로 고르고 조회하면 주소에 status=ALL 을 남기고 상태 조건을 싣지 않는다', async () => {
    const { requests, router, user } = renderScreen([itemListRoute()]);
    await screen.findByRole('button', { name: 'ITM-001' });

    await user.click(screen.getByLabelText('상태'));
    await user.click(await screen.findByRole('option', { name: '전체' }));
    await user.click(screen.getByRole('button', { name: '조회' }));

    await waitFor(() => {
      expect(itemRequests(requests).at(-1)?.url.searchParams.has('latestRoutingStatus')).toBe(
        false,
      );
    });
    expect(router?.state.location.search).toContain('status=ALL');
  });

  it('처음 목록은 BOM 있는 품목만 요청한다', async () => {
    const { requests } = renderScreen([itemListRoute()]);
    await screen.findByRole('button', { name: 'ITM-001' });

    expect(itemRequests(requests)[0]?.url.searchParams.get('hasBom')).toBe('true');
  });

  it('BOM 없는 품목 포함을 켜고 조회하면 hasBom 을 싣지 않고 주소에 남긴다', async () => {
    const { requests, router, user } = renderScreen([itemListRoute()]);
    await screen.findByRole('button', { name: 'ITM-001' });

    await user.click(screen.getByRole('checkbox', { name: 'BOM 없는 품목 포함' }));
    await user.click(screen.getByRole('button', { name: '조회' }));

    await waitFor(() => {
      expect(itemRequests(requests).at(-1)?.url.searchParams.has('hasBom')).toBe(false);
    });
    expect(router?.state.location.search).toContain('noBom=1');
  });

  it('조회 조건은 URL에 남는다 — 새로고침·공유가 같은 결과를 낸다', async () => {
    const { requests } = renderScreen([itemListRoute()], '?q=ITM&noRouting=1');
    await screen.findByRole('button', { name: 'ITM-001' });

    const first = itemRequests(requests)[0];
    expect(first?.url.searchParams.get('q')).toBe('ITM');
    expect(first?.url.searchParams.get('hasRouting')).toBe('false');
  });

  it('다시 시도를 누르면 목록 요청이 한 번 더 나간다', async () => {
    const { requests, user } = renderScreen([
      {
        match: (request) => isGet(request, '/mdm/items'),
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);

    await user.click(await screen.findByRole('button', { name: '다시 시도' }));

    expect(itemRequests(requests).length).toBeGreaterThan(1);
  });
});

describe('RoutingScreen — Rev 목록 조회·선택', () => {
  it('Rev 요청은 언제나 itemId를 싣고, 품목 목록의 품목마다 한 번씩 나간다', async () => {
    const { requests } = renderScreen([itemListRoute(), revisionListRoute()]);
    await screen.findByRole('button', { name: 'ITM-001' });

    await waitFor(() => {
      expect(revisionRequests(requests)).toHaveLength(itemFixtures.length);
    });
    expect(
      revisionRequests(requests).every((request) => request.url.searchParams.has('itemId')),
    ).toBe(true);
  });

  it('품목을 고르면 itemId를 실은 Rev 요청이 나가고 목록이 그려진다', async () => {
    const { requests, user } = renderScreen([itemListRoute(), revisionListRoute()]);

    await user.click(await screen.findByRole('button', { name: 'ITM-001' }));

    await openHistory(user);
    expect(await screen.findByRole('button', { name: 'Rev 3 상세 보기' })).toBeInTheDocument();
    expect(
      revisionRequests(requests).some(
        (request) => request.url.searchParams.get('itemId') === '5001',
      ),
    ).toBe(true);
  });
});

describe('RoutingScreen — 헤더 상세 조회와 상태 잠금', () => {
  it('Rev를 고르면(품목만 고르면 작성중 Rev 가 자동으로 열린다) 상세 요청이 나가고 폼이 응답 값으로 채워진다', async () => {
    const { requests } = renderScreen(
      [itemListRoute(), revisionListRoute(), routingDetailRoute()],
      '?item=5001',
    );

    expect(await screen.findByLabelText('Routing 코드')).toHaveValue('STANDARD');
    expect(screen.queryByLabelText('유효시작')).toBeNull();
    expect(requestsTo(requests, '/planning/routings/7003')).toHaveLength(1);
  });
});

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const headerSaveRoute = (
  respond: StubRoute['respond'] = () => jsonResponse(routingFixtures[0]),
): StubRoute => ({
  match: (request) =>
    request.method === 'PUT' && new URL(request.url).pathname === '/planning/routings/7003',
  respond,
});

const renderDraftHeader = (extraRoutes: StubRoute[] = []) =>
  renderScreen(
    [itemListRoute(), revisionListRoute(), routingDetailRoute(), ...extraRoutes],
    '?item=5001&rev=7003',
  );

describe('RoutingScreen — 헤더 저장', () => {
  it('로컬 검증에 걸리면 요청이 나가지 않는다', async () => {
    const { requests, user } = renderDraftHeader([headerSaveRoute()]);

    await user.clear(await screen.findByLabelText('Routing 코드'));
    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('필수 입력 항목입니다.')).toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(0);
  });

  it('저장하면 멱등 키와 상세 경로에서 꺼낸 If-Match를 실어 보낸다', async () => {
    const { requests, user } = renderDraftHeader([headerSaveRoute()]);

    await user.type(await screen.findByLabelText('Routing 코드'), '-B');
    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));

    await screen.findByText('저장했습니다');

    const put = requests.find((request) => request.method === 'PUT');
    expect(put?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(put?.headers.get('If-Match')).toBe('"7"');
    expect(JSON.parse(put?.body ?? '{}')).toEqual({
      routingCode: 'STANDARD-B',
      effectiveFrom: '2026-03-01',
      effectiveTo: null,
    });
  });
});

const operationListRoute = (routingId = 7003, items = routingOperationFixtures): StubRoute => ({
  match: (request) => isGet(request, `/planning/routings/${String(routingId)}/operations`),
  respond: () => jsonResponse({ items }),
});

const processListRoute = (items = processFixtures, total = items.length): StubRoute => ({
  match: (request) => isGet(request, '/mdm/processes'),
  respond: () => jsonResponse(listBody(items, total)),
});

describe('RoutingScreen — 공정 라인 조회·표시', () => {
  it('Rev를 고르기 전에는 라인 요청이 나가지 않는다', async () => {
    const obsoleteOnly = routingFixtures.map((row) => ({ ...row, statusCode: 'OBSOLETE' }));
    const { requests } = renderScreen(
      [itemListRoute(), revisionListRoute(obsoleteOnly), processListRoute()],
      '?item=5001',
    );
    await screen.findByRole('button', { name: 'Rev 3 상세 보기' });

    expect(requestsTo(requests, '/planning/routings/7003/operations')).toHaveLength(0);
  });

  it('Rev를 고르면(품목만 고르면 작성중 Rev 가 자동으로 열린다) 라인 요청이 나가고 표가 그려진다', async () => {
    const { requests } = renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(),
        operationListRoute(),
        processListRoute(),
      ],
      '?item=5001',
    );

    expect(await screen.findByText('1차 사출')).toBeInTheDocument();
    expect(requestsTo(requests, '/planning/routings/7003/operations')).toHaveLength(1);
    expect(requestsTo(requests, '/mdm/processes')[0]?.url.searchParams.get('includeInactive')).toBe(
      'true',
    );
  });
});

const OPERATIONS_PATH = '/planning/routings/7003/operations';

const operationSaveRoute = (
  respond: StubRoute['respond'] = () => jsonResponse({ items: routingOperationFixtures }),
): StubRoute => ({
  match: (request) => request.method === 'PUT' && new URL(request.url).pathname === OPERATIONS_PATH,
  respond,
});

const renderDraftOperations = (extraRoutes: StubRoute[] = []) =>
  renderScreen(
    [
      itemListRoute(),
      revisionListRoute(),
      routingDetailRoute(),
      operationListRoute(),
      processListRoute(),
      ...extraRoutes,
      dependencyListRoute(),
    ],
    '?item=5001&rev=7003',
  );

const operationsRegion = (): HTMLElement => screen.getByRole('region', { name: '공정 라인' });

const removeOperationButton = async (displayNo: number): Promise<HTMLElement> => {
  const button = within(operationsRegion()).getByRole('button', {
    name: `${String(displayNo)}번 공정 삭제`,
  });
  await waitFor(() => expect(button).toBeEnabled());

  return button;
};

const operationRows = (): HTMLElement[] => within(operationsRegion()).getAllByRole('row').slice(1);

const operationNames = (): string[] =>
  operationRows().map((row) => within(row).getAllByRole('cell')[2]?.textContent ?? '');

const savePuts = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter(
    (request) => request.method === 'PUT' && request.url.pathname === OPERATIONS_PATH,
  );

interface SavedOperation {
  routingOperationId?: number;
  routingId: number;
  operationSeq: number;
  processId: number;
  operationName: string;
}

const savedOperations = (request: RecordedRequest | undefined): SavedOperation[] =>
  (JSON.parse(request?.body ?? '{"operations":[]}') as { operations: SavedOperation[] }).operations;

describe('RoutingScreen — 공정 라인 편집과 일괄 저장', () => {
  it('순서를 세 번 바꿔도 저장 요청이 나가지 않는다', async () => {
    const { requests, user } = renderDraftOperations([operationSaveRoute()]);
    await screen.findByText('1차 사출');

    const down = () =>
      within(operationRows()[0] as HTMLElement).getByRole('button', { name: '아래로 이동' });
    const up = () =>
      within(operationRows()[1] as HTMLElement).getByRole('button', { name: '위로 이동' });

    await user.click(down());
    await user.click(up());
    await user.click(down());

    expect(operationNames()).toEqual(['2차 조립', '1차 사출']);
    expect(savePuts(requests)).toHaveLength(0);
  });

  it('저장을 누르면 요청이 정확히 한 번 나가고 순서 값을 1부터 다시 매긴다', async () => {
    const { requests, user } = renderDraftOperations([operationSaveRoute()]);
    await screen.findByText('1차 사출');

    await user.click(
      within(operationRows()[0] as HTMLElement).getByRole('button', { name: '아래로 이동' }),
    );
    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));

    await screen.findByText('저장했습니다');

    const puts = savePuts(requests);
    expect(puts).toHaveLength(1);
    expect(puts[0]?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(puts[0]?.headers.get('If-Match')).toBeNull();

    const operations = savedOperations(puts[0]);
    expect(operations.map((item) => item.operationSeq)).toEqual([1, 2]);
    expect(operations.map((item) => item.operationName)).toEqual(['2차 조립', '1차 사출']);
    expect(operations.map((item) => item.routingOperationId)).toEqual([8002, 8001]);
  });

  it('공정 편집 창에서 외주 공정을 켜면 저장 본문에 true 로 실리고 화면 전용 키는 실리지 않는다', async () => {
    const { requests, user } = renderDraftOperations([operationSaveRoute()]);
    await screen.findByText('1차 사출');

    await user.click(
      within(operationRows()[0] as HTMLElement).getByRole('button', { name: '1번 공정 수정' }),
    );
    await user.click(await screen.findByRole('checkbox', { name: '외주 공정' }));
    await user.click(screen.getByRole('button', { name: '확인' }));
    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));
    await screen.findByText('저장했습니다');

    const body = savePuts(requests)[0]?.body ?? '';
    expect(body).toContain('"isOutsourced":true');
    expect(body).toContain('"isOutsourced":false');
    expect(body).not.toContain('draftId');
  });

  it('공정을 추가하면 표에만 반영되고 저장 요청은 나가지 않는다', async () => {
    const { requests, user } = renderDraftOperations([operationSaveRoute()]);
    await screen.findByText('1차 사출');

    await user.click(within(operationsRegion()).getByRole('button', { name: '공정 추가' }));

    await user.type(await screen.findByLabelText('공정명'), '3차 검사');
    await user.click(screen.getByRole('combobox', { name: '공정' }));
    await user.click(await screen.findByRole('option', { name: '조립 (OP-ASM)' }));
    await user.click(screen.getByRole('button', { name: '확인' }));

    expect(operationNames()).toEqual(['1차 사출', '2차 조립', '3차 검사']);
    expect(savePuts(requests)).toHaveLength(0);
  });

  it('머리에 이 품목의 PQC 검사 기준을 보인다', async () => {
    const { requests, router, user } = renderDraftOperations([
      {
        match: (request) => isGet(request, '/quality/inspection-plans'),
        respond: () =>
          jsonResponse(
            listBody([
              {
                inspectionPlanId: 3101,
                inspectionPlanCode: 'PQC-5001',
                inspectionPlanName: '하우징 공정검사',
                itemId: 5001,
              },
            ]),
          ),
      },
    ]);

    const label = await screen.findByText('PQC-5001 · 하우징 공정검사');
    expect(headerRegion()).toContainElement(label);
    const asked = requestsTo(requests, '/quality/inspection-plans')[0];
    expect(asked?.url.searchParams.get('inspectionTypeCode')).toBe('PQC');
    expect(asked?.url.searchParams.get('itemId')).toBe('5001');

    await user.click(within(headerRegion()).getByRole('button', { name: '검사 기준 수정' }));
    expect(router?.state.location.pathname).toBe('/master-data/inspection-standard');
    expect(router?.state.location.search).toBe('?plan=3101&edit=1');
  });

  it('행을 지우면 표에서 사라지고 저장 요청은 나가지 않는다', async () => {
    const { requests, user } = renderDraftOperations([operationSaveRoute()]);
    await screen.findByText('1차 사출');

    await user.click(await removeOperationButton(1));

    expect(operationNames()).toEqual(['2차 조립']);
    expect(savePuts(requests)).toHaveLength(0);
  });

  it('기본 정보와 공정 구성을 함께 고치면 저장 한 번에 기본 정보 · 공정 구성 순서로 요청이 나간다', async () => {
    const { requests, user } = renderDraftOperations([headerSaveRoute(), operationSaveRoute()]);
    await screen.findByText('1차 사출');

    await user.click(
      within(operationRows()[0] as HTMLElement).getByRole('button', { name: '아래로 이동' }),
    );
    await user.type(screen.getByLabelText('Routing 코드'), '-B');
    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(savePuts(requests)).toHaveLength(1);
    });
    const puts = requests.filter((request) => request.method === 'PUT');
    expect(puts.map((request) => request.url.pathname)).toEqual([
      '/planning/routings/7003',
      OPERATIONS_PATH,
    ]);
  });

  it('기본 정보 저장이 실패하면 공정 구성은 보내지 않는다', async () => {
    const { requests, user } = renderDraftOperations([
      headerSaveRoute(() => jsonResponse({ conflictCause: 'user', message: '' }, { status: 409 })),
      operationSaveRoute(),
    ]);
    await screen.findByText('1차 사출');

    await user.click(
      within(operationRows()[0] as HTMLElement).getByRole('button', { name: '아래로 이동' }),
    );
    await user.type(screen.getByLabelText('Routing 코드'), '-B');
    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));

    expect(await screen.findByRole('button', { name: '최신 불러오기' })).toBeInTheDocument();
    expect(savePuts(requests)).toHaveLength(0);
  });
});

const transitionRoute = (
  action: 'confirm' | 'obsolete' | 'new-revision' | 'set-default',
  routingId = 7003,
  respond: StubRoute['respond'] = () => jsonResponse(routingFixtures[0]),
): StubRoute => ({
  match: (request) =>
    request.method === 'POST' &&
    new URL(request.url).pathname === `/planning/routings/${String(routingId)}:${action}`,
  respond,
});

describe('RoutingScreen — 작성 취소', () => {
  const discardRoute = (respond: StubRoute['respond']): StubRoute => ({
    match: (request) =>
      request.method === 'DELETE' && new URL(request.url).pathname === '/planning/routings/7003',
    respond,
  });

  it('작성중 Rev 에서 작성 취소를 확인하면 DELETE 하나가 나가고 남은 확정 Rev 가 열린다', async () => {
    let discarded = false;
    const { requests, router, user } = renderScreen(
      [
        itemListRoute(),
        {
          match: (request) => isGet(request, '/planning/routings'),
          respond: () =>
            jsonResponse({
              items: discarded
                ? routingFixtures.filter((row) => row.routingId !== 7003)
                : routingFixtures,
            }),
        },
        routingDetailRoute(),
        operationListRoute(),
        processListRoute(),
        dependencyListRoute(),
        routingDetailRoute(routingFixtures[1]),
        operationListRoute(7002),
        discardRoute(() => {
          discarded = true;
          return new Response(null, { status: 204 });
        }),
      ],
      '?item=5001&rev=7003',
    );
    if (router === null) throw new Error('데이터 라우터가 없습니다');
    await screen.findByText('1차 사출');

    await user.click(screen.getByRole('button', { name: '작성 취소' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rev 3 작성 취소' });
    expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: '작성 취소' }));

    expect(await screen.findByText('작성을 취소했습니다.')).toBeInTheDocument();
    const deletes = requests.filter((request) => request.method === 'DELETE');
    expect(deletes).toHaveLength(1);
    expect(deletes[0]?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    await waitFor(() => expect(router?.state.location.search).toContain('rev=7002'));
  });
});

describe('RoutingScreen — 확정·폐기', () => {
  it('확정을 눌러도 확인 전에는 요청이 나가지 않는다', async () => {
    const { requests, user } = renderDraftOperations([transitionRoute('confirm')]);
    await screen.findByText('1차 사출');

    await user.click(within(actionsRegion()).getByRole('button', { name: '확정' }));

    expect(await screen.findByRole('dialog', { name: 'Rev 확정' })).toBeInTheDocument();
    expect(requestsTo(requests, '/planning/routings/7003:confirm')).toHaveLength(0);
  });

  it('확인하면 멱등 키만 실어 확정 요청을 보낸다', async () => {
    const { requests, user } = renderDraftOperations([transitionRoute('confirm')]);
    await screen.findByText('1차 사출');

    await user.click(within(actionsRegion()).getByRole('button', { name: '확정' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '확정' }));

    await screen.findByText('확정했습니다.');

    const posts = requestsTo(requests, '/planning/routings/7003:confirm');
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(posts[0]?.headers.get('If-Match')).toBeNull();
  });

  it('확정에 성공하면 상세와 Rev 목록을 다시 조회한다', async () => {
    const { requests, user } = renderDraftOperations([transitionRoute('confirm')]);
    await screen.findByText('1차 사출');

    const before = {
      detail: requestsTo(requests, '/planning/routings/7003').length,
      list: revisionRequests(requests).length,
    };

    await user.click(within(actionsRegion()).getByRole('button', { name: '확정' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '확정' }),
    );
    await screen.findByText('확정했습니다.');

    await waitFor(() => {
      expect(requestsTo(requests, '/planning/routings/7003').length).toBeGreaterThan(before.detail);
    });
    expect(revisionRequests(requests).length).toBeGreaterThan(before.list);
  });

  it('확정 Rev에서는 폐기가 활성이고 확인하면 요청이 나간다', async () => {
    const { requests, user } = renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(routingFixtures[1]),
        operationListRoute(7002),
        processListRoute(),
        transitionRoute('obsolete', 7002),
      ],
      '?item=5001&rev=7002',
    );

    await screen.findByText('1차 사출');

    await user.click(within(actionsRegion()).getByRole('button', { name: '폐기' }));
    expect(await screen.findByRole('dialog', { name: 'Rev 2 폐기' })).toBeInTheDocument();
    expect(requestsTo(requests, '/planning/routings/7002:obsolete')).toHaveLength(0);

    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '폐기' }),
    );
    await screen.findByText('폐기했습니다.');

    const posts = requestsTo(requests, '/planning/routings/7002:obsolete');
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers.get('If-Match')).toBeNull();
  });

  it('확인 창에서 취소하면 요청이 나가지 않는다', async () => {
    const { requests, user } = renderDraftOperations([transitionRoute('confirm')]);
    await screen.findByText('1차 사출');

    await user.click(within(actionsRegion()).getByRole('button', { name: '확정' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '취소' }),
    );

    expect(screen.queryByRole('dialog', { name: 'Rev 확정' })).not.toBeInTheDocument();
    expect(requestsTo(requests, '/planning/routings/7003:confirm')).toHaveLength(0);
  });
});

const revisionRegion = (): HTMLElement => screen.getByRole('region', { name: '라우팅' });

const createRoutingRoute = (
  respond: StubRoute['respond'] = () =>
    jsonResponse({ ...routingFixtures[0], routingId: 7010, routingVersion: 1 }, { status: 201 }),
): StubRoute => ({
  match: (request) =>
    request.method === 'POST' && new URL(request.url).pathname === '/planning/routings',
  respond,
});

describe('RoutingScreen — 신규 Rev 발행과 첫 Rev 등록', () => {
  const renderConfirmedRevision = (extraRoutes: StubRoute[] = []) =>
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(routingFixtures[1]),
        operationListRoute(7002),
        processListRoute(),
        ...extraRoutes,
        dependencyListRoute(),
      ],
      '?item=5001&rev=7002',
    );

  it('Rev가 1건 이상이면 발행 버튼이 활성되고 멱등 키만 실어 요청한다', async () => {
    const { requests, user } = renderConfirmedRevision([
      transitionRoute('new-revision', 7002, () =>
        jsonResponse(
          { ...routingFixtures[0], routingId: 7004, routingVersion: 4 },
          { status: 201 },
        ),
      ),
      routingDetailRoute({ ...routingFixtures[0]!, routingId: 7004, routingVersion: 4 }),
      operationListRoute(7004),
    ]);
    await screen.findByText('1차 사출');

    await user.click(within(revisionRegion()).getByRole('button', { name: '신규 Rev 발행' }));
    await screen.findByText('등록했습니다');

    const posts = requestsTo(requests, '/planning/routings/7002:new-revision');
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(posts[0]?.headers.get('If-Match')).toBeNull();
  });

  it('발행에 성공하면 새 Rev로 옮겨 상세와 라인을 다시 조회한다', async () => {
    const { requests, user } = renderConfirmedRevision([
      transitionRoute('new-revision', 7002, () =>
        jsonResponse(
          { ...routingFixtures[0], routingId: 7004, routingVersion: 4 },
          { status: 201 },
        ),
      ),
      routingDetailRoute({ ...routingFixtures[0]!, routingId: 7004, routingVersion: 4 }),
      operationListRoute(7004),
    ]);
    await screen.findByText('1차 사출');

    await user.click(within(revisionRegion()).getByRole('button', { name: '신규 Rev 발행' }));

    await waitFor(() => {
      expect(requestsTo(requests, '/planning/routings/7004')).toHaveLength(1);
    });
    expect(requestsTo(requests, '/planning/routings/7004/operations')).toHaveLength(1);
  });

  it('등록 폼에서 코드를 비우면 코드 없이 보낸다', async () => {
    const { requests, user } = renderScreen(
      [
        itemListRoute(),
        revisionListRoute([]),
        processListRoute(),
        createRoutingRoute(),
        routingDetailRoute({ ...routingFixtures[0]!, routingId: 7010, routingVersion: 1 }),
        operationListRoute(7010, []),
      ],
      '?item=5001',
    );

    await user.click(await screen.findByRole('button', { name: 'Routing 등록' }));
    expect(await screen.findByLabelText('Routing 코드')).toHaveAttribute(
      'placeholder',
      messages.common.codeAutoPlaceholder,
    );
    await user.click(within(headerRegion()).getByRole('button', { name: 'Routing 등록' }));

    await screen.findByText('등록했습니다');
    const post = requestsTo(requests, '/planning/routings').find(
      (request) => request.method === 'POST',
    );
    expect(JSON.parse(post?.body ?? '{}')).toEqual({ itemId: 5001, effectiveTo: null });
  });

  it('등록하면 품목 id와 코드를 실어 보내고(날짜는 싣지 않는다) 새 Rev로 옮긴다', async () => {
    const { requests, user } = renderScreen(
      [
        itemListRoute(),
        revisionListRoute([]),
        processListRoute(),
        createRoutingRoute(),
        routingDetailRoute({ ...routingFixtures[0]!, routingId: 7010, routingVersion: 1 }),
        operationListRoute(7010, []),
      ],
      '?item=5001',
    );

    await user.click(await screen.findByRole('button', { name: 'Routing 등록' }));
    await user.type(await screen.findByLabelText('Routing 코드'), 'STANDARD');
    await user.click(within(headerRegion()).getByRole('button', { name: 'Routing 등록' }));

    await screen.findByText('등록했습니다');

    const post = requestsTo(requests, '/planning/routings').find(
      (request) => request.method === 'POST',
    );
    expect(post?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(post?.headers.get('If-Match')).toBeNull();
    expect(JSON.parse(post?.body ?? '{}')).toEqual({
      itemId: 5001,
      routingCode: 'STANDARD',
      effectiveTo: null,
    });

    await waitFor(() => {
      expect(requestsTo(requests, '/planning/routings/7010')).toHaveLength(1);
    });
  });
});

const DEPENDENCIES_PATH = '/planning/routings/7003/operation-dependencies';

const dependencyListRoute = (items: unknown[] = [], path = DEPENDENCIES_PATH): StubRoute => ({
  match: (request) => isGet(request, path),
  respond: () => jsonResponse({ items }),
});

const dependencyTypesRoute: StubRoute = {
  match: (request) =>
    isGet(request, '/mdm/code-values') &&
    new URL(request.url).searchParams.get('codeGroupCode') === 'ROUTING_OPERATION_DEPENDENCY_TYPE',
  respond: () =>
    jsonResponse(
      listBody(
        [
          ['FINISH_TO_START', '선행 완료 후 착수', 1],
          ['START_TO_START', '동시 착수', 2],
        ].map(([code, codeName, displayOrder], index) => ({
          codeValueId: 900 + index,
          codeGroupId: 90,
          code,
          codeName,
          displayOrder,
          isActive: true,
        })),
      ),
    ),
};

const dependencyPuts = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter(
    (request) => request.method === 'PUT' && request.url.pathname === DEPENDENCIES_PATH,
  );

const savedFs = {
  predecessorOperationId: 8001,
  successorOperationId: 8002,
  dependencyTypeCode: 'FINISH_TO_START',
};

const openDependencies = async (user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> => {
  const button = await within(operationsRegion()).findByRole('button', { name: '공정 연결' });
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);

  return screen.findByRole('dialog', { name: /공정 연결/ });
};

describe('RoutingScreen — 공정 선후행 설정', () => {
  it('작성중 Rev 에서 관계를 더해 목록 전체를 한 번에 저장한다', async () => {
    const { requests, user } = renderDraftOperations([
      dependencyListRoute(),
      dependencyTypesRoute,
      {
        match: (request) =>
          request.method === 'PUT' && new URL(request.url).pathname === DEPENDENCIES_PATH,
        respond: () => jsonResponse({ items: [{ routingOperationDependencyId: 1, ...savedFs }] }),
      },
    ]);

    const dialog = await openDependencies(user);
    expect(within(dialog).getByText('공정 연결 (Rev 3)')).toBeInTheDocument();
    expect(within(dialog).getByText(/^품목코드 ITM-001/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '연결 추가' }));

    expect(within(dialog).getByText('선행 공정과 후행 공정을 선택해 주세요.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(within(dialog).queryByText(/표에 표시된 문제/)).toBeNull();

    await user.click(within(dialog).getByRole('combobox', { name: '1행 선행 공정' }));
    await user.click(await screen.findByRole('option', { name: '1. 1차 사출' }));
    expect(within(dialog).getByText('후행 공정을 선택해 주세요.')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('combobox', { name: '1행 후행 공정' }),
    ).toHaveAccessibleDescription('후행 공정을 선택해 주세요.');
    expect(
      within(dialog).getByRole('combobox', { name: '1행 선행 공정' }),
    ).not.toHaveAccessibleDescription('후행 공정을 선택해 주세요.');
    await user.click(within(dialog).getByRole('combobox', { name: '1행 후행 공정' }));
    await user.click(await screen.findByRole('option', { name: '2. 2차 조립' }));
    expect(within(dialog).getByRole('combobox', { name: '1행 관계' })).toHaveTextContent(
      '선행 완료 후 착수',
    );

    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    await screen.findByText('저장했습니다');
    const put = dependencyPuts(requests);
    expect(put).toHaveLength(1);
    expect(JSON.parse(put[0]?.body ?? '{}')).toEqual({ dependencies: [savedFs] });
    expect(put[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('순환이 생기면 그 경로를 보이고 저장을 막는다', async () => {
    const { requests, user } = renderDraftOperations([
      dependencyListRoute([{ routingOperationDependencyId: 1, ...savedFs }]),
      dependencyTypesRoute,
    ]);

    const dialog = await openDependencies(user);
    await user.click(await within(dialog).findByRole('button', { name: '연결 추가' }));
    await user.click(within(dialog).getByRole('combobox', { name: '2행 선행 공정' }));
    await user.click(await screen.findByRole('option', { name: '2. 2차 조립' }));
    await user.click(within(dialog).getByRole('combobox', { name: '2행 후행 공정' }));
    await user.click(await screen.findByRole('option', { name: '1. 1차 사출' }));

    const message =
      '선후행 관계가 순환합니다(1. 1차 사출 → 2. 2차 조립 → 1. 1차 사출). 이 중 한 행을 삭제하거나 방향을 바꿔 주세요.';
    expect(within(dialog).getAllByText(message).length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('button', { name: '저장' })).toBeDisabled();
    expect(within(dialog).queryByText(/표에 표시된 문제/)).toBeNull();
    expect(dependencyPuts(requests)).toHaveLength(0);
  });
});

describe('RoutingScreen — 저장하지 않고 옮기기', () => {
  const discard = messages.common.unsavedLeave;

  it('저장하지 않은 편집이 있으면 다른 Rev 로 옮기기 전에 묻고, 계속 편집하면 그대로 둔다', async () => {
    const { user, router } = renderScreen(
      [itemListRoute(), revisionListRoute(), routingDetailRoute()],
      '?item=5001&rev=7003',
    );
    if (router === null) throw new Error('데이터 라우터가 없습니다');

    const code = await screen.findByLabelText('Routing 코드');
    await user.type(code, '-X');
    await act(async () => {
      await router.navigate('?item=5001&rev=7002');
    });

    const dialog = await screen.findByRole('dialog', { name: discard.title });
    expect(within(dialog).getByText(discard.body)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: discard.keep }));

    expect(screen.queryByRole('dialog', { name: discard.title })).toBeNull();
    expect(screen.getByLabelText('Routing 코드')).toHaveValue('STANDARD-X');
    expect(router?.state.location.search).toContain('rev=7003');

    await act(async () => {
      await router.navigate('?item=5001&rev=7002');
    });
    await user.click(
      within(await screen.findByRole('dialog', { name: discard.title })).getByRole('button', {
        name: discard.confirm,
      }),
    );

    await openHistory(user);
    expect(screen.getByRole('button', { name: 'Rev 2 상세 보기' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('첫 Rev 등록 칸을 두고 다른 품목으로 옮기면 그 칸을 비우고, 그 뒤 이동은 다시 묻지 않는다', async () => {
    const { user } = renderScreen(
      [itemListRoute(), revisionListRoute([]), processListRoute()],
      '?item=5001',
    );

    await user.click(await screen.findByRole('button', { name: 'Routing 등록' }));
    await user.type(await screen.findByLabelText('Routing 코드'), 'LEFTOVER');
    await user.click(screen.getByRole('button', { name: 'ITM-002' }));
    const dialog = await screen.findByRole('dialog', { name: discard.title });
    expect(within(dialog).getByText(discard.body)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: discard.confirm }));

    expect(screen.queryByDisplayValue('LEFTOVER')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'ITM-003' }));
    expect(screen.queryByRole('dialog', { name: discard.title })).toBeNull();
    expect(screen.getByRole('button', { name: 'ITM-003' })).toHaveAttribute('aria-current', 'true');
  });
});

describe('RoutingScreen — 이력 관리 기본 Rev 고르기 (#231)', () => {
  const notDefault = routingFixtures.map((row) => ({ ...row, isDefault: false }));

  it('기본 Rev 칸에서 확정 개정을 고르고 확인하면 그 개정에 지정 요청 하나가 나간다', async () => {
    const { requests, user } = renderScreen(
      [
        itemListRoute(),
        revisionListRoute(notDefault),
        routingDetailRoute(),
        transitionRoute('set-default', 7002, () =>
          jsonResponse({ ...routingFixtures[1], isDefault: true }),
        ),
      ],
      '?item=5001&rev=7003',
    );

    await openHistory(user);
    await user.click(await screen.findByLabelText('기본 Rev'));
    await user.click(await screen.findByRole('option', { name: 'Rev 2' }));
    const dialog = await screen.findByRole('dialog', { name: '기본 Rev 지정' });
    await user.click(within(dialog).getByRole('button', { name: '기본으로 지정' }));

    await waitFor(() => {
      expect(requestsTo(requests, '/planning/routings/7002:set-default')).toHaveLength(1);
    });
    expect(
      requestsTo(requests, '/planning/routings/7002:set-default')[0]?.headers.get(
        'Idempotency-Key',
      ),
    ).toMatch(UUID_PATTERN);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /기본 Rev 지정/ })).toBeNull();
    });
  });

  it('확인 창에서 취소하면 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen(
      [itemListRoute(), revisionListRoute(notDefault), routingDetailRoute()],
      '?item=5001&rev=7003',
    );

    await openHistory(user);
    await user.click(await screen.findByLabelText('기본 Rev'));
    await user.click(await screen.findByRole('option', { name: 'Rev 2' }));
    const dialog = await screen.findByRole('dialog', { name: /기본 Rev 지정/ });
    await user.click(within(dialog).getByRole('button', { name: '취소' }));

    expect(requestsTo(requests, '/planning/routings/7002:set-default')).toHaveLength(0);
  });
});

describe('RoutingScreen — Rev 비교 · 변경 이력 (#231)', () => {
  it('변경 이력을 누르면 이 Rev 의 감사 이력을 기간과 함께 묻고 표로 보인다', async () => {
    const { requests, user } = renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(),
        operationListRoute(7003),
        processListRoute(),
        {
          match: (request) => isGet(request, '/audit/events'),
          respond: () =>
            jsonResponse({
              items: [
                {
                  auditEventId: 1,
                  occurredAt: '2026-11-05T02:35:06.879Z',
                  targetTypeCode: 'ROUTING',
                  targetId: 7003,
                  eventTypeCode: 'UPDATE',
                  beforeValue: { routingCode: 'A' },
                  afterValue: { routingCode: 'B' },
                  performedBy: null,
                },
              ],
              page: { page: 1, size: 100, total: 1 },
            }),
        },
      ],
      '?item=5001&rev=7003',
    );

    await screen.findByText('1차 사출');
    await user.click(within(actionsRegion()).getByRole('button', { name: '변경 이력' }));

    const dialog = await screen.findByRole('dialog', { name: /변경 이력/ });
    const change = (await within(dialog).findByText('Routing 코드')).closest('tr');
    expect(
      Array.from(change?.querySelectorAll('td') ?? [])
        .slice(3)
        .map((cell) => cell.textContent),
    ).toEqual(['Routing 코드', 'A', 'B']);
    expect(within(dialog).getByText('기본 정보 수정')).toBeInTheDocument();
    const audit = requestsTo(requests, '/audit/events')[0];
    expect(audit?.url.searchParams.get('targetTypeCode')).toBe('ROUTING');
    expect(audit?.url.searchParams.get('targetId')).toBe('7003');
    expect(audit?.url.searchParams.has('occurredFrom')).toBe(true);
  });
});
