import { getLot } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { PendingListQuery } from './filters';
import type {
  DispositionDecisionListResponse,
  Nonconformance,
  NonconformanceListResponse,
} from './types';

export const dispositionKeys = {
  all: ['disposition-decision'] as const,
  pending: (query: PendingListQuery | null) =>
    ['disposition-decision', 'pending', query === null ? null : { ...query }] as const,
  detail: (nonconformanceId: number | null) =>
    ['disposition-decision', 'detail', nonconformanceId] as const,
  decisions: (nonconformanceId: number | null) =>
    ['disposition-decision', 'decisions', nonconformanceId] as const,
  concessions: (nonconformanceId: number | null) =>
    ['disposition-decision', 'concessions', nonconformanceId] as const,
};

export const nonconformanceDetailPath = (nonconformanceId: number): string =>
  `/quality/nonconformances/${String(nonconformanceId)}`;

export const usePendingNonconformances = (
  query: PendingListQuery | null,
): UseQueryResult<NonconformanceListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: dispositionKeys.pending(query),
    enabled: query !== null,
    queryFn: ({ signal }) => {
      if (query === null) throw new Error('기간이 막힌 채로는 목록을 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/quality/nonconformances', { params: { query }, signal }),
      );
    },
  });
};

export const useLotStatuses = (lotIds: readonly number[]): Record<number, string> => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: [...dispositionKeys.all, 'lot', lotId] as const,
      queryFn: () => runRequest(() => getLot(client, lotId)),
    })),
  });

  return Object.fromEntries(
    lotIds.flatMap((lotId, index) => {
      const statusCode = results[index]?.data?.lot.statusCode;
      return statusCode === undefined ? [] : [[lotId, statusCode]];
    }),
  );
};

export const useNonconformanceDetail = (
  nonconformanceId: number | null,
): UseQueryResult<Nonconformance> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: dispositionKeys.detail(nonconformanceId),
    enabled: nonconformanceId !== null,
    queryFn: ({ signal }) => {
      if (nonconformanceId === null) {
        throw new Error('부적합을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/quality/nonconformances/{nonconformanceId}', {
          params: { path: { nonconformanceId } },
          signal,
        }),
      );
    },
  });
};

export const useOpenConcessionCount = (nonconformanceId: number | null): UseQueryResult<number> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: dispositionKeys.concessions(nonconformanceId),
    enabled: nonconformanceId !== null,
    queryFn: async ({ signal }) => {
      if (nonconformanceId === null) {
        throw new Error('부적합을 고르기 전에는 특채를 조회하지 않습니다.');
      }
      const page = await runRequest(() =>
        client.GET('/quality/concessions', {
          params: { query: { nonconformanceId, page: 1, size: 100 } },
          signal,
        }),
      );
      const rejected = page.items.filter((item) => item.statusCode === 'REJECTED').length;
      return Math.max(page.page.total, page.items.length) - rejected;
    },
  });
};

export const useDispositionDecisions = (
  nonconformanceId: number | null,
): UseQueryResult<DispositionDecisionListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: dispositionKeys.decisions(nonconformanceId),
    enabled: nonconformanceId !== null,
    queryFn: ({ signal }) => {
      if (nonconformanceId === null) {
        throw new Error('부적합을 고르기 전에는 판정 이력을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/quality/nonconformances/{nonconformanceId}/disposition-decisions', {
          params: { path: { nonconformanceId } },
          signal,
        }),
      );
    },
  });
};
