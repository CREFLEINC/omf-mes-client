import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { formatPlantDateTime } from '../../patterns/plant-time';

const t = messages.approvalInbox;

export type ApprovalRequest = components['schemas']['ApprovalRequest'];
export type ApprovalRequestDetail = components['schemas']['ApprovalRequestDetail'];
export type ApprovalStep = components['schemas']['ApprovalStep'];
export type ApprovalTarget = components['schemas']['ApprovalTarget'];
export type PageMeta = components['schemas']['PageMeta'];
export type ApprovalDecision = components['schemas']['ApprovalDecision'];
export type ApprovalRejection = components['schemas']['ApprovalRejection'];

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface InboxFilters {
  approvalTypeCode: string;
  statusCode: string;
  from: string;
  to: string;
  q: string;
}

export interface RequestRow {
  approvalRequestId: number;
  approvalRequestNo: string;
  approvalTypeCode: string;
  requesterName: string;
  requestedAtText: string;
  statusCode: string;
  reasonFirstLine: string;
}

export const firstLineOf = (reason: string): string =>
  reason
    .split(/\r?\n/)
    .find((line) => line.trim() !== '')
    ?.trim() ?? '';

export const readableName = (value: string, whenMissing: string): string =>
  value.trim() === '' ? whenMissing : value;

export const toReasonLines = (reason: string): string[] =>
  reason.trim() === '' ? [t.values.emptyReason] : reason.split(/\r?\n/);

export const formatDateTime = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};

export const toRequestRow = (request: ApprovalRequest): RequestRow => {
  const reasonFirstLine = firstLineOf(request.reason);

  return {
    approvalRequestId: request.approvalRequestId,
    approvalRequestNo: request.approvalRequestNo,
    approvalTypeCode: request.approvalTypeCode,
    requesterName: readableName(request.requestedByName, t.values.unknownRequester),
    requestedAtText: formatDateTime(request.requestedAt),
    statusCode: request.statusCode,
    reasonFirstLine: reasonFirstLine === '' ? t.values.emptyReason : reasonFirstLine,
  };
};

export interface RequestDetailView {
  approvalRequestNo: string;
  approvalTypeCode: string;
  requesterName: string;
  requestedAtText: string;
  statusCode: string;
  reasonLines: string[];
}

export const toRequestDetailView = (request: ApprovalRequest): RequestDetailView => ({
  approvalRequestNo: request.approvalRequestNo,
  approvalTypeCode: request.approvalTypeCode,
  requesterName: readableName(request.requestedByName, t.values.unknownRequester),
  requestedAtText: formatDateTime(request.requestedAt),
  statusCode: request.statusCode,
  reasonLines: toReasonLines(request.reason),
});
