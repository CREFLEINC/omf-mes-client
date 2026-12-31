import { useQueryClient } from '@tanstack/react-query';

import { useOutbox } from '../../patterns/outbox';
import { toUnpickDrafts, type Bag } from './bags';
import { isUnpickedByOther, reasonsOf } from './issue-errors';
import { batchIdOf, type PickingOrder } from './picking';
import { pickingKeys } from './queries';

export type UnpickResult =
  | { kind: 'sent' | 'unsaved' }
  | { kind: 'queued'; keys: string[] }
  | { kind: 'rejected'; reasons: string[] };

export const useBagUnpick = () => {
  const { enqueue, flush, rejectionOf } = useOutbox();
  const queryClient = useQueryClient();

  return async (
    order: PickingOrder,
    bags: readonly Bag[],
    workerNo: string,
  ): Promise<UnpickResult> => {
    const drafts = toUnpickDrafts(
      order,
      bags,
      batchIdOf(order.pickingOrderId),
      new Date(),
      workerNo,
    );

    try {
      for (const draft of drafts) await enqueue(draft, isUnpickedByOther);
    } catch {
      return { kind: 'unsaved' };
    }

    const result = await flush().catch(() => null);
    const keys = new Set(drafts.map((draft) => draft.idempotencyKey));
    const mine = (each: { idempotencyKey: string }) => keys.has(each.idempotencyKey);

    await queryClient.invalidateQueries({ queryKey: pickingKeys.order(order.pickingOrderId) });

    const refusals = drafts.flatMap((draft) => rejectionOf(draft.idempotencyKey) ?? []);

    if (refusals.length > 0) {
      const reasons = refusals.flatMap(reasonsOf);
      return { kind: 'rejected', reasons: [...new Set(reasons)] };
    }

    return result === null || result.remaining.some(mine)
      ? { kind: 'queued', keys: [...keys] }
      : { kind: 'sent' };
  };
};
