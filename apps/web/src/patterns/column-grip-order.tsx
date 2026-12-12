import { Icon, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

const DRAG_THRESHOLD = 4;

const readOrder = (storageKey: string): string[] => {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(raw) ? raw.filter((key): key is string => typeof key === 'string') : [];
  } catch {
    return [];
  }
};

export const orderColumns = <T extends { key: string }>(
  columns: readonly T[],
  saved: readonly string[],
): T[] => {
  const byKey = new Map(columns.map((column) => [column.key, column]));
  const ordered = saved.flatMap((key) => {
    const column = byKey.get(key);
    return column === undefined ? [] : [column];
  });
  const placed = new Set(ordered.map(({ key }) => key));

  return [...ordered, ...columns.filter(({ key }) => !placed.has(key))];
};

export const moveKey = (keys: readonly string[], from: string, to: string): string[] => {
  const next = keys.filter((key) => key !== from);
  const index = next.indexOf(to);
  if (index < 0 || from === to) return [...keys];
  next.splice(keys.indexOf(from) < keys.indexOf(to) ? index + 1 : index, 0, from);
  return next;
};

const headerAt = (x: number, y: number, table: Element): HTMLTableCellElement | null => {
  const cell = document.elementFromPoint(x, y)?.closest<HTMLTableCellElement>('th[data-col-key]');
  return cell !== null && cell !== undefined && table.contains(cell) ? cell : null;
};

const ColumnGrip = ({
  columnKey,
  label,
  onMove,
  children,
}: {
  columnKey: string;
  label: string;
  onMove: (from: string, to: string) => void;
  children: React.ReactNode;
}) => (
  <span className="col-head" data-col-grip={columnKey}>
    <span className="col-head-label">{children}</span>
    <span
      className="col-grip"
      aria-hidden="true"
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        event.preventDefault();
      }}
      onPointerDown={(event) => {
        const source = event.currentTarget.closest('th');
        const table = source?.closest('table');
        if (source === null || source === undefined || table === null || table === undefined)
          return;
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        const startX = event.clientX;
        const startY = event.clientY;
        let ghost: HTMLElement | null = null;
        let target: HTMLTableCellElement | null = null;

        const mark = (next: HTMLTableCellElement | null): void => {
          target?.classList.remove('col-drop-before', 'col-drop-after');
          target = next !== source ? next : null;
          if (target === null) return;
          target.classList.add(
            source.cellIndex < target.cellIndex ? 'col-drop-after' : 'col-drop-before',
          );
        };
        const move = (moveEvent: PointerEvent): void => {
          if (ghost === null) {
            if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < DRAG_THRESHOLD)
              return;
            table.querySelectorAll<HTMLElement>('[data-col-grip]').forEach((grip) => {
              const cell = grip.closest('th');
              if (cell !== null) cell.dataset.colKey = grip.dataset.colGrip;
            });
            const rect = source.getBoundingClientRect();
            ghost = document.createElement('div');
            ghost.className = 'col-drag-ghost';
            ghost.textContent = source.querySelector('.col-head-label')?.textContent ?? '';
            ghost.style.width = `${String(rect.width)}px`;
            ghost.style.height = `${String(rect.height)}px`;
            document.body.append(ghost);
            source.classList.add('col-dragging');
            document.body.classList.add('col-reordering');
          }
          ghost.style.transform = `translate(${String(moveEvent.clientX - 16)}px, ${String(moveEvent.clientY - 16)}px)`;
          mark(headerAt(moveEvent.clientX, moveEvent.clientY, table));
        };
        const up = (): void => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', up);
          if (ghost === null) return;
          const to = target?.dataset.colKey;
          mark(null);
          ghost.remove();
          source.classList.remove('col-dragging');
          document.body.classList.remove('col-reordering');
          const swallow = (clickEvent: MouseEvent): void => {
            clickEvent.stopPropagation();
            clickEvent.preventDefault();
          };
          window.addEventListener('click', swallow, { capture: true, once: true });
          window.setTimeout(
            () => window.removeEventListener('click', swallow, { capture: true }),
            0,
          );
          if (to !== undefined) onMove(columnKey, to);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      }}
    >
      <Icon name="drag_indicator" size={16} />
    </span>
  </span>
);

export const useColumnOrder = <T,>(storageKey: string, columns: Column<T>[]): Column<T>[] => {
  const [saved, setSaved] = useState<string[]>(() => readOrder(storageKey));
  const ordered = orderColumns(columns, saved);

  const commit = (from: string, to: string): void => {
    const next = moveKey(
      ordered.map(({ key }) => key),
      from,
      to,
    );
    setSaved(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
    }
  };

  return ordered.map((column): Column<T> => ({
    ...column,
    header: (
      <ColumnGrip columnKey={column.key} label={messages.common.columnOrderHandle} onMove={commit}>
        {column.header}
      </ColumnGrip>
    ),
  }));
};
