import { useLayoutEffect, useRef } from 'react';

import { CutHint } from './cut-hint';

const MIN_FONT_PX = 10;

export const fitFontPx = (basePx: number, boxWidth: number, textWidth: number): number | null => {
  if (boxWidth <= 0 || textWidth <= boxWidth) return null;
  const fitted = Math.floor(((basePx * boxWidth) / textWidth) * 10) / 10;
  return Math.max(MIN_FONT_PX, fitted);
};

export interface FitLineProps {
  text: string;
  className?: string;
}

const pending = new Set<HTMLElement>();
const fittedWidth = new WeakMap<HTMLElement, number>();
let flushQueued = false;

const flushFits = (): void => {
  flushQueued = false;
  const elements = [...pending].filter((element) => element.isConnected);
  pending.clear();
  for (const element of elements) {
    if (element.style.fontSize !== '') element.style.fontSize = '';
  }
  const sizes = elements.map((element) => {
    const width = element.clientWidth;
    fittedWidth.set(element, width);
    return fitFontPx(
      Number.parseFloat(getComputedStyle(element).fontSize),
      width,
      element.scrollWidth > width ? element.scrollWidth + 1 : element.scrollWidth,
    );
  });
  elements.forEach((element, index) => {
    const fitted = sizes[index];
    if (fitted !== null && fitted !== undefined) element.style.fontSize = `${String(fitted)}px`;
  });
};

const queueFit = (element: HTMLElement): void => {
  pending.add(element);
  if (flushQueued) return;
  flushQueued = true;
  queueMicrotask(flushFits);
};

let sharedObserver: ResizeObserver | null = null;
const observeWidth = (element: HTMLElement): (() => void) => {
  if (typeof ResizeObserver === 'undefined') return () => undefined;
  sharedObserver ??= new ResizeObserver((entries) => {
    for (const entry of entries) {
      const target = entry.target as HTMLElement;
      if (target.clientWidth !== fittedWidth.get(target)) queueFit(target);
    }
  });
  sharedObserver.observe(element);
  const observer = sharedObserver;
  return () => {
    observer.unobserve(element);
    pending.delete(element);
  };
};

export const useFitFont = <T extends HTMLElement>(text: string) => {
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    queueFit(element);
    return observeWidth(element);
  }, [text]);

  return ref;
};

export const FitLine = ({ text, className }: FitLineProps) => {
  const textRef = useFitFont<HTMLSpanElement>(text);

  return (
    <CutHint text={text} className={className}>
      <span ref={textRef} data-cut-text className="cut-hint-text">
        {text}
      </span>
    </CutHint>
  );
};
