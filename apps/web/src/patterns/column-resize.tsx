import type { Column } from '@crefle/web-ui';
import { useState, type CSSProperties } from 'react';

import { CONTENT_TOTAL_VAR, FIT_SCALE_VAR, fitWidth } from './column-fit';

const COLUMN_MIN = 40;
const COLUMN_MAX = 960;

export type ColumnWidths = Readonly<Record<string, number>>;

const clampWidth = (value: number): number =>
  Math.round(Math.min(COLUMN_MAX, Math.max(COLUMN_MIN, value)));

const pxOf = (width: string | undefined): number | null => {
  if (width === undefined || !width.endsWith('px')) return null;
  const value = Number.parseFloat(width);

  return Number.isFinite(value) ? value : null;
};

const readWidths = (storageKey: string): ColumnWidths => {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '{}');
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};

    return Object.fromEntries(
      Object.entries(raw)
        .filter((entry): entry is [string, number] => Number.isFinite(entry[1]))
        .map(([key, value]) => [key, clampWidth(value)]),
    );
  } catch {
    return {};
  }
};

export interface ColumnLayout {
  widths: Readonly<Record<string, string | undefined>>;
  grow: number;
  floor: number;
  fixed: number;
}

export const layoutColumns = (
  columns: readonly { key: string; width?: string }[],
  overrides: ColumnWidths,
): ColumnLayout => {
  const flexKeys = columns.filter((column) => pxOf(column.width) === null).map(({ key }) => key);
  const free = flexKeys.filter((key) => overrides[key] === undefined);
  const absorbers = new Set(free.length > 0 ? free : flexKeys.slice(0, 1));

  const widths: Record<string, string | undefined> = {};
  let grow = 0;
  let floor = 0;
  let fixed = 0;
  for (const column of columns) {
    const base = pxOf(column.width);
    const override = overrides[column.key];
    if (absorbers.has(column.key)) {
      widths[column.key] = undefined;
      floor += override ?? 0;
      continue;
    }
    const width = override ?? base ?? COLUMN_MIN;
    widths[column.key] = `${String(width)}px`;
    floor += width;
    fixed += width;
    if (base !== null) grow += width - base;
  }

  return { widths, grow, floor, fixed };
};

const ABSORBER_KEEP = 80;

const SIDE_COLUMN_MAX = 480;

const widestOf = (cell: HTMLTableCellElement): number => {
  const table = cell.closest('table');
  const box = table?.parentElement;
  if (!table || !box || box.clientWidth === 0) return Infinity;

  const heads = Array.from(cell.parentElement?.children ?? []);
  let others = 0;
  Array.from(table.querySelectorAll('col')).forEach((col, index) => {
    if (index === cell.cellIndex) return;
    others +=
      col.style.width === '' || col.style.width.endsWith('auto)')
        ? ABSORBER_KEEP
        : (heads[index]?.getBoundingClientRect().width ?? 0);
  });

  return Math.max(box.clientWidth, table.getBoundingClientRect().width) - others;
};

const contentWidthOf = (cell: HTMLTableCellElement): number | null => {
  const table = cell.closest('table');
  if (table === null) return null;
  table.classList.add('col-measuring');
  const width = cell.getBoundingClientRect().width;
  table.classList.remove('col-measuring');
  return Number.isFinite(width) && width > 0 ? Math.ceil(width) : null;
};

const scrollBoxOf = (table: HTMLTableElement | null): HTMLElement | null => {
  for (let box = table?.parentElement ?? null; box !== null; box = box.parentElement) {
    if (box.scrollWidth > box.clientWidth && getComputedStyle(box).overflowX !== 'visible') {
      return box;
    }
  }
  return null;
};

const keepEdgeInView = (cell: HTMLTableCellElement): void => {
  const box = scrollBoxOf(cell.closest('table'));
  if (box === null) return;
  const over = cell.getBoundingClientRect().right + EDGE_MARGIN - box.getBoundingClientRect().right;
  if (over > 0) box.scrollLeft += over;
};

const EDGE_MARGIN = 24;

const contentBoxOf = (cell: HTMLTableCellElement): HTMLElement | null => {
  const box = cell.closest<HTMLElement>('.list-table');
  return box !== null && box.style.getPropertyValue(CONTENT_TOTAL_VAR) !== '' ? box : null;
};

const contentScaleOf = (cell: HTMLTableCellElement): number | null => {
  const box = contentBoxOf(cell);
  if (box === null) return null;
  const scale = Number.parseFloat(box.style.getPropertyValue(FIT_SCALE_VAR));
  return scale > 0 ? scale : 1;
};

const ColumnResizer = ({
  fitContent,
  freeGrow,
  baseWidth,
  onPreview,
  onResize,
  onReset,
}: {
  fitContent: boolean;
  freeGrow: boolean;
  baseWidth: number | null;
  onPreview: (cell: HTMLTableCellElement, width: number) => void;
  onResize: (width: number) => void;
  onReset: () => void;
}) => (
  <span
    className="col-resizer"
    aria-hidden="true"
    onPointerDown={(event) => {
      const cell = event.currentTarget.closest('th');
      if (cell === null || event.button !== 0) return;
      event.preventDefault();
      const startX = event.clientX;
      const drawn = cell.getBoundingClientRect().width;
      const contentScale = contentScaleOf(cell);
      const startWidth =
        baseWidth === null ? drawn : contentScale === null ? baseWidth : drawn / contentScale;
      const ratio = drawn > 0 ? startWidth / drawn : 1;
      const limit = fitContent ? contentWidthOf(cell) : null;
      const split = cell.closest('.po-board-split');
      const isSide =
        split !== null &&
        (split.classList.contains('is-side') ||
          (split.classList.contains('inspection-split') &&
            !split.classList.contains('is-stacked')));
      const widest =
        split === null || split.classList.contains('erp-data-list-only-split')
          ? Infinity
          : isSide || freeGrow
            ? Math.max(SIDE_COLUMN_MAX, drawn)
            : Math.max(widestOf(cell), drawn);
      const max = Math.max(drawn, Math.min(limit ?? Infinity, widest)) * ratio;
      let last: number | null = null;
      let frame = 0;
      const move = (moveEvent: PointerEvent): void => {
        last = Math.min(max, startWidth + (moveEvent.clientX - startX) * ratio);
        onPreview(cell, last);
        if (frame !== 0) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          keepEdgeInView(cell);
        });
      };
      const up = (): void => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        document.body.classList.remove('po-board-resizing');
        if (last !== null) onResize(last);
      };
      document.body.classList.add('po-board-resizing');
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    }}
    onDoubleClick={onReset}
    onClick={(event) => {
      event.stopPropagation();
    }}
  />
);

export const useColumnWidths = <T,>(
  storageKey: string,
  columns: Column<T>[],
  {
    fitContent = false,
    freeGrow = false,
  }: {
    fitContent?: boolean;
    freeGrow?: boolean;
  } = {},
) => {
  const [overrides, setOverrides] = useState<ColumnWidths>(() => readWidths(storageKey));

  const commit = (next: ColumnWidths): void => {
    setOverrides(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
  };

  const layout = layoutColumns(columns, overrides);

  const preview = (key: string, cell: HTMLTableCellElement, width: number): void => {
    const next = layoutColumns(columns, { ...overrides, [key]: clampWidth(width) });
    const table = cell.closest('table');
    const cols = table?.querySelector(':scope > colgroup')?.children;
    if (table === null || cols === undefined) return;
    const offset = cols.length - columns.length;
    const contentBox = contentBoxOf(cell);
    if (contentBox !== null) {
      const drawn = cell.getBoundingClientRect().width / (contentScaleOf(cell) ?? 1);
      const total = Number.parseFloat(contentBox.style.getPropertyValue(CONTENT_TOTAL_VAR));
      contentBox.style.setProperty(
        CONTENT_TOTAL_VAR,
        `${String(total + clampWidth(width) - drawn)}px`,
      );
    }
    const fitted = Array.from(cols).some(
      (col) => col instanceof HTMLElement && col.style.width.includes(FIT_SCALE_VAR),
    );
    columns.forEach((column, index) => {
      const col = cols[offset + index];
      if (!(col instanceof HTMLElement)) return;
      const width = next.widths[column.key];
      if (contentBox !== null && column.key !== key) return;
      const px = pxOf(width);
      col.style.width = fitted && px !== null ? fitWidth(px) : (width ?? '');
    });
    for (let box = table.parentElement; box !== null; box = box.parentElement) {
      if (box.style.getPropertyValue('--col-grow') === '') continue;
      box.style.setProperty('--col-grow', `${String(next.grow)}px`);
      box.style.setProperty('--col-floor', `${String(next.floor)}px`);
      box.style.setProperty('--col-fixed', `${String(next.fixed)}px`);
      break;
    }
  };

  return {
    overrides,
    columns: columns.map((column): Column<T> => ({
      ...column,
      width: layout.widths[column.key],
      header: (
        <>
          {column.header}
          <ColumnResizer
            fitContent={fitContent}
            freeGrow={freeGrow}
            baseWidth={pxOf(layout.widths[column.key])}
            onPreview={(cell, value) => {
              preview(column.key, cell, value);
            }}
            onResize={(value) => {
              commit({ ...overrides, [column.key]: clampWidth(value) });
            }}
            onReset={() => {
              commit(
                Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== column.key)),
              );
            }}
          />
        </>
      ),
    })),
    style: {
      '--col-grow': `${String(layout.grow)}px`,
      '--col-floor': `${String(layout.floor)}px`,
      '--col-fixed': `${String(layout.fixed)}px`,
    } as CSSProperties,
  };
};
