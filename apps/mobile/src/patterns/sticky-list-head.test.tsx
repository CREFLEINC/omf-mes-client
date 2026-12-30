import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { StickyListHead } from './sticky-list-head';

const HEAD_HEIGHT = 40;
const SCROLLER_TOP = 100;

const rectOf = (top: number, height: number) => new DOMRect(0, top, 360, height);

const layoutWith = (listTop: number): void => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.classList.contains('sticky-list-head')) return rectOf(SCROLLER_TOP, HEAD_HEIGHT);

    return this.getAttribute('aria-label') === '목록'
      ? rectOf(listTop, 5000)
      : rectOf(SCROLLER_TOP, 600);
  });
};

const view = (term: string | null) => (
  <main style={{ overflowY: 'auto' }}>
    <StickyListHead term={term}>제목</StickyListHead>
    <ul aria-label="목록" />
  </main>
);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('목록 위에 붙어 있는 제목 줄', () => {
  it('목록 중간에서 검색어가 바뀌면 목록 첫 줄부터 보인다', () => {
    layoutWith(-860);
    const { rerender } = render(view(null));
    const scroller = screen.getByRole('main');
    scroller.scrollTop = 1200;

    rerender(view('a'));

    expect(scroller.scrollTop).toBe(200);
  });

  it('목록 첫 줄이 이미 보이면 움직이지 않는다', () => {
    layoutWith(148);
    const { rerender } = render(view(null));
    const scroller = screen.getByRole('main');
    scroller.scrollTop = 30;

    rerender(view('a'));

    expect(scroller.scrollTop).toBe(30);
  });
});
