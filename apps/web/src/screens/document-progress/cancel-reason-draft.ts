import type { components } from '@omf-mes/api-client';

type ApprovalRequestCreate = components['schemas']['ApprovalRequestCreate'];

export const CANCEL_REASON_FIELD = 'reason';

export const CANCEL_FORM_FIELDS: readonly string[] = [CANCEL_REASON_FIELD];

export type CancelReasonState =
  | { kind: 'empty' }
  | { kind: 'ready'; reason: string };

export const readCancelReason = (raw: string): CancelReasonState => {
  const reason = raw.trim();

  if (reason === '') return { kind: 'empty' };

  return { kind: 'ready', reason };
};

export const toCancelRequest = (raw: string): ApprovalRequestCreate | null => {
  const state = readCancelReason(raw);

  return state.kind === 'ready' ? { reason: state.reason } : null;
};
