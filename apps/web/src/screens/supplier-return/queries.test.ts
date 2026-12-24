// @vitest-environment jsdom

import { NETWORK_ERROR } from '@omf-mes/api-client';
import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { ApiRequestError } from '../../patterns/request';
import { balanceFixtures, goodsReceiptFixtures, goodsReceiptLineFixtures } from './fixtures';
import {
  BALANCE_PAGE_SIZE,
  isReceiptNotFound,
  useGoodsReceiptDetail,
  useOnHandBalances,
} from './queries';

const DETAIL_PATH = '/logistics/goods-receipts/9001';

const detailRoute = {
  match: (request: Request): boolean =>
    request.method === 'GET' && new URL(request.url).pathname === DETAIL_PATH,
  respond: (): Response =>
    jsonResponse({ goodsReceipt: goodsReceiptFixtures[0], lines: goodsReceiptLineFixtures }),
};

const recordingFetch = (): { fetch: ReturnType<typeof createStubFetch>; paths: string[] } => {
  const paths: string[] = [];
  const stub = createStubFetch([detailRoute]);

  return {
    paths,
    fetch: async (request) => {
      paths.push(new URL(request.url).pathname);

      return stub(request);
    },
  };
};

const settle = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
};

describe('useGoodsReceiptDetail', () => {
  it('고르지 않았으면 조회가 서지 않는다', async () => {
    const { fetch, paths } = recordingFetch();
    const { result } = renderHookWithProviders(() => useGoodsReceiptDetail(null), { fetch });

    await settle();

    expect(paths).toEqual([]);
    expect(result.current.fetchStatus).toBe('idle');
    expect(result.current.isError).toBe(false);
  });
});

const BALANCES_PATH = '/inventory/balances';

const balancesRoute = (
  page: Partial<{ page: number; size: number; total: number }> = {},
): StubRoute => ({
  match: (request: Request): boolean =>
    request.method === 'GET' && new URL(request.url).pathname === BALANCES_PATH,
  respond: (request: Request): Response => {
    const itemId = new URL(request.url).searchParams.get('itemId');
    const items = balanceFixtures.filter((balance) => String(balance.itemId) === itemId);

    return jsonResponse({ items, page: { page: 1, size: 50, total: items.length, ...page } });
  },
});

const recordingBalanceFetch = (routes: StubRoute[]): { fetch: StubFetch; urls: URL[] } => {
  const urls: URL[] = [];
  const stub = createStubFetch(routes);

  return {
    urls,
    fetch: async (request) => {
      urls.push(new URL(request.url));

      return stub(request);
    },
  };
};

describe('useOnHandBalances', () => {
  it('창고를 모르면 조회가 서지 않는다', async () => {
    const { fetch, urls } = recordingBalanceFetch([balancesRoute()]);
    const { result } = renderHookWithProviders(() => useOnHandBalances(null, [9301]), { fetch });

    await settle();

    expect(urls).toEqual([]);
    expect(result.current.items).toEqual([]);
    expect(result.current.isError).toBe(false);
  });

  it('창고를 모르는 채 다시 불러도 요청이 나가지 않는다', async () => {
    const { fetch, urls } = recordingBalanceFetch([balancesRoute()]);
    const { result } = renderHookWithProviders(() => useOnHandBalances(null, [9301]), { fetch });

    await settle();
    act(() => {
      result.current.refetch();
    });
    await settle();

    expect(urls).toEqual([]);
  });

  it('품목이 하나도 없으면 요청이 없다', async () => {
    const { fetch, urls } = recordingBalanceFetch([balancesRoute()]);
    const { result } = renderHookWithProviders(() => useOnHandBalances(9701, []), { fetch });

    await settle();

    expect(urls).toEqual([]);
    expect(result.current.items).toEqual([]);
  });

  it('창고·품목·묶는 축·0 포함·쪽 크기를 함께 싣는다', async () => {
    const { fetch, urls } = recordingBalanceFetch([balancesRoute()]);
    const { result } = renderHookWithProviders(() => useOnHandBalances(9701, [9301]), { fetch });

    await waitFor(() => {
      expect(result.current.items[0]?.isLoading).toBe(false);
    });

    expect(urls).toHaveLength(1);
    expect(Object.fromEntries(urls[0]?.searchParams ?? [])).toEqual({
      warehouseId: '9701',
      itemId: '9301',
      groupBy: 'LOCATION',
      includeZero: 'true',
      size: String(BALANCE_PAGE_SIZE),
    });
  });

  it('품목마다 한 번씩 나가고 같은 품목은 한 번만 나간다', async () => {
    const { fetch, urls } = recordingBalanceFetch([balancesRoute()]);
    const { result } = renderHookWithProviders(() => useOnHandBalances(9701, [9301, 9302, 9301]), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.items.every((item) => !item.isLoading)).toBe(true);
    });

    expect(urls.map((url) => url.searchParams.get('itemId')).sort()).toEqual(['9301', '9302']);
    expect(result.current.items.map((item) => item.itemId)).toEqual([9301, 9302]);
  });
});

describe('isReceiptNotFound', () => {
  it('404만 없는 전표로 본다', () => {
    expect(isReceiptNotFound(new ApiRequestError({ kind: 'http', status: 404 }))).toBe(true);
    expect(isReceiptNotFound(new ApiRequestError({ kind: 'http', status: 500 }))).toBe(false);
    expect(isReceiptNotFound(new ApiRequestError(NETWORK_ERROR))).toBe(false);
  });
});
