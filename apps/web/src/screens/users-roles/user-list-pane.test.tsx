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

const table = (): HTMLElement => screen.getByRole('table');

describe('UserListPane 표', () => {
  it('조회 줄에는 사용자 추가가 없다', () => {
    renderPane();

    expect(screen.queryByRole('button', { name: '사용자 추가' })).not.toBeInTheDocument();
  });

  it('열이 넷이다 — 로그인 ID · 이름 · 부서 · 상태', () => {
    renderPane();

    expect(
      within(table())
        .getAllByRole('columnheader')
        .map((cell) => (cell.textContent ?? '').replace('drag_indicator', '')),
    ).toEqual(['로그인 아이디', '이름', '소속 부서', '재직 상태']);
  });

  it('응답 건수만큼 행을 그린다', () => {
    renderPane();

    expect(within(table()).getAllByRole('row')).toHaveLength(appUserFixtures.length + 1);
  });

  it('줄 아무 칸이나 누르면 그 사용자를 고른다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByText('합성 사용자 A'));

    expect(onSelect).toHaveBeenCalledWith(1001);
  });

  it('로그인 아이디는 링크 모양이 아니다', () => {
    renderPane();

    const pick = screen.getByRole('button', { name: 'SYN-LOGIN-01' });

    expect(pick).not.toHaveClass('link-cell');
    expect(pick).toHaveClass('users-roles-row-pick');
  });

  it('고른 행의 버튼에 현재 위치 표시가 붙는다', () => {
    renderPane({ selectedAppUserId: 1001 });

    expect(screen.getByRole('button', { name: 'SYN-LOGIN-01' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  const cellsOf = (loginId: string): string[] => {
    const row = screen.getByRole('button', { name: loginId }).closest('tr');

    expect(row).not.toBeNull();

    return within(row as HTMLElement)
      .getAllByRole('cell')
      .map((cell) => cell.textContent ?? '');
  };

  it('부서가 널이면 부서 칸이 「—」다', () => {
    renderPane();

    expect(cellsOf('SYN-LOGIN-02')[2]).toBe('—');
  });

  it('부서 번호가 선택 목록에 없으면 번호를 내지 않는다', () => {
    renderPane();

    expect(cellsOf('SYN-LOGIN-03')[2]).toBe('알 수 없음');
    expect(cellsOf('SYN-LOGIN-03')[2]).not.toContain('9999');
  });

  it('상태 코드가 빈 문자열이면 상태 칸이 「—」다', () => {
    renderPane();

    expect(cellsOf('SYN-LOGIN-03')[3]).toBe('—');
  });

  it('상태 코드를 공통코드 표시명으로 낸다', () => {
    renderPane();

    expect(screen.getByText('재직')).toBeInTheDocument();
    expect(screen.queryByText('SYN-STATUS-A')).not.toBeInTheDocument();
  });

  it('미사용 행은 이름 옆에 「미사용」 라벨이 붙는다', () => {
    renderPane();

    expect(
      within(screen.getByText('합성 사용자 C').closest('.usage-name') as HTMLElement).getByText(
        '미사용',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('합성 사용자 A')).toBeInTheDocument();
  });

  it('이름은 말줄임 요소에 담기고 「미사용」 라벨은 그 밖에 선다', () => {
    renderPane();

    const name = screen.getByText('합성 사용자 C');
    expect(name).toHaveClass('usage-name-text');
    expect(within(name).queryByText('미사용')).not.toBeInTheDocument();
    expect(name.parentElement).toHaveClass('usage-name');
  });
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

  it('네 조건이 모두 조건 줄에 보여 칩으로 겹쳐 적지 않는다', () => {
    renderPane({
      appliedFilters: {
        q: 'syn',
        departmentId: '3001',
        statusCode: 'SYN-STATUS-A',
        includeInactive: true,
      },
    });

    expect(screen.queryByText('검색어: syn')).not.toBeInTheDocument();
    expect(screen.queryByText('부서: SYN-DEPT-01 · 합성 부서 A')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /조건 제거/ })).not.toBeInTheDocument();
  });
});

describe('UserListPane 상태별 표시', () => {
  it('불러오는 중이면 표 대신 진행 표시가 나온다', () => {
    renderPane({ isLoading: true });

    expect(screen.getByRole('status', { name: '사용자 목록을 불러오는 중' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('조회 실패면 표도 빈 상태도 내지 않고 받은 표시만 낸다', () => {
    renderPane({ users: [], loadError: <p>조회 실패 표시</p> });

    expect(screen.getByText('조회 실패 표시')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('등록된 사용자가 없습니다')).not.toBeInTheDocument();
  });

  it('조건 없는 0건에는 「등록된 사용자가 없습니다」가 나온다', () => {
    renderPane({
      users: [],
      pageView: toPageView({ page: 1, size: 50, total: 0 }, 0),
    });

    expect(screen.getByText('등록된 사용자가 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('조건에 맞는 사용자가 없습니다')).not.toBeInTheDocument();
  });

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

  it('선택 목록 안내 슬롯을 그대로 낸다', () => {
    renderPane({ optionsNotice: <p>선택 목록 안내</p> });

    expect(screen.getByText('선택 목록 안내')).toBeInTheDocument();
  });
});

describe('UserListPane 정렬·선택 열', () => {
  it('정렬 가능한 열 머리글이 없다', () => {
    renderPane();

    for (const header of within(table()).getAllByRole('columnheader')) {
      expect(header.querySelector('button')).toBeNull();
      expect(header).not.toHaveAttribute('aria-sort');
    }
  });

  it('열 머리마다 순서를 바꾸는 손잡이가 있다', () => {
    renderPane();

    for (const header of within(table()).getAllByRole('columnheader')) {
      expect(header).toHaveTextContent('drag_indicator');
    }
  });

  it('행 선택 확인칸이 없다', () => {
    renderPane();

    expect(within(table()).queryAllByRole('checkbox')).toHaveLength(0);
  });
});
