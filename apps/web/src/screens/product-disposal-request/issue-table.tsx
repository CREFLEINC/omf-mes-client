import { Checkbox, type Column, EmptyState, type SortState, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { MouseEvent } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import type { IssueRow } from './types';

const INTERACTIVE =
  'button, a, input, select, textarea, label, [role="checkbox"], [role="combobox"], [role="button"]';

const t = messages.productDisposalRequest;

const pickRow = (
  event: MouseEvent<HTMLDivElement>,
  onFocus: (goodsIssueId: number) => void,
): void => {
  const target = event.target;
  if (!(target instanceof Element) || target.closest(INTERACTIVE) !== null) return;
  const row = target.closest('tbody tr');
  const checkbox = row?.querySelector<HTMLInputElement>('input[type="checkbox"]:not(:disabled)');
  if (checkbox !== null && checkbox !== undefined) {
    checkbox.click();
    return;
  }
  const id = row?.querySelector<HTMLElement>('[data-issue-id]')?.dataset.issueId;
  if (id !== undefined) onFocus(Number(id));
};

const SELECT_COLUMN_WIDTH = 48;

export interface IssueTableProps {
  storageKey: string;
  label: string;
  columns: Column<IssueRow>[];
  rows: readonly IssueRow[];
  selectedIds: readonly number[];
  isCheckable: (row: IssueRow) => boolean;
  onSelect: (goodsIssueIds: number[]) => void;
  emptyTitle: string;
  sort?: SortState;
  onSortChange?: (next: SortState | null) => void;
}

export const IssueTable = ({
  storageKey,
  label,
  columns,
  rows,
  selectedIds,
  isCheckable,
  onSelect,
  emptyTitle,
  sort,
  onSortChange,
}: IssueTableProps) => {
  const ordered = useColumnOrder(`${storageKey}:order`, columns);
  const resizable = useColumnWidths(storageKey, ordered, { fitContent: true });
  const fit = useFitColumns(resizable.columns, { scrollX: true, reserve: SELECT_COLUMN_WIDTH });

  const checkableIds = rows.filter(isCheckable).map((row) => row.goodsIssueId);
  const checked = selectedIds.filter((id) => checkableIds.includes(id));
  const allChecked = checkableIds.length > 0 && checked.length === checkableIds.length;
  const toggle = (id: number): void => {
    onSelect(checked.includes(id) ? checked.filter((one) => one !== id) : [...checked, id]);
  };
  const selectColumn: Column<IssueRow> = {
    key: '__select',
    header: (
      <Checkbox
        aria-label={t.tab.checkAll}
        checked={allChecked}
        indeterminate={checked.length > 0 && !allChecked}
        disabled={checkableIds.length === 0}
        onChange={() => onSelect(allChecked ? [] : checkableIds)}
      />
    ),
    width: `${String(SELECT_COLUMN_WIDTH)}px`,
    align: 'center',
    render: (row) =>
      isCheckable(row) ? (
        <Checkbox
          className="disposal-row-check"
          aria-label={t.tab.checkRow(row.goodsIssueNo)}
          checked={checked.includes(row.goodsIssueId)}
          onChange={() => toggle(row.goodsIssueId)}
        />
      ) : (
        <span
          className="disposal-row-focus"
          data-issue-id={row.goodsIssueId}
          aria-current={
            selectedIds.length === 1 && selectedIds[0] === row.goodsIssueId ? 'true' : undefined
          }
        />
      ),
  };

  return (
    <div
      ref={fit.ref}
      className="wide-table disposal-issue-table"
      style={resizable.style}
      onClick={(event) => pickRow(event, (id) => onSelect([id]))}
    >
      <Table
        density="compact"
        aria-label={label}
        columns={[selectColumn, ...fit.columns]}
        rows={[...rows]}
        getRowId={(row) => String(row.goodsIssueId)}
        empty={<EmptyState size="sm" live title={emptyTitle} />}
        {...(sort === undefined ? {} : { sort, onSortChange })}
      />
    </div>
  );
};
