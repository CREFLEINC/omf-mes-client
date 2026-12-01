import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { components } from '@omf-mes/api-client';
import { useLocation } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { SessionProvider, type Session } from '../../patterns/session';
import { pickDate } from '../../test/date-picker';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { LotStatusHistoryScreen } from './screen';

/** 상세의 [생산 이력 조회]가 세션 권한을 읽는다. */
const ScreenWithSession = () => (
  <SessionProvider>
    <LotStatusHistoryScreen />
  </SessionProvider>
);

const route = (path: string, respond: StubRoute['respond']): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === path,
  respond,
});

const list = (items: unknown[], total = items.length) => ({
  items,
  page: { page: 1, size: 50, total },
});

type LotTypeState = 'ready' | 'empty' | 'error';

const codeRoute = (typeState: LotTypeState = 'ready'): StubRoute =>
  route('/mdm/code-values', (request) => {
    const group = new URL(request.url).searchParams.get('codeGroupCode');
    if (group === 'LOT_TYPE' && typeState === 'error') {
      return jsonResponse({ message: '합성 오류' }, { status: 500 });
    }
    const items =
      group === 'LOT_TYPE'
        ? typeState === 'empty'
          ? []
          : [{ code: 'SAMPLE_MATERIAL', codeName: '합성 자재', displayOrder: 1, isActive: true }]
        : [
            { code: 'SAMPLE_NORMAL', codeName: '합성 정상', displayOrder: 1, isActive: false },
            { code: 'SAMPLE_DEFECTIVE', codeName: '합성 불량', displayOrder: 2, isActive: true },
            { code: 'SAMPLE_PENDING', codeName: '합성 대기', displayOrder: 3, isActive: true },
            { code: 'SAMPLE_SCRAPPED', codeName: '합성 폐기', displayOrder: 4, isActive: true },
          ];
    return jsonResponse(
      list(items, group === 'LOT_TYPE' && typeState === 'ready' ? 2 : items.length),
    );
  });

const ITEM_DETAIL_PATH = /^\/mdm\/items\/(\d+)$/;

/** 품목 상세 — 이름은 보이는 행의 품목만 이것으로 푼다(#1336). 목록에 없는 품목도 상세는 답한다. */
const itemDetails: Record<number, { itemCode: string; itemName: string; isActive: boolean }> = {
  103: { itemCode: 'SAMPLE-ITEM-01', itemName: '합성 품목', isActive: false },
  104: { itemCode: 'SAMPLE-ITEM-51', itemName: '합성 51번째 품목', isActive: true },
};

const itemDetailRoute = (itemStatus = 200): StubRoute => ({
  match: (request) =>
    request.method === 'GET' && ITEM_DETAIL_PATH.test(new URL(request.url).pathname),
  respond: (request) => {
    if (itemStatus !== 200) return jsonResponse({ message: '합성 오류' }, { status: itemStatus });
    const itemId = Number(ITEM_DETAIL_PATH.exec(new URL(request.url).pathname)?.[1]);
    const item = itemDetails[itemId];
    return item === undefined
      ? jsonResponse({ message: '합성 없음' }, { status: 404 })
      : jsonResponse({ item: { itemId, ...item } });
  },
});

const referenceRoutes = (itemStatus = 200): StubRoute[] => [
  route('/mdm/warehouses', () =>
    jsonResponse(
      list(
        [
          {
            warehouseId: 101,
            warehouseCode: 'SAMPLE-WH-01',
            warehouseName: '합성 창고',
            isActive: false,
          },
        ],
        2,
      ),
    ),
  ),
  route('/mdm/items', () =>
    jsonResponse(
      list([{ itemId: 103, itemCode: 'SAMPLE-ITEM-01', itemName: '합성 품목', isActive: false }]),
      { status: itemStatus },
    ),
  ),
  itemDetailRoute(itemStatus),
  route('/mdm/locations', () =>
    jsonResponse(
      list([
        {
          locationId: 102,
          locationCode: 'SAMPLE-LOC-01',
          locationName: '합성 위치',
          isActive: true,
        },
      ]),
    ),
  ),
];

const statusRow: components['schemas']['LotQualityStatus'] = {
  lotId: 401,
  lotNo: 'SAMPLE-LOT-001',
  inboundLotId: null,
  inboundLotNo: null,
  itemId: 103,
  lotTypeCode: 'SAMPLE_MATERIAL',
  lotStatusCode: 'SAMPLE_UNKNOWN',
  onHandQty: 0,
  fullyHeld: false,
  latestTransitionAt: '2026-08-21T12:34:00+09:00',
  latestReasonCode: 'SAMPLE_REASON',
  versionNo: 1,
};

const qualityRoutes = (
  listStatus = 200,
  summaryStatus = 200,
  rows = [statusRow],
  total = 101,
  outOfScopeCount: number | null = 2,
  pageOverride: Partial<components['schemas']['PageMeta']> = {},
): StubRoute[] => [
  route('/quality/lot-statuses', (request) => {
    const page = Number(new URL(request.url).searchParams.get('page') ?? '1');
    return jsonResponse(
      { items: rows, page: { page, size: 20, total, ...pageOverride } },
      { status: listStatus },
    );
  }),
  route('/quality/lot-status-summary', () =>
    jsonResponse(
      {
        counts: [
          { statusCode: 'SAMPLE_NORMAL', lotCount: 7, lotTypeCode: 'SAMPLE_MATERIAL' },
          { statusCode: 'SAMPLE_DEFECTIVE', lotCount: 3, lotTypeCode: 'SAMPLE_MATERIAL' },
          { statusCode: 'SAMPLE_PENDING', lotCount: 0, lotTypeCode: 'SAMPLE_MATERIAL' },
        ],
        asOf: '2026-08-21T13:00:00+09:00',
        outOfScopeCount,
      },
      { status: summaryStatus },
    ),
  ),
];

const detailRoutes = (
  detailStatus = 200,
  lotOverrides: Record<string, unknown> = {},
): StubRoute[] => [
  route('/trace/lots/401', () =>
    jsonResponse(
      {
        lot: {
          lotId: 401,
          lotNo: 'SAMPLE-LOT-001',
          itemId: 103,
          lotTypeCode: 'SAMPLE_MATERIAL',
          plantId: 201,
          initialQty: 120,
          uomId: 301,
          manufacturedAt: '2026-08-20T08:30:00+09:00',
          expiryDate: '2027-08-20',
          sourceTypeCode: 'SAMPLE_SOURCE',
          sourceId: 501,
          statusCode: 'SAMPLE_DEFECTIVE',
          ...lotOverrides,
        },
        externalIdentifiers: [],
        holds: [],
      },
      { status: detailStatus },
    ),
  ),
];

const holdRoutes = (holdStatus = 200, userStatus = 200, actorTotal = 2): StubRoute[] => [
  route('/quality/lot-holds', (request) => {
    const page = Number(new URL(request.url).searchParams.get('page') ?? '1');
    const items =
      page === 1
        ? [
            {
              lotHoldId: 701,
              lotId: 401,
              reasonCode: 'SAMPLE_REASON_OPEN',
              statusCode: 'SAMPLE_OPEN',
              heldBy: 601,
              heldAt: '2026-08-21T09:00:00+09:00',
              holdQty: null,
              releaseCondition: '합성 해제 조건',
            },
            {
              lotHoldId: 702,
              lotId: 401,
              reasonCode: 'SAMPLE_REASON_RELEASED',
              statusCode: 'SAMPLE_RELEASED',
              heldBy: 601,
              heldAt: '2026-08-19T09:00:00+09:00',
              releasedBy: 602,
              releasedAt: '2026-08-20T10:00:00+09:00',
              holdQty: 0,
            },
          ]
        : [
            {
              lotHoldId: 703,
              lotId: 401,
              reasonCode: 'SAMPLE_REASON_PAGE_2',
              statusCode: 'SAMPLE_OPEN',
              heldBy: 601,
              heldAt: '2026-08-18T09:00:00+09:00',
              holdQty: 5,
            },
          ];
    return jsonResponse({ items, page: { page, size: 50, total: 51 } }, { status: holdStatus });
  }),
  route('/app/users', () =>
    jsonResponse(
      list(
        [
          {
            appUserId: 601,
            loginId: 'sample.holder',
            userName: '합성 등록자',
            statusCode: 'SAMPLE_ACTIVE',
            isActive: true,
          },
          {
            appUserId: 602,
            loginId: 'sample.releaser',
            userName: '합성 해제자',
            statusCode: 'SAMPLE_ACTIVE',
            isActive: false,
          },
        ],
        actorTotal,
      ),
      { status: userStatus },
    ),
  ),
];

const eventRoutes = (status = 200, empty = false): StubRoute[] => [
  route('/quality/lot-hold-events', (request) => {
    const page = Number(new URL(request.url).searchParams.get('page') ?? '1');
    const items = empty
      ? []
      : page === 1
        ? [
            {
              lotHoldId: 801,
              eventTypeCode: 'HELD',
              occurredAt: '2026-08-20T09:00:00+09:00',
              lotId: 401,
              lotNo: 'SAMPLE-LOT-001',
              actorId: 601,
              actorName: '사건 응답 이름',
              reasonCode: 'SAMPLE_REASON_HELD',
            },
            {
              lotHoldId: 801,
              eventTypeCode: 'RELEASED',
              occurredAt: '2026-08-21T10:00:00+09:00',
              lotId: 401,
              lotNo: 'SAMPLE-LOT-001',
              actorId: 602,
              actorName: '   ',
            },
          ]
        : [
            {
              lotHoldId: 802,
              eventTypeCode: 'HELD',
              occurredAt: '2026-08-19T08:00:00+09:00',
              lotId: 402,
              lotNo: 'SAMPLE-LOT-002',
              actorId: 601,
              actorName: '다음 쪽 담당자',
              reasonCode: 'SAMPLE_REASON_PAGE_2',
            },
          ];
    return jsonResponse({ items, page: { page, size: 2, total: empty ? 0 : 3 } }, { status });
  }),
  route('/trace/lot-status-events', () =>
    jsonResponse(
      {
        items: empty
          ? []
          : [
              {
                lotStatusHistoryId: 901,
                lotId: 401,
                lotNo: 'SAMPLE-LOT-001',
                fromStatusCode: 'SAMPLE_PENDING',
                toStatusCode: 'SAMPLE_DEFECTIVE',
                transitionCode: 'C6',
                changedBy: 601,
                changedAt: '2026-08-21T11:00:00+09:00',
              },
            ],
      },
      { status },
    ),
  ),
];

const fetchFor = (
  typeState: LotTypeState = 'ready',
  currentRoutes = qualityRoutes(),
  itemStatus = 200,
) => createStubFetch([codeRoute(typeState), ...referenceRoutes(itemStatus), ...currentRoutes]);

const LocationProbe = () => {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

const renderScreen = (
  route = '/quality/lot-status',
  typeState: LotTypeState = 'ready',
  currentRoutes = qualityRoutes(),
  itemStatus = 200,
  session: Session = SYNTHETIC_SESSION,
) => {
  const urls: URL[] = [];
  const stubFetch = fetchFor(typeState, currentRoutes, itemStatus);
  const result = renderWithProviders(
    <>
      <ScreenWithSession />
      <LocationProbe />
    </>,
    {
      session,
      route,
      fetch: async (request) => {
        urls.push(new URL(request.url));
        return stubFetch(request);
      },
    },
  );
  return { ...result, urls };
};

const locationSearch = (): URLSearchParams => {
  const value = screen.getByTestId('location').textContent ?? '';
  return new URL(value, 'http://test').searchParams;
};

const requestCount = (urls: URL[], path: string): number =>
  urls.filter(({ pathname }) => pathname === path).length;

const lastRequest = (urls: URL[], path: string): URL | undefined =>
  urls.filter(({ pathname }) => pathname === path).at(-1);

/** 창고는 칸에서 바로 검색해 고른다(#226) — 창(팝업)을 거치지 않는다. */
const pickWarehouse = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
  await user.click(screen.getByLabelText('창고 검색'));
  await screen.findByRole('searchbox', { name: messages.common.selectSearch });
  await user.keyboard(code);
  await user.click(await screen.findByRole('option', { name: new RegExp(`^${code} · `) }));
};

const choose = async (user: ReturnType<typeof userEvent.setup>, label: string, option: string) => {
  await user.click(screen.getByLabelText(label));
  await user.click(await screen.findByRole('option', { name: option }));
};

/** LOT 상세 아래 이력 탭(투입 이력 · LOT 변경 이력 · 보류 이력)을 고른다(사용자 2026-10-30). */
const openHistoryTab = async (detail: HTMLElement, name: string): Promise<void> => {
  await userEvent.click(await within(detail).findByRole('tab', { name }));
};

describe('Lot Status 화면 shell', () => {
  it('기본 모드에서 초안을 주소에 쓰지 않고 조회할 때만 적용한다', async () => {
    const { urls } = renderScreen('/quality/lot-status?from=2026-08-01');
    const user = userEvent.setup();

    expect(screen.getByRole('heading', { name: 'Lot Status 현황·변경이력 조회' })).toBeVisible();
    expect(screen.getByRole('navigation', { name: '탐색 경로' })).toBeVisible();
    /* 조회 방식은 조회 조건 카드 오른쪽 위 단추다 — 카드 제목은 두지 않는다(검사 조회·판정과 같다 · 사용자 2026-10-30). */
    const modes = within(screen.getByRole('region', { name: 'LOT 조회 조건' })).getByRole('group', {
      name: '검색 기준',
    });
    expect(within(modes).getByRole('button', { name: 'LOT 번호', pressed: true })).toBeVisible();
    expect(within(modes).getByRole('button', { name: '변경 이력', pressed: false })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'LOT 조회 조건' })).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'LOT 현황' })).toBeVisible();
    /* 조회를 누르지 않아도 목록이 바로 선다(사용자 2026-10-30) — 주소에는 아직 조건이 없다. */
    expect(await screen.findByRole('table', { name: 'LOT 현황' })).toBeVisible();
    expect(locationSearch().get('lotType')).toBeNull();
    /* 품목 · 창고 · 위치는 「조건 더보기」에 접힌 줄이다(입하 예정 조회와 같다 · C-6). */
    const detailToggle = screen.getByRole('button', { name: messages.common.filterMore.open });
    expect(detailToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('창고 검색')).not.toBeVisible();
    await choose(user, 'LOT 유형', '합성 자재');
    await user.click(detailToggle);
    expect(screen.getByRole('button', { name: messages.common.filterMore.close })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await pickWarehouse(user, 'SAMPLE-WH-01');
    await user.type(screen.getByLabelText('LOT 스캔'), 'SAMPLE-LOT-001');
    expect(screen.queryByText('일부 LOT 유형만 표시됩니다.')).not.toBeInTheDocument();
    expect(screen.queryByText('일부 창고만 표시됩니다.')).not.toBeInTheDocument();
    expect(locationSearch().get('lotType')).toBeNull();

    await user.click(screen.getByRole('button', { name: '조회' }));
    expect(locationSearch().get('lotType')).toBe('SAMPLE_MATERIAL');
    expect(locationSearch().get('q')).toBe('SAMPLE-LOT-001');
    expect(locationSearch().get('status')).toBeNull();
    /* 현재 상태는 카드 위쪽 단추로 고르고, 누르면 바로 거른다(사용자 2026-10-30). 조건 줄에는 칸이 없다. */
    expect(screen.getByLabelText('현재 상태')).toHaveAttribute('role', 'group');
    const statuses = within(screen.getByRole('group', { name: '현재 상태' }));
    /* 「전체」 단추는 없다 — 아무 단추도 눌려 있지 않으면 전체다(사용자 지시 2026-11-24). */
    expect(statuses.queryByRole('button', { name: /^전체/ })).toBeNull();
    expect(statuses.queryByRole('button', { pressed: true })).toBeNull();
    await user.click(
      await statuses.findByRole('button', { name: /^합성 정상 \(미사용\)\s*\d*건?$/ }),
    );
    await waitFor(() => expect(locationSearch().get('status')).toBe('SAMPLE_NORMAL'));
    expect(
      statuses.getByRole('button', { name: /^합성 정상 \(미사용\)\s*\d*건?$/, pressed: true }),
    ).toBeVisible();
    expect(locationSearch().get('lotType')).toBe('SAMPLE_MATERIAL');
    expect(locationSearch().get('q')).toBe('SAMPLE-LOT-001');
    expect(locationSearch().get('warehouse')).toBe('101');
    expect(locationSearch().get('from')).toBe('2026-08-01');
    expect((await screen.findAllByText('7'))[0]).toBeVisible();
    const summary = within(screen.getByRole('group', { name: '현재 상태 요약' }));
    expect(summary.getAllByText('건')).toHaveLength(3);
    const cardLabels = summary.getAllByRole('group').map((card) => card.getAttribute('aria-label'));
    expect(cardLabels.join()).toBe('합성 정상 (미사용),합성 불량,합성 대기,합성 폐기');
    expect(summary.getByText('0')).toBeVisible();
    expect(summary.getByText('집계 불가')).toBeVisible();
    expect(screen.getByText('SAMPLE_UNKNOWN (목록 미확정)')).toBeVisible();
    /* 품목은 코드 · 이름 두 칸이다(#1728). */
    expect(screen.getAllByText('SAMPLE-ITEM-01').length).toBeGreaterThan(0);
    expect(screen.getAllByText('합성 품목 (미사용)').length).toBeGreaterThan(0);
    expect(screen.getByText('조회 권한이 없는 LOT 2건을 제외했습니다.')).toBeVisible();
    // 오른쪽 끝은 마지막 갱신 + [갱신] — 자동 갱신 안내는 없다(사용자 2026-10-30).
    expect(screen.getByText(/^마지막 갱신 /)).toBeVisible();
    expect(screen.queryByText(/자동 갱신/)).not.toBeInTheDocument();
    const summaryCalls = requestCount(urls, '/quality/lot-status-summary');
    const listCalls = requestCount(urls, '/quality/lot-statuses');
    await user.click(screen.getByRole('button', { name: '갱신' }));
    await waitFor(() =>
      expect(requestCount(urls, '/quality/lot-status-summary')).toBe(summaryCalls + 1),
    );
    expect(requestCount(urls, '/quality/lot-statuses')).toBe(listCalls + 1);
    const table = screen.getByRole('table', { name: 'LOT 현황' });
    /* FR-035 — 「입하 LOT」 칸이 더해져 일곱 칸, #1728 품목을 코드 · 이름으로 나눠 여덟 칸이다. */
    expect(within(table).getAllByRole('columnheader')).toHaveLength(8);
    expect(within(table).getByText('0')).toBeVisible();
  });

  it('이력 모드로 바꾸면 다른 조건은 보존하고 선택 LOT만 제거한다', async () => {
    renderScreen('/quality/lot-status?lotType=SAMPLE_MATERIAL&lot=404&from=2026-08-01');
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: '변경 이력' }));
    await waitFor(() => expect(locationSearch().get('mode')).toBe('history'));
    const historyMode = within(screen.getByRole('region', { name: '이력 조회 조건' })).getByRole(
      'button',
      { name: '변경 이력', pressed: true },
    );
    expect(historyMode).toBeVisible();
    /* 단추가 새 카드에 다시 서도 초점은 고른 단추에 남는다(헤더 점검 #210). */
    await waitFor(() => expect(historyMode).toHaveFocus());
    /* 「LOT 이력」 제목은 두지 않는다(2026-11-02) — 구역 이름만 남는다. */
    expect(screen.getByRole('region', { name: 'LOT 이력' })).toBeVisible();
    expect(locationSearch().get('lotType')).toBe('SAMPLE_MATERIAL');
    expect(locationSearch().get('from')).toBe('2026-08-01');
    expect(locationSearch().get('lot')).toBeNull();
    /* 종료일이 주소에 없으면 오늘이라 바로 조회한다(2026-11-02). */
    expect(screen.queryByText('기간을 선택하고 조회하세요')).not.toBeInTheDocument();
  });

  it('이력 모드 최초 진입에서는 현재 조회 선택지를 요청하지 않는다', async () => {
    const { urls } = renderScreen('/quality/lot-status?mode=history', 'ready', holdRoutes());

    /* 기간이 없으면 시작일 · 종료일 모두 오늘로 바로 조회한다(2026-11-02). */
    expect(screen.queryByText('기간을 선택하고 조회하세요')).not.toBeInTheDocument();
    await waitFor(() => expect(requestCount(urls, '/app/users')).toBe(1));
    expect(lastRequest(urls, '/app/users')?.searchParams.get('includeInactive')).toBe('true');
    for (const path of ['/mdm/items', '/mdm/warehouses']) {
      expect(requestCount(urls, path)).toBe(0);
    }
    // 상태 이름을 풀 LOT 상태 기준값과, LOT 번호 왼쪽 유형 라벨을 풀 LOT 유형 기준값을 읽는다(사용자 2026-11-02).
    await waitFor(() =>
      expect(
        urls
          .filter(({ pathname }) => pathname === '/mdm/code-values')
          .map((url) => url.searchParams.get('codeGroupCode')),
      ).toEqual(expect.arrayContaining(['LOT_STATUS', 'LOT_TYPE'])),
    );
  });

  it.each([
    [200, 3, '일부 처리자만 표시됩니다.'],
    [500, 2, '처리자 목록을 불러오지 못했습니다.'],
  ])(
    '행위자 목록 상태 %i에서도 필터를 감추지 않고 안내문은 달지 않는다',
    async (status, total, note) => {
      renderScreen('/quality/lot-status?mode=history', 'ready', holdRoutes(200, status, total));
      /* 행위자는 「조건 더보기」에 접혀 있다(2026-11-02 · C-6) — 펼치면 보인다. */
      await userEvent
        .setup()
        .click(screen.getByRole('button', { name: messages.common.filterMore.open }));

      expect(screen.queryByText(note)).not.toBeInTheDocument();
      expect(screen.getByLabelText('처리자')).toBeVisible();
    },
  );

  it('이력 초안을 조회할 때만 URL에 적용하고 이력 초기화가 LOT 조건을 보존한다', async () => {
    const { urls } = renderScreen(
      '/quality/lot-status?mode=history&lotType=SAMPLE_MATERIAL&page=3&from=2026-08-01&to=2026-08-07&actor=601&historyLot=OLD&historyPage=4',
      'ready',
      [...holdRoutes(), ...eventRoutes()],
    );
    const user = userEvent.setup();

    await pickDate(user, screen.getByLabelText('조회 시작일'), '2026-07-20');
    await pickDate(user, screen.getByLabelText('조회 종료일'), '2026-07-25');
    await choose(user, '처리자', '합성 해제자 (미사용)');
    await user.clear(screen.getByLabelText('LOT 스캔'));
    await user.type(screen.getByLabelText('LOT 스캔'), 'SAMPLE-LOT-001');
    expect(locationSearch().get('historyLot')).toBe('OLD');

    await user.click(screen.getByRole('button', { name: '조회' }));
    expect(Object.fromEntries(locationSearch())).toMatchObject({
      mode: 'history',
      lotType: 'SAMPLE_MATERIAL',
      page: '3',
      from: '2026-07-20',
      to: '2026-07-25',
      actor: '602',
      historyLot: 'SAMPLE-LOT-001',
    });
    expect(locationSearch().get('historyPage')).toBeNull();
    // 조건마다 보류 사건을 끝 쪽까지(2쪽) 읽는다.
    await waitFor(() => expect(requestCount(urls, '/quality/lot-hold-events')).toBe(4));
    expect(requestCount(urls, '/trace/lot-status-events')).toBe(2);

    await user.click(screen.getByRole('button', { name: '초기화' }));
    for (const key of ['from', 'to', 'actor', 'historyLot', 'historyPage']) {
      expect(locationSearch().get(key)).toBeNull();
    }
    expect(locationSearch().get('lotType')).toBe('SAMPLE_MATERIAL');
    expect(locationSearch().get('page')).toBe('3');
  });

  it('보류 등록·해제와 상태 변경을 한 표에 시간순으로 합쳐 보인다', async () => {
    const { urls } = renderScreen(
      '/quality/lot-status?mode=history&from=2026-08-01&to=2026-08-07&actor=601',
      'ready',
      [...holdRoutes(), ...eventRoutes()],
    );
    const table = await screen.findByRole('table', { name: 'LOT 이력' });

    expect(screen.queryByText(/전체 상태 전이는 기록되지 않습니다/)).not.toBeInTheDocument();
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((header) => (header.textContent ?? '').replace('drag_indicator', '')),
    ).toEqual(['처리 일시', 'LOT 번호', '처리 유형', '상태', '상태 변경', '처리자', '처리 사유']);
    const rows = within(table).getAllByRole('row');
    // 일시는 공장 시각(UTC+7)이다(omf-all-around#20). 최신이 위.
    // 행위자 필터(601)가 상태 변경 줄에도 걸린다 — 응답의 상태 변경은 601 이 한 것이라 남는다.
    expect(rows).toHaveLength(5);
    expect(rows[1]).toHaveTextContent(
      '2026-08-21 09:00SAMPLE-LOT-001상태 변경합성 불량합성 대기 → 합성 불량합성 등록자불합격',
    );
    expect(rows[2]).toHaveTextContent('2026-08-21 08:00SAMPLE-LOT-001보류 해제');
    expect(rows[3]).toHaveTextContent('2026-08-20 07:00SAMPLE-LOT-001보류 등록');
    expect(rows[4]).toHaveTextContent('2026-08-19 06:00SAMPLE-LOT-002보류 등록');
    expect(within(table).getByText('사건 응답 이름')).toBeVisible();
    expect(within(table).getByText('이름 미확인')).toBeVisible();
    expect(screen.getByText('총 4건')).toBeVisible();

    const holdRequest = lastRequest(urls, '/quality/lot-hold-events');
    expect(holdRequest?.searchParams.get('actorId')).toBe('601');
    expect(holdRequest?.searchParams.get('sort')).toBe('occurredDesc');
    const statusRequest = lastRequest(urls, '/trace/lot-status-events');
    expect(statusRequest?.searchParams.get('occurredFrom')).toContain('2026-08-01T00:00:00');
    expect(statusRequest?.searchParams.get('occurredTo')).toContain('2026-08-08T00:00:00');
    expect(statusRequest?.searchParams.get('actorId')).toBeNull();
  });

  it('상태 변경 줄도 행위자·LOT 번호 조건으로 거른다', async () => {
    renderScreen(
      '/quality/lot-status?mode=history&from=2026-08-01&to=2026-08-07&actor=602&historyLot=SAMPLE-LOT-001',
      'ready',
      [...holdRoutes(), ...eventRoutes()],
    );
    const table = await screen.findByRole('table', { name: 'LOT 이력' });

    // 보류 사건 스텁은 조건을 무시하고 3건을 준다. 상태 변경(행위자 601)만 화면이 걸러 뺀다.
    expect(within(table).queryByRole('cell', { name: '상태 변경' })).not.toBeInTheDocument();
    expect(within(table).queryByText('불합격')).not.toBeInTheDocument();
    expect(screen.getByText('총 3건')).toBeVisible();
  });

  it('기간 미적용·오류·빈 결과를 밝힌다', async () => {
    /* 기간을 비워 두면(시작일만 지운 주소) 조회 전 안내를 보인다. */
    const { unmount } = renderScreen(
      '/quality/lot-status?mode=history&from=&to=',
      'ready',
      holdRoutes(),
    );
    expect(screen.getByText('기간을 선택하고 조회하세요')).toBeVisible();
    unmount();

    const failed = renderScreen(
      '/quality/lot-status?mode=history&from=2026-08-01&to=2026-08-07',
      'ready',
      [...holdRoutes(), ...eventRoutes(500)],
    );
    const user = userEvent.setup();
    expect(await screen.findByText('LOT 이력을 불러오지 못했습니다.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'LOT 이력 다시 시도' }));
    await waitFor(() => expect(requestCount(failed.urls, '/trace/lot-status-events')).toBe(2));
    failed.unmount();

    renderScreen('/quality/lot-status?mode=history&from=2026-08-01&to=2026-08-07', 'ready', [
      ...holdRoutes(),
      ...eventRoutes(200, true),
    ]);
    expect(await screen.findByText(messages.lotStatusHistory.history.empty.title)).toBeVisible();
    expect(screen.getByText(messages.lotStatusHistory.history.empty.description)).toBeVisible();
  });

  it('첫 응답을 기다리는 동안 로딩 상태를 표시한다', () => {
    const baseFetch = fetchFor('ready', holdRoutes());
    renderWithProviders(<ScreenWithSession />, {
      session: SYNTHETIC_SESSION,
      route: '/quality/lot-status?mode=history&from=2026-08-01&to=2026-08-07',
      fetch: async (request) =>
        new URL(request.url).pathname === '/quality/lot-hold-events'
          ? new Promise<Response>(() => undefined)
          : baseFetch(request),
    });

    expect(screen.getByRole('status', { name: 'LOT 이력을 불러오는 중' })).toBeVisible();
  });

  it('합친 이력을 화면에서 쪽으로 나누고 쪽을 넘겨도 다시 부르지 않는다', async () => {
    const statusEvents = Array.from({ length: 21 }, (_, index) => ({
      lotStatusHistoryId: 1000 + index,
      lotId: 401,
      lotNo: `SAMPLE-LOT-${String(100 + index)}`,
      toStatusCode: 'SAMPLE_NORMAL',
      transitionCode: 'C4',
      changedBy: null,
      changedAt: `2026-08-02T${String(index).padStart(2, '0')}:00:00+09:00`,
    }));
    const { urls } = renderScreen(
      '/quality/lot-status?mode=history&from=2026-08-01&to=2026-08-07',
      'ready',
      [
        ...holdRoutes(),
        route('/quality/lot-hold-events', () =>
          jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } }),
        ),
        route('/trace/lot-status-events', () => jsonResponse({ items: statusEvents })),
      ],
    );
    const user = userEvent.setup();

    expect(await screen.findByText('총 21건')).toBeVisible();
    expect(screen.getByText('1 / 2')).toBeVisible();
    // 최신(20시)이 맨 위, 최초 등록 전이는 이전 상태가 「최초」다.
    expect(screen.getAllByRole('row')[1]).toHaveTextContent(
      'SAMPLE-LOT-120상태 변경합성 정상 (미사용)최초 → 합성 정상',
    );
    await user.click(screen.getByRole('button', { name: '다음' }));
    expect(await screen.findByText('2 / 2')).toBeVisible();
    expect(locationSearch().get('historyPage')).toBe('2');
    expect(screen.getByText('SAMPLE-LOT-100')).toBeVisible();
    expect(screen.getByRole('button', { name: '다음' })).toBeDisabled();
    expect(requestCount(urls, '/trace/lot-status-events')).toBe(1);
  });

  it('초기화는 현재 모드 조건·쪽·선택만 지우고 이력 조건은 보존한다', async () => {
    renderScreen(
      '/quality/lot-status?lotType=SAMPLE_MATERIAL&q=LOT&page=3&lot=404&from=2026-08-01',
    );
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: '초기화' }));
    expect(locationSearch().get('lotType')).toBeNull();
    expect(locationSearch().get('q')).toBeNull();
    expect(locationSearch().get('page')).toBeNull();
    expect(locationSearch().get('lot')).toBeNull();
    expect(locationSearch().get('from')).toBe('2026-08-01');
  });

  it.each([
    ['empty', '등록된 LOT 유형이 없습니다.'],
    ['error', 'LOT 유형 목록을 불러오지 못했습니다.'],
  ] as const)('LOT 유형 기준값이 %s 여도 「전체」로 조회한다', async (state, note) => {
    const { urls } = renderScreen('/quality/lot-status', state);
    const user = userEvent.setup();

    expect(screen.queryByText(note)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '조회' }));
    expect(locationSearch().get('lotType')).toBe('ALL');
    await waitFor(() => expect(requestCount(urls, '/quality/lot-statuses')).toBe(1));
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('lotTypeCode')).toBeNull();
    expect(
      lastRequest(urls, '/quality/lot-status-summary')?.searchParams.get('lotTypeCode'),
    ).toBeNull();
  });

  it('LOT 유형 기준값 요청 중에도 조회는 열려 있다', async () => {
    renderWithProviders(<ScreenWithSession />, {
      session: SYNTHETIC_SESSION,
      route: '/quality/lot-status',
      fetch: async () => new Promise<Response>(() => undefined),
    });

    expect(screen.queryByText('LOT 유형 목록을 불러오는 중입니다.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '조회' })).toBeEnabled();
  });

  it('유형 「전체」 요약은 상태마다 유형별 건수를 더한다', async () => {
    renderScreen('/quality/lot-status?lotType=ALL', 'ready', [
      route('/quality/lot-statuses', () => jsonResponse(list([statusRow]))),
      route('/quality/lot-status-summary', () =>
        jsonResponse({
          counts: [
            { statusCode: 'SAMPLE_DEFECTIVE', lotCount: 3, lotTypeCode: 'SAMPLE_MATERIAL' },
            { statusCode: 'SAMPLE_DEFECTIVE', lotCount: 4, lotTypeCode: 'SAMPLE_PRODUCT' },
          ],
          asOf: '2026-08-21T12:34:00+09:00',
        }),
      ),
    ]);
    const group = await screen.findByRole('group', { name: '현재 상태 요약' });

    expect(within(group).getByText('7')).toBeVisible();
  });

  it('목록 실패가 요약 카드를 가리지 않는다', async () => {
    const { urls } = renderScreen(
      '/quality/lot-status?lotType=SAMPLE_MATERIAL',
      'ready',
      qualityRoutes(500),
    );
    const user = userEvent.setup();

    expect(await screen.findByText('LOT 목록을 불러오지 못했습니다.')).toBeVisible();
    expect(screen.getAllByText('7')[0]).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'LOT 목록 다시 시도' }));
    await waitFor(() => expect(requestCount(urls, '/quality/lot-statuses')).toBe(2));
    expect(requestCount(urls, '/quality/lot-status-summary')).toBe(1);
  });

  it('요약 실패가 LOT 목록을 가리지 않는다', async () => {
    const { urls } = renderScreen(
      '/quality/lot-status?lotType=SAMPLE_MATERIAL',
      'ready',
      qualityRoutes(200, 500),
    );
    const user = userEvent.setup();

    expect(await screen.findByText('현재 상태 요약을 불러오지 못했습니다.')).toBeVisible();
    expect(screen.getByText('SAMPLE-LOT-001')).toBeVisible();
    await user.click(screen.getByRole('button', { name: '현재 상태 요약 다시 시도' }));
    await waitFor(() => expect(requestCount(urls, '/quality/lot-status-summary')).toBe(2));
    expect(requestCount(urls, '/quality/lot-statuses')).toBe(1);
  });

  it.each([
    ['/quality/lot-statuses', 'LOT 목록을 불러오는 중', '조회 권한이 없는 LOT 2건을 제외했습니다.'],
    ['/quality/lot-status-summary', '현재 상태 요약을 불러오는 중', 'SAMPLE-LOT-001'],
  ])('한쪽만 로딩 중이어도 %s 상태를 독립 표시한다', async (pendingPath, label, success) => {
    const resolvedFetch = fetchFor();
    renderWithProviders(<ScreenWithSession />, {
      session: SYNTHETIC_SESSION,
      route: '/quality/lot-status?lotType=SAMPLE_MATERIAL',
      fetch: async (request) =>
        new URL(request.url).pathname === pendingPath
          ? new Promise<Response>(() => undefined)
          : resolvedFetch(request),
    });

    expect(screen.getByRole('status', { name: label })).toBeVisible();
    expect(await screen.findByText(success)).toBeVisible();
  });

  it.each([
    [0, 200, '알 수 없음'],
    [null, 500, '품목 목록 조회 실패'],
  ] as const)(
    '수량 null·품목 fallback·범위 밖 %s에서 내부 ID를 숨긴다',
    async (scope, itemStatus, itemMessage) => {
      renderScreen(
        '/quality/lot-status?lotType=SAMPLE_MATERIAL',
        'ready',
        qualityRoutes(200, 200, [{ ...statusRow, itemId: 999, onHandQty: undefined }], 1, scope),
        itemStatus,
      );

      const table = await screen.findByRole('table', { name: 'LOT 현황' });
      expect(within(table).getByText(itemMessage)).toBeVisible();
      /* 수량 칸과 (품목을 못 푼) 품목코드 칸이 「—」다(#1728). */
      expect(within(table).getAllByText('—').length).toBeGreaterThan(0);
      expect(within(table).queryByText('999')).not.toBeInTheDocument();
      expect(screen.queryByText(/조회 권한이 없는 LOT .*건을 제외/)).not.toBeInTheDocument();
    },
  );

  it('품목 목록 첫 쪽에 없는 품목도 이름을 보인다 — 보이는 행의 품목만 한 번씩 상세로 푼다 (#1336)', async () => {
    const { urls } = renderScreen(
      '/quality/lot-status?lotType=SAMPLE_MATERIAL',
      'ready',
      qualityRoutes(200, 200, [
        { ...statusRow, lotId: 401, lotNo: 'SAMPLE-LOT-001', itemId: 104 },
        { ...statusRow, lotId: 402, lotNo: 'SAMPLE-LOT-002', itemId: 104 },
        { ...statusRow, lotId: 403, lotNo: 'SAMPLE-LOT-003', itemId: 103 },
      ]),
    );

    const table = await screen.findByRole('table', { name: 'LOT 현황' });
    expect(await within(table).findAllByText('합성 51번째 품목')).toHaveLength(2);
    expect(within(table).queryByText('알 수 없음')).not.toBeInTheDocument();
    const detailCalls = urls
      .map(({ pathname }) => pathname)
      .filter((pathname) => ITEM_DETAIL_PATH.test(pathname))
      .sort();
    expect(detailCalls).toEqual(['/mdm/items/103', '/mdm/items/104']);
  });

  it('품목 이름 로딩 중에도 내부 ID 대신 로딩 상태를 표시한다', async () => {
    const resolvedFetch = fetchFor(
      'ready',
      qualityRoutes(200, 200, [{ ...statusRow, itemId: 999 }]),
    );
    renderWithProviders(<ScreenWithSession />, {
      session: SYNTHETIC_SESSION,
      route: '/quality/lot-status?lotType=SAMPLE_MATERIAL',
      fetch: async (request) =>
        ITEM_DETAIL_PATH.test(new URL(request.url).pathname)
          ? new Promise<Response>(() => undefined)
          : resolvedFetch(request),
    });

    const table = await screen.findByRole('table', { name: 'LOT 현황' });
    expect(within(table).getByText('불러오는 중…')).toBeVisible();
    expect(within(table).queryByText('999')).not.toBeInTheDocument();
  });

  it.each([
    [0, null, '조건에 맞는 LOT이 없습니다'],
    [101, '3', '이 쪽에는 결과가 없습니다'],
  ] as const)('빈 목록 total=%i의 사유를 구분한다', async (total, page, message) => {
    const suffix = page === null ? '' : `&page=${page}`;
    const { urls } = renderScreen(
      `/quality/lot-status?lotType=SAMPLE_MATERIAL${suffix}`,
      'ready',
      qualityRoutes(200, 200, [], total),
    );
    expect(await screen.findByText(message)).toBeVisible();
    const listUrl = urls.find(({ pathname }) => pathname === '/quality/lot-statuses');
    expect(listUrl?.searchParams.get('page')).toBe(page);
  });

  /* 열 순서 · 줄 누르기 · 고른 줄 표시는 검사 조회·판정 대기 목록을 따른다(사용자 2026-10-30). */
  it('LOT · 품목 · 상태 · 수량 · 사유 · 일시 순서이고 줄 아무 곳이나 눌러 고른다', async () => {
    const rows = [{ ...statusRow, lotId: 401, lotNo: 'SAMPLE-LOT-Z' }];
    renderScreen('/quality/lot-status?lotType=SAMPLE_MATERIAL', 'ready', [
      ...qualityRoutes(200, 200, rows, 1),
      ...detailRoutes(),
    ]);
    const user = userEvent.setup();
    const table = await screen.findByRole('table', { name: 'LOT 현황' });

    /* FR-035 — 「입하 LOT」 칸이 최종 변경일 앞에 더해졌다. */
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((header) => (header.textContent ?? '').replace('drag_indicator', '')),
    ).toEqual([
      'LOT 번호',
      '품목코드',
      '품목명',
      '상태',
      '보유 수량',
      '상태 사유',
      '입하 LOT',
      '최종 변경일',
    ]);
    const row = await within(table).findByRole('row', { name: /SAMPLE-LOT-Z/ });
    await user.click(within(row).getAllByRole('cell')[2]!);
    await waitFor(() => expect(locationSearch().get('lot')).toBe('401'));
    expect(within(row).queryByRole('button')).toBeNull();
    expect(within(row).getByText('SAMPLE-LOT-Z')).toHaveAttribute('aria-current', 'true');
  });

  /* 피처 018 FR-016·FR-017 — 반제품 줄의 수량 칸은 남은 수량, 「남은 수량 있는 것만」 기본 켬이 목록 · 요약에 같이 걸린다. */
  it('US1-1·US1-2 반제품 줄의 보유 수량 칸은 남은 수량이고 목록 · 요약을 wipRemainingOnly=true 로 묻는다', async () => {
    const rows = [
      {
        ...statusRow,
        lotId: 402,
        lotNo: 'SAMPLE-WIP-S2',
        lotTypeCode: 'WIP',
        onHandQty: undefined,
        wipRemainingQty: 25,
      },
    ];
    const { urls } = renderScreen('/quality/lot-status?lotType=WIP', 'ready', [
      ...qualityRoutes(200, 200, rows, 1),
    ]);
    const table = await screen.findByRole('table', { name: 'LOT 현황' });
    const row = await within(table).findByRole('row', { name: /SAMPLE-WIP-S2/ });

    expect(within(row).getByText('25')).toBeVisible();
    await waitFor(() => {
      expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('wipRemainingOnly')).toBe(
        'true',
      );
    });
    expect(
      lastRequest(urls, '/quality/lot-status-summary')?.searchParams.get('wipRemainingOnly'),
    ).toBe('true');
  });

  it('US1-3·SC-006 반제품이 아닌 유형은 질의에 칸이 없고 줄 수량은 지금 그대로', async () => {
    const { urls } = renderScreen('/quality/lot-status?lotType=SAMPLE_MATERIAL', 'ready', [
      ...qualityRoutes(200, 200, [{ ...statusRow, onHandQty: 7, wipRemainingQty: 99 }], 1),
    ]);
    const table = await screen.findByRole('table', { name: 'LOT 현황' });
    const row = await within(table).findByRole('row', { name: /SAMPLE-LOT-001/ });

    expect(within(row).getByText('7')).toBeVisible();
    expect(within(row).queryByText('99')).toBeNull();
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.has('wipRemainingOnly')).toBe(
      false,
    );
  });

  it('고른 LOT 줄을 다시 누르면 선택을 푼다', async () => {
    const rows = [{ ...statusRow, lotId: 401, lotNo: 'SAMPLE-LOT-Z' }];
    renderScreen('/quality/lot-status?lotType=SAMPLE_MATERIAL', 'ready', [
      ...qualityRoutes(200, 200, rows, 1),
      ...detailRoutes(),
    ]);
    const user = userEvent.setup();
    const table = await screen.findByRole('table', { name: 'LOT 현황' });
    const row = await within(table).findByRole('row', { name: /SAMPLE-LOT-Z/ });

    await user.click(within(row).getAllByRole('cell')[2]!);
    await waitFor(() => expect(locationSearch().get('lot')).toBe('401'));
    await user.click(within(row).getAllByRole('cell')[2]!);
    await waitFor(() => expect(locationSearch().get('lot')).toBeNull());
  });

  it('세 열만 서버 정렬하고 정렬 변경 시 첫 쪽으로 돌아간다', async () => {
    const rows = [
      { ...statusRow, lotId: 401, lotNo: 'SAMPLE-LOT-Z' },
      { ...statusRow, lotId: 402, lotNo: 'SAMPLE-LOT-A' },
    ];
    const { urls } = renderScreen(
      '/quality/lot-status?lotType=SAMPLE_MATERIAL&sort=itemDesc&page=3',
      'ready',
      qualityRoutes(200, 200, rows, 120),
    );
    const user = userEvent.setup();
    const table = await screen.findByRole('table', { name: 'LOT 현황' });
    /* 머리칸에는 열 옮기기 손잡이 아이콘(글자 이름 drag_indicator)이 함께 선다 — 검사 조회·판정 목록과 같다. */
    const headerText = (element: Element): string =>
      (element.textContent ?? '').replace('drag_indicator', '');
    const itemHeader = within(table)
      .getAllByRole('columnheader')
      .find((header) => headerText(header) === '품목코드');

    expect(itemHeader).toHaveAttribute('aria-sort', 'descending');
    expect(
      within(table)
        .getAllByRole('button')
        .filter((button) => button.closest('th') !== null)
        .map(headerText),
    ).toEqual(['LOT 번호', '품목코드', '최종 변경일']);
    await user.click(within(table).getByRole('button', { name: 'LOT 번호' }));
    await waitFor(() => expect(locationSearch().get('sort')).toBe('lotNoAsc'));
    await waitFor(() => expect(requestCount(urls, '/quality/lot-statuses')).toBe(2));
    expect(locationSearch().get('page')).toBeNull();
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('sort')).toBe('lotNoAsc');
    expect(requestCount(urls, '/quality/lot-status-summary')).toBe(1);
    expect(
      within(screen.getByRole('table', { name: 'LOT 현황' })).getAllByRole('row')[1],
    ).toHaveTextContent('SAMPLE-LOT-Z');
    await user.click(within(table).getByRole('button', { name: 'LOT 번호' }));
    await waitFor(() => expect(locationSearch().get('sort')).toBe('lotNoDesc'));
    await user.click(within(table).getByRole('button', { name: 'LOT 번호' }));
    await waitFor(() => expect(locationSearch().get('sort')).toBeNull());
    const latestHeader = screen
      .getAllByRole('columnheader')
      .find((header) => headerText(header) === '최종 변경일');
    expect(latestHeader).toHaveAttribute('aria-sort', 'descending');
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('sort')).toBe(
      'latestTransitionDesc',
    );
    expect(requestCount(urls, '/quality/lot-status-summary')).toBe(1);
  });

  it('이전·다음 쪽 이동을 URL과 목록 요청에만 반영한다', async () => {
    const { urls } = renderScreen('/quality/lot-status?lotType=SAMPLE_MATERIAL');
    const user = userEvent.setup();

    expect(await screen.findByText('1 / 6')).toBeVisible();
    expect(screen.getAllByText('총 101건')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: '다음' }));
    await waitFor(() => expect(locationSearch().get('page')).toBe('2'));
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('page')).toBe('2');
    expect(requestCount(urls, '/quality/lot-status-summary')).toBe(1);
    await user.click(screen.getByRole('button', { name: '이전' }));
    await waitFor(() => expect(locationSearch().get('page')).toBeNull());
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('page')).toBeNull();
  });

  it('쪽 크기를 바꾸면 그 크기로 첫 쪽을 다시 부른다', async () => {
    const { urls } = renderScreen('/quality/lot-status?lotType=SAMPLE_MATERIAL&page=2');
    const user = userEvent.setup();

    await screen.findByText('2 / 6');
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('size')).toBe('20');
    await user.click(screen.getByRole('combobox', { name: '페이지 크기' }));
    await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /50건$/ }));
    await waitFor(() => expect(locationSearch().get('size')).toBe('50'));
    expect(locationSearch().get('page')).toBeNull();
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('size')).toBe('50');
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('page')).toBeNull();
  });

  it('URL과 다른 서버 page·size를 쪽 표시와 이동의 정본으로 쓴다', async () => {
    const { urls } = renderScreen(
      '/quality/lot-status?lotType=SAMPLE_MATERIAL&page=9',
      'ready',
      qualityRoutes(200, 200, [statusRow], 31, 2, { page: 2, size: 20 }),
    );
    const user = userEvent.setup();

    expect(await screen.findByText('2 / 2')).toBeVisible();
    expect(screen.getByRole('combobox', { name: '페이지 크기' })).toHaveTextContent('20건');
    expect(screen.getByRole('button', { name: '다음' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '이전' }));
    await waitFor(() => expect(locationSearch().get('page')).toBeNull());
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('page')).toBeNull();
  });

  it('쪽 재조회가 지연돼도 기존 표와 현재 초점을 유지한다', async () => {
    const resolvedFetch = fetchFor();
    let releaseNext: (() => void) | undefined;
    renderWithProviders(<ScreenWithSession />, {
      session: SYNTHETIC_SESSION,
      route: '/quality/lot-status?lotType=SAMPLE_MATERIAL',
      fetch: async (request) => {
        const url = new URL(request.url);
        if (url.pathname === '/quality/lot-statuses' && url.searchParams.get('page') === '2') {
          return new Promise<Response>((resolve) => {
            releaseNext = () =>
              resolve(
                jsonResponse({ items: [statusRow], page: { page: 2, size: 20, total: 101 } }),
              );
          });
        }
        return resolvedFetch(request);
      },
    });
    const user = userEvent.setup();

    await screen.findByText('1 / 6');
    const next = screen.getByRole('button', { name: '다음' });
    await user.click(next);
    await waitFor(() => expect(releaseNext).toBeDefined());
    expect(next).toHaveFocus();
    expect(screen.getByRole('status', { name: 'LOT 목록 갱신 중' })).toBeVisible();
    expect(screen.getByRole('table', { name: 'LOT 현황' }).closest('[aria-busy]')).toHaveAttribute(
      'aria-busy',
      'true',
    );
    releaseNext?.();
    expect(await screen.findByText('2 / 6')).toBeVisible();
    expect(screen.queryByRole('status', { name: 'LOT 목록 갱신 중' })).not.toBeInTheDocument();
  });

  it('전체 범위 밖 쪽은 첫 쪽 복구 동작을 제공한다', async () => {
    const { urls } = renderScreen(
      '/quality/lot-status?lotType=SAMPLE_MATERIAL&page=7',
      'ready',
      qualityRoutes(200, 200, [], 101),
    );
    const user = userEvent.setup();

    expect(await screen.findByText('이 쪽에는 결과가 없습니다')).toBeVisible();
    await user.click(screen.getByRole('button', { name: '첫 쪽으로' }));
    await waitFor(() => expect(locationSearch().get('page')).toBeNull());
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('page')).toBeNull();
  });

  it('LOT 선택을 URL에 보존하고 상세 원문을 표시한다', async () => {
    renderScreen(
      '/quality/lot-status?lotType=SAMPLE_MATERIAL&page=3&sort=lotNoAsc&from=2026-08-01',
      'ready',
      [...qualityRoutes(), ...detailRoutes()],
    );
    const user = userEvent.setup();

    await user.click(await screen.findByText('SAMPLE-LOT-001'));
    await waitFor(() => expect(locationSearch().get('lot')).toBe('401'));
    expect(locationSearch().get('sort')).toBe('lotNoAsc');
    expect(locationSearch().get('from')).toBe('2026-08-01');

    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    expect(within(detail).getByText('합성 자재')).toBeVisible();
    expect(within(detail).getByText('합성 불량')).toBeVisible();
    /* 품목은 품목코드 · 품목명 두 칸(품목 표기 분리). */
    expect(within(detail).getByText('SAMPLE-ITEM-01')).toBeVisible();
    expect(within(detail).getByText('합성 품목 (미사용)')).toBeVisible();
    expect(within(detail).getByText('SAMPLE-LOT-001')).toBeVisible();
    expect(within(detail).getByText('120')).toBeVisible();
    expect(within(detail).getByText('2027-08-20')).toBeVisible();
    // 제조 일시는 공장 시각(UTC+7) — +09:00 08:30 은 06:30 이다(omf-all-around#20).
    expect(within(detail).getByText('2026-08-20 06:30')).toBeVisible();
    // 늘 막혀 있던 「LOT 상태 변경」 단추는 뺐다(사용자 2026-10-30).
    expect(within(detail).queryByRole('button', { name: 'LOT 상태 변경' })).not.toBeInTheDocument();
    // 안내 문구는 뺐다(사용자 2026-10-30).
    expect(within(detail).queryByText(/화면에서 진행하세요/)).not.toBeInTheDocument();
    expect(within(detail).queryByRole('link')).not.toBeInTheDocument();
    expect(within(detail).queryByText(/W-03-0/)).not.toBeInTheDocument();

    /* 상세는 목록 옆 칸이다(사용자 2026-10-30) — 목록이 그대로 남고 쪽·조건도 그대로다. */
    expect(screen.getByRole('table', { name: 'LOT 현황' })).toBeVisible();
    expect(locationSearch().get('page')).toBe('3');
    expect(locationSearch().get('from')).toBe('2026-08-01');
  });

  it('상세 참조·날짜가 없을 때 내부 ID를 숨기고 원문 경계를 보존한다', async () => {
    renderScreen(
      '/quality/lot-status?lot=401',
      'ready',
      detailRoutes(200, {
        itemId: 999,
        lotTypeCode: 'SAMPLE_UNKNOWN_TYPE',
        statusCode: 'SAMPLE_UNKNOWN_STATUS',
        expiryDate: null,
        manufacturedAt: null,
      }),
    );

    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    expect(await within(detail).findByText('알 수 없음')).toBeVisible();
    expect(within(detail).queryByText('999')).not.toBeInTheDocument();
    expect(within(detail).getByText('SAMPLE_UNKNOWN_TYPE (목록 미확정)')).toBeVisible();
    expect(within(detail).getByText('SAMPLE_UNKNOWN_STATUS (목록 미확정)')).toBeVisible();
    // 품목명(못 푼 품목은 안내가 품목코드 칸에) · 유효기한 · 제조 시각 · 4M 변경품(변경품이 아니면 「—」)
    expect(within(detail).getAllByText('—')).toHaveLength(4);
  });

  it('상세가 품목 이름보다 먼저 오면 알 수 없음 대신 로딩 상태를 보인다', async () => {
    const resolvedFetch = fetchFor('ready', detailRoutes());
    renderWithProviders(<ScreenWithSession />, {
      session: SYNTHETIC_SESSION,
      route: '/quality/lot-status?lot=401',
      fetch: async (request) =>
        ITEM_DETAIL_PATH.test(new URL(request.url).pathname)
          ? new Promise<Response>(() => undefined)
          : resolvedFetch(request),
    });

    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    expect(await within(detail).findByText('이름 불러오는 중')).toBeVisible();
    expect(within(detail).queryByText('103')).not.toBeInTheDocument();
    expect(within(detail).queryByText('알 수 없음')).not.toBeInTheDocument();
  });

  it('주소로 고른 LOT 상세의 실패·재시도를 처리한다', async () => {
    const { urls } = renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...detailRoutes(500),
      ...holdRoutes(),
    ]);
    const user = userEvent.setup();

    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await openHistoryTab(detail, '보류 이력');
    expect(await within(detail).findByText('LOT 상세 정보를 불러오지 못했습니다.')).toBeVisible();
    expect(await within(detail).findByRole('table', { name: '보류 이력' })).toBeVisible();
    await user.click(within(detail).getByRole('button', { name: 'LOT 상세 재시도' }));
    await waitFor(() => expect(requestCount(urls, '/trace/lots/401')).toBe(2));
    expect(requestCount(urls, '/quality/lot-holds')).toBe(1);
  });

  it('LOT 상세에 그 LOT 의 보류 사건과 상태 변경을 시간순으로 보인다', async () => {
    const { urls } = renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...detailRoutes(),
      ...holdRoutes(),
      ...eventRoutes(),
    ]);
    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await openHistoryTab(detail, 'LOT 변경 이력');
    const timeline = await within(detail).findByRole('table', { name: 'LOT 변경 이력' });

    expect(
      within(timeline)
        .getAllByRole('columnheader')
        .map((header) => (header.textContent ?? '').replace('drag_indicator', '')),
    ).toEqual(['처리 일시', '처리 유형', '변경 내용', '처리자', '처리 사유']);
    const rows = within(timeline).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('2026-08-21 09:00상태 변경합성 대기 → 합성 불량');
    expect(rows[2]).toHaveTextContent('2026-08-21 08:00보류 해제');
    // 처리 일시로 오름·내림차순을 고른다 — 처음은 최신순.
    const occurredAt = within(timeline).getByRole('columnheader', { name: /처리 일시/ });
    expect(occurredAt).toHaveAttribute('aria-sort', 'descending');
    const user = userEvent.setup();
    const occurredAtHeader = () =>
      within(timeline).getByRole('columnheader', { name: /처리 일시/ });
    await user.click(within(occurredAtHeader()).getByRole('button'));
    expect(occurredAtHeader()).toHaveAttribute('aria-sort', 'ascending');
    const ascending = within(timeline).getAllByRole('row');
    expect(ascending[ascending.length - 1]).toHaveTextContent('2026-08-21 09:00상태 변경');
    await user.click(within(occurredAtHeader()).getByRole('button'));
    expect(occurredAtHeader()).toHaveAttribute('aria-sort', 'descending');
    expect(lastRequest(urls, '/trace/lot-status-events')?.searchParams.get('lotId')).toBe('401');
    expect(lastRequest(urls, '/quality/lot-hold-events')?.searchParams.get('lotId')).toBe('401');
    expect(
      within(detail).queryByText(/전체 상태 전이는 기록되지 않습니다/),
    ).not.toBeInTheDocument();
  });

  it('열린·해제 보류 문서를 5열 서버 페이지로 이동한다', async () => {
    const { urls } = renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...detailRoutes(),
      ...holdRoutes(),
    ]);
    const user = userEvent.setup();
    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await openHistoryTab(detail, '보류 이력');
    const holds = await within(detail).findByRole('table', { name: '보류 이력' });

    expect(within(holds).getAllByRole('columnheader')).toHaveLength(5);
    expect(within(holds).getByText('상태')).toBeVisible();
    expect(within(holds).getByText('보류 중')).toBeVisible();
    // 「해제」는 두 행의 줄 이름 둘 + 해제된 건의 상태 칩 하나.
    expect(within(holds).getAllByText('해제')).toHaveLength(3);
    expect(within(holds).getByText('전량')).toBeVisible();
    expect(within(holds).getByText('0')).toBeVisible();
    // 등록·해제는 줄 이름을 달고, 일시 옆에 그 줄을 처리한 사람을 붙인다.
    expect(within(holds).getAllByText(/· 합성 등록자$/)).toHaveLength(2);
    expect(within(holds).getByText(/· 합성 해제자$/)).toBeVisible();
    expect(within(holds).getAllByText('등록')).toHaveLength(2);
    expect(within(detail).getByText('총 51건')).toBeVisible();
    expect(within(detail).getByText('1 / 2')).toBeVisible();
    expect(lastRequest(urls, '/quality/lot-holds')?.searchParams.get('open')).toBe('false');
    expect(lastRequest(urls, '/app/users')?.searchParams.get('includeInactive')).toBe('true');

    await user.click(within(detail).getByRole('button', { name: '다음' }));
    expect(await within(detail).findByText('2 / 2')).toBeVisible();
    expect(lastRequest(urls, '/quality/lot-holds')?.searchParams.get('page')).toBe('2');
    expect(requestCount(urls, '/trace/lots/401')).toBe(1);
  });

  it('쪽 응답 중 기존 표·초점을 유지하고 서버 PageMeta로 로컬 쪽을 맞춘다', async () => {
    const urls: URL[] = [];
    const baseFetch = fetchFor('ready', [...detailRoutes(), ...holdRoutes()]);
    const serverPage = () =>
      jsonResponse({
        items: [
          {
            lotHoldId: 704,
            lotId: 401,
            reasonCode: 'SAMPLE_SERVER_META',
            statusCode: 'SAMPLE_OPEN',
            heldAt: '2026-08-17T09:00:00+09:00',
          },
        ],
        page: { page: 3, size: 20, total: 41 },
      });
    let releasePageTwo: (() => void) | undefined;
    renderWithProviders(<ScreenWithSession />, {
      session: SYNTHETIC_SESSION,
      route: '/quality/lot-status?lot=401',
      fetch: async (request) => {
        const url = new URL(request.url);
        urls.push(url);
        if (url.pathname === '/quality/lot-holds' && url.searchParams.get('page') === '3') {
          return serverPage();
        }
        if (url.pathname === '/quality/lot-holds' && url.searchParams.get('page') === '2') {
          return new Promise<Response>((resolve) => {
            releasePageTwo = () => resolve(serverPage());
          });
        }
        return baseFetch(request);
      },
    });
    const user = userEvent.setup();
    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await openHistoryTab(detail, '보류 이력');
    await within(detail).findByText('총 51건');
    const next = within(detail).getByRole('button', { name: '다음' });

    await user.click(next);
    await waitFor(() => expect(releasePageTwo).toBeDefined());
    expect(next).toHaveFocus();
    expect(within(detail).getByText('보류 문서를 갱신하는 중입니다.')).toBeVisible();
    expect(
      within(detail).getByRole('table', { name: '보류 이력' }).closest('[aria-busy]'),
    ).toHaveAttribute('aria-busy', 'true');
    expect(within(detail).getByText('총 51건')).toBeVisible();
    releasePageTwo?.();
    await waitFor(() =>
      expect(lastRequest(urls, '/quality/lot-holds')?.searchParams.get('page')).toBe('3'),
    );
    expect(within(detail).getByText('총 41건')).toBeVisible();
    expect(within(detail).getByText('3 / 3')).toBeVisible();
    expect(within(detail).getByRole('button', { name: '다음' })).toBeDisabled();
  });

  it('보류 문서 실패와 재시도를 LOT 상세와 독립 처리한다', async () => {
    const { urls } = renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...detailRoutes(),
      ...holdRoutes(500),
    ]);
    const user = userEvent.setup();
    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await openHistoryTab(detail, '보류 이력');

    expect(await within(detail).findByText('보류 문서를 불러오지 못했습니다.')).toBeVisible();
    expect(within(detail).getByText('SAMPLE-LOT-001')).toBeVisible();
    await user.click(within(detail).getByRole('button', { name: '보류 이력 재시도' }));
    await waitFor(() => expect(requestCount(urls, '/quality/lot-holds')).toBe(2));
    expect(requestCount(urls, '/trace/lots/401')).toBe(1);
  });

  it('행위자 조회 실패가 문서를 가리지 않고 사용자 번호 fallback을 밝힌다', async () => {
    renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...detailRoutes(),
      ...holdRoutes(200, 500),
    ]);
    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await openHistoryTab(detail, '보류 이력');

    expect(await within(detail).findByText(/사용자 번호를 표시합니다/)).toBeVisible();
    expect(within(detail).getByRole('table', { name: '보류 이력' })).toHaveTextContent('601');
  });

  it('행위자 목록이 잘렸음을 이름이 없는 번호 fallback과 함께 밝힌다', async () => {
    renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...detailRoutes(),
      ...holdRoutes(200, 200, 3),
    ]);
    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await openHistoryTab(detail, '보류 이력');

    expect(await within(detail).findByText(/일부 처리자 이름을 확인하지 못해/)).toBeVisible();
    expect(within(detail).getByRole('table', { name: '보류 이력' })).toBeVisible();
  });
});

/* 목록 제목 줄 「목록 접기」(#350) — 건수는 목록이 `onTotalChange` 로 알린 전체 건수다. */
describe('Lot Status 화면 — 목록 접기(#350)', () => {
  const collapseLabel = messages.common.inspectionHub.listCollapse;

  afterEach(() => {
    window.localStorage.removeItem('omf-mes:lot-status:split:collapsed');
    window.localStorage.removeItem('omf-mes:lot-status-history:split:collapsed');
  });

  it('LOT 현황 — 제목 줄 · 접힌 탭에 전체 건수가 서고, 펼친 뒤에도 고른 LOT · 적던 LOT 스캔이 그대로다', async () => {
    renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...qualityRoutes(200, 200, [statusRow], 1234),
      ...detailRoutes(),
    ]);
    const user = userEvent.setup();
    const table = await screen.findByRole('table', { name: 'LOT 현황' });
    const list = screen.getByRole('region', { name: 'LOT 현황' });
    const split = list.closest('.lot-status-split');
    /* 받은 줄(1건)이 아니라 응답의 전체 건수다. */
    await waitFor(() =>
      expect(list.querySelector('.po-board-list-count')).toHaveTextContent('1234건'),
    );
    expect(within(table).getByText('SAMPLE-LOT-001')).toHaveAttribute('aria-current', 'true');
    await user.type(screen.getByLabelText('LOT 스캔'), 'SAMPLE-DRAFT');

    await user.click(screen.getAllByRole('button', { name: collapseLabel })[0]!);
    expect(split).toHaveAttribute('data-left-collapsed', 'true');
    const tab = split!.querySelector('.po-board-list-tab');
    expect(tab).toHaveTextContent('목록1234건');

    await user.click(tab as HTMLElement);
    expect(split).not.toHaveAttribute('data-left-collapsed');
    expect(within(table).getByText('SAMPLE-LOT-001')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('region', { name: 'LOT 상세' })).toBeInTheDocument();
    expect(screen.getByLabelText('LOT 스캔')).toHaveValue('SAMPLE-DRAFT');
  });

  it('LOT 상태 이력 — 제목 줄 · 접힌 탭에 합친 이력 건수가 서고, 펼친 뒤에도 고른 줄 · 적던 LOT 스캔이 그대로다', async () => {
    renderScreen('/quality/lot-status?mode=history&from=2026-08-01&to=2026-08-07', 'ready', [
      ...holdRoutes(),
      ...eventRoutes(),
      ...detailRoutes(),
    ]);
    const user = userEvent.setup();
    const table = await screen.findByRole('table', { name: 'LOT 이력' });
    const list = screen.getByRole('region', { name: 'LOT 이력' });
    const split = list.closest('.lot-status-split');
    expect(within(list).getByRole('heading', { name: 'LOT 이력' })).toBeInTheDocument();
    await waitFor(() =>
      expect(list.querySelector('.po-board-list-count')).toHaveTextContent('4건'),
    );
    await user.click(within(table).getAllByRole('row')[1]!);
    const picked = () =>
      within(table).getAllByRole('row')[1]!.querySelector('[aria-current="true"]');
    await waitFor(() => expect(picked()).not.toBeNull());
    await user.type(screen.getByLabelText('LOT 스캔'), 'SAMPLE-DRAFT');

    await user.click(screen.getAllByRole('button', { name: collapseLabel })[0]!);
    expect(split).toHaveAttribute('data-left-collapsed', 'true');
    const tab = split!.querySelector('.po-board-list-tab');
    expect(tab).toHaveTextContent('목록4건');

    await user.click(tab as HTMLElement);
    expect(split).not.toHaveAttribute('data-left-collapsed');
    expect(picked()).not.toBeNull();
    expect(screen.getByLabelText('LOT 스캔')).toHaveValue('SAMPLE-DRAFT');
  });
});

describe('LOT 상세의 [생산 이력 조회]', () => {
  const withPermissions = (permissions: string[]): Session => ({
    ...SYNTHETIC_SESSION,
    permissions,
  });

  it('Q21 자재 LOT은 자재 기준 생산 추적에서 그 LOT 을 골라 연다(FR-017)', async () => {
    renderScreen(
      '/quality/lot-status?lot=401',
      'ready',
      detailRoutes(200, { lotTypeCode: 'MATERIAL' }),
      200,
      withPermissions(['W-03-01', 'W-02-13']),
    );
    const user = userEvent.setup();

    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await user.click(await within(detail).findByRole('button', { name: '생산 이력 조회' }));

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/production/material-trace?'),
    );
    expect(locationSearch().get('lot')).toBe('401');
  });

  it('Q21 생산 LOT은 제품 기준 역추적에서 그 LOT 을 골라 연다(FR-017)', async () => {
    renderScreen(
      '/quality/lot-status?lot=401',
      'ready',
      detailRoutes(200, { lotTypeCode: 'PRODUCTION' }),
      200,
      withPermissions(['W-03-01', 'W-02-14']),
    );
    const user = userEvent.setup();

    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await user.click(await within(detail).findByRole('button', { name: '생산 이력 조회' }));

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/production/product-trace?'),
    );
    expect(locationSearch().get('lot')).toBe('401');
  });

  it('Q21 그 LOT 종류의 추적 화면 권한이 없으면 두지 않는다(자재 LOT 에 제품 기준 권한만)', async () => {
    renderScreen(
      '/quality/lot-status?lot=401',
      'ready',
      detailRoutes(200, { lotTypeCode: 'MATERIAL' }),
      200,
      withPermissions(['W-03-01', 'W-02-14']),
    );

    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    expect(await within(detail).findByText('SAMPLE-LOT-001')).toBeVisible();
    expect(within(detail).queryByRole('button', { name: '생산 이력 조회' })).toBeNull();
  });

  it('추적 화면 권한이 없으면 두지 않는다', async () => {
    renderScreen(
      '/quality/lot-status?lot=401',
      'ready',
      detailRoutes(200, { lotTypeCode: 'MATERIAL' }),
      200,
      withPermissions(['W-03-01']),
    );

    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    expect(await within(detail).findByText('SAMPLE-LOT-001')).toBeVisible();
    expect(within(detail).queryByRole('button', { name: '생산 이력 조회' })).toBeNull();
  });
});

/*
 * 008 부분 출고 LOT 분할(omf-all-around#289 · 시안 W0301-After) — 분할 LOT 상세는 원래 LOT 과 분할을 보인다.
 */
describe('Lot Status 화면 — 분할 LOT (008)', () => {
  it('Q20 · US1-2 분할 LOT 이면 원래 LOT · 분할 수량 · 시각 · 분할 출고를 보인다', async () => {
    renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...qualityRoutes(),
      ...detailRoutes(200, {
        parentLotId: 400,
        parentLotNo: 'SAMPLE-ITEM-01|1000|260820|100330|0001',
        splitAt: '2026-11-17T01:40:00Z',
        splitGoodsIssue: {
          goodsIssueId: 9,
          goodsIssueNo: 'GI-SYN-0003',
          goodsIssueLineId: 11,
          lineNo: 1,
        },
        splitChildCount: 0,
      }),
    ]);

    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    const split = await within(detail).findByRole('region', { name: '분할' });
    expect(within(detail).getAllByText('분할 LOT').length).toBeGreaterThan(0);
    expect(
      within(split).getByRole('button', { name: 'SAMPLE-ITEM-01|1000|260820|100330|0001' }),
    ).toBeVisible();
    /* 분할 LOT 의 뜻은 원래 LOT 칸 이름 옆 ⓘ 로 둔다(관리웹 정리 시안 A). */
    expect(
      within(split).getByRole('button', { name: '부분 출고로 원래 LOT 에서 떼어 낸 LOT 입니다.' }),
    ).toBeInTheDocument();
    expect(
      within(split).queryByText('부분 출고로 원래 LOT 에서 떼어 낸 LOT 입니다.'),
    ).not.toBeInTheDocument();
    expect(within(split).getByText('분할 수량')).toBeVisible();
    expect(within(split).getByText('2026-11-17 08:40')).toBeVisible();
    expect(within(split).getByText('GI-SYN-0003 · 라인 1')).toBeVisible();
  });

  it('분할 LOT 이 나온 원래 LOT 은 투입 이력에 자손 투입도 함께 보인다고 알린다', async () => {
    renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...qualityRoutes(),
      ...detailRoutes(200, { splitChildCount: 2 }),
    ]);

    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    expect(
      await within(detail).findByText(
        '이 LOT 에서 분할된 LOT 에 투입된 생산 LOT 도 함께 보입니다.',
      ),
    ).toBeVisible();
    expect(within(detail).queryByRole('region', { name: '분할' })).toBeNull();
  });

  it('분할이 없는 LOT 은 분할 구획·안내가 없다(회귀)', async () => {
    renderScreen('/quality/lot-status?lot=401', 'ready', [...qualityRoutes(), ...detailRoutes()]);

    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await within(detail).findByText('SAMPLE-LOT-001');
    expect(within(detail).queryByText(/분할/u)).toBeNull();
  });
});

/*
 * 피처 013 생산 LOT 분리(omf-all-around#303 · 시안 W0301) — 분할 칸이 출고 대신 분리 위치 · 작업자 · PDA 확인 · W/O 를
 * 보이고, 확인 전이면 머리에 「PDA 확인 전」 칩이 선다.
 */
describe('Lot Status 화면 — 생산 LOT 분리 (013)', () => {
  const productLotSplit = (confirmed: boolean, role: 'PARENT' | 'CHILD' = 'CHILD') => ({
    productLotSplitId: 9,
    role,
    splitQty: 30,
    splitAt: '2026-11-20T02:12:00Z',
    splitWorkerNo: 'W0021',
    splitTerminalCode: 'POP-FG-01',
    location: {
      locationId: 45,
      locationCode: 'FG-A-01',
      warehouseCode: 'FG',
      warehouseName: '제품 창고',
    },
    confirmedAt: confirmed ? '2026-11-20T02:30:00Z' : null,
    confirmedWorkerNo: confirmed ? 'W0031' : null,
    workOrderNo: 'WO-SYN-0012',
  });

  it('US4-4 · Q19 새 LOT 은 분리 수량 · 시각(단말 · 작업자) · 위치 · PDA 확인 전 · 원래 LOT 의 W/O 를 보인다', async () => {
    renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...qualityRoutes(),
      ...detailRoutes(200, {
        parentLotId: 400,
        parentLotNo: 'SAMPLE-PL-261118-0412',
        splitAt: '2026-11-20T02:12:00Z',
        splitGoodsIssue: null,
        splitChildCount: 0,
        productLotSplit: productLotSplit(false),
      }),
    ]);

    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    const split = await within(detail).findByRole('region', { name: '분할' });
    expect(within(detail).getByText('PDA 확인 전')).toBeVisible();
    expect(
      within(split).getByRole('button', {
        name: '생산 LOT 분리로 원래 LOT 에서 떼어 낸 LOT 입니다.',
      }),
    ).toBeVisible();
    expect(within(split).getByText('분리 수량')).toBeVisible();
    expect(within(split).getByText('2026-11-20 09:12, POP-FG-01, W0021')).toBeVisible();
    expect(within(split).getByText('FG · FG-A-01')).toBeVisible();
    expect(within(split).getByText('아직. 확인 전에는 출하 피킹이 되지 않습니다')).toBeVisible();
    expect(within(split).getByText('WO-SYN-0012 (원래 LOT)')).toBeVisible();
    expect(within(split).queryByText('분할 출고')).toBeNull();
  });

  it('US3-3 확인된 분리는 확인 시각 · 작업자를 보이고 「PDA 확인 전」 칩이 없다', async () => {
    renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...qualityRoutes(),
      ...detailRoutes(200, {
        parentLotId: 400,
        parentLotNo: 'SAMPLE-PL-261118-0412',
        splitAt: '2026-11-20T02:12:00Z',
        splitGoodsIssue: null,
        splitChildCount: 0,
        productLotSplit: productLotSplit(true),
      }),
    ]);

    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    const split = await within(detail).findByRole('region', { name: '분할' });
    expect(within(split).getByText('2026-11-20 09:30, W0031')).toBeVisible();
    expect(within(detail).queryByText('PDA 확인 전')).toBeNull();
  });

  it('Q19 원래 LOT 은 분할 칸 없이 「PDA 확인 전」 칩만 선다', async () => {
    renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...qualityRoutes(),
      ...detailRoutes(200, {
        splitChildCount: 1,
        productLotSplit: productLotSplit(false, 'PARENT'),
      }),
    ]);

    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    expect(await within(detail).findByText('PDA 확인 전')).toBeVisible();
    expect(within(detail).queryByRole('region', { name: '분할' })).toBeNull();
  });
});
