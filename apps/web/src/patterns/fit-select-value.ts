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

/** 글자 상자가 넘치지 않을 때까지 글자를 줄인다. 그려지지 않는 곳(시험 환경 · 폭 0)에서는 손대지 않는다. */
export const fitSelectValue = (trigger: HTMLElement): void => {
  const box = valueBox(trigger);
  if (box === null) return;
  box.style.fontSize = '';
  if (box.clientWidth === 0 || box.scrollWidth <= box.clientWidth) return;
  let size = Number.parseFloat(getComputedStyle(box).fontSize);
  if (!Number.isFinite(size)) return;
  while (box.scrollWidth > box.clientWidth && size - STEP_PX >= MIN_FONT_PX) {
    size -= STEP_PX;
    box.style.fontSize = `${String(size)}px`;
  }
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
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fitSelectValue(element));
    };
    schedule();
    const mutations = new MutationObserver(schedule);
    mutations.observe(element, { childList: true, subtree: true, characterData: true });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    resize?.observe(element);
    void document.fonts?.ready.then(schedule);
    cleanupRef.current = () => {
      cancelAnimationFrame(frame);
      mutations.disconnect();
      resize?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ref 는 한 번 만든 것을 쓴다
  }, []);
};
