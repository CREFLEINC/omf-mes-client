import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { itemFixtures } from './fixtures';
import { DEFAULT_ITEM_FILTERS, ItemFilterBar, ItemPane, type ItemPaneProps } from './item-pane';
import type { ItemFilters } from './types';

const START_FILTERS: ItemFilters = DEFAULT_ITEM_FILTERS;

const renderPane = (overrides: Partial<ItemPaneProps> = {}) => {
  const onApplyFilters = vi.fn();
  const onSelect = vi.fn();
  const props: ItemPaneProps = {
    items: itemFixtures,
    isLoading: false,
    appliedFilters: START_FILTERS,
    onApplyFilters,
    selectedItemId: null,
    onSelect,
    revisionSummaryOf: () => undefined,
    pageMeta: { page: 1, size: 20, total: itemFixtures.length },
    onChangePage: vi.fn(),
    onChangePageSize: vi.fn(),
    loadError: null,
    ...overrides,
  };

  let setApplied: (next: ItemFilters) => void = () => undefined;
  const Harness = () => {
    const [applied, setAppliedState] = useState(props.appliedFilters);
    setApplied = setAppliedState;
    return (
      <>
        <ItemFilterBar appliedFilters={applied} onApplyFilters={props.onApplyFilters} />
        <ItemPane {...props} appliedFilters={applied} />
      </>
    );
  };
  renderWithProviders(<Harness />, {
    fetch: createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/mdm/items',
        respond: (request) => {
          const query = new URL(request.url).searchParams;
          const total =
            query.get('hasRouting') === 'false'
              ? 4
              : (({ DRAFT: 1, CONFIRMED: 2, OBSOLETE: 0 } as Record<string, number>)[
                  query.get('latestRoutingStatus') ?? ''
                ] ?? itemFixtures.length);
          return jsonResponse({ items: itemFixtures, page: { page: 1, size: 20, total } });
        },
      },
    ]),
  });

  return {
    onApplyFilters,
    onSelect,
    user: userEvent.setup(),
    rerenderWithFilters: (next: ItemFilters) => {
      act(() => setApplied(next));
    },
  };
};

describe('ItemPane', () => {
  it('품목 코드를 누르면 선택을 알린다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByRole('button', { name: 'ITM-002' }));

    expect(onSelect).toHaveBeenCalledWith(5002);
  });

  const pickItem = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(screen.getByLabelText('품목 검색'));
    await user.click(await screen.findByRole('option', { name }));
  };

  it('품목 검색 칸에서 품목을 고르고 조회를 누르면 그 품목코드로 조건이 적용된다', async () => {
    const { onApplyFilters, user } = renderPane();

    expect(screen.getByLabelText('품목 검색')).toHaveTextContent('전체');
    await pickItem(user, 'ITM-002 · 브래킷');
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onApplyFilters).toHaveBeenCalledWith({
      q: 'ITM-002',
      onlyWithoutRouting: false,
      latestStatus: 'CONFIRMED',
      includeNoBom: false,
    });
  });

  it('상태 칸에서 전체를 고르고 조회를 누르면 최신 Rev 상태 조건이 풀린다', async () => {
    const { onApplyFilters, user } = renderPane();

    await user.click(screen.getByLabelText('상태'));
    await user.click(screen.getByRole('option', { name: '전체' }));
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onApplyFilters).toHaveBeenCalledWith({
      q: '',
      onlyWithoutRouting: false,
      latestStatus: '',
      includeNoBom: false,
    });
  });

  it('상태 칸에서 미등록을 고르면 라우팅 없는 품목 조건으로 바뀐다', async () => {
    const { onApplyFilters, user } = renderPane();

    await user.click(screen.getByLabelText('상태'));
    await user.click(screen.getByRole('option', { name: '미등록' }));
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onApplyFilters).toHaveBeenCalledWith({
      q: '',
      onlyWithoutRouting: true,
      latestStatus: '',
      includeNoBom: false,
    });
  });

  it('품목 검색창에 글자를 치고 Enter 를 누르면 그 글자로 바로 조회한다', async () => {
    const { onApplyFilters, user } = renderPane();

    await user.click(screen.getByLabelText('품목 검색'));
    await user.type(await screen.findByRole('searchbox'), '브래킷{Enter}');

    expect(onApplyFilters).toHaveBeenCalledWith({
      q: '브래킷',
      onlyWithoutRouting: false,
      latestStatus: 'CONFIRMED',
      includeNoBom: false,
    });
    expect(screen.getByLabelText('품목 검색')).toHaveTextContent('브래킷');
  });

  it('초기화는 처음 조건과 다를 때만 보이고 누르면 진행 상태 조건까지 되돌린다', async () => {
    const { onApplyFilters, user } = renderPane({
      appliedFilters: { ...START_FILTERS, latestStatus: 'DRAFT' },
    });

    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onApplyFilters).toHaveBeenCalledWith(START_FILTERS);
  });
});
