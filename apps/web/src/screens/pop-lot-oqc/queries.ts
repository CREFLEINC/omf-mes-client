import { createIdempotencyKey, type ApiError } from '@omf-mes/api-client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest, toApiError } from '../../patterns/request';
import type { LotOqcInspectionCreate, LotOqcInspectionResult, LotOqcLookup } from './model';

const HTTP_NOT_FOUND = 404;

const TIME_FIELDS: ReadonlySet<string> = new Set(['inspectedAt', 'measuredAt']);

export const lotOqcKeys = {
  lookup: (lotNo: string) => ['pop-lot-oqc', 'lookup', lotNo] as const,
};

export const isNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);
  return apiError.kind === 'http' && apiError.status === HTTP_NOT_FOUND;
};

export const useLotOqcLookup = (lotNo: string | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lotOqcKeys.lookup(lotNo ?? ''),
    enabled: lotNo !== null,
    retry: false,
    staleTime: 0,
    queryFn: (): Promise<LotOqcLookup | null> =>
      runRequest(() =>
        client.GET('/quality/lot-oqc-inspections:lookup', {
          params: { query: { lotNo: lotNo ?? '' } },
        }),
      ).catch((error: unknown) => {
        if (isNotFound(error)) return null;
        throw error;
      }),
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
    reset: () => {
      pending.current = null;
      mutation.reset();
    },
  };
};
