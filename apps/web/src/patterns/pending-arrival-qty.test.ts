import { createApiClient, type components } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse } from '../test/api-harness';
import { fetchPendingArrivalQty } from './pending-arrival-qty';

type MaterialRequest = components['schemas']['MaterialIssueRequest'];

const LIST = '/logistics/material-issue-requests';
const ARRIVALS = '/logistics/replenishment-requests/arrivals';

const request = (
  id: number,
  qty: { requestedQty: number; issuedQty: number } | null,
  lineCount = 1,
): MaterialRequest => ({
  materialIssueRequestId: id,
  issueRequestNo: `MIR-${String(id)}`,
  workOrderId: null,
  destinationLocationId: 501,
  statusCode: 'REGISTERED',
  replenishmentStatus: 'DISPATCHED',
  lineCount,
  qtySummary: qty === null ? null : { ...qty, closedQty: 0, uomCode: 'EA' },
});

const page = (items: unknown[]) =>
  jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });

describe('fetchPendingArrivalQty', () => {
  it('미출고 수량과 아직 받지 않은 출고 수량을 품목별로 더한다', async () => {
    const queries: URL[] = [];
    const { client } = createApiClient({
      baseUrl: 'http://api.test',
      fetch: createStubFetch([
        {
          match: (req) => new URL(req.url).pathname === LIST,
          respond: (req) => {
            const url = new URL(req.url);
            queries.push(url);
            return page(
              url.searchParams.get('itemId') === '601'
                ? [
                    request(1, { requestedQty: 120, issuedQty: 0 }),
                    request(2, { requestedQty: 160, issuedQty: 100 }),
                    request(3, null, 2),
                  ]
                : [],
            );
          },
        },
        {
          match: (req) => new URL(req.url).pathname === `${LIST}/3`,
          respond: () =>
            jsonResponse({
              materialIssueRequest: request(3, null, 2),
              lines: [
                { itemId: 601, requestedQty: 40, issuedQty: 10 },
                { itemId: 999, requestedQty: 7000, issuedQty: 0 },
              ],
            }),
        },
        {
          match: (req) => new URL(req.url).pathname === ARRIVALS,
          respond: (req) => {
            const url = new URL(req.url);
            queries.push(url);
            return page([
              url.searchParams.get('receiptState') === 'PARTIAL'
                ? { lines: [{ itemId: 601, issueQty: 50, receivedQty: 45, remainingQty: 5 }] }
                : { lines: [{ itemId: 602, issueQty: 9 }] },
            ]);
          },
        },
      ]),
    });

    const pending = await fetchPendingArrivalQty(
      client,
      { plantId: 11, warehouseId: 7001 },
      [601, 602, 603, 601],
    );

    expect([...pending]).toEqual([
      [601, 120 + 60 + 30 + 5],
      [602, 9],
    ]);
    const lists = queries.filter((url) => url.pathname === LIST);
    expect(lists).toHaveLength(3);
    expect(lists.every((url) => url.searchParams.get('destinationWarehouseId') === '7001')).toBe(
      true,
    );
    expect(lists[0]?.search).toContain('DISPATCHED');
  });
});
