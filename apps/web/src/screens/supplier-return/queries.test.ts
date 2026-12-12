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

  it('고르지 않은 채 다시 불러도 요청이 나가지 않는다', async () => {
    const { fetch, paths } = recordingFetch();
    const { result } = renderHookWithProviders(() => useGoodsReceiptDetail(null), { fetch });

    await settle();

    await act(async () => {
      await result.current.refetch();
    });
    await settle();

    expect(paths).toEqual([]);
  });

  it('고르면 그 전표의 경로로 한 번 나간다', async () => {
    const { fetch, paths } = recordingFetch();
    const { result } = renderHookWithProviders(() => useGoodsReceiptDetail(9001), { fetch });

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    expect(paths).toEqual([DETAIL_PATH]);
    expect(result.current.data?.lines).toHaveLength(goodsReceiptLineFixtures.length);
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

  it('품목마다의 잔액 줄을 그 품목 자리에 담는다', async () => {
    const { fetch } = recordingBalanceFetch([balancesRoute()]);
    const { result } = renderHookWithProviders(() => useOnHandBalances(9701, [9301]), { fetch });

    await waitFor(() => {
      expect(result.current.items[0]?.entries.length).toBeGreaterThan(0);
    });

    expect(result.current.items[0]?.entries).toEqual(
      balanceFixtures
        .filter((balance) => balance.itemId === 9301)
        .map((balance) => ({
          lotId: balance.lotId,
          locationId: balance.locationId,
          onHandQty: balance.onHandQty,
          uomId: balance.uomId,
        })),
    );
  });

  it('전체 건수가 받은 건수보다 많으면 잘린 것으로 낸다', async () => {
    const { fetch } = recordingBalanceFetch([balancesRoute({ total: 99 })]);
    const { result } = renderHookWithProviders(() => useOnHandBalances(9701, [9301]), { fetch });

    await waitFor(() => {
      expect(result.current.items[0]?.isLoading).toBe(false);
    });

    expect(result.current.items[0]?.truncated).toBe(true);
    expect(result.current.truncated).toBe(true);
  });

  it('잘리지 않았으면 그렇게 낸다', async () => {
    const { fetch } = recordingBalanceFetch([balancesRoute()]);
    const { result } = renderHookWithProviders(() => useOnHandBalances(9701, [9301]), { fetch });

    await waitFor(() => {
      expect(result.current.items[0]?.isLoading).toBe(false);
    });

    expect(result.current.items[0]?.truncated).toBe(false);
    expect(result.current.truncated).toBe(false);
  });

  it('실패한 품목만 실패로 낸다', async () => {
    const failing: StubRoute = {
      match: (request) =>
        request.method === 'GET' &&
        new URL(request.url).pathname === BALANCES_PATH &&
        new URL(request.url).searchParams.get('itemId') === '9302',
      respond: () => jsonResponse({ message: '' }, { status: 500 }),
    };
    const { fetch } = recordingBalanceFetch([failing, balancesRoute()]);
    const { result } = renderHookWithProviders(() => useOnHandBalances(9701, [9301, 9302]), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.items.every((item) => !item.isLoading)).toBe(true);
    });

    expect(result.current.items.map((item) => item.isError)).toEqual([false, true]);
    expect(result.current.isError).toBe(true);
  });
});

describe('isReceiptNotFound', () => {
  it('404만 없는 전표로 본다', () => {
    expect(isReceiptNotFound(new ApiRequestError({ kind: 'http', status: 404 }))).toBe(true);
    expect(isReceiptNotFound(new ApiRequestError({ kind: 'http', status: 500 }))).toBe(false);
    expect(isReceiptNotFound(new ApiRequestError(NETWORK_ERROR))).toBe(false);
  });

  it('요청 경로 밖의 오류는 없는 전표가 아니다', () => {
    expect(isReceiptNotFound(new Error('렌더 중 예외'))).toBe(false);
  });
});
