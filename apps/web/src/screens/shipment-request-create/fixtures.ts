import type { components } from '@omf-mes/api-client';

type SalesOrderResponse = components['schemas']['SalesOrder'];
type ShipmentRequestResponse = components['schemas']['ShipmentRequest'];

export const salesOrderListFixtures: SalesOrderResponse[] = [
  {
    salesOrderId: 8101,
    salesOrderNo: 'SAMPLE-SO-0001',
    customerId: 8201,
    shipToPartnerId: 8211,
    orderDate: '2026-08-10',
    statusCode: 'SAMPLE_SO_S_A',
    lines: [],
  },
  {
    salesOrderId: 8102,
    salesOrderNo: 'SAMPLE-SO-0002',
    customerId: 8202,
    shipToPartnerId: 8212,
    orderDate: '2026-08-11',
    statusCode: 'SAMPLE_SO_S_B',
    lines: [],
  },
];

export const salesOrderDetailFixture: SalesOrderResponse = {
  salesOrderId: 8101,
  salesOrderNo: 'SAMPLE-SO-0001',
  customerId: 8201,
  shipToPartnerId: 8211,
  orderDate: '2026-08-10',
  statusCode: 'SAMPLE_SO_S_A',
  lines: [
    {
      salesOrderLineId: 8601,
      lineNo: 1,
      itemId: 8301,
      orderedQty: 100,
      uomId: 8401,
      shippedQty: 20,
      assignedQty: 20,
      erpStorageLocationCode: 'SAMPLE-ERP-WH',
    },
    {
      salesOrderLineId: 8602,
      lineNo: 2,
      itemId: 8302,
      orderedQty: 50,
      uomId: 8401,
      shippedQty: 50,
      assignedQty: 50,
    },
  ],
};

export const createdShipmentRequestFixture: ShipmentRequestResponse = {
  shipmentRequestId: 8501,
  shipmentRequestNo: 'SAMPLE-SR-0001',
  salesOrderId: 8101,
  salesOrderNo: null,
  customerId: 8201,
  shipToPartnerId: 8211,
  customer: null,
  shipTo: null,
  requestedShipDate: '2026-08-20',
  statusCode: 'SAMPLE_SR_S_A',
  shipmentProgressCode: 'NOT_ALLOCATED',
  shippingInspectionStatusCode: 'NOT_REQUIRED',
  lines: [
    {
      shipmentRequestLineId: 9001,
      unpickedLots: [],
      lineNo: 1,
      salesOrderLineId: 8601,
      itemId: 8301,
      itemCode: 'SAMPLE-ITEM-01',
      itemName: '합성 품목 가',
      uomCode: 'SAMPLE-EA',
      salesOrderLine: null,
      requestedQty: 80,
      allocatedQty: 80,
      pickedQty: 0,
      shippedQty: 0,
      uomId: 8401,
      shippingInspectionRequired: false,
      picks: [],
      overQty: 0,
      lots: [],
      warehouse: null,
    },
  ],
  code: 'SHPREQ:SAMPLE-SR-0001',
  pickingWarehouses: [],
  replacementCount: 0,
  completionBlockers: [],
  blockerSummary: {},
  lotJudgmentSummary: { notInspected: 0, accepted: 0, rejected: 0, held: 0 },
  completedShipment: null,
  businessUnitId: 7001,
  businessUnit: {
    businessUnitId: 7001,
    businessUnitCode: 'SAMPLE-BU-01',
    businessUnitName: '합성 사업부 가',
  },
  warehouses: [],
  erpSendStatus: null,
  shipments: [],
};

export const partnerFixtures = [
  { partnerId: 8201, partnerCode: 'SAMPLE-CUST-01', partnerName: '합성 고객 가', isActive: true },
  { partnerId: 8202, partnerCode: 'SAMPLE-CUST-02', partnerName: '합성 고객 나', isActive: true },
  { partnerId: 8211, partnerCode: 'SAMPLE-SHIP-01', partnerName: '합성 납품처 가', isActive: true },
  { partnerId: 8212, partnerCode: 'SAMPLE-SHIP-02', partnerName: '합성 납품처 나', isActive: true },
];

export const itemFixtures = [
  {
    itemId: 8301,
    itemCode: 'SAMPLE-ITEM-01',
    itemName: '합성 품목 가',
    itemTypeCode: 'FINISHED',
    baseUomId: 8401,
    isActive: true,
  },
  {
    itemId: 8302,
    itemCode: 'SAMPLE-ITEM-02',
    itemName: '합성 품목 나',
    itemTypeCode: 'FINISHED',
    baseUomId: 8401,
    isActive: true,
  },
];

export const uomFixtures = [
  { uomId: 8401, uomCode: 'SAMPLE-UOM-EA', uomName: '개', isActive: true },
];

export const availableBalanceFixtures: Record<number, { availableQty: number }[]> = {
  8301: [{ availableQty: 60 }],
  8302: [{ availableQty: 500 }],
};

export const businessUnitFixtures = [
  {
    businessUnitId: 7001,
    legalEntityId: 1,
    businessUnitCode: 'SAMPLE-BU-X',
    businessUnitName: '합성 사업부 X',
    isActive: true,
  },
  {
    businessUnitId: 7002,
    legalEntityId: 1,
    businessUnitCode: 'SAMPLE-BU-Y',
    businessUnitName: '합성 사업부 Y',
    isActive: true,
  },
  {
    businessUnitId: 7003,
    legalEntityId: 1,
    businessUnitCode: 'SAMPLE-BU-Z',
    businessUnitName: '합성 사업부 Z',
    isActive: false,
  },
];

export const plantFixtures = [
  {
    plantId: 7101,
    legalEntityId: 1,
    businessUnitId: 7001,
    plantCode: 'SAMPLE-P1',
    plantName: '합성 1공장',
    isActive: true,
  },
  {
    plantId: 7102,
    legalEntityId: 1,
    businessUnitId: 7001,
    plantCode: 'SAMPLE-P2',
    plantName: '합성 2공장',
    isActive: true,
  },
  {
    plantId: 7103,
    legalEntityId: 1,
    businessUnitId: 7002,
    plantCode: 'SAMPLE-P3',
    plantName: '합성 3공장',
    isActive: true,
  },
];

const warehouse = (
  warehouseId: number,
  warehouseName: string,
  plantId: number,
  businessUnitId: number,
  patch: { isDefect?: boolean; isActive?: boolean } = {},
) => ({
  warehouseId,
  plantId,
  businessUnitId,
  warehouseCode: `SAMPLE-WH-${String(warehouseId)}`,
  warehouseName,
  warehouseTypeCode: 'PRODUCT',
  isExternal: false,
  isDefect: patch.isDefect ?? false,
  isActive: patch.isActive ?? true,
  locationPrefix: '',
});

export const warehouseFixtures = [
  warehouse(9101, '합성 창고 A', 7101, 7001),
  warehouse(9103, '합성 창고 C', 7101, 7001),
  warehouse(9104, '합성 불량창고 D', 7101, 7001, { isDefect: true }),
  warehouse(9102, '합성 창고 B', 7102, 7001),
  warehouse(9105, '합성 창고 Y', 7103, 7002),
];
