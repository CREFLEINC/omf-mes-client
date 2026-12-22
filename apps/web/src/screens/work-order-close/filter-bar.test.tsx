import { messages } from '@omf-mes/i18n';
import type { SelectItems } from '@crefle/web-ui';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDateRange } from '../../test/date-picker';
import { WorkOrderCloseFilterBar, type WorkOrderCloseFilterValues } from './filter-bar';

const t = messages.workOrderClose.filter;
const applied: WorkOrderCloseFilterValues = {
  productionOrderId: '',
  itemQ: '',
  plannedStartFrom: '',
  plannedStartTo: '',
  statusCode: 'READY',
  judgmentCode: '',
  autoSettle: '',
};
const productionOrderOptions: SelectItems = [
  { value: 'plan-b', label: 'Synthetic plan B' },
  { value: 'plan-a', label: 'Synthetic plan A' },
];
const statusOptions: readonly { value: string; label: string }[] = [
  { value: 'READY', label: 'Ready' },
  { value: 'HOLD', label: 'Hold' },
];
const propsOf = (
  overrides: Partial<React.ComponentProps<typeof WorkOrderCloseFilterBar>> = {},
) => ({
  appliedFilters: applied,
  initialFilters: applied,
  productionOrderOptions,
  statusOptions,
  productionOrderDisabled: false,
  statusDisabled: false,
  onSearch: vi.fn(),
  onReset: vi.fn(),
  ...overrides,
});

const renderBar = (
  overrides: Partial<React.ComponentProps<typeof WorkOrderCloseFilterBar>> = {},
) => {
  const props = propsOf(overrides);
  return { ...props, ...render(<WorkOrderCloseFilterBar {...props} />) };
};

describe('WorkOrderCloseFilterBar', () => {
  it('uses the exact localized labels and validation copy', () => {
    expect(t).toEqual({
      pane: '마감 후보 조회 조건',
      productionOrder: 'ERP W/O',
      itemQ: '품목코드',
      itemQPlaceholder: '품목코드를 입력하세요',
      plannedStartFrom: '계획 시작일(부터)',
      plannedStartTo: '계획 시작일(까지)',
      status: '마감 상태',
      judgment: '판정',
      settlement: '자재 정산',
      autoSettle: '자동 정산',
      notFinalized: '자재 정산 전',
      consumptionMismatch: '정산 대기 (소모 불일치)',
      all: '전체',
      search: '조회',
      reset: '초기화',
      chipJudgment: expect.any(Function),
      chipSettlement: expect.any(Function),
      chipAutoSettle: expect.any(Function),
      statusRequired: '마감 상태를 선택해 주세요.',
      dateRange: '계획 시작일은 종료일보다 늦을 수 없습니다.',
      statusLookupLoading: '마감 상태 목록을 불러오는 중입니다.',
      statusLookupFailed: '마감 상태 목록을 불러오지 못했습니다.',
      statusLookupEmpty: '사용 가능한 마감 상태가 없습니다.',
      statusLookupTruncated: '마감 상태 목록을 일부만 불러와 조회할 수 없습니다.',
      inProgressStatusMissing:
        '진행 상태를 확인할 수 없어 조회할 수 없습니다. 새로고침해도 같으면 시스템 관리자에게 문의해 주세요.',
    });
  });

  it('keeps raw edits private until its semantic form submits once', async () => {
    const user = userEvent.setup();
    const { onSearch } = renderBar();
    expect(screen.getByRole('region', { name: t.pane })).toHaveClass(
      'work-order-close-filter-pane',
    );
    expect(screen.queryByRole('heading', { name: t.pane })).not.toBeInTheDocument();
    await pickDateRange(
      user,
      screen.getByLabelText(t.plannedStartFrom),
      screen.getByLabelText(t.plannedStartTo),
      '2026-08-01',
      '2026-08-02',
    );
    expect(onSearch).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: t.search }));
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith({
      ...applied,
      plannedStartFrom: '2026-08-01',
      plannedStartTo: '2026-08-02',
    });
  });

  it('품목코드 검색칸 — 친 글자는 Enter 로 조회할 때만 실리고, 지우기(×)는 칸만 비운다', async () => {
    const user = userEvent.setup();
    const { onSearch } = renderBar();
    const item = screen.getByRole('searchbox', { name: t.itemQ });
    expect(item).toHaveAttribute('placeholder', t.itemQPlaceholder);

    await user.type(item, 'SYN-ITEM');
    expect(onSearch).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith({ ...applied, itemQ: 'SYN-ITEM' });

    await user.click(screen.getByRole('button', { name: messages.common.clear }));
    expect(item).toHaveValue('');
    expect(onSearch).toHaveBeenCalledTimes(1);
  });

  it('submits once from the form and once from an explicit Search click', async () => {
    const user = userEvent.setup();
    const first = renderBar();
    const form = screen.getByRole('button', { name: t.search }).closest('form')!;
    fireEvent.submit(form);
    expect(first.onSearch).toHaveBeenCalledTimes(1);
    first.unmount();
    const second = renderBar();
    await user.click(screen.getByRole('button', { name: t.search }));
    expect(second.onSearch).toHaveBeenCalledTimes(1);
  });

  it('preserves draft for equal applied primitives and restores all fields when one changes', async () => {
    const user = userEvent.setup();
    const initial = {
      productionOrderId: 'plan-a',
      itemQ: '',
      plannedStartFrom: '2026-08-10',
      plannedStartTo: '2026-08-11',
      statusCode: 'READY',
      judgmentCode: '',
      autoSettle: '',
    };
    const props = propsOf({ appliedFilters: initial });
    const { rerender } = render(<WorkOrderCloseFilterBar {...props} />);
    await user.click(screen.getByRole('combobox', { name: t.productionOrder }));
    await user.click(screen.getByRole('option', { name: 'Synthetic plan B' }));
    await pickDateRange(
      user,
      screen.getByLabelText(t.plannedStartFrom),
      screen.getByLabelText(t.plannedStartTo),
      '2026-08-20',
      '2026-08-21',
    );
    await user.click(screen.getByRole('checkbox', { name: 'Hold' }));
    rerender(<WorkOrderCloseFilterBar {...props} appliedFilters={{ ...initial }} />);
    expect(screen.getByRole('combobox', { name: t.productionOrder })).toHaveTextContent(
      'Synthetic plan B',
    );
    expect(screen.getByLabelText(t.plannedStartFrom)).toHaveTextContent('2026-08-20');
    expect(screen.getByLabelText(t.plannedStartTo)).toHaveTextContent('2026-08-21');
    expect(screen.getByRole('checkbox', { name: 'Hold' })).toBeChecked();
    const next = { ...initial, plannedStartTo: '2026-08-31' };
    rerender(<WorkOrderCloseFilterBar {...props} appliedFilters={next} />);
    expect(screen.getByRole('combobox', { name: t.productionOrder })).toHaveTextContent(
      'Synthetic plan A',
    );
    expect(screen.getByLabelText(t.plannedStartFrom)).toHaveTextContent('2026-08-10');
    expect(screen.getByLabelText(t.plannedStartTo)).toHaveTextContent('2026-08-31');
    expect(screen.getByRole('checkbox', { name: 'Ready' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Hold' })).not.toBeChecked();
  });

  it('puts all before caller P/O options; status is one checkbox per caller option', async () => {
    const user = userEvent.setup();
    renderBar();
    await user.click(screen.getByRole('combobox', { name: t.productionOrder }));
    const productionOrders = screen.getAllByRole('option');
    expect(productionOrders).toHaveLength(3);
    expect(productionOrders[0]).toHaveAccessibleName(t.all);
    expect(productionOrders[1]).toHaveAccessibleName('Synthetic plan B');
    expect(productionOrders[2]).toHaveAccessibleName('Synthetic plan A');
    await user.keyboard('{Escape}');
    const statuses = within(screen.getByRole('group', { name: t.status })).getAllByRole('checkbox');
    expect(statuses).toHaveLength(2);
    expect(statuses[0]).toHaveAccessibleName('Ready');
    expect(statuses[1]).toHaveAccessibleName('Hold');
  });

  it('disables unavailable productionOrder choices without a note under the field', () => {
    const { container } = renderBar({ productionOrderDisabled: true });
    const select = screen.getByRole('combobox', { name: t.productionOrder });
    expect(select).toBeDisabled();
    expect(select).not.toHaveAccessibleDescription();
    expect(container.querySelector('.field-note')).toBeNull();
  });

  it.each([
    [{ statusDisabled: true }, 2],
    [{ statusOptions: [] }, 0],
  ] as const)('locks unavailable status checkboxes without a note (%o)', (props, count) => {
    const { container } = renderBar(props);
    const group = screen.getByRole('group', { name: t.status });
    const boxes = within(group).queryAllByRole('checkbox');
    expect(boxes).toHaveLength(count);
    for (const box of boxes) expect(box).toBeDisabled();
    expect(group).not.toHaveAccessibleDescription();
    expect(container.querySelector('.field-note')).toBeNull();
  });

  it.each([
    [{ ...applied, statusCode: '' }, t.statusRequired],
    [{ ...applied, plannedStartFrom: '2026-08-03', plannedStartTo: '2026-08-02' }, t.dateRange],
    [
      { ...applied, statusCode: '', plannedStartFrom: '2026-08-03', plannedStartTo: '2026-08-02' },
      `${t.statusRequired} ${t.dateRange}`,
    ],
  ] as const)('blocks invalid search with ordered reasons', (filters, reason) => {
    const { onSearch } = renderBar({ appliedFilters: filters });
    const search = screen.getByRole('button', { name: t.search });
    expect(search).toBeDisabled();
    expect(search).toHaveAccessibleDescription(reason);
    fireEvent.submit(search.closest('form')!);
    expect(onSearch).not.toHaveBeenCalled();
  });

  it.each([
    [{ ...applied, plannedStartFrom: '2026-08-02' }],
    [{ ...applied, plannedStartTo: '2026-08-02' }],
    [{ ...applied, plannedStartFrom: '2026-08-02', plannedStartTo: '2026-08-02' }],
  ] as const)('allows valid partial or equal dates', (filters) => {
    renderBar({ appliedFilters: filters });
    expect(screen.getByRole('button', { name: t.search })).toBeEnabled();
  });

  it('delegates reset without changing the local draft or adding actions', async () => {
    const user = userEvent.setup();
    const { onReset } = renderBar();
    expect(screen.queryByRole('button', { name: t.reset })).not.toBeInTheDocument();
    const start = screen.getByLabelText(t.plannedStartFrom);
    const end = screen.getByLabelText(t.plannedStartTo);
    await pickDateRange(user, start, end, '2026-08-01', '2026-08-02');
    await user.click(screen.getByRole('button', { name: t.reset }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(start).toHaveTextContent('2026-08-01');
    expect(end).toHaveTextContent('2026-08-02');
    expect(screen.getAllByRole('button')).toHaveLength(5);
  });

  it('걸린 조건이 처음 값과 다르면 고치지 않아도 「초기화」가 보인다', () => {
    renderBar({ appliedFilters: { ...applied, plannedStartTo: '2026-08-31' } });
    expect(screen.getByRole('button', { name: t.reset })).toBeVisible();
  });

  it('판정은 「조건 더보기」 안에 접혀 있고, P/O · 계획 시작일 · 마감 상태는 늘 보인다', async () => {
    const user = userEvent.setup();
    renderBar();
    const more = screen.getByRole('button', { name: messages.common.filterMore.open });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', { name: t.judgment })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: t.productionOrder })).toBeVisible();
    expect(screen.getByLabelText(t.plannedStartFrom)).toBeVisible();
    expect(screen.getByLabelText(t.plannedStartTo)).toBeVisible();
    expect(screen.getByRole('group', { name: t.status })).toBeVisible();
    expect(screen.queryByRole('combobox', { name: t.settlement })).not.toBeInTheDocument();

    await user.click(more);

    expect(screen.getByRole('combobox', { name: t.judgment })).toBeVisible();
    expect(screen.getByRole('combobox', { name: t.settlement })).toBeVisible();
    expect(screen.getByRole('button', { name: messages.common.filterMore.close })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('접힌 칸(판정)에 걸린 조건만 칩이 되고 ×가 그 조건만 풀어 조회한다', async () => {
    const user = userEvent.setup();
    const filters = {
      ...applied,
      productionOrderId: 'plan-a',
      plannedStartFrom: '2026-08-01',
      judgmentCode: 'UNDER',
      autoSettle: '',
    };
    const { onSearch } = renderBar({ appliedFilters: filters });

    expect(screen.getByText(t.chipJudgment('미달'))).toBeVisible();
    expect(screen.getAllByRole('button', { name: /조건 제거$/ })).toHaveLength(1);

    await user.click(
      screen.getByRole('button', {
        name: messages.common.filterMore.remove(t.chipJudgment('미달')),
      }),
    );
    expect(onSearch).toHaveBeenCalledWith({ ...filters, judgmentCode: '' });

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    expect(screen.queryByText(t.chipJudgment('미달'))).not.toBeInTheDocument();
  });

  it('판정을 골라 조회에 싣고, 마감을 체크하면 판정 칸을 막고 판정을 비운다', async () => {
    const user = userEvent.setup();
    const { onSearch } = renderBar({
      statusOptions: [...statusOptions, { value: 'CLOSED', label: 'Closed' }],
    });
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));

    await user.click(screen.getByRole('combobox', { name: t.judgment }));
    await user.click(screen.getByRole('option', { name: '미달' }));
    await user.click(screen.getByRole('button', { name: t.search }));
    expect(onSearch).toHaveBeenLastCalledWith(expect.objectContaining({ judgmentCode: 'UNDER' }));

    await user.click(screen.getByRole('checkbox', { name: 'Closed' }));
    const judgment = screen.getByRole('combobox', { name: t.judgment });
    expect(judgment).toBeDisabled();
    expect(judgment).not.toHaveAccessibleDescription();
    await user.click(screen.getByRole('button', { name: t.search }));
    expect(onSearch).toHaveBeenLastCalledWith(
      expect.objectContaining({ statusCode: 'READY,CLOSED', judgmentCode: '' }),
    );
  });

  it('자재 정산 「정산 전」은 마감을 체크하면 다른 상태와 함께 고르고, 「소모 불일치」는 마감 하나만일 때 · 칩 ×는 체크한 상태를 남긴다', async () => {
    const user = userEvent.setup();
    const options = [...statusOptions, { value: 'CLOSED', label: 'Closed' }];
    const { onSearch, unmount } = renderBar({ statusOptions: options });
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    const settlement = screen.getByRole('combobox', { name: t.settlement });
    expect(settlement).toBeDisabled();

    await user.click(screen.getByRole('checkbox', { name: 'Ready' }));
    await user.click(screen.getByRole('checkbox', { name: 'Closed' }));
    expect(settlement).toBeEnabled();
    await user.click(settlement);
    expect(screen.getByRole('option', { name: t.consumptionMismatch })).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: t.notFinalized }));
    await user.click(screen.getByRole('button', { name: t.search }));
    expect(onSearch).toHaveBeenLastCalledWith(
      expect.objectContaining({ statusCode: 'CLOSED:NOT_FINALIZED' }),
    );

    await user.click(screen.getByRole('checkbox', { name: 'Hold' }));
    expect(settlement).toBeEnabled();
    await user.click(screen.getByRole('button', { name: t.search }));
    expect(onSearch).toHaveBeenLastCalledWith(
      expect.objectContaining({ statusCode: 'HOLD,CLOSED:NOT_FINALIZED' }),
    );
    await user.click(settlement);
    expect(screen.queryByRole('option', { name: t.consumptionMismatch })).toBeNull();
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('checkbox', { name: 'Closed' }));
    expect(settlement).toBeDisabled();
    await user.click(screen.getByRole('button', { name: t.search }));
    expect(onSearch).toHaveBeenLastCalledWith(expect.objectContaining({ statusCode: 'HOLD' }));
    unmount();

    const second = renderBar({
      statusOptions: options,
      appliedFilters: { ...applied, statusCode: 'CLOSED:CONSUMPTION_MISMATCH' },
    });
    expect(screen.getByRole('checkbox', { name: 'Closed' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Ready' })).not.toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'Hold' }));
    await user.click(screen.getByRole('button', { name: t.search }));
    expect(second.onSearch).toHaveBeenLastCalledWith(
      expect.objectContaining({ statusCode: 'HOLD,CLOSED' }),
    );
    second.unmount();

    const third = renderBar({
      statusOptions: options,
      appliedFilters: { ...applied, statusCode: 'HOLD,CLOSED:NOT_FINALIZED' },
    });
    expect(screen.getByRole('checkbox', { name: 'Hold' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Closed' })).toBeChecked();
    const chip = t.chipSettlement(t.notFinalized);
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.remove(chip) }));
    expect(third.onSearch).toHaveBeenLastCalledWith(
      expect.objectContaining({ statusCode: 'HOLD,CLOSED' }),
    );
  });

  it('「소모 불일치」는 취소만 고르거나 마감과 취소를 함께 골라도 선택할 수 있고, 「정산 전」은 마감이 있을 때만 보인다', async () => {
    const user = userEvent.setup();
    const options = [
      ...statusOptions,
      { value: 'CLOSED', label: 'Closed' },
      { value: 'CANCELLED', label: 'Cancelled' },
    ];
    const { onSearch } = renderBar({ statusOptions: options });
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    const settlement = screen.getByRole('combobox', { name: t.settlement });
    await user.click(screen.getByRole('checkbox', { name: 'Ready' }));
    await user.click(screen.getByRole('checkbox', { name: 'Cancelled' }));
    expect(settlement).toBeEnabled();
    await user.click(settlement);
    expect(screen.queryByRole('option', { name: t.notFinalized })).toBeNull();
    await user.click(screen.getByRole('option', { name: t.consumptionMismatch }));
    await user.click(screen.getByRole('button', { name: t.search }));
    expect(onSearch).toHaveBeenLastCalledWith(
      expect.objectContaining({ statusCode: 'CANCELLED:CONSUMPTION_MISMATCH' }),
    );

    await user.click(screen.getByRole('checkbox', { name: 'Closed' }));
    expect(settlement).toHaveTextContent(t.consumptionMismatch);
    await user.click(screen.getByRole('button', { name: t.search }));
    expect(onSearch).toHaveBeenLastCalledWith(
      expect.objectContaining({
        statusCode: 'CLOSED:CONSUMPTION_MISMATCH,CANCELLED:CONSUMPTION_MISMATCH',
      }),
    );

    await user.click(screen.getByRole('checkbox', { name: 'Hold' }));
    await user.click(screen.getByRole('button', { name: t.search }));
    expect(onSearch).toHaveBeenLastCalledWith(
      expect.objectContaining({ statusCode: 'HOLD,CLOSED,CANCELLED' }),
    );
  });

  it('자동 정산은 마감이나 취소를 고를 때만 선택할 수 있고, 둘 다 풀면 비운다', async () => {
    const user = userEvent.setup();
    const { onSearch } = renderBar({
      statusOptions: [...statusOptions, { value: 'CLOSED', label: 'Closed' }],
    });
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    const autoSettle = screen.getByRole('combobox', { name: t.autoSettle });
    expect(autoSettle).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Closed' }));
    expect(autoSettle).toBeEnabled();
    await user.click(autoSettle);
    await user.click(screen.getByRole('option', { name: '정산 불가: 자재 부족' }));
    await user.click(screen.getByRole('button', { name: t.search }));
    expect(onSearch).toHaveBeenLastCalledWith(
      expect.objectContaining({ autoSettle: 'CONSUMPTION_SHORTAGE' }),
    );
    await user.click(screen.getByRole('checkbox', { name: 'Closed' }));
    await user.click(screen.getByRole('button', { name: t.search }));
    expect(onSearch).toHaveBeenLastCalledWith(expect.objectContaining({ autoSettle: '' }));
  });
});
