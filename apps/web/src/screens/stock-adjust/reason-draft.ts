import type { components } from '@omf-mes/api-client';

type ApprovalRequestCreate = components['schemas']['ApprovalRequestCreate'];

export type ReasonState =
  | { kind: 'empty' }
  | {
      kind: 'ready';
      reason: string;
      firstLine: string;
    };

export const firstLineOf = (reason: string): string =>
  (reason.trim().split(/\r?\n/)[0] ?? '').trim();

export const readReason = (raw: string): ReasonState => {
  const reason = raw.trim();

  if (reason === '') return { kind: 'empty' };

  return { kind: 'ready', reason, firstLine: firstLineOf(reason) };
};

export const toApprovalRequest = (raw: string): ApprovalRequestCreate | null => {
  const state = readReason(raw);

  return state.kind === 'ready' ? { reason: state.reason } : null;
};

export const SUBMIT_FORM_FIELDS: readonly string[] = ['reason'];

export const NO_BREAK_SPACE = '\u00a0';

export const toReasonLines = (reason: string): string[] => reason.split(/\r?\n/);

export const toVisibleLine = (line: string): string => {
  if (line === '') return NO_BREAK_SPACE;

  const indentLength = line.length - line.trimStart().length;

  return indentLength === 0 ? line : NO_BREAK_SPACE.repeat(indentLength) + line.slice(indentLength);
};
