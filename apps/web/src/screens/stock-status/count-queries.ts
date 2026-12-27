import { createIdempotencyKey, getLot, type ApiError, readEveryPage } from '@omf-mes/api-client';
import { useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import { codeValueName } from '../../patterns/master-name';
import { runRequest, toApiError } from '../../patterns/request';
import { useStockScopeItemTypes } from '../../patterns/stock-scope';
import { fetchUomList } from '../../patterns/uom-list';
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
import { balanceKeys } from './queries';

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
    queryFn: async ({ signal }) => {
      if (scoped === null) throw new Error('창고를 고르기 전에는 실사 목록을 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/inventory/counts', { params: { query: scoped }, signal }),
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
    queryFn: async ({ signal }) => {
      const all = new Set<number>();
      const blind = new Set<number>();
      const { rows } = await readEveryPage((page) =>
        runRequest(() =>
          client.GET('/inventory/counts', {
            params: {
              query: {
                inProgressOnly: true,
                page,
                size: IN_PROGRESS_PAGE_SIZE,
                ...(itemTypeCode === undefined ? {} : { itemTypeCode }),
              },
            },
            signal,
          }),
        ),
      );

      for (const count of rows) {
        all.add(count.warehouseId);
        if (count.blindCount) blind.add(count.warehouseId);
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
    queryFn: ({ signal }) => {
      if (inventoryCountId === null || filter === null) {
        throw new Error('실사와 대상을 고르기 전에는 줄을 조회하지 않습니다.');
      }

      return fetchAllCountLines(client, inventoryCountId, filter, signal);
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
    queryFn: async ({ signal }) => {
      if (inventoryCountId === null)
        throw new Error('실사를 고르기 전에는 조정을 조회하지 않습니다.');

      const posted = new Set<number>();
      const { rows } = await readEveryPage((page) =>
        runRequest(() =>
          client.GET('/inventory/adjustments', {
            params: {
              query: {
                inventoryCountId,
                statusCode: POSTED,
                withLines: true,
                page,
                size: ADJUSTMENT_PAGE_SIZE,
              },
            },
            signal,
          }),
        ),
      );

      for (const adjustment of rows) {
        if (adjustment.statusCode !== POSTED) continue;
        for (const line of adjustment.lines ?? []) {
          if (typeof line.inventoryCountLineId === 'number') posted.add(line.inventoryCountLineId);
        }
      }

      return posted;
    },
  });
};

const COUNT_STATUS_GROUP = 'INVENTORY_COUNT_STATUS';

export const useCountStatusNames = (): ReadonlyMap<string, string> => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: ['stocktaking-lookups', 'code-values', COUNT_STATUS_GROUP],
    queryFn: async (context) => {
      const data = await fetchCodeValueList(context, client, {
        codeGroupCode: COUNT_STATUS_GROUP,
        includeInactive: true,
      });

      return new Map(
        data.items.map((item) => [item.code, codeValueName(COUNT_STATUS_GROUP, item)]),
      );
    },
  });

  return query.data ?? NO_NAMES;
};

const NO_NAMES: ReadonlyMap<string, string> = new Map();

const ENTRY_SETTLE_MS = 300;

export const useBookAtEntry = () => {
  const { client } = useApiClient();
  const timers = useRef(new Map<number, number>());

  useEffect(() => {
    const running = timers.current;

    return () => {
      running.forEach((timer) => {
        window.clearTimeout(timer);
      });
    };
  }, []);

  return (inventoryCountId: number, line: CountLine, onFound: (book: number) => void): void => {
    const lineId = line.inventoryCountLineId;

    window.clearTimeout(timers.current.get(lineId));
    timers.current.set(
      lineId,
      window.setTimeout(() => {
        timers.current.delete(lineId);
        fetchAllCountLines(client, inventoryCountId, {
          locationId: line.locationId,
          itemId: line.itemId,
        })
          .then(({ items }) => {
            const book = toCurrentBooks(
              items.filter((each) => each.adjustmentLockCode === null),
            ).get(lineId);

            if (book !== undefined) onFound(book);
          })
          .catch(() => undefined);
      }, ENTRY_SETTLE_MS),
    );
  };
};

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

  const save = async ({
    locationIds,
    drafts,
    isBlind,
    starts,
    currentBooks: cachedBooks,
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
          const currentBooks =
            cachedBooks === undefined
              ? undefined
              : new Map([
                  ...cachedBooks,
                  ...toCurrentBooks(set.items.filter((line) => line.adjustmentLockCode === null)),
                ]);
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

export const useLotNumbers = (
  lines: readonly { lotId: number | null }[],
): ((lotId: number) => ReferenceState) => {
  const { client } = useApiClient();
  const lotIds = [...new Set(lines.flatMap(({ lotId }) => (lotId === null ? [] : [lotId])))];
  const results = useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: adjustKeys.lot(lotId),
      staleTime: Infinity,
      queryFn: () => runRequest(() => getLot(client, lotId)),
    })),
  });

  return (lotId) => {
    const result = results[lotIds.indexOf(lotId)];

    if (result === undefined || result.isPending) return { kind: 'loading' };
    if (result.data !== undefined) return { kind: 'named', label: result.data.lot.lotNo };

    const error = toApiError(result.error);

    return error.kind === 'http' && error.status === 404 ? { kind: 'unknown' } : { kind: 'failed' };
  };
};

export const useUomScales = (): UomScaleOf => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.uoms,
    queryFn: (context) => fetchUomList(context, client),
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
    queryFn: ({ signal }) => {
      if (inventoryCountId === null)
        throw new Error('실사가 없으면 실사 차이를 조회하지 않습니다.');

      return fetchVarianceLines(client, inventoryCountId, signal);
    },
  });
  if (!enabled) return false;
  if (query.isPending) return 'pending';

  return query.isSuccess && query.data.total > 0;
};
