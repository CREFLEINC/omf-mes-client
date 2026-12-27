import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import {
  layoutKeys,
  useDrawingContent,
  useLocationStockPage,
  useStockedLocationIds,
} from './queries';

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

describe('창고 배치도의 재고 조회', () => {
  it('재고가 있는 위치는 창고마다 한 번만 묻고 도착한 재고가 있는 위치만 쓴다', async () => {
    const calls: URL[] = [];
    const { result } = renderHookWithProviders(() => useStockedLocationIds(12), {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === '/inventory/stocked-locations',
          respond: (request) => {
            calls.push(new URL(request.url));

            return jsonResponse({ locationIds: [4, 5], inTransitLocationIds: [5, 6] });
          },
        },
      ]),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toEqual([4, 5]);
    expect(calls.map((url) => url.search)).toEqual(['?warehouseId=12']);
  });

  it('고른 위치의 재고는 그 위치와 하위 위치만 위치 코드 순으로 한 쪽씩 묻는다', async () => {
    const calls: URL[] = [];
    const { result } = renderHookWithProviders(() => useLocationStockPage(12, 3, 2), {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === '/inventory/balances',
          respond: (request) => {
            calls.push(new URL(request.url));

            return jsonResponse({ items: [], page: { page: 2, size: 100, total: 130 } });
          },
        },
      ]),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(calls.map((url) => url.search)).toEqual([
      '?scopeLocationId=3&groupBy=LOCATION&sort=locationCode&page=2&size=100',
    ]);
  });
});
