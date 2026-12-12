import { type Column, Table, type SortState } from '@crefle/web-ui';
import type { MouseEvent, ReactNode } from 'react';

import { useColumnOrder } from './column-grip-order';
import { useFitColumns } from './column-fit';
import { useColumnWidths } from './column-resize';

export interface ManagedTableProps<T> {
  storageKey: string;
  columns: Column<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  caption: ReactNode;
  empty: ReactNode;
  scrollX?: boolean;
  sort?: SortState | null;
  onSortChange?: (sort: SortState | null) => void;
  className?: string;
  isBusy?: boolean;
  onRowClick?: (row: T) => void;
}

const withRowId = <T,>(columns: Column<T>[], getRowId: (row: T) => string): Column<T>[] =>
  columns.map((column, index) =>
    index !== 0
      ? column
      : {
          ...column,
          render: (row: T, rowIndex: number) => (
            <>
              <span hidden data-managed-row-id={getRowId(row)} />
              {column.render
                ? column.render(row, rowIndex)
                : String((row as Record<string, unknown>)[column.key])}
            </>
          ),
        },
  );

export const ManagedTable = <T,>({
  storageKey,
  columns,
  rows,
  getRowId,
  caption,
  empty,
  scrollX = false,
  sort,
  onSortChange,
  className,
  isBusy,
  onRowClick,
}: ManagedTableProps<T>) => {
  const ordered = useColumnOrder(`${storageKey}:order`, columns);
  const resizable = useColumnWidths(storageKey, ordered, { fitContent: scrollX });
  const fit = useFitColumns(resizable.columns, { scrollX });

  return (
    <div
      ref={fit.ref}
      className={['wide-table managed-table inspection-queue-table', className]
        .filter(Boolean)
        .join(' ')}
      style={resizable.style}
      aria-busy={isBusy}
      {...(onRowClick === undefined
        ? {}
        : {
            onClick: (event: MouseEvent<HTMLDivElement>) => {
              const target = event.target as Element;
              if (target.closest('button, a, input, select, textarea') !== null) return;
              const id = target
                .closest('tbody tr')
                ?.querySelector<HTMLElement>('[data-managed-row-id]')?.dataset.managedRowId;
              const picked = rows.find((row) => getRowId(row) === id);
              if (picked !== undefined) onRowClick(picked);
            },
          })}
    >
      <Table
        density="compact"
        caption={caption}
        columns={onRowClick === undefined ? fit.columns : withRowId(fit.columns, getRowId)}
        rows={rows}
        getRowId={getRowId}
        empty={empty}
        {...(sort === undefined ? {} : { sort, onSortChange })}
      />
    </div>
  );
};
