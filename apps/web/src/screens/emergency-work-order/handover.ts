import type { ApiError } from '@omf-mes/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { toApiError } from '../../patterns/request';
import { toWorkOrderReleaseBody } from './issue-request';
import { emergencyWorkOrderKeys } from './queries';
import {
  ReleaseFailure,
  type ReleaseFailureStep,
  type ReleaseKeyHolder,
  releaseWorkOrder,
} from './release-step';
import type { WorkOrder } from './types';

export interface HandoverTarget {
  workOrderId: number;
  workOrderNo: string;
  orderQty: number;
}

export const toHandoverTarget = (workOrder: WorkOrder): HandoverTarget => ({
  workOrderId: workOrder.workOrderId,
  workOrderNo: workOrder.workOrderNo,
  orderQty: workOrder.orderQty,
});

export interface HandoverFailure {
  workOrderNo: string;
  step: ReleaseFailureStep;
}

export interface HandoverResult {
  release: (target: HandoverTarget) => void;
  releasingId: number | null;
  releasedNo: string | null;
  failure: HandoverFailure | null;
  error: ApiError | null;
}

export const useHandoverRelease = (): HandoverResult => {
  const { client, etags } = useApiClient();
  const queryClient = useQueryClient();
  const [releasingId, setReleasingId] = useState<number | null>(null);
  const [releasedNo, setReleasedNo] = useState<string | null>(null);
  const [failure, setFailure] = useState<HandoverFailure | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const inFlight = useRef(false);
  const releaseKey = useRef<ReleaseKeyHolder['current']>(null);

  const release = useCallback(
    (target: HandoverTarget): void => {
      if (inFlight.current) return;

      const body = toWorkOrderReleaseBody(String(target.orderQty));
      if (body === undefined) return;

      inFlight.current = true;
      setReleasingId(target.workOrderId);
      setReleasedNo(null);
      setFailure(null);
      setError(null);

      void (async () => {
        try {
          await releaseWorkOrder({
            client,
            etags,
            workOrderId: target.workOrderId,
            body,
            keyHolder: releaseKey,
            ifMatch: null,
          });

          releaseKey.current = null;
          setReleasedNo(target.workOrderNo);
          void queryClient.invalidateQueries({ queryKey: emergencyWorkOrderKeys.unreleased() });
        } catch (cause) {
          const step: ReleaseFailureStep = cause instanceof ReleaseFailure ? cause.step : 'unknown';
          setFailure({ workOrderNo: target.workOrderNo, step });
          setError(toApiError(cause instanceof ReleaseFailure ? cause.cause : cause));
        } finally {
          inFlight.current = false;
          setReleasingId(null);
        }
      })();
    },
    [client, etags, queryClient],
  );

  return { release, releasingId, releasedNo, failure, error };
};
