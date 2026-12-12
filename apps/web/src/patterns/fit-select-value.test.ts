import { afterEach, describe, expect, it, vi } from 'vitest';

import { fitSelectValue } from './fit-select-value';

/* jsdom 은 배치를 셈하지 않는다 — 글자 수 × 글자 크기 ÷ 3 을 글 폭으로 둔다. 글자 크기는 쓴 값, 없으면 14px. */
const sizeOf = (element: HTMLElement): number => Number.parseFloat(element.style.fontSize) || 14;

const triggerWith = (text: string, width: number): { trigger: HTMLElement; box: HTMLElement } => {
  const trigger = document.createElement('button');
  const box = document.createElement('span');
  box.className = 'select_value_x1';
  box.textContent = text;
  trigger.append(box);
  document.body.append(trigger);
  vi.spyOn(box, 'clientWidth', 'get').mockReturnValue(width);
  vi.spyOn(box, 'scrollWidth', 'get').mockImplementation(() => (text.length * sizeOf(box)) / 3);
  return { trigger, box };
};

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('fitSelectValue — 비례로 한 번에 맞춘다(성능 점검 중-7)', () => {
  it('넘치면 0.5px 단위로 들어가는 가장 큰 크기로 줄인다', () => {
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      (element) =>
        ({ fontSize: `${String(sizeOf(element as HTMLElement))}px` }) as CSSStyleDeclaration,
    );
    const { trigger, box } = triggerWith('가'.repeat(30), 120);

    fitSelectValue(trigger);

    /* 14px 에서 140 → 12px 에서 120. */
    expect(box.style.fontSize).toBe('12px');
  });

  it('다 들어가면 손대지 않고, 너무 길면 10px 에서 멈춘다', () => {
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      (element) =>
        ({ fontSize: `${String(sizeOf(element as HTMLElement))}px` }) as CSSStyleDeclaration,
    );
    const short = triggerWith('가'.repeat(20), 120);
    const long = triggerWith('가'.repeat(60), 120);

    fitSelectValue(short.trigger);
    fitSelectValue(long.trigger);

    expect(short.box.style.fontSize).toBe('');
    expect(long.box.style.fontSize).toBe('10px');
  });
});
