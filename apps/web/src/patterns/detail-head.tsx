import type { CSSProperties, ReactNode } from 'react';

export interface DetailHeadCell {
  key: string;
  label: ReactNode;
  value: ReactNode;
  size?: 'wide' | 'row';
  code?: boolean;
  valueClassName?: string;
}

export interface DetailHeadProps {
  label: string;
  cells: readonly DetailHeadCell[];
  className?: string;
}

const preferredSpan = (cell: DetailHeadCell, columns: number): number =>
  cell.size === 'row' ? columns : cell.size === 'wide' ? Math.min(2, columns) : 1;

export const headSpans = (cells: readonly DetailHeadCell[], columns: number): number[] => {
  const wanted = cells.map((cell) =>
    columns === 2 && cell.size === 'wide' ? 2 : preferredSpan(cell, columns),
  );
  const spans = [...wanted];
  const rows: { left: number; last: number; open: boolean }[] = [];
  wanted.forEach((span, index) => {
    if (cells[index]?.size === 'row') rows.forEach((row) => (row.open = false));
    let row = rows.find((each) => each.open && each.left >= span);
    if (row === undefined) {
      row = { left: columns, last: index, open: cells[index]?.size !== 'row' };
      rows.push(row);
    }
    row.left -= span;
    row.last = index;
  });
  rows.forEach((row) => {
    if (row.left > 0) spans[row.last] = (spans[row.last] ?? 1) + row.left;
  });
  return spans;
};

export const DetailHead = ({ label, cells, className }: DetailHeadProps) => {
  const spans3 = headSpans(cells, 3);
  const spans2 = headSpans(cells, 2);
  return (
    <div className={`bom-parent-box detail-head${className === undefined ? '' : ` ${className}`}`}>
      <dl className="bom-parent-grid" aria-label={label}>
        {cells.map((cell, index) => (
          <div
            key={cell.key}
            style={
              {
                '--head-span-3': spans3[index],
                '--head-span-2': spans2[index],
              } as CSSProperties
            }
          >
            <dt>{cell.label}</dt>
            <dd
              className={
                [cell.code === true ? 'bom-tree-code' : '', cell.valueClassName ?? '']
                  .filter(Boolean)
                  .join(' ') || undefined
              }
            >
              {cell.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
};
