import { useCallback, useEffect, useRef, useState } from 'react';

export interface WaitingScans {
  waiting: readonly string[];
  add: (value: string) => void;
  takeAll: () => readonly string[];
  remove: (value: string) => void;
}

export const useWaitingScans = (initial: readonly string[] = []): WaitingScans => {
  const [waiting, setWaiting] = useState(initial);
  const latest = useRef(waiting);

  const replace = useCallback((next: readonly string[]) => {
    latest.current = next;
    setWaiting(next);
  }, []);

  const add = useCallback(
    (value: string) => {
      if (value !== '' && !latest.current.includes(value)) replace([...latest.current, value]);
    },
    [replace],
  );

  const takeAll = useCallback(() => {
    const all = latest.current;
    if (all.length > 0) replace([]);
    return all;
  }, [replace]);

  const remove = useCallback(
    (value: string) => {
      replace(latest.current.filter((each) => each !== value));
    },
    [replace],
  );

  return { waiting, add, takeAll, remove };
};

export const useNextScan = (
  { waiting, remove }: WaitingScans,
  busy: boolean,
  handle: (value: string) => void,
): void => {
  const running = useRef<string | null>(null);
  const latest = useRef(handle);

  useEffect(() => {
    latest.current = handle;
  });

  useEffect(() => {
    if (busy) {
      if (running.current !== null && waiting.includes(running.current)) remove(running.current);
      return;
    }

    const [next] = waiting;
    if (next === undefined) return;
    running.current = next;
    remove(next);
    latest.current(next);
  }, [waiting, busy, remove]);
};
