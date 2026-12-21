import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useDragScroll } from './use-drag-scroll';

const Box = ({ onPick }: { onPick: () => void }) => {
  const ref = useDragScroll<HTMLUListElement>();

  return (
    <ul ref={ref} aria-label="목록">
      <li>
        <button type="button" onClick={onPick}>
          LOT-1
        </button>
      </li>
    </ul>
  );
};

const setup = () => {
  const onPick = vi.fn();
  render(<Box onPick={onPick} />);
  const list = screen.getByRole('list', { name: '목록' });
  const item = screen.getByRole('button', { name: 'LOT-1' });
  list.scrollTop = 100;
  return { onPick, list, item };
};

const press = (target: Element, clientY: number, clientX = 10) => {
  fireEvent(target, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX, clientY }));
};

const move = (clientY: number) => {
  fireEvent(window, new MouseEvent('pointermove', { clientX: 10, clientY }));
};

const release = () => {
  fireEvent(window, new MouseEvent('pointerup'));
};

describe('useDragScroll', () => {
  it('scrolls the box by the distance dragged inside it', () => {
    const { list, item } = setup();

    press(item, 300);
    move(280);
    move(250);
    release();

    expect(list.scrollTop).toBe(150);
  });

  it('scrolls back when dragged downward', () => {
    const { list, item } = setup();

    press(item, 300);
    move(340);
    release();

    expect(list.scrollTop).toBe(60);
  });

  it('keeps a short tap as a selection', () => {
    const { onPick, list, item } = setup();

    press(item, 300);
    move(304);
    release();
    fireEvent.click(item);

    expect(onPick).toHaveBeenCalledTimes(1);
    expect(list.scrollTop).toBe(100);
  });

  it('does not select the item a drag ended on', () => {
    const { onPick, item } = setup();

    press(item, 300);
    move(260);
    release();
    fireEvent.click(item);

    expect(onPick).not.toHaveBeenCalled();
  });

  it('selects normally on the next tap after a drag', () => {
    const { onPick, item } = setup();

    press(item, 300);
    move(260);
    release();
    fireEvent.click(item);
    press(item, 300);
    release();
    fireEvent.click(item);

    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it('stops following the pointer after it is released', () => {
    const { list, item } = setup();

    press(item, 300);
    move(260);
    release();
    move(100);

    expect(list.scrollTop).toBe(140);
  });

  it('leaves a press on the scroll bar to the browser', () => {
    const { list } = setup();
    Object.defineProperty(list, 'clientWidth', { configurable: true, value: 200 });

    press(list, 300, 205);
    move(200);
    release();

    expect(list.scrollTop).toBe(100);
  });

  it('ignores presses with a button other than the main one', () => {
    const { list, item } = setup();

    fireEvent(item, new MouseEvent('pointerdown', { bubbles: true, button: 2, clientY: 300 }));
    move(200);
    release();

    expect(list.scrollTop).toBe(100);
  });
});
