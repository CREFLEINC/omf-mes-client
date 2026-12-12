import { useEffect, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();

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

export const noteServerAnswered = (): void => {
  set(true);
};

export const noteServerSilent = (): void => {
  set(false);
};

const subscribe = (onChange: () => void): (() => void) => {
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

export const useOnlineStatus = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );

export const useServerReachable = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => navigator.onLine && answered,
    () => true,
  );

export type Connection = 'online' | 'offline' | 'server-down';

const connectionNow = (): Connection =>
  !navigator.onLine ? 'offline' : answered ? 'online' : 'server-down';

export const useConnection = (): Connection =>
  useSyncExternalStore(subscribe, connectionNow, () => 'online');

const PROBE_INTERVAL_MS = 5_000;

const PROBE_TIMEOUT_MS = 5_000;

export const probeServer = async (
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<void> => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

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
