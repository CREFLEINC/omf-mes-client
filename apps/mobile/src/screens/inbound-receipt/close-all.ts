import {
  createIdempotencyKey,
  type ApiError,
  type InboundLot,
  type InboundLotBulkCloseItem,
} from '@omf-mes/api-client';

import { toApiError } from '../../patterns/request';
import { isReceiving } from './receipt';

export const CLOSE_BATCH_SIZE = 1000;

const CHANGED_CODES: readonly string[] = ['VERSION_CONFLICT', 'STATE_LOCKED'];

export type CloseFailureReason = 'network' | 'closed' | 'changed' | 'failed';

export interface CloseFailure {
  lot: InboundLot;
  reason: CloseFailureReason;
}

export interface CloseBatch {
  idempotencyKey: string;
  occurredAt: string;
  lots: readonly InboundLot[];
}

export interface ClosedLot {
  inboundLotId: number;
  versionNo: number;
}

export interface CloseOutcome {
  closed: ClosedLot[];
  failures: CloseFailure[];
  resend: CloseBatch[];
}

interface CloseAllOptions {
  batches: readonly CloseBatch[];
  send: (batch: CloseBatch) => Promise<InboundLotBulkCloseItem[]>;
  reread: (lot: InboundLot) => Promise<InboundLot>;
}

export const closeBatchesOf = (lots: readonly InboundLot[], now: Date): CloseBatch[] => {
  const batches: CloseBatch[] = [];

  for (let start = 0; start < lots.length; start += CLOSE_BATCH_SIZE) {
    batches.push({
      idempotencyKey: createIdempotencyKey(),
      occurredAt: now.toISOString(),
      lots: lots.slice(start, start + CLOSE_BATCH_SIZE),
    });
  }

  return batches;
};

const latestFailureOf = async (
  lot: InboundLot,
  reread: CloseAllOptions['reread'],
): Promise<CloseFailure> => {
  try {
    const latest = await reread(lot);

    return { lot: latest, reason: isReceiving(latest) ? 'changed' : 'closed' };
  } catch {
    return { lot, reason: 'changed' };
  }
};

const isServerError = (error: ApiError): boolean => error.kind === 'http' && error.status >= 500;

const failAll = (lots: readonly InboundLot[], reason: CloseFailureReason): CloseFailure[] =>
  lots.map((lot) => ({ lot, reason }));

export const closeBatches = async ({
  batches,
  send,
  reread,
}: CloseAllOptions): Promise<CloseOutcome> => {
  const outcome: CloseOutcome = { closed: [], failures: [], resend: [] };

  for (const [index, batch] of batches.entries()) {
    try {
      const results = new Map((await send(batch)).map((item) => [item.inboundLotId, item]));
      const failures = await Promise.all(
        batch.lots.flatMap((lot): (CloseFailure | Promise<CloseFailure>)[] => {
          const result = results.get(lot.inboundLotId);

          if (result?.closed === true) {
            outcome.closed.push({ inboundLotId: lot.inboundLotId, versionNo: result.versionNo });

            return [];
          }

          return [
            result !== undefined && CHANGED_CODES.includes(result.error.code)
              ? latestFailureOf(lot, reread)
              : { lot, reason: 'failed' },
          ];
        }),
      );

      outcome.failures.push(...failures);
    } catch (cause) {
      const error = toApiError(cause);

      if (error.kind === 'network') {
        const unanswered = batches.slice(index);

        outcome.resend.push(...unanswered);
        outcome.failures.push(...unanswered.flatMap(({ lots }) => failAll(lots, 'network')));
        break;
      }

      if (isServerError(error)) outcome.resend.push(batch);
      outcome.failures.push(...failAll(batch.lots, 'failed'));
    }
  }

  return outcome;
};

export const retryableOf = (failures: readonly CloseFailure[]): InboundLot[] =>
  failures.flatMap(({ lot, reason }) => (reason === 'closed' ? [] : [lot]));

export const retryBatchesOf = (
  { failures, resend }: Pick<CloseOutcome, 'failures' | 'resend'>,
  now: Date,
): CloseBatch[] => {
  const resent = new Set(resend.flatMap(({ lots }) => lots.map((lot) => lot.inboundLotId)));

  return [
    ...resend,
    ...closeBatchesOf(
      retryableOf(failures).filter((lot) => !resent.has(lot.inboundLotId)),
      now,
    ),
  ];
};
