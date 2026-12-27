import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { usePopIdentity } from './pop-identity';
import { runRequest } from './request';

export type PopWarehouse = components['schemas']['Warehouse'];

export const popTerminalWarehouseKeys = {
  list: ['pop-terminal-warehouse', 'list'] as const,
};

export const usePopWarehouses = (enabled = true): UseQueryResult<PopWarehouse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: popTerminalWarehouseKeys.list,
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { includeInactive: false } }, signal }),
      );

      return data.items;
    },
  });
};

export type TerminalWarehouseView =
  | { kind: 'unknown' }
  | { kind: 'unused' }
  | { kind: 'unset' }
  | { kind: 'set'; warehouseId: number; code: string | null; name: string | null };

export const useTerminalWarehouse = (): TerminalWarehouseView => {
  const { terminalId, warehouseId = null, processes, equipment } = usePopIdentity();
  const warehouses = usePopWarehouses(terminalId !== null && warehouseId !== null);

  if (terminalId === null) return { kind: 'unknown' };

  if (warehouseId === null) {
    if (processes === null) return { kind: 'unknown' };

    return processes.length > 0 || equipment !== null ? { kind: 'unused' } : { kind: 'unset' };
  }

  const found = warehouses.data?.find((warehouse) => warehouse.warehouseId === warehouseId);

  return {
    kind: 'set',
    warehouseId,
    code: found?.warehouseCode ?? null,
    name: found?.warehouseName ?? null,
  };
};
