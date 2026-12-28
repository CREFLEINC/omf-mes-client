import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { EMPTY_ITEM_FILTERS } from './filters';
import { itemFixtures } from './fixtures';
import { ItemFilterBar, ItemListPane } from './item-list-pane';
import { toPageView } from './pagination';
import type { ItemFilters } from './types';

vi.mock('../../patterns/item-text');

const pageView = (page = 1, total = itemFixtures.length, shown = itemFixtures.length) =>
  toPageView({ page, size: 50, total }, shown);

const renderPane = (overrides: Partial<Parameters<typeof ItemListPane>[0]> = {}) => {
  const onApplyFilters = vi.fn<(next: ItemFilters) => void>();
  const onSelect = vi.fn<(itemId: number) => void>();
  const onClearSelection = vi.fn<() => void>();
  const onChangePage = vi.fn<(page: number) => void>();

  const props = {
    items: itemFixtures,
    isLoading: false,
    appliedFilters: EMPTY_ITEM_FILTERS,
    onApplyFilters,
    pageView: pageView(),
    onChangePage,
    selectedItemId: null,
    onSelect,
    onClearSelection,
    loadError: null,
    ...overrides,
  };

  render(
    <>
      <ItemFilterBar
        applied={props.appliedFilters}
        onApply={props.onApplyFilters}
        {...(props.itemTypeOptions === undefined ? {} : { itemTypeOptions: props.itemTypeOptions })}
      />
      <section aria-label="품목 목록">
        <ItemListPane {...props} />
      </section>
    </>,
  );

  return { onApplyFilters, onSelect, onClearSelection, onChangePage, user: userEvent.setup() };
};

describe('ItemListPane — 목록', () => {
  it('품목코드 · 품목명 · 품목유형 · IQC 대상 네 열을 낸다', () => {
    renderPane();

    const headers = screen
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace(/drag_indicator$/, ''));
    expect(headers).toEqual(['품목코드', '품목명', '규격', '품목유형', 'IQC 대상']);
  });

  it('품목코드를 눌러 고른다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByRole('button', { name: 'SYN-ITEM-01 선택' }));

    expect(onSelect).toHaveBeenCalledWith(1001);
  });

  it('품목명 칸을 눌러도 고른다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByText(itemFixtures[1]!.itemName));

    expect(onSelect).toHaveBeenCalledWith(itemFixtures[1]!.itemId);
  });

  it('고른 줄을 다시 누르면 고르기를 푼다', async () => {
    const { onSelect, onClearSelection, user } = renderPane({ selectedItemId: 1001 });

    await user.click(screen.getByRole('button', { name: 'SYN-ITEM-01 선택' }));

    expect(onClearSelection).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe('ItemListPane — 조회 조건', () => {
  it('검색어를 모아서 적용한다', async () => {
    const { onApplyFilters, user } = renderPane();

    await user.type(screen.getByRole('searchbox', { name: '품목코드·품목명' }), 'SYN');
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onApplyFilters).toHaveBeenCalledWith({
      q: 'SYN',
      itemType: '',
      includeInactive: false,
      iqc: '',
      productionWarehouse: '',
    });
  });

  it('미사용 포함은 즉시 적용한다', async () => {
    const { onApplyFilters, user } = renderPane();

    await user.click(screen.getByRole('checkbox', { name: '미사용 포함' }));

    expect(onApplyFilters).toHaveBeenCalledWith({
      q: '',
      itemType: '',
      includeInactive: true,
      iqc: '',
      productionWarehouse: '',
    });
  });

  it('초기화는 조건을 통째로 푼다', async () => {
    const { onApplyFilters, user } = renderPane({
      appliedFilters: {
        q: 'SYN',
        itemType: '',
        includeInactive: true,
        iqc: '',
        productionWarehouse: '',
      },
    });

    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onApplyFilters).toHaveBeenCalledWith(EMPTY_ITEM_FILTERS);
  });
});

describe('ItemListPane — 빈 상태 세 갈래', () => {
  it('범위 밖 쪽이면 첫 쪽으로 갈 수 있다', async () => {
    const { onChangePage, user } = renderPane({
      items: [],
      pageView: pageView(9, 240, 0),
    });

    expect(screen.getByText('이 쪽에는 결과가 없습니다')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '첫 쪽으로' }));

    expect(onChangePage).toHaveBeenCalledWith(1);
  });
});
