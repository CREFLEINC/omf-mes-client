import type {
  ApiClient,
  DashboardEquipmentDetail,
  DashboardItemGroupDefects,
  DashboardQualityLotStatus,
  DashboardQualityLots,
} from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { DashboardFilterQuery } from './filters';
import { toDashboardView, type DashboardView } from './types';

type Client = ApiClient['client'];

export const dashboardKeys = {
  all: ['dashboard'] as const,
  summary: (query: DashboardFilterQuery) => ['dashboard', 'summary', query] as const,
  qualityLots: (
    status: DashboardQualityLotStatus,
    query: DashboardFilterQuery,
    inspectionType: 'IQC' | 'PQC' | 'OQC' | null,
  ) => ['dashboard', 'quality-lots', status, query, inspectionType] as const,
  itemGroupDefects: (query: DashboardFilterQuery) =>
    ['dashboard', 'item-group-defects', query] as const,
  equipmentDetail: (equipmentId: number) => ['dashboard', 'equipment-detail', equipmentId] as const,
};

export const DASHBOARD_REFRESH_INTERVAL_MS = 60_000;

const fetchSummary = async (
  client: Client,
  query: DashboardFilterQuery,
  signal?: AbortSignal,
): Promise<DashboardView> => {
  const data = await runRequest(() =>
    client.GET('/app/dashboard-summary', { params: { query }, signal }),
  );

  return toDashboardView(data);
};

export const useDashboardSummary = (
  query: DashboardFilterQuery,
  { live = true }: { live?: boolean } = {},
): UseQueryResult<DashboardView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: dashboardKeys.summary(query),
    queryFn: ({ signal }) => fetchSummary(client, query, signal),
    refetchInterval: live ? DASHBOARD_REFRESH_INTERVAL_MS : false,
    staleTime: 0,
  });
};

export const useDashboardQualityLots = (
  status: DashboardQualityLotStatus | null,
  query: DashboardFilterQuery,
  inspectionType: 'IQC' | 'PQC' | 'OQC' | null = null,
): UseQueryResult<DashboardQualityLots> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: dashboardKeys.qualityLots(status ?? 'INSPECTION_HELD', query, inspectionType),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/dashboard-quality-lots', {
          params: {
            query: {
              status: status ?? 'INSPECTION_HELD',
              ...query,
              ...(inspectionType === null ? {} : { inspectionType }),
            },
          },
          signal,
        }),
      ),
    enabled: status !== null,
    staleTime: 0,
  });
};

export const useDashboardItemGroupDefects = (
  open: boolean,
  query: DashboardFilterQuery,
): UseQueryResult<DashboardItemGroupDefects> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: dashboardKeys.itemGroupDefects(query),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/dashboard-item-group-defects', { params: { query }, signal }),
      ),
    enabled: open,
    staleTime: 0,
  });
};

export const useDashboardEquipmentDetail = (
  equipmentId: number | null,
): UseQueryResult<DashboardEquipmentDetail> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: dashboardKeys.equipmentDetail(equipmentId ?? 0),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/dashboard-equipment-detail', {
          params: { query: { equipmentId: equipmentId ?? 0 } },
          signal,
        }),
      ),
    enabled: equipmentId !== null,
    staleTime: 0,
  });
};
