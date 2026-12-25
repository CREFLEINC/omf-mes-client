import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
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
import { pickDate } from '../../test/date-picker';
import { messageRowFixtures } from './fixtures';
import { IntegrationSyncScreen } from './screen';

const clearDate = async (
  user: ReturnType<typeof userEvent.setup>,
  trigger: HTMLElement,
): Promise<void> => {
  await user.click(trigger);
  await user.click(screen.getByRole('button', { name: '지우기' }));
};

const ROUTE = '/master-data/integration-sync';
const LIST_PATH = '/integration/messages';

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

const listBody = (
  items: unknown[],
  page: Partial<{ page: number; size: number; total: number }> = {},
) => ({
  items,
  page: { page: 1, size: 50, total: items.length, ...page },
});

const listRoute = (
  items: unknown[] = messageRowFixtures,
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: () => jsonResponse(listBody(items, page)),
});

const failingListRoute = (status: number, body: unknown = { message: '' }): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: () => jsonResponse(body, { status }),
});

const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

const fallbackDetailRoute: StubRoute = {
  match: (request) =>
    request.method === 'GET' &&
    /^\/integration\/messages\/\d+$/.test(new URL(request.url).pathname),
  respond: (request) => {
    const id = Number(new URL(request.url).pathname.split('/').pop());
    return jsonResponse(
      messageRowFixtures.find((row) => row.integrationMessageId === id) ?? messageRowFixtures[0],
    );
  },
};

const rowRetryButton = async (_user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> =>
  screen.findByRole('button', { name: 'IF-SAMPLE-A SAMPLE-KEY-0001 재처리' });

const renderScreen = (
  routes: StubRoute[],
  search = '',
): { requests: RecordedRequest[]; user: ReturnType<typeof userEvent.setup> } => {
  const { fetch, requests } = createRecordingFetch([...routes, fallbackDetailRoute]);

  renderWithProviders(
    <>
      <IntegrationSyncScreen />
      <LocationProbe />
    </>,
    { fetch, route: `${ROUTE}${search}` },
  );

  return { requests, user: userEvent.setup() };
};

const isDirectionCount = (request: RecordedRequest): boolean =>
  request.url.searchParams.get('size') === '1';

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname && !isDirectionCount(request));

const NARROWING_KEYS = ['statusCode', 'interfaceCode', 'directionCode', 'retryCountMin', 'page'];

const isNarrowed = (request: RecordedRequest): boolean =>
  NARROWING_KEYS.some((key) => request.url.searchParams.has(key));

const narrowedRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, LIST_PATH).filter(isNarrowed);

const plainRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, LIST_PATH).filter((request) => !isNarrowed(request));

const messageList = () => within(screen.getByRole('region', { name: '연동 이력 목록' }));
const detailPane = () => within(screen.getByRole('region', { name: '연동 이력 상세' }));

const currentLocation = (): string => screen.getByTestId('location').textContent ?? '';

const todayText = (): string => {
  const today = new Date();
  const pad = (value: number): string => String(value).padStart(2, '0');

  return `${String(today.getFullYear())}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

describe('IntegrationSyncScreen — 기간 필수 조회', () => {
  it('화면에 들어오면 기본 기간이 주소에 채워지고 목록을 조회한다', async () => {
    const { requests } = renderScreen([listRoute()]);

    expect(await screen.findByText('SAMPLE-KEY-0001')).toBeInTheDocument();

    const location = currentLocation();
    expect(location).toContain(`to=${todayText()}`);
    expect(new URLSearchParams(location.split('?')[1]).get('from')).toMatch(DATE_PATTERN);
    expect(requestsTo(requests, LIST_PATH)).toHaveLength(1);
  });

  it('요청 기간이 초와 시간대까지 갖춘 형식으로 실린다 — 날짜만 보내면 서버가 거부한다', async () => {
    const { requests } = renderScreen([listRoute()], '?from=2026-08-01&to=2026-08-06');
    await screen.findByText('SAMPLE-KEY-0001');

    const first = requestsTo(requests, LIST_PATH)[0];
    expect(first?.url.searchParams.get('createdFrom')).toMatch(
      /^2026-08-01T00:00:00[+-]\d{2}:\d{2}$/,
    );
    expect(first?.url.searchParams.get('createdTo')).toMatch(
      /^2026-08-06T23:59:59[+-]\d{2}:\d{2}$/,
    );
  });

  it('주소에 있던 기간이 첫 조회에 그대로 실린다 — 새로고침·공유가 같은 결과를 낸다', async () => {
    const { requests } = renderScreen([listRoute()], '?from=2026-07-01&to=2026-07-31');
    await screen.findByText('SAMPLE-KEY-0001');

    expect(requestsTo(requests, LIST_PATH)).toHaveLength(1);
    expect(requestsTo(requests, LIST_PATH)[0]?.url.searchParams.get('createdFrom')).toContain(
      '2026-07-01',
    );
  });

  it('조회를 누르면 고친 기간이 주소와 요청에 함께 실린다', async () => {
    const { requests, user } = renderScreen([listRoute()], '?from=2026-08-01&to=2026-08-06');
    await screen.findByText('SAMPLE-KEY-0001');

    await pickDate(user, screen.getByLabelText('연동 시작일'), '2026-07-20');
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(currentLocation()).toContain('from=2026-07-20');
    expect(requestsTo(requests, LIST_PATH).at(-1)?.url.searchParams.get('createdFrom')).toContain(
      '2026-07-20',
    );
  });

  it('기간을 비우면 조회 버튼이 잠기고 사유가 보이며 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen([listRoute()], '?from=2026-08-01&to=2026-08-06');
    await screen.findByText('SAMPLE-KEY-0001');

    await clearDate(user, screen.getByLabelText('연동 시작일'));

    const searchButton = screen.getByRole('button', { name: '조회' });
    expect(searchButton).toBeDisabled();

    const reasonId = searchButton.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(reasonId)).toHaveTextContent(
      '연동 시작일과 연동 종료일을 모두 선택해 주세요.',
    );
    expect(requestsTo(requests, LIST_PATH)).toHaveLength(1);
  });

  it('주소의 기간이 비어 있으면 조회하지 않고 기간을 고르라고 안내한다', async () => {
    const { requests } = renderScreen([listRoute()], '?from=&to=');

    expect(await screen.findByText('연동일을 선택한 뒤 조회해 주세요')).toBeInTheDocument();
    expect(requestsTo(requests, LIST_PATH)).toHaveLength(0);
  });
});

describe('IntegrationSyncScreen — 목록 표시', () => {
  it('선택 열과 일곱 열, 응답 건수만큼의 행이 나온다', async () => {
    renderScreen([listRoute()]);

    expect(await screen.findByText('SAMPLE-KEY-0001')).toBeInTheDocument();

    const table = messageList().getByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));

    expect(headers).toEqual([
      '',
      '송수신 구분',
      '연동 항목',
      '문서 번호',
      '상태',
      '재시도 횟수',
      '연동일시',
      '묶음 날짜',
      '재처리',
    ]);
    expect(within(table).getAllByRole('row')).toHaveLength(messageRowFixtures.length + 1);
  });
});

describe('IntegrationSyncScreen — 빈 상태와 실패', () => {
  it('다시 시도를 누르면 목록 요청이 한 번 더 나간다', async () => {
    const { requests, user } = renderScreen([failingListRoute(500)]);

    await user.click(await screen.findByRole('button', { name: '다시 시도' }));

    expect(requestsTo(requests, LIST_PATH).length).toBeGreaterThan(1);
  });
});

describe('IntegrationSyncScreen — 조건으로 좁히기', () => {
  const PERIOD = '?from=2026-08-01&to=2026-08-06';

  it('고른 조건이 요청 쿼리와 주소에 함께 실린다', async () => {
    const { requests, user } = renderScreen([listRoute()], PERIOD);
    await screen.findByText('SAMPLE-KEY-0001');

    await user.click(screen.getByRole('combobox', { name: '상태 선택' }));
    await user.click(screen.getByRole('option', { name: 'ERROR' }));
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await user.type(screen.getByLabelText('최소 재시도 횟수'), '2');
    await user.click(screen.getByRole('button', { name: '조회' }));

    const last = narrowedRequests(requests).at(-1);
    expect(last?.url.searchParams.get('statusCode')).toBe('ERROR');
    expect(last?.url.searchParams.get('retryCountMin')).toBe('2');
    expect(currentLocation()).toContain('status=ERROR');
    expect(currentLocation()).toContain('retryMin=2');
  });

  it('걸리지 않은 조건은 요청에 키 자체를 싣지 않는다', async () => {
    const { requests } = renderScreen([listRoute()], PERIOD);
    await screen.findByText('SAMPLE-KEY-0001');

    const first = requestsTo(requests, LIST_PATH)[0];
    for (const key of NARROWING_KEYS) {
      expect(first?.url.searchParams.has(key)).toBe(false);
    }
  });

  it('주소에 있던 조건이 첫 조회에 그대로 실린다', async () => {
    const { requests } = renderScreen([listRoute()], `${PERIOD}&status=FAILED&dir=OUTBOUND`);
    await screen.findByText('SAMPLE-KEY-0001');

    const listRequest = narrowedRequests(requests)[0];
    expect(listRequest?.url.searchParams.get('statusCode')).toBe('FAILED');
    expect(listRequest?.url.searchParams.get('directionCode')).toBe('OUTBOUND');
  });

  it('조건이 걸리면 선택지는 조건 없는 조회에서 만든다 — 선택지가 자기 자신으로 줄면 안 된다', async () => {
    const { requests } = renderScreen([listRoute()], `${PERIOD}&status=FAILED`);
    await screen.findByText('SAMPLE-KEY-0001');

    expect(narrowedRequests(requests)).toHaveLength(1);
    expect(plainRequests(requests)).toHaveLength(1);
    for (const key of NARROWING_KEYS) {
      expect(plainRequests(requests)[0]?.url.searchParams.has(key)).toBe(false);
    }
  });

  it('접힌 조건 칩의 ×는 그 조건만 풀고 다시 조회한다', async () => {
    const { requests, user } = renderScreen([listRoute()], `${PERIOD}&status=FAILED&retryMin=2`);
    await screen.findByText('SAMPLE-KEY-0001');
    expect(screen.queryByRole('button', { name: '상태 조건 제거' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '재시도 횟수 조건 제거' }));

    expect(currentLocation()).not.toContain('retryMin=');
    expect(currentLocation()).toContain('status=FAILED');

    const last = narrowedRequests(requests).at(-1);
    expect(last?.url.searchParams.has('retryCountMin')).toBe(false);
    expect(last?.url.searchParams.get('statusCode')).toBe('FAILED');
  });
});

describe('IntegrationSyncScreen — 쪽 이동', () => {
  const PERIOD = '?from=2026-08-01&to=2026-08-06';

  it('다음을 누르면 쪽이 하나 늘고 요청에 실린다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(messageRowFixtures, { page: 1, size: 3, total: 10 })],
      PERIOD,
    );
    await screen.findByText('SAMPLE-KEY-0001');

    await user.click(screen.getByRole('button', { name: '다음' }));

    expect(currentLocation()).toContain('page=2');
    expect(narrowedRequests(requests).at(-1)?.url.searchParams.get('page')).toBe('2');
  });

  it('첫 쪽이면 주소와 요청에 page 키가 없다', async () => {
    const { requests } = renderScreen(
      [listRoute(messageRowFixtures, { page: 1, size: 3, total: 10 })],
      PERIOD,
    );
    await screen.findByText('SAMPLE-KEY-0001');

    expect(currentLocation()).not.toContain('page=');
    expect(requestsTo(requests, LIST_PATH)[0]?.url.searchParams.has('page')).toBe(false);
  });

  it('처음 · 마지막으로 한 번에 옮긴다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(messageRowFixtures, { page: 2, size: 3, total: 10 })],
      `${PERIOD}&page=2`,
    );
    await screen.findByText('SAMPLE-KEY-0001');

    await user.click(screen.getByRole('button', { name: '마지막' }));
    expect(currentLocation()).toContain('page=4');
    expect(narrowedRequests(requests).at(-1)?.url.searchParams.get('page')).toBe('4');

    await user.click(screen.getByRole('button', { name: '처음' }));
    expect(currentLocation()).not.toContain('page=');
  });

  it('쪽 크기를 고르면 첫 쪽으로 가고 크기가 주소와 요청에 실린다 — 고르기 전에는 100건을 싣는다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(messageRowFixtures, { page: 2, size: 20, total: 60 })],
      `${PERIOD}&page=2`,
    );
    await screen.findByText('SAMPLE-KEY-0001');
    expect(requestsTo(requests, LIST_PATH)[0]?.url.searchParams.get('size')).toBe('100');

    await user.click(screen.getByRole('combobox', { name: '페이지 크기' }));
    await user.click(screen.getByRole('option', { name: '50건' }));

    expect(currentLocation()).toContain('size=50');
    expect(currentLocation()).not.toContain('page=');
    expect(requestsTo(requests, LIST_PATH).at(-1)?.url.searchParams.get('size')).toBe('50');
  });

  it('조건을 바꾸면 쪽이 첫 쪽으로 되돌아간다 — 좁힌 결과가 그 쪽에 못 미친다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(messageRowFixtures, { page: 3, size: 3, total: 10 })],
      `${PERIOD}&page=3`,
    );
    await screen.findByText('SAMPLE-KEY-0001');

    await user.click(screen.getByRole('combobox', { name: '상태 선택' }));
    await user.click(screen.getByRole('option', { name: 'ERROR' }));
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(currentLocation()).not.toContain('page=');
    expect(narrowedRequests(requests).at(-1)?.url.searchParams.has('page')).toBe(false);
  });
});

describe('IntegrationSyncScreen — 상세', () => {
  const PERIOD = '?from=2026-08-01&to=2026-08-06';
  const DETAIL_PATH = `${LIST_PATH}/9001`;

  const PAYLOAD_MARKER = 'SAMPLE-PAYLOAD-MARKER';

  const detailRoute = (overrides: Record<string, unknown> = {}, status = 200): StubRoute => ({
    match: (request) => isGet(request, DETAIL_PATH),
    respond: () =>
      status === 200
        ? jsonResponse({
            ...messageRowFixtures[0],
            payload: { sampleField: PAYLOAD_MARKER },
            ...overrides,
          })
        : jsonResponse({ message: '' }, { status }),
  });

  const openFirstDetail = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(
      await screen.findByRole('button', { name: 'IF-SAMPLE-A SAMPLE-KEY-0001 상세 열기' }),
    );
  };

  it('메시지 키를 누르기 전에는 상세를 조회하지 않는다', async () => {
    const { requests } = renderScreen([listRoute(), detailRoute()], PERIOD);
    await screen.findByText('SAMPLE-KEY-0001');

    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(0);
  });

  it('메시지 키를 누르면 오른쪽 구획에 상세가 서고(창은 뜨지 않는다), 그 줄이 칠해지며 주소에 남는다', async () => {
    const { requests, user } = renderScreen([listRoute(), detailRoute()], PERIOD);
    await openFirstDetail(user);

    expect(await detailPane().findByText('SAMPLE-KEY-0001')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'IF-SAMPLE-A SAMPLE-KEY-0001 상세 열기' }),
    ).toHaveAttribute('aria-current', 'true');
    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(1);
    expect(currentLocation()).toContain('sel=9001');
  });

  it('주소에 상세가 있으면 새로고침해도 같은 상세가 열린다', async () => {
    const { requests } = renderScreen([listRoute(), detailRoute()], `${PERIOD}&sel=9001`);

    expect(await detailPane().findByText('SAMPLE-KEY-0001')).toBeInTheDocument();
    expect(requestsTo(requests, DETAIL_PATH)).toHaveLength(1);
  });

  it('기간 없이 상세만 실려 오면 기본 기간을 채우면서 상세는 그대로 연다', async () => {
    const { requests } = renderScreen([listRoute(), detailRoute()], '?sel=9001');

    expect(await detailPane().findByText('SAMPLE-KEY-0001')).toBeInTheDocument();
    await waitFor(() => {
      expect(currentLocation()).toMatch(/from=.*to=/);
    });
    expect(currentLocation()).toContain('sel=9001');
    expect(requestsTo(requests, DETAIL_PATH).length).toBeGreaterThan(0);
  });

  it('전문이 실려 와도 화면 어디에도 나오지 않는다', async () => {
    const { user } = renderScreen([listRoute(), detailRoute()], PERIOD);
    await openFirstDetail(user);
    await detailPane().findByText('SAMPLE-KEY-0001');

    expect(screen.queryByText(PAYLOAD_MARKER)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(PAYLOAD_MARKER);
    expect(document.body.textContent).not.toContain('sampleField');
  });
});

describe('IntegrationSyncScreen — 단건 재처리', () => {
  const PERIOD = '?from=2026-08-01&to=2026-08-06';
  const RETRY_PATH = `${LIST_PATH}/9001:retry`;

  const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const retryRoute = (respond: StubRoute['respond']): StubRoute => ({
    match: (request) => request.method === 'POST' && new URL(request.url).pathname === RETRY_PATH,
    respond,
  });

  const okRetry = retryRoute(() => jsonResponse(messageRowFixtures[0]));

  const confirmRetry = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await rowRetryButton(user));
    await user.click(await screen.findByRole('button', { name: '재처리' }));
  };

  it('확인을 거쳐야 요청이 나간다', async () => {
    const { requests, user } = renderScreen([listRoute(), okRetry], PERIOD);

    await user.click(await rowRetryButton(user));
    expect(
      within(screen.getByRole('dialog')).getByText('이 연동 건을 재처리할까요?'),
    ).toBeInTheDocument();
    expect(requestsTo(requests, RETRY_PATH)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: '재처리' }));

    expect(requestsTo(requests, RETRY_PATH)).toHaveLength(1);
  });

  it('멱등 키가 UUID 형식으로 실리고 If-Match는 실리지 않는다', async () => {
    const { requests, user } = renderScreen([listRoute(), okRetry], PERIOD);
    await confirmRetry(user);

    const request = requestsTo(requests, RETRY_PATH)[0];
    expect(request?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(request?.headers.has('If-Match')).toBe(false);
    expect(request?.body).toBe('');
  });

  it('성공하면 창이 닫히고 안내가 뜨며 목록을 다시 조회한다', async () => {
    const { requests, user } = renderScreen([listRoute(), okRetry], PERIOD);
    const before = requestsTo(requests, LIST_PATH).length;

    await confirmRetry(user);

    expect(await screen.findByText('재처리를 요청했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH).length).toBeGreaterThan(before);
    });
  });

  it('연타해도 같은 요청이 두 번 나가지 않는다', async () => {
    const { requests, user } = renderScreen(
      [
        listRoute(),
        retryRoute(
          () =>
            new Response(JSON.stringify(messageRowFixtures[0]), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
        ),
      ],
      PERIOD,
    );

    await user.click(await rowRetryButton(user));
    const confirm = await screen.findByRole('button', { name: '재처리' });
    await user.click(confirm);
    await user.click(confirm);

    expect(requestsTo(requests, RETRY_PATH)).toHaveLength(1);
  });

  it('다시 조회를 누르면 목록 요청이 한 번 더 나간다', async () => {
    const { requests, user } = renderScreen(
      [
        listRoute(),
        retryRoute(() => jsonResponse({ conflictCause: 'user', message: '' }, { status: 409 })),
      ],
      PERIOD,
    );
    await confirmRetry(user);
    const before = requestsTo(requests, LIST_PATH).length;

    await user.click(await screen.findByRole('button', { name: '다시 조회' }));

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH).length).toBeGreaterThan(before);
    });
  });
});

describe('IntegrationSyncScreen — 선택 일괄 재처리', () => {
  const PERIOD = '?from=2026-08-01&to=2026-08-06';
  const BATCH_PATH = '/integration/messages:retry-batch';

  const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const batchRoute = (respond: StubRoute['respond']): StubRoute => ({
    match: (request) => request.method === 'POST' && new URL(request.url).pathname === BATCH_PATH,
    respond,
  });

  const failureItem = (index: number, message = '상태가 맞지 않습니다') => ({
    index,
    errors: [{ scope: 'field', field: '문자열', code: 'STANDARD', message }],
  });

  const selectRow = async (user: ReturnType<typeof userEvent.setup>, index: number) => {
    const boxes = await screen.findAllByRole('checkbox', { name: '행 선택' });
    await user.click(boxes[index] as HTMLElement);
  };

  const openBatch = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: '일괄 재처리' }));
  };

  it('확인하면 고른 식별자가 표에 보이는 순서 그대로 실린다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(), batchRoute(() => jsonResponse({ succeeded: 2, failed: [] }))],
      PERIOD,
    );
    await selectRow(user, 2);
    await selectRow(user, 0);
    await openBatch(user);
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: '일괄 재처리' }),
    );

    const request = requestsTo(requests, BATCH_PATH)[0];
    expect(JSON.parse(request?.body ?? '{}')).toEqual({ integrationMessageIds: [9001, 9003] });
    expect(request?.headers.get('Idempotency-Key')).toMatch(UUID_PATTERN);
    expect(request?.headers.has('If-Match')).toBe(false);
  });

  it('전건 성공이면 창이 닫히고 안내가 뜨며 목록을 다시 조회한다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(), batchRoute(() => jsonResponse({ succeeded: 1, failed: [] }))],
      PERIOD,
    );
    await selectRow(user, 0);
    const before = requestsTo(requests, LIST_PATH).length;
    await openBatch(user);
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: '일괄 재처리' }),
    );

    expect(await screen.findByText('1건의 재처리를 요청했습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH).length).toBeGreaterThan(before);
    });
  });

  it('부분 실패면 창이 닫히지 않고 건별 사유가 창 안에 나온다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(), batchRoute(() => jsonResponse({ succeeded: 1, failed: [failureItem(1)] }))],
      PERIOD,
    );
    await selectRow(user, 0);
    await selectRow(user, 1);
    const before = requestsTo(requests, LIST_PATH).length;
    await openBatch(user);
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: '일괄 재처리' }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText('1건의 재처리를 요청했습니다. 1건은 요청하지 못했습니다.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('IF-SAMPLE-B SAMPLE-KEY-0002')).toBeInTheDocument();
    expect(within(dialog).getByText('상태가 맞지 않습니다')).toBeInTheDocument();
    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH).length).toBeGreaterThan(before);
    });
  });
});

describe('IntegrationSyncScreen — 선택의 수명 · 일괄 창', () => {
  const PERIOD = '?from=2026-08-01&to=2026-08-06';
  const BATCH_PATH = '/integration/messages:retry-batch';

  const batchRoute = (respond: StubRoute['respond']): StubRoute => ({
    match: (request) => request.method === 'POST' && new URL(request.url).pathname === BATCH_PATH,
    respond,
  });

  const selectAll = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('checkbox', { name: '전체 선택' }));
  };

  it('확인 창을 취소하면 선택이 그대로다 — 보내지도 않았고 보이는 행도 그대로다', async () => {
    const { requests, user } = renderScreen([listRoute()], PERIOD);
    await selectAll(user);
    expect(screen.getByText('선택 3건')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '일괄 재처리' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '취소' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('선택 3건')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '일괄 재처리' })).toBeEnabled();
    expect(requestsTo(requests, BATCH_PATH)).toHaveLength(0);
  });
});
