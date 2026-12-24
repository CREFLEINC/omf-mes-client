import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { useDisposalRequestMutation, type DisposalRequestPayload } from './mutations';

const CREATED = {
  goodsIssue: {
    goodsIssueId: 4001,
    goodsIssueNo: 'GI-2026-000401',
    issueTypeCode: 'OTHER',
    sourceDocumentTypeCode: 'DISPOSITION_DECISION' as const,
    sourceDocumentId: 7001,
    sourceWarehouseId: 11,
    issuedAt: '2026-09-09T10:00:00+09:00',
    statusCode: 'DRAFT',
  },
  lines: [],
};

const PAYLOAD: DisposalRequestPayload = {
  issue: {
    issueTypeCode: 'OTHER',
    sourceDocumentTypeCode: 'DISPOSITION_DECISION',
    sourceDocumentId: 7001,
    sourceWarehouseId: 11,
    reasonCode: 'DEFECT_AFTER_RECEIPT',
    destinationTypeCode: null,
    destinationId: null,
    postImmediately: false,
    lines: [{ itemId: 501, lotId: 9001, issueQty: 40, uomId: 3, sourceLocationId: 77 }],
  },
  approval: { reason: '재작업 불가 — 변형 손상' },
};

const isCreate = (request: Request): boolean =>
  request.method === 'POST' && request.url.endsWith('/logistics/goods-issues');

const isSubmit = (request: Request): boolean =>
  request.method === 'POST' && request.url.includes(':request-approval');

const createRoute = (calls: Request[]): StubRoute => ({
  match: isCreate,
  respond: (request) => {
    calls.push(request.clone());
    return jsonResponse(CREATED, { status: 201, headers: { ETag: 'W/"7"' } });
  },
});

const submitRoute = (calls: Request[], respond: () => Response): StubRoute => ({
  match: isSubmit,
  respond: (request) => {
    calls.push(request.clone());
    return respond();
  },
});

const renderMutation = (routes: StubRoute[]) =>
  renderHookWithProviders(() => useDisposalRequestMutation({ onSuccess: () => undefined }), {
    fetch: createStubFetch(routes),
  });

describe('useDisposalRequestMutation — 승인 요청의 두 호출', () => {
  it('시각 세 칸을 보내는 자리가 얹어 내보낸다', async () => {
    const creates: Request[] = [];
    const { result } = renderMutation([
      createRoute(creates),
      submitRoute([], () => jsonResponse({}, { status: 202 })),
    ]);

    act(() => result.current.write(PAYLOAD));

    await waitFor(() => expect(creates).toHaveLength(1));

    const body = (await creates[0]?.json()) as Record<string, unknown>;

    expect(body.issuedAt).toEqual(expect.any(String));
    expect(body.occurredAt).toEqual(expect.any(String));
    expect(body.businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('상신 본문에 사유를 싣는다', async () => {
    const creates: Request[] = [];
    const submits: Request[] = [];
    const { result } = renderMutation([
      createRoute(creates),
      submitRoute(submits, () => jsonResponse({}, { status: 202 })),
    ]);

    act(() => result.current.write(PAYLOAD));

    await waitFor(() => expect(submits).toHaveLength(1));

    const body: unknown = await submits[0]?.json();

    expect(body).toEqual({ reason: '재작업 불가 — 변형 손상' });
  });

  it('상신에 생성 응답의 ETag 를 잠금 토큰으로 싣는다', async () => {
    const submits: Request[] = [];
    const { result } = renderMutation([
      createRoute([]),
      submitRoute(submits, () => jsonResponse({}, { status: 202 })),
    ]);

    act(() => result.current.write(PAYLOAD));

    await waitFor(() => expect(submits).toHaveLength(1));

    expect(submits[0]?.headers.get('If-Match')).toBe('W/"7"');
  });

  it('같은 요청을 다시 보내면 상신 멱등 키가 그대로다', async () => {
    const submits: Request[] = [];
    const { result } = renderMutation([
      createRoute([]),
      submitRoute(submits, () => jsonResponse({ code: 'TIMEOUT' }, { status: 504 })),
    ]);

    act(() => result.current.write(PAYLOAD));
    await waitFor(() => expect(submits).toHaveLength(1));

    act(() => result.current.write(PAYLOAD));
    await waitFor(() => expect(submits).toHaveLength(2));

    const first = submits[0]?.headers.get('Idempotency-Key');

    expect(first).toBeTruthy();
    expect(submits[1]?.headers.get('Idempotency-Key')).toBe(first);
  });

  it('사유가 바뀌면 멱등 키가 새로 난다', async () => {
    const submits: Request[] = [];
    const { result } = renderMutation([
      createRoute([]),
      submitRoute(submits, () => jsonResponse({ code: 'TIMEOUT' }, { status: 504 })),
    ]);

    act(() => result.current.write(PAYLOAD));
    await waitFor(() => expect(submits).toHaveLength(1));

    act(() => result.current.write({ ...PAYLOAD, approval: { reason: '보관 비용으로 폐기한다' } }));
    await waitFor(() => expect(submits).toHaveLength(2));

    expect(submits[1]?.headers.get('Idempotency-Key')).not.toBe(
      submits[0]?.headers.get('Idempotency-Key'),
    );
  });
});
