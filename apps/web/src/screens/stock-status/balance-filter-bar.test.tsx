import { createApiClient } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ApiClientProvider } from '../../patterns/api-context';

import { BalanceFilterBar, type BalanceFilterBarProps } from './balance-filter-bar';
import { EMPTY_FILTERS, type BalanceFilters } from './filters';

const t = messages.stockStatus;

const WAREHOUSES = [
  { value: '9101', label: 'SAMPLE-WH-01 · 합성 자재창고 가' },
  { value: '9102', label: 'SAMPLE-WH-02 · 합성 자재창고 나' },
];
const LOCATIONS = [{ value: '9201', label: 'SAMPLE-LOC-01 · 합성 위치 가' }];

const filters = (overrides: Partial<BalanceFilters> = {}): BalanceFilters => ({
  ...EMPTY_FILTERS,
  ...overrides,
});

const baseProps = (overrides: Partial<BalanceFilterBarProps> = {}): BalanceFilterBarProps => ({
  appliedFilters: EMPTY_FILTERS,
  warehouseOptions: WAREHOUSES,
  selectedLot: null,
  locationOptions: LOCATIONS,
  qualityStatusOptions: [],
  inventoryStatusOptions: [],
  ownershipOptions: [],
  chipNames: {
    warehouse: '합성 자재창고 가',
    item: '합성 품목 가',
    lot: 'SAMPLE-LOT-0001',
    location: '합성 위치 가',
  },
  referencesFailed: false,
  onSearch: vi.fn(),
  onRemoveFilter: vi.fn(),
  onReset: vi.fn(),
  onRetryReferences: vi.fn(),
  ...overrides,
});

const renderBar = (
  overrides: Partial<BalanceFilterBarProps> = {},
  fetch?: typeof globalThis.fetch,
) => {
  const props = baseProps(overrides);
  const queryClient = new QueryClient();
  const apiClient = createApiClient({
    baseUrl: 'http://test.invalid',
    ...(fetch === undefined ? {} : { fetch }),
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>{children}</ApiClientProvider>
    </QueryClientProvider>
  );
  const view = render(<BalanceFilterBar {...props} />, { wrapper });

  return { ...props, ...view, user: userEvent.setup() };
};

const openMore = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(
    screen.getByRole('button', { name: new RegExp(`^${messages.common.filterMore.open}`) }),
  );
};

describe('BalanceFilterBar — LOT 번호를 서버에서 찾는다', () => {
  it('친 번호와 고른 품목을 서버에 보내고 찾은 LOT으로 조회한다', async () => {
    const lotUrls: URL[] = [];
    const { onSearch, user } = renderBar(
      { appliedFilters: filters({ item: '9301' }) },
      async (input) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (url.pathname === '/trace/lots') lotUrls.push(url);
        const isFound = url.searchParams.get('q') === '1214';
        return new Response(
          JSON.stringify({
            items: isFound ? [{ lotId: 9477, lotNo: 'SAMPLE-1214' }] : [],
            page: { page: 1, size: 50, total: isFound ? 1 : 0 },
          }),
          { headers: { 'content-type': 'application/json' } },
        );
      },
    );
    await openMore(user);
    await user.click(screen.getByLabelText(t.filterLabels.lot));
    await user.keyboard('1214');
    await user.click(await screen.findByRole('option', { name: 'SAMPLE-1214' }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(lotUrls.at(-1)?.searchParams.get('itemId')).toBe('9301');
    expect(onSearch).toHaveBeenCalledWith(expect.objectContaining({ lot: '9477' }));
  });
});

describe('BalanceFilterBar — 창고가 조회를 연다', () => {
  it('창고를 고르고 조회하면 그 조건을 상위에 넘긴다', async () => {
    const { onSearch, user } = renderBar();

    await user.click(screen.getByLabelText(t.filterLabels.warehouse));
    await user.click(screen.getByRole('option', { name: WAREHOUSES[0]?.label ?? '' }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(expect.objectContaining({ warehouse: '9101' }));
  });

  it('창고 전체로 조회하면 공장 전체 조회로 넘긴다', async () => {
    const { onSearch, user } = renderBar();

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(
      expect.objectContaining({ warehouse: '', plantWide: true }),
    );
  });
});

describe('BalanceFilterBar — 고르는 중인 창고가 위치 선택지를 정한다', () => {
  it('창고를 고르면 조회 전에 상위에 알린다', async () => {
    const onWarehouseChange = vi.fn();
    const { onSearch, user } = renderBar({ onWarehouseChange });

    await user.click(screen.getByLabelText(t.filterLabels.warehouse));
    await user.click(screen.getByRole('option', { name: WAREHOUSES[0]?.label ?? '' }));

    expect(onWarehouseChange).toHaveBeenCalledWith('9101');
    expect(onSearch).not.toHaveBeenCalled();
  });

  it('창고를 고른 뒤 조회 전에 위치를 고를 수 있다', async () => {
    const { onSearch, user } = renderBar();

    await user.click(screen.getByLabelText(t.filterLabels.warehouse));
    await user.click(screen.getByRole('option', { name: WAREHOUSES[0]?.label ?? '' }));
    await openMore(user);
    await user.click(screen.getByLabelText(t.filterLabels.location));
    await user.click(screen.getByRole('option', { name: LOCATIONS[0]?.label ?? '' }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(
      expect.objectContaining({ warehouse: '9101', location: '9201' }),
    );
  });

  it('창고를 바꾸면 고른 위치를 비운다', async () => {
    const { onSearch, user } = renderBar({
      appliedFilters: filters({ warehouse: '9101', location: '9201' }),
    });
    await openMore(user);

    await user.click(screen.getByLabelText(t.filterLabels.warehouse));
    await user.click(screen.getByRole('option', { name: WAREHOUSES[1]?.label ?? '' }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(
      expect.objectContaining({ warehouse: '9102', location: '' }),
    );
  });
});

describe('BalanceFilterBar — 조건 칩', () => {
  it('칩의 ×를 누르면 그 조건만 상위에 알린다', async () => {
    const { onRemoveFilter, user } = renderBar({
      appliedFilters: filters({ warehouse: '9101', location: '9201', includeZero: true }),
    });

    await user.click(screen.getByRole('button', { name: t.filters.chipRemoveLocation }));

    expect(onRemoveFilter).toHaveBeenCalledWith('location');
  });
});

describe('BalanceFilterBar — 초기화', () => {
  it('초기화를 누르면 상위에 알린다', async () => {
    const { onReset, user } = renderBar({ appliedFilters: filters({ warehouse: '9101' }) });

    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    expect(onReset).toHaveBeenCalledTimes(1);
  });
});

describe('BalanceFilterBar — 참조 실패 복구', () => {
  it('조건 줄의 참조가 실패하면 사유와 다시 시도를 낸다', async () => {
    const { onRetryReferences, user } = renderBar({ referencesFailed: true });

    expect(screen.getByText(t.reasons.filterReferencesFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryReferences).toHaveBeenCalledTimes(1);
  });
});
