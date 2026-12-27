import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import {
  type WarehouseFilters,
  visibleWarehouses,
  warehouseListQuery,
} from '../../patterns/warehouse-filter-bar';
import type { LookupEntry } from './types';

const t = messages.warehouseLayout;

export interface LookupResult {
  entries: LookupEntry[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
  refetch: () => void;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

export const lookupNote = (lookup: LookupResult, failed: string): string | undefined => {
  if (lookup.isError) return failed;
  if (lookup.truncated) return t.warehouse.lookupTruncated;

  return undefined;
};

export const lookupKeys = {
  warehouses: (filters: WarehouseFilters) =>
    ['warehouse-layout-lookups', 'warehouses', filters] as const,
};

export const useWarehouseOptions = (filters: WarehouseFilters, enabled = true): LookupResult => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.warehouses(filters),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: warehouseListQuery(filters) }, signal }),
      ),
  });
  const data = query.data;

  return {
    entries:
      (data === undefined ? undefined : visibleWarehouses(data.items, filters))?.map((item) => ({
        value: String(item.warehouseId),
        label: `${item.warehouseCode} · ${item.warehouseName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && data.page.total > data.items.length,
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};
