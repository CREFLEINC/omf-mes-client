import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { ISSUE_TYPE_OTHER, SOURCE_DOCUMENT_TYPE_CODE } from './codes';
import type { Placement } from './placement';
import type { RouteState } from './queries';
import { totalQtyOf, type DisposalTarget } from './types';

export type GoodsIssueCreate = components['schemas']['GoodsIssueCreate'];

export type GoodsIssueDraft = Omit<GoodsIssueCreate, 'issuedAt' | 'businessDate' | 'occurredAt'>;
type GoodsIssueLineUpsert = components['schemas']['GoodsIssueLineUpsert'];
export type ApprovalRequestCreate = components['schemas']['ApprovalRequestCreate'];

export const REASON_MAX = 500;

export interface DisposalDraft {
  reason: string;
  isSelfDisposal: boolean;
  partnerId: string;
  issueReasonCode: string;
  issueTypeCode: string;
}

export const EMPTY_DRAFT: DisposalDraft = {
  reason: '',
  isSelfDisposal: false,
  partnerId: '',
  issueReasonCode: '',
  issueTypeCode: ISSUE_TYPE_OTHER,
};

export const reasonError = (raw: string): string | undefined => {
  const t = messages.productDisposalRequest.request;
  const value = raw.trim();

  if (value === '') return t.reasonRequired;
  if (value.length > REASON_MAX) return t.reasonTooLong;

  return undefined;
};

export interface RequestGateInput {
  targets: readonly DisposalTarget[];
  draft: DisposalDraft;
  route: RouteState;
  isSaving: boolean;
}

export const requestLockReason = (input: RequestGateInput): string | undefined => {
  const t = messages.productDisposalRequest.lock;

  if (input.isSaving) return t.saving;
  if (input.targets.length === 0) return t.selectNone;
  if (reasonError(input.draft.reason) !== undefined) return t.reason;
  if (input.draft.issueReasonCode.trim() === '') return t.issueReason;
  if (!input.draft.isSelfDisposal && input.draft.partnerId.trim() === '') return t.destination;
  if (input.route.kind !== 'found') return t.route;

  return undefined;
};

const destinationOf = (
  draft: DisposalDraft,
): Pick<GoodsIssueCreate, 'destinationTypeCode' | 'destinationId'> | null => {
  if (draft.isSelfDisposal) return { destinationTypeCode: null, destinationId: null };

  const parsed = Number(draft.partnerId.trim());
  if (draft.partnerId.trim() === '' || !Number.isSafeInteger(parsed) || parsed <= 0) return null;

  return { destinationTypeCode: 'DISPOSAL_SITE', destinationId: parsed };
};

export interface IssuePayloadInput extends RequestGateInput {
  placement: ResolvedPlacement;
}

export interface ResolvedPlacement {
  warehouseId: number;
  placements: readonly Placement[];
}

export const toBusinessDate = (now: Date): string => {
  const pad = (value: number): string => String(value).padStart(2, '0');

  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const POST_IMMEDIATELY = false;

const toLines = (
  targets: readonly DisposalTarget[],
  placement: ResolvedPlacement,
): GoodsIssueLineUpsert[] | null => {
  const seatOf = new Map(placement.placements.map((seat) => [seat.lotId, seat]));
  const lines: GoodsIssueLineUpsert[] = [];

  for (const target of targets) {
    if (target.lotId === null || target.itemId === null) return null;

    const seat = seatOf.get(target.lotId);
    if (seat === undefined) return null;

    lines.push({
      itemId: target.itemId,
      lotId: target.lotId,
      issueQty: target.decisionQty,
      uomId: target.uomId,
      sourceLocationId: seat.locationId,
    });
  }

  return lines.length === 0 ? null : lines;
};

export const toGoodsIssueCreate = (input: IssuePayloadInput): GoodsIssueDraft | null => {
  if (requestLockReason(input) !== undefined) return null;

  const [first] = input.targets;
  const destination = destinationOf(input.draft);

  if (first === undefined || destination === null) return null;
  if (input.draft.issueTypeCode.trim() === '' || input.draft.issueReasonCode.trim() === '') {
    return null;
  }

  const lines = toLines(input.targets, input.placement);

  if (lines === null) return null;

  return {
    issueTypeCode: input.draft.issueTypeCode.trim(),
    sourceDocumentTypeCode: SOURCE_DOCUMENT_TYPE_CODE,
    sourceDocumentId: first.dispositionDecisionId,
    sourceWarehouseId: input.placement.warehouseId,
    ...destination,
    reasonCode: input.draft.issueReasonCode.trim(),
    postImmediately: POST_IMMEDIATELY,
    lines,
  };
};

export const withOccurrence = (draft: GoodsIssueDraft, now: Date): GoodsIssueCreate => ({
  ...draft,
  issuedAt: now.toISOString(),
  businessDate: toBusinessDate(now),
  occurredAt: now.toISOString(),
});

export const toApprovalRequestCreate = (draft: DisposalDraft): ApprovalRequestCreate | null => {
  const reason = draft.reason.trim();
  return reasonError(reason) === undefined ? { reason } : null;
};

export const confirmSummary = (targets: readonly DisposalTarget[]): string => {
  const total = totalQtyOf(targets);
  return total === null ? '—' : String(total);
};
