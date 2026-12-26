import { getItem, type ItemKey } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { runRequest, toApiError } from './request';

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
const NO_TEXT: ItemText = { name: null, spec: null };

const trimmed = (value: string | null | undefined): string | null => value?.trim() || null;

const keyOf = (ref: ItemRef): ItemKey | null => {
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
    queryFn: async () => {
      try {
        const { item } = await runRequest(() => getItem(client, key ?? ''));
        return { name: trimmed(item.itemName), spec: trimmed(item.erpSpec) };
      } catch (error) {
        const failure = toApiError(error);
        if (failure.kind === 'http' && failure.status === 404) return NO_TEXT;
        throw error;
      }
    },
  });
  if ('itemSpec' in ref) return { name: null, spec: trimmed(ref.itemSpec) };
  if (key === null || query.isError) return NO_TEXT;
  return query.data;
};
