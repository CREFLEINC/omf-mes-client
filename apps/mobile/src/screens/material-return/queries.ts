import type { components } from '@omf-mes/api-client';
import { useMutation, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { isDividingLocation, useZones } from '../../patterns/locations';
import { runRequest } from '../../patterns/request';
import { useTerminalWarehouseScope } from '../../patterns/this-terminal';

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

export interface WaitingReturn {
  workOrder: ReturnWorkOrder;
  lots: ReturnWorkOrderLot[];
}

const WAITING_PAGE_SIZE = 100;

export const waitingReturnsKey = ['material-return', 'waiting'] as const;

export const useWaitingReturns = (warehouse: number | 'plant' | null | undefined) => {
  const { client } = useApiClient();
  const fromWarehouse = typeof warehouse === 'number' ? { issueWarehouseId: warehouse } : {};

  return useQuery({
    queryKey: [...waitingReturnsKey, warehouse ?? null],
    enabled: warehouse !== null && warehouse !== undefined,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    queryFn: async (): Promise<WaitingReturn[]> => {
      const workOrders: ReturnWorkOrder[] = [];

      for (let page = 1; ; page += 1) {
        const data = await runRequest(() =>
          client.GET('/production/material-returns/work-orders', {
            params: {
              query: { scope: 'fieldReturn', ...fromWarehouse, page, size: WAITING_PAGE_SIZE },
            },
          }),
        );
        workOrders.push(...data.items);
        if (data.items.length === 0 || workOrders.length >= data.page.total) break;
      }

      const waiting = await Promise.all(
        workOrders.map(async (workOrder) => {
          const data = await runRequest(() =>
            client.GET('/production/material-returns/work-orders/{workOrderId}/lots', {
              params: {
                path: { workOrderId: workOrder.workOrderId },
                query: { scope: 'fieldReturn', ...fromWarehouse },
              },
            }),
          );

          return { workOrder, lots: data.items.filter((lot) => lot.fieldReturnPendingQty > 0) };
        }),
      );

      return waiting.filter((each) => each.lots.length > 0);
    },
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

export const useLocationStep = (
  issueWarehouseId: number | null,
): { needed: boolean; deciding: boolean } => {
  const own = useTerminalWarehouseScope();
  const issueZones = useZones(issueWarehouseId);
  const ownZones = useZones(issueWarehouseId !== null && typeof own === 'number' ? own : null);
  const undivided = (zones: typeof issueZones): boolean =>
    zones.data !== undefined && !zones.data.some(isDividingLocation);

  return {
    needed: !(undivided(issueZones) && (own === 'plant' || undivided(ownZones))),
    deciding: issueZones.isFetching || ownZones.isFetching,
  };
};
