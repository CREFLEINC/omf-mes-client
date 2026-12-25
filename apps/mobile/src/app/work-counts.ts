import type { components } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../patterns/api-context';
import { runRequest } from '../patterns/request';
import { thisTerminalKey, useThisTerminal } from '../patterns/this-terminal';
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
  terminal: thisTerminalKey,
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
): number | undefined => {
  if (screen.countKey === undefined || counts === undefined) return undefined;

  const main = counts[screen.countKey];
  const extra = screen.extraCountKey === undefined ? undefined : counts[screen.extraCountKey];

  return main === undefined ? extra : main + (extra ?? 0);
};

export const sumOf = (
  screens: readonly HomeScreen[],
  counts: TerminalWorkCounts | undefined,
): number | undefined => {
  const known = screens
    .map((screen) => countOf(screen, counts))
    .filter((count): count is number => count !== undefined);

  return known.length === 0 ? undefined : known.reduce((total, count) => total + count, 0);
};
