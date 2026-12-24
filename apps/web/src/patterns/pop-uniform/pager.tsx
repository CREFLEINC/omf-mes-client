import { messages } from '@omf-mes/i18n';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

const t = messages.popUniform.pager;

export const PuPager = ({
  total,
  page,
  pages,
  onPage,
  label,
  showTotal = true,
}: {
  total: number | null;
  page: number;
  pages: number;
  onPage: (page: number) => void;
  label: string;
  showTotal?: boolean;
}) => {
  if (total !== null && total <= 0) return null;
  if (total === null && pages <= 1) return null;
  const one = pages <= 1;

  return (
    <nav className="pu-pager" aria-label={label}>
      {showTotal && total !== null && <span className="pu-pager-info">{t.total(total)}</span>}
      {!one && (
        <>
          <button
            type="button"
            className="pu-btn sm"
            aria-label={t.prev}
            disabled={page <= 1}
            onClick={() => {
              onPage(page - 1);
            }}
          >
            ‹
          </button>
          <span className="pu-pager-pg">{t.position(page, pages)}</span>
          <button
            type="button"
            className="pu-btn sm"
            aria-label={t.next}
            disabled={page >= pages}
            onClick={() => {
              onPage(page + 1);
            }}
          >
            ›
          </button>
        </>
      )}
    </nav>
  );
};

const useFitMeasure = (
  ref: RefObject<HTMLElement | null>,
  fallback: number,
  fitsOf: (box: HTMLElement) => number | null,
  resetKey: string | undefined,
): number => {
  const [count, setCount] = useState(fallback);
  const guard = useRef<{
    viewport: string;
    ceiling: number | null;
    seen: Set<number>;
  }>({ viewport: '', ceiling: null, seen: new Set() });
  const fitsRef = useRef(fitsOf);
  fitsRef.current = fitsOf;
  const resetKeyRef = useRef(resetKey);
  resetKeyRef.current = resetKey;

  const measure = useCallback(() => {
    const box = ref.current;
    if (box === null) return;
    if (box.clientHeight <= 0) return;
    const viewport = `${String(window.innerWidth)}x${String(window.innerHeight)}|${resetKeyRef.current ?? ''}`;
    if (viewport !== guard.current.viewport) {
      guard.current = { viewport, ceiling: null, seen: new Set() };
    }
    const fits = fitsRef.current(box);
    if (fits === null) return;
    setCount((prev) => {
      const { ceiling, seen } = guard.current;
      const next = ceiling === null ? fits : Math.min(fits, ceiling);
      if (next < prev && seen.has(next)) guard.current.ceiling = next;
      seen.add(prev);
      seen.add(next);

      return prev === next ? prev : next;
    });
  }, [ref]);

  const observed = useRef<{ element: HTMLElement; observer: ResizeObserver } | null>(null);

  useLayoutEffect(() => {
    const box = ref.current;
    if (observed.current?.element !== box) {
      observed.current?.observer.disconnect();
      observed.current = null;
      if (box !== null && typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(() => {
          measure();
        });
        observer.observe(box);
        observed.current = { element: box, observer };
      }
    }
    measure();
  });

  useEffect(
    () => () => {
      observed.current?.observer.disconnect();
      observed.current = null;
    },
    [],
  );

  return count;
};

export const useFitCount = (
  ref: RefObject<HTMLElement | null>,
  {
    fallback = 5,
    min = 1,
    max = 50,
    resetKey,
  }: {
    fallback?: number;
    min?: number;
    max?: number;
    resetKey?: string;
  } = {},
): number =>
  useFitMeasure(
    ref,
    fallback,
    (box) => {
      const rows = Array.from(box.children).filter(
        (child): child is HTMLElement => child instanceof HTMLElement && child.offsetHeight > 0,
      );
      if (rows.length === 0) return null;
      const style = getComputedStyle(box);
      const gap = Number.parseFloat(style.rowGap) || 0;
      const rowHeight = Math.max(...rows.map((row) => row.offsetHeight));
      if (rowHeight <= 0) return null;
      const fits = Math.floor((box.clientHeight + gap) / (rowHeight + gap));

      return Math.min(max, Math.max(min, fits));
    },
    resetKey,
  );

export const useFitGridCount = (
  ref: RefObject<HTMLElement | null>,
  {
    fallback = 6,
    min = 1,
    max = 60,
    resetKey,
  }: {
    fallback?: number;
    min?: number;
    max?: number;
    resetKey?: string;
  } = {},
): number =>
  useFitMeasure(
    ref,
    fallback,
    (box) => {
      const cells = Array.from(box.children).filter(
        (child): child is HTMLElement => child instanceof HTMLElement && child.offsetHeight > 0,
      );
      if (cells.length === 0) return null;
      const style = getComputedStyle(box);
      const columns = Math.max(1, style.gridTemplateColumns.split(' ').filter(Boolean).length);
      const gap = Number.parseFloat(style.rowGap) || 0;
      const cellHeight = Math.max(...cells.map((cell) => cell.offsetHeight));
      if (cellHeight <= 0) return null;
      const rows = Math.floor((box.clientHeight + gap) / (cellHeight + gap));

      return Math.min(max, Math.max(min, rows * columns));
    },
    resetKey,
  );

export const useFitTableRows = (
  ref: RefObject<HTMLElement | null>,
  {
    fallback = 5,
    min = 1,
    max = 50,
    resetKey,
  }: {
    fallback?: number;
    min?: number;
    max?: number;
    resetKey?: string;
  } = {},
): number =>
  useFitMeasure(
    ref,
    fallback,
    (box) => {
      const head = box.querySelector('thead');
      const heights = Array.from(box.querySelectorAll('tbody > tr'))
        .filter((row): row is HTMLElement => row instanceof HTMLElement && row.offsetHeight > 0)
        .map((row) => row.offsetHeight);
      if (heights.length === 0) return null;
      const headHeight = head instanceof HTMLElement ? head.offsetHeight : 0;
      const room = box.clientHeight - headHeight - 2;
      let used = 0;
      let fits = 0;
      for (const height of heights) {
        if (used + height > room) break;
        used += height;
        fits += 1;
      }
      if (fits === heights.length) fits += Math.floor((room - used) / Math.min(...heights));

      return Math.min(max, Math.max(min, fits));
    },
    resetKey,
  );

export interface PuPage<T> {
  items: T[];
  page: number;
  pages: number;
  total: number;
}

export const pageOf = <T,>(list: readonly T[], page: number, size: number): PuPage<T> => {
  const per = Math.max(1, size);
  const pages = Math.max(1, Math.ceil(list.length / per));
  const current = Math.min(Math.max(1, page), pages);
  return {
    items: list.slice((current - 1) * per, current * per),
    page: current,
    pages,
    total: list.length,
  };
};

export const useClientPage = <T,>(
  list: readonly T[],
  size: number,
): PuPage<T> & { setPage: (page: number) => void; showIndex: (index: number) => void } => {
  const [first, setFirst] = useState(0);
  const per = Math.max(1, size);
  const page = Math.floor(first / per) + 1;
  const result = pageOf(list, page, per);
  const setPage = useCallback(
    (next: number) => {
      setFirst((Math.max(1, next) - 1) * per);
    },
    [per],
  );
  const showIndex = useCallback((index: number) => {
    setFirst(Math.max(0, index));
  }, []);
  return { ...result, setPage, showIndex };
};

export type PuFitRef = (element: HTMLElement | null) => void;

const fitRows = (box: HTMLElement, table: boolean): HTMLElement[] =>
  Array.from(table ? box.querySelectorAll('tbody > tr') : box.children).filter(
    (row): row is HTMLElement => row instanceof HTMLElement,
  );

export const useFitPages = <T,>(
  list: readonly T[],
  {
    table = false,
    resetKey,
    enabled = true,
  }: { table?: boolean; resetKey?: unknown; enabled?: boolean } = {},
): {
  fitRef: PuFitRef;
  items: T[];
  page: number;
  pages: number;
  total: number;
  setPage: (page: number) => void;
} => {
  const ref = useRef<HTMLElement | null>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const [height, setHeight] = useState(0);
  const fitRef = useCallback<PuFitRef>((element) => {
    observer.current?.disconnect();
    observer.current = null;
    ref.current = element;
    if (element === null || typeof ResizeObserver === 'undefined') return;
    const next = new ResizeObserver(() => setHeight(element.clientHeight));
    next.observe(element);
    observer.current = next;
  }, []);
  const [starts, setStarts] = useState<number[] | null>(null);
  const [page, setPage] = useState(1);
  const retries = useRef(0);
  const shownStart = useRef(0);
  const anchor = useRef(0);
  const lastResetKey = useRef(resetKey);
  useLayoutEffect(() => {
    retries.current = 0;
    anchor.current = Object.is(lastResetKey.current, resetKey) ? shownStart.current : 0;
    lastResetKey.current = resetKey;
    setStarts(null);
  }, [resetKey, list.length, height, enabled]);
  useEffect(() => {
    setPage(1);
  }, [resetKey]);

  useLayoutEffect(() => {
    const box = ref.current;
    if (box === null || !enabled) return;
    const rows = fitRows(box, table);
    const first = rows[0];
    if (first === undefined) return;
    const boxRect = box.getBoundingClientRect();
    const edge = table ? 2 : 0;
    const zoom = box.offsetWidth > 0 ? boxRect.width / box.offsetWidth : 1;
    const minHeight = `${Math.ceil((first.getBoundingClientRect().bottom - boxRect.top) / zoom) + edge}px`;
    if (box.style.minHeight !== minHeight) box.style.minHeight = minHeight;
    if (starts !== null) {
      if (box.scrollHeight > box.clientHeight + 1 && retries.current < 2) {
        retries.current += 1;
        anchor.current = shownStart.current;
        setStarts(null);
      }
      return;
    }
    if (box.clientHeight <= 0) {
      setStarts([0]);
      return;
    }
    const room = boxRect.bottom - edge - first.getBoundingClientRect().top;
    const next = [0];
    let top = first.getBoundingClientRect().top;
    rows.forEach((row, index) => {
      const rect = row.getBoundingClientRect();
      if (index > (next.at(-1) ?? 0) && rect.bottom - top > room) {
        next.push(index);
        top = rect.top;
      }
    });
    setStarts(next);
    const focused = rows.findIndex((row) => row.contains(document.activeElement));
    const target = focused >= 0 ? focused : anchor.current;
    setPage(next.filter((start) => start <= target).length || 1);
  });

  const pages = enabled ? (starts?.length ?? 1) : 1;
  const current = Math.min(page, pages);
  if (starts !== null) shownStart.current = starts[current - 1] ?? 0;
  const items =
    !enabled || starts === null
      ? list.slice()
      : list.slice(starts[current - 1] ?? 0, starts[current] ?? list.length);
  return { fitRef, items, page: current, pages, total: list.length, setPage };
};
