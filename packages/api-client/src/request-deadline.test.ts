import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiClient } from './client';
import {
  DEFAULT_REQUEST_DEADLINES,
  deadlineOf,
  isRequestTimeout,
  withDeadline,
} from './request-deadline';

const BASE = 'http://mock.test';

const request = (method: string, path: string, init: RequestInit = {}): Request =>
  new Request(`${BASE}${path}`, { method, ...init });

const neverAnswers = (seen: Request[] = []) =>
  vi.fn(
    (incoming: Request): Promise<Response> =>
      new Promise((_resolve, reject) => {
        seen.push(incoming);
        incoming.signal.addEventListener('abort', () => {
          reject(incoming.signal.reason as Error);
        });
      }),
  );

const ignoresAbort = () => (): Promise<Response> => new Promise<Response>(() => undefined);

describe('deadlineOf — 요청 종류별 시간 제한', () => {
  it('조회와 변경은 서버의 30초 제한보다 긴 35초다', () => {
    expect(deadlineOf(request('GET', '/mdm/warehouses'))).toBe(35_000);
    expect(deadlineOf(request('POST', '/logistics/picking-orders/7:pick-lot'))).toBe(35_000);
    expect(deadlineOf(request('PUT', '/mdm/items/3'))).toBe(35_000);
    expect(deadlineOf(request('DELETE', '/mdm/items/3'))).toBe(35_000);
  });

  it.each([
    ['POST', '/planning/production-order-imports'],
    ['POST', '/planning/production-order-imports:validate'],
    ['POST', '/mdm/molds:import'],
    ['POST', '/inventory/stock-direct-registration-batches'],
    ['POST', '/inventory/stock-direct-registration-batches:validate'],
    ['POST', '/logistics/material-lot-batches'],
    ['POST', '/production/work-orders/12/close-adjustments:batch'],
    ['POST', '/integration/messages:retry-batch'],
    ['POST', '/trace/backward-exports'],
    ['POST', '/planning/production-orders/5:auto-plan'],
    ['POST', '/logistics/inbound-lots/9:finalize'],
    ['POST', '/production/work-orders/12:finalize'],
    ['POST', '/production/work-orders/12:close'],
    ['POST', '/planning/production-orders/5/erp-link'],
    ['POST', '/planning/production-orders/5/erp-link/receipts'],
    ['POST', '/integration/erp-sync/purchase-orders/4/customs-clearances:fetch'],
    ['POST', '/app/approval-requests/8:approve'],
    ['POST', '/app/approval-requests/8:reject'],
    ['PUT', '/logistics/material-issue-release-settings/plants/2'],
    ['POST', '/logistics/picking-orders/7:complete'],
  ])('서버가 30초 넘게 허용하는 변경은 130초다: %s %s', (method, path) => {
    expect(deadlineOf(request(method, path))).toBe(130_000);
  });

  it('파일을 올리는 요청은 본문 전송 시간이 들어가므로 130초다', () => {
    const body = new FormData();
    body.set('file', new Blob(['x']), 'drawing.pdf');

    expect(deadlineOf(request('POST', '/app/attachments', { body }))).toBe(130_000);
  });

  it('동작 이름이 비슷해도 목록에 없는 변경은 35초다', () => {
    expect(deadlineOf(request('POST', '/maintenance/downtimes/3:close'))).toBe(35_000);
    expect(deadlineOf(request('POST', '/inventory/counts/3:close'))).toBe(35_000);
    expect(deadlineOf(request('POST', '/app/approval-requests/8:withdraw'))).toBe(35_000);
  });

  it('조회는 경로가 무엇이든 조회 제한을 따른다', () => {
    expect(deadlineOf(request('GET', '/planning/production-order-imports'))).toBe(35_000);
    expect(deadlineOf(request('GET', '/logistics/material-issue-release-settings/plants/2'))).toBe(
      35_000,
    );
  });
});

describe('withDeadline — 응답이 없는 요청을 끊는다', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('제한 시간 안에 답이 없으면 TimeoutError 로 끝난다', async () => {
    const guarded = withDeadline(neverAnswers());
    const outcome = guarded(request('GET', '/mdm/warehouses')).catch((cause: unknown) => cause);

    await vi.advanceTimersByTimeAsync(DEFAULT_REQUEST_DEADLINES.readMs - 1);
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(1);
    const cause = await outcome;

    expect(isRequestTimeout(cause)).toBe(true);
  });

  it('서버가 30초에 끊고 답하는 요청은 그 답을 받는다', async () => {
    const serverLimitMs = 30_000;
    const answer = new Response('{}', { status: 504 });
    const guarded = withDeadline(
      (incoming) =>
        new Promise<Response>((resolve, reject) => {
          incoming.signal.addEventListener('abort', () => {
            reject(incoming.signal.reason as Error);
          });
          setTimeout(() => {
            resolve(answer);
          }, serverLimitMs);
        }),
    );
    const outcome = guarded(request('GET', '/production/material-returns/work-orders')).catch(
      (cause: unknown) => cause,
    );

    await vi.advanceTimersByTimeAsync(serverLimitMs);

    expect(await outcome).toBe(answer);
  });

  it('긴 작업은 기본 제한을 넘겨도 기다린다', async () => {
    const seen: Request[] = [];
    const guarded = withDeadline(neverAnswers(seen));
    const outcome = guarded(request('POST', '/app/approval-requests/8:approve')).catch(
      (cause: unknown) => cause,
    );

    await vi.advanceTimersByTimeAsync(DEFAULT_REQUEST_DEADLINES.writeMs);
    expect(seen[0]?.signal.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(
      DEFAULT_REQUEST_DEADLINES.longMs - DEFAULT_REQUEST_DEADLINES.writeMs,
    );

    expect(isRequestTimeout(await outcome)).toBe(true);
  });

  it('답이 오면 타이머를 걷고 응답을 그대로 돌려준다', async () => {
    const answer = new Response('{}', { status: 200 });
    const guarded = withDeadline(() => Promise.resolve(answer));

    await expect(guarded(request('GET', '/mdm/warehouses'))).resolves.toBe(answer);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('호출한 쪽이 취소하면 시간 초과가 아니라 취소로 끝난다', async () => {
    const caller = new AbortController();
    const guarded = withDeadline(neverAnswers());
    const outcome = guarded(request('GET', '/mdm/warehouses', { signal: caller.signal })).catch(
      (cause: unknown) => cause,
    );

    caller.abort();
    const cause = await outcome;

    expect(isRequestTimeout(cause)).toBe(false);
    expect((cause as { name?: string }).name).toBe('AbortError');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('이미 취소된 요청은 보내지 않는다', async () => {
    const caller = new AbortController();
    const seen: Request[] = [];
    const guarded = withDeadline(neverAnswers(seen));
    caller.abort();

    const cause = await guarded(request('GET', '/mdm/warehouses', { signal: caller.signal })).catch(
      (error: unknown) => error,
    );

    expect((cause as { name?: string }).name).toBe('AbortError');
    expect(seen).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('취소 신호를 듣지 않는 fetch 라도 제한 시간에 끝난다', async () => {
    const guarded = withDeadline(ignoresAbort());
    const outcome = guarded(request('GET', '/mdm/warehouses')).catch((cause: unknown) => cause);

    await vi.advanceTimersByTimeAsync(DEFAULT_REQUEST_DEADLINES.readMs);

    expect(isRequestTimeout(await outcome)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('취소 신호를 듣지 않는 fetch 라도 호출한 쪽이 취소하면 바로 끝난다', async () => {
    const caller = new AbortController();
    const guarded = withDeadline(ignoresAbort());
    const outcome = guarded(request('GET', '/mdm/warehouses', { signal: caller.signal })).catch(
      (cause: unknown) => cause,
    );

    caller.abort();
    const cause = await outcome;

    expect(isRequestTimeout(cause)).toBe(false);
    expect((cause as { name?: string }).name).toBe('AbortError');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('응답 머리글이 온 뒤의 취소도 본문 읽기까지 전한다', async () => {
    const caller = new AbortController();
    const seen: Request[] = [];
    const guarded = withDeadline((incoming) => {
      seen.push(incoming);
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    await guarded(request('GET', '/mdm/warehouses', { signal: caller.signal }));
    caller.abort();

    expect(seen[0]?.signal.aborted).toBe(true);
  });

  it('통신 오류는 시간 초과로 바꾸지 않는다', async () => {
    const offline = new TypeError('Failed to fetch');
    const guarded = withDeadline(() => Promise.reject(offline));

    await expect(guarded(request('GET', '/mdm/warehouses'))).rejects.toBe(offline);
  });
});

describe('createApiClient — 시간 제한', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('모든 요청에 시간 제한이 걸린다', async () => {
    const { client } = createApiClient({ baseUrl: BASE, fetch: neverAnswers() });
    const outcome = client.GET('/mdm/warehouses').catch((cause: unknown) => cause);

    await vi.advanceTimersByTimeAsync(DEFAULT_REQUEST_DEADLINES.readMs);

    expect(isRequestTimeout(await outcome)).toBe(true);
  });

  it('앱이 제한 시간을 바꿔 줄 수 있다', async () => {
    const { client } = createApiClient({
      baseUrl: BASE,
      fetch: neverAnswers(),
      deadlines: { readMs: 2_000 },
    });
    const outcome = client.GET('/mdm/warehouses').catch((cause: unknown) => cause);

    await vi.advanceTimersByTimeAsync(2_000);

    expect(isRequestTimeout(await outcome)).toBe(true);
  });
});
