import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FitName } from './fit-name';

/*
 * jsdom 은 배치를 셈하지 않는다 — 글자 수 × 글자 크기의 절반을 글 폭으로, 칸 폭은 200px 로 둔다. 글자 크기는 칸에 쓴 값,
 * 없으면 16px.
 */
const sizeOf = (element: HTMLElement): number => Number.parseFloat(element.style.fontSize) || 16;

const stubLayout = () => {
  vi.spyOn(window, 'getComputedStyle').mockImplementation(
    (element) =>
      ({ fontSize: `${String(sizeOf(element as HTMLElement))}px` }) as CSSStyleDeclaration,
  );
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return ((this.textContent ?? '').length * sizeOf(this)) / 2;
  });
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('FitName — 모아서 맞추기(성능 점검 중-5)', () => {
  it('한 줄 칸은 넘치지 않을 때까지 1px 씩 줄인다 — 그리기 전에(마이크로태스크)', async () => {
    stubLayout();
    render(
      <>
        <FitName text={'가'.repeat(30)} min={10} lines={1} plain className="a" />
        <FitName text={'나'.repeat(20)} min={10} lines={1} plain className="b" />
      </>,
    );
    await Promise.resolve();

    /* 30자: 16px 240 → 13px 195. 20자: 16px 160 이라 그대로. */
    expect(screen.getByText('가'.repeat(30)).style.fontSize).toBe('13px');
    expect(screen.getByText('나'.repeat(20)).style.fontSize).toBe('');
  });

  it('min 까지 줄여도 넘치면 min 에서 멈추고, whole 이면 다음 줄로 넘긴다', async () => {
    stubLayout();
    render(<FitName text={'다'.repeat(40)} min={12} lines={1} whole plain />);
    await Promise.resolve();

    const box = screen.getByText('다'.repeat(40));
    expect(box.style.fontSize).toBe('12px');
    expect(box.style.whiteSpace).toBe('normal');
  });
});
