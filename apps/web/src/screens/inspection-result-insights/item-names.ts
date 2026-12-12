import { useQueries } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

export interface ItemName {
  code: string;
  name: string;
  label: string;
}

export const useItemNames = (itemIds: readonly (number | undefined)[]): Map<number, ItemName> => {
  const { client } = useApiClient();
  const ids = [...new Set(itemIds.filter((id): id is number => id !== undefined))];
  const results = useQueries({
    queries: ids.map((itemId) => ({
      queryKey: ['inspection-result-insights', 'item', itemId],
      queryFn: () =>
        runRequest(() => client.GET('/mdm/items/{itemId}', { params: { path: { itemId } } })),
      staleTime: 5 * 60_000,
    })),
  });
  const names = new Map<number, ItemName>();
  results.forEach((result, index) => {
    const item = result.data?.item;
    const id = ids[index];
    if (item !== undefined && id !== undefined)
      names.set(id, {
        code: item.itemCode,
        name: item.itemName,
        label: `${item.itemCode} · ${item.itemName}`,
      });
  });
  return names;
};
