import { playErrorTone } from '../../patterns/error-tone';
import { useOutbox } from '../../patterns/outbox';
import type { toArriveDraft, toShipDraft } from './transfer';

const LOT_OQC_NOT_PASSED = 'LOT_OQC_NOT_PASSED';

export type Outcome = 'held' | 'sent' | 'rejected';

export type SendResult =
  { kind: Outcome } | { kind: 'notSaved' } | { kind: 'oqcBlocked'; message: string };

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
    const blocked = result?.rejected.find(
      (each) =>
        mine(each.entry) &&
        each.error.kind === 'conflict' &&
        each.error.code === LOT_OQC_NOT_PASSED,
    );

    if (blocked !== undefined && blocked.error.kind === 'conflict') {
      await dismissRejected(blocked.entry.id).catch(() => undefined);
      playErrorTone();

      return { kind: 'oqcBlocked', message: blocked.error.message };
    }

    if (
      (result !== null && result.rejected.some((each) => mine(each.entry))) ||
      isRejected(draft.idempotencyKey)
    ) {
      return { kind: 'rejected' };
    }

    return { kind: result === null || result.remaining.some(mine) ? 'held' : 'sent' };
  };
};
