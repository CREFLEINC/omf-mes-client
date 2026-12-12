import { createIdempotencyKey, type components } from '@omf-mes/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { INSPECTION_HUB_COUNTS_KEY } from '../../patterns/inspection-hub-counts';
import { splitError, type SplitError } from '../../patterns/master';
import { runRequest, toApiError } from '../../patterns/request';
import { oqcInspectionKeys } from '../oqc-inspection/queries';
import { RESULT_STATUS, SAVE_FIELDS } from '../pqc-inspection/queries';
import type { PqcSubmitter } from './panel';

type InspectionResultCreate = components['schemas']['InspectionResultCreate'];

export const useDirectSubmitter = (): PqcSubmitter => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const [rejection, setRejection] = useState<SplitError | null>(null);
  const [rejectedStatusCode, setRejectedStatusCode] = useState<string | null>(null);
  const [sentCount, setSentCount] = useState(0);
  const [confirming, setConfirming] = useState<ReadonlySet<number>>(new Set());

  const enqueue = useCallback(
    (_workerNo: string, body: InspectionResultCreate): void => {
      const id = body.inspectionRequestId;
      const isConfirm = body.statusCode === RESULT_STATUS.confirmed;

      setRejection(null);
      setRejectedStatusCode(null);
      if (isConfirm) setConfirming((current) => new Set(current).add(id));

      void runRequest(() =>
        client.POST('/quality/inspection-results', {
          params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
          body,
        }),
      )
        .then(() => {
          setSentCount((count) => count + 1);
          void queryClient.invalidateQueries({ queryKey: oqcInspectionKeys.queues() });
          void queryClient.invalidateQueries({ queryKey: INSPECTION_HUB_COUNTS_KEY });
        })
        .catch((error: unknown) => {
          setRejection(splitError(toApiError(error), SAVE_FIELDS, undefined));
          setRejectedStatusCode(body.statusCode);
        })
        .finally(() => {
          if (!isConfirm) return;
          setConfirming((current) => {
            const next = new Set(current);
            next.delete(id);
            return next;
          });
        });
    },
    [client, queryClient],
  );

  const clearRejection = useCallback((): void => {
    setRejection(null);
    setRejectedStatusCode(null);
  }, []);

  const hasPendingConfirm = useCallback((id: number): boolean => confirming.has(id), [confirming]);

  return { enqueue, rejection, rejectedStatusCode, clearRejection, hasPendingConfirm, sentCount };
};
