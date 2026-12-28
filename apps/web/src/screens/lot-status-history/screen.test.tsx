import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { components } from '@omf-mes/api-client';
import { useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
  itemTextsResponse,
} from '../../test/api-harness';
import { SessionProvider, type Session } from '../../patterns/session';
import { pickDate } from '../../test/date-picker';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { LotStatusHistoryScreen } from './screen';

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
    if (group === 'LOT_HOLD_RELEASE_REASON') {
      return jsonResponse(
        list([{ code: 'RETEST_FAIL', codeName: '재검사 불합격', displayOrder: 1, isActive: true }]),
      );
    }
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

const itemDetails: Record<number, { itemCode: string; itemName: string; isActive: boolean }> = {
  103: { itemCode: 'SAMPLE-ITEM-01', itemName: '합성 품목', isActive: false },
  104: { itemCode: 'SAMPLE-ITEM-51', itemName: '합성 51번째 품목', isActive: true },
};

const itemDetailRoute = (itemStatus = 200): StubRoute => ({
  match: (request) =>
    request.method === 'GET' && new URL(request.url).pathname === '/mdm/item-texts',
  respond: (request) =>
    itemStatus === 200
      ? itemTextsResponse(request, (itemId) => itemDetails[itemId])
      : jsonResponse({ message: '합성 오류' }, { status: itemStatus }),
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
            isActive: true,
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
    const query = new URL(request.url).searchParams;
    const page = Number(query.get('page') ?? '1');
    const size = Number(query.get('size') ?? '50');
    return jsonResponse(
      { items: rows, page: { page, size, total, ...pageOverride } },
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
              remarks: '합성 등록 비고',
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
              releaseReasonCode: 'RETEST_FAIL',
              remarks: '합성 해제 비고',
            },
            {
              lotHoldId: 704,
              lotId: 401,
              reasonCode: 'SAMPLE_REASON_DISPOSED',
              statusCode: 'SAMPLE_RELEASED',
              heldAt: '2026-08-17T09:00:00+09:00',
              releasedAt: '2026-08-18T10:00:00+09:00',
              releaseReasonCode: 'DISPOSITION_SCRAP',
              holdQty: 3,
              remarks: '처분 전 등록 비고',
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
        page: { page: 1, size: 200, total: empty ? 0 : 1 },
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

const openHistoryTab = async (detail: HTMLElement, name: string): Promise<void> => {
  await userEvent.click(await within(detail).findByRole('tab', { name }));
};

describe('Lot Status 화면 shell', () => {
  it('기본 모드에서 초안을 주소에 쓰지 않고 조회할 때만 적용한다', async () => {
    const { urls } = renderScreen('/quality/lot-status?from=2026-08-01');
    const user = userEvent.setup();

    expect(screen.getByRole('heading', { name: 'LOT 현황 조회' })).toBeVisible();
    expect(screen.getByRole('navigation', { name: '탐색 경로' })).toBeVisible();
    expect(
      within(screen.getByRole('region', { name: 'LOT 조회 조건' })).queryByRole('group', {
        name: '검색 기준',
      }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: '변경 이력' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'LOT 조회 조건' })).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'LOT 목록' })).toBeVisible();
    expect(screen.queryByRole('group', { name: '현재 상태 요약' })).toBeNull();
    expect(await screen.findByRole('table', { name: 'LOT 현황' })).toBeVisible();
    expect(locationSearch().get('lotType')).toBeNull();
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
    expect(screen.queryByRole('group', { name: '현재 상태' })).toBeNull();
    expect(locationSearch().get('lotType')).toBe('SAMPLE_MATERIAL');
    expect(locationSearch().get('q')).toBe('SAMPLE-LOT-001');
    expect(locationSearch().get('warehouse')).toBe('101');
    expect(locationSearch().get('from')).toBe('2026-08-01');
    expect(screen.getByText('SAMPLE_UNKNOWN (목록에 없음)')).toBeVisible();
    expect(screen.getAllByText('SAMPLE-ITEM-01').length).toBeGreaterThan(0);
    expect(screen.getAllByText('합성 품목 (미사용)').length).toBeGreaterThan(0);
    expect(screen.getByText('조회 권한이 없는 LOT 2건을 제외했습니다.')).toBeVisible();
    expect(screen.queryByText(/자동 갱신/)).not.toBeInTheDocument();
    const summaryCalls = requestCount(urls, '/quality/lot-status-summary');
    const listCalls = requestCount(urls, '/quality/lot-statuses');
    await user.click(screen.getByRole('button', { name: '갱신' }));
    await waitFor(() =>
      expect(requestCount(urls, '/quality/lot-status-summary')).toBe(summaryCalls + 1),
    );
    expect(requestCount(urls, '/quality/lot-statuses')).toBe(listCalls + 1);
    const table = screen.getByRole('table', { name: 'LOT 현황' });
    expect(within(table).getAllByRole('columnheader')).toHaveLength(10);
    expect(within(table).getByText('0')).toBeVisible();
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

    expect(await screen.findByText('1 / 2')).toBeVisible();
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

    await screen.findByText('2 / 2');
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('size')).toBe('100');
    await user.click(screen.getByRole('combobox', { name: '페이지 크기' }));
    await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: /20건$/ }));
    await waitFor(() => expect(locationSearch().get('size')).toBe('20'));
    expect(locationSearch().get('page')).toBeNull();
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('size')).toBe('20');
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
    await user.click(within(detail).getByRole('button', { name: 'LOT 상세 다시 시도' }));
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

  it('LOT 변경 이력의 처리 사유는 이름이 없는 전이도 코드로 보이고, 이름과 같은 사유는 한 번만 보인다', async () => {
    const event = (id: number, transitionCode: string, reason?: string) => ({
      lotStatusHistoryId: id,
      lotId: 401,
      lotNo: 'SAMPLE-LOT-001',
      fromStatusCode: 'SAMPLE_PENDING',
      toStatusCode: 'SAMPLE_DEFECTIVE',
      transitionCode,
      reason,
      changedBy: 601,
      changedAt: `2026-08-21T1${String(id)}:00:00+09:00`,
    });
    const items = [event(3, 'C33', 'OQC 판정 취소'), event(2, 'C37', '잘못 등록'), event(1, 'C99')];
    renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...detailRoutes(),
      ...holdRoutes(),
      route('/trace/lot-status-events', () =>
        jsonResponse({ items, page: { page: 1, size: 200, total: 3 } }),
      ),
      ...eventRoutes(),
    ]);
    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await openHistoryTab(detail, 'LOT 변경 이력');
    const timeline = await within(detail).findByRole('table', { name: 'LOT 변경 이력' });

    const reasons = within(timeline)
      .getAllByRole('row')
      .filter((row) => (row.textContent ?? '').includes('상태 변경'))
      .map((row) => within(row).getAllByRole('cell').at(-1)?.textContent);
    expect(reasons).toEqual(['OQC 판정 취소', '보류 등록 취소 · 잘못 등록', 'C99 (목록에 없음)']);
  });

  it('LOT 변경 이력의 처리 사유는 보류를 해제할 때 고른 사유이고, 다른 판정은 판정 이름 그대로다', async () => {
    const status = (id: number, transitionCode: string) => ({
      lotStatusHistoryId: id,
      lotId: 401,
      lotNo: 'SAMPLE-LOT-001',
      fromStatusCode: 'SAMPLE_PENDING',
      toStatusCode: 'SAMPLE_NORMAL',
      transitionCode,
      changedBy: 601,
      changedAt: `2026-08-21T1${String(id)}:00:00+09:00`,
    });
    const released = (id: number, releaseReasonCode: string) => ({
      lotHoldId: 800 + id,
      eventTypeCode: 'RELEASED',
      occurredAt: `2026-08-21T1${String(id)}:00:00+09:00`,
      lotId: 401,
      lotNo: 'SAMPLE-LOT-001',
      actorId: 601,
      reasonCode: 'SAMPLE_REASON_HELD',
      releaseReasonCode,
    });
    renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...detailRoutes(),
      ...holdRoutes(),
      route('/trace/lot-status-events', () =>
        jsonResponse({
          items: [status(5, 'C7'), status(4, 'C4')],
          page: { page: 1, size: 200, total: 2 },
        }),
      ),
      route('/quality/lot-hold-events', () =>
        jsonResponse({
          items: [
            released(5, 'RETEST_FAIL'),
            released(4, 'RETEST_FAIL'),
            released(3, 'RETEST_FAIL'),
          ],
          page: { page: 1, size: 200, total: 3 },
        }),
      ),
    ]);
    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await openHistoryTab(detail, 'LOT 변경 이력');
    const timeline = await within(detail).findByRole('table', { name: 'LOT 변경 이력' });

    await waitFor(() =>
      expect(
        within(timeline)
          .getAllByRole('row')
          .slice(1)
          .map((row) => within(row).getAllByRole('cell').at(-1)?.textContent),
      ).toEqual(['재검사 불합격', '합격', '재검사 불합격']),
    );
  });

  it('열린·해제 보류 문서를 비고까지 6열 서버 페이지로 이동한다', async () => {
    const { urls } = renderScreen('/quality/lot-status?lot=401', 'ready', [
      ...detailRoutes(),
      ...holdRoutes(),
    ]);
    const user = userEvent.setup();
    const detail = await screen.findByRole('region', { name: 'LOT 상세' });
    await openHistoryTab(detail, '보류 이력');
    const holds = await within(detail).findByRole('table', { name: '보류 이력' });

    expect(within(holds).getAllByRole('columnheader')).toHaveLength(6);
    expect(within(holds).getByText('비고')).toBeVisible();
    expect(
      [...holds.querySelectorAll('.lot-hold-remarks')].map((cell) =>
        [...cell.children].map((line) => line.textContent),
      ),
    ).toEqual([
      ['합성 등록 비고', '—'],
      ['—', '합성 해제 비고'],
      ['처분 전 등록 비고', '—'],
    ]);
    expect(within(holds).getByText('상태')).toBeVisible();
    expect(within(holds).getByText('보류 중')).toBeVisible();
    expect(within(holds).getAllByText('해제')).toHaveLength(5);
    expect(within(holds).getByText('전량')).toBeVisible();
    expect(within(holds).getByText('0')).toBeVisible();
    expect(within(holds).getAllByText(/· 합성 등록자$/)).toHaveLength(2);
    expect(within(holds).getByText(/· 합성 해제자$/)).toBeVisible();
    expect(within(holds).getAllByText('등록')).toHaveLength(3);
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
    await user.click(within(detail).getByRole('button', { name: '보류 이력 다시 시도' }));
    await waitFor(() => expect(requestCount(urls, '/quality/lot-holds')).toBe(2));
    expect(requestCount(urls, '/trace/lots/401')).toBe(1);
  });
});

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
    const line = await within(detail).findByRole('group', { name: '상태 변경 준비' });

    expect(within(line).getByText('상태 변경')).toBeVisible();
    expect(
      (await within(line).findAllByRole('radio')).map((radio) => radio.parentElement?.textContent),
    ).toEqual(['합성 불량', '합성 대기']);
    const review = within(line).getByRole('button', { name: '상태 변경 검토' });
    expect(review).toBeDisabled();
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
    expect(within(detail).queryByRole('group', { name: '상태 변경 준비' })).toBeNull();
    expect(urls.some((url) => url.pathname === '/quality/lot-status-transitions')).toBe(false);
  });

  it('조건 더보기의 최종 변경일 기간으로 조회하고, 한쪽만 고르면 조회를 막는다', async () => {
    const { urls } = renderScreen('/quality/lot-status?lotType=SAMPLE_MATERIAL');
    const user = userEvent.setup();
    await screen.findByRole('table', { name: 'LOT 현황' });
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.has('transitionFrom')).toBe(
      false,
    );

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await pickDate(user, screen.getByLabelText('변경 시작일'), '2026-12-01');
    const search = screen.getByRole('button', { name: '조회' });
    expect(search).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      '변경 시작일과 종료일을 모두 선택해 주세요.',
    );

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
    expect(lastRequest(urls, '/quality/lot-statuses')?.searchParams.get('transitionTo')).toMatch(
      /^2026-12-09T00:00:00/,
    );
    expect(
      lastRequest(urls, '/quality/lot-status-summary')?.searchParams.get('transitionTo'),
    ).toMatch(/^2026-12-09T00:00:00/);
  });
});
