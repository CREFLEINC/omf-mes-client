import type { ApiClient, ApiError, components } from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest, toApiError } from '../../patterns/request';
import { toMoldView, type MoldListResult } from './types';

type Client = ApiClient['client'];
type MaintenanceOrderCreate = components['schemas']['MaintenanceOrderCreate'];

export interface MoldListQuery {
  plantId?: number;
  pmDueOnly?: boolean;
  withOpenMaintenanceOrder?: boolean;
  guaranteedShotCountMissing?: boolean;
  sort?: 'SHOT_USAGE_DESC' | 'NEXT_PM_ASC' | 'CODE';
  page?: number;
  size?: number;
}

export const toolPmKeys = {
  all: ['tool-pm-order'] as const,
  molds: (query: MoldListQuery) => ['tool-pm-order', 'molds', query] as const,
};

const fetchMolds = async (
  client: Client,
  query: MoldListQuery,
  signal?: AbortSignal,
): Promise<MoldListResult> => {
  const data = await runRequest(() => client.GET('/mdm/molds', { params: { query }, signal }));

  return {
    items: data.items.map(toMoldView),
    page: data.page,
  };
};

export const useMoldList = (query: MoldListQuery): UseQueryResult<MoldListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: toolPmKeys.molds(query),
    queryFn: ({ signal }) => fetchMolds(client, query, signal),
  });
};

export type OrderOutcome =
  | { moldId: number; kind: 'ok'; maintenanceOrderId: number }
  | { moldId: number; kind: 'error'; error: ApiError };

export interface BulkOrderResult {
  create: (bodies: { moldId: number; body: MaintenanceOrderCreate }[]) => void;
  isSaving: boolean;
  outcomes: OrderOutcome[];
  reset: () => void;
}

export const useBulkOrderCreate = (): BulkOrderResult => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const [outcomes, setOutcomes] = useState<OrderOutcome[]>([]);

  const keys = useRef<Map<number, string>>(new Map());

  const mutation = useMutation({
    mutationFn: async (
      bodies: { moldId: number; body: MaintenanceOrderCreate }[],
    ): Promise<OrderOutcome[]> => {
      const results: OrderOutcome[] = [];

      for (const { moldId, body } of bodies) {
        const key = keys.current.get(moldId) ?? createIdempotencyKey();

        keys.current.set(moldId, key);

        try {
          const created = await runRequest(() =>
            client.POST('/maintenance/orders', {
              params: { header: { 'Idempotency-Key': key } },
              body,
            }),
          );

          keys.current.delete(moldId);
          results.push({ moldId, kind: 'ok', maintenanceOrderId: created.maintenanceOrderId });
        } catch (cause) {
          results.push({ moldId, kind: 'error', error: toApiError(cause) });
        }
      }

      return results;
    },
    onSuccess: (results) => {
      setOutcomes(results);
      void queryClient.invalidateQueries({ queryKey: toolPmKeys.all });
    },
  });

  return {
    create: (bodies) => {
      setOutcomes([]);
      mutation.mutate(bodies);
    },
    isSaving: mutation.isPending,
    outcomes,
    reset: () => {
      setOutcomes([]);
      mutation.reset();
    },
  };
};
