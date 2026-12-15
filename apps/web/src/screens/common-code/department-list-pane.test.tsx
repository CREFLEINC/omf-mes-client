import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { indexById, orderForGrouping } from './department-hierarchy';
import { DepartmentListPane, EMPTY_SCOPED_FILTERS } from './department-list-pane';
import { toDepartmentRows } from './department-mappers';
import { departmentFixtures } from './fixtures';
import { toPageView } from './pagination';
import type { DepartmentRow, ScopedFilters } from './types';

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

const row = (
  departmentId: number,
  departmentCode: string,
  parentDepartmentId: number | null = null,
): DepartmentRow => ({
  departmentId,
  departmentCode,
  departmentName: `합성 부서 ${departmentCode.slice(-1)}`,
  parentDepartmentId,
  businessUnitId: null,
  isActive: true,
});

describe('DepartmentListPane — 목록 표시', () => {
  it('부서코드·부서명 두 열만 낸다', () => {
    renderPane();

    expect(
      screen
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent?.replace('drag_indicator', '')),
    ).toEqual(['부서코드', '부서명']);
  });

  it('미사용 행은 열을 늘리지 않고 이름 옆 「미사용」 라벨로 알린다', () => {
    renderPane();

    expect(
      within(screen.getByText('합성 부서 D').closest('.usage-name') as HTMLElement).getByText(
        '미사용',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('합성 부서 A')).toBeInTheDocument();
  });

  it('고른 부서의 행에 선택 표식이 붙는다', () => {
    renderPane({ selectedDepartmentId: 3002 });

    expect(screen.getByRole('button', { name: 'SYN-DEPT-02' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.getByRole('button', { name: 'SYN-DEPT-01' })).not.toHaveAttribute('aria-current');
  });

  it('부서코드를 누르면 그 부서 번호를 알린다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByRole('button', { name: 'SYN-DEPT-03' }));

    expect(onSelect).toHaveBeenCalledWith(3003);
  });
});

describe('DepartmentListPane — 계층 표시', () => {
  it('그룹 머리글이 대표 부서의 코드·이름으로 보인다', () => {
    renderPane();

    expect(screen.getByText('SYN-DEPT-01 · 합성 부서 A')).toBeInTheDocument();
    expect(screen.getByText('SYN-DEPT-03 · 합성 부서 C')).toBeInTheDocument();
  });

  it('상위를 이 쪽에서 찾을 수 없는 행은 고아 그룹에 모이고 머리글이 비지 않는다', () => {
    const rows = [row(3001, 'SYN-DEPT-01'), row(3009, 'SYN-DEPT-09', 9999)];

    renderPane({ rows, byId: indexById(rows) });

    expect(screen.getByText('상위 부서가 이 쪽에 없음')).toBeInTheDocument();
  });

  it('3단 이상 계층이 있으면 목록 위에 안내가 뜬다', () => {
    const rows = [
      row(3001, 'SYN-DEPT-01'),
      row(3002, 'SYN-DEPT-02', 3001),
      row(3006, 'SYN-DEPT-06', 3002),
    ];

    renderPane({ rows, byId: indexById(rows) });

    expect(screen.getByText(/3단계 이상인 부서가 있습니다/)).toBeInTheDocument();
  });

  it('2단까지면 안내가 뜨지 않는다', () => {
    renderPane();

    expect(screen.queryByText(/3단계 이상인 부서가 있습니다/)).not.toBeInTheDocument();
  });
});

describe('DepartmentListPane — 조건', () => {
  it('조건 칸이 사업부 선택 · 부서 검색 · 미사용 포함 순서로 선다', () => {
    renderPane();

    const businessUnit = screen.getByRole('combobox', { name: '사업부 선택' });
    const search = screen.getByLabelText('부서 검색');
    const includeInactive = screen.getByRole('checkbox', { name: '미사용 포함' });
    const follows = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(businessUnit, search)).toBe(true);
    expect(follows(search, includeInactive)).toBe(true);
  });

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

  it('걸린 조건은 칸에 보이고 칩으로 겹쳐 적지 않는다', () => {
    renderPane({ appliedFilters: { q: 'SYN', scopeId: '4001', includeInactive: false } });

    expect(screen.getByLabelText('부서 검색')).toHaveValue('SYN');
    expect(screen.queryByText('사업부: SYN-BU-01 · 합성 사업부 A')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /조건 제거$/ })).not.toBeInTheDocument();
  });

  it('초기화는 바뀐 것이 있을 때만 보이고 누르면 빈 조건을 알린다', async () => {
    const { onApplyFilters, user } = renderPane();

    expect(screen.queryByRole('button', { name: '초기화' })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('부서 검색'), 'SYN');
    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ q: '', scopeId: '', includeInactive: false });
  });

  it('선택 목록 안내 슬롯을 필터 위에 낸다', () => {
    renderPane({ optionsNotice: <p>선택 목록을 불러오지 못했습니다</p> });

    expect(screen.getByText('선택 목록을 불러오지 못했습니다')).toBeInTheDocument();
  });
});

describe('DepartmentListPane — 빈 상태와 실패', () => {
  it('조건이 걸린 0건에는 초기화 길을 함께 낸다', () => {
    renderPane({
      rows: [],
      byId: indexById([]),
      appliedFilters: { q: 'SYN', scopeId: '', includeInactive: false },
      pageView: toPageView({ page: 1, size: 50, total: 0 }, 0),
    });

    expect(screen.getByText('조건에 맞는 부서가 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('등록된 부서가 없습니다')).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('table')).getByRole('button', { name: '초기화' }),
    ).toBeInTheDocument();
  });

  it('조건 없는 0건에는 등록 길을 낸다', () => {
    renderPane({
      rows: [],
      byId: indexById([]),
      pageView: toPageView({ page: 1, size: 50, total: 0 }, 0),
    });

    expect(screen.getByText('등록된 부서가 없습니다')).toBeInTheDocument();
  });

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

  it('조회 실패 표시가 있으면 표와 빈 상태를 함께 내지 않는다', () => {
    renderPane({
      rows: [],
      byId: indexById([]),
      loadError: <p>불러오지 못했습니다</p>,
    });

    expect(screen.getByText('불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('등록된 부서가 없습니다')).not.toBeInTheDocument();
  });

  it('불러오는 중에는 표 대신 진행 안내를 낸다', () => {
    renderPane({ rows: [], byId: indexById([]), isLoading: true });

    expect(screen.getByRole('status', { name: '부서 목록을 불러오는 중' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
