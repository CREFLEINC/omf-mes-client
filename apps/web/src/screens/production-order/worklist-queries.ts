import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { toProductionOrderFact } from './queries';
import type { ProductionOrderFact, ProductionOrderListResponse } from './types';
import type { WorklistFilter } from './worklist-model';

export type WorklistOrder = 'received' | 'newest' | 'oldest' | 'itemCodeAsc' | 'itemCodeDesc';

const SORT_OF = {
  received: 'receivedAt,desc',
  newest: 'plannedStartDate,desc',
  oldest: 'plannedStartDate,asc',
  itemCodeAsc: 'receivedAt,desc',
  itemCodeDesc: 'receivedAt,desc',
} as const satisfies Record<WorklistOrder, string>;

export const isWorklistOrder = (value: string | null): value is WorklistOrder =>
  value !== null && Object.hasOwn(SORT_OF, value);

const sortQuery = (order: WorklistOrder) => ({ sort: SORT_OF[order] });

export interface WorklistFilters {
  state: WorklistFilter;
  q: string;
  plannedFrom: string;
  plannedTo: string;
  item: string;
  plant: string;
  order: WorklistOrder;
  page: number;
  size: number;
}

export const worklistKeys = {
  all: ['production-orders'] as const,
  list: (filters: WorklistFilters) => ['production-orders', 'worklist', filters] as const,
  count: (state: WorklistFilter, plant: string) =>
    ['production-orders', 'worklist-count', state, plant] as const,
  byNumber: (orderNo: string) => ['production-orders', 'by-number', orderNo] as const,
};

export const AUTO_RELEASE_POLL_MS = 3000;

export const isAutoReleasing = (fact: Pick<ProductionOrderFact, 'autoWorkOrderStateCode'>) =>
  fact.autoWorkOrderStateCode === 'RUNNING';

export const useRecountWhenAutoReleaseEnds = (releasing: boolean) => {
  const queryClient = useQueryClient();
  const wasReleasing = useRef(releasing);
  useEffect(() => {
    if (wasReleasing.current && !releasing) {
      void queryClient.invalidateQueries({ queryKey: [...worklistKeys.all, 'worklist-count'] });
    }
    wasReleasing.current = releasing;
  }, [releasing, queryClient]);
};

const stateQuery = (state: WorklistFilter) => (state === 'ALL' ? {} : { worklistState: state });

const plantQuery = (plant: string) => (plant === '' ? {} : { plantId: Number(plant) });

export const useWorklist = (filters: WorklistFilters, enabled = true) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: worklistKeys.list(filters),
    enabled,
    refetchInterval: (query) =>
      query.state.data?.items.some(isAutoReleasing) === true ? AUTO_RELEASE_POLL_MS : false,
    queryFn: async (): Promise<ProductionOrderListResponse> => {
      const data = await runRequest(() =>
        client.GET('/planning/production-orders', {
          params: {
            query: {
              ...stateQuery(filters.state),
              ...(filters.q === '' ? {} : { q: filters.q }),
              ...(filters.plannedFrom === '' ? {} : { plannedStartDateFrom: filters.plannedFrom }),
              ...(filters.plannedTo === '' ? {} : { plannedStartDateTo: filters.plannedTo }),
              ...(filters.item === '' ? {} : { itemId: Number(filters.item) }),
              ...plantQuery(filters.plant),
              ...sortQuery(filters.order),
              page: filters.page,
              size: filters.size,
            },
          },
        }),
      );
      return { items: data.items.map(toProductionOrderFact), page: data.page };
    },
  });
};

export const useWorklistCount = (
  state: WorklistFilter,
  plant: string,
  filters?: WorklistFilters,
  enabled = true,
) => {
  const { client } = useApiClient();
  return useQuery({
    enabled,
    queryKey: [
      ...worklistKeys.count(state, plant),
      filters?.q,
      filters?.plannedFrom,
      filters?.plannedTo,
      filters?.item,
    ],
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/planning/production-orders', {
          params: {
            query: {
              ...stateQuery(state),
              ...plantQuery(plant),
              ...(filters?.q ? { q: filters.q } : {}),
              ...(filters?.plannedFrom ? { plannedStartDateFrom: filters.plannedFrom } : {}),
              ...(filters?.plannedTo ? { plannedStartDateTo: filters.plannedTo } : {}),
              ...(filters?.item ? { itemId: Number(filters.item) } : {}),
              size: 1,
            },
          },
        }),
      );
      return data.page.total;
    },
  });
};

export const useProductionOrderByNumber = (orderNo: string) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: worklistKeys.byNumber(orderNo),
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/planning/production-orders', { params: { query: { q: orderNo, size: 20 } } }),
      );
      const found = data.items.find((item) => item.productionOrderNo === orderNo);
      return found === undefined ? null : toProductionOrderFact(found);
    },
  });
};
