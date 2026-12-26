import { useLayoutEffect, useRef, type PointerEvent, type RefObject } from 'react';

import {
  clampWidth,
  gridWidths,
  holdOthers,
  NO_SAVED,
  parseSaved,
  releaseColumn,
  type ColumnNeed,
  type SavedWidths,
} from './grid-widths';

const CELL_EXTRA = 19;
const HEAD_BUTTON_EXTRA = 8;
const HEAD_SORT_EXTRA = 26;
const CONTENT_MAX = 480;
const CACHE_MAX = 20_000;
const CONTROLS = 'input, select, button';

interface SizedColumn {
  key: string;
  width?: number;
  cutTo?: number;
}

const textWidths = new Map<string, number>();
const fonts = new Map<string, string>();
let context: CanvasRenderingContext2D | null | undefined;

const fontOf = (element: Element): string => {
  const kind = `${element.tagName}.${element.className}`;
  const known = fonts.get(kind);
  if (known !== undefined) return known;
  const { fontWeight, fontSize, fontFamily } = getComputedStyle(element);
  const font = `${fontWeight} ${fontSize} ${fontFamily}`;
  fonts.set(kind, font);

  return font;
};

const textWidth = (raw: string, font: string): number => {
  const text = raw.trim().replace(/\d/g, '0');
  if (text === '') return 0;
  const id = `${font}|${text}`;
  const known = textWidths.get(id);
  if (known !== undefined) return known;
  context ??= document.createElement('canvas').getContext('2d');
  if (context === null) return 0;
  if (textWidths.size >= CACHE_MAX) textWidths.clear();
  context.font = font;
  const { width } = context.measureText(text);
  textWidths.set(id, width);

  return width;
};

const cellWidth = (cell: Element): number => {
  const width = textWidth(cell.textContent, fontOf(cell.firstElementChild ?? cell));

  return width === 0 ? 0 : Math.min(CONTENT_MAX, width + CELL_EXTRA);
};

const headNeeds = (table: HTMLTableElement, columns: readonly SizedColumn[]): ColumnNeed[] =>
  columns.map(({ key, width, cutTo }, index) => {
    const head = table.tHead?.rows[0]?.cells[index];
    const button = head?.querySelector('button') ?? null;

    return {
      key,
      base: width,
      content:
        head === undefined
          ? 0
          : textWidth(head.textContent, fontOf(button ?? head)) +
            CELL_EXTRA +
            (button === null
              ? 0
              : button.classList.contains('psi-sort')
                ? HEAD_SORT_EXTRA
                : HEAD_BUTTON_EXTRA),
      isControl: false,
      cutTo,
    };
  });

const addRow = (needs: ColumnNeed[], row: HTMLTableRowElement): void => {
  needs.forEach((need, index) => {
    const cell = row.cells[index];
    if (cell === undefined) return;
    if (cell.firstElementChild !== null && cell.querySelector(CONTROLS) !== null) {
      need.isControl = true;
      return;
    }
    need.content = Math.max(need.content, cellWidth(cell));
  });
};

const isRow = (node: Node): node is HTMLTableRowElement => node instanceof HTMLTableRowElement;

export const useGridWidths = (
  storageKey: string,
  columns: readonly SizedColumn[],
  boxRef: RefObject<HTMLDivElement | null>,
) => {
  const input = useRef(columns);
  const saved = useRef<SavedWidths | null>(null);
  const needs = useRef<ColumnNeed[]>([]);
  const drawn = useRef<number[]>([]);
  const shape = columns
    .map(({ key, width, cutTo }) => [key, width ?? '', cutTo ?? ''].join(':'))
    .join('|');

  const readSaved = (): SavedWidths => {
    if (saved.current !== null) return saved.current;
    try {
      saved.current = parseSaved(window.localStorage.getItem(storageKey));
    } catch {
      saved.current = NO_SAVED;
    }

    return saved.current;
  };

  const draw = (next: SavedWidths): void => {
    const box = boxRef.current;
    const table = box?.querySelector('table');
    if (box === null || table == null || needs.current.length === 0) return;
    const widths = gridWidths(needs.current, next, box.clientWidth);
    const cols = table.querySelectorAll('col');
    widths.forEach((width, index) => {
      const col = cols[index];
      if (col !== undefined) col.style.width = `${String(width)}px`;
    });
    table.style.width = `${String(widths.reduce((total, width) => total + width, 0))}px`;
    drawn.current = widths;
  };

  const commit = (next: SavedWidths): void => {
    saved.current = next;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
    draw(next);
  };

  useLayoutEffect(() => {
    input.current = columns;
  });

  useLayoutEffect(() => {
    const box = boxRef.current;
    const table = box?.querySelector('table');
    if (box === null || table == null) return;
    let isWhole = true;
    const changed = new Set<HTMLTableRowElement>();
    let frame = 0;

    const fit = (): void => {
      if (box.clientWidth === 0) return;
      if (isWhole) needs.current = headNeeds(table, input.current);
      const rows = isWhole ? (table.tBodies[0]?.rows ?? []) : changed;
      for (const row of rows) addRow(needs.current, row);
      isWhole = false;
      changed.clear();
      draw(readSaved());
    };
    const later = (): void => {
      if (frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        fit();
      });
    };

    const contents = new MutationObserver((records) => {
      for (const { target, addedNodes, removedNodes } of records) {
        const element = target instanceof Element ? target : target.parentElement;
        const row = element?.closest('tr') ?? null;
        if (row !== null && row.closest('thead') === null) changed.add(row);
        else if (row !== null || Array.from(removedNodes).some(isRow)) isWhole = true;
        else for (const node of addedNodes) if (isRow(node)) changed.add(node);
      }
      later();
    });
    contents.observe(table, { childList: true, characterData: true, subtree: true });

    const size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(later);
    size?.observe(box);

    const measureAgain = (): void => {
      textWidths.clear();
      isWhole = true;
      later();
    };
    document.fonts?.addEventListener?.('loadingdone', measureAgain);
    fit();

    return () => {
      cancelAnimationFrame(frame);
      contents.disconnect();
      size?.disconnect();
      document.fonts?.removeEventListener?.('loadingdone', measureAgain);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape, storageKey]);

  return {
    startResize: (key: string, event: PointerEvent<HTMLElement>): void => {
      const index = needs.current.findIndex((need) => need.key === key);
      const from = drawn.current[index];
      const cell = event.currentTarget.closest('th');
      if (event.button !== 0 || from === undefined || cell === null) return;
      event.preventDefault();
      const grip = event.currentTarget;
      const startX = event.clientX;
      const scale = cell.getBoundingClientRect().width / from || 1;
      const start = holdOthers(needs.current, readSaved(), drawn.current);
      let next: SavedWidths | null = null;

      const move = (moved: globalThis.PointerEvent): void => {
        const width = clampWidth(from + (moved.clientX - startX) / scale);
        if (next === null && width === from) return;
        next = { ...start, dragged: { ...start.dragged, [key]: width } };
        draw(next);
      };
      const end = (): void => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
        grip.classList.remove('is-dragging');
        document.body.classList.remove('psi-resizing');
        if (next !== null) commit(next);
      };

      grip.classList.add('is-dragging');
      document.body.classList.add('psi-resizing');
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    },
    resetColumn: (key: string): void => {
      commit(releaseColumn(readSaved(), key));
    },
  };
};
