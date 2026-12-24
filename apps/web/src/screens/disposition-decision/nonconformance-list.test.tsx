import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { DispositionLookup } from './lookups';
import { NonconformanceList, type NonconformanceListProps } from './nonconformance-list';
import type { NonconformanceRow } from './types';

vi.mock('../../patterns/item-text');

const t = messages.dispositionDecision;

const items = (): DispositionLookup => ({
  entries: [{ value: '5001', label: 'SYNTH-ITEM-1 · 합성 품목', isActive: true }],
  truncated: false,
  isError: false,
  isLoading: false,
});

const rows: NonconformanceRow[] = [
  {
    nonconformanceId: 41,
    nonconformanceNo: 'NC-TEST-0041',
    itemId: 5001,
    severityCode: 'CODE-B',
    statusCode: 'CODE-C',
    openedAt: '2026-08-12T09:00:00+07:00',
    openedAtText: '2026-08-12',
    affectedQtyText: '320',
    uomId: 10,
    dispositionProgressCode: 'PARTIAL',
  },
  {
    nonconformanceId: 42,
    nonconformanceNo: 'NC-TEST-0042',
    itemId: 9999,
    severityCode: 'CODE-B',
    statusCode: 'CODE-C',
    openedAt: '2026-08-11T09:00:00+07:00',
    openedAtText: '2026-08-11',
    affectedQtyText: t.values.unknownQty,
    uomId: 10,
    dispositionProgressCode: 'NOT_STARTED',
  },
];

const codes = (pairs: [string, string][]): DispositionLookup => ({
  entries: pairs.map(([value, label]) => ({ value, label, isActive: true })),
  truncated: false,
  isError: false,
  isLoading: false,
});

const baseProps = (): NonconformanceListProps => ({
  rows,
  items: items(),
  uoms: codes([['10', 'EA']]),
  severity: codes([['CODE-B', '합성 심각도 B']]),
  status: codes([['CODE-C', '합성 상태 C']]),
  isLoading: false,
  error: null,
  meta: { page: 1, size: 20, total: rows.length },
  page: {
    page: 1,
    canPrev: false,
    canNext: true,
    isBeyondLast: false,
    rangeLabel: t.page.range(1, 2, 5),
  },
  selectedId: null,
  onSelect: vi.fn(),
  onChangePage: vi.fn(),
  onChangeSize: vi.fn(),
});

const renderList = (overrides: Partial<NonconformanceListProps> = {}) => {
  const props = { ...baseProps(), ...overrides };
  return { ...render(<NonconformanceList {...props} />), props, user: userEvent.setup() };
};

describe('NonconformanceList', () => {
  it('행을 고르면 식별자로 알린다', async () => {
    const { props, user } = renderList();

    await user.click(screen.getByRole('button', { name: 'NC-TEST-0041' }));

    expect(props.onSelect).toHaveBeenCalledWith(41);
  });

  it('행 어디를 눌러도 그 행을 고른다', async () => {
    const { props, user } = renderList();

    await user.click(screen.getByText('320 EA'));

    expect(props.onSelect).toHaveBeenCalledWith(41);
  });

  it('마지막 쪽을 넘어서면 첫 쪽으로 돌아갈 길을 준다', async () => {
    const { props, user } = renderList({
      rows: [],
      page: { ...baseProps().page, isBeyondLast: true },
    });

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    expect(props.onChangePage).toHaveBeenCalledWith(1);
  });
});
