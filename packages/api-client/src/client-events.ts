import type { ApiClient } from './client';
import { isRequestTimeout } from './request-deadline';

export const CLIENT_EVENTS_PATH = '/app/client-events';
export const SLOW_REQUEST_EVENT_MS = 3_000;
export const FLUSH_DELAY_MS = 30_000;

const MAX_EVENTS = 20;
const MAX_MESSAGE = 500;
const MAX_STACK = 3_000;
const MAX_PATH = 300;

export type ClientEventKind = 'SCREEN_ERROR' | 'SERVER_ERROR' | 'SLOW_REQUEST' | 'TIMEOUT';
export type ClientEventApp = 'WEB' | 'POP' | 'PDA';

export interface ClientEvent {
  kindCode: ClientEventKind;
  occurredAt: string;
  route: string;
  message?: string;
  stack?: string;
  method?: string;
  path?: string;
  httpStatus?: number;
  durationMs?: number;
}

export interface ClientEventBatch {
  appCode: ClientEventApp;
  appVersion: string;
  events: ClientEvent[];
}

interface CollectorOptions {
  client: ApiClient['client'];
  appCode: ClientEventApp;
  appVersion: () => Promise<string | null>;
}

let options: CollectorOptions | null = null;
let queued: ClientEvent[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

const flush = async (): Promise<void> => {
  clearTimeout(timer);
  timer = undefined;
  const events = queued;
  queued = [];
  if (options === null || events.length === 0) return;

  const { client, appCode, appVersion } = options;
  const version = (await appVersion().catch(() => null)) ?? '';
  // 진단 기록이라 실패해도 다시 보내지 않는다 — 서버가 느릴 때 요청을 더 얹지 않는다.
  await client
    .POST(CLIENT_EVENTS_PATH, {
      body: { appCode, appVersion: version === '' ? 'dev' : version, events },
      keepalive: true,
    })
    .catch(() => undefined);
};

const record = (event: Omit<ClientEvent, 'occurredAt' | 'route'>): void => {
  if (options === null || queued.length >= MAX_EVENTS) return;
  queued.push({
    ...event,
    occurredAt: new Date().toISOString(),
    route: window.location.pathname.slice(0, MAX_PATH),
  });
  timer ??= setTimeout(() => void flush(), FLUSH_DELAY_MS);
};

const flushWhenHidden = (): void => {
  if (document.visibilityState === 'hidden') void flush();
};

/** 앱이 뜰 때 한 번 부른다. 부르기 전에는 아무것도 모으지 않는다. */
export const startClientEvents = (next: CollectorOptions): (() => void) => {
  options = next;
  document.addEventListener('visibilitychange', flushWhenHidden);

  return () => {
    document.removeEventListener('visibilitychange', flushWhenHidden);
    clearTimeout(timer);
    timer = undefined;
    queued = [];
    options = null;
  };
};

export const recordScreenError = (error: unknown): void => {
  const { message, stack } = error instanceof Error ? error : new Error(String(error));
  record({
    kindCode: 'SCREEN_ERROR',
    message: message.slice(0, MAX_MESSAGE),
    stack: stack?.slice(0, MAX_STACK),
  });
};

export const observeRequests =
  (inner: (request: Request) => Promise<Response>) =>
  async (request: Request): Promise<Response> => {
    const path = new URL(request.url).pathname;
    if (path.endsWith(CLIENT_EVENTS_PATH)) return inner(request);

    const startedAt = performance.now();
    const note = (kindCode: ClientEventKind, httpStatus?: number): void => {
      record({
        kindCode,
        method: request.method,
        path: path.slice(0, MAX_PATH),
        httpStatus,
        durationMs: Math.round(performance.now() - startedAt),
      });
    };

    try {
      const response = await inner(request);
      if (response.status >= 500) note('SERVER_ERROR', response.status);
      else if (performance.now() - startedAt >= SLOW_REQUEST_EVENT_MS)
        note('SLOW_REQUEST', response.status);
      return response;
    } catch (cause) {
      if (isRequestTimeout(cause) || isRequestTimeout(request.signal.reason)) note('TIMEOUT');
      throw cause;
    }
  };
