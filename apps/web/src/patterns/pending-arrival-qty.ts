import type { useApiClient } from './api-context';
import { runRequest } from './request';

type Client = ReturnType<typeof useApiClient>['client'];

export interface ArrivalWarehouse {
  plantId: number;
  warehouseId: number;
}

const ITEMS_PER_REQUEST = 200;

const inRequestSizedGroups = (itemIds: readonly number[]): number[][] =>
  Array.from({ length: Math.ceil(itemIds.length / ITEMS_PER_REQUEST) }, (_, index) =>
    itemIds.slice(index * ITEMS_PER_REQUEST, (index + 1) * ITEMS_PER_REQUEST),
  );

export interface PendingArrival {
  incomingQty: number;
  returnPendingQty: number;
}

export const fetchPendingArrivalQty = async (
  client: Client,
  { plantId, warehouseId }: ArrivalWarehouse,
  itemIds: readonly number[],
): Promise<Map<number, PendingArrival>> => {
  const groups = inRequestSizedGroups([...new Set(itemIds)]);
  const responses = await Promise.all(
    groups.map((group) =>
      runRequest(() =>
        client.GET('/logistics/replenishment-requests/incoming', {
          params: { query: { plantId, productionWarehouseId: warehouseId, itemIds: group } },
        }),
      ),
    ),
  );

  return new Map(
    responses
      .flatMap((response) => response.items)
      .map(({ itemId, incomingQty, returnPendingQty = 0 }) => ({
        itemId,
        incomingQty,
        returnPendingQty,
      }))
      .filter((row) => row.incomingQty > 0 || row.returnPendingQty > 0)
      .map(({ itemId, ...qty }) => [itemId, qty] as const),
  );
};
