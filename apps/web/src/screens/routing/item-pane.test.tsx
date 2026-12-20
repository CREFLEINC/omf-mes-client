import { act, render, screen } from '@testing-library/react';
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
  it('받은 품목을 코드·품목명으로 그린다', () => {
    renderPane();

    expect(screen.getByRole('button', { name: 'ITM-001' })).toBeInTheDocument();
    expect(screen.getByText('하우징 커버')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ITM-003' })).toBeInTheDocument();
  });

  it('품목별 최신 Rev · 진행 상태 · 개정 수 · 기본 Rev를 낸다', () => {
    const rev = (routingVersion: number) =>
      ({
        routingId: routingVersion,
        itemId: 5001,
        routingCode: 'R',
        routingVersion,
        statusCode: 'DRAFT',
      }) as const;
    renderPane({
      revisionSummaryOf: (itemId) =>
        itemId === 5001
          ? { defaultRevision: rev(2), latestRevision: rev(3), revisionCount: 3 }
          : itemId === 5002
            ? { defaultRevision: null, latestRevision: null, revisionCount: 0 }
            : undefined,
    });

    const cells = (code: string) =>
      Array.from(
        screen.getByRole('button', { name: code }).closest('tr')?.querySelectorAll('td') ?? [],
      ).map((cell) => cell.textContent);
    expect(cells('ITM-001').slice(3)).toEqual(['Rev 3', '작성중', '3', 'Rev 2']);
    expect(cells('ITM-002').slice(3)).toEqual(['—', '미등록', '0', '—']);
    expect(cells('ITM-003').slice(3)).toEqual(['', '', '', '']);
  });

  it('품목 코드를 누르면 선택을 알린다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByRole('button', { name: 'ITM-002' }));

    expect(onSelect).toHaveBeenCalledWith(5002);
  });

  it('선택된 품목의 코드에 현재 위치 표식이 붙는다', () => {
    renderPane({ selectedItemId: 5002 });

    expect(screen.getByRole('button', { name: 'ITM-002' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'ITM-001' })).not.toHaveAttribute('aria-current');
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

  it('상태 칸은 처음에 확정이다', () => {
    renderPane();

    expect(screen.getByLabelText('상태')).toHaveTextContent('확정');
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

  it('같은 필터 값의 새 객체로 다시 그려도 고른 품목을 보존한다', async () => {
    const { rerenderWithFilters, user } = renderPane();

    await pickItem(user, 'ITM-002 · 브래킷');
    rerenderWithFilters({ ...START_FILTERS });

    expect(screen.getByLabelText('품목 검색')).toHaveTextContent('ITM-002');
  });

  it.each([
    {
      field: 'q',
      next: { q: 'SYN-APPLIED', onlyWithoutRouting: false, latestStatus: '', includeNoBom: false },
      expectedQ: 'SYN-APPLIED',
    },
    {
      field: 'onlyWithoutRouting',
      next: { q: '', onlyWithoutRouting: true, latestStatus: '', includeNoBom: false },
      expectedQ: '전체',
    },
  ] satisfies { field: keyof ItemFilters; next: ItemFilters; expectedQ: string }[])(
    '적용된 $field 값만 바뀌어도 편집 상태를 주소 값으로 돌린다',
    async ({ next, expectedQ }) => {
      const { rerenderWithFilters, user } = renderPane();

      await pickItem(user, 'ITM-002 · 브래킷');
      rerenderWithFilters(next);

      expect(screen.getByLabelText('품목 검색')).toHaveTextContent(expectedQ);
    },
  );

  it('적용된 검색어는 칸에만 보이고 칩으로 겹쳐 적지 않는다', () => {
    renderPane({
      appliedFilters: { q: 'ITM', onlyWithoutRouting: true, latestStatus: '', includeNoBom: false },
    });

    expect(screen.getByLabelText('품목 검색')).toHaveTextContent('ITM');
    expect(screen.queryByText('검색어: ITM')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /조건 제거$/ })).not.toBeInTheDocument();
  });

  it('초기화는 처음 조건과 다를 때만 보이고 누르면 진행 상태 조건까지 되돌린다', async () => {
    const { onApplyFilters, user } = renderPane({
      appliedFilters: { ...START_FILTERS, latestStatus: 'DRAFT' },
    });

    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onApplyFilters).toHaveBeenCalledWith(START_FILTERS);
  });

  it('조건이 처음 그대로면 초기화가 없다', () => {
    renderPane();

    expect(screen.getByRole('button', { name: '조회' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '초기화' })).not.toBeInTheDocument();
  });

  it('조회에 실패하면 표도 빈 상태도 내지 않고 받은 오류 표시만 낸다', () => {
    renderPane({ items: [], loadError: <p>목록을 불러오지 못했습니다</p> });

    expect(screen.getByText('목록을 불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('등록된 품목이 없습니다')).not.toBeInTheDocument();
  });

  it('불러오는 동안에는 스켈레톤을 낸다', () => {
    renderPane({ items: [], isLoading: true });

    expect(screen.getByRole('status', { name: '품목 목록을 불러오는 중' })).toBeInTheDocument();
  });

  it('조건이 없는 빈 목록과 조건이 있는 빈 목록은 다른 안내를 낸다', () => {
    const { unmount } = render(
      <ItemPane
        items={[]}
        isLoading={false}
        appliedFilters={{ ...START_FILTERS, latestStatus: '' }}
        onApplyFilters={vi.fn()}
        selectedItemId={null}
        revisionSummaryOf={() => undefined}
        pageMeta={{ page: 1, size: 20, total: 0 }}
        onChangePage={vi.fn()}
        onChangePageSize={vi.fn()}
        onSelect={vi.fn()}
        loadError={null}
      />,
    );

    expect(screen.getByText('등록된 품목이 없습니다')).toBeInTheDocument();
    unmount();

    renderPane({
      items: [],
      appliedFilters: {
        q: 'ZZZ',
        onlyWithoutRouting: false,
        latestStatus: '',
        includeNoBom: false,
      },
    });

    expect(screen.getByText('조건에 맞는 품목이 없습니다')).toBeInTheDocument();
  });

  it('처음 조건(확정)으로 빈 목록이면 조건에 맞는 품목이 없다고 하고 초기화는 내지 않는다', () => {
    renderPane({ items: [], pageMeta: { page: 1, size: 20, total: 0 } });

    expect(screen.getByText('조건에 맞는 품목이 없습니다')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '초기화' })).not.toBeInTheDocument();
  });
});
