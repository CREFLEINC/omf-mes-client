import { messages } from '@omf-mes/i18n';

import type { ApprovalDecision, ApprovalRejection } from './types';

const t = messages.approvalInbox;

export type DecisionKind = 'approve' | 'reject';

export const DECISION_COMMENT_FIELD = 'comment';

export const DECISION_KNOWN_FIELDS: readonly string[] = [DECISION_COMMENT_FIELD];

const trimmed = (comment: string): string => comment.trim();

const isEmpty = (comment: string): boolean => trimmed(comment) === '';

export const toApproveBody = (comment: string): ApprovalDecision => {
  const value = trimmed(comment);

  return value === '' ? {} : { comment: value };
};

export const toRejectBody = (comment: string): ApprovalRejection | null => {
  const value = trimmed(comment);

  return value === '' ? null : { comment: value };
};

export interface DecisionState {
  isMyTurn: boolean;
  comment: string;
}

export const decisionBlockedReason = (kind: DecisionKind, state: DecisionState): string | null => {
  const label = kind === 'approve' ? t.decision.approve : t.decision.reject;

  if (!state.isMyTurn) return t.decision.blockedNotMyTurn(label);

  if (kind === 'approve') return null;

  return isEmpty(state.comment) ? t.decision.blockedNoComment(label) : null;
};
