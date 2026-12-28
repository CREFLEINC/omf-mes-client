import { type Column, type SortState, type SummaryCell, Table } from '@crefle/web-ui';
import { type CSSProperties, type MouseEvent, type ReactNode, type Ref, useCallback } from 'react';

import { useContentWidths } from '../column-content';
import { useFitColumns } from '../column-fit';
import { useColumnOrder } from '../column-grip-order';
import { useColumnWidths } from '../column-resize';
import { INTERACTIVE, ROW_PICK_CLASS, rowPickHandlers } from '../row-pick';
import './list-table.css';

const CHECK_COLUMN_WIDTH = 48;

export interface ListTablePick<T> {
  currentId: string | null;
  isCurrent?: (row: T) => boolean;
  onPick: (row: T) => void;
  onUnpick?: () => void;
  label?: (row: T) => string;
  columnKey?: string;
  canPick?: (row: T) => boolean;
  role?: 'link';
}

export interface ListTableCheck {
  ids: readonly string[];
  onChange: (ids: string[]) => void;
}

export interface ListTableLead<T> {
  column: Column<T>;
  toggleOnRowClick?: boolean;
  picksRow?: boolean;
}

export interface ListTableProps<T> {
  label: string;
  storageKey: string;
  orderKey?: string;
  columns: Column<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  pick?: ListTablePick<T>;
  check?: ListTableCheck;
  lead?: ListTableLead<T>;
  sort?: SortState | null;
  defaultSort?: SortState | null;
  onSortChange?: (next: SortState | null) => void;
  summaryRows?: SummaryCell[][];
  groupBy?: (row: T) => string;
  renderGroupHeader?: (groupKey: string, groupRows: readonly T[]) => ReactNode;
  empty?: ReactNode;
  scrollX?: boolean;
  freeGrow?: boolean;
  fitContent?: boolean;
  minWidth?: string;
  className?: string;
  busy?: boolean;
  boxRef?: Ref<HTMLDivElement>;
}

const widthOf = <T,>(column: Column<T> | undefined): number =>
  column?.width?.endsWith('px') === true ? Number.parseFloat(column.width) : 0;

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
            const current = pick.isCurrent?.(row) ?? pick.currentId === getRowId(row);

            return (
              <button
                type="button"
                className={ROW_PICK_CLASS}
                role={pick.role}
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
  orderKey,
  columns,
  rows,
  getRowId,
  pick,
  check,
  lead,
  sort,
  defaultSort,
  onSortChange,
  summaryRows,
  groupBy,
  renderGroupHeader,
  empty,
  scrollX = true,
  freeGrow = false,
  fitContent = false,
  minWidth,
  className,
  busy,
  boxRef,
}: ListTableProps<T>) => {
  const ordered = useColumnOrder(
    orderKey ?? `${storageKey}:order`,
    withPick(columns, getRowId, pick),
  );
  const resized = useColumnWidths(storageKey, ordered, { freeGrow, fitContent });
  const reserve = (check === undefined ? 0 : CHECK_COLUMN_WIDTH) + widthOf(lead?.column);
  const content = useContentWidths(resized.columns, resized.overrides, reserve);
  const fit = useFitColumns(resized.columns, { scrollX, reserve, content });
  const fitRef = fit.ref;
  const setBox = useCallback(
    (element: HTMLDivElement | null) => {
      fitRef(element);
      assignRef(boxRef, element);
    },
    [fitRef, boxRef],
  );

  const onClick = (event: MouseEvent<HTMLDivElement>): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const inFirstCell = target.closest('td')?.cellIndex === 0;
    if (check !== undefined && inFirstCell) return;
    if (lead !== undefined && lead.picksRow !== true && pick !== undefined && inFirstCell) return;
    if (lead?.toggleOnRowClick === true && pick === undefined) {
      if (target.closest(INTERACTIVE) !== null) return;
      target
        .closest('tbody tr')
        ?.querySelector<HTMLInputElement>('td:first-child input:not(:disabled)')
        ?.click();
      return;
    }
    rowPickHandlers.onClick(event);
  };

  const boxClass = ['list-table', scrollX ? '' : 'fits-box', className ?? '']
    .filter((name) => name !== '')
    .join(' ');
  const style = {
    ...resized.style,
    '--list-table-flex': `${String(fit.flexFloor)}px`,
    ...(minWidth === undefined ? {} : { '--list-table-min': minWidth }),
  } as CSSProperties;

  return (
    <div
      ref={setBox}
      className={boxClass}
      style={style}
      aria-busy={busy === true ? true : undefined}
      onClick={onClick}
      onKeyDown={rowPickHandlers.onKeyDown}
    >
      <Table
        density="compact"
        caption={<span className="list-table-caption">{label}</span>}
        columns={lead === undefined ? fit.columns : [lead.column, ...fit.columns]}
        rows={rows}
        getRowId={getRowId}
        {...(sort === undefined ? {} : { sort })}
        {...(defaultSort === undefined ? {} : { defaultSort })}
        {...(onSortChange === undefined ? {} : { onSortChange })}
        {...(summaryRows === undefined ? {} : { summaryRows })}
        {...(groupBy === undefined ? {} : { groupBy })}
        {...(renderGroupHeader === undefined ? {} : { renderGroupHeader })}
        {...(empty === undefined ? {} : { empty })}
        {...(check === undefined
          ? {}
          : { selectable: true, selectedIds: check.ids, onSelectionChange: check.onChange })}
      />
    </div>
  );
};
