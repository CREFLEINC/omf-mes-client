import { useEffect, useRef, type ReactNode } from 'react';

import { puCx } from '../pop-uniform';
import { useGridWidths } from './use-grid-widths';

const NEAR_END_PX = 400;

export interface GridSort<Field extends string> {
  field: Field;
  direction: 'asc' | 'desc';
}

export interface GridColumn<Row, Field extends string = never> {
  key: string;
  header: ReactNode;
  width?: number;
  cutTo?: number;
  align?: 'end' | 'center';
  sort?: { field: Field; first: GridSort<Field>['direction'] };
  title?: (row: Row) => string | null | undefined;
  render: (row: Row, index: number) => ReactNode;
}

const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const;

const nextSort = <Field extends string>(
  { field, first }: { field: Field; first: GridSort<Field>['direction'] },
  current: GridSort<Field> | null,
): GridSort<Field> => ({
  field,
  direction:
    current?.field !== field || current.direction !== first
      ? first
      : first === 'asc'
        ? 'desc'
        : 'asc',
});

export const StockGrid = <Row, Field extends string = never>({
  label,
  storageKey,
  columns,
  rows,
  rowKey,
  isCurrent,
  revealKey = null,
  revealAt = 'nearest',
  isCursor = false,
  rowClass,
  isLoading,
  onRowClick,
  onNearEnd,
  sort = null,
  onSort,
  empty,
}: {
  label: string;
  storageKey: string;
  columns: readonly GridColumn<Row, Field>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  isCurrent?: (row: Row) => boolean;
  revealKey?: string | number | null;
  revealAt?: 'nearest' | 'start';
  isCursor?: boolean;
  rowClass?: (row: Row) => string | false | undefined;
  isLoading: boolean;
  onRowClick?: (row: Row) => void;
  onNearEnd?: () => void;
  sort?: GridSort<Field> | null;
  onSort?: (next: GridSort<Field>) => void;
  empty: ReactNode;
}) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const sortedKeyRef = useRef<{ key: string | number | null } | null>(null);
  const { startResize, resetColumn } = useGridWidths(storageKey, columns, boxRef);
  const isCurrentShown = isCurrent !== undefined && rows.some(isCurrent);

  useEffect(() => {
    if (!isCurrentShown || sortedKeyRef.current?.key === revealKey) return;
    sortedKeyRef.current = null;

    boxRef.current?.querySelector('tr[aria-current]')?.scrollIntoView?.({ block: revealAt });
  }, [revealKey, revealAt, isCurrentShown]);

  return (
    <div
      ref={boxRef}
      className={puCx('psi-grid', isCursor && 'has-cursor')}
      aria-busy={isLoading || undefined}
      onScroll={(event) => {
        const box = event.currentTarget;
        if (box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_END_PX) onNearEnd?.();
      }}
    >
      <table aria-label={label}>
        <colgroup>
          {columns.map((column) => (
            <col key={column.key} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {columns.map(({ key, header, sort: sortable }) => (
              <th
                key={key}
                aria-sort={
                  sortable === undefined
                    ? undefined
                    : sort?.field === sortable.field
                      ? ARIA_SORT[sort.direction]
                      : 'none'
                }
              >
                {sortable === undefined ? (
                  header
                ) : (
                  <button
                    type="button"
                    className="psi-sort"
                    onMouseDown={(event) => {
                      event.preventDefault();
                    }}
                    onClick={() => {
                      sortedKeyRef.current = { key: revealKey };
                      if (boxRef.current !== null) boxRef.current.scrollTop = 0;
                      onSort?.(nextSort(sortable, sort));
                    }}
                  >
                    <span>{header}</span>
                    <svg viewBox="0 0 10 12" aria-hidden="true">
                      <path className="is-up" d="M5 0 9 5H1z" />
                      <path className="is-down" d="M5 12 1 7h8z" />
                    </svg>
                  </button>
                )}
                <span
                  className="psi-col-grip"
                  aria-hidden="true"
                  onPointerDown={(event) => {
                    startResize(key, event);
                  }}
                  onDoubleClick={() => {
                    resetColumn(key);
                  }}
                />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={rowKey(row)}
              className={puCx(rowClass?.(row))}
              aria-current={isCurrent?.(row) === true ? 'true' : undefined}
              onClick={
                onRowClick === undefined
                  ? undefined
                  : () => {
                      onRowClick(row);
                    }
              }
            >
              {columns.map((column) => (
                <td
                  key={column.key}
                  data-align={column.align}
                  title={column.title?.(row) ?? undefined}
                >
                  {column.render(row, index)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && !isLoading ? <div className="psi-grid-empty">{empty}</div> : null}
    </div>
  );
};
