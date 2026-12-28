import type { CodeValueResponse } from './code-options';
import type {
  InspectionRequestResponse,
  InspectionResultResponse,
  PageMetaResponse,
} from './types';

export const waitingRequest: InspectionRequestResponse = {
  inspectionRequestId: 4101,
  inspectionRequestNo: 'IR-OQC-0001',
  inspectionTypeCode: 'OQC',
  inspectionPlanVersionId: 3101,
  targetTypeCode: 'SHIPMENT_REQUEST',
  targetId: 6101,
  itemId: 2101,
  lotId: 5101,
  targetQty: 500,
  uomId: 10,
  statusCode: 'REQUESTED',
  requestedAt: '2026-08-30T09:15:00+09:00',
  versionNo: 1,
};

export const anotherWaitingRequest: InspectionRequestResponse = {
  ...waitingRequest,
  inspectionRequestId: 4102,
  inspectionRequestNo: 'IR-OQC-0002',
  itemId: 2102,
  lotId: 5102,
  targetId: 6102,
  targetQty: 300,
  requestedAt: '2026-08-30T10:20:00+09:00',
};

export const completedRequest: InspectionRequestResponse = {
  ...waitingRequest,
  inspectionRequestId: 4103,
  inspectionRequestNo: 'IR-OQC-0003',
  statusCode: 'COMPLETED',
  requestedAt: '2026-08-29T14:02:00+09:00',
};

export const requestWithoutPlanVersion: InspectionRequestResponse = {
  ...waitingRequest,
  inspectionRequestId: 4104,
  inspectionRequestNo: 'IR-OQC-0004',
  requestedAt: '2026-08-28T08:40:00+09:00',
  inspectionPlanVersionId: undefined,
  lotId: undefined,
};

export const queueItems: InspectionRequestResponse[] = [
  waitingRequest,
  anotherWaitingRequest,
  completedRequest,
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

export const confirmedRound: InspectionResultResponse = {
  inspectionResultId: 9101,
  inspectionResultNo: 'IRS-OQC-0001',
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
  inspectedAt: '2026-08-30T10:00:00+09:00',
  confirmedAt: '2026-08-30T10:00:00+09:00',
  statusCode: 'CONFIRMED',
  versionNo: 1,
};

export const reinspectionRound: InspectionResultResponse = {
  ...confirmedRound,
  inspectionResultId: 9102,
  inspectionResultNo: 'IRS-OQC-0002',
  inspectionRound: 2,
  overallJudgmentCode: 'REJECTED',
  acceptedQty: 470,
  rejectedQty: 30,
  heldQty: 0,
  inspectedAt: '2026-08-30T11:00:00+09:00',
  confirmedAt: '2026-08-30T11:00:00+09:00',
  previousResultId: confirmedRound.inspectionResultId,
};

export const draftRound: InspectionResultResponse = {
  ...confirmedRound,
  inspectionResultId: 9103,
  inspectionResultNo: 'IRS-OQC-0003',
  statusCode: '작성중',
  confirmedAt: undefined,
};

export const roundsResponse = (
  items: InspectionResultResponse[],
): { items: InspectionResultResponse[]; page: PageMetaResponse } => ({
  items,
  page: pageOf(items.length),
});

export const overallJudgmentCodeValues: CodeValueResponse[] = [
  {
    codeValueId: 3102,
    codeGroupId: 310,
    code: 'REJECTED',
    codeName: '불합격',
    displayOrder: 20,
    isActive: true,
  },
  {
    codeValueId: 3101,
    codeGroupId: 310,
    code: 'ACCEPTED',
    codeName: '합격',
    displayOrder: 10,
    isActive: true,
  },
  {
    codeValueId: 3103,
    codeGroupId: 310,
    code: 'HELD',
    codeName: '보류',
    displayOrder: 30,
    isActive: true,
  },
];

export const retiredCodeValue: CodeValueResponse = {
  codeValueId: 3109,
  codeGroupId: 310,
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
