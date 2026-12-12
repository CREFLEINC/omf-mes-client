import { Icon } from '@crefle/web-ui';
import { useState, type KeyboardEvent, type PointerEvent } from 'react';

const DROP_BEFORE = 'row-drag-drop-before';
const DROP_AFTER = 'row-drag-drop-after';

const rowIndexOf = (row: Element | null): number | null => {
  const value = row?.querySelector<HTMLElement>('[data-row-drag-index]')?.dataset.rowDragIndex;
  return value === undefined ? null : Number(value);
};

const clearMarks = (body: Element | null): void => {
  body
    ?.querySelectorAll(`.${DROP_BEFORE}, .${DROP_AFTER}`)
    .forEach((row) => row.classList.remove(DROP_BEFORE, DROP_AFTER));
};

export interface RowDragGripProps {
  index: number;
  total: number;
  label: string;
  onMove: (from: number, to: number) => void;
  movedText: (to: number) => string;
}

export const RowDragGrip = ({ index, total, label, onMove, movedText }: RowDragGripProps) => {
  const [announce, setAnnounce] = useState('');

  const move = (to: number): void => {
    if (to === index || to < 0 || to >= total) return;
    onMove(index, to);
    setAnnounce(movedText(to + 1));
  };

  const onPointerDown = (event: PointerEvent<HTMLSpanElement>): void => {
    if (event.button !== 0) return;
    const handle = event.currentTarget;
    const body = handle.closest('tbody');
    if (body === null) return;
    event.preventDefault();
    let target: number | null = null;
    const pick = (moveEvent: globalThis.PointerEvent): void => {
      const row = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)?.closest('tr');
      clearMarks(body);
      target = row != null && body.contains(row) ? rowIndexOf(row) : null;
      if (row != null && target !== null && target !== index)
        row.classList.add(target < index ? DROP_BEFORE : DROP_AFTER);
    };
    const up = (): void => {
      window.removeEventListener('pointermove', pick);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('row-drag-active');
      handle.closest('tr')?.classList.remove('row-drag-source');
      clearMarks(body);
      if (target !== null) move(target);
    };
    document.body.classList.add('row-drag-active');
    handle.closest('tr')?.classList.add('row-drag-source');
    window.addEventListener('pointermove', pick);
    window.addEventListener('pointerup', up);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>): void => {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    move(index + (event.key === 'ArrowUp' ? -1 : 1));
  };

  return (
    <span
      className="row-drag-grip"
      data-row-drag-index={index}
      role="button"
      tabIndex={0}
      aria-label={label}
      title={label}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    >
      <Icon name="drag_indicator" size={16} aria-hidden />
      <span>{index + 1}</span>
      <span className="row-drag-live" role="status">
        {announce}
      </span>
    </span>
  );
};
