import { getItem, type ApiClient } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import type { LookupEntry, PageMeta } from './types';
import { useAllPartners } from '../../patterns/all-partners';
import { fetchUomList } from '../../patterns/uom-list';

const t = messages.shipmentRequestCreate;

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
  businessUnits: ['shipment-request-create-lookups', 'business-units'] as const,
  warehouses: ['shipment-request-create-lookups', 'warehouses'] as const,
  itemName: (itemId: number) => ['shipment-request-create-lookups', 'item-name', itemId] as const,
  uoms: ['shipment-request-create-lookups', 'uoms'] as const,
};

type Client = ApiClient['client'];

const toPartnerLookupResult = (
  data:
    | {
        items: { partnerId: number; partnerCode: string; partnerName: string; isActive: boolean }[];
        page: PageMeta;
        truncated: boolean;
      }
    | undefined,
  isError: boolean,
  isLoading: boolean,
  refetch: () => void,
): LookupResult => ({
  entries:
    data?.items.map((item) => ({
      value: String(item.partnerId),
      label: `${item.partnerCode} · ${item.partnerName}`,
      isActive: item.isActive,
    })) ?? EMPTY_ENTRIES,
  truncated: data?.truncated === true,
  isError,
  isLoading,
  refetch,
});

export const useCustomerOptions = (): LookupResult => {
  const query = useAllPartners();

  return toPartnerLookupResult(query.data, query.isError, query.isPending, () => {
    void query.refetch();
  });
};

export const useShipToPartnerOptions = (): LookupResult => {
  const query = useAllPartners();

  return toPartnerLookupResult(query.data, query.isError, query.isPending, () => {
    void query.refetch();
  });
};

export interface DataScope {
  businessUnitId: number;
  plantId?: number;
}

export const businessUnitInScope = (
  businessUnitId: number,
  scopes: readonly DataScope[],
): boolean =>
  scopes.length === 0 || scopes.some((scope) => scope.businessUnitId === businessUnitId);

export const warehouseSelectable = (
  warehouse: {
    businessUnitId: number;
    plantId: number;
    isActive: boolean;
    isDefect: boolean;
  },
  businessUnitId: number,
  scopes: readonly DataScope[],
): boolean => {
  if (!warehouse.isActive || warehouse.isDefect || warehouse.businessUnitId !== businessUnitId) {
    return false;
  }
  if (scopes.length === 0) return true;

  const unitScopes = scopes.filter((scope) => scope.businessUnitId === businessUnitId);

  return unitScopes.some(
    (scope) => scope.plantId === undefined || scope.plantId === warehouse.plantId,
  );
};

export const useBusinessUnitOptions = (scopes: readonly DataScope[]): LookupResult => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.businessUnits,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/business-units', { params: { query: { page, size } }, signal }),
        ),
      ),
  });
  const data = query.data;

  return {
    entries:
      data?.items
        .filter((unit) => unit.isActive && businessUnitInScope(unit.businessUnitId, scopes))
        .map((unit) => ({
          value: String(unit.businessUnitId),
          label: unit.businessUnitName,
          isActive: unit.isActive,
        })) ?? EMPTY_ENTRIES,
    truncated: data?.truncated === true,
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

export interface WarehouseEntry {
  value: string;
  label: string;
  warehouseCode: string;
  warehouseName: string;
  businessUnitId: number;
  plantId: number;
}

export interface WarehouseLookup {
  selectable: (businessUnitId: string) => WarehouseEntry[];
  nameOf: (warehouseId: string) => string | undefined;
  isError: boolean;
  isLoading: boolean;
  truncated: boolean;
}

export const useWarehouseOptions = (scopes: readonly DataScope[]): WarehouseLookup => {
  const { client } = useApiClient();
  const inCurrentPlant = useCurrentPlantFilter();
  const warehouses = useQuery({
    queryKey: lookupKeys.warehouses,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/warehouses', { params: { query: { page, size } }, signal }),
        ),
      ),
  });
  const items = warehouses.data?.items ?? [];
  const toEntry = (warehouse: (typeof items)[number]): WarehouseEntry => ({
    value: String(warehouse.warehouseId),
    label: t.lineTable.warehouseOption(warehouse.warehouseCode, warehouse.warehouseName),
    warehouseCode: warehouse.warehouseCode,
    warehouseName: warehouse.warehouseName,
    businessUnitId: warehouse.businessUnitId,
    plantId: warehouse.plantId,
  });

  return {
    selectable: (businessUnitId) => {
      if (businessUnitId === '') return [];

      return items
        .filter(
          (warehouse) =>
            warehouseSelectable(warehouse, Number(businessUnitId), scopes) &&
            inCurrentPlant(warehouse.plantId),
        )
        .map(toEntry);
    },
    nameOf: (warehouseId) =>
      items.find((warehouse) => String(warehouse.warehouseId) === warehouseId)?.warehouseName,
    isError: warehouses.isError,
    isLoading: warehouses.isPending,
    truncated: warehouses.data?.truncated === true,
  };
};

export interface ItemNameLookup {
  of: (itemId: number | null) => ReferenceState;
}

const fetchItemName = async (client: Client, itemId: number): Promise<string> => {
  const data = await runRequest(() => getItem(client, itemId));

  return `${data.item.itemCode} · ${data.item.itemName}`;
};

export const useItemNames = (itemIds: readonly (number | null)[]): ItemNameLookup => {
  const { client } = useApiClient();

  const uniqueIds = [...new Set(itemIds.filter((id): id is number => id !== null))];

  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: lookupKeys.itemName(itemId),
      queryFn: () => fetchItemName(client, itemId),
    })),
  });

  return {
    of: (itemId) => {
      if (itemId === null) return { kind: 'unknown' };

      const index = uniqueIds.indexOf(itemId);
      const result = index === -1 ? undefined : results[index];

      if (result === undefined || result.isPending) return { kind: 'loading' };
      if (result.isError) return { kind: 'failed' };
      if (result.data === undefined) return { kind: 'loading' };

      return { kind: 'named', label: result.data };
    },
  };
};

export const useUomOptions = (): LookupResult => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: lookupKeys.uoms,
    queryFn: () => fetchUomList(queryClient, client),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.uomId),
        label: `${item.uomCode} · ${item.uomName}`,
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

export type AvailableQtyState =
  { kind: 'unasked' } | { kind: 'loading' } | { kind: 'failed' } | { kind: 'qty'; value: number };

export const describeAvailableQty = (state: AvailableQtyState): string => {
  switch (state.kind) {
    case 'unasked':
      return t.values.empty;
    case 'loading':
      return t.values.availableQtyLoading;
    case 'failed':
      return t.values.availableQtyFailed;
    case 'qty':
      return String(state.value);
  }
};

const fetchAvailableQty = async (
  client: Client,
  itemId: number,
  warehouseId: number,
): Promise<number> => {
  const data = await runRequest(() =>
    client.GET('/inventory/balances', {
      params: { query: { itemId, warehouseId, groupBy: 'ITEM' } },
    }),
  );

  return data.items.reduce((sum, item) => sum + item.availableQty, 0);
};

export interface AvailableQtyLookup {
  of: (itemId: number | null, warehouseId: number | null) => AvailableQtyState;
  refetchAll: () => void;
}

export interface ItemWarehouse {
  itemId: number | null;
  warehouseId: number | null;
}

const pairKey = (itemId: number, warehouseId: number): string =>
  `${String(itemId)}@${String(warehouseId)}`;

export const useAvailableQty = (pairs: readonly ItemWarehouse[]): AvailableQtyLookup => {
  const { client } = useApiClient();

  const unique = new Map<string, { itemId: number; warehouseId: number }>();

  for (const pair of pairs) {
    if (pair.itemId === null || pair.warehouseId === null) continue;
    unique.set(pairKey(pair.itemId, pair.warehouseId), {
      itemId: pair.itemId,
      warehouseId: pair.warehouseId,
    });
  }

  const uniqueKeys = [...unique.keys()];
  const results = useQueries({
    queries: [...unique.values()].map(({ itemId, warehouseId }) => ({
      queryKey: ['shipment-request-create-lookups', 'available-qty', itemId, warehouseId] as const,
      queryFn: () => fetchAvailableQty(client, itemId, warehouseId),
    })),
  });

  const of = (itemId: number | null, warehouseId: number | null): AvailableQtyState => {
    if (itemId === null || warehouseId === null) return { kind: 'unasked' };

    const index = uniqueKeys.indexOf(pairKey(itemId, warehouseId));
    const result = index === -1 ? undefined : results[index];

    if (result === undefined) return { kind: 'unasked' };
    if (result.isError) return { kind: 'failed' };
    if (result.data === undefined) return { kind: 'loading' };

    return { kind: 'qty', value: result.data };
  };

  return {
    of,
    refetchAll: () => {
      for (const result of results) void result.refetch();
    },
  };
};
