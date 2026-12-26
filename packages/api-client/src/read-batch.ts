import type { ApiClient } from './client';

export type Client = ApiClient['client'];

export interface BatchedResult<Value> {
  data?: Value;
  error?: unknown;
  response: Response;
}

export interface BatchAnswer<Key, Value> {
  found?: ReadonlyMap<Key, Value>;
  error?: unknown;
  response: Response;
}

interface OpenBatch<Key, Value> {
  keys: Set<Key>;
  answer: Promise<BatchAnswer<Key, Value>>;
}

const BATCH_SIZE = 100;

/**
 * 한 건씩 읽는 함수를 만든다. 한 화면이 그려지며 함께 찾는 것들은 모아서 `load` 한 번(100개씩)으로 받는다.
 * 답에 없는 것은 단건 조회처럼 404 이고, 요청이 실패하면 함께 찾은 것이 모두 그 실패를 받는다.
 * `scope` 는 조회 조건이다. 조건이 같은 것끼리만 모은다.
 */
export const createBatchedRead = <Key extends number | string, Value, Scope = undefined>(
  load: (client: Client, keys: readonly Key[], scope: Scope) => Promise<BatchAnswer<Key, Value>>,
): ((
  client: Client,
  key: Key,
  ...scope: Scope extends undefined ? [] : [Scope]
) => Promise<BatchedResult<Value>>) => {
  const openOf = new WeakMap<Client, Map<string, OpenBatch<Key, Value>>>();

  return async (client, key, ...[scope]) => {
    const open = openOf.get(client) ?? new Map<string, OpenBatch<Key, Value>>();
    openOf.set(client, open);
    const slot = JSON.stringify(scope ?? null);
    let batch = open.get(slot);

    if (batch === undefined || batch.keys.size >= BATCH_SIZE) {
      const keys = new Set<Key>();
      const opened: OpenBatch<Key, Value> = {
        keys,
        answer: Promise.resolve().then(() => {
          if (open.get(slot) === opened) open.delete(slot);
          return load(client, [...keys], scope as Scope);
        }),
      };
      batch = opened;
      open.set(slot, batch);
    }
    batch.keys.add(key);

    const { found, error, response } = await batch.answer;
    if (found === undefined) return { error, response };
    const data = found.get(key);

    return data === undefined
      ? { response: new Response(null, { status: 404 }) }
      : { data, response };
  };
};
