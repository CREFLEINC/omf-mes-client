import { useEffect, useRef, type RefObject } from 'react';

const HOLD_MS = 400;
const HOLD_MOVE_PX = 10;

const nameAt = (x: number, y: number): string | null =>
  document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-zone]')?.dataset.zone ?? null;

export const rangeSelected = (
  names: readonly string[],
  before: ReadonlySet<string>,
  from: string,
  to: string,
): Set<string> => {
  const start = names.indexOf(from);
  const end = names.indexOf(to);
  const adding = !before.has(from);
  const next = new Set(before);

  for (const name of names.slice(Math.min(start, end), Math.max(start, end) + 1)) {
    if (adding) next.add(name);
    else next.delete(name);
  }

  return next;
};

interface RangeSelectOptions {
  names: readonly string[];
  chosen: ReadonlySet<string>;
  onChange: (chosen: ReadonlySet<string>) => void;
  onHold: () => void;
}

export const useRangeSelect = (
  grid: RefObject<HTMLElement | null>,
  options: RangeSelectOptions,
): void => {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    const box = grid.current;
    if (box === null) return;

    let timer: number | undefined;
    let origin = { x: 0, y: 0 };
    let drag: { names: readonly string[]; before: ReadonlySet<string>; from: string } | null = null;
    let ignoreClick = false;

    const extendTo = (name: string | null) => {
      if (drag === null || name === null || !drag.names.includes(name)) return;
      latest.current.onChange(rangeSelected(drag.names, drag.before, drag.from, name));
    };
    const down = (event: PointerEvent) => {
      window.clearTimeout(timer);
      ignoreClick = false;
      drag = null;
      if (!event.isPrimary || event.button !== 0) return;
      const from = (event.target as Element).closest<HTMLElement>('[data-zone]')?.dataset.zone;
      if (from === undefined) return;
      origin = { x: event.clientX, y: event.clientY };
      timer = window.setTimeout(() => {
        drag = { names: latest.current.names, before: latest.current.chosen, from };
        ignoreClick = true;
        latest.current.onHold();
        extendTo(from);
      }, HOLD_MS);
    };
    const move = (event: PointerEvent) => {
      if (!event.isPrimary) return;
      if (drag !== null) {
        extendTo(nameAt(event.clientX, event.clientY));
      } else if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > HOLD_MOVE_PX) {
        window.clearTimeout(timer);
      }
    };
    const end = () => {
      window.clearTimeout(timer);
      drag = null;
    };
    const click = (event: MouseEvent) => {
      if (!ignoreClick) return;
      ignoreClick = false;
      event.preventDefault();
      event.stopPropagation();
    };
    const holdScroll = (event: TouchEvent) => {
      if (drag !== null && event.cancelable) event.preventDefault();
    };
    const noMenu = (event: Event) => {
      event.preventDefault();
    };

    box.addEventListener('pointerdown', down);
    box.addEventListener('click', click, true);
    box.addEventListener('contextmenu', noMenu);
    box.addEventListener('touchmove', holdScroll, { passive: false });
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);

    return () => {
      window.clearTimeout(timer);
      box.removeEventListener('pointerdown', down);
      box.removeEventListener('click', click, true);
      box.removeEventListener('contextmenu', noMenu);
      box.removeEventListener('touchmove', holdScroll);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, [grid]);
};
