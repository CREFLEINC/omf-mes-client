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
    /* 조회 방식 단추(LOT 번호 | 변경 이력)는 없다 — 이력 목록을 없앴다(탭 통합 · 사용자 결정 2026-12-08). */
    expect(
      within(screen.getByRole('region', { name: 'LOT 조회 조건' })).queryByRole('group', {
        name: '검색 기준',
      }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: '변경 이력' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'LOT 조회 조건' })).toBeNull();
    /* 목록 상자 제목은 「LOT 목록」 — 「LOT 현황」 제목 · 상태별 건수 줄은 뺐다(사용자 지시 2026-12-05). */
    expect(screen.getByRole('heading', { level: 2, name: 'LOT 목록' })).toBeVisible();
    expect(screen.queryByRole('group', { name: '현재 상태 요약' })).toBeNull();
    /* 조회를 누르지 않아도 목록이 바로 선다(사용자 2026-10-30) — 주소에는 아직 조건이 없다. */
    expect(await screen.findByRole('table', { name: 'LOT 현황' })).toBeVisible();
    expect(locationSearch().get('lotType')).toBeNull();
    /* 창고 · 위치는 「조건 더보기」에 접힌 줄이다(입하 예정 조회와 같다 · C-6). 품목은 첫 줄에 늘 보인다. */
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
    /* 현재 상태로 거르던 탭 줄 단추는 걷었다(사용자 지시 2026-12-04). */
    expect(screen.queryByRole('group', { name: '현재 상태' })).toBeNull();
    expect(locationSearch().get('lotType')).toBe('SAMPLE_MATERIAL');
    expect(locationSearch().get('q')).toBe('SAMPLE-LOT-001');
    expect(locationSearch().get('warehouse')).toBe('101');
    expect(locationSearch().get('from')).toBe('2026-08-01');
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
    /* FR-035 「입하 LOT」, #1728 품목 코드 · 이름, 탭 통합(2026-12-08) 「보류량」까지 아홉 칸이다. */
    expect(within(table).getAllByRole('columnheader')).toHaveLength(9);
    expect(within(table).getByText('0')).toBeVisible();
  });

  it('초기화는 조회 조건·쪽·선택만 지우고 다른 주소 값은 보존한다', async () => {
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

  it('목록 실패 때 [다시 시도]는 목록만 다시 부른다', async () => {
    const { urls } = renderScreen(
      '/quality/lot-status?lotType=SAMPLE_MATERIAL',
      'ready',
      qualityRoutes(500),
    );
    const user = userEvent.setup();

    expect(await screen.findByText('LOT 목록을 불러오지 못했습니다.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'LOT 목록 다시 시도' }));
    await waitFor(() => expect(requestCount(urls, '/quality/lot-statuses')).toBe(2));
    expect(requestCount(urls, '/quality/lot-status-summary')).toBe(1);
  });

  /* 상태별 건수 줄을 뺐다(사용자 지시 2026-12-05) — 요약 조회가 실패해도 목록 상자에는 아무 안내도 서지 않는다. */
  it('요약 실패가 LOT 목록을 가리지 않는다', async () => {
    renderScreen('/quality/lot-status?lotType=SAMPLE_MATERIAL', 'ready', qualityRoutes(200, 500));

    expect(await screen.findByText('SAMPLE-LOT-001')).toBeVisible();
    expect(screen.queryByText('현재 상태 요약을 불러오지 못했습니다.')).not.toBeInTheDocument();
  });

  it.each([
    ['/quality/lot-statuses', 'LOT 목록을 불러오는 중', '조회 권한이 없는 LOT 2건을 제외했습니다.'],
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
      '보류량',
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

  /* 「일부 처리자 이름을 확인하지 못해 …」 안내문은 뺐다(사용자 지시 2026-12-08) — 이름을 못 찾으면 번호만 보인다. */
  it('행위자 조회 실패가 문서를 가리지 않고 사용자 번호를 보인다 — 안내문은 없다', async () => {
    renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...detailRoutes(),
      ...holdRoutes(200, 500),
    ]);
    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await openHistoryTab(detail, '보류 이력');

    expect(await within(detail).findByRole('table', { name: '보류 이력' })).toHaveTextContent(
      '601',
    );
    expect(within(detail).queryByText(/사용자 번호를 표시합니다/)).toBeNull();
  });

  it('행위자 목록이 잘려도 보류 이력 표는 그대로 보이고 안내문은 없다', async () => {
    renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...detailRoutes(),
      ...holdRoutes(200, 200, 3),
    ]);
    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await openHistoryTab(detail, '보류 이력');

    expect(await within(detail).findByRole('table', { name: '보류 이력' })).toBeVisible();
    expect(within(detail).queryByText(/일부 처리자 이름을 확인하지 못해/)).toBeNull();
  });
});

/* 목록 제목 줄 「목록 접기」(#350) — 건수는 목록이 `onTotalChange` 로 알린 전체 건수다. */
describe('Lot Status 화면 — 목록 접기(#350)', () => {
  const collapseLabel = messages.common.inspectionHub.listCollapse;

  afterEach(() => {
    window.localStorage.removeItem('omf-mes:lot-status:split:collapsed');
  });

  it('LOT 현황 — 제목 줄 · 접힌 탭에 전체 건수가 서고, 펼친 뒤에도 고른 LOT · 적던 LOT 스캔이 그대로다', async () => {
    renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...qualityRoutes(200, 200, [statusRow], 1234),
      ...detailRoutes(),
    ]);
    const user = userEvent.setup();
    const table = await screen.findByRole('table', { name: 'LOT 현황' });
    const list = screen.getByRole('region', { name: 'LOT 목록' });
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
 * 탭 통합(사용자 결정 2026-12-08) — 「LOT 상태 이력」 · 「LOT 상태 변경」 탭을 LOT 현황에 합쳤다. 상태 변경은 상세 표 아래
 * 한 줄, 이력은 LOT 상세의 「LOT 변경 이력」 탭(같은 시각 줄 합침 · 빈칸 채움 · 처리자 없으면 「자동」), 최종 변경일 기간과
 * 보류량 열은 LOT 목록으로 옮겼다.
 */
describe('Lot Status 화면 — 탭 통합(2026-12-08)', () => {
  const withPermissions = (permissions: string[]): Session => ({
    ...SYNTHETIC_SESSION,
    permissions,
  });
  const transitionRoutes = (): StubRoute[] => [
    route('/quality/lot-status-transitions', () =>
      jsonResponse({
        lotId: 401,
        currentLotStatusCode: 'SAMPLE_NORMAL',
        transitions: [
          { actionCode: 'CREATE_HOLD', targetLotStatusCode: 'SAMPLE_DEFECTIVE', allowed: true },
          { actionCode: 'CREATE_HOLD', targetLotStatusCode: 'SAMPLE_PENDING', allowed: true },
          { actionCode: 'RELEASE_HOLD', targetLotStatusCode: 'SAMPLE_NORMAL', allowed: false },
        ],
      }),
    ),
  ];

  it('상세 표 아래 「상태 변경」 줄에서 바꿀 상태를 고르고 [상태 변경 검토]로 입력 칸을 연다', async () => {
    const { urls } = renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...qualityRoutes(),
      ...detailRoutes(),
      ...transitionRoutes(),
    ]);
    const user = userEvent.setup();
    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    const line = await within(detail).findByRole('group', { name: '상태 전이 준비' });

    expect(within(line).getByText('상태 변경')).toBeVisible();
    /* 바꿀 수 있는 상태만 선택지로 — 허용되지 않은 전이(정상으로)는 없다. */
    expect(
      (await within(line).findAllByRole('radio')).map((radio) => radio.parentElement?.textContent),
    ).toEqual(['합성 불량', '합성 대기']);
    const review = within(line).getByRole('button', { name: '상태 변경 검토' });
    expect(review).toBeDisabled();
    /* 잠금 번호 · 수량은 LOT 상태 목록에서 그 LOT 번호로 읽는다. */
    expect(
      urls.some(
        (url) =>
          url.pathname === '/quality/lot-statuses' &&
          url.searchParams.get('q') === 'SAMPLE-LOT-001',
      ),
    ).toBe(true);

    await user.click(within(line).getByRole('radio', { name: '합성 불량' }));
    await user.click(review);
    expect(await within(line).findByRole('region', { name: '보류 등록 입력' })).toBeVisible();

    /* [취소]로 입력 칸을 닫고 [상태 변경 검토]가 있는 줄로 돌아간다 — 고른 상태는 그대로다(사용자 지시 2026-12-08). */
    await user.click(within(line).getByRole('button', { name: '취소' }));
    expect(within(line).queryByRole('region', { name: '보류 등록 입력' })).toBeNull();
    expect(within(line).getByRole('button', { name: '상태 변경 검토' })).toBeEnabled();
    expect(within(line).getByRole('radio', { name: '합성 불량' })).toBeChecked();
  });

  it('상태 변경 권한(W-03-02)이 없으면 「상태 변경」 줄을 두지 않는다', async () => {
    const { urls } = renderScreen(
      '/quality/lot-status?lot=401',
      'ready',
      [...qualityRoutes(), ...detailRoutes(), ...transitionRoutes()],
      200,
      withPermissions(['W-03-01']),
    );
    const detail = await screen.findByRole('region', { name: 'LOT 상세' });

    expect(await within(detail).findByText('SAMPLE-LOT-001')).toBeVisible();
    expect(within(detail).queryByRole('group', { name: '상태 전이 준비' })).toBeNull();
    expect(urls.some((url) => url.pathname === '/quality/lot-status-transitions')).toBe(false);
  });

  it('이력은 같은 시각의 보류 해제와 상태 변경을 한 줄로 합치고, 빈칸 없이 채우고, 처리자가 없으면 「자동」이다', async () => {
    renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...detailRoutes(),
      ...holdRoutes(),
      route('/quality/lot-hold-events', () =>
        jsonResponse({
          items: [
            {
              lotHoldId: 801,
              eventTypeCode: 'RELEASED',
              occurredAt: '2026-12-01T11:48:23.208Z',
              lotId: 401,
              lotNo: 'SAMPLE-LOT-001',
              actorId: 601,
              actorName: '합격 판정자',
              reasonCode: 'SAMPLE_REASON_HELD',
              targetLotStatusCode: 'SAMPLE_NORMAL',
            },
            /* LOT 등록 때 서버가 스스로 건 보류 — 처리자 · 수량이 없다(전량). */
            {
              lotHoldId: 801,
              eventTypeCode: 'HELD',
              occurredAt: '2026-11-30T05:51:00.000Z',
              lotId: 401,
              lotNo: 'SAMPLE-LOT-001',
              reasonCode: 'SAMPLE_REASON_HELD',
              targetLotStatusCode: 'SAMPLE_PENDING',
            },
          ],
          page: { page: 1, size: 200, total: 2 },
        }),
      ),
      route('/trace/lot-status-events', () =>
        jsonResponse({
          items: [
            {
              lotStatusHistoryId: 901,
              lotId: 401,
              lotNo: 'SAMPLE-LOT-001',
              fromStatusCode: 'SAMPLE_PENDING',
              toStatusCode: 'SAMPLE_NORMAL',
              transitionCode: 'C4',
              changedBy: 601,
              changedAt: '2026-12-01T11:48:23.208Z',
            },
          ],
        }),
      ),
    ]);
    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await openHistoryTab(detail, 'LOT 변경 이력');
    const timeline = await within(detail).findByRole('table', { name: 'LOT 변경 이력' });

    /* 머리줄 + 두 줄 — 「보류 해제」 줄은 「상태 변경」 줄이 품었다. */
    const rows = within(timeline).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent('상태 변경합성 대기 → 합성 정상 (미사용), 보류 해제');
    expect(within(timeline).queryByText('보류 해제', { exact: true })).toBeNull();
    /* 혼자 선 보류 등록 — 변경 내용은 그 뒤 상태와 보류량, 처리자는 「자동」. */
    expect(rows[2]).toHaveTextContent('보류 등록합성 대기, 전량 보류자동');
    expect(within(timeline).queryByText('이름 미확인')).toBeNull();
    expect(within(rows[1]!).queryByText('—')).toBeNull();
    expect(within(rows[2]!).queryByText('—')).toBeNull();
  });

  it('조건 더보기의 최종 변경일 기간으로 조회하고, 한쪽만 고르면 조회를 막는다', async () => {
    const { urls } = renderScreen('/quality/lot-status?lotType=SAMPLE_MATERIAL');
    const user = userEvent.setup();
    await screen.findByRole('table', { name: 'LOT 현황' });
    /* 처음 값은 기간 없음 — 「LOT 상태 변경」 탭의 최근 30일은 가져오지 않았다. */
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.has('transitionFrom')).toBe(
      false,
    );

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await pickDate(user, screen.getByLabelText('변경 시작일'), '2026-12-01');
    const search = screen.getByRole('button', { name: '조회' });
    expect(search).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('변경 시작일과 종료일을 모두 고르세요.');

    await pickDate(user, screen.getByLabelText('변경 종료일'), '2026-12-08');
    expect(search).toBeEnabled();
    await user.click(search);

    expect(locationSearch().get('changedFrom')).toBe('2026-12-01');
    expect(locationSearch().get('changedTo')).toBe('2026-12-08');
    await waitFor(() =>
      expect(
        lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('transitionFrom'),
      ).toMatch(/^2026-12-01T00:00:00/),
    );
    /* 종료일은 다음 날 0시(반열림). 요약도 같은 기간으로 센다. */
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('transitionTo')).toMatch(
      /^2026-12-09T00:00:00/,
    );
    expect(
      lastRequest(urls, '/quality/lot-status-summary')?.searchParams.get('transitionTo'),
    ).toMatch(/^2026-12-09T00:00:00/);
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

  /* 「이 LOT 에서 분할된 LOT 에 투입된 생산 LOT 도 함께 보입니다.」 안내문은 뺐다(사용자 지시 2026-12-08). */
  it('분할 LOT 이 나온 원래 LOT 의 투입 이력은 안내문 대신 「투입 LOT」 열을 둔다', async () => {
    renderScreen('/quality/lot-status?lot=401', 'ready', [
      route('/trace/lots/401/affected-production-lots', () =>
        jsonResponse({ basis: 'LOT_GENEALOGY_ESTIMATE', workOrders: [], items: [] }),
      ),
      ...qualityRoutes(),
      ...detailRoutes(200, { splitChildCount: 2 }),
    ]);

    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await within(detail).findByRole('tab', { name: '투입 이력' });
    expect(within(detail).queryByText(/분할된 LOT 에 투입된 생산 LOT/)).toBeNull();
    expect(await within(detail).findByRole('columnheader', { name: '투입 LOT' })).toBeVisible();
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
