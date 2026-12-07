import { Icon } from '@crefle/web-ui';
import { useState, type KeyboardEvent, type PointerEvent } from 'react';

/** 끄는 동안 놓일 자리를 보이는 줄 표시 — 대상 줄 위(앞으로 옮길 때)나 아래(뒤로 옮길 때)에 선. */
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
  /** 이 줄의 자리(0부터). 칸에는 1부터 적는다. */
  index: number;
  total: number;
  label: string;
  /** 놓은 자리 — `from` 줄을 `to` 자리로(표의 순서 이동과 같은 뜻). */
  onMove: (from: number, to: number) => void;
  /** 옮긴 뒤 화면 읽기 프로그램에 알릴 글. */
  movedText: (to: number) => string;
}

/**
 * 표의 No 칸 손잡이(사용자 지시 2026-12-07 「순서 변경 화살표 제거하고 No 로 행 순서 변경」) — 번호 칸을 잡고 위아래로 끌어 놓으면
 * 그 자리로 옮긴다. 끄는 동안 놓일 자리에 파란 선이 선다. 키보드는 Alt + ↑ ↓ 로 한 칸씩. 줄(tr)은 표가 그리므로 이 손잡이가
 * `data-row-drag-index` 로 제 줄을 알린다.
 */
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
