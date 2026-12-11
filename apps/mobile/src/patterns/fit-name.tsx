import { useLayoutEffect, useRef } from 'react';

import { Words } from './words';

/** 낱말 조각이 놓인 줄 수 — 조각마다 윗변이 다르면 다른 줄이다. */
const linesOf = (box: HTMLElement): number =>
  new Set([...box.querySelectorAll<HTMLElement>('.word-chunk')].map((word) => word.offsetTop)).size;

/** 한 줄 칸(nowrap)이 넘치는가. */
const overflows = (box: HTMLElement): boolean => box.scrollWidth > box.clientWidth;

interface FitOptions {
  min: number;
  lines: 1 | 2;
  whole: boolean;
}

/*
 * 모아서 맞추기(성능 점검 중-5 — 웹 FitLine 과 같은 방식). 칸마다 「글자 크기를 쓰고 → 넘치는지 읽기」를 1px 씩 되풀이하면
 * 읽을 때마다 화면 배치를 새로 셈해, 줄 수천 개인 재고 조회 표에서 칸 수 × 줄인 px 수만큼 배치를 다시 했다. 이제는 그릴 칸을
 * 마이크로태스크 하나에 모아 단계마다 모든 칸에 쓰고 나서 한꺼번에 읽는다 — 배치는 줄인 px 수만큼만 다시 한다. 1px 씩 줄이는
 * 규칙과 결과는 같다.
 */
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

/* 부모 폭을 보는 관찰자 하나 — 칸마다 따로 두면 알림마다 마이크로태스크가 돌아 모으기가 깨진다. */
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

/**
 * 품목명 — `lines` 줄을 넘으면 글자를 1px 씩 줄여 맞춘다(사용자 지시 2026-11-20). 폭이 바뀌면(기기를 돌리면) 다시 잰다.
 * - 두 줄(방금 찍은 칸): `min` 까지 줄여도 넘치면 그 크기로 세 줄이 된다 - 자르지 않는다.
 * - 한 줄(표의 행): 「줄여서라도 한 줄로」 - `min` 까지 줄여도 넘칠 때만 CSS 말줄임이 끝을 줄인다. 전체 이름은 품목 시트에 있다.
 * - `whole`: 끝을 자르지 않는다(사용자 지시 2026-11-20 「줄여서라도 전체 다 표시」) - `min` 에서도 넘치면 말줄임 대신 다음 줄로.
 * - `plain`: 낱말 조각으로 가르지 않고 글자 그대로 그린다 - 위치 코드 · LOT 번호처럼 실물 라벨과 한 자씩 대조하는 값.
 */
export const FitName = ({
  text,
  min,
  lines = 2,
  whole = false,
  plain = false,
  className,
}: {
  text: string;
  min: number;
  lines?: 1 | 2;
  whole?: boolean;
  plain?: boolean;
  className?: string;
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
    <span ref={ref} className={className}>
      {plain ? text : <Words text={text} />}
    </span>
  );
};
