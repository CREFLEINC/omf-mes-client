import { createIdempotencyKey, type ApiError } from '@omf-mes/api-client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { withinScanTimeout } from '../../patterns/pop-scan-timeout';
import { ApiRequestError, runRequest, toApiError } from '../../patterns/request';
import type {
  LotOqcCancelResult,
  LotOqcInspectionCreate,
  LotOqcInspectionResult,
  LotOqcLookup,
} from './lot-model';
import type { LotOqcRefillCandidate } from './lot-removal';

const HTTP_NOT_FOUND = 404;

const TIME_FIELDS: ReadonlySet<string> = new Set(['inspectedAt', 'measuredAt']);

export const lotOqcKeys = {
  lookups: () => ['pop-lot-oqc', 'lookup'] as const,
  lookup: (lotNo: string) => ['pop-lot-oqc', 'lookup', lotNo] as const,
};

interface RefillSource {
  lotId: number;
  removalLocationId: number | null;
}

const refillQueryOf = ({ lotId, removalLocationId }: RefillSource) => ({
  lotId,
  ...(removalLocationId === null ? {} : { removalLocationId }),
});

export const isNotFound = (error: unknown): boolean =>
  error instanceof ApiRequestError && error.httpStatus === HTTP_NOT_FOUND;

export const useLotOqcLookup = (lotNo: string | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lotOqcKeys.lookup(lotNo ?? ''),
    enabled: lotNo !== null,
    retry: false,
    staleTime: 0,
    queryFn: ({ signal }): Promise<LotOqcLookup | null> =>
      runRequest(() =>
        client.GET('/quality/lot-oqc-inspections:lookup', {
          params: { query: { lotNo: lotNo ?? '' } },
          signal,
        }),
      ).catch((error: unknown) => {
        if (isNotFound(error)) return null;
        throw error;
      }),
  });
};

export const useRefillCandidates = (source: RefillSource | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['pop-lot-oqc', 'refill-candidates', source],
    enabled: source !== null,
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal }): Promise<LotOqcRefillCandidate[]> => {
      const { items } = await runRequest(() =>
        client.GET('/quality/lot-oqc-inspections:refill-candidates', {
          params: { query: refillQueryOf(source ?? { lotId: 0, removalLocationId: null }) },
          signal,
        }),
      );
      return items;
    },
  });
};

export const useFindRefillLot = (source: RefillSource | null) => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: async (lotNo: string): Promise<LotOqcRefillCandidate | null> => {
      if (source === null) return null;
      try {
        const { items } = await withinScanTimeout((signal) =>
          runRequest(() =>
            client.GET('/quality/lot-oqc-inspections:refill-candidates', {
              params: { query: { ...refillQueryOf(source), lotNo } },
              signal,
            }),
          ),
        );
        return items[0] ?? null;
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },
  });
};

export const useSaveLotOqc = (onSaved: (result: LotOqcInspectionResult) => void) => {
  const { client } = useApiClient();
  const pending = useRef<{ signature: string; key: string; body: LotOqcInspectionCreate } | null>(
    null,
  );

  const mutation = useMutation<
    LotOqcInspectionResult,
    unknown,
    { body: LotOqcInspectionCreate; workerNo: string }
  >({
    mutationFn: ({ body, workerNo }) => {
      const signature = JSON.stringify(body, (field, value: unknown) =>
        TIME_FIELDS.has(field) ? undefined : value,
      );
      if (pending.current?.signature !== signature) {
        pending.current = { signature, key: createIdempotencyKey(), body };
      }
      const { key, body: sent } = pending.current;
      return runRequest(() =>
        client.POST('/quality/lot-oqc-inspections', {
          params: { header: { 'Idempotency-Key': key, 'X-Worker-No': workerNo } },
          body: sent,
        }),
      );
    },
    onSuccess: (result) => {
      pending.current = null;
      onSaved(result);
    },
  });

  const error: ApiError | null = mutation.error === null ? null : toApiError(mutation.error);

  return {
    save: (body: LotOqcInspectionCreate, workerNo: string) => {
      mutation.mutate({ body, workerNo });
    },
    isSaving: mutation.isPending,
    error,
    clearError: mutation.reset,
    reset: () => {
      pending.current = null;
      mutation.reset();
    },
  };
};

export const useCancelLotOqc = ({
  onCancelled,
  onFailed,
}: {
  onCancelled: (result: LotOqcCancelResult) => void;
  onFailed: (error: ApiError) => void;
}) => {
  const { client } = useApiClient();
  const pending = useRef<{ inspectionResultId: number; key: string } | null>(null);

  const mutation = useMutation<
    LotOqcCancelResult,
    unknown,
    { inspectionResultId: number; workerNo: string }
  >({
    mutationFn: ({ inspectionResultId, workerNo }) => {
      if (pending.current?.inspectionResultId !== inspectionResultId) {
        pending.current = { inspectionResultId, key: createIdempotencyKey() };
      }
      const { key } = pending.current;
      return runRequest(() =>
        client.POST('/quality/lot-oqc-inspections/{inspectionResultId}:cancel', {
          params: {
            path: { inspectionResultId },
            header: { 'Idempotency-Key': key, 'X-Worker-No': workerNo },
          },
        }),
      );
    },
    onSuccess: onCancelled,
    onError: (error) => {
      onFailed(toApiError(error));
    },
  });

  return {
    cancel: (inspectionResultId: number, workerNo: string) => {
      mutation.mutate({ inspectionResultId, workerNo });
    },
    isCancelling: mutation.isPending,
    error: mutation.error === null ? null : toApiError(mutation.error),
    reset: () => {
      pending.current = null;
      mutation.reset();
    },
  };
};
