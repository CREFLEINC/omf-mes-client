import type { components } from '@omf-mes/api-client';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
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
  list: (period: Period, q: string, page: number, size: number) =>
    [...ALL_KEY, 'list', period.from, period.to, q, page, size] as const,
  detail: (shipmentId: number) => [...ALL_KEY, 'detail', shipmentId] as const,
};

/**
 * 이 단말 공장의 출하 — 출하 날짜(공장 날짜, 양 끝 포함)로 묻는다. 목록 줄에는 품목 · LOT 이 없다(상세에서 읽는다).
 */
export const useShipmentHistory = (
  period: Period,
  q: string,
  page: number,
  size: number,
): UseQueryResult<ShipmentPage> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: shipmentHistoryKeys.list(period, q, page, size),
    placeholderData: keepPreviousData,
    queryFn: async () => {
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
        }),
      );

      return { items: data.items, total: data.page.total };
    },
  });
};

/** 출하 한 건 — 품목 줄과 LOT 배분까지. */
export const useShipmentDetail = (shipmentId: number | null): UseQueryResult<Shipment> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: shipmentHistoryKeys.detail(shipmentId ?? 0),
    enabled: shipmentId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/logistics/shipments/{shipmentId}', {
          params: { path: { shipmentId: shipmentId ?? 0 } },
        }),
      ),
  });
};

export interface ShipmentLotRow {
  key: number;
  no: number;
  itemCode: string;
  itemName: string;
  lotNo: string | null;
  qty: number;
  uomId: number;
  oqcPassed: boolean;
}

/** 출하 LOT 표의 줄 — 품목 줄 차례, 그 안에서는 배분 차례 그대로. */
export const lotRowsOf = (shipment: Shipment | undefined): ShipmentLotRow[] =>
  [...(shipment?.lines ?? [])]
    .sort((a, b) => a.lineNo - b.lineNo)
    .flatMap((line) => line.allocations ?? [])
    .map((allocation, index) => ({
      key: allocation.shipmentLotAllocationId,
      no: index + 1,
      itemCode: allocation.itemCode,
      itemName: allocation.itemName,
      lotNo: allocation.lotNo ?? null,
      qty: allocation.allocatedQty,
      uomId: allocation.uomId,
      oqcPassed: allocation.oqcPassed,
    }));
