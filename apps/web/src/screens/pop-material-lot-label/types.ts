import type {
  components,
  MaterialLotSummary,
  MaterialLotTabRow,
  MaterialPackage,
  WaitingMaterialLotGroup,
} from '@omf-mes/api-client';

type PrinterResponse = components['schemas']['Printer'];

export type PrinterStatus = PrinterResponse['status'];

export interface PrinterView {
  printerName: string;
  displayName: string;
  status: PrinterStatus;
  statusMessage: string | null;
  isDefault: boolean;
}

export const toPrinterView = (data: PrinterResponse): PrinterView => ({
  printerName: data.printerName,
  displayName: data.displayName,
  status: data.status,
  statusMessage: data.statusMessage ?? null,
  isDefault: data.isDefault,
});

export const toHeadPrinter = (printers: PrinterView[]): PrinterView | null =>
  printers.find((printer) => printer.isDefault) ?? printers[0] ?? null;

export interface LabelLot {
  lotId: number;
  lotNo: string;
  supplierId: number;
  supplierCode: string;
  supplierName: string;
  itemId: number;
  itemCode: string;
  itemName: string;
  uomCode: string;
  lotQty: number;
  labelQty: number;
  labelQtyChanged: boolean;
  package: MaterialPackage | null;
  supplierLotNo: string | null;
  lifecycleStatusCode: MaterialLotSummary['lifecycleStatusCode'];
  statusCode: string;
  inboundLotNo: string | null;
  lastIssue: MaterialLotSummary['lastLabelIssue'];
  createdAt?: string;
  seq?: number;
  creationModeCode?: MaterialLotTabRow['creationModeCode'];
  purchaseOrderLine?: MaterialLotTabRow['purchaseOrderLine'];
  receivedAt?: string | null;
  voidedAt?: string | null;
}

export interface PairRef {
  supplierId: number;
  supplierCode: string;
  supplierName: string;
  itemId: number;
  itemCode: string;
  itemName: string;
  uomCode: string;
}

export const toLabelLotFromRow = (row: MaterialLotTabRow, pair: PairRef): LabelLot => ({
  lotId: row.lotId,
  lotNo: row.lotNo,
  supplierId: pair.supplierId,
  supplierCode: pair.supplierCode,
  supplierName: pair.supplierName,
  itemId: pair.itemId,
  itemCode: pair.itemCode,
  itemName: pair.itemName,
  uomCode: row.uomCode,
  lotQty: row.lotQty,
  labelQty: row.labelQty,
  labelQtyChanged: row.labelQtyChanged,
  package: row.package,
  supplierLotNo: row.supplierLotNo,
  lifecycleStatusCode: row.lifecycleStatusCode,
  statusCode: row.statusCode,
  inboundLotNo: row.inboundLotNo,
  lastIssue: row.lastLabelIssue,
  createdAt: row.createdAt,
  seq: row.seq,
  creationModeCode: row.creationModeCode,
  purchaseOrderLine: row.purchaseOrderLine,
  receivedAt: row.receivedAt,
  voidedAt: row.voidedAt,
});

export const pairKeyOf = (supplierId: number, itemId: number): string =>
  `${String(supplierId)}:${String(itemId)}`;

export const toLabelLots = (group: WaitingMaterialLotGroup): LabelLot[] =>
  group.lots.map((lot) => ({
    lotId: lot.lotId,
    lotNo: lot.lotNo,
    supplierId: group.supplierId,
    supplierCode: group.supplierCode,
    supplierName: group.supplierName,
    itemId: group.itemId,
    itemCode: group.itemCode,
    itemName: group.itemName,
    uomCode: group.uomCode,
    lotQty: lot.lotQty,
    labelQty: lot.labelQty,
    labelQtyChanged: lot.labelQtyChanged,
    package: lot.package,
    supplierLotNo: lot.supplierLotNo,
    lifecycleStatusCode: lot.lifecycleStatusCode,
    statusCode: lot.statusCode,
    inboundLotNo: lot.inboundLotNo,
    lastIssue: lot.lastLabelIssue,
    createdAt: lot.createdAt,
  }));

export const isWaiting = (lot: LabelLot): boolean => lot.lifecycleStatusCode === 'WAITING';

export const isVoided = (lot: LabelLot): boolean => lot.lifecycleStatusCode === 'VOIDED';

export const hasFailedPrint = (lot: Pick<LabelLot, 'lastIssue'>): boolean =>
  lot.lastIssue?.printOutcome === 'FAILED';

export const isUnprinted = (lot: Pick<LabelLot, 'lastIssue'>): boolean =>
  lot.lastIssue === null || hasFailedPrint(lot);
