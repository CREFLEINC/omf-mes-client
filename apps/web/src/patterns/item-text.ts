import type { ApiClient } from '@omf-mes/api-client';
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

type Client = ApiClient['client'];
type ItemKey = number | string;

const EMPTY_MARK = '—';
const STALE_MS = 5 * 60_000;
const BATCH_SIZE = 100;
const NO_TEXT: ItemText = { name: null, spec: null };

const trimmed = (value: string | null | undefined): string | null => value?.trim() || null;

const keyOf = (ref: ItemRef): ItemKey | null => {
  if ('itemSpec' in ref) return null;
  if ('itemId' in ref) return ref.itemId != null && ref.itemId > 0 ? ref.itemId : null;
  const code = trimmed(ref.itemCode);
  return code === EMPTY_MARK || code === '-' ? null : code;
};

const fetchTexts = async (
  client: Client,
  keys: readonly ItemKey[],
): Promise<Map<ItemKey, ItemText>> => {
  const itemIds = keys.filter((key) => typeof key === 'number');
  const itemCodes = keys.filter((key) => typeof key === 'string');
  const { items } = await runRequest(() =>
    client.GET('/mdm/item-texts', {
      params: {
        query: {
          ...(itemIds.length === 0 ? {} : { itemIds }),
          ...(itemCodes.length === 0 ? {} : { itemCodes }),
        },
      },
    }),
  );

  return new Map(
    items.flatMap((item): [ItemKey, ItemText][] => {
      const text = { name: trimmed(item.itemName), spec: trimmed(item.itemSpec) };
      return [
        [item.itemId, text],
        [item.itemCode, text],
      ];
    }),
  );
};

interface Batch {
  keys: ItemKey[];
  texts: Promise<Map<ItemKey, ItemText>>;
}

const openBatches = new WeakMap<Client, Batch>();

/** 한 화면이 그려지며 함께 찾는 품목들을 모아 요청 하나로 받는다. */
const loadItemText = async (client: Client, key: ItemKey): Promise<ItemText> => {
  let batch = openBatches.get(client);

  if (batch === undefined || batch.keys.length >= BATCH_SIZE) {
    const keys: ItemKey[] = [];
    const opened: Batch = {
      keys,
      texts: Promise.resolve().then(() => {
        if (openBatches.get(client) === opened) openBatches.delete(client);
        return fetchTexts(client, keys);
      }),
    };
    batch = opened;
    openBatches.set(client, batch);
  }
  batch.keys.push(key);

  return (await batch.texts).get(key) ?? NO_TEXT;
};

export const useItemText = (ref: ItemRef): ItemText | undefined => {
  const { client } = useApiClient();
  const key = keyOf(ref);
  const query = useQuery({
    queryKey: ['item-spec', key],
    enabled: key !== null,
    staleTime: STALE_MS,
    queryFn: () => loadItemText(client, key ?? ''),
  });
  if ('itemSpec' in ref) return { name: null, spec: trimmed(ref.itemSpec) };
  if (key === null || query.isError) return NO_TEXT;
  return query.data;
};
