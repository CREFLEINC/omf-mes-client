import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useNavigate } from 'react-router';
import { describe, expect, it } from 'vitest';

import { HUB_ACTIONS_ID } from '../../patterns/hub-actions';
import { plantToday } from '../../patterns/plant-time';
import { SessionProvider, type Session } from '../../patterns/session';
import { pickDateRange } from '../../test/date-picker';
import { headerText } from '../../test/header-text';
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
const LIST_PATH = '/logistics/purchase-orders';
const LINES_PATH = '/logistics/purchase-order-lines';
const PARTNERS_PATH = '/mdm/partners';
const PLANTS_PATH = '/mdm/plants';
const CODE_VALUES_PATH = '/mdm/code-values';
const ITEM_PATH_PREFIX = '/mdm/items/';
const EXCESS_PATH = '/logistics/inbound-unallocated';
const PROGRESS_PATH = /^\/logistics\/purchase-orders\/(\d+)\/inbound-progress$/;
const STAGE_COUNTS_PATH = '/logistics/purchase-orders:inbound-stage-counts';

const SUPPLIER_LABEL = 'SAMPLE-SUP-01 · 합성 공급사 가';
const ITEM_LABEL = 'SAMPLE-ITEM-01 · 합성 품목 가';

const TODAY = plantToday();
const DEFAULT_PERIOD_SEARCH = `expectedReceiptDateFrom=${addDays(TODAY, -28)}&expectedReceiptDateTo=${addDays(TODAY, 28)}`;
const ROWS = orderFixtures(TODAY);
const LINES = scheduleFixtures(TODAY);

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

const storageLocationRoute = (): StubRoute => ({
  match: (request) =>
    isGet(request, CODE_VALUES_PATH) &&
    new URL(request.url).searchParams.get('codeGroupCode') === 'SL_TYPE',
  respond: () => jsonResponse(listBody(storageLocationFixtures)),
});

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

const excessListRoute = (unlinked: UnallocatedLine[] = []): StubRoute => ({
  match: (request) => isGet(request, EXCESS_PATH),
  respond: () => jsonResponse(listBody(unlinked)),
});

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

const excessLotsRoute = (lots: { plantId: number }[] = []): StubRoute => ({
  match: (request) => isGet(request, '/logistics/inbound-lots'),
  respond: (request) => {
    const plantId = Number(new URL(request.url).searchParams.get('plantId'));

    return jsonResponse(listBody(lots.filter((lot) => lot.plantId === plantId)));
  },
});

const lookupRoutes = (): StubRoute[] => [
  linesRoute(),
  excessListRoute(),
  excessLotsRoute(),
  failingProgressRoute(404),
  failingStageCountsRoute(404),
  lookupRoute(PARTNERS_PATH, partnerFixtures),
  lookupRoute(PLANTS_PATH, plantFixtures),
  storageLocationRoute(),
  itemDetailRoute(),
];

const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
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
  routes: StubRoute[],
  search = '',
  session: Session = SYNTHETIC_SESSION,
): { requests: RecordedRequest[]; user: ReturnType<typeof userEvent.setup> } => {
  const { fetch, requests } = createRecordingFetch(routes);

  renderWithProviders(
    <SessionProvider>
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

const listTable = (): HTMLElement =>
  within(screen.getByRole('region', { name: t.panes.orders })).getByRole('table');

const linesPane = (): HTMLElement => screen.getByRole('region', { name: t.panes.lines });

const openDetail = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
};

const cellsOf = (row: HTMLElement): (string | null)[] =>
  within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);

describe('InboundScheduleScreen — 첫 진입 조회', () => {
  it('들어오면 오늘 앞뒤 4주 납기로 1회 조회한다', async () => {
    const { requests } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');

    const list = requestsTo(requests, LIST_PATH);

    expect(list).toHaveLength(1);
    expect(list[0]?.url.search).toBe(`?${DEFAULT_PERIOD_SEARCH}&openOnly=true&size=100`);
  });

  it('ASN 경로를 부르지 않는다', async () => {
    const { requests } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');

    expect(requests.some((request) => request.url.pathname.includes('/asns'))).toBe(false);
  });

  it('쓰기 요청을 하나도 보내지 않는다', async () => {
    const { requests } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');

    expect(requests.every((request) => request.method === 'GET')).toBe(true);
  });
});

describe('InboundScheduleScreen — 조건과 주소', () => {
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

  it('정수가 아닌 참조 조건은 버리고 조회한다', async () => {
    const { requests } = renderScreen(
      [listRoute(), ...lookupRoutes()],
      '?supplier=abc&plant=-1&item=1.5&page=0',
    );

    await screen.findByText('SAMPLE-PO-0001');

    expect(requestsTo(requests, LIST_PATH)[0]?.url.search).toBe(
      `?${DEFAULT_PERIOD_SEARCH}&openOnly=true&size=100`,
    );
  });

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

  it('접힌 조건만 이름으로 칩이 되고, 칩을 지우면 그 조건만 풀린다', async () => {
    const { requests, user } = renderScreen(
      [listRoute(), ...lookupRoutes()],
      '?supplier=8101&plant=8201&item=8301',
    );

    expect(
      await screen.findByText(t.filters.chipPlant('SAMPLE-PLT-01 · 합성 공장 가')),
    ).toBeInTheDocument();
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
});

const RECEIVE_LINES = [scheduleLine({ expectedReceiptDate: TODAY })];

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
});

describe('InboundScheduleScreen — 조회 실패', () => {
  it('조회에 실패하면 배너와 다시 시도가 나오고 빈 상태 안내는 나오지 않는다', async () => {
    const { requests, user } = renderScreen([failingListRoute(500), ...lookupRoutes()]);

    await screen.findByText(messages.httpError.loadTitle);

    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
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
});

describe('InboundScheduleScreen — 두 표', () => {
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
    expect(Object.fromEntries(lineRequest?.url.searchParams ?? [])).toEqual({
      purchaseOrderId: '7102',
      openOnly: 'false',
      page: '1',
      size: '200',
    });

    const lineTable = await within(linesPane()).findByRole('table');
    expect(within(lineTable).getAllByRole('columnheader').map(headerText)).toEqual([
      t.table.receiptStatus,
      t.table.lineNo,
      t.table.itemCode,
      t.table.itemName,
      messages.common.itemSpec,
      t.table.orderedQty,
      t.table.receivedQty,
      t.table.remainingQty,
      t.table.uom,
      t.table.storageLocation,
    ]);
    expect(cellsOf(within(lineTable).getAllByRole('row')[1] as HTMLElement)).toEqual([
      t.receiptStatus.PARTIAL,
      '2',
      'SAMPLE-ITEM-01',
      '합성 품목 가',
      t.values.empty,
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
});

describe('InboundScheduleScreen — 빠른 조회', () => {
  const ITEMS_PATH = '/mdm/items';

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

  it('납기를 바꾸면 조회 단추 없이 바로 그 기간으로 조회한다', async () => {
    const { requests, user } = renderScreen([listRoute(), ...lookupRoutes()]);
    const from = addDays(TODAY, 1);
    const to = addDays(TODAY, 3);

    await screen.findByText('SAMPLE-PO-0001');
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

  it('「지연」은 켜는 즉시 납기 기간과 상관없이 지연만 조회한다', async () => {
    const { requests, user } = renderScreen([listRoute(), ...lookupRoutes()]);

    await screen.findByText('SAMPLE-PO-0001');
    await openDetail(user);
    await user.click(screen.getByRole('checkbox', { name: t.quick.overdue }));

    await waitFor(() => {
      expect(requestsTo(requests, LIST_PATH).at(-1)?.url.search).toBe(
        '?openOnly=true&overdueOnly=true&size=100',
      );
    });
  });
});

describe('InboundScheduleScreen — 초과분 발주 연결(둘째 탭으로 건너감)', () => {
  const te = t.excess;
  const QTY = '30 SAMPLE-EA';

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
  const rowTextWithLabels = (row: HTMLElement): string =>
    [
      row.textContent ?? '',
      ...Array.from(row.querySelectorAll('[aria-label]')).map(
        (element) => element.getAttribute('aria-label') ?? '',
      ),
    ].join(' ');

  const lotRow = (lotNo: string): HTMLElement => {
    const row = within(linesPane()).getByLabelText(lotNo).closest('tr');
    if (row === null) throw new Error(`${lotNo} 줄이 없습니다`);

    return row;
  };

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

  it('발주 표의 머리칸을 누르면 정렬이 주소와 목록 요청에 실리고(건수 요청에는 안 실린다) 첫 쪽부터 다시 받는다', async () => {
    const { requests, user } = renderScreen(progressRoutes(), '?page=2&po=7101');

    await screen.findAllByText('SAMPLE-PO-0001');
    const header = (): HTMLElement =>
      within(listTable()).getByRole('columnheader', {
        name: new RegExp(`^${t.table.expectedReceiptDate}$`),
      });
    const lastListQuery = (): URLSearchParams | undefined =>
      requestsTo(requests, LIST_PATH).at(-1)?.url.searchParams;

    await user.click(within(header()).getByRole('button'));
    await waitFor(() => {
      expect(currentLocation()).toContain('sort=expectedReceiptDate');
    });
    expect(currentLocation()).toContain('dir=asc');
    expect(currentLocation()).not.toContain('page=');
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

    await screen.findByLabelText('SAMPLE|LOT|0003');
    expect(screen.queryByRole('dialog')).toBeNull();

    const list = requestsTo(requests, LIST_PATH);
    expect(list[0]?.url.search).toBe('?lotId=7703&openOnly=false&size=100');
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

    await screen.findByLabelText('SAMPLE|LOT|0032');

    const list = requestsTo(requests, LIST_PATH);
    expect(list).toHaveLength(1);
    expect(list[0]?.url.search).toBe('?lotId=7732&openOnly=false&size=100');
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

describe('InboundScheduleScreen — 외자 발주 통관번호', () => {
  const tc = messages.erpPurchaseOrder.customs;
  const CUSTOMS_PATH = '/integration/erp-sync/purchase-orders/7101/customs-clearances:fetch';
  const FOREIGN_ROWS = [orderSummary({ erpOrderTypeCode: 'PO' })];

  const foreignLines = (customsNo: string | null) => [
    scheduleLine({ erpCustomsClearanceNo: customsNo, erpCustomsClearanceSeq: 2 }),
    scheduleLine({ purchaseOrderLineId: 7302, lineNo: 2, itemCode: 'SAMPLE-ITEM-02' }),
  ];

  const customsHeader = (): HTMLElement | null =>
    within(linesPane()).queryByRole('columnheader', { name: t.table.customsClearance });

  it('외자 발주는 라인 표에 통관번호 칸과 받아오기 버튼을 보인다', async () => {
    renderScreen(
      [listRoute(FOREIGN_ROWS), linesRoute(foreignLines('SAMPLE-CC-01')), ...lookupRoutes()],
      '?po=7101',
    );

    await within(linesPane()).findByText('SAMPLE-CC-01 / 2');

    expect(customsHeader()).not.toBeNull();
    expect(within(linesPane()).getByRole('button', { name: tc.fetch })).toBeInTheDocument();
  });

  it('내자 발주는 통관번호 칸과 버튼을 두지 않는다', async () => {
    renderScreen([listRoute(), ...lookupRoutes()], '?po=7101');

    await within(linesPane()).findByText('SAMPLE-ITEM-01');

    expect(customsHeader()).toBeNull();
    expect(within(linesPane()).queryByRole('button', { name: tc.fetch })).toBeNull();
  });

  it('입고 관리 · 연계 동기화 권한이 모두 없으면 버튼을 숨긴다', async () => {
    renderScreen(
      [listRoute(FOREIGN_ROWS), linesRoute(foreignLines(null)), ...lookupRoutes()],
      '?po=7101',
      { ...SYNTHETIC_SESSION, permissions: ['W-01-01'] },
    );

    await within(linesPane()).findByText('SAMPLE-ITEM-02');

    expect(customsHeader()).not.toBeNull();
    expect(within(linesPane()).queryByRole('button', { name: tc.fetch })).toBeNull();
  });

  it('받아오면 라인 목록을 다시 읽어 통관번호를 바로 보인다', async () => {
    let fetched = false;
    const { requests, user } = renderScreen(
      [
        listRoute(FOREIGN_ROWS),
        {
          match: (request) => isGet(request, LINES_PATH),
          respond: () => jsonResponse(listBody(foreignLines(fetched ? 'SAMPLE-CC-09' : null))),
        },
        {
          match: (request) =>
            request.method === 'POST' && new URL(request.url).pathname === CUSTOMS_PATH,
          respond: () => {
            fetched = true;
            return jsonResponse({
              purchaseOrderId: 7101,
              lines: [
                {
                  purchaseOrderLineId: 7301,
                  lineNo: 1,
                  result: 'SAVED',
                  customsClearanceNo: 'SAMPLE-CC-09',
                  customsClearanceSeq: 2,
                  candidates: [],
                },
              ],
            });
          },
        },
        ...lookupRoutes(),
      ],
      '?po=7101',
      { ...SYNTHETIC_SESSION, permissions: ['W-01-09'] },
    );

    await within(linesPane()).findByText('SAMPLE-ITEM-02');
    await user.click(within(linesPane()).getByRole('button', { name: tc.fetch }));

    expect(await within(linesPane()).findByText('SAMPLE-CC-09 / 2')).toBeInTheDocument();
    expect(requestsTo(requests, LINES_PATH).length).toBeGreaterThan(1);
  });
});
