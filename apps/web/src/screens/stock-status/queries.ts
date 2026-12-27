import type { ApiClient } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import type { BusinessPeriodQuery } from './business-period';
import type { BalanceFilterQuery } from './filters';
import type { HistorySortKey, SortQuery } from './sort';
import {
  toBalanceView,
  toLotDetailView,
  toTransactionDetailView,
  toHistoryLineView,
  type BalanceListResult,
  type BalanceView,
  type LotDetailView,
  type TransactionDetailView,
  type HistoryLineListResult,
  type TransactionRef,
} from './types';
import type { GroupByQuery } from './view-axis';

type Client = ApiClient['client'];

export type BalanceListQuery = GroupByQuery &
  Omit<BalanceFilterQuery, 'warehouseId'> &
  SortQuery &
  (
    | { warehouseId: number }
    | { warehouseId?: number; inboundLotNo: string }
    | { warehouseId?: number; plantId: number }
  ) & {
    page?: number;
    size?: number;
    itemTypeCode?: string[];
    plantId?: number;
    finishedItemId?: number;
    q?: string;
  };

export const balanceKeys = {
  all: ['inventory-balances'] as const,
  list: (query: BalanceListQuery | null) => ['inventory-balances', 'list', query] as const,
  whole: (query: BalanceListQuery) => ['inventory-balances', 'whole', query] as const,
};

const fetchBalances = async (
  client: Client,
  query: BalanceListQuery,
  signal?: AbortSignal,
): Promise<BalanceListResult> => {
  const data = await runRequest(() =>
    client.GET('/inventory/balances', { params: { query }, signal }),
  );

  return { items: data.items.map(toBalanceView), page: data.page };
};

export const useBalanceList = (
  query: BalanceListQuery | null,
): UseQueryResult<BalanceListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: balanceKeys.list(query),
    enabled: query !== null,
    queryFn: ({ signal }) => {
      if (query === null) {
        throw new Error('창고를 고르기 전에는 잔액을 조회하지 않습니다.');
      }

      return fetchBalances(client, query, signal);
    },
  });
};

export interface WholeBalances {
  items: BalanceView[];
  truncated: boolean;
}

export const fetchWholeBalances = async (
  client: Client,
  query: BalanceListQuery,
  { maxPages, signal }: { maxPages?: number; signal?: AbortSignal } = {},
): Promise<WholeBalances> => {
  const all = await fetchAllPages(
    (page, size) =>
      runRequest(() =>
        client.GET('/inventory/balances', {
          params: { query: { ...query, page, size } },
          ...(signal === undefined ? {} : { signal }),
        }),
      ),
    maxPages === undefined ? {} : { maxPages },
  );

  return { items: all.items.map(toBalanceView), truncated: all.truncated };
};

const useWholeBalances = <T>(
  query: BalanceListQuery,
  select: (whole: WholeBalances) => T,
  enabled = true,
): UseQueryResult<T> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: balanceKeys.whole(query),
    enabled,
    queryFn: ({ signal }) => fetchWholeBalances(client, query, { signal }),
    select,
  });
};

const itemsOf = (whole: WholeBalances): BalanceView[] => whole.items;
const wholeOf = (whole: WholeBalances): WholeBalances => whole;

export const useAllBalances = (query: BalanceListQuery): UseQueryResult<BalanceView[]> =>
  useWholeBalances(query, itemsOf);

export const useAllBalancesWithTruncation = (
  query: BalanceListQuery,
  options: { enabled?: boolean } = {},
): UseQueryResult<WholeBalances> => useWholeBalances(query, wholeOf, options.enabled ?? true);

export const lotKeys = {
  detail: (lotId: number | null) => ['stock-status-lot-detail', lotId] as const,
};

const fetchLotDetail = async (
  client: Client,
  lotId: number,
  signal?: AbortSignal,
): Promise<LotDetailView> => {
  const data = await runRequest(() =>
    client.GET('/trace/lots/{lotId}', { params: { path: { lotId } }, signal }),
  );

  return toLotDetailView(data);
};

export const useLotDetail = (lotId: number | null): UseQueryResult<LotDetailView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lotKeys.detail(lotId),
    enabled: lotId !== null,
    queryFn: ({ signal }) => {
      if (lotId === null) {
        throw new Error('LOT을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return fetchLotDetail(client, lotId, signal);
    },
  });
};

export type TransactionListQuery = BusinessPeriodQuery & {
  lotId?: number;
  itemId?: number;
  plantId?: number;
  warehouseId?: number;
  locationId?: number;
  excludeLotRestructure?: true;
  sort?: HistorySortKey;
  page?: number;
  size?: number;
};

export const transactionKeys = {
  listAll: ['stock-status-transactions', 'list'] as const,
  list: (query: TransactionListQuery | null) =>
    ['stock-status-transactions', 'list', query] as const,
  detail: (ref: TransactionRef | null) => ['stock-status-transactions', 'detail', ref] as const,
};

const fetchTransactions = async (
  client: Client,
  query: TransactionListQuery,
  signal?: AbortSignal,
): Promise<HistoryLineListResult> => {
  const data = await runRequest(() =>
    client.GET('/inventory/transaction-lines', { params: { query }, signal }),
  );

  return { items: data.items.map(toHistoryLineView), page: data.page };
};

export const useTransactionList = (
  query: TransactionListQuery | null,
): UseQueryResult<HistoryLineListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: transactionKeys.list(query),
    enabled: query !== null,
    queryFn: ({ signal }) => {
      if (query === null) {
        throw new Error('영업일 범위가 없으면 수불 이력을 조회하지 않습니다.');
      }

      return fetchTransactions(client, query, signal);
    },
  });
};

const fetchTransactionDetail = async (
  client: Client,
  ref: TransactionRef,
  signal?: AbortSignal,
): Promise<TransactionDetailView> => {
  const data = await runRequest(() =>
    client.GET('/inventory/transactions/{businessDate}/{inventoryTransactionId}', {
      params: {
        path: { businessDate: ref.businessDate, inventoryTransactionId: ref.transactionId },
      },
      signal,
    }),
  );

  return toTransactionDetailView(data);
};

export const useTransactionDetail = (
  ref: TransactionRef | null,
): UseQueryResult<TransactionDetailView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: transactionKeys.detail(ref),
    enabled: ref !== null,
    queryFn: ({ signal }) => {
      if (ref === null) {
        throw new Error('거래를 고르기 전에는 라인을 조회하지 않습니다.');
      }

      return fetchTransactionDetail(client, ref, signal);
    },
  });
};
