import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDateRange } from '../../test/date-picker';
import { DEFAULT_FILTERS, type ReceiptFilters } from './filters';
import { GrFilterBar, type GrFilterBarProps } from './gr-filter-bar';

const t = messages.disposalIssue;

const WAREHOUSE_LABEL = 'SAMPLE-WH-01 · 합성 폐기창고 가';
const OTHER_WAREHOUSE_LABEL = 'SAMPLE-WH-02 · 합성 자재창고 나';

const baseProps = (overrides: Partial<GrFilterBarProps> = {}): GrFilterBarProps => ({
  appliedFilters: DEFAULT_FILTERS,
  warehouseOptions: [
    { value: '9701', label: WAREHOUSE_LABEL },
    { value: '9702', label: OTHER_WAREHOUSE_LABEL },
  ],
  receiptTypeOptions: [],
  statusOptions: [],
  chipNames: { warehouse: WAREHOUSE_LABEL },
  onSearch: vi.fn(),
  onRemoveFilter: vi.fn(),
  onReset: vi.fn(),
  ...overrides,
});

const renderBar = (overrides: Partial<GrFilterBarProps> = {}) => {
  const props = baseProps(overrides);
  const result = render(<GrFilterBar {...props} />);

  return { ...props, ...result, user: userEvent.setup() };
};

const startTrigger = (): HTMLElement => screen.getByLabelText(t.fields.periodFrom);
const endTrigger = (): HTMLElement => screen.getByLabelText(t.fields.periodTo);

describe('GrFilterBar — 모아서 적용', () => {
  it('입력만으로는 조회하지 않는다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.fields.q), 'GR');

    expect(onSearch).not.toHaveBeenCalled();
  });

  it('조회를 누르면 지금 고친 조건이 통째로 나간다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.fields.q), 'GR-2026');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith({ ...DEFAULT_FILTERS, q: 'GR-2026' });
  });

  it('기간을 시작일 · 종료일 두 칸에서 고르고 조회에 함께 싣는다', async () => {
    const { onSearch, user } = renderBar();

    await pickDateRange(user, startTrigger(), endTrigger(), '2026-08-01', '2026-08-05');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith({
      ...DEFAULT_FILTERS,
      from: '2026-08-01',
      to: '2026-08-05',
    });
  });
});

describe('GrFilterBar — 초기화', () => {
  it('초기화가 아직 조회하지 않은 기간까지 비운다', async () => {
    const { onReset, user } = renderBar();

    await pickDateRange(user, startTrigger(), endTrigger(), '2026-08-01', '2026-08-05');

    expect(startTrigger().textContent).toContain('2026-08-01');
    expect(endTrigger().textContent).toContain('2026-08-05');

    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    expect(startTrigger().textContent).not.toContain('2026-08-01');
    expect(endTrigger().textContent).not.toContain('2026-08-05');
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});

describe('GrFilterBar — 조건 칩', () => {
  const applied: ReceiptFilters = {
    warehouse: '9701',
    from: '2026-08-01',
    to: '2026-08-05',
    receiptType: 'SAMPLE_TY_A',
    status: 'SAMPLE_ST_A',
    q: 'GR-2026',
  };

  it('×가 그 조건 하나만 푼다', async () => {
    const { onRemoveFilter, user } = renderBar({ appliedFilters: applied });

    await user.click(screen.getByRole('button', { name: t.filters.chipRemoveStatus }));

    expect(onRemoveFilter).toHaveBeenCalledWith('status');
  });
});
