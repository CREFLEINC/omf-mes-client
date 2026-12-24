import type { Column } from '@crefle/web-ui';
import { useCallback, useLayoutEffect, useRef } from 'react';

export const FLEX_MIN = 120;
const COLUMN_MIN = 40;

export const FIT_SCALE_VAR = '--col-fit';
export const CONTENT_TOTAL_VAR = '--list-table-content';

export const contentVar = (index: number): string => `--col-w-${String(index)}`;

export const pxOf = (width: string | undefined): number | null =>
  width?.endsWith('px') === true ? Number.parseFloat(width) : null;

export const fitWidth = (px: number): string =>
  `max(${String(COLUMN_MIN)}px, calc(${String(px)}px * var(${FIT_SCALE_VAR}, 1)))`;

const contentWidth = (index: number, fallback: string | undefined): string =>
  fallback === undefined
    ? `var(${contentVar(index)}, auto)`
    : `max(${String(COLUMN_MIN)}px, calc(var(${contentVar(index)}, ${fallback}) * var(${FIT_SCALE_VAR}, 1)))`;

export const fitScale = (
  fixed: readonly (number | null)[],
  available: number,
  scrollX: boolean,
): number => {
  const fixedSum = fixed.reduce<number>((sum, width) => sum + (width ?? 0), 0);
  const flexNeed = fixed.filter((width) => width === null).length * FLEX_MIN;
  const fitted =
    available <= 0 || fixedSum === 0
      ? 1
      : flexNeed === 0
        ? available / fixedSum
        : fixedSum + flexNeed <= available
          ? 1
          : Math.max(0, (available - flexNeed) / fixedSum);

  return scrollX ? Math.max(1, fitted) : fitted;
};

interface FitInput {
  fixed: (number | null)[];
  reserve: number;
  scrollX: boolean;
}

const keyOf = ({ fixed, reserve, scrollX }: FitInput): string =>
  `${fixed.map((width) => width ?? '').join(',')}|${String(reserve)}|${String(scrollX)}`;

export const useFitColumns = <T,>(
  columns: Column<T>[],
  {
    scrollX = false,
    reserve = 0,
    content,
  }: {
    scrollX?: boolean;
    reserve?: number;
    content?: (element: HTMLDivElement, width: number) => boolean;
  } = {},
) => {
  const fixed = columns.map((column) => pxOf(column.width));
  const input = useRef<FitInput>({ fixed, reserve, scrollX });
  const box = useRef<HTMLDivElement | null>(null);
  const width = useRef<number | null>(null);
  const applied = useRef<string | null>(null);
  const appliedKey = useRef<string | null>(null);
  const observer = useRef<ResizeObserver | null>(null);

  const apply = useCallback((): void => {
    const element = box.current;
    if (element === null) return;
    if (width.current === null) width.current = element.clientWidth;
    if (content?.(element, width.current) === true) {
      applied.current = null;
      return;
    }
    const { fixed: widths, reserve: kept, scrollX: grows } = input.current;
    const scale = String(fitScale(widths, width.current - kept, grows));
    if (applied.current === scale) return;
    applied.current = scale;
    element.style.setProperty(FIT_SCALE_VAR, scale);
  }, [content]);

  useLayoutEffect(() => {
    input.current = { fixed, reserve, scrollX };
    const key = keyOf(input.current);
    if (content === undefined && appliedKey.current === key) return;
    appliedKey.current = key;
    apply();
  });

  const ref = useCallback(
    (element: HTMLDivElement | null): void => {
      observer.current?.disconnect();
      observer.current = null;
      box.current = element;
      width.current = null;
      applied.current = null;
      if (element === null) return;
      apply();
      if (typeof ResizeObserver === 'undefined') return;
      observer.current = new ResizeObserver(() => {
        width.current = element.clientWidth;
        apply();
      });
      observer.current.observe(element);
    },
    [apply],
  );

  return {
    ref,
    flexFloor: fixed.filter((px) => px === null).length * FLEX_MIN + reserve,
    columns: columns.map((column, index): Column<T> => {
      const px = fixed[index];
      if (content !== undefined) {
        const fallback = px === null || px === undefined ? undefined : `${String(px)}px`;
        return { ...column, width: contentWidth(index, fallback) };
      }
      return px === null || px === undefined ? column : { ...column, width: fitWidth(px) };
    }),
  };
};
