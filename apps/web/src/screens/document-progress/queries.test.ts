import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import type { CancelableDocumentTypeCode, CancelResource } from './document-types';
import {
  approvalKeys,
  cancelResourceDetailPath,
  cancelResourceKeys,
  useCancelApprovalRequest,
  useCancelResourceLock,
  useExecuteDocumentCancel,
  useRequestDocumentCancel,
  type CancelTarget,
} from './queries';

const DOCUMENT_ID = 9001;

const RESOURCE_PATHS: Record<CancelResource, string> = {
  'goods-receipts': '/logistics/goods-receipts/9001',
  'inbound-receipts': '/logistics/inbound-receipts/9001',
  'goods-issues': '/logistics/goods-issues/9001',
};

const DOCUMENT_TYPES_BY_RESOURCE: Record<CancelResource, CancelableDocumentTypeCode> = {
  'goods-receipts': 'GOODS_RECEIPT',
  'inbound-receipts': 'INBOUND_RECEIPT',
  'goods-issues': 'GOODS_ISSUE',
};

const cancelTargetOf = (resource: CancelResource): CancelTarget => ({
  documentTypeCode: DOCUMENT_TYPES_BY_RESOURCE[resource],
  resource,
  documentId: DOCUMENT_ID,
});

const cancelActionPath = (resource: CancelResource, action: 'request-cancel' | 'cancel'): string =>
  `/logistics/document-progress/${DOCUMENT_TYPES_BY_RESOURCE[resource]}/${String(DOCUMENT_ID)}:${action}`;

const RESOURCES = Object.keys(RESOURCE_PATHS) as CancelResource[];

const ETAG = '"token-9001"';

interface Recorded {
  method: string;
  pathname: string;
  headers: Headers;
  body: unknown;
  rawBody: string;
}

const recordingFetch = (routes: StubRoute[]): { fetch: StubFetch; requests: Recorded[] } => {
  const requests: Recorded[] = [];
  const stub = createStubFetch(routes);

  const fetch: StubFetch = async (request) => {
    const rawBody = request.method === 'GET' ? '' : await request.clone().text();

    requests.push({
      method: request.method,
      pathname: new URL(request.url).pathname,
      headers: new Headers(request.headers),
      body: rawBody === '' ? null : JSON.parse(rawBody),
      rawBody,
    });

    return stub(request);
  };

  return { fetch, requests };
};

const anyResourceDetailRoute: StubRoute = {
  match: (request) =>
    request.method === 'GET' &&
    Object.values(RESOURCE_PATHS).includes(new URL(request.url).pathname),
  respond: () => jsonResponse({}, { headers: { ETag: ETAG } }),
};

const anyRequestCancelRoute: StubRoute = {
  match: (request) =>
    request.method === 'POST' &&
    RESOURCES.some(
      (resource) => new URL(request.url).pathname === cancelActionPath(resource, 'request-cancel'),
    ),
  respond: () => jsonResponse({ approvalRequestId: 9601 }, { status: 202 }),
};

const anyExecuteCancelRoute: StubRoute = {
  match: (request) =>
    request.method === 'POST' &&
    RESOURCES.some(
      (resource) => new URL(request.url).pathname === cancelActionPath(resource, 'cancel'),
    ),
  respond: () =>
    jsonResponse({
      documentTypeCode: 'GOODS_ISSUE',
      documentId: DOCUMENT_ID,
      statusCode: 'SYN_STATUS_CANCELLED',
      reversed: false,
    }),
};

const APPROVAL_REQUEST_ID = 9501;
const APPROVAL_PATH = '/app/approval-requests/9501';

const approvalRoute: StubRoute = {
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === APPROVAL_PATH,
  respond: () =>
    jsonResponse({
      request: {
        approvalRequestId: APPROVAL_REQUEST_ID,
        approvalRequestNo: 'SYN-AP-2026-0001',
        approvalTypeCode: 'GOODS_RECEIPT_CANCEL',
        requestedBy: 9701,
        requestedByName: '이상신',
        requestedAt: '2026-08-06T14:20:00+09:00',
        statusCode: 'SYN_APPROVAL_IN_PROGRESS',
        reason: '합성 사유',
        target: {
          targetTypeCode: 'GOODS_RECEIPT',
          targetId: DOCUMENT_ID,
          displayName: 'SYN-GR-2026-0001',
          openable: false,
        },
        currentStepNo: 1,
        totalStepNo: 1,
        isMyTurn: false,
      },
      steps: [],
    }),
};

const anyApprovalRoute: StubRoute = {
  match: (request) =>
    request.method === 'GET' && new URL(request.url).pathname.startsWith('/app/approval-requests/'),
  respond: () => jsonResponse({ message: '이 주소는 나가면 안 된다' }, { status: 500 }),
};

describe('cancelResourceDetailPath', () => {
  it.each(RESOURCES)('%s의 경로를 만든다', (resource) => {
    expect(cancelResourceDetailPath(resource, DOCUMENT_ID)).toBe(RESOURCE_PATHS[resource]);
  });
});

describe('cancelResourceKeys', () => {
  it('리소스가 다르면 다른 키다', () => {
    expect(cancelResourceKeys.detail('goods-receipts', DOCUMENT_ID)).not.toEqual(
      cancelResourceKeys.detail('goods-issues', DOCUMENT_ID),
    );
  });

  it('번호가 다르면 다른 키다', () => {
    expect(cancelResourceKeys.detail('goods-receipts', 9001)).not.toEqual(
      cancelResourceKeys.detail('goods-receipts', 9002),
    );
  });

  it('뿌리 키가 상세 키의 앞머리다', () => {
    expect(cancelResourceKeys.detail('goods-receipts', DOCUMENT_ID).slice(0, 1)).toEqual([
      ...cancelResourceKeys.all,
    ]);
  });
});

describe('useCancelResourceLock — 값마다 다른 주소를 두드린다', () => {
  it.each(RESOURCES)('%s면 그 리소스의 상세를 부른다', async (resource) => {
    const { fetch, requests } = recordingFetch([anyResourceDetailRoute]);
    const target = cancelTargetOf(resource);

    const { result } = renderHookWithProviders(() => useCancelResourceLock(target), { fetch });

    await waitFor(() => {
      expect(result.current.data).toEqual(target);
    });

    expect(requests.map((request) => request.pathname)).toEqual([RESOURCE_PATHS[resource]]);
  });

  it('대상이 없으면 한 번도 부르지 않는다', async () => {
    const { fetch, requests } = recordingFetch([anyResourceDetailRoute]);

    const { result } = renderHookWithProviders(() => useCancelResourceLock(null), { fetch });

    await waitFor(() => {
      expect(result.current.fetchStatus).toBe('idle');
    });

    expect(requests).toHaveLength(0);
  });
});

describe('useRequestDocumentCancel — 문서 유형 기반 공통 주소로 상신한다', () => {
  it.each(RESOURCES)('%s의 유형과 번호를 공통 취소 요청 경로에 싣는다', async (resource) => {
    const { fetch, requests } = recordingFetch([anyResourceDetailRoute, anyRequestCancelRoute]);

    const { result } = renderHookWithProviders(
      () => ({
        lock: useCancelResourceLock(cancelTargetOf(resource)),
        write: useRequestDocumentCancel({
          target: cancelTargetOf(resource),
          onSuccess: () => undefined,
        }),
      }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.lock.data).not.toBeUndefined();
    });

    result.current.write.write({ reason: '합성 사유' });

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
    });

    const sent = requests.filter((request) => request.method === 'POST')[0];

    expect(sent?.pathname).toBe(cancelActionPath(resource, 'request-cancel'));
    expect(sent?.headers.get('If-Match')).toBe(ETAG);
    expect(sent?.body).toEqual({ reason: '합성 사유' });
  });

  it('대상이 없으면 아무 요청도 내보내지 않는다', async () => {
    const { fetch, requests } = recordingFetch([anyResourceDetailRoute, anyRequestCancelRoute]);

    const { result } = renderHookWithProviders(
      () =>
        useRequestDocumentCancel({
          target: null,
          onSuccess: () => undefined,
        }),
      { fetch },
    );

    result.current.write({ reason: '합성 사유' });

    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });

    expect(requests).toHaveLength(0);
  });

  it('상신이 성공하면 결재함 숫자 캐시를 무효화한다', async () => {
    const { fetch } = recordingFetch([anyResourceDetailRoute, anyRequestCancelRoute]);
    const { result, queryClient } = renderHookWithProviders(
      () => ({
        lock: useCancelResourceLock(cancelTargetOf('goods-issues')),
        write: useRequestDocumentCancel({
          target: cancelTargetOf('goods-issues'),
          onSuccess: () => undefined,
        }),
      }),
      { fetch },
    );
    const inboxCountKey = ['approval-requests', 'pending-count'];
    queryClient.setQueryData(inboxCountKey, { items: [], page: { total: 0 } });

    await waitFor(() => {
      expect(result.current.lock.data).not.toBeUndefined();
    });

    result.current.write.write({ reason: '합성 사유' });

    await waitFor(() => {
      expect(queryClient.getQueryState(inboxCountKey)?.isInvalidated).toBe(true);
    });
  });
});

describe('approvalKeys', () => {
  it('뿌리 키가 상세 키의 앞머리다', () => {
    expect(approvalKeys.detail(APPROVAL_REQUEST_ID).slice(0, 1)).toEqual([...approvalKeys.all]);
  });

  it('다른 자원의 뿌리와 앞머리가 겹치지 않는다', () => {
    expect(approvalKeys.all[0]).not.toBe(cancelResourceKeys.all[0]);
  });

  it('요청 번호가 다르면 다른 키다', () => {
    expect(approvalKeys.detail(9501)).not.toEqual(approvalKeys.detail(9502));
  });
});

describe('useCancelApprovalRequest — C4-1 · C4-2', () => {
  it('쓸 수 있는 값이면 그 번호의 승인 요청을 부른다', async () => {
    const { fetch, requests } = recordingFetch([approvalRoute]);

    const { result } = renderHookWithProviders(
      () => useCancelApprovalRequest({ kind: 'submitted', approvalRequestId: APPROVAL_REQUEST_ID }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.data).not.toBeUndefined();
    });

    expect(requests.map((request) => request.pathname)).toEqual([APPROVAL_PATH]);
  });

  it.each([
    ['요청이 없으면', { kind: 'notSubmitted' } as const],
    ['조회할 수 없는 값이면', { kind: 'unusable' } as const],
  ])('%s 한 번도 부르지 않는다', async (_label, submission) => {
    const { fetch, requests } = recordingFetch([anyApprovalRoute]);

    const { result } = renderHookWithProviders(() => useCancelApprovalRequest(submission), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.fetchStatus).toBe('idle');
    });

    expect(requests).toHaveLength(0);
  });
});

describe('useExecuteDocumentCancel — 문서 유형 기반 공통 주소로 실행한다 · C4-11', () => {
  it.each(RESOURCES)('%s의 유형과 번호를 공통 취소 실행 경로에 싣는다', async (resource) => {
    const { fetch, requests } = recordingFetch([anyResourceDetailRoute, anyExecuteCancelRoute]);

    const { result } = renderHookWithProviders(
      () => ({
        lock: useCancelResourceLock(cancelTargetOf(resource)),
        write: useExecuteDocumentCancel({
          target: cancelTargetOf(resource),
          onSuccess: () => undefined,
        }),
      }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.lock.data).not.toBeUndefined();
    });

    result.current.write.write();

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
    });

    const sent = requests.filter((request) => request.method === 'POST')[0];

    expect(sent?.pathname).toBe(cancelActionPath(resource, 'cancel'));
    expect(sent?.headers.get('If-Match')).toBe(ETAG);
    expect(sent?.headers.get('Idempotency-Key')).not.toBeNull();
  });

  it('본문 없이 나간다', async () => {
    const { fetch, requests } = recordingFetch([anyResourceDetailRoute, anyExecuteCancelRoute]);

    const { result } = renderHookWithProviders(
      () => ({
        lock: useCancelResourceLock(cancelTargetOf('goods-receipts')),
        write: useExecuteDocumentCancel({
          target: cancelTargetOf('goods-receipts'),
          onSuccess: () => undefined,
        }),
      }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.lock.data).not.toBeUndefined();
    });

    result.current.write.write();

    await waitFor(() => {
      expect(requests.filter((request) => request.method === 'POST')).toHaveLength(1);
    });

    expect(requests.filter((request) => request.method === 'POST')[0]?.rawBody).toBe('');
  });

  it('성공 콜백이 화면 타입을 받는다', async () => {
    const { fetch } = recordingFetch([anyResourceDetailRoute, anyExecuteCancelRoute]);
    const received: unknown[] = [];

    const { result } = renderHookWithProviders(
      () => ({
        lock: useCancelResourceLock(cancelTargetOf('goods-receipts')),
        write: useExecuteDocumentCancel({
          target: cancelTargetOf('goods-receipts'),
          onSuccess: (view) => received.push(view),
        }),
      }),
      { fetch },
    );

    await waitFor(() => {
      expect(result.current.lock.data).not.toBeUndefined();
    });

    result.current.write.write();

    await waitFor(() => {
      expect(received).toHaveLength(1);
    });

    expect(received[0]).toEqual({
      statusCode: 'SYN_STATUS_CANCELLED',
      reversed: false,
      reversalTransactionNo: null,
      reversalBusinessDate: null,
    });
  });

  it('대상이 없으면 아무 요청도 내보내지 않는다', async () => {
    const { fetch, requests } = recordingFetch([anyResourceDetailRoute, anyExecuteCancelRoute]);

    const { result } = renderHookWithProviders(
      () => useExecuteDocumentCancel({ target: null, onSuccess: () => undefined }),
      { fetch },
    );

    result.current.write();

    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });

    expect(requests).toHaveLength(0);
  });
});
