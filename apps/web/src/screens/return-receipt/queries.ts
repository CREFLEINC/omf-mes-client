import {
  useMutation,
  useQuery,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import type { ShipmentListQuery } from './filters';
import {
  toShipmentRow,
  type GoodsReceiptCreate,
  type GoodsReceiptDetailResponse,
  type Lot,
  type PageMeta,
  type Shipment,
  type ShipmentRow,
} from './types';

const ROOT = 'return-receipt';

export const returnReceiptKeys = {
  all: [ROOT] as const,
  list: (query: ShipmentListQuery | null) =>
    [ROOT, 'shipments', query === null ? null : { ...query }] as const,
  detail: (shipmentId: number | null) => [ROOT, 'shipment', shipmentId] as const,
};

export interface ShipmentListResult {
  items: ShipmentRow[];
  page: PageMeta;
}

export const useShipmentList = (
  query: ShipmentListQuery | null,
): UseQueryResult<ShipmentListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: returnReceiptKeys.list(query),
    enabled: query !== null,
    queryFn: async ({ signal }) => {
      if (query === null) throw new Error('기간 없이는 출하를 조회하지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/logistics/shipments', { params: { query }, signal }),
      );

      return { items: data.items.map(toShipmentRow), page: data.page };
    },
  });
};

export const useShipmentDetail = (shipmentId: number | null): UseQueryResult<Shipment> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: returnReceiptKeys.detail(shipmentId),
    enabled: shipmentId !== null,
    queryFn: ({ signal }) => {
      if (shipmentId === null) throw new Error('출하를 고르기 전에는 상세를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/logistics/shipments/{shipmentId}', {
          params: { path: { shipmentId } },
          signal,
        }),
      );
    },
  });
};

export const useFindLot = (): UseMutationResult<Lot | null, unknown, string> => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: async (lotNo: string) => {
      const data = await runRequest(() =>
        client.GET('/trace/lots', { params: { query: { lotNo, size: 5 } } }),
      );

      return data.items.find((lot) => lot.lotNo === lotNo) ?? null;
    },
  });
};

const POST_FORM_FIELDS = ['reasonCode', 'remarks', 'warehouseId', 'destinationLocationId'] as const;

export const useReturnReceiptPost = (
  onSuccess: (created: GoodsReceiptDetailResponse) => void,
): MasterWriteResult<GoodsReceiptCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<GoodsReceiptCreate, GoodsReceiptDetailResponse>({
    request: (body, headers) =>
      client.POST('/logistics/goods-receipts', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [returnReceiptKeys.all],
    knownFields: POST_FORM_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess,
  });
};
