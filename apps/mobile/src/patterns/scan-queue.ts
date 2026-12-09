import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 스캔을 들어온 차례대로 하나씩 처리한다.
 *
 * 앞 스캔을 처리하는 동안 들어온 스캔을 버리면, 박스를 이어서 스캔하는 사람은 빠진 줄 모른다 -
 * 소리도 표시도 없이 사라져, 끝난 뒤 수량이 모자라야 안다. 버리지 않고 차례를 기다리게 한다.
 *
 * 다음 것은 화면을 다시 그린 뒤에 시작한다. 처리기가 방금 바뀐 상태(이미 스캔한 목록 등)를 보고
 * 판단해야 한다.
 *
 * 처리하고 있거나 기다리는 것과 같은 값은 받지 않는다 - 스캐너가 같은 라벨을 잇달아 보낸 것이라,
 * 받으면 방금 등록한 것 위에 「이미 스캔」 알림이 덮인다. 앞 처리가 끝난 뒤 다시 읽은 것은 받는다.
 */
export const useScanQueue = (
  handle: (value: string) => Promise<void> | undefined,
): ((value: string) => void) => {
  const handler = useRef(handle);
  const waiting = useRef<string[]>([]);
  const running = useRef<string | null>(null);
  const [turn, setTurn] = useState(0);

  /* 아래 「다음 차례」 효과보다 먼저 돌아야 한다 - 다음 것이 이번에 그린 처리기로 시작한다. */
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

    /* 처리기가 던져도 뒤에 기다리는 스캔은 이어 간다 - 실패 알림은 처리기가 스스로 한다. */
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
