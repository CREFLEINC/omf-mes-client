import type { InboundLotDetail } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { currentDeviceToken } from '../../patterns/device-token';
import { readTerminalIdFromToken } from '../../patterns/token-claims';
import { findLot } from '../../patterns/lots';
import { runRequest } from '../../patterns/request';
import type { LocationCheck, PendingLot, PendingLotLookup, WarehouseFacts } from './direct';
import type { PutawayTask } from './putaway';

const PENDING = 'PENDING';
const PUTAWAY_REFRESH_MS = 5_000;

export const putawayKeys = {
  tasks: (workerId: number | null) => ['putaway-tasks', workerId] as const,
  task: (putawayTaskId: number | null) => ['putaway-task', putawayTaskId] as const,
  lotNo: (lotId: number | null) => ['putaway-lot-no', lotId] as const,
  pendingLots: (workerId: number | null) => ['putaway-pending-lots', workerId] as const,
  inboundLots: ['putaway-inbound-lot'] as const,
  inboundLot: (inboundLotId: number) => ['putaway-inbound-lot', inboundLotId] as const,
};

export interface TerminalWarehouse {
  warehouseId: number;
  warehouseName: string;
}

export const useTerminalWarehouse = (): TerminalWarehouse | null | undefined => {
  const { client } = useApiClient();
  const token = currentDeviceToken();
  const terminalId = token === null ? null : readTerminalIdFromToken(token);
  const query = useQuery({
    queryKey: ['putaway-terminal', terminalId] as const,
    enabled: terminalId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}', {
          params: { path: { terminalId: terminalId ?? 0 } },
        }),
      ),
  });

  if (query.data === undefined || query.isError) return undefined;
  const { warehouseId, warehouseName } = query.data;

  return warehouseId === undefined || warehouseId === null || !warehouseName
    ? null
    : { warehouseId, warehouseName };
};

export const useWarehouseFacts = (): ((warehouseId: number) => WarehouseFacts | undefined) => {
  const { client } = useApiClient();
  const warehouses = useQuery({
    queryKey: ['putaway-warehouses'] as const,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { size: 200 } } }),
      );

      return new Map(
        data.items.map((warehouse) => [
          warehouse.warehouseId,
          {
            code: warehouse.warehouseCode,
            typeCode: warehouse.warehouseTypeCode,
            isDefect: warehouse.isDefect,
          } satisfies WarehouseFacts,
        ]),
      );
    },
  });

  return (warehouseId) => warehouses.data?.get(warehouseId);
};

export const useInboundLotDetails = (
  ids: readonly number[],
): ((inboundLotId: number) => InboundLotDetail | undefined) => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: ids.map((inboundLotId) => ({
      queryKey: putawayKeys.inboundLot(inboundLotId),
      refetchOnWindowFocus: 'always',
      queryFn: () =>
        runRequest(() =>
          client.GET('/logistics/inbound-lots/{inboundLotId}', {
            params: { path: { inboundLotId } },
          }),
        ),
    })),
  });

  return (inboundLotId) => results[ids.indexOf(inboundLotId)]?.data;
};

export const usePutawayTasks = (workerId: number | null): UseQueryResult<PutawayTask[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: putawayKeys.tasks(workerId),
    refetchInterval: PUTAWAY_REFRESH_MS,
    refetchOnWindowFocus: 'always',
    enabled: workerId !== null,
    queryFn: async () => {
      if (workerId === null) {
        throw new Error('작업자를 확인하기 전에는 요청을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/logistics/putaway-tasks', {
          params: { query: { statusCode: PENDING, size: 100 } },
        }),
      );

      return data.items;
    },
  });
};

export const usePutawayTask = (putawayTaskId: number | null): UseQueryResult<PutawayTask> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: putawayKeys.task(putawayTaskId),
    enabled: putawayTaskId !== null,
    queryFn: async () => {
      if (putawayTaskId === null) {
        throw new Error('요청을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/logistics/putaway-tasks/{putawayTaskId}', {
          params: { path: { putawayTaskId } },
        }),
      );
    },
  });
};

export const useTaskLotNo = (lotId: number | null): UseQueryResult<string> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: putawayKeys.lotNo(lotId),
    enabled: lotId !== null,
    queryFn: async () => {
      if (lotId === null) {
        throw new Error('요청을 고르기 전에는 LOT 을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } }),
      );

      return data.lot.lotNo;
    },
  });
};

export interface LotTasks {
  lotNo: string | null;
  tasks: PutawayTask[];
}

export const useFindTasksByLot = (): ((code: string) => Promise<LotTasks>) => {
  const { client } = useApiClient();

  return useCallback(
    async (code: string) => {
      const lot = await findLot(client, code);
      if (lot === null) {
        return { lotNo: null, tasks: [] };
      }

      const data = await runRequest(() =>
        client.GET('/logistics/putaway-tasks', {
          params: { query: { statusCode: PENDING, lotId: lot.lotId, size: 100 } },
        }),
      );

      return { lotNo: lot.lotNo, tasks: data.items };
    },
    [client],
  );
};

export interface PendingLots {
  items: PendingLot[];
  total: number;
}

const PENDING_PAGE_SIZE = 100;

export const usePendingLots = (workerId: number | null): UseQueryResult<PendingLots> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: putawayKeys.pendingLots(workerId),
    refetchInterval: PUTAWAY_REFRESH_MS,
    refetchOnWindowFocus: 'always',
    enabled: workerId !== null,
    queryFn: async () => {
      if (workerId === null) {
        throw new Error('작업자를 확인하기 전에는 적치 대기 LOT 을 조회하지 않습니다.');
      }

      const items: PendingLot[] = [];

      for (let page = 1; ; page += 1) {
        const data = await runRequest(() =>
          client.GET('/logistics/putaway-pending-lots', {
            params: { query: { page, size: PENDING_PAGE_SIZE } },
          }),
        );

        items.push(...data.items);

        if (data.items.length === 0 || items.length >= data.page.total) {
          return { items, total: data.page.total };
        }
      }
    },
  });
};

export const useLookupPendingLot = (): ((lotNo: string) => Promise<PendingLotLookup>) => {
  const { client } = useApiClient();

  return useCallback(
    (lotNo: string) =>
      runRequest(() =>
        client.GET('/logistics/putaway-pending-lots:lookup', { params: { query: { lotNo } } }),
      ),
    [client],
  );
};

export const useCheckLocation = (): ((
  lotId: number,
  locationCode: string,
) => Promise<LocationCheck>) => {
  const { client } = useApiClient();

  return useCallback(
    (lotId: number, locationCode: string) =>
      runRequest(() =>
        client.GET('/logistics/putaway-pending-lots/{lotId}/location-check', {
          params: { path: { lotId }, query: { locationCode } },
        }),
      ),
    [client],
  );
};
