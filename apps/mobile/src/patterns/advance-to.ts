import { useEffect, useRef, type RefObject } from 'react';

export const useAdvanceTo = (
  active: boolean,
  target: RefObject<HTMLElement | null>,
  block: 'start' | 'end' = 'start',
): void => {
  const wasActive = useRef(false);

  useEffect(() => {
    if (!active) {
      wasActive.current = false;
      return;
    }

    if (wasActive.current) {
      return;
    }

    wasActive.current = true;

    const node = target.current;

    if (node === null || typeof node.scrollIntoView !== 'function') {
      return;
    }

    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    node.scrollIntoView({ block, behavior: reduced ? 'auto' : 'smooth' });
  }, [active, block, target]);
};
