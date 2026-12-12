
const BASE_LINE = {
  shipmentRequestLineId: 9701,
  lineNo: 1,
  itemId: 9301,
  itemCode: 'SAMPLE-ITEM-01',
  itemName: '합성 품목 가',
  requestedQty: 500,
  allocatedQty: 500,
  pickedQty: 500,
  shippedQty: 500,
  uomId: 9501,
  uomCode: 'SAMPLE-EA',
  salesOrderLine: null,
  shippingInspectionRequired: false,
  picks: [],
  overQty: 0,
  lots: [],
};

const BASE_SHIPMENT_REQUEST = {
  shipmentRequestId: 9001,
  shipmentRequestNo: 'SAMPLE-SR-0001',
  salesOrderNo: null,
  customerId: 9101,
  shipToPartnerId: 9111,
  requestedShipDate: '2026-08-13',
  statusCode: 'SAMPLE_STATUS_A',
  shipmentProgressCode: 'PICKED',
  shippingInspectionStatusCode: 'NOT_REQUIRED',
  lines: [BASE_LINE],
  code: 'SHPREQ:SAMPLE-SR-0001',
  pickingWarehouses: [],
  replacementCount: 0,
  completionBlockers: [],
  blockerSummary: {},
  lotJudgmentSummary: { notInspected: 0, accepted: 0, rejected: 0, held: 0 },
  completedShipment: null,
};

export const shipmentRequest = (overrides: Record<string, unknown> = {}) => ({
  ...BASE_SHIPMENT_REQUEST,
  ...overrides,
});

export const shipmentRequestFixtures = [
  shipmentRequest(),
  shipmentRequest({
    shipmentRequestId: 9002,
    shipmentRequestNo: 'SAMPLE-SR-0002',
    customerId: 9102,
    shippingInspectionStatusCode: 'PENDING',
    lines: [{ ...BASE_LINE, shipmentRequestLineId: 9702, shippingInspectionRequired: true }],
  }),
];

export const partnerFixtures = [
  { partnerId: 9101, partnerCode: 'SAMPLE-CUS-01', partnerName: '합성 고객 가', isActive: true },
  { partnerId: 9111, partnerCode: 'SAMPLE-SHT-01', partnerName: '합성 납품처 가', isActive: true },
  { partnerId: 9112, partnerCode: 'SAMPLE-SHT-02', partnerName: '합성 납품처 나', isActive: false },
];

export const pickedLot = (overrides: Record<string, unknown> = {}) => ({
  shipmentRequestLotId: 9801,
  lotId: 9901,
  lotNo: 'SAMPLE-LOT-0001',
  itemId: 9301,
  pickedQty: 40,
  uomId: 9501,
  statusCode: 'PICKED',
  managementCode: 'SAMPLE-PLT-0007',
  pickedAt: '2026-11-18T09:12:00+07:00',
  pickedWorker: { workerId: 9601, workerNo: 'SAMPLE-W-01', workerName: '합성 작업자' },
  shipmentId: null,
  portions: [
    {
      warehouseId: 9401,
      warehouseCode: 'SAMPLE-WH-A',
      warehouseName: '합성 완제품 창고 A',
      locationId: 9411,
      locationCode: 'SAMPLE-A-01-01',
      locationSystemRoleCode: null,
      qty: 40,
    },
  ],
  oqcLotStatus: 'ACCEPTED',
  oqcResult: null,
  replacement: null,
  ...overrides,
});

export const pickingRequest = () =>
  shipmentRequest({
    shipmentRequestId: 9010,
    shipmentRequestNo: 'SAMPLE-SR-0010',
    shipmentProgressCode: 'PICKED',
    code: 'SHPREQ:SAMPLE-SR-0010',
    replacementCount: 1,
    pickingWarehouses: [
      { warehouseId: 9401, warehouseCode: 'SAMPLE-WH-A', warehouseName: '합성 완제품 창고 A' },
      { warehouseId: 9402, warehouseCode: 'SAMPLE-WH-B', warehouseName: '합성 완제품 창고 B' },
    ],
    warehouses: [
      {
        warehouseId: 9401,
        warehouseCode: 'SAMPLE-WH-A',
        warehouseName: '합성 완제품 창고 A',
        plantId: 9201,
        plantName: '합성 공장 가',
      },
      {
        warehouseId: 9402,
        warehouseCode: 'SAMPLE-WH-B',
        warehouseName: '합성 완제품 창고 B',
        plantId: 9202,
        plantName: '합성 공장 나',
      },
    ],
    completionBlockers: [
      { code: 'NOT_INSPECTED', lotNo: 'SAMPLE-LOT-0004' },
      { code: 'SALES_ORDER_LINE_CANCELLED', lineNo: 1 },
    ],
    blockerSummary: { NOT_INSPECTED: 1, SALES_ORDER_LINE_CANCELLED: 1 },
    lotJudgmentSummary: { notInspected: 1, accepted: 1, rejected: 0, held: 0 },
    lines: [
      {
        ...BASE_LINE,
        shipmentRequestLineId: 9710,
        requestedQty: 100,
        allocatedQty: 100,
        pickedQty: 110,
        shippedQty: 0,
        shippingInspectionRequired: true,
        overQty: 10,
        lots: [
          pickedLot({
            pickedQty: 80,
            portions: [
              {
                warehouseId: 9401,
                warehouseCode: 'SAMPLE-WH-A',
                warehouseName: '합성 완제품 창고 A',
                locationId: 9411,
                locationCode: 'SAMPLE-A-01-01',
                locationSystemRoleCode: null,
                qty: 40,
              },
              {
                warehouseId: 9402,
                warehouseCode: 'SAMPLE-WH-B',
                warehouseName: '합성 완제품 창고 B',
                locationId: 9421,
                locationCode: 'SAMPLE-B-02-01',
                locationSystemRoleCode: null,
                qty: 40,
              },
            ],
          }),
          pickedLot({
            shipmentRequestLotId: 9803,
            lotId: 9903,
            lotNo: 'SAMPLE-LOT-0003',
            pickedQty: 30,
            statusCode: 'REPLACED',
            managementCode: null,
            oqcLotStatus: 'REJECTED',
            portions: [],
            replacement: {
              inspectionResultId: 9851,
              resultNo: 'SAMPLE-QR-0002',
              resultRound: 2,
              resultAt: '2026-11-18T10:35:00+07:00',
              judgment: 'REJECTED',
              nonconformanceId: 9861,
              nonconformanceNo: 'SAMPLE-NC-0003',
              replacedAt: '2026-11-18T10:42:00+07:00',
              worker: { workerId: 9601, workerNo: 'SAMPLE-W-01', workerName: '합성 작업자' },
            },
          }),
          pickedLot({
            shipmentRequestLotId: 9804,
            lotId: 9904,
            lotNo: 'SAMPLE-LOT-0004',
            pickedQty: 30,
            managementCode: null,
            oqcLotStatus: 'NOT_INSPECTED',
            portions: [
              {
                warehouseId: 9402,
                warehouseCode: 'SAMPLE-WH-B',
                warehouseName: '합성 완제품 창고 B',
                locationId: 9421,
                locationCode: 'SAMPLE-B-02-01',
                locationSystemRoleCode: null,
                qty: 30,
              },
            ],
          }),
        ],
      },
    ],
  });
