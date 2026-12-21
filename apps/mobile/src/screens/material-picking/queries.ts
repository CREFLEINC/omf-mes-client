import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { locationShownName } from '../../patterns/location-label';
import { locationKeys } from '../../patterns/locations';
import { runRequest } from '../../patterns/request';
import { OPEN_ORDER_STATUS, type PickingLine, type PickingOrder } from './picking';

export const pickingKeys = {
  orders: () => ['picking-orders'] as const,
  order: (pickingOrderId: number | null) => ['picking-order', pickingOrderId] as const,
  stocks: () => ['picking-lot-stock'] as const,
  stock: (lotId: number | null, warehouseId: number | null, locationId: number | null) =>
    ['picking-lot-stock', lotId, warehouseId, locationId] as const,
  requested: (materialIssueRequestId: number | null) =>
    ['picking-requested-qty', materialIssueRequestId] as const,
};

export const MATERIAL_ISSUE_REQUEST = 'MATERIAL_ISSUE_REQUEST';

const PAGE_SIZE = 100;

export const usePickingOrders = (): UseQueryResult<PickingOrder[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: pickingKeys.orders(),
    queryFn: async () => {
      const orders: PickingOrder[] = [];
      let received = 0;

      for (let page = 1; ; page += 1) {
        const data = await runRequest(() =>
          client.GET('/logistics/picking-orders', {
            params: {
              query: { statusCode: OPEN_ORDER_STATUS, wholeLot: false, page, size: PAGE_SIZE },
            },
          }),
        );

        received += data.items.length;
        orders.push(
          ...data.items.filter((each) => each.sourceDocumentTypeCode === MATERIAL_ISSUE_REQUEST),
        );

        if (data.items.length === 0 || received >= data.page.total) {
          return orders;
        }
      }
    },
  });
};

export interface PickingOrderDetail {
  order: PickingOrder;
  lines: PickingLine[];
}

export const usePickingOrder = (
  pickingOrderId: number | null,
): UseQueryResult<PickingOrderDetail> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: pickingKeys.order(pickingOrderId),
    enabled: pickingOrderId !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async () => {
      if (pickingOrderId === null) {
        throw new Error('요청을 고르기 전에는 라인을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/logistics/picking-orders/{pickingOrderId}', {
          params: { path: { pickingOrderId } },
        }),
      );

      return { order: data.pickingOrder, lines: data.lines };
    },
  });
};

export const useLotStock = (
  lotId: number | null,
  place: { warehouseId: number; locationId?: number } | null = null,
): UseQueryResult<{ qty: number; locationId: number | null } | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: pickingKeys.stock(lotId, place?.warehouseId ?? null, place?.locationId ?? null),
    enabled: lotId !== null,
    staleTime: 0,
    retry: false,
    queryFn: async () => {
      if (lotId === null) {
        throw new Error('LOT 을 확인하기 전에는 재고를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: {
            query:
              place === null
                ? { lotId, groupBy: 'LOT', size: PAGE_SIZE }
                : {
                    lotId,
                    groupBy: 'LOCATION',
                    warehouseId: place.warehouseId,
                    size: PAGE_SIZE,
                  },
          },
        }),
      );

      if (data.page.total > data.items.length) throw new Error('Incomplete stock locations');
      const matching = data.items.filter(
        (balance) => balance.lotId === lotId && balance.onHandQty > 0,
      );
      const preferred = matching.filter((balance) => balance.locationId === place?.locationId);
      const rows = preferred.length > 0 ? preferred : matching;
      if (place !== null && new Set(rows.map((row) => row.locationId)).size > 1) {
        throw new Error('Ambiguous stock location');
      }

      return rows.length === 0
        ? null
        : {
            qty: rows.reduce((total, row) => total + row.onHandQty, 0),
            locationId: rows[0]?.locationId ?? null,
          };
    },
  });
};

export const useRequestedQtyByItem = (
  order: PickingOrder | null,
): ReadonlyMap<number, number> | null => {
  const { client } = useApiClient();
  const requestId =
    order !== null && order.sourceDocumentTypeCode === MATERIAL_ISSUE_REQUEST
      ? order.sourceDocumentId
      : null;

  const query = useQuery({
    queryKey: pickingKeys.requested(requestId),
    enabled: requestId !== null,
    retry: false,
    queryFn: async () => {
      if (requestId === null) {
        throw new Error('출고 요청을 알기 전에는 요청 수량을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/logistics/material-issue-requests/{materialIssueRequestId}', {
          params: { path: { materialIssueRequestId: requestId } },
        }),
      );
      const byItem = new Map<number, number>();

      for (const each of data.lines) {
        byItem.set(each.itemId, (byItem.get(each.itemId) ?? 0) + each.requestedQty);
      }

      return byItem;
    },
  });

  return query.data ?? null;
};

export const useLineLocationNames = (lines: PickingLine[]): ReadonlyMap<number, string> => {
  const { client } = useApiClient();
  const locationIds = [...new Set(lines.map((each) => each.locationId))];

  return useQueries({
    queries: locationIds.map((locationId) => ({
      queryKey: locationKeys.byId(locationId),
      queryFn: async () =>
        (
          await runRequest(() =>
            client.GET('/mdm/locations/{locationId}', { params: { path: { locationId } } }),
          )
        ).location,
    })),
    combine: (results) => {
      const names = new Map<number, string>();

      results.forEach((result, index) => {
        const locationId = locationIds[index];
        const shown = result.data === undefined ? '' : locationShownName(result.data);

        if (locationId !== undefined && shown !== '') {
          names.set(locationId, shown);
        }
      });

      return names;
    },
  });
};
