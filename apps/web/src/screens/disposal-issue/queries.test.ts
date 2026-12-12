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
  goodsIssueFixtures,
  goodsIssueLineFixtures,
  goodsIssueLineResponseFixtures,
  goodsIssueResponseFixtures,
  goodsReceiptFixtures,
  goodsReceiptResponseFixtures,
  receiptLineFixtures,
  receiptLineResponseFixtures,
} from './fixtures';
import {
  BALANCE_PAGE_SIZE,
  approvalKeys,
  balanceKeys,
  isIssueNotFound,
  isReceiptNotFound,
  issueKeys,
  receiptKeys,
  useApprovalRequest,
  useGoodsIssueDetail,
  useGoodsIssues,
  useGoodsReceiptDetail,
  useGoodsReceipts,
  useOnHandBalances,
  useRequestApproval,
  issueDetailPath,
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

describe('receiptKeys', () => {
  it('조건이 캐시 키에 들어간다', () => {
    expect(receiptKeys.list({ q: 'GR' })).not.toEqual(receiptKeys.list({ q: 'GR-2026' }));
  });

  it('앞머리가 목록임을 밝힌다', () => {
    expect(receiptKeys.list({}).slice(0, 2)).toEqual(['disposal-issue-goods-receipts', 'list']);
  });

  it('목록과 상세의 앞머리가 갈려 있다', () => {
    expect(receiptKeys.detail(9001).slice(0, 2)).toEqual([
      'disposal-issue-goods-receipts',
      'detail',
    ]);
    expect(receiptKeys.detail(9001)[1]).not.toBe(receiptKeys.list({})[1]);
  });

  it('잔액 키가 창고와 품목으로 갈린다', () => {
    expect(balanceKeys.onHand(9701, 9301)).not.toEqual(balanceKeys.onHand(9701, 9302));
    expect(balanceKeys.onHand(9701, 9301)).not.toEqual(balanceKeys.onHand(9702, 9301));
  });
});

describe('useGoodsReceipts', () => {
  const render = (query: ReceiptListQuery) => {
    const { fetch, urls } = listFetch();
    const hook = renderHookWithProviders(() => useGoodsReceipts(query, true), { fetch });

    return { ...hook, urls };
  };

  it('응답을 화면 타입으로 옮긴다', async () => {
    const { result } = render({});

    await waitFor(() => {
      expect(result.current.data?.items).toHaveLength(goodsReceiptFixtures.length);
    });

    expect(result.current.data?.items[0]).toEqual(goodsReceiptFixtures[0]);
  });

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

  it('실패하면 실패로 앉는다', async () => {
    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === LIST_PATH,
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
    ]);
    const { result } = renderHookWithProviders(() => useGoodsReceipts({}, true), { fetch });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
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

describe('isReceiptNotFound', () => {
  it('404가 아니면 없음이 아니다', async () => {
    const build = (status: number) =>
      recording([
        {
          match: (request) => new URL(request.url).pathname === DETAIL_PATH,
          respond: () => jsonResponse({ message: '' }, { status }),
        },
      ]);

    const notFound = renderHookWithProviders(() => useGoodsReceiptDetail(9001, true), {
      fetch: build(404).fetch,
    });
    await waitFor(() => {
      expect(notFound.result.current.isError).toBe(true);
    });
    expect(isReceiptNotFound(notFound.result.current.error)).toBe(true);

    const serverError = renderHookWithProviders(() => useGoodsReceiptDetail(9001, true), {
      fetch: build(500).fetch,
    });
    await waitFor(() => {
      expect(serverError.result.current.isError).toBe(true);
    });
    expect(isReceiptNotFound(serverError.result.current.error)).toBe(false);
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

  it('품목별로 나눠 담는다', async () => {
    const { fetch } = recording([balancesRoute()]);
    const { result } = renderHookWithProviders(() => useOnHandBalances(9701, [9301, 9302]), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.items.every((item) => !item.isLoading)).toBe(true);
    });

    expect(result.current.items.map((item) => item.itemId)).toEqual([9301, 9302]);
    expect(result.current.items[0]?.entries).toEqual([
      { groupBy: 'LOT', lotId: 9601, onHandQty: 80, uomId: 9801 },
      { groupBy: 'LOT', lotId: 9602, onHandQty: 0, uomId: 9801 },
    ]);
  });

  it('한 품목이 실패해도 다른 품목의 잔액은 남는다', async () => {
    const { fetch } = recording([
      {
        match: (request) => new URL(request.url).pathname === BALANCES_PATH,
        respond: (request) => {
          const itemId = Number(new URL(request.url).searchParams.get('itemId'));

          if (itemId === 9302) return jsonResponse({ message: '' }, { status: 500 });

          const items = balanceResponseFixturesByItem[itemId] ?? [];

          return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
        },
      },
    ]);
    const { result } = renderHookWithProviders(() => useOnHandBalances(9701, [9301, 9302]), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.items[0]?.isError).toBe(false);
    expect(result.current.items[0]?.entries).toHaveLength(2);
    expect(result.current.items[1]?.isError).toBe(true);
  });

  it('한 품목이라도 잘리면 전체가 잘린 것이다', async () => {
    const { fetch } = recording([
      {
        match: (request) => new URL(request.url).pathname === BALANCES_PATH,
        respond: () =>
          jsonResponse({
            items: balanceResponseFixturesByItem[9301] ?? [],
            page: { page: 1, size: 50, total: 500 },
          }),
      },
    ]);
    const { result } = renderHookWithProviders(() => useOnHandBalances(9701, [9301]), { fetch });

    await waitFor(() => {
      expect(result.current.truncated).toBe(true);
    });

    expect(result.current.items[0]?.truncated).toBe(true);
  });
});

describe('issueKeys · approvalKeys', () => {
  it('이력 조건이 캐시 키에 들어간다', () => {
    expect(issueKeys.list({ q: 'GI' })).not.toEqual(issueKeys.list({ q: 'GI-2026' }));
  });

  it('목록과 상세의 앞머리가 갈려 있다', () => {
    expect(issueKeys.list({}).slice(0, 2)).toEqual(['disposal-issue-goods-issues', 'list']);
    expect(issueKeys.detail(9501).slice(0, 2)).toEqual(['disposal-issue-goods-issues', 'detail']);
  });

  it('입고 전표 키와 갈려 있다', () => {
    expect(issueKeys.list({})[0]).not.toBe(receiptKeys.list({})[0]);
  });

  it('승인 요청 키가 요청마다 갈린다', () => {
    expect(approvalKeys.detail(9521)).not.toEqual(approvalKeys.detail(9522));
  });

  it('잔액 뿌리가 짝별 키의 앞머리다', () => {
    expect(balanceKeys.onHand(9701, 9301).slice(0, balanceKeys.all.length)).toEqual([
      ...balanceKeys.all,
    ]);
  });

  it('잔액 뿌리가 출고·승인 키와 갈려 있다', () => {
    expect(balanceKeys.all[0]).not.toBe(issueKeys.all[0]);
    expect(balanceKeys.all[0]).not.toBe(approvalKeys.all[0]);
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

  it('응답을 화면 타입으로 옮긴다', async () => {
    const { fetch } = issueListFetch();
    const { result } = renderHookWithProviders(() => useGoodsIssues({}, true), { fetch });

    await waitFor(() => {
      expect(result.current.data?.items).toEqual(goodsIssueFixtures);
    });
  });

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

  it('헤더와 라인을 함께 화면 타입으로 옮긴다', async () => {
    const fetch = createStubFetch([detailRoute()]);
    const { result } = renderHookWithProviders(() => useGoodsIssueDetail(9501, true), { fetch });

    await waitFor(() => {
      expect(result.current.data?.issue).toEqual(goodsIssueFixtures[0]);
    });

    expect(result.current.data?.lines).toEqual(goodsIssueLineFixtures);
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

describe('isIssueNotFound', () => {
  const failing = (status: number): StubRoute => ({
    match: (request) => new URL(request.url).pathname === ISSUE_DETAIL_PATH,
    respond: () => jsonResponse({ message: '' }, { status }),
  });

  it('404면 없음이다', async () => {
    const { result } = renderHookWithProviders(() => useGoodsIssueDetail(9501, true), {
      fetch: createStubFetch([failing(404)]),
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(isIssueNotFound(result.current.error)).toBe(true);
  });

  it('404가 아니면 없음이 아니다', async () => {
    const { result } = renderHookWithProviders(() => useGoodsIssueDetail(9501, true), {
      fetch: createStubFetch([failing(500)]),
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(isIssueNotFound(result.current.error)).toBe(false);
  });
});

describe('useRequestApproval', () => {
  it('상신이 성공하면 결재함 숫자 캐시를 무효화한다', async () => {
    const submitPath = '/logistics/goods-issues/9501:request-approval';
    const { result, queryClient, apiClient } = renderHookWithProviders(
      () => useRequestApproval({ goodsIssueId: 9501, onSuccess: () => undefined }),
      {
        fetch: createStubFetch([
          {
            match: (request) =>
              request.method === 'POST' && new URL(request.url).pathname === submitPath,
            respond: () => jsonResponse({ approvalRequestId: 7101 }, { status: 202 }),
          },
        ]),
      },
    );
    const inboxCountKey = ['approval-requests', 'pending-count'];
    queryClient.setQueryData(inboxCountKey, { items: [], page: { total: 0 } });
    apiClient.etags.capture(issueDetailPath(9501), 'W/"gi-9501-1"');

    result.current.write({ reason: '폐기 품의' });

    await waitFor(() => {
      expect(queryClient.getQueryState(inboxCountKey)?.isInvalidated).toBe(true);
    });
  });
});
