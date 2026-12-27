import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiClient } from './client';
import {
  FLUSH_DELAY_MS,
  SLOW_REQUEST_EVENT_MS,
  observeRequests,
  recordScreenError,
  startClientEvents,
  type ClientEventBatch,
} from './client-events';

const PATH = '/api/app/client-events';
const page = { visibilityState: 'visible', hide: (): void => undefined };

let sent: { batch: ClientEventBatch; keepalive: boolean }[];
let answer: (request: Request) => Promise<Response>;
let stop: () => void;

const { client } = createApiClient({
  baseUrl: 'http://mock.test/api',
  fetch: observeRequests(async (request) => {
    if (!new URL(request.url).pathname.endsWith(PATH)) return answer(request);
    sent.push({
      batch: (await request.json()) as ClientEventBatch,
      keepalive: request.keepalive,
    });
    return new Response(null, { status: 503 });
  }),
});

const start = (): void => {
  stop = startClientEvents({
    client,
    appCode: 'WEB',
    appVersion: () => Promise.resolve('v0.4.0'),
  });
};

const readLots = () =>
  client.GET('/trace/lots', { params: { query: { q: '비밀 거래처', page: 1, size: 1 } } });
const events = () => sent.flatMap(({ batch }) => batch.events);
const answerAfter =
  (ms: number, status = 200) =>
  () =>
    new Promise<Response>((resolve) => {
      setTimeout(() => {
        resolve(new Response('{}', { status }));
      }, ms);
    });

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  answer = answerAfter(0);
  page.visibilityState = 'visible';
  vi.stubGlobal('window', { location: { pathname: '/quality/lot-status' } });
  vi.stubGlobal('document', {
    get visibilityState() {
      return page.visibilityState;
    },
    addEventListener: (_: string, listener: () => void) => {
      page.hide = () => {
        page.visibilityState = 'hidden';
        listener();
      };
    },
    removeEventListener: () => undefined,
  });
  start();
});

afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('화면 오류 · 느린 요청 모으기', () => {
  it('3초 넘은 요청만 경로와 걸린 시간을 보내고 질의는 싣지 않는다', async () => {
    answer = answerAfter(SLOW_REQUEST_EVENT_MS - 1);
    const quick = readLots();
    await vi.advanceTimersByTimeAsync(SLOW_REQUEST_EVENT_MS);
    await quick;
    answer = answerAfter(SLOW_REQUEST_EVENT_MS);
    const slow = readLots();
    await vi.advanceTimersByTimeAsync(SLOW_REQUEST_EVENT_MS + FLUSH_DELAY_MS);
    await slow;

    expect(sent).toHaveLength(1);
    expect(sent[0]?.batch).toEqual({
      appCode: 'WEB',
      appVersion: 'v0.4.0',
      events: [
        {
          kindCode: 'SLOW_REQUEST',
          occurredAt: expect.any(String) as string,
          route: '/quality/lot-status',
          method: 'GET',
          path: '/api/trace/lots',
          httpStatus: 200,
          durationMs: SLOW_REQUEST_EVENT_MS,
        },
      ],
    });
  });

  it('서버 오류와 시간 초과를 가르고, 화면이 스스로 취소한 요청은 세지 않는다', async () => {
    answer = answerAfter(0, 500);
    const failed = readLots();
    await vi.advanceTimersByTimeAsync(0);
    await failed;

    answer = (request) =>
      new Promise((_resolve, reject) => {
        request.signal.addEventListener('abort', () => {
          reject(request.signal.reason as Error);
        });
      });
    const cancel = new AbortController();
    const cancelled = client
      .GET('/trace/lots', { params: { query: { page: 1, size: 1 } }, signal: cancel.signal })
      .catch(() => undefined);
    cancel.abort();
    await cancelled;
    const timedOut = readLots().catch(() => undefined);
    await vi.advanceTimersByTimeAsync(40_000);
    await timedOut;
    await vi.advanceTimersByTimeAsync(FLUSH_DELAY_MS);

    expect(events().map(({ kindCode, httpStatus }) => [kindCode, httpStatus])).toEqual([
      ['SERVER_ERROR', 500],
      ['TIMEOUT', undefined],
    ]);
  });

  it('한 번에 20건까지만 보내고, 보내기에 실패해도 다시 보내거나 그 실패를 또 모으지 않는다', async () => {
    for (let index = 0; index < 25; index += 1) recordScreenError(new Error('x'.repeat(600)));
    await vi.advanceTimersByTimeAsync(FLUSH_DELAY_MS * 3);

    expect(sent).toHaveLength(1);
    expect(events()).toHaveLength(20);
    expect(events()[0]?.message).toHaveLength(500);
  });

  it('화면을 닫거나 숨기면 기다리지 않고 바로 보낸다', async () => {
    recordScreenError(new Error('x is not a function'));
    page.hide();
    await vi.advanceTimersByTimeAsync(0);

    expect(sent).toMatchObject([
      { keepalive: true, batch: { events: [{ message: 'x is not a function' }] } },
    ]);
  });
});
