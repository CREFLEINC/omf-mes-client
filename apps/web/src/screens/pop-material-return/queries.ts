import type { components } from '@omf-mes/api-client';
import { useMutation, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { MaterialReturnLotLookup } from './lines';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { isInPeriod, type Period } from '../pop-work-history/period';

export type ReturnWorkOrder = components['schemas']['MaterialReturnWorkOrder'];
export type ReturnWorkOrderLot = components['schemas']['MaterialReturnWorkOrderLot'];

export const materialReturnKeys = {
  all: ['material-return'] as const,
  workOrders: (query: string) => ['material-return', 'work-orders', query] as const,
  workOrderLots: (workOrderId: number) =>
    ['material-return', 'work-orders', workOrderId, 'lots'] as const,
  terminal: (terminalId: number) => ['material-return', 'terminal', terminalId] as const,
};

export const WORK_ORDER_PAGE_SIZE = 50;

export const useReturnLookup = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: (lotNo: string): Promise<MaterialReturnLotLookup> =>
      runRequest(() =>
        client.GET('/production/material-returns/lot-lookup', { params: { query: { lotNo } } }),
      ),
  });
};

export const useTerminalWarehouse = (terminalId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialReturnKeys.terminal(terminalId ?? 0),
    enabled: terminalId !== null,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const terminal = await runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}', {
          params: { path: { terminalId: terminalId ?? 0 } },
        }),
      );

      return {
        warehouseId: terminal.warehouseId ?? null,
        warehouseName: terminal.warehouseName ?? null,
      };
    },
  });
};

export const useReturnWorkOrders = (
  query: string,
  enabled: boolean,
  dates: Period | null = null,
) => {
  const { client } = useApiClient();
  const q = query.trim();

  return useQuery({
    queryKey: [...materialReturnKeys.workOrders(q), dates?.from, dates?.to],
    enabled,
    queryFn: async () => {
      const fetchPage = (page: number, size: number) =>
        runRequest(() =>
          client.GET('/production/material-returns/work-orders', {
            params: { query: { ...(q === '' ? {} : { q }), page, size } },
          }),
        );

      if (dates === null) return fetchPage(1, WORK_ORDER_PAGE_SIZE);

      const all = await fetchAllPages(fetchPage);

      return { ...all, items: all.items.filter((row) => isInPeriod(row.lastIssuedAt, dates)) };
    },
  });
};

export const useReturnWorkOrderLots = (workOrderId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialReturnKeys.workOrderLots(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/production/material-returns/work-orders/{workOrderId}/lots', {
          params: { path: { workOrderId: workOrderId ?? 0 } },
        }),
      );

      return data.items;
    },
  });
};
