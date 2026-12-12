import { type ForwardedRef, type RefCallback, useCallback, useEffect, useRef } from 'react';

/**
 * 품목 · 거래처(공급사 · 고객) 선택 칸 — 고른 이름이 잘리지 않게 한다(사용자 지시 2026-11-30).
 *
 * 1. 선택 칸에 `data-reference-select` 표식을 단다. 조회 줄은 이 표식이 있는 칸을 넓게 잡는다(`app.css`).
 * 2. 넓혀도 넘치는 아주 긴 이름은 글자 크기를 줄여 칸 안에 다 들어가게 한다 — 말줄임(…)으로 자르지 않는다.
 *    너무 작아 읽을 수 없게 되지 않도록 `MIN_FONT_PX` 아래로는 줄이지 않는다(그때만 말줄임이 남는다).
 *
 * 디자인 시스템 선택 칸은 고른 이름을 안쪽 글자 상자(`_value_` 해시 클래스)에 담는다. 이름이 바뀌거나 칸 폭이 바뀌면
 * 다시 잰다.
 */
export const REFERENCE_SELECT_ATTR = 'data-reference-select';

const MIN_FONT_PX = 10;
const STEP_PX = 0.5;

const valueBox = (trigger: HTMLElement): HTMLElement | null =>
  trigger.querySelector<HTMLElement>("[class*='_value_']");

/** 크기를 `STEP_PX` 단위로 내려 `ratioPx` 아래로 오는 첫 크기 — 글 폭은 글자 크기에 비례한다. `MIN_FONT_PX` 아래로는 가지 않는다. */
const steppedFit = (sizePx: number, ratioPx: number): number => {
  const lowest = sizePx - Math.floor((sizePx - MIN_FONT_PX) / STEP_PX) * STEP_PX;
  const fitted = sizePx - Math.ceil((sizePx - ratioPx) / STEP_PX) * STEP_PX;
  return Math.max(lowest, fitted);
};

/*
 * 모아서 맞추기(성능 점검 중-7 — FitLine 과 같은 방식). 칸마다 0.5px 줄일 때마다 넘치는지 읽으면 읽을 때마다 문서 스타일을 다시
 * 셈했다 — 출하작업지시 생성 · 출고 요청처럼 줄마다 이 칸이 있는 표에서 칸 수 × 단계 수만큼. 이제는 한 프레임에 모아 지우기를
 * 모두, 읽기를 모두, 줄이기를 모두 하고, 비례 계산으로 한 번에 맞는 크기를 고른다. 어긋나 아직 넘치는 칸만 한 단계씩 더 내린다.
 */
const pending = new Set<HTMLElement>();
let frame = 0;

const flushFits = (): void => {
  frame = 0;
  const boxes = [...pending]
    .filter((trigger) => trigger.isConnected)
    .map(valueBox)
    .filter((box): box is HTMLElement => box !== null);
  pending.clear();

  for (const box of boxes) if (box.style.fontSize !== '') box.style.fontSize = '';

  const states = boxes.flatMap((box) => {
    const width = box.clientWidth;
    const textWidth = box.scrollWidth;
    if (width === 0 || textWidth <= width) return [];
    const size = Number.parseFloat(getComputedStyle(box).fontSize);
    if (!Number.isFinite(size)) return [];
    return [{ box, size: steppedFit(size, (size * width) / textWidth) }];
  });

  for (const state of states) state.box.style.fontSize = `${String(state.size)}px`;

  for (let shrinking = states; shrinking.length > 0;) {
    shrinking = shrinking.filter(
      (state) =>
        state.box.scrollWidth > state.box.clientWidth && state.size - STEP_PX >= MIN_FONT_PX,
    );
    for (const state of shrinking) {
      state.size -= STEP_PX;
      state.box.style.fontSize = `${String(state.size)}px`;
    }
  }
};

const queueFit = (trigger: HTMLElement): void => {
  pending.add(trigger);
  if (frame === 0) frame = requestAnimationFrame(flushFits);
};

/** 글자 상자가 넘치지 않을 때까지 글자를 줄인다. 그려지지 않는 곳(시험 환경 · 폭 0)에서는 손대지 않는다. */
export const fitSelectValue = (trigger: HTMLElement): void => {
  pending.add(trigger);
  flushFits();
};

/** 선택 칸의 ref 에 겹쳐 거는 ref — 표식을 달고, 고른 이름 · 칸 폭이 바뀔 때마다 글자 크기를 맞춘다. */
export const useFitSelectValue = (
  forwardedRef: ForwardedRef<HTMLButtonElement>,
  /** 끄면 ref 만 넘기고 아무것도 하지 않는다 — 훅을 조건 없이 부르기 위한 문이다. */
  enabled = true,
): RefCallback<HTMLButtonElement> => {
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const forwardedRefRef = useRef(forwardedRef);
  forwardedRefRef.current = forwardedRef;
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanupRef.current?.(), []);

  return useCallback((element: HTMLButtonElement | null) => {
    const forwarded = forwardedRefRef.current;
    if (typeof forwarded === 'function') forwarded(element);
    else if (forwarded !== null) forwarded.current = element;

    cleanupRef.current?.();
    cleanupRef.current = null;
    if (element === null || !enabledRef.current) return;

    element.setAttribute(REFERENCE_SELECT_ATTR, '');
    const schedule = () => {
      queueFit(element);
    };
    schedule();
    const mutations = new MutationObserver(schedule);
    mutations.observe(element, { childList: true, subtree: true, characterData: true });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    resize?.observe(element);
    void document.fonts?.ready.then(schedule);
    cleanupRef.current = () => {
      pending.delete(element);
      mutations.disconnect();
      resize?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ref 는 한 번 만든 것을 쓴다
  }, []);
};
