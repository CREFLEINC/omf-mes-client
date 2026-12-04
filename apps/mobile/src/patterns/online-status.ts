import { useEffect, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();

/*
 * 마지막 요청이 서버의 답을 받았는가.
 *
 * 아직 아무것도 안 보낸 기동 직후는 참이다 - 못 닿는다고 단정할 근거가 없고, 첫 조회가
 * 곧 답을 준다. 거짓으로 두면 멀쩡한 단말이 켜질 때마다 오프라인을 보인다.
 */
let answered = true;

const notify = () => {
  for (const listener of listeners) {
    listener();
  }
};

const set = (next: boolean) => {
  if (answered === next) {
    return;
  }

  answered = next;
  notify();
};

/** 서버가 답을 줬다. 401 도 500 도 답이다 - 받았다는 뜻이므로 연결은 살아 있다. */
export const noteServerAnswered = (): void => {
  set(true);
};

/** 응답이 아예 없었다. 상태 코드가 없는 실패만 여기로 온다. */
export const noteServerSilent = (): void => {
  set(false);
};

const subscribe = (onChange: () => void): (() => void) => {
  /*
   * 기기가 다시 붙었다는 신호는 앞서 못 닿았던 기억을 지운다. 그대로 두면 망이 돌아와도
   * 다음 요청이 나갈 때까지 오프라인으로 남아, 작업자가 멀쩡한 단말을 고치러 간다.
   */
  const regained = () => {
    set(true);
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

/**
 * 이 기기에 망이 붙어 있는가.
 *
 * navigator.onLine 은 우리 서버에 닿는다는 뜻이 아니다. 요청을 막는 데 쓰지 않고, 오프라인
 * 이어도 할 수 있는 일과 없는 일을 가르는 화면 갈래에만 쓴다 - 닿는지는 보내 봐야 안다.
 *
 * ⛔ 여기에 서버 응답 여부를 섞지 않는다. 큐에 담는 쓰기는 실패해야 담기는데, 그 실패로
 * 화면을 오프라인으로 돌리면 담아 두는 흐름 자체가 막힌다.
 */
export const useOnlineStatus = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );

/**
 * 연결 표시에 쓰는 값.
 *
 * ⛔ 브라우저가 말하는 연결이 아니라 서버에 닿았는가로 말한다(공유계약 C-1 · 화면 문구
 * 정의). 랜선이 빠져도 같은 기기의 서버에는 닿고, 반대로 기기가 망에 붙어 있어도 우리
 * 서버에는 못 닿을 수 있다 - 방화벽, 평문 차단, 주소 오설정, 서버 정지. 실측으로 겪었다.
 *
 * ⛔ 닿을 때는 찔러 보지 않는다. 앱이 보내는 요청으로 신호가 저절로 갱신된다. 못 닿은 뒤에만
 * `useProbeWhileSilent` 가 상태 확인을 보낸다 - 그 화면이 더 보낼 요청이 없으면 오프라인에서
 * 영영 못 돌아온다(기기 등록 화면, 2026-12-04).
 *
 * ⛔ 화면 갈래를 가르는 데 쓰지 않는다. 이 값은 보이기만 한다.
 */
export const useServerReachable = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => navigator.onLine && answered,
    () => true,
  );

/**
 * 연결 표시의 세 갈래(사용자 지시 2026-12-04).
 *
 * - `online` 서버에 닿는다
 * - `offline` 기기가 망에 붙어 있지 않다 - 와이파이를 볼 일이다
 * - `server-down` 기기는 망에 붙어 있는데 서버가 답하지 않는다 - 서버 · 주소를 볼 일이다
 *
 * 둘을 하나의 「오프라인」으로 보이면, 와이파이는 멀쩡한데 서버가 멈춘 것을 작업자가 기기 탓으로
 * 읽는다.
 */
export type Connection = 'online' | 'offline' | 'server-down';

const connectionNow = (): Connection =>
  !navigator.onLine ? 'offline' : answered ? 'online' : 'server-down';

/** 연결 표시에 쓰는 값. `useServerReachable` 과 같은 신호를 갈래로 나눠 보인다. */
export const useConnection = (): Connection =>
  useSyncExternalStore(subscribe, connectionNow, () => 'online');

/** 못 닿는 동안 상태 확인을 보내는 간격. 등록 화면에서 기다리는 사람이 답답하지 않을 만큼. */
const PROBE_INTERVAL_MS = 5_000;

/** 한 번의 상태 확인을 기다리는 한도. 넘으면 다음 차례에 다시 보낸다. */
const PROBE_TIMEOUT_MS = 5_000;

/**
 * 상태 확인 경로(`/health`)를 한 번 부른다. 답이 오면(상태 코드와 상관없이) 닿은 것이다.
 *
 * 업무 요청과 같은 방식(cors)으로 부른다 - 서버가 CORS 를 주지 않아 업무 요청이 막히는데
 * 여기서만 닿았다고 하면 표시가 온라인 · 오프라인을 오간다.
 */
export const probeServer = async (
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<void> => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  /* 네이티브 요청(CapacitorHttp)은 중단 신호를 받지 않을 수 있어 한도를 따로 건다. */
  const timedOut = new Promise<false>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(false);
    }, timeoutMs);
  });

  const reached = fetchImpl(`${baseUrl}/health`, {
    cache: 'no-store',
    signal: controller.signal,
  }).then(
    () => true,
    () => false,
  );

  try {
    if (await Promise.race([reached, timedOut])) {
      noteServerAnswered();
    }
  } finally {
    clearTimeout(timer);
  }
};

/**
 * 서버에 못 닿는 동안만 몇 초마다 상태 확인을 보낸다. 답이 오면 표시가 온라인으로 돌아오고,
 * 그 신호로 멈춘 조회도 다시 받는다(`useRefetchOnRegain`).
 *
 * 기기가 망에서 떨어져 있으면 보내지 않는다 - 다시 붙으면 `online` 신호가 따로 온다. 앞선 확인이
 * 아직 안 끝났으면 겹쳐 보내지 않는다.
 */
export const useProbeWhileSilent = (
  baseUrl: string,
  options: { intervalMs?: number; fetchImpl?: typeof fetch } = {},
): void => {
  const reachable = useServerReachable();
  const { intervalMs = PROBE_INTERVAL_MS, fetchImpl } = options;

  useEffect(() => {
    if (reachable) return;

    let running = false;
    const id = setInterval(() => {
      if (running || !navigator.onLine) return;

      running = true;
      void probeServer(baseUrl, fetchImpl).finally(() => {
        running = false;
      });
    }, intervalMs);

    return () => {
      clearInterval(id);
    };
  }, [baseUrl, fetchImpl, intervalMs, reachable]);
};
