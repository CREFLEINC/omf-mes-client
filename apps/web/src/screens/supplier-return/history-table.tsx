import { type Column, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import type { ItemRef } from '../../patterns/item-text';
import { itemNameColumn, itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { formatDateTime, type ReturnIssueView } from './types';

const t = messages.supplierReturn.history;

const itemCodeText = (row: ReturnIssueView): string =>
  row.itemCount > 1 ? t.table.moreItems(row.leadItemCode, row.itemCount - 1) : row.leadItemCode;

const leadItemRef = (row: ReturnIssueView): ItemRef => ({ itemId: row.leadItemId });

const buildColumns = (statusName: (code: string) => string): Column<ReturnIssueView>[] => [
  { key: 'goodsIssueNo', header: t.table.goodsIssueNo, width: '168px', align: 'center' },
  {
    key: 'statusCode',
    header: t.table.status,
    width: '96px',
    align: 'center',
    render: (row) => statusName(row.statusCode),
  },
  {
    key: 'supplier',
    header: t.table.supplier,
    width: '180px',
    render: (row) => row.supplierName ?? '',
  },
  { key: 'itemCode', header: t.table.itemCode, width: '160px', render: itemCodeText },
  itemNameColumn(leadItemRef),
  itemSpecColumn(leadItemRef),
  {
    key: 'issuedAt',
    header: t.table.issuedAt,
    align: 'center',
    width: '168px',
    render: (row) => formatDateTime(row.issuedAt),
  },
];

export interface HistoryTableProps {
  rows: ReturnIssueView[];
  isLoading: boolean;
  selectedIssueId: number | null;
  statusName: (code: string) => string;
  empty: ReactNode;
  onSelect: (goodsIssueId: number | null) => void;
}

export const HistoryTable = ({
  rows,
  isLoading,
  selectedIssueId,
  statusName,
  empty,
  onSelect,
}: HistoryTableProps) => {
  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.list}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  return (
    <ListTable
      label={t.panes.list}
      storageKey="omf-mes:supplier-return:columns:history"
      minWidth="1132px"
      columns={buildColumns(statusName)}
      rows={rows}
      getRowId={(row) => String(row.goodsIssueId)}
      pick={{
        columnKey: 'goodsIssueNo',
        label: (row) =>
          row.goodsIssueId === selectedIssueId
            ? t.actions.deselectRow(row.goodsIssueNo)
            : t.actions.selectRow(row.goodsIssueNo),
        currentId: selectedIssueId === null ? null : String(selectedIssueId),
        onPick: (row) => {
          onSelect(row.goodsIssueId);
        },
        onUnpick: () => {
          onSelect(null);
        },
      }}
      empty={empty}
    />
  );
};
