import type { ApiClient } from './client';
import type { ItemTextRow } from './material-stock';

type Client = ApiClient['client'];

/** 품목 번호 또는 품목 코드. */
export type ItemKey = number | string;

/** 품목 상세(`Item`)와 이름이 같은 칸은 값도 같다. */
export type BatchedItem = ItemTextRow & { erpSpec: string | null };

export interface ItemResult {
  data?: { item: BatchedItem };
  error?: unknown;
  response: Response;
}

interface Batch {
  keys: Set<ItemKey>;
  resultOf: Promise<(key: ItemKey) => ItemResult>;
}

const BATCH_SIZE = 100;
const openBatches = new WeakMap<Client, Batch>();

const fetchBatch = async (
  client: Client,
  keys: readonly ItemKey[],
): Promise<(key: ItemKey) => ItemResult> => {
  const itemIds = keys.filter((key) => typeof key === 'number');
  const itemCodes = keys.filter((key) => typeof key === 'string');
  const { data, error, response } = await client.GET('/mdm/item-texts', {
    params: {
      query: {
        ...(itemIds.length === 0 ? {} : { itemIds }),
        ...(itemCodes.length === 0 ? {} : { itemCodes }),
      },
    },
  });
  if (data === undefined) return () => ({ error, response });

  const found = new Map<ItemKey, ItemResult>();
  for (const row of data.items) {
    const result = { data: { item: { ...row, erpSpec: row.itemSpec } }, response };
    found.set(row.itemId, result);
    found.set(row.itemCode, result);
  }
  return (key) => found.get(key) ?? { response: new Response(null, { status: 404 }) };
};

/**
 * 품목 하나를 읽는다. 한 화면이 그려지며 함께 찾는 품목들은 모아서 요청 하나로 받는다.
 * 없는 품목은 `GET /mdm/items/{itemId}` 처럼 404 다. 저장에 쓸 ETag 가 필요하면 그 상세 조회를 쓴다.
 */
export const getItem = async (client: Client, key: ItemKey): Promise<ItemResult> => {
  let batch = openBatches.get(client);

  if (batch === undefined || batch.keys.size >= BATCH_SIZE) {
    const keys = new Set<ItemKey>();
    const opened: Batch = {
      keys,
      resultOf: Promise.resolve().then(() => {
        if (openBatches.get(client) === opened) openBatches.delete(client);
        return fetchBatch(client, [...keys]);
      }),
    };
    batch = opened;
    openBatches.set(client, batch);
  }
  batch.keys.add(key);

  return (await batch.resultOf)(key);
};
