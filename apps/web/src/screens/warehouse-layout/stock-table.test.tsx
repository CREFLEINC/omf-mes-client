import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { LocationStockRow } from './location-stock';
import { StockTable } from './stock-table';

vi.mock('../../patterns/item-text');

const rowsOf = (count: number): LocationStockRow[] =>
  Array.from({ length: count }, (_, index) => ({
    key: `r-${String(index)}`,
    locationId: 1,
    locationCode: 'A-01',
    locationLabel: 'A-01',
    itemCode: `ITEM-${String(index).padStart(3, '0')}`,
    itemName: '합성 품목',
    lotNo: null,
    onHandQty: 1,
    uomId: 1,
    qualityStatusCode: null,
  }));

const renderTable = (rows: LocationStockRow[]) =>
  render(
    <StockTable
      label="A-01 재고"
      rows={rows}
      uomLookup={{ entries: [], isError: false, isLoading: false }}
      qualityStatusName={(code) => code}
    />,
  );

describe('StockTable — 쪽 나눔(성능 점검 중-4)', () => {
  it('50줄씩 그리고 다음 쪽에서 나머지를 그린다', async () => {
    const user = userEvent.setup();
    renderTable(rowsOf(70));

    expect(screen.getByText('ITEM-049')).toBeInTheDocument();
    expect(screen.queryByText('ITEM-050')).toBeNull();
    await user.click(screen.getByRole('button', { name: '다음' }));
    expect(screen.getByText('ITEM-069')).toBeInTheDocument();
    expect(screen.queryByText('ITEM-000')).toBeNull();
  });

  it('50줄 이하면 쪽 이동을 두지 않는다', () => {
    renderTable(rowsOf(3));

    expect(screen.queryByRole('button', { name: '다음' })).toBeNull();
  });
});
