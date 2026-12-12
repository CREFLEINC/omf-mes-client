import type { ApiClient } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { DowntimeFilterQuery, Bucket, GroupBy } from './filters';
import type { PeriodQuery } from './period';
import {
  toIntervalView,
  toSummaryView,
  type DowntimeIntervalView,
  type DowntimeSummaryView,
} from './types';

type Client = ApiClient['client'];

export type DowntimeSummaryQuery = PeriodQuery &
  DowntimeFilterQuery & {
    groupBy: GroupBy;
    bucket?: Bucket;
  };

export type IntervalKind = 'open' | 'overlapping';

export const downtimeSummaryKeys = {
  all: ['downtime-summary'] as const,
  summary: (query: DowntimeSummaryQuery | null) => ['downtime-summary', 'summary', query] as const,
  intervals: (kind: IntervalKind, query: unknown) =>
    ['downtime-summary', 'intervals', kind, query] as const,
};

const fetchSummary = async (
  client: Client,
  query: DowntimeSummaryQuery,
  groupBy: GroupBy,
): Promise<DowntimeSummaryView> => {
  const data = await runRequest(() =>
    client.GET('/maintenance/downtimes/summary', { params: { query } }),
  );

  return toSummaryView(data, groupBy);
};

export const useDowntimeSummary = (
  query: DowntimeSummaryQuery | null,
): UseQueryResult<DowntimeSummaryView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: downtimeSummaryKeys.summary(query),
    enabled: query !== null,
    queryFn: () => {
      if (query === null) {
        throw new Error('기간 없이는 집계를 조회하지 않습니다.');
      }

      return fetchSummary(client, query, query.groupBy);
    },
  });
};

export interface IntervalListResult {
  items: DowntimeIntervalView[];
  total: number;
}

const fetchIntervals = async (
  client: Client,
  kind: IntervalKind,
  period: PeriodQuery,
  filters: DowntimeFilterQuery,
): Promise<IntervalListResult> => {
  const data = await runRequest(() =>
    client.GET('/maintenance/downtimes', {
      params: {
        query:
          kind === 'open'
            ? {
                openOnly: true,
                ...(filters.equipmentId === undefined ? {} : { equipmentId: filters.equipmentId }),
              }
            : {
                overlappingOnly: true,
                startedFrom: period.startedFrom,
                startedTo: period.startedTo,
                ...(filters.equipmentId === undefined ? {} : { equipmentId: filters.equipmentId }),
              },
      },
    }),
  );

  return {
    items: data.items.map(toIntervalView),
    total: data.page?.total ?? data.items.length,
  };
};

export const useDowntimeIntervals = (
  kind: IntervalKind | null,
  period: PeriodQuery | null,
  filters: DowntimeFilterQuery,
): UseQueryResult<IntervalListResult> => {
  const { client } = useApiClient();
  const enabled = kind !== null && period !== null;

  return useQuery({
    queryKey: downtimeSummaryKeys.intervals(kind ?? 'open', { period, filters }),
    enabled,
    queryFn: () => {
      if (kind === null || period === null) {
        throw new Error('구간 목록은 창을 연 뒤에만 조회합니다.');
      }

      return fetchIntervals(client, kind, period, filters);
    },
  });
};
