import { getLot, readEveryPage, type ApiClient, type components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { useTerminalWarehouseId } from '../../patterns/this-terminal';
import type { StockTransfer, StockTransferLine } from './transfer';

export type Location = components['schemas']['Location'];
export type Warehouse = components['schemas']['Warehouse'];

const WAREHOUSE_SIZE = 200;

export const useWarehouses = (): UseQueryResult<Warehouse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['stock-transfer-warehouses'] as const,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { size: WAREHOUSE_SIZE } }, signal }),
      );

      return data.items.filter((warehouse) => warehouse.isActive);
    },
  });
};

export type InventoryBalance = components['schemas']['InventoryBalance'];

export const useLotBalances = (lotId: number | null): UseQueryResult<InventoryBalance[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['stock-transfer-balances', lotId] as const,
    enabled: lotId !== null,
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      if (lotId === null) {
        throw new Error('LOT 을 스캔하기 전에는 재고를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: { query: { lotId, groupBy: 'LOCATION', includeZero: false } },
          signal,
        }),
      );

      return data.items;
    },
  });
};

export interface UnfinishedTransfer {
  transfer: StockTransfer;
  lines: StockTransferLine[];
}

export const transferWithLot = (
  transfers: readonly UnfinishedTransfer[],
  lotId: number,
): UnfinishedTransfer | undefined =>
  transfers.find((each) => each.lines.some((line) => line.lotId === lotId));

export const useLotsById = (lotIds: readonly number[]): UseQueryResult<Map<number, LotSummary>> => {
  const { client } = useApiClient();
  const key = [...lotIds].sort((a, b) => a - b).join(',');

  return useQuery({
    queryKey: ['stock-transfer-lots', key] as const,
    enabled: lotIds.length > 0,
    queryFn: async () => {
      const details = await Promise.all(
        lotIds.map((lotId) => runRequest(() => getLot(client, lotId))),
      );

      return new Map(details.map((detail) => [detail.lot.lotId, detail.lot]));
    },
  });
};

type LotSummary = components['schemas']['Lot'];

export const useArrivalWarehouseId = useTerminalWarehouseId;

export const withLines = (
  client: ApiClient['client'],
  transfers: readonly StockTransfer[],
): Promise<UnfinishedTransfer[]> =>
  Promise.all(
    transfers.map(async (transfer) => {
      if (transfer.lines !== undefined) return { transfer, lines: transfer.lines };

      const lines = await runRequest(() =>
        client.GET('/logistics/stock-transfers/{stockTransferId}/lines', {
          params: { path: { stockTransferId: transfer.stockTransferId } },
        }),
      );

      return { transfer, lines: lines.items };
    }),
  );

export const unfinishedTransfersKey = ['stock-transfer-unfinished'] as const;

const UNFINISHED_PAGE_SIZE = 100;

export const useUnfinishedTransfers = (
  toWarehouseId: number | null | undefined,
): UseQueryResult<UnfinishedTransfer[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...unfinishedTransfersKey, toWarehouseId ?? null] as const,
    enabled: toWarehouseId !== undefined,
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const { rows } = await readEveryPage((page) =>
        runRequest(() =>
          client.GET('/logistics/stock-transfers', {
            params: {
              query: {
                inTransitOnly: true,
                ...(typeof toWarehouseId === 'number' ? { toWarehouseId } : {}),
                page,
                size: UNFINISHED_PAGE_SIZE,
                withLines: true,
              },
            },
            signal,
          }),
        ),
      );

      return withLines(client, rows);
    },
  });
};
