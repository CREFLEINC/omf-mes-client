import {
  NETWORK_ERROR,
  normalizeApiError,
  type ApiClient,
  type ApiError,
  type components,
} from '@omf-mes/api-client';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { locationOptionLabel } from '../../patterns/location-label';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { approvalKeyOf } from '../product-disposal-request/mutations';
import { stockAdjustKeys } from '../stock-adjust/queries';
import { balanceKeys, transactionKeys } from './queries';
import type { BalanceFilterQuery } from './filters';
import { lookupKeys } from './lookups';
import { toAdjustRows, type AdjustRow } from './adjust-rows';

type Client = ApiClient['client'];
type InventoryAdjustmentCreate = components['schemas']['InventoryAdjustmentCreate'];
type ApprovalRequestDetail = components['schemas']['ApprovalRequestDetail'];
type InventoryAdjustment = components['schemas']['InventoryAdjustment'];
type InventoryAdjustmentDetail = components['schemas']['InventoryAdjustmentDetailResponse'];
type PageMeta = components['schemas']['PageMeta'];
type PostRequest = components['schemas']['PostRequest'];

export const ADJUST_BALANCE_LIMIT = 200;

export const adjustKeys = {
  all: ['stock-status-adjust'] as const,
  balances: (query: AdjustBalanceQuery) => ['stock-status-adjust', 'balances', query] as const,
  openCount: (warehouseId: number) => ['stock-status-adjust', 'open-count', warehouseId] as const,
  location: (locationId: number) => ['stock-status-adjust', 'location', locationId] as const,
  lot: (lotId: number) => ['stock-status-adjust', 'lot', lotId] as const,
};

export type AdjustBalanceQuery = Omit<BalanceFilterQuery, 'inboundLotId' | 'inboundLotNo'> & {
  itemTypeCode?: string[];
};

export interface AdjustBalances {
  rows: AdjustRow[];
  truncated: boolean;
}

const fetchAdjustBalances = async (
  client: Client,
  query: AdjustBalanceQuery,
): Promise<AdjustBalances> => {
  const data = await runRequest(() =>
    client.GET('/inventory/balances', {
      params: { query: { ...query, groupBy: 'LOCATION', size: ADJUST_BALANCE_LIMIT } },
    }),
  );

  return {
    rows: toAdjustRows(data.items),
    truncated: data.page.total > data.items.length,
  };
};

export const useAdjustBalances = (query: AdjustBalanceQuery | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: adjustKeys.balances(query ?? {}),
    enabled: query !== null,
    staleTime: 0,
    queryFn: () => {
      if (query === null) throw new Error('조정할 대상이 없으면 잔액을 조회하지 않습니다.');

      return fetchAdjustBalances(client, query);
    },
  });
};

export const useNegativeAllowed = (itemIds: readonly number[]): ReadonlyMap<number, boolean> => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(itemIds)];
  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: lookupKeys.itemDetail(itemId),
      queryFn: () =>
        runRequest(() => client.GET('/mdm/items/{itemId}', { params: { path: { itemId } } })),
    })),
  });
  const map = new Map<number, boolean>();

  uniqueIds.forEach((itemId, index) => {
    const item = results[index]?.data?.item;

    if (item !== undefined) map.set(itemId, item.negativeStockAllowed);
  });

  return map;
};

export const useHasOpenCount = (warehouseId: number | null): boolean => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: adjustKeys.openCount(warehouseId ?? 0),
    enabled: warehouseId !== null,
    queryFn: () => {
      if (warehouseId === null) throw new Error('창고를 모르면 실사를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/inventory/counts', {
          params: { query: { warehouseId, statusCode: 'IN_PROGRESS', size: 1 } },
        }),
      );
    },
  });

  return (query.data?.page.total ?? 0) > 0;
};

export type FollowUp = 'submit' | 'post';

export interface AdjustAndFollowPayload {
  body: InventoryAdjustmentCreate;
  followUp: { kind: 'submit'; reason: string } | { kind: 'post'; post: PostRequest };
}

export interface AdjustAndFollowResult {
  inventoryAdjustmentId: number;
  inventoryAdjustmentNo: string;
  followUp: FollowUp;
  followUpError: ApiError | null;
}

export const useAdjustAndFollow = (options: {
  itemTypeCode: string[] | undefined;
  onSuccess: (result: AdjustAndFollowResult) => void;
}): MasterWriteResult<AdjustAndFollowPayload> => {
  const { client } = useApiClient();

  return useMasterWrite<AdjustAndFollowPayload, AdjustAndFollowResult>({
    request: async (payload, headers) => {
      const created = await client.POST('/inventory/adjustments', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body:
          options.itemTypeCode === undefined
            ? payload.body
            : { ...payload.body, itemTypeCode: options.itemTypeCode },
      });

      if (created.error !== undefined || created.data === undefined) {
        return { ...created, data: undefined };
      }

      const { inventoryAdjustmentId, inventoryAdjustmentNo } = created.data.inventoryAdjustment;
      const result = (followUpError: ApiError | null): AdjustAndFollowResult => ({
        inventoryAdjustmentId,
        inventoryAdjustmentNo,
        followUp: payload.followUp.kind,
        followUpError,
      });

      try {
        const ifMatch =
          created.response.headers.get('etag') ??
          (
            await client.GET('/inventory/adjustments/{inventoryAdjustmentId}', {
              params: { path: { inventoryAdjustmentId } },
            })
          ).response.headers.get('etag') ??
          '';
        const followHeaders = {
          'Idempotency-Key': approvalKeyOf(headers['Idempotency-Key']),
          'If-Match': ifMatch,
        };
        const followed =
          payload.followUp.kind === 'submit'
            ? await client.POST('/inventory/adjustments/{inventoryAdjustmentId}:request-approval', {
                params: { path: { inventoryAdjustmentId }, header: followHeaders },
                body: { reason: payload.followUp.reason },
              })
            : await client.POST('/inventory/adjustments/{inventoryAdjustmentId}:post', {
                params: { path: { inventoryAdjustmentId }, header: followHeaders },
                body: payload.followUp.post,
              });

        if (!followed.response.ok) {
          return {
            data: result(normalizeApiError(followed.response.status, followed.error)),
            response: created.response,
          };
        }
      } catch {
        return { data: result(NETWORK_ERROR), response: created.response };
      }

      return { data: result(null), response: created.response };
    },
    etagPath: null,
    invalidateKeys: [
      stockAdjustKeys.history,
      balanceKeys.all,
      transactionKeys.listAll,
      adjustKeys.all,
    ],
    knownFields: ['reasonCode'],
    keyLifetime: 'until-applied',
    onSuccess: options.onSuccess,
  });
};

export interface AdjustHistoryQuery {
  warehouseId?: number;
  locationId?: number;
  itemId?: number;
  lotId?: number;
  statusCode?: 'REGISTERED';
  itemTypeCode?: string[];
  sort?: `${'inventoryAdjustmentNo' | 'reasonCode' | 'adjustedAt'},${'asc' | 'desc'}`;
  page?: number;
  size?: number;
}

const historyListKey = (query: AdjustHistoryQuery) =>
  [...stockAdjustKeys.history, 'status-list', query] as const;
const historyDetailKey = (inventoryAdjustmentId: number | null) =>
  [...stockAdjustKeys.history, 'status-detail', inventoryAdjustmentId] as const;

export interface AdjustHistoryList {
  items: InventoryAdjustment[];
  page: PageMeta;
}

export const useAdjustHistoryList = (query: AdjustHistoryQuery | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: historyListKey(query ?? {}),
    enabled: query !== null,
    queryFn: async (): Promise<AdjustHistoryList> => {
      if (query === null) throw new Error('고른 재고가 없으면 조정 이력을 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/inventory/adjustments', { params: { query } }),
      );

      return { items: data.items, page: data.page };
    },
  });
};

export const useAdjustHistoryDetail = (inventoryAdjustmentId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: historyDetailKey(inventoryAdjustmentId),
    enabled: inventoryAdjustmentId !== null,
    queryFn: (): Promise<InventoryAdjustmentDetail> => {
      if (inventoryAdjustmentId === null) throw new Error('고른 전표가 없습니다.');

      return runRequest(() =>
        client.GET('/inventory/adjustments/{inventoryAdjustmentId}', {
          params: { path: { inventoryAdjustmentId } },
        }),
      );
    },
  });
};

export type ApprovalState =
  | { kind: 'none' }
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'ready'; detail: ApprovalRequestDetail };

export const useApprovalStates = (
  approvalRequestIds: readonly (number | null)[],
): ReadonlyMap<number, ApprovalState> => {
  const { client } = useApiClient();
  const ids = [...new Set(approvalRequestIds.filter((id): id is number => id !== null))];
  const results = useQueries({
    queries: ids.map((approvalRequestId) => ({
      queryKey: [...stockAdjustKeys.history, 'approval', approvalRequestId] as const,
      queryFn: () =>
        runRequest(() =>
          client.GET('/app/approval-requests/{approvalRequestId}', {
            params: { path: { approvalRequestId } },
          }),
        ),
    })),
  });

  return new Map(
    ids.map((id, index): [number, ApprovalState] => {
      const result = results[index];

      if (result === undefined || result.isPending) return [id, { kind: 'loading' }];
      if (result.data === undefined) return [id, { kind: 'failed' }];

      return [id, { kind: 'ready', detail: result.data }];
    }),
  );
};

export const approvalStateOf = (
  states: ReadonlyMap<number, ApprovalState>,
  approvalRequestId: number | null | undefined,
): ApprovalState =>
  approvalRequestId === null || approvalRequestId === undefined
    ? { kind: 'none' }
    : (states.get(approvalRequestId) ?? { kind: 'loading' });

export const useLineNames = (
  locationIds: readonly number[],
  lotIds: readonly number[],
): { locations: ReadonlyMap<number, string>; lots: ReadonlyMap<number, string> } => {
  const { client } = useApiClient();
  const uniqueLocations = [...new Set(locationIds)];
  const uniqueLots = [...new Set(lotIds)];
  const locationResults = useQueries({
    queries: uniqueLocations.map((locationId) => ({
      queryKey: adjustKeys.location(locationId),
      staleTime: Infinity,
      queryFn: () =>
        runRequest(() =>
          client.GET('/mdm/locations/{locationId}', { params: { path: { locationId } } }),
        ),
    })),
  });
  const lotResults = useQueries({
    queries: uniqueLots.map((lotId) => ({
      queryKey: adjustKeys.lot(lotId),
      staleTime: Infinity,
      queryFn: () =>
        runRequest(() => client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } })),
    })),
  });
  const locations = new Map<number, string>();
  const lots = new Map<number, string>();

  uniqueLocations.forEach((id, index) => {
    const data = locationResults[index]?.data;

    if (data !== undefined) locations.set(id, locationOptionLabel(data.location));
  });
  uniqueLots.forEach((id, index) => {
    const data = lotResults[index]?.data;

    if (data !== undefined) lots.set(id, data.lot.lotNo);
  });

  return { locations, lots };
};
