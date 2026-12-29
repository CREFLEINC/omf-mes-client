import type { ApiClient, components } from '@omf-mes/api-client';

type WorkOrder = components['schemas']['WorkOrder'];
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import {
  toExistingRequestView,
  toShortageLineView,
  toWorkOrderView,
  type ExistingRequestListResult,
  type ShortageLineView,
  type WorkOrderListResult,
} from './types';

type Client = ApiClient['client'];

export const WORK_ORDER_SEARCH_SIZE = 50;

export const materialIssueRequestKeys = {
  all: ['material-issue-request'] as const,
  workOrders: ['material-issue-request', 'work-orders'] as const,
  shortage: (workOrderId: number) => ['material-issue-request', 'shortage', workOrderId] as const,
  existingAll: ['material-issue-request', 'existing'] as const,
  existing: (workOrderId: number) => ['material-issue-request', 'existing', workOrderId] as const,
  freeStockAll: ['material-issue-request', 'free-stock'] as const,
  workOrder: (workOrderId: number) =>
    ['material-issue-request', 'work-order', workOrderId] as const,
  item: (itemId: number) => ['material-issue-request', 'item', itemId] as const,
};

export const useWorkOrderDetail = (workOrderId: number | null): UseQueryResult<WorkOrder> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialIssueRequestKeys.workOrder(workOrderId ?? 0),
    enabled: workOrderId !== null,
    retry: false,
    queryFn: async ({ signal }) =>
      await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId: workOrderId ?? 0 } },
          signal,
        }),
      ),
  });
};

export interface FreeStock {
  free: Map<string, number>;
  returnPending: { warehouseId: number; itemId: number; returnPendingQty: number }[];
}

export const useFreeStock = (
  warehouseIds: readonly number[],
  itemIds: readonly number[],
): UseQueryResult<FreeStock> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['material-issue-request', 'free-stock', [...warehouseIds], [...itemIds]] as const,
    enabled: warehouseIds.length > 0 && itemIds.length > 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const stock = await runRequest(() =>
        client.GET('/logistics/material-issue-requests/free-stock', {
          params: { query: { warehouseIds: [...warehouseIds], itemIds: [...itemIds] } },
          signal,
        }),
      );
      return {
        free: new Map(
          stock.items.map((row) => [
            `${String(row.warehouseId)}:${String(row.itemId)}`,
            row.freeQty,
          ]),
        ),
        returnPending: stock.returnPending ?? [],
      };
    },
  });
};

export const useItemBaseUom = (itemId: number | null): UseQueryResult<number | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialIssueRequestKeys.item(itemId ?? 0),
    enabled: itemId !== null,
    retry: false,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/items/{itemId}', { params: { path: { itemId: itemId ?? 0 } }, signal }),
      );
      return data.item.baseUomId ?? null;
    },
  });
};

const REQUESTABLE_STATUSES = 'PLANNED,CONFIRMED,RELEASED,IN_PROGRESS,SUSPENDED';

export const fetchWorkOrderPage = async (
  client: Client,
  q: string,
  page: number,
  size: number = WORK_ORDER_SEARCH_SIZE,
): Promise<WorkOrderListResult> => {
  const data = await runRequest(() =>
    client.GET('/production/work-orders', {
      params: {
        query: {
          ...(q === '' ? {} : { q }),
          statusCode: REQUESTABLE_STATUSES,
          withProgress: false,
          page,
          size,
        },
      },
    }),
  );

  return {
    items: data.items.map(toWorkOrderView),
    page: data.page,
  };
};

export const useShortage = (
  workOrderId: number | null,
  enabled: boolean,
): UseQueryResult<ShortageLineView[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialIssueRequestKeys.shortage(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: ({ signal }) => {
      if (workOrderId === null) {
        throw new Error('W/O 를 고르기 전에는 소요량을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/logistics/material-issue-requests/shortage', {
          params: { query: { workOrderId } },
          signal,
        }),
      ).then((data) => data.items.map(toShortageLineView));
    },
  });
};

export const useExistingRequests = (
  workOrderId: number | null,
): UseQueryResult<ExistingRequestListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialIssueRequestKeys.existing(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: ({ signal }) => {
      if (workOrderId === null) {
        throw new Error('W/O 를 고르기 전에는 기존 요청을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/logistics/material-issue-requests', {
          params: { query: { workOrderId } },
          signal,
        }),
      ).then((data) => ({
        items: data.items.map(toExistingRequestView),
        total: data.page.total,
      }));
    },
  });
};
