import type {
  MovementDocumentStatusCode,
  WarehouseMovementDocument,
  WarehouseMovementRange,
  WarehouseMovementStock,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { formatBaseQty, formatQty } from '../../patterns/package-qty';
import {
  PcGrid,
  PcLoadFailed,
  pcMidColumn,
  pcQtyColumn,
  pcTextColumn,
  type PcColumn,
} from '../../patterns/pop-pc';
import { documentKey, documentRows, documentStatusText } from '../warehouse-movement/model';
import { useMovementDetail } from '../warehouse-movement/queries';

const t = messages.popStockInquiry;
const td = messages.warehouseMovement.detail;

const STATUS_CLASS: Record<MovementDocumentStatusCode, string | undefined> = {
  DIFFERENCE: 'psi-bad',
  LATE: 'psi-bad',
  IN_TRANSIT: 'psi-warn',
  RECEIVED: undefined,
};

export const statusClass = (code: MovementDocumentStatusCode): string | undefined =>
  STATUS_CLASS[code];

export const movementQty = (qty: number, tone: 'psi-warn' | 'psi-bad') =>
  qty === 0 ? formatQty(qty) : <span className={tone}>{formatQty(qty)}</span>;

const stockColumns: PcColumn<WarehouseMovementStock>[] = [
  pcQtyColumn('opening', td.stock.opening, 120, (row) => formatQty(row.openingQty)),
  pcQtyColumn('received', td.stock.received, 120, (row) => formatQty(row.receivedQty)),
  pcQtyColumn('issued', td.stock.issued, 120, (row) => formatQty(row.productionIssuedQty)),
  pcQtyColumn('returned', td.stock.returned, 120, (row) => formatQty(row.returnedQty)),
  pcQtyColumn('other', td.stock.other, 120, (row) => formatQty(row.otherQty)),
  pcQtyColumn('calculated', td.stock.calculated, 120, (row) => formatQty(row.calculatedQty)),
  pcQtyColumn('system', td.stock.system, 120, (row) => formatQty(row.systemQty)),
  pcQtyColumn('difference', td.stock.difference, 120, (row) =>
    movementQty(row.differenceQty, 'psi-bad'),
  ),
  pcQtyColumn('inTransit', td.stock.inTransit, 120, (row) =>
    movementQty(row.inTransitQty, 'psi-warn'),
  ),
];

const documentColumns: PcColumn<WarehouseMovementDocument>[] = [
  pcMidColumn('no', t.columns.no, 52, (_row, index) => index + 1),
  pcMidColumn('date', td.columns.date, 120, (row) => row.businessDate),
  pcMidColumn('direction', td.columns.direction, 90, (row) => td.direction[row.directionCode]),
  pcTextColumn('documentNo', td.columns.no, 260, (row) => row.documentNo),
  pcQtyColumn('sent', td.columns.sent, 140, (row) => formatQty(row.sentQty)),
  pcQtyColumn('received', td.columns.received, 140, (row) =>
    row.receivedQty === null ? t.none : formatQty(row.receivedQty),
  ),
  pcMidColumn('status', td.columns.status, 180, (row) => (
    <span className={statusClass(row.statusCode)}>{documentStatusText(row)}</span>
  )),
  pcMidColumn('pending', t.movement.approval, 140, (row) =>
    row.approvalPending ? t.movement.pending : t.none,
  ),
  pcTextColumn('reason', t.movement.reason, undefined, (row) => row.differenceReasonName ?? t.none),
];

export const MovementDetailPanes = ({
  itemId,
  range,
  endsToday,
  currentDocumentNo,
}: {
  itemId: number;
  range: WarehouseMovementRange;
  endsToday: boolean;
  currentDocumentNo: string | null;
}) => {
  const detail = useMovementDetail(itemId, range);
  const { item, stock, documents } = detail.data ?? {};
  const failed = (
    <PcLoadFailed
      title={t.movement.loadFailed}
      retryLabel={t.retry}
      onRetry={() => void detail.refetch()}
    />
  );

  return (
    <section className="psi-section">
      <div className="psi-head">
        <h2>{item === undefined ? td.label : td.stockTitle(item.uomCode)}</h2>
        {item === undefined ? null : (
          <span className="psi-note">{`${item.itemCode} ${item.itemName}`}</span>
        )}
        {item === undefined || stock === undefined ? null : stock.differenceQty === 0 ? (
          <span className="psi-note">{td.stockMatched}</span>
        ) : (
          <span className="psi-bad">
            {td.stockDifferent(formatBaseQty(Math.abs(stock.differenceQty), item.uomCode))}
          </span>
        )}
        {stock === undefined || endsToday ? null : (
          <span className="psi-note">{td.systemIsNow}</span>
        )}
      </div>
      <div className="psi-pair">
        <PcGrid
          label={td.label}
          storageKey="omf-mes:pop-pc:columns:movement:stock"
          columns={stockColumns}
          rows={stock === undefined ? [] : [stock]}
          rowKey={() => 'stock'}
          rowClass={() => 'is-fixed'}
          isLoading={!detail.isError}
          empty={failed}
        />
        {detail.isError ? null : (
          <PcGrid
            label={td.documentsTitle}
            storageKey="omf-mes:pop-pc:columns:movement:item-documents"
            columns={documentColumns}
            rows={documents === undefined ? [] : documentRows(documents)}
            rowKey={documentKey}
            isCurrent={(row) => row.documentNo === currentDocumentNo}
            revealKey={currentDocumentNo}
            rowClass={() => 'is-fixed'}
            isLoading={detail.isPending}
            empty={td.documentsEmpty}
          />
        )}
      </div>
    </section>
  );
};
