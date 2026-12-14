import { createIdempotencyKey, type ApiError } from '@omf-mes/api-client';
import { useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { codeValueName } from '../../patterns/master-name';
import { runRequest, toApiError } from '../../patterns/request';
import { useStockScopeItemTypes } from '../../patterns/stock-scope';
import { fetchVarianceLines, stockAdjustKeys } from '../stock-adjust/queries';
import type { LineDrafts } from '../stocktaking/line-draft';
import { countKeys } from '../stocktaking/queries';
import { toCountView, type CountDetailView, type CountListResult } from '../stocktaking/types';
import {
  fetchAllCountLines,
  hasForeignChange,
  planLocationSave,
  toCurrentBooks,
  type CountLine,
  type CurrentBooks,
  type CountLineFilter,
  type CountLineSet,
  type LineStarts,
  type UomScaleOf,
} from './count-lines';
import { adjustKeys } from './adjust-queries';
import { lookupKeys, type ReferenceState } from './lookups';
import { balanceKeys, fetchWholeBalances } from './queries';

export interface WarehouseCountQuery {
  warehouseId: number;
  plannedDateFrom?: string;
  plannedDateTo?: string;
  inProgressOnly?: true;
  sort?: CountSortKey;
  page?: number;
  size?: number;
}

export type CountSortKey = 'plannedDate,asc' | 'plannedDate,desc';
export const DEFAULT_COUNT_SORT: CountSortKey = 'plannedDate,desc';

export const useWarehouseCounts = (
  query: WarehouseCountQuery | null,
): UseQueryResult<CountListResult> => {
  const { client } = useApiClient();
  const itemTypeCode = useStockScopeItemTypes();
  const scoped =
    query === null ? null : itemTypeCode === undefined ? query : { ...query, itemTypeCode };

  return useQuery({
    queryKey: countKeys.list(scoped ?? { warehouseId: 0 }),
    enabled: scoped !== null,
    queryFn: async () => {
      if (scoped === null) throw new Error('창고를 고르기 전에는 실사 목록을 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/inventory/counts', { params: { query: scoped } }),
      );

      return { items: data.items.map(toCountView), page: data.page };
    },
  });
};

const IN_PROGRESS_PAGE_SIZE = 100;

export interface InProgressWarehouses {
  all: ReadonlySet<number>;
  blind: ReadonlySet<number>;
}

export const useInProgressWarehouseIds = (
  enabled: boolean,
): UseQueryResult<InProgressWarehouses> => {
  const { client } = useApiClient();
  const itemTypeCode = useStockScopeItemTypes();

  return useQuery({
    queryKey: [...countKeys.lists, 'in-progress-warehouses', itemTypeCode ?? null] as const,
    enabled,
    queryFn: async () => {
      const all = new Set<number>();
      const blind = new Set<number>();
      let seen = 0;

      for (let page = 1; ; page += 1) {
        const data = await runRequest(() =>
          client.GET('/inventory/counts', {
            params: {
              query: {
                inProgressOnly: true,
                page,
                size: IN_PROGRESS_PAGE_SIZE,
                ...(itemTypeCode === undefined ? {} : { itemTypeCode }),
              },
            },
          }),
        );

        for (const count of data.items) {
          all.add(count.warehouseId);
          if (count.blindCount) blind.add(count.warehouseId);
        }
        seen += data.items.length;

        if (seen >= data.page.total || data.items.length === 0) break;
      }

      return { all, blind };
    },
  });
};

const lineSetKey = (inventoryCountId: number | null, filter: CountLineFilter | null) =>
  [...countKeys.linesOf(inventoryCountId), 'all', filter] as const;

export const useCountLineSet = (
  inventoryCountId: number | null,
  filter: CountLineFilter | null,
): UseQueryResult<CountLineSet> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lineSetKey(inventoryCountId, filter),
    enabled: inventoryCountId !== null && filter !== null,
    queryFn: () => {
      if (inventoryCountId === null || filter === null) {
        throw new Error('실사와 대상을 고르기 전에는 줄을 조회하지 않습니다.');
      }

      return fetchAllCountLines(client, inventoryCountId, filter);
    },
  });
};

export const useCountLineSets = (
  inventoryCountId: number | null,
  filters: readonly CountLineFilter[],
): ReadonlyMap<string, CountLine[]> => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: filters.map((filter) => ({
      queryKey: lineSetKey(inventoryCountId, filter),
      enabled: inventoryCountId !== null,
      queryFn: () => {
        if (inventoryCountId === null)
          throw new Error('실사를 고르기 전에는 줄을 조회하지 않습니다.');

        return fetchAllCountLines(client, inventoryCountId, filter);
      },
    })),
  });

  const byFilter = new Map<string, CountLine[]>();

  filters.forEach((filter, index) => {
    const data = results[index]?.data;

    if (data !== undefined) byFilter.set(countFilterKey(filter), data.items);
  });

  return byFilter;
};

export const countFilterKey = (filter: CountLineFilter): string =>
  'locationId' in filter
    ? `loc:${String(filter.locationId)}`
    : 'itemId' in filter
      ? `item:${String(filter.itemId)}`
      : 'whole';

const ADJUSTMENT_PAGE_SIZE = 100;
const POSTED = 'POSTED';

export const postedCountLineKeys = {
  of: (inventoryCountId: number | null) =>
    ['inventory-counts', 'posted-lines', inventoryCountId] as const,
};

export const usePostedCountLines = (
  inventoryCountId: number | null,
): UseQueryResult<ReadonlySet<number>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: postedCountLineKeys.of(inventoryCountId),
    enabled: inventoryCountId !== null,
    queryFn: async () => {
      if (inventoryCountId === null)
        throw new Error('실사를 고르기 전에는 조정을 조회하지 않습니다.');

      const posted: number[] = [];

      for (let page = 1; ; page += 1) {
        const data = await runRequest(() =>
          client.GET('/inventory/adjustments', {
            params: {
              query: { inventoryCountId, statusCode: POSTED, page, size: ADJUSTMENT_PAGE_SIZE },
            },
          }),
        );

        for (const adjustment of data.items) {
          if (adjustment.statusCode === POSTED) posted.push(adjustment.inventoryAdjustmentId);
        }

        if (data.items.length === 0 || page * ADJUSTMENT_PAGE_SIZE >= data.page.total) break;
      }

      const lineLists = await Promise.all(
        posted.map((inventoryAdjustmentId) =>
          runRequest(() =>
            client.GET('/inventory/adjustments/{inventoryAdjustmentId}/lines', {
              params: { path: { inventoryAdjustmentId } },
            }),
          ),
        ),
      );

      return new Set(
        lineLists.flatMap((list) =>
          list.items.flatMap((line) =>
            typeof line.inventoryCountLineId === 'number' ? [line.inventoryCountLineId] : [],
          ),
        ),
      );
    },
  });
};

const COUNT_STATUS_GROUP = 'INVENTORY_COUNT_STATUS';

export const useCountStatusNames = (): ReadonlyMap<string, string> => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: ['stocktaking-lookups', 'code-values', COUNT_STATUS_GROUP],
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: { codeGroupCode: COUNT_STATUS_GROUP, includeInactive: true, size: 100 },
          },
        }),
      );

      return new Map(
        data.items.map((item) => [item.code, codeValueName(COUNT_STATUS_GROUP, item)]),
      );
    },
  });

  return query.data ?? NO_NAMES;
};

const NO_NAMES: ReadonlyMap<string, string> = new Map();

export interface LocationSaveResult {
  locationId: number;
  ok: boolean;
  reason?: string;
  error?: ApiError;
}

export interface CountSaveInput {
  locationIds: readonly number[];
  drafts: LineDrafts;
  isBlind: boolean;
  starts: LineStarts;
  currentBooks?: CurrentBooks;
  warehouseId?: number;
}

export interface CountSaveOutcome {
  results: LocationSaveResult[];
  savedLineIds: number[];
}

export interface CountLocationSave {
  save: (input: CountSaveInput) => Promise<CountSaveOutcome>;
  isSaving: boolean;
}

const FOREIGN_CHANGE: ApiError = {
  kind: 'conflict',
  cause: 'user',
  message: messages.conflict.user,
};

export const useCountLocationSave = (inventoryCountId: number | null): CountLocationSave => {
  const { client, etags } = useApiClient();
  const queryClient = useQueryClient();
  const [isSaving, setSaving] = useState(false);

  const freshBooksAt = async (
    locationId: number,
    lines: readonly CountLine[],
    cachedBooks: CurrentBooks | undefined,
    warehouseId: number | undefined,
  ): Promise<CurrentBooks | undefined> => {
    if (cachedBooks === undefined || warehouseId === undefined) return cachedBooks;

    const query = { warehouseId, locationId, groupBy: 'LOCATION' } as const;
    const balances = await queryClient.fetchQuery({
      queryKey: balanceKeys.whole(query),
      queryFn: () => fetchWholeBalances(client, query),
      staleTime: 0,
    });
    const books = new Map(cachedBooks);

    for (const [lineId, qty] of toCurrentBooks(
      lines.filter((line) => line.adjustmentLockCode === null),
      balances,
    )) {
      books.set(lineId, qty);
    }

    return books;
  };

  const save = async ({
    locationIds,
    drafts,
    isBlind,
    starts,
    currentBooks: cachedBooks,
    warehouseId,
  }: CountSaveInput): Promise<CountSaveOutcome> => {
    if (inventoryCountId === null) return { results: [], savedLineIds: [] };

    const detailPath = `/inventory/counts/${String(inventoryCountId)}`;
    const results: LocationSaveResult[] = [];
    const savedLineIds: number[] = [];

    setSaving(true);

    try {
      for (const [index, locationId] of locationIds.entries()) {
        try {
          const set = await fetchAllCountLines(client, inventoryCountId, { locationId });
          const currentBooks = await freshBooksAt(locationId, set.items, cachedBooks, warehouseId);
          const plan = planLocationSave({
            locationId,
            set,
            drafts,
            isBlind,
            now: new Date(),
            currentBooks,
          });

          if (plan.kind === 'blocked') {
            results.push({ locationId, ok: false, reason: plan.reason });
            continue;
          }

          const refreshVersion = () =>
            runRequest(() =>
              client.GET('/inventory/counts/{inventoryCountId}', {
                params: { path: { inventoryCountId } },
              }),
            );
          const put = (body: typeof plan.body) => {
            const ifMatch = etags.ifMatch(detailPath);

            return runRequest(() =>
              client.PUT('/inventory/counts/{inventoryCountId}/lines', {
                params: {
                  path: { inventoryCountId },
                  header: {
                    'Idempotency-Key': createIdempotencyKey(),
                    ...(ifMatch === undefined ? {} : { 'If-Match': ifMatch }),
                  },
                },
                body,
              }),
            );
          };

          if (hasForeignChange(starts, set.items, plan.savedLineIds)) {
            results.push({ locationId, ok: false, error: FOREIGN_CHANGE });
            continue;
          }

          if (index > 0) await refreshVersion();

          let sentLineIds = plan.savedLineIds;

          try {
            await put(plan.body);
          } catch (cause) {
            const error = toApiError(cause);

            if (error.kind !== 'conflict' || error.code !== undefined) throw cause;

            await refreshVersion();
            const fresh = await fetchAllCountLines(client, inventoryCountId, { locationId });

            if (hasForeignChange(starts, fresh.items, plan.savedLineIds)) throw cause;

            const retry = planLocationSave({
              locationId,
              set: fresh,
              drafts,
              isBlind,
              now: new Date(),
              currentBooks,
            });

            if (retry.kind === 'blocked') throw cause;

            await put(retry.body);
            sentLineIds = retry.savedLineIds;
          }

          results.push({ locationId, ok: true });
          savedLineIds.push(...sentLineIds);
        } catch (cause) {
          results.push({ locationId, ok: false, error: toApiError(cause) });
        }
      }
    } finally {
      setSaving(false);
      void queryClient.invalidateQueries({ queryKey: countKeys.detail(inventoryCountId) });
      void queryClient.invalidateQueries({ queryKey: countKeys.linesOf(inventoryCountId) });
      void queryClient.invalidateQueries({ queryKey: countKeys.lists });
      void queryClient.invalidateQueries({ queryKey: adjustKeys.all });
      void queryClient.invalidateQueries({ queryKey: stockAdjustKeys.details });
      void queryClient.invalidateQueries({ queryKey: stockAdjustKeys.history });
      void queryClient.invalidateQueries({ queryKey: postedCountLineKeys.of(inventoryCountId) });
      void queryClient.invalidateQueries({
        queryKey: stockAdjustKeys.varianceLines(inventoryCountId),
      });
      if (results.some((result) => !result.ok)) {
        void queryClient.invalidateQueries({ queryKey: balanceKeys.all });
      }
    }

    return { results, savedLineIds };
  };

  return { save, isSaving };
};

const LOT_LIST_PAGE_SIZE = 200;
const LOT_FALLBACK_LIMIT = 20;

export const useLotNumbers = (
  lines: readonly { itemId: number; lotId: number | null }[],
): ((lotId: number) => ReferenceState) => {
  const { client } = useApiClient();
  const neededByItem = new Map<number, Set<number>>();

  for (const line of lines) {
    if (line.lotId === null) continue;
    const set = neededByItem.get(line.itemId) ?? new Set<number>();
    set.add(line.lotId);
    neededByItem.set(line.itemId, set);
  }

  const items = [...neededByItem.entries()].map(([itemId, ids]) => ({
    itemId,
    ids: [...ids].sort((left, right) => left - right),
  }));

  const listResults = useQueries({
    queries: items.map(({ itemId, ids }) => ({
      queryKey: ['stock-status-count-lots', itemId, ids] as const,
      staleTime: Infinity,
      queryFn: async (): Promise<Map<number, string>> => {
        const found = new Map<number, string>();
        const wanted = new Set(ids);

        for (let page = 1; ; page += 1) {
          const data = await runRequest(() =>
            client.GET('/trace/lots', {
              params: { query: { itemId, page, size: LOT_LIST_PAGE_SIZE } },
            }),
          );

          for (const lot of data.items) {
            if (wanted.has(lot.lotId)) found.set(lot.lotId, lot.lotNo);
          }

          if (
            found.size === wanted.size ||
            data.items.length === 0 ||
            page * LOT_LIST_PAGE_SIZE >= data.page.total
          ) {
            return found;
          }
        }
      },
    })),
  });

  const listOf = (lotId: number) => {
    const index = items.findIndex(({ ids }) => ids.includes(lotId));

    return index === -1 ? undefined : listResults[index];
  };
  const missing = items
    .flatMap(({ ids }, index) => {
      const data = listResults[index]?.data;

      return data === undefined ? [] : ids.filter((id) => !data.has(id));
    })
    .slice(0, LOT_FALLBACK_LIMIT);

  const fallbackResults = useQueries({
    queries: missing.map((lotId) => ({
      queryKey: adjustKeys.lot(lotId),
      staleTime: Infinity,
      queryFn: () =>
        runRequest(() => client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } })),
    })),
  });

  return (lotId) => {
    const list = listOf(lotId);

    if (list === undefined || list.isPending) return { kind: 'loading' };

    const named = list.data?.get(lotId);

    if (named !== undefined) return { kind: 'named', label: named };

    const fallback = fallbackResults[missing.indexOf(lotId)];

    if (fallback === undefined) return list.isError ? { kind: 'failed' } : { kind: 'unknown' };
    if (fallback.isError) {
      const error = toApiError(fallback.error);

      return error.kind === 'http' && error.status === 404
        ? { kind: 'unknown' }
        : { kind: 'failed' };
    }

    return fallback.data === undefined
      ? { kind: 'loading' }
      : { kind: 'named', label: fallback.data.lot.lotNo };
  };
};

export const useUomScales = (): UomScaleOf => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.uoms,
    queryFn: () =>
      runRequest(() => client.GET('/mdm/uoms', { params: { query: { includeInactive: true } } })),
  });

  return (uomId) => {
    const uom = query.data?.items.find((item) => item.uomId === uomId);

    return uom === undefined ? undefined : { code: uom.uomCode, scale: uom.decimalScale };
  };
};

export const useAdjustableVariance = (
  detail: CountDetailView | undefined,
  enabled: boolean,
): boolean | 'pending' => {
  const { client } = useApiClient();
  const inventoryCountId = detail?.count.inventoryCountId ?? null;
  const query = useQuery({
    queryKey: stockAdjustKeys.varianceLines(inventoryCountId),
    enabled: enabled && inventoryCountId !== null,
    queryFn: () => {
      if (inventoryCountId === null)
        throw new Error('실사가 없으면 실사 차이를 조회하지 않습니다.');

      return fetchVarianceLines(client, inventoryCountId);
    },
  });
  if (!enabled) return false;
  if (query.isPending) return 'pending';

  return query.isSuccess && query.data.total > 0;
};
