import { useCallback, useRef } from 'react';

const DRAG_START_PX = 8;

export const useDragScroll = <T extends HTMLElement>(): ((node: T | null) => void) => {
  const detachRef = useRef<(() => void) | null>(null);

  return useCallback((node: T | null) => {
    detachRef.current?.();
    detachRef.current = null;

    if (node === null) {
      return;
    }

    let startY = 0;
    let startTop = 0;
    let dragging = false;
    let swallowClick = false;

    const stop = () => {
      window.removeEventListener('pointermove', follow);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', stop);
    };

    const follow = (event: PointerEvent) => {
      const dy = event.clientY - startY;

      if (!dragging && Math.abs(dy) < DRAG_START_PX) {
        return;
      }

      dragging = true;
      node.scrollTop = startTop - dy;
    };

    const finish = () => {
      stop();
      swallowClick = dragging;
    };

    const onScrollBar = (event: PointerEvent): boolean =>
      node.clientWidth > 0 && event.clientX - node.getBoundingClientRect().left >= node.clientWidth;

    const begin = (event: PointerEvent) => {
      swallowClick = false;

      if (event.button !== 0 || onScrollBar(event)) {
        return;
      }

      stop();
      startY = event.clientY;
      startTop = node.scrollTop;
      dragging = false;
      window.addEventListener('pointermove', follow);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', stop);
    };

    const blockClick = (event: MouseEvent) => {
      if (!swallowClick) {
        return;
      }

      swallowClick = false;
      event.preventDefault();
      event.stopPropagation();
    };

    node.addEventListener('pointerdown', begin);
    node.addEventListener('click', blockClick, true);

    detachRef.current = () => {
      stop();
      node.removeEventListener('pointerdown', begin);
      node.removeEventListener('click', blockClick, true);
    };
  }, []);
};
