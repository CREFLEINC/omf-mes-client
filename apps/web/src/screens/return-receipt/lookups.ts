import { getItem } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import type { LookupEntry, LookupSource } from '../../patterns/lookup-display';
import { codeValueName, masterName } from '../../patterns/master-name';
import { runRequest, toApiError } from '../../patterns/request';
import { fetchUomList } from '../../patterns/uom-list';
import {
  CUSTOMER_ROLE,
  LOOKUP_PAGE_SIZE,
  REASON_CODE_GROUP,
  RETURN_REASON_CODES,
  SHIPMENT_STATUS_CODE_GROUP,
  type CodeOption,
} from './codes';
import {
  toLocationView,
  toWarehouseView,
  type LocationView,
  type PageMeta,
  type WarehouseView,
} from './types';

const ROOT = 'return-receipt-lookups';

export interface ReceiptLookup extends LookupSource {
  entries: LookupEntry[];
  truncated: boolean;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

const toLookup = (
  data: { entries: LookupEntry[]; page: PageMeta } | undefined,
  isError: boolean,
  isLoading: boolean,
): ReceiptLookup => ({
  entries: data?.entries ?? EMPTY_ENTRIES,
  truncated: data !== undefined && data.page.total > data.entries.length,
  isError,
  isLoading,
});

const nameOr = (value: string): string =>
  value.trim() === '' ? messages.common.reference.unknown : value;

export const useUomLookup = (): ReceiptLookup => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [ROOT, 'uoms'],
    queryFn: async () => {
      const data = await fetchUomList(queryClient, client);

      return {
        entries: data.items.map((uom) => ({
          value: String(uom.uomId),
          label: nameOr(uom.uomCode),
          isActive: uom.isActive,
        })),
        page: data.page,
      };
    },
  });

  return toLookup(query.data, query.isError, query.isPending);
};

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
      queryKey: [ROOT, 'item-name', itemId] as const,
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

export const useShipmentStatusLookup = (): ReceiptLookup => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: [ROOT, 'code-values', SHIPMENT_STATUS_CODE_GROUP],
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: SHIPMENT_STATUS_CODE_GROUP, includeInactive: true } },
          signal,
        }),
      );

      return {
        entries: data.items.map((item) => ({
          value: item.code,
          label: nameOr(codeValueName(SHIPMENT_STATUS_CODE_GROUP, item)),
          isActive: item.isActive,
        })),
        page: data.page,
      };
    },
  });

  return toLookup(query.data, query.isError, query.isPending);
};

export interface CodeOptionSource {
  options: CodeOption[];
  isLoading: boolean;
  isError: boolean;
}

const toOptions = (
  data: CodeOption[] | undefined,
  isError: boolean,
  isLoading: boolean,
): CodeOptionSource => ({ options: data ?? [], isError, isLoading });

export const useCustomerOptions = (): CodeOptionSource => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: [ROOT, 'customers'],
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/partners', {
            params: { query: { roleTypeCode: CUSTOMER_ROLE, page, size } },
            signal,
          }),
        ),
      );

      return data.items
        .filter((partner) => partner.isActive)
        .map((partner) => ({
          value: String(partner.partnerId),
          label: `${partner.partnerCode} · ${nameOr(partner.partnerName)}`,
        }));
    },
  });

  return toOptions(query.data, query.isError, query.isPending);
};

export const useReasonOptions = (): CodeOptionSource => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: [ROOT, 'code-values', REASON_CODE_GROUP],
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: REASON_CODE_GROUP } },
          signal,
        }),
      );

      const options = data.items
        .filter((item) => item.isActive)
        .map((item) => ({ value: item.code, label: nameOr(masterName(item, item.codeName)) }));
      const returns = options.filter((option) => RETURN_REASON_CODES.includes(option.value));

      return returns.length > 0 ? returns : options;
    },
  });

  return toOptions(query.data, query.isError, query.isPending);
};

export interface OptionListResult<T> {
  items: T[];
  isLoading: boolean;
  isError: boolean;
  truncated: boolean;
  refetch: () => void;
}

const EMPTY: never[] = [];

export const useWarehouses = (): OptionListResult<WarehouseView> => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: [ROOT, 'warehouses'],
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { size: LOOKUP_PAGE_SIZE } }, signal }),
      );
      const items = data.items
        .map(toWarehouseView)
        .filter((warehouse) => warehouse.isActive)
        .sort((a, b) => Number(b.isDefect) - Number(a.isDefect));

      return { items, truncated: data.page.total > data.items.length };
    },
  });

  return {
    items: query.data?.items ?? EMPTY,
    isLoading: query.isPending,
    isError: query.isError,
    truncated: query.data?.truncated ?? false,
    refetch: () => void query.refetch(),
  };
};

export const useLocations = (warehouseId: number | null): OptionListResult<LocationView> => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: [ROOT, 'locations', warehouseId],
    enabled: warehouseId !== null,
    queryFn: async ({ signal }) => {
      if (warehouseId === null) throw new Error('창고를 고르기 전에는 위치를 조회하지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: { query: { warehouseId, size: LOOKUP_PAGE_SIZE } },
          signal,
        }),
      );

      return {
        items: data.items.map(toLocationView).filter((location) => location.isActive),
        truncated: data.page.total > data.items.length,
      };
    },
  });

  return {
    items: query.data?.items ?? EMPTY,
    isLoading: warehouseId !== null && query.isPending,
    isError: query.isError,
    truncated: query.data?.truncated ?? false,
    refetch: () => void query.refetch(),
  };
};
