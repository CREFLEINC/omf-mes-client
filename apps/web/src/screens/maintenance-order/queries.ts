import type { ApiClient, components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import {
  toBreakdownCandidate,
  toInspectionCandidate,
  toOrderView,
  type BreakdownCandidateView,
  type InspectionCandidateView,
  type OrderListResult,
} from './types';

type Client = ApiClient['client'];
type MaintenanceOrder = components['schemas']['MaintenanceOrder'];
type MaintenanceOrderCreate = components['schemas']['MaintenanceOrderCreate'];

export interface OrderListQuery {
  statusCode?: string;
  plannedFrom?: string;
  plannedTo?: string;
  page?: number;
  size?: number;
}

export const orderKeys = {
  all: ['maintenance-order'] as const,
  breakdowns: ['maintenance-order', 'breakdown-candidates'] as const,
  inspections: ['maintenance-order', 'inspection-candidates'] as const,
  list: (query: OrderListQuery) => ['maintenance-order', 'list', query] as const,
};

export const orderDetailPath = (maintenanceOrderId: number): string =>
  `/maintenance/orders/${String(maintenanceOrderId)}`;

export const useBreakdownCandidates = (): UseQueryResult<BreakdownCandidateView[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: orderKeys.breakdowns,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/maintenance/breakdowns', {
          params: { query: { openOnly: true, withoutMaintenanceOrder: true } },
          signal,
        }),
      ).then((data) => data.items.map(toBreakdownCandidate)),
  });
};

export const useInspectionCandidates = (): UseQueryResult<InspectionCandidateView[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: orderKeys.inspections,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/maintenance/inspections', {
          params: { query: { overallResultCode: 'FAIL', withoutMaintenanceOrder: true } },
          signal,
        }),
      ).then((data) => data.items.map(toInspectionCandidate)),
  });
};

export const useOrderList = (query: OrderListQuery): UseQueryResult<OrderListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: orderKeys.list(query),
    queryFn: ({ signal }) =>
      runRequest(() => client.GET('/maintenance/orders', { params: { query }, signal })).then(
        (data) => ({
          items: data.items.map(toOrderView),
          page: data.page ?? {
            page: query.page ?? 1,
            size: data.items.length,
            total: data.items.length,
          },
        }),
      ),
  });
};

export const useOrderDetail = (
  maintenanceOrderId: number | null,
): UseQueryResult<MaintenanceOrder> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['maintenance-order', 'detail', maintenanceOrderId ?? 0] as const,
    enabled: maintenanceOrderId !== null,
    queryFn: ({ signal }) => {
      if (maintenanceOrderId === null) {
        throw new Error('취소할 지시를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/maintenance/orders/{maintenanceOrderId}', {
          params: { path: { maintenanceOrderId } },
          signal,
        }),
      );
    },
  });
};

const KNOWN_FIELDS = ['targetId', 'plannedDate', 'assigneeUserId', 'baseDate'] as const;

export const useOrderCreate = (
  onSuccess: () => void,
): MasterWriteResult<MaintenanceOrderCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<MaintenanceOrderCreate, MaintenanceOrder>({
    request: (body, headers) =>
      client.POST('/maintenance/orders', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [orderKeys.all],
    knownFields: KNOWN_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess,
  });
};

export const useOrderCancel = (
  maintenanceOrderId: number | null,
  onSuccess: () => void,
): MasterWriteResult<void> => {
  const { client } = useApiClient();

  return useMasterWrite<void, MaintenanceOrder>({
    request: (_variables, headers) =>
      client.POST('/maintenance/orders/{maintenanceOrderId}:cancel', {
        params: {
          path: { maintenanceOrderId: maintenanceOrderId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
      }),
    etagPath: maintenanceOrderId === null ? null : orderDetailPath(maintenanceOrderId),
    invalidateKeys: [orderKeys.all],
    knownFields: [],
    onSuccess,
  });
};
