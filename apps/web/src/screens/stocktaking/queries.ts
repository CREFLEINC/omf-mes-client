import type { ApiClient, components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { useStockScopeItemTypes } from '../../patterns/stock-scope';
import type { CountFilterQuery } from './filters';
import {
  toCountDetailView,
  toCountView,
  type CountDetailView,
  type CountListResult,
} from './types';
import { OPEN_FORM_FIELDS } from './validation';

type Client = ApiClient['client'];

export type CountListQuery = CountFilterQuery & {
  page?: number;
  size?: number;
  itemTypeCode?: string[];
};

const COUNT_LIST_KEY = ['inventory-counts', 'list'] as const;

export const countKeys = {
  lists: COUNT_LIST_KEY,
  list: (query: CountListQuery) => [...COUNT_LIST_KEY, query] as const,
  detail: (inventoryCountId: number | null) =>
    ['inventory-counts', 'detail', inventoryCountId] as const,
  linesOf: (inventoryCountId: number | null) =>
    ['inventory-counts', 'lines', inventoryCountId] as const,
  lines: (inventoryCountId: number | null, locationId: number | null) =>
    ['inventory-counts', 'lines', inventoryCountId, locationId] as const,
};

const fetchInventoryCounts = async (
  client: Client,
  query: CountListQuery,
  signal?: AbortSignal,
): Promise<CountListResult> => {
  const data = await runRequest(() =>
    client.GET('/inventory/counts', { params: { query }, signal }),
  );

  return { items: data.items.map(toCountView), page: data.page };
};

export const useInventoryCounts = (query: CountListQuery): UseQueryResult<CountListResult> => {
  const { client } = useApiClient();
  const itemTypeCode = useStockScopeItemTypes();
  const scoped = itemTypeCode === undefined ? query : { ...query, itemTypeCode };

  return useQuery({
    queryKey: countKeys.list(scoped),
    queryFn: ({ signal }) => fetchInventoryCounts(client, scoped, signal),
  });
};

const fetchInventoryCountDetail = async (
  client: Client,
  inventoryCountId: number,
  signal?: AbortSignal,
): Promise<CountDetailView> => {
  const data = await runRequest(() =>
    client.GET('/inventory/counts/{inventoryCountId}', {
      params: { path: { inventoryCountId } },
      signal,
    }),
  );

  return toCountDetailView(data);
};

export const COUNT_WATCH_INTERVAL_MS = 10_000;

export const useInventoryCountDetail = (
  inventoryCountId: number | null,
  { isWatching = false }: { isWatching?: boolean } = {},
): UseQueryResult<CountDetailView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: countKeys.detail(inventoryCountId),
    enabled: inventoryCountId !== null,
    queryFn: ({ signal }) => {
      if (inventoryCountId === null) {
        throw new Error('실사를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return fetchInventoryCountDetail(client, inventoryCountId, signal);
    },
    ...(isWatching
      ? { refetchInterval: COUNT_WATCH_INTERVAL_MS, refetchOnWindowFocus: 'always' as const }
      : {}),
  });
};

type InventoryCountCreate = components['schemas']['InventoryCountCreate'];
type InventoryCountDetailResponse = components['schemas']['InventoryCountDetailResponse'];
type InventoryCountClose = components['schemas']['InventoryCountClose'];

const detailPathOf = (inventoryCountId: number): string =>
  `/inventory/counts/${String(inventoryCountId)}`;

export interface InventoryCountOpenOptions {
  onSuccess: (detail: CountDetailView) => void;
}

export const useInventoryCountOpen = (
  options: InventoryCountOpenOptions,
): MasterWriteResult<InventoryCountCreate> => {
  const { client } = useApiClient();
  const itemTypeCode = useStockScopeItemTypes();

  return useMasterWrite<InventoryCountCreate, InventoryCountDetailResponse>({
    request: (body, headers) =>
      client.POST('/inventory/counts', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: itemTypeCode === undefined ? body : { ...body, itemTypeCode },
      }),
    etagPath: null,
    invalidateKeys: [countKeys.lists],
    knownFields: OPEN_FORM_FIELDS,
    onSuccess: (data) => {
      options.onSuccess(toCountDetailView(data));
    },
  });
};

export interface InventoryCountCloseOptions {
  inventoryCountId: number | null;
  onSuccess: (detail: CountDetailView) => void;
}

export const useInventoryCountClose = (
  options: InventoryCountCloseOptions,
): MasterWriteResult<InventoryCountClose> => {
  const { client } = useApiClient();
  const { inventoryCountId } = options;

  return useMasterWrite<InventoryCountClose, InventoryCountDetailResponse>({
    request: (body, headers) => {
      const ifMatch = headers['If-Match'];

      if (inventoryCountId === null || ifMatch === undefined) {
        throw new Error('실사와 낙관적 잠금 토큰이 있어야 마감을 보냅니다.');
      }

      return client.POST('/inventory/counts/{inventoryCountId}:close', {
        params: {
          path: { inventoryCountId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'], 'If-Match': ifMatch },
        },
        body,
      });
    },
    etagPath: inventoryCountId === null ? null : detailPathOf(inventoryCountId),
    invalidateKeys: [countKeys.lists, countKeys.detail(inventoryCountId)],
    knownFields: [],
    onSuccess: (data) => {
      options.onSuccess(toCountDetailView(data));
    },
  });
};
