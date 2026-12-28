import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { toCodeGroupListQuery, type ListPageSize } from './filters';
import type { CodeGroup, CodeGroupFilters, PageMeta } from './types';

type CodeGroupDetailResponse = components['schemas']['CodeGroupDetailResponse'];

export interface CodeGroupListResponse {
  items: CodeGroup[];
  page: PageMeta;
}

export const codeGroupKeys = {
  all: ['common-code-groups'] as const,
  list: (filters: CodeGroupFilters, page: number, size: ListPageSize | null = null) =>
    ['common-code-groups', 'list', filters, page, size] as const,
  detail: (codeGroupId: number) => ['common-code-groups', 'detail', codeGroupId] as const,
};

export const useCodeGroupList = (
  filters: CodeGroupFilters,
  page: number,
  size: ListPageSize | null,
  enabled: boolean,
): UseQueryResult<CodeGroupListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: codeGroupKeys.list(filters, page, size),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/code-groups', {
          params: { query: toCodeGroupListQuery(filters, page, size) },
          signal,
        }),
      ),
  });
};

export const codeGroupDetailPath = (codeGroupId: number): string =>
  `/mdm/code-groups/${String(codeGroupId)}`;

export const useCodeGroupDetail = (
  codeGroupId: number | null,
): UseQueryResult<CodeGroupDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: codeGroupKeys.detail(codeGroupId ?? 0),
    enabled: codeGroupId !== null,
    queryFn: ({ signal }) => {
      if (codeGroupId === null) {
        throw new Error('코드그룹을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/code-groups/{codeGroupId}', { params: { path: { codeGroupId } }, signal }),
      );
    },
  });
};
