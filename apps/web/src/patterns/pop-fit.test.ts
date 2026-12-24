// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest';

import { applyPopFit, fitScale } from './pop-fit';

const root = document.documentElement;

const resizeTo = (width: number, height: number): void => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
  window.dispatchEvent(new Event('resize'));
};

const before = { width: window.innerWidth, height: window.innerHeight };

afterEach(() => {
  resizeTo(before.width, before.height);
});

describe('POP 화면 배율', () => {
  it('1920×1080 은 125%, 1024×768 은 100%, 그보다 작으면 줄인다', () => {
    expect(fitScale(1920, 1080)).toBe(1.25);
    expect(fitScale(3840, 2160)).toBe(1.25);
    expect(fitScale(1024, 768)).toBe(1);
    expect(fitScale(800, 600)).toBeCloseTo(0.78, 2);
    expect(fitScale(100, 100)).toBe(0.6);
    expect(fitScale(0, 0)).toBe(1);
  });

  it('배율을 적용하고 배율만큼 나눈 화면 크기를 변수로 두며, 창 크기를 따라간다', () => {
    resizeTo(1920, 1080);
    const stop = applyPopFit();

    expect(root.style.zoom).toBe('1.25');
    expect(root.style.getPropertyValue('--pop-vw')).toBe('1536px');
    expect(root.style.getPropertyValue('--pop-vh')).toBe('864px');

    resizeTo(1024, 768);
    expect(root.style.zoom).toBe('');
    expect(root.style.getPropertyValue('--pop-vh')).toBe('768px');

    stop();
    expect(root.style.getPropertyValue('--pop-vh')).toBe('');
  });
});
