import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { plantIdQuery } from '../../patterns/master-data-plant';
import { runRequest } from '../../patterns/request';
import { CODE_GROUPS, useCodeValueOptions } from './code-values';
import { toItemListQuery } from './filters';
import type { CodeValueOption } from './options';
import type { Item, ItemFilters, PageMeta } from './types';

type ItemDetailResponse = components['schemas']['ItemDetailResponse'];

export interface ItemListResponse {
  items: Item[];
  page: PageMeta;
}

export const itemKeys = {
  all: ['item-extended-attrs-items'] as const,
  lists: ['item-extended-attrs-items', 'list'] as const,
  list: (filters: ItemFilters, page: number, plantId: string, size: number = ITEM_LIST_PAGE_SIZE) =>
    ['item-extended-attrs-items', 'list', filters, page, plantId, size] as const,
  detail: (itemId: number) => ['item-extended-attrs-items', 'detail', itemId] as const,
  summary: (itemId: number) => ['item-extended-attrs-items', 'summary', itemId] as const,
};

export type ItemTypeOption = CodeValueOption;

export const useItemTypeOptions = (): UseQueryResult<ItemTypeOption[]> =>
  useCodeValueOptions(CODE_GROUPS.itemType);

export const ITEM_LIST_PAGE_SIZE = 100;

export const useItemList = (
  filters: ItemFilters,
  page: number,
  plantId = '',
  enabled = true,
  size: number = ITEM_LIST_PAGE_SIZE,
): UseQueryResult<ItemListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: itemKeys.list(filters, page, plantId, size),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/items', {
          params: {
            query: {
              ...toItemListQuery(filters, page),
              ...plantIdQuery(plantId),
              size,
            },
          },
          signal,
        }),
      ),
  });
};

export const itemDetailPath = (itemId: number): string => `/mdm/items/${String(itemId)}`;

export const useItemDetail = (itemId: number | null): UseQueryResult<ItemDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: itemKeys.detail(itemId ?? 0),
    enabled: itemId !== null,
    queryFn: ({ signal }) => {
      if (itemId === null) {
        throw new Error('품목을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/items/{itemId}', { params: { path: { itemId } }, signal }),
      );
    },
  });
};

export const INSPECTION_STANDARD_PATH = '/master-data/inspection-standard';

export const useIqcPlanPath = (): ((itemId: number) => Promise<string>) => {
  const { client } = useApiClient();
  return async (itemId) => {
    try {
      const { items } = await runRequest(() =>
        client.GET('/quality/inspection-plans', {
          params: { query: { inspectionTypeCode: 'IQC', itemId } },
        }),
      );
      const [plan] = items;
      return plan === undefined
        ? `${INSPECTION_STANDARD_PATH}?new=IQC&newItem=${String(itemId)}`
        : `${INSPECTION_STANDARD_PATH}?plan=${String(plan.inspectionPlanId)}&newVersion=1`;
    } catch {
      return `${INSPECTION_STANDARD_PATH}?type=IQC&item=${String(itemId)}`;
    }
  };
};
