import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { headerText } from '../../test/header-text';
import type { WorkOrderPageView } from '../work-order/pagination';
import {
  WorkOrderCloseCandidateListPane,
  type WorkOrderCloseCandidateListPaneProps,
  type WorkOrderCloseCandidateRow,
} from './candidate-list-pane';

vi.mock('../../patterns/item-text');

const t = messages.workOrderClose.candidateList;
const nav = messages.screenPatterns.pageNav;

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
  it('renders the close-candidate headers and preserves caller order', () => {
    renderPane({
      rows: [
        row({ workOrderId: 702, workOrderNo: 'SYN-WO-BRAVO' }),
        row({ workOrderId: 701, workOrderNo: 'SYN-WO-ALPHA' }),
      ],
    });

    expect(screen.getByRole('heading', { level: 2, name: t.pane })).toBeVisible();
    expect(screen.getByRole('table', { name: t.pane })).toBeInTheDocument();
    expect(
      within(screen.getByRole('table', { name: t.pane }))
        .getAllByRole('columnheader')
        .map(headerText),
    ).toEqual([
      '계획 시작',
      'MES W/O 번호',
      '상태',
      '품목코드',
      '품목명',
      '규격',
      '지시 수량',
      '양품',
      '달성률',
      '판정',
    ]);
    expect(bodyRows()[0]).toHaveTextContent('SYN-WO-BRAVO');
    expect(
      within(bodyRows()[0]!).getByRole('button', { name: 'SYN-WO-BRAVO 선택' }),
    ).toHaveTextContent('2026-12-01 08:00');
    expect(within(bodyRows()[1]!).getByRole('button', { name: 'SYN-WO-ALPHA 선택' })).toBeVisible();
  });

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

  it('changes the current marker only when caller selection props change', () => {
    const rows = [row(), row({ workOrderId: 702, workOrderNo: 'SYN-WO-BRAVO' })];
    const { rerender } = renderPane({ rows, selectedWorkOrderId: 701 });
    const alpha = screen.getByRole('button', { name: t.actions.select('SYN-WO-ALPHA') });
    const bravo = screen.getByRole('button', { name: t.actions.select('SYN-WO-BRAVO') });

    expect(alpha).toHaveAttribute('aria-current', 'true');
    expect(bravo).not.toHaveAttribute('aria-current');
    rerender(<WorkOrderCloseCandidateListPane {...propsOf({ rows, selectedWorkOrderId: 702 })} />);
    expect(alpha).not.toHaveAttribute('aria-current');
    expect(bravo).toHaveAttribute('aria-current', 'true');
  });

  it('keeps the focused W/O button when an earlier caller row disappears', async () => {
    const alphaRow = row({ workOrderId: 701, workOrderNo: 'SYN-WO-ALPHA' });
    const { rerender, user } = renderPane({
      rows: [row({ workOrderId: 702, workOrderNo: 'SYN-WO-BRAVO' }), alphaRow],
    });
    const alpha = screen.getByRole('button', { name: t.actions.select('SYN-WO-ALPHA') });

    await user.click(alpha);
    expect(alpha).toHaveFocus();
    rerender(<WorkOrderCloseCandidateListPane {...propsOf({ rows: [alphaRow] })} />);
    expect(screen.getByRole('button', { name: t.actions.select('SYN-WO-ALPHA') })).toHaveFocus();
  });

  it.each([null, '', '   '])('uses the localized item fallback for a blank label', (itemLabel) => {
    renderPane({ rows: [row({ itemLabel })] });

    expect(screen.getByText(t.values.missingItem)).toBeVisible();
  });

  it('renders the prepared quantity label without changing it', () => {
    renderPane({ rows: [row({ quantityLabel: 'SYN-QUANTITY-AS-SUPPLIED' })] });

    expect(screen.getByText('SYN-QUANTITY-AS-SUPPLIED')).toBeVisible();
  });

  it('prioritizes error over loading, stale rows, and navigation', () => {
    renderPane({
      loadError: <p>SYNTHETIC LOAD ERROR</p>,
      isLoading: true,
    });

    expect(screen.getByText('SYNTHETIC LOAD ERROR')).toBeVisible();
    expect(screen.queryByRole('status', { name: t.loading })).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('navigation', { name: nav.label })).toBeNull();
  });

  it('shows localized loading without stale rows or navigation', () => {
    renderPane({ isLoading: true });

    expect(screen.getByRole('status', { name: t.loading })).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('navigation', { name: nav.label })).toBeNull();
  });

  it('keeps navigation with the normal empty guidance', () => {
    renderPane({ rows: [] });

    expect(screen.getByText(t.empty.title)).toBeVisible();
    expect(screen.getByText(t.empty.description)).toBeVisible();
    expect(screen.queryByText(t.empty.beyondTitle)).toBeNull();
    expect(screen.getByRole('navigation', { name: nav.label })).toBeVisible();
  });

  it('keeps navigation with distinct beyond-last recovery guidance', () => {
    renderPane({ rows: [], page: page({ isBeyondLast: true }) });

    expect(screen.getByText(t.empty.beyondTitle)).toBeVisible();
    expect(screen.getByText(t.empty.beyondDescription)).toBeVisible();
    expect(screen.queryByText(t.empty.title)).toBeNull();
    expect(screen.getByRole('navigation', { name: nav.label })).toBeVisible();
  });

  it('passes the supplied page view through and delegates exact navigation targets', async () => {
    const { props, user } = renderPane({
      page: page({ page: 4, total: 100, rangeLabel: '61–80 / 전체 100건' }),
    });

    expect(screen.getByText(nav.total(100))).toBeVisible();
    expect(screen.getByText(nav.position(4, 5))).toBeVisible();
    await user.click(screen.getByRole('button', { name: nav.first }));
    await user.click(screen.getByRole('button', { name: nav.prev }));
    await user.click(screen.getByRole('button', { name: nav.next }));
    expect(props.onChangePage).toHaveBeenNthCalledWith(1, 1);
    expect(props.onChangePage).toHaveBeenNthCalledWith(2, 3);
    expect(props.onChangePage).toHaveBeenNthCalledWith(3, 5);
  });

  it('출고 취소 대기 칩을 이름으로 보여 준다', () => {
    renderPane({
      rows: [row({ finalizeChip: 'NOT_FINALIZED', consumptionChip: 'ISSUE_CANCEL_PENDING' })],
    });

    expect(screen.getByText('출고 취소 대기')).toBeVisible();
    expect(screen.queryByText('ISSUE_CANCEL_PENDING')).toBeNull();
  });

  it('does not add filter or input controls', () => {
    renderPane();

    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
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

  it('자동 정산 열은 값이 있는 줄이 있을 때만 보이고 올리면 품목까지 보여 준다', async () => {
    const first = renderPane();
    expect(screen.queryByText(t.fields.autoSettle)).toBeNull();
    first.unmount();
    const { user } = renderPane({
      rows: [
        row({
          finalizeChip: 'NOT_FINALIZED',
          autoSettle: { text: '자재 부족 1품목', hint: '자재 부족: AD-1 2 EA', tone: 'blocked' },
        }),
        row({ workOrderId: 702, workOrderNo: 'SYN-WO-BRAVO' }),
      ],
    });
    expect(screen.getByText(t.fields.autoSettle)).toBeVisible();
    expect(
      within(screen.getByRole('table')).getAllByRole('columnheader').map(headerText).slice(0, 5),
    ).toEqual(['계획 시작', 'MES W/O 번호', '상태', '자동 정산', '품목코드']);
    expect(screen.queryByText(t.finalizeChips.notFinalized)).toBeNull();
    await user.hover(screen.getByText('자재 부족 1품목'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('자재 부족: AD-1 2 EA');
  });
});
