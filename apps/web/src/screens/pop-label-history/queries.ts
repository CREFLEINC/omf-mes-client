import type { components } from '@omf-mes/api-client';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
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
  list: (filter: LabelHistoryFilter, page: number, size: number) =>
    [
      ...ALL_KEY,
      'list',
      filter.period.from,
      filter.period.to,
      filter.type,
      filter.failedOnly,
      filter.q,
      page,
      size,
    ] as const,
};

export const useLabelHistory = (
  filter: LabelHistoryFilter,
  page: number,
  size: number,
): UseQueryResult<LabelHistoryPage> => {
  const { client } = useApiClient();
  const range = periodRange(filter.period);

  return useQuery({
    queryKey: labelHistoryKeys.list(filter, page, size),
    placeholderData: keepPreviousData,
    queryFn: async () => {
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
        }),
      );

      return { items: data.items, total: data.page.total };
    },
  });
};
