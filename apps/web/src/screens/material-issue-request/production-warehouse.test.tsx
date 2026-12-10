import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useSearchParams } from 'react-router';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import {
  itemFixtures,
  locationFixtures,
  reasonCodeValueFixtures,
  shortageFixtures,
  uomFixtures,
  warehouseFixtures,
  workOrderFixtures,
} from './fixtures';
import { MaterialIssueRequestForm, readPrefill } from './screen';
import { SessionProvider } from '../../patterns/session';

const t = messages.materialIssueRequest;

/** 「출고 요청」 탭이 여는 그대로 — 주소의 채울 값을 읽어 작성 양식을 띄운다. */
const FormUnderTest = () => {
  const [params] = useSearchParams();
  return <MaterialIssueRequestForm prefill={readPrefill(params)} onClose={() => {}} />;
};

/** 작성 양식 위 W/O 선택 칸을 펼쳐 그 W/O 를 고른다(선택지 글자는 「W/O 번호 · 품목코드」). */
const pickWorkOrder = async (
  user: ReturnType<typeof userEvent.setup>,
  workOrderNo: string,
): Promise<void> => {
  await user.click(screen.getByLabelText(t.formFields.workOrder));
  await user.click(
    await screen.findByRole('option', {
      name: new RegExp(`^${workOrderNo}( ·|$)`),
    }),
  );
};

/** [요청 발행] 확인 창에서 [요청 발행]을 누른다(#360). */
const confirmPublish = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  const dialog = await screen.findByRole('dialog', { name: t.confirm.title });
  await user.click(within(dialog).getByRole('button', { name: t.confirm.submit }));
};

/**
 * W-02-10 생산 창고 공장(피처 003 · tasks T052) — 출발 생산 창고 칸, 예정 재고 경고(US4-7 · US4-8),
 * 창고별 결과, W-02-11 보충 요청으로 채워 열기(US4-6 · US2-12). 값은 모두 합성이다.
 */

const WORK_ORDER = workOrderFixtures[0]!;
/* 작성 양식 W/O 선택 칸에서 고를 W/O 번호. */
const WORK_ORDER_LABEL = WORK_ORDER.workOrderNo;

const PRODUCTION_WAREHOUSES = [
  { warehouseId: 7211, warehouseCode: 'SAMPLE-PW-A', warehouseName: '합성 생산창고 A' },
  { warehouseId: 7212, warehouseCode: 'SAMPLE-PW-B', warehouseName: '합성 생산창고 B' },
];

const FREE_STOCK_ROWS = [
  { warehouseId: 7211, itemId: 7401, availableQty: 100, plannedQty: 50, freeQty: 50 },
  { warehouseId: 7212, itemId: 7401, availableQty: 30, plannedQty: 0, freeQty: 30 },
];

const pageOf = (items: readonly unknown[]) => ({
  page: 1,
  size: items.length,
  total: items.length,
});

/** 서버 S8e 등록 응답 — 옛 칸(첫 요청)과 만든 요청 전부(`requests`). */
const created = (count: number) => {
  const requests = PRODUCTION_WAREHOUSES.slice(0, count).map((warehouse, index) => ({
    materialIssueRequestId: 7710 + index,
    issueRequestNo: `SAMPLE-MIR-001${String(index)}`,
    workOrderId: WORK_ORDER.workOrderId,
    destinationLocationId: 7301,
    statusCode: 'WAITING',
    displayStatus: 'WAITING',
    sourceWarehouseId: warehouse.warehouseId,
    sourceWarehouseName: warehouse.warehouseName,
    lineCount: 1,
  }));
  return jsonResponse({ materialIssueRequest: requests[0], lines: [], requests }, { status: 201 });
};

/** 품목별 충돌을 직접 준다(G2 6 · 7 · 14). */
const conflictWith = (details: Record<string, unknown>[]) =>
  jsonResponse(
    {
      errors: [
        { scope: 'screen', code: 'PLANNED_STOCK_CONFLICT', message: '예정 재고를 넘습니다' },
      ],
      plannedStockConflicts: details,
    },
    { status: 409 },
  );

/** 서버 S8e `PlannedStockConflictResponse` — 품목별 충돌은 최상위 `plannedStockConflicts`. */
const conflict = (overridable: boolean) =>
  jsonResponse(
    {
      errors: [
        { scope: 'screen', code: 'PLANNED_STOCK_CONFLICT', message: '예정 재고를 넘습니다' },
      ],
      plannedStockConflicts: [
        {
          itemId: 7401,
          sourceWarehouseId: 7211,
          requestedQty: 80,
          freeQty: 50,
          takeFromPlannedQty: 30,
          overridable,
          affectedRequests: [
            {
              issueRequestNo: 'SAMPLE-MIR-0040',
              workOrderNo: 'SAMPLE-WO-0040',
              issueWorkDate: '2026-11-11',
            },
          ],
        },
      ],
    },
    { status: 409 },
  );

const setup = (
  respondToPost: (body: Record<string, unknown>) => Response,
  route = '/production/material-issue-requests',
  warehouses: readonly (typeof PRODUCTION_WAREHOUSES)[number][] = PRODUCTION_WAREHOUSES,
) => {
  const posts: Record<string, unknown>[] = [];
  const freeStockQueries: { warehouseIds: string[]; itemIds: string[] }[] = [];
  const get = (pathname: string, body: unknown): StubRoute => ({
    match: (request) => request.method === 'GET' && new URL(request.url).pathname === pathname,
    respond: () => jsonResponse(body),
  });

  const routes: StubRoute[] = [
    get('/production/work-orders', { items: [WORK_ORDER], page: pageOf([WORK_ORDER]) }),
    get(`/production/work-orders/${String(WORK_ORDER.workOrderId)}`, {
      ...WORK_ORDER,
      productionWarehouseMode: true,
      productionWarehouses: warehouses,
    }),
    get('/mdm/warehouses', { items: warehouseFixtures, page: pageOf(warehouseFixtures) }),
    get('/mdm/locations', { items: locationFixtures, page: pageOf(locationFixtures) }),
    get('/mdm/locations/7301', {
      location: locationFixtures[0],
      editability: { editableFields: [], readOnlyFields: [] },
    }),
    get('/mdm/items', { items: itemFixtures, page: pageOf(itemFixtures) }),
    get('/mdm/items/7401', {
      item: { ...itemFixtures[0], isActive: true },
      editability: { editableFields: [], readOnlyFields: [] },
    }),
    /* 품목 목록 첫 쪽에 없는 품목 — 경고 창이 상세로 코드 · 이름을 푼다(G2 6). */
    get('/mdm/items/7409', {
      item: {
        itemId: 7409,
        itemCode: 'SAMPLE-ITEM-09',
        itemName: '합성 품목 자',
        baseUomId: 7501,
        isActive: true,
      },
      editability: { editableFields: [], readOnlyFields: [] },
    }),
    get('/mdm/warehouses/7211', {
      warehouse: { ...warehouseFixtures[0], warehouseId: 7211, plantId: 7000 },
      editability: { editableFields: [], readOnlyFields: [] },
    }),
    /*
     * 남은 수량(G2 9) — 창고 A 50(예정 50), 창고 B 30(예정 없음). 서버처럼 물은 창고·품목만,
     * 가용도 예정도 없는 쌍은 빼고 낸다(omf-all-around#232 2).
     */
    {
      match: (request) =>
        request.method === 'GET' &&
        new URL(request.url).pathname === '/logistics/material-issue-requests/free-stock',
      respond: (request) => {
        const query = new URL(request.url).searchParams;
        const warehouseIds = (query.get('warehouseIds') ?? '').split(',');
        const itemIds = (query.get('itemIds') ?? '').split(',');
        freeStockQueries.push({ warehouseIds, itemIds });
        return jsonResponse({
          items: FREE_STOCK_ROWS.filter(
            (row) =>
              warehouseIds.includes(String(row.warehouseId)) &&
              itemIds.includes(String(row.itemId)),
          ),
        });
      },
    },
    get('/mdm/uoms', { items: uomFixtures, page: pageOf(uomFixtures) }),
    get('/mdm/code-values', {
      items: reasonCodeValueFixtures,
      page: pageOf(reasonCodeValueFixtures),
    }),
    get('/logistics/material-issue-requests/shortage', { items: shortageFixtures }),
    get('/logistics/material-issue-requests', { items: [], page: pageOf([]) }),
    {
      match: (request) =>
        request.method === 'POST' &&
        new URL(request.url).pathname === '/logistics/material-issue-requests',
      respond: async (request) => {
        const body = JSON.parse(await request.clone().text()) as Record<string, unknown>;
        posts.push(body);
        return respondToPost(body);
      },
    },
  ];

  renderWithProviders(
    <SessionProvider>
      <FormUnderTest />
    </SessionProvider>,
    {
      session: null,
      fetch: createStubFetch(routes),
      route,
    },
  );
  return { user: userEvent.setup(), posts, freeStockQueries };
};

type User = ReturnType<typeof userEvent.setup>;

const readyToPublish = async (user: User): Promise<void> => {
  await pickWorkOrder(user, WORK_ORDER_LABEL);
  await screen.findByLabelText(t.sourceWarehouse.label);
  await user.click(screen.getByRole('button', { name: t.actions.loadShortage }));
  await waitFor(() =>
    expect(screen.getByLabelText(t.lineTable.requestedQtyLabel(1))).toHaveValue('80'),
  );
  await user.click(screen.getAllByRole('radio')[0]!);
};

describe('W-02-10 생산 창고 공장', () => {
  it('US2-4 출발 생산 창고는 기본 「자동」이라 sourceWarehouseId 를 빼고 보내고, 「창고」 칸은 숨긴다', async () => {
    const { user, posts } = setup(() => created(1));
    await readyToPublish(user);

    expect(screen.queryByLabelText(t.formFields.warehouse)).not.toBeInTheDocument();
    expect(screen.getByLabelText(t.sourceWarehouse.label)).toHaveTextContent(
      t.sourceWarehouse.auto,
    );
    /* 고른 값의 뜻은 라벨 옆 ⓘ 의 설명으로 읽힌다(관리웹 정리 시안 A). */
    expect(screen.getByRole('button', { name: t.sourceWarehouse.autoHelp(2) })).toBeInTheDocument();
    expect(screen.queryByLabelText(t.sourceWarehouse.destination)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.reasonHelp })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.publish }));
    await confirmPublish(user);

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).not.toHaveProperty('sourceWarehouseId');
    expect(posts[0]).not.toHaveProperty('acceptPlannedOverride');
  });

  it('[요청 발행]은 확인 창을 먼저 열고, [취소]하면 아무것도 보내지 않는다(#360)', async () => {
    const { user, posts } = setup(() => created(1));
    await readyToPublish(user);

    await user.click(screen.getByRole('button', { name: t.actions.publish }));

    const dialog = await screen.findByRole('dialog', { name: t.confirm.title });
    expect(within(dialog).getByText(t.confirm.workOrder)).toBeInTheDocument();
    expect(within(dialog).getByText(t.confirm.lines)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: messages.common.cancel }));

    expect(screen.queryByRole('dialog', { name: t.confirm.title })).not.toBeInTheDocument();
    expect(posts).toHaveLength(0);
  });

  it('특정 생산 창고를 고르면 모든 줄을 그 창고에서 낸다고 안내하고 sourceWarehouseId 를 싣는다', async () => {
    const { user, posts } = setup(() => created(1));
    await readyToPublish(user);

    await user.click(screen.getByLabelText(t.sourceWarehouse.label));
    await user.click(await screen.findByRole('option', { name: 'SAMPLE-PW-B 합성 생산창고 B' }));
    expect(
      screen.getByRole('button', { name: t.sourceWarehouse.fixedHelp('합성 생산창고 B') }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.publish }));
    await confirmPublish(user);

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({ sourceWarehouseId: 7212 });
  });

  it('창고별로 나뉜 배열 응답은 요청 N장과 출발 생산 창고 · 상태 라벨을 보인다', async () => {
    const { user } = setup(() => created(2));
    await readyToPublish(user);

    await user.click(screen.getByRole('button', { name: t.actions.publish }));
    await confirmPublish(user);

    expect(await screen.findByText(t.result.splitTitle(2))).toBeInTheDocument();
    /* 결과 목록 안에서 찾는다 — 품목 표의 출발 생산 창고 열에도 같은 이름이 선다. */
    const result = within(document.querySelector('.material-issue-request-created') as HTMLElement);
    expect(result.getByText('합성 생산창고 A')).toBeInTheDocument();
    expect(result.getByText('합성 생산창고 B')).toBeInTheDocument();
    expect(screen.getAllByText(t.status.WAITING ?? '')).toHaveLength(2);
  });

  it('US4-7 409 가져갈 수 있음이면 경고 창 뒤 「그래도 요청」이 acceptPlannedOverride 를 실어 다시 보낸다', async () => {
    const { user, posts } = setup((body) =>
      body.acceptPlannedOverride === true ? created(1) : conflict(true),
    );
    await readyToPublish(user);

    await user.click(screen.getByRole('button', { name: t.actions.publish }));
    await confirmPublish(user);

    const dialog = within(await screen.findByRole('dialog', { name: t.override.title }));
    const table = within(dialog.getByRole('table', { name: t.override.tableLabel }));
    expect(table.getByText('합성 생산창고 A')).toBeInTheDocument();
    expect(table.getByText(/SAMPLE-MIR-0040/)).toBeInTheDocument();

    await user.click(dialog.getByRole('button', { name: t.override.submit }));

    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]).toMatchObject({ acceptPlannedOverride: true });
    expect(await screen.findByText(t.result.overrideNote)).toBeInTheDocument();
  });

  it('US4-8 409 가져갈 수 없음(overridable=false)이면 막힘 창만 보이고 다시 보낼 길이 없다', async () => {
    const { user, posts } = setup(() => conflict(false));
    await readyToPublish(user);

    await user.click(screen.getByRole('button', { name: t.actions.publish }));
    await confirmPublish(user);

    const dialog = within(await screen.findByRole('dialog', { name: t.override.blockedTitle }));
    expect(dialog.getByText(t.override.blockedBody)).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: t.override.submit })).not.toBeInTheDocument();

    await user.click(dialog.getByRole('button', { name: t.override.fix }));
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: t.override.blockedTitle }),
      ).not.toBeInTheDocument(),
    );
    expect(posts).toHaveLength(1);
  });

  it('US4-6 주소가 실어 온 W/O · 품목 · 수량 · 사유를 채워 연다', async () => {
    const { user, posts } = setup(
      () => created(1),
      `/production/material-issue-requests?wo=${String(WORK_ORDER.workOrderId)}&woNo=${WORK_ORDER.workOrderNo}&item=7401&qty=20&reason=SAMPLE_MIR_R_B`,
    );

    expect(await screen.findByText(t.prefilled)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText(t.lineTable.requestedQtyLabel(1))).toHaveValue('20'),
    );
    await user.click(screen.getByRole('button', { name: t.actions.publish }));
    await confirmPublish(user);

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({
      workOrderId: WORK_ORDER.workOrderId,
      reasonCode: 'SAMPLE_MIR_R_B',
      lines: [{ itemId: 7401, requestedQty: 20, uomId: 7501 }],
    });
    expect(posts[0]).not.toHaveProperty('unsourcedShortageId');
  });

  it('새 규칙 공장인데 라인 부서에 생산 창고가 없으면(빈 배열) 알리고 발행을 막는다', async () => {
    const { user, posts } = setup(() => created(1), undefined, []);

    await pickWorkOrder(user, WORK_ORDER_LABEL);

    expect((await screen.findAllByText(t.sourceWarehouse.none)).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText(t.formFields.warehouse)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.publish })).toBeDisabled();
    expect(posts).toHaveLength(0);
  });

  it('US4-7 경고 창의 품목은 번호가 아니라 코드 · 이름이다(목록에 없으면 상세로 푼다)', async () => {
    const { user } = setup((body) =>
      body.acceptPlannedOverride === true
        ? created(1)
        : conflictWith([
            {
              itemId: 7409,
              sourceWarehouseId: 7211,
              requestedQty: 10,
              freeQty: 0,
              takeFromPlannedQty: 10,
              overridable: true,
              affectedRequests: [],
            },
          ]),
    );
    await readyToPublish(user);
    await user.click(screen.getByRole('button', { name: t.actions.publish }));
    await confirmPublish(user);

    const dialog = within(await screen.findByRole('dialog', { name: t.override.title }));
    /* 품목코드 · 품목명 두 칸으로 나눠 보인다(사용자 지시 2026-11-24). */
    expect(await dialog.findByText('SAMPLE-ITEM-09')).toBeInTheDocument();
    expect(dialog.getByText('합성 품목 자')).toBeInTheDocument();
    expect(dialog.queryByText('7409')).not.toBeInTheDocument();
  });

  it('US4-7 가져갈 예정분이 없으면(가져갈 수량 0, 영향받는 요청 없음) 「남은 수량보다 많습니다」', async () => {
    const { user } = setup(() =>
      conflictWith([
        {
          itemId: 7401,
          sourceWarehouseId: 7211,
          requestedQty: 80,
          freeQty: 50,
          takeFromPlannedQty: 0,
          overridable: true,
          affectedRequests: [],
        },
      ]),
    );
    await readyToPublish(user);
    await user.click(screen.getByRole('button', { name: t.actions.publish }));
    await confirmPublish(user);

    const dialog = within(await screen.findByRole('dialog', { name: t.override.shortTitle }));
    expect(dialog.getByText(t.override.shortBody)).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: t.override.submit })).toBeInTheDocument();
  });

  it('US2-9 재고 있는 생산 창고가 없는 품목이 있으면 「그래도 요청」을 열지 않고, 그 줄을 지우면 다시 발행한다', async () => {
    const { user, posts } = setup((body) =>
      (body.lines as { itemId: number }[]).some((line) => line.itemId === 7403)
        ? conflictWith([
            {
              itemId: 7403,
              requestedQty: 10,
              freeQty: 0,
              takeFromPlannedQty: 0,
              overridable: false,
              noStockedWarehouse: true,
            },
            {
              itemId: 7401,
              sourceWarehouseId: 7211,
              requestedQty: 80,
              freeQty: 50,
              takeFromPlannedQty: 30,
              overridable: true,
              affectedRequests: [
                {
                  issueRequestNo: 'SAMPLE-MIR-0040',
                  workOrderNo: 'SAMPLE-WO-0040',
                  issueWorkDate: '2026-11-11',
                },
              ],
            },
          ])
        : created(1),
    );
    await readyToPublish(user);
    await user.click(screen.getByRole('button', { name: t.actions.publish }));
    await confirmPublish(user);

    const dialog = within(await screen.findByRole('dialog', { name: t.override.noStockedTitle }));
    expect(dialog.getByText(t.override.noStockedRow)).toBeInTheDocument();
    expect(dialog.getByText(t.override.noStockedRemoveBody)).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: t.override.submit })).not.toBeInTheDocument();

    await user.click(dialog.getByRole('button', { name: t.override.fix }));
    /* 셋째 줄(SAMPLE-ITEM-03)이 재고 없는 품목이다 — 지우고 다시 발행한다. */
    await user.click(screen.getByRole('button', { name: t.actions.removeLine(3) }));
    await user.click(screen.getByRole('button', { name: t.actions.publish }));
    await confirmPublish(user);

    await waitFor(() => expect(posts).toHaveLength(2));
    expect((posts[1]?.lines as { itemId: number }[]).map((line) => line.itemId)).not.toContain(
      7402,
    );
    expect(await screen.findByText(t.result.splitTitle(1))).toBeInTheDocument();
  });

  it('US4-7 품목 표에 출발 생산 창고 · 남은 수량을 보이고 넘으면 「+N」(자동은 남은 수량이 큰 창고)', async () => {
    const { user } = setup(() => created(1));
    await readyToPublish(user);

    const table = within(screen.getByRole('table', { name: t.panes.lines }));
    expect(
      table.getByRole('columnheader', { name: t.lineTable.sourceWarehouse }),
    ).toBeInTheDocument();
    expect(await table.findByText('합성 생산창고 A')).toBeInTheDocument();
    expect(table.getByText(t.lineTable.overRemaining('30'))).toBeInTheDocument();
  });

  it('#232 2 출고 예정이 없는 자재도 재고가 있으면 그 창고 · 남은 수량을 보인다(「재고 있는 생산 창고 없음」 아님)', async () => {
    const { user, freeStockQueries } = setup(() => created(1), undefined, [
      PRODUCTION_WAREHOUSES[1]!,
    ]);
    await readyToPublish(user);

    const table = within(screen.getByRole('table', { name: t.panes.lines }));
    expect(await table.findByText('합성 생산창고 B')).toBeInTheDocument();
    expect(table.getByText(t.lineTable.overRemaining('50'))).toBeInTheDocument();
    /* 재고가 정말 없는 나머지 두 자재만 「재고 있는 생산 창고 없음」이다. */
    expect(table.getAllByText(t.lineTable.noStockedWarehouse)).toHaveLength(2);
    /* 남은 수량은 쓸 수 있는 양 조회로 — 생산 창고와 줄의 품목을 실어 묻는다. */
    expect(freeStockQueries.at(-1)?.warehouseIds).toEqual(['7212']);
    expect(freeStockQueries.at(-1)?.itemIds).toContain('7401');
  });

  it('US2-6 생산 창고 공장은 사용자가 고르지 않은 입고지를 보내지 않는다(서버가 라인 생산 현장으로)', async () => {
    const { user, posts } = setup(() => created(1));
    await readyToPublish(user);

    await user.click(screen.getByRole('button', { name: t.actions.publish }));
    await confirmPublish(user);

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).not.toHaveProperty('destinationLocationId');
  });

  it('US4-6 보충 요청으로 연 W/O 의 BOM 을 불러 BOM 안 자재에 「BOM 밖」을 붙이지 않는다', async () => {
    setup(
      () => created(1),
      `/production/material-issue-requests?wo=${String(WORK_ORDER.workOrderId)}&item=7401&qty=20&reason=SAMPLE_MIR_R_B`,
    );

    await waitFor(() =>
      expect(screen.getByLabelText(t.lineTable.requestedQtyLabel(1))).toHaveValue('20'),
    );
    await waitFor(() => expect(screen.queryByText(t.warnings.outsideBom)).not.toBeInTheDocument());
    expect(screen.queryByText(t.warnings.outsideBomTitle)).not.toBeInTheDocument();
  });
});
