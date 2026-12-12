import { Table, type Column, type SortState, type SummaryCell } from '@crefle/web-ui';
import {
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';

const setAttr = (element: Element, name: string, value: string): void => {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value);
};

const removeAttr = (element: Element, name: string): void => {
  if (element.hasAttribute(name)) element.removeAttribute(name);
};

export interface SelectableTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  caption?: ReactNode;
  empty?: ReactNode;
  className?: string;
  summaryRows?: SummaryCell[][];
  activeId?: string | null;
  onActivate?: (row: T) => void;
  rowLabel?: (row: T) => string;
  checkedIds?: readonly string[];
  onCheckedChange?: (ids: string[]) => void;
  checkLabel?: (row: T) => string;
  rowRole?: 'link';
  stickyLastColumn?: boolean;
  sort?: SortState | null;
  onSortChange?: (next: SortState | null) => void;
}

const INTERACTIVE =
  'input, button, a, select, textarea, label, [role="checkbox"], [role="combobox"], [role="button"]';

export const SelectableTable = <T,>({
  columns,
  rows,
  getRowId,
  caption,
  empty,
  className,
  summaryRows,
  activeId = null,
  onActivate,
  rowLabel,
  checkedIds,
  onCheckedChange,
  stickyLastColumn = false,
  checkLabel,
  rowRole,
  sort = null,
  onSortChange,
}: SelectableTableProps<T>) => {
  const wrapper = useRef<HTMLDivElement>(null);
  const checkable = checkedIds !== undefined && onCheckedChange !== undefined;

  const dataRows = (): HTMLTableRowElement[] =>
    wrapper.current === null
      ? []
      : [...wrapper.current.querySelectorAll<HTMLTableRowElement>('tbody > tr')];

  useLayoutEffect(() => {
    const trs = dataRows();
    if (trs.length !== rows.length) return;
    trs.forEach((tr, index) => {
      const row = rows[index];
      if (row === undefined) return;
      const id = getRowId(row);
      setAttr(tr, 'data-row-id', id);
      const tabIndex = onActivate === undefined ? -1 : 0;
      if (tr.tabIndex !== tabIndex) tr.tabIndex = tabIndex;
      tr.classList.add('selectable-table-row');
      tr.classList.toggle('is-active', activeId !== null && activeId === id);
      if (activeId !== null) setAttr(tr, 'aria-selected', String(activeId === id));
      else removeAttr(tr, 'aria-selected');
      const label = rowLabel?.(row);
      if (label !== undefined) setAttr(tr, 'aria-label', label);
      if (rowRole !== undefined) setAttr(tr, 'role', rowRole);
      if (onActivate !== undefined && rowRole === undefined) setAttr(tr, 'data-row-pick', '');
      else removeAttr(tr, 'data-row-pick');
      const box =
        checkLabel === undefined ? null : tr.cells[0]?.querySelector('input[type="checkbox"]');
      if (box != null && checkLabel !== undefined) setAttr(box, 'aria-label', checkLabel(row));
    });
  });

  const rowOf = (tr: HTMLTableRowElement): T | undefined => {
    const index = dataRows().indexOf(tr);
    return index < 0 || dataRows().length !== rows.length ? undefined : rows[index];
  };

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    if (onActivate === undefined) return;
    const target = event.target as HTMLElement;
    const tr = target.closest<HTMLTableRowElement>('tbody > tr');
    if (tr === null || !wrapper.current?.contains(tr)) return;
    if (target.closest(INTERACTIVE) !== null) return;
    if (checkable && target.closest('td') === tr.cells[0]) return;
    const row = rowOf(tr);
    if (row !== undefined) onActivate(row);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.tagName !== 'TR') return;
    const trs = dataRows();
    const index = trs.indexOf(target as HTMLTableRowElement);
    if (index < 0) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next =
        trs[
          event.key === 'ArrowDown' ? Math.min(index + 1, trs.length - 1) : Math.max(index - 1, 0)
        ];
      next?.focus();
    } else if (event.key === 'Enter' && onActivate !== undefined) {
      event.preventDefault();
      const row = rowOf(target as HTMLTableRowElement);
      if (row !== undefined) onActivate(row);
    }
  };

  return (
    <div
      ref={wrapper}
      className={[
        'selectable-table',
        onActivate === undefined ? '' : 'is-clickable',
        stickyLastColumn ? 'has-sticky-last' : '',
        className ?? '',
      ]
        .filter((name) => name !== '')
        .join(' ')}
      onClick={onClick}
      onKeyDown={onKeyDown}
    >
      <Table
        caption={caption}
        density="compact"
        zebra={false}
        columns={columns}
        rows={rows}
        getRowId={(row) => getRowId(row)}
        sort={sort}
        {...(onSortChange ? { onSortChange } : {})}
        empty={empty}
        summaryRows={summaryRows}
        {...(checkable
          ? { selectable: true, selectedIds: checkedIds, onSelectionChange: onCheckedChange }
          : {})}
      />
    </div>
  );
};
