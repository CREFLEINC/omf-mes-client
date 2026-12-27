import { getItem, getLot } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { masterName } from '../../patterns/master-name';
import { runRequest, toApiError } from '../../patterns/request';
import type { LookupEntry, LotEntry, PageMeta } from './types';
import { locationOptionLabel } from '../../patterns/location-label';
import { fetchUomList } from '../../patterns/uom-list';
import { fetchWarehouseList } from '../../patterns/warehouse-list';

const t = messages.supplierReturn;

export interface ReferenceSource {
  entries: readonly LookupEntry[];
  isError: boolean;
  isLoading: boolean;
  truncated: boolean;
}

export interface LotReferenceSource extends Omit<ReferenceSource, 'entries'> {
  entries: readonly LotEntry[];
}

export interface LookupResult extends ReferenceSource {
  entries: LookupEntry[];
  refetch: () => void;
}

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

export const lookupKeys = {
  warehouses: ['supplier-return-lookups', 'warehouses'] as const,
  itemName: (itemId: number) => ['supplier-return-lookups', 'item-name', itemId] as const,
  uoms: ['supplier-return-lookups', 'uoms'] as const,
  lot: (lotId: number) => ['supplier-return-lookups', 'lot', lotId] as const,
  locations: (warehouseId: number) =>
    ['supplier-return-lookups', 'locations', warehouseId] as const,
  partners: ['supplier-return-lookups', 'partners'] as const,
  inboundSupplier: (inboundReceiptId: number) =>
    ['supplier-return-lookups', 'inbound-supplier', inboundReceiptId] as const,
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
        label: `${item.warehouseCode} · ${item.warehouseName}`,
        isActive: item.isActive,
        plantId: item.plantId,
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

export const useLotOptions = (lotIds: readonly number[], enabled: boolean): LotLookupResult => {
  const { client } = useApiClient();

  const uniqueLotIds = [...new Set(lotIds)].sort((left, right) => left - right);

  const results = useQueries({
    queries: uniqueLotIds.map((lotId) => ({
      queryKey: lookupKeys.lot(lotId),
      enabled,
      queryFn: () => runRequest(() => getLot(client, lotId)),
    })),
  });

  return {
    entries: results.flatMap(({ data }) =>
      data === undefined
        ? []
        : [
            {
              value: String(data.lot.lotId),
              label: data.lot.lotNo,
              isActive: true,
              held: data.lot.held ?? false,
            },
          ],
    ),
    truncated: false,
    isError: results.some((result) => result.isError && !isNotFound(result.error)),
    isLoading: enabled && results.some((result) => result.isPending),
    refetch: () => {
      for (const result of results) void result.refetch();
    },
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

export const usePartnerOptions = (enabled: boolean): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.partners,
    enabled,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/partners', { params: { query: { page, size } }, signal }),
        ),
      ),
  });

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
    refetch: () => {
      void query.refetch();
    },
  };
};

export const useInboundReceiptSupplier = (inboundReceiptId: number | null): number | null => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.inboundSupplier(inboundReceiptId ?? 0),
    enabled: inboundReceiptId !== null,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/logistics/inbound-receipts/{inboundReceiptId}', {
          params: { path: { inboundReceiptId: inboundReceiptId ?? 0 } },
          signal,
        }),
      );

      return data.inboundReceipt.supplierId;
    },
    retry: false,
  });

  return inboundReceiptId === null ? null : (query.data ?? null);
};
