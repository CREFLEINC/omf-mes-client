import type { Column } from '@crefle/web-ui';
import type { ReactNode } from 'react';
import { useColumnWidths } from '../../../patterns/column-resize';
import { useFitColumns } from '../../../patterns/column-fit';
import { SelectableTable, type SelectableTableProps } from '../../../patterns/selectable-table';

export const AdjustableTable = <T,>({
  storageKey,
  columns,
  ...props
}: SelectableTableProps<T> & { storageKey: string }) => {
  const resized = useColumnWidths(
    storageKey,
    columns.map((col) => ({
      ...col,
      align: 'start' as const,
      width: col.width?.endsWith('rem') ? `${Number.parseFloat(col.width) * 16}px` : col.width,
    })),
  );
  const fit = useFitColumns(resized.columns, { scrollX: true });
  return (
    <div ref={fit.ref} className="erp-wo-adjustable-table" style={resized.style}>
      <SelectableTable {...props} columns={fit.columns} />
    </div>
  );
};

export const AdjustableNativeTable = ({
  storageKey,
  labels,
  widths,
  className,
  fill = true,
  children,
}: {
  storageKey: string;
  labels: ReactNode[];
  widths: number[];
  className?: string;
  /**
   * 남는 폭을 열마다 나눠 상자를 꽉 채운다(기본). false 면 정한 열 폭 그대로 두고 남는 폭은 비운다 — 주간 편성처럼 칸을 좁게
   * 쓰는 표(사용자 지시 2026-12-02 「날짜 한 칸 컬럼도 컴팩트하게」). 넘치면 어느 쪽이든 표 안에서 가로로 구른다.
   */
  fill?: boolean;
  children: ReactNode;
}) => {
  const resized = useColumnWidths(
    storageKey,
    labels.map((header, index): Column<unknown> => ({
      key: String(index),
      header,
      width: `${widths[index] ?? 120}px`,
    })),
  );
  const fit = useFitColumns(resized.columns, { scrollX: true });
  const columns = fill ? fit.columns : resized.columns;
  const total = columns.reduce((sum, col) => sum + (Number.parseFloat(col.width ?? '') || 0), 0);
  return (
    <div ref={fit.ref} className="erp-wo-adjustable-table" style={resized.style}>
      <table
        className={className}
        style={
          fill
            ? { width: '100%', minWidth: 'var(--col-floor)' }
            : { width: `${total}px`, minWidth: 0 }
        }
      >
        <colgroup>
          {columns.map((col) => (
            <col key={col.key} style={{ width: col.width }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} scope="col">
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        {children}
      </table>
    </div>
  );
};
