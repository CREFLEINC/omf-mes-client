import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { currentDeviceToken } from '../../patterns/device-token';
import { runRequest } from '../../patterns/request';
import { useThisTerminal } from '../../patterns/this-terminal';
import { readTerminalIdFromToken } from '../../patterns/token-claims';
import type { StockTransfer, StockTransferLine } from './transfer';

export type Location = components['schemas']['Location'];
export type Warehouse = components['schemas']['Warehouse'];

const WAREHOUSE_SIZE = 200;

export const useWarehouses = (): UseQueryResult<Warehouse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['stock-transfer-warehouses'] as const,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { size: WAREHOUSE_SIZE } } }),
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
    queryFn: async () => {
      if (lotId === null) {
        throw new Error('LOT 을 스캔하기 전에는 재고를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: { query: { lotId, groupBy: 'LOCATION', includeZero: false } },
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

export const useLotsById = (lotIds: readonly number[]): UseQueryResult<Map<number, LotSummary>> => {
  const { client } = useApiClient();
  const key = [...lotIds].sort((a, b) => a - b).join(',');

  return useQuery({
    queryKey: ['stock-transfer-lots', key] as const,
    enabled: lotIds.length > 0,
    queryFn: async () => {
      const details = await Promise.all(
        lotIds.map((lotId) =>
          runRequest(() => client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } })),
        ),
      );

      return new Map(details.map((detail) => [detail.lot.lotId, detail.lot]));
    },
  });
};

type LotSummary = components['schemas']['Lot'];

export const useArrivalWarehouseId = (): number | null | undefined => {
  const token = currentDeviceToken();
  const terminalId = token === null ? null : readTerminalIdFromToken(token);
  const terminal = useThisTerminal(terminalId !== null);

  if (terminalId === null || terminal.isError) return null;
  if (terminal.data === undefined) return undefined;

  return terminal.data.warehouseId ?? null;
};

export const useUnfinishedTransfers = (
  toWarehouseId: number | null | undefined,
): UseQueryResult<UnfinishedTransfer[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['stock-transfer-unfinished', toWarehouseId ?? null] as const,
    enabled: toWarehouseId !== undefined,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const found = await runRequest(() =>
        client.GET('/logistics/stock-transfers', {
          params: {
            query: {
              inTransitOnly: true,
              ...(typeof toWarehouseId === 'number' ? { toWarehouseId } : {}),
              size: 20,
            },
          },
        }),
      );

      return Promise.all(
        found.items.map(async (transfer) => {
          const lines = await runRequest(() =>
            client.GET('/logistics/stock-transfers/{stockTransferId}/lines', {
              params: { path: { stockTransferId: transfer.stockTransferId } },
            }),
          );

          return { transfer, lines: lines.items };
        }),
      );
    },
  });
};
