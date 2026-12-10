import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { countDetailBody, uncountedLineResponse } from '../stocktaking/fixtures';
import {
  itemFixtures,
  itemViewFixtures,
  locationFixtures,
  lotFixtures,
  partnerFixtures,
  uomFixtures,
  warehouseFixtures,
} from './fixtures';
import { StockStatusScreen } from './screen';
import { SessionProvider } from '../../patterns/session';

/*
 * 메뉴 범위(자재)로 연 현황 관리의 재고실사 동작(omf-all-around#393 · PR #1881 리뷰 Major 2 · 3).
 * 범위가 있으면 화면이 부르는 조회가 많다 — 시험이 다루지 않는 조회는 빈 목록으로 답한다(맨 끝 규칙).
 */
const ROUTE = '/logistics/stock-status';
const BLIND = messages.stocktaking.inStatus.blindBadge;

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 50, total: items.length },
});

interface InProgressCount {
  inventoryCountId: number;
  warehouseId: number;
  blindCount: boolean;
}

const countRow = ({ inventoryCountId, warehouseId, blindCount }: InProgressCount) => ({
  inventoryCountId,
  inventoryCountNo: `IC-${String(inventoryCountId)}`,
  plantId: 9001,
  warehouseId,
  countTypeCode: 'REGULAR',
  plannedDate: '2026-12-03',
  statusCode: 'IN_PROGRESS',
  blindCount,
  closedAt: null,
});

/** 진행 중 실사 목록. `respond` 를 바꿔 판정 전(붙잡기) · 실패를 만든다. */
const countListRoute = (
  counts: InProgressCount[],
  respond?: () => Response | Promise<Response>,
): StubRoute => ({
  match: (request) => isGet(request, '/inventory/counts'),
  respond: respond ?? (() => jsonResponse(listBody(counts.map(countRow)))),
});

const baseRoutes = (): StubRoute[] => [
  {
    match: (request) => isGet(request, '/inventory/balances'),
    respond: () => jsonResponse(listBody(itemViewFixtures)),
  },
  {
    match: (request) => isGet(request, '/mdm/warehouses'),
    respond: () => jsonResponse(listBody(warehouseFixtures)),
  },
  {
    match: (request) => isGet(request, '/mdm/locations'),
    respond: () => jsonResponse(listBody(locationFixtures)),
  },
  {
    match: (request) => isGet(request, '/mdm/items'),
    respond: () => jsonResponse(listBody(itemFixtures)),
  },
  {
    match: (request) => isGet(request, '/trace/lots'),
    respond: () => jsonResponse(listBody(lotFixtures)),
  },
  {
    match: (request) => isGet(request, '/mdm/uoms'),
    respond: () => jsonResponse(listBody(uomFixtures)),
  },
  {
    match: (request) => isGet(request, '/mdm/partners'),
    respond: () => jsonResponse(listBody(partnerFixtures)),
  },
];

/** 다루지 않는 조회는 빈 목록 — 빠진 스텁이 화면 전체를 실패로 만들지 않게 한다. */
const emptyRest: StubRoute = {
  match: (request) => request.method === 'GET',
  respond: () => jsonResponse(listBody([])),
};

const renderScoped = (routes: StubRoute[], search: string, canDisposal = true) => {
  renderWithProviders(
    <SessionProvider>
      <StockStatusScreen scope="material" canDisposal={canDisposal} />
    </SessionProvider>,
    {
      session: null,
      fetch: createStubFetch([...routes, ...baseRoutes(), emptyRest]),
      route: `${ROUTE}${search}`,
    },
  );

  return userEvent.setup();
};

/* 품목별 · LOT별에서 여러 창고에 걸친 줄은 서버가 창고 칸을 비워 보낸다. */
const collapsedRoute: StubRoute = {
  match: (request) => isGet(request, '/inventory/balances'),
  respond: () =>
    jsonResponse(listBody(itemViewFixtures.map((row) => ({ ...row, warehouseId: null })))),
};

/* 창고 조건 없이 입하 LOT 번호로 조회한다 — 줄이 여러 창고에서 올 수 있는 조회다. */
const NO_WAREHOUSE = '?view=item&ilno=SAMPLE-INBOUND';

/** [일괄 폐기]는 「재고 작업」 펼침 안에 있다(omf-all-around#400) — 펼친 뒤 그 항목을 찾는다. */
const openStockWork = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByRole('button', { name: messages.stockStatus.actions.stockWork }));
};

const firstRowCells = async (): Promise<string[]> => {
  const table = await screen.findByRole('table');
  const row = (await within(table).findAllByRole('row'))[1];

  return within(row as HTMLElement)
    .getAllByRole('cell')
    .map((cell) => (cell.textContent ?? '').trim());
};

describe('현황 관리 — 블라인드 실사 수량 가림(PR #1881 리뷰 Major 2)', () => {
  it('창고 조건이 없어도 블라인드 실사가 진행 중인 창고의 줄은 수량 칸에 「블라인드」를 낸다', async () => {
    const user = renderScoped(
      [countListRoute([{ inventoryCountId: 1, warehouseId: 9101, blindCount: true }])],
      NO_WAREHOUSE,
    );

    await waitFor(async () => {
      expect(await firstRowCells()).toContain(BLIND);
    });
    expect(await firstRowCells()).not.toContain('120');
    /* [일괄 폐기] 창은 여러 창고 LOT을 고르므로 블라인드 실사가 진행 중이면 메뉴에 두되 끈다(사용자 지시 2026-12-04). */
    await openStockWork(user);
    const batch = screen.getByRole('button', { name: /일괄 폐기/ });
    expect(batch).toBeDisabled();
    expect(batch).toHaveAttribute('title', messages.stockStatus.actions.batchDisposalBlind);
  });

  it('블라인드 실사가 다른 창고에만 있으면 그 줄의 수량은 그대로 보인다', async () => {
    renderScoped(
      [countListRoute([{ inventoryCountId: 1, warehouseId: 9102, blindCount: true }])],
      NO_WAREHOUSE,
    );

    await waitFor(async () => {
      expect(await firstRowCells()).toContain('120');
    });
    expect(await firstRowCells()).not.toContain(BLIND);
  });

  it('창고를 접은 줄(창고 칸 비어 있음)은 블라인드 실사가 없으면 수량을 보인다', async () => {
    renderScoped(
      [
        collapsedRoute,
        countListRoute([{ inventoryCountId: 1, warehouseId: 9101, blindCount: false }]),
      ],
      NO_WAREHOUSE,
    );

    await waitFor(async () => {
      expect(await firstRowCells()).toContain('120');
    });
    expect(await firstRowCells()).not.toContain(BLIND);
  });

  it('창고를 접은 줄은 블라인드 실사가 어디든 진행 중이면 가린다', async () => {
    renderScoped(
      [
        collapsedRoute,
        countListRoute([{ inventoryCountId: 1, warehouseId: 9102, blindCount: true }]),
      ],
      NO_WAREHOUSE,
    );

    await waitFor(async () => {
      expect(await firstRowCells()).toContain(BLIND);
    });
  });

  it('범위 안에 블라인드 실사가 없으면 [일괄 폐기]가 선다', async () => {
    const user = renderScoped(
      [countListRoute([{ inventoryCountId: 1, warehouseId: 9101, blindCount: false }])],
      NO_WAREHOUSE,
    );

    await waitFor(async () => {
      expect(await firstRowCells()).toContain('120');
    });
    await openStockWork(user);
    expect(screen.getByRole('button', { name: /일괄 폐기/ })).toBeInTheDocument();
  });

  it('진행 중 실사를 읽기 전에는 가린다(판정 전 — 가리는 쪽)', async () => {
    const user = renderScoped(
      [countListRoute([], () => new Promise<Response>(() => undefined))],
      NO_WAREHOUSE,
    );

    await waitFor(async () => {
      expect(await firstRowCells()).toContain(BLIND);
    });
    await openStockWork(user);
    expect(screen.getByRole('button', { name: /일괄 폐기/ })).toBeDisabled();
  });

  it('진행 중 실사를 못 읽으면 가린 채 다시 읽기를 낸다 — 다시 읽어 성공하면 풀린다', async () => {
    let fail = true;
    const user = renderScoped(
      [
        countListRoute([], () =>
          fail ? jsonResponse({ message: '' }, { status: 500 }) : jsonResponse(listBody([])),
        ),
      ],
      NO_WAREHOUSE,
    );

    await waitFor(async () => {
      expect(await firstRowCells()).toContain(BLIND);
    });
    const retry = await screen.findByRole('button', { name: messages.common.retry });

    fail = false;
    await user.click(retry);

    await waitFor(async () => {
      expect(await firstRowCells()).toContain('120');
    });
  });
});

describe('현황 관리 — 블라인드 창고 줄의 상세(PR #1881 리뷰 Major 2 · 3)', () => {
  const tabs = messages.stockStatus.detailTabs;
  const openFirstRow = async (blindCount: boolean) => {
    const user = renderScoped(
      [countListRoute([{ inventoryCountId: 1, warehouseId: 9101, blindCount }])],
      NO_WAREHOUSE,
    );
    await waitFor(async () => {
      expect(await firstRowCells()).toContain(blindCount ? BLIND : '120');
    });
    const table = await screen.findByRole('table');
    const row = (await within(table).findAllByRole('row'))[1] as HTMLElement;
    await user.click(within(row).getAllByRole('cell')[1] as HTMLElement);
  };

  it('창고 조건이 없어도 블라인드 창고 줄을 고르면 수량을 담은 이력 탭을 내지 않는다', async () => {
    await openFirstRow(true);

    expect(await screen.findByRole('tab', { name: tabs.stockInfo })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: tabs.adjustHistory })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: tabs.disposal })).not.toBeInTheDocument();
  });

  it('블라인드가 아니면 이력 탭이 선다', async () => {
    await openFirstRow(false);

    expect(await screen.findByRole('tab', { name: tabs.adjustHistory })).toBeInTheDocument();
  });

  it('줄 단추 이름은 「재고 조정」이다 — 옛 「조정 전표 등록」(omf-all-around#405)', async () => {
    await openFirstRow(false);

    expect(await screen.findByRole('button', { name: '재고 조정' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '조정 전표 등록' })).not.toBeInTheDocument();
  });
});

describe('현황 관리 — 같은 재고에 [재고 조정]은 하나만(omf-all-around#451)', () => {
  const COUNT_ID = 1;
  const detailRoute = (
    closeBlockedReasonCode: 'VARIANCE_UNADJUSTED' | 'COUNT_REMAINING',
  ): StubRoute => ({
    match: (request) => isGet(request, `/inventory/counts/${String(COUNT_ID)}`),
    respond: () =>
      jsonResponse(
        countDetailBody(
          { inventoryCountId: COUNT_ID, warehouseId: 9101, blindCount: false },
          closeBlockedReasonCode === 'VARIANCE_UNADJUSTED'
            ? { uncountedCount: 0, closeBlockedReasonCode }
            : { closeBlockedReasonCode },
        ),
        { headers: { ETag: '1' } },
      ),
  });
  /* 실사 차이 조정 창이 싣는 줄(`varianceOnly`) — 0 이면 남은 차이가 모두 등록 전표(결재 중 등)에 잡혀 있다. */
  const varianceRoute = (count: number): StubRoute => ({
    match: (request) =>
      isGet(request, `/inventory/counts/${String(COUNT_ID)}/lines`) &&
      new URL(request.url).searchParams.get('varianceOnly') === 'true',
    respond: () =>
      jsonResponse(
        listBody(
          Array.from({ length: count }, (_, index) =>
            uncountedLineResponse({ inventoryCountLineId: 9900 + index, counted: true }),
          ),
        ),
      ),
  });
  const openRow = async (
    closeBlockedReasonCode: 'VARIANCE_UNADJUSTED' | 'COUNT_REMAINING',
    adjustableLines = 1,
  ) => {
    const user = renderScoped(
      [
        countListRoute([{ inventoryCountId: COUNT_ID, warehouseId: 9101, blindCount: false }]),
        detailRoute(closeBlockedReasonCode),
        varianceRoute(adjustableLines),
      ],
      '?view=item&wh=9101',
    );
    const table = await screen.findByRole('table');
    const rows = await within(table).findAllByRole('row');
    await user.click(within(rows[1] as HTMLElement).getAllByRole('cell')[1] as HTMLElement);
    await screen.findByRole('region', { name: messages.stocktaking.inStatus.countInfoTitle });
  };

  it('실사 정보가 실사 차이 [재고 조정]을 내면 줄의 [재고 조정]은 감춘다', async () => {
    await openRow('VARIANCE_UNADJUSTED');

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: '재고 조정' })).toHaveLength(1);
    });
    const countInfo = screen.getByRole('region', {
      name: messages.stocktaking.inStatus.countInfoTitle,
    });
    expect(within(countInfo).getByRole('button', { name: '재고 조정' })).toBeInTheDocument();
  });

  it('남은 차이가 모두 결재 중 전표에 잡혀 있으면 실사 정보에는 [재고 조정]이 없고 줄의 [재고 조정]이 선다', async () => {
    await openRow('VARIANCE_UNADJUSTED', 0);

    expect(await screen.findAllByRole('button', { name: '재고 조정' })).toHaveLength(1);
    const countInfo = screen.getByRole('region', {
      name: messages.stocktaking.inStatus.countInfoTitle,
    });
    expect(within(countInfo).queryByRole('button', { name: '재고 조정' })).toBeNull();
  });

  it('실사 정보에 [재고 조정]이 없으면(실사하지 않은 항목이 남음) 줄의 [재고 조정]이 선다', async () => {
    await openRow('COUNT_REMAINING');

    expect(await screen.findAllByRole('button', { name: '재고 조정' })).toHaveLength(1);
    const countInfo = screen.getByRole('region', {
      name: messages.stocktaking.inStatus.countInfoTitle,
    });
    expect(within(countInfo).queryByRole('button', { name: '재고 조정' })).toBeNull();
  });
});

describe('현황 관리 — [실사 개시] 창(PR #1881 리뷰 Major 3)', () => {
  it('진행 중 실사가 있는 창고는 고를 수 없다', async () => {
    const user = renderScoped(
      [countListRoute([{ inventoryCountId: 1, warehouseId: 9101, blindCount: false }])],
      NO_WAREHOUSE,
    );

    /* [실사 개시]는 「재고 작업」 펼침 안에 있다(사용자 지시 2026-12-04). */
    await openStockWork(user);
    await user.click(screen.getByRole('button', { name: messages.stocktaking.actions.open }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: /창고/ }));

    const options = (await screen.findAllByRole('option')).map(
      (option) => option.textContent ?? '',
    );
    expect(options.some((text) => text.includes('SAMPLE-WH-02'))).toBe(true);
    expect(options.some((text) => text.includes('SAMPLE-WH-01'))).toBe(false);
  });
});

describe('현황 관리 — 저장 안 한 실사 입력 버리기 확인(PR #1881 리뷰 Major 3)', () => {
  const COUNT_ID = 1;
  const linesRoute: StubRoute = {
    match: (request) => isGet(request, `/inventory/counts/${String(COUNT_ID)}/lines`),
    respond: (request) =>
      jsonResponse(
        listBody(
          [9301, 9302]
            .filter((itemId) => {
              const asked = new URL(request.url).searchParams.get('itemId');
              return asked === null || asked === String(itemId);
            })
            .map((itemId) => ({
              ...uncountedLineResponse({
                inventoryCountLineId: 9800 + itemId - 9301,
                locationId: 9201,
                itemId,
                systemQty: 5,
                lotId: null,
              }),
            })),
        ),
      ),
  };
  const detailRoute: StubRoute = {
    match: (request) => isGet(request, `/inventory/counts/${String(COUNT_ID)}`),
    respond: () =>
      jsonResponse(
        countDetailBody({ inventoryCountId: COUNT_ID, warehouseId: 9101, blindCount: false }),
        {
          headers: { ETag: '1' },
        },
      ),
  };

  it('입력한 채 다른 줄을 고르면 확인을 받고, [계속 편집]이면 입력이 남는다', async () => {
    const user = renderScoped(
      [
        countListRoute([{ inventoryCountId: COUNT_ID, warehouseId: 9101, blindCount: false }]),
        detailRoute,
        linesRoute,
      ],
      '?view=item&wh=9101',
    );

    const table = await screen.findByRole('table');
    const rows = await within(table).findAllByRole('row');
    await user.click(within(rows[1] as HTMLElement).getAllByRole('cell')[1] as HTMLElement);
    /* 실사 입력 표에는 이 실사의 다른 줄도 뒤에 붙는다 — 맨 앞(고른 줄)의 칸에 넣는다(omf-all-around#405). */
    const inputTable = () =>
      screen.findByRole('table', { name: messages.stocktaking.inStatus.inputTitle });
    const [qty] = await within(await inputTable()).findAllByRole('textbox', { name: /실물 수량/ });
    await user.clear(qty as HTMLElement);
    await user.type(qty as HTMLElement, '5');

    await user.click(within(rows[2] as HTMLElement).getAllByRole('cell')[1] as HTMLElement);
    const leave = messages.common.unsavedLeave;
    const confirm = await screen.findByRole('dialog', { name: leave.title });
    await user.click(within(confirm).getByRole('button', { name: leave.keep }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: leave.title })).not.toBeInTheDocument();
    });
    expect(
      within(await inputTable()).getAllByRole('textbox', { name: /실물 수량/ })[0],
    ).toHaveValue('5');
  });
});
