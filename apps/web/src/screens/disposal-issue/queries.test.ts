// @vitest-environment jsdom

import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import {
  approvalRequestDetailFixture,
  balanceResponseFixturesByItem,
  goodsIssueLineResponseFixtures,
  goodsIssueResponseFixtures,
  goodsReceiptFixtures,
  goodsReceiptResponseFixtures,
  receiptLineFixtures,
  receiptLineResponseFixtures,
} from './fixtures';
import {
  BALANCE_PAGE_SIZE,
  useApprovalRequest,
  useGoodsIssueDetail,
  useGoodsIssues,
  useGoodsReceiptDetail,
  useGoodsReceipts,
  useOnHandBalances,
  type ReceiptListQuery,
} from './queries';

const LIST_PATH = '/logistics/goods-receipts';
const DETAIL_PATH = '/logistics/goods-receipts/9001';
const BALANCES_PATH = '/inventory/balances';
const ISSUES_PATH = '/logistics/goods-issues';
const ISSUE_DETAIL_PATH = '/logistics/goods-issues/9501';
const APPROVAL_PATH = '/app/approval-requests';

const listFetch = (): { fetch: ReturnType<typeof createStubFetch>; urls: URL[] } => {
  const urls: URL[] = [];

  const fetch = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === LIST_PATH,
      respond: (request) => {
        urls.push(new URL(request.url));

        return jsonResponse({
          items: goodsReceiptResponseFixtures,
          page: { page: 1, size: 50, total: goodsReceiptResponseFixtures.length },
        });
      },
    },
  ]);

  return { fetch, urls };
};

describe('useGoodsReceipts', () => {
  const render = (query: ReceiptListQuery) => {
    const { fetch, urls } = listFetch();
    const hook = renderHookWithProviders(() => useGoodsReceipts(query, true), { fetch });

    return { ...hook, urls };
  };

  it('조건이 하나도 없으면 쿼리도 비어 있다', async () => {
    const { result, urls } = render({});

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    expect([...(urls[0]?.searchParams.keys() ?? [])]).toEqual([]);
  });

  it('채운 조건을 계약 이름 그대로 싣는다', async () => {
    const { result, urls } = render({ warehouseId: 9701, q: 'GR-2026', page: 2 });

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    expect(Object.fromEntries(urls[0]?.searchParams ?? [])).toEqual({
      warehouseId: '9701',
      q: 'GR-2026',
      page: '2',
    });
  });

  it('쪽 크기를 싣지 않는다', async () => {
    const { result, urls } = render({});

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    expect(urls[0]?.searchParams.has('size')).toBe(false);
  });
});

const recording = (
  routes: StubRoute[],
): { fetch: ReturnType<typeof createStubFetch>; urls: URL[] } => {
  const urls: URL[] = [];
  const stub = createStubFetch(routes);

  return {
    fetch: (request) => {
      urls.push(new URL(request.url));

      return stub(request);
    },
    urls,
  };
};

const detailRoute = (): StubRoute => ({
  match: (request) => new URL(request.url).pathname === DETAIL_PATH,
  respond: () =>
    jsonResponse({
      goodsReceipt: goodsReceiptResponseFixtures[0],
      lines: receiptLineResponseFixtures,
    }),
});

describe('useGoodsReceiptDetail', () => {
  it('고르기 전에는 요청이 나가지 않는다', async () => {
    const { fetch, urls } = recording([detailRoute()]);
    const { result } = renderHookWithProviders(() => useGoodsReceiptDetail(null, true), { fetch });

    await waitFor(() => {
      expect(result.current.isPending).toBe(true);
    });

    expect(urls).toEqual([]);
    expect(result.current.isError).toBe(false);
  });

  it('헤더와 라인을 함께 화면 타입으로 옮긴다', async () => {
    const { fetch, urls } = recording([detailRoute()]);
    const { result } = renderHookWithProviders(() => useGoodsReceiptDetail(9001, true), { fetch });

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    expect(result.current.data?.receipt).toEqual(goodsReceiptFixtures[0]);
    expect(result.current.data?.lines).toEqual(receiptLineFixtures);
    expect(urls).toHaveLength(1);
  });
});

describe('useOnHandBalances', () => {
  const balancesRoute = (): StubRoute => ({
    match: (request) => new URL(request.url).pathname === BALANCES_PATH,
    respond: (request) => {
      const itemId = Number(new URL(request.url).searchParams.get('itemId'));
      const items = balanceResponseFixturesByItem[itemId] ?? [];

      return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
    },
  });

  it('창고가 없으면 요청이 나가지 않고 실패로도 앉지 않는다', async () => {
    const { fetch, urls } = recording([balancesRoute()]);
    const { result } = renderHookWithProviders(() => useOnHandBalances(null, [9301]), { fetch });

    await waitFor(() => {
      expect(result.current.items).toEqual([]);
    });

    expect(urls).toEqual([]);
    expect(result.current.isError).toBe(false);
  });

  it('품목마다 한 번 부르고 조건 넷을 싣는다', async () => {
    const { fetch, urls } = recording([balancesRoute()]);
    const { result } = renderHookWithProviders(() => useOnHandBalances(9701, [9301, 9301, 9302]), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.items).toHaveLength(2);
    });

    expect(urls).toHaveLength(2);
    expect(Object.fromEntries(urls[0]?.searchParams ?? [])).toEqual({
      warehouseId: '9701',
      itemId: '9301',
      groupBy: 'LOT',
      includeZero: 'true',
      size: String(BALANCE_PAGE_SIZE),
    });
  });
});

describe('useGoodsIssues', () => {
  const issueListFetch = (): { fetch: ReturnType<typeof createStubFetch>; urls: URL[] } => {
    const urls: URL[] = [];

    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === ISSUES_PATH,
        respond: (request) => {
          urls.push(new URL(request.url));

          return jsonResponse({
            items: goodsIssueResponseFixtures,
            page: { page: 1, size: 50, total: goodsIssueResponseFixtures.length },
          });
        },
      },
    ]);

    return { fetch, urls };
  };

  it('열려 있지 않으면 요청이 나가지 않는다', async () => {
    const { fetch, urls } = issueListFetch();
    const { result } = renderHookWithProviders(() => useGoodsIssues({}, false), { fetch });

    await waitFor(() => {
      expect(result.current.isPending).toBe(true);
    });

    expect(urls).toHaveLength(0);
    expect(result.current.isError).toBe(false);
  });

  it('채운 조건을 계약 이름 그대로 싣는다', async () => {
    const { fetch, urls } = issueListFetch();

    renderHookWithProviders(
      () => useGoodsIssues({ issuedAtFrom: '2026-08-01', statusCode: 'CODE_C', page: 2 }, true),
      { fetch },
    );

    await waitFor(() => {
      expect(urls).toHaveLength(1);
    });

    const query = urls[0]?.searchParams;

    expect(query?.get('issuedAtFrom')).toBe('2026-08-01');
    expect(query?.get('statusCode')).toBe('CODE_C');
    expect(query?.get('page')).toBe('2');
    expect(query?.has('size')).toBe(false);
  });
});

describe('useGoodsIssueDetail', () => {
  const detailRoute = (): StubRoute => ({
    match: (request) => new URL(request.url).pathname === ISSUE_DETAIL_PATH,
    respond: () =>
      jsonResponse({
        goodsIssue: goodsIssueResponseFixtures[0],
        lines: goodsIssueLineResponseFixtures,
      }),
  });

  it('고르기 전에는 요청이 나가지 않는다', async () => {
    const urls: URL[] = [];
    const fetch = createStubFetch([
      {
        match: (request) => {
          urls.push(new URL(request.url));

          return true;
        },
        respond: () => jsonResponse({}),
      },
    ]);

    const { result } = renderHookWithProviders(() => useGoodsIssueDetail(null, true), { fetch });

    await waitFor(() => {
      expect(result.current.isPending).toBe(true);
    });

    expect(urls).toHaveLength(0);
  });

  it('열려 있지 않으면 고른 품의가 있어도 부르지 않는다', async () => {
    const urls: URL[] = [];
    const fetch = createStubFetch([
      {
        match: (request) => {
          urls.push(new URL(request.url));

          return true;
        },
        respond: () => jsonResponse({}),
      },
    ]);

    renderHookWithProviders(() => useGoodsIssueDetail(9501, false), { fetch });

    await waitFor(() => {
      expect(urls).toHaveLength(0);
    });
  });
});

describe('useApprovalRequest', () => {
  const approvalRoute = (): { route: StubRoute; urls: URL[] } => {
    const urls: URL[] = [];

    return {
      urls,
      route: {
        match: (request) => new URL(request.url).pathname.startsWith(APPROVAL_PATH),
        respond: (request) => {
          urls.push(new URL(request.url));

          return jsonResponse(approvalRequestDetailFixture);
        },
      },
    };
  };

  it('상신되지 않은 품의에는 요청이 나가지 않는다', async () => {
    const { route, urls } = approvalRoute();
    const { result } = renderHookWithProviders(
      () => useApprovalRequest({ kind: 'notSubmitted' }, true),
      { fetch: createStubFetch([route]) },
    );

    await waitFor(() => {
      expect(result.current.isPending).toBe(true);
    });

    expect(urls).toHaveLength(0);
    expect(result.current.isError).toBe(false);
  });

  it('쓸 수 없는 값에도 요청이 나가지 않는다', async () => {
    const { route, urls } = approvalRoute();

    renderHookWithProviders(() => useApprovalRequest({ kind: 'unusable' }, true), {
      fetch: createStubFetch([route]),
    });

    await waitFor(() => {
      expect(urls).toHaveLength(0);
    });
  });

  it('받은 값을 그대로 경로에 싣는다', async () => {
    const { route, urls } = approvalRoute();
    const { result } = renderHookWithProviders(
      () => useApprovalRequest({ kind: 'submitted', approvalRequestId: 9521 }, true),
      { fetch: createStubFetch([route]) },
    );

    await waitFor(() => {
      expect(result.current.data).toEqual(approvalRequestDetailFixture);
    });

    expect(urls).toHaveLength(1);
    expect(urls[0]?.pathname).toBe('/app/approval-requests/9521');
  });

  it('열려 있지 않으면 부르지 않는다', async () => {
    const { route, urls } = approvalRoute();

    renderHookWithProviders(
      () => useApprovalRequest({ kind: 'submitted', approvalRequestId: 9521 }, false),
      { fetch: createStubFetch([route]) },
    );

    await waitFor(() => {
      expect(urls).toHaveLength(0);
    });
  });
});
