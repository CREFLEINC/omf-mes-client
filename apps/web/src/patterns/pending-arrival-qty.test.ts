import { createApiClient } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse } from '../test/api-harness';
import { fetchPendingArrivalQty } from './pending-arrival-qty';

const INCOMING = '/logistics/replenishment-requests/incoming';

const clientAnswering = (incomingOf: (itemId: number) => number) => {
  const queries: URLSearchParams[] = [];
  const { client } = createApiClient({
    baseUrl: 'http://api.test',
    fetch: createStubFetch([
      {
        match: (req) => new URL(req.url).pathname === INCOMING,
        respond: (req) => {
          const { searchParams } = new URL(req.url);
          queries.push(searchParams);

          return jsonResponse({
            items: (searchParams.get('itemIds') ?? '').split(',').map((id) => ({
              itemId: Number(id),
              notIssuedQty: incomingOf(Number(id)),
              onTheWayQty: 0,
              incomingQty: incomingOf(Number(id)),
            })),
          });
        },
      },
    ]),
  });

  return { client, queries };
};

describe('fetchPendingArrivalQty', () => {
  it('품목을 한 번에 물어 들어올 수량이 있는 품목만 돌려준다', async () => {
    const { client, queries } = clientAnswering((itemId) => (itemId === 603 ? 0 : itemId - 600));

    const pending = await fetchPendingArrivalQty(
      client,
      { plantId: 11, warehouseId: 7001 },
      [601, 602, 603, 601],
    );

    expect([...pending]).toEqual([
      [601, { incomingQty: 1, returnPendingQty: 0 }],
      [602, { incomingQty: 2, returnPendingQty: 0 }],
    ]);
    expect(queries.map((query) => query.toString())).toEqual([
      'plantId=11&productionWarehouseId=7001&itemIds=601%2C602%2C603',
    ]);
  });

  it('품목이 200개를 넘으면 200개씩 나눠 묻는다', async () => {
    const { client, queries } = clientAnswering(() => 1);
    const itemIds = Array.from({ length: 450 }, (_, index) => index + 1);

    const pending = await fetchPendingArrivalQty(
      client,
      { plantId: 11, warehouseId: 7001 },
      itemIds,
    );

    expect(pending.size).toBe(450);
    expect(queries.map((query) => query.get('itemIds')?.split(',').length)).toEqual([200, 200, 50]);
  });

  it('품목이 없으면 묻지 않는다', async () => {
    const { client, queries } = clientAnswering(() => 1);

    const pending = await fetchPendingArrivalQty(client, { plantId: 11, warehouseId: 7001 }, []);

    expect(pending.size).toBe(0);
    expect(queries).toHaveLength(0);
  });
});
