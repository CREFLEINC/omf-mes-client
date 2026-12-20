import { useQuery } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { runRequest } from './request';

export type ItemRef =
  | { itemId: number | null | undefined }
  | { itemCode: string | null | undefined }
  | { itemSpec: string | null | undefined };

export interface ItemText {
  name: string | null;
  spec: string | null;
}

const EMPTY_MARK = '—';
const STALE_MS = 5 * 60_000;
const CODE_MATCH_SIZE = 100;

const trimmed = (value: string | null | undefined): string | null => value?.trim() || null;

const toItemText = (item: { itemName: string; erpSpec?: string | null } | undefined): ItemText => ({
  name: trimmed(item?.itemName),
  spec: trimmed(item?.erpSpec),
});

const keyOf = (ref: ItemRef): number | string | null => {
  if ('itemSpec' in ref) return null;
  if ('itemId' in ref) return ref.itemId != null && ref.itemId > 0 ? ref.itemId : null;
  const code = trimmed(ref.itemCode);
  return code === EMPTY_MARK || code === '-' ? null : code;
};

export const useItemText = (ref: ItemRef): ItemText | undefined => {
  const { client } = useApiClient();
  const key = keyOf(ref);
  const query = useQuery({
    queryKey: ['item-spec', key],
    enabled: key !== null,
    staleTime: STALE_MS,
    queryFn: async (): Promise<ItemText> => {
      if (typeof key === 'number') {
        const data = await runRequest(() =>
          client.GET('/mdm/items/{itemId}', { params: { path: { itemId: key } } }),
        );
        return toItemText(data.item);
      }
      const data = await runRequest(() =>
        client.GET('/mdm/items', {
          params: { query: { q: key ?? '', includeInactive: true, size: CODE_MATCH_SIZE } },
        }),
      );
      return toItemText(data.items.find((item) => item.itemCode === key));
    },
  });
  if ('itemSpec' in ref) return { name: null, spec: trimmed(ref.itemSpec) };
  if (key === null || query.isError) return { name: null, spec: null };
  return query.data;
};
