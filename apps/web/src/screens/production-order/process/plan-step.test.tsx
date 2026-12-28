import { useState } from 'react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { messages } from '@omf-mes/i18n';
import { jsonResponse, renderWithProviders, itemTextsResponse } from '../../../test/api-harness';
import { planningDaysResponse } from '../../../test/planning-day-fixture';
import {
  appendProductionPlanRow,
  changeProductionPlanRow,
} from '../../production-plan/editor-state';
import { PlanStep } from './plan-step';

const t = messages.erpWorkOrderFlow.process.plan;
const initialRows = () =>
  appendProductionPlanRow([], 'new-1', {
    planDate: '2026-11-02',
    plannedQty: '200',
    plannedLineId: '31',
    bomId: '11',
    routingId: '21',
  });

describe('생산계획 보기와 선택 편집', () => {
  it('보기 전환과 주 이동은 저장 요청 없이 같은 편집 수량을 유지한다', async () => {
    const user = userEvent.setup();
    const fetch = vi.fn();
    const Harness = () => {
      const [rows, setRows] = useState(initialRows);
      return (
        <PlanStep
          rows={rows}
          orderQty={300}
          confirmedQty={0}
          uomLabel="EA"
          plantId={null}
          lines={[{ id: 31, code: 'LN-31', name: '라인 A' }]}
          statusNameOf={(value) => value}
          disabled={false}
          failures={[]}
          onAdd={() => {}}
          onRemove={() => {}}
          onChange={(key, field, value) =>
            setRows((current) => changeProductionPlanRow(current, key, field, value))
          }
        />
      );
    };
    renderWithProviders(<Harness />, { fetch });
    expect(screen.queryByText(t.newRow(1), { exact: true })).toBeNull();
    const inputName = t.fieldLabel(t.newRow(1), t.columns.plannedQty);
    await user.clear(screen.getByRole('textbox', { name: inputName }));
    await user.type(screen.getByRole('textbox', { name: inputName }), '250');
    await user.click(screen.getByRole('button', { name: t.workspace.week }));
    expect(screen.getByRole('button', { name: t.workspace.selectPlan(t.newRow(1)) })).toBeVisible();
    await user.click(screen.getByRole('button', { name: t.workspace.nextWeek }));
    expect(screen.getByText(t.workspace.outsideWeek)).toBeVisible();
    /* 다른 주의 계획은 주마다 묶어 수량을 더한다(사용자 지시 2026-12-03). */
    expect(screen.getByRole('button', { name: '11월 1주 (250 EA)' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: t.workspace.grid }));
    expect(screen.getByRole('textbox', { name: inputName })).toHaveValue('250');
    expect(fetch.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
  });

  it('다른 ERP W/O 계획이 찬 칸은 [+] 대신 회색 칩, 빈 칸을 누르면 그 칸이 입력 칸이 된다(사용자 결정 2026-12-03 「수동 입력 C안」)', async () => {
    const user = userEvent.setup();
    const onAddAt = vi.fn();
    const shift = (shiftId: number, shiftName: string, startTime: string, endTime: string) => ({
      shiftId,
      plantId: 7,
      shiftCode: shiftName,
      shiftName,
      startTime,
      endTime,
      crossesMidnight: startTime > endTime,
      isActive: true,
    });
    const page = (items: unknown[]) =>
      jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
    const fetch = vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      if (url.pathname === '/mdm/shifts')
        return page([
          shift(41, 'DAY', '07:00:00', '20:00:00'),
          shift(42, 'NIGHT', '20:00:00', '07:00:00'),
        ]);
      if (url.pathname === '/planning/working-days:resolve') return planningDaysResponse(request);
      if (url.pathname === '/planning/production-plans')
        return page([
          {
            productionPlanId: 9000,
            productionOrderId: 900,
            planNo: 'PP-9000',
            planDate: '2026-11-03',
            plannedLineId: 31,
            plannedShiftId: 41,
            plannedQty: 120,
            uomId: 1,
            bomId: 1,
            routingId: 1,
            statusCode: 'DRAFT',
            confirmedAt: null,
            remarks: null,
          },
        ]);
      if (url.pathname === '/planning/production-orders/900')
        return jsonResponse({
          productionOrderId: 900,
          productionOrderNo: 'PD-900',
          plantId: 7,
          itemId: 1,
          statusCode: 'RECEIVED',
        });
      if (url.pathname === '/mdm/item-texts')
        return itemTextsResponse(request, () => ({ itemCode: 'ITEM-1', itemName: '다른 품목' }));
      return page([]);
    });
    renderWithProviders(
      <PlanStep
        rows={initialRows()}
        orderQty={300}
        confirmedQty={0}
        uomLabel="EA"
        plantId={7}
        currentOrderIds={[42]}
        lines={[{ id: 31, code: 'LN-31', name: '라인 A' }]}
        statusNameOf={(value) => value}
        disabled={false}
        failures={[]}
        onAdd={() => {}}
        onAddAt={onAddAt}
        onChange={() => {}}
        onRemove={() => {}}
      />,
      { fetch },
    );
    const table = document.querySelector('.erp-wo-week-table') as HTMLElement;
    expect(table).not.toHaveClass('is-sheet');
    await waitFor(() =>
      expect(table.querySelector('.erp-wo-slot-taken')).toHaveTextContent('ITEM-1120'),
    );
    expect(screen.getByRole('button', { name: '11.03 라인 A DAY 계획 추가' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: '11.03 라인 A NIGHT 계획 추가' }));
    const input = screen.getByRole('textbox', { name: '11.03 라인 A NIGHT 생산량 (EA)' });
    expect(input).toHaveFocus();
    expect(input).toHaveValue('100');
    expect(document.querySelector('.erp-wo-slot-tip')).toHaveTextContent('남은 100');
    await user.clear(input);
    await user.type(input, '150');
    expect(screen.getByRole('form', { name: '계획 추가' })).toHaveAttribute('data-tone', 'error');
    expect(document.querySelector('.erp-wo-slot-tip')).toHaveTextContent(
      '남은 수량 100보다 많습니다',
    );
    expect(screen.getByRole('button', { name: '추가' })).toBeDisabled();
    await user.clear(input);
    await user.type(input, '80{Enter}');
    expect(onAddAt).toHaveBeenCalledWith({
      planDate: '2026-11-03',
      lineId: '31',
      shiftId: '42',
      qty: '80',
    });
  });
});

it('선택 계획의 단위 자릿수에 맞게 소수 분할을 허용한다', async () => {
  const user = userEvent.setup();
  const onSplit = vi.fn();
  renderWithProviders(
    <PlanStep
      rows={initialRows().map((row) => ({ ...row, draft: { ...row.draft, plannedQty: '0.75' } }))}
      orderQty={0.75}
      confirmedQty={0}
      uomLabel="KG"
      plantId={null}
      lines={[]}
      statusNameOf={(value) => value}
      disabled={false}
      failures={[]}
      onAdd={() => {}}
      onRemove={() => {}}
      onChange={() => {}}
      onSplit={onSplit}
      distributionDecimalScale={0}
      rowDecimalScaleOf={() => 2}
    />,
  );
  await user.click(screen.getByRole('button', { name: '계획 분할' }));
  await user.clear(screen.getByRole('textbox', { name: '분할 후 계획 건수' }));
  await user.type(screen.getByRole('textbox', { name: '분할 후 계획 건수' }), '3');
  await user.click(screen.getByRole('button', { name: '분할 조건 적용' }));
  await user.clear(screen.getByRole('textbox', { name: '계획 1 생산량' }));
  await user.type(screen.getByRole('textbox', { name: '계획 1 생산량' }), '0.001');
  expect(screen.getByRole('button', { name: '분할 적용' })).toBeDisabled();
  expect(onSplit).not.toHaveBeenCalled();
  await user.clear(screen.getByRole('textbox', { name: '계획 1 생산량' }));
  await user.type(screen.getByRole('textbox', { name: '계획 1 생산량' }), '0.25');
  await user.click(screen.getByRole('button', { name: '분할 적용' }));
  expect(onSplit).toHaveBeenCalledWith(expect.objectContaining({ key: 'new-1' }), [
    { plannedQty: '0.25', planDate: '2026-11-02' },
    { plannedQty: '0.25', planDate: '2026-11-03' },
    { plannedQty: '0.25', planDate: '2026-11-04' },
  ]);
});

vi.mock('../../../patterns/plant-time', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../patterns/plant-time')>()),
  plantToday: () => '2026-11-01',
}));
