import { Button, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { ListTable } from '../../patterns/list-table';
import { SERVER_STATUS_WORDS, statusWord } from '../../patterns/status-words';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import { formatDateTime, type ReceiptView } from './types';

const t = messages.supplierReturn;

export const TABLE_MIN_WIDTH_PX = 928;

export interface GrColumnsInput {
  selectedReceiptId: number | null;
  warehouseLookup: ReferenceSource;
  receiptTypeName?: (code: string) => string;
  statusName?: (code: string) => string;
  isLocked: boolean;
  onToggleSelect: (goodsReceiptId: number) => void;
}

const asIs = (code: string): string => code;

export const buildGrColumns = ({
  warehouseLookup,
  receiptTypeName = asIs,
  statusName = asIs,
}: Pick<
  GrColumnsInput,
  'warehouseLookup' | 'receiptTypeName' | 'statusName'
>): Column<ReceiptView>[] => [
  { key: 'goodsReceiptNo', header: t.table.goodsReceiptNo, width: '168px' },
  {
    key: 'warehouse',
    header: t.table.warehouse,
    render: (row) => describeReference(toReference(warehouseLookup, row.warehouseId)),
  },
  {
    key: 'receiptTypeCode',
    header: t.table.receiptType,
    align: 'center',
    width: '128px',
    render: (row) => receiptTypeName(row.receiptTypeCode),
  },
  {
    key: 'receiptDatetime',
    header: t.table.receiptDatetime,
    align: 'center',
    width: '168px',
    render: (row) => formatDateTime(row.receiptDatetime),
  },
  {
    key: 'statusCode',
    header: t.table.status,
    align: 'center',
    width: '128px',
    render: (row) =>
      statusWord(
        SERVER_STATUS_WORDS.LOGISTICS_DOCUMENT_STATUS,
        row.statusCode,
        statusName(row.statusCode),
      ),
  },
];

export interface GrTableProps extends GrColumnsInput {
  rows: ReceiptView[];
  isLoading: boolean;
  isBeyondLast: boolean;
  onFirstPage: () => void;
  onRetryReferences: () => void;
}

export const GrTable = ({
  rows,
  isLoading,
  isBeyondLast,
  selectedReceiptId,
  warehouseLookup,
  receiptTypeName,
  statusName,
  isLocked,
  onFirstPage,
  onToggleSelect,
  onRetryReferences,
}: GrTableProps) => {
  const columns = buildGrColumns({ warehouseLookup, receiptTypeName, statusName });

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.goodsReceipts}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const emptySlot = (): ReactNode =>
    isBeyondLast ? (
      <EmptyState
        size="sm"
        live
        title={t.empty.beyondLastTitle}
        description={t.empty.beyondLastDescription}
        action={
          <Button variant="outlined" disabled={isLocked} onClick={onFirstPage}>
            {t.actions.goFirstPage}
          </Button>
        }
      />
    ) : (
      <EmptyState
        size="sm"
        live
        title={t.empty.noResultTitle}
        description={t.empty.noResultDescription}
      />
    );

  return (
    <>
      <ListTable
        label={t.panes.list}
        storageKey="omf-mes:supplier-return:columns:receipts"
        minWidth={`${String(TABLE_MIN_WIDTH_PX)}px`}
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.goodsReceiptId)}
        pick={{
          columnKey: 'goodsReceiptNo',
          label: (row) =>
            row.goodsReceiptId === selectedReceiptId
              ? t.actions.deselectRow(row.goodsReceiptNo)
              : t.actions.selectRow(row.goodsReceiptNo),
          currentId: selectedReceiptId === null ? null : String(selectedReceiptId),
          onPick: (row) => {
            if (!isLocked) onToggleSelect(row.goodsReceiptId);
          },
          onUnpick: () => {
            if (!isLocked && selectedReceiptId !== null) onToggleSelect(selectedReceiptId);
          },
        }}
        empty={emptySlot()}
      />

      {warehouseLookup.isError && (
        <div className="field-cell">
          <span className="field-note">{t.reasons.referencesFailed}</span>
          <Button variant="outlined" size="sm" onClick={onRetryReferences}>
            {messages.common.retry}
          </Button>
        </div>
      )}
    </>
  );
};
