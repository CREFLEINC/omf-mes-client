import type { ApiClient, components, MaterialStockPage, paths } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { PickingOrder } from './issue-requests';

type Client = ApiClient['client'];
export type WorkOrder = components['schemas']['WorkOrder'];
type StockSummary = components['schemas']['InventoryBalanceSummary'];
type WorkOrderListResponse = Omit<
  paths['/production/work-orders']['get']['responses']['200']['content']['application/json'],
  'items'
> & { items: WorkOrder[] };

export const HOME_STATUS_INTERVAL_MS = 60_000;

export interface HomeWorkStatus {
  inProgress: number;
  waiting: number;
  done: number;
  next: WorkOrder | null;
}

const FINISHED = 'COMPLETED,CLOSED';

const startOfToday = (): string => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
};

const startOfTomorrow = (): string => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString();
};

interface PlannedRange {
  plannedStartFrom?: string;
  plannedStartTo?: string;
}

export type HomeStatusCode = 'IN_PROGRESS' | 'RELEASED' | typeof FINISHED;

export const HOME_STATUS_CODES = {
  run: 'IN_PROGRESS',
  wait: 'RELEASED',
  done: FINISHED,
} as const satisfies Record<string, HomeStatusCode>;

const listOf = (
  client: Client,
  equipmentId: number | null,
  statusCode: HomeStatusCode,
  page = 1,
  size = 1,
  withProgress = false,
  range: PlannedRange = {},
): Promise<WorkOrderListResponse> =>
  runRequest(() =>
    client.GET('/production/work-orders', {
      params: {
        query: {
          ...(statusCode === FINISHED ? { updatedSince: startOfToday() } : { open: true }),
          statusCode,
          ...(equipmentId === null
            ? {}
            : { plannedEquipmentId: equipmentId, includeUnplannedEquipment: true }),
          ...range,
          sort: 'plannedStartAt,asc',
          page,
          size,
          ...(withProgress ? { withProgress: true } : {}),
        },
      },
    }),
  ) as Promise<WorkOrderListResponse>;

export const useHomeWorkStatus = (
  equipmentId: number | null,
  enabled: boolean,
): UseQueryResult<HomeWorkStatus> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['pop-home', 'work-status', equipmentId],
    enabled,
    refetchInterval: HOME_STATUS_INTERVAL_MS,
    queryFn: async () => {
      const [inProgress, waiting, done, waitingToday] = await Promise.all([
        listOf(client, equipmentId, 'IN_PROGRESS'),
        listOf(client, equipmentId, 'RELEASED'),
        listOf(client, equipmentId, FINISHED),
        listOf(client, equipmentId, 'RELEASED', 1, 1, false, {
          plannedStartFrom: startOfToday(),
          plannedStartTo: startOfTomorrow(),
        }),
      ]);
      return {
        inProgress: inProgress.page.total,
        waiting: waiting.page.total,
        done: done.page.total,
        next: waitingToday.items[0] ?? waiting.items[0] ?? null,
      };
    },
  });
};

export const useEarlierWorkOrderCount = (
  equipmentId: number | null,
  statusCode: HomeStatusCode,
  enabled: boolean,
): UseQueryResult<number> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['pop-home', 'earlier-count', equipmentId, statusCode],
    enabled,
    refetchInterval: HOME_STATUS_INTERVAL_MS,
    queryFn: async () =>
      statusCode === FINISHED
        ? 0
        : (
            await listOf(client, equipmentId, statusCode, 1, 1, false, {
              plannedStartTo: startOfToday(),
            })
          ).page.total,
  });
};

export const HOME_LIST_SIZE = 30;

export interface HomeWorkOrderList {
  items: WorkOrder[];
  total: number;
  isPending: boolean;
  isFetching: boolean;
  error: unknown;
}

export const useHomeWorkOrders = (
  equipmentId: number | null,
  statusCode: HomeStatusCode,
  pageCount: number,
  enabled: boolean,
): HomeWorkOrderList => {
  const { client } = useApiClient();

  return useQueries({
    queries: Array.from({ length: pageCount }, (_, index) => ({
      queryKey: ['pop-home', 'work-orders', equipmentId, statusCode, index + 1],
      enabled,
      refetchInterval: HOME_STATUS_INTERVAL_MS,
      queryFn: () => listOf(client, equipmentId, statusCode, index + 1, HOME_LIST_SIZE, true),
    })),
    combine: (results) => {
      const seen = new Map(
        results
          .flatMap((result) => result.data?.items ?? [])
          .map((order) => [order.workOrderId, order]),
      );

      return {
        items: [...seen.values()],
        total: Math.max(0, ...results.map((result) => result.data?.page.total ?? 0)),
        isPending: results.some((result) => result.isPending),
        isFetching: results.some((result) => result.isFetching),
        error: results.find((result) => result.isError)?.error ?? null,
      };
    },
  });
};

export const useWarehouseStockSummary = (
  warehouseId: number | null,
): UseQueryResult<StockSummary> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['pop-home', 'warehouse-stock', warehouseId],
    enabled: warehouseId !== null,
    refetchInterval: HOME_STATUS_INTERVAL_MS,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: {
            query: {
              groupBy: 'ITEM',
              warehouseId: warehouseId ?? 0,
              includeZero: false,
              page: 1,
              size: 1,
            },
          },
        }),
      );
      return data.summary;
    },
  });
};

export const useHeldItemCount = (warehouseId: number): UseQueryResult<number> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['pop-home', 'held-items', warehouseId],
    refetchInterval: HOME_STATUS_INTERVAL_MS,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: { query: { groupBy: 'ITEM', warehouseId, heldOnly: true, page: 1, size: 1 } },
        }),
      );
      return data.page.total;
    },
  });
};

export const useInTransitItemCount = (
  warehouseId: number,
  enabled: boolean,
): UseQueryResult<number> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['pop-home', 'in-transit-items', warehouseId],
    enabled,
    refetchInterval: HOME_STATUS_INTERVAL_MS,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: {
            query: {
              groupBy: 'ITEM',
              warehouseId,
              inventoryStatusCode: 'IN_TRANSIT',
              page: 1,
              size: 1,
            },
          },
        }),
      );
      return data.page.total;
    },
  });
};

export const useMaterialStockCounts = (
  plantId: number | null,
  warehouseId: number,
): UseQueryResult<MaterialStockPage['counts']> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['pop-home', 'material-counts', plantId, warehouseId],
    enabled: plantId !== null,
    refetchInterval: HOME_STATUS_INTERVAL_MS,
    queryFn: async () => {
      if (plantId === null) throw new Error('단말 공장을 알기 전에는 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/inventory/material-stocks', {
          params: { query: { plantId, warehouseId, page: 1, size: 1 } },
        }),
      );
      return data.counts;
    },
  });
};

const ISSUE_REQUEST_PAGE_SIZE = 100;

export const useIssueRequests = (warehouseId: number): UseQueryResult<PickingOrder[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['pop-home', 'issue-requests', warehouseId],
    refetchInterval: HOME_STATUS_INTERVAL_MS,
    queryFn: async () => {
      const orders: PickingOrder[] = [];
      let received = 0;

      for (let page = 1; ; page += 1) {
        const data = await runRequest(() =>
          client.GET('/logistics/picking-orders', {
            params: {
              query: { statusCode: 'REGISTERED', warehouseId, page, size: ISSUE_REQUEST_PAGE_SIZE },
            },
          }),
        );
        received += data.items.length;
        orders.push(
          ...data.items.filter((each) => each.sourceDocumentTypeCode === 'MATERIAL_ISSUE_REQUEST'),
        );
        if (data.items.length === 0 || received >= data.page.total) return orders;
      }
    },
  });
};
