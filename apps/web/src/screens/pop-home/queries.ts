import type { ApiClient, components, paths } from '@omf-mes/api-client';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
type Client = ApiClient['client'];
type WorkOrder = components['schemas']['WorkOrder'];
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
      const [inProgress, waiting, done] = await Promise.all([
        listOf(client, equipmentId, 'IN_PROGRESS'),
        listOf(client, equipmentId, 'RELEASED'),
        listOf(client, equipmentId, FINISHED),
      ]);
      return {
        inProgress: inProgress.page.total,
        waiting: waiting.page.total,
        done: done.page.total,
        next: waiting.items[0] ?? null,
      };
    },
  });
};

export const useHomeWorkOrders = (
  equipmentId: number | null,
  statusCode: HomeStatusCode,
  page: number,
  size: number,
  enabled: boolean,
): UseQueryResult<WorkOrderListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['pop-home', 'work-orders', equipmentId, statusCode, page, size],
    enabled,
    refetchInterval: HOME_STATUS_INTERVAL_MS,
    placeholderData: keepPreviousData,
    queryFn: () => listOf(client, equipmentId, statusCode, page, size, true),
  });
};
