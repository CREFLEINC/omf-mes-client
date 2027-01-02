import { managedWarehousesOf, type components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useEffect } from 'react';

import { useApiClient } from './api-context';
import { currentDeviceToken } from './device-token';
import { isOutcomeUnknown, runRequest, toApiError } from './request';
import { useThisTerminal } from './this-terminal';
import { readTerminalIdFromToken } from './token-claims';

const LAST_WAREHOUSE_KEY = 'omf-mes:last-terminal-warehouse';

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

type Resolved = { terminalId: number; warehouse: TerminalWarehouse | null };

const isResolved = (value: unknown): value is Resolved => {
  if (typeof value !== 'object' || value === null) return false;
  const { terminalId, warehouse } = value as Partial<Resolved>;

  return (
    typeof terminalId === 'number' &&
    (warehouse === null || (typeof warehouse === 'object' && typeof warehouse.name === 'string'))
  );
};

const rememberedWarehouse = (terminalId: number | null): TerminalWarehouse | null | undefined => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(LAST_WAREHOUSE_KEY) ?? 'null');

    return isResolved(kept) && kept.terminalId === terminalId ? kept.warehouse : undefined;
  } catch {
    return undefined;
  }
};

const rememberWarehouse = (resolved: string) => {
  try {
    localStorage.setItem(LAST_WAREHOUSE_KEY, resolved);
  } catch {
    return;
  }
};

export const useTerminalWarehouse = (enabled = true): TerminalWarehouse | null | undefined => {
  const token = currentDeviceToken();
  const terminalId = token === null ? null : readTerminalIdFromToken(token);
  const terminal = useThisTerminal(enabled);
  const forward = terminal.data as TerminalWarehouseForward | undefined;
  const warehouseId = forward?.warehouseId ?? null;
  const warehouses = useWarehouses(enabled && warehouseId !== null);
  const mayBeOffline = (query: { isError: boolean; error: unknown }) =>
    !query.isError || isOutcomeUnknown(toApiError(query.error));

  const name = forward?.warehouseName?.trim() ? forward.warehouseName : null;
  const detail = warehouses.data?.find((each) => each.warehouseId === warehouseId);
  const isPlantWide = forward !== undefined && name === null;
  const resolved: TerminalWarehouse | null | undefined = isPlantWide
    ? null
    : name !== null && detail !== undefined
      ? { name, code: detail.warehouseCode, typeCode: detail.warehouseTypeCode }
      : undefined;
  const fresh =
    resolved === undefined || terminalId === null || !terminal.isSuccess
      ? null
      : JSON.stringify({ terminalId, warehouse: resolved });

  useEffect(() => {
    if (fresh !== null) rememberWarehouse(fresh);
  }, [fresh]);

  if (terminal.isError && !mayBeOffline(terminal)) return undefined;
  if (resolved !== undefined) return resolved;

  const remembered = rememberedWarehouse(terminalId);
  if (forward === undefined || name === null) return remembered;
  if (remembered?.name === name && mayBeOffline(warehouses)) return remembered;

  const assigned = terminal.data
    ? managedWarehousesOf(terminal.data).find((each) => each.warehouseId === warehouseId)
    : undefined;

  return assigned === undefined ? { name } : { name, code: assigned.warehouseCode };
};
