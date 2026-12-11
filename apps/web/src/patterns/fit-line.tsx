import { useLayoutEffect, useRef } from 'react';

import { CutHint } from './cut-hint';

/** 글자를 줄여도 읽히는 가장 작은 크기(px). 이보다 줄여야 들어가면 말줄임하고 힌트로 전체를 보인다. */
const MIN_FONT_PX = 10;

/** 칸 폭에 맞는 글자 크기(px). 다 들어가면 `null`(원래 크기). */
export const fitFontPx = (basePx: number, boxWidth: number, textWidth: number): number | null => {
  if (boxWidth <= 0 || textWidth <= boxWidth) return null;
  /* 글 폭은 글자 크기에 비례한다. 반올림으로 한 글자가 넘치지 않게 내림한다(0.1px 단위). */
  const fitted = Math.floor(((basePx * boxWidth) / textWidth) * 10) / 10;
  return Math.max(MIN_FONT_PX, fitted);
};

export interface FitLineProps {
  text: string;
  className?: string;
}

/*
 * 맞출 요소를 모아 한 번에 잰다. 칸마다 「글자 크기 지우기 → 계산된 크기 · 폭 읽기 → 줄이기」를 번갈아 하면 읽을 때마다 문서 전체
 * 스타일을 다시 계산한다. CSS 의 `:has()` 규칙이 많아 한 번에 수십 ms 라, 642줄 표(칸 3,226개)를 그리던 제품 기준 역추적이
 * 90초 넘게 멈췄다(2026-12-12). 지우기를 모두 끝낸 뒤 읽기를 모두, 줄이기를 모두 하면 다시 계산은 한두 번이다.
 */
const pending = new Set<HTMLElement>();
/** 마지막으로 맞춘 상자 폭 — 크기 감시가 높이만 바뀐 알림(글자를 줄이면 줄 높이가 준다)으로 다시 맞추지 않게. */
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
      element.scrollWidth,
    );
  });
  elements.forEach((element, index) => {
    const fitted = sizes[index];
    if (fitted !== null && fitted !== undefined) element.style.fontSize = `${String(fitted)}px`;
  });
};

/** 다음 마이크로태스크(그리기 전)에 맞춘다 — 같은 커밋 · 같은 크기 감시 알림의 요소를 한 번에. */
const queueFit = (element: HTMLElement): void => {
  pending.add(element);
  if (flushQueued) return;
  flushQueued = true;
  queueMicrotask(flushFits);
};

/*
 * 크기 감시는 하나만 둔다. 요소마다 두면 알림 콜백이 요소마다 따로 불려 그때마다 맞추기가 돌아 모아 재기가 깨진다.
 */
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

/**
 * 요소의 글자를 그 폭에 맞춰 줄인다 — 넘치면 줄이고, 가장 작은 크기로도 넘치면 CSS 말줄임에 맡긴다. 폭이 바뀌면 다시 맞춘다.
 * 요소는 한 줄(`white-space: nowrap`) · 넘침 가림이어야 한다(`.cut-hint-text`). 단추처럼 `FitLine` 을 쓸 수 없는 글에 직접 건다.
 * 재기는 모아서 한다(`flushFits`) — 표 칸 수천 개도 그리기 전에 한 번에 맞춘다.
 */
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

/**
 * 한 줄 맞춤 글(사용자 지시 2026-11-27) — 긴 품목 코드 · 품목명이 칸에서 잘리지 않게, 넘치면 글자를 줄여 한 줄에 다 보인다.
 * 가장 작은 크기로도 넘치면 말줄임하고 커서를 두면 전체 글이 뜬다(`CutHint`). 칸 폭이 바뀌면 다시 맞춘다.
 */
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
