import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { InboundReceipt, InboundReceiptLine, InboundVariance } from './variance';

export const INBOUND_VARIANCE_TYPE = 'INBOUND_VARIANCE_TYPE';
export const INBOUND_VARIANCE_REASON = 'INBOUND_VARIANCE_REASON';

export const varianceKeys = {
  receipts: (query: string) => ['variance-receipts', query] as const,
  lines: (inboundReceiptId: number | null) => ['variance-lines', inboundReceiptId] as const,
  known: (lineId: number | null) => ['variance-known', lineId] as const,
};

export const useInboundReceipts = (query: string): UseQueryResult<InboundReceipt[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: varianceKeys.receipts(query),
    queryFn: async ({ signal }) => {
      const trimmed = query.trim();
      const data = await runRequest(() =>
        client.GET('/logistics/inbound-receipts', {
          params: { query: trimmed === '' ? { size: 50 } : { q: trimmed, size: 50 } },
          signal,
        }),
      );

      return data.items;
    },
  });
};

export const useReceiptLines = (
  inboundReceiptId: number | null,
): UseQueryResult<InboundReceiptLine[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: varianceKeys.lines(inboundReceiptId),
    enabled: inboundReceiptId !== null,
    queryFn: async ({ signal }) => {
      if (inboundReceiptId === null) {
        throw new Error('입하를 고르기 전에는 라인을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/logistics/inbound-receipts/{inboundReceiptId}/lines', {
          params: { path: { inboundReceiptId } },
          signal,
        }),
      );

      return data.items;
    },
  });
};

export const useKnownVariances = (lineId: number | null): UseQueryResult<InboundVariance[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: varianceKeys.known(lineId),
    enabled: lineId !== null,
    queryFn: async ({ signal }) => {
      if (lineId === null) {
        throw new Error('줄을 고르기 전에는 적힌 오류를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/logistics/inbound-receipt-lines/{inboundReceiptLineId}/variances', {
          params: { path: { inboundReceiptLineId: lineId } },
          signal,
        }),
      );

      return data.items;
    },
  });
};
