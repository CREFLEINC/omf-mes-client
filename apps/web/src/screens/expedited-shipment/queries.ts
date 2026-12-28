import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { isUsablePeriod, type Period } from './period';
import {
  lineForItem,
  toProductionLotCandidate,
  toShipmentRequestTarget,
  type ProductionLotCandidate,
  type ShipmentRequestTarget,
} from './types';

const PAGE_SIZE = 100;

export const expeditedShipmentKeys = {
  all: ['expedited-shipment'] as const,
  lots: () => ['expedited-shipment', 'lots'] as const,
  targets: (period: Period) => ['expedited-shipment', 'targets', period.from, period.to] as const,
  target: (shipmentRequestId: number | null) =>
    ['expedited-shipment', 'target', shipmentRequestId] as const,
};

export interface PagedResult<Item> {
  items: Item[];
  truncated: boolean;
}

export const useProductionLotCandidates = (): UseQueryResult<
  PagedResult<ProductionLotCandidate>
> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: expeditedShipmentKeys.lots(),
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/trace/lots', {
          params: { query: { completed: true, unreceivedOnly: true, page: 1, size: PAGE_SIZE } },
          signal,
        }),
      );

      return {
        items: data.items.map(toProductionLotCandidate),
        truncated: data.page.total > data.items.length,
      };
    },
  });
};

export const useShipmentRequestTargets = (
  period: Period,
): UseQueryResult<PagedResult<ShipmentRequestTarget>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: expeditedShipmentKeys.targets(period),
    enabled: isUsablePeriod(period),
    queryFn: async ({ signal }) => {
      if (!isUsablePeriod(period)) {
        throw new Error('쓸 수 없는 기간으로는 출하작업지시를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/logistics/shipment-requests', {
          params: {
            query: {
              shipDateFrom: period.from,
              shipDateTo: period.to,
              shippableRemainderOnly: true,
              page: 1,
              size: PAGE_SIZE,
            },
          },
          signal,
        }),
      );

      return {
        items: data.items.map(toShipmentRequestTarget),
        truncated: data.page.total > data.items.length,
      };
    },
  });
};

export const targetsForItem = (
  targets: readonly ShipmentRequestTarget[],
  itemId: number | null,
): ShipmentRequestTarget[] => {
  if (itemId === null) return [];

  return targets.filter((target) => target.lines === null || lineForItem(target, itemId) !== null);
};

export const useShipmentRequestTarget = (
  shipmentRequestId: number | null,
): UseQueryResult<ShipmentRequestTarget> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: expeditedShipmentKeys.target(shipmentRequestId),
    enabled: shipmentRequestId !== null,
    queryFn: async ({ signal }) => {
      if (shipmentRequestId === null) {
        throw new Error('출하작업지시를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return toShipmentRequestTarget(
        await runRequest(() =>
          client.GET('/logistics/shipment-requests/{shipmentRequestId}', {
            params: { path: { shipmentRequestId } },
            signal,
          }),
        ),
      );
    },
  });
};
