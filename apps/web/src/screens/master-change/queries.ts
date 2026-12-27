import type { ApiClient } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { EventFilterQuery } from './filters';
import type { PeriodQuery } from './period';
import { toAuditEventView, type AuditEventListResult, type AuditEventView } from './types';

type Client = ApiClient['client'];

export type AuditEventListQuery = PeriodQuery &
  EventFilterQuery & {
    page?: number;
    size?: number;
  };

export const auditEventKeys = {
  all: ['audit-events'] as const,
  list: (query: AuditEventListQuery | null) => ['audit-events', 'list', query] as const,
  options: (period: PeriodQuery | null) => ['audit-events', 'options', period] as const,
};

const fetchAuditEvents = async (
  client: Client,
  query: AuditEventListQuery,
  signal?: AbortSignal,
): Promise<AuditEventListResult> => {
  const data = await runRequest(() => client.GET('/audit/events', { params: { query }, signal }));

  return { items: data.items.map(toAuditEventView), page: data.page };
};

export const useAuditEventList = (
  query: AuditEventListQuery | null,
): UseQueryResult<AuditEventListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: auditEventKeys.list(query),
    enabled: query !== null,
    queryFn: ({ signal }) => {
      if (query === null) {
        throw new Error('기간을 정하기 전에는 목록을 조회하지 않습니다.');
      }

      return fetchAuditEvents(client, query, signal);
    },
  });
};

export interface FilterOptionsResult {
  rows: AuditEventView[];
  isError: boolean;
}

const EMPTY_ROWS: AuditEventView[] = [];

export const useFilterOptions = (period: PeriodQuery | null): FilterOptionsResult => {
  const { client } = useApiClient();

  const options = useQuery({
    queryKey: auditEventKeys.options(period),
    enabled: period !== null,
    queryFn: ({ signal }) => {
      if (period === null) {
        throw new Error('기간을 정하기 전에는 선택지를 조회하지 않습니다.');
      }

      return fetchAuditEvents(client, period, signal);
    },
  });

  return { rows: options.data?.items ?? EMPTY_ROWS, isError: options.isError };
};
