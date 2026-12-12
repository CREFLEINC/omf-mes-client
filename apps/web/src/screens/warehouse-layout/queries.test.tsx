import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { layoutKeys, useDrawingContent, useLocationStock } from './queries';

const CONTENT_PATH = `/app/attachments/${String(5001)}/content`;
const PNG_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

const contentRoute = (calls: Request[]): StubRoute => ({
  match: (request) => new URL(request.url).pathname === CONTENT_PATH,
  respond: (request) => {
    calls.push(request);

    return new Response(PNG_BYTES, { status: 200, headers: { 'Content-Type': 'image/png' } });
  },
});

describe('useDrawingContent', () => {
  it('첨부 내용을 blob 으로 돌려준다', async () => {
    const calls: Request[] = [];
    const { result } = renderHookWithProviders(() => useDrawingContent(5001), {
      fetch: createStubFetch([contentRoute(calls)]),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    const blob = result.current.data;

    expect(blob).toBeInstanceOf(Blob);
    expect(new Uint8Array(await (blob as Blob).arrayBuffer())).toEqual(PNG_BYTES);
    expect(calls).toHaveLength(1);
  });

  it('⛔ 도면이 없으면 부르지 않는다 — 첨부 0번은 없는 자원이다', async () => {
    const calls: Request[] = [];
    const { result } = renderHookWithProviders(() => useDrawingContent(null), {
      fetch: createStubFetch([contentRoute(calls)]),
    });

    await waitFor(() => {
      expect(result.current.fetchStatus).toBe('idle');
    });

    expect(result.current.isPending).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('⭐ 심어 둔 파일이 그대로 나온다 — 방금 올린 그림을 다시 받지 않는다', async () => {
    const calls: Request[] = [];
    const file = new File([PNG_BYTES], 'layout.png', { type: 'image/png' });
    let attachmentId: number | null = null;

    const { result, rerender, queryClient } = renderHookWithProviders(
      () => useDrawingContent(attachmentId),
      { fetch: createStubFetch([contentRoute(calls)]) },
    );

    queryClient.setQueryData(layoutKeys.drawing(5001), file);
    attachmentId = 5001;
    rerender();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toBe(file);
    expect(calls).toHaveLength(0);
  });
});

describe('useLocationStock', () => {
  const BALANCES_PATH = '/inventory/balances';

  const balanceRow = (locationId: number) => ({
    groupBy: 'LOCATION',
    locationId,
    itemId: 1,
    ownershipTypeCode: 'OWNED',
    onHandQty: 1,
    reservedQty: 0,
    pickedQty: 0,
    blockedQty: 0,
    availableQty: 1,
    uomId: 7,
  });

  it('US2-4 ⭐ 창고 · 위치 묶음 · 200줄 쪽으로 끝 쪽까지 받는다 — 0 재고 줄은 달라고 하지 않는다', async () => {
    const calls: URL[] = [];
    const { result } = renderHookWithProviders(() => useLocationStock(12), {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === BALANCES_PATH,
          respond: (request) => {
            const url = new URL(request.url);
            const page = Number(url.searchParams.get('page'));

            calls.push(url);

            return jsonResponse({
              items: page === 1 ? [balanceRow(4), balanceRow(5)] : [balanceRow(6)],
              page: { page, size: 200, total: 3 },
            });
          },
        },
      ]),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data?.items.map((row) => row.locationId)).toEqual([4, 5, 6]);
    expect(result.current.data?.truncated).toBe(false);
    expect(calls.map((url) => url.searchParams.get('page'))).toEqual(['1', '2']);
    for (const url of calls) {
      expect(url.searchParams.get('warehouseId')).toBe('12');
      expect(url.searchParams.get('groupBy')).toBe('LOCATION');
      expect(url.searchParams.get('size')).toBe('200');
      expect(url.searchParams.has('includeZero')).toBe(false);
    }
  });

  it('⛔ 창고를 고르기 전에는 부르지 않는다', async () => {
    const { result } = renderHookWithProviders(() => useLocationStock(null), {
      fetch: createStubFetch([]),
    });

    await waitFor(() => {
      expect(result.current.fetchStatus).toBe('idle');
    });
    expect(result.current.isPending).toBe(true);
  });
});
