import { useEffect, useState } from 'react';

export const usePaused = <T>(value: T, delayMs: number): T => {
  const [paused, setPaused] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPaused(value);
    }, delayMs);

    return () => {
      clearTimeout(timer);
    };
  }, [value, delayMs]);

  return paused;
};
