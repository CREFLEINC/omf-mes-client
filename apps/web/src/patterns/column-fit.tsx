import type { Column } from '@crefle/web-ui';
import { useLayoutEffect, useRef, useState } from 'react';

const FLEX_MIN = 120;
const COLUMN_MIN = 40;

const pxOf = (width: string | undefined): number | null =>
  width?.endsWith('px') === true ? Number.parseFloat(width) : null;

export const useFitColumns = <T,>(
  columns: Column<T>[],
  {
    scrollX = false,
    reserve = 0,
  }: {
    scrollX?: boolean;
    reserve?: number;
  } = {},
) => {
  const ref = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const measure = (): void => setAvailable(element.clientWidth - reserve);
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [reserve]);

  const fixed = columns.map((column) => pxOf(column.width));
  const fixedSum = fixed.reduce<number>((sum, width) => sum + (width ?? 0), 0);
  const flexNeed = fixed.filter((width) => width === null).length * FLEX_MIN;
  const fitted =
    available === null || available <= 0 || fixedSum === 0
      ? 1
      : flexNeed === 0
        ? available / fixedSum
        : fixedSum + flexNeed <= available
          ? 1
          : Math.max(0, (available - flexNeed) / fixedSum);
  const scale = scrollX ? Math.max(1, fitted) : fitted;

  return {
    ref,
    columns:
      scale === 1
        ? columns
        : columns.map((column, index) => {
            const width = fixed[index];
            return width === null || width === undefined
              ? column
              : {
                  ...column,
                  width: `${String(Math.max(COLUMN_MIN, Math.floor(width * scale)))}px`,
                };
          }),
  };
};
