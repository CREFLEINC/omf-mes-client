import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import {
  notificationEventListBody,
  notificationFixture,
  notificationFixtures,
  notificationListBody,
} from './fixtures';
import { titleIdOf } from './notification-card';
import { OPEN_PERIOD_QUERY } from './period';
import { notificationKeys } from './queries';
import { NotificationCenterScreen, describeMarkAllReadReason } from './screen';

const t = messages.notificationCenter;
const pn = messages.screenPatterns.pageNav;

const EVENT_NAME_01 = '생산 실행';
const EVENT_NAME_02 = '생산 마감';

const LIST_PATH = '/app/notifications';
const EVENTS_PATH = '/app/notification-events';

const isList = (request: Request): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === LIST_PATH;

const isEvents = (request: Request): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === EVENTS_PATH;

const listRoute = (
  items = notificationFixtures,
  page: Partial<{ page: number; size: number; total: number }> = {},
): StubRoute => ({
  match: isList,
  respond: () => jsonResponse(notificationListBody(items, page)),
});

const eventsRoute: StubRoute = {
  match: isEvents,
  respond: () => jsonResponse(notificationEventListBody()),
};

const failingEventsRoute: StubRoute = {
  match: isEvents,
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
};

const UNREAD_COUNT_PATH = '/app/notifications/unread-count';
const READ_ALL_PATH = '/app/notifications:read-all';

const isUnreadCount = (request: Request): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === UNREAD_COUNT_PATH;

const isMarkRead = (request: Request): boolean =>
  request.method === 'POST' &&
  /\/app\/notifications\/\d+:read$/.test(new URL(request.url).pathname);

const isMarkAllRead = (request: Request): boolean =>
  request.method === 'POST' && new URL(request.url).pathname === READ_ALL_PATH;

const unreadCountRoute = (unreadCount = 2): StubRoute => ({
  match: isUnreadCount,
  respond: () => jsonResponse({ unreadCount }),
});

const markReadRoute = (status = 204): StubRoute => ({
  match: isMarkRead,
  respond: () =>
    status === 204 ? new Response(null, { status }) : jsonResponse({ message: '' }, { status }),
});

const markAllReadRoute = (readCount = 5): StubRoute => ({
  match: isMarkAllRead,
  respond: () => jsonResponse({ readCount }),
});

const routesWith = (...routes: StubRoute[]): StubRoute[] => [
  ...routes,
  eventsRoute,
  unreadCountRoute(),
  markReadRoute(),
  markAllReadRoute(),
];

const failingRoute = (status = 500, message = '합성 서버 사유'): StubRoute => ({
  match: isList,
  respond: () => jsonResponse({ message }, { status }),
});

const shrinkingRoute = (): StubRoute => {
  let calls = 0;

  return {
    match: isList,
    respond: () => {
      calls += 1;

      return jsonResponse(
        notificationListBody(calls === 1 ? notificationFixtures : notificationFixtures.slice(1)),
      );
    },
  };
};

const recordingFetch = (
  routes: StubRoute[],
  hold?: (request: Request) => boolean,
): { fetch: StubFetch; urls: URL[]; requests: Request[]; release: () => void } => {
  const urls: URL[] = [];
  const requests: Request[] = [];
  const stub = createStubFetch(routes);
  const holders: Array<() => void> = [];

  return {
    urls,
    requests,
    release: () => {
      holders.forEach((resolve) => {
        resolve();
      });
      holders.length = 0;
    },
    fetch: async (request) => {
      urls.push(new URL(request.url));
      requests.push(request);

      if (hold?.(request) === true) {
        await new Promise<void>((resolve) => {
          holders.push(resolve);
        });
      }

      return stub(request);
    },
  };
};

const listUrls = (urls: URL[]): URL[] => urls.filter((url) => url.pathname === LIST_PATH);

const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

const currentLocation = (): string => screen.getByTestId('location').textContent ?? '';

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

const BackProbe = () => {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      onClick={() => {
        void navigate(-1);
      }}
    >
      뒤로
    </button>
  );
};

const renderScreen = (
  route = '/',
  routes: StubRoute[] = routesWith(listRoute()),
  navigateTo = '',
  hold?: (request: Request) => boolean,
) => {
  const { fetch, urls, requests, release } = recordingFetch(routes, hold);
  const result = renderWithProviders(
    <>
      <NotificationCenterScreen />
      <LocationProbe />
      <SearchProbe to={navigateTo} />
      <BackProbe />
    </>,
    { fetch, route },
  );

  return { ...result, urls, requests, release, user: userEvent.setup() };
};

const waitForCards = async (): Promise<void> => {
  await screen.findByRole('button', { name: EVENT_NAME_01 });
};

const rowOf = (notificationId: number): Element | null =>
  document.getElementById(titleIdOf(notificationId))?.closest('li') ?? null;

describe('NotificationCenterScreen — 기간 없이 모든 알림(#361)', () => {
  it('주소에 기간이 없으면 날짜를 채우지 않고 모든 알림을 부른다', async () => {
    const { urls } = renderScreen();

    await waitForCards();

    expect(currentLocation()).toBe('/');
    expect(listUrls(urls)).toHaveLength(1);
    expect(listUrls(urls)[0]?.searchParams.get('occurredFrom')).toBe(
      OPEN_PERIOD_QUERY.occurredFrom,
    );
    expect(listUrls(urls)[0]?.searchParams.get('occurredTo')).toBe(OPEN_PERIOD_QUERY.occurredTo);
  });

  it('한쪽 날짜만 넣어도 조회한다 — 비운 쪽은 경계가 없다', async () => {
    const { urls } = renderScreen('/?from=2026-08-01');

    await waitForCards();

    expect(listUrls(urls)[0]?.searchParams.get('occurredFrom')).toContain('2026-08-01T00:00:00');
    expect(listUrls(urls)[0]?.searchParams.get('occurredTo')).toBe(OPEN_PERIOD_QUERY.occurredTo);
  });

  it('주소에 있던 기간은 덮지 않는다 — 새로고침·공유가 같은 결과를 낸다', async () => {
    const { urls } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();

    expect(currentLocation()).toBe('/?from=2026-08-01&to=2026-08-07');
    expect(listUrls(urls)).toHaveLength(1);
  });
});

describe('NotificationCenterScreen — 요청에 실리는 기간', () => {
  it('시작은 그날 00:00:00, 종료는 그날 23:59:59로 실린다', async () => {
    const { urls } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();

    const zone = listUrls(urls)[0]?.searchParams.get('occurredFrom')?.slice(19) ?? '';

    expect(listUrls(urls)[0]?.searchParams.get('occurredFrom')).toBe(`2026-08-01T00:00:00${zone}`);
    expect(listUrls(urls)[0]?.searchParams.get('occurredTo')).toBe(`2026-08-07T23:59:59${zone}`);
    expect(zone).toMatch(/^[+-]\d{2}:\d{2}$/);
  });

  it('날짜만 보내지 않는다 — 계약의 자료형이 date-time이다', async () => {
    const { urls } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();

    expect(listUrls(urls)[0]?.searchParams.get('occurredFrom')).not.toBe('2026-08-01');
  });

  it('쪽 크기를 싣지 않는다 — 서버 기본값을 쓴다', async () => {
    const { urls } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();

    expect(listUrls(urls)[0]?.searchParams.has('size')).toBe(false);
  });
});

describe('NotificationCenterScreen — 보낼 수 없는 기간', () => {
  it('없는 날짜면 조회하지 않고 사유를 보인다', async () => {
    const { urls } = renderScreen('/?from=2026-02-31&to=2026-08-07');

    expect(await screen.findByText(t.reasons.periodInvalid)).toBeInTheDocument();
    expect(listUrls(urls)).toHaveLength(0);
    expect(currentLocation()).toBe('/?from=2026-02-31&to=2026-08-07');
  });

  it('뒤집힌 기간이면 조회하지 않고 다른 사유를 보인다', async () => {
    const { urls } = renderScreen('/?from=2026-08-07&to=2026-08-01');

    expect(await screen.findByText(t.reasons.periodReversed)).toBeInTheDocument();
    expect(listUrls(urls)).toHaveLength(0);
  });

  it('막힌 사유를 알림이 없는 것으로 말하지 않는다', async () => {
    renderScreen('/?from=2026-08-07&to=2026-08-01');

    expect(await screen.findByText(t.reasons.periodReversed)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noneTitle)).not.toBeInTheDocument();
  });
});

describe('NotificationCenterScreen — 목록', () => {
  it('알림마다 제목 · 시각 · 본문 · 읽음 표시를 그린다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();

    expect(screen.getByText(EVENT_NAME_01)).toBeInTheDocument();
    expect(screen.getByText('2026-08-17 12:05')).toBeInTheDocument();
    expect(screen.getByText('합성 알림 문구 가입니다.')).toBeInTheDocument();
    expect(screen.getByText(t.card.read)).toBeInTheDocument();
    expect(screen.getAllByText(t.card.unread)).toHaveLength(2);
  });

  it('본문이 공백뿐인 알림은 빈 자리 대신 안내를 그린다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();

    expect(screen.getByText(t.card.emptyMessage)).toBeInTheDocument();
  });

  it('카드마다 자기 제목을 이름으로 든다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();

    expect(
      within(screen.getByRole('region', { name: t.panes.list })).getAllByRole('listitem'),
    ).toHaveLength(3);
    expect(screen.getByRole('button', { name: EVENT_NAME_02 })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'EQUIPMENT_BREAKDOWN_OCCURRED' }),
    ).toBeInTheDocument();
  });

  it('앞 카드가 빠져도 뒤 카드의 DOM 노드가 그대로다', async () => {
    const { queryClient } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(shrinkingRoute()),
    );

    await waitForCards();
    const before = rowOf(7102);
    expect(before).not.toBeNull();

    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: notificationKeys.all });
    });

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: EVENT_NAME_01 })).not.toBeInTheDocument();
    });

    expect(rowOf(7102)).toBe(before);
  });

  it('결과가 0건이면 알림이 없다고 말한다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07', routesWith(listRoute([])));

    expect(await screen.findByText(t.empty.noneTitle)).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: pn.label })).not.toBeInTheDocument();
  });

  it('조회가 끝나기 전에는 알림이 없다고 말하지 않는다', async () => {
    const { release } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute()),
      '',
      isList,
    );

    expect(await screen.findByRole('status', { name: t.loading.list })).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noneTitle)).not.toBeInTheDocument();

    release();

    await waitForCards();
    expect(screen.queryByRole('status', { name: t.loading.list })).not.toBeInTheDocument();
  });

  it('기간이 없는 주소로 들어와도 알림이 없다고 말하지 않는다', async () => {
    const { release } = renderScreen('/', routesWith(listRoute()), '', isList);

    expect(await screen.findByRole('status', { name: t.loading.list })).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noneTitle)).not.toBeInTheDocument();

    release();
    await waitForCards();
  });

  it('한 건만 와도 목록으로 그린다', async () => {
    renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute([notificationFixture({ eventCode: 'SYN-EVENT-09' })])),
    );

    expect(await screen.findByRole('button', { name: 'SYN-EVENT-09' })).toBeInTheDocument();
  });
});

describe('NotificationCenterScreen — 조회 실패', () => {
  it('실패를 빈 상태로 오인시키지 않고 배너로 알린다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07', routesWith(failingRoute()));

    expect(await screen.findByText('합성 서버 사유')).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noneTitle)).not.toBeInTheDocument();
  });

  it('상태 코드에 따라 문구가 갈린다 — 권한 없음에는 다시 시도를 내지 않는다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07', routesWith(failingRoute(403)));

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

  it('다시 시도를 누르면 같은 조건으로 다시 부른다', async () => {
    const { urls, user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(failingRoute()),
    );

    await screen.findByText('합성 서버 사유');
    const before = listUrls(urls).length;

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(listUrls(urls).length).toBe(before + 1);
    });
    expect(listUrls(urls).at(-1)?.searchParams.get('occurredFrom')).toContain('2026-08-01');
  });
});

describe('NotificationCenterScreen — 조건 두 축', () => {
  it('첫 조회에 안 읽음만 조건이 실린다', async () => {
    const { urls } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();

    expect(listUrls(urls)[0]?.searchParams.get('unreadOnly')).toBe('true');
  });

  it('「안 읽음만」을 끄면 요청에서 키 자체가 빠진다', async () => {
    const { urls, user } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();
    await user.click(screen.getByRole('checkbox', { name: t.fields.unreadOnly }));

    await waitFor(() => {
      expect(listUrls(urls).length).toBeGreaterThan(1);
    });

    expect(listUrls(urls).at(-1)?.searchParams.has('unreadOnly')).toBe(false);
    expect(currentLocation()).toContain('unread=0');
  });

  it('유형을 고르면 그 코드가 요청에 실린다', async () => {
    const { urls, user } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();
    await user.click(screen.getByRole('combobox', { name: t.fields.eventCode }));
    await user.click(await screen.findByRole('option', { name: EVENT_NAME_02 }));

    await waitFor(() => {
      expect(listUrls(urls).at(-1)?.searchParams.get('eventCode')).toBe('WORK_ORDER_CLOSED');
    });
    expect(currentLocation()).toContain('ev=WORK_ORDER_CLOSED');
  });

  it('「전체」로 되돌리면 유형 키가 요청에서 빠진다', async () => {
    const { urls, user } = renderScreen('/?from=2026-08-01&to=2026-08-07&ev=WORK_ORDER_CLOSED');

    await waitForCards();

    expect(listUrls(urls)[0]?.searchParams.get('eventCode')).toBe('WORK_ORDER_CLOSED');

    await user.click(screen.getByRole('combobox', { name: t.fields.eventCode }));
    await user.click(await screen.findByRole('option', { name: t.filters.all }));

    await waitFor(() => {
      expect(listUrls(urls).length).toBeGreaterThan(1);
    });
    expect(listUrls(urls).at(-1)?.searchParams.has('eventCode')).toBe(false);
  });

  it('유형 선택지가 계약 조회에서 온다', async () => {
    const { urls, user } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();
    await user.click(screen.getByRole('combobox', { name: t.fields.eventCode }));

    expect(await screen.findByRole('option', { name: EVENT_NAME_01 })).toBeInTheDocument();
    expect(urls.some((url) => url.pathname === EVENTS_PATH)).toBe(true);
  });

  it('유형 목록 조회가 실패해도 목록은 그려지고 제목이 코드로 낙하한다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07', [listRoute(), failingEventsRoute]);

    expect(await screen.findByRole('button', { name: 'WORK_SESSION_STARTED' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: t.panes.list })).getAllByRole('listitem'),
    ).toHaveLength(3);
    expect(screen.queryByText(t.filters.eventsFailed)).not.toBeInTheDocument();
    expect(screen.queryByText(messages.httpError.loadTitle)).not.toBeInTheDocument();
  });

  it('주소로 들어온 유형이 목록에 없어도 조건을 풀 수 있다', async () => {
    const { user } = renderScreen('/?from=2026-08-01&to=2026-08-07&ev=SYN-EVENT-99');

    await waitForCards();
    await user.click(screen.getByRole('combobox', { name: t.fields.eventCode }));

    expect(await screen.findByRole('option', { name: 'SYN-EVENT-99' })).toBeInTheDocument();
  });
});

describe('NotificationCenterScreen — 쪽 이동', () => {
  const paged = (page: number, total = 137, shown = 50): StubRoute =>
    listRoute(notificationFixtures.slice(0, Math.min(shown, notificationFixtures.length)), {
      page,
      size: 50,
      total,
    });

  it('건수 · 위치 표기가 응답의 쪽 메타에서 나온다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07', routesWith(paged(1)));

    await waitForCards();

    expect(screen.getByText(pn.total(137))).toBeInTheDocument();
    expect(screen.getByText(pn.position(1, 3))).toBeInTheDocument();
  });

  it('다음을 누르면 쪽이 주소와 요청에 함께 실린다', async () => {
    const { urls, user } = renderScreen('/?from=2026-08-01&to=2026-08-07', routesWith(paged(1)));

    await waitForCards();
    await user.click(screen.getByRole('button', { name: pn.next }));

    await waitFor(() => {
      expect(currentLocation()).toContain('page=2');
    });
    expect(listUrls(urls).at(-1)?.searchParams.get('page')).toBe('2');
  });

  it('첫 쪽에서는 이전이 잠긴다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07', routesWith(paged(1)));

    await waitForCards();

    expect(screen.getByRole('button', { name: pn.prev })).toBeDisabled();
  });

  it('쪽 크기를 고르기 전에는 크기를 싣지 않는다', async () => {
    const { urls } = renderScreen('/?from=2026-08-01&to=2026-08-07', routesWith(paged(1)));

    await waitForCards();

    expect(listUrls(urls).at(-1)?.searchParams.has('size')).toBe(false);
  });

  it('쪽 크기를 고르면 첫 쪽으로 돌아가 그 크기로 조회하고, 조건이 바뀌어도 크기는 남는다', async () => {
    const { urls, user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07&page=2',
      routesWith(paged(2)),
    );

    await waitForCards();
    await user.click(screen.getByRole('combobox', { name: pn.pageSize }));
    await user.click(screen.getByRole('option', { name: pn.pageSizeOption(20) }));

    await waitFor(() => {
      expect(listUrls(urls).at(-1)?.searchParams.get('size')).toBe('20');
    });
    expect(listUrls(urls).at(-1)?.searchParams.has('page')).toBe(false);
    expect(currentLocation()).toContain('size=20');

    await user.click(screen.getByRole('checkbox', { name: t.fields.unreadOnly }));

    await waitFor(() => {
      expect(currentLocation()).toContain('unread=0');
    });
    expect(currentLocation()).toContain('size=20');
  });

  it('조건을 바꾸면 쪽이 1로 돌아간다', async () => {
    const { urls, user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07&page=3',
      routesWith(paged(3)),
    );

    await waitForCards();
    expect(listUrls(urls)[0]?.searchParams.get('page')).toBe('3');

    await user.click(screen.getByRole('checkbox', { name: t.fields.unreadOnly }));

    await waitFor(() => {
      expect(listUrls(urls).length).toBeGreaterThan(1);
    });
    expect(listUrls(urls).at(-1)?.searchParams.has('page')).toBe(false);
    expect(currentLocation()).not.toContain('page=');
  });

  it('기간을 바꿔도 쪽이 1로 돌아간다', async () => {
    const { urls, user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07&ev=WORK_ORDER_CLOSED&page=3',
      routesWith(paged(3)),
    );

    await waitForCards();
    await user.click(screen.getByRole('combobox', { name: t.fields.eventCode }));
    await user.click(await screen.findByRole('option', { name: t.filters.all }));

    await waitFor(() => {
      expect(listUrls(urls).at(-1)?.searchParams.has('page')).toBe(true);
    }).catch(() => undefined);

    expect(listUrls(urls).at(-1)?.searchParams.has('page')).toBe(false);
  });

  it('결과가 있는데 이 쪽에 없으면 0건과 다른 안내가 선다', async () => {
    renderScreen(
      '/?from=2026-08-01&to=2026-08-07&page=9',
      routesWith(listRoute([], { page: 9, size: 50, total: 137 })),
    );

    expect(await screen.findByText(t.empty.beyondLastTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noneTitle)).not.toBeInTheDocument();
  });

  it('넘어선 쪽에서 첫 쪽으로 되돌릴 수 있다', async () => {
    const { user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07&page=9',
      routesWith(listRoute([], { page: 9, size: 50, total: 137 })),
    );

    await screen.findByText(t.empty.beyondLastTitle);
    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    await waitFor(() => {
      expect(currentLocation()).not.toContain('page=');
    });
  });

  it('0건에는 넘어선 쪽 안내를 내지 않는다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07', routesWith(listRoute([])));

    expect(await screen.findByText(t.empty.noneTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.beyondLastTitle)).not.toBeInTheDocument();
  });

  it('이상한 쪽 번호는 요청에 실리지 않는다', async () => {
    for (const raw of ['0', '-1', 'abc', '1111111111111111111111']) {
      const { urls, unmount } = renderScreen(`/?from=2026-08-01&to=2026-08-07&page=${raw}`);

      await waitForCards();

      expect(listUrls(urls)[0]?.searchParams.has('page')).toBe(false);
      unmount();
    }
  });
});

describe('NotificationCenterScreen — 기준 시각', () => {
  it('응답이 도착해도 조회 시각 글자를 내지 않는다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();

    expect(screen.queryByText(/조회 시각/)).not.toBeInTheDocument();
  });
});

describe('NotificationCenterScreen — 조건 줄의 수명', () => {
  it('조회에 실패해도 조건 줄이 남는다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07', routesWith(failingRoute()));

    await screen.findByText('합성 서버 사유');

    expect(screen.getByRole('checkbox', { name: t.fields.unreadOnly })).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.periodFrom)).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.periodTo)).toBeInTheDocument();
  });

  it('막힌 기간에서도 조건 줄이 남는다', async () => {
    renderScreen('/?from=2026-08-07&to=2026-08-01');

    expect(await screen.findByText(t.reasons.periodReversed)).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.periodFrom)).toBeInTheDocument();
    expect(screen.getByLabelText(t.fields.periodTo)).toBeInTheDocument();
  });

  it('결과가 0건이어도 조건 줄이 남는다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07', routesWith(listRoute([])));

    await screen.findByText(t.empty.noneTitle);

    expect(screen.getByRole('combobox', { name: t.fields.eventCode })).toBeInTheDocument();
  });

  it('막힌 기간의 사유가 보조 기술에 알려진다', async () => {
    renderScreen('/?from=2026-08-07&to=2026-08-01');

    const status = await within(screen.getByRole('region', { name: t.panes.list })).findByRole(
      'status',
    );

    expect(status).toHaveTextContent(t.empty.blockedTitle);
    expect(status).toHaveTextContent(t.reasons.periodReversed);
  });

  it('조회에 실패하면 쪽 이동을 내지 않는다 — 옮길 쪽이 없다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07', routesWith(failingRoute()));

    await screen.findByText('합성 서버 사유');

    expect(screen.queryByRole('navigation', { name: pn.label })).not.toBeInTheDocument();
  });
});

describe('NotificationCenterScreen — 화면과 조건 줄의 이음매', () => {
  it('조건이 걸린 주소로 들어오면 조건 줄이 그 값을 되비춘다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07&unread=0&ev=WORK_ORDER_CLOSED');

    await waitForCards();

    expect(screen.getByRole('checkbox', { name: t.fields.unreadOnly })).not.toBeChecked();
    expect(screen.getByRole('combobox', { name: t.fields.eventCode })).toHaveTextContent(
      EVENT_NAME_02,
    );
  });

  it('기본 조건으로 들어오면 조건 줄도 기본 상태다 — 짝 양성', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();

    expect(screen.getByRole('checkbox', { name: t.fields.unreadOnly })).toBeChecked();
    expect(screen.getByRole('combobox', { name: t.fields.eventCode })).toHaveTextContent(
      t.filters.all,
    );
  });

  it('주소의 기간이 조건 줄에 그대로 선다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();

    expect(screen.getByLabelText(t.fields.periodFrom)).toHaveTextContent('2026-08-01');
    expect(screen.getByLabelText(t.fields.periodTo)).toHaveTextContent('2026-08-07');
  });
});

describe('NotificationCenterScreen — 쪽 이동은 쪽만 바꾼다', () => {
  const CONDITIONED = '/?from=2026-08-01&to=2026-08-07&unread=0&ev=WORK_ORDER_CLOSED&page=2';

  const pagedRoute = (): StubRoute =>
    listRoute(notificationFixtures, { page: 2, size: 50, total: 137 });

  it('다음을 눌러도 두 조건이 요청에 그대로 실린다', async () => {
    const { urls, user } = renderScreen(CONDITIONED, routesWith(pagedRoute()));

    await waitForCards();

    expect(listUrls(urls)[0]?.searchParams.has('unreadOnly')).toBe(false);
    expect(listUrls(urls)[0]?.searchParams.get('eventCode')).toBe('WORK_ORDER_CLOSED');

    await user.click(screen.getByRole('button', { name: pn.next }));

    await waitFor(() => {
      expect(listUrls(urls).at(-1)?.searchParams.get('page')).toBe('3');
    });

    const last = listUrls(urls).at(-1);
    expect(last?.searchParams.get('eventCode')).toBe('WORK_ORDER_CLOSED');
    expect(last?.searchParams.has('unreadOnly')).toBe(false);
  });

  it('이전을 눌러도 두 조건이 요청에 그대로 실린다', async () => {
    const { urls, user } = renderScreen(CONDITIONED, routesWith(pagedRoute()));

    await waitForCards();
    await user.click(screen.getByRole('button', { name: pn.prev }));

    await waitFor(() => {
      expect(listUrls(urls).length).toBeGreaterThan(1);
    });

    const last = listUrls(urls).at(-1);
    expect(last?.searchParams.get('eventCode')).toBe('WORK_ORDER_CLOSED');
    expect(last?.searchParams.has('unreadOnly')).toBe(false);
  });

  it('쪽을 옮겨도 조건 두 키가 주소에 남는다', async () => {
    const { user } = renderScreen(CONDITIONED, routesWith(pagedRoute()));

    await waitForCards();
    await user.click(screen.getByRole('button', { name: pn.next }));

    await waitFor(() => {
      expect(currentLocation()).toContain('page=3');
    });

    expect(currentLocation()).toContain('unread=0');
    expect(currentLocation()).toContain('ev=WORK_ORDER_CLOSED');
  });

  it('첫 쪽으로 되돌려도 두 조건이 남는다', async () => {
    const { user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07&unread=0&ev=WORK_ORDER_CLOSED&page=9',
      routesWith(listRoute([], { page: 9, size: 50, total: 137 })),
    );

    await screen.findByText(t.empty.beyondLastTitle);
    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    await waitFor(() => {
      expect(currentLocation()).not.toContain('page=');
    });

    expect(currentLocation()).toContain('unread=0');
    expect(currentLocation()).toContain('ev=WORK_ORDER_CLOSED');
  });
});

const writesOf = (requests: Request[], match: (request: Request) => boolean): Request[] =>
  requests.filter(match);

describe('NotificationCenterScreen — 읽음 처리', () => {
  const UNREAD_CARD = EVENT_NAME_01;
  const READ_CARD = EVENT_NAME_02;

  it('안 읽은 카드를 누르면 그 번호로 읽음 처리를 보낸다', async () => {
    const { requests, user } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();
    await user.click(screen.getByRole('button', { name: UNREAD_CARD }));

    await waitFor(() => {
      expect(writesOf(requests, isMarkRead)).toHaveLength(1);
    });

    const sent = writesOf(requests, isMarkRead)[0];
    expect(new URL(sent?.url ?? '').pathname).toBe('/app/notifications/7101:read');
    expect(sent?.method).toBe('POST');
  });

  it('멱등 키를 UUID로 실어 보낸다', async () => {
    const { requests, user } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();
    await user.click(screen.getByRole('button', { name: UNREAD_CARD }));

    await waitFor(() => {
      expect(writesOf(requests, isMarkRead)).toHaveLength(1);
    });

    expect(writesOf(requests, isMarkRead)[0]?.headers.get('Idempotency-Key')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it('성공해도 목록을 다시 부르지 않고 그 카드가 남는다', async () => {
    const { urls, requests, user } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();
    const listCallsBefore = listUrls(urls).length;
    const cardBefore = rowOf(7101);

    await user.click(screen.getByRole('button', { name: UNREAD_CARD }));

    await waitFor(() => {
      expect(writesOf(requests, isMarkRead)).toHaveLength(1);
    });
    await waitFor(() => {
      expect(screen.getAllByText(t.card.read).length).toBeGreaterThan(1);
    });

    expect(listUrls(urls).length).toBe(listCallsBefore);
    expect(screen.getByRole('button', { name: UNREAD_CARD })).toBeInTheDocument();
    expect(rowOf(7101)).toBe(cardBefore);
  });

  it('성공하면 그 카드만 읽음으로 바뀐다', async () => {
    const { requests, user } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();
    expect(screen.getAllByText(t.card.unread)).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: UNREAD_CARD }));

    await waitFor(() => {
      expect(screen.getAllByText(t.card.unread)).toHaveLength(1);
    });
    expect(writesOf(requests, isMarkRead)).toHaveLength(1);
  });

  it('이미 읽은 카드를 눌러도 요청이 나가지 않는다', async () => {
    const { requests, user } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();

    await user.click(screen.getByRole('button', { name: UNREAD_CARD }));
    await waitFor(() => {
      expect(writesOf(requests, isMarkRead)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: READ_CARD }));
    await user.click(screen.getByRole('button', { name: UNREAD_CARD }));

    expect(writesOf(requests, isMarkRead)).toHaveLength(1);
  });

  it('나가는 중에는 그 카드만 잠긴다', async () => {
    const { release, user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute()),
      '',
      isMarkRead,
    );

    await waitForCards();
    await user.click(screen.getByRole('button', { name: UNREAD_CARD }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: UNREAD_CARD })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
    });

    expect(
      screen.getByRole('button', { name: 'EQUIPMENT_BREAKDOWN_OCCURRED' }),
    ).not.toHaveAttribute('aria-disabled');

    release();
  });

  it('실패하면 배너가 서고 읽음 표시가 바뀌지 않는다', async () => {
    const { user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute(), markReadRoute(403)),
    );

    await waitForCards();
    await user.click(screen.getByRole('button', { name: UNREAD_CARD }));

    expect(await screen.findByText(messages.httpError.forbidden)).toBeInTheDocument();
    expect(screen.getByText(t.writeError.readTitle)).toBeInTheDocument();
    expect(screen.getAllByText(t.card.unread)).toHaveLength(2);
  });

  it('없는 알림에는 다른 사유를 낸다 — 목록이 낡았을 때 나는 갈래다', async () => {
    const { user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute(), markReadRoute(404)),
    );

    await waitForCards();
    await user.click(screen.getByRole('button', { name: UNREAD_CARD }));

    expect(await screen.findByText(t.writeError.notFound)).toBeInTheDocument();
  });

  it('조건이 바뀌면 읽음 집합이 비워지고 서버 값이 정본이 된다', async () => {
    const { user } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();
    await user.click(screen.getByRole('button', { name: UNREAD_CARD }));

    await waitFor(() => {
      expect(screen.getAllByText(t.card.unread)).toHaveLength(1);
    });

    await user.click(screen.getByRole('combobox', { name: t.fields.eventCode }));
    await user.click(await screen.findByRole('option', { name: EVENT_NAME_02 }));

    await waitFor(() => {
      expect(screen.getAllByText(t.card.unread)).toHaveLength(2);
    });
  });
});

describe('NotificationCenterScreen — 모두 읽음', () => {
  const markAllButton = () => screen.getByRole('button', { name: t.actions.markAllRead });

  it('안 읽은 수가 0이면 잠기고 사유가 보인다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07', routesWith(listRoute(), unreadCountRoute(0)));

    await waitForCards();

    expect(markAllButton()).toBeDisabled();
    expect(screen.getByText(t.actionReasons.nothingUnread)).toBeInTheDocument();
  });

  it('안 읽은 수가 1 이상이면 열린다', async () => {
    renderScreen('/?from=2026-08-01&to=2026-08-07', routesWith(listRoute(), unreadCountRoute(3)));

    await waitForCards();

    await waitFor(() => {
      expect(markAllButton()).toBeEnabled();
    });
    expect(screen.queryByText(t.actionReasons.nothingUnread)).not.toBeInTheDocument();
  });

  it('전용 조회를 부른다 — 목록을 세지 않는다', async () => {
    const { urls } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();

    await waitFor(() => {
      expect(urls.some((url) => url.pathname === UNREAD_COUNT_PATH)).toBe(true);
    });
  });

  it('안 읽은 수를 아직 받지 못했으면 잠긴 채로 둔다', async () => {
    const { release } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute()),
      '',
      isUnreadCount,
    );

    await waitForCards();

    expect(markAllButton()).toBeDisabled();

    release();
  });

  it('누르면 멱등 키를 실어 보낸다', async () => {
    const { requests, user } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();
    await waitFor(() => {
      expect(markAllButton()).toBeEnabled();
    });
    await user.click(markAllButton());

    await waitFor(() => {
      expect(writesOf(requests, isMarkAllRead)).toHaveLength(1);
    });
    expect(writesOf(requests, isMarkAllRead)[0]?.headers.get('Idempotency-Key')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}/i,
    );
  });

  it('성공하면 바뀐 건수를 알린다', async () => {
    const { user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute(), markAllReadRoute(7)),
    );

    await waitForCards();
    await waitFor(() => {
      expect(markAllButton()).toBeEnabled();
    });
    await user.click(markAllButton());

    expect(await screen.findByText(t.toast.allRead(7))).toBeInTheDocument();
  });

  it('성공하면 목록과 안 읽은 수를 다시 부르고 내용이 갱신된다', async () => {
    let listCalls = 0;
    const shrinkingList: StubRoute = {
      match: isList,
      respond: () => {
        listCalls += 1;

        return jsonResponse(
          notificationListBody(
            listCalls === 1 ? notificationFixtures : [notificationFixture({ read: true })],
          ),
        );
      },
    };
    let countCalls = 0;
    const drainingCount: StubRoute = {
      match: isUnreadCount,
      respond: () => {
        countCalls += 1;

        return jsonResponse({ unreadCount: countCalls === 1 ? 2 : 0 });
      },
    };

    const { urls, user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(shrinkingList, drainingCount),
    );

    await waitForCards();
    const listCallsBefore = listUrls(urls).length;
    await waitFor(() => {
      expect(markAllButton()).toBeEnabled();
    });

    await user.click(markAllButton());

    await waitFor(() => {
      expect(listUrls(urls).length).toBeGreaterThan(listCallsBefore);
    });
    await waitFor(() => {
      expect(
        within(screen.getByRole('region', { name: t.panes.list })).getAllByRole('listitem'),
      ).toHaveLength(1);
    });
    expect(screen.queryByText(t.card.unread)).not.toBeInTheDocument();
    await waitFor(() => {
      expect(markAllButton()).toBeDisabled();
    });
  });

  it('나가는 중에는 잠기고 그 사유가 보인다', async () => {
    const { release, user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute()),
      '',
      isMarkAllRead,
    );

    await waitForCards();
    await waitFor(() => {
      expect(markAllButton()).toBeEnabled();
    });
    await user.click(markAllButton());

    await waitFor(() => {
      expect(screen.getByText(t.actionReasons.markingAllRead)).toBeInTheDocument();
    });
    expect(markAllButton()).toBeDisabled();

    release();
  });

  it('실패하면 다른 제목의 배너가 선다', async () => {
    const failingAll: StubRoute = {
      match: isMarkAllRead,
      respond: () => jsonResponse({ message: '합성 쓰기 사유' }, { status: 500 }),
    };
    const { user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute(), failingAll),
    );

    await waitForCards();
    await waitFor(() => {
      expect(markAllButton()).toBeEnabled();
    });
    await user.click(markAllButton());

    expect(await screen.findByText(t.writeError.allReadTitle)).toBeInTheDocument();
    expect(screen.getByText('합성 쓰기 사유')).toBeInTheDocument();
    expect(screen.queryByText(t.writeError.readTitle)).not.toBeInTheDocument();
  });

  it('모두 읽음 뒤 목록이 비면 빈 상태가 선다', async () => {
    let listCalls = 0;
    const emptyingList: StubRoute = {
      match: isList,
      respond: () => {
        listCalls += 1;

        return jsonResponse(notificationListBody(listCalls === 1 ? notificationFixtures : []));
      },
    };
    const { user } = renderScreen('/?from=2026-08-01&to=2026-08-07', routesWith(emptyingList));

    await waitForCards();
    await waitFor(() => {
      expect(markAllButton()).toBeEnabled();
    });
    await user.click(markAllButton());

    expect(await screen.findByText(t.empty.noneTitle)).toBeInTheDocument();
  });
});

describe('NotificationCenterScreen — 앞 조회에 매인 진술의 수명', () => {
  const failingRead = (): StubRoute[] => routesWith(listRoute(), markReadRoute(403));

  it('조건이 바뀌면 읽음 처리 실패 배너가 거둬진다', async () => {
    const { user } = renderScreen('/?from=2026-08-01&to=2026-08-07', failingRead());

    await waitForCards();
    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));

    expect(await screen.findByText(t.writeError.readTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: t.fields.unreadOnly }));

    await waitFor(() => {
      expect(screen.queryByText(t.writeError.readTitle)).not.toBeInTheDocument();
    });
  });

  it('쪽을 옮겨도 실패 배너가 거둬진다', async () => {
    const { user } = renderScreen('/?from=2026-08-01&to=2026-08-07', [
      listRoute(notificationFixtures, { page: 1, size: 50, total: 137 }),
      ...failingRead().slice(1),
    ]);

    await waitForCards();
    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));
    expect(await screen.findByText(t.writeError.readTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: pn.next }));

    await waitFor(() => {
      expect(screen.queryByText(t.writeError.readTitle)).not.toBeInTheDocument();
    });
  });

  it('같은 조회 안에서는 실패 배너가 남는다', async () => {
    const { user } = renderScreen('/?from=2026-08-01&to=2026-08-07', failingRead());

    await waitForCards();
    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));
    expect(await screen.findByText(t.writeError.readTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'EQUIPMENT_BREAKDOWN_OCCURRED' }));

    expect(await screen.findByText(t.writeError.readTitle)).toBeInTheDocument();
  });
});

describe('NotificationCenterScreen — 나가는 중인 쓰기를 끊지 않는다', () => {
  it('나가는 중에 조건이 바뀌어도 성공 되먹임이 살아 있다', async () => {
    const { release, user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute()),
      '',
      isMarkRead,
    );

    await waitForCards();
    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: EVENT_NAME_01 })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
    });

    await user.click(screen.getByRole('checkbox', { name: t.fields.unreadOnly }));

    release();

    await waitFor(() => {
      expect(screen.getAllByText(t.card.unread)).toHaveLength(1);
    });
  });
});

const markReadByIdRoute = (failing: readonly number[]): StubRoute => ({
  match: isMarkRead,
  respond: (request) => {
    const id = Number(/\/(\d+):read$/.exec(new URL(request.url).pathname)?.[1] ?? '0');

    return failing.includes(id)
      ? jsonResponse({ message: '' }, { status: 403 })
      : new Response(null, { status: 204 });
  },
});

let attempts = 0;

describe('NotificationCenterScreen — 여러 장을 동시에 처리한다', () => {
  const keysOf = (requests: Request[]): (string | null)[] =>
    requests.filter(isMarkRead).map((request) => request.headers.get('Idempotency-Key'));

  it('나가는 중에 다른 카드를 누르면 그 요청도 나간다', async () => {
    const { requests, release, user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute()),
      '',
      isMarkRead,
    );

    await waitForCards();
    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: EVENT_NAME_01 })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
    });
    expect(
      screen.getByRole('button', { name: 'EQUIPMENT_BREAKDOWN_OCCURRED' }),
    ).not.toHaveAttribute('aria-disabled');

    await user.click(screen.getByRole('button', { name: 'EQUIPMENT_BREAKDOWN_OCCURRED' }));

    await waitFor(() => {
      expect(requests.filter(isMarkRead)).toHaveLength(2);
    });

    release();
  });

  it('둘째 카드도 자기 것만 잠근다', async () => {
    const { release, user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute()),
      '',
      isMarkRead,
    );

    await waitForCards();
    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));
    await user.click(screen.getByRole('button', { name: 'EQUIPMENT_BREAKDOWN_OCCURRED' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'EQUIPMENT_BREAKDOWN_OCCURRED' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
    });
    expect(screen.getByRole('button', { name: EVENT_NAME_02 })).not.toHaveAttribute(
      'aria-disabled',
    );

    release();
  });

  it('카드마다 다른 멱등 키를 쓴다', async () => {
    const { requests, user } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();
    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));
    await waitFor(() => {
      expect(requests.filter(isMarkRead)).toHaveLength(1);
    });

    await user.click(screen.getByRole('button', { name: 'EQUIPMENT_BREAKDOWN_OCCURRED' }));
    await waitFor(() => {
      expect(requests.filter(isMarkRead)).toHaveLength(2);
    });

    const keys = keysOf(requests);
    expect(keys[0]).not.toBe(keys[1]);
    expect(new Set(keys).size).toBe(2);
  });

  it('한 장이 실패해도 다른 장의 성공은 그대로 반영된다', async () => {
    const { user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute(), markReadByIdRoute([7101])),
    );

    await waitForCards();
    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));
    await user.click(screen.getByRole('button', { name: 'EQUIPMENT_BREAKDOWN_OCCURRED' }));

    expect(await screen.findByText(t.writeError.readTitle)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText(t.card.unread)).toHaveLength(1);
    });
    expect(screen.getByRole('button', { name: EVENT_NAME_01 })).toBeInTheDocument();
  });

  it('실패한 카드를 다시 누를 수 있다', async () => {
    const { requests, user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute(), markReadRoute(403)),
    );

    await waitForCards();
    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));

    expect(await screen.findByText(t.writeError.readTitle)).toBeInTheDocument();

    expect(screen.getByRole('button', { name: EVENT_NAME_01 })).not.toHaveAttribute(
      'aria-disabled',
    );

    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));

    await waitFor(() => {
      expect(requests.filter(isMarkRead)).toHaveLength(2);
    });
  });

  it('성공한 카드는 다시 눌러도 나가지 않는다 — 잠금이 아니라 상태로 막는다', async () => {
    const { requests, user } = renderScreen('/?from=2026-08-01&to=2026-08-07');

    await waitForCards();
    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));

    await waitFor(() => {
      expect(screen.getAllByText(t.card.unread)).toHaveLength(1);
    });
    expect(screen.getByRole('button', { name: EVENT_NAME_01 })).not.toHaveAttribute(
      'aria-disabled',
    );

    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));

    expect(requests.filter(isMarkRead)).toHaveLength(1);
  });

  it('「모두 읽음」이 나가는 중에는 카드가 잠긴다', async () => {
    const { requests, release, user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute()),
      '',
      isMarkAllRead,
    );

    await waitForCards();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.actions.markAllRead })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: t.actions.markAllRead }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: EVENT_NAME_01 })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
    });

    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));
    expect(requests.filter(isMarkRead)).toHaveLength(0);

    release();
  });
});

describe('describeMarkAllReadReason', () => {
  it('안 읽은 것이 있으면 열린다', () => {
    expect(describeMarkAllReadReason(false, 3)).toBeUndefined();
  });

  it('안 읽은 수가 0이면 그 사유로 잠근다', () => {
    expect(describeMarkAllReadReason(false, 0)).toBe(t.actionReasons.nothingUnread);
  });

  it('아직 그 수를 받지 못했으면 잠근다 — 없는 근거로 조작을 허락하지 않는다', () => {
    expect(describeMarkAllReadReason(false, undefined)).toBe(t.actionReasons.nothingUnread);
  });

  it('나가는 중이면 그 사유로 잠근다', () => {
    expect(describeMarkAllReadReason(true, 3)).toBe(t.actionReasons.markingAllRead);
  });

  it('둘이 함께 참이면 나가는 중이 이긴다', () => {
    expect(describeMarkAllReadReason(true, 0)).toBe(t.actionReasons.markingAllRead);
    expect(describeMarkAllReadReason(true, undefined)).toBe(t.actionReasons.markingAllRead);
  });
});

describe('NotificationCenterScreen — 실패 진술은 그 알림의 것이다', () => {
  it('다른 카드를 눌러도 앞 카드의 실패 진술이 남는다', async () => {
    const { user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute(), markReadByIdRoute([7101])),
    );

    await waitForCards();
    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));
    expect(await screen.findByText(t.writeError.readTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'EQUIPMENT_BREAKDOWN_OCCURRED' }));

    await waitFor(() => {
      expect(screen.getAllByText(t.card.unread)).toHaveLength(1);
    });
    expect(screen.getByText(t.writeError.readTitle)).toBeInTheDocument();
  });

  it('같은 카드를 다시 누르면 앞 진술이 지워진다', async () => {
    const { release, user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute(), markReadRoute(403)),
      '',
      (request) => isMarkRead(request) && attempts > 0,
    );

    await waitForCards();
    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));
    expect(await screen.findByText(t.writeError.readTitle)).toBeInTheDocument();

    attempts = 1;
    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));

    await waitFor(() => {
      expect(screen.queryByText(t.writeError.readTitle)).not.toBeInTheDocument();
    });

    release();
  });
});

describe('NotificationCenterScreen — 쓰기 실패의 제목', () => {
  it('요청이 실패하면 그 제목으로 선다', async () => {
    const { user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute(), markReadRoute(403)),
    );

    await waitForCards();
    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));

    expect(await screen.findByText(t.writeError.readTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.writeError.readFeedbackTitle)).not.toBeInTheDocument();
  });
});

describe('NotificationCenterScreen — 거둠은 나가는 중에도 진술을 지운다', () => {
  it('다른 카드 쓰기가 나가는 중에도 조건 변경이 앞 실패를 거둔다', async () => {
    let held = 0;
    const { release, user } = renderScreen(
      '/?from=2026-08-01&to=2026-08-07',
      routesWith(listRoute(), markReadByIdRoute([7101])),
      '',
      (request) => {
        if (!isMarkRead(request)) return false;
        held += 1;

        return held > 1;
      },
    );

    await waitForCards();
    await user.click(screen.getByRole('button', { name: EVENT_NAME_01 }));

    expect(await screen.findByText(t.writeError.readTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'EQUIPMENT_BREAKDOWN_OCCURRED' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'EQUIPMENT_BREAKDOWN_OCCURRED' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
    });

    await user.click(screen.getByRole('checkbox', { name: t.fields.unreadOnly }));

    await waitFor(() => {
      expect(screen.queryByText(t.writeError.readTitle)).not.toBeInTheDocument();
    });

    release();
  });
});
