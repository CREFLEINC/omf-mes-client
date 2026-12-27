import { getItem, type ApiClient } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest, runRequestWithResponse } from '../../patterns/request';
import type { ShipmentFilterQuery } from './filters';
import type { PeriodQuery } from './period';
import type { SortQuery } from './sort';
import { toShipmentRequestView, type ShipmentScheduleListResult } from './types';

type Client = ApiClient['client'];

export type ShipmentScheduleListQuery = PeriodQuery &
  ShipmentFilterQuery &
  SortQuery & {
    page?: number;
    size?: number;
  };

export const shipmentScheduleKeys = {
  all: ['shipment-schedule'] as const,
  list: (query: ShipmentScheduleListQuery | null) => ['shipment-schedule', 'list', query] as const,
  detail: (shipmentRequestId: number | null) =>
    ['shipment-schedule', 'detail', shipmentRequestId] as const,
};

const shipmentRequestDetailPath = (
  shipmentRequestId: number,
): '/logistics/shipment-requests/{shipmentRequestId}' =>
  '/logistics/shipment-requests/{shipmentRequestId}';

const fetchShipmentSchedule = async (
  client: Client,
  query: ShipmentScheduleListQuery,
  signal?: AbortSignal,
): Promise<ShipmentScheduleListResult> => {
  const data = await runRequest(() =>
    client.GET('/logistics/shipment-requests', { params: { query }, signal }),
  );

  return {
    items: data.items.map(toShipmentRequestView),
    page: data.page,
    erpSendStatusCounts: data.erpSendStatusCounts ?? {},
  };
};

export const useShipmentScheduleList = (
  query: ShipmentScheduleListQuery | null,
): UseQueryResult<ShipmentScheduleListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: shipmentScheduleKeys.list(query),
    enabled: query !== null,
    queryFn: async ({ signal }) => {
      if (query === null) {
        throw new Error('출하일 시작 없이는 목록을 조회하지 않습니다.');
      }

      return fetchShipmentSchedule(client, query, signal);
    },
  });
};

export const useShipmentRequestDetail = (shipmentRequestId: number | null) => {
  const { client, etags } = useApiClient();
  return useQuery({
    queryKey: shipmentScheduleKeys.detail(shipmentRequestId),
    enabled: shipmentRequestId !== null,
    queryFn: async ({ signal }) => {
      if (shipmentRequestId === null) throw new Error('선택한 출하작업지시가 없습니다.');
      const { data, response } = await runRequestWithResponse(() =>
        client.GET('/logistics/shipment-requests/{shipmentRequestId}', {
          params: { path: { shipmentRequestId } },
          signal,
        }),
      );
      const etag = response.headers.get('ETag');
      if (etag !== null) etags.capture(shipmentRequestDetailPath(shipmentRequestId), etag);
      return data;
    },
  });
};

export interface ItemCodeName {
  code: string;
  name: string;
}

export const useItemLabels = (
  itemIds: readonly number[],
): ((itemId: number) => ItemCodeName | null) => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(itemIds)];

  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: ['shipment-schedule', 'item', itemId] as const,
      queryFn: async () => {
        const data = await runRequest(() => getItem(client, itemId));
        return { code: data.item.itemCode, name: data.item.itemName };
      },
    })),
  });

  const labels = new Map<number, ItemCodeName>();
  uniqueIds.forEach((itemId, index) => {
    const label = results[index]?.data;
    if (label !== undefined) labels.set(itemId, label);
  });

  return (itemId) => labels.get(itemId) ?? null;
};
