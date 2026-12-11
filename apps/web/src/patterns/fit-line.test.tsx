import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FitLine, fitFontPx } from './fit-line';

describe('fitFontPx — 칸 폭에 맞는 글자 크기', () => {
  it('다 들어가면 원래 크기를 둔다', () => {
    expect(fitFontPx(14, 200, 200)).toBeNull();
    expect(fitFontPx(14, 200, 120)).toBeNull();
  });

  it('넘치면 넘친 만큼 줄인다', () => {
    expect(fitFontPx(14, 200, 250)).toBe(11.2);
  });

  it('가장 작은 크기 아래로는 줄이지 않는다', () => {
    expect(fitFontPx(14, 100, 400)).toBe(10);
  });

  it('칸 폭을 아직 재지 못했으면 그대로 둔다', () => {
    expect(fitFontPx(14, 0, 300)).toBeNull();
  });
});

/** 칸 폭 100px, 글 폭은 글자 수 × 10px(글자 크기를 줄이면 그만큼 준다) — jsdom 은 배치를 재지 않는다. */
const fakeLayout = () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100);
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    const size = this.style.fontSize === '' ? 14 : Number.parseFloat(this.style.fontSize);
    return Math.max(100, ((this.textContent?.length ?? 0) * 10 * size) / 14);
  });
};

const settle = () => Promise.resolve();

describe('FitLine — 모아서 맞추기', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('넘치는 칸만 그리기 전에 줄인다', async () => {
    fakeLayout();
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      fontSize: '14px',
    } as CSSStyleDeclaration);
    render(
      <>
        <FitLine text="ABCDEFGHIJKLMNOPQRST" />
        <FitLine text="SHORT" />
      </>,
    );
    await settle();
    expect(screen.getByText('ABCDEFGHIJKLMNOPQRST').style.fontSize).toBe('10px');
    expect(screen.getByText('SHORT').style.fontSize).toBe('');
  });

  /*
   * 칸마다 지우기와 읽기를 번갈아 하면 읽을 때마다 문서 전체 스타일을 다시 계산한다(642줄 표가 90초 넘게 멈춤, 2026-12-12).
   * 읽기가 시작될 때는 이미 모든 칸의 지난 크기가 지워져 있어야 한다.
   */
  it('모든 칸의 지난 크기를 지운 뒤에 읽는다', async () => {
    fakeLayout();
    const reads: boolean[] = [];
    vi.spyOn(window, 'getComputedStyle').mockImplementation(() => {
      reads.push(
        [...document.querySelectorAll<HTMLElement>('[data-cut-text]')].every(
          (element) => element.style.fontSize === '',
        ),
      );
      return { fontSize: '14px' } as CSSStyleDeclaration;
    });
    const texts = ['AAAAAAAAAAAA', 'BBBBBBBBBBBB', 'CCCCCCCCCCCC'];
    const { rerender } = render(
      <>
        {texts.map((text, index) => (
          <FitLine key={index} text={text} />
        ))}
      </>,
    );
    await settle();
    expect(screen.getByText('AAAAAAAAAAAA').style.fontSize).not.toBe('');
    reads.length = 0;

    rerender(
      <>
        {texts.map((text, index) => (
          <FitLine key={index} text={`${text}X`} />
        ))}
      </>,
    );
    await settle();
    expect(reads).toEqual([true, true, true]);
    expect(screen.getByText('AAAAAAAAAAAAX').style.fontSize).not.toBe('');
  });
});
