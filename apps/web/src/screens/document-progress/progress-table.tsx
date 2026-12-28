import { Button, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { FitLine } from '../../patterns/fit-line';
import { itemNameColumn, itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { readCancelAvailability } from './cancel-availability';
import type { CodeNameOf } from './queries';
import type { DocumentProgressView } from './types';

const t = messages.documentProgress;

export interface ProgressColumnsInput {
  statusName: CodeNameOf;
  subTypeName: CodeNameOf;
}

export const buildProgressColumns = ({
  statusName,
  subTypeName,
}: ProgressColumnsInput): Column<DocumentProgressView>[] => [
  { key: 'documentDate', header: t.table.documentDate, width: '104px', align: 'center' },
  {
    key: 'itemCode',
    header: t.table.itemCode,
    render: (row) => {
      if (row.itemCode === null) return t.values.empty;
      return (
        <FitLine
          text={row.itemCount > 1 ? t.items.more(row.itemCode, row.itemCount - 1) : row.itemCode}
        />
      );
    },
  },
  itemNameColumn((row) => ({ itemCode: row.itemCode })),
  itemSpecColumn((row) => ({ itemCode: row.itemCode })),
  {
    key: 'documentSubTypeCode',
    header: t.table.subType,
    align: 'center',
    width: '80px',
    render: (row) =>
      row.documentSubTypeCode === null ? t.values.empty : subTypeName(row.documentSubTypeCode),
  },
  {
    key: 'statusCode',
    header: t.table.status,
    width: '112px',
    align: 'center',
    render: (row) => statusName(row.statusCode),
  },
  {
    key: 'plannedQty',
    header: t.table.plannedQty,
    width: '88px',
    align: 'center',
    render: (row) => String(row.plannedQty),
  },
  {
    key: 'processedQty',
    header: t.table.processedQty,
    width: '88px',
    align: 'center',
    render: (row) => String(row.processedQty),
  },
  {
    key: 'remainingQty',
    header: t.table.remainingQty,
    width: '88px',
    align: 'center',
    render: (row) => String(row.remainingQty),
  },
  {
    key: 'successorCount',
    header: t.table.successorCount,
    width: '56px',
    align: 'center',
    render: (row) => String(row.successorCount),
  },
  {
    key: 'cancelAvailability',
    header: t.table.cancelAvailability,
    align: 'center',
    width: '84px',
    render: (row) => (readCancelAvailability(row).kind === 'available' ? 'Y' : 'N'),
  },
];

export type ListEmptyReason = 'typesPending' | 'noDocumentType' | 'beyondLast' | 'noResult';

export interface EmptyReasonInput {
  isTypeListPending: boolean;
  hasDocumentType: boolean;
  isBeyondLast: boolean;
}

export const readEmptyReason = ({
  isTypeListPending,
  hasDocumentType,
  isBeyondLast,
}: EmptyReasonInput): ListEmptyReason => {
  if (isTypeListPending) return 'typesPending';
  if (!hasDocumentType) return 'noDocumentType';

  return isBeyondLast ? 'beyondLast' : 'noResult';
};

export interface ProgressTableProps extends EmptyReasonInput, ProgressColumnsInput {
  rows: DocumentProgressView[];
  isLoading: boolean;
  onFirstPage: () => void;
  selectedDocumentId: number | null;
  isLocked: boolean;
  onSelect: (documentId: number) => void;
}

const rowIdOf = (row: DocumentProgressView): string =>
  `${row.documentTypeCode}:${String(row.documentId)}`;

export const ProgressTable = ({
  rows,
  isLoading,
  isTypeListPending,
  hasDocumentType,
  isBeyondLast,
  onFirstPage,
  selectedDocumentId,
  isLocked,
  onSelect,
  statusName,
  subTypeName,
}: ProgressTableProps) => {
  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.list}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const emptySlot = (): ReactNode => {
    switch (readEmptyReason({ isTypeListPending, hasDocumentType, isBeyondLast })) {
      case 'typesPending':
        return <EmptyState size="sm" title={t.empty.typesPendingTitle} />;
      case 'noDocumentType':
        return <EmptyState size="sm" title={t.empty.noDocumentTypeTitle} />;
      case 'beyondLast':
        return (
          <EmptyState
            size="sm"
            live
            title={t.empty.beyondLastTitle}
            action={
              <Button variant="outlined" onClick={onFirstPage}>
                {t.actions.goFirstPage}
              </Button>
            }
          />
        );
      case 'noResult':
        return <EmptyState size="sm" live title={t.empty.noResultTitle} />;
    }
  };

  const selectedRow = rows.find((row) => row.documentId === selectedDocumentId);

  return (
    <ListTable
      label={t.panes.list}
      storageKey="omf-mes:document-progress:columns:list"
      scrollX={false}
      columns={buildProgressColumns({ statusName, subTypeName })}
      rows={rows}
      getRowId={rowIdOf}
      pick={{
        columnKey: 'documentDate',
        label: (row) => t.actions.selectRow(row.documentNo),
        currentId: selectedRow === undefined ? null : rowIdOf(selectedRow),
        onPick: (row) => {
          if (!isLocked) onSelect(row.documentId);
        },
      }}
      empty={emptySlot()}
    />
  );
};
