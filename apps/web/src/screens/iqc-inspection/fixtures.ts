import type { CodeValueResponse } from './code-options';
import type { InspectionItemSpecResponse, InspectionMeasurementResponse } from './measurement-rows';
import type {
  InspectionRequestResponse,
  InspectionResultResponse,
  PageMetaResponse,
} from './types';

export const waitingRequest: InspectionRequestResponse = {
  inspectionRequestId: 1001,
  inspectionRequestNo: 'IR-2026-0001',
  inspectionTypeCode: 'IQC',
  inspectionPlanVersionId: 3001,
  targetTypeCode: 'LOT',
  targetId: 5001,
  itemId: 2001,
  lotId: 5001,
  targetQty: 500,
  uomId: 10,
  statusCode: 'REQUESTED',
  requestedAt: '2026-08-18T09:15:00+09:00',
  versionNo: 1,
};

export const inProgressRequest: InspectionRequestResponse = {
  ...waitingRequest,
  inspectionRequestId: 1002,
  inspectionRequestNo: 'IR-2026-0002',
  statusCode: 'IN_PROGRESS',
  requestedAt: '2026-08-17T14:02:00+09:00',
};

export const requestWithoutLot: InspectionRequestResponse = {
  ...waitingRequest,
  inspectionRequestId: 1003,
  inspectionRequestNo: 'IR-2026-0003',
  requestedAt: '2026-08-16T08:40:00+09:00',
  lotId: undefined,
  workOrderId: 7001,
  targetTypeCode: 'WORK_ORDER',
};

export const requestWithoutPlanVersion: InspectionRequestResponse = {
  ...waitingRequest,
  inspectionRequestId: 1004,
  inspectionRequestNo: 'IR-2026-0004',
  requestedAt: '2026-08-15T08:40:00+09:00',
  inspectionPlanVersionId: undefined,
};

export const completedRequest: InspectionRequestResponse = {
  ...waitingRequest,
  inspectionRequestId: 1005,
  inspectionRequestNo: 'IR-2026-0005',
  requestedAt: '2026-08-14T08:40:00+09:00',
  statusCode: 'COMPLETED',
};

export const queueItems: InspectionRequestResponse[] = [
  waitingRequest,
  inProgressRequest,
  requestWithoutLot,
];

export const pageOf = (total: number, page = 1, size = 50): PageMetaResponse => ({
  page,
  size,
  total,
});

export const queueResponse = (
  items: InspectionRequestResponse[] = queueItems,
  page: PageMetaResponse = pageOf(items.length),
): { items: InspectionRequestResponse[]; page: PageMetaResponse } => ({ items, page });

export const draftRound: InspectionResultResponse = {
  inspectionResultId: 9001,
  inspectionResultNo: 'IRS-2026-0001',
  defects: [],
  removedQty: 0,
  defectLot: null,
  refills: [],
  inspectionRequestId: waitingRequest.inspectionRequestId,
  inspectionRound: 1,
  inspectedQty: 500,
  acceptedQty: 480,
  rejectedQty: 15,
  heldQty: 5,
  uomId: 10,
  overallJudgmentCode: 'ACCEPTED',
  inspectorId: 4001,
  inspectedAt: '2026-08-18T10:00:00+09:00',
  statusCode: 'DRAFT',
  versionNo: 1,
};

export const confirmedRound: InspectionResultResponse = {
  ...draftRound,
  statusCode: 'CONFIRMED',
  confirmedAt: '2026-08-18T10:30:00+09:00',
};

export const reinspectionRound: InspectionResultResponse = {
  ...draftRound,
  inspectionResultId: 9002,
  inspectionResultNo: 'IRS-2026-0002',
  inspectionRound: 2,
  previousResultId: confirmedRound.inspectionResultId,
};

export const roundsResponse = (
  items: InspectionResultResponse[],
): { items: InspectionResultResponse[]; page: PageMetaResponse } => ({
  items,
  page: pageOf(items.length),
});

export const dimensionSpec: InspectionItemSpecResponse = {
  xrfMaterialId: null,
  xrfMaterialCode: null,
  xrfMaterialName: null,
  xrfLimits: null,
  inspectionItemSpecId: 7001,
  inspectionPlanVersionId: 3001,
  sequenceNo: 10,
  inspectionItemCode: 'DIM',
  inspectionItemName: '치수',
  dataTypeCode: 'NUMERIC',
  uomId: 20,
  targetValue: 10,
  lowerLimit: 9.9,
  upperLimit: 10.1,
  measurementCount: 3,
  requiredFlag: true,
  automaticJudgment: true,
};

export const appearanceSpec: InspectionItemSpecResponse = {
  xrfMaterialId: null,
  xrfMaterialCode: null,
  xrfMaterialName: null,
  xrfLimits: null,
  inspectionItemSpecId: 7002,
  inspectionPlanVersionId: 3001,
  sequenceNo: 20,
  inspectionItemCode: 'APPEAR',
  inspectionItemName: '외관',
  dataTypeCode: 'TEXT',
  measurementCount: 1,
  requiredFlag: true,
  automaticJudgment: false,
};

export const optionalSpec: InspectionItemSpecResponse = {
  xrfMaterialId: null,
  xrfMaterialCode: null,
  xrfMaterialName: null,
  xrfLimits: null,
  inspectionItemSpecId: 7003,
  inspectionPlanVersionId: 3001,
  sequenceNo: 5,
  inspectionItemCode: 'NOTE',
  inspectionItemName: '비고 측정',
  dataTypeCode: 'TEXT',
  measurementCount: 1,
  requiredFlag: false,
  automaticJudgment: false,
};

export const itemSpecs: InspectionItemSpecResponse[] = [
  dimensionSpec,
  appearanceSpec,
  optionalSpec,
];

export const expiredMeasurement: InspectionMeasurementResponse = {
  inspectionMeasurementId: 8001,
  inspectionItemSpecId: dimensionSpec.inspectionItemSpecId,
  sampleNo: 1,
  numericValue: 10.05,
  judgmentCode: 'ACCEPTED',
  measuredAt: '2026-08-18T10:05:00+09:00',
  inspectionEquipmentId: 6001,
  calibrationExpiredAtMeasurement: true,
};

export const normalMeasurement: InspectionMeasurementResponse = {
  ...expiredMeasurement,
  inspectionMeasurementId: 8002,
  sampleNo: 2,
  numericValue: 9.95,
  calibrationExpiredAtMeasurement: false,
};

export const requiredMeasurements: InspectionMeasurementResponse[] = [
  { ...normalMeasurement, inspectionMeasurementId: 8011, sampleNo: 1, numericValue: 10 },
  { ...normalMeasurement, inspectionMeasurementId: 8012, sampleNo: 2, numericValue: 10 },
  { ...normalMeasurement, inspectionMeasurementId: 8013, sampleNo: 3, numericValue: 10 },
  {
    ...normalMeasurement,
    inspectionMeasurementId: 8014,
    inspectionItemSpecId: appearanceSpec.inspectionItemSpecId,
    sampleNo: 1,
    numericValue: undefined,
    textValue: '양호',
  },
];

export const measurementsResponse = (
  items: InspectionMeasurementResponse[],
): { items: InspectionMeasurementResponse[]; page: PageMetaResponse } => ({
  items,
  page: pageOf(items.length),
});

export const itemSpecsResponse = (
  items: InspectionItemSpecResponse[] = itemSpecs,
): { items: InspectionItemSpecResponse[] } => ({ items });

export const overallJudgmentCodeValues: CodeValueResponse[] = [
  {
    codeValueId: 3002,
    codeGroupId: 300,
    code: 'REJECTED',
    codeName: '불합격',
    displayOrder: 20,
    isActive: true,
  },
  {
    codeValueId: 3001,
    codeGroupId: 300,
    code: 'ACCEPTED',
    codeName: '합격',
    displayOrder: 10,
    isActive: true,
  },
  {
    codeValueId: 3003,
    codeGroupId: 300,
    code: 'HELD',
    codeName: '보류',
    displayOrder: 30,
    isActive: true,
  },
];

export const retiredCodeValue: CodeValueResponse = {
  codeValueId: 3009,
  codeGroupId: 300,
  code: 'RETIRED',
  codeName: '폐지값',
  displayOrder: 40,
  isActive: false,
};

export const codeValuesResponse = (
  items: CodeValueResponse[],
): { items: CodeValueResponse[]; page: PageMetaResponse } => ({
  items,
  page: pageOf(items.length),
});
