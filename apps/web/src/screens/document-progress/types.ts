import type { components } from '@omf-mes/api-client';

export type DocumentProgressResponse = components['schemas']['DocumentProgress'];

export type PageMeta = components['schemas']['PageMeta'];

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface DocumentProgressView {
  documentTypeCode: string;
  documentId: number;
  documentNo: string;
  documentDate: string;
  documentSubTypeCode: string | null;
  statusCode: string;
  plannedQty: number;
  processedQty: number;
  remainingQty: number;
  successorCount: number;
  cancellable: boolean;
  cancelBlockedReasonCode: string | null;
  itemCode: string | null;
  itemCount: number;
}

export const toDocumentProgressView = (data: DocumentProgressResponse): DocumentProgressView => ({
  documentTypeCode: data.documentTypeCode,
  documentId: data.documentId,
  documentNo: data.documentNo,
  documentDate: data.documentDate,
  documentSubTypeCode: data.documentSubTypeCode ?? null,
  statusCode: data.statusCode,
  plannedQty: data.plannedQty,
  processedQty: data.processedQty,
  remainingQty: data.remainingQty,
  successorCount: data.successorCount,
  cancellable: data.cancellable,
  cancelBlockedReasonCode: data.cancelBlockedReasonCode ?? null,
  itemCode: data.itemCode ?? null,
  itemCount: data.itemCount,
});

export interface DocumentProgressListResult {
  items: DocumentProgressView[];
  page: PageMeta;
}

export type DocumentProgressDetailResponse = components['schemas']['DocumentProgressDetail'];

export type ApprovalRequestDetailResponse = components['schemas']['ApprovalRequestDetail'];

export type ApprovalStepResponse = components['schemas']['ApprovalStep'];

export type CancelResultResponse = components['schemas']['CancelResult'];

export interface DocumentProgressStepView {
  stepCode: string;
  occurredAt: string;
  actorName: string | null;
  inventoryTransactionNo: string | null;
  businessDate: string | null;
}

export interface DocumentSuccessorView {
  successorTypeCode: string;
  successorId: number;
  successorNo: string;
  qty: number;
  screenId: string | null;
}

export interface DocumentProgressItemView {
  itemCode: string;
  itemName: string;
  plannedQty: number;
  processedQty: number;
  unitCode: string;
}

export interface DocumentProgressDetailView {
  progress: DocumentProgressView;
  screenId: string | null;
  cancelApprovalRequestId: number | null;
  steps: DocumentProgressStepView[];
  successors: DocumentSuccessorView[];
  items: DocumentProgressItemView[];
}

export const toDocumentProgressDetailView = (
  data: DocumentProgressDetailResponse,
): DocumentProgressDetailView => ({
  progress: toDocumentProgressView(data.progress),
  screenId: data.progress.screenId ?? null,
  cancelApprovalRequestId: data.progress.cancelApprovalRequestId ?? null,
  steps: data.steps.map((step) => ({
    stepCode: step.stepCode,
    occurredAt: step.occurredAt,
    actorName: step.actorName ?? null,
    inventoryTransactionNo: step.inventoryTransactionNo ?? null,
    businessDate: step.businessDate ?? null,
  })),
  successors: data.successors.map((successor) => ({
    successorTypeCode: successor.successorTypeCode,
    successorId: successor.successorId,
    successorNo: successor.successorNo,
    qty: successor.qty,
    screenId: successor.screenId ?? null,
  })),
  items: data.items.map((item) => ({
    itemCode: item.itemCode,
    itemName: item.itemName,
    plannedQty: item.plannedQty,
    processedQty: item.processedQty,
    unitCode: item.unitCode,
  })),
});

export interface CancelExecutionView {
  statusCode: string;
  reversed: boolean;
  reversalTransactionNo: string | null;
  reversalBusinessDate: string | null;
}

export const toCancelExecutionView = (data: CancelResultResponse): CancelExecutionView => ({
  statusCode: data.statusCode,
  reversed: data.reversed,
  reversalTransactionNo: data.reversalTransactionNo ?? null,
  reversalBusinessDate: data.reversalBusinessDate ?? null,
});
