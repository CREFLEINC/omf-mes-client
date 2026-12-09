import type { components } from '@omf-mes/api-client';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';

type Client = ReturnType<typeof useApiClient>['client'];

export type Balance = components['schemas']['InventoryBalance'];
export type BalanceSummary = components['schemas']['InventoryBalanceSummary'];
export type Warehouse = components['schemas']['Warehouse'];
export type Location = components['schemas']['Location'];

/** 오른쪽 표는 한 번에 받는다 — 한 품목 · 한 위치의 LOT 줄은 많지 않다. 넘으면 앞 쪽만 보인다. */
export const DETAIL_SIZE = 200;

/** 이 화면이 쓰는 조회와 캐시 키. 이 화면이 소유한다. */
export const popStockKeys = {
  all: ['pop-stock-inquiry'] as const,
  warehouses: ['pop-stock-inquiry', 'warehouses'] as const,
  uoms: ['pop-stock-inquiry', 'uoms'] as const,
  qualityNames: ['pop-stock-inquiry', 'quality-names'] as const,
  items: (query: ItemQuery) => ['pop-stock-inquiry', 'items', query] as const,
  locations: (query: LocationQuery) => ['pop-stock-inquiry', 'locations', query] as const,
  detail: (query: DetailQuery) => ['pop-stock-inquiry', 'detail', query] as const,
};

export interface Page<T> {
  items: T[];
  total: number;
}

/** 사용 중인 창고 — 같은 공장 것만 온다(서버가 단말 공장으로 거른다). */
export const useWarehouses = (): UseQueryResult<Warehouse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: popStockKeys.warehouses,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { includeInactive: false } } }),
      );

      return data.items;
    },
  });
};

/** 단위 번호 → 코드. 잔액 줄은 단위를 번호로만 준다. */
export const useUomCodes = (): ((uomId: number) => string) => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: popStockKeys.uoms,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/uoms', { params: { query: { includeInactive: true } } }),
      );

      return new Map(data.items.map((uom) => [uom.uomId, uom.uomCode]));
    },
  });

  return (uomId) => query.data?.get(uomId) ?? '';
};

/** 품질 상태 코드 → 이름(관리웹 재고 현황과 같은 코드 그룹 `LOT_STATUS`). 모르면 코드 그대로. */
export const useQualityNames = (): ((code: string) => string) => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: popStockKeys.qualityNames,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: 'LOT_STATUS', includeInactive: true, size: 100 } },
        }),
      );

      return new Map(data.items.map((value) => [value.code, masterName(value, value.codeName)]));
    },
  });

  return (code) => query.data?.get(code) ?? code;
};

export interface ItemQuery {
  warehouseId: number;
  itemId: number | null;
  includeZero: boolean;
  page: number;
  size: number;
}

/** 품목별 왼쪽 표 — 창고의 품목 한 줄씩(`groupBy=ITEM`). */
export const useItemBalances = (
  query: ItemQuery | null,
): UseQueryResult<Page<Balance> & { summary: BalanceSummary }> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: query === null ? [...popStockKeys.all, 'items', 'idle'] : popStockKeys.items(query),
    enabled: query !== null,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      if (query === null) throw new Error('창고를 고르기 전에는 재고를 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: {
            query: {
              groupBy: 'ITEM',
              warehouseId: query.warehouseId,
              ...(query.itemId === null ? {} : { itemId: query.itemId }),
              includeZero: query.includeZero,
              page: query.page,
              size: query.size,
            },
          },
        }),
      );

      return { items: data.items, total: data.page.total, summary: data.summary };
    },
  });
};

export interface LocationQuery {
  warehouseId: number;
  locationCode: string | null;
  page: number;
  size: number;
}

/** 위치별 왼쪽 표 — 창고의 사용 중인 위치. */
export const useLocations = (query: LocationQuery | null): UseQueryResult<Page<Location>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey:
      query === null ? [...popStockKeys.all, 'locations', 'idle'] : popStockKeys.locations(query),
    enabled: query !== null,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      if (query === null) throw new Error('창고를 고르기 전에는 위치를 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: {
            query: {
              warehouseId: query.warehouseId,
              includeInactive: false,
              ...(query.locationCode === null ? {} : { locationCode: query.locationCode }),
              page: query.page,
              size: query.size,
            },
          },
        }),
      );

      return { items: data.items, total: data.page?.total ?? data.items.length };
    },
  });
};

export type DetailQuery =
  | { kind: 'item'; warehouseId: number; itemId: number }
  | { kind: 'location'; warehouseId: number; locationId: number };

/**
 * 오른쪽 표 — 고른 품목의 LOT 과 위치, 또는 고른 위치의 품목과 LOT. 둘 다 가장 잘게 나눈 줄(`groupBy=LOCATION`,
 * 품목 · LOT · 위치 한 줄)이다. 요약(보유 · 가용 · 보류 · LOT 수)은 서버가 거른 전체로 센다.
 */
export const useDetailBalances = (
  query: DetailQuery | null,
): UseQueryResult<Page<Balance> & { summary: BalanceSummary }> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: query === null ? [...popStockKeys.all, 'detail', 'idle'] : popStockKeys.detail(query),
    enabled: query !== null,
    queryFn: async () => {
      if (query === null) throw new Error('고르기 전에는 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: {
            query: {
              groupBy: 'LOCATION',
              warehouseId: query.warehouseId,
              ...(query.kind === 'item'
                ? { itemId: query.itemId }
                : { locationId: query.locationId }),
              page: 1,
              size: DETAIL_SIZE,
            },
          },
        }),
      );

      return { items: data.items, total: data.page.total, summary: data.summary };
    },
  });
};

/** 스캔 값이 무엇인가. */
export type ScanMatch =
  | { kind: 'lot'; lotId: number; lotNo: string; itemId: number }
  | { kind: 'location'; locationId: number; locationCode: string }
  | { kind: 'item'; itemId: number; itemCode: string }
  | { kind: 'none' };

const same = (left: string, right: string): boolean =>
  left.trim().toUpperCase() === right.trim().toUpperCase();

/**
 * 스캔 값 하나를 LOT · 위치 · 품목 중 하나로 찾는다. 셋을 함께 묻고 **LOT → 위치 → 품목** 차례로 정확히 같은 것을 고른다.
 * 위치는 고른 창고 안에서만 찾는다(위치 코드는 창고마다 겹칠 수 있다).
 */
export const resolveScan = async (
  client: Client,
  value: string,
  warehouseId: number | null,
): Promise<ScanMatch> => {
  const [lots, locations, items] = await Promise.all([
    runRequest(() =>
      client.GET('/trace/lots', { params: { query: { lotNo: value, page: 1, size: 2 } } }),
    ),
    warehouseId === null
      ? Promise.resolve({ items: [] as Location[] })
      : runRequest(() =>
          client.GET('/mdm/locations', {
            params: { query: { warehouseId, locationCode: value } },
          }),
        ),
    runRequest(() => client.GET('/mdm/items', { params: { query: { q: value, size: 20 } } })),
  ]);

  const lot = lots.items.find((row) => same(row.lotNo, value));
  if (lot !== undefined) {
    return { kind: 'lot', lotId: lot.lotId, lotNo: lot.lotNo, itemId: lot.itemId };
  }

  const location = locations.items.find((row) => same(row.locationCode, value));
  if (location !== undefined) {
    return {
      kind: 'location',
      locationId: location.locationId,
      locationCode: location.locationCode,
    };
  }

  const item = items.items.find((row) => same(row.itemCode, value));
  if (item !== undefined) return { kind: 'item', itemId: item.itemId, itemCode: item.itemCode };

  return { kind: 'none' };
};
