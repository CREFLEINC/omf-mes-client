import { useState } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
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

const boardShift = (shiftId: number, shiftName: string, startTime: string, endTime: string) => ({
  shiftId,
  plantId: 7,
  shiftCode: shiftName,
  shiftName,
  startTime,
  endTime,
  crossesMidnight: startTime > endTime,
  isActive: true,
});

const otherPlan = (patch: Record<string, unknown>) => ({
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
  ...patch,
});

const boardServer = (plans: unknown[]) => {
  const page = (items: unknown[]) =>
    jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
  return vi.fn(async (request: Request) => {
    const url = new URL(request.url);
    if (url.pathname === '/mdm/shifts')
      return page([
        boardShift(41, 'DAY', '07:00:00', '20:00:00'),
        boardShift(42, 'NIGHT', '20:00:00', '07:00:00'),
      ]);
    if (url.pathname === '/planning/working-days:resolve') return planningDaysResponse(request);
    if (url.pathname === '/planning/production-plans') return page(plans);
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
};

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
    const fetch = boardServer([otherPlan({})]);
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
    expect(document.querySelector('.erp-wo-slot-tip')).toHaveTextContent('잔량 100보다 많습니다');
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

it('한 품목의 주간 표는 라인마다 한 줄이고, 순서 번호는 한 교대에 두 건 이상일 때만 붙인다', async () => {
  const user = userEvent.setup();
  const onAddAt = vi.fn();
  const fetch = boardServer([
    otherPlan({}),
    otherPlan({ productionPlanId: 9001, planDate: '2026-11-04', lineSequenceNo: 1 }),
    otherPlan({
      productionPlanId: 9002,
      planDate: '2026-11-04',
      lineSequenceNo: 2,
      plannedQty: 40,
    }),
  ]);
  renderWithProviders(
    <PlanStep
      rows={initialRows().map((row) => ({ ...row, draft: { ...row.draft, plannedShiftId: '41' } }))}
      boardItem={{ code: 'ITEM-9', name: '계획 품목' }}
      orderQty={300}
      confirmedQty={0}
      uomLabel="EA"
      plantId={7}
      currentOrderIds={[42]}
      lines={[
        { id: 31, code: 'LN-31', name: '라인 A' },
        { id: 32, code: 'LN-32', name: '라인 B' },
      ]}
      statusNameOf={(value) => value}
      disabled={false}
      failures={[]}
      onAdd={() => {}}
      onAddAt={onAddAt}
      contextUnitLabelOf={() => 'KG'}
      onChange={() => {}}
      onRemove={() => {}}
    />,
    { fetch },
  );
  expect(await screen.findAllByRole('columnheader', { name: 'DAY' })).toHaveLength(7);
  expect(screen.getAllByRole('columnheader', { name: 'NIGHT' })).toHaveLength(7);
  const board = document.querySelector('.erp-wo-week-board') as HTMLElement;
  const lineA = within(board).getByRole('rowheader', { name: '라인 A' }).closest('tr')!;
  expect(within(board).getAllByRole('rowheader', { name: /^라인/ })).toHaveLength(2);
  await waitFor(() => expect(lineA.querySelectorAll('.erp-wo-board-plan')).toHaveLength(4));
  const quantities = [...lineA.querySelectorAll('.erp-wo-board-quantity')];
  expect(quantities.map((cell) => cell.textContent)).toEqual(['200EA', '120KG', '1120KG', '240KG']);
  expect([...lineA.querySelectorAll('.erp-wo-board-order')].map((no) => no.textContent)).toEqual([
    '1',
    '2',
  ]);
  expect(lineA.querySelector('.is-total')).toHaveTextContent(/^200$/);
  expect(
    within(board)
      .getByRole('rowheader', { name: '라인 B' })
      .closest('tr')!
      .querySelector('.is-total'),
  ).toBeEmptyDOMElement();
  await user.click(screen.getByRole('button', { name: '11.03 라인 A NIGHT 계획 추가' }));
  await user.type(screen.getByRole('textbox', { name: /11.03 라인 A NIGHT 생산량/ }), '{Enter}');
  expect(onAddAt).toHaveBeenCalledWith({
    planDate: '2026-11-03',
    lineId: '31',
    shiftId: '42',
    qty: '100',
  });
});

it('표에 없는 교대의 계획은 교대 열을 늘리지 않고 그날 칸에 교대 이름과 함께 보인다', async () => {
  renderWithProviders(
    <PlanStep
      rows={initialRows()}
      boardItem={{ code: 'ITEM-9', name: '계획 품목' }}
      orderQty={300}
      confirmedQty={0}
      uomLabel="EA"
      plantId={7}
      lines={[{ id: 31, code: 'LN-31', name: '라인 A' }]}
      statusNameOf={(value) => value}
      disabled={false}
      failures={[]}
      onAdd={() => {}}
      onChange={() => {}}
      onRemove={() => {}}
    />,
    { fetch: boardServer([]) },
  );
  expect(await screen.findAllByRole('columnheader', { name: 'DAY' })).toHaveLength(7);
  const plan = screen.getByRole('button', { name: t.workspace.selectPlan(t.newRow(1)) });
  expect(plan).toHaveTextContent('교대 미지정200');
  expect(plan.closest('td')).toHaveAttribute('colspan', '2');
});

it('생산 라인 유형으로 표의 라인과 일 합계를 함께 거른다', async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <PlanStep
      rows={initialRows().map((row) => ({ ...row, draft: { ...row.draft, plannedShiftId: '41' } }))}
      boardItem={{ code: 'ITEM-9', name: '계획 품목' }}
      orderQty={300}
      confirmedQty={0}
      uomLabel="EA"
      plantId={7}
      currentOrderIds={[42]}
      lines={[
        { id: 31, code: 'LN-31', name: '라인 A', type: 'injection' },
        { id: 32, code: 'LN-32', name: '라인 B', type: 'assembly' },
      ]}
      statusNameOf={(value) => value}
      disabled={false}
      failures={[]}
      onAdd={() => {}}
      onAddAt={() => {}}
      onChange={() => {}}
      onRemove={() => {}}
    />,
    { fetch: boardServer([]) },
  );
  await screen.findAllByRole('columnheader', { name: 'DAY' });
  const board = document.querySelector('.erp-wo-week-board') as HTMLElement;
  const lineNames = () =>
    within(board)
      .getAllByRole('rowheader', { name: /^라인/ })
      .map((header) => header.textContent);
  const filter = within(screen.getByRole('group', { name: t.workspace.lineTypes.label }));
  expect(lineNames()).toEqual(['라인 A', '라인 B']);
  expect(board.querySelector('tfoot')).toHaveTextContent('200 EA');

  await user.click(filter.getByRole('button', { name: '후가공(조립)' }));
  expect(lineNames()).toEqual(['라인 B']);
  expect(board.querySelector('tfoot')).not.toHaveTextContent('200');

  await user.click(filter.getByRole('button', { name: '사출' }));
  expect(lineNames()).toEqual(['라인 A']);
  expect(board.querySelector('tfoot')).toHaveTextContent('200 EA');

  await user.click(filter.getByRole('button', { name: '전체' }));
  expect(lineNames()).toEqual(['라인 A', '라인 B']);
});

it('계획 칸에 마우스를 올리면 품목코드, 규격, 수량과 단위를 세 줄로 보인다', async () => {
  const user = userEvent.setup();
  const server = boardServer([otherPlan({})]);
  const specs: Record<string, string | null> = { 'ITEM-1': 'SPEC-1', 'ITEM-9': null };
  const fetch = vi.fn(async (request: Request) => {
    const url = new URL(request.url);
    const codes = url.searchParams.get('itemCodes')?.split(',') ?? [];
    return url.pathname === '/mdm/item-texts' && codes.length > 0
      ? jsonResponse({
          items: codes.map((itemCode, index) => ({
            itemId: index + 1,
            itemCode,
            itemName: itemCode,
            itemSpec: specs[itemCode] ?? null,
          })),
        })
      : server(request);
  });
  renderWithProviders(
    <PlanStep
      rows={initialRows().map((row) => ({ ...row, draft: { ...row.draft, plannedShiftId: '41' } }))}
      boardItem={{ code: 'ITEM-9', name: '계획 품목' }}
      contextUnitLabelOf={() => 'KG'}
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
      onAddAt={() => {}}
      onChange={() => {}}
      onRemove={() => {}}
    />,
    { fetch },
  );
  await screen.findAllByRole('columnheader', { name: 'DAY' });
  const board = document.querySelector('.erp-wo-week-board') as HTMLElement;
  await waitFor(() => expect(board.querySelectorAll('.erp-wo-board-plan')).toHaveLength(2));
  const [own, other] = [...board.querySelectorAll('.erp-wo-board-quantity')];

  await user.hover(other!);
  await waitFor(() =>
    expect(screen.getByRole('tooltip').textContent).toBe('ITEM-1\nSPEC-1\n120 KG'),
  );
  await user.hover(own!);
  await waitFor(() => expect(screen.getByRole('tooltip').textContent).toBe('ITEM-9\n—\n200 EA'));
});

it('칸의 삭제 버튼은 저장 전 계획을 바로, 저장한 계획은 한 번 더 눌러야 지우고 확정한 계획에는 없다', async () => {
  const user = userEvent.setup();
  const onRemove = vi.fn();
  const base = initialRows()[0]!;
  const rowOf = (key: string, planDate: string, patch: Partial<typeof base>) => ({
    ...base,
    ...patch,
    key,
    draft: { ...base.draft, planDate, plannedShiftId: '41' },
  });
  renderWithProviders(
    <PlanStep
      rows={[
        rowOf('new-1', '2026-11-02', {}),
        rowOf('saved', '2026-11-03', { productionPlanId: 11, planNo: 'PP-11' }),
        rowOf('confirmed', '2026-11-04', {
          productionPlanId: 12,
          planNo: 'PP-12',
          confirmed: true,
        }),
      ]}
      boardItem={{ code: 'ITEM-9', name: '계획 품목' }}
      orderQty={900}
      confirmedQty={0}
      uomLabel="EA"
      plantId={7}
      lines={[{ id: 31, code: 'LN-31', name: '라인 A' }]}
      statusNameOf={(value) => value}
      disabled={false}
      failures={[]}
      onAdd={() => {}}
      onChange={() => {}}
      onRemove={onRemove}
    />,
    { fetch: boardServer([]) },
  );
  await screen.findAllByRole('columnheader', { name: 'DAY' });
  await user.click(screen.getByRole('button', { name: `${t.newRow(1)} 200 EA 삭제` }));
  expect(onRemove).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'new-1' }));

  await user.click(screen.getByRole('button', { name: 'PP-11 200 EA 삭제' }));
  expect(onRemove).toHaveBeenCalledTimes(1);
  await user.keyboard('{Escape}');
  await user.click(screen.getByRole('button', { name: 'PP-11 200 EA 삭제' }));
  expect(onRemove).toHaveBeenCalledTimes(1);
  await new Promise((resolve) => setTimeout(resolve, 600));
  await user.click(screen.getByRole('button', { name: 'PP-11 200 EA 삭제 확인' }));
  expect(onRemove).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'saved' }));

  expect(screen.queryByRole('button', { name: /^PP-12 .*삭제/ })).toBeNull();
});
