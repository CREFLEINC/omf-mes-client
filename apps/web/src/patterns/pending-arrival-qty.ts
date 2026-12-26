import type { components } from '@omf-mes/api-client';

import type { useApiClient } from './api-context';
import { fetchAllPages } from './fetch-all-pages';
import { runRequest } from './request';

type Client = ReturnType<typeof useApiClient>['client'];
type MaterialRequest = components['schemas']['MaterialIssueRequest'];

export interface ArrivalWarehouse {
  plantId: number;
  warehouseId: number;
}

const notIssued = (row: { requestedQty: number; issuedQty: number }): number =>
  Math.max(row.requestedQty - row.issuedQty, 0);

const sum = (values: readonly number[]): number => values.reduce((total, each) => total + each, 0);

const fetchNotIssuedQty = async (
  client: Client,
  request: MaterialRequest,
  itemId: number,
): Promise<number> => {
  const { materialIssueRequestId, lineCount, qtySummary } = request;

  if (lineCount === 1 && qtySummary) return notIssued(qtySummary);

  const { lines } = await runRequest(() =>
    client.GET('/logistics/material-issue-requests/{materialIssueRequestId}', {
      params: { path: { materialIssueRequestId } },
    }),
  );

  return sum(lines.filter((line) => line.itemId === itemId).map(notIssued));
};

const fetchItemNotIssuedQty = async (
  client: Client,
  destinationWarehouseId: number,
  itemId: number,
): Promise<number> => {
  const { items } = await fetchAllPages((page, size) =>
    runRequest(() =>
      client.GET('/logistics/material-issue-requests', {
        params: {
          query: {
            requestTypeCode: 'REPLENISHMENT',
            replenishmentStatus: ['DISPATCHED', 'IN_PROGRESS'],
            destinationWarehouseId,
            itemId,
            page,
            size,
          },
        },
      }),
    ),
  );

  return sum(await Promise.all(items.map((request) => fetchNotIssuedQty(client, request, itemId))));
};

const fetchOnTheWayLines = async (
  client: Client,
  { plantId, warehouseId }: ArrivalWarehouse,
  receiptState: 'WAITING' | 'PARTIAL',
) => {
  const { items } = await fetchAllPages((page, size) =>
    runRequest(() =>
      client.GET('/logistics/replenishment-requests/arrivals', {
        params: {
          query: { plantId, productionWarehouseId: warehouseId, receiptState, page, size },
        },
      }),
    ),
  );

  return items.flatMap((arrival) => arrival.lines);
};

export const fetchPendingArrivalQty = async (
  client: Client,
  warehouse: ArrivalWarehouse,
  itemIds: readonly number[],
): Promise<Map<number, number>> => {
  const unique = [...new Set(itemIds)];
  const [waiting, partial, notIssuedQty] = await Promise.all([
    fetchOnTheWayLines(client, warehouse, 'WAITING'),
    fetchOnTheWayLines(client, warehouse, 'PARTIAL'),
    Promise.all(
      unique.map((itemId) => fetchItemNotIssuedQty(client, warehouse.warehouseId, itemId)),
    ),
  ]);
  const onTheWay = [...waiting, ...partial];

  return new Map(
    unique
      .map((itemId, index) => {
        const lines = onTheWay.filter((line) => line.itemId === itemId);
        const arriving = sum(lines.map((line) => line.remainingQty ?? line.issueQty));

        return [itemId, (notIssuedQty[index] ?? 0) + arriving] as const;
      })
      .filter(([, qty]) => qty > 0),
  );
};
