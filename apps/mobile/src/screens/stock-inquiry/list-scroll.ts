import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';

import { scrollerOf } from '../../patterns/fill-height';

export const useListScroll = <Box extends HTMLElement>(
  detailOpen: boolean,
): { anchor: RefObject<Box | null>; keep: () => void } => {
  const anchor = useRef<Box>(null);
  const kept = useRef(0);

  const keep = useCallback((): void => {
    const scroller = anchor.current === null ? null : scrollerOf(anchor.current);
    kept.current = scroller?.scrollTop ?? 0;
  }, []);

  useLayoutEffect(() => {
    const scroller = anchor.current === null ? null : scrollerOf(anchor.current);
    if (scroller !== null) scroller.scrollTop = detailOpen ? 0 : kept.current;
  }, [detailOpen]);

  return { anchor, keep };
};
