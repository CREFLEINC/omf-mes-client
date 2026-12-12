import { useCallback, useEffect, useRef, useState } from 'react';

export const useScanQueue = (
  handle: (value: string) => Promise<void> | undefined,
): ((value: string) => void) => {
  const handler = useRef(handle);
  const waiting = useRef<string[]>([]);
  const running = useRef<string | null>(null);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    handler.current = handle;
  });

  const next = useCallback(() => {
    if (running.current !== null) {
      return;
    }

    const value = waiting.current.shift();

    if (value === undefined) {
      return;
    }

    running.current = value;

    const run = async (): Promise<void> => {
      await handler.current(value);
    };

    void run()
      .catch(() => undefined)
      .finally(() => {
        running.current = null;
        setTurn((count) => count + 1);
      });
  }, []);

  useEffect(() => {
    next();
  }, [next, turn]);

  return useCallback(
    (value: string) => {
      if (running.current === value || waiting.current.includes(value)) {
        return;
      }

      waiting.current.push(value);
      next();
    },
    [next],
  );
};
