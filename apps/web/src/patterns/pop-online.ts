import { useEffect, useState, useSyncExternalStore } from 'react';

/**
 * 단말의 네트워크 연결(브라우저 `online`·`offline`) — 홈 사번 입력(`pop-home/login/connection`)과 같은 판정이다.
 *
 * ⚠ 서버에 닿는다는 뜻이 아니다. 화면의 연결 표시는 아래 `usePopConnection` 을 쓴다.
 */
export const usePopOnline = (): boolean => {
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const update = () => {
      setIsOnline(navigator.onLine);
    };

    window.addEventListener('online', update);
    window.addEventListener('offline', update);

    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  return isOnline;
};

/*
 * 마지막 요청이 서버의 답을 받았는가 — PDA(`apps/mobile/src/patterns/online-status`)와 같은 신호다.
 * 아직 아무것도 안 보낸 기동 직후는 참이다. 거짓으로 두면 멀쩡한 단말이 켜질 때마다 오류를 보인다.
 */
let answered = true;
const listeners = new Set<() => void>();

const setAnswered = (next: boolean): void => {
  if (answered === next) return;
  answered = next;
  for (const listener of listeners) listener();
};

/** 서버가 답했다. 401 도 500 도 답이다 — 받았다는 뜻이므로 연결은 살아 있다. */
export const noteServerAnswered = (): void => {
  setAnswered(true);
};

/** 답이 없었다 — 요청이 닿지 못했거나, 앞단(nginx)이 서버 대신 답했다. */
export const noteServerSilent = (): void => {
  setAnswered(false);
};

/** 앞단이 「뒤의 서버가 답하지 않는다」고 알리는 상태 — 서버의 답으로 치지 않는다. */
const GATEWAY_DOWN = new Set([502, 503, 504]);

/* DOMException 은 실행 환경에 따라 Error 를 잇지 않는다 — 이름으로만 본다. */
const isAbort = (cause: unknown): boolean =>
  typeof cause === 'object' &&
  cause !== null &&
  (cause as { name?: unknown }).name === 'AbortError';

/**
 * 요청마다 서버에 닿았는지를 적어 두는 fetch. 앱의 계약 클라이언트가 이것으로 보낸다(`app/api`) —
 * 화면이 평소 보내는 요청으로 연결 표시가 저절로 갱신된다.
 *
 * 화면이 스스로 그만둔 요청(AbortError)은 연결과 무관하므로 적지 않는다.
 */
export const fetchNotingServerReach = async (request: Request): Promise<Response> => {
  let response: Response;
  try {
    response = await fetch(request);
  } catch (cause) {
    if (!isAbort(cause)) noteServerSilent();
    throw cause;
  }
  if (GATEWAY_DOWN.has(response.status)) noteServerSilent();
  else noteServerAnswered();
  return response;
};

/**
 * 연결 표시의 세 갈래 — PDA 와 같다(사용자 지시 2026-12-04).
 *
 * - `online` 서버에 닿는다
 * - `offline` 단말이 망에 붙어 있지 않다 — 랜선 · 와이파이를 볼 일이다
 * - `server-down` 단말은 망에 붙어 있는데 서버가 답하지 않는다 — 서버를 볼 일이다
 */
export type PopConnection = 'online' | 'offline' | 'server-down';

const connectionNow = (): PopConnection =>
  !navigator.onLine ? 'offline' : answered ? 'online' : 'server-down';

const subscribe = (onChange: () => void): (() => void) => {
  /* 망이 돌아왔다는 신호는 앞서 못 닿았던 기억을 지운다 — 그대로 두면 다음 요청까지 오류로 남는다. */
  const regained = (): void => {
    answered = true;
    onChange();
  };
  listeners.add(onChange);
  window.addEventListener('online', regained);
  window.addEventListener('offline', onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('online', regained);
    window.removeEventListener('offline', onChange);
  };
};

/** 서버가 답하지 않는 동안 상태 확인을 보내는 간격. */
export const POP_SERVER_PROBE_INTERVAL_MS = 5_000;

/**
 * 연결 표시에 쓰는 값. ⛔ 화면 갈래를 가르는 데 쓰지 않는다 — 보이기만 한다.
 *
 * 서버가 답하지 않는 동안만 `healthUrl` 을 몇 초마다 불러 본다. 그 화면이 더 보낼 요청이 없으면(사번 입력 창 등)
 * 서버가 돌아와도 표시가 오류에 머문다. 닿는 동안에는 따로 찔러 보지 않는다.
 */
export const usePopConnection = (healthUrl: string | null): PopConnection => {
  const connection = useSyncExternalStore(subscribe, connectionNow, () => 'online' as const);

  useEffect(() => {
    if (connection !== 'server-down' || healthUrl === null) return undefined;
    let busy = false;
    const timer = setInterval(() => {
      if (busy) return;
      busy = true;
      fetch(healthUrl, { cache: 'no-store' })
        .then((response) => {
          if (!GATEWAY_DOWN.has(response.status)) noteServerAnswered();
        })
        .catch(() => {
          /* 아직 못 닿는다 — 다음 차례에 다시 본다. */
        })
        .finally(() => {
          busy = false;
        });
    }, POP_SERVER_PROBE_INTERVAL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [connection, healthUrl]);

  return connection;
};
