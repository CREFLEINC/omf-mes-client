import type { paths } from '@omf-mes/api-client';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { IncomingRejectionQuery } from './filters';

type ListResult =
  paths['/quality/incoming-rejections']['get']['responses'][200]['content']['application/json'];
type DetailResult =
  paths['/quality/incoming-rejections/{nonconformanceId}']['get']['responses'][200]['content']['application/json'];

export const incomingRejectionKeys = {
  all: ['incoming-rejections'] as const,
  list: (query: IncomingRejectionQuery) => ['incoming-rejections', 'list', query] as const,
  detail: (nonconformanceId: number) =>
    ['incoming-rejections', 'detail', nonconformanceId] as const,
};

export const useIncomingRejections = (
  query: IncomingRejectionQuery,
  enabled: boolean,
): UseQueryResult<ListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: incomingRejectionKeys.list(query),
    enabled,
    staleTime: 0,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      runRequest(() => client.GET('/quality/incoming-rejections', { params: { query }, signal })),
  });
};

export const useIncomingRejection = (nonconformanceId: number): UseQueryResult<DetailResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: incomingRejectionKeys.detail(nonconformanceId),
    staleTime: 0,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/incoming-rejections/{nonconformanceId}', {
          params: { path: { nonconformanceId } },
          signal,
        }),
      ),
  });
};
