import type { components } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type ItemInspectionLevel = components['schemas']['ItemInspectionLevel'];
type ItemInspectionLevelHistory = components['schemas']['ItemInspectionLevelHistory'];

export const PAGE_SIZE = 100;

export const inspectionLevelKeys = {
  all: ['inspection-level'] as const,
  itemHistory: (itemId: number) => ['inspection-level', 'history', itemId] as const,
};

export interface PageMetaView {
  page: number;
  size: number;
  total: number;
}

export interface Paged<T> {
  items: T[];
  page: PageMetaView;
}

const ALL_PAGE_SIZE = 100;

export const useItemInspectionLevelHistories = (itemId: number) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: inspectionLevelKeys.itemHistory(itemId),
    queryFn: async (): Promise<ItemInspectionLevelHistory[]> => {
      const items: ItemInspectionLevelHistory[] = [];
      for (let page = 1; ; page += 1) {
        const data: Paged<ItemInspectionLevelHistory> = await runRequest(() =>
          client.GET('/quality/item-inspection-level-histories', {
            params: { query: { itemId, page, size: ALL_PAGE_SIZE } },
          }),
        );
        items.push(...data.items);
        if (items.length >= data.page.total || data.items.length === 0) return items;
      }
    },
  });
};

export const useItemInspectionLevel = (itemId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...inspectionLevelKeys.all, 'item', itemId] as const,
    enabled: itemId !== null,
    queryFn: (): Promise<ItemInspectionLevel | null> =>
      runRequest(() =>
        client.GET('/quality/item-inspection-levels', {
          params: { query: { itemId: itemId ?? 0, page: 1, size: 1 } },
        }),
      ).then((paged: Paged<ItemInspectionLevel>) => paged.items[0] ?? null),
  });
};
