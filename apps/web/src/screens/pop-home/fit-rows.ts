import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';

const PAGER_FALLBACK_PX = 40;

export interface FitRows {
  all: number;
  paged: number;
}

export const useFitRows = (
  ref: RefObject<HTMLElement | null>,
  { fallback = 3, rowSelector }: { fallback?: number; rowSelector: string },
): FitRows => {
  const [fit, setFit] = useState<FitRows>({ all: fallback, paged: fallback });
  const pagerHeight = useRef(PAGER_FALLBACK_PX);

  const measure = useCallback(() => {
    const box = ref.current;
    if (box === null) return;
    const height = box.clientHeight;
    if (height <= 0) return;
    const rows = Array.from(box.querySelectorAll<HTMLElement>(rowSelector)).filter(
      (row) => row.offsetHeight > 0,
    );
    if (rows.length === 0) return;
    const rowHeight = Math.max(...rows.map((row) => row.offsetHeight));
    const gap = Number.parseFloat(getComputedStyle(box).rowGap) || 0;
    const pager = box.querySelector<HTMLElement>('.pu-pager');
    if (pager !== null && pager.offsetHeight > 0) pagerHeight.current = pager.offsetHeight;
    const all = Math.max(1, Math.floor((height + gap) / (rowHeight + gap)));
    const paged = Math.max(0, Math.floor((height - pagerHeight.current) / (rowHeight + gap)));
    setFit((prev) => (prev.all === all && prev.paged === paged ? prev : { all, paged }));
  }, [ref, rowSelector]);

  useLayoutEffect(() => {
    measure();
  });

  useLayoutEffect(() => {
    const box = ref.current;
    if (box === null || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      measure();
    });
    observer.observe(box);
    return () => {
      observer.disconnect();
    };
  }, [ref, measure]);

  return fit;
};
