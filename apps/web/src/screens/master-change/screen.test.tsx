import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useSearchParams } from 'react-router';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { pickDateRange } from '../../test/date-picker';
import { auditEventFixtures } from './fixtures';
import { MasterChangeScreen } from './screen';

const ROUTE = '/master-data/master-change';
const LIST_PATH = '/audit/events';

interface RecordedRequest {
  method: string;
  url: URL;
}

const createRecordingFetch = (
  routes: StubRoute[],
): { fetch: StubFetch; requests: RecordedRequest[] } => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch(routes);

  const fetch: StubFetch = async (request) => {
    requests.push({ method: request.method, url: new URL(request.url) });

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
  items: unknown[] = auditEventFixtures,
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: () => jsonResponse(listBody(items, page)),
});

const failingListRoute = (status: number, body: unknown = { message: '' }): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: () => jsonResponse(body, { status }),
});

const filteringListRoute = (): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: (request) => {
    const typeCode = new URL(request.url).searchParams.get('targetTypeCode');
    const items =
      typeCode === null
        ? auditEventFixtures
        : auditEventFixtures.filter((row) => row.targetTypeCode === typeCode);

    return jsonResponse(listBody(items));
  },
});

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

const renderScreen = (
  routes: StubRoute[],
  search = '',
  navigateTo = '',
): { requests: RecordedRequest[]; user: ReturnType<typeof userEvent.setup> } => {
  const { fetch, requests } = createRecordingFetch(routes);

  renderWithProviders(
    <>
      <MasterChangeScreen />
      <LocationProbe />
      <SearchProbe to={navigateTo} />
    </>,
    { fetch, route: `${ROUTE}${search}` },
  );

  return { requests, user: userEvent.setup() };
};

const renderScreenAwaitingResponse = (
  routes: StubRoute[],
  search: string,
): { release: () => void; user: ReturnType<typeof userEvent.setup> } => {
  const stub = createStubFetch(routes);
  let release = (): void => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const fetch: StubFetch = async (request) => {
    await gate;

    return stub(request);
  };

  renderWithProviders(
    <>
      <MasterChangeScreen />
      <LocationProbe />
    </>,
    { fetch, route: `${ROUTE}${search}` },
  );

  return { release, user: userEvent.setup() };
};

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

const NARROWING_KEYS = [
  'targetTypeCode',
  'targetId',
  'eventTypeCode',
  'performedBy',
  'correlationId',
  'page',
];

const isNarrowed = (request: RecordedRequest): boolean =>
  NARROWING_KEYS.some((key) => request.url.searchParams.has(key));

const narrowedRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, LIST_PATH).filter(isNarrowed);

const plainRequests = (requests: RecordedRequest[]): RecordedRequest[] =>
  requestsTo(requests, LIST_PATH).filter((request) => !isNarrowed(request));

const ALL_FILTERS_SEARCH =
  '?from=2026-08-01&to=2026-08-06&type=ITEM&target=9101&event=SAMPLE_EVENT_A&by=9201&corr=SAMPLE-CORR-0001';

const currentLocation = (): string => screen.getByTestId('location').textContent ?? '';

const todayText = (): string => {
  const today = new Date();
  const pad = (value: number): string => String(value).padStart(2, '0');

  return `${String(today.getFullYear())}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

describe('MasterChangeScreen — 기간 필수 조회', () => {
  it('화면에 들어오면 기본 기간이 주소에 채워지고 목록을 조회한다', async () => {
    const { requests } = renderScreen([listRoute()]);

    expect(await screen.findByText('SAMPLE_EVENT_A')).toBeInTheDocument();

    const location = currentLocation();
    expect(location).toContain(`to=${todayText()}`);
    expect(new URLSearchParams(location.split('?')[1]).get('from')).toMatch(DATE_PATTERN);
    expect(requestsTo(requests, LIST_PATH)).toHaveLength(1);
  });

  it('기본 기간은 오늘을 포함해 7일이다', async () => {
    renderScreen([listRoute()]);
    await screen.findByText('SAMPLE_EVENT_A');

    const params = new URLSearchParams(currentLocation().split('?')[1]);
    const from = new Date(`${params.get('from') ?? ''}T00:00:00`);
    const to = new Date(`${params.get('to') ?? ''}T00:00:00`);
    const days = Math.round((to.getTime() - from.getTime()) / 86_400_000);

    expect(days).toBe(6);
  });

  it('요청에 기간 두 개가 초와 시간대까지 갖춘 형식으로 실린다', async () => {
    const { requests } = renderScreen([listRoute()], '?from=2026-08-01&to=2026-08-06');
    await screen.findByText('SAMPLE_EVENT_A');

    const first = requestsTo(requests, LIST_PATH)[0];
    expect(first?.url.searchParams.get('occurredFrom')).toMatch(
      /^2026-08-01T00:00:00[+-]\d{2}:\d{2}$/,
    );
    expect(first?.url.searchParams.get('occurredTo')).toMatch(
      /^2026-08-06T23:59:59[+-]\d{2}:\d{2}$/,
    );
  });

  it('주소에 있던 기간이 첫 조회에 그대로 실린다 — 새로고침·공유가 같은 결과를 낸다', async () => {
    const { requests } = renderScreen([listRoute()], '?from=2026-07-01&to=2026-07-31');
    await screen.findByText('SAMPLE_EVENT_A');

    expect(requestsTo(requests, LIST_PATH)).toHaveLength(1);
    expect(requestsTo(requests, LIST_PATH)[0]?.url.searchParams.get('occurredFrom')).toContain(
      '2026-07-01',
    );
  });

  it('조회를 누르면 고친 기간이 주소와 요청에 함께 실린다', async () => {
    const { requests, user } = renderScreen([listRoute()], '?from=2026-08-01&to=2026-08-06');
    await screen.findByText('SAMPLE_EVENT_A');

    await pickDateRange(
      user,
      screen.getByLabelText('조회 시작일'),
      screen.getByLabelText('조회 종료일'),
      '2026-07-20',
      '2026-07-25',
    );
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(currentLocation()).toContain('from=2026-07-20');
    expect(currentLocation()).toContain('to=2026-07-25');

    const searched = requestsTo(requests, LIST_PATH).at(-1)?.url.searchParams;
    expect(searched?.get('occurredFrom')).toContain('2026-07-20');
    expect(searched?.get('occurredTo')).toContain('2026-07-25');
  });

  it('기간이 한쪽만 채워져 있으면 조회가 잠기고 요청이 나가지 않는다', async () => {
    const { requests } = renderScreen([listRoute()], '?from=2026-08-01&to=');
    await screen.findByRole('button', { name: '조회' });

    expect(screen.getByRole('button', { name: '조회' })).toBeDisabled();
    expect(requestsTo(requests, LIST_PATH)).toHaveLength(0);
    expect(screen.getByLabelText('조회 시작일')).toHaveTextContent('2026-08-01');
  });

  it('주소의 기간이 비어 있으면 조회하지 않고 기간을 고르라고 안내한다', async () => {
    const { requests } = renderScreen([listRoute()], '?from=&to=');

    expect(await screen.findByText('기간을 고르고 조회하세요')).toBeInTheDocument();
    expect(requestsTo(requests, LIST_PATH)).toHaveLength(0);
  });

  it('조회 결과가 도착해도 편집 중인 조건이 사라지지 않는다', async () => {
    const { release, user } = renderScreenAwaitingResponse(
      [listRoute()],
      '?from=2026-08-01&to=2026-08-06',
    );
    await screen.findByRole('status', { name: '변경 이력 목록을 불러오는 중' });

    await pickDateRange(
      user,
      screen.getByLabelText('조회 시작일'),
      screen.getByLabelText('조회 종료일'),
      '2026-07-20',
      '2026-07-25',
    );
    expect(screen.getByLabelText('조회 시작일')).toHaveTextContent('2026-07-20');
    expect(screen.getByLabelText('조회 종료일')).toHaveTextContent('2026-07-25');

    release();
    await screen.findByText('SAMPLE_EVENT_A');

    expect(screen.getByLabelText('조회 시작일')).toHaveTextContent('2026-07-20');
    expect(screen.getByLabelText('조회 종료일')).toHaveTextContent('2026-07-25');
  });

  it('기간이 한쪽만 있는 주소를 화면이 덮어쓰지 않는다', async () => {
    renderScreen([listRoute()], '?from=2026-08-01');

    expect(await screen.findByText('기간을 고르고 조회하세요')).toBeInTheDocument();
    expect(currentLocation()).toContain('from=2026-08-01');
  });

  it('기간을 채워 넣어도 주소에 있던 조건과 쪽이 그대로 남는다', async () => {
    renderScreen([listRoute()], '?type=ITEM&corr=SAMPLE-CORR-0001&page=3');

    await waitFor(() => {
      expect(currentLocation()).toContain('from=');
    });

    const location = currentLocation();
    expect(location).toContain('type=ITEM');
    expect(location).toContain('corr=SAMPLE-CORR-0001');
    expect(location).toContain('page=3');
    expect(location).toContain(`to=${todayText()}`);
  });

  it('초기화를 누르면 기간이 기본값으로 되돌아간다', async () => {
    const { user } = renderScreen([listRoute()], '?from=2026-01-01&to=2026-01-02');
    await screen.findByText('SAMPLE_EVENT_A');

    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(currentLocation()).toContain(`to=${todayText()}`);
  });
});

describe('MasterChangeScreen — 조건으로 좁히기', () => {
  it('조건 5종이 계약 쿼리 이름으로 요청에 실리고 주소에도 남는다', async () => {
    const { requests } = renderScreen([listRoute()], ALL_FILTERS_SEARCH);
    await screen.findByText('SAMPLE_EVENT_B');

    const listRequest = narrowedRequests(requests).at(-1);
    expect(listRequest?.url.searchParams.get('targetTypeCode')).toBe('ITEM');
    expect(listRequest?.url.searchParams.get('targetId')).toBe('9101');
    expect(listRequest?.url.searchParams.get('eventTypeCode')).toBe('SAMPLE_EVENT_A');
    expect(listRequest?.url.searchParams.get('performedBy')).toBe('9201');
    expect(listRequest?.url.searchParams.get('correlationId')).toBe('SAMPLE-CORR-0001');
    expect(currentLocation()).toContain('type=ITEM');
  });

  it('빈 조건은 요청에 키 자체가 실리지 않는다', async () => {
    const { requests } = renderScreen([listRoute()], '?from=2026-08-01&to=2026-08-06');
    await screen.findByText('SAMPLE_EVENT_A');

    const listRequest = requestsTo(requests, LIST_PATH)[0];
    for (const key of NARROWING_KEYS) {
      expect(listRequest?.url.searchParams.has(key)).toBe(false);
    }
  });

  it('주소를 손으로 고쳐 넣은 정수 아닌 번호는 요청에 실리지 않는다', async () => {
    const { requests } = renderScreen(
      [listRoute()],
      '?from=2026-08-01&to=2026-08-06&target=abc&by=1.5',
    );
    await screen.findByText('SAMPLE_EVENT_A');

    const listRequest = requestsTo(requests, LIST_PATH)[0];
    expect(listRequest?.url.searchParams.has('targetId')).toBe(false);
    expect(listRequest?.url.searchParams.has('performedBy')).toBe(false);
  });

  it('선택지 조회에는 조건이 실리지 않는다', async () => {
    const { requests } = renderScreen([listRoute()], ALL_FILTERS_SEARCH);
    await screen.findByText('SAMPLE_EVENT_B');

    const optionRequest = plainRequests(requests).at(-1);
    expect(optionRequest).toBeDefined();
    expect(optionRequest?.url.searchParams.get('occurredFrom')).toContain('2026-08-01');
    for (const key of NARROWING_KEYS) {
      expect(optionRequest?.url.searchParams.has(key)).toBe(false);
    }
  });

  it('조건이 없고 첫 쪽이면 같은 요청이 두 번 나가지 않는다', async () => {
    const { requests } = renderScreen([listRoute()], '?from=2026-08-01&to=2026-08-06');
    await screen.findByText('SAMPLE_EVENT_A');

    expect(requestsTo(requests, LIST_PATH)).toHaveLength(1);
  });

  it('지금 고른 값이 선택지 목록에 없으면 맨 앞에 남는다', async () => {
    const { user } = renderScreen(
      [listRoute()],
      '?from=2026-08-01&to=2026-08-06&type=SAMPLE_TARGET_Z',
    );
    await screen.findByText('SAMPLE_EVENT_B');

    await user.click(screen.getByLabelText('대상 종류'));

    expect(screen.getByRole('option', { name: 'SAMPLE_TARGET_Z' })).toBeInTheDocument();
  });

  it('조건 칩의 ×를 누르면 그 조건만 풀리고 다시 조회된다', async () => {
    const { requests, user } = renderScreen([listRoute()], ALL_FILTERS_SEARCH);
    await screen.findByText('SAMPLE_EVENT_B');

    expect(screen.queryByRole('button', { name: '대상 종류 조건 제거' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '수행자 조건 제거' }));

    expect(currentLocation()).not.toContain('by=9201');
    expect(currentLocation()).toContain('type=ITEM');

    const listRequest = narrowedRequests(requests).at(-1);
    expect(listRequest?.url.searchParams.has('performedBy')).toBe(false);
    expect(listRequest?.url.searchParams.get('targetTypeCode')).toBe('ITEM');
  });

  it('초기화는 기간을 되돌리고 나머지 조건과 쪽을 지운다', async () => {
    const { user } = renderScreen([listRoute()], `${ALL_FILTERS_SEARCH}&page=3`);
    await screen.findByText('SAMPLE_EVENT_B');

    await user.click(screen.getByRole('button', { name: '초기화' }));

    const location = currentLocation();
    expect(location).toContain(`to=${todayText()}`);
    expect(location).not.toContain('type=');
    expect(location).not.toContain('page=');
  });
});

describe('MasterChangeScreen — 쪽 이동', () => {
  it('다음을 누르면 쪽이 하나 늘고 요청과 주소에 실린다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(auditEventFixtures, { page: 1, size: 50, total: 120 })],
      '?from=2026-08-01&to=2026-08-06',
    );
    await screen.findByText('SAMPLE_EVENT_A');

    await user.click(screen.getByRole('button', { name: '다음' }));

    expect(currentLocation()).toContain('page=2');
    expect(narrowedRequests(requests).at(-1)?.url.searchParams.get('page')).toBe('2');
  });

  it('첫 쪽이면 주소에도 요청에도 page 키가 없다', async () => {
    const { requests } = renderScreen(
      [listRoute(auditEventFixtures, { page: 1, size: 50, total: 120 })],
      '?from=2026-08-01&to=2026-08-06',
    );
    await screen.findByText('SAMPLE_EVENT_A');

    expect(currentLocation()).not.toContain('page=');
    expect(requestsTo(requests, LIST_PATH)[0]?.url.searchParams.has('page')).toBe(false);
  });

  it('첫 쪽에서는 이전이 잠긴다', async () => {
    renderScreen(
      [listRoute(auditEventFixtures, { page: 1, size: 50, total: 120 })],
      '?from=2026-08-01&to=2026-08-06',
    );
    await screen.findByText('SAMPLE_EVENT_A');

    expect(screen.getByRole('button', { name: '이전' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '다음' })).toBeEnabled();
  });

  it('마지막 쪽에서는 다음이 잠긴다', async () => {
    renderScreen(
      [listRoute(auditEventFixtures, { page: 3, size: 50, total: 120 })],
      '?from=2026-08-01&to=2026-08-06&page=3',
    );
    await screen.findByText('SAMPLE_EVENT_A');

    expect(screen.getByRole('button', { name: '다음' })).toBeDisabled();
  });

  it('결과가 0건이면 양쪽이 다 잠기고 전체 건수만 밝힌다', async () => {
    renderScreen(
      [listRoute([], { page: 1, size: 50, total: 0 })],
      '?from=2026-08-01&to=2026-08-06',
    );

    expect(await screen.findByText('총 0건')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '이전' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '다음' })).toBeDisabled();
  });

  it('범위 밖 쪽은 결과 없음과 다른 안내를 내고 첫 쪽으로 되돌린다', async () => {
    const { user } = renderScreen(
      [listRoute([], { page: 9, size: 50, total: 120 })],
      '?from=2026-08-01&to=2026-08-06&page=9',
    );

    expect(await screen.findByText('이 쪽에는 결과가 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('조건에 맞는 변경 이력이 없습니다')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '첫 쪽으로' }));

    expect(currentLocation()).not.toContain('page=');
  });

  it('조건이 바뀌면 쪽이 첫 쪽으로 되돌아간다', async () => {
    const { user } = renderScreen(
      [listRoute(auditEventFixtures, { page: 3, size: 50, total: 120 })],
      `${ALL_FILTERS_SEARCH}&page=3`,
    );
    await screen.findByText('SAMPLE_EVENT_B');

    await user.click(screen.getByRole('button', { name: '사건 종류 조건 제거' }));

    expect(currentLocation()).not.toContain('page=');
  });
});

describe('MasterChangeScreen — 목록 표시', () => {
  it('일곱 열과 응답 건수만큼의 행이 나온다', async () => {
    renderScreen([listRoute()]);

    expect(await screen.findByText('SAMPLE_EVENT_A')).toBeInTheDocument();

    const table = screen.getByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace(/drag_indicator$/, ''));

    expect(headers).toEqual([
      '발생일시',
      '대상 종류',
      '대상',
      '사건 종류',
      '수행자',
      '바뀐 항목',
      '변경 내용',
    ]);
    expect(within(table).getAllByRole('row')).toHaveLength(auditEventFixtures.length + 1);
  });

  it('머리글에 정렬 버튼이 없다 — 계약에 정렬 파라미터가 없어 쪽 안에서만 정렬된다', async () => {
    renderScreen([listRoute()]);
    await screen.findByText('SAMPLE_EVENT_A');

    const table = screen.getByRole('table');
    for (const header of within(table).getAllByRole('columnheader')) {
      expect(within(header).queryByRole('button')).not.toBeInTheDocument();
    }
  });

  it('선택 열이 없다 — 일괄로 할 쓰기가 하나도 없다', async () => {
    renderScreen([listRoute()]);
    await screen.findByText('SAMPLE_EVENT_A');

    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  });

  it('0건이면 빈 상태가 나오고 표의 행이 없다', async () => {
    renderScreen([listRoute([])]);

    expect(await screen.findByText('조건에 맞는 변경 이력이 없습니다')).toBeInTheDocument();
  });
});

describe('MasterChangeScreen — 조회 실패', () => {
  it('실패하면 배너와 다시 시도가 나오고 표도 빈 상태도 나오지 않는다', async () => {
    renderScreen([failingListRoute(500)]);

    expect(await screen.findByText('목록을 불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('조건에 맞는 변경 이력이 없습니다')).not.toBeInTheDocument();
  });

  it('서버 문구가 비어 있으면 기본 안내가 나온다', async () => {
    renderScreen([failingListRoute(500, { message: '' })]);

    expect(
      await screen.findByText('잠시 뒤 재시도하세요. 지속적인 요청 불가 시 담당자에게 문의하세요.'),
    ).toBeInTheDocument();
  });

  it('권한이 없으면 권한 안내 배너만 나오고 표도 빈 상태도 나오지 않는다', async () => {
    renderScreen([failingListRoute(403, { message: '' })]);

    expect(
      await screen.findByText(
        '이 작업을 수행할 권한이 없습니다. 권한이 필요하면 담당자에게 문의하세요.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('조건에 맞는 변경 이력이 없습니다')).not.toBeInTheDocument();
  });

  it('다시 시도를 누르면 같은 조건으로 한 번 더 조회한다', async () => {
    const { requests, user } = renderScreen(
      [failingListRoute(500)],
      '?from=2026-08-01&to=2026-08-06',
    );
    await screen.findByText('목록을 불러오지 못했습니다');

    expect(requestsTo(requests, LIST_PATH)).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: '다시 시도' }));

    expect(requestsTo(requests, LIST_PATH).length).toBeGreaterThan(1);
  });
});

describe('MasterChangeScreen — 변경 내용 창', () => {
  const PERIOD_SEARCH = '?from=2026-08-01&to=2026-08-06';

  it('창을 열어도 추가 요청이 0회다', async () => {
    const { requests, user } = renderScreen([listRoute()], PERIOD_SEARCH);
    await screen.findByText('SAMPLE_EVENT_A');

    const before = requestsTo(requests, LIST_PATH).length;

    await user.click(screen.getByRole('button', { name: '2026-08-04 07:12 변경 내용 보기' }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(requestsTo(requests, LIST_PATH)).toHaveLength(before);
  });

  it('창을 열면 주소에 sel이 붙고 조건·쪽은 그대로다', async () => {
    const { user } = renderScreen(
      [listRoute(auditEventFixtures, { page: 2, size: 50, total: 120 })],
      `${PERIOD_SEARCH}&type=ITEM&page=2`,
    );
    await screen.findByText('SAMPLE_EVENT_A');

    await user.click(screen.getByRole('button', { name: '2026-08-04 07:12 변경 내용 보기' }));

    const location = currentLocation();
    expect(location).toContain('sel=9001');
    expect(location).toContain('page=2');
    expect(location).toContain('type=ITEM');
  });

  it('열기 전에는 창의 내용이 DOM에 없다', async () => {
    renderScreen([listRoute()], PERIOD_SEARCH);
    await screen.findByText('SAMPLE_EVENT_A');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('이력 번호')).not.toBeInTheDocument();
  });

  it('바깥 어둠을 누르면 창이 닫히고 주소에서 sel이 사라진다', async () => {
    const { user } = renderScreen([listRoute()], PERIOD_SEARCH);
    await screen.findByText('SAMPLE_EVENT_A');

    await user.click(screen.getByRole('button', { name: '2026-08-04 07:12 변경 내용 보기' }));
    expect(currentLocation()).toContain('sel=9001');

    await user.click(screen.getByRole('dialog'));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('이력 번호')).not.toBeInTheDocument();
    expect(currentLocation()).not.toContain('sel=');
  });

  it('창을 닫아도 보고 있던 쪽이 그대로다', async () => {
    const { user } = renderScreen(
      [listRoute(auditEventFixtures, { page: 2, size: 50, total: 120 })],
      `${PERIOD_SEARCH}&page=2`,
    );
    await screen.findByText('SAMPLE_EVENT_A');

    await user.click(screen.getByRole('button', { name: '2026-08-04 07:12 변경 내용 보기' }));
    await user.click(screen.getByRole('dialog'));

    expect(currentLocation()).not.toContain('sel=');
    expect(currentLocation()).toContain('page=2');
  });

  it('주소에 sel이 있으면 새로고침·공유에서도 같은 창이 열린다', async () => {
    renderScreen([listRoute()], `${PERIOD_SEARCH}&sel=9002`);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText('9002')).toBeInTheDocument();
  });

  it('전후 값이 빈 객체인 건은 비교 행 대신 받지 못했다는 안내를 낸다', async () => {
    renderScreen([listRoute()], `${PERIOD_SEARCH}&sel=9002`);

    expect(await screen.findByText('전후 값을 받지 못했습니다')).toBeInTheDocument();
    expect(screen.queryAllByRole('group')).toHaveLength(0);
  });

  it('창에 항목별 전후 비교가 나오고 [object Object]가 어디에도 없다', async () => {
    renderScreen([listRoute()], `${PERIOD_SEARCH}&sel=9001`);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'sampleFieldA' })).toHaveAttribute(
      'data-changed',
      'true',
    );
    expect(screen.getByRole('group', { name: 'sampleFieldB' })).toHaveAttribute(
      'data-changed',
      'false',
    );
    expect(document.body).not.toHaveTextContent('[object Object]');
  });
});

describe('MasterChangeScreen — 창 수명', () => {
  const PERIOD_SEARCH = '?from=2026-08-01&to=2026-08-06';

  it('조건을 바꾸면 열린 창이 닫히고 주소에서 sel이 사라진다', async () => {
    const { user } = renderScreen([filteringListRoute()], PERIOD_SEARCH);
    await screen.findByText('SAMPLE_EVENT_A');

    await user.click(screen.getByRole('button', { name: '2026-08-04 07:12 변경 내용 보기' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByLabelText('대상 종류'));
    await user.click(screen.getByRole('option', { name: 'WORKER' }));
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(currentLocation()).not.toContain('sel=');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('쪽을 옮기면 열린 창이 닫힌다', async () => {
    const { user } = renderScreen(
      [listRoute(auditEventFixtures, { page: 1, size: 50, total: 120 })],
      PERIOD_SEARCH,
    );
    await screen.findByText('SAMPLE_EVENT_A');

    await user.click(screen.getByRole('button', { name: '2026-08-04 07:12 변경 내용 보기' }));
    await user.click(screen.getByRole('button', { name: '다음' }));

    expect(currentLocation()).not.toContain('sel=');
    expect(currentLocation()).toContain('page=2');
  });

  it('결과에 없는 sel을 담은 주소로 곧장 들어오면 sel이 정리된다', async () => {
    renderScreen([listRoute()], `${PERIOD_SEARCH}&sel=9999`);
    await screen.findByText('SAMPLE_EVENT_A');

    await waitFor(() => {
      expect(currentLocation()).not.toContain('sel=');
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('주소를 직접 고쳐 조건과 어긋난 sel을 넣어도 정리된다', async () => {
    const { user } = renderScreen(
      [filteringListRoute()],
      PERIOD_SEARCH,
      `${PERIOD_SEARCH.slice(1)}&type=WORKER&sel=9001`,
    );
    await screen.findByText('SAMPLE_EVENT_A');

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    await waitFor(() => {
      expect(currentLocation()).not.toContain('sel=');
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(currentLocation()).toContain('type=WORKER');
  });

  it('핸들러를 거치지 않고 sel이 붙은 주소로 돌아오면 창이 복원된다', async () => {
    const { user } = renderScreen(
      [listRoute()],
      PERIOD_SEARCH,
      `${PERIOD_SEARCH.slice(1)}&sel=9001`,
    );
    await screen.findByText('SAMPLE_EVENT_A');

    await user.click(screen.getByRole('button', { name: '2026-08-04 07:12 변경 내용 보기' }));
    await user.click(screen.getByRole('dialog'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '주소 이동' }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(currentLocation()).toContain('sel=9001');
  });

  it('결과를 기다리는 동안에는 sel을 지우지 않는다', async () => {
    const { release } = renderScreenAwaitingResponse([listRoute([])], `${PERIOD_SEARCH}&sel=9001`);

    expect(
      await screen.findByRole('status', { name: '변경 이력 목록을 불러오는 중' }),
    ).toBeInTheDocument();
    expect(currentLocation()).toContain('sel=9001');

    release();

    await waitFor(() => {
      expect(currentLocation()).not.toContain('sel=');
    });
  });
});

describe('MasterChangeScreen — 신규 개정 발행 자리', () => {
  const PERIOD_SEARCH = '?from=2026-08-01&to=2026-08-06';

  it('버튼이 있고 잠겨 있으며 사유가 항상 보이는 텍스트로 붙어 있다', async () => {
    renderScreen([listRoute()], PERIOD_SEARCH);
    await screen.findByText('SAMPLE_EVENT_A');

    const button = screen.getByRole('button', { name: '신규 개정 발행' });
    expect(button).toBeDisabled();

    const reasonId = button.getAttribute('aria-describedby') ?? '';
    const reason = document.getElementById(reasonId);
    expect(reason).toBeVisible();
    expect(reason?.textContent).toMatch(/^신규 개정 발행은/);
  });

  it('눌러도 요청이 나가지 않고 주소도 바뀌지 않는다', async () => {
    const { requests, user } = renderScreen([listRoute()], PERIOD_SEARCH);
    await screen.findByText('SAMPLE_EVENT_A');

    const before = requestsTo(requests, LIST_PATH).length;
    const location = currentLocation();

    await user.click(screen.getByRole('button', { name: '신규 개정 발행' }));

    expect(requestsTo(requests, LIST_PATH)).toHaveLength(before);
    expect(currentLocation()).toBe(location);
  });

  it('화면 어디에도 이동 링크가 없다', async () => {
    renderScreen([listRoute()], PERIOD_SEARCH);
    await screen.findByText('SAMPLE_EVENT_A');

    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });
});
