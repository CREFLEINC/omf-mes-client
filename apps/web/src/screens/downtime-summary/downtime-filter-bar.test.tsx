import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DowntimeFilterBar, type DowntimeFilterBarProps } from './downtime-filter-bar';
import { EMPTY_FILTERS } from './filters';

const t = messages.downtimeSummary;
const more = messages.common.filterMore;

const PERIOD = { from: '2026-10-22', to: '2026-11-20' };

const renderBar = (overrides: Partial<DowntimeFilterBarProps> = {}) => {
  const props: DowntimeFilterBarProps = {
    appliedPeriod: PERIOD,
    appliedFilters: EMPTY_FILTERS,
    defaultPeriod: PERIOD,
    plantOptions: [{ value: '11', label: '제1공장' }],
    equipmentGroupOptions: [{ value: '21', label: '사출' }],
    equipmentOptions: [],
    onSearch: vi.fn(),
    onReset: vi.fn(),
    ...overrides,
  };
  const result = render(<DowntimeFilterBar {...props} />);

  return { ...result, ...props, user: userEvent.setup() };
};

describe('DowntimeFilterBar — 조건 더보기(C-6)', () => {
  it('접힌 공장에 걸린 조건만 칩이 되고 × 가 공장만 풀어 다시 조회한다', async () => {
    const applied = { plant: '11', equipmentGroup: '21', equipment: '' };
    const { onSearch, user } = renderBar({ appliedFilters: applied });

    expect(screen.getByText(t.filters.chipPlant('제1공장'))).toBeVisible();
    expect(screen.getAllByRole('button', { name: /조건 제거$/ })).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: more.remove(t.filters.plant) }));

    expect(onSearch).toHaveBeenCalledWith(PERIOD, { ...applied, plant: '' });
  });
});
