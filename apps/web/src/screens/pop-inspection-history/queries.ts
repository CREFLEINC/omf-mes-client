import type { ApiClient } from '@omf-mes/api-client';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQueries,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { keepWhilePaging, type PcPageAt } from '../../patterns/pop-pc';
import { runRequest } from '../../patterns/request';
import { periodRange, type Period } from '../pop-work-history/period';
import type { InspectionRequest, InspectionResult } from './history-rows';

export interface InspectionPage {
  items: InspectionRequest[];
  total: number;
}

const ALL_KEY = ['pop-inspection-history'] as const;

export const inspectionHistoryKeys = {
  all: ALL_KEY,
  list: (period: Period, q: string) => [...ALL_KEY, 'list', period.from, period.to, q] as const,
  pages: (period: Period, q: string) => [...ALL_KEY, 'pages', period.from, period.to, q] as const,
  detail: (inspectionRequestId: number) => [...ALL_KEY, 'detail', inspectionRequestId] as const,
  rounds: (inspectionRequestId: number) => [...ALL_KEY, 'rounds', inspectionRequestId] as const,
};

export const LIST_SIZE = 30;
const ROUNDS_SIZE = 200;

const fetchHistory = async (
  client: ApiClient['client'],
  period: Period,
  q: string,
  at: { page: number; size: number },
  signal?: AbortSignal,
): Promise<InspectionPage> => {
  const range = periodRange(period);
  const data = await runRequest(() =>
    client.GET('/quality/inspection-requests', {
      params: {
        query: {
          inspectionTypeCode: 'OQC',
          inspectionHistory: true,
          inspectedFrom: range.from,
          inspectedTo: range.to,
          ...(q === '' ? {} : { q }),
          page: at.page,
          size: at.size,
        },
      },
      signal,
    }),
  );

  return { items: data.items, total: data.page.total };
};

export const useInspectionHistoryPage = (
  period: Period,
  q: string,
  { page, size }: PcPageAt,
): UseQueryResult<InspectionPage> => {
  const { client } = useApiClient();
  const listKey = inspectionHistoryKeys.pages(period, q);

  return useQuery({
    queryKey: [...listKey, page, size],
    placeholderData: keepWhilePaging(listKey),
    queryFn: ({ signal }) => fetchHistory(client, period, q, { page, size }, signal),
  });
};

export const useInspectionHistory = (period: Period, q: string) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    queryKey: inspectionHistoryKeys.list(period, q),
    placeholderData: keepPreviousData,
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      fetchHistory(client, period, q, { page: pageParam, size: LIST_SIZE }),
    getNextPageParam: (last, pages) =>
      last.items.length > 0 && pages.length * LIST_SIZE < last.total ? pages.length + 1 : undefined,
    select: ({ pages }): InspectionPage => ({
      items: [
        ...new Map(
          pages.flatMap((page) => page.items).map((row) => [row.inspectionRequestId, row] as const),
        ).values(),
      ],
      total: pages.at(-1)?.total ?? 0,
    }),
  });
};

export const useInspectionDetail = (
  inspectionRequestId: number | null,
): UseQueryResult<InspectionRequest> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inspectionHistoryKeys.detail(inspectionRequestId ?? 0),
    enabled: inspectionRequestId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-requests/{inspectionRequestId}', {
          params: { path: { inspectionRequestId: inspectionRequestId ?? 0 } },
          signal,
        }),
      ),
  });
};

const roundsQuery = (client: ApiClient['client'], inspectionRequestId: number) => ({
  queryKey: inspectionHistoryKeys.rounds(inspectionRequestId),
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<InspectionResult[]> => {
    const data = await runRequest(() =>
      client.GET('/quality/inspection-results', {
        params: { query: { inspectionRequestId, page: 1, size: ROUNDS_SIZE } },
        signal,
      }),
    );

    return data.items;
  },
});

export const useInspectionRounds = (
  inspectionRequestId: number | null,
  enabled: boolean,
): UseQueryResult<InspectionResult[]> => {
  const { client } = useApiClient();

  return useQuery({
    ...roundsQuery(client, inspectionRequestId ?? 0),
    enabled: enabled && inspectionRequestId !== null,
  });
};

export const useFinalJudgments = (
  inspectionRequestIds: readonly number[],
): ReadonlyMap<number, string> => {
  const { client } = useApiClient();
  const rounds = useQueries({
    queries: inspectionRequestIds.map((id) => roundsQuery(client, id)),
  });

  return new Map(
    rounds.flatMap(({ data }, index) => {
      const id = inspectionRequestIds[index];
      const last = data?.reduce<InspectionResult | null>(
        (final, round) =>
          final === null || round.inspectionRound > final.inspectionRound ? round : final,
        null,
      );

      return id === undefined || last === null || last === undefined
        ? []
        : [[id, last.overallJudgmentCode] as const];
    }),
  );
};
