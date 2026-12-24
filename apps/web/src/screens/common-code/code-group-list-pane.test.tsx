import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CodeGroupListPane, EMPTY_CODE_GROUP_FILTERS } from './code-group-list-pane';
import { codeGroupFixtures } from './fixtures';
import { toPageView } from './pagination';
import type { CodeGroupFilters } from './types';

const renderPane = (overrides: Partial<Parameters<typeof CodeGroupListPane>[0]> = {}) => {
  const onApplyFilters = vi.fn<(next: CodeGroupFilters) => void>();
  const onSelect = vi.fn<(codeGroupId: number) => void>();
  const onChangePage = vi.fn<(page: number) => void>();

  render(
    <CodeGroupListPane
      codeGroups={codeGroupFixtures}
      isLoading={false}
      appliedFilters={EMPTY_CODE_GROUP_FILTERS}
      onApplyFilters={onApplyFilters}
      pageView={toPageView({ page: 1, size: 50, total: 3 }, 3)}
      pageMeta={{ page: 1, size: 50, total: 3 }}
      onChangePage={onChangePage}
      onChangePageSize={vi.fn()}
      selectedCodeGroupId={null}
      onSelect={onSelect}
      loadError={null}
      {...overrides}
    />,
  );

  return { onApplyFilters, onSelect, onChangePage, user: userEvent.setup() };
};

describe('CodeGroupListPane — 목록 표시', () => {
  it('그룹코드·그룹명 두 열만 낸다', () => {
    renderPane();

    const headers = screen
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));
    expect(headers).toEqual(['그룹코드', '그룹명']);
  });

  it('그룹코드를 누르면 그 코드그룹 번호를 알린다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByRole('button', { name: 'SYN-GRP-03' }));

    expect(onSelect).toHaveBeenCalledWith(1003);
  });
});

describe('CodeGroupListPane — 조건', () => {
  it('검색어를 넣고 조회를 누르면 그 조건을 알린다', async () => {
    const { onApplyFilters, user } = renderPane();

    await user.type(screen.getByLabelText('코드그룹 검색'), 'SYN');
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ q: 'SYN', includeInactive: false });
  });

  it('미사용 포함은 켜는 즉시 적용된다', async () => {
    const { onApplyFilters, user } = renderPane();

    await user.click(screen.getByRole('checkbox', { name: '미사용 포함' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ q: '', includeInactive: true });
  });

  it('초기화를 누르면 빈 조건을 알린다', async () => {
    const { onApplyFilters, user } = renderPane({
      appliedFilters: { q: 'SYN', includeInactive: true },
    });

    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onApplyFilters).toHaveBeenCalledWith(EMPTY_CODE_GROUP_FILTERS);
  });
});

describe('CodeGroupListPane — 빈 상태', () => {
  it('범위 밖 쪽에는 첫 쪽으로 돌아갈 길을 준다', async () => {
    const { onChangePage, user } = renderPane({
      codeGroups: [],
      pageView: toPageView({ page: 9, size: 50, total: 240 }, 0),
    });

    expect(screen.getByText('이 쪽에는 결과가 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('등록된 코드그룹이 없습니다')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '첫 쪽으로' }));
    expect(onChangePage).toHaveBeenCalledWith(1);
  });
});

describe('CodeGroupListPane — 쪽 이동', () => {
  it('다음을 누르면 다음 쪽을 알린다', async () => {
    const { onChangePage, user } = renderPane({
      pageView: toPageView({ page: 2, size: 50, total: 240 }, 50),
      pageMeta: { page: 2, size: 50, total: 240 },
    });

    await user.click(screen.getByRole('button', { name: '다음' }));

    expect(onChangePage).toHaveBeenCalledWith(3);
  });
});
