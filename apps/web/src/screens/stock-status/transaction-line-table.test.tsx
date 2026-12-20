import type { Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { transactionLineFixtures } from './fixtures';
import type { ReferenceSource } from './lookups';
import {
  buildLineColumns,
  TransactionLineTable,
  type TransactionLineTableProps,
} from './transaction-line-table';
import type { TransactionLineView } from './types';

vi.mock('../../patterns/item-text');

const t = messages.stockStatus;

const WIDE_TABLE_MIN_PX = 928;

const CODE_NAME_COLUMN_PX = 200;

const toPx = (width: string | undefined): number =>
  width === undefined ? 0 : Number.parseInt(width, 10);

const source = (values: [number, string][], overrides: Partial<ReferenceSource> = {}) =>
  ({
    entries: values.map(([id, label]) => ({ value: String(id), label, isActive: true })),
    isError: false,
    isLoading: false,
    ...overrides,
  }) satisfies ReferenceSource;

const ITEMS = source([[9301, 'SAMPLE-ITEM-01 · 합성 품목 가']]);
const LOTS = source([[9401, 'SAMPLE-LOT-0001']]);
const WAREHOUSES = source([
  [9101, 'SAMPLE-WH-01 · 합성 자재창고 가'],
  [9102, 'SAMPLE-WH-02 · 합성 자재창고 나'],
]);
const LOCATIONS = source([[9201, 'SAMPLE-LOC-01 · 합성 위치 가']]);
const UOMS = source([[9501, 'SAMPLE-EA']]);

const LOOKUPS = {
  itemLookup: ITEMS,
  itemNames: new Map<number, ReferenceSource>(),
  lotLookup: LOTS,
  warehouseLookup: WAREHOUSES,
  locationLookup: LOCATIONS,
  uomLookup: UOMS,
};

const SCOPE_WAREHOUSE_ID = 9101;

const columns = (): Column<TransactionLineView>[] =>
  buildLineColumns({ scopeWarehouseId: SCOPE_WAREHOUSE_ID, ...LOOKUPS });

const renderTable = (overrides: Partial<TransactionLineTableProps> = {}) => {
  const onRetryReferences = vi.fn<() => void>();

  render(
    <TransactionLineTable
      lines={transactionLineFixtures().lines}
      scopeWarehouseId={SCOPE_WAREHOUSE_ID}
      onRetryReferences={onRetryReferences}
      {...LOOKUPS}
      {...overrides}
    />,
  );

  return { onRetryReferences, user: userEvent.setup() };
};

const table = (): HTMLElement => screen.getByRole('table');

const headerNames = (): string[] =>
  within(table())
    .getAllByRole('columnheader')
    .map((cell) => cell.textContent ?? '');

const rowCells = (index: number): string[] =>
  within(within(table()).getAllByRole('row')[index + 1] ?? table())
    .getAllByRole('cell')
    .map((cell) => cell.textContent ?? '');

describe('TransactionLineTable — 열 구성', () => {
  it('품목·LOT·수량·단위와 이동 전후를 낸다', () => {
    renderTable();

    expect(headerNames()).toEqual([
      t.history.lines.itemCode,
      t.history.lines.itemName,
      messages.common.itemSpec,
      t.history.lines.lot,
      t.history.lines.qty,
      t.history.lines.uom,
      t.history.lines.fromWarehouse,
      t.history.lines.fromLocation,
      t.history.lines.toWarehouse,
      t.history.lines.toLocation,
    ]);
  });

  it('축 열이 200px 이상이고 모든 열이 폭을 지정한다', () => {
    const all = columns();

    const itemWidth =
      toPx(all.find((column) => column.key === 'item')?.width) +
      toPx(all.find((column) => column.key === 'itemName')?.width);

    expect(itemWidth).toBeGreaterThanOrEqual(CODE_NAME_COLUMN_PX);
    expect(all.every((column) => column.width !== undefined)).toBe(true);
  });

  it('열 폭 합이 wide-table 하한 이상이다', () => {
    const total = columns().reduce((sum, column) => sum + toPx(column.width), 0);

    expect(total).toBeGreaterThanOrEqual(WIDE_TABLE_MIN_PX);
  });
});

describe('TransactionLineTable — 값 표기', () => {
  it('수량과 단위를 그대로 낸다', () => {
    renderTable();

    expect(rowCells(0)).toContain('120');
    expect(rowCells(0)).toContain('SAMPLE-EA');
  });

  it('한쪽만 있는 이동은 다른 쪽을 대시로 낸다', () => {
    renderTable();

    const receipt = rowCells(0);

    expect(receipt).toContain('SAMPLE-WH-01 · 합성 자재창고 가');
    expect(receipt.filter((cell) => cell === t.values.empty)).toHaveLength(3);
  });

  it('LOT이 없는 라인은 「(LOT 무관)」이고 「알 수 없음」이 아니다', () => {
    renderTable();

    expect(rowCells(0)).toContain('SAMPLE-LOT-0001');
    expect(rowCells(1)).toContain(t.values.noLot);
    expect(within(table()).queryByText(t.values.unknown)).not.toBeInTheDocument();
  });

  it('다른 창고의 위치는 그 사실을 적고 「알 수 없음」으로 두지 않는다', () => {
    renderTable();

    const transfer = rowCells(2);

    expect(transfer).toContain('SAMPLE-LOC-01 · 합성 위치 가');
    expect(transfer).toContain(t.history.lines.otherWarehouseLocation);
    expect(transfer).not.toContain(t.values.unknown);
  });

  it('고른 창고의 위치인데 목록에 없으면 「알 수 없음」이다', () => {
    renderTable({
      lines: [
        {
          inventoryTransactionLineId: 9954,
          lineNo: 1,
          itemId: 9301,
          lotId: 9401,
          qty: 5,
          uomId: 9501,
          fromWarehouseId: null,
          fromLocationId: null,
          toWarehouseId: SCOPE_WAREHOUSE_ID,
          toLocationId: 9299,
        },
      ],
    });

    expect(within(table()).getByText(t.values.unknown)).toBeInTheDocument();
    expect(
      within(table()).queryByText(t.history.lines.otherWarehouseLocation),
    ).not.toBeInTheDocument();
  });

  it('내부 번호를 화면에 내지 않는다', () => {
    renderTable();

    const body = table().textContent ?? '';

    for (const id of ['9301', '9401', '9101', '9201', '9501', '9951']) {
      expect(body).not.toContain(id);
    }
  });
});

describe('TransactionLineTable — 빈 상태와 참조 실패', () => {
  it('라인이 없으면 표의 빈 상태가 그것을 말한다', () => {
    renderTable({ lines: [] });

    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText(t.history.lines.emptyTitle)).toBeInTheDocument();
  });

  it('이름을 못 불러오면 안내와 다시 시도를 낸다', async () => {
    const { onRetryReferences, user } = renderTable({
      locationLookup: source([], { isError: true }),
    });

    expect(screen.getByText(t.history.lines.referencesFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryReferences).toHaveBeenCalledTimes(1);
  });

  it('이름이 다 오면 안내를 내지 않는다', () => {
    renderTable();

    expect(screen.queryByText(t.history.lines.referencesFailed)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

  it('다섯 참조 어느 하나가 실패해도 안내를 낸다', () => {
    for (const key of [
      'itemLookup',
      'lotLookup',
      'warehouseLookup',
      'locationLookup',
      'uomLookup',
    ] as const) {
      const { unmount } = render(
        <TransactionLineTable
          lines={transactionLineFixtures().lines}
          scopeWarehouseId={SCOPE_WAREHOUSE_ID}
          onRetryReferences={() => undefined}
          {...LOOKUPS}
          {...{ [key]: source([], { isError: true }) }}
        />,
      );

      expect(screen.getByText(t.history.lines.referencesFailed)).toBeInTheDocument();
      unmount();
    }
  });
});
