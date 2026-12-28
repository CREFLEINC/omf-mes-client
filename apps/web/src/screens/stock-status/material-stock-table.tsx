import type { MaterialStock } from '@omf-mes/api-client';
import {
  Button,
  Chip,
  type Column,
  EmptyState,
  SkeletonText,
  type SortState,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { ListTable } from '../../patterns/list-table';
import { formatQty } from '../../patterns/package-qty';
import { formatTransactionAt } from './as-of';
import { CutCell } from './cut-cells';
import { MATERIAL_STOCK_TONES, afterRequestQty, materialStockState } from './material-stock';
import { rowNoColumn } from './row-no-column';
import { materialSortColumns, toSortState, type MaterialSortKey } from './sort';

const t = messages.stockStatus;
const tm = t.material;

const NAME_CAP = 168;
const SPEC_CAP = 320;

const text = (value: string | null, maxWidth: number): ReactNode => (
  <CutCell text={value ?? t.values.empty} maxWidth={maxWidth} />
);

const qtyOrEmpty = (value: number | null): string =>
  value === null ? t.values.empty : formatQty(value);

export interface MaterialStockTableProps {
  rows: MaterialStock[];
  rowsBefore?: number;
  hasFinishedItem: boolean;
  isLoading: boolean;
  isBeyondLast: boolean;
  isBlind: boolean;
  sortKey: MaterialSortKey | null;
  pickedItemId: number | null;
  countCell?: (itemId: number) => ReactNode;
  onSortChange: (next: SortState | null) => void;
  onFirstPage: () => void;
  onPick: (itemId: number | null) => void;
}

export const MaterialStockTable = ({
  rows,
  rowsBefore = 0,
  hasFinishedItem,
  isLoading,
  isBeyondLast,
  isBlind,
  sortKey,
  pickedItemId,
  countCell,
  onSortChange,
  onFirstPage,
  onPick,
}: MaterialStockTableProps) => {
  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.balances}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const sortable = new Set<string>(isBlind ? ['itemCode'] : materialSortColumns(hasFinishedItem));
  const blind = (content: ReactNode): ReactNode =>
    isBlind ? (
      <Chip variant="status" size="sm" status="idle">
        {messages.stocktaking.inStatus.blindBadge}
      </Chip>
    ) : (
      content
    );
  const qty = (
    key: string,
    header: string,
    width: string,
    value: (row: MaterialStock) => ReactNode,
  ): Column<MaterialStock> => ({
    key,
    header,
    width,
    align: 'end',
    render: (row) => blind(value(row)),
  });

  const columns: Column<MaterialStock>[] = [
    {
      key: 'itemCode',
      header: t.table.itemCode,
      width: '128px',
      render: (row) => <strong className="stock-status-item-code">{row.itemCode}</strong>,
    },
    {
      key: 'itemName',
      header: t.table.itemName,
      width: '144px',
      render: (row) => text(row.itemName, NAME_CAP),
    },
    {
      key: 'itemSpec',
      header: messages.common.itemSpec,
      width: '140px',
      render: (row) => text(row.itemSpec, SPEC_CAP),
    },
    { key: 'uomCode', header: t.table.uom, width: '80px', render: (row) => row.uomCode },
    ...(countCell === undefined
      ? []
      : [
          {
            key: 'count',
            header: messages.stocktaking.inStatus.column,
            width: '96px',
            align: 'center' as const,
            render: (row: MaterialStock) => countCell(row.itemId),
          },
        ]),
    ...(hasFinishedItem
      ? [
          {
            key: 'unitRequiredQty',
            header: tm.table.unitRequiredQty,
            width: '96px',
            align: 'end' as const,
            render: (row: MaterialStock) => qtyOrEmpty(row.unitRequiredQty),
          },
          {
            key: 'requiredQty',
            header: tm.table.requiredQty,
            width: '88px',
            align: 'end' as const,
            render: (row: MaterialStock) => qtyOrEmpty(row.requiredQty),
          },
        ]
      : []),
    qty('availableQty', t.table.availableQty, '96px', (row) => formatQty(row.availableQty)),
    qty('unpickedRequestQty', tm.table.unpickedRequestQty, '96px', (row) =>
      qtyOrEmpty(row.unpickedRequestQty ?? null),
    ),
    qty('afterRequestQty', tm.table.afterRequestQty, '128px', (row) => {
      const left = afterRequestQty(row);
      return left !== null && left < 0 ? (
        <strong className="material-stock-short">{formatQty(left)}</strong>
      ) : (
        qtyOrEmpty(left)
      );
    }),
    qty('onHandQty', t.table.onHandQty, '96px', (row) => formatQty(row.onHandQty)),
    ...(hasFinishedItem
      ? [
          qty('shortageQty', tm.table.shortageQty, '88px', (row) =>
            row.shortageQty !== null && row.shortageQty > 0 ? (
              <strong className="material-stock-short">{formatQty(row.shortageQty)}</strong>
            ) : (
              qtyOrEmpty(row.shortageQty)
            ),
          ),
        ]
      : [qty('inTransitQty', t.table.inTransitQty, '96px', (row) => formatQty(row.inTransitQty))]),
    {
      key: 'openPurchaseQty',
      header: tm.table.openPurchaseQty,
      width: '136px',
      align: 'end',
      render: (row) => qtyOrEmpty(row.openPurchaseQty),
    },
    ...(hasFinishedItem
      ? [
          qty('producibleQty', tm.table.producibleQty, '108px', (row) =>
            row.producibleQty === null ? t.values.empty : tm.units(row.producibleQty),
          ),
        ]
      : []),
    {
      key: 'status',
      header: tm.table.status,
      width: '88px',
      render: (row) => {
        const state = materialStockState(row, hasFinishedItem);
        return blind(
          <Chip variant="status" size="sm" status={MATERIAL_STOCK_TONES[state]}>
            {tm.status[state]}
          </Chip>,
        );
      },
    },
    {
      key: 'lastTransactionAt',
      header: t.table.lastTransactionAt,
      width: '136px',
      align: 'center',
      render: (row) => formatTransactionAt(row.lastTransactionAt) ?? t.values.empty,
    },
  ];

  return (
    <ListTable
      label={t.panes.list}
      storageKey={
        hasFinishedItem
          ? 'omf-mes:stock-status:columns:finished-item-stocks'
          : 'omf-mes:stock-status:columns:material-stocks'
      }
      className="stock-status-balance-table"
      freeGrow
      lead={{ column: rowNoColumn(rows, rowsBefore), picksRow: true }}
      columns={columns.map((column) => ({ ...column, sortable: sortable.has(column.key) }))}
      rows={rows}
      getRowId={(row) => String(row.itemId)}
      sort={toSortState(sortKey)}
      onSortChange={onSortChange}
      pick={{
        columnKey: 'itemCode',
        currentId: pickedItemId === null ? null : String(pickedItemId),
        label: (row) =>
          row.itemId === pickedItemId
            ? t.actions.deselectRow(row.itemCode)
            : t.actions.selectRow(row.itemCode),
        onPick: (row) => onPick(row.itemId),
        onUnpick: () => onPick(null),
      }}
      empty={
        isBeyondLast ? (
          <EmptyState
            size="sm"
            live
            title={t.empty.beyondLastTitle}
            action={
              <Button variant="outlined" onClick={onFirstPage}>
                {t.actions.goFirstPage}
              </Button>
            }
          />
        ) : (
          <EmptyState size="sm" live title={t.empty.noResultTitle} />
        )
      }
    />
  );
};
