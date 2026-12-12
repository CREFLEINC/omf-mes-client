import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { toShipmentRequestCandidate, type ShipmentRequestCandidate } from './types';

type PageMeta = components['schemas']['PageMeta'];

export const SHIPMENT_PROCESSING_PAGE_SIZE = 50;

export interface ShipmentProcessingCandidateFilters {
  shipDateFrom: string | null;
  shipDateTo: string | null;
  pickingCompleteOnly: boolean;
  page: number;
  size?: number;
}

export interface ShipmentProcessingCandidatesResult {
  items: ShipmentRequestCandidate[];
  page: PageMeta;
}

export const shipmentProcessingKeys = {
  all: ['shipment-processing'] as const,
  candidates: (filters: ShipmentProcessingCandidateFilters) =>
    [
      'shipment-processing',
      'candidates',
      filters.shipDateFrom,
      filters.shipDateTo,
      filters.pickingCompleteOnly,
      filters.page,
      filters.size ?? SHIPMENT_PROCESSING_PAGE_SIZE,
    ] as const,
  detail: (shipmentRequestId: number | null) =>
    ['shipment-processing', 'detail', shipmentRequestId] as const,
};

export const useShipmentRequestCandidates = (
  filters: ShipmentProcessingCandidateFilters,
): UseQueryResult<ShipmentProcessingCandidatesResult> => {
  const { client } = useApiClient();
  const shipDateFrom = filters.shipDateFrom;

  return useQuery({
    queryKey: shipmentProcessingKeys.candidates(filters),
    enabled: shipDateFrom !== null,
    queryFn: async () => {
      if (shipDateFrom === null) {
        throw new Error('출하일 시작 없이는 후보 목록을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/logistics/shipment-requests', {
          params: {
            query: {
              shipDateFrom,
              ...(filters.shipDateTo === null ? {} : { shipDateTo: filters.shipDateTo }),
              ...(filters.pickingCompleteOnly ? { pickingCompleteOnly: true } : {}),
              shippableRemainderOnly: true,
              page: filters.page,
              ...(filters.size === undefined || filters.size === SHIPMENT_PROCESSING_PAGE_SIZE
                ? {}
                : { size: filters.size }),
            },
          },
        }),
      );

      return { items: data.items.map(toShipmentRequestCandidate), page: data.page };
    },
  });
};

export const useShipmentRequestDetail = (
  shipmentRequestId: number | null,
): UseQueryResult<ShipmentRequestCandidate> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: shipmentProcessingKeys.detail(shipmentRequestId),
    enabled: shipmentRequestId !== null,
    queryFn: async () => {
      if (shipmentRequestId === null) {
        throw new Error('출하작업지시를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return toShipmentRequestCandidate(
        await runRequest(() =>
          client.GET('/logistics/shipment-requests/{shipmentRequestId}', {
            params: { path: { shipmentRequestId } },
          }),
        ),
      );
    },
  });
};
