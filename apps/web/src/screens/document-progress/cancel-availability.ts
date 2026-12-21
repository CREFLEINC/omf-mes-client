import { messages } from '@omf-mes/i18n';

import type { DocumentProgressView } from './types';

const t = messages.documentProgress;

export const KNOWN_BLOCK_REASON_CODES: readonly string[] = [
  'SUCCESSOR_EXISTS',
  'ALREADY_CANCELLED',
  'CANCEL_IN_PROGRESS',
  'STATE_LOCKED',
  'TYPE_NOT_CANCELABLE',
  'INBOUND_LOT_FINALIZED',
  'USE_INBOUND_REOPEN',
];

export type CancelAvailability =
  { kind: 'available' } | { kind: 'blocked'; reasonCode: string; known: boolean };

export const readCancelAvailability = (
  progress: Pick<DocumentProgressView, 'cancellable' | 'cancelBlockedReasonCode'>,
): CancelAvailability => {
  if (progress.cancellable) return { kind: 'available' };

  const reasonCode = progress.cancelBlockedReasonCode ?? '';

  return { kind: 'blocked', reasonCode, known: KNOWN_BLOCK_REASON_CODES.includes(reasonCode) };
};

const BLOCK_REASON_TEXTS: Readonly<Record<string, string>> = {
  SUCCESSOR_EXISTS: t.blockReasons.SUCCESSOR_EXISTS,
  ALREADY_CANCELLED: t.blockReasons.ALREADY_CANCELLED,
  CANCEL_IN_PROGRESS: t.blockReasons.CANCEL_IN_PROGRESS,
  STATE_LOCKED: t.blockReasons.STATE_LOCKED,
  TYPE_NOT_CANCELABLE: t.blockReasons.TYPE_NOT_CANCELABLE,
  INBOUND_LOT_FINALIZED: t.blockReasons.INBOUND_LOT_FINALIZED,
  USE_INBOUND_REOPEN: t.blockReasons.USE_INBOUND_REOPEN,
};

export const describeCancelBlockReason = (availability: CancelAvailability): string => {
  if (availability.kind === 'available') return '';

  if (availability.known) return BLOCK_REASON_TEXTS[availability.reasonCode] ?? '';

  return availability.reasonCode === '' ? t.values.noBlockReason : availability.reasonCode;
};
