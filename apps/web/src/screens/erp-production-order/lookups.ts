import { getItem } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { masterName } from '../../patterns/master-name';
import { runRequest, toApiError } from '../../patterns/request';
import { fetchUomList } from '../../patterns/uom-list';
import type { SelectOption } from './types';

const t = messages.erpProductionOrder;

export interface NameLookup {
  nameOf: (id: number | null | undefined) => string;
}

const toLookup = (
  options: SelectOption[] | undefined,
  isLoading: boolean,
  isError: boolean,
): NameLookup => {
  const names = new Map((options ?? []).map((option) => [option.value, option.label]));
  return {
    nameOf: (id) => {
      if (id === null || id === undefined) return t.values.missing;
      if (isError) return t.values.failedName;
      if (isLoading) return t.values.loadingName;
      return names.get(String(id)) ?? t.values.unknown;
    },
  };
};

export const lookupKeys = {
  uoms: ['erp-production-order', 'lookup', 'uoms'] as const,
  codes: (groupCode: string) => ['erp-production-order', 'lookup', 'codes', groupCode] as const,
  item: (itemId: number) => ['erp-production-order', 'lookup', 'item', itemId] as const,
};

export const useUomLookup = (): NameLookup => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: lookupKeys.uoms,
    queryFn: async () => {
      const data = await fetchUomList(queryClient, client);
      return data.items.map((item) => ({ value: String(item.uomId), label: item.uomCode }));
    },
  });
  return toLookup(query.data, query.isPending, query.isError);
};

export interface CodeLookup {
  options: SelectOption[];
  nameOf: (code: string) => string;
}

const EMPTY_OPTIONS: SelectOption[] = [];

const useCodeLookup = (groupCode: string): CodeLookup => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.codes(groupCode),
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/code-values', {
            params: { query: { codeGroupCode: groupCode, includeInactive: true, page, size } },
            signal,
          }),
        ),
      );
      return data.items.map((value) => ({
        value: value.code,
        label: masterName(value, value.codeName),
      }));
    },
  });
  const options = query.data ?? EMPTY_OPTIONS;
  const names = new Map(options.map((option) => [option.value, option.label]));
  return { options, nameOf: (code) => names.get(code) ?? code };
};

export const useStatusLookup = (): CodeLookup => useCodeLookup('PRODUCTION_ORDER_STATUS');

export const useStorageLocationNames = (): ((code: string) => string) => {
  const lookup = useCodeLookup('SL_TYPE');
  return (code) => {
    const name = lookup.nameOf(code);
    return name === code ? code : `${code} · ${name}`;
  };
};

const isNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);
  return apiError.kind === 'http' && apiError.status === 404;
};

export const useItemNames = (itemIds: readonly number[]): ((itemId: number) => string) => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(itemIds)];
  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: lookupKeys.item(itemId),
      queryFn: () => runRequest(() => getItem(client, itemId)),
    })),
  });
  const labels = new Map(
    uniqueIds.map((itemId, index) => {
      const result = results[index];
      if (result === undefined || result.isPending) return [itemId, t.values.loadingName];
      if (result.data !== undefined) {
        const { itemCode, itemName } = result.data.item;
        return [itemId, `${itemCode} · ${itemName}`];
      }
      return [itemId, isNotFound(result.error) ? t.values.unknown : t.values.failedName];
    }),
  );
  return (itemId) => labels.get(itemId) ?? t.values.unknown;
};
