import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { indexById, orderForGrouping } from './department-hierarchy';
import { DepartmentListPane, EMPTY_SCOPED_FILTERS } from './department-list-pane';
import { toDepartmentRows } from './department-mappers';
import { departmentFixtures } from './fixtures';
import { toPageView } from './pagination';
import type { ScopedFilters } from './types';

const defaultRows = toDepartmentRows(departmentFixtures);

const renderPane = (overrides: Partial<Parameters<typeof DepartmentListPane>[0]> = {}) => {
  const onApplyFilters = vi.fn<(next: ScopedFilters) => void>();
  const onSelect = vi.fn<(departmentId: number) => void>();
  const onChangePage = vi.fn<(page: number) => void>();

  const { rows: givenRows, byId: givenById, ...rest } = overrides;
  const sourceRows = givenRows ?? defaultRows;
  const byId = givenById ?? indexById(sourceRows);

  render(
    <DepartmentListPane
      rows={orderForGrouping(sourceRows, byId)}
      byId={byId}
      isLoading={false}
      appliedFilters={EMPTY_SCOPED_FILTERS}
      onApplyFilters={onApplyFilters}
      businessUnitOptions={[{ value: '4001', label: 'SYN-BU-01 · 합성 사업부 A' }]}
      optionsNotice={null}
      pageView={toPageView({ page: 1, size: 50, total: sourceRows.length }, sourceRows.length)}
      pageMeta={{ page: 1, size: 50, total: sourceRows.length }}
      onChangePage={onChangePage}
      onChangePageSize={vi.fn()}
      selectedDepartmentId={null}
      onSelect={onSelect}
      loadError={null}
      {...rest}
    />,
  );

  return { onApplyFilters, onSelect, onChangePage, user: userEvent.setup() };
};

describe('DepartmentListPane — 목록 표시', () => {
  it('부서코드를 누르면 그 부서 번호를 알린다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByRole('button', { name: 'SYN-DEPT-03' }));

    expect(onSelect).toHaveBeenCalledWith(3003);
  });
});

describe('DepartmentListPane — 조건', () => {
  it('검색어를 고치고 조회를 누르면 그 조건을 알린다', async () => {
    const { onApplyFilters, user } = renderPane();

    await user.type(screen.getByLabelText('부서 검색'), 'SYN');
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onApplyFilters).toHaveBeenCalledWith({
      q: 'SYN',
      scopeId: '',
      includeInactive: false,
    });
  });

  it('미사용 포함은 누르는 즉시 적용된다', async () => {
    const { onApplyFilters, user } = renderPane();

    await user.click(screen.getByRole('checkbox', { name: '미사용 포함' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ q: '', scopeId: '', includeInactive: true });
  });

  it('초기화는 바뀐 것이 있을 때만 보이고 누르면 빈 조건을 알린다', async () => {
    const { onApplyFilters, user } = renderPane();

    expect(screen.queryByRole('button', { name: '초기화' })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('부서 검색'), 'SYN');
    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ q: '', scopeId: '', includeInactive: false });
  });
});

describe('DepartmentListPane — 빈 상태와 실패', () => {
  it('범위 밖 쪽에는 첫 쪽으로 돌아갈 길을 낸다', async () => {
    const { onChangePage, user } = renderPane({
      rows: [],
      byId: indexById([]),
      pageView: toPageView({ page: 5, size: 50, total: 12 }, 0),
    });

    expect(screen.getByText('이 쪽에는 결과가 없습니다')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '첫 쪽으로' }));

    expect(onChangePage).toHaveBeenCalledWith(1);
  });
});
