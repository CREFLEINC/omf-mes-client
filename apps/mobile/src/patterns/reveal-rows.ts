import { useCallback, useEffect, useRef, useState } from 'react';

import { scrollerOf } from './fill-height';

const REVEAL_STEP = 40;
const REVEAL_MARGIN = '600px 0px';

export const useRevealedRows = <Row>(
  rows: readonly Row[],
  listKey: string,
): { revealed: readonly Row[]; tailRef: (tail: HTMLElement | null) => void } => {
  const [reveal, setReveal] = useState({ listKey, count: REVEAL_STEP });
  const observer = useRef<IntersectionObserver | null>(null);
  const count =
    typeof IntersectionObserver === 'undefined'
      ? rows.length
      : reveal.listKey === listKey
        ? reveal.count
        : REVEAL_STEP;

  const tailRef = useCallback(
    (tail: HTMLElement | null) => {
      observer.current?.disconnect();
      observer.current = null;
      if (tail === null || typeof IntersectionObserver === 'undefined') return;

      observer.current = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          setReveal({ listKey, count: count + REVEAL_STEP });
        },
        { root: scrollerOf(tail), rootMargin: REVEAL_MARGIN },
      );
      observer.current.observe(tail);
    },
    [listKey, count],
  );

  useEffect(
    () => () => {
      observer.current?.disconnect();
    },
    [],
  );

  return { revealed: rows.slice(0, count), tailRef };
};
