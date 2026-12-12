import type { ApiError, components } from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequestWithResponse, toApiError } from '../../patterns/request';
import {
  type IssueCommand,
  toWorkOrderCreateBody,
  toWorkOrderReleaseBody,
  type WorkOrderReleaseBody,
} from './issue-request';
import { emergencyWorkOrderKeys } from './queries';
import {
  ReleaseFailure,
  type ReleaseFailureStep,
  type ReleaseKeyHolder,
  releaseWorkOrder,
} from './release-step';

type WorkOrder = components['schemas']['WorkOrder'];

export interface PendingWorkOrder {
  workOrderId: number;
  workOrderNo: string;
  body: WorkOrderReleaseBody;
  ifMatch: string | null;
  failedAt: ReleaseFailureStep | null;
}

export interface IssueResult {
  issue: (command: IssueCommand) => void;
  retryRelease: () => void;
  isIssuing: boolean;
  releasedNo: string | null;
  pending: PendingWorkOrder | null;
  isCreateUncertain: boolean;
  error: ApiError | null;
}

export const useIssueEmergencyWorkOrder = (): IssueResult => {
  const { client, etags } = useApiClient();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<PendingWorkOrder | null>(null);
  const [releasedNo, setReleasedNo] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [isIssuing, setIsIssuing] = useState(false);
  const [isCreateUncertain, setIsCreateUncertain] = useState(false);

  const inFlight = useRef(false);
  const releaseKey = useRef<ReleaseKeyHolder['current']>(null);

  const createKey = useRef<{ signature: string; key: string } | null>(null);

  const createKeyFor = (signature: string): string => {
    if (createKey.current === null || createKey.current.signature !== signature) {
      createKey.current = { signature, key: createIdempotencyKey() };
    }

    return createKey.current.key;
  };

  const handOver = useCallback(
    async (target: PendingWorkOrder): Promise<void> => {
      await releaseWorkOrder({
        client,
        etags,
        workOrderId: target.workOrderId,
        body: target.body,
        keyHolder: releaseKey,
        ifMatch: target.ifMatch,
      });

      releaseKey.current = null;
      createKey.current = null;
      setPending(null);
      setReleasedNo(target.workOrderNo);
      void queryClient.invalidateQueries({ queryKey: emergencyWorkOrderKeys.all });
    },
    [client, etags, queryClient],
  );

  const runRelease = useCallback(
    async (target: PendingWorkOrder): Promise<void> => {
      try {
        await handOver(target);
      } catch (cause) {
        const step: ReleaseFailureStep = cause instanceof ReleaseFailure ? cause.step : 'unknown';
        setPending({ ...target, failedAt: step });
        setError(toApiError(cause instanceof ReleaseFailure ? cause.cause : cause));
      }
    },
    [handOver],
  );

  const issue = useCallback(
    (command: IssueCommand): void => {
      if (inFlight.current || pending !== null) return;

      const createBody = toWorkOrderCreateBody(command);
      const body = toWorkOrderReleaseBody(command.form.orderQty);
      if (createBody === undefined || body === undefined) return;

      inFlight.current = true;
      setIsIssuing(true);
      setError(null);
      setReleasedNo(null);
      setIsCreateUncertain(false);

      void (async () => {
        let target: PendingWorkOrder;

        try {
          const createResult = await runRequestWithResponse<WorkOrder | undefined>(() =>
            client.POST('/production/work-orders', {
              params: {
                header: { 'Idempotency-Key': createKeyFor(JSON.stringify(createBody)) },
              },
              body: createBody,
            }),
          );
          const created = createResult.data;

          if (created === undefined || typeof created.workOrderId !== 'number') {
            throw new ReleaseFailure('unknown', undefined);
          }

          target = {
            workOrderId: created.workOrderId,
            workOrderNo: created.workOrderNo,
            body,
            ifMatch: createResult.response.headers.get('ETag'),
            failedAt: null,
          };
        } catch (cause) {
          if (cause instanceof ReleaseFailure) {
            setIsCreateUncertain(true);
            setError(toApiError(cause.cause));
          } else {
            setError(toApiError(cause));
          }

          void queryClient.invalidateQueries({ queryKey: emergencyWorkOrderKeys.all });

          inFlight.current = false;
          setIsIssuing(false);
          return;
        }

        setPending(target);
        await runRelease(target);
        inFlight.current = false;
        setIsIssuing(false);
      })();
    },
    [client, pending, queryClient, runRelease],
  );

  const retryRelease = useCallback((): void => {
    if (inFlight.current || pending === null) return;

    inFlight.current = true;
    setIsIssuing(true);
    setError(null);

    void (async () => {
      await runRelease(pending);
      inFlight.current = false;
      setIsIssuing(false);
    })();
  }, [pending, runRelease]);

  return { issue, retryRelease, isIssuing, releasedNo, pending, isCreateUncertain, error };
};
