import {
  readEveryPage,
  type PickingIssueScan,
  type PickingZoneSelection,
} from '@omf-mes/api-client';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useServerReachable } from '../../patterns/online-status';
import { readCart, type PickingCart } from '../../patterns/picking-cart';
import type { LotPlace } from '../../patterns/place-dialog';
import { runRequest } from '../../patterns/request';
import {
  OPEN_ORDER_STATUS,
  type PickingItem,
  type PickingLine,
  type PickingOrder,
} from './picking';

export const pickingKeys = {
  orders: () => ['picking-orders'] as const,
  waitingOrders: () => ['picking-orders', 'issue-waiting'] as const,
  order: (pickingOrderId: number | null) => ['picking-order', pickingOrderId] as const,
  scannedBags: (workerNo: string | null) => ['picking-scanned-bags', workerNo] as const,
  myPickedItems: (workerNo: string | null) => ['picking-my-items', workerNo] as const,
  stocks: () => ['picking-lot-stock'] as const,
  stock: (lotId: number | null, warehouseId: number | null, locationId: number | null) =>
    ['picking-lot-stock', lotId, warehouseId, locationId] as const,
  places: (lotId: number | null, warehouseId: number | null) =>
    ['picking-lot-stock', 'places', lotId, warehouseId] as const,
};

export const MATERIAL_ISSUE_REQUEST = 'MATERIAL_ISSUE_REQUEST';

const PAGE_SIZE = 100;

const isMaterialIssue = (order: PickingOrder): boolean =>
  order.sourceDocumentTypeCode === MATERIAL_ISSUE_REQUEST;

export const usePickingOrders = (
  issueWaiting = false,
  options: { enabled?: boolean; refetchInterval?: number } = {},
): UseQueryResult<PickingOrder[]> => {
  const { client } = useApiClient();

  return useQuery({
    ...options,
    queryKey: issueWaiting ? pickingKeys.waitingOrders() : pickingKeys.orders(),
    queryFn: async ({ signal }) => {
      const { rows } = await readEveryPage((page) =>
        runRequest(() =>
          client.GET('/logistics/picking-orders', {
            params: {
              query: {
                statusCode: OPEN_ORDER_STATUS,
                wholeLot: false,
                ...(issueWaiting ? { issueWaiting } : {}),
                page,
                size: PAGE_SIZE,
              },
            },
            signal,
          }),
        ),
      );

      return rows.filter(isMaterialIssue);
    },
  });
};

export const useFindWaitingOrders = () => {
  const { client } = useApiClient();

  return async (waitingLotNo: string): Promise<PickingOrder[]> => {
    const { rows } = await readEveryPage((page) =>
      runRequest(() =>
        client.GET('/logistics/picking-orders', {
          params: {
            query: {
              statusCode: OPEN_ORDER_STATUS,
              wholeLot: false,
              waitingLotNo,
              page,
              size: PAGE_SIZE,
            },
          },
        }),
      ),
    );

    return rows.filter(isMaterialIssue);
  };
};

export const useFindCart = () => {
  const { client } = useApiClient();

  return (pickingCartId: number): Promise<PickingCart> => readCart(client, pickingCartId);
};

export interface PickingOrderDetail {
  order: PickingOrder;
  lines: PickingLine[];
  items: PickingItem[];
  zoneSelections: PickingZoneSelection[];
  issueScans: PickingIssueScan[];
}

type PickingOrderResponse = Awaited<ReturnType<typeof fetchPickingOrder>>;

const detailOf = (data: PickingOrderResponse): PickingOrderDetail => ({
  order: data.pickingOrder,
  lines: data.lines,
  items: data.items ?? [],
  zoneSelections: data.zoneSelections ?? [],
  issueScans: data.issueScans ?? [],
});

const isDetailResponse = (
  response: unknown,
  pickingOrderId: number,
): response is PickingOrderResponse => {
  const { pickingOrder, lines, items } = (response ?? {}) as Partial<PickingOrderResponse>;

  return (
    pickingOrder?.pickingOrderId === pickingOrderId && Array.isArray(lines) && Array.isArray(items)
  );
};

export const useApplyPickResponse = (
  pickingOrderId: number | null,
  onApply: (response: PickingOrderResponse) => void,
) => {
  const queryClient = useQueryClient();
  const applied = useRef(new WeakSet<object>());

  return (response: unknown): boolean => {
    if (pickingOrderId === null || !isDetailResponse(response, pickingOrderId)) return false;
    if (applied.current.has(response)) return true;

    const queryKey = pickingKeys.order(pickingOrderId);
    applied.current.add(response);
    void queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<PickingOrderDetail>(queryKey, (previous) => ({
      ...detailOf(response),
      zoneSelections: response.zoneSelections ?? previous?.zoneSelections ?? [],
      issueScans: response.issueScans ?? previous?.issueScans ?? [],
    }));
    onApply(response);

    return true;
  };
};

const fetchPickingOrder = (
  client: ReturnType<typeof useApiClient>['client'],
  pickingOrderId: number,
  signal: AbortSignal,
) =>
  runRequest(() =>
    client.GET('/logistics/picking-orders/{pickingOrderId}', {
      params: { path: { pickingOrderId } },
      signal,
    }),
  );

const readPickingOrder = async (
  ...request: Parameters<typeof fetchPickingOrder>
): Promise<PickingOrderDetail> => detailOf(await fetchPickingOrder(...request));

export const usePickingOrder = (
  pickingOrderId: number | null,
): UseQueryResult<PickingOrderDetail> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: pickingKeys.order(pickingOrderId),
    enabled: pickingOrderId !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: ({ signal }) => {
      if (pickingOrderId === null) {
        throw new Error('요청을 고르기 전에는 라인을 조회하지 않습니다.');
      }

      return readPickingOrder(client, pickingOrderId, signal);
    },
  });
};

export const PICKING_REFRESH_MS = 5_000;

export const useQuietPickingRefresh = (pickingOrderId: number | null, paused: boolean): void => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const reachable = useServerReachable();
  const active = pickingOrderId !== null && reachable && !paused;

  useEffect(() => {
    if (!active) return;

    const queryKey = pickingKeys.order(pickingOrderId);
    const controller = new AbortController();
    let running = false;

    const refresh = async () => {
      if (running || document.visibilityState === 'hidden') return;
      running = true;
      const before = queryClient.getQueryState(queryKey)?.dataUpdatedAt;

      try {
        const latest = await readPickingOrder(client, pickingOrderId, controller.signal);
        const now = queryClient.getQueryState(queryKey);
        if (
          !controller.signal.aborted &&
          now?.fetchStatus === 'idle' &&
          now.dataUpdatedAt === before
        )
          queryClient.setQueryData(queryKey, latest);
      } catch {
        return;
      } finally {
        running = false;
      }
    };

    const timer = window.setInterval(() => void refresh(), PICKING_REFRESH_MS);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [active, client, pickingOrderId, queryClient]);
};

const PREFETCH_FRESH_MS = 60_000;

export const usePrefetchPickingOrder = (pickingOrderId: number | null): void => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (pickingOrderId === null) return;
    void queryClient.prefetchQuery({
      queryKey: pickingKeys.order(pickingOrderId),
      queryFn: ({ signal }) => readPickingOrder(client, pickingOrderId, signal),
      staleTime: PREFETCH_FRESH_MS,
    });
  }, [client, queryClient, pickingOrderId]);
};

export const useLotStock = (
  lotId: number | null,
  place: { warehouseId: number; locationId?: number } | null = null,
): UseQueryResult<{ qty: number; locationId: number | null } | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: pickingKeys.stock(lotId, place?.warehouseId ?? null, place?.locationId ?? null),
    enabled: lotId !== null,
    staleTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      if (lotId === null) {
        throw new Error('LOT 을 확인하기 전에는 재고를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: {
            query:
              place === null
                ? { lotId, groupBy: 'LOT', size: PAGE_SIZE }
                : {
                    lotId,
                    groupBy: 'LOCATION',
                    warehouseId: place.warehouseId,
                    size: PAGE_SIZE,
                  },
          },
          signal,
        }),
      );

      if (data.page.total > data.items.length) throw new Error('Incomplete stock locations');
      const matching = data.items.filter(
        (balance) => balance.lotId === lotId && balance.onHandQty > 0,
      );
      const preferred = matching.filter((balance) => balance.locationId === place?.locationId);
      const rows = preferred.length > 0 ? preferred : matching;
      if (place !== null && new Set(rows.map((row) => row.locationId)).size > 1) {
        throw new Error('Ambiguous stock location');
      }

      return rows.length === 0
        ? null
        : {
            qty: rows.reduce((total, row) => total + row.onHandQty, 0),
            locationId: rows[0]?.locationId ?? null,
          };
    },
  });
};

export const useLotPlaces = (
  lotId: number | null,
  warehouseId: number | null,
): UseQueryResult<LotPlace[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: pickingKeys.places(lotId, warehouseId),
    enabled: lotId !== null && warehouseId !== null,
    staleTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      if (lotId === null || warehouseId === null) {
        throw new Error('LOT 을 확인하기 전에는 재고를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: { query: { lotId, warehouseId, groupBy: 'LOCATION', size: PAGE_SIZE } },
          signal,
        }),
      );

      if (data.page.total > data.items.length) throw new Error('Incomplete stock locations');

      const places = new Map<number, LotPlace>();
      for (const balance of data.items) {
        const { locationId } = balance;
        if (balance.lotId !== lotId || locationId === null || locationId === undefined) continue;
        places.set(locationId, {
          locationId,
          locationCode: balance.locationCode ?? '',
          qty: (places.get(locationId)?.qty ?? 0) + balance.availableQty,
          shortageQty: (places.get(locationId)?.shortageQty ?? 0) + (balance.shortageQty ?? 0),
        });
      }

      return [...places.values()].filter((place) => place.qty > 0 || place.shortageQty > 0);
    },
  });
};

export const useLocationItemStock = (
  itemId: number,
  warehouseId: number,
  locationId: number,
): UseQueryResult<number> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...pickingKeys.stocks(), 'item', itemId, warehouseId, locationId],
    staleTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: {
            query: { itemId, warehouseId, locationId, groupBy: 'LOCATION', size: PAGE_SIZE },
          },
          signal,
        }),
      );

      if (data.page.total > data.items.length) throw new Error('Incomplete stock locations');

      return data.items
        .filter((each) => each.itemId === itemId && each.locationId === locationId)
        .reduce((sum, each) => sum + each.onHandQty, 0);
    },
  });
};
