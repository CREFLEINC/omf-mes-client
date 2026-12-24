import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { WorkOrderPageView } from '../work-order/pagination';
import {
  WorkOrderCloseCandidateListPane,
  type WorkOrderCloseCandidateListPaneProps,
  type WorkOrderCloseCandidateRow,
} from './candidate-list-pane';

vi.mock('../../patterns/item-text');

const t = messages.workOrderClose.candidateList;

const page = (overrides: Partial<WorkOrderPageView> = {}): WorkOrderPageView => ({
  page: 2,
  size: 20,
  total: 45,
  rangeLabel: '21–40 / 전체 45건',
  canFirst: true,
  canPrev: true,
  canNext: true,
  isBeyondLast: false,
  ...overrides,
});

const row = (overrides: Partial<WorkOrderCloseCandidateRow> = {}): WorkOrderCloseCandidateRow => ({
  workOrderId: 701,
  workOrderNo: 'SYN-WO-ALPHA',
  plannedStartLabel: '2026-12-01 08:00',
  itemLabel: 'SYN-ITEM-ALPHA',
  statusLabel: '진행',
  quantityLabel: '12.5 SYN-EA',
  goodQtyLabel: '4 SYN-EA',
  achievementLabel: '32%',
  judgmentLabel: '미달',
  ...overrides,
});

const propsOf = (
  overrides: Partial<WorkOrderCloseCandidateListPaneProps> = {},
): WorkOrderCloseCandidateListPaneProps => ({
  rows: [row()],
  selectedWorkOrderId: null,
  isLoading: false,
  loadError: null,
  page: page(),
  onSelect: vi.fn(),
  onChangePage: vi.fn(),
  ...overrides,
});

const renderPane = (overrides: Partial<WorkOrderCloseCandidateListPaneProps> = {}) => {
  const props = propsOf(overrides);
  const result = render(<WorkOrderCloseCandidateListPane {...props} />);

  return { ...result, props, user: userEvent.setup() };
};

const bodyRows = (): HTMLElement[] =>
  within(screen.getByRole('table')).getAllByRole('row').slice(1);

describe('WorkOrderCloseCandidateListPane', () => {
  it('selects only through the W/O button with the stable ID exactly once', async () => {
    const { props, user } = renderPane({
      rows: [row(), row({ workOrderId: 702, workOrderNo: 'SYN-WO-BRAVO' })],
      selectedWorkOrderId: 701,
    });
    const firstRow = bodyRows()[0] as HTMLElement;
    const workOrder = within(firstRow).getByRole('button', {
      name: t.actions.select('SYN-WO-ALPHA'),
    });

    expect(within(firstRow).getAllByRole('button')).toEqual([workOrder]);
    expect(workOrder).toHaveAttribute('aria-current', 'true');
    expect(
      screen.getByRole('button', { name: t.actions.select('SYN-WO-BRAVO') }),
    ).not.toHaveAttribute('aria-current');
    await user.click(workOrder);
    expect(props.onSelect).toHaveBeenCalledTimes(1);
    expect(props.onSelect).toHaveBeenCalledWith(701);
  });

  it('일괄 마감 체크 칸 — 판정을 아는 줄만 체크하고, 머리 칸은 이 쪽 전체를 고른다(2026-12-10 안 B)', async () => {
    const onToggle = vi.fn();
    const onToggleAll = vi.fn();
    const known = row({ workOrderId: 701, workOrderNo: 'SYN-WO-ALPHA', judgmentCode: 'NORMAL' });
    const unknown = row({ workOrderId: 702, workOrderNo: 'SYN-WO-BRAVO', judgmentCode: null });
    const { user, props } = renderPane({
      rows: [known, unknown],
      check: { checkedIds: new Set(), onToggle, onToggleAll },
    });
    const batch = messages.workOrderClose.batch;

    expect(screen.getByRole('checkbox', { name: batch.check('SYN-WO-BRAVO') })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: batch.check('SYN-WO-ALPHA') }));
    expect(onToggle).toHaveBeenCalledWith(known, true);
    expect(props.onSelect).not.toHaveBeenCalled();
    await user.click(screen.getByRole('checkbox', { name: batch.checkAll }));
    expect(onToggleAll).toHaveBeenCalledWith([known], true);
  });
});
