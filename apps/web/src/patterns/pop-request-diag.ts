/**
 * POP 진단 기록(#2673) — 같은 flow.log 에 느린·실패 요청, 네트워크 변화, 화면 멈춤을 남긴다.
 * 와이파이 끊김인지 PC 멈칫인지 가르려는 것이라 POP 셸에서만 쓰고, 토큰·본문·쿼리는 남기지 않는다.
 */

export const SLOW_REQUEST_MS = 1_000;
export const STALL_TICK_MS = 1_000;
export const STALL_GAP_MS = 3_000;
/** 멈춤이 없어도 화면 메모리를 남기는 간격(#3125) — 시간이 갈수록 느는지 보려는 것이라 하루 144줄이면 된다. */
export const MEMORY_LOG_MS = 10 * 60_000;

const MB = 1024 * 1024;

interface ChromiumMemory {
  usedJSHeapSize?: unknown;
  jsHeapSizeLimit?: unknown;
}

/**
 * 지금 화면의 상태 한 덩어리(#3125) — 창이 가려졌는지(가려지면 Chromium 이 타이머를 1분에 한 번으로 늦춰 멈춤처럼 찍힌다),
 * JS 메모리 쓰는 양 · 한도(MB, Chromium 의 `performance.memory` — 없으면 뺀다), 화면 요소 수. 측정이 실패하면 그 항목만 뺀다.
 */
export const popMemorySnapshot = (): string => {
  const parts: string[] = [];
  try {
    parts.push(`hidden=${String(globalThis.document.visibilityState === 'hidden')}`);
  } catch {}
  try {
    const memory = (globalThis.performance as unknown as { memory?: ChromiumMemory }).memory;
    if (typeof memory?.usedJSHeapSize === 'number' && typeof memory.jsHeapSizeLimit === 'number') {
      parts.push(`heapMB=${String(Math.round(memory.usedJSHeapSize / MB))}`);
      parts.push(`heapLimitMB=${String(Math.round(memory.jsHeapSizeLimit / MB))}`);
    }
  } catch {}
  try {
    parts.push(`domNodes=${String(globalThis.document.getElementsByTagName('*').length)}`);
  } catch {}
  return parts.join(' ');
};

const withSnapshot = (head: string): string => {
  const snapshot = popMemorySnapshot();
  return snapshot === '' ? head : `${head} ${snapshot}`;
};

type DiagLog = (text: string, at: Date) => void;

interface DiagCarrier {
  pop?: { diag?: { append?: (line: string) => Promise<void> } };
}

const popDiagAppend = (): ((line: string) => Promise<void>) | undefined => {
  const append = (globalThis as unknown as DiagCarrier).pop?.diag?.append;
  return typeof append === 'function' ? append : undefined;
};

export const appendPopDiag: DiagLog = (text, at) => {
  const append = popDiagAppend();
  if (append === undefined) return;
  // 기록은 진단일 뿐 — 통로가 끊겨도 요청 · 화면 흐름에 끼어들지 않는다.
  try {
    void append(`${at.toISOString()} ${text}`).catch(() => undefined);
  } catch {}
};

const isAbort = (cause: unknown): boolean =>
  typeof cause === 'object' &&
  cause !== null &&
  (cause as { name?: unknown }).name === 'AbortError';

const pathOf = (url: string): string => {
  try {
    return new URL(url).pathname;
  } catch {
    return '-';
  }
};

interface DiagDeps {
  log?: DiagLog;
  now?: () => number;
}

export const timedFetch =
  (
    inner: (request: Request) => Promise<Response>,
    { log = appendPopDiag, now = Date.now }: DiagDeps = {},
  ) =>
  async (request: Request): Promise<Response> => {
    const startedAt = now();
    const write = (status: number | null, outcome: string, endedAt: number): void => {
      log(
        [
          'pop-request',
          `method=${request.method}`,
          `path=${pathOf(request.url)}`,
          `status=${status === null ? '-' : String(status)}`,
          `outcome=${outcome}`,
          `startedAt=${new Date(startedAt).toISOString()}`,
          `ms=${String(endedAt - startedAt)}`,
        ].join(' '),
        new Date(endedAt),
      );
    };

    let response: Response;
    try {
      response = await inner(request);
    } catch (cause) {
      if (!isAbort(cause)) write(null, 'network', now());
      throw cause;
    }

    const endedAt = now();
    if (response.status >= 500) write(response.status, 'http', endedAt);
    else if (endedAt - startedAt >= SLOW_REQUEST_MS) write(response.status, 'ok', endedAt);
    return response;
  };

export const startPopDiagWatch = ({
  log = appendPopDiag,
  now = Date.now,
}: DiagDeps = {}): (() => void) => {
  let last = now();
  // 기록 통로(POP 셸)가 없으면 화면을 재도 버리게 되니 재지 않는다(#3125 검토).
  const measured = (head: string): string =>
    log === appendPopDiag && popDiagAppend() === undefined ? head : withSnapshot(head);
  const timer = globalThis.setInterval(() => {
    const current = now();
    const gap = current - last;
    last = current;
    if (gap - STALL_TICK_MS > STALL_GAP_MS)
      log(measured(`pop-stall gapMs=${String(gap)}`), new Date(current));
  }, STALL_TICK_MS);
  const memoryTimer = globalThis.setInterval(() => {
    log(measured('pop-memory'), new Date(now()));
  }, MEMORY_LOG_MS);

  const onOnline = (): void => {
    log('pop-network online=true', new Date(now()));
  };
  const onOffline = (): void => {
    log('pop-network online=false', new Date(now()));
  };
  globalThis.addEventListener('online', onOnline);
  globalThis.addEventListener('offline', onOffline);

  return () => {
    globalThis.clearInterval(timer);
    globalThis.clearInterval(memoryTimer);
    globalThis.removeEventListener('online', onOnline);
    globalThis.removeEventListener('offline', onOffline);
  };
};
