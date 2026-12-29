import { messages } from '@omf-mes/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDateRange } from '../../test/date-picker';
import type { PagedSource } from '../../patterns/select';
import { WorkOrderCloseFilterBar, type WorkOrderCloseFilterValues } from './filter-bar';

const t = messages.workOrderClose.filter;
const applied: WorkOrderCloseFilterValues = {
  productionOrderId: '',
  itemQ: '',
  plannedStartFrom: '',
  plannedStartTo: '',
  statusCode: 'READY',
  judgmentCode: '',
  needsCheckOnly: false,
};
const productionOrderSource: PagedSource = {
  queryKey: ['production-orders'],
  fetchPage: () => Promise.resolve({ options: [], total: 0 }),
};
const statusOptions: readonly { value: string; label: string }[] = [
  { value: 'READY', label: 'Ready' },
  { value: 'HOLD', label: 'Hold' },
];
const propsOf = (
  overrides: Partial<React.ComponentProps<typeof WorkOrderCloseFilterBar>> = {},
) => ({
  appliedFilters: applied,
  initialFilters: applied,
  productionOrderSource,
  statusOptions,
  statusDisabled: false,
  onSearch: vi.fn(),
  onReset: vi.fn(),
  ...overrides,
});

const renderBar = (
  overrides: Partial<React.ComponentProps<typeof WorkOrderCloseFilterBar>> = {},
) => {
  const props = propsOf(overrides);
  return {
    ...props,
    ...render(<WorkOrderCloseFilterBar {...props} />, {
      wrapper: ({ children }) => (
        <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
      ),
    }),
  };
};

describe('WorkOrderCloseFilterBar', () => {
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

  it('접힌 칸(판정)에 걸린 조건만 칩이 되고 ×가 그 조건만 풀어 조회한다', async () => {
    const user = userEvent.setup();
    const filters = {
      ...applied,
      productionOrderId: 'plan-a',
      plannedStartFrom: '2026-08-01',
      judgmentCode: 'UNDER',
      needsCheckOnly: false,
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
});
