import { planningDaysResponse } from '../../../test/planning-day-fixture';
import { ToastProvider } from '@crefle/web-ui';
import { createApiClient } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { ApiClientProvider } from '../../../patterns/api-context';
import { jsonResponse, itemTextsResponse } from '../../../test/api-harness';
import { answerBatches } from '../../../test/batch-reads';
import { LegacyAssignmentRedirect, LegacyPlanRedirect } from './legacy-redirects';
import { ProductionOrderProcessScreen, ProcessWorkspace } from './process-screen';
import { toProductionOrderFact } from '../queries';

const t = messages.erpWorkOrderFlow;
const tp = t.process;
const ORDER_NO = 'SYN-PO-701';
const WORKLIST = '/production/production-orders';

const page = (items: unknown[]) => ({ items, page: { page: 1, size: 200, total: items.length } });
const path = (request: Request) => new URL(request.url).pathname;

interface Plan {
  planDate?: string;
  productionPlanId: number;
  planNo: string;
  plannedLineId?: number;
  plannedShiftId?: number;
  plannedQty: number;
  bomId?: number;
  confirmedAt?: string;
  versionNo: number;
}

interface WorkOrder {
  workOrderId: number;
  productionLineId?: number;
  located: boolean;
  cancelled?: boolean;
  equipment?: { id: number; start: string; end: string };
}

interface World {
  autoPlan: { status: string; reasons: string[] } | null;
  issueRequests?: number;
  boms: unknown[];
  plans: Plan[];
  workOrders: WorkOrder[];
  released: number[];
  rejectRelease: number[];
  rejectAssign?: number[];
  rejectConfirm?: boolean;
  receiptWarehouse?: boolean;
  itemTypeCode?: string;
  inProcessWarehouse?: { id: number; code: string; name: string };
  bumpPlanVersion?: boolean;
  worklistState?: string;
  worklistReasons?: { code: string; workOrderCount: number }[];
  confirmedPlanQty?: number;
  supply?: { producedQty: number; openWorkOrderQty: number; writtenOffQty: number };
  itemGroupCode?: string | null;
  erpOrderNo?: string | null;
  receipts?: { workOrderId: number; workOrderNo: string; closedAt: string; status: string }[];
  isMesInternal?: boolean;
  canUnconfirmPlans?: boolean;
  unconfirmPlansBlock?: { code: string; message: string } | null;
  routingDraft?: boolean;
  forbidden?: string;
  equipmentRequired?: boolean;
  moldRequired?: boolean;
  equipments?: {
    equipmentId: number;
    equipmentCode: string;
    equipmentName: string;
    productionLineId: number;
  }[];
  molds?: { moldId: number; moldCode: string; moldName: string }[];
}

const world = (overrides: Partial<World> = {}): World => ({
  autoPlan: { status: 'NEEDS_REVIEW', reasons: [] },
  boms: [
    {
      bomId: 11,
      parentItemId: 7101,
      bomCode: 'SYN-BOM',
      bomVersion: 1,
      statusCode: 'CONFIRMED',
      isDefault: true,
      effectiveFrom: '2026-01-01',
      baseQty: 1,
      baseUomId: 8101,
    },
  ],
  plans: [],
  workOrders: [],
  released: [],
  rejectRelease: [],
  ...overrides,
});

const LINE = {
  productionLineId: 31,
  plantId: 1,
  lineCode: 'SYN-LN',
  lineName: '합성 라인',
  lineTypeCode: 'ASSEMBLY',
  isActive: true,
  defaultFgLocationId: 42,
  defaultScrapLocationId: 43,
};

const orderBody = (state: World) => ({
  productionOrderId: 701,
  productionOrderNo: ORDER_NO,
  isMesInternal: state.isMesInternal,
  canUnconfirmPlans: state.canUnconfirmPlans,
  unconfirmPlansBlock: state.unconfirmPlansBlock ?? null,
  erpOrderNo: state.erpOrderNo === undefined ? 'ERP-701' : state.erpOrderNo,
  plantId: 1,
  itemId: 7101,
  orderQty: 300,
  uomId: 8101,
  dueDate: '2026-10-31',
  statusCode: 'RECEIVED',
  expandedWorkOrderCount: state.workOrders.length,
  plannedWorkOrderCount: state.workOrders.length,
  autoPlan: state.autoPlan,
  ...(state.worklistState === undefined ? {} : { worklistState: state.worklistState }),
  ...(state.worklistReasons === undefined ? {} : { worklistReasons: state.worklistReasons }),
  ...(state.confirmedPlanQty === undefined ? {} : { confirmedPlanQty: state.confirmedPlanQty }),
  ...state.supply,
});

const planBody = (plan: Plan) => ({
  productionOrderId: 701,
  planDate: '2026-10-21',
  uomId: 8101,
  bomId: 11,
  routingId: 21,
  statusCode: plan.confirmedAt === undefined ? 'DRAFT' : 'CONFIRMED',
  ...plan,
});

const workOrderBody = (workOrder: WorkOrder, state: World) => ({
  workOrderId: workOrder.workOrderId,
  workOrderNo: `SYN-WO-${String(workOrder.workOrderId)}`,
  productionPlanId: 501,
  routingOperationId: 1,
  routingOperationName: '조립',
  productionOrderId: 701,
  itemId: 7101,
  orderQty: 300,
  uomId: 8101,
  workOrderTypeCode: 'NORMAL',
  priorityNo: 100,
  statusCode: workOrder.cancelled
    ? 'CANCELLED'
    : state.released.includes(workOrder.workOrderId)
      ? 'RELEASED'
      : 'PLANNED',
  ...(workOrder.productionLineId === undefined
    ? {}
    : { productionLineId: workOrder.productionLineId }),
  ...(state.inProcessWarehouse ? { inProcessWarehouse: state.inProcessWarehouse } : {}),
  ...(workOrder.located ? { defaultFgLocationId: 42, defaultScrapLocationId: 43 } : {}),
  ...(workOrder.equipment === undefined
    ? {}
    : {
        plannedEquipmentId: workOrder.equipment.id,
        plannedStartAt: workOrder.equipment.start,
        plannedEndAt: workOrder.equipment.end,
      }),
  versionNo: 1,
});

interface Call {
  method: string;
  path: string;
  ifMatch: string | null;
}

const serve = (state: World) => {
  const writes: Call[] = [];
  const workOrderPuts: { path: string; body: Record<string, unknown> }[] = [];
  const fetch = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    if (url.pathname === '/planning/working-days:resolve') return planningDaysResponse(request);
    if (url.pathname.endsWith('/material-requirements')) return jsonResponse({ items: [] });
    const at = path(request);
    const method = request.method;
    if (method !== 'GET') {
      writes.push({ method, path: at, ifMatch: request.headers.get('If-Match') });
    }
    const planMatch = /^\/planning\/production-plans\/(\d+)(:confirm)?$/.exec(at);
    const workOrderMatch =
      /^\/production\/work-orders\/(\d+)(\/validation|:release|:cancel)?$/.exec(at);

    if (state.forbidden === at) {
      return jsonResponse(
        { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message: '권한이 없습니다.' }] },
        { status: 403 },
      );
    }
    if (at === '/planning/production-orders/701/erp-link' && method === 'GET') {
      return jsonResponse({ erpOrderNo: state.erpOrderNo ?? null, receipts: state.receipts ?? [] });
    }
    if (at === '/planning/production-orders') {
      if (url.searchParams.has('linkTargetFor')) {
        return jsonResponse(
          page([
            {
              ...orderBody(state),
              productionOrderId: 702,
              productionOrderNo: 'ERP-702',
              erpOrderNo: 'ERP-702',
              orderQty: 500,
            },
          ]),
        );
      }
      const q = url.searchParams.get('q');
      return jsonResponse(page(q === null || ORDER_NO.includes(q) ? [orderBody(state)] : []));
    }
    if (at === '/planning/production-orders/701') return jsonResponse(orderBody(state));
    if (at === '/planning/production-orders/701:unconfirm-plans') {
      for (const plan of state.plans) delete plan.confirmedAt;
      for (const workOrder of state.workOrders) workOrder.cancelled = true;
      state.canUnconfirmPlans = false;
      return jsonResponse({
        planCount: state.plans.length,
        workOrderCount: state.workOrders.length,
      });
    }
    if (at === '/planning/boms') return jsonResponse(page(state.boms));
    if (/^\/planning\/boms\/\d+\/components$/.test(at)) return jsonResponse({ items: [] });
    if (/^\/planning\/boms\/\d+$/.test(at))
      return jsonResponse({
        bom: state.boms.find(
          (bom) => (bom as { bomId: number }).bomId === Number(at.split('/').at(-1)),
        ),
      });
    if (at === '/planning/routings') {
      if (state.routingDraft === true && url.searchParams.get('usableOnly') === 'true') {
        return jsonResponse(page([]));
      }
      return jsonResponse(
        page([
          {
            routingId: 21,
            itemId: 7101,
            routingCode: 'SYN-RT',
            routingVersion: 1,
            statusCode: state.routingDraft === true ? 'DRAFT' : 'ACTIVE',
            isDefault: true,
          },
        ]),
      );
    }
    if (at === '/planning/routings/21')
      return jsonResponse({
        routing: {
          routingCode: 'SYN-RT',
          routingVersion: 1,
          statusCode: 'CONFIRMED',
          isDefault: true,
        },
      });
    if (at === '/planning/routings/21/operations') {
      return jsonResponse(
        page([
          {
            routingOperationId: 1,
            operationSeq: 10,
            operationName: '조립',
            ...(state.equipmentRequired ||
            state.workOrders.some((entry) => entry.equipment !== undefined)
              ? { equipmentRequired: true }
              : {}),
            ...(state.moldRequired ? { moldRequired: true } : {}),
          },
        ]),
      );
    }
    if (at === '/mdm/production-lines') {
      return jsonResponse(
        page([state.receiptWarehouse ? { ...LINE, defaultFgLocationId: null } : LINE]),
      );
    }
    if (at === '/mdm/warehouses' && state.receiptWarehouse) {
      return jsonResponse(
        page([
          {
            warehouseId: 60,
            plantId: 1,
            warehouseCode: 'WH20',
            warehouseName: '합성 생산 창고',
            warehouseTypeCode: 'PRODUCT',
            isActive: true,
            isDefect: false,
            isExternal: false,
          },
        ]),
      );
    }
    if (at === '/mdm/locations' && state.receiptWarehouse) {
      return jsonResponse(
        page([
          {
            locationId: 77,
            warehouseId: 60,
            locationCode: 'WH20',
            locationName: '창고 전체',
            systemRoleCode: 'WAREHOUSE_WHOLE',
            isActive: true,
          },
        ]),
      );
    }
    if (at === '/mdm/equipments' && state.equipments)
      return jsonResponse(
        page(
          state.equipments.map((item) => ({
            ...item,
            plantId: 1,
            equipmentTypeCode: 'MACHINE',
            statusCode: 'IN_SERVICE',
            isActive: true,
          })),
        ),
      );
    if (at === '/mdm/molds' && state.molds) return jsonResponse(page(state.molds));
    if (at === '/mdm/shifts')
      return jsonResponse(
        page([
          {
            shiftId: 41,
            plantId: 1,
            shiftCode: 'D',
            shiftName: '주간',
            startTime: '08:00:00',
            endTime: '20:00:00',
            crossesMidnight: false,
            isActive: true,
          },
        ]),
      );
    if (at === '/planning/production-plans' && method === 'GET') {
      return jsonResponse(page(state.plans.map(planBody)));
    }
    if (planMatch !== null) {
      const plan = state.plans.find((entry) => entry.productionPlanId === Number(planMatch[1]));
      if (plan === undefined) return jsonResponse({}, { status: 404 });
      if (method === 'GET') return jsonResponse(planBody(plan));
      if (state.rejectConfirm === true && planMatch[2] === ':confirm') {
        return jsonResponse(
          {
            errors: [{ scope: 'screen', code: 'REJECTED', message: '계획을 확정할 수 없습니다' }],
          },
          { status: 400 },
        );
      }
      if (state.bumpPlanVersion === true) plan.versionNo += 1;
      if (request.headers.get('If-Match') !== String(plan.versionNo)) {
        return jsonResponse({ conflictCause: 'user', message: '' }, { status: 409 });
      }
      plan.versionNo += 1;
      if (planMatch[2] === ':confirm') {
        plan.confirmedAt = '2026-10-21T09:00:00+09:00';
        state.workOrders.push({ workOrderId: 9001, productionLineId: 31, located: false });
        state.autoPlan = { status: 'DONE', reasons: [] };
      } else if (method === 'PUT') {
        Object.assign(plan, (await request.json()) as Partial<Plan>);
      }
      return jsonResponse(planBody(plan));
    }
    if (at === '/production/work-orders' && method === 'GET') {
      const unreleasedOnly = url.searchParams.get('released') === 'false';
      return jsonResponse(
        page(
          state.workOrders
            .filter((entry) => !unreleasedOnly || !state.released.includes(entry.workOrderId))
            .map((entry) => workOrderBody(entry, state)),
        ),
      );
    }
    if (
      at === '/mdm/code-values' &&
      url.searchParams.get('codeGroupCode') === 'WORK_ORDER_CANCEL_REASON'
    ) {
      return jsonResponse(
        page([
          {
            codeValueId: 1,
            code: 'OTHER',
            codeName: '기타',
            nameKo: '기타',
            isActive: true,
            sortOrder: 1,
          },
        ]),
      );
    }
    if (workOrderMatch !== null) {
      const workOrder = state.workOrders.find(
        (entry) => entry.workOrderId === Number(workOrderMatch[1]),
      );
      if (workOrder === undefined) return jsonResponse({}, { status: 404 });
      if (workOrderMatch[2] === '/validation') {
        return jsonResponse({
          passed: workOrder.located || state.inProcessWarehouse !== undefined,
          findings: [],
        });
      }
      if (workOrderMatch[2] === ':cancel') {
        workOrder.cancelled = true;
        return jsonResponse(workOrderBody(workOrder, state));
      }
      if (workOrderMatch[2] === ':release') {
        if (state.rejectRelease.includes(workOrder.workOrderId)) {
          return jsonResponse(
            { errors: [{ scope: 'screen', code: 'REJECTED', message: '설비 점검이 막았습니다' }] },
            { status: 422 },
          );
        }
        state.released.push(workOrder.workOrderId);
        return jsonResponse(workOrderBody(workOrder, state));
      }
      if (method === 'PUT' && state.rejectAssign?.includes(workOrder.workOrderId)) {
        return jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'plannedMoldId',
                code: 'REJECTED',
                message: '금형을 쓸 수 없습니다',
              },
            ],
          },
          { status: 400, headers: { ETag: 'W/"78-7nGd4iMhXKDfp0RF03i9UXeuJOk"' } },
        );
      }
      if (method === 'PUT') {
        workOrder.located = true;
        workOrderPuts.push({
          path: at,
          body: (await request.clone().json()) as Record<string, unknown>,
        });
      }
      return jsonResponse(workOrderBody(workOrder, state), { headers: { ETag: '1' } });
    }
    if (at === '/mdm/item-texts') {
      return itemTextsResponse(request, () => ({
        itemCode: 'SYN-ITEM',
        itemName: '합성 품목 【 SYN-001 】',
        itemTypeCode: state.itemTypeCode ?? 'FINISHED',
        baseUomId: 8101,
        defaultProductionLotSize: 100,
        ...(state.itemGroupCode === undefined ? {} : { erpItemGroupCode: state.itemGroupCode }),
      }));
    }
    if (at === '/mdm/uoms') {
      return jsonResponse(page([{ uomId: 8101, uomCode: 'EA', uomName: '개', isActive: true }]));
    }
    if (at === '/logistics/material-issue-requests' && state.issueRequests !== undefined) {
      const workOrderId = Number(url.searchParams.get('workOrderId'));
      return jsonResponse(
        page(
          Array.from({ length: state.issueRequests }, (_, index) => ({
            materialIssueRequestId: workOrderId * 10 + index,
            issueRequestNo: `SYN-MIR-${String(index + 1)}`,
            statusCode: 'WAITING',
            issueWorkDate: '2026-12-02',
          })),
        ),
      );
    }
    if (method === 'GET') return jsonResponse(page([]));
    throw new Error(`unexpected request: ${method} ${request.url}`);
  };
  return { fetch, writes, workOrderPuts };
};

const LocationProbe = () => {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

const renderAt = (route: string, state: World, startAtAssign = false, staleTime = 0) => {
  const server = serve(state);
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: 'always', staleTime },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
  const apiClient = createApiClient({
    baseUrl: 'http://api.test',
    fetch: answerBatches(server.fetch),
  });
  const router = createMemoryRouter(
    [
      { path: WORKLIST, element: <LocationProbe /> },
      {
        path: `${WORKLIST}/:productionOrderNo`,
        element: (
          <>
            {startAtAssign ? (
              <ProcessWorkspace
                order={toProductionOrderFact(
                  orderBody(state) as Parameters<typeof toProductionOrderFact>[0],
                )}
                initialStep="assign"
              />
            ) : (
              <ProductionOrderProcessScreen />
            )}
            <LocationProbe />
          </>
        ),
      },
      { path: '/production/production-plans', element: <LegacyPlanRedirect /> },
      { path: '/production/work-order-assignments', element: <LegacyAssignmentRedirect /> },
    ],
    { initialEntries: [route] },
  );
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return server;
};

const currentStep = async (name: string) =>
  waitFor(() => expect(screen.getByRole('tab', { name, selected: true })).toBeInTheDocument());

const DRAFT_PLAN: Plan = {
  productionPlanId: 501,
  planNo: 'PP-501',
  plannedLineId: 31,
  plannedShiftId: 41,
  plannedQty: 300,
  versionNo: 2,
};
const CONFIRMED_PLAN: Plan = { ...DRAFT_PLAN, confirmedAt: '2026-10-20T09:00:00+09:00' };

describe('작업지시 목록 처리 화면(T-W-C)', () => {
  it.each([false, true])(
    'ERP BOM 변경 시 확정=%s 계획은 확정 여부에 따라 개정을 적용한다',
    async (confirmed) => {
      const user = userEvent.setup();
      const old = {
        ...(world().boms[0] as Record<string, unknown>),
        isDefault: false,
        statusCode: 'OBSOLETE',
      };
      const latest = { ...old, bomId: 12, bomVersion: 2, isDefault: true, statusCode: 'CONFIRMED' };
      const state = world({
        boms: [old, latest],
        plans: [{ ...(confirmed ? CONFIRMED_PLAN : DRAFT_PLAN), bomId: 11 }],
      });
      const server = renderAt(`${WORKLIST}/${ORDER_NO}`, state);
      if (confirmed) {
        await currentStep(tp.steps.assign);
        await user.click(screen.getByRole('tab', { name: tp.steps.master }));
        await screen.findByText(/편성 완료 계획 적용 개정/);
        const bomCard = within(await screen.findByRole('region', { name: 'BOM 상세 정보' }));
        expect(await bomCard.findByText('기준 수량', { exact: false })).toBeVisible();
        expect(bomCard.queryByRole('group', { name: 'BOM 개정 요약' })).toBeNull();
      }
      if (!confirmed) {
        await currentStep(tp.steps.plan);
        await user.click(screen.getByRole('button', { name: tp.plan.confirm }));
        await currentStep(tp.steps.assign);
        expect(state.plans[0]?.bomId).toBe(12);
      } else {
        expect(state.plans[0]?.bomId).toBe(11);
        expect(server.writes).toHaveLength(0);
      }
    },
  );

  it('직접 등록한 오더의 편성 중 계획은 쓸 수 없게 된 BOM 대신 기본 BOM으로 저장한다', async () => {
    const user = userEvent.setup();
    const confirmedBom = world().boms[0] as Record<string, unknown>;
    const state = world({
      isMesInternal: true,
      erpOrderNo: null,
      boms: [
        { ...confirmedBom, isDefault: false, statusCode: 'OBSOLETE' },
        { ...confirmedBom, bomId: 12, bomVersion: 2 },
      ],
      plans: [{ ...DRAFT_PLAN, bomId: 11 }],
    });
    renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    await currentStep(tp.steps.plan);
    await user.click(screen.getByRole('button', { name: tp.plan.confirm }));
    await currentStep(tp.steps.assign);
    expect(state.plans[0]?.bomId).toBe(12);
  });

  const partlyReleased = (overrides: Partial<World> = {}) =>
    world({
      autoPlan: { status: 'DONE', reasons: [] },
      plans: [{ ...CONFIRMED_PLAN, plannedQty: 200 }],
      workOrders: [{ workOrderId: 9000, productionLineId: 31, located: true }],
      released: [9000],
      confirmedPlanQty: 200,
      canUnconfirmPlans: false,
      unconfirmPlansBlock: { code: 'STARTED', message: '작업을 시작한 W/O가 있습니다.' },
      worklistState: 'ACTION_REQUIRED',
      worklistReasons: [{ code: 'PLAN_QTY_REMAINING', workOrderCount: 0 }],
      ...overrides,
    });
  const resultHeading = () => screen.findByRole('heading', { name: '배포 결과', level: 1 });

  it('계획 수량 합계와 [수동 분배] 기본 생산량은 W/O 가 모두 취소된 확정 계획을 빼고 센다(#250)', async () => {
    const user = userEvent.setup();
    renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        autoPlan: { status: 'DONE', reasons: [] },
        plans: [
          { ...CONFIRMED_PLAN, plannedQty: 200 },
          { ...CONFIRMED_PLAN, productionPlanId: 502, planNo: 'PP-502', plannedQty: 100 },
        ],
        workOrders: [{ workOrderId: 9001, productionLineId: 31, located: true }],
        confirmedPlanQty: 200,
        worklistState: 'ACTION_REQUIRED',
        worklistReasons: [{ code: 'PLAN_QTY_REMAINING', workOrderCount: 0 }],
      }),
    );
    await currentStep(tp.steps.plan);
    expect(document.querySelector('.erp-wo-plan-total')).toBeNull();
    expect(document.querySelector('.erp-wo-plan-summary')).toHaveTextContent(
      /편성 수량\s*200 EA.*잔량\s*100 EA/,
    );

    await user.click((await screen.findAllByRole('button', { name: /계획 추가$/ }))[0]!);
    const editor = within(screen.getByRole('form', { name: '계획 추가' }));
    expect(editor.getByRole('textbox', { name: /생산량 \(EA\)$/ })).toHaveValue('100');
    expect(document.querySelector('.erp-wo-slot-tip')).toHaveTextContent('남은 100');
    await waitFor(() => expect(editor.getByRole('button', { name: '추가' })).toBeEnabled());
    await user.click(editor.getByRole('button', { name: '추가' }));
    const qty = await screen.findByRole('textbox', {
      name: (name) => name.startsWith('신규 계획') && name.includes(tp.plan.columns.plannedQty),
    });
    expect(qty).toHaveValue('100');
    expect(document.querySelector('.erp-wo-plan-summary')).toHaveTextContent(
      /편성 수량\s*300 EA.*잔량\s*0 EA/,
    );
    await user.clear(qty);
    await user.type(qty, '50');
    expect(document.body).toHaveTextContent(tp.remaining.qtyShort('50'));
  });

  it('기본 BOM 이 없는 품목은 [수동 분배] 줄을 보내지 않고 막힌 까닭을 알린다(#249)', async () => {
    const user = userEvent.setup();
    const state = world({
      boms: [{ ...(world().boms[0] as Record<string, unknown>), isDefault: false }],
      plans: [{ ...CONFIRMED_PLAN, plannedQty: 200 }],
      workOrders: [{ workOrderId: 9001, productionLineId: 31, located: true }],
      confirmedPlanQty: 200,
    });
    const server = renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    await currentStep(tp.steps.plan);

    await user.click((await screen.findAllByRole('button', { name: /계획 추가$/ }))[0]!);
    const editor = screen.getByRole('form', { name: '계획 추가' });
    expect(document.querySelector('.erp-wo-slot-tip')).toHaveTextContent('ERP 기본 BOM 확인 필요');
    expect(within(editor).getByRole('button', { name: '추가' })).toBeDisabled();
    await user.keyboard('{Enter}');
    expect(server.writes).toEqual([]);
    expect(state.plans).toHaveLength(1);
  });

  it('처음 여는 단계는 데이터의 첫 미완료 단계다', async () => {
    renderAt(`${WORKLIST}/${ORDER_NO}`, world({ boms: [] }));
    await currentStep(tp.steps.master);
    expect(document.body).toHaveTextContent(tp.remaining.bomMissing);
  });

  it('달력 판의 빈 칸을 눌러 그 칸에 미저장 계획을 넣고, 목록 보기에서는 수동 분배 창을 쓴다(사용자 결정 2026-12-03 C안)', async () => {
    const user = userEvent.setup();
    const server = renderAt(`${WORKLIST}/${ORDER_NO}`, world());
    await currentStep(tp.steps.master);
    await user.click(screen.getByRole('tab', { name: tp.steps.plan }));
    await currentStep(tp.steps.plan);
    expect(screen.queryByRole('button', { name: '수동 분배' })).toBeNull();
    expect(screen.queryByText('빈 칸을 눌러 추가')).toBeNull();
    await user.click(screen.getByRole('button', { name: tp.plan.workspace.grid }));
    await user.click(screen.getByRole('button', { name: '수동 분배' }));
    expect(
      within(screen.getByRole('dialog', { name: '수동 분배' })).getByRole('combobox', {
        name: '계획을 추가할 ERP W/O',
      }),
    ).toHaveTextContent(ORDER_NO);
    await user.click(screen.getByRole('button', { name: '취소' }));
    await user.click(screen.getByRole('button', { name: tp.plan.workspace.week }));

    await user.click(screen.getByRole('button', { name: '10.02 합성 라인 주간 계획 추가' }));
    expect(screen.getByRole('textbox', { name: '10.02 합성 라인 주간 생산량 (EA)' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('form', { name: '계획 추가' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '10.02 합성 라인 주간 계획 추가' }));
    const editor = screen.getByRole('form', { name: '계획 추가' });
    await waitFor(() => expect(within(editor).getByRole('button', { name: '추가' })).toBeEnabled());
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('form', { name: '계획 추가' })).toBeNull();
    expect(screen.getByRole('region', { name: '선택 계획 편집' })).toHaveTextContent('2026-10-02');
    expect(screen.queryAllByRole('button', { name: /계획 추가$/ })).toHaveLength(0);
    expect(server.writes).toHaveLength(0);
  });
  it('전개 확정은 불러온 판으로 보내고, 확인 창 없이 확정하면 4M 배정 단계로 넘어간다', async () => {
    const user = userEvent.setup();
    const server = renderAt(`${WORKLIST}/${ORDER_NO}`, world({ plans: [{ ...DRAFT_PLAN }] }));
    await currentStep(tp.steps.plan);

    await user.click(screen.getByRole('button', { name: tp.plan.confirm }));
    expect(screen.queryByRole('dialog')).toBeNull();

    await currentStep(tp.steps.assign);
    expect(server.writes).toContainEqual({
      method: 'POST',
      path: '/planning/production-plans/501:confirm',
      ifMatch: '2',
    });
  });

  const openQty = async (user: ReturnType<typeof userEvent.setup>) => {
    await currentStep(tp.steps.plan);
    await user.click(screen.getByRole('button', { name: tp.plan.workspace.grid }));
    return screen.findByRole('textbox', {
      name: (name) => name.includes(tp.plan.columns.plannedQty),
    });
  };

  it('계획 합계가 오더 수량을 넘으면 저장 전에 막고, 수량을 줄이면 바로 확정할 수 있다', async () => {
    const user = userEvent.setup();
    const server = renderAt(`${WORKLIST}/${ORDER_NO}`, world({ plans: [{ ...DRAFT_PLAN }] }));
    const qty = await openQty(user);

    await user.clear(qty);
    await user.type(qty, '350');
    expect(document.body).toHaveTextContent(tp.remaining.qtyOver('50'));
    expect(screen.getByRole('button', { name: tp.plan.confirm })).toBeDisabled();
    expect(screen.getByRole('button', { name: tp.plan.saveDraft })).toBeDisabled();

    await user.clear(qty);
    await user.type(qty, '300');
    expect(server.writes).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: tp.plan.confirm }));
    await currentStep(tp.steps.assign);
  });

  it('저장이 거절된 뒤 계획을 고치면 오류를 지우고 바로 다시 확정할 수 있다', async () => {
    const user = userEvent.setup();
    const state = world({ plans: [{ ...DRAFT_PLAN }], rejectConfirm: true });
    renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    const qty = await openQty(user);

    await user.click(screen.getByRole('button', { name: tp.plan.confirm }));
    expect(await screen.findByText(/계획을 확정할 수 없습니다/)).toBeVisible();
    expect(screen.getByRole('button', { name: tp.plan.confirm })).toBeDisabled();

    state.rejectConfirm = false;
    await user.clear(qty);
    await user.type(qty, '300');
    expect(screen.queryByText(/계획을 확정할 수 없습니다/)).toBeNull();
    await user.click(screen.getByRole('button', { name: tp.plan.confirm }));
    await currentStep(tp.steps.assign);
  });

  it('불러온 뒤 서버 계획이 바뀌면 덮어쓰지 않고 충돌을 알려 다시 불러오게 한다', async () => {
    const user = userEvent.setup();
    const state = world({ plans: [{ ...DRAFT_PLAN }], bumpPlanVersion: true });
    const server = renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    await currentStep(tp.steps.plan);

    await user.click(screen.getByRole('button', { name: tp.plan.confirm }));

    expect(await screen.findByText(messages.conflict.user)).toBeVisible();
    expect(state.plans[0]?.confirmedAt).toBeUndefined();
    expect(server.writes.filter((call) => call.method === 'POST')).toHaveLength(1);
    await currentStep(tp.steps.plan);
  });

  it('4M 배정은 작업지시마다 한 줄인 표이고, [배정 저장]은 고친 줄을 한꺼번에 저장한다', async () => {
    const user = userEvent.setup();
    const server = renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        autoPlan: { status: 'DONE', reasons: [] },
        plans: [{ ...CONFIRMED_PLAN }],
        workOrders: [
          { workOrderId: 9001, productionLineId: 31, located: false },
          { workOrderId: 9002, productionLineId: 31, located: false },
        ],
      }),
    );
    await currentStep(tp.steps.assign);
    const grid = await screen.findByRole('region', { name: tp.assign.gridHeading });
    expect(await within(grid).findByRole('row', { name: /^SYN-WO-9001 / })).toBeVisible();
    expect(within(grid).getByRole('row', { name: /^SYN-WO-9002 / })).toBeVisible();
    expect(screen.queryByRole('region', { name: tp.assign.editorHeading })).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: tp.assign.actions.save })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: tp.assign.actions.save }));

    await waitFor(() =>
      expect(
        server.writes.filter((write) => /\/work-orders\/900[12]$/.test(write.path)).length,
      ).toBe(2),
    );
  });

  it('입고 창고 없이 등록한 오더도 4M 배정에서 공장의 생산 완제품 창고로 채워 저장한다', async () => {
    const user = userEvent.setup();
    const server = renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        receiptWarehouse: true,
        autoPlan: { status: 'DONE', reasons: [] },
        plans: [{ ...CONFIRMED_PLAN }],
        workOrders: [{ workOrderId: 9001, productionLineId: 31, located: false }],
      }),
    );
    await currentStep(tp.steps.assign);
    expect(await screen.findByText('합성 생산 창고')).toBeVisible();

    await user.click(screen.getByRole('button', { name: tp.assign.actions.save }));
    await waitFor(() => expect(server.workOrderPuts).toHaveLength(1));
    expect(server.workOrderPuts[0]?.body).toMatchObject({ defaultFgLocationId: 77 });
  });

  it('재공창고로 가는 반제품은 ERP 입고 창고가 있어도 재공창고를 보이고, 입고 위치 없이 배포 확인으로 넘어간다', async () => {
    renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        receiptWarehouse: true,
        itemTypeCode: 'SEMI_FINISHED',
        inProcessWarehouse: { id: 70, code: 'SYN-WIP', name: '합성 재공창고' },
        autoPlan: { status: 'DONE', reasons: [] },
        plans: [{ ...CONFIRMED_PLAN }],
        workOrders: [{ workOrderId: 9001, productionLineId: 31, located: false }],
      }),
    );
    await currentStep(tp.steps.release);
    expect(await screen.findAllByText('합성 재공창고 (SYN-WIP)')).not.toHaveLength(0);
    expect(screen.queryByText(/합성 생산 창고/)).toBeNull();
  });

  it('재공창고로 가는 반제품은 입고 위치 없이 4M 배정을 저장한다', async () => {
    const user = userEvent.setup();
    const server = renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        inProcessWarehouse: { id: 70, code: 'SYN-WIP', name: '합성 재공창고' },
        autoPlan: { status: 'DONE', reasons: [] },
        plans: [{ ...CONFIRMED_PLAN }],
        workOrders: [{ workOrderId: 9001, productionLineId: 31, located: false }],
        moldRequired: true,
        molds: [{ moldId: 81, moldCode: 'MD-1', moldName: '금형1' }],
      }),
    );
    await currentStep(tp.steps.release);
    await user.click(screen.getByRole('tab', { name: tp.steps.assign }));
    await screen.findByRole('row', { name: /^SYN-WO-9001 / });
    await user.click(screen.getByRole('button', { name: '금형 일괄 적용' }));
    const dialog = await screen.findByRole('dialog', { name: '금형 라인 일괄 적용' });
    await user.click(within(dialog).getByRole('combobox', { name: '적용할 금형' }));
    await user.click(await screen.findByRole('option', { name: '금형1 (MD-1)' }));
    await user.click(within(dialog).getByRole('button', { name: '적용' }));
    await user.click(screen.getByRole('button', { name: tp.assign.actions.save }));

    await waitFor(() => expect(server.workOrderPuts).toHaveLength(1));
    expect(server.workOrderPuts[0]?.body).toMatchObject({
      plannedMoldId: 81,
      defaultFgLocationId: null,
    });
  });

  it('준비 상태를 방금 읽어 캐시가 새것이어도 4M 배정은 버전 값을 받아 저장한다', async () => {
    const user = userEvent.setup();
    const server = renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        autoPlan: { status: 'DONE', reasons: [] },
        plans: [{ ...CONFIRMED_PLAN }],
        workOrders: [{ workOrderId: 9001, productionLineId: 31, located: false }],
      }),
      false,
      30_000,
    );
    await currentStep(tp.steps.assign);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: tp.assign.actions.save })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: tp.assign.actions.save }));

    await waitFor(() =>
      expect(server.writes).toEqual([
        { method: 'PUT', path: '/production/work-orders/9001', ifMatch: '1' },
      ]),
    );
  });

  it('함께 저장한 줄 가운데 거절된 줄은 오류를 남기고, 다시 저장하면 원래 버전 값으로 보낸다', async () => {
    const user = userEvent.setup();
    const state = world({
      autoPlan: { status: 'DONE', reasons: [] },
      plans: [{ ...CONFIRMED_PLAN }],
      workOrders: [
        { workOrderId: 9001, productionLineId: 31, located: false },
        { workOrderId: 9002, productionLineId: 31, located: false },
      ],
      rejectAssign: [9002],
    });
    const server = renderAt(`${WORKLIST}/${ORDER_NO}`, state, false, 30_000);
    const save = () => screen.getByRole('button', { name: tp.assign.actions.save });
    await currentStep(tp.steps.assign);
    await screen.findByRole('row', { name: /^SYN-WO-9002 / });
    await waitFor(() => expect(save()).toBeEnabled());
    await user.click(save());

    await waitFor(() =>
      expect(screen.getByRole('row', { name: /^SYN-WO-9001 / })).not.toHaveAttribute('data-dirty'),
    );
    await screen.findByText(messages.common.saved);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(screen.getByText('금형을 쓸 수 없습니다')).toBeVisible();
    expect(screen.getByRole('row', { name: /^SYN-WO-9002 / })).toHaveAttribute('data-dirty');

    state.rejectAssign = [];
    server.writes.length = 0;
    await user.click(save());
    await waitFor(() =>
      expect(server.writes).toEqual([
        { method: 'PUT', path: '/production/work-orders/9002', ifMatch: '1' },
      ]),
    );
  });

  it('4M 배정에서 줄을 골라도 설비 배정 내역은 펼쳐지지 않고, 설비 시간이 겹치면 저장할 때 막고 알린다', async () => {
    const user = userEvent.setup();
    const server = renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        autoPlan: { status: 'DONE', reasons: [] },
        plans: [{ ...CONFIRMED_PLAN }],
        workOrders: [
          {
            workOrderId: 9001,
            productionLineId: 31,
            located: false,
            equipment: {
              id: 61,
              start: '2026-11-27T08:00:00+07:00',
              end: '2026-11-28T08:00:00+07:00',
            },
          },
          {
            workOrderId: 9002,
            productionLineId: 31,
            located: false,
            equipment: {
              id: 61,
              start: '2026-11-28T07:00:00+07:00',
              end: '2026-11-28T17:20:00+07:00',
            },
          },
        ],
      }),
    );
    await currentStep(tp.steps.assign);
    const grid = await screen.findByRole('region', { name: tp.assign.gridHeading });
    await user.click(
      within(await within(grid).findByRole('row', { name: /^SYN-WO-9001 / })).getByRole(
        'rowheader',
      ),
    );
    await waitFor(() =>
      expect(screen.getByRole('row', { name: /^SYN-WO-9001 / })).toHaveAttribute('data-selected'),
    );
    expect(screen.queryByRole('region', { name: '설비 배정 내역' })).toBeNull();
    expect(within(grid).queryByText(/배정 시간 중복/)).toBeNull();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: tp.assign.actions.save })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: tp.assign.actions.save }));
    expect(await within(grid).findAllByText('배정 시간 중복 1건')).toHaveLength(2);
    expect(server.writes.filter((write) => /\/work-orders\/900[12]$/.test(write.path))).toEqual([]);
  });

  it('금형 일괄 적용은 고른 생산 라인의 금형이 필요한 W/O 에 금형을 넣고 저장은 배정 저장이 한다(사용자 지시 2026-12-02)', async () => {
    const user = userEvent.setup();
    const server = renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        autoPlan: { status: 'DONE', reasons: [] },
        plans: [{ ...CONFIRMED_PLAN }],
        workOrders: [
          { workOrderId: 9001, productionLineId: 31, located: false },
          { workOrderId: 9002, productionLineId: 31, located: false },
        ],
        moldRequired: true,
        molds: [{ moldId: 81, moldCode: 'MD-1', moldName: '금형1' }],
      }),
    );
    await currentStep(tp.steps.assign);
    await screen.findByRole('row', { name: /^SYN-WO-9002 / });
    await user.click(screen.getByRole('button', { name: '금형 일괄 적용' }));
    const dialog = await screen.findByRole('dialog', { name: '금형 라인 일괄 적용' });
    expect(
      within(dialog).getByRole('combobox', { name: '금형을 적용할 생산 라인' }),
    ).toHaveTextContent('합성 라인 (SYN-LN) (W/O 2건)');
    await user.click(within(dialog).getByRole('combobox', { name: '적용할 금형' }));
    await user.click(await screen.findByRole('option', { name: '금형1 (MD-1)' }));
    await user.click(within(dialog).getByRole('button', { name: '적용' }));
    expect(
      await screen.findByText(
        '합성 라인 (SYN-LN) W/O 2건에 금형(금형1 (MD-1))을 적용했습니다. 배정을 저장해 주세요.',
      ),
    ).toBeVisible();
    expect(server.workOrderPuts).toEqual([]);
    await user.click(screen.getByRole('button', { name: tp.assign.actions.save }));
    await waitFor(() => expect(server.workOrderPuts).toHaveLength(2));
    expect(server.workOrderPuts.map((put) => put.body.plannedMoldId)).toEqual([81, 81]);
  });

  it('목록에서 고르면 선택 작업지시 상세가 바뀌고, 배포 결과의 하단 이전·다음은 ERP W/O 이동 없이 상세를 바꾼다', async () => {
    const user = userEvent.setup();
    const state = world({
      autoPlan: { status: 'DONE', reasons: [] },
      plans: [{ ...CONFIRMED_PLAN }],
      workOrders: [
        { workOrderId: 9001, productionLineId: 31, located: true },
        { workOrderId: 9002, productionLineId: 31, located: true },
      ],
    });
    const server = renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    await currentStep(tp.steps.release);
    expect(screen.queryByRole('button', { name: '다음 W/O' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'SYN-WO-9002 배포 상세' }));
    const detail = screen.getByRole('region', { name: '선택 W/O 배포 상세' });
    expect(detail).toHaveTextContent('SYN-WO-9002');
    expect(detail).not.toHaveTextContent('SYN-WO-9001');
    await user.click(screen.getByRole('button', { name: 'SYN-WO-9001 배포 상세' }));
    expect(detail).toHaveTextContent('SYN-WO-9001');
    expect(server.writes).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: tp.release.release }));
    expect(await screen.findByRole('heading', { name: '배포 결과', level: 2 })).toBeVisible();
    expect(screen.queryByRole('button', { name: tp.done.nextOrder })).toBeNull();
    await user.click(screen.getByRole('button', { name: '다음 W/O' }));
    const details = screen.getAllByRole('region', { name: '선택 W/O 배포 상세' });
    for (const region of details) expect(region).toHaveTextContent('SYN-WO-9002');
    expect(state.released).toEqual([9001, 9002]);
  });

  it('배포가 모두 성공하면 완료 화면을 보인다', async () => {
    const user = userEvent.setup();
    const state = world({
      autoPlan: { status: 'DONE', reasons: [] },
      plans: [{ ...CONFIRMED_PLAN }],
      workOrders: [{ workOrderId: 9001, productionLineId: 31, located: true }],
    });
    const server = renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    await currentStep(tp.steps.release);

    await user.click(screen.getByRole('button', { name: tp.release.release }));

    expect(await screen.findByRole('heading', { name: '배포 결과', level: 2 })).toBeVisible();
    expect(screen.getByText('배포 성공')).toBeVisible();
    expect(server.writes).toContainEqual({
      method: 'POST',
      path: '/production/work-orders/9001:release',
      ifMatch: '1',
    });
  });

  it('배포 완료 건을 다시 열면 현재 상태를 조회하고 배포 요청을 보내지 않는다', async () => {
    const state = world({
      autoPlan: { status: 'DONE', reasons: [] },
      plans: [{ ...CONFIRMED_PLAN }],
      workOrders: [{ workOrderId: 9001, productionLineId: 31, located: true }],
      released: [9001],
    });
    const server = renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    expect(await screen.findByRole('heading', { name: '배포 완료 내역' })).toBeVisible();
    expect(screen.getByText('배포된 W/O')).toBeVisible();
    expect(screen.queryByRole('button', { name: '미배포 W/O 다시 배포' })).toBeNull();
    const user = userEvent.setup();
    expect(screen.getByRole('button', { name: '다음 W/O' })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /BOM 및 Routing/ }));
    expect(await screen.findByRole('region', { name: tp.master.heading })).toBeVisible();
    expect(screen.queryByRole('button', { name: '다음 W/O' })).toBeNull();
    expect(screen.queryByRole('button', { name: '이전 W/O' })).toBeNull();
    await user.click(screen.getByRole('tab', { name: /생산계획/ }));
    expect(await screen.findByRole('region', { name: tp.plan.heading })).toBeVisible();
    expect(screen.queryByRole('button', { name: tp.plan.confirm })).toBeNull();
    expect(screen.queryByRole('button', { name: '수동 분배' })).toBeNull();
    expect(screen.queryByRole('button', { name: '편성 수정' })).toBeNull();
    expect(screen.queryByRole('button', { name: /변경 이력/ })).toBeNull();
    await user.click(screen.getByRole('tab', { name: /4M 배정/ }));
    expect(
      await screen.findByRole('heading', {
        name: new RegExp(`^${tp.assign.gridHeading}`),
        level: 2,
      }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: tp.assign.actions.save })).toBeNull();
    expect(screen.getByRole('tab', { name: /4M 배정/ })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: /배포 확인/ }));
    expect(await screen.findByRole('heading', { name: '배포 완료 내역', level: 2 })).toBeVisible();
    expect(screen.getByRole('button', { name: '다음 W/O' })).toBeInTheDocument();
    expect(server.writes).toEqual([]);
  });

  it('배포한 작업지시가 있어도 서버가 허용하면 편성 수정으로 생산계획 단계에 돌아간다', async () => {
    const state = world({
      autoPlan: { status: 'DONE', reasons: [] },
      plans: [{ ...CONFIRMED_PLAN }],
      workOrders: [{ workOrderId: 9001, productionLineId: 31, located: true }],
      released: [9001],
      canUnconfirmPlans: true,
    });
    const server = renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    expect(await screen.findByRole('heading', { name: '배포 완료 내역' })).toBeVisible();
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: /생산계획/ }));
    await user.click(await screen.findByRole('button', { name: '편성 수정' }));
    const dialog = within(await screen.findByRole('dialog', { name: '편성 수정' }));
    expect(dialog.getByText(/배포한 W\/O도 투입 전이면 함께 취소합니다/)).toBeVisible();
    await user.click(dialog.getByRole('button', { name: '수정' }));

    await currentStep(tp.steps.plan);
    expect(server.writes.map((call) => call.path)).toEqual([
      '/planning/production-orders/701:unconfirm-plans',
    ]);
    expect(screen.queryByRole('heading', { name: '배포 완료 내역' })).toBeNull();
    expect(screen.queryByRole('button', { name: '편성 수정' })).toBeNull();
  });

  it('배포 완료 내역은 출고 요청 전체 건수를, 상세는 고른 작업지시의 연결 문서를 보인다', async () => {
    const user = userEvent.setup();
    const state = world({
      autoPlan: { status: 'DONE', reasons: [] },
      plans: [{ ...CONFIRMED_PLAN }],
      workOrders: [
        { workOrderId: 9001, productionLineId: 31, located: true },
        { workOrderId: 9002, productionLineId: 31, located: true },
      ],
      released: [9001, 9002],
      issueRequests: 2,
    });
    renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    await screen.findByRole('heading', { name: '배포 완료 내역', level: 2 });
    await waitFor(() =>
      expect(
        screen.getByText('자재 출고요청', { selector: 'dt' }).nextElementSibling,
      ).toHaveTextContent('4건'),
    );
    const detail = screen.getByRole('region', { name: '선택 W/O 배포 상세' });
    const docs = await within(detail).findByRole('table', { name: '자재 출고요청 2건' });
    const first = within(docs).getAllByRole('link');
    expect(first).toHaveLength(2);
    expect(first[0]).toHaveAttribute(
      'href',
      '/production/material-issue-requests?q=SYN-WO-9001&id=90010',
    );
    const list = screen.getByRole('region', { name: '배포 W/O' });
    await user.click(within(list).getByRole('button', { name: 'SYN-WO-9002 배포 상세' }));
    await waitFor(() =>
      expect(within(detail).getAllByRole('link')[0]).toHaveAttribute(
        'href',
        '/production/material-issue-requests?q=SYN-WO-9002&id=90020',
      ),
    );
  });

  it('작업지시를 취소하면 남은 작업지시의 상세를 저절로 띄우지 않고, 고르면 다시 보인다(#538)', async () => {
    const user = userEvent.setup();
    const state = world({
      autoPlan: { status: 'DONE', reasons: [] },
      plans: [{ ...CONFIRMED_PLAN }],
      workOrders: [
        { workOrderId: 9001, productionLineId: 31, located: true },
        { workOrderId: 9002, productionLineId: 31, located: true },
      ],
      released: [9001, 9002],
    });
    renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    const detail = await screen.findByRole('region', { name: '선택 W/O 배포 상세' });
    await user.click(within(detail).getByRole('button', { name: 'W/O 취소' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'W/O 취소' }));
    await user.click(dialog.getByRole('combobox', { name: '취소 사유' }));
    await user.click(await screen.findByRole('option', { name: '기타' }));
    await user.click(dialog.getByRole('button', { name: 'W/O 취소' }));

    const list = screen.getByRole('region', { name: '배포 W/O' });
    await waitFor(() =>
      expect(within(list).queryByRole('button', { name: 'SYN-WO-9001 배포 상세' })).toBeNull(),
    );
    expect(within(detail).getByText('W/O를 선택해 주세요.')).toBeVisible();
    expect(within(detail).queryByRole('button', { name: 'W/O 취소' })).toBeNull();

    await user.click(within(list).getByRole('button', { name: 'SYN-WO-9002 배포 상세' }));
    expect(within(detail).getByText('SYN-WO-9002')).toBeVisible();
  });

  it('마지막 작업지시를 취소하면 빈 배포 결과 대신 생산계획 단계로 돌아간다(#538)', async () => {
    const user = userEvent.setup();
    const state = world({
      autoPlan: { status: 'DONE', reasons: [] },
      plans: [{ ...CONFIRMED_PLAN }],
      workOrders: [{ workOrderId: 9001, productionLineId: 31, located: true }],
      released: [9001],
    });
    renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    const detail = await screen.findByRole('region', { name: '선택 W/O 배포 상세' });
    await user.click(within(detail).getByRole('button', { name: 'W/O 취소' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'W/O 취소' }));
    await user.click(dialog.getByRole('combobox', { name: '취소 사유' }));
    await user.click(await screen.findByRole('option', { name: '기타' }));
    await user.click(dialog.getByRole('button', { name: 'W/O 취소' }));

    await currentStep(tp.steps.plan);
    expect(screen.queryByRole('heading', { name: '배포 완료 내역' })).toBeNull();
    expect(screen.queryByText('배포할 W/O가 없습니다.')).toBeNull();
  });

  it('일부 배포된 건을 다시 열면 미배포 작업지시를 구분한다', async () => {
    const state = world({
      autoPlan: { status: 'DONE', reasons: [] },
      plans: [{ ...CONFIRMED_PLAN }],
      workOrders: [
        { workOrderId: 9001, productionLineId: 31, located: true },
        { workOrderId: 9002, productionLineId: 31, located: true },
      ],
      released: [9001],
    });
    const server = renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    expect(await screen.findByRole('heading', { name: '배포 완료 내역' })).toBeVisible();
    expect(screen.getByText('일부 완료')).toBeVisible();
    expect(screen.getByRole('button', { name: '미배포 W/O 다시 배포' })).toBeEnabled();
    expect(server.writes).toEqual([]);
  });
});

vi.mock('../../../patterns/plant-time', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../patterns/plant-time')>()),
  plantToday: () => '2026-10-01',
}));
