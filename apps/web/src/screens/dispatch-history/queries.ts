import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type {
  DeliveryPage,
  Department,
  DispatchPage,
  DispatchQuery,
  NotificationEvent,
} from './types';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

export const PAGE_SIZE = 100;
const DELIVERY_SIZE = 200;

export const dispatchHistoryKeys = {
  dispatches: (query: DispatchQuery | null) => ['dispatch-history', 'dispatches', query] as const,
  deliveries: (notificationEventId: number | null, period: { from: string; to: string } | null) =>
    ['dispatch-history', 'deliveries', notificationEventId ?? 0, period] as const,
  resultCount: (query: DispatchQuery | null, status: DispatchResult) =>
    ['dispatch-history', 'result-count', query, status] as const,
  events: ['dispatch-history', 'events'] as const,
  departments: ['dispatch-history', 'departments'] as const,
};

export const useDispatches = (query: DispatchQuery | null): UseQueryResult<DispatchPage> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: dispatchHistoryKeys.dispatches(query),
    enabled: query !== null,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/notification-dispatches', {
          params: { query: query ?? { from: '', to: '' } },
          signal,
        }),
      ),
  });
};

export type DispatchResult = NonNullable<DispatchQuery['status']>;

export const useDeliveries = (
  notificationEventId: number | null,
  period: { from: string; to: string } | null,
): UseQueryResult<DeliveryPage> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: dispatchHistoryKeys.deliveries(notificationEventId, period),
    enabled: notificationEventId !== null && period !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/zalo-deliveries', {
          params: {
            query: {
              ...(period ?? { from: '', to: '' }),
              notificationEventId: notificationEventId ?? 0,
              size: DELIVERY_SIZE,
            },
          },
          signal,
        }),
      ),
  });
};

export const useEvents = (): UseQueryResult<NotificationEvent[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: dispatchHistoryKeys.events,
    queryFn: async ({ signal }) =>
      (await runRequest(() => client.GET('/app/notification-events', { signal }))).items,
  });
};

export const useDepartments = (): UseQueryResult<Department[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: dispatchHistoryKeys.departments,
    queryFn: async ({ signal }) =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/mdm/departments', {
              params: { query: { includeInactive: true, page, size } },
              signal,
            }),
          ),
        )
      ).items,
  });
};
