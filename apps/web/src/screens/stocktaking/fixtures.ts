import type { components } from '@omf-mes/api-client';

type InventoryCountResponse = components['schemas']['InventoryCount'];
type InventoryCountSummaryResponse = components['schemas']['InventoryCountSummary'];
type InventoryCountLineResponse = components['schemas']['InventoryCountLine'];

const BASE_COUNT: InventoryCountResponse = {
  inventoryCountId: 9001,
  inventoryCountNo: 'IC-2026-900011',
  countTypeCode: 'SAMPLE_COUNT_TYPE_A',
  warehouseId: 9101,
  plannedDate: '2026-08-06',
  blindCount: false,
  statusCode: 'SAMPLE_COUNT_STATUS_A',
};

export const countResponse = (
  overrides: Partial<InventoryCountResponse> = {},
): InventoryCountResponse => ({ ...BASE_COUNT, ...overrides });

export const countFixtures: InventoryCountResponse[] = [
  countResponse(),
  countResponse({
    inventoryCountId: 9002,
    inventoryCountNo: 'IC-2026-900012',
    warehouseId: 9102,
    blindCount: true,
    statusCode: 'SAMPLE_COUNT_STATUS_B',
  }),
  countResponse({
    inventoryCountId: 9003,
    inventoryCountNo: 'IC-2026-900013',
    countTypeCode: 'SAMPLE_COUNT_TYPE_B',
    plannedDate: '2026-08-07',
  }),
];

const BASE_SUMMARY: InventoryCountSummaryResponse = {
  plannedCount: 40,
  countedCount: 25,
  uncountedCount: 15,
  varianceCount: 6,
  closable: false,
  closeBlockedReasonCode: 'COUNT_REMAINING',
};

export const summaryResponse = (
  overrides: Partial<InventoryCountSummaryResponse> = {},
): InventoryCountSummaryResponse => ({ ...BASE_SUMMARY, ...overrides });

export const countDetailBody = (
  countOverrides: Partial<InventoryCountResponse> = {},
  summaryOverrides: Partial<InventoryCountSummaryResponse> = {},
) => ({
  inventoryCount: countResponse(countOverrides),
  summary: summaryResponse(summaryOverrides),
});

export const CLOSABLE_SUMMARY: InventoryCountSummaryResponse = {
  plannedCount: 40,
  countedCount: 40,
  uncountedCount: 0,
  varianceCount: 0,
  closable: true,
};

export const OPENED_COUNT_ID = 9004;

export const OPENED_COUNT_NO = 'IC-2026-900014';

export const openedCountDetailBody = () =>
  countDetailBody(
    {
      inventoryCountId: OPENED_COUNT_ID,
      inventoryCountNo: OPENED_COUNT_NO,
      countTypeCode: 'SAMPLE_COUNT_TYPE_C',
      warehouseId: 9101,
      plannedDate: '2026-08-12',
      blindCount: true,
      statusCode: 'SAMPLE_COUNT_STATUS_C',
    },
    { plannedCount: 31, countedCount: 0, uncountedCount: 31, varianceCount: 0 },
  );

const BASE_LINE: InventoryCountLineResponse = {
  inventoryCountLineId: 9401,
  inventoryCountId: 9001,
  lineNo: 1,
  locationId: 9701,
  itemId: 9301,
  lotId: 9601,
  systemQty: 100,
  countedQty: 98,
  varianceQty: -2,
  uomId: 9501,
  varianceReasonCode: 'SAMPLE_VARIANCE_REASON_A',
  countedAt: '2026-08-06T09:12:00+09:00',
  counted: true,
};

export const countLineResponse = (
  overrides: Partial<InventoryCountLineResponse> = {},
): InventoryCountLineResponse => ({ ...BASE_LINE, ...overrides });

export const blindCountLineResponse = (
  overrides: Partial<InventoryCountLineResponse> = {},
): InventoryCountLineResponse => {
  const { systemQty: _systemQty, ...withoutSystemQty } = BASE_LINE;

  return { ...withoutSystemQty, ...overrides } as InventoryCountLineResponse;
};

export const uncountedLineResponse = (
  overrides: Partial<InventoryCountLineResponse> = {},
): InventoryCountLineResponse => ({
  ...BASE_LINE,
  counted: false,
  countedQty: 0,
  varianceQty: 0,
  varianceReasonCode: null,
  ...overrides,
});

export const warehouseFixtures = [
  {
    warehouseId: 9101,
    warehouseCode: 'SAMPLE-WH-01',
    warehouseName: '합성 창고 가',
    isActive: true,
  },
  {
    warehouseId: 9103,
    warehouseCode: 'SAMPLE-WH-03',
    warehouseName: '합성 창고 다',
    isActive: false,
  },
];

export const LOCATION_ID = 9701;

export const countLineFixtures: InventoryCountLineResponse[] = [
  countLineResponse(),
  countLineResponse({
    inventoryCountLineId: 9402,
    lineNo: 2,
    itemId: 9302,
    lotId: null,
    systemQty: 40,
    countedQty: 40,
    varianceQty: 0,
    varianceReasonCode: null,
  }),
  countLineResponse({
    inventoryCountLineId: 9403,
    lineNo: 3,
    itemId: 9303,
    lotId: 9602,
    systemQty: 7,
    countedQty: 0,
    varianceQty: -7,
    uomId: 9502,
    varianceReasonCode: null,
  }),
];

export const locationFixtures = [
  {
    locationId: LOCATION_ID,
    warehouseId: 9101,
    locationCode: 'SAMPLE-LOC-01',
    locationName: '합성 위치 가',
    isActive: true,
  },
  {
    locationId: 9702,
    warehouseId: 9101,
    locationCode: 'SAMPLE-LOC-02',
    locationName: '합성 위치 나',
    isActive: false,
  },
  {
    locationId: 9703,
    warehouseId: 9101,
    locationCode: 'SAMPLE-LOC-03',
    locationName: '합성 위치 다',
    isActive: true,
  },
];

export const itemFixtures = [
  { itemId: 9301, itemCode: 'SAMPLE-ITEM-01', itemName: '합성 품목 가', isActive: true },
  { itemId: 9302, itemCode: 'SAMPLE-ITEM-02', itemName: '합성 품목 나', isActive: true },
];

export const uomFixtures = [
  { uomId: 9501, uomCode: 'SAMPLE-EA', uomName: '합성 단위 개', isActive: true },
  { uomId: 9502, uomCode: 'SAMPLE-BOX', uomName: '합성 단위 상자', isActive: true },
];

export const lotFixtures = [{ lotId: 9601, lotNo: 'LOT-2026-900010', itemId: 9301 }];
