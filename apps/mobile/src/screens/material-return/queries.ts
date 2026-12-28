import type { components } from '@omf-mes/api-client';
import { useMutation, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { locationNameOrCode } from '../../patterns/location-label';
import { isDividingLocation, useZones } from '../../patterns/locations';
import { runRequest } from '../../patterns/request';
import { useTerminalWarehouseScope } from '../../patterns/this-terminal';

export type MaterialReturnLotLookup = components['schemas']['MaterialReturnLotLookup'];
export type MaterialReturnReceive = components['schemas']['MaterialReturnReceive'];
export type MaterialReturn = components['schemas']['MaterialReturn'];
export type ReturnWorkOrder = components['schemas']['MaterialReturnWorkOrder'];
export type ReturnWorkOrderLot = components['schemas']['MaterialReturnWorkOrderLot'];
export type ScannedLocation = components['schemas']['MaterialReturnLocationLookup'] & {
  placeName: string;
};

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
    mutationFn: async (locationCode: string): Promise<ScannedLocation> => {
      const [found, masters] = await Promise.all([
        runRequest(() =>
          client.GET('/production/material-returns/location-lookup', {
            params: { query: { locationCode } },
          }),
        ),
        runRequest(() =>
          client.GET('/mdm/locations', { params: { query: { locationCode } } }),
        ).catch(() => null),
      ]);
      const master = masters?.items.find((each) => each.locationId === found.locationId);

      return { ...found, placeName: locationNameOrCode(master ?? found) };
    },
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
    queryFn: async ({ signal }): Promise<WaitingReturn[]> => {
      const waiting: WaitingReturn[] = [];

      for (let page = 1, read = 0; ; page += 1) {
        const data = await runRequest(() =>
          client.GET('/production/material-returns/work-orders', {
            params: {
              query: {
                scope: 'fieldReturn',
                ...fromWarehouse,
                withLots: true,
                page,
                size: WAITING_PAGE_SIZE,
              },
            },
            signal,
          }),
        );
        for (const { lots, ...workOrder } of data.items) {
          const pending = (lots ?? []).filter((lot) => lot.fieldReturnPendingQty > 0);
          if (pending.length > 0) waiting.push({ workOrder, lots: pending });
        }
        read += data.items.length;
        if (data.items.length === 0 || read >= data.page.total) return waiting;
      }
    },
  });
};

export const useReturnWorkOrders = (query: string) => {
  const { client } = useApiClient();
  const q = query.trim();

  return useQuery({
    queryKey: ['material-return', 'work-orders', q],
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/production/material-returns/work-orders', {
          params: { query: { ...(q === '' ? {} : { q }), page: 1, size: 50 } },
          signal,
        }),
      ),
  });
};

export const useReturnWorkOrderLots = (workOrderId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['material-return', 'work-orders', workOrderId, 'lots'],
    enabled: workOrderId !== null,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/production/material-returns/work-orders/{workOrderId}/lots', {
          params: { path: { workOrderId: workOrderId ?? 0 } },
          signal,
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
