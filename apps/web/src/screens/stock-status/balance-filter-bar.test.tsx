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
const LOTS = [{ value: '9401', label: 'SAMPLE-LOT-0001' }];
const LOCATIONS = [{ value: '9201', label: 'SAMPLE-LOC-01 · 합성 위치 가' }];

const filters = (overrides: Partial<BalanceFilters> = {}): BalanceFilters => ({
  ...EMPTY_FILTERS,
  ...overrides,
});

const baseProps = (overrides: Partial<BalanceFilterBarProps> = {}): BalanceFilterBarProps => ({
  appliedFilters: EMPTY_FILTERS,
  warehouseOptions: WAREHOUSES,
  lotOptions: LOTS,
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

const renderBar = (overrides: Partial<BalanceFilterBarProps> = {}) => {
  const props = baseProps(overrides);
  const queryClient = new QueryClient();
  const apiClient = createApiClient({ baseUrl: 'http://test.invalid' });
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

describe('BalanceFilterBar — 창고가 조회를 연다', () => {
  it('창고를 고르기 전에는 조회가 잠기고 사유가 이어진다', () => {
    renderBar();

    const search = screen.getByRole('button', { name: messages.common.search });

    expect(search).toBeDisabled();

    const reasonId = search.getAttribute('aria-describedby');

    expect(reasonId).not.toBeNull();
    expect(document.getElementById(reasonId ?? '')).toHaveTextContent(t.reasons.warehouseRequired);
  });

  it('창고를 고르면 조회가 열린다', async () => {
    const { user } = renderBar();

    await user.click(screen.getByLabelText(t.filterLabels.warehouse));
    await user.click(screen.getByRole('option', { name: WAREHOUSES[0]?.label ?? '' }));

    expect(screen.getByRole('button', { name: messages.common.search })).toBeEnabled();
  });

  it('창고를 고르고 조회하면 그 조건을 상위에 넘긴다', async () => {
    const { onSearch, user } = renderBar();

    await user.click(screen.getByLabelText(t.filterLabels.warehouse));
    await user.click(screen.getByRole('option', { name: WAREHOUSES[0]?.label ?? '' }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(expect.objectContaining({ warehouse: '9101' }));
  });

  it('잠긴 상태에서는 조회를 넘기지 않는다', async () => {
    const { onSearch, user } = renderBar();

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).not.toHaveBeenCalled();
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

describe('BalanceFilterBar — 조건 초안의 수명', () => {
  it('같은 값의 새 객체가 다시 내려와도 고르던 값이 남는다', async () => {
    const { rerender, user } = renderBar();

    await user.click(screen.getByLabelText(t.filterLabels.warehouse));
    await user.click(screen.getByRole('option', { name: WAREHOUSES[0]?.label ?? '' }));

    rerender(<BalanceFilterBar {...baseProps({ appliedFilters: { ...EMPTY_FILTERS } })} />);

    expect(screen.getByLabelText(t.filterLabels.warehouse)).toHaveTextContent(
      WAREHOUSES[0]?.label ?? '',
    );
  });

  it('값이 실제로 바뀌면 조건 줄이 따라간다', async () => {
    const { rerender, user } = renderBar();

    await user.click(screen.getByLabelText(t.filterLabels.warehouse));
    await user.click(screen.getByRole('option', { name: WAREHOUSES[0]?.label ?? '' }));

    rerender(
      <BalanceFilterBar {...baseProps({ appliedFilters: filters({ warehouse: '9102' }) })} />,
    );

    expect(screen.getByLabelText(t.filterLabels.warehouse)).toHaveTextContent(
      WAREHOUSES[1]?.label ?? '',
    );
  });

  it('잔액 0 포함도 같은 값의 새 객체에 지워지지 않는다', async () => {
    const { rerender, user } = renderBar();

    await openMore(user);
    await user.click(screen.getByLabelText(t.fields.includeZero));

    rerender(<BalanceFilterBar {...baseProps({ appliedFilters: { ...EMPTY_FILTERS } })} />);

    expect(screen.getByLabelText(t.fields.includeZero)).toBeChecked();
  });
});

describe('BalanceFilterBar — 조건 더보기', () => {
  it('위치 · LOT 번호 · 코드 셋 · 확인칸 둘은 접혀 있고, 펼치면 보인다', async () => {
    const { user } = renderBar();

    expect(screen.getByRole('button', { name: messages.common.filterMore.open })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('checkbox', { name: t.fields.includeZero })).toBeNull();
    expect(screen.getByRole('searchbox', { name: t.filterLabels.inboundLotNo })).toBeVisible();
    expect(screen.getByLabelText(t.filterLabels.warehouse)).toBeVisible();
    expect(screen.getByLabelText(t.filterLabels.item)).toBeVisible();

    await openMore(user);

    for (const label of [
      t.filterLabels.location,
      t.filterLabels.lot,
      t.filterLabels.qualityStatus,
      t.filterLabels.inventoryStatus,
      t.filterLabels.ownership,
      t.fields.includeZero,
      t.fields.pendingOnly,
    ]) {
      expect(screen.getByLabelText(label)).toBeVisible();
    }
  });
});

describe('BalanceFilterBar — 조건 칩', () => {
  it('접힌 칸에 걸린 조건만 칩이 되고 이름으로 적힌다 — 보이는 칸의 조건은 칩으로 겹쳐 적지 않는다', () => {
    renderBar({
      appliedFilters: filters({
        warehouse: '9101',
        item: '9301',
        location: '9201',
        lot: '9401',
        inboundLotNo: 'IL-20261110-0001',
      }),
    });

    expect(screen.queryByText(t.filters.chipInboundLotNo('IL-20261110-0001'))).toBeNull();

    expect(screen.getByText('위치: 합성 위치 가')).toBeInTheDocument();
    expect(screen.getByText('LOT: SAMPLE-LOT-0001')).toBeInTheDocument();
    expect(screen.queryByText('창고: 합성 자재창고 가')).toBeNull();
    expect(screen.queryByText('품목: 합성 품목 가')).toBeNull();
  });

  it('칩에 내부 번호가 보이지 않는다', () => {
    const { container } = renderBar({
      appliedFilters: filters({ warehouse: '9101', item: '9301', lot: '9401', location: '9201' }),
    });

    expect(screen.getByText('위치: 합성 위치 가')).toBeInTheDocument();

    const text = container.textContent ?? '';

    for (const id of ['9101', '9301', '9401', '9201']) {
      expect(text).not.toContain(`: ${id}`);
    }
  });

  it('칩의 ×를 누르면 그 조건만 상위에 알린다', async () => {
    const { onRemoveFilter, user } = renderBar({
      appliedFilters: filters({ warehouse: '9101', location: '9201', includeZero: true }),
    });

    await user.click(screen.getByRole('button', { name: t.filters.chipRemoveLocation }));

    expect(onRemoveFilter).toHaveBeenCalledWith('location');
  });

  it('펼치면 칸에 값이 보이므로 칩을 거둔다', async () => {
    const { user } = renderBar({
      appliedFilters: filters({ includeZero: true }),
    });

    expect(
      screen.getByRole('button', { name: t.filters.chipRemoveIncludeZero }),
    ).toBeInTheDocument();

    await openMore(user);

    expect(screen.queryByRole('button', { name: t.filters.chipRemoveIncludeZero })).toBeNull();
  });

  it('조건이 없으면 칩 줄이 없다', () => {
    renderBar();

    expect(screen.queryByRole('button', { name: t.filters.chipRemoveLocation })).toBeNull();
  });
});

describe('BalanceFilterBar — 초기화', () => {
  it('초기화를 누르면 상위에 알린다', async () => {
    const { onReset, user } = renderBar({ appliedFilters: filters({ warehouse: '9101' }) });

    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('처음 조건에서는 초기화가 없고, 칸을 고치면 나타난다', async () => {
    const { user } = renderBar();

    expect(screen.queryByRole('button', { name: messages.common.reset })).toBeNull();

    await user.click(screen.getByLabelText(t.filterLabels.warehouse));
    await user.click(screen.getByRole('option', { name: WAREHOUSES[0]?.label ?? '' }));

    expect(screen.getByRole('button', { name: messages.common.reset })).toBeInTheDocument();
  });
});

describe('BalanceFilterBar — 선택지의 한계 안내', () => {
  it('선택지가 비어도 칸을 잠그지 않는다', async () => {
    const { user } = renderBar({ locationOptions: [] });

    await openMore(user);

    expect(screen.getByLabelText(t.filterLabels.location)).toBeEnabled();
  });
});

describe('BalanceFilterBar — 선택칸 최소 폭 (규범 3-2)', () => {
  const cellOf = (label: string): HTMLElement | null =>
    screen.getByLabelText(label).closest('.field-cell');

  it('조회 줄의 창고 · 품목은 C-19 보통 폭을 쓴다', () => {
    renderBar();

    for (const label of [t.filterLabels.warehouse, t.filterLabels.item]) {
      const cell = cellOf(label);

      expect(cell).toHaveClass('filter-field-md');
      expect(cell).not.toHaveClass('wide-select');
      expect(cell?.style.minWidth).toBe('');
    }
  });

  it('「조건 더보기」의 「코드 · 이름」과 긴 식별자를 고르는 둘은 넓은 갈래를 쓴다', () => {
    renderBar();

    for (const label of [t.filterLabels.location, t.filterLabels.lot]) {
      const cell = cellOf(label);

      expect(cell).toHaveClass('wide-select');
      expect(cell?.style.minWidth).toBe('');
    }
  });

  it('코드값만 고르는 셋은 규범 3-2의 기본 폭을 쓴다', () => {
    renderBar();

    for (const label of [
      t.filterLabels.qualityStatus,
      t.filterLabels.inventoryStatus,
      t.filterLabels.ownership,
    ]) {
      const cell = cellOf(label);

      expect(cell).toHaveClass('wide-select');
      expect(cell?.style.minWidth).toBe('');
    }
  });
});

describe('BalanceFilterBar — 참조 실패 복구', () => {
  it('조건 줄의 참조가 실패하면 사유와 다시 시도를 낸다', async () => {
    const { onRetryReferences, user } = renderBar({ referencesFailed: true });

    expect(screen.getByText(t.reasons.filterReferencesFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryReferences).toHaveBeenCalledTimes(1);
  });

  it('실패가 없으면 사유도 복구 버튼도 없다', () => {
    renderBar();

    expect(screen.queryByText(t.reasons.filterReferencesFailed)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });
});

describe('BalanceFilterBar — 조건 더보기 단추의 조건 수', () => {
  it('접힌 칸에 걸린 조건 수를 단추에 붙인다', () => {
    renderBar({
      appliedFilters: filters({
        warehouse: '9101',
        location: '9201',
        qualityStatus: 'Q',
        includeZero: true,
      }),
    });

    expect(
      screen.getByRole('button', {
        name: messages.common.filterMore.withCount(messages.common.filterMore.open, 3),
      }),
    ).toBeInTheDocument();
  });

  it('걸린 조건이 없으면 종전 글자 그대로다', () => {
    renderBar({ appliedFilters: filters({ warehouse: '9101' }) });

    expect(
      screen.getByRole('button', { name: messages.common.filterMore.open }),
    ).toBeInTheDocument();
  });
});
