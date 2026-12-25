import type {
  ApiClient,
  InboundLot,
  InboundLotClosed,
  InboundLotDetail,
  InboundLotReceiveResult,
} from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';
import {
  useInfiniteQuery,
  useQueries,
  useQuery,
  type InfiniteData,
  type UseInfiniteQueryResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { ExpectedOrder, ExpectedOrderDetail } from './expected';
import { toReceiveBody } from './receipt';

type Client = ApiClient['client'];

export const inboundLotKeys = {
  all: ['inbound-receipt', 'inbound-lot'] as const,
  detail: (inboundLotId: number) => ['inbound-receipt', 'inbound-lot', inboundLotId] as const,
  lists: ['inbound-receipt', 'list'] as const,
  closable: (plantId: number | null) => ['inbound-receipt', 'list', 'closable', plantId] as const,
  reopenable: (plantId: number | null) =>
    ['inbound-receipt', 'list', 'reopenable', plantId] as const,
};

const PAGE_SIZE = 100;

const listOf = async (
  client: Client,
  plantId: number,
  condition: { closable: true } | { reopenable: true },
): Promise<InboundLot[]> => {
  const items: InboundLot[] = [];

  for (let page = 1; ; page += 1) {
    const data = await runRequest(() =>
      client.GET('/logistics/inbound-lots', {
        params: { query: { plantId, ...condition, page, size: PAGE_SIZE } },
      }),
    );

    items.push(...data.items);

    if (data.items.length === 0 || items.length >= data.page.total) {
      return items;
    }
  }
};

export const useClosableLots = (plantId: number | null): UseQueryResult<InboundLot[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inboundLotKeys.closable(plantId),
    enabled: plantId !== null,
    refetchOnMount: 'always',
    queryFn: () => listOf(client, plantId ?? 0, { closable: true }),
  });
};

export const useReopenableLots = (plantId: number | null): UseQueryResult<InboundLot[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inboundLotKeys.reopenable(plantId),
    enabled: plantId !== null,
    refetchOnMount: 'always',
    queryFn: () => listOf(client, plantId ?? 0, { reopenable: true }),
  });
};

export const useInboundLotDetails = (
  ids: readonly number[],
): ReadonlyMap<number, UseQueryResult<InboundLotDetail>> => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: ids.map((inboundLotId) => ({
      queryKey: inboundLotKeys.detail(inboundLotId),
      queryFn: () =>
        runRequest(() =>
          client.GET('/logistics/inbound-lots/{inboundLotId}', {
            params: { path: { inboundLotId } },
          }),
        ),
    })),
  });

  return new Map(
    ids.flatMap((id, index) => {
      const result = results[index];

      return result === undefined ? [] : [[id, result] as const];
    }),
  );
};

export type ExpectedDue = 'today' | 'overdue';

export const expectedOrderKeys = {
  list: (plantId: number, due: ExpectedDue, today: string) =>
    ['inbound-receipt', 'expected', plantId, due, today] as const,
  order: (purchaseOrderId: number) =>
    ['inbound-receipt', 'expected', 'order', purchaseOrderId] as const,
};

const EXPECTED_PAGE_SIZE = 50;

interface ExpectedOrderPage {
  items: ExpectedOrder[];
  page: number;
  total: number;
}

export interface ExpectedOrderList {
  items: ExpectedOrder[];
  total: number;
}

const toExpectedList = (data: InfiniteData<ExpectedOrderPage>): ExpectedOrderList => ({
  items: data.pages.flatMap((each) => each.items),
  total: data.pages[0]?.total ?? 0,
});

export const useExpectedOrders = (
  plantId: number,
  due: ExpectedDue,
  today: string,
): UseInfiniteQueryResult<ExpectedOrderList> => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    queryKey: expectedOrderKeys.list(plantId, due, today),
    refetchOnMount: 'always',
    initialPageParam: 1,
    queryFn: async ({ pageParam }): Promise<ExpectedOrderPage> => {
      const data = await runRequest(() =>
        client.GET('/logistics/purchase-orders', {
          params: {
            query: {
              plantId,
              ...(due === 'today'
                ? { openOnly: true, expectedReceiptDateFrom: today, expectedReceiptDateTo: today }
                : { overdueOnly: true }),
              sort: 'supplierName,asc',
              page: pageParam,
              size: EXPECTED_PAGE_SIZE,
            },
          },
        }),
      );

      return { items: data.items, page: data.page.page, total: data.page.total };
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((count, each) => count + each.items.length, 0);

      return last.items.length > 0 && loaded < last.total ? last.page + 1 : undefined;
    },
    select: toExpectedList,
  });
};

export const useExpectedOrder = (purchaseOrderId: number): UseQueryResult<ExpectedOrderDetail> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: expectedOrderKeys.order(purchaseOrderId),
    refetchOnMount: 'always',
    queryFn: () =>
      runRequest(() =>
        client.GET('/logistics/purchase-orders/{purchaseOrderId}', {
          params: { path: { purchaseOrderId } },
        }),
      ),
  });
};

const headers = (idempotencyKey: string, workerNo: string) => ({
  'Idempotency-Key': idempotencyKey,
  'X-Worker-No': workerNo,
});

export const receiveLot = (
  client: Client,
  lotNo: string,
  now: Date,
  idempotencyKey: string,
  workerNo: string,
): Promise<InboundLotReceiveResult> =>
  runRequest(() =>
    client.POST('/logistics/inbound-lots:receive', {
      params: { header: headers(idempotencyKey, workerNo) },
      body: toReceiveBody(lotNo, now),
    }),
  );

export const unregisterLots = (
  client: Client,
  inboundLotId: number,
  lotIds: number[],
  versionNo: number,
  workerNo: string,
): Promise<InboundLot> =>
  runRequest(() =>
    client.POST('/logistics/inbound-lots/{inboundLotId}:unregister-lots', {
      params: { path: { inboundLotId }, header: headers(createIdempotencyKey(), workerNo) },
      body: { lotIds, versionNo },
    }),
  );

export const closeReceipt = (
  client: Client,
  inboundLotId: number,
  versionNo: number,
  workerNo: string,
): Promise<InboundLotClosed> =>
  runRequest(() =>
    client.POST('/logistics/inbound-lots/{inboundLotId}:close-receipt', {
      params: { path: { inboundLotId }, header: headers(createIdempotencyKey(), workerNo) },
      body: { versionNo, occurredAt: new Date().toISOString() },
    }),
  );

export const reopenReceipt = (
  client: Client,
  inboundLotId: number,
  versionNo: number,
  workerNo: string,
): Promise<InboundLot> =>
  runRequest(() =>
    client.POST('/logistics/inbound-lots/{inboundLotId}:reopen-receipt', {
      params: { path: { inboundLotId }, header: headers(createIdempotencyKey(), workerNo) },
      body: { versionNo },
    }),
  );

export const saveSupplierLotNo = (
  client: Client,
  inboundLotId: number,
  lotIds: number[],
  supplierLotNo: string | null,
  workerNo: string,
) =>
  runRequest(() =>
    client.PATCH('/logistics/inbound-lots/{inboundLotId}/lots/supplier-lot-no', {
      params: { path: { inboundLotId }, header: headers(createIdempotencyKey(), workerNo) },
      body: { lotIds, supplierLotNo },
    }),
  );
