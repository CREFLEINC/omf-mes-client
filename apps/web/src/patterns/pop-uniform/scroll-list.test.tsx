import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PuScrollList, nextOffset, viewOf } from './scroll-list';

const t = messages.popUniform.scrollList;

const ROW = 50;
const ROOM = 200;

const spans = (count: number, scrolled = 0) =>
  Array.from({ length: count }, (_, index) => ({
    top: index * ROW - scrolled,
    bottom: (index + 1) * ROW - scrolled,
  }));

describe('보이는 줄 셈', () => {
  it('처음에는 화면에 드는 만큼을 센다', () => {
    expect(viewOf(spans(10), ROOM, false, true)).toMatchObject({ first: 1, last: 4, total: 10 });
  });

  it('반 넘게 보이는 줄만 보이는 것으로 센다', () => {
    expect(viewOf(spans(10, 30), ROOM, true, true)).toMatchObject({ first: 2, last: 5 });
  });

  it('줄이 없으면 0 이다', () => {
    expect(viewOf([], ROOM, false, false)).toMatchObject({ first: 0, last: 0, total: 0 });
  });
});

describe('한 화면씩 이동', () => {
  it('아래로는 잘린 줄이 맨 위에 오도록 간다', () => {
    expect(nextOffset(spans(10), 220, 'down')).toBe(200);
  });

  it('위로는 앞 화면의 첫 줄이 잘리지 않게 간다', () => {
    expect(nextOffset(spans(10, 300), 220, 'up')).toBe(-200);
  });

  it('한 줄이 화면보다 길면 화면 높이만큼 간다', () => {
    expect(nextOffset([{ top: 0, bottom: 900 }], ROOM, 'down')).toBe(ROOM);
    expect(nextOffset([{ top: -500, bottom: 400 }], ROOM, 'up')).toBe(-ROOM);
  });
});

describe('PuScrollList', () => {
  const scrollBy = vi.fn();

  const layout = (count: number): void => {
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(count * ROW);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(ROOM);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect(
      this: Element,
    ) {
      const box = this.closest('.pu-scroll-box');
      const key = this.getAttribute('data-scroll-row');
      const top = key === null ? 0 : (Number(key) - 1) * ROW - (box?.scrollTop ?? 0);
      return new DOMRect(0, top, 100, key === null ? ROOM : ROW);
    });
  };

  const list = (count: number, extra: Partial<Parameters<typeof PuScrollList>[0]> = {}) => (
    <PuScrollList label="합성 목록" {...extra}>
      {Array.from({ length: count }, (_, index) => (
        <button key={index} type="button" data-scroll-row={index + 1}>
          줄 {index + 1}
        </button>
      ))}
    </PuScrollList>
  );

  const boxOf = (container: HTMLElement) =>
    container.querySelector('.pu-scroll-box') as HTMLElement;

  beforeEach(() => {
    scrollBy.mockReset();
    Object.defineProperty(Element.prototype, 'scrollBy', { configurable: true, value: scrollBy });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(Element.prototype, 'scrollBy');
  });

  it('다 보이면 위치와 이동 단추를 두지 않는다', () => {
    layout(3);
    render(list(3));

    expect(screen.queryByRole('navigation', { name: t.region('합성 목록') })).toBeNull();
  });

  it('넘치면 위치와 [위로] · [아래로]를 보이고, 누르면 한 화면을 옮긴다', () => {
    layout(10);
    render(list(10, { total: 35 }));

    expect(screen.getByText(t.position(1, 4, 35))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.up })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: t.down }));
    expect(scrollBy).toHaveBeenCalledWith({ top: 200, behavior: 'smooth' });
  });

  it('끝까지 내리면 [아래로]가 꺼지고 위치가 바뀐다', () => {
    layout(10);
    const { container } = render(list(10));

    boxOf(container).scrollTop = 300;
    fireEvent.scroll(boxOf(container));

    expect(screen.getByText(t.position(7, 10, 10))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.down })).toBeDisabled();
    expect(screen.getByRole('button', { name: t.up })).toBeEnabled();
  });

  it('보일 줄이 화면 밖이면 그 줄까지 옮기고, 같은 줄이면 사람이 옮긴 자리를 지킨다', () => {
    layout(10);
    const { container, rerender } = render(list(10, { revealKey: 8 }));
    expect(boxOf(container).scrollTop).toBe(200);

    boxOf(container).scrollTop = 0;
    rerender(list(10, { revealKey: 8 }));
    expect(boxOf(container).scrollTop).toBe(0);

    rerender(list(10, { revealKey: 9 }));
    expect(boxOf(container).scrollTop).toBe(250);
  });

  it('끝에 가까워지면 다음 자료를 청한다', () => {
    layout(10);
    const onNearEnd = vi.fn();
    const { container } = render(list(10, { onNearEnd }));
    expect(onNearEnd).not.toHaveBeenCalled();

    boxOf(container).scrollTop = 150;
    fireEvent.scroll(boxOf(container));
    expect(onNearEnd).toHaveBeenCalled();
  });

  it('제목을 주면 이동 단추가 제목 줄에 선다', () => {
    layout(10);
    const { container } = render(list(10, { heading: <h2>합성 제목</h2> }));

    expect(container.querySelector('.pu-scroll-head')).toContainElement(
      screen.getByRole('button', { name: t.down }),
    );
  });
});
