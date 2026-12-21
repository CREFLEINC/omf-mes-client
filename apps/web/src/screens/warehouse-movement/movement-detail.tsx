import type {
  WarehouseMovementDocument,
  WarehouseMovementRange,
  WarehouseMovementStock,
} from '@omf-mes/api-client';
import { Button, Chip, type Column, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { ListEmpty } from '../../patterns/list-empty';
import { ListTable } from '../../patterns/list-table';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { formatBaseQty, formatQty } from '../../patterns/package-qty';
import { formatDay } from '../production-warehouse-replenishment/types';
import { DifferenceForm } from './difference-form';
import { DOCUMENT_TONE, documentKey, documentStatusText } from './model';
import { useMovementDetail } from './queries';
import { ReceiptCancelDialog } from './receipt-cancel-dialog';

const t = messages.warehouseMovement;
const td = t.detail;

const stockQty = (
  key: string,
  header: string,
  width: string,
  value: (row: WarehouseMovementStock) => number,
  tone?: string,
): Column<WarehouseMovementStock> => ({
  key,
  header,
  width,
  align: 'end',
  render: (row) =>
    tone !== undefined && value(row) !== 0 ? (
      <strong className={tone}>{formatQty(value(row))}</strong>
    ) : (
      formatQty(value(row))
    ),
});

const STOCK_COLUMNS: Column<WarehouseMovementStock>[] = [
  stockQty('opening', td.stock.opening, '76px', (row) => row.openingQty),
  stockQty('received', td.stock.received, '68px', (row) => row.receivedQty),
  stockQty('issued', td.stock.issued, '76px', (row) => row.productionIssuedQty),
  stockQty('returned', td.stock.returned, '60px', (row) => row.returnedQty),
  stockQty('other', td.stock.other, '76px', (row) => row.otherQty),
  stockQty('calculated', td.stock.calculated, '76px', (row) => row.calculatedQty),
  stockQty('system', td.stock.system, '88px', (row) => row.systemQty),
  stockQty('difference', td.stock.difference, '60px', (row) => row.differenceQty, 'movement-short'),
  stockQty('inTransit', td.stock.inTransit, '68px', (row) => row.inTransitQty, 'movement-transit'),
];

const firstRowsOfReceipts = (rows: readonly WarehouseMovementDocument[]): Set<string> => {
  const seen = new Set<number>();
  const firsts = new Set<string>();
  for (const row of rows) {
    if (row.shopfloorReceiptId === null || seen.has(row.shopfloorReceiptId)) continue;
    seen.add(row.shopfloorReceiptId);
    firsts.add(documentKey(row));
  }
  return firsts;
};

const documentColumns = (
  cancellable: Set<string>,
  onCancel: (row: WarehouseMovementDocument) => void,
): Column<WarehouseMovementDocument>[] => [
  {
    key: 'date',
    header: td.columns.date,
    width: '92px',
    align: 'center',
    render: (row) => formatDay(row.businessDate),
  },
  {
    key: 'direction',
    header: td.columns.direction,
    width: '48px',
    align: 'center',
    render: (row) => td.direction[row.directionCode],
  },
  { key: 'no', header: td.columns.no, render: (row) => row.documentNo },
  {
    key: 'sent',
    header: td.columns.sent,
    width: '76px',
    align: 'end',
    render: (row) => formatQty(row.sentQty),
  },
  {
    key: 'received',
    header: td.columns.received,
    width: '76px',
    align: 'end',
    render: (row) => (row.receivedQty === null ? t.none : formatQty(row.receivedQty)),
  },
  {
    key: 'status',
    header: td.columns.status,
    width: '96px',
    render: (row) => (
      <Chip size="sm" status={DOCUMENT_TONE[row.statusCode]}>
        {documentStatusText(row)}
      </Chip>
    ),
  },
  {
    key: 'action',
    header: td.columns.action,
    width: '80px',
    align: 'center',
    render: (row) =>
      !cancellable.has(documentKey(row)) ? null : (
        <Button
          size="sm"
          variant="text"
          aria-label={td.cancelReceipt(row.documentNo)}
          onClick={() => onCancel(row)}
        >
          {t.receiptCancel.action}
        </Button>
      ),
  },
];

export interface MovementDetailProps {
  itemId: number;
  range: WarehouseMovementRange;
  endsToday: boolean;
}

export const MovementDetail = ({ itemId, range, endsToday }: MovementDetailProps) => {
  const detail = useMovementDetail(itemId, range);
  const [cancelling, setCancelling] = useState<WarehouseMovementDocument | null>(null);
  if (detail.isError) {
    return <LoadErrorAlert error={detail.error} onRetry={() => void detail.refetch()} />;
  }
  if (detail.data === undefined) return <Skeleton variant="rect" height="20rem" />;

  const { item, stock, documents } = detail.data;
  return (
    <div className="replenishment-detail">
      <div className="replenishment-detail-title">
        <h2 className="pane-title">{`${item.itemName} (${item.itemCode})`}</h2>
      </div>
      <h3 className="subsection-title">{td.stockTitle(item.uomCode)}</h3>
      <ListTable
        label={td.stockTitle(item.uomCode)}
        storageKey="omf-mes:warehouse-movement:columns:stock"
        columns={STOCK_COLUMNS}
        rows={[stock]}
        getRowId={() => 'stock'}
      />
      <p
        className={
          stock.differenceQty === 0
            ? 'field-note movement-note'
            : 'field-note movement-note movement-short'
        }
      >
        {stock.differenceQty === 0
          ? td.stockMatched
          : td.stockDifferent(formatBaseQty(Math.abs(stock.differenceQty), item.uomCode))}
      </p>
      {!endsToday && <p className="field-note movement-note">{td.systemIsNow}</p>}
      <h3 className="subsection-title">{td.documentsTitle}</h3>
      <ListTable
        label={td.documentsTitle}
        storageKey="omf-mes:warehouse-movement:columns:documents"
        columns={documentColumns(firstRowsOfReceipts(documents), setCancelling)}
        rows={documents}
        getRowId={documentKey}
        empty={<ListEmpty title={td.documentsEmpty} />}
      />
      {documents
        .filter((row) => row.openDifferenceQty > 0 || row.approvalPending)
        .map((row) => (
          <DifferenceForm key={documentKey(row)} document={row} uomCode={item.uomCode} />
        ))}
      {cancelling !== null &&
        cancelling.shopfloorReceiptId !== null &&
        cancelling.shopfloorReceiptVersionNo !== null && (
          <ReceiptCancelDialog
            document={cancelling}
            shopfloorReceiptId={cancelling.shopfloorReceiptId}
            versionNo={cancelling.shopfloorReceiptVersionNo}
            onClose={() => setCancelling(null)}
          />
        )}
    </div>
  );
};
