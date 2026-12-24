import { screen, within } from '@testing-library/react';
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
});

describe('MasterChangeScreen — 조회 실패', () => {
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

describe('MasterChangeScreen — 신규 개정 발행 자리', () => {
  const PERIOD_SEARCH = '?from=2026-08-01&to=2026-08-06';

  it('눌러도 요청이 나가지 않고 주소도 바뀌지 않는다', async () => {
    const { requests, user } = renderScreen([listRoute()], PERIOD_SEARCH);
    await screen.findByText('SAMPLE_EVENT_A');

    const before = requestsTo(requests, LIST_PATH).length;
    const location = currentLocation();

    await user.click(screen.getByRole('button', { name: '신규 개정 발행' }));

    expect(requestsTo(requests, LIST_PATH)).toHaveLength(before);
    expect(currentLocation()).toBe(location);
  });
});
