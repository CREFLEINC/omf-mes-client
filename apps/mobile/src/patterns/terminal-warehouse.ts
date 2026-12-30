import { managedWarehousesOf, type components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { runRequest } from './request';
import { useThisTerminal } from './this-terminal';

type TerminalWarehouseForward = Pick<
  components['schemas']['Terminal'],
  'warehouseId' | 'warehouseName'
>;

export const terminalWarehousesKey = ['terminal-work-counts', 'warehouses'] as const;

export interface TerminalWarehouse {
  name: string;
  code?: string;
  typeCode?: string;
}

type Warehouse = components['schemas']['Warehouse'];

export const useWarehouses = (enabled = true): UseQueryResult<Warehouse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: terminalWarehousesKey,
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { size: 200 } }, signal }),
      );

      return data.items;
    },
  });
};

export const useTerminalWarehouse = (enabled = true): TerminalWarehouse | null | undefined => {
  const terminal = useThisTerminal(enabled);
  const forward = terminal.isError
    ? undefined
    : (terminal.data as TerminalWarehouseForward | undefined);
  const warehouseId = forward?.warehouseId ?? null;
  const warehouses = useWarehouses(enabled && warehouseId !== null);

  if (forward === undefined) return undefined;
  const name = forward.warehouseName;
  if (name === undefined || name === null || name.trim() === '') return null;

  const detail = warehouses.isError
    ? undefined
    : warehouses.data?.find((each) => each.warehouseId === warehouseId);

  if (detail !== undefined) {
    return { name, code: detail.warehouseCode, typeCode: detail.warehouseTypeCode };
  }

  const assigned = terminal.data
    ? managedWarehousesOf(terminal.data).find((each) => each.warehouseId === warehouseId)
    : undefined;

  return assigned === undefined ? { name } : { name, code: assigned.warehouseCode };
};
