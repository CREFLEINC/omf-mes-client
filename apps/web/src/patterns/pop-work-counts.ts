import type { components } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { runRequest } from './request';

type TerminalWorkCounts = components['schemas']['TerminalWorkCounts'];

export const POP_WORK_COUNT_INTERVAL_MS = 60_000;

export const popWorkCountKeys = { all: ['terminal-work-counts', 'pop'] as const };

export interface PopWorkCounts {
  counts: TerminalWorkCounts | undefined;
  refresh: () => void;
}

export const usePopWorkCounts = (enabled: boolean): PopWorkCounts => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: popWorkCountKeys.all,
    enabled,
    refetchInterval: POP_WORK_COUNT_INTERVAL_MS,
    queryFn: ({ signal }) => runRequest(() => client.GET('/app/terminal-work-counts', { signal })),
  });

  return {
    counts: query.isError ? undefined : query.data,
    refresh: () => {
      if (enabled) void query.refetch();
    },
  };
};

const POP_TAB_COUNT_PATHS = {
  materialLotLabel: '/pop/material-lot-label',
  splitLotLabel: '/pop/goods-issue-qr',
  directLotLabel: '/pop/direct-lot-label',
} as const;

export const popTabCountKeys = { all: ['pop-tab-counts'] as const };

export const usePopTabCounts = (
  enabled: boolean,
  plantId: number | null,
  paths: readonly string[],
  direct: { isOn: boolean; warehouseId: number | null },
  isPolling = true,
): Partial<Record<string, number>> => {
  const { client } = useApiClient();
  const can = (path: string): boolean => enabled && paths.includes(path);
  const common = isPolling
    ? { refetchInterval: POP_WORK_COUNT_INTERVAL_MS }
    : { refetchOnMount: false };

  const material = useQuery({
    ...common,
    queryKey: [...popTabCountKeys.all, 'material-lot-label', plantId],
    enabled: can(POP_TAB_COUNT_PATHS.materialLotLabel) && plantId !== null,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/logistics/material-lot-pairs', {
          params: { query: { plantId: plantId ?? 0, page: 1, size: 1 } },
          signal,
        }),
      );
      return data.summary.unprintedCount;
    },
  });
  const issueLabels = useQuery({
    ...common,
    queryKey: [...popTabCountKeys.all, 'issue-label', plantId],
    enabled: can(POP_TAB_COUNT_PATHS.splitLotLabel) && plantId !== null,
    queryFn: async ({ signal }) => {
      const { kindCounts } = await runRequest(() =>
        client.GET('/logistics/print-labels', {
          params: { query: { labelState: 'UNPRINTED', page: 1, size: 1 } },
          signal,
        }),
      );
      return kindCounts.split + kindCounts.bundle + (kindCounts.cart ?? 0);
    },
  });
  const directCount = useQuery({
    ...common,
    queryKey: [...popTabCountKeys.all, 'direct-lot-label', plantId, direct.warehouseId],
    enabled: direct.isOn && can(POP_TAB_COUNT_PATHS.directLotLabel) && plantId !== null,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/inventory/stock-direct-registration-lots', {
          params: {
            query: {
              plantId: plantId ?? 0,
              labelState: 'UNPRINTED',
              page: 1,
              size: 1,
              ...(direct.warehouseId === null ? {} : { warehouseId: direct.warehouseId }),
            },
          },
          signal,
        }),
      );
      return data.unprintedCount;
    },
  });
  const valueOf = (query: { isError: boolean; data: number | undefined }) =>
    query.isError ? undefined : query.data;

  return {
    [POP_TAB_COUNT_PATHS.materialLotLabel]: valueOf(material),
    [POP_TAB_COUNT_PATHS.splitLotLabel]: valueOf(issueLabels),
    [POP_TAB_COUNT_PATHS.directLotLabel]: direct.isOn ? valueOf(directCount) : undefined,
  };
};
