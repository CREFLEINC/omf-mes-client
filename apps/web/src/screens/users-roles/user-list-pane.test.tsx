import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { appUserFixtures } from './fixtures';
import { toPageView } from './pagination';
import type { UserFilters } from './types';
import { EMPTY_USER_FILTERS, UserFilterBar, type UserFilterBarProps } from './user-filter-bar';
import { UserListPane, type UserListPaneProps } from './user-list-pane';

const departmentOptions = [{ value: '3001', label: 'SYN-DEPT-01 · 합성 부서 A' }];

type PaneProps = UserListPaneProps & UserFilterBarProps;

const renderPane = (overrides: Partial<PaneProps> = {}) => {
  const onApplyFilters = vi.fn<(next: UserFilters) => void>();
  const onChangePage = vi.fn<(page: number) => void>();
  const onSelect = vi.fn<(appUserId: number) => void>();
  const props: PaneProps = {
    users: appUserFixtures,
    isLoading: false,
    appliedFilters: EMPTY_USER_FILTERS,
    onApplyFilters,
    departmentOptions,
    departmentNameOf: (id) => {
      if (id === null || id === undefined) return '—';
      return id === 3001 ? 'SYN-DEPT-01 · 합성 부서 A' : '알 수 없음';
    },
    statusNameOf: (code) => {
      if (code === '') return '—';
      return code === 'SYN-STATUS-A' ? '재직' : '알 수 없음';
    },
    optionsNotice: null,
    pageView: toPageView(
      { page: 1, size: 50, total: appUserFixtures.length },
      appUserFixtures.length,
    ),
    pageMeta: { page: 1, size: 50, total: appUserFixtures.length },
    onChangePage,
    selectedAppUserId: null,
    onSelect,
    loadError: null,
    ...overrides,
  };

  render(
    <>
      <UserFilterBar {...props} />
      <UserListPane {...props} />
    </>,
  );

  return { onApplyFilters, onChangePage, onSelect, user: userEvent.setup() };
};

describe('UserListPane 표', () => {
  it('줄 아무 칸이나 누르면 그 사용자를 고른다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByText('합성 사용자 A'));

    expect(onSelect).toHaveBeenCalledWith(1001);
  });

  const cellsOf = (loginId: string): string[] => {
    const row = screen.getByRole('button', { name: loginId }).closest('tr');

    expect(row).not.toBeNull();

    return within(row as HTMLElement)
      .getAllByRole('cell')
      .map((cell) => cell.textContent ?? '');
  };
});

describe('UserListPane 조건 줄', () => {
  it('재직 상태 고르개가 없고 조회는 걸린 상태를 그대로 둔다', async () => {
    const { onApplyFilters, user } = renderPane({
      appliedFilters: { ...EMPTY_USER_FILTERS, statusCode: 'SYN-STATUS-B' },
    });

    expect(screen.queryByLabelText('재직 상태')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onApplyFilters).toHaveBeenCalledWith({
      ...EMPTY_USER_FILTERS,
      statusCode: 'SYN-STATUS-B',
    });
  });

  it('조회를 누르면 편집 중인 조건이 적용된다', async () => {
    const { onApplyFilters, user } = renderPane();

    await user.type(screen.getByLabelText('사용자 검색'), 'syn');
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onApplyFilters).toHaveBeenCalledWith({
      q: 'syn',
      departmentId: '',
      statusCode: '',
      includeInactive: false,
    });
  });

  it('초기화를 누르면 조건이 전부 풀린다', async () => {
    const { onApplyFilters, user } = renderPane({
      appliedFilters: { q: 'syn', departmentId: '3001', statusCode: '', includeInactive: true },
    });

    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onApplyFilters).toHaveBeenCalledWith(EMPTY_USER_FILTERS);
  });

  it('초기화는 바뀐 것이 생겨야 나타나고, 누르면 치던 값까지 비운다', async () => {
    const { onApplyFilters, user } = renderPane();
    expect(screen.queryByRole('button', { name: '초기화' })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('사용자 검색'), 'syn');
    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onApplyFilters).toHaveBeenCalledWith(EMPTY_USER_FILTERS);
    expect(screen.getByLabelText('사용자 검색')).toHaveValue('');
    expect(screen.queryByRole('button', { name: '초기화' })).not.toBeInTheDocument();
  });

  it('사용 중지 계정 포함은 누르는 즉시 적용된다', async () => {
    const { onApplyFilters, user } = renderPane();

    await user.click(screen.getByRole('checkbox', { name: '미사용 포함' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ ...EMPTY_USER_FILTERS, includeInactive: true });
  });
});

describe('UserListPane 상태별 표시', () => {
  it('조건이 걸린 0건에는 초기화 길이 함께 나온다', async () => {
    const { onApplyFilters, user } = renderPane({
      users: [],
      appliedFilters: { q: 'syn', departmentId: '', statusCode: '', includeInactive: false },
      pageView: toPageView({ page: 1, size: 50, total: 0 }, 0),
    });

    expect(screen.getByText('조건에 맞는 사용자가 없습니다')).toBeInTheDocument();

    await user.click(within(screen.getByRole('status')).getByRole('button', { name: '초기화' }));

    expect(onApplyFilters).toHaveBeenCalledWith(EMPTY_USER_FILTERS);
  });

  it('범위 밖 쪽에는 다른 안내와 첫 쪽으로 가는 길이 나온다', async () => {
    const { onChangePage, user } = renderPane({
      users: [],
      pageView: toPageView({ page: 9, size: 50, total: 3 }, 0),
    });

    expect(screen.getByText('이 쪽에는 결과가 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('등록된 사용자가 없습니다')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '첫 쪽으로' }));

    expect(onChangePage).toHaveBeenCalledWith(1);
  });
});
