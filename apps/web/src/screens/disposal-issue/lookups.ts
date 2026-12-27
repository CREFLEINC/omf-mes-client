import { getItem } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { masterName } from '../../patterns/master-name';
import { runRequest, toApiError } from '../../patterns/request';
import { isDisposalPartnerRolePending, type DisposalPartnerRoleCode } from './code-options';
import type { LookupEntry, LotEntry, PageMeta, WarehouseEntry } from './types';
import { locationOptionLabel } from '../../patterns/location-label';
import { useAllPartners } from '../../patterns/all-partners';
import { fetchUomList } from '../../patterns/uom-list';
import { fetchWarehouseList } from '../../patterns/warehouse-list';

const t = messages.disposalIssue;

export interface ReferenceSource {
  entries: readonly LookupEntry[];
  isError: boolean;
  isLoading: boolean;
  truncated: boolean;
}

export interface WarehouseReferenceSource extends Omit<ReferenceSource, 'entries'> {
  entries: readonly WarehouseEntry[];
}

export interface WarehouseLookupResult extends WarehouseReferenceSource {
  entries: WarehouseEntry[];
  refetch: () => void;
}

export interface LotReferenceSource extends Omit<ReferenceSource, 'entries'> {
  entries: readonly LotEntry[];
}

export interface LookupResult extends ReferenceSource {
  entries: LookupEntry[];
  refetch: () => void;
}

export type PartnerLookupResult = Omit<LookupResult, 'refetch'>;

export interface LotLookupResult extends LotReferenceSource {
  entries: LotEntry[];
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

export const isLotHeld = (source: LotReferenceSource, lotId: number | null): boolean => {
  if (source.isError || source.isLoading || lotId === null) return false;

  return source.entries.find((entry) => entry.value === String(lotId))?.held ?? false;
};

const EMPTY_WAREHOUSE_ENTRIES: WarehouseEntry[] = [];
const EMPTY_ENTRIES: LookupEntry[] = [];

export const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const lookupNote = (lookup: {
  isError: boolean;
  truncated: boolean;
}): string | undefined => {
  if (lookup.isError) return t.filters.lookupFailed;
  if (lookup.truncated) return t.filters.lookupTruncated;

  return undefined;
};

export const LOT_PAGE_SIZE = 200;

export const lookupKeys = {
  warehouses: ['disposal-issue-lookups', 'warehouses'] as const,
  itemName: (itemId: number) => ['disposal-issue-lookups', 'item-name', itemId] as const,
  uoms: ['disposal-issue-lookups', 'uoms'] as const,
  lots: (itemId: number) => ['disposal-issue-lookups', 'lots', itemId] as const,
  locations: (warehouseId: number) => ['disposal-issue-lookups', 'locations', warehouseId] as const,
  disposalPartners: (roleTypeCode: DisposalPartnerRoleCode) =>
    ['disposal-issue-lookups', 'disposal-partners', roleTypeCode] as const,
};

export const useWarehouseOptions = (): WarehouseLookupResult => {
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
        label: `${item.warehouseCode} · ${item.warehouseName}`,
        isActive: item.isActive,
        warehouseTypeCode: item.warehouseTypeCode,
        plantId: item.plantId,
      })) ?? EMPTY_WAREHOUSE_ENTRIES,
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

export interface ItemNameLookup {
  of: (itemId: number) => ReferenceState;
  isError: boolean;
  refetch: () => void;
}

type ItemClient = ReturnType<typeof useApiClient>['client'];

const fetchItemName = async (client: ItemClient, itemId: number): Promise<string> => {
  const data = await runRequest(() => getItem(client, itemId));

  const item = data.item;

  return `${item.itemCode} · ${masterName(item, item.itemName)}`;
};

export const useItemNames = (itemIds: readonly number[], enabled: boolean): ItemNameLookup => {
  const { client } = useApiClient();

  const uniqueIds = [...new Set(itemIds)].sort((left, right) => left - right);

  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: lookupKeys.itemName(itemId),
      enabled,
      queryFn: () => fetchItemName(client, itemId),
    })),
  });

  return {
    of: (itemId) => {
      const index = uniqueIds.indexOf(itemId);
      const result = index === -1 ? undefined : results[index];

      if (result === undefined) return { kind: 'loading' };
      if (result.isError)
        return isNotFound(result.error) ? { kind: 'unknown' } : { kind: 'failed' };

      return result.data === undefined
        ? { kind: 'loading' }
        : { kind: 'named', label: result.data };
    },
    isError: results.some((result) => result.isError && !isNotFound(result.error)),
    refetch: () => {
      for (const result of results) void result.refetch();
    },
  };
};

export const useUomOptions = (enabled: boolean): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.uoms,
    enabled,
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
    isLoading: enabled && query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

const EMPTY_LOT_ENTRIES: LotEntry[] = [];

export const useLotOptions = (itemIds: readonly number[], enabled: boolean): LotLookupResult => {
  const { client } = useApiClient();

  const uniqueItemIds = [...new Set(itemIds)].sort((left, right) => left - right);

  const results = useQueries({
    queries: uniqueItemIds.map((itemId) => ({
      queryKey: lookupKeys.lots(itemId),
      enabled,
      queryFn: ({ signal }) =>
        runRequest(() =>
          client.GET('/trace/lots', { params: { query: { itemId, size: LOT_PAGE_SIZE } }, signal }),
        ),
    })),
  });

  const loaded = results.flatMap((result) => (result.data === undefined ? [] : [result.data]));

  return {
    entries:
      loaded.length === 0
        ? EMPTY_LOT_ENTRIES
        : loaded.flatMap((data) =>
            data.items.map((item) => ({
              value: String(item.lotId),
              label: item.lotNo,
              isActive: true,
              held: item.held ?? false,
            })),
          ),
    truncated: loaded.some((data) => isTruncated(data.page, data.items.length)),
    isError: results.some((result) => result.isError),
    isLoading: enabled && results.some((result) => result.isPending),
    refetch: () => {
      for (const result of results) void result.refetch();
    },
  };
};

export const useDisposalPartnerOptions = (
  roleTypeCode: DisposalPartnerRoleCode,
  enabled: boolean,
): PartnerLookupResult => {
  const { client } = useApiClient();

  const isNarrowable = !isDisposalPartnerRolePending(roleTypeCode);
  const isFetching = enabled && isNarrowable;

  const query = useQuery({
    queryKey: lookupKeys.disposalPartners(roleTypeCode),
    enabled: isFetching,
    queryFn: ({ signal }) => {
      if (isDisposalPartnerRolePending(roleTypeCode)) {
        throw new Error('폐기처리 역할 코드가 확정되기 전에는 거래처 선택지를 조회하지 않습니다.');
      }

      return fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/partners', { params: { query: { roleTypeCode, page, size } }, signal }),
        ),
      );
    },
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.partnerId),
        label: `${item.partnerCode} · ${item.partnerName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: isFetching && query.isPending,
  };
};

export const usePartnerNames = (enabled: boolean): PartnerLookupResult => {
  const query = useAllPartners({ enabled });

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
    isLoading: enabled && query.isPending,
  };
};

export const useLocationOptions = (warehouseId: number | null): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.locations(warehouseId ?? 0),
    enabled: warehouseId !== null,
    queryFn: ({ signal }) => {
      if (warehouseId === null) {
        throw new Error('입고 전표를 고르기 전에는 적치 위치를 조회하지 않습니다.');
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
        label: locationOptionLabel(item),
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
