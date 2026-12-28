import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import type { ListOrder } from '../../patterns/pop-list-order';
import { runRequest } from '../../patterns/request';
import { REWORK_WORK_ORDER_TYPE_CODE, productionLotsOf } from './result';

export const reworkResultKeys = {
  list: ['rework-result-register', 'work-orders'] as const,
  source: (id: number) => ['rework-result-register', 'source', id] as const,
  dispositions: (id: number) => ['rework-result-register', 'dispositions', id] as const,
  dispositionsAll: ['rework-result-register', 'dispositions'] as const,
  sourceLot: (id: number) => ['rework-result-register', 'source-lot', id] as const,
  productionLots: (id: number) => ['rework-result-register', 'production-lots', id] as const,
  defectCodes: ['rework-result-register', 'defect-codes'] as const,
};

export const useReworkDefectCodes = () => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: reworkResultKeys.defectCodes,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/quality/defect-codes', { params: { query: { page, size } }, signal }),
        ),
      ),
  });
};

export const PLANNED_STATUS_CODE = 'PLANNED';

const LIST_SIZE = 50;

export const useReworkWorkOrders = (order: ListOrder = 'newest') => {
  const { client } = useApiClient();
  const sort =
    order === 'newest' ? ('plannedStartAt,desc' as const) : ('plannedStartAt,asc' as const);
  const open = useInfiniteQuery({
    queryKey: [...reworkResultKeys.list, 'open', order],
    placeholderData: keepPreviousData,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      runRequest(() =>
        client.GET('/production/work-orders', {
          params: {
            query: {
              workOrderTypeCode: REWORK_WORK_ORDER_TYPE_CODE,
              open: true,
              sort,
              page: pageParam,
              size: LIST_SIZE,
            },
          },
          signal,
        }),
      ),
    getNextPageParam: (last, pages) =>
      last.items.length > 0 && pages.length * LIST_SIZE < last.page.total
        ? pages.length + 1
        : undefined,
    select: ({ pages }) => ({
      items: [
        ...new Map(
          pages.flatMap((page) => page.items).map((row) => [row.workOrderId, row] as const),
        ).values(),
      ],
      total: pages.at(-1)?.page.total ?? 0,
    }),
  });
  const planned = useQuery({
    queryKey: [...reworkResultKeys.list, 'planned', order],
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/production/work-orders', {
            params: {
              query: {
                workOrderTypeCode: REWORK_WORK_ORDER_TYPE_CODE,
                statusCode: PLANNED_STATUS_CODE,
                sort,
                page,
                size,
              },
            },
            signal,
          }),
        ),
      ),
  });

  return { open, planned };
};

export const useReworkSource = (nonconformanceId: number | null) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: reworkResultKeys.source(nonconformanceId ?? 0),
    enabled: nonconformanceId !== null,
    queryFn: ({ signal }) => {
      if (nonconformanceId === null) throw new Error('원천 부적합이 없습니다.');
      return runRequest(() =>
        client.GET('/quality/nonconformances/{nonconformanceId}', {
          params: { path: { nonconformanceId } },
          signal,
        }),
      );
    },
  });
};

export const useReworkSourceLot = (lotId: number | null) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: reworkResultKeys.sourceLot(lotId ?? 0),
    enabled: lotId !== null,
    queryFn: ({ signal }) => {
      if (lotId === null) throw new Error('원 LOT 이 없습니다.');
      return runRequest(() =>
        client.GET('/trace/lots/{lotId}', { params: { path: { lotId } }, signal }),
      );
    },
  });
};

export const useReworkProductionLots = (workOrderId: number | null) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: reworkResultKeys.productionLots(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: async ({ signal }) => {
      if (workOrderId === null) throw new Error('작업지시가 없습니다.');
      const { items } = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/trace/lots', { params: { query: { workOrderId, page, size } }, signal }),
        ),
      );
      return productionLotsOf(workOrderId, items);
    },
  });
};

export const useDispositionDecisions = (nonconformanceId: number | null) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: reworkResultKeys.dispositions(nonconformanceId ?? 0),
    enabled: nonconformanceId !== null,
    queryFn: ({ signal }) => {
      if (nonconformanceId === null) throw new Error('원천 부적합이 없습니다.');
      return runRequest(() =>
        client.GET('/quality/nonconformances/{nonconformanceId}/disposition-decisions', {
          params: { path: { nonconformanceId } },
          signal,
        }),
      );
    },
  });
};
