import { isTotalCapped, type components } from '@omf-mes/api-client';
import { useMutation, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { keepWhilePaging, type PcPageAt } from '../../patterns/pop-pc';
import { withinScanTimeout } from '../../patterns/pop-scan-timeout';
import { runRequest } from '../../patterns/request';
import type { MaterialReturnLotLookup } from './lines';
import type { Period } from '../pop-work-history/period';

export type ReturnWorkOrder = components['schemas']['MaterialReturnWorkOrder'];
export type ReturnWorkOrderLot = components['schemas']['MaterialReturnWorkOrderLot'];

export const materialReturnKeys = {
  all: ['material-return'] as const,
  workOrders: (query: string, showAll = false) =>
    ['material-return', 'work-orders', query, showAll ? 'all' : 'fieldReturn'] as const,
  workOrderLots: (workOrderId: number, showAll = false) =>
    [
      'material-return',
      'work-orders',
      workOrderId,
      'lots',
      showAll ? 'all' : 'fieldReturn',
    ] as const,
};

export const WORK_ORDER_PAGE_SIZE = 50;

const FIRST_PAGE = { page: 1, size: WORK_ORDER_PAGE_SIZE };

/** 「W/O로 찾기」 — 기본은 생산 POP 반납 미입고 LOT 만(#2798). `showAll` 이면 반납 가능한 LOT 모두. */
const scopeOf = (showAll: boolean) => (showAll ? {} : { scope: 'fieldReturn' as const });

export const useReturnLookup = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: (lotNo: string): Promise<MaterialReturnLotLookup> =>
      withinScanTimeout((signal) =>
        runRequest(() =>
          client.GET('/production/material-returns/lot-lookup', {
            params: { query: { lotNo } },
            signal,
          }),
        ),
      ),
  });
};

export const useReturnWorkOrders = (
  query: string,
  enabled: boolean,
  dates: Period | null = null,
  { page, size }: PcPageAt | typeof FIRST_PAGE = FIRST_PAGE,
  showAll = false,
) => {
  const { client } = useApiClient();
  const q = query.trim();
  const listKey = [...materialReturnKeys.workOrders(q, showAll), dates?.from, dates?.to];

  return useQuery({
    queryKey: [...listKey, page, size],
    enabled,
    placeholderData: keepWhilePaging(listKey),
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/production/material-returns/work-orders', {
          params: {
            query: {
              ...(q === '' ? {} : { q }),
              ...scopeOf(showAll),
              ...(dates === null
                ? {}
                : { lastIssuedDateFrom: dates.from, lastIssuedDateTo: dates.to }),
              page,
              size,
            },
          },
          signal,
        }),
      );

      return {
        items: data.items,
        total: data.page.total,
        isTotalCapped: isTotalCapped(data.page),
      };
    },
  });
};

export const useReturnWorkOrderLots = (workOrderId: number | null, showAll = false) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialReturnKeys.workOrderLots(workOrderId ?? 0, showAll),
    enabled: workOrderId !== null,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/production/material-returns/work-orders/{workOrderId}/lots', {
          params: { path: { workOrderId: workOrderId ?? 0 }, query: scopeOf(showAll) },
          signal,
        }),
      );

      return data.items;
    },
  });
};
