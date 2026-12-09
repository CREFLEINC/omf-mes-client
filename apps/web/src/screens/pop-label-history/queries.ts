import type { components } from '@omf-mes/api-client';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { periodRange, type Period } from '../pop-work-history/period';

export type DocumentIssue = components['schemas']['DocumentIssue'];

/** 단말이 다시 찍을 수 있는 라벨 종류 — 서버의 기간 조회가 내는 세 가지. */
export const LABEL_TYPES = [
  'MATERIAL_LOT_LABEL',
  'PRODUCTION_LOT_LABEL',
  'LOCATION_LABEL',
] as const;
export type LabelType = (typeof LABEL_TYPES)[number];

/** 서버가 받는 검색어 길이(1~60자). */
export const SEARCH_MAX_LENGTH = 60;

export interface LabelHistoryFilter {
  period: Period;
  /** `null` 이면 세 종류 모두. */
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

/**
 * 이 단말 공장의 라벨 발행 기록 — 기간으로 묻는다(대상 없이). 발행 시각 최신순은 서버가 정한다.
 */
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
