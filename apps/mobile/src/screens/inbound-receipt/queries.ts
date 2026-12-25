import type {
  ApiClient,
  InboundLot,
  InboundLotClosed,
  InboundLotDetail,
  InboundLotReceiveResult,
} from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import {
  expectedSuppliersOf,
  type ExpectedLine,
  type ExpectedOrder,
  type ExpectedSupplier,
} from './expected';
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
const EXPECTED_LINE_PAGE_SIZE = 200;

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

export const readInboundLot = (client: Client, inboundLotId: number): Promise<InboundLotDetail> =>
  runRequest(() =>
    client.GET('/logistics/inbound-lots/{inboundLotId}', {
      params: { path: { inboundLotId } },
    }),
  );

export const useInboundLotDetails = (
  ids: readonly number[],
): ReadonlyMap<number, UseQueryResult<InboundLotDetail>> => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: ids.map((inboundLotId) => ({
      queryKey: inboundLotKeys.detail(inboundLotId),
      queryFn: () => readInboundLot(client, inboundLotId),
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
  lines: (plantId: number, supplierId: number, due: ExpectedDue, today: string) =>
    ['inbound-receipt', 'expected', 'lines', plantId, supplierId, due, today] as const,
};

const dueQueryOf = (due: ExpectedDue, today: string) =>
  due === 'today'
    ? { openOnly: true, expectedReceiptDateFrom: today, expectedReceiptDateTo: today }
    : { overdueOnly: true };

const expectedOrdersOf = async (
  client: Client,
  plantId: number,
  due: ExpectedDue,
  today: string,
): Promise<ExpectedOrder[]> => {
  const orders: ExpectedOrder[] = [];

  for (let page = 1; ; page += 1) {
    const data = await runRequest(() =>
      client.GET('/logistics/purchase-orders', {
        params: {
          query: {
            plantId,
            ...dueQueryOf(due, today),
            sort: 'supplierName,asc',
            page,
            size: PAGE_SIZE,
          },
        },
      }),
    );

    orders.push(...data.items);

    if (data.items.length === 0 || orders.length >= data.page.total) {
      return orders;
    }
  }
};

export const useExpectedSuppliers = (
  plantId: number,
  due: ExpectedDue,
  today: string,
): UseQueryResult<ExpectedSupplier[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: expectedOrderKeys.list(plantId, due, today),
    refetchOnMount: 'always',
    queryFn: () => expectedOrdersOf(client, plantId, due, today),
    select: expectedSuppliersOf,
  });
};

const expectedLinesOf = async (
  client: Client,
  plantId: number,
  supplierId: number,
  due: ExpectedDue,
  today: string,
): Promise<ExpectedLine[]> => {
  const lines: ExpectedLine[] = [];

  for (let page = 1; ; page += 1) {
    const data = await runRequest(() =>
      client.GET('/logistics/purchase-order-lines', {
        params: {
          query: {
            plantId,
            supplierId,
            ...dueQueryOf(due, today),
            page,
            size: EXPECTED_LINE_PAGE_SIZE,
          },
        },
      }),
    );

    lines.push(...data.items);

    if (data.items.length === 0 || lines.length >= data.page.total) {
      return lines;
    }
  }
};

export const useExpectedLines = (
  plantId: number,
  supplierId: number,
  due: ExpectedDue,
  today: string,
): UseQueryResult<ExpectedLine[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: expectedOrderKeys.lines(plantId, supplierId, due, today),
    refetchOnMount: 'always',
    queryFn: () => expectedLinesOf(client, plantId, supplierId, due, today),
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
