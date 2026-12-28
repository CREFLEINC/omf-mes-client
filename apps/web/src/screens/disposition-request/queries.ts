import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { isPeriodContractBlocked, type ListQuery } from './filters';
import type {
  CandidateListResponse,
  DecisionListResponse,
  Nonconformance,
  NonconformanceListResponse,
} from './types';

const ROOT = 'disposition-request';

export const requestKeys = {
  all: [ROOT] as const,
  list: (query: ListQuery) => [ROOT, 'list', query.source, { ...query.query }] as const,
  detail: (nonconformanceId: number | null) => [ROOT, 'detail', nonconformanceId] as const,
  decisions: (nonconformanceId: number | null) => [ROOT, 'decisions', nonconformanceId] as const,
};

export const nonconformanceDetailPath = (nonconformanceId: number): string =>
  `/quality/nonconformances/${String(nonconformanceId)}`;

export type TargetListResponse =
  | { source: 'candidates'; data: CandidateListResponse }
  | { source: 'nonconformances'; data: NonconformanceListResponse };

export const useTargetList = (query: ListQuery): UseQueryResult<TargetListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: requestKeys.list(query),
    enabled: !isPeriodContractBlocked(query),
    queryFn: async ({ signal }): Promise<TargetListResponse> => {
      if (query.source !== 'candidates') {
        throw new Error('부적합 목록은 기간 계약이 정리될 때까지 부르지 않는다(통보 186).');
      }

      const data = await runRequest(() =>
        client.GET('/quality/disposition-candidates', { params: { query: query.query }, signal }),
      );
      return { source: 'candidates', data };
    },
  });
};

export const useNonconformanceDetail = (
  nonconformanceId: number | null,
): UseQueryResult<Nonconformance> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: requestKeys.detail(nonconformanceId),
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

export const useDecisions = (
  nonconformanceId: number | null,
): UseQueryResult<DecisionListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: requestKeys.decisions(nonconformanceId),
    enabled: nonconformanceId !== null,
    queryFn: ({ signal }) => {
      if (nonconformanceId === null) {
        throw new Error('부적합을 고르기 전에는 처분 목록을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/quality/disposition-decisions', {
          params: { query: { nonconformanceId } },
          signal,
        }),
      );
    },
  });
};
