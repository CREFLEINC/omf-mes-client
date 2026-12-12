import { type Column, type SortState, Table } from '@crefle/web-ui';
import type { CSSProperties, MouseEvent, ReactNode, Ref } from 'react';

import { useFitColumns } from './column-fit';
import { useColumnWidths } from './column-resize';

export interface BoardTablePick<T> {
  columnKey?: string;
  label: (row: T) => string;
  currentId: string | null;
  onPick: (row: T) => void;
  onUnpick?: () => void;
  canPick?: (row: T) => boolean;
}

export interface BoardTableProps<T> {
  label: string;
  columns: Column<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  widthKey?: string;
  pick?: BoardTablePick<T>;
  sort?: SortState | null;
  onSortChange?: (next: SortState | null) => void;
  selectable?: boolean;
  selectedIds?: readonly string[];
  onSelectionChange?: (nextIds: string[]) => void;
  empty?: ReactNode;
  minWidth?: string;
  fit?: boolean;
  className?: string;
  boxRef?: Ref<HTMLDivElement>;
  onBoxClick?: (event: MouseEvent<HTMLDivElement>) => void;
}

const INTERACTIVE = 'button, input, a, label, select, textarea';
const PICK_CLASS = 'board-table-pick';

export interface BoardTablePickButtonProps {
  id: string;
  label: string;
  current: boolean;
  children: ReactNode;
}

export const BoardTablePickButton = ({
  id,
  label,
  current,
  children,
}: BoardTablePickButtonProps) => (
  <button
    type="button"
    className={`link-cell ${PICK_CLASS}`}
    aria-current={current ? true : undefined}
    aria-label={label}
    data-board-row={id}
  >
    {children}
  </button>
);

const cellText = <T,>(row: T, key: string): ReactNode => {
  const value = (row as Record<string, unknown>)[key];

  return value === null || value === undefined ? '' : String(value as string | number);
};

export const BoardTable = <T,>({
  label,
  columns,
  rows,
  getRowId,
  widthKey,
  pick,
  sort,
  onSortChange,
  selectable,
  selectedIds,
  onSelectionChange,
  empty,
  minWidth,
  fit = false,
  className,
  boxRef,
  onBoxClick,
}: BoardTableProps<T>) => {
  const pickedColumns =
    pick?.columnKey === undefined
      ? columns
      : columns.map((column): Column<T> =>
          column.key !== pick.columnKey
            ? column
            : {
                ...column,
                render: (row, index) => {
                  const content = column.render?.(row, index) ?? cellText(row, column.key);
                  if (pick.canPick?.(row) === false) return content;
                  const id = getRowId(row);

                  return (
                    <BoardTablePickButton
                      id={id}
                      label={pick.label(row)}
                      current={pick.currentId === id}
                    >
                      {content}
                    </BoardTablePickButton>
                  );
                },
              },
        );

  const resizable = useColumnWidths(widthKey ?? 'omf-mes:board-table:fixed', pickedColumns);
  const widthed = widthKey === undefined ? pickedColumns : resizable.columns;
  const fitted = useFitColumns(widthed);
  const shown = fit ? fitted.columns : widthed;
  const style: CSSProperties = {
    ...(widthKey === undefined ? {} : resizable.style),
    ...(minWidth === undefined ? {} : ({ '--board-table-min': minWidth } as CSSProperties)),
  };

  const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
    onBoxClick?.(event);
    if (pick === undefined || event.defaultPrevented) return;

    const target = event.target as HTMLElement;
    const interactive = target.closest(INTERACTIVE);
    if (interactive !== null && !interactive.classList.contains(PICK_CLASS)) return;

    const id = target.closest('tbody tr')?.querySelector<HTMLElement>(`.${PICK_CLASS}`)
      ?.dataset.boardRow;
    const row = id === undefined ? undefined : rows.find((each) => getRowId(each) === id);
    if (row === undefined) return;
    if (id === pick.currentId && pick.onUnpick !== undefined) pick.onUnpick();
    else pick.onPick(row);
  };

  const boxClass = [
    'wide-table',
    'po-board-table',
    'board-table',
    pick === undefined ? '' : 'board-table-pickable',
    fit ? 'board-table-fit' : '',
    className ?? '',
  ]
    .filter((name) => name !== '')
    .join(' ');

  return (
    <div ref={fit ? fitted.ref : boxRef} className={boxClass} style={style} onClick={handleClick}>
      <Table
        density="compact"
        caption={<span className="erp-data-table-caption">{label}</span>}
        columns={shown}
        rows={rows}
        getRowId={getRowId}
        {...(sort === undefined ? {} : { sort })}
        {...(onSortChange === undefined ? {} : { onSortChange })}
        {...(selectable === undefined ? {} : { selectable })}
        {...(selectedIds === undefined ? {} : { selectedIds })}
        {...(onSelectionChange === undefined ? {} : { onSelectionChange })}
        {...(empty === undefined ? {} : { empty })}
      />
    </div>
  );
};
