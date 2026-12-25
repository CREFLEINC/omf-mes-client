import { useEffect, useRef } from 'react';

const hasDialog = (): boolean => document.querySelector('[role="dialog"]') !== null;

const useWindowKeyDown = (listener: (event: KeyboardEvent) => void): void => {
  const latest = useRef(listener);
  latest.current = listener;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!event.defaultPrevented) latest.current(event);
    };

    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);
};

export const usePcShortcuts = (actions: { F8: () => void; F9?: () => void }): void => {
  useWindowKeyDown((event) => {
    if (event.key !== 'F8' && event.key !== 'F9') return;
    const action = actions[event.key];
    if (action === undefined || event.repeat || hasDialog()) return;
    event.preventDefault();
    action();
  });
};

const isOnScreen = (target: EventTarget | null): boolean =>
  target === document.body || (target instanceof Element && target.closest('.psi-screen') !== null);

const ownsArrows = (target: EventTarget | null): boolean => target instanceof HTMLSelectElement;

const takesSpace = (target: EventTarget | null): boolean => {
  if (target instanceof HTMLInputElement) {
    return target.type === 'checkbox'
      ? target.closest('tbody') === null
      : target.type !== 'text' || target.value !== '';
  }

  return target instanceof HTMLSelectElement || target instanceof HTMLButtonElement;
};

export const usePcRowKeys = <Id>({
  ids,
  current,
  onMove,
  onToggle,
}: {
  ids: readonly Id[];
  current: Id | null;
  onMove: (id: Id, index: number) => void;
  onToggle?: (id: Id) => void;
}): void => {
  useWindowKeyDown((event) => {
    if (event.isComposing || ids.length === 0) return;
    if (hasDialog() || !isOnScreen(event.target)) return;

    if (event.key === ' ') {
      if (onToggle === undefined || current === null || takesSpace(event.target)) return;
      event.preventDefault();
      if (ids.includes(current)) onToggle(current);
      return;
    }

    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    if (ownsArrows(event.target)) return;
    event.preventDefault();
    const now = current === null ? -1 : ids.indexOf(current);
    const next =
      event.key === 'ArrowDown' ? Math.min(now + 1, ids.length - 1) : Math.max(now - 1, 0);
    const id = ids[next];

    if (id !== undefined) onMove(id, next);
  });
};
