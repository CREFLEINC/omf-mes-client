import { useRef, useState } from 'react';

import { withinScanTimeout } from './pop-scan-timeout';

export type LatestScanResult<T> =
  { kind: 'done'; value: T } | { kind: 'failed'; cause: unknown } | { kind: 'stale' };

export interface LatestScan {
  isLooking: boolean;
  look: <T>(request: (signal: AbortSignal) => Promise<T>) => Promise<LatestScanResult<T>>;
  supersede: () => void;
}

export const useLatestScan = (): LatestScan => {
  const latest = useRef(0);
  const [isLooking, setLooking] = useState(false);

  const supersede = (): void => {
    latest.current += 1;
    setLooking(false);
  };

  const look = async <T>(
    request: (signal: AbortSignal) => Promise<T>,
  ): Promise<LatestScanResult<T>> => {
    latest.current += 1;
    const mine = latest.current;
    const settle = (result: LatestScanResult<T>): LatestScanResult<T> => {
      if (mine !== latest.current) return { kind: 'stale' };
      setLooking(false);

      return result;
    };

    setLooking(true);
    try {
      return settle({ kind: 'done', value: await withinScanTimeout(request) });
    } catch (cause) {
      return settle({ kind: 'failed', cause });
    }
  };

  return { isLooking, look, supersede };
};
