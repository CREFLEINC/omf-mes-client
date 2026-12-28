import type {
  components,
  InventoryTransactionLineEnd,
  InventoryTransactionLineEntry,
} from '@omf-mes/api-client';

import { EXPIRY_SOON_DAYS } from './expiry';
import {
  toHistoryLineView,
  type BalanceView,
  type HistoryLineView,
  type LotDetailView,
  type TransactionDetailView,
  type TransactionView,
} from './types';

const BASE_BALANCE: BalanceView = {
  groupBy: 'ITEM',
  inventoryBalanceId: null,
  warehouseId: 9101,
  locationId: null,
  itemId: 9301,
  itemCode: 'SAMPLE-ITEM-01',
  itemName: '합성 품목 가',
  locationCode: null,
  locationName: null,
  lotId: null,
  lotNo: null,
  qualityStatusCode: 'SAMPLE_Q_A',
  inventoryStatusCode: 'SAMPLE_I_A',
  ownershipTypeCode: 'SAMPLE_OWN_A',
  ownerPartnerId: null,
  onHandQty: 120,
  reservedQty: 20,
  pickedQty: 5,
  blockedQty: 10,
  inTransitQty: 0,
  availableQty: 77,
  uomId: 9501,
  heldLotCount: 0,
  lastTransactionAt: '2026-08-06T09:12:00+09:00',
  inboundLotId: null,
  inboundLotNo: null,
};

export const balance = (overrides: Partial<BalanceView> = {}): BalanceView => ({
  ...BASE_BALANCE,
  ...overrides,
});

export const itemViewFixtures: BalanceView[] = [
  balance(),
  balance({
    itemId: 9302,
    itemCode: 'SAMPLE-ITEM-02',
    itemName: '합성 품목 나',
    qualityStatusCode: 'SAMPLE_Q_B',
    ownerPartnerId: 9601,
    onHandQty: -4,
    availableQty: -4,
    blockedQty: 0,
    heldLotCount: 2,
  }),
  balance({
    itemId: 9303,
    itemCode: 'SAMPLE-ITEM-03',
    itemName: '합성 품목 다',
    onHandQty: 0,
    reservedQty: 0,
    pickedQty: 0,
    blockedQty: 0,
    availableQty: 0,
    heldLotCount: null,
    lastTransactionAt: null,
  }),
];

export const lotViewFixtures: BalanceView[] = [
  balance({ groupBy: 'LOT', lotId: 9401, lotNo: 'SAMPLE-LOT-0001' }),
  balance({
    groupBy: 'LOT',
    lotId: 9402,
    lotNo: 'SAMPLE-LOT-0002',
    onHandQty: 30,
    availableQty: 30,
    blockedQty: 0,
  }),
  balance({
    groupBy: 'LOT',
    itemId: 9302,
    itemCode: 'SAMPLE-ITEM-02',
    itemName: '합성 품목 나',
    lotId: 9403,
    onHandQty: 8,
    availableQty: 8,
    blockedQty: 0,
    heldLotCount: null,
  }),
];

export const locationViewFixtures: BalanceView[] = [
  balance({
    groupBy: 'LOCATION',
    locationId: 9201,
    locationCode: 'SAMPLE-LOC-01',
    locationName: '합성 위치 가',
  }),
  balance({
    groupBy: 'LOCATION',
    locationId: 9201,
    locationCode: 'SAMPLE-LOC-01',
    locationName: '합성 위치 가',
    itemId: 9302,
    itemCode: 'SAMPLE-ITEM-02',
    itemName: '합성 품목 나',
    onHandQty: 12,
    availableQty: 12,
    blockedQty: 0,
  }),
  balance({
    groupBy: 'LOCATION',
    locationId: 9202,
    locationCode: 'SAMPLE-LOC-02',
    locationName: '합성 위치 나',
    onHandQty: 40,
    availableQty: 40,
    blockedQty: 0,
  }),
];

export const warehouseFixtures = [
  {
    warehouseId: 9101,
    warehouseCode: 'SAMPLE-WH-01',
    warehouseName: '합성 자재창고 가',
    isActive: true,
  },
  {
    warehouseId: 9102,
    warehouseCode: 'SAMPLE-WH-02',
    warehouseName: '합성 자재창고 나',
    isActive: true,
  },
];

export const locationFixtures = [
  {
    locationId: 9201,
    locationCode: 'SAMPLE-LOC-01',
    locationName: '합성 위치 가',
    isActive: true,
  },
];

export const itemFixtures = [
  { itemId: 9301, itemCode: 'SAMPLE-ITEM-01', itemName: '합성 품목 가', isActive: true },
  { itemId: 9309, itemCode: 'SAMPLE-ITEM-09', itemName: '합성 품목 자', isActive: false },
];

export const lotFixtures = [
  { lotId: 9401, lotNo: 'SAMPLE-LOT-0001' },
  { lotId: 9402, lotNo: 'SAMPLE-LOT-0002' },
];

export const uomFixtures = [
  { uomId: 9501, uomCode: 'SAMPLE-EA', uomName: '합성 단위 개', isActive: true },
];

export const partnerFixtures = [
  {
    partnerId: 9601,
    partnerCode: 'SAMPLE-PTR-01',
    partnerName: '합성 거래처 가',
    isActive: true,
  },
];

const shiftDays = (today: Date, days: number): string => {
  const at = new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
  const pad = (value: number): string => String(value).padStart(2, '0');

  return `${String(at.getFullYear())}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
};

const BASE_LOT: LotDetailView['lot'] = {
  lotId: 9401,
  lotNo: 'SAMPLE-LOT-0001',
  itemId: 9301,
  lotTypeCode: 'SAMPLE_LOT_T_A',
  statusCode: 'SAMPLE_LOT_S_A',
  initialQty: 150,
  uomId: 9501,
  manufacturedAt: '2026-08-06T09:12:00+09:00',
  expiryDate: null,
  remarks: null,
};

export const heldLotDetail = (today: Date): LotDetailView => ({
  lot: {
    ...BASE_LOT,
    expiryDate: shiftDays(today, EXPIRY_SOON_DAYS),
    remarks: '합성 비고입니다',
  },
  externalIdentifiers: [
    {
      lotExternalIdentifierId: 9801,
      identifierTypeCode: 'SAMPLE_EXT_T_A',
      externalIdentifier: 'SAMPLE-EXT-0001',
      partnerId: 9601,
      externalSystemCode: 'SAMPLE_SYS_A',
    },
    {
      lotExternalIdentifierId: 9802,
      identifierTypeCode: 'SAMPLE_EXT_T_B',
      externalIdentifier: 'SAMPLE-EXT-0002',
      partnerId: null,
      externalSystemCode: null,
    },
  ],
  holds: [
    {
      lotHoldId: 9701,
      reasonCode: 'SAMPLE_HOLD_R_A',
      statusCode: 'SAMPLE_HOLD_S_A',
      heldAt: '2026-08-06T09:12:00+09:00',
      holdQty: null,
      uomId: null,
      releaseCondition: '합성 해제 조건입니다',
      remarks: '합성 보류 비고입니다',
    },
    {
      lotHoldId: 9702,
      reasonCode: 'SAMPLE_HOLD_R_B',
      statusCode: 'SAMPLE_HOLD_S_A',
      heldAt: '2026-08-07T14:30:00+09:00',
      holdQty: 40,
      uomId: 9501,
      releaseCondition: null,
      remarks: null,
    },
  ],
});

export const plainLotDetail = (): LotDetailView => ({
  lot: { ...BASE_LOT, lotId: 9402, lotNo: 'SAMPLE-LOT-0002', expiryDate: null, remarks: null },
  externalIdentifiers: [],
  holds: [],
});

export const expiredLotDetail = (today: Date): LotDetailView => ({
  ...plainLotDetail(),
  lot: {
    ...BASE_LOT,
    lotId: 9402,
    lotNo: 'SAMPLE-LOT-0002',
    expiryDate: shiftDays(today, -1),
  },
});

const RECEIPT_TRANSACTION: TransactionView = {
  inventoryTransactionId: 9901,
  businessDate: '2026-08-06',
  transactionNo: 'SAMPLE-IT-0001',
  transactionTypeCode: 'SAMPLE_TX_T_A',
  sourceDocumentTypeCode: 'GOODS_RECEIPT',
  statusCode: 'SAMPLE_TX_S_A',
  occurredAt: '2026-08-06T09:12:00+09:00',
  isReversal: false,
};

const RECEIPT_TRANSACTION_RESPONSE: components['schemas']['InventoryTransaction'] = {
  inventoryTransactionId: 9901,
  businessDate: '2026-08-06',
  transactionNo: 'SAMPLE-IT-0001',
  transactionTypeCode: 'SAMPLE_TX_T_A',
  plantId: 9001,
  occurredAt: '2026-08-06T09:12:00+09:00',
  recordedAt: '2026-08-06T09:13:00+09:00',
  sourceDocumentTypeCode: 'GOODS_RECEIPT',
  sourceDocumentId: 9021,
  statusCode: 'SAMPLE_TX_S_A',
};

const lineEnd = (warehouseCode: string, alias: string | null): InventoryTransactionLineEnd => ({
  warehouseId: 9101,
  warehouseCode,
  warehouseName: '합성 창고',
  locationId: 9201,
  locationCode: `${warehouseCode}-${alias ?? 'SYS-WHOLE'}`,
  locationAliasName: alias,
  qualityStatusCode: 'NORMAL',
  inventoryStatusCode: 'AVAILABLE',
  qtyAfterTransaction: null,
});

export const historyLineEntryFixtures: InventoryTransactionLineEntry[] = [
  {
    inventoryTransactionLineId: 9951,
    inventoryTransactionId: 9901,
    businessDate: '2026-08-06',
    lineNo: 1,
    transactionNo: 'SAMPLE-IT-0001',
    transactionTypeCode: 'GOODS_RECEIPT',
    sourceDocumentTypeCode: 'GOODS_RECEIPT',
    sourceDocumentId: 9021,
    statusCode: 'POSTED',
    occurredAt: '2026-08-06T09:12:00+09:00',
    reversalOfTransactionId: null,
    directionCode: 'IN',
    itemId: 9301,
    itemCode: 'SAMPLE-ITEM-01',
    itemName: '합성 품목 가',
    lotId: 9401,
    lotNo: 'M00000320260806000012QZC4A8SQPKAJU',
    qty: 1200,
    uomCode: 'EA',
    from: null,
    to: lineEnd('SAMPLE-WH1', 'A-01'),
  },
  {
    inventoryTransactionLineId: 9961,
    inventoryTransactionId: 9902,
    businessDate: '2026-08-07',
    lineNo: 1,
    transactionNo: 'SAMPLE-IT-0002',
    transactionTypeCode: 'GOODS_ISSUE',
    sourceDocumentTypeCode: 'GOODS_ISSUE',
    sourceDocumentId: 9022,
    statusCode: 'POSTED',
    occurredAt: '2026-08-07T14:30:00+09:00',
    reversalOfTransactionId: 9901,
    directionCode: 'OUT',
    itemId: 9301,
    itemCode: 'SAMPLE-ITEM-01',
    itemName: '합성 품목 가',
    lotId: 9401,
    lotNo: 'M00000320260806000012QZC4A8SQPKAJU',
    qty: 300,
    uomCode: 'EA',
    from: lineEnd('SAMPLE-WH1', 'A-01'),
    to: lineEnd('SAMPLE-WH2', null),
  },
];

export const historyLineFixtures: HistoryLineView[] =
  historyLineEntryFixtures.map(toHistoryLineView);

export const transactionLineFixtures = (): TransactionDetailView => ({
  transaction: RECEIPT_TRANSACTION,
  lines: [
    {
      inventoryTransactionLineId: 9951,
      lineNo: 1,
      itemId: 9301,
      lotId: 9401,
      qty: 120,
      uomId: 9501,
      fromWarehouseId: null,
      fromLocationId: null,
      toWarehouseId: 9101,
      toLocationId: 9201,
    },
    {
      inventoryTransactionLineId: 9952,
      lineNo: 2,
      itemId: 9301,
      lotId: null,
      qty: 30,
      uomId: 9501,
      fromWarehouseId: 9101,
      fromLocationId: 9201,
      toWarehouseId: null,
      toLocationId: null,
    },
    {
      inventoryTransactionLineId: 9953,
      lineNo: 3,
      itemId: 9301,
      lotId: 9401,
      qty: 15,
      uomId: 9501,
      fromWarehouseId: 9102,
      fromLocationId: 9299,
      toWarehouseId: 9101,
      toLocationId: 9201,
    },
  ],
});

export const transactionDetailResponse =
  (): components['schemas']['InventoryTransactionDetailResponse'] => ({
    inventoryTransaction: RECEIPT_TRANSACTION_RESPONSE,
    lines: [
      {
        inventoryTransactionLineId: 9951,
        inventoryTransactionId: 9901,
        businessDate: '2026-08-06',
        lineNo: 1,
        itemId: 9301,
        lotId: 9401,
        qty: 120,
        uomId: 9501,
        toWarehouseId: 9101,
        toLocationId: 9201,
        toQualityStatusCode: 'SAMPLE_Q_A',
        toInventoryStatusCode: 'AVAILABLE',
        ownershipTypeCode: 'SAMPLE_OWN_A',
        toQtyAfterTransaction: 120,
      },
      {
        inventoryTransactionLineId: 9952,
        inventoryTransactionId: 9901,
        businessDate: '2026-08-06',
        lineNo: 2,
        itemId: 9301,
        lotId: null,
        qty: 30,
        uomId: 9501,
        fromWarehouseId: 9101,
        fromLocationId: 9201,
        ownershipTypeCode: 'SAMPLE_OWN_A',
        fromQtyAfterTransaction: 90,
      },
      {
        inventoryTransactionLineId: 9953,
        inventoryTransactionId: 9901,
        businessDate: '2026-08-06',
        lineNo: 3,
        itemId: 9301,
        lotId: 9401,
        qty: 15,
        uomId: 9501,
        fromWarehouseId: 9102,
        fromLocationId: 9299,
        toWarehouseId: 9101,
        toLocationId: 9201,
        ownershipTypeCode: 'SAMPLE_OWN_A',
        ownerPartnerId: 9601,
      },
    ],
  });
