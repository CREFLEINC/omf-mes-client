import { useCallback, useRef, useState, type RefCallback } from 'react';

export const useObservedWidth = <T extends HTMLElement>() => {
  const [width, setWidth] = useState(0);
  const element = useRef<T | null>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback<RefCallback<T>>((node) => {
    observer.current?.disconnect();
    observer.current = null;
    element.current = node;
    if (node === null) return;
    const measure = () => {
      const style = getComputedStyle(node);
      const next =
        node.clientWidth -
        (Number.parseFloat(style.paddingLeft) || 0) -
        (Number.parseFloat(style.paddingRight) || 0);
      if (next > 0) setWidth(next);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    observer.current = new ResizeObserver(measure);
    observer.current.observe(node);
  }, []);
  return { ref, element, width };
};
