import type { ApiError, InboundLot } from '@omf-mes/api-client';

import { toApiError } from '../../patterns/request';
import { isReceiving } from './receipt';
import { isStateLocked, isVersionConflict } from './reopen';

export type CloseFailureReason = 'network' | 'closed' | 'changed' | 'failed';

export interface CloseFailure {
  lot: InboundLot;
  reason: CloseFailureReason;
}

export interface CloseProgress {
  done: number;
  total: number;
  current: InboundLot;
}

export interface CloseOutcome {
  closed: InboundLot[];
  failures: CloseFailure[];
}

interface CloseAllOptions {
  targets: readonly InboundLot[];
  close: (lot: InboundLot) => Promise<InboundLot>;
  reread: (lot: InboundLot) => Promise<InboundLot>;
  onProgress: (progress: CloseProgress) => void;
}

const isChangedElsewhere = (error: ApiError): boolean =>
  isVersionConflict(error) || isStateLocked(error);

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

export const closeEach = async ({
  targets,
  close,
  reread,
  onProgress,
}: CloseAllOptions): Promise<CloseOutcome> => {
  const closed: InboundLot[] = [];
  const failures: CloseFailure[] = [];

  for (const [index, lot] of targets.entries()) {
    onProgress({ done: index, total: targets.length, current: lot });

    try {
      closed.push({ ...(await close(lot)), inboundLotId: lot.inboundLotId });
    } catch (cause) {
      const error = toApiError(cause);

      if (error.kind === 'network') {
        failures.push(
          ...targets.slice(index).map((each) => ({ lot: each, reason: 'network' as const })),
        );
        break;
      }

      failures.push(
        isChangedElsewhere(error)
          ? await latestFailureOf(lot, reread)
          : { lot, reason: 'failed' as const },
      );
    }
  }

  return { closed, failures };
};

export const retryableOf = (failures: readonly CloseFailure[]): InboundLot[] =>
  failures.flatMap(({ lot, reason }) => (reason === 'closed' ? [] : [lot]));
