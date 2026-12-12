import type { components } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../patterns/api-context';
import { currentDeviceToken } from '../patterns/device-token';
import { runRequest } from '../patterns/request';
import { readTerminalClaims, readTerminalIdFromToken } from '../patterns/token-claims';
import { useWorkerSession } from '../patterns/worker-session';
import type { HomeScreen } from './home-menu';

type TerminalWarehouseForward = Pick<
  components['schemas']['Terminal'],
  'warehouseId' | 'warehouseName'
>;
type TerminalWorkCounts = components['schemas']['TerminalWorkCounts'];

export const WORK_COUNT_INTERVAL_MS = 60_000;

export const workCountKeys = {
  counts: ['terminal-work-counts'] as const,
  terminal: (terminalId: number | null) =>
    ['terminal-work-counts', 'terminal', terminalId] as const,
  warehouses: ['terminal-work-counts', 'warehouses'] as const,
};

export const useWorkCounts = (): TerminalWorkCounts | undefined => {
  const { client } = useApiClient();
  const { worker } = useWorkerSession();
  const query = useQuery({
    queryKey: workCountKeys.counts,
    enabled: worker !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: WORK_COUNT_INTERVAL_MS,
    queryFn: () => runRequest(() => client.GET('/app/terminal-work-counts')),
  });

  return query.isError ? undefined : query.data;
};

export interface TerminalWarehouse {
  name: string;
  code?: string;
  typeCode?: string;
}

const useThisTerminal = (enabled: boolean) => {
  const { client } = useApiClient();
  const token = currentDeviceToken();
  const terminalId = token === null ? null : readTerminalIdFromToken(token);

  return useQuery({
    queryKey: workCountKeys.terminal(terminalId),
    enabled: enabled && terminalId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}', {
          params: { path: { terminalId: terminalId ?? 0 } },
        }),
      ),
  });
};

export const useTerminalCode = (): string | null => {
  const terminal = useThisTerminal(true);
  const token = currentDeviceToken();
  const fromServer = terminal.isError ? undefined : terminal.data?.terminalCode;

  if (fromServer !== undefined && fromServer.trim() !== '') return fromServer;

  return token === null ? null : (readTerminalClaims(token)?.terminalCode ?? null);
};

export const useTerminalWarehouse = (enabled = true): TerminalWarehouse | null | undefined => {
  const { client } = useApiClient();
  const terminal = useThisTerminal(enabled);
  const forward = terminal.isError
    ? undefined
    : (terminal.data as TerminalWarehouseForward | undefined);
  const warehouseId = forward?.warehouseId ?? null;
  const warehouses = useQuery({
    queryKey: workCountKeys.warehouses,
    enabled: enabled && warehouseId !== null,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { size: 200 } } }),
      );

      return data.items;
    },
  });

  if (forward === undefined) return undefined;
  const name = forward.warehouseName;
  if (name === undefined || name === null || name.trim() === '') return null;

  const detail = warehouses.isError
    ? undefined
    : warehouses.data?.find((each) => each.warehouseId === warehouseId);

  return detail === undefined
    ? { name }
    : { name, code: detail.warehouseCode, typeCode: detail.warehouseTypeCode };
};

export const countOf = (
  screen: HomeScreen,
  counts: TerminalWorkCounts | undefined,
): number | undefined =>
  screen.countKey === undefined || counts === undefined ? undefined : counts[screen.countKey];

export const sumOf = (
  screens: readonly HomeScreen[],
  counts: TerminalWorkCounts | undefined,
): number | undefined => {
  const known = screens
    .map((screen) => countOf(screen, counts))
    .filter((count): count is number => count !== undefined);

  return known.length === 0 ? undefined : known.reduce((total, count) => total + count, 0);
};
