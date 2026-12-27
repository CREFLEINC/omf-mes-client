import type { ApiClient, components, InspectionResultForward005 } from '@omf-mes/api-client';
import { keepPreviousData, useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import {
  DEFAULT_INSPECTION_RESULT_SORT,
  type InspectionInsightFilters,
  type InspectionResultSort,
} from './filters';
import {
  toDefectDistributionQuery,
  toDefectRecordListQuery,
  toDefectRateTrendQuery,
  type DefectRecordScope,
  toInspectionListQuery,
  toInspectionSummaryQuery,
  type DistributionGroup,
} from './request-queries';

type Client = ApiClient['client'];
export type InspectionResult = InspectionResultForward005;
export type InspectionRequest = components['schemas']['InspectionRequest'];
export type InspectionSummary = components['schemas']['InspectionSummary'];
export type DefectRateTrend = components['schemas']['DefectRateTrend'];
export type DefectDistribution = components['schemas']['DefectDistribution'];
export type MeasurementItemSummary = components['schemas']['MeasurementItemSummary'];
export type InspectionMeasurement = components['schemas']['InspectionMeasurement'];
type PageMeta = components['schemas']['PageMeta'];

export interface InspectionResultList {
  items: readonly InspectionResult[];
  page: PageMeta;
}

export interface MeasurementSummary {
  asOf: string;
  items: readonly MeasurementItemSummary[];
}

export interface InspectionMeasurementList {
  items: readonly InspectionMeasurement[];
  page: PageMeta;
}

const fetchInspectionResults = async (
  client: Client,
  query: NonNullable<ReturnType<typeof toInspectionListQuery>>,
  signal?: AbortSignal,
): Promise<InspectionResultList> =>
  runRequest(() => client.GET('/quality/inspection-results', { params: { query }, signal }));

export const useInspectionResults = (
  filters: InspectionInsightFilters,
  sort: InspectionResultSort,
  page: number,
  isEnabled = true,
  lotId?: number,
  size?: number,
): UseQueryResult<InspectionResultList> => {
  const { client } = useApiClient();
  const query = toInspectionListQuery(filters, sort, page, lotId, size);
  return useQuery({
    queryKey: ['inspection-result-insights', 'list', filters, sort, page, lotId, size],
    enabled: isEnabled && query !== null,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => {
      if (query === null) throw new Error('기간(또는 LOT) 전에는 목록을 조회하지 않습니다.');
      return fetchInspectionResults(client, query, signal);
    },
  });
};

export const useJudgmentCounts = (
  filters: InspectionInsightFilters,
  codes: readonly string[],
  isEnabled: boolean,
  lotId?: number,
): (number | undefined)[] => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: codes.map((code) => {
      const scoped = { ...filters, overallJudgmentCode: code };
      const query = toInspectionListQuery(scoped, DEFAULT_INSPECTION_RESULT_SORT, 1, lotId);
      return {
        queryKey: ['inspection-result-insights', 'judgment-count', scoped, lotId],
        enabled: isEnabled && query !== null,
        queryFn: ({ signal }) => {
          if (query === null) throw new Error('조회할 수 없는 조건입니다.');
          return fetchInspectionResults(client, { ...query, size: 1 }, signal).then(
            (list) => list.page.total,
          );
        },
      };
    }),
  });
  return results.map((result) => result.data);
};

export const useInspectionSummary = (
  filters: InspectionInsightFilters,
  isEnabled = true,
): UseQueryResult<InspectionSummary> => {
  const { client } = useApiClient();
  const query = toInspectionSummaryQuery(filters);
  return useQuery({
    queryKey: ['inspection-result-insights', 'summary', filters],
    enabled: isEnabled && query !== null,
    queryFn: ({ signal }) => {
      if (query === null) throw new Error('기간과 검사유형 전에는 요약을 조회하지 않습니다.');
      return runRequest(() =>
        client.GET('/quality/inspection-results/summary', { params: { query }, signal }),
      );
    },
  });
};

export const useDefectRateTrend = (
  filters: InspectionInsightFilters,
  enabled: boolean,
): UseQueryResult<DefectRateTrend> => {
  const { client } = useApiClient();
  const query = toDefectRateTrendQuery(filters);
  return useQuery({
    queryKey: ['inspection-result-insights', 'trend', filters],
    enabled: enabled && query !== null,
    queryFn: ({ signal }) => {
      if (query === null) throw new Error('기간과 검사유형 전에는 추이를 조회하지 않습니다.');
      return runRequest(() =>
        client.GET('/quality/inspection-results/defect-rate-trend', { params: { query }, signal }),
      );
    },
  });
};

export const useDefectDistribution = (
  filters: InspectionInsightFilters,
  groupBy: DistributionGroup,
  sourceAxisCode: string,
  enabled: boolean,
): UseQueryResult<DefectDistribution> => {
  const { client } = useApiClient();
  const query = toDefectDistributionQuery(filters, groupBy, sourceAxisCode);
  return useQuery({
    queryKey: ['inspection-result-insights', 'distribution', filters, groupBy, sourceAxisCode],
    enabled: enabled && query !== null,
    queryFn: ({ signal }) => {
      if (query === null) throw new Error('유효한 기간 전에는 분포를 조회하지 않습니다.');
      return runRequest(() =>
        client.GET('/quality/defect-records/distribution', { params: { query }, signal }),
      );
    },
  });
};

export type DefectRecord = components['schemas']['DefectRecord'];

export interface DefectRecordList {
  items: readonly DefectRecord[];
  page: PageMeta;
}

export const useDefectRecords = (
  filters: InspectionInsightFilters,
  scope: DefectRecordScope | null,
  enabled: boolean,
): UseQueryResult<DefectRecordList> => {
  const { client } = useApiClient();
  const query = scope === null ? null : toDefectRecordListQuery(filters, scope);
  return useQuery({
    queryKey: ['inspection-result-insights', 'defect-records', query],
    enabled: enabled && query !== null,
    queryFn: ({ signal }) => {
      if (query === null) throw new Error('불량을 고르기 전에는 기록을 조회하지 않습니다.');
      return runRequest(() => client.GET('/quality/defect-records', { params: { query }, signal }));
    },
  });
};

export const useInspectionResultDetail = (
  inspectionResultId: number | null,
): UseQueryResult<InspectionResult> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['inspection-result-insights', 'detail', inspectionResultId],
    enabled: inspectionResultId !== null,
    queryFn: ({ signal }) => {
      if (inspectionResultId === null) throw new Error('검사 결과를 고르기 전입니다.');
      return runRequest(() =>
        client.GET('/quality/inspection-results/{inspectionResultId}', {
          params: { path: { inspectionResultId } },
          signal,
        }),
      );
    },
  });
};

export const useInspectionRequestDetail = (
  inspectionRequestId: number | null,
): UseQueryResult<InspectionRequest> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['inspection-result-insights', 'request-detail', inspectionRequestId],
    enabled: inspectionRequestId !== null,
    queryFn: ({ signal }) => {
      if (inspectionRequestId === null) throw new Error('검사 결과를 고르기 전입니다.');
      return runRequest(() =>
        client.GET('/quality/inspection-requests/{inspectionRequestId}', {
          params: { path: { inspectionRequestId } },
          signal,
        }),
      );
    },
  });
};

export const useMeasurementSummary = (
  inspectionResultId: number | null,
): UseQueryResult<MeasurementSummary> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['inspection-result-insights', 'measurement-summary', inspectionResultId],
    enabled: inspectionResultId !== null,
    queryFn: ({ signal }) => {
      if (inspectionResultId === null) throw new Error('검사 결과를 고르기 전입니다.');
      return runRequest(() =>
        client.GET('/quality/inspection-results/{inspectionResultId}/measurement-summary', {
          params: { path: { inspectionResultId } },
          signal,
        }),
      );
    },
  });
};

export const useInspectionMeasurements = (
  inspectionResultId: number,
  page: number,
  calibrationExpired: '' | 'only' | 'exclude',
): UseQueryResult<InspectionMeasurementList> => {
  const { client } = useApiClient();
  const query: { page?: number; calibrationExpired?: 'only' | 'exclude' } = {};
  if (Number.isSafeInteger(page) && page > 1) query.page = page;
  if (calibrationExpired !== '') query.calibrationExpired = calibrationExpired;
  return useQuery({
    queryKey: [
      'inspection-result-insights',
      'measurements',
      inspectionResultId,
      page,
      calibrationExpired,
    ],
    enabled: Number.isSafeInteger(inspectionResultId) && inspectionResultId >= 1,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-results/{inspectionResultId}/measurements', {
          params: { path: { inspectionResultId }, query },
          signal,
        }),
      ),
  });
};
