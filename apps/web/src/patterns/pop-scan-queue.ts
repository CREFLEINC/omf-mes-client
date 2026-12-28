import type { UseMutationResult } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

export interface PopScanQueue {
  isWorking: boolean;
  waitingCount: number;
  missedCodes: readonly string[];
  enqueue: (code: string) => void;
  dismissMissed: () => void;
}

export const usePopScanQueue = <T>({
  lookup,
  isTyping,
  onStart,
  onFound,
  onFailed,
  stopsQueue,
}: {
  lookup: UseMutationResult<T, Error, string>;
  isTyping: boolean;
  onStart: () => void;
  onFound: (found: T, code: string) => void;
  onFailed: (cause: Error, code: string) => void;
  stopsQueue: (cause: Error) => boolean;
}): PopScanQueue => {
  const [queue, setQueue] = useState<readonly string[]>([]);
  const [missedCodes, setMissedCodes] = useState<readonly string[]>([]);
  const live = useRef({ queue, isTyping, onFound, onFailed });
  live.current = { queue, isTyping, onFound, onFailed };

  const markMissed = (codes: readonly string[]): void => {
    setMissedCodes((prev) => [...new Set([...prev, ...codes])]);
  };

  const enqueue = (code: string): void => {
    setMissedCodes((prev) => prev.filter((one) => one !== code));
    if (lookup.isPending && lookup.variables === code) return;
    setQueue((prev) => (prev.includes(code) ? prev : [...prev, code]));
  };

  const start = (code: string): void => {
    onStart();
    lookup.mutate(code, {
      onSuccess: (found) => {
        live.current.onFound(found, code);
      },
      onError: (cause) => {
        const { queue: waiting, isTyping: isNextComing } = live.current;

        if (stopsQueue(cause)) {
          markMissed([code, ...waiting]);
          setQueue([]);
        } else if (waiting.length > 0 || isNextComing) {
          markMissed([code]);
        }
        live.current.onFailed(cause, code);
      },
    });
  };

  useEffect(() => {
    const [next] = queue;
    if (next === undefined || lookup.isPending) return;
    setQueue((prev) => prev.slice(1));
    start(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 대기 줄이나 조회 상태가 바뀔 때만 다음 스캔을 시작한다
  }, [queue, lookup.isPending]);

  return {
    isWorking: lookup.isPending || queue.length > 0,
    waitingCount: Math.max(0, queue.length - (lookup.isPending ? 0 : 1)),
    missedCodes,
    enqueue,
    dismissMissed: () => {
      setMissedCodes([]);
    },
  };
};
