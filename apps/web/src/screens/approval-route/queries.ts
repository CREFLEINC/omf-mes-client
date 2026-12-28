import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { toRouteListQuery, type ApprovalTypeCode, type ListPageSize } from './filters';
import type { ApprovalRoute, ApprovalRouteStep, PageMeta, RouteFilters } from './types';

export interface RouteListResponse {
  items: ApprovalRoute[];
  page: PageMeta;
}

export interface StepListResponse {
  items: ApprovalRouteStep[];
}

export const routeKeys = {
  all: ['approval-routes'] as const,
  list: (filters: RouteFilters, page: number, size: ListPageSize | null = null) =>
    ['approval-routes', 'list', filters, page, size] as const,
  detail: (approvalRouteId: number) => ['approval-routes', 'detail', approvalRouteId] as const,
  steps: (approvalRouteId: number) => ['approval-routes', 'steps', approvalRouteId] as const,
  duplicateProbe: (approvalTypeCode: string) =>
    ['approval-routes', 'duplicate-probe', approvalTypeCode] as const,
  activeForCreate: ['approval-routes', 'active-for-create'] as const,
};

export const routeDetailPath = (approvalRouteId: number): string =>
  `/app/approval-routes/${String(approvalRouteId)}`;

export const DUPLICATE_PROBE_SIZE = 100;

export const useRouteList = (
  filters: RouteFilters,
  page: number,
  size: ListPageSize | null = null,
): UseQueryResult<RouteListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: routeKeys.list(filters, page, size),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/approval-routes', {
          params: { query: toRouteListQuery(filters, page, size) },
          signal,
        }),
      ),
  });
};

export const useRouteDetail = (approvalRouteId: number | null): UseQueryResult<ApprovalRoute> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: routeKeys.detail(approvalRouteId ?? 0),
    enabled: approvalRouteId !== null,
    queryFn: ({ signal }) => {
      if (approvalRouteId === null) {
        throw new Error('결재선을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/app/approval-routes/{approvalRouteId}', {
          params: { path: { approvalRouteId } },
          signal,
        }),
      );
    },
  });
};

export const useRouteSteps = (approvalRouteId: number | null): UseQueryResult<StepListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: routeKeys.steps(approvalRouteId ?? 0),
    enabled: approvalRouteId !== null,
    queryFn: ({ signal }) => {
      if (approvalRouteId === null) {
        throw new Error('결재선을 고르기 전에는 결재 단계를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/app/approval-routes/{approvalRouteId}/steps', {
          params: { path: { approvalRouteId } },
          signal,
        }),
      );
    },
  });
};

export const useDuplicateProbe = (
  approvalTypeCode: string,
  enabled: boolean,
): UseQueryResult<RouteListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: routeKeys.duplicateProbe(approvalTypeCode),
    enabled: enabled && approvalTypeCode !== '',
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/approval-routes', {
          params: {
            query: {
              approvalTypeCode: approvalTypeCode as ApprovalTypeCode,
              activeOnly: true,
              size: DUPLICATE_PROBE_SIZE,
            },
          },
          signal,
        }),
      ),
  });
};

export const useActiveRoutesForCreate = (enabled: boolean): UseQueryResult<RouteListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: routeKeys.activeForCreate,
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/approval-routes', {
          params: { query: { activeOnly: true, size: DUPLICATE_PROBE_SIZE } },
          signal,
        }),
      ),
  });
};
