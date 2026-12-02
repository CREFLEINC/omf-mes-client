import { planningDaysResponse } from '../../../test/planning-day-fixture';
import { ToastProvider } from '@crefle/web-ui';
import { createApiClient } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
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
    /* 공장 1 의 교대 — 계획은 라인을 고르면 교대도 고른다(사용자 결정 2026-12-02). */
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
  expect(screen.getByRole('button', { name: '주간 편성' })).toHaveAttribute('aria-pressed', 'true');
  if (Object.keys(targets).length)
    await user.click(screen.getByRole('button', { name: '계획 목록' }));
  if (Object.keys(targets).length) await user.click(screen.getByText('ERP W/O별 편성 수량 설정'));
  for (const [order, qty] of Object.entries(targets)) {
    const input = screen.getByRole('spinbutton', { name: `${order} 이번 계획 수량` });
    await user.clear(input);
    await user.type(input, qty);
  }
  await user.click(screen.getByRole('button', { name: '주간 편성' }));
  await user.click(screen.getByRole('button', { name: '자동 분배' }));
  const conditionButtons = within(screen.getByRole('table', { name: 'ERP W/O별 분배 수량' }))
    .getAllByRole('row')
    .slice(1)
    .filter(
      (row) =>
        targets[row.querySelector('.erp-wo-distribution-owner-number')?.textContent ?? ''] !== '0',
    );
  /* 한 라인의 하루에는 계획 하나 — A 는 첫날 하루, B 는 둘째 · 셋째 날로 기간을 나눈다. */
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
    /* 분배 기간 단추는 YY.MM.DD 로 보인다(사용자 지시 2026-12-02) — 달력 날짜 단추 이름(yyyy-MM-dd)으로 바꾼다. */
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
    await user.click(screen.getByRole('button', { name: '계획 목록' }));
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
    await user.click(screen.getByRole('button', { name: '주간 편성' }));
    await user.click(screen.getByRole('button', { name: '자동 분배' }));
    expect(screen.getByRole('textbox', { name: '조건 1 수량' })).toHaveValue('20');
    expect(screen.getAllByRole('button', { name: '수동 분배' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: '자동 분배' })).toHaveLength(1);
    expect(writes).toHaveLength(0);
  });

  it('복수 목록과 선택 상세에서 품목코드·품목명을 구분하며 괄호 표기를 보존한다', async () => {
    const original = fixtures.items.get(1)!;
    fixtures.items.set(1, { ...original, itemName: '시험 품목 【 TEST-100 】' });
    try {
      mount();
      const list = await screen.findByRole('complementary', { name: 'ERP W/O 목록' });
      await waitFor(() =>
        expect(within(within(list).getByRole('table')).getAllByRole('button')).toHaveLength(2),
      );
      const first = within(within(list).getByRole('table')).getAllByRole('button')[0]!;
      expect(within(list).queryByRole('columnheader', { name: '품목 코드' })).toBeNull();
      const detail = screen.getByRole('region', { name: '선택 ERP W/O 상세' });
      expect(within(detail).getByText('시험 품목 【 TEST-100 】', { exact: true })).toBeVisible();
      const user = userEvent.setup();
      await user.click(
        within(screen.getByRole('group', { name: 'ERP W/O 목록과 상세 배치' })).getByRole(
          'button',
          {
            name: '상하 배치',
          },
        ),
      );
      expect(within(list).getByRole('columnheader', { name: '품목 코드' })).toBeVisible();
      const row = within(within(list).getByRole('table')).getAllByRole('button')[0]!.closest('tr')!;
      expect(within(row).getByText('ITEM1', { exact: true })).toBeVisible();
      expect(within(row).getByText('시험 품목 【 TEST-100 】', { exact: true })).toBeVisible();
      expect(screen.queryByRole('region', { name: '현재 ERP W/O 정보' })).toBeNull();
      await user.click(
        within(screen.getByRole('group', { name: 'ERP W/O 목록과 상세 배치' })).getByRole(
          'button',
          {
            name: '좌우 배치',
          },
        ),
      );
      expect(within(detail).getByText('시험 품목 【 TEST-100 】', { exact: true })).toBeVisible();
    } finally {
      fixtures.items.set(1, original);
    }
  });
  it('전량 확정되어도 선택 ERP W/O의 4M이 미완료면 배포 확인 탭을 막는다', async () => {
    fixtures.readinessReady = false;
    try {
      mount(
        [101, 102].map((owner, index) => ({
          productionPlanId: 501 + index,
          productionOrderId: owner,
          plannedQty: index === 0 ? 120 : 80,
          planDate: '2026-11-02',
          plannedLineId: 31,
          bomId: 11,
          routingId: 21,
          statusCode: 'CONFIRMED',
          confirmedAt: '2026-11-01T00:00:00Z',
          versionNo: 1,
        })),
      );
      const user = userEvent.setup();
      await waitFor(() =>
        expect(screen.getByRole('tab', { name: '3. 4M 배정' })).not.toHaveAttribute(
          'aria-disabled',
          'true',
        ),
      );
      expect(screen.getByRole('tab', { name: '4. 배포 확인' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      await user.click(screen.getByRole('tab', { name: '3. 4M 배정' }));
      expect(screen.getByText('실행 단계 assign')).toBeVisible();
    } finally {
      fixtures.readinessReady = true;
    }
  });
  it('왼쪽 ERP W/O를 선택하면 오른쪽에 해당 상세만 표시한다', async () => {
    mount();
    const list = await screen.findByRole('complementary', { name: 'ERP W/O 목록' });
    await waitFor(() =>
      expect(within(within(list).getByRole('table')).getAllByRole('button')).toHaveLength(2),
    );
    const buttons = within(within(list).getByRole('table')).getAllByRole('button');
    await userEvent.setup().click(buttons[1]!);
    expect(buttons[1]).toHaveAttribute('aria-current', 'true');
    const detail = screen.getByRole('region', { name: '선택 ERP W/O 상세' });
    expect(within(detail).getByText('B', { exact: true })).toBeVisible();
    expect(within(detail).queryByText('A', { exact: true })).toBeNull();
    expect(within(detail).getByRole('region', { name: 'BOM 상세 정보' })).toBeVisible();
    expect(within(detail).getByRole('region', { name: 'Routing 상세 정보' })).toBeVisible();
    expect(screen.queryByRole('dialog', { name: '미저장 변경사항' })).toBeNull();
  });
  it('BOM·Routing 점검에서 고른 ERP W/O를 다시 누르면 풀리고 첫 ERP W/O를 다시 고르지 않는다', async () => {
    mount();
    const list = await screen.findByRole('complementary', { name: 'ERP W/O 목록' });
    await waitFor(() =>
      expect(within(within(list).getByRole('table')).getAllByRole('button')).toHaveLength(2),
    );
    const buttons = within(within(list).getByRole('table')).getAllByRole('button');
    expect(buttons[0]).toHaveAttribute('aria-current', 'true');
    const user = userEvent.setup();
    await user.click(buttons[0]!);
    expect(buttons[0]).not.toHaveAttribute('aria-current', 'true');
    expect(screen.queryByRole('region', { name: '선택 ERP W/O 상세' })).toBeNull();
    expect(screen.getByText(messages.erpWorkOrderFlow.process.master.selectPrompt)).toBeVisible();

    await user.click(buttons[0]!);
    expect(buttons[0]).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('region', { name: '선택 ERP W/O 상세' })).toBeVisible();
  });
  it('ERP W/O 목록을 접으면 「목록 N건」 탭이 서고, 펼쳐도 고른 ERP W/O가 그대로다(#350)', async () => {
    try {
      mount();
      const list = await screen.findByRole('complementary', { name: 'ERP W/O 목록' });
      await waitFor(() =>
        expect(within(within(list).getByRole('table')).getAllByRole('button')).toHaveLength(2),
      );
      const user = userEvent.setup();
      await user.click(within(within(list).getByRole('table')).getAllByRole('button')[1]!);
      expect(list).toHaveTextContent('2건');
      const grid = document.querySelector('.erp-wo-master-selection-layout')!;

      await user.click(screen.getAllByRole('button', { name: '목록 접기' })[0]!);
      expect(grid).toHaveAttribute('data-left-collapsed', 'true');
      const tab = grid.querySelector<HTMLElement>('.po-board-list-tab');
      expect(tab).toHaveTextContent('목록2건');

      await user.click(tab!);
      expect(grid).not.toHaveAttribute('data-left-collapsed');
      expect(within(within(list).getByRole('table')).getAllByRole('button')[1]).toHaveAttribute(
        'aria-current',
        'true',
      );
      const detail = screen.getByRole('region', { name: '선택 ERP W/O 상세' });
      expect(within(detail).getByText('B', { exact: true })).toBeVisible();
    } finally {
      localStorage.removeItem('omf-mes:work-planning:erp-wo-layout:ratio:collapsed');
    }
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
    // 확인 창 없이 바로 확정한다(사용자 지시 2026-12-02).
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
  it('일부 ERP W/O 저장 실패를 표시하고 재시도 시 완료한 계획을 중복 생성하지 않는다', async () => {
    const server = mount();
    server.state.rejectB = true;
    const user = await distribute();
    await user.click(screen.getByRole('button', { name: '계획 저장' }));
    await waitFor(() =>
      expect(screen.getByRole('region', { name: '계획 처리 결과' })).toHaveTextContent('B /'),
    );
    expect(server.plans).toHaveLength(1);
    server.state.rejectB = false;
    await user.click(screen.getByRole('button', { name: '계획 저장' }));
    await waitFor(() => expect(server.plans).toHaveLength(3));
    expect(server.plans.filter((p) => p.productionOrderId === 101)).toHaveLength(1);
  });
  it('ERP W/O 전량 대신 이번 계획 수량만 분배하고 0인 ERP W/O는 추가하지 않는다', async () => {
    const server = mount();
    const user = await distribute({ A: '60', B: '0' });
    await user.click(screen.getByRole('button', { name: '계획 저장' }));
    await waitFor(() => expect(server.plans).toHaveLength(1));
    expect(server.plans[0]?.productionOrderId).toBe(101);
    expect(server.plans[0]?.plannedQty).toBe(60);
    expect(screen.getByRole('button', { name: '계획 확정 후 4M 배정' })).toBeDisabled();
    expect(screen.getByRole('tab', { name: '3. 4M 배정' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('tab', { name: '4. 배포 확인' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });
  it('수동 분배의 ERP W/O 선택은 기존 계획이 있어도 새 계획의 편집 대상과 연결한다', async () => {
    mount();
    const user = userEvent.setup();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '다음: 생산계획' })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: '다음: 생산계획' }));
    expect(screen.queryByRole('columnheader', { name: '계획 추가 대상' })).toBeNull();
    expect(screen.queryByRole('button', { name: /주간 편성에서 확인/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: '주간 편성' }));
    expect(screen.queryByRole('combobox', { name: '계획 추가 대상' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '수동 분배' }));
    const dialog = screen.getByRole('dialog', { name: '수동 분배' });
    expect(within(dialog).getByRole('button', { name: '추가' })).toBeDisabled();
    await user.click(within(dialog).getByRole('combobox', { name: '계획을 추가할 ERP W/O' }));
    await user.click(screen.getByRole('option', { name: 'B / 시험 품목 (ITEM1)' }));
    await user.click(within(dialog).getByRole('button', { name: '추가' }));
    const selectedPlan = await screen.findByRole('region', { name: '선택 계획 편집' });
    expect(within(selectedPlan).getByText('B', { exact: true })).toBeVisible();
    expect(within(selectedPlan).getByText('ITEM1', { exact: true })).toBeVisible();
    expect(within(selectedPlan).getByText('시험 품목', { exact: true })).toBeVisible();
    expect(screen.getByRole('button', { name: '계획 확정 후 4M 배정' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: '4M 배정으로' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '계획 목록' }));
    await user.click(screen.getByRole('button', { name: 'A 수동 분배' }));
    await user.click(
      within(screen.getByRole('dialog', { name: '수동 분배' })).getByRole('button', {
        name: '추가',
      }),
    );
    await waitFor(() => expect(within(selectedPlan).getByText('A', { exact: true })).toBeVisible());
    expect(screen.queryByRole('combobox', { name: '정보를 확인할 ERP W/O' })).toBeNull();
    expect(screen.getByRole('button', { name: '계획 목록' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('region', { name: 'A 생산계획' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'B 생산계획' })).toBeVisible();
  });
  it.each([
    [60, 80],
    [120, 0],
  ])(
    '기존 확정 계획만 있어도 ERP W/O 전량이 아니거나 빈 대상이 있으면 진입을 막는다 (%s/%s)',
    async (a, b) => {
      mount(
        [
          [101, a],
          [102, b],
        ]
          .filter(([, qty]) => Number(qty) > 0)
          .map(([owner, qty], index) => ({
            productionPlanId: 501 + index,
            productionOrderId: owner,
            planNo: `PP-${501 + index}`,
            planDate: '2026-11-04',
            plannedQty: qty,
            uomId: 1,
            bomId: 11,
            routingId: 21,
            plannedLineId: 31,
            statusCode: 'CONFIRMED',
            confirmedAt: '2026-11-04T00:00:00Z',
            versionNo: 1,
          })),
      );
      const user = userEvent.setup();
      await waitFor(() =>
        expect(screen.getByRole('button', { name: '다음: 생산계획' })).toBeEnabled(),
      );
      await user.click(screen.getByRole('button', { name: '다음: 생산계획' }));
      expect(screen.getByRole('tab', { name: '3. 4M 배정' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      expect(screen.getByRole('tab', { name: '4. 배포 확인' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      expect(screen.queryByRole('button', { name: '4M 배정으로' })).toBeNull();
    },
  );
  it('적용하지 않은 분배 조건이 있으면 단계 이동 전에 버릴지 확인한다', async () => {
    mount();
    const user = userEvent.setup();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '다음: 생산계획' })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: '다음: 생산계획' }));
    await user.click(screen.getByRole('button', { name: '주간 편성' }));
    await user.click(screen.getByRole('button', { name: '자동 분배' }));
    await user.click(screen.getByRole('combobox', { name: '조건 1 생산 라인 선택' }));
    await user.click(await screen.findByRole('option', { name: /^라인 1/ }));
    await user.click(
      within(screen.getByRole('dialog', { name: '자동 분배' })).getByRole('button', {
        name: '닫기',
      }),
    );
    await user.click(screen.getByRole('tab', { name: '1. BOM 및 Routing' }));
    expect(screen.getByRole('dialog')).toBeVisible();
  });
});

vi.mock('../../../patterns/plant-time', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../patterns/plant-time')>()),
  plantToday: () => '2026-10-01',
}));
