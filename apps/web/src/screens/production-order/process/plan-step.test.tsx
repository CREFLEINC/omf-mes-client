import { useState } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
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
    /* 다른 주의 계획은 주마다 묶어 수량을 더한다(사용자 지시 2026-12-03). */
    expect(screen.getByRole('button', { name: '11월 1주 (250 EA)' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: t.workspace.grid }));
    expect(screen.getByRole('textbox', { name: inputName })).toHaveValue('250');
    expect(fetch.mock.calls.every(([request]) => (request as Request).method === 'GET')).toBe(true);
  });

  it('계획일이 지난 계획이 여럿이면 건수를 보이고, [계획일 수정]은 그 계획의 계획일 달력을 바로 연다(사용자 지시 2026-12-08)', async () => {
    const user = userEvent.setup();
    const pastRows = () => {
      const first = appendProductionPlanRow([], 'past-1', {
        planDate: '2020-01-06',
        plannedQty: '100',
        plannedLineId: '31',
        bomId: '11',
        routingId: '21',
      });
      return appendProductionPlanRow(first, 'past-2', {
        planDate: '2020-01-07',
        plannedQty: '100',
        plannedLineId: '31',
        bomId: '11',
        routingId: '21',
      });
    };
    const Harness = () => {
      const [rows, setRows] = useState(pastRows);
      return (
        <PlanStep
          rows={rows}
          orderQty={200}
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
    renderWithProviders(<Harness />, { fetch: vi.fn() });
    expect(
      screen.getByText('계획일이 지난 계획이 2건 있습니다. 오늘 이후 날짜로 수정해 주세요.'),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: '계획일 수정' }));
    expect(screen.queryByRole('grid')).toBeNull();
    expect(await screen.findByRole('grid')).toBeVisible();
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
    expect(table).toHaveClass('is-sheet');
    expect(within(table).getByRole('rowheader', { name: '라인 A' })).toHaveAttribute(
      'rowspan',
      '2',
    );
    const shiftHeads = await within(table).findAllByRole('rowheader', { name: /DAY|NIGHT/ });
    expect(shiftHeads.map((th) => th.textContent)).toEqual(['DAY', 'NIGHT']);
    expect(document.querySelector('.erp-wo-week-shifts')).toHaveTextContent(
      'DAY 07:00~20:00, NIGHT 20:00~07:00',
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
    const holiday = await within(table).findByText('휴일');
    expect(within(table).getAllByText('휴일')).toHaveLength(1);
    expect(holiday.closest('td')).toHaveAttribute('rowspan', '2');
    const head = table.querySelector('thead') as HTMLElement;
    expect(within(head).getByText('11.08 일')).toHaveClass('is-rest');
    expect(within(head).getByText('11.02 월')).not.toHaveClass('is-rest');
    const totals = table.querySelector('tfoot') as HTMLElement;
    expect(within(totals).getByRole('rowheader', { name: '일 합계' })).toBeVisible();
    expect(within(totals).getAllByRole('cell')[0]).toHaveTextContent('300 EA');
    expect(document.querySelector('.erp-wo-plan-total')).toBeNull();
    expect(within(head).getByText(t.workspace.weekTotal)).toBeVisible();
    expect(dayRow!.querySelector('.erp-wo-week-row-total')).toHaveTextContent('200');
    expect(nightRow!.querySelector('.erp-wo-week-row-total')).toHaveTextContent('100');
    expect(within(totals).getAllByRole('cell').at(-1)).toHaveTextContent('300 EA');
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
      if (url.pathname === '/mdm/items/1')
        return jsonResponse({ item: { itemCode: 'ITEM-1', itemName: '다른 품목' } });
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
    expect(screen.queryByRole('button', { name: '11.03 라인 A DAY 계획 추가' })).toBeNull();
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

  it('고른 계획의 생산량이 LOT 크기 배수가 아니면 안내하고, 남은 자투리 계획에는 안내하지 않는다', () => {
    const step = (orderQty: number, lotSize: number | null) => (
      <PlanStep
        rows={initialRows()}
        orderQty={orderQty}
        confirmedQty={0}
        uomLabel="EA"
        plantId={null}
        lines={[{ id: 31, code: 'LN-31', name: '라인 A' }]}
        distributionLotSize={lotSize}
        statusNameOf={(value) => value}
        disabled={false}
        failures={[]}
        onAdd={() => {}}
        onChange={() => {}}
        onRemove={() => {}}
      />
    );
    const notice = /LOT 크기 .*의 배수가 아닙니다/;
    const { unmount } = renderWithProviders(step(1000, 150), { fetch: vi.fn() });
    expect(screen.getByText(notice)).toHaveTextContent('가까운 배수는 150 또는 300입니다.');
    unmount();
    const leftover = renderWithProviders(step(200, 300), { fetch: vi.fn() });
    expect(screen.queryByText(notice)).toBeNull();
    leftover.unmount();
    renderWithProviders(step(1000, null), { fetch: vi.fn() });
    expect(screen.queryByText(notice)).toBeNull();
  });

  it('이 ERP W/O 계획이 있는 라인을 다른 라인보다 위에 두고 라인 이름과 교대를 강조한다', () => {
    const fetch = vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      if (url.pathname === '/planning/working-days:resolve') return planningDaysResponse(request);
      return jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } });
    });
    renderWithProviders(
      <PlanStep
        rows={initialRows()}
        orderQty={300}
        confirmedQty={0}
        uomLabel="EA"
        plantId={7}
        lines={[
          { id: 30, code: 'LN-30', name: '라인 Z' },
          { id: 31, code: 'LN-31', name: '라인 A' },
          { id: 32, code: 'LN-32', name: '라인 B' },
        ]}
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
    const table = document.querySelector('.erp-wo-week-table') as HTMLElement;
    expect(
      [...table.querySelectorAll('.erp-wo-week-line-name')].map((th) => th.textContent),
    ).toEqual(['라인 A', '라인 Z', '라인 B']);
    expect(
      [...table.querySelectorAll('th.is-planned')].map((th) => th.className.split(' ')[0]),
    ).toEqual(['erp-wo-week-line-name', 'erp-wo-week-shift']);
    expect(table.querySelector('th.is-planned')).toHaveTextContent('라인 A');
  });

  it('달력 칸에서 계획을 넣은 라인은 보던 자리에 두고, 추천 라인을 위에 나누어 보이며 라인을 검색한다(omf-all-around#529)', async () => {
    const user = userEvent.setup();
    const page = (items: unknown[]) =>
      jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
    const fetch = vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      if (url.pathname === '/planning/working-days:resolve') return planningDaysResponse(request);
      if (url.pathname === '/mdm/shifts')
        return page([
          {
            shiftId: 41,
            plantId: 7,
            shiftCode: 'D',
            shiftName: '교대',
            startTime: '07:00:00',
            endTime: '20:00:00',
            crossesMidnight: false,
            isActive: true,
          },
        ]);
      return page([]);
    });
    const lines = [
      { id: 30, code: 'LN-30', name: '라인 Z' },
      { id: 31, code: 'LN-31', name: '라인 A' },
      { id: 32, code: 'LN-32', name: '라인 B' },
      { id: 33, code: 'LN-33', name: '라인 C' },
      { id: 34, code: 'LN-34', name: '라인 D', recommended: true },
    ];
    const Harness = () => {
      const [rows, setRows] = useState(initialRows);
      return (
        <PlanStep
          rows={rows}
          orderQty={300}
          confirmedQty={0}
          uomLabel="EA"
          plantId={7}
          lines={lines}
          statusNameOf={(value) => value}
          disabled={false}
          failures={[]}
          onAdd={() => {}}
          onAddAt={(slot) =>
            setRows((current) =>
              appendProductionPlanRow(current, 'new-2', {
                bomId: '11',
                routingId: '21',
                planDate: slot.planDate,
                plannedLineId: slot.lineId,
                plannedShiftId: slot.shiftId,
                plannedQty: slot.qty,
              }),
            )
          }
          onChange={() => {}}
          onRemove={() => {}}
        />
      );
    };
    renderWithProviders(<Harness />, { fetch });
    const names = () =>
      [...document.querySelectorAll('.erp-wo-week-line-name')].map((th) => th.textContent);
    expect(names()).toEqual(['라인 A', '라인 D', '라인 Z', '라인 B', '라인 C']);

    await user.click(await screen.findByRole('button', { name: '11.03 라인 C 교대 계획 추가' }));
    await user.type(
      screen.getByRole('textbox', { name: '11.03 라인 C 교대 생산량 (EA)' }),
      '{Enter}',
    );

    await waitFor(() =>
      expect(document.querySelectorAll('.erp-wo-week-line-name.is-planned')).toHaveLength(2),
    );
    expect(names()).toEqual(['라인 A', '라인 D', '라인 Z', '라인 B', '라인 C']);

    const sections = () =>
      [...document.querySelectorAll('.erp-wo-line-section')].map((row) => row.textContent);
    expect(sections()).toEqual([
      `${t.workspace.recommendedTitle}${t.workspace.recommendedNote(1)}`,
      t.workspace.otherLines,
    ]);

    const search = screen.getByRole('searchbox', { name: t.workspace.lineSearch });
    await user.type(search, 'ln-33');
    expect(names()).toEqual(['라인 C']);
    expect(sections()).toEqual([t.workspace.otherLines]);
    await user.clear(search);
    await user.type(search, '없는 라인');
    expect(names()).toEqual([]);
    expect(screen.getByText(t.workspace.lineSearchEmpty)).toBeVisible();
    await user.clear(search);
    expect(names()).toHaveLength(5);

    const weekSections = sections();
    await user.click(screen.getByRole('button', { name: t.workspace.unitMonth }));
    expect(document.querySelector('.erp-wo-month-table')).toBeInTheDocument();
    expect(sections()).toEqual(weekSections);

    await user.click(screen.getByRole('combobox', { name: t.columns.line }));
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('라인 D'),
        expect.stringContaining('라인 Z'),
      ]),
    );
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
    expect(days[1]).toHaveTextContent(/^2$/);
    expect(within(table).getByRole('columnheader', { name: '11월 2일' })).toBeVisible();
    expect(table.querySelector('.erp-wo-month-weeks')).toHaveTextContent('1주');
    const chip = within(table).getByRole('button', {
      name: `${t.workspace.selectPlan(t.newRow(1))}, 200 EA`,
    });
    expect(chip).toHaveTextContent(/^200$/);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    await user.click(chip);
    expect(within(editor).queryByRole('textbox', { name: inputName })).toBeNull();
    expect(table.querySelector('.erp-wo-month-week-totals')).toHaveTextContent('200 EA');
    expect(table.querySelectorAll('td.is-past')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: t.workspace.previousMonth }));
    expect(document.querySelector('.erp-wo-week-range')).toHaveTextContent('2026년 10월');
    expect(screen.getByText(t.workspace.outsideMonth)).toBeVisible();
    const october = document.querySelector('.erp-wo-month-table') as HTMLElement;
    expect(october.querySelectorAll('tbody td.is-past')).toHaveLength(31);
    await user.click(screen.getByRole('button', { name: t.workspace.unitWeek }));
    expect(document.querySelector('.erp-wo-week-range')).toHaveTextContent(
      /10월 1주\s*09\.28 ~ 10\.04/,
    );
    const pastDays = document.querySelectorAll('.erp-wo-week-table td.erp-wo-past-day');
    expect(pastDays).toHaveLength(7);
    pastDays.forEach((cell) => expect(cell).toHaveTextContent(''));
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
