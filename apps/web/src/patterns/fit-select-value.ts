import { type ForwardedRef, type RefCallback, useCallback, useEffect, useRef } from 'react';

export const REFERENCE_SELECT_ATTR = 'data-reference-select';

const MIN_FONT_PX = 10;
const STEP_PX = 0.5;

const valueBox = (trigger: HTMLElement): HTMLElement | null =>
  trigger.querySelector<HTMLElement>("[class*='_value_']");

const steppedFit = (sizePx: number, ratioPx: number): number => {
  const lowest = sizePx - Math.floor((sizePx - MIN_FONT_PX) / STEP_PX) * STEP_PX;
  const fitted = sizePx - Math.ceil((sizePx - ratioPx) / STEP_PX) * STEP_PX;
  return Math.max(lowest, fitted);
};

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

export const fitSelectValue = (trigger: HTMLElement): void => {
  pending.add(trigger);
  flushFits();
};

export const useFitSelectValue = (
  forwardedRef: ForwardedRef<HTMLButtonElement>,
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
