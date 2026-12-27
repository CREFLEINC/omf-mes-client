import { messages } from '@omf-mes/i18n';
import { getItem, type components } from '@omf-mes/api-client';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import type { LookupEntry, LookupSource } from '../../patterns/lookup-display';
import { masterName } from '../../patterns/master-name';
import { runRequest, toApiError } from '../../patterns/request';
import { fetchUomList } from '../../patterns/uom-list';

type Warehouse = components['schemas']['Warehouse'];

export interface ExpeditedLookup extends LookupSource {
  entries: LookupEntry[];
  truncated: boolean;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

const nameOr = (value: string): string =>
  value.trim() === '' ? messages.common.reference.unknown : value;

const isNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

const PENDING_SOURCE: LookupSource = { entries: EMPTY_ENTRIES, isError: false, isLoading: true };

export interface ItemNameLookup {
  of: (itemId: number) => LookupSource;
  isError: boolean;
  refetch: () => void;
}

export const useItemNames = (itemIds: readonly number[]): ItemNameLookup => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(itemIds)].sort((left, right) => left - right);

  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: ['expedited-shipment-lookups', 'item-name', itemId] as const,
      queryFn: () => runRequest(() => getItem(client, itemId)),
    })),
  });

  return {
    of: (itemId) => {
      const index = uniqueIds.indexOf(itemId);
      const result = index === -1 ? undefined : results[index];

      if (result === undefined) return PENDING_SOURCE;

      const item = result.data?.item;

      return {
        entries:
          item === undefined
            ? EMPTY_ENTRIES
            : [
                {
                  value: String(itemId),
                  label: `${item.itemCode} · ${nameOr(masterName(item, item.itemName))}`,
                  isActive: item.isActive,
                },
              ],
        isError: result.isError && !isNotFound(result.error),
        isLoading: result.isPending,
      };
    },
    isError: results.some((result) => result.isError && !isNotFound(result.error)),
    refetch: () => {
      for (const result of results) void result.refetch();
    },
  };
};

export const useUomLookup = (): ExpeditedLookup => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['expedited-shipment-lookups', 'uoms'],
    queryFn: async () => {
      const data = await fetchUomList(queryClient, client);

      return {
        entries: data.items.map((uom) => ({
          value: String(uom.uomId),
          label: nameOr(uom.uomCode),
          isActive: uom.isActive,
        })),
        total: data.page.total,
      };
    },
  });

  return {
    entries: query.data?.entries ?? EMPTY_ENTRIES,
    truncated: query.data !== undefined && query.data.total > query.data.entries.length,
    isError: query.isError,
    isLoading: query.isPending,
  };
};

export interface WarehouseOption {
  warehouseId: number;
  label: string;
}

export const toWarehouseOptions = (
  items: readonly Warehouse[],
  dividedItems: readonly Warehouse[],
): WarehouseOption[] => {
  const divided = new Set(dividedItems.map((item) => item.warehouseId));
  return items
    .filter((item) => !divided.has(item.warehouseId))
    .map((item) => ({
      warehouseId: item.warehouseId,
      label: `${item.warehouseCode} · ${item.warehouseName}`,
    }));
};

export const useActiveWarehouses = () => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['expedited-shipment-lookups', 'warehouses'],
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { includeInactive: false } }, signal }),
      ),
  });
};

export const useDividedWarehouses = () => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['expedited-shipment-lookups', 'warehouses', 'divided'],
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/warehouses', {
          params: { query: { includeInactive: false, dividedOnly: true } },
          signal,
        }),
      ),
  });
};

export type WarehouseResolution =
  | { kind: 'PENDING' }
  | { kind: 'ERROR' }
  | { kind: 'NONE' }
  | { kind: 'AUTO'; warehouseId: number; label: string }
  | { kind: 'AMBIGUOUS'; options: WarehouseOption[] };

export const resolveWarehouse = (
  options: WarehouseOption[] | undefined,
  isPending: boolean,
  isError: boolean,
): WarehouseResolution => {
  if (isPending) return { kind: 'PENDING' };
  if (isError || options === undefined) return { kind: 'ERROR' };
  if (options.length === 0) return { kind: 'NONE' };
  const [only] = options;
  if (options.length === 1 && only !== undefined) {
    return { kind: 'AUTO', warehouseId: only.warehouseId, label: only.label };
  }

  return { kind: 'AMBIGUOUS', options };
};

export const resolvedWarehouseId = (
  resolution: WarehouseResolution,
  chosen: string,
): number | null => {
  if (resolution.kind === 'AUTO') return resolution.warehouseId;
  if (resolution.kind !== 'AMBIGUOUS') return null;

  const parsed = Number(chosen);
  return chosen !== '' && Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};
