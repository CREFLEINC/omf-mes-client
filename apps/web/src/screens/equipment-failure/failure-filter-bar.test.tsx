import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { FailureFilterBar, type FailureFilterBarProps } from './failure-filter-bar';
import { DEFAULT_FILTERS } from './filters';

const t = messages.equipmentFailure;
const more = messages.common.filterMore;

const renderBar = (overrides: Partial<FailureFilterBarProps> = {}) => {
  const props: FailureFilterBarProps = {
    appliedFilters: DEFAULT_FILTERS,
    equipmentOptions: [],
    onSearch: vi.fn(),
    onReset: vi.fn(),
    ...overrides,
  };
  const result = render(<FailureFilterBar {...props} />);

  return { ...result, ...props, user: userEvent.setup() };
};

describe('FailureFilterBar — 조건 더보기(C-6)', () => {
  it('접힌 체크칸에 걸린 조건만 칩이 되고 × 가 그 조건만 풀어 다시 조회한다', async () => {
    const { onSearch, user } = renderBar({
      appliedFilters: { ...DEFAULT_FILTERS, status: 'RECEIVED', withoutOrder: true },
    });

    expect(screen.getByRole('button', { name: more.remove(t.filters.openOnly) })).toBeVisible();
    expect(screen.getAllByRole('button', { name: /조건 제거$/ })).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: more.remove(t.filters.withoutOrder) }));

    expect(onSearch).toHaveBeenCalledWith({
      ...DEFAULT_FILTERS,
      status: 'RECEIVED',
      withoutOrder: false,
    });
  });
});
