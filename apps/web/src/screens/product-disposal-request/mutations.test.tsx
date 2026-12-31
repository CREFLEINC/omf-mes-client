import { act, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import {
  useDisposalPostMutation,
  useDisposalRequestMutation,
  type DisposalRequestPayload,
} from './mutations';
import { issueDetailPath } from './queries';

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

const START = Date.parse('2026-12-31T01:00:00Z');

const hoursLater = (hours: number): void => {
  vi.setSystemTime(START + hours * 3_600_000);
};

const lost = (): never => {
  throw new TypeError('Failed to fetch');
};
const broken = () => jsonResponse({ message: 'x' }, { status: 503 });
const refused = () => jsonResponse({ message: 'x' }, { status: 409 });

const written = async (request: Request | undefined) => ({
  key: request?.headers.get('Idempotency-Key'),
  body: (await request?.clone().json()) as Record<string, unknown>,
});

describe('다시 보내기', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    hoursLater(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const renderRequest = (createReplies: (() => Response)[], submitReplies: (() => Response)[]) => {
    const creates: Request[] = [];
    const submits: Request[] = [];
    const { result } = renderMutation([
      {
        match: isCreate,
        respond: (request) => {
          creates.push(request.clone());
          const reply = createReplies.shift();
          return reply?.() ?? jsonResponse(CREATED, { status: 201, headers: { ETag: 'W/"7"' } });
        },
      },
      submitRoute(submits, () => submitReplies.shift()?.() ?? jsonResponse({}, { status: 202 })),
    ]);
    const send = async (hours: number, payload = PAYLOAD) => {
      hoursLater(hours);
      const count = creates.length + 1;
      act(() => result.current.write(payload));
      await waitFor(() => expect(creates).toHaveLength(count));
      await waitFor(() => expect(result.current.isSaving).toBe(false));
    };
    return { creates, submits, send };
  };

  it('전표 만들기의 결과를 모르면 처음 보낸 키와 본문으로 다시 만들고 승인을 요청한다', async () => {
    const { creates, submits, send } = renderRequest([lost, broken], []);

    await send(0);
    await send(10);
    await send(20);

    const first = await written(creates[0]);
    expect(await written(creates[1])).toEqual(first);
    expect(await written(creates[2])).toEqual(first);
    expect(submits).toHaveLength(1);
  });

  it.each([
    ['거절되면', refused],
    ['결과를 모르면', lost],
  ])('승인 요청이 %s 처음 보낸 키와 본문으로 전표 만들기부터 다시 보낸다', async (_name, reply) => {
    const { creates, submits, send } = renderRequest([], [reply]);

    await send(0);
    await send(10);

    expect(await written(creates[1])).toEqual(await written(creates[0]));
    expect(submits).toHaveLength(2);
    expect(await written(submits[1])).toEqual(await written(submits[0]));
  });

  it('전표 만들기가 거절된 뒤에는 새 시각으로 보낸다', async () => {
    const { creates, send } = renderRequest([lost, refused], []);

    await send(0);
    await send(10);
    await send(20);

    const { body } = await written(creates[2]);
    expect(body.occurredAt).toBe(new Date(START + 20 * 3_600_000).toISOString());
    expect(body.businessDate).toBe('2027-01-01');
  });

  it('결과를 모르는 채 사유를 바꾸면 새 키와 새 시각으로 보낸다', async () => {
    const { creates, send } = renderRequest([lost], []);

    await send(0);
    await send(10, { ...PAYLOAD, approval: { reason: '보관 비용으로 폐기한다' } });

    const [first, second] = [await written(creates[0]), await written(creates[1])];
    expect(second.key).not.toBe(first.key);
    expect(second.body.occurredAt).not.toBe(first.body.occurredAt);
  });

  it('전기 결과를 모르면 처음 그대로, 거절된 뒤에는 새 시각, 전표가 바뀌면 새 키로 보낸다', async () => {
    const posts: Request[] = [];
    const replies = [lost, broken, refused, lost];
    const { result, apiClient } = renderHookWithProviders(
      () => useDisposalPostMutation({ goodsIssueId: 4001, onSuccess: () => undefined }),
      {
        fetch: createStubFetch([
          {
            match: (request) => request.url.includes(':post'),
            respond: (request) => {
              posts.push(request.clone());
              return replies.shift()?.() ?? jsonResponse(CREATED.goodsIssue);
            },
          },
        ]),
      },
    );
    apiClient.etags.capture(issueDetailPath(4001), 'W/"9"');

    for (const [index, goodsIssueId] of [4001, 4001, 4001, 4001, 4002].entries()) {
      hoursLater(index * 10);
      act(() => result.current.write({ goodsIssueId }));
      await waitFor(() => expect(posts).toHaveLength(index + 1));
      await waitFor(() => expect(result.current.isSaving).toBe(false));
    }

    const [first, second, third, afterRefusal, other] = await Promise.all(posts.map(written));
    expect(second).toEqual(first);
    expect(third).toEqual(first);
    expect(afterRefusal?.body.occurredAt).toBe(new Date(START + 30 * 3_600_000).toISOString());
    expect(other?.key).not.toBe(afterRefusal?.key);
    expect(other?.body.occurredAt).toBe(new Date(START + 40 * 3_600_000).toISOString());
  });
});
