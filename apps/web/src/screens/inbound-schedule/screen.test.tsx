import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';

import { HUB_ACTIONS_ID } from '../../patterns/hub-actions';
import { plantToday } from '../../patterns/plant-time';
import { SessionProvider, type Session } from '../../patterns/session';
import { pickDateRange } from '../../test/date-picker';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import type { UnallocatedLine } from './excess-types';
import {
  excessFixture,
  itemDetailFixtures,
  labelPendingProgress,
  lotProgress,
  partnerFixtures,
  plantFixtures,
  orderFixtures,
  orderSummary,
  progressFixtures,
  scheduleFixtures,
  scheduleLine,
  stageCountsFixture,
  storageLocationFixtures,
} from './fixtures';
import { addDays } from './period';
import { InboundScheduleScreen } from './screen';

const t = messages.inboundSchedule;

const ROUTE = '/logistics/inbound-schedule';
/** server #749 · 장부 P-78 — 입하 예정 = 아직 다 들어오지 않은 P/O 라인. */
/** 왼쪽 표 — P/O 묶음(server #762). */
const LIST_PATH = '/logistics/purchase-orders';
/** 오른쪽 표 — 고른 P/O 의 라인. */
const LINES_PATH = '/logistics/purchase-order-lines';
const PARTNERS_PATH = '/mdm/partners';
const PLANTS_PATH = '/mdm/plants';
const CODE_VALUES_PATH = '/mdm/code-values';
const ITEM_PATH_PREFIX = '/mdm/items/';
/** 초과분 발주 연결(서버 장부 P-115 입하 ↔ P/O 배정) — 계약 밖 경로 셋. */
const EXCESS_PATH = '/logistics/inbound-unallocated';
/** 입고 진행 — 발주 하나의 LOT 단계 · 묶음별 수. */
const PROGRESS_PATH = /^\/logistics\/purchase-orders\/(\d+)\/inbound-progress$/;
const STAGE_COUNTS_PATH = '/logistics/purchase-orders:inbound-stage-counts';

/** 참조 목록이 만드는 표시 이름 —「코드 · 이름」이다. 화면이 이 형태로 푼다. */
const SUPPLIER_LABEL = 'SAMPLE-SUP-01 · 합성 공급사 가';
const ITEM_LABEL = 'SAMPLE-ITEM-01 · 합성 품목 가';

/** 「오늘」은 화면이 공장 달력(`plantToday()`)으로 읽는다 — 픽스처도 같은 기준으로 만든다. */
const TODAY = plantToday();
/** 들어왔을 때의 기간 — 오늘 앞뒤 4주. 첫 조회에 실린다. */
const DEFAULT_PERIOD_SEARCH = `expectedReceiptDateFrom=${addDays(TODAY, -28)}&expectedReceiptDateTo=${addDays(TODAY, 28)}`;
const ROWS = orderFixtures(TODAY);
const LINES = scheduleFixtures(TODAY);

interface RecordedRequest {
  method: string;
  url: URL;
}

/** 요청을 기록하면서 스텁 규칙으로 응답한다. 규칙에 없는 요청은 하네스가 던져 스텁 누락을 드러낸다. */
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
) => ({ items, page: { page: 1, size: 50, total: items.length, ...page } });

const listRoute = (
  items: unknown[] = ROWS,
  page?: Partial<{ page: number; size: number; total: number }>,
): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: () => jsonResponse(listBody(items, page)),
});

const failingListRoute = (status: number): StubRoute => ({
  match: (request) => isGet(request, LIST_PATH),
  respond: () => jsonResponse({ message: '' }, { status }),
});

const lookupRoute = (pathname: string, items: unknown[]): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse(listBody(items)),
});

const failingLookupRoute = (pathname: string): StubRoute => ({
  match: (request) => isGet(request, pathname),
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
});

/** 품목은 번호로 하나씩 푼다. 픽스처에 없는 번호는 404 — 「목록에 없음」 갈래다. */
const itemDetailRoute = (): StubRoute => ({
  match: (request) =>
    request.method === 'GET' && new URL(request.url).pathname.startsWith(ITEM_PATH_PREFIX),
  respond: (request) => {
    const itemId = Number(new URL(request.url).pathname.slice(ITEM_PATH_PREFIX.length));
    const found = itemDetailFixtures[itemId];

    return found === undefined
      ? jsonResponse({ message: '' }, { status: 404 })
      : jsonResponse(found);
  },
});

const failingItemDetailRoute = (): StubRoute => ({
  match: (request) =>
    request.method === 'GET' && new URL(request.url).pathname.startsWith(ITEM_PATH_PREFIX),
  respond: () => jsonResponse({ message: '' }, { status: 500 }),
});

/** 공통코드 `SL_TYPE` 만 받는다 — 다른 그룹을 부르면 스텁 누락으로 드러난다. */
const storageLocationRoute = (): StubRoute => ({
  match: (request) =>
    isGet(request, CODE_VALUES_PATH) &&
    new URL(request.url).searchParams.get('codeGroupCode') === 'SL_TYPE',
  respond: () => jsonResponse(listBody(storageLocationFixtures)),
});

/** 참조 다섯. 화면이 이름으로 풀 수 있는 정상 상태다. */
/** 고른 P/O 의 라인 — `purchaseOrderId` 로 거른다. */
const linesRoute = (lines: unknown[] = LINES): StubRoute => ({
  match: (request) => isGet(request, LINES_PATH),
  respond: (request) => {
    const id = Number(new URL(request.url).searchParams.get('purchaseOrderId'));

    return jsonResponse(
      listBody(
        lines.filter((line) => (line as { purchaseOrderId: number }).purchaseOrderId === id),
      ),
    );
  },
});

/** 초과분이 남은 입하 줄 목록(서버 「미배정」). 기본은 비어 있다. */
const excessListRoute = (unlinked: UnallocatedLine[] = []): StubRoute => ({
  match: (request) => isGet(request, EXCESS_PATH),
  respond: () => jsonResponse(listBody(unlinked)),
});

const failingExcessListRoute = (status: number): StubRoute => ({
  match: (request) => isGet(request, EXCESS_PATH),
  respond: () => jsonResponse({ message: '' }, { status }),
});

/** 발주 7101 의 LOT 진행. 다른 발주는 비어 있다. */
const progressRoute = (items: unknown[] = progressFixtures): StubRoute => ({
  match: (request) => request.method === 'GET' && PROGRESS_PATH.test(new URL(request.url).pathname),
  respond: (request) => {
    const id = Number(PROGRESS_PATH.exec(new URL(request.url).pathname)?.[1]);

    return jsonResponse({ items: id === 7101 ? items : [] });
  },
});

const failingProgressRoute = (status: number): StubRoute => ({
  match: (request) => request.method === 'GET' && PROGRESS_PATH.test(new URL(request.url).pathname),
  respond: () => jsonResponse({ message: '' }, { status }),
});

const stageCountsRoute = (counts: unknown = stageCountsFixture): StubRoute => ({
  match: (request) => isGet(request, STAGE_COUNTS_PATH),
  respond: () => jsonResponse({ counts }),
});

const failingStageCountsRoute = (status: number): StubRoute => ({
  match: (request) => isGet(request, STAGE_COUNTS_PATH),
  respond: () => jsonResponse({ message: '' }, { status }),
});

/**
 * 참조 다섯 + **앞선 서버**(진행 경로를 모른다 — 404). 지금까지의 시험은 모두 이 상태에서 돈다 —
 * 진행 자료가 있는 상태는 `progressRoutes()` 를 **앞에** 둔다(먼저 맞는 규칙이 이긴다).
 */
const lookupRoutes = (): StubRoute[] => [
  linesRoute(),
  excessListRoute(),
  failingProgressRoute(404),
  failingStageCountsRoute(404),
  lookupRoute(PARTNERS_PATH, partnerFixtures),
  lookupRoute(PLANTS_PATH, plantFixtures),
  storageLocationRoute(),
  itemDetailRoute(),
];

/** 주소가 실제로 어떻게 바뀌는지 본다. */
const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

/** 한 칸 뒤로 간다 — 기억 라우터는 `window.history.back()`이 닿지 않는다. */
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
  routes: StubRoute[],
  search = '',
  session: Session = SYNTHETIC_SESSION,
): { requests: RecordedRequest[]; user: ReturnType<typeof userEvent.setup> } => {
  const { fetch, requests } = createRecordingFetch(routes);

  renderWithProviders(
    <SessionProvider>
      {/* 셸의 탭 막대 오른쪽 자리 — 단계 칩이 여기 선다. */}
      <div id={HUB_ACTIONS_ID} />
      <InboundScheduleScreen />
      <LocationProbe />
      <BackProbe />
    </SessionProvider>,
    { fetch, route: `${ROUTE}${search}`, session },
  );

  return { requests, user: userEvent.setup() };
};

const requestsTo = (requests: RecordedRequest[], pathname: string): RecordedRequest[] =>
  requests.filter((request) => request.url.pathname === pathname);

const currentLocation = (): string => screen.getByTestId('location').textContent ?? '';

/** 왼쪽 P/O 묶음 표. 발주를 고르면 오른쪽에도 표가 생기므로 구획 안에서 찾는다. */
const listTable = (): HTMLElement =>
  within(screen.getByRole('region', { name: t.panes.orders })).getByRole('table');

/** 오른쪽 라인 구획. */
const linesPane = (): HTMLElement => screen.getByRole('region', { name: t.panes.lines });

/** 「조건 더보기」(오늘 도착 · 지연 · 공장 · 발주번호 · 미완료만)는 접혀 있다 — 그 칸을 쓰는 시험은 먼저 편다. */
const openDetail = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
};

/** 그 행의 칸 글자를 열 순서대로 낸다. 코드 열·이름 열이 나뉘어 있어 칸 단위로 봐야 읽힌다. */
const cellsOf = (row: HTMLElement): (string | null)[] =>
  within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);

/** 발주번호로 그 행을 찾는다. */
const rowOf = (purchaseOrderNo: string): HTMLElement => {
  const row = within(listTable()).getByText(purchaseOrderNo).closest('tr');
  if (row === null) throw new Error(`${purchaseOrderNo} 행이 없습니다`);

  return row;
};

describe('InboundScheduleScreen — 첫 진입 조회', () => {
  /*
   * **조건이 하나도 없어도 조회한다.** 기본 조건(미완료만)은 서버 기본이라 질의에 싣지 않는다.
   */
  it('들어오면 오늘 앞뒤 4주 납기로 1회 조회한다', async () => {
    const { requests } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');

    const list = requestsTo(requests, LIST_PATH);

    expect(list).toHaveLength(1);
    // 기본 기간(사용자 지시 2026-10-21)과 쪽 크기만 실린다 — 한 쪽 20줄(사용자 지시 2026-10-20).
    expect(list[0]?.url.search).toBe(`?${DEFAULT_PERIOD_SEARCH}&size=20`);
  });

  /* ASN 경로는 고객사가 쓰지 않아 늘 비어 있었다(server #741) — 더는 부르지 않는다. */
  it('ASN 경로를 부르지 않는다', async () => {
    const { requests } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');

    expect(requests.some((request) => request.url.pathname.includes('/asns'))).toBe(false);
  });

  it('기본 조건을 주소에 심지 않는다', async () => {
    renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');

    expect(currentLocation()).toBe(ROUTE);
  });

  it('이름은 셸의 탭 막대가 세우고 화면은 제목 · 경로 표시를 두지 않는다', async () => {
    renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');

    // 사용자 지시(2026-10-21) — 이름은 한 곳만. 2026-10-28 탭 묶음(입고 관리 · 초과분 발주 연결)부터는 셸의 탭 막대가 그 자리다.
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(
      screen.queryByRole('navigation', { name: messages.common.shell.breadcrumb }),
    ).not.toBeInTheDocument();
  });

  it('라인마다 한 행이 그려지고 배너가 없다', async () => {
    renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');

    expect(within(listTable()).getAllByRole('row')).toHaveLength(ROWS.length + 1);
    expect(screen.queryByText(messages.httpError.loadTitle)).not.toBeInTheDocument();
  });

  /* 이 화면은 조회 전용이다. */
  it('쓰기 요청을 하나도 보내지 않는다', async () => {
    const { requests } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');

    expect(requests.every((request) => request.method === 'GET')).toBe(true);
  });
});

describe('InboundScheduleScreen — 조건과 주소', () => {
  it('주소의 조건이 요청 쿼리에 그대로 실린다', async () => {
    const { requests } = renderScreen(
      [listRoute(), ...lookupRoutes()],
      '?from=2026-10-01&to=2026-10-31&supplier=8101&plant=8201&item=8301&q=SAMPLE-PO&open=0&overdue=1',
    );

    await screen.findByText('SAMPLE-PO-0001');

    const query = requestsTo(requests, LIST_PATH)[0]?.url.searchParams;

    expect(Object.fromEntries(query ?? [])).toEqual({
      size: '20',
      // 지연은 납기 기간을 싣지 않는다(사용자 지시 2026-10-21).
      supplierId: '8101',
      plantId: '8201',
      itemId: '8301',
      q: 'SAMPLE-PO',
      openOnly: 'false',
      overdueOnly: 'true',
    });
  });

  it('발주번호를 검색하면 주소와 요청에 함께 나타난다', async () => {
    const { requests, user } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');
    await openDetail(user);
    await user.type(screen.getByLabelText(t.fields.q), 'SAMPLE-PO-0002');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    });

    expect(currentLocation()).toContain('q=SAMPLE-PO-0002');
    expect(requestsTo(requests, LIST_PATH)[1]?.url.searchParams.get('q')).toBe('SAMPLE-PO-0002');
  });

  /* 같은 조건이 두 곳에 있지 않게 — 지연은 빠른 조회 줄에만 있다(사용자 지시 2026-10-21). */
  it('상세 조건에는 「납기 지난 것만」이 없다', async () => {
    const { user } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');
    await openDetail(user);

    expect(screen.queryByRole('checkbox', { name: t.fields.overdueOnly })).not.toBeInTheDocument();
  });

  it('「미완료만」을 끄고 조회하면 openOnly=false 가 실린다', async () => {
    const { requests, user } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');
    await openDetail(user);

    const openOnly = screen.getByRole('checkbox', { name: t.fields.openOnly });
    expect(openOnly).toBeChecked();

    await user.click(openOnly);
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(2);
    });

    expect(currentLocation()).toBe(`${ROUTE}?open=0`);
    expect(requestsTo(requests, LIST_PATH)[1]?.url.searchParams.get('openOnly')).toBe('false');
  });

  /* 조작 한 번에 주소 갱신도 한 번이다 — 조건과 쪽을 따로 갱신하면 뒤로가기 기록이 두 칸 는다. */
  it('조회하면 첫 쪽으로 돌아가고 히스토리가 한 칸만 는다', async () => {
    const { user } = renderScreen([listRoute(ROWS, { total: 120 }), ...lookupRoutes()], '?page=2');

    await screen.findByText('SAMPLE-PO-0001');
    await openDetail(user);
    await user.type(screen.getByLabelText(t.fields.q), 'SAMPLE');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=SAMPLE`);
    });

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?page=2`);
    });
  });

  /* 정수가 아닌 번호를 그대로 보내면 조회 전체가 400으로 실패한다. */
  it('정수가 아닌 참조 조건은 버리고 조회한다', async () => {
    const { requests } = renderScreen(
      [listRoute(), ...lookupRoutes()],
      '?supplier=abc&plant=-1&item=1.5&page=0',
    );

    await screen.findByText('SAMPLE-PO-0001');

    expect(requestsTo(requests, LIST_PATH)[0]?.url.search).toBe(
      `?${DEFAULT_PERIOD_SEARCH}&size=20`,
    );
  });

  /*
   * **없는 날짜는 보내지 않는다.** 서버가 400 `INVALID` 로 막는다 — 사용자에게는
   * 「조회가 늘 실패한다」로만 보인다. 사유는 조건 줄이 밝힌다.
   */
  it('없는 날짜가 주소에 있으면 요청을 보내지 않고 「조회하지 않았다」를 낸다', async () => {
    const { requests } = renderScreen([listRoute(), ...lookupRoutes()], '?from=2026-02-31');

    await screen.findByText(t.reasons.periodInvalid);

    expect(requestsTo(requests, LIST_PATH)).toHaveLength(0);
    expect(screen.getByText(t.empty.notQueriedTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
  });

  it('뒤집힌 기간도 요청을 보내지 않는다', async () => {
    const { requests } = renderScreen(
      [listRoute(), ...lookupRoutes()],
      '?from=2026-10-31&to=2026-10-01',
    );

    await screen.findByText(t.reasons.periodReversed);

    expect(requestsTo(requests, LIST_PATH)).toHaveLength(0);
  });

  /* 공급업체 · 품목은 조건 줄의 선택 칸이 값을 보인다 — 칩은 접힌 칸(공장)뿐이다(C-6 · 2026-11-30). */
  it('접힌 조건만 이름으로 칩이 되고, 칩을 지우면 그 조건만 풀린다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(), ...lookupRoutes()],
      '?supplier=8101&plant=8201&item=8301',
    );

    expect(
      await screen.findByText(t.filters.chipPlant('SAMPLE-PLT-01 · 합성 공장 가')),
    ).toBeInTheDocument();
    /* 품목은 칩이 아니라 선택 칸에 고른 이름으로 보인다. */
    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: t.quick.item })).toHaveTextContent(ITEM_LABEL);
    });
    expect(screen.queryByText(t.filters.chipItem(ITEM_LABEL))).not.toBeInTheDocument();
    expect(screen.queryByText(new RegExp(SUPPLIER_LABEL))).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.filters.chipRemovePlant }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?supplier=8101&item=8301`);
    });

    expect(requestsTo(requests, LIST_PATH).at(-1)?.url.searchParams.has('plantId')).toBe(false);
  });

  it('초기화하면 기본 조건으로 돌아가고, 초기화 단추도 거둔다', async () => {
    const { user } = renderScreen(
      [listRoute(), ...lookupRoutes()],
      '?from=2026-10-01&supplier=8101&open=0&overdue=1&page=2',
    );

    await screen.findByText('SAMPLE-PO-0001');
    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
    expect(screen.queryByRole('button', { name: messages.common.reset })).not.toBeInTheDocument();

    await openDetail(user);

    expect(screen.getByRole('checkbox', { name: t.fields.openOnly })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: t.quick.overdue })).not.toBeChecked();
  });

  /* C-6 — 처음 조건 그대로면 「초기화」가 할 일이 없다. 칸을 고치거나 다른 조건이 걸리면 그때 보인다. */
  it('초기화는 처음 조건에서는 없고, 조건을 고치면 나타난다', async () => {
    const { user } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');
    expect(screen.queryByRole('button', { name: messages.common.reset })).not.toBeInTheDocument();

    await openDetail(user);
    await user.type(screen.getByLabelText(t.fields.q), 'S');

    expect(screen.getByRole('button', { name: messages.common.reset })).toBeInTheDocument();
  });
});

describe('InboundScheduleScreen — 표의 칸', () => {
  it('발주번호 칸에는 발주번호만 있다 — ERP 발주번호를 덧붙이지 않는다', async () => {
    renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');

    expect(rowOf('SAMPLE-PO-0001')).not.toHaveTextContent('SAMPLE-ERP-0001');
    expect(cellsOf(rowOf('SAMPLE-PO-0001'))[2]).toBe('SAMPLE-PO-0001');
  });

  it('상태는 지연·정상 둘만 보인다', async () => {
    renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');

    // 사용자 지시(2026-10-21) — 미착수·부분 입하는 왼쪽 표에서 말하지 않는다.
    expect(cellsOf(rowOf('SAMPLE-PO-0001'))[0]).toBe(t.values.overdue);
    expect(cellsOf(rowOf('SAMPLE-PO-0002'))[0]).toBe(t.values.onTrack);
    // 끝난 발주(취소·입하 완료)는 「—」 — 지연·정상 둘만 말한다.
    expect(cellsOf(rowOf('SAMPLE-PO-0003'))[0]).toBe(t.values.empty);
    expect(cellsOf(rowOf('SAMPLE-PO-0004'))[0]).toBe(t.values.empty);
  });

  /*
   * **지연 = 남은 수량이 있고 납기가 공장 현지 오늘보다 앞섬**(서버 `overdueOnly` 와 같은 기준).
   * 7301(어제·미착수)만 지연이다 — 7302(오늘)는 당일이라, 7303(어제)은 취소라, 7304는 다 들어와서 아니다.
   */
  it('지연 표식은 납기가 지났고 남은 수량이 있는 라인에만 붙는다', async () => {
    renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');

    expect(within(listTable()).getAllByText(t.values.overdue)).toHaveLength(1);
  });

  it('납기가 없으면 그렇다고 쓴다', async () => {
    renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');

    expect(rowOf('SAMPLE-PO-0004')).toHaveTextContent(t.values.noDueDate);
  });

  /* 창고는 공통코드 `SL_TYPE` 이름으로 — 없으면 코드를 그대로, 비었으면 대시. */

  /* 품목은 번호로 하나씩 푼다 — 같은 품목이면 요청도 하나다. */
});

/** 발주 7101 의 라인 — 미착수 100 하나. */
const RECEIVE_LINES = [scheduleLine({ expectedReceiptDate: TODAY })];

/*
 * 입하 등록 — **005 부터 웹에서 받지 않는다**(FR-036 · T059 · screens/W-01-09.md). 옛 라인 표 입하 등록(체크 일괄 · 행 수량
 * 입력 · 확인 창 · `:per-line`)을 걷고, 그 자리에 「입하는 PDA 에서」 안내 한 줄만 선다.
 */
describe('InboundScheduleScreen — 입하 등록(라인 표)', () => {
  it('FR-036 라인 표에 입하 등록(체크 · 행 수량 입력 · 등록 단추)이 없다', async () => {
    const { requests } = renderScreen(
      [linesRoute(RECEIVE_LINES), listRoute(), ...lookupRoutes()],
      '?po=7101',
    );

    await within(linesPane()).findByText('SAMPLE-ITEM-01');

    expect(within(linesPane()).queryByRole('checkbox')).toBeNull();
    expect(within(linesPane()).queryByRole('textbox')).toBeNull();
    expect(requests.every((request) => request.method === 'GET')).toBe(true);
  });

  /* 「자재 입고 처리」는 발주를 주소로 받지 않는다 — 열어도 그 발주가 서지 않아 바로가기를 두지 않는다. */
  it('「자재 입고 처리」 바로가기는 두지 않는다', async () => {
    renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');

    const hrefs = within(listTable())
      .queryAllByRole('link')
      .map((link) => link.getAttribute('href') ?? '');

    expect(hrefs.some((href) => href.startsWith('/logistics/goods-receipt'))).toBe(false);
  });
});

describe('InboundScheduleScreen — 쪽 이동과 빈 상태', () => {
  it('쪽을 옮기면 주소와 요청이 함께 바뀐다', async () => {
    const { requests, user } = renderScreen([listRoute(ROWS, { total: 120 }), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');
    await user.click(screen.getByRole('button', { name: t.actions.nextPage }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?page=2`);
    });

    expect(requestsTo(requests, LIST_PATH)[1]?.url.searchParams.get('page')).toBe('2');
  });

  it('쪽 밖이면 첫 쪽으로 가는 안내가 보인다', async () => {
    const { user } = renderScreen(
      [listRoute([], { page: 9, total: 45 }), ...lookupRoutes()],
      '?page=9',
    );

    await screen.findByText(t.empty.beyondLastTitle);
    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  it('조회했는데 0건이면 「결과 없음」이다', async () => {
    renderScreen([listRoute([], { total: 0 }), ...lookupRoutes()]);

    expect(await screen.findByText(t.empty.noResultTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.notQueriedTitle)).not.toBeInTheDocument();
  });
});

describe('InboundScheduleScreen — 조회 실패', () => {
  /* 실패를 「없습니다」로 보이면 사용자가 자료가 없는 줄 안다. */
  it('조회에 실패하면 배너와 다시 시도가 나오고 빈 상태 안내는 나오지 않는다', async () => {
    const { requests, user } = renderScreen([failingListRoute(500), ...lookupRoutes()]);

    await screen.findByText(messages.httpError.loadTitle);

    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
    // 조건을 고칠 수단은 남는다.
    expect(
      screen.getByRole('button', { name: messages.common.filterMore.open }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(t.quick.item)).toBeInTheDocument();

    const before = requestsTo(requests, LIST_PATH).length;
    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH).length).toBeGreaterThan(before);
    });
  });

  it('권한이 없으면 다시 시도를 내지 않는다', async () => {
    renderScreen([failingListRoute(403), ...lookupRoutes()]);

    await screen.findByText(messages.httpError.forbidden);

    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });
});

describe('InboundScheduleScreen — 두 표', () => {
  it('왼쪽 발주 묶음 표와 오른쪽 라인 구획이 따로 있고, 조건 구획에는 표가 없다', async () => {
    const { user } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');
    await openDetail(user);

    const filterPane = screen.getByRole('region', { name: t.panes.filter });
    expect(within(filterPane).getByRole('button', { name: messages.common.search })).toBeVisible();
    expect(within(filterPane).queryByRole('table')).not.toBeInTheDocument();
    expect(listTable()).toBeInTheDocument();
    // 고르기 전에는 오른쪽이 「고르세요」다.
    expect(within(linesPane()).getByText(t.empty.noOrderTitle)).toBeInTheDocument();
  });

  it('발주 줄의 아무 칸이나 누르면 그 발주의 상세가 보인다', async () => {
    const { user } = renderScreen([listRoute(), linesRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0002');
    await user.click(within(rowOf('SAMPLE-PO-0002')).getByText('합성 공급사 다'));

    await waitFor(() => {
      expect(currentLocation()).toContain('po=7102');
    });
    expect(within(linesPane()).getByText('SAMPLE-PO-0002')).toBeInTheDocument();
  });

  it('고른 발주 줄을 다시 누르면 고르기를 풀고 오른쪽이 「고르세요」로 돌아간다', async () => {
    const { user } = renderScreen([listRoute(), linesRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0002');
    await user.click(within(rowOf('SAMPLE-PO-0002')).getByText('합성 공급사 다'));
    await waitFor(() => {
      expect(currentLocation()).toContain('po=7102');
    });

    await user.click(within(rowOf('SAMPLE-PO-0002')).getByText('합성 공급사 다'));

    await waitFor(() => {
      expect(currentLocation()).not.toContain('po=7102');
    });
    expect(within(linesPane()).getByText(t.empty.noOrderTitle)).toBeInTheDocument();
  });

  it('왼쪽 표는 상태·납기·발주번호·진행·공급사명·미입고 품목이다', async () => {
    renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');

    expect(
      within(listTable())
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      t.table.receiptStatus,
      t.table.expectedReceiptDate,
      t.table.purchaseOrderNo,
      t.table.progress,
      t.table.supplierName,
      t.table.openLines,
      t.table.orderDate,
    ]);
    expect(cellsOf(rowOf('SAMPLE-PO-0002')).slice(4, 6)).toEqual(['합성 공급사 다', '1 / 3']);
    // 납기는 YYYY.MM.DD(사용자 지시 2026-10-21).
    expect(cellsOf(rowOf('SAMPLE-PO-0002'))[1]).toMatch(/^\d{4}\.\d{2}\.\d{2}$/);
  });

  it('발주번호를 누르면 주소에 실리고 오른쪽에 그 발주의 라인이 다 보인다', async () => {
    const { requests, user } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');
    await user.click(screen.getByRole('button', { name: t.actions.selectOrder('SAMPLE-PO-0002') }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?po=7102`);
    });
    expect(
      screen.getByRole('button', { name: t.actions.selectOrder('SAMPLE-PO-0002') }),
    ).toHaveAttribute('aria-current', 'true');

    const lineRequest = requestsTo(requests, LINES_PATH).at(-1);
    // 다 들어온 라인까지 보이도록 미완료만을 끈다(서버 기본은 미완료만).
    expect(Object.fromEntries(lineRequest?.url.searchParams ?? [])).toEqual({
      purchaseOrderId: '7102',
      openOnly: 'false',
      size: '200',
    });

    const lineTable = await within(linesPane()).findByRole('table');
    expect(
      within(lineTable)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      /* 체크 열은 없다 — 005 부터 웹에서 입하를 받지 않는다(FR-036). */
      t.table.receiptStatus,
      t.table.lineNo,
      t.table.itemCode,
      t.table.itemName,
      t.table.orderedQty,
      t.table.receivedQty,
      t.table.remainingQty,
      t.table.uom,
      t.table.storageLocation,
    ]);
    // 7302 — 부분 입하 · 창고 없음. 이름 칸은 라인 응답에서 온다(품목을 따로 부르지 않는다).
    expect(cellsOf(within(lineTable).getAllByRole('row')[1] as HTMLElement)).toEqual([
      t.receiptStatus.PARTIAL,
      '2',
      'SAMPLE-ITEM-01',
      '합성 품목 가',
      '50',
      '20',
      '30',
      'SAMPLE-EA',
      t.values.empty,
    ]);
    expect(requests.some((request) => request.url.pathname.startsWith(ITEM_PATH_PREFIX))).toBe(
      false,
    );
  });

  it('결과가 하나뿐이면 저절로 골라 라인을 보인다', async () => {
    renderScreen([listRoute(ROWS.slice(0, 1)), ...lookupRoutes()]);

    expect(await within(linesPane()).findByText('SAMPLE-ITEM-01')).toBeInTheDocument();
  });

  it('창고는 이름으로 풀고, 이름이 없으면 코드다', async () => {
    renderScreen(
      [
        listRoute(),
        linesRoute([
          scheduleLine({ purchaseOrderLineId: 7311, lineNo: 1 }),
          scheduleLine({
            purchaseOrderLineId: 7312,
            lineNo: 2,
            erpStorageLocationCode: 'SAMPLE-SL9',
          }),
        ]),
        ...lookupRoutes(),
      ],
      '?po=7101',
    );

    await within(linesPane()).findAllByText('SAMPLE-ITEM-01');

    await waitFor(() => {
      expect(within(linesPane()).getByText('합성 자재창고')).toBeInTheDocument();
    });
    expect(within(linesPane()).getByText('SAMPLE-SL9')).toBeInTheDocument();
  });

  it('품목코드로 찾았으면 오른쪽에서 그 품목 라인을 표시한다', async () => {
    renderScreen(
      [
        listRoute(ROWS.slice(0, 1)),
        linesRoute([
          scheduleLine({ purchaseOrderLineId: 7311, lineNo: 1 }),
          scheduleLine({
            purchaseOrderLineId: 7312,
            lineNo: 2,
            itemId: 8302,
            itemCode: 'SAMPLE-ITEM-02',
          }),
        ]),
        ...lookupRoutes(),
      ],
      '?item=8301',
    );

    await within(linesPane()).findByText('SAMPLE-ITEM-02');

    const marked = within(linesPane()).getAllByText(t.values.matchedLine);
    expect(marked).toHaveLength(1);
    expect(marked[0]?.closest('tr')).toHaveTextContent('SAMPLE-ITEM-01');
  });

  /* 공급업체 칸은 펼칠 때 쪽 단위로 받는다(사용자 지시 2026-10-29) — 못 받으면 펼친 목록 안에서 알린다. */
  it('공급사 목록을 못 받으면 공급업체 칸을 펼쳤을 때 알린다', async () => {
    const { user } = renderScreen([
      listRoute(),
      failingLookupRoute(PARTNERS_PATH),
      ...lookupRoutes(),
    ]);

    await user.click(screen.getByRole('combobox', { name: t.quick.supplier }));

    expect(await screen.findByText(messages.common.selectLoadFailed)).toBeInTheDocument();
  });

  /* #44 — 두 표 어디에도 내부 번호(7100·7300·8100대)가 글자로 서지 않는다. */
  it('표에 내부 번호가 보이지 않는다', async () => {
    renderScreen([listRoute(), ...lookupRoutes()], '?po=7101');

    await within(linesPane()).findByText('SAMPLE-ITEM-01');

    const text = `${listTable().textContent ?? ''}${linesPane().textContent ?? ''}`;
    expect(text).not.toMatch(/\b(71\d\d|73\d\d|8[1-5]\d\d)\b/);
  });
});

describe('InboundScheduleScreen — 빠른 조회', () => {
  const ITEMS_PATH = '/mdm/items';

  /** 품목 검색(`GET /mdm/items?q=`) — 스캔 값이 품목코드라고 보고 찾는다. */
  const itemSearchRoute = (items: unknown[]): StubRoute => ({
    match: (request) => isGet(request, ITEMS_PATH),
    respond: () => jsonResponse(listBody(items)),
  });

  const itemRow = (itemId: number, itemCode: string) => ({
    itemId,
    itemCode,
    itemName: '합성 품목',
    itemTypeCode: 'RAW',
    isActive: true,
  });

  /*
   * 품목은 팝업 없이 칸에서 바로 찾는다(사용자 지시 2026-11-30) — 공급업체와 같은 선택 칸이다. 펼친 목록 맨 위 검색창에
   * 친 말은 서버로 가고, 고르는 즉시 조회한다.
   */
  it('품목 선택 칸에서 고르면 바로 그 품목으로 조회한다', async () => {
    const { requests, user } = renderScreen([
      listRoute(),
      itemSearchRoute([itemRow(8302, 'SAMPLE-ITEM-012'), itemRow(8301, 'SAMPLE-ITEM-01')]),
      ...lookupRoutes(),
    ]);

    await screen.findByText('SAMPLE-PO-0001');
    await user.click(screen.getByRole('combobox', { name: t.quick.item }));
    await user.click(await screen.findByRole('option', { name: 'SAMPLE-ITEM-01 · 합성 품목' }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?item=8301`);
    });
    expect(requestsTo(requests, LIST_PATH).at(-1)?.url.searchParams.get('itemId')).toBe('8301');
  });

  it('품목 칸은 검색창이 든 선택 칸이다 — 품목 선택 창을 열지 않는다', async () => {
    const { user } = renderScreen([
      listRoute(),
      itemSearchRoute([itemRow(8301, 'SAMPLE-ITEM-01A'), itemRow(8302, 'SAMPLE-ITEM-01B')]),
      ...lookupRoutes(),
    ]);

    await screen.findByText('SAMPLE-PO-0001');
    const item = screen.getByRole('combobox', { name: t.quick.item });
    await user.click(item);

    expect(
      await screen.findByRole('option', { name: 'SAMPLE-ITEM-01A · 합성 품목' }),
    ).toBeVisible();
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('공급업체 선택 칸에서 고르면 바로 그 공급사로 조회한다', async () => {
    const { user } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');
    // 다른 선택 칸과 같은 선택 칸이다(사용자 지시 2026-10-28) — 펼쳐서 줄을 고른다.
    await user.click(screen.getByRole('combobox', { name: t.quick.supplier }));
    await user.click(await screen.findByRole('option', { name: new RegExp(`${SUPPLIER_LABEL}$`) }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?supplier=8101`);
    });
  });

  it('「오늘 도착」 확인칸은 납기를 오늘 하루로 걸고, 끄면 기본 기간으로 돌아간다', async () => {
    const { user } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');
    await openDetail(user);
    await user.click(screen.getByRole('checkbox', { name: t.quick.today }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?from=${TODAY}&to=${TODAY}`);
    });
    expect(screen.getByRole('checkbox', { name: t.quick.today })).toBeChecked();

    // 풀면 기본 기간(오늘 앞뒤 4주)으로 돌아간다 — 기본은 주소에 적지 않는다.
    await user.click(screen.getByRole('checkbox', { name: t.quick.today }));
    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });

  /* 날짜만 「조회」를 기다리면 뒤이은 품목코드 조회가 옛 기간으로 나간다(2026-10-21 보고). */
  it('납기를 바꾸면 조회 단추 없이 바로 그 기간으로 조회한다', async () => {
    const { requests, user } = renderScreen([listRoute(), ...lookupRoutes()]);
    const from = addDays(TODAY, 1);
    const to = addDays(TODAY, 3);

    await screen.findByText('SAMPLE-PO-0001');
    // 납기는 한 칸(기간 달력)이다 — 시작과 끝을 함께 골라야 값이 나간다(C-12).
    await pickDateRange(
      user,
      screen.getByLabelText(t.fields.periodFrom),
      screen.getByLabelText(t.fields.periodTo),
      from,
      to,
    );

    await waitFor(() => {
      const query = requestsTo(requests, LIST_PATH).at(-1)?.url.searchParams;
      expect(query?.get('expectedReceiptDateFrom')).toBe(from);
      expect(query?.get('expectedReceiptDateTo')).toBe(to);
    });
    expect(currentLocation()).toBe(`${ROUTE}?from=${from}&to=${to}`);
  });

  /* 지연은 납기와 상관없이 늦은 발주 전부라, 켜져 있는 동안 납기 칸을 잠근다. */
  it('지연이 걸려 있으면 납기 칸이 잠긴다', async () => {
    renderScreen([listRoute(), ...lookupRoutes()], '?overdue=1');

    await screen.findByText('SAMPLE-PO-0001');

    expect(screen.getByLabelText(t.fields.periodFrom)).toBeDisabled();
    expect(screen.getByLabelText(t.fields.periodTo)).toBeDisabled();
  });

  it('「지연」은 켜는 즉시 납기 기간과 상관없이 지연만 조회한다', async () => {
    const { requests, user } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');
    await openDetail(user);
    await user.click(screen.getByRole('checkbox', { name: t.quick.overdue }));

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH).at(-1)?.url.search).toBe('?overdueOnly=true&size=20');
    });
  });

  /* C-6 — 조건 더보기는 늘 접힌 채로 열고, 접힌 칸에 걸린 조건은 칩이 알린다. 칩의 ×는 그 조건만 풀고 바로 다시 조회한다. */
  it('조건 더보기는 접힌 채로 들어오고, 접힌 칸에 걸린 조건은 칩으로 보인다', async () => {
    const { user } = renderScreen([listRoute(), ...lookupRoutes()], `?q=SAMPLE&overdue=1`);

    await screen.findByText('SAMPLE-PO-0001');

    expect(screen.getByRole('button', { name: messages.common.filterMore.open })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('checkbox', { name: t.quick.today })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: t.fields.openOnly })).not.toBeInTheDocument();
    expect(screen.getByText(t.filters.chipQ('SAMPLE'))).toBeInTheDocument();
    // 「지연」은 표의 상태 칸에도 있는 글자라 칩은 × 이름으로 찾는다.
    expect(screen.getByRole('button', { name: t.filters.chipRemoveOverdue })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.filters.chipRemoveOverdue }));

    await waitFor(() => {
      expect(currentLocation()).toBe(`${ROUTE}?q=SAMPLE`);
    });

    // 펼치면 칸에 값이 보이므로 칩을 거둔다.
    await openDetail(user);

    expect(screen.getByLabelText(t.fields.q)).toBeVisible();
    expect(screen.queryByText(t.filters.chipQ('SAMPLE'))).not.toBeInTheDocument();
  });

  it('「미완료만」을 끈 조건은 접혀 있어도 칩으로 보이고, ×로 다시 켠다', async () => {
    const { user } = renderScreen([listRoute(), ...lookupRoutes()], '?open=0');

    await screen.findByText('SAMPLE-PO-0001');
    await user.click(screen.getByRole('button', { name: t.filters.chipRemoveOpenOnlyOff }));

    await waitFor(() => {
      expect(currentLocation()).toBe(ROUTE);
    });
  });
});

describe('InboundScheduleScreen — 발주일과 폭 조절', () => {
  it('발주 목록 마지막 열과 상세 머리에 발주일이 YYYY.MM.DD 로 보인다', async () => {
    const { user } = renderScreen([listRoute(), linesRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0002');
    expect(cellsOf(rowOf('SAMPLE-PO-0002')).at(-1)).toMatch(/^\d{4}\.\d{2}\.\d{2}$/);

    await user.click(within(rowOf('SAMPLE-PO-0002')).getByText('합성 공급사 다'));

    const head = await within(linesPane()).findByText(t.detail.orderDate);
    expect(head.nextElementSibling?.textContent).toMatch(/^\d{4}\.\d{2}\.\d{2}$/);
  });

  it('두 표 사이 막대를 키보드로 옮기면 비율이 바뀐다', async () => {
    const { user } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');
    const splitter = screen.getByRole('separator', { name: t.splitter });
    const before = Number(splitter.getAttribute('aria-valuenow'));

    splitter.focus();
    await user.keyboard('{ArrowRight}{ArrowRight}');

    expect(Number(splitter.getAttribute('aria-valuenow'))).toBe(before + 4);
  });
});

describe('InboundScheduleScreen — 초과분 발주 연결(둘째 탭으로 건너감)', () => {
  const te = t.excess;
  const QTY = '30 SAMPLE-EA';

  it.each([403, 404])('초과분 경로가 %i 이면 「초과분」 칸이 서지 않는다', async (status) => {
    renderScreen([failingExcessListRoute(status), listRoute(), ...lookupRoutes()], '?po=7101');

    await within(linesPane()).findByText('SAMPLE-ITEM-01');

    expect(within(linesPane()).queryByRole('columnheader', { name: te.lineColumn })).toBeNull();
  });

  it('맞는 초과분이 없는 발주에는 「초과분」 칸이 서지 않는다', async () => {
    const { requests } = renderScreen(
      [excessListRoute([excessFixture({ itemId: 8999 })]), listRoute(), ...lookupRoutes()],
      '?po=7101',
    );

    await within(linesPane()).findByText('SAMPLE-ITEM-01');
    await waitFor(() => {
      expect(requestsTo(requests, EXCESS_PATH)).not.toHaveLength(0);
    });

    expect(within(linesPane()).queryByRole('columnheader', { name: te.lineColumn })).toBeNull();
  });

  it('라인의 「연결」을 누르면 초과분 탭으로 그 초과분 · 라인 · 보던 발주를 싣고 건너간다', async () => {
    const { user } = renderScreen(
      [excessListRoute([excessFixture()]), listRoute(), ...lookupRoutes()],
      '?po=7101',
    );

    await user.click(
      await within(linesPane()).findByRole('button', { name: te.lineLinkableLabel(1, QTY) }),
    );

    expect(currentLocation()).toBe('/logistics/inbound-excess?receiptLine=9411&line=7301&po=7101');
  });

  it('옛 창 주소(excess=1)는 탭 주소로 옮긴다', async () => {
    renderScreen(
      [listRoute(), ...lookupRoutes()],
      '?po=7101&excess=1&excessReceipt=SAMPLE-IR-0001&excessLine=7301',
    );

    await waitFor(() => {
      expect(currentLocation()).toBe(
        '/logistics/inbound-excess?receipt=SAMPLE-IR-0001&line=7301&po=7101',
      );
    });
  });

  it('고객사급 · 무상샘플 입하 줄은 이을 발주가 없어 서버에 빼 달라고 부른다(초과입하 · 긴급입하는 남긴다)', async () => {
    const { requests } = renderScreen(
      [excessListRoute([excessFixture()]), listRoute(), ...lookupRoutes()],
      '?po=7101',
    );

    await within(linesPane()).findByText('SAMPLE-ITEM-01');

    const [list] = requestsTo(requests, EXCESS_PATH);
    expect(list?.url.searchParams.get('excludeExceptionTypeCode')).toBe(
      'CUSTOMER_SUPPLY,FREE_SAMPLE',
    );
  });
});

describe('InboundScheduleScreen — 입고 진행(LOT 줄 · 단계 칩 · 진행 열)', () => {
  /** 왼쪽 표 — 묶음 수를 실은 줄(7101 · 7102)과 싣지 않은 줄(7103 · 7104), 미착수인데 LOT 이 없는 7105. */
  const ROWS_WITH_STAGES = [
    orderSummary({ expectedReceiptDate: TODAY, inboundStageCounts: { INSPECTION: 2, RECEIPT: 1 } }),
    orderSummary({
      purchaseOrderId: 7102,
      purchaseOrderNo: 'SAMPLE-PO-0002',
      expectedReceiptDate: TODAY,
      receiptStatusCode: 'PARTIAL',
      inboundStageCounts: {},
    }),
    orderSummary({
      purchaseOrderId: 7103,
      purchaseOrderNo: 'SAMPLE-PO-0003',
      expectedReceiptDate: TODAY,
    }),
    orderSummary({
      purchaseOrderId: 7105,
      purchaseOrderNo: 'SAMPLE-PO-0005',
      expectedReceiptDate: TODAY,
      inboundStageCounts: {},
    }),
  ];
  const progressRoutes = (
    rows: unknown[] = ROWS_WITH_STAGES,
    items: unknown[] = progressFixtures,
    counts: unknown = stageCountsFixture,
  ): StubRoute[] => [
    /* 발주 7101 의 라인 둘 — LOT 다섯이 7301 · 7302 아래로 갈린다. */
    linesRoute([
      scheduleLine({ expectedReceiptDate: TODAY }),
      scheduleLine({
        expectedReceiptDate: TODAY,
        purchaseOrderLineId: 7302,
        lineNo: 2,
        itemId: 8302,
        itemCode: 'SAMPLE-ITEM-02',
        itemName: '합성 품목 나',
      }),
    ]),
    progressRoute(items),
    stageCountsRoute(counts),
    listRoute(rows),
    ...lookupRoutes(),
  ];
  const lotRow = (lotNo: string): HTMLElement => {
    const row = within(linesPane()).getByText(lotNo).closest('tr');
    if (row === null) throw new Error(`${lotNo} 줄이 없습니다`);

    return row;
  };

  it('서버가 진행 경로를 모르면(404) 라인만 선다 — 단계 칩 · 다음 할 일 열 · 실패 안내가 없다', async () => {
    renderScreen([listRoute(), ...lookupRoutes()], '?po=7101');

    await screen.findByText('SAMPLE-ITEM-01');

    expect(screen.queryByRole('group', { name: t.stage.label })).toBeNull();
    expect(within(linesPane()).queryByRole('button', { name: /LOT/ })).toBeNull();
    expect(screen.queryByText(t.lot.loadFailed)).toBeNull();
  });

  /*
   * 피처 009 — PDA 에서 지시 없이 적치한 LOT(입고 = 적치). 7301 아래 입하 LOT 하나(SAMPLE-IL-0001)의 자재 관리 LOT 셋:
   * 지정 위치로 적치(완료) · 적치 대기 · 임시 적치. 그리고 불합격 적치 대기 하나(라인 7302).
   */
  const DIRECT_LOTS = [
    lotProgress({
      lotId: 7731,
      lotNo: 'SAMPLE|LOT|0031',
      inboundReceiptLineId: 7631,
      inboundLotId: 9001,
      inboundLotNo: 'SAMPLE-IL-0001',
      receiptDatetime: '2026-10-21T08:00:00+09:00',
      receivedQty: 10,
      allocatedQty: 30,
      receivableQty: 0,
      lotStatusCode: 'NORMAL',
      stageCode: 'COMPLETED',
      nextActionCode: null,
      goodsReceipt: {
        goodsReceiptId: 7841,
        goodsReceiptNo: 'SAMPLE-GR-0031',
        receiptDatetime: '2026-10-22T09:00:00+09:00',
        statusCode: 'POSTED',
      },
      putaway: null,
      putawayModeCode: 'DESIGNATED',
      putawayLocation: {
        locationCode: 'SAMPLE-B-02',
        locationName: '합성 위치 나',
        locationAliasName: null,
      },
    }),
    lotProgress({
      lotId: 7732,
      lotNo: 'SAMPLE|LOT|0032',
      inboundReceiptLineId: 7632,
      inboundLotId: 9001,
      inboundLotNo: 'SAMPLE-IL-0001',
      receiptDatetime: '2026-10-21T08:00:00+09:00',
      receivedQty: 10,
      allocatedQty: 30,
      receivableQty: 10,
      lotStatusCode: 'NORMAL',
      stageCode: 'PUTAWAY_PENDING',
      nextActionCode: 'PUTAWAY',
    }),
    lotProgress({
      lotId: 7733,
      lotNo: 'SAMPLE|LOT|0033',
      inboundReceiptLineId: 7633,
      inboundLotId: 9001,
      inboundLotNo: 'SAMPLE-IL-0001',
      receiptDatetime: '2026-10-21T08:00:00+09:00',
      receivedQty: 10,
      allocatedQty: 30,
      receivableQty: 0,
      lotStatusCode: 'NORMAL',
      stageCode: 'PUTAWAY_TEMPORARY',
      nextActionCode: null,
      goodsReceipt: {
        goodsReceiptId: 7843,
        goodsReceiptNo: 'SAMPLE-GR-0033',
        receiptDatetime: '2026-10-22T10:00:00+09:00',
        statusCode: 'POSTED',
      },
      putaway: null,
      putawayModeCode: 'TEMPORARY',
      putawayLocation: {
        locationCode: 'SAMPLE-SYS-WHOLE',
        locationName: '창고 전체',
        locationAliasName: null,
      },
    }),
    lotProgress({
      purchaseOrderLineId: 7302,
      lotId: 7734,
      lotNo: 'SAMPLE|LOT|0034',
      inboundReceiptLineId: 7634,
      inboundLotId: 9002,
      inboundLotNo: 'SAMPLE-IL-0002',
      receivedQty: 20,
      allocatedQty: 20,
      receivableQty: 20,
      lotStatusCode: 'DEFECTIVE',
      stageCode: 'PUTAWAY_PENDING',
      nextActionCode: 'PUTAWAY',
      inspection: {
        inspectionRequestId: 7834,
        inspectionRequestNo: 'SAMPLE-IQ-0034',
        statusCode: 'COMPLETED',
        requestedAt: '2026-10-21T10:00:00+09:00',
        judgmentCode: 'REJECTED',
        judgedAt: '2026-10-21T15:00:00+09:00',
      },
    }),
  ];

  it('US1-6·Q5 「입고 처리」 단추 · 체크 · 일괄 처리가 없고, 적치 대기 LOT 은 「PDA에서 적치」다', async () => {
    renderScreen(
      progressRoutes(ROWS_WITH_STAGES, [...progressFixtures, ...DIRECT_LOTS]),
      '?po=7101',
    );

    await screen.findByText('SAMPLE|LOT|0032');
    const pane = linesPane();

    expect(within(pane).queryByRole('checkbox')).toBeNull();
    expect(within(pane).queryAllByRole('button', { name: /입고 처리/ })).toHaveLength(0);
    expect(lotRow('SAMPLE|LOT|0032')).toHaveTextContent(t.stage.code.PUTAWAY_PENDING);
    expect(lotRow('SAMPLE|LOT|0032')).toHaveTextContent(t.lot.putawayOnPda);
    /* 옛 서버가 「입고 처리」(POST_RECEIPT)를 내도 단추를 세우지 않는다. */
    expect(within(lotRow('SAMPLE|LOT|0003')).queryByRole('button')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Q4 지시 없이 적치한 LOT 은 위치 칸에 입고 라인의 위치와 적치 방식 칩이 선다', async () => {
    renderScreen(
      progressRoutes(ROWS_WITH_STAGES, [...progressFixtures, ...DIRECT_LOTS]),
      '?po=7101',
    );

    await screen.findByText('SAMPLE|LOT|0031');

    expect(lotRow('SAMPLE|LOT|0031')).toHaveTextContent(t.stage.code.COMPLETED);
    expect(lotRow('SAMPLE|LOT|0031')).toHaveTextContent('SAMPLE-B-02 · 합성 위치 나');
    expect(lotRow('SAMPLE|LOT|0031')).toHaveTextContent(t.lot.mode.DESIGNATED);
    /* 입고 전표 번호 · 적치일은 줄에 적지 않는다 — 위치 칸이 적치를 말한다(사용자 결정 2026-12-01). */
    expect(lotRow('SAMPLE|LOT|0031')).not.toHaveTextContent('SAMPLE-GR-0031');
    /* 임시 적치는 「완료」가 아니라 「임시 적치」 단계, 자리는 그 창고 「창고 전체」. */
    expect(lotRow('SAMPLE|LOT|0033')).toHaveTextContent(t.stage.code.PUTAWAY_TEMPORARY);
    expect(lotRow('SAMPLE|LOT|0033')).toHaveTextContent('SAMPLE-SYS-WHOLE');
    expect(lotRow('SAMPLE|LOT|0033')).toHaveTextContent(t.lot.mode.TEMPORARY);
    /* 지시로 적치한 LOT 은 지금처럼 지시 위치, 방식 칩은 없다. */
    expect(lotRow('SAMPLE|LOT|0004')).toHaveTextContent('SAMPLE-A-01 · 합성 위치 가');
    expect(lotRow('SAMPLE|LOT|0004')).not.toHaveTextContent(t.lot.mode.DESIGNATED);
  });

  it('US1-5 일부만 적치된 입하 LOT 은 라인 몫 글에 「일부 입고 n/m」, 불합격 LOT 에는 「불량」 칩', async () => {
    renderScreen(
      progressRoutes(ROWS_WITH_STAGES, [...progressFixtures, ...DIRECT_LOTS]),
      '?po=7101',
    );

    await screen.findByText('SAMPLE|LOT|0031');
    const line = within(linesPane()).getByText('SAMPLE-ITEM-01').closest('tr');
    if (line === null) throw new Error('라인 1 줄이 없습니다');

    expect(line).toHaveTextContent(
      t.lot.sharePartial(t.lot.shareAllocated('SAMPLE-IL-0001', '30', 'SAMPLE-EA'), 2, 3),
    );
    /* 하나도 적치하지 않은 입하 LOT 에는 붙이지 않는다. */
    const line2 = within(linesPane()).getByText('SAMPLE-ITEM-02').closest('tr');
    expect(line2).not.toHaveTextContent('일부 입고');
    expect(lotRow('SAMPLE|LOT|0034')).toHaveTextContent(t.lot.defective);
    expect(lotRow('SAMPLE|LOT|0031')).not.toHaveTextContent(t.lot.defective);
  });

  it('「입고 대기」 칩은 흐리게 남는다 — 구매 입고는 PDA 적치로 한다', async () => {
    renderScreen(progressRoutes(), '?po=7101');

    const group = await screen.findByRole('group', { name: t.stage.label });
    const receipt = within(group).getByRole('button', {
      name: t.stage.filterOn(t.stage.group.RECEIPT),
    });
    const putaway = within(group).getByRole('button', {
      name: t.stage.filterOn(t.stage.group.PUTAWAY),
    });
    expect(receipt.outerHTML).toContain('po-board-stage-chip--retired');
    expect(putaway.outerHTML).not.toContain('po-board-stage-chip--retired');
  });

  it('진행 조회가 다른 이유로 실패하면 라인은 그대로 두고 한 줄로 알린다', async () => {
    renderScreen(
      [failingProgressRoute(500), stageCountsRoute(), listRoute(), ...lookupRoutes()],
      '?po=7101',
    );

    await screen.findByText('SAMPLE-ITEM-01');
    expect(await screen.findByText(t.lot.loadFailed)).toBeInTheDocument();
  });

  it('라인 아래에 그 라인의 LOT 줄이 입하 순서로 서고, 단계 칩 · 근거 · 다음 할 일 · 적치 위치가 보인다', async () => {
    renderScreen(progressRoutes(), '?po=7101');

    await screen.findByText('SAMPLE|LOT|0001');

    const pane = linesPane();
    const rows = within(pane).getAllByRole('row');
    const texts = rows.map((row) => row.textContent ?? '');
    const indexOf = (needle: string): number => texts.findIndex((text) => text.includes(needle));

    /* 라인 1 → 그 LOT 넷(입하 일시 순) → 라인 2 → 그 LOT 하나. */
    expect(indexOf('SAMPLE-ITEM-01')).toBeLessThan(indexOf('SAMPLE|LOT|0004'));
    expect(indexOf('SAMPLE|LOT|0004')).toBeLessThan(indexOf('SAMPLE|LOT|0001'));
    expect(indexOf('SAMPLE|LOT|0001')).toBeLessThan(indexOf('SAMPLE|LOT|0002'));
    expect(indexOf('SAMPLE|LOT|0002')).toBeLessThan(indexOf('SAMPLE|LOT|0003'));
    expect(indexOf('SAMPLE|LOT|0003')).toBeLessThan(indexOf('SAMPLE|LOT|0005'));

    /*
     * 단계 칩 — 서버 코드의 번역. 줄에는 입하일 · 위치 · 보류 사유만 남는다 — 검사 의뢰 번호 · 검사 결과 · 입고 전표 번호는
     * 적지 않는다(사용자 결정 2026-12-01 · 정리안 B).
     */
    expect(lotRow('SAMPLE|LOT|0002')).toHaveTextContent(t.stage.code.INSPECTION_REQUIRED);
    expect(lotRow('SAMPLE|LOT|0001')).toHaveTextContent(t.stage.code.INSPECTION_REQUESTED);
    expect(lotRow('SAMPLE|LOT|0001')).toHaveTextContent(t.lot.receivedOn('2026.10.20'));
    expect(lotRow('SAMPLE|LOT|0001')).not.toHaveTextContent('SAMPLE-IQ-0001');
    expect(lotRow('SAMPLE|LOT|0003')).toHaveTextContent(t.stage.code.RECEIPT_READY);
    expect(lotRow('SAMPLE|LOT|0003')).not.toHaveTextContent('검사 합격');
    expect(lotRow('SAMPLE|LOT|0005')).toHaveTextContent(t.stage.code.INSPECTION_HELD);
    expect(lotRow('SAMPLE|LOT|0005')).toHaveTextContent('합성 보류 사유');
    expect(lotRow('SAMPLE|LOT|0004')).toHaveTextContent(t.stage.code.COMPLETED);
    expect(lotRow('SAMPLE|LOT|0004')).not.toHaveTextContent('SAMPLE-GR-0001');
    expect(lotRow('SAMPLE|LOT|0004')).toHaveTextContent('SAMPLE-A-01 · 합성 위치 가');
    expect(lotRow('SAMPLE|LOT|0004')).toHaveTextContent(t.lot.receivedOn('2026.10.19'));

    /*
     * 다음 할 일 — 이 화면에는 단추가 없다(피처 009 — 「입고 처리」는 없어졌다). 검사 의뢰 전 LOT 에도 단추가 없다 — 의뢰는
     * 입하 등록 때 서버가 만든다(#909). 검사 화면으로 가는 링크도 없다.
     */
    expect(within(lotRow('SAMPLE|LOT|0003')).queryByRole('button')).toBeNull();
    expect(within(lotRow('SAMPLE|LOT|0002')).queryByRole('button')).toBeNull();
    expect(within(pane).queryAllByRole('button', { name: /입고 처리/ })).toHaveLength(0);
    expect(within(pane).queryByRole('link')).toBeNull();

    /* 발주 머리의 「진행」. */
    expect(
      within(pane).getByText(t.stage.groupCount(t.stage.group.INSPECTION, 2)),
    ).toBeInTheDocument();
  });

  it('라벨 미부착 입하 줄은 「라벨 발행 대기」 · 「라벨 미부착」 · 입하번호 · 「POP에서 라벨 발행」으로 서고 단추가 없다', async () => {
    renderScreen(
      progressRoutes(ROWS_WITH_STAGES, [...progressFixtures, labelPendingProgress()], {
        ...stageCountsFixture,
        LABEL: 1,
      }),
      '?po=7101',
    );

    const missing = await within(linesPane()).findByText(t.lot.labelMissing);
    const row = missing.closest('tr');
    if (row === null) throw new Error('라벨 미부착 줄이 없습니다');

    expect(row).toHaveTextContent(t.stage.code.LABEL_PENDING);
    expect(row).toHaveTextContent(t.lot.evidence.receiptNo('SAMPLE-IR-0006'));
    expect(row).toHaveTextContent(t.lot.receivedOn('2026.10.22'));
    expect(row).toHaveTextContent(t.lot.issueLabelOnPop);
    expect(within(row).queryByRole('button')).toBeNull();

    /* 칩 줄 맨 앞에 라벨 발행 대기가 선다. */
    const chips = screen.getByRole('group', { name: t.stage.label });
    expect(within(chips).getAllByRole('button')[0]).toHaveTextContent(
      t.stage.chipCount(t.stage.group.LABEL, 1),
    );
  });

  it('라인의 손잡이는 그 라인의 LOT 만, 머리의 손잡이는 전부를 접고 편다', async () => {
    const { user } = renderScreen(progressRoutes(), '?po=7101');

    await screen.findByText('SAMPLE|LOT|0001');
    const pane = linesPane();

    await user.click(within(pane).getByRole('button', { name: t.actions.collapseLine(1) }));
    expect(within(pane).queryByText('SAMPLE|LOT|0001')).toBeNull();
    expect(within(pane).getByText('SAMPLE|LOT|0005')).toBeInTheDocument();
    expect(within(pane).getByRole('button', { name: t.actions.expandLine(1) })).toHaveAttribute(
      'aria-expanded',
      'false',
    );

    await user.click(within(pane).getByRole('button', { name: t.actions.collapseAll }));
    expect(within(pane).queryByText('SAMPLE|LOT|0005')).toBeNull();

    await user.click(within(pane).getByRole('button', { name: t.actions.expandAll }));
    expect(within(pane).getByText('SAMPLE|LOT|0001')).toBeInTheDocument();
    expect(within(pane).getByText('SAMPLE|LOT|0005')).toBeInTheDocument();
  });

  it('라인 표의 머리칸을 누르면 오름 → 내림 → 해제로 정렬되고, LOT 줄은 제 라인을 따라간다', async () => {
    const { user } = renderScreen(progressRoutes(), '?po=7101');

    await screen.findByText('SAMPLE|LOT|0001');
    const pane = linesPane();
    const order = (): string[] =>
      within(pane)
        .getAllByRole('row')
        .map((row) => row.textContent ?? '')
        .flatMap((text) => {
          const hit = /SAMPLE-ITEM-0\d|SAMPLE\|LOT\|000\d/.exec(text);

          return hit === null ? [] : [hit[0]];
        });
    const header = (): HTMLElement =>
      within(pane).getByRole('columnheader', { name: new RegExp(t.table.itemCode) });

    expect(order()[0]).toBe('SAMPLE-ITEM-01');

    await user.click(within(header()).getByRole('button'));
    expect(header()).toHaveAttribute('aria-sort', 'ascending');
    expect(order()[0]).toBe('SAMPLE-ITEM-01');

    await user.click(within(header()).getByRole('button'));
    expect(header()).toHaveAttribute('aria-sort', 'descending');
    /* 라인 2 와 그 LOT 하나가 먼저, 그 뒤 라인 1 과 그 LOT 넷(입하 순 그대로). */
    expect(order()).toEqual([
      'SAMPLE-ITEM-02',
      'SAMPLE|LOT|0005',
      'SAMPLE-ITEM-01',
      'SAMPLE|LOT|0004',
      'SAMPLE|LOT|0001',
      'SAMPLE|LOT|0002',
      'SAMPLE|LOT|0003',
    ]);

    await user.click(within(header()).getByRole('button'));
    expect(header()).not.toHaveAttribute('aria-sort', 'descending');
    expect(order()[0]).toBe('SAMPLE-ITEM-01');
  });

  it('라인 표의 「상태」도 정렬된다 — 입하 흐름 순서(미착수 → 부분 입하 → 입하 완료 → 취소)', async () => {
    const { user } = renderScreen(
      [
        linesRoute([
          scheduleLine({ expectedReceiptDate: TODAY, receiptStatusCode: 'COMPLETED' }),
          scheduleLine({
            expectedReceiptDate: TODAY,
            purchaseOrderLineId: 7302,
            lineNo: 2,
            itemCode: 'SAMPLE-ITEM-02',
            receiptStatusCode: 'NOT_STARTED',
          }),
        ]),
        progressRoute([]),
        stageCountsRoute(),
        listRoute(ROWS_WITH_STAGES),
        ...lookupRoutes(),
      ],
      '?po=7101',
    );

    await screen.findByText('SAMPLE-ITEM-02');
    const pane = linesPane();
    const header = (): HTMLElement =>
      within(pane).getByRole('columnheader', { name: new RegExp(t.table.receiptStatus) });
    const codes = (): string[] =>
      within(pane)
        .getAllByRole('row')
        .flatMap((row) => /SAMPLE-ITEM-0\d/.exec(row.textContent ?? '')?.[0] ?? []);

    expect(codes()).toEqual(['SAMPLE-ITEM-01', 'SAMPLE-ITEM-02']);

    await user.click(within(header()).getByRole('button'));
    expect(header()).toHaveAttribute('aria-sort', 'ascending');
    expect(codes()).toEqual(['SAMPLE-ITEM-02', 'SAMPLE-ITEM-01']);
  });

  it('LOT 줄은 LOT 번호를 품목코드 칸에, 입하일을 품목명 · 발주 수량 두 칸을 합친 칸에 낸다', async () => {
    renderScreen(progressRoutes(), '?po=7101');

    await screen.findByText('SAMPLE|LOT|0001');

    const cells = Array.from(lotRow('SAMPLE|LOT|0001').querySelectorAll('td'));
    const merged = cells.find((cell) => cell.colSpan === 2);

    expect(merged).toHaveTextContent(t.lot.receivedOn('2026.10.20'));
    expect(merged).not.toHaveTextContent('SAMPLE|LOT|0001');
    expect(cells.filter((cell) => cell.hidden)).toHaveLength(1);
    expect(cells.filter((cell) => cell.colSpan > 2)).toHaveLength(0);
    /* 라인 줄은 합치지 않는다. */
    const lineRow = within(linesPane()).getByText('SAMPLE-ITEM-01').closest('tr');
    expect(
      Array.from(lineRow?.querySelectorAll('td') ?? []).every((cell) => cell.colSpan === 1),
    ).toBe(true);
  });

  it('한 라인의 LOT 번호는 끝 일련번호로 줄여 적고, 겹치면 날짜를 앞에 붙인다', async () => {
    const lots = [
      lotProgress({ lotId: 7751, lotNo: 'SAMPLE-ITEM-01|20|261020|SAMPLE-SUP|0001' }),
      lotProgress({ lotId: 7752, lotNo: 'SAMPLE-ITEM-01|20|261020|SAMPLE-SUP|0002' }),
      /* 다른 라인 — 그 라인 안에서만 갈리면 되므로 일련번호가 같아도 날짜를 붙이지 않는다. */
      lotProgress({
        lotId: 7753,
        purchaseOrderLineId: 7302,
        lotNo: 'SAMPLE-ITEM-02|20|261021|SAMPLE-SUP|0001',
      }),
    ];
    renderScreen(progressRoutes(ROWS_WITH_STAGES, lots), '?po=7101');

    const first = await within(linesPane()).findByLabelText(
      'SAMPLE-ITEM-01|20|261020|SAMPLE-SUP|0001',
    );

    expect(first).toHaveTextContent(t.lot.shortNo('0001'));
    expect(
      within(linesPane()).getByLabelText('SAMPLE-ITEM-01|20|261020|SAMPLE-SUP|0002'),
    ).toHaveTextContent(t.lot.shortNo('0002'));
    expect(
      within(linesPane()).getByLabelText('SAMPLE-ITEM-02|20|261021|SAMPLE-SUP|0001'),
    ).toHaveTextContent(t.lot.shortNo('0001'));
    /* 번호 전체는 줄에 적지 않는다. */
    expect(within(linesPane()).queryByText('SAMPLE-ITEM-01|20|261020|SAMPLE-SUP|0001')).toBeNull();
  });

  it('초과분을 다른 발주에 연결한 입하 줄은 입하 수량 칸에 이 발주 몫을, 줄 전체 수량을 함께 낸다', async () => {
    const linked = lotProgress({
      lotNo: 'SAMPLE|LOT|0009',
      receivedQty: 1425,
      allocatedQty: 100,
      receivableQty: 1425,
    });
    renderScreen(progressRoutes(ROWS_WITH_STAGES, [linked]), '?po=7101');

    await screen.findByText('SAMPLE|LOT|0009');

    const shown = Array.from(lotRow('SAMPLE|LOT|0009').querySelectorAll('td'))
      .filter((cell) => !cell.hidden)
      .map((cell) => cell.textContent);
    expect(shown).toContain('100');
    expect(shown).not.toContain('1,425');
    expect(lotRow('SAMPLE|LOT|0009')).toHaveTextContent(
      t.lot.evidence.wholeQty('1,425', 'SAMPLE-EA'),
    );
  });

  it('막대의 단추로 발주 목록을 왼쪽으로 완전히 접고 펴며, 접힘은 브라우저에 남는다', async () => {
    const { user } = renderScreen(progressRoutes(), '?po=7101');

    await screen.findByText('SAMPLE|LOT|0001');
    const split = (): Element | null => document.querySelector('.po-board-split');

    await user.click(screen.getAllByRole('button', { name: t.listCollapse })[0]!);
    expect(split()).toHaveAttribute('data-left-collapsed', 'true');
    expect(screen.getAllByRole('button', { name: t.listExpand })[0]!).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    /* 접은 동안은 끌 것이 없다 — 끌기 막대가 서지 않는다. */
    expect(screen.queryByRole('separator', { name: t.splitter })).toBeNull();
    expect(
      Object.entries(window.localStorage).some(
        ([key, value]) => key.endsWith(':collapsed') && value === '1',
      ),
    ).toBe(true);

    await user.click(screen.getAllByRole('button', { name: t.listExpand })[0]!);
    expect(split()).not.toHaveAttribute('data-left-collapsed');
    expect(screen.getByRole('separator', { name: t.splitter })).toBeInTheDocument();
  });

  it('왼쪽 표에 「진행」 열이 서고 가장 뒤처진 단계 이름만 낸다(수 · 외 N 없음) — LOT 없는 미착수는 「입하 전」, 끝난 것은 「—」', async () => {
    renderScreen(progressRoutes(), '');

    await screen.findByText('SAMPLE-PO-0001');

    expect(
      within(listTable()).getByRole('columnheader', { name: t.table.progress }),
    ).toBeInTheDocument();
    expect(rowOf('SAMPLE-PO-0001')).toHaveTextContent(t.stage.group.INSPECTION);
    expect(rowOf('SAMPLE-PO-0001')).not.toHaveTextContent(
      t.stage.groupCount(t.stage.group.INSPECTION, 2),
    );
    expect(rowOf('SAMPLE-PO-0001')).not.toHaveTextContent('외 1');
    expect(rowOf('SAMPLE-PO-0001')).not.toHaveTextContent(t.stage.group.RECEIPT);
    expect(rowOf('SAMPLE-PO-0005')).toHaveTextContent(t.stage.beforeReceipt);
    expect(rowOf('SAMPLE-PO-0002')).not.toHaveTextContent(t.stage.beforeReceipt);
  });

  it('탭 줄 단계 칩을 누르면 stage 조건이 주소와 목록 요청에 실리고(건수 요청에는 안 실린다) 다시 누르면 풀린다', async () => {
    const { requests, user } = renderScreen(progressRoutes(), '');

    const chips = await screen.findByRole('group', { name: t.stage.label });
    expect(chips).toHaveTextContent(t.stage.chipCount(t.stage.group.RECEIPT, 5));
    expect(chips).toHaveTextContent(t.stage.chipCount(t.stage.group.HELD, 2));
    /* 앞선 서버는 라벨 발행 대기를 세지 않는다 — 그 칩만 빠진다. */
    expect(chips).not.toHaveTextContent(t.stage.group.LABEL);

    await user.click(
      within(chips).getByRole('button', { name: t.stage.filterOn(t.stage.group.RECEIPT) }),
    );

    await waitFor(() => {
      expect(currentLocation()).toContain('stage=RECEIPT');
    });
    await waitFor(() => {
      expect(
        requestsTo(requests, LIST_PATH).some(
          (request) => request.url.searchParams.get('inboundStage') === 'RECEIPT',
        ),
      ).toBe(true);
    });
    expect(
      requestsTo(requests, STAGE_COUNTS_PATH).every(
        (request) => !request.url.searchParams.has('inboundStage'),
      ),
    ).toBe(true);

    await user.click(
      within(chips).getByRole('button', { name: t.stage.filterOff(t.stage.group.RECEIPT) }),
    );
    await waitFor(() => {
      expect(currentLocation()).not.toContain('stage=');
    });
  });

  it('발주 표의 머리칸을 누르면 정렬이 주소와 목록 요청에 실리고(건수 요청에는 안 실린다) 첫 쪽부터 다시 받는다', async () => {
    const { requests, user } = renderScreen(progressRoutes(), '?page=2&po=7101');

    /* 발주번호가 왼쪽 표와 오른쪽 머리에 둘 다 선다. */
    await screen.findAllByText('SAMPLE-PO-0001');
    const header = (): HTMLElement =>
      within(listTable()).getByRole('columnheader', {
        name: new RegExp(t.table.expectedReceiptDate),
      });
    const lastListQuery = (): URLSearchParams | undefined =>
      requestsTo(requests, LIST_PATH).at(-1)?.url.searchParams;

    await user.click(within(header()).getByRole('button'));
    await waitFor(() => {
      expect(currentLocation()).toContain('sort=expectedReceiptDate');
    });
    expect(currentLocation()).toContain('dir=asc');
    expect(currentLocation()).not.toContain('page=');
    /* 고른 발주는 남는다 — 정렬은 결과를 바꾸지 않는다. */
    expect(currentLocation()).toContain('po=7101');
    await waitFor(() => {
      expect(lastListQuery()?.get('sort')).toBe('expectedReceiptDate,asc');
    });
    expect(lastListQuery()?.has('sortDirection')).toBe(false);
    expect(header()).toHaveAttribute('aria-sort', 'ascending');

    await user.click(within(header()).getByRole('button'));
    await waitFor(() => {
      expect(currentLocation()).toContain('dir=desc');
    });
    await waitFor(() => {
      expect(lastListQuery()?.get('sort')).toBe('expectedReceiptDate,desc');
    });

    await user.click(within(header()).getByRole('button'));
    await waitFor(() => {
      expect(currentLocation()).not.toContain('sort=');
    });
    expect(
      requestsTo(requests, STAGE_COUNTS_PATH).every(
        (request) => !request.url.searchParams.has('sort'),
      ),
    ).toBe(true);
  });

  it('「검사 불합격(IQC)」 알림 주소(lot)로 오면 그 LOT 의 발주만 조회한다 — 옛 주소의 post 가 있어도 창은 열리지 않는다', async () => {
    const { requests } = renderScreen(
      progressRoutes(ROWS_WITH_STAGES.slice(0, 1)),
      '?lot=7703&post=7703',
    );

    await screen.findByText('SAMPLE|LOT|0003');
    expect(screen.queryByRole('dialog')).toBeNull();

    const list = requestsTo(requests, LIST_PATH);
    expect(list[0]?.url.search).toBe('?lotId=7703&openOnly=false&size=20');
    /* 단계 칩 수는 기간 조건 기준이라 LOT 으로 좁힌 목록과 어긋난다 — 세지 않는다. */
    expect(requestsTo(requests, STAGE_COUNTS_PATH)).toHaveLength(0);
  });

  it('Q20 「적치 대기」 알림 주소(inboundLot)로 오면 그 입하 LOT 의 LOT 으로 발주를 좁힌다', async () => {
    const inboundLotRoute: StubRoute = {
      match: (request) => isGet(request, '/logistics/inbound-lots/9001'),
      respond: () =>
        jsonResponse({
          inboundLotId: 9001,
          inboundLotNo: 'SAMPLE-IL-0001',
          lots: [{ lotId: 7732, lotNo: 'SAMPLE|LOT|0032' }],
          events: [],
        }),
    };
    const { requests } = renderScreen(
      [
        inboundLotRoute,
        ...progressRoutes(ROWS_WITH_STAGES.slice(0, 1), [...progressFixtures, ...DIRECT_LOTS]),
      ],
      '?inboundLot=9001',
    );

    await screen.findByText('SAMPLE|LOT|0032');

    const list = requestsTo(requests, LIST_PATH);
    expect(list).toHaveLength(1);
    expect(list[0]?.url.search).toBe('?lotId=7732&openOnly=false&size=20');
  });

  it('입하 LOT 을 읽지 못하면 조건 없이 연다', async () => {
    const forbidden: StubRoute = {
      match: (request) => isGet(request, '/logistics/inbound-lots/9001'),
      respond: () =>
        jsonResponse(
          { errors: [{ scope: 'screen', code: 'FORBIDDEN', message: '권한 없음' }] },
          { status: 403 },
        ),
    };
    const { requests } = renderScreen([forbidden, ...progressRoutes()], '?inboundLot=9001');

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH)).toHaveLength(1);
    });
    expect(requestsTo(requests, LIST_PATH)[0]?.url.searchParams.has('lotId')).toBe(false);
  });
});
