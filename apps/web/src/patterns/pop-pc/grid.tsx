import { useEffect, useRef, type ReactNode } from 'react';

import { puCx } from '../pop-uniform';
import { useGridWidths } from './use-grid-widths';

const NEAR_END_PX = 400;

export interface GridColumn<Row> {
  key: string;
  header: ReactNode;
  width?: number;
  fitMax?: number;
  align?: 'end' | 'center';
  title?: (row: Row) => string | null | undefined;
  render: (row: Row, index: number) => ReactNode;
}

export const StockGrid = <Row,>({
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
  empty,
}: {
  label: string;
  storageKey: string;
  columns: readonly GridColumn<Row>[];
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
  empty: ReactNode;
}) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const { startResize, resetColumn } = useGridWidths(storageKey, columns, boxRef);
  const isCurrentShown = isCurrent !== undefined && rows.some(isCurrent);

  useEffect(() => {
    if (!isCurrentShown) return;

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
            {columns.map((column) => (
              <th key={column.key}>
                {column.header}
                <span
                  className="psi-col-grip"
                  aria-hidden="true"
                  onPointerDown={(event) => {
                    startResize(column.key, event);
                  }}
                  onDoubleClick={() => {
                    resetColumn(column.key);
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
