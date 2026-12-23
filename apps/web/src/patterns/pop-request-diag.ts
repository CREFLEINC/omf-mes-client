/**
 * POP 진단 기록(#2673) — 같은 flow.log 에 느린·실패 요청, 네트워크 변화, 화면 멈춤을 남긴다.
 * 와이파이 끊김인지 PC 멈칫인지 가르려는 것이라 POP 셸에서만 쓰고, 토큰·본문·쿼리는 남기지 않는다.
 */

export const SLOW_REQUEST_MS = 1_000;
export const STALL_TICK_MS = 1_000;
export const STALL_GAP_MS = 3_000;

type DiagLog = (text: string, at: Date) => void;

interface DiagCarrier {
  pop?: { diag?: { append?: (line: string) => Promise<void> } };
}

export const appendPopDiag: DiagLog = (text, at) => {
  const append = (globalThis as unknown as DiagCarrier).pop?.diag?.append;
  if (typeof append !== 'function') return;
  // 기록은 진단일 뿐 — 통로가 끊겨도 요청 · 화면 흐름에 끼어들지 않는다.
  try {
    void append(`${at.toISOString()} ${text}`).catch(() => undefined);
  } catch {}
};

export const isPopShell = (): boolean =>
  typeof (globalThis as unknown as DiagCarrier).pop?.diag?.append === 'function';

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
  const timer = globalThis.setInterval(() => {
    const current = now();
    const gap = current - last;
    last = current;
    if (gap - STALL_TICK_MS > STALL_GAP_MS)
      log(`pop-stall gapMs=${String(gap)}`, new Date(current));
  }, STALL_TICK_MS);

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
    globalThis.removeEventListener('online', onOnline);
    globalThis.removeEventListener('offline', onOffline);
  };
};
