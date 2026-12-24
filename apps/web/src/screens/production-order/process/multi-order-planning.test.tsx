import { planningDaysResponse } from '../../../test/planning-day-fixture';
import { ToastProvider } from '@crefle/web-ui';
import { createApiClient } from '@omf-mes/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ApiClientProvider } from '../../../patterns/api-context';
import { jsonResponse } from '../../../test/api-harness';
import { MultiOrderPlanning } from './multi-order-planning';

const fixtures = vi.hoisted(() => {
  const orders = Object.fromEntries(
    [
      ['A', 101, 120],
      ['B', 102, 80],
    ].map(([no, id, qty]) => [
      String(no),
      {
        productionOrderNo: no,
        productionOrderId: id,
        plantId: 1,
        itemId: 1,
        uomId: 1,
        orderQty: qty,
        confirmedPlanQty: 0,
        erpOrderNo: null,
        dueDate: '2026-11-30',
        erpStorageLocationCode: 'SYN-WH',
        erpStorageWarehouse: { id: 41, code: 'SYN-WH', name: '합성 입고 창고' },
      },
    ]),
  );
  const boms = {
    data: {
      items: [
        {
          bomId: 11,
          bomCode: 'BOM',
          bomVersion: 1,
          statusCode: 'CONFIRMED',
          isDefault: true,
          effectiveFrom: '2026-01-01',
        },
      ],
    },
    isPending: false,
    isError: false,
    refetch: () => {},
  };
  const routings = {
    data: {
      items: [
        {
          routingId: 21,
          routingCode: 'R1',
          routingVersion: 1,
          statusCode: 'CONFIRMED',
          isDefault: true,
        },
      ],
    },
    isPending: false,
    isError: false,
    refetch: () => {},
  };
  const lines = {
    data: { items: [{ productionLineId: 31, lineCode: 'L1', lineName: '라인 1', isActive: true }] },
    isPending: false,
    isError: false,
  };
  const units = { entries: [{ value: '1', label: 'EA' }] };
  const items = new Map([
    [1, { itemCode: 'ITEM1', itemName: '시험 품목', erpItemGroupCode: 'SYN-GROUP' }],
  ]);
  return { orders, boms, routings, lines, units, items, readinessReady: true, allWorkOrders: [] };
});
vi.mock('../worklist-queries', () => ({
  useProductionOrderByNumber: (no: string) => ({
    data: fixtures.orders[no],
    isPending: false,
    isError: false,
  }),
}));
vi.mock('../../production-plan/reference-queries', () => ({
  useBomReferenceQuery: () => fixtures.boms,
  useRoutingReferenceQuery: () => fixtures.routings,
  useProductionLineReferenceQuery: () => fixtures.lines,
}));
vi.mock('../reference-lookups', () => ({ useUomReferenceLookup: () => fixtures.units }));
vi.mock('../item-lookups', () => ({
  useItemCodeNames: () => fixtures.items,
  useItemDefaultLotSize: () => null,
  useProductionOrderItemNames: () => ({ items: [] }),
}));
vi.mock('./queries', () => ({
  useAllOrderWorkOrders: () => ({ data: fixtures.allWorkOrders, isPending: false, isError: false }),
  useUnreleasedWorkOrders: () => ({ data: [{ workOrderId: 1 }], isPending: false }),
  useWorkOrderReadiness: () => [{ workOrderId: 1, ready: fixtures.readinessReady }],
}));
vi.mock('./process-screen', () => ({
  ProcessWorkspace: ({ initialStep }: { initialStep: string }) => <p>실행 단계 {initialStep}</p>,
}));

const mount = (initialPlans: Record<string, unknown>[] = []) => {
  const plans: Record<string, unknown>[] = [...initialPlans];
  for (const order of Object.values(fixtures.orders))
    order.confirmedPlanQty = plans
      .filter(
        (p) => p.productionOrderId === order.productionOrderId && p.statusCode === 'CONFIRMED',
      )
      .reduce((sum, p) => sum + Number(p.plannedQty), 0);
  const writes: { method: string; owner?: number; match: string | null }[] = [];
  const state = { rejectB: false };
  const fetch = async (request: Request) => {
    const url = new URL(request.url);
    if (url.pathname === '/planning/working-days:resolve') return planningDaysResponse(request);
    const page = (items: unknown[]) =>
      jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
    if (url.pathname.endsWith('/components')) return jsonResponse({ items: [] });
    if (url.pathname === '/mdm/shifts')
      return page([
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
      ]);
    if (/\/boms\/\d+$/.test(url.pathname))
      return jsonResponse({ bom: { ...fixtures.boms.data.items[0], baseQty: 1, baseUomId: 1 } });
    if (/\/routings\/\d+$/.test(url.pathname))
      return jsonResponse({
        routing: { routingCode: 'R1', routingVersion: 1, statusCode: 'CONFIRMED', isDefault: true },
      });
    if (url.pathname.endsWith('/operations'))
      return jsonResponse({
        items: [{ routingOperationId: 1, operationSeq: 10, operationName: '사출' }],
      });
    if (request.method === 'GET')
      return page(
        plans.filter(
          (row) => row.productionOrderId === Number(url.searchParams.get('productionOrderId')),
        ),
      );
    const match = /\/(\d+)(:confirm)?$/.exec(url.pathname);
    const body =
      request.method === 'POST' && !match
        ? ((await request.json()) as Record<string, unknown>)
        : {};
    writes.push({
      method: request.method,
      owner: body.productionOrderId as number | undefined,
      match: request.headers.get('If-Match'),
    });
    if (body.productionOrderId === 102 && state.rejectB)
      return jsonResponse(
        {
          errors: [
            {
              scope: 'field',
              field: 'plannedQty',
              code: 'INVALID',
              message: '수량을 다시 확인하세요.',
            },
          ],
        },
        { status: 422 },
      );
    if (!match) {
      const plan = {
        ...body,
        productionPlanId: 501 + plans.length,
        planNo: `PP-${501 + plans.length}`,
        versionNo: 1,
        statusCode: 'DRAFT',
        confirmedAt: null,
      };
      plans.push(plan);
      return jsonResponse(plan);
    }
    const row = plans.find((row) => row.productionPlanId === Number(match[1]));
    if (!row) return jsonResponse({}, { status: 404 });
    if (request.headers.get('If-Match') !== String(row.versionNo))
      return jsonResponse({ conflictCause: 'user', message: '' }, { status: 409 });
    row.versionNo = Number(row.versionNo) + 1;
    if (match[2]) {
      row.confirmedAt = '2026-11-03T00:00:00Z';
      row.statusCode = 'CONFIRMED';
      const order = Object.values(fixtures.orders).find(
        (o) => o.productionOrderId === row.productionOrderId,
      );
      if (order)
        order.confirmedPlanQty = plans
          .filter(
            (p) => p.productionOrderId === row.productionOrderId && p.statusCode === 'CONFIRMED',
          )
          .reduce((sum, p) => sum + Number(p.plannedQty), 0);
    } else Object.assign(row, await request.json());
    return jsonResponse(row);
  };
  const client = createApiClient({ baseUrl: 'http://api.test', fetch });
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: 'always' },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
  const router = createMemoryRouter([
    { path: '/', element: <MultiOrderPlanning orderNumbers={['A', 'B']} /> },
  ]);
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={client}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return { plans, writes, state };
};
const distribute = async (targets: Record<string, string> = {}) => {
  const user = userEvent.setup();
  await waitFor(() => expect(screen.getByRole('button', { name: '다음: 생산계획' })).toBeEnabled());
  await user.click(screen.getByRole('button', { name: '다음: 생산계획' }));
  expect(screen.getByRole('button', { name: '달력' })).toHaveAttribute('aria-pressed', 'true');
  if (Object.keys(targets).length) await user.click(screen.getByRole('button', { name: '목록' }));
  if (Object.keys(targets).length) await user.click(screen.getByText('ERP W/O별 편성 수량 설정'));
  for (const [order, qty] of Object.entries(targets)) {
    const input = screen.getByRole('spinbutton', { name: `${order} 이번 계획 수량` });
    await user.clear(input);
    await user.type(input, qty);
  }
  await user.click(screen.getByRole('button', { name: '달력' }));
  await user.click(screen.getByRole('button', { name: '자동 분배' }));
  const conditionButtons = within(screen.getByRole('table', { name: 'ERP W/O별 분배 수량' }))
    .getAllByRole('row')
    .slice(1)
    .filter(
      (row) =>
        targets[row.querySelector('.erp-wo-distribution-owner-number')?.textContent ?? ''] !== '0',
    );
  const pickPeriod = async (n: number, from: string, to: string) => {
    await user.click(screen.getByRole('button', { name: `조건 ${n} 분배 기간` }));
    for (const date of [from, to]) {
      while (!screen.queryByRole('button', { name: date }))
        await user.click(screen.getByRole('button', { name: '다음 달' }));
      await user.click(screen.getByRole('button', { name: date }));
    }
  };
  const nextDay = (date: string, days: number) => {
    const next = new Date(`${date}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + days);
    return next.toISOString().slice(0, 10);
  };
  for (const [index, button] of conditionButtons.entries()) {
    await user.click(button);
    const n = index + 1;
    await user.click(screen.getByRole('combobox', { name: `조건 ${n} 생산 라인 선택` }));
    await user.click(await screen.findByRole('option', { name: /^라인 1/ }));
    const shown = screen
      .getByRole('button', { name: `조건 ${n} 분배 기간` })
      .textContent!.slice(0, 8);
    const first = `20${shown.slice(0, 2)}-${shown.slice(3, 5)}-${shown.slice(6, 8)}`;
    if (index === 0) await pickPeriod(n, first, first);
    else await pickPeriod(n, nextDay(first, 1), nextDay(first, 2));
  }
  await waitFor(() => expect(screen.getByRole('button', { name: '분배안 적용' })).toBeEnabled());
  expect(screen.queryByRole('button', { name: '계획 저장' })).toBeNull();
  await user.click(screen.getByRole('button', { name: '분배안 적용' }));

  return user;
};
describe('복수 ERP W/O 편성 저장 연결', () => {
  it('복수 상단은 선택 건수만 표시하고 두 보기에서 편성 도구와 팝업 조건을 유지한다', async () => {
    const { writes } = mount();
    const user = userEvent.setup();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '다음: 생산계획' })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: '다음: 생산계획' }));
    const header = document.querySelector('.erp-wo-multi-header')! as HTMLElement;
    expect(within(header).getByText('선택 ERP W/O')).toBeVisible();
    expect(within(header).queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('button', { name: '수동 분배' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: '목록' }));
    expect(screen.getByRole('button', { name: '수동 분배' })).toBeVisible();
    expect(screen.getByRole('button', { name: '자동 분배' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: '자동 분배' }));
    expect(
      within(screen.getByRole('table', { name: 'ERP W/O별 분배 수량' })).getAllByRole('row'),
    ).toHaveLength(3);
    const quantity = screen.getByRole('textbox', { name: '조건 1 수량' });
    await user.clear(quantity);
    await user.type(quantity, '20');
    await user.click(
      within(screen.getByRole('dialog', { name: '자동 분배' })).getByRole('button', {
        name: '닫기',
      }),
    );
    await user.click(screen.getByRole('button', { name: '달력' }));
    await user.click(screen.getByRole('button', { name: '자동 분배' }));
    expect(screen.getByRole('textbox', { name: '조건 1 수량' })).toHaveValue('20');
    expect(screen.getAllByRole('button', { name: '수동 분배' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: '자동 분배' })).toHaveLength(1);
    expect(writes).toHaveLength(0);
  });
  it('분배한 계획을 ERP W/O별 저장하고 If-Match로 확정한 뒤 실행 단계로 이동한다', async () => {
    const server = mount();
    const user = await distribute();
    expect(screen.queryByRole('dialog', { name: '자동 분배' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '계획 저장' }));
    await waitFor(() => expect(server.plans).toHaveLength(3));
    expect(
      server.plans
        .filter((p) => p.productionOrderId === 101)
        .reduce((sum, p) => sum + Number(p.plannedQty), 0),
    ).toBe(120);
    expect(
      server.plans
        .filter((p) => p.productionOrderId === 102)
        .reduce((sum, p) => sum + Number(p.plannedQty), 0),
    ).toBe(80);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '계획 확정 후 4M 배정' })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: '계획 확정 후 4M 배정' }));
    expect(await screen.findByText('실행 단계 assign')).toBeVisible();
    const executionList = screen.getByRole('complementary', { name: 'ERP W/O 목록' });
    expect(within(within(executionList).getByRole('table')).getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByRole('combobox', { name: '처리할 ERP W/O' })).toBeNull();
    await user.click(within(executionList).getByRole('button', { name: /^B/ }));
    expect(
      within(screen.getByRole('region', { name: '선택 ERP W/O 상세' })).getByText('B', {
        exact: true,
      }),
    ).toBeVisible();
    await user.click(screen.getByRole('tab', { name: '4. 배포 확인' }));
    expect(await screen.findByText('실행 단계 release')).toBeVisible();
    expect(
      within(screen.getByRole('complementary', { name: 'ERP W/O 목록' })).getByRole('button', {
        name: /^B/,
      }),
    ).toHaveAttribute('aria-current', 'true');

    expect(server.writes.filter((w) => w.match !== null).map((w) => w.match)).toEqual([
      '1',
      '1',
      '1',
    ]);
    await user.click(screen.getByRole('tab', { name: '2. 생산계획' }));
    expect(await screen.findByRole('button', { name: '4M 배정으로' })).toBeVisible();
    expect(screen.queryByRole('button', { name: '계획 확정 후 4M 배정' })).toBeNull();
    expect(screen.queryByRole('button', { name: /주간 편성에서 확인/ })).toBeNull();
  });
});

vi.mock('../../../patterns/plant-time', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../patterns/plant-time')>()),
  plantToday: () => '2026-10-01',
}));
