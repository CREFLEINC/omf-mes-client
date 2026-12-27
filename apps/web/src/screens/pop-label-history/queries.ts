import type { components } from '@omf-mes/api-client';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import type { PcPageAt } from '../../patterns/pop-pc';
import { runRequest } from '../../patterns/request';
import { periodRange, type Period } from '../pop-work-history/period';

export type DocumentIssue = components['schemas']['DocumentIssue'];

export const LABEL_TYPES = [
  'MATERIAL_LOT_LABEL',
  'PRODUCTION_LOT_LABEL',
  'LOCATION_LABEL',
] as const;
export type LabelType = (typeof LABEL_TYPES)[number];

export const SEARCH_MAX_LENGTH = 60;

export interface LabelHistoryFilter {
  period: Period;
  type: LabelType | null;
  failedOnly: boolean;
  q: string;
}

export interface LabelHistoryPage {
  items: DocumentIssue[];
  total: number;
}

const ALL_KEY = ['pop-label-history'] as const;

export const labelHistoryKeys = {
  all: ALL_KEY,
  list: (filter: LabelHistoryFilter) =>
    [
      ...ALL_KEY,
      'list',
      filter.period.from,
      filter.period.to,
      filter.type,
      filter.failedOnly,
      filter.q,
    ] as const,
  failedCount: (filter: Omit<LabelHistoryFilter, 'failedOnly'>) =>
    [
      ...ALL_KEY,
      'failed-count',
      filter.period.from,
      filter.period.to,
      filter.type,
      filter.q,
    ] as const,
};

type Client = ReturnType<typeof useApiClient>['client'];

const LIST_SIZE = 50;

const fetchPage = async (
  client: Client,
  filter: LabelHistoryFilter,
  page: number,
  size: number,
  signal?: AbortSignal,
): Promise<LabelHistoryPage> => {
  const range = periodRange(filter.period);
  const data = await runRequest(() =>
    client.GET('/app/document-issues', {
      params: {
        query: {
          issuedFrom: range.from,
          issuedTo: range.to,
          ...(filter.type === null ? {} : { documentTypeCode: filter.type }),
          ...(filter.failedOnly ? { printOutcome: 'FAILED' as const } : {}),
          ...(filter.q === '' ? {} : { q: filter.q }),
          page,
          size,
        },
      },
      signal,
    }),
  );

  return { items: data.items, total: data.page.total };
};

export const useLabelHistory = (filter: LabelHistoryFilter) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    queryKey: labelHistoryKeys.list(filter),
    placeholderData: keepPreviousData,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => fetchPage(client, filter, pageParam, LIST_SIZE),
    getNextPageParam: (last, pages) =>
      last.items.length > 0 && pages.length * LIST_SIZE < last.total ? pages.length + 1 : undefined,
    select: ({ pages }): LabelHistoryPage => ({
      items: [
        ...new Map(
          pages.flatMap((page) => page.items).map((row) => [row.documentIssueLogId, row] as const),
        ).values(),
      ],
      total: pages.at(-1)?.total ?? 0,
    }),
  });
};

export const useLabelHistoryPage = (filter: LabelHistoryFilter, { page, size }: PcPageAt) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...labelHistoryKeys.list(filter), page, size],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => fetchPage(client, filter, page, size, signal),
  });
};

export const useFailedLabelCount = (
  filter: Omit<LabelHistoryFilter, 'failedOnly'>,
): number | null => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: labelHistoryKeys.failedCount(filter),
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => fetchPage(client, { ...filter, failedOnly: true }, 1, 1, signal),
  });

  return query.data?.total ?? null;
};
