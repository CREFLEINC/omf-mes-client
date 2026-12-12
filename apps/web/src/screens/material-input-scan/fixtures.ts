import type { components } from '@omf-mes/api-client';

const BASE_LINE = {
  shopfloorReceiptLineId: 7101,
  shopfloorReceiptId: 7001,
  goodsIssueLineId: 7601,
  itemId: 7201,
  lotId: 7301,
  lotNo: 'SAMPLE-LOT-0001',
  itemCode: 'SAMPLE-MAT-A',
  itemName: '예시 자재 A',
  issuedQty: 100,
  receivedQty: 100,
  varianceQty: 0,
  uomId: 7401,
};

export const receiptLine = (overrides: Record<string, unknown> = {}) => ({
  ...BASE_LINE,
  ...overrides,
});

const BASE_RECEIPT = {
  shopfloorReceiptId: 7001,
  shopfloorReceiptNo: 'SAMPLE-SR-0001',
  goodsIssueId: 7501,
  workOrderId: 7801,
  destinationLocationId: 7901,
  receivedAt: '2026-08-13T09:12:00+09:00',
  statusCode: 'SAMPLE_STATUS_A',
};

export const receipt = (overrides: Record<string, unknown> = {}) => ({
  ...BASE_RECEIPT,
  ...overrides,
});

export const WORK_ORDER_ID = 7801;

export const receiptLineFixtures = [
  receiptLine(),
  receiptLine({
    shopfloorReceiptLineId: 7102,
    itemId: 7202,
    lotId: 7302,
    lotNo: 'SAMPLE-LOT-0002',
    itemCode: 'SAMPLE-MAT-B',
    itemName: '예시 자재 B',
    issuedQty: 200,
    receivedQty: 180,
    varianceQty: 20,
    varianceReasonCode: 'SAMPLE_REASON_A',
  }),
  receiptLine({
    shopfloorReceiptLineId: 7103,
    itemId: 7203,
    lotId: 7303,
    lotNo: 'SAMPLE-LOT-0003',
    itemCode: 'SAMPLE-MAT-C',
    itemName: '예시 자재 C',
    issuedQty: 50,
    receivedQty: 0,
    varianceQty: 50,
  }),
];

type LotResponse = components['schemas']['Lot'];
type MoldResponse = components['schemas']['Mold'];

const BASE_LOT: LotResponse = {
  lotId: 7301,
  lotNo: 'SAMPLE-LOT-0001',
  itemId: 7201,
  lotTypeCode: 'SAMPLE_LOT_TYPE',
  plantId: 7701,
  initialQty: 100,
  uomId: 7401,
  sourceTypeCode: 'SAMPLE_SOURCE',
  sourceId: 7801,
  statusCode: 'NORMAL',
  held: false,
};

export const lot = (overrides: Partial<LotResponse> = {}): LotResponse => ({
  ...BASE_LOT,
  ...overrides,
});

const BASE_MOLD: MoldResponse = {
  moldId: 7601,
  plantId: 7701,
  moldCode: 'SAMPLE-MLD-01',
  moldName: '합성 금형 가',
  toolTypeCode: 'MOLD',
  cavityCount: 4,
  activeCavityCount: 4,
  activeCavityReason: null,
  currentShotCount: 12450,
  guaranteedShotCount: 50000,
  availableShotCount: 37550,
  pmTriggerTypeCode: 'NONE',
  statusCode: 'IN_SERVICE',
  isActive: true,
};

export const mold = (overrides: Partial<MoldResponse> = {}): MoldResponse => ({
  ...BASE_MOLD,
  ...overrides,
});
