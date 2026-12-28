import { createIdempotencyKey } from '@omf-mes/api-client';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { plantToday } from '../../patterns/plant-time';
import type { PcPageAt } from '../../patterns/pop-pc';
import { popWorkCountKeys } from '../../patterns/pop-work-counts';
import { withinScanTimeout } from '../../patterns/pop-scan-timeout';
import { runRequest } from '../../patterns/request';
import {
  orderSearchRows,
  searchQueryOf,
  toSearchRow,
  type Completion,
  type CompletionResult,
  type SearchCriteria,
  type SearchRowView,
} from './model';

export const useLookupShipmentRequest = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: (code: string): Promise<Completion> =>
      withinScanTimeout((signal) =>
        runRequest(() =>
          client.GET('/logistics/shipment-requests:lookup', {
            params: { query: { code } },
            signal,
          }),
        ),
      ),
  });
};

export const shipmentRequestSearchKey = ['pop-shipment-complete', 'search'] as const;

export const openedShipmentRequestKey = (code: string) =>
  ['pop-shipment-complete', 'opened', code] as const;

export const useOpenedShipmentRequest = (code: string | null, staleTime = Infinity) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: openedShipmentRequestKey(code ?? ''),
    enabled: code !== null,
    staleTime,
    retry: false,
    queryFn: ({ signal }): Promise<Completion> =>
      runRequest(() =>
        client.GET('/logistics/shipment-requests:lookup', {
          params: { query: { code: code ?? '' } },
          signal,
        }),
      ),
  });
};

export interface CompleteInput {
  completion: Completion;
  workerNo: string;
}

export const useCompleteShipment = () => {
  const queryClient = useQueryClient();
  const { client } = useApiClient();
  const attempt = useRef<{
    target: string;
    key: string;
    businessDate: string;
    occurredAt: string;
  } | null>(null);

  const attemptFor = (completion: Completion) => {
    const target = `${String(completion.shipmentRequestId)}:${String(completion.versionNo)}`;
    if (attempt.current === null || attempt.current.target !== target) {
      const now = new Date();
      attempt.current = {
        target,
        key: createIdempotencyKey(),
        businessDate: plantToday(now),
        occurredAt: now.toISOString(),
      };
    }
    return attempt.current;
  };

  const mutation = useMutation({
    mutationFn: ({ completion, workerNo }: CompleteInput): Promise<CompletionResult> => {
      const sent = attemptFor(completion);

      return runRequest(() =>
        client.POST('/logistics/shipment-requests/{shipmentRequestId}:complete', {
          params: {
            path: { shipmentRequestId: completion.shipmentRequestId },
            header: {
              'Idempotency-Key': sent.key,
              'If-Match': `"${String(completion.versionNo)}"`,
              'X-Worker-No': workerNo,
            },
          },
          body: { businessDate: sent.businessDate, occurredAt: sent.occurredAt },
        }),
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: popWorkCountKeys.all });
      // 출하를 마친 요청서가 [요청서 검색]에 「출하 가능」으로 남지 않게 검색 목록도 다시 받는다(omf-all-around#500).
      void queryClient.invalidateQueries({ queryKey: shipmentRequestSearchKey });
    },
  });

  return {
    ...mutation,
    resetKey: (): void => {
      attempt.current = null;
    },
  };
};

export interface ShipmentRequestList {
  rows: SearchRowView[];
  total: number;
}

export const useShipmentRequestSearch = ({ q, readyOnly }: Omit<SearchCriteria, 'page'>) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    queryKey: [...shipmentRequestSearchKey, q, readyOnly],
    placeholderData: keepPreviousData,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      runRequest(() =>
        client.GET('/logistics/shipment-requests', {
          params: { query: searchQueryOf({ q, readyOnly, page: pageParam }, plantToday()) },
          signal,
        }),
      ),
    getNextPageParam: (last) =>
      last.items.length > 0 && last.page.page * last.page.size < last.page.total
        ? last.page.page + 1
        : undefined,
    select: ({ pages }): ShipmentRequestList => ({
      rows: [
        ...new Map(
          pages
            .flatMap((page) => orderSearchRows(page.items.map(toSearchRow)))
            .map((row) => [row.shipmentRequestId, row] as const),
        ).values(),
      ],
      total: pages.at(-1)?.page.total ?? 0,
    }),
  });
};

export const useShipmentRequestSearchPage = (
  { q, readyOnly }: Omit<SearchCriteria, 'page' | 'size'>,
  { page, size }: PcPageAt,
) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...shipmentRequestSearchKey, q, readyOnly, page, size],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/shipment-requests', {
          params: { query: searchQueryOf({ q, readyOnly, page, size }, plantToday()) },
          signal,
        }),
      ),
    select: (data): ShipmentRequestList => ({
      rows: orderSearchRows(data.items.map(toSearchRow)),
      total: data.page.total,
    }),
  });
};
