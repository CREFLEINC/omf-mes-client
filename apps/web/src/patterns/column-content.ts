import type { Column } from '@crefle/web-ui';
import { useCallback, useLayoutEffect, useRef } from 'react';

import {
  CONTENT_TOTAL_VAR,
  FIT_SCALE_VAR,
  FLEX_MIN,
  contentVar,
  fitScale,
  pxOf,
} from './column-fit';

const SAMPLE_ROWS = 200;
const CELL_PADDING = 24;
const HEAD_EXTRA = 46;
const TEXT_SLACK = 4;
const ELEMENT_GAP = 6;
const ELEMENT_GAP_MAX = 5;
const PHRASE_MAX = 320;
const CODE_MAX = 480;
const CACHE_MAX = 20_000;
const CONTROLS = 'input, select, textarea, button:not(.row-pick)';

export interface ColumnNeed {
  base: number | null;
  override: number | undefined;
  content: number;
  head: number;
  keep: boolean;
}

export const contentWidths = (needs: readonly ColumnNeed[], available: number): number[] => {
  const wanted = needs.map(({ base, override, content }) =>
    override !== undefined ? override : Math.max(base ?? FLEX_MIN, content),
  );
  const over = wanted.reduce((sum, width) => sum + width, 0) - available;
  if (available <= 0 || over <= 0) return wanted;

  const spare = needs.map(({ base, override, content, head, keep }, index) =>
    base === null || override !== undefined || keep
      ? 0
      : Math.max(0, (wanted[index] ?? 0) - Math.max(content, head)),
  );
  const spareSum = spare.reduce((sum, width) => sum + width, 0);
  if (spareSum === 0) return wanted;
  const share = Math.min(1, over / spareSum);

  return wanted.map((width, index) => Math.ceil(width - (spare[index] ?? 0) * share));
};

export const contentVars = (
  needs: readonly ColumnNeed[],
  available: number,
  reserve: number,
): Map<string, string> => {
  const vars = new Map<string, string>();
  if (needs.length === 0) return vars;
  const widths = contentWidths(needs, available);
  const total = widths.reduce((sum, width) => sum + width, 0);
  const flex = needs.flatMap(({ base }, index) => (base === null ? [index] : []));
  const absorber = flex.reduce<number | null>(
    (best, index) => (best === null || (widths[index] ?? 0) > (widths[best] ?? 0) ? index : best),
    null,
  );
  const share = flex.length === 0 ? 0 : Math.floor(Math.max(0, available - total) / flex.length);

  widths.forEach((width, index) => {
    if (index === absorber) return;
    vars.set(contentVar(index), `${String(needs[index]?.base === null ? width + share : width)}px`);
  });
  vars.set(CONTENT_TOTAL_VAR, `${String(total + reserve)}px`);
  vars.set(FIT_SCALE_VAR, String(absorber === null ? fitScale(widths, available, true) : 1));
  return vars;
};

let context: CanvasRenderingContext2D | null | undefined;
const textWidths = new Map<string, number>();

const contextFor = (cell: Element): CanvasRenderingContext2D | null => {
  if (context !== undefined) return context;
  context = document.createElement('canvas').getContext('2d');
  if (context !== null) context.font = getComputedStyle(cell).font;
  return context;
};

const textWidth = (text: string, measure: CanvasRenderingContext2D): number => {
  const known = textWidths.get(text);
  if (known !== undefined) return known;
  if (textWidths.size >= CACHE_MAX) textWidths.clear();
  const width = measure.measureText(text).width;
  textWidths.set(text, width);
  return width;
};

const cellNeed = (cell: Element, measure: CanvasRenderingContext2D): number => {
  const rule = cell.querySelector<HTMLElement>('[data-width-skip], [data-width-cap]');
  if (rule?.dataset.widthSkip !== undefined) return 0;
  const text = cell.textContent.trim();
  if (text === '') return 0;
  const inner = cell.getElementsByTagName('*').length;
  const gaps = Math.min(ELEMENT_GAP_MAX, Math.max(0, inner - 1)) * ELEMENT_GAP;
  const width = Math.ceil(textWidth(text, measure) + CELL_PADDING + TEXT_SLACK + gaps);
  return Math.min(
    width,
    Number(rule?.dataset.widthCap ?? Infinity),
    /\s/.test(text) ? PHRASE_MAX : CODE_MAX,
  );
};

const measureNeeds = <T>(
  element: HTMLElement,
  columns: readonly Column<T>[],
  overrides: Readonly<Record<string, number>>,
): ColumnNeed[] => {
  const table = element.querySelector('table');
  const head = table?.tHead?.rows[0];
  const body = table?.tBodies[0];
  const sample = body?.rows[0]?.cells[0];
  if (!head || !body || !sample) return [];
  const canvas = contextFor(sample);
  if (canvas === null) return [];

  const offset = head.cells.length - columns.length;
  const needs = columns.map((column, index): ColumnNeed => {
    const label = head.cells[offset + index]?.querySelector('.col-head-label')?.textContent ?? '';
    return {
      base: pxOf(column.width),
      override: overrides[column.key],
      content: 0,
      head: Math.ceil(textWidth(label, canvas) + HEAD_EXTRA),
      keep: false,
    };
  });
  const count = Math.min(body.rows.length, SAMPLE_ROWS);
  let measured = false;
  for (let at = 0; at < count; at += 1) {
    const cells = body.rows[at]?.cells;
    if (cells === undefined || cells.length !== head.cells.length) continue;
    measured = true;
    needs.forEach((need, index) => {
      const cell = cells[offset + index];
      if (cell === undefined || need.override !== undefined) return;
      need.content = Math.max(need.content, cellNeed(cell, canvas));
      if (!need.keep && cell.querySelector(CONTROLS) !== null) need.keep = true;
    });
  }
  return measured ? needs : [];
};

export const useContentWidths = <T>(
  columns: readonly Column<T>[],
  overrides: Readonly<Record<string, number>>,
  reserve: number,
) => {
  const input = useRef({ columns, overrides, reserve });
  const needs = useRef<ColumnNeed[] | null>(null);
  const applied = useRef<string[]>([]);

  useLayoutEffect(() => {
    input.current = { columns, overrides, reserve };
    needs.current = null;
  });

  const observer = useRef<MutationObserver | null>(null);
  const frame = useRef(0);
  const watched = useRef<HTMLElement | null>(null);

  const apply = useCallback((element: HTMLDivElement, width: number): boolean => {
    if (width === 0) return false;
    const { columns: current, overrides: saved, reserve: kept } = input.current;
    needs.current ??= measureNeeds(element, current, saved);
    const vars = contentVars(needs.current, width - kept, kept);
    for (const [name, value] of vars) {
      if (element.style.getPropertyValue(name) !== value) element.style.setProperty(name, value);
    }
    for (const name of applied.current) {
      if (!vars.has(name)) element.style.removeProperty(name);
    }
    applied.current = [...vars.keys()];
    return vars.size > 0;
  }, []);

  useLayoutEffect(
    () => () => {
      observer.current?.disconnect();
      watched.current = null;
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    },
    [],
  );

  return useCallback(
    (element: HTMLDivElement, width: number): boolean => {
      if (watched.current !== element) {
        observer.current?.disconnect();
        watched.current = element;
        observer.current = new MutationObserver(() => {
          if (frame.current !== 0) return;
          frame.current = requestAnimationFrame(() => {
            frame.current = 0;
            needs.current = null;
            apply(element, element.clientWidth);
          });
        });
        observer.current.observe(element, { childList: true, characterData: true, subtree: true });
      }
      return apply(element, width);
    },
    [apply],
  );
};
