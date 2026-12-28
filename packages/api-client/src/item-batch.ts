import { createBatchedRead } from './read-batch';
import type { ItemTextRow } from './material-stock';

/** 품목 번호 또는 품목 코드. */
export type ItemKey = number | string;

/** 품목 상세(`Item`)와 이름이 같은 칸은 값도 같다. */
export type BatchedItem = ItemTextRow & { erpSpec: string | null };

/**
 * 품목 하나를 읽는다. 한 화면이 그려지며 함께 찾는 품목들은 모아서 요청 하나로 받는다.
 * 없는 품목은 `GET /mdm/items/{itemId}` 처럼 404 다. 저장에 쓸 ETag 가 필요하면 그 상세 조회를 쓴다.
 */
export const getItem = createBatchedRead<ItemKey, { item: BatchedItem }>(async (client, keys) => {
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
  if (data === undefined) return { error, response };

  const found = new Map<ItemKey, { item: BatchedItem }>();
  for (const row of data.items) {
    const result = { item: { ...row, erpSpec: row.itemSpec } };
    found.set(row.itemId, result);
    found.set(row.itemCode, result);
  }
  return { found, response };
});
