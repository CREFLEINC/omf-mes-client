import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';

export interface CardHeights {
  compact: number;
  expanded: number;
  planned: number;
}

export const fitPageSize = ({
  height,
  gap,
  cards,
  releasedTotal,
  plannedTotal,
  max = 50,
}: {
  height: number;
  gap: number;
  cards: CardHeights;
  releasedTotal: number;
  plannedTotal: number;
  max?: number;
}): number => {
  const fits = (size: number): boolean => {
    if (cards.expanded + (size - 1) * (cards.compact + gap) > height) return false;
    let released = releasedTotal;
    let planned = plannedTotal;
    do {
      const r = Math.min(size, released);
      const p = Math.min(size - r, planned);
      const count = r + p;
      const used =
        (r > 0 ? cards.expanded + (r - 1) * cards.compact : 0) +
        p * cards.planned +
        Math.max(0, count - 1) * gap;
      if (used > height) return false;
      released -= r;
      planned -= p;
    } while (released > 0 || planned > 0);
    return true;
  };

  let size = 1;
  while (size < max && fits(size + 1)) size += 1;
  return size;
};

export const useFitCardCount = (
  ref: RefObject<HTMLElement | null>,
  totals: { releasedTotal: number; plannedTotal: number },
  { fallback = 4 }: { fallback?: number } = {},
): number => {
  const [count, setCount] = useState(fallback);
  const known = useRef<Partial<CardHeights>>({});
  const totalsRef = useRef(totals);
  totalsRef.current = totals;

  const measure = useCallback(() => {
    const box = ref.current;
    if (box === null) return;
    const height = box.clientHeight;
    if (height <= 0) return;
    const heightOf = (selector: string): number | undefined => {
      const el = box.querySelector<HTMLElement>(selector);
      return el !== null && el.offsetHeight > 0 ? el.offsetHeight : undefined;
    };
    const line = box.querySelector<HTMLElement>('.rwu-sub > span');
    const sub = box.querySelector<HTMLElement>('.rwu-sub');
    if (line === null || sub === null) return;
    const row = line.offsetHeight + (Number.parseFloat(getComputedStyle(sub).rowGap) || 0);
    if (row <= 0) return;

    const seen = known.current;
    seen.compact = heightOf('button.rwu-item:not(.is-selected)') ?? seen.compact;
    seen.planned = heightOf('div.rwu-item') ?? seen.planned;
    const expandedSeen = heightOf('.rwu-item.is-selected');
    if (expandedSeen !== undefined) seen.expanded = Math.max(seen.expanded ?? 0, expandedSeen);

    const compact =
      seen.compact ??
      (seen.planned !== undefined
        ? seen.planned - row
        : seen.expanded !== undefined
          ? seen.expanded - 3 * row
          : undefined);
    if (compact === undefined || compact <= 0) return;
    const cards: CardHeights = {
      compact,
      expanded: Math.max(seen.expanded ?? 0, compact + 3 * row),
      planned: seen.planned ?? compact + row,
    };
    const gap = Number.parseFloat(getComputedStyle(box).rowGap) || 0;
    const next = fitPageSize({ height, gap, cards, ...totalsRef.current });
    setCount((prev) => (prev === next ? prev : next));
  }, [ref]);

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

  return count;
};
