import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { toWorkerListQuery, type ListPageSize } from './filters';
import type { PageMeta, ScopedFilters, Worker } from './types';

type WorkerDetailResponse = components['schemas']['WorkerDetailResponse'];
type WorkerQualificationListResponse = components['schemas']['WorkerQualificationListResponse'];

export interface WorkerListResponse {
  items: Worker[];
  page: PageMeta;
}

export const workerKeys = {
  all: ['common-code-workers'] as const,
  list: (filters: ScopedFilters, page: number, size: ListPageSize | null = null) =>
    ['common-code-workers', 'list', filters, page, size] as const,
  detail: (workerId: number) => ['common-code-workers', 'detail', workerId] as const,
  qualifications: (workerId: number) =>
    ['common-code-workers', 'qualifications', workerId] as const,
};

export const workerQualificationsPath = (workerId: number): string =>
  `/mdm/workers/${String(workerId)}/qualifications`;

export const useWorkerList = (
  filters: ScopedFilters,
  page: number,
  size: ListPageSize | null,
  enabled: boolean,
): UseQueryResult<WorkerListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workerKeys.list(filters, page, size),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/workers', {
          params: { query: toWorkerListQuery(filters, page, size) },
          signal,
        }),
      ),
  });
};

export const useWorkerDetail = (workerId: number | null): UseQueryResult<WorkerDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workerKeys.detail(workerId ?? 0),
    enabled: workerId !== null,
    queryFn: ({ signal }) => {
      if (workerId === null) {
        throw new Error('작업자를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/workers/{workerId}', { params: { path: { workerId } }, signal }),
      );
    },
  });
};

export const useWorkerQualifications = (
  workerId: number | null,
): UseQueryResult<WorkerQualificationListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workerKeys.qualifications(workerId ?? 0),
    enabled: workerId !== null,
    queryFn: ({ signal }) => {
      if (workerId === null) {
        throw new Error('작업자를 고르기 전에는 자격을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/workers/{workerId}/qualifications', {
          params: { path: { workerId } },
          signal,
        }),
      );
    },
  });
};
