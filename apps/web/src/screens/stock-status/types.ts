import type {
  components,
  InventoryBalanceForward,
  InventoryTransactionLineEntry,
} from '@omf-mes/api-client';

type InventoryBalanceResponse = InventoryBalanceForward;
type LotDetailResponse = components['schemas']['LotDetailResponse'];
type InventoryTransactionResponse = components['schemas']['InventoryTransaction'];
type InventoryTransactionDetailResponse =
  components['schemas']['InventoryTransactionDetailResponse'];

export type PageMeta = components['schemas']['PageMeta'];

export type BalanceGroupBy = InventoryBalanceResponse['groupBy'];

export interface BalanceView {
  groupBy: BalanceGroupBy;
  inventoryBalanceId: number | null;
  warehouseId: number | null;
  locationId: number | null;
  itemId: number;
  itemCode: string | null;
  itemName: string | null;
  locationCode: string | null;
  locationName: string | null;
  locationAliasName?: string | null;
  warehouseName?: string | null;
  itemSpec?: string | null;
  lotId: number | null;
  lotNo: string | null;
  qualityStatusCode: string | null;
  inventoryStatusCode: string | null;
  ownershipTypeCode: string;
  ownerPartnerId: number | null;
  onHandQty: number;
  reservedQty: number;
  pickedQty: number;
  blockedQty: number;
  inTransitQty: number;
  availableQty: number;
  uomId: number;
  heldLotCount: number | null;
  lastTransactionAt: string | null;
  inboundLotId: number | null;
  inboundLotNo: string | null;
}

export const toBalanceView = (data: InventoryBalanceResponse): BalanceView => ({
  groupBy: data.groupBy,
  inventoryBalanceId: data.inventoryBalanceId ?? null,
  warehouseId: data.warehouseId ?? null,
  locationId: data.locationId ?? null,
  itemId: data.itemId,
  itemCode: data.itemCode ?? null,
  itemName: data.itemName ?? null,
  locationCode: data.locationCode ?? null,
  locationName: data.locationName ?? null,
  locationAliasName: data.locationAliasName ?? null,
  warehouseName: data.warehouseName ?? null,
  itemSpec: data.itemSpec ?? null,
  lotId: data.lotId ?? null,
  lotNo: data.lotNo ?? null,
  qualityStatusCode: data.qualityStatusCode ?? null,
  inventoryStatusCode: data.inventoryStatusCode ?? null,
  ownershipTypeCode: data.ownershipTypeCode,
  ownerPartnerId: data.ownerPartnerId ?? null,
  onHandQty: data.onHandQty,
  reservedQty: data.reservedQty,
  pickedQty: data.pickedQty,
  blockedQty: data.blockedQty,
  inTransitQty: data.inTransitQty ?? 0,
  availableQty: data.availableQty,
  uomId: data.uomId,
  heldLotCount: data.heldLotCount ?? null,
  lastTransactionAt: data.lastTransactionAt ?? null,
  inboundLotId: data.inboundLotId ?? null,
  inboundLotNo: data.inboundLotNo ?? null,
});

const toIdentityKey = (value: string | number | null): string =>
  value === null ? '-' : String(value);

export const toRowKey = (row: BalanceView): string =>
  [
    toIdentityKey(row.itemId),
    toIdentityKey(row.lotId),
    toIdentityKey(row.locationId),
    toIdentityKey(row.qualityStatusCode),
    toIdentityKey(row.inventoryStatusCode),
    toIdentityKey(row.ownershipTypeCode),
    toIdentityKey(row.ownerPartnerId),
  ].join(':');

export const toGroupKey = (row: BalanceView, axis: 'item' | 'location'): string =>
  toIdentityKey(axis === 'item' ? row.itemId : row.locationId);

export interface BalanceListResult {
  items: BalanceView[];
  page: PageMeta;
}

export interface LotView {
  lotId: number;
  lotNo: string;
  itemId: number;
  lotTypeCode: string;
  statusCode: string;
  initialQty: number;
  uomId: number;
  manufacturedAt: string | null;
  expiryDate: string | null;
  remarks: string | null;
}

export interface LotHoldView {
  lotHoldId: number;
  reasonCode: string;
  statusCode: string;
  heldAt: string;
  holdQty: number | null;
  uomId: number | null;
  releaseCondition: string | null;
  remarks: string | null;
}

export interface LotExternalIdentifierView {
  lotExternalIdentifierId: number;
  identifierTypeCode: string;
  externalIdentifier: string;
  partnerId: number | null;
  externalSystemCode: string | null;
}

export interface LotDetailView {
  lot: LotView;
  externalIdentifiers: LotExternalIdentifierView[];
  holds: LotHoldView[];
}

export const toLotDetailView = (data: LotDetailResponse): LotDetailView => ({
  lot: {
    lotId: data.lot.lotId,
    lotNo: data.lot.lotNo,
    itemId: data.lot.itemId,
    lotTypeCode: data.lot.lotTypeCode,
    statusCode: data.lot.statusCode,
    initialQty: data.lot.initialQty,
    uomId: data.lot.uomId,
    manufacturedAt: data.lot.manufacturedAt ?? null,
    expiryDate: data.lot.expiryDate ?? null,
    remarks: data.lot.remarks ?? null,
  },
  externalIdentifiers: data.externalIdentifiers.map((identifier) => ({
    lotExternalIdentifierId: identifier.lotExternalIdentifierId,
    identifierTypeCode: identifier.identifierTypeCode,
    externalIdentifier: identifier.externalIdentifier,
    partnerId: identifier.partnerId ?? null,
    externalSystemCode: identifier.externalSystemCode ?? null,
  })),
  holds: data.holds.map((hold) => ({
    lotHoldId: hold.lotHoldId,
    reasonCode: hold.reasonCode,
    statusCode: hold.statusCode,
    heldAt: hold.heldAt,
    holdQty: hold.holdQty ?? null,
    uomId: hold.uomId ?? null,
    releaseCondition: hold.releaseCondition ?? null,
    remarks: hold.remarks ?? null,
  })),
});

export interface TransactionView {
  inventoryTransactionId: number;
  businessDate: string;
  transactionNo: string;
  transactionTypeCode: string;
  sourceDocumentTypeCode: string;
  statusCode: string;
  occurredAt: string;
  isReversal: boolean;
}

export const toTransactionView = (data: InventoryTransactionResponse): TransactionView => ({
  inventoryTransactionId: data.inventoryTransactionId,
  businessDate: data.businessDate,
  transactionNo: data.transactionNo,
  transactionTypeCode: data.transactionTypeCode,
  sourceDocumentTypeCode: data.sourceDocumentTypeCode,
  statusCode: data.statusCode,
  occurredAt: data.occurredAt,
  isReversal: (data.reversalOfTransactionId ?? null) !== null,
});

export type HistoryLineView = Omit<
  InventoryTransactionLineEntry,
  'sourceDocumentId' | 'reversalOfTransactionId'
> & { isReversal: boolean };

export const toHistoryLineView = ({
  sourceDocumentId: _sourceDocumentId,
  reversalOfTransactionId,
  ...line
}: InventoryTransactionLineEntry): HistoryLineView => ({
  ...line,
  isReversal: reversalOfTransactionId !== null,
});

export const toHistoryLineKey = (row: HistoryLineView): string =>
  [toIdentityKey(row.businessDate), toIdentityKey(row.inventoryTransactionLineId)].join(':');

export interface HistoryLineListResult {
  items: HistoryLineView[];
  page: PageMeta;
}

export interface TransactionRef {
  businessDate: string;
  transactionId: number;
}

export interface TransactionLineView {
  inventoryTransactionLineId: number;
  lineNo: number;
  itemId: number;
  lotId: number | null;
  qty: number;
  uomId: number;
  fromWarehouseId: number | null;
  fromLocationId: number | null;
  toWarehouseId: number | null;
  toLocationId: number | null;
}

export interface TransactionDetailView {
  transaction: TransactionView;
  lines: TransactionLineView[];
}

export const toTransactionDetailView = (
  data: InventoryTransactionDetailResponse,
): TransactionDetailView => ({
  transaction: toTransactionView(data.inventoryTransaction),
  lines: data.lines.map((line) => ({
    inventoryTransactionLineId: line.inventoryTransactionLineId,
    lineNo: line.lineNo,
    itemId: line.itemId,
    lotId: line.lotId ?? null,
    qty: line.qty,
    uomId: line.uomId,
    fromWarehouseId: line.fromWarehouseId ?? null,
    fromLocationId: line.fromLocationId ?? null,
    toWarehouseId: line.toWarehouseId ?? null,
    toLocationId: line.toLocationId ?? null,
  })),
});

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
  plantId?: number;
  warehouseTypeCode?: string;
}

export interface SelectOption {
  value: string;
  label: string;
}
