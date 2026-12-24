import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { roleFixtures } from './fixtures';
import { RoleFilterBar } from './role-filter-bar';
import { RoleListPane, type RoleListPaneProps } from './role-list-pane';
import type { PageView } from './pagination';
import type { RoleFilters } from './types';

const EMPTY_FILTERS: RoleFilters = { q: '', includeInactive: false, status: '' };

const PAGE_VIEW: PageView = {
  page: 1,
  totalPages: 1,
  rangeLabel: '1–3 / 전체 3건',
  canPrev: false,
  canNext: false,
  isBeyondLast: false,
};

const renderPane = (overrides: Partial<RoleListPaneProps> = {}) => {
  const onApplyFilters = vi.fn<(next: RoleFilters) => void>();
  const onChangePage = vi.fn<(page: number) => void>();
  const onSelect = vi.fn<(roleId: number) => void>();

  const listOverrides = overrides;
  const appliedFilters = listOverrides.appliedFilters ?? EMPTY_FILTERS;

  render(
    <>
      <RoleFilterBar appliedFilters={appliedFilters} onApplyFilters={onApplyFilters} />
      <RoleListPane
        roles={roleFixtures}
        isLoading={false}
        appliedFilters={EMPTY_FILTERS}
        onApplyFilters={onApplyFilters}
        pageView={PAGE_VIEW}
        pageMeta={null}
        onChangePage={onChangePage}
        selectedRoleId={null}
        onSelect={onSelect}
        loadError={null}
        {...listOverrides}
      />
    </>,
  );

  return { onApplyFilters, onChangePage, onSelect, user: userEvent.setup() };
};

const pane = (): HTMLElement => document.body;

describe('RoleListPane 표', () => {
  it('열이 셋이다 — 역할 코드·역할명·상태', () => {
    renderPane();

    const headers = within(pane()).getAllByRole('columnheader');

    expect(headers.map((header) => header.textContent?.replace('drag_indicator', ''))).toEqual([
      '역할 코드',
      '역할명',
      '사용 유무',
    ]);
  });

  it('역할 코드를 누르면 상위에 그 번호를 알린다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(within(pane()).getByRole('button', { name: 'SYN-ROLE-01' }));

    expect(onSelect).toHaveBeenCalledWith(5001);
  });
});

describe('RoleListPane 조건', () => {
  it('조회를 누르면 편집 중인 조건이 한 번에 적용된다', async () => {
    const { onApplyFilters, user } = renderPane();

    await user.type(within(pane()).getByLabelText('역할 검색'), 'SYN');
    await user.click(within(pane()).getByRole('button', { name: '조회' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ q: 'SYN', includeInactive: false, status: '' });
  });

  it('미사용 포함은 누르는 즉시 적용된다', async () => {
    const { onApplyFilters, user } = renderPane({
      appliedFilters: { q: 'SYN', includeInactive: false, status: '' },
    });

    await user.click(within(pane()).getByRole('checkbox', { name: '미사용 포함' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ q: 'SYN', includeInactive: true, status: '' });
  });

  it('초기화는 바뀐 것이 생겨야 나타나고, 누르면 치던 값까지 비운다', async () => {
    const { onApplyFilters, user } = renderPane();
    expect(within(pane()).queryByRole('button', { name: '초기화' })).not.toBeInTheDocument();

    await user.type(within(pane()).getByLabelText('역할 검색'), 'SYN');
    await user.click(within(pane()).getByRole('button', { name: '초기화' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ q: '', includeInactive: false, status: '' });
    expect(within(pane()).getByLabelText('역할 검색')).toHaveValue('');
    expect(within(pane()).queryByRole('button', { name: '초기화' })).not.toBeInTheDocument();
  });

  it('초기화는 조건을 모두 푼다', async () => {
    const { onApplyFilters, user } = renderPane({
      appliedFilters: { q: 'SYN', includeInactive: true, status: '' },
    });

    await user.click(within(pane()).getByRole('button', { name: '초기화' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ q: '', includeInactive: false, status: '' });
  });
});

describe('RoleListPane 빈 상태와 실패', () => {
  it('조건이 걸린 0건은 다른 안내이고 초기화 길을 준다', async () => {
    const { onApplyFilters, user } = renderPane({
      roles: [],
      appliedFilters: { q: 'SYN', includeInactive: false, status: '' },
    });

    expect(within(pane()).getByText('조건에 맞는 역할이 없습니다')).toBeInTheDocument();

    await user.click(within(screen.getByRole('status')).getByRole('button', { name: '초기화' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ q: '', includeInactive: false, status: '' });
  });

  it('범위 밖 쪽에는 첫 쪽으로 돌아갈 길을 준다', async () => {
    const { onChangePage, user } = renderPane({
      roles: [],
      pageView: { ...PAGE_VIEW, page: 9, isBeyondLast: true, canPrev: true },
    });

    expect(within(pane()).getByText('이 쪽에는 결과가 없습니다')).toBeInTheDocument();

    await user.click(within(pane()).getByRole('button', { name: '첫 쪽으로' }));

    expect(onChangePage).toHaveBeenCalledWith(1);
  });
});
