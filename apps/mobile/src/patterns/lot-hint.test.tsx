import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LotHint } from './lot-hint';

const FULL = 'MAT-540|20261218|SUPPLIER-001|1000|000123';
const pointer = (target: EventTarget, type: string, patch = {}) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(
    event,
    { pointerId: 1, isPrimary: true, button: 0, clientX: 30, clientY: 200 },
    patch,
  );
  act(() => {
    target.dispatchEvent(event);
  });
};
const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });
const mount = () => {
  const onOpen = vi.fn();
  const view = render(
    <>
      <LotHint />
      <button onClick={onOpen}>
        <span data-full-lot={FULL}>000123</span>
      </button>
    </>,
  );
  return { ...view, label: screen.getByText('000123'), onOpen };
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('LOT long-press hint', () => {
  it('shows the original LOT after 500ms, including when only a suffix is visible', () => {
    const { label } = mount();
    pointer(label, 'pointerdown');
    advance(499);
    expect(screen.queryByRole('tooltip')).toBeNull();
    advance(1);
    expect(screen.getByRole('tooltip')).toHaveTextContent(FULL);
    expect(label).toHaveAttribute('aria-describedby', screen.getByRole('tooltip').id);
    pointer(document, 'pointerup');
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(label).not.toHaveAttribute('aria-describedby');
  });

  it('keeps a short tap working and suppresses the click after a long press', () => {
    const { label, onOpen } = mount();
    pointer(label, 'pointerdown');
    advance(499);
    pointer(label, 'pointerup');
    fireEvent.click(label);
    expect(onOpen).toHaveBeenCalledTimes(1);
    pointer(label, 'pointerdown');
    advance(500);
    pointer(label, 'pointerup');
    fireEvent.click(label);
    expect(onOpen).toHaveBeenCalledTimes(1);
    pointer(label, 'pointerdown');
    pointer(label, 'pointerup');
    fireEvent.click(label);
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it.each(['pointercancel', 'scroll', 'blur', 'resize'])(
    'dismisses on %s and clears pending holds',
    (type) => {
      const { label } = mount();
      const target = type === 'blur' || type === 'resize' ? window : document;
      pointer(label, 'pointerdown');
      pointer(target, type);
      advance(500);
      expect(screen.queryByRole('tooltip')).toBeNull();
      pointer(label, 'pointerdown');
      advance(500);
      pointer(target, type);
      expect(screen.queryByRole('tooltip')).toBeNull();
    },
  );

  it('allows finger scrolling instead of opening a hint', () => {
    const { label } = mount();
    pointer(label, 'pointerdown');
    pointer(document, 'pointermove', { clientY: 215 });
    advance(500);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('ignores a release from another pointer', () => {
    const { label } = mount();
    pointer(label, 'pointerdown');
    pointer(document, 'pointerup', { pointerId: 2 });
    advance(500);
    expect(screen.getByRole('tooltip')).toHaveTextContent(FULL);
  });

  it('renders inside an open dialog so the browser top layer does not obscure it', () => {
    render(
      <>
        <LotHint />
        <dialog open>
          <span data-full-lot={FULL}>000123</span>
        </dialog>
      </>,
    );
    pointer(screen.getByText('000123'), 'pointerdown');
    advance(500);
    expect(screen.getByRole('dialog')).toContainElement(screen.getByRole('tooltip'));
  });

  it('does not show a removed LOT or retain timers after unmount', () => {
    const { label, unmount } = mount();
    pointer(label, 'pointerdown');
    label.remove();
    advance(500);
    expect(screen.queryByRole('tooltip')).toBeNull();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('preserves existing descriptions and blocks the native long-press menu', () => {
    const { label } = mount();
    label.setAttribute('aria-describedby', 'existing-description');
    expect(fireEvent.contextMenu(label)).toBe(false);
    pointer(label, 'pointerdown');
    advance(500);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(label).toHaveAttribute('aria-describedby', 'existing-description');
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
