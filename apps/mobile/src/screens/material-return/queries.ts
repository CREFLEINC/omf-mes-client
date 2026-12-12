import type { components } from '@omf-mes/api-client';
import { useMutation, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

export type MaterialReturnLotLookup = components['schemas']['MaterialReturnLotLookup'];
export type MaterialReturnReceive = components['schemas']['MaterialReturnReceive'];
export type MaterialReturn = components['schemas']['MaterialReturn'];
export type ReturnWorkOrder = components['schemas']['MaterialReturnWorkOrder'];
export type ReturnWorkOrderLot = components['schemas']['MaterialReturnWorkOrderLot'];
export type ScannedLocation = components['schemas']['MaterialReturnLocationLookup'];

export const RETURN_PATH = '/production/material-returns';

export const useReturnLookup = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: (lotNo: string): Promise<MaterialReturnLotLookup> =>
      runRequest(() =>
        client.GET('/production/material-returns/lot-lookup', { params: { query: { lotNo } } }),
      ),
  });
};

export const useLocationLookup = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: (locationCode: string): Promise<ScannedLocation> =>
      runRequest(() =>
        client.GET('/production/material-returns/location-lookup', {
          params: { query: { locationCode } },
        }),
      ),
  });
};

export interface SendVariables {
  body: MaterialReturnReceive;
  idempotencyKey: string;
  workerNo: string;
}

export const useSendReturn = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: ({ body, idempotencyKey, workerNo }: SendVariables): Promise<MaterialReturn> =>
      runRequest(() =>
        client.POST('/production/material-returns', {
          params: { header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo } },
          body,
        }),
      ),
  });
};

export const useReturnWorkOrders = (query: string) => {
  const { client } = useApiClient();
  const q = query.trim();

  return useQuery({
    queryKey: ['material-return', 'work-orders', q],
    queryFn: () =>
      runRequest(() =>
        client.GET('/production/material-returns/work-orders', {
          params: { query: { ...(q === '' ? {} : { q }), page: 1, size: 50 } },
        }),
      ),
  });
};

export const useReturnWorkOrderLots = (workOrderId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['material-return', 'work-orders', workOrderId, 'lots'],
    enabled: workOrderId !== null,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/production/material-returns/work-orders/{workOrderId}/lots', {
          params: { path: { workOrderId: workOrderId ?? 0 } },
        }),
      );

      return data.items;
    },
  });
};
