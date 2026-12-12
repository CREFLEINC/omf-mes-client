import { normalizeApiError, type components } from '@omf-mes/api-client';
import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { ApiRequestError } from '../../patterns/request';
import {
  adjustmentDetailBody,
  adjustmentListFixtures,
  approvalRequestDetailBody,
  approvalRequestRefBody,
  balanceFixtures,
  countFixtures,
  countVarianceLineFixtures,
  postedAdjustmentBody,
} from './fixtures';
import {
  detailPathOf,
  isAdjustmentNotFound,
  isApprovalForbidden,
  isApprovalNotFound,
  stockAdjustKeys,
  useAdjustmentDetailFetcher,
  useAdjustmentHistoryDetail,
  useApprovalRequest,
  useCountVarianceLines,
  useCreateStockAdjustment,
  useInventoryCounts,
  useLocationBalances,
  usePostStockAdjustment,
  useRequestAdjustmentApproval,
  useStockAdjustments,
  VARIANCE_LINE_PAGE_SIZE,
} from './queries';
import type { CreatedAdjustmentResult, PostedAdjustmentView } from './types';

type InventoryAdjustmentCreate = components['schemas']['InventoryAdjustmentCreate'];

const COUNTS_PATH = '/inventory/counts';
const VARIANCE_PATH = '/inventory/counts/9101/lines';
const BALANCES_PATH = '/inventory/balances';

interface RecordedRequest {
  url: URL;
}

interface WriteRequest {
  method: string;
  url: URL;
  headers: Headers;
}

const listBody = (items: unknown[], total = items.length) => ({
  items,
  page: { page: 1, size: 50, total },
});

const recordingFetch = (
  routes: StubRoute[],
): { fetch: (request: Request) => Promise<Response>; requests: RecordedRequest[] } => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch(routes);

  return {
    fetch: async (request) => {
      requests.push({ url: new URL(request.url) });

      return stub(request);
    },
    requests,
  };
};

const getRoute = (pathname: string, body: unknown): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === pathname,
  respond: () => jsonResponse(body),
});

describe('stockAdjustKeys', () => {
  it('읽는 대상마다 앞머리가 갈린다', () => {
    expect(stockAdjustKeys.counts).toEqual(['stock-adjust', 'counts']);
    expect(stockAdjustKeys.varianceLines(9101)).toEqual(['stock-adjust', 'variance-lines', 9101]);
  });

  it('잔액은 창고·위치마다 캐시가 갈린다', () => {
    expect(stockAdjustKeys.balances(9201, 9401)).toEqual(['stock-adjust', 'balances', 9201, 9401]);
    expect(stockAdjustKeys.balances(9202, 9401)).not.toEqual(stockAdjustKeys.balances(9201, 9401));
  });

  it('대상 실사가 없는 상태도 자기 키를 갖는다 — 키가 없으면 조회 상태를 가릴 수 없다', () => {
    expect(stockAdjustKeys.varianceLines(null)).toEqual(['stock-adjust', 'variance-lines', null]);
  });
});

describe('useInventoryCounts', () => {
  it('실사 목록을 좁히지 않고 부른다', async () => {
    const { fetch, requests } = recordingFetch([getRoute(COUNTS_PATH, listBody(countFixtures))]);
    const { result } = renderHookWithProviders(() => useInventoryCounts(), { fetch });

    await waitFor(() => {
      expect(result.current.data?.counts).toHaveLength(2);
    });

    expect([...(requests[0]?.url.searchParams.keys() ?? [])]).toEqual([]);
  });

  it('목록이 잘렸으면 그 사실을 함께 낸다', async () => {
    const { fetch } = recordingFetch([getRoute(COUNTS_PATH, listBody(countFixtures, 9))]);
    const { result } = renderHookWithProviders(() => useInventoryCounts(), { fetch });

    await waitFor(() => {
      expect(result.current.data?.truncated).toBe(true);
    });
  });

  it('온전한 목록은 잘리지 않았다고 낸다', async () => {
    const { fetch } = recordingFetch([getRoute(COUNTS_PATH, listBody(countFixtures))]);
    const { result } = renderHookWithProviders(() => useInventoryCounts(), { fetch });

    await waitFor(() => {
      expect(result.current.data?.truncated).toBe(false);
    });
  });
});

describe('useCountVarianceLines', () => {
  it('차이가 있는 줄만 부른다', async () => {
    const { fetch, requests } = recordingFetch([
      getRoute(VARIANCE_PATH, listBody(countVarianceLineFixtures)),
    ]);
    const { result } = renderHookWithProviders(() => useCountVarianceLines(9101), { fetch });

    await waitFor(() => {
      expect(result.current.data?.lines).toHaveLength(3);
    });

    expect(requests[0]?.url.searchParams.get('varianceOnly')).toBe('true');
  });

  it('쪽 크기를 실어 부른다', async () => {
    const { fetch, requests } = recordingFetch([
      getRoute(VARIANCE_PATH, listBody(countVarianceLineFixtures)),
    ]);
    const { result } = renderHookWithProviders(() => useCountVarianceLines(9101), { fetch });

    await waitFor(() => {
      expect(result.current.data?.lines).toHaveLength(3);
    });

    expect(requests[0]?.url.searchParams.get('size')).toBe(String(VARIANCE_LINE_PAGE_SIZE));
  });

  it('앞쪽 일부만 왔으면 그 사실과 전체 건수를 함께 낸다', async () => {
    const { fetch } = recordingFetch([
      getRoute(VARIANCE_PATH, listBody(countVarianceLineFixtures, 12)),
    ]);
    const { result } = renderHookWithProviders(() => useCountVarianceLines(9101), { fetch });

    await waitFor(() => {
      expect(result.current.data?.truncated).toBe(true);
    });

    expect(result.current.data?.total).toBe(12);
    expect(result.current.data?.lines).toHaveLength(3);
  });

  it('전부 왔으면 잘리지 않았다고 낸다', async () => {
    const { fetch } = recordingFetch([
      getRoute(VARIANCE_PATH, listBody(countVarianceLineFixtures)),
    ]);
    const { result } = renderHookWithProviders(() => useCountVarianceLines(9101), { fetch });

    await waitFor(() => {
      expect(result.current.data?.truncated).toBe(false);
    });
  });

  it('세 열의 값이 계약 그대로 온다', async () => {
    const { fetch } = recordingFetch([
      getRoute(VARIANCE_PATH, listBody(countVarianceLineFixtures)),
    ]);
    const { result } = renderHookWithProviders(() => useCountVarianceLines(9101), { fetch });

    await waitFor(() => {
      expect(result.current.data?.lines[0]).toMatchObject({ systemQty: 100, varianceQty: -2 });
    });
  });

  it('대상 실사가 없으면 요청이 나가지 않는다', async () => {
    const { fetch, requests } = recordingFetch([
      getRoute(VARIANCE_PATH, listBody(countVarianceLineFixtures)),
    ]);
    const { result } = renderHookWithProviders(() => useCountVarianceLines(null), { fetch });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(requests).toHaveLength(0);
  });
});

describe('useLocationBalances', () => {
  it('위치마다 한 번씩만 부른다', async () => {
    const { fetch, requests } = recordingFetch([
      getRoute(BALANCES_PATH, listBody(balanceFixtures)),
    ]);
    const { result } = renderHookWithProviders(
      () => useLocationBalances(9201, [9401, 9401, 9402]),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.sources[9401]?.isLoading).toBe(false);
    });

    expect(requests.map((request) => request.url.searchParams.get('locationId'))).toEqual([
      '9401',
      '9402',
    ]);
  });

  it('창고·LOT 축·0인 줄 포함을 함께 싣는다', async () => {
    const { fetch, requests } = recordingFetch([
      getRoute(BALANCES_PATH, listBody(balanceFixtures)),
    ]);
    const { result } = renderHookWithProviders(() => useLocationBalances(9201, [9401]), { fetch });

    await waitFor(() => {
      expect(result.current.sources[9401]?.isLoading).toBe(false);
    });

    const query = requests[0]?.url.searchParams;

    expect(query?.get('warehouseId')).toBe('9201');
    expect(query?.get('groupBy')).toBe('LOT');
    expect(query?.get('includeZero')).toBe('true');
  });

  it('대상 창고를 모르면 요청이 나가지 않는다', async () => {
    const { fetch, requests } = recordingFetch([
      getRoute(BALANCES_PATH, listBody(balanceFixtures)),
    ]);
    const { result } = renderHookWithProviders(() => useLocationBalances(null, [9401]), { fetch });

    await waitFor(() => {
      expect(result.current.sources[9401]?.isAsked).toBe(false);
    });

    expect(requests).toHaveLength(0);
  });

  it('받은 줄을 그 위치의 장부로 낸다', async () => {
    const { fetch } = recordingFetch([getRoute(BALANCES_PATH, listBody(balanceFixtures))]);
    const { result } = renderHookWithProviders(() => useLocationBalances(9201, [9401]), { fetch });

    await waitFor(() => {
      expect(result.current.sources[9401]?.rows).toHaveLength(2);
    });

    expect(result.current.sources[9401]?.rows[0]).toEqual({
      itemId: 9501,
      lotId: 9701,
      onHandQty: 120,
    });
  });

  it('다시 부르면 그 위치의 요청이 다시 나간다', async () => {
    const { fetch, requests } = recordingFetch([
      getRoute(BALANCES_PATH, listBody(balanceFixtures)),
    ]);
    const { result } = renderHookWithProviders(() => useLocationBalances(9201, [9401]), { fetch });

    await waitFor(() => {
      expect(result.current.sources[9401]?.isLoading).toBe(false);
    });

    result.current.refetch();

    await waitFor(() => {
      expect(requests.filter((request) => request.url.pathname === BALANCES_PATH)).toHaveLength(2);
    });
  });
});

describe('useCreateStockAdjustment', () => {
  const ADJUSTMENTS_PATH = '/inventory/adjustments';

  const createRoute = (): StubRoute => ({
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === ADJUSTMENTS_PATH,
    respond: () =>
      jsonResponse(adjustmentDetailBody(), { status: 201, headers: { ETag: 'W/"ia-9301"' } }),
  });

  const body: InventoryAdjustmentCreate = {
    reasonCode: 'SAMPLE_AR_A',
    sendToErp: true,
    lines: [{ locationId: 9401, itemId: 9501, uomId: 9601, adjustmentQty: -20 }],
  };

  const recordingWriteFetch = (
    routes: StubRoute[],
  ): { fetch: (request: Request) => Promise<Response>; requests: WriteRequest[] } => {
    const requests: WriteRequest[] = [];
    const stub = createStubFetch(routes);

    return {
      fetch: async (request) => {
        requests.push({
          method: request.method,
          url: new URL(request.url),
          headers: request.headers,
        });

        return stub(request);
      },
      requests,
    };
  };

  it('컬렉션 경로로 POST 한 번을 보낸다', async () => {
    const { fetch, requests } = recordingWriteFetch([createRoute()]);
    const created: CreatedAdjustmentResult[] = [];
    const { result } = renderHookWithProviders(
      () =>
        useCreateStockAdjustment({
          onSuccess: (view) => {
            created.push(view);
          },
        }),
      { fetch },
    );

    result.current.write(body);

    await waitFor(() => {
      expect(created).toHaveLength(1);
    });

    expect(requests).toHaveLength(1);
    expect(requests[0]?.method).toBe('POST');
    expect(requests[0]?.url.pathname).toBe(ADJUSTMENTS_PATH);
  });

  it('멱등 키를 싣고 If-Match는 싣지 않는다', async () => {
    const { fetch, requests } = recordingWriteFetch([createRoute()]);
    const { result } = renderHookWithProviders(
      () => useCreateStockAdjustment({ onSuccess: () => undefined }),
      { fetch },
    );

    result.current.write(body);

    await waitFor(() => {
      expect(requests).toHaveLength(1);
    });

    expect(requests[0]?.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
    expect(requests[0]?.headers.has('If-Match')).toBe(false);
  });

  it('되돌려 준 전표를 내부 번호와 표시 타입으로 갈라 넘긴다', async () => {
    const { fetch } = recordingWriteFetch([createRoute()]);
    const created: CreatedAdjustmentResult[] = [];
    const { result } = renderHookWithProviders(
      () =>
        useCreateStockAdjustment({
          onSuccess: (view) => {
            created.push(view);
          },
        }),
      { fetch },
    );

    result.current.write(body);

    await waitFor(() => {
      expect(created).toHaveLength(1);
    });

    expect(created[0]).toEqual({
      inventoryAdjustmentId: 9301,
      created: {
        inventoryAdjustmentNo: 'SAMPLE-IA-9301',
        statusCode: 'SAMPLE_IA_STATUS_A',
        erpMessageQueued: true,
        lineCount: 1,
      },
    });
  });

  it('성공해도 실사 차이를 다시 부르지 않는다', async () => {
    const { fetch, requests } = recordingWriteFetch([
      createRoute(),
      getRoute(VARIANCE_PATH, listBody(countVarianceLineFixtures)),
    ]);
    const { result } = renderHookWithProviders(
      () => ({
        variance: useCountVarianceLines(9101),
        register: useCreateStockAdjustment({ onSuccess: () => undefined }),
      }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.variance.data?.lines).toHaveLength(3);
    });

    result.current.register.write(body);

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
    });

    expect(requests.filter((request) => request.url.pathname === VARIANCE_PATH)).toHaveLength(1);
  });
});

describe('detailPathOf', () => {
  it('상세 경로를 한 곳에서 짓는다', () => {
    expect(detailPathOf(9301)).toBe('/inventory/adjustments/9301');
  });

  it('컬렉션 경로가 아니다', () => {
    expect(detailPathOf(9301)).not.toBe('/inventory/adjustments');
  });

  it('액션 경로가 아니다', () => {
    expect(detailPathOf(9301)).not.toContain(':request-approval');
  });
});

describe('useAdjustmentDetailFetcher · useRequestAdjustmentApproval', () => {
  const ADJUSTMENTS_PATH = '/inventory/adjustments';
  const DETAIL_PATH = '/inventory/adjustments/9301';
  const SUBMIT_PATH = '/inventory/adjustments/9301:request-approval';

  const COLLECTION_ETAG = 'W/"ia-collection-1"';
  const DETAIL_ETAG = 'W/"ia-detail-7"';

  const createRoute = (): StubRoute => ({
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === ADJUSTMENTS_PATH,
    respond: () =>
      jsonResponse(adjustmentDetailBody(), { status: 201, headers: { ETag: COLLECTION_ETAG } }),
  });

  const detailRoute = (): StubRoute => ({
    match: (request) => request.method === 'GET' && new URL(request.url).pathname === DETAIL_PATH,
    respond: () =>
      jsonResponse(adjustmentDetailBody(), { status: 200, headers: { ETag: DETAIL_ETAG } }),
  });

  const submitRoute = (): StubRoute => ({
    match: (request) => request.method === 'POST' && new URL(request.url).pathname === SUBMIT_PATH,
    respond: () => jsonResponse(approvalRequestRefBody(), { status: 202 }),
  });

  const recordingWriteFetch = (
    routes: StubRoute[],
  ): { fetch: (request: Request) => Promise<Response>; requests: WriteRequest[] } => {
    const requests: WriteRequest[] = [];
    const stub = createStubFetch(routes);

    return {
      fetch: async (request) => {
        requests.push({
          method: request.method,
          url: new URL(request.url),
          headers: request.headers,
        });

        return stub(request);
      },
      requests,
    };
  };

  const renderSubmitHooks = (fetch: (request: Request) => Promise<Response>) =>
    renderHookWithProviders(
      () => ({
        fetchDetail: useAdjustmentDetailFetcher(),
        submit: useRequestAdjustmentApproval({
          inventoryAdjustmentId: 9301,
          onSuccess: () => undefined,
        }),
      }),
      { fetch },
    );

  it('상세를 부르면 그 경로로 GET이 나간다', async () => {
    const { fetch, requests } = recordingWriteFetch([detailRoute()]);
    const { result } = renderSubmitHooks(fetch);

    await result.current.fetchDetail(9301);

    expect(requests).toHaveLength(1);
    expect(requests[0]?.method).toBe('GET');
    expect(requests[0]?.url.pathname).toBe(DETAIL_PATH);
  });

  it('캐시가 신선해도 토큰을 얻으려 다시 부른다', async () => {
    const { fetch, requests } = recordingWriteFetch([detailRoute()]);
    const { result, queryClient } = renderHookWithProviders(() => useAdjustmentDetailFetcher(), {
      fetch,
    });

    queryClient.setQueryDefaults(stockAdjustKeys.detail(9301), { staleTime: 30_000 });

    await result.current(9301);
    await result.current(9301);

    expect(requests.filter((request) => request.url.pathname === DETAIL_PATH)).toHaveLength(2);
  });

  it('상세가 준 토큰을 If-Match로 싣는다 — 등록 201의 토큰이 아니다', async () => {
    const { fetch, requests } = recordingWriteFetch([createRoute(), detailRoute(), submitRoute()]);
    const { result } = renderHookWithProviders(
      () => ({
        register: useCreateStockAdjustment({ onSuccess: () => undefined }),
        fetchDetail: useAdjustmentDetailFetcher(),
        submit: useRequestAdjustmentApproval({
          inventoryAdjustmentId: 9301,
          onSuccess: () => undefined,
        }),
      }),
      { fetch },
    );

    result.current.register.write({
      reasonCode: 'SAMPLE_AR_A',
      sendToErp: true,
      lines: [{ locationId: 9401, itemId: 9501, uomId: 9601, adjustmentQty: -20 }],
    });

    await waitFor(() => {
      expect(requests.filter((request) => request.url.pathname === ADJUSTMENTS_PATH)).toHaveLength(
        1,
      );
    });

    await result.current.fetchDetail(9301);
    result.current.submit.write({ reason: '실사 차이분 조정' });

    await waitFor(() => {
      expect(requests.filter((request) => request.url.pathname === SUBMIT_PATH)).toHaveLength(1);
    });

    const submitRequest = requests.find((request) => request.url.pathname === SUBMIT_PATH);

    expect(submitRequest?.headers.get('If-Match')).toBe(DETAIL_ETAG);
    expect(submitRequest?.headers.get('If-Match')).not.toBe(COLLECTION_ETAG);
    expect(submitRequest?.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it('상세를 부르지 않았으면 상신이 나가지 않는다', async () => {
    const { fetch, requests } = recordingWriteFetch([submitRoute()]);
    const { result } = renderSubmitHooks(fetch);

    result.current.submit.write({ reason: '실사 차이분 조정' });

    await waitFor(() => {
      expect(result.current.submit.error).not.toBeNull();
    });

    expect(requests.filter((request) => request.url.pathname === SUBMIT_PATH)).toHaveLength(0);
  });

  it('본문 키 집합이 사유 하나다', async () => {
    const bodies: unknown[] = [];
    const stub = createStubFetch([detailRoute(), submitRoute()]);
    const fetch = async (request: Request): Promise<Response> => {
      if (request.method === 'POST') bodies.push(await request.clone().json());

      return stub(request);
    };
    const { result } = renderSubmitHooks(fetch);

    await result.current.fetchDetail(9301);
    result.current.submit.write({ reason: '실사 차이분 조정' });

    await waitFor(() => {
      expect(bodies).toHaveLength(1);
    });

    expect(Object.keys(bodies[0] as Record<string, unknown>)).toEqual(['reason']);
  });

  it('상신이 성공하면 결재함 숫자 캐시를 무효화한다', async () => {
    const { fetch } = recordingWriteFetch([detailRoute(), submitRoute()]);
    const { result, queryClient } = renderSubmitHooks(fetch);
    const inboxCountKey = ['approval-requests', 'pending-count'];
    queryClient.setQueryData(inboxCountKey, { items: [], page: { total: 0 } });

    await result.current.fetchDetail(9301);
    result.current.submit.write({ reason: '실사 차이분 조정' });

    await waitFor(() => {
      expect(queryClient.getQueryState(inboxCountKey)?.isInvalidated).toBe(true);
    });
  });
});

describe('usePostStockAdjustment', () => {
  const ADJUSTMENTS_PATH = '/inventory/adjustments';
  const DETAIL_PATH = '/inventory/adjustments/9301';
  const POST_PATH = '/inventory/adjustments/9301:post';

  const COLLECTION_ETAG = 'W/"ia-collection-1"';
  const DETAIL_ETAG = 'W/"ia-detail-7"';

  const body = { businessDate: '2026-08-18', occurredAt: '2026-08-18T14:05:00+09:00' };

  const createRoute = (): StubRoute => ({
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === ADJUSTMENTS_PATH,
    respond: () =>
      jsonResponse(adjustmentDetailBody(), { status: 201, headers: { ETag: COLLECTION_ETAG } }),
  });

  const detailRoute = (): StubRoute => ({
    match: (request) => request.method === 'GET' && new URL(request.url).pathname === DETAIL_PATH,
    respond: () =>
      jsonResponse(adjustmentDetailBody(), { status: 200, headers: { ETag: DETAIL_ETAG } }),
  });

  const postRoute = (): StubRoute => ({
    match: (request) => request.method === 'POST' && new URL(request.url).pathname === POST_PATH,
    respond: () => jsonResponse(postedAdjustmentBody()),
  });

  const recordingWriteFetch = (
    routes: StubRoute[],
  ): { fetch: (request: Request) => Promise<Response>; requests: WriteRequest[] } => {
    const requests: WriteRequest[] = [];
    const stub = createStubFetch(routes);

    return {
      fetch: async (request) => {
        requests.push({
          method: request.method,
          url: new URL(request.url),
          headers: request.headers,
        });

        return stub(request);
      },
      requests,
    };
  };

  const renderPostHooks = (
    fetch: (request: Request) => Promise<Response>,
    inventoryAdjustmentId: number | null = 9301,
    onSuccess: (posted: PostedAdjustmentView) => void = () => undefined,
  ) =>
    renderHookWithProviders(
      () => ({
        fetchDetail: useAdjustmentDetailFetcher(),
        post: usePostStockAdjustment({ inventoryAdjustmentId, onSuccess }),
      }),
      { fetch },
    );

  it('상세가 준 토큰을 If-Match로 싣는다 — 등록 201의 토큰이 아니다', async () => {
    const { fetch, requests } = recordingWriteFetch([createRoute(), detailRoute(), postRoute()]);
    const { result } = renderHookWithProviders(
      () => ({
        register: useCreateStockAdjustment({ onSuccess: () => undefined }),
        fetchDetail: useAdjustmentDetailFetcher(),
        post: usePostStockAdjustment({ inventoryAdjustmentId: 9301, onSuccess: () => undefined }),
      }),
      { fetch },
    );

    result.current.register.write({
      reasonCode: 'SAMPLE_AR_A',
      sendToErp: true,
      lines: [{ locationId: 9401, itemId: 9501, uomId: 9601, adjustmentQty: -20 }],
    });

    await waitFor(() => {
      expect(requests.filter((request) => request.url.pathname === ADJUSTMENTS_PATH)).toHaveLength(
        1,
      );
    });

    await result.current.fetchDetail(9301);
    result.current.post.write(body);

    await waitFor(() => {
      expect(requests.filter((request) => request.url.pathname === POST_PATH)).toHaveLength(1);
    });

    const postRequest = requests.find((request) => request.url.pathname === POST_PATH);

    expect(postRequest?.headers.get('If-Match')).toBe(DETAIL_ETAG);
    expect(postRequest?.headers.get('If-Match')).not.toBe(COLLECTION_ETAG);
    expect(postRequest?.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it('상세를 부르지 않았으면 전기가 나가지 않는다', async () => {
    const { fetch, requests } = recordingWriteFetch([postRoute()]);
    const { result } = renderPostHooks(fetch);

    result.current.post.write(body);

    await waitFor(() => {
      expect(result.current.post.error).not.toBeNull();
    });

    expect(requests.filter((request) => request.url.pathname === POST_PATH)).toHaveLength(0);
  });

  it('전표가 없으면 전기 요청이 나가지 않는다', async () => {
    const { fetch, requests } = recordingWriteFetch([postRoute()]);
    const { result } = renderPostHooks(fetch, null);

    result.current.post.write(body);

    await waitFor(() => {
      expect(result.current.post.isSaving).toBe(false);
    });

    expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });

  it('본문 키 집합이 영업일과 발생 시각 둘이다', async () => {
    const bodies: unknown[] = [];
    const stub = createStubFetch([detailRoute(), postRoute()]);
    const fetch = async (request: Request): Promise<Response> => {
      if (request.method === 'POST') bodies.push(await request.clone().json());

      return stub(request);
    };
    const { result } = renderPostHooks(fetch);

    await result.current.fetchDetail(9301);
    result.current.post.write(body);

    await waitFor(() => {
      expect(bodies).toHaveLength(1);
    });

    expect(Object.keys(bodies[0] as Record<string, unknown>).sort()).toEqual([
      'businessDate',
      'occurredAt',
    ]);
  });

  it('전기 시각과 상태 코드만 넘긴다', async () => {
    const received: PostedAdjustmentView[] = [];
    const { fetch } = recordingWriteFetch([detailRoute(), postRoute()]);
    const { result } = renderPostHooks(fetch, 9301, (posted) => received.push(posted));

    await result.current.fetchDetail(9301);
    result.current.post.write(body);

    await waitFor(() => {
      expect(received).toHaveLength(1);
    });

    expect(received[0]).toEqual({
      adjustedAt: '2026-08-18T14:05:00+09:00',
      statusCode: 'SAMPLE_IA_STATUS_B',
    });
  });

  it('성공하면 상세 캐시를 무효화한다', async () => {
    const { fetch } = recordingWriteFetch([detailRoute(), postRoute()]);
    const { result, queryClient } = renderPostHooks(fetch);

    await result.current.fetchDetail(9301);
    result.current.post.write(body);

    await waitFor(() => {
      expect(queryClient.getQueryState(stockAdjustKeys.detail(9301))?.isInvalidated).toBe(true);
    });
  });

  it('성공해도 실사 차이를 다시 부르지 않는다', async () => {
    const { fetch, requests } = recordingWriteFetch([
      detailRoute(),
      postRoute(),
      getRoute(VARIANCE_PATH, listBody(countVarianceLineFixtures)),
    ]);
    const { result } = renderHookWithProviders(
      () => ({
        variance: useCountVarianceLines(9101),
        fetchDetail: useAdjustmentDetailFetcher(),
        post: usePostStockAdjustment({ inventoryAdjustmentId: 9301, onSuccess: () => undefined }),
      }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.variance.data?.lines).toHaveLength(3);
    });

    await result.current.fetchDetail(9301);
    result.current.post.write(body);

    await waitFor(() => {
      expect(requests.filter((request) => request.url.pathname === POST_PATH)).toHaveLength(1);
    });

    expect(requests.filter((request) => request.url.pathname === VARIANCE_PATH)).toHaveLength(1);
  });
});

describe('useApprovalRequest', () => {
  const APPROVAL_PATH = '/app/approval-requests/9801';

  const approvalRoute = (status = 200): StubRoute => ({
    match: (request) => request.method === 'GET' && new URL(request.url).pathname === APPROVAL_PATH,
    respond: () =>
      status === 200
        ? jsonResponse(approvalRequestDetailBody())
        : jsonResponse({ message: '' }, { status }),
  });

  it('상신된 요청은 그 번호로 한 번 부른다', async () => {
    const { fetch, requests } = recordingFetch([approvalRoute()]);
    const { result } = renderHookWithProviders(
      () => useApprovalRequest({ kind: 'submitted', approvalRequestId: 9801 }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.data?.request.approvalRequestNo).toBe('SAMPLE-AP-0001');
    });

    expect(requests.filter((request) => request.url.pathname === APPROVAL_PATH)).toHaveLength(1);
  });

  it.each([['notSubmitted' as const], ['unusable' as const]])(
    '%s 갈래에서는 요청이 0건이다',
    async (kind) => {
      const { fetch, requests } = recordingFetch([approvalRoute()]);

      renderHookWithProviders(() => useApprovalRequest({ kind }), { fetch });

      await waitFor(() => {
        expect(requests).toHaveLength(0);
      });
    },
  );
});

describe('isApprovalForbidden · isApprovalNotFound', () => {
  it('403과 404를 갈라 읽는다', () => {
    const forbidden = new ApiRequestError({ kind: 'http', status: 403, message: '' });
    const notFound = new ApiRequestError({ kind: 'http', status: 404, message: '' });

    expect(isApprovalForbidden(forbidden)).toBe(true);
    expect(isApprovalNotFound(forbidden)).toBe(false);
    expect(isApprovalNotFound(notFound)).toBe(true);
    expect(isApprovalForbidden(notFound)).toBe(false);
  });

  it('오류 봉투에 담긴 403 도 권한 없음으로 읽는다', () => {
    const forbidden = new ApiRequestError(
      normalizeApiError(403, {
        errors: [
          { scope: 'screen', code: 'PERMISSION_DENIED', message: '승인자도 상신자도 아닙니다.' },
        ],
      }),
      {
        httpStatus: 403,
      },
    );

    expect(isApprovalForbidden(forbidden)).toBe(true);
    expect(isApprovalNotFound(forbidden)).toBe(false);
  });

  it('그 밖의 실패는 둘 다 거짓이다', () => {
    const serverError = new ApiRequestError({ kind: 'http', status: 500, message: '' });

    expect(isApprovalForbidden(serverError)).toBe(false);
    expect(isApprovalNotFound(serverError)).toBe(false);
  });
});

const HISTORY_LIST_PATH = '/inventory/adjustments';
const HISTORY_DETAIL_PATH = '/inventory/adjustments/9301';

const recordingHistoryFetch = (
  routes: StubRoute[],
): { fetch: (request: Request) => Promise<Response>; requests: WriteRequest[] } => {
  const requests: WriteRequest[] = [];
  const stub = createStubFetch(routes);

  return {
    fetch: async (request) => {
      requests.push({
        method: request.method,
        url: new URL(request.url),
        headers: request.headers,
      });

      return stub(request);
    },
    requests,
  };
};

describe('useStockAdjustments', () => {
  const listRoute = (): StubRoute => getRoute(HISTORY_LIST_PATH, listBody(adjustmentListFixtures));

  it('조건 없이도 목록을 부른다 — 들어오자마자 무엇이 있는지 보여야 한다', async () => {
    const { fetch, requests } = recordingFetch([listRoute()]);
    const { result } = renderHookWithProviders(() => useStockAdjustments({}, true), { fetch });

    await waitFor(() => {
      expect(result.current.data?.items).toHaveLength(3);
    });

    expect([...(requests[0]?.url.searchParams.keys() ?? [])]).toEqual([]);
  });

  it('받은 조건을 계약 이름 그대로 싣는다', async () => {
    const { fetch, requests } = recordingFetch([listRoute()]);
    const { result } = renderHookWithProviders(
      () =>
        useStockAdjustments(
          {
            inventoryCountId: 9101,
            reasonCode: 'SAMPLE_AR_A',
            adjustedAtFrom: '2026-08-01',
            adjustedAtTo: '2026-08-18',
            page: 2,
          },
          true,
        ),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.data?.items).toHaveLength(3);
    });

    expect(Object.fromEntries(requests[0]?.url.searchParams ?? [])).toEqual({
      inventoryCountId: '9101',
      reasonCode: 'SAMPLE_AR_A',
      adjustedAtFrom: '2026-08-01',
      adjustedAtTo: '2026-08-18',
      page: '2',
    });
  });

  it('요청 URL에 승인 대기 조건이 0건이다', async () => {
    const { fetch, requests } = recordingFetch([listRoute()]);
    const { result } = renderHookWithProviders(
      () => useStockAdjustments({ reasonCode: 'SAMPLE_AR_A' }, true),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.data?.items).toHaveLength(3);
    });

    expect(requests).toHaveLength(1);
    expect(requests[0]?.url.search).not.toContain('pendingApprovalOnly');
  });

  it('그 탭이 서 있지 않으면 부르지 않는다', async () => {
    const { fetch, requests } = recordingFetch([listRoute()]);

    renderHookWithProviders(() => useStockAdjustments({}, false), { fetch });

    await waitFor(() => {
      expect(requests).toHaveLength(0);
    });
  });

  it('조건마다 캐시가 갈린다', () => {
    expect(stockAdjustKeys.historyList({ page: 2 })).not.toEqual(stockAdjustKeys.historyList({}));
    expect(stockAdjustKeys.historyList({})).toEqual(['stock-adjust', 'history', 'list', {}]);
  });
});

describe('useAdjustmentHistoryDetail', () => {
  const detailRouteFor = (): StubRoute =>
    getRoute(HISTORY_DETAIL_PATH, adjustmentDetailBody({ lineCount: 2 }));

  it('상세 한 번으로 머리와 라인이 함께 온다', async () => {
    const { fetch, requests } = recordingFetch([detailRouteFor()]);
    const { result } = renderHookWithProviders(() => useAdjustmentHistoryDetail(9301, true), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.data?.lines).toHaveLength(2);
    });

    expect(result.current.data?.summary.inventoryAdjustmentNo).toBe('SAMPLE-IA-9301');
    expect(requests).toHaveLength(1);
    expect(requests.filter((request) => request.url.pathname.endsWith('/lines'))).toHaveLength(0);
  });

  it('고른 전표가 없으면 부르지 않는다', async () => {
    const { fetch, requests } = recordingFetch([detailRouteFor()]);

    renderHookWithProviders(() => useAdjustmentHistoryDetail(null, true), { fetch });

    await waitFor(() => {
      expect(requests).toHaveLength(0);
    });
  });

  it('그 탭이 서 있지 않으면 부르지 않는다', async () => {
    const { fetch, requests } = recordingFetch([detailRouteFor()]);

    renderHookWithProviders(() => useAdjustmentHistoryDetail(9301, false), { fetch });

    await waitFor(() => {
      expect(requests).toHaveLength(0);
    });
  });

  it('토큰을 얻는 상세와 캐시 키가 겹치지 않는다', () => {
    expect(stockAdjustKeys.historyDetail(9301)).not.toEqual(stockAdjustKeys.detail(9301));
    expect(stockAdjustKeys.historyDetail(9301)).toEqual([
      'stock-adjust',
      'history',
      'detail',
      9301,
    ]);
  });
});

describe('쓰기 셋이 처리 이력을 무효화한다', () => {
  const createRouteFor = (): StubRoute => ({
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === HISTORY_LIST_PATH,
    respond: () => jsonResponse(adjustmentDetailBody(), { status: 201 }),
  });

  it('등록이 성공하면 보고 있던 이력 목록을 다시 부른다', async () => {
    const { fetch, requests } = recordingHistoryFetch([
      createRouteFor(),
      getRoute(HISTORY_LIST_PATH, listBody([])),
    ]);
    const { result } = renderHookWithProviders(
      () => ({
        list: useStockAdjustments({}, true),
        register: useCreateStockAdjustment({ onSuccess: () => undefined }),
      }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.list.data).toBeDefined();
    });

    result.current.register.write({
      reasonCode: 'SAMPLE_AR_A',
      sendToErp: true,
      lines: [{ locationId: 9401, itemId: 9501, uomId: 9601, adjustmentQty: -20 }],
    });

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'GET')).toHaveLength(2);
    });
  });

  it('이력 탭이 서 있지 않으면 무효화가 요청을 만들지 않는다', async () => {
    const { fetch, requests } = recordingHistoryFetch([
      createRouteFor(),
      getRoute(HISTORY_LIST_PATH, listBody([])),
    ]);
    const { result } = renderHookWithProviders(
      () => ({
        list: useStockAdjustments({}, false),
        register: useCreateStockAdjustment({ onSuccess: () => undefined }),
      }),
      { fetch },
    );

    result.current.register.write({
      reasonCode: 'SAMPLE_AR_A',
      sendToErp: true,
      lines: [{ locationId: 9401, itemId: 9501, uomId: 9601, adjustmentQty: -20 }],
    });

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
    });

    expect(requests.filter((request) => request.method === 'GET')).toHaveLength(0);
  });
});

describe('isAdjustmentNotFound', () => {
  it('404만 참이다', () => {
    expect(
      isAdjustmentNotFound(new ApiRequestError({ kind: 'http', status: 404, message: '' })),
    ).toBe(true);
    expect(
      isAdjustmentNotFound(new ApiRequestError({ kind: 'http', status: 403, message: '' })),
    ).toBe(false);
    expect(isAdjustmentNotFound(new ApiRequestError({ kind: 'network' }))).toBe(false);
  });
});
