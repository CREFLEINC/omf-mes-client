import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import './inspection-cell-selection.css';

export const useInspectionCellSelection = (keys: readonly string[], disabled: boolean) => {
  const root = useRef<HTMLElement>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{
    id: number;
    start: HTMLInputElement;
    x: number;
    y: number;
    add: ReadonlySet<string>;
    moved: boolean;
  } | null>(null);
  const selected = new Set(keys.filter((key) => picked.has(key)));
  const cells = () =>
    [...(root.current?.querySelectorAll<HTMLInputElement>('input[data-batch-cell]') ?? [])].filter(
      (input) => !input.disabled && !input.readOnly && keys.includes(input.dataset.batchCell ?? ''),
    );
  const cellOf = (target: EventTarget | null) =>
    target instanceof HTMLInputElement &&
    target.hasAttribute('data-batch-cell') &&
    cells().includes(target)
      ? target
      : null;
  const finish = () => {
    drag.current = null;
    setDragging(false);
  };
  useEffect(() => {
    const up = (event: PointerEvent) => {
      if (drag.current?.id !== event.pointerId) return;
      const active = drag.current;
      if (event.type === 'pointerup' && active.moved && active.start.isConnected) {
        active.start.focus();
        active.start.select();
      }
      finish();
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', finish);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('blur', finish);
    };
  }, []);
  const position = (input: HTMLInputElement, all: HTMLInputElement[]) => {
    const rows = [...new Set(all.map((cell) => cell.closest('tr')))];
    const row = input.closest('tr');
    return {
      row: rows.indexOf(row),
      column: Number(
        input.dataset.sample ?? all.filter((cell) => cell.closest('tr') === row).indexOf(input),
      ),
    };
  };
  const down = (event: ReactPointerEvent<HTMLElement>) => {
    if (disabled || event.button !== 0 || event.isPrimary === false) return;
    const input = cellOf(event.target);
    if (input === null) return;
    const add = event.ctrlKey || event.metaKey ? selected : new Set<string>();
    drag.current = {
      id: event.pointerId,
      start: input,
      x: event.clientX,
      y: event.clientY,
      add,
      moved: false,
    };
    setPicked(new Set([...add, input.dataset.batchCell!]));
  };
  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const active = drag.current;
    if (disabled || active === null || active.id !== event.pointerId) return;
    const hit =
      typeof document.elementFromPoint === 'function'
        ? document.elementFromPoint(event.clientX, event.clientY)
        : null;
    const input = cellOf(hit) ?? cellOf(event.target);
    if (
      input === null ||
      (input === active.start && Math.hypot(event.clientX - active.x, event.clientY - active.y) < 5)
    )
      return;
    event.preventDefault();
    active.moved = true;
    setDragging(true);
    const all = cells();
    const from = position(active.start, all),
      to = position(input, all);
    const next = new Set(active.add);
    for (const cell of all) {
      const at = position(cell, all);
      if (
        at.row >= Math.min(from.row, to.row) &&
        at.row <= Math.max(from.row, to.row) &&
        at.column >= Math.min(from.column, to.column) &&
        at.column <= Math.max(from.column, to.column)
      )
        next.add(cell.dataset.batchCell!);
    }
    setPicked(next);
  };
  useEffect(() => {
    for (const input of root.current?.querySelectorAll<HTMLInputElement>(
      'input[data-batch-cell]',
    ) ?? []) {
      if (selected.has(input.dataset.batchCell ?? ''))
        input.setAttribute('data-batch-selected', 'true');
      else input.removeAttribute('data-batch-selected');
    }
  });
  return {
    selected,
    bind: {
      ref: root,
      'data-cell-dragging': dragging || undefined,
      onPointerDownCapture: down,
      onPointerMoveCapture: move,
      onKeyDownCapture: (event: import('react').KeyboardEvent<HTMLElement>) => {
        if (event.key === 'Escape') {
          finish();
          setPicked(new Set());
        }
      },
      onFocusCapture: (event: import('react').FocusEvent<HTMLElement>) => {
        const input = cellOf(event.target);
        if (!disabled && drag.current === null && input !== null)
          setPicked(new Set([input.dataset.batchCell!]));
      },
    },
    clear: () => {
      finish();
      setPicked(new Set());
    },
  };
};
