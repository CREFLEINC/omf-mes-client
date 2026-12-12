import type { components } from '@omf-mes/api-client';

export type InspectionRequestResponse = components['schemas']['InspectionRequest'];
export type InspectionResultResponse = components['schemas']['InspectionResult'];
export type PageMetaResponse = components['schemas']['PageMeta'];

export interface InspectionQueueRow {
  inspectionRequestId: number;
  inspectionRequestNo: string;
  inspectionTypeCode: string;
  statusCode: string;
  workOrderId: number | null;
  lotId: number | null;
  itemId: number;
  targetQty: number;
  requestedAt: string;
}

export interface InspectionQueueResult {
  rows: InspectionQueueRow[];
  page: PageMetaResponse;
}

export const toInspectionQueueRow = (item: InspectionRequestResponse): InspectionQueueRow => ({
  inspectionRequestId: item.inspectionRequestId,
  inspectionRequestNo: item.inspectionRequestNo,
  inspectionTypeCode: item.inspectionTypeCode,
  statusCode: item.statusCode,
  workOrderId: item.workOrderId ?? null,
  lotId: item.lotId ?? null,
  itemId: item.itemId,
  targetQty: item.targetQty,
  requestedAt: item.requestedAt,
});

export const toInspectionQueueResult = (response: {
  items: InspectionRequestResponse[];
  page: PageMetaResponse;
}): InspectionQueueResult => ({
  rows: response.items.map(toInspectionQueueRow),
  page: response.page,
});

export interface InspectionRequestDetail {
  inspectionRequestId: number;
  inspectionRequestNo: string;
  inspectionPlanVersionId: number | null;
  workOrderId: number | null;
  lotId: number | null;
  itemId: number;
  targetQty: number;
  uomId: number;
  statusCode: string;
  requestedAt: string;
  coverageFromAt: string | null;
  coverageToAt: string | null;
}

export const toInspectionRequestDetail = (
  item: InspectionRequestResponse,
): InspectionRequestDetail => ({
  inspectionRequestId: item.inspectionRequestId,
  inspectionRequestNo: item.inspectionRequestNo,
  inspectionPlanVersionId: item.inspectionPlanVersionId ?? null,
  workOrderId: item.workOrderId ?? null,
  lotId: item.lotId ?? null,
  itemId: item.itemId,
  targetQty: item.targetQty,
  uomId: item.uomId,
  statusCode: item.statusCode,
  requestedAt: item.requestedAt,
  coverageFromAt: item.coverageFromAt ?? null,
  coverageToAt: item.coverageToAt ?? null,
});
