import { useEffect, useState, useSyncExternalStore } from 'react';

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

let answered = true;
const listeners = new Set<() => void>();

const setAnswered = (next: boolean): void => {
  if (answered === next) return;
  answered = next;
  for (const listener of listeners) listener();
};

export const noteServerAnswered = (): void => {
  setAnswered(true);
};

export const noteServerSilent = (): void => {
  setAnswered(false);
};

const GATEWAY_DOWN = new Set([502, 503, 504]);

const isAbort = (cause: unknown): boolean =>
  typeof cause === 'object' &&
  cause !== null &&
  (cause as { name?: unknown }).name === 'AbortError';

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

export type PopConnection = 'online' | 'offline' | 'server-down';

const connectionNow = (): PopConnection =>
  !navigator.onLine ? 'offline' : answered ? 'online' : 'server-down';

const subscribe = (onChange: () => void): (() => void) => {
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

export const POP_SERVER_PROBE_INTERVAL_MS = 5_000;
export const POP_SERVER_PROBE_TIMEOUT_MS = 4_000;

export const usePopConnection = (healthUrl: string | null): PopConnection => {
  const connection = useSyncExternalStore(subscribe, connectionNow, () => 'online' as const);

  useEffect(() => {
    if (connection !== 'server-down' || healthUrl === null) return undefined;
    let busy = false;
    const timer = setInterval(() => {
      if (busy) return;
      busy = true;
      const probe = new AbortController();
      const giveUp = setTimeout(() => {
        probe.abort();
      }, POP_SERVER_PROBE_TIMEOUT_MS);
      fetch(healthUrl, { cache: 'no-store', signal: probe.signal })
        .then((response) => {
          if (!GATEWAY_DOWN.has(response.status)) noteServerAnswered();
        })
        .catch(() => {})
        .finally(() => {
          clearTimeout(giveUp);
          busy = false;
        });
    }, POP_SERVER_PROBE_INTERVAL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [connection, healthUrl]);

  return connection;
};
