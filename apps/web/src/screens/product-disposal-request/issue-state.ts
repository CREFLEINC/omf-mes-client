import type { IssueRow } from './types';

export type IssueState =
  'posted' | 'notSubmitted' | 'loading' | 'failed' | 'waiting' | 'approved' | 'rejected' | 'other';

export const ISSUE_STATUS_POSTED = 'POSTED';
export const ISSUE_STATUS_REGISTERED = 'REGISTERED';

export type ApprovalStatusQuery =
  { kind: 'pending' } | { kind: 'failed' } | { kind: 'loaded'; statusCode: string };

/** 목록 줄에 실려 온 결재 상태. */
export const approvalStatusOf = (row: IssueRow): ApprovalStatusQuery | null =>
  row.approvalRequestId === null
    ? null
    : row.approvalStatusCode === null
      ? { kind: 'failed' }
      : { kind: 'loaded', statusCode: row.approvalStatusCode };

export const isActionableIssue = (state: IssueState, reRequested: boolean | null): boolean =>
  state === 'approved' || (state === 'rejected' && reRequested === false);

export const issueStateOf = (row: IssueRow, approval: ApprovalStatusQuery | null): IssueState => {
  if (row.statusCode === ISSUE_STATUS_POSTED) return 'posted';
  if (row.sourceDocumentTypeCode !== 'DISPOSITION_DECISION') return 'other';
  if (row.statusCode !== ISSUE_STATUS_REGISTERED) return 'other';
  if (row.approvalRequestId === null) return 'notSubmitted';
  if (approval === null || approval.kind === 'pending') return 'loading';
  if (approval.kind === 'failed') return 'failed';

  switch (approval.statusCode) {
    case 'PENDING':
      return 'waiting';
    case 'APPROVED':
      return 'approved';
    case 'REJECTED':
      return 'rejected';
    default:
      return 'other';
  }
};
