import type { components } from '@omf-mes/api-client';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import type { PcPageAt } from '../../patterns/pop-pc';
import { runRequest } from '../../patterns/request';
import type { Period } from '../pop-work-history/period';

export type Shipment = components['schemas']['Shipment'];
export type ShipmentLotAllocation = components['schemas']['ShipmentLotAllocation'];

export interface ShipmentPage {
  items: Shipment[];
  total: number;
}

const ALL_KEY = ['pop-shipment-history'] as const;

export const shipmentHistoryKeys = {
  all: ALL_KEY,
  list: (period: Period, q: string) => [...ALL_KEY, 'list', period.from, period.to, q] as const,
  detail: (shipmentId: number) => [...ALL_KEY, 'detail', shipmentId] as const,
};

export const LIST_SIZE = 30;

const fetchShipments = async (
  client: ReturnType<typeof useApiClient>['client'],
  period: Period,
  q: string,
  { page, size }: { page: number; size: number },
  signal?: AbortSignal,
): Promise<ShipmentPage> => {
  const data = await runRequest(() =>
    client.GET('/logistics/shipments', {
      params: {
        query: {
          shipDateFrom: period.from,
          shipDateTo: period.to,
          ...(q === '' ? {} : { q }),
          sort: 'shippedAtDesc',
          page,
          size,
        },
      },
      signal,
    }),
  );

  return { items: data.items, total: data.page.total };
};

export const useShipmentHistoryPage = (period: Period, q: string, { page, size }: PcPageAt) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...shipmentHistoryKeys.list(period, q), page, size],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => fetchShipments(client, period, q, { page, size }, signal),
  });
};

export const useShipmentHistory = (period: Period, q: string) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    queryKey: shipmentHistoryKeys.list(period, q),
    placeholderData: keepPreviousData,
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      fetchShipments(client, period, q, { page: pageParam, size: LIST_SIZE }),
    getNextPageParam: (last, pages) =>
      last.items.length > 0 && pages.length * LIST_SIZE < last.total ? pages.length + 1 : undefined,
    select: ({ pages }): ShipmentPage => ({
      items: [
        ...new Map(
          pages.flatMap((page) => page.items).map((row) => [row.shipmentId, row] as const),
        ).values(),
      ],
      total: pages.at(-1)?.total ?? 0,
    }),
  });
};

export const useShipmentDetail = (shipmentId: number | null): UseQueryResult<Shipment> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: shipmentHistoryKeys.detail(shipmentId ?? 0),
    enabled: shipmentId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/shipments/{shipmentId}', {
          params: { path: { shipmentId: shipmentId ?? 0 } },
          signal,
        }),
      ),
  });
};

export interface ShipmentLotRow {
  key: number;
  no: number;
  itemCode: string;
  itemName: string;
  itemSpec?: string | null;
  lotNo: string | null;
  qty: number;
  uomId: number;
  oqcPassed: boolean;
}

export const lotRowsOf = (shipment: Shipment | undefined): ShipmentLotRow[] =>
  [...(shipment?.lines ?? [])]
    .sort((a, b) => a.lineNo - b.lineNo)
    .flatMap((line) => line.allocations ?? [])
    .map((allocation, index) => ({
      key: allocation.shipmentLotAllocationId,
      no: index + 1,
      itemCode: allocation.itemCode,
      itemName: allocation.itemName,
      itemSpec: allocation.itemSpec,
      lotNo: allocation.lotNo ?? null,
      qty: allocation.allocatedQty,
      uomId: allocation.uomId,
      oqcPassed: allocation.oqcPassed,
    }));
