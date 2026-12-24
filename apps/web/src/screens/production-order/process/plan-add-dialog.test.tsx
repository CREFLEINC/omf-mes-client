import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import { planningDaysResponse } from '../../../test/planning-day-fixture';
import { PlanAddDialog, type PlanAddExisting, type PlanAddTarget } from './plan-add-dialog';

const target: PlanAddTarget = {
  id: 'A',
  plantId: 1,
  label: 'PD-101 / 시험 품목',
  remaining: 10,
  unit: 'EA',
  decimalScale: 0,
  lines: [{ id: 31, code: 'L1', name: '라인 1' }],
  defaults: {
    planDate: '2099-01-05',
    plannedQty: '5',
    bomId: '11',
    routingId: '21',
    plannedLineId: '31',
  },
};

const server =
  (plans: { planDate: string; plannedLineId: number; plannedShiftId: number | null }[]) =>
  async (request: Request) => {
    const url = new URL(request.url);
    const page = (items: unknown[]) =>
      jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
    if (request.method !== 'GET') return planningDaysResponse(request, () => 'WORKING');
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
        {
          shiftId: 42,
          plantId: 1,
          shiftCode: 'N',
          shiftName: '야간',
          startTime: '20:00:00',
          endTime: '08:00:00',
          crossesMidnight: true,
          isActive: true,
        },
      ]);
    if (url.pathname === '/planning/production-plans')
      return page(
        plans
          .filter(
            (plan) =>
              plan.planDate >= (url.searchParams.get('planDateFrom') ?? '') &&
              plan.planDate <= (url.searchParams.get('planDateTo') ?? ''),
          )
          .map((plan, index) => ({
            ...plan,
            productionPlanId: 9000 + index,
            productionOrderId: 900,
            planNo: `PP-${9000 + index}`,
            plannedQty: 10,
            uomId: 1,
            bomId: 1,
            routingId: 1,
            statusCode: 'CONFIRMED',
            confirmedAt: null,
            remarks: null,
          })),
      );
    if (url.pathname === '/planning/production-orders/900')
      return jsonResponse({
        productionOrderId: 900,
        productionOrderNo: 'PD-900',
        plantId: 1,
        itemId: 1,
        statusCode: 'RECEIVED',
      });
    if (url.pathname === '/mdm/items/1')
      return jsonResponse({ item: { itemCode: 'ITEM-9', itemName: '다른 품목' } });
    if (url.pathname === '/production/work-orders') return page([]);
    throw new Error(url.pathname);
  };

const open = (
  plans: { planDate: string; plannedLineId: number; plannedShiftId: number | null }[],
  existing: readonly PlanAddExisting[] = [],
) => {
  const onAdd = vi.fn();
  renderWithProviders(
    <PlanAddDialog
      targets={[target]}
      existing={existing}
      orderIds={[101]}
      onClose={() => {}}
      onAdd={onAdd}
    />,
    { fetch: server(plans) },
  );
  return { onAdd, dialog: screen.getByRole('dialog', { name: '수동 분배' }) };
};

describe('수동 분배 — 한 라인 · 한 날 · 한 교대에는 계획 하나(사용자 지시 2026-12-02)', () => {
  it('다른 ERP W/O 계획이 있는 날짜 · 라인 · 교대면 까닭을 알리고 [추가]를 잠근다', async () => {
    const { dialog } = open([{ planDate: '2099-01-05', plannedLineId: 31, plannedShiftId: 41 }]);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      '2099-01-05 라인 1 주간에는 PD-900 계획이 이미 있습니다. 다른 날짜, 생산 라인 또는 교대를 선택해 주세요.',
    );
    expect(within(dialog).getByRole('button', { name: '추가' })).toBeDisabled();
  });

  it('교대가 빈 옛 계획은 그날 모든 교대를 막는다', async () => {
    const { dialog } = open([{ planDate: '2099-01-05', plannedLineId: 31, plannedShiftId: null }]);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'PD-900 계획이 이미 있습니다',
    );
    expect(within(dialog).getByRole('button', { name: '추가' })).toBeDisabled();
  });

  it('다른 라인 · 다른 교대의 계획은 막지 않고, 교대는 첫 교대(주간)로 채운다', async () => {
    const user = userEvent.setup();
    const { dialog, onAdd } = open([
      { planDate: '2099-01-05', plannedLineId: 32, plannedShiftId: 41 },
      { planDate: '2099-01-05', plannedLineId: 31, plannedShiftId: 42 },
    ]);
    const add = within(dialog).getByRole('button', { name: '추가' });
    await waitFor(() => expect(add).toBeEnabled());
    expect(within(dialog).queryByRole('alert')).toBeNull();
    await user.click(add);
    expect(onAdd).toHaveBeenCalledWith(
      'A',
      expect.objectContaining({ planDate: '2099-01-05', plannedShiftId: '41' }),
    );
  });

  it('LOT 크기 배수가 아닌 수량은 안내만 하고 추가를 막지 않는다', async () => {
    renderWithProviders(
      <PlanAddDialog targets={[{ ...target, lotSize: 4 }]} onClose={() => {}} onAdd={vi.fn()} />,
      { fetch: server([]) },
    );
    const dialog = screen.getByRole('dialog', { name: '수동 분배' });
    expect(within(dialog).getByText(/LOT 크기 4의 배수가 아닙니다/)).toHaveTextContent(
      '가까운 배수는 4 또는 8입니다.',
    );
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '추가' })).toBeEnabled());
  });

  it('같은 ERP W/O 의 다른 계획이 차지한 칸을 고르면 자기 번호 대신 그 계획을 적는다', async () => {
    const user = userEvent.setup();
    const { dialog } = open(
      [],
      [
        {
          planDate: '2099-01-05',
          plannedLineId: '31',
          plannedShiftId: '41',
          orderNo: 'PD-101',
          targetId: 'A',
          label: 'PP-1',
        },
      ],
    );
    const add = within(dialog).getByRole('button', { name: '추가' });
    await waitFor(() => expect(add).toBeEnabled());
    await user.click(within(dialog).getByRole('button', { name: '추가할 계획일' }));
    await user.click(await screen.findByRole('gridcell', { name: '5' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      '2099-01-05 라인 1 주간에는 같은 ERP W/O의 다른 계획(PP-1)이 이미 있습니다. 다른 날짜, 생산 라인 또는 교대를 선택해 주세요.',
    );
    expect(add).toBeDisabled();
  });

  it('처음 채우는 날이 이 화면의 계획과 겹치면 다음 빈 날로 옮긴다', async () => {
    const user = userEvent.setup();
    const { dialog, onAdd } = open(
      [],
      [
        { planDate: '2099-01-05', plannedLineId: '31', plannedShiftId: '41', orderNo: 'PD-101' },
        { planDate: '2099-01-06', plannedLineId: '31', plannedShiftId: '', orderNo: 'PD-101' },
      ],
    );
    const add = within(dialog).getByRole('button', { name: '추가' });
    await waitFor(() => expect(add).toBeEnabled());
    await user.click(add);
    expect(onAdd).toHaveBeenCalledWith('A', expect.objectContaining({ planDate: '2099-01-07' }));
  });
});

describe('수동 분배 — 교대는 계획 공정의 유형에 쓰는 것만(#2332)', () => {
  const shift = (shiftId: number, shiftCode: string, start: string, end: string, type: string) => ({
    shiftId,
    plantId: 1,
    shiftCode,
    shiftName: shiftCode,
    startTime: start,
    endTime: end,
    crossesMidnight: end < start,
    processTypeCode: type,
    isActive: true,
  });
  const typedServer = async (request: Request) => {
    const url = new URL(request.url);
    const page = (items: unknown[]) =>
      jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
    if (request.method !== 'GET') return planningDaysResponse(request, () => 'WORKING');
    if (url.pathname === '/mdm/shifts')
      return page([
        shift(1, 'S01', '06:00:00', '18:00:00', 'MACHINING'),
        shift(3, 'S03', '08:00:00', '20:00:00', 'ASSEMBLY'),
        shift(2, 'S02', '18:00:00', '06:00:00', 'MACHINING'),
        shift(4, 'S04', '20:00:00', '08:00:00', 'ASSEMBLY'),
      ]);
    if (url.pathname === '/mdm/processes')
      return page([
        { processId: 8, processTypeCode: 'MACHINING' },
        { processId: 13, processTypeCode: 'ASSEMBLY' },
      ]);
    if (url.pathname === '/planning/production-plans') return page([]);
    if (url.pathname === '/production/work-orders') return page([]);
    throw new Error(url.pathname);
  };

  it('조립 공정 계획은 조립 교대만 고를 수 있고 첫 조립 교대로 채운다', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    renderWithProviders(
      <PlanAddDialog
        targets={[{ ...target, processIds: [13] }]}
        existing={[]}
        orderIds={[101]}
        onClose={() => {}}
        onAdd={onAdd}
      />,
      { fetch: typedServer },
    );
    const dialog = screen.getByRole('dialog', { name: '수동 분배' });
    const add = within(dialog).getByRole('button', { name: '추가' });
    await waitFor(() => expect(add).toBeEnabled());

    const shiftBox = within(dialog).getAllByRole('combobox').at(-1)!;
    await user.click(shiftBox);
    expect(await screen.findAllByRole('option')).toHaveLength(2);
    expect(screen.getByRole('option', { name: 'S03' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'S04' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'S01' })).toBeNull();
    await user.keyboard('{Escape}');

    await user.click(add);
    expect(onAdd).toHaveBeenCalledWith('A', expect.objectContaining({ plannedShiftId: '3' }));
  });
});
