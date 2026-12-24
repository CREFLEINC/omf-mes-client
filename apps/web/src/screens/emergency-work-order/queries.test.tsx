import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderHookWithProviders, type StubFetch } from '../../test/api-harness';
import { useItemBoms, useItemRoutings, useRoutingOperations } from './queries';

const collecting = (): { urls: string[]; fetch: StubFetch } => {
  const urls: string[] = [];
  const fetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    urls.push(`${url.pathname}${url.search}`);
    return jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } });
  };

  return { urls, fetch };
};

describe('고르기 전 조회를 열지 않는다', () => {
  it('⛔ 품목을 고르기 전에는 BOM·Routing 요청을 만들지 않는다 — 0 으로 부르지도 않는다', async () => {
    const { urls, fetch } = collecting();

    renderHookWithProviders(
      () => ({
        boms: useItemBoms(null),
        routings: useItemRoutings(null),
        operations: useRoutingOperations(null),
      }),
      { fetch },
    );

    await waitFor(() => {
      expect(urls).toEqual([]);
    });
  });

  it('⛔ 고르기 전 상태가 «오류»가 아니다 — 실패 배너가 미리 뜨지 않는다', async () => {
    const { fetch } = collecting();

    const { result } = renderHookWithProviders(
      () => ({
        boms: useItemBoms(null),
        routings: useItemRoutings(null),
        operations: useRoutingOperations(null),
      }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.boms.fetchStatus).toBe('idle');
    });
    for (const query of Object.values(result.current)) {
      expect(query.isError).toBe(false);
      expect(query.fetchStatus).toBe('idle');
    }
  });
});

describe('고른 뒤의 조회', () => {
  it('⛔ BOM·Routing 을 「지금 쓸 수 있는 것만」으로 조회한다 — 폐기된 것으로 발행되지 않게', async () => {
    const { urls, fetch } = collecting();

    renderHookWithProviders(() => ({ boms: useItemBoms(5001), routings: useItemRoutings(5001) }), {
      fetch,
    });

    await waitFor(() => {
      expect(urls).toHaveLength(2);
    });
    expect(urls).toContain('/planning/boms?parentItemId=5001&usableOnly=true');
    expect(urls).toContain('/planning/routings?itemId=5001&usableOnly=true');
  });

  it('공정은 고른 개정의 것만 조회한다', async () => {
    const { urls, fetch } = collecting();

    renderHookWithProviders(() => useRoutingOperations(31), { fetch });

    await waitFor(() => {
      expect(urls).toEqual(['/planning/routings/31/operations']);
    });
  });
});
