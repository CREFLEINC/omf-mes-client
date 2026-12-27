import { getItem } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest, toApiError } from '../../patterns/request';
import { PAGED_SELECT_SIZE, type PagedSource } from '../../patterns/select';
import type { LookupEntry, PageMeta } from './types';
import { locationLabelWithRole } from '../../patterns/system-location';
import { warehouseLocalName } from '../../patterns/warehouse-name';
import { useAllPartners } from '../../patterns/all-partners';
import { fetchUomList } from '../../patterns/uom-list';
import { fetchWarehouseList } from '../../patterns/warehouse-list';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

const t = messages.stockStatus;

export interface ReferenceSource {
  entries: readonly LookupEntry[];
  isError: boolean;
  isLoading: boolean;
}

export interface LookupResult extends ReferenceSource {
  entries: LookupEntry[];
  truncated: boolean;
  refetch: () => void;
}

export type ReferenceState =
  { kind: 'named'; label: string } | { kind: 'unknown' } | { kind: 'loading' } | { kind: 'failed' };

export const toReference = (
  source: ReferenceSource,
  id: number | null | undefined,
): ReferenceState => {
  if (source.isError) return { kind: 'failed' };
  if (source.isLoading) return { kind: 'loading' };
  if (id === null || id === undefined) return { kind: 'unknown' };

  const label = source.entries.find((entry) => entry.value === String(id))?.label;

  return label === undefined ? { kind: 'unknown' } : { kind: 'named', label };
};

export const describeReference = (state: ReferenceState): string => {
  switch (state.kind) {
    case 'named':
      return state.label;
    case 'unknown':
      return t.values.unknown;
    case 'loading':
      return t.values.referenceLoading;
    case 'failed':
      return t.values.referenceFailed;
  }
};

const EMPTY_ENTRIES: LookupEntry[] = [];

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const lookupNote = (lookup: LookupResult): string | undefined => {
  if (lookup.isError) return t.filters.lookupFailed;
  if (lookup.truncated) return t.filters.lookupTruncated;

  return undefined;
};

export const lookupKeys = {
  warehouses: ['stock-status-lookups', 'warehouses'] as const,
  locations: (warehouseId: number | null) =>
    ['stock-status-lookups', 'locations', warehouseId] as const,
  items: ['stock-status-lookups', 'items'] as const,
  itemDetail: (itemId: number) => ['stock-status-lookups', 'item-detail', itemId] as const,
  lots: (itemId: number | null) => ['stock-status-lookups', 'lots', itemId] as const,
  uoms: ['stock-status-lookups', 'uoms'] as const,
  defectWarehouses: ['stock-status-lookups', 'defect-warehouses'] as const,
};

export const useWarehouseOptions = (): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.warehouses,
    queryFn: (context) => fetchWarehouseList(context, client, { includeInactive: true }),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.warehouseId),
        label: `${item.warehouseCode} · ${warehouseLocalName(item.warehouseName)}`,
        isActive: item.isActive,
        plantId: item.plantId,
        warehouseTypeCode: item.warehouseTypeCode,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

export const useLocationOptions = (warehouseId: number | null): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.locations(warehouseId),
    enabled: warehouseId !== null,
    queryFn: ({ signal }) => {
      if (warehouseId === null) {
        throw new Error('창고를 고르기 전에는 위치 목록을 조회하지 않습니다.');
      }

      return fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/locations', {
            params: { query: { warehouseId, includeInactive: true, page, size } },
            signal,
          }),
        ),
      );
    },
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.locationId),
        label: locationLabelWithRole(item),
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: warehouseId !== null && query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

export const useItemOptions = (): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.items,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/items', { params: { query: { includeInactive: true } }, signal }),
      ),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.itemId),
        label: `${item.itemCode} · ${item.itemName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

const isNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

const LOADING_REFERENCE: ReferenceSource = {
  entries: EMPTY_ENTRIES,
  isError: false,
  isLoading: true,
};

export const useItemNames = (itemIds: readonly number[]): ReadonlyMap<number, ReferenceSource> => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(itemIds)];

  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: lookupKeys.itemDetail(itemId),
      queryFn: () => runRequest(() => getItem(client, itemId)),
    })),
  });

  return new Map(
    uniqueIds.map((itemId, index): [number, ReferenceSource] => {
      const result = results[index];

      if (result === undefined || result.isPending) return [itemId, LOADING_REFERENCE];

      const item = result.data?.item;

      return [
        itemId,
        {
          entries:
            item === undefined
              ? EMPTY_ENTRIES
              : [
                  {
                    value: String(itemId),
                    label: `${item.itemCode} · ${item.itemName}`,
                    isActive: item.isActive,
                  },
                ],
          isError: result.isError && !isNotFound(result.error),
          isLoading: false,
        },
      ];
    }),
  );
};

export const useLotOptions = (itemId: number | null, enabled: boolean): LookupResult => {
  const { client } = useApiClient();
  const active = enabled && itemId !== null;

  const query = useQuery({
    queryKey: lookupKeys.lots(itemId),
    enabled: active,
    queryFn: ({ signal }) => {
      if (itemId === null) {
        throw new Error('품목을 고르기 전에는 LOT 목록을 조회하지 않습니다.');
      }

      return runRequest(() => client.GET('/trace/lots', { params: { query: { itemId } }, signal }));
    },
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.lotId),
        label: item.lotNo,
        isActive: true,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: active && query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

export const useSelectedLot = (lots: LookupResult, lotId: number | null): LookupEntry | null => {
  const { client } = useApiClient();
  const listed = lots.entries.find((entry) => entry.value === String(lotId)) ?? null;
  const query = useQuery({
    queryKey: ['stock-status-lookups', 'lot', lotId],
    enabled: lotId !== null && listed === null && !lots.isLoading,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/trace/lots/{lotId}', { params: { path: { lotId: lotId ?? 0 } }, signal }),
      );
      return { value: String(data.lot.lotId), label: data.lot.lotNo, isActive: true };
    },
  });

  return listed ?? query.data ?? null;
};

export const useLotSource = (itemId: number | null): PagedSource => {
  const { client } = useApiClient();

  return {
    queryKey: ['stock-status-lookups', 'lot-select', itemId],
    fetchPage: async (q, page) => {
      if (itemId === null) return { options: [], total: 0 };
      const data = await runRequest(() =>
        client.GET('/trace/lots', {
          params: { query: { itemId, ...(q === '' ? {} : { q }), page, size: PAGED_SELECT_SIZE } },
        }),
      );
      return {
        options: data.items.map((lot) => ({ value: String(lot.lotId), label: lot.lotNo })),
        total: data.page.total,
      };
    },
  };
};

export const useUomOptions = (): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.uoms,
    queryFn: (context) => fetchUomList(context, client),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.uomId),
        label: item.uomCode,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

export const usePartnerOptions = (): LookupResult => {
  const query = useAllPartners();

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.partnerId),
        label: `${item.partnerCode} · ${item.partnerName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data?.truncated === true,
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};
