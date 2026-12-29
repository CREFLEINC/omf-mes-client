import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import type { Location } from '../../patterns/locations';
import { findLot, type Lot } from '../../patterns/lots';
import { fetchItem, masterKeys } from '../../patterns/masters';
import { runRequest } from '../../patterns/request';
import { lotRefusalOf, type CountWarehouse, type LotRefusal } from './lot-guard';
import {
  recountBookQtyOf,
  type DraftLine,
  type InventoryCount,
  type InventoryCountLine,
  type InventoryCountSummary,
} from './count';

const PAGE_SIZE = 200;
const ENTRY_SETTLE_MS = 300;
const PARALLEL_PAGES = 4;

type Client = ReturnType<typeof useApiClient>['client'];

const linesKey = (inventoryCountId: number | null, locationId: number | null) =>
  ['physical-count-lines', inventoryCountId, locationId] as const;

const fetchAllLines = async (
  client: Client,
  inventoryCountId: number,
  filter: { locationId: number; itemId?: number; withCurrentQty: true } | { uncountedOnly: true },
  signal?: AbortSignal,
): Promise<InventoryCountLine[]> => {
  const pageOf = (page: number) =>
    runRequest(() =>
      client.GET('/inventory/counts/{inventoryCountId}/lines', {
        params: { path: { inventoryCountId }, query: { ...filter, page, size: PAGE_SIZE } },
        signal,
      }),
    );
  const first = await pageOf(1);
  const rows: InventoryCountLine[] = [...first.items];
  const lastPage = Math.ceil(first.page.total / PAGE_SIZE);

  for (let page = 2; page <= lastPage; page += PARALLEL_PAGES) {
    const count = Math.min(PARALLEL_PAGES, lastPage - page + 1);
    const loaded = await Promise.all(
      Array.from({ length: count }, (_, index) => pageOf(page + index)),
    );

    rows.push(...loaded.flatMap((each) => each.items));
  }

  return rows;
};

export const useOpenCounts = (): UseQueryResult<InventoryCount[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['physical-count-open'] as const,
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/inventory/counts', {
          params: { query: { inProgressOnly: true, size: PAGE_SIZE } },
          signal,
        }),
      );

      return data.items;
    },
  });
};

export const useWarehouseNames = (): UseQueryResult<Map<number, string>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['physical-count-warehouses'] as const,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { size: PAGE_SIZE } }, signal }),
      );

      return new Map(data.items.map((each) => [each.warehouseId, each.warehouseName]));
    },
  });
};

export const useCountLines = (
  inventoryCountId: number | null,
  locationId: number | null,
): UseQueryResult<InventoryCountLine[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: linesKey(inventoryCountId, locationId),
    enabled: inventoryCountId !== null && locationId !== null,
    staleTime: 0,
    gcTime: 0,
    queryFn: () => {
      if (inventoryCountId === null || locationId === null) {
        throw new Error('실사와 위치를 고르기 전에는 라인을 조회하지 않습니다.');
      }

      return fetchAllLines(client, inventoryCountId, { locationId, withCurrentQty: true });
    },
  });
};

export const useReloadCountLines = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return (inventoryCountId: number, locationId: number): Promise<InventoryCountLine[]> =>
    queryClient.fetchQuery({
      queryKey: linesKey(inventoryCountId, locationId),
      staleTime: 0,
      retry: false,
      queryFn: () => fetchAllLines(client, inventoryCountId, { locationId, withCurrentQty: true }),
    });
};

export const useBookQtyAtEntry = () => {
  const { client } = useApiClient();
  const timers = useRef(new Map<string, number>());

  useEffect(() => {
    const running = timers.current;

    return () => {
      running.forEach((timer) => {
        window.clearTimeout(timer);
      });
    };
  }, []);

  return (inventoryCountId: number, line: DraftLine, onFound: (bookQty: number) => void): void => {
    window.clearTimeout(timers.current.get(line.key));
    timers.current.set(
      line.key,
      window.setTimeout(() => {
        timers.current.delete(line.key);
        fetchAllLines(client, inventoryCountId, {
          locationId: line.locationId,
          itemId: line.itemId,
          withCurrentQty: true,
        })
          .then((rows) => {
            const row = rows.find(
              (each) => each.inventoryCountLineId === line.inventoryCountLineId,
            );
            const bookQty = row === undefined ? null : recountBookQtyOf(row);

            if (bookQty !== null) onFound(bookQty);
          })
          .catch(() => undefined);
      }, ENTRY_SETTLE_MS),
    );
  };
};

export type FoundCode =
  | { kind: 'location'; location: Location }
  | { kind: 'lot'; lot: Lot; itemCode: string; refusal: LotRefusal | null }
  | { kind: 'none' };

export const useFindCode = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  /** guard 가 참일 때만(위치를 고르고 목록이 준비됨) 목록에 없는 LOT 을 더해도 되는지 검사한다. */
  return async (warehouseId: number, code: string, guard = true): Promise<FoundCode> => {
    const locations = await runRequest(() =>
      client.GET('/mdm/locations', { params: { query: { warehouseId, locationCode: code } } }),
    );
    const location = locations.items.find((each) => each.locationCode === code);

    if (location !== undefined) return { kind: 'location', location };

    const lot = await findLot(client, code);

    if (lot === null) return { kind: 'none' };

    const item = await queryClient.fetchQuery({
      queryKey: masterKeys.item(lot.itemId),
      queryFn: () => fetchItem(client, lot.itemId),
    });
    if (!guard) return { kind: 'lot', lot, itemCode: item.itemCode, refusal: null };

    // 실사 창고 설정(유형 · 다루는 품목 유형). 받지 못하면 품목 유형 검사만 건너뛴다.
    const warehouse = await queryClient
      .fetchQuery({
        queryKey: ['physical-count-warehouse', warehouseId] as const,
        staleTime: 300_000,
        queryFn: async (): Promise<CountWarehouse> =>
          (
            await runRequest(() =>
              client.GET('/mdm/warehouses/{warehouseId}', { params: { path: { warehouseId } } }),
            )
          ).warehouse,
      })
      .catch(() => null);
    // 목록에 없는 LOT 을 더하기 전에 단말 공장의 모든 창고 재고를 본다 — 확인하지 못하면 더하지 않는다.
    const stocks = await runRequest(() =>
      client.GET('/inventory/balances', {
        params: { query: { lotId: lot.lotId, groupBy: 'LOCATION', size: PAGE_SIZE } },
      }),
    )
      .then((data) =>
        data.page.total > data.items.length
          ? null
          : data.items.map((each) => ({
              warehouseId: each.warehouseId ?? null,
              onHandQty: each.onHandQty,
            })),
      )
      .catch(() => null);
    const refusal: LotRefusal | null =
      stocks === null
        ? { kind: 'stockFailed' }
        : lotRefusalOf({ lot, itemTypeCode: item.itemTypeCode, warehouseId, warehouse, stocks });

    return { kind: 'lot', lot, itemCode: item.itemCode, refusal };
  };
};

export interface UncountedLocation {
  locationId: number;
  locationCode: string;
}

export const useUncountedLocations = (
  inventoryCountId: number | null,
): UseQueryResult<UncountedLocation[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['physical-count-uncounted-locations', inventoryCountId] as const,
    enabled: inventoryCountId !== null,
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      if (inventoryCountId === null) {
        throw new Error('실사를 고르기 전에는 남은 위치를 조회하지 않습니다.');
      }

      const rows = await fetchAllLines(client, inventoryCountId, { uncountedOnly: true }, signal);
      const byCode = new Map<string, UncountedLocation>();

      for (const { locationId, locationCode } of rows) {
        if (locationCode !== undefined && locationCode !== '') {
          byCode.set(locationCode, { locationId, locationCode });
        }
      }

      return [...byCode.values()].sort((left, right) =>
        left.locationCode.localeCompare(right.locationCode),
      );
    },
  });
};

export const useCountSummary = (
  inventoryCountId: number | null,
): UseQueryResult<InventoryCountSummary> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['physical-count-summary', inventoryCountId] as const,
    enabled: inventoryCountId !== null,
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      if (inventoryCountId === null) {
        throw new Error('실사를 고르기 전에는 진행을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/inventory/counts/{inventoryCountId}', {
          params: { path: { inventoryCountId } },
          signal,
        }),
      );

      return data.summary;
    },
  });
};
