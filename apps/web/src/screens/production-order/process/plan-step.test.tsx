import { useState } from 'react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { messages } from '@omf-mes/i18n';
import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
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
    await user.click(screen.getByRole('button', { name: t.workspace.grid }));
    expect(screen.getByRole('textbox', { name: inputName })).toHaveValue('250');
    /* 교대 선택지(GET /mdm/shifts)는 읽기만 한다 — 저장 요청은 없다. */
    expect(fetch.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
  });

  it('복수 ERP W/O는 계획별 단위와 소속을 표시하고 단일 ERP W/O 합계를 표시하지 않는다', async () => {
    const user = userEvent.setup();
    const rows = [
      ...initialRows(),
      ...initialRows().map((row) => ({ ...row, key: 'second', displayNo: 2 })),
    ];
    renderWithProviders(
      <PlanStep
        rows={rows}
        orderQty={0}
        uomLabel=""
        rowUomLabelOf={(row) => (row.key === 'second' ? 'KG' : 'EA')}
        orderContextOf={(row) => <p>{row.key === 'second' ? 'ERP W/O B' : 'ERP W/O A'}</p>}
        hideTotals
        plantId={null}
        lines={[{ id: 31, code: 'LN-31', name: '라인 A' }]}
        statusNameOf={(value) => value}
        disabled={false}
        failures={[]}
        onAdd={() => {}}
        onRemove={() => {}}
        onChange={() => {}}
      />,
    );
    expect(document.querySelector('.erp-wo-plan-total')).toBeNull();
    expect(
      screen.getByRole('button', { name: t.workspace.selectPlan(t.newRow(1)) }),
    ).toHaveTextContent('200 EA');
    const second = screen.getByRole('button', { name: t.workspace.selectPlan(t.newRow(2)) });
    expect(second).toHaveTextContent('200 KG');
    await user.click(second);
    expect(screen.getByText('ERP W/O B')).toBeVisible();
    /* 단위는 생산량 칸 안에 붙는다. */
    expect(document.querySelector('.erp-wo-unit-suffix')).toHaveTextContent('KG');
  });

  it('주간 편성은 생산 라인마다 교대를 위 · 아래 줄로 나누고, 품목은 제목 아래 · 칸에는 수량만 둔다(사용자 지시 2026-12-02)', async () => {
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
    const fetch = vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      if (url.pathname === '/mdm/shifts')
        return jsonResponse({
          items: [
            shift(42, 'NIGHT', '20:00:00', '07:00:00'),
            shift(41, 'DAY', '07:00:00', '20:00:00'),
          ],
          page: { page: 1, size: 200, total: 2 },
        });
      if (url.pathname === '/planning/working-days:resolve') return planningDaysResponse(request);
      return jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } });
    });
    const rows = [
      ...initialRows().map((row) => ({
        ...row,
        draft: { ...row.draft, plannedShiftId: '41' },
      })),
      ...initialRows().map((row) => ({
        ...row,
        key: 'night',
        displayNo: 2,
        draft: { ...row.draft, plannedShiftId: '42', plannedQty: '100' },
      })),
    ];
    renderWithProviders(
      <PlanStep
        rows={rows}
        orderQty={300}
        confirmedQty={0}
        uomLabel="EA"
        plantId={7}
        lines={[{ id: 31, code: 'LN-31', name: '라인 A' }]}
        boardItem={{ code: 'ITEM-9', name: '케이스 하판' }}
        rowIdentityOf={() => ({ orderNo: 'PD-1', itemCode: 'ITEM-9', itemName: '케이스 하판' })}
        statusNameOf={(value) => value}
        disabled={false}
        failures={[]}
        onAdd={() => {}}
        onChange={() => {}}
        onRemove={() => {}}
      />,
      { fetch },
    );
    expect(document.querySelector('.erp-wo-week-item')).toHaveTextContent(
      /품목코드\s*ITEM-9\s*품목명\s*케이스 하판/,
    );
    const table = document.querySelector('.erp-wo-week-table') as HTMLElement;
    expect(within(table).getByRole('rowheader', { name: '라인 A (LN-31)' })).toHaveAttribute(
      'rowspan',
      '2',
    );
    /* 교대 줄은 시작 시각 순 — DAY 위, NIGHT 아래. */
    const shiftHeads = await within(table).findAllByRole('rowheader', { name: /DAY|NIGHT/ });
    /* 교대 칸에는 이름만, 시간은 품목 줄에 한 번(사용자 지시 2026-12-02). */
    expect(shiftHeads.map((th) => th.textContent)).toEqual(['DAY', 'NIGHT']);
    expect(document.querySelector('.erp-wo-week-shifts')).toHaveTextContent(
      'DAY 07:00~20:00 · NIGHT 20:00~07:00',
    );
    const [dayRow, nightRow] = within(table)
      .getAllByRole('row')
      .filter((tr) => tr.querySelector('.erp-wo-week-shift'));
    expect(
      within(dayRow!).getByRole('button', { name: t.workspace.selectPlan(t.newRow(1)) }),
    ).toHaveTextContent(/^200 EA$/);
    expect(
      within(nightRow!).getByRole('button', { name: t.workspace.selectPlan(t.newRow(2)) }),
    ).toHaveTextContent(/^100 EA$/);
    /* 작업 캘린더 미설정 · 빈 일요일(11-08)은 교대 줄을 합친 칸 하나에 「휴일」 한 번(사용자 지시 2026-12-02). */
    const holiday = await within(table).findByText('휴일');
    expect(within(table).getAllByText('휴일')).toHaveLength(1);
    expect(holiday.closest('td')).toHaveAttribute('rowspan', '2');
    /* 쉬는 날 머리 날짜만 빨간 글자(사용자 지시 2026-12-02). */
    const head = table.querySelector('thead') as HTMLElement;
    expect(within(head).getByText('11.08 일')).toHaveClass('is-rest');
    expect(within(head).getByText('11.02 월')).not.toHaveClass('is-rest');
    /* 표 맨 아래 일 합계 — 11-02 는 주간 200 + 야간 100(사용자 지시 2026-12-02). 판 아래 합계 줄은 없다. */
    const totals = table.querySelector('tfoot') as HTMLElement;
    expect(within(totals).getByRole('rowheader', { name: '일 합계' })).toBeVisible();
    expect(within(totals).getAllByRole('cell')[0]).toHaveTextContent('300 EA');
    expect(document.querySelector('.erp-wo-plan-total')).toBeNull();
    /* 주 합계 열 — 줄마다 그 주 합, 표 아래 칸은 그 주 전체(사용자 결정 2026-12-02). */
    expect(within(head).getByText(t.workspace.weekTotal)).toBeVisible();
    expect(dayRow!.querySelector('.erp-wo-week-row-total')).toHaveTextContent('200');
    expect(nightRow!.querySelector('.erp-wo-week-row-total')).toHaveTextContent('100');
    expect(within(totals).getAllByRole('cell').at(-1)).toHaveTextContent('300 EA');
  });

  it('월 보기는 라인 × 교대 줄에 1일 ~ 말일, 칸에는 수량만 · 요일 없이(사용자 결정 2026-12-02 「A안」)', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <PlanStep
        rows={initialRows()}
        orderQty={300}
        confirmedQty={0}
        uomLabel="EA"
        plantId={null}
        lines={[{ id: 31, code: 'LN-31', name: '라인 A' }]}
        statusNameOf={(value) => value}
        disabled={false}
        failures={[]}
        onAdd={() => {}}
        onChange={() => {}}
        onRemove={() => {}}
      />,
    );
    const editor = screen.getByRole('region', { name: t.workspace.editor });
    const inputName = t.fieldLabel(t.newRow(1), t.columns.plannedQty);
    await user.click(screen.getByRole('button', { name: t.workspace.unitMonth }));
    expect(document.querySelector('.erp-wo-week-range')).toHaveTextContent(
      /2026년 11월\s*11\.01 ~ 11\.30/,
    );
    const table = document.querySelector('.erp-wo-month-table') as HTMLElement;
    const days = table.querySelectorAll('.erp-wo-month-days > th');
    expect(days).toHaveLength(30);
    /* 날짜 머리는 숫자만 — 요일을 쓰지 않는다. */
    expect(days[1]).toHaveTextContent(/^2$/);
    expect(within(table).getByRole('columnheader', { name: '11월 2일' })).toBeVisible();
    /* 주 띠 — 11-02 가 든 주는 11월 1주. */
    expect(table.querySelector('.erp-wo-month-weeks')).toHaveTextContent('1주');
    const chip = within(table).getByRole('button', {
      name: `${t.workspace.selectPlan(t.newRow(1))}, 200 EA`,
    });
    expect(chip).toHaveTextContent(/^200$/);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    /* 칩을 다시 누르면 편집이 풀린다 — 주 보기와 같다. */
    await user.click(chip);
    expect(within(editor).queryByRole('textbox', { name: inputName })).toBeNull();
    /* 표 아래 주 합계 — 11-02 가 든 주에 200 EA. */
    expect(table.querySelector('.erp-wo-month-week-totals')).toHaveTextContent('200 EA');

    await user.click(screen.getByRole('button', { name: t.workspace.previousMonth }));
    expect(document.querySelector('.erp-wo-week-range')).toHaveTextContent('2026년 10월');
    expect(screen.getByText(t.workspace.outsideMonth)).toBeVisible();
    /* 주로 돌아가면 그 달 첫 주(오늘이 그 달이 아니면). */
    await user.click(screen.getByRole('button', { name: t.workspace.unitWeek }));
    expect(document.querySelector('.erp-wo-week-range')).toHaveTextContent(
      /10월 1주\s*09\.28 ~ 10\.04/,
    );
  });

  it('고른 계획을 다시 누르면 편집이 풀리고 첫 계획을 다시 고르지 않는다 — 보던 주는 그대로', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <PlanStep
        rows={initialRows()}
        orderQty={300}
        confirmedQty={0}
        uomLabel="EA"
        plantId={null}
        lines={[{ id: 31, code: 'LN-31', name: '라인 A' }]}
        statusNameOf={(value) => value}
        disabled={false}
        failures={[]}
        onAdd={() => {}}
        onChange={() => {}}
        onRemove={() => {}}
      />,
    );
    const editor = screen.getByRole('region', { name: t.workspace.editor });
    const inputName = t.fieldLabel(t.newRow(1), t.columns.plannedQty);
    expect(within(editor).getByRole('textbox', { name: inputName })).toBeVisible();
    expect(document.querySelector('.erp-wo-week-range')).toHaveTextContent(
      /11월 1주\s*11\.02 ~ 11\.08/,
    );

    const card = screen.getByRole('button', { name: t.workspace.selectPlan(t.newRow(1)) });
    await user.click(card);
    expect(within(editor).getByText(t.workspace.selectPrompt)).toBeVisible();
    expect(within(editor).queryByRole('textbox', { name: inputName })).toBeNull();
    /* 푼 뒤에도 보던 주에 머문다. */
    expect(document.querySelector('.erp-wo-week-range')).toHaveTextContent(
      /11월 1주\s*11\.02 ~ 11\.08/,
    );

    await user.click(card);
    expect(within(editor).getByRole('textbox', { name: inputName })).toBeVisible();
  });

  it('확정된 계획을 선택해도 편집이나 삭제를 허용하지 않는다', () => {
    const rows = initialRows().map((row) => ({
      ...row,
      confirmed: true,
      statusCode: 'CONFIRMED',
      isDirty: false,
    }));
    renderWithProviders(
      <PlanStep
        rows={rows}
        orderQty={200}
        confirmedQty={200}
        uomLabel="EA"
        plantId={null}
        lines={[]}
        statusNameOf={(value) => value}
        disabled={false}
        failures={[]}
        onAdd={() => {}}
        onChange={() => {}}
        onRemove={() => {}}
      />,
    );
    /* 확정 계획은 입력 칸 없이 값 목록으로 보이고, 제목도 「편집」이 아니다. */
    const editor = screen.getByRole('region', { name: '생산계획 상세' });
    expect(within(editor).queryByRole('textbox')).toBeNull();
    expect(within(editor).getByText(t.columns.planDate)).toBeVisible();
    expect(
      within(editor).queryByRole('button', { name: t.remove(t.newRow(1)) }),
    ).not.toBeInTheDocument();
  });
  it('복수 ERP W/O 중간에 삽입한 분할 행을 선택하고 마지막 다른 ERP W/O를 선택하지 않는다', async () => {
    const user = userEvent.setup();
    const Harness = () => {
      const [rows, setRows] = useState(() =>
        appendProductionPlanRow(initialRows(), 'other-order', {
          planDate: '2026-11-03',
          plannedQty: '100',
          bomId: '11',
          routingId: '21',
          plannedLineId: '31',
        }),
      );
      return (
        <PlanStep
          rows={rows}
          orderQty={300}
          confirmedQty={0}
          uomLabel="EA"
          plantId={null}
          lines={[]}
          statusNameOf={(code) => code}
          disabled={false}
          failures={[]}
          onAdd={() => {}}
          onChange={() => {}}
          onRemove={() => {}}
          onSplit={(source, parts) =>
            setRows((current) => {
              const reduced = changeProductionPlanRow(
                current,
                source.key,
                'plannedQty',
                parts[0]!.plannedQty,
              );
              const next = appendProductionPlanRow(reduced, 'split-middle', {
                ...source.draft,
                plannedQty: parts[1]!.plannedQty,
              });
              return [next[0]!, next[2]!, next[1]!];
            })
          }
        />
      );
    };
    renderWithProviders(<Harness />);
    await user.click(screen.getByText('계획 분할', { exact: true }));
    await user.clear(screen.getByRole('textbox', { name: '분할 후 계획 건수' }));
    await user.type(screen.getByRole('textbox', { name: '분할 후 계획 건수' }), '2');
    await user.click(screen.getByRole('button', { name: '분할 조건 적용' }));
    await user.clear(screen.getByRole('textbox', { name: '계획 1 생산량' }));
    await user.type(screen.getByRole('textbox', { name: '계획 1 생산량' }), '150');
    await user.clear(screen.getByRole('textbox', { name: '계획 2 생산량' }));
    await user.type(screen.getByRole('textbox', { name: '계획 2 생산량' }), '50');
    await user.click(screen.getByRole('button', { name: '분할 적용' }));
    expect(
      screen.getByRole('textbox', { name: t.fieldLabel(t.newRow(3), t.columns.plannedQty) }),
    ).toHaveValue('50');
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
