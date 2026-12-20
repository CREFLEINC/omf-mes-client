import { messages } from '@omf-mes/i18n';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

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
  it('서버 응답의 품목을 표에 그린다', async () => {
    renderScreen([itemListRoute()]);

    expect(await screen.findByRole('button', { name: 'ITM-001' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ITM-002' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ITM-003' })).toBeInTheDocument();
  });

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

  it('조회에 실패하면 표와 빈 상태 대신 오류 배너와 다시 시도가 뜬다', async () => {
    renderScreen([
      {
        match: (request) => isGet(request, '/mdm/items'),
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);

    expect(await screen.findByText('목록을 불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('등록된 품목이 없습니다')).not.toBeInTheDocument();
    expect(
      screen.getByText('잠시 뒤 재시도하세요. 지속적인 요청 불가 시 담당자에게 문의하세요.'),
    ).toBeInTheDocument();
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

  it('전체 건수가 받은 건수보다 많으면 쪽 이동 줄이 전체 건수와 쪽 수를 보인다', async () => {
    renderScreen([itemListRoute(itemFixtures, 120)]);

    expect(await screen.findByText('총 120건')).toBeInTheDocument();
    expect(screen.getByText('1 / 6')).toBeInTheDocument();
    expect(screen.queryByText(/조건을 좁혀 조회하세요/)).not.toBeInTheDocument();
  });

  it('품목을 고르기 전에는 상세 칸에 「품목을 선택하세요」 상자 하나만 낸다', async () => {
    renderScreen([itemListRoute()]);
    await screen.findByRole('button', { name: 'ITM-001' });

    expect(screen.getAllByText('품목을 선택하세요')).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Rev 목록' })).not.toBeInTheDocument();
  });

  it('품목을 고르면 작성중 개정을 바로 연다(#231)', async () => {
    const { router } = renderScreen([itemListRoute(), revisionListRoute()], '?item=5001');

    const card = await screen.findByRole('region', { name: '라우팅' });
    expect(within(card).getByRole('tab', { name: '설정' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await waitFor(() => {
      expect(router?.state.location.search).toContain('rev=7003');
    });
  });

  it('작성중이 없으면 가장 최근 확정 개정을 연다(#231)', async () => {
    const noDraft = routingFixtures.filter((row) => row.statusCode !== 'DRAFT');
    const { router } = renderScreen([itemListRoute(), revisionListRoute(noDraft)], '?item=5001');

    await waitFor(() => {
      expect(router?.state.location.search).toContain('rev=7002');
    });
  });

  it('작성중 · 확정 개정이 없으면 이력 관리 탭(개정 목록)으로 열리고, 설정 탭은 「Rev를 선택하세요」 상자 하나만 낸다', async () => {
    const obsoleteOnly = routingFixtures.map((row) => ({ ...row, statusCode: 'OBSOLETE' }));
    const { user } = renderScreen([itemListRoute(), revisionListRoute(obsoleteOnly)], '?item=5001');

    expect(await screen.findByRole('region', { name: 'Rev 목록' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Rev 이력' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('품목을 선택하세요')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: '설정' }));
    expect(screen.getAllByText('Rev를 선택하세요')).toHaveLength(1);
  });

  it('URL의 item으로 선택이 복원된다', async () => {
    renderScreen([itemListRoute()], '?item=5002');

    expect(await screen.findByRole('button', { name: 'ITM-002' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('고른 품목을 한 번 더 누르면 선택이 풀리고 「품목을 선택하세요」로 돌아간다', async () => {
    const { user, router } = renderScreen([itemListRoute()], '?item=5002');
    const row = await screen.findByRole('button', { name: 'ITM-002' });
    expect(row).toHaveAttribute('aria-current', 'true');

    await user.click(row);
    await waitFor(() => {
      expect(router?.state.location.search ?? '').not.toContain('item=');
    });
    expect(screen.getByRole('button', { name: 'ITM-002' })).not.toHaveAttribute('aria-current');
    expect(screen.getAllByText('품목을 선택하세요')).toHaveLength(1);
  });
});

describe('RoutingScreen — 품목 목록 접기(#350)', () => {
  afterEach(() => {
    window.localStorage.removeItem('omf-mes:routing:split:collapsed');
  });

  it('접으면 「목록 N건」 탭이 서고, 펼친 뒤에도 고른 품목 · 적던 Routing 코드가 그대로다', async () => {
    const { user } = renderScreen(
      [itemListRoute(), revisionListRoute(), routingDetailRoute()],
      '?item=5001',
    );
    await user.type(await screen.findByLabelText('Routing 코드'), '-B');
    const split = document.querySelector('.routing-split');

    await user.click(
      screen.getAllByRole('button', { name: messages.common.inspectionHub.listCollapse })[0]!,
    );
    expect(split).toHaveAttribute('data-left-collapsed', 'true');
    const tab = split!.querySelector('.po-board-list-tab');
    expect(tab).toHaveTextContent('목록3건');

    await user.click(tab as HTMLElement);
    expect(split).not.toHaveAttribute('data-left-collapsed');
    expect(screen.getByRole('button', { name: 'ITM-001' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByLabelText('Routing 코드')).toHaveValue('STANDARD-B');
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

  it('품목 목록에 기본 Rev 열을 보이고, 유효 날짜 열은 없다(#231)', async () => {
    renderScreen([itemListRoute(), revisionListRoute()]);
    await screen.findByRole('button', { name: 'ITM-001' });

    const itemPane = screen.getByRole('region', { name: '품목 목록' });
    expect(within(itemPane).getByRole('columnheader', { name: /기본 Rev/ })).toBeInTheDocument();
    expect((await within(itemPane).findAllByText('Rev 2')).length).toBeGreaterThan(0);
    expect(within(itemPane).queryByRole('columnheader', { name: /유효/ })).toBeNull();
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

  it('품목을 바꾸면 이전 품목의 Rev 선택이 지워진다', async () => {
    const { user } = renderScreen([itemListRoute(), revisionListRoute()], '?item=5001&rev=7002');

    await openHistory(user);
    expect(await screen.findByRole('button', { name: 'Rev 2 상세 보기' })).toHaveAttribute(
      'aria-current',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'ITM-002' }));

    await openHistory(user);
    expect(screen.getByRole('button', { name: 'Rev 2 상세 보기' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('상세 보기를 누르면 그 Rev 의 정보와 공정 구성을 창으로 보이고, 설정 탭 · 주소 · 선택은 그대로다', async () => {
    const { user, router } = renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(),
        operationListRoute(7003),
        operationListRoute(7002, routingOperationFixtures.slice(0, 1)),
        processListRoute(),
      ],
      '?item=5001&rev=7003',
    );
    if (router === null) throw new Error('데이터 라우터가 없습니다');

    await openHistory(user);
    await user.click(await screen.findByRole('button', { name: 'Rev 2 상세 보기' }));

    const dialog = await screen.findByRole('dialog', { name: 'Rev 2 상세' });
    expect(await within(dialog).findByText('1차 사출')).toBeInTheDocument();
    expect(within(dialog).queryByText('2차 조립')).toBeNull();
    for (const name of ['공정 추가', '공정 연결', '저장', '1번 공정 수정']) {
      expect(within(dialog).queryByRole('button', { name })).toBeNull();
    }
    await user.click(within(dialog).getByRole('button', { name: '닫기' }));
    expect(screen.queryByRole('dialog', { name: 'Rev 2 상세' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Rev 이력' })).toHaveAttribute('aria-selected', 'true');
    expect(router?.state.location.search).toContain('rev=7003');
    expect(screen.getByRole('button', { name: 'Rev 3 상세 보기' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('Rev가 0건이면 빈 상태를 낸다', async () => {
    renderScreen([itemListRoute(), revisionListRoute([])], '?item=5001');

    expect(await screen.findByText('등록된 Rev가 없습니다')).toBeInTheDocument();
  });

  it('Rev 조회에 실패하면 목록 대신 오류 배너가 나온다', async () => {
    renderScreen(
      [
        itemListRoute(),
        {
          match: (request) => isGet(request, '/planning/routings'),
          respond: () => jsonResponse({ message: 'Rev를 불러오지 못했습니다.' }, { status: 500 }),
        },
      ],
      '?item=5001',
    );

    expect(await screen.findByText('Rev를 불러오지 못했습니다.')).toBeInTheDocument();
    expect(screen.queryByText('등록된 Rev가 없습니다')).not.toBeInTheDocument();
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

  it('상세 조회에 실패하면 폼 대신 오류 배너가 나온다', async () => {
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        {
          match: (request) => isGet(request, '/planning/routings/7003'),
          respond: () => jsonResponse({ message: '상세를 불러오지 못했습니다.' }, { status: 500 }),
        },
      ],
      '?item=5001&rev=7003',
    );

    expect(await screen.findByText('상세를 불러오지 못했습니다.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Routing 코드')).not.toBeInTheDocument();
  });

  it('확정 Rev에서는 Routing 코드를 읽기 전용 값으로 내고 경고 상자 · 취소 · 저장 · 확정이 없다', async () => {
    renderScreen(
      [itemListRoute(), revisionListRoute(), routingDetailRoute(routingFixtures[1])],
      '?item=5001&rev=7002',
    );

    expect(await screen.findByLabelText('Routing 코드')).toHaveAttribute('aria-readonly', 'true');
    expect(
      screen.queryByText('확정된 Rev는 수정할 수 없습니다. 변경하려면 신규 Rev를 발행하세요.'),
    ).not.toBeInTheDocument();
    const actions = actionsRegion();
    expect(within(actions).queryByRole('button', { name: '저장' })).toBeNull();
    expect(within(actions).queryByRole('button', { name: '취소' })).toBeNull();
    expect(within(actions).queryByRole('button', { name: '확정' })).toBeNull();
    expect(within(actions).getByRole('button', { name: '폐기' })).toBeEnabled();
    const card = screen.getByRole('region', { name: '라우팅' });
    expect(within(card).getByRole('button', { name: '신규 Rev 발행' })).toBeInTheDocument();
  });

  it('작성중 Rev에서는 헤더를 편집할 수 있다', async () => {
    renderScreen(
      [itemListRoute(), revisionListRoute(), routingDetailRoute()],
      '?item=5001&rev=7003',
    );

    expect(await screen.findByLabelText('Routing 코드')).toBeEnabled();
  });

  it('codeEditable이 거짓이면 Routing 코드만 읽기 전용이 되고 「사용 중 · 변경 불가」 라벨에 사유가 이어진다', async () => {
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(routingFixtures[0], { codeEditable: false, reason: 'EDITABLE' }),
      ],
      '?item=5001&rev=7003',
    );

    const value = await screen.findByLabelText('Routing 코드');
    expect(value).toHaveAttribute('aria-readonly', 'true');
    expect(screen.queryByText('사용 중 · 변경 불가')).toBeNull();
    expect(value).toHaveAccessibleDescription(
      '지금은 코드를 바꿀 수 없습니다. 변경이 필요하면 담당자에게 문의하세요.',
    );
    expect(within(actionsRegion()).getByRole('button', { name: '저장' })).toBeInTheDocument();
  });

  it('고른 품목을 헤더에 값으로 밝힌다', async () => {
    renderScreen(
      [itemListRoute(), revisionListRoute(), routingDetailRoute()],
      '?item=5001&rev=7003',
    );

    const card = await screen.findByRole('region', { name: '라우팅' });
    await waitFor(() => {
      expect(within(card).getByText('품목코드').parentElement).toHaveTextContent('품목코드ITM-001');
    });
    expect(within(card).getByText('품목명').parentElement).toHaveTextContent('품목명하우징 커버');
  });

  it('상세 카드 머리에 품목과 「Rev · 상태」 칩을 보이고, 설정 탭으로 연다(#231)', async () => {
    renderScreen(
      [itemListRoute(), revisionListRoute(), routingDetailRoute()],
      '?item=5001&rev=7003',
    );

    const card = await screen.findByRole('region', { name: '라우팅' });
    expect(await within(card).findByText('Rev 3 · 작성중')).toBeInTheDocument();
    expect(within(card).getByRole('tab', { name: '설정' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(within(card).queryByRole('heading', { name: '기본 정보' })).toBeNull();
    expect(await within(card).findByLabelText('Routing 코드')).toBeInTheDocument();
    expect(within(card).getByRole('heading', { name: /공정 구성/ })).toBeInTheDocument();
  });

  it('고친 값은 취소로 기준값으로 되돌아간다', async () => {
    const { user } = renderScreen(
      [itemListRoute(), revisionListRoute(), routingDetailRoute()],
      '?item=5001&rev=7003',
    );

    const code = await screen.findByLabelText('Routing 코드');
    await user.type(code, '-X');
    expect(code).toHaveValue('STANDARD-X');

    await user.click(within(actionsRegion()).getByRole('button', { name: '취소' }));

    expect(screen.getByLabelText('Routing 코드')).toHaveValue('STANDARD');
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

  it('저장 충돌은 원인별 문구와 「최신 불러오기」로 낸다', async () => {
    const { user } = renderDraftHeader([
      headerSaveRoute(() => jsonResponse({ conflictCause: 'user', message: '' }, { status: 409 })),
    ]);

    await user.type(await screen.findByLabelText('Routing 코드'), '-B');
    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));

    expect(
      await screen.findByText(
        '다른 사용자가 먼저 저장했습니다. 최신 내용을 불러온 뒤 다시 저장하세요.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '최신 불러오기' })).toBeInTheDocument();
  });

  it('상태 잠김은 「최신 불러오기」 없는 배너로 낸다', async () => {
    const { user } = renderDraftHeader([
      headerSaveRoute(() =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'screen',
                code: 'STATE_LOCKED',
                message: '확정된 Rev는 수정할 수 없습니다.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    ]);

    await user.type(await screen.findByLabelText('Routing 코드'), '-B');
    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('지금은 저장할 수 없는 상태입니다')).toBeInTheDocument();
    expect(screen.getByText('확정된 Rev는 수정할 수 없습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '최신 불러오기' })).not.toBeInTheDocument();
  });

  it('화면이 아는 필드의 400 오류는 그 입력칸 옆에 낸다', async () => {
    const { user } = renderDraftHeader([
      headerSaveRoute(() =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'routingCode',
                code: 'UNIQUE_VIOLATION',
                message: '이미 사용 중인 코드입니다.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    ]);

    await user.type(await screen.findByLabelText('Routing 코드'), '-B');
    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('이미 사용 중인 코드입니다.')).toBeInTheDocument();
  });

  it('화면이 모르는 필드의 400 오류는 배너로 올린다', async () => {
    const { user } = renderDraftHeader([
      headerSaveRoute(() =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'unknownColumn',
                code: 'STANDARD',
                message: '알 수 없는 항목이 거부됐습니다.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    ]);

    await user.type(await screen.findByLabelText('Routing 코드'), '-B');
    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('알 수 없는 항목이 거부됐습니다.')).toBeInTheDocument();
  });

  it('저장에 성공하면 고친 것이 없는 상태로 돌아간다', async () => {
    const { user } = renderDraftHeader([
      headerSaveRoute(() => jsonResponse({ ...routingFixtures[0], routingCode: 'STANDARD-B' })),
    ]);

    await user.type(await screen.findByLabelText('Routing 코드'), '-B');
    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));

    await screen.findByText('저장했습니다');
    expect(within(actionsRegion()).getByRole('button', { name: '저장' })).toBeDisabled();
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

  it('서버가 순서 값 10·20을 줘도 표시 번호는 1·2다', async () => {
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(),
        operationListRoute(),
        processListRoute(),
      ],
      '?item=5001&rev=7003',
    );

    await screen.findByText('1차 사출');

    const operations = screen.getByRole('region', { name: '공정 라인' });
    const rows = within(operations).getAllByRole('row').slice(1);
    expect(within(rows[0] as HTMLElement).getByText('1')).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByText('2')).toBeInTheDocument();
    expect(within(operations).queryByText('10')).not.toBeInTheDocument();
    expect(within(operations).queryByText('20')).not.toBeInTheDocument();
  });

  it('공정 id를 「공정명 (공정코드)」로 옮겨 보인다', async () => {
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(),
        operationListRoute(),
        processListRoute(),
      ],
      '?item=5001&rev=7003',
    );

    const operations = await screen.findByRole('region', { name: '공정 라인' });
    expect(await within(operations).findByText('사출 (OP-INJ)')).toBeInTheDocument();
    expect(within(operations).getByText('조립 (OP-ASM)')).toBeInTheDocument();
  });

  it('미사용 공정은 「[미사용] 공정명 (공정코드)」로, 괄호는 코드에만 쓴다', async () => {
    const processes = processFixtures.map((process) =>
      process.processId === 9002 ? { ...process, isActive: false } : process,
    );
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(),
        operationListRoute(),
        processListRoute(processes),
      ],
      '?item=5001&rev=7003',
    );

    const operations = await screen.findByRole('region', { name: '공정 라인' });
    expect(await within(operations).findByText('[미사용] 조립 (OP-ASM)')).toBeInTheDocument();
    expect(within(operations).getByText('사출 (OP-INJ)')).toBeInTheDocument();
    expect(within(operations).queryByText(/\(미사용\)/)).not.toBeInTheDocument();
  });

  it('공정 선택 목록이 실패하면 원시 id 대신 실패 상태를 보인다', async () => {
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(),
        operationListRoute(),
        {
          match: (request) => isGet(request, '/mdm/processes'),
          respond: () => jsonResponse({ message: '공정 선택 목록 실패' }, { status: 500 }),
        },
      ],
      '?item=5001&rev=7003',
    );

    const operations = await screen.findByRole('region', { name: '공정 라인' });
    expect(
      await within(operations).findAllByText(messages.common.reference.failed),
    ).not.toHaveLength(0);
    expect(within(operations).queryByText('9001')).not.toBeInTheDocument();
  });

  it('라인이 0건이면 빈 상태를 낸다', async () => {
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(),
        operationListRoute(7003, []),
        processListRoute(),
      ],
      '?item=5001&rev=7003',
    );

    expect(await screen.findByText('등록된 공정이 없습니다')).toBeInTheDocument();
  });

  it('라인 조회에 실패하면 표 대신 오류 배너가 나온다', async () => {
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(),
        {
          match: (request) => isGet(request, '/planning/routings/7003/operations'),
          respond: () => jsonResponse({ message: '공정을 불러오지 못했습니다.' }, { status: 500 }),
        },
        processListRoute(),
      ],
      '?item=5001&rev=7003',
    );

    expect(await screen.findByText('공정을 불러오지 못했습니다.')).toBeInTheDocument();
    expect(screen.queryByText('등록된 공정이 없습니다')).not.toBeInTheDocument();
  });

  it('공정 선택 목록이 잘리면 그 사실을 표 위에 낸다', async () => {
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(),
        operationListRoute(),
        processListRoute(processFixtures, 120),
      ],
      '?item=5001&rev=7003',
    );

    expect(
      await screen.findByText(
        '선택 목록이 일부만 표시됩니다. 찾는 값이 없으면 담당자에게 알려 주세요.',
      ),
    ).toBeInTheDocument();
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

  it('저장에 성공하면 표를 응답 목록으로 다시 세운다', async () => {
    const { user } = renderDraftOperations([
      operationSaveRoute(() =>
        jsonResponse({
          items: [
            { ...routingOperationFixtures[1], operationSeq: 30 },
            { ...routingOperationFixtures[0], operationSeq: 40 },
          ],
        }),
      ),
    ]);
    await screen.findByText('1차 사출');

    await user.click(
      within(operationRows()[0] as HTMLElement).getByRole('button', { name: '아래로 이동' }),
    );
    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));
    await screen.findByText('저장했습니다');

    expect(operationNames()).toEqual(['2차 조립', '1차 사출']);
    const region = operationsRegion();
    expect(within(region).queryByText('30')).not.toBeInTheDocument();
    expect(within(region).queryByText('40')).not.toBeInTheDocument();
    expect(within(operationRows()[0] as HTMLElement).getByText('1')).toBeInTheDocument();
  });

  it('저장에 실패하면 배너로 알리고 바꾼 순서를 잃지 않는다', async () => {
    const { user } = renderDraftOperations([
      operationSaveRoute(() =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'operationSeq',
                code: 'STANDARD',
                message: '순서가 겹칩니다.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    ]);
    await screen.findByText('1차 사출');

    await user.click(
      within(operationRows()[0] as HTMLElement).getByRole('button', { name: '아래로 이동' }),
    );
    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('순서가 겹칩니다.')).toBeInTheDocument();
    expect(operationNames()).toEqual(['2차 조립', '1차 사출']);
  });

  it('상태 잠김은 「최신 불러오기」 없는 배너로 낸다', async () => {
    const { user } = renderDraftOperations([
      operationSaveRoute(() =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'screen',
                code: 'STATE_LOCKED',
                message: '확정된 Rev는 수정할 수 없습니다.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    ]);
    await screen.findByText('1차 사출');

    await user.click(
      within(operationRows()[0] as HTMLElement).getByRole('button', { name: '아래로 이동' }),
    );
    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));

    expect(await screen.findByText('지금은 저장할 수 없는 상태입니다')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '최신 불러오기' })).not.toBeInTheDocument();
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

  it('품목 PQC 검사 기준이 없으면 PQC 대상이 아니라고 보이고 「검사 기준 등록」으로 등록 창을 연다', async () => {
    const { router, user } = renderDraftOperations([
      {
        match: (request) => isGet(request, '/quality/inspection-plans'),
        respond: () => jsonResponse(listBody([])),
      },
    ]);

    expect(await screen.findByText('검사 기준 미지정')).toBeInTheDocument();
    await user.click(within(headerRegion()).getByRole('button', { name: '검사 기준 등록' }));
    expect(router?.state.location.pathname).toBe('/master-data/inspection-standard');
    expect(router?.state.location.search).toBe('?new=PQC&newItem=5001');
  });

  it('새 행은 식별자 없이 저장 본문에 실린다', async () => {
    const { requests, user } = renderDraftOperations([operationSaveRoute()]);
    await screen.findByText('1차 사출');

    await user.click(within(operationsRegion()).getByRole('button', { name: '공정 추가' }));
    await user.type(await screen.findByLabelText('공정명'), '3차 검사');
    await user.click(screen.getByRole('combobox', { name: '공정' }));
    await user.click(await screen.findByRole('option', { name: '조립 (OP-ASM)' }));
    await user.click(screen.getByRole('button', { name: '확인' }));

    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));
    await screen.findByText('저장했습니다');

    const operations = savedOperations(savePuts(requests)[0]);
    expect(operations).toHaveLength(3);
    expect(operations[2]?.operationName).toBe('3차 검사');
    expect('routingOperationId' in (operations[2] ?? {})).toBe(false);
  });

  it('편집 창의 검증에 걸리면 표에 반영되지 않는다', async () => {
    const { user } = renderDraftOperations([operationSaveRoute()]);
    await screen.findByText('1차 사출');

    await user.click(within(operationsRegion()).getByRole('button', { name: '공정 추가' }));
    await user.click(await screen.findByRole('button', { name: '확인' }));

    expect(await screen.findAllByText('필수 입력 항목입니다.')).toHaveLength(2);
    expect(operationNames()).toEqual(['1차 사출', '2차 조립']);
  });

  it('표준 수율이 100% 를 넘으면 표에 반영되지 않는다', async () => {
    const { user } = renderDraftOperations([operationSaveRoute()]);
    await screen.findByText('1차 사출');

    await user.click(
      within(operationRows()[0] as HTMLElement).getByRole('button', { name: '1번 공정 수정' }),
    );

    const rate = await screen.findByLabelText('표준 수율(%)');
    expect(rate).toHaveValue(98);
    fireEvent.change(rate, { target: { value: '120' } });
    await user.click(screen.getByRole('button', { name: '확인' }));

    expect(await screen.findByText('표준 수율은 0~100 사이로 입력해 주세요.')).toBeInTheDocument();
    expect(within(operationRows()[0] as HTMLElement).getByText('98%')).toBeInTheDocument();
  });

  it('행을 수정하면 자리를 지킨 채 값만 바뀐다', async () => {
    const { user } = renderDraftOperations([operationSaveRoute()]);
    await screen.findByText('1차 사출');

    await user.click(
      within(operationRows()[0] as HTMLElement).getByRole('button', { name: '1번 공정 수정' }),
    );
    await user.type(await screen.findByLabelText('공정명'), '(개정)');
    await user.click(screen.getByRole('button', { name: '확인' }));

    expect(operationNames()).toEqual(['1차 사출(개정)', '2차 조립']);
  });

  it('행을 지우면 표에서 사라지고 저장 요청은 나가지 않는다', async () => {
    const { requests, user } = renderDraftOperations([operationSaveRoute()]);
    await screen.findByText('1차 사출');

    await user.click(await removeOperationButton(1));

    expect(operationNames()).toEqual(['2차 조립']);
    expect(savePuts(requests)).toHaveLength(0);
  });

  it('취소를 누르면 서버에서 받은 목록으로 되돌아간다', async () => {
    const { user } = renderDraftOperations([operationSaveRoute()]);
    await screen.findByText('1차 사출');

    await user.click(await removeOperationButton(1));
    await user.click(within(actionsRegion()).getByRole('button', { name: '취소' }));

    expect(operationNames()).toEqual(['1차 사출', '2차 조립']);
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

  it('확정 Rev에서는 공정 추가 · 편집 칸 · 저장을 세우지 않고 공정 정보만 보인다', async () => {
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(routingFixtures[1]),
        operationListRoute(7002),
        processListRoute(),
      ],
      '?item=5001&rev=7002',
    );

    await screen.findByText('1차 사출');

    const region = operationsRegion();
    expect(within(region).queryByRole('button', { name: '공정 추가' })).toBeNull();
    expect(within(region).queryByRole('button', { name: /공정 수정$/ })).toBeNull();
    expect(within(actionsRegion()).queryByRole('button', { name: '저장' })).toBeNull();
    expect(within(region).queryByRole('button', { name: '위로 이동' })).not.toBeInTheDocument();
    expect(within(region).getByRole('button', { name: '공정 연결' })).toBeEnabled();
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

const stateLockedResponse = (message: string): Response =>
  jsonResponse({ errors: [{ scope: 'screen', code: 'STATE_LOCKED', message }] }, { status: 400 });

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

  it('작성중 Rev 하나뿐일 때 작성 취소하면 지운 Rev 를 다시 열지 않는다', async () => {
    const draftOnly = routingFixtures.filter((row) => row.routingId === 7003);
    let discarded = false;
    const { router, user } = renderScreen(
      [
        itemListRoute(),
        {
          match: (request) => isGet(request, '/planning/routings'),
          respond: () =>
            discarded ? new Promise<Response>(() => {}) : jsonResponse({ items: draftOnly }),
        },
        routingDetailRoute(),
        operationListRoute(),
        processListRoute(),
        dependencyListRoute(),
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
    await user.click(within(dialog).getByRole('button', { name: '작성 취소' }));

    expect(await screen.findByText('작성을 취소했습니다.')).toBeInTheDocument();
    await waitFor(() => expect(router?.state.location.search).not.toContain('rev='));
    await waitFor(() => expect(screen.queryByText('1차 사출')).not.toBeInTheDocument());
  });

  it('확정 Rev 에는 작성 취소 단추가 없다', async () => {
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(routingFixtures[1]),
        operationListRoute(7002),
        processListRoute(),
        dependencyListRoute(),
      ],
      '?item=5001&rev=7002',
    );
    await screen.findByText('1차 사출');

    expect(screen.queryByRole('button', { name: '작성 취소' })).toBeNull();
  });

  it('서버가 거절하면 창을 닫지 않고 그 사유를 보인다', async () => {
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(),
        operationListRoute(),
        processListRoute(),
        dependencyListRoute(),
        discardRoute(() =>
          stateLockedResponse(
            '이 Rev 를 쓰는 생산계획 · 작업지시 · BOM · 검사기준이 있어 취소할 수 없습니다.',
          ),
        ),
      ],
      '?item=5001&rev=7003',
    );
    const { user } = { user: userEvent.setup() };
    await screen.findByText('1차 사출');

    await user.click(screen.getByRole('button', { name: '작성 취소' }));
    const dialog = await screen.findByRole('dialog', { name: 'Rev 3 작성 취소' });
    await user.click(within(dialog).getByRole('button', { name: '작성 취소' }));

    expect(
      await within(dialog).findByText(
        '이 Rev 를 쓰는 생산계획 · 작업지시 · BOM · 검사기준이 있어 취소할 수 없습니다.',
      ),
    ).toBeInTheDocument();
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

  it('상태 잠김은 창을 닫지 않고 「최신 불러오기」 없는 배너로 낸다', async () => {
    const { user } = renderDraftOperations([
      transitionRoute('confirm', 7003, () =>
        stateLockedResponse('작성중 Rev가 아니라 확정할 수 없습니다.'),
      ),
    ]);
    await screen.findByText('1차 사출');

    await user.click(within(actionsRegion()).getByRole('button', { name: '확정' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '확정' }),
    );

    expect(await screen.findByText('작성중 Rev가 아니라 확정할 수 없습니다.')).toBeInTheDocument();
    expect(screen.getByText('지금은 저장할 수 없는 상태입니다')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '최신 불러오기' })).not.toBeInTheDocument();
  });

  it('라인이 0건이면 확정이 비활성이고 사유가 보인다', async () => {
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(),
        operationListRoute(7003, []),
        processListRoute(),
      ],
      '?item=5001&rev=7003',
    );

    await screen.findByText('등록된 공정이 없습니다');

    expect(within(actionsRegion()).getByRole('button', { name: '확정' })).toBeDisabled();
    expect(screen.getByText('공정을 1건 이상 등록해야 확정할 수 있습니다.')).toBeInTheDocument();
  });

  it('저장하지 않은 변경이 있으면 확정이 비활성이고 사유가 보인다', async () => {
    const { user } = renderDraftOperations([transitionRoute('confirm')]);
    await screen.findByText('1차 사출');

    await user.type(screen.getByLabelText('Routing 코드'), '-B');

    expect(within(actionsRegion()).getByRole('button', { name: '확정' })).toBeDisabled();
    expect(
      screen.getByText(
        '저장하지 않은 변경이 있어 확정할 수 없습니다. 먼저 저장하거나 취소해 주세요.',
      ),
    ).toBeInTheDocument();
  });

  it('작성중 Rev에서는 폐기 단추가 없다', async () => {
    renderDraftOperations([transitionRoute('obsolete')]);
    await screen.findByText('1차 사출');

    expect(within(actionsRegion()).queryByRole('button', { name: '폐기' })).not.toBeInTheDocument();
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

  it('폐기된 Rev 를 보고 있으면 신규 Rev 발행 단추가 없다', async () => {
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(routingFixtures[2]),
        operationListRoute(7001),
        processListRoute(),
        dependencyListRoute(),
      ],
      '?item=5001&rev=7001',
    );

    const card = await screen.findByRole('region', { name: '라우팅' });
    expect(await within(card).findByText('Rev 1 · 폐기')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: '신규 Rev 발행' })).toBeNull();
    expect(within(card).getByText('수정 불가')).toBeInTheDocument();
  });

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

  it('발행이 상태 잠김으로 거절되면 안내 상자 없이 개정을 다시 읽는다', async () => {
    const { requests, user } = renderConfirmedRevision([
      transitionRoute('new-revision', 7002, () =>
        stateLockedResponse('확정된 Rev에서만 신규 Rev를 발행할 수 있습니다.'),
      ),
    ]);
    await screen.findByText('1차 사출');
    const detailReads = () => requestsTo(requests, '/planning/routings/7002').length;
    const before = detailReads();

    await user.click(within(revisionRegion()).getByRole('button', { name: '신규 Rev 발행' }));

    await waitFor(() => expect(detailReads()).toBeGreaterThan(before));
    expect(screen.queryByText('지금은 저장할 수 없는 상태입니다')).toBeNull();
    expect(screen.queryByText('확정된 Rev에서만 신규 Rev를 발행할 수 있습니다.')).toBeNull();
  });

  it('작성중 개정을 보는 동안에는 신규 Rev 발행 단추가 없다', async () => {
    renderDraftOperations([transitionRoute('new-revision')]);
    await screen.findByText('1차 사출');

    expect(within(revisionRegion()).queryByRole('button', { name: '신규 Rev 발행' })).toBeNull();
  });

  it('Rev가 0건이면 등록 액션이 보이고 누르면 빈 등록 폼이 열린다', async () => {
    const { user } = renderScreen(
      [itemListRoute(), revisionListRoute([]), processListRoute()],
      '?item=5001',
    );

    await user.click(await screen.findByRole('button', { name: 'Routing 등록' }));

    expect(await screen.findByLabelText('Routing 코드')).toHaveValue('');
    expect(screen.queryByLabelText('유효시작')).not.toBeInTheDocument();
    expect(screen.queryByText('Rev 1')).not.toBeInTheDocument();
    expect(screen.queryByText('작성중')).not.toBeInTheDocument();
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

  it('등록 폼에서 취소하면 폼이 닫힌다', async () => {
    const { user } = renderScreen(
      [itemListRoute(), revisionListRoute([]), processListRoute(), createRoutingRoute()],
      '?item=5001',
    );

    await user.click(await screen.findByRole('button', { name: 'Routing 등록' }));
    await user.type(await screen.findByLabelText('Routing 코드'), 'STANDARD');
    await user.click(within(headerRegion()).getByRole('button', { name: '취소' }));

    expect(screen.queryByLabelText('Routing 코드')).not.toBeInTheDocument();
  });

  it('등록 폼에서는 확정 · 폐기 단추를 세우지 않는다', async () => {
    const { user } = renderScreen(
      [itemListRoute(), revisionListRoute([]), processListRoute()],
      '?item=5001',
    );

    await user.click(await screen.findByRole('button', { name: 'Routing 등록' }));

    const header = headerRegion();
    expect(within(header).queryByRole('button', { name: '확정' })).toBeNull();
    expect(within(header).queryByRole('button', { name: '폐기' })).toBeNull();
    expect(within(header).getByRole('button', { name: 'Routing 등록' })).toBeInTheDocument();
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

  it('저장하지 않은 채 닫으려 하면 묻고, 계속 편집하면 남긴다', async () => {
    const { user } = renderDraftOperations([dependencyListRoute(), dependencyTypesRoute]);

    const dialog = await openDependencies(user);
    await user.click(await within(dialog).findByRole('button', { name: '연결 추가' }));
    await user.click(within(dialog).getByRole('button', { name: '취소' }));

    const confirm = await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' });
    await user.click(within(confirm).getByRole('button', { name: '계속 편집' }));
    expect(within(dialog).getByRole('combobox', { name: '1행 선행 공정' })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: '저장되지 않은 변경 사항' })).getByRole(
        'button',
        { name: '저장하지 않고 나가기' },
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('그사이 확정돼 거부되면 무엇이 일어났고 무엇을 할지 말하고 읽기 전용으로 돌린다', async () => {
    let locked = false;
    const { user } = renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        {
          match: (request) => isGet(request, '/planning/routings/7003'),
          respond: () =>
            jsonResponse(
              {
                routing: { ...routingFixtures[0]!, statusCode: locked ? 'CONFIRMED' : 'DRAFT' },
                editability: DEFAULT_EDITABILITY,
              },
              { headers: { ETag: '"7"' } },
            ),
        },
        operationListRoute(),
        processListRoute(),
        dependencyListRoute(),
        dependencyTypesRoute,
        {
          match: (request) =>
            request.method === 'PUT' && new URL(request.url).pathname === DEPENDENCIES_PATH,
          respond: () => {
            locked = true;
            return stateLockedResponse('작성중 Routing 만 선후행을 바꿀 수 있습니다.');
          },
        },
      ],
      '?item=5001&rev=7003',
    );

    const dialog = await openDependencies(user);
    await user.click(await within(dialog).findByRole('button', { name: '연결 추가' }));
    await user.click(within(dialog).getByRole('combobox', { name: '1행 선행 공정' }));
    await user.click(await screen.findByRole('option', { name: '1. 1차 사출' }));
    await user.click(within(dialog).getByRole('combobox', { name: '1행 후행 공정' }));
    await user.click(await screen.findByRole('option', { name: '2. 2차 조립' }));
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    expect(
      await within(dialog).findByText(
        '확정된 Rev라 선후행 관계를 수정할 수 없습니다. 수정하려면 신규 Rev를 발행해 주세요.',
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).queryByRole('combobox')).toBeNull());
    expect(within(dialog).getByText('등록된 공정 연결이 없습니다.')).toBeInTheDocument();
  });

  it('확정 Rev 에서는 관계를 읽기 전용으로 보이고 닫기 단추 하나만 둔다', async () => {
    const { user } = renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(routingFixtures[1]),
        operationListRoute(7002),
        processListRoute(),
        dependencyListRoute([savedFs], '/planning/routings/7002/operation-dependencies'),
        dependencyTypesRoute,
      ],
      '?item=5001&rev=7002',
    );

    const dialog = await openDependencies(user);

    expect(await within(dialog).findByText('1. 1차 사출')).toBeInTheDocument();
    expect(within(dialog).getByText('선행 완료 후 착수')).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox')).toBeNull();
    expect(within(dialog).queryByRole('button', { name: '연결 추가' })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: '저장' })).toBeNull();
    expect(within(dialog).getByRole('button', { name: '닫기' })).toBeInTheDocument();
    expect(within(dialog).getAllByRole('button')).toHaveLength(1);
  });

  it('저장하지 않은 공정 라인이 있으면 선후행 설정을 막고 할 일을 말한다', async () => {
    const { user } = renderDraftOperations();

    await screen.findByText('1차 사출');
    await user.click(await removeOperationButton(2));

    expect(within(operationsRegion()).getByRole('button', { name: '공정 연결' })).toBeDisabled();
    expect(
      within(operationsRegion()).getByText(
        '저장하지 않은 공정 라인이 있어 공정 연결을 할 수 없습니다. 먼저 공정을 저장하거나 취소해 주세요.',
      ),
    ).toBeInTheDocument();
  });

  it('저장된 공정이 2건보다 적으면 선후행 설정을 막는다', async () => {
    renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(),
        operationListRoute(7003, routingOperationFixtures.slice(0, 1)),
        processListRoute(),
      ],
      '?item=5001&rev=7003',
    );

    await screen.findByText('1차 사출');
    expect(
      await within(operationsRegion()).findByText('공정 2개 이상 등록 시 사용 가능'),
    ).toBeInTheDocument();
    const dependencies = within(operationsRegion()).getByRole('button', { name: '공정 연결' });
    expect(dependencies).toBeDisabled();
    expect(dependencies).toHaveAccessibleDescription(
      '공정을 2개 이상 등록하면 공정 연결을 사용할 수 있습니다.',
    );
    expect(
      within(operationsRegion()).getByText(
        '공정을 2개 이상 등록하면 공정 연결을 사용할 수 있습니다.',
      ),
    ).toHaveClass('visually-hidden');
  });
});

describe('RoutingScreen — 선후행이 걸린 공정 삭제와 서버 거부', () => {
  it('선후행이 걸린 공정은 삭제 아이콘을 막고 어떤 관계인지·어디서 풀지 말한다', async () => {
    renderDraftOperations([dependencyListRoute([savedFs])]);

    await screen.findByText('1차 사출');
    const reason =
      '이 공정에 선후행 관계가 있습니다(1. 1차 사출 → 2. 2차 조립). 공정 연결에서 관계를 먼저 삭제한 뒤 공정을 삭제해 주세요.';
    await waitFor(() =>
      expect(
        within(operationsRegion()).getByRole('button', { name: '1번 공정 삭제' }),
      ).toBeDisabled(),
    );
    expect(
      within(operationsRegion()).getByRole('button', { name: '2번 공정 삭제' }),
    ).toBeDisabled();
    expect(
      within(operationsRegion()).getByRole('button', { name: '1번 공정 삭제' }),
    ).toHaveAccessibleDescription(reason);
    expect(within(operationsRegion()).getByRole('button', { name: '1번 공정 수정' })).toBeEnabled();
  });

  it.each([
    [
      '받는 중',
      (): Promise<Response> => new Promise<Response>(() => undefined),
      '선후행 관계를 확인하는 중입니다. 잠시 후 다시 시도해 주세요.',
    ],
    [
      '실패',
      async (): Promise<Response> => jsonResponse({ message: '합성 실패' }, { status: 500 }),
      '선후행 관계를 불러오지 못해 삭제할 수 있는지 확인할 수 없습니다. 새로고침한 뒤 다시 시도해 주세요.',
    ],
  ])('선후행 목록이 %s이면 삭제도 막고 그 까닭을 말한다', async (_case, respond, reason) => {
    renderDraftOperations([{ match: (request) => isGet(request, DEPENDENCIES_PATH), respond }]);

    await screen.findByText('1차 사출');
    const button = within(operationsRegion()).getByRole('button', { name: '1번 공정 삭제' });
    await waitFor(() => expect(button).toHaveAccessibleDescription(reason));
    expect(button).toBeDisabled();
  });

  it('관계가 가리키는 공정이 표에 없으면 내부 번호 대신 「알 수 없는 공정」이라 말한다', async () => {
    renderDraftOperations([dependencyListRoute([{ ...savedFs, successorOperationId: 9999 }])]);

    await screen.findByText('1차 사출');
    await waitFor(() =>
      expect(
        within(operationsRegion()).getByRole('button', { name: '1번 공정 삭제' }),
      ).toHaveAccessibleDescription(
        '이 공정에 선후행 관계가 있습니다(1. 1차 사출 → 알 수 없는 공정). 공정 연결에서 관계를 먼저 삭제한 뒤 공정을 삭제해 주세요.',
      ),
    );
  });

  it('관계 유형 목록을 받는 동안에는 선후행 저장을 막는다', async () => {
    const { user } = renderDraftOperations([
      {
        match: (request) => isGet(request, '/mdm/code-values'),
        respond: () => new Promise<Response>(() => undefined),
      },
    ]);

    const dialog = await openDependencies(user);

    expect(within(dialog).getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('서버가 공정 삭제를 거부하면 서버 문구를 띠로 보인다', async () => {
    const { user } = renderDraftOperations([
      dependencyListRoute(),
      operationSaveRoute(() =>
        stateLockedResponse('선후행이 걸린 공정은 뺄 수 없습니다. 선후행을 먼저 정리하세요.'),
      ),
    ]);

    await screen.findByText('1차 사출');
    await user.click(await removeOperationButton(2));
    await user.click(within(actionsRegion()).getByRole('button', { name: '저장' }));

    expect(
      await within(operationsRegion()).findByText(
        '선후행이 걸린 공정은 뺄 수 없습니다. 선후행을 먼저 정리하세요.',
      ),
    ).toBeInTheDocument();
  });

  it('선후행 저장에서 서버가 짚은 줄 오류는 그 줄에, 화면 전체 오류는 띠로 낸다', async () => {
    let attempt = 0;
    const { user } = renderDraftOperations([
      dependencyListRoute(),
      dependencyTypesRoute,
      {
        match: (request) =>
          request.method === 'PUT' && new URL(request.url).pathname === DEPENDENCIES_PATH,
        respond: () => {
          attempt += 1;
          return jsonResponse(
            {
              errors:
                attempt === 1
                  ? [
                      {
                        scope: 'field',
                        field: 'dependencies[0].successorOperationId',
                        code: 'INVALID',
                        message: '이 Routing 의 공정이 아닙니다.',
                      },
                    ]
                  : [
                      {
                        scope: 'screen',
                        code: 'INVALID',
                        message: '공정 선후행에 순환이 생깁니다.',
                      },
                    ],
            },
            { status: 400 },
          );
        },
      },
    ]);

    const dialog = await openDependencies(user);
    await user.click(await within(dialog).findByRole('button', { name: '연결 추가' }));
    await user.click(within(dialog).getByRole('combobox', { name: '1행 선행 공정' }));
    await user.click(await screen.findByRole('option', { name: '1. 1차 사출' }));
    await user.click(within(dialog).getByRole('combobox', { name: '1행 후행 공정' }));
    await user.click(await screen.findByRole('option', { name: '2. 2차 조립' }));
    await user.click(within(dialog).getByRole('button', { name: '저장' }));

    const rowError = await within(dialog).findByText('이 Routing 의 공정이 아닙니다.');
    expect(within(dialog).getByRole('combobox', { name: '1행 선행 공정' })).toHaveAttribute(
      'aria-describedby',
      rowError.id,
    );

    await user.click(within(dialog).getByRole('button', { name: '저장' }));
    expect(await within(dialog).findByText('공정 선후행에 순환이 생깁니다.')).toBeInTheDocument();
    expect(within(dialog).queryByText('이 Routing 의 공정이 아닙니다.')).toBeNull();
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

  it('뒤로가기로 앞 Rev 로 돌아가도 저장하지 않은 편집이 있으면 묻는다', async () => {
    const { user, router } = renderScreen(
      [itemListRoute(), revisionListRoute(), routingDetailRoute()],
      '?item=5001&rev=7002',
    );
    if (router === null) throw new Error('데이터 라우터가 없습니다');

    await screen.findByRole('tab', { name: '설정' });
    await act(async () => {
      await router.navigate('?item=5001&rev=7003');
    });
    await user.type(await screen.findByLabelText('Routing 코드'), '-X');

    await act(async () => {
      await router.navigate(-1);
    });

    const dialog = await screen.findByRole('dialog', { name: discard.title });
    await user.click(within(dialog).getByRole('button', { name: discard.keep }));
    expect(router?.state.location.search).toContain('rev=7003');
    expect(screen.getByLabelText('Routing 코드')).toHaveValue('STANDARD-X');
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

  it('같은 품목을 다시 누르면 저장하지 않은 편집을 먼저 묻고, 머물면 그 뒤 뒤로가기도 여전히 묻는다', async () => {
    const { user, router } = renderScreen(
      [itemListRoute(), revisionListRoute(), routingDetailRoute()],
      '?item=5001&rev=7002',
    );
    if (router === null) throw new Error('데이터 라우터가 없습니다');

    await screen.findByRole('tab', { name: '설정' });
    await act(async () => {
      await router.navigate('?item=5001&rev=7003');
    });
    await user.type(await screen.findByLabelText('Routing 코드'), '-X');
    await user.click(screen.getByRole('button', { name: 'ITM-001' }));
    const asked = await screen.findByRole('dialog', { name: discard.title });
    await user.click(within(asked).getByRole('button', { name: discard.keep }));
    expect(screen.queryByRole('dialog', { name: discard.title })).toBeNull();
    expect(router?.state.location.search).toContain('item=5001');

    await act(async () => {
      await router.navigate(-1);
    });
    expect(await screen.findByRole('dialog', { name: discard.title })).toBeInTheDocument();
  });

  it('고친 것이 없으면 묻지 않고 옮긴다', async () => {
    const { user, router } = renderScreen(
      [itemListRoute(), revisionListRoute(), routingDetailRoute()],
      '?item=5001&rev=7003',
    );
    if (router === null) throw new Error('데이터 라우터가 없습니다');

    await screen.findByLabelText('Routing 코드');
    await act(async () => {
      await router.navigate('?item=5001&rev=7002');
    });

    expect(screen.queryByRole('dialog', { name: discard.title })).toBeNull();
    await openHistory(user);
    expect(screen.getByRole('button', { name: 'Rev 2 상세 보기' })).toHaveAttribute(
      'aria-current',
      'true',
    );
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
  it('Rev 비교를 누르면 앞 판과 지금 판의 공정 구성을 견주는 창이 열린다', async () => {
    const { user } = renderScreen(
      [
        itemListRoute(),
        revisionListRoute(),
        routingDetailRoute(),
        operationListRoute(7003),
        operationListRoute(7002, routingOperationFixtures.slice(0, 1)),
        processListRoute(),
      ],
      '?item=5001&rev=7003',
    );

    await screen.findByText('1차 사출');
    await user.click(within(actionsRegion()).getByRole('button', { name: 'Rev 비교' }));

    const dialog = await screen.findByRole('dialog', { name: 'Rev 비교' });
    const operations = await within(dialog).findByRole('region', { name: '공정 구성 비교' });
    expect(await within(operations).findByText(/^2차 조립/)).toBeInTheDocument();
    expect(within(operations).getAllByText('추가').length).toBeGreaterThan(0);
    expect(within(operations).getByRole('columnheader', { name: 'Rev 2' })).toBeInTheDocument();
    expect(within(operations).getByRole('columnheader', { name: 'Rev 3' })).toBeInTheDocument();
  });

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

  it('변경 이력은 최신이 위로 시작하고, 일시 머리를 누르면 오래된 것이 위로 온다', async () => {
    const event = (auditEventId: number, occurredAt: string, routingCode: string) => ({
      auditEventId,
      occurredAt,
      targetTypeCode: 'ROUTING',
      targetId: 7003,
      eventTypeCode: 'UPDATE',
      beforeValue: { routingCode: 'A' },
      afterValue: { routingCode },
      performedBy: null,
    });
    const { user } = renderScreen(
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
                event(1, '2026-11-04T01:00:00.000Z', 'OLD'),
                event(2, '2026-11-05T01:00:00.000Z', 'NEW'),
              ],
              page: { page: 1, size: 100, total: 2 },
            }),
        },
      ],
      '?item=5001&rev=7003',
    );

    await screen.findByText('1차 사출');
    await user.click(within(actionsRegion()).getByRole('button', { name: '변경 이력' }));
    const dialog = await screen.findByRole('dialog', { name: /변경 이력/ });
    await within(dialog).findByText('NEW');

    const order = () =>
      within(dialog)
        .getAllByRole('row')
        .slice(1)
        .map((row) => (row.textContent?.includes('NEW') === true ? 'NEW' : 'OLD'));
    expect(order()).toEqual(['NEW', 'OLD']);

    await user.click(within(dialog).getByRole('button', { name: /일시/ }));
    expect(order()).toEqual(['OLD', 'NEW']);
  });
});
