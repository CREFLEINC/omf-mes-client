import { useLayoutEffect, useRef } from 'react';

import { Words } from './words';

const linesOf = (box: HTMLElement): number =>
  new Set([...box.querySelectorAll<HTMLElement>('.word-chunk')].map((word) => word.offsetTop)).size;

const textWidthOf = (box: HTMLElement): number => {
  if (!('getBoundingClientRect' in Range.prototype)) return 0;
  const range = document.createRange();
  range.selectNodeContents(box);
  return range.getBoundingClientRect().width;
};

const overflows = (box: HTMLElement): boolean =>
  box.scrollWidth > box.clientWidth || textWidthOf(box) > box.getBoundingClientRect().width;

interface FitOptions {
  min: number;
  lines: 1 | 2;
  whole: boolean;
}

const options = new WeakMap<HTMLElement, FitOptions>();
const pending = new Set<HTMLElement>();
let flushQueued = false;

const flushFits = (): void => {
  flushQueued = false;
  const boxes = [...pending].filter((box) => box.isConnected && options.has(box));
  pending.clear();

  for (const box of boxes) {
    box.style.fontSize = '';
    box.style.whiteSpace = '';
    box.style.textOverflow = 'clip';
  }

  const states = boxes.map((box) => ({
    box,
    fit: options.get(box) as FitOptions,
    size: Number.parseFloat(getComputedStyle(box).fontSize),
    long: false,
  }));
  const tooLong = (state: (typeof states)[number]): boolean =>
    state.fit.lines === 1 ? overflows(state.box) : linesOf(state.box) > 2;

  for (const state of states) state.long = tooLong(state);

  for (;;) {
    const shrinking = states.filter((state) => state.long && state.size > state.fit.min);
    if (shrinking.length === 0) break;
    for (const state of shrinking) {
      state.size -= 1;
      state.box.style.fontSize = `${String(state.size)}px`;
    }
    for (const state of shrinking) state.long = tooLong(state);
  }

  for (const state of states) {
    state.box.style.textOverflow = '';
    if (state.fit.whole && state.fit.lines === 1 && state.long)
      state.box.style.whiteSpace = 'normal';
  }
};

const queueFit = (box: HTMLElement): void => {
  pending.add(box);
  if (flushQueued) return;
  flushQueued = true;
  queueMicrotask(flushFits);
};

const boxesOf = new Map<Element, Set<HTMLElement>>();
const widthOf = new WeakMap<Element, number>();
let sharedObserver: ResizeObserver | null = null;

const observeParent = (box: HTMLElement): (() => void) => {
  const parent = box.parentElement;
  if (typeof ResizeObserver === 'undefined' || parent === null) return () => undefined;

  sharedObserver ??= new ResizeObserver((entries) => {
    for (const entry of entries) {
      if (entry.contentRect.width === widthOf.get(entry.target)) continue;
      widthOf.set(entry.target, entry.contentRect.width);
      for (const child of boxesOf.get(entry.target) ?? []) queueFit(child);
    }
  });

  const boxes = boxesOf.get(parent) ?? new Set<HTMLElement>();
  if (boxes.size === 0) {
    widthOf.set(parent, parent.clientWidth);
    sharedObserver.observe(parent);
  }
  boxes.add(box);
  boxesOf.set(parent, boxes);
  const observer = sharedObserver;

  return () => {
    pending.delete(box);
    boxes.delete(box);
    if (boxes.size > 0) return;
    boxesOf.delete(parent);
    observer.unobserve(parent);
  };
};

export const FitName = ({
  text,
  min,
  lines = 2,
  whole = false,
  plain = false,
  className,
  lotNo,
}: {
  text: string;
  min: number;
  lines?: 1 | 2;
  whole?: boolean;
  plain?: boolean;
  className?: string;
  lotNo?: string;
}) => {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const box = ref.current;

    if (box === null) return;

    options.set(box, { min, lines, whole });
    queueFit(box);

    return observeParent(box);
  }, [text, min, lines, whole]);

  return (
    <span ref={ref} className={className} data-full-lot={lotNo}>
      {plain ? text : <Words text={text} />}
    </span>
  );
};
