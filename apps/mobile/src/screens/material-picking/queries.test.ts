import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { usePickingOrders, useLotStock } from './queries';

const order = (pickingOrderId: number) => ({
  pickingOrderId,
  pickingOrderNo: `SYN-PK-${String(pickingOrderId)}`,
  pickingTypeCode: 'MATERIAL',
  sourceDocumentTypeCode: 'MATERIAL_ISSUE_REQUEST',
  sourceDocumentId: 3,
  warehouseId: 11,
  statusCode: 'REGISTERED',
});

describe('자재 피킹 목록 — 출고 요청 대기 · 배포', () => {
  it('US5-5 대기 요청은 목록에 없고(피킹 지시 없음), 배포로 지시가 생기면 다시 받을 때 보인다', async () => {
    let released = false;
    const paths: string[] = [];
    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/logistics/picking-orders',
        respond: (request) => {
          paths.push(new URL(request.url).pathname);
          const items = released ? [order(7)] : [];
          return jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
        },
      },
    ]);

    const { result } = renderHookWithProviders(() => usePickingOrders(), { fetch });

    await waitFor(() => expect(result.current.data).toEqual([]));

    released = true;
    await result.current.refetch();

    await waitFor(() =>
      expect(result.current.data?.map((each) => each.pickingOrderId)).toEqual([7]),
    );
    expect(paths.every((path) => path === '/logistics/picking-orders')).toBe(true);
  });
});

describe('scanned LOT stock location', () => {
  const mount = (rows: { locationId: number; onHandQty: number }[]) => {
    const urls: URL[] = [];
    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/inventory/balances',
        respond: (request) => {
          urls.push(new URL(request.url));
          return jsonResponse({
            items: rows.map((row) => ({ lotId: 5, ...row })),
            page: { page: 1, size: 100, total: rows.length },
          });
        },
      },
    ]);
    const hook = renderHookWithProviders(
      () => useLotStock(5, { warehouseId: 11, locationId: 21 }),
      { fetch },
    );
    return { ...hook, urls };
  };
  it('uses the actual LOT in its unique location when the planned location has no stock', async () => {
    const { result, urls } = mount([{ locationId: 22, onHandQty: 12 }]);
    await waitFor(() => expect(result.current.data).toEqual({ qty: 12, locationId: 22 }));
    expect(urls[0]?.searchParams.get('lotId')).toBe('5');
    expect(urls[0]?.searchParams.get('warehouseId')).toBe('11');
    expect(urls[0]?.searchParams.has('locationId')).toBe(false);
  });
  it('prefers stock in the planned location without summing other locations', async () => {
    const { result } = mount([
      { locationId: 21, onHandQty: 4 },
      { locationId: 22, onHandQty: 12 },
    ]);
    await waitFor(() => expect(result.current.data).toEqual({ qty: 4, locationId: 21 }));
  });
  it('blocks ambiguous locations instead of inventing a source', async () => {
    const { result } = mount([
      { locationId: 22, onHandQty: 4 },
      { locationId: 23, onHandQty: 12 },
    ]);
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});
