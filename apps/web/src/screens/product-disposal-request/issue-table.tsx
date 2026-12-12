import { Checkbox, type Column, EmptyState, type SortState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { ListTable } from '../../patterns/list-table';
import type { IssueRow } from './types';

const t = messages.productDisposalRequest;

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
  const checkableIds = rows.filter(isCheckable).map((row) => row.goodsIssueId);
  const checked = selectedIds.filter((id) => checkableIds.includes(id));
  const allChecked = checkableIds.length > 0 && checked.length === checkableIds.length;
  const focusedId = selectedIds.length === 1 ? (selectedIds[0] ?? null) : null;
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
      ) : null,
  };

  return (
    <ListTable
      label={label}
      storageKey={storageKey}
      className="disposal-history-table"
      fitContent
      columns={columns}
      rows={[...rows]}
      getRowId={(row) => String(row.goodsIssueId)}
      lead={{ column: selectColumn }}
      pick={{
        currentId: focusedId === null ? null : String(focusedId),
        isCurrent: (row) => !isCheckable(row) && focusedId === row.goodsIssueId,
        onPick: (row) => {
          if (isCheckable(row)) toggle(row.goodsIssueId);
          else onSelect([row.goodsIssueId]);
        },
      }}
      empty={<EmptyState size="sm" live title={emptyTitle} />}
      {...(sort === undefined ? {} : { sort })}
      {...(onSortChange === undefined ? {} : { onSortChange })}
    />
  );
};
