import type { SortState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { BalanceTable, type BalanceTableProps } from './balance-table';
import { balance, itemViewFixtures, lotViewFixtures } from './fixtures';
import type { ReferenceSource } from './lookups';

vi.mock('../../patterns/item-text');

const t = messages.stockStatus;

const source = (values: [number, string][], overrides: Partial<ReferenceSource> = {}) =>
  ({
    entries: values.map(([id, label]) => ({ value: String(id), label, isActive: true })),
    isError: false,
    isLoading: false,
    ...overrides,
  }) satisfies ReferenceSource;

const UOMS = source([[9501, 'SAMPLE-EA']]);
const PARTNERS = source([[9601, 'SAMPLE-PTR-01 · 합성 거래처 가']]);

const LOOKUPS = {
  uomLookup: UOMS,
  partnerLookup: PARTNERS,
};

const renderTable = (overrides: Partial<BalanceTableProps> = {}) => {
  const onSortChange = vi.fn<(next: SortState | null) => void>();
  const onFirstPage = vi.fn<() => void>();
  const onRetryReferences = vi.fn<() => void>();
  const onToggleSelect = vi.fn<(lotId: number) => void>();

  render(
    <BalanceTable
      view="item"
      rows={itemViewFixtures}
      isLoading={false}
      hasQuery
      isBeyondLast={false}
      sortKey={null}
      selectedLotId={null}
      onSortChange={onSortChange}
      onFirstPage={onFirstPage}
      onToggleSelect={onToggleSelect}
      onRetryReferences={onRetryReferences}
      {...LOOKUPS}
      {...overrides}
    />,
  );

  return { onSortChange, onFirstPage, onRetryReferences, onToggleSelect, user: userEvent.setup() };
};

const table = (): HTMLElement => screen.getByRole('table');

const nameOf = (cell: HTMLElement): string =>
  (cell.textContent ?? '').replace('drag_indicator', '');

const headerNames = (): string[] => within(table()).getAllByRole('columnheader').map(nameOf);

describe('BalanceTable — 정렬 가능한 열', () => {
  it('머리글을 누르면 다음 상태를 상위에 알린다', async () => {
    const { onSortChange, user } = renderTable({ view: 'item' });

    await user.click(screen.getByRole('button', { name: t.table.onHandQty }));

    expect(onSortChange).toHaveBeenCalledTimes(1);
  });
});

describe('BalanceTable — 응답 값 표기(omf-all-around#379)', () => {
  it('단위 참조가 실패하면 이 구획이 사유와 다시 시도를 낸다', async () => {
    const { onRetryReferences, user } = renderTable({
      view: 'item',
      uomLookup: source([], { isError: true }),
    });

    expect(screen.getByText(t.reasons.listReferencesFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryReferences).toHaveBeenCalledTimes(1);
  });
});

describe('BalanceTable — 수량 표시', () => {
  it('이동 중 수량은 따로 보이고 없으면 비운다', () => {
    renderTable({
      view: 'item',
      rows: [
        balance({ itemId: 9301, inTransitQty: 12 }),
        balance({ itemId: 9302, inTransitQty: 0 }),
      ],
    });

    const headers = headerNames();
    const [first, second] = within(table()).getAllByRole('row').slice(1);
    const transitIndex = headers.indexOf(t.table.inTransitQty);
    expect(within(first as HTMLElement).getAllByRole('cell')[transitIndex]).toHaveTextContent('12');
    expect(within(second as HTMLElement).getAllByRole('cell')[transitIndex]).toHaveTextContent(
      t.values.empty,
    );
  });
});

describe('BalanceTable — LOT 번호와 자리', () => {
  it('긴 LOT 번호는 짧게 보이고 여러 창고에 나뉜 LOT 은 여러 곳으로 보인다', () => {
    const lotNo = 'M00000320261216000105QZC4A8SQPKAJU';
    renderTable({
      view: 'lot',
      rows: [balance({ groupBy: 'LOT', lotId: 9401, lotNo, warehouseId: null })],
    });

    expect(screen.getByRole('button', { name: t.actions.selectRow(lotNo) })).toHaveTextContent(
      '1216-105',
    );
    expect(screen.getAllByText(t.values.severalPlaces)).toHaveLength(2);
    expect(screen.getByText(lotNo)).toBeInTheDocument();
  });
});

describe('BalanceTable — 비어 있는 상태 세 갈래', () => {
  it('쪽 밖이면 첫 쪽으로 가는 안내만 낸다', async () => {
    const { onFirstPage, user } = renderTable({ rows: [], hasQuery: true, isBeyondLast: true });

    expect(screen.getByText(t.empty.beyondLastTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.queryByText(t.empty.notQueriedTitle)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    expect(onFirstPage).toHaveBeenCalledTimes(1);
  });
});

describe('BalanceTable — LOT 고르기', () => {
  it('LOT별에도 상세 열이 없다 — 줄 아무 곳이나 누르면 그 LOT 을 고른다', async () => {
    const { onToggleSelect, user } = renderTable({ view: 'lot', rows: lotViewFixtures });

    expect(headerNames()).not.toContain(t.table.select);

    const row = screen
      .getByRole('button', { name: t.actions.selectRow('SAMPLE-LOT-0002') })
      .closest('tr');
    const lastCell = row?.cells[row.cells.length - 1];
    if (lastCell === undefined) throw new Error('행이 없다');
    await user.click(lastCell);

    expect(onToggleSelect).toHaveBeenCalledTimes(1);
    expect(onToggleSelect).toHaveBeenCalledWith(9402);
  });

  it('버튼을 누르면 그 LOT 번호를 상위에 알린다', async () => {
    const { onToggleSelect, user } = renderTable({ view: 'lot', rows: lotViewFixtures });

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SAMPLE-LOT-0002') }));

    expect(onToggleSelect).toHaveBeenCalledTimes(1);
    expect(onToggleSelect).toHaveBeenCalledWith(9402);
  });
});
