import type { components } from '@omf-mes/api-client';
import { useMutation, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { keepWhilePaging, type PcPageAt } from '../../patterns/pop-pc';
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
};

export const WORK_ORDER_PAGE_SIZE = 50;

const FIRST_PAGE = { page: 1, size: WORK_ORDER_PAGE_SIZE };

export const useReturnLookup = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: (lotNo: string): Promise<MaterialReturnLotLookup> =>
      runRequest(() =>
        client.GET('/production/material-returns/lot-lookup', { params: { query: { lotNo } } }),
      ),
  });
};

export const useReturnWorkOrders = (
  query: string,
  enabled: boolean,
  dates: Period | null = null,
  at: PcPageAt | typeof FIRST_PAGE = FIRST_PAGE,
) => {
  const { client } = useApiClient();
  const q = query.trim();
  const listKey = [...materialReturnKeys.workOrders(q), dates?.from, dates?.to];
  const { page, size } = dates === null ? at : FIRST_PAGE;

  return useQuery({
    queryKey: [...listKey, page, size],
    enabled,
    placeholderData: keepWhilePaging(listKey),
    queryFn: async () => {
      const fetchPage = (pageNo: number, pageSize: number) =>
        runRequest(() =>
          client.GET('/production/material-returns/work-orders', {
            params: { query: { ...(q === '' ? {} : { q }), page: pageNo, size: pageSize } },
          }),
        );

      if (dates === null) {
        const data = await fetchPage(page, size);

        return { items: data.items, total: data.page.total };
      }

      const all = await fetchAllPages(fetchPage);
      const items = all.items.filter((row) => isInPeriod(row.lastIssuedAt, dates));

      return { items, total: items.length };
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
