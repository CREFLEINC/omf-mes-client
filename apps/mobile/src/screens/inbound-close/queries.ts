import type { InboundLot, InboundLotClosed, InboundLotDetail } from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type Client = ReturnType<typeof useApiClient>['client'];

export const inboundCloseKeys = {
  all: ['inbound-close'] as const,
  closable: (plantId: number | null) => ['inbound-close', 'closable', plantId] as const,
  reopenable: (plantId: number | null) => ['inbound-close', 'reopenable', plantId] as const,
  detail: (id: number | null) => ['inbound-close', 'detail', id] as const,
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
    queryKey: inboundCloseKeys.closable(plantId),
    enabled: plantId !== null,
    refetchOnMount: 'always',
    queryFn: () => listOf(client, plantId ?? 0, { closable: true }),
  });
};

export const useReopenableLots = (plantId: number | null): UseQueryResult<InboundLot[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inboundCloseKeys.reopenable(plantId),
    enabled: plantId !== null,
    refetchOnMount: 'always',
    queryFn: () => listOf(client, plantId ?? 0, { reopenable: true }),
  });
};

export const useInboundLotDetail = (
  inboundLotId: number | null,
): UseQueryResult<InboundLotDetail> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inboundCloseKeys.detail(inboundLotId),
    enabled: inboundLotId !== null,
    refetchOnMount: 'always',
    queryFn: () =>
      runRequest(() =>
        client.GET('/logistics/inbound-lots/{inboundLotId}', {
          params: { path: { inboundLotId: inboundLotId ?? 0 } },
        }),
      ),
  });
};

const headers = (workerNo: string) => ({
  'Idempotency-Key': createIdempotencyKey(),
  'X-Worker-No': workerNo,
});

export const unregisterLots = (
  client: Client,
  inboundLotId: number,
  body: { lotIds: number[]; versionNo: number },
  workerNo: string,
): Promise<InboundLot> =>
  runRequest(() =>
    client.POST('/logistics/inbound-lots/{inboundLotId}:unregister-lots', {
      params: { path: { inboundLotId }, header: headers(workerNo) },
      body,
    }),
  );

export const closeReceipt = (
  client: Client,
  inboundLotId: number,
  versionNo: number,
  workerNo: string,
  now: Date = new Date(),
): Promise<InboundLotClosed> =>
  runRequest(() =>
    client.POST('/logistics/inbound-lots/{inboundLotId}:close-receipt', {
      params: { path: { inboundLotId }, header: headers(workerNo) },
      body: { versionNo, occurredAt: now.toISOString() },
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
      params: { path: { inboundLotId }, header: headers(workerNo) },
      body: { versionNo },
    }),
  );
