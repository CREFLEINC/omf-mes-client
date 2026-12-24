import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PuScrollList } from './scroll-list';

const t = messages.popUniform.scrollList;

const ROW = 50;
const ROOM = 200;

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

  it('넘치면 위치와 [위로] · [아래로]를 보이고, 누르면 한 화면을 옮긴다', () => {
    layout(10);
    render(list(10, { total: 35 }));

    expect(screen.getByText(t.position(1, 4, 35))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.up })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: t.down }));
    expect(scrollBy).toHaveBeenCalledWith({ top: 200, behavior: 'smooth' });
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
});
