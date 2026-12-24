import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { EMPTY_SCOPED_FILTERS } from './department-list-pane';
import { workerFixtures } from './fixtures';
import { toPageView } from './pagination';
import type { ScopedFilters } from './types';
import { WorkerListPane } from './worker-list-pane';

const renderPane = (overrides: Partial<Parameters<typeof WorkerListPane>[0]> = {}) => {
  const onApplyFilters = vi.fn<(next: ScopedFilters) => void>();
  const onSelect = vi.fn<(workerId: number) => void>();
  const onChangePage = vi.fn<(page: number) => void>();

  render(
    <WorkerListPane
      workers={workerFixtures}
      isLoading={false}
      appliedFilters={EMPTY_SCOPED_FILTERS}
      onApplyFilters={onApplyFilters}
      departmentOptions={[{ value: '3001', label: 'SYN-DEPT-01 · 합성 부서 A' }]}
      optionsNotice={null}
      pageView={toPageView(
        { page: 1, size: 50, total: workerFixtures.length },
        workerFixtures.length,
      )}
      pageMeta={{ page: 1, size: 50, total: workerFixtures.length }}
      onChangePage={onChangePage}
      onChangePageSize={vi.fn()}
      selectedWorkerId={null}
      onSelect={onSelect}
      loadError={null}
      {...overrides}
    />,
  );

  return { onApplyFilters, onSelect, onChangePage, user: userEvent.setup() };
};

describe('WorkerListPane — 목록 표시', () => {
  it('사번을 누르면 그 작업자 번호를 알린다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByRole('button', { name: 'SYN-W-0002' }));

    expect(onSelect).toHaveBeenCalledWith(5002);
  });
});

describe('WorkerListPane — 조건', () => {
  it('검색어를 고치고 조회를 누르면 그 조건을 알린다', async () => {
    const { onApplyFilters, user } = renderPane();

    await user.type(screen.getByLabelText('작업자 검색'), 'SYN');
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ q: 'SYN', scopeId: '', includeInactive: false });
  });

  it('걸린 조건을 칩으로 겹쳐 적지 않고 초기화가 그 조건을 푼다', async () => {
    const { onApplyFilters, user } = renderPane({
      appliedFilters: { q: 'SYN', scopeId: '3001', includeInactive: false },
    });

    expect(screen.queryByText('부서: SYN-DEPT-01 · 합성 부서 A')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ q: '', scopeId: '', includeInactive: false });
  });
});
