import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { toDepartmentListQuery, type ListPageSize } from './filters';
import type { Department, PageMeta, ScopedFilters } from './types';

type DepartmentDetailResponse = components['schemas']['DepartmentDetailResponse'];

export interface DepartmentListResponse {
  items: Department[];
  page: PageMeta;
}

export const departmentKeys = {
  all: ['common-code-departments'] as const,
  list: (filters: ScopedFilters, page: number, size: ListPageSize | null = null) =>
    ['common-code-departments', 'list', filters, page, size] as const,
  detail: (departmentId: number) => ['common-code-departments', 'detail', departmentId] as const,
  options: ['common-code-departments', 'options'] as const,
};

export const useDepartmentList = (
  filters: ScopedFilters,
  page: number,
  size: ListPageSize | null,
  enabled: boolean,
): UseQueryResult<DepartmentListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: departmentKeys.list(filters, page, size),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/departments', {
          params: { query: toDepartmentListQuery(filters, page, size) },
          signal,
        }),
      ),
  });
};

export const departmentDetailPath = (departmentId: number): string =>
  `/mdm/departments/${String(departmentId)}`;

export const useDepartmentDetail = (
  departmentId: number | null,
): UseQueryResult<DepartmentDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: departmentKeys.detail(departmentId ?? 0),
    enabled: departmentId !== null,
    queryFn: ({ signal }) => {
      if (departmentId === null) {
        throw new Error('부서를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/departments/{departmentId}', {
          params: { path: { departmentId } },
          signal,
        }),
      );
    },
  });
};
