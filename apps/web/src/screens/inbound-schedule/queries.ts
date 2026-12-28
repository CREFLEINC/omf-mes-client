import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import type {
  InboundScheduleListResult,
  PurchaseOrderSummaryListResult,
  PurchaseOrderSummaryQuery,
} from './types';

export const scheduleKeys = {
  all: ['inbound-schedule'] as const,
  orders: (query: PurchaseOrderSummaryQuery | null) =>
    ['inbound-schedule', 'orders', query] as const,
  lines: (purchaseOrderId: number | null) =>
    ['inbound-schedule', 'lines', purchaseOrderId] as const,
};

export const usePurchaseOrderSummaries = (
  query: PurchaseOrderSummaryQuery | null,
): UseQueryResult<PurchaseOrderSummaryListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: scheduleKeys.orders(query),
    enabled: query !== null,
    queryFn: ({ signal }) => {
      if (query === null) {
        throw new Error('보낼 수 없는 기간에서는 목록을 조회하지 않습니다.');
      }

      return runRequest<PurchaseOrderSummaryListResult>(() =>
        client.GET('/logistics/purchase-orders', { params: { query }, signal }),
      );
    },
  });
};

export const usePurchaseOrderLines = (
  purchaseOrderId: number | null,
): UseQueryResult<InboundScheduleListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: scheduleKeys.lines(purchaseOrderId),
    enabled: purchaseOrderId !== null,
    queryFn: ({ signal }) => {
      if (purchaseOrderId === null) {
        throw new Error('발주를 고르기 전에는 라인을 조회하지 않습니다.');
      }

      /* 서버 기본이 미완료만이라 `openOnly=false` 를 늘 싣는다 — 고른 발주의 라인은 다 들어온 것까지 다 보여야 한다. */
      return fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/logistics/purchase-order-lines', {
            params: { query: { purchaseOrderId, openOnly: false, page, size } },
            signal,
          }),
        ),
      );
    },
  });
};
