import { type Column, type SortState, type SummaryCell, Table } from '@crefle/web-ui';
import { type MouseEvent, type ReactNode, type Ref, useCallback } from 'react';

import { useFitColumns } from '../column-fit';
import { useColumnOrder } from '../column-grip-order';
import { useColumnWidths } from '../column-resize';
import { ROW_PICK_CLASS, rowPickHandlers } from '../row-pick';
import './list-table.css';

const CHECK_COLUMN_WIDTH = 48;

export interface ListTablePick<T> {
  currentId: string | null;
  onPick: (row: T) => void;
  onUnpick?: () => void;
  label?: (row: T) => string;
  columnKey?: string;
  canPick?: (row: T) => boolean;
}

export interface ListTableCheck {
  ids: readonly string[];
  onChange: (ids: string[]) => void;
}

export interface ListTableProps<T> {
  label: string;
  storageKey: string;
  columns: Column<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  pick?: ListTablePick<T>;
  check?: ListTableCheck;
  sort?: SortState | null;
  defaultSort?: SortState | null;
  onSortChange?: (next: SortState | null) => void;
  summaryRows?: SummaryCell[][];
  empty?: ReactNode;
  scrollX?: boolean;
  className?: string;
  busy?: boolean;
  boxRef?: Ref<HTMLDivElement>;
}

const cellText = <T,>(row: T, key: string): ReactNode => {
  const value = (row as Record<string, unknown>)[key];
  return value === null || value === undefined ? '' : String(value as string | number);
};

const withPick = <T,>(
  columns: Column<T>[],
  getRowId: (row: T) => string,
  pick: ListTablePick<T> | undefined,
): Column<T>[] => {
  if (pick === undefined) return columns;
  const pickKey = pick.columnKey ?? columns[0]?.key;

  return columns.map((column): Column<T> =>
    column.key !== pickKey
      ? column
      : {
          ...column,
          render: (row, index) => {
            const content = column.render?.(row, index) ?? cellText(row, column.key);
            if (pick.canPick?.(row) === false) return content;
            const id = getRowId(row);
            const current = pick.currentId === id;

            return (
              <button
                type="button"
                className={ROW_PICK_CLASS}
                aria-current={current ? 'true' : undefined}
                aria-label={pick.label?.(row)}
                onClick={() => {
                  if (current && pick.onUnpick !== undefined) pick.onUnpick();
                  else pick.onPick(row);
                }}
              >
                {content}
              </button>
            );
          },
        },
  );
};

const assignRef = <E,>(ref: Ref<E> | undefined, element: E | null): void => {
  if (typeof ref === 'function') ref(element);
  else if (ref != null) ref.current = element;
};

export const ListTable = <T,>({
  label,
  storageKey,
  columns,
  rows,
  getRowId,
  pick,
  check,
  sort,
  defaultSort,
  onSortChange,
  summaryRows,
  empty,
  scrollX = true,
  className,
  busy,
  boxRef,
}: ListTableProps<T>) => {
  const ordered = useColumnOrder(`${storageKey}:order`, withPick(columns, getRowId, pick));
  const resized = useColumnWidths(storageKey, ordered);
  const fit = useFitColumns(resized.columns, {
    scrollX,
    reserve: check === undefined ? 0 : CHECK_COLUMN_WIDTH,
  });
  const fitRef = fit.ref;
  const setBox = useCallback(
    (element: HTMLDivElement | null) => {
      fitRef(element);
      assignRef(boxRef, element);
    },
    [fitRef, boxRef],
  );

  const onClick = (event: MouseEvent<HTMLDivElement>): void => {
    if (pick === undefined) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (check !== undefined && target.closest('td')?.cellIndex === 0) return;
    rowPickHandlers.onClick(event);
  };

  const boxClass = ['list-table', pick === undefined ? '' : 'is-pickable', className ?? '']
    .filter((name) => name !== '')
    .join(' ');

  return (
    <div
      ref={setBox}
      className={boxClass}
      style={resized.style}
      aria-busy={busy === true ? true : undefined}
      onClick={onClick}
      onKeyDown={rowPickHandlers.onKeyDown}
    >
      <Table
        density="compact"
        caption={<span className="list-table-caption">{label}</span>}
        columns={fit.columns}
        rows={rows}
        getRowId={getRowId}
        {...(sort === undefined ? {} : { sort })}
        {...(defaultSort === undefined ? {} : { defaultSort })}
        {...(onSortChange === undefined ? {} : { onSortChange })}
        {...(summaryRows === undefined ? {} : { summaryRows })}
        {...(empty === undefined ? {} : { empty })}
        {...(check === undefined
          ? {}
          : { selectable: true, selectedIds: check.ids, onSelectionChange: check.onChange })}
      />
    </div>
  );
};
