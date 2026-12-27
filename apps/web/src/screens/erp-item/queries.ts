import { useQuery, type UseQueryResult, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';
import { fetchUomList } from '../../patterns/uom-list';
import type { ErpItemListResult, SelectOption } from './types';

export interface ErpItemListQuery {
  q?: string;
  itemTypeCode?: string[];
  includeInactive?: boolean;
  page?: number;
  size?: number;
}

export const erpItemKeys = {
  all: ['erp-item'] as const,
  list: (query: ErpItemListQuery) => ['erp-item', 'list', query] as const,
  itemTypes: ['erp-item', 'lookup', 'item-types'] as const,
  uoms: ['erp-item', 'lookup', 'uoms'] as const,
};

export const useErpItemList = (query: ErpItemListQuery): UseQueryResult<ErpItemListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: erpItemKeys.list(query),
    queryFn: async ({ signal }) => {
      const data = await runRequest(() => client.GET('/mdm/items', { params: { query }, signal }));
      return { items: data.items, page: data.page };
    },
  });
};

export interface CodeLookup {
  options: SelectOption[];
  nameOf: (key: string | number) => string;
}

const EMPTY_OPTIONS: SelectOption[] = [];

const toLookup = (options: SelectOption[] | undefined): CodeLookup => {
  const list = options ?? EMPTY_OPTIONS;
  const names = new Map(list.map((option) => [option.value, option.label]));
  return { options: list, nameOf: (key) => names.get(String(key)) ?? String(key) };
};

export const useItemTypeLookup = (): CodeLookup => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: erpItemKeys.itemTypes,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: 'ITEM_TYPE', includeInactive: true, size: 100 } },
          signal,
        }),
      );
      return data.items.map((value) => ({
        value: value.code,
        label: masterName(value, value.codeName),
      }));
    },
  });
  return toLookup(query.data);
};

export const useUomLookup = (): CodeLookup => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: erpItemKeys.uoms,
    queryFn: async () => {
      const data = await fetchUomList(queryClient, client);
      return data.items.map((item) => ({ value: String(item.uomId), label: item.uomCode }));
    },
  });
  return toLookup(query.data);
};
