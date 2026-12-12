import { useEffect, useState } from 'react';

export const TICK_MS = 30_000;

export const useNow = (): Date => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = globalThis.setInterval(() => {
      setNow(new Date());
    }, TICK_MS);

    return () => {
      globalThis.clearInterval(timer);
    };
  }, []);

  return now;
};
