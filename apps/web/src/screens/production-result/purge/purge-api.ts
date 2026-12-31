import { createIdempotencyKey, type components } from '@omf-mes/api-client';

import { masterName } from '../../../patterns/master-name';
import { purgeListKey } from '../../../patterns/pop-purge-list';
import { useApiClient } from '../../../patterns/api-context';
import { fetchCodeValueList } from '../../../patterns/code-value-list';
import { runRequest, toApiError } from '../../../patterns/request';
import { toOffsetDateTime } from '../../downtime-register/post-request';
import { isOutcomeUnknown } from '../../pop-scan-issue/model';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

export type PurgeCreate = components['schemas']['MaterialPurgeCreate'];
export type PurgeRow = components['schemas']['MaterialPurge'];

export const PURGE_REASON_GROUP_CODE = 'PURGE_REASON';

export const purgeKeys = {
  all: ['production-purge'] as const,
  list: purgeListKey,
  reasons: ['production-purge', 'reasons'] as const,
  lots: (workOrderId: number) => ['production-purge', 'issued-lots', workOrderId] as const,
};

export const usePurgeLots = (workOrderId: number) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: purgeKeys.lots(workOrderId),
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/issued-lots', {
          params: { path: { workOrderId } },
          signal,
        }),
      );
      return data.items;
    },
  });
};

export interface PurgeReason {
  code: string;
  name: string;
}

export const usePurgeReasons = () => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: purgeKeys.reasons,
    queryFn: async (context): Promise<PurgeReason[]> => {
      const data = await fetchCodeValueList(context, client, {
        codeGroupCode: PURGE_REASON_GROUP_CODE,
      });
      return data.items.map((item) => ({ code: item.code, name: masterName(item, item.codeName) }));
    },
  });
};

const availableByError = new WeakMap<object, number>();

const rememberAvailable = (error: unknown, raw: unknown): void => {
  if (typeof error !== 'object' || error === null) return;
  if (typeof raw !== 'object' || raw === null) return;
  const meta = (raw as { meta?: unknown }).meta;
  if (typeof meta !== 'object' || meta === null) return;
  const qty = (meta as { availableQty?: unknown }).availableQty;
  if (typeof qty === 'number') availableByError.set(error, qty);
};

export const purgeAvailableOf = (error: unknown): number | null =>
  typeof error === 'object' && error !== null ? (availableByError.get(error) ?? null) : null;

export const useCreatePurge = (workerNo: string | null) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const attempt = useRef<{ signature: string; key: string; body: PurgeCreate } | null>(null);

  const mutation = useMutation({
    mutationFn: async (input: Omit<PurgeCreate, 'occurredAt'>) => {
      if (workerNo === null) throw new Error('사번이 없으면 퍼지를 보내지 않습니다.');
      const signature = JSON.stringify(input);
      if (attempt.current?.signature !== signature) {
        attempt.current = {
          signature,
          key: createIdempotencyKey(),
          body: { ...input, occurredAt: toOffsetDateTime(new Date()) },
        };
      }
      const { key, body } = attempt.current;
      let raw: unknown;
      try {
        return await runRequest(async () => {
          const result = await client.POST('/production/purges', {
            params: { header: { 'Idempotency-Key': key, 'X-Worker-No': workerNo } },
            body,
          });
          raw = result.error;
          return result;
        });
      } catch (error) {
        rememberAvailable(error, raw);
        throw error;
      }
    },
    onError: (error) => {
      if (!isOutcomeUnknown(toApiError(error))) attempt.current = null;
    },
    onSuccess: () => {
      attempt.current = null;
      void queryClient.invalidateQueries({ queryKey: purgeKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['pop-work-steps'] });
    },
  });

  return {
    ...mutation,
    dropAttempt: () => {
      attempt.current = null;
    },
  };
};

export const useCancelPurge = (workerNo: string | null) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (purgeId: number) => {
      if (workerNo === null) throw new Error('사번이 없으면 퍼지 취소를 보내지 않습니다.');
      return runRequest(() =>
        client.POST('/production/purges/{purgeId}:cancel', {
          params: {
            path: { purgeId },
            header: { 'Idempotency-Key': createIdempotencyKey(), 'X-Worker-No': workerNo },
          },
        }),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: purgeKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['pop-work-steps'] });
    },
  });
};
