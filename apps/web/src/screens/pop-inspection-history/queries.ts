import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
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
  list: (period: Period, q: string, page: number, size: number) =>
    [...ALL_KEY, 'list', period.from, period.to, q, page, size] as const,
  detail: (inspectionRequestId: number) => [...ALL_KEY, 'detail', inspectionRequestId] as const,
  rounds: (inspectionRequestId: number) => [...ALL_KEY, 'rounds', inspectionRequestId] as const,
};

const ROUNDS_SIZE = 200;

export const useInspectionHistory = (
  period: Period,
  q: string,
  page: number,
  size: number,
): UseQueryResult<InspectionPage> => {
  const { client } = useApiClient();
  const range = periodRange(period);

  return useQuery({
    queryKey: inspectionHistoryKeys.list(period, q, page, size),
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/quality/inspection-requests', {
          params: {
            query: {
              inspectionTypeCode: 'OQC',
              inspectionHistory: true,
              inspectedFrom: range.from,
              inspectedTo: range.to,
              ...(q === '' ? {} : { q }),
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

export const useInspectionDetail = (
  inspectionRequestId: number | null,
): UseQueryResult<InspectionRequest> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inspectionHistoryKeys.detail(inspectionRequestId ?? 0),
    enabled: inspectionRequestId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/quality/inspection-requests/{inspectionRequestId}', {
          params: { path: { inspectionRequestId: inspectionRequestId ?? 0 } },
        }),
      ),
  });
};

export const useInspectionRounds = (
  inspectionRequestId: number | null,
  enabled: boolean,
): UseQueryResult<InspectionResult[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inspectionHistoryKeys.rounds(inspectionRequestId ?? 0),
    enabled: enabled && inspectionRequestId !== null,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/quality/inspection-results', {
          params: {
            query: { inspectionRequestId: inspectionRequestId ?? 0, page: 1, size: ROUNDS_SIZE },
          },
        }),
      );

      return data.items;
    },
  });
};
