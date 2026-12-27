import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import {
  toAffectedWorkOrder,
  toChangeNotification,
  type AffectedWorkOrder,
  type ChangeNotification,
} from './types';

type PageMeta = components['schemas']['PageMeta'];

export const poChangeKeys = {
  all: ['po-change-review'] as const,
  notifications: () => ['po-change-review', 'notifications'] as const,
  detail: (productionOrderId: number | null) =>
    ['po-change-review', 'detail', productionOrderId] as const,
  workOrders: (productionOrderId: number | null) =>
    ['po-change-review', 'work-orders', productionOrderId] as const,
};

export interface NotificationListResult {
  items: ChangeNotification[];
  page: PageMeta;
}

export const useChangeNotifications = (): UseQueryResult<NotificationListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: poChangeKeys.notifications(),
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/planning/production-orders', {
            params: {
              query: { unacknowledgedOnly: true, withLastChange: true, page, size },
            },
            signal,
          }),
        ),
      );

      return { items: data.items.map(toChangeNotification), page: data.page };
    },
  });
};

export const useProductionOrderDetail = (
  productionOrderId: number | null,
): UseQueryResult<ChangeNotification> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: poChangeKeys.detail(productionOrderId),
    enabled: productionOrderId !== null,
    queryFn: async ({ signal }) => {
      if (productionOrderId === null)
        throw new Error('P/O를 고르기 전에는 상세를 조회하지 않습니다.');

      return toChangeNotification(
        await runRequest(() =>
          client.GET('/planning/production-orders/{productionOrderId}', {
            params: { path: { productionOrderId }, query: { withLastChange: true } },
            signal,
          }),
        ),
      );
    },
  });
};

export const productionOrderPath = (productionOrderId: number): string =>
  `/planning/production-orders/${String(productionOrderId)}`;

export const useAffectedWorkOrders = (
  productionOrderId: number | null,
): UseQueryResult<AffectedWorkOrder[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: poChangeKeys.workOrders(productionOrderId),
    enabled: productionOrderId !== null,
    queryFn: async ({ signal }) => {
      if (productionOrderId === null) {
        throw new Error('P/O를 고르기 전에는 영향 W/O를 조회하지 않습니다.');
      }

      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/production/work-orders', {
            params: {
              query: { productionOrderId, withProgress: true, page, size },
            },
            signal,
          }),
        ),
      );

      return data.items.map(toAffectedWorkOrder);
    },
  });
};
