import type { MaterialComponents, components } from '@omf-mes/api-client';

import type { MaterialIssueRequestCreated } from './types';

type WorkOrderResponse = components['schemas']['WorkOrder'];
type ShortageLineResponse = MaterialComponents['schemas']['MaterialIssueShortageLine'];
type MaterialIssueRequestResponse = components['schemas']['MaterialIssueRequest'];

export const workOrderFixtures: WorkOrderResponse[] = [
  {
    workOrderId: 7101,
    workOrderNo: 'SAMPLE-WO-0001',
    productionPlanId: 7001,
    routingOperationId: 7011,
    itemId: 7401,
    orderQty: 120,
    uomId: 7501,
    workOrderTypeCode: 'SAMPLE_WO_T_A',
    priorityNo: 100,
    statusCode: 'SAMPLE_WO_S_A',
    routingOperationName: '합성 공정 가',
    itemCode: 'SAMPLE-ITEM-01',
  },
  {
    workOrderId: 7102,
    workOrderNo: 'SAMPLE-WO-0002',
    productionPlanId: 7002,
    routingOperationId: 7012,
    itemId: 7402,
    orderQty: 80,
    uomId: 7501,
    workOrderTypeCode: 'SAMPLE_WO_T_A',
    priorityNo: 100,
    statusCode: 'SAMPLE_WO_S_A',
    routingOperationName: '합성 공정 나',
    itemCode: 'SAMPLE-ITEM-02',
  },
  {
    workOrderId: 7103,
    workOrderNo: 'SAMPLE-WO-0003',
    productionPlanId: 7003,
    routingOperationId: 7013,
    itemId: 7403,
    orderQty: 40,
    uomId: 7501,
    workOrderTypeCode: 'SAMPLE_WO_T_B',
    priorityNo: 1,
    statusCode: 'SAMPLE_WO_S_B',
    routingOperationName: '합성 공정 다',
    itemCode: 'SAMPLE-ITEM-03',
  },
];

export const shortageFixtures: ShortageLineResponse[] = [
  {
    itemId: 7401,
    bomComponentId: 7601,
    uomId: 7501,
    requiredQty: 200,
    issuedQty: 120,
    conversionSource: null,
    shortageQty: 80,
  },
  {
    itemId: 7402,
    bomComponentId: 7602,
    uomId: 7501,
    requiredQty: 50,
    issuedQty: 50,
    conversionSource: null,
    shortageQty: 0,
  },
  {
    itemId: 7403,
    uomId: 7502,
    requiredQty: 10,
    issuedQty: 0,
    conversionSource: null,
    shortageQty: 10,
  },
];

export const warehouseFixtures = [
  {
    warehouseId: 7201,
    plantId: 7000,
    businessUnitId: 7000,
    warehouseCode: 'SAMPLE-WH-01',
    warehouseName: '합성 자재창고',
    warehouseTypeCode: 'SAMPLE_WH_T_A',
    isExternal: false,
    isDefect: false,
    isActive: true,
  },
  {
    warehouseId: 7202,
    plantId: 7000,
    businessUnitId: 7000,
    warehouseCode: 'SAMPLE-WH-02',
    warehouseName: '합성 부품창고',
    warehouseTypeCode: 'SAMPLE_WH_T_A',
    isExternal: false,
    isDefect: false,
    isActive: true,
  },
];

export const locationFixtures = [
  {
    locationId: 7301,
    warehouseId: 7201,
    locationCode: 'SAMPLE-LOC-01',
    locationName: '합성 위치 가',
    isActive: true,
  },
  {
    locationId: 7302,
    warehouseId: 7201,
    locationCode: 'SAMPLE-LOC-02',
    locationName: '합성 위치 나',
    isActive: true,
  },
];

export const itemFixtures = [
  { itemId: 7401, itemCode: 'SAMPLE-ITEM-01', itemName: '합성 품목 가', baseUomId: 7501 },
  { itemId: 7402, itemCode: 'SAMPLE-ITEM-02', itemName: '합성 품목 나', baseUomId: 7501 },
  { itemId: 7403, itemCode: 'SAMPLE-ITEM-03', itemName: '합성 품목 다', baseUomId: 7502 },
];

export const uomFixtures = [
  { uomId: 7501, uomCode: 'SAMPLE-UOM-EA', uomName: '개', isActive: true },
  { uomId: 7502, uomCode: 'SAMPLE-UOM-KG', uomName: '킬로그램', isActive: true },
];

export const reasonCodeValueFixtures = [
  { codeValueId: 7801, code: 'SAMPLE_MIR_R_A', codeName: '합성 사유 가', displayOrder: 1 },
  { codeValueId: 7802, code: 'SAMPLE_MIR_R_B', codeName: '합성 사유 나', displayOrder: 2 },
  { codeValueId: 7803, code: 'SAMPLE_MIR_R_C', codeName: '합성 사유 다', displayOrder: 3 },
  { codeValueId: 7804, code: 'SAMPLE_MIR_R_D', codeName: '합성 사유 라', displayOrder: 4 },
];

export const existingRequestFixtures: MaterialIssueRequestResponse[] = [
  {
    materialIssueRequestId: 7701,
    issueRequestNo: 'SAMPLE-MIR-0001',
    workOrderId: 7101,
    destinationLocationId: 7301,
    requiredAt: '2026-09-01T14:00:00+09:00',
    statusCode: 'SAMPLE_MIR_S_A',
  },
  {
    materialIssueRequestId: 7702,
    issueRequestNo: 'SAMPLE-MIR-0002',
    workOrderId: 7101,
    destinationLocationId: 7301,
    statusCode: 'SAMPLE_MIR_S_B',
  },
];

const createdRequest = {
  materialIssueRequestId: 7703,
  issueRequestNo: 'SAMPLE-MIR-0003',
  workOrderId: 7101,
  destinationLocationId: 7301,
  statusCode: 'SAMPLE_MIR_S_A',
  lineCount: 1,
} as MaterialIssueRequestCreated['materialIssueRequest'];

export const createdRequestFixture: MaterialIssueRequestCreated = {
  materialIssueRequest: createdRequest,
  lines: [
    {
      materialIssueRequestLineId: 7901,
      materialIssueRequestId: 7703,
      lineNo: 1,
      itemId: 7401,
      itemCode: 'SAMPLE-ITEM-01',
      itemName: '합성 품목 가',
      requestedQty: 80,
      issuedQty: 0,
      uomId: 7501,
      uomCode: 'SAMPLE-UOM-EA',
    },
  ],
  requests: [createdRequest],
};
