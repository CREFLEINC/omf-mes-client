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
import { jsonResponse } from '../../../test/api-harness';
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
    const workOrderMatch = /^\/production\/work-orders\/(\d+)(\/validation|:release)?$/.exec(at);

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
    if (at === '/mdm/production-lines') return jsonResponse(page([LINE]));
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
    if (workOrderMatch !== null) {
      const workOrder = state.workOrders.find(
        (entry) => entry.workOrderId === Number(workOrderMatch[1]),
      );
      if (workOrder === undefined) return jsonResponse({}, { status: 404 });
      if (workOrderMatch[2] === '/validation') {
        return jsonResponse({ passed: workOrder.located, findings: [] });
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
      if (method === 'PUT') {
        workOrder.located = true;
        workOrderPuts.push({
          path: at,
          body: (await request.clone().json()) as Record<string, unknown>,
        });
      }
      return jsonResponse(workOrderBody(workOrder, state), { headers: { ETag: '1' } });
    }
    if (at === '/mdm/items/7101') {
      return jsonResponse({
        item: {
          itemId: 7101,
          itemCode: 'SYN-ITEM',
          itemName: '합성 품목 【 SYN-001 】',
          baseUomId: 8101,
          defaultProductionLotSize: 100,
          ...(state.itemGroupCode === undefined ? {} : { erpItemGroupCode: state.itemGroupCode }),
        },
      });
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

const renderAt = (route: string, state: World, startAtAssign = false) => {
  const server = serve(state);
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: 'always' },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
  const apiClient = createApiClient({ baseUrl: 'http://api.test', fetch: server.fetch });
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

const actionBar = () =>
  screen.getByRole('button', { name: messages.screenPatterns.actionBar.prev });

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
  it('신규 ERP W/O 편성은 기본 BOM·Routing이 준비되어도 BOM·Routing부터 연다', async () => {
    const user = userEvent.setup();
    renderAt(`${WORKLIST}/${ORDER_NO}`, world());
    await currentStep(tp.steps.master);
    await user.click(screen.getByRole('tab', { name: tp.steps.plan }));
    await currentStep(tp.steps.plan);
  });

  it('배포 이력과 과거 작성중 계획이 함께 있어도 계획일 수정으로 돌아갈 수 있다', async () => {
    const user = userEvent.setup();
    renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        plans: [
          { ...CONFIRMED_PLAN, plannedQty: 100 },
          {
            ...CONFIRMED_PLAN,
            productionPlanId: 502,
            planNo: 'PP-DRAFT',
            confirmedAt: undefined,
            planDate: '2000-01-01',
            plannedQty: 200,
          },
        ],
        workOrders: [{ workOrderId: 9001, productionLineId: 31, located: true }],
        released: [9001],
        confirmedPlanQty: 100,
      }),
    );
    await user.click(await screen.findByRole('button', { name: '계획일 확인' }));
    await currentStep(tp.steps.plan);
    await user.click(screen.getByRole('button', { name: '계획일 수정' }));
    expect(
      screen.getByRole('button', {
        name: tp.plan.fieldLabel('PP-DRAFT', tp.plan.columns.planDate),
      }),
    ).toBeEnabled();
  });
  it.each([false, true])(
    '계획일이 지난 작성중/확정 미배포 계획은 4M 진입과 확정을 막는다 (%s)',
    async (confirmed) => {
      renderAt(
        `${WORKLIST}/${ORDER_NO}`,
        world({
          plans: [
            {
              ...CONFIRMED_PLAN,
              planDate: '2000-01-01',
              confirmedAt: confirmed ? CONFIRMED_PLAN.confirmedAt : undefined,
              plannedQty: 300,
            },
          ],
          workOrders: confirmed ? [{ workOrderId: 9001, productionLineId: 31, located: true }] : [],
          confirmedPlanQty: confirmed ? 300 : 0,
        }),
      );
      await currentStep(tp.steps.plan);
      expect(screen.getByRole('tab', { name: /4M 배정/ })).toHaveAttribute('aria-disabled', 'true');
      expect(screen.getByRole('button', { name: tp.plan.confirm })).toBeDisabled();
      expect(screen.getAllByText(/계획일이 지났습니다/).length).toBeGreaterThan(0);
    },
  );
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
        expect(screen.queryByRole('combobox', { name: 'BOM 개정' })).toBeNull();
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
  it('MES 작성중 계획은 다시 열어 확정해도 저장한 비기본 BOM 개정을 유지한다', async () => {
    const user = userEvent.setup();
    const old = { ...(world().boms[0] as Record<string, unknown>), isDefault: false };
    const latest = { ...old, bomId: 12, bomVersion: 2, isDefault: true };
    const state = world({
      isMesInternal: true,
      erpOrderNo: null,
      boms: [old, latest],
      plans: [{ ...DRAFT_PLAN, bomId: 11 }],
    });
    renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    await currentStep(tp.steps.plan);
    await user.click(screen.getByRole('button', { name: tp.plan.confirm }));
    await currentStep(tp.steps.assign);
    expect(state.plans[0]?.bomId).toBe(11);
  });

  it.each([
    { confirmed: true, allowed: true, visible: true },
    { confirmed: true, allowed: false, visible: false },
    { confirmed: false, allowed: true, visible: false },
  ])(
    '편성 수정(확정 취소)은 생산계획 단계의 분배 단추 자리에, 머리에는 더보기만 ($confirmed, $allowed)(사용자 지시 2026-12-03)',
    async ({ confirmed, allowed, visible }) => {
      const user = userEvent.setup();
      renderAt(
        `${WORKLIST}/${ORDER_NO}`,
        world({
          isMesInternal: true,
          erpOrderNo: null,
          canUnconfirmPlans: allowed,
          plans: [confirmed ? CONFIRMED_PLAN : DRAFT_PLAN],
        }),
      );
      const more = await screen.findByRole('button', { name: '더보기' });
      const head = within(more.closest('.process-page-head-actions') as HTMLElement);
      expect(head.queryByRole('button', { name: '편성 수정' })).not.toBeInTheDocument();
      await user.click(await screen.findByRole('tab', { name: tp.steps.plan }));
      await currentStep(tp.steps.plan);
      const tools = within(await screen.findByRole('region', { name: '계획 편성 도구' }));
      if (visible) {
        expect(tools.queryByRole('button', { name: tp.plan.add })).not.toBeInTheDocument();
        expect(tools.queryByRole('button', { name: '자동 분배' })).not.toBeInTheDocument();
        await user.click(await tools.findByRole('button', { name: '편성 수정' }));
        const dialog = await screen.findByRole('dialog', { name: '편성 수정' });
        expect(within(dialog).getByText(/수정하시겠습니까\?/)).toBeVisible();
        await user.click(within(dialog).getByRole('button', { name: '취소' }));
      } else {
        expect(tools.queryByRole('button', { name: '편성 수정' })).not.toBeInTheDocument();
        if (confirmed)
          expect(tools.queryByRole('button', { name: tp.plan.add })).not.toBeInTheDocument();
        else {
          expect(tools.queryByRole('button', { name: tp.plan.add })).not.toBeInTheDocument();
          expect(tools.queryByText('빈 칸을 눌러 추가')).not.toBeInTheDocument();
        }
      }
      expect(screen.queryByRole('button', { name: /^ERP W\/O 연결$/ })).not.toBeInTheDocument();
      await user.click(more);
      expect(head.getByRole('button', { name: /^ERP W\/O 연결$/ })).toBeVisible();
    },
  );

  it('편성 수정이 막히면 서버가 준 까닭 문장과 흐린 단추를 보인다', async () => {
    const user = userEvent.setup();
    renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        isMesInternal: true,
        erpOrderNo: null,
        canUnconfirmPlans: false,
        unconfirmPlansBlock: {
          code: 'RESULT_RECORDED',
          message: '실적이 있는 작업지시가 있어 편성을 수정할 수 없습니다.',
        },
        plans: [CONFIRMED_PLAN],
      }),
    );
    await user.click(await screen.findByRole('tab', { name: tp.steps.plan }));
    await currentStep(tp.steps.plan);
    const tools = within(await screen.findByRole('region', { name: '계획 편성 도구' }));
    expect(
      await tools.findByText('실적이 있는 작업지시가 있어 편성을 수정할 수 없습니다.'),
    ).toBeVisible();
    expect(tools.getByRole('button', { name: '편성 수정' })).toBeDisabled();
  });

  it.each([
    [null, '미연결'],
    ['ERP-701', 'ERP-701'],
  ] as const)(
    '직접 등록한 계획은 내부 번호를 숨기고 ERP 연결 상태 %s를 표시한다',
    async (erpOrderNo, expected) => {
      renderAt(`${WORKLIST}/${ORDER_NO}`, world({ isMesInternal: true, erpOrderNo }));
      const overview = within(await screen.findByRole('region', { name: '생산 오더 정보' }));
      expect(overview.getByText(expected)).toBeVisible();
      expect(overview.queryByText(ORDER_NO)).toBeNull();
    },
  );

  it.each([false, true])(
    '연결 전 마감 실적이 있을 때만 실적 표와 선택 송신을 표시한다 (%s)',
    async (hasReceipt) => {
      const user = userEvent.setup();
      const receipts = hasReceipt
        ? [
            {
              workOrderId: 501,
              workOrderNo: 'WO-501',
              closedAt: '2026-11-30T03:00:00Z',
              status: 'AWAITING_APPROVAL',
            },
          ]
        : [];
      renderAt(
        `${WORKLIST}/${ORDER_NO}`,
        world({ isMesInternal: true, erpOrderNo: 'ERP-701', receipts }),
      );
      await user.click(await screen.findByRole('button', { name: '더보기' }));
      await user.click(screen.getByRole('button', { name: 'ERP W/O 연결 정보' }));
      const dialog = within(await screen.findByRole('dialog', { name: 'ERP W/O 연결 정보' }));
      if (hasReceipt) {
        expect(dialog.getByRole('table', { name: '연결 전 마감 실적' })).toBeVisible();
        await user.click(dialog.getByRole('checkbox', { name: 'WO-501' }));
        expect(dialog.getByRole('button', { name: '선택 실적 송신 요청' })).toBeEnabled();
      } else {
        expect(dialog.queryByText('연결 전 마감 실적')).toBeNull();
        expect(dialog.queryByText('송신할 실적이 없습니다.')).toBeNull();
        expect(dialog.queryByRole('button', { name: '선택 실적 송신 요청' })).toBeNull();
      }
    },
  );

  it('후보 목록 아래 비교표를 유지하고 선택한 ERP W/O의 값만 채운다', async () => {
    const user = userEvent.setup();
    renderAt(`${WORKLIST}/${ORDER_NO}`, world({ isMesInternal: true, erpOrderNo: null }));
    await user.click(await screen.findByRole('button', { name: '더보기' }));
    await user.click(screen.getByRole('button', { name: /^ERP W\/O 연결$/ }));
    const dialog = within(await screen.findByRole('dialog', { name: /^ERP W\/O 연결$/ }));
    expect(dialog.queryByText(ORDER_NO)).toBeNull();
    expect(dialog.getByText('미연결')).toBeVisible();
    const candidates = await dialog.findByRole('table', { name: '연결 가능한 ERP W/O' });
    const comparison = dialog.getByRole('table', { name: '연결 전후 비교' });
    expect(within(comparison).getAllByText('—')).toHaveLength(3);
    expect(dialog.getByRole('button', { name: '연결' })).toBeDisabled();
    await user.click(within(candidates).getByRole('radio', { name: 'ERP-702' }));
    expect(dialog.getAllByRole('table')).toEqual([
      candidates,
      dialog.getByRole('table', { name: '연결 전후 비교' }),
    ]);
    expect(within(comparison).queryByText('—')).toBeNull();
    expect(dialog.getByRole('button', { name: '연결' })).toBeEnabled();
    await user.type(dialog.getByRole('textbox'), '702');
    expect(within(comparison).getAllByText('—')).toHaveLength(3);
    expect(dialog.getByRole('button', { name: '연결' })).toBeDisabled();
  });

  it('부분 확정 계획은 초기 4M 요청이 있어도 전량 미달이면 생산계획에 남는다', async () => {
    renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        plans: [{ ...CONFIRMED_PLAN, plannedQty: 150 }],
        workOrders: [{ workOrderId: 9001, productionLineId: 31, located: true }],
      }),
      true,
    );
    await currentStep(tp.steps.plan);
    expect(screen.getByRole('tab', { name: tp.steps.assign })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('tab', { name: tp.steps.release })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('W/O 가 모두 취소된 확정 계획은 확정 계획량에서 빠져, 생산계획 단계로 열고 남은 수량을 말한다(#246)', async () => {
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
    const chip = await screen.findByText(t.reasons.PLAN_QTY_REMAINING);
    expect(chip.closest('button')).toHaveAccessibleDescription(
      /주문 300.* 중 200.*만 계획되었습니다/,
    );
  });

  it('조치 필요 안내와 수량 줄이 만든 수량과 만들 예정을 나누어 보이고 소멸은 있을 때만 보인다', async () => {
    renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        autoPlan: { status: 'DONE', reasons: [] },
        plans: [{ ...CONFIRMED_PLAN, plannedQty: 300 }],
        workOrders: [{ workOrderId: 9001, productionLineId: 31, located: true }],
        confirmedPlanQty: 250,
        supply: { producedQty: 180, openWorkOrderQty: 70, writtenOffQty: 0 },
        worklistState: 'ACTION_REQUIRED',
        worklistReasons: [{ code: 'PLAN_QTY_REMAINING', workOrderCount: 0 }],
      }),
    );
    await currentStep(tp.steps.plan);
    const chip = await screen.findByText(t.reasons.PLAN_QTY_REMAINING);
    expect(chip.closest('button')).toHaveAccessibleDescription(
      /주문 300.* 중 만든 수량은 180.*, 만들 예정은 70.*입니다\./,
    );
    const valueOf = (label: string) =>
      screen.getByText(label, { selector: 'dt' }).parentElement?.querySelector('strong')
        ?.textContent;
    expect(valueOf('편성 수량')).toBe('250');
    expect(valueOf('만든 수량')).toBe('180');
    expect(valueOf('만들 예정')).toBe('70');
    expect(valueOf('남은 수량')).toBe('50');
    expect(screen.queryByText('소멸', { selector: 'dt' })).toBeNull();
  });

  it('주문보다 많으면 초과 예상으로, 소멸이 있으면 함께 보인다', async () => {
    const user = userEvent.setup();
    renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        autoPlan: { status: 'DONE', reasons: [] },
        plans: [{ ...CONFIRMED_PLAN, plannedQty: 300 }],
        workOrders: [{ workOrderId: 9001, productionLineId: 31, located: true }],
        confirmedPlanQty: 330,
        supply: { producedQty: 200, openWorkOrderQty: 120, writtenOffQty: 10 },
        worklistState: 'ACTION_REQUIRED',
        worklistReasons: [{ code: 'PLAN_QTY_REMAINING', workOrderCount: 0 }],
      }),
    );
    await user.click(await screen.findByRole('tab', { name: tp.steps.plan }));
    await currentStep(tp.steps.plan);
    const valueOf = (label: string) =>
      screen.getByText(label, { selector: 'dt' }).parentElement?.querySelector('strong')
        ?.textContent;
    expect(await screen.findByText('초과 예상', { selector: 'dt' })).toBeVisible();
    expect(valueOf('초과 예상')).toBe('30');
    expect(valueOf('소멸')).toBe('10');
  });

  const partlyReleased = (overrides: Partial<World> = {}) =>
    world({
      autoPlan: { status: 'DONE', reasons: [] },
      plans: [{ ...CONFIRMED_PLAN, plannedQty: 200 }],
      workOrders: [{ workOrderId: 9000, productionLineId: 31, located: true }],
      released: [9000],
      confirmedPlanQty: 200,
      canUnconfirmPlans: false,
      unconfirmPlansBlock: { code: 'STARTED', message: '작업을 시작한 작업지시가 있습니다.' },
      worklistState: 'ACTION_REQUIRED',
      worklistReasons: [{ code: 'PLAN_QTY_REMAINING', workOrderCount: 0 }],
      ...overrides,
    });
  const resultHeading = () => screen.findByRole('heading', { name: '배포 결과', level: 1 });

  it('배포한 작업지시가 있어도 남은 수량이 있으면 계획을 더할 수 있고 배포 결과로 돌아간다', async () => {
    const user = userEvent.setup();
    renderAt(`${WORKLIST}/${ORDER_NO}`, partlyReleased());
    expect(await resultHeading()).toBeVisible();
    await user.click(screen.getByRole('button', { name: '남은 수량 계획' }));
    await currentStep(tp.steps.plan);
    expect(screen.getByRole('button', { name: '자동 분배' })).toBeEnabled();
    expect(screen.queryByText('작업을 시작한 작업지시가 있습니다.')).toBeNull();
    await user.click(screen.getByRole('tab', { name: tp.steps.release }));
    expect(await resultHeading()).toBeVisible();
    await user.click(screen.getByRole('tab', { name: tp.steps.plan }));
    expect(screen.getByRole('button', { name: '자동 분배' })).toBeEnabled();
  });

  it('조치가 필요 없는 주문은 배포한 뒤 생산계획을 조회만 한다', async () => {
    const user = userEvent.setup();
    renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      partlyReleased({ worklistState: 'RELEASED', worklistReasons: [] }),
    );
    expect(await resultHeading()).toBeVisible();
    expect(screen.queryByRole('button', { name: '남은 수량 계획' })).toBeNull();
    await user.click(screen.getByRole('tab', { name: tp.steps.plan }));
    expect(await screen.findByRole('button', { name: '자동 분배' })).toBeDisabled();
    expect(await screen.findByText('작업을 시작한 작업지시가 있습니다.')).toBeVisible();
  });

  it('임시 저장한 추가 계획을 다시 열어 편성을 마치면 확정한 계획은 두고 4M 배정으로 간다', async () => {
    const user = userEvent.setup();
    const server = renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      partlyReleased({
        plans: [
          { ...CONFIRMED_PLAN, plannedQty: 200 },
          {
            ...DRAFT_PLAN,
            productionPlanId: 502,
            planNo: 'PP-502',
            plannedQty: 100,
            planDate: '2099-01-05',
          },
        ],
      }),
    );
    expect(await resultHeading()).toBeVisible();
    await user.click(screen.getByRole('button', { name: '생산계획 편성' }));
    await currentStep(tp.steps.plan);
    const confirm = screen.getByRole('button', { name: tp.plan.confirm });
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);
    await currentStep(tp.steps.assign);
    const planWrites = server.writes.filter((call) => call.path.includes('/production-plans/'));
    expect(planWrites.some((call) => call.path.endsWith('/502:confirm'))).toBe(true);
    expect(planWrites.some((call) => call.path.includes('/501'))).toBe(false);
  });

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
      /편성 수량\s*200 EA.*남은 수량\s*100 EA/,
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
      /편성 수량\s*300 EA.*남은 수량\s*0 EA/,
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

  it('상단 품목코드와 품목명을 분리하고 품목명 안의 표기를 유지한다', async () => {
    const user = userEvent.setup();
    renderAt(`${WORKLIST}/${ORDER_NO}`, world());
    await currentStep(tp.steps.master);
    await user.click(screen.getByRole('tab', { name: tp.steps.plan }));
    await currentStep(tp.steps.plan);
    const summary = document.querySelector('.erp-wo-summary')! as HTMLElement;
    expect(within(summary).getByText(t.list.columns.itemCode, { exact: true })).toBeVisible();
    expect(within(summary).getByText(t.list.columns.itemName, { exact: true })).toBeVisible();
    expect(within(summary).getByText('합성 품목 【 SYN-001 】', { exact: true })).toBeVisible();
    expect(within(summary).getByText('SYN-ITEM', { exact: true })).toBeVisible();
  });
  it('상단은 ERP W/O·품목 식별 정보만 표시하고 수량은 생산계획에 표시한다', async () => {
    const user = userEvent.setup();
    renderAt(`${WORKLIST}/${ORDER_NO}`, world({ itemGroupCode: 'G100' }));
    await currentStep(tp.steps.master);
    await user.click(screen.getByRole('tab', { name: tp.steps.plan }));
    await currentStep(tp.steps.plan);
    const identity = screen.getByRole('region', { name: 'ERP W/O 정보' });
    const item = screen.getByRole('region', { name: '품목 정보' });
    expect(screen.queryByRole('region', { name: '생산 정보' })).toBeNull();
    expect(within(identity).getByText(ORDER_NO, { exact: true })).toBeVisible();
    expect(within(identity).getByText('ERP-701', { exact: true })).toBeVisible();
    expect(within(item).getByText('SYN-ITEM', { exact: true })).toBeVisible();
    expect(within(item).getByText('합성 품목 【 SYN-001 】', { exact: true })).toBeVisible();
    const header = document.querySelector('.process-page-head')! as HTMLElement;
    expect(within(header).queryByText('생산품 입고 창고', { exact: true })).toBeNull();
    expect(screen.getByText('2026-10-31', { exact: true })).toBeVisible();
    expect(document.querySelector('.erp-wo-plan-progress')).toHaveTextContent('300 EA');
  });

  it('ERP 원번호는 제목 번호와 다를 때만 머리에 보인다', async () => {
    renderAt(`${WORKLIST}/${ORDER_NO}`, world({ boms: [], erpOrderNo: 'ERP-701' }));
    await currentStep(tp.steps.master);
    expect(screen.getByText(tp.summary.erpNo)).toBeVisible();
    expect(screen.getByText('ERP-701')).toBeVisible();
  });

  it('품목그룹은 머리에 보이지 않는다', async () => {
    renderAt(`${WORKLIST}/${ORDER_NO}`, world({ boms: [], itemGroupCode: 'G100' }));
    await currentStep(tp.steps.master);
    await within(document.querySelector('.process-page-head') as HTMLElement).findByText(
      '합성 품목',
      { exact: false },
    );
    expect(screen.queryByText('품목그룹')).toBeNull();
    expect(screen.queryByText('G100')).toBeNull();
  });

  it.each([ORDER_NO, '', null])('ERP 원번호가 %j 이면 머리에 보이지 않는다', async (erpOrderNo) => {
    renderAt(`${WORKLIST}/${ORDER_NO}`, world({ boms: [], erpOrderNo }));
    await currentStep(tp.steps.master);
    expect(screen.queryByText(tp.summary.erpNo)).toBeNull();
  });

  it('작성 중 계획이 있으면 생산계획 단계로 열고, 라인 칸은 「계획 번호 라인」 이름을 가진다', async () => {
    renderAt(`${WORKLIST}/${ORDER_NO}`, world({ plans: [{ ...DRAFT_PLAN }] }));
    await currentStep(tp.steps.plan);
    expect(
      screen.getByRole('combobox', { name: tp.plan.fieldLabel('PP-501', tp.plan.columns.line) }),
    ).toBeVisible();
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

  it('재확정한 작업지시만 4M 배정 표에 표시한다', async () => {
    renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        autoPlan: { status: 'DONE', reasons: [] },
        plans: [{ ...CONFIRMED_PLAN }],
        workOrders: [
          { workOrderId: 9001, productionLineId: 31, located: false, cancelled: true },
          { workOrderId: 9002, productionLineId: 31, located: false },
        ],
      }),
    );
    await currentStep(tp.steps.assign);
    const grid = within(await screen.findByRole('region', { name: tp.assign.gridHeading }));
    expect(await grid.findByRole('row', { name: /^SYN-WO-9002 / })).toBeVisible();
    expect(grid.queryByRole('row', { name: /^SYN-WO-9001 / })).toBeNull();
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

  it('4M 배정은 생산 라인에 설정된 설비를 기본으로 고른다 — 여러 대면 설비 코드 순 첫 번째(사용자 결정 2026-12-02)', async () => {
    const user = userEvent.setup();
    const server = renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        autoPlan: { status: 'DONE', reasons: [] },
        plans: [{ ...CONFIRMED_PLAN }],
        workOrders: [{ workOrderId: 9001, productionLineId: 31, located: false }],
        equipmentRequired: true,
        equipments: [
          { equipmentId: 61, equipmentCode: 'EQ-B', equipmentName: 'B호기', productionLineId: 31 },
          { equipmentId: 62, equipmentCode: 'EQ-A', equipmentName: 'A호기', productionLineId: 31 },
        ],
      }),
    );
    await currentStep(tp.steps.assign);
    await screen.findByRole('row', { name: /^SYN-WO-9001 / });
    await waitFor(
      () =>
        expect(
          within(screen.getByRole('row', { name: /^SYN-WO-9001 / })).getByRole('combobox', {
            name: tp.assign.fields.plannedEquipmentId,
          }),
        ).toHaveTextContent('A호기'),
      { timeout: 4000 },
    );
    expect(screen.getByRole('row', { name: /^SYN-WO-9001 / })).toHaveAttribute('data-dirty');
    expect(server.workOrderPuts).toEqual([]);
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

  it('4M 배정에서 줄을 누르면 그 줄이 고른 줄이 되고, 확인 창 없이 다른 줄로 옮긴다', async () => {
    const user = userEvent.setup();
    renderAt(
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
    await waitFor(() => {
      expect(screen.getByRole('button', { name: tp.assign.actions.save })).toBeEnabled();
    });
    await user.click(
      within(screen.getByRole('row', { name: /^SYN-WO-9002 / })).getByRole('rowheader'),
    );
    await waitFor(() =>
      expect(screen.getByRole('row', { name: /^SYN-WO-9002 / })).toHaveAttribute('data-selected'),
    );
    expect(screen.getByRole('row', { name: /^SYN-WO-9001 / })).not.toHaveAttribute('data-selected');
    expect(screen.queryByRole('dialog', { name: messages.common.unsavedLeave.title })).toBeNull();
  });

  it('배포 확인에서 고른 작업지시를 다시 누르면 풀리고, 목록에서 다시 고른다(아래 바에 작업지시 이동 단추 없음)', async () => {
    const user = userEvent.setup();
    renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        autoPlan: { status: 'DONE', reasons: [] },
        plans: [{ ...CONFIRMED_PLAN }],
        workOrders: [
          { workOrderId: 9001, productionLineId: 31, located: true },
          { workOrderId: 9002, productionLineId: 31, located: true },
        ],
      }),
    );
    await currentStep(tp.steps.release);
    await user.click(screen.getByRole('button', { name: 'SYN-WO-9001 배포 상세' }));
    const detail = screen.getByRole('region', { name: '선택 작업지시 배포 상세' });
    expect(within(detail).getByText(tp.release.selectPrompt)).toBeVisible();
    expect(detail).not.toHaveTextContent('SYN-WO-9001');
    expect(screen.queryByRole('group', { name: '배포 작업지시 이동' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'SYN-WO-9001 배포 상세' }));
    expect(detail).toHaveTextContent('SYN-WO-9001');
  });

  it('4M을 저장하면 머리의 상태 칩과 사유 칩을 서버 판정으로 다시 읽는다', async () => {
    const user = userEvent.setup();
    const state = world({
      autoPlan: { status: 'DONE', reasons: [] },
      plans: [{ ...CONFIRMED_PLAN }],
      workOrders: [{ workOrderId: 9001, productionLineId: 31, located: false }],
      worklistState: 'ACTION_REQUIRED',
      worklistReasons: [{ code: 'WORK_ORDER_LOCATION_MISSING', workOrderCount: 1 }],
    });
    renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    await currentStep(tp.steps.assign);
    expect(await screen.findByText(t.reasons.WORK_ORDER_LOCATION_MISSING)).toBeVisible();
    await screen.findByRole('row', { name: /^SYN-WO-9001 / });
    const save = await screen.findByRole('button', { name: tp.assign.actions.save });
    await waitFor(() => {
      expect(save).toBeEnabled();
    });
    state.worklistState = 'RELEASE_PENDING';
    delete state.worklistReasons;
    await user.click(save);

    expect(await screen.findByText(t.status.RELEASE_PENDING)).toBeVisible();
    expect(screen.queryByText(t.reasons.WORK_ORDER_LOCATION_MISSING)).toBeNull();
  });

  it('확정된 계획이 쓰는 Routing 개정이 이제 쓸 수 없어도 BOM·Routing 단계는 그 개정으로 통과한다', async () => {
    renderAt(
      `${WORKLIST}/${ORDER_NO}`,
      world({
        autoPlan: { status: 'DONE', reasons: [] },
        plans: [{ ...CONFIRMED_PLAN }],
        workOrders: [{ workOrderId: 9001, located: false }],
        routingDraft: true,
      }),
    );

    await currentStep(tp.steps.assign);
    expect(screen.queryByText(tp.remaining.select('Routing을'))).toBeNull();
  });

  it('처리 화면을 볼 권한이 없으면 다시 시도 없이 권한과 요청할 곳을 말한다', async () => {
    renderAt(`${WORKLIST}/${ORDER_NO}`, world({ forbidden: '/planning/production-orders' }));

    expect(await screen.findByText(t.access.forbiddenTitle)).toBeVisible();
    expect(screen.getByText(t.access.forbiddenNoMenu)).toBeVisible();
    expect(screen.queryByRole('button', { name: tp.retry })).toBeNull();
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
    expect(screen.queryByRole('button', { name: '다음 작업지시' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'SYN-WO-9002 배포 상세' }));
    const detail = screen.getByRole('region', { name: '선택 작업지시 배포 상세' });
    expect(detail).toHaveTextContent('SYN-WO-9002');
    expect(detail).not.toHaveTextContent('SYN-WO-9001');
    await user.click(screen.getByRole('button', { name: 'SYN-WO-9001 배포 상세' }));
    expect(detail).toHaveTextContent('SYN-WO-9001');
    expect(server.writes).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: tp.release.release }));
    expect(await screen.findByRole('heading', { name: '배포 결과', level: 2 })).toBeVisible();
    expect(screen.queryByRole('button', { name: tp.done.nextOrder })).toBeNull();
    await user.click(screen.getByRole('button', { name: '다음 작업지시' }));
    const details = screen.getAllByRole('region', { name: '선택 작업지시 배포 상세' });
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

  it('배포가 일부 실패하면 결과에서 실패 원인을 확인하고 미배포 건만 재시도한다', async () => {
    const user = userEvent.setup();
    const state = world({
      autoPlan: { status: 'DONE', reasons: [] },
      plans: [{ ...CONFIRMED_PLAN }],
      workOrders: [
        { workOrderId: 9001, productionLineId: 31, located: true },
        { workOrderId: 9002, productionLineId: 31, located: true },
      ],
      rejectRelease: [9002],
    });
    renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    await currentStep(tp.steps.release);

    await user.click(screen.getByRole('button', { name: tp.release.release }));

    expect(await screen.findByRole('heading', { name: '배포 결과', level: 2 })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'SYN-WO-9002 배포 상세' }));
    expect(await screen.findByText('설비 점검이 막았습니다')).toBeVisible();
    expect(state.released).toEqual([9001]);
    state.rejectRelease = [];
    await user.click(screen.getByRole('button', { name: '미배포 작업지시 다시 배포' }));
    await waitFor(() => expect(state.released).toEqual([9001, 9002]));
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
    expect(screen.getByText('배포된 작업지시')).toBeVisible();
    expect(screen.queryByRole('button', { name: '미배포 작업지시 다시 배포' })).toBeNull();
    const user = userEvent.setup();
    expect(screen.getByRole('button', { name: '다음 작업지시' })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /BOM 및 Routing/ }));
    expect(await screen.findByRole('region', { name: tp.master.heading })).toBeVisible();
    expect(screen.queryByRole('button', { name: '다음 작업지시' })).toBeNull();
    expect(screen.queryByRole('button', { name: '이전 작업지시' })).toBeNull();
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
    expect(screen.getByRole('button', { name: '다음 작업지시' })).toBeInTheDocument();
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
    expect(dialog.getByText(/배포한 작업지시도 투입 전이면 함께 취소합니다/)).toBeVisible();
    await user.click(dialog.getByRole('button', { name: '수정' }));

    await currentStep(tp.steps.plan);
    expect(server.writes.map((call) => call.path)).toEqual([
      '/planning/production-orders/701:unconfirm-plans',
    ]);
    expect(screen.queryByRole('heading', { name: '배포 완료 내역' })).toBeNull();
    expect(screen.queryByRole('button', { name: '편성 수정' })).toBeNull();
  });

  it('배포 결과는 취소된 작업지시를 빼고 보이며, 배포 완료 내역은 목록 위 한 줄 카드다', async () => {
    const state = world({
      autoPlan: { status: 'DONE', reasons: [] },
      plans: [{ ...CONFIRMED_PLAN }],
      workOrders: [
        { workOrderId: 9001, productionLineId: 31, located: true },
        { workOrderId: 9002, productionLineId: 31, located: true, cancelled: true },
      ],
      released: [9001],
    });
    renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    const heading = await screen.findByRole('heading', { name: '배포 완료 내역', level: 2 });
    const list = await screen.findByRole('region', { name: '배포 작업지시' });
    expect(within(list).getByRole('button', { name: 'SYN-WO-9001 배포 상세' })).toBeVisible();
    expect(within(list).queryByRole('button', { name: 'SYN-WO-9002 배포 상세' })).toBeNull();
    expect(heading.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('heading', { name: '선택 작업지시 상세' })).toBeNull();
    expect(screen.queryByRole('heading', { name: '배포 및 LOT' })).toBeNull();
    expect(screen.queryByRole('button', { name: '상하 배치' })).toBeNull();
    expect(screen.getByText('배포된 작업지시').nextElementSibling).toHaveTextContent('1건');
    const user = userEvent.setup();
    const detail = screen.getByRole('region', { name: '선택 작업지시 배포 상세' });
    expect(await within(detail).findAllByText('생산품 입고 창고')).not.toHaveLength(0);
    const assign = within(detail).getByRole('button', { name: /4M 배정/ });
    await user.click(assign);
    expect(assign).toHaveAttribute('aria-expanded', 'false');
    expect(assign).not.toHaveTextContent('생산품 입고 창고');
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
    const detail = screen.getByRole('region', { name: '선택 작업지시 배포 상세' });
    const docs = await within(detail).findByRole('table', { name: '자재 출고요청 2건' });
    const first = within(docs).getAllByRole('link');
    expect(first).toHaveLength(2);
    expect(first[0]).toHaveAttribute(
      'href',
      '/production/material-issue-requests?q=SYN-WO-9001&id=90010',
    );
    const list = screen.getByRole('region', { name: '배포 작업지시' });
    await user.click(within(list).getByRole('button', { name: 'SYN-WO-9002 배포 상세' }));
    await waitFor(() =>
      expect(within(detail).getAllByRole('link')[0]).toHaveAttribute(
        'href',
        '/production/material-issue-requests?q=SYN-WO-9002&id=90020',
      ),
    );
  });

  it('작업지시의 연결 문서가 많으면 줄을 접어 둔다', async () => {
    const user = userEvent.setup();
    const state = world({
      autoPlan: { status: 'DONE', reasons: [] },
      plans: [{ ...CONFIRMED_PLAN }],
      workOrders: [{ workOrderId: 9001, productionLineId: 31, located: true }],
      released: [9001],
      issueRequests: 4,
    });
    renderAt(`${WORKLIST}/${ORDER_NO}`, state);
    const detail = await screen.findByRole('region', { name: '선택 작업지시 배포 상세' });
    const row = await within(detail).findByRole('button', { name: /연결 문서/ });
    await waitFor(() => expect(row).toHaveTextContent('자재 출고요청 4건'));
    expect(row).toHaveAttribute('aria-expanded', 'false');
    expect(within(detail).queryAllByText(/^SYN-MIR-\d/)).toHaveLength(0);
    await user.click(row);
    expect(within(detail).getAllByText(/^SYN-MIR-\d/)).toHaveLength(4);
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
    expect(screen.getByRole('button', { name: '미배포 작업지시 다시 배포' })).toBeEnabled();
    expect(server.writes).toEqual([]);
  });

  it('저장하지 않은 계획 변경은 [이전]과 작업함 복귀에서 확인한다', async () => {
    const user = userEvent.setup();
    renderAt(`${WORKLIST}/${ORDER_NO}`, world({ plans: [{ ...DRAFT_PLAN }] }));
    await currentStep(tp.steps.plan);
    const qty = screen.getByRole('textbox', {
      name: tp.plan.fieldLabel('PP-501', tp.plan.columns.plannedQty),
    });
    await user.clear(qty);
    await user.type(qty, '250');

    await user.click(actionBar());
    const stepDialog = await screen.findByRole('dialog', {
      name: messages.common.unsavedLeave.title,
    });
    await user.click(
      within(stepDialog).getByRole('button', { name: messages.common.unsavedLeave.keep }),
    );
    await currentStep(tp.steps.plan);

    await user.click(screen.getByRole('button', { name: tp.back }));
    const leaveDialog = await screen.findByRole('dialog', {
      name: messages.common.unsavedLeave.title,
    });
    await user.click(
      within(leaveDialog).getByRole('button', { name: messages.common.unsavedLeave.confirm }),
    );
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(WORKLIST));
  });

  it('번호의 ERP W/O가 없으면 찾을 수 없다고 알린다', async () => {
    renderAt(`${WORKLIST}/SYN-PO-404`, world());
    expect(await screen.findByText(tp.notFound)).toBeVisible();
  });

  it('옛 생산계획 주소는 productionOrderId로 처리 화면에 넘긴다', async () => {
    renderAt('/production/production-plans?productionOrderId=701', world());
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(`${WORKLIST}/${ORDER_NO}`),
    );
  });

  it('옛 4M 배정 주소는 productionPlanId의 작업지시 목록 처리 화면에 넘긴다', async () => {
    renderAt(
      '/production/work-order-assignments?productionPlanId=501',
      world({ plans: [{ ...CONFIRMED_PLAN }] }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(`${WORKLIST}/${ORDER_NO}`),
    );
  });
});

vi.mock('../../../patterns/plant-time', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../patterns/plant-time')>()),
  plantToday: () => '2026-10-01',
}));
