import type { paths } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { ApiRequestError, runRequest } from '../../patterns/request';
import type { InboundProgressResult } from './types';

export type StageCountsQuery = NonNullable<
  paths['/logistics/purchase-orders:inbound-stage-counts']['get']['parameters']['query']
>;

export const progressKeys = {
  all: ['inbound-progress'] as const,
  lots: (purchaseOrderId: number | null) => ['inbound-progress', 'lots', purchaseOrderId] as const,
  counts: (query: StageCountsQuery | null) => ['inbound-progress', 'counts', query] as const,
};

export const isProgressUnavailable = (error: unknown): boolean =>
  error instanceof ApiRequestError && (error.httpStatus === 404 || error.httpStatus === 403);

/** 고른 발주의 LOT 진행. 고르기 전에는 부르지 않는다. 404·403 은 다시 묻지 않는다(`retry: false`). */
export const useInboundProgress = (
  purchaseOrderId: number | null,
): UseQueryResult<InboundProgressResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: progressKeys.lots(purchaseOrderId),
    enabled: purchaseOrderId !== null,
    retry: false,
    queryFn: ({ signal }) => {
      if (purchaseOrderId === null) {
        throw new Error('발주를 고르기 전에는 입고 진행을 조회하지 않습니다.');
      }

      return runRequest<InboundProgressResult>(() =>
        client.GET('/logistics/purchase-orders/{purchaseOrderId}/inbound-progress', {
          params: { path: { purchaseOrderId } },
          signal,
        }),
      );
    },
  });
};

export const useInboundLotFirstLot = (
  inboundLotId: number | null,
): UseQueryResult<number | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['inbound-progress', 'inbound-lot', inboundLotId] as const,
    enabled: inboundLotId !== null,
    retry: false,
    queryFn: async ({ signal }) => {
      if (inboundLotId === null) {
        throw new Error('입하 LOT 이 없으면 묻지 않습니다.');
      }

      const detail = await runRequest(() =>
        client.GET('/logistics/inbound-lots/{inboundLotId}', {
          params: { path: { inboundLotId } },
          signal,
        }),
      );

      return detail.lots[0]?.lotId ?? null;
    },
  });
};
