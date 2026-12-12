import { plantToday } from '../../patterns/plant-time';

import {
  INVENTORY_STATUS_HOLD,
  QUALITY_STATUS_PENDING,
  RECEIPT_TYPE_RETURN,
  SOURCE_DOCUMENT_SHIPMENT,
} from './codes';
import type { ActiveLine } from './line-draft';
import type { GoodsReceiptCreate, GoodsReceiptLineCreate, WarehouseView } from './types';

export interface ReceiptDraft {
  reasonCode: string;
  remarks: string;
  warehouseId: string;
  locationId: string;
}

export const EMPTY_RECEIPT_DRAFT: ReceiptDraft = {
  reasonCode: '',
  remarks: '',
  warehouseId: '',
  locationId: '',
};

export interface ReceiptInput {
  shipmentId: number | null;
  warehouse: WarehouseView;
  locationId: number;
  lines: readonly ActiveLine[];
  draft: ReceiptDraft;
  now: Date;
}

const pad = (value: number, length = 2): string => String(value).padStart(length, '0');

const offsetText = (at: Date): string => {
  const minutes = -at.getTimezoneOffset();
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);

  return `${sign}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`;
};

export const toLocalDate = (at: Date): string =>
  `${String(at.getFullYear())}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;

export const toOffsetDateTime = (at: Date): string =>
  `${toLocalDate(at)}T${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}${offsetText(at)}`;

const toLine = (line: ActiveLine, destinationLocationId: number): GoodsReceiptLineCreate => ({
  itemId: line.source.itemId,
  lotId: line.source.lotId,
  receiptQty: line.qty,
  uomId: line.source.uomId,
  qualityStatusCode: QUALITY_STATUS_PENDING,
  inventoryStatusCode: INVENTORY_STATUS_HOLD,
  destinationLocationId,
  ...(line.source.allocationId === null
    ? {}
    : { originalShipmentLotAllocationId: line.source.allocationId }),
});

export const toGoodsReceiptBody = (input: ReceiptInput): GoodsReceiptCreate => ({
  receiptTypeCode: RECEIPT_TYPE_RETURN,
  plantId: input.warehouse.plantId,
  warehouseId: input.warehouse.warehouseId,
  receiptDatetime: toOffsetDateTime(input.now),
  businessDate: plantToday(input.now),
  ...(input.shipmentId === null
    ? {}
    : { sourceDocumentTypeCode: SOURCE_DOCUMENT_SHIPMENT, sourceDocumentId: input.shipmentId }),
  ...(input.draft.reasonCode === '' ? {} : { reasonCode: input.draft.reasonCode }),
  ...(input.draft.remarks.trim() === '' ? {} : { remarks: input.draft.remarks.trim() }),
  lines: input.lines.map((line) => toLine(line, input.locationId)),
});
