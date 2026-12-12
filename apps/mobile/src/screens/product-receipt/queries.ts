import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { findLot } from '../../patterns/lots';
import { runRequest } from '../../patterns/request';
import {
  IN_PROCESS_WAREHOUSE,
  isStocked,
  type Lot,
  type StockProbeRow,
  type StockedCheck,
  type Warehouse,
} from './receipt';

const PAGE_SIZE = 200;

/** 지난번에 고른 입고 창고를 기기에 적어 두는 자리. */
export const CHOSEN_WAREHOUSE_KEY = 'product-receipt.warehouse';

/** 물건이 들어갈 창고. */
export const useWarehouses = (): UseQueryResult<Warehouse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['product-receipt-warehouses'] as const,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { size: PAGE_SIZE } } }),
      );

      return data.items.filter((warehouse) => warehouse.isActive);
    },
  });
};

/**
 * 스캔값에 맞는 생산 LOT(omf-all-around#293). 포장(인식표 · 상자)을 없애 제품은 생산 LOT 라벨로만 들어온다
 * (사용자 결정 2026-12-03).
 *
 * LOT 번호 정확 일치로 찾고, 양품 실적은 단건 조회(`withProgress=true`)에만 실려 한 번 더 묻는다. 판정에
 * 쓰는 값이라 캐시하지 않는다(공유계약 C-6).
 */
export const useProductLotByNo = (lotNo: string | null): UseQueryResult<Lot | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['product-receipt-lot-scan', lotNo] as const,
    enabled: lotNo !== null && lotNo !== '',
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      if (lotNo === null || lotNo === '') {
        throw new Error('LOT 라벨을 스캔하기 전에는 조회하지 않습니다.');
      }

      const found = await findLot(client, lotNo);

      if (found === null) {
        return null;
      }

      const detail = await runRequest(() =>
        client.GET('/trace/lots/{lotId}', {
          params: { path: { lotId: found.lotId }, query: { withProgress: true } },
        }),
      );

      return detail.lot;
    },
  });
};

/**
 * 담은 LOT 들의 상세.
 *
 * 제조 일시·유효기간과 검사 상태를 여기서 얻는다. 상태는 판정에 쓰는 값이라 캐시하지 않고(목록에서 빼면 버린다),
 * 오프라인에서는 물어볼 수 없어 화면이 그 사실을 적는다. LOT 마다 따로 묻는다(성능 점검 중-6) — 전에는 담은 LOT 전부를 한
 * 키로 물어 스캔할 때마다 지금까지 찍은 LOT 을 모두 다시 받았다(50박스면 1,275번). 하나라도 실패하면 모두 실패로 본다 — 줄
 * 전부가 같은 상태라는 화면 규칙은 그대로다.
 */
export const useLots = (
  lotIds: number[],
): { data: Map<number, Lot> | undefined; isPending: boolean; isError: boolean } => {
  const { client } = useApiClient();

  return useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: ['product-receipt-lot', lotId] as const,
      staleTime: 0,
      gcTime: 0,
      queryFn: async () =>
        (await runRequest(() => client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } })))
          .lot,
    })),
    combine: (results) => {
      const isPending = results.some((result) => result.isPending);
      const isError = results.some((result) => result.isError);
      const found = results.flatMap((result) => (result.data === undefined ? [] : [result.data]));

      return {
        data:
          lotIds.length === 0 || found.length === 0
            ? undefined
            : new Map(found.map((lot) => [lot.lotId, lot])),
        isPending: lotIds.length > 0 && isPending,
        isError,
      };
    },
  });
};

/**
 * 스캔한 위치의 보관 품목(서버 #901). 빈 목록이면 품목을 가리지 않는 위치다.
 *
 * 적치 지시는 입고 응답에서야 생긴다 - 스캔한 위치가 받는 품목인지는 그 전에 알아야 하므로 위치에
 * 직접 묻는다.
 */
export const useLocationItemIds = (locationId: number | null): UseQueryResult<number[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['product-receipt-location-items', locationId] as const,
    enabled: locationId !== null,
    queryFn: async () => {
      if (locationId === null) {
        throw new Error('위치를 스캔하기 전에는 보관 품목을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/locations/{locationId}/items', { params: { path: { locationId } } }),
      );

      return data.items.map((each) => each.itemId);
    },
  });
};

/** 한 LOT 의 잔액 줄은 몇 줄이다. 재공 줄과 창고 줄을 함께 보아야 해서 한 줄만 묻지 않는다. */
const PROBE_SIZE = 50;

/**
 * 재공창고 목록(`inProcess`)이 없으면 아직 판정하지 않는다 — 재공 잔액을 입고로 잘못 볼 수 있다.
 * 창고 목록을 끝내 못 읽었으면 확인하지 못한 것이다.
 */
const verdictOf = (
  result: { isPending: boolean; data?: StockProbeRow[] } | undefined,
  inProcess: ReadonlySet<number> | null,
  warehousesFailed: boolean,
): StockedCheck => {
  if (result === undefined || result.isPending) {
    return 'checking';
  }
  if (result.data === undefined) {
    return 'unknown';
  }
  if (inProcess === null) {
    return warehousesFailed ? 'unknown' : 'checking';
  }

  return isStocked(result.data, inProcess) ? 'stocked' : 'clear';
};

/**
 * 이 LOT 이 이미 재고로 서 있는가.
 *
 * 큐만 보면 다른 단말이 먼저 입고한 것을 놓친다 - 이 화면이 재고를 세우는 지점이라 두 번
 * 서면 같은 제품이 두 벌이 된다. 재공창고에 남은 잔액은 입고 전이다(`isStocked`).
 */
export const useStockedLots = (lotIds: number[]): Map<number, StockedCheck> => {
  const { client } = useApiClient();
  const warehouses = useWarehouses();
  const ids = [...new Set(lotIds)];
  const inProcess =
    warehouses.data === undefined
      ? null
      : new Set(
          warehouses.data
            .filter((each) => each.warehouseTypeCode === IN_PROCESS_WAREHOUSE)
            .map((each) => each.warehouseId),
        );

  return useQueries({
    queries: ids.map((lotId) => ({
      queryKey: ['product-receipt-stocked', lotId] as const,
      /*
       * 공유계약 C-6 - 판정에 쓰는 값은 캐시하지 않는다. 다른 단말의 입고는 이 화면 밖에서
       * 일어나므로 조금 전에 없었다는 것이 지금 없다는 뜻이 아니다.
       */
      staleTime: 0,
      gcTime: 0,
      queryFn: async () => {
        const data = await runRequest(() =>
          client.GET('/inventory/balances', { params: { query: { lotId, size: PROBE_SIZE } } }),
        );

        return data.items;
      },
    })),
    combine: (results) =>
      new Map(
        ids.map(
          (lotId, index) =>
            [lotId, verdictOf(results[index], inProcess, warehouses.isError)] as const,
        ),
      ),
  });
};
