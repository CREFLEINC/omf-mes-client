import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { DEFAULT_PAGE_SIZE } from '../../patterns/page-nav';
import { runRequest } from '../../patterns/request';
import type { CodeValue, CodeValuePageMeta } from './code-value-types';

type CodeValueDetailResponse = components['schemas']['CodeValueDetailResponse'];

export interface CodeValueListResponse {
  items: CodeValue[];
  page: CodeValuePageMeta;
}

export interface CodeValueListQuery {
  codeGroupId: number;
  includeInactive?: boolean;
  page?: number;
  size?: number;
}

export const toCodeValueListQuery = (
  codeGroupId: number,
  includeInactive: boolean,
  page: number,
): CodeValueListQuery => ({
  codeGroupId,
  ...(includeInactive ? { includeInactive: true } : {}),
  ...(page > 1 ? { page } : {}),
  size: DEFAULT_PAGE_SIZE,
});

export const codeValueKeys = {
  all: ['common-code-values'] as const,
  list: (codeGroupId: number, includeInactive: boolean, page: number) =>
    ['common-code-values', 'list', codeGroupId, includeInactive, page] as const,
  detail: (codeValueId: number) => ['common-code-values', 'detail', codeValueId] as const,
};

export const useCodeValueList = (
  codeGroupId: number | null,
  includeInactive: boolean,
  page: number,
): UseQueryResult<CodeValueListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: codeValueKeys.list(codeGroupId ?? 0, includeInactive, page),
    enabled: codeGroupId !== null,
    queryFn: ({ signal }) => {
      if (codeGroupId === null) {
        throw new Error('코드그룹을 고르기 전에는 코드값 목록을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: toCodeValueListQuery(codeGroupId, includeInactive, page) },
          signal,
        }),
      );
    },
  });
};

export const codeValueDetailPath = (codeValueId: number): string =>
  `/mdm/code-values/${String(codeValueId)}`;

export const useCodeValueDetail = (
  codeValueId: number | null,
): UseQueryResult<CodeValueDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: codeValueKeys.detail(codeValueId ?? 0),
    enabled: codeValueId !== null,
    queryFn: ({ signal }) => {
      if (codeValueId === null) {
        throw new Error('코드값을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/code-values/{codeValueId}', { params: { path: { codeValueId } }, signal }),
      );
    },
  });
};
