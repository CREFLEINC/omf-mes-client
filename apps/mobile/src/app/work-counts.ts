import type { components } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../patterns/api-context';
import { runRequest } from '../patterns/request';
import { terminalWarehousesKey } from '../patterns/terminal-warehouse';
import { thisTerminalKey } from '../patterns/this-terminal';
import { useWorkerSession } from '../patterns/worker-session';
import { countKeysAt, type HomeScreen } from './home-menu';

type TerminalWorkCounts = components['schemas']['TerminalWorkCounts'];

export const WORK_COUNT_INTERVAL_MS = 60_000;

export const workCountKeys = {
  counts: ['terminal-work-counts'] as const,
  terminal: thisTerminalKey,
  warehouses: terminalWarehousesKey,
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
    queryFn: ({ signal }) => runRequest(() => client.GET('/app/terminal-work-counts', { signal })),
  });

  return query.isError ? undefined : query.data;
};

export const countOf = (
  screen: HomeScreen,
  counts: TerminalWorkCounts | undefined,
  warehouseTypeCode?: string,
): number | undefined => {
  if (counts === undefined) return undefined;

  const known = countKeysAt(screen, warehouseTypeCode).flatMap((key) => counts[key] ?? []);

  return known.length === 0 ? undefined : known.reduce((sum, count) => sum + count, 0);
};
