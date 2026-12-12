import { createIdempotencyKey, type components } from '@omf-mes/api-client';

import { masterName } from '../../../patterns/master-name';
import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

export type PurgeCreate = components['schemas']['MaterialPurgeCreate'];
export type PurgeRow = components['schemas']['MaterialPurge'];

export const PURGE_REASON_GROUP_CODE = 'PURGE_REASON';
const REASON_SIZE = 50;
const LIST_SIZE = 200;

export const purgeKeys = {
  all: ['production-purge'] as const,
  list: (workOrderId: number) => ['production-purge', 'list', workOrderId] as const,
  reasons: ['production-purge', 'reasons'] as const,
  lots: (workOrderId: number) => ['production-purge', 'issued-lots', workOrderId] as const,
};

export const usePurgeLots = (workOrderId: number) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: purgeKeys.lots(workOrderId),
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/issued-lots', {
          params: { path: { workOrderId } },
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
    queryFn: async (): Promise<PurgeReason[]> => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: PURGE_REASON_GROUP_CODE, size: REASON_SIZE } },
        }),
      );
      return data.items.map((item) => ({ code: item.code, name: masterName(item, item.codeName) }));
    },
  });
};

export const usePurgeList = (workOrderId: number) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: purgeKeys.list(workOrderId),
    retry: false,
    queryFn: async (): Promise<PurgeRow[]> => {
      const data = await runRequest(() =>
        client.GET('/production/purges', {
          params: { query: { workOrderId, size: LIST_SIZE } },
        }),
      );
      return data.items;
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
  const keyRef = useRef<{ signature: string | null; key: string } | null>(null);

  return useMutation({
    mutationFn: async (body: PurgeCreate) => {
      if (workerNo === null) throw new Error('사번이 없으면 퍼지를 보내지 않습니다.');
      const signature = JSON.stringify({ ...body, occurredAt: undefined });
      if (keyRef.current?.signature !== signature) {
        keyRef.current = { signature, key: createIdempotencyKey() };
      }
      const key = keyRef.current.key;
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
    onSuccess: () => {
      keyRef.current = null;
      void queryClient.invalidateQueries({ queryKey: purgeKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['pop-work-steps'] });
    },
  });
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
