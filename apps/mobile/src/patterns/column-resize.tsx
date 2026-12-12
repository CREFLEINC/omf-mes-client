import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
} from 'react';

import { readLocal, writeLocal } from './local-store';
import './column-resize.css';

export const MIN_COLUMN_WIDTH = 40;

const KEY_STEP = 8;

export const moveColumnBorder = (
  left: number,
  right: number,
  delta: number,
  min = MIN_COLUMN_WIDTH,
): [number, number] => {
  const shift = Math.min(Math.max(delta, min - left), right - min);

  return [left + shift, right - shift];
};

type Widths = Record<number, number>;

const parseWidths = (raw: string | null): Widths | null => {
  if (raw === null) return null;

  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;

    const widths: Widths = {};
    for (const [key, width] of Object.entries(value)) {
      if (typeof width === 'number' && Number.isFinite(width) && width > 0) {
        widths[Number(key)] = width;
      }
    }

    return widths;
  } catch {
    return null;
  }
};

const measure = (cell: Element) => {
  const style = getComputedStyle(cell);
  const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);

  return { box: cell.getBoundingClientRect().width, padding };
};

interface Drag {
  pointerId: number;
  startX: number;
  index: number;
  left: { box: number; padding: number };
  right: { box: number; padding: number };
}

export interface ColumnResize {
  styleOf: (index: number) => CSSProperties | undefined;
  handle: (index: number, label: string) => ReactElement;
}

export const useColumnResize = (storageKey: string, flex: number): ColumnResize => {
  const [widths, setWidths] = useState<Widths>({});
  const latest = useRef<Widths>({});
  const touched = useRef(false);
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    void readLocal(storageKey)
      .then((raw) => {
        const saved = parseWidths(raw);
        if (cancelled || saved === null || touched.current) return;
        latest.current = saved;
        setWidths(saved);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [storageKey]);

  const apply = useCallback(
    (from: Drag, delta: number) => {
      const [left, right] = moveColumnBorder(from.left.box, from.right.box, delta);
      const next = { ...latest.current };
      if (from.index !== flex) next[from.index] = left - from.left.padding;
      if (from.index + 1 !== flex) next[from.index + 1] = right - from.right.padding;
      touched.current = true;
      latest.current = next;
      setWidths(next);
    },
    [flex],
  );

  const save = useCallback(() => {
    void writeLocal(storageKey, JSON.stringify(latest.current)).catch(() => undefined);
  }, [storageKey]);

  const start = (grip: Element, index: number, pointerId: number, startX: number) => {
    const cell = grip.closest('th');
    const next = cell?.nextElementSibling;
    if (cell === null || next === null || next === undefined) return null;

    return { pointerId, startX, index, left: measure(cell), right: measure(next) };
  };

  const styleOf = (index: number): CSSProperties | undefined => {
    const width = widths[index];

    return index === flex || width === undefined ? undefined : { width: `${String(width)}px` };
  };

  const handle = (index: number, label: string) => (
    <span
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      tabIndex={0}
      className="column-resize"
      data-dragging={dragging === index ? '' : undefined}
      onPointerDown={(event: PointerEvent<HTMLSpanElement>) => {
        const from = start(event.currentTarget, index, event.pointerId, event.clientX);
        if (from === null) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = from;
        setDragging(index);
      }}
      onPointerMove={(event: PointerEvent<HTMLSpanElement>) => {
        const from = drag.current;
        if (from === null || from.pointerId !== event.pointerId) return;
        apply(from, event.clientX - from.startX);
      }}
      onPointerUp={() => {
        if (drag.current === null) return;
        drag.current = null;
        setDragging(null);
        save();
      }}
      onPointerCancel={() => {
        drag.current = null;
        setDragging(null);
        save();
      }}
      onKeyDown={(event: KeyboardEvent<HTMLSpanElement>) => {
        const step =
          event.key === 'ArrowLeft' ? -KEY_STEP : event.key === 'ArrowRight' ? KEY_STEP : 0;
        if (step === 0) return;
        const from = start(event.currentTarget, index, -1, 0);
        if (from === null) return;
        event.preventDefault();
        apply(from, step);
        save();
      }}
    />
  );

  return { styleOf, handle };
};
