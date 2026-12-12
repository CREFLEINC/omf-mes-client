import type { ApiClient, EtagStore } from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';

import { runRequest } from '../../patterns/request';
import type { WorkOrderReleaseBody } from './issue-request';

export const workOrderDetailPath = (workOrderId: number): string =>
  `/production/work-orders/${String(workOrderId)}`;

export type ReleaseFailureStep = 'notSent' | 'unknown';

export class ReleaseFailure extends Error {
  readonly step: ReleaseFailureStep;
  readonly cause: unknown;

  constructor(step: ReleaseFailureStep, cause: unknown) {
    super(`배포 실패 (${step})`);
    this.name = 'ReleaseFailure';
    this.step = step;
    this.cause = cause;
  }
}

export interface ReleaseKeyHolder {
  current: { workOrderId: number; key: string } | null;
}

export const releaseKeyFor = (holder: ReleaseKeyHolder, workOrderId: number): string => {
  if (holder.current === null || holder.current.workOrderId !== workOrderId) {
    holder.current = { workOrderId, key: createIdempotencyKey() };
  }

  return holder.current.key;
};

export interface ReleaseStepInput {
  client: ApiClient['client'];
  etags: EtagStore;
  workOrderId: number;
  body: WorkOrderReleaseBody;
  keyHolder: ReleaseKeyHolder;
  ifMatch: string | null;
}

export const releaseWorkOrder = async (input: ReleaseStepInput): Promise<void> => {
  let ifMatch = input.ifMatch ?? undefined;

  if (ifMatch === undefined) {
    try {
      await runRequest(() =>
        input.client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId: input.workOrderId } },
        }),
      );
      ifMatch = input.etags.ifMatch(workOrderDetailPath(input.workOrderId));
    } catch (cause) {
      throw new ReleaseFailure('notSent', cause);
    }
  }

  if (ifMatch === undefined) throw new ReleaseFailure('notSent', undefined);

  try {
    await runRequest(() =>
      input.client.POST('/production/work-orders/{workOrderId}:release', {
        params: {
          path: { workOrderId: input.workOrderId },
          header: {
            'Idempotency-Key': releaseKeyFor(input.keyHolder, input.workOrderId),
            'If-Match': ifMatch,
          },
        },
        body: input.body,
      }),
    );
  } catch (cause) {
    throw new ReleaseFailure('unknown', cause);
  }
};
