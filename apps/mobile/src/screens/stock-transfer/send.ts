import type { ApiError } from '@omf-mes/api-client';

import { playErrorTone } from '../../patterns/error-tone';
import { useOutbox } from '../../patterns/outbox';
import type { toArriveDraft, toShipDraft } from './transfer';

const BLOCKED_LOT_CODES: readonly string[] = [
  'LOT_OQC_NOT_PASSED',
  'LOT_DEFECTIVE',
  'DEFECTIVE_STOCK_STAYS',
];

const isBlockedLot = (error: ApiError): boolean =>
  (error.kind === 'conflict' || error.kind === 'http') &&
  error.code !== undefined &&
  BLOCKED_LOT_CODES.includes(error.code);

const messageOf = (error: ApiError): string => ('message' in error ? (error.message ?? '') : '');

export type SendResult =
  | { kind: 'sent'; response: unknown }
  | { kind: 'held' }
  | { kind: 'rejected' }
  | { kind: 'notSaved' }
  | { kind: 'lotBlocked'; message: string };

type TransferDraft = ReturnType<typeof toShipDraft> | ReturnType<typeof toArriveDraft>;

export const useSendTransfer = (): ((draft: TransferDraft) => Promise<SendResult>) => {
  const { enqueue, flush, isRejected, dismissRejected } = useOutbox();

  return async (draft) => {
    try {
      await enqueue(draft);
    } catch {
      return { kind: 'notSaved' };
    }

    const result = await flush().catch(() => null);
    const mine = (each: { idempotencyKey: string }) => each.idempotencyKey === draft.idempotencyKey;
    const blocked = result?.rejected.find((each) => mine(each.entry) && isBlockedLot(each.error));

    if (blocked !== undefined) {
      await dismissRejected(blocked.entry.id).catch(() => undefined);
      playErrorTone();

      return { kind: 'lotBlocked', message: messageOf(blocked.error) };
    }

    if (
      (result !== null && result.rejected.some((each) => mine(each.entry))) ||
      isRejected(draft.idempotencyKey)
    ) {
      return { kind: 'rejected' };
    }

    return result === null || result.remaining.some(mine)
      ? { kind: 'held' }
      : { kind: 'sent', response: result.responses.get(draft.idempotencyKey) };
  };
};
