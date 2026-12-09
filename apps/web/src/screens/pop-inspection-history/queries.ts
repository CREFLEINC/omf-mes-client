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

/** 한 의뢰의 회차는 많아야 몇 건이다 — 한 번에 읽는다. */
const ROUNDS_SIZE = 200;

/**
 * 이 단말 공장의 출하검사 가운데 판정이 있는 의뢰 — 마지막 검사 시각으로 묻고 늦게 검사한 것부터 받는다.
 * 기간은 공장 하루의 경계를 시각으로 바꿔 보낸다(시작 이상 · 끝 미만).
 */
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

/** 의뢰 한 건 — 피킹 LOT · LOT 판정 · 검사 결과까지. */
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

/** 옛 의뢰(LOT 하나를 회차로 판정)의 검사 회차 — 출하 지시서 의뢰는 상세가 결과를 함께 주므로 부르지 않는다. */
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
